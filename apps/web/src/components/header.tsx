'use client';
import { Moon, Sun } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useTheme } from 'next-themes';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { localeNames, locales } from '@/i18n/locales';
import { useClient } from './providers';

export function Header({ links, children }: { links?: ReactNode; children?: ReactNode }) {
  const t = useTranslations('nav');
  const locale = useLocale();
  const router = useRouter();
  const { settings } = useClient();
  const { resolvedTheme, setTheme } = useTheme();
  return (
    <header className="border-b border-line">
      <div className="mx-auto flex max-w-6xl items-center gap-1 px-5 py-3 sm:gap-3">
        <Link href="/" className="mr-auto min-w-0 text-lg font-bold leading-tight tracking-tight">{settings.appName}</Link>
        {links}
        <select
          aria-label={t('language')}
          value={locale}
          className="min-h-11 shrink-0 rounded-control bg-transparent px-1 text-ink sm:px-2"
          onChange={(event) => {
            document.cookie = `locale=${event.target.value}; path=/; max-age=31536000; samesite=lax`;
            router.refresh();
          }}
        >
          {locales.map((code) => <option key={code} value={code} lang={code} className="bg-surface text-ink">{localeNames[code]}</option>)}
        </select>
        <button type="button" aria-label={t('theme')} className="grid size-11 shrink-0 place-items-center rounded-control hover:bg-wash" onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}>
          <Sun aria-hidden className="size-5 dark:hidden" />
          <Moon aria-hidden className="hidden size-5 dark:block" />
        </button>
        {children}
      </div>
    </header>
  );
}
