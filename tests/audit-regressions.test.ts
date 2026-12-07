import { describe, expect, it } from "vitest";
import { buildCraftingDeals, filterCraftingDeals, sharedCooldownGroupFor } from "../src/domain/crafting.ts";
import { CLASSIC_COOLDOWNS, evaluateCooldowns } from "../src/domain/cooldowns.ts";
import { extractDeMatPrices } from "../src/domain/disenchant.ts";
import { buildGoldCampaign } from "../src/domain/goldCampaign.ts";
import { buildHistoricalDipDeals, buildHistoryMap, type BulkHistoryFeed } from "../src/domain/history.ts";
import { buildRareVendorSpawns, RARE_VENDOR_SPAWNS } from "../src/domain/rareVendors.ts";
import { buildSessionQueue } from "../src/domain/sessionQueue.ts";
import { buildSniperDeals } from "../src/domain/sniper.ts";
import { isLikelyAllianceOnlyVendor, isLimitedStockVendorItem } from "../src/domain/vendorWaypoints.ts";
import type { AuctionScan, CraftingDeal, CraftingRecipeFeed, HouseKey } from "../src/domain/types.ts";

describe("Deep-dive audit regressions", () => {
  it("deduplicates mutually exclusive Alchemy Transmute CDs in Gold Goal & Session Queue and caps 1h transmutes", () => {
    const mkTransmute = (
      id: number,
      name: string,
      spell: number,
      cdHours: number,
      cost: number,
      floor: number
    ): CraftingDeal => ({
      id,
      productId: id,
      name,
      category: "crafted",
      icon: "",
      quality: 1,
      recipeName: `Transmute: ${name}`,
      recipeId: id,
      spell,
      profession: "alchemy",
      skill: 275,
      taughtBy: [],
      taughtByNames: [],
      yieldQty: 1,
      cooldownHours: cdHours,
      cooldownDays: cdHours / 24,
      materials: [
        {
          id: 999,
          name: "Mat",
          icon: "",
          quantity: 1,
          unitPrice: cost,
          ahUnitPrice: cost,
          vendorUnitPrice: null,
          priceSource: "ah",
          subtotal: cost,
          listedQty: 100,
          missingReason: ""
        }
      ],
      usesVendorReagent: false,
      cost,
      floor,
      market: floor,
      vendorSellValue: 100,
      vendorBeatsAh: false,
      gross: floor,
      net: Math.floor(floor * 0.95),
      profit: Math.floor(floor * 0.95) - cost,
      roi: (Math.floor(floor * 0.95) - cost) / cost,
      demand: 100,
      saleRate: 0.7,
      stockQty: 300,
      stockSource: "online",
      stockDays: 3,
      dailyPotential: Math.floor((Math.floor(floor * 0.95) - cost) / (cdHours / 24)),
      cutPercent: 5,
      house: "horde",
      anomaly: { level: "ok", ratio: 1, reason: "" }
    });

    const arcanite = mkTransmute(12360, "Arcanite Bar", 17187, 48, 120_000, 366_600);
    const legionite = mkTransmute(251290, "Legionite Bar", 1317279, 48, 163_000, 389_500);
    const water = mkTransmute(7080, "Essence of Water", 17563, 23, 4_400, 60_900);
    const goldBar = {
      ...mkTransmute(3577, "Gold Bar", 11479, 1, 400, 16_000),
      recipeName: "Transmute: Iron to Gold"
    };

    expect(sharedCooldownGroupFor(arcanite)).toBe("alchemy-transmute");
    expect(sharedCooldownGroupFor(legionite)).toBe("alchemy-transmute");
    expect(sharedCooldownGroupFor(water)).toBe("alchemy-transmute");
    expect(sharedCooldownGroupFor(goldBar)).toBe("alchemy-metal-transmute");

    const plan = buildGoldCampaign(
      {
        opportunities: [],
        craftingDeals: [arcanite, legionite, water, goldBar],
        crossHouseDeals: [],
        reverseOpportunities: [],
        vendors: null
      },
      {
        targetGold: 1000,
        currentGold: 200,
        workingCapitalGold: "",
        characterLevel: 60,
        strategies: { crafting: true, crossHouse: false, vendor: false, reverse: false, sniper: false },
        professions: [],
        professionSkills: { alchemy: 300 }
      }
    );

    const majorTransmutes = plan.plays.filter(p => [12360, 251290, 7080].includes(p.itemId));
    expect(majorTransmutes).toHaveLength(1);
    expect(majorTransmutes[0].itemId).toBe(12360); // Only #1 Arcanite Bar kept

    const goldPlay = plan.plays.find(p => p.itemId === 3577);
    if (goldPlay) {
      expect(goldPlay.unitsPerDay).toBeLessThanOrEqual(2); // Never 24/day nonstop
    }

    const sq = buildSessionQueue(
      {
        craftingDeals: [arcanite, legionite, water],
        crossHouseDeals: [],
        opportunities: [],
        darkmoonReport: null,
        historicalDips: [],
        sniperDeals: [],
        reverseOpportunities: [],
        historyMap: null,
        houseFloors: new Map()
      },
      {
        budgetGold: 500,
        useBlackwater: false,
        myProfessions: { alchemy: 300 },
        isLocalLiveScan: false
      }
    );
    expect(sq.plays.filter(p => [12360, 251290, 7080].includes(p.itemId))).toHaveLength(1);
    expect(sq.plays[0].itemId).toBe(12360);
  });

  it("injects Salt Shaker into Crafting Profits and keeps skill=null recipes visible at maxSkill=300", () => {
    const recipeFeed: CraftingRecipeFeed = {
      recipes: [
        {
          recipe: 10756,
          spell: 19047,
          name: "Cured Rugged Hide",
          profession: "leatherworking",
          skill: null,
          product: 15407,
          qty: 2,
          reagents: [[8171, 1], [15409, 1]],
          taught_by: []
        }
      ]
    };
    const scan: AuctionScan = {
      ts: Math.floor(Date.now() / 1000),
      fields: ["id", "bkey", "sfx", "name", "minp", "mkt", "med", "qty", "sold_per_day", "sale_rate"],
      rows: [
        [8150, "", "", "Deeprock Salt", 300, 300, 300, 500, 300, 0.8],
        [15409, "", "", "Refined Deeprock Salt", 440_000, 440_000, 440_000, 350, 120, 0.8],
        [8171, "", "", "Rugged Hide", 500, 500, 500, 500, 200, 0.8],
        [15407, "", "", "Cured Rugged Hide", 240_000, 240_000, 240_000, 350, 120, 0.8]
      ]
    };

    const deals = buildCraftingDeals(recipeFeed, scan, "horde");
    const saltShaker = deals.find(d => d.productId === 15409);
    expect(saltShaker).toBeDefined();
    expect(saltShaker?.cooldownHours).toBe(72);
    expect(saltShaker?.profit).toBeGreaterThan(400_000);

    // At maxSkill=300, skill=null Cured Rugged Hide MUST remain visible
    const filtered300 = filterCraftingDeals(deals, { profession: "leatherworking", maxSkill: 300 });
    expect(filtered300.some(d => d.productId === 15407)).toBe(true);
    expect(filtered300.some(d => d.productId === 15409)).toBe(true);
  });

  it("flags 14d median spikes in Rare Vendor Spawns and Cooldowns and includes Transmute: Legionite", () => {
    expect(CLASSIC_COOLDOWNS.some(c => c.key === "legionite" && c.productId === 251290)).toBe(true);
    expect(CLASSIC_COOLDOWNS.some(c => c.key === "fire-to-earth")).toBe(true);

    const startSec = Math.floor(Date.UTC(2026, 10, 20) / 1000);
    const days = Array.from({ length: 14 }, (_, i) => startSec + i * 86400);
    const histFeed: BulkHistoryFeed = {
      days,
      fields: ["minp", "mkt", "med", "qty"],
      items: {
        "18239": days.map(() => [2_000, 2_000, 2_000, 5]), // 20s 14d median
        "7080": days.map(() => [50_000, 50_000, 50_000, 400]) // 5g 14d median
      }
    };
    const historyMap = buildHistoryMap(histFeed);
    const scan: AuctionScan = {
      ts: Math.floor(Date.now() / 1000),
      fields: ["id", "bkey", "sfx", "name", "minp", "mkt", "med", "chg24", "qty", "sold_per_day", "sale_rate"],
      rows: [[18239, "", "", "Pattern: Shadowskin Gloves", 20_000, 20_000, 20_000, 400, 3, 3.3, 0.4]]
    };

    const rares = buildRareVendorSpawns(scan, { historyMap });
    const shadowskin = rares.find(r => r.id === 18239)!;
    expect(shadowskin.anomaly?.level).toBe("spike");
    expect(shadowskin.med14d).toBe(2_000);

    // Cooldown tracker caps spiked output against 14d median
    const floors = new Map<number, Partial<Record<HouseKey, number>>>([
      [7080, { horde: 150_000 }], // 3x spike vs 5g median
      [12808, { horde: 4_400 }]
    ]);
    const cds = evaluateCooldowns(floors, {}, Date.now(), undefined, historyMap);
    const u2w = cds.find(c => c.def.key === "undeath-to-water")!;
    expect(u2w.isSpiked).toBe(true);
    expect(u2w.hordeNet).toBe(Math.floor(50_000 * 0.95));
  });

  it("blocks Helenia Olden (4897), marks all 37 rare spawns as limitedStock, caps DE mats at 1.05x med14d, and rejects Market Dip falling knives & slow Sniper hot tiers", () => {
    expect(isLikelyAllianceOnlyVendor(4897, 2, 12239)).toBe(true);
    for (const spawn of RARE_VENDOR_SPAWNS) {
      expect(isLimitedStockVendorItem(spawn.id)).toBe(true);
    }

    // DE mat 1.05x cap: Nexus Crystal live 68g vs 58.9g med14d -> capped to ~61.85g
    const startSec = Math.floor(Date.UTC(2026, 10, 20) / 1000);
    const days = Array.from({ length: 14 }, (_, i) => startSec + i * 86400);
    const histMap = buildHistoryMap({
      days,
      fields: ["minp", "mkt", "med", "qty"],
      items: {
        "20725": days.map(() => [589_000, 589_000, 589_000, 100]),
        // Falling knife: steadily slides -45% across the last 7d with 12d overhanging stock
        "252939": days.map((_, i) => {
          const p = i < 7 ? 160_000 : Math.round(160_000 - (i - 7) * 12_000);
          return [p, p, p, 90];
        })
      }
    });
    const scan: AuctionScan = {
      ts: Math.floor(Date.now() / 1000),
      fields: ["id", "bkey", "sfx", "name", "cls", "q", "ilvl", "req", "minp", "mkt", "med", "chg24", "n", "qty", "sold_per_day", "sale_rate"],
      rows: [
        [20725, "", "", "Nexus Crystal", 7, 4, 60, 0, 680_000, 680_000, 680_000, 0, 40, 111, 17, 0.6],
        [252939, "", "", "Pattern: Black Dragonscale Helm", 9, 3, 60, 0, 80_000, 90_000, 90_000, -10, 40, 90, 7.5, 0.3],
        // Slow 14.4d stock non-epic sniper should NOT get tier="hot"
        [13120, "", "", "Deepfury Bracers", 4, 3, 50, 45, 39_900, 58_000, 60_000, -40, 20, 60, 4.1, 0.35]
      ]
    };

    const dePrices = extractDeMatPrices(scan, histMap);
    expect(dePrices.get(20725)).toBe(Math.round(589_000 * 1.05));

    const dips = buildHistoricalDipDeals(scan, histMap);
    expect(dips.some(d => d.id === 252939)).toBe(false);

    const snipers = buildSniperDeals(scan);
    const deepfury = snipers.find(s => s.id === 13120);
    expect(deepfury?.tier).toBe("watch");
  });
});
