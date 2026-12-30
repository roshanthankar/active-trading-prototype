// Chart card: toolbar, legend, SVG candles with VWAP / EMA 20 / volume, crosshair,
// plan lines linked to the order window (drag + snap) and position lines you can drag to modify.
import { useRef, useState, useEffect } from 'preact/hooks';
import { S, set, emit } from './store.js';
import { html, Icon, Kbd, tipOn, tipOff, openMenu } from './ui.js';
import { num, snum, spct, sinr, inr, roundTo, cx } from './format.js';
import { resolve, setPlanLine } from './orderwindow.js';
import { position, worstCase, slOutcome, modifySL, modifyTarget, exitPosition, toast, dismiss, cancelTarget, cancelSL, cancelGTT, activeGTT } from './engine.js';
// After a tag's × acts, the chart rescales and another tag (e.g. the position's “exit at market” ×) can slide into the same spot:
// for 0.8 s, ignore a × click at the spot of the last one. A deliberate click on a different tag still works.
let lastClose = null, lastCloseTimer = 0;
import { T } from './data.js';

const W = 1048, PLOT_W = 982;
let H = 316, PRICE_H = 248, AXIS_Y = 294; // set per render (expanded chart is taller, never stretched)
const LAST_X = 832.5; // x of the newest candle (leaves room on the right for zones and tags)

// exact tag widths: measure with the same font the SVG text uses (10 px, letter-spacing 0.1 px)
let mctx = null;
function textW(s, weight = 500) {
  if (!mctx) mctx = document.createElement('canvas').getContext('2d');
  mctx.font = `${weight} 10px 'Inter Display', 'Inter', ui-sans-serif, system-ui, sans-serif`;
  return mctx.measureText(s).width + s.length * 0.1;
}

// ------------------------------------------------------------------ data
function seeded(seed) { let s = seed; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }
const synthCache = {};
function synthCandles(sym) {
  if (synthCache[sym]) return synthCache[sym];
  const q = S.quotes[sym];
  const rnd = seeded(sym.split('').reduce((a, c) => a + c.charCodeAt(0), 0) * 97);
  const out = [];
  let p = q.prev * (1 + (rnd() - 0.5) * 0.01);
  for (let i = 0; i < 41; i++) { const o = p; p = p * (1 + (rnd() - 0.5) * 0.004); out.push({ t: T(12, 5) + i * 300, day: 17, o, c: p, h: Math.max(o, p) * (1 + rnd() * 0.0015), l: Math.min(o, p) * (1 - rnd() * 0.0015), v: 40000 + rnd() * 60000 }); }
  out[40].c = q.prev;
  p = q.open || q.prev;
  for (let i = 0; i < 18; i++) {
    const o = i ? out[out.length - 1].c : p; const target = q.ltp; const frac = (i + 1) / 18;
    const c = o + (target - o) * (0.3 + frac * 0.4) + (rnd() - 0.5) * q.ltp * 0.002;
    out.push({ t: T(9, 15) + i * 300, day: 18, o, c: i === 17 ? q.ltp : c, h: Math.max(o, c) * (1 + rnd() * 0.0012), l: Math.min(o, c) * (1 - rnd() * 0.0012), v: 50000 + rnd() * 80000 });
  }
  let ema = out[0].c; let vw = 0, vv = 0;
  for (const c of out) { ema = ema + (2 / 21) * (c.c - ema); c.ema = ema; if (c.day === 18) { vw += ((c.h + c.l + c.c) / 3) * c.v; vv += c.v; c.vwap = vw / vv; } }
  synthCache[sym] = out;
  return out;
}
function candlesFor(sym, tf) {
  let cs = S.candles[sym] || synthCandles(sym);
  if (sym !== 'RELIANCE') { const last = cs[cs.length - 1]; const q = S.quotes[sym]; last.c = q.ltp; last.h = Math.max(last.h, q.ltp); last.l = Math.min(last.l, q.ltp); }
  if (tf === '15m' || tf === '1h') {
    const n = tf === '15m' ? 3 : 12; const out = [];
    for (let i = 0; i < cs.length; i += n) {
      const g = cs.slice(i, i + n); if (!g.length) continue;
      out.push({ t: g[0].t, day: g[0].day, o: g[0].o, c: g[g.length - 1].c, h: Math.max(...g.map((x) => x.h)), l: Math.min(...g.map((x) => x.l)), v: g.reduce((a, x) => a + x.v, 0), ema: g[g.length - 1].ema, vwap: g[g.length - 1].vwap });
    }
    return out;
  }
  if (tf === '1m') {
    const out = []; const src = cs.slice(-12);
    for (const c of src) { for (let k = 0; k < 5; k++) { const f0 = k / 5, f1 = (k + 1) / 5; const o = c.o + (c.c - c.o) * f0, cl = c.o + (c.c - c.o) * f1; out.push({ t: c.t + k * 60, day: c.day, o, c: cl, h: Math.max(o, cl) + (c.h - Math.max(c.o, c.c)) * 0.5, l: Math.min(o, cl) - (Math.min(c.o, c.c) - c.l) * 0.5, v: c.v / 5, ema: c.ema, vwap: c.vwap }); } }
    return out;
  }
  if (tf === '1D' || tf === '1W') {
    const key = sym + tf;
    if (!synthCache[key]) {
      const q = S.quotes[sym]; const rnd = seeded(key.length * 7919); const n = 59; const out = [];
      const lo = q.w52l || q.ltp * 0.85, hi = q.w52h || q.ltp * 1.2; let p = tf === '1D' ? q.ltp * 1.05 : hi * 0.95;
      for (let i = 0; i < n; i++) { const o = p; const drift = (q.ltp - p) / (n - i) ; p = Math.min(hi, Math.max(lo, p + drift + (rnd() - 0.5) * q.ltp * (tf === '1D' ? 0.02 : 0.05))); out.push({ t: i, day: 0, o, c: i === n - 1 ? q.ltp : p, h: Math.max(o, p) * (1 + rnd() * 0.01), l: Math.min(o, p) * (1 - rnd() * 0.01), v: 1e6 + rnd() * 2e6 }); }
      let ema = out[0].c; for (const c of out) { ema = ema + (2 / 21) * (c.c - ema); c.ema = ema; }
      synthCache[key] = out;
    }
    return synthCache[key];
  }
  return cs;
}

// ------------------------------------------------------------------ geometry
function layout(cands, lines, zoomed) {
  const n = zoomed ? Math.min(49, cands.length) : Math.min(59, cands.length);
  const vis = cands.slice(-n);
  const step = n > 1 ? (zoomed ? 17.23 : 14.2277) : 14;
  const x0 = LAST_X - (n - 1) * step;
  let lo = Math.min(...vis.map((c) => c.l)), hi = Math.max(...vis.map((c) => c.h));
  const extra = lines.filter((v) => v != null && isFinite(v));
  let span = hi - lo || 1;
  let top, bot;
  if (extra.length) {
    lo = Math.min(lo, ...extra); hi = Math.max(hi, ...extra); span = hi - lo || 1;
    top = hi + span * 0.133; bot = lo - span * 0.184;
  } else { top = hi + span * 0.30; bot = lo - span * 0.20; }
  const k = PRICE_H / (top - bot);
  const y = (p) => (top - p) * k;
  const price = (yy) => top - yy / k;
  const gridStep = top - bot > 40 ? 10 : 5;
  const grid = [];
  for (let g = Math.ceil(bot / gridStep) * gridStep; g <= top; g += gridStep) grid.push(g);
  return { vis, n, step, x0, x: (i) => x0 + i * step, y, price, k, top, bot, grid };
}

function hhmm(t) { const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60); return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0'); }

// ------------------------------------------------------------------ component
export function ChartCard({ sym }) {
  const q = S.quotes[sym];
  const tf = S.ui.tf || '5m';
  const svgRef = useRef();
  const [hover, setHover] = useState(null);
  const [drag, setDrag] = useState(null); // {which, kind:'plan'|'pos', price, snapped, origin, alt}
  const [confirm, setConfirm] = useState(null);
  const expanded = S.ui.chartExpanded;
  H = expanded ? 520 : 316; PRICE_H = H - 68; AXIS_Y = H - 22;

  const ow = S.ow && S.ow.sym === sym && S.ow.mode === 'new' ? S.ow : null;
  const r = ow ? resolve(ow) : null;
  const pos = position(sym);
  const editing = S.ow && S.ow.mode === 'edit' && S.ow.sym === sym ? resolve(S.ow) : null;

  // which lines to draw
  const gttOrder = activeGTT(sym);
  let L = null;
  if (r && !r.wrongSide) L = { kind: 'plan', entry: r.entry, sl: r.sl, tgt: r.tgt, qty: r.qty, buy: r.buy, market: r.market, gtt: r.gtt };
  else if (r) L = { kind: 'plan', entry: r.entry, sl: r.sl, tgt: r.tgt, qty: r.qty, buy: r.buy, market: r.market, gtt: r.gtt, bad: true };
  else if (pos) L = { kind: 'pos', entry: pos.avg, sl: pos.sl && pos.sl.status !== 'failed' ? (editing ? editing.sl : pos.sl.price) : null, tgt: pos.target && pos.target.status !== 'failed' ? (editing ? editing.tgt : pos.target.price) : null, qty: pos.openQty, buy: pos.side === 'BUY', slFailed: pos.sl && pos.sl.status === 'failed', trailSL: pos.sl?.trailing, trailTgt: pos.target?.trailing };
  else if (gttOrder) L = { kind: 'gtt', entry: gttOrder.trigger, sl: gttOrder.sl, tgt: gttOrder.target, qty: gttOrder.qty, buy: gttOrder.side === 'BUY', id: gttOrder.id };
  if (L && drag) { if (drag.which === 'sl') L.sl = drag.price; if (drag.which === 'tgt') L.tgt = drag.price; }

  const cands = candlesFor(sym, tf);
  const zoomed = !!L;
  const G = layout(cands, L ? [L.sl, L.tgt, L.entry, drag ? drag.origin : null] : [], zoomed);
  const last = G.vis[G.vis.length - 1];
  const legendC = hover != null ? G.vis[hover] : last;
  const prevC = hover != null && hover > 0 ? G.vis[hover - 1] : G.vis[G.vis.length - 2];
  const showVwap = S.ui.indicators.vwap, showEma = S.ui.indicators.ema;
  const lineMode = S.ui.chartType === 'line';

  // snapping levels (plan + position)
  const snapLevels = () => {
    const lv = [];
    const b = q.ltp >= 1000 ? 0.40 : q.ltp >= 250 ? 0.15 : 0.05;
    if (q.vwap) lv.push({ p: roundTo(Math.round((q.vwap - (L.buy ? b : -b)) * 10) / 10, 2), at: q.vwap, name: 'VWAP', pick: 'VWAP' });
    if (last.ema) lv.push({ p: roundTo(Math.round((last.ema - (L.buy ? b : -b)) * 10) / 10, 2), at: last.ema, name: 'EMA 20' });
    if (q.pdh) lv.push({ p: roundTo(Math.round((q.pdh - (L.buy ? b : -b)) * 10) / 10, 2), at: q.pdh, name: 'Prev High', pick: 'Prev High' });
    if (L.kind === 'pos') lv.push({ p: L.entry, at: L.entry, name: 'At cost', pick: 'At Cost' });
    return lv;
  };

  const toPrice = (clientY) => {
    const rect = svgRef.current.getBoundingClientRect();
    const yy = (clientY - rect.top) * (H / rect.height);
    return G.price(yy);
  };
  const startDrag = (which) => (e) => {
    if (!L || L.kind === 'gtt') return;
    e.preventDefault(); e.stopPropagation();
    const origin = which === 'sl' ? L.sl : L.tgt;
    const st = { which, kind: L.kind, price: origin, origin, snapped: null, alt: false };
    setDrag(st);
    const move = (ev) => {
      let p = toPrice(ev.clientY);
      let snapped = null;
      if (!ev.altKey) for (const lv of snapLevels()) { if (Math.abs(G.y(p) - G.y(lv.at)) < 6 || Math.abs(G.y(p) - G.y(lv.p)) < 6) { p = lv.p; snapped = lv; break; } }
      if (!snapped) p = roundTo(Math.round(p * 10) / 10, 2);
      st.price = p; st.snapped = snapped; st.alt = ev.altKey; st.cx = ev.clientX; st.cy = ev.clientY;
      setDrag({ ...st });
      if (L.kind === 'plan') setPlanLine(which, p, snapped ? snapped.pick : 'Custom');
    };
    const up = () => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('keydown', esc, true);
      setDrag(null);
      if (L.kind === 'pos' && st.price !== st.origin) {
        const crosses = which === 'sl' && (L.buy ? st.price >= q.ltp : st.price <= q.ltp);
        if (crosses) { setConfirm({ price: st.price }); return; }
        if (which === 'sl') modifySL(pos.id, st.price); else modifyTarget(pos.id, st.price);
      }
    };
    const esc = (ev) => { if (ev.key === 'Escape') { ev.stopPropagation(); ev.preventDefault(); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('keydown', esc, true); if (L.kind === 'plan') setPlanLine(which, st.origin, which === 'sl' ? (S.ow?.slPick || 'Custom') : 'Custom'); setDrag(null); } };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('keydown', esc, true);
  };

  const onContext = (e) => {
    e.preventDefault();
    const p = roundTo(Math.round(toPrice(e.clientY) * 20) / 20, 2);
    const items = [
      { icon: 'arrow-up-right', label: `Buy limit at ${num(p)}`, run: () => { window.__openOW?.(sym, 'BUY'); setTimeout(() => set((s) => { if (s.ow) { s.ow.priceMode = 'limit'; s.ow.limit = p; } }), 0); } },
      { icon: 'arrow-down-right', label: `Sell limit at ${num(p)}`, run: () => { window.__openOW?.(sym, 'SELL'); setTimeout(() => set((s) => { if (s.ow) { s.ow.priceMode = 'limit'; s.ow.limit = p; } }), 0); } },
      { icon: 'bell', label: `Alert at ₹${num(p)}`, run: () => set((s) => { s.ui.alertPop = { sym }; s.ui.alertPrice = p; }) },
    ];
    const x = Math.min(window.innerWidth - 224, e.clientX), y = Math.min(window.innerHeight - 120, e.clientY);
    set((s) => { s.ui.menu = { x, y, items, w: 216 }; s.ui.tip = null; });
  };
  const onMove = (e) => {
    if (drag) return;
    const rect = svgRef.current.getBoundingClientRect();
    const xx = (e.clientX - rect.left) * (W / rect.width);
    const yy = (e.clientY - rect.top) * (H / rect.height);
    if (xx > PLOT_W || yy > AXIS_Y) { setHover(null); return; }
    const i = Math.max(0, Math.min(G.n - 1, Math.round((xx - G.x0) / G.step)));
    setHover(i); svgRef.current.__cy = yy;
  };

  // x labels
  const xl = [];
  G.vis.forEach((c, i) => {
    if (tf === '1D' || tf === '1W') { if (i % 12 === 6) xl.push({ x: G.x(i), t: tf === '1D' ? `${['Oct', 'Nov', 'Dec'][Math.min(2, Math.floor(i / 20))]}` : `${['Jan', 'Apr', 'Jul', 'Oct'][Math.min(3, Math.floor(i / 15))]}` }); return; }
    const prev = G.vis[i - 1];
    if (prev && prev.day !== c.day) xl.push({ x: G.x(i), t: '18 Dec', session: true, sx: (G.x(i) + G.x(i - 1)) / 2 });
    else if (c.t % 3600 === 0 && !(c.day === 18 && c.t === T(9, 15))) xl.push({ x: G.x(i), t: hhmm(c.t) });
  });
  const vmax = Math.max(...G.vis.map((c) => c.v));
  const bodyW = G.step * 0.62, volW = G.step * 0.5;

  // path helpers
  const pathOf = (key, from = 0) => {
    let d = ''; G.vis.forEach((c, i) => { if (i < from || c[key] == null) return; d += (d ? ' L ' : 'M ') + G.x(i).toFixed(2) + ' ' + G.y(c[key]).toFixed(2); }); return d;
  };
  const closePath = () => G.vis.map((c, i) => (i ? 'L ' : 'M ') + G.x(i).toFixed(2) + ' ' + G.y(c.c).toFixed(2)).join(' ');

  const ltpY = G.y(q.ltp);
  const zoneX = G.x(G.n - 1) + G.step * 0.15;

  // tags, TradingView style: [label + ₹ value] [qty, filled] [×]. Right-aligned against the price axis.
  const tag = (y, label, val, qty, color, opts = {}) => {
    const lw = label ? textW(label, 600) : 0, vw = val ? textW(val, 500) : 0;
    const bodyW = 12 + lw + vw + (label && val ? 4 : 0);
    const qs = qty != null ? String(qty) : null;
    const qw = qs ? textW(qs, 500) + 12 : 0;
    const cw = opts.onClose ? 17 : 0;
    const w = Math.round(bodyW + qw + cw);
    const x = PLOT_W - 6 - w;
    const stop = (e) => { e.stopPropagation(); e.preventDefault(); };
    return html`<g class=${cx('ctag', opts.drag && 'draggable')} transform=${`translate(${x.toFixed(1)},${(y - 9).toFixed(1)})`} onPointerDown=${opts.onDown}>
      <rect x="0.5" y="0.5" width=${w - 1} height="17" rx="4" fill="#fff" stroke=${color} />
      ${label ? html`<text x="6" y="12.5" class="ctag-t b" fill=${color}>${label}</text>` : null}
      ${val ? html`<text x=${6 + lw + (label ? 4 : 0)} y="12.5" class="ctag-t" fill=${opts.valColor || color}>${val}</text>` : null}
      ${qs ? html`<rect x=${bodyW} y="1" width=${qw} height="16" fill=${color} /><text x=${bodyW + 6} y="12.5" class="ctag-t" fill="#fff">${qs}</text>` : null}
      ${opts.onClose ? html`<g class="ctag-x" onPointerDown=${stop} onClick=${(e) => { stop(e); const rc = e.currentTarget.getBoundingClientRect(), cx = rc.left + rc.width / 2, cy = rc.top + rc.height / 2; if (lastClose && Math.abs(cx - lastClose.x) < 12 && Math.abs(cy - lastClose.y) < 12) return; lastClose = { x: cx, y: cy }; clearTimeout(lastCloseTimer); lastCloseTimer = setTimeout(() => { lastClose = null; }, 800); opts.onClose(); }} onMouseEnter=${tipOn(opts.closeTip || 'Cancel')} onMouseLeave=${tipOff}>
        <rect x=${bodyW + qw} y="1" width=${cw - 1} height="16" rx="3" fill="#fff" />
        <rect x=${bodyW + qw} y="1" width="1" height="16" fill=${color} />
        <path d=${`M${bodyW + qw + 5.5} 6.5 l5 5 M${bodyW + qw + 10.5} 6.5 l-5 5`} stroke=${color} stroke-width="1.4" stroke-linecap="round" />
      </g>` : null}
    </g>`;
  };
  const axisTag = (y, txt, color, bold) => html`<g transform=${`translate(${PLOT_W + 2},${(y - 10).toFixed(1)})`}><rect width=${txt.length * 6.3 + 12} height="20" rx="4" fill=${color} /><text x="6" y="14" class=${cx('caxis-t', bold && 'b')} fill="#fff">${txt}</text></g>`;

  // drag / guard labels
  let dragLabel = null;
  if (drag && L) {
    const p = drag.price;
    const qty = L.kind === 'plan' ? (r ? r.qty : L.qty) : L.qty;
    const per = Math.abs(L.entry - p);
    const isSL = drag.which === 'sl';
    const crosses = isSL && (L.buy ? p >= q.ltp : p <= q.ltp);
    let l1, l2;
    if (L.kind === 'plan') {
      l1 = isSL ? `SL ${num(p)} · −₹${num(roundTo((r?.qty || 0) * per, 0), 0)}${drag.snapped ? ` · ${num(Math.abs(drag.snapped.at - p))} below ${drag.snapped.name}` : ''}` : `TP ${num(p)} · +₹${num(roundTo((r?.qty || 0) * per, 0), 0)}`;
      l2 = isSL ? `Qty ${r?.qty || 0} keeps ${inr(S.rules.risk)} risk · TP ${r?.tgt ? num(r.tgt) : '–'}${r?.rr ? ` (1:${r.rr})` : ''}` : `R:R 1:${r && r.perShare ? (per / r.perShare).toFixed(1) : '–'}`;
    } else if (crosses) {
      l1 = `Above the price ${num(q.ltp)}: this stop fills now.`; l2 = 'Release to exit at market · Esc puts it back';
    } else {
      const out = (L.buy ? 1 : -1) * (p - L.entry) * qty;
      const wc = worstCase().v - (slOutcome(pos) ?? 0) + (isSL ? out : (slOutcome(pos) ?? 0));
      l1 = `${isSL ? 'SL' : 'TP'} ${num(p)} · ${sinr(out)} · release to move`; l2 = isSL ? `If All SLs Hit ${sinr(wc)}${drag.snapped && drag.snapped.name === 'At cost' ? ' · at cost' : ''}` : `If it hits you lock ${sinr(out)}`;
    }
    const yy = G.y(p);
    dragLabel = { y: yy, l1, l2, warn: crosses, snap: drag.snapped };
  }

  // values and actions for the TradingView-style tags
  const dirL = L && L.buy ? 1 : -1;
  const slColor = dragLabel && dragLabel.warn ? '#dda024' : '#de3421';
  const trailSLNow = L ? (L.kind === 'pos' ? L.trailSL : L.kind === 'plan' && ow ? ow.trailSL : null) : null;
  const trailTgtNow = L ? (L.kind === 'pos' ? L.trailTgt : L.kind === 'plan' && ow ? ow.trailTgt : null) : null;
  const tpVal = !L || L.tgt == null ? null : (L.kind === 'plan' ? sinr(r ? r.tgtOut : 0) : sinr(roundTo(dirL * (L.tgt - L.entry) * L.qty, 0))) + (trailTgtNow ? ` · step ₹${trailTgtNow}` : '');
  const slVal = !L || L.sl == null ? null : (L.kind === 'plan' ? (L.bad ? 'wrong side' : sinr(r ? r.slOut : 0)) : sinr(roundTo(dirL * (L.sl - L.entry) * L.qty, 0))) + (trailSLNow ? ` · trail ₹${trailSLNow}` : '');
  const openPnlNow = pos ? roundTo(dirL * (q.ltp - pos.avg) * pos.openQty, 0) : 0;
  const closeTP = () => { if (!L) return; if (L.kind === 'plan') set((s) => { if (s.ow) { s.ow.tgtOn = false; s.ow.tgt = null; s.ow.tgtPick = null; } }); else if (pos) cancelTarget(pos.id); };
  const closeSL = () => { if (!L) return; if (L.kind === 'plan') set((s) => { if (s.ow) { s.ow.slOn = false; s.ow.sl = null; s.ow.slPick = null; } }); else if (pos) setConfirm({ kind: 'removeSL' }); };
  const isGTT = L && (L.kind === 'gtt' || L.gtt);
  const entryLabel = L ? (isGTT ? `GTT ${L.buy ? 'BUY' : 'SELL'}` : L.buy ? 'BUY' : 'SELL') : null;
  const entryVal = L ? (isGTT ? 'on trigger' : L.market ? 'Market' : num(L.entry)) : null;

  const tfs = ['1m', '5m', '15m', '1h', '1D', '1W'];
  const breakoutI = sym === 'RELIANCE' && tf === '5m' ? G.vis.findIndex((c) => c.day === 18 && c.t === T(10, 40)) : -1;

  return html`
    <div class=${cx('chartcard', expanded && 'expanded')} id="chart">
      <div class="ch-tools">
        <div class="seg">${tfs.map((t) => html`<button class=${cx(tf === t && 'on')} onClick=${() => set((s) => { s.ui.tf = t; })}>${t}</button>`)}</div>
        <span class="grow"></span>
        <button class="ch-btn" onClick=${(e) => openMenu(e, [
          { icon: S.ui.indicators.vwap ? 'check' : 'plus', label: 'VWAP', run: () => set((s) => { s.ui.indicators.vwap = !s.ui.indicators.vwap; }) },
          { icon: S.ui.indicators.ema ? 'check' : 'plus', label: 'EMA 20', run: () => set((s) => { s.ui.indicators.ema = !s.ui.indicators.ema; }) },
          { icon: 'plus', label: 'RSI (14)', run: () => window.__soon?.('RSI') },
          { icon: 'plus', label: 'Supertrend', run: () => window.__soon?.('Supertrend') },
        ], { alignRight: true, w: 200 })}><${Icon} n="sliders" s=${14} />Indicators</button>
        <button class="ch-btn" onClick=${() => set((s) => { s.ui.chartType = s.ui.chartType === 'line' ? 'candles' : 'line'; })}><${Icon} n=${lineMode ? 'trending-up' : 'candles'} s=${14} />${lineMode ? 'Line' : 'Candles'}</button>
        <button class="icon-btn" onClick=${() => set((s) => { s.ui.chartExpanded = !s.ui.chartExpanded; })} onMouseEnter=${tipOn(expanded ? 'Collapse chart' : 'Expand chart')} onMouseLeave=${tipOff}><${Icon} n="expand" /></button>
      </div>
      <div class="ch-legend">
        <span class="fs12"><span class="t3">O </span><span class="t2">${num(legendC.o)}</span>   <span class="t3">H </span><span class="t2">${num(legendC.h)}</span>   <span class="t3">L </span><span class="t2">${num(legendC.l)}</span>   <span class="t3">C </span><span class="t2">${num(legendC.c)}</span>   <span class=${legendC.c - legendC.o >= 0 ? 'up' : 'down'}>${snum(legendC.c - legendC.o)} (${spct(((legendC.c - legendC.o) / legendC.o) * 100)})</span></span>
        ${showVwap && legendC.vwap != null ? html`<span class="lg"><i style="background:var(--vwap)"></i><span class="fs12 t2">VWAP </span><span class="fs12" style="color:var(--vwap)">${num(legendC.vwap)}</span></span>` : null}
        ${showEma && legendC.ema != null ? html`<span class="lg"><i style="background:var(--ema)"></i><span class="fs12 t2">EMA 20 </span><span class="fs12" style="color:var(--ema)">${num(legendC.ema)}</span></span>` : null}
        ${S.market.feed === 'paused' ? html`<span class="fs12 amberc" style="margin-left:auto">Prices paused · last candle kept</span>` : null}
      </div>
      <div class="ch-canvas">
        <svg ref=${svgRef} viewBox=${`0 0 ${W} ${H}`} width=${W} height=${H} preserveAspectRatio="xMinYMin meet" class=${cx('chsvg', drag && 'dragging')} onPointerMove=${onMove} onPointerLeave=${() => setHover(null)} onContextMenu=${onContext}>
          ${G.grid.map((g) => html`<rect x="0" y=${(G.y(g) - 0.5).toFixed(1)} width=${PLOT_W} height="1" fill="#eff0f1" /><text x=${PLOT_W + 8} y=${(G.y(g) + 4).toFixed(1)} class="cax">${num(g)}</text>`)}
          <rect x="0" y=${AXIS_Y} width=${PLOT_W} height="1" fill="#e2e4e7" />
          ${xl.map((l) => html`${l.session ? html`<rect x=${l.sx.toFixed(1)} y="0" width="1" height=${AXIS_Y} fill="#e2e4e7" opacity="0.8" />` : null}<text x=${l.x.toFixed(1)} y=${H - 6} text-anchor="middle" class=${cx('cax', l.session && 'sess')}>${l.t}</text>`)}
          ${L && L.kind === 'plan' && !L.bad && L.tgt != null ? html`<rect x=${zoneX.toFixed(1)} y=${G.y(L.buy ? L.tgt : L.entry).toFixed(1)} width=${(PLOT_W - zoneX).toFixed(1)} height=${Math.abs(G.y(L.tgt) - G.y(L.entry)).toFixed(1)} fill="#e9faf3" />` : null}
          ${L && L.kind === 'plan' && !L.bad && L.sl != null ? html`<rect x=${zoneX.toFixed(1)} y=${G.y(L.buy ? L.entry : L.sl).toFixed(1)} width=${(PLOT_W - zoneX).toFixed(1)} height=${Math.abs(G.y(L.entry) - G.y(L.sl)).toFixed(1)} fill="#ffebe6" />` : null}
          ${q.pdh && tf === '5m' ? html`<line x1="0" x2=${PLOT_W} y1=${G.y(q.pdh).toFixed(1)} y2=${G.y(q.pdh).toFixed(1)} stroke="#686b6e" stroke-dasharray="3 3" />` : null}
          ${q.pdl && tf === '5m' && !L ? html`<line x1="0" x2=${PLOT_W} y1=${G.y(q.pdl).toFixed(1)} y2=${G.y(q.pdl).toFixed(1)} stroke="#686b6e" stroke-dasharray="3 3" />` : null}
          ${G.vis.map((c, i) => html`<rect x=${(G.x(i) - volW / 2).toFixed(2)} y=${(AXIS_Y - (c.v / vmax) * 40).toFixed(2)} width=${volW.toFixed(2)} height=${((c.v / vmax) * 40).toFixed(2)} fill=${c.c >= c.o ? '#cdf3e3' : '#ffdacf'} />`)}
          ${lineMode ? html`<path d=${closePath()} fill="none" stroke="#2563eb" stroke-width="1.75" />` : G.vis.map((c, i) => {
            const up = c.c >= c.o; const col = up ? '#009e74' : '#ed5533'; const x = G.x(i);
            const yt = G.y(Math.max(c.o, c.c)), yb = G.y(Math.min(c.o, c.c));
            return html`<rect x=${(x - 0.5).toFixed(2)} y=${G.y(c.h).toFixed(2)} width="1" height=${Math.max(1, G.y(c.l) - G.y(c.h)).toFixed(2)} fill=${col} /><rect x=${(x - bodyW / 2).toFixed(2)} y=${yt.toFixed(2)} width=${bodyW.toFixed(2)} height=${Math.max(1, yb - yt).toFixed(2)} fill=${col} />`;
          })}
          ${showEma ? html`<path d=${pathOf('ema')} fill="none" stroke="#f59e0b" stroke-width="1.5" stroke-linejoin="round" />` : null}
          ${showVwap ? html`<path d=${pathOf('vwap')} fill="none" stroke="#7c3aed" stroke-width="1.5" stroke-linejoin="round" />` : null}
          ${q.pdh && tf === '5m' ? html`<g class="pdh-lbl" transform=${`translate(${(L ? 420 : 626)},${(G.y(q.pdh) - 15).toFixed(1)})`}><rect width="92" height="14" rx="4" fill="#fff" /><text x="4" y="10.5" class="cmark t">Prev high ${num(q.pdh)}</text></g>` : null}
          ${q.pdl && tf === '5m' && !L ? html`<g transform=${`translate(890,${(G.y(q.pdl) - 15).toFixed(1)})`}><rect width="86" height="14" rx="4" fill="#fff" /><text x="4" y="10.5" class="cmark t">Prev low ${num(q.pdl)}</text></g>` : null}
          ${breakoutI >= 0 && !L ? html`<g transform=${`translate(${(G.x(breakoutI) - 59.5).toFixed(1)},${(G.y(G.vis[breakoutI].h) - 22).toFixed(1)})`}><rect width="146" height="16" rx="4" fill="#088650" /><text x="6" y="11.5" class="cmark" fill="#fff">Broke prev day high · 2.4× vol</text></g>` : null}
          <line x1="0" x2=${PLOT_W} y1=${ltpY.toFixed(1)} y2=${ltpY.toFixed(1)} stroke="#088650" stroke-dasharray="2 3" />

          ${L ? html`
            ${drag && drag.origin != null ? html`<line x1="0" x2=${PLOT_W} y1=${G.y(drag.origin).toFixed(1)} y2=${G.y(drag.origin).toFixed(1)} stroke=${drag.which === 'sl' ? '#de3421' : '#088650'} stroke-dasharray="6 4" opacity="0.3" />` : null}
            ${L.tgt != null ? html`
              <line x1="0" x2=${PLOT_W} y1=${G.y(L.tgt).toFixed(1)} y2=${G.y(L.tgt).toFixed(1)} stroke="#088650" stroke-dasharray="6 4" />
              ${L.kind !== 'gtt' ? html`<rect class="hit" x="0" y=${(G.y(L.tgt) - 5).toFixed(1)} width=${PLOT_W} height="10" onPointerDown=${startDrag('tgt')} />` : null}
              ${tag(G.y(L.tgt), 'TP', tpVal, L.qty, '#088650', L.kind === 'gtt' ? {} : { drag: true, onDown: startDrag('tgt'), onClose: closeTP, closeTip: L.kind === 'plan' ? 'Remove the TP from this order' : 'Cancel the TP order · Undo for 10 s' })}
              ${axisTag(G.y(L.tgt), num(L.tgt), '#088650')}` : null}
            ${L.kind === 'pos'
              ? html`<line x1="0" x2=${PLOT_W} y1=${G.y(L.entry).toFixed(1)} y2=${G.y(L.entry).toFixed(1)} stroke="#5669ff" />${tag(G.y(L.entry), null, sinr(openPnlNow), L.qty, '#5669ff', { valColor: openPnlNow >= 0 ? '#088650' : '#de3421', onClose: () => exitPosition(pos.id), closeTip: `Exit ${L.qty} at market` })}${axisTag(G.y(L.entry), num(L.entry), '#5669ff')}`
              : html`<line x1="0" x2=${PLOT_W} y1=${G.y(L.entry).toFixed(1)} y2=${G.y(L.entry).toFixed(1)} stroke="#5669ff" stroke-dasharray="6 4" />${tag(G.y(L.entry), entryLabel, entryVal, L.qty, '#5669ff', { onClose: L.kind === 'gtt' ? () => cancelGTT(L.id) : () => set((s) => { s.ow = null; }), closeTip: L.kind === 'gtt' ? 'Cancel this GTT' : 'Close the order window' })}${axisTag(G.y(L.entry), num(L.kind === 'plan' && L.market && !L.gtt ? q.ltp : L.entry), '#5669ff')}`}
            ${L.sl != null ? html`
              <line x1="0" x2=${PLOT_W} y1=${G.y(L.sl).toFixed(1)} y2=${G.y(L.sl).toFixed(1)} stroke=${slColor} stroke-dasharray="6 4" />
              ${L.kind !== 'gtt' ? html`<rect class="hit" x="0" y=${(G.y(L.sl) - 5).toFixed(1)} width=${PLOT_W} height="10" onPointerDown=${startDrag('sl')} />` : null}
              ${tag(G.y(L.sl), 'SL', slVal, L.qty, slColor, L.kind === 'gtt' ? {} : { drag: true, onDown: startDrag('sl'), onClose: closeSL, closeTip: L.kind === 'plan' ? 'Remove the SL from this order' : 'Remove the SL · asks first' })}
              ${axisTag(G.y(L.sl), num(L.sl), slColor)}` : null}
          ` : null}
          ${axisTag(ltpY, num(q.ltp), '#088650', true)}

          ${hover != null && !drag ? html`
            <line x1=${G.x(hover).toFixed(1)} x2=${G.x(hover).toFixed(1)} y1="0" y2=${AXIS_Y} stroke="#85888b" stroke-dasharray="2 3" />
            ${svgRef.current && svgRef.current.__cy != null ? html`<line x1="0" x2=${PLOT_W} y1=${svgRef.current.__cy.toFixed(1)} y2=${svgRef.current.__cy.toFixed(1)} stroke="#85888b" stroke-dasharray="2 3" />${axisTag(svgRef.current.__cy, num(G.price(svgRef.current.__cy)), '#353839')}` : null}
          ` : null}
          ${dragLabel ? html`
            ${dragLabel.snap ? (() => { const t = `Snapped to ${dragLabel.snap.name} ${num(dragLabel.snap.at)}`; const w = Math.round(t.length * 5.6 + 14); return html`<g transform=${`translate(${(zoneX - w - 4).toFixed(1)},${(dragLabel.y - 26).toFixed(1)})`}><rect width=${w} height="16" rx="4" fill="#5669ff" /><text x="7" y="11.5" class="cmark" fill="#fff">${t}</text></g>`; })() : null}
            <g transform=${`translate(${Math.min(PLOT_W - 290, Math.max(8, (zoneX - 300))).toFixed(1)},${(dragLabel.y + 10).toFixed(1)})`}>
              <rect width="282" height="40" rx="6" fill=${dragLabel.warn ? '#8f5f00' : '#353839'} />
              <text x="10" y="17" class="cdrag b" fill="#fff">${dragLabel.l1}</text>
              <text x="10" y="32" class="cdrag" fill="#fff" opacity="0.85">${dragLabel.l2}</text>
            </g>` : null}
        </svg>
        ${confirm && pos && confirm.kind === 'removeSL' && pos.sl ? html`
          <div class="ch-confirm" style=${`top:${Math.round(G.y(pos.sl.price)) + 12}px`}>
            <div class="md fs14">Remove the SL on ${sym}?</div>
            <div class="fs12 t2">${pos.openQty} shares would have no stop, and If All SLs Hit can’t count this trade until one is back.</div>
            <div class="row" style="gap:8px; margin-top:4px"><button class="btn s btn-secondary" onClick=${() => setConfirm(null)}>Keep SL at ${num(pos.sl.price)}</button><button class="btn s btn-sell" onClick=${() => { setConfirm(null); cancelSL(pos.id); }}>Remove SL</button></div>
          </div>` : null}
        ${confirm && pos && !confirm.kind ? html`
          <div class="ch-confirm" style=${`top:${Math.round(G.y(confirm.price)) + 12}px`}>
            <div class="md fs14">This stop would fill now</div>
            <div class="fs12 t2">SL ${num(confirm.price)} is above the price ${num(q.ltp)}. Exit ${pos.openQty} ${sym} at market instead?</div>
            <div class="row" style="gap:8px; margin-top:4px"><button class="btn s btn-secondary" onClick=${() => setConfirm(null)}>Keep SL at ${num(pos.sl.price)}</button><button class="btn s btn-sell" onClick=${() => { setConfirm(null); exitPosition(pos.id); }}>Exit at Market</button></div>
          </div>` : null}
      </div>
      <div class="ch-actions">
        <button class="btn s btn-secondary" onClick=${() => window.__openOW?.(sym, 'BUY', { product: 'CNC' })}><${Icon} n="timer" s=${14} />Create GTT</button>
        <button class="btn s btn-secondary" onClick=${() => toast({ type: 'success', title: `${sym} is in Momentum`, text: 'Already on your watchlist, in Signals.', ms: 3000 })}><${Icon} n="bookmark" s=${14} />Watchlist</button>
        <button class="btn s btn-secondary" onClick=${() => window.__soon?.('Stock SIP')}><${Icon} n="calendar" s=${14} />Start SIP</button>
        <button class="btn s btn-secondary" onClick=${() => window.__soon?.('Basket')}><${Icon} n="basket" s=${14} />Add to Basket</button>
        <span class="grow"></span>
        <button class="btn s btn-secondary" onClick=${() => window.__soon?.('TradingView')}><${Icon} n="external" s=${14} />Open in TradingView</button>
      </div>
    </div>`;
}
