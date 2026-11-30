/**
 * Offline stand-in for ESPN/the Worker, with fake players and known skills.
 *   npm run mock                      (serves on http://localhost:8787)
 *   VITE_API_BASE=http://localhost:8787 npm run dev
 * The last mock event starts in 3 days and has a field + tee times, but no scores yet.
 */
import http from 'node:http';
import { makeWorld, leaderboardJson, scoreboardJson } from '../src/lib/mockEspn.mjs';

const PORT = Number(process.env.PORT || 8787);
const N = 34;
const day = 86400000;
const firstStart = new Date(Date.now() + 3 * day - (N - 1) * 7 * day).toISOString().slice(0, 10);
const world = makeWorld({ nEvents: N, startDate: firstStart });

const boards = new Map(world.events.map((e, i) => [e.id, leaderboardJson(world, e, { played: i === N - 1 ? 0 : 4 })]));
const scoreboard = scoreboardJson(world);

http.createServer((req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const send = (code, body) => {
    res.writeHead(code, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
    res.end(JSON.stringify(body));
  };
  if (url.pathname === '/scoreboard') return send(200, scoreboard);
  if (url.pathname === '/leaderboard') {
    const b = boards.get(url.searchParams.get('event'));
    return b ? send(200, b) : send(404, { error: 'unknown event' });
  }
  send(404, { error: 'not found' });
}).listen(PORT, () => console.log(`Mock ESPN on http://localhost:${PORT} (${N} events, next one: ${world.events[N - 1].label})`));
