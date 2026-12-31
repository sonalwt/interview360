'use client';
import type { InterviewView } from '@interview360/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { ApiError } from '@/lib/api';
import { useClient } from '../providers';

const HEARTBEAT_MS = 15_000;
interface Draft { questionId: string; clientId: string; text: string }

const draftKey = (id: string) => `interview-draft:${id}`;
function loadDraft(id: string, questionId: string): Draft {
  try {
    const saved = JSON.parse(sessionStorage.getItem(draftKey(id)) ?? 'null') as Draft | null;
    if (saved?.questionId === questionId) return saved;
  } catch {
    // An unreadable draft is replaced with an empty one.
  }
  return { questionId, clientId: crypto.randomUUID(), text: '' };
}
function storeDraft(id: string, draft: Draft | null) {
  try {
    if (draft) sessionStorage.setItem(draftKey(id), JSON.stringify(draft));
    else sessionStorage.removeItem(draftKey(id));
  } catch {
    // Storage can be blocked or full. The answer stays in memory.
  }
}

export function useInterview(id: string) {
  const { api } = useClient();
  const queries = useQueryClient();
  const key = ['interview', id];
  const path = `/v1/interviews/${id}`;
  const query = useQuery({ queryKey: key, queryFn: () => api<InterviewView>(path), refetchOnWindowFocus: false, refetchInterval: ({ state }) => (state.data?.status === 'EVALUATING' ? 3_000 : false) });
  const update = (view: InterviewView) => {
    queries.setQueryData(key, view);
    void queries.invalidateQueries({ queryKey: ['interviews'] });
  };
  const start = useMutation({ mutationFn: () => api<InterviewView>(`${path}/start`, { body: {}, timeoutMs: 150_000 }), onSuccess: update });
  const end = useMutation({ mutationFn: () => api<InterviewView>(`${path}/end`, { body: {} }), onSuccess: update });
  const evaluate = useMutation({ mutationFn: () => api<InterviewView>(`${path}/evaluate`, { body: {} }), onSuccess: update });
  const remove = useMutation({
    mutationFn: () => api(path, { method: 'DELETE' }),
    onSuccess: () => {
      storeDraft(id, null);
      return queries.invalidateQueries({ queryKey: ['interviews'] });
    },
  });
  return { query, start, end, evaluate, remove, update };
}

/** Keeps the unsent answer across reloads. Its id stays the same on every retry, so the server counts it once. */
export function useAnswer(view: InterviewView & { questionId: string }, update: (view: InterviewView) => void) {
  const { api } = useClient();
  const queries = useQueryClient();
  const [draft, setDraft] = useState(() => loadDraft(view.id, view.questionId));
  const shownAt = useRef(0);
  useEffect(() => {
    shownAt.current = Date.now();
  }, []);
  const write = (text: string) => {
    const next = { ...draft, text };
    setDraft(next);
    storeDraft(view.id, next);
  };
  const send = useMutation({
    mutationFn: (text: string) =>
      api<InterviewView>(`/v1/interviews/${view.id}/answers`, {
        timeoutMs: 60_000,
        body: { questionId: draft.questionId, clientId: draft.clientId, text, durationMs: Math.min(3_600_000, Date.now() - shownAt.current) },
      }),
    // The first attempt may still be running after a dropped connection, so wait for it instead of failing.
    retry: (count, error) => count < 15 && error instanceof ApiError && error.code === 'BUSY',
    retryDelay: 2_000,
    onSuccess: (next) => {
      storeDraft(view.id, null);
      update(next);
    },
    onError: (error) => {
      if (error instanceof ApiError && error.code === 'STALE_QUESTION') void queries.invalidateQueries({ queryKey: ['interview', view.id] });
    },
  });
  return { text: draft.text, write, send };
}

/** Runs the visible clock and reports activity. The server's figure is the one that counts. */
export function useClock(view: InterviewView) {
  const { api } = useClient();
  const queries = useQueryClient();
  const running = view.status === 'IN_PROGRESS';
  const [elapsed, setElapsed] = useState(view.elapsedSeconds);
  const [online, setOnline] = useState(true);
  const [synced, setSynced] = useState(view.elapsedSeconds);
  if (synced !== view.elapsedSeconds) {
    setSynced(view.elapsedSeconds);
    setElapsed(view.elapsedSeconds);
  }
  useEffect(() => {
    if (!running || !online) return;
    const timer = setInterval(() => setElapsed((value) => value + 1), 1_000);
    return () => clearInterval(timer);
  }, [running, online]);
  useEffect(() => {
    if (!running) return;
    let active = true;
    const beat = async () => {
      try {
        const { elapsedSeconds } = await api<{ elapsedSeconds: number }>(`/v1/interviews/${view.id}/heartbeat`, { body: {} });
        if (!active) return;
        setElapsed(elapsedSeconds);
        setOnline(true);
      } catch (error) {
        if (!active) return;
        if (error instanceof ApiError && error.status === 0) setOnline(false);
        if (error instanceof ApiError && error.status === 409) void queries.invalidateQueries({ queryKey: ['interview', view.id] });
      }
    };
    const lost = () => setOnline(false);
    void beat();
    const timer = setInterval(beat, HEARTBEAT_MS);
    window.addEventListener('online', beat);
    window.addEventListener('offline', lost);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener('online', beat);
      window.removeEventListener('offline', lost);
    };
  }, [api, queries, running, view.id]);
  return { remaining: Math.max(0, view.durationMinutes * 60 - elapsed), online };
}
