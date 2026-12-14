import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CRAFTING_CATEGORY_LABELS,
  CRAFTING_SLOT_LABELS,
  buildCraftingDeals,
  classifyCraftItem,
  dealCraftingCategory,
  dealCraftingSlot,
  filterCraftingDeals
} from "../src/domain/crafting.ts";
import {
  buildCraftDisenchantShuffles,
  filterDisenchantDeals
} from "../src/domain/disenchant.ts";
import {
  buildHistoryMap,
  fetchItemHourlyHistory,
  type BulkHistoryFeed
} from "../src/domain/history.ts";
import type {
  AuctionScan,
  CraftingDeal,
  CraftingRecipeFeed
} from "../src/domain/types.ts";

describe("Crafting Category & Gear-Slot Separation", () => {
  it("classifies Helms, Belts, Weapons, Bags, Consumables, Trade Goods, and Enchants across DB2 meta, scan fields, and heuristics", () => {
    // 1) DB2 craft-gear-meta.json exact lookups
    expect(classifyCraftItem(12640, "Lionheart Helm", "blacksmithing")).toEqual({
      category: "armor",
      slot: "head"
    });
    expect(classifyCraftItem(4385, "Green Tinted Goggles", "engineering")).toEqual({
      category: "armor",
      slot: "head"
    });
    expect(classifyCraftItem(13856, "Runecloth Belt", "tailoring")).toEqual({
      category: "armor",
      slot: "waist"
    });
    expect(classifyCraftItem(7944, "Wicked Mithril Blade", "blacksmithing")).toEqual({
      category: "weapon",
      slot: "weapon-1h"
    });
    expect(classifyCraftItem(12784, "Arcanite Reaper", "blacksmithing")).toEqual({
      category: "weapon",
      slot: "weapon-2h"
    });
    expect(classifyCraftItem(11288, "Greater Magic Wand", "enchanting")).toEqual({
      category: "weapon",
      slot: "ranged"
    });
    expect(classifyCraftItem(18168, "Force Reactive Disk", "engineering")).toEqual({
      category: "armor",
      slot: "offhand"
    });
    expect(classifyCraftItem(4381, "Minor Recombobulator", "engineering")).toEqual({
      category: "armor",
      slot: "jewelry"
    });

    // 2) Live scan inv / cls fallback for synthetic custom item IDs not in static JSON
    expect(classifyCraftItem(990001, "Mystery Forged Visor", "blacksmithing", 4, 1)).toEqual({
      category: "armor",
      slot: "head"
    });
    expect(classifyCraftItem(990002, "Mystery Forged Cinch", "leatherworking", 4, 6)).toEqual({
      category: "armor",
      slot: "waist"
    });
    expect(classifyCraftItem(990003, "Mystery Forged Halberd", "blacksmithing", 2, 17)).toEqual({
      category: "weapon",
      slot: "weapon-2h"
    });
    expect(classifyCraftItem(990004, "Mystery Forged Satchel", "tailoring", 1, 18)).toEqual({
      category: "bag",
      slot: "bag"
    });

    // 3) Catalog category + profession + name heuristics for non-gear and fallback gear names
    expect(classifyCraftItem(14155, "Mooncloth Bag", "tailoring")).toEqual({
      category: "bag",
      slot: "bag"
    });
    expect(classifyCraftItem(8217, "Quickdraw Quiver", "leatherworking", null, null, "Quiver")).toEqual({
      category: "bag",
      slot: "bag"
    });
    expect(classifyCraftItem(13452, "Elixir of the Mongoose", "alchemy")).toEqual({
      category: "consumable",
      slot: "consumable"
    });
    expect(classifyCraftItem(13928, "Grilled Squid", "cooking")).toEqual({
      category: "consumable",
      slot: "consumable"
    });
    expect(classifyCraftItem(14530, "Heavy Runecloth Bandage", "first-aid")).toEqual({
      category: "consumable",
      slot: "consumable"
    });
    expect(classifyCraftItem(14048, "Bolt of Runecloth", "tailoring")).toEqual({
      category: "trade-goods",
      slot: "trade-goods"
    });
    expect(classifyCraftItem(12643, "Dense Weightstone", "blacksmithing")).toEqual({
      category: "trade-goods",
      slot: "trade-goods"
    });
    expect(classifyCraftItem(20749, "Brilliant Wizard Oil", "enchanting")).toEqual({
      category: "enchant",
      slot: "enchant"
    });
    expect(classifyCraftItem(990010, "Crimson Silk Hood", "tailoring")).toEqual({
      category: "armor",
      slot: "head"
    });
    expect(classifyCraftItem(990011, "Girdle of Insight", "tailoring")).toEqual({
      category: "armor",
      slot: "waist"
    });

    expect(CRAFTING_SLOT_LABELS.head).toBe("Helm");
    expect(CRAFTING_SLOT_LABELS.waist).toBe("Belt");
    expect(CRAFTING_CATEGORY_LABELS.weapon).toBe("Weapons");
    expect(CRAFTING_CATEGORY_LABELS.bag).toBe("Bags");
    expect(CRAFTING_CATEGORY_LABELS.consumable).toBe("Consumables");
  });

  it("attaches category & slot in buildCraftingDeals and filters accurately by Helm, Belt, Weapons, Bags, and Consumables", () => {
    const recipeFeed: CraftingRecipeFeed = {
      recipes: [
        {
          recipe: 1001,
          spell: 2001,
          name: "White Bandit Mask",
          profession: "tailoring",
          skill: 240,
          product: 10008, // DB2 inv=1 (Helm)
          qty: 1,
          reagents: [[14047, 2]],
          taught_by: []
        },
        {
          recipe: 1002,
          spell: 2002,
          name: "Runecloth Belt",
          profession: "tailoring",
          skill: 255,
          product: 13856, // DB2 inv=6 (Belt)
          qty: 1,
          reagents: [[14047, 3]],
          taught_by: []
        },
        {
          recipe: 1003,
          spell: 2003,
          name: "Wicked Mithril Blade",
          profession: "blacksmithing",
          skill: 235,
          product: 7944, // DB2 cls=2, inv=13 (1H Weapon)
          qty: 1,
          reagents: [[3860, 4]],
          taught_by: []
        },
        {
          recipe: 1004,
          spell: 2004,
          name: "Thorium Greatsword",
          profession: "blacksmithing",
          skill: 260,
          product: 12764, // DB2 cls=2, inv=17 (2H Weapon)
          qty: 1,
          reagents: [[12359, 6]],
          taught_by: []
        },
        {
          recipe: 1005,
          spell: 2005,
          name: "Runecloth Bag",
          profession: "tailoring",
          skill: 260,
          product: 14046,
          qty: 1,
          reagents: [[14047, 5]],
          taught_by: []
        },
        {
          recipe: 1006,
          spell: 2006,
          name: "Elixir of the Mongoose",
          profession: "alchemy",
          skill: 280,
          product: 13452,
          qty: 1,
          reagents: [[13465, 2]],
          taught_by: []
        }
      ]
    };

    const scan: AuctionScan = {
      region: "eu",
      set: "A",
      faction: "horde",
      house: 113,
      ts: 1765700000,
      fields: ["id", "bkey", "sfx", "name", "icon", "q", "cls", "inv", "minp", "qty", "sold_per_day"],
      rows: [
        // Reagents
        [14047, "", 0, "Runecloth", "inv_fabric_purplefire_01", 1, 7, 0, 1200, 500, 900],
        [3860, "", 0, "Mithril Bar", "inv_ingot_06", 1, 7, 0, 2000, 300, 450],
        [12359, "", 0, "Thorium Bar", "inv_ingot_07", 1, 7, 0, 2500, 300, 500],
        [13465, "", 0, "Mountain Silversage", "inv_misc_herb_mountainsilversage", 1, 7, 0, 8000, 120, 250],
        // Products
        [10008, "", 0, "White Bandit Mask", "inv_helmet_30", 2, 4, 1, 18000, 8, 12],
        [13856, "", 0, "Runecloth Belt", "inv_belt_15", 2, 4, 6, 22000, 6, 10],
        [7944, "", 0, "Wicked Mithril Blade", "inv_sword_15", 2, 2, 13, 35000, 4, 6],
        [12764, "", 0, "Thorium Greatsword", "inv_sword_07", 2, 2, 17, 55000, 3, 5],
        [14046, "", 0, "Runecloth Bag", "inv_misc_bag_19", 1, 1, 18, 40000, 25, 45],
        [13452, "", 0, "Elixir of the Mongoose", "inv_potion_32", 1, 0, 0, 45000, 90, 210]
      ]
    };

    const deals = buildCraftingDeals(recipeFeed, scan, "horde");
    expect(deals).toHaveLength(6);

    const helms = filterCraftingDeals(deals, { slot: "head" });
    expect(helms.map(d => d.name)).toEqual(["White Bandit Mask"]);
    expect(helms[0].category).toBe("armor");
    expect(helms[0].slot).toBe("head");

    const belts = filterCraftingDeals(deals, { slot: "waist" });
    expect(belts.map(d => d.name)).toEqual(["Runecloth Belt"]);
    expect(belts[0].category).toBe("armor");
    expect(belts[0].slot).toBe("waist");

    const weapons = filterCraftingDeals(deals, { category: "weapon" });
    expect(weapons.map(d => d.name)).toEqual(["Thorium Greatsword", "Wicked Mithril Blade"]);
    expect(filterCraftingDeals(deals, { slot: "weapon-1h" }).map(d => d.name)).toEqual([
      "Wicked Mithril Blade"
    ]);
    expect(filterCraftingDeals(deals, { slot: "weapon-2h" }).map(d => d.name)).toEqual([
      "Thorium Greatsword"
    ]);

    const bags = filterCraftingDeals(deals, { category: "bag" });
    expect(bags.map(d => d.name)).toEqual(["Runecloth Bag"]);
    expect(filterCraftingDeals(deals, { slot: "bag" }).map(d => d.name)).toEqual(["Runecloth Bag"]);

    const consumables = filterCraftingDeals(deals, { category: "consumable" });
    expect(consumables.map(d => d.name)).toEqual(["Elixir of the Mongoose"]);

    // Backwards-compatibility: legacy mock deal with category="crafted" and no slot property
    const legacyDeal = {
      ...helms[0],
      id: 99901,
      productId: 99901,
      name: "Shadoweave Mask",
      recipeName: "Shadoweave Mask",
      category: "crafted",
      slot: undefined
    } as CraftingDeal;
    expect(dealCraftingCategory(legacyDeal)).toBe("armor");
    expect(dealCraftingSlot(legacyDeal)).toBe("head");
    expect(filterCraftingDeals([legacyDeal, belts[0]], { slot: "head" }).map(d => d.name)).toEqual([
      "Shadoweave Mask"
    ]);
  });

  it("attaches slot & slotLabel on Craft->DE shuffles and filters DisenchantDeal rows by gear slot", () => {
    const recipeFeed: CraftingRecipeFeed = {
      recipes: [
        {
          recipe: 3001,
          spell: 4001,
          name: "White Bandit Mask",
          profession: "tailoring",
          skill: 240,
          product: 10008, // Uncommon iLvl 43 Helm (inv=1)
          qty: 1,
          reagents: [[14047, 1]],
          taught_by: []
        },
        {
          recipe: 3002,
          spell: 4002,
          name: "Runecloth Belt",
          profession: "tailoring",
          skill: 255,
          product: 13856, // Uncommon iLvl 51 Belt (inv=6)
          qty: 1,
          reagents: [[14047, 2]],
          taught_by: []
        },
        {
          recipe: 3003,
          spell: 4003,
          name: "Thorium Greatsword",
          profession: "blacksmithing",
          skill: 260,
          product: 12764, // Uncommon iLvl 52 2H Weapon (inv=17)
          qty: 1,
          reagents: [[12359, 2]],
          taught_by: []
        }
      ]
    };

    const hordeScan: AuctionScan = {
      region: "eu",
      set: "A",
      faction: "horde",
      house: 113,
      ts: 1765700000,
      fields: ["id", "name", "icon", "q", "cls", "sub", "inv", "ilvl", "minp", "qty"],
      rows: [
        // Cheap crafting reagents
        [14047, "Runecloth", "inv_fabric_purplefire_01", 1, 7, 0, 0, 50, 1000, 400],
        [12359, "Thorium Bar", "inv_ingot_07", 1, 7, 0, 0, 50, 1500, 300],
        // Enchanting mats priced comfortably above reagent costs
        [11137, "Vision Dust", "inv_enchant_dustvision", 1, 7, 0, 0, 40, 4500, 120],
        [11174, "Lesser Nether Essence", "inv_enchant_essencenethersmall", 2, 7, 0, 0, 42, 12000, 60],
        [11177, "Small Radiant Shard", "inv_enchant_shardradientsmall", 3, 7, 0, 0, 45, 25000, 25],
        [11176, "Dream Dust", "inv_enchant_dustdream", 1, 7, 0, 0, 50, 6500, 150],
        [16202, "Lesser Eternal Essence", "inv_enchant_essenceeternalsmall", 2, 7, 0, 0, 54, 24000, 80],
        [14343, "Small Brilliant Shard", "inv_enchant_shardbrilliantsmall", 3, 7, 0, 0, 55, 35000, 40]
      ]
    };

    const shuffles = buildCraftDisenchantShuffles(recipeFeed, hordeScan);
    expect(shuffles).toHaveLength(3);

    const byId = new Map(shuffles.map(s => [s.id, s]));
    expect(byId.get(10008)?.slot).toBe("head");
    expect(byId.get(10008)?.slotLabel).toBe("Helm");
    expect(byId.get(13856)?.slot).toBe("waist");
    expect(byId.get(13856)?.slotLabel).toBe("Belt");
    expect(byId.get(12764)?.slot).toBe("weapon-2h");
    expect(byId.get(12764)?.slotLabel).toBe("2H Weapon");

    expect(filterDisenchantDeals(shuffles, { slot: "head" }).map(d => d.name)).toEqual([
      "White Bandit Mask"
    ]);
    expect(filterDisenchantDeals(shuffles, { slot: "waist" }).map(d => d.name)).toEqual([
      "Runecloth Belt"
    ]);
    expect(filterDisenchantDeals(shuffles, { slot: "weapon-2h" }).map(d => d.name)).toEqual([
      "Thorium Greatsword"
    ]);
    expect(filterDisenchantDeals(shuffles, { slot: "all" })).toHaveLength(3);
  });
});

describe("buildHistoryMap full-range All points preservation & hourly period cache", () => {
  const originalFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("preserves ALL archived days (>30d) on summary.points while keeping 7d/14d/30d rolling metrics identical to last-30d window", () => {
    const startSec = Math.floor(Date.UTC(2026, 9, 1) / 1000);
    const totalDays = 65;
    const days: number[] = [];
    const series: (number[] | null)[] = [];

    for (let i = 0; i < totalDays; i++) {
      days.push(startSec + i * 86_400);
      // Days 0..34 (archived >30d ago): cheap early-realm prices 10g..20g
      // Days 35..64 (recent 30d window): matured prices 50g..79g
      const minp = i < 35 ? 100_000 + i * 2_500 : 500_000 + (i - 35) * 10_000;
      const mkt = i === 0 ? 0 : Math.round(minp * 1.05); // i===0 tests null/0 fallback to minp
      const med = i === 0 ? 0 : Math.round(minp * 1.12); // i===0 tests null/0 fallback to mkt
      const qty = 80 + (i % 15) * 5;
      series.push([minp, mkt, med, qty]);
    }

    const fullFeed: BulkHistoryFeed = {
      days,
      fields: ["minp", "mkt", "med", "qty"],
      items: { "13468": series }
    };
    const trailing30Feed: BulkHistoryFeed = {
      days: days.slice(-30),
      fields: ["minp", "mkt", "med", "qty"],
      items: { "13468": series.slice(-30) }
    };

    const fullSummary = buildHistoryMap(fullFeed).get(13468)!;
    const trailingSummary = buildHistoryMap(trailing30Feed).get(13468)!;

    expect(fullSummary).toBeDefined();
    // Full archived series preserved for the "All" chart tab
    expect(fullSummary.points).toHaveLength(65);
    expect(fullSummary.points[0].ts).toBe(days[0]);
    expect(fullSummary.points[0].minp).toBe(100_000);
    expect(fullSummary.points[0].mkt).toBe(100_000);
    expect(fullSummary.points[0].med).toBe(100_000);
    expect(fullSummary.points[64].ts).toBe(days[64]);
    expect(fullSummary.points[64].minp).toBe(790_000);

    // Every 7d / 14d / 30d rolling metric stays strictly invariant against trailing-30d feed
    expect(fullSummary.daysCovered).toBe(30);
    expect(fullSummary.daysListed14d).toBe(trailingSummary.daysListed14d);
    expect(fullSummary.avg7d).toBe(trailingSummary.avg7d);
    expect(fullSummary.med14d).toBe(trailingSummary.med14d);
    expect(fullSummary.med30d).toBe(trailingSummary.med30d);
    expect(fullSummary.low14d).toBe(trailingSummary.low14d);
    expect(fullSummary.high14d).toBe(trailingSummary.high14d);
    expect(fullSummary.low30d).toBe(trailingSummary.low30d);
    expect(fullSummary.high30d).toBe(trailingSummary.high30d);
    expect(fullSummary.avgDailyDrop14d).toBe(trailingSummary.avgDailyDrop14d);
    expect(fullSummary.trend7dPct).toBe(trailingSummary.trend7dPct);
  });

  it("fetches and caches 24h and 7d hourly periods independently sorted ascending by timestamp", async () => {
    const mockFetch = vi.fn(async (url: string | URL | Request) => {
      const u = String(url);
      if (u.includes("period=24h")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            res: "1h",
            fields: ["ts", "minp", "mkt", "med", "qty"],
            // Deliberately out-of-order timestamps to verify ascending sort
            points: [
              [1765703600, 440_000, 455_000, 480_000, 42],
              [1765700000, 420_000, 435_000, 460_000, 50]
            ]
          })
        } as Response;
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          res: "1h",
          fields: ["ts", "minp", "mkt", "med", "qty"],
          points: [
            [1765100000, 390_000, 405_000, 430_000, 65],
            [1765400000, 410_000, 425_000, 450_000, 55],
            [1765703600, 440_000, 455_000, 480_000, 42]
          ]
        })
      } as Response;
    });
    globalThis.fetch = mockFetch as unknown as typeof fetch;

    const pts24 = await fetchItemHourlyHistory(998877, 113, "24h");
    expect(pts24).toHaveLength(2);
    expect(pts24[0].ts).toBe(1765700000);
    expect(pts24[1].ts).toBe(1765703600);

    // Cached repeat call for 24h does not re-fetch
    const pts24Cached = await fetchItemHourlyHistory(998877, 113, "24h");
    expect(pts24Cached).toHaveLength(2);
    expect(mockFetch).toHaveBeenCalledTimes(1);

    // 7d period uses a distinct cache key and fetches 7d points
    const pts7d = await fetchItemHourlyHistory(998877, 113, "7d");
    expect(pts7d).toHaveLength(3);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });
});
