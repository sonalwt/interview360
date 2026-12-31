'use client';
import { useTranslations } from 'next-intl';
import { AccountShell } from '@/components/account-shell';
import { OnboardingForm } from '@/components/onboarding-form';

export default function Page() {
  const t = useTranslations('onboarding');
  return (
    <AccountShell>
      {(me) => (
        <>
          <h1 className="text-4xl font-bold">{me.onboarded ? t('editTitle') : t('title')}</h1>
          <p className="mb-10 mt-3 max-w-[60ch] text-muted">{t('intro')}</p>
          <OnboardingForm me={me} />
        </>
      )}
    </AccountShell>
  );
}
