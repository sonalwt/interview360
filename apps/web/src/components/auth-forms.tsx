'use client';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { useClient } from './providers';
import { Button, Field, Input, Notice } from './ui';

const Email = z.object({ email: z.email().max(254) });
const NewPassword = z.object({ password: z.string().min(10).max(128) });
const Login = Email.extend({ password: z.string().min(1) });
const Register = Email.extend(NewPassword.shape).extend({ name: z.string().trim().min(2).max(120), accepted: z.literal(true) });
type AuthFailure = { status: number; code?: string | undefined } | null;

function useFailure() {
  const t = useTranslations('auth');
  return (error: AuthFailure) => {
    if (!error?.status) return t('errors.network');
    if (error.status === 429) return t('errors.tooMany');
    if (error.code === 'EMAIL_NOT_VERIFIED') return t('errors.unverified');
    if (error.status === 401) return t('errors.credentials');
    if (error.code === 'INVALID_TOKEN') return t('errors.expired');
    return t('errors.generic');
  };
}
const offline = () => ({ error: { status: 0 } as AuthFailure });

function GoogleButton() {
  const t = useTranslations('auth');
  const { api, auth, settings } = useClient();
  const { data } = useQuery({ queryKey: ['sign-in-options'], queryFn: () => api<{ google: boolean }>('/v1/sign-in-options'), staleTime: Infinity });
  if (!data?.google) return null;
  return (
    <Button variant="outline" onClick={() => auth.signIn.social({ provider: 'google', callbackURL: `${settings.webUrl}/dashboard` })}>
      {t('google')}
    </Button>
  );
}

export function LoginForm() {
  const t = useTranslations('auth');
  const failure = useFailure();
  const { auth, settings } = useClient();
  const router = useRouter();
  const queries = useQueryClient();
  const [error, setError] = useState('');
  const { register, handleSubmit, formState } = useForm({ resolver: zodResolver(Login) });
  return (
    <>
      <form noValidate className="grid gap-5" onSubmit={handleSubmit(async (values) => {
        setError('');
        const result = await auth.signIn.email({ ...values, callbackURL: `${settings.webUrl}/dashboard` }).catch(offline);
        if (result.error) return setError(failure(result.error));
        queries.clear();
        router.push('/dashboard');
      })}>
        {error && <Notice tone="error">{error}</Notice>}
        <Field id="email" label={t('email')} error={formState.errors.email && t('errors.email')}>
          {(p) => <Input {...p} type="email" autoComplete="email" {...register('email')} />}
        </Field>
        <Field id="password" label={t('password')} error={formState.errors.password && t('errors.passwordMissing')}>
          {(p) => <Input {...p} type="password" autoComplete="current-password" {...register('password')} />}
        </Field>
        <Button type="submit" busy={formState.isSubmitting}>{t('login.submit')}</Button>
      </form>
      <GoogleButton />
      <p className="flex flex-wrap justify-between gap-3 text-pine">
        <Link className="underline underline-offset-4" href="/forgot-password">{t('login.forgot')}</Link>
        <Link className="underline underline-offset-4" href="/register">{t('login.register')}</Link>
      </p>
    </>
  );
}

export function RegisterForm() {
  const t = useTranslations('auth');
  const failure = useFailure();
  const { auth, settings } = useClient();
  const [error, setError] = useState('');
  const [sentTo, setSentTo] = useState('');
  const { register, handleSubmit, formState } = useForm({ resolver: zodResolver(Register) });
  if (sentTo) return <Notice><strong className="block">{t('register.sentTitle')}</strong>{t('register.sent', { email: sentTo })}</Notice>;
  return (
    <>
      <form noValidate className="grid gap-5" onSubmit={handleSubmit(async ({ name, email, password }) => {
        setError('');
        const result = await auth.signUp.email({ name, email, password, callbackURL: `${settings.webUrl}/onboarding` }).catch(offline);
        if (result.error) return setError(failure(result.error));
        setSentTo(email);
      })}>
        {error && <Notice tone="error">{error}</Notice>}
        <Field id="name" label={t('name')} error={formState.errors.name && t('errors.name')}>
          {(p) => <Input {...p} autoComplete="name" {...register('name')} />}
        </Field>
        <Field id="email" label={t('email')} error={formState.errors.email && t('errors.email')}>
          {(p) => <Input {...p} type="email" autoComplete="email" {...register('email')} />}
        </Field>
        <Field id="password" label={t('password')} hint={t('passwordHint')} error={formState.errors.password && t('errors.password')}>
          {(p) => <Input {...p} type="password" autoComplete="new-password" {...register('password')} />}
        </Field>
        <div>
          <label className="flex items-start gap-3">
            <input type="checkbox" className="mt-1 size-5 accent-pine" aria-invalid={Boolean(formState.errors.accepted)} aria-describedby={formState.errors.accepted ? 'accepted-error' : undefined} {...register('accepted')} />
            <span>{t('register.adult')}</span>
          </label>
          {formState.errors.accepted && <p id="accepted-error" className="mt-1 text-sm font-medium text-danger">{t('errors.adult')}</p>}
        </div>
        <p className="text-sm text-muted">{t.rich('register.terms', { terms: (chunks) => <Link href="/terms" className="text-pine underline underline-offset-4">{chunks}</Link>, privacy: (chunks) => <Link href="/privacy" className="text-pine underline underline-offset-4">{chunks}</Link> })}</p>
        <Button type="submit" busy={formState.isSubmitting}>{t('register.submit')}</Button>
      </form>
      <GoogleButton />
      <p><Link className="text-pine underline underline-offset-4" href="/login">{t('register.login')}</Link></p>
    </>
  );
}

export function ForgotForm() {
  const t = useTranslations('auth');
  const failure = useFailure();
  const { auth, settings } = useClient();
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const { register, handleSubmit, formState } = useForm({ resolver: zodResolver(Email) });
  if (sent) return <Notice>{t('forgot.sent')}</Notice>;
  return (
    <form noValidate className="grid gap-5" onSubmit={handleSubmit(async ({ email }) => {
      setError('');
      const result = await auth.requestPasswordReset({ email, redirectTo: `${settings.webUrl}/reset-password` }).catch(offline);
      if (result.error) return setError(failure(result.error));
      setSent(true);
    })}>
      {error && <Notice tone="error">{error}</Notice>}
      <Field id="email" label={t('email')} error={formState.errors.email && t('errors.email')}>
        {(p) => <Input {...p} type="email" autoComplete="email" {...register('email')} />}
      </Field>
      <Button type="submit" busy={formState.isSubmitting}>{t('forgot.submit')}</Button>
    </form>
  );
}

export function ResetForm() {
  const t = useTranslations('auth');
  const failure = useFailure();
  const { auth } = useClient();
  const token = useSearchParams().get('token');
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const { register, handleSubmit, formState } = useForm({ resolver: zodResolver(NewPassword) });
  if (done) return <><Notice>{t('reset.done')}</Notice><Button asChild><Link href="/login">{t('login.submit')}</Link></Button></>;
  if (!token) return <><Notice tone="error">{t('errors.expired')}</Notice><Button asChild><Link href="/forgot-password">{t('reset.again')}</Link></Button></>;
  return (
    <form noValidate className="grid gap-5" onSubmit={handleSubmit(async ({ password }) => {
      setError('');
      const result = await auth.resetPassword({ newPassword: password, token }).catch(offline);
      if (result.error) return setError(failure(result.error));
      setDone(true);
    })}>
      {error && <Notice tone="error">{error}</Notice>}
      <Field id="password" label={t('reset.password')} hint={t('passwordHint')} error={formState.errors.password && t('errors.password')}>
        {(p) => <Input {...p} type="password" autoComplete="new-password" {...register('password')} />}
      </Field>
      <Button type="submit" busy={formState.isSubmitting}>{t('reset.submit')}</Button>
    </form>
  );
}
