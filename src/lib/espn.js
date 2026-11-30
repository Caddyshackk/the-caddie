/**
 * espn.js — fetch + parse ESPN's public (keyless) golf JSON.
 *
 * Requests go to API, which mirrors two ESPN endpoints:
 *   ${API}/scoreboard?dates=YYYYMMDD           -> season calendar (+ that week's event)
 *   ${API}/leaderboard?league=pga&event=ID     -> one event: players, round scores, tee times
 * In dev, Vite proxies /espn/* to ESPN (vite.config.js). In production, set VITE_API_BASE
 * to your Cloudflare Worker URL (worker/index.js), which serves the same two paths.
 */
export const API = ((typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_API_BASE) || '/espn').replace(/\/$/, '');

// Events that aren't individual stroke play (or aren't Tour-level) would poison the ratings.
const EXCLUDE = /q-school|zurich|grant thornton|ryder|presidents cup|team cup|olympic/i;
export const isExcluded = (label = '') => EXCLUDE.test(label);

export async function getJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

/** scoreboard JSON -> { season, events:[{ id, label, start, end }] } */
export function parseCalendar(json) {
  const league = json?.leagues?.[0] || {};
  const events = (league.calendar || []).map((c) => ({
    id: String(c.id), label: c.label || '', start: c.startDate, end: c.endDate,
  }));
  const season = league.season?.year ?? json?.season?.year ?? null;
  return { season, events };
}

/**
 * leaderboard JSON -> { id, name, date, completed, players:[{ id, name, position, startHole,
 *                        rounds:[{ round, score, holes, teeTime }] }] }
 * Team entries (no athlete id) and playoff holes are dropped.
 */
export function parseLeaderboard(json) {
  const ev = json?.events?.[0];
  const comp = ev?.competitions?.[0];
  if (!ev || !comp) return { id: null, name: '', date: null, completed: false, players: [] };
  const completed = ev.status?.type?.completed ?? comp.status?.type?.completed ?? null;

  const players = [];
  for (const c of comp.competitors || []) {
    const a = c.athlete;
    const id = a?.id ?? (c.type === 'athlete' ? c.id : null);
    if (!id || !a?.displayName) continue;
    const rounds = (c.linescores || [])
      .filter((l) => !l.isPlayoff && l.period >= 1 && l.period <= 4)
      .map((l) => ({
        round: l.period,
        score: typeof l.value === 'number' ? l.value : null,
        holes: Array.isArray(l.linescores) ? l.linescores.length : null,
        teeTime: l.teeTime || null,
      }));
    players.push({
      id: String(id),
      name: a.displayName,
      position: c.status?.position?.displayName || null,
      startHole: c.status?.startHole ?? null,
      rounds,
    });
  }
  return { id: String(ev.id), name: ev.name || '', date: ev.date || null, completed, players };
}

/** A round counts only if it's a finished, realistic 18-hole score. */
export function isCompleteRound(r) {
  if (typeof r.score !== 'number' || r.score < 55 || r.score > 95) return false;
  return r.holes == null || r.holes === 18;
}

/** parsed leaderboard -> compact rows [pid, name, round, score] (what gets cached + rated) */
export function completeRows(parsed) {
  const rows = [];
  for (const p of parsed.players) {
    for (const r of p.rounds) if (isCompleteRound(r)) rows.push([p.id, p.name, r.round, r.score]);
  }
  return rows;
}

/** Name key for matching pasted odds to players: accents, punctuation and case removed. */
export function normName(s = '') {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9\s]/g, '').replace(/\s+/g, ' ').trim();
}
