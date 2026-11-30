/**
 * ratings.js — turn raw round scores into strokes-gained skill ratings.
 *
 * Step 1  raw SG for a round = field average score that round − player's score
 *         (so beating the field by 3 shots = +3, whatever the course or weather).
 * Step 2  field-strength adjustment: beating a weak field is worth less than beating a strong one.
 *         adjusted = raw + average rating of the players in that round's field.
 *         Ratings and field strengths depend on each other, so we iterate a few times.
 * Step 3  each player's rating = estimateSkill(adjusted rounds, most recent first):
 *         recency-weighted and shrunk toward 0 for players with few rounds.
 * 0 = an average player in the fields loaded (roughly an average PGA Tour field).
 */
import { estimateSkill } from './golfSim.js';

const MIN_FIELD = 10; // ignore rounds with tiny fields (no reliable field average)

/**
 * events: [{ id, name, date, rows: [[pid, name, round, score], ...] }]
 * returns Map pid -> { pid, name, skill, rounds, lastEvent, lastDate, recent }
 */
export function buildRatings(events, opts = {}) {
  const { iterations = 5, halfLife = 40, priorRounds = 8, maxRounds = 150 } = opts;

  // One group per event-round, holding each player's raw SG
  const groups = [];
  const names = new Map();
  const lastSeen = new Map();
  for (const ev of events) {
    const byRound = new Map();
    for (const [pid, name, round, score] of ev.rows) {
      if (!byRound.has(round)) byRound.set(round, []);
      byRound.get(round).push({ pid, score });
      names.set(pid, name);
      const t = Date.parse(ev.date) || 0;
      if (!lastSeen.has(pid) || lastSeen.get(pid).t < t) lastSeen.set(pid, { t, name: ev.name, date: ev.date });
    }
    for (const [round, list] of byRound) {
      if (list.length < MIN_FIELD) continue;
      const mean = list.reduce((a, x) => a + x.score, 0) / list.length;
      groups.push({
        t: (Date.parse(ev.date) || 0) + round, // orders rounds within an event
        rows: list.map((x) => ({ pid: x.pid, raw: mean - x.score })),
      });
    }
  }
  groups.sort((a, b) => b.t - a.t); // most recent first

  let strength = groups.map(() => 0);
  let rating = new Map();
  let per = new Map();
  for (let it = 0; it < iterations; it++) {
    per = new Map();
    groups.forEach((g, gi) => {
      for (const x of g.rows) {
        if (!per.has(x.pid)) per.set(x.pid, []);
        per.get(x.pid).push(x.raw + strength[gi]);
      }
    });
    rating = new Map();
    for (const [pid, arr] of per) rating.set(pid, estimateSkill(arr.slice(0, maxRounds), { halfLife, priorRounds }));

    // Re-center so the average appearance is 0 (keeps the scale from drifting)
    let s = 0, n = 0;
    for (const g of groups) for (const x of g.rows) { s += rating.get(x.pid); n++; }
    const c = n ? s / n : 0;
    for (const [k, v] of rating) rating.set(k, v - c);

    strength = groups.map((g) => g.rows.reduce((a, x) => a + rating.get(x.pid), 0) / g.rows.length);
  }

  const out = new Map();
  for (const [pid, skill] of rating) {
    const arr = per.get(pid);
    const last = lastSeen.get(pid);
    out.set(pid, {
      pid, name: names.get(pid), skill, rounds: arr.length,
      lastEvent: last?.name || '', lastDate: last?.date || null,
      recent: arr.slice(0, 8),
    });
  }
  return out;
}
