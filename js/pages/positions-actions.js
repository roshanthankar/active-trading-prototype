// Position row actions: the ⋯ menu (05a), its keyboard shortcuts, and Intraday ⇄ Delivery conversion.
import { S, set } from '../store.js';
import { inr } from '../format.js';
import { go, toast, log, marginOf, fundsAvailable } from '../engine.js';

/** Menu items exactly as 05a: Edit SL and Target E · Add More B · Convert to Delivery C · View Chart V · Market Depth D · Create Alert A */
export function posMenuItems(p) {
  return [
    { icon: 'pencil', label: 'Edit SL and Target', key: 'E', run: () => window.__openEdit?.(p.id) },
    { icon: 'plus', label: 'Add More', key: 'B', run: () => window.__openOW?.(p.sym, p.side) },
    { icon: 'repeat', label: p.product === 'MIS' ? 'Convert to Delivery' : 'Convert to Intraday', key: 'C', run: () => convertProduct(p.id) },
    { icon: 'candles', label: 'View Chart', key: 'V', run: () => go('stock', p.sym) },
    { icon: 'depth', label: 'Market Depth', key: 'D', run: () => { go('stock', p.sym); setTimeout(() => document.getElementById('depth')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 60); } },
    { icon: 'bell', label: 'Create Alert', key: 'A', run: () => window.__alertFor?.(p.sym) },
  ];
}

export const isPosMenu = (m) => !!m && S.positions.some((p) => p.id === m.anchor);

/** Capture-phase keydown: shortcuts and arrow keys while a position menu is open */
export function menuKey(e) {
  const m = S.ui.menu;
  if (!isPosMenu(m) || e.metaKey || e.ctrlKey || e.altKey) return;
  const items = m.items;
  const stop = () => { e.preventDefault(); e.stopPropagation(); };
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    stop();
    const n = items.length;
    const cur = typeof m.sel === 'number' ? m.sel : e.key === 'ArrowDown' ? -1 : n;
    let i = cur;
    do { i = (i + (e.key === 'ArrowDown' ? 1 : -1) + n) % n; } while (items[i].sep && i !== cur);
    set((s) => { s.ui.menu = { ...m, sel: i }; });
    return;
  }
  if (e.key === 'Enter' && typeof m.sel === 'number') {
    stop();
    const it = items[m.sel];
    set((s) => { s.ui.menu = null; });
    it?.run?.();
    return;
  }
  const k = e.key.length === 1 ? e.key.toUpperCase() : '';
  const it = k && items.find((x) => x.key === k);
  if (it) {
    stop();
    set((s) => { s.ui.menu = null; });
    it.run();
  }
}

/** Intraday ⇄ Delivery. Delivery blocks the full value, so it needs the margin difference free. */
export function convertProduct(id) {
  const p = S.positions.find((x) => x.id === id);
  if (!p || p.openQty === 0) return;
  const to = p.product === 'MIS' ? 'CNC' : 'MIS';
  const value = p.avg * p.openQty;
  const before = marginOf(p);
  const after = to === 'CNC' ? value : value / (S.quotes[p.sym]?.mis || 5);
  const extra = after - before;
  if (extra > fundsAvailable() + 0.5) {
    toast({ type: 'danger', title: `Not enough margin to convert ${p.sym}`, text: `Delivery blocks ${inr(after)}, ${inr(extra)} more than now. You have ${inr(fundsAvailable())} free. Nothing changed.`, ms: 8000 });
    return;
  }
  const word = to === 'CNC' ? 'Delivery' : 'Intraday';
  set(() => {
    p.product = to;
    log('repeat', `Converted ${p.sym} ${p.openQty} to ${word}`, `${to === 'CNC' ? 'No 15:15 square-off' : 'Squares off at 15:15'} · margin ${inr(before)} → ${inr(after)}`);
  });
  toast({ type: 'success', title: `${p.sym} ${p.openQty} is now ${word}`,
    text: to === 'CNC' ? `It won’t square off at 15:15. Margin blocked is ${inr(after)}, up from ${inr(before)}. SL and Target stay live.` : `It squares off at 15:15. Margin blocked is ${inr(after)}.`, ms: 6000 });
}
