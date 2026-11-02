import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { reviewMiddleware } from './reviewApi.ts';

// Dev-only mini app (never part of the main app's `npm run build`). Serves the repo's public/ folder for tile art
// and lets the code import src/data and scripts/tiles. Start with `npm run annotator`.
const repo = fileURLToPath(new URL('../..', import.meta.url));

// scripts/missions/work holds the official map pictures (git-ignored, ~hundreds of MB): serve them to the mission mode
// at /mission-work/<id>/<file> instead of bundling them.
const workDir = path.join(repo, 'scripts', 'missions', 'work');
const missionWork = {
  name: 'mission-work',
  configureServer(server: { middlewares: { use(route: string, fn: (req: { url?: string }, res: { setHeader(k: string, v: string): void }, next: () => void) => void): void } }) {
    server.middlewares.use('/mission-work', (req, res, next) => {
      const rel = decodeURIComponent((req.url ?? '').split('?')[0]).replace(/^\/+/, '');
      const file = path.resolve(workDir, rel);
      if (!file.startsWith(workDir + path.sep) || !/\.(png|jpe?g|webp)$/i.test(file) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return next();
      res.setHeader('Content-Type', file.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg');
      fs.createReadStream(file).pipe(res as unknown as NodeJS.WritableStream);
    });
  },
};

// POST /api/reviews/tiles/<face> and /api/reviews/missions/<id> write the review JSON straight into the repo
// (scripts/tiles/reviews, scripts/missions/review/reviews); GET lists what is saved. See reviewApi.ts.
const reviewApi = {
  name: 'review-api',
  configureServer(server: { middlewares: { use(route: string, fn: ReturnType<typeof reviewMiddleware>): void } }) {
    server.middlewares.use('/api/reviews', reviewMiddleware({ repo: path.resolve(repo) }));
  },
};

export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  base: './',
  plugins: [react(), missionWork, reviewApi],
  publicDir: `${repo}public`,
  // The reviews are read through the API, never imported: saving one must not trigger a hot reload.
  server: {
    port: 5180,
    strictPort: false,
    fs: { allow: [repo] },
    watch: { ignored: ['**/scripts/tiles/reviews/**', '**/scripts/missions/review/reviews/**'] },
  },
  build: { outDir: `${repo}dist-annotator`, emptyOutDir: true },
});
