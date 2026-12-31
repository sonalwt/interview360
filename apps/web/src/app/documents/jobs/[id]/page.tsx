'use client';
import { useParams } from 'next/navigation';
import { AccountShell } from '@/components/account-shell';
import { JobView } from '@/components/documents/job-view';

export default function Page() {
  const { id } = useParams<{ id: string }>();
  return <AccountShell>{() => <JobView key={id} id={id} />}</AccountShell>;
}
