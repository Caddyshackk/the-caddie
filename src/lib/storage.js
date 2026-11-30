// Safe localStorage wrappers: private mode / full storage never crash the app.
const PREFIX = 'caddie:';

export function loadJSON(key, fallback) {
  try {
    const v = globalThis.localStorage?.getItem(PREFIX + key);
    return v == null ? fallback : JSON.parse(v);
  } catch { return fallback; }
}

export function saveJSON(key, value) {
  try { globalThis.localStorage?.setItem(PREFIX + key, JSON.stringify(value)); return true; }
  catch { return false; }
}

export function clearCache() {
  try {
    const ls = globalThis.localStorage;
    if (!ls) return;
    for (let i = ls.length - 1; i >= 0; i--) {
      const k = ls.key(i);
      if (k && k.startsWith(PREFIX + 'ev')) ls.removeItem(k);
    }
  } catch { /* ignore */ }
}
