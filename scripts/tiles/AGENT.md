# Agent instructions: revise tile proposals from human reviews

Read `scripts/tiles/README.md` once for the format. The human saves reviews with Space / Ctrl+S in the annotator: they land
in `scripts/tiles/reviews/<face>.json` (they will tell you "the reviews are in scripts/tiles/reviews"; missions are in
`scripts/missions/review/reviews/`). A review saved with Space only (no edits, no comments) means "accepted as is".
Faces of the other games (`classic-base-2C`, `western-base-10R`...) have no proposal: their review's `annotation` is
simply the human's data (status `unannotated` = nothing drawn yet, nothing to do). Then, for the faces the human reviewed:

1. List `scripts/tiles/reviews/*.json`. For each review, load the matching `proposals/<face>.json`.
   Skip a review whose `proposalRevision` is lower than the proposal's `revision` (already answered). A face without a
   proposal file has nothing to revise: leave it (or, if asked, write a first proposal under the same id).
2. Read the review: `status` and `comment` (face level); every `items[]` entry has a `verdict` and maybe a
   `comment`. `annotation` is the human's final geometry: **it is the ground truth**, trust it over your own
   proposal wherever they differ. `modified` items carry `before` (your version) and `after` (theirs);
   `deleted` items must not come back; `added` items must be kept; `accepted` items are confirmed - do not touch.
3. Status handling:
   - `approved`: nothing to do (the build uses the review's annotation).
   - `reviewed` / `changes-requested`: revise.
4. Revise: start from `review.annotation`, apply every comment (comments are instructions: "building is 0.02
   too small on the left", "car belongs on the road lane"). Look at the tile art again
   (`public/images/tiles/<face>.png`, hi-res 1-21 only in the user's local zip, see
   `docs/architecture/mission-generator.md`) before moving things. Learn from the corrections and apply the same
   fix to similar faces (mirror pairs, same building style) - say so in `notes`.
5. Write `proposals/<face>.json`: same schema, `status: "proposed"`, `revision` = old revision + 1, update
   `notes` with what changed and what is still a guess, keep ids stable for untouched items.
6. Validate: `npm run tiles:build -- --check` must print 0 errors for the face (fix every error; warnings are
   judgement calls, mention them in `notes` if kept). Do not edit `reviews/` and never edit
   `src/data/tileAnnotations.generated.ts` by hand.
7. Report which faces were revised and which comments you could not satisfy and why.

Round street corners: a painted kerb arc where the street bends 90 degrees (e.g. 1R bottom-left) is a `corners[]` item
(`closed-round`, centred on the tile corner, radius to the outer edge of the kerb stones) plus a street zone that IS the quarter disc
(its kerb edge has `bulge` 0.4142) and a **street** zone outside it sharing the arc (opposite bulge; the pavement/sidewalk between the kerb and the buildings is street, merged into an adjacent street zone of the tile when they share an edge run, otherwise left as its own street zone on the edge; never part of the bend zone); use `src/data/tileAnnotations/corners.ts`
(`makeCorner`, `shapeCorner`, `setCornerRadius`) or `node scripts/tiles/seed-corners.mjs` rather than hand-writing arcs. Keep a human's
`corners` / `bulge` data from the review as it is; the edge connectors stay `street` along the bend (and the pavement strip beyond it).
Skid marks and plaza block corners (street around a convex corner) are not street bends.

Rules: coordinates are 0..1 of the unrotated art; keep zones tiling the tile (no gaps > 1.5%, overlaps < 1%);
doorway ends must lie on the shared boundary of the two zones they name; edge spans must cover each edge once.

Doorway kinds: write `exterior` (exactly one side indoor = room/corridor, the other street/open) or `interior` (both sides
indoor, closed only by a Closed-door token). Old `street` / `room` in a review mean exterior / interior; write the new names in
proposals. A doorway on the tile border (`zones: [room, null]`) is always `interior` (it can only lead into a building of the
neighbouring tile); never put one on a street/open zone. Never draw a doorway between two outside zones. Edge connectors: a room/corridor span on an edge must meet a
building span on the neighbour (or nothing), never a street/open span; mark the real extent of buildings on each edge.
