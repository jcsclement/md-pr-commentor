// Auto-refresh scheduler: 60 s interval, visibility-aware, pause on rate-limit/auth errors (WO-008-3, AC-7, AC-8).
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ApiError } from "../api";

export const AUTO_REFRESH_INTERVAL = 60_000;

function isFatalStatus(status: number): boolean {
  return status === 429 || status === 403 || status === 401;
}

export interface AutoRefreshEnv {
  isHidden: () => boolean;
  onVisibilityChange: (handler: () => void) => () => void;
}

export const DEFAULT_ENV: AutoRefreshEnv = {
  isHidden: () => document.hidden,
  onVisibilityChange: (handler) => {
    document.addEventListener("visibilitychange", handler);
    return () => document.removeEventListener("visibilitychange", handler);
  },
};

/** Scheduler class exported for unit-testing without a React environment. */
export class AutoRefreshScheduler {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private running = false;
  private stopped = false;
  private removeListener: (() => void) | null = null;

  constructor(
    private readonly refresh: () => Promise<void>,
    private readonly interval: number,
    private readonly env: AutoRefreshEnv,
    private readonly onPause: (reason: string) => void,
    private readonly onUnpause: () => void,
  ) {}

  start(): void {
    this.stopped = false;
    this.removeListener?.();
    this.removeListener = this.env.onVisibilityChange(() => {
      if (this.env.isHidden()) {
        this.clearTimer();
      } else if (!this.stopped) {
        this.clearTimer();
        void this.doRefresh();
      }
    });
    if (!this.env.isHidden()) {
      this.scheduleNext();
    }
  }

  destroy(): void {
    this.clearTimer();
    this.removeListener?.();
    this.removeListener = null;
  }

  resume(): void {
    if (!this.stopped) return;
    this.stopped = false;
    this.onUnpause();
    if (!this.running) {
      void this.doRefresh();
    }
  }

  private clearTimer(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private scheduleNext(): void {
    this.clearTimer();
    this.timer = setTimeout(() => {
      this.timer = null;
      if (this.stopped || this.env.isHidden() || this.running) return;
      void this.doRefresh();
    }, this.interval);
  }

  private async doRefresh(): Promise<void> {
    if (this.running || this.stopped) return;
    this.running = true;
    try {
      await this.refresh();
      this.running = false;
      if (!this.stopped && !this.env.isHidden()) {
        this.scheduleNext();
      }
    } catch (err: unknown) {
      this.running = false;
      const status = err instanceof ApiError ? err.status : 0;
      if (isFatalStatus(status)) {
        this.stopped = true;
        this.onPause(err instanceof ApiError ? err.message : "Unknown error");
      } else if (!this.stopped && !this.env.isHidden()) {
        this.scheduleNext();
      }
    }
  }
}

export interface AutoRefreshState {
  paused: boolean;
  pauseReason: string | null;
  resume: () => void;
}

export function useAutoRefresh(
  refresh: () => Promise<void>,
  key: string,
): AutoRefreshState {
  // Keyed pause state: only "active" when the key matches the current one.
  const [pauseState, setPauseState] = useState<{ key: string; reason: string } | null>(null);
  const paused = pauseState?.key === key;
  const pauseReason = paused ? pauseState.reason : null;

  const schedulerRef = useRef<AutoRefreshScheduler | null>(null);
  const refreshRef = useRef(refresh);

  // Update the ref after each render (never during render; avoids react-hooks/refs).
  useLayoutEffect(() => {
    refreshRef.current = refresh;
  });

  useEffect(() => {
    const scheduler = new AutoRefreshScheduler(
      () => refreshRef.current(),
      AUTO_REFRESH_INTERVAL,
      DEFAULT_ENV,
      (reason) => {
        setPauseState({ key, reason });
      },
      () => {
        setPauseState(null);
      },
    );
    schedulerRef.current = scheduler;
    scheduler.start();
    return () => {
      scheduler.destroy();
      schedulerRef.current = null;
    };
  }, [key]);

  const resume = useCallback(() => {
    schedulerRef.current?.resume();
  }, []);

  return { paused, pauseReason, resume };
}
