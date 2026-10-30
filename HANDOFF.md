# Handoff — map/legend drag-and-drop rebuild

**Branch:** `feature/v1.4.0` · **All work is UNCOMMITTED in the working tree.**
**State at handoff:** `npx tsc --noEmit` clean · `npx vitest run` 138 passing · `npm run lint` clean
(only pre-existing `src/i18n/LocaleContext.tsx` fast-refresh warnings).

Nothing here has been verified in a real browser. Treat every behavioural claim
below as "unit-tested and reasoned about", not "seen working".

---

## 0. Read these first — they are not optional

`AGENTS.md` is an index, not the docs. The real architecture notes live in
`docs/architecture/*.md` and contain hard-won bug history that is **not
derivable from the code**. For this task, read in full:

- `docs/architecture/legend-layout-editor.md` — the drag system itself
- `docs/architecture/legend-sizing.md` — the solver's sizing rules
- `docs/architecture/side-strip-ribbon.md` — now also documents `pageMargins`
- `docs/architecture/data-model.md` — override fields, schema tolerance
- `docs/architecture/testing-approach.md` — **no Playwright in `package.json`, by design**

The docs were kept current as the work went in. Where a doc says "do not
'fix' this back", believe it — each of those sentences is a regression that
already happened once.

---

## 1. What the user asked for (requirements evolved across the session)

In order, each superseding parts of the last:

1. Rebuild the map drag/drop to **automatically fit empty spaces**; the map and
   legend must **not auto-resize or redistribute when dragged**; the legend must
   **stay stuck where it is** ("legend at top-right, resize from the bottom-left
   corner → legend stays in place").
2. **When resizing from one corner, the opposite corner must stay in place.**
3. Change of approach: in **auto mode** map/legend/diagram auto-adjust to
   available space, and **the tile diagram may be placed in empty text-column
   space**; when dragging, the map and legend get **full free placement, like the
   tile diagram**.
4. Free placement may **overlap the text**, and is constrained **only by page
   margins and the ribbon** — and those page constraints must be **stored per
   game edition**. Column/section geometry applies **only in auto mode**.
5. Legend clarification (verbatim): *"the legend cannot be larger or displaced
   outside the map edge, if map is resized bigger the legend should not change,
   but the legend should be possible to be resized while it's connecting edge is
   connected to the map's edge and not outside or larger than the map's edge."*
6. Legend resize grips belong **on the legend's own corners**, drag icon **at the
   legend's centre**.

---

## 2. What is implemented

### 2.1 Legend pinning (was already in the tree at session start)
`LayoutResult.legendPinned` / `legendGridWidth`. `handleMapResizePointerDown`
captures the legend's current auto grid at pointerdown and writes it as
`overrides.legendWidth/Height`, so the legend stops re-columning mid-drag.
Satisfies req. 1 and the "map grows → legend unchanged" half of req. 5.

### 2.2 2D free-space model — AUTO/FLOW MODE ONLY
`missionLayout.ts` exports `BlockObstacle`, `BlockElement`, `BlockFreeSpace`,
`blockYMinAt(free, x)`, `resolveBlockOffset(free, x, y)`. Replaced the old scalar
`gapAbove`/`upwardRoom` clamp. Each text column is a rect extending infinitely
upward with `bottom = -(columnGap - COLUMN_GAP_SAFETY)`; the `'above'` tile
diagram is also an obstacle (it does **not** move with `mapOffsetY`, which is a
`margin-top` on `.map-and-legend` alone — the block used to slide underneath it).

Collision response is **slide**: clamp X, then clamp Y to what that X allows, so
dragging sideways while raised rides down the text edge. Cannot deadlock —
obstacles only extend upward, so `y ≥ 0` is always legal, which is also why
untouched missions render identically.

**This whole model is bypassed once `overrides.mapPosition` is set.**

### 2.3 Legend holds its absolute position during a map resize
`handleMapResizePointerDown` writes a compensated `legendAlongOffset` in the same
throttled patch, derived from the **actually-applied** offset delta
(`startOffsetY - mapOffsetY` for a side legend, X for top/bottom) — not from raw
`deltaW/deltaH`, so it stays correct when a bound clamps.

### 2.4 Dragging the legend no longer moves the map
`handleLegendCornerResizePointerDown` captures `pinMap` at pointerdown
(`mapScale`/`mapOffsetX`/`mapOffsetY`, only for fields with no existing override)
and spreads it into every patch.

### 2.5 Map free placement (req. 3)
- `MissionLayoutOverrides.mapPosition?: {x, y}`, page-relative. `schemaVersion`
  deliberately not bumped (follows `diagramPosition`'s precedent — see
  `data-model.md`).
- `LayoutResult.mapPlacement: 'flow' | 'free'` + `mapPosition`.
- `MissionPage` renders the block inside `.map-and-legend-free`, a **sibling of
  `<main>`**, when free.
- `handleMapMovePointerDown` is now a free delta drag mirroring
  `handleDiagramMovePointerDown` — **listeners on `window`, no
  `setPointerCapture`**, because the first move remounts the node (see 4.2).
- `mapScale` is pinned on first move so the map doesn't jump on detach.

### 2.6 Per-edition page margins (req. 4)
`EditionTheme.pageMargins {top,right,bottom,left}`, seeded 120/90/40/60 (today's
`.page main` padding; the 90px right side is ribbon clearance). Emitted as
`--theme-page-margin-*`; `.page main`'s padding consumes them; `CONTENT_WIDTH` is
derived from them. **One source of truth.** Both `mapPosition` and
`diagramPosition` clamp into that margin box instead of raw page bounds.

### 2.7 Legend re-limited to the map's edges (req. 5)
`legendAlongCap` always runs `resolvedLegendAlongLimit` — the pinned-legend
branch that allowed overhang was removed. **But the scan/render split is
load-bearing, see 4.1.**

### 2.8 Free-subtree CSS (req. 6) — the last thing applied
`.map-and-legend-free` re-states the `.page main ...` rules it can no longer
inherit: `position: relative` + `pointer-events: auto` on `.token-legend` /
`.tile-diagram`, `pointer-events: auto` on `.map-diagram.clickable` /
`.map-diagram-placeholder`, and `font-family`/`font-weight` (`.page` itself sets
no font — only `.page main` does).

---

## 3. Outstanding work, highest value first

### A. Corner-anchored resize does nothing while the block is FREE — **not started**
`handleMapResizePointerDown` compensates the anchor by writing
`mapOffsetX`/`mapOffsetY`, which are flow-only and ignored once `mapPosition` is
set. So while free, **every corner behaves like `br`**. This directly violates
req. 2. Fix: when `mapPlacement === 'free'`, apply the same
`deltaW`/`deltaH` compensation to the captured start `mapPosition` and clamp with
the existing margin-box helper (don't write a second copy of that arithmetic).
Make the `legendAlongOffset` compensation derive from whichever coordinate
actually moved.

### B. Flow-mode anchor drift — **diagnosed, reproduced, not fixed**
Reproduced numerically (contentWidth 644, availableHeight 700, 512×512 map,
5-entry `right` legend, both column gaps 0, `tr` grip from scale 0.5):

```
requested rawY  -51 / -154 / -256   ->  solved mapOffsetY 0 / 0 / 0
map BOTTOM edge  256 -> 307 -> 410 -> 429     (the anchor; must stay 256)
```

**173px of drift**, not the "0-4px accepted drift" the doc claims — that claim is
stale and should be corrected when this is fixed. Root cause: `maxMapScale` is
solved for the **best-fit** arrangement where the block may be repositioned, but
an anchored resize cannot reposition; the offset clamps absorb the excess by
dragging the anchor. With full text columns `mapOffsetYMin` is 0, so a top-corner
grip cannot rise at all and the map grows downward from a pinned top.

Fix (fully specced, not implemented): expose `blockPadLeft/Right/Top/Bottom` +
`blockBudgetW/H` from the solver — derived from the **same** composition that
builds `blockWidth`/`blockHeight`, with tests asserting
`blockPadLeft + mapWidth + blockPadRight === blockWidth` — then compute a
per-gesture anchored ceiling:

```
growsLeft :  mapW_max = startMapRight - blockPadLeft
!growsLeft:  mapW_max = blockBudgetW - startMapLeft - blockPadRight
growsUp   :  mapH_max = startMapBottom - blockPadTop - mapOffsetYMin
!growsUp  :  mapH_max = blockBudgetH - startMapTop - blockPadBottom
ceiling = min(maxMapScale, mapW_max/nativeW, mapH_max/nativeH)
```

Keep the existing clamps as a safety net. Free mode is *probably* immune (the
margin box is roomy) — **measure it, don't assume**.

### C. Auto-mode: tile diagram into empty text-column space — **not started**
User chose the aggressive option: a `'column'` placement candidate ranked
alongside `inline`/`beside`/`above`, biggest-map-wins. Groundwork: `.mission-columns`
is a 2-item flex row of `.column` at 50%; `useColumnGaps` already measures each
column's content bottom and text edges — extend it to return a **page-relative
empty rect per column**. The candidate is valid when
`diagW <= rect.width && diagH <= rect.height`, and contributes **zero** to the
block budget (like `'inline'`/`'free'`), so it wins the ranking wherever it fits.

⚠️ **This changes existing missions' default layout** (the user accepted this).
The most recent commit is *"Update example campaign to match hand-tuned Clanker-Z
Outbreak export"* — re-check `exampleCampaign.ts` and report what shifted rather
than silently re-tuning it. `exampleCampaign.test.ts` asserts road-edge
consistency, not layout, so it should survive.

### D. Open question for the user — 2 vs 4 legend resize grips
The legend renders **two** grips, on the edge facing away from the map
(`legendResizeCorners`). The user said "resizing buttons should be on the edge
corners of the legend"; I read that as the placement bug (2.8), now fixed, but
they may have meant all four. The two on the *attached* edge would sit in the
10px map/legend gap and collide with the map's own grip. Unanswered.

### E. Audit four altered tests
While re-limiting the legend (2.7), an agent changed **four** tests, two beyond
what was authorised, claiming they implicitly depended on the removed overhang
behaviour. The reasoning is plausible and the suite is green, but **this was never
audited**. `git diff src/components/booklet/missionLayout.test.ts` and confirm
each change reflects intended behaviour rather than a masked regression.

### F. Nothing is browser-verified
No Playwright run happened. Per `testing-approach.md` the workflow is: install
Playwright temporarily, drive via the `window.__campaignStore` dev hook, then
**uninstall it and delete the script**. Priority checks: legend grips land on the
legend's own corners and the drag icon at its centre (both in flow and free); the
legend holding still across all four map-resize grips; slide-collision in auto
mode; free drag over text stopping at the margin box.

---

## 4. Traps — each of these is a bug that already happened

### 4.1 The scale-scan feedback loop
Original user report: *"the legend tries to automatically resize and starts
flashing and resizing and shrinking infinitely with the map."* Cause: the
legend's along cap was `span × mapScale` **inside** the scale scan, closing a
loop (cap → legend size → block size → scan → mapScale → cap).

The fix is a **SCAN vs RENDER split** and both halves matter:
- **SCAN** (`evaluate()`) uses the fixed `pinnedLegendBox`, independent of
  `mapScale`. Never feed a span-capped, mapScale-dependent bound in here.
- **RENDER** (`legendAlongCap`, after the scan, at the final `mapScale`) is where
  the span cap is re-applied — once, never fed back.

Accepted consequence: the scan may reserve room for a slightly larger legend than
finally renders. That direction is safe; the reverse is not.

### 4.2 Anything rendered outside `<main>` loses its `.page main ...` rules
Bit this codebase twice: once for `.tile-diagram-free`, once for
`.map-and-legend-free` (2.8). `.token-legend` gets `position: relative` **only**
from `.page main .token-legend`; without it, its absolutely-positioned handles
resolve against `.map-and-legend` and render on the block's corners. Any new
out-of-`main` render needs the same audit — including `font-family`, since
`.page` sets none.

### 4.3 Pointer capture dies on remount
The first move of a free drag flips placement to `'free'`, which remounts the
node into a new wrapper; pointer capture is silently released and target-scoped
listeners never fire again. **Listen on `window`.** Documented at length on
`handleDiagramMovePointerDown` — read it before touching any free drag.

### 4.4 Live bounds, fixed anchors
Every drag handler reads clamp bounds live from `layoutRef.current`, but every
`start*` anchor and the raw pointer delta are captured once at pointerdown. This
is what keeps it convergent rather than oscillating. Don't "simplify" either half.

### 4.5 `CONTENT_WIDTH` moved 622 → 623px (A4)
It is now derived from theme margins rather than hand-tuned. Small, but a real
change to every A4 mission's auto layout. Its original comment documents a bug
where a row wider than its container broke `margin: 0 auto` centering and left
only 9px of ribbon clearance against a 15px minimum — preserve that property.

---

## 5. Commands

```bash
npm run dev            # Vite, port 5173
npx tsc --noEmit
npx vitest run
npm run lint           # oxlint
npm run verify         # tsc -b && oxlint && vitest, agent reporters
```

Nothing is committed. `git diff` is the full change set.
