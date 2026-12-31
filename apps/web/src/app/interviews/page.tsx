'use client';
import type { InterviewSummary } from '@interview360/contracts';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { AccountShell } from '@/components/account-shell';
import { InterviewList } from '@/components/interview/list';
import { useClient } from '@/components/providers';
import { Button, Notice, Skeleton } from '@/components/ui';

function History() {
  const t = useTranslations('interview');
  const start = useTranslations('dashboard')('start');
  const { api } = useClient();
  const history = useInfiniteQuery({
    queryKey: ['interviews', 'all'],
    queryFn: ({ pageParam }) => api<{ items: InterviewSummary[]; next: string | null }>(`/v1/interviews${pageParam ? `?cursor=${pageParam}` : ''}`),
    initialPageParam: '',
    getNextPageParam: (page) => page.next,
  });
  const items = history.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <>
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-4xl font-bold">{t('history.title')}</h1>
        <Button asChild><Link href="/interviews/new">{start}</Link></Button>
      </div>
      {history.isPending && <Skeleton className="h-64" />}
      {history.isError && <div className="mb-4 grid justify-items-start gap-4"><Notice tone="error">{t('errors.load')}</Notice><Button variant="outline" onClick={() => history.refetch()}>{t('errors.retry')}</Button></div>}
      {history.isSuccess && items.length === 0 && <p className="text-muted">{t('history.empty')}</p>}
      {items.length > 0 && <InterviewList items={items} />}
      {history.hasNextPage && <Button variant="outline" className="mt-6" busy={history.isFetchingNextPage} onClick={() => history.fetchNextPage()}>{t('history.more')}</Button>}
    </>
  );
}

export default function Page() {
  return <AccountShell>{() => <History />}</AccountShell>;
}
