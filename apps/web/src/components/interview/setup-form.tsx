'use client';
import { AI_POLICY_VERSION, difficulties, durations, InterviewConfig, type InterviewOptions, interviewerStyles, interviewTypes, type InterviewView, type JobDescriptionView, languages, mayAssumeEmployment, operatingModes, type ResumeView } from '@interview360/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useDeferredValue, useState } from 'react';
import { ApiError } from '@/lib/api';
import { type Me, useClient } from '../providers';
import { Button, Field, Input, Notice, Select, Skeleton } from '../ui';

interface Role { id: string; name: string; specialisation: { domain: { industry: { name: string } } } }
interface Template { id: string; name: string; config: InterviewConfig }
type Values = Omit<InterviewConfig, 'targetCompany' | 'resumeId' | 'jobDescriptionId'> & { targetCompany: string };

function RolePicker({ onPick }: { onPick: (role: Role) => void }) {
  const t = useTranslations('interview');
  const { api } = useClient();
  const [text, setText] = useState('');
  const term = useDeferredValue(text.trim());
  const roles = useQuery({ queryKey: ['roles', term], queryFn: () => api<Role[]>(`/v1/catalog/roles?q=${encodeURIComponent(term)}`), enabled: term.length >= 2 });
  return (
    <div className="grid gap-3 border-l-4 border-pine pl-5">
      <Field id="role-search" label={t('setup.search')}>{(p) => <Input {...p} type="search" autoComplete="off" maxLength={80} value={text} onChange={(event) => setText(event.target.value)} />}</Field>
      {roles.isError && <Notice tone="error">{t('errors.load')}</Notice>}
      {roles.data?.length === 0 && <p role="status" className="text-muted">{t('setup.noRoles')}</p>}
      <ul className="divide-y divide-line">
        {roles.data?.map((role) => (
          <li key={role.id}><button type="button" className="min-h-11 w-full py-2 text-left hover:bg-wash" onClick={() => onPick(role)}><span className="font-medium">{role.name}</span><span className="block text-sm text-muted">{role.specialisation.domain.industry.name}</span></button></li>
        ))}
      </ul>
    </div>
  );
}

export function SetupForm({ me }: { me: Me & { profile: NonNullable<Me['profile']> } }) {
  const t = useTranslations('interview');
  const names = useTranslations('onboarding.languages');
  const { api } = useClient();
  const router = useRouter();
  const queries = useQueryClient();
  const { profile } = me;
  const { experienceMonths, experienceLevel } = profile;
  const [values, setValues] = useState<Values>({
    jobRoleId: profile.jobRoleId ?? '', targetCompany: '', experienceMonths, experienceLevel, mode: 'CHAT', type: 'HR', difficulty: 'ADAPTIVE',
    operatingMode: 'PRACTICE', style: 'FRIENDLY', language: profile.interviewLanguage, durationMinutes: 20,
  });
  const wanted = useSearchParams();
  const [resumeId, setResumeId] = useState(wanted.get('resume') ?? '');
  const [jobId, setJobId] = useState(wanted.get('job') ?? '');
  const [roleName, setRoleName] = useState(profile.jobRole?.name ?? '');
  const [picking, setPicking] = useState(!profile.jobRoleId);
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [setupName, setSetupName] = useState('');
  const set = <K extends keyof Values>(key: K, value: Values[K]) => setValues((previous) => ({ ...previous, [key]: value }));

  const options = useQuery({ queryKey: ['interview-options'], queryFn: () => api<InterviewOptions>('/v1/interviews/options'), staleTime: 0 });
  const templates = useQuery({ queryKey: ['interview-templates'], queryFn: () => api<Template[]>('/v1/interview-templates') });
  const resumes = useQuery({ queryKey: ['resumes'], queryFn: () => api<ResumeView[]>('/v1/resumes'), select: (all) => all.filter((entry) => entry.confirmed) });
  const jobs = useQuery({ queryKey: ['jobs'], queryFn: () => api<JobDescriptionView[]>('/v1/job-descriptions'), select: (all) => all.filter((entry) => entry.status === 'READY') });
  const save = useMutation({
    mutationFn: () => api('/v1/interview-templates', { body: { name: setupName, config: { ...values, targetCompany: values.targetCompany || undefined } } }),
    onSuccess: () => {
      setSetupName('');
      return queries.invalidateQueries({ queryKey: ['interview-templates'] });
    },
  });
  const create = useMutation({
    mutationFn: async (config: InterviewConfig) => {
      if (!options.data?.consented) await api('/v1/consents', { body: { type: 'AI_PROCESSING', policyVersion: AI_POLICY_VERSION, granted: true } });
      return api<InterviewView>('/v1/interviews', { body: config });
    },
    onSuccess: (view) => {
      queries.setQueryData(['interview', view.id], view);
      void queries.invalidateQueries({ queryKey: ['interviews'] });
      router.push(`/interviews/${view.id}`);
    },
    onError: (failure) => {
      void queries.invalidateQueries({ queryKey: ['interview-options'] });
      setError(failure instanceof ApiError && failure.status === 429 ? t('errors.tooMany') : t('errors.action'));
    },
  });

  if (options.isPending) return <Skeleton className="h-96" />;
  if (options.isError) return <div className="grid justify-items-start gap-4"><Notice tone="error">{t('errors.load')}</Notice><Button variant="outline" onClick={() => options.refetch()}>{t('errors.retry')}</Button></div>;
  const employed = mayAssumeEmployment({ months: experienceMonths, level: experienceLevel });
  const types = interviewTypes.filter((type) => type !== 'CODING' && (employed || (type !== 'MANAGERIAL' && type !== 'LEADERSHIP')));
  const multiRound = values.type === 'MULTI_ROUND';
  const submit = () => {
    if (!values.jobRoleId) return setError(t('errors.role'));
    if (!options.data.consented && !agreed) return setError(t('errors.consent'));
    const resume = resumes.data?.find((entry) => entry.id === resumeId)?.id;
    const jobDescription = jobs.data?.find((entry) => entry.id === jobId)?.id;
    const config = InterviewConfig.safeParse({ ...values, targetCompany: values.targetCompany || undefined, ...(resume ? { resumeId: resume } : {}), ...(jobDescription ? { jobDescriptionId: jobDescription } : {}) });
    if (!config.success) return setError(t('errors.action'));
    setError(null);
    create.mutate(config.data);
  };

  return (
    <form noValidate className="grid gap-10" onSubmit={(event) => { event.preventDefault(); submit(); }}>
      {Boolean(templates.data?.length) && (
        <Field id="template" label={t('setup.saved')}>
          {(p) => (
            <Select {...p} defaultValue="" onChange={(event) => {
              const template = templates.data?.find((entry) => entry.id === event.target.value);
              if (!template) return;
              // The role and experience always come from the current profile, because a saved copy can be out of date.
              const { type, difficulty, operatingMode, style, language, durationMinutes, targetCompany } = template.config;
              setValues((previous) => ({ ...previous, type: types.includes(type) ? type : 'HR', difficulty, operatingMode, style, language, durationMinutes, targetCompany: targetCompany ?? '' }));
            }}>
              <option value="">{t('setup.none')}</option>
              {templates.data?.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
            </Select>
          )}
        </Field>
      )}

      <section className="grid gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-y border-line py-4">
          <p><span className="block text-sm text-muted">{t('setup.role')}</span><span className="text-xl font-semibold">{roleName || '-'}</span></p>
          {!picking && <Button variant="quiet" onClick={() => setPicking(true)}>{t('setup.changeRole')}</Button>}
        </div>
        {picking && <RolePicker onPick={(role) => { set('jobRoleId', role.id); setRoleName(role.name); setPicking(false); }} />}
        <Field id="company" label={t('setup.company')} hint={t('setup.optional')}>{(p) => <Input {...p} maxLength={120} value={values.targetCompany} onChange={(event) => set('targetCompany', event.target.value)} />}</Field>
        {resumes.isSuccess && jobs.isSuccess && (resumes.data.length + jobs.data.length > 0 ? (
          <div className="grid gap-5 sm:grid-cols-2">
            <Field id="resume" label={t('setup.resume')} hint={t('setup.optional')}>
              {(p) => <Select {...p} disabled={resumes.data.length === 0} value={resumes.data.some((entry) => entry.id === resumeId) ? resumeId : ''} onChange={(event) => setResumeId(event.target.value)}><option value="">{t('setup.notUsed')}</option>{resumes.data.map((entry) => <option key={entry.id} value={entry.id}>{entry.fileName}</option>)}</Select>}
            </Field>
            <Field id="job" label={t('setup.job')} hint={t('setup.optional')}>
              {(p) => <Select {...p} disabled={jobs.data.length === 0} value={jobs.data.some((entry) => entry.id === jobId) ? jobId : ''} onChange={(event) => setJobId(event.target.value)}><option value="">{t('setup.notUsed')}</option>{jobs.data.map((entry) => <option key={entry.id} value={entry.id}>{[entry.title, entry.company].filter(Boolean).join(', ')}</option>)}</Select>}
            </Field>
          </div>
        ) : (
          <p className="text-muted">{t.rich('setup.addDocuments', { link: (chunks) => <Link href="/documents" className="font-semibold text-pine underline underline-offset-4">{chunks}</Link> })}</p>
        ))}
      </section>

      <fieldset>
        <legend className="mb-3 text-2xl font-bold">{t('setup.mode')}</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {operatingModes.map((mode) => (
            <label key={mode} className="flex cursor-pointer items-start gap-3 rounded-control border border-field bg-surface p-4 has-checked:border-pine has-checked:bg-wash">
              <input type="radio" name="operatingMode" className="mt-1 size-5 accent-pine" checked={values.operatingMode === mode} onChange={() => set('operatingMode', mode)} />
              <span><span className="block font-semibold">{t(`modes.${mode}.name`)}</span><span className="text-muted">{t(`modes.${mode}.text`)}</span></span>
            </label>
          ))}
        </div>
      </fieldset>

      <section className="grid gap-5 sm:grid-cols-2">
        <Field id="type" label={t('setup.type')}>
          {(p) => (
            <Select {...p} value={values.type} onChange={(event) => {
              const type = event.target.value as Values['type'];
              setValues((previous) => ({ ...previous, type, durationMinutes: type === 'MULTI_ROUND' && previous.durationMinutes < 30 ? 30 : previous.durationMinutes }));
            }}>{types.map((type) => <option key={type} value={type}>{t(`types.${type}`)}</option>)}</Select>
          )}
        </Field>
        <Field id="duration" label={t('setup.duration')} {...(multiRound ? { hint: t('setup.multiRound') } : {})}>
          {(p) => <Select {...p} value={values.durationMinutes} onChange={(event) => set('durationMinutes', Number(event.target.value) as Values['durationMinutes'])}>{durations.filter((count) => !multiRound || count >= 30).map((count) => <option key={count} value={count}>{t('setup.minutes', { count })}</option>)}</Select>}
        </Field>
        <Field id="difficulty" label={t('setup.difficulty')}>
          {(p) => <Select {...p} value={values.difficulty} onChange={(event) => set('difficulty', event.target.value as Values['difficulty'])}>{[...difficulties].reverse().map((level) => <option key={level} value={level}>{t(`difficulties.${level}`)}</option>)}</Select>}
        </Field>
        <Field id="style" label={t('setup.style')}>
          {(p) => <Select {...p} value={values.style} onChange={(event) => set('style', event.target.value as Values['style'])}>{interviewerStyles.map((style) => <option key={style} value={style}>{t(`styles.${style}`)}</option>)}</Select>}
        </Field>
        <Field id="language" label={t('setup.language')}>
          {(p) => <Select {...p} value={values.language} onChange={(event) => set('language', event.target.value as Values['language'])}>{languages.map((code) => <option key={code} value={code}>{names(code)}</option>)}</Select>}
        </Field>
      </section>

      <details>
        <summary className="min-h-11 cursor-pointer py-2 font-semibold text-pine">{t('setup.saveAs')}</summary>
        <div className="mt-2 grid items-end gap-3 sm:grid-cols-[1fr_auto]">
          <Field id="setup-name" label={t('setup.saveName')}>{(p) => <Input {...p} maxLength={80} value={setupName} onChange={(event) => setSetupName(event.target.value)} />}</Field>
          <Button variant="outline" disabled={!setupName.trim() || !values.jobRoleId} busy={save.isPending} onClick={() => save.mutate()}>{t('setup.save')}</Button>
        </div>
        <div role="status" className="mt-2 text-muted">{save.isSuccess && t('setup.savedDone')}</div>
        {save.isError && <Notice tone="error">{t('errors.action')}</Notice>}
      </details>

      <section className="grid gap-4 border-t border-line pt-6">
        {!options.data.consented && <label className="flex items-start gap-3"><input type="checkbox" className="mt-1 size-5 shrink-0 accent-pine" checked={agreed} onChange={(event) => { setAgreed(event.target.checked); setError(null); }} /><span>{t('setup.consent')}</span></label>}
        <p className="text-sm text-muted">{t('setup.provider', { name: options.data.simulated ? t('history.simulated') : options.data.provider })}</p>
        {error && <Notice tone="error">{error}</Notice>}
        <Button type="submit" className="justify-self-start px-8" busy={create.isPending}>{t('setup.submit')}</Button>
      </section>
    </form>
  );
}
