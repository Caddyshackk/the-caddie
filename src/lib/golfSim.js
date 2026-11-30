/**
 * golfSim.js — strokes-gained Monte Carlo engine for golf 3-balls, matchups and outrights.
 * Pure ES module, no dependencies. Runs in the browser, a Cloudflare Worker, or Node 18+.
 *
 * Model: a player's round = skill (strokes-gained per round vs. an average field player)
 *        + Normal(0, sd). Round scores are rounded to whole strokes so ties happen the way
 *        they do in real golf, and dead-heat rules can be applied.
 *
 * Exports:
 *   estimateSkill(rounds, opts)        -> SG/round rating from recent rounds (most recent FIRST)
 *   simulateGroup(players, opts)       -> 3-ball / 2-ball matchup probabilities (one round)
 *   simulateTournament(field, opts)    -> win / top-N / make-cut probabilities (72 holes + cut)
 *   parseOdds, devig, probToAmerican, expectedValue, formatAmerican  -> odds helpers
 *   mulberry32, makeNormal             -> seeded RNG (same seed = same results)
 */

// ---------------------------------------------------------------- RNG
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Marsaglia polar method: standard normal draws from a uniform RNG
export function makeNormal(rng) {
  let spare = null;
  return function () {
    if (spare !== null) { const s = spare; spare = null; return s; }
    let u, v, s;
    do { u = rng() * 2 - 1; v = rng() * 2 - 1; s = u * u + v * v; } while (s === 0 || s >= 1);
    const m = Math.sqrt((-2 * Math.log(s)) / s);
    spare = v * m;
    return u * m;
  };
}

// ---------------------------------------------------------------- Skill rating
/**
 * Weighted average of recent SG:Total rounds, shrunk toward priorMean.
 * rounds: array of SG values, MOST RECENT FIRST. null/NaN entries are skipped.
 * halfLife: a round this many rounds back counts half as much as the latest one.
 * priorRounds: how many "average" rounds to blend in (protects small samples).
 */
export function estimateSkill(rounds, opts = {}) {
  const { halfLife = 40, priorRounds = 8, priorMean = 0 } = opts;
  let sw = 0, swx = 0;
  rounds.forEach((x, i) => {
    if (x === null || x === undefined || Number.isNaN(x)) return;
    const w = Math.pow(0.5, i / halfLife);
    sw += w; swx += w * x;
  });
  return (swx + priorRounds * priorMean) / (sw + priorRounds);
}

// One round, in strokes relative to field average (lower is better)
function roundScore(skill, sd, normal) {
  return Math.round(-skill - sd * normal());
}

// ---------------------------------------------------------------- 3-balls / matchups
/**
 * players: [{ name, skill, sd? }]  (2 = round matchup, 3 = 3-ball, any n works)
 * Returns per player:
 *   winDH       – win probability with dead-heat credit (2-way tie = 1/2). Use this for EV
 *                 on books that settle 3-balls by dead heat.
 *   winSolo     – probability of winning outright (no tie)
 *   tiedForBest – probability of sharing the low score (a push on 2-ball/tie-refund markets)
 */
export function simulateGroup(players, opts = {}) {
  const { sims = 20000, sd = 2.8, seed = 12345 } = opts;
  const n = players.length;
  const normal = makeNormal(mulberry32(seed));
  const dh = new Float64Array(n), solo = new Float64Array(n), tied = new Float64Array(n);
  const s = new Array(n);

  for (let k = 0; k < sims; k++) {
    let best = Infinity;
    for (let i = 0; i < n; i++) {
      s[i] = roundScore(players[i].skill, players[i].sd ?? sd, normal);
      if (s[i] < best) best = s[i];
    }
    let cnt = 0;
    for (let i = 0; i < n; i++) if (s[i] === best) cnt++;
    for (let i = 0; i < n; i++) {
      if (s[i] !== best) continue;
      dh[i] += 1 / cnt;
      if (cnt === 1) solo[i]++; else tied[i]++;
    }
  }

  return players.map((p, i) => ({
    name: p.name,
    skill: p.skill,
    winDH: dh[i] / sims,
    winSolo: solo[i] / sims,
    tiedForBest: tied[i] / sims,
  }));
}

// ---------------------------------------------------------------- Outrights
/**
 * field: [{ name, skill, sd? }]
 * opts.cutTop: top N and ties make the cut after cutAfter rounds (0 = no cut, e.g. no-cut events)
 * Ties for the win go to a random playoff. Top-N places use dead-heat shares.
 */
export function simulateTournament(field, opts = {}) {
  const {
    sims = 10000, sd = 2.8, seed = 12345,
    rounds = 4, cutAfter = 2, cutTop = 65, topN = [5, 10, 20],
  } = opts;
  const n = field.length;
  const rng = mulberry32(seed);
  const normal = makeNormal(rng);
  const sk = field.map((p) => p.skill);
  const sds = field.map((p) => p.sd ?? sd);

  const win = new Float64Array(n), made = new Float64Array(n);
  const top = topN.map(() => new Float64Array(n));
  const tot = new Float64Array(n);
  const alive = new Uint8Array(n);
  const idx = Array.from({ length: n }, (_, i) => i);
  const hasCut = cutTop > 0 && cutTop < n && cutAfter < rounds;

  for (let k = 0; k < sims; k++) {
    for (let i = 0; i < n; i++) {
      tot[i] = 0;
      for (let r = 0; r < cutAfter; r++) tot[i] += roundScore(sk[i], sds[i], normal);
    }

    let cutScore = Infinity;
    if (hasCut) {
      idx.sort((a, b) => tot[a] - tot[b]);
      cutScore = tot[idx[cutTop - 1]];
    }

    const live = [];
    for (let i = 0; i < n; i++) {
      alive[i] = tot[i] <= cutScore ? 1 : 0;
      if (!alive[i]) continue;
      made[i]++;
      for (let r = cutAfter; r < rounds; r++) tot[i] += roundScore(sk[i], sds[i], normal);
      live.push(i);
    }
    live.sort((a, b) => tot[a] - tot[b]);

    // Winner (random playoff among anyone tied for the lead)
    const lead = tot[live[0]];
    let c = 0;
    while (c < live.length && tot[live[c]] === lead) c++;
    win[live[Math.floor(rng() * c)]]++;

    // Top-N with dead heat
    topN.forEach((N, t) => {
      if (N >= live.length) { for (const i of live) top[t][i]++; return; }
      const th = tot[live[N - 1]];
      let better = 0;
      while (tot[live[better]] < th) better++;
      let end = better;
      while (end < live.length && tot[live[end]] === th) end++;
      const share = (N - better) / (end - better);
      for (let j = 0; j < better; j++) top[t][live[j]]++;
      for (let j = better; j < end; j++) top[t][live[j]] += share;
    });
  }

  return field.map((p, i) => {
    const o = { name: p.name, skill: p.skill, win: win[i] / sims, makeCut: made[i] / sims };
    topN.forEach((N, t) => { o['top' + N] = top[t][i] / sims; });
    return o;
  });
}

// ---------------------------------------------------------------- Odds helpers
/**
 * Any common price format -> implied probability (0–1), or null if unreadable.
 *   "+450" / "-120"  American
 *   "5.5"            decimal (anything > 1 without a sign)
 *   "9/2"            fractional
 *   "45c" / "45¢"    prediction-market cents (Kalshi, Polymarket)
 *   "45%" or "0.45"  probability
 */
export function parseOdds(input) {
  if (input === null || input === undefined) return null;
  const s = String(input).trim().toLowerCase().replace(/\s/g, '');
  if (!s) return null;
  if (/^[+-]\d+(\.\d+)?$/.test(s)) {
    const a = parseFloat(s);
    if (Math.abs(a) < 100) return null;
    return a > 0 ? 100 / (a + 100) : -a / (-a + 100);
  }
  if (/^\d+(\.\d+)?(c|¢)$/.test(s)) return parseFloat(s) / 100;
  if (/^\d+(\.\d+)?%$/.test(s)) return parseFloat(s) / 100;
  if (/^\d+(\.\d+)?\/\d+(\.\d+)?$/.test(s)) {
    const [a, b] = s.split('/').map(parseFloat);
    return b > 0 ? 1 / (a / b + 1) : null;
  }
  const x = parseFloat(s);
  if (!isFinite(x)) return null;
  if (x > 1) return 1 / x;
  if (x > 0 && x < 1) return x;
  return null;
}

/** Remove the book's margin by scaling implied probs so they sum to target (1 for win, N for top-N). */
export function devig(probs, target = 1) {
  const sum = probs.reduce((a, b) => a + (b || 0), 0);
  return probs.map((p) => (p == null || sum === 0 ? null : (p * target) / sum));
}

export function probToAmerican(p) {
  if (!(p > 0 && p < 1)) return null;
  return p >= 0.5 ? Math.round((-100 * p) / (1 - p)) : Math.round((100 * (1 - p)) / p);
}

export function formatAmerican(a) {
  return a == null ? '—' : (a > 0 ? '+' : '') + a;
}

/**
 * EV per $1 staked at the OFFERED price (impliedProb straight from the book/market, not devigged).
 * For 3-balls use winDH as modelProb so dead-heat payouts are accounted for.
 * Prediction-market fees are not included.
 */
export function expectedValue(modelProb, impliedProb) {
  if (!(impliedProb > 0) || modelProb == null) return null;
  return modelProb / impliedProb - 1;
}
