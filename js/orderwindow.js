// The order window (03 Plan) and its edit mode (05b). Every number is computed live:
// qty = ⌊risk ÷ |entry − SL|⌋ where entry is the price the order will actually fill at
// (ask for a market buy, bid for a market sell, the limit price for a limit).
import { useEffect, useRef, useState } from 'preact/hooks';
import { S, set, emit } from './store.js';
import { html, Icon, Kbd, tipOn, tipOff } from './ui.js';
import { num, inr, sinr, snum, spct, roundTo, snapTick, cx, hms } from './format.js';
import { INSTRUMENTS, T } from './data.js';
import { placeOrder, worstCase, fundsAvailable, position, posPnl, limitHit, modifySL, modifyTarget, slOutcome, toast, go, dayPnl, log, createGTT, setTrailing, exitPosition } from './engine.js';

const DEFAULT_POS = { stock: { x: 340, y: 141 }, positions: { x: 24, y: 141 }, home: { x: 340, y: 141 } };
const posKey = (page) => `ow-pos-${page}`;
function loadPos(page) {
  try { const v = JSON.parse(localStorage.getItem(posKey(page)) || 'null'); if (v && typeof v.x === 'number') return v; } catch (e) {}
  return null;
}
const savePos = (page, p) => { try { localStorage.setItem(posKey(page), JSON.stringify(p)); } catch (e) {} };

const RISKS = { '₹1k': 1000, '₹2k': 2000, '₹3k': 3000 };
const tick = (p) => (p < 250 ? 0.01 : 0.05);
const snap10 = (p) => roundTo(Math.round(p * 10) / 10, 2); // RELIANCE quick picks land on ₹0.10 steps
const buffer = (p) => (p >= 1000 ? 0.40 : p >= 250 ? 0.15 : 0.05);

// ------------------------------------------------------------------ open / close
export function openOrderWindow(sym, side = 'BUY', opts = {}) {
  if (!S.quotes[sym]) sym = 'RELIANCE';
  const page = S.route.page;
  const saved = loadPos(page);
  const def = DEFAULT_POS[page] || DEFAULT_POS.stock;
  const pos = saved || def;
  set((s) => {
    s.ui.menu = null; s.ui.tip = null; s.ui.search.open = false;
    s.ow = {
      mode: 'new', sym, side, exch: 'NSE', product: opts.product || 'MIS', orderType: 'Regular',
      qtyMode: 'shares', qty: null, amountText: '', riskPick: RISKS['₹2k'] === s.rules.risk ? '₹2k' : 'Custom', customRisk: s.rules.risk,
      priceMode: 'market', limit: null, trigger: null, triggerPick: null,
      slPick: null, sl: null, slOn: true, tgtPick: '1:2', tgt: null, tgtOn: true, trailSL: opts.trailSL || null, trailTgt: opts.trailTgt || null,
      focus: 'qty', depthOpen: !!opts.depthOpen, moreOpen: false, more: { validity: 'Day', amo: false, iceberg: false, entry: false, disclosed: false },
      pos: { ...pos }, movedNotice: !!saved && (saved.x !== def.x || saved.y !== def.y), placing: false, rejected: null, page,
    };
    if (opts.orderType === 'GTT') { s.ow.orderType = 'GTT'; if (s.ow.product === 'MIS') s.ow.product = 'CNC'; s.ow.triggerPick = side === 'BUY' ? '+0.5%' : '−0.5%'; }
    // default SL from Arjun's rule (GTT: −1%, because VWAP resets every day and a GTT can wait for days)
    const r = resolve(s.ow);
    s.ow.slPick = r.defaultSlPick; s.ow.sl = r.defaultSl;
    if (s.ow.orderType === 'GTT') s.ow.trigger = r.entry;
    if (S.market.feed === 'paused') { s.ow.priceMode = 'limit'; s.ow.limit = side === 'BUY' ? S.quotes[sym].ask : S.quotes[sym].bid; }
  });
}

export function openEditWindow(posId, focus) {
  const p = S.positions.find((x) => x.id === posId);
  if (!p) return;
  const page = S.route.page;
  const saved = loadPos(page);
  const def = DEFAULT_POS[page] || DEFAULT_POS.positions;
  set((s) => {
    s.ui.menu = null; s.ui.tip = null;
    s.ow = {
      mode: 'edit', posId, sym: p.sym, side: p.side, exch: p.exch || 'NSE', product: p.product,
      sl: p.sl ? p.sl.price : null, slOn: true, slPick: 'Custom', origSl: p.sl ? p.sl.price : null,
      tgt: p.target ? p.target.price : null, tgtOn: true, tgtPick: 'Custom', origTgt: p.target ? p.target.price : null,
      trailSL: p.sl?.trailing || null, trailTgt: p.target?.trailing || null, origTrailSL: p.sl?.trailing || null, origTrailTgt: p.target?.trailing || null,
      focus: focus === 'target' ? 'tgt' : 'sl', depthOpen: false, moreOpen: false,
      pos: { ...(saved || def) }, movedNotice: false, placing: false, page,
    };
    if (!p.sl) { const q = s.quotes[p.sym]; s.ow.sl = p.side === 'BUY' ? snap10((q.vwap ?? q.ltp * 0.99) - buffer(q.ltp)) : snap10((q.vwap ?? q.ltp * 1.01) + buffer(q.ltp)); s.ow.slPick = 'VWAP'; }
    if (!p.target) { s.ow.tgt = null; }
    // open with the pick that matches today's SL selected (1,225.20 = VWAP − 0.40 → "VWAP"), like Figma 04e
    if (p.sl) { const rr = resolve(s.ow); const m = rr.picks.find(([n, v]) => n !== 'Custom' && v != null && Math.abs(v - s.ow.sl) < 0.001); if (m) s.ow.slPick = m[0]; }
  });
}
window.__openModify = (orderId) => {
  const o = S.orders.find((x) => x.id === orderId);
  if (!o) return;
  openOrderWindow(o.sym, o.side);
  set((s) => { Object.assign(s.ow, { priceMode: 'limit', limit: o.price, qty: o.qty, riskPick: null, modifyOrderId: orderId }); });
};

// ------------------------------------------------------------------ the maths
export function resolve(ow) {
  const q = S.quotes[ow.sym];
  const buy = ow.side === 'BUY';
  const closed = S.market.status === 'closed';
  const paused = S.market.feed === 'paused';
  const edit = ow.mode === 'edit';
  const posn = edit ? S.positions.find((x) => x.id === ow.posId) : null;
  const gtt = !edit && ow.orderType === 'GTT'; // GTT: buys or sells at market when the price reaches the trigger; the trigger is the entry estimate
  const market = ow.priceMode === 'market';
  let entry = edit ? posn.avg : gtt ? (ow.trigger ?? snap10(buy ? q.ltp * 1.005 : q.ltp * 0.995)) : market ? (buy ? q.ask : q.bid) : (ow.limit ?? (buy ? q.ask : q.bid));
  if (closed && market && !gtt) entry = buy ? q.ask : q.bid; // AMO: estimate at the last ask / bid
  const ref = edit ? q.ltp : entry;

  // stop-loss quick picks
  const vwap = q.vwap ?? ref;
  const b = buffer(ref);
  let picks;
  if (edit) {
    picks = buy
      ? [['At Cost', posn.avg], ['VWAP', vwap < q.ltp ? snap10(vwap - b) : null], ['−1%', snap10(q.ltp * 0.99)], ['Custom', null]]
      : [['At Cost', posn.avg], ['VWAP', vwap > q.ltp ? snap10(vwap + b) : null], ['+1%', snap10(q.ltp * 1.01)], ['Custom', null]];
  } else if (buy) {
    picks = [['VWAP', !gtt && vwap < entry ? snap10(vwap - b) : null], ['Prev High', q.pdh && q.pdh < entry ? snap10(q.pdh - b) : null], ['−1%', snap10(entry * 0.99)], ['Custom', null]];
  } else {
    picks = [['VWAP', !gtt && vwap > entry ? snap10(vwap + b) : null], ['Day High', q.high > entry + b ? snap10(q.high + b) : null], ['+1%', snap10(entry * 1.01)], ['Custom', null]];
  }
  const rule = gtt ? (buy ? '−1%' : '+1%') : S.rules.slRule === '−1%' ? (buy ? '−1%' : '+1%') : S.rules.slRule === 'Prev High' && buy ? 'Prev High' : 'VWAP';
  let defaultSlPick = rule; let defaultSl = (picks.find((p) => p[0] === rule) || [])[1];
  if (defaultSl == null) { defaultSlPick = buy ? '−1%' : '+1%'; defaultSl = (picks.find((p) => p[0] === defaultSlPick) || [])[1]; }

  const sl = ow.slOn ? ow.sl : null;
  const refPx = gtt ? entry : q.ltp; // a GTT's stop sits on the far side of the trigger, not of today's price
  const wrongSide = sl != null && (buy ? sl >= refPx : sl <= refPx);
  const priceErr = !market && ow.limit != null && (ow.limit > q.uc ? 'Upper circuit ' + num(q.uc) : ow.limit < q.lc ? 'Lower circuit ' + num(q.lc) : null);
  const noSL = !edit && sl == null;
  const hold = (wrongSide || priceErr || noSL) && ow.lastValid ? ow.lastValid : null; // keep showing the last good plan while a field is wrong or empty
  if (hold && priceErr) entry = hold.entry;
  const perShare = sl != null ? Math.abs(entry - (wrongSide && hold ? hold.sl : sl)) : null;
  const riskBudget = ow.riskPick === 'Custom' ? (ow.customRisk || S.rules.risk) : RISKS[ow.riskPick] ?? null;

  // quantity
  let qty;
  if (edit) qty = posn.openQty;
  else if (ow.qtyMode === 'amount' && ow.amountText) qty = Math.floor((+ow.amountText.replace(/[^0-9]/g, '') || 0) / entry);
  else if (hold) qty = hold.qty;
  else if (ow.qty != null) qty = ow.qty;
  else if (riskBudget && perShare && !wrongSide) qty = Math.max(1, Math.floor(riskBudget / perShare + 1e-9));
  else qty = ow.qty ?? 0;
  if (!(qty >= 0)) qty = 0;

  // target from R:R
  let tgt = ow.tgtOn ? ow.tgt : null;
  const rr = { '1:1.5': 1.5, '1:2': 2, '1:3': 3 }[ow.tgtPick];
  const planPer = edit ? (posn.plannedRisk ? posn.plannedRisk / posn.qty : (ow.origSl != null ? Math.abs(posn.avg - ow.origSl) : null)) : null;
  const rrTarget = (k) => (planPer ? snap10(buy ? posn.avg + k * planPer : posn.avg - k * planPer) : null);
  if (!edit && ow.tgtOn && rr && perShare && !wrongSide && !hold) tgt = snap10(buy ? entry + rr * perShare : entry - rr * perShare);
  if (hold && ow.tgtOn && ow.tgtPick !== 'Custom') tgt = hold.tgt;

  const slOut = sl != null && (!wrongSide || hold) ? -roundTo(qty * perShare, 0) : null;
  const tgtOut = tgt != null ? roundTo(qty * Math.abs(tgt - entry), 0) : null;
  const slPct = sl != null ? (Math.abs(entry - sl) / entry) * 100 : null;
  const tgtPct = tgt != null ? (Math.abs(tgt - entry) / entry) * 100 : null;

  // money
  const lev = ow.product === 'MIS' ? (q.mis || 5) : ow.product === 'MTF' ? (q.mtf || 1) : 1;
  const value = qty * entry;
  const margin = roundTo(value / lev, 0);
  const available = S.demo.margin === 'short' ? 18400 : fundsAvailable();
  const short = gtt ? 0 : Math.max(0, Math.ceil(margin - available)); // a GTT blocks no money until it triggers

  // day line
  const wcNow = worstCase();
  let preview;
  if (edit) {
    const before = slOutcome(posn) ?? 0;
    const after = sl != null ? (buy ? 1 : -1) * (sl - posn.avg) * posn.openQty : 0;
    preview = { v: roundTo(wcNow.v - before + after, 0), was: wcNow.v };
  } else preview = { v: roundTo(wcNow.v + (slOut ?? 0), 0) };
  // an order on the opposite side of what you hold closes that first (net position); only the rest is new risk
  const heldOpp = !edit ? position(ow.sym) : null;
  let reducing = null;
  if (heldOpp && heldOpp.side !== ow.side && qty > 0) {
    const closeQty = Math.min(heldOpp.openQty, qty), rest = qty - closeQty;
    const dH = heldOpp.side === 'BUY' ? 1 : -1;
    const heldOut = slOutcome(heldOpp) ?? 0;
    preview.v = roundTo(wcNow.v - heldOut + heldOut * ((heldOpp.openQty - closeQty) / heldOpp.openQty) + dH * (entry - heldOpp.avg) * closeQty + (rest > 0 && perShare ? -rest * perShare : 0), 0);
    reducing = { closeQty, rest, held: heldOpp };
  }
  const limitPct = Math.max(0, Math.round((-preview.v / S.rules.dailyLimit) * 100));
  const overLimit = !edit && sl != null && preview.v < -S.rules.dailyLimit;
  const room = S.rules.dailyLimit + wcNow.v; // ₹ still allowed to lose today
  const maxQty = perShare ? Math.max(0, Math.floor(room / perShare)) : 0;

  // existing position (adding)
  const held = !edit ? position(ow.sym) : null;
  const heldPnl = held ? posPnl(held) : 0;
  const addingToLoser = held && held.side === ow.side && heldPnl < 0;
  let combined = null;
  if (held && held.side === ow.side) {
    const nq = held.openQty + qty; const navg = roundTo((held.avg * held.openQty + entry * qty) / nq, 2);
    combined = { qty: nq, avg: navg, slOut: sl != null ? -roundTo(nq * Math.abs(navg - sl), 0) : null, tgtOut: tgt != null ? roundTo(nq * Math.abs(tgt - navg), 0) : null };
    if (combined.slOut != null) { preview.v = roundTo(wcNow.v - (slOutcome(held) ?? 0) + combined.slOut, 0); }
  }
  const usualRisk = S.rules.risk;
  const riskNow = slOut != null ? -slOut : 0;
  const riskHigh = !edit && riskNow > usualRisk * 1.5;


  // notice (one at a time, most important first)
  let notice = null;
  if (ow.rejected) notice = { tone: 'red', text: ow.rejected, action: 'Retry', run: 'retry' };
  else if (!edit && limitHit()) notice = { tone: 'red', text: `Loss limit reached. New orders are paused till Monday. Exits and SL edits still work.`, lock: true };
  else if (overLimit) notice = { tone: 'red', text: `If All SLs Hit would reach ${sinr(preview.v)}, past your ${inr(S.rules.dailyLimit)} limit.`, action: `Use ${maxQty} Qty`, run: 'maxqty' };
  else if (!edit && short > 0) notice = { tone: 'amber', text: `Margin short by ${inr(short)} for this order.` };
  else if (addingToLoser) notice = { tone: 'amber', text: `You hold ${held.openQty} at ${num(held.avg)} (${sinr(heldPnl)}). This makes ${combined.qty} at avg ${num(combined.avg)}; the SL covers all ${combined.qty}.`, action: 'View Position', run: 'viewpos' };
  else if (reducing) notice = { tone: 'amber', text: `You hold ${reducing.held.side === 'BUY' ? 'Buy' : 'Sell'} ${reducing.held.openQty} at ${num(reducing.held.avg)}. This ${buy ? 'buy' : 'sell'} closes ${reducing.closeQty} of them first${reducing.rest > 0 ? `, then opens ${reducing.rest} ${buy ? 'long' : 'short'}` : ''}.`, action: 'Exit Instead', run: 'exitheld' };
  else if (!edit && S.demo.losses3) notice = { tone: 'amber', text: `3 losses in a row today (−₹5,420). Risk stays at your usual ${inr(usualRisk)}.`, action: 'Pause 15 min', run: 'pause' };
  else if (riskHigh) notice = { tone: 'amber', text: `Risk ${inr(riskNow)} is ${(riskNow / usualRisk).toFixed(1)}× your usual ${inr(usualRisk)}.` };
  else if (gtt) notice = { tone: 'blue', icon: 'info', text: `GTT · valid for 1 year. When ${ow.sym} reaches ${num(entry)}, ${buy ? 'buy' : 'sell'} ${qty} at market. SL and Target then go as one OCO.` };
  else if (!edit && (ow.trailSL || ow.trailTgt)) notice = { tone: 'blue', icon: 'info', text: ['Trailing on', ow.trailSL ? `SL follows the price in ₹${ow.trailSL} steps` : null, ow.trailTgt ? `at the TP, TP moves up ₹${ow.trailTgt} and SL to the old TP` : null].filter(Boolean).join(' · ') };
  else if (!edit && closed) notice = { tone: 'amber', text: 'Market closed. This goes as an AMO at 9:15 AM on Monday.' };
  else if (!edit && paused) notice = { tone: 'amber', text: 'Live prices paused 12 s ago · reconnecting. Market orders are off till then.' };
  else if (!edit && ow.product === 'CNC') notice = { tone: 'blue', text: 'On Delivery, SL and Target go as one GTT (OCO), valid for a year.' };
  else if (!edit && ow.movedNotice) notice = { tone: 'blue', text: 'Opened where you left it last time.', action: 'Reset', run: 'resetpos' };
  else if (edit) notice = { tone: 'blue', icon: 'info', text: `You hold ${posn.openQty} at ${num(posn.avg)} (${sinr(posPnl(posn))}). Only the exits change.` };

  // CTA
  const verb = buy ? 'Buy' : 'Sell';
  let cta = { label: '', tone: buy ? 'buy' : 'sell', disabled: false };
  if (edit) {
    const slCh = sl != null && sl !== ow.origSl; const tgCh = tgt != null && tgt !== ow.origTgt;
    const trCh = (ow.trailSL || null) !== (ow.origTrailSL || null) || (ow.trailTgt || null) !== (ow.origTrailTgt || null);
    cta = { tone: 'primary', label: slCh && tgCh ? 'Update SL & Target' : slCh ? `Update SL to ${num(sl)}` : tgCh ? (ow.origTgt ? `Update Target to ${num(tgt)}` : `Add Target ${num(tgt)}`) : trCh ? 'Update Trailing' : 'No Changes', disabled: !(slCh || tgCh || trCh) || wrongSide };
  } else if (notice && notice.lock) cta = { ...cta, label: 'New Orders Paused', disabled: true };
  else if (wrongSide) cta = { ...cta, label: 'Fix Stop Loss', disabled: true };
  else if (!qty) cta = { ...cta, label: 'Enter Qty', disabled: true };
  else if (priceErr) cta = { ...cta, label: ow.limit > q.uc ? 'Price Above Upper Circuit' : 'Price Below Lower Circuit', disabled: true };
  else if (overLimit) cta = { ...cta, label: 'Over Daily Loss Limit', disabled: true };
  else if (gtt) cta = { ...cta, label: `Create GTT · ${verb} ${qty} at ${num(entry)}` };
  else if (short > 0) cta = { tone: 'primary', label: `Add ${inr(short)} and ${verb}`, addFunds: short };
  else if (addingToLoser) cta = { ...cta, label: `Add ${qty} to a Losing Position` };
  else if (closed) cta = { ...cta, label: `Place AMO · ${verb} ${qty}` };
  else if (ow.product === 'CNC') cta = { ...cta, label: `${verb} ${qty} for Delivery` };
  else if (sl == null) cta = { ...cta, label: `${verb} ${qty} without SL` };
  else if (paused) cta = { ...cta, label: `${verb} ${qty} at ${num(entry)} (Limit)` };
  else cta = { ...cta, label: market ? `${verb} ${qty} at Market` : `${verb} ${qty} at ${num(entry)}` };
  if (ow.placing) cta = { ...cta, label: 'Placing order…', placing: true };

  return { q, buy, edit, posn, entry, market, gtt, refPx, picks, defaultSlPick, defaultSl, sl, perShare, wrongSide, qty, tgt, rr, slOut, tgtOut, slPct, tgtPct,
    margin, value, available, short, preview, limitPct, overLimit, maxQty, notice, cta, priceErr, combined, closed, paused, lev, rrTarget };
}

// ------------------------------------------------------------------ actions
function upd(fn) {
  set((s) => {
    if (!s.ow) return;
    if (s.ow.mode === 'new') { const r = resolve(s.ow); if (!r.wrongSide && !r.priceErr && r.qty) s.ow.lastValid = { qty: r.qty, tgt: r.tgt, entry: r.entry, sl: r.sl }; }
    fn(s.ow, s);
  });
}

function submit() {
  const ow = S.ow; if (!ow || ow.placing) return;
  const r = resolve(ow);
  if (r.cta.disabled) return;
  if (r.edit) {
    const p = r.posn;
    const slCh = r.sl != null && r.sl !== ow.origSl; const tgCh = r.tgt != null && r.tgt !== ow.origTgt;
    const trCh = (ow.trailSL || null) !== (ow.origTrailSL || null) || (ow.trailTgt || null) !== (ow.origTrailTgt || null);
    const tr = { sl: ow.trailSL, tgt: ow.trailTgt };
    set((s) => { s.ow = null; });
    if (slCh) {
      if (!p.sl) { p.sl = { price: r.sl, type: 'SL-M', status: 'live' }; log('shield-check', `SL placed · ${p.sym}`, `SL-M ${num(r.sl)}`); toast({ type: 'success', title: `SL ${num(r.sl)} is live`, text: `If all SLs hit, you end today at ${sinr(worstCase().v)}.`, ms: 6000 }); emit(); }
      else modifySL(p.id, r.sl);
    }
    if (tgCh) modifyTarget(p.id, r.tgt);
    if (trCh) setTrailing(p.id, tr.sl, tr.tgt);
    return;
  }
  if (r.gtt) {
    createGTT({ sym: ow.sym, side: ow.side, exch: ow.exch, product: ow.product, qty: r.qty, trigger: r.entry, entry: r.entry, sl: r.sl, target: r.tgt, risk: -(r.slOut ?? 0), trailingSL: ow.trailSL, trailingTgt: ow.trailTgt });
    return;
  }
  if (r.cta.addFunds) {
    set((s) => { s.funds.added += r.cta.addFunds; s.demo.margin = 'ok'; });
    toast({ type: 'success', title: `${inr(r.cta.addFunds)} added via UPI`, text: 'Margin topped up. Sending the order now.', ms: 3000 });
  }
  const plan = { sym: ow.sym, side: ow.side, exch: ow.exch, product: ow.product === 'MTF' ? 'MTF' : ow.product, qty: r.qty, priceMode: r.closed ? 'market' : ow.priceMode, limit: ow.priceMode === 'limit' ? r.entry : null,
    entry: r.entry, sl: r.sl, target: r.tgt, risk: -(r.slOut ?? 0), trailingSL: ow.trailSL, trailingTgt: ow.trailTgt };
  if (ow.modifyOrderId) {
    const o = S.orders.find((x) => x.id === ow.modifyOrderId);
    if (o && o.status === 'pending') {
      const was = o.price; o.price = plan.limit; o.qty = plan.qty; o.plan = plan;
      set((s) => { s.ow = null; });
      log('pencil', `Order modified · ${o.sym}`, `Limit ₹${num(was)} → ₹${num(o.price)}`);
      toast({ type: 'info', title: `Limit moved to ₹${num(o.price)}`, text: `${o.side === 'BUY' ? 'Buy' : 'Sell'} ${o.qty} ${o.sym}, was ₹${num(was)}. SL and Target unchanged.`, ms: 10000, actions: [{ label: 'Undo', icon: 'undo', run: () => { o.price = was; toast({ type: 'info', title: `Limit back at ₹${num(was)}`, ms: 4000 }); emit(); } }] });
      return;
    }
  }
  upd((o) => { o.placing = true; o.rejected = null; });
  setTimeout(() => placeOrder(plan), 300);
}

function runNotice(kind) {
  const r = resolve(S.ow);
  if (kind === 'maxqty') upd((o) => { o.qty = r.maxQty; o.riskPick = null; });
  if (kind === 'viewpos') { set((s) => { s.ow = null; }); go('positions'); }
  if (kind === 'exitheld') { const h = position(S.ow.sym); set((s) => { s.ow = null; }); if (h) exitPosition(h.id); }
  if (kind === 'pause') { set((s) => { s.ow = null; s.demo.losses3 = false; }); toast({ type: 'info', title: 'Paused for 15 minutes', text: 'New orders are off till 10:56. Exits and SL edits still work.', ms: 6000 }); }
  if (kind === 'resetpos') { const d = DEFAULT_POS[S.ow.page] || DEFAULT_POS.stock; try { localStorage.removeItem(posKey(S.ow.page)); } catch (e) {} upd((o) => { o.pos = { ...d }; o.movedNotice = false; }); }
  if (kind === 'retry') { upd((o) => { o.rejected = null; }); S.demo.reject = false; submit(); }
}

// ------------------------------------------------------------------ inputs
function NumInput({ value, placeholder, onCommit, onStep, state, prefix, focusKey, suffix, readOnly }) {
  const ref = useRef();
  // While the field has focus, show exactly what the trader typed (no re-formatting under the caret);
  // the model still updates live so qty, ₹ outcomes and the chart follow each keystroke.
  const [draft, setDraftState] = useState(null);
  const dref = useRef(null);
  const setDraft = (v) => { dref.current = v; setDraftState(v); };
  const focused = S.ow && S.ow.focus === focusKey;
  useEffect(() => { if (focused && ref.current && document.activeElement !== ref.current) { ref.current.__prog = true; ref.current.focus({ preventScroll: true }); } }, [focused]);
  const text = draft != null ? draft : value == null ? '' : value;
  const commit = (v) => { onCommit && onCommit(v, true); setDraft(null); };
  return html`
    <label class=${cx('oin', state, focused && 'focus', readOnly && 'ro')}>
      ${prefix ? html`<span class="t2">${prefix}</span>` : null}
      <input ref=${ref} class="oin-v" value=${text} placeholder=${placeholder} readOnly=${readOnly} inputmode="decimal" spellcheck="false"
        onFocus=${(e) => { const el = e.currentTarget; upd((o) => { o.focus = focusKey; }); if (!readOnly && !el.__prog) el.select(); el.__prog = false; }}
        onInput=${(e) => { const v = e.currentTarget.value; setDraft(v); onCommit && onCommit(v, false); }}
        onBlur=${(e) => { if (dref.current != null) commit(e.currentTarget.value); }}
        onKeyDown=${(e) => {
          if (e.key === 'ArrowUp' && onStep) { e.preventDefault(); setDraft(null); onStep(e.shiftKey ? 10 : 1); }
          if (e.key === 'ArrowDown' && onStep) { e.preventDefault(); setDraft(null); onStep(e.shiftKey ? -10 : -1); }
          if (e.key === 'Enter') { e.preventDefault(); if (dref.current != null) commit(e.currentTarget.value); setTimeout(submit, 0); }
          if (e.key === 'Escape') { e.preventDefault(); setDraft(null); set((s) => { s.ow = null; }); }
        }} />
      ${suffix || null}
    </label>`;
}

function Opt({ label, on, onClick, disabled, title }) {
  return html`<button class=${cx('oopt', on && 'on')} disabled=${disabled} onClick=${onClick} onMouseEnter=${title ? tipOn(title) : undefined} onMouseLeave=${title ? tipOff : undefined}>${label}</button>`;
}

// ------------------------------------------------------------------ the window
export function OrderWindow() {
  const ow = S.ow;
  // scene hooks
  useEffect(() => {
    if (S.ui.pendingOW) { const p = S.ui.pendingOW; S.ui.pendingOW = null; openOrderWindow(p.sym, p.side, p); }
    if (S.ui.pendingEdit) { const p = S.ui.pendingEdit; S.ui.pendingEdit = null; openEditWindow(p.posId); set((s) => { if (s.ow) { s.ow.sl = p.sl; s.ow.slPick = p.slPick; } }); }
  });
  // a tooltip shown from inside the window (e.g. "Market depth") never gets its mouseleave once the window closes: clear it
  const wasOpen = useRef(false);
  useEffect(() => { if (!S.ow && wasOpen.current && S.ui.tip) set((s) => { s.ui.tip = null; }); wasOpen.current = !!S.ow; });
  // At its default spot the window's right edge would cut "0% of ₹10,000" and the Prev high tag in half (as in Figma, hide them there)
  const atDefault = !!(ow && ow.page === 'stock' && ow.pos && Math.round(ow.pos.x) === DEFAULT_POS.stock.x && Math.round(ow.pos.y) === DEFAULT_POS.stock.y);
  try { document.documentElement.classList.toggle('ow-default', atDefault); } catch (e) {}
  if (!ow) return null;
  const r = resolve(ow);
  const q = r.q;
  const buy = r.buy;
  const sideTone = buy ? 'buy' : 'sell';
  const close = () => set((s) => { s.ow = null; });

  // dragging the window by its head
  const onHeadDown = (e) => {
    if (e.button !== 0 || e.target.closest('button,input,label')) return;
    e.preventDefault();
    const start = { x: e.clientX, y: e.clientY, ox: ow.pos.x, oy: ow.pos.y };
    const W = 480;
    const move = (ev) => {
      let x = start.ox + ev.clientX - start.x; let y = start.oy + ev.clientY - start.y;
      x = Math.max(24, Math.min(window.innerWidth - W - 24, x)); y = Math.max(112, Math.min(window.innerHeight - 120, y)); // keep it inside the page gutters
      let guide = null;
      for (const gx of [24, 340]) if (Math.abs(x - gx) < 12) { x = gx; guide = gx; }
      if (Math.abs(y - 141) < 12) y = 141;
      upd((o) => { o.pos = { x, y }; o.dragging = true; o.guide = guide; });
    };
    const up = () => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('keydown', esc, true);
      upd((o) => { o.dragging = false; o.guide = null; savePos(o.page, o.pos); const d = DEFAULT_POS[o.page] || DEFAULT_POS.stock; if (o.pos.x !== d.x || o.pos.y !== d.y) toast({ id: 'drop', type: 'info', title: 'It opens here next time', text: 'For every stock, on this device. Reset in the window, or press Esc while dragging to put it back.', ms: 4000 }); });
    };
    const esc = (ev) => { if (ev.key === 'Escape') { ev.stopPropagation(); upd((o) => { o.pos = { x: start.ox, y: start.oy }; o.dragging = false; o.guide = null; }); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('keydown', esc, true); } };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('keydown', esc, true);
  };

  const n = r.notice;
  const setSide = (side) => upd((o, s) => { if (o.side === side) return; o.side = side; o.qty = null; o.riskPick = o.riskPick || '₹2k'; o.tgtPick = '1:2'; const rr = resolve(o); o.slPick = rr.defaultSlPick; o.sl = rr.defaultSl; });
  const pickSL = (name, val) => upd((o) => { o.slOn = true; o.slPick = name; if (name === 'Custom') { o.focus = 'sl'; } else { o.sl = val; } if (o.mode === 'new' && o.qty != null && o.riskPick) o.qty = null; });
  const plausible = (v) => Math.abs(v - r.entry) / r.entry < 0.2;
  const commitSL = (text, final) => upd((o) => {
    const t = text.replace(/[^0-9.]/g, '');
    if (!t) { if (final) { o.slOn = false; o.sl = null; o.slPick = null; } return; }
    const v = +t; if (!(v > 0) || (!final && !plausible(v))) return;
    o.slOn = true; o.sl = final ? snapTick(v) : v; o.slPick = 'Custom';
  });
  const commitSLPct = (text, final) => upd((o) => {
    const v = +text.replace(/[^0-9.]/g, ''); if (!(v > 0) || !final) return;
    const rr = resolve(o); o.sl = snap10(rr.buy ? rr.entry * (1 - v / 100) : rr.entry * (1 + v / 100)); o.slPick = 'Custom'; o.slOn = true;
  });
  const commitTgt = (text, final) => upd((o) => {
    const t = text.replace(/[^0-9.]/g, '');
    if (!t) { if (final) { o.tgtOn = false; o.tgt = null; o.tgtPick = null; } return; }
    const v = +t; if (!(v > 0) || (!final && !plausible(v))) return;
    o.tgtOn = true; o.tgt = final ? snapTick(v) : v; o.tgtPick = 'Custom';
  });
  const commitTgtPct = (text, final) => upd((o) => {
    const v = +text.replace(/[^0-9.]/g, ''); if (!(v > 0) || !final) return;
    const rr = resolve(o); o.tgt = snap10(rr.buy ? rr.entry * (1 + v / 100) : rr.entry * (1 - v / 100)); o.tgtPick = 'Custom'; o.tgtOn = true;
  });
  const commitQty = (text, final) => upd((o) => {
    const v = parseInt(text.replace(/[^0-9]/g, ''), 10);
    if (o.qtyMode === 'amount') { o.amountText = text.replace(/[^0-9]/g, ''); o.qty = null; return; }
    o.qty = Number.isFinite(v) ? v : 0; o.riskPick = null;
  });
  const stepQty = (d) => upd((o) => { const rr = resolve(o); o.qty = Math.max(0, rr.qty + d); o.riskPick = null; });
  const commitLimit = (text, final) => upd((o) => { const v = +text.replace(/[^0-9.]/g, ''); if (!(v > 0) || (!final && Math.abs(v - r.q.ltp) / r.q.ltp > 0.2)) return; o.limit = final ? snapTick(v) : v; o.priceMode = 'limit'; if (o.riskPick) o.qty = null; });
  const stepLimit = (d) => upd((o) => { const rr = resolve(o); o.priceMode = 'limit'; o.limit = roundTo((o.limit ?? rr.entry) + d * tick(rr.entry), 2); if (o.riskPick) o.qty = null; });
  const stepSL = (d) => upd((o) => { const rr = resolve(o); o.slOn = true; o.sl = roundTo((rr.sl ?? rr.entry) + d * 0.10, 2); o.slPick = 'Custom'; if (o.riskPick) o.qty = null; });
  const stepTgt = (d) => upd((o) => { const rr = resolve(o); o.tgtOn = true; o.tgt = roundTo((rr.tgt ?? rr.entry) + d * 0.10, 2); o.tgtPick = 'Custom'; });
  // Regular ↔ GTT. GTT is for Delivery and MTF (an Intraday position would be squared off the same day), so Intraday switches to Delivery.
  const setOrderType = (k) => upd((o) => {
    if (o.orderType === k) return;
    o.orderType = k; o.qty = null; o.riskPick = o.riskPick || '₹2k';
    if (k === 'GTT') { if (o.product === 'MIS') o.product = 'CNC'; o.priceMode = 'market'; o.trigger = null; o.triggerPick = o.side === 'BUY' ? '+0.5%' : '−0.5%'; }
    else { o.trigger = null; o.triggerPick = null; }
    const rr = resolve(o); o.slPick = rr.defaultSlPick; o.sl = rr.defaultSl;
    if (k === 'GTT') o.trigger = rr.entry;
  });
  // a relative SL pick (−1%, Prev High) follows the trigger when the trigger moves
  const followTrigger = (o) => { const rr = resolve(o); if (o.slPick && o.slPick !== 'Custom') { const pk = rr.picks.find((p) => p[0] === o.slPick); if (pk && pk[1] != null) o.sl = pk[1]; } if (o.riskPick) o.qty = null; };
  const pickTrigger = (label, v) => upd((o) => { o.trigger = v; o.triggerPick = label; followTrigger(o); });
  const commitTrigger = (text, final) => upd((o) => { const v = +text.replace(/[^0-9.]/g, ''); if (!(v > 0) || Math.abs(v - r.q.ltp) / r.q.ltp > 0.2) return; o.trigger = final ? snapTick(v) : v; o.triggerPick = null; followTrigger(o); });
  const stepTrigger = (d) => upd((o) => { const rr = resolve(o); o.trigger = roundTo(rr.entry + d * 0.10, 2); o.triggerPick = null; followTrigger(o); });

  const qtyText = ow.qtyMode === 'amount'
    ? (ow.amountText ? '₹' + num(+ow.amountText, 0) : '₹' + num(r.qty * r.entry, 0))
    : (r.qty ? String(r.qty) : (ow.qty === 0 ? '0' : ''));
  const slText = r.sl == null ? '' : num(r.sl);
  const tgtText = r.tgt == null ? '' : num(r.tgt);
  const style = `left:${Math.round(ow.pos.x)}px; top:${Math.round(ow.pos.y)}px;`;
  const lock = ow.placing;

  const head = html`
    <div class="ow-head" onPointerDown=${onHeadDown}>
      <div class="ow-title">
        <div class="row" style="gap:8px"><span class="md fs16">${ow.sym}</span><span class="fs12 t3">${INSTRUMENTS[ow.sym]?.name}</span></div>
        <div class="row" style="gap:8px">
          ${r.edit ? null : html`<div class="sideswitch">
            <button class=${cx(buy && 'on buy')} onClick=${() => setSide('BUY')} onMouseEnter=${tipOn('Buy', 'B')} onMouseLeave=${tipOff}>B</button>
            <button class=${cx(!buy && 'on sell')} onClick=${() => setSide('SELL')} onMouseEnter=${tipOn('Sell', 'S')} onMouseLeave=${tipOff}>S</button>
          </div>`}
          <button class="icon-btn" onClick=${close} onMouseEnter=${tipOn('Close', 'Esc')} onMouseLeave=${tipOff} aria-label="Close"><${Icon} n="x" /></button>
        </div>
      </div>
      <div class="ow-ex">
        <div class="row" style="gap:20px">
          ${['NSE', 'BSE'].map((ex) => { const p = ex === 'NSE' ? q.ltp : q.bse; const on = ow.exch === ex; const c = ((p - q.prev) / q.prev) * 100; return html`
            <button class="radio-row" onClick=${() => upd((o) => { o.exch = ex; })}>
              <span class=${cx('radio', on && 'on')}><i></i></span><span class="fs14">${ex}</span>
              <span class=${'md fs14 ' + (c >= 0 ? 'up' : 'down')}>${num(p)}</span>${ex === 'NSE' ? html`<span class=${'fs12 ' + (c >= 0 ? 'up' : 'down')}>${spct(c)}</span>` : null}
            </button>`; })}
        </div>
        <span class="row" style="gap:4px"><span class="fs12 t3">VWAP</span><span class="md fs12 t2">${num(q.vwap)}</span></span>
      </div>
    </div>`;

  const noticeEl = n ? html`
    <div class=${'ow-notice ' + n.tone}>
      <${Icon} n=${n.icon || (n.tone === 'blue' ? 'info' : 'alert')} s=${14} />
      <span class="grow fs12">${n.text}</span>
      ${n.action ? html`<button class="md fs12 brand" onClick=${() => runNotice(n.run)}>${n.action}</button>` : null}
    </div>` : null;

  const exits = html`
    <div class="ow-exits">
      <div class="ofield">
        <div class="olabel">
          <span class="row" style="gap:6px"><span class="md fs12 t2">Stop Loss</span>
            ${r.sl == null ? html`<span class="md fs12 amberc">No SL · open risk</span>`
              : r.wrongSide ? html`<span class="md fs12 down">Must be ${buy ? 'below' : 'above'} ${num(r.refPx)}</span>`
              : html`<span class=${'md fs12 ' + (r.slOut < 0 ? 'down' : r.slOut > 0 ? 'up' : 't2')}>${r.edit ? sinr(r.buy ? (r.sl - r.posn.avg) * r.qty : (r.posn.avg - r.sl) * r.qty) : sinr(r.slOut)}</span>`}
          </span>
          <button class="olink" onClick=${() => upd((o) => { o.trailSL = o.trailSL ? null : 2; })} onMouseEnter=${tipOn(ow.trailSL ? 'Stop trailing: the SL stays where it is' : 'The SL follows the price up and never moves back')} onMouseLeave=${tipOff}><${Icon} n=${ow.trailSL ? 'x' : 'plus'} s=${12} />Trailing SL</button>
        </div>
        <${NumInput} value=${slText} placeholder="Add price" focusKey="sl" state=${r.wrongSide ? 'err' : ''} onCommit=${commitSL} onStep=${stepSL}
          suffix=${html`<span class="odiv"></span><span class="opct"><input class="opct-v" value=${r.slPct == null ? '' : r.slPct.toFixed(2)} placeholder="–" onBlur=${(e) => commitSLPct(e.currentTarget.value, true)} onKeyDown=${(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} /><span class="t3">%</span></span>`} />
        <div class="oopts">
          ${ow.trailSL ? html`<span class="fs12 t3 opre">Jump</span>${[1, 2, 5].map((j) => html`<${Opt} label=${'₹' + j} on=${ow.trailSL === j} onClick=${() => upd((o) => { o.trailSL = j; })} title=${`Every ₹${j} the price moves your way, the SL follows ₹${j}. It never moves back.`} />`)}`
            : r.picks.map(([name, val]) => html`<${Opt} label=${name} on=${ow.slOn && ow.slPick === name} disabled=${name !== 'Custom' && val == null} onClick=${() => pickSL(name, val)} title=${val != null ? `SL ${num(val)}` : name === 'VWAP' ? `VWAP ${num(q.vwap)} is on the wrong side of the price` : null} />`)}
        </div>
      </div>
      <div class="ofield">
        <div class="olabel">
          <span class="row" style="gap:6px"><span class="md fs12 t2">Target</span>${r.tgt != null ? html`<span class="md fs12 up">${sinr(r.edit ? Math.abs(r.tgt - r.posn.avg) * r.qty : r.tgtOut)}</span>` : html`<span class="fs12 t3">None</span>`}</span>
          <button class="olink" onClick=${() => upd((o) => { o.trailTgt = o.trailTgt ? null : 4; })} onMouseEnter=${tipOn(ow.trailTgt ? 'Stop trailing: sell at the target' : 'At the target, keep the trade: the TP steps up and the SL locks the old TP')} onMouseLeave=${tipOff}><${Icon} n=${ow.trailTgt ? 'x' : 'plus'} s=${12} />Trailing TP</button>
        </div>
        <${NumInput} value=${tgtText} placeholder="Add price" focusKey="tgt" onCommit=${commitTgt} onStep=${stepTgt}
          suffix=${html`<span class="odiv"></span><span class="opct"><input class="opct-v" value=${r.tgtPct == null ? '' : r.tgtPct.toFixed(2)} placeholder="–" onBlur=${(e) => commitTgtPct(e.currentTarget.value, true)} onKeyDown=${(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} /><span class="t3">%</span></span>`} />
        <div class="oopts">
          ${ow.trailTgt ? html`<span class="fs12 t3 opre">Jump</span>${[2, 4, 8].map((j) => html`<${Opt} label=${'₹' + j} on=${ow.trailTgt === j} onClick=${() => upd((o) => { o.trailTgt = j; })} title=${`When the price reaches the TP, the TP moves up ₹${j} and the SL moves to the old TP.`} />`)}`
            : html`<span class="fs12 t3 opre">R:R</span>${['1:1.5', '1:2', '1:3'].map((k) => { const kk = +k.split(':')[1]; const et = r.edit ? r.rrTarget(kk) : null; return html`<${Opt} label=${k} on=${r.edit ? et != null && r.tgt != null && Math.abs(et - r.tgt) < 0.05 : ow.tgtOn && ow.tgtPick === k} disabled=${r.edit && et == null} onClick=${() => upd((o) => { o.tgtOn = true; if (o.mode === 'edit') { o.tgt = et; o.tgtPick = 'Custom'; } else o.tgtPick = k; })} />`; })}<${Opt} label="Custom" on=${ow.tgtPick === 'Custom' && !r.edit} onClick=${() => upd((o) => { o.tgtOn = true; o.tgtPick = 'Custom'; o.tgt = resolve(o).tgt; o.focus = 'tgt'; })} />`}
        </div>
      </div>
    </div>`;

  return html`
    ${ow.guide != null ? html`<div class="ow-guide" style=${`left:${ow.guide}px`}></div>` : null}
    <div class=${cx('ow', ow.dragging && 'dragging', lock && 'locked', r.edit && 'edit')} style=${style} onKeyDown=${(e) => { if (e.key === 'Enter' && !e.target.closest('input')) { e.preventDefault(); submit(); } }}>
      ${head}
      ${noticeEl}
      ${r.edit ? null : html`
        <div class="ow-opts">
          <div class="seg">
            ${[['MIS', 'Intraday'], ['CNC', 'Delivery'], ['MTF', `MTF ${q.mtf || 4}x`]].map(([k, l]) => html`<button class=${cx(ow.product === k && 'on')} disabled=${(k === 'MTF' && !q.mtf) || (k === 'MIS' && r.gtt)} title=${k === 'MIS' && r.gtt ? 'GTT is for Delivery and MTF' : undefined} onClick=${() => upd((o) => { o.product = k; if (o.riskPick) o.qty = null; })}>${l}</button>`)}
          </div>
          <div class="seg">${['Regular', 'GTT'].map((k) => html`<button class=${cx(ow.orderType === k && 'on')} onClick=${() => setOrderType(k)} onMouseEnter=${tipOn(k === 'GTT' ? 'Good Till Triggered: buys at market when the price reaches your trigger. Valid 1 year.' : 'Goes to NSE now')} onMouseLeave=${tipOff}>${k}</button>`)}</div>
          <span class="grow"></span>
          <button class=${cx('icon-btn m tool', ow.depthOpen && 'on')} onClick=${() => upd((o) => { o.depthOpen = !o.depthOpen; })} onMouseEnter=${tipOn('Market depth', 'D')} onMouseLeave=${tipOff}><${Icon} n="depth" s=${18} /></button>
          <button class=${cx('icon-btn tool', ow.moreOpen && 'on')} onClick=${() => upd((o) => { o.moreOpen = !o.moreOpen; })} onMouseEnter=${tipOn('More options')} onMouseLeave=${tipOff}><${Icon} n="sliders" /></button>
          ${ow.moreOpen ? html`<div class="ow-more">${[['Validity', ow.more.validity, () => upd((o) => { o.more.validity = o.more.validity === 'Day' ? 'IOC' : 'Day'; })], ['After market order (AMO)', ow.more.amo ? 'On' : 'Off', () => upd((o) => { o.more.amo = !o.more.amo; })], ['Iceberg', ow.more.iceberg ? 'On' : 'Off', () => upd((o) => { o.more.iceberg = !o.more.iceberg; })], ['Entry trigger (SL-M)', ow.more.entry ? 'On' : 'Off', () => upd((o) => { o.more.entry = !o.more.entry; })], ['Disclosed qty', ow.more.disclosed ? 'On' : 'Off', () => upd((o) => { o.more.disclosed = !o.more.disclosed; })]].map(([l, v, fn]) => html`<button class="pick" onClick=${fn}><span>${l}</span><span class="t3">${v}</span></button>`)}</div>` : null}
        </div>`}
      <div class="ow-body">
        ${r.edit ? null : html`
          <div class="ow-entry">
            <div class="ofield">
              <div class="olabel"><span class="md fs12 t2">Qty</span>
                <button class="olink" onClick=${() => upd((o) => { o.qtyMode = o.qtyMode === 'shares' ? 'amount' : 'shares'; o.amountText = ''; })}>${ow.qtyMode === 'shares' ? 'Shares' : 'Amount'}<${Icon} n="chevrons-up-down" s=${12} /></button></div>
              <${NumInput} value=${qtyText} placeholder="0" focusKey="qty" state=${!r.qty ? 'empty' : ''} onCommit=${commitQty} onStep=${stepQty}
                suffix=${ow.qtyMode === 'shares' ? html`<span class="ostep"><button onMouseDown=${(e) => { e.preventDefault(); stepQty(1); }}><${Icon} n="caret-up" s=${14} /></button><button onMouseDown=${(e) => { e.preventDefault(); stepQty(-1); }}><${Icon} n="caret-down" s=${14} /></button></span>` : null} />
              <div class="oopts">
                ${ow.qtyMode === 'amount' ? html`<span class="fs12 t3">= ${r.qty} shares · Risk ${inr(-(r.slOut ?? 0))}</span>` : html`
                  <span class="fs12 t3 opre">Risk</span>
                  ${['₹1k', '₹2k', '₹3k'].map((k) => html`<${Opt} label=${k} on=${ow.riskPick === k} onClick=${() => upd((o) => { o.riskPick = k; o.qty = null; })} title=${`Size for ${inr(RISKS[k])} risk`} />`)}
                  <${Opt} label="Custom" on=${ow.riskPick === 'Custom' && RISKS['₹2k'] !== S.rules.risk} onClick=${() => upd((o) => { o.riskPick = null; o.focus = 'qty'; })} />`}
              </div>
            </div>
            ${r.gtt ? html`
            <div class="ofield">
              <div class="olabel"><span class="md fs12 t2">Trigger</span><span class="fs12 t3">At market</span></div>
              <${NumInput} value=${num(r.entry)} focusKey="trigger" onCommit=${commitTrigger} onStep=${stepTrigger} />
              <div class="oopts">
                <span class="fs12 t3 opre">LTP</span>
                ${(buy ? [['+0.5%', 1.005], ['+1%', 1.01]] : [['−0.5%', 0.995], ['−1%', 0.99]]).map(([l, k]) => { const v = snap10(q.ltp * k); return html`<${Opt} label=${l} on=${ow.triggerPick === l} onClick=${() => pickTrigger(l, v)} title=${`Trigger ${num(v)}, ${l} from LTP ${num(q.ltp)}`} />`; })}
              </div>
            </div>` : html`
            <div class="ofield">
              <div class="olabel"><span class="md fs12 t2">Price</span>
                <button class="olink" disabled=${r.paused} onClick=${() => upd((o) => { const rr = resolve(o); o.priceMode = o.priceMode === 'market' ? 'limit' : 'market'; if (o.priceMode === 'limit') { o.limit = rr.entry; o.focus = 'price'; } if (o.riskPick) o.qty = null; })}>${ow.priceMode === 'market' ? 'Market' : 'Limit'}<${Icon} n="chevrons-up-down" s=${12} /></button></div>
              ${ow.priceMode === 'market'
                ? html`<${NumInput} value=${r.closed ? 'At open' : '≈ ' + num(r.entry)} readOnly=${true} focusKey="price-ro" state="locked" />`
                : html`<${NumInput} value=${num(ow.limit)} focusKey="price" state=${r.priceErr ? 'err' : ''} onCommit=${commitLimit} onStep=${stepLimit} />`}
              <div class="oopts">
                ${r.priceErr ? html`<span class="md fs12 down">${r.priceErr}</span>`
                  : r.closed ? html`<span class="fs12 t3">Last ${num(q.ltp)}</span>`
                  : r.paused ? html`<span class="fs12 t3">Last ask ${num(q.ask)} · ${hms(S.market.pausedAt || S.clock.t)}</span>`
                  : html`<${Opt} label=${'Bid ' + num(q.bid)} on=${ow.priceMode === 'limit' && ow.limit === q.bid} onClick=${() => upd((o) => { o.priceMode = 'limit'; o.limit = q.bid; if (o.riskPick) o.qty = null; })} /><${Opt} label=${'Ask ' + num(q.ask)} on=${ow.priceMode === 'limit' && ow.limit === q.ask} onClick=${() => upd((o) => { o.priceMode = 'limit'; o.limit = q.ask; if (o.riskPick) o.qty = null; })} />`}
              </div>
            </div>`}
          </div>`}
        ${exits}
      </div>
      <div class="ow-foot">
        <div class="row">
          <span class="row grow" style="gap:4px"><span class="fs12 t2">If All SLs Hit</span>
            ${r.sl == null && !r.edit ? html`<span class="md fs12 up">${sinr(worstCase().v)}</span><span class="fs12 t3">· this trade not counted</span>`
              : !r.qty ? html`<span class="md fs12 up">${sinr(worstCase().v)}</span><span class="fs12 t3">· no change</span>`
              : html`<span class=${'md fs12 ' + (r.preview.v < 0 ? 'down' : 'up')}>${sinr(r.preview.v)}</span><span class="fs12 t3">· ${r.edit ? 'was ' + sinr(r.preview.was) : r.overLimit ? '₹' + num(-r.preview.v - S.rules.dailyLimit, 0) + ' over limit' : r.gtt ? r.limitPct + '% if it triggers' : r.limitPct + '% of limit'}</span>`}
          </span>
          ${r.edit ? null : html`<span class="row" style="gap:4px"><span class="fs12 t3">${ow.product === 'CNC' ? 'Order value' : 'Margin'}</span><span class=${'md fs12 ' + (r.short > 0 ? 'down' : 't2')}>${inr(ow.product === 'CNC' ? r.value : r.margin)}</span><span class="fs12 t3">/ ${inr(r.available)}</span></span>`}
        </div>
        <button class=${cx('btn ow-cta', 'btn-' + (r.cta.tone === 'primary' ? 'primary' : r.cta.tone), r.cta.disabled && 'disabled', r.cta.placing && 'placing')} onClick=${submit} disabled=${r.cta.disabled}>
          ${r.cta.placing ? html`<span class="spin"></span>` : null}${r.cta.label}${r.cta.disabled || r.cta.placing ? null : html`<${Kbd} k="↵" tone="on-color" />`}
        </button>
      </div>
    </div>
    ${ow.depthOpen ? html`<${DepthCard} r=${r} />` : null}`;
}

function DepthCard({ r }) {
  const ow = S.ow; const q = r.q;
  const style = `left:${Math.round(ow.pos.x + 482)}px; top:${Math.round(ow.pos.y)}px;`;
  const step = 0.10;
  const bq = [1240, 3615, 2050, 5900, 2778], aq = [2310, 1980, 4402, 1255, 3120];
  const bids = bq.map((qq, i) => [roundTo(q.bid - i * step, 2), qq]);
  const asks = aq.map((qq, i) => [roundTo(q.ask + i * step, 2), qq]);
  const tb = bq.reduce((a, b) => a + b, 0), ta = aq.reduce((a, b) => a + b, 0);
  const pick = (p) => set((s) => { s.ow.priceMode = 'limit'; s.ow.limit = p; if (s.ow.riskPick) s.ow.qty = null; });
  return html`
    <div class="depthcard" style=${style}>
      <div class="row"><span class="md fs12">Market Depth</span><span class="fs12 t3" style="margin-left:6px">${ow.exch}</span><span class="grow"></span><button class="icon-btn" onClick=${() => set((s) => { s.ow.depthOpen = false; })}><${Icon} n="x" /></button></div>
      <div class="dl">
        <div class="dl-row head"><span>Bid</span><span class="r">Qty</span><i></i><span>Ask</span><span class="r">Qty</span></div>
        ${bids.map((b, i) => html`<div class="dl-row"><button class="md up" onClick=${() => pick(b[0])}>${num(b[0])}</button><span class="r t2">${num(b[1], 0)}</span><i></i><button class="md down" onClick=${() => pick(asks[i][0])}>${num(asks[i][0])}</button><span class="r t2">${num(asks[i][1], 0)}</span></div>`)}
        <div class="dl-row tot"><span class="t2">Total</span><span class="r md">${num(tb, 0)}</span><i></i><span class="t2">Total</span><span class="r md">${num(ta, 0)}</span></div>
      </div>
      <div class="dratio">
        <div class="dbar"><i class="b" style=${`width:${(tb / (tb + ta)) * 100}%`}></i><i class="a"></i></div>
        <div class="row fs12"><span class="up">Bid ${Math.round((tb / (tb + ta)) * 100)}%</span><span class="grow"></span><span class="down">${Math.round((ta / (tb + ta)) * 100)}% Ask</span></div>
      </div>
    </div>`;
}

/** Used by the chart: drag a plan line → updates the window (snapping is done by the chart) */
export function setPlanLine(which, price, pick) {
  set((s) => {
    const o = s.ow; if (!o) return;
    if (which === 'sl') { o.slOn = true; o.sl = price; o.slPick = pick || 'Custom'; if (o.riskPick) o.qty = null; o.focus = null; }
    if (which === 'tgt') { o.tgtOn = true; o.tgt = price; o.tgtPick = 'Custom'; o.focus = null; }
  });
}
