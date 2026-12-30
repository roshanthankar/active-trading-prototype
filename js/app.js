// Entry: state, routing, keyboard, overlays, demo panel.
import { render } from 'preact';
import { useEffect } from 'preact/hooks';
import { S, set, useStore, emit } from './store.js';
import { html, Icon, Kbd, Tip, Menu } from './ui.js';
import { initState, startSim, go, setFeed, worstCase, lossUsedPct, STORY_MARKS, toast, dayPnl, undoSL } from './engine.js';
import { TopNav, IndexStrip, WatchlistPanel, Toasts } from './shell.js';
import { HomePage } from './pages/home.js';
import { StockPage } from './pages/stock.js';
import { PositionsPage } from './pages/positions.js';
import { OrderWindow, openOrderWindow, openEditWindow } from './orderwindow.js';
import { applyScene, SCENES } from './scenes.js';
window.__scene = (id) => applyScene(id);
import { hms, inr, sinr, cx } from './format.js';

initState();
window.__S = S; // handy for the demo console and automated checks

// ---- global hooks used across modules
window.__openOW = (sym, side, opts) => openOrderWindow(sym, side, opts);
window.__openEdit = (posId, focus) => openEditWindow(posId, focus);
window.__soon = () => {}; // out-of-journey links stay quiet (no toast)
window.__alertFor = (sym) => set((s) => { s.ui.alertPop = { sym }; });

// ---- routing
function parseHash() {
  const h = (location.hash || '#/home').replace(/^#\/?/, '').split('/');
  const page = ['home', 'stock', 'positions', 'orders', 'portfolio', 'funds'].includes(h[0]) ? h[0] : 'home';
  return { page, sym: h[1] || S.route.sym || 'RELIANCE' };
}
S.route = parseHash();
const syncRoute = () => { const r = parseHash(); if (r.page !== S.route.page || r.sym !== S.route.sym) set((s) => { s.route = r; s.ui.menu = null; }); };
window.addEventListener('hashchange', syncRoute);
window.addEventListener('popstate', syncRoute); // go() pushes history entries, so Back / Forward walk the app's own pages

const params = new URLSearchParams(location.search);
if (params.get('scene')) {
  applyScene(params.get('scene'), { freeze: params.get('live') !== '1' });
}
// QA only: ?selftest=1 runs qa/selftest.js (GTT, trailing SL/TP, chart tags, Regular ↔ GTT) and prints PASS/FAIL into <pre id="__selftest">
if (params.get('selftest')) setTimeout(() => import('../qa/selftest.js').then((m) => m.run(params.get('selftest'))), 300);

// ---- keyboard
function isTyping(e) {
  const el = e.target;
  return el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
}
window.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && (e.key === 'k' || e.key === 'K')) { e.preventDefault(); window.__focusSearch?.(); return; }
  if (e.key === 'Escape') {
    if (S.ui.menu) { set((s) => { s.ui.menu = null; }); return; }
    if (S.ui.rulesOpen || S.ui.alertPop || S.ui.exitAllOpen) { set((s) => { s.ui.rulesOpen = false; s.ui.alertPop = null; s.ui.exitAllOpen = false; }); return; }
    if (S.ow && !isTyping(e)) { set((s) => { s.ow = null; }); return; }
  }
  // D toggles market depth even while the window's numeric fields have focus (letters can't be typed into them anyway)
  if ((e.key === 'd' || e.key === 'D') && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey && S.ow && S.ow.mode === 'new' && (!isTyping(e) || e.target.inputMode === 'decimal')) {
    e.preventDefault(); set((s) => { s.ow.depthOpen = !s.ow.depthOpen; }); return;
  }
  if (isTyping(e) || e.metaKey || e.ctrlKey || e.altKey) return;
  const k = e.key.toLowerCase();
  const sym = S.route.page === 'stock' ? S.route.sym : (S.ui.hoverRow || 'RELIANCE');
  if ((k === 'b' || e.key === 'F1') && !S.ow) { e.preventDefault(); openOrderWindow(sym, 'BUY'); }
  else if ((k === 's' || e.key === 'F2') && !S.ow) { e.preventDefault(); openOrderWindow(sym, 'SELL'); }
  else if (k === '/' ) { e.preventDefault(); window.__focusSearch?.(); }
  else if (k === 'p' && !S.ow) go('positions');
  else if (k === 'h' && !S.ow) go('home');
  else if (k === '`' || (k === 'd' && e.shiftKey)) set((s) => { s.ui.demo = !s.ui.demo; });
  else if (k === 'z' && S.undo && S.toasts.some((t) => t.id === S.undo.tid && !t.leaving)) { e.preventDefault(); undoSL(S.undo.tid); } // Undo, while its toast is up
});

// ---- overlays
function RulesPopover() {
  const r = S.ui.rulesOpen;
  if (!r) return null;
  const close = () => set((s) => { s.ui.rulesOpen = false; });
  const pos = typeof r === 'object' ? r : { x: 627, y: 284 };
  const draft = S.ui.rulesDraft || { risk: S.rules.risk, dailyLimit: S.rules.dailyLimit, slRule: S.rules.slRule };
  const upd = (k, v) => set((s) => { s.ui.rulesDraft = { ...draft, [k]: v }; });
  const save = () => set((s) => { s.rules = { ...s.rules, ...draft, risk: +draft.risk || 2000, dailyLimit: +draft.dailyLimit || 10000 }; s.ui.rulesOpen = false; s.ui.rulesDraft = null; toast({ type: 'success', title: 'Risk rules saved', text: `Risk per trade ${inr(+draft.risk)} · daily loss limit ${inr(+draft.dailyLimit)}. They apply to the next order, never to open ones.`, ms: 5000 }); });
  return html`
    <div class="menu-catch" onMouseDown=${close}></div>
    <div class="pop rules" style=${`left:${pos.x}px; top:${pos.y}px`} onMouseDown=${(e) => e.stopPropagation()}>
      <div class="row" style="gap:8px"><span class="md fs14 grow">Your risk rules</span><button class="icon-btn" onClick=${close}><${Icon} n="x" /></button></div>
      <label class="rl"><span class="fs12 t2">Risk per trade</span><span class="rin"><span class="t2">₹</span><input class="num" inputmode="numeric" value=${draft.risk ? inr(+draft.risk).replace('₹', '') : ''} onInput=${(e) => upd('risk', e.currentTarget.value.replace(/[^0-9]/g, ''))} /></span><span class="fs12 t3">Sizes Qty on every new order</span></label>
      <label class="rl"><span class="fs12 t2">Daily loss limit</span><span class="rin"><span class="t2">₹</span><input class="num" inputmode="numeric" value=${draft.dailyLimit ? inr(+draft.dailyLimit).replace('₹', '') : ''} onInput=${(e) => upd('dailyLimit', e.currentTarget.value.replace(/[^0-9]/g, ''))} /></span><span class="fs12 t3">New orders pause at this loss. Exits and SL edits always work.</span></label>
      <div class="rl"><span class="fs12 t2">Default stop-loss</span><div class="opts">${['VWAP', 'Prev High', '−1%'].map((o) => html`<button class=${cx('opt', draft.slRule === o && 'on')} onClick=${() => upd('slRule', o)}>${o}</button>`)}</div></div>
      <div class="row" style="gap:8px; justify-content:flex-end"><button class="btn s btn-secondary" onClick=${close}>Cancel</button><button class="btn s btn-primary" onClick=${save}>Save Rules</button></div>
    </div>`;
}

function AlertPopover() {
  const a = S.ui.alertPop;
  if (!a) return null;
  const q = S.quotes[a.sym];
  const close = () => set((s) => { s.ui.alertPop = null; });
  const price = S.ui.alertPrice ?? (q ? Math.round(q.ltp * 1.005 * 20) / 20 : 0);
  const save = () => { close(); toast({ type: 'success', title: `Alert set · ${a.sym} at ₹${price.toFixed(2)}`, text: 'You’ll get a toast here and a push on your phone when it crosses.', ms: 5000 }); };
  return html`
    <div class="scrim" onMouseDown=${close}></div>
    <div class="pop alertpop" onMouseDown=${(e) => e.stopPropagation()}>
      <div class="row" style="gap:8px"><span class="md fs16 grow">Set alert · ${a.sym}</span><button class="icon-btn" onClick=${close}><${Icon} n="x" /></button></div>
      <div class="fs12 t2">LTP ₹${q?.ltp.toFixed(2)} · alerts are facts, never tips.</div>
      <label class="rl"><span class="fs12 t2">When price crosses</span><span class="rin"><span class="t2">₹</span><input class="num" value=${price.toFixed(2)} onInput=${(e) => set((s) => { s.ui.alertPrice = +e.currentTarget.value || 0; })} /></span></label>
      <div class="row" style="gap:8px; justify-content:flex-end"><button class="btn s btn-secondary" onClick=${close}>Cancel</button><button class="btn s btn-primary" onClick=${save}>Set Alert</button></div>
    </div>`;
}

function DemoPanel() {
  const open = S.ui.demo;
  const d = S.demo;
  const tog = (k) => set((s) => { s.demo[k] = !s.demo[k]; });
  const speed = (v) => set((s) => { s.clock.speed = v; });
  return html`
    <button class="demo-fab" onClick=${() => set((s) => { s.ui.demo = !s.ui.demo; })} title="Demo controls (\`)"><${Icon} n="sliders" s=${14} />${hms(S.clock.t)} · ${S.clock.speed}×</button>
    ${open ? html`
      <div class="demo" onMouseDown=${(e) => e.stopPropagation()}>
        <div class="row"><span class="clock grow">${hms(S.clock.t)}</span><span class="t3">Demo controls · \`</span></div>
        <h4>Jump to a Figma frame</h4>
        <div class="grid">${SCENES.map((sc) => html`<button onClick=${() => applyScene(sc.id)}>${sc.label}</button>`)}</div>
        <h4>Clock</h4>
        <div class="rowb">${[1, 10, 30, 60].map((v) => html`<button class=${cx(S.clock.speed === v && 'on')} onClick=${() => speed(v)}>${v}×</button>`)}<button onClick=${() => set((s) => { s.clock.running = !s.clock.running; })}>${S.clock.running ? 'Pause' : 'Play'}</button></div>
        <h4>Next order hits…</h4>
        <div class="grid">
          <button class=${cx(d.reject && 'on')} onClick=${() => tog('reject')}>Rejected by NSE</button>
          <button class=${cx(d.slFail && 'on')} onClick=${() => tog('slFail')}>SL leg fails</button>
          <button class=${cx(d.slip && 'on')} onClick=${() => tog('slip')}>Slippage ₹0.70</button>
          <button class=${cx(d.slowExchange && 'on')} onClick=${() => tog('slowExchange')}>Slow exchange</button>
          <button class=${cx(d.margin === 'short' && 'on')} onClick=${() => set((s) => { s.demo.margin = s.demo.margin === 'short' ? 'ok' : 'short'; })}>Margin short</button>
          <button class=${cx(d.losses3 && 'on')} onClick=${() => tog('losses3')}>3 losses in a row</button>
        </div>
        <h4>Market</h4>
        <div class="grid">
          <button class=${cx(S.market.feed === 'paused' && 'on')} onClick=${() => setFeed(S.market.feed === 'paused' ? 'live' : 'paused')}>Feed drops</button>
          <button class=${cx(S.market.status === 'closed' && 'on')} onClick=${() => set((s) => { s.market.status = s.market.status === 'closed' ? 'open' : 'closed'; })}>Market closed</button>
          <button class=${cx(d.nearLimit && 'on')} onClick=${() => applyScene('limit')}>Loss limit reached</button>
          <button onClick=${() => applyScene('squareoff')}>15:05 square-off</button>
        </div>
        <h4>Now</h4>
        <div class="fs12 t2">Day P&L ${sinr(dayPnl())} · If All SLs Hit ${worstCase().unknown ? 'Unknown' : sinr(worstCase().v)} · ${lossUsedPct()}% of ${inr(S.rules.dailyLimit)}</div>
      </div>` : null}`;
}

function Placeholder({ name }) {
  return html`<div class="main"><div class="w-title"><h2>${name}</h2></div><div class="card" style="padding:48px; text-align:center"><div class="md fs16">${name}</div><div class="fs14 t2" style="margin-top:6px">Outside this prototype’s journey. Use Home, a stock page (click any watchlist row) or Positions.</div></div></div>`;
}

function App() {
  useStore();
  const p = S.route.page;
  useEffect(() => { document.title = `${p === 'stock' ? S.route.sym + ' · ' : ''}HDFC Sky · Active Trading`; }, [p, S.route.sym]);
  return html`
    <div class="app">
      <header class="head"><${TopNav} /><${IndexStrip} /></header>
      <div class="body">
        <${WatchlistPanel} />
        ${p === 'home' ? html`<${HomePage} />` : p === 'stock' ? html`<${StockPage} key=${S.route.sym} />` : p === 'positions' ? html`<${PositionsPage} />` : html`<${Placeholder} name=${p[0].toUpperCase() + p.slice(1)} />`}
      </div>
      <${OrderWindow} />
      <${Toasts} />
      <${RulesPopover} />
      <${AlertPopover} />
      <${Menu} />
      <${Tip} />
      ${params.get('scene') && params.get('demo') !== '1' ? null : html`<${DemoPanel} />`}
    </div>`;
}

render(html`<${App} />`, document.getElementById('root'));
startSim();
