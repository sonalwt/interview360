import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { Header } from '@/components/header';
import { Button } from '@/components/ui';

export default async function Home() {
  const t = await getTranslations('home');
  const cue = (chunks: React.ReactNode) => <mark className="bg-transparent text-inherit underline decoration-marigold decoration-4 underline-offset-4">{chunks}</mark>;
  return (
    <>
      <Header>
        <Button asChild variant="quiet"><Link href="/login">{t('login')}</Link></Button>
      </Header>
      <main id="main">
        <section className="mx-auto grid max-w-6xl items-center gap-12 px-5 py-14 lg:grid-cols-[1.1fr_1fr] lg:py-24">
          <div>
            <h1 className="text-5xl font-bold sm:text-6xl">{t('title')}</h1>
            <p className="mt-6 max-w-[46ch] text-xl text-muted">{t('intro')}</p>
            <Button asChild variant="accent" className="mt-8 px-7 text-lg"><Link href="/register">{t('start')}</Link></Button>
          </div>
          <figure className="border-l-4 border-pine bg-surface px-6 py-7 sm:px-8">
            <dl className="grid gap-5">
              {(['question', 'answer', 'followUp'] as const).map((line) => (
                <div key={line}>
                  <dt className="text-sm text-muted">{t(line === 'answer' ? 'candidate' : 'interviewer')}</dt>
                  <dd className={line === 'followUp' ? 'mt-1 text-2xl font-semibold leading-snug' : 'mt-1 text-lg'}>{t.rich(`example.${line}`, { cue })}</dd>
                </div>
              ))}
            </dl>
            <figcaption className="mt-6 border-t border-line pt-4 text-sm text-muted">{t('example.caption')}</figcaption>
          </figure>
        </section>
        <section className="bg-wash">
          <div className="mx-auto max-w-6xl px-5 py-16">
            <h2 className="max-w-[20ch] text-3xl font-bold sm:text-4xl">{t('levels.title')}</h2>
            <dl className="mt-8 divide-y divide-line border-y border-line">
              {(['fresher', 'experienced', 'leader'] as const).map((level) => (
                <div key={level} className="grid gap-1 py-5 md:grid-cols-[14rem_1fr]">
                  <dt className="font-semibold">{t(`levels.${level}.name`)}</dt>
                  <dd className="max-w-[65ch] text-muted">{t(`levels.${level}.text`)}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>
      </main>
      <footer className="mx-auto max-w-6xl px-5 py-10 text-sm text-muted">{t('disclaimer')}</footer>
    </>
  );
}
