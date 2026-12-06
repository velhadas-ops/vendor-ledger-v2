export const ONE_HOUR_MS = 60 * 60 * 1000;
export const INGESTION_GRACE_MS = 2 * 60 * 1000; // Wait 2m past the hour for Umbral ingestion
export const STALE_RETRY_MS = 5 * 60 * 1000; // Backoff when snapshot is overdue or feed errored
export const MISALIGNED_RETRY_MS = 2 * 60 * 1000; // Retry quickly when 3 houses are mid-rollover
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
  reason: "initial" | "error-retry" | "misaligned-retry" | "hourly-rollover" | "overdue-retry" | "fresh";
  nextCheckInMs: number;
}

/**
 * Pure 1-hour refresh scheduler anchored to Blizzard's actual snapshot timestamp (`snapshotTsSec`),
 * not just when the user opened the tab.
 */
export function evaluateMarketRefresh(input: RefreshScheduleInput): RefreshDecision {
  const { nowMs, lastAttemptMs, snapshotTsSec, hadError, housesMisaligned } = input;
  const sinceAttempt = lastAttemptMs > 0 ? Math.max(0, nowMs - lastAttemptMs) : Infinity;

  if (lastAttemptMs <= 0) {
    return { due: true, reason: "initial", nextCheckInMs: 0 };
  }

  if (hadError) {
    const wait = Math.max(0, STALE_RETRY_MS - sinceAttempt);
    return { due: wait === 0, reason: "error-retry", nextCheckInMs: wait };
  }

  if (housesMisaligned) {
    const wait = Math.max(0, MISALIGNED_RETRY_MS - sinceAttempt);
    return { due: wait === 0, reason: "misaligned-retry", nextCheckInMs: wait };
  }

  if (!snapshotTsSec || snapshotTsSec <= 0) {
    const wait = Math.max(0, STALE_RETRY_MS - sinceAttempt);
    return { due: wait === 0, reason: "overdue-retry", nextCheckInMs: wait };
  }

  const nextExpectedDropMs = snapshotTsSec * 1000 + ONE_HOUR_MS + INGESTION_GRACE_MS;

  if (nowMs >= nextExpectedDropMs) {
    // Snapshot is past its 1h window. Refresh immediately if we haven't checked since it became due,
    // otherwise back off for 5 minutes so we don't hammer Umbral when Blizzard is late.
    if (lastAttemptMs < nextExpectedDropMs) {
      return { due: true, reason: "hourly-rollover", nextCheckInMs: 0 };
    }
    const wait = Math.max(0, STALE_RETRY_MS - sinceAttempt);
    return { due: wait === 0, reason: "overdue-retry", nextCheckInMs: wait };
  }

  return {
    due: false,
    reason: "fresh",
    nextCheckInMs: Math.max(0, nextExpectedDropMs - nowMs)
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
  const nextDropMs = snapshotTsSec * 1000 + ONE_HOUR_MS + INGESTION_GRACE_MS;
  const minsUntilNext = Math.max(0, Math.ceil((nextDropMs - nowMs) / 60_000));
  const stale = ageMin >= STALE_WARNING_MINUTES;
  const ageText = ageMin < 1 ? "just now" : `${ageMin}m ago`;
  const nextText =
    minsUntilNext > 0
      ? `Next 1h check in ~${minsUntilNext}m`
      : "Checking for new hourly scan";

  return {
    label: `Blizzard · ${ageText}`,
    detail: `Snapshot ${new Date(snapshotTsSec * 1000).toLocaleTimeString()} · ${nextText}`,
    stale
  };
}
