import { describe, expect, it, vi } from "vitest";
import sellbacksJson from "../public/vendor-sell-values.json";
import vendorsJson from "../public/vendor-items.json";
import { auctionatorToScan } from "../src/domain/auctionator.ts";
import {
  buildCraftingDeals,
  CRAFT_GEAR_META,
  deriveRecipeSkill,
  filterCraftingDeals,
  sharedCooldownGroupFor
} from "../src/domain/crafting.ts";
import { CLASSIC_COOLDOWNS, evaluateCooldowns } from "../src/domain/cooldowns.ts";
import { ALL_CRAFTSMAN_WRITS } from "../src/domain/craftsmanWrits.ts";
import { buildCrossHouseDeals, filterCrossHouseDeals } from "../src/domain/crossHouse.ts";
import {
  buildCraftDisenchantShuffles,
  buildDisenchantSnipes,
  computeExpectedDeValue,
  extractDeMatPrices,
  filterDisenchantDeals
} from "../src/domain/disenchant.ts";
import { buildDurotarSupplyReport } from "../src/domain/durotarSupply.ts";
import { buildDarkmoonMarketReport, DMF_SPECIAL_ITEMS } from "../src/domain/events.ts";
import { buildGoldCampaign } from "../src/domain/goldCampaign.ts";
import {
  buildBwMetaMap,
  buildHistoricalDipDeals,
  buildHistoryMap,
  type BulkHistoryFeed
} from "../src/domain/history.ts";
import { parseUmbralTooltipPayload } from "../src/domain/itemTooltip.ts";
import { buildReverseOpportunities } from "../src/domain/opportunities.ts";
import { buildRareVendorSpawns, RARE_VENDOR_SPAWNS } from "../src/domain/rareVendors.ts";
import { buildMarketSeasonality, fetchMarketIntradayClock } from "../src/domain/sellTiming.ts";
import { buildSniperDeals, filterSniperDeals, type SniperDeal } from "../src/domain/sniper.ts";
import { isLikelyAllianceOnlyVendor, isLimitedStockVendorItem } from "../src/domain/vendorWaypoints.ts";
import type { AuctionScan, CraftingDeal, CraftingRecipeFeed, HouseKey, SellbackCatalog, VendorCatalog } from "../src/domain/types.ts";

describe("Deep-dive audit regressions", () => {
  it("deduplicates mutually exclusive Alchemy Transmute CDs in Gold Goal and caps 1h transmutes", () => {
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

  it("blocks Helenia Olden (4897), marks all 37 rare spawns as limitedStock, caps DE mats at 1.15x max(med14d, avg7d), and rejects Market Dip falling knives & slow Sniper hot tiers", () => {
    expect(isLikelyAllianceOnlyVendor(4897, 2, 12239)).toBe(true);
    for (const spawn of RARE_VENDOR_SPAWNS) {
      expect(isLimitedStockVendorItem(spawn.id)).toBe(true);
    }

    // DE mat 1.15x cap: Nexus Crystal live 68g vs 58.9g med14d -> capped to round(58.9g * 1.15) = 67.735g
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
    expect(dePrices.get(20725)).toBe(Math.round(589_000 * 1.15));

    const dips = buildHistoricalDipDeals(scan, histMap);
    expect(dips.some(d => d.id === 252939)).toBe(false);

    const snipers = buildSniperDeals(scan);
    const deepfury = snipers.find(s => s.id === 13120);
    expect(deepfury?.tier).toBe("watch");
  });

  it("surfaces 14d-median BoE dips and 1-listing history-backed Epics in AH Gear Sniper while blocking falling knives", () => {
    const startSec = Math.floor(Date.UTC(2026, 10, 20) / 1000);
    const days = Array.from({ length: 14 }, (_, i) => startSec + i * 86400);
    const histMap = buildHistoryMap({
      days,
      fields: ["minp", "mkt", "med", "qty"],
      items: {
        // Multi-day dip where live market collapsed to floor (213g) vs steady 280g 14d floor
        "18511": days.map((_, i) => {
          const p = i < 12 ? 2_800_000 : 2_130_000;
          return [p, p, p, 3];
        }),
        // 1-listing epic snipe backed by 14d history
        "14551": days.map((_, i) => {
          const p = i < 13 ? 12_000_000 : 8_000_000;
          return [p, p, p, 2];
        }),
        // Crashing falling knife (-62% over 7d with heavy stock)
        "16717": days.map((_, i) => {
          const p = i < 7 ? 150_000 : Math.round(150_000 - (i - 7) * 16_000);
          return [p, p, p, 110];
        })
      }
    });

    const hordeScan: AuctionScan = {
      ts: Math.floor(Date.now() / 1000),
      fields: ["id", "bkey", "sfx", "name", "cls", "q", "ilvl", "req", "minp", "mkt", "med", "chg24", "n", "qty", "sold_per_day", "sale_rate"],
      rows: [
        [18511, "", "", "Shifting Cloak", 4, 4, 62, 57, 2_130_000, 2_130_000, 2_130_000, -10, 3, 3, 0.4, 0.12],
        [14551, "", "", "Edgemaster's Handguards", 4, 4, 49, 44, 8_000_000, 8_000_000, 8_000_000, -33, 1, 1, 0.3, 0.25],
        [16717, "", "", "Wildheart Gloves", 4, 3, 59, 54, 49_000, 55_000, 55_000, -5, 110, 112, 10.1, 0.56]
      ]
    };

    const deals = buildSniperDeals(hordeScan, null, histMap);
    const cloak = deals.find(d => d.id === 18511);
    expect(cloak).toBeDefined();
    expect(cloak?.targetResale).toBe(2_800_000);
    expect(cloak?.tier).toBe("hot");
    expect(cloak?.histMed14d).toBe(2_800_000);

    const edgies = deals.find(d => d.id === 14551);
    expect(edgies).toBeDefined();
    expect(edgies?.tier).toBe("hot");

    // Falling knife must be rejected
    expect(deals.some(d => d.id === 16717)).toBe(false);
  });

  it("evaluates all 150 Craftsman's Writs with exact quest-item qty, Coin Pouch net rebate, Craft vs Buy, and Zone Bundles", () => {
    expect(ALL_CRAFTSMAN_WRITS.length).toBe(150);
    const solidShot = ALL_CRAFTSMAN_WRITS.find(w => w.writId === 264037);
    expect(solidShot?.reqQty).toBe(200);

    const scan: AuctionScan = {
      ts: Math.floor(Date.now() / 1000),
      fields: ["id", "bkey", "sfx", "name", "cls", "q", "minp", "qty", "sold_per_day", "icon"],
      rows: [
        // Two cheap Feralas writs (same NPC Scout Raroul)
        [264084, "", "", "Craftsman's Writ: Catseye Ultra Goggles", 12, 3, 4_600, 5, 2.0, "inv_scroll_03"],
        [10501, "", "", "Catseye Ultra Goggles", 4, 2, 6_100, 8, 1.5, "inv_helmet_47"],
        [264060, "", "", "Craftsman's Writ: Catseye Draught", 12, 3, 10_700, 6, 2.0, "inv_scroll_03"],
        [10592, "", "", "Catseye Draught", 0, 1, 400, 20, 4.0, "inv_potion_36"],
        // 1c trap writ whose quest item costs 24g!
        [264142, "", "", "Craftsman's Writ: Tranquil Mechanical Yeti", 12, 3, 1, 12, 0.5, "inv_scroll_03"],
        [21277, "", "", "Tranquil Mechanical Yeti", 15, 2, 240_000, 3, 0.4, "ability_hunter_pet_gorilla"]
      ]
    };
    const fakeCrafts = [
      {
        productId: 10501,
        profession: "engineering",
        name: "Catseye Ultra Goggles",
        cost: 3_500,
        floor: 6_100,
        profit: 2_295,
        demand: 1.5,
        icon: ""
      }
    ] as unknown as CraftingDeal[];

    const report = buildDurotarSupplyReport(scan, fakeCrafts);
    expect(report.evaluatedWrits.length).toBe(150);

    const goggles = report.evaluatedWrits.find(w => w.writId === 264084)!;
    const yeti = report.evaluatedWrits.find(w => w.writId === 264142)!;
    expect(goggles.grossBuyCost).toBe(10_700);
    expect(goggles.netBuyCost).toBe(10_700 - 7_509);
    expect(goggles.bestItemSource).toBe("craft");
    expect(goggles.grossBestCost).toBe(4_600 + 3_500);

    // Goggles must rank FAR ahead of the 1c / 24g Yeti trap!
    expect(report.evaluatedWrits.indexOf(goggles)).toBeLessThan(report.evaluatedWrits.indexOf(yeti));

    // Feralas zone bundle combines both Feralas writs
    const feralas = report.writZoneBundles.find(b => b.zone === "Feralas");
    expect(feralas).toBeDefined();
    expect(feralas?.writs.length).toBe(2);
    expect(feralas?.sameNpcCount).toBe(2);
  });

  it("surfaces BW->Horde Darkmoon Card repricing, 3-day uptrends, safe-at-14d-med profits, and BW-only deals while keeping thin fake reset traps as ghost", () => {
    const startSec = Math.floor(Date.UTC(2026, 10, 20) / 1000);
    const days = Array.from({ length: 14 }, (_, i) => startSec + i * 86400);
    const ts = startSec + 14 * 86400;
    const fields = ["id", "bkey", "sfx", "name", "cls", "icon", "q", "minp", "mkt", "qty", "n", "sold_per_day", "sale_rate"];

    const histFeed: BulkHistoryFeed = {
      days,
      fields: ["minp", "mkt", "med", "qty"],
      items: {
        // Two of Beasts: DMF event repricing — 14d med 20g, last 3 days settled at 36g (recentEstablished)
        "19229": days.map((_, i) => (i < 11 ? [200_000, 200_000, 200_000, 12] : [360_000, 360_000, 360_000, 14])),
        // Four of Beasts: sudden multi-house event shift — 14d med 18g, live 38g on Horde & Alliance with deep depth (deepMultiHouseShift)
        "19231": days.map(() => [180_000, 180_000, 180_000, 15]),
        // Flurry Axe: 3-day uptrend — 14d med 500g, last 3 days 650g (650g*0.95=617.5g > 600g BW buy!), live Horde 720g vs BW 600g (would fail 14d reset trap without hordeMed3d baseline!)
        "871": days.map((_, i) => (i < 11 ? [5_000_000, 5_000_000, 5_000_000, 6] : [6_500_000, 6_500_000, 6_500_000, 6])),
        // Safe-at-14d-median profit: 14d med 10g, live Horde spiked to 22g (2.2x), BW buy 6g -> still +3.5g even at 14d med! Never ghost!
        "77701": days.map(() => [100_000, 100_000, 100_000, 6]),
        // BW-listed / Horde-unlisted item backed by 10/14d Horde history at 15g med vs BW 8g buy
        "77702": days.map((_, i) => (i < 10 ? [150_000, 150_000, 150_000, 4] : null)),
        // Thin single-goblin fake reset trap: Cracked Crab Pincer — 14d med 4s, Horde spiked to 12g (300x), Alliance still 4s, n=2, 0.1/d
        "77703": days.map(() => [400, 400, 400, 2])
      }
    };
    const historyMap = buildHistoryMap(histFeed);

    const deals = buildCrossHouseDeals(
      {
        horde: {
          ts,
          fields,
          rows: [
            [19229, "", "", "Two of Beasts", 0, "", 3, 380_000, 360_000, 14, 12, 6.5, 0.4],
            [19231, "", "", "Four of Beasts", 0, "", 3, 380_000, 370_000, 16, 12, 4.5, 0.35],
            [871, "", "", "Flurry Axe", 2, "", 4, 7_200_000, 6_800_000, 6, 6, 2.2, 0.3],
            [77701, "", "", "Safe Margin Recipe", 9, "", 2, 220_000, 200_000, 4, 3, 2.0, 0.3],
            [77703, "", "", "Cracked Crab Pincer", 7, "", 1, 120_000, 80_000, 2, 2, 0.1, 0.05]
          ]
        },
        neutral: {
          ts,
          fields,
          rows: [
            [19229, "", "", "Two of Beasts", 0, "", 3, 285_000, 285_000, 3, 3, 6.5, 0.4],
            [19231, "", "", "Four of Beasts", 0, "", 3, 278_000, 278_000, 3, 3, 4.5, 0.35],
            [871, "", "", "Flurry Axe", 2, "", 4, 6_000_000, 6_000_000, 1, 1, 2.2, 0.3],
            [77701, "", "", "Safe Margin Recipe", 9, "", 2, 60_000, 60_000, 2, 2, 2.0, 0.3],
            [77702, "", "", "Unlisted Horde Gem", 7, "", 3, 80_000, 80_000, 3, 2, 3.0, 0.4],
            [77703, "", "", "Cracked Crab Pincer", 7, "", 1, 10_000, 10_000, 2, 1, 0.1, 0.05]
          ]
        },
        alliance: {
          ts,
          fields,
          rows: [
            [19229, "", "", "Two of Beasts", 0, "", 3, 370_000, 360_000, 15, 12, 6.5, 0.4],
            [19231, "", "", "Four of Beasts", 0, "", 3, 360_000, 355_000, 14, 11, 4.5, 0.35],
            [871, "", "", "Flurry Axe", 2, "", 4, 7_000_000, 6_900_000, 5, 5, 2.2, 0.3],
            [77701, "", "", "Safe Margin Recipe", 9, "", 2, 110_000, 110_000, 5, 4, 2.0, 0.3],
            [77703, "", "", "Cracked Crab Pincer", 7, "", 1, 400, 400, 8, 5, 0.1, 0.05]
          ]
        }
      },
      { historyMap }
    );

    const bwToHorde = (id: number) => deals.find(d => d.id === id && d.buyHouse === "neutral" && d.sellHouse === "horde");

    const twoBeasts = bwToHorde(19229)!;
    expect(twoBeasts).toBeDefined();
    expect(twoBeasts.sellability).toBe("verified");
    expect(twoBeasts.profit).toBe(Math.floor(380_000 * 0.95) - 285_000);

    const fourBeasts = bwToHorde(19231)!;
    expect(fourBeasts).toBeDefined();
    expect(fourBeasts.sellability).toBe("speculative");
    expect(fourBeasts.sellabilityReason).toContain("Event / recent repricing");

    const flurryAxe = bwToHorde(871)!;
    expect(flurryAxe).toBeDefined();
    expect(flurryAxe.sellability).toBe("verified");
    expect(flurryAxe.isGear).toBe(true);

    const safeAtMed = bwToHorde(77701)!;
    expect(safeAtMed).toBeDefined();
    expect(safeAtMed.sellability).not.toBe("ghost");
    expect(safeAtMed.sellabilityReason).toContain("14d med");

    const unlistedHorde = bwToHorde(77702)!;
    expect(unlistedHorde).toBeDefined();
    expect(unlistedHorde.resale).toBe(150_000);
    expect(unlistedHorde.stockQty).toBe(0);
    expect(unlistedHorde.stockDays).toBe(0);
    expect(unlistedHorde.sellAuctions).toBe(0);
    expect(unlistedHorde.sellability).toBe("speculative");
    expect(unlistedHorde.sellabilityReason).toContain("Unlisted on Horde AH");

    const crabTrap = bwToHorde(77703)!;
    expect(crabTrap).toBeDefined();
    expect(crabTrap.sellability).toBe("ghost");

    // Default Cross-House filter (hideGhostListings: true, minDaily: 1, maxStockDays: 14) keeps all 5 real deals and hides Cracked Crab Pincer
    const filtered = filterCrossHouseDeals(deals, {
      route: "neutral-horde",
      hideGhostListings: true,
      minDaily: 1,
      maxStockDays: 14
    });
    expect(filtered.map(d => d.id)).toEqual(expect.arrayContaining([19229, 19231, 871, 77701, 77702]));
    expect(filtered.some(d => d.id === 77703)).toBe(false);
  });

  it("sorts AH Gear Sniper deals descending by name when direction='desc'", () => {
    const mkSnipe = (id: number, name: string): SniperDeal => ({
      id,
      name,
      icon: "",
      quality: 3,
      itemLevel: 55,
      reqLevel: 50,
      category: "weapon",
      floor: 100_000,
      market: 160_000,
      median: 160_000,
      targetResale: 160_000,
      netResale: 152_000,
      profit: 52_000,
      roi: 0.52,
      discountPct: 37.5,
      change24: -25,
      demand: 4,
      saleRate: 0.3,
      auctions: 2,
      qty: 2,
      stockDays: 0.5,
      allianceFloor: 155_000,
      tier: "hot",
      reason: "38% under fair value"
    });
    const list = [mkSnipe(1, "Alcor's Sunrazor"), mkSnipe(2, "Krol Blade"), mkSnipe(3, "Zin'rokh")];
    const asc = filterSniperDeals(list, { sort: "name", direction: "asc" });
    const desc = filterSniperDeals(list, { sort: "name", direction: "desc" });
    expect(asc.map(d => d.name)).toEqual(["Alcor's Sunrazor", "Krol Blade", "Zin'rokh"]);
    expect(desc.map(d => d.name)).toEqual(["Zin'rokh", "Krol Blade", "Alcor's Sunrazor"]);
  });

  it("includes Hot Epic BoE snipes with stockDays <= 10 in Gold Campaign while filtering out slower (>10d) or non-epic slow (>3d) snipes", () => {
    const mkEpic = (id: number, name: string, stockDays: number, quality = 4): SniperDeal => ({
      id,
      name,
      icon: "",
      quality,
      itemLevel: 62,
      reqLevel: 57,
      category: "armor",
      floor: 500_000,
      market: 900_000,
      median: 900_000,
      targetResale: 900_000,
      netResale: 855_000,
      profit: 355_000,
      roi: 0.71,
      discountPct: 44,
      change24: -30,
      demand: 0.5,
      saleRate: 0.1,
      auctions: 2,
      qty: Math.max(1, Math.round(stockDays * 0.5)),
      stockDays,
      allianceFloor: 880_000,
      tier: "hot",
      reason: "44% under fair value"
    });

    const plan = buildGoldCampaign(
      {
        opportunities: [],
        craftingDeals: [],
        crossHouseDeals: [],
        reverseOpportunities: [],
        sniperDeals: [
          mkEpic(14551, "Edgemaster's Handguards", 8, 4), // Hot Epic <= 10d: MUST be included!
          mkEpic(14552, "Too Slow Epic", 14, 4), // > 10d: excluded
          mkEpic(14553, "Slow Rare Gear", 6, 3) // Rare > 3d: excluded
        ],
        vendors: null
      },
      {
        targetGold: 1000,
        currentGold: 200,
        workingCapitalGold: "",
        characterLevel: 60,
        strategies: { crafting: false, crossHouse: false, vendor: false, reverse: false, sniper: true },
        professions: []
      }
    );

    expect(plan.plays.some(p => p.itemId === 14551)).toBe(true);
    expect(plan.plays.some(p => p.itemId === 14552)).toBe(false);
    expect(plan.plays.some(p => p.itemId === 14553)).toBe(false);
  });

  it("matches WoW Forever 1.60.1.71346 vendor sellback slash and DB2 per-unit vendor buy prices", () => {
    const sellbacks = sellbacksJson as unknown as SellbackCatalog;
    const vendors = vendorsJson as unknown as VendorCatalog;

    // 1. Dec 2026 80% vendor sellback slash (2g50s -> 50s) on the 6 endgame dungeon reagents + Iron Grenade (1s25c)
    expect(sellbacks.clientBuild).toBe("1.60.1.71346");
    for (const id of [273125, 273127, 273128, 273129, 273130, 273131]) {
      expect(sellbacks.values[id]?.[0]).toBe(5_000);
    }
    expect(sellbacks.values[4390]?.[0]).toBe(125); // Iron Grenade

    // 2. Stack-sold vendor items stored at exact per-unit price (BuyPrice / VendorStackCount)
    expect(vendors[3371]?.price).toBe(4); // Empty Vial (20c / 5)
    expect(vendors[3372]?.price).toBe(40); // Leaded Vial (2s / 5)
    expect(vendors[8925]?.price).toBe(500); // Crystal Vial (25s / 5)
    expect(vendors[18256]?.price).toBe(6_000); // Imbued Vial (3g / 5)
    expect(vendors[2678]?.price).toBe(2); // Mild Spices (10c / 5)
    expect(vendors[159]?.price).toBe(5); // Refreshing Spring Water (25c / 5)
    expect(vendors[8766]?.price).toBe(800); // Morning Glory Dew (40s / 5)
    expect(vendors[21177]?.price).toBe(150); // Symbol of Kings (30s / 20)

    // 3. Single-unit DB2 corrections (reputation skew, throwing weapons, Forever mounts, recipes)
    expect(vendors[18567]?.price).toBe(150_000); // Elemental Flux (15g)
    expect(vendors[17030]?.price).toBe(2_000); // Ankh (20s)
    expect(vendors[16583]?.price).toBe(10_000); // Demonic Figurine (1g)
    expect(vendors[215369]?.price).toBe(700); // Pattern: Invoker's Cord (7s)
    expect(vendors[15326]?.price).toBe(24_811); // Gleaming Throwing Axe
    expect(vendors[18796]?.price).toBe(2_000_000); // Horn of the Swift Brown Wolf (200g)

    // 4. Zero vendor-items entries may have corrupted buy <= verified sellback
    for (const [idStr, v] of Object.entries(vendors)) {
      const sb = sellbacks.values[Number(idStr)]?.[0] ?? 0;
      if (sb > 0) {
        expect(v.price).toBeGreaterThan(sb);
      }
    }

    // 5. Hardcoded rare vendor & DMF costs synced with DB2
    expect(RARE_VENDOR_SPAWNS.find(r => r.id === 215369)?.baseCost).toBe(700);
    expect(DMF_SPECIAL_ITEMS.find(i => i.id === 19221)?.vendorCost).toBe(50);

    // 6. Umbral tooltip parser overrides stale pre-slash sell price with verified DB2 sellback
    const tip = parseUmbralTooltipPayload(
      273127,
      {
        id: 273127,
        name: "Golem Heart",
        q: 2,
        lines: [{ k: "money", t: "Sell Price:", m: 25_000 }]
      },
      5_000
    );
    const sellLine = tip.lines.find(l => l.tone === "sellprice");
    expect(sellLine?.copperValue).toBe(5_000);
  });

  it("enforces local-scan crafting spike parity, Bottomless Bag troll guard, self-crafted sub-mats, and skill=null yellow/grey fallback", () => {
    const startSec = Math.floor(Date.UTC(2026, 10, 20) / 1000);
    const days = Array.from({ length: 14 }, (_, i) => startSec + i * 86400);
    const histMap = buildHistoryMap({
      days,
      fields: ["minp", "mkt", "med", "qty"],
      items: {
        // Goblin Jumper Cables XL: steady 5g 14d median, temporarily reset to 7g (1.4x) while mat cost is 5.5g
        "18587": days.map((_, i) => [i === 13 ? 70_000 : 50_000, 50_000, 50_000, 10])
      }
    });

    const houseFloors = new Map<number, Partial<Record<HouseKey, number>>>([
      // Bottomless Bag: 1,750g Horde (qty=1, demand=0.138/d) vs 600g Alliance (2.92x, below 3.5x generic threshold)
      [14156, { horde: 17_500_000, alliance: 6_000_000 }]
    ]);

    const feed: CraftingRecipeFeed = {
      recipes: [
        // Sub-mat recipe: Bolt of Silk Cloth (4305) from 4x Silk Cloth (4306) => 4 * 40c = 1s 60c vs 8s 75c AH!
        {
          recipe: 1,
          spell: 3839,
          name: "Bolt of Silk Cloth",
          profession: "tailoring",
          skill: 125,
          product: 4305,
          qty: 1,
          reagents: [[4306, 4]],
          taught_by: []
        },
        // Consumer recipe with skill=null + yellow/grey thresholds: Azure Silk Hood (7048) using 2x Bolt of Silk + 2x Blue Dye + 1x Fine Thread
        {
          recipe: 2,
          spell: 8760,
          name: "Azure Silk Hood",
          profession: "tailoring",
          skill: null,
          yellow: 150,
          grey: 190,
          product: 7048,
          qty: 1,
          reagents: [
            [4305, 2],
            [6260, 2],
            [2321, 1]
          ],
          taught_by: []
        },
        // Cross-profession Smelting sub-mat: Mithril Bar (3860) from 1x Mithril Ore (3858)
        {
          recipe: 3,
          spell: 10097,
          name: "Smelt Mithril",
          profession: "mining",
          skill: 175,
          product: 3860,
          qty: 1,
          reagents: [[3858, 1]],
          taught_by: []
        },
        // Engineering recipe consuming Mithril Bar + reset-spiked product (18587)
        {
          recipe: 4,
          spell: 23078,
          name: "Goblin Jumper Cables XL",
          profession: "engineering",
          skill: 265,
          product: 18587,
          qty: 1,
          reagents: [[3860, 10]],
          taught_by: []
        },
        // Bottomless Bag troll spike (14156)
        {
          recipe: 5,
          spell: 18455,
          name: "Bottomless Bag",
          profession: "tailoring",
          skill: 300,
          product: 14156,
          qty: 1,
          reagents: [[14342, 12]],
          taught_by: [14512]
        },
        // Un-sellable Classic Enchanting formula spell (product: null) -> must be omitted from AH profit table
        {
          recipe: 6,
          spell: 20034,
          name: "Enchant Weapon - Crusader",
          profession: "enchanting",
          skill: 300,
          product: null,
          qty: 1,
          reagents: [[14344, 4]],
          taught_by: [16252]
        },
        // BoP crafted epic (Truefaith Vestments 14154) -> flagged isBop=true
        {
          recipe: 7,
          spell: 18457,
          name: "Truefaith Vestments",
          profession: "tailoring",
          skill: 300,
          product: 14154,
          qty: 1,
          reagents: [[14342, 10]],
          taught_by: [14514]
        }
      ]
    };

    const localScan: AuctionScan = {
      source: "local",
      ts: Math.floor(Date.now() / 1000),
      fields: ["id", "bkey", "sfx", "name", "q", "minp", "mkt", "med", "chg24", "qty", "sold_per_day", "sale_rate"],
      rows: [
        [4306, "", "", "Silk Cloth", 1, 40, 45, 45, 0, 200, 500, 0.8],
        [4305, "", "", "Bolt of Silk Cloth", 1, 875, 900, 900, 0, 40, 50, 0.5],
        [6260, "", "", "Blue Dye", 1, 100, 100, 100, 0, 20, 10, 0.4],
        [2321, "", "", "Fine Thread", 1, 200, 200, 200, 0, 20, 10, 0.4],
        [7048, "", "", "Azure Silk Hood", 2, 1_500, 1_500, 1_500, 0, 5, 2, 0.3],
        [3858, "", "", "Mithril Ore", 1, 5_500, 5_500, 5_500, 0, 100, 80, 0.6],
        [3860, "", "", "Mithril Bar", 1, 7_500, 7_500, 7_500, 0, 100, 80, 0.6],
        [18587, "", "", "Goblin Jumper Cables XL", 2, 70_000, 70_000, 70_000, 0, 2, 0.8, 0.25],
        [14342, "", "", "Mooncloth", 2, 450_000, 450_000, 450_000, 0, 30, 40, 0.6],
        [14156, "", "", "Bottomless Bag", 3, 17_500_000, 17_500_000, 17_500_000, 0, 1, 0.138, 0.05],
        [14344, "", "", "Large Brilliant Shard", 3, 45_000, 45_000, 45_000, 0, 50, 40, 0.6]
      ]
    };

    const vendors: VendorCatalog = {
      6260: { price: 50, npc: 3364, npccount: 25 }, // Blue Dye 5s vendor
      2321: { price: 100, npc: 3364, npccount: 25 } // Fine Thread 10s vendor -> Wait: 50c & 100c in test
    };

    const deals = buildCraftingDeals(feed, localScan, "local", {
      vendors,
      useVendorReagents: true,
      historyMap: histMap,
      houseFloors
    });

    // 1. Un-sellable product:null Enchanting formula is excluded
    expect(deals.some(d => d.spell === 20034)).toBe(false);

    // 2. Local scan detects BOTH the 14d median reset loss trap (18587) AND the Bottomless Bag troll spike (14156)!
    const cables = deals.find(d => d.id === 18587)!;
    expect(cables.anomaly.level).toBe("spike");
    // Cross-profession Smelting sub-mat: 10x Mithril Ore (55,000c) instead of 10x Mithril Bar AH (75,000c)
    expect(cables.cost).toBe(55_000);
    expect(cables.materials[0].priceSource).toBe("craft");

    const bag = deals.find(d => d.id === 14156)!;
    expect(bag.anomaly.level).toBe("spike");
    expect(bag.anomaly.reason).toContain("Alliance AH");

    // 3. Self-crafted Bolt of Silk Cloth (2 * 160c = 320c) + vendor dyes/thread (2*50 + 100 = 200c) => total 520c vs 1950c without sub-mats!
    const hood = deals.find(d => d.id === 7048)!;
    expect(hood.cost).toBe(520);
    const boltMat = hood.materials.find(m => m.id === 4305)!;
    expect(boltMat.priceSource).toBe("craft");
    expect(boltMat.craftUnitPrice).toBe(160);
    expect(boltMat.craftIngredients?.[0]).toMatchObject({ id: 4306, quantity: 8, unitPrice: 40 });

    // Disabling craftSubMats falls back to buying Bolt of Silk Cloth directly on AH at 875c/ea
    const dealsNoSub = buildCraftingDeals(feed, localScan, "local", {
      vendors,
      useVendorReagents: true,
      craftSubMats: false
    });
    expect(dealsNoSub.find(d => d.id === 7048)?.cost).toBe(2 * 875 + 200);

    // 4. skill=null fallback from yellow=150, grey=190 => derived skill 130 (estimated=true), stays visible at maxSkill=200!
    expect(deriveRecipeSkill({ skill: null, yellow: 150, grey: 190 })).toEqual({
      skill: 130,
      estimated: true
    });
    expect(hood.skill).toBe(130);
    expect(hood.skillEstimated).toBe(true);
    const filteredAt200 = filterCraftingDeals(deals, { maxSkill: 200, hideSpikes: true, hideBop: true });
    expect(filteredAt200.some(d => d.id === 7048)).toBe(true);
    expect(filteredAt200.some(d => d.id === 14156)).toBe(false);
    expect(filteredAt200.some(d => d.id === 14154)).toBe(false);

    // 5. BoP tagging on Truefaith Vestments
    const truefaith = deals.find(d => d.id === 14154)!;
    expect(truefaith.isBop).toBe(true);
    expect(truefaith.floor).toBeNull();
  });

  it("verifies DB2 craftGearMeta unlisted items & ilvls, bidirectional 3:1 essence conversion, smart 7d/14d DE mat cap, and BoP filtering", () => {
    // 1. Verify DB2 craft-gear-meta accuracy on previously broken/missing craftable gear
    expect(CRAFT_GEAR_META["215366"]).toEqual([4, 1, 6, 2, 30, 2]); // Invoker's Cord (iLvl 30 BoE)
    expect(CRAFT_GEAR_META["10504"]).toEqual([4, 1, 1, 3, 49, 2]); // Green Lens (iLvl 49 Rare BoE)
    expect(CRAFT_GEAR_META["12406"]).toEqual([4, 4, 6, 2, 50, 2]); // Thorium Belt (iLvl 50, not 48)
    expect(CRAFT_GEAR_META["13856"]).toEqual([4, 1, 6, 2, 51, 2]); // Runecloth Belt (iLvl 51, not 53)
    expect(CRAFT_GEAR_META["3844"]).toEqual([4, 3, 5, 3, 36, 2]); // Green Iron Hauberk (Rare q=3 iLvl 36)
    expect(CRAFT_GEAR_META["250500"]).toEqual([4, 3, 1, 3, 30, 1]); // Protector's Chain Helm (BoP bonding=1)

    // 2. Smart 7d/14d DE cap + Bidirectional 3:1 essence conversion:
    //    - Dream Dust (11176): med14d=1500, but steady 7d demand rose to 2200 -> preserved up to round(2200 * 1.15) = 2530
    //    - Lesser Eternal (16202) = 12,000c, Greater Eternal (16203) = 32,000c -> 1 Greater -> 3 Lesser lifts Greater to 36,000c!
    //    - Lesser Astral (10998) = 4,000c, Greater Astral (11082) = 30,000c -> 3 Lesser -> 1 Greater lifts Lesser to 10,000c!
    const startSec = Math.floor(Date.UTC(2026, 10, 20) / 1000);
    const days = Array.from({ length: 14 }, (_, i) => startSec + i * 86400);
    const histMap = buildHistoryMap({
      days,
      fields: ["minp", "mkt", "med", "qty"],
      items: {
        "11176": days.map((_, i) => {
          const p = i < 7 ? 1_500 : 2_200;
          return [p, p, p, 200];
        })
      }
    });
    const scan: AuctionScan = {
      ts: Math.floor(Date.now() / 1000),
      fields: ["id", "bkey", "sfx", "name", "q", "cls", "minp", "qty", "sold_per_day"],
      rows: [
        [11176, "", "", "Dream Dust", 1, 7, 2_250, 300, 180],
        [16202, "", "", "Lesser Eternal Essence", 2, 7, 12_000, 80, 90],
        [16203, "", "", "Greater Eternal Essence", 2, 7, 32_000, 60, 120],
        [10998, "", "", "Lesser Astral Essence", 2, 7, 4_000, 50, 30],
        [11082, "", "", "Greater Astral Essence", 2, 7, 30_000, 40, 40],
        [11083, "", "", "Soul Dust", 1, 7, 1_500, 200, 90],
        [11084, "", "", "Large Glimmering Shard", 3, 7, 9_500, 40, 25],
        [11178, "", "", "Large Radiant Shard", 3, 7, 12_500, 40, 35],
        // Crafting reagents ONLY — notice Invoker's Cord (215366), Green Lens (10504), and Protector's Chain Helm (250500) are UNLISTED on AH!
        [4306, "", "", "Silk Cloth", 1, 7, 40, 500, 400],
        [4305, "", "", "Bolt of Silk Cloth", 1, 7, 875, 50, 40],
        [10558, "", "", "Gold Power Core", 1, 7, 2_000, 30, 10],
        [2840, "", "", "Copper Bar", 1, 7, 100, 200, 100]
      ]
    };

    const matPrices = extractDeMatPrices(scan, histMap);
    expect(matPrices.get(11176)).toBe(2_250); // Not crushed down to 1500 * 1.05!
    expect(matPrices.get(16203)).toBe(36_000); // 1 Greater -> 3 Lesser (3 * 12,000)
    expect(matPrices.get(10998)).toBe(10_000); // 3 Lesser -> 1 Greater (floor(30,000 / 3))

    // 3. Unlisted BoE + BoP Craft -> DE shuffles with self-crafted sub-mats & clean itemCatalog handling
    const recipeFeed: CraftingRecipeFeed = {
      recipes: [
        {
          recipe: 10,
          spell: 3839,
          name: "Bolt of Silk Cloth",
          profession: "tailoring",
          skill: 125,
          product: 4305,
          qty: 1,
          reagents: [[4306, 4]],
          taught_by: []
        },
        {
          recipe: 11,
          spell: 401001,
          name: "Invoker's Cord",
          profession: "tailoring",
          skill: 150,
          product: 215366,
          qty: 1,
          reagents: [[4305, 3]],
          taught_by: [215369]
        },
        {
          recipe: 12,
          spell: 12584,
          name: "Green Lens",
          profession: "engineering",
          skill: null,
          yellow: 265,
          grey: 285,
          product: 10504,
          qty: 1,
          reagents: [[10558, 1]],
          taught_by: []
        },
        {
          recipe: 13,
          spell: 450001,
          name: "Protector's Chain Helm",
          profession: "blacksmithing",
          skill: 165,
          product: 250500,
          qty: 1,
          reagents: [[2840, 5]],
          taught_by: []
        }
      ]
    };

    const shufflesAll = buildCraftDisenchantShuffles(recipeFeed, scan, {
      matPrices,
      includeBop: true,
      itemCatalog: {
        items: [
          [215366, "Invoker's Cord", "Armor"],
          [10504, "Green Lens", "Armor"],
          [250500, "Protector's Chain Helm", "Armor"]
        ]
      }
    });

    const invoker = shufflesAll.find(d => d.id === 215366)!;
    expect(invoker).toBeDefined();
    expect(invoker.isBop).toBe(false);
    expect(invoker.cost).toBe(3 * 160); // 3x self-crafted Bolt of Silk Cloth!
    expect(invoker.usesCraftedSubMat).toBe(true);
    expect(invoker.icon).toBe(""); // Never corrupted to "Armor" from itemCatalog!

    const greenLens = shufflesAll.find(d => d.id === 10504)!;
    expect(greenLens).toBeDefined();
    expect(greenLens.quality).toBe(3);
    expect(greenLens.itemLevel).toBe(49);
    expect(greenLens.recipeSkill).toBe(255);
    expect(greenLens.recipeSkillEstimated).toBe(true);

    const bopHelm = shufflesAll.find(d => d.id === 250500)!;
    expect(bopHelm).toBeDefined();
    expect(bopHelm.isBop).toBe(true);

    // Default filterDisenchantDeals hides BoP unless includeBop=true
    expect(filterDisenchantDeals(shufflesAll, { includeBop: false }).some(d => d.id === 250500)).toBe(false);
    expect(filterDisenchantDeals(shufflesAll, { includeBop: true }).some(d => d.id === 250500)).toBe(true);
  });

  it("preserves gear inv slots and handles uncounted quantity=0 entries in auctionatorToScan", () => {
    const parsed: Parameters<typeof auctionatorToScan>[0] = {
      chunks: 1,
      latestDay: 9500,
      latestCount: 4,
      prices: new Map([
        // Gear present in onlineScan as a random-suffix variant only (inv=1 Head)
        [10504, { price: 3_000, day: 9500, quantity: 0 }],
        // Gear completely offline — falls back to CRAFT_GEAR_META (Thorium Belt 12406: inv=6 Waist, q=2, ilvl=50)
        [12406, { price: 4_000, day: 9500, quantity: 0 }],
        // DE mat + crafting reagent with quantity=0 (min-buyout-only scan)
        [11178, { price: 15_000, day: 9500, quantity: 0 }],
        [12359, { price: 800, day: 9500, quantity: 0 }]
      ])
    };
    const onlineScan: AuctionScan = {
      ts: 1_796_500_000,
      fields: ["id", "bkey", "sfx", "name", "q", "icon", "cls", "sub", "ilvl", "req", "minp", "mkt", "med", "qty", "n", "chg24", "inv", "sold_per_day", "sale_rate", "avg_sale"],
      rows: [
        [10504, "b1", "772", "Green Lens of the Eagle", 3, "inv_helmet_44", 4, 1, 49, 44, 9_500, 9_500, 9_500, 2, 2, 0, 1, 0.5, 0.2, 9_500]
      ]
    };

    const localScan = auctionatorToScan(parsed, onlineScan, Date.now());
    const idx = Object.fromEntries(localScan.fields.map((f, i) => [f, i]));
    const lensRow = localScan.rows.find(r => r[idx.id] === 10504)!;
    const beltRow = localScan.rows.find(r => r[idx.id] === 12406)!;
    const barRow = localScan.rows.find(r => r[idx.id] === 12359)!;

    // Both online-variant gear and offline DB2 gear keep non-zero equip inv slots!
    expect(lensRow[idx.inv]).toBe(1);
    expect(beltRow[idx.inv]).toBe(6);
    expect(beltRow[idx.ilvl]).toBe(50);

    // Offline uncounted reagent gets qty=1 + stock_source="local-uncounted" instead of 0
    expect(barRow[idx.qty]).toBe(1);
    expect(barRow[idx.stock_source]).toBe("local-uncounted");

    // Verify Disenchant Sniper actually finds Green Lens (30s buyout -> 100% Lg. Radiant Shard 1.425g net) on the converted local scan!
    const matPrices = extractDeMatPrices(localScan);
    const snipes = buildDisenchantSnipes(localScan, matPrices);
    expect(snipes.some(s => s.id === 10504)).toBe(true);

    // Verify Crafting Profits prices a recipe requiring 8x Thorium Bar (12359) on the uncounted local scan without "Only 0 listed"!
    const beltFeed: CraftingRecipeFeed = {
      recipes: [
        {
          recipe: 99,
          spell: 16642,
          name: "Thorium Belt",
          profession: "blacksmithing",
          skill: 250,
          product: 12406,
          qty: 1,
          reagents: [[12359, 8]],
          taught_by: []
        }
      ]
    };
    const localCrafts = buildCraftingDeals(beltFeed, localScan, "local");
    expect(localCrafts[0].cost).toBe(8 * 800);
  });

  it("boosts Dust and Essence DE yields by +0.5 avgQty with Arcane Salvager while leaving Shards and Crystals unchanged", () => {
    const scan: AuctionScan = {
      ts: Math.floor(Date.now() / 1000),
      fields: ["id", "bkey", "sfx", "name", "q", "cls", "sub", "inv", "ilvl", "minp", "qty", "sold_per_day"],
      rows: [
        // DE mats
        [11176, "", "", "Dream Dust", 1, 7, 0, 0, 1, 2_000, 200, 150],
        [16202, "", "", "Lesser Eternal Essence", 2, 7, 0, 0, 1, 10_000, 80, 70],
        [11175, "", "", "Greater Nether Essence", 2, 7, 0, 0, 1, 14_000, 80, 70],
        [11178, "", "", "Large Radiant Shard", 3, 7, 0, 0, 1, 15_000, 50, 40],
        [20725, "", "", "Nexus Crystal", 4, 7, 0, 0, 1, 600_000, 60, 20],
        // Uncommon iLvl 48 weapon (75% Greater Nether 1-2 [avg 1.5], 20% Dream Dust 2-5 [avg 3.5], 5% Lg. Radiant Shard [1])
        [99001, "", "", "Salvager Test Blade", 2, 2, 7, 13, 48, 12_000, 2, 1.0],
        // Rare iLvl 49 helm (100% Large Radiant Shard [1]) — must NOT change with Arcane Salvager!
        [10504, "", "", "Green Lens", 3, 4, 1, 1, 49, 10_000, 2, 0.5],
        // Crafting reagent for craft->DE test (Thorium Belt 12406: Uncommon iLvl 50 Armor)
        [12359, "", "", "Thorium Bar", 1, 7, 0, 0, 1, 800, 200, 100]
      ]
    };

    const matPrices = extractDeMatPrices(scan);

    // 1. Direct computeExpectedDeValue verification
    const wpnBase = computeExpectedDeValue(2, 2, 48, matPrices, false)!;
    const wpnSalv = computeExpectedDeValue(2, 2, 48, matPrices, true)!;

    const essBase = wpnBase.yields.find(y => y.matId === 11175)!;
    const essSalv = wpnSalv.yields.find(y => y.matId === 11175)!;
    expect(essSalv.avgQty).toBeCloseTo(essBase.avgQty + 0.5, 5);

    const dustBase = wpnBase.yields.find(y => y.matId === 11176)!;
    const dustSalv = wpnSalv.yields.find(y => y.matId === 11176)!;
    expect(dustSalv.avgQty).toBeCloseTo(dustBase.avgQty + 0.5, 5);

    const shardBase = wpnBase.yields.find(y => y.matId === 11178)!;
    const shardSalv = wpnSalv.yields.find(y => y.matId === 11178)!;
    expect(shardSalv.avgQty).toBe(shardBase.avgQty); // Shard avgQty unchanged!

    // Exact expected gross delta: 75% * 0.5 * 14,000 + 20% * 0.5 * 2,000 = 5,250 + 200 = +5,450c!
    expect(wpnSalv.gross - wpnBase.gross).toBe(5_450);

    // Rare iLvl 49 (100% Large Radiant Shard) & Epic iLvl 65 (100% Nexus Crystal) are 100% unchanged!
    const rareBase = computeExpectedDeValue(4, 3, 49, matPrices, false)!;
    const rareSalv = computeExpectedDeValue(4, 3, 49, matPrices, true)!;
    expect(rareSalv.gross).toBe(rareBase.gross);
    expect(rareSalv.net).toBe(rareBase.net);

    const epicBase = computeExpectedDeValue(4, 4, 65, matPrices, false)!;
    const epicSalv = computeExpectedDeValue(4, 4, 65, matPrices, true)!;
    expect(epicSalv.gross).toBe(epicBase.gross);

    // 2. AH -> DE Snipes (buildDisenchantSnipes) with arcaneSalvager off vs on
    const snipesOff = buildDisenchantSnipes(scan, matPrices, undefined, "horde", { arcaneSalvager: false });
    const snipesOn = buildDisenchantSnipes(scan, matPrices, undefined, "horde", { arcaneSalvager: true });
    const bladeOff = snipesOff.find(s => s.id === 99001)!;
    const bladeOn = snipesOn.find(s => s.id === 99001)!;
    expect(bladeOff.arcaneSalvager).toBe(false);
    expect(bladeOn.arcaneSalvager).toBe(true);
    expect(bladeOn.profit).toBeGreaterThan(bladeOff.profit);

    const lensOff = snipesOff.find(s => s.id === 10504)!;
    const lensOn = snipesOn.find(s => s.id === 10504)!;
    expect(lensOn.profit).toBe(lensOff.profit);

    // 3. Craft -> DE Shuffles (buildCraftDisenchantShuffles): boosts profit AND unlocks marginal crafts when Arcane Salvager is ON!
    const beltFeed: CraftingRecipeFeed = {
      recipes: [
        {
          recipe: 99,
          spell: 16642,
          name: "Thorium Belt",
          profession: "blacksmithing",
          skill: 250,
          product: 12406,
          qty: 1,
          // Cost = 8 * 800 = 6,400c (profitable both OFF and ON, higher profit ON)
          reagents: [[12359, 8]],
          taught_by: []
        },
        {
          recipe: 100,
          spell: 18405,
          name: "Runecloth Belt",
          profession: "tailoring",
          skill: 255,
          product: 13856,
          qty: 1,
          // Cost = 10 * 800 = 8,000c (unprofitable at base ~7,030c net, unlocked at ~8,186c net with Salvager ON!)
          reagents: [[12359, 10]],
          taught_by: []
        }
      ]
    };
    const craftDeOff = buildCraftDisenchantShuffles(beltFeed, scan, { matPrices, arcaneSalvager: false });
    const craftDeOn = buildCraftDisenchantShuffles(beltFeed, scan, { matPrices, arcaneSalvager: true });
    const thOff = craftDeOff.find(d => d.id === 12406)!;
    const thOn = craftDeOn.find(d => d.id === 12406)!;
    expect(thOff.arcaneSalvager).toBe(false);
    expect(thOn.arcaneSalvager).toBe(true);
    expect(thOn.profit).toBeGreaterThan(thOff.profit);
    expect(craftDeOff.some(d => d.id === 13856)).toBe(false);
    expect(craftDeOn.some(d => d.id === 13856)).toBe(true);
  });

  it("guards buildBwMetaMap on empty BW history, filters buildHistoryMap by calendar cutoff, and passes item id to vendor guard", () => {
    const neutralScan: AuctionScan = {
      ts: Math.floor(Date.now() / 1000),
      fields: ["id", "bkey", "sfx", "name", "minp", "qty", "n"],
      rows: [[14344, "", "", "Large Brilliant Shard", 50_000, 100, 20]]
    };
    const emptyMeta = buildBwMetaMap(
      { horde: neutralScan, alliance: neutralScan, neutral: neutralScan },
      new Map()
    );
    expect(emptyMeta.size).toBe(0);
    expect(buildBwMetaMap({ horde: neutralScan, alliance: neutralScan, neutral: neutralScan }, null).size).toBe(0);

    // Sparse 30-day history where all entries are >14 days old must NOT populate med14d / avg7d
    const startSec = Math.floor(Date.UTC(2026, 9, 1) / 1000);
    const days = Array.from({ length: 30 }, (_, i) => startSec + i * 86_400);
    const sparseFeed: BulkHistoryFeed = {
      days,
      fields: ["minp", "mkt", "med", "qty"],
      items: {
        "99010": days.map((_, i) => (i < 5 ? [10_000, 10_000, 10_000, 10] : null))
      }
    };
    const sparseHist = buildHistoryMap(sparseFeed).get(99010)!;
    expect(sparseHist.points).toHaveLength(5);
    expect(sparseHist.med14d).toBeNull();
    expect(sparseHist.avg7d).toBeNull();
    expect(sparseHist.trend7dPct).toBeNull();

    // Curated Horde-accessible vendor route (e.g. 12239 has Alliance representative NPC in Shatari or GOLD_GOAL_VENDOR_ROUTES)
    // Pass id to isLikelyAllianceOnlyVendor so Horde-accessible GOLD_GOAL_VENDOR_ROUTES item is skipped as a vendor item in 14d Dips
    const dipDays = Array.from({ length: 7 }, (_, i) => startSec + i * 86_400);
    const dipHist = buildHistoryMap({
      days: dipDays,
      fields: ["minp", "mkt", "med", "qty"],
      items: { "6328": dipDays.map(() => [20_000, 20_000, 20_000, 30]) }
    });
    const dipScan: AuctionScan = {
      ts: startSec + 7 * 86_400,
      fields: ["id", "bkey", "sfx", "name", "cls", "minp", "qty", "sold_per_day", "sale_rate"],
      rows: [[6328, "", "", "Recipe: Longjaw Mud Snapper", 9, 4_000, 10, 15, 0.6]]
    };
    const dips = buildHistoricalDipDeals(dipScan, dipHist, null, {
      6328: { price: 400, npc: 4897, npccount: 1 } // Recipe 6328 is in GOLD_GOAL_VENDOR_ROUTES (Horde-accessible!)
    });
    expect(dips.some(d => d.id === 6328)).toBe(false);
  });

  it("does not cache null in fetchMarketIntradayClock when all benchmark fetches fail and avoids fake weekdays in empty seasonality", async () => {
    const origFetch = globalThis.fetch;
    try {
      globalThis.fetch = vi.fn(async () => {
        throw new Error("Network down");
      }) as unknown as typeof fetch;

      await expect(fetchMarketIntradayClock(99116)).rejects.toThrow(/Unable to reach Umbral Market hourly history/);

      // Immediate retry when backend recovers MUST NOT be poisoned by cached null!
      const start = new Date(2026, 10, 30, 0, 0, 0).getTime();
      const hourlyPoints = Array.from({ length: 168 }, (_, h) => {
        const tsMs = start + h * 3600_000;
        const localH = new Date(tsMs).getHours();
        const mult = localH >= 18 && localH <= 20 ? 1.15 : localH >= 3 && localH <= 5 ? 0.88 : 1.0;
        return [Math.floor(tsMs / 1000), Math.round(50_000 * mult), Math.round(50_000 * mult), Math.round(50_000 * mult), 100];
      });
      globalThis.fetch = vi.fn(async () => ({
        ok: true,
        json: async () => ({ res: "1h", fields: ["ts", "minp", "mkt", "med", "qty"], points: hourlyPoints })
      })) as unknown as typeof fetch;

      const recovered = await fetchMarketIntradayClock(99116, start + 18 * 3600_000);
      expect(recovered).not.toBeNull();
      expect(recovered!.bestWindowStart).toBe(18);
    } finally {
      globalThis.fetch = origFetch;
      vi.restoreAllMocks();
    }

    // Seasonality with historyMap.size > 0 but 0 liquid 14d+ items must NOT fabricate Wednesday/Sunday
    const shortDays = Array.from({ length: 5 }, (_, i) => Math.floor(Date.UTC(2026, 10, 1) / 1000) + i * 86_400);
    const shortHist = buildHistoryMap({
      days: shortDays,
      fields: ["minp", "mkt", "med", "qty"],
      items: { "13452": shortDays.map(() => [50_000, 50_000, 50_000, 50]) }
    });
    const scan: AuctionScan = {
      ts: Math.floor(Date.UTC(2026, 10, 6) / 1000),
      fields: ["id", "name", "cls", "minp", "qty", "sold_per_day"],
      rows: [[13452, "Elixir of the Mongoose", 0, 50_000, 50, 10]]
    };
    const report = buildMarketSeasonality(scan, shortHist, null, Date.UTC(2026, 10, 6, 12, 0, 0));
    expect(report.analyzedItems).toBe(0);
    expect(report.verdictSubtitle).not.toContain("Wednesday");
    expect(report.verdictSubtitle).not.toContain("Sunday");
  });

  it("caps sniper yesterday reconstruction against live market/median when unanchored and supports local scan qty depth", () => {
    const onlineNoAnchor: AuctionScan = {
      ts: Math.floor(Date.now() / 1000),
      fields: ["id", "bkey", "sfx", "name", "cls", "q", "ilvl", "req", "minp", "mkt", "med", "chg24", "n", "qty", "sold_per_day", "sale_rate"],
      rows: [
        // Unanchored -85% chg24 revert where mkt & med both sit right at floor (10g) -> must NOT invent 66.7g targetResale!
        [13127, "", "", "Frostreaver Crown", 4, 3, 55, 50, 100_000, 102_000, 102_000, -85, 5, 5, 2.0, 0.4]
      ]
    };
    expect(buildSniperDeals(onlineNoAnchor)).toHaveLength(0);

    // Local Auctionator scan has n=0, source="local", qty>=2 -> allowed without 14d history
    const localScan: AuctionScan = {
      source: "local",
      ts: Math.floor(Date.now() / 1000),
      fields: ["id", "bkey", "sfx", "name", "cls", "q", "ilvl", "req", "minp", "mkt", "med", "chg24", "n", "qty", "sold_per_day", "sale_rate"],
      rows: [
        [2801, "", "", "Blade of Hanna", 2, 4, 64, 59, 4_000_000, 6_000_000, 6_000_000, 0, 0, 3, 0.4, 0.25]
      ]
    };
    const localDeals = buildSniperDeals(localScan);
    expect(localDeals).toHaveLength(1);
    expect(localDeals[0].id).toBe(2801);
  });

  it("carries unrounded raw quantities across nested multi-yield sub-crafts without double-rounding or cost divergence", () => {
    const feed: CraftingRecipeFeed = {
      recipes: [
        // Sub 1: yields 2x Intermediate A from 1x Raw Herb (100c) -> 0.5 Raw Herb (50c) per unit of A
        {
          recipe: 1,
          spell: 90001,
          name: "Intermediate A",
          profession: "alchemy",
          skill: 100,
          product: 91001,
          qty: 2,
          reagents: [[91000, 1]],
          taught_by: []
        },
        // Sub 2: yields 1x Intermediate B from 1x Intermediate A -> 0.5 Raw Herb (50c) per unit of B
        {
          recipe: 2,
          spell: 90002,
          name: "Intermediate B",
          profession: "alchemy",
          skill: 110,
          product: 91002,
          qty: 1,
          reagents: [[91001, 1]],
          taught_by: []
        },
        // Top-level: crafts Final Flask from 4x Intermediate B -> exact 2x Raw Herb = 200c (never 4x = 400c!)
        {
          recipe: 3,
          spell: 90003,
          name: "Final Flask",
          profession: "alchemy",
          skill: 120,
          product: 91003,
          qty: 1,
          reagents: [[91002, 4]],
          taught_by: []
        }
      ]
    };
    const scan: AuctionScan = {
      ts: Math.floor(Date.now() / 1000),
      fields: ["id", "bkey", "sfx", "name", "minp", "mkt", "med", "qty", "sold_per_day", "sale_rate"],
      rows: [
        [91000, "", "", "Raw Herb", 100, 100, 100, 2, 50, 0.8], // Exactly 2 listed on AH!
        [91001, "", "", "Intermediate A", 500, 500, 500, 10, 20, 0.5],
        [91002, "", "", "Intermediate B", 500, 500, 500, 10, 20, 0.5],
        [91003, "", "", "Final Flask", 1000, 1000, 1000, 10, 20, 0.6]
      ]
    };

    const deals = buildCraftingDeals(feed, scan, "horde");
    const finalDeal = deals.find(d => d.productId === 91003)!;
    expect(finalDeal).toBeDefined();
    expect(finalDeal.cost).toBe(200);
    expect(finalDeal.materials[0].priceSource).toBe("craft");
    expect(finalDeal.materials[0].craftIngredients).toEqual([
      expect.objectContaining({ id: 91000, quantity: 2, unitPrice: 100, subtotal: 200 })
    ]);
  });

  it("picks budget-affordable shared cooldown transmutes, expands crafted shoppingTerms, and enforces skill caps on null-skill crafts", () => {
    const mkTransmute = (id: number, name: string, spell: number, cost: number, floor: number): CraftingDeal => ({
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
      cooldownHours: 48,
      cooldownDays: 2,
      materials: [
        {
          id: 4305,
          name: "Bolt of Silk Cloth",
          icon: "",
          quantity: 1,
          unitPrice: cost,
          ahUnitPrice: cost * 2,
          vendorUnitPrice: null,
          priceSource: "craft",
          craftUnitPrice: cost,
          craftRecipeName: "Bolt of Silk Cloth",
          craftIngredients: [
            {
              id: 4306,
              name: "Silk Cloth",
              icon: "",
              quantity: 4,
              unitPrice: Math.floor(cost / 4),
              ahUnitPrice: Math.floor(cost / 4),
              vendorUnitPrice: null,
              priceSource: "ah",
              subtotal: cost,
              listedQty: 100,
              missingReason: ""
            }
          ],
          subtotal: cost,
          listedQty: 50,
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
      demand: 50,
      saleRate: 0.7,
      stockQty: 100,
      stockSource: "online",
      stockDays: 2,
      dailyPotential: Math.floor((Math.floor(floor * 0.95) - cost) / 2),
      cutPercent: 5,
      house: "horde",
      anomaly: { level: "ok", ratio: 1, reason: "" }
    });

    // Arcanite costs 15g (exceeds 5g budget), Essence of Water costs 2g (affordable!)
    const arcanite = mkTransmute(12360, "Arcanite Bar", 17187, 150_000, 400_000);
    const water = mkTransmute(7080, "Essence of Water", 17563, 20_000, 80_000);
    const nullSkillCraft: CraftingDeal = {
      ...mkTransmute(15407, "Cured Rugged Hide", 19047, 10_000, 60_000),
      profession: "leatherworking",
      skill: null,
      cooldownHours: null,
      cooldownDays: null,
      demand: 25
    };

    const budgetPlan = buildGoldCampaign(
      {
        opportunities: [],
        craftingDeals: [arcanite, water, nullSkillCraft],
        crossHouseDeals: [],
        reverseOpportunities: [],
        vendors: null
      },
      {
        targetGold: 1000,
        currentGold: 0,
        workingCapitalGold: 5, // 5g budget
        strategies: { crafting: true, crossHouse: false, vendor: false, reverse: false, sniper: false },
        professions: [],
        professionSkills: { alchemy: 300, leatherworking: 150 } // skill 150 < 300 blocks null-skill recipe!
      }
    );

    const waterPlay = budgetPlan.plays.find(p => p.itemId === 7080);
    expect(waterPlay).toBeDefined();
    expect(waterPlay!.shoppingTerms).toEqual(["Silk Cloth"]);
    expect(budgetPlan.plays.some(p => p.itemId === 12360)).toBe(false);
    expect(budgetPlan.plays.some(p => p.itemId === 15407)).toBe(false);
  });

  it("sums per-row reverse totals, tracks BW-only cooldown mats, filters null stockDays on maxStockDays, and caps DMF deck arb", () => {
    // 1. Reverse flip suffix sum + cheapest suffix name
    const revScan: AuctionScan = {
      ts: Math.floor(Date.now() / 1000),
      fields: ["id", "bkey", "sfx", "name", "minp", "mkt", "qty"],
      rows: [
        [864, "b1", "1185", "Knightly Longsword of the Bear", 9500, 9500, 2], // profit 216 * 2 = 432
        [864, "b2", "1186", "Knightly Longsword of the Monkey", 9200, 9200, 3] // profit 516 * 3 = 1548
      ]
    };
    const rev = buildReverseOpportunities(revScan, {
      values: { 864: [9716, "Knightly Longsword", "Weapon"] }
    });
    expect(rev).toHaveLength(1);
    expect(rev[0].name).toBe("Knightly Longsword of the Monkey");
    expect(rev[0].totalProfit).toBe(432 + 1548);

    // 2. CooldownTracker BW-only mats flag
    const floors = new Map<number, Partial<Record<HouseKey, number>>>([
      [14342, { horde: 700_000 }],
      [14256, { neutral: 20_000 }] // Felcloth ONLY on BW, unlisted on Horde
    ]);
    const cds = evaluateCooldowns(floors, {}, Date.now());
    const mooncloth = cds.find(c => c.def.key === "mooncloth")!;
    expect(mooncloth.usesBhOnlyMats).toBe(true);

    // 3. CrossHouse maxStockDays excludes stockDays === null
    const filteredCross = filterCrossHouseDeals(
      [
        {
          id: 1,
          name: "Null Stock Item",
          category: "supplies",
          icon: "",
          quality: 1,
          buyHouse: "horde",
          sellHouse: "neutral",
          buy: 10_000,
          resale: 30_000,
          resaleAfterCut: 25_500,
          cutPercent: 15,
          profit: 15_500,
          roi: 1.55,
          demand: 0,
          stockQty: 5,
          stockDays: null,
          buyQty: 5,
          buyAuctions: 2,
          sellAuctions: 2,
          saleRate: 0.5,
          market: 30_000,
          avgSale: 30_000,
          otherFactionHouse: "alliance",
          otherFactionFloor: 35_000,
          buyerSavings: 5_000,
          sellability: "verified",
          sellabilityReason: "ok",
          prices: { horde: 10_000, alliance: 35_000, neutral: 30_000 }
        }
      ],
      { maxStockDays: "14", minDaily: "0", minProfit: "0", minRoi: "0" }
    );
    expect(filteredCross).toHaveLength(0);

    // 4. DMF Deck arb uses effectiveDeckResale and 0.95 cap, and honors isWallTrap on specials
    const dmfDays = Array.from({ length: 7 }, (_, i) => Math.floor(Date.UTC(2026, 10, 1) / 1000) + i * 86_400);
    const dmfHist = buildHistoryMap({
      days: dmfDays,
      fields: ["minp", "mkt", "med", "qty"],
      items: {
        // Warlords Deck 19257: 14d med 100g, live 120g (1.2x > 1.15x so effectiveDeckResale capped at 1.1x = 110g)
        "19257": dmfDays.map(() => [1_000_000, 1_000_000, 1_000_000, 5]),
        // Darkmoon Special Reserve 19221: 14d med 2s, today spiked to 20g wall trap!
        "19221": dmfDays.map((_, i) => [i === 6 ? 200_000 : 200, 200, 200, 5])
      }
    });
    const dmfScan: AuctionScan = {
      ts: dmfDays[6] + 3600,
      fields: ["id", "bkey", "sfx", "name", "cls", "q", "minp", "mkt", "med", "qty", "sold_per_day"],
      rows: [
        [19257, "", "", "Warlords Deck", 15, 4, 1_200_000, 1_200_000, 1_200_000, 3, 2],
        [19258, "", "", "Ace of Warlords", 3, 3, 100_000, 100_000, 100_000, 3, 2],
        [19259, "", "", "Two of Warlords", 3, 2, 100_000, 100_000, 100_000, 3, 2],
        [19260, "", "", "Three of Warlords", 3, 2, 100_000, 100_000, 100_000, 3, 2],
        [19261, "", "", "Four of Warlords", 3, 2, 100_000, 100_000, 100_000, 3, 2],
        [19262, "", "", "Five of Warlords", 3, 2, 100_000, 100_000, 100_000, 3, 2],
        [19263, "", "", "Six of Warlords", 3, 2, 100_000, 100_000, 100_000, 3, 2],
        [19264, "", "", "Seven of Warlords", 3, 2, 100_000, 100_000, 100_000, 3, 2],
        [19265, "", "", "Eight of Warlords", 3, 2, 100_000, 100_000, 100_000, 3, 2],
        [19221, "", "", "Darkmoon Special Reserve", 0, 1, 200_000, 200_000, 200_000, 1, 1]
      ]
    };
    const dmfReport = buildDarkmoonMarketReport(dmfScan, { historyMap: dmfHist });
    const deckPlay = dmfReport.topPlays.find(p => p.id === 19257 && p.kind === "deck")!;
    expect(deckPlay).toBeDefined();
    expect(deckPlay.refPrice).toBe(1_100_000);
    expect(deckPlay.maxBuyCap).toBe(Math.floor(1_100_000 * 0.95));

    const reserveRow = dmfReport.exclusives.find(e => e.id === 19221)!;
    expect(reserveRow.signal).toBe("spiked");
    expect(dmfReport.topPlays.some(p => p.id === 19221)).toBe(false);
  });
});
