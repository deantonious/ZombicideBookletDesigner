import { useEffect, useRef } from 'react';
import { useTranslation } from '../../i18n/LocaleContext';
import { tokenImageUrl } from '../../data/assetManifest';
import { HOW_IT_WORKS_SECTIONS } from './howItWorks';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';

/** Player-facing explainer for the random campaign generator. Stacks over the wizard (rendered after it, same
 *  .modal-overlay z-index) without touching its state. Esc closes only this modal. */
export function HowItWorksModal({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    panelRef.current?.querySelector<HTMLElement>('button.gen-howto-close')?.focus();
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.stopPropagation();
        e.preventDefault();
        onCloseRef.current();
        return;
      }
      if (e.key !== 'Tab' || !panelRef.current) return;
      const items = Array.from(panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (!panelRef.current.contains(active)) {
        e.preventDefault();
        first.focus();
      } else if (e.shiftKey && active === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    }
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      opener?.focus?.();
    };
  }, []);

  return (
    <div className="modal-overlay no-print gen-howto-overlay" onClick={onClose}>
      <div
        ref={panelRef}
        className="modal-panel gen-howto-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="gen-howto-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <span className="title" id="gen-howto-title">
            {t('generator.howto.title')}
          </span>
        </div>
        <div className="modal-body gen-howto-body">
          <p className="gen-howto-lead">{t('generator.howto.lead')}</p>
          {HOW_IT_WORKS_SECTIONS.map((s, i) => {
            const base = `generator.howto.sections.${s.id}`;
            return (
              <section key={s.id} className="gen-howto-section">
                <h3>
                  <span className="gen-howto-num">{i + 1}</span>
                  {t(`${base}.title`)}
                  {s.icons && (
                    <span className="gen-howto-icons" aria-hidden="true">
                      {s.icons.map((name) => (
                        <img key={name} src={tokenImageUrl(name)} alt="" />
                      ))}
                    </span>
                  )}
                </h3>
                {s.intro && <p>{t(`${base}.intro`)}</p>}
                <ul>
                  {Array.from({ length: s.bullets }, (_, n) => (
                    <li key={n}>{t(`${base}.b${n + 1}`)}</li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
        <div className="modal-footer">
          <button type="button" className="btn gen-howto-close" onClick={onClose}>
            {t('common.done')}
          </button>
        </div>
      </div>
    </div>
  );
}
