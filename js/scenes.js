// Scenes = the Figma frames, reproduced as live state. ?scene=<id> freezes the clock (for QA screenshots);
// the demo panel jumps to the same moment and keeps the market running.
import { S, set, emit, nextId } from './store.js';
import { initState, toast, log, startStory, go } from './engine.js';
import { T } from './data.js';

export const SCENES = [
  { id: 'spot', label: '01 Spot · Home' },
  { id: 'analyse', label: '02 Analyse · Stock' },
  { id: 'plan', label: '03 Plan · Order window' },
  { id: 'execute', label: '04 Execute · Filled' },
  { id: 'monitor', label: '05 Monitor · Positions' },
  { id: 'adjust', label: '06 Adjust · SL to cost' },
  { id: 'exit', label: '07 Exit · Target hit' },
  { id: 'search', label: '01a ⌘K search' },
  { id: 'rowmenu', label: '01b Row menu' },
  { id: 'sticky', label: '02b Sticky header' },
  { id: 'depth', label: '03a Depth card' },
  { id: 'gtt', label: '03g GTT order' },
  { id: 'gttcreated', label: '03gc GTT created' },
  { id: 'trailing', label: '03t Trailing SL and TP' },
  { id: 'windowclosed', label: '04b Window closed' },
  { id: 'posmenu', label: '05a Position menu' },
  { id: 'editsl', label: '05b Edit SL & Target' },
];

function setLtp(sym, ltp, bid, ask) {
  const q = S.quotes[sym];
  q.ltp = ltp; q.bid = bid ?? +(ltp - 0.10).toFixed(2); q.ask = ask ?? +(ltp + 0.10).toFixed(2); q.flash = null;
  q.high = Math.max(q.high, ltp); q.bse = +(ltp - 0.05).toFixed(2);
}

/** Adds Arjun's RELIANCE trade as booked at 10:41:23 */
function bookReliance({ slAtCost = false, closed = false } = {}) {
  const p = { id: 'p-rel', sym: 'RELIANCE', side: 'BUY', qty: 130, openQty: 130, avg: 1240.50, product: 'MIS', exch: 'NSE', openedAt: T(10, 41, 23), realised: 0,
    sl: { price: slAtCost ? 1240.50 : 1225.20, type: 'SL-M', status: 'live' }, target: { price: 1271.10, status: 'live' }, plannedRisk: 1989 };
  S.positions.unshift(p);
  log('arrow-up-right', 'Bought 130 RELIANCE at ₹1,240.50', 'Market · Intraday · ₹0.10 above LTP', 'flat', T(10, 41, 23));
  log('shield-check', 'Stop Loss and Target placed', 'RELIANCE SL-M 1,225.20 · Target 1,271.10 · When one hits, the other cancels', 'flat', T(10, 41, 24));
  if (slAtCost) log('pencil', 'SL moved to cost · RELIANCE', 'SL-M 1,225.20 → 1,240.50 · If All SLs Hit is now +₹816', 'flat', T(11, 6, 10));
  if (closed) {
    p.openQty = 0; p.lastQty = 130; p.exitPrice = 1271.10; p.closedAt = T(11, 31, 47); p.exitHow = 'target'; p.realised = 3978;
    p.sl.status = 'cancelled'; p.target.status = 'filled';
    log('check-circle', 'Target hit · RELIANCE +₹3,978', 'Sold 130 at ₹1,271.10 · SL order cancelled', 'up', T(11, 31, 47));
  }
  // keep the activity newest-first like Figma
  S.activity.sort((a, b) => b.t - a.t);
  return p;
}

export function applyScene(id, { freeze = false } = {}) {
  const keepDemo = S.ui ? S.ui.demo : false;
  initState();
  S.ui.demo = keepDemo && !freeze;
  S.frozen = freeze;
  S.clock.speed = 1;
  const at = (h, m, s) => { S.clock.t = T(h, m, s); };
  switch (id) {
    case 'spot': at(10, 41, 8); S.route = { page: 'home', sym: 'RELIANCE' }; S.ui.hoverRow = 'RELIANCE'; break;
    case 'search': at(10, 41, 8); S.route = { page: 'home', sym: 'RELIANCE' }; S.ui.search = { open: true, q: 'reli', sel: 0 }; S.ui.focusSearch = true; break;
    case 'rowmenu': at(10, 41, 8); S.route = { page: 'home', sym: 'RELIANCE' }; S.ui.hoverRow = 'RELIANCE'; S.ui.pendingMenu = { kind: 'watchlist', sym: 'RELIANCE', x: 283, y: 445 }; break;
    case 'analyse': at(10, 41, 15); S.route = { page: 'stock', sym: 'RELIANCE' }; S.ui.buyTip = true; break;
    case 'sticky': at(10, 41, 15); S.route = { page: 'stock', sym: 'RELIANCE' }; S.ui.scrollTo = 658; break;
    case 'plan': at(10, 41, 22); S.route = { page: 'stock', sym: 'RELIANCE' }; S.ui.pendingOW = { sym: 'RELIANCE', side: 'BUY' }; break;
    case 'depth': at(10, 41, 22); S.route = { page: 'stock', sym: 'RELIANCE' }; S.ui.pendingOW = { sym: 'RELIANCE', side: 'BUY', depthOpen: true }; break;
    case 'gtt': at(10, 41, 22); S.route = { page: 'stock', sym: 'RELIANCE' }; S.ui.pendingOW = { sym: 'RELIANCE', side: 'BUY', orderType: 'GTT' }; break;
    case 'trailing': at(10, 41, 22); S.route = { page: 'stock', sym: 'RELIANCE' }; S.ui.pendingOW = { sym: 'RELIANCE', side: 'BUY', trailSL: 2, trailTgt: 4 }; break;
    case 'gttcreated': {
      at(10, 41, 24); S.route = { page: 'stock', sym: 'RELIANCE' };
      S.gtts.unshift({ id: 'g-rel', sym: 'RELIANCE', side: 'BUY', exch: 'NSE', product: 'CNC', qty: 160, trigger: 1246.60, entry: 1246.60, sl: 1234.10, target: 1271.60, risk: 2000, status: 'active', created: T(10, 41, 24) });
      log('timer', 'GTT created · RELIANCE', 'Buy 160 when it reaches ₹1,246.60 · SL 1,234.10 and Target 1,271.60 as one OCO · valid 1 year', 'flat', T(10, 41, 24));
      toast({ id: 'gtt', type: 'success', title: 'GTT created · RELIANCE', text: 'Buy 160 when the price reaches ₹1,246.60. SL 1,234.10 and Target 1,271.60 then go as one OCO. Valid till 18 Dec 2027.', ms: 8000,
        actions: [{ label: 'Cancel GTT', run: () => import('./engine.js').then((m) => m.cancelGTT('g-rel')) }] });
      S.toasts[0].left = 8000 * 0.62;
      break;
    }
    case 'execute':
    case 'windowclosed': {
      at(10, 41, id === 'execute' ? 24 : 27); S.route = { page: 'stock', sym: 'RELIANCE' };
      bookReliance();
      if (id === 'execute') {
        toast({ id: 'exec', type: 'success', title: 'Buy 130 RELIANCE executed at ₹1,240.50', text: 'SL ₹1,225.20 and Target ₹1,271.10 are live. If one hits, the other cancels.', ms: 8000,
          actions: [{ label: 'Edit SL & Target', run: () => window.__openEdit?.('p-rel') }, { label: 'View Position', run: () => go('positions') }] });
        S.toasts[0].left = 8000 * 0.62;
      }
      if (!freeze) startStory();
      break;
    }
    case 'monitor':
    case 'posmenu':
    case 'editsl': {
      at(10, 58, id === 'monitor' ? 40 : id === 'posmenu' ? 42 : 45); S.route = { page: 'positions', sym: 'RELIANCE' };
      bookReliance(); setLtp('RELIANCE', 1256.20, 1256.10, 1256.30); S.quotes.RELIANCE.vwap = 1228.40;
      if (id === 'posmenu') S.ui.pendingMenu = { kind: 'position', posId: 'p-rel', x: 1185, y: 396 };
      if (id === 'editsl') S.ui.pendingEdit = { posId: 'p-rel', sl: 1240.50, slPick: 'At Cost' };
      S.ui.story = 'running';
      break;
    }
    case 'adjust': {
      at(11, 6, 10); S.route = { page: 'positions', sym: 'RELIANCE' };
      bookReliance({ slAtCost: true }); setLtp('RELIANCE', 1259.30, 1259.20, 1259.40);
      S.undo = { posId: 'p-rel', sl: 1225.20, tid: 'slcost' };
      toast({ id: 'slcost', type: 'info', title: 'SL moved to cost', text: 'If all SLs hit, you end today at +₹816. It was −₹1,173.', ms: 10000, actions: [{ label: 'Undo', icon: 'undo', run: () => import('./engine.js').then((m) => m.undoSL('slcost')) }] });
      S.toasts[0].left = 10000 * 0.62;
      S.ui.story = 'running';
      break;
    }
    case 'exit': {
      at(11, 32, 5); S.route = { page: 'positions', sym: 'RELIANCE' };
      bookReliance({ slAtCost: true, closed: true }); setLtp('RELIANCE', 1270.60, 1270.50, 1270.70);
      toast({ id: 'tgt', type: 'success', title: 'Target hit · +₹3,978', text: 'Sold 130 RELIANCE at ₹1,271.10. The SL order was cancelled.', ms: 10000 });
      S.toasts[0].left = 10000 * 0.62;
      S.ui.story = 'running';
      break;
    }
    case 'limit': {
      at(13, 42, 10); S.route = { page: 'positions', sym: 'RELIANCE' };
      const mk = (sym, side, qty, avg, exit, pnl, t) => ({ id: nextId('p'), sym, side, qty, openQty: 0, lastQty: qty, avg, product: 'MIS', exch: 'NSE', openedAt: t - 1800, closedAt: t, exitPrice: exit, exitHow: 'sl', realised: pnl, sl: { price: exit, status: 'filled' }, target: null });
      S.positions.unshift(mk('RELIANCE', 'BUY', 130, 1240.50, 1225.20, -1989, T(10, 52)), mk('BEL', 'BUY', 600, 414.20, 408.85, -3210, T(11, 40)), mk('ETERNAL', 'BUY', 500, 410.10, 404.35, -2875, T(12, 31)), mk('HDFCBANK', 'BUY', 600, 866.20, 861.45, -2850, T(13, 42)));
      setLtp('INFY', 1069.25, 1069.20, 1069.30);
      S.activity.unshift({ t: T(13, 42, 10), ic: 'lock', tone: 'down', title: 'Daily loss limit reached', sub: 'Day P&L −₹10,027 · new orders paused till Monday · exits still work' });
      S.demo.nearLimit = true;
      break;
    }
    case 'squareoff': {
      at(15, 5, 2); S.route = { page: 'positions', sym: 'RELIANCE' };
      S.ui.squareOff = true;
      break;
    }
    default: break;
  }
  emit();
  if (!freeze && id !== 'limit' && id !== 'squareoff' && S.clock.t > T(10, 41, 30)) S.clock.speed = 1;
  try { history.replaceState(null, '', location.pathname + location.search + `#/${S.route.page}${S.route.page === 'stock' ? '/' + S.route.sym : ''}`); } catch (e) {}
}
