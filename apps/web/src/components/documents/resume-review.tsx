'use client';
import { ResumeData, type ResumeView } from '@interview360/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { type ReactNode, useState } from 'react';
import { useClient } from '../providers';
import { Button, Field, Input, Notice, Textarea } from '../ui';
import { Back, Loaded, reading, useErrorText, useOptions } from './shared';

type Row = Record<string, string>;
const sections = {
  education: ['qualification', 'institution', 'year'],
  experience: ['jobTitle', 'organisation', 'period', 'description'],
  projects: ['name', 'description'],
} as const;
type Section = keyof typeof sections;
const lists = ['skills', 'certifications', 'achievements'] as const;
const limits: Record<string, number> = { year: 40, period: 80, description: 1500 };

const lines = (text: string) => [...new Set(text.split('\n').map((line) => line.trim()).filter(Boolean))];
const toRows = (data: ResumeData) => ({
  education: data.education.map(({ qualification, institution, year }): Row => ({ qualification, institution: institution ?? '', year: year ?? '' })),
  experience: data.experience.map(({ title, organisation, period, description }): Row => ({ jobTitle: title, organisation: organisation ?? '', period: period ?? '', description })),
  projects: data.projects.map(({ name, description }): Row => ({ name, description })),
});
/** Rows left completely blank are dropped. A row with only its first field missing stays, so the check reports it. */
const filled = (rows: Row[]) => rows.filter((row) => Object.values(row).some((value) => value.trim()));

function Rows({ section, rows, onChange, empty }: { section: Section; rows: Row[]; onChange: (rows: Row[]) => void; empty?: ReactNode }) {
  const t = useTranslations('documents.review');
  const change = (index: number, field: string, value: string) => onChange(rows.map((row, at) => (at === index ? { ...row, [field]: value } : row)));
  return (
    <section className="grid gap-5">
      <h2 className="text-2xl font-bold">{t(section)}</h2>
      {rows.length === 0 && empty}
      {rows.map((row, index) => (
        <fieldset key={index} className="border-l-4 border-line pl-5">
          <legend className="sr-only">{t('entry', { section: t(section), number: index + 1 })}</legend>
          <div className="grid gap-4 sm:grid-cols-2">
            {sections[section].map((field, at) => (
              <div key={field} className={at === 0 || field === 'description' ? 'sm:col-span-2' : ''}>
                <Field id={`${section}-${index}-${field}`} label={t(field)}>
                  {(p) => field === 'description'
                    ? <Textarea {...p} maxLength={1500} value={row[field]} onChange={(event) => change(index, field, event.target.value)} />
                    : <Input {...p} maxLength={limits[field] ?? 160} value={row[field]} onChange={(event) => change(index, field, event.target.value)} />}
                </Field>
              </div>
            ))}
          </div>
          <Button variant="quiet" className="-ml-2 mt-2 sm:-ml-3" aria-label={`${t('removeItem')}: ${t('entry', { section: t(section), number: index + 1 })}`} onClick={() => onChange(rows.filter((_, at) => at !== index))}>{t('removeItem')}</Button>
        </fieldset>
      ))}
      <Button variant="outline" className="justify-self-start" aria-label={`${t('add')}: ${t(section)}`} onClick={() => onChange([...rows, Object.fromEntries(sections[section].map((field) => [field, '']))])}>{t('add')}</Button>
    </section>
  );
}

function Form({ resume, data }: { resume: ResumeView; data: ResumeData }) {
  const t = useTranslations('documents');
  const { api } = useClient();
  const queries = useQueryClient();
  const errorText = useErrorText();
  const simulated = useOptions().data?.simulated;
  const [rows, setRows] = useState(() => toRows(data));
  const [texts, setTexts] = useState(() => Object.fromEntries(lists.map((name) => [name, data[name].join('\n')])) as Record<(typeof lists)[number], string>);
  const [error, setError] = useState<string>();
  const save = useMutation({
    mutationFn: (body: ResumeData) => api<ResumeView>(`/v1/resumes/${resume.id}`, { method: 'PUT', body }),
    onSuccess: (view) => {
      queries.setQueryData(['resume', resume.id], view);
      return queries.invalidateQueries({ queryKey: ['resumes'] });
    },
    onError: (failure) => setError(errorText(failure)),
  });
  const edited = () => { setError(undefined); save.reset(); };
  const setSection = (section: Section) => (next: Row[]) => { setRows((previous) => ({ ...previous, [section]: next })); edited(); };
  const submit = () => {
    const result = ResumeData.safeParse({
      education: filled(rows.education).map((row) => ({ qualification: row.qualification, institution: row.institution?.trim() || null, year: row.year?.trim() || null })),
      experience: filled(rows.experience).map((row) => ({ title: row.jobTitle, organisation: row.organisation?.trim() || null, period: row.period?.trim() || null, description: row.description })),
      projects: filled(rows.projects),
      ...Object.fromEntries(lists.map((name) => [name, lines(texts[name])])),
    });
    if (!result.success) return setError(t('errors.fields'));
    setError(undefined);
    save.mutate(result.data);
  };
  return (
    <>
      <h1 className="text-4xl font-bold">{t('review.title')}</h1>
      <p className="mt-2 font-medium [overflow-wrap:anywhere]">{resume.fileName}</p>
      <p className="mb-6 mt-3 max-w-[60ch] text-muted">{t('review.intro')}</p>
      {simulated && <Notice>{t('review.simulated')}</Notice>}
      <form noValidate className="mt-10 grid gap-12" onSubmit={(event) => { event.preventDefault(); submit(); }}>
        <Rows section="education" rows={rows.education} onChange={setSection('education')} />
        <Rows section="experience" rows={rows.experience} onChange={setSection('experience')} empty={<p className="text-muted">{t('review.noExperience')}</p>} />
        <Rows section="projects" rows={rows.projects} onChange={setSection('projects')} />
        <section className="grid gap-5">
          <h2 className="text-2xl font-bold">{t('review.other')}</h2>
          {lists.map((name) => <Field key={name} id={name} label={t(`review.${name}`)} hint={t('review.perLine')}>{(p) => <Textarea {...p} value={texts[name]} onChange={(event) => { setTexts((previous) => ({ ...previous, [name]: event.target.value })); edited(); }} />}</Field>)}
        </section>
        <div className="grid justify-items-start gap-4 border-t border-line pt-6">
          {error && <Notice tone="error">{error}</Notice>}
          {save.isSuccess && <Notice>{t('review.saved')}</Notice>}
          <div className="flex flex-wrap gap-3">
            <Button type="submit" busy={save.isPending} className="px-8">{t('review.confirm')}</Button>
            {save.isSuccess && <Button asChild variant="accent"><Link href={`/interviews/new?resume=${resume.id}`}>{t('review.practise')}</Link></Button>}
          </div>
        </div>
      </form>
    </>
  );
}

export function ResumeReview({ id }: { id: string }) {
  const { api } = useClient();
  // Reloading on focus would not lose edits, but it would compete with them, so it is off.
  const query = useQuery({ queryKey: ['resume', id], queryFn: () => api<ResumeView>(`/v1/resumes/${id}`), refetchOnWindowFocus: false, refetchInterval: ({ state }) => (state.data && reading(state.data.status) ? 2000 : false) });
  return <><Back /><Loaded query={query}>{(resume) => resume.data && <Form resume={resume} data={resume.data} />}</Loaded></>;
}
