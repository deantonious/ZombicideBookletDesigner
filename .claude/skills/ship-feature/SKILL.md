---
name: ship-feature
description: "Use when the user asks to close out/ship a piece of work — phrases like 'update docs, build the app and close the test server' or 'update any required docs and commit' — for this Zombicide Campaign Builder webapp. Covers the version bump, changelog entry, architecture-doc updates, and build/commit ritual."
---

# Ship a feature

The closing checklist for a feature/fix in this repo, in order:

## 1. Version bump (both files, kept in sync)

- `src/version.ts` — bump `APP_VERSION`.
- `package.json` — bump `"version"` to match.

Use semver judgment: user-visible feature additions bump minor, fixes/tweaks
bump patch — look at the last few `CHANGELOG` entries in
`src/data/changelog.ts` for precedent on this project's granularity (it
bumps minor fairly often, even for a small cluster of related UI changes).

## 2. Changelog entry

Add a new entry at the **top** of the `CHANGELOG` array in
`src/data/changelog.ts` (newest first):

```ts
{
  version: '<new version>',
  date: '<YYYY-MM-DD, today>',
  changes: [
    'One sentence per user-visible change, written for the end user, not the diff.',
  ],
},
```

Shown in the changelog modal opened by clicking the version number in the
sidebar — write entries accordingly (plain language, no file/function names).

## 3. Update the specific architecture doc(s)

Per `AGENTS.md`'s table, if the change touched a documented subsystem,
**open and read the specific doc before editing it** — do not guess from the
title or write from memory of the code. The doc is often stale or the exact
gotcha language matters (these docs contain hard-won bug history that isn't
derivable from the code). Cross-references between docs matter too — if the
doc you're updating says "see other-doc.md", check whether that one needs
updating too.

If the change is user-facing (a workflow, a deploy step, a feature the
README documents), also update `README.md`.

## 4. Build

```
npm run build
```

Confirm it succeeds with no new type errors before committing.

## 5. Close out any dev server

If a `browser-verify` session is still running (dev server, Playwright),
run its teardown: stop the server, remove throwaway scripts, `npm uninstall
playwright` if it was installed for this session, confirm `git status` is
clean of accidental devDependency changes.

## 6. Commit

Stage the specific files touched (version.ts, package.json, changelog.ts,
the architecture doc(s), README.md if touched, plus the actual code change)
— do not blanket `git add -A`. Only commit if the user asked for a commit.
