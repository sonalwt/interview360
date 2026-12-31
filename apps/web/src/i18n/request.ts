import { getRequestConfig } from 'next-intl/server';
import { cookies, headers } from 'next/headers';
import { locales, type Locale } from './locales';

const catalogues = { en: () => import('@interview360/i18n/en.json'), hi: () => import('@interview360/i18n/hi.json'), mr: () => import('@interview360/i18n/mr.json') };
const isLocale = (value: string | undefined): value is Locale => locales.includes(value as Locale);

export default getRequestConfig(async () => {
  const saved = (await cookies()).get('locale')?.value;
  const preferred = (await headers()).get('accept-language')?.split(',').map((part) => part.trim().slice(0, 2).toLowerCase());
  const locale = isLocale(saved) ? saved : (preferred?.find(isLocale) ?? 'en');
  return { locale, timeZone: 'Asia/Kolkata', messages: (await catalogues[locale]()).default };
});
