import { getRequestConfig } from 'next-intl/server';
import { cookies, headers } from 'next/headers';
import { locales, type Locale } from './locales';

const isLocale = (value: string | undefined): value is Locale => locales.includes(value as Locale);

export default getRequestConfig(async () => {
  const saved = (await cookies()).get('locale')?.value;
  const preferred = (await headers()).get('accept-language')?.split(',').map((part) => part.trim().slice(0, 2).toLowerCase());
  const locale = isLocale(saved) ? saved : (preferred?.find(isLocale) ?? 'en');
  return { locale, timeZone: 'Asia/Kolkata', messages: (await import(`../messages/${locale}.json`)).default };
});
