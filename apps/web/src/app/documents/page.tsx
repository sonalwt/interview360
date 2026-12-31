'use client';
import { AccountShell } from '@/components/account-shell';
import { Library } from '@/components/documents/library';

export default function Page() {
  return <AccountShell>{() => <Library />}</AccountShell>;
}
