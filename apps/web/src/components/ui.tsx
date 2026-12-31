import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/cn';

const button = cva(
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-control px-5 text-base font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60',
  {
    variants: {
      variant: {
        primary: 'bg-pine text-on-pine hover:bg-pine-strong',
        accent: 'bg-marigold text-on-marigold hover:brightness-95',
        outline: 'border border-field bg-surface text-ink hover:bg-wash',
        quiet: 'shrink-0 whitespace-nowrap px-2 text-pine hover:bg-wash sm:px-3',
      },
    },
    defaultVariants: { variant: 'primary' },
  },
);
type ButtonProps = ComponentProps<'button'> & VariantProps<typeof button> & { asChild?: boolean; busy?: boolean };

export function Button({ className, variant, asChild, busy, disabled, type = 'button', ...props }: ButtonProps) {
  if (asChild) return <Slot className={cn(button({ variant }), className)} {...props} />;
  return <button type={type} className={cn(button({ variant }), className)} disabled={disabled || busy} aria-busy={busy || undefined} {...props} />;
}

const control = 'w-full min-h-11 rounded-control border border-field bg-surface px-3 text-base text-ink aria-invalid:border-danger disabled:opacity-60';
export const Input = ({ className, ...props }: ComponentProps<'input'>) => <input className={cn(control, className)} {...props} />;
export const Select = ({ className, ...props }: ComponentProps<'select'>) => <select className={cn(control, className)} {...props} />;
export const Textarea = ({ className, ...props }: ComponentProps<'textarea'>) => <textarea className={cn(control, 'min-h-28 py-2', className)} {...props} />;

interface FieldProps {
  id: string;
  label: string;
  hint?: string;
  error?: string | undefined;
  children: (props: { id: string; 'aria-invalid': boolean; 'aria-describedby': string | undefined }) => ReactNode;
}
export function Field({ id, label, hint, error, children }: FieldProps) {
  const described = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined;
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="font-medium">{label}</label>
      {hint && <p id={`${id}-hint`} className="text-sm text-muted">{hint}</p>}
      {children({ id, 'aria-invalid': Boolean(error), 'aria-describedby': described })}
      {error && <p id={`${id}-error`} className="text-sm font-medium text-danger">{error}</p>}
    </div>
  );
}

export function Notice({ tone = 'info', children }: { tone?: 'info' | 'error'; children: ReactNode }) {
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={cn('rounded-control px-4 py-3', tone === 'error' ? 'bg-danger-wash text-danger' : 'bg-wash text-ink')}>
      {children}
    </div>
  );
}

export const Skeleton = ({ className }: { className?: string }) => <div aria-hidden className={cn('animate-pulse rounded-control bg-wash', className)} />;
