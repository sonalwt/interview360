import { getLocale, getTranslations } from 'next-intl/server';
import { SiteShell } from './shell';

export interface Clause { title: string; body: (string | string[])[] }

/** Legal texts stay in English until a lawyer has approved them and the approved text has been translated. */
export async function Legal({ title, clauses }: { title: string; clauses: Clause[] }) {
  const t = await getTranslations('site.legal');
  const locale = await getLocale();
  return (
    <SiteShell>
      <article className="mx-auto max-w-3xl px-5 py-14 lg:py-20">
        <p className="mb-8 border-l-4 border-marigold bg-wash px-4 py-3">{t('draft')}{locale !== 'en' && ` ${t('english')}`}</p>
        <div lang="en">
          <h1 className="text-5xl font-bold">{title}</h1>
          {clauses.map((clause) => (
            <section key={clause.title} className="mt-10">
              <h2 className="text-2xl font-bold">{clause.title}</h2>
              {clause.body.map((part, index) => Array.isArray(part)
                ? <ul key={index} className="mt-3 list-disc space-y-2 pl-5">{part.map((item) => <li key={item}>{item}</li>)}</ul>
                : <p key={index} className="mt-3">{part}</p>)}
            </section>
          ))}
        </div>
      </article>
    </SiteShell>
  );
}
