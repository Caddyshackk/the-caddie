import { useMemo, useState } from 'react';
import { normName } from '../lib/espn.js';
import { sg, shortDate } from '../lib/format.js';

export default function RatingsTab({ data }) {
  const { ratings, upcoming, events, failed } = data;
  const [q, setQ] = useState('');
  const [fieldOnly, setFieldOnly] = useState(false);
  const [minRounds, setMinRounds] = useState(8);

  const inField = useMemo(() => new Set((upcoming?.players || []).map((p) => p.id)), [upcoming]);
  const list = useMemo(() => {
    const nq = normName(q);
    return [...ratings.values()]
      .filter((r) => r.rounds >= minRounds || inField.has(r.pid))
      .filter((r) => !fieldOnly || inField.has(r.pid))
      .filter((r) => !nq || normName(r.name).includes(nq))
      .sort((a, b) => b.skill - a.skill);
  }, [ratings, q, fieldOnly, minRounds, inField]);

  return (
    <section>
      <div className="card row wrap">
        <input className="search" placeholder="Search players" value={q} onChange={(e) => setQ(e.target.value)} />
        <label className="inline"><input type="checkbox" checked={fieldOnly} onChange={(e) => setFieldOnly(e.target.checked)} disabled={!inField.size} /> This week's field only</label>
        <label className="inline">Min rounds <input className="num" type="number" min="0" value={minRounds} onChange={(e) => setMinRounds(+e.target.value || 0)} /></label>
        <span className="muted">{list.length} shown</span>
      </div>

      <div className="card tbl">
        <table>
          <thead><tr><th>#</th><th className="left">Player</th><th>Rating</th><th>Rounds</th><th>Last 8 rounds (adj. SG)</th><th className="left">Last event</th></tr></thead>
          <tbody>
            {list.slice(0, 400).map((r, i) => (
              <tr key={r.pid}>
                <td className="muted">{i + 1}</td>
                <td className="left">{r.name}{inField.has(r.pid) && <span className="chip on">in field</span>}</td>
                <td className="b">{sg(r.skill)}</td>
                <td>{r.rounds}</td>
                <td className="spark">{r.recent.map((x, j) => (
                  <span key={j} className={x >= 0 ? 'up' : 'dn'} style={{ height: `${Math.min(100, 12 + Math.abs(x) * 14)}%` }} title={sg(x)} />
                ))}</td>
                <td className="muted left">{r.lastEvent} · {shortDate(r.lastDate)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <details className="card">
        <summary>{events.length} events used{failed?.length ? ` · ${failed.length} failed` : ''}</summary>
        <ul className="evlist">
          {[...events].reverse().map((e) => <li key={e.id}>{shortDate(e.date)} · {e.name} <span className="muted">({e.rows.length} rounds)</span></li>)}
          {failed?.map((f) => <li key={f} className="neg">{f}</li>)}
        </ul>
      </details>
      <p className="note">Rating = expected strokes beaten against an average field per round, recency-weighted and adjusted for field strength. Players with few rounds are pulled toward 0.</p>
    </section>
  );
}
