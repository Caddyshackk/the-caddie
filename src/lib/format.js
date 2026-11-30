import { probToAmerican, formatAmerican } from './golfSim.js';

export const pct = (p, d = 1) => (p == null || Number.isNaN(p) ? '—' : (p * 100).toFixed(d) + '%');
export const fair = (p) => formatAmerican(probToAmerican(p));
export const sg = (x) => (x == null ? '—' : (x >= 0 ? '+' : '') + x.toFixed(2));
export const evText = (ev) => (ev == null ? '—' : (ev >= 0 ? '+' : '') + (ev * 100).toFixed(1) + '%');
export const evClass = (ev, min = 0.05) => (ev == null ? '' : ev >= min ? 'pos' : ev < 0 ? 'neg' : '');
export const shortDate = (iso) => (iso ? new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: '2-digit' }) : '—');
