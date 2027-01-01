import { getTranslations } from 'next-intl/server';
import { Entries, type Entry, PageTitle, SiteShell, siteTitle } from '@/components/site/shell';

export const generateMetadata = () => siteTitle('about');

export default async function Page() {
  const t = await getTranslations('site.about');
  return (
    <SiteShell>
      <PageTitle title={t('title')} intro={t('intro')} />
      <section className="mx-auto max-w-6xl px-5 pb-16">
        <h2 className="mb-6 text-3xl font-bold">{t('rulesTitle')}</h2>
        <Entries items={t.raw('rules') as Entry[]} />
      </section>
    </SiteShell>
  );
}
