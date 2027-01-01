'use client';
import { AccountShell } from '@/components/account-shell';
import { Settings } from '@/components/settings';

export default function Page() {
  return <AccountShell>{(me) => <Settings me={me} />}</AccountShell>;
}
