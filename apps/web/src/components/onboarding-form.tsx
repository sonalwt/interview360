'use client';
import { zodResolver } from '@hookform/resolvers/zod';
import { ProfileInput, experienceConflict, experienceLevels, suggestLevel } from '@interview360/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { ApiError } from '@/lib/api';
import { type Me, useClient } from './providers';
import { Button, Field, Input, Notice, Select, Skeleton, Textarea } from './ui';

interface Entry { id: string; name: string; status: string }
interface IndustryTree extends Entry { domains: (Entry & { specialisations: (Entry & { jobRoles: Entry[] })[] })[] }
const languages = ['EN', 'HI', 'MR'] as const;
const countries = ['IN', 'US', 'GB', 'AE', 'SG', 'AU', 'CA', 'DE', 'NL', 'IE', 'NZ', 'ZA', 'NP', 'BD', 'LK'];

function CustomRole({ industry, onCreated }: { industry: Entry | undefined; onCreated: (ids: { industryId: string; specialisationId: string; id: string }) => void }) {
  const t = useTranslations('onboarding.custom');
  const { api } = useClient();
  const [values, setValues] = useState({ industryName: '', domainName: '', specialisationName: '', roleName: '' });
  const fields = (industry ? ['domainName', 'specialisationName', 'roleName'] : ['industryName', 'domainName', 'specialisationName', 'roleName']) as (keyof typeof values)[];
  const ready = fields.every((key) => values[key].trim().length >= 2);
  const create = useMutation({
    mutationFn: () => api<{ industryId: string; specialisationId: string; id: string }>('/v1/catalog/custom-roles', {
      body: { ...values, ...(industry ? { industryId: industry.id, industryName: industry.name } : {}) },
    }),
    onSuccess: onCreated,
  });
  return (
    <fieldset className="grid gap-4 border-l-4 border-pine pl-5">
      <legend className="float-left mb-2 text-lg font-semibold">{t('title')}</legend>
      <p className="clear-both text-muted">{t('intro')}</p>
      {create.isError && <Notice tone="error">{t('failed')}</Notice>}
      {fields.map((key) => (
        <Field key={key} id={`custom-${key}`} label={t(key)}>
          {(p) => <Input {...p} maxLength={120} value={values[key]} onChange={(event) => setValues({ ...values, [key]: event.target.value })} />}
        </Field>
      ))}
      <Button className="justify-self-start" variant="outline" disabled={!ready} busy={create.isPending} onClick={() => create.mutate()}>{t('submit')}</Button>
    </fieldset>
  );
}

export function OnboardingForm({ me }: { me: Me }) {
  const t = useTranslations('onboarding');
  const locale = useLocale();
  const { api } = useClient();
  const router = useRouter();
  const queries = useQueryClient();
  const profile = me.profile;
  const [custom, setCustom] = useState(false);
  const [skills, setSkills] = useState(profile?.skills.join(', ') ?? '');
  const form = useForm({
    resolver: zodResolver(ProfileInput),
    defaultValues: {
      country: profile?.country ?? 'IN',
      uiLanguage: languages.find((code) => code.toLowerCase() === locale) ?? 'EN',
      interviewLanguage: profile?.interviewLanguage ?? 'EN',
      education: [],
      skills: profile?.skills ?? [],
      experienceMonths: profile?.experienceMonths ?? 0,
      experienceLevel: profile?.experienceLevel ?? 'FRESHER',
      hasLedPeople: profile?.hasLedPeople ?? false,
      responsibilities: profile?.responsibilities ?? '',
      industryId: profile?.industryId ?? '',
      specialisationId: profile?.specialisationId ?? '',
      jobRoleId: profile?.jobRoleId ?? '',
      ...(me.onboarded ? { ageConfirmed: true as const } : {}),
    },
  });
  const { register, setValue, handleSubmit, formState: { errors } } = form;
  const [industryId, jobRoleId, months, level] = useWatch({ control: form.control, name: ['industryId', 'jobRoleId', 'experienceMonths', 'experienceLevel'] });
  const industries = useQuery({ queryKey: ['industries'], queryFn: () => api<Entry[]>('/v1/catalog/industries') });
  const tree = useQuery({ queryKey: ['industry', industryId], queryFn: () => api<IndustryTree>(`/v1/catalog/industries/${industryId}`), enabled: Boolean(industryId) });
  const save = useMutation({
    mutationFn: (input: ProfileInput) => api('/v1/profile', { method: 'PUT', body: input }),
    onSuccess: async () => {
      await queries.invalidateQueries({ queryKey: ['me'] });
      router.push('/dashboard');
    },
  });
  const setMonths = (years: number, extra: number) => {
    const total = Math.min(840, Math.max(0, Math.trunc(years || 0) * 12 + Math.trunc(extra || 0)));
    setValue('experienceMonths', total);
    setValue('experienceLevel', suggestLevel(total), { shouldValidate: true });
  };
  if (industries.isPending) return <Skeleton className="h-96" />;
  if (industries.isError) return <div className="grid justify-items-start gap-4"><Notice tone="error">{t('loadFailed')}</Notice><Button variant="outline" onClick={() => industries.refetch()}>{t('retry')}</Button></div>;
  const conflict = experienceConflict({ months, level });

  return (
    <form noValidate className="grid gap-12" onSubmit={handleSubmit((values) => save.mutate(values))}>
      <section className="grid gap-5">
        <h2 className="text-2xl font-bold">{t('role.title')}</h2>
        <Field id="industryId" label={t('role.industry')} error={errors.industryId && t('errors.choose')}>
          {(p) => (
            <Select {...p} {...register('industryId', { onChange: () => { setValue('jobRoleId', ''); setValue('specialisationId', ''); } })}>
              <option value="">{t('choose')}</option>
              {industries.data.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
            </Select>
          )}
        </Field>
        <Field id="jobRoleId" label={t('role.role')} error={errors.jobRoleId && t('errors.choose')}>
          {(p) => (
            <Select {...p} disabled={!tree.data} value={jobRoleId} onChange={(event) => {
              const id = event.target.value;
              const parent = tree.data?.domains.flatMap((d) => d.specialisations).find((s) => s.jobRoles.some((r) => r.id === id));
              setValue('jobRoleId', id, { shouldValidate: true });
              setValue('specialisationId', parent?.id ?? '');
            }}>
              <option value="">{t('choose')}</option>
              {tree.data?.domains.map((domain) => domain.specialisations.map((s) => (
                <optgroup key={s.id} label={`${domain.name}: ${s.name}`}>
                  {s.jobRoles.map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}
                </optgroup>
              )))}
            </Select>
          )}
        </Field>
        {tree.isError && <Notice tone="error">{t('loadFailed')}</Notice>}
        {custom ? (
          <CustomRole industry={industries.data.find((entry) => entry.id === industryId)} onCreated={async (ids) => {
            await Promise.all([queries.invalidateQueries({ queryKey: ['industries'] }), queries.invalidateQueries({ queryKey: ['industry', ids.industryId] })]);
            await queries.fetchQuery({ queryKey: ['industry', ids.industryId], queryFn: () => api<IndustryTree>(`/v1/catalog/industries/${ids.industryId}`) });
            setValue('industryId', ids.industryId, { shouldValidate: true });
            setValue('specialisationId', ids.specialisationId);
            setValue('jobRoleId', ids.id, { shouldValidate: true });
            setCustom(false);
          }} />
        ) : <Button variant="quiet" className="-ml-2 justify-self-start sm:-ml-3" onClick={() => setCustom(true)}>{t('custom.open')}</Button>}
      </section>

      <section className="grid gap-5">
        <h2 className="text-2xl font-bold">{t('experience.title')}</h2>
        <div className="grid grid-cols-2 gap-4">
          <Field id="years" label={t('experience.years')}>
            {(p) => <Input {...p} type="number" inputMode="numeric" min={0} max={70} value={Math.floor(months / 12)} onChange={(e) => setMonths(e.target.valueAsNumber, months % 12)} />}
          </Field>
          <Field id="months" label={t('experience.months')}>
            {(p) => <Input {...p} type="number" inputMode="numeric" min={0} max={11} value={months % 12} onChange={(e) => setMonths(Math.floor(months / 12), Math.min(11, e.target.valueAsNumber))} />}
          </Field>
        </div>
        <Field id="experienceLevel" label={t('experience.level')} hint={t('experience.levelHint')} error={conflict || errors.experienceLevel ? t('errors.level') : undefined}>
          {(p) => <Select {...p} {...register('experienceLevel')}>{experienceLevels.map((code) => <option key={code} value={code}>{t(`levels.${code}`)}</option>)}</Select>}
        </Field>
        {months > 0 && (
          <>
            <label className="flex items-start gap-3"><input type="checkbox" className="mt-1 size-5 accent-pine" {...register('hasLedPeople')} /><span>{t('experience.led')}</span></label>
            <Field id="responsibilities" label={t('experience.responsibilities')} hint={t('optional')} error={errors.responsibilities && t('errors.long')}>
              {(p) => <Textarea {...p} maxLength={2000} {...register('responsibilities')} />}
            </Field>
          </>
        )}
        <Field id="skills" label={t('experience.skills')} hint={t('experience.skillsHint')} error={errors.skills && t('errors.skills')}>
          {(p) => <Input {...p} value={skills} onChange={(event) => {
            setSkills(event.target.value);
            setValue('skills', [...new Set(event.target.value.split(',').map((s) => s.trim()).filter(Boolean))]);
          }} />}
        </Field>
      </section>

      <section className="grid gap-5">
        <h2 className="text-2xl font-bold">{t('preferences.title')}</h2>
        <Field id="interviewLanguage" label={t('preferences.language')} hint={t('preferences.languageHint')}>
          {(p) => <Select {...p} {...register('interviewLanguage')}>{languages.map((code) => <option key={code} value={code}>{t(`languages.${code}`)}</option>)}</Select>}
        </Field>
        <Field id="country" label={t('preferences.country')}>
          {(p) => <Select {...p} {...register('country')}>{countries.map((code) => <option key={code} value={code}>{new Intl.DisplayNames([locale], { type: 'region' }).of(code)}</option>)}</Select>}
        </Field>
        {!me.onboarded && (
          <div>
            <label className="flex items-start gap-3"><input type="checkbox" className="mt-1 size-5 accent-pine" aria-invalid={Boolean(errors.ageConfirmed)} aria-describedby={errors.ageConfirmed ? 'age-error' : undefined} {...register('ageConfirmed')} /><span>{t('preferences.adult')}</span></label>
            {errors.ageConfirmed && <p id="age-error" className="mt-1 text-sm font-medium text-danger">{t('errors.adult')}</p>}
          </div>
        )}
      </section>
      {save.isError && <Notice tone="error">{save.error instanceof ApiError && save.error.status === 0 ? t('errors.network') : t('errors.save')}</Notice>}
      <Button type="submit" className="justify-self-start px-8" busy={save.isPending}>{t('submit')}</Button>
    </form>
  );
}
