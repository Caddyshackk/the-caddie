// Run with: npm test   (or: node --test src/lib/)
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWorld, leaderboardJson, scoreboardJson } from './mockEspn.mjs';
import { parseLeaderboard, parseCalendar, completeRows, isCompleteRound, normName, isExcluded } from './espn.js';
import { buildRatings } from './ratings.js';

const corr = (xs, ys) => {
  const n = xs.length, mx = xs.reduce((a, b) => a + b) / n, my = ys.reduce((a, b) => a + b) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; syy += (ys[i] - my) ** 2; }
  return sxy / Math.sqrt(sxx * syy);
};

test('parseCalendar reads season + events', () => {
  const w = makeWorld({ nEvents: 5 });
  const cal = parseCalendar(scoreboardJson(w));
  assert.equal(cal.season, 2026);
  assert.equal(cal.events.length, 5);
  assert.ok(cal.events[0].id && cal.events[0].start && cal.events[0].end);
});

test('parseLeaderboard + completeRows: only finished rounds count', () => {
  const w = makeWorld({ nEvents: 2 });
  const lb = parseLeaderboard(leaderboardJson(w, w.events[1], { played: 2 }));
  assert.equal(lb.completed, false);
  assert.ok(lb.players.length > 50);
  const rows = completeRows(lb);
  assert.ok(rows.every((r) => r[2] <= 2), 'unplayed rounds 3-4 must be skipped');
  assert.equal(isCompleteRound({ score: 70, holes: 12 }), false, 'partial round rejected');
  assert.equal(isCompleteRound({ score: 70, holes: 18 }), true);
  assert.equal(isCompleteRound({ score: 0, holes: null }), false);
});

test('team entries and playoffs are dropped', () => {
  const json = { events: [{ id: '1', name: 'X', competitions: [{ competitors: [
    { id: '9', type: 'team', athlete: null, linescores: [{ period: 1, value: 60 }] },
    { id: '5', type: 'athlete', athlete: { id: '5', displayName: 'Solo Guy' },
      linescores: [{ period: 1, value: 70 }, { period: 5, value: 4, isPlayoff: true }] },
  ] }] }] };
  const lb = parseLeaderboard(json);
  assert.equal(lb.players.length, 1);
  assert.equal(lb.players[0].rounds.length, 1);
});

test('name matching + exclusions', () => {
  assert.equal(normName('Ludvig Åberg'), 'ludvig aberg');
  assert.equal(normName("  Tom  O'Kim. "), 'tom okim');
  assert.ok(isExcluded('Zurich Classic of New Orleans'));
  assert.ok(isExcluded('PGA TOUR Q-School presented by Korn Ferry'));
  assert.ok(!isExcluded('The RSM Classic'));
});

test('ratings recover true skill (and handle weak/strong fields)', () => {
  const w = makeWorld({ seed: 11, nEvents: 34 });
  const events = w.events.map((e) => {
    const lb = parseLeaderboard(leaderboardJson(w, e));
    return { id: e.id, name: e.label, date: e.start, rows: completeRows(lb) };
  });
  const ratings = buildRatings(events, { halfLife: 1000, priorRounds: 4 });
  const truth = new Map(w.players.map((p) => [p.id, p.skill]));
  const rated = [...ratings.values()].filter((r) => r.rounds >= 20);
  const c = corr(rated.map((r) => r.skill), rated.map((r) => truth.get(r.pid)));
  console.log(`    ${rated.length} players with 20+ rounds, correlation with true skill = ${c.toFixed(3)}`);
  assert.ok(c > 0.9, `correlation ${c}`);

  // Field-strength check: weak-field-only players must not be rated like stars.
  const weakOnly = rated.filter((r) => Number(r.pid) - 100000 >= 190);
  const stars = rated.filter((r) => Number(r.pid) - 100000 < 15);
  const avg = (a) => a.reduce((s, r) => s + r.skill, 0) / a.length;
  assert.ok(avg(stars) - avg(weakOnly) > 2, `stars ${avg(stars)} vs weak ${avg(weakOnly)}`);
});

test('without field adjustment weak-field players would look too good', () => {
  const w = makeWorld({ seed: 11, nEvents: 34 });
  const events = w.events.map((e) => ({ id: e.id, name: e.label, date: e.start, rows: completeRows(parseLeaderboard(leaderboardJson(w, e))) }));
  const truth = new Map(w.players.map((p) => [p.id, p.skill]));
  const err = (iters) => {
    const r = buildRatings(events, { iterations: iters, halfLife: 1000, priorRounds: 4 });
    const list = [...r.values()].filter((x) => x.rounds >= 20);
    // mean absolute error after removing any constant offset
    const off = list.reduce((s, x) => s + (x.skill - truth.get(x.pid)), 0) / list.length;
    return list.reduce((s, x) => s + Math.abs(x.skill - truth.get(x.pid) - off), 0) / list.length;
  };
  const raw = err(1), adjusted = err(5);
  console.log(`    mean abs error: 1 pass ${raw.toFixed(2)} → 5 passes ${adjusted.toFixed(2)} strokes`);
  assert.ok(adjusted < raw, 'iterating the field adjustment should reduce error');
});
