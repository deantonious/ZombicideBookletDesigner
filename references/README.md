# references/ - source missions kept for reference

One folder per source mission, with stable ids that match the mission-library ids where one exists. **Everything under
`references/missions/` is third-party material (Guillotine Games, Kristov/KvmGN, the Zombicide Compilation authors,
boardgamecompendium.com, Udo's 3D World) and is git-ignored. This repo is public: never commit files under
`references/missions/`.** Only this README and the generated `index.json` are committed.

## Layout

```
references/
  README.md                       (committed)
  index.json                      (committed, generated) [{id, source, code, title, box?, origin:{site,url,file}, files:[...], libraryId?}]
  missions/                       (git-ignored)
    classic/<box-slug>/classic-<id>/  page-1.webp [page-2.webp ...]  mission.pdf  meta.json     e.g. classic/zombicide/classic-a01
    wm/wm-NN/            mission.pdf  meta.json        (wm-04-dup = a re-upload of WM4 filed as WM6)
    kvm/kvm-NN/          mission.pdf  meta.json
    kvmgn/kvmgn-0N/      mission.pdf  meta.json        (one PDF per Gaming Night booklet; libraryIds = kvmgn-2a.. etc.)
    dd/dd-0N/            mission.pdf  meta.json
    fanmade/compilation-<version>/    mission.pdf  meta.json   (the three FanMadeMissions PDFs)
    udo/hof-<sheet stem>/             sheet.jpg  meta.json     (all Hall of Fame sheets; the 8 adapted ones carry libraryId udo-NN)
```

* `classic` - the 152 community-made (fan) Classic (1st edition) missions from boardgamecompendium.com. Page images come from
  `community_campaigns/zombicide/images/<NN-box>/` (outside this repo), `mission.pdf` is downloaded from the `pdf_url`
  in its `missions.json`. `<box-slug>` is the box folder without its number prefix (`zombicide`, `prison-outbreak`,
  `toxic-city-mall`, `rue-morgue`, `uncategorized`). `meta.json` is the `missions.json` entry plus `id`, `source`, `code`
  (`A1`), `title` (without the code), `box` and a whitespace-normalised `required_boxes`.
* `wm`, `kvm`, `kvmgn`, `dd`, `fanmade` - the mission PDFs of the "Zombicide Compilation" folder
  (`D:/MEGAsync/Personal/Juegos/Zombicide Compilation`; manuals, resources, zips and STLs are NOT copied). Ids reuse the
  `scripts/missions/raw/<id>.json` ids (`wm-NN`, `kvm-NN`, `dd-NN`), so `libraryId` points at the library record.
* `udo` - Udo's 3D World Hall of Fame sheets (also still in `scripts/hof/images/`, which is left untouched).
  The folder id is `hof-<file stem>`; titles come from `scripts/hof/extracted/` when present.

## Rebuild

```bash
# copy/refresh everything (idempotent: unchanged files are skipped by size + sha1; sources are never moved or deleted)
python -I scripts/references/build-references.py \
  --classic "../community_campaigns/zombicide" \
  --compilation "D:/MEGAsync/Personal/Juegos/Zombicide Compilation" \
  --hof scripts/hof/images

# additionally download the 152 Classic mission PDFs (sequential, ~1 s apart, skips existing, validates %PDF)
python -I scripts/references/build-references.py --classic "../community_campaigns/zombicide" --download-pdfs

# fetch missing Udo sheets straight into the layout (then re-run the first command to refresh index.json)
python -I scripts/hof/download.py
```

Each source argument is optional; `index.json` is always rebuilt from the `meta.json` files on disk. Commit `index.json`
after a rebuild (it contains ids, titles and origin URLs only, no mission text).

Consumers: `scripts/missions/extract.py` (`references/missions/wm/*/mission.pdf` etc., see `scripts/missions/README.md`)
and `scripts/hof/*.py` (read `references/missions/udo/*/sheet.jpg`).

## Licence note

These files are other people's work, kept locally for transcription and adaptation only (the app is open source and
non-commercial; adapted missions are rewritten in our own words and credit the original). Do not redistribute them and do not
add them to git.
