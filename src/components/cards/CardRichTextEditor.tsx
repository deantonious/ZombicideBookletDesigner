import { useRef } from 'react';
import { useTranslation } from '../../i18n/LocaleContext';
import { SymbolPicker } from '../mission/SymbolPicker';

export function CardRichTextEditor({
  value,
  placeholder,
  rows = 4,
  onChange,
}: {
  value: string;
  placeholder?: string;
  rows?: number;
  onChange: (next: string) => void;
}) {
  const { t } = useTranslation();
  const ref = useRef<HTMLTextAreaElement>(null);

  function wrapSelection(marker: string) {
    const el = ref.current;
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    const selected = value.slice(start, end);
    const next = value.slice(0, start) + marker + selected + marker + value.slice(end);
    onChange(next);
    requestAnimationFrame(() => {
      const target = ref.current;
      if (!target) return;
      target.focus();
      if (selected.length > 0) {
        target.setSelectionRange(start, end + marker.length * 2);
      } else {
        target.setSelectionRange(start + marker.length, start + marker.length);
      }
    });
  }

  function toggleBullet() {
    const el = ref.current;
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    const lineStart = value.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
    const lineEndIdx = value.indexOf('\n', end);
    const lineEnd = lineEndIdx === -1 ? value.length : lineEndIdx;
    const block = value.slice(lineStart, lineEnd);
    const lines = block.split('\n');
    const allBulleted = lines.every((ln) => /^\s*[-*]\s+/.test(ln));
    const transformed = lines
      .map((ln) => (allBulleted ? ln.replace(/^\s*[-*]\s+/, '') : `- ${ln}`))
      .join('\n');
    const next = value.slice(0, lineStart) + transformed + value.slice(lineEnd);
    onChange(next);
    requestAnimationFrame(() => {
      const target = ref.current;
      if (!target) return;
      target.focus();
      target.setSelectionRange(lineStart, lineStart + transformed.length);
    });
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (!e.ctrlKey && !e.metaKey) return;
    const k = e.key.toLowerCase();
    if (k === 'b') {
      e.preventDefault();
      wrapSelection('**');
    } else if (k === 'i') {
      e.preventDefault();
      wrapSelection('*');
    } else if (k === 'u') {
      e.preventDefault();
      wrapSelection('__');
    }
  }

  return (
    <div className="card-richtext-field">
      <div className="card-richtext-toolbar" role="toolbar" aria-label={t('cards.richText.toolbar')}>
        <button
          type="button"
          className="card-richtext-btn"
          title={t('cards.richText.bold')}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => wrapSelection('**')}
        >
          <strong>B</strong>
        </button>
        <button
          type="button"
          className="card-richtext-btn"
          title={t('cards.richText.italic')}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => wrapSelection('*')}
        >
          <em>I</em>
        </button>
        <button
          type="button"
          className="card-richtext-btn"
          title={t('cards.richText.underline')}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => wrapSelection('__')}
        >
          <u>U</u>
        </button>
        <button
          type="button"
          className="card-richtext-btn"
          title={t('cards.richText.bullet')}
          onMouseDown={(e) => e.preventDefault()}
          onClick={toggleBullet}
        >
          •
        </button>
      </div>
      <textarea
        ref={ref}
        rows={rows}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={handleKeyDown}
      />
      <SymbolPicker targetRef={ref} value={value} onChange={onChange} />
    </div>
  );
}
