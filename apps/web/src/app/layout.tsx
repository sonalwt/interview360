import '@fontsource-variable/anek-devanagari';
import '@fontsource-variable/anek-latin';
import type { Metadata } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { Providers } from '@/components/providers';
import './globals.css';

const settings = () => ({
  appName: process.env.APP_NAME ?? 'Interview360 AI',
  apiUrl: process.env.API_URL ?? 'http://localhost:4000',
  webUrl: process.env.WEB_URL ?? 'http://localhost:3000',
});

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('home');
  return { title: settings().appName, description: t('intro') };
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  const t = await getTranslations('nav');
  return (
    <html lang={await getLocale()} suppressHydrationWarning>
      <body>
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:m-3 focus:bg-surface focus:p-3">{t('skip')}</a>
        <NextIntlClientProvider>
          <Providers settings={settings()}>{children}</Providers>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
