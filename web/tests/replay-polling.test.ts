import { describe, expect, test } from "vitest";
import { ApiError } from "../lib/api";
import { isRetryableReplayLookup, replayPollDelay } from "../lib/replay-polling";

describe("replay status polling policy", () => {
  test("retries only transient errors and early missing-run responses", () => {
    expect(isRetryableReplayLookup(new ApiError(404, "run_not_found", "not visible yet"))).toBe(true);
    expect(isRetryableReplayLookup(new ApiError(0, "network_error", "offline"))).toBe(true);
    expect(isRetryableReplayLookup(new ApiError(429, "rate_limited", "slow down"))).toBe(true);
    expect(isRetryableReplayLookup(new ApiError(503, "unavailable", "try later"))).toBe(true);
    expect(isRetryableReplayLookup(new ApiError(400, "validation_error", "bad request"))).toBe(false);
    expect(isRetryableReplayLookup(new ApiError(404, "field_not_found", "missing field"))).toBe(false);
    expect(isRetryableReplayLookup(new Error("unexpected"))).toBe(false);
  });

  test("polling delay grows, is jittered and remains bounded", () => {
    expect(replayPollDelay(0, 0)).toBe(1000);
    expect(replayPollDelay(0, 1)).toBe(1250);
    expect(replayPollDelay(1, 0)).toBe(1600);
    expect(replayPollDelay(100, 1)).toBe(6250);
    expect(replayPollDelay(-4, 0)).toBe(1000);
    expect(replayPollDelay(2, Number.NaN)).toBe(2560);
  });
});
