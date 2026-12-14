import { describe, expect, it } from "vitest";
import { buildCrossHouseDeals } from "../src/domain/crossHouse.ts";
import { buildDurotarSupplyReport, getDurotarFavorInfo } from "../src/domain/durotarSupply.ts";
import { buildBwMetaMap, buildHistoryMap, computeHouseActivity, type BulkHistoryFeed } from "../src/domain/history.ts";
import {
  closeLedgerTrade,
  computeNetTradeProfit,
  createOpenTrade,
  parseAccountingCsv,
  summarizeTradeLedger
} from "../src/domain/tradeLedger.ts";
import type { HouseKey } from "../src/domain/types.ts";

describe("tradeLedger P&L and feedback loop", () => {
  it("calculates exact net profit after 5% Horde, 15% BW, and 0% vendor cuts", () => {
    expect(computeNetTradeProfit(10, 40_000, 50_000, "horde")).toBe(75_000);
    expect(computeNetTradeProfit(10, 40_000, 50_000, "bw")).toBe(25_000);
    expect(computeNetTradeProfit(10, 40_000, 50_000, "vendor")).toBe(100_000);
  });

  it("summarizes realized profit, bags capital, proven winners, and stale stock (>5d)", () => {
    const now = Date.UTC(2026, 11, 7, 12, 0, 0);
    const winTrade = closeLedgerTrade(
      createOpenTrade({
        itemId: 13452,
        itemName: "Elixir of the Mongoose",
        qty: 10,
        buyUnitCopper: 40_000,
        boughtAtMs: now - 4 * 3600_000
      }),
      52_000,
      "horde",
      now - 1 * 3600_000
    );
    const staleOpen = createOpenTrade({
      itemId: 99999,
      itemName: "Slow Moving Belt",
      qty: 1,
      buyUnitCopper: 150_000,
      boughtAtMs: now - 7 * 24 * 3600_000
    });

    const summary = summarizeTradeLedger([winTrade, staleOpen], now);
    expect(summary.closedCount).toBe(1);
    expect(summary.openCount).toBe(1);
    expect(summary.capitalInBagsCopper).toBe(150_000);
    expect(summary.realizedProfitCopper).toBe(94_000);
    expect(summary.winRatePct).toBe(100);
    expect(summary.itemStats.get(13452)?.status).toBe("winner");
    expect(summary.itemStats.get(99999)?.status).toBe("stale");
    expect(summary.topWinners[0].itemId).toBe(13452);
    expect(summary.underperformers[0].itemId).toBe(99999);
  });

  it("parses TSM Accounting CSV rows into ledger trades", () => {
    const csv = [
      "itemString,itemName,quantity,price,time,type",
      "i:13452,Elixir of the Mongoose,5,45000,1796580000,buy",
      "i:14344,Large Brilliant Shard,2,82000,1796583600,sale"
    ].join("\n");
    const { imported, skipped } = parseAccountingCsv(csv);
    expect(skipped).toBe(0);
    expect(imported).toHaveLength(2);
    expect(imported[0].itemId).toBe(13452);
    expect(imported[0].soldAtMs).toBeNull();
    expect(imported[1].itemId).toBe(14344);
    expect(imported[1].soldAtMs).not.toBeNull();
  });
});

describe("Blackwater house activity & Cross-House gear eligibility", () => {
  it("classifies Blackwater house activity separately from shared region volume and flags dead/thin BW", () => {
    const startSec = Math.floor(Date.UTC(2026, 10, 20) / 1000);
    const days = Array.from({ length: 14 }, (_, i) => startSec + i * 86400);
    // Active BW item: fluctuates 120 -> 90 -> 130 -> 85 every day (~25/d churn)
    const activeSeries = days.map((_, i) => [50_000 + (i % 3) * 1500, 50_000, 50_000, i % 2 === 0 ? 130 : 95]);
    // Dead BW item: 1 auction sitting stagnant with zero drops across 14 days
    const deadSeries = days.map((_, i) => (i < 4 ? [54_442, 54_442, 54_442, 1] : null));
    const bwFeed: BulkHistoryFeed = {
      days,
      fields: ["minp", "mkt", "med", "qty"],
      items: {
        "14344": activeSeries,
        "14499": deadSeries
      }
    };
    const bwMap = buildHistoryMap(bwFeed);
    const activeAct = computeHouseActivity(bwMap.get(14344), 50_000, 25);
    const deadAct = computeHouseActivity(bwMap.get(14499), 54_442, 1);
    expect(activeAct.tier).toBe("active");
    expect(activeAct.avgDailyDrop14d).toBeGreaterThanOrEqual(10);
    expect(deadAct.tier).toBe("dead");

    // Verify buildCrossHouseDeals downgrades a dead BW item even when shared region sold_per_day is high
    const ts = Math.floor(Date.UTC(2026, 11, 7, 12, 0, 0) / 1000);
    const fields = ["id", "bkey", "sfx", "name", "cls", "icon", "q", "minp", "mkt", "qty", "n", "sold_per_day", "sale_rate"];
    const deals = buildCrossHouseDeals(
      {
        horde: { ts, fields, rows: [[14499, "", "", "Pattern: Mooncloth Bag", 9, "", 2, 9900, 9900, 69, 69, 10.5, 0.37]] },
        neutral: { ts, fields, rows: [[14499, "", "", "Pattern: Mooncloth Bag", 9, "", 2, 54442, 54442, 12, 12, 10.5, 0.37]] },
        alliance: { ts, fields, rows: [[14499, "", "", "Pattern: Mooncloth Bag", 9, "", 2, 13999, 13999, 75, 75, 10.5, 0.37]] }
      },
      { bwHistoryMap: bwMap }
    );
    const hToBw = deals.find(d => d.id === 14499 && d.buyHouse === "horde" && d.sellHouse === "neutral")!;
    expect(hToBw.sellability).toBe("ghost");
    expect(hToBw.bwActivityTier).toBe("dead");

    // Verify whole-app buildBwMetaMap flags Pattern: Mooncloth Bag as "no buyers" (Alliance cheaper) and LBS as active
    const scans = {
      horde: { ts, fields, rows: [[14499, "", "", "Pattern: Mooncloth Bag", 9, "", 2, 9900, 9900, 69, 69, 10.5, 0.37], [14344, "", "", "Large Brilliant Shard", 7, "", 3, 45000, 45000, 200, 60, 500, 0.77]] },
      neutral: { ts, fields, rows: [[14499, "", "", "Pattern: Mooncloth Bag", 9, "", 2, 54442, 54442, 12, 12, 10.5, 0.37], [14344, "", "", "Large Brilliant Shard", 7, "", 3, 50000, 50000, 130, 35, 500, 0.77]] },
      alliance: { ts, fields, rows: [[14499, "", "", "Pattern: Mooncloth Bag", 9, "", 2, 13999, 13999, 75, 75, 10.5, 0.37], [14344, "", "", "Large Brilliant Shard", 7, "", 3, 55000, 55000, 250, 70, 500, 0.77]] }
    };
    const floors = new Map<number, Partial<Record<HouseKey, number>>>([
      [14499, { horde: 9900, neutral: 54442, alliance: 13999 }],
      [14344, { horde: 45000, neutral: 50000, alliance: 55000 }]
    ]);
    const bwMeta = buildBwMetaMap(scans, bwMap, floors);
    expect(bwMeta.get(14499)?.overpricedVsAlliance).toBe(true);
    expect(bwMeta.get(14499)?.hasRealBuyers).toBe(false);
    expect(bwMeta.get(14499)?.shortTag).toBe("no buyers");
    expect(bwMeta.get(14344)?.hasRealBuyers).toBe(true);
    expect(bwMeta.get(14344)?.tier).toBe("active");

    // Verify fixed-stat Uncommon/Rare/Epic non-suffixed BoE Gear (cls=2/4, q>=2) is included while white gear (q=1) & suffixed greens stay excluded
    const gearDeals = buildCrossHouseDeals({
      horde: {
        ts,
        fields,
        rows: [
          [16713, "", "", "Shadowcraft Belt", 4, "", 3, 330_000, 330_000, 26, 26, 29.2, 0.45],
          [9991, "", "", "Fixed-Stat Green Pants", 4, "", 2, 50_000, 50_000, 5, 5, 10, 0.4],
          [9992, "", "of the Bear", "Random Suffix Green Pants", 4, "", 2, 50_000, 50_000, 5, 5, 10, 0.4],
          [9993, "", "", "White Vendor Pants", 4, "", 1, 50_000, 50_000, 5, 5, 10, 0.4]
        ]
      },
      neutral: {
        ts,
        fields,
        rows: [
          [16713, "", "", "Shadowcraft Belt", 4, "", 3, 83_000, 83_000, 4, 4, 29.2, 0.45],
          [9991, "", "", "Fixed-Stat Green Pants", 4, "", 2, 10_000, 10_000, 2, 2, 10, 0.4],
          [9992, "", "of the Bear", "Random Suffix Green Pants", 4, "", 2, 10_000, 10_000, 2, 2, 10, 0.4],
          [9993, "", "", "White Vendor Pants", 4, "", 1, 10_000, 10_000, 2, 2, 10, 0.4]
        ]
      },
      alliance: {
        ts,
        fields,
        rows: [
          [16713, "", "", "Shadowcraft Belt", 4, "", 3, 280_000, 280_000, 20, 20, 29.2, 0.45],
          [9991, "", "", "Fixed-Stat Green Pants", 4, "", 2, 40_000, 40_000, 3, 3, 10, 0.4],
          [9992, "", "of the Bear", "Random Suffix Green Pants", 4, "", 2, 40_000, 40_000, 3, 3, 10, 0.4],
          [9993, "", "", "White Vendor Pants", 4, "", 1, 40_000, 40_000, 3, 3, 10, 0.4]
        ]
      }
    });
    const belt = gearDeals.find(d => d.id === 16713 && d.buyHouse === "neutral" && d.sellHouse === "horde");
    expect(belt).toBeDefined();
    expect(belt?.isGear).toBe(true);
    expect(belt?.sellability).toBe("verified");
    const fixedGreen = gearDeals.find(d => d.id === 9991 && d.buyHouse === "neutral" && d.sellHouse === "horde");
    expect(fixedGreen).toBeDefined();
    expect(fixedGreen?.isGear).toBe(true);
    expect(gearDeals.find(d => d.id === 9992)).toBeUndefined();
    expect(gearDeals.find(d => d.id === 9993)).toBeUndefined();
  });
});

describe("Durotar Supply & Rep report", () => {
  it("builds Durotar Supply & Rep report with Favor costs, live crates/writs, and Orgrimmar cloth math", () => {
    expect(getDurotarFavorInfo("Runecloth Reagent Bag", "tailoring")).toEqual({
      favorCost: 60,
      tradeable: true,
      slot: "Bag"
    });
    expect(getDurotarFavorInfo("Pattern: Gilded Sandals", "tailoring")).toEqual({
      favorCost: 90,
      tradeable: false,
      slot: "Sandals"
    });

    const scan = {
      ts: 1_796_000_000,
      fields: ["id", "bkey", "sfx", "name", "cls", "icon", "q", "minp", "mkt", "qty", "n", "sold_per_day", "sale_rate"],
      rows: [
        [248699, "", "", "Waylaid Crate: Artisan Curiosities", 0, "", 1, 50, 50, 2000, 100, 400, 0.5],
        [248683, "", "", "Waylaid Crate: Apprentice Ore", 0, "", 1, 100, 100, 500, 40, 100, 0.5],
        [2770, "", "", "Copper Ore", 7, "", 1, 80, 80, 1000, 50, 500, 0.8],
        [264011, "", "", "Craftsman's Writ: Elixir of Ogre's Strength", 0, "", 3, 200, 200, 50, 15, 20, 0.4],
        [2592, "", "", "Wool Cloth", 7, "", 1, 100, 100, 500, 20, 200, 0.7],
        [4306, "", "", "Silk Cloth", 7, "", 1, 200, 200, 500, 20, 200, 0.7],
        [4338, "", "", "Mageweave Cloth", 7, "", 1, 400, 400, 500, 20, 200, 0.7],
        [14047, "", "", "Runecloth", 7, "", 1, 500, 500, 1000, 50, 500, 0.8]
      ]
    };
    const rep = buildDurotarSupplyReport(scan, []);
    expect(rep.cheapestEmptyCrates[0].id).toBe(248699);
    expect(rep.cheapestEmptyCrates[0].favorPerCrate).toBe(20);
    const oreCrate = rep.cheapestEmptyCrates.find(c => c.id === 248683)!;
    expect(oreCrate.bestFill?.itemId).toBe(2770);
    expect(oreCrate.bestFill?.totalFillCost).toBe(20 * 80);
    expect(rep.forgedReceiptCrateCost110).toBe(50 * 110);
    expect(rep.forgedReceiptCrateCost120).toBe(50 * 120);
    expect(rep.forgeryLoopRoutes[0].fillItemId).toBe(2770);
    expect(rep.forgeryLoopRoutes[0].fillQtyPerReceipt).toBe(60); // 3 crates x 20 Copper Ore = 15 Favor -> 1 Forged Receipt
    expect(rep.forgeryLoopRoutes[0].costPerReceipt).toBe(3 * (100 + 20 * 80) + 50);
    expect(rep.cheapestWrits[0].id).toBe(264011);
    expect(rep.orgrimmarInitialClothTotal).toBe(60 * (100 + 200 + 400 + 500));
    expect(rep.tailoringPatterns.length).toBe(68);
  });
});
