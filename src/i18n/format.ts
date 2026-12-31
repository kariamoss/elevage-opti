import type { Locale } from './types';

function intlLocale(locale: Locale): string {
  return locale === 'en' ? 'en-US' : 'fr-FR';
}

/** Formats a rounded integer according to locale (`197,840` in EN, `197 840` in FR). */
export function formatNumber(value: number, locale: Locale = 'fr'): string {
  if (!Number.isFinite(value)) return '0';
  return Math.round(value).toLocaleString(intlLocale(locale));
}

/** Formats a decimal number with fixed fractional digits (`40.5` in EN, `40,5` in FR). */
export function formatDecimal(
  value: number,
  digits = 1,
  locale: Locale = 'fr'
): string {
  if (!Number.isFinite(value)) return '0';
  return value.toLocaleString(intlLocale(locale), {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}
