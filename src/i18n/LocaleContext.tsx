import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import en from '../locales/en.json';
import es from '../locales/es.json';
import fr from '../locales/fr.json';

const LOCALES = { en, es, fr } as const;

export type Locale = keyof typeof LOCALES;
export const SUPPORTED_LOCALES = Object.keys(LOCALES) as Locale[];
export const LOCALE_LABELS: Record<Locale, string> = { en: 'English', es: 'Español', fr: 'Français' };

const STORAGE_KEY = 'zc-locale';

function isLocale(value: string): value is Locale {
  return value in LOCALES;
}

function detectLocale(): Locale {
  if (typeof navigator === 'undefined') return 'en';
  const browserLang = navigator.language?.slice(0, 2);
  return browserLang && isLocale(browserLang) ? browserLang : 'en';
}

function readStoredLocale(): Locale {
  try {
    if (typeof localStorage !== 'undefined') {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored && isLocale(stored)) return stored;
    }
  } catch {
    // localStorage may be unavailable (e.g. private browsing) - fall through.
  }
  return detectLocale();
}

let currentLocale: Locale = readStoredLocale();

function formatMessage(locale: Locale, key: string, params?: Record<string, string | number>): string {
  let text = resolve(LOCALES[locale], key);
  if (params) {
    for (const [name, val] of Object.entries(params)) {
      text = text.replace(new RegExp(`\\{${name}\\}`, 'g'), String(val));
    }
  }
  return text;
}

/** Non-React translation helper using the currently active locale. */
export function translate(key: string, params?: Record<string, string | number>): string {
  return formatMessage(currentLocale, key, params);
}

function resolve(messages: object, key: string): string {
  const value: unknown = key.split('.').reduce<unknown>((obj, part) => {
    if (obj && typeof obj === 'object' && part in obj) return (obj as Record<string, unknown>)[part];
    return undefined;
  }, messages);
  return typeof value === 'string' ? value : key;
}

interface LocaleContextValue {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: (key: string, params?: Record<string, string | number>) => string;
}

const LocaleContext = createContext<LocaleContextValue | null>(null);

export function LocaleProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(() => {
    const initial = readStoredLocale();
    currentLocale = initial;
    return initial;
  });

  function setLocale(next: Locale) {
    currentLocale = next;
    setLocaleState(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // ignore write failures (e.g. storage disabled)
    }
  }

  const value = useMemo<LocaleContextValue>(() => {
    function t(key: string, params?: Record<string, string | number>) {
      return formatMessage(locale, key, params);
    }
    return { locale, setLocale, t };
  }, [locale]);

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useTranslation(): LocaleContextValue {
  const ctx = useContext(LocaleContext);
  if (!ctx) throw new Error('useTranslation must be used within a LocaleProvider');
  return ctx;
}
