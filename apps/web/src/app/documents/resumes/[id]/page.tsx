'use client';
import { useParams } from 'next/navigation';
import { AccountShell } from '@/components/account-shell';
import { ResumeReview } from '@/components/documents/resume-review';

export default function Page() {
  const { id } = useParams<{ id: string }>();
  return <AccountShell>{() => <ResumeReview key={id} id={id} />}</AccountShell>;
}
