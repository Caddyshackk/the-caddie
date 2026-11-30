import { clearCache } from '../lib/storage.js';
import { API } from '../lib/espn.js';

const FIELDS = [
  ['sims', 'Simulations', 1000, 'More = steadier numbers, slower. 10k is plenty for outrights.'],
  ['sd', 'Round SD (strokes)', 0.1, 'Round-to-round randomness. 2.7–2.9 is typical for Tour players.'],
  ['cutTop', 'Cut (top N + ties)', 1, 'Set to 0 for no-cut events (signature events, Hero, Tour Championship).'],
  ['seed', 'Random seed', 1, 'Same seed + same inputs = same results.'],
  ['nEvents', 'Events in ratings', 1, 'How many completed events to load. Changing it reloads data.'],
  ['halfLife', 'Recency half-life (rounds)', 1, 'A result this many rounds back counts half as much.'],
  ['priorRounds', 'Shrinkage (rounds)', 1, 'How many "average" rounds are blended in, to protect small samples.'],
  ['unratedSkill', 'Unrated player skill', 0.1, 'Used for players with no rounds in the data (rookies, Monday qualifiers).'],
  ['minEdge', 'Highlight EV at or above', 0.01, '0.05 = +5%.'],
];

export default function SettingsPanel({ settings, setSettings, defaults, data }) {
  const set = (k, v) => setSettings((s) => ({ ...s, [k]: v }));
  return (
    <section>
      <div className="card settings">
        {FIELDS.map(([k, label, step, help]) => (
          <label key={k}>
            <span>{label}</span>
            <input type="number" step={step} value={settings[k]}
              onChange={(e) => { const v = parseFloat(e.target.value); if (!Number.isNaN(v)) set(k, v); }} />
            <small>{help}</small>
          </label>
        ))}
      </div>
      <div className="card row wrap">
        <button onClick={() => setSettings(defaults)}>Reset to defaults</button>
        <button onClick={() => data.reload()}>Reload data</button>
        <button className="ghost" onClick={() => { clearCache(); data.reload(true); }}>Clear cache + full reload</button>
        <span className="muted">Data source: {API} {data.loadedAt && `· loaded ${data.loadedAt.toLocaleTimeString()}`}</span>
      </div>
    </section>
  );
}
