/**
 * mockEspn.mjs — generates fake ESPN-shaped JSON with KNOWN player skills.
 * Used by the tests (do ratings recover the true skills?) and by `npm run mock`
 * (an offline stand-in for ESPN so the UI works without network).
 */
import { mulberry32, makeNormal } from './golfSim.js';

export function makeWorld({ seed = 3, nPlayers = 220, nEvents = 34, season = 2026, startDate = '2026-01-08' } = {}) {
  const rng = mulberry32(seed);
  const normal = makeNormal(rng);
  const players = Array.from({ length: nPlayers }, (_, i) => ({
    id: String(100000 + i),
    name: `Mock Player ${String(i + 1).padStart(3, '0')}`,
    // a few stars, a big middle, a weak tail
    skill: +(2.4 - 4.2 * Math.pow(i / (nPlayers - 1), 0.75) + normal() * 0.15).toFixed(2),
  }));

  const t0 = Date.parse(startDate + 'T08:00:00Z');
  const week = 7 * 86400000;
  const events = [];
  for (let e = 0; e < nEvents; e++) {
    const strong = e % 4 === 0;             // every 4th event is a "signature" event
    const weak = e % 4 === 2;               // and some are weak-field opposite events
    const pool = strong ? players.slice(0, 70) : weak ? players.slice(80) : players.slice(0, 190);
    const field = pool.filter(() => rng() < (strong ? 1 : 0.8)).slice(0, strong ? 72 : 144);
    const start = t0 + e * week;
    events.push({
      id: String(401900000 + e),
      label: (strong ? 'Mock Signature ' : weak ? 'Mock Opposite ' : 'Mock Open ') + (e + 1),
      start: new Date(start).toISOString().slice(0, 16) + 'Z',
      end: new Date(start + 3 * 86400000).toISOString().slice(0, 16) + 'Z',
      cut: !strong,
      field,
    });
  }
  return { players, events, season, normal, rng };
}

/** Simulated leaderboard JSON for one event. played = rounds that have been completed. */
export function leaderboardJson(world, ev, { played = 4 } = {}) {
  const { normal } = world;
  const course = normal() * 1.5;
  const roundEffect = [0, 1, 2, 3].map(() => normal() * 1.2);
  const tot = new Map();
  const comps = ev.field.map((p) => ({ p, rounds: [] }));
  for (let r = 0; r < 4; r++) {
    let alive = comps;
    if (ev.cut && r >= 2) {
      const sorted = [...comps].sort((a, b) => tot.get(a.p.id) - tot.get(b.p.id));
      const line = tot.get(sorted[Math.min(64, sorted.length - 1)].p.id);
      alive = comps.filter((c) => tot.get(c.p.id) <= line);
    }
    // tee times: groups of 3 in field order
    alive.forEach((c, i) => {
      const tee = new Date(Date.parse(ev.start) + r * 86400000 + 4 * 3600000 + Math.floor(i / 3) * 11 * 60000)
        .toISOString().slice(0, 16) + 'Z';
      if (r < played) {
        const score = Math.round(71 + course + roundEffect[r] - c.p.skill - 2.8 * normal());
        tot.set(c.p.id, (tot.get(c.p.id) || 0) + score);
        c.rounds.push({ value: score, displayValue: '', period: r + 1, teeTime: tee, isPlayoff: false,
          linescores: Array.from({ length: 18 }, (_, h) => ({ period: h + 1, value: 4 })) });
      } else {
        c.rounds.push({ period: r + 1, teeTime: tee, isPlayoff: false });
      }
    });
  }
  return {
    events: [{
      id: ev.id, name: ev.label, date: ev.start,
      status: { type: { completed: played >= 4 } },
      competitions: [{
        competitors: comps.map((c) => ({
          id: c.p.id, type: 'athlete',
          athlete: { id: c.p.id, displayName: c.p.name },
          status: { position: { displayName: '' } },
          linescores: c.rounds,
        })),
      }],
    }],
  };
}

export function scoreboardJson(world) {
  return {
    leagues: [{
      season: { year: world.season },
      calendar: world.events.map((e) => ({ id: e.id, label: e.label, startDate: e.start, endDate: e.end })),
    }],
    events: [],
  };
}
