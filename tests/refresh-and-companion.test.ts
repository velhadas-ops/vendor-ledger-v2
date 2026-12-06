import { describe, expect, it } from "vitest";
import {
  AUTO_REFRESH_MS,
  evaluateMarketRefresh,
  formatSnapshotFreshness,
  MISALIGNED_RETRY_MS
} from "../src/domain/refreshSchedule.ts";
import { tradePicks } from "../src/domain/opportunities.ts";
import type { OpportunityItem } from "../src/domain/types.ts";
import { createCompanionServer } from "../scripts/companion-server.mjs";

const MIN = 60_000;

describe("5-minute automatic refresh scheduler", () => {
  const baseTsSec = Math.floor(Date.UTC(2026, 11, 6, 16, 0, 0) / 1000); // 16:00:00 UTC
  const baseMs = baseTsSec * 1000;

  it("auto-checks every 5 minutes regardless of snapshot age", () => {
    const atFourMin = evaluateMarketRefresh({
      nowMs: baseMs + 4 * MIN,
      lastAttemptMs: baseMs,
      snapshotTsSec: baseTsSec,
      hadError: false,
      housesMisaligned: false
    });
    expect(atFourMin.due).toBe(false);
    expect(atFourMin.reason).toBe("fresh");
    expect(atFourMin.nextCheckInMs).toBe(1 * MIN);

    const atFiveMin = evaluateMarketRefresh({
      nowMs: baseMs + AUTO_REFRESH_MS,
      lastAttemptMs: baseMs,
      snapshotTsSec: baseTsSec,
      hadError: false,
      housesMisaligned: false
    });
    expect(atFiveMin.due).toBe(true);
    expect(atFiveMin.reason).toBe("periodic-5m");
  });

  it("retries failed fetches after 5m and misaligned 3-house snapshots after 2m", () => {
    const errDue = evaluateMarketRefresh({
      nowMs: baseMs + AUTO_REFRESH_MS,
      lastAttemptMs: baseMs,
      snapshotTsSec: baseTsSec,
      hadError: true,
      housesMisaligned: false
    });
    expect(errDue.due).toBe(true);
    expect(errDue.reason).toBe("error-retry");

    const alignWait = evaluateMarketRefresh({
      nowMs: baseMs + 1 * MIN,
      lastAttemptMs: baseMs,
      snapshotTsSec: baseTsSec,
      hadError: false,
      housesMisaligned: true
    });
    expect(alignWait.due).toBe(false);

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

  it("formats live freshness label, 5m auto-check tooltip, and >90m staleness warning", () => {
    const fresh = formatSnapshotFreshness(baseTsSec, baseMs + 15 * MIN);
    expect(fresh.label).toBe("Blizzard · 15m ago");
    expect(fresh.detail).toContain("Auto-checks every 5m");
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
    const server = createCompanionServer(fakeCache);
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

      // 3. Trusted Vercel origin allowed by default with Private Network Access header, untrusted origin rejected with 403
      const preflight = await fetch(`${base}/api/local-scan`, {
        method: "OPTIONS",
        headers: {
          Origin: "https://vendor-ledger-v2.vercel.app",
          "Access-Control-Request-Private-Network": "true"
        }
      });
      expect(preflight.status).toBe(204);
      expect(preflight.headers.get("access-control-allow-origin")).toBe("https://vendor-ledger-v2.vercel.app");
      expect(preflight.headers.get("access-control-allow-private-network")).toBe("true");

      const okCors = await fetch(`${base}/api/health`, {
        headers: { Origin: "https://vendor-ledger-v2.vercel.app" }
      });
      expect(okCors.status).toBe(200);
      expect(okCors.headers.get("access-control-allow-origin")).toBe("https://vendor-ledger-v2.vercel.app");
      expect(okCors.headers.get("access-control-allow-private-network")).toBe("true");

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
