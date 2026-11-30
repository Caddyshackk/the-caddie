import { useEffect, useMemo, useState } from 'react';
import { simulateTournament, parseOdds, devig, expectedValue } from '../lib/golfSim.js';
import { buildField, matchOddsText } from '../lib/field.js';
import { usePersisted } from '../hooks/usePersisted.js';
import { pct, fair, sg, evText, evClass } from '../lib/format.js';

export default function OutrightTab({ data, settings }) {
  const { upcoming, ratings } = data;
  const evKey = upcoming?.id || 'manual';

  // Per-event user inputs, remembered between visits
  const [odds, setOdds] = usePersisted('odds:' + evKey, {});
  const [adj, setAdj] = usePersisted('adj:' + evKey, {});
  const [manualNames, setManualNames] = usePersisted('field:' + evKey, '');

  const [paste, setPaste] = useState('');
  const [pasteMsg, setPasteMsg] = useState('');
  const [results, setResults] = useState(null);
  const [running, setRunning] = useState(false);
  const [sortKey, setSortKey] = useState('win');

  const field = useMemo(
    () => buildField({ upcoming, ratings, unratedSkill: settings.unratedSkill, manualNames }),
    [upcoming, ratings, settings.unratedSkill, manualNames],
  );
  useEffect(() => { setResults(null); }, [evKey]);

  const run = () => {
    setRunning(true);
    setTimeout(() => {
      const t0 = performance.now();
      const sim = simulateTournament(
        field.map((p) => ({ name: p.pid, skill: p.base + (parseFloat(adj[p.pid]) || 0) })),
        { sims: settings.sims, sd: settings.sd, seed: settings.seed, cutTop: settings.cutTop },
      );
      const implied = field.map((p) => parseOdds(odds[p.pid]));
      const priced = implied.filter((x) => x != null).length;
      const nv = priced === field.length ? devig(implied) : implied.map(() => null);
      const byPid = {};
      sim.forEach((r, i) => { byPid[field[i].pid] = { ...r, implied: implied[i], noVig: nv[i], ev: expectedValue(r.win, implied[i]) }; });
      const overround = priced === field.length ? implied.reduce((a, b) => a + b, 0) - 1 : null;
      setResults({ byPid, ms: Math.round(performance.now() - t0), overround, priced });
      setRunning(false);
    }, 20);
  };

  const applyPaste = () => {
    const { matched, unmatched } = matchOddsText(paste, field);
    setOdds((o) => ({ ...o, ...matched }));
    setPasteMsg(`Matched ${Object.keys(matched).length}` + (unmatched.length ? ` · not found: ${unmatched.slice(0, 6).join(', ')}${unmatched.length > 6 ? '…' : ''}` : ''));
  };

  const rows = useMemo(() => {
    const list = field.map((p) => ({ ...p, skill: p.base + (parseFloat(adj[p.pid]) || 0), r: results?.byPid[p.pid] }));
    const val = (x) => (sortKey === 'name' ? x.name : sortKey === 'ev' ? (x.r?.ev ?? -9) : sortKey === 'skill' ? x.skill : (x.r?.[sortKey] ?? x.skill / 100));
    return list.sort((a, b) => (sortKey === 'name' ? val(a).localeCompare(val(b)) : val(b) - val(a)));
  }, [field, adj, results, sortKey]);

  const Th = ({ k, children }) => <th className={sortKey === k ? 'sorted' : ''} onClick={() => setSortKey(k)}>{children}</th>;

  if (!upcoming?.players?.length && data.status !== 'ready') return <p className="muted">Waiting for data…</p>;

  return (
    <section>
      {!upcoming?.players?.length && (
        <div className="card">
          <h3>No field posted yet</h3>
          <p className="muted">ESPN usually posts the field early in tournament week. Until then, paste names (one per line). They're matched to the ratings.</p>
          <textarea rows={6} value={manualNames} onChange={(e) => setManualNames(e.target.value)} placeholder={'Scottie Scheffler\nRory McIlroy\n…'} />
        </div>
      )}

      <div className="card row wrap">
        <button className="go" onClick={run} disabled={running || field.length < 2}>{running ? 'Simulating…' : `Run ${settings.sims.toLocaleString()} sims`}</button>
        <details className="paste">
          <summary>Paste win odds</summary>
          <textarea rows={6} value={paste} onChange={(e) => setPaste(e.target.value)}
            placeholder={'One per line, e.g.\nScottie Scheffler, +350\nRory McIlroy\t9.0\nXander Schauffele 12c'} />
          <div className="row">
            <button onClick={applyPaste}>Match odds</button>
            <button className="ghost" onClick={() => { setOdds({}); setPasteMsg('Cleared'); }}>Clear all odds</button>
            <span className="muted">{pasteMsg}</span>
          </div>
        </details>
        <span className="muted">
          {field.length} players · {field.filter((p) => !p.rated).length} unrated
          {results && ` · ${results.ms} ms`}
          {results?.overround != null && ` · book margin ${(results.overround * 100).toFixed(1)}%`}
          {results && results.priced > 0 && results.overround == null && ` · ${results.priced} priced (no-vig needs every player priced)`}
        </span>
      </div>

      <div className="card tbl">
        <table>
          <thead>
            <tr>
              <Th k="name">Player</Th><Th k="skill">Rating</Th><th>Adj</th><th>Odds</th>
              <Th k="win">Win</Th><Th k="top5">Top 5</Th><Th k="top10">Top 10</Th><Th k="top20">Top 20</Th>
              <Th k="makeCut">Cut</Th><th>Fair</th><th>No-vig</th><Th k="ev">EV</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.pid}>
                <td>{p.name}{!p.rated && <span className="chip">unrated</span>}<span className="sub">{p.rounds ? `${p.rounds} rds` : ''}</span></td>
                <td>{sg(p.skill)}</td>
                <td><input className="num" value={adj[p.pid] ?? ''} placeholder="0"
                  onChange={(e) => setAdj((a) => ({ ...a, [p.pid]: e.target.value }))} title="Manual adjustment in strokes per round (course fit, injury, form…)" /></td>
                <td><input className="odds" value={odds[p.pid] ?? ''} placeholder="odds"
                  onChange={(e) => setOdds((o) => ({ ...o, [p.pid]: e.target.value }))} /></td>
                <td className="b">{pct(p.r?.win)}</td>
                <td>{pct(p.r?.top5)}</td><td>{pct(p.r?.top10)}</td><td>{pct(p.r?.top20)}</td>
                <td>{settings.cutTop > 0 ? pct(p.r?.makeCut, 0) : '—'}</td>
                <td>{p.r ? fair(p.r.win) : '—'}</td>
                <td>{pct(p.r?.noVig)}</td>
                <td className={evClass(p.r?.ev, settings.minEdge)}>{evText(p.r?.ev)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="note">EV is per $1 at the offered price, before any fees. Use the Adj column for things the ratings can't see, such as course fit or an injury.</p>
    </section>
  );
}
