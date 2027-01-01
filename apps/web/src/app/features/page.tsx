import { getTranslations } from 'next-intl/server';
import { Entries, type Entry, PageTitle, SiteShell, siteTitle } from '@/components/site/shell';

export const generateMetadata = () => siteTitle('features');

export default async function Page() {
  const t = await getTranslations('site.features');
  return (
    <SiteShell>
      <PageTitle title={t('title')} intro={t('intro')} />
      <section className="mx-auto max-w-6xl px-5 pb-16">
        <h2 className="mb-6 text-3xl font-bold">{t('now')}</h2>
        <Entries items={t.raw('available') as Entry[]} />
      </section>
      <section className="bg-wash">
        <div className="mx-auto max-w-6xl px-5 py-16">
          <h2 className="text-3xl font-bold">{t('next')}</h2>
          <p className="mb-6 mt-2 text-muted">{t('nextIntro')}</p>
          <Entries items={t.raw('planned') as Entry[]} />
        </div>
      </section>
    </SiteShell>
  );
}
