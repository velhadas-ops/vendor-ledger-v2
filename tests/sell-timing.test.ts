import { describe, expect, it } from "vitest";
import { buildHistoryMap, type BulkHistoryFeed, type HistoryPoint } from "../src/domain/history.ts";
import {
  buildMarketSeasonality,
  computeHourlySellTiming,
  computeItemSellTiming
} from "../src/domain/sellTiming.ts";
import type { AuctionScan, HouseKey } from "../src/domain/types.ts";

function build28DayFeed(
  priceFn: (dayIdx: number, dow: number) => number,
  qtyFn: (dayIdx: number, dow: number) => number = () => 120
): BulkHistoryFeed {
  // Start on a Monday UTC: 2026-11-09T00:00:00Z
  const startSec = Math.floor(Date.UTC(2026, 10, 9) / 1000);
  const days: number[] = [];
  const series: (number[] | null)[] = [];
  for (let i = 0; i < 28; i++) {
    const ts = startSec + i * 86400;
    const dow = new Date(ts * 1000).getUTCDay();
    const p = Math.round(priceFn(i, dow));
    const q = Math.round(qtyFn(i, dow));
    days.push(ts);
    series.push([p, p, p, q]);
  }
  return {
    days,
    fields: ["minp", "mkt", "med", "qty"],
    items: { "13452": series }
  };
}

describe("sellTiming domain engine", () => {
  it("detects Wednesday peak and Sunday trough accurately even under strong upward inflation", () => {
    // Price doubles linearly over 28 days, PLUS +16% on Wed (dow=3) and -12% on Sun (dow=0)
    const feed = build28DayFeed((i, dow) => {
      const trend = 50000 * (1 + i * 0.03);
      const seasonal = dow === 3 ? 1.16 : dow === 0 ? 0.88 : 1.0;
      return trend * seasonal;
    });
    const map = buildHistoryMap(feed);
    const hist = map.get(13452)!;
    // Pretend "now" is a Monday AFTER the 28-day window so all 28 days are complete
    const nowMs = Date.UTC(2026, 11, 7, 12, 0, 0);
    const timing = computeItemSellTiming(hist, hist.med14d, nowMs);

    expect(timing.confidence).toBe("high");
    expect(timing.bestSellDay?.label).toBe("Wed");
    expect(timing.bestBuyDay?.label).toBe("Sun");
    expect(timing.weeklySpreadPct).toBeGreaterThanOrEqual(24);
    expect(timing.action).toBe("hold");
    expect(timing.actionLabel).toContain("Hold for Wed");
  });

  it("ignores a single-day 500% spike wall on Monday so it never fakes a Monday peak", () => {
    const feed = build28DayFeed((i, dow) => {
      if (i === 7) return 250000; // 1 fake Monday 5x spike wall
      const seasonal = dow === 3 ? 1.14 : dow === 0 ? 0.9 : 1.0;
      return 50000 * seasonal;
    });
    const map = buildHistoryMap(feed);
    const hist = map.get(13452)!;
    const nowMs = Date.UTC(2026, 11, 7, 12, 0, 0);
    const timing = computeItemSellTiming(hist, 50000, nowMs);

    expect(timing.bestSellDay?.label).toBe("Wed");
    expect(timing.bestBuyDay?.label).toBe("Sun");
  });

  it("classifies flat steady items honestly as flat instead of fabricating fake peak days", () => {
    const feed = build28DayFeed((i) => 40000 + (i % 2 === 0 ? 300 : -300));
    const map = buildHistoryMap(feed);
    const hist = map.get(13452)!;
    const nowMs = Date.UTC(2026, 11, 7, 12, 0, 0);
    const timing = computeItemSellTiming(hist, 40000, nowMs);

    expect(timing.confidence).toBe("flat");
    expect(timing.action).toBe("fair");
  });

  it("signals Sell Now on peak day and Buy Dip when floor is >=10% under 14d median", () => {
    const feed = build28DayFeed((_i, dow) => 50000 * (dow === 3 ? 1.15 : dow === 0 ? 0.88 : 1.0));
    const map = buildHistoryMap(feed);
    const hist = map.get(13452)!;

    // Wednesday check -> Sell Now
    const wedMs = Date.UTC(2026, 11, 9, 12, 0, 0);
    const onWed = computeItemSellTiming(hist, 51000, wedMs);
    expect(onWed.action).toBe("sell-now");

    // Deep dip (-20% under median) -> Buy Dip
    const monMs = Date.UTC(2026, 11, 7, 12, 0, 0);
    const onDip = computeItemSellTiming(hist, 40000, monMs);
    expect(onDip.action).toBe("buy-dip");
  });

  it("detects peak 3-hour intraday sell window and cheapest 3-hour buy window from 7d hourly series", () => {
    // Construct 7 days (168 hours) in local time with peak at 15:00-17:00 and trough at 04:00-06:00
    const start = new Date(2026, 10, 30, 0, 0, 0).getTime();
    const points: HistoryPoint[] = [];
    for (let h = 0; h < 168; h++) {
      const tsMs = start + h * 3600_000;
      const localH = new Date(tsMs).getHours();
      const mult =
        localH >= 15 && localH <= 17
          ? 1.12
          : localH >= 4 && localH <= 6
            ? 0.9
            : 1.0;
      points.push({
        ts: Math.floor(tsMs / 1000),
        minp: Math.round(50000 * mult),
        mkt: Math.round(50000 * mult),
        med: Math.round(50000 * mult),
        qty: localH >= 21 ? 180 : 90
      });
    }

    const hourly = computeHourlySellTiming([points], start + 15 * 3600_000);
    expect(hourly).not.toBeNull();
    expect(hourly!.bestWindowStart).toBe(15);
    expect(hourly!.bestWindowLabel).toBe("15:00–18:00");
    expect(hourly!.buyWindowStart).toBe(4);
    expect(hourly!.buyWindowLabel).toBe("04:00–07:00");
    expect(hourly!.intradaySpreadPct).toBeGreaterThanOrEqual(20);
  });

  it("builds market seasonality heatmap and ranked swing plays with BW floors attached", () => {
    const feed = build28DayFeed((_i, dow) => 50000 * (dow === 3 ? 1.18 : dow === 0 ? 0.86 : 1.0));
    const map = buildHistoryMap(feed);

    const scan: AuctionScan = {
      region: "eu",
      set: "A",
      faction: "horde",
      house: 113,
      ts: Math.floor(Date.UTC(2026, 11, 7, 12, 0, 0) / 1000),
      fields: ["id", "name", "icon", "q", "cls", "minp", "qty", "sold_per_day"],
      rows: [[13452, "Elixir of the Mongoose", "inv_potion_32", 1, 0, 49000, 140, 210]]
    };
    const houseFloors = new Map<number, Partial<Record<HouseKey, number>>>([
      [13452, { horde: 49000, neutral: 43000, alliance: 46000 }]
    ]);

    const report = buildMarketSeasonality(scan, map, houseFloors, Date.UTC(2026, 11, 7, 12, 0, 0));
    expect(report.analyzedItems).toBe(1);
    expect(report.categories[0].bestSellDay?.label).toBe("Wed");
    expect(report.categories[0].bestBuyDay?.label).toBe("Sun");
    expect(report.swings).toHaveLength(1);
    expect(report.swings[0].bwFloor).toBe(43000);
    expect(report.swings[0].sellDay.label).toBe("Wed");
    expect(report.swings[0].buyDay.label).toBe("Sun");
    expect(report.swings[0].estExtraProfit).toBeGreaterThan(0);
  });
});
