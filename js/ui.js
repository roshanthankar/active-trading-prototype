// Shared UI atoms.
import { h } from 'preact';
import htm from 'htm';
import { ICONS, ILLUSTRATIONS } from './icons-data.js';
import { LOGO, hasLogo, INSTRUMENTS } from './data.js';
import { S, set } from './store.js';

export const html = htm.bind(h);

export function Icon({ n, s = 16, cls = '', style = '' }) {
  const ic = ICONS[n];
  if (!ic) return null;
  return html`<svg class=${'ic ' + cls} viewBox=${ic.vb} width=${s} height=${s} style=${style} fill="none" aria-hidden="true" dangerouslySetInnerHTML=${{ __html: ic.d }}></svg>`;
}
export function Ill({ n, s = 40 }) {
  const ic = ILLUSTRATIONS[n];
  if (!ic) return null;
  return html`<svg viewBox=${ic.vb} width=${s} height=${s} fill="none" aria-hidden="true" dangerouslySetInnerHTML=${{ __html: ic.d }}></svg>`;
}

/** 10px trend arrow used next to prices (↗ / ↘) */
export function Trend({ v, s = 10 }) {
  if (!v) return null;
  return html`<span class=${'trend ' + (v > 0 ? 'up' : 'down')}><${Icon} n=${v > 0 ? 'trend-up' : 'trend-down'} s=${s} /></span>`;
}

export function Logo({ sym, size = '', letter }) {
  const base = (sym || '').replace('-FUT', '');
  if (hasLogo(base)) return html`<span class=${'slogo ' + size}><img src=${LOGO(base)} alt="" draggable="false" /></span>`;
  const l = letter || (INSTRUMENTS[base]?.name || base || '?')[0];
  return html`<span class=${'slogo letter ' + size}>${l}</span>`;
}

export function Kbd({ k, tone = '' }) {
  return html`<span class=${'kbd ' + tone}>${k}</span>`;
}

/** Hover tooltip: attach with onMouseEnter={tipOn(e, text, key)} */
export function tipOn(text, key, place = 'top') {
  return (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    set((s) => { s.ui.tip = { text, key, r: { x: r.left, y: r.top, w: r.width, h: r.height }, place }; });
  };
}
export const tipOff = () => set((s) => { s.ui.tip = null; });

export function Tip() {
  const t = S.ui.tip;
  if (!t) return null;
  const style = t.place === 'bottom'
    ? `left:${Math.round(t.r.x + t.r.w / 2)}px; top:${Math.round(t.r.y + t.r.h + 8)}px; transform: translateX(-50%);`
    : t.place === 'below-right'
      ? `right:${Math.round(window.innerWidth - (t.r.x + t.r.w))}px; top:${Math.round(t.r.y + t.r.h + 8)}px;`
      : `left:${Math.round(t.r.x + t.r.w / 2)}px; top:${Math.round(t.r.y - 8)}px; transform: translate(-50%, -100%);`;
  return html`<div class="tip" style=${style}>${t.text}${t.key ? html`<${Kbd} k=${t.key} tone="on-color" />` : null}</div>`;
}

/** Menu host. A menu is { x, y, items: [{icon,label,key,run,danger,chevron}] , w } */
export function Menu() {
  const m = S.ui.menu;
  if (!m) return null;
  const close = () => set((s) => { s.ui.menu = null; });
  return html`
    <div class="menu-catch" onMouseDown=${close} onContextMenu=${(e) => { e.preventDefault(); close(); }}></div>
    <div class="menu" style=${`left:${m.x}px; top:${m.y}px; ${m.w ? 'width:' + m.w + 'px;' : ''}`} onMouseDown=${(e) => e.stopPropagation()}>
      ${m.items.map((it, i) => it.sep ? html`<div class="sep" key=${'s' + i}></div>` : html`
        <button class=${'mi' + (it.danger ? ' danger' : '') + (m.sel === i ? ' on' : '')} key=${i}
          onClick=${() => { close(); it.run && it.run(); }}>
          ${it.icon ? html`<${Icon} n=${it.icon} />` : null}
          <span class="lbl">${it.label}</span>
          ${it.key ? html`<${Kbd} k=${it.key} />` : null}
          ${it.chevron ? html`<${Icon} n="chevron-right" />` : null}
        </button>`)}
    </div>`;
}
export function openMenu(e, items, opts = {}) {
  e.preventDefault(); e.stopPropagation();
  const r = e.currentTarget.getBoundingClientRect();
  const w = opts.w || 216;
  let x = opts.alignRight ? r.right - w : r.left;
  let y = r.bottom + 4;
  const hgt = items.length * 32 + 10;
  if (y + hgt > window.innerHeight - 8) y = Math.max(8, r.top - hgt - 4);
  if (x + w > window.innerWidth - 8) x = window.innerWidth - w - 8;
  set((s) => { s.ui.menu = { x: Math.round(x), y: Math.round(y), items, w, anchor: opts.anchor }; s.ui.tip = null; });
}
