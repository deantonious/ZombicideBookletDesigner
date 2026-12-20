import { useEffect, useRef, useState } from 'react';
import { assetUrl } from '../../data/assetManifest';
import { DEFAULT_SAMPLE_ART } from '../../data/cards/builtinArt';
import { collectCardImageIds } from '../../data/cards/imageRefs';
import { emptyImageRef, type ImageRef } from '../../data/cards/types';
import {
  deleteCardImage,
  listUploadedCardImages,
  saveUploadedCardImage,
  subscribeUploadedCardImages,
  useCardImageSrc,
  type UploadedCardImageEntry,
} from '../../store/cardImageStore';
import { useCardLibraryStore } from '../../store/cardLibraryStore';
import { useDialogStore } from '../../store/dialogStore';
import { useTranslation } from '../../i18n/LocaleContext';

type ArtTab = 'uploaded' | 'samples';

export function ImageField({
  label,
  value,
  onChange,
  allowClear = true,
}: {
  label: string;
  value: ImageRef;
  onChange: (next: ImageRef) => void;
  allowClear?: boolean;
}) {
  const { t } = useTranslation();
  const fileRef = useRef<HTMLInputElement>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [tab, setTab] = useState<ArtTab>('samples');
  const [uploads, setUploads] = useState<UploadedCardImageEntry[]>([]);
  const [search, setSearch] = useState('');
  const [uploading, setUploading] = useState(false);
  const previewSrc = useCardImageSrc(value.imageId);

  useEffect(() => {
    let alive = true;
    const refresh = () => {
      listUploadedCardImages().then((list) => {
        if (!alive) return;
        setUploads(list);
      });
    };
    refresh();
    const unsub = subscribeUploadedCardImages(refresh);
    return () => {
      alive = false;
      unsub();
    };
  }, []);

  const q = search.trim().toLowerCase();
  const filteredUploads = uploads.filter((entry) => !q || entry.label.toLowerCase().includes(q));
  const filteredSamples = DEFAULT_SAMPLE_ART.filter((entry) => !q || entry.label.toLowerCase().includes(q));

  async function handleFile(file: File) {
    setUploading(true);
    try {
      const imageId = await saveUploadedCardImage(file, 2200);
      onChange({ ...emptyImageRef(imageId) });
    } catch (err) {
      console.error('Image upload failed', err);
      await useDialogStore.getState().alert({
        title: t('cards.image.uploadFailedTitle'),
        message: err instanceof Error && err.message ? err.message : t('cards.image.uploadFailed'),
      });
    } finally {
      setUploading(false);
    }
  }

  async function handleDeleteUpload(entry: UploadedCardImageEntry) {
    const libraryRefs = new Set(collectCardImageIds(useCardLibraryStore.getState().cards));
    const inUse = value.imageId === entry.imageId || libraryRefs.has(entry.imageId);
    if (inUse) {
      const ok = await useDialogStore.getState().confirm({
        title: t('cards.image.deleteTitle'),
        message: t('cards.image.deleteInUseConfirm', { name: entry.label }),
        confirmLabel: t('common.delete'),
        danger: true,
      });
      if (!ok) return;
    }
    if (value.imageId === entry.imageId) {
      onChange(emptyImageRef(''));
    }
    await deleteCardImage(entry.imageId);
  }

  function togglePicker() {
    setPickerOpen((prev) => {
      const next = !prev;
      if (next) {
        setTab(uploads.length > 0 ? 'uploaded' : 'samples');
      }
      return next;
    });
  }

  return (
    <div className="card-image-field">
      <div className="card-image-header">
        <span className="card-field-label">{label}</span>
        <div className="card-image-buttons">
          <button type="button" className="btn btn-sm" onClick={() => fileRef.current?.click()} disabled={uploading}>
            {uploading ? t('cards.image.uploading') : t('cards.image.upload')}
          </button>
          <button type="button" className="btn btn-sm" onClick={togglePicker}>
            {t('cards.image.pickBuiltin')}
          </button>
          {allowClear && value.imageId && (
            <button type="button" className="btn btn-sm" onClick={() => onChange(emptyImageRef(''))}>
              {t('cards.image.clear')}
            </button>
          )}
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          style={{ display: 'none' }}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleFile(f);
            e.target.value = '';
          }}
        />
      </div>

      {pickerOpen && (
        <div className="card-builtin-picker">
          <div className="card-builtin-tabs">
            <button
              type="button"
              className={`card-tab-btn${tab === 'uploaded' ? ' is-active' : ''}`}
              onClick={() => setTab('uploaded')}
            >
              {t('cards.image.tabUploaded')}
            </button>
            <button
              type="button"
              className={`card-tab-btn${tab === 'samples' ? ' is-active' : ''}`}
              onClick={() => setTab('samples')}
            >
              {t('cards.image.tabSamples')}
            </button>
            <input
              type="search"
              value={search}
              placeholder={t('cards.image.search')}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          {tab === 'uploaded' ? (
            filteredUploads.length > 0 ? (
              <div className="card-builtin-grid">
                {filteredUploads.map((entry) => (
                  <div key={entry.imageId} className="card-builtin-tile-wrap">
                    <button
                      type="button"
                      className={`card-builtin-tile${value.imageId === entry.imageId ? ' is-selected' : ''}`}
                      title={entry.label}
                      onClick={() => {
                        onChange({ ...emptyImageRef(entry.imageId) });
                        setPickerOpen(false);
                      }}
                    >
                      <img src={entry.src} alt={entry.label} loading="lazy" />
                      <span>{entry.label}</span>
                    </button>
                    <button
                      type="button"
                      className="card-builtin-tile-del"
                      aria-label={t('cards.image.deleteAria', { name: entry.label })}
                      title={t('common.delete')}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteUpload(entry);
                      }}
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="card-hint">{t('cards.image.noUploads')}</p>
            )
          ) : (
            <div className="card-builtin-grid">
              {filteredSamples.map((entry) => (
                <button
                  key={entry.imageId}
                  type="button"
                  className={`card-builtin-tile${value.imageId === entry.imageId ? ' is-selected' : ''}`}
                  title={entry.label}
                  onClick={() => {
                    onChange({ ...emptyImageRef(entry.imageId) });
                    setPickerOpen(false);
                  }}
                >
                  <img src={assetUrl(entry.path)} alt={entry.label} loading="lazy" />
                  <span>{entry.label}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {value.imageId && (
        <div className="card-image-transform">
          {previewSrc && <img className="card-image-thumb" src={previewSrc} alt="" />}
          <div className="card-transform-controls">
            <label>
              <span>{t('cards.image.posX')}</span>
              <input
                type="number"
                step={0.5}
                value={Number(value.x.toFixed(1))}
                onChange={(e) => onChange({ ...value, x: Number(e.target.value) || 0 })}
              />
            </label>
            <label>
              <span>{t('cards.image.posY')}</span>
              <input
                type="number"
                step={0.5}
                value={Number(value.y.toFixed(1))}
                onChange={(e) => onChange({ ...value, y: Number(e.target.value) || 0 })}
              />
            </label>
            <label className="card-scale-field">
              <span>{t('cards.image.scale')}</span>
              <div className="card-scale-row">
                <input
                  type="range"
                  min={0.2}
                  max={3}
                  step={0.05}
                  value={value.scale}
                  onChange={(e) => onChange({ ...value, scale: Number(e.target.value) })}
                />
                <input
                  type="number"
                  className="card-scale-num"
                  min={0.2}
                  max={3}
                  step={0.05}
                  value={Number(value.scale.toFixed(2))}
                  onChange={(e) => {
                    const num = Number(e.target.value);
                    if (Number.isFinite(num)) {
                      onChange({ ...value, scale: Math.max(0.2, Math.min(3, num)) });
                    }
                  }}
                />
              </div>
            </label>
            <label>
              <span>{t('cards.image.rotate')}</span>
              <input
                type="number"
                step={5}
                value={value.rotate}
                onChange={(e) => onChange({ ...value, rotate: Number(e.target.value) || 0 })}
              />
            </label>
            <div className="card-transform-actions">
              <button
                type="button"
                className={`btn btn-sm${value.flipX ? ' is-active' : ''}`}
                onClick={() => onChange({ ...value, flipX: !value.flipX })}
              >
                {t('cards.image.flipX')}
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => onChange({ ...value, x: 0, y: 0, scale: 1, rotate: 0, flipX: false })}
              >
                {t('common.reset')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
