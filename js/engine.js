// State, derived numbers, actions and the market simulation.
import { S, set, emit, nextId } from './store.js';
import { INSTRUMENTS, INDICES, NIFTY, WATCHLISTS, FUNDS_TOTAL, initialPositions, initialActivity, T } from './data.js';
import { REL_5M } from './candles.js';
import { sinr, inr, num, snapTick, hms, roundTo } from './format.js';

// ------------------------------------------------------------------ init
export function initState(opts = {}) {
  const q = {};
  for (const [sym, i] of Object.entries(INSTRUMENTS)) {
    q[sym] = { ...i, sym, bid: i.bid ?? roundTo(i.ltp - (i.ltp < 250 ? 0.01 : 0.05), 2), ask: i.ask ?? roundTo(i.ltp + (i.ltp < 250 ? 0.01 : 0.05), 2), base: i.ltp, flash: null, flashAt: 0 };
  }
  Object.assign(S, {
    clock: { t: T(10, 41, 8), speed: 1, running: true },
    market: { status: 'open', feed: 'live', pausedAt: null, lastTick: T(10, 41, 8) },
    route: { page: 'home', sym: 'RELIANCE' },
    quotes: q,
    indices: INDICES.map((x) => ({ ...x })),
    nifty: { ...NIFTY },
    candles: buildCandles(),
    rules: { risk: 2000, dailyLimit: 10000, slRule: 'VWAP' },
    funds: { total: FUNDS_TOTAL, added: 0 },
    positions: initialPositions(),
    orders: [],
    gtts: [], // Good Till Triggered: buy/sell at market when the price reaches the trigger; SL and Target then go as one OCO
    activity: initialActivity(),
    toasts: [],
    ow: null, // order window
    ui: {
      watchlist: 0, collapsed: {}, sort: 'LTP %', hoverRow: null, search: { open: false, q: '', sel: 0 },
      menu: null, tip: null, hide: false, nudgeOff: { 'p-infy': true }, /* INFY crossed +1R before 10:41; Arjun already let that nudge pass */ exitAllOpen: false, rulesOpen: false, demo: false,
      posFilter: 'All', alertFilter: 'Your Alerts', moversTab: 'Gainers', newsTab: 'Watchlist',
      tf: '5m', chartType: 'candles', indicators: { vwap: true, ema: true }, depthLevels: 5, stockTab: 'Overview',
      exch: 'NSE', story: 'idle', storyAuto: true, lastAlertShown: false,
    },
    demo: { margin: 'ok', reject: false, slFail: false, slip: false, slowExchange: false, losses3: false, nearLimit: false },
    undo: null,
  }, opts);
}

function buildCandles() {
  const prev = REL_5M.ohlc.slice(0, 41).map((c, i) => ({ t: T(12, 5) + i * 300, day: 17, o: c[0], h: c[1], l: c[2], c: c[3], v: REL_5M.vol[i], ema: REL_5M.ema[i] }));
  const today = REL_5M.ohlc.slice(41).map((c, i) => ({ t: T(9, 15) + i * 300, day: 18, o: c[0], h: c[1], l: c[2], c: c[3], v: REL_5M.vol[41 + i], ema: REL_5M.ema[41 + i], vwap: REL_5M.vwap[i] }));
  return { RELIANCE: [...prev, ...today] };
}

// ------------------------------------------------------------------ selectors
export const ltp = (sym) => S.quotes[sym]?.ltp;
export const chg = (sym) => { const q = S.quotes[sym]; return q ? q.ltp - q.prev : 0; };
export const chgPct = (sym) => { const q = S.quotes[sym]; return q ? ((q.ltp - q.prev) / q.prev) * 100 : 0; };

export const openPositions = () => S.positions.filter((p) => p.openQty > 0);
export function posPnl(p) {
  const q = S.quotes[p.sym];
  if (p.openQty === 0) return p.realised;
  const dir = p.side === 'BUY' ? 1 : -1;
  return p.realised + dir * (q.ltp - p.avg) * p.openQty;
}
export function posPnlPct(p) {
  const pnl = posPnl(p);
  return (pnl / (p.avg * (p.openQty || p.qty))) * 100;
}
/** loss if this position's SL fills at its trigger (signed, usually negative); null when no SL */
export function slOutcome(p) {
  if (p.openQty === 0) return 0;
  if (!p.sl || ['none', 'failed', 'cancelled'].includes(p.sl.status)) return null; // a cancelled or failed stop protects nothing
  const dir = p.side === 'BUY' ? 1 : -1;
  return dir * (p.sl.price - p.avg) * p.openQty;
}
export function tgtOutcome(p) {
  if (!p.target || p.openQty === 0) return null;
  const dir = p.side === 'BUY' ? 1 : -1;
  return dir * (p.target.price - p.avg) * p.openQty;
}
export const realised = () => S.positions.reduce((a, p) => a + (p.realised || 0), 0);
export const openPnl = () => openPositions().reduce((a, p) => a + (posPnl(p) - (p.realised || 0)), 0);
export const dayPnl = () => realised() + openPnl();
/** If All SLs Hit: realised + every open position closed at its SL. unknown = a position has no SL.
 *  pending = a position that just filled and whose SL is on its way (~0.8 s): shown as "Placing SL…", never as a warning. */
export function worstCase() {
  let v = realised();
  let unknown = null, pending = null;
  for (const p of openPositions()) {
    const o = slOutcome(p);
    if (o == null) { if (p.protecting) pending = p.sym; else unknown = p.sym; continue; }
    v += o;
  }
  return { v: roundTo(v, 0), unknown, pending };
}
export function lossUsedPct(wc = worstCase()) {
  const loss = Math.max(0, -wc.v, -dayPnl());
  return Math.min(100, Math.round((loss / S.rules.dailyLimit) * 100));
}
const levOf = (sym, product) => (product === 'MIS' ? (S.quotes[sym].mis || 5) : product === 'MTF' ? (S.quotes[sym].mtf || 1) : 1);
export const prodName = (p) => (p === 'MIS' ? 'Intraday' : p === 'MTF' ? 'MTF' : 'Delivery');
export const marginOf = (p) => (p.openQty === 0 ? 0 : (p.avg * p.openQty) / levOf(p.sym, p.product));
export const marginUsed = () => openPositions().reduce((a, p) => a + marginOf(p), 0) + pendingMargin();
const pendingMargin = () => S.orders.filter((o) => o.status === 'pending').reduce((a, o) => a + (o.price * (o.qty - (o.filled || 0))) / levOf(o.sym, o.product), 0);
export const fundsAvailable = () => S.funds.total + S.funds.added - marginUsed() + Math.min(0, realised());
export const marginUsedPct = () => Math.round((marginUsed() / (S.funds.total + S.funds.added)) * 100);
export const limitHit = () => dayPnl() <= -S.rules.dailyLimit;
export const position = (sym) => S.positions.find((p) => p.sym === sym && p.openQty > 0);

// ------------------------------------------------------------------ activity + toasts
export function log(ic, title, sub, tone = 'flat', t = S.clock.t) {
  S.activity.unshift({ t, ic, title, sub, tone });
}

const TOAST_MS = { success: 8000, info: 10000, danger: 0, alert: 30000 };
export function toast(o) {
  const id = o.id || nextId('t');
  const existing = S.toasts.find((t) => t.id === id);
  const ms = o.ms ?? TOAST_MS[o.type || 'info'];
  const next = { id, type: 'info', actions: [], ...o, ms, born: performance.now(), paused: false, left: ms };
  if (existing) Object.assign(existing, next);
  else S.toasts.push(next);
  if (S.toasts.length > 3) S.toasts.splice(0, S.toasts.length - 3);
  emit();
  return id;
}
export function dismiss(id) {
  const t = S.toasts.find((x) => x.id === id);
  if (!t || t.leaving) return;
  t.leaving = true; emit();
  setTimeout(() => { S.toasts = S.toasts.filter((x) => x.id !== id); emit(); }, 180);
}
export function tickToasts(dtMs) {
  for (const t of S.toasts) {
    if (!t.ms || t.paused || t.leaving) continue;
    t.left -= dtMs;
    if (t.left <= 0) dismiss(t.id);
  }
}

// ------------------------------------------------------------------ navigation
export function go(page, sym) {
  set((s) => {
    s.route = { page, sym: sym || s.route.sym };
    s.ui.menu = null; s.ui.search.open = false; s.ui.exitAllOpen = false;
  });
  // push (not replace) so the browser's Back button walks the app's own pages; app.js listens to popstate
  const h = `#/${page}${page === 'stock' ? '/' + (sym || S.route.sym) : ''}`;
  try { if (location.hash !== h) history.pushState(null, '', h); } catch (e) {}
  window.scrollTo({ top: 0 });
}

// ------------------------------------------------------------------ order placement
export const PLACE_MS = { send: 320, fill: 380, protect: 420 };

/** Called by the order window with a fully-resolved plan */
export function placeOrder(plan) {
  const q = S.quotes[plan.sym];
  const now = S.clock.t;
  const fromWindow = !!(S.ow && S.ow.placing); // a GTT that triggers must not close a window the trader has open for something else
  if (S.demo.reject && fromWindow) {
    set((s) => { s.ow.placing = false; s.ow.rejected = `Rejected by NSE at ${hms(now)} · exchange timeout, the order was not accepted. Nothing was bought.`; });
    log('alert', `Order rejected · ${plan.sym}`, 'Margin blocked by an open order · nothing was bought', 'down');
    return;
  }
  if (S.market.status === 'closed' && !plan.fromGTT) {
    // AMO: queued for the open. Nothing is bought now; the margin is blocked like any pending order.
    const id = nextId('o'), atid = nextId('t'), sw = plan.side === 'BUY' ? 'Buy' : 'Sell';
    const price = plan.priceMode === 'limit' ? plan.limit : (plan.side === 'BUY' ? q.ask : q.bid);
    S.orders.unshift({ id, sym: plan.sym, side: plan.side, qty: plan.qty, filled: 0, price, product: plan.product, status: 'pending', amo: true, plan, t: now });
    if (fromWindow) set((s) => { s.ow = null; });
    log('clock', `AMO placed · ${sw} ${plan.qty} ${plan.sym}`, `${plan.priceMode === 'limit' ? 'Limit ₹' + num(plan.limit) : 'Market'} · ${prodName(plan.product)} · goes to NSE at 9:15 AM on Monday`);
    toast({ id: atid, type: 'info', title: `AMO placed · ${sw} ${plan.qty} ${plan.sym}`, text: `It goes to NSE when the market opens, 9:15 AM on Monday. Nothing is bought now${plan.sl ? '; SL and Target go in the moment it fills' : ''}.`, ms: 10000,
      actions: [{ label: 'Cancel AMO', run: () => cancelOrder(id, atid) }] });
    emit();
    return;
  }
  const isLimit = plan.priceMode === 'limit';
  const marketable = !isLimit || (plan.side === 'BUY' ? plan.limit >= q.ask : plan.limit <= q.bid);
  const tid = nextId('t');
  const sideWord = plan.side === 'BUY' ? 'Buy' : 'Sell';
  // close window
  if (fromWindow) set((s) => { s.ow = null; });
  toast({ id: tid, type: 'info', title: `${sideWord} ${plan.qty} ${plan.sym} · sent to NSE`, text: `${hms(now)}.4 · ${isLimit ? 'Limit ₹' + num(plan.limit) : 'Market'} · ${prodName(plan.product)}. SL and Target go next.`, ms: 0, actions: [] });

  if (!marketable) {
    // resting limit order
    const id = nextId('o');
    S.orders.unshift({ id, sym: plan.sym, side: plan.side, qty: plan.qty, filled: 0, price: plan.limit, product: plan.product, status: 'pending', plan, t: now });
    setTimeout(() => {
      toast({ id: tid, type: 'info', title: `${sideWord} ${plan.qty} ${plan.sym} at ₹${num(plan.limit)} · Pending`, text: 'Waiting at your limit. SL and Target go in the moment it fills.', ms: 0,
        actions: [{ label: 'Cancel Order', run: () => cancelOrder(id, tid) }, { label: 'Modify', run: () => window.__openModify?.(id) }] });
      log('clock', `Placed ${sideWord.toLowerCase()} ${plan.qty} ${plan.sym} at ₹${num(plan.limit)}`, `Limit · ${prodName(plan.product)} · pending`);
      emit();
    }, PLACE_MS.send);
    return;
  }
  if (S.demo.slowExchange) {
    // The order sits at NSE unconfirmed: it is a real pending order (margin blocked, shown in Today's Activity) until it fills or is cancelled.
    const oid = nextId('o');
    S.orders.unshift({ id: oid, sym: plan.sym, side: plan.side, qty: plan.qty, filled: 0, price: plan.entry, product: plan.product, status: 'pending', waiting: true, plan, t: now });
    log('clock', `Sent ${plan.qty} ${plan.sym} to NSE · waiting`, `Market · ${prodName(plan.product)} · no confirmation after 6 s · not sent again`, 'flat', now);
    const timers = [];
    const cancel = () => {
      const o = S.orders.find((x) => x.id === oid);
      if (!o || o.status !== 'pending') return;
      timers.forEach(clearTimeout);
      o.status = 'cancelled'; S.demo.slowExchange = false;
      log('x', `Order cancelled · ${plan.sym}`, `${sideWord} ${plan.qty} at market · NSE confirmed the cancel · nothing was bought`);
      toast({ id: tid, type: 'info', title: 'Order cancelled', text: `${sideWord} ${plan.qty} ${plan.sym} at market. NSE confirmed the cancel, so nothing was bought.`, ms: 8000, actions: [] });
      emit();
    };
    const waitToast = () => toast({ id: tid, type: 'info', title: 'Sent to NSE 6 s ago · waiting', text: 'No confirmation yet. We are not sending it again; the order book refreshes every second.', ms: 0,
      // on Positions the order is already in view, so only Cancel stays
      actions: S.route.page === 'positions' ? [{ label: 'Cancel Order', run: cancel }] : [{ label: 'Check Order Book', run: () => { go('positions'); waitToast(); } }, { label: 'Cancel Order', run: cancel }] });
    timers.push(setTimeout(waitToast, 1500));
    timers.push(setTimeout(() => {
      const o = S.orders.find((x) => x.id === oid);
      if (!o || o.status !== 'pending') return; // cancelled in the meantime: nothing is bought
      o.status = 'executed'; S.demo.slowExchange = false;
      finishFill(plan, tid);
    }, 6000));
    emit();
    return;
  }
  setTimeout(() => finishFill(plan, tid), PLACE_MS.send);
}

function finishFill(plan, tid) {
  const q = S.quotes[plan.sym];
  let price = plan.priceMode === 'limit' ? Math.min(plan.limit, plan.side === 'BUY' ? q.ask : 1e9) : (plan.side === 'BUY' ? q.ask : q.bid);
  if (plan.priceMode === 'limit' && plan.side === 'SELL') price = Math.max(plan.limit, q.bid);
  if (S.demo.slip) price = roundTo(price + (plan.side === 'BUY' ? 0.7 : -0.7), 2);
  const now = S.clock.t;
  const sideWord = plan.side === 'BUY' ? 'Buy' : 'Sell';
  toast({ id: tid, type: 'info', title: `Filled ${plan.qty} at ₹${num(price)}`, text: plan.sl || plan.target ? `Placing ${plan.sl ? 'SL ' + num(plan.sl) : ''}${plan.sl && plan.target ? ' and ' : ''}${plan.target ? 'Target ' + num(plan.target) : ''}${plan.sl && plan.target ? ' (one cancels the other).' : '.'}` : 'No SL on this one.', ms: 0 });
  // book the fill: same side merges; the opposite side closes the open position first (net position), and only the rest opens new
  let p = position(plan.sym);
  let closed = null;
  if (p && p.side === plan.side) {
    const qty = p.openQty + plan.qty;
    p.avg = roundTo((p.avg * p.openQty + price * plan.qty) / qty, 2);
    p.openQty = qty; p.qty = qty;
  } else if (p) {
    const closeQty = Math.min(p.openQty, plan.qty);
    let pnl;
    if (closeQty === p.openQty) pnl = closePosition(p, price, 'manual');
    else { const d = p.side === 'BUY' ? 1 : -1; pnl = roundTo(d * (price - p.avg) * closeQty, 0); p.realised = roundTo((p.realised || 0) + pnl, 0); p.openQty -= closeQty; }
    closed = { qty: closeQty, pnl, held: p.side === 'BUY' ? 'Buy' : 'Sell', left: p.openQty };
    const rest = plan.qty - closeQty;
    p = null;
    if (rest > 0) {
      p = { id: nextId('p'), sym: plan.sym, side: plan.side, qty: rest, openQty: rest, avg: price, product: plan.product, exch: plan.exch || 'NSE', openedAt: now, realised: 0, sl: null, target: null, plannedRisk: plan.risk ? Math.round((plan.risk * rest) / plan.qty) : null };
      S.positions.unshift(p);
    }
  } else {
    p = { id: nextId('p'), sym: plan.sym, side: plan.side, qty: plan.qty, openQty: plan.qty, avg: price, product: plan.product, exch: plan.exch || 'NSE', openedAt: now, realised: 0, sl: null, target: null, plannedRisk: plan.risk };
    S.positions.unshift(p);
  }
  if (p && plan.sl) p.protecting = true; // SL on its way (~0.8 s): the header says "Placing SL…", not a warning
  const above = roundTo(price - q.ltp, 2);
  log(plan.side === 'BUY' ? 'arrow-up-right' : 'arrow-down-right', `${plan.side === 'BUY' ? 'Bought' : 'Sold'} ${plan.qty} ${plan.sym} at ₹${num(price)}`,
    closed ? `Closed ${closed.qty} of your ${closed.held} · ${sinr(closed.pnl)}${p ? ` · ${p.openQty} ${plan.side === 'BUY' ? 'long' : 'short'} open` : closed.left ? ` · ${closed.left} still open` : ''}`
      : `${plan.priceMode === 'limit' ? 'Limit' : 'Market'} · ${prodName(plan.product)}${plan.priceMode !== 'limit' ? ` · ₹${num(Math.abs(above))} ${above >= 0 ? 'above' : 'below'} LTP` : ''}`, closed ? (closed.pnl >= 0 ? 'up' : 'down') : 'flat', now);
  emit();
  if (!p) {
    // the order only reduced or closed what was open: nothing new to protect
    toast({ id: tid, type: closed.pnl >= 0 ? 'success' : 'info', title: `${sideWord} ${plan.qty} ${plan.sym} filled at ₹${num(price)}`,
      text: `Closed ${closed.qty} of your ${closed.held} · ${sinr(closed.pnl)}.${closed.left ? ` ${closed.left} still open, with their SL and Target.` : ` Nothing is open on ${plan.sym} now.`}`, ms: 8000, actions: [] });
    emit();
    return;
  }

  setTimeout(() => {
    const now2 = S.clock.t + 1;
    p.protecting = false;
    if (S.demo.slFail && plan.sl) {
      S.demo.slFail = false;
      p.sl = { price: plan.sl, type: 'SL-M', status: 'failed' }; p.target = plan.target ? { price: plan.target, status: 'failed' } : null;
      toast({ id: tid, type: 'danger', title: `Bought ${plan.qty} ${plan.sym} · SL and Target not placed`, text: `The SL leg did not reach NSE (connection error). Your ${plan.qty} shares are open with no stop.`, ms: 0, sticky: true,
        actions: [{ label: 'Exit at Market', run: () => exitPosition(p.id) }, { label: `Place SL ${num(plan.sl)}`, primary: true, run: () => placeSL(p.id, plan.sl, plan.target, tid) }] });
      log('alert', `SL and Target not placed · ${plan.sym}`, 'Connection error · the position has no stop', 'down', now2);
      emit();
      return;
    }
    if (plan.sl) p.sl = { price: plan.sl, type: 'SL-M', status: 'live', trailing: plan.trailingSL || null };
    if (plan.target) p.target = { price: plan.target, status: 'live', trailing: plan.trailingTgt || null };
    if (plan.sl || plan.target) {
      log('shield-check', 'Stop Loss and Target placed', `${plan.sym} ${plan.sl ? 'SL-M ' + num(plan.sl) : ''}${plan.target ? ' · Target ' + num(plan.target) : ''}${plan.sl && plan.target ? ' · When one hits, the other cancels' : ''}`, 'flat', now2);
    }
    const risk = slOutcome(p);
    if (S.demo.slip) {
      S.demo.slip = false;
      const over = Math.round(-risk - S.rules.risk);
      const slUp = roundTo(price - S.rules.risk / p.openQty, 1);
      const fixSL = snapTick(Math.ceil((price - S.rules.risk / p.openQty) * 10) / 10);
      toast({ id: tid, type: 'alert', title: `Bought ${plan.qty} at ₹${num(price)}, ₹${num(roundTo(price - plan.entry, 2))} above plan`, text: `Risk is ${inr(-risk)}, ₹${num(over, 0)} over your ${inr(S.rules.risk)}. SL ${num(plan.sl)} and Target ${num(plan.target)} are placed.`, ms: 0,
        actions: [
          { label: 'Keep SL', run: () => { toast({ id: tid, type: 'info', title: `SL stays at ${num(plan.sl)} · risk ${inr(-risk)}`, text: `₹${num(over, 0)} over your usual ${inr(S.rules.risk)}, your call. If All SLs Hit today ${sinr(worstCase().v)}.`, ms: 8000, actions: [] }); } },
          { label: `Keep ${inr(S.rules.risk)} Risk`, primary: true, run: () => { dismiss(tid); modifySL(p.id, fixSL, { slipFix: true }); } }] });
      emit();
      return;
    }
    // final executed toast (04); close to the daily limit it says how close (E5c)
    const wcNow = worstCase();
    const nearLimit = !wcNow.unknown && wcNow.v <= -0.8 * S.rules.dailyLimit;
    const closedNote = closed ? `Closed your ${closed.held} ${closed.qty} (${sinr(closed.pnl)}). ` : '';
    toast({ id: tid, type: 'success', title: `${sideWord} ${plan.qty} ${plan.sym} executed at ₹${num(price)}`,
      text: closedNote + (plan.sl && plan.target ? `SL ₹${num(plan.sl)} and Target ₹${num(plan.target)} are live.${nearLimit ? ` Worst case today: ${sinr(wcNow.v)} of your ${inr(S.rules.dailyLimit)} limit.` : ' If one hits, the other cancels.'}` : plan.sl ? `SL ₹${num(plan.sl)} is live.` : 'No SL on this trade. If All SLs Hit can’t count it.'),
      ms: 8000, actions: [{ label: 'Edit SL & Target', run: () => window.__openEdit?.(p.id) }, { label: 'View Position', run: () => go('positions') }] });
    if (S.ui.storyAuto && plan.sym === 'RELIANCE') startStory();
    emit();
  }, PLACE_MS.fill + PLACE_MS.protect);
}

export function placeSL(posId, sl, target, tid) {
  const p = S.positions.find((x) => x.id === posId);
  if (!p) return;
  p.sl = { price: sl, type: 'SL-M', status: 'live' };
  if (target) p.target = { price: target, status: 'live' };
  log('shield-check', 'Stop Loss and Target placed', `${p.sym} SL-M ${num(sl)}${target ? ' · Target ' + num(target) : ''} · retried`);
  toast({ id: tid, type: 'success', title: `Protected · SL ${num(sl)} is live`, text: `Worst case on this trade ${sinr(slOutcome(p))}. If All SLs Hit today ${sinr(worstCase().v)}.`, ms: 6000 });
  emit();
}

export function cancelOrder(orderId, tid) {
  const o = S.orders.find((x) => x.id === orderId);
  if (!o || o.status !== 'pending') return;
  o.status = 'cancelled';
  log('x', `Order cancelled · ${o.sym}`, `${o.side === 'BUY' ? 'Buy' : 'Sell'} ${o.qty} at ₹${num(o.price)} · nothing was bought`);
  toast({ id: tid || nextId('t'), type: 'info', title: 'Order cancelled', text: `${o.side === 'BUY' ? 'Buy' : 'Sell'} ${o.qty} ${o.sym} at ₹${num(o.price)}. Nothing was bought.`, ms: 8000,
    actions: [{ label: 'Re-place', run: () => { placeOrder(o.plan); } }] });
  emit();
}

// ------------------------------------------------------------------ modify / exits
export function modifySL(posId, price, opts = {}) {
  const p = S.positions.find((x) => x.id === posId);
  if (!p || !p.sl) return;
  const before = { sl: p.sl.price, wc: worstCase().v };
  p.sl.price = price;
  const wc = worstCase().v;
  const atCost = Math.abs(price - p.avg) < 0.001;
  log('pencil', `SL moved${atCost ? ' to cost' : ''} · ${p.sym}`, `SL-M ${num(before.sl)} → ${num(price)} · If All SLs Hit is now ${sinr(wc)}`);
  S.undo = { posId, sl: before.sl };
  const tid = toast({ type: 'info',
    title: opts.slipFix ? `SL moved to ${num(price)} · risk ${inr(-slOutcome(p))}` : atCost ? 'SL moved to cost' : `SL moved to ${num(price)}`,
    text: opts.slipFix ? `Back inside your ${inr(S.rules.risk)}. If All SLs Hit today ${sinr(wc)}.` : opts.toastText || `If all SLs hit, you end today at ${sinr(wc)}. It was ${sinr(before.wc)}.`, ms: 10000,
    actions: [{ label: 'Undo', icon: 'undo', run: () => undoSL(tid) }] });
  S.undo.tid = tid; // Z undoes while this toast is up
  emit();
}
export function undoSL(tid) {
  const u = S.undo; if (!u) return;
  const p = S.positions.find((x) => x.id === u.posId);
  if (!p || !p.sl || p.openQty === 0) return;
  p.sl.price = u.sl; S.undo = null;
  dismiss(tid);
  log('undo', `SL back at ${num(u.sl)} · ${p.sym}`, `Undo · If All SLs Hit is ${sinr(worstCase().v)}`);
  toast({ type: 'info', title: `SL is back at ${num(u.sl)}`, text: `If all SLs hit, you end today at ${sinr(worstCase().v)}.`, ms: 5000 });
  emit();
}
export function modifyTarget(posId, price) {
  const p = S.positions.find((x) => x.id === posId);
  if (!p) return;
  const before = p.target ? p.target.price : null;
  p.target = { ...(p.target || {}), price, status: 'live' };
  log('target', `Target ${before ? 'moved' : 'added'} · ${p.sym}`, `${before ? num(before) + ' → ' : ''}${num(price)}`);
  toast({ type: 'info', title: before ? `Target moved to ${num(price)}` : `Target ${num(price)} added`, text: `If it hits, you lock ${sinr(tgtOutcome(p))} on ${p.sym}. The SL cancels itself.`, ms: 6000 });
  emit();
}

/** × on the chart's TP tag: the target order is cancelled, the SL stays. Undo for 10 s. */
export function cancelTarget(posId) {
  const p = S.positions.find((x) => x.id === posId);
  if (!p || !p.target || p.openQty === 0) return;
  const was = { ...p.target };
  p.target = null;
  log('x', `TP cancelled · ${p.sym}`, `TP ${num(was.price)} removed · the SL stays`);
  const tid = toast({ type: 'info', title: `TP ${num(was.price)} removed`, text: `${p.sym} keeps its SL. Add a target again from the row, the chart or Edit SL & Target.`, ms: 10000,
    actions: [{ label: 'Undo', icon: 'undo', run: () => { if (p.openQty === 0) return; p.target = was; dismiss(tid); log('undo', `TP back at ${num(was.price)} · ${p.sym}`, 'Undo'); emit(); } }] });
  emit();
}
/** × on the chart's SL tag, after the inline confirm: the position is left with no stop, so If All SLs Hit turns Unknown. */
export function cancelSL(posId) {
  const p = S.positions.find((x) => x.id === posId);
  if (!p || !p.sl || p.openQty === 0) return;
  const was = { ...p.sl };
  p.sl = null;
  log('alert', `SL removed · ${p.sym}`, `SL-M ${num(was.price)} cancelled · If All SLs Hit is now Unknown`, 'down');
  const tid = toast({ type: 'alert', title: `SL removed · ${p.sym} has no stop`, text: 'If All SLs Hit can’t count this trade until a stop is back.', ms: 30000,
    actions: [{ label: `Put SL Back at ${num(was.price)}`, primary: true, run: () => { if (p.openQty === 0) return; p.sl = { ...was, status: 'live' }; dismiss(tid); log('shield-check', `SL back at ${num(was.price)} · ${p.sym}`, `If All SLs Hit ${sinr(worstCase().v)}`); emit(); } }] });
  emit();
}
/** Edit SL & Target can switch trailing on or off for an open position. */
export function setTrailing(posId, trailSL, trailTgt) {
  const p = S.positions.find((x) => x.id === posId);
  if (!p) return;
  if (p.sl) { p.sl.trailing = trailSL || null; p.sl.peak = null; }
  if (p.target) p.target.trailing = trailTgt || null;
  const bits = [trailSL && p.sl ? `SL follows the price in ₹${trailSL} steps` : null, trailTgt && p.target ? `TP steps up ₹${trailTgt} when hit` : null].filter(Boolean);
  log('trending-up', `Trailing ${bits.length ? 'on' : 'off'} · ${p.sym}`, bits.length ? bits.join(' · ') : 'SL and TP stay where they are');
  toast({ type: 'info', title: bits.length ? 'Trailing is on' : 'Trailing is off', text: bits.length ? bits.join('. ') + '.' : `${p.sym}'s SL and TP stay where they are.`, ms: 6000 });
  emit();
}

// ------------------------------------------------------------------ GTT
/** Create a GTT from the order window: nothing is bought now and no margin is blocked until it triggers. */
export function createGTT(plan) {
  const id = nextId('g');
  const ltpNow = S.quotes[plan.sym].ltp;
  const g = { ...plan, id, status: 'active', created: S.clock.t, dir: plan.trigger >= ltpNow ? 1 : -1 };
  S.gtts.unshift(g);
  set((s) => { s.ow = null; });
  const side = plan.side === 'BUY' ? 'Buy' : 'Sell';
  const legs = [plan.sl ? `SL ${num(plan.sl)}` : null, plan.target ? `Target ${num(plan.target)}` : null].filter(Boolean).join(' and ');
  log('timer', `GTT created · ${plan.sym}`, `${side} ${plan.qty} when it reaches ₹${num(plan.trigger)}${legs ? ' · ' + legs + ' as one OCO' : ''} · valid 1 year`);
  toast({ type: 'success', title: `GTT created · ${plan.sym}`, text: `${side} ${plan.qty} when the price reaches ₹${num(plan.trigger)}.${legs ? ` ${legs} then go as one OCO.` : ''} Valid till 18 Dec 2027.`, ms: 8000,
    actions: [{ label: 'Cancel GTT', run: () => cancelGTT(id) }] });
  emit();
  return id;
}
export function cancelGTT(id) {
  const g = S.gtts.find((x) => x.id === id);
  if (!g || g.status !== 'active') return;
  g.status = 'cancelled';
  log('x', `GTT cancelled · ${g.sym}`, `${g.side === 'BUY' ? 'Buy' : 'Sell'} ${g.qty} at ₹${num(g.trigger)} · nothing was bought`);
  toast({ type: 'info', title: 'GTT cancelled', text: `${g.side === 'BUY' ? 'Buy' : 'Sell'} ${g.qty} ${g.sym} at ₹${num(g.trigger)}. Nothing was bought.`, ms: 6000 });
  emit();
}
export const activeGTT = (sym) => S.gtts.find((g) => g.sym === sym && g.status === 'active');
function checkGTTs() {
  for (const g of S.gtts) {
    if (g.status !== 'active') continue;
    const q = S.quotes[g.sym];
    const dir = g.dir || (g.side === 'BUY' ? 1 : -1);
    if (dir > 0 ? q.ltp >= g.trigger : q.ltp <= g.trigger) {
      g.status = 'triggered'; g.triggeredAt = S.clock.t;
      log('timer', `GTT triggered · ${g.sym}`, `LTP ₹${num(q.ltp)} reached ₹${num(g.trigger)} · ${g.side === 'BUY' ? 'buying' : 'selling'} ${g.qty} at market`);
      placeOrder({ sym: g.sym, side: g.side, exch: g.exch, product: g.product, qty: g.qty, priceMode: 'market', limit: null, entry: g.trigger, sl: g.sl, target: g.target, risk: g.risk, trailingSL: g.trailingSL, trailingTgt: g.trailingTgt, fromGTT: true });
    }
  }
}

export function closePosition(p, price, how) {
  const dir = p.side === 'BUY' ? 1 : -1;
  const pnl = roundTo(dir * (price - p.avg) * p.openQty, 0);
  p.realised = roundTo((p.realised || 0) + pnl, 0);
  p.exitPrice = price; p.closedAt = S.clock.t; p.exitHow = how;
  p.lastQty = p.openQty; p.openQty = 0;
  if (p.sl) p.sl.status = 'cancelled';
  if (p.target) p.target.status = 'cancelled';
  return pnl;
}
export function exitPosition(posId, opts = {}) {
  const p = S.positions.find((x) => x.id === posId);
  if (!p || p.openQty === 0) return;
  const q = S.quotes[p.sym];
  const price = p.side === 'BUY' ? q.bid : q.ask;
  const qty = p.openQty;
  const hadLegs = (p.sl && p.sl.status === 'live') || (p.target && p.target.status === 'live'); // a failed or missing leg was never at NSE, so there is nothing to cancel
  const verb = p.side === 'BUY' ? 'Sold' : 'Bought back';
  const pnl = closePosition(p, price, 'manual');
  log('check-circle', `Exited ${qty} ${p.sym} · ${sinr(pnl)}`, `${verb} at ₹${num(price)} at market · ${hadLegs ? 'SL and Target cancelled' : 'no SL or Target to cancel'}`, pnl >= 0 ? 'up' : 'down');
  if (!opts.silent) {
    if (hadLegs) toast({ type: pnl >= 0 ? 'success' : 'info', title: `Exited ${qty} ${p.sym} · ${sinr(pnl)}`, text: `${verb} at ₹${num(price)} at market. Its SL and Target orders were cancelled.`, ms: 8000 });
    else toast({ id: (S.toasts.find((t) => t.sticky) || {}).id, type: 'success', sticky: false, actions: [], title: `${verb} ${qty} ${p.sym} at ₹${num(price)} · ${sinr(pnl)}`, text: `Exited at market. No open position, so nothing is at risk on ${p.sym}.`, ms: 8000 });
  }
  S.toasts.filter((t) => t.sticky).forEach((t) => dismiss(t.id));
  emit();
  return pnl;
}
export function exitAll() {
  const open = openPositions();
  const est = Math.round(open.reduce((a, p) => a + posPnl(p) - (p.realised || 0), 0));
  let locked = 0;
  for (const p of open) locked += exitPosition(p.id, { silent: true });
  S.ui.exitAllOpen = false;
  const diff = Math.round(est - locked);
  toast({ type: 'success', title: `Exited ${open.length} position${open.length > 1 ? 's' : ''} · ${sinr(locked)}`,
    text: `Filled at market${diff > 0 ? `, ₹${num(diff, 0)} under the ${sinr(est)} estimate` : ''}. Day P&L ${sinr(dayPnl())}. All their SL and Target orders were cancelled.`, ms: 9000 });
  emit();
}

// ------------------------------------------------------------------ market simulation
// RELIANCE story path after the fill (sim time → price). Matches the Figma moments.
const PATH = [
  [T(10, 41, 24), 1240.40], [T(10, 42, 30), 1241.60], [T(10, 44), 1243.20], [T(10, 46), 1242.10], [T(10, 47, 30), 1241.80], [T(10, 50), 1246.50],
  [T(10, 52), 1248.10], [T(10, 53, 30), 1249.90], [T(10, 55), 1251.20], [T(10, 56, 30), 1252.40], [T(10, 58, 40), 1256.20], [T(11, 0, 30), 1255.10],
  [T(11, 2), 1257.60], [T(11, 4), 1256.90], [T(11, 6, 10), 1259.30], [T(11, 8), 1258.60], [T(11, 10), 1257.90], [T(11, 13), 1260.80], [T(11, 15), 1262.40],
  [T(11, 18), 1263.70], [T(11, 20), 1265.10], [T(11, 23), 1264.20], [T(11, 25), 1263.80], [T(11, 27), 1266.40], [T(11, 29), 1268.90], [T(11, 30, 40), 1270.20],
  [T(11, 31, 47), 1271.10], [T(11, 32, 5), 1270.60], [T(11, 36), 1269.80], [T(11, 42), 1271.40], [T(11, 50), 1272.30], [T(12, 0), 1270.90],
];
function pathPrice(t) {
  if (t <= PATH[0][0]) return PATH[0][1];
  for (let i = 1; i < PATH.length; i++) {
    if (t <= PATH[i][0]) {
      const [t0, p0] = PATH[i - 1], [t1, p1] = PATH[i];
      return p0 + ((p1 - p0) * (t - t0)) / (t1 - t0);
    }
  }
  return PATH[PATH.length - 1][1];
}
// The path is piecewise linear, so its high and low over [t0, t1] sit at the ends or at a vertex inside.
function pathExtremes(t0, t1) {
  const pts = [t0, t1, ...PATH.map((p) => p[0]).filter((x) => x > t0 && x < t1)];
  const v = pts.map(pathPrice);
  return { hi: Math.max(...v), lo: Math.min(...v) };
}
/** First moment in [t0, t1] the path reaches `level` going up (dir > 0) or down (dir < 0). */
function crossTime(t0, t1, level, dir) {
  const pts = [t0, ...PATH.map((p) => p[0]).filter((x) => x > t0 && x < t1), t1];
  const reached = (v) => (dir > 0 ? v >= level - 1e-9 : v <= level + 1e-9);
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], pa = pathPrice(a);
    if (reached(pa)) return Math.round(a);
    if (i + 1 < pts.length) {
      const b = pts[i + 1], pb = pathPrice(b);
      if (reached(pb)) return Math.round(a + ((level - pa) / (pb - pa)) * (b - a));
    }
  }
  return Math.round(t1);
}
// Exact frames a presenter may want to land on
export const STORY_MARKS = { monitor: T(10, 58, 40), adjust: T(11, 6, 10), exit: T(11, 32, 5) };

export function startStory() {
  if (S.ui.story === 'running') return;
  S.ui.story = 'running';
  S.clock.speed = Math.max(S.clock.speed, 30);
}

let last = performance.now();
let acc = 0;
let rng = 7;
const rand = () => { rng = (rng * 16807) % 2147483647; return (rng - 1) / 2147483646; };

export function startSim() {
  setInterval(() => {
    const nowMs = performance.now();
    const dt = Math.min(1000, nowMs - last); last = nowMs;
    tickToasts(dt);
    if (S.frozen) { emit(); return; }
    if (S.clock.running) S.clock.t += (dt / 1000) * S.clock.speed;
    acc += dt;
    if (acc >= 250) { acc = 0; marketTick(); }
    emit();
  }, 50);
}

function setPrice(sym, p) {
  const q = S.quotes[sym];
  const tk = p < 250 ? 0.01 : 0.05;
  p = roundTo(Math.round(p / tk) * tk, 2);
  if (p === q.ltp) return;
  q.flash = p > q.ltp ? 'up' : 'down'; q.flashAt = performance.now();
  q.ltp = p; q.bid = roundTo(p - tk * 2, 2); q.ask = roundTo(p + tk * 2, 2);
  if (sym === 'RELIANCE') { q.bid = roundTo(p - 0.10, 2); q.ask = roundTo(p + 0.10, 2); }
  q.high = Math.max(q.high ?? p, p); q.low = Math.min(q.low ?? p, p);
  q.bse = roundTo(p - 0.05, 2);
}

function marketTick() {
  if (S.market.feed !== 'live' || S.market.status !== 'open') return;
  S.market.lastTick = S.clock.t;
  const t = S.clock.t;
  const tPrev = S.market.prevTick ?? t;
  S.market.prevTick = t;
  if (S.ui.story === 'running') { const ex = pathExtremes(tPrev, t); S.market.span = { t0: tPrev, t1: t, hi: ex.hi, lo: ex.lo }; } else S.market.span = null;
  // RELIANCE
  const rq = S.quotes.RELIANCE;
  if (S.ui.story === 'running') {
    const noise = (rand() - 0.5) * 0.6;
    setPrice('RELIANCE', pathPrice(t) + (Math.abs(pathPrice(t) - 1271.10) < 0.4 ? 0 : noise));
  } else if (rand() < 0.18) {
    // quiet tape at the breakout: 1,240.40 ↔ 1,240.45, book 1,240.30 / 1,240.50
    const p = rq.ltp === 1240.40 ? 1240.45 : 1240.40;
    rq.flash = p > rq.ltp ? 'up' : 'down'; rq.flashAt = performance.now(); rq.ltp = p; rq.bid = 1240.30; rq.ask = 1240.50;
  }
  updateCandle('RELIANCE');
  // others: small bounded random walk
  for (const [sym, q] of Object.entries(S.quotes)) {
    if (sym === 'RELIANCE') continue;
    if (rand() > 0.07) continue;
    const step = (q.ltp < 250 ? 0.05 : q.ltp < 1000 ? 0.05 : 0.10) * (rand() < 0.5 ? -1 : 1) * (1 + Math.floor(rand() * 2));
    let p = q.ltp + step;
    const band = q.base * 0.0012;
    if (Math.abs(p - q.base) > band) p = q.ltp - step;
    setPrice(sym, p);
  }
  checkGTTs();
  checkTriggers();
  checkPending();
  if (t >= T(15, 15) && !S.ui.squaredOff) autoSquareOff();
  if (S.ui.story === 'running' && t > T(12, 0)) S.clock.speed = 1;
}

function updateCandle(sym) {
  const cs = S.candles[sym]; if (!cs) return;
  const q = S.quotes[sym];
  const t = S.clock.t;
  let c = cs[cs.length - 1];
  const start = Math.floor(t / 300) * 300;
  if (c.day === 18 && start > c.t) {
    const ema = c.ema + (2 / 21) * (q.ltp - c.ema);
    cs.push({ t: start, day: 18, o: c.c, h: Math.max(c.c, q.ltp), l: Math.min(c.c, q.ltp), c: q.ltp, v: 60000 + Math.round(rand() * 90000), ema, vwap: c.vwap + (q.ltp - c.vwap) * 0.04 });
    c = cs[cs.length - 1];
  }
  c.c = q.ltp; c.h = Math.max(c.h, q.ltp); c.l = Math.min(c.l, q.ltp);
  q.vwap = c.vwap ?? q.vwap;
}

function checkTriggers() {
  for (const p of openPositions()) {
    const q = S.quotes[p.sym];
    const long = p.side === 'BUY';
    const dir = long ? 1 : -1;
    // Between two ticks the story price can touch a level and come back (the 11:31:47 target is a 3-second peak).
    // Use the path's high and low since the last tick, and stamp the fill at the moment it touched.
    const span = p.sym === 'RELIANCE' && S.ui.story === 'running' ? S.market.span : null;
    // Profit side follows the story path itself (the shown price is rounded to ₹0.05 and would touch 1,271.10 a moment early);
    // the stop side also reacts to the shown price, so a dip on screen is never ignored.
    const hi = span ? (long ? span.hi : Math.max(q.ltp, span.hi)) : q.ltp;
    const lo = span ? (long ? Math.min(q.ltp, span.lo) : span.lo) : q.ltp;
    // Trailing SL: every ₹jump the price moves past its best level since the fill, the SL follows by the same ₹jump. It never moves back.
    if (p.sl && p.sl.status === 'live' && p.sl.trailing) {
      const j = p.sl.trailing;
      if (p.sl.peak == null) p.sl.peak = p.avg;
      const gain = dir * ((long ? hi : lo) - p.sl.peak);
      if (gain >= j - 1e-9) {
        const steps = Math.floor(gain / j + 1e-9);
        const before = p.sl.price;
        p.sl.peak = roundTo(p.sl.peak + dir * steps * j, 2);
        p.sl.price = roundTo(p.sl.price + dir * steps * j, 2);
        const crossedCost = dir * (before - p.avg) < 0 && dir * (p.sl.price - p.avg) >= 0;
        if (!p.sl.trailLogged || crossedCost) {
          p.sl.trailLogged = true;
          log('trending-up', `Trailing SL · ${p.sym}`, `SL-M ${num(before)} → ${num(p.sl.price)}${crossedCost ? ' · now past cost' : ''} · If All SLs Hit ${sinr(worstCase().v)}`, crossedCost ? 'up' : 'flat');
          if (crossedCost) toast({ type: 'info', title: `Trailing SL passed cost · ${p.sym}`, text: `SL is ${num(p.sl.price)}. If all SLs hit, you end today at ${sinr(worstCase().v)}.`, ms: 6000 });
        }
      }
    }
    if (p.target && p.target.status === 'live' && (long ? hi >= p.target.price : lo <= p.target.price)) {
      // Trailing TP: instead of selling at the target, step the target up by ₹jump and move the SL to the old target, so the profit is kept and the trend can run.
      if (p.target.trailing) {
        const j = p.target.trailing;
        const old = p.target.price;
        p.target.price = roundTo(old + dir * j, 2);
        if (p.sl && p.sl.status === 'live' && dir * (old - p.sl.price) > 0) { p.sl.price = old; if (p.sl.peak != null) p.sl.peak = Math.max(dir * p.sl.peak, dir * q.ltp) * dir; }
        log('target', `TP stepped up · ${p.sym}`, `TP ${num(old)} → ${num(p.target.price)} · SL moved to ${num(old)}, the old TP · If All SLs Hit ${sinr(worstCase().v)}`, 'up');
        toast({ type: 'info', title: `TP stepped up to ${num(p.target.price)}`, text: `The SL moved to ${num(old)}, the old TP. If all SLs hit, you end today at ${sinr(worstCase().v)}.`, ms: 6000 });
        continue;
      }
      const tHit = span ? crossTime(span.t0, span.t1, p.target.price, dir) : S.clock.t;
      const pnl = closePosition(p, p.target.price, 'target');
      p.closedAt = tHit;
      log('check-circle', `Target hit · ${p.sym} ${sinr(pnl)}`, `${long ? 'Sold' : 'Bought back'} ${p.lastQty} at ₹${num(p.target.price)} · SL order cancelled`, 'up', tHit);
      toast({ type: 'success', title: `Target hit · ${sinr(pnl)}`, text: `${long ? 'Sold' : 'Bought back'} ${p.lastQty} ${p.sym} at ₹${num(p.target.price)}. The SL order was cancelled.`, ms: 10000 });
      if (p.sym === 'RELIANCE' && S.ui.story === 'running') { S.clock.speed = 1; }
      continue;
    }
    if (p.sl && p.sl.status === 'live' && (long ? lo <= p.sl.price : hi >= p.sl.price)) {
      const fill = p.sl.price;
      const tHit = span ? crossTime(span.t0, span.t1, fill, -dir) : S.clock.t;
      const pnl = closePosition(p, fill, 'sl');
      p.closedAt = tHit;
      const atCost = Math.abs(fill - p.avg) < 0.001;
      log('info', `SL hit · ${p.sym} ${sinr(pnl)}`, `${long ? 'Sold' : 'Bought back'} ${p.lastQty} at ₹${num(fill)} · Target order cancelled`, pnl >= 0 ? 'flat' : 'down', tHit);
      toast({ type: 'info', title: atCost ? `SL hit at cost · ${sinr(pnl)}` : `SL hit · ${sinr(pnl)}`, text: `${long ? 'Sold' : 'Bought back'} ${p.lastQty} ${p.sym} at ₹${num(fill)}. The Target order was cancelled.${atCost ? ' You kept the day intact.' : ` That is the ${inr(-pnl)} you planned to risk.`}`, ms: 10000 });
    }
  }
}

function checkPending() {
  for (const o of S.orders) {
    if (o.status !== 'pending' || o.waiting) continue; // a market order waiting on NSE fills on its own timer, not at a price
    if (o.amo) {
      if (S.market.status === 'closed') continue; // waits for the open
      o.amo = false; o.status = 'executed';
      log('clock', `AMO sent at the open · ${o.sym}`, `${o.side === 'BUY' ? 'Buy' : 'Sell'} ${o.qty} at market`);
      finishFill({ ...o.plan, priceMode: 'market', limit: null }, nextId('t'));
      continue;
    }
    const q = S.quotes[o.sym];
    if (o.side === 'BUY' ? q.ask <= o.price : q.bid >= o.price) {
      o.status = 'executed';
      const plan = { ...o.plan, priceMode: 'limit', limit: o.price };
      finishFill(plan, nextId('t'));
    }
  }
}

// 15:15 — anything still open in Intraday is squared off at market (the 15:05 banner warned about it)
function autoSquareOff() {
  S.ui.squaredOff = true;
  const open = openPositions().filter((p) => p.product === 'MIS');
  if (!open.length) return;
  let total = 0;
  for (const p of open) { const q = S.quotes[p.sym]; const price = p.side === 'BUY' ? q.bid : q.ask; total += closePosition(p, price, 'squareoff'); p.exitNote = `Squared off at ${num(price)} · 15:15`; }
  log('clock', `Auto square-off · ${open.map((p) => p.sym).join(', ')}`, `${open.length} Intraday position${open.length > 1 ? 's' : ''} exited at market · ${sinr(total)}`, total >= 0 ? 'up' : 'down');
  toast({ type: 'info', icon: 'timer', title: `Squared off at 15:15 · ${sinr(total)}`, text: `${open.map((p) => `${p.lastQty} ${p.sym}`).join(', ')} exited at market. Their SL and Target orders were cancelled.`, ms: 10000 });
}

// feed + market switches (demo panel)
export function setFeed(state) {
  set((s) => {
    s.market.feed = state;
    if (state === 'paused') s.market.pausedAt = s.clock.t;
  });
  if (state === 'paused') toast({ id: 'feed', type: 'alert', title: 'Live prices paused 12 s ago', text: `Showing prices from ${hms(S.market.pausedAt)}. Reconnecting; orders still go through.`, ms: 0, actions: [{ label: 'Retry Now', run: () => setFeed('live') }] });
  else { dismiss('feed'); toast({ type: 'success', title: 'Live again', text: '214 updates synced. Prices, P&L and If All SLs Hit are current.', ms: 4000 }); }
}
