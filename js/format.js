// Number formatting in the Indian style used across the Figma file.
// ₹1,61,265 · 1,240.50 · +₹3,978 · −₹1,173 · +1.56%
// The minus sign is U+2212 (−), as in the designs, never a hyphen.

export const MINUS = '−';

/** Group an integer string the Indian way: 161265 -> 1,61,265 */
function groupIN(intStr) {
  if (intStr.length <= 3) return intStr;
  const last3 = intStr.slice(-3);
  let rest = intStr.slice(0, -3);
  const parts = [];
  while (rest.length > 2) { parts.unshift(rest.slice(-2)); rest = rest.slice(0, -2); }
  if (rest) parts.unshift(rest);
  return parts.join(',') + ',' + last3;
}

/** 1240.5 -> "1,240.50" (dp decimals, Indian grouping, no sign) */
export function num(v, dp = 2) {
  if (v == null || Number.isNaN(v)) return '–';
  const abs = Math.abs(v);
  const fixed = abs.toFixed(dp);
  const [i, d] = fixed.split('.');
  return groupIN(i) + (d ? '.' + d : '');
}

/** Signed number with U+2212: -13 -> "−13", 5.8 -> "+5.80" */
export function snum(v, dp = 2, plus = true) {
  if (v == null || Number.isNaN(v)) return '–';
  const s = v < 0 ? MINUS : (v > 0 && plus ? '+' : '');
  return s + num(v, dp);
}

/** Rupees, whole: 32253 -> "₹32,253" */
export function inr(v, dp = 0) {
  if (v == null || Number.isNaN(v)) return '–';
  const s = v < 0 ? MINUS : '';
  return s + '₹' + num(Math.abs(v), dp);
}

/** Signed rupees: 3978 -> "+₹3,978", -1173 -> "−₹1,173", 0 -> "₹0" */
export function sinr(v, dp = 0) {
  if (v == null || Number.isNaN(v)) return '–';
  const r = roundTo(v, dp);
  if (r === 0) return '₹0';
  return (r < 0 ? MINUS : '+') + '₹' + num(Math.abs(r), dp);
}

/** Percent: 1.556 -> "+1.56%" */
export function spct(v, dp = 2) {
  if (v == null || Number.isNaN(v)) return '–';
  const r = roundTo(v, dp);
  return (r < 0 ? MINUS : r > 0 ? '+' : '') + Math.abs(r).toFixed(dp) + '%';
}
export function pct(v, dp = 2) { return Math.abs(roundTo(v, dp)).toFixed(dp); }

export function roundTo(v, dp = 0) {
  const f = Math.pow(10, dp);
  return Math.round((v + Number.EPSILON * Math.sign(v)) * f) / f;
}

/** Snap a price to the NSE tick for its band (₹0.10 for ₹1,000–₹5,000, ₹0.05 for ₹250–₹1,000, ₹0.01 below ₹250) */
export function tickFor(price) {
  // ₹0.05 above ₹250 (NSE equity), ₹0.01 below. Quick picks still land on ₹0.10 steps for RELIANCE.
  return price < 250 ? 0.01 : 0.05;
}
export function snapTick(price, mode = 'round') {
  const t = tickFor(price);
  const n = price / t;
  const k = mode === 'down' ? Math.floor(n + 1e-9) : mode === 'up' ? Math.ceil(n - 1e-9) : Math.round(n);
  return roundTo(k * t, 2);
}

/** "10:41:08" from seconds-of-day */
export function hms(sec) {
  sec = Math.floor(sec);
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
}
export function hm(sec) { return hms(sec).slice(0, 5); }

/** "1h 26m" / "17m" */
export function held(sec) {
  sec = Math.max(0, Math.floor(sec));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60);
  return h ? `${h}h ${m}m` : `${m}m`;
}

/** class helper */
export function cx(...a) { return a.filter(Boolean).join(' '); }

/** P&L tone */
export function tone(v) { return v > 0 ? 'up' : v < 0 ? 'down' : 'flat'; }
