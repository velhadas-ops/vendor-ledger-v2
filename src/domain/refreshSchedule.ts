export const AUTO_REFRESH_MS = 5 * 60 * 1000; // Auto-check Umbral Market every 5 minutes
export const MISALIGNED_RETRY_MS = 2 * 60 * 1000; // Retry after 2m when 3 houses are mid-rollover
export const STALE_WARNING_MINUTES = 90;

export interface RefreshScheduleInput {
  nowMs: number;
  lastAttemptMs: number;
  snapshotTsSec: number | null;
  hadError: boolean;
  housesMisaligned: boolean;
}

export interface RefreshDecision {
  due: boolean;
  reason: "initial" | "error-retry" | "misaligned-retry" | "periodic-5m" | "fresh";
  nextCheckInMs: number;
}

/**
 * Pure 5-minute auto-refresh scheduler for the online Umbral Market feed.
 */
export function evaluateMarketRefresh(input: RefreshScheduleInput): RefreshDecision {
  const { nowMs, lastAttemptMs, hadError, housesMisaligned } = input;
  const sinceAttempt = lastAttemptMs > 0 ? Math.max(0, nowMs - lastAttemptMs) : Infinity;

  if (lastAttemptMs <= 0) {
    return { due: true, reason: "initial", nextCheckInMs: 0 };
  }

  if (housesMisaligned) {
    const wait = Math.max(0, MISALIGNED_RETRY_MS - sinceAttempt);
    return { due: wait === 0, reason: "misaligned-retry", nextCheckInMs: wait };
  }

  const wait = Math.max(0, AUTO_REFRESH_MS - sinceAttempt);
  if (wait === 0) {
    return { due: true, reason: hadError ? "error-retry" : "periodic-5m", nextCheckInMs: 0 };
  }

  return {
    due: false,
    reason: hadError ? "error-retry" : "fresh",
    nextCheckInMs: wait
  };
}

export interface FreshnessDisplay {
  label: string;
  detail: string;
  stale: boolean;
}

export function formatSnapshotFreshness(
  snapshotTsSec: number | null,
  nowMs: number
): FreshnessDisplay {
  if (!snapshotTsSec || snapshotTsSec <= 0) {
    return { label: "No snapshot", detail: "Waiting for EU PvP Horde scan", stale: false };
  }
  const ageMin = Math.max(0, Math.floor((nowMs - snapshotTsSec * 1000) / 60_000));
  const stale = ageMin >= STALE_WARNING_MINUTES;
  const ageText = ageMin < 1 ? "just now" : `${ageMin}m ago`;

  return {
    label: `Blizzard · ${ageText}`,
    detail: `Snapshot ${new Date(snapshotTsSec * 1000).toLocaleTimeString()} · Auto-checks every 5m`,
    stale
  };
}
