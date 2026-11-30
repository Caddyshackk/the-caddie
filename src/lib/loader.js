/**
 * loader.js — pull the last N completed events + the next event's field.
 * Completed events are cached in localStorage (they never change), so after the first load
 * only the upcoming event is fetched.
 */
import { API, getJson, parseCalendar, parseLeaderboard, completeRows, isExcluded } from './espn.js';
import { loadJSON, saveJSON } from './storage.js';

const GRACE_MS = 18 * 3600 * 1000; // ESPN's endDate is already the day after the final round; small buffer for results to finalize
const CACHE_KEY = (id) => 'ev1:' + id;

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return out;
}

export async function loadAll({ nEvents = 30, force = false, onProgress = () => {}, now = Date.now() } = {}) {
  const cur = parseCalendar(await getJson(`${API}/scoreboard`));
  const isDone = (e) => Date.parse(e.end) + GRACE_MS < now;
  const usable = (e) => !isExcluded(e.label);

  let cal = cur.events;
  // Early in a season there aren't enough events yet: add last season's calendar
  if (cal.filter((e) => isDone(e) && usable(e)).length < nEvents && cur.season) {
    try {
      const prev = parseCalendar(await getJson(`${API}/scoreboard?dates=${cur.season - 1}0615`));
      cal = [...prev.events, ...cal];
    } catch { /* last season is optional */ }
  }
  const seen = new Set();
  cal = cal.filter((e) => !seen.has(e.id) && seen.add(e.id))
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start));

  const past = cal.filter((e) => isDone(e) && usable(e)).slice(-nEvents);
  const nextCal = cal.find((e) => !isDone(e) && usable(e)) || null;

  const total = past.length + (nextCal ? 1 : 0);
  let done = 0;
  onProgress(0, total);

  const failed = [];
  const events = await mapLimit(past, 4, async (e) => {
    try {
      let ev = force ? null : loadJSON(CACHE_KEY(e.id), null);
      if (!ev) {
        const lb = parseLeaderboard(await getJson(`${API}/leaderboard?league=pga&event=${e.id}&final=1`));
        ev = { id: e.id, name: lb.name || e.label, date: e.start, rows: completeRows(lb) };
        if (lb.completed !== false && ev.rows.length) saveJSON(CACHE_KEY(e.id), ev);
      }
      return ev;
    } catch (err) {
      failed.push(`${e.label}: ${err.message}`);
      return null;
    } finally {
      onProgress(++done, total);
    }
  });

  let upcoming = null;
  if (nextCal) {
    try {
      const lb = parseLeaderboard(await getJson(`${API}/leaderboard?league=pga&event=${nextCal.id}`));
      upcoming = { ...nextCal, name: lb.name || nextCal.label, players: lb.players };
    } catch (err) {
      upcoming = { ...nextCal, name: nextCal.label, players: [], error: err.message };
    }
    onProgress(++done, total);
  }

  return { events: events.filter((e) => e && e.rows.length), upcoming, calendar: cal, failed };
}
