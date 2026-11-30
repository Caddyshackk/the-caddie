import { normName } from './espn.js';

/**
 * Field for the sim: ESPN's field if posted, otherwise names typed/pasted by the user.
 * Each entry: { pid, name, base (rating), rounds, rated }
 */
export function buildField({ upcoming, ratings, unratedSkill, manualNames = '' }) {
  const byName = new Map();
  for (const r of ratings.values()) byName.set(normName(r.name), r);

  let people;
  if (upcoming?.players?.length) {
    people = upcoming.players.map((p) => ({ pid: p.id, name: p.name }));
  } else {
    people = manualNames.split(/\r?\n/).map((s) => s.trim()).filter(Boolean).map((name) => {
      const r = byName.get(normName(name));
      return { pid: r ? r.pid : 'manual:' + normName(name), name: r ? r.name : name };
    });
  }
  const seen = new Set();
  return people.filter((p) => !seen.has(p.pid) && seen.add(p.pid)).map((p) => {
    const r = ratings.get(p.pid);
    return { pid: p.pid, name: p.name, base: r ? r.skill : unratedSkill, rounds: r ? r.rounds : 0, rated: !!r };
  });
}

/**
 * Paste "Name, +2500" / "Name<TAB>25.0" / "Name 45c" lines -> { matched: {pid: odds}, unmatched: [] }
 * Also matches "Last, First" and "Last First" orderings.
 */
export function matchOddsText(text, entries) {
  const idx = new Map();
  for (const e of entries) {
    const n = normName(e.name);
    idx.set(n, e.pid);
    const parts = n.split(' ');
    if (parts.length > 1) idx.set([parts[parts.length - 1], ...parts.slice(0, -1)].join(' '), e.pid);
  }
  const matched = {}, unmatched = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    let name, odds;
    const cells = line.split(/\t|,(?=[^,]*$)/); // last comma or a tab separates the price
    if (cells.length >= 2) { name = cells.slice(0, -1).join(' '); odds = cells[cells.length - 1]; }
    else { const m = line.match(/^(.*\S)\s+(\S+)$/); if (!m) { unmatched.push(line); continue; } name = m[1]; odds = m[2]; }
    const pid = idx.get(normName(name.replace(',', ' ')));
    if (pid) matched[pid] = odds.trim(); else unmatched.push(name.trim());
  }
  return { matched, unmatched };
}
