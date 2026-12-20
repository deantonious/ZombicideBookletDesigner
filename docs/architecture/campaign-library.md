# Campaign Library (`campaignLibrary.ts`, `persistence.ts`, `campaignSwitch.ts`, `CampaignLibraryPanel`, `CampaignPreviewModal`)

_Part of the architecture docs indexed in [`AGENTS.md`](../../AGENTS.md)._

The app persists multiple campaigns in IndexedDB and lists them directly inside the **Campaign Library** sidebar panel (`#sidebar-panel-campaigns`, `CampaignLibraryPanel.tsx`), opened from the first panel icon on the left rail. Full campaign previews (cover, mission list, and zoomable map thumbnails) load on demand inside `CampaignPreviewModal.tsx` when the user clicks a card's **Preview** button.

## IndexedDB key layout

| Key | Value |
|---|---|
| `zc-campaign:<id>` | Full `Campaign` JSON (including inline data-URL images) |
| `zc-campaign-index` | `CampaignMeta[]`: `{ id, title, author?, edition, missionCount, createdAt, updatedAt, coverThumb? }` |
| `zc-active-campaign` | Active campaign `id` string |
| `zombicide-campaign` | Legacy single-campaign key — **kept untouched as a read-only backup** for this release |

The library panel lists from `zc-campaign-index` alone so browsing it never loads every campaign body and its embedded images into memory. Full campaign bodies are only loaded when opening a campaign or clicking **Preview** (`CampaignPreviewModal`). The `Campaign` data model and `schemaVersion` are unchanged; `createdAt`, `updatedAt`, and `coverThumb` live only in the index.

## Core invariants and rules

- **Non-destructive actions**: New Campaign, Load Example, Import JSON, and the Campaign Generator's "Create as new campaign" all save a **new** library entry and switch to it without confirmation. Deleting a campaign only happens inside `CampaignLibraryPanel` behind a danger confirmation.
- **Always one active campaign**: Deleting the active campaign switches to the most recently updated remaining campaign. Deleting the last remaining campaign creates a fresh blank campaign so the editor is never empty.
- **ID collisions on import**: `importCampaigns` regenerates a fresh `nanoid()` whenever an imported campaign's `id` matches an existing library entry or repeats earlier in the same import batch.
- **Library backup envelope**: Export All writes `{ kind: 'zc-campaign-library', version: 1, campaigns: Campaign[] }`. `parseCampaignImportJson` accepts both single campaign files and the backup envelope; file inputs use `multiple`.
- **Card Studio is independent**: The global card library (`zombicide-card-library`) is unchanged and not tied to individual campaigns.

## Cover thumbnails (`coverThumb.ts`)

If `campaign.coverPage.illustrationDataUrl` is set (either a data URL or a relative asset URL like `./images/default_cover.png`), `generateCoverThumb` draws it to a canvas with longest side `<= 240 px` and stores a JPEG (`0.78` quality) in `CampaignMeta.coverThumb`. A bounded module-level cache (cap 64) keys on `src.length` plus a 32-bit FNV-1a hash over sampled slices so multi-megabyte data URLs are never fully hashed on autosave. In non-DOM environments (unit tests), it returns `undefined`.

## Flush-before-switch and delete race prevention

Debounced autosave (`500 ms`) tracks `prevCampaign` and ignores pure UI state updates (`selectedMissionId`, `activeMissionId`, selection) so browsing/scrolling never triggers a write or bumps `updatedAt`. Saves always key on the `Campaign` object being saved, never on a separately tracked active id.

**Critical rule:** every campaign switch and every delete **must** `await flushAutosave()` before mutating the store or deleting IndexedDB keys (`campaignSwitch.ts`). Without this:
- switching within 500 ms of an edit would reset the debounce timer and drop the old campaign's last edit;
- deleting the active campaign with a pending timer would let the timer write the deleted campaign back afterward.

Loading an existing campaign during `applySwitch` runs inside `withAutosaveSuppressed(...)` so switching does not immediately re-save it or overwrite its `updatedAt`. `AppShell` subscribes to `onBeforeCampaignSwitch` to close `MissionEditModal` and `MapEditModal` before the old `missionId` disappears.

## Legacy migration

`migrateLegacyCampaign()` runs once on startup:
1. If `zc-campaign-index` is absent and `zombicide-campaign` holds a valid campaign, save it into the library, make it active, and **leave `zombicide-campaign` untouched** as a read-only backup.
2. If neither exists (first launch), save `createExampleCampaign()` as the first entry and make it active.
3. If `zc-campaign-index` exists but `zc-active-campaign` is missing or points to a deleted body, open the most recently updated existing entry (or create a blank campaign if none remain).

## Multi-tab behavior and quota errors

- **Two tabs**: last write wins, as before. Index updates go through `idb-keyval`'s `update()` (single IndexedDB transaction), preventing index corruption. Cross-tab live sync (`BroadcastChannel`) is out of scope.
- **Persistent storage**: on first library load, `navigator.storage?.persist?.()` is called best-effort.
- **Quota errors**: on `QuotaExceededError` (or Firefox `NS_ERROR_DOM_QUOTA_REACHED`), autosave displays a single `dialogStore.alert` per session recommending exporting and deleting old campaigns.
