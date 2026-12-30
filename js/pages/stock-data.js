// Stock page data. RELIANCE uses the exact Figma numbers from data.js (re-priced off the live quote where the
// number is a function of price: market cap, P/E, returns, upside, depth). Every other symbol gets deterministic
// stand-ins built from its live quote, so the page reads plausibly for any watchlist row and never flickers.
import { S } from '../store.js';
import {
  INSTRUMENTS, WHY_MOVING, DEPTH, TECHNICALS, FNO, STOCK_CORP, STOCK_NEWS, FUNDAMENTALS, ANALYST, SHAREHOLDING, ABOUT, NOTE,
  ALERTS, HOME_NEWS, HOME_CORP, T,
} from '../data.js';
import { num, roundTo, spct } from '../format.js';

// ------------------------------------------------------------------ helpers
function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}
const rnd = (sym, k) => hash(sym + '·' + k);
/** NSE tick bands used for the depth ladder: ₹0.10 from ₹1,000, ₹0.05 from ₹250, ₹0.01 below */
export const ladderTick = (p) => (p >= 1000 ? 0.1 : p >= 250 ? 0.05 : 0.01);
const snap = (v, t) => roundTo(Math.round(v / t) * t, 2);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export const isRel = (sym) => sym === 'RELIANCE';
export const nameOf = (sym) => INSTRUMENTS[sym]?.name || sym;

// ------------------------------------------------------------------ quote (fills fields the base data leaves out)
export function quoteOf(sym) {
  const q = S.quotes[sym];
  const i = INSTRUMENTS[sym] || q;
  const ltp = q.ltp, prev = q.prev, base = i.ltp ?? ltp;
  const t = ladderTick(prev);
  const open = i.open ?? snap(prev + (base - prev) * 0.3, t);
  const hi0 = i.high ?? snap(Math.max(open, base) * (1 + 0.0012 + rnd(sym, 'hi') * 0.002), t);
  const lo0 = i.low ?? snap(Math.min(open, base) * (1 - 0.0015 - rnd(sym, 'lo') * 0.003), t);
  const high = Math.max(q.high ?? -Infinity, hi0, ltp);
  const low = Math.min(q.low ?? Infinity, lo0, ltp);
  const vwap = q.vwap ?? snap((hi0 + lo0 + base) / 3, 0.05);
  const pdh = i.pdh ?? snap(prev * (1 + 0.004 + rnd(sym, 'pdh') * 0.006), t);
  const pdl = i.pdl ?? snap(prev * (1 - 0.004 - rnd(sym, 'pdl') * 0.006), t);
  const band = prev >= 1000 ? 0.1 : 0.05;
  const lc = i.lc ?? snap(prev * 0.9, band);
  const uc = i.uc ?? snap(prev * 1.1, band);
  const w52h = Math.max(i.w52h ?? snap(base * (1.14 + rnd(sym, '52h') * 0.32), t), high);
  const w52l = Math.min(i.w52l ?? snap(base * (0.86 - rnd(sym, '52l') * 0.2), t), low);
  return { ...q, ltp, prev, open, high, low, vwap, pdh, pdl, lc, uc, w52h, w52l, base, mis: q.mis || 5 };
}

// ------------------------------------------------------------------ volume
const SESSION = [T(9, 15), T(15, 30)];
export function volumeOf(sym) {
  if (isRel(sym) && S.candles?.RELIANCE) return S.candles.RELIANCE.filter((c) => c.day === 18).reduce((a, c) => a + (c.v || 0), 0);
  const q = S.quotes[sym];
  const full = (0.35 + rnd(sym, 'vol') * 0.9) * 7e9 / (INSTRUMENTS[sym]?.ltp || q.ltp);
  const f = clamp((S.clock.t - SESSION[0]) / (T(10, 41) - SESSION[0]), 0.1, 3.6);
  return Math.round(full * 0.3 * f);
}
/** "28.4 L" / "1.24 Cr" plus the rounded count that string stands for */
export function fmtVolume(v) {
  if (v >= 1e7) { const r = roundTo(v / 1e7, 2); return { s: `${r.toFixed(2)} Cr`, v: r * 1e7 }; }
  const r = roundTo(v / 1e5, 1); return { s: `${r.toFixed(1)} L`, v: r * 1e5 };
}

// ------------------------------------------------------------------ why it's moving
export function whyOf(sym) {
  if (isRel(sym)) return { items: WHY_MOVING, sources: 'Sources: NSE, BSE, CNBC-TV18 · Not investment advice' };
  const q = quoteOf(sym);
  const c = q.ltp - q.prev, p = (c / q.prev) * 100;
  const up = c >= 0;
  const al = ALERTS.find((a) => a.sym === sym);
  const mult = al && (al.sub.match(/([\d.]+×) volume/) || [])[1];
  const ctx = al && !mult ? al.sub.split(' · ')[1] : null;
  const vol = fmtVolume(volumeOf(sym)).s;
  const fromHigh = roundTo(q.high - q.ltp, 2), fromLow = roundTo(q.ltp - q.low, 2);
  const where = fromHigh <= 0 ? 'at the day’s high' : fromLow <= 0 ? 'at the day’s low' : fromHigh < fromLow ? `₹${num(fromHigh)} below the day’s high ₹${num(q.high)}` : `₹${num(fromLow)} above the day’s low ₹${num(q.low)}`;
  return {
    items: [
      { ic: up ? 'trending-up' : 'trend-down', h: up ? 'Up today' : 'Down today', t: `${up ? 'Up' : 'Down'} ${Math.abs(p).toFixed(2)}% at ₹${num(q.ltp)}, ${where}.` },
      { ic: 'shield-check', h: q.ltp >= q.vwap ? 'Above VWAP' : 'Below VWAP', t: `${q.ltp >= q.vwap ? 'Holding above' : 'Trading below'} VWAP ₹${num(q.vwap)}. Yesterday’s high was ₹${num(q.pdh)}, low ₹${num(q.pdl)}.` },
      { ic: 'layers', h: 'Volume', t: `${vol} shares traded so far${mult ? `, ${mult} the 20-day average` : ''}.${ctx ? ' ' + ctx[0].toUpperCase() + ctx.slice(1) + '.' : ' Opened at ₹' + num(q.open) + '.'}` },
    ],
    sources: 'Sources: NSE, BSE · Not investment advice',
  };
}

// ------------------------------------------------------------------ market depth
const REL_BIDS = new Map(DEPTH.bids.map(([o, q, p]) => [p.toFixed(2), [o, q]]));
const REL_ASKS = new Map(DEPTH.asks.map(([p, q, o]) => [p.toFixed(2), [o, q]]));
function level(sym, side, price) {
  if (isRel(sym)) {
    const k = (side === 'b' ? REL_BIDS : REL_ASKS).get(price.toFixed(2));
    if (k) return { orders: k[0], qty: k[1], price };
  }
  const h = hash(sym + side + price.toFixed(2));
  const scale = Math.sqrt(1240 / Math.max(price, 1));
  const qty = Math.max(1, Math.round(3100 * scale * (0.3 + 1.6 * h)));
  const orders = Math.max(1, Math.round(qty / (95 + 80 * hash(side + price.toFixed(2) + sym))));
  return { orders, qty, price };
}
export function depthOf(sym, levels = 5) {
  const q = S.quotes[sym];
  const t = isRel(sym) ? 0.1 : ladderTick(q.ltp);
  const bids = [], asks = [];
  for (let i = 0; i < levels; i++) {
    bids.push(level(sym, 'b', roundTo(q.bid - t * i, 2)));
    asks.push(level(sym, 'a', roundTo(q.ask + t * i, 2)));
  }
  const sum = (a, k) => a.reduce((s, x) => s + x[k], 0);
  const bq = sum(bids, 'qty'), aq = sum(asks, 'qty');
  const bidPct = Math.round((bq / (bq + aq)) * 100);
  return { bids, asks, tot: { bo: sum(bids, 'orders'), bq, ao: sum(asks, 'orders'), aq }, bidPct, askPct: 100 - bidPct, frac: bq / (bq + aq) };
}

// ------------------------------------------------------------------ technicals
function pivotsFrom(h, l, c) {
  const P = (h + l + c) / 3;
  const s = (v) => snap(v, 0.05);
  return [['S3', s(l - 2 * (h - P))], ['S2', s(P - (h - l))], ['S1', s(2 * P - h)], ['Pivot', s(P)], ['R1', s(2 * P - l)], ['R2', s(P + (h - l))], ['R3', s(h + 2 * (P - l))]];
}
const parse = (s) => +String(s).replace(/[^0-9.+-]/g, '');
export function techOf(sym) {
  const q = quoteOf(sym);
  const ltp = q.ltp;
  const levels = isRel(sym) ? TECHNICALS.pivots.filter((p) => p[0] !== 'LTP') : pivotsFrom(q.pdh, q.pdl, q.prev);
  const ladder = [...levels.map(([k, v]) => ({ k, v })), { k: 'LTP', v: ltp, ltp: true }].sort((a, b) => a.v - b.v || (a.ltp ? 1 : -1));
  const piv = levels.find((l) => l[0] === 'Pivot')[1];
  const below = levels.filter((l) => l[1] <= ltp).pop();
  const above = levels.find((l) => l[1] > ltp);
  let insight, itone;
  if (ltp >= piv) { insight = above ? `LTP above ${below[0]}, ${above[0]} next at ${num(above[1])}` : `LTP above R3 ${num(levels[6][1])}`; itone = 'up'; }
  else { const nb = levels.filter((l) => l[1] < ltp).pop(); insight = nb ? `LTP below ${above[0]}, ${nb[0]} next at ${num(nb[1])}` : `LTP below S3 ${num(levels[0][1])}`; itone = 'down'; }

  let mas, osc, counts;
  if (isRel(sym)) {
    mas = TECHNICALS.mas.map(([k, v]) => { const n = parse(v); return [k, num(n), ltp >= n ? 'Above' : 'Below', ltp >= n ? 'up' : 'down']; });
    osc = TECHNICALS.osc.map(([k, v, verdict]) => [k, v, verdict, verdict === 'Bullish' ? 'up' : verdict === 'Bearish' ? 'down' : 'flat']);
    counts = { bear: 2, neutral: 2, bull: 8 };
  } else {
    const c = ltp - q.prev, p = (c / q.prev) * 100;
    const s = clamp(p / 2.5, -1, 1);
    const ema = (n, k) => snap(ltp - c * k + ltp * (rnd(sym, 'ema' + n) - 0.5) * 0.012 * (n / 50), 0.01);
    mas = [['EMA 20', 20, 0.35], ['EMA 50', 50, 0.6], ['EMA 200', 200, 1.1]].map(([k, n, f]) => { const v = ema(n, f); return [k, num(v), ltp >= v ? 'Above' : 'Below', ltp >= v ? 'up' : 'down']; });
    const rsi = clamp(50 + p * 7 + (rnd(sym, 'rsi') - 0.5) * 6, 22, 82);
    const macd = roundTo(c * 0.16 + (rnd(sym, 'macd') - 0.5) * ltp * 0.0008, 2);
    const adx = clamp(14 + Math.abs(p) * 7 + rnd(sym, 'adx') * 6, 11, 45);
    osc = [
      ['RSI (14)', rsi.toFixed(1), rsi >= 60 ? 'Bullish' : rsi <= 40 ? 'Bearish' : 'Neutral', rsi >= 60 ? 'up' : rsi <= 40 ? 'down' : 'flat'],
      ['MACD (12, 26)', (macd > 0 ? '+' : macd < 0 ? '−' : '') + Math.abs(macd).toFixed(2), macd >= 0 ? 'Bullish' : 'Bearish', macd >= 0 ? 'up' : 'down'],
      ['ADX (14)', adx.toFixed(1), adx >= 25 ? 'Strong Trend' : 'Weak Trend', 'flat'],
    ];
    const bull = clamp(Math.round(5 + 3.5 * s), 1, 10), bear = clamp(Math.round(4 - 3 * s), 1, 10);
    counts = { bull, bear, neutral: Math.max(1, 12 - bull - bear) };
  }
  const { bull, bear } = counts;
  const verdict = bull >= bear + 3 ? 'Bullish' : bear >= bull + 3 ? 'Bearish' : 'Neutral';
  return { ladder, insight, itone, mas, osc, counts, verdict, vtone: verdict === 'Bullish' ? 'up' : verdict === 'Bearish' ? 'down' : 'flat' };
}

// ------------------------------------------------------------------ F&O
const NO_FNO = new Set(['RPOWER', 'RELINFRA']);
export function fnoOf(sym) {
  const q = S.quotes[sym];
  if (NO_FNO.has(sym)) return null;
  if (isRel(sym)) {
    const fut = roundTo(q.ltp + 4.7, 2);
    const prem = roundTo(fut - q.ltp, 2);
    return { fut: FNO.fut, price: fut, prem: `Premium ₹${num(prem)} (${((prem / q.ltp) * 100).toFixed(2)}%)`, tag: FNO.tag, ttone: 'up',
      rows: [['Open Interest', '8.12 Cr', '+4.6%', 'up'], ['Put Call Ratio', '0.94'], ['Max Pain', '1,240'], ['ATM IV', '21.6%'], ['Lot Size', '500']] };
  }
  const t = ladderTick(q.ltp);
  const base = INSTRUMENTS[sym]?.ltp || q.ltp;
  const premAbs = snap(base * (0.0022 + rnd(sym, 'prem') * 0.0024), t);
  const fut = roundTo(q.ltp + premAbs, 2);
  const up = q.ltp >= q.prev;
  const oiUp = rnd(sym, 'oi') > 0.28;
  const oiChg = (oiUp ? 1 : -1) * (0.8 + rnd(sym, 'oic') * 5.2);
  const tag = up ? (oiUp ? 'Long Build-up' : 'Short Covering') : (oiUp ? 'Short Build-up' : 'Long Unwinding');
  const step = base > 2000 ? 50 : base > 800 ? 20 : base > 300 ? 10 : base > 100 ? 5 : 1;
  const lot = Math.max(25, Math.round(8.2e5 / base / 25) * 25);
  const oi = (0.6 + rnd(sym, 'oiv') * 9.4).toFixed(2);
  return {
    fut: `${sym} DEC FUT`, price: fut, prem: `Premium ₹${num(premAbs)} (${((premAbs / q.ltp) * 100).toFixed(2)}%)`, tag, ttone: tag === 'Long Build-up' || tag === 'Short Covering' ? 'up' : 'down',
    rows: [['Open Interest', `${oi} Cr`, `${oiChg > 0 ? '+' : '−'}${Math.abs(oiChg).toFixed(1)}%`, oiChg > 0 ? 'up' : 'down'], ['Put Call Ratio', (0.62 + rnd(sym, 'pcr') * 0.66).toFixed(2)],
      ['Max Pain', num(Math.round(base / step) * step, 0)], ['ATM IV', `${(17 + rnd(sym, 'iv') * 19).toFixed(1)}%`], ['Lot Size', num(lot, 0)]],
  };
}

// ------------------------------------------------------------------ corporate actions + news
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dd = (n) => String(n).padStart(2, '0');
export function corpOf(sym) {
  if (isRel(sym)) return STOCK_CORP;
  const hc = HOME_CORP.find((c) => c.sym === sym);
  const f = FUND[sym];
  const list = [
    hc ? { d: hc.d, m: hc.m, t: 'Board Meeting · Q3 Results', r: 'Upcoming' } : { d: dd(12 + Math.floor(rnd(sym, 'q3') * 16)), m: 'Jan', t: 'Board Meeting · Q3 Results', r: 'Upcoming' },
    { d: dd(17 + Math.floor(rnd(sym, 'q2') * 14)), m: 'Oct', t: 'Quarterly Results', r: 'Q2 FY27' },
    { d: dd(8 + Math.floor(rnd(sym, 'agm') * 20)), m: MONTHS[5 + Math.floor(rnd(sym, 'agmm') * 3)], t: 'Annual General Meeting', r: 'AGM' },
  ];
  if (f && f.dps > 0) list.push({ d: dd(1 + Math.floor(rnd(sym, 'div') * 27)), m: MONTHS[5 + Math.floor(rnd(sym, 'divm') * 3)], t: 'Dividend', r: `₹${num(f.dps)} / share` });
  return list;
}

const SECTOR_NEWS = {
  'IT Services': ['Moneycontrol', '38m', 'IT stocks slip as US tech spending outlook stays cautious'],
  Banks: ['CNBC TV18', '41m', 'Banks in focus ahead of RBI’s liquidity review'],
  Metals: ['Business Standard', '26m', 'Metal index falls after weak China factory data'],
  Defence: ['CNBC TV18', '47m', 'Defence stocks extend gains on a strong order pipeline'],
  Telecom: ['Moneycontrol', '35m', 'Telecom stocks steady as subscriber additions improve'],
  'Consumer Tech': ['Moneycontrol', '29m', 'Quick commerce orders up sharply in the festive quarter'],
  Refineries: ['CNBC TV18', '41m', 'Crude eases overnight; refiners and OMCs in focus'],
  Construction: ['Business Standard', '44m', 'Infra order inflows stay strong in the December quarter'],
  'Power & Infra': ['CNBC TV18', '52m', 'Power demand rises 4% in the first half of December'],
};
export function newsOf(sym) {
  if (isRel(sym)) return { items: STOCK_NEWS, fresh: 3 };
  const q = S.quotes[sym];
  const up = q.ltp >= q.prev;
  const items = [{ src: 'ScoutQuest', ago: '2m', t: `${nameOf(sym)} trades ${up ? 'higher' : 'lower'} with volumes ${up ? 'above' : 'near'} average` }];
  for (const n of HOME_NEWS.filter((x) => x.sym === sym)) items.push({ src: 'Moneycontrol', ago: n.ago.replace(' min ago', 'm').replace(' hr ago', 'h'), t: n.t });
  const sn = SECTOR_NEWS[FUND[sym]?.group];
  if (sn) items.push({ src: sn[0], ago: sn[1], t: sn[2] });
  items.push(STOCK_NEWS[3]);
  return { items, fresh: items.filter((n) => /m$/.test(n.ago)).length };
}

// ------------------------------------------------------------------ fundamentals, peers, analysts, holders, about
// mcap0/eps/bv/dps at the base LTP in data.js; market cap, P/E, P/B, yield and returns re-price off the live LTP.
const FUND = {
  RELIANCE: { group: 'Refineries', mcap: 1678509, eps: 70.66, ipe: 13.75, bv: 697.88, roe: 8.69, roce: 10.38, dps: 6.0, de: '0.43', ret: [1.62, -3.84, 2.41, -14.63, -4.19, 14.09] },
  ONGC: { group: 'Refineries', mcap: 304240, eps: 30.61, ipe: 13.75, bv: 227.0, roe: 12.6, roce: 14.9, dps: 12.25, de: '0.48', ret: [0.84, -2.1, 3.6, -9.8, 38.4, 112.6] },
  IOC: { group: 'Refineries', mcap: 207510, eps: 35.49, ipe: 13.75, bv: 139.0, roe: 18.8, roce: 15.1, dps: 7.0, de: '0.79', ret: [0.42, -1.6, 4.9, -10.16, 76.2, 98.4] },
  BPCL: { group: 'Refineries', mcap: 126860, eps: 36.5, ipe: 13.75, bv: 179.0, roe: 21.5, roce: 17.7, dps: 10.5, de: '0.71', ret: [-0.62, -4.4, 1.2, -21.14, 31.7, 41.8] },
  HINDPETRO: { group: 'Refineries', mcap: 83860, eps: 6.7726, ipe: 13.75, bv: 220.0, roe: 3.2, roce: 6.1, dps: 3.15, de: '1.42', ret: [0.36, -2.8, 6.1, -17.24, 88.3, 72.9] },
  TCS: { group: 'IT Services', mcap: 923110, eps: 134.2, ipe: 24.6, bv: 263.0, roe: 51.2, roce: 64.3, dps: 76.0, de: '0.00', ret: [-2.41, -6.3, -11.2, -38.2, -24.6, 12.4] },
  INFY: { group: 'IT Services', mcap: 449120, eps: 64.8, ipe: 24.6, bv: 216.0, roe: 29.8, roce: 38.6, dps: 43.0, de: '0.00', ret: [1.12, -5.1, -9.6, -42.1, -28.4, 4.3] },
  HDFCBANK: { group: 'Banks', mcap: 1321940, eps: 44.1, ipe: 16.8, bv: 330.0, roe: 14.1, roce: 7.6, dps: 11.0, de: '—', ret: [-0.94, 1.8, 3.2, 11.6, 28.4, 46.1] },
  SBIN: { group: 'Banks', mcap: 1007960, eps: 86.2, ipe: 9.1, bv: 590.0, roe: 17.3, roce: 6.4, dps: 15.9, de: '—', ret: [0.38, 4.6, 9.1, 34.5, 92.6, 287.4] },
  BEL: { group: 'Defence', mcap: 302520, eps: 7.92, ipe: 48.1, bv: 26.4, roe: 27.4, roce: 36.2, dps: 2.4, de: '0.00', ret: [4.86, 9.2, 14.8, 38.6, 312.4, 726.1] },
  TATASTEEL: { group: 'Metals', mcap: 197050, eps: 3.28, ipe: 21.3, bv: 72.4, roe: 4.6, roce: 8.1, dps: 3.6, de: '1.02', ret: [-3.12, -5.6, 2.2, 5.2, 41.8, 168.3] },
  ETERNAL: { group: 'Consumer Tech', mcap: 395380, eps: 1.31, ipe: 96.4, bv: 33.1, roe: 2.1, roce: 2.9, dps: 0, de: '0.06', ret: [3.94, 7.1, 12.6, 48.3, 488.2, 0] },
  LT: { group: 'Construction', mcap: 590860, eps: 125.3, ipe: 29.8, bv: 680.0, roe: 15.9, roce: 14.2, dps: 34.0, de: '1.21', ret: [-1.08, 2.4, 6.8, 12.4, 104.6, 214.8] },
  BHARTIARTL: { group: 'Telecom', mcap: 1171780, eps: 48.9, ipe: 41.5, bv: 245.0, roe: 26.4, roce: 17.8, dps: 16.0, de: '1.08', ret: [0.92, 3.6, 8.4, 21.7, 146.2, 288.6] },
  RPOWER: { group: 'Power & Infra', mcap: 17280, eps: 0.98, ipe: 24.1, bv: 39.6, roe: 2.4, roce: 6.8, dps: 0, de: '0.92', ret: [-1.6, -8.2, -14.4, 4.1, 212.4, 486.2] },
  RELINFRA: { group: 'Power & Infra', mcap: 10160, eps: 9.2, ipe: 19.2, bv: 312.0, roe: 3.1, roce: 5.2, dps: 0, de: '0.48', ret: [1.4, -6.6, -12.1, -18.6, 96.8, 402.1] },
};
const GROUP_LABEL = { Refineries: 'Refineries · By Market Cap', 'IT Services': 'IT Services · By Market Cap', Banks: 'Banks · By Market Cap', 'Power & Infra': 'Power & Infra · By Market Cap' };
const NIFTY_BIG = ['RELIANCE', 'HDFCBANK', 'BHARTIARTL', 'SBIN', 'TCS', 'INFY', 'LT', 'ETERNAL', 'BEL', 'TATASTEEL'];

const base = (sym) => INSTRUMENTS[sym]?.ltp || S.quotes[sym].ltp;
const live = (sym) => S.quotes[sym].ltp / base(sym);
/** live return from a return quoted at the base LTP */
const reprice = (r, k) => (r === 0 ? null : ((1 + r / 100) * k - 1) * 100);

export function fundOf(sym) {
  const f = FUND[sym];
  if (!f) return null;
  const ltp = S.quotes[sym].ltp, k = live(sym);
  const mcap = Math.round(f.mcap * k);
  const left = [['Market Cap', `₹${num(mcap, 0)} Cr`], ['P/E Ratio', (ltp / f.eps).toFixed(2)], ['Industry P/E', f.ipe.toFixed(2)], ['P/B Ratio', (ltp / f.bv).toFixed(2)], ['Book Value', `₹${num(f.bv)}`]];
  const right = [['ROE', `${f.roe.toFixed(2)}%`], ['ROCE', `${f.roce.toFixed(2)}%`], ['EPS', `₹${num(f.eps)}`], ['Dividend Yield', `${((f.dps / ltp) * 100).toFixed(2)}%`], ['Debt to Equity', f.de]];
  const rows = left.map((l, i) => [...l, ...right[i]]);
  const returns = ['1W', '1M', '3M', '1Y', '3Y', '5Y'].map((p, i) => [p, reprice(f.ret[i], k)]);
  return isRel(sym) && k === 1 ? { rows: FUNDAMENTALS.rows, returns: FUNDAMENTALS.returns } : { rows, returns };
}

export function peersOf(sym) {
  const f = FUND[sym];
  let group = f?.group, syms = group ? Object.keys(FUND).filter((s) => FUND[s].group === group && S.quotes[s]) : [];
  let label = GROUP_LABEL[group];
  if (syms.length < 2) { syms = [sym, ...NIFTY_BIG.filter((s) => s !== sym)].slice(0, 5); label = 'NIFTY 50 · By Market Cap'; }
  const rows = syms.map((s) => {
    const q = S.quotes[s], g = FUND[s], k = live(s);
    return { sym: s, name: nameOf(s), ltp: q.ltp, d1: ((q.ltp - q.prev) / q.prev) * 100, y1: reprice(g.ret[3], k), mcap: Math.round(g.mcap * k), pe: q.ltp / g.eps };
  }).sort((a, b) => b.mcap - a.mcap);
  return { label, rows };
}

const HOLDERS = {
  RELIANCE: [50.44, 21.72, 16.67], ONGC: [58.89, 20.4, 7.6], IOC: [51.5, 18.2, 7.9], BPCL: [52.98, 21.6, 13.1], HINDPETRO: [54.9, 17.6, 14.2],
  TCS: [71.77, 12.4, 10.9], INFY: [14.43, 37.6, 32.2], HDFCBANK: [0, 36.3, 48.9], SBIN: [57.43, 25.1, 10.4], BEL: [51.14, 21.9, 17.6],
  TATASTEEL: [33.19, 25.8, 18.4], ETERNAL: [0, 27.2, 44.6], LT: [0, 39.4, 19.1], BHARTIARTL: [53.06, 19.6, 22.4], RPOWER: [23.24, 2.1, 9.8], RELINFRA: [18.41, 3.6, 12.2],
};
export function holdersOf(sym) {
  if (isRel(sym)) return SHAREHOLDING;
  const [p, d, fi] = HOLDERS[sym] || [45, 20, 18];
  const pub = roundTo(100 - p - d - fi, 2);
  const ch = (k) => roundTo((rnd(sym, 'sh' + k) - 0.45) * 1.2, 2);
  return [['Promoters', p, p ? ch('p') : 0], ['DII', d, ch('d')], ['FII', fi, ch('f')], ['Public', pub, ch('u')]];
}

export function analystOf(sym) {
  const ltp = S.quotes[sym].ltp;
  if (isRel(sym)) {
    const target = 1560;
    return { n: ANALYST.n, target, up: ((target - ltp) / ltp) * 100, rows: ANALYST.rows, verdict: 'Buy' };
  }
  const n = 14 + Math.floor(rnd(sym, 'an') * 26);
  const bias = rnd(sym, 'bias');
  const buy = Math.round(n * (0.35 + bias * 0.5)), sell = Math.round(n * (1 - bias) * 0.22), hold = n - buy - sell;
  const target = Math.round(base(sym) * (1.04 + rnd(sym, 'tgt') * 0.2) / (base(sym) > 500 ? 10 : 1)) * (base(sym) > 500 ? 10 : 1);
  const pctOf = (x) => Math.round((x / n) * 100);
  const rows = [['Buy', buy, pctOf(buy)], ['Hold', hold, 100 - pctOf(buy) - pctOf(sell)], ['Sell', sell, pctOf(sell)]];
  const verdict = buy / n >= 0.6 ? 'Buy' : sell / n >= 0.4 ? 'Sell' : 'Hold';
  return { n, target, up: ((target - ltp) / ltp) * 100, rows, verdict };
}

const ABOUTS = {
  ONGC: ['India’s largest producer of crude oil and natural gas, majority owned by the Government of India.', 'Oil & Gas · Exploration', 'NIFTY 50', 'INE213A01029'],
  IOC: ['India’s largest oil refiner and fuel retailer by capacity, a Maharatna public-sector company.', 'Oil & Gas · Refineries', 'NIFTY NEXT 50', 'INE242A01010'],
  BPCL: ['State-owned refiner and fuel marketer with refineries at Mumbai, Kochi and Bina.', 'Oil & Gas · Refineries', 'NIFTY 100', 'INE029A01011'],
  HINDPETRO: ['State-owned refiner and marketer of petroleum products, a subsidiary of ONGC.', 'Oil & Gas · Refineries', 'NIFTY NEXT 50', 'INE094A01015'],
  TCS: ['India’s largest IT services company by revenue, part of the Tata group.', 'IT · Services', 'NIFTY 50 · SENSEX', 'INE467B01029'],
  INFY: ['Global IT services and consulting company headquartered in Bengaluru.', 'IT · Services', 'NIFTY 50 · SENSEX', 'INE009A01021'],
  HDFCBANK: ['India’s largest private-sector bank by assets, after its 2023 merger with HDFC Ltd.', 'Banks · Private', 'NIFTY 50 · SENSEX', 'INE040A01034'],
  SBIN: ['India’s largest bank by assets and branches, majority owned by the Government of India.', 'Banks · Public', 'NIFTY 50 · SENSEX', 'INE062A01020'],
  BEL: ['Navratna defence company making radars, electronic warfare systems and avionics for the armed forces.', 'Aerospace & Defence', 'NIFTY 50', 'INE263A01024'],
  TATASTEEL: ['Tata group steelmaker with plants in India, the Netherlands and the UK.', 'Metals · Steel', 'NIFTY 50 · SENSEX', 'INE081A01020'],
  ETERNAL: ['Parent of Zomato, Blinkit, District and Hyperpure, spanning food delivery and quick commerce.', 'Consumer Services · E-commerce', 'NIFTY 50 · SENSEX', 'INE758T01015'],
  LT: ['Engineering and construction group spanning infrastructure, energy, defence and technology services.', 'Construction · Engineering', 'NIFTY 50 · SENSEX', 'INE018A01030'],
  BHARTIARTL: ['Telecom operator with mobile, broadband and enterprise services in India and Africa.', 'Telecom · Services', 'NIFTY 50 · SENSEX', 'INE397D01024'],
  RPOWER: ['Power producer with thermal, gas and solar projects, part of the Reliance Group.', 'Power · Generation', 'NIFTY 500', 'INE614G01033'],
  RELINFRA: ['Infrastructure developer in power distribution, roads, metro rail and defence.', 'Infrastructure', 'NIFTY 500', 'INE036A01016'],
};
export function aboutOf(sym) {
  if (isRel(sym)) return ABOUT;
  const a = ABOUTS[sym];
  if (!a) return { t: `${nameOf(sym)} is listed on NSE and BSE.`, rows: [['Sector', '—'], ['Index', '—'], ['ISIN', '—']] };
  return { t: a[0], rows: [['Sector', a[1]], ['Index', a[2]], ['ISIN', a[3]]] };
}

export const defaultNotes = (sym) => (isRel(sym) ? [{ t: NOTE.t, when: NOTE.when }] : []);
export { spct };
