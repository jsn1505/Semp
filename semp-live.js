// Semp measured risk: fetches weekly prices through /api/history (yfinance on the server), converts them
// to pounds, and measures volatility, correlations and beta. Falls back silently when the API isn't there
// (opening index.html from disk, GitHub Pages without a server, or Yahoo being unavailable).
window.SEMP_LIVE = (() => {
  const API = window.SEMP_API || 'api/history';
  const WEEKS = 156, MIN_WEEKS = 52, SHRINK = 0.3, TTL = 7 * 864e5;
  let available = null, provider = '', sectorData = null;

  const cget = k => { try { const v = JSON.parse(localStorage.getItem('semp:' + k) || 'null'); return v && v.t > Date.now() ? v.d : undefined; } catch { return undefined; } };
  const cset = (k, d) => { try { localStorage.setItem('semp:' + k, JSON.stringify({ t: Date.now() + TTL, d })); } catch {} };
  async function get(params, ms = 55000) {
    const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), ms);
    try { const r = await fetch(API + '?' + new URLSearchParams(params), { signal: ctl.signal }); return r.ok ? await r.json() : null; }
    catch { return null; } finally { clearTimeout(to); }
  }
  async function ping() {
    if (available !== null) return available;
    if (location.protocol === 'file:') return (available = false);
    const d = await get({ ping: 1 }, 8000); available = !!(d && d.ok); provider = d && d.provider || ''; return available;
  }

  // Monday-of-week key, so weekly bars from different exchanges line up
  const wk = s => { const d = new Date(s + 'T12:00:00Z'), day = (d.getUTCDay() + 6) % 7; d.setUTCDate(d.getUTCDate() - day); return d.toISOString().slice(0, 10); };
  const toMap = rows => { const m = new Map(); for (const [d, p] of rows || []) if (p > 0) m.set(wk(d), p); return m; };
  // price in pounds: Yahoo's GBP<ccy>=X gives units of <ccy> per pound
  function inGBP(rows, ccy, fx) {
    const m = toMap(rows), c = String(ccy || '').toUpperCase();
    if (!c || c === 'GBP' || c === 'GBX' || c === 'GBP ') return m;
    const f = toMap(fx[c] || fx[ccy] || []); if (!f.size) return m;
    const out = new Map(); for (const [k, p] of m) { const r = f.get(k); if (r > 0) out.set(k, p / r); } return out;
  }
  const rets = m => { const ks = [...m.keys()].sort(), o = new Map(); for (let i = 1; i < ks.length; i++) o.set(ks[i], Math.log(m.get(ks[i]) / m.get(ks[i - 1]))); return o; };

  // Covariance (annualised) of several return series on their shared weeks, correlations shrunk toward the average
  function cov(series) {
    let keys = [...series[0].keys()]; for (const s of series.slice(1)) keys = keys.filter(k => s.has(k));
    keys = keys.sort().slice(-WEEKS); const T = keys.length; if (T < MIN_WEEKS) return null;
    const X = series.map(s => keys.map(k => s.get(k))), mu = X.map(a => a.reduce((x, y) => x + y, 0) / T);
    const C = X.map((a, i) => X.map((b, j) => a.reduce((s, x, t) => s + (x - mu[i]) * (b[t] - mu[j]), 0) / (T - 1) * 52));
    const sd = C.map((r, i) => Math.sqrt(r[i])); let avg = 0, n = 0;
    for (let i = 0; i < sd.length; i++) for (let j = i + 1; j < sd.length; j++) { avg += C[i][j] / (sd[i] * sd[j]); n++; } avg = n ? avg / n : 0;
    return { S: C.map((r, i) => r.map((v, j) => i === j ? v : (1 - SHRINK) * v + SHRINK * avg * sd[i] * sd[j])), sd, weeks: T, raw: C };
  }

  // Sector proxies (US sector funds, bonds, gold) -> real volatilities and correlations for the model
  async function sectors() {
    if (sectorData) return sectorData;
    let d = cget('sectors'); if (!d) { d = await get({ sectors: 1 }); if (d && d.sectors) cset('sectors', d); }
    if (!d || !d.sectors) return null;
    const keys = Object.keys(d.sectors).filter(k => (d.sectors[k].prices || []).length > MIN_WEEKS);
    const series = keys.map(k => rets(inGBP(d.sectors[k].prices, d.sectors[k].currency, d.fx || {})));
    const c = cov(series); if (!c) return null;
    const vol = {}, corr = {}; keys.forEach((k, i) => { vol[k] = c.sd[i]; corr[k] = {}; keys.forEach((k2, j) => corr[k][k2] = c.raw[i][j] / (c.sd[i] * c.sd[j])); });
    sectorData = { vol, corr, weeks: c.weeks, symbols: Object.fromEntries(keys.map(k => [k, d.sectors[k].symbol])) };
    return sectorData;
  }

  // Fetch each holding's prices (cached per ticker+symbol), in batches the server can handle in time
  async function enrich(p, onStep = () => {}) {
    if (!(await ping())) return { ok: false };
    const sec = sectors();
    const need = [], have = {};
    for (const h of p.holdings) { const key = 'h:' + (h.symbol || '') + ':' + h.ticker, c = cget(key); if (c) have[h.ticker] = c; else need.push(h); }
    let fx = cget('fx') || {}, market = cget('market') || null;
    for (let i = 0; i < need.length; i += 8) {
      onStep(`Fetching price history ${Math.min(i + 8, need.length)}/${need.length}`);
      const batch = need.slice(i, i + 8);
      const d = await get({ items: JSON.stringify(batch.map(h => ({ t: h.ticker, n: h.name || '', s: h.symbol || '' }))) });
      if (!d || !d.items) continue;
      Object.assign(fx, d.fx || {}); if (d.market && d.market.prices && d.market.prices.length) market = d.market;
      for (const h of batch) { const r = d.items[h.ticker]; if (r) { have[h.ticker] = r; if (!r.error && (r.prices || []).length) cset('h:' + (h.symbol || '') + ':' + h.ticker, r); } }
    }
    cset('fx', fx); if (market) cset('market', market);
    const mret = market ? rets(inGBP(market.prices, market.currency, fx)) : null;
    let measured = 0;
    for (const h of p.holdings) {
      const r = have[h.ticker]; h.live = r && !r.error ? { symbol: r.symbol, name: r.name, currency: r.currency } : { error: true };
      if (r && r.symbol && !h.symbol) h.liveSymbol = r.symbol;
      const rr = r && !r.error ? rets(inGBP(r.prices, r.currency, fx)) : null;
      h._rets = rr && rr.size > MIN_WEEKS ? rr : null; h.mvol = null; h.mbeta = null;
      if (h._rets) {
        measured++;
        const c1 = cov([h._rets]); h.mvol = c1 ? c1.sd[0] : null;
        if (mret) { const c2 = cov([h._rets, mret]); if (c2) h.mbeta = c2.raw[0][1] / c2.raw[1][1]; }
      }
    }
    p.live = { at: Date.now(), provider, measured, n: p.holdings.length, sectors: !!(await sec) };
    return { ok: true, measured };
  }

  // Holdings' covariance, pair by pair on each pair's shared weeks (a short-history stock doesn't shorten everyone else's),
  // with correlations shrunk toward their average
  function holdingCov(hs) {
    const w = hs.map((h, i) => [i, h._rets, h.mvol]).filter(x => x[1] && x[2]); if (!w.length) return null;
    const n = w.length, R = Array.from({ length: n }, () => new Array(n).fill(null));
    let avg = 0, cnt = 0;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const c = cov([w[i][1], w[j][1]]);
      if (c) { const r = c.raw[0][1] / (c.sd[0] * c.sd[1]); R[i][j] = R[j][i] = r; avg += r; cnt++; }
    }
    avg = cnt ? avg / cnt : .5;
    const S = w.map((a, i) => w.map((b, j) => i === j ? a[2] * a[2] : ((1 - SHRINK) * (R[i][j] ?? avg) + SHRINK * avg) * a[2] * b[2]));
    const weeks = Math.max(...w.map(x => Math.min(WEEKS, x[1].size)));
    return { idx: w.map(x => x[0]), S, weeks };
  }
  return { ping, enrich, sectors, holdingCov, get available() { return available; }, get provider() { return provider; }, get sectorData() { return sectorData; } };
})();
