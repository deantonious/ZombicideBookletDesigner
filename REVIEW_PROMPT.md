# Deep code review prompt

Paste everything below into a fresh session to run a full in-depth code
review. The review runs as multiple independent deep passes that are then
consolidated into one report (same format as `CODE_REVIEW_QWEN3.8.md`,
described in full here).

---

Run a full, in-depth, independent code review of this entire codebase
(Zombicide Campaign Builder: React 19 + TypeScript + Vite, Zustand + immer,
Fabric.js 7, idb-keyval, nanoid, vitest; window.print() is the only output
path). Cover every file in src/, scripts/, the config files, the styles, and
the public/ manifest wiring.

## Grounding (before Pass A)
- Read AGENTS.md and README.md for the architecture index.
- Read src/data/types.ts and src/data/factories.ts in full first, so the data
  model is internalized before everything else.

## Method: three independent deep passes
Run the review as THREE independent full passes (if you can spawn subagents,
spawn one per pass with a fresh context and do not share findings between
passes until consolidation; otherwise run them sequentially and set each
pass's findings aside before starting the next). A finding only counts if at
least one pass independently verified it; passes must not read each other's
output.

- **Pass A — Correctness & behavior.** Read every file in src/ in full.
  Trace the data flow of every state mutation (store action → component →
  persistence → re-render) and hunt live defects: crashes, wrong output, data
  loss, races, unhandled async/rejections. Adversarially probe edge cases:
  empty campaign, single mission, max-size map with every tile type and
  rotation, hand-edited/imported JSON, stale saves with dead fields, a failed
  IndexedDB write, NaN/emptied form inputs, a 5 MB uploaded image, locale
  switch mid-session, StrictMode double-mount.
- **Pass B — Architecture, consistency, docs.** For every subsystem read its
  docs/architecture/ doc first, then read the code in full and cross-check
  the two; flag every code↔doc mismatch. Hunt dead code, magic numbers that
  duplicate exported constants, duplicated logic, stale comments, naming
  drift, and data-model inconsistencies (types.ts vs factories vs store
  tolerance vs import/export).
- **Pass C — Robustness, i18n, repo hygiene.** Input validation and attack
  surface (import/export, file uploads, localStorage); a mechanical i18n
  audit (scan every literal `t('…')` call in src/ and verify each key exists
  in en/es/fr, plus token-name coverage against the loaded asset manifest);
  CSS↔solver constant cross-checks (missionLayout.ts vs print.css); repo
  hygiene (`git ls-files --eol` line-ending audit, untracked/stale files,
  .gitignore gaps, LICENSE); and a review of the uncommitted working-tree
  diff (files, +/-, whitespace-ignored).

Each pass must:
- Read every in-scope source file IN FULL, not via search; list what was
  read under each subsystem it covers.
- Never conclude from function names, comments, or docs — open the code.
- Distinguish real defects from documented deliberate decisions: if a branch
  is annotated with the regression it prevents, verify the reasoning still
  holds and tag it `info` — do not report intent as a bug.
- Output (1) findings, each with a severity, `file.ts:line`, exactly how it
  was confirmed (trace, test, or command run), and a concrete `Fix:` line;
  and (2) a per-subsystem "verified clean" list of what was checked and
  passed. No finding without a line ref and a fix is acceptable.

## Consolidation
1. Merge and dedupe findings across the three passes. Findings independently
   found by 2+ passes are marked "multi-pass" (highest confidence).
2. Re-verify every surviving finding against the current code before it
   enters the report — nothing is inherited on trust.
3. Order findings by subsystem, numbered continuously.

## Report
Write it to CODE_REVIEW_<MODEL>.md at the repo root, in exactly this
structure:
1. **Header** — date, scope (version, working tree state), method (name the
   three passes and how they were run).
2. **Verification baseline (all green)** — a table: `npx tsc -b`, `npx
   vitest run` (pass count + file count), `npx oxlint` (errors/warnings),
   on-disk asset cross-checks (tiles/tokens/items declared vs on disk,
   undeclared-file count), generated-manifest id integrity (dups, ids
   without files), in-progress uncommitted diff (files / +/- whitespace-
   ignored). Run `npm run verify` and `npm run lint`; report exact results;
   then assess EVERY lint warning individually (real issue / false positive /
   documented deliberate pattern) with line refs.
3. **Findings** — severity legend: **med** = will bite someone / real risk ·
   **low** = worth fixing · **nit** = cosmetic · **info** = observation,
   arguably by design. Numbered findings grouped by subsystem (repo hygiene,
   lint, data layer, store/persistence, map editor, booklet layout solver,
   booklet render/editor + print CSS, mission editing/modals/campaign UI,
   app core/i18n/config/styles, tests/docs sweep), each with `file.ts:line`,
   evidence, and a `Fix:` line.
4. **Verified clean** — one subsection per subsystem: bullets naming what
   was checked and why it passed (specifics: invariants, line refs, tests
   that pin behavior).
5. **In-progress diff (uncommitted) — verified clean/flagged** — if the
   working tree has uncommitted work.
6. **Review progress** — checklist of all three passes and every subsystem,
   checked off, kept current as work proceeds so an interrupted session can
   resume.

## Rules
- Read-only review: no code changes, no new files besides the report, no
  commits.
- Ignore all existing CODE_REVIEW_*.md files entirely — do not read,
  reference, or compare against them; the report stands on its own.
- No padding: a clean subsystem gets verified-clean bullets with what was
  checked, not vague worry. Short verified-clean sections beat long
  speculative ones.
- End with the report complete: every checklist item done, verification
  re-run after all reading is finished (files may have been misread before
  the final state).
