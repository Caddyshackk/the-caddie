/**
 * The Caddie — Cloudflare Worker proxy for ESPN's public golf JSON.
 *
 * Serves the same two paths the app uses:
 *   GET /scoreboard?dates=YYYYMMDD
 *   GET /leaderboard?league=pga&event=ID[&final=1]
 * Adds CORS, and caches at Cloudflare's edge: 5 minutes for live/upcoming data,
 * 30 days for completed events (the app sends final=1 for those).
 * The Worker only streams responses through (no JSON parsing), so it stays well inside
 * the free plan's CPU limit.
 */
const ROUTES = {
  '/scoreboard': 'https://site.api.espn.com/apis/site/v2/sports/golf/pga/scoreboard',
  '/leaderboard': 'https://site.api.espn.com/apis/site/v2/sports/golf/leaderboard',
};
const FORWARD_PARAMS = ['dates', 'event', 'league'];
const SHORT_TTL = 300;
const LONG_TTL = 30 * 86400;

function corsHeaders(req, env) {
  const allowed = (env.ALLOWED_ORIGINS || '*').split(',').map((s) => s.trim());
  const origin = req.headers.get('Origin') || '';
  const allow = allowed.includes('*') ? '*' : allowed.includes(origin) ? origin : allowed[0];
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    Vary: 'Origin',
  };
}

export default {
  async fetch(req, env, ctx) {
    const cors = corsHeaders(req, env);
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (req.method !== 'GET') return new Response('Method not allowed', { status: 405, headers: cors });

    const url = new URL(req.url);
    const base = ROUTES[url.pathname];
    if (!base) return new Response('Not found', { status: 404, headers: cors });

    const upstream = new URL(base);
    for (const k of FORWARD_PARAMS) {
      const v = url.searchParams.get(k);
      if (v != null && /^[\w-]{1,20}$/.test(v)) upstream.searchParams.set(k, v);
    }
    const final = url.searchParams.get('final') === '1';
    const ttl = final ? LONG_TTL : SHORT_TTL;

    const cache = caches.default;
    const cacheKey = new Request(upstream.toString() + (final ? '&_final=1' : ''));
    let res = await cache.match(cacheKey);

    if (!res) {
      const up = await fetch(upstream.toString(), {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
        },
      });
      if (!up.ok) return new Response(`ESPN returned ${up.status} for ${upstream.pathname}`, { status: 502, headers: cors });
      res = new Response(up.body, up);
      res.headers.set('Cache-Control', `public, max-age=${ttl}`);
      ctx.waitUntil(cache.put(cacheKey, res.clone()));
    }

    const out = new Response(res.body, res);
    for (const [k, v] of Object.entries(cors)) out.headers.set(k, v);
    return out;
  },
};
