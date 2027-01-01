import { getTranslations } from 'next-intl/server';
import { AuthPage } from '@/components/auth-page';
import { ConfirmDeletion } from '@/components/settings';

export default async function Page() {
  const t = await getTranslations('settings.delete');
  return <AuthPage title={t('title')} intro={t('finalText')}><ConfirmDeletion /></AuthPage>;
}
