// App chrome: top nav, index strip, watchlist panel, ⌘K search, toasts.
import { useEffect, useRef, useState } from 'preact/hooks';
import { S, set } from './store.js';
import { html, Icon, Trend, Logo, Kbd, tipOn, tipOff, openMenu } from './ui.js';
import { num, snum, spct, cx, tone } from './format.js';
import { WATCHLISTS, INSTRUMENTS, SEARCH_EXTRA, SEARCH_LETTER, SEARCH_RANK } from './data.js';
import { go, chg, chgPct, dismiss } from './engine.js';

// ------------------------------------------------------------------ top nav
const NAV = ['Home', 'Positions', 'Orders', 'Portfolio', 'Funds'];
const TOOLS = ['Charts', 'Option Chain', 'Scanners', 'News'];
export function TopNav() {
  const page = S.route.page;
  const n = S.nifty;
  const open = S.market.status === 'open';
  return html`
    <div class="topnav">
      <div class="tn-left">
        <button class="tn-logo" onClick=${() => go('home')} aria-label="HDFC Sky home"><img src="assets/logos/hdfc-sky.png" alt="" /></button>
        <span class="vdiv"></span>
        <button class="pinned" tabindex="-1">
          <span class="sb fs12">NIFTY 50</span>
          <span class="md fs12 t2 num">${num(n.v)}</span>
          <span class=${'md fs12 num ' + tone(n.c)}>${snum(n.c)} (${spct(n.p)})</span>
          <${Trend} v=${n.c} />
          <${Icon} n="chevron-down" s=${14} cls="t3" />
        </button>
      </div>
      <nav class="tn-nav">
        ${NAV.map((l) => html`<button class=${cx('navi', page === l.toLowerCase() && 'on')} onClick=${() => go(l.toLowerCase())}>${l}</button>`)}
      </nav>
      <div class="tn-right">
        ${TOOLS.map((l) => html`<button class="navi" onClick=${() => l === 'Charts' ? go('stock', S.route.sym || 'RELIANCE') : null}>${l}</button>`)}
        <span class="vdiv"></span>
        <span class="mstatus"><i class=${open ? 'live' : 'closed'}></i>${open ? 'Market Open' : 'Market Closed'}</span>
        <button class="icon-btn m" aria-label="Notifications"><${Icon} n="bell" s=${18} /></button>
        <button class="avatar">AM</button>
      </div>
    </div>`;
}

export function IndexStrip() {
  const [paused, setPaused] = useState(false);
  return html`
    <div class="istrip">
      <div class=${cx('indices', paused && 'paused')}>
        <div class=${cx('itrack', S.frozen && 'still')}>
          ${[0, 1].map((copy) => S.indices.map((x) => html`
            <span class="iitem" aria-hidden=${copy ? 'true' : null}><span class="sb fs12">${x.id}</span><span class="md fs12 t2 num">${num(x.v)}</span><span class=${'md fs12 num ' + tone(x.c)}>${snum(x.c)} (${spct(x.p)})</span><${Trend} v=${x.c} /></span>
            <span class="idiv"></span>`))}
        </div>
        <div class="ifade"></div>
      </div>
      <div class="icontrols">
        <button class="icon-btn" onClick=${() => setPaused(!paused)} onMouseEnter=${tipOn(paused ? 'Resume ticker' : 'Pause ticker', null, 'bottom')} onMouseLeave=${tipOff}>${paused ? html`<svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M5 3.5v9l7-4.5z"/></svg>` : html`<${Icon} n="pause" />`}</button>
        <button class="icon-btn"><${Icon} n="more" /></button>
      </div>
    </div>`;
}

// ------------------------------------------------------------------ watchlist
function rowActions(sym) {
  return [
    { icon: 'bell', label: 'Set Alert', key: 'A', run: () => window.__alertFor?.(sym) },
    { icon: 'depth', label: 'Market Depth', key: 'D', run: () => { go('stock', sym); setTimeout(() => document.getElementById('depth')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 60); } },
    { icon: 'option-chain', label: 'Option Chain', key: 'O', run: () => window.__soon?.('Option Chain') },
    { icon: 'target', label: 'Create GTT / OCO', key: 'G', run: () => window.__openOW?.(sym, 'BUY', { product: 'CNC' }) },
    { icon: 'note', label: 'Add Note', key: 'N', run: () => window.__soon?.('Notes') },
    { icon: 'bookmark', label: 'Add to Watchlist', chevron: true, run: () => {} },
    { sep: true },
    { icon: 'x', label: 'Remove from Momentum', danger: true, run: () => set((s) => { for (const g of WATCHLISTS[0].groups) g.syms = g.syms.filter((x) => x !== sym); }) },
  ];
}

function WRow({ sym, sel }) {
  const q = S.quotes[sym];
  const c = chg(sym), p = chgPct(sym);
  const hover = S.ui.hoverRow === sym || S.ui.menu?.anchor === sym;
  const flash = q.flash && performance.now() - q.flashAt < 600 ? 'flash-' + q.flash : '';
  const openOW = (side) => (e) => { e.stopPropagation(); window.__openOW?.(sym, side); };
  return html`
    <div class=${cx('wrow', (hover || sel) && 'hl')} onMouseEnter=${() => set((s) => { s.ui.hoverRow = sym; })} onMouseLeave=${() => set((s) => { if (s.ui.hoverRow === sym) s.ui.hoverRow = null; })}
      onClick=${() => go('stock', sym)} onContextMenu=${(e) => openMenu(e, rowActions(sym), { anchor: sym })} data-sym=${sym}>
      ${c < 0 ? html`<i class="marker"></i>` : null}
      <div class="wl-info">
        <div class="row" style="gap:6px"><span class="md fs14">${sym}</span>${INSTRUMENTS[sym]?.alert ? html`<span class="walert" onMouseEnter=${tipOn('Alert at ₹1,237 · hit 10:41')} onMouseLeave=${tipOff}><${Icon} n="bell" s=${13} /></span>` : null}</div>
        <div class="fs10 t3 wl-ex">NSE</div>
      </div>
      ${hover ? html`
        <div class="wl-actions" onClick=${(e) => e.stopPropagation()}>
          <button class="ra buy" onClick=${openOW('BUY')} onMouseEnter=${tipOn('Buy', 'B')} onMouseLeave=${tipOff}>B</button>
          <button class="ra sell" onClick=${openOW('SELL')} onMouseEnter=${tipOn('Sell', 'S')} onMouseLeave=${tipOff}>S</button>
          <button class="ra" onClick=${() => go('stock', sym)} onMouseEnter=${tipOn('Chart', 'C')} onMouseLeave=${tipOff}><${Icon} n="candles" /></button>
          <button class="ra" onClick=${() => rowActions(sym)[1].run()} onMouseEnter=${tipOn('Market Depth', 'D')} onMouseLeave=${tipOff}><${Icon} n="depth" /></button>
          <button class="ra" onClick=${() => window.__soon?.('Option Chain')} onMouseEnter=${tipOn('Option Chain', 'O')} onMouseLeave=${tipOff}><${Icon} n="option-chain" /></button>
          <button class="ra" onClick=${(e) => openMenu(e, rowActions(sym), { anchor: sym })} onMouseEnter=${tipOn('More')} onMouseLeave=${tipOff}><${Icon} n="more" /></button>
        </div>` : html`
        <div class="wl-price">
          <div class="row" style="gap:4px; justify-content:flex-end"><span class=${cx('md fs14 num', flash)}>${num(q.ltp)}</span><${Trend} v=${c} /></div>
          <div class=${'md fs12 num ' + tone(c)}>${snum(c)} (${spct(p)})</div>
        </div>`}
    </div>`;
}

export function WatchlistPanel() {
  const wl = WATCHLISTS[S.ui.watchlist];
  useEffect(() => {
    const pm = S.ui.pendingMenu;
    if (pm && pm.kind === 'watchlist') {
      S.ui.pendingMenu = null;
      set((s) => { s.ui.menu = { x: pm.x, y: pm.y, items: rowActions(pm.sym), w: 216, anchor: pm.sym, sel: 1 }; });
    }
  });
  const sortKey = S.ui.sort;
  const asc = S.ui.sortDir === 'asc';
  const sortSyms = (syms) => {
    let up; // ascending order for the key
    if (sortKey === 'Name') up = [...syms].sort();
    else if (sortKey === 'LTP') up = [...syms].sort((a, b) => S.quotes[a].ltp - S.quotes[b].ltp);
    else up = [...syms].reverse(); // LTP % keeps the curated (descending) order shown in Figma, stable while you look
    return asc ? up : up.reverse();
  };
  return html`
    <aside class="wpanel">
      <${SearchBox} />
      <div class="wcard">
        <div class="wh">
          <${Icon} n="bookmark" cls="brand" />
          <span class="md fs14 grow">${wl.name}</span>
          <button class="icon-btn s16"><${Icon} n="chevron-down" /></button>
        </div>
        <div class="wtabs">
          ${WATCHLISTS.map((w, i) => html`<button class=${cx('wtab', S.ui.watchlist === i && 'on')} onClick=${() => set((s) => { s.ui.watchlist = i; })} onMouseEnter=${tipOn(w.name)} onMouseLeave=${tipOff}>${w.id}</button>`)}
        </div>
        <div class="wrows">
          ${wl.groups.map((g) => html`
            <div class="wsec" onClick=${() => set((s) => { s.ui.collapsed[g.name] = !s.ui.collapsed[g.name]; })}>
              <span class="md fs12 t2">${g.name}</span><span class="fs12 t3">(${g.syms.length})</span><span class="grow"></span>
              <${Icon} n=${S.ui.collapsed[g.name] ? 'chevron-down' : 'chevron-up'} cls="t3" />
            </div>
            ${S.ui.collapsed[g.name] ? null : sortSyms(g.syms).map((sym) => html`<${WRow} sym=${sym} key=${sym} sel=${S.route.page === 'stock' && S.route.sym === sym && false} />`)}
            ${!g.syms.length ? html`<div class="wempty"><${Icon} n="bookmark" s=${20} cls="t3" /><div class="md fs14">${wl.name} has no instruments yet</div><div class="fs12 t2">Search with ⌘K to add one.</div></div>` : null}
          `)}
        </div>
        <div class="wfoot">
          ${['Name', 'LTP', 'LTP %', 'Color'].map((k, i) => html`
            ${i ? html`<span class="fdiv"></span>` : null}
            <button class=${cx('fs12', sortKey === k ? 'md brand' : 't3')} onClick=${() => set((s) => { if (s.ui.sort === k) s.ui.sortDir = s.ui.sortDir === 'asc' ? 'desc' : 'asc'; else { s.ui.sort = k; s.ui.sortDir = k === 'Name' ? 'asc' : 'desc'; } })}
              aria-label=${sortKey === k ? `Sorted by ${k}, ${asc ? 'ascending' : 'descending'}` : `Sort by ${k}`}>${k}${sortKey === k ? html`<svg class="sdir" width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style=${asc ? 'transform:rotate(180deg)' : ''}><path d="M6 2.5v7M3 6.5l3 3 3-3"/></svg>` : null}</button>`)}
          <span class="grow"></span>
          <button class="t3"><${Icon} n="external" /></button>
          <button class="t3"><${Icon} n="more" /></button>
        </div>
      </div>
    </aside>`;
}

// ------------------------------------------------------------------ ⌘K search
const UNIVERSE = () => {
  const base = Object.entries(INSTRUMENTS).map(([sym, i]) => ({ sym, name: i.name, sub: `${sym} · NSE`, exch: 'NSE' }));
  return [...base, ...SEARCH_EXTRA];
};
function fuzzy(q, list) {
  q = q.trim().toLowerCase();
  if (!q) return [];
  const exact = list.filter((x) => x.sym.toLowerCase().startsWith(q) || x.name.toLowerCase().startsWith(q) || x.name.toLowerCase().includes(' ' + q));
  const rank = (x) => SEARCH_RANK[x.sym + '|' + (x.exch || '')] ?? 10;
  if (exact.length) return exact.sort((a, b) => rank(a) - rank(b));
  // typo tolerance: "relaince" → RELIANCE
  const score = (s) => { s = s.toLowerCase(); let m = 0; for (const ch of q) if (s.includes(ch)) m++; return m / Math.max(q.length, 1) - Math.abs(s.length - q.length) * 0.02; };
  return list.map((x) => ({ x, s: Math.max(score(x.sym), score(x.name.split(' ')[0])) })).filter((o) => o.s > 0.8).sort((a, b) => b.s - a.s).slice(0, 2).map((o) => ({ ...o.x, fuzzy: true }));
}

export function SearchBox() {
  const ref = useRef();
  const st = S.ui.search;
  useEffect(() => {
    window.__focusSearch = () => { ref.current?.focus(); set((s) => { s.ui.search.open = true; }); };
    if (S.ui.focusSearch) { S.ui.focusSearch = false; ref.current?.focus(); }
  }, []);
  const results = fuzzy(st.q, UNIVERSE()).slice(0, 5);
  const top = results[0];
  const quick = top && !top.fuzzy ? top.sym.replace('-FUT', '') : top ? top.sym : null;
  const actions = quick && INSTRUMENTS[quick] ? [
    { k: 'B', icon: 'zap', label: 'Buy', hint: `${quick === 'RELIANCE' ? 130 : sizeHint(quick, 'BUY')} qty at ₹2,000 risk`, run: () => window.__openOW?.(quick, 'BUY') },
    { k: 'S', icon: 'arrow-down-right', label: 'Sell', hint: `${quick === 'RELIANCE' ? 161 : sizeHint(quick, 'SELL')} qty at ₹2,000 risk`, run: () => window.__openOW?.(quick, 'SELL') },
    { k: 'A', icon: 'bell', label: 'Set Price Alert', hint: 'Price or % move', run: () => window.__alertFor?.(quick) },
  ] : [];
  const items = [...results.map((r) => ({ type: 'r', r })), ...actions.map((a) => ({ type: 'a', a }))];
  const sel = Math.min(st.sel, Math.max(0, items.length - 1));
  const close = () => { set((s) => { s.ui.search = { open: false, q: '', sel: 0 }; }); ref.current?.blur(); };
  const pick = (it) => {
    if (!it) return;
    if (it.type === 'a') { close(); it.a.run(); return; }
    const sym = it.r.sym.replace('-FUT', '');
    close(); go('stock', INSTRUMENTS[sym] ? sym : 'RELIANCE');
  };
  const onKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    if (e.key === 'ArrowDown') { e.preventDefault(); set((s) => { s.ui.search.sel = Math.min(items.length - 1, sel + 1); }); }
    if (e.key === 'ArrowUp') { e.preventDefault(); set((s) => { s.ui.search.sel = Math.max(0, sel - 1); }); }
    if (e.key === 'Enter') { e.preventDefault(); pick(items[sel]); }
    if (st.q && (e.key === 'b' || e.key === 'B') && e.shiftKey) { e.preventDefault(); actions[0]?.run(); close(); }
  };
  return html`
    <div class="sbox-wrap">
      <label class=${cx('sbox', st.open && 'focus')}>
        <${Icon} n="search" cls="t3" />
        <input ref=${ref} value=${st.q} placeholder="Search stocks, F&O, indices" spellcheck="false" autocomplete="off"
          onFocus=${() => set((s) => { s.ui.search.open = true; })}
          onBlur=${() => setTimeout(() => set((s) => { if (document.activeElement !== ref.current) s.ui.search.open = false; }), 120)}
          onInput=${(e) => set((s) => { s.ui.search.q = e.currentTarget.value; s.ui.search.sel = 0; })} onKeyDown=${onKey} />
        ${st.q ? html`<button class="t3" onMouseDown=${(e) => { e.preventDefault(); set((s) => { s.ui.search.q = ''; }); }}><${Icon} n="x" /></button>` : html`<${Kbd} k="⌘K" />`}
      </label>
      ${st.open && st.q ? html`
        <div class="sdrop" onMouseDown=${(e) => e.preventDefault()}>
          <div class="sfilters"><span class="pill on">All</span><span class="pill">Stocks</span><span class="pill">F&O</span><span class="pill">Indices</span></div>
          <div class="slist">
            ${results.length && results[0].fuzzy ? html`<div class="sgroup">No match for “${st.q}” · Did you mean</div>` : html`<div class="sgroup">Instruments</div>`}
            ${!results.length ? html`<div class="snone fs12 t2">Nothing matches “${st.q}”. Try a symbol like RELIANCE.</div>` : null}
            ${results.map((r, i) => {
              const sym = r.sym.replace('-FUT', '');
              const q = S.quotes[sym];
              const ltp = r.ltp ?? (r.exch === 'BSE' ? q?.bse : q?.ltp);
              const pc = r.chg ?? (q ? ((ltp - q.prev) / q.prev) * 100 : 0);
              const on = sel === i;
              return html`
                <div class=${cx('sres', on && 'on')} onMouseEnter=${() => set((s) => { s.ui.search.sel = i; })} onClick=${() => pick({ type: 'r', r })}>
                  <${Logo} sym=${r.logo || sym} letter=${r.letter || SEARCH_LETTER[sym]} />
                  <div class="grow"><div class="md fs14 ellipsis">${r.name}</div><div class="fs12 t3">${r.sub}</div></div>
                  ${on && INSTRUMENTS[sym] && r.exch !== 'BSE' && !r.ltp ? html`
                    <div class="row" style="gap:4px" onClick=${(e) => e.stopPropagation()}>
                      <button class="ra buy" onClick=${() => { close(); window.__openOW?.(sym, 'BUY'); }}>B</button>
                      <button class="ra sell" onClick=${() => { close(); window.__openOW?.(sym, 'SELL'); }}>S</button>
                      <button class="ra" onClick=${() => { close(); go('stock', sym); }}><${Icon} n="candles" /></button>
                      <button class="ra"><${Icon} n="plus" /></button>
                    </div>` : html`
                    <div class="sq"><div class="md fs14 num">${num(ltp)}</div><div class=${'fs12 num ' + tone(pc)}>${spct(pc)}</div></div>`}
                </div>`;
            })}
            ${actions.length ? html`<div class="sdiv"><i></i></div><div class="sgroup">Quick Trade · ${quick}</div>` : null}
            ${actions.map((a, j) => { const i = results.length + j; return html`
              <div class=${cx('sact', sel === i && 'on')} onMouseEnter=${() => set((s) => { s.ui.search.sel = i; })} onClick=${() => pick({ type: 'a', a })}>
                <span class="sact-ic"><${Icon} n=${a.icon} s=${14} /></span><span class="md fs14">${a.label}</span><span class="grow fs12 t3" style="text-align:right">${a.hint}</span><${Kbd} k=${a.k} />
              </div>`; })}
          </div>
          <div class="sfoot"><${Kbd} k="↑↓" /><span>Move</span><${Kbd} k="↵" /><span>Open</span><${Kbd} k="Esc" /><span>Close</span></div>
        </div>` : null}
    </div>`;
}
function sizeHint(sym, side) {
  const q = S.quotes[sym];
  const stop = q.ltp * 0.01;
  return Math.max(1, Math.floor(S.rules.risk / stop));
}

// ------------------------------------------------------------------ toasts
export function Toasts() {
  return html`
    <div class="toasts">
      ${S.toasts.map((t) => {
        const ic = t.type === 'success' ? 'check-circle' : t.type === 'danger' ? 'alert' : t.type === 'alert' ? (t.icon || 'bell') : (t.icon || 'info');
        const pct = t.ms ? Math.max(0, t.left / t.ms) : 0;
        return html`
          <div class=${cx('toast', t.type, t.leaving && 'leaving')} key=${t.id}
            onMouseEnter=${() => { t.paused = true; }} onMouseLeave=${() => { t.paused = false; }}>
            <i class="band"></i>
            <span class="t-ic"><${Icon} n=${ic} /></span>
            <div class="t-body">
              <div class="t-title">${t.title}</div>
              ${t.text ? html`<div class="t-text">${t.text}</div>` : null}
              ${t.actions && t.actions.length ? html`<div class="t-actions">${t.actions.map((a) => html`
                <button class=${cx('btn s', a.primary ? 'btn-primary' : 'btn-secondary')} onClick=${() => { a.run(); }}>${a.icon ? html`<${Icon} n=${a.icon} s=${14} />` : null}${a.label}${a.key ? html`<${Kbd} k=${a.key} />` : null}</button>`)}</div>` : null}
            </div>
            ${t.sticky ? null : html`<button class="icon-btn t-close" onClick=${() => dismiss(t.id)} aria-label="Dismiss"><${Icon} n="x" /></button>`}
            ${t.ms ? html`<div class="timer"><i style=${`width:${(pct * 100).toFixed(2)}%`}></i></div>` : null}
          </div>`;
      })}
    </div>`;
}
