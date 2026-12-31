'use client';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { AccountShell } from '@/components/account-shell';
import { type Me, useClient } from '@/components/providers';
import { Button, Skeleton } from '@/components/ui';

interface Tree { name: string; domains: { specialisations: { jobRoles: { id: string; name: string }[] }[] }[] }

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
  const industry = useQuery({
    queryKey: ['industry', profile?.industryId],
    queryFn: () => api<Tree>(`/v1/catalog/industries/${profile?.industryId}`),
    enabled: Boolean(profile?.industryId),
  });
  if (!profile || !me.onboarded) return <Skeleton className="h-64" />;
  const role = industry.data?.domains.flatMap((d) => d.specialisations.flatMap((s) => s.jobRoles)).find((r) => r.id === profile.jobRoleId);
  const rows = [
    [t('role'), role?.name ?? '-'],
    [t('industry'), industry.data?.name ?? '-'],
    [t('level'), levels(profile.experienceLevel)],
    [t('language'), languages(profile.interviewLanguage)],
  ];
  return (
    <>
      <h1 className="text-4xl font-bold">{t('welcome', { name: me.name })}</h1>
      <p className="mt-3 max-w-[60ch] text-muted">{t('ready')}</p>
      <dl className="mt-10 divide-y divide-line border-y border-line">
        {rows.map(([label, value]) => <div key={label} className="grid gap-1 py-4 sm:grid-cols-[12rem_1fr]"><dt className="text-muted">{label}</dt><dd className="font-medium">{value}</dd></div>)}
      </dl>
      <Button asChild variant="outline" className="mt-8"><Link href="/onboarding">{t('edit')}</Link></Button>
    </>
  );
}

export default function Page() {
  return <AccountShell>{(me) => <Overview me={me} />}</AccountShell>;
}
