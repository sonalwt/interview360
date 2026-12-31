'use client';
import type { JobDescriptionData, JobDescriptionView } from '@interview360/contracts';
import { useQuery } from '@tanstack/react-query';
import { Check, Minus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useClient } from '../providers';
import { Button } from '../ui';
import { Back, Loaded, reading } from './shared';

function Detail({ job, data }: { job: JobDescriptionView; data: JobDescriptionData }) {
  const t = useTranslations('documents.job');
  const { found = [], missing = [] } = job.match ?? {};
  return (
    <>
      <h1 className="text-4xl font-bold">{job.title}</h1>
      {job.company && <p className="mt-2 text-xl text-muted">{job.company}</p>}
      <Button asChild variant="accent" className="mt-6"><Link href={`/interviews/new?job=${job.id}`}>{t('practise')}</Link></Button>
      <section className="mt-12">
        <h2 className="text-2xl font-bold">{t('matchTitle')}</h2>
        {found.length + missing.length === 0 ? <p className="mt-3 text-muted">{t('noSkills')}</p> : (
          <>
            <p className="mt-2 max-w-[60ch] text-muted">{t('matchNote')}</p>
            <div className="mt-6 grid gap-8 sm:grid-cols-2">
              {([['found', found, Check], ['missing', missing, Minus]] as const).map(([name, skills, Icon]) => (
                <div key={name}>
                  <h3 className="border-b border-line pb-2 text-lg font-semibold">{t(name)}</h3>
                  {skills.length === 0 ? <p className="py-3 text-muted">{t('none')}</p> : <ul className="divide-y divide-line">{skills.map((skill) => <li key={skill} className="flex items-start gap-3 py-3"><Icon aria-hidden className="mt-1 size-4 shrink-0 text-pine" />{skill}</li>)}</ul>}
                </div>
              ))}
            </div>
          </>
        )}
      </section>
      {data.preferredSkills.length > 0 && <section className="mt-10"><h2 className="text-2xl font-bold">{t('preferred')}</h2><p className="mt-3">{data.preferredSkills.join(', ')}</p></section>}
      {data.experience && <section className="mt-10"><h2 className="text-2xl font-bold">{t('experience')}</h2><p className="mt-3">{data.experience}</p></section>}
      {data.responsibilities.length > 0 && <section className="mt-10"><h2 className="text-2xl font-bold">{t('responsibilities')}</h2><ul className="mt-3 list-disc space-y-2 pl-5">{data.responsibilities.map((entry) => <li key={entry}>{entry}</li>)}</ul></section>}
    </>
  );
}

export function JobView({ id }: { id: string }) {
  const { api } = useClient();
  const query = useQuery({ queryKey: ['job', id], queryFn: () => api<JobDescriptionView>(`/v1/job-descriptions/${id}`), staleTime: 0, refetchInterval: ({ state }) => (state.data && reading(state.data.status) ? 2000 : false) });
  return <><Back /><Loaded query={query}>{(job) => job.data && <Detail job={job} data={job.data} />}</Loaded></>;
}
