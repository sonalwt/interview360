import type { InterviewSummary } from '@interview360/contracts';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';

export function InterviewList({ items }: { items: InterviewSummary[] }) {
  const t = useTranslations('interview');
  const locale = useLocale();
  const date = new Intl.DateTimeFormat(`${locale}-IN`, { dateStyle: 'medium', timeStyle: 'short' });
  return (
    <ul className="divide-y divide-line border-y border-line">
      {items.map((item) => (
        <li key={item.id}>
          <Link href={`/interviews/${item.id}`} className="grid gap-1 py-4 hover:bg-wash sm:grid-cols-[1fr_auto] sm:items-baseline sm:gap-6">
            <span><span className="text-lg font-semibold">{item.roleTitle}</span><span className="block text-muted">{[t(`types.${item.type}`), t('setup.minutes', { count: item.durationMinutes }), ...(item.simulated ? [t('history.simulated')] : [])].join(' · ')}</span></span>
            <span className="text-muted sm:text-right"><span className="font-medium text-ink">{t(`status.${item.status}`)}</span><time dateTime={item.createdAt} className="block text-sm">{date.format(new Date(item.createdAt))}</time></span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
