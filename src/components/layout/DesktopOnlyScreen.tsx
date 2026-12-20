import { Logo } from './Logo';
import { useTranslation } from '../../i18n/LocaleContext';

export function DesktopOnlyScreen({ onContinue }: { onContinue: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="desktop-only-screen">
      <h1 className="visually-hidden-title">{t('sidebar.title')}</h1>
      <Logo title={t('sidebar.title')} />
      <div className="desktop-only-body">
        <h2>{t('desktopOnly.heading')}</h2>
        <p>{t('desktopOnly.message')}</p>
        <button type="button" className="desktop-only-continue" onClick={onContinue}>
          {t('desktopOnly.continue')}
        </button>
      </div>
    </div>
  );
}
