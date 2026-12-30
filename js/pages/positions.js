// Positions (05 Monitor · 05a Position menu · 06 Adjust · 07 Exit).
// Day summary + risk strip, the positions table with its SL → Target track and row nudges,
// the Exit All confirm, page banners (loss limit, feed paused, square-off) and today's activity.
// Every number is live: it re-renders on each tick from the engine selectors.
import { useEffect } from 'preact/hooks';
import { S, set, emit } from '../store.js';
import { html, Icon, Logo, Kbd, tipOn, tipOff, openMenu } from '../ui.js';
import { num, inr, sinr, spct, hms, hm, cx, roundTo, MINUS } from '../format.js';
import { T } from '../data.js';
import {
  dayPnl, realised, openPnl, marginUsed, marginUsedPct, worstCase, lossUsedPct, openPositions,
  posPnl, posPnlPct, slOutcome, tgtOutcome, limitHit, exitPosition, exitAll, modifySL, go, setFeed,
} from '../engine.js';
import { convertProduct, posMenuItems, menuKey } from './positions-actions.js';

const PRODUCT = { MIS: 'Intraday', CNC: 'Delivery', MTF: 'MTF' };
const SQUARE_OFF = T(15, 15);
const TW = 220; // SL → Target track width

const dirOf = (p) => (p.side === 'BUY' ? 1 : -1);
const hasSL = (p) => !!p.sl && !['none', 'failed', 'cancelled'].includes(p.sl.status);
const hasTarget = (p) => !!p.target && !['none', 'failed', 'cancelled'].includes(p.target.status);
/** colour class for a ₹ value; zero stays in the body colour */
const tc = (v) => (v > 0 ? 'up' : v < 0 ? 'down' : '');
const sideWord = (p) => (p.side === 'BUY' ? 'Buy' : 'Sell');
const openPart = (p) => posPnl(p) - (p.realised || 0);

/** Held time as the difference of the clock minutes (10:58 − 10:41 = 17m), like the Figma frames:
 *  "17m" · "1h 26m" · "2h" */
function heldFor(from, to) {
  const m = Math.max(0, Math.floor(to / 60) - Math.floor(from / 60));
  const h = Math.floor(m / 60), r = m % 60;
  return h ? (r ? `${h}h ${r}m` : `${h}h`) : `${r}m`;
}
/** ₹ put at risk on the trade: the planned risk, else what the stop-loss put at stake */
function riskRs(p) {
  if (p.plannedRisk) return p.plannedRisk;
  if (!p.sl || p.sl.price == null) return 0;
  return Math.abs(p.avg - p.sl.price) * (p.openQty || p.lastQty || p.qty);
}
const r1 = (v) => String(Math.round(v * 10) / 10);

// Figma sizes hug-content text boxes to whole pixels (the advance width rounded up), so the
// auto-layout rows (pills, buttons, risk strip) step in whole pixels. <Fit> reproduces that.
const FONT = { r12: '400 12px "Inter Display"', m12: '500 12px "Inter Display"', s12: '600 12px "Inter Display"', r14: '400 14px "Inter Display"', m14: '500 14px "Inter Display"', m10: '500 10px "Inter Display"' };
const ctx = document.createElement('canvas').getContext('2d');
const widths = new Map();
const asked = new Set();
function textW(t, font, ls = 0) {
  const k = font + '|' + ls + '|' + t;
  if (widths.has(k)) return widths.get(k);
  ctx.font = font; ctx.letterSpacing = ls + 'px';
  const w = Math.ceil(ctx.measureText(t).width - 0.01);
  if (document.fonts?.check(font)) { if (widths.size > 4000) widths.clear(); widths.set(k, w); }
  else if (document.fonts && !asked.has(font)) { asked.add(font); document.fonts.load(font).then(() => emit()); }
  return w;
}
function Fit({ t, f, ls = 0, cls = '' }) {
  t = String(t);
  return html`<span class=${cx('fit', cls)} style=${`width:${textW(t, FONT[f], ls)}px`}>${t}</span>`;
}

// ------------------------------------------------------------------ page
export function PositionsPage() {
  // 05a: a scene can ask for the row menu to be open at an exact spot
  useEffect(() => {
    const pm = S.ui.pendingMenu;
    if (!pm || pm.kind !== 'position') return;
    const p = S.positions.find((x) => x.id === pm.posId);
    set((s) => {
      s.ui.pendingMenu = null;
      if (p) s.ui.menu = { x: pm.x, y: pm.y, items: posMenuItems(p), w: 216, anchor: p.id, sel: S.frozen ? 0 : undefined };
    });
  }, [S.ui.pendingMenu]);

  // E B C V D A, ↑ ↓ and ↵ inside the position menu (runs before the app's global B / S keys)
  useEffect(() => {
    window.addEventListener('keydown', menuKey, true);
    return () => window.removeEventListener('keydown', menuKey, true);
  }, []);

  // QA harness, loaded only with ?pqa=… or ?pdbg=1 (drives states that have no Figma scene)
  useEffect(() => { if (/[?&](pqa|pdbg)=/.test(location.search)) import('./positions-qa.js').then((m) => m.runQA()); }, []);

  const all = S.positions;
  const open = all.filter((p) => p.openQty > 0).sort((a, b) => (b.openedAt || 0) - (a.openedAt || 0));
  const closed = all.filter((p) => p.openQty === 0).sort((a, b) => (b.closedAt || 0) - (a.closedAt || 0));
  const f = S.ui.posFilter || 'All';
  const rows = f === 'Open' ? open : f === 'Closed' ? closed : [...open, ...closed];
  const counts = { All: all.length, Open: open.length, Closed: closed.length };
  const nudge = pickNudge(open);

  return html`
    <main class="main pos">
      <section class="pos-sec">
        <div class="w-title">
          <h2>Positions</h2>
          <div class="pos-filters" role="tablist">
            ${['All', 'Open', 'Closed'].map((k) => html`
              <button class=${cx('pill', f === k && 'on')} role="tab" aria-selected=${f === k} key=${k}
                onClick=${() => set((s) => { s.ui.posFilter = k; })}><${Fit} t=${k} f=${f === k ? 'm12' : 'r12'} /><span class="count"><${Fit} t=${counts[k]} f="m10" ls=${0.1} /></span></button>`)}
          </div>
        </div>
        <${Banners} />
        <${Summary} open=${open} />
        <div class="card pos-table">
          <div class="pos-head">
            <div class="c-ins"><${Fit} t="INSTRUMENT" f="m12" /></div><div class="c-qty"><${Fit} t="QTY" f="m12" /></div>
            <div class="c-avg"><${Fit} t="AVG" f="m12" /></div><div class="c-ltp"><${Fit} t="LTP" f="m12" /></div>
            <div class="c-pnl"><${Fit} t="P&L" f="m12" /></div><div class="c-gap"></div><div class="c-trk"><${Fit} t="SL → TARGET" f="m12" /></div><div class="c-act"></div>
          </div>
          ${rows.map((p) => (p.openQty > 0 ? html`<${OpenRow} p=${p} nudge=${nudge && nudge.id === p.id ? nudge.kind : null} key=${p.id} />` : html`<${ClosedRow} p=${p} key=${p.id} />`))}
          ${!all.length ? html`<${Empty} />` : !rows.length ? html`<div class="pos-none">${f === 'Open' ? 'Nothing open right now. Closed trades are under Closed.' : 'No closed trades yet today.'}</div>` : null}
        </div>
      </section>
      ${all.length || S.activity.length ? html`<${Activity} />` : null}
      <${PageFooter} />
    </main>`;
}

// ------------------------------------------------------------------ summary + risk strip
function Summary({ open }) {
  const d = dayPnl(), r = realised(), o = openPnl();
  const wc = worstCase();
  const used = lossUsedPct(wc);
  const xa = S.ui.exitAllOpen;
  // while the feed is paused the P&L numbers are as old as the last tick: shown grey, never as live
  const pc = (v) => (S.market.feed === 'paused' ? 'stale' : tc(v));
  return html`
    <div class="card pos-sum">
      <div class="pos-stats">
        <div class="pos-stat"><span class="lbl">Day P&L</span><span class=${cx('val', pc(d))}>${sinr(d)}</span></div>
        <div class="pos-stat"><span class="lbl">Realised</span><span class=${cx('val', pc(r))}>${sinr(r)}</span></div>
        <div class="pos-stat"><span class="lbl">Open P&L</span><span class=${cx('val', pc(o))}>${sinr(o)}</span></div>
        <div class="pos-stat"><span class="lbl">Margin Used</span><span class="val">${inr(marginUsed())} (${marginUsedPct()}%)</span></div>
      </div>
      <div class=${cx('pos-risk', !open.length && 'bare')}>
        <div class="pos-wc" onMouseEnter=${tipOn(wc.unknown ? `${wc.unknown} has no stop-loss, so its loss has no floor` : 'Realised P&L plus every open position closed at its SL')} onMouseLeave=${tipOff}>
          <${Fit} t="If All SLs Hit" f="r14" cls="t2" />
          ${wc.unknown
            ? html`<${Fit} t=${`Unknown: ${wc.unknown} has no SL`} f="m14" cls="md warn" />`
            : wc.pending ? html`<${Fit} t="Placing SL…" f="m14" cls="md t3" />`
            : html`<${Fit} t=${sinr(wc.v)} f="m14" cls=${cx('md', tc(wc.v))} />`}
        </div>
        <div class="pos-loss">
          <${Fit} t="Loss Limit" f="r14" cls="t2" />
          <span class="meter" role="meter" aria-valuenow=${used} aria-valuemin="0" aria-valuemax="100">${used > 0 && !wc.unknown ? html`<i style=${`width:max(3px, ${used}%)`}></i>` : null}</span>
          <${Fit} t=${wc.unknown ? 'Unknown' : `${used}% of ${inr(S.rules.dailyLimit)}`} f="m14" cls="md" />
        </div>
        <span class="grow"></span>
        ${open.length ? html`
          <div class=${cx('pos-xa', xa && 'open')}>
            <button class=${cx('btn s btn-secondary pos-b2', xa && 'on')} aria-haspopup="dialog" aria-expanded=${!!xa}
              onClick=${() => set((s) => { s.ui.exitAllOpen = !s.ui.exitAllOpen; s.ui.tip = null; })}><${Fit} t="Exit All" f="s12" /></button>
            ${xa ? html`<${ExitAllPop} open=${open} />` : null}
          </div>` : null}
      </div>
    </div>`;
}

function ExitAllPop({ open }) {
  const close = () => set((s) => { s.ui.exitAllOpen = false; });
  const n = open.length;
  const lock = Math.round(open.reduce((a, p) => a + openPart(p), 0));
  const confirm = () => {
    const ids = open.map((p) => p.id);
    exitAll();
    set((s) => { for (const p of s.positions) if (ids.includes(p.id) && p.openQty === 0) p.exitVia = 'all'; });
  };
  return html`
    <div class="menu-catch" onMouseDown=${close}></div>
    <div class="pop pos-xa-pop" role="dialog" aria-label="Exit all positions" onMouseDown=${(e) => e.stopPropagation()}>
      <div class="xa-title">Exit ${n} position${n > 1 ? 's' : ''} at market?</div>
      <div class="xa-lines">
        ${open.map((p) => { const v = Math.round(openPart(p)); return html`
          <div class="xa-line" key=${p.id}><span class="t2">${p.sym} ${p.openQty}</span><${Fit} t=${sinr(v)} f="m12" cls=${cx('md', tc(v))} /></div>`; })}
      </div>
      <i class="xa-div"></i>
      <div class="xa-line"><span class="md">You lock in</span><${Fit} t=${`${sinr(lock)} · Day P&L ${sinr(dayPnl())}`} f="m12" cls=${cx('md', tc(lock))} /></div>
      <div class="xa-note">Their SL and Target orders are cancelled.</div>
      <div class="xa-acts">
        <button class="btn s btn-ghost" onClick=${close}><${Fit} t="Cancel" f="s12" /></button>
        <button class="btn s btn-sell" onClick=${confirm}><${Fit} t=${`Exit ${n} at Market`} f="s12" /></button>
      </div>
    </div>`;
}

// ------------------------------------------------------------------ rows
function Ident({ p, sub, dim }) {
  return html`
    <div class="c-ins">
      <button class="pos-ins" onClick=${() => go('stock', p.sym)}>
        <${Logo} sym=${p.sym} />
        <span class="pos-id">
          <span class="pos-name"><${Fit} t=${p.sym} f="m14" cls=${cx('sym', dim && 'dim')} /><span class="tag s neutral"><${Fit} t=${PRODUCT[p.product] || p.product} f="m10" ls=${0.1} /></span></span>
          <span class="pos-meta">${sub}</span>
        </span>
      </button>
    </div>`;
}

function PnlCell({ p }) {
  const v = posPnl(p);
  return html`
    <div class="c-pnl">
      <span class=${cx('pv', tc(roundTo(v, 0)))}>${sinr(v)}</span>
      <span class=${cx('pp', tc(roundTo(v, 0)))}>${spct(posPnlPct(p))}</span>
    </div>`;
}

// After an exit the rows re-sort and the next row's Exit slides under the pointer: ignore a second
// Exit click for a moment so a double-click can't close two positions.
let lastExit = 0;
function exitRow(p) {
  if (performance.now() - lastExit < 600) return;
  lastExit = performance.now();
  tipOff();
  exitPosition(p.id);
}

// The shared menu closes on mousedown outside it, so a click on ⋯ that closed it must not reopen it.
const menuSeen = {};
function toggleMenu(e, p) {
  if (S.ui.menu?.anchor === p.id) { set((s) => { s.ui.menu = null; }); return; }
  if (performance.now() - (menuSeen[p.id] || 0) < 350) return;
  openMenu(e, posMenuItems(p), { alignRight: true, w: 216, anchor: p.id });
}

function OpenRow({ p, nudge }) {
  const q = S.quotes[p.sym];
  const flash = q.flash && performance.now() - q.flashAt < 600 ? 'flash-' + q.flash : '';
  const menuOn = S.ui.menu?.anchor === p.id;
  if (menuOn) menuSeen[p.id] = performance.now();
  const sub = `${sideWord(p)} · ${p.exch || 'NSE'} · Held ${heldFor(p.openedAt, S.clock.t)}`;
  return html`
    <div class="pos-row" data-pos=${p.id}>
      <div class="pos-line">
        <${Ident} p=${p} sub=${sub} />
        <div class="c-qty">${p.openQty}</div>
        <div class="c-avg">${num(p.avg)}</div>
        <div class="c-ltp"><span class=${cx('ltpv', flash)}>${num(q.ltp)}</span></div>
        <${PnlCell} p=${p} />
        <div class="c-gap"></div>
        <${SlTarget} p=${p} ltp=${q.ltp} />
        <div class="c-act">
          <button class="btn s btn-secondary pos-b2" onClick=${() => exitRow(p)}
            onMouseEnter=${tipOn(`${p.side === 'BUY' ? 'Sell' : 'Buy back'} ${p.openQty} at market`)} onMouseLeave=${tipOff}><${Fit} t="Exit" f="s12" /></button>
          <button class=${cx('icon-btn', menuOn && 'on')} aria-label=${`More actions for ${p.sym}`} aria-haspopup="menu"
            onClick=${(e) => toggleMenu(e, p)}><${Icon} n="more" /></button>
        </div>
      </div>
      <${Nudge} p=${p} kind=${nudge} />
    </div>`;
}

function ClosedRow({ p }) {
  const q = S.quotes[p.sym];
  const sub = `${sideWord(p)} · ${p.exch || 'NSE'} · Closed ${hm(p.closedAt)}${p.exitHow && p.openedAt != null ? ` · Held ${heldFor(p.openedAt, p.closedAt)}` : ''}`;
  const out = closedText(p);
  return html`
    <div class="pos-row closed" data-pos=${p.id}>
      <div class="pos-line">
        <${Ident} p=${p} sub=${sub} dim />
        <div class="c-qty">0</div>
        <div class="c-avg">${num(p.avg)}</div>
        <div class="c-ltp">${num(q.ltp)}</div>
        <${PnlCell} p=${p} />
        <div class="c-gap"></div>
        <div class="c-trk"><span class=${cx('pos-out', out.cls)}>${out.t}</span></div>
        <div class="c-act"></div>
      </div>
    </div>`;
}

/** The sentence that replaces the track once a trade is closed */
function closedText(p) {
  const risk = riskRs(p);
  const R = risk > 0 ? p.realised / risk : null;
  const at = p.exitPrice != null ? num(p.exitPrice) : null;
  if (p.exitHow === 'target') return { cls: 'up', t: `Target hit at ${at}${R && R > 0 ? ` · R:R 1:${r1(R)}` : ''}` };
  if (p.exitHow === 'sl') {
    if (R == null || Math.abs(R) < 0.05) return { cls: '', t: `SL hit at ${at}${R != null ? ' · At Cost' : ''}` };
    return { cls: R < 0 ? 'down' : 'up', t: `SL hit at ${at} · ${R < 0 ? MINUS : '+'}${r1(Math.abs(R))}R` };
  }
  if (p.exitHow === 'manual') return { cls: '', t: `Exited at ${at} · ${p.exitVia === 'all' ? 'Exit All' : 'by you'}` };
  return { cls: '', t: p.exitNote || (at ? `Closed at ${at}` : 'Closed') };
}

// ------------------------------------------------------------------ SL → Target track
/** Map prices onto the 220 px track: left end = SL, right end = target (2R when there is none).
 *  A cancelled or failed SL still sets the scale, so the ring doesn't jump when the stop goes. */
function geo(p, ltp) {
  const d = dirOf(p);
  const live = hasSL(p);
  const slX = p.sl?.price != null ? d * (p.sl.price - p.avg) : null; // < 0 while the SL is below cost (long)
  const tgtX = hasTarget(p) ? d * (p.target.price - p.avg) : null;
  const ltpX = d * (ltp - p.avg);
  const virt = slX != null && slX < 0 ? -slX : p.avg * 0.005;
  const R = tgtX != null && tgtX > 0 ? tgtX : 2 * virt;
  const L = slX != null ? Math.min(slX, 0) : -virt;
  const at = (x) => (Math.max(L, Math.min(R, x)) - L) / (R - L) * TW;
  return { e: at(0), now: at(ltpX), ltpX, bare: !live, lock: live && slX > 0 ? at(slX) : null, risk: live && slX < 0, reward: tgtX != null && tgtX > 0 };
}
const px = (v) => `${Math.round(v * 100) / 100}px`;

function SlTarget({ p, ltp }) {
  const g = geo(p, ltp);
  const edit = (focus) => () => window.__openEdit?.(p.id, focus);
  let slLbl;
  if (hasSL(p)) {
    const gap = dirOf(p) * (p.sl.price - p.avg);
    const extra = Math.abs(gap) < 0.001 ? ' · At Cost' : gap > 0 ? ` · ${sinr(gap * p.openQty)}` : '';
    slLbl = html`<button class="tl" onClick=${edit()}><${Fit} t=${`SL ${num(p.sl.price)}${extra}`} f="r12" /></button>`;
  } else {
    slLbl = html`<button class="tl nosl" onClick=${edit()}><${Fit} t="No SL" f="r12" /></button>`;
  }
  const tgtLbl = hasTarget(p)
    ? html`<button class="tl" onClick=${edit('target')}><${Fit} t=${`Target ${num(p.target.price)}`} f="r12" /></button>`
    : html`<button class="tl add" onClick=${edit('target')}><${Fit} t="+ Add Target" f="m12" /></button>`;
  const so = hasSL(p) ? slOutcome(p) : null, to = tgtOutcome(p);
  const tip = `${so == null ? 'No SL' : 'At SL ' + sinr(so)} · Now ${sinr(openPart(p))}${to != null && hasTarget(p) ? ' · At Target ' + sinr(to) : ''}`;
  const win = g.ltpX >= 0;
  const pl = win ? g.e : g.now, pw = Math.abs(g.now - g.e);
  const ring = Math.max(5, Math.min(TW - 5, g.now));
  return html`
    <div class="c-trk pos-trk">
      <div class="tls">${slLbl}${tgtLbl}</div>
      <div class="trk" onMouseEnter=${tipOn(tip)} onMouseLeave=${tipOff}>
        <i class="base"></i>
        ${g.bare ? html`<i class="ltp" style=${`left:${px(ring - 5)}`}></i>` : html`
        ${g.risk ? html`<i class="risk" style=${`width:${px(g.e)}`}></i>` : null}
        ${g.reward ? html`<i class="reward" style=${`left:${px(g.e)}; width:${px(TW - g.e)}`}></i>` : null}
        ${g.lock != null ? html`<i class="lock" style=${`left:${px(g.e)}; width:${px(g.lock - g.e)}`}></i>` : null}
        ${pw > 0.5 ? html`<i class=${cx('prog', !win && 'loss')} style=${`left:${px(pl)}; width:${px(pw)}`}></i>` : null}
        <i class="entry" style=${`left:${px(Math.max(0, Math.min(TW - 2, g.e - 1)))}`}></i>
        <i class="ltp" style=${`left:${px(ring - 5)}`}></i>`}
      </div>
    </div>`;
}

// ------------------------------------------------------------------ row nudges
const snap10 = (v) => roundTo(Math.round(v * 10) / 10, 2);
const slBuffer = (v) => (v >= 1000 ? 0.40 : v >= 250 ? 0.15 : 0.05);
/** The SL the edit window will pre-fill: a failed SL keeps its price, else just beyond VWAP, else 1% away */
function suggestSL(p, q) {
  const long = p.side === 'BUY';
  const v = q.vwap;
  if (p.sl?.price) {
    const beyond = v != null && (long ? p.sl.price < v : p.sl.price > v);
    return { price: p.sl.price, why: beyond ? (long ? 'below VWAP' : 'above VWAP') : 'your planned stop' };
  }
  if (v != null && (long ? v < q.ltp : v > q.ltp)) return { price: snap10(long ? v - slBuffer(q.ltp) : v + slBuffer(q.ltp)), why: long ? 'below VWAP' : 'above VWAP' };
  return { price: snap10(q.ltp * (long ? 0.99 : 1.01)), why: long ? '1% below LTP' : '1% above LTP' };
}

/** Profit at or above the risk taken (planned risk, else 1R from the SL) while the SL is still on
 *  the losing side of cost: worth offering SL to cost. */
function costNudgeDue(p) {
  if (!hasSL(p) || S.ui.nudgeOff?.[p.id]) return false;
  const risk = p.plannedRisk || Math.abs(p.avg - p.sl.price) * p.openQty;
  return dirOf(p) * (p.sl.price - p.avg) < -0.001 && risk > 0 && openPart(p) >= risk;
}
/** One nudge on the page at a time: a missing stop-loss outranks the SL-to-cost offer (05c).
 *  None while that position's SL & Target are open in the edit window (05b): it would repeat it. */
function pickNudge(open) {
  const off = S.ui.nudgeOff || {};
  const editing = S.ow?.mode === 'edit' ? S.ow.posId : null;
  open = open.filter((p) => p.id !== editing);
  const nosl = open.find((p) => !hasSL(p) && !p.protecting && !off[p.id + ':nosl']); // not while its SL is still on the way
  if (nosl) return { id: nosl.id, kind: 'nosl' };
  const win = open.find(costNudgeDue);
  return win ? { id: win.id, kind: 'cost' } : null;
}

function Nudge({ p, kind }) {
  if (!kind) return null;
  const d = dirOf(p);
  const q = S.quotes[p.sym];
  const notNow = (k) => () => set((s) => { s.ui.nudgeOff = { ...s.ui.nudgeOff, [k]: true }; });
  // no stop-loss: amber. Its own dismissal key, so passing on the profit nudge never hides it.
  if (kind === 'nosl') {
    const cost = Math.floor(q.ltp * 0.01 * p.openQty);
    const s = suggestSL(p, q);
    return html`
      <div class="pos-nudge amber">
        <div class="nb">
          <${Icon} n="alert" />
          <div class="nb-txt"><${Fit} t=${`${p.sym} has no stop-loss.`} f="m12" cls="nb-title" /><span>A 1% ${d > 0 ? 'fall' : 'rise'} costs ${inr(cost)}. Add one at ${num(s.price)}, ${s.why}.</span></div>
          <div class="nb-acts">
            <button class="btn s btn-primary" onClick=${() => window.__openEdit?.(p.id)}><${Fit} t="Add SL" f="s12" /></button>
            <button class="btn s btn-ghost" onClick=${notNow(p.id + ':nosl')}><${Fit} t="Not Now" f="s12" /></button>
          </div>
        </div>
      </div>`;
  }
  const wc = worstCase();
  const after = Math.round(wc.v - (slOutcome(p) || 0));
  const line = wc.unknown
    ? `Move SL to cost ${num(p.avg)} and this trade can’t end in a loss.`
    : after >= 0
      ? `Move SL to cost ${num(p.avg)} and you still end today at ${sinr(after)}.`
      : `Move SL to cost ${num(p.avg)} and your worst case today improves to ${sinr(after)}.`;
  return html`
    <div class="pos-nudge">
      <div class="nb">
        <${Icon} n="shield-check" />
        <div class="nb-txt"><${Fit} t="Profit is above your risk." f="m12" cls="nb-title" /><span>${line}</span></div>
        <div class="nb-acts">
          <button class="btn s btn-primary" onClick=${() => modifySL(p.id, p.avg)}><${Fit} t="Move SL to Cost" f="s12" /></button>
          <button class="btn s btn-ghost" onClick=${notNow(p.id)}><${Fit} t="Not Now" f="s12" /></button>
        </div>
      </div>
    </div>`;
}

// ------------------------------------------------------------------ banners
let limitSeen = null;
function Banners() {
  const out = [];
  const t = S.clock.t;
  if (limitHit()) {
    const ev = S.activity.find((a) => /loss limit reached/i.test(a.title));
    if (limitSeen == null) limitSeen = t;
    const at = ev ? ev.t : limitSeen;
    out.push(html`
      <div class="pos-banner danger" role="alert" key="limit">
        <${Icon} n="lock" />
        <div class="pb-txt"><${Fit} t=${`Loss limit reached at ${hm(at)}.`} f="m12" cls="pb-title" /><span>New orders are paused till Monday. Exits and SL edits still work.</span></div>
      </div>`);
  } else limitSeen = null;

  if (S.market.feed === 'paused') {
    const since = S.market.pausedAt ?? t;
    const ago = 12 + Math.max(0, Math.round(t - since));
    out.push(html`
      <div class="pos-banner amber" role="status" key="feed">
        <${Icon} n="pause" />
        <div class="pb-txt"><${Fit} t=${`Live prices paused ${ago < 60 ? ago + ' s' : Math.floor(ago / 60) + ' min'} ago.`} f="m12" cls="pb-title" /><span>P&L and If All SLs Hit are as of ${hms(t - ago)}. Reconnecting.</span></div>
        <button class="btn s btn-secondary pos-b2" onClick=${() => setFeed('live')}><${Fit} t="Retry Now" f="s12" /></button>
      </div>`);
  }

  const mis = openPositions().filter((p) => p.product === 'MIS');
  if (mis.length && (S.ui.squareOff || (t >= T(15, 0) && t < SQUARE_OFF))) {
    const left = Math.max(0, Math.floor(SQUARE_OFF - t));
    const clock = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    const one = mis.length === 1 ? mis[0] : null;
    const when = left ? `${clock} left` : 'squaring off now';
    out.push(html`
      <div class="pos-banner amber" role="status" key="sq">
        <${Icon} n="timer" />
        <div class="pb-txt"><span class="pb-title">${one ? `${one.sym} ${one.openQty} · Intraday squares off at 15:15 · ${when}` : `${mis.length} Intraday positions square off at 15:15 · ${when}`}</span></div>
        ${one ? html`
          <button class="btn s btn-secondary pos-b2" onClick=${() => convertProduct(one.id)}><${Fit} t="Convert to Delivery" f="s12" /></button>
          <button class="btn s btn-secondary pos-b2" onClick=${() => exitPosition(one.id)}><${Fit} t="Exit at Market" f="s12" /></button>` : html`
          <button class="btn s btn-secondary pos-b2" onClick=${() => set((s) => { s.ui.exitAllOpen = true; })}><${Fit} t="Exit All at Market" f="s12" /></button>`}
      </div>`);
  }
  return out.length ? out : null;
}

// ------------------------------------------------------------------ empty
function Empty() {
  return html`
    <div class="pos-empty">
      <${Icon} n="shield-check" s=${24} cls="pe-ic" />
      <div class="pe-t">No positions today</div>
      <div class="pe-s">Trades you place show here with their SL and Target, and what you’d lose if every SL hits.</div>
      <button class="btn s btn-secondary pos-b2" onClick=${() => window.__focusSearch?.()}><${Fit} t="Find a Stock" f="s12" /><${Kbd} k="⌘K" /></button>
    </div>`;
}

// ------------------------------------------------------------------ activity
function Activity() {
  const list = S.activity;
  return html`
    <section class="pos-sec">
      <div class="w-title">
        <h2>Today’s Activity</h2>
        <button class="link" onClick=${() => go('orders')}><${Fit} t="All Orders" f="m14" /><${Icon} n="chevron-right" /></button>
      </div>
      <div class="card act-list">
        ${list.length ? list.map((a, i) => html`
          <div class="act-row" key=${`${list.length - i}|${a.t}`}>
            <span class=${cx('act-ic', a.tone === 'up' && 'up', a.tone === 'down' && 'down')}><${Icon} n=${a.ic || 'info'} s=${14} /></span>
            <div class="act-txt"><div class="act-t">${a.title}</div>${a.sub ? html`<div class="act-s">${a.sub}</div>` : null}</div>
            <${Fit} t=${hms(a.t)} f="r12" cls="act-time" />
          </div>`) : html`<div class="pos-none">Orders, fills and SL changes show here as they happen.</div>`}
      </div>
    </section>`;
}

// ------------------------------------------------------------------ footer
const FOOT_LINKS = ['Disclosures', 'Investor Charter', 'Privacy Policy', 'Terms of Use', 'Raise a Complaint'];
function PageFooter() {
  return html`
    <footer class="pos-foot">
      <div class="pf-disc">Investments in the securities market are subject to market risks. Read all related documents carefully before investing.</div>
      <div class="pf-row">
        <nav class="pf-links">${FOOT_LINKS.map((l) => html`<button key=${l} onClick=${() => window.__soon?.(l)}>${l}</button>`)}</nav>
        <span class="pf-copy">© 2026 HDFC Securities Ltd.</span>
      </div>
    </footer>`;
}
