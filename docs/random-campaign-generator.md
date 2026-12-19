# Random campaign generator - user guide

The **Random campaign...** button in the sidebar builds a complete campaign
for you in a few clicks: missions, maps, tokens, objectives and special rules,
ready to print. Use it when you want a ready-made campaign for a game night,
when you are out of ideas for a map, or as a quick starting point that you then
polish by hand in the normal editor.

Everything runs in your browser. Nothing is uploaded anywhere.

> **It replaces your current campaign.** Creating the generated campaign asks
> for confirmation first ("Create Random Campaign" - *Cancel* / *Continue*), and
> once you continue, the campaign that was loaded is gone. If you want to keep
> it, use **Export JSON** in the sidebar before you generate.

![Step 1 of the wizard](screenshots/10-generator-step1.png)

> **Not sure what the generator does with your settings?** Click **? How it
> works** in the wizard header (on every step) or the **How it works** link
> under the **Random campaign...** button for a short, player-oriented
> explanation. It opens over the wizard, so you lose nothing; press Esc to
> close it.

## Contents

- [The three mission styles](#the-three-mission-styles)
- [The wizard, step by step](#the-wizard-step-by-step)
- [How random missions are built](#how-random-missions-are-built)
- [The curated library](#the-curated-library)
- [Seeds, rerolling and remembered settings](#seeds-rerolling-and-remembered-settings)
- [After you create the campaign](#after-you-create-the-campaign)
- [Limitations](#limitations)
- [FAQ and troubleshooting](#faq-and-troubleshooting)

## The three mission styles

Chosen under **Mission style** in step 3.

| Style | What you get |
|---|---|
| **Curated library** | Real missions from a bundled library of 82 published and fan-made missions, with their original text, tiles and rotations. |
| **Random maps** | Brand-new missions: a freshly generated map, plus objectives, special rules, intro text and a title composed by the generator. |
| **Mixed** (default) | Both. The slider **Random maps share: N%** (0-100, steps of 5, default 50%) says how many of the missions are random; which ones is decided at random. |

If the library runs dry (not enough matching missions), the remaining slots
are generated as random missions instead, and the preview row says so.

## The wizard, step by step

The header shows the five steps. Use **Back** / **Next** to move; **Cancel**
closes the wizard without changing anything. If you pick *Curated library*,
step 4 is greyed out and skipped.

### 1. Collection

- **Your expansions** - tick what you own: *Base Game*, *Washington Z.C.*,
  *Fort Hendrix*, *Rio Z Janeiro*, *Pariz*. Expansions that add nothing (no
  tiles for random maps and no library mission needing them, currently
  *Comic Book Extras Vol. 2*) are not listed.
  Default: Base Game + Washington Z.C. + Fort Hendrix. Only missions and tiles
  from ticked expansions are ever used. Two presets: **Core box only** (Base
  Game only) and **Everything**. You cannot continue with nothing ticked.
- A summary line shows how many **library missions are playable** and how many
  **tiles are usable for random maps** with your current choices. (The mission
  count takes your survivor count and minutes-per-mission window into account,
  see step 2.)
- **Force include / exclude tiles** - one chip per tile face of the expansions
  you ticked. Click a chip to cycle: normal, **always used** (green) and
  **never used** (red, struck through). Hovering a chip shows the tile in the
  preview box. "Always used" applies to random maps only (the tile is placed
  somewhere on each random map when possible). "Never used" applies to random
  maps and also drops any library mission that uses that tile.

### 2. Players & length

- **Survivors** - 1 to 6, default 4. This is the group size the campaign is
  planned for. It matters a lot for the library: most official missions are
  written for exactly 6 survivors. Missions designed for another group size
  stay eligible but are only picked after the ones that match; the preview
  marks them with a **Designed for N survivors** badge.
- **Campaign length** - choose one:
  - **Number of missions** (default): 1 to 20, default 5. You get exactly that
    many missions.
  - **Total play time**: 1 to 30 hours, default 4. Missions are added until
    there is less time left than the **Min** minutes below; the total never
    goes over the number of hours you asked for.
- **Minutes per mission** - **Min** and **Max**, 10 to 300 in steps of 5,
  defaults 30 and 120. Library missions are only offered when their play time
  overlaps this window; random missions aim for a length inside it and never
  exceed Max by more than 10% (the preview flags any mission above Max). Moving one
  end pushes the other so Min never exceeds Max.

### 3. Difficulty & style

![Step 3 of the wizard](screenshots/11-generator-step3.png)

- **Difficulty curve** - *Easy*, *Medium*, *Hard*, **Ramp up** (default) or
  *Random*. Ramp up goes easy, then medium, then hard in three even stretches
  across the campaign; *Random* picks a difficulty for each mission. Random
  missions hit the requested difficulty; library picks are chosen *close to*
  it (and to the target length), and the library is mostly Medium and Hard (2
  easy, 33 medium, 47 hard), so on *Easy* you will see Medium library missions.
- **Mission style** - *Curated library*, *Random maps*, *Mixed* (default), and
  the **Random maps share** slider for Mixed.
- The next three blocks only appear when library missions are in play
  (Curated library or Mixed):
  - **Library sources** - checkboxes with counts: *Official weekly missions*
    (50), *Kvm fan missions* (19), *Kvm Gaming Nights* (9), *DD* (4, by Doug Dinneen). All on by
    default.
  - **Tags** - click a tag to cycle: normal, **must have one of** (green) or
    **never** (red). With several green tags, a mission needs at least one of
    them. Tags: `christmas`, `duo`, `easter`, `gaming-night`, `halloween`,
    `long`, `multi-board`, `new-year`, `origin-story`, `seasonal`, `short`,
    `solo`, `thanksgiving`.
  - Three checkboxes, all on by default except the second:
    - **Keep story arcs together** (on) - when a mission that belongs to a
      multi-part story is picked, its remaining parts follow right behind it,
      in order, as far as they fit in the campaign length and your filters.
    - **Only missions with complete maps** (off) - leaves out missions whose
      map could not be fully read. With it off, such missions are included
      and the preview marks them **Map needs review**.
    - **Place detected tokens on library missions** (on) - see
      [partial tokens](#what-partial-tokens-means).
  - A live line tells you **how many library missions match these filters**.

### 4. Map options (Random maps and Mixed only)

![Step 4 of the wizard](screenshots/12-generator-step4.png)

- **Minimum** / **Maximum** - the size of random maps, in tiles, as width (W)
  by height (H), each 1 to 5 (up to 5 by 5 = 25 tiles; such a board needs at least 25 different tile numbers, so own several expansions, and it prints on its own page automatically). Defaults: minimum 2 by 2, maximum 3 by 3. A line
  underneath restates the result ("Each random map will be between 2x2 and 3x3
  tiles"). A map is never a single tile.
- **Map shape** - a slider from **Rectangular** (left) to **Irregular**
  (right) in steps of 10%, with a tick at the centre. Each random mission
  independently picks an irregular outline (L, T, S, U, plus, staircase,
  diagonal and half-offset, like the official oddly shaped boards) with the
  chosen probability, otherwise a full rectangle. The readout shows the split
  ("70% rectangular · 30% irregular", "Mix (50/50)" in the middle). Far left =
  all rectangles, far right = all irregular. The default is 70% irregular (the
  old "Any" choice). Curated missions keep their own maps.
- **Separate maps** - a 0-100% slider ("Separate maps", default 0% = off)
  plus a **Maps** 2 / 3 choice (disabled at 0%). Such a mission is played on 2-3
  full, unconnected boards at once by a split group, like the official "A New Dawn
  - Part IV": each map has its own Survivor Starting Zone, Starting Spawn, spawns,
  objectives (shared out over the maps) and, if the mission has an Exit, its own
  Exit. A "Split Up" rule says how many Survivors start on each map. About 15 min
  per extra map. The preview
  shows an "N maps" badge; in the editor use the "+" tab to add a map.
- **Include cars** (on) - lets the generator put up to two cars on the street,
  only on bigger boards (see below).
- **Include doors** (on) - lets the generator put doors on building walls.
  The wizard's note: doors appear in about 60% of missions, and a door rule is
  only written when doors were actually placed.
- **Some doors start open** (on, needs doors) - one or two doors are placed
  open (`Door-Open-Red`), mostly on street-facing doorways.
- **Abominations** (on) - hard missions may start with an Abomination on the
  map ("Early Visitor") or spring one on the first Survivor to reach the Exit
  ("Surprise Guest").
- **Noise tokens** (on) - rules such as "Radio Bait" / "Blaring Alarm" put a
  Noise token on a street; with PariZ tiles in your collection the Trapdoor
  ("Hatch to the Sewers") and Exploration ("Dig Deeper") tokens can appear too.
- **Link missions with a light story** (on) - see
  [Campaign story](#campaign-story).

### 5. Preview

![Step 5 of the wizard](screenshots/13-generator-preview.png)

The wizard generates a draft as soon as you arrive here.

- **Campaign title** - leave empty to use the suggested one (shown greyed) or
  type your own.
- **Seed** and the dice button (**New random seed**), **Reroll all** - see
  [Seeds](#seeds-rerolling-and-remembered-settings).
- One row per mission: number, a **map thumbnail** (tiles with their rotation,
  plus any tokens; click it to enlarge; a missing map shows "No map"), title,
  the buttons **Lock**, **Reroll**, **Make random / Make library** and
  **Pick...** (see [Editing the draft](#editing-the-draft)), a badge (the
  library code such as `WM12` or `KVM09`, or `RANDOM`), difficulty, minutes,
  and for random missions the board outline and tile count ("Diagonal - 3
  tiles"). Random missions also show a small **Difficulty score** meter
  (0-100; hover for the band and target). The tiles used are listed too. Library missions with detected
  tokens carry a note ("Partial tokens placed (N): spawns, start, exits, doors;
  objectives may be missing").
- A total line: number of missions and total minutes (and hours).
- **Replace current campaign** (shown as **Create campaign** when the current
  campaign is empty) asks you to confirm, then replaces the current campaign
  and closes the wizard. **Append to current campaign** adds the missions
  after the ones you already have (see [Appending](#appending-to-the-current-campaign)).

![Preview with map thumbnails and a locked mission](screenshots/15-generator-preview-thumbs.png)

### Editing the draft

- **Lock** keeps a mission exactly where it is: **Reroll all** and the
  other buttons on that row leave it alone until you unlock it. Click again
  to unlock.
- **Reroll** gives that row a new mission of the same kind (see Seeds below).
- **Make random** / **Make library** switches the row between a procedurally
  generated mission and a curated one, regenerating it with the same target
  difficulty and length.
- **Pick...** opens a searchable list of library missions (search by title,
  code or tag) showing difficulty, minutes, the group size it was designed
  for and a "Map needs review" badge where the imported map is uncertain. By
  default it lists the missions your settings allow; tick **Show all (ignore
  settings)** to browse the whole library. Missions already used by another
  row are greyed out.
- Locks and picks are kept when you go **Back**, change a setting and come
  forward again, as long as the pick is still playable with your expansions;
  rerolls and swaps belong to the old draft and are not kept. If you change
  nothing, the draft stays exactly as it was.

If something cannot be built, a red message tells you what to try: not enough
tiles (own more expansions, un-exclude tiles or use a smaller map), no valid
map found (Reroll all, a new seed, or a smaller map), or a generic "try a new
seed".

## How random missions are built

A random mission is assembled in this order. All text is original wording in
the style of the official missions (not copied from them), written in English
whatever language the app interface is in.

**1. The board.** A size is chosen within your Minimum-Maximum range and a
shape according to your **Map shape** slider. Tiles come only from the
expansions you ticked (minus your "never used" tiles). Each tile *number* is
used at most once per map (one face, R or V, per number), so a small collection
limits how large a map can be; the generator shrinks the board if it must.

**2. The tile layout.** Tiles are placed so that the roads make sense:

- streets must line up and join streets across every tile edge;
- the finished map has no dead-end streets;
- the street network opens to the edge of the board in at least three places
  (two if that is not possible), and no street loop is sealed off in the
  middle. Interior-only tiles (mansion floors, catacombs) are allowed but
  chosen less often.

**3. Objectives and rules.** The generator picks 2 objectives on Easy, 2-3 on
Medium and 3 on Hard. The last one is always a "finale" (typically getting to
the Exit, or holding out for a number of rounds); the earlier ones are things
like collecting coloured Objectives, opening Supply Crates, closing a Spawn
zone, clearing buildings or streets, or killing a number of zombies. Then it
adds special rules: 1-2 on Easy, 2 on Medium, 2-3 on Hard. Every objective
and rule has a weight per difficulty (for example a "burn the nest" objective
or a "Surge" spawn rule is rare on Easy and common on Hard), and the picks
avoid contradicting each other. A rule that needs something on the board (a
door, a crate, a car, an Exit, several Spawn zones, an Objective of a given
colour) is only chosen when the map really has it. The objectives are marked
**Ordered** or unordered at random (about 40% ordered). The mission gets a
2-3 sentence intro and a title such as "The Hollow Clinic", "Way Out of the
Depot" or "Parade Ground: Bad Neighbors". Within one campaign no title word is
reused (nouns, adjectives, "of the Dead"-style suffixes, times of day, leading
verbs), no two titles in a row share a pattern, and intro sentences are not
repeated. Places follow the map and the objectives: Fort Hendrix boards get
barracks and motor pools, Rio favelas and boardwalks, PariZ bistros and
catacombs, escape missions get "Run for the ...".

**4. Tokens.** Tokens are placed to match the text:

- **Spawn zones**: coloured Red, Blue or Green, on board edges where streets
  leave the map, spread over different sides where possible, plus exactly one
  **Starting Spawn**. Easy missions mostly have 1-2 coloured spawns, Medium
  2-3, Hard 2-4. **Boards bigger than 9 tiles get more**: about +1 coloured
  spawn per 5 tiles beyond 9 (12 tiles +1, 20 tiles +2, 25 tiles +3), and from
  16 tiles up a mission with a coloured-objective rule asks for more objectives
  ("Take all 6 Red Objectives"), up to +4 at 25 tiles, and up to 3 cars. A 5x5
  board typically has 5-6 spawns plus the Starting Spawn and 5-7 objectives. Up
  to 9 tiles nothing changes.
- **Survivor Starting Zone**: exactly one, almost always on a street and usually
  close to a spawn (a few zones away).
- **Exit**: only when an objective or rule talks about one, typically several
  zones from the start and on the edge of the board.
- **Objectives and Supply Crates**: inside buildings, spread over different
  tiles and buildings where possible, in the numbers the text asks for.
- **Cars**: up to two (a Police Car, then a Pimpmobile), on boards with at least
  5 tiles and a 3 by 3 footprint or plenty of straight street, on straight
  road sections, parked along the street. Car rules mirror the official ones:
  "Hot-Wired" (the Police Car can be driven, searching draws until a weapon),
  "Where Are the Keys?" (only the holder of a coloured Objective can drive it),
  "Pimpweapon in the Trunk", plus roadblock / glove-compartment / alarm.
- **Open doors**, **Noise**, **Trapdoor**, **Exploration** and **Abomination**
  tokens: only placed together with a rule that uses them, and only if you left
  the matching option on (Trapdoor and Exploration need a PariZ tile in the
  pool because that art belongs to that box).
- **Doors** (closed): placed on the doorways printed on the tile art, between a
  building and the street or between two rooms. Each building that holds an
  objective or crate gets a door when it has a doorway. Coloured doors appear
  when a rule such as a colour-coded lock or alarmed door needs one. A mission
  only has doors some of the time (about 6 in 10), and door rules are only
  written when doors exist.

**5. Balance and the difficulty score.** Spawns, objectives and board size scale
with the number of survivors: about 0.15 more coloured spawns per survivor above
4 (less below), one extra objective now and then with 5 or more survivors, and a
soft preference for bigger boards for bigger groups (the official missions use
about 4.3 tiles for 1-2 survivors and 5.5 for 5+). Every random mission gets a
**difficulty score** from 0 to 100 (spawns, abominations, how hard its objectives
and rules are written to be, distance from start to exit, doors, board size and
survivor count). Easy aims at 30, Medium at 50, Hard at 70; a mission that lands
more than 12 points away is re-rolled (objectives, rules and tokens on the same
map, up to 6 tries) and the closest is kept. The meter in the Preview shows it.

**6. Length.** The mission time is an average of what you asked for and an
estimate from the map size and objectives (minimum 15 minutes). See
[Limitations](#limitations): it can land slightly outside your Min-Max window.

![A generated mission page](screenshots/14-generated-mission.png)

## Campaign story

With **Link missions with a light story** on, a new campaign gets a two-sentence
opening (a recurring contact such as "Mama Ruiz", the group's base, the horde's
nickname and the goal), added at the start of the **first mission's intro**, and
every random mission opens with a sentence looking back at the previous one ("Behind
them lies the Clinic, where everyone made it out, tired but whole.") and
the next lead; the last mission says it is the final job. Library missions keep
their own text unchanged. There is no rule carry-over between missions. The text
is English and editable in the mission editor; with the option off nothing is
added. Appending missions adds the bridges but no campaign opening.

## The curated library

The bundled library holds **82 missions**, imported from published and
fan-made mission books:

| Source | Missions | Notes |
|---|---|---|
| Official weekly missions (WM) | 50 | |
| Kvm fan missions (Kvm) | 19 | |
| Kvm Gaming Nights (KvmGN) | 9 | two story arcs |
| DD | 4 | Doug Dinneen (@dumbdiety) |

(A "fan-made compilation" source exists internally but only duplicated the
above; it is not offered in the wizard.)

Each entry carries its original intro, objectives (ordered or not), special
rules, difficulty, play time, group size, required expansions, tile layout and
rotations. When imported, the survivor count is set from your wizard value
(kept within the mission's own range), the play time is the middle of the
mission's range. The source (code, author, reference) is stored on the mission but not printed.

- **Tags** (see step 3) describe a mission: `origin-story` (6, one per hero),
  `solo` (6) and `duo` (4) for tiny groups, `seasonal` (12) plus the specific
  season (`christmas`, `easter`, `halloween`, `new-year`, `thanksgiving`),
  `gaming-night` (the 9 KvmGN missions), `multi-board` (4 missions on several
  boards), `long` (2 hours or more, 8 missions) and `short` (30 minutes or less,
  9 missions). Seasonal missions are not treated specially - they are picked
  like any other unless you exclude `seasonal` or the specific season.
- **Story arcs** (17 missions): *A New Dawn* (6 parts), *Haunted House* (2),
  and the two Kvm Gaming Nights arcs *On the Road* (3) and *Switch City* (6).
  With **Keep story arcs together**, parts always come in the right order, one
  right after the other.
- **Group size**: 31 missions work for any group size; the others fix it
  (30 official/Gaming Night missions say 6 survivors, 10 say 4, plus solo and
  duo missions). Missions whose range does not include the Survivors value in step 2
  are still offered but rank below the ones that fit.
- **Map-ready vs not**: 70 missions are *map-ready* - the whole tile layout
  was read reliably. The other 12 are not: of those, 11 come with a partial
  or approximate tile layout and 1 (Kvm09) has no map at all. **Only missions
  with complete maps** hides all 12.
- **No repeats**: a library mission is used at most once per campaign.

### What "partial tokens" means

Tokens for library missions come from an automatic scan of the printed maps,
not from hand entry. With **Place detected tokens on library missions** on,
the campaign gets the **Spawn zones, Starting Spawn, Survivor Starting Zone,
Exit and closed doors** that the scan found (57 of the 82 missions have
tokens). The scan is good at those, but **objectives, crates and
abominations are often printed as art rather than tokens, so they are usually
missing**. Missions marked "Partial tokens placed" in the preview need you to
add the missing markers in the map editor. Turn the checkbox off if you would
rather start from a bare map and place everything yourself.

## Seeds, rerolling and remembered settings

- **Seed**: the generator is deterministic. The same seed with the same
  settings (and the same library) produces the same campaign, so you can note
  a seed and get the same result again, or share seed plus settings with a
  friend. Type any text into **Seed** and click **Reroll all** to re-plan with
  it. The **dice** button picks a new random seed and regenerates at once.
  Every time the wizard opens it starts with a **fresh random seed**; the
  **Previous seed** button next to the dice restores the seed you had before
  (at first the last campaign you generated in an earlier session, then
  whatever the dice replaced), and is disabled when there is none.
- **Reroll all** (formerly Regenerate) rerolls every mission that is not
  locked. If you typed a different seed first, it re-plans from that seed
  instead (keeping your locks and picks).
- **Reroll** (on a row) swaps just that mission for a new one of the same kind
  (a library mission for a library mission, a random one for a random one)
  with the same target difficulty and length, leaving the rest alone. A
  rerolled library mission is never one used elsewhere in the campaign, and
  with **Keep story arcs together** on it will not choose story-arc missions
  (so it cannot break an arc). If no other library mission fits, you get a
  random one instead. Rerolls are deterministic: the draft is the seed plus
  the ordered list of your edits (rerolls, swaps, picks, locks), so the same
  seed, settings and edits always give the same campaign. (Nothing saves or
  shares that list yet; once you create the campaign, export the JSON to keep
  it.)
- **Remembered settings**: every setting in the wizard (including any title
  you typed, but not the seed) is saved in your browser and restored the next
  time you open the wizard. To get a campaign back, use **Previous seed** or
  type its seed.
  Settings are stored per browser, not in the campaign file.

## Appending to the current campaign

**Append to current campaign** (Preview step, enabled only when the current
campaign already has missions) adds the draft's missions after the existing
ones instead of replacing everything. Their titles continue the numbering
(with 3 existing missions the new ones are `M4 - ...`, `M5 - ...`). The
campaign's title, cover, page size and the existing missions are left
untouched, no confirmation is needed, and there is no undo - delete the
missions you do not want, as for any mission.

## After you create the campaign

The result is an ordinary campaign. Every mission is named `M1 - <title>`,
`M2 - ...` and so on, and everything can be edited like any hand-made
campaign: rename the campaign, edit the intro, objectives and special rules in
the mission editor, rearrange or delete missions, move tiles and tokens in the
map editor, add blood stains and artwork, adjust the page layout, export JSON
and print. The generator never touches it again. Random missions, in
particular, are best treated as a first draft: skim the text and look at the
map before you print.

## Limitations

- **Approximate placement.** Random tokens are placed using a simplified 3 by
  3 grid of zones for each tile. Spawns, starts and Objectives therefore land
  in a sensible zone but not always exactly where a designer would put them,
  and thin streets can blur the line between "building" and "street". Eyeball
  the map.
- **Few doors on Rio Z Janeiro and Pariz tiles.** The printed art of those
  expansions has few clear doorways, so random maps built from them often get
  fewer doors or none (a map needs at least two usable doorways to get any, and
  then no door rules appear).
- **Imported tokens are partial** (see above): objectives, crates and
  abominations are often missing and must be added by hand; 13 map-ready
  missions have no detected tokens at all.
- **Some library missions have no complete map.** 12 of 82 have a partial or
  approximate layout, and Kvm09 has no map. Use **Only missions with complete
  maps** to avoid them.
- **Long mission text means a small map.** Imported missions with a lot of
  text (for example WM24, WM34, WM40) leave little room, so their map is
  printed small. Use the layout editor or trim the text. Bulleted lists inside
  imported rules may also run together into one paragraph.
- **The default 30-120 minute window** still hides library missions outside
  it. Widen **Minutes per mission** in step 2 to see them.
- **Group size ranks, it does not filter.** Missions written for another group
  size are used only when the matching ones run out (badge **Designed for N
  survivors**).
- **Random mission length can exceed Max by up to 10%.** The length is an
  estimate clamped to Min..Max+10% (for example at most 66 minutes with Max
  60); the preview flags missions above Max. Library missions keep their real
  duration. In "Total play time" mode the total never exceeds the hours you set.
- **Comic Book Extras Vol. 2 adds nothing to random maps** and no library
  missions need it; only Base Game, Washington Z.C., Fort Hendrix, Rio Z
  Janeiro and Pariz tiles are used.
- **English only.** The library text and everything the generator writes
  (titles, intros, objectives, rules) are in English, even when the app
  interface is Spanish or French. The wizard's own notes and badges are
  translated.
- **Not playtested.** Random objectives and rules are composed from templates
  that follow the structure of 2nd edition missions, but a random mission is
  not balanced or playtested; adjust to taste.

## FAQ and troubleshooting

**"0 library missions match these filters" or a very small number.**
The line at the bottom of step 3 combines every filter. Check, in order:
expansions ticked in step 1 (a mission needs every expansion it uses), the
**Survivors** value (most missions fix a group size - try 6), **Minutes per
mission** (widen to 10-300), the source checkboxes, tags set to *never*/*must
have*, **Only missions with complete maps**, and tiles marked "never used".
Step 1 shows the playable count with all sources and tags on, which is
handy for comparing.

**The wizard says it ran out of library missions.**
You asked for more missions than match the filters. In Curated library or Mixed
mode the missing slots are generated as random missions, and the preview row
shows "No matching library mission left; generated procedurally instead." (translated)
Loosen the filters or pick *Random maps*.

**A library mission has no tiles listed / an empty or partial map.**
It is one of the 12 missions without a complete map (Kvm09 has none at all).
Turn on **Only missions with complete maps** to avoid them.

**A red error appears: not enough tiles / could not build a valid map.**
Random maps need at least two usable tile numbers and enough of them to fill
the board. Own more expansions, un-exclude tiles, use a smaller maximum map
size, or click **Reroll all** / the dice for another attempt. If random maps
are impossible but library missions exist, the wizard falls back to library
missions and notes it.

**Why are my missions not "Easy"?**
The library has only 2 easy missions. On *Easy* the closest available ones (usually
Medium) are used. Choose *Random maps* for guaranteed Easy missions.

**I want to keep a good result.**
Click **Lock** on the missions you like and **Reroll all** the rest, or
simply create the campaign and use **Export JSON**.

**I want a different campaign with the same settings.**
Click the dice button on the Preview step.

**Where are my previous generator choices?**
Restored automatically from your browser the next time you open the wizard.
Clearing site data resets them to the defaults.

**Can I generate only part of a campaign, or add to my current one?**
No: the wizard always creates a whole new campaign that replaces the current
one.

## Door defaults and the edge-join rule

- A door on the **outside** of a building (room <-> street or open ground) is **closed by default**: the generator never puts a
  Closed-door token on it. A door token drawn there is an **Open door** (it starts open), or a coloured (Blue/Green) key
  door, which is a lock that needs its key.
- A doorway **between two parts of a building** (room <-> room, room <-> corridor, also where two tiles' rooms meet) is **open
  by default**. A **Closed door** token on it means that doorway starts closed. The generator never puts an Open-door token
  on an interior doorway.
- The special rules talk about *closed doors* and *open-door tokens* accordingly ("Boarded Up" boards up every closed door,
  entrances included; doorways without a token keep their default).
- Tile joins: a street edge never touches a building wall, and a building edge faces another building edge or nothing (board
  edge, gap of an irregular board). The one exception is an official layout pattern (a full-width street strip beside a
  partly built edge). Open ground counts as outside like the street.
- Maps built from Fort Hendrix, Rio and PariZ tiles get fewer door tokens (their art has few interior doorways), but door rules
  still appear.
