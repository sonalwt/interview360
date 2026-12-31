import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';
import { AuthPage } from '@/components/auth-page';
import { ResetForm } from '@/components/auth-forms';

export default async function Page() {
  const t = await getTranslations('auth.reset');
  return (
    <AuthPage title={t('title')} intro={t('intro')}>
      <Suspense><ResetForm /></Suspense>
    </AuthPage>
  );
}
