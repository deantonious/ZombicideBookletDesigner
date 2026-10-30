---
name: browser-verify
description: "Use whenever you need to actually exercise a UI or frontend change in a real browser before declaring it done (per AGENTS.md's 'start the dev server and use the feature in a browser' rule) — driving the app, taking screenshots, or checking a golden-path/edge-case flow in this Vite + React + Zustand app on Windows."
---

# Browser-verify

One-time setup, one throwaway script per check, one teardown. Do this **once
per session**, not once per check — installing/uninstalling Playwright per
verification is wasted time and was a repeated mistake in past sessions.

## 1. Setup (once per session)

```
npm install -D playwright
npx playwright install chromium
npm run dev &        # or run in background; note the port it binds (default 5173, may bump if occupied)
```

## 2. Drive the app without reimplementing UI flows

`src/main.tsx` exposes a **dev-only debug global**, tree-shaken out of
production builds:

```js
window.__campaignStore   // === the Zustand useCampaignStore hook
```

Use it from a Playwright script via `page.evaluate()` to seed state directly
instead of clicking through the UI to get to a scenario — e.g. load the
example campaign, jump straight to a specific mission, or inspect current
store state:

```js
await page.evaluate(() => {
  window.__campaignStore.getState().loadExampleCampaign?.(); // check actual action name in store/campaignStore.ts if unsure
});
```

Write each check as a small disposable `.mjs` script in the scratchpad
directory (see `docs/architecture/testing-approach.md` for the established
disposable-Playwright-script pattern), not a permanent test file, unless the
user asks for a real regression test.

## 3. Orphaned dev server gotcha (Windows)

`lsof` is not reliable here. If a previous `npm run dev` / vite process is
still bound to the port, find and kill it with:

```powershell
netstat -ano | findstr LISTENING          # find the PID on the port you need
Get-CimInstance Win32_Process -Filter "ProcessId=<pid>"   # confirm it's node/vite before killing
Stop-Process -Id <pid> -Force
```

## 4. Teardown (once per session, when verification work is fully done)

- Stop the dev server.
- Delete the throwaway `.mjs` script(s) from the scratchpad.
- `npm uninstall playwright`
- Confirm `git status` / `git diff package.json` `package-lock.json` is
  clean afterward — Playwright must not leak into a committed dependency
  change unless the user actually wants it as a permanent devDependency.
