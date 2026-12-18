import { ApiError } from "./api";

const MAX_POLL_DELAY_MS = 6000;
const POLL_JITTER_MS = 250;

/** Retry only transient failures plus the expected early 404 before DDB is visible. */
export function isRetryableReplayLookup(error: unknown): boolean {
  return error instanceof ApiError && (
    error.code === "run_not_found" ||
    error.status === 0 ||
    error.status === 408 ||
    error.status === 429 ||
    error.status >= 500
  );
}

/** Bounded exponential polling delay with injectable randomness for tests. */
export function replayPollDelay(attempt: number, randomValue = Math.random()): number {
  const safeAttempt = Math.max(0, Math.floor(attempt));
  const safeRandom = Number.isFinite(randomValue) ? Math.min(1, Math.max(0, randomValue)) : 0;
  const baseDelay = Math.min(1000 * 1.6 ** safeAttempt, MAX_POLL_DELAY_MS);
  return Math.floor(baseDelay + safeRandom * POLL_JITTER_MS);
}
