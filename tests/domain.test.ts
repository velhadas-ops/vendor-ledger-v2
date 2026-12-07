import { describe, expect, it } from "vitest";
import { buildAuctionatorCappedShoppingList } from "../src/domain/csv.ts";
import {
  buildCraftDisenchantShuffles,
  buildDisenchantSnipes,
  evaluateDisenchantValue,
  extractDeMatPrices,
  filterDisenchantDeals,
  isDisenchantableGear
} from "../src/domain/disenchant.ts";
import { buildDarkmoonMarketReport, getDarkmoonSchedule } from "../src/domain/events.ts";
import {
  buildHistoricalDipDeals,
  buildHistoryMap,
  evaluatePriceAgainstHistory
} from "../src/domain/history.ts";
import {
  AH_CUT,
  buildFirstAidBooks,
  buildOpportunities,
  buildReverseOpportunities,
  categoryOf,
  filterAndSort,
  filterReverseOpportunities,
  planGoldGoal,
  tradePicks
} from "../src/domain/opportunities.ts";
import {
  classicAhDeposit24h,
  copper,
  detectPriceAnomaly,
  effectiveVendorCost,
  moneyParts,
  speedLabel,
  stockCoverage,
  stockSpeedFill
} from "../src/domain/money.ts";
import { buildCraftingDeals, filterCraftingDeals } from "../src/domain/crafting.ts";
import {
  assertAlignedHouseSnapshots,
  buildCrossHouseDeals,
  filterCrossHouseDeals
} from "../src/domain/crossHouse.ts";
import { buildItemLookup, searchItemLookup } from "../src/domain/lookup.ts";
import { evaluateCooldowns, formatCooldownRemaining } from "../src/domain/cooldowns.ts";
import { buildForeverFallbackTooltip, parseUmbralTooltipPayload } from "../src/domain/itemTooltip.ts";
import { evaluatePriceAlerts } from "../src/domain/priceAlerts.ts";
import {
  buildHubWaypointLoops,
  buildRareVendorSpawns,
  evaluateRareVendorTimer,
  filterRareVendorSpawns
} from "../src/domain/rareVendors.ts";
import { buildSniperDeals, filterSniperDeals } from "../src/domain/sniper.ts";
import { buildTransmuteRadar } from "../src/domain/transmuteRadar.ts";
import { auctionatorToScan, parseAuctionator } from "../src/domain/auctionator.ts";
import {
  buildMultiWayMacro,
  isLikelyAllianceOnlyVendor,
  vendorWaypoint
} from "../src/domain/vendorWaypoints.ts";
import { buildAuctionatorSearchList, buildCsv } from "../src/domain/csv.ts";
import type { AuctionScan, CraftingRecipeFeed, VendorCatalog } from "../src/domain/types.ts";

const FIELDS = ["id", "bkey", "sfx", "name", "q", "icon", "cls", "minp", "mkt", "med", "qty", "n", "chg24", "sold_per_day", "sale_rate"];

function makeScan(rows: (string | number)[][], overrides: Partial<AuctionScan> = {}): AuctionScan {
  return {
    ts: 1700000000,
    source: "api",
    fields: FIELDS,
    rows,
    ...overrides
  };
}

describe("money, stock speed & anomaly helpers", () => {
  it("formats copper and applies Honored -10% vendor discount cleanly", () => {
    expect(copper(0)).toBe("0c");
    expect(copper(10504)).toBe("1g 05s 04c");
    expect(moneyParts(10504).map(p => p.kind)).toEqual(["gold", "silver", "copper"]);
    expect(effectiveVendorCost(10000, false)).toBe(10000);
    expect(effectiveVendorCost(10000, true)).toBe(9000);
    expect(effectiveVendorCost(1, true)).toBe(1);
  });

  it("aligns stock-speed bands and bar fill", () => {
    expect(stockCoverage(10, 20)).toBe(0.5);
    expect(speedLabel(0.5)).toBe("Fast");
    expect(speedLabel(2.5)).toBe("Steady");
    expect(speedLabel(8)).toBe("Slow");
    expect(speedLabel(30)).toBe("Rare");
    expect(speedLabel(null)).toBe("Unknown");
    expect(stockSpeedFill(0.5)).toBeGreaterThan(75);
    expect(stockSpeedFill(2.5)).toBeGreaterThan(45);
    expect(stockSpeedFill(2.5)).toBeLessThan(75);
    expect(stockSpeedFill(10)).toBeLessThan(45);
  });

  it("flags inflated AH buyout traps using floor/market ratio", () => {
    expect(detectPriceAnomaly(10000, 9500).level).toBe("ok");
    expect(detectPriceAnomaly(16000, 10000).level).toBe("elevated");
    expect(detectPriceAnomaly(30000, 10000).level).toBe("spike");
  });
});

describe("opportunities, trade shortlist, reverse flips & gold goal", () => {
  const vendors: VendorCatalog = {
    16084: { price: 10000, npc: 13476, npccount: 2 },
    16112: { price: 2200, npc: 13476, npccount: 2 },
    16113: { price: 5000, npc: 13476, npccount: 2 },
    255729: { price: 10000, npc: 13476, npccount: 1 },
    85: { price: 1000, npc: 4558, npccount: 1 },
    6328: { price: 1000, npc: 3027, npccount: 1 },
    13939: { price: 2000, npc: 8137, npccount: 1 },
    13945: { price: 2000, npc: 8137, npccount: 1 },
    99999: { price: 100, npc: 4558, npccount: 1 }
  };

  it("removes the 5% AH cut in integer copper and supports Honored discount", () => {
    expect(AH_CUT).toBe(0.05);
    const scan = makeScan([
      [16112, "", "", "Manual: Heavy Silk Bandage", 1, "inv_misc_book_03", 9, 10000, 9500, 9500, 10, 5, 0, 25, 0.5],
      [16112, "b1", "", "Variant Should Skip", 1, "inv_misc_book_03", 9, 50000, 50000, 50000, 1, 1, 0, 25, 0.5]
    ]);
    const base = buildOpportunities(scan, vendors);
    expect(base).toHaveLength(1);
    expect(base[0].net).toBe(9500);
    expect(base[0].profit).toBe(9500 - 2200);
    expect(base[0].category).toBe("manuals");

    const honored = buildOpportunities(scan, vendors, { honoredDiscount: true });
    expect(honored[0].cost).toBe(1980);
    expect(honored[0].profit).toBe(9500 - 1980);
  });

  it("keeps all four First Aid books visible even when unprofitable or unlisted", () => {
    const scan = makeScan([
      [16084, "", "", "Expert First Aid - Under Wraps", 1, "inv_misc_book_08", 9, 8000, 9000, 9000, 5, 2, 0, 15, 0.4],
      [16112, "", "", "Manual: Heavy Silk Bandage", 1, "inv_misc_book_03", 9, 10000, 9500, 9500, 10, 5, 0, 20, 0.5]
    ]);
    const books = buildFirstAidBooks(scan, vendors);
    expect(books).toHaveLength(4);
    expect(books.find(b => b.id === 16084)?.profit).toBeLessThan(0);
    expect(books.find(b => b.id === 16113)?.listed).toBe(false);
    expect(books.find(b => b.id === 16113)?.profit).toBeNull();

    const filtered = filterAndSort(books, {
      query: "",
      category: "all",
      minProfit: 0,
      minDemand: 0,
      minRoi: 0,
      maxCost: "",
      maxListings: "",
      maxStockDays: "",
      sort: "profit",
      direction: "desc",
      includeLosses: true
    });
    expect(filtered).toHaveLength(4);
    expect(filtered[3].profit).toBeNull();
  });

  it("excludes slow stock backlogs and spikes from Trade now when enabled", () => {
    const scan = makeScan([
      [16112, "", "", "Manual: Heavy Silk Bandage", 1, "", 9, 10000, 9500, 9500, 10, 5, 0, 20, 0.5],
      [99999, "", "", "Green Firework", 1, "", 0, 10000, 9500, 9500, 328, 10, 0, 33.4, 0.5],
      [85, "", "", "Spike Trap Item", 1, "", 0, 50000, 10000, 10000, 5, 1, 0, 20, 0.5]
    ]);
    const opps = buildOpportunities(scan, vendors);
    const picks = tradePicks(opps, { hideSpikes: true });
    expect(picks.map(p => p.id)).toEqual([16112]);
  });

  it("calculates reverse AH-to-vendor flips with total stack potential", () => {
    const scan = makeScan([
      [1001, "", "", "Cheap Sword", 2, "", 2, 500, 1200, 1200, 4, 2, 0, 5, 0.2],
      [1002, "", "", "Fair Sword", 2, "", 2, 1200, 1200, 1200, 1, 1, 0, 5, 0.2]
    ]);
    const sellbacks = {
      values: {
        1001: [1000, "Cheap Sword", "Weapon"] as [number, string, string],
        1002: [1000, "Fair Sword", "Weapon"] as [number, string, string]
      }
    };
    const rev = buildReverseOpportunities(scan, sellbacks);
    expect(rev).toHaveLength(1);
    expect(rev[0].profit).toBe(500);
    expect(rev[0].totalProfit).toBe(2000);
    expect(rev[0].category).toBe("gear");
    expect(filterReverseOpportunities(rev, { sort: "totalProfit", direction: "desc" })).toHaveLength(1);
  });

  it("plans multi-wave Gold Goal lists and categorizes recipe prefixes", () => {
    expect(categoryOf("Recipe: Major Healing Potion")).toBe("recipes");
    expect(categoryOf("Manual: Heavy Silk Bandage")).toBe("manuals");
    expect(categoryOf("Major Healing Potion")).toBe("potions");
    expect(categoryOf("Rune Thread")).toBe("supplies");

    const scan = makeScan([
      [16112, "", "", "Manual: Heavy Silk Bandage", 1, "", 9, 40000, 38000, 38000, 8, 4, 0, 20, 0.6],
      [16113, "", "", "Manual: Mageweave Bandage", 1, "", 9, 50000, 48000, 48000, 6, 3, 0, 18, 0.6],
      [13939, "", "", "Recipe: Spotted Yellowtail", 1, "", 9, 30000, 28000, 28000, 5, 2, 0, 14, 0.5]
    ]);
    const opps = buildOpportunities(scan, vendors);
    const plan = planGoldGoal(opps, { targetGold: 30 });
    expect(plan.reached).toBe(true);
    expect(plan.waves.length).toBeGreaterThanOrEqual(1);
    expect(plan.profit).toBeGreaterThanOrEqual(300000);
  });
});

describe("crafting deals with vendor reagent support", () => {
  it("prices reagents using vendor catalog when enabled and cheaper than AH", () => {
    const recipes: CraftingRecipeFeed = {
      recipes: [
        {
          profession: "alchemy",
          product: 13446,
          qty: 2,
          name: "Major Healing Potion",
          recipe: 13490,
          spell: 17556,
          skill: 275,
          taught_by: [13490],
          reagents: [
            [13464, 2], // Golden Sansam (AH only)
            [8925, 1]   // Crystal Vial (vendor sold, overpriced on AH)
          ]
        }
      ]
    };
    const scan = makeScan([
      [13446, "", "", "Major Healing Potion", 1, "inv_potion_54", 0, 15000, 14500, 14500, 20, 10, 0, 40, 0.7],
      [13464, "", "", "Golden Sansam", 1, "inv_misc_herb_13", 7, 5000, 5000, 5000, 100, 20, 0, 80, 0.8],
      [8925, "", "", "Crystal Vial", 1, "inv_drink_06", 7, 25000, 25000, 25000, 5, 1, 0, 10, 0.2]
    ]);
    const vendors: VendorCatalog = {
      8925: { price: 500, npc: 4558, npccount: 20 }
    };

    const ahOnly = buildCraftingDeals(recipes, scan, "horde", { useVendorReagents: false });
    expect(ahOnly[0].cost).toBe(2 * 5000 + 25000);
    expect(ahOnly[0].profit).toBeLessThan(0);

    const withVendor = buildCraftingDeals(recipes, scan, "horde", {
      vendors,
      useVendorReagents: true,
      honoredDiscount: true
    });
    expect(withVendor[0].usesVendorReagent).toBe(true);
    expect(withVendor[0].materials[1].priceSource).toBe("vendor");
    expect(withVendor[0].materials[1].unitPrice).toBe(450);
    expect(withVendor[0].cost).toBe(2 * 5000 + 450);
    expect(withVendor[0].net).toBe(Math.floor(2 * 15000 * 0.95));
    expect(withVendor[0].profit).toBe(28500 - 10450);

    const onlyProfitable = filterCraftingDeals(withVendor, { profitableOnly: true });
    expect(onlyProfitable).toHaveLength(1);
  });

  it("caps Mooncloth daily potential by its 4-day cooldown", () => {
    const recipes: CraftingRecipeFeed = {
      recipes: [
        {
          profession: "tailoring",
          product: 14342,
          qty: 1,
          name: "Mooncloth",
          spell: 18560,
          skill: 250,
          reagents: [[14256, 2]]
        }
      ]
    };
    const scan = makeScan([
      [14342, "", "", "Mooncloth", 1, "", 7, 300000, 300000, 300000, 10, 5, 0, 50, 0.8],
      [14256, "", "", "Felcloth", 1, "", 7, 50000, 50000, 50000, 40, 10, 0, 50, 0.8]
    ]);
    const deals = buildCraftingDeals(recipes, scan, "horde");
    expect(deals[0].cooldownHours).toBe(96);
    expect(deals[0].profit).toBe(Math.floor(300000 * 0.95) - 100000);
    expect(deals[0].dailyPotential).toBe(Math.floor((deals[0].profit ?? 0) * 0.25));
  });

  it("detects when vendoring a crafted item pays more than selling on the AH", () => {
    const recipes: CraftingRecipeFeed = {
      recipes: [
        {
          profession: "first-aid",
          product: 14530,
          qty: 1,
          name: "Heavy Runecloth Bandage",
          spell: 18630,
          skill: 290,
          reagents: [[14047, 2]]
        }
      ]
    };
    const scan = makeScan([
      [14047, "", "", "Runecloth", 1, "", 7, 150, 150, 150, 200, 10, 0, 100, 0.9],
      [14530, "", "", "Heavy Runecloth Bandage", 1, "", 0, 300, 300, 300, 5, 2, 0, 10, 0.5]
    ]);
    const sellbacks = {
      values: {
        14530: [400, "Heavy Runecloth Bandage", "Consumable"] as [number, string, string]
      }
    };
    const deals = buildCraftingDeals(recipes, scan, "horde", { sellbacks });
    expect(deals[0].vendorBeatsAh).toBe(true);
    expect(deals[0].vendorSellValue).toBe(400);
    expect(deals[0].net).toBe(400);
    expect(deals[0].profit).toBe(400 - 300);
    expect(deals[0].anomaly.level).toBe("ok");
    // Profitable vendor-payout crafts pass AH-only demand/sale-rate/stock-day presets
    expect(
      filterCraftingDeals(deals, { minDaily: 20, minSaleRate: 80, maxStockDays: 1 })
    ).toHaveLength(1);
  });

  it("ignores Alliance-only and seasonal Winter Veil reagents when Vendor mats is ON, and supports Smelting", () => {
    const recipes: CraftingRecipeFeed = {
      recipes: [
        {
          profession: "cooking",
          product: 90001,
          qty: 1,
          name: "Seasonal Dish",
          spell: 99001,
          skill: 100,
          reagents: [
            [2894, 1],  // Rhapsody Malt (Alliance-only, npcs: 3)
            [17194, 1]  // Holiday Spices (Winter Veil seasonal)
          ]
        },
        {
          profession: "mining",
          product: 2840,
          qty: 1,
          name: "Smelt Copper",
          spell: 2657,
          skill: 1,
          reagents: [[2770, 1]]
        }
      ]
    };
    const scan = makeScan([
      [90001, "", "", "Seasonal Dish", 1, "", 0, 5000, 5000, 5000, 5, 2, 0, 15, 0.5],
      [2894, "", "", "Rhapsody Malt", 1, "", 0, 1000, 1000, 1000, 20, 5, 0, 50, 0.7],
      [17194, "", "", "Holiday Spices", 1, "", 15, 800, 800, 800, 20, 5, 0, 10, 0.3],
      [2840, "", "", "Copper Bar", 1, "", 7, 500, 500, 500, 50, 10, 0, 100, 0.8],
      [2770, "", "", "Copper Ore", 1, "", 7, 300, 300, 300, 100, 20, 0, 120, 0.8]
    ]);
    const vendors: VendorCatalog = {
      2894: { price: 50, npc: 7744, npccount: 3 },
      17194: { price: 10, npc: 13420, npccount: 6 }
    };
    const deals = buildCraftingDeals(recipes, scan, "horde", {
      vendors,
      useVendorReagents: true
    });
    expect(deals).toHaveLength(2);
    const seasonal = deals.find(d => d.name === "Seasonal Dish")!;
    expect(seasonal.usesVendorReagent).toBe(false);
    expect(seasonal.cost).toBe(1800);
    const smelt = deals.find(d => d.profession === "mining")!;
    expect(smelt.profit).toBe(Math.floor(500 * 0.95) - 300);
  });
});

describe("audit guards: Alliance-only vendors & corrupted throwing-weapon bundle prices", () => {
  it("flags Alliance-only vendors and filters corrupted buy<=sellback entries", () => {
    expect(isLikelyAllianceOnlyVendor(340, 1)).toBe(true);   // Kendor Kabonka (Stormwind)
    expect(isLikelyAllianceOnlyVendor(7744, 3)).toBe(true);  // Innkeeper Thulfram (Aerie Peak)
    expect(isLikelyAllianceOnlyVendor(340, 2, 215369)).toBe(false); // Verified Horde Gold Goal route (Borya · Orgrimmar)
    expect(isLikelyAllianceOnlyVendor(272646, 89)).toBe(false); // Multi-faction staple

    const vendors: VendorCatalog = {
      15326: { price: 800, npc: 272646, npccount: 40 }, // Corrupted throwing axe (sellback 4962)
      3678: { price: 400, npc: 340, npccount: 1 },      // Alliance-only recipe
      4471: { price: 135, npc: 272646, npccount: 89 }   // Valid multi-faction item
    };
    const sellbacks = {
      values: {
        15326: [4962, "Gleaming Throwing Axe", "Weapon"] as [number, string, string]
      }
    };
    const scan = makeScan([
      [15326, "", "", "Gleaming Throwing Axe", 1, "", 2, 10000, 10000, 10000, 5, 2, 0, 20, 0.5],
      [3678, "", "", "Recipe: Crocolisk Steak", 1, "", 9, 7000, 7000, 7000, 10, 4, 0, 15, 0.5],
      [4471, "", "", "Flint and Tinder", 1, "", 7, 1000, 1000, 1000, 15, 5, 0, 25, 0.6]
    ]);

    const opps = buildOpportunities(scan, vendors, { sellbacks });
    expect(opps.map(o => o.id)).toEqual([3678, 4471]); // 15326 excluded by buy <= sellback guard
    expect(opps.find(o => o.id === 3678)?.allianceOnlyVendor).toBe(true);
    expect(tradePicks(opps, { hideAllianceVendors: true }).map(o => o.id)).toEqual([4471]);
  });
});

describe("cross-house arbitrage & lookup", () => {
  it("rejects misaligned snapshots and computes 5%/15% destination cuts", () => {
    const h = makeScan([[14342, "", "", "Mooncloth", 1, "", 7, 100000, 100000, 100000, 10, 5, 0, 20, 0.7]], { ts: 1000 });
    const a = makeScan([[14342, "", "", "Mooncloth", 1, "", 7, 110000, 110000, 110000, 10, 5, 0, 20, 0.7]], { ts: 2000 });
    const n = makeScan([[14342, "", "", "Mooncloth", 1, "", 7, 150000, 150000, 150000, 10, 5, 0, 20, 0.7]], { ts: 1000 });
    expect(() => assertAlignedHouseSnapshots({ horde: h, alliance: a, neutral: n })).toThrow();

    const deals = buildCrossHouseDeals({ horde: h, alliance: { ...a, ts: 1000 }, neutral: n });
    const hn = deals.find(d => d.buyHouse === "horde" && d.sellHouse === "neutral");
    expect(hn?.cutPercent).toBe(15);
    expect(hn?.profit).toBe(Math.floor(150000 * 0.85) - 100000);
    expect(hn?.sellability).toBe("ghost"); // Neutral 15g > Alliance 11g -> Alliance won't pay more on BH
    expect(filterCrossHouseDeals(deals, { route: "horde" }).length).toBeGreaterThan(0);
    expect(filterCrossHouseDeals(deals, { route: "horde-neutral", hideGhostListings: true })).toHaveLength(0);
  });

  it("classifies Blackwater ghost traps vs verified real-buyer routes and liquid Horde sells", () => {
    const h = makeScan(
      [
        [9901, "", "", "Pattern: Trapper's Leather Armor", 1, "", 9, 1100, 1200, 1200, 10, 5, 0, 15, 0.5],
        [9902, "", "", "Enchanted Mageweave Pouch", 1, "", 1, 14200, 15000, 15000, 20, 10, 0, 23.5, 0.45],
        [9903, "", "", "Ace of Beasts", 3, "", 0, 62000, 65000, 65000, 6, 4, 0, 12, 0.5],
        [9904, "", "", "Thin Neutral Trade", 1, "", 7, 10000, 10000, 10000, 5, 3, 0, 15, 0.5],
        [9905, "", "", "Hops", 1, "", 7, 49900, 48000, 48000, 120, 27, 0, 128.9, 0.61]
      ],
      { ts: 2000 }
    );
    const a = makeScan(
      [
        // Alliance has Trapper's Leather Armor for 25s -> Blackwater 30g is a pure ghost trap!
        [9901, "", "", "Pattern: Trapper's Leather Armor", 1, "", 9, 2500, 2500, 2500, 8, 4, 0, 15, 0.5],
        // 9902 Enchanted Mageweave Pouch is UNLISTED on Alliance!
        // 9903 Ace of Beasts is 89.41g on Alliance -> Blackwater 10g saves Alliance 79.41g!
        [9903, "", "", "Ace of Beasts", 3, "", 0, 894100, 850000, 850000, 4, 3, 0, 12, 0.5],
        [9904, "", "", "Thin Neutral Trade", 1, "", 7, 30000, 30000, 30000, 5, 3, 0, 15, 0.5]
      ],
      { ts: 2000 }
    );
    const n = makeScan(
      [
        [9901, "", "", "Pattern: Trapper's Leather Armor", 1, "", 9, 300600, 300000, 300000, 2, 2, 0, 15, 0.5],
        [9902, "", "", "Enchanted Mageweave Pouch", 1, "", 1, 42200, 40000, 40000, 28, 28, 0, 23.5, 0.45],
        [9903, "", "", "Ace of Beasts", 3, "", 0, 100000, 100000, 100000, 4, 4, 0, 12, 0.5],
        [9904, "", "", "Thin Neutral Trade", 1, "", 7, 20000, 20000, 20000, 2, 2, 0, 15, 0.5], // Only 2 BH listings -> speculative
        [9905, "", "", "Hops", 1, "", 7, 100, 100, 100, 40, 5, 0, 128.9, 0.61]
      ],
      { ts: 2000 }
    );

    const deals = buildCrossHouseDeals({ horde: h, alliance: a, neutral: n });
    const trap = deals.find(d => d.id === 9901 && d.buyHouse === "horde" && d.sellHouse === "neutral")!;
    const pouch = deals.find(d => d.id === 9902 && d.buyHouse === "horde" && d.sellHouse === "neutral")!;
    const ace = deals.find(d => d.id === 9903 && d.buyHouse === "horde" && d.sellHouse === "neutral")!;
    const thin = deals.find(d => d.id === 9904 && d.buyHouse === "horde" && d.sellHouse === "neutral")!;
    const hops = deals.find(d => d.id === 9905 && d.buyHouse === "neutral" && d.sellHouse === "horde")!;

    expect(trap.sellability).toBe("ghost");
    expect(trap.sellabilityReason).toContain("Cheaper on Alliance AH");

    expect(pouch.sellability).toBe("verified");
    expect(pouch.otherFactionFloor).toBeNull();
    expect(pouch.sellabilityReason).toContain("Unlisted on Alliance AH");

    expect(ace.sellability).toBe("verified");
    expect(ace.buyerSavings).toBe(894100 - 100000);
    expect(ace.sellabilityReason).toContain("goblin relist margin");

    expect(thin.sellability).toBe("speculative");
    expect(hops.sellability).toBe("verified");

    const noGhosts = filterCrossHouseDeals(deals, { route: "horde", hideGhostListings: true });
    expect(noGhosts.some(d => d.id === 9901)).toBe(false);
    expect(noGhosts.map(d => d.id).sort()).toEqual([9902, 9903, 9904, 9905]);

    const verifiedOnly = filterCrossHouseDeals(deals, { route: "horde", verifiedOnly: true });
    expect(verifiedOnly.map(d => d.id).sort()).toEqual([9902, 9903, 9905]);
  });

  it("does not falsely block Forever EU PvP Blackwater->Horde trades when legacy avg_sale is tiny", () => {
    const fieldsWithAvg = [...FIELDS, "avg_sale"];
    const h = makeScan(
      [
        // Hops sells for 4.99g on Forever EU PvP Horde (mkt 4.99g, 27 auctions, 128.9/d) even though legacy avg_sale is 12c!
        [1274, "", "", "Hops", 1, "", 7, 49907, 49907, 49907, 69, 27, 0, 128.9, 0.605, 12],
        [13287, "", "", "Pattern: Raptor Hide Harness", 1, "", 9, 199000, 199000, 199000, 20, 20, 0, 7.06, 0.543, 14800]
      ],
      { ts: 3000, fields: fieldsWithAvg }
    );
    const a = makeScan([], { ts: 3000, fields: fieldsWithAvg });
    const n = makeScan(
      [
        [1274, "", "", "Hops", 1, "", 7, 89, 89, 89, 39, 7, 0, 128.9, 0.605, 12],
        [13287, "", "", "Pattern: Raptor Hide Harness", 1, "", 9, 139300, 139300, 139300, 2, 2, 0, 7.06, 0.543, 14800]
      ],
      { ts: 3000, fields: fieldsWithAvg }
    );
    const deals = buildCrossHouseDeals({ horde: h, alliance: a, neutral: n });
    const filtered = filterCrossHouseDeals(deals, {
      route: "neutral-horde",
      hideGhostListings: true,
      verifiedOnly: true
    });
    expect(filtered.map(d => d.id).sort()).toEqual([1274, 13287]);
    expect(filtered.find(d => d.id === 1274)?.buyQty).toBe(39);
  });

  it("ranks live Horde↔Blackwater transmute arbitrage signals and flags BH ghost traps", () => {
    const h = makeScan(
      [
        [15409, "", "", "Refined Deeprock Salt", 1, "", 7, 494900, 494900, 494900, 110, 110, 0, 84.4, 0.76],
        [14342, "", "", "Mooncloth", 1, "", 7, 500000, 500000, 500000, 80, 40, 0, 78.7, 0.8],
        [12808, "", "", "Essence of Undeath", 2, "", 7, 3000, 3000, 3000, 700, 100, 0, 210, 0.7],
        [12363, "", "", "Arcane Crystal", 2, "", 7, 130000, 130000, 130000, 20, 15, 0, 131, 0.8]
      ],
      { ts: 4000 }
    );
    const a = makeScan(
      [
        [15409, "", "", "Refined Deeprock Salt", 1, "", 7, 462700, 462700, 462700, 60, 40, 0, 84.4, 0.76],
        [14342, "", "", "Mooncloth", 1, "", 7, 700000, 700000, 700000, 50, 30, 0, 78.7, 0.8],
        [12808, "", "", "Essence of Undeath", 2, "", 7, 2650, 2650, 2650, 500, 80, 0, 210, 0.7],
        [12363, "", "", "Arcane Crystal", 2, "", 7, 123000, 123000, 123000, 30, 20, 0, 131, 0.8]
      ],
      { ts: 4000 }
    );
    const n = makeScan(
      [
        [15409, "", "", "Refined Deeprock Salt", 1, "", 7, 459900, 459900, 459900, 78, 78, 0, 84.4, 0.76],
        [14342, "", "", "Mooncloth", 1, "", 7, 650000, 650000, 650000, 23, 23, 0, 78.7, 0.8],
        [12808, "", "", "Essence of Undeath", 2, "", 7, 9405, 9405, 9405, 17, 17, 0, 210, 0.7],
        [12363, "", "", "Arcane Crystal", 2, "", 7, 128000, 128000, 128000, 16, 16, 0, 131, 0.8]
      ],
      { ts: 4000 }
    );

    const rows = buildTransmuteRadar({ horde: h, alliance: a, neutral: n });
    expect(rows.map(r => r.id)).toEqual([14342, 15409, 12363, 12808]);
    expect(rows[0].signal).toBe("arb-horde-to-bh");
    expect(rows[0].bestProfit).toBe(Math.floor(650000 * 0.85) - 500000);
    expect(rows[1].signal).toBe("arb-bh-to-horde");
    expect(rows[1].bestProfit).toBe(Math.floor(494900 * 0.95) - 459900);
    expect(rows[2].signal).toBe("watch");
    expect(rows[2].signalLabel).toBe("Cheaper mat on BH");
    expect(rows[3].signal).toBe("ghost-trap");
  });

  it("searches catalog + three houses, supports multi-word search, ranks listed items first, and shows top items on empty query", () => {
    const h = makeScan([
      [14342, "", "", "Mooncloth", 1, "", 7, 100000, 100000, 100000, 5, 2, 0, 20, 0.7],
      [14342, "b9", "", "Mooncloth of the Owl", 1, "", 7, 200000, 200000, 200000, 1, 1, 0, 1, 0.1],
      [13452, "", "", "Elixir of the Mongoose", 1, "", 0, 45000, 45000, 45000, 30, 10, 0, 90, 0.8]
    ]);
    const items = buildItemLookup({ horde: h }, null, {
      items: [
        [999, "Unlisted Relic", "Miscellaneous"],
        [998, "Mooncloth Robe Unlisted", "Armor"]
      ]
    });
    expect(searchItemLookup(items, "mooncloth")).toHaveLength(3);
    // Listed plain Mooncloth ranks before unlisted catalog items and variants
    expect(searchItemLookup(items, "mooncloth")[0].id).toBe(14342);
    expect(searchItemLookup(items, "mooncloth")[0].bkey).toBe("");
    // Multi-word token matching ("elixir mongoose" -> "Elixir of the Mongoose")
    expect(searchItemLookup(items, "elixir mongoose").map(i => i.id)).toEqual([13452]);
    // Empty query returns top-traded listed items instead of blank table
    expect(searchItemLookup(items, "").map(i => i.id)).toEqual([13452, 14342]);
    expect(searchItemLookup(items, "Unlisted Relic")).toHaveLength(1);
  });
});

describe("Auctionator CBOR parser, waypoints & exports", () => {
  it("parses serialized Auctionator CBOR chunks and converts to local scan", () => {
    // Minimal CBOR map: { "16112": { "m": 12000, "h": { "2200": 12000 }, "a": { "2200": 4 } } }
    const encodeUint = (major: number, n: number): number[] => {
      const m = major << 5;
      if (n < 24) return [m | n];
      if (n < 256) return [m | 24, n];
      if (n < 65536) return [m | 25, (n >> 8) & 255, n & 255];
      return [m | 26, (n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
    };
    const encodeStr = (s: string): number[] => {
      const bytes = [...new TextEncoder().encode(s)];
      return [...encodeUint(3, bytes.length), ...bytes];
    };
    const cbor = new Uint8Array([
      ...encodeUint(5, 1),
      ...encodeStr("16112"),
      ...encodeUint(5, 3),
      ...encodeStr("m"),
      ...encodeUint(0, 12000),
      ...encodeStr("h"),
      ...encodeUint(5, 1),
      ...encodeStr("2200"),
      ...encodeUint(0, 12000),
      ...encodeStr("a"),
      ...encodeUint(5, 1),
      ...encodeStr("2200"),
      ...encodeUint(0, 4)
    ]);
    const luaEscaped = [...cbor].map(b => `\\${String(b).padStart(3, "0")}`).join("");
    const lua = `AUCTIONATOR_PRICE_DATABASE = {\n  ["PvP Horde"] = {\n    "${luaEscaped}",\n  },\n}\n`;
    const parsed = parseAuctionator(new TextEncoder().encode(lua));
    expect(parsed.latestDay).toBe(2200);
    expect(parsed.prices.get(16112)?.price).toBe(12000);

    const scan = auctionatorToScan(parsed, null, 1700000000000);
    expect(scan.source).toBe("local");
    expect(scan.rows).toHaveLength(1);
  });

  it("builds verified waypoints, multi-way macro, CSV & Auctionator shopping strings", () => {
    const wp = vendorWaypoint({ id: 16112 });
    expect(wp?.command).toContain("/way Dustwallow Marsh 36.5 30.4 Balai Lok'Wein");
    expect(buildMultiWayMacro([wp, wp])).toBe(wp?.command);
    expect(buildCsv(["name", "val"], [["=evil", 10]])).toContain(`"'=evil","10"`);
    expect(buildAuctionatorSearchList("Vendor Ledger", ["Mooncloth", "Mooncloth"])).toBe(
      `Vendor Ledger^"Mooncloth"`
    );
  });

  it("evaluates Watchlist price alerts and Classic cooldown timers with cheapest mat house", () => {
    const itemsById = new Map([
      [
        13468,
        {
          key: "13468::",
          id: 13468,
          bkey: "",
          sfx: "",
          name: "Black Lotus",
          category: "trade goods",
          icon: "",
          quality: 2,
          prices: {
            horde: { floor: 1350000, market: 1450000, qty: 40, demand: 200, ts: 1000, change24: -5 },
            neutral: { floor: 1600000, market: 1600000, qty: 10, demand: 200, ts: 1000, change24: 0 }
          },
          local: null
        }
      ]
    ]);

    const alerts = evaluatePriceAlerts(
      {
        13468: { itemId: 13468, house: "horde", direction: "below", targetCopper: 1400000 }
      },
      itemsById
    );
    expect(alerts).toHaveLength(1);
    expect(alerts[0].triggered).toBe(true);
    expect(alerts[0].deltaCopper).toBe(-50000);

    const floors = new Map<number, Partial<Record<"horde" | "alliance" | "neutral", number>>>([
      [12360, { horde: 400000 }], // Arcanite Bar
      [12359, { horde: 1600, neutral: 2000 }], // Thorium Bar
      [12363, { horde: 135000, neutral: 120000 }] // Arcane Crystal (1.5g cheaper on Blackwater!)
    ]);
    const now = 1_700_000_000_000;
    const cds = evaluateCooldowns(floors, { arcanite: now - 10 * 3_600_000 }, now);
    const arcanite = cds.find(c => c.def.key === "arcanite")!;
    expect(arcanite.isReady).toBe(false);
    expect(formatCooldownRemaining(arcanite.remainingMs)).toBe("1d 14h left");
    expect(arcanite.bhMatSavings).toBe(15000);
    expect(arcanite.cheaperBhMats).toEqual(["Arcane Crystal"]);
    expect(arcanite.profitBestMats).toBe(Math.floor(400000 * 0.95) - (1600 + 120000));

    const foreverTip = buildForeverFallbackTooltip(
      255729,
      { name: "Manual: Major Healing Potion", quality: 2 },
      {
        onlineScan: null,
        vendors: { 255729: { price: 10000 } },
        sellbacks: { values: { 255729: [2500, "Manual: Major Healing Potion", "Recipe"] } },
        recipeData: {
          recipes: [
            {
              profession: "first-aid",
              product: 13446,
              qty: 1,
              name: "Major Healing Potion",
              recipe: 255729,
              skill: 275,
              taught_by: [255729],
              reagents: [[13464, 2]]
            }
          ]
        },
        itemCatalog: {
          items: [
            [13446, "Major Healing Potion", "Consumable"],
            [13464, "Golden Sansam", "Trade Goods"]
          ]
        }
      }
    );
    expect(foreverTip.source).toBe("forever");
    expect(foreverTip.lines.some(l => l.tone === "green" && l.text.includes("Teaches you how to craft Major Healing Potion"))).toBe(true);
    expect(foreverTip.lines.some(l => l.tone === "amber" && l.text.includes("First Aid (275)"))).toBe(true);
    expect(foreverTip.lines.some(l => l.tone === "sellprice" && l.copperValue === 2500)).toBe(true);
  });

  it("detects underpriced Horde BoE weapons & epics while capping inflated medians against Alliance", () => {
    const h = makeScan([
      // Real epic weapon crash: Blade of Hanna 750g (-41% 24h, med 1285g, Ally 990g)
      [2801, "", "", "Blade of Hanna", 4, "", 2, 7500000, 7500000, 12850000, 3, 3, -41, 0.38, 0.1],
      // Fake Horde wall inflation: Frostreaver Crown 4.5g, Horde med 19.4g, Ally med 4.0g -> capped!
      [13127, "", "", "Frostreaver Crown", 3, "", 4, 45000, 45000, 194508, 40, 40, 54.9, 4.18, 0.6],
      // Real rare weapon snipe: Earthen Rod 4.99g (-66% 24h, Ally 9g, 41% sell)
      [9381, "", "", "Earthen Rod", 3, "", 2, 49900, 49900, 108000, 12, 12, -66, 1.22, 0.41]
    ]);
    const a = makeScan([
      [2801, "", "", "Blade of Hanna", 4, "", 2, 9909000, 9909000, 10500000, 4, 4, 0, 0.38, 0.1],
      [13127, "", "", "Frostreaver Crown", 3, "", 4, 39099, 39099, 40000, 20, 20, 0, 4.18, 0.6],
      [9381, "", "", "Earthen Rod", 3, "", 2, 90000, 90000, 95000, 10, 10, 0, 1.22, 0.41]
    ]);

    const deals = buildSniperDeals(h, { alliance: a });
    // Frostreaver Crown's inflated 19.4g Horde median is capped by Alliance 4g * 1.15 = 4.6g -> rejected!
    expect(deals.some(d => d.id === 13127)).toBe(false);
    expect(deals.map(d => d.id)).toEqual([2801, 9381]);
    expect(deals[0].tier).toBe("hot");
    expect(deals[0].reason).toContain("Dropped 41% in 24h");

    const affordable = filterSniperDeals(deals, { hotOnly: true, minProfitGold: 2, maxBuyoutGold: 10 });
    expect(affordable.map(d => d.id)).toEqual([9381]);
  });

  it("prices curated Rare Vendor Spawns against live Horde AH with Honored discount, /way pins, and hub filtering", () => {
    const scan = makeScan([
      [16224, "", "", "Formula: Enchant Cloak - Superior Defense", 1, "inv_misc_note_01", 9, 200000, 200000, 200000, 10, 8, 0, 3.5, 0.45],
      [215369, "", "", "Pattern: Invoker's Cord", 2, "inv_scroll_06", 9, 42000, 42000, 42000, 10, 6, 0, 6.9, 0.52]
    ]);

    const rows = buildRareVendorSpawns(scan, { honoredDiscount: true });
    const supDef = rows.find(r => r.id === 16224)!;
    const invoker = rows.find(r => r.id === 215369)!;

    expect(supDef.vendorCost).toBe(18_000); // 2g - 10% Honored = 1g 80s
    expect(supDef.profit).toBe(Math.floor(200_000 * 0.95) - 18_000);
    expect(supDef.waypoint).toBe("/way Moonglade 48.2 40.1 Lorelae Wintersong");

    expect(invoker.hub).toBe("Orgrimmar");
    expect(invoker.waypoint).toBe("/way Orgrimmar 63.1 51.4 Borya");

    const orgOnly = filterRareVendorSpawns(rows, { hub: "Orgrimmar", minProfitGold: 1, includeUnlisted: false });
    expect(orgOnly.map(r => r.id)).toEqual([215369]);

    const now = 1_700_000_000_000;
    const bought10mAgo = evaluateRareVendorTimer(invoker, { status: "bought", atMs: now - 10 * 60_000 }, now);
    expect(bought10mAgo.phase).toBe("cooling");
    expect(bought10mAgo.label).toContain("20m");

    const bought35mAgo = evaluateRareVendorTimer(invoker, { status: "bought", atMs: now - 35 * 60_000 }, now);
    expect(bought35mAgo.phase).toBe("window-open");

    const empty5mAgo = evaluateRareVendorTimer(supDef, { status: "empty", atMs: now - 5 * 60_000 }, now);
    expect(empty5mAgo.phase).toBe("checked-recently");

    const loops = buildHubWaypointLoops(rows, { 215369: { status: "bought", atMs: now - 10 * 60_000 } }, now);
    const orgLoop = loops.find(l => l.hub === "Orgrimmar")!;
    expect(orgLoop.vendorCount).toBe(3);
    expect(orgLoop.waypointMacro.split("\n")).toHaveLength(3);
    expect(orgLoop.coolingCount).toBe(1);
  });

  it("builds Auctionator capped shopping list import strings with exact maxPrice (gold) and quantity", () => {
    const str = buildAuctionatorCappedShoppingList("VL AH to Vendor Buy", [
      { name: "Ichor of Undeath", maxPriceCopper: 399, quantity: 200 },
      { name: "Citrine", maxPriceCopper: 799, quantity: 40 },
      { name: "Ichor of Undeath", maxPriceCopper: 399, quantity: 10 } // deduped
    ]);
    expect(str).toBe(
      'VL AH to Vendor Buy^"Ichor of Undeath";;;;;;;;;0.0399;;#;;200^"Citrine";;;;;;;;;0.0799;;#;;40'
    );
  });

  it("computes Classic Disenchant Sniper EV (Armor Dust vs Weapon Essence, 3:1 Essence conversion) and Craft-to-DE shuffles", () => {
    const scan: AuctionScan = {
      ts: 1_700_000_000,
      fields: ["id", "bkey", "sfx", "name", "q", "icon", "cls", "ilvl", "minp", "mkt", "qty"],
      rows: [
        // Enchanting mats: Illusion Dust 20s, Greater Eternal 4g 50s, Lesser Eternal 1g (should upgrade to 1g 50s via 3:1!), Large Brilliant 5g
        [16204, "", "", "Illusion Dust", 1, "", 7, 1, 2000, 2000, 200],
        [16203, "", "", "Greater Eternal Essence", 1, "", 7, 1, 45000, 45000, 80],
        [16202, "", "", "Lesser Eternal Essence", 1, "", 7, 1, 10000, 10000, 40],
        [14344, "", "", "Large Brilliant Shard", 1, "", 7, 1, 50000, 50000, 30],
        // iLvl 58 Green Weapon (75% 1-2x G.Eternal + 20% 1-2x Illusion + 5% Lg.Brilliant) listed cheap at 2g
        [15001, "", "", "Cheap Green Axe of the Bear", 2, "", 2, 58, 20000, 20000, 2],
        // iLvl 58 Green Armor listed cheap at 1g (craftable)
        [15002, "", "", "Runecloth Tunic", 2, "", 4, 58, 10000, 10000, 1],
        // Reagent: Bolt of Runecloth 15s
        [14048, "", "", "Bolt of Runecloth", 1, "", 7, 1, 1500, 1500, 100]
      ]
    };

    const matPrices = extractDeMatPrices(scan);
    expect(matPrices.get(16202)).toBe(15000); // 45,000 / 3 = 15,000 > 10,000

    const bhScan: AuctionScan = {
      ts: 1_700_000_000,
      fields: ["id", "bkey", "sfx", "name", "q", "icon", "cls", "ilvl", "minp", "mkt", "qty"],
      rows: [
        [15001, "", "", "Cheap Green Axe of the Owl", 2, "", 2, 58, 18000, 18000, 3],
        [15002, "", "", "Runecloth Tunic", 2, "", 4, 58, 25000, 25000, 2]
      ]
    };

    const snipes = buildDisenchantSnipes(scan, matPrices, { neutral: bhScan });
    const axe = snipes.find(d => d.id === 15001)!;
    expect(axe).toBeDefined();
    expect(axe.category).toBe("weapon");
    expect(axe.reqEnchanting).toBe(200);
    // Gross EV: 0.75 * 1.5 * 45000 (50625) + 0.20 * 1.5 * 2000 (600) + 0.05 * 1 * 50000 (2500) = 53725
    expect(axe.expectedDeGross).toBe(53725);
    expect(axe.expectedDeNet).toBe(Math.floor(53725 * 0.95));
    expect(axe.profit).toBe(Math.floor(53725 * 0.95) - 20000);
    expect(axe.hordeFloor).toBe(20000);
    expect(axe.bhFloor).toBe(18000);
    expect(axe.bhQty).toBe(3);

    const recipes: CraftingRecipeFeed = {
      recipes: [
        {
          profession: "tailoring",
          product: 15002,
          qty: 1,
          name: "Runecloth Tunic",
          spell: 18409,
          skill: 260,
          reagents: [[14048, 4]] // 4 * 15s = 60s craft cost
        }
      ]
    };
    const shuffles = buildCraftDisenchantShuffles(recipes, scan, { matPrices, houseScans: { neutral: bhScan } });
    expect(shuffles).toHaveLength(1);
    expect(shuffles[0].source).toBe("craft");
    expect(shuffles[0].cost).toBe(6000);
    expect(shuffles[0].profit).toBeGreaterThan(10000);
    expect(shuffles[0].hordeFloor).toBe(10000);
    expect(shuffles[0].bhFloor).toBe(25000);

    const skillFiltered = filterDisenchantDeals(snipes, { maxEnchantingSkill: 175 });
    expect(skillFiltered).toHaveLength(0);
  });

  it("analyzes Darkmoon Faire ticket turn-ins, Card Deck assembly arbitrage, dips, vendor flips, and schedule", () => {
    const scan = makeScan([
      // Glowing Scorpid Blood (10x = 20 tickets) dipped -20% at 30s -> 1.5s/ticket, 180g for 1,200 tickets
      [19933, "", "", "Glowing Scorpid Blood", 1, "", 7, 3000, 3800, 3800, 120, 15, -20, 45, 0.5],
      // Thorium Widget (6x = 20 tickets) at 60s, crafted from 3 Thorium Bar (15s) + 1 Runecloth (5s) = 50s craft
      [15994, "", "", "Thorium Widget", 1, "", 7, 6000, 6000, 6000, 80, 12, 0, 60, 0.6],
      [12359, "", "", "Thorium Bar", 1, "", 7, 1500, 1800, 1800, 500, 40, -15, 250, 0.7],
      [14047, "", "", "Runecloth", 1, "", 7, 500, 500, 500, 900, 60, 0, 500, 0.8],
      // Portals Deck (19277) at 120g vs 8 cards summing to 24g -> huge assembly arbitrage!
      [19277, "", "", "Portals Deck", 4, "", 15, 1_200_000, 1_200_000, 1_200_000, 2, 2, 0, 0.5, 0.3],
      [19276, "", "", "Ace of Portals", 3, "", 15, 100_000, 120_000, 120_000, 3, 3, -10, 1, 0.4],
      [19278, "", "", "Two of Portals", 2, "", 15, 20_000, 25_000, 25_000, 5, 5, 0, 1, 0.4],
      [19279, "", "", "Three of Portals", 2, "", 15, 20_000, 25_000, 25_000, 5, 5, 0, 1, 0.4],
      [19280, "", "", "Four of Portals", 2, "", 15, 10_000, 40_000, 40_000, 5, 5, -75, 1, 0.4],
      [19281, "", "", "Five of Portals", 2, "", 15, 20_000, 25_000, 25_000, 5, 5, 0, 1, 0.4],
      [19282, "", "", "Six of Portals", 2, "", 15, 20_000, 25_000, 25_000, 5, 5, 0, 1, 0.4],
      [19283, "", "", "Seven of Portals", 2, "", 15, 25_000, 25_000, 25_000, 5, 5, 0, 1, 0.4],
      [19284, "", "", "Eight of Portals", 2, "", 15, 25_000, 25_000, 25_000, 5, 5, 0, 1, 0.4],
      // Wood Frog Box (Flik vendor 1g -> AH 30g)
      [11027, "", "", "Wood Frog Box", 1, "", 15, 300_000, 300_000, 300_000, 4, 4, 0, 0.8, 0.4]
    ]);

    const report = buildDarkmoonMarketReport(scan);
    expect(report.cheapest1200?.id).toBe(19933);
    expect(report.cheapest1200?.costPerTicket).toBe(1500);
    expect(report.cheapest1200?.costFor1200Tickets).toBe(1_800_000);

    const widget = report.turnIns.find(t => t.id === 15994)!;
    expect(widget.craftCost).toBe(5000);
    expect(widget.craftProfit).toBe(Math.floor(6000 * 0.95) - 5000);

    const portals = report.decks.find(d => d.deckId === 19277)!;
    expect(portals.assembleCost).toBe(240_000);
    expect(portals.assembleProfit).toBe(Math.floor(1_200_000 * 0.95) - 240_000);
    expect(portals.cards.find(c => c.id === 19280)?.isDip).toBe(true);
    expect(report.bestDeckSpread?.deckId).toBe(19277);

    const frog = report.exclusives.find(e => e.id === 11027)!;
    expect(frog.vendorFlipProfit).toBe(Math.floor(300_000 * 0.95) - 10_000);
    expect(report.buyNowCount).toBeGreaterThan(0);

    // Verify Classic schedule: 1st Friday setup (May 1, 2026) -> opens Monday May 4, 2026
    const activeMonday = Date.UTC(2026, 4, 4, 12, 0, 0);
    const sched = getDarkmoonSchedule(activeMonday);
    expect(sched.status).toBe("active");
    expect(sched.waypoint).toContain("/way ");

    // Verify DE audit fixes: iLvl 61 Epic yields 1x Nexus Crystal (not 1.5x!) and Piccolo (inv=0) is rejected
    const nexusPrices = new Map([[20725, 680_000]]);
    const epic61 = evaluateDisenchantValue(4, 4, 61, nexusPrices)!;
    expect(epic61.gross).toBe(680_000); // strictly 1x Nexus Crystal
    expect(isDisenchantableGear(4, 0, 0)).toBe(false); // Piccolo of the Flaming Fire
    expect(isDisenchantableGear(4, 1, 4)).toBe(false); // Shirt
    expect(isDisenchantableGear(2, 20, 17)).toBe(false); // Fishing Pole
    expect(isDisenchantableGear(4, 2, 7)).toBe(true); // Leather Legs
  });

  it("uses bulk 30d /history to catch 1-day Portals Deck walls, detect 14d Market Dips, and parse Umbral Forever tooltips", () => {
    const days = [1, 2, 3, 4, 5, 6, 7].map(d => 1_796_000_000 + d * 86_400);
    const historyMap = buildHistoryMap({
      days,
      fields: ["minp", "mkt", "med", "qty"],
      items: {
        // Portals Deck normally ~21g all week, then spiked to 120g today
        "19277": [
          [200_000, 220_000, 220_000, 8],
          [210_000, 220_000, 220_000, 8],
          [220_000, 230_000, 230_000, 7],
          [215_000, 225_000, 225_000, 9],
          [195_000, 210_000, 210_000, 10],
          [205_000, 215_000, 215_000, 8],
          [1_200_000, 1_200_000, 1_200_000, 1]
        ],
        // Plaguebloom normally 1g 50s all week, dipped today to 95s (-37% vs 14d med!)
        "13466": [
          [15_000, 15_500, 15_500, 200],
          [14_800, 15_000, 15_000, 210],
          [15_200, 15_500, 15_500, 190],
          [15_000, 15_200, 15_200, 220],
          [14_900, 15_100, 15_100, 230],
          [15_100, 15_400, 15_400, 210],
          [9_500, 10_000, 10_000, 350]
        ]
      }
    });

    const portalsHist = historyMap.get(19277)!;
    expect(portalsHist.med14d).toBe(207_500); // excludes today's 120g spike from baseline!
    const evalWall = evaluatePriceAgainstHistory(1_200_000, portalsHist);
    expect(evalWall.isWallTrap).toBe(true);

    // Confirm Portals Deck 120g wall is caught and NOT pushed as fake +91g deck arbitrage
    const scan = makeScan([
      [19277, "", "", "Portals Deck", 4, "", 15, 1_200_000, 1_200_000, 1_200_000, 1, 1, 463, 0.3, 0.1],
      [19276, "", "", "Ace of Portals", 3, "", 15, 20_000, 20_000, 20_000, 5, 5, 0, 4, 0.2],
      [19278, "", "", "Two of Portals", 2, "", 15, 20_000, 20_000, 20_000, 5, 5, 0, 4, 0.2],
      [19279, "", "", "Three of Portals", 2, "", 15, 20_000, 20_000, 20_000, 5, 5, 0, 4, 0.2],
      [19280, "", "", "Four of Portals", 2, "", 15, 20_000, 20_000, 20_000, 5, 5, 0, 4, 0.2],
      [19281, "", "", "Five of Portals", 2, "", 15, 20_000, 20_000, 20_000, 5, 5, 0, 4, 0.2],
      [19282, "", "", "Six of Portals", 2, "", 15, 20_000, 20_000, 20_000, 5, 5, 0, 4, 0.2],
      [19283, "", "", "Seven of Portals", 2, "", 15, 20_000, 20_000, 20_000, 5, 5, 0, 4, 0.2],
      [19284, "", "", "Eight of Portals", 2, "", 15, 20_000, 20_000, 20_000, 5, 5, 0, 4, 0.2],
      [13466, "", "", "Plaguebloom", 1, "", 7, 9_500, 10_000, 10_000, 350, 30, -35, 180, 0.7]
    ]);
    const report = buildDarkmoonMarketReport(scan, { historyMap });
    const portals = report.decks.find(d => d.deckId === 19277)!;
    expect(portals.isSpikeTrap).toBe(true);
    expect(report.topPlays.some(p => p.id === 19277 && p.kind === "deck")).toBe(false);

    // Historical 14d Market Dips detects Plaguebloom at its 14d low
    const dips = buildHistoricalDipDeals(scan, historyMap);
    expect(dips).toHaveLength(1);
    expect(dips[0].id).toBe(13466);
    expect(dips[0].isAt14dLow).toBe(true);
    expect(dips[0].discountVs14dPct).toBeGreaterThanOrEqual(35);

    // Native Umbral Forever tooltip parser
    const tip = parseUmbralTooltipPayload(1728, {
      id: 1728,
      name: "Teebu's Blazing Longsword",
      q: 4,
      icon: "inv_sword_22",
      lines: [
        { t: "Item Level 65", c: "y" },
        { t: "Main Hand", r: "Sword" },
        { t: "Chance on hit: Blasts a target for 140 Fire damage.", c: "g" },
        { k: "money", t: "Sell Price:", m: 87008 }
      ],
      price: { minp: 120_000_000, qty: 1 }
    });
    expect(tip.source).toBe("umbral");
    expect(tip.lines.some(l => l.tone === "split" && l.rightText === "Sword")).toBe(true);
    expect(tip.lines.some(l => l.tone === "sellprice" && l.copperValue === 87008)).toBe(true);
    expect(tip.lines.some(l => l.tone === "sellprice" && l.copperValue === 120_000_000)).toBe(true);
  });

  it("catches 1-hour buyout walls via 14d history, computes 3x BH deposits, and distinguishes deep vs thin reverse flips", () => {
    // Ankh 39s buyout spike vs 18s 14d median -> flagged as spike even though today's mkt jumped to 39s!
    const ankhAnomaly = detectPriceAnomaly(3900, 3900, 3900, 10, 1800);
    expect(ankhAnomaly.level).toBe("spike");
    expect(ankhAnomaly.reason).toContain("14-day median");

    // Azure Gustwoven Hood 88g Horde vs 2.49g Alliance -> flagged as spike!
    const hoodAnomaly = detectPriceAnomaly(880_700, 880_700, 880_700, 0, null, 24_900);
    expect(hoodAnomaly.level).toBe("spike");

    // Classic 24h AH deposit: 30% on Horde vs 90% (3x) on Blackwater
    expect(classicAhDeposit24h(100_000, "horde")).toBe(30_000);
    expect(classicAhDeposit24h(100_000, "neutral")).toBe(90_000);

    // Reverse Flips: mkt <= sell = deep stock, mkt > sell = thin snipe
    const revScan = makeScan([
      [5530, "", "", "Blinding Powder", 1, "", 7, 99, 250, 250, 3000, 50, 0, 100, 0.5], // mkt 250 > sell 125 -> thin!
      [7972, "", "", "Ichor of Undeath", 1, "", 7, 300, 380, 380, 1000, 40, 0, 100, 0.5] // mkt 380 <= sell 400 -> deep!
    ]);
    const rev = buildReverseOpportunities(revScan, {
      values: {
        5530: [125, "Blinding Powder", "Trade Goods"],
        7972: [400, "Ichor of Undeath", "Trade Goods"]
      }
    });
    expect(rev.find(r => r.id === 5530)?.depthTier).toBe("thin");
    expect(rev.find(r => r.id === 5530)?.estCheapQty).toBeLessThanOrEqual(20);
    expect(rev.find(r => r.id === 7972)?.depthTier).toBe("deep");

    // Cross-House: Ornate Spyglass 4g Horde vs 23s Horde 14d median -> flagged as ghost reset wall!
    const h = makeScan([[5507, "", "", "Ornate Spyglass", 1, "", 7, 40_000, 40_000, 40_000, 4, 4, 0, 10, 0.5]], { ts: 5000 });
    const a = makeScan([[5507, "", "", "Ornate Spyglass", 1, "", 7, 3_000, 3_000, 3_000, 4, 4, 0, 10, 0.5]], { ts: 5000 });
    const n = makeScan([[5507, "", "", "Ornate Spyglass", 1, "", 7, 2_000, 2_000, 2_000, 4, 4, 0, 10, 0.5]], { ts: 5000 });
    const spyglassHist = buildHistoryMap({
      days: [1, 2, 3, 4, 5].map(d => 1_796_000_000 + d * 86_400),
      fields: ["minp", "mkt", "med", "qty"],
      items: {
        "5507": [
          [2300, 2300, 2300, 10],
          [2300, 2300, 2300, 10],
          [2400, 2400, 2400, 10],
          [2200, 2200, 2200, 10],
          [40000, 40000, 40000, 4]
        ]
      }
    });
    const chDeals = buildCrossHouseDeals({ horde: h, alliance: a, neutral: n }, { historyMap: spyglassHist });
    const bhToHorde = chDeals.find(d => d.id === 5507 && d.sellHouse === "horde")!;
    expect(bhToHorde.sellability).toBe("ghost");
    expect(bhToHorde.sellabilityReason).toContain("14d reset wall");
  });

  it("blocks money-losing deposit traps, 14d median reset traps, spiked DE mats, and unlocks BW DE + suffix reverse flips", () => {
    const days = [1, 2, 3, 4, 5, 6].map(d => 1_796_000_000 + d * 86_400);

    // 1. Sniper: Enchanted Battlehammer (12.99g buy, 15.89g Ally, 1.44g 24h deposit x 4 failed relists at 20% saleRate) -> rejected!
    const hSnipe = makeScan([
      [12798, "", "", "Enchanted Battlehammer", 3, "", 2, 129_900, 185_000, 200_000, 3, 3, -25, 1.0, 0.2]
    ]);
    const aSnipe = makeScan([
      [12798, "", "", "Enchanted Battlehammer", 3, "", 2, 158_900, 158_900, 158_900, 4, 4, 0, 1.0, 0.2]
    ]);
    const snipeSellbacks = { values: { 12798: [48_124, "Enchanted Battlehammer", "Weapon"] as [number, string, string] } };
    const snipesAfterDep = buildSniperDeals(hSnipe, { alliance: aSnipe }, null, snipeSellbacks);
    expect(snipesAfterDep.some(d => d.id === 12798)).toBe(false);

    // 2. Cross-House: Flurry Axe (400g BW -> 449g Horde) with 279g Horde 14d median -> Reset trap (ghost!)
    //    AND Huge Quartz Gem (+37s profit vs 6g 24h deposit) -> Deposit trap (ghost!)
    const hCh = makeScan(
      [
        [871, "", "", "Flurry Axe", 4, "", 2, 4_490_000, 4_490_000, 4_490_000, 5, 5, 0, 1.5, 0.3],
        [7777, "", "", "Huge Quartz Gem", 2, "", 7, 214_490, 214_490, 214_490, 10, 5, 0, 10, 0.5]
      ],
      { ts: 6000 }
    );
    const nCh = makeScan(
      [
        [871, "", "", "Flurry Axe", 4, "", 2, 4_006_969, 4_006_969, 4_006_969, 2, 2, 0, 1.5, 0.3],
        [7777, "", "", "Huge Quartz Gem", 2, "", 7, 200_000, 200_000, 200_000, 4, 4, 0, 10, 0.5]
      ],
      { ts: 6000 }
    );
    const aCh = makeScan([], { ts: 6000 });
    const chHist = buildHistoryMap({
      days,
      fields: ["minp", "mkt", "med", "qty"],
      items: {
        "871": days.map((_, i) => [i === days.length - 1 ? 4_490_000 : 2_790_000, 2_790_000, 2_790_000, 4])
      }
    });
    const chSellbacks = { values: { 7777: [200_000, "Huge Quartz Gem", "Trade Goods"] as [number, string, string] } };
    const chAudit = buildCrossHouseDeals(
      { horde: hCh, neutral: nCh, alliance: aCh },
      { historyMap: chHist, sellbacks: chSellbacks }
    );
    const flurry = chAudit.find(d => d.id === 871 && d.sellHouse === "horde")!;
    expect(flurry.sellability).toBe("ghost");
    expect(flurry.sellabilityReason).toContain("Reset trap");
    const quartz = chAudit.find(d => d.id === 7777 && d.sellHouse === "horde")!;
    expect(quartz.sellability).toBe("ghost");
    expect(quartz.sellabilityReason).toContain("Deposit trap");

    // 3. DE Mat price cap (spiked 2.1x mat capped to 1.15x 14d median) + Blackwater -> DE snipe scanning
    const deHorde: AuctionScan = {
      ts: 6000,
      fields: ["id", "bkey", "sfx", "name", "q", "icon", "cls", "ilvl", "minp", "mkt", "qty"],
      rows: [
        [11134, "", "", "Lesser Mystic Essence", 1, "", 7, 1, 1468, 1468, 20], // Spiked 2.1x above 700c 14d median!
        [16204, "", "", "Illusion Dust", 1, "", 7, 1, 2000, 2000, 100],
        [16203, "", "", "Greater Eternal Essence", 1, "", 7, 1, 45000, 45000, 50],
        [14344, "", "", "Large Brilliant Shard", 1, "", 7, 1, 50000, 50000, 20]
      ]
    };
    const deBw: AuctionScan = {
      ts: 6000,
      fields: ["id", "bkey", "sfx", "name", "q", "icon", "cls", "ilvl", "minp", "mkt", "qty"],
      rows: [[22222, "", "", "Arcane Star", 2, "", 2, 61, 16000, 16000, 2]]
    };
    const deHist = buildHistoryMap({
      days,
      fields: ["minp", "mkt", "med", "qty"],
      items: {
        "11134": days.map((_, i) => [i === days.length - 1 ? 1468 : 700, 700, 700, 20])
      }
    });
    const cappedMats = extractDeMatPrices(deHorde, deHist);
    expect(cappedMats.get(11134)).toBe(Math.round(700 * 1.05)); // Capped at 1.05x 14d median!
    const bwDeSnipes = buildDisenchantSnipes(deBw, cappedMats, { horde: deHorde, neutral: deBw }, "neutral");
    expect(bwDeSnipes).toHaveLength(1);
    expect(bwDeSnipes[0].buyHouse).toBe("neutral");
    expect(bwDeSnipes[0].profit).toBeGreaterThan(20_000);

    // 4. Reverse Flips include random-enchant green gear (bkey/sfx) and deduplicate by item id
    const suffixRevScan = makeScan([
      [864, "b1", "1185", "Knightly Longsword of the Bear", 2, "", 2, 9500, 9500, 9500, 2, 2, 0, 1, 0.2],
      [864, "b2", "1186", "Knightly Longsword of the Monkey", 2, "", 2, 9200, 9200, 9200, 3, 3, 0, 1, 0.2]
    ]);
    const suffixRev = buildReverseOpportunities(suffixRevScan, {
      values: { 864: [9716, "Knightly Longsword", "Weapon"] }
    });
    expect(suffixRev).toHaveLength(1);
    expect(suffixRev[0].ah).toBe(9200);
    expect(suffixRev[0].qty).toBe(5);
    expect(suffixRev[0].profit).toBe(516);

    // 5. Transmute Radar catches Horde 14d reset traps (Major Mana Potion)
    const rH = makeScan([[13444, "", "", "Major Mana Potion", 1, "", 0, 18797, 18797, 18797, 50, 20, 0, 100, 0.8]], { ts: 6000 });
    const rN = makeScan([[13444, "", "", "Major Mana Potion", 1, "", 0, 15025, 15025, 15025, 20, 10, 0, 100, 0.8]], { ts: 6000 });
    const rA = makeScan([[13444, "", "", "Major Mana Potion", 1, "", 0, 17400, 17400, 17400, 40, 20, 0, 100, 0.8]], { ts: 6000 });
    const rHist = buildHistoryMap({
      days,
      fields: ["minp", "mkt", "med", "qty"],
      items: { "13444": days.map((_, i) => [i === days.length - 1 ? 18797 : 8899, 8899, 8899, 50]) }
    });
    const radarRows = buildTransmuteRadar({ horde: rH, neutral: rN, alliance: rA }, undefined, { historyMap: rHist });
    expect(radarRows[0].signal).toBe("ghost-trap");
    expect(radarRows[0].signalLabel).toContain("reset trap");
  });
});
