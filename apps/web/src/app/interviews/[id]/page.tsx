'use client';
import { useParams } from 'next/navigation';
import { AccountShell } from '@/components/account-shell';
import { Room } from '@/components/interview/room';

export default function Page() {
  const { id } = useParams<{ id: string }>();
  return <AccountShell focus>{() => <Room key={id} id={id} />}</AccountShell>;
}
