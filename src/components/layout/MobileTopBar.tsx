import type { RefObject } from 'react';
import { Logo } from './Logo';
import { usePrintBooklet } from '../../pdf/usePrintBooklet';
import { useTranslation } from '../../i18n/LocaleContext';

export function MobileTopBar({
  drawerOpen,
  onToggleDrawer,
  menuButtonRef,
  sidebarId,
}: {
  drawerOpen: boolean;
  onToggleDrawer: () => void;
  menuButtonRef: RefObject<HTMLButtonElement | null>;
  sidebarId: string;
}) {
  const { t } = useTranslation();
  const { preparing: preparingPrint, print: handlePrint } = usePrintBooklet();

  return (
    <header className="mobile-top-bar no-print">
      <button
        ref={menuButtonRef}
        type="button"
        className="mobile-menu-btn"
        aria-expanded={drawerOpen}
        aria-controls={sidebarId}
        aria-label={drawerOpen ? t('mobile.closeMenu') : t('mobile.openMenu')}
        onClick={onToggleDrawer}
      >
        <span aria-hidden="true">&#9776;</span>
      </button>
      <Logo title={t('sidebar.title')} />
      <button type="button" className="btn mobile-print-btn" disabled={preparingPrint} onClick={handlePrint}>
        {preparingPrint ? t('toolbar.preparingPrint') : t('toolbar.print')}
      </button>
    </header>
  );
}
