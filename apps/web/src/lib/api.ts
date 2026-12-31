export class ApiError extends Error {
  constructor(readonly status: number, message: string, readonly issues: { path: string; message: string }[] = [], readonly code?: string) {
    super(message);
  }
}

export async function request<T>(base: string, path: string, init: { method?: string; body?: unknown; timeoutMs?: number } = {}): Promise<T> {
  let response: Response;
  const form = init.body instanceof FormData ? init.body : null;
  try {
    response = await fetch(base + path, {
      method: init.method ?? (init.body === undefined ? 'GET' : 'POST'),
      credentials: 'include',
      signal: AbortSignal.timeout(init.timeoutMs ?? 15_000),
      ...(init.body === undefined ? {} : form ? { body: form } : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(init.body) }),
    });
  } catch {
    throw new ApiError(0, 'network');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(response.status, data?.message ?? 'unknown', data?.issues, data?.code);
  return data as T;
}
