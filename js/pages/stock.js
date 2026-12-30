// Stock page (02 Analyse / 02b Sticky / 04 Execute): stock header + risk strip, compact sticky header, page tabs,
// chart card slot (js/chart.js), AI summary, then the two content columns and the company columns.
import { Component } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { S, set, emit } from '../store.js';
import { html, Icon, Logo, Kbd, tipOn, tipOff } from '../ui.js';
import { inr, sinr, snum, spct, cx, tone, hm, hms } from '../format.js';
import { dayPnl, worstCase, lossUsedPct, position, posPnl, go } from '../engine.js';
import * as D from './stock-data.js';
import {
  Price, Fx, fitText, MarketDepth, MarketsToday, Technicals, Notes, FnoSnapshot, CorporateActions, LatestNews,
  Fundamentals, Peers, Analysts, Shareholding, About, PageFooter,
} from './stock-sections.js';

// ------------------------------------------------------------------ chart card (built in js/chart.js)
// Loaded lazily so a missing or broken chart module can never take the stock page down with it.
let ChartCard = null;
import('../chart.js').then((m) => { ChartCard = typeof m.ChartCard === 'function' ? m.ChartCard : null; emit(); }).catch(() => {});

class ChartSlot extends Component {
  componentDidCatch(err) { console.warn('ChartCard failed to render', err); this.setState({ err: true }); }
  render({ sym }, st) {
    if (!ChartCard || st.err) return html`<div class="sp-chart-ph"><span class="fs12 t3">Chart</span></div>`;
    return html`<${ChartCard} sym=${sym} />`;
  }
}

// ------------------------------------------------------------------ geometry
const APP_HEAD = 104; // sticky top nav + index strip
const COMPACT_TABS_Y = 160; // where the compact header's tabs sit (02b)
const SECTION_Y = 212; // a section title lands 16px under the 196px compact header

const TABS = [
  { k: 'Overview' }, { k: 'Charts', to: 'sp-chart' }, { k: 'Technicals', to: 'sp-tech' }, { k: 'Option Chain', soon: true },
  { k: 'Futures', soon: true }, { k: 'Financials', to: 'sp-fund' }, { k: 'News', to: 'sp-news', count: true }, { k: 'Events', to: 'sp-corp' },
];
let tabLockUntil = 0;

function scrollToSection(t, tabsEl) {
  if (t.soon) { window.__soon?.(t.k); return; }
  tabLockUntil = performance.now() + 1400;
  set((s) => { s.ui.stockTab = t.k; });
  if (!t.to) { window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
  const el = document.getElementById(t.to);
  if (!el) return;
  // never stop short of the point where the compact header takes over, so the section never hides under it
  const minY = tabsEl ? tabsEl.getBoundingClientRect().top + window.scrollY + 8 - COMPACT_TABS_Y + 1 : 0;
  window.scrollTo({ top: Math.max(el.getBoundingClientRect().top + window.scrollY - SECTION_Y, minY), behavior: 'smooth' });
}

function Tabs({ sym, tabsRef, compact }) {
  const on = 'Overview'; // tabs are static in this prototype
  const news = D.newsOf(sym).fresh;
  return html`
    <div class=${cx('sp-tabs', compact && 'c')} ref=${tabsRef}>
      ${TABS.map((t) => html`
        <button class=${cx('pill sp-tab', on === t.k && 'sel')} tabindex="-1">
          <${Fx}>${t.k}<//>${t.count && news ? html`<span class="count"><${Fx}>${news}<//></span>` : null}
        </button>`)}
    </div>`;
}

// ------------------------------------------------------------------ risk numbers
function RiskItems({ wc, used }) {
  const dp = dayPnl();
  return html`
    <span class="sp-rk"><span class="sp-fx">Day P&L</span><span class=${'sp-fx v ' + tone(Math.round(dp))}>${sinr(dp)}</span></span>
    <span class="sp-rk"><span class="sp-fx">If All SLs Hit</span>${wc.unknown
      ? html`<span class="sp-fx v down">Unknown</span>`
      : wc.pending ? html`<span class="sp-fx v t3">Placing SL…</span>`
      : html`<span class=${'sp-fx v ' + tone(wc.v)}>${sinr(wc.v)}</span>`}</span>
    <span class="sp-rk ll"><span class="sp-fx">Loss Limit</span><span class="sp-meter"><i style=${`width:${wc.unknown ? 0 : used}%`}></i></span><span class="sp-fx v">${wc.unknown ? 'Unknown' : `${used}% of ${inr(S.rules.dailyLimit)}`}</span></span>`;
}

function PositionItems({ p }) {
  const pnl = posPnl(p);
  const leg = (x) => (!x && p.protecting ? html`<span class="sp-fx v t3">Placing…</span>` : !x || x.status === 'failed' ? html`<span class="sp-fx v down">Not placed</span>` : html`<span class="sp-fx v">${inr(x.price, 2)}</span>`);
  return html`
    <span class="sp-pos">
      <span class="sp-rk"><span class="sp-fx">Position</span><span class="sp-fx v">${p.side === 'BUY' ? 'Buy' : 'Sell'} ${p.openQty} @ ${inr(p.avg, 2)}</span></span>
      <span class="sp-rk"><span class="sp-fx">P&L</span><span class=${'sp-fx v ' + tone(Math.round(pnl))}>${sinr(pnl)}</span></span>
      <span class="sp-rk"><span class="sp-fx">SL</span>${leg(p.sl)}</span>
      <span class="sp-rk"><span class="sp-fx">Target</span>${p.target || p.protecting ? leg(p.target) : html`<span class="sp-fx v t3">None</span>`}</span>
    </span>`;
}

// ------------------------------------------------------------------ live status
function FeedStatus() {
  const m = S.market;
  if (m.feed === 'paused') {
    const since = m.pausedAt ?? S.clock.t;
    const secs = 12 + Math.max(0, Math.floor(S.clock.t - since));
    return html`<span class="sp-status paused"><i></i>Paused ${secs} s · last tick ${hms(since)}</span>`;
  }
  if (m.status === 'closed') return html`<span class="sp-status closed"><i></i>Market closed</span>`;
  return html`<span class=${cx('sp-status', !S.frozen && 'pulse')}><i></i>Live</span>`;
}

// ------------------------------------------------------------------ page
export function StockPage() {
  const sym = S.route.sym;
  const tabsRef = useRef();
  const mainRef = useRef();
  const [compact, setCompact] = useState(false);
  const [hoverTip, setHoverTip] = useState(null);
  const wasCompact = useRef(false);

  // compact header: appears once the in-flow tabs reach the compact header's tab row (seamless hand-over)
  useEffect(() => {
    let raf = 0;
    const check = () => {
      raf = 0;
      const el = tabsRef.current;
      if (!el) return;
      const on = el.getBoundingClientRect().top + 8 <= COMPACT_TABS_Y + 0.5;
      setCompact((v) => (v === on ? v : on));
      if (wasCompact.current && !on && S.ui.tip) tipOff(); // its buttons just hid under the cursor
      wasCompact.current = on;
      if (window.scrollY < 8 && S.ui.stockTab !== 'Overview' && performance.now() > tabLockUntil) set((s) => { s.ui.stockTab = 'Overview'; });
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(check); };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    check();
    return () => { window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onScroll); if (raf) cancelAnimationFrame(raf); };
  }, []);

  // Scenes ask for a scroll position as the Figma frame's Body offset (02b: Body.y = −658). The body starts under
  // the 104px app header, so the window scrolls 104px further to put every element where the frame has it.
  useEffect(() => {
    if (typeof S.ui.scrollTo !== 'number') return;
    const y = S.ui.scrollTo + APP_HEAD;
    S.ui.scrollTo = null;
    window.scrollTo(0, y);
    const el = tabsRef.current;
    if (el) setCompact(el.getBoundingClientRect().top + 8 <= COMPACT_TABS_Y + 0.5);
  });

  useEffect(() => { if (S.ui.stockTab !== 'Overview') set((s) => { s.ui.stockTab = 'Overview'; }); }, []);
  useLayoutEffect(() => { if (mainRef.current) fitText(mainRef.current); });

  // the scene's Buy tooltip goes away by itself when the market is live
  useEffect(() => {
    if (!S.ui.buyTip || S.frozen) return;
    const id = setTimeout(() => set((s) => { s.ui.buyTip = false; }), 6000);
    return () => clearTimeout(id);
  }, [S.ui.buyTip]);

  const q = S.quotes[sym];
  if (!q) {
    return html`<main class="main sp"><div class="sp-box sp-missing"><div class="md fs16">${sym} isn’t available here</div>
      <div class="fs14 t2">This prototype carries the instruments in your watchlists.</div>
      <button class="btn m btn-secondary" onClick=${() => go('stock', 'RELIANCE')}>Open RELIANCE</button></div></main>`;
  }

  const bse = S.ui.exch === 'BSE';
  const px = bse ? (q.bse ?? q.ltp) : q.ltp;
  const c = px - q.prev, cp = (c / q.prev) * 100;
  const ct = tone(Math.round(c * 100));
  const name = D.nameOf(sym);
  const wc = worstCase();
  const used = lossUsedPct(wc);
  const pos = position(sym);
  const flash = q.flash && performance.now() - q.flashAt < 600 ? 'flash-' + q.flash : '';
  const tipKey = hoverTip || (S.ui.buyTip ? 'B' : null);
  const why = D.whyOf(sym);
  const buy = () => window.__openOW?.(sym, 'BUY');
  const sell = () => window.__openOW?.(sym, 'SELL');
  const alert = () => window.__alertFor?.(sym);
  const leave = () => { setHoverTip(null); if (S.ui.buyTip) set((s) => { s.ui.buyTip = false; }); };

  return html`
    <main class="main sp" ref=${mainRef}>
      <div class="sp-cwrap">
        <div class=${cx('sp-compact', compact && 'on')} aria-hidden=${compact ? 'false' : 'true'}>
          <div class="sp-crow">
            <${Logo} sym=${sym} size="sp-logo" />
            <div class="sp-cident">
              <span class=${cx('sp-cname', name.length <= 24 && 'sp-fx')}>${name}</span>
              <${Price} v=${px} cls=${cx('sp-cltp sp-fx', flash)} />
              <span class=${'sp-cchg sp-fx ' + ct}>${snum(c)} (${spct(cp)})</span>
              ${q.mis ? html`<span class="tag s brand"><${Fx}>Intraday ${q.mis}x<//></span>` : null}
            </div>
            <div class="sp-crisk"><${RiskItems} wc=${wc} used=${used} /></div>
            <span class="sp-cdiv"></span>
            <div class="sp-cact">
              <button class="icon-btn outline" onClick=${alert} onMouseEnter=${tipOn('Set price alert', null, 'bottom')} onMouseLeave=${tipOff} aria-label="Set price alert"><${Icon} n="bell" /></button>
              <button class="btn s btn-buy" onClick=${buy} onMouseEnter=${tipOn(`Qty is set from your ${inr(S.rules.risk)} risk`, 'B', 'below-right')} onMouseLeave=${tipOff}><${Fx}>Buy<//></button>
              <button class="btn s btn-sell" onClick=${sell} onMouseEnter=${tipOn(`Qty is set from your ${inr(S.rules.risk)} risk`, 'S', 'below-right')} onMouseLeave=${tipOff}><${Fx}>Sell<//></button>
            </div>
          </div>
          <${Tabs} sym=${sym} compact />
        </div>
      </div>

      <div class="sp-head">
        <div class="sp-hc">
          <div class="sp-hc-top">
            <div class="sp-ident">
              <div class="sp-namerow">
                <${Logo} sym=${sym} size="sp-logo" />
                <div class="sp-title"><span class="sp-name sp-fx">${name}</span><${FeedStatus} /></div>
              </div>
              <div class="sp-pricerow">
                <${Price} v=${px} cls=${cx('sp-price sp-fx', flash)} />
                <span class=${'sp-chg ' + ct}><${Fx}>${snum(c)} (${spct(cp)})<//>${c ? html`<${Icon} n=${c > 0 ? 'trend-up' : 'trend-down'} s=${16} cls="sp-trend" />` : null}</span>
                ${q.mis ? html`<span class="sp-lev"><${Fx}>Intraday ${q.mis}x<//></span>` : null}
              </div>
            </div>
            <div class="sp-hc-right">
              <div class="seg">
                ${['NSE', 'BSE'].map((x) => html`<button class=${cx((S.ui.exch || 'NSE') === x && 'on')} onClick=${() => set((s) => { s.ui.exch = x; })}><${Fx}>${x}<//></button>`)}
              </div>
              <div class="sp-actions">
                <button class="btn btn-secondary sp-alert" onClick=${alert}><${Icon} n="bell" /><${Fx}>Alert<//></button>
                <button class="btn btn-buy" onClick=${buy} onMouseEnter=${() => setHoverTip('B')} onMouseLeave=${leave}><${Fx}>Buy<//></button>
                <button class="btn btn-sell" onClick=${sell} onMouseEnter=${() => setHoverTip('S')} onMouseLeave=${leave}><${Fx}>Sell<//></button>
              </div>
            </div>
          </div>
          <div class="sp-risk">
            <${RiskItems} wc=${wc} used=${used} />
            ${pos ? html`<span class="grow"></span><${PositionItems} p=${pos} />` : null}
          </div>
          ${tipKey ? html`<div class="tip sp-tip"><${Fx}>Qty is set from your ${inr(S.rules.risk)} risk<//><${Kbd} k=${tipKey} tone="on-color" /></div>` : null}
        </div>
        <${Tabs} sym=${sym} tabsRef=${tabsRef} />
        <div id="sp-chart" class="sp-chart"><${ChartSlot} sym=${sym} /></div>
      </div>

      <section class="sp-sec sp-whys">
        <div class="sp-why-h">
          <${Icon} n="sparkles" />
          <h3 class="sp-fx">Why ${sym} is moving</h3>
          <span class="tag s violet"><${Fx}>AI Summary<//></span>
          <span class="grow"></span>
          <span class="sp-meta">Updated ${hm(S.clock.t)}</span>
        </div>
        <div class="sp-why">
          <div class="sp-facts">
            ${why.items.map((w) => html`
              <div class="sp-fact" key=${w.h}>
                <div class="sp-kick"><${Icon} n=${w.ic} s=${14} />${w.h}</div>
                <p>${w.t}</p>
              </div>`)}
          </div>
          <div class="sp-src">${why.sources}</div>
        </div>
      </section>

      <div class="sp-cols">
        <div class="sp-colL">
          <${MarketDepth} sym=${sym} />
          <${MarketsToday} sym=${sym} />
          <${Technicals} sym=${sym} />
          <${Fundamentals} sym=${sym} />
          <${Peers} sym=${sym} />
        </div>
        <div class="sp-colR">
          <${Notes} sym=${sym} key=${'n' + sym} />
          <${FnoSnapshot} sym=${sym} />
          <${CorporateActions} sym=${sym} />
          <${LatestNews} sym=${sym} />
          <${Analysts} sym=${sym} />
          <${Shareholding} sym=${sym} />
          <${About} sym=${sym} />
        </div>
      </div>

      <${PageFooter} />
    </main>`;
}
