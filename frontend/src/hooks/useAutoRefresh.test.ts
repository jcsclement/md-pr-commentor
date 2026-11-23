// Unit tests: AutoRefreshScheduler (WO-008-3, AC-7, AC-8) — fake timers only, never the real clock.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../api";
import { AUTO_REFRESH_INTERVAL, AutoRefreshScheduler, type AutoRefreshEnv } from "./useAutoRefresh";

function makeEnv(): { env: AutoRefreshEnv; triggerVisibility: (hidden: boolean) => void } {
  const handlers: Array<() => void> = [];
  let hidden = false;
  const env: AutoRefreshEnv = {
    isHidden: () => hidden,
    onVisibilityChange: (handler) => {
      handlers.push(handler);
      return () => {
        const i = handlers.indexOf(handler);
        if (i >= 0) handlers.splice(i, 1);
      };
    },
  };
  return {
    env,
    triggerVisibility: (isHidden: boolean) => {
      hidden = isHidden;
      handlers.forEach((h) => h());
    },
  };
}

describe("AutoRefreshScheduler (AC-7, AC-8)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("AC-7: calls refresh after the interval elapses", async () => {
    const { env } = makeEnv();
    const refresh = vi.fn().mockResolvedValue(undefined);
    const scheduler = new AutoRefreshScheduler(refresh, AUTO_REFRESH_INTERVAL, env, vi.fn(), vi.fn());
    scheduler.start();

    expect(refresh).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(AUTO_REFRESH_INTERVAL);
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("AC-7: does not start a second refresh while one is still running", async () => {
    const { env } = makeEnv();
    let resolveFirst!: () => void;
    const firstProm = new Promise<void>((res) => { resolveFirst = res; });
    const refresh = vi.fn()
      .mockReturnValueOnce(firstProm)
      .mockResolvedValue(undefined);
    const scheduler = new AutoRefreshScheduler(refresh, AUTO_REFRESH_INTERVAL, env, vi.fn(), vi.fn());
    scheduler.start();

    // First timer fires; refresh is in-flight
    await vi.advanceTimersByTimeAsync(AUTO_REFRESH_INTERVAL);
    expect(refresh).toHaveBeenCalledOnce();

    // Another full interval while first is still pending
    await vi.advanceTimersByTimeAsync(AUTO_REFRESH_INTERVAL);
    expect(refresh).toHaveBeenCalledOnce();

    // Resolve first; next schedule starts
    resolveFirst();
    await vi.advanceTimersByTimeAsync(AUTO_REFRESH_INTERVAL);
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("AC-7: pauses timer while tab is hidden, calls refresh immediately on return", async () => {
    const { env, triggerVisibility } = makeEnv();
    const refresh = vi.fn().mockResolvedValue(undefined);
    const scheduler = new AutoRefreshScheduler(refresh, AUTO_REFRESH_INTERVAL, env, vi.fn(), vi.fn());
    scheduler.start();

    // Hide tab — timer cleared
    triggerVisibility(true);
    await vi.advanceTimersByTimeAsync(AUTO_REFRESH_INTERVAL);
    expect(refresh).not.toHaveBeenCalled();

    // Show tab — immediate refresh before next scheduled tick
    triggerVisibility(false);
    await vi.advanceTimersByTimeAsync(0);
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("AC-7: resumes 60 s schedule after returning from hidden", async () => {
    const { env, triggerVisibility } = makeEnv();
    const refresh = vi.fn().mockResolvedValue(undefined);
    const scheduler = new AutoRefreshScheduler(refresh, AUTO_REFRESH_INTERVAL, env, vi.fn(), vi.fn());
    scheduler.start();

    triggerVisibility(true);
    triggerVisibility(false); // immediate refresh
    await vi.advanceTimersByTimeAsync(0);
    expect(refresh).toHaveBeenCalledOnce();

    // Another full interval → second scheduled refresh
    await vi.advanceTimersByTimeAsync(AUTO_REFRESH_INTERVAL);
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("AC-8: stops polling and calls onPause after 429", async () => {
    const { env } = makeEnv();
    const error = new ApiError(429, "rate_limited", "API rate limit exceeded.");
    const refresh = vi.fn().mockRejectedValue(error);
    const onPause = vi.fn();
    const scheduler = new AutoRefreshScheduler(refresh, AUTO_REFRESH_INTERVAL, env, onPause, vi.fn());
    scheduler.start();

    await vi.advanceTimersByTimeAsync(AUTO_REFRESH_INTERVAL);
    expect(onPause).toHaveBeenCalledWith("API rate limit exceeded.");

    // Further time passes: no more refreshes
    await vi.advanceTimersByTimeAsync(AUTO_REFRESH_INTERVAL * 3);
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("AC-8: stops polling after 403", async () => {
    const { env } = makeEnv();
    const error = new ApiError(403, "forbidden", "Forbidden.");
    const refresh = vi.fn().mockRejectedValue(error);
    const onPause = vi.fn();
    const scheduler = new AutoRefreshScheduler(refresh, AUTO_REFRESH_INTERVAL, env, onPause, vi.fn());
    scheduler.start();

    await vi.advanceTimersByTimeAsync(AUTO_REFRESH_INTERVAL);
    expect(onPause).toHaveBeenCalledWith("Forbidden.");
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("AC-8: Resume calls onUnpause, refreshes once, then restarts the schedule", async () => {
    const { env } = makeEnv();
    const error = new ApiError(429, "rate_limited", "API rate limit exceeded.");
    let callCount = 0;
    const refresh = vi.fn().mockImplementation(() => {
      callCount++;
      if (callCount === 1) return Promise.reject(error);
      return Promise.resolve();
    });
    const onPause = vi.fn();
    const onUnpause = vi.fn();
    const scheduler = new AutoRefreshScheduler(refresh, AUTO_REFRESH_INTERVAL, env, onPause, onUnpause);
    scheduler.start();

    await vi.advanceTimersByTimeAsync(AUTO_REFRESH_INTERVAL);
    expect(onPause).toHaveBeenCalledOnce();
    expect(refresh).toHaveBeenCalledOnce();

    scheduler.resume();
    await vi.advanceTimersByTimeAsync(0);

    expect(onUnpause).toHaveBeenCalledOnce();
    expect(refresh).toHaveBeenCalledTimes(2);

    // Polling has restarted: another 60 s → third call
    await vi.advanceTimersByTimeAsync(AUTO_REFRESH_INTERVAL);
    expect(refresh).toHaveBeenCalledTimes(3);
  });

  it("AC-7: destroy stops all timers", async () => {
    const { env } = makeEnv();
    const refresh = vi.fn().mockResolvedValue(undefined);
    const scheduler = new AutoRefreshScheduler(refresh, AUTO_REFRESH_INTERVAL, env, vi.fn(), vi.fn());
    scheduler.start();
    scheduler.destroy();

    await vi.advanceTimersByTimeAsync(AUTO_REFRESH_INTERVAL * 2);
    expect(refresh).not.toHaveBeenCalled();
  });
});
