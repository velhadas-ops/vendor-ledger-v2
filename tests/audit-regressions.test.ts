import { describe, expect, it } from "vitest";
import sellbacksJson from "../public/vendor-sell-values.json";
import vendorsJson from "../public/vendor-items.json";
import { buildCraftingDeals, filterCraftingDeals, sharedCooldownGroupFor } from "../src/domain/crafting.ts";
import { CLASSIC_COOLDOWNS, evaluateCooldowns } from "../src/domain/cooldowns.ts";
import { ALL_CRAFTSMAN_WRITS } from "../src/domain/craftsmanWrits.ts";
import { buildCrossHouseDeals, filterCrossHouseDeals } from "../src/domain/crossHouse.ts";
import { extractDeMatPrices } from "../src/domain/disenchant.ts";
import { buildDurotarSupplyReport } from "../src/domain/durotarSupply.ts";
import { DMF_SPECIAL_ITEMS } from "../src/domain/events.ts";
import { buildGoldCampaign } from "../src/domain/goldCampaign.ts";
import { buildHistoricalDipDeals, buildHistoryMap, type BulkHistoryFeed } from "../src/domain/history.ts";
import { parseUmbralTooltipPayload } from "../src/domain/itemTooltip.ts";
import { buildRareVendorSpawns, RARE_VENDOR_SPAWNS } from "../src/domain/rareVendors.ts";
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
});
