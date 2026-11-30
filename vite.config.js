import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Dev: /espn/* is proxied straight to ESPN, so `npm run dev` works without the Worker.
// Prod (GitHub Pages): set VITE_API_BASE to your Worker URL at build time.
export default defineConfig({
  plugins: [react()],
  base: './', // relative asset paths, so it works under https://<user>.github.io/<repo>/
  server: {
    proxy: {
      '/espn/scoreboard': {
        target: 'https://site.api.espn.com',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/espn\/scoreboard/, '/apis/site/v2/sports/golf/pga/scoreboard'),
      },
      '/espn/leaderboard': {
        target: 'https://site.web.api.espn.com',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/espn\/leaderboard/, '/apis/site/v2/sports/golf/leaderboard'),
      },
    },
  },
});
