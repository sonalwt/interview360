'use client';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { Header } from './header';
import { type Me, useClient, useMe } from './providers';
import { Button, Notice, Skeleton } from './ui';

export function AccountShell({ children }: { children: (me: Me) => ReactNode }) {
  const t = useTranslations('account');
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
