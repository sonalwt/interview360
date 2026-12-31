import type { ReactNode } from 'react';
import { Header } from './header';

export function AuthPage({ title, intro, children }: { title: string; intro?: string; children: ReactNode }) {
  return (
    <>
      <Header />
      <main id="main" className="mx-auto w-full max-w-md px-5 py-12 sm:py-20">
        <h1 className="text-4xl font-bold">{title}</h1>
        {intro && <p className="mt-3 text-muted">{intro}</p>}
        <div className="mt-8 grid gap-6">{children}</div>
      </main>
    </>
  );
}
