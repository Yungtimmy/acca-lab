/** A pull younger than this, that did not fail, is fresh. Manual refresh no-ops. */
export const FRESH_MS = 18 * 60 * 60 * 1000;

export function isPullFresh(lastPullAt: Date | null, status: string | null, now = new Date()): boolean {
  if (!lastPullAt) return false;
  if (status === "error" || status === "rate_limited") return false;
  return now.getTime() - lastPullAt.getTime() < FRESH_MS;
}

export function readOddsCredits(headers: Headers): { remaining: number | null; used: number | null; last: number | null } {
  const num = (name: string) => {
    const raw = headers.get(name);
    if (!raw) return null;
    const value = Number(raw);
    return Number.isFinite(value) ? value : null;
  };
  return {
    remaining: num("x-requests-remaining"),
    used: num("x-requests-used"),
    last: num("x-requests-last"),
  };
}

export function readFootballRemaining(headers: Headers): { remaining: number | null; limit: number | null } {
  const num = (name: string) => {
    const raw = headers.get(name);
    if (!raw) return null;
    const value = Number(raw);
    return Number.isFinite(value) ? value : null;
  };
  return {
    remaining: num("x-ratelimit-requests-remaining"),
    limit: num("x-ratelimit-requests-limit"),
  };
}

/**
 * One wait, then one retry. A second 429 stops the caller.
 * There is no loop.
 */
export async function fetchWithSingleBackoff(
  input: string,
  init: RequestInit | undefined,
  fetchImpl: typeof fetch,
  sleep: (ms: number) => Promise<void>,
): Promise<{ response: Response; retried: boolean; rateLimited: boolean }> {
  const first = await fetchImpl(input, init);
  if (first.status !== 429) {
    return { response: first, retried: false, rateLimited: false };
  }
  const retryAfter = Number(first.headers.get("retry-after"));
  const wait = Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(retryAfter * 1000, 5000) : 2000;
  await sleep(wait);
  const second = await fetchImpl(input, init);
  return { response: second, retried: true, rateLimited: second.status === 429 };
}
