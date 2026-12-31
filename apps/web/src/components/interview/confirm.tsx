'use client';
import { useEffect, useId, useRef } from 'react';
import { Button, Notice } from '../ui';

interface ConfirmProps { open: boolean; title: string; text: string; confirm: string; cancel: string; error?: string | undefined; busy: boolean; onConfirm: () => void; onClose: () => void }

export function Confirm({ open, title, text, confirm, cancel, error, busy, onConfirm, onClose }: ConfirmProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    if (open) dialog.current?.showModal();
    else dialog.current?.close();
  }, [open]);
  return (
    <dialog ref={dialog} aria-labelledby={`${id}-title`} aria-describedby={`${id}-text`} onClose={onClose} className="m-auto w-[min(28rem,calc(100vw-2.5rem))] rounded-control border border-line bg-surface p-6 text-ink backdrop:bg-black/50">
      <h2 id={`${id}-title`} className="text-2xl font-bold">{title}</h2>
      <p id={`${id}-text`} className="mt-2 text-muted">{text}</p>
      {error && <div className="mt-4"><Notice tone="error">{error}</Notice></div>}
      <div className="mt-6 flex flex-wrap gap-3">
        <Button busy={busy} onClick={onConfirm}>{confirm}</Button>
        <Button variant="outline" disabled={busy} onClick={onClose}>{cancel}</Button>
      </div>
    </dialog>
  );
}
