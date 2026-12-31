'use client';
import { type JobDescriptionView, JobDescriptionInput, type ResumeView } from '@interview360/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { type ReactNode, useRef, useState } from 'react';
import { useClient } from '../providers';
import { Button, Field, Input, Notice, Skeleton, Textarea } from '../ui';
import { ACCEPT, reading, Remove, tooLarge, useErrorText, useGrant, useOptions } from './shared';

const poll = { refetchInterval: (query: { state: { data?: { status: ResumeView['status'] }[] | undefined } }) => (query.state.data?.some((entry) => reading(entry.status)) ? 2000 : false as const) };
const fileInput = 'h-auto py-2 file:mr-3 file:rounded-control file:border-0 file:bg-wash file:px-3 file:py-1.5 file:font-semibold file:text-ink';

function Entry({ item, href, name, label, onRemoved, path }: { item: ResumeView | JobDescriptionView; href: string; name: string; label: string; path: string; onRemoved: () => void }) {
  const t = useTranslations('documents');
  const date = new Intl.DateTimeFormat(`${useLocale()}-IN`, { dateStyle: 'medium' });
  return (
    <li className="flex items-start justify-between gap-4 py-4">
      <div className="min-w-0">
        {item.status === 'READY' ? <Link href={href} className="text-lg font-semibold text-pine underline-offset-4 [overflow-wrap:anywhere] hover:underline">{name}</Link> : <p className="text-lg font-semibold [overflow-wrap:anywhere]">{name}</p>}
        {item.status === 'FAILED' ? <p className="text-danger">{t(`failed.${item.error ?? 'UNAVAILABLE'}`)}</p> : <p className="text-muted">{reading(item.status) ? t('status.reading') : `${label} · ${date.format(new Date(item.createdAt))}`}</p>}
      </div>
      <Remove path={path} onDone={onRemoved} />
    </li>
  );
}

function List({ query, empty, children }: { query: { isPending: boolean; isError: boolean; data: unknown[] | undefined; refetch: () => unknown }; empty: string; children: ReactNode }) {
  const t = useTranslations('interview.errors');
  if (query.isPending) return <Skeleton className="h-24" />;
  if (!query.data) return <div className="grid justify-items-start gap-4"><Notice tone="error">{t('load')}</Notice><Button variant="outline" onClick={() => query.refetch()}>{t('retry')}</Button></div>;
  return query.data.length === 0 ? <p className="text-muted">{empty}</p> : <ul aria-live="polite" className="divide-y divide-line border-y border-line">{children}</ul>;
}

export function Library() {
  const t = useTranslations('documents');
  const consentText = useTranslations('interview.setup')('consent');
  const { api } = useClient();
  const queries = useQueryClient();
  const errorText = useErrorText();
  const grant = useGrant();
  const options = useOptions();
  const needsConsent = options.data?.consented === false;
  const [agreed, setAgreed] = useState(false);
  const [resumeError, setResumeError] = useState<string>();
  const [jobError, setJobError] = useState<string>();
  const resumeForm = useRef<HTMLFormElement>(null);
  const jobForm = useRef<HTMLFormElement>(null);
  const resumes = useQuery({ queryKey: ['resumes'], queryFn: () => api<ResumeView[]>('/v1/resumes'), ...poll });
  const jobs = useQuery({ queryKey: ['jobs'], queryFn: () => api<JobDescriptionView[]>('/v1/job-descriptions'), ...poll });
  const refresh = (key: string) => () => void queries.invalidateQueries({ queryKey: [key] });

  const addResume = useMutation({
    mutationFn: async (body: FormData) => {
      if (needsConsent) await grant();
      return api('/v1/resumes', { body, timeoutMs: 60_000 });
    },
    onSuccess: () => { resumeForm.current?.reset(); refresh('resumes')(); },
    onError: (error) => setResumeError(errorText(error)),
  });
  const addJob = useMutation({
    mutationFn: async (body: FormData | JobDescriptionInput) => {
      if (needsConsent) await grant();
      return body instanceof FormData ? api('/v1/job-descriptions/upload', { body, timeoutMs: 60_000 }) : api('/v1/job-descriptions', { body });
    },
    onSuccess: () => { jobForm.current?.reset(); refresh('jobs')(); },
    onError: (error) => setJobError(errorText(error)),
  });

  const submitResume = (form: FormData) => {
    const file = form.get('file');
    if (!(file instanceof File) || file.size === 0) return setResumeError(t('errors.file'));
    if (tooLarge(file)) return setResumeError(t('errors.tooLarge'));
    if (needsConsent && !agreed) return setResumeError(t('errors.consent'));
    setResumeError(undefined);
    addResume.mutate(form);
  };
  const submitJob = (form: FormData) => {
    const file = form.get('file');
    const details = { title: String(form.get('title')), company: String(form.get('company')) };
    const input = JobDescriptionInput.safeParse({ ...details, text: form.get('text') });
    const hasFile = file instanceof File && file.size > 0;
    if (details.title.trim().length < 2) return setJobError(t('errors.jobTitle'));
    if (hasFile && tooLarge(file)) return setJobError(t('errors.tooLarge'));
    if (!hasFile && !input.success) return setJobError(t('errors.jobText'));
    if (needsConsent && !agreed) return setJobError(t('errors.consent'));
    setJobError(undefined);
    form.delete('text');
    addJob.mutate(hasFile ? form : input.data!);
  };

  return (
    <>
      <h1 className="text-4xl font-bold">{t('title')}</h1>
      <p className="mt-3 max-w-[60ch] text-muted">{t('intro')}</p>
      {needsConsent && <label className="mt-8 flex items-start gap-3 border-l-4 border-pine pl-5"><input type="checkbox" className="mt-1 size-5 shrink-0 accent-pine" checked={agreed} onChange={(event) => { setAgreed(event.target.checked); setResumeError(undefined); setJobError(undefined); }} /><span>{consentText}</span></label>}

      <section className="mt-12 grid gap-6">
        <h2 className="text-2xl font-bold">{t('resumes')}</h2>
        <List query={resumes} empty={t('noResumes')}>
          {resumes.data?.map((item) => <Entry key={item.id} item={item} name={item.fileName} href={`/documents/resumes/${item.id}`} path={`/v1/resumes/${item.id}`} label={t(item.confirmed ? 'status.confirmed' : 'status.check')} onRemoved={refresh('resumes')} />)}
        </List>
        <form ref={resumeForm} noValidate className="grid gap-4" onSubmit={(event) => { event.preventDefault(); submitResume(new FormData(event.currentTarget)); }}>
          <div className="grid items-end gap-3 sm:grid-cols-[1fr_auto]">
            <Field id="resume-file" label={t('file')} hint={t('fileHint')}>{(p) => <Input {...p} name="file" type="file" accept={ACCEPT} className={fileInput} />}</Field>
            <Button type="submit" busy={addResume.isPending} className="min-h-[3.375rem]">{t('addResume')}</Button>
          </div>
          {resumeError && <Notice tone="error">{resumeError}</Notice>}
        </form>
      </section>

      <section className="mt-16 grid gap-6">
        <h2 className="text-2xl font-bold">{t('jobs')}</h2>
        <List query={jobs} empty={t('noJobs')}>
          {jobs.data?.map((item) => <Entry key={item.id} item={item} name={[item.title, item.company].filter(Boolean).join(', ')} href={`/documents/jobs/${item.id}`} path={`/v1/job-descriptions/${item.id}`} label={t('status.ready')} onRemoved={refresh('jobs')} />)}
        </List>
        <form ref={jobForm} noValidate className="grid gap-5" onSubmit={(event) => { event.preventDefault(); submitJob(new FormData(event.currentTarget)); }}>
          <h3 className="text-xl font-semibold">{t('newJob')}</h3>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field id="job-title" label={t('jobTitle')}>{(p) => <Input {...p} name="title" maxLength={160} />}</Field>
            <Field id="job-company" label={`${t('company')} (${t('optional')})`}>{(p) => <Input {...p} name="company" maxLength={120} />}</Field>
          </div>
          <Field id="job-text" label={t('jobText')} hint={t('jobTextHint')}>{(p) => <Textarea {...p} name="text" maxLength={30_000} className="min-h-40" />}</Field>
          <Field id="job-file" label={t('jobFile')} hint={t('jobFileHint')}>{(p) => <Input {...p} name="file" type="file" accept={ACCEPT} className={fileInput} />}</Field>
          {jobError && <Notice tone="error">{jobError}</Notice>}
          <Button type="submit" busy={addJob.isPending} className="justify-self-start">{t('addJob')}</Button>
        </form>
      </section>
    </>
  );
}
