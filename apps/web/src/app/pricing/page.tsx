import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { Entries, type Entry, PageTitle, SiteShell, siteTitle } from '@/components/site/shell';
import { Button } from '@/components/ui';

export const generateMetadata = () => siteTitle('pricing');

export default async function Page() {
  const t = await getTranslations('site.pricing');
  return (
    <SiteShell>
      <PageTitle title={t('title')} intro={t('intro')} />
      <section className="mx-auto max-w-6xl px-5 pb-16">
        <Button asChild variant="accent" className="mb-12 px-7 text-lg"><Link href="/register">{t('start')}</Link></Button>
        <Entries items={t.raw('points') as Entry[]} />
      </section>
    </SiteShell>
  );
}
