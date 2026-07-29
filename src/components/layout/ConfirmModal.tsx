import { useEffect } from 'react';
import { useDialogStore } from '../../store/dialogStore';
import { useTranslation } from '../../i18n/LocaleContext';

// Renders the single pending confirm/alert from dialogStore, or nothing -
// mounted unconditionally in AppShell (sibling of .app-shell, see that
// file and dialogStore.ts's own doc comment for why) so it needs no
// open-state boolean of its own; "is a dialog pending" already lives in
// the store.
export function ConfirmModal() {
  const { t } = useTranslation();
  const pending = useDialogStore((s) => s.pending);
  const respondConfirm = useDialogStore((s) => s.respondConfirm);
  const respondAlert = useDialogStore((s) => s.respondAlert);

  // Escape resolves as cancel, same as clicking the overlay - matches every
  // other modal's overlay-click-to-close behavior, extended to the keyboard.
  useEffect(() => {
    if (!pending) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key !== 'Escape') return;
      if (pending!.kind === 'confirm') respondConfirm(false);
      else respondAlert();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [pending, respondConfirm, respondAlert]);

  if (!pending) return null;

  const { options } = pending;
  const handleOverlayClick = () => {
    if (pending.kind === 'confirm') respondConfirm(false);
    else respondAlert();
  };

  return (
    <div className="modal-overlay no-print" onClick={handleOverlayClick}>
      <div className="modal-panel confirm-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <span className="title">{options.title}</span>
        </div>
        <div className="modal-body">
          <p>{options.message}</p>
        </div>
        <div className="modal-footer">
          {pending.kind === 'confirm' ? (
            <>
              <button type="button" className="btn" onClick={() => respondConfirm(false)}>
                {t('common.cancel')}
              </button>
              <button
                type="button"
                className={pending.options.danger ? 'btn btn-danger' : 'btn'}
                onClick={() => respondConfirm(true)}
              >
                {pending.options.confirmLabel}
              </button>
            </>
          ) : (
            <button type="button" className="btn" onClick={() => respondAlert()}>
              {t('common.ok')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
