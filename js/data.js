// Static market + story data. Numbers match the Figma file (fixed 28 Dec):
// Fri 18 Dec. Arjun's rules: risk ₹2,000 per trade, daily loss limit ₹10,000, SL rule "just below VWAP".
// Story: RELIANCE breaks yesterday's high (₹1,236.80) at 10:40 on 2.4× volume. He buys 130 at the ask
// ₹1,240.50 with SL 1,225.20 (−₹1,989) and Target 1,271.10 (+₹3,978, 2R). At +1R he moves SL to cost;
// the target fills at 11:31:47 → +₹3,978.

export const T = (h, m, s = 0) => h * 3600 + m * 60 + s; // seconds of day

export const LOGO = (sym) => `assets/logos/${sym}.png`;
const HAS_LOGO = new Set(['RELIANCE', 'ETERNAL', 'BEL', 'TATASTEEL', 'INFY', 'BHARTIARTL', 'TCS', 'HDFCBANK', 'ONGC', 'IOC', 'BPCL', 'HINDPETRO']);
export const hasLogo = (s) => HAS_LOGO.has(s);

// prev = previous close. ltp at 10:41:08.
export const INSTRUMENTS = {
  RELIANCE:   { name: 'Reliance Industries', short: 'Reliance Industries', exch: 'NSE', prev: 1221.40, ltp: 1240.40, bse: 1240.35, bid: 1240.30, ask: 1240.50, open: 1224.00, high: 1240.40, low: 1217.55, vwap: 1225.60, ema20: 1228.52, pdh: 1236.80, pdl: 1219.90, lc: 1099.30, uc: 1343.50, w52l: 1114.85, w52h: 1608.80, lot: 500, sector: 'Oil & Gas', mis: 5, mtf: 4.43, alert: true, fno: true },
  BEL:        { name: 'Bharat Electronics', exch: 'NSE', prev: 404.19, ltp: 413.85, bse: 413.80, vwap: 409.10, pdh: 410.00, open: 405.10, high: 414.20, low: 404.60, mis: 5, mtf: 4.2 },
  TATASTEEL:  { name: 'Tata Steel', exch: 'NSE', prev: 160.40, ltp: 157.85, bse: 157.80, vwap: 158.20, open: 160.10, high: 160.55, low: 155.10, mis: 5, mtf: 4.0 },
  ETERNAL:    { name: 'Eternal', exch: 'NSE', prev: 401.30, ltp: 409.65, bse: 409.60, vwap: 407.90, open: 402.00, high: 410.40, low: 401.15, mis: 5, mtf: 3.8 },
  TCS:        { name: 'Tata Consultancy Services', exch: 'NSE', prev: 2583.49, ltp: 2551.20, bse: 2551.05, vwap: 2560.40, open: 2580.00, high: 2584.70, low: 2548.10, mis: 5, mtf: 4.5 },
  INFY:       { name: 'Infosys', exch: 'NSE', prev: 1072.29, ltp: 1081.40, bse: 1081.35, bid: 1081.30, ask: 1081.50, vwap: 1077.80, open: 1073.00, high: 1083.20, low: 1071.60, mis: 5, mtf: 4.5 },
  LT:         { name: 'Larsen & Toubro', exch: 'NSE', prev: 4318.42, ltp: 4296.40, bse: 4296.10, vwap: 4304.20, open: 4318.00, high: 4322.90, low: 4290.15, mis: 5, mtf: 4.2 },
  HDFCBANK:   { name: 'HDFC Bank', exch: 'NSE', prev: 868.37, ltp: 864.20, bse: 864.15, vwap: 866.10, open: 868.00, high: 869.40, low: 862.80, mis: 5, mtf: 4.6 },
  BHARTIARTL: { name: 'Bharti Airtel', exch: 'NSE', prev: 1937.38, ltp: 1946.10, bse: 1946.00, vwap: 1941.50, open: 1938.00, high: 1948.20, low: 1934.10, mis: 5, mtf: 4.4 },
  SBIN:       { name: 'State Bank of India', exch: 'NSE', prev: 1091.78, ltp: 1092.00, bse: 1091.95, vwap: 1090.70, open: 1091.00, high: 1094.30, low: 1088.20, mis: 5, mtf: 4.6 },
  RPOWER:     { name: 'Reliance Power', exch: 'NSE', prev: 42.10, ltp: 41.82, bse: 41.80, mis: 4, mtf: 0 },
  RELINFRA:   { name: 'Reliance Infrastructure', exch: 'NSE', prev: 254.26, ltp: 256.40, bse: 256.35, mis: 4, mtf: 0 },
  ONGC:       { name: 'Oil & Natural Gas Corp', exch: 'NSE', prev: 240.84, ltp: 241.85, mis: 5, mtf: 4 },
  IOC:        { name: 'Indian Oil Corp', exch: 'NSE', prev: 146.69, ltp: 146.95, mis: 5, mtf: 4 },
  BPCL:       { name: 'Bharat Petroleum', exch: 'NSE', prev: 293.02, ltp: 292.40, mis: 5, mtf: 4 },
  HINDPETRO:  { name: 'Hindustan Petroleum', exch: 'NSE', prev: 393.20, ltp: 394.10, mis: 5, mtf: 4 },
};

// The design shows these exact change strings; we keep the numbers that produce them.
export const CHANGE_OVERRIDE = {
  BEL: [9.66, 2.39], TATASTEEL: [-2.55, -1.59], ETERNAL: [8.35, 2.08], TCS: [-32.29, -1.25], INFY: [9.11, 0.85],
  LT: [-22.02, -0.51], HDFCBANK: [-4.17, -0.48], BHARTIARTL: [8.72, 0.45], SBIN: [0.22, 0.02],
};

export const INDICES = [
  { id: 'SENSEX', v: 83412.15, c: 188.30, p: 0.23 },
  { id: 'BANK NIFTY', v: 63104.25, c: 113.20, p: 0.18 },
  { id: 'INDIA VIX', v: 12.31, c: -0.26, p: -2.07 },
  { id: 'FIN NIFTY', v: 28412.80, c: 41.25, p: 0.15 },
  { id: 'MIDCAP NIFTY', v: 14236.50, c: 52.35, p: 0.37 },
  { id: 'GIFT NIFTY', v: 25368.00, c: 58.50, p: 0.23 },
  { id: 'NIFTY NEXT 50', v: 71842.30, c: 165.40, p: 0.23 },
  { id: 'NIFTY IT', v: 37812.40, c: 94.10, p: 0.25 },
  { id: 'BANKEX', v: 71036.40, c: -48.20, p: -0.07 },
];
export const NIFTY = { id: 'NIFTY 50', v: 25342.60, c: 63.40, p: 0.25 };

export const WATCHLISTS = [
  { id: 1, name: 'Momentum', groups: [
    { name: 'Signals', syms: ['BEL', 'TATASTEEL', 'RELIANCE', 'ETERNAL'] },
    { name: 'Large Caps', syms: ['TCS', 'INFY', 'LT', 'HDFCBANK', 'BHARTIARTL', 'SBIN'] },
  ] },
  { id: 2, name: 'Banks', groups: [{ name: 'Banks', syms: ['HDFCBANK', 'SBIN'] }] },
  { id: 3, name: 'Nifty 50', groups: [{ name: 'Nifty 50', syms: ['RELIANCE', 'HDFCBANK', 'BHARTIARTL', 'TCS', 'INFY', 'SBIN', 'LT', 'BEL', 'ETERNAL', 'TATASTEEL'] }] },
  { id: 4, name: 'Oil & Gas', groups: [{ name: 'Refineries', syms: ['RELIANCE', 'ONGC', 'IOC', 'BPCL', 'HINDPETRO'] }] },
  { id: 5, name: 'Swing', groups: [{ name: 'Swing', syms: ['LT', 'BHARTIARTL'] }] },
  { id: 6, name: 'Futures', groups: [{ name: 'Futures', syms: [] }] },
  { id: 7, name: 'Options', groups: [{ name: 'Options', syms: [] }] },
];

export const ALERTS = [
  { sym: 'RELIANCE', type: 'yours', title: 'RELIANCE crossed yesterday’s high', sub: 'LTP ₹1,240.40 (+1.56%) · 2.4× average volume', pct: 0.29, ref: 'above ₹1,236.80', time: '10:41', fresh: true },
  { sym: 'ETERNAL', type: '52w', title: 'ETERNAL made a 52-week high', sub: '₹409.65 (+2.08%) · held above VWAP all morning', pct: 0.60, ref: 'above ₹407.20', time: '09:58' },
  { sym: 'BEL', type: 'breakout', title: 'BEL broke out above ₹410.00', sub: '₹413.85 (+2.39%) · 1.8× volume', pct: 0.94, ref: 'above ₹410.00', time: '09:47' },
  { sym: 'TATASTEEL', type: 'breakout', title: 'TATASTEEL broke down below ₹158.50', sub: '₹157.85 (−1.59%) · metals weak on China data', pct: -0.41, ref: 'below ₹158.50', time: '09:31' },
];

export const MOVERS = {
  Gainers: ['BEL', 'ETERNAL', 'RELIANCE', 'INFY', 'BHARTIARTL'],
  Losers: ['TATASTEEL', 'TCS', 'LT', 'HDFCBANK', 'BPCL'],
  'Most Active': ['RELIANCE', 'HDFCBANK', 'TATASTEEL', 'INFY', 'BEL'],
  'Trending on Sky': ['RELIANCE', 'ETERNAL', 'BEL', 'TATASTEEL', 'INFY'],
};
export const MOVER_NAMES = { BEL: 'Bharat Electronics', ETERNAL: 'Eternal', RELIANCE: 'Reliance Industries', INFY: 'Infosys', BHARTIARTL: 'Bharti Airtel', TCS: 'Tata Consultancy', TATASTEEL: 'Tata Steel', LT: 'Larsen & Toubro', HDFCBANK: 'HDFC Bank', SBIN: 'State Bank of India', BPCL: 'Bharat Petroleum' };

export const PULSE = [
  [{ l: 'FII Net (Cash)', v: '−₹1,855 Cr', s: 'Selling', t: 'down' }, { l: 'DII Net (Cash)', v: '+₹2,211 Cr', s: 'Buying', t: 'up' }, { l: 'Advance / Decline', v: '1,642 / 1,108', s: '1.48×', t: 'up' }],
  [{ l: 'NIFTY PCR', v: '1.12', s: 'Bullish', t: 'up' }, { l: 'NIFTY Max Pain', v: '25,300', s: 'Exp 22 Dec', t: 'flat' }, { l: 'NIFTY Fut OI', v: '1.42 Cr', s: '+3.2%', t: 'up' }],
  [{ l: 'CRUDEOIL JAN FUT', v: '7,529.00', s: '−0.53%', t: 'down' }, { l: 'GOLD FEB FUT', v: '1,25,400.00', s: '+0.91%', t: 'up' }, { l: 'SILVER MAR FUT', v: '92,840.00', s: '+0.64%', t: 'up' }],
];

export const EXCHANGES = [
  { ill: 'equity', t: 'Equity', s: 'Intraday · Delivery' }, { ill: 'options', t: 'Options', s: 'NIFTY, BANKNIFTY' }, { ill: 'futures', t: 'Futures', s: 'Stocks and indices' },
  { ill: 'commodity', t: 'Commodity', s: 'MCX crude, gold, silver' }, { ill: 'mtf', t: 'MTF', s: 'Up to 4.43× leverage' }, { ill: 'etfs', t: 'ETFs', s: 'Gold, NIFTY BeES' },
];
export const EXCHANGE_LINKS = [
  { ill: 'terminal', t: 'Sky Terminal', tag: 'New', s: 'Charts, market depth and one-click orders on one screen' },
  { ill: 'pledge', t: 'Pledge for Margin', s: 'Get margin on your holdings worth ₹5,26,918' },
];
export const TOOLS = [
  { ill: 'alerts', t: 'Price Alerts', s: '4 active today' }, { ill: 'sizer', t: 'Qty Calculator', s: 'Find qty for ₹2,000 risk' }, { ill: 'gttoco', t: 'GTT / OCO', s: 'Target and SL in one order' },
  { ill: 'sip', t: 'Stock SIP', s: 'Auto-buy on a set date' }, { ill: 'basket', t: 'Basket Orders', s: 'Up to 20 orders at once' }, { ill: 'journal', t: 'Trade Journal', s: 'Notes on every trade' },
];
export const SECTORS = [
  { n: 'Defence', p: 2.10, s: 'BEL', sp: 2.39 }, { n: 'Oil & Gas', p: 0.92, s: 'RELIANCE', sp: 1.56 },
  { n: 'Pharma', p: 0.48, s: 'SUNPHARMA', sp: 1.12 }, { n: 'Auto', p: 0.36, s: 'M&M', sp: 0.94 },
  { n: 'Bank', p: 0.18, s: 'ICICIBANK', sp: 0.62 }, { n: 'FMCG', p: -0.22, s: 'HINDUNILVR', sp: -1.04 },
  { n: 'IT', p: -0.31, s: 'TCS', sp: -1.25 }, { n: 'Metal', p: -1.12, s: 'TATASTEEL', sp: -1.59 },
];
export const HOME_NEWS = [
  { sym: 'RELIANCE', t: 'Jio subscriber base grows for the fifth straight month', ago: '32 min ago' },
  { sym: 'BEL', t: 'BEL bags a ₹1,240 Cr radar order from the Army', ago: '54 min ago' },
  { sym: 'INFY', t: 'Infosys signs a multi-year deal with a European bank', ago: '1 hr ago' },
];
export const HOME_CORP = [
  { d: '09', m: 'Jan', sym: 'TCS', n: 'TCS', e: 'Q3 results' }, { d: '15', m: 'Jan', sym: 'INFY', n: 'Infosys', e: 'Q3 results' },
  { d: '16', m: 'Jan', sym: 'RELIANCE', n: 'Reliance Industries', e: 'Q3 results · Dividend' }, { d: '17', m: 'Jan', sym: 'HDFCBANK', n: 'HDFC Bank', e: 'Q3 results' },
];

// ---------- Stock page (RELIANCE) ----------
export const WHY_MOVING = [
  { ic: 'trending-up', h: 'Breakout', t: 'Broke yesterday’s high ₹1,236.80 at 10:40 on 2.4× the 20-day average volume.' },
  { ic: 'shield-check', h: 'Above VWAP', t: 'Holding above VWAP ₹1,225.60 and EMA 20 since 10:05. Oil & gas index +0.9%.' },
  { ic: 'layers', h: 'Long Build-up', t: 'DEC futures up with open interest +4.6% to 8.12 Cr. Futures at ₹1,245.10, ₹4.70 above spot.' },
];
export const DEPTH = {
  bids: [[12, 1240, 1240.30], [31, 3615, 1240.20], [18, 2050, 1240.10], [44, 5900, 1240.00], [22, 2778, 1239.90]],
  asks: [[1240.50, 2310, 19], [1240.60, 1980, 15], [1240.70, 4402, 33], [1240.80, 1255, 9], [1240.90, 3120, 26]],
};
export const TECHNICALS = {
  pivots: [['S3', 1198.35], ['S2', 1209.15], ['S1', 1215.25], ['Pivot', 1226.05], ['R1', 1232.15], ['LTP', 1240.40], ['R2', 1242.95], ['R3', 1249.05]],
  mas: [['EMA 20', '1,228.52', 'Above'], ['EMA 50', '1,226.40', 'Above'], ['EMA 200', '1,234.80', 'Above']],
  osc: [['RSI (14)', '68.4', 'Bullish'], ['MACD (12, 26)', '+2.84', 'Bullish'], ['ADX (14)', '31.4', 'Strong Trend']],
};
export const FNO = { fut: 'RELIANCE DEC FUT', price: 1245.10, prem: 'Premium ₹4.70 (0.38%)', tag: 'Long Build-up', rows: [['Open Interest', '8.12 Cr', '+4.6%'], ['Put Call Ratio', '0.94'], ['Max Pain', '1,240'], ['ATM IV', '21.6%'], ['Lot Size', '500']] };
export const STOCK_CORP = [
  { d: '16', m: 'Jan', t: 'Board Meeting · Q3 Results', r: 'Upcoming' }, { d: '30', m: 'Oct', t: 'Quarterly Results', r: 'Q2 FY27' },
  { d: '19', m: 'Jun', t: 'Annual General Meeting', r: 'AGM' }, { d: '05', m: 'Jun', t: 'Dividend', r: '₹6.00 / share' },
];
export const STOCK_NEWS = [
  { src: 'ScoutQuest', ago: '2m', t: 'Reliance Industries trades higher with volumes above average' },
  { src: 'Moneycontrol', ago: '32m', t: 'Jio subscriber base grows for the fifth straight month' },
  { src: 'CNBC TV18', ago: '41m', t: 'Crude eases overnight; refiners and OMCs in focus' },
  { src: 'Business Standard', ago: '1h', t: 'Exchanges extend pre-open session review for F&O stocks' },
];
export const FUNDAMENTALS = {
  rows: [['Market Cap', '₹16,78,509 Cr', 'ROE', '8.69%'], ['P/E Ratio', '17.55', 'ROCE', '10.38%'], ['Industry P/E', '13.75', 'EPS', '₹70.66'], ['P/B Ratio', '1.78', 'Dividend Yield', '0.48%'], ['Book Value', '₹697.88', 'Debt to Equity', '0.43']],
  returns: [['1W', 1.62], ['1M', -3.84], ['3M', 2.41], ['1Y', -14.63], ['3Y', -4.19], ['5Y', 14.09]],
};
export const PEERS = [
  ['RELIANCE', 'Reliance Industries', '1,240.40', 1.56, -14.63, '16,78,509', '17.55'],
  ['ONGC', 'Oil & Natural Gas Corp', '241.85', 0.42, -9.80, '3,04,240', '7.90'],
  ['IOC', 'Indian Oil Corp', '146.95', 0.18, -10.16, '2,07,510', '4.14'],
  ['BPCL', 'Bharat Petroleum', '292.40', -0.21, -21.14, '1,26,860', '8.01'],
  ['HINDPETRO', 'Hindustan Petroleum', '394.10', 0.23, -17.24, '83,860', '58.19'],
];
export const ANALYST = { n: 27, target: '₹1,560', up: '+25.8%', rows: [['Buy', 24, 89], ['Hold', 3, 11], ['Sell', 0, 0]] };
export const SHAREHOLDING = [['Promoters', 50.44, -0.07], ['DII', 21.72, 0.42], ['FII', 16.67, -0.53], ['Public', 11.17, 0.18]];
export const ABOUT = { t: 'India’s largest private-sector company, spanning oil to chemicals, retail and Jio digital services.', rows: [['Sector', 'Oil & Gas · Refineries'], ['Index', 'NIFTY 50 · SENSEX'], ['ISIN', 'INE002A01018']] };
export const NOTE = { t: 'Buy only above prev day high with 2× volume. Exit if a 5 min candle closes below VWAP.', when: 'Today, 09:12 · Only you can see this' };

// ---------- The trading day before 10:41 ----------
export const FUNDS_TOTAL = 293756; // margin available ₹2,55,070 + INFY margin ₹38,686
export const PORTFOLIO = { inv: 482350, cur: 526918, dayChg: 3412, dayChgPct: 0.65 };

export function initialPositions() {
  return [
    { id: 'p-infy', sym: 'INFY', side: 'BUY', qty: 180, openQty: 180, avg: 1074.60, product: 'MIS', exch: 'NSE', openedAt: T(9, 32, 10),
      sl: { price: 1068.80, type: 'SL-M', status: 'pending' }, target: null, realised: 0 },
    { id: 'p-tatasteel', sym: 'TATASTEEL', side: 'SELL', qty: 600, openQty: 0, avg: 158.40, product: 'MIS', exch: 'NSE', openedAt: T(9, 33, 40), closedAt: T(10, 12, 6),
      exitPrice: 155.30, exitNote: 'Bought back at 155.30', realised: 1860, sl: null, target: null },
  ];
}
export function initialActivity() {
  return [
    { t: T(10, 12, 6), ic: 'check-circle', tone: 'up', title: 'Closed TATASTEEL · +₹1,860', sub: 'Bought back 600 at ₹155.30 · SL order cancelled' },
    { t: T(9, 33, 40), ic: 'arrow-down-right', tone: 'flat', title: 'Sold 600 TATASTEEL at ₹158.40', sub: 'Market · Intraday · SL-M 161.70' },
    { t: T(9, 32, 10), ic: 'arrow-up-right', tone: 'flat', title: 'Bought 180 INFY at ₹1,074.60', sub: 'Limit · Intraday · SL-M 1,068.80' },
  ];
}

// ⌘K search universe
export const SEARCH_LETTER = { RPOWER: 'P', RELINFRA: 'I' };
// ⌘K order for "reli": the instrument on both exchanges and its future first, then the other Reliance names (as in 01a)
export const SEARCH_RANK = { 'RELIANCE|NSE': 0, 'RELIANCE|BSE': 1, 'RELIANCE-FUT|': 2, 'RPOWER|NSE': 3, 'RELINFRA|NSE': 4 };
export const SEARCH_EXTRA = [
  { sym: 'RELIANCE', exch: 'BSE', name: 'Reliance Industries', sub: 'RELIANCE · BSE' },
  { sym: 'RELIANCE-FUT', name: 'RELIANCE 29 Dec FUT', sub: 'NFO · Futures · Lot 500', ltp: 1245.10, chg: 1.52, letter: 'R', logo: 'RELIANCE' },
];
