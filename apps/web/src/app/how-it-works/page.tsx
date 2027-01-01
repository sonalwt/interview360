import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { type Entry, PageTitle, SiteShell, siteTitle } from '@/components/site/shell';
import { Button } from '@/components/ui';

export const generateMetadata = () => siteTitle('how');

export default async function Page() {
  const t = await getTranslations('site.how');
  return (
    <SiteShell>
      <PageTitle title={t('title')} intro={t('intro')} />
      <ol className="mx-auto max-w-6xl px-5 pb-16">
        {(t.raw('steps') as Entry[]).map((step, index) => (
          <li key={step.title} className="grid grid-cols-[3rem_1fr] gap-4 border-t border-line py-7 md:grid-cols-[6rem_1fr]">
            <span aria-hidden className="text-4xl font-bold leading-none text-pine md:text-6xl">{index + 1}</span>
            <div><h2 className="text-2xl font-bold">{step.title}</h2><p className="mt-2 max-w-[62ch] text-muted">{step.text}</p></div>
          </li>
        ))}
      </ol>
      <section className="bg-wash">
        <div className="mx-auto grid max-w-6xl gap-6 px-5 py-16 md:grid-cols-2 md:gap-12">
          <h2 className="max-w-[18ch] text-3xl font-bold">{t('scoreTitle')}</h2>
          <div><p>{t('scoreText')}</p><Button asChild variant="accent" className="mt-6"><Link href="/register">{t('start')}</Link></Button></div>
        </div>
      </section>
    </SiteShell>
  );
}
