import { useMemo, useState } from 'react';
import { simulateGroup, parseOdds, devig, expectedValue } from '../lib/golfSim.js';
import { buildField } from '../lib/field.js';
import { usePersisted } from '../hooks/usePersisted.js';
import { pct, fair, sg, evText, evClass } from '../lib/format.js';

const newId = () => Math.random().toString(36).slice(2, 9);

/** Group the field by tee time (and starting hole, if ESPN gives one) for a round. */
function groupsFromTeeTimes(players, round) {
  const map = new Map();
  for (const p of players) {
    const r = p.rounds?.find((x) => x.round === round);
    if (!r?.teeTime) continue;
    const key = r.teeTime + '|' + (p.startHole ?? '');
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(p.id);
  }
  const groups = [], skipped = [];
  for (const [key, pids] of [...map].sort((a, b) => a[0].localeCompare(b[0]))) {
    if (pids.length >= 2 && pids.length <= 3) groups.push({ id: newId(), pids, odds: pids.map(() => '') });
    else skipped.push(key);
  }
  return { groups, skipped };
}

export default function ThreeBallTab({ data, settings }) {
  const { upcoming, ratings } = data;
  const evKey = upcoming?.id || 'manual';
  const [round, setRound] = usePersisted('3b-round:' + evKey, 1);
  const [groups, setGroups] = usePersisted(`3b:${evKey}:r${round}`, []);
  const [results, setResults] = useState({});
  const [msg, setMsg] = useState('');

  // Player options: the event field if posted, otherwise everyone rated
  const options = useMemo(() => {
    const f = buildField({ upcoming, ratings, unratedSkill: settings.unratedSkill });
    const list = f.length ? f : [...ratings.values()].map((r) => ({ pid: r.pid, name: r.name, base: r.skill, rated: true }));
    return list.sort((a, b) => a.name.localeCompare(b.name));
  }, [upcoming, ratings, settings.unratedSkill]);
  const byPid = useMemo(() => new Map(options.map((o) => [o.pid, o])), [options]);

  const update = (gid, fn) => setGroups((gs) => gs.map((g) => (g.id === gid ? fn(g) : g)));

  const autoBuild = () => {
    const { groups: gs, skipped } = groupsFromTeeTimes(upcoming?.players || [], round);
    if (!gs.length) { setMsg(`No round ${round} tee times posted yet. Add groups by hand.`); return; }
    setGroups(gs);
    setResults({});
    setMsg(`Built ${gs.length} groups from tee times` + (skipped.length ? ` · ${skipped.length} tee slots skipped (more than 3 players share a time; add those by hand)` : ''));
  };

  const runAll = () => {
    const out = {};
    for (const g of groups) {
      const pids = g.pids.filter(Boolean);
      if (pids.length < 2) continue;
      const players = pids.map((pid) => ({ name: pid, skill: byPid.get(pid)?.base ?? settings.unratedSkill }));
      const sim = simulateGroup(players, { sims: Math.max(settings.sims, 20000), sd: settings.sd, seed: settings.seed });
      const implied = g.pids.map((pid, i) => (pid ? parseOdds(g.odds[i]) : null)).filter((_, i) => g.pids[i]);
      const all = implied.every((x) => x != null);
      const nv = all ? devig(implied) : implied.map(() => null);
      out[g.id] = {
        rows: sim.map((r, i) => ({ ...r, implied: implied[i], noVig: nv[i], ev: expectedValue(r.winDH, implied[i]) })),
        overround: all ? implied.reduce((a, b) => a + b, 0) - 1 : null,
      };
    }
    setResults(out);
  };

  return (
    <section>
      <div className="card row wrap">
        <label className="inline">Round
          <select value={round} onChange={(e) => { setRound(+e.target.value); setResults({}); }}>
            {[1, 2, 3, 4].map((r) => <option key={r} value={r}>R{r}</option>)}
          </select>
        </label>
        <button onClick={autoBuild} disabled={!upcoming?.players?.length}>Build from tee times</button>
        <button onClick={() => setGroups((gs) => [...gs, { id: newId(), pids: ['', '', ''], odds: ['', '', ''] }])}>+ Add group</button>
        <button className="go" onClick={runAll} disabled={!groups.length}>Run all</button>
        {groups.length > 0 && <button className="ghost" onClick={() => { setGroups([]); setResults({}); }}>Clear</button>}
        <span className="muted">{msg}</span>
      </div>

      {!groups.length && <p className="muted pad">No groups yet. Build them from tee times once they're posted (usually Tuesday), or add them by hand. Two players makes a round matchup.</p>}

      <div className="groups">
        {groups.map((g) => {
          const res = results[g.id];
          return (
            <div className="card group" key={g.id}>
              <table>
                <thead><tr><th>Player</th><th>Rating</th><th>Odds</th><th>Win (DH)</th><th>Tie</th><th>Fair</th><th>No-vig</th><th>EV</th></tr></thead>
                <tbody>
                  {g.pids.map((pid, i) => {
                    const r = res?.rows?.[g.pids.slice(0, i).filter(Boolean).length];
                    return (
                      <tr key={i}>
                        <td>
                          <select value={pid} onChange={(e) => update(g.id, (x) => ({ ...x, pids: x.pids.map((p, j) => (j === i ? e.target.value : p)) }))}>
                            <option value="">{i === 2 ? '— none (2-ball) —' : '— pick —'}</option>
                            {options.map((o) => <option key={o.pid} value={o.pid}>{o.name}</option>)}
                          </select>
                        </td>
                        <td>{pid ? sg(byPid.get(pid)?.base ?? settings.unratedSkill) : ''}</td>
                        <td><input className="odds" value={g.odds[i] || ''} placeholder="odds"
                          onChange={(e) => update(g.id, (x) => ({ ...x, odds: x.odds.map((o, j) => (j === i ? e.target.value : o)) }))} /></td>
                        <td className="b">{pid && r ? pct(r.winDH) : ''}</td>
                        <td>{pid && r ? pct(r.tiedForBest) : ''}</td>
                        <td>{pid && r ? fair(r.winDH) : ''}</td>
                        <td>{pid && r ? pct(r.noVig) : ''}</td>
                        <td className={pid && r ? evClass(r.ev, settings.minEdge) : ''}>{pid && r ? evText(r.ev) : ''}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <div className="row">
                {res?.overround != null && <span className="muted">Book margin {(res.overround * 100).toFixed(1)}%</span>}
                <button className="ghost right" onClick={() => setGroups((gs) => gs.filter((x) => x.id !== g.id))}>Remove</button>
              </div>
            </div>
          );
        })}
      </div>
      <p className="note">Win (DH) gives tied players a dead-heat share, which is how most books settle 3-balls. EV uses it, so dead-heat payouts are already accounted for.</p>
    </section>
  );
}
