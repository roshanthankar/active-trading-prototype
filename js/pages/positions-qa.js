// QA harness for the Positions page. Loaded only when the URL has ?pqa=… or ?pdbg=1.
//   pqa=step|step|…   step = click:<css> · key:<Key> · state:<preset> · html:<css> · wait:<ms>
//   presets: feed · empty · emptyall · nosl · slfail · loss · short · manual · relsl · slhit
//   e.g. ?scene=monitor&pqa=state:slfail   (05c "A position with no SL")
//   pdbg=1            appends <pre id="pos-dbg"> with text/element geometry (for spec comparison)
import { S, set } from '../store.js';

const PRESETS = {
  feed: (s) => { s.market.feed = 'paused'; s.market.pausedAt = s.clock.t; },
  empty: (s) => { s.positions = []; },
  emptyall: (s) => { s.positions = []; s.activity = []; },
  nosl: (s) => { const p = s.positions.find((x) => x.sym === 'INFY'); if (p) p.sl = null; },
  slfail: (s) => { const p = s.positions.find((x) => x.sym === 'INFY'); if (p) p.sl.status = 'failed'; },
  loss: (s) => { s.quotes.RELIANCE.ltp = 1231.40; s.quotes.RELIANCE.bid = 1231.30; s.quotes.RELIANCE.ask = 1231.50; },
  short: (s) => { s.positions.unshift({ id: 'p-qa-short', sym: 'TCS', side: 'SELL', qty: 60, openQty: 60, avg: 2566.10, product: 'MIS', exch: 'NSE', openedAt: s.clock.t - 900, realised: 0, sl: { price: 2582.60, type: 'SL-M', status: 'live' }, target: { price: 2533.10, status: 'live' }, plannedRisk: 990 }); },
  manual: (s) => { const p = s.positions.find((x) => x.sym === 'INFY'); if (p) { p.openQty = 0; p.lastQty = 180; p.exitPrice = 1081.30; p.closedAt = s.clock.t - 60; p.exitHow = 'manual'; p.realised = 1206; } },
  relsl: (s) => { const p = s.positions.find((x) => x.id === 'p-rel'); if (p) { p.openQty = 0; p.lastQty = 130; p.exitPrice = 1225.20; p.closedAt = 10 * 3600 + 52 * 60; p.exitHow = 'sl'; p.realised = -1989; p.sl.status = 'filled'; p.target.status = 'cancelled'; } const q = s.quotes.RELIANCE; q.ltp = 1224.80; q.bid = 1224.70; q.ask = 1224.90; },
  slhit: (s) => { s.positions.push({ id: 'p-qa-sl', sym: 'BEL', side: 'BUY', qty: 600, openQty: 0, lastQty: 600, avg: 414.20, product: 'MIS', exch: 'NSE', openedAt: s.clock.t - 3000, closedAt: s.clock.t - 1200, exitPrice: 410.90, exitHow: 'sl', realised: -1980, plannedRisk: 1980, sl: { price: 410.90, status: 'filled' }, target: null }); },
};

function showErr(msg) {
  let el = document.getElementById('pqa-err');
  if (!el) { el = document.createElement('pre'); el.id = 'pqa-err'; el.style.cssText = 'position:fixed;left:340px;top:110px;z-index:999;max-width:1000px;white-space:pre-wrap;background:#fff0f0;color:#b00;font:12px/16px monospace;padding:8px;border:1px solid #b00'; document.body.appendChild(el); }
  el.textContent += msg + '\n';
}

export function runQA() {
  window.addEventListener('error', (e) => showErr(`${e.message} @ ${e.filename?.split('/').pop()}:${e.lineno}:${e.colno}`));
  window.addEventListener('unhandledrejection', (e) => showErr('rejection: ' + (e.reason?.stack || e.reason)));
  const q = new URLSearchParams(location.search);
  const steps = (q.get('pqa') || '').split('|').filter(Boolean);
  (async () => {
    await sleep(250);
    for (const st of steps) {
      const i = st.indexOf(':');
      const op = i < 0 ? st : st.slice(0, i), arg = i < 0 ? '' : st.slice(i + 1);
      if (op === 'wait') { await sleep(+arg || 0); continue; }
      await step(op, arg);
      await frame(); await frame(); await sleep(150);
    }
    if (q.get('pdbg') === '1') { await frame(); await sleep(300); dump(); }
  })();
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// re-renders run on requestAnimationFrame, which headless Chrome fires sparingly under virtual time
const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
async function waitFor(sel, tries = 60) {
  for (let i = 0; ; i++) {
    const el = document.querySelector(sel);
    if (el || i >= tries) return el;
    await frame(); await sleep(30);
  }
}

async function step(op, arg) {
  if (op === 'click') {
    const el = await waitFor(arg);
    if (el) el.click(); else showErr('pqa: nothing matches ' + arg);
  } else if (op === 'key') {
    (document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown', { key: arg, bubbles: true, cancelable: true }));
  } else if (op === 'state') {
    set((s) => PRESETS[arg]?.(s));
  } else if (op === 'html') {
    const el = document.querySelector(arg);
    showErr(el ? el.outerHTML.replace(/<svg[\s\S]*?<\/svg>/g, '<svg/>').slice(0, 1500) : 'no el ' + arg);
  }
}

function dump() {
  const out = [];
  const walk = (el) => {
    for (const n of el.childNodes) {
      if (n.nodeType === 3 && n.textContent.trim()) {
        const r = document.createRange(); r.selectNodeContents(n);
        const b = r.getBoundingClientRect();
        out.push(`T ${b.left.toFixed(2)},${b.top.toFixed(2)} ${b.width.toFixed(2)}x${b.height.toFixed(2)} "${n.textContent.trim().slice(0, 48)}"`);
      } else if (n.nodeType === 1) {
        const b = n.getBoundingClientRect();
        if (n.matches('button, .pill, .count, .tag, .slogo, .trk i, .meter, .meter i, .nb, .pos-row, .pos-line, .pos-head, .act-row, .act-ic, .card, .pos-risk, .pos-stats, .menu, .mi, .kbd, .pop, .pos-banner, .fit')) {
          out.push(`E ${n.className?.baseVal ?? n.className} ${b.left.toFixed(2)},${b.top.toFixed(2)} ${b.width.toFixed(2)}x${b.height.toFixed(2)}`);
        }
        walk(n);
      }
    }
  };
  const main = document.querySelector('main.pos');
  if (main) walk(main);
  const m = document.querySelector('.menu'); if (m) walk(m);
  out.push(`S menu=${!!S.ui.menu} exitAllOpen=${S.ui.exitAllOpen} toasts=${S.toasts.map((t) => t.title).join(' / ')}`);
  const pre = document.createElement('pre'); pre.id = 'pos-dbg'; pre.textContent = out.join('\n'); document.body.appendChild(pre);
}
