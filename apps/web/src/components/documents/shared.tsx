'use client';
import { AI_POLICY_VERSION, type DocumentStatus, type InterviewOptions, MAX_UPLOAD_BYTES } from '@interview360/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { type ReactNode, useState } from 'react';
import { ApiError } from '@/lib/api';
import { Confirm } from '../interview/confirm';
import { useClient } from '../providers';
import { Button, Notice, Skeleton } from '../ui';

export const reading = (status: DocumentStatus) => status === 'PENDING' || status === 'PROCESSING';
export const ACCEPT = '.pdf,.docx';
export const tooLarge = (file: File) => file.size > MAX_UPLOAD_BYTES;

export function useErrorText() {
  const t = useTranslations('documents.errors');
  return (error: unknown) => {
    if (!(error instanceof ApiError)) return t('generic');
    if (error.status === 413) return t('tooLarge');
    if (error.status === 429) return t('tooMany');
    if (error.code === 'WRONG_TYPE' || error.code === 'LIMIT') return t(error.code);
    return t('generic');
  };
}

export const useOptions = () => {
  const { api } = useClient();
  return useQuery({ queryKey: ['interview-options'], queryFn: () => api<InterviewOptions>('/v1/interviews/options') });
};

/** Records consent the first time a document is added. */
export function useGrant() {
  const { api } = useClient();
  const queries = useQueryClient();
  return async () => {
    await api('/v1/consents', { body: { type: 'AI_PROCESSING', policyVersion: AI_POLICY_VERSION, granted: true } });
    await queries.invalidateQueries({ queryKey: ['interview-options'] });
  };
}

export function Remove({ path, onDone }: { path: string; onDone: () => void }) {
  const t = useTranslations('documents');
  const { api } = useClient();
  const [open, setOpen] = useState(false);
  const remove = useMutation({ mutationFn: () => api(path, { method: 'DELETE' }), onSuccess: () => { setOpen(false); onDone(); } });
  return (
    <>
      <Button variant="quiet" onClick={() => { remove.reset(); setOpen(true); }}>{t('remove')}</Button>
      <Confirm open={open} title={t('removeTitle')} text={t('removeText')} confirm={t('remove')} cancel={t('keep')} error={remove.isError ? t('errors.generic') : undefined} busy={remove.isPending} onConfirm={() => remove.mutate()} onClose={() => setOpen(false)} />
    </>
  );
}

export const Back = () => <Link href="/documents" className="mb-6 inline-flex min-h-11 items-center gap-2 font-medium text-pine"><ArrowLeft aria-hidden className="size-4" />{useTranslations('documents')('back')}</Link>;

/** Shows loading, missing and failed states until the document itself can be shown. */
export function Loaded<T extends { status: DocumentStatus; error: string | null }>({ query, children }: { query: { data: T | undefined; error: unknown; refetch: () => unknown }; children: (value: T) => ReactNode }) {
  const t = useTranslations();
  const { data, error } = query;
  if (data && reading(data.status)) return <Notice>{t('documents.status.reading')}</Notice>;
  if (data?.status === 'FAILED') return <Notice tone="error">{t(`documents.failed.${(data.error ?? 'UNAVAILABLE') as 'UNAVAILABLE'}`)}</Notice>;
  if (data) return children(data);
  if (!error) return <Skeleton className="h-96" />;
  if (error instanceof ApiError && error.status < 500 && error.status >= 400) return <Notice tone="error">{t('documents.errors.missing')}</Notice>;
  return <div className="grid justify-items-start gap-4"><Notice tone="error">{t('interview.errors.load')}</Notice><Button variant="outline" onClick={() => query.refetch()}>{t('interview.errors.retry')}</Button></div>;
}
