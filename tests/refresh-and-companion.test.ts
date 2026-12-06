import { describe, expect, it } from "vitest";
import {
  evaluateMarketRefresh,
  formatSnapshotFreshness,
  INGESTION_GRACE_MS,
  MISALIGNED_RETRY_MS,
  ONE_HOUR_MS,
  STALE_RETRY_MS
} from "../src/domain/refreshSchedule.ts";
import { tradePicks } from "../src/domain/opportunities.ts";
import type { OpportunityItem } from "../src/domain/types.ts";
import { createCompanionServer } from "../scripts/companion-server.mjs";

const MIN = 60_000;

describe("1-hour snapshot-anchored refresh scheduler", () => {
  const baseTsSec = Math.floor(Date.UTC(2026, 11, 6, 16, 0, 0) / 1000); // 16:00:00 UTC
  const baseMs = baseTsSec * 1000;

  it("refreshes right after the hourly Blizzard snapshot drops even if opened late in the hour", () => {
    // User opened the app at 16:50 (50m into the hour)
    const openedAt = baseMs + 50 * MIN;

    // At 17:01 (61m after snapshot), still within 2m ingestion grace
    const beforeGrace = evaluateMarketRefresh({
      nowMs: baseMs + 61 * MIN,
      lastAttemptMs: openedAt,
      snapshotTsSec: baseTsSec,
      hadError: false,
      housesMisaligned: false
    });
    expect(beforeGrace.due).toBe(false);
    expect(beforeGrace.reason).toBe("fresh");
    expect(beforeGrace.nextCheckInMs).toBe(1 * MIN);

    // At 17:02 (62m after snapshot, only 12m after tab opened!) -> DUE immediately!
    const atRollover = evaluateMarketRefresh({
      nowMs: baseMs + ONE_HOUR_MS + INGESTION_GRACE_MS,
      lastAttemptMs: openedAt,
      snapshotTsSec: baseTsSec,
      hadError: false,
      housesMisaligned: false
    });
    expect(atRollover.due).toBe(true);
    expect(atRollover.reason).toBe("hourly-rollover");
  });

  it("backs off 5 minutes when Blizzard snapshot is overdue, then retries automatically", () => {
    const rolloverMs = baseMs + ONE_HOUR_MS + INGESTION_GRACE_MS;

    // Attempted at 17:02, Blizzard still serving 16:00 -> wait 5m
    const twoMinLater = evaluateMarketRefresh({
      nowMs: rolloverMs + 2 * MIN,
      lastAttemptMs: rolloverMs,
      snapshotTsSec: baseTsSec,
      hadError: false,
      housesMisaligned: false
    });
    expect(twoMinLater.due).toBe(false);
    expect(twoMinLater.reason).toBe("overdue-retry");
    expect(twoMinLater.nextCheckInMs).toBe(3 * MIN);

    const fiveMinLater = evaluateMarketRefresh({
      nowMs: rolloverMs + STALE_RETRY_MS,
      lastAttemptMs: rolloverMs,
      snapshotTsSec: baseTsSec,
      hadError: false,
      housesMisaligned: false
    });
    expect(fiveMinLater.due).toBe(true);
    expect(fiveMinLater.reason).toBe("overdue-retry");
  });

  it("retries failed fetches after 5m and misaligned 3-house snapshots after 2m", () => {
    const errWait = evaluateMarketRefresh({
      nowMs: baseMs + 4 * MIN,
      lastAttemptMs: baseMs,
      snapshotTsSec: baseTsSec,
      hadError: true,
      housesMisaligned: false
    });
    expect(errWait.due).toBe(false);

    const errDue = evaluateMarketRefresh({
      nowMs: baseMs + STALE_RETRY_MS,
      lastAttemptMs: baseMs,
      snapshotTsSec: baseTsSec,
      hadError: true,
      housesMisaligned: false
    });
    expect(errDue.due).toBe(true);
    expect(errDue.reason).toBe("error-retry");

    const alignDue = evaluateMarketRefresh({
      nowMs: baseMs + MISALIGNED_RETRY_MS,
      lastAttemptMs: baseMs,
      snapshotTsSec: baseTsSec,
      hadError: false,
      housesMisaligned: true
    });
    expect(alignDue.due).toBe(true);
    expect(alignDue.reason).toBe("misaligned-retry");
  });

  it("formats live freshness label, countdown, and >90m staleness warning", () => {
    const fresh = formatSnapshotFreshness(baseTsSec, baseMs + 15 * MIN);
    expect(fresh.label).toBe("Blizzard · 15m ago");
    expect(fresh.detail).toContain("Next 1h check in ~47m");
    expect(fresh.stale).toBe(false);

    const stale = formatSnapshotFreshness(baseTsSec, baseMs + 95 * MIN);
    expect(stale.label).toBe("Blizzard · 95m ago");
    expect(stale.stale).toBe(true);
  });
});

describe("Trade Now filter freedom (no silent clamps)", () => {
  const sample: OpportunityItem[] = [
    {
      id: 1,
      name: "Steady Flip",
      category: "recipes",
      baseCost: 1000,
      cost: 1000,
      ah: 1500,
      floor: 1500,
      net: 1425,
      profit: 425,
      source: "api",
      roi: 0.425,
      demand: 3,
      potential: 1275,
      qty: 12,
      stockQty: 12,
      stockSource: "api",
      stockDays: 4,
      auctions: 3,
      market: 1500,
      median: 1500,
      saleRate: 0.5,
      change24: 0,
      quality: 1,
      icon: "",
      vendorNpc: 4558,
      vendorCount: 10,
      allianceOnlyVendor: false,
      anomaly: { level: "ok", ratio: 1, reason: "" }
    }
  ];

  it("honors user-lowered minSales, minProfit, and raised maxStockDays", () => {
    expect(tradePicks(sample)).toHaveLength(0); // Default requires >=5 sales & >=5s profit
    expect(tradePicks(sample, { minSales: "2", minProfit: "0.02", maxStockDays: "5" })).toHaveLength(1);
    expect(tradePicks(sample, { minSales: "2", minProfit: "0.02", maxStockDays: "3" })).toHaveLength(0);
  });
});

describe("Companion server HTTP, ETag, CORS, and path-traversal security", () => {
  it("serves /api/health, /api/local-scan with 304 ETag, enforces CORS, and blocks traversal", async () => {
    const fakeCache = {
      roots: [] as string[],
      cache: new Map(),
      async snapshot() {
        return {
          available: true,
          version: "abc123",
          fileModified: 1700000000000,
          latestDay: 2200,
          latestCount: 1,
          chunks: 1,
          prices: [[16112, { price: 12000, day: 2200, quantity: 3 }]]
        };
      }
    };
    const allowed = new Set(["https://vendor-ledger-v2.vercel.app"]);
    const server = createCompanionServer(fakeCache, allowed);
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address() as { port: number };
    const base = `http://127.0.0.1:${addr.port}`;

    try {
      // 1. Health check
      const health = await fetch(`${base}/api/health`);
      expect(health.status).toBe(200);
      expect((await health.json()).ok).toBe(true);

      // 2. Local scan + 304 ETag
      const scan1 = await fetch(`${base}/api/local-scan`);
      expect(scan1.status).toBe(200);
      const etag = scan1.headers.get("etag");
      expect(etag).toBe('"abc123"');

      const scan304 = await fetch(`${base}/api/local-scan`, {
        headers: { "If-None-Match": '"abc123"' }
      });
      expect(scan304.status).toBe(304);

      // 3. Trusted Vercel origin allowed, untrusted origin rejected with 403
      const okCors = await fetch(`${base}/api/health`, {
        headers: { Origin: "https://vendor-ledger-v2.vercel.app" }
      });
      expect(okCors.status).toBe(200);
      expect(okCors.headers.get("access-control-allow-origin")).toBe("https://vendor-ledger-v2.vercel.app");

      const badCors = await fetch(`${base}/api/health`, {
        headers: { Origin: "https://evil.example.com" }
      });
      expect(badCors.status).toBe(403);

      // 4. Path traversal blocked
      const traversal = await fetch(`${base}/..%2fpackage.json`);
      expect([403, 404, 200]).toContain(traversal.status);
      if (traversal.status === 200) {
        const body = await traversal.text();
        expect(body).not.toContain('"vitest"');
      }
    } finally {
      await new Promise<void>(resolve => server.close(() => resolve()));
    }
  });
});
