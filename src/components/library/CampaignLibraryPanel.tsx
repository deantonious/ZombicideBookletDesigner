import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getEditionTheme } from '../../data/editionThemes';
import { createExampleCampaign } from '../../data/exampleCampaign';
import { useTranslation } from '../../i18n/LocaleContext';
import {
  duplicateCampaign,
  exportAllCampaigns,
  listCampaigns,
  loadCampaignById,
  type CampaignMeta,
} from '../../store/campaignLibrary';
import { useCampaignStore } from '../../store/campaignStore';
import {
  createAndSwitchCampaign,
  deleteCampaignFromLibrary,
  importAndSwitchCampaigns,
  renameCampaignInLibrary,
  switchCampaign,
} from '../../store/campaignSwitch';
import { useDialogStore } from '../../store/dialogStore';
import {
  CampaignImportError,
  downloadCampaignJson,
  downloadCampaignLibraryJson,
  readCampaignsFromFiles,
} from '../../store/importExport';
import { flushAutosave } from '../../store/persistence';
import { LogoEmblem } from '../layout/LogoEmblem';
import { PanelSection } from '../layout/PanelSection';

type SortMode = 'updated' | 'title';

function formatRelativeTime(timestamp: number, locale: string, justNowLabel: string): string {
  const diffSec = Math.round((timestamp - Date.now()) / 1000);
  if (Math.abs(diffSec) < 30) return justNowLabel;

  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  const abs = Math.abs(diffSec);
  if (abs < 3600) return rtf.format(Math.round(diffSec / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(diffSec / 3600), 'hour');
  if (abs < 604800) return rtf.format(Math.round(diffSec / 86400), 'day');
  if (abs < 2592000) return rtf.format(Math.round(diffSec / 604800), 'week');
  if (abs < 31536000) return rtf.format(Math.round(diffSec / 2592000), 'month');
  return rtf.format(Math.round(diffSec / 31536000), 'year');
}

function formatMegabytes(bytes: number): string {
  return (bytes / (1024 * 1024)).toFixed(1);
}

export function CampaignLibraryPanel({
  visible,
  onPreview,
  onSwitchCampaign,
}: {
  visible: boolean;
  onPreview: (campaignId: string) => void;
  onSwitchCampaign?: () => void;
}) {
  const { t, locale } = useTranslation();
  const activeCampaignId = useCampaignStore((s) => s.campaign.id);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const renameInputRef = useRef<HTMLInputElement>(null);

  const [entries, setEntries] = useState<CampaignMeta[] | null>(null);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<SortMode>('updated');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [storage, setStorage] = useState<{ usage: number; quota: number } | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');

  const refreshStorage = useCallback(async () => {
    try {
      if (typeof navigator === 'undefined' || !navigator.storage?.estimate) {
        setStorage(null);
        return;
      }
      const est = await navigator.storage.estimate();
      if (typeof est.usage === 'number' && typeof est.quota === 'number' && est.quota > 0) {
        setStorage({ usage: est.usage, quota: est.quota });
      } else {
        setStorage(null);
      }
    } catch {
      setStorage(null);
    }
  }, []);

  const refreshList = useCallback(async () => {
    const list = await listCampaigns();
    setEntries(list);
  }, []);

  useEffect(() => {
    if (!visible) return;
    let alive = true;
    flushAutosave()
      .then(() => Promise.all([listCampaigns(), refreshStorage()]))
      .then(([list]) => {
        if (alive) setEntries(list);
      })
      .catch((err) => {
        console.error('Failed to load campaign library', err);
        if (alive) setEntries([]);
      });
    return () => {
      alive = false;
    };
  }, [visible, activeCampaignId, refreshStorage]);

  useEffect(() => {
    if (editingId) {
      renameInputRef.current?.focus();
      renameInputRef.current?.select();
    }
  }, [editingId]);

  const filtered = useMemo(() => {
    if (!entries) return [];
    const q = query.trim().toLowerCase();
    const matches = q
      ? entries.filter(
          (m) =>
            m.title.toLowerCase().includes(q) ||
            (m.author ?? '').toLowerCase().includes(q),
        )
      : entries;
    if (sort === 'title') {
      return [...matches].sort((a, b) =>
        (a.title || '').localeCompare(b.title || '', locale, { sensitivity: 'base' }),
      );
    }
    return matches;
  }, [entries, query, sort, locale]);

  async function handleOpen(id: string) {
    if (busy) return;
    setBusy(true);
    try {
      const ok = await switchCampaign(id);
      if (ok) {
        await refreshList();
        onSwitchCampaign?.();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleNewCampaign() {
    if (busy) return;
    setBusy(true);
    try {
      await createAndSwitchCampaign();
      await refreshList();
      await refreshStorage();
      onSwitchCampaign?.();
    } finally {
      setBusy(false);
    }
  }

  async function handleLoadExample() {
    if (busy) return;
    setBusy(true);
    try {
      await createAndSwitchCampaign(createExampleCampaign());
      await refreshList();
      await refreshStorage();
      onSwitchCampaign?.();
    } finally {
      setBusy(false);
    }
  }

  async function handleImportFiles(files: FileList) {
    if (files.length === 0 || busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const parsed = await readCampaignsFromFiles(files);
      if (parsed.length === 0) return;
      const { saved } = await importAndSwitchCampaigns(parsed);
      await refreshList();
      await refreshStorage();
      setNotice(
        saved.length === 1
          ? t('campaignLibrary.importedOne')
          : t('campaignLibrary.importedCount', { count: saved.length }),
      );
    } catch (err) {
      const message = err instanceof CampaignImportError ? err.message : t('toolbar.importFailed');
      await useDialogStore.getState().alert({ title: t('toolbar.importFailedTitle'), message });
    } finally {
      setBusy(false);
    }
  }

  async function handleExportAll() {
    if (busy) return;
    setBusy(true);
    try {
      await flushAutosave();
      const all = await exportAllCampaigns();
      if (all.length > 0) downloadCampaignLibraryJson(all);
    } finally {
      setBusy(false);
    }
  }

  async function handleExportOne(id: string) {
    if (busy) return;
    setBusy(true);
    try {
      if (id === activeCampaignId) await flushAutosave();
      const campaign = await loadCampaignById(id);
      if (campaign) downloadCampaignJson(campaign);
    } finally {
      setBusy(false);
    }
  }

  async function handleDuplicate(id: string) {
    if (busy) return;
    setBusy(true);
    try {
      if (id === activeCampaignId) await flushAutosave();
      await duplicateCampaign(id, t('campaignLibrary.copySuffix'));
      await refreshList();
      await refreshStorage();
    } finally {
      setBusy(false);
    }
  }

  async function handleCommitRename(id: string) {
    if (busy) return;
    const trimmed = editingTitle.trim();
    setEditingId(null);
    if (!trimmed) return;
    setBusy(true);
    try {
      await renameCampaignInLibrary(id, trimmed);
      await refreshList();
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(meta: CampaignMeta) {
    if (busy) return;
    const displayName = meta.title.trim() || t('campaignLibrary.untitled');
    const confirmed = await useDialogStore.getState().confirm({
      title: t('campaignLibrary.confirmDeleteTitle'),
      message: t('campaignLibrary.confirmDelete', { name: displayName }),
      confirmLabel: t('common.delete'),
      danger: true,
    });
    if (!confirmed) return;
    setBusy(true);
    try {
      await deleteCampaignFromLibrary(meta.id);
      await refreshList();
      await refreshStorage();
    } finally {
      setBusy(false);
    }
  }

  return (
    <PanelSection id="campaign-library" title={t('campaignLibrary.title')}>
      <div className="campaign-library-panel-view">
        <div className="campaign-library-controls">
          <input
            type="search"
            className="campaign-library-search"
            value={query}
            placeholder={t('campaignLibrary.search')}
            aria-label={t('campaignLibrary.search')}
            onChange={(e) => setQuery(e.target.value)}
          />
          <select
            value={sort}
            aria-label={t('campaignLibrary.sortLabel')}
            onChange={(e) => setSort(e.target.value as SortMode)}
          >
            <option value="updated">{t('campaignLibrary.sortUpdated')}</option>
            <option value="title">{t('campaignLibrary.sortTitle')}</option>
          </select>

          <div className="campaign-library-action-row">
            <button type="button" className="btn" disabled={busy} onClick={() => void handleNewCampaign()}>
              {t('campaignLibrary.newCampaign')}
            </button>
            <button type="button" className="btn" disabled={busy} onClick={() => void handleLoadExample()}>
              {t('campaignLibrary.loadExample')}
            </button>
          </div>
          <div className="campaign-library-action-row">
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => fileInputRef.current?.click()}
            >
              {t('campaignLibrary.importJson')}
            </button>
            <button
              type="button"
              className="btn"
              disabled={busy || !entries || entries.length === 0}
              onClick={() => void handleExportAll()}
            >
              {t('campaignLibrary.exportAll')}
            </button>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="application/json"
            multiple
            style={{ display: 'none' }}
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                void handleImportFiles(e.target.files);
              }
              e.target.value = '';
            }}
          />
        </div>

        {notice && (
          <div className="campaign-library-notice" role="status">
            <span>{notice}</span>
            <button
              type="button"
              className="icon-btn"
              aria-label={t('campaignLibrary.close')}
              onClick={() => setNotice(null)}
            >
              ✕
            </button>
          </div>
        )}

        {entries === null ? (
          <p className="campaign-library-empty">{t('app.loading')}</p>
        ) : entries.length === 0 ? (
          <p className="campaign-library-empty">{t('campaignLibrary.empty')}</p>
        ) : filtered.length === 0 ? (
          <p className="campaign-library-empty">{t('campaignLibrary.noMatches')}</p>
        ) : (
          <ul className="campaign-library-list">
            {filtered.map((meta) => {
              const isActive = meta.id === activeCampaignId;
              const isEditing = editingId === meta.id;
              const displayTitle = meta.title.trim() || t('campaignLibrary.untitled');
              const theme = getEditionTheme(meta.edition);
              const missionLabel =
                meta.missionCount === 1
                  ? t('campaignLibrary.missionCountOne')
                  : t('campaignLibrary.missionCount', { count: meta.missionCount });
              const editedLabel = t('campaignLibrary.edited', {
                time: formatRelativeTime(meta.updatedAt, locale, t('campaignLibrary.justNow')),
              });

              return (
                <li
                  key={meta.id}
                  className={`campaign-card${isActive ? ' is-active' : ''}`}
                  onClick={() => {
                    if (!isEditing) void handleOpen(meta.id);
                  }}
                >
                  <div className="campaign-card-head">
                    <div
                      className="campaign-card-thumb"
                      style={{ borderColor: theme.colors.descriptionBorder }}
                    >
                      {meta.coverThumb ? (
                        <img src={meta.coverThumb} alt="" className="campaign-card-thumb-img" />
                      ) : (
                        <div className="campaign-card-thumb-fallback">
                          <LogoEmblem className="campaign-card-emblem" />
                        </div>
                      )}
                    </div>

                    <div className="campaign-card-info">
                      {isEditing ? (
                        <form
                          className="campaign-rename-form"
                          onClick={(e) => e.stopPropagation()}
                          onSubmit={(e) => {
                            e.preventDefault();
                            void handleCommitRename(meta.id);
                          }}
                        >
                          <input
                            ref={renameInputRef}
                            type="text"
                            value={editingTitle}
                            aria-label={t('campaignLibrary.rename')}
                            onChange={(e) => setEditingTitle(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Escape') {
                                e.preventDefault();
                                e.stopPropagation();
                                setEditingId(null);
                              }
                            }}
                          />
                          <div className="campaign-rename-btns">
                            <button type="submit" className="btn btn-sm" disabled={busy}>
                              {t('campaignLibrary.save')}
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => setEditingId(null)}
                            >
                              {t('common.cancel')}
                            </button>
                          </div>
                        </form>
                      ) : (
                        <div className="campaign-card-title-row">
                          <span className="campaign-card-title" title={displayTitle}>
                            {displayTitle}
                          </span>
                          {isActive && (
                            <span className="campaign-active-badge">{t('campaignLibrary.active')}</span>
                          )}
                        </div>
                      )}

                      <div className="campaign-card-meta">
                        {meta.author && <span className="campaign-card-author">{meta.author}</span>}
                        <span>
                          {t(theme.labelKey)} · {missionLabel}
                        </span>
                        <span className="campaign-card-time">{editedLabel}</span>
                      </div>
                    </div>
                  </div>

                  <div
                    className="campaign-card-actions"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={busy}
                      onClick={() => onPreview(meta.id)}
                    >
                      {t('campaignLibrary.preview')}
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={busy}
                      onClick={() => void handleOpen(meta.id)}
                    >
                      {t('campaignLibrary.open')}
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={busy}
                      onClick={() => {
                        setEditingId(meta.id);
                        setEditingTitle(meta.title);
                      }}
                    >
                      {t('campaignLibrary.rename')}
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={busy}
                      onClick={() => void handleDuplicate(meta.id)}
                    >
                      {t('campaignLibrary.duplicate')}
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={busy}
                      onClick={() => void handleExportOne(meta.id)}
                    >
                      {t('campaignLibrary.export')}
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-danger"
                      disabled={busy}
                      aria-label={t('campaignLibrary.delete')}
                      title={t('campaignLibrary.delete')}
                      onClick={() => void handleDelete(meta)}
                    >
                      ✕
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {storage && (
          <div className="campaign-library-storage">
            {t('campaignLibrary.storageUsage', {
              used: formatMegabytes(storage.usage),
              quota: formatMegabytes(storage.quota),
            })}
          </div>
        )}
      </div>
    </PanelSection>
  );
}
