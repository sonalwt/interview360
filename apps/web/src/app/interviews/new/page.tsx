'use client';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { Suspense, useEffect } from 'react';
import { AccountShell } from '@/components/account-shell';
import { SetupForm } from '@/components/interview/setup-form';
import type { Me } from '@/components/providers';
import { Skeleton } from '@/components/ui';

function Setup({ me }: { me: Me }) {
  const t = useTranslations('interview.setup');
  const router = useRouter();
  const { profile, onboarded } = me;
  useEffect(() => {
    if (!onboarded) router.replace('/onboarding');
  }, [onboarded, router]);
  if (!profile || !onboarded) return <Skeleton className="h-64" />;
  return (
    <>
      <h1 className="text-4xl font-bold">{t('title')}</h1>
      <p className="mb-10 mt-3 max-w-[60ch] text-muted">{t('intro')}</p>
      <SetupForm me={{ ...me, profile }} />
    </>
  );
}

export default function Page() {
  return <Suspense><AccountShell>{(me) => <Setup me={me} />}</AccountShell></Suspense>;
}
