// Home-only static data that data.js does not carry (filters, breadth, extra news, shortcuts).
import { HOME_NEWS } from '../data.js';

/** Your Portfolio filters: [label, count] */
export const PF_FILTERS = [['All'], ['Stocks', 12], ['F&O'], ['MTF', 1], ['Commodity'], ['ETFs', 2], ['Mutual Funds', 4]];

/** Today's Alerts filters. "Your Alerts" lists every alert you set; the others are market scans over the same feed. */
export const ALERT_TABS = [
  { id: 'Your Alerts', count: true, test: () => true, empty: 'No alerts have triggered today.' },
  { id: 'Breakouts', test: (a) => a.type === 'breakout' || a.type === 'yours', empty: 'No breakouts in your watchlist yet today.' },
  { id: '52W Highs', test: (a) => a.type === '52w', empty: 'No 52-week highs in your watchlist yet today.' },
  { id: 'Volume Shockers', test: (a) => /×/.test(a.sub), empty: 'No volume shockers in your watchlist yet today.' },
];

/** Sector breadth: [advancing, declining, bar widths from Figma (adv px, dec px of 159)] */
export const SECTOR_BREADTH = {
  Defence: [7, 2, 124, 35],
  'Oil & Gas': [14, 5, 117, 42],
  Pharma: [13, 7, 104, 55],
  Auto: [9, 6, 96, 63],
  Bank: [7, 5, 93, 66],
  FMCG: [6, 9, 64, 95],
  IT: [4, 6, 64, 95],
  Metal: [3, 12, 32, 127],
};

/** Latest News · All (market-wide stories mixed with the watchlist ones, newest first) */
export const NEWS_ALL = [
  HOME_NEWS[0],
  { src: 'CNBC TV18', t: 'Crude eases overnight; refiners and OMCs in focus', ago: '41 min ago' },
  HOME_NEWS[1],
  HOME_NEWS[2],
  { src: 'Business Standard', t: 'Exchanges extend pre-open session review for F&O stocks', ago: '1 hr ago' },
];

/** Market Movers index picker. null = the curated NIFTY 50 lists in data.js */
export const MOVER_INDEX = {
  'NIFTY 50': null,
  'NIFTY BANK': ['HDFCBANK', 'SBIN'],
  'NIFTY IT': ['INFY', 'TCS'],
  'NIFTY ENERGY': ['RELIANCE', 'ONGC', 'IOC', 'BPCL', 'HINDPETRO'],
};

export const SHORTCUTS = [
  ['B', 'Buy the stock you are on'],
  ['S', 'Sell the stock you are on'],
  ['⌘K', 'Search stocks, F&O, indices'],
  ['↵', 'Place the order'],
  ['Esc', 'Close a window or menu'],
  ['P', 'Go to Positions'],
  ['H', 'Go to Home'],
];

export const FOOTER_LINKS = ['Disclosures', 'Investor Charter', 'Privacy Policy', 'Terms of Use', 'Raise a Complaint'];

/** Market Pulse: where each card leads in the product */
export const PULSE_DEST = {
  'FII Net (Cash)': 'FII / DII data', 'DII Net (Cash)': 'FII / DII data', 'Advance / Decline': 'Market breadth',
  'NIFTY PCR': 'Option Chain', 'NIFTY Max Pain': 'Option Chain', 'NIFTY Fut OI': 'Futures',
  'CRUDEOIL JAN FUT': 'Commodity', 'GOLD FEB FUT': 'Commodity', 'SILVER MAR FUT': 'Commodity',
};
