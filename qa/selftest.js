// Self-test for GTT, trailing SL/TP and the TradingView-style chart tags.
// Run: Chrome --headless=new --virtual-time-budget=90000 --dump-dom "http://127.0.0.1:5173/index.html?selftest=1"
// Results land in <pre id="__selftest"> as PASS / FAIL lines, then DONE.
import { S } from '../js/store.js';
import { applyScene } from '../js/scenes.js';
import { resolve } from '../js/orderwindow.js';
import { position, worstCase, startStory } from '../js/engine.js';

const out = [];
const show = () => {
  let el = document.getElementById('__selftest');
  if (!el) { el = document.createElement('pre'); el.id = '__selftest'; el.style.cssText = 'position:fixed;right:8px;bottom:8px;z-index:9999;background:#fff;font:11px/14px monospace;padding:6px;border:1px solid #999;max-height:60vh;overflow:auto'; document.body.appendChild(el); }
  el.textContent = out.join('\n');
};
const ok = (name, cond, extra = '') => { out.push(`${cond ? 'PASS' : 'FAIL'} ${name}${extra !== '' ? ' · ' + extra : ''}`); show(); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 20000, step = 50) { const t0 = performance.now(); while (performance.now() - t0 < ms) { try { if (fn()) return true; } catch (e) { /* not ready yet */ } await wait(step); } return false; }
const $ = (sel, root = document) => root.querySelector(sel);
const btn = (txt, root = document) => [...root.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(txt));
const near = (a, b) => a != null && Math.abs(a - b) < 0.001;

async function gtt() {
  applyScene('gtt');
  await until(() => S.ow && S.ow.orderType === 'GTT');
  const r = resolve(S.ow);
  // the live tape flips 1,240.40 ↔ 1,240.45, so expected values come from the price when the window opened (frozen ?scene=gtt shows Figma's 1,246.60)
  const s10 = (x) => Math.round(Math.round(x * 10) / 10 * 100) / 100;
  const trig = s10(S.quotes.RELIANCE.ltp * 1.005), sl0 = s10(trig * 0.99), per = Math.round((trig - sl0) * 100) / 100;
  const q0 = Math.floor(2000 / per + 1e-9), tp0 = s10(trig + 2 * per);
  ok('GTT window opens on Delivery + GTT', S.ow.product === 'CNC' && r.gtt);
  ok('GTT trigger is LTP +0.5%', near(r.entry, trig), `${r.entry} (LTP ${S.quotes.RELIANCE.ltp})`);
  ok('GTT SL is −1% of the trigger (VWAP off)', near(r.sl, sl0) && r.picks.find((p) => p[0] === 'VWAP')[1] == null, r.sl);
  ok('GTT qty from ₹2,000 risk and TP at 1:2', r.qty === q0 && near(r.tgt, tp0), `${r.qty} / ${r.tgt}`);
  ok('GTT worst case shown "if it triggers"', r.limitPct === Math.max(0, Math.round((-r.preview.v / 10000) * 100)) && r.gtt, `${r.preview.v} · ${r.limitPct}%`);
  ok('GTT button reads Create GTT · Buy N at the trigger', /^Create GTT · Buy \d+ at 1,24\d\.\d0$/.test(r.cta.label), r.cta.label);
  ok('Intraday is disabled for GTT', !!btn('Intraday', $('.ow'))?.disabled);
  $('.ow-cta').click();
  await until(() => S.gtts.length && !S.ow);
  ok('Create GTT closes the window and stores an active GTT', S.gtts[0]?.status === 'active' && !S.ow);
  ok('GTT created toast', S.toasts.some((t) => /GTT created/.test(t.title)));
  ok('Nothing is bought yet', !position('RELIANCE'));
  await wait(300);
  ok('Chart shows the pending GTT line', /GTT BUY/.test($('#chart')?.textContent || ''));
  startStory(); S.clock.speed = 60;
  const fired = await until(() => S.gtts[0].status === 'triggered', 60000);
  ok('GTT triggers when the price crosses the trigger', fired);
  const filled = await until(() => { const p = position('RELIANCE'); return p && p.sl && p.sl.status === 'live'; }, 20000);
  const p = position('RELIANCE');
  const g0 = S.gtts[0];
  ok('Position from the GTT with its SL and TP as OCO', filled && p.openQty === g0.qty && near(p.sl.price, g0.sl) && near(p.target.price, g0.target), p ? `${p.openQty} @ ${p.avg} · SL ${p.sl?.price} · TP ${p.target?.price}` : 'none');
  await wait(1500);
}

async function trail() {
  applyScene('trailing');
  await until(() => S.ow && S.ow.trailSL === 2 && S.ow.trailTgt === 4 && $('.ow .ow-cta'));
  const r = resolve(S.ow);
  ok('Trailing notice explains both rules', /Trailing on · SL follows the price in ₹2 steps · at the TP, TP moves up ₹4 and SL to the old TP/.test(r.notice?.text || ''), r.notice?.text);
  ok('Option reads Trailing TP', !!btn('Trailing TP', $('.ow')));
  $('.ow-cta').click();
  const placed = await until(() => { const p = position('RELIANCE'); return p && p.sl && p.sl.status === 'live' && p.sl.trailing === 2 && p.target?.trailing === 4; }, 20000);
  ok('Position carries trailing SL ₹2 and trailing TP ₹4', placed);
  S.clock.speed = 240;
  const trailed = await until(() => (position('RELIANCE')?.sl?.price ?? 0) > 1225.20 + 1e-6, 60000);
  ok('Trailing SL follows the price up', trailed, position('RELIANCE')?.sl?.price);
  const p = S.positions.find((x) => x.sym === 'RELIANCE');
  const stepped = await until(() => p.target && p.target.price > 1271.10 + 1e-6, 90000);
  ok('At the TP: TP steps up ₹4 to 1,275.10, SL moves to the old TP 1,271.10', stepped && near(p.target.price, 1275.10) && near(p.sl?.price, 1271.10), `TP ${p.target?.price} · SL ${p.sl?.price}`);
  ok('Activity logs the step', S.activity.some((a) => /TP stepped up/.test(a.title)));
  const closed = await until(() => p.openQty === 0, 90000);
  ok('Trade exits on the locked SL at 1,271.10 (+₹3,978)', closed && p.exitHow === 'sl' && p.realised === 3978, `${p.exitHow} · ${p.realised}`);
  await wait(1500);
}

async function tags() {
  applyScene('execute');
  S.clock.speed = 1;
  await until(() => document.querySelectorAll('#chart .ctag-x').length >= 3);
  const txt = $('#chart').textContent;
  ok('Chart tags read TP / SL with ₹ and qty', /TP\+₹3,978130/.test(txt) && /SL−₹1,989130/.test(txt), '');
  const posTag = [...document.querySelectorAll('#chart .ctag')].map((g) => g.textContent).find((t) => !/^(TP|SL|BUY|SELL|GTT)/.test(t)) || '';
  ok('Position tag shows live P&L and qty', /^[+−]?₹[\d,]+130$/.test(posTag), posTag);
  ok('Three × buttons (TP, position, SL)', document.querySelectorAll('#chart .ctag-x').length === 3);
  const xOf = (pred) => [...document.querySelectorAll('#chart .ctag-x')].find((x) => pred(x.closest('.ctag')?.textContent || ''));
  xOf((t) => t.startsWith('TP')).dispatchEvent(new MouseEvent('click', { bubbles: true }));
  const rel = () => S.positions.find((x) => x.id === 'p-rel');
  await until(() => !rel().target);
  ok('TP × cancels the target', !rel().target);
  S.toasts.find((t) => /removed/.test(t.title))?.actions?.find((a) => a.label === 'Undo')?.run();
  await wait(150);
  ok('Undo puts the TP back at 1,271.10', near(rel().target?.price, 1271.10));
  await wait(300);
  xOf((t) => t.startsWith('SL')).dispatchEvent(new MouseEvent('click', { bubbles: true }));
  await until(() => $('.ch-confirm'));
  ok('SL × asks first', /Remove the SL/.test($('.ch-confirm')?.textContent || ''));
  btn('Remove SL', $('.ch-confirm')).click();
  await until(() => !rel().sl);
  ok('Removing the SL makes If All SLs Hit Unknown', worstCase().unknown === 'RELIANCE');
  S.toasts.find((t) => /SL removed/.test(t.title))?.actions?.[0]?.run();
  await wait(150);
  ok('Put SL Back restores 1,225.20', near(rel().sl?.price, 1225.20));
  await wait(500);
}

async function toggle() {
  applyScene('plan');
  await until(() => S.ow && $('.ow .ow-cta'));
  btn('GTT', $('.ow')).click();
  await until(() => S.ow.orderType === 'GTT');
  let r = resolve(S.ow);
  ok('Regular → GTT moves Intraday to Delivery', S.ow.product === 'CNC' && r.gtt);
  btn('Regular', $('.ow')).click();
  await until(() => S.ow.orderType === 'Regular');
  r = resolve(S.ow);
  ok('GTT → Regular brings back the VWAP stop 1,225.20', S.ow.slPick === 'VWAP' && near(r.sl, 1225.20), `${S.ow.slPick} ${r.sl}`);
}

const key = (k) => window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
const relPos = () => S.positions.find((p) => p.sym === 'RELIANCE' && p.openQty > 0);
// wait for the NEW window's own button (the DOM may still show the previous window for a frame)
const freshCTA = () => S.ow && S.ow.mode === 'new' && !$('.ow.edit') && /^(Buy|Sell|Create GTT|Over Daily)/.test(($('.ow .ow-cta')?.textContent || '').trim());
async function placeFromPlan(setup) {
  applyScene('plan');
  if (setup) setup();
  await until(freshCTA);
  $('.ow-cta').click();
}

async function fixes() {
  // 1 · Slow exchange: Cancel Order really cancels; Check Order Book shows the waiting order and its margin
  await placeFromPlan(() => { S.demo.slowExchange = true; });
  await until(() => S.toasts.some((t) => /waiting/.test(t.title)), 5000);
  const w = S.orders.find((o) => o.waiting);
  ok('Waiting order is a pending order in the book', !!w && w.status === 'pending');
  ok('Activity row "Sent 130 RELIANCE to NSE · waiting", stamped when it was sent', S.activity.some((a) => a.title === 'Sent 130 RELIANCE to NSE · waiting' && Math.abs(a.t - w.t) < 0.001), S.activity[0]?.title);
  S.toasts.find((t) => /waiting/.test(t.title)).actions.find((a) => a.label === 'Check Order Book').run();
  await wait(200);
  const { marginUsed } = await import('../js/engine.js');
  ok('Check Order Book opens Positions with margin ₹70,939', S.route.page === 'positions' && Math.round(marginUsed()) === 70939, Math.round(marginUsed()));
  const wt = S.toasts.find((t) => /waiting/.test(t.title));
  ok('On Positions the toast offers only Cancel Order', wt && wt.actions.length === 1 && wt.actions[0].label === 'Cancel Order', wt?.actions.map((a) => a.label).join(','));
  wt.actions[0].run();
  await wait(7000);
  ok('Cancel Order: nothing is bought, even after the 6 s fill time', !relPos() && S.toasts.some((t) => t.title === 'Order cancelled'), relPos() ? 'BOUGHT' : 'ok');

  // 2 · Target fills at 11:31:47 even at 30× and 60× (the peak lasts ~3 s of market time)
  for (const speed of [30, 60]) {
    applyScene('monitor'); S.clock.speed = speed;
    const p = S.positions.find((x) => x.id === 'p-rel');
    await until(() => p.openQty === 0, 120000);
    const want = 11 * 3600 + 31 * 60 + 47;
    ok(`Target fills at 11:31:47 at ${speed}×`, p.exitHow === 'target' && p.closedAt === want && S.activity.some((a) => /Target hit/.test(a.title) && a.t === want), `${p.exitHow} at ${p.closedAt}`);
  }

  // 3 · Just after a fill the header says "Placing SL…", never the red "Unknown"
  await placeFromPlan();
  let sawPlacing = false, sawUnknown = false;
  const t0 = performance.now();
  while (performance.now() - t0 < 3000) {
    const head = document.querySelector('.sp-risk, .sp-strip, .sp-head')?.textContent || document.body.textContent;
    if (/Placing SL…/.test(head)) sawPlacing = true;
    if (/If All SLs Hit\s*Unknown/.test(head)) sawUnknown = true;
    if (relPos()?.sl?.status === 'live') break;
    await wait(20);
  }
  ok('After a normal buy: "Placing SL…", no red Unknown', sawPlacing && !sawUnknown, `placing ${sawPlacing} · unknown ${sawUnknown}`);
  await wait(1500);

  // 4 · SL leg fails: short "Unknown" for both, Target "Not placed" visible; Exit at Market wording
  await placeFromPlan(() => { S.demo.slFail = true; });
  await until(() => S.toasts.some((t) => /not placed/.test(t.title)), 5000);
  await wait(200);
  const strip = document.body.textContent;
  ok('SL fail header: If All SLs Hit Unknown and Loss Limit Unknown', /If All SLs Hit\s*Unknown/.test(strip) && /Loss Limit\s*Unknown/.test(strip) && !/has no SL/.test(strip.split('Position')[0] || ''));
  ok('SL fail header: Target "Not placed" is shown', /Target\s*Not placed/.test(strip));
  S.toasts.find((t) => /not placed/.test(t.title)).actions.find((a) => a.label === 'Exit at Market').run();
  await wait(200);
  const ex = S.toasts.find((t) => /^Sold 130 RELIANCE at ₹/.test(t.title));
  ok('Exit at Market says nothing is at risk (no "were cancelled")', !!ex && ex.text === 'Exited at market. No open position, so nothing is at risk on RELIANCE.', ex ? ex.title + ' | ' + ex.text : S.toasts.map((t) => t.title).join(' / '));
  await wait(500);

  // 5 · Selling what you hold closes it first (no long and short together)
  applyScene('execute'); S.clock.speed = 1;
  await wait(300);
  window.__openOW('RELIANCE', 'SELL');
  await until(() => S.ow && S.ow.side === 'SELL' && /^Sell/.test(($('.ow .ow-cta')?.textContent || '').trim()));
  const rs = resolve(S.ow);
  ok('Sell on a held long warns it closes the long first', /You hold Buy 130 at 1,240.50\. This sell closes 130 of them first/.test(rs.notice?.text || ''), rs.notice?.text);
  $('.ow-cta').click();
  await until(() => S.positions.some((p) => p.sym === 'RELIANCE' && p.side === 'SELL' && p.openQty > 0) || !relPos(), 5000);
  await wait(1200);
  const openRel = S.positions.filter((p) => p.sym === 'RELIANCE' && p.openQty > 0);
  ok('After the sell: never a long and a short together', openRel.length <= 1 && !(openRel[0] && openRel[0].side === 'BUY'), openRel.map((p) => `${p.side} ${p.openQty}`).join(', ') || 'flat');

  // 6 · D toggles depth; the Market depth tooltip clears when the window closes
  applyScene('plan');
  await until(freshCTA);
  key('d'); await wait(100); const on = S.ow.depthOpen; key('d'); await wait(100);
  ok('D opens and closes market depth', on === true && S.ow.depthOpen === false);
  $('.ow .tool')?.dispatchEvent(new MouseEvent('mouseenter', { bubbles: false })); await until(() => S.ui.tip, 2000);
  const tipShown = !!S.ui.tip;
  key('Escape'); await wait(150);
  ok('Market depth tooltip clears when the window closes', tipShown && !S.ow && !S.ui.tip, `shown ${tipShown}`);

  // 7 · Z undoes Move SL to Cost while the toast is up
  applyScene('adjust');
  await wait(200);
  key('z'); await wait(200);
  ok('Z puts the SL back at 1,225.20', S.positions.find((p) => p.id === 'p-rel')?.sl?.price === 1225.20 && S.toasts.some((t) => /SL is back at 1,225.20/.test(t.title)));

  // 8 · Edit SL & Target opens with VWAP selected (SL 1,225.20 = VWAP − 0.40)
  applyScene('execute'); S.clock.speed = 1;
  await wait(200);
  window.__openEdit('p-rel');
  await until(() => S.ow && S.ow.mode === 'edit');
  ok('Edit window opens with VWAP selected', S.ow.slPick === 'VWAP', S.ow.slPick);
  key('Escape'); await wait(100);

  // 9 · Slippage: Keep SL confirms; Keep ₹2,000 Risk doesn't repeat its title
  await placeFromPlan(() => { S.demo.slip = true; });
  await until(() => S.toasts.some((t) => /above plan/.test(t.title)), 5000);
  S.toasts.find((t) => /above plan/.test(t.title)).actions.find((a) => a.label === 'Keep SL').run();
  await wait(100);
  const ks = S.toasts.find((t) => /^SL stays at/.test(t.title));
  ok('Keep SL confirms like Figma E2k', ks && ks.title === 'SL stays at 1,225.20 · risk ₹2,080' && ks.text === '₹80 over your usual ₹2,000, your call. If All SLs Hit today −₹1,264.', ks ? ks.title + ' | ' + ks.text : 'none');
  await wait(800);
  await placeFromPlan(() => { S.demo.slip = true; });
  await until(() => S.toasts.some((t) => /above plan/.test(t.title)), 5000);
  S.toasts.find((t) => /above plan/.test(t.title)).actions.find((a) => /Keep ₹2,000 Risk/.test(a.label)).run();
  await wait(100);
  const kr = S.toasts.find((t) => /^SL moved to/.test(t.title));
  ok('Keep ₹2,000 Risk reads like Figma E2b', kr && kr.title === 'SL moved to 1,225.90 · risk ₹1,989' && kr.text === 'Back inside your ₹2,000. If All SLs Hit today −₹1,173.', kr ? kr.title + ' | ' + kr.text : 'none');
  await wait(800);

  // 10 · Near the daily limit, the executed toast says how close (Buy 76 → −₹9,994 of ₹10,000)
  await placeFromPlan(() => { S.positions.push({ id: 'p-qa-loss', sym: 'BEL', side: 'BUY', qty: 1800, openQty: 0, lastQty: 1800, avg: 414.20, product: 'MIS', exch: 'NSE', openedAt: S.clock.t - 4000, closedAt: S.clock.t - 600, exitPrice: 408.84, exitHow: 'sl', realised: -9647, sl: { price: 408.84, status: 'filled' }, target: null }); });
  // the click above hits the disabled "Over Daily Loss Limit" button; use the notice's one-click fix instead
  await until(() => S.ow && /Use 76 Qty/.test(resolve(S.ow).notice?.action || ''), 3000);
  btn('Use 76 Qty', $('.ow'))?.click();
  await until(() => S.ow && resolve(S.ow).qty === 76 && /^Buy 76/.test(($('.ow .ow-cta')?.textContent || '').trim()));
  $('.ow-cta').click();
  await until(() => S.toasts.some((t) => /Buy 76 RELIANCE executed/.test(t.title)), 5000);
  const b76 = S.toasts.find((t) => /Buy 76 RELIANCE executed/.test(t.title));
  ok('Buy 76 toast adds "Worst case today: −₹9,994 of your ₹10,000 limit"', b76 && /Worst case today: −₹9,994 of your ₹10,000 limit\./.test(b76.text), b76?.text);
  await wait(500);

  // 11 · Browser Back walks the app's own pages
  applyScene('analyse', { freeze: false }); S.clock.speed = 1;
  const { go } = await import('../js/engine.js');
  go('stock', 'RELIANCE'); await wait(50); go('positions'); await wait(100);
  history.back(); await until(() => S.route.page === 'stock', 3000);
  ok('Browser Back returns to the previous app page', S.route.page === 'stock', S.route.page);
}

// The four order bugs from the 30 Dec live review
async function bugs() {
  const eng = await import('../js/engine.js');
  const { set } = await import('../js/store.js');
  // 1 · A GTT set below the price waits for the dip
  applyScene('analyse', { freeze: false }); S.clock.speed = 1;
  await wait(400);
  const ltp = S.quotes.RELIANCE.ltp, trig = Math.round(ltp * 0.99 * 10) / 10;
  const gid = eng.createGTT({ sym: 'RELIANCE', side: 'BUY', exch: 'NSE', product: 'CNC', qty: 10, trigger: trig, sl: Math.round(trig * 0.99 * 10) / 10, target: Math.round(trig * 1.02 * 10) / 10, risk: 124 });
  await wait(2500);
  const g = S.gtts.find((x) => x.id === gid);
  ok('GTT set below the price waits for the dip (nothing bought)', !!g && g.status === 'active' && g.dir === -1 && !relPos(), `${g && g.status} · dir ${g && g.dir} · ${relPos() ? 'BOUGHT' : 'flat'}`);
  eng.cancelGTT(gid);
  await wait(300);
  // 2 · Two quick clicks on the TP tag's × cancel the TP only (the chart rescales; the position's × must not catch the 2nd click)
  applyScene('execute'); S.clock.speed = 1;
  await until(() => document.querySelectorAll('.ctag-x').length >= 3, 4000);
  const p = S.positions.find((x) => x.id === 'p-rel');
  const tpX = [...document.querySelectorAll('.ctag-x')].find((x) => /TP/.test((x.closest('.ctag') || {}).textContent || ''));
  const bb = tpX.getBoundingClientRect(), cx = bb.left + bb.width / 2, cy = bb.top + bb.height / 2;
  tpX.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: cx, clientY: cy }));
  await wait(150);
  const under = document.elementFromPoint(cx, cy);
  if (under) under.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: cx, clientY: cy }));
  await wait(500);
  ok('Double-click on the TP × cancels only the TP; the position stays open', p.openQty === 130 && !p.target, `open ${p.openQty} · TP ${p.target ? 'on' : 'off'} · 2nd click hit: ${((under && under.closest('.ctag') && under.closest('.ctag').textContent) || (under && under.tagName) || 'nothing').slice(0, 24)}`);
  await wait(900);
  // 3 · Market closed: the order waits as an AMO and goes at the open
  applyScene('plan'); S.clock.speed = 1;
  S.market.status = 'closed';
  await until(() => S.ow && /^Place AMO/.test((($('.ow .ow-cta') || {}).textContent || '').trim()), 4000);
  $('.ow-cta').click();
  await wait(2000);
  const amo = S.orders.find((o) => o.amo && o.status === 'pending');
  ok('Market closed: the order waits as an AMO, nothing fills', !!amo && !relPos() && S.toasts.some((t) => /^AMO placed/.test(t.title)), `${amo ? 'AMO pending' : 'no AMO'} · ${relPos() ? 'FILLED' : 'flat'}`);
  S.market.status = 'open';
  await until(() => relPos(), 6000);
  ok('When the market opens, the AMO goes and fills', !!relPos() && !!amo && amo.status === 'executed', relPos() ? `${relPos().openQty} @ ${relPos().avg}` : 'not filled');
  await wait(1500);
  // 4 · MTF blocks the margin the window showed (value ÷ 4.43), not the full value
  applyScene('plan'); S.clock.speed = 1;
  await until(freshCTA, 4000);
  set((st) => { st.ow.product = 'MTF'; if (st.ow.riskPick) st.ow.qty = null; });
  await until(() => S.ow && S.ow.product === 'MTF' && /^Buy/.test((($('.ow .ow-cta') || {}).textContent || '').trim()), 3000);
  const rr = resolve(S.ow), before = eng.marginUsed();
  $('.ow-cta').click();
  await until(() => relPos(), 5000); await wait(1200);
  const added = eng.marginUsed() - before;
  ok('MTF blocks the margin the window showed, not the full value', Math.abs(added - rr.margin) <= 2 && rr.margin < rr.value * 0.5, `window ₹${rr.margin} · blocked ₹${Math.round(added)} · value ₹${Math.round(rr.value)}`);
  await wait(800);
  applyScene('analyse'); await wait(300); // leave a neutral screen: the next test must not click this chart's tags
}

export async function run(which) {
  window.addEventListener('error', (e) => { out.push(`PAGE ERROR ${e.message} @ ${(e.filename || '').split('/').pop()}:${e.lineno}:${e.colno}`); show(); });
  window.addEventListener('unhandledrejection', (e) => { out.push(`PAGE REJECTION ${e.reason && e.reason.stack ? e.reason.stack.split('\n').slice(0, 3).join(' | ') : e.reason}`); show(); });
  const ce = console.error.bind(console);
  console.error = (...a) => { out.push('CONSOLE ERROR ' + a.map((x) => (x && x.stack ? x.stack.split('\n').slice(0, 4).join(' | ') : String(x))).join(' ')); show(); ce(...a); };
  try {
    if (which === '1' || which === 'fixes') await fixes();
    if (which === '1' || which === 'bugs') await bugs();
    if (which === '1' || which === 'tags') await tags();
    if (which === '1' || which === 'toggle') await toggle();
    if (which === '1' || which === 'gtt') await gtt();
    if (which === '1' || which === 'trail') await trail();
    out.push('DONE');
  } catch (e) { out.push('ERROR ' + (e && e.stack ? e.stack : e)); }
  show();
}
