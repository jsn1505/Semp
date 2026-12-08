"""Semp price-history function (Vercel Python runtime).

Uses yfinance (unofficial Yahoo Finance data, personal use only) to return weekly prices so the
browser can measure volatility, correlations and beta from real data.

GET /api/history?ping=1                      -> {"ok": true}
GET /api/history?sectors=1                   -> sector proxy prices + FX, for calibrating the model
GET /api/history?search=apple               -> matching Yahoo symbols (shares, ETFs, funds) for the ticker search box
GET /api/history?items=[{"t":"RWE","n":"RWE","s":""}, ...]
                                             -> per-holding symbol, currency and weekly prices + FX + market
Set MOCK=1 to return made-up data without calling Yahoo (for local testing).
"""
from http.server import BaseHTTPRequestHandler
from urllib.parse import urlparse, parse_qs
import json, os, re, math, hashlib, datetime

PERIOD, INTERVAL = "5y", "1wk"
MARKET = "VT"  # Vanguard Total World Stock ETF, a proxy for global shares
SECTOR_PROXIES = {
    "tech": "XLK", "comm": "XLC", "disc": "XLY", "stap": "XLP", "hlth": "XLV", "fin": "XLF",
    "indu": "XLI", "ener": "XLE", "matl": "XLB", "real": "XLRE", "util": "XLU",
    "bond": "AGG", "gold": "GLD",
}
# Exchange suffixes, most preferred first, for a UK investor's holdings
PREF = [".L", "", ".DE", ".PA", ".AS", ".MI", ".MC", ".VI", ".SW", ".CO", ".ST", ".HE", ".BR", ".LS", ".IR", ".OL", ".TO"]
STOP = set("plc inc ltd limited the corp corporation sa ag nv se co company group holdings holding etf ucits acc dist class a b c shares share fund".split())
SYM = re.compile(r"^[A-Za-z0-9.\-^=]{1,20}$")
MAX_ITEMS = 12


def words(s):
    return {w for w in re.sub(r"[^a-z0-9 ]", " ", str(s or "").lower()).split() if w not in STOP and len(w) > 1}


def name_score(a, b):
    A, B = words(a), words(b)
    return len(A & B) / max(1, len(A)) if A and B else 0.0


def resolve(yf, ticker, name):
    """Find the Yahoo symbol for a Trading 212 ticker and name."""
    t = str(ticker or "").upper().rstrip(".").replace(" ", "")
    best = None
    for q in [t, name] if name else [t]:
        if not q:
            continue
        try:
            quotes = yf.Search(q, max_results=12, news_count=0).quotes or []
        except Exception:
            quotes = []
        for qu in quotes:
            sym = qu.get("symbol") or ""
            if not sym or qu.get("quoteType") not in ("EQUITY", "ETF", "MUTUALFUND"):
                continue
            base = sym.split(".")[0].upper()
            suffix = "." + sym.split(".", 1)[1] if "." in sym else ""
            score = (3 if base == t else 0) + 2 * name_score(name, qu.get("longname") or qu.get("shortname"))
            pref = PREF.index(suffix) if suffix in PREF else len(PREF)
            cand = (score, -pref, sym, qu.get("longname") or qu.get("shortname") or "")
            if best is None or cand > best:
                best = cand
        if best and best[0] >= 3:
            break
    return (best[2], best[3]) if best and best[0] >= 1 else (None, None)


def series_from(df, sym, single):
    try:
        col = df["Close"] if single else df[sym]["Close"]
    except Exception:
        return []
    out = []
    for idx, v in col.items():
        if v is None or (isinstance(v, float) and math.isnan(v)) or v <= 0:
            continue
        out.append([idx.strftime("%Y-%m-%d"), round(float(v), 6)])
    return out


def download(yf, symbols):
    symbols = [s for s in dict.fromkeys(symbols) if s]
    if not symbols:
        return {}
    df = yf.download(symbols, period=PERIOD, interval=INTERVAL, auto_adjust=True, progress=False,
                     group_by="ticker", threads=True)
    single = len(symbols) == 1
    return {s: series_from(df, s, single) for s in symbols}


def currency(yf, sym):
    try:
        return yf.Ticker(sym).fast_info.get("currency") or ""
    except Exception:
        return ""


def fx_symbols(ccys):
    out = {}
    for c in ccys:
        c = (c or "").upper()
        if c and c not in ("GBP", "GBX", "GBPX") and c != "GBP":
            out[c] = f"GBP{c}=X"
    return out


# ---------------- mock data for local testing ----------------
def _mock_series(seed, vol=0.25, drift=0.07):
    h = int(hashlib.md5(seed.encode()).hexdigest()[:8], 16)
    out, p = [], 100.0
    d = datetime.date.today() - datetime.timedelta(weeks=260)
    d -= datetime.timedelta(days=d.weekday())
    for i in range(260):
        h = (h * 1103515245 + 12345) & 0x7FFFFFFF
        z = (h / 0x7FFFFFFF - 0.5) * 3.4
        p *= math.exp(drift / 52 + vol / math.sqrt(52) * z)
        out.append([(d + datetime.timedelta(weeks=i)).isoformat(), round(p, 4)])
    return out


def mock(q):
    if "ping" in q:
        return {"ok": True, "provider": "Mock data"}
    if "search" in q:
        t = q.get("search", [""])[0].strip().upper()[:8]
        return {"results": [{"symbol": t + ".L", "name": t.title() + " Holdings plc", "type": "EQUITY", "exchange": "London", "sector": "Industrials"},
                            {"symbol": t, "name": t.title() + " Global ETF", "type": "ETF", "exchange": "NYSEArca", "sector": ""}]}
    fx = {"USD": _mock_series("fx", 0.08, 0)}
    if "sectors" in q:
        vols = {"tech": .26, "comm": .22, "disc": .22, "stap": .14, "hlth": .16, "fin": .22, "indu": .2, "ener": .3, "matl": .21, "real": .22, "util": .17, "bond": .06, "gold": .15}
        return {"sectors": {k: {"symbol": s, "currency": "USD", "prices": _mock_series(s, vols[k])} for k, s in SECTOR_PROXIES.items()}, "fx": fx}
    items = json.loads(q.get("items", ["[]"])[0])[:MAX_ITEMS]
    res = {}
    for it in items:
        t = str(it.get("t", "")).upper().rstrip(".")
        vol = 0.6 if t in ("NNE", "OKLO", "SEDG") else 0.35 if t in ("NCLP", "NUCG", "WNUC", "NUKL", "NCLR", "CCJ") else 0.2
        res[it.get("t")] = {"symbol": it.get("s") or t + ".L", "name": it.get("n"), "currency": "GBp", "prices": _mock_series(t, vol)}
    return {"items": res, "fx": fx, "market": {"symbol": MARKET, "currency": "USD", "prices": _mock_series(MARKET, .15)}}


def search(yf, text):
    """Ticker search for the build-a-portfolio box: shares, ETFs and funds that match the text."""
    text = str(text or "").strip()[:40]
    if len(text) < 2:
        return {"results": []}
    try:
        quotes = yf.Search(text, max_results=10, news_count=0).quotes or []
    except Exception:
        quotes = []
    out = []
    for qu in quotes:
        sym, kind = qu.get("symbol") or "", qu.get("quoteType")
        if not sym or kind not in ("EQUITY", "ETF", "MUTUALFUND") or not SYM.match(sym):
            continue
        out.append({"symbol": sym, "name": qu.get("longname") or qu.get("shortname") or "", "type": kind,
                    "exchange": qu.get("exchDisp") or qu.get("exchange") or "", "sector": qu.get("sectorDisp") or qu.get("sector") or ""})
    suffix = lambda r: "." + r["symbol"].split(".", 1)[1] if "." in r["symbol"] else ""
    out.sort(key=lambda r: PREF.index(suffix(r)) if suffix(r) in PREF else len(PREF))  # London listings first
    return {"results": out[:8]}


# ---------------- real data ----------------
def live(q):
    import yfinance as yf
    if "ping" in q:
        return {"ok": True, "provider": "Yahoo Finance (yfinance)"}
    if "search" in q:
        return search(yf, q.get("search", [""])[0])
    if "sectors" in q:
        prices = download(yf, list(SECTOR_PROXIES.values()))
        fx = download(yf, ["GBPUSD=X"])
        return {"sectors": {k: {"symbol": s, "currency": "USD", "prices": prices.get(s, [])} for k, s in SECTOR_PROXIES.items()},
                "fx": {"USD": fx.get("GBPUSD=X", [])}}
    items = json.loads(q.get("items", ["[]"])[0])[:MAX_ITEMS]
    resolved = {}
    for it in items:
        t, n, s = str(it.get("t", ""))[:20], str(it.get("n", ""))[:120], str(it.get("s", ""))[:20]
        if s and SYM.match(s):
            resolved[t] = (s, n)
        else:
            sym, long = resolve(yf, t, n)
            resolved[t] = (sym, long) if sym else (None, None)
    syms = [v[0] for v in resolved.values() if v[0]]
    prices = download(yf, syms + [MARKET])
    ccy = {s: currency(yf, s) for s in syms}
    fxs = fx_symbols(set(ccy.values()) | {"USD"})
    fxp = download(yf, list(fxs.values()))
    res = {}
    for t, (sym, long) in resolved.items():
        if not sym:
            res[t] = {"error": "not found"}
        else:
            res[t] = {"symbol": sym, "name": long, "currency": ccy.get(sym, ""), "prices": prices.get(sym, [])}
    return {"items": res, "fx": {c: fxp.get(s, []) for c, s in fxs.items()},
            "market": {"symbol": MARKET, "currency": "USD", "prices": prices.get(MARKET, [])}}


def respond(query):
    q = parse_qs(query)
    try:
        body = mock(q) if os.environ.get("MOCK") else live(q)
        status = 200
    except Exception as e:  # never leak a stack trace to the browser
        body, status = {"error": "data source unavailable", "detail": type(e).__name__}, 502
    cache = "public, s-maxage=86400, stale-while-revalidate=604800" if status == 200 and "ping" not in q else "no-store"
    if "sectors" in q and status == 200:
        cache = "public, s-maxage=604800, stale-while-revalidate=2592000"
    return status, json.dumps(body, separators=(",", ":")), cache


class handler(BaseHTTPRequestHandler):
    def do_GET(self):
        status, body, cache = respond(urlparse(self.path).query)
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", cache)
        self.end_headers()
        self.wfile.write(body.encode())
