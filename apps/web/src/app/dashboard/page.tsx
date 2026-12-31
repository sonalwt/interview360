'use client';
import type { InterviewSummary } from '@interview360/contracts';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { AccountShell } from '@/components/account-shell';
import { InterviewList } from '@/components/interview/list';
import { type Me, useClient } from '@/components/providers';
import { Button, Skeleton } from '@/components/ui';

function Overview({ me }: { me: Me }) {
  const t = useTranslations('dashboard');
  const levels = useTranslations('onboarding.levels');
  const languages = useTranslations('onboarding.languages');
  const { api } = useClient();
  const router = useRouter();
  const profile = me.profile;
  useEffect(() => {
    if (!me.onboarded) router.replace('/onboarding');
  }, [me.onboarded, router]);
  const recent = useQuery({ queryKey: ['interviews', 'recent'], queryFn: () => api<{ items: InterviewSummary[] }>('/v1/interviews'), enabled: me.onboarded });
  if (!profile || !me.onboarded) return <Skeleton className="h-64" />;
  const rows = [
    [t('role'), profile.jobRole?.name ?? '-'],
    [t('industry'), profile.industry?.name ?? '-'],
    [t('level'), levels(profile.experienceLevel)],
    [t('language'), languages(profile.interviewLanguage)],
  ];
  return (
    <>
      <h1 className="text-4xl font-bold">{t('welcome', { name: me.name })}</h1>
      <p className="mt-3 max-w-[60ch] text-muted">{t('ready')}</p>
      <Button asChild variant="accent" className="mt-6 px-7 text-lg"><Link href="/interviews/new">{t('start')}</Link></Button>
      {Boolean(recent.data?.items.length) && (
        <section className="mt-12">
          <h2 className="mb-4 text-2xl font-bold">{t('recent')}</h2>
          <InterviewList items={recent.data!.items.slice(0, 3)} />
          <Button asChild variant="quiet" className="-ml-2 mt-2 sm:-ml-3"><Link href="/interviews">{t('all')}</Link></Button>
        </section>
      )}
      <dl className="mt-12 divide-y divide-line border-y border-line">
        {rows.map(([label, value]) => <div key={label} className="grid gap-1 py-4 sm:grid-cols-[12rem_1fr]"><dt className="text-muted">{label}</dt><dd className="font-medium">{value}</dd></div>)}
      </dl>
      <Button asChild variant="outline" className="mt-8"><Link href="/onboarding">{t('edit')}</Link></Button>
    </>
  );
}

export default function Page() {
  return <AccountShell>{(me) => <Overview me={me} />}</AccountShell>;
}
