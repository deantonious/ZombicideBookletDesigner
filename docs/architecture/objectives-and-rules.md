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

## Objective cards and notes

Optional per-mission sections for fan-made missions that print numbered "Objective Cards" and "Notes" (e.g. "Read Objective Card 2" / "Read Note #1"). Data: `Mission.objectiveCards?` and `Mission.notes?`, both `NumberedCard[]` = `{ id, story, text }` (`types.ts`, `createNumberedCard`), type `NumberedCardList = 'objectiveCards' | 'notes'`. The number is **automatic by list position** (1, 2, 3...), never stored; reordering renumbers. Absent/empty prints nothing; `createMission` never adds the keys.

- **Fields:** for an Objective Card `story` is HANDWRITTEN (the mission-description font `var(--theme-font-description, GorriSans)` at 8.5pt, no red left border/padding) and only in the rendered booklet - the editor textarea uses the normal editor font. `text` is the effect in the normal font. Either may be empty and is simply not rendered. Both support inline symbols (`RichText`, `SymbolPicker`). A **note** uses only `text` (one plain default-font field; `story` stays `''`); a legacy note that does carry a `story` renders it as plain default-font text before the text so nothing is lost.
- **Store** (`campaignStore.ts`): `addNumberedCard(missionId, list)` (creates the array if absent), `updateNumberedCard(missionId, list, id, patch)`, `removeNumberedCard` (deleting the last item deletes the key), `reorderNumberedCard(missionId, list, from, to)` (same silent-no-op guards as `reorderObjective`).
- **Editor:** `NumberedCardsEditor.tsx` ({ missionId, list }) wraps `RepeatableListEditor` with drag-reorder; mounted twice in `MissionEditor.tsx` (each a collapsible section, see `modals.md`; both default CLOSED; no placement toggle any more - see Mission layout). i18n keys: top-level `objectiveCards.*` (`title/addLabel/emptyHint/storyPlaceholder/textPlaceholder/numberLabel`) and `notes.*` (`title/addLabel/emptyHint/textPlaceholder/label` where `label` = "Note #{n}" / "Note n°{n}" / "Nota n.º {n}").
- **Library:** `LibraryMission.objectiveCards?/notes?` (`{story, text}[]`) pass through `libraryMissionToMission` only when non-empty.
- **Booklet** (`MissionPage.tsx`, `renderNumbered`): by default rendered after the special rules, under an `<h2>` per section, in the classic right column (`naturalRight`) and as flow specs (placement: Mission layout below) (`cards-head`/`notes-head` keep-with-next + one `card-<id>`/`note-<id>` block each). Classic and flow share the same markup so the hidden measure copy matches. A card shows the real Objective Card token image (`objectiveCardTokenUrl(n)` in `assetManifest.ts`, `public/images/objectives/ObjectiveCardN.png`, 66x90 portrait, `img.card-number-img` fixed at 1.613em x 2.2em in CSS so flow measurement is right before the image loads; alt `Objective Card N`) beside `.card-story` + `.card-text`; past card 21 (no token image) it falls back to the CSS yellow square `.card-number` badge. A note is inline bold `Note #N – ` (`notes.label`) + text.
- **Flow:** only `text` (the effect) is the splittable part (`data-flow-text`); a card with an empty effect omits `text` from its spec, so it is one unsplittable block. On a continued fragment the token/badge label and story are hidden (the image/badge stays as an invisible `.card-number-ghost` so the continued text stays aligned), like a rule title.

## Mission layout (arrangement)

One per-mission setting decides where the four text sections and the map print: `Mission.arrangement` (`types.ts`, optional, no
`schemaVersion` bump), always read through `resolveArrangement(mission)` (`src/data/missionArrangement.ts`, pure, unit tested):

```ts
MissionArrangement = {
  mission: { left: MissionSectionId[]; right: MissionSectionId[] },   // 'objectives' | 'rules' | 'cards' | 'notes'
  extra:   { left: MissionSectionId[]; right: MissionSectionId[] },   // the optional extra page
  map: 'auto' | 'missionBelow' | 'missionColumn' | 'ownPage' | 'extraBelow' | 'extraColumn',
}
```

Order inside a list = print order; every section appears exactly once (`normalizeArrangement` repairs a stored value: unknown ids dropped,
duplicates dropped, missing sections appended to their classic column, a bad map slot becomes `'auto'`). Empty sections (no objectives, no cards...)
never print, wherever they are. Map slots: `auto` = under the mission text if it fits at an acceptable scale else its own page
(`decideMapOwnPage` 'auto'); `missionBelow` = mission page under both columns (old `mapOwnPage: 'off'`); `missionColumn` = mission page, end of the right
column (the old "map beside"); `ownPage` = a page of its own (old `'on'`); `extraBelow` / `extraColumn` = on the extra page under its columns / at the end
of its right column (a map without tiles treats these as `auto`; a map that would render below 0.35 of its size there gets its own page AFTER the extra pages instead).

**Presets** (`ARRANGEMENT_PRESETS`, i18n `missionLayout.preset*`, `matchPreset` names the current one or "Custom"): Classic (objectives | rules+cards+notes,
map auto); Rules after objectives, map beside (all four in the left list, right empty, map `missionColumn`); Cards & notes on an extra page (objectives | rules;
extra: cards | notes); Map with the cards (same + `extraBelow`); Map on its own page (classic + `ownPage`).

**Legacy fields.** Missions saved before the arranger have no `arrangement`; `resolveArrangement` derives it from `rulesLayout` (`followObjectivesMapBeside` ->
everything in `mission.left`, map `missionColumn`), `cardsLayout` (`afterMap` -> cards and notes in `extra.left`) and `layout.mapOwnPage` (`'on'` -> `ownPage`,
`'off'` -> `missionBelow`), so they render as before (verified pixel-identical on the example's M1-M3). Those three fields are read ONLY there. The store's
`setMissionArrangement(missionId, arrangement)` writes `arrangement` and DELETES them (single source of truth afterwards). `hasManualMapLayout` already ignores
`mapOwnPage`, and `resetMissionLayout` no longer touches the placement (it lives in `arrangement`).

**Editor** (`MissionArrangementEditor.tsx`, first collapsible row of the Edit Mission window, key `missionLayout` in `zc-mission-sections-collapsed`, default closed; header
= "Mission layout (preset or Custom)" + a Presets select). Three A4 thumbnails (Mission page with a fixed greyed "Title & intro" block, Map page, Extra page "printed only
if something is on it"), each with column drop zones and an "Under the text" map-only zone, plus an "Automatic" tray under them. Chips (Objectives, Special Rules,
Objective Cards, Notes, Map; distinct colours; an empty section is faded with "(empty)" but movable) are native HTML5 drag sources (`<button draggable>`, Firefox
`setData`, same pattern as `RepeatableListEditor`); dropping between chips inserts at that position (insertion bar), valid zones are highlighted while dragging (the map
only takes the right columns - meaning end of that column - the under-text zones, the map page and the tray). Clicking a chip opens a "Move to" panel (every page/column
plus Move up/down; for the map every slot): the keyboard/touch alternative. Chip renderers are plain functions called in the component body, NOT inner components: an inner
component gets a new identity each render and unmounts the dragged element mid-drag. Each change calls `setMissionArrangement`. `MapOwnPageSelect` (map editor footer)
reads/writes `arrangement.map` (automatic / mission page / own page / extra page).

## Objective cards and notes: where they print

Cards and notes are ordinary sections of the arrangement: in the right column of the mission page by default (after the rules), movable anywhere. Moved to the extra page
they print there (see `print.md` "Extra page"); the booklet markup is the same `renderNumbered` everywhere.

## Info boxes

Optional rulebook-style callout boxes (`Mission.infoBoxes?: InfoBox[]`, `{ id, title, color, icon, content, width: 1 | 2, image? }`). Absent when empty (`removeInfoBox` deletes the key); read as `mission.infoBoxes ?? []`, no `schemaVersion` bump; `createInfoBox()` defaults to yellow `#ffcb05`, `alert` icon, width `1`.

- **Rich content** (`src/components/booklet/blockText.tsx`): pure `parseBlockText(src)` splits paragraphs on blank lines, groups `- ` lines into `<ul>`, parses inline `**bold**` and `*italic*`, and leaves `[symbol]` tokens untouched for `<RichText>` (no duplication of `richText.tsx`).
- **Rendering** (`src/components/booklet/InfoBoxView.tsx`): black header with optional inline-SVG round icon (`.info-box-icon`, filled with `box.color`, black glyph: `alert`, `info`, `question`, `skull`, `objective`; `none` hides it and centers the title), heavy italic uppercase title in `box.color`, white body with `2px solid #000` border. Optional image floats `left`/`right` at `widthPct`% (15–70) or sits centered `below`.
- **Arrangement refs** (`missionArrangement.ts`): `info:<id>` entries (`InfoBoxRef`). Narrow boxes (`width: 1`) live in `mission`/`extra` columns (`left`/`right`) as unsplittable flow blocks (`info-<id>`). Wide boxes (`width: 2`) live in `mission.below`/`extra.below` (omitted when empty so legacy missions stay byte-identical). `normalizeArrangement(raw, infoBoxes)` drops deleted refs, dedupes, moves wrong-width refs between columns and `below`, and appends missing boxes (narrow -> `mission.right`, wide -> `mission.below`). `ARRANGEMENT_PRESETS`, `arrangementsEqual`, and `matchPreset` ignore info refs; `applyArrangementPreset` preserves every info ref in its current zone.
- **Store** (`campaignStore.ts`): `addInfoBox`, `updateInfoBox` (deletes `image` when set to `undefined`; re-normalizes `arrangement` when `width` changes), `removeInfoBox` (deletes `mission.infoBoxes` when empty and drops stale refs from `arrangement`), `reorderInfoBox`.
- **Editor** (`InfoBoxesEditor.tsx`): collapsible `RepeatableListEditor` (`collapseId="infoBoxes"`, default closed) with drag-reorder, title, 1/2-column `.toggle-switch`, color swatches + `<input type="color">`, icon picker previewing each SVG in the chosen color, markdown-lite toolbar (`B`/`I`/`•`) + `SymbolPicker`, and image upload/remove/placement/width slider. `MissionArrangementEditor.tsx` renders color-tinted chips (plain functions, never inner components), restricts narrow chips to columns and wide chips to the "Under the text" zones (before the map chip), and filters the "Move to" panel accordingly.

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
