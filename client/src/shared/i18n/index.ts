import { useCallback, useEffect, useState } from 'react';
import { EN_MESSAGES, type I18nKey } from './en.js';
import { MS_MESSAGES } from './ms.js';

export type AppLocale = 'en' | 'ms';

const LOCALE_STORAGE_KEY = 'ppdk_locale';
const LOCALE_EVENT = 'ppdk:locale-changed';

export function getStoredLocale(): AppLocale {
  try {
    const raw = globalThis.localStorage?.getItem(LOCALE_STORAGE_KEY);
    return raw === 'ms' ? 'ms' : 'en';
  } catch {
    return 'en';
  }
}

export function setStoredLocale(locale: AppLocale): void {
  try {
    globalThis.localStorage?.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    // Ignore storage errors
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent<AppLocale>(LOCALE_EVENT, { detail: locale }));
  }
}

export function translate(
  key: I18nKey,
  locale: AppLocale = getStoredLocale(),
  fallback?: string,
): string {
  const dict = locale === 'ms' ? MS_MESSAGES : EN_MESSAGES;
  return dict[key] ?? EN_MESSAGES[key] ?? fallback ?? key;
}

export function useI18n() {
  const [locale, setLocaleState] = useState<AppLocale>(() => getStoredLocale());

  useEffect(() => {
    const onChange = (e: Event) => {
      const custom = e as CustomEvent<AppLocale>;
      setLocaleState(custom.detail === 'ms' ? 'ms' : 'en');
    };
    window.addEventListener(LOCALE_EVENT, onChange);
    return () => window.removeEventListener(LOCALE_EVENT, onChange);
  }, []);

  const setLocale = useCallback((next: AppLocale) => {
    setStoredLocale(next);
    setLocaleState(next);
  }, []);

  const t = useCallback(
    (key: I18nKey, fallback?: string) => translate(key, locale, fallback),
    [locale],
  );

  return { locale, setLocale, t };
}

export { EN_MESSAGES, MS_MESSAGES, type I18nKey };
