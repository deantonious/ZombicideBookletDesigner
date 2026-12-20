import { useEffect, useRef, useState } from 'react';
import { getEditionTheme } from '../../data/editionThemes';
import type { Campaign, Mission } from '../../data/types';
import { useTranslation } from '../../i18n/LocaleContext';
import { loadCampaignById } from '../../store/campaignLibrary';
import { useCampaignStore } from '../../store/campaignStore';
import { switchCampaign } from '../../store/campaignSwitch';
import { useDialogStore } from '../../store/dialogStore';
import { MapThumbnail } from '../generator/MapThumbnail';
import { LogoEmblem } from '../layout/LogoEmblem';

const THUMB_SIZE = 110;
const LIGHTBOX_SIZE = 560;

export function CampaignPreviewModal({
  campaignId,
  onClose,
}: {
  campaignId: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const activeCampaignId = useCampaignStore((s) => s.campaign.id);
  const isActive = campaignId === activeCampaignId;

  const [campaign, setCampaign] = useState<Campaign | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [zoomMission, setZoomMission] = useState<Mission | null>(null);

  const zoomRef = useRef(zoomMission);
  zoomRef.current = zoomMission;
  const busyRef = useRef(busy);
  busyRef.current = busy;

  useEffect(() => {
    let alive = true;
    const storeState = useCampaignStore.getState();
    if (campaignId === storeState.campaign.id) {
      setCampaign(storeState.campaign);
      setLoading(false);
      return;
    }

    setLoading(true);
    loadCampaignById(campaignId)
      .then((loaded) => {
        if (alive) {
          setCampaign(loaded);
          setLoading(false);
        }
      })
      .catch((err) => {
        console.error('Failed to load campaign preview', err);
        if (alive) {
          setCampaign(null);
          setLoading(false);
        }
      });
    return () => {
      alive = false;
    };
  }, [campaignId]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== 'Escape') return;
      if (useDialogStore.getState().pending !== null) return;
      if (zoomRef.current) {
        setZoomMission(null);
        return;
      }
      if (busyRef.current) return;
      onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleOverlayClick = () => {
    if (useDialogStore.getState().pending !== null || busy) return;
    onClose();
  };

  async function handleOpen() {
    if (busy || isActive) return;
    setBusy(true);
    try {
      const ok = await switchCampaign(campaignId);
      if (ok) onClose();
    } finally {
      setBusy(false);
    }
  }

  const title = campaign?.title?.trim() || t('campaignLibrary.untitled');
  const theme = getEditionTheme(campaign?.edition);
  const missions = campaign?.missions ?? [];
  const totalMinutes = missions.reduce((sum, m) => sum + (Number(m.duration) || 0), 0);
  const missionLabel =
    missions.length === 1
      ? t('campaignLibrary.missionCountOne')
      : t('campaignLibrary.missionCount', { count: missions.length });
  const coverUrl = campaign?.coverPage?.illustrationDataUrl ?? null;

  return (
    <div className="modal-overlay no-print" onClick={handleOverlayClick}>
      <div
        className="modal-panel campaign-preview-panel"
        role="dialog"
        aria-label={t('campaignLibrary.previewTitle', { name: title })}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <span className="title">{title}</span>
          {isActive && (
            <span className="campaign-active-badge campaign-preview-header-badge">
              {t('campaignLibrary.active')}
            </span>
          )}
        </div>

        {!loading && campaign && (
          <div className="campaign-preview-meta-bar">
            {campaign.author?.trim() && (
              <span className="campaign-preview-meta-author">{campaign.author.trim()}</span>
            )}
            <span>{t(theme.labelKey)}</span>
            <span>{campaign.pageSize}</span>
            <span>{missionLabel}</span>
            {missions.length > 0 && (
              <span>{t('campaignLibrary.previewTotalTime', { minutes: totalMinutes })}</span>
            )}
          </div>
        )}

        <div className="modal-body campaign-preview-body">
          {loading ? (
            <p className="campaign-library-empty">{t('app.loading')}</p>
          ) : !campaign ? (
            <p className="campaign-library-empty">{t('campaignLibrary.empty')}</p>
          ) : (
            <>
              <div
                className="campaign-preview-cover"
                style={{ borderColor: theme.colors.descriptionBorder }}
              >
                {coverUrl ? (
                  <img src={coverUrl} alt="" className="campaign-preview-cover-img" />
                ) : (
                  <div className="campaign-preview-cover-fallback">
                    <LogoEmblem className="campaign-preview-cover-emblem" />
                  </div>
                )}
                <div className="campaign-preview-cover-info">
                  <div className="campaign-preview-cover-title">{title}</div>
                  {campaign.coverPage?.caption && (
                    <div className="campaign-preview-cover-caption">{campaign.coverPage.caption}</div>
                  )}
                  {campaign.author?.trim() && (
                    <div className="campaign-preview-cover-author">{campaign.author.trim()}</div>
                  )}
                </div>
              </div>

              {missions.length === 0 ? (
                <p className="campaign-library-empty">{t('campaignLibrary.previewNoMissions')}</p>
              ) : (
                <ol className="campaign-preview-missions">
                  {missions.map((mission, idx) => {
                    const tileCount = mission.map?.tiles?.length ?? 0;
                    const extraCount = mission.extraMaps?.length ?? 0;
                    const desc = (mission.description ?? '').trim();
                    const snippet = desc.length > 220 ? `${desc.slice(0, 220).trimEnd()}…` : desc;
                    const missionName = mission.name?.trim() || t('missionList.untitled');

                    return (
                      <li key={mission.id} className="campaign-preview-mission">
                        <button
                          type="button"
                          className="gen-thumb-btn campaign-preview-thumb-btn"
                          disabled={tileCount === 0}
                          aria-label={t('library.enlarge')}
                          onClick={() => setZoomMission(mission)}
                        >
                          <MapThumbnail
                            map={mission.map}
                            size={THUMB_SIZE}
                            label={t('generator.preview.thumbLabel', { title: missionName })}
                            placeholder={t('generator.preview.noMap')}
                          />
                        </button>

                        <div className="campaign-preview-mission-main">
                          <div className="campaign-preview-mission-head">
                            <span className="campaign-preview-mission-num">{idx + 1}</span>
                            <span className="campaign-preview-mission-title">{missionName}</span>
                            <span className="gen-badge">
                              {t(`generator.difficulty.${mission.difficulty}`)}
                            </span>
                            {extraCount > 0 && (
                              <span className="gen-badge is-random">
                                {t('campaignLibrary.previewMaps', { count: extraCount + 1 })}
                              </span>
                            )}
                          </div>
                          <div className="campaign-preview-mission-meta">
                            <span>{t('library.survivors', { range: String(mission.survivors) })}</span>
                            <span>{t('generator.preview.minutes', { count: mission.duration })}</span>
                            <span>{t('campaignLibrary.previewTiles', { count: tileCount })}</span>
                            <span>
                              {t('campaignLibrary.previewObjectives', {
                                count: mission.objectives?.length ?? 0,
                              })}
                            </span>
                            <span>
                              {t('campaignLibrary.previewRules', {
                                count: mission.specialRules?.length ?? 0,
                              })}
                            </span>
                          </div>
                          {snippet && <p className="campaign-preview-mission-desc">{snippet}</p>}
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}
            </>
          )}
        </div>

        <div className="modal-footer campaign-preview-footer">
          {isActive && (
            <span className="campaign-preview-active-note">{t('campaignLibrary.alreadyActive')}</span>
          )}
          <button type="button" className="btn" disabled={busy} onClick={onClose}>
            {t('campaignLibrary.close')}
          </button>
          {!isActive && campaign && (
            <button
              type="button"
              className="btn campaign-preview-open-btn"
              disabled={busy}
              onClick={() => void handleOpen()}
            >
              {t('campaignLibrary.openCampaign')}
            </button>
          )}
        </div>

        {zoomMission && (zoomMission.map?.tiles?.length ?? 0) > 0 && (
          <div
            className="gen-lightbox"
            onClick={(e) => {
              e.stopPropagation();
              setZoomMission(null);
            }}
          >
            <div
              className="gen-lightbox-body"
              role="dialog"
              aria-label={zoomMission.name || t('missionList.untitled')}
            >
              <MapThumbnail
                map={zoomMission.map}
                size={LIGHTBOX_SIZE}
                label={t('generator.preview.thumbLabel', {
                  title: zoomMission.name || t('missionList.untitled'),
                })}
                placeholder={t('generator.preview.noMap')}
              />
              <div className="gen-lightbox-caption">
                {zoomMission.name || t('missionList.untitled')}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
