'use client';
import type { ReportFile } from '@interview360/contracts';
import { useMutation } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { ApiError } from '@/lib/api';
import { useClient } from '../providers';
import { Button, Notice } from '../ui';

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function DownloadReport({ id }: { id: string }) {
  const t = useTranslations('interview');
  const locale = useLocale();
  const { api, settings } = useClient();
  const path = `/v1/interviews/${id}/report/file`;
  const prepare = useMutation({
    mutationFn: async () => {
      let file = await api<ReportFile>(path, { body: { locale } });
      for (let tries = 0; tries < 90 && (file.status === 'PENDING' || file.status === 'PROCESSING'); tries++) {
        await wait(1000);
        file = await api<ReportFile>(path);
      }
      if (file.status !== 'READY') throw new Error('The report file was not prepared');
      window.location.assign(`${settings.apiUrl}${path}/download`);
    },
  });
  return (
    <div className="mt-6 grid justify-items-start gap-3">
      <Button variant="outline" busy={prepare.isPending} onClick={() => prepare.mutate()}><Download aria-hidden className="size-4" />{prepare.isPending ? t('report.preparing') : t('report.download')}</Button>
      {prepare.isError && <Notice tone="error">{prepare.error instanceof ApiError && prepare.error.status === 429 ? t('report.downloadLimit') : t('errors.action')}</Notice>}
    </div>
  );
}
