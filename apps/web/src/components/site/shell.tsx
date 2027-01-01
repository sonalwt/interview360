import { Menu } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Header } from '../header';
import { Button } from '../ui';

const main = [['/features', 'features'], ['/how-it-works', 'how'], ['/pricing', 'pricing'], ['/faq', 'faq']] as const;
const more = [['/about', 'about'], ['/contact', 'contact'], ['/privacy', 'privacy'], ['/terms', 'terms']] as const;

export async function SiteShell({ children }: { children: ReactNode }) {
  const t = await getTranslations('site.nav');
  return (
    <>
      <Header links={(
        <nav aria-label={t('main')} className="hidden items-center gap-1 lg:flex">
          {main.map(([href, name]) => <Link key={href} href={href} className="inline-flex min-h-11 items-center rounded-control px-3 font-medium hover:bg-wash">{t(name)}</Link>)}
        </nav>
      )}>
        <Button asChild variant="quiet" className="hidden lg:inline-flex"><Link href="/login">{t('signIn')}</Link></Button>
        <details className="relative lg:hidden">
          <summary aria-label={t('menu')} className="grid size-11 cursor-pointer list-none place-items-center rounded-control hover:bg-wash [&::-webkit-details-marker]:hidden"><Menu aria-hidden className="size-5" /></summary>
          <nav aria-label={t('main')} className="absolute right-0 top-13 z-10 grid w-56 rounded-control border border-line bg-surface py-2">
            {[...main, ['/contact', 'contact'] as const, ['/login', 'signIn'] as const].map(([href, name]) => <Link key={href} href={href} className="flex min-h-11 items-center px-5 font-medium hover:bg-wash">{t(name)}</Link>)}
          </nav>
        </details>
      </Header>
      <main id="main">{children}</main>
      <footer className="border-t border-line">
        <div className="mx-auto grid max-w-6xl gap-6 px-5 py-10 md:grid-cols-[1fr_auto]">
          <p className="max-w-[52ch] text-sm text-muted">{(await getTranslations('home'))('disclaimer')}</p>
          <ul className="flex flex-wrap gap-x-6 text-sm">
            {[...main, ...more].map(([href, name]) => <li key={href}><Link href={href} className="inline-flex min-h-11 items-center text-pine underline-offset-4 hover:underline">{t(name)}</Link></li>)}
          </ul>
        </div>
      </footer>
    </>
  );
}

export function PageTitle({ title, intro }: { title: string; intro: string }) {
  return (
    <div className="mx-auto max-w-6xl px-5 pb-10 pt-14 lg:pt-20">
      <h1 className="max-w-[18ch] text-5xl font-bold">{title}</h1>
      <p className="mt-5 max-w-[56ch] text-xl text-muted">{intro}</p>
    </div>
  );
}

export interface Entry { title: string; text: string }
export function Entries({ items }: { items: Entry[] }) {
  return (
    <dl className="divide-y divide-line border-y border-line">
      {items.map((item) => <div key={item.title} className="grid gap-1 py-5 md:grid-cols-[16rem_1fr] md:gap-8"><dt className="font-semibold">{item.title}</dt><dd className="max-w-[65ch] text-muted">{item.text}</dd></div>)}
    </dl>
  );
}

export async function siteTitle(page: 'features' | 'how' | 'pricing' | 'about' | 'faq' | 'contact' | 'privacy' | 'terms') {
  const t = await getTranslations('site');
  return { title: `${t(`nav.${page}`)} · ${process.env.APP_NAME ?? 'Interview360 AI'}` };
}
