// Semp risk model: look-through exposures, shrunk covariance, equilibrium returns,
// constrained mean-variance optimisation, Monte Carlo projections and stress tests.
window.SEMP_MODEL = (() => {
  const D = window.SEMP_DATA;
  const K = D.SECTORS.map(s => s[0]), N = K.length, idx = Object.fromEntries(K.map((k, i) => [k, i]));
  const EQ = K.slice(0, 11);

  // Long-run annual volatility assumptions (illustrative, sterling investor).
  const VOL = { tech: .24, comm: .21, disc: .21, stap: .14, hlth: .16, fin: .21, indu: .19, ener: .27, matl: .22, real: .21, util: .16, bond: .065, gold: .15, cash: .005 };
  const IDIO = 0.30;   // extra company-specific volatility of a single stock
  const RF = 0.035;    // cash return assumption
  const DELTA = 3;     // market risk aversion for equilibrium returns
  const SHRINK = 0.3;  // weight on the constant-correlation target

  function corr(a, b) {
    if (a === b) return 1;
    if (a === 'cash' || b === 'cash') return 0;
    const pair = (x, y) => (a === x && b === y) || (a === y && b === x);
    if (pair('bond', 'gold')) return .3;
    if (a === 'gold' || b === 'gold') return .05;
    const def = new Set(['stap', 'hlth', 'util', 'real']);
    if (a === 'bond' || b === 'bond') { const o = a === 'bond' ? b : a; return def.has(o) ? .2 : .1; }
    if (pair('tech', 'comm')) return .8; if (pair('tech', 'disc')) return .75; if (pair('comm', 'disc')) return .7;
    if (pair('fin', 'indu') || pair('matl', 'indu')) return .7; if (pair('matl', 'ener')) return .6;
    if (def.has(a) && def.has(b)) return .5;
    if (def.has(a) || def.has(b) || a === 'ener' || b === 'ener') return .45;
    return .6;
  }
  // Shrink the equity-block correlations toward their average (Ledoit-Wolf style constant-correlation target).
  let eqAvg = 0, cnt = 0; for (const a of EQ) for (const b of EQ) if (a < b) { eqAvg += corr(a, b); cnt++; } eqAvg /= cnt;
  const C = K.map(a => K.map(b => {
    const r = corr(a, b);
    return a !== b && EQ.includes(a) && EQ.includes(b) ? (1 - SHRINK) * r + SHRINK * eqAvg : r;
  }));
  const S = K.map((a, i) => K.map((b, j) => C[i][j] * VOL[a] * VOL[b]));
  let SOURCE = 'assumed';
  const mv = (M, v) => M.map(r => r.reduce((s, x, j) => s + x * v[j], 0));
  const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);

  // Market portfolio used to back out equilibrium (Black-Litterman prior) returns.
  const mkt = new Array(N).fill(0);
  for (const [k, v] of Object.entries(D.INDEX.acwi.w)) mkt[idx[k]] = 0.6 * v / 100;
  mkt[idx.bond] = .35; mkt[idx.gold] = .03; mkt[idx.cash] = .02;
  const MU = mv(S, mkt).map(x => RF + DELTA * x); MU[idx.cash] = RF;
  let FRONT = null;

  // Replace the assumed volatilities and correlations with measured ones (sectors measured from fund prices).
  // Arrays are updated in place so everything holding a reference sees the new values.
  function calibrate(vol, corrM, label) {
    for (const k of K) if (vol[k] > 0) VOL[k] = vol[k];
    const eqK = EQ.filter(k => corrM[k]); let a = 0, n = 0;
    for (const x of eqK) for (const y of eqK) if (x < y && isFinite(corrM[x][y])) { a += corrM[x][y]; n++; } a = n ? a / n : eqAvg;
    K.forEach((x, i) => K.forEach((y, j) => {
      let r = C[i][j];
      if (i !== j && corrM[x] && isFinite(corrM[x][y])) r = EQ.includes(x) && EQ.includes(y) ? (1 - SHRINK) * corrM[x][y] + SHRINK * a : corrM[x][y];
      C[i][j] = r; S[i][j] = r * VOL[x] * VOL[y];
    }));
    const m2 = mv(S, mkt); K.forEach((k, i) => MU[i] = k === 'cash' ? RF : RF + DELTA * m2[i]);
    FRONT = null; SOURCE = label || 'measured';
  }

  // ---- classification and look-through ----
  // Names that look like funds rather than companies.
  const FUNDISH = /\b(ETF|ETC|UCITS|FUND|TRACKER|ACC|DIST|ISHARES|VANGUARD|SPDR|INVESCO|XTRACKERS|AMUNDI|WISDOMTREE|VANECK|GLOBAL X|LYXOR|L&G|LEGAL & GENERAL|INDEX FUND|INVESTMENT TRUST)\b/;
  const isFundName = h => FUNDISH.test(String(h.name || '').toUpperCase());
  function classify(h) {
    if (h.cls) return h.cls;
    const t = String(h.ticker || '').toUpperCase().trim(), nm = String(h.name || '').toUpperCase();
    const fundish = FUNDISH.test(nm);
    if (!fundish && D.STOCK[t]) return 'stk:' + D.STOCK[t];
    const hay = t + ' ' + nm;
    for (const [re, key, needFund] of D.FUNDS) { if (needFund && !fundish) continue; if (re.test(hay)) return 'idx:' + key; }
    if (D.STOCK[t]) return 'stk:' + D.STOCK[t];
    return 'unk';
  }
  function mapOf(cls) {
    const v = new Array(N).fill(0);
    if (cls.startsWith('stk:')) v[idx[cls.slice(4)]] = 1;
    else { const ix = D.INDEX[cls.startsWith('idx:') ? cls.slice(4) : 'acwi']; let t = 0;
      for (const [k, x] of Object.entries(ix.w)) { v[idx[k]] += x; t += x; } for (let i = 0; i < N; i++) v[i] /= t; }
    return v;
  }
  // x: exposures used by the risk model (unclassified holdings stand in as a global index);
  // shown: exposures for display, with unclassified money kept separate instead of being smeared across sectors.
  function exposure(hs) {
    const tot = hs.reduce((s, h) => s + h.value, 0) || 1, x = new Array(N).fill(0), shown = new Array(N).fill(0);
    let single = 0, unknown = 0, idioVar = 0;
    for (const h of hs) {
      const w = h.value / tot, cls = classify(h); h.clsNow = cls; h.map = mapOf(cls);
      h.map.forEach((v, i) => { x[i] += w * v; if (cls !== 'unk') shown[i] += w * v; });
      const stock = cls.startsWith('stk:') || (cls === 'unk' && !isFundName(h));
      h.isFund = !stock;
      if (stock) { single += w; idioVar += w * w * IDIO * IDIO; }
      if (cls === 'unk') unknown += w;
    }
    return { x, shown, single, unknown, idioVar };
  }
  const stats = (x, idioVar = 0) => { const v = dot(x, mv(S, x)) + idioVar; return { mu: dot(x, MU), sigma: Math.sqrt(Math.max(v, 0)) }; };

  // ---- constrained mean-variance (long only, caps) via projected gradient ----
  const LO = new Array(N).fill(0);
  const HI = K.map(k => (k === 'bond' ? .9 : k === 'gold' ? .1 : k === 'cash' ? .6 : Math.min(.35, 2.5 * (D.INDEX.acwi.w[k] || 0) / 100 + .02)));
  function project(v) {
    let lo = -2, hi = 2;
    for (let it = 0; it < 60; it++) { const m = (lo + hi) / 2, s = v.reduce((a, x, i) => a + Math.min(HI[i], Math.max(LO[i], x - m)), 0); if (s > 1) lo = m; else hi = m; }
    const m = (lo + hi) / 2; return v.map((x, i) => Math.min(HI[i], Math.max(LO[i], x - m)));
  }
  function mvo(lambda) {
    let w = project(mkt.slice()); const L = lambda * S.reduce((s, r, i) => s + r[i], 0) + 1e-9, step = 1 / L;
    for (let it = 0; it < 1500; it++) { const g = mv(S, w); w = project(w.map((x, i) => x + step * (MU[i] - lambda * g[i]))); }
    return w;
  }
  function frontier() {
    if (FRONT) return FRONT;
    FRONT = [];
    for (let i = 0; i <= 36; i++) { const lam = Math.exp(Math.log(0.6) + i / 36 * (Math.log(400) - Math.log(0.6))); const w = mvo(lam); FRONT.push({ lam, w, ...stats(w) }); }
    FRONT.sort((a, b) => a.sigma - b.sigma);
    return FRONT;
  }
  function target(sig) {
    const F = frontier(); let lo = F[0].lam, hi = F[F.length - 1].lam;
    // bisection on lambda for the requested volatility (larger lambda = lower risk)
    let a = Math.min(lo, hi), b = Math.max(lo, hi), best = null;
    for (let it = 0; it < 28; it++) { const m = Math.sqrt(a * b), w = mvo(m), s = stats(w); best = { w, ...s }; if (s.sigma > sig) a = m; else b = m; }
    return best;
  }

  // ---- Monte Carlo ----
  function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function simulate(model, V0, mu, sigma, years, paths = 1500) {
    const M = Math.max(12, Math.round(years * 12)), r = rng(42), out = Array.from({ length: M + 1 }, () => new Float64Array(paths));
    const gauss = () => { let u = 0, v = 0; while (u === 0) u = r(); v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
    const tdraw = df => { let c = 0; for (let i = 0; i < df; i++) { const g = gauss(); c += g * g; } return gauss() / Math.sqrt(c / df) * Math.sqrt((df - 2) / df); };
    const pc = .02, pk = .15, fk = pc / (pc + pk), muK = mu - .25, muC = (mu - fk * muK) / (1 - fk);
    const dds = new Float64Array(paths); let below = 0;
    for (let p = 0; p < paths; p++) {
      let v = V0, peak = V0, dd = 0, crisis = false; out[0][p] = V0;
      for (let m = 1; m <= M; m++) {
        let m_, s_, e;
        if (model === 'regime') { crisis = crisis ? r() > pk : r() < pc; m_ = crisis ? muK : muC; s_ = sigma * (crisis ? 1.9 : 0.8); e = gauss(); }
        else { m_ = mu; s_ = sigma; e = model === 'fat' ? tdraw(4) : gauss(); }
        v *= Math.exp((m_ - s_ * s_ / 2) / 12 + s_ / Math.sqrt(12) * e);
        out[m][p] = v; if (v > peak) peak = v; dd = Math.max(dd, 1 - v / peak);
      }
      dds[p] = dd; if (v < V0) below++;
    }
    const q = (arr, f) => { const s = Array.from(arr).sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(f * s.length))]; };
    const bands = out.map(a => { const s = Array.from(a).sort((x, y) => x - y), g = f => s[Math.min(s.length - 1, Math.floor(f * s.length))]; return [g(.05), g(.25), g(.5), g(.75), g(.95)]; });
    return { bands, months: M, below: below / paths, ddMed: q(dds, .5), dd90: q(dds, .9) };
  }

  // ---- risk scale (based on the EU/UK SRRI volatility bands) ----
  const SRRI = [.005, .02, .05, .10, .15, .25];
  const srri = s => 1 + SRRI.filter(b => s >= b).length;
  const refs = () => {
    const mk = o => { const v = new Array(N).fill(0); for (const [k, x] of Object.entries(o)) v[idx[k]] = x; return v; };
    const eq = f => { const o = {}; for (const [k, v] of Object.entries(D.INDEX.acwi.w)) o[k] = f * v / 100; return o; };
    const nd = {}; for (const [k, v] of Object.entries(D.INDEX.ndx.w)) nd[k] = v / 100;
    return [
      ['cash savings', stats(mk({ cash: 1 }))], ['a bond fund', stats(mk({ bond: 1 }))],
      ['a cautious mix (40% shares)', stats(mk({ ...eq(.4), bond: .6 }))], ['a balanced mix (60% shares)', stats(mk({ ...eq(.6), bond: .4 }))],
      ['a global stock index fund', stats(mk(eq(1)))], ['a Nasdaq-100 tracker', stats(mk(nd))],
      ['a single tech stock', stats(mk({ tech: 1 }), IDIO * IDIO)],
    ];
  };

  function stress(hs, shocks) {
    const tot = hs.reduce((s, h) => s + h.value, 0) || 1; let loss = 0; const per = [];
    for (const h of hs) { const r = h.map.reduce((s, v, i) => s + v * (shocks[K[i]] || 0) / 100, 0); per.push({ h, r, d: h.value * r }); loss += h.value * r; }
    return { pct: loss / tot, amount: loss, per };
  }
  return { K, N, idx, VOL, MU, S, RF, IDIO, classify, isFundName, calibrate, get source() { return SOURCE; }, mapOf, exposure, stats, frontier, target, simulate, srri, refs, stress, mkt };
})();
