// Home (01 Spot). Geometry, type and colour follow qa/spec/01-spot.txt.
// Left column 660: Today's Alerts, Market Pulse, Trade on Exchanges, Trading Tools, More for You.
// Right column 400: Open Positions, Market Movers, Sectors Today, Latest News, Corporate Actions.
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import { S, set, emit } from '../store.js';
import { html, Icon, Ill, Logo, Kbd, tipOn, tipOff } from '../ui.js';
import { num, snum, inr, sinr, spct, cx, tone } from '../format.js';
import { ALERTS, MOVERS, MOVER_NAMES, PULSE, EXCHANGES, EXCHANGE_LINKS, TOOLS, SECTORS, HOME_NEWS, HOME_CORP, PORTFOLIO, INSTRUMENTS } from '../data.js';
import { dayPnl, worstCase, lossUsedPct, fundsAvailable, openPositions, posPnl, posPnlPct, slOutcome, go, toast, chg, chgPct } from '../engine.js';
import { PF_FILTERS, ALERT_TABS, SECTOR_BREADTH, NEWS_ALL, MOVER_INDEX, SHORTCUTS, FOOTER_LINKS, PULSE_DEST } from './home-data.js';

// ------------------------------------------------------------------ helpers
const MASK = '••••';
const hidden = () => !!S.ui.hide;
/** money value, masked when the eye is off */
const money = (s) => (hidden() ? MASK : s);
/** tone class unless masked (a green mask would still leak the sign) */
const mtone = (v) => (hidden() ? 'mask' : tone(v));

/** props for a clickable non-button element (rows that contain buttons) */
const press = (fn) => ({
  role: 'button', tabIndex: 0, onClick: fn,
  onKeyDown: (e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); fn(e); } },
});
const stop = (fn) => (e) => { e.stopPropagation(); fn(e); };
const soon = (name) => () => window.__soon?.(name);
const nameOf = (sym) => MOVER_NAMES[sym] || INSTRUMENTS[sym]?.name || sym;

function Pills({ items, value, onPick }) {
  return html`
    <div class="pills">
      ${items.map(([label, count]) => html`
        <button key=${label} class=${cx('pill', value === label && 'on')} onClick=${() => onPick(label)}>
          <span class="hc">${label}</span>${count != null ? html`<span class="count"><span class="hc">${count}</span></span>` : null}
        </button>`)}
    </div>`;
}

function EyeOff() {
  return html`<svg class="ic" viewBox="0 0 24 24" width="16" height="16" fill="none" aria-hidden="true"><g stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M10.73 5.08A10.74 10.74 0 0 1 21.94 11.65a1 1 0 0 1 0 .7 10.75 10.75 0 0 1-1.44 2.49" /><path d="M14.08 14.16a3 3 0 0 1-4.24-4.24" /><path d="M17.48 17.5a10.75 10.75 0 0 1-15.42-5.15 1 1 0 0 1 0-.7 10.75 10.75 0 0 1 4.45-5.14" /><path d="M2 2l20 20" /></g></svg>`;
}

// ------------------------------------------------------------------ Your Portfolio
function AmountBox() {
  const digits = S.ui.homeAmt ?? '25000';
  const shown = digits ? num(+digits, 0) : '';
  const onInput = (e) => {
    const el = e.currentTarget;
    const before = el.value.slice(0, el.selectionStart ?? el.value.length).replace(/\D/g, '').length;
    const d = el.value.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, 9);
    const f = d ? num(+d, 0) : '';
    el.value = f;
    let i = 0, seen = 0;
    while (i < f.length && seen < Math.min(before, d.length)) { if (/\d/.test(f[i])) seen++; i++; }
    try { el.setSelectionRange(i, i); } catch (err) {}
    set((s) => { s.ui.homeAmt = d; });
  };
  const add = () => {
    const amt = +(S.ui.homeAmt ?? '25000');
    if (!amt) return;
    set((s) => { s.funds.added += amt; });
    toast({ type: 'success', title: `${inr(amt)} added via UPI`, text: `Margin Available is now ${inr(fundsAvailable())}. It is ready for your next order.`, ms: 5000 });
  };
  return html`
    <div class="h-fund">
      <label class="h-amt"><span class="cur hc">₹</span><input value=${shown} inputmode="numeric" spellcheck="false" autocomplete="off" aria-label="Amount to add"
        onInput=${onInput} onKeyDown=${(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} /></label>
      <button class=${cx('btn s btn-primary', !+digits && 'disabled')} onClick=${add}><${Icon} n="plus" s=${14} /><span class="hc">Add Funds</span></button>
    </div>`;
}

function Portfolio() {
  const P = PORTFOLIO;
  const overall = P.cur - P.inv;
  const wc = worstCase();
  const dp = dayPnl();
  const used = lossUsedPct(wc);
  const hid = hidden();
  const stats = [
    ['Investment', inr(P.inv), ''],
    ['Current Value', inr(P.cur), ''],
    ['Overall P&L', `${sinr(overall)} (${spct((overall / P.inv) * 100)})`, mtone(overall)],
    ['Holdings Today', `${sinr(P.dayChg)} (${spct(P.dayChgPct)})`, mtone(P.dayChg)],
  ];
  const openRules = (e) => {
    // anchor to the "Loss Limit" label itself (the button carries 6/4px of hover padding)
    const r = (e.currentTarget.querySelector('.l') || e.currentTarget).getBoundingClientRect();
    const x = Math.min(Math.round(r.left), window.innerWidth - 320 - 8);
    set((s) => { s.ui.rulesOpen = { x, y: Math.round(r.bottom + 10) }; s.ui.rulesDraft = null; s.ui.tip = null; });
  };
  const toggle = () => set((s) => { s.ui.hide = !s.ui.hide; s.ui.tip = null; });
  return html`
    <section class="hw h-portfolio">
      <div class="w-title">
        <h2>Your Portfolio</h2>
        <${Pills} items=${PF_FILTERS} value=${S.ui.pfFilter || 'All'} onPick=${(f) => set((s) => { s.ui.pfFilter = f; })} />
      </div>
      <div class="h-card">
        <div class="h-pf-body">
          <div class="h-pf-stats">
            ${stats.map(([l, v, t]) => html`
              <div class="h-stat" key=${l}><span class="l">${l}</span><span class=${cx('v', t)}>${money(v)}</span></div>`)}
            <button class="icon-btn h-eye" aria-label=${hid ? 'Show values' : 'Hide values'} aria-pressed=${hid}
              onClick=${toggle} onMouseEnter=${tipOn(hid ? 'Show values' : 'Hide values')} onMouseLeave=${tipOff}>
              ${hid ? html`<${EyeOff} />` : html`<${Icon} n="eye" />`}
            </button>
          </div>
        </div>
        <div class="h-strip">
          <div class="h-si"><span class="l hc">Day P&L</span><span class=${cx('v hc', mtone(dp))}>${money(sinr(dp))}</span></div>
          <div class="h-si" onMouseEnter=${wc.unknown ? tipOn(`${wc.unknown} has no stop-loss, so the worst case is open`) : null} onMouseLeave=${wc.unknown ? tipOff : null}>
            <span class="l hc">If All SLs Hit</span>
            ${wc.unknown ? html`<span class="v hc amber">Unknown</span>` : wc.pending ? html`<span class="v hc t3">Placing SL…</span>` : html`<span class=${cx('v hc', mtone(wc.v))}>${money(sinr(wc.v))}</span>`}
          </div>
          <button class="h-si h-loss" onClick=${openRules} aria-label="Loss limit, edit risk rules">
            <span class="l hc">Loss Limit</span>
            <span class="h-meter"><i class=${used >= 80 ? 'hot' : ''} style=${`width:${wc.unknown ? 0 : used}%`}></i></span>
            <span class="v hc">${wc.unknown ? 'Unknown' : `${used}% of ${inr(S.rules.dailyLimit)}`}</span>
          </button>
          <span class="h-sdiv"></span>
          <div class="h-si"><span class="l hc">Margin Available</span><span class=${cx('v hc', hid && 'mask')}>${money(inr(fundsAvailable()))}</span></div>
          <${AmountBox} />
        </div>
      </div>
    </section>`;
}

// ------------------------------------------------------------------ Today's Alerts
function alertDist(a) {
  const m = /₹([\d,]+(?:\.\d+)?)/.exec(a.ref || '');
  const q = S.quotes[a.sym];
  if (!m || !q) return a.pct;
  const lvl = +m[1].replace(/,/g, '');
  return ((q.ltp - lvl) / lvl) * 100;
}

function AlertRow({ a }) {
  const rest = a.title.startsWith(a.sym) ? a.title.slice(a.sym.length) : ' ' + a.title;
  const d = alertDist(a);
  return html`
    <div class=${cx('h-al h-click', a.fresh && 'fresh')} ...${press(() => go('stock', a.sym))}>
      <${Logo} sym=${a.sym} />
      <div class="h-al-text">
        <div class="t"><b>${a.sym}</b>${rest}</div>
        <div class="s">${a.sub}</div>
      </div>
      <div class="h-al-since"><span class=${cx('d', tone(d))}>${spct(d)}</span><span class="lv">${a.ref}</span></div>
      ${a.fresh ? html`
        <div class="h-al-act">
          <button class="btn s btn-secondary" onClick=${stop(() => go('stock', a.sym))}><span class="hc">Open</span></button>
          <button class="btn s btn-buy" onClick=${stop(() => window.__openOW?.(a.sym, 'BUY'))}><span class="hc">Buy</span><${Kbd} k="B" tone="on-color" /></button>
        </div>` : null}
      <span class="h-al-time hc">${a.time}</span>
    </div>`;
}

function Alerts() {
  const tab = ALERT_TABS.find((t) => t.id === S.ui.alertFilter) || ALERT_TABS[0];
  const list = ALERTS.filter(tab.test);
  const items = ALERT_TABS.map((t) => [t.id, t.count ? ALERTS.length : null]);
  return html`
    <section class="hw h-alerts">
      <div class="w-title">
        <h2>Today’s Alerts</h2>
        <${Pills} items=${items} value=${tab.id} onPick=${(f) => set((s) => { s.ui.alertFilter = f; })} />
      </div>
      <div class="h-card">
        <div class="h-list">
          ${list.length ? list.map((a) => html`<${AlertRow} a=${a} key=${a.sym + a.time} />`) : html`
            <div class="h-empty"><${Icon} n="bell" s=${20} cls="t3" /><div class="md fs14">Nothing here yet</div><div class="fs12 t2">${tab.empty}</div></div>`}
        </div>
        <div class="h-foot">
          <button class="link pad" onClick=${() => window.__alertFor?.('RELIANCE')}><${Icon} n="plus" /><span class="hc">New Alert</span></button>
          <button class="link" onClick=${soon('Alerts')}><span class="hc">All Alerts</span><${Icon} n="chevron-right" /></button>
        </div>
      </div>
    </section>`;
}

// ------------------------------------------------------------------ Market Pulse
function Pulse() {
  return html`
    <section class="hw h-pulse-w">
      <div class="w-title"><h2>Market Pulse</h2><span class="h-meta hc">FII/DII as of 17 Dec</span></div>
      <div class="h-card">
        <div class="h-grid">
          ${PULSE.map((row, i) => html`
            <div class="h-gr pulse" key=${i}>
              ${row.map((p) => html`
                <div class="h-pulse h-click" key=${p.l} ...${press(soon(PULSE_DEST[p.l] || p.l))}>
                  <div class="n">${p.l}</div>
                  <div class="vl"><span class="v hc">${p.v}</span><span class=${cx('c hc', p.t)}>${p.s}</span></div>
                </div>`)}
            </div>`)}
        </div>
      </div>
    </section>`;
}

// ------------------------------------------------------------------ Trade on Exchanges / Trading Tools
function Tile({ it, run }) {
  return html`
    <button class="h-tile" onClick=${run}>
      <${Ill} n=${it.ill} />
      <span class="tx"><span class="tl">${it.t}</span><span class="ts">${it.s}</span></span>
    </button>`;
}
function TileGrid({ items, runFor }) {
  const rows = [items.slice(0, 3), items.slice(3, 6)];
  return html`
    <div class="h-grid">
      ${rows.map((r, i) => html`<div class="h-gr tiles" key=${i}>${r.map((it) => html`<${Tile} it=${it} run=${runFor(it)} key=${it.t} />`)}</div>`)}
    </div>`;
}

function Exchanges() {
  const runFor = (it) => (it.t === 'Equity' ? () => go('stock', 'RELIANCE') : soon(it.t));
  return html`
    <section class="hw">
      <div class="w-title"><h2>Trade on Exchanges</h2></div>
      <div class="h-card">
        <${TileGrid} items=${EXCHANGES} runFor=${runFor} />
        <div class="h-links">
          ${EXCHANGE_LINKS.map((l) => html`
            <button class="h-lk" key=${l.t} onClick=${soon(l.t === 'Pledge for Margin' ? 'Pledge' : l.t)}>
              <${Ill} n=${l.ill} />
              <span class="tl hc">${l.t}</span>
              ${l.tag ? html`<span class="tag s brand"><span class="hc">${l.tag}</span></span>` : null}
              <span class="ts">${l.t === 'Pledge for Margin' ? `Get margin on your holdings worth ${money(inr(PORTFOLIO.cur))}` : l.s}</span>
              <${Icon} n="chevron-right" />
            </button>`)}
        </div>
      </div>
    </section>`;
}

function Tools() {
  const items = TOOLS.map((t) => (t.ill === 'sizer' ? { ...t, s: `Find qty for ${inr(S.rules.risk)} risk` } : t));
  const runFor = (it) => ({
    alerts: () => window.__alertFor?.('RELIANCE'),
    sizer: () => window.__openOW?.('RELIANCE', 'BUY'),
    gttoco: () => window.__openOW?.('RELIANCE', 'BUY', { product: 'CNC' }),
  }[it.ill] || soon(it.t));
  return html`
    <section class="hw">
      <div class="w-title"><h2>Trading Tools</h2></div>
      <div class="h-card"><${TileGrid} items=${items} runFor=${runFor} /></div>
    </section>`;
}

// ------------------------------------------------------------------ More for You
function MoreForYou() {
  const openKeys = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    const w = 288, h = 36 + SHORTCUTS.length * 32 + 20;
    let y = r.bottom + 8;
    if (y + h > window.innerHeight - 8) y = Math.max(8, r.top - h - 8);
    set((s) => { s.ui.homeKeys = { x: Math.round(Math.min(r.left, window.innerWidth - w - 8)), y: Math.round(y) }; s.ui.tip = null; });
  };
  return html`
    <section class="hw">
      <div class="w-title"><h2>More for You</h2></div>
      <div class="h-card h-promo">
        <div class="tx">
          <div class="tl">Keyboard Shortcuts</div>
          <div class="ds">Press B to buy, S to sell and ⌘K to search. Trade without the mouse.</div>
          <div class="ac"><button class="btn s btn-secondary" onClick=${openKeys}><span class="hc">See Shortcuts</span></button></div>
        </div>
        <${Ill} n="hotkeys" s=${64} />
      </div>
    </section>`;
}

function KeysPop() {
  const k = S.ui.homeKeys;
  useEffect(() => {
    if (!k) return undefined;
    const close = () => set((s) => { s.ui.homeKeys = null; });
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', onKey);
    window.addEventListener('scroll', close, { passive: true });
    window.addEventListener('resize', close);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('scroll', close); window.removeEventListener('resize', close); };
  }, [!!k]);
  if (!k) return null;
  const close = () => set((s) => { s.ui.homeKeys = null; s.ui.tip = null; });
  return html`
    <div class="menu-catch" onMouseDown=${close}></div>
    <div class="pop h-keys" role="dialog" aria-label="Keyboard shortcuts" style=${`left:${k.x}px; top:${k.y}px`} onMouseDown=${(e) => e.stopPropagation()}>
      <div class="h-keys-head"><span class="md fs14 grow">Keyboard Shortcuts</span>
        <button class="icon-btn" aria-label="Close" onClick=${close} onMouseEnter=${tipOn('Close', 'Esc')} onMouseLeave=${tipOff}><${Icon} n="x" /></button></div>
      ${SHORTCUTS.map(([key, label]) => html`<div class="h-keys-row" key=${key}><span class="fs14 grow">${label}</span><${Kbd} k=${key} /></div>`)}
    </div>`;
}

// ------------------------------------------------------------------ Open Positions
function PositionCard({ p }) {
  const q = S.quotes[p.sym];
  const pnl = posPnl(p);
  const risk = slOutcome(p);
  const sl = p.sl && p.sl.status !== 'cancelled' ? p.sl : null;
  const st = !sl ? null : sl.status === 'failed' ? ['rejected', 'Not placed'] : sl.status === 'live' ? ['live', 'Live'] : ['pending', 'Pending'];
  return html`
    <div class="h-pos h-click" ...${press(() => go('positions'))}>
      <div class="h-pos-top">
        <div class="h-pos-name"><${Logo} sym=${p.sym} /><span class="sym hc">${p.sym}</span><span class="tag brand"><span class="hc">${p.product === 'MIS' ? 'Intraday' : 'Delivery'}</span></span></div>
        <span class=${cx('h-pos-pnl hc', mtone(pnl))}>${money(sinr(pnl))}</span>
      </div>
      <div class="h-pos-meta">
        <span class="m">${p.side === 'SELL' ? '−' : ''}${p.openQty} × ₹${num(p.avg)} · LTP ₹${num(q.ltp)}</span>
        <span class=${cx('p hc', tone(pnl))}>${spct(posPnlPct(p))}</span>
      </div>
      <div class="h-sl">
        ${sl ? html`<span class="tx">${sl.type || 'SL-M'} ₹${num(sl.price)} · ${risk == null ? 'not placed' : `${money(sinr(risk))} if hit`}</span>` : html`<span class="tx">No stop-loss · If All SLs Hit can’t count it</span>`}
        ${st ? html`<span class=${'status ' + st[0]}><span class="hc">${st[1]}</span></span>` : html`<span class="status rejected"><span class="hc">No SL</span></span>`}
      </div>
    </div>`;
}

function Positions() {
  const open = openPositions();
  return html`
    <section class="hw">
      <div class="w-title"><h2>Open Positions</h2><button class="link" onClick=${() => go('positions')}><span class="hc">All Positions</span><${Icon} n="chevron-right" /></button></div>
      <div class="h-card">
        ${open.length ? open.map((p) => html`<${PositionCard} p=${p} key=${p.id} />`) : html`
          <div class="h-empty"><${Icon} n="layers" s=${20} cls="t3" /><div class="md fs14">No open positions</div><div class="fs12 t2">Trades you take today show here with their stop-loss.</div></div>`}
      </div>
    </section>`;
}

// ------------------------------------------------------------------ Market Movers
function moverList(tab, index) {
  const members = MOVER_INDEX[index];
  if (!members) {
    // curated NIFTY 50 order from data.js, but a live gainer never sits under Losers (or the reverse)
    const list = MOVERS[tab] || [];
    if (tab === 'Gainers') return list.filter((s) => chgPct(s) > 0);
    if (tab === 'Losers') return list.filter((s) => chgPct(s) < 0);
    return list;
  }
  const live = members.filter((s) => S.quotes[s]);
  if (tab === 'Gainers') return live.filter((s) => chgPct(s) > 0).sort((a, b) => chgPct(b) - chgPct(a)).slice(0, 5);
  if (tab === 'Losers') return live.filter((s) => chgPct(s) < 0).sort((a, b) => chgPct(a) - chgPct(b)).slice(0, 5);
  const curated = (MOVERS[tab] || []).filter((s) => members.includes(s));
  return curated.length ? curated : live.slice(0, 5);
}

function Movers() {
  const tab = S.ui.moversTab || 'Gainers';
  const index = S.ui.moversIndex || 'NIFTY 50';
  const list = moverList(tab, index);
  const pickIndex = (e) => {
    e.stopPropagation();
    const r = e.currentTarget.getBoundingClientRect();
    const names = Object.keys(MOVER_INDEX);
    const w = 180;
    set((s) => {
      s.ui.menu = { x: Math.round(r.right - w), y: Math.round(r.bottom + 4), w, sel: names.indexOf(index), anchor: 'h-movers',
        items: names.map((n) => ({ label: n, run: () => set((t) => { t.ui.moversIndex = n; }) })) };
      s.ui.tip = null;
    });
  };
  const menuOpen = S.ui.menu?.anchor === 'h-movers';
  return html`
    <section class="hw">
      <div class="w-title"><h2>Market Movers</h2>
        <button class=${cx('h-chip', menuOpen && 'on')} onMouseDown=${(e) => e.stopPropagation()} onClick=${pickIndex} aria-haspopup="menu"><span class="hc">${index}</span><${Icon} n="chevron-down" s=${14} /></button></div>
      <div class="h-card">
        <div class="h-mv-tabs"><${Pills} items=${Object.keys(MOVERS).map((k) => [k])} value=${tab} onPick=${(t) => set((s) => { s.ui.moversTab = t; })} /></div>
        <div class="h-mv-list">
          ${list.length ? list.map((sym) => {
            const q = S.quotes[sym];
            const c = chg(sym);
            return html`
              <div class="h-mv h-click" key=${sym} ...${press(() => go('stock', sym))}>
                <${Logo} sym=${sym} />
                <span class="nm">${nameOf(sym)}</span>
                <span class="pr"><span class="p hc">${num(q.ltp)}</span><span class=${cx('c hc', tone(c))}>${snum(c)} (${spct(chgPct(sym))})</span></span>
              </div>`;
          }) : html`<div class="h-empty"><div class="md fs14">No ${tab.toLowerCase()} in ${index} right now</div></div>`}
        </div>
        <div class="h-mv-foot"><button class="hc" onClick=${soon('Market Movers')}>See All ${index} Movers</button></div>
      </div>
    </section>`;
}

// ------------------------------------------------------------------ Sectors Today
function Sectors() {
  const rows = [];
  for (let i = 0; i < SECTORS.length; i += 2) rows.push(SECTORS.slice(i, i + 2));
  const open = (x) => () => (INSTRUMENTS[x.s] ? go('stock', x.s) : window.__soon?.(`${x.n} sector`));
  return html`
    <section class="hw">
      <div class="w-title"><h2>Sectors Today</h2></div>
      <div class="h-card h-sec">
        ${rows.map((r, i) => html`
          <div class="h-sec-row" key=${i}>
            ${r.map((x) => {
              const [adv, dec, aw, dw] = SECTOR_BREADTH[x.n] || [1, 1, 79, 80];
              const tint = Math.abs(x.p) >= 0.75 ? (x.p > 0 ? 'tint-up' : 'tint-down') : '';
              return html`
                <button class=${cx('h-sc', tint)} key=${x.n} onClick=${open(x)}
                  onMouseEnter=${tipOn(`${x.n} · ${adv} advancing, ${dec} declining · led by ${x.s}`)} onMouseLeave=${tipOff}>
                  <span class="h-sc-top"><span class="n hc">${x.n}</span><span class=${cx('c hc', tone(x.p))}>${spct(x.p)}</span></span>
                  <span class="h-sc-lead"><span class="s hc">${x.s}</span><span class=${cx('c hc', tone(x.sp))}>${spct(x.sp)}</span></span>
                  <span class="h-br"><i class="a" style=${`flex:${aw} 1 0`}></i><i class="d" style=${`flex:${dw} 1 0`}></i></span>
                </button>`;
            })}
          </div>`)}
      </div>
    </section>`;
}

// ------------------------------------------------------------------ Latest News
function News() {
  const tab = S.ui.newsTab === 'All' ? 'All' : 'Watchlist';
  const list = tab === 'All' ? NEWS_ALL : HOME_NEWS;
  return html`
    <section class="hw">
      <div class="w-title"><h2>Latest News</h2><${Pills} items=${[['Watchlist'], ['All']]} value=${tab} onPick=${(t) => set((s) => { s.ui.newsTab = t; })} /></div>
      <div class="h-card h-nw-list">
        ${list.map((n) => html`
          <div class="h-nw h-click" key=${n.t} ...${press(n.sym ? () => go('stock', n.sym) : soon('News'))}>
            ${n.sym ? html`<${Logo} sym=${n.sym} />` : html`<span class="slogo h-src"><${Icon} n="newspaper" /></span>`}
            <div class="tx">
              <div class="hd">${n.t}</div>
              <div class="mt">
                ${n.sym ? html`<span class="s hc">${n.sym}</span><span class=${cx('c hc', tone(chgPct(n.sym)))}>${spct(chgPct(n.sym))}</span>` : html`<span class="s hc">${n.src}</span>`}
                <span class="a hc">· ${n.ago}</span>
              </div>
            </div>
          </div>`)}
      </div>
    </section>`;
}

// ------------------------------------------------------------------ Corporate Actions
function Corporate() {
  return html`
    <section class="hw">
      <div class="w-title"><h2>Corporate Actions</h2><button class="link" onClick=${soon('Corporate Actions')}><span class="hc">See All</span><${Icon} n="chevron-right" /></button></div>
      <div class="h-card h-ca-list">
        ${HOME_CORP.map((c) => html`
          <div class="h-ca h-click" key=${c.sym} ...${press(() => (INSTRUMENTS[c.sym] ? go('stock', c.sym) : window.__soon?.('Corporate Actions')))}>
            <span class="h-date"><span class="d hc">${c.d}</span><span class="m hc">${c.m}</span></span>
            <${Logo} sym=${c.sym} />
            <span class="nm">${c.n}</span>
            <span class="ev hc">${c.e}</span>
          </div>`)}
      </div>
    </section>`;
}

// ------------------------------------------------------------------ footer
function Footer() {
  const legal = (n) => () => toast({ type: 'info', title: `${n} opens on hdfcsky.com`, text: 'Legal pages open in a new tab in the product.', ms: 3500 });
  return html`
    <footer class="h-footer">
      <div class="dis">Investments in the securities market are subject to market risks. Read all related documents carefully before investing.</div>
      <div class="lr">
        <div class="lk">${FOOTER_LINKS.map((n) => html`<button class="hc" key=${n} onClick=${legal(n)}>${n}</button>`)}</div>
        <span class="cr hc">© 2026 HDFC Securities Ltd.</span>
      </div>
    </footer>`;
}

// ------------------------------------------------------------------ hug widths
// Figma sizes every hug-width text box to a whole pixel (it rounds the measured width up), and
// auto-layout chains (the strip, pills, meta lines) inherit that. Chrome keeps fractional widths,
// so each `.hc` box gets width = ceil(natural width). Re-measured only when its text or font changes.
let fontEpoch = 0;
if (typeof document !== 'undefined' && document.fonts) {
  const bump = () => { fontEpoch++; emit(); };
  document.fonts.ready.then(bump);
  document.fonts.addEventListener?.('loadingdone', bump);
}
function ceilHugs(root) {
  if (!root) return;
  const todo = [];
  for (const el of root.querySelectorAll('.hc')) {
    const par = el.parentNode;
    const key = `${fontEpoch}|${el.textContent}|${el.className}|${par?.className || ''}|${par?.parentNode?.className || ''}`;
    if (el.__hc !== key) todo.push([el, key]);
  }
  if (!todo.length) return;
  for (const [el] of todo) el.style.width = '';
  const ws = todo.map(([el]) => el.getBoundingClientRect().width);
  todo.forEach(([el, key], i) => {
    el.__hc = key;
    if (ws[i] > 0) el.style.width = `${Math.ceil(ws[i] - 0.01) + (FIGMA_WIDER[el.textContent] || 0)}px`;
  });
}
// Strings Figma measures a hair (≈0.03px) wider than Chrome, so its rounding lands one pixel further.
const FIGMA_WIDER = { 'Terms of Use': 1, '+0.92%': 1, 'See All NIFTY 50 Movers': 1 };

// ------------------------------------------------------------------ page
export function HomePage() {
  const ref = useRef();
  useLayoutEffect(() => { ceilHugs(ref.current); });
  return html`
    <main class="main home" ref=${ref}>
      <${Portfolio} />
      <div class="h-cols">
        <div class="h-col-l">
          <${Alerts} />
          <${Pulse} />
          <${Exchanges} />
          <${Tools} />
          <${MoreForYou} />
        </div>
        <div class="h-col-r">
          <${Positions} />
          <${Movers} />
          <${Sectors} />
          <${News} />
          <${Corporate} />
        </div>
      </div>
      <${Footer} />
      <${KeysPop} />
    </main>`;
}
