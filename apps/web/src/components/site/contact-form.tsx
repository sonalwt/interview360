'use client';
import { ContactInput, contactTopics } from '@interview360/contracts';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useForm } from 'react-hook-form';
import { ApiError } from '@/lib/api';
import { useClient } from '../providers';
import { Button, Field, Input, Notice, Select, Textarea } from '../ui';

export function ContactForm() {
  const t = useTranslations('site.contact');
  const auth = useTranslations('auth');
  const { api } = useClient();
  const { register, handleSubmit, formState: { errors } } = useForm({ resolver: zodResolver(ContactInput), defaultValues: { topic: 'QUESTION' } });
  const send = useMutation({ mutationFn: (input: ContactInput) => api('/v1/contact', { body: input }) });
  if (send.isSuccess) return <Notice>{t('sent')}</Notice>;
  return (
    <form noValidate className="grid gap-5" onSubmit={handleSubmit((input) => send.mutate(input))}>
      <Field id="name" label={auth('name')} error={errors.name && auth('errors.name')}>{(p) => <Input {...p} autoComplete="name" maxLength={120} {...register('name')} />}</Field>
      <Field id="email" label={auth('email')} hint={t('emailHint')} error={errors.email && auth('errors.email')}>{(p) => <Input {...p} type="email" autoComplete="email" {...register('email')} />}</Field>
      <Field id="topic" label={t('topic')}>{(p) => <Select {...p} {...register('topic')}>{contactTopics.map((topic) => <option key={topic} value={topic}>{t(`topics.${topic}`)}</option>)}</Select>}</Field>
      <Field id="message" label={t('message')} hint={t('messageHint')} error={errors.message && t('messageError')}>{(p) => <Textarea {...p} maxLength={4000} className="min-h-40" {...register('message')} />}</Field>
      {send.isError && <Notice tone="error">{send.error instanceof ApiError && send.error.status === 429 ? auth('errors.tooMany') : auth('errors.generic')}</Notice>}
      <Button type="submit" busy={send.isPending} className="justify-self-start px-8">{t('send')}</Button>
    </form>
  );
}
