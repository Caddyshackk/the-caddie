import { useCallback, useEffect, useMemo, useState } from 'react';
import { loadAll } from '../lib/loader.js';
import { buildRatings } from '../lib/ratings.js';

/**
 * Loads event history + next event, and derives ratings.
 * Reloads when nEvents changes; ratings recompute (no refetch) when halfLife / priorRounds change.
 */
export function useCaddieData(settings) {
  const { nEvents, halfLife, priorRounds } = settings;
  const [state, setState] = useState({
    status: 'idle', progress: { done: 0, total: 0 }, events: [], upcoming: null,
    failed: [], error: null, loadedAt: null,
  });

  const reload = useCallback(async (force = false) => {
    setState((s) => ({ ...s, status: 'loading', error: null }));
    try {
      const res = await loadAll({
        nEvents, force,
        onProgress: (done, total) => setState((s) => ({ ...s, progress: { done, total } })),
      });
      if (!res.events.length) throw new Error('No completed events could be loaded.');
      setState((s) => ({ ...s, status: 'ready', ...res, loadedAt: new Date() }));
    } catch (e) {
      setState((s) => ({ ...s, status: 'error', error: e.message }));
    }
  }, [nEvents]);

  useEffect(() => { reload(); }, [reload]);

  const ratings = useMemo(
    () => (state.events.length ? buildRatings(state.events, { halfLife, priorRounds }) : new Map()),
    [state.events, halfLife, priorRounds],
  );

  return { ...state, ratings, reload };
}
