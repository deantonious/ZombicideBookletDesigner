import { LOCALE_LABELS, SUPPORTED_LOCALES, useTranslation, type Locale } from '../../i18n/LocaleContext';

export function LanguageSelect() {
  const { locale, setLocale, t } = useTranslation();

  return (
    <select
      className="language-select"
      aria-label={t('sidebar.language')}
      value={locale}
      onChange={(e) => setLocale(e.target.value as Locale)}
    >
      {SUPPORTED_LOCALES.map((code) => (
        <option key={code} value={code}>
          {LOCALE_LABELS[code]}
        </option>
      ))}
    </select>
  );
}
