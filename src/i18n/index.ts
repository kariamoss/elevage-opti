import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { SPECIES_REGISTRY } from '../data';
import { MountNode, SpeciesId } from '../types/breeding';
import { en } from './en';
import { formatDecimal, formatNumber } from './format';
import { fr, type TranslationDictionary, type TranslationKey } from './fr';
import { formatMountStats, formatMountStatsList } from './stats';
import type { Locale } from './types';

export type { Locale, TranslationDictionary, TranslationKey };
export { fr, en, formatMountStats, formatMountStatsList, formatNumber, formatDecimal };

export type TranslationParams = Record<string, string | number>;

export const LOCALE_STORAGE_KEY = 'elevage_opti_locale';

const DICTIONARIES: Record<Locale, TranslationDictionary> = { fr, en };

/**
 * Detects the default locale from browser preferences.
 * Returns 'fr' if any preferred language starts with 'fr', otherwise 'en'.
 */
export function detectDefaultLocale(preferredLanguages?: readonly string[]): Locale {
  let langs: readonly string[] = [];

  if (preferredLanguages !== undefined) {
    langs = preferredLanguages;
  } else if (typeof navigator !== 'undefined') {
    if (Array.isArray(navigator.languages)) {
      langs = navigator.languages;
    } else if (navigator.language) {
      langs = [navigator.language];
    }
  }

  return langs.some(
    (lang) => typeof lang === 'string' && lang.trim().toLowerCase().startsWith('fr')
  )
    ? 'fr'
    : 'en';
}

function readStoredLocale(): Locale | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    if (raw === 'fr' || raw === 'en') return raw;
  } catch {
    // ignore storage errors
  }
  return null;
}

function writeStoredLocale(locale: Locale): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
    }
  } catch {
    // ignore storage errors
  }
}

function syncDocumentMeta(locale: Locale): void {
  if (typeof document === 'undefined') return;
  if (document.documentElement) {
    document.documentElement.lang = locale;
  }
  const title =
    locale === 'en'
      ? 'Élevage.opti — Dofus Breeding Optimizer'
      : "Élevage.opti — Optimiseur d'élevage Dofus";
  // Do not overwrite active blinking timer alert titles like [DONE] / [FIN]
  if (!/^\[(FIN|DONE)\]/.test(document.title)) {
    document.title = title;
  }
}

function interpolate(template: string, params?: TranslationParams): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    Object.prototype.hasOwnProperty.call(params, key) ? String(params[key]) : match
  );
}

/** Pure helper usable outside React components (engines, stores, utilities). */
export function tForLocale(
  locale: Locale,
  key: TranslationKey,
  params?: TranslationParams
): string {
  return interpolate(DICTIONARIES[locale][key], params);
}

/** Pure helper usable outside React components. */
export function getMountName(
  node: Pick<MountNode, 'name' | 'nameEn'>,
  locale: Locale
): string {
  return locale === 'en' ? node.nameEn : node.name;
}

/** Pure helper usable outside React components. */
export function getSpeciesName(
  species: SpeciesId,
  locale: Locale,
  plural = false
): string {
  const meta = SPECIES_REGISTRY[species];
  if (locale === 'en') {
    return plural ? meta.labelPluralEn : meta.nameEn;
  }
  return plural ? meta.labelPlural : meta.label;
}

/** Pure helper usable outside React components. */
export function getResourceName(species: SpeciesId, locale: Locale): string {
  const meta = SPECIES_REGISTRY[species];
  return locale === 'en' ? meta.resourceNameEn : meta.extractionResource;
}

export function translate(
  key: TranslationKey,
  locale: Locale,
  params?: TranslationParams
): string {
  return tForLocale(locale, key, params);
}

export interface I18nContextValue {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: (key: TranslationKey, params?: TranslationParams) => string;
  getMountName: (node: Pick<MountNode, 'name' | 'nameEn'>) => string;
  getSpeciesName: (species: SpeciesId, plural?: boolean) => string;
  getResourceName: (species: SpeciesId) => string;
  formatStats: (stats: string) => string;
}

const DEFAULT_FALLBACK_LOCALE: Locale = 'fr';

const defaultContextValue: I18nContextValue = {
  locale: DEFAULT_FALLBACK_LOCALE,
  setLocale: () => {},
  t: (key, params) => tForLocale(DEFAULT_FALLBACK_LOCALE, key, params),
  getMountName: (node) => getMountName(node, DEFAULT_FALLBACK_LOCALE),
  getSpeciesName: (species, plural = false) =>
    getSpeciesName(species, DEFAULT_FALLBACK_LOCALE, plural),
  getResourceName: (species) => getResourceName(species, DEFAULT_FALLBACK_LOCALE),
  formatStats: (stats) => formatMountStats(stats, DEFAULT_FALLBACK_LOCALE),
};

const I18nContext = createContext<I18nContextValue>(defaultContextValue);

export const I18nProvider: React.FC<{
  children: React.ReactNode;
  initialLocale?: Locale;
}> = ({ children, initialLocale }) => {
  const [locale, setLocaleState] = useState<Locale>(() => {
    const resolved = initialLocale ?? readStoredLocale() ?? detectDefaultLocale();
    syncDocumentMeta(resolved);
    return resolved;
  });

  useEffect(() => {
    syncDocumentMeta(locale);
  }, [locale]);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    writeStoredLocale(next);
    syncDocumentMeta(next);
  }, []);

  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      setLocale,
      t: (key: TranslationKey, params?: TranslationParams) =>
        tForLocale(locale, key, params),
      getMountName: (node: Pick<MountNode, 'name' | 'nameEn'>) =>
        getMountName(node, locale),
      getSpeciesName: (species: SpeciesId, plural = false) =>
        getSpeciesName(species, locale, plural),
      getResourceName: (species: SpeciesId) => getResourceName(species, locale),
      formatStats: (stats: string) => formatMountStats(stats, locale),
    }),
    [locale, setLocale]
  );

  return React.createElement(I18nContext.Provider, { value }, children);
};

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}
