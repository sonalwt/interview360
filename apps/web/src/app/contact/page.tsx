import { getTranslations } from 'next-intl/server';
import { ContactForm } from '@/components/site/contact-form';
import { PageTitle, SiteShell, siteTitle } from '@/components/site/shell';

export const generateMetadata = () => siteTitle('contact');

export default async function Page() {
  const t = await getTranslations('site.contact');
  return (
    <SiteShell>
      <PageTitle title={t('title')} intro={t('intro')} />
      <div className="mx-auto max-w-6xl px-5 pb-16"><div className="max-w-xl"><ContactForm /></div></div>
    </SiteShell>
  );
}
