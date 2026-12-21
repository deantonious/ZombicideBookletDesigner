# references/ - source missions kept for reference

One folder per source mission, with stable ids that match the mission-library ids where one exists. **Everything under
`references/missions/` is third-party material (Guillotine Games, the Zombicide Compilation authors and the fan
designers) and is git-ignored. This repo is public: never commit files under
`references/missions/`.** Only this README and the generated `index.json` are committed.

## Layout

```
references/
  README.md                       (committed)
  index.json                      (committed, generated) [{id, source, code, title, box?, origin:{site,url,file}, files:[...], libraryId?}]
  missions/                       (git-ignored)
    wm/wm-NN/            mission.pdf  meta.json        (wm-04-dup = a re-upload of WM4 filed as WM6)
    dd/dd-0N/            mission.pdf  meta.json
    fanmade/compilation-<version>/    mission.pdf  meta.json   (the three FanMadeMissions PDFs)
```

* `wm`, `dd`, `fanmade` - the mission PDFs of the "Zombicide Compilation" folder
  (`D:/MEGAsync/Personal/Juegos/Zombicide Compilation`; manuals, resources, zips and STLs are NOT copied). Ids reuse the
  `scripts/missions/raw/<id>.json` ids (`wm-NN`, `dd-NN`), so `libraryId` points at the library record.

## Rebuild

```bash
# copy/refresh everything (idempotent: unchanged files are skipped by size + sha1; sources are never moved or deleted)
python -I scripts/references/build-references.py --compilation "D:/MEGAsync/Personal/Juegos/Zombicide Compilation"
```

Without `--compilation` nothing is copied; `index.json` is always rebuilt from the `meta.json` files on disk. Commit `index.json`
after a rebuild (it contains ids, titles and origin URLs only, no mission text).

Consumers: `scripts/missions/extract.py` (`references/missions/wm/*/mission.pdf` etc., see `scripts/missions/README.md`).

## Licence note

These files are other people's work, kept locally for transcription only (the app is open source and
non-commercial). Do not redistribute them and do not
add them to git.
