import { useEffect, useMemo, useState } from 'react';
import {
  buildAndDownloadCardPdf,
  DEFAULT_PRINT_SETTINGS,
  estimatePrintSummary,
  type CardPrintSettings,
} from '../../cards/print/buildCardPdf';
import type { BackLayoutMode, CutMarkMode, PaperPresetId, SheetOrientation } from '../../cards/print/sheetLayout';
import type { StudioCard } from '../../data/cards/types';
import { useDialogStore } from '../../store/dialogStore';
import { useTranslation } from '../../i18n/LocaleContext';

const SETTINGS_KEY = 'zc-card-print-settings';

const VALID_PAPER_PRESETS = new Set<PaperPresetId>(['a4', 'letter', 'a3', 'legal', 'custom']);
const VALID_ORIENTATIONS = new Set<SheetOrientation>(['auto', 'portrait', 'landscape']);
const VALID_CUT_MARKS = new Set<CutMarkMode>(['none', 'corners', 'full']);
const VALID_BACK_LAYOUTS = new Set<BackLayoutMode>(['none', 'duplex-long', 'duplex-short', 'fold']);

function clampFinite(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, val));
}

function sanitizePrintSettings(raw: unknown): CardPrintSettings {
  if (!raw || typeof raw !== 'object') return DEFAULT_PRINT_SETTINGS;
  const r = raw as Record<string, unknown>;
  return {
    paperPreset: VALID_PAPER_PRESETS.has(r.paperPreset as PaperPresetId)
      ? (r.paperPreset as PaperPresetId)
      : DEFAULT_PRINT_SETTINGS.paperPreset,
    customWidthMm: clampFinite(r.customWidthMm, 50, 1000, DEFAULT_PRINT_SETTINGS.customWidthMm),
    customHeightMm: clampFinite(r.customHeightMm, 50, 1000, DEFAULT_PRINT_SETTINGS.customHeightMm),
    orientation: VALID_ORIENTATIONS.has(r.orientation as SheetOrientation)
      ? (r.orientation as SheetOrientation)
      : DEFAULT_PRINT_SETTINGS.orientation,
    marginMm: clampFinite(r.marginMm, 0, 30, DEFAULT_PRINT_SETTINGS.marginMm),
    bleedMm: clampFinite(r.bleedMm, 0, 3, DEFAULT_PRINT_SETTINGS.bleedMm),
    gapMm: clampFinite(r.gapMm, 0, 10, DEFAULT_PRINT_SETTINGS.gapMm),
    cutMarks: VALID_CUT_MARKS.has(r.cutMarks as CutMarkMode)
      ? (r.cutMarks as CutMarkMode)
      : DEFAULT_PRINT_SETTINGS.cutMarks,
    markLengthMm: clampFinite(r.markLengthMm, 1, 12, DEFAULT_PRINT_SETTINGS.markLengthMm),
    dpi: r.dpi === 600 ? 600 : r.dpi === 300 ? 300 : DEFAULT_PRINT_SETTINGS.dpi,
    backLayout: VALID_BACK_LAYOUTS.has(r.backLayout as BackLayoutMode)
      ? (r.backLayout as BackLayoutMode)
      : DEFAULT_PRINT_SETTINGS.backLayout,
    backOffsetXMm: clampFinite(r.backOffsetXMm, -15, 15, DEFAULT_PRINT_SETTINGS.backOffsetXMm),
    backOffsetYMm: clampFinite(r.backOffsetYMm, -15, 15, DEFAULT_PRINT_SETTINGS.backOffsetYMm),
    includeCalibrationPage:
      typeof r.includeCalibrationPage === 'boolean'
        ? r.includeCalibrationPage
        : DEFAULT_PRINT_SETTINGS.includeCalibrationPage,
  };
}

function loadSavedSettings(): CardPrintSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_PRINT_SETTINGS;
    return sanitizePrintSettings(JSON.parse(raw));
  } catch {
    return DEFAULT_PRINT_SETTINGS;
  }
}

export function CardPrintDialog({
  cards,
  onClose,
}: {
  cards: StudioCard[];
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [settings, setSettings] = useState<CardPrintSettings>(loadSavedSettings);
  const [singleQty, setSingleQty] = useState(cards.length === 1 ? cards[0].printQty : 1);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number; label: string } | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // Ignore storage quota errors
    }
  }, [settings]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape' && !busy) {
        if (useDialogStore.getState().pending) return;
        onClose();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  const effectiveCards = useMemo(
    () => (cards.length === 1 ? [{ ...cards[0], printQty: Math.max(1, singleQty) }] : cards),
    [cards, singleQty],
  );

  const summary = useMemo(
    () => estimatePrintSummary(effectiveCards, settings),
    [effectiveCards, settings],
  );

  function update<K extends keyof CardPrintSettings>(key: K, value: CardPrintSettings[K]) {
    setSettings((prev) => ({ ...prev, [key]: value }));
  }

  async function handleGenerate() {
    setBusy(true);
    setProgress({ done: 0, total: 1, label: '' });
    try {
      await buildAndDownloadCardPdf(effectiveCards, settings, (done, total, label) => {
        setProgress({ done, total, label });
      });
      onClose();
    } catch (err) {
      await useDialogStore.getState().alert({
        title: t('cards.print.failedTitle'),
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }

  const isDuplex = settings.backLayout === 'duplex-long' || settings.backLayout === 'duplex-short';

  return (
    <div className="modal-overlay no-print" onClick={() => !busy && onClose()}>
      <div
        className="modal-panel card-print-panel"
        role="dialog"
        aria-label={t('cards.print.title')}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <span className="title">{t('cards.print.title')}</span>
        </div>

        <div className="modal-body">
          {cards.length === 1 && (
            <div className="card-form-row">
              <div className="input-group card-field">
                <label>{t('cards.print.quantity')}</label>
                <input
                  type="number"
                  min={1}
                  max={99}
                  value={singleQty}
                  onChange={(e) => setSingleQty(Math.max(1, Math.min(99, Number(e.target.value) || 1)))}
                />
              </div>
              <div className="card-print-single-name">{cards[0].name}</div>
            </div>
          )}

          <div className="card-print-grid">
            <label className="input-group card-field">
              <span>{t('cards.print.paper')}</span>
              <select
                value={settings.paperPreset}
                onChange={(e) => update('paperPreset', e.target.value as PaperPresetId)}
              >
                <option value="a4">A4 (210 × 297 mm)</option>
                <option value="letter">Letter (215.9 × 279.4 mm)</option>
                <option value="a3">A3 (297 × 420 mm)</option>
                <option value="legal">Legal (215.9 × 355.6 mm)</option>
                <option value="custom">{t('cards.print.paperCustom')}</option>
              </select>
            </label>

            <label className="input-group card-field">
              <span>{t('cards.print.orientation')}</span>
              <select
                value={settings.orientation}
                onChange={(e) => update('orientation', e.target.value as SheetOrientation)}
              >
                <option value="auto">{t('cards.print.orientAuto')}</option>
                <option value="portrait">{t('cards.print.orientPortrait')}</option>
                <option value="landscape">{t('cards.print.orientLandscape')}</option>
              </select>
            </label>

            {settings.paperPreset === 'custom' && (
              <>
                <label className="input-group card-field">
                  <span>{t('cards.print.customWidth')}</span>
                  <input
                    type="number"
                    min={50}
                    max={1000}
                    value={settings.customWidthMm}
                    onChange={(e) => update('customWidthMm', Number(e.target.value) || 210)}
                  />
                </label>
                <label className="input-group card-field">
                  <span>{t('cards.print.customHeight')}</span>
                  <input
                    type="number"
                    min={50}
                    max={1000}
                    value={settings.customHeightMm}
                    onChange={(e) => update('customHeightMm', Number(e.target.value) || 297)}
                  />
                </label>
              </>
            )}

            <label className="input-group card-field">
              <span>{t('cards.print.margin')}</span>
              <input
                type="number"
                min={0}
                max={30}
                step={0.5}
                value={settings.marginMm}
                onChange={(e) => update('marginMm', Math.max(0, Number(e.target.value) || 0))}
              />
            </label>

            <label className="input-group card-field">
              <span>{t('cards.print.bleed')}</span>
              <input
                type="number"
                min={0}
                max={3}
                step={0.5}
                value={settings.bleedMm}
                onChange={(e) => update('bleedMm', Math.max(0, Math.min(3, Number(e.target.value) || 0)))}
              />
            </label>

            <label className="input-group card-field">
              <span>{t('cards.print.gap')}</span>
              <input
                type="number"
                min={0}
                max={10}
                step={0.5}
                value={settings.gapMm}
                onChange={(e) => update('gapMm', Math.max(0, Math.min(10, Number(e.target.value) || 0)))}
              />
            </label>

            <label className="input-group card-field">
              <span>{t('cards.print.cutMarks')}</span>
              <select
                value={settings.cutMarks}
                onChange={(e) => update('cutMarks', e.target.value as CutMarkMode)}
              >
                <option value="none">{t('cards.print.cutNone')}</option>
                <option value="corners">{t('cards.print.cutCorners')}</option>
                <option value="full">{t('cards.print.cutFull')}</option>
              </select>
            </label>

            {settings.cutMarks === 'corners' && (
              <label className="input-group card-field">
                <span>{t('cards.print.markLength')}</span>
                <input
                  type="number"
                  min={1}
                  max={12}
                  step={0.5}
                  value={settings.markLengthMm}
                  onChange={(e) => update('markLengthMm', Math.max(1, Number(e.target.value) || 4))}
                />
              </label>
            )}

            <label className="input-group card-field">
              <span>{t('cards.print.dpi')}</span>
              <select
                value={settings.dpi}
                onChange={(e) => update('dpi', Number(e.target.value) as 300 | 600)}
              >
                <option value={300}>300 DPI</option>
                <option value={600}>600 DPI</option>
              </select>
            </label>

            <label className="input-group card-field">
              <span>{t('cards.print.backs')}</span>
              <select
                value={settings.backLayout}
                onChange={(e) => update('backLayout', e.target.value as BackLayoutMode)}
              >
                <option value="none">{t('cards.print.backsNone')}</option>
                <option value="duplex-long">{t('cards.print.backsDuplexLong')}</option>
                <option value="duplex-short">{t('cards.print.backsDuplexShort')}</option>
                <option value="fold">{t('cards.print.backsFold')}</option>
              </select>
            </label>

            {isDuplex && (
              <>
                <label className="input-group card-field">
                  <span>{t('cards.print.backOffsetX')}</span>
                  <input
                    type="number"
                    step={0.25}
                    min={-15}
                    max={15}
                    value={settings.backOffsetXMm}
                    onChange={(e) => update('backOffsetXMm', Number(e.target.value) || 0)}
                  />
                </label>
                <label className="input-group card-field">
                  <span>{t('cards.print.backOffsetY')}</span>
                  <input
                    type="number"
                    step={0.25}
                    min={-15}
                    max={15}
                    value={settings.backOffsetYMm}
                    onChange={(e) => update('backOffsetYMm', Number(e.target.value) || 0)}
                  />
                </label>
              </>
            )}
          </div>

          <label className="toggle-switch card-cal-toggle">
            <input
              type="checkbox"
              checked={settings.includeCalibrationPage}
              onChange={(e) => update('includeCalibrationPage', e.target.checked)}
            />
            <span className="toggle-switch-track" />
            {t('cards.print.calibrationPage')}
          </label>

          <div className="gen-summary card-print-summary">
            <strong>
              {t('cards.print.summary', {
                cards: summary.totalCards,
                sheets: summary.totalSheets,
              })}
            </strong>
            <div className="card-print-groups">
              {summary.groups.map((g) => (
                <span key={g.key}>
                  {t('cards.print.groupSummary', {
                    size: g.key,
                    count: g.cardCount,
                    perPage: g.perPage,
                    orientation: t(
                      g.orientationUsed === 'landscape'
                        ? 'cards.print.orientLandscape'
                        : 'cards.print.orientPortrait',
                    ),
                  })}
                </span>
              ))}
            </div>
          </div>

          {progress && (
            <div className="card-progress">
              <div className="card-progress-bar">
                <div
                  className="card-progress-fill"
                  style={{
                    width: `${progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0}%`,
                  }}
                />
              </div>
              <span>
                {t('cards.print.progress', { done: progress.done, total: progress.total })} — {progress.label}
              </span>
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button type="button" className="btn" onClick={onClose} disabled={busy}>
            {t('common.cancel')}
          </button>
          <button
            type="button"
            className="btn card-print-cta"
            onClick={handleGenerate}
            disabled={busy || summary.totalCards === 0 || summary.groups.some((g) => g.perPage === 0)}
          >
            {busy ? t('cards.print.generating') : t('cards.print.download')}
          </button>
        </div>
      </div>
    </div>
  );
}
