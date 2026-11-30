// Run with: node golfSim.test.mjs
import assert from 'node:assert/strict';
import {
  estimateSkill, simulateGroup, simulateTournament,
  parseOdds, devig, probToAmerican, expectedValue,
} from './golfSim.js';

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);
let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log('  ✓', name); };

console.log('golfSim tests');

test('odds parsing', () => {
  near(parseOdds('+400'), 0.2, 1e-9, '+400');
  near(parseOdds('-150'), 0.6, 1e-9, '-150');
  near(parseOdds('5.0'), 0.2, 1e-9, 'decimal');
  near(parseOdds('4/1'), 0.2, 1e-9, 'fractional');
  near(parseOdds('45c'), 0.45, 1e-9, 'cents');
  near(parseOdds('45%'), 0.45, 1e-9, 'percent');
  assert.equal(parseOdds(''), null);
  assert.equal(parseOdds('abc'), null);
  assert.equal(probToAmerican(0.2), 400);
  assert.equal(probToAmerican(0.6), -150);
});

test('devig sums to target', () => {
  const d = devig([0.4, 0.4, 0.3]);
  near(d.reduce((a, b) => a + b), 1, 1e-9, 'sum');
});

test('EV math', () => {
  near(expectedValue(0.5, 0.45), 0.1111, 1e-3, 'EV');
});

test('skill estimate shrinks small samples toward 0', () => {
  const one = estimateSkill([3]);
  const many = estimateSkill(Array(80).fill(3));
  assert.ok(one < 1 && many > 2.5, `one=${one} many=${many}`);
});

test('3-ball: equal players ~33% each, DH sums to 1', () => {
  const r = simulateGroup([{ name: 'A', skill: 0 }, { name: 'B', skill: 0 }, { name: 'C', skill: 0 }], { sims: 60000 });
  r.forEach((p) => near(p.winDH, 1 / 3, 0.012, p.name));
  near(r.reduce((a, p) => a + p.winDH, 0), 1, 1e-9, 'DH sum');
  const tieRate = r.reduce((a, p) => a + p.tiedForBest, 0);
  assert.ok(tieRate > 0.1, `ties should be common with whole-stroke scores (${tieRate})`);
});

test('3-ball: better player wins more', () => {
  const r = simulateGroup([{ name: 'Good', skill: 2 }, { name: 'Avg', skill: 0 }, { name: 'Avg2', skill: 0 }], { sims: 40000 });
  assert.ok(r[0].winDH > 0.5, `good=${r[0].winDH}`);
});

test('tournament: probability totals are consistent', () => {
  const field = Array.from({ length: 120 }, (_, i) => ({ name: 'P' + i, skill: 2.5 - i * 0.03 }));
  const t0 = Date.now();
  const r = simulateTournament(field, { sims: 10000 });
  const ms = Date.now() - t0;
  const sum = (k) => r.reduce((a, p) => a + p[k], 0);
  near(sum('win'), 1, 1e-9, 'win sum');
  near(sum('top5'), 5, 1e-9, 'top5 sum');
  near(sum('top10'), 10, 1e-9, 'top10 sum');
  near(sum('top20'), 20, 1e-9, 'top20 sum');
  assert.ok(sum('makeCut') >= 65 && sum('makeCut') < 75, `cut=${sum('makeCut')}`);
  assert.ok(r[0].win > r[60].win, 'best > middle');
  console.log(`    120 players × 10k sims in ${ms} ms; top player win ${(r[0].win * 100).toFixed(1)}%`);
});

test('same seed = same result', () => {
  const f = [{ name: 'A', skill: 1 }, { name: 'B', skill: 0 }, { name: 'C', skill: -1 }];
  assert.deepEqual(simulateGroup(f, { seed: 9 }), simulateGroup(f, { seed: 9 }));
});

console.log(`\n${passed} tests passed`);
