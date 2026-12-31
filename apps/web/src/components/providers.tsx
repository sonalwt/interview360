'use client';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { createAuthClient } from 'better-auth/react';
import { ThemeProvider } from 'next-themes';
import { useRouter } from 'next/navigation';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ApiError, request } from '@/lib/api';
import type { ExperienceLevel, Language } from '@interview360/contracts';

export interface PublicSettings { appName: string; apiUrl: string; webUrl: string }
export interface Me {
  id: string; name: string; email: string; role: string; onboarded: boolean;
  profile: null | {
    country: string; uiLanguage: Language; interviewLanguage: Language; skills: string[]; experienceMonths: number;
    experienceLevel: ExperienceLevel; hasLedPeople: boolean; responsibilities: string | null;
    industryId: string | null; specialisationId: string | null; jobRoleId: string | null;
    jobRole: { name: string } | null; industry: { name: string } | null;
  };
}

const makeClient = (settings: PublicSettings) => ({
  settings,
  auth: createAuthClient({ baseURL: settings.apiUrl }),
  api: <T,>(path: string, init?: Parameters<typeof request>[2]) => request<T>(settings.apiUrl, path, init),
});
const Context = createContext<ReturnType<typeof makeClient> | null>(null);

export function Providers({ settings, children }: { settings: PublicSettings; children: ReactNode }) {
  const [queries] = useState(
    () => new QueryClient({
      defaultOptions: {
        queries: { staleTime: 30_000, retry: (count, error) => count < 2 && !(error instanceof ApiError && error.status >= 400 && error.status < 500) },
      },
    }),
  );
  const { appName, apiUrl, webUrl } = settings;
  const client = useMemo(() => makeClient({ appName, apiUrl, webUrl }), [appName, apiUrl, webUrl]);
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      <QueryClientProvider client={queries}>
        <Context.Provider value={client}>{children}</Context.Provider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}

export function useClient() {
  const client = useContext(Context);
  if (!client) throw new Error('useClient must be used inside Providers');
  return client;
}

/** Loads the signed-in person and sends anonymous visitors to sign in. The API enforces access; this only guides. */
export function useMe() {
  const { api } = useClient();
  const router = useRouter();
  const query = useQuery({ queryKey: ['me'], queryFn: () => api<Me>('/v1/me') });
  const anonymous = query.error instanceof ApiError && query.error.status === 401;
  useEffect(() => {
    if (anonymous) router.replace('/login');
  }, [anonymous, router]);
  return { ...query, anonymous };
}
