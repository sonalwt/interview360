'use client';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { Header } from './header';
import { type Me, useClient, useMe } from './providers';
import { Button, Notice, Skeleton } from './ui';

const pages = [['/dashboard', 'home'], ['/interviews', 'interviews'], ['/documents', 'documents'], ['/settings', 'settings']] as const;

/** `focus` hides the page links, so nothing leads away from an interview by accident. */
export function AccountShell({ children, focus = false }: { children: (me: Me) => ReactNode; focus?: boolean }) {
  const t = useTranslations('account');
  const path = usePathname();
  const { auth } = useClient();
  const router = useRouter();
  const queries = useQueryClient();
  const me = useMe();
  const [failed, setFailed] = useState(false);
  return (
    <>
      <Header>
        <Button variant="quiet" onClick={async () => {
          const result = await auth.signOut().catch(() => ({ error: true }));
          if (result.error) return setFailed(true);
          queries.clear();
          router.push('/login');
        }}>{t('signOut')}</Button>
      </Header>
      {!focus && me.data?.onboarded !== false && (
        <nav aria-label={t('pages')} className="border-b border-line">
          <ul className="mx-auto flex max-w-3xl gap-5 overflow-x-auto px-5 sm:gap-6">
            {pages.map(([href, name]) => <li key={href}><Link href={href} aria-current={path === href ? 'page' : undefined} className={cn('inline-flex min-h-11 items-center whitespace-nowrap border-b-2 border-transparent font-medium text-muted hover:text-ink', path.startsWith(href) && 'border-pine text-ink')}>{t(`nav.${name}`)}</Link></li>)}
          </ul>
        </nav>
      )}
      <main id="main" className="mx-auto w-full max-w-3xl px-5 py-10 sm:py-14">
        {failed && <Notice tone="error">{t('signOutFailed')}</Notice>}
        {me.data ? children(me.data) : me.isError && !me.anonymous ? (
          <div className="grid justify-items-start gap-4">
            <Notice tone="error">{t('loadFailed')}</Notice>
            <Button variant="outline" onClick={() => me.refetch()}>{t('retry')}</Button>
          </div>
        ) : (
          <div role="status" aria-label={t('loading')} className="grid gap-4"><Skeleton className="h-10 w-2/3" /><Skeleton className="h-32" /><Skeleton className="h-32" /></div>
        )}
      </main>
    </>
  );
}
