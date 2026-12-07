import { describe, expect, it } from "vitest";
import { buildCrossHouseDeals } from "../src/domain/crossHouse.ts";
import { buildDurotarSupplyReport, getDurotarFavorInfo } from "../src/domain/durotarSupply.ts";
import { buildBwMetaMap, buildHistoryMap, computeHouseActivity, type BulkHistoryFeed } from "../src/domain/history.ts";
import { buildSessionQueue } from "../src/domain/sessionQueue.ts";
import {
  closeLedgerTrade,
  computeNetTradeProfit,
  createOpenTrade,
  parseAccountingCsv,
  summarizeTradeLedger
} from "../src/domain/tradeLedger.ts";
import type { SniperDeal } from "../src/domain/sniper.ts";
import type { CraftingDeal, CrossHouseDeal, HouseKey } from "../src/domain/types.ts";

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

describe("sessionQueue capital allocator & Auctionator exporter", () => {
  const sampleCraft: CraftingDeal = {
    id: 1,
    productId: 13452,
    name: "Elixir of the Mongoose",
    category: "crafted",
    icon: "inv_potion_32",
    quality: 1,
    recipeName: "Elixir of the Mongoose",
    recipeId: 1,
    spell: 17556,
    profession: "alchemy",
    skill: 280,
    taughtBy: [],
    taughtByNames: [],
    yieldQty: 1,
    cooldownHours: null,
    cooldownDays: null,
    materials: [
      {
        id: 13465,
        name: "Mountain Silversage",
        icon: "",
        quantity: 2,
        unitPrice: 12_000,
        ahUnitPrice: 12_000,
        vendorUnitPrice: null,
        priceSource: "ah",
        subtotal: 24_000,
        listedQty: 100,
        missingReason: ""
      },
      {
        id: 13466,
        name: "Plaguebloom",
        icon: "",
        quantity: 2,
        unitPrice: 10_000,
        ahUnitPrice: 10_000,
        vendorUnitPrice: null,
        priceSource: "ah",
        subtotal: 20_000,
        listedQty: 100,
        missingReason: ""
      }
    ],
    usesVendorReagent: false,
    cost: 44_000,
    floor: 60_000,
    market: 60_000,
    vendorSellValue: 500,
    vendorBeatsAh: false,
    gross: 60_000,
    net: 57_000,
    profit: 13_000,
    roi: 13_000 / 44_000,
    demand: 80,
    saleRate: 0.45,
    stockQty: 120,
    stockSource: "online",
    stockDays: 1.5,
    dailyPotential: 13_000 * 80,
    cutPercent: 5,
    house: "horde",
    deposit24h: 150,
    anomaly: { level: "ok", ratio: 1, reason: "" }
  };

  const sampleBwArb: CrossHouseDeal = {
    id: 14344,
    name: "Large Brilliant Shard",
    category: "supplies",
    icon: "inv_enchant_shardbrilliantlarge",
    quality: 3,
    buyHouse: "neutral",
    sellHouse: "horde",
    buy: 50_000,
    resale: 80_000,
    resaleAfterCut: 76_000,
    cutPercent: 5,
    profit: 26_000,
    roi: 0.52,
    demand: 25,
    stockQty: 30,
    stockDays: 1.2,
    buyQty: 8,
    buyAuctions: 4,
    sellAuctions: 12,
    saleRate: 0.4,
    market: 80_000,
    avgSale: 78_000,
    otherFactionHouse: "alliance",
    otherFactionFloor: 75_000,
    buyerSavings: 5_000,
    sellability: "verified",
    sellabilityReason: "Active Horde demand",
    deposit24h: 0,
    prices: { horde: 80_000, neutral: 50_000, alliance: 75_000 }
  };

  const sampleSnipe: SniperDeal = {
    id: 5555,
    name: "Fast BoE Sword",
    icon: "",
    quality: 3,
    itemLevel: 52,
    reqLevel: 47,
    category: "weapon",
    floor: 40_000,
    market: 100_000,
    median: 100_000,
    targetResale: 100_000,
    netResale: 95_000,
    profit: 55_000,
    roi: 1.375,
    discountPct: 60,
    change24: -40,
    demand: 5,
    saleRate: 0.35,
    auctions: 1,
    qty: 1,
    stockDays: 0.2,
    allianceFloor: 95_000,
    tier: "hot",
    reason: "60% under fair value"
  };

  it("allocates plays within budget, excludes hourly snipes by default, and builds capped Auctionator lists", () => {
    const houseFloors = new Map<number, Partial<Record<HouseKey, number>>>([
      [13452, { horde: 60_000, neutral: 58_000 }],
      [14344, { horde: 80_000, neutral: 50_000 }]
    ]);

    const res = buildSessionQueue(
      {
        craftingDeals: [sampleCraft],
        crossHouseDeals: [sampleBwArb],
        opportunities: [],
        darkmoonReport: null,
        historicalDips: [],
        sniperDeals: [sampleSnipe],
        reverseOpportunities: [],
        historyMap: null,
        houseFloors
      },
      {
        budgetGold: 200,
        useBlackwater: true,
        myProfessions: { alchemy: 300 },
        isLocalLiveScan: false
      }
    );

    expect(res.allocatedCostCopper).toBeLessThanOrEqual(200 * 10_000);
    expect(res.plays.map(p => p.itemId)).toContain(13452);
    expect(res.plays.map(p => p.itemId)).toContain(14344);
    expect(res.plays.map(p => p.itemId)).not.toContain(5555);
    expect(res.skippedLiveOnlyCount).toBe(1);
    expect(res.hordeShoppingList).toContain("Mountain Silversage");
    expect(res.bwShoppingList).toContain("Large Brilliant Shard");
  });

  it("includes live BoE snipes when isLocalLiveScan is active", () => {
    const res = buildSessionQueue(
      {
        craftingDeals: [],
        crossHouseDeals: [],
        opportunities: [],
        darkmoonReport: null,
        historicalDips: [],
        sniperDeals: [sampleSnipe],
        reverseOpportunities: [],
        historyMap: null,
        houseFloors: new Map()
      },
      {
        budgetGold: 200,
        useBlackwater: false,
        myProfessions: {},
        isLocalLiveScan: true
      }
    );

    expect(res.skippedLiveOnlyCount).toBe(0);
    expect(res.plays.map(p => p.itemId)).toContain(5555);
  });

  it("never leaks neutral -> alliance routes into a Horde player's Session Queue", () => {
    const allianceOnlyRoute: CrossHouseDeal = {
      ...sampleBwArb,
      id: 255729,
      name: "Manual: Major Healing Potion",
      buyHouse: "neutral",
      sellHouse: "alliance",
      buy: 70_099,
      resale: 179_999,
      resaleAfterCut: 170_999,
      profit: 100_900,
      roi: 1.44,
      prices: { horde: 29_995, neutral: 70_099, alliance: 179_999 }
    };
    const res = buildSessionQueue(
      {
        craftingDeals: [],
        crossHouseDeals: [allianceOnlyRoute],
        opportunities: [],
        darkmoonReport: null,
        historicalDips: [],
        sniperDeals: [],
        reverseOpportunities: [],
        historyMap: null,
        houseFloors: new Map([[255729, { horde: 29_995, neutral: 70_099, alliance: 179_999 }]])
      },
      {
        budgetGold: 500,
        useBlackwater: true,
        myProfessions: {},
        isLocalLiveScan: false
      }
    );
    expect(res.plays.map(p => p.itemId)).not.toContain(255729);
  });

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

    // Verify Rare/Epic non-suffixed BoE Gear (cls=2/4, q>=3) is included in Cross-House arbitrage while green gear (q=2) stays excluded
    const gearDeals = buildCrossHouseDeals({
      horde: {
        ts,
        fields,
        rows: [
          [16713, "", "", "Shadowcraft Belt", 4, "", 3, 330_000, 330_000, 26, 26, 29.2, 0.45],
          [9991, "", "", "Random Green Pants", 4, "", 2, 50_000, 50_000, 5, 5, 10, 0.4]
        ]
      },
      neutral: {
        ts,
        fields,
        rows: [
          [16713, "", "", "Shadowcraft Belt", 4, "", 3, 83_000, 83_000, 4, 4, 29.2, 0.45],
          [9991, "", "", "Random Green Pants", 4, "", 2, 10_000, 10_000, 2, 2, 10, 0.4]
        ]
      },
      alliance: {
        ts,
        fields,
        rows: [
          [16713, "", "", "Shadowcraft Belt", 4, "", 3, 280_000, 280_000, 20, 20, 29.2, 0.45],
          [9991, "", "", "Random Green Pants", 4, "", 2, 40_000, 40_000, 3, 3, 10, 0.4]
        ]
      }
    });
    const belt = gearDeals.find(d => d.id === 16713 && d.buyHouse === "neutral" && d.sellHouse === "horde");
    expect(belt).toBeDefined();
    expect(belt?.isGear).toBe(true);
    expect(belt?.sellability).toBe("verified");
    expect(gearDeals.find(d => d.id === 9991)).toBeUndefined();
  });

  it("caps cooldown crafts (Mooncloth 96h CD) to qty 1 in Run Session instead of 20x demand", () => {
    const mooncloth: CraftingDeal = {
      ...sampleCraft,
      id: 14342,
      productId: 14342,
      name: "Mooncloth",
      recipeName: "Mooncloth",
      profession: "tailoring",
      cooldownHours: 96,
      cooldownDays: 4,
      cost: 20_598,
      floor: 667_076,
      gross: 667_076,
      net: 633_722,
      profit: 613_124,
      roi: 29.7,
      demand: 80
    };
    const res = buildSessionQueue(
      {
        craftingDeals: [mooncloth],
        crossHouseDeals: [],
        opportunities: [],
        darkmoonReport: null,
        historicalDips: [],
        sniperDeals: [],
        reverseOpportunities: [],
        historyMap: null,
        houseFloors: new Map([[14342, { horde: 667_076 }]])
      },
      {
        budgetGold: 200,
        useBlackwater: false,
        myProfessions: {},
        isLocalLiveScan: false
      }
    );
    const play = res.plays.find(p => p.itemId === 14342)!;
    expect(play).toBeDefined();
    expect(play.qty).toBe(1);
    expect(play.actionStep).toContain("1× (4d CD)");
  });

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
