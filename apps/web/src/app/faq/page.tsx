import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { type Entry, PageTitle, SiteShell, siteTitle } from '@/components/site/shell';

export const generateMetadata = () => siteTitle('faq');

export default async function Page() {
  const t = await getTranslations('site.faq');
  return (
    <SiteShell>
      <PageTitle title={t('title')} intro={t('intro')} />
      <div className="mx-auto max-w-6xl px-5 pb-16">
        <div className="max-w-3xl divide-y divide-line border-y border-line">
          {(t.raw('items') as Entry[]).map((item) => <details key={item.title}><summary className="min-h-11 cursor-pointer py-4 text-lg font-semibold hover:bg-wash">{item.title}</summary><p className="max-w-[65ch] pb-5 text-muted">{item.text}</p></details>)}
        </div>
        <p className="mt-8">{t.rich('more', { link: (chunks) => <Link href="/contact" className="font-semibold text-pine underline underline-offset-4">{chunks}</Link> })}</p>
      </div>
    </SiteShell>
  );
}
