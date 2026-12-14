import { describe, expect, it } from "vitest";
import { isCraftingDealLiquid } from "../src/domain/crafting.ts";
import { buildGoldCampaign } from "../src/domain/goldCampaign.ts";
import { tradePicks } from "../src/domain/opportunities.ts";
import { isLikelyAllianceOnlyVendor, isLimitedStockVendorItem } from "../src/domain/vendorWaypoints.ts";
import type { SniperDeal } from "../src/domain/sniper.ts";
import type {
  CraftingDeal,
  CrossHouseDeal,
  OpportunityItem,
  ReverseOpportunityItem
} from "../src/domain/types.ts";

describe("Multi-strategy 1,000g Gold Campaign planner", () => {
  const opp: OpportunityItem = {
    id: 6328,
    name: "Recipe: Longjaw Mud Snapper",
    category: "recipes",
    baseCost: 400,
    cost: 400,
    ah: 2400,
    floor: 2400,
    net: 2280,
    profit: 1880,
    source: "api",
    roi: 4.7,
    demand: 18,
    potential: 33840,
    qty: 30,
    stockQty: 30,
    stockSource: "api",
    stockDays: 1.67,
    auctions: 8,
    market: 2400,
    median: 2400,
    saleRate: 0.6,
    change24: 0,
    quality: 1,
    icon: "",
    vendorNpc: 3027,
    vendorCount: 1,
    allianceOnlyVendor: false,
    anomaly: { level: "ok", ratio: 1, reason: "" }
  };

  const craft: CraftingDeal = {
    id: 14342,
    productId: 14342,
    name: "Mooncloth",
    category: "crafted",
    icon: "",
    quality: 1,
    recipeName: "Mooncloth",
    recipeId: 14526,
    spell: 18560,
    profession: "tailoring",
    skill: 250,
    taughtBy: [14526],
    taughtByNames: ["Pattern: Mooncloth"],
    yieldQty: 1,
    cooldownHours: 96,
    cooldownDays: 4,
    materials: [
      {
        id: 14256,
        name: "Felcloth",
        icon: "",
        quantity: 2,
        unitPrice: 10000,
        ahUnitPrice: 10000,
        vendorUnitPrice: null,
        priceSource: "ah",
        subtotal: 20000,
        listedQty: 100,
        missingReason: ""
      }
    ],
    usesVendorReagent: false,
    cost: 20000,
    floor: 700000,
    market: 700000,
    vendorSellValue: 2000,
    vendorBeatsAh: false,
    gross: 700000,
    net: 665000,
    profit: 645000,
    roi: 32.25,
    demand: 75,
    saleRate: 0.82,
    stockQty: 120,
    stockSource: "online",
    stockDays: 1.6,
    dailyPotential: 161250,
    cutPercent: 5,
    house: "horde",
    anomaly: { level: "ok", ratio: 1, reason: "" }
  };

  const cross: CrossHouseDeal = {
    id: 12360,
    name: "Arcanite Bar",
    category: "supplies",
    icon: "",
    quality: 1,
    buyHouse: "horde",
    sellHouse: "neutral",
    buy: 200000,
    resale: 300000,
    resaleAfterCut: 255000,
    cutPercent: 15,
    profit: 55000,
    roi: 0.275,
    demand: 25,
    stockQty: 30,
    stockDays: 1.2,
    buyQty: 12,
    buyAuctions: 6,
    sellAuctions: 8,
    saleRate: 0.65,
    market: 295000,
    avgSale: 290000,
    otherFactionHouse: "alliance",
    otherFactionFloor: 350000,
    buyerSavings: 50000,
    sellability: "verified",
    sellabilityReason: "Alliance saves 5g (goblin relist margin) · 8 BH listings",
    prices: { horde: 200000, alliance: 350000, neutral: 300000 }
  };

  const ghostCross: CrossHouseDeal = {
    id: 99901,
    name: "Pattern: Trapper's Leather Armor",
    category: "recipes",
    icon: "",
    quality: 1,
    buyHouse: "horde",
    sellHouse: "neutral",
    buy: 1100,
    resale: 300600,
    resaleAfterCut: 255510,
    cutPercent: 15,
    profit: 254410,
    roi: 231.28,
    demand: 20,
    stockQty: 2,
    stockDays: 0.1,
    buyQty: 5,
    buyAuctions: 3,
    sellAuctions: 2,
    saleRate: 0.5,
    market: 300600,
    avgSale: 2000,
    otherFactionHouse: "alliance",
    otherFactionFloor: 2500,
    buyerSavings: -298100,
    sellability: "ghost",
    sellabilityReason: "Cheaper on Alliance AH (25s) — buyers won't pay more on Blackwater",
    prices: { horde: 1100, alliance: 2500, neutral: 300600 }
  };

  const rev: ReverseOpportunityItem = {
    id: 5555,
    name: "Cheap Plate Helm",
    category: "gear",
    itemClass: "Armor",
    ah: 1000,
    sell: 3500,
    profit: 2500,
    totalProfit: 2500,
    roi: 2.5,
    icon: "",
    quality: 2,
    qty: 1,
    source: "api"
  };

  it("diversifies across all enabled strategies and computes progress + days to 1,000g", () => {
    const plan = buildGoldCampaign(
      {
        opportunities: [opp],
        craftingDeals: [craft],
        crossHouseDeals: [cross, ghostCross],
        reverseOpportunities: [rev],
        vendors: null
      },
      {
        targetGold: 1000,
        currentGold: 250,
        workingCapitalGold: "",
        strategies: { crafting: true, crossHouse: true, vendor: true, reverse: true },
        professions: []
      }
    );

    expect(plan.targetCopper).toBe(10_000_000);
    expect(plan.currentCopper).toBe(2_500_000);
    expect(plan.remainingCopper).toBe(7_500_000);
    expect(plan.progressPct).toBe(25);
    expect(plan.plays).toHaveLength(4);
    expect(plan.plays.some(p => p.itemId === ghostCross.id)).toBe(false);
    expect(plan.breakdown).toHaveLength(4);
    expect(plan.totalDailyProfit).toBeGreaterThan(200_000); // > 20g/day from these 4 sample plays
    expect(plan.estimatedDays).toBe(Math.ceil(7_500_000 / plan.totalDailyProfit));
  });

  it("strictly respects workingCapitalGold budget and profession filters", () => {
    const plan = buildGoldCampaign(
      {
        opportunities: [opp],
        craftingDeals: [craft],
        crossHouseDeals: [cross],
        reverseOpportunities: [rev],
        vendors: null
      },
      {
        targetGold: 1000,
        currentGold: 0,
        workingCapitalGold: 5, // Only 5g budget -> excludes 20g+ Arcanite Bar cross-house!
        strategies: { crafting: true, crossHouse: true, vendor: true, reverse: true },
        professions: ["alchemy"] // Excludes tailoring Mooncloth!
      }
    );

    expect(plan.totalDailySpend).toBeLessThanOrEqual(50_000);
    expect(plan.plays.some(p => p.itemId === 12360)).toBe(false);
    expect(plan.plays.some(p => p.itemId === 14342)).toBe(false);
    expect(plan.plays.map(p => p.strategy).sort()).toEqual(["reverse", "vendor"]);
  });

  it("tailors plays by character level, profession skill caps, next skill unlocks, and current-gold fit", () => {
    const winterspringOpp: OpportunityItem = {
      ...opp,
      id: 16221,
      name: "Formula: Enchant Chest - Major Health",
      vendorNpc: 11187 // Himmik in Winterspring (Lv 53+ zone)
    };
    const plan = buildGoldCampaign(
      {
        opportunities: [opp, winterspringOpp],
        craftingDeals: [craft], // Mooncloth requires Tailoring 250
        crossHouseDeals: [cross],
        reverseOpportunities: [rev],
        vendors: null
      },
      {
        targetGold: 1000,
        currentGold: 15, // Starter bankroll (<25g)
        workingCapitalGold: "",
        characterLevel: 35,
        fitToCurrentGold: true,
        strategies: { crafting: true, crossHouse: true, vendor: true, reverse: true },
        professions: [],
        professionSkills: { tailoring: 225 }
      }
    );

    // Tailoring 225 cannot craft Mooncloth (250) yet, so it's hidden & surfaced as next skill unlock!
    expect(plan.plays.some(p => p.itemId === craft.id)).toBe(false);
    expect(plan.routeBrief.filteredBySkillCount).toBe(1);
    expect(plan.routeBrief.nextUnlocks).toHaveLength(1);
    expect(plan.routeBrief.nextUnlocks[0]).toMatchObject({
      profession: "tailoring",
      currentSkill: 225,
      requiredSkill: 250,
      skillGap: 25,
      name: "Mooncloth"
    });
    // Lv 35 skips Winterspring vendor flip while keeping safe Horde vendor flip
    expect(plan.plays.some(p => p.itemId === winterspringOpp.id)).toBe(false);
    expect(plan.routeBrief.filteredByZoneCount).toBeGreaterThanOrEqual(1);
    // fitToCurrentGold caps total daily spend <= 15g (150,000c)
    expect(plan.totalDailySpend).toBeLessThanOrEqual(150_000);
    expect(plan.routeBrief.bankrollTier).toBe("starter");
    expect(plan.routeBrief.headline).toContain("Lv 35");
    expect(plan.routeBrief.headline).toContain("Tailoring 225");
    expect(plan.routeBrief.steps.length).toBeGreaterThanOrEqual(2);
  });

  it("includes hot AH sniper flips, separates AH vs vendor shopping terms, and recalculates immediately on hourly price changes", () => {
    const sniper: SniperDeal = {
      id: 2801,
      name: "Blade of Hanna",
      icon: "inv_sword_10",
      quality: 4,
      itemLevel: 64,
      reqLevel: 59,
      category: "weapon",
      floor: 600_000, // 60g
      market: 800_000,
      median: 820_000,
      targetResale: 800_000, // 80g
      netResale: 760_000,
      profit: 160_000, // +16g
      roi: 160_000 / 600_000,
      discountPct: 25,
      change24: -18,
      demand: 6,
      saleRate: 0.42,
      auctions: 4,
      qty: 4,
      stockDays: 4 / 6,
      allianceFloor: 780_000,
      tier: "hot",
      reason: "25% below Alliance-capped fair value"
    };

    const bhBuyCross: CrossHouseDeal = {
      ...cross,
      id: 7078,
      name: "Essence of Fire",
      buyHouse: "neutral",
      sellHouse: "horde",
      buy: 50_000,
      resale: 90_000,
      resaleAfterCut: 85_500,
      cutPercent: 5,
      profit: 35_500,
      roi: 0.71,
      prices: { horde: 90_000, alliance: 88_000, neutral: 50_000 }
    };

    const planHour1 = buildGoldCampaign(
      {
        opportunities: [opp],
        craftingDeals: [craft],
        crossHouseDeals: [bhBuyCross],
        reverseOpportunities: [rev],
        sniperDeals: [sniper],
        vendors: null
      },
      {
        targetGold: 1000,
        currentGold: 200,
        workingCapitalGold: "",
        strategies: { crafting: true, sniper: true, crossHouse: true, vendor: true, reverse: true },
        professions: []
      }
    );

    const vendorPlay = planHour1.plays.find(p => p.strategy === "vendor");
    const sniperPlay = planHour1.plays.find(p => p.strategy === "sniper");
    const crossPlay = planHour1.plays.find(p => p.strategy === "crossHouse");
    const craftPlay = planHour1.plays.find(p => p.strategy === "crafting");

    expect(vendorPlay).toMatchObject({
      buySource: "vendor",
      sellSource: "ah-horde",
      unitCost: 400,
      unitSell: 2400,
      shoppingTerms: []
    });
    expect(sniperPlay).toMatchObject({
      buySource: "ah-horde",
      sellSource: "ah-horde",
      unitCost: 600_000,
      unitSell: 800_000,
      shoppingTerms: ["Blade of Hanna"]
    });
    expect(crossPlay).toMatchObject({
      buySource: "ah-neutral",
      sellSource: "ah-horde",
      unitCost: 50_000,
      unitSell: 90_000,
      shoppingTerms: ["Essence of Fire"]
    });
    expect(craftPlay).toMatchObject({
      buySource: "ah-horde",
      sellSource: "ah-horde",
      unitCost: 20_000,
      unitSell: 700_000,
      shoppingTerms: ["Felcloth"]
    });

    // Simulate hourly market price shift: Mooncloth jumps +20g & Blade of Hanna drops 10g cheaper
    const craftHour2: CraftingDeal = {
      ...craft,
      floor: 900_000,
      gross: 900_000,
      net: 855_000,
      profit: 835_000
    };
    const sniperHour2: SniperDeal = {
      ...sniper,
      floor: 500_000,
      profit: 260_000
    };

    const planHour2 = buildGoldCampaign(
      {
        opportunities: [opp],
        craftingDeals: [craftHour2],
        crossHouseDeals: [bhBuyCross],
        reverseOpportunities: [rev],
        sniperDeals: [sniperHour2],
        vendors: null
      },
      {
        targetGold: 1000,
        currentGold: 200,
        workingCapitalGold: "",
        strategies: { crafting: true, sniper: true, crossHouse: true, vendor: true, reverse: true },
        professions: []
      }
    );

    expect(planHour2.totalDailyProfit).toBeGreaterThan(planHour1.totalDailyProfit);
    expect(planHour2.estimatedDays!).toBeLessThan(planHour1.estimatedDays!);
    expect(planHour2.plays.find(p => p.strategy === "sniper")?.unitCost).toBe(500_000);
    expect(planHour2.plays.find(p => p.strategy === "crafting")?.unitSell).toBe(900_000);
  });

  it("strictly excludes Slow (>3d), Rare (>14d), and Unknown stock movers across all Gold Goal strategies", () => {
    const slowVendor: OpportunityItem = { ...opp, id: 9001, name: "Slow Vendor Flip", stockDays: 5.2 };
    const rareCraft: CraftingDeal = { ...craft, id: 9002, name: "Rare CD Craft", stockDays: 18 };
    const slowCross: CrossHouseDeal = { ...cross, id: 9003, name: "Slow Cross-House", stockDays: 4.5 };
    const slowSniper: SniperDeal = {
      id: 9004,
      name: "Slow Gear Snipe",
      icon: "inv_sword_10",
      quality: 3,
      itemLevel: 50,
      reqLevel: 45,
      category: "weapon",
      floor: 100_000,
      market: 200_000,
      median: 200_000,
      targetResale: 200_000,
      netResale: 190_000,
      profit: 90_000,
      roi: 0.9,
      discountPct: 50,
      change24: -20,
      demand: 1.5,
      saleRate: 0.35,
      auctions: 8,
      qty: 10, // 10 / 1.5 = 6.67d -> Slow
      stockDays: 10 / 1.5,
      allianceFloor: 195_000,
      tier: "hot",
      reason: "50% below fair value"
    };
    const fastSniper: SniperDeal = {
      ...slowSniper,
      id: 9005,
      name: "Fast Gear Snipe",
      demand: 6,
      qty: 4, // 4 / 6 = 0.67d -> Fast
      stockDays: 4 / 6
    };

    const plan = buildGoldCampaign(
      {
        opportunities: [opp, slowVendor],
        craftingDeals: [craft, rareCraft],
        crossHouseDeals: [cross, slowCross],
        reverseOpportunities: [rev],
        sniperDeals: [slowSniper, fastSniper],
        vendors: null
      },
      {
        targetGold: 1000,
        currentGold: 200,
        workingCapitalGold: "",
        strategies: { crafting: true, sniper: true, crossHouse: true, vendor: true, reverse: true },
        professions: []
      }
    );

    const ids = new Set(plan.plays.map(p => p.itemId));
    expect(ids.has(9001)).toBe(false);
    expect(ids.has(9002)).toBe(false);
    expect(ids.has(9003)).toBe(false);
    expect(ids.has(9004)).toBe(false);
    expect(ids.has(9005)).toBe(true);
    expect(plan.plays.every(p => p.stockDays !== null && p.stockDays <= 3)).toBe(true);
  });

  it("excludes limited-stock vendor recipes (like Pattern: Invoker's Cord) from Gold Goal & Trade Now and flags Alliance-only Karandonna", () => {
    expect(isLimitedStockVendorItem(215369)).toBe(true);
    expect(isLikelyAllianceOnlyVendor(29491, 2, 3427)).toBe(true);

    const invokerCord: OpportunityItem = {
      ...opp,
      id: 215369,
      name: "Pattern: Invoker's Cord",
      vendorNpc: 3364,
      profit: 39_600,
      limitedStock: true
    };
    const picks = tradePicks([opp, invokerCord]);
    expect(picks.map(p => p.id)).toEqual([opp.id]);

    const plan = buildGoldCampaign(
      {
        opportunities: [opp, invokerCord],
        craftingDeals: [],
        crossHouseDeals: [],
        reverseOpportunities: [],
        vendors: null
      },
      {
        targetGold: 1000,
        currentGold: 0,
        workingCapitalGold: "",
        strategies: { vendor: true },
        professions: []
      }
    );
    expect(plan.plays.map(p => p.itemId)).toEqual([opp.id]);
  });

  it("keeps high-volume cooldown crafts like Mooncloth (104/d, 3.2d stock) and Arcanite Bar (112/d, 4.3d stock) in Crafting 'Sells well' & Gold Goal while excluding slow gear", () => {
    const liveMooncloth: CraftingDeal = { ...craft, demand: 104.2, stockQty: 338, stockDays: 3.24 };
    const slowArchmage: CraftingDeal = {
      ...craft,
      id: 14143,
      productId: 14143,
      name: "Belt of the Archmage",
      cooldownHours: null,
      cooldownDays: null,
      demand: 0.1,
      stockQty: 8,
      stockDays: 77.8
    };

    expect(isCraftingDealLiquid(liveMooncloth)).toBe(true);
    expect(isCraftingDealLiquid(slowArchmage)).toBe(false);

    const plan = buildGoldCampaign(
      {
        opportunities: [],
        craftingDeals: [liveMooncloth, slowArchmage],
        crossHouseDeals: [],
        reverseOpportunities: [],
        vendors: null
      },
      {
        targetGold: 1000,
        currentGold: 100,
        workingCapitalGold: "",
        strategies: { crafting: true, crossHouse: false, vendor: false, reverse: false },
        professions: ["tailoring"]
      }
    );
    expect(plan.plays.map(p => p.itemId)).toEqual([14342]);
  });
});
