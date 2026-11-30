# The Caddie (v2)

A golf model for 3-balls, matchups, outrights and prediction markets, built entirely on **free data**.

- **Ratings:** ESPN's public round-by-round scores → strokes gained vs. the field each round →
  adjusted for field strength → recency-weighted and shrunk toward average for small samples.
- **Model:** Monte Carlo simulation (`src/lib/golfSim.js`) turns ratings into win / top-N /
  make-cut probabilities and 3-ball win chances, with whole-stroke ties and dead-heat rules.
- **Edge:** paste or type book / Kalshi / Polymarket prices to get the no-vig price and EV per $1.

## Run it

```bash
npm install
npm test          # engine + ratings tests (no network needed)
npm run dev       # http://localhost:5173 — Vite proxies ESPN, no Worker needed
```

### Offline (fake data with known answers)

```bash
npm run mock                                     # terminal 1
VITE_API_BASE=http://localhost:8787 npm run dev  # terminal 2
```
On Windows PowerShell use `$env:VITE_API_BASE="http://localhost:8787"; npm run dev`.

## Deploy

1. **Worker** (needed in production, since a GitHub Pages site can't proxy):
   ```bash
   cd worker
   npx wrangler deploy
   ```
   Note the URL it prints (`https://caddie-proxy.<you>.workers.dev`). Edit `ALLOWED_ORIGINS` in
   `worker/wrangler.toml` if your Pages URL is different.
2. **GitHub:** repo → Settings → Secrets and variables → Actions → **Variables** → add
   `VITE_API_BASE` = your Worker URL.
3. Repo → Settings → Pages → Source: **GitHub Actions**. Push to `main` and the workflow
   tests, builds and deploys.

## Replacing the old Caddie repo

Keep the old version on a branch, then replace `main` with this code:

```bash
cd the-caddie-old-repo
git checkout -b legacy-datagolf && git push -u origin legacy-datagolf
git checkout main
git rm -r --quiet . && git clean -fdx -e .git
# copy everything from this folder in (including .github and .gitignore), then:
git add -A && git commit -m "The Caddie v2: free-data SG model" && git push
```
Remove any old Data Golf API key from the repo's secrets/variables once you're done.

## Files

| Path | What it does |
|---|---|
| `src/lib/golfSim.js` | Simulation engine + odds helpers (tested; no dependencies) |
| `src/lib/espn.js` | Fetches + parses ESPN JSON, drops team events / playoffs / partial rounds |
| `src/lib/loader.js` | Loads last N completed events (cached in localStorage) + next event's field |
| `src/lib/ratings.js` | Scores → field-adjusted, recency-weighted SG ratings |
| `src/lib/field.js` | Builds the sim field; matches pasted odds to players by name |
| `src/hooks/useCaddieData.js` | Data loading + ratings for the UI |
| `src/hooks/usePersisted.js` | Per-event saved odds / adjustments / 3-ball groups |
| `src/components/*` | Outrights, 3-Balls, Ratings, Settings tabs |
| `worker/` | Cloudflare Worker: CORS + edge cache in front of ESPN |
| `scripts/mock-server.mjs` | Fake ESPN for offline testing |

## Caveats

- ESPN's feed is public but unofficial and can change without notice. If loading breaks,
  `parseCalendar` / `parseLeaderboard` in `src/lib/espn.js` are the only places that read its fields.
- Ratings come from total scores only (no SG category splits or course fit). Use the **Adj** column
  for anything the model can't see.
- EV ignores exchange/prediction-market fees.
- Backtest before betting real money.
