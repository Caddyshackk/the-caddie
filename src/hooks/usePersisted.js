import { useCallback, useState } from 'react';
import { loadJSON, saveJSON } from '../lib/storage.js';

/**
 * useState that is stored in localStorage under storageKey.
 * When storageKey changes (e.g. a new event), the value for the new key is loaded.
 * Writes happen only when you call the setter, so one key's value never leaks into another.
 */
export function usePersisted(storageKey, fallback) {
  const [state, setState] = useState(() => ({ k: storageKey, v: loadJSON(storageKey, fallback) }));
  let current = state;
  if (state.k !== storageKey) {
    current = { k: storageKey, v: loadJSON(storageKey, fallback) };
    setState(current);
  }
  const set = useCallback((upd) => {
    setState((s) => {
      const v = typeof upd === 'function' ? upd(s.v) : upd;
      saveJSON(s.k, v);
      return { k: s.k, v };
    });
  }, []);
  return [current.v, set];
}
