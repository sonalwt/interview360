'use client';
import type { InterviewReport } from '@interview360/contracts';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useClient } from '../providers';
import { Button, Notice, Skeleton } from '../ui';
import { DownloadReport } from './download';
import { Markdown } from './markdown';

function Points({ title, items, lang }: { title: string; items: string[]; lang: string }) {
  if (items.length === 0) return null;
  return (
    <div>
      <h4 className="font-semibold">{title}</h4>
      <ul lang={lang} className="mt-1 grid list-disc gap-1 pl-5">{items.map((item) => <li key={item}>{item}</li>)}</ul>
    </div>
  );
}
function Passage({ title, text, lang }: { title: string; text: string; lang: string }) {
  if (!text) return null;
  return <div><h4 className="mb-1 font-semibold">{title}</h4><div lang={lang}><Markdown text={text} /></div></div>;
}

function Competency({ item }: { item: InterviewReport['competencies'][number] }) {
  const t = useTranslations('interview.report');
  return (
    <li className="grid gap-2 py-4">
      <div className="flex items-baseline justify-between gap-4">
        <p><span className="font-semibold">{item.name}</span> <span className="text-sm text-muted">{t('weight', { weight: item.weight })}</span></p>
        {item.score === null ? <span className="shrink-0 text-muted">{t('notCovered')}</span> : <span className="shrink-0 text-xl font-bold tabular-nums">{item.score}</span>}
      </div>
      {item.score !== null && (
        <>
          <div aria-hidden className="h-2 rounded-full bg-line"><div className="h-full rounded-full bg-pine" style={{ width: `${item.score}%` }} /></div>
          <p className="text-sm text-muted">{t(`confidence.${item.confidence}`)}</p>
          {item.evidence.length > 0 && <p className="text-muted">{t('evidence')}: {item.evidence.map((quote) => `“${quote}”`).join(', ')}</p>}
        </>
      )}
    </li>
  );
}

export function Report({ id, lang }: { id: string; lang: string }) {
  const t = useTranslations('interview');
  const { api } = useClient();
  const report = useQuery({ queryKey: ['interview-report', id], queryFn: () => api<InterviewReport>(`/v1/interviews/${id}/report`), staleTime: Infinity });
  if (report.isPending) return <Skeleton className="h-96" />;
  if (report.isError) return <div className="grid justify-items-start gap-4"><Notice tone="error">{t('errors.load')}</Notice><Button variant="outline" onClick={() => report.refetch()}>{t('errors.retry')}</Button></div>;
  const { overallScore, confidence, summary, simulated, strengths, weaknesses, competencies, questions } = report.data;
  return (
    <article className="grid gap-12">
      <section>
        <h2 className="text-3xl font-bold">{t('report.title')}</h2>
        {simulated && <p className="mt-4 border-l-4 border-marigold bg-wash px-4 py-3">{t('report.simulated')}</p>}
        <div className="mt-6 grid gap-6 sm:grid-cols-[auto_1fr] sm:gap-10">
          <div>
            <p className="text-sm text-muted">{t('report.overall')}</p>
            {overallScore === null ? <p className="mt-1 max-w-[12ch] text-2xl font-bold leading-tight">{t('report.unscored')}</p> : <p><span className="text-7xl font-bold leading-none tabular-nums">{overallScore}</span> <span className="text-muted">{t('report.outOf')}</span></p>}
          </div>
          <div className="grid content-start gap-2">
            <p lang={lang} className="max-w-[60ch] text-lg">{summary}</p>
            <p className="text-sm text-muted">{t(`report.confidence.${confidence}`)}</p>
          </div>
        </div>
        <p className="mt-6 border-t border-line pt-4 text-sm text-muted">{t('report.disclaimer')}</p>
        <DownloadReport id={id} />
      </section>

      {(strengths.length > 0 || weaknesses.length > 0) && (
        <section className="grid gap-8 sm:grid-cols-2">
          {([['strengths', strengths], ['weaknesses', weaknesses]] as const).map(([key, items]) => items.length > 0 && (
            <div key={key}><h3 className="text-xl font-bold">{t(`report.${key}`)}</h3><ul lang={lang} className="mt-3 grid list-disc gap-2 pl-5">{items.map((item) => <li key={item}>{item}</li>)}</ul></div>
          ))}
        </section>
      )}

      <section>
        <h3 className="text-xl font-bold">{t('report.competencies')}</h3>
        <ul className="mt-3 divide-y divide-line border-y border-line">{competencies.map((item) => <Competency key={item.name} item={item} />)}</ul>
      </section>

      <section>
        <h3 className="text-xl font-bold">{t('report.questions')}</h3>
        <div className="mt-3 divide-y divide-line border-y border-line">
          {questions.map((item) => (
            <details key={item.id} className="group">
              <summary className="flex cursor-pointer items-baseline justify-between gap-5 py-4 hover:bg-wash">
                <span lang={lang} className="font-medium">{item.question}</span>
                <span className="shrink-0 font-bold tabular-nums">{item.score ?? <span aria-label={t('report.unscored')}>–</span>}</span>
              </summary>
              <div className="grid gap-5 border-l-4 border-pine pb-6 pl-5">
                <Passage title={t('report.yourAnswer')} text={item.answer} lang="" />
                <p className="text-sm text-muted">{[item.competency, t(`report.confidence.${item.confidence}`)].filter(Boolean).join(' · ')}</p>
                <Points title={t('report.correct')} items={item.correctPoints} lang={lang} />
                <Points title={t('report.missing')} items={item.missingPoints} lang={lang} />
                <Points title={t('report.improve')} items={item.improvements} lang={lang} />
                <Passage title={t('report.improved')} text={item.improvedAnswer} lang={lang} />
                <Passage title={t('report.ideal')} text={item.idealApproach} lang={lang} />
                <Points title={t('report.topics')} items={item.learningTopics} lang={lang} />
              </div>
            </details>
          ))}
        </div>
      </section>
    </article>
  );
}
