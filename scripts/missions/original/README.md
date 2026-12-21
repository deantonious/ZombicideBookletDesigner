# Original missions

`orig-NN.json` (NN = 01..50) are the missions written for this app. `build-library.mjs` reads them as source `original`.

A file holds the hand-written text (`title`, `intro`, `difficulty`, `survivors`, `durationMin/Max`, `objectives`, `objectivesOrdered`,
`specialRules`, `tags`, optional `arc`), a `generator` block (`seed`, `expansions`, one `maps` entry per map with `shape`, `plan`, optional
`include`, `lock` and `label`) and the `map` / `tokens` / `extraMaps` produced from it. Token `x`/`y` are in tile units.

```bash
node scripts/missions/original/generate.mjs [orig-07 ...]   # rewrite map + tokens from the generator block
node scripts/missions/original/generate.mjs --check         # fail if a file no longer matches its seed
node scripts/missions/original/check-originality.mjs        # compare with the removed missions (needs archive/kristovm/)
npm run missions:build && npm run missions:credits
```

A change to the map generator or token placer changes what a seed produces: the committed maps are what counts, so only regenerate
when you want a new board, then re-read the text against it. `src/data/originalMissions.test.ts` checks text against tokens.
