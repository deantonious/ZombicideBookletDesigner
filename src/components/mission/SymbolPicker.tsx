import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from '../../i18n/LocaleContext';
import { TEXT_SYMBOLS, RichText, symbolText } from '../booklet/richText';

interface Props {
  targetRef: RefObject<HTMLTextAreaElement | HTMLInputElement | null>;
  value: string;
  onChange: (value: string) => void;
}

const GAP = 4;
const MARGIN = 4;

/**
 * Floating insert-symbol popover. Renders nothing until the target field is
 * focused, then shows a small toolbar fixed just below the field (flipping
 * above when there is no room). Escape hides it until the next focus/typing.
 */
export function SymbolPicker({ targetRef, value, onChange }: Props) {
  const { t } = useTranslation();
  const [active, setActive] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el: HTMLElement | null = targetRef.current;
    if (!el) return;
    const show = () => setActive(true);
    const hide = () => setActive(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') hide();
    };
    el.addEventListener('focus', show);
    el.addEventListener('input', show);
    el.addEventListener('blur', hide);
    el.addEventListener('keydown', onKey);
    if (document.activeElement === el) show();
    return () => {
      el.removeEventListener('focus', show);
      el.removeEventListener('input', show);
      el.removeEventListener('blur', hide);
      el.removeEventListener('keydown', onKey);
    };
  }, [targetRef]);

  useLayoutEffect(() => {
    if (!active) {
      setPos(null);
      return;
    }
    function place() {
      const el = targetRef.current;
      const bar = barRef.current;
      if (!el || !bar) return;
      const r = el.getBoundingClientRect();
      const w = bar.offsetWidth;
      const h = bar.offsetHeight;
      let top = r.bottom + GAP;
      if (top + h > window.innerHeight - MARGIN) top = r.top - h - GAP;
      top = Math.max(MARGIN, Math.min(top, window.innerHeight - h - MARGIN));
      let left = r.left;
      left = Math.max(MARGIN, Math.min(left, window.innerWidth - w - MARGIN));
      setPos((p) => (p && p.left === left && p.top === top ? p : { left, top }));
    }
    place();
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [active, value, targetRef]);

  function insert(token: string) {
    const el = targetRef.current;
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    const next = value.slice(0, start) + token + value.slice(end);
    onChange(next);
    const caret = start + token.length;
    requestAnimationFrame(() => {
      const target = targetRef.current;
      if (!target) return;
      target.focus();
      target.setSelectionRange(caret, caret);
    });
  }

  if (!active) return null;

  return createPortal(
    <div
      ref={barRef}
      className="symbol-popover"
      role="toolbar"
      aria-label={t('symbols.insert')}
      style={{ left: pos?.left ?? 0, top: pos?.top ?? 0, visibility: pos ? 'visible' : 'hidden' }}
      onMouseDown={(e) => e.preventDefault()}
    >
      {TEXT_SYMBOLS.map((def) => (
        <button
          key={def.token}
          type="button"
          title={t(def.label)}
          aria-label={t(def.label)}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => insert(symbolText(def))}
        >
          <RichText text={symbolText(def)} />
        </button>
      ))}
    </div>,
    document.body,
  );
}
