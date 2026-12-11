// Shared HTTP helpers: one User-Agent and a per-request timeout for every source.
export const USER_AGENT = "surf-archive/1.0 (personal, non-commercial)";
export const REQUEST_TIMEOUT_MS = 20_000;

export type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;

export function fetchWithTimeout(fetchFn: FetchFn, url: string, init: RequestInit = {}, ms = REQUEST_TIMEOUT_MS): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("User-Agent", USER_AGENT);
  return fetchFn(url, { ...init, headers, signal: AbortSignal.timeout(ms) });
}

export function errorMessage(err: unknown): string {
  if (err instanceof Error) {
    if (err.name === "TimeoutError") return "timed out";
    const cause = (err as Error & { cause?: unknown }).cause;
    return cause instanceof Error ? `${err.message}: ${cause.message}` : err.message;
  }
  return String(err);
}
