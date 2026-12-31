import { commonEn } from './domains/common';
import { genetonEn } from './domains/geneton';
import { settingsEn } from './domains/settings';
import { viewsEn } from './domains/views';
import type { TranslationDictionary } from './fr';

export const en: TranslationDictionary = {
  ...commonEn,
  ...settingsEn,
  ...genetonEn,
  ...viewsEn,
};
