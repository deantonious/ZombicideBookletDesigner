# Objectives and special rules

_Part of the architecture docs indexed in [`CLAUDE.md`](../../CLAUDE.md)._

`ObjectivesEditor.tsx` and `SpecialRulesEditor.tsx` both wrap the same
`RepeatableListEditor.tsx` shell - a single `✕`-per-row list with an "Add"
button - so any shape difference between the two editors lives entirely in
what each one passes down, not in a fork of the shell itself.

## Ordered/Unordered

`Mission.objectivesOrdered?: boolean` (`types.ts`) - absent/`undefined` means
today's original behavior (unordered), read everywhere as
`mission.objectivesOrdered ?? false`, same undefined-at-runtime convention as
`legendEnabled`/`diagramEnabled`. Toggled via `ObjectivesOrderToggle.tsx`, a
two-label pill switch (same markup as `CampaignSettingsForm.tsx`'s A4/
Zombicide page-size toggle) mounted as `RepeatableListEditor`'s
`titleControls` prop - it renders next to the **Objectives** heading via
`.section-title-row`, not down by the Add button, since it's a property of
the whole list, not one more per-item control.

`MissionPage.tsx` picks the intro copy key and the list element off the same
flag: `ordered ? 'objectives.introOrdered' : 'objectives.introUnordered'`,
and `<ol>` instead of `<ul>`. No new CSS was needed for the numbered variant
beyond widening `print.css`'s `.page ul` indent rule to also match `.page
ol` - there's no `list-style-type` declared anywhere in this file, so `<ol>`
picks up the browser's own default decimal `1. 2. 3.` markers for free.

## Objective drag-reordering

`RepeatableListEditor` grew two independent optional props so
`SpecialRulesEditor` (which passes neither) needs no change:

- `titleControls?: ReactNode` - the heading-row slot described above.
- `onReorder?: (fromIndex: number, toIndex: number) => void` - enables a
  drag handle (`⠿`) in front of each row's content. Only `ObjectivesEditor`
  opts in today; special-rule reordering is one prop away if it's ever
  wanted, but there was no ask for it, so the shell doesn't force it on
  every caller.

The store side is `reorderObjective(missionId, fromIndex, toIndex)` in
`campaignStore.ts` - a plain splice-out/splice-in on `mission.objectives`,
modelled on `reorderMission`'s own shape (same silent no-op guard for an
out-of-range or same-index target), just addressed by index instead of by
`+-1` direction since the drag handle already knows exactly which row it was
dropped on.

**`draggable` sits on the handle button, not the row.** The row itself
contains a plain text `<input>` (`ObjectivesEditor`'s `renderItem`); making
the *row* draggable would intercept mousedown before the browser's own text
selection/caret-placement logic gets a chance to run inside that input,
breaking "click into an objective to edit it" entirely. The handle is a
`<button draggable>` that starts/ends the drag itself
(`onDragStart`/`onDragEnd`) and calls
`e.dataTransfer.setDragImage(row, 0, 0)` so the ghost image dragged around is
the whole row, not just the small grip glyph. The row (not the handle) is
the drop target - it owns `onDragOver`/`onDragLeave`/`onDrop`, toggling
`.drag-over`/`.dragging` classes purely for visual feedback. This is native
HTML5 drag-and-drop; there's no DnD library in `package.json` and this is a
single-column list, so none was added.

The handle is also a real `<button>`, so `ArrowUp`/`ArrowDown` on a focused
handle calls `onReorder` directly - keyboard parity with the mouse, and the
only way to reorder for a user who can't drag.

### Mission list reuses the same pattern

`MissionList.tsx` (sidebar) drag-reorders missions the same way: a `<button
draggable>` grip (`⠿`) on the left of each `<li>` is the drag source, the `<li>`
is the drop target, ArrowUp/ArrowDown on the focused grip reorders from the
keyboard, and the grip's `click` is stopped so it doesn't open the mission. The
store action is `moveMission(fromIndex, toIndex)` (silent no-op for same/out of
range index; it replaced the old `reorderMission(id, +-1)` and the up/down
buttons). Feedback is `.dragging` (semi-transparent) plus a
`.drag-over-before`/`.drag-over-after` indicator line (side chosen from drag
direction), styled in `sidebar.css`. Native DnD only: no touch support, same as
objectives.

`sidebar.css` also forces `[hidden]` collapsible bodies to `display: none
!important`: the two-column `display: grid` packing rules use `:has(#id)`
selectors whose ID specificity beat the plain `div[hidden]` rule, which made the
Campaign Settings section impossible to collapse.

## Rules placement (`Mission.rulesLayout`)

`RulesLayoutToggle` (a two-label pill switch like `ObjectivesOrderToggle`, on the Special Rules heading row via `RepeatableListEditor`'s `titleControls`; writes through `updateMissionMeta`) picks where the rules go:

- Next column (`nextColumn`, default, unchecked, stored as `undefined`): rules start the right column - the classic layout, untouched.
- After objectives (`followObjectivesMapBeside`, checked): rules follow the objectives; text fills the left column and then continues right; the map sits at the end of the right column (the reference layout).

Any other stored string, including a legacy `followObjectives` from the removed balanced mode, is read as `nextColumn`. The after-objectives mode always uses the measured text flow (`print.md` "Rules follow the objectives"); the setting is per mission and independent of `mapOwnPage`.

## Rule-title punctuation

`print.css` used to blindly append a period after every special rule's
title: `.rules .rule .title:after { content: '. ' }`. That's fine for an
unpunctuated name ("Coded Door" -> "Coded Door.") but wrong for one the
author already ended themselves ("Ready?" -> "Ready?.", "Run." -> "Run..").

That rule is gone. `withTerminalPeriod` (`src/utils/text.ts`) is a small
render-time helper: it trims trailing whitespace and appends `.` only if the
trimmed text doesn't already end in `.`, `!`, `?`, or `…` (a run of dots like
"Wait..." passes the end-anchored `.` check and is left alone).
`MissionPage.tsx` calls it on `rule.title` at render time; `rule.title`
itself is never rewritten in the store. This matches the rest of the
codebase's convention: **stored text stays verbatim, punctuation is a
render-time concern only** - the same reason objective text itself is never
touched by any of this and continues to print exactly as typed.

`MissionPage.tsx` also now skips the `<span className="title">` entirely
when a rule's title is blank (`rule.title.trim()`), so an unnamed rule's
description starts flush instead of leaving a stray leading space or a lone
period where the title span used to render.

`withTerminalPeriod` is deliberately **not** applied to objective text or
rule descriptions - those have never had automatic punctuation, and the
smart-period rule is scoped to special rule titles only, the one place the
app has ever inserted punctuation on the author's behalf.

## Inline symbols (dice and icons in mission text)

Mission description, objectives, rule titles and rule descriptions can embed
symbols as plain-text tokens in the existing string fields (no data model or
`schemaVersion` change): dice `[d1]`..`[d6]`, icons `[noise]`, `[door]`,
`[objective]`, `[objective-red|blue|green]`, `[spawn]`, `[exit]`. Matching is
case-sensitive (lowercase only); any unknown `[...]` stays literal text.

- `src/components/booklet/richText.tsx` owns the `TEXT_SYMBOLS` registry
  (`token`, i18n `label`, `kind: 'die' | 'image'`, `pips` / `tokenName`),
  the pure `parseRichText`, the `<RichText text>` React renderer and the
  imperative `fillRichText(el, text)`. Both renderers derive from one element
  descriptor function so their markup is identical. Dice are inline SVG (fills,
  no background-image, so they print); icons are `<img>` via `tokenImageUrl()`
  (subpath-safe). `.text-symbol` CSS lives in `print.css` (applies to preview
  and print). Image symbols keep their PNG aspect: each has an `aspect`
  (w/h, measured from the PNG; door/objective/spawn/exit are rectangular, noise
  is square), emitted as `--aspect` on a `.text-symbol--image` span (fixed 1.25em
  height, width = 1.25em*aspect) so text-flow measurement is correct before the
  image loads. Dice stay square. Picker buttons grow (min-width 28px) to fit them.
- `MissionPage.tsx` wraps every one of those fields in `<RichText>`; rule
  titles go through `withTerminalPeriod` first.
- `SymbolPicker.tsx` is a floating popover (`role="toolbar"`, portal to
  `document.body`, `position: fixed`, z-index above the modal), rendered as a
  sibling after the description textarea, each objective input and each rule
  description. It listens to focus/input/blur/Escape on the target field: shown
  only while the field is focused, placed below the field left-aligned in a single light row (flips
  above when no room, clamped to the viewport), repositioned on scroll
  (capture)/resize/value change. Escape hides it until next focus/typing (it
  does not stop propagation). Buttons `preventDefault` on mousedown so the field
  never blurs; click inserts the token at the caret (replacing the selection)
  and restores focus after it. `.text-symbol` is 1.25em in the booklet.
- **Adding a symbol:** add a `TEXT_SYMBOLS` entry (image tokens must name an
  entry in `TOKEN_NAMES`; `richText.test.ts` checks this), then add its
  `symbols.<key>` label to every file in `src/locales/`.
