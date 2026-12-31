import { commonFr } from './domains/common';
import { genetonFr } from './domains/geneton';
import { settingsFr } from './domains/settings';
import { viewsFr } from './domains/views';

export const fr = {
  ...commonFr,
  ...settingsFr,
  ...genetonFr,
  ...viewsFr,
} as const;

export type TranslationKey = keyof typeof fr;
export type TranslationDictionary = Record<TranslationKey, string>;
