// Stock page sections below the chart (02 Analyse): market depth, markets today, technicals, notes, F&O snapshot,
// corporate actions, latest news, fundamentals, peers, analyst consensus, shareholding, about, footer.
import { useState, useRef, useEffect } from 'preact/hooks';
import { S, set, emit } from '../store.js';
import { html, Icon, Logo } from '../ui.js';
import { num, spct, cx, tone, hm } from '../format.js';
import { INSTRUMENTS } from '../data.js';
import { go } from '../engine.js';
import * as D from './stock-data.js';

// ------------------------------------------------------------------ text fit
// Figma sizes auto-width text boxes to whole pixels (about floor(width) + 1 of the browser's width), so runs of text
// laid out side by side drift ~0.5 px per run without this. `.sp-fx` elements get that min-width after each render;
// only elements whose text (or the loaded fonts) changed are measured, in one batched read.
let fontsV = 0;
if (document.fonts) {
  document.fonts.ready.then(() => { fontsV++; emit(); });
  document.fonts.addEventListener?.('loadingdone', () => { fontsV++; emit(); });
}
export function fitText(root) {
  const todo = [];
  for (const el of root.querySelectorAll('.sp-fx')) {
    const t = el.textContent;
    if (el.__ft !== t || el.__fv !== fontsV) { el.__ft = t; el.__fv = fontsV; todo.push(el); }
  }
  if (!todo.length) return;
  for (const el of todo) el.style.minWidth = '';
  const ws = todo.map((el) => el.getBoundingClientRect().width);
  todo.forEach((el, i) => { if (ws[i] > 0) el.style.minWidth = Math.floor(ws[i]) + 1 + 'px'; });
}
export const Fx = ({ children }) => html`<span class="sp-fx">${children}</span>`;

// ------------------------------------------------------------------ atoms
/** "1,240" + muted ".40" */
export function Price({ v, cls = '' }) {
  const s = num(v);
  const i = s.indexOf('.');
  return html`<span class=${cls}>${i < 0 ? s : s.slice(0, i)}${i < 0 ? null : html`<span class="dec">${s.slice(i)}</span>`}</span>`;
}

export function SecHead({ title, meta, link, onLink, icon = 'chevron-right', children }) {
  return html`
    <div class="sp-sech">
      <h3>${title}</h3>
      ${children}
      ${meta ? html`<span class="sp-meta">${meta}</span>` : null}
      ${link ? html`<button class="link" onClick=${onLink}>${icon === 'plus' ? html`<${Icon} n="plus" />` : null}<${Fx}>${link}<//>${icon === 'chevron-right' ? html`<${Icon} n="chevron-right" />` : null}</button>` : null}
    </div>`;
}

const KV = ({ l, v, vd, vt, vcls = '' }) => html`
  <div class="sp-kv"><span class="l">${l}</span><span class=${'v ' + vcls}><span class="sp-fx">${v}</span>${vd != null ? html`<span class=${'vd sp-fx ' + (vt || '')}>${vd}</span>` : null}</span></div>`;

const soon = (name) => () => window.__soon?.(name);

// ------------------------------------------------------------------ market depth
export function MarketDepth({ sym }) {
  const lv = S.ui.depthLevels === 20 ? 20 : 5;
  const d = D.depthOf(sym, lv);
  const setLv = (n) => set((s) => { s.ui.depthLevels = n; });
  return html`
    <section class="sp-sec">
      <${SecHead} title="Market Depth">
        <div class="sp-filt">
          ${[5, 20].map((n) => html`<button class=${cx('pill', lv === n && 'on')} onClick=${() => setLv(n)}><${Fx}>${n} Levels<//></button>`)}
        </div>
      <//>
      <div class="sp-box sp-depth" id="depth">
        <div class="sp-dgrid sp-dhead"><span>Orders</span><span>Qty</span><span>Bid</span><span>Ask</span><span>Qty</span><span>Orders</span></div>
        ${d.bids.map((b, i) => {
          const a = d.asks[i];
          return html`
            <div class="sp-dgrid sp-drow" key=${i}>
              <span>${num(b.orders, 0)}</span><span>${num(b.qty, 0)}</span><span class="bid">${num(b.price)}</span>
              <span class="ask">${num(a.price)}</span><span>${num(a.qty, 0)}</span><span>${num(a.orders, 0)}</span>
            </div>`;
        })}
        <div class="sp-dgrid sp-dtot">
          <span>${num(d.tot.bo, 0)}</span><span>${num(d.tot.bq, 0)}</span><span class="lbl">Total</span>
          <span class="lbl">Total</span><span>${num(d.tot.aq, 0)}</span><span>${num(d.tot.ao, 0)}</span>
        </div>
        <div class="sp-dbar">
          <div class="sp-dbar-l"><span class="up">Bid ${d.bidPct}%</span><span class="down">${d.askPct}% Ask</span></div>
          <div class="sp-dbar-t"><i class="b" style=${`flex-grow:${d.frac}`}></i><i class="a" style=${`flex-grow:${1 - d.frac}`}></i></div>
        </div>
      </div>
    </section>`;
}

// ------------------------------------------------------------------ markets today
function Range({ label, lo, hi, v, insight, itone }) {
  const p = hi > lo ? Math.max(0, Math.min(1, (v - lo) / (hi - lo))) : 0.5;
  return html`
    <div class="sp-range">
      <div class="sp-range-l"><span class="md t2">${label}</span><span class=${itone === 'up' ? 'md up' : itone === 'down' ? 'md down' : 't3'}>${insight}</span></div>
      <div class="sp-track"><i class="sp-marker" style=${`left:clamp(0px, calc(${(p * 100).toFixed(3)}% - 6px), calc(100% - 12px))`}></i></div>
      <div class="sp-range-l md"><span>${num(lo)}</span><span>${num(hi)}</span></div>
    </div>`;
}

export function MarketsToday({ sym }) {
  const q = D.quoteOf(sym);
  const vol = D.fmtVolume(D.volumeOf(sym));
  const atHigh = q.ltp >= q.high, atLow = q.ltp <= q.low;
  const dayIns = atHigh ? 'At today’s high' : atLow ? 'At today’s low' : `₹${num(q.high - q.ltp)} below today’s high`;
  const off52 = ((q.w52h - q.ltp) / q.w52h) * 100;
  const delivery = D.isRel(sym) ? 52.3 : 30 + (Math.abs(Math.sin(sym.length * 7.3 + sym.charCodeAt(0))) * 36);
  return html`
    <section class="sp-sec">
      <${SecHead} title="Markets Today" />
      <div class="sp-box sp-mt">
        <div class="sp-ohlc">
          ${[['Open', q.open], ['High', q.high], ['Low', q.low], ['Prev Close', q.prev]].map(([l, v]) => html`<div><span>${l}</span><b>${num(v)}</b></div>`)}
        </div>
        <${Range} label="Today’s Range" lo=${q.low} hi=${q.high} v=${q.ltp} insight=${dayIns} itone=${atHigh ? 'up' : atLow ? 'down' : ''} />
        <${Range} label="52W Range" lo=${q.w52l} hi=${q.w52h} v=${q.ltp} insight=${off52 <= 0.05 ? 'At 52W high' : `${off52.toFixed(1)}% below 52W high`} itone=${off52 <= 0.05 ? 'up' : ''} />
        <div class="sp-hr"></div>
        <div class="sp-g2">
          <${KV} l="Volume" v=${vol.s} /><${KV} l="VWAP" v=${num(q.vwap)} />
          <${KV} l="Lower Circuit" v=${num(q.lc)} /><${KV} l="Upper Circuit" v=${num(q.uc)} />
          <${KV} l="Traded Value" v=${`₹${num((vol.v * q.vwap) / 1e7)} Cr`} /><${KV} l="Delivery (Prev Day)" v=${`${delivery.toFixed(1)}%`} />
        </div>
      </div>
    </section>`;
}

// ------------------------------------------------------------------ technicals
export function Technicals({ sym }) {
  const t = D.techOf(sym);
  const { bear, neutral, bull } = t.counts;
  const lvTone = (k) => (k[0] === 'S' ? 'sup' : k[0] === 'R' ? 'res' : '');
  return html`
    <section class="sp-sec" id="sp-tech">
      <${SecHead} title="Technicals" meta=${`5 min candles · ${hm(S.clock.t)}`} />
      <div class="sp-box sp-pad">
        <div class="sp-sum">
          <div class="sp-verdict"><span>Summary</span><b class=${t.vtone}>${t.verdict}</b></div>
          <div class="sp-gauge">
            <div class="sp-bar"><i class="bear" style=${`flex-grow:${bear}`}></i><i class="neu" style=${`flex-grow:${neutral}`}></i><i class="bull" style=${`flex-grow:${bull}`}></i></div>
            <div class="sp-gauge-l"><span class="down">Bearish ${bear}</span><span class="t2">Neutral ${neutral}</span><span class="up">Bullish ${bull}</span></div>
          </div>
        </div>
        <div class="sp-hr"></div>
        <div class="sp-block">
          <div class="sp-block-l"><span class="sp-label">Pivot Levels · Classic</span><span class=${'md ' + t.itone}>${t.insight}</span></div>
          <div class="sp-ladder">
            ${t.ladder.map((l) => html`<div class=${cx('sp-pv', l.ltp && 'ltp')} key=${l.k}><span class=${lvTone(l.k)}>${l.k}</span><b>${num(l.v)}</b></div>`)}
          </div>
        </div>
        <div class="sp-hr"></div>
        <div class="sp-block">
          <div class="sp-block-l"><span class="sp-label">Moving Averages & Oscillators</span></div>
          <div class="sp-g2">
            ${t.mas.map((m, i) => html`
              <${KV} l=${m[0]} v=${m[1]} vd=${m[2]} vt=${m[3]} />
              <${KV} l=${t.osc[i][0]} v=${t.osc[i][1]} vd=${t.osc[i][2]} vt=${t.osc[i][3]} />`)}
          </div>
        </div>
      </div>
    </section>`;
}

// ------------------------------------------------------------------ my notes
export function Notes({ sym }) {
  const notes = S.ui.spNotes?.[sym] ?? D.defaultNotes(sym);
  const [draft, setDraft] = useState(null);
  const ta = useRef();
  useEffect(() => { if (draft === '' && ta.current) ta.current.focus(); }, [draft === '']);
  const close = () => setDraft(null);
  const save = () => {
    const t = (draft || '').trim();
    if (!t) { close(); return; }
    set((s) => { s.ui.spNotes = { ...(s.ui.spNotes || {}), [sym]: [{ t, when: `Today, ${hm(s.clock.t)} · Only you can see this` }, ...notes] }; });
    close();
  };
  const onKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); save(); }
  };
  return html`
    <section class="sp-sec">
      <${SecHead} title="My Notes" link="Add Note" icon="plus" onLink=${() => setDraft(draft == null ? '' : null)} />
      <div class="sp-box sp-notes">
        ${draft != null ? html`
          <div class="sp-ndraft">
            <textarea ref=${ta} rows="3" placeholder=${`A rule or reminder for ${sym}…`} value=${draft} onInput=${(e) => setDraft(e.currentTarget.value)} onKeyDown=${onKey}></textarea>
            <div class="row" style="gap:8px; justify-content:flex-end">
              <span class="fs12 t3 grow">Only you can see notes · ⌘↵ to save</span>
              <button class="btn s btn-secondary" onClick=${close}>Cancel</button>
              <button class="btn s btn-primary" onClick=${save}>Save Note</button>
            </div>
          </div>` : null}
        ${notes.map((n, i) => html`
          <div class="sp-note" key=${i}>
            <p>${n.t}</p>
            <div class="sp-note-m"><${Icon} n="note" s=${14} /><span>${n.when}</span></div>
          </div>`)}
        ${!notes.length && draft == null ? html`<div class="sp-note"><p class="t2">No notes on ${sym} yet. Write down your entry rule or a reminder; only you can see it.</p></div>` : null}
      </div>
    </section>`;
}

// ------------------------------------------------------------------ F&O snapshot
export function FnoSnapshot({ sym }) {
  const f = D.fnoOf(sym);
  return html`
    <section class="sp-sec">
      <${SecHead} title="F&O Snapshot" meta=${f ? 'Expiry 29 Dec' : null} />
      <div class="sp-box sp-pad">
        ${f ? html`
          <div class="sp-fut">
            <div class="sp-fut-l"><span class="sp-fut-c">${f.fut}</span><div class="sp-fut-p"><b class="sp-fx">${num(f.price)}</b><span>${f.prem}</span></div></div>
            <span class=${'sp-ftag ' + f.ttone}>${f.tag}</span>
          </div>
          <div class="sp-hr"></div>
          <div class="sp-list">
            ${f.rows.map((r) => html`<${KV} l=${r[0]} v=${r[1]} vd=${r[2]} vt=${r[3]} />`)}
          </div>` : html`<div class="fs14 t2">${sym} has no futures or options contracts on NSE.</div>`}
      </div>
    </section>`;
}

// ------------------------------------------------------------------ corporate actions + news
export function CorporateActions({ sym }) {
  return html`
    <section class="sp-sec" id="sp-corp">
      <${SecHead} title="Corporate Actions" link="See All" onLink=${soon('Corporate actions')} />
      <div class="sp-box sp-evs">
        ${D.corpOf(sym).map((e, i) => html`
          <div class="sp-ev" key=${i} onClick=${soon('Corporate actions')}>
            <div class="sp-date"><b>${e.d}</b><span>${e.m}</span></div>
            <span class="sp-ev-n">${e.t}</span>
            <span class="sp-ev-r">${e.r}</span>
          </div>`)}
      </div>
    </section>`;
}

export function LatestNews({ sym }) {
  const n = D.newsOf(sym);
  return html`
    <section class="sp-sec" id="sp-news">
      <${SecHead} title="Latest News" link="See All" onLink=${soon('News')} />
      <div class="sp-box sp-newsl">
        ${n.items.map((it, i) => html`
          <div class="sp-ni" key=${i} onClick=${soon('News')}>
            <div class="sp-ni-m"><i></i><b class="sp-fx">${it.src}</b><span>· ${it.ago}</span></div>
            <div class="sp-ni-h">${it.t}</div>
          </div>`)}
      </div>
    </section>`;
}

// ------------------------------------------------------------------ fundamentals + peers
export function Fundamentals({ sym }) {
  const f = D.fundOf(sym);
  if (!f) return null;
  return html`
    <section class="sp-sec" id="sp-fund">
      <${SecHead} title="Fundamentals" meta="Consolidated · TTM" />
      <div class="sp-box sp-pad">
        <div class="sp-g2">
          ${f.rows.map((r) => html`<${KV} l=${r[0]} v=${r[1]} /><${KV} l=${r[2]} v=${r[3]} />`)}
        </div>
        <div class="sp-hr"></div>
        <div class="sp-block">
          <div class="sp-block-l"><span class="sp-label">Returns</span></div>
          <div class="sp-chips">
            ${f.returns.map(([p, v]) => html`<div class="sp-chip" key=${p}><span>${p}</span><b class=${v == null ? 't3' : tone(Math.round(v * 100))}>${v == null ? '—' : spct(v)}</b></div>`)}
          </div>
        </div>
      </div>
    </section>`;
}

export function Peers({ sym }) {
  const p = D.peersOf(sym);
  return html`
    <section class="sp-sec">
      <${SecHead} title="Peer Comparison" meta=${p.label} />
      <div class="sp-box sp-peers">
        <div class="sp-pgrid sp-phead"><span>Company</span><span>LTP</span><span>1D</span><span>1Y</span><span>Mkt Cap (Cr)</span><span>P/E</span></div>
        ${p.rows.map((r) => html`
          <div class=${cx('sp-pgrid sp-prow', r.sym === sym && 'me')} key=${r.sym}
            onClick=${() => { if (r.sym !== sym && INSTRUMENTS[r.sym]) go('stock', r.sym); }}>
            <div class="sp-pco"><${Logo} sym=${r.sym} /><div><b>${r.sym}</b><span>${r.name}</span></div></div>
            <span>${num(r.ltp)}</span>
            <span class=${tone(Math.round(r.d1 * 100))}>${spct(r.d1)}</span>
            <span class=${r.y1 == null ? 't3' : tone(Math.round(r.y1 * 100))}>${r.y1 == null ? '—' : spct(r.y1)}</span>
            <span>${num(r.mcap, 0)}</span>
            <span>${r.pe.toFixed(2)}</span>
          </div>`)}
      </div>
    </section>`;
}

// ------------------------------------------------------------------ analysts, shareholding, about
export function Analysts({ sym }) {
  const a = D.analystOf(sym);
  const [buy, hold, sell] = a.rows;
  const vt = a.verdict === 'Buy' ? 'up' : a.verdict === 'Sell' ? 'down' : 'hold';
  return html`
    <section class="sp-sec">
      <${SecHead} title="Analyst Consensus" meta=${`${a.n} Analysts`} />
      <div class="sp-box sp-pad">
        <div class="sp-cons">
          <div><span class="k">Consensus</span><b class=${'vv ' + vt}>${a.verdict}</b></div>
          <div class="tr"><span class="k">Avg Target</span><div class="sp-cons-t"><b class="vv sp-fx">₹${num(a.target, 0)}</b><span class=${'vd sp-fx ' + tone(Math.round(a.up * 10))}>${spct(a.up, 1)}</span></div></div>
        </div>
        <div class="sp-bar">
          ${buy[1] ? html`<i class="bull" style=${`flex-grow:${buy[1]}`}></i>` : null}
          ${hold[1] ? html`<i class="hold" style=${`flex-grow:${hold[1]}`}></i>` : null}
          ${sell[1] ? html`<i class="bear" style=${`flex-grow:${sell[1]}`}></i>` : null}
        </div>
        <div class="sp-list">
          <${KV} l="Buy" v=${buy[1]} vd=${`${buy[2]}%`} vt="up" />
          <${KV} l="Hold" v=${hold[1]} vd=${`${hold[2]}%`} vt="t2" />
          <${KV} l="Sell" v=${sell[1]} vd=${`${sell[2]}%`} vt=${sell[1] ? 'down' : 't2'} />
        </div>
        <div class="sp-foot-n">Consensus of analyst estimates · Not investment advice</div>
      </div>
    </section>`;
}

export function Shareholding({ sym }) {
  const rows = D.holdersOf(sym);
  return html`
    <section class="sp-sec">
      <${SecHead} title="Shareholding" meta="Sep 2026" />
      <div class="sp-box sp-pad">
        ${rows.map(([l, v, c]) => html`
          <div class="sp-shi" key=${l}>
            <${KV} l=${l} v=${`${v.toFixed(2)}%`} vd=${spct(c)} vt=${tone(c)} />
            <div class="sp-trk"><i style=${`width:${v}%`}></i></div>
          </div>`)}
        <div class="sp-foot-n">Change vs Jun 2026 quarter</div>
      </div>
    </section>`;
}

export function About({ sym }) {
  const a = D.aboutOf(sym);
  return html`
    <section class="sp-sec">
      <${SecHead} title=${`About ${D.nameOf(sym)}`} />
      <div class="sp-box sp-pad">
        <p class="sp-about">${a.t}</p>
        <div class="sp-list">${a.rows.map((r) => html`<${KV} l=${r[0]} v=${r[1]} />`)}</div>
      </div>
    </section>`;
}

export function PageFooter() {
  return html`
    <footer class="sp-foot">
      <p>Investments in the securities market are subject to market risks. Read all related documents carefully before investing.</p>
      <div class="sp-foot-r">
        <div class="sp-foot-l">${['Disclosures', 'Investor Charter', 'Privacy Policy', 'Terms of Use', 'Raise a Complaint'].map((l) => html`<button onClick=${soon(l)}><${Fx}>${l}<//></button>`)}</div>
        <span class="sp-copy">© 2026 HDFC Securities Ltd.</span>
      </div>
    </footer>`;
}
