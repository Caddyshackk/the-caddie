import { useEffect, useState } from 'react';
import { useCaddieData } from './hooks/useCaddieData.js';
import { loadJSON, saveJSON } from './lib/storage.js';
import { shortDate } from './lib/format.js';
import OutrightTab from './components/OutrightTab.jsx';
import ThreeBallTab from './components/ThreeBallTab.jsx';
import RatingsTab from './components/RatingsTab.jsx';
import SettingsPanel from './components/SettingsPanel.jsx';

export const DEFAULT_SETTINGS = {
  sims: 10000,        // Monte Carlo runs per calculation
  sd: 2.8,            // round-to-round standard deviation, strokes
  cutTop: 65,         // top N + ties make the cut (0 = no cut)
  seed: 12345,        // same seed = same answer
  nEvents: 30,        // how many completed events feed the ratings
  halfLife: 40,       // rounds until a result counts half
  priorRounds: 8,     // shrinkage toward average for small samples
  unratedSkill: -0.5, // skill used for players with no rounds in the data
  minEdge: 0.05,      // EV at or above this is highlighted
};

const TABS = [
  ['outright', 'Outrights'],
  ['threeball', '3-Balls'],
  ['ratings', 'Ratings'],
  ['settings', 'Settings'],
];

export default function App() {
  const [settings, setSettings] = useState(() => ({ ...DEFAULT_SETTINGS, ...loadJSON('settings', {}) }));
  const [tab, setTab] = useState(() => loadJSON('tab', 'outright'));
  useEffect(() => { saveJSON('settings', settings); }, [settings]);
  useEffect(() => { saveJSON('tab', tab); }, [tab]);

  const data = useCaddieData(settings);
  const { status, progress, upcoming, events, error } = data;

  return (
    <div className="app">
      <header className="top">
        <div className="brand">
          <h1>The Caddie</h1>
          <span className="tag">strokes-gained model · free data</span>
        </div>
        <div className="event">
          {upcoming ? (
            <>
              <strong>{upcoming.name}</strong>
              <span>{shortDate(upcoming.start)} – {shortDate(upcoming.end)} · {upcoming.players?.length || 0} in field</span>
            </>
          ) : <span>{status === 'loading' ? 'Loading schedule…' : 'No upcoming event found'}</span>}
        </div>
      </header>

      {status === 'loading' && (
        <div className="loadbar">
          <div style={{ width: progress.total ? `${(100 * progress.done) / progress.total}%` : '8%' }} />
          <span>Loading events {progress.done}/{progress.total || '…'}</span>
        </div>
      )}
      {status === 'error' && (
        <div className="banner err">
          Couldn't load data: {error}
          {import.meta.env.PROD && !import.meta.env.VITE_API_BASE && <> — VITE_API_BASE isn't set, so there's no proxy to reach ESPN (see README).</>}
          <button onClick={() => data.reload()}>Retry</button>
        </div>
      )}

      <nav className="tabs">
        {TABS.map(([k, label]) => (
          <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{label}</button>
        ))}
        <span className="meta">{events.length ? `${events.length} events · ${data.ratings.size} players rated` : ''}</span>
      </nav>

      <main>
        {tab === 'outright' && <OutrightTab data={data} settings={settings} />}
        {tab === 'threeball' && <ThreeBallTab data={data} settings={settings} />}
        {tab === 'ratings' && <RatingsTab data={data} />}
        {tab === 'settings' && <SettingsPanel settings={settings} setSettings={setSettings} defaults={DEFAULT_SETTINGS} data={data} />}
      </main>
    </div>
  );
}
