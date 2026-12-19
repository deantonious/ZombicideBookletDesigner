import { useRef } from 'react';
import { useCampaignStore } from '../../store/campaignStore';
import { useTranslation } from '../../i18n/LocaleContext';
import { readFileAsDataUrl } from '../../utils/readFileAsDataUrl';
import type { InfoBox, InfoBoxIcon } from '../../data/types';
import { InfoBoxIconSvg } from '../booklet/InfoBoxView';
import { SymbolPicker } from './SymbolPicker';
import { RepeatableListEditor } from './RepeatableListEditor';

const COLOR_SWATCHES = ['#ffcb05', '#d7182a', '#ffffff', '#3a9d3a', '#2b6cb0', '#f08a00'] as const;

const ICON_OPTIONS: Array<{ value: InfoBoxIcon; labelKey: string }> = [
  { value: 'none', labelKey: 'infoBoxes.iconNone' },
  { value: 'alert', labelKey: 'infoBoxes.iconAlert' },
  { value: 'info', labelKey: 'infoBoxes.iconInfo' },
  { value: 'question', labelKey: 'infoBoxes.iconQuestion' },
  { value: 'skull', labelKey: 'infoBoxes.iconSkull' },
  { value: 'objective', labelKey: 'infoBoxes.iconObjective' },
];

function InfoBoxItemEditor({
  box,
  index,
  onUpdate,
}: {
  box: InfoBox;
  index: number;
  onUpdate: (patch: Partial<Omit<InfoBox, 'id'>>) => void;
}) {
  const { t } = useTranslation();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  function wrapSelection(marker: string) {
    const el = textareaRef.current;
    const value = box.content;
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    const selected = value.slice(start, end);
    const next = value.slice(0, start) + marker + selected + marker + value.slice(end);
    onUpdate({ content: next });
    requestAnimationFrame(() => {
      const target = textareaRef.current;
      if (!target) return;
      target.focus();
      if (selected.length > 0) {
        target.setSelectionRange(start, end + marker.length * 2);
      } else {
        target.setSelectionRange(start + marker.length, start + marker.length);
      }
    });
  }

  function prefixBulletLines() {
    const el = textareaRef.current;
    const value = box.content;
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    const lineStart = value.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
    const nextNewline = value.indexOf('\n', end);
    const lineEnd = nextNewline === -1 ? value.length : nextNewline;
    const block = value.slice(lineStart, lineEnd);
    const updated = block
      .split('\n')
      .map((line) => (line.startsWith('- ') ? line : `- ${line}`))
      .join('\n');
    const next = value.slice(0, lineStart) + updated + value.slice(lineEnd);
    onUpdate({ content: next });
    requestAnimationFrame(() => {
      const target = textareaRef.current;
      if (!target) return;
      target.focus();
      target.setSelectionRange(lineStart, lineStart + updated.length);
    });
  }

  async function handleImageFile(file: File) {
    const dataUrl = await readFileAsDataUrl(file);
    onUpdate({
      image: box.image
        ? { ...box.image, dataUrl }
        : { dataUrl, placement: 'left', widthPct: 35 },
    });
  }

  return (
    <div className="info-box-editor">
      <div className="info-box-editor-row">
        <input
          type="text"
          className="input-inline-title info-box-editor-title"
          value={box.title}
          placeholder={`${t('infoBoxes.titlePlaceholder')} (${t('infoBoxes.defaultLabel', { n: index + 1 })})`}
          onChange={(e) => onUpdate({ title: e.target.value })}
        />
        <label className="toggle-switch page-size-toggle info-box-editor-width" aria-label={t('infoBoxes.widthLabel')}>
          <span className={box.width === 1 ? 'toggle-option active' : 'toggle-option'}>{t('infoBoxes.width1')}</span>
          <input
            type="checkbox"
            checked={box.width === 2}
            onChange={(e) => onUpdate({ width: e.target.checked ? 2 : 1 })}
          />
          <span className="toggle-switch-track" />
          <span className={box.width === 2 ? 'toggle-option active' : 'toggle-option'}>{t('infoBoxes.width2')}</span>
        </label>
      </div>

      <div className="info-box-editor-row info-box-editor-style">
        <div className="info-box-editor-group">
          <span className="info-box-editor-label">{t('infoBoxes.color')}</span>
          <div className="info-box-swatches">
            {COLOR_SWATCHES.map((hex) => (
              <button
                key={hex}
                type="button"
                className={box.color.toLowerCase() === hex ? 'info-box-swatch active' : 'info-box-swatch'}
                style={{ backgroundColor: hex }}
                title={hex}
                aria-label={`${t('infoBoxes.color')} ${hex}`}
                onClick={() => onUpdate({ color: hex })}
              />
            ))}
            <input
              type="color"
              className="info-box-color-input"
              value={/^#[0-9a-f]{6}$/i.test(box.color) ? box.color : '#ffcb05'}
              title={t('infoBoxes.customColor')}
              aria-label={t('infoBoxes.customColor')}
              onChange={(e) => onUpdate({ color: e.target.value })}
            />
          </div>
        </div>

        <div className="info-box-editor-group">
          <span className="info-box-editor-label">{t('infoBoxes.icon')}</span>
          <div className="info-box-icon-picker">
            {ICON_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                className={box.icon === opt.value ? 'info-box-icon-btn active' : 'info-box-icon-btn'}
                title={t(opt.labelKey)}
                aria-label={t(opt.labelKey)}
                aria-pressed={box.icon === opt.value}
                onClick={() => onUpdate({ icon: opt.value })}
              >
                {opt.value === 'none' ? (
                  <span className="info-box-icon-none">∅</span>
                ) : (
                  <InfoBoxIconSvg icon={opt.value} color={box.color} />
                )}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="info-box-editor-content">
        <div className="info-box-format-bar" role="toolbar" aria-label={t('infoBoxes.title')}>
          <button
            type="button"
            title={t('infoBoxes.formatBold')}
            aria-label={t('infoBoxes.formatBold')}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => wrapSelection('**')}
          >
            <strong>B</strong>
          </button>
          <button
            type="button"
            title={t('infoBoxes.formatItalic')}
            aria-label={t('infoBoxes.formatItalic')}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => wrapSelection('*')}
          >
            <em>I</em>
          </button>
          <button
            type="button"
            title={t('infoBoxes.formatList')}
            aria-label={t('infoBoxes.formatList')}
            onMouseDown={(e) => e.preventDefault()}
            onClick={prefixBulletLines}
          >
            •
          </button>
        </div>
        <textarea
          ref={textareaRef}
          className="repeatable-textarea"
          value={box.content}
          placeholder={t('infoBoxes.contentPlaceholder')}
          onChange={(e) => onUpdate({ content: e.target.value })}
        />
        <SymbolPicker targetRef={textareaRef} value={box.content} onChange={(content) => onUpdate({ content })} />
      </div>

      <div className="info-box-editor-row info-box-editor-image">
        <span className="info-box-editor-label">{t('infoBoxes.image')}</span>
        <button type="button" className="btn btn-compact" onClick={() => fileInputRef.current?.click()}>
          {box.image ? t('infoBoxes.replaceImage') : t('infoBoxes.uploadImage')}
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          style={{ display: 'none' }}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) handleImageFile(file);
            e.target.value = '';
          }}
        />
        {box.image && (
          <>
            <button type="button" className="btn btn-compact" onClick={() => onUpdate({ image: undefined })}>
              {t('infoBoxes.removeImage')}
            </button>
            <label className="info-box-image-field">
              <span>{t('infoBoxes.placement')}</span>
              <select
                value={box.image.placement}
                onChange={(e) =>
                  onUpdate({
                    image: { ...box.image!, placement: e.target.value as 'left' | 'right' | 'below' },
                  })
                }
              >
                <option value="left">{t('infoBoxes.placementLeft')}</option>
                <option value="right">{t('infoBoxes.placementRight')}</option>
                <option value="below">{t('infoBoxes.placementBelow')}</option>
              </select>
            </label>
            <label className="info-box-image-field">
              <span>{t('infoBoxes.imageWidth')}</span>
              <input
                type="range"
                min={15}
                max={70}
                value={box.image.widthPct}
                onChange={(e) => onUpdate({ image: { ...box.image!, widthPct: Number(e.target.value) } })}
              />
              <span className="info-box-width-val">{box.image.widthPct}%</span>
            </label>
          </>
        )}
      </div>
    </div>
  );
}

/** Collapsible editor for Mission.infoBoxes (closed by default). */
export function InfoBoxesEditor({ missionId }: { missionId: string }) {
  const { t } = useTranslation();
  const mission = useCampaignStore((s) => s.campaign.missions.find((m) => m.id === missionId));
  const addInfoBox = useCampaignStore((s) => s.addInfoBox);
  const updateInfoBox = useCampaignStore((s) => s.updateInfoBox);
  const removeInfoBox = useCampaignStore((s) => s.removeInfoBox);
  const reorderInfoBox = useCampaignStore((s) => s.reorderInfoBox);

  if (!mission) return null;
  const items = mission.infoBoxes ?? [];

  return (
    <RepeatableListEditor
      title={t('infoBoxes.title')}
      collapseId="infoBoxes"
      defaultCollapsed
      addLabel={t('infoBoxes.addLabel')}
      items={items}
      getId={(b) => b.id}
      onAdd={() => addInfoBox(missionId)}
      onRemove={(id) => removeInfoBox(missionId, id)}
      onReorder={(from, to) => reorderInfoBox(missionId, from, to)}
      emptyHint={t('infoBoxes.emptyHint')}
      renderItem={(box, index) => (
        <InfoBoxItemEditor
          box={box}
          index={index}
          onUpdate={(patch) => updateInfoBox(missionId, box.id, patch)}
        />
      )}
    />
  );
}
