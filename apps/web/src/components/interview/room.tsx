'use client';
import type { InterviewMessage, InterviewView } from '@interview360/contracts';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/cn';
import { Button, Notice, Skeleton, Textarea } from '../ui';
import { Confirm } from './confirm';
import { Markdown } from './markdown';
import { Report } from './report';
import { useAnswer, useClock, useInterview } from './use-interview';

// Sent in the interview's language, which can differ from the language of the page.
const explainRequests = { EN: 'Could you clarify the question, please?', HI: 'मुझे प्रश्न समझ नहीं आया। कृपया समझाइए।', MR: 'मला प्रश्न समजला नाही. कृपया समजावून सांगा.' } as const;
type Actions = ReturnType<typeof useInterview>;

function Message({ message, lang, current }: { message: Pick<InterviewMessage, 'speaker' | 'text' | 'feedback' | 'hint'>; lang: string; current: boolean }) {
  const t = useTranslations('interview.room');
  const asked = message.speaker !== 'CANDIDATE';
  return (
    <li className={cn('grid gap-1.5', asked ? 'border-l-4 pl-5' : 'pl-6', asked && (current ? 'border-pine' : 'border-line'))}>
      <p className="text-sm text-muted">{asked ? t('interviewer') : t('you')}</p>
      <div lang={asked ? lang : undefined} className={cn(asked && current ? 'text-xl font-semibold leading-snug sm:text-2xl' : 'text-lg', !asked && 'text-ink')}>
        <Markdown text={message.text} />
      </div>
      {(message.feedback || message.hint) && (
        <p className="mt-1 max-w-[60ch] text-muted"><span className="font-semibold text-pine">{message.feedback ? t('feedback') : t('hint')}: </span><span lang={lang}>{message.feedback ?? message.hint}</span></p>
      )}
    </li>
  );
}

function Composer({ view, update, onSending }: { view: InterviewView & { questionId: string }; update: Actions['update']; onSending: (text: string | null) => void }) {
  const t = useTranslations('interview.room');
  const { text, write, send } = useAnswer(view, update);
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    field.current?.focus({ preventScroll: true });
  }, []);
  const submit = (value: string) => {
    if (!value.trim() || send.isPending) return;
    onSending(value);
    send.mutate(value, { onSettled: () => onSending(null) });
  };
  const code = send.error instanceof ApiError ? send.error.code : undefined;
  const failure = code === 'STALE_QUESTION' ? null : code === 'INTERVIEWER_UNAVAILABLE' ? t('unavailable') : code === 'PROVIDER_CHANGED' ? t('providerChanged') : t('sendFailed');
  return (
    <form className="grid gap-3" onSubmit={(event) => { event.preventDefault(); submit(text); }}>
      {send.isError && failure && <Notice tone="error">{failure}</Notice>}
      <label htmlFor="answer" className="sr-only">{t('answer')}</label>
      <Textarea
        id="answer" ref={field} aria-describedby="answer-hint" placeholder={t('answer')} value={text} maxLength={8000} readOnly={send.isPending}
        className="field-sizing-content max-h-[40vh] min-h-24 placeholder:text-muted read-only:opacity-60"
        onChange={(event) => write(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey)) return;
          event.preventDefault();
          submit(text);
        }}
      />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Button type="submit" busy={send.isPending} disabled={!text.trim()}>{t('send')}</Button>
        <Button variant="quiet" disabled={send.isPending} onClick={() => submit(explainRequests[view.language])}>{t('explain')}</Button>
        <p id="answer-hint" className="hidden text-sm text-muted sm:block">{t('answerHint')}</p>
      </div>
    </form>
  );
}

function Session({ view, actions }: { view: InterviewView; actions: Actions }) {
  const t = useTranslations('interview');
  const router = useRouter();
  const { remaining, online } = useClock(view);
  const [sending, setSending] = useState<string | null>(null);
  const [asking, setAsking] = useState<'end' | 'delete' | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const active = view.status === 'IN_PROGRESS';
  const { questionId } = view;
  const count = view.messages.length;
  useEffect(() => {
    if (active && (count > 1 || sending)) bottom.current?.scrollIntoView({ block: 'end' });
  }, [active, count, sending]);
  const clock = `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, '0')}`;
  const { end, evaluate, remove } = actions;
  const conversation = (
    <div role="log" aria-label={t('room.conversation')} className="py-8"><ol className="grid gap-8">
      {view.messages.map((message, index) => <Message key={message.sequence} message={message} lang={view.language.toLowerCase()} current={active && !sending && index === count - 1} />)}
      {sending && <Message message={{ speaker: 'CANDIDATE', text: sending, feedback: null, hint: null }} lang="" current={false} />}
      {sending && <li className="flex items-center gap-3 border-l-4 border-marigold py-1 pl-5 text-muted"><span aria-hidden className="size-2.5 animate-pulse rounded-full bg-marigold" />{t('room.thinking')}</li>}
    </ol></div>
  );

  return (
    <>
      {active ? (
        <div className="sticky top-0 z-10 -mx-5 flex items-center gap-4 border-b border-line bg-paper px-5 py-3">
          <p className="mr-auto min-w-0 text-sm text-muted">{view.round && view.round.total > 1 ? t('room.round', { position: view.round.position + 1, total: view.round.total, type: t(`types.${view.round.type}`) }) : t(`types.${view.type}`)}</p>
          <p className="shrink-0"><span className="text-sm text-muted">{t('room.timeLeft')} </span><span role="timer" className="font-semibold tabular-nums">{clock}</span></p>
          <Button variant="outline" className="shrink-0 px-4" onClick={() => setAsking('end')}>{t('room.end')}</Button>
        </div>
      ) : (
        <div className="grid gap-8 py-8">
          {view.status === 'EVALUATING' && <Notice>{t('room.evaluating')}</Notice>}
          {view.status === 'ABANDONED' && <Notice>{t('room.finished')}</Notice>}
          {view.status === 'FAILED' && (
            <div className="grid justify-items-start gap-4">
              <Notice tone="error">{t('room.evaluationFailed')}</Notice>
              <Button variant="outline" busy={evaluate.isPending} onClick={() => evaluate.mutate()}>{t('errors.retry')}</Button>
            </div>
          )}
          {view.status === 'COMPLETED' && <Report id={view.id} lang={view.language.toLowerCase()} />}
          {count > 0 && (
            <details className="border-y border-line">
              <summary className="min-h-11 cursor-pointer py-3 font-semibold text-pine">{t('report.conversation')}</summary>
              {conversation}
            </details>
          )}
          <div className="flex flex-wrap gap-3">
            <Button asChild><Link href="/interviews/new">{t('room.again')}</Link></Button>
            <Button variant="outline" onClick={() => setAsking('delete')}>{t('room.delete')}</Button>
          </div>
        </div>
      )}

      {active && conversation}
      {active && questionId && (
        <div className="sticky bottom-0 -mx-5 grid gap-3 border-t border-line bg-paper px-5 py-4">
          {!online && <Notice tone="error">{t('room.offline')}</Notice>}
          {remaining === 0 && <Notice>{t('room.timeUp')}</Notice>}
          <Composer key={questionId} view={{ ...view, questionId }} update={actions.update} onSending={setSending} />
        </div>
      )}
      <div ref={bottom} />
      <Confirm
        open={asking === 'end'} title={t('room.endTitle')} text={t('room.endText')} confirm={t('room.end')} cancel={t('room.keep')} busy={end.isPending}
        error={end.isError ? t('errors.action') : undefined} onClose={() => setAsking(null)} onConfirm={() => end.mutate(undefined, { onSuccess: () => setAsking(null) })}
      />
      <Confirm
        open={asking === 'delete'} title={t('room.deleteTitle')} text={t('room.deleteText')} confirm={t('room.delete')} cancel={t('room.cancel')} busy={remove.isPending}
        error={remove.isError ? t('errors.action') : undefined} onClose={() => setAsking(null)} onConfirm={() => remove.mutate(undefined, { onSuccess: () => router.replace('/interviews') })}
      />
    </>
  );
}

export function Room({ id }: { id: string }) {
  const t = useTranslations('interview');
  const actions = useInterview(id);
  const { query, start } = actions;
  if (query.isPending) return <div className="grid gap-4"><Skeleton className="h-10 w-2/3" /><Skeleton className="h-48" /></div>;
  if (query.isError) {
    const missing = query.error instanceof ApiError && (query.error.status === 404 || query.error.status === 400);
    return (
      <div className="grid justify-items-start gap-4">
        <Notice tone="error">{missing ? t('room.notFound') : t('errors.load')}</Notice>
        {missing ? <Button asChild variant="outline"><Link href="/interviews">{t('history.title')}</Link></Button> : <Button variant="outline" onClick={() => query.refetch()}>{t('errors.retry')}</Button>}
      </div>
    );
  }
  const view = query.data;
  const waiting = view.status === 'PLANNING';
  return (
    <>
      {view.simulated && <p className="mb-6 border-l-4 border-marigold bg-wash px-4 py-3">{t('room.simulated')}</p>}
      <h1 className={cn('font-bold', waiting ? 'text-4xl' : 'text-2xl')}>{view.roleTitle}</h1>
      <p className="mb-4 mt-1 text-muted">{[view.industryName, view.targetCompany, t(`modes.${view.operatingMode}.name`), t('setup.minutes', { count: view.durationMinutes })].filter(Boolean).join(' · ')}</p>
      {waiting ? (
        <section className="mt-10 grid justify-items-start gap-4 border-t border-line pt-8">
          <h2 className="text-2xl font-bold">{t('room.readyTitle')}</h2>
          <p className="max-w-[60ch] text-muted">{t('room.readyText')}</p>
          {start.isError && <Notice tone="error">{t('room.startFailed')}</Notice>}
          <Button variant="accent" className="px-7 text-lg" busy={start.isPending} onClick={() => start.mutate()}>{t('room.begin')}</Button>
          <p role="status" className="text-muted">{start.isPending && t('room.preparing')}</p>
        </section>
      ) : <Session view={view} actions={actions} />}
    </>
  );
}
