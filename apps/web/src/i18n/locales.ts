import { type UiLocale, uiLocales } from '@interview360/contracts';

export const locales = uiLocales;
export type Locale = UiLocale;
export const localeNames: Record<Locale, string> = { en: 'English', hi: 'हिन्दी', mr: 'मराठी' };
