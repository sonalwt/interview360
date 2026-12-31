import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';
import { AuthPage } from '@/components/auth-page';
import { ForgotForm } from '@/components/auth-forms';

export default async function Page() {
  const t = await getTranslations('auth.forgot');
  return (
    <AuthPage title={t('title')} intro={t('intro')}>
      <Suspense><ForgotForm /></Suspense>
    </AuthPage>
  );
}
