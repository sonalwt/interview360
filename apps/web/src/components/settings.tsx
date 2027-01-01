'use client';
import { AI_POLICY_VERSION, type InterviewOptions } from '@interview360/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { type ReactNode, useState } from 'react';
import { ApiError } from '@/lib/api';
import { Confirm } from './interview/confirm';
import { type Me, useClient } from './providers';
import { Button, Field, Input, Notice } from './ui';

const Section = ({ title, children }: { title: string; children: ReactNode }) => <section className="grid justify-items-start gap-4 border-t border-line py-8"><h2 className="text-2xl font-bold">{title}</h2>{children}</section>;

function useMessage() {
  const t = useTranslations('settings');
  return (error: unknown) => {
    const { status, code } = (error ?? {}) as { status?: number; code?: string };
    if (status === 429) return t('errors.tooMany');
    if (code === 'INVALID_PASSWORD') return t('errors.password');
    if (code === 'LAST_ADMIN') return t('errors.lastAdmin');
    return t('errors.generic');
  };
}

function Password() {
  const t = useTranslations('settings.password');
  const auth = useTranslations('auth');
  const message = useMessage();
  const { auth: client } = useClient();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const accounts = useQuery({ queryKey: ['accounts'], queryFn: async () => (await client.listAccounts()).data ?? [] });
  const change = useMutation({
    mutationFn: async () => {
      const { error } = await client.changePassword({ currentPassword: current, newPassword: next, revokeOtherSessions: true });
      if (error) throw error;
    },
    onSuccess: () => { setCurrent(''); setNext(''); },
  });
  if (!accounts.data?.some((account) => account.providerId === 'credential')) return null;
  return (
    <Section title={t('title')}>
      <p className="text-muted">{t('intro')}</p>
      <form className="grid w-full max-w-md gap-4" onSubmit={(event) => { event.preventDefault(); change.mutate(); }}>
        <Field id="current-password" label={t('current')}>{(p) => <Input {...p} type="password" autoComplete="current-password" value={current} onChange={(event) => setCurrent(event.target.value)} />}</Field>
        <Field id="new-password" label={t('next')} hint={auth('passwordHint')}>{(p) => <Input {...p} type="password" autoComplete="new-password" minLength={10} maxLength={128} value={next} onChange={(event) => setNext(event.target.value)} />}</Field>
        {change.isError && <Notice tone="error">{message(change.error)}</Notice>}
        {change.isSuccess && <Notice>{t('done')}</Notice>}
        <Button type="submit" variant="outline" className="justify-self-start" disabled={!current || next.length < 10} busy={change.isPending}>{t('submit')}</Button>
      </form>
    </Section>
  );
}

export function Settings({ me }: { me: Me }) {
  const t = useTranslations('settings');
  const consentText = useTranslations('interview.setup')('consent');
  const message = useMessage();
  const { api, settings } = useClient();
  const queries = useQueryClient();
  const [asking, setAsking] = useState(false);
  const options = useQuery({ queryKey: ['interview-options'], queryFn: () => api<InterviewOptions>('/v1/interviews/options') });
  const consent = useMutation({
    mutationFn: (granted: boolean) => api('/v1/consents', { body: { type: 'AI_PROCESSING', policyVersion: AI_POLICY_VERSION, granted } }),
    onSuccess: () => queries.invalidateQueries({ queryKey: ['interview-options'] }),
  });
  const download = useMutation({
    mutationFn: async () => {
      const response = await fetch(`${settings.apiUrl}/v1/me/export`, { credentials: 'include', signal: AbortSignal.timeout(60_000) });
      if (!response.ok) throw new ApiError(response.status, 'export');
      const url = URL.createObjectURL(await response.blob());
      const link = Object.assign(document.createElement('a'), { href: url, download: 'my-data.json' });
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    },
  });
  const remove = useMutation({ mutationFn: () => api('/v1/me/deletion', { method: 'POST' }), onSuccess: () => setAsking(false) });
  return (
    <>
      <h1 className="mb-8 text-4xl font-bold">{t('title')}</h1>
      <Section title={t('account')}>
        <p><span className="font-medium">{me.name}</span><span className="block text-muted [overflow-wrap:anywhere]">{me.email}</span></p>
        <Button asChild variant="outline"><Link href="/onboarding">{t('profile')}</Link></Button>
      </Section>
      <Password />
      <Section title={t('ai.title')}>
        <p className="max-w-[62ch] text-muted">{consentText}</p>
        {options.data && <p role="status" className="font-medium">{t(options.data.consented ? 'ai.on' : 'ai.off')}</p>}
        {consent.isError && <Notice tone="error">{message(consent.error)}</Notice>}
        {options.data && <Button variant="outline" busy={consent.isPending} onClick={() => consent.mutate(!options.data.consented)}>{t(options.data.consented ? 'ai.withdraw' : 'ai.agree')}</Button>}
      </Section>
      <Section title={t('export.title')}>
        <p className="max-w-[62ch] text-muted">{t('export.text')}</p>
        {download.isError && <Notice tone="error">{message(download.error)}</Notice>}
        <Button variant="outline" busy={download.isPending} onClick={() => download.mutate()}>{t('export.submit')}</Button>
      </Section>
      <Section title={t('delete.title')}>
        <p className="max-w-[62ch] text-muted">{t('delete.text')}</p>
        {remove.isSuccess ? <Notice>{t('delete.sent', { email: me.email })}</Notice> : <Button variant="outline" className="border-danger text-danger" onClick={() => { remove.reset(); setAsking(true); }}>{t('delete.submit')}</Button>}
        <Confirm open={asking} title={t('delete.confirm')} text={t('delete.confirmText')} confirm={t('delete.send')} cancel={t('delete.keep')} error={remove.isError ? message(remove.error) : undefined} busy={remove.isPending} onConfirm={() => remove.mutate()} onClose={() => setAsking(false)} />
      </Section>
    </>
  );
}

export function ConfirmDeletion() {
  const t = useTranslations('settings.delete');
  const message = useMessage();
  const { api } = useClient();
  const queries = useQueryClient();
  // The token is in the fragment, so it never reaches a server log.
  const remove = useMutation({
    mutationFn: () => api('/v1/account-deletion', { body: { token: window.location.hash.slice(1) || 'missing-token' } }),
    onSuccess: () => { queries.clear(); window.history.replaceState(null, '', window.location.pathname); },
  });
  if (remove.isSuccess) return <><Notice>{t('done')}</Notice><Button asChild variant="outline"><Link href="/">{t('home')}</Link></Button></>;
  return (
    <>
      {remove.isError && <Notice tone="error">{remove.error instanceof ApiError && remove.error.status === 400 ? t('expired') : message(remove.error)}</Notice>}
      <Button busy={remove.isPending} onClick={() => remove.mutate()}>{t('final')}</Button>
      <Button asChild variant="outline"><Link href="/dashboard">{t('keep')}</Link></Button>
    </>
  );
}
