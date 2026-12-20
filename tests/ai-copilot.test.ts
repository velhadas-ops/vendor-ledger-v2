import { describe, expect, it, vi } from "vitest";
import geminiHandler from "../api/gemini.mjs";
import { fetchAhPriceEuPvpHordeResult } from "../src/domain/ahprice.ts";
import {
  GEMINI_TOOL_DECLARATIONS,
  checkProxyStatus,
  executeCopilotTool,
  formatCopperPlain,
  runCopilotTurn,
  runLocalCopilotTurn,
  type CopilotContext
} from "../src/domain/aiCopilot.ts";
import type { DisenchantDeal } from "../src/domain/disenchant.ts";
import type { DurotarSupplyReport } from "../src/domain/durotarSupply.ts";
import type { DarkmoonMarketReport } from "../src/domain/events.ts";
import type { RareVendorSpawnRow } from "../src/domain/rareVendors.ts";
import type { SniperDeal } from "../src/domain/sniper.ts";
import type {
  CraftingDeal,
  CrossHouseDeal,
  LookupItem,
  OpportunityItem,
  ReverseOpportunityItem
} from "../src/domain/types.ts";

function makeContext(overrides: Partial<CopilotContext> = {}): {
  ctx: CopilotContext;
  spies: {
    navigateView: ReturnType<typeof vi.fn>;
    setCraftingFilters: ReturnType<typeof vi.fn>;
    openLookup: ReturnType<typeof vi.fn>;
    setEventsTab: ReturnType<typeof vi.fn>;
  };
} {
  const spies = {
    navigateView: vi.fn(),
    setCraftingFilters: vi.fn(),
    openLookup: vi.fn(),
    setEventsTab: vi.fn()
  };

  const lookupItems: LookupItem[] = [
    {
      key: "4340::",
      id: 4340,
      bkey: "",
      sfx: "",
      name: "Gray Dye",
      category: "trade goods",
      icon: "inv_potion_10",
      quality: 1,
      prices: {
        horde: { floor: 15_000, market: 16_000, qty: 24, demand: 12, ts: 1_700_000_000, change24: 0 },
        alliance: { floor: 14_000, market: 15_000, qty: 18, demand: 10, ts: 1_700_000_000, change24: 0 },
        neutral: { floor: 20_000, market: 21_000, qty: 5, demand: 4, ts: 1_700_000_000, change24: 0 }
      },
      local: null
    },
    {
      key: "13452::",
      id: 13452,
      bkey: "",
      sfx: "",
      name: "Elixir of the Mongoose",
      category: "consumables",
      icon: "inv_potion_32",
      quality: 1,
      prices: {
        horde: { floor: 45_000, market: 48_000, qty: 40, demand: 32, ts: 1_700_000_000, change24: -5 }
      },
      local: null
    }
  ];

  const opportunities: OpportunityItem[] = [
    {
      id: 4340,
      name: "Gray Dye",
      category: "supplies",
      baseCost: 3_500,
      cost: 3_150,
      ah: 15_000,
      floor: 15_000,
      net: 14_250,
      profit: 11_100,
      source: "api",
      roi: 11_100 / 3_150,
      demand: 12,
      potential: 133_200,
      qty: 20,
      stockQty: 20,
      stockSource: "api",
      stockDays: 1.7,
      auctions: 4,
      market: 16_000,
      median: 15_500,
      saleRate: 0.45,
      change24: 0,
      quality: 1,
      icon: "inv_potion_10",
      vendorNpc: 3364,
      vendorCount: 12,
      allianceOnlyVendor: false,
      limitedStock: false,
      anomaly: { level: "ok", ratio: 0.94, reason: "" }
    },
    {
      id: 99901,
      name: "Slow Stormwind Spice",
      category: "supplies",
      baseCost: 1_000,
      cost: 1_000,
      ah: 30_000,
      floor: 30_000,
      net: 28_500,
      profit: 27_500,
      source: "api",
      roi: 27.5,
      demand: 1,
      potential: 27_500,
      qty: 12,
      stockQty: 12,
      stockSource: "api",
      stockDays: 12,
      auctions: 3,
      market: 30_000,
      median: 30_000,
      saleRate: 0.1,
      change24: 0,
      quality: 1,
      icon: "inv_misc_food_01",
      vendorNpc: 340,
      vendorCount: 1,
      allianceOnlyVendor: true,
      limitedStock: false,
      anomaly: { level: "ok", ratio: 1, reason: "" }
    },
    {
      id: 99902,
      name: "Spike Trap Herb",
      category: "supplies",
      baseCost: 1_000,
      cost: 1_000,
      ah: 90_000,
      floor: 90_000,
      net: 85_500,
      profit: 84_500,
      source: "api",
      roi: 84.5,
      demand: 20,
      potential: 1_690_000,
      qty: 5,
      stockQty: 5,
      stockSource: "api",
      stockDays: 0.3,
      auctions: 1,
      market: 20_000,
      median: 20_000,
      saleRate: 0.3,
      change24: 200,
      quality: 1,
      icon: "inv_misc_herb_01",
      vendorNpc: 3364,
      vendorCount: 10,
      allianceOnlyVendor: false,
      limitedStock: false,
      anomaly: { level: "spike", ratio: 4.5, reason: "Reset wall" }
    }
  ];

  const reverseOpportunities: ReverseOpportunityItem[] = [
    {
      id: 8170,
      name: "Rugged Leather",
      category: "materials",
      itemClass: "Trade Goods",
      ah: 4_000,
      sell: 5_000,
      profit: 1_000,
      totalProfit: 40_000,
      roi: 0.25,
      icon: "inv_misc_leatherscrap_02",
      quality: 1,
      qty: 40,
      source: "api"
    }
  ];

  const hordeCraftingDeals: CraftingDeal[] = [
    {
      id: 14100,
      productId: 14100,
      name: "Runecloth Bag",
      category: "bag",
      slot: "bag",
      icon: "inv_misc_bag_19",
      quality: 1,
      recipeName: "Runecloth Bag",
      recipeId: 14468,
      spell: 18405,
      profession: "tailoring",
      skill: 260,
      isBop: false,
      taughtBy: [],
      taughtByNames: [],
      yieldQty: 1,
      cooldownHours: null,
      cooldownDays: null,
      materials: [
        {
          id: 14048,
          name: "Bolt of Runecloth",
          icon: "inv_fabric_purplefire_01",
          quantity: 5,
          unitPrice: 4_000,
          ahUnitPrice: 4_200,
          vendorUnitPrice: null,
          priceSource: "craft",
          subtotal: 20_000,
          listedQty: 100,
          missingReason: ""
        }
      ],
      usesVendorReagent: true,
      cost: 22_000,
      floor: 45_000,
      market: 46_000,
      vendorSellValue: 5_000,
      vendorBeatsAh: false,
      gross: 45_000,
      net: 42_750,
      profit: 20_750,
      roi: 20_750 / 22_000,
      demand: 14,
      saleRate: 0.5,
      stockQty: 10,
      stockSource: "online",
      stockDays: 0.7,
      dailyPotential: 290_500,
      cutPercent: 5,
      house: "horde",
      anomaly: { level: "ok", ratio: 1, reason: "" }
    },
    {
      id: 14342,
      productId: 14342,
      name: "Mooncloth",
      category: "trade-goods",
      slot: "trade-goods",
      icon: "inv_fabric_moonrag_01",
      quality: 1,
      recipeName: "Mooncloth",
      recipeId: 14483,
      spell: 18560,
      profession: "tailoring",
      skill: 250,
      isBop: false,
      taughtBy: [],
      taughtByNames: [],
      yieldQty: 1,
      cooldownHours: 96,
      cooldownDays: 4,
      materials: [
        {
          id: 14256,
          name: "Felcloth",
          icon: "inv_fabric_felrag",
          quantity: 2,
          unitPrice: 30_000,
          ahUnitPrice: 30_000,
          vendorUnitPrice: null,
          priceSource: "ah",
          subtotal: 60_000,
          listedQty: 20,
          missingReason: ""
        }
      ],
      usesVendorReagent: false,
      cost: 60_000,
      floor: 180_000,
      market: 180_000,
      vendorSellValue: 2_000,
      vendorBeatsAh: false,
      gross: 180_000,
      net: 171_000,
      profit: 111_000,
      roi: 111_000 / 60_000,
      demand: 8,
      saleRate: 0.6,
      stockQty: 12,
      stockSource: "online",
      stockDays: 1.5,
      dailyPotential: 222_000,
      cutPercent: 5,
      house: "horde",
      anomaly: { level: "ok", ratio: 1, reason: "" }
    }
  ];

  const craftDeShuffles: DisenchantDeal[] = [
    {
      id: 10021,
      name: "Shadoweave Pants",
      icon: "inv_pants_06",
      quality: 2,
      itemLevel: 47,
      reqEnchanting: 175,
      source: "craft",
      arcaneSalvager: true,
      profession: "tailoring",
      slot: "legs",
      slotLabel: "Legs",
      category: "armor",
      cost: 25_000,
      expectedDeGross: 42_000,
      expectedDeNet: 39_900,
      profit: 14_900,
      roi: 14_900 / 25_000,
      qty: 1,
      totalProfit: 14_900,
      yields: [],
      primaryMatId: 11176,
      primaryMatName: "Dream Dust",
      reagentsSummary: "6x Bolt of Mageweave, 2x Shadow Silk",
      hordeFloor: 35_000,
      hordeQty: 2,
      bhFloor: null,
      bhQty: 0,
      allianceFloor: null
    }
  ];

  const crossHouseDeals: CrossHouseDeal[] = [
    {
      id: 13468,
      name: "Black Lotus",
      category: "supplies",
      icon: "inv_misc_herb_blacklotus",
      quality: 2,
      buyHouse: "neutral",
      sellHouse: "horde",
      buy: 150_000,
      resale: 220_000,
      resaleAfterCut: 209_000,
      cutPercent: 5,
      profit: 59_000,
      roi: 59_000 / 150_000,
      demand: 9,
      stockQty: 18,
      stockDays: 2,
      buyQty: 3,
      buyAuctions: 2,
      sellAuctions: 6,
      saleRate: 0.7,
      market: 225_000,
      avgSale: 215_000,
      otherFactionHouse: "alliance",
      otherFactionFloor: 218_000,
      buyerSavings: 0,
      sellability: "verified",
      sellabilityReason: "Verified Horde liquidity",
      prices: { horde: 220_000, alliance: 218_000, neutral: 150_000 }
    },
    {
      id: 99903,
      name: "Ghost Trap Recipe",
      category: "recipes",
      icon: "inv_scroll_03",
      quality: 2,
      buyHouse: "horde",
      sellHouse: "neutral",
      buy: 50_000,
      resale: 400_000,
      resaleAfterCut: 340_000,
      cutPercent: 15,
      profit: 290_000,
      roi: 5.8,
      demand: 0.2,
      stockQty: 1,
      stockDays: 5,
      buyQty: 1,
      buyAuctions: 1,
      sellAuctions: 1,
      saleRate: 0.05,
      market: 400_000,
      avgSale: null,
      otherFactionHouse: "alliance",
      otherFactionFloor: 45_000,
      buyerSavings: 0,
      sellability: "ghost",
      sellabilityReason: "Overpriced vs Alliance — ghost trap",
      prices: { horde: 50_000, alliance: 45_000, neutral: 400_000 }
    }
  ];

  const sniperDeals: SniperDeal[] = [
    {
      id: 14551,
      name: "Edgemaster's Handguards",
      icon: "inv_gauntlets_30",
      quality: 4,
      itemLevel: 49,
      reqLevel: 44,
      category: "armor",
      floor: 3_000_000,
      market: 6_000_000,
      median: 5_800_000,
      targetResale: 6_000_000,
      netResale: 5_700_000,
      profit: 2_700_000,
      roi: 0.9,
      discountPct: 50,
      change24: -45,
      demand: 2.5,
      saleRate: 0.4,
      auctions: 1,
      qty: 1,
      stockDays: 0.4,
      allianceFloor: 5_900_000,
      tier: "hot",
      reason: "Undercut 50% below wall"
    }
  ];

  const disenchantSnipes: DisenchantDeal[] = [
    {
      id: 13033,
      name: "Zealot Blade",
      icon: "inv_sword_10",
      quality: 3,
      itemLevel: 54,
      reqEnchanting: 225,
      source: "ah",
      arcaneSalvager: true,
      category: "weapon",
      cost: 12_000,
      expectedDeGross: 25_000,
      expectedDeNet: 23_750,
      profit: 11_750,
      roi: 11_750 / 12_000,
      qty: 2,
      totalProfit: 23_500,
      yields: [],
      primaryMatId: 14343,
      primaryMatName: "Small Brilliant Shard",
      hordeFloor: 12_000,
      hordeQty: 2,
      bhFloor: null,
      bhQty: 0,
      allianceFloor: null
    }
  ];

  const rareVendorSpawns: RareVendorSpawnRow[] = [
    {
      id: 16224,
      name: "Formula: Enchant Cloak - Superior Defense",
      profession: "Enchanting",
      quality: 1,
      baseCost: 20_000,
      stockNote: "Limited (1)",
      npcId: 12022,
      vendorName: "Lorelae Wintersong",
      zone: "Moonglade",
      hub: "Moonglade",
      x: 48.2,
      y: 40.1,
      icon: "inv_scroll_06",
      waypoint: "/way Moonglade 48.2 40.1 Lorelae Wintersong",
      vendorCost: 18_000,
      floor: 90_000,
      market: 95_000,
      netResale: 85_500,
      profit: 67_500,
      roi: 67_500 / 18_000,
      demand: 1.5,
      qty: 1,
      stockDays: 0.7,
      saleRate: 0.3,
      listed: true
    }
  ];

  const durotarSupplyReport: DurotarSupplyReport = {
    totalCratesListed: 4,
    totalWritsListed: 3,
    cheapestEmptyCrates: [
      {
        id: 263001,
        name: "Waylaid Supplies: Apprentice Curiosities",
        icon: "inv_crate_01",
        quality: 2,
        floor: 2_500,
        qty: 5,
        demand: 8,
        favorPerCrate: 10,
        bestFill: {
          itemId: 2589,
          itemName: "Linen Cloth",
          qty: 20,
          unitFloor: 150,
          totalFillCost: 3_000,
          totalCratePlusFill: 5_500,
          copperPerFavor: 550
        }
      }
    ],
    cheapestWrits: [],
    evaluatedWrits: [
      {
        writId: 264056,
        questId: 94256,
        writName: "Craftsman's Writ: Frost Protection Potion",
        tier: "Expert",
        rep: 125,
        pouchCopper: 7_509,
        reqItemId: 6050,
        reqItemName: "Frost Protection Potion",
        reqQty: 1,
        professions: ["Alchemy"],
        npc: "Lotwil Veriatus",
        zone: "Badlands",
        mapId: 1418,
        x: 25.9,
        y: 44.9,
        waypoint: "/way Badlands 25.9 44.9 Lotwil Veriatus",
        writFloor: 10_000,
        writQty: 3,
        writDemand: 2,
        icon: "inv_scroll_03",
        quality: 3,
        itemFloor: 8_000,
        itemQty: 5,
        itemIcon: "inv_potion_20",
        ahItemTotal: 8_000,
        craftUnitCost: null,
        craftItemTotal: null,
        bestItemSource: "buy",
        bestItemTotal: 8_000,
        grossBuyCost: 18_000,
        grossBestCost: 18_000,
        netBuyCost: 10_491,
        netBestCost: 10_491,
        copperPerRepBuyGross: 144,
        copperPerRepBuyNet: 84,
        copperPerRepBestNet: 84
      }
    ],
    writZoneBundles: [],
    forgeryLoopRoutes: [
      {
        crateId: 263001,
        crateName: "Waylaid Supplies: Apprentice Curiosities",
        favorPerCrate: 10,
        reqLevel: 10,
        cratesPerReceipt: 1.5,
        fillItemId: 2589,
        fillItemName: "Linen Cloth",
        fillQtyPerCrate: 20,
        fillQtyPerReceipt: 30,
        crateFloor: 2_500,
        fillUnitFloor: 150,
        costPer15Favor: 8_250,
        costPerReceipt: 10_750,
        costPer100RepBase: 21_500,
        costToHonoredLegacy: 1_182_500,
        costToHonoredBase: 1_290_000
      }
    ],
    tailoringPatterns: [],
    orgrimmarCloth: [],
    orgrimmarInitialClothTotal: 50_000,
    runeclothCostPer1000Rep: 95_000,
    forgedReceiptCrateCost110: 275_000,
    forgedReceiptCrateCost120: 300_000
  };

  const darkmoonReport: DarkmoonMarketReport = {
    turnIns: [],
    decks: [],
    rawMats: [],
    exclusives: [],
    topPlays: [
      {
        id: 19228,
        name: "Ace of Beasts",
        icon: "inv_misc_ticket_tarot_beasts_01",
        quality: 4,
        kind: "card",
        badge: "Buy Dip",
        signal: "buy-dip",
        buyPrice: 450_000,
        refPrice: 650_000,
        estProfit: 167_500,
        reason: "31% under 14d median",
        maxBuyCap: 500_000,
        suggestedQty: 1
      }
    ],
    cheapest1200: {
      id: 4049,
      name: "Dense Grinding Stone",
      tier: "20-ticket",
      tickets: 20,
      turnInQty: 8,
      maxRep: "Exalted",
      sourceType: "blacksmithing",
      npc: "Kerri Hicks",
      tip: "Cheap 20-ticket turn-in",
      icon: "inv_stone_grindingstone_05",
      quality: 1,
      floor: 1_500,
      median: 1_800,
      qty: 200,
      change24: 0,
      demand: 40,
      saleRate: 0.5,
      stockDays: 5,
      discountVsMedianPct: 17,
      costPerTurnIn: 12_000,
      costPerTicket: 600,
      costFor1200Tickets: 720_000,
      craftCost: null,
      craftProfit: null,
      med14d: 1_800,
      trend7dPct: 0,
      isWallTrap: false,
      signal: "buy-dip",
      signalNote: "Cheapest ticket rate"
    },
    bestCraftTurnIn: null,
    bestDeckSpread: {
      deckId: 19228,
      deckName: "Beasts Deck",
      trinketName: "Darkmoon Card: Blue Dragon",
      role: "Healer",
      icon: "inv_misc_ticket_tarot_beasts_01",
      deckFloor: 1_900_000,
      deckMedian: 1_850_000,
      deckMed14d: 1_800_000,
      deckQty: 2,
      deckDemand: 1.5,
      isSpikeTrap: false,
      spikeTrapReason: null,
      assembleCost: 1_400_000,
      missingCardCount: 0,
      assembleProfit: 405_000,
      assembleRoi: 0.289,
      cards: []
    },
    buyNowCount: 1
  };

  const ctx: CopilotContext = {
    lookupItems,
    opportunities,
    reverseOpportunities,
    hordeCraftingDeals,
    craftDeShuffles,
    crossHouseDeals,
    sniperDeals,
    disenchantSnipes,
    rareVendorSpawns,
    durotarSupplyReport,
    darkmoonReport,
    vendors: {
      4340: { price: 3_500, npc: 3364, npccount: 12 }
    },
    houseFloors: new Map([[4340, { horde: 15_000, alliance: 14_000, neutral: 20_000 }]]),
    historyMap: new Map([
      [
        4340,
        {
          id: 4340,
          points: [],
          daysCovered: 14,
          daysListed14d: 14,
          avgDailyDrop14d: 2,
          priceChanges14d: 6,
          avg7d: 15_200,
          med14d: 15_500,
          med30d: 15_000,
          low14d: 13_000,
          high14d: 17_000,
          low30d: 12_500,
          high30d: 17_500,
          trend7dPct: 4,
          supplyTrend7dPct: -3,
          avgQty7d: 18,
          avgQty14d: 20
        }
      ]
    ]),
    prefs: {
      honoredDiscount: true,
      useVendorReagents: true,
      arcaneSalvager: true,
      hideSpikes: true,
      hideAllianceVendors: true
    },
    snapshotMeta: {
      source: "api",
      ts: 1_700_000_000,
      trackedCount: 12450
    },
    actions: spies,
    ...overrides
  };

  return { ctx, spies };
}

describe("aiCopilot domain helpers", () => {
  it("formats copper cleanly into g/s/c strings", () => {
    expect(formatCopperPlain(0)).toBe("0c");
    expect(formatCopperPlain(10_500)).toBe("1g 05s");
    expect(formatCopperPlain(15_250)).toBe("1g 52s");
    expect(formatCopperPlain(255)).toBe("2s 55c");
    expect(formatCopperPlain(-15_000)).toBe("-1g 50s");
    expect(formatCopperPlain(null)).toBe("—");
  });

  it("search_items returns 3-house floors, vendor NPC/zone, and history", () => {
    const { ctx } = makeContext();
    const out = executeCopilotTool("search_items", { query: "Gray Dye" }, ctx);
    expect(out.result.count).toBe(1);
    const item = (out.result.items as Array<Record<string, unknown>>)[0];
    expect(item.id).toBe(4340);
    expect(item.hordeFloor).toBe("1g 50s");
    expect(item.allianceFloor).toBe("1g 40s");
    expect(item.blackwaterFloor).toBe("2g 00s");
    expect(item.med14d).toBe("1g 55s");
    expect(item.salesPerDay).toBe(12);
    expect(item.vendorBuyCost).toBe("31s 50c");
    expect(item.vendorNpc).toBe("Borya");
    expect(item.vendorZone).toBe("Orgrimmar");
  });

  it("query_flips handles fast, all_vendor, and reverse modes while honoring prefs", () => {
    const { ctx } = makeContext();

    const fast = executeCopilotTool("query_flips", { mode: "fast" }, ctx);
    expect(fast.result.count).toBe(1);
    const deal = (fast.result.deals as Array<Record<string, unknown>>)[0];
    expect(deal.name).toBe("Gray Dye");
    expect(deal.vendorNpc).toBe("Borya (Orgrimmar)");
    expect(deal.roiPct).toBe(352);
    expect(deal.salesPerDay).toBe(12);
    expect(deal.dailyPotential).toBe("13g 32s");

    const allWithAlly = executeCopilotTool(
      "query_flips",
      { mode: "all_vendor", query: "Spice" },
      { ...ctx, prefs: { ...ctx.prefs, hideAllianceVendors: false } }
    );
    expect(allWithAlly.result.count).toBe(1);

    const reverse = executeCopilotTool("query_flips", { mode: "reverse" }, ctx);
    expect(reverse.result.count).toBe(1);
    const revDeal = (reverse.result.deals as Array<Record<string, unknown>>)[0];
    expect(revDeal.name).toBe("Rugged Leather");
    expect(revDeal.totalProfit).toBe("4g 00s");
    expect(revDeal.roiPct).toBe(25);
  });

  it("query_crafting supports ah, cooldowns, and de modes with filters", () => {
    const { ctx } = makeContext();

    const ahTailoring = executeCopilotTool(
      "query_crafting",
      { mode: "ah", profession: "tailoring", maxMatCostGold: 3 },
      ctx
    );
    expect(ahTailoring.result.count).toBe(1);
    const bag = (ahTailoring.result.deals as Array<Record<string, unknown>>)[0];
    expect(bag.name).toBe("Runecloth Bag");
    expect(bag.roiPct).toBe(94);
    expect(bag.salesPerDay).toBe(14);

    const cooldowns = executeCopilotTool("query_crafting", { mode: "cooldowns" }, ctx);
    expect(cooldowns.result.count).toBe(1);
    expect((cooldowns.result.deals as Array<Record<string, unknown>>)[0].name).toBe("Mooncloth");

    const de = executeCopilotTool(
      "query_crafting",
      { mode: "de", profession: "tailoring", slot: "legs" },
      ctx
    );
    expect(de.result.salvagerActive).toBe(true);
    expect(de.result.count).toBe(1);
    const deRow = (de.result.deals as Array<Record<string, unknown>>)[0];
    expect(deRow.name).toBe("Shadoweave Pants");
    expect(deRow.primaryMat).toBe("Dream Dust");
    expect(deRow.roiPct).toBe(60);
  });

  it("query_cross_house excludes ghost traps and filters directions", () => {
    const { ctx } = makeContext();

    const all = executeCopilotTool("query_cross_house", { direction: "all" }, ctx);
    expect(all.result.count).toBe(1);
    expect((all.result.deals as Array<Record<string, unknown>>)[0].name).toBe("Black Lotus");

    const hordeToBw = executeCopilotTool("query_cross_house", { direction: "horde_to_bw" }, ctx);
    expect(hordeToBw.result.count).toBe(0);
  });

  it("query_sniper handles gear, de, and rare_vendors", () => {
    const { ctx } = makeContext();

    const gear = executeCopilotTool("query_sniper", { kind: "gear", minDiscountPct: 40 }, ctx);
    expect(gear.result.count).toBe(1);
    const boe = (gear.result.deals as Array<Record<string, unknown>>)[0];
    expect(boe.name).toBe("Edgemaster's Handguards");
    expect(boe.discountPct).toBe(50);
    expect(boe.roiPct).toBe(90);

    const deSnipe = executeCopilotTool("query_sniper", { kind: "de" }, ctx);
    expect(deSnipe.result.count).toBe(1);
    expect((deSnipe.result.deals as Array<Record<string, unknown>>)[0].name).toBe("Zealot Blade");

    const rare = executeCopilotTool("query_sniper", { kind: "rare_vendors", query: "Moonglade" }, ctx);
    expect(rare.result.count).toBe(1);
    const spawn = (rare.result.spawns as Array<Record<string, unknown>>)[0];
    expect(spawn.waypoint).toBe("/way Moonglade 48.2 40.1 Lorelae Wintersong");
    expect(spawn.roiPct).toBe(375);
  });

  it("query_rep_and_events summarizes Durotar Supply and Darkmoon Faire", () => {
    const { ctx } = makeContext();

    const both = executeCopilotTool("query_rep_and_events", { focus: "all" }, ctx);
    const durotar = both.result.durotar as Record<string, unknown>;
    const darkmoon = both.result.darkmoon as Record<string, unknown>;
    expect(durotar.totalCratesListed).toBe(4);
    expect((durotar.cheapestWrits as Array<Record<string, unknown>>)[0].name).toBe(
      "Craftsman's Writ: Frost Protection Potion"
    );
    expect((durotar.cheapestForgeryRoutes as Array<Record<string, unknown>>)[0].costPer50RepReceipt).toBe(
      "1g 07s"
    );
    expect(darkmoon.buyNowCount).toBe(1);
    expect((darkmoon.cheapest1200Tickets as Record<string, unknown>).name).toBe("Dense Grinding Stone");
  });

  it("navigate_app triggers UI actions and returns clickable action metadata", () => {
    const { ctx, spies } = makeContext();

    const craftNav = executeCopilotTool(
      "navigate_app",
      { view: "crafting", craftingMode: "de", craftingCategory: "armor", craftingSlot: "legs" },
      ctx
    );
    expect(spies.setCraftingFilters).toHaveBeenCalledWith({
      mode: "de",
      category: "armor",
      slot: "legs"
    });
    expect(spies.navigateView).toHaveBeenCalledWith("crafting");
    expect(craftNav.action?.label).toBe("Open Crafting · DE · armor · legs");

    const lookupNav = executeCopilotTool(
      "navigate_app",
      { view: "lookup", lookupQuery: "Black Lotus" },
      ctx
    );
    expect(spies.openLookup).toHaveBeenCalledWith("Black Lotus");
    expect(lookupNav.action?.label).toBe('Open Item Lookup · "Black Lotus"');

    const eventsNav = executeCopilotTool(
      "navigate_app",
      { view: "events", eventsTab: "durotar" },
      ctx
    );
    expect(spies.setEventsTab).toHaveBeenCalledWith("durotar");
    expect(spies.navigateView).toHaveBeenCalledWith("events");
    expect(eventsNav.action?.label).toBe("Open Rep & Events · Durotar Supply");

    const unknown = executeCopilotTool("does_not_exist", {}, ctx);
    expect(unknown.result.error).toBe("Unknown tool: does_not_exist");
  });
});

describe("runCopilotTurn & checkProxyStatus", () => {
  it("runs multi-round functionCall -> functionResponse loop in proxy mode", async () => {
    const { ctx, spies } = makeContext();
    const calls: Array<{ url: string; body: Record<string, unknown> }> = [];

    const fetchMock: typeof fetch = vi.fn(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
      calls.push({ url, body });

      if (calls.length === 1) {
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  role: "model",
                  parts: [
                    { functionCall: { name: "query_flips", args: { mode: "fast" } } },
                    { functionCall: { name: "navigate_app", args: { view: "trade" } } }
                  ]
                }
              }
            ]
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                role: "model",
                parts: [
                  { thought: true, text: "internal reasoning should be stripped" },
                  { text: "Top fast flip is **Gray Dye** at 1g 11s profit each." }
                ]
              }
            }
          ]
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }) as unknown as typeof fetch;

    const result = await runCopilotTurn({
      history: [],
      userText: "Best fast flips right now",
      ctx,
      model: "gemini-3.8-flash",
      useProxy: true,
      fetchImpl: fetchMock
    });

    expect(calls).toHaveLength(2);
    expect(calls[0].url).toBe("/api/gemini");
    expect(calls[0].body.model).toBe("gemini-3.8-flash");

    const round2Contents = calls[1].body.contents as Array<{ role: string; parts: Array<Record<string, unknown>> }>;
    expect(round2Contents).toHaveLength(3);
    expect(round2Contents[1].role).toBe("model");
    expect(round2Contents[2].role).toBe("user");
    expect(round2Contents[2].parts).toHaveLength(2);
    expect((round2Contents[2].parts[0].functionResponse as Record<string, unknown>).name).toBe("query_flips");

    expect(spies.navigateView).toHaveBeenCalledWith("trade");
    expect(result.toolsUsed).toEqual(["query_flips", "navigate_app"]);
    expect(result.actions).toHaveLength(1);
    expect(result.text).toBe("Top fast flip is **Gray Dye** at 1g 11s profit each.");
  });

  it("runs multi-round tool loop in BYOK mode directly against Gemini endpoint", async () => {
    const { ctx } = makeContext();
    const calls: Array<{ url: string; body: Record<string, unknown>; headers: Record<string, string>; hasSignal: boolean }> = [];

    const fetchMock: typeof fetch = vi.fn(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
      const headers = (init?.headers ?? {}) as Record<string, string>;
      calls.push({ url, body, headers, hasSignal: Boolean(init?.signal) });

      if (calls.length === 1) {
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  role: "model",
                  parts: [{ functionCall: { name: "query_cross_house", args: { direction: "bw_to_horde" } } }]
                }
              }
            ]
          }),
          { status: 200 }
        );
      }

      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                role: "model",
                parts: [{ text: "Black Lotus yields 5g 90s after AH cut." }]
              }
            }
          ]
        }),
        { status: 200 }
      );
    }) as unknown as typeof fetch;

    const result = await runCopilotTurn({
      history: [{ id: "1", role: "user", text: "hi" }],
      userText: "Top BW to Horde arb",
      ctx,
      model: "gemini-3-flash-preview",
      apiKey: "AIzaSecretKey",
      useProxy: false,
      fetchImpl: fetchMock
    });

    expect(calls[0].url).toBe(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash-preview:generateContent"
    );
    expect(calls[0].headers["x-goog-api-key"]).toBe("AIzaSecretKey");
    expect(calls[0].hasSignal).toBe(true);
    expect(calls[0].body).not.toHaveProperty("model");
    expect(result.toolsUsed).toEqual(["query_cross_house"]);
    expect(result.text).toBe("Black Lotus yields 5g 90s after AH cut.");
  });

  it("throws clear errors when key is missing or Gemini returns HTTP errors", async () => {
    const { ctx } = makeContext();
    const unusedFetch = vi.fn() as unknown as typeof fetch;

    await expect(
      runCopilotTurn({
        history: [],
        userText: "Best flips",
        ctx,
        model: "gemini-3.8-flash",
        useProxy: false,
        fetchImpl: unusedFetch
      })
    ).rejects.toThrow(/No Gemini API key configured/i);
    expect(unusedFetch).not.toHaveBeenCalled();

    const errorFetch: typeof fetch = vi.fn(async () =>
      new Response(JSON.stringify({ error: { message: "API key not valid." } }), { status: 400 })
    ) as unknown as typeof fetch;

    await expect(
      runCopilotTurn({
        history: [],
        userText: "Best flips",
        ctx,
        model: "gemini-3.8-flash",
        apiKey: "bad-key",
        useProxy: false,
        fetchImpl: errorFetch
      })
    ).rejects.toThrow("API key not valid.");

    const htmlErrorFetch: typeof fetch = vi.fn(async () =>
      new Response("<html>502 Bad Gateway</html>", { status: 502 })
    ) as unknown as typeof fetch;

    await expect(
      runCopilotTurn({
        history: [],
        userText: "Best flips",
        ctx,
        model: "gemini-3.8-flash",
        useProxy: true,
        fetchImpl: htmlErrorFetch
      })
    ).rejects.toThrow("Gemini request failed (HTTP 502)");
  });

  it("checkProxyStatus parses healthy responses and preserves distinct failure/unconfigured states", async () => {
    const okFetch: typeof fetch = vi.fn(async () =>
      new Response(
        JSON.stringify({ ok: true, configured: true, defaultModel: "gemini-3.5-flash-lite" }),
        { status: 200 }
      )
    ) as unknown as typeof fetch;
    await expect(checkProxyStatus(okFetch)).resolves.toEqual({
      available: true,
      configured: true,
      status: "ready",
      defaultModel: "gemini-3.5-flash-lite"
    });

    const unconfiguredFetch: typeof fetch = vi.fn(async () =>
      new Response(
        JSON.stringify({ ok: true, configured: false, defaultModel: "gemini-3.5-flash-lite" }),
        { status: 200 }
      )
    ) as unknown as typeof fetch;
    await expect(checkProxyStatus(unconfiguredFetch)).resolves.toEqual({
      available: true,
      configured: false,
      status: "unconfigured",
      defaultModel: "gemini-3.5-flash-lite"
    });

    const htmlFallbackFetch: typeof fetch = vi.fn(async () =>
      new Response("<!doctype html><html><body>SPA</body></html>", { status: 200 })
    ) as unknown as typeof fetch;
    await expect(checkProxyStatus(htmlFallbackFetch)).resolves.toMatchObject({
      available: false,
      configured: false,
      status: "unavailable"
    });

    const failFetch: typeof fetch = vi.fn(async () => {
      throw new Error("offline");
    }) as unknown as typeof fetch;
    await expect(checkProxyStatus(failFetch)).resolves.toEqual({
      available: false,
      configured: false,
      status: "error",
      error: "offline"
    });
  });

  it("runLocalCopilotTurn answers material prices, bare names, DE mats, crafting, flips, arb, sniper, rep & navigation with $0 API", () => {
    const { ctx: baseCtx } = makeContext();
    const extraItems: LookupItem[] = [
      ...baseCtx.lookupItems,
      {
        key: "11176::",
        id: 11176,
        bkey: "",
        sfx: "",
        name: "Dream Dust",
        category: "trade goods",
        icon: "inv_enchant_dustdream",
        quality: 1,
        prices: {
          horde: { floor: 20_000, market: 22_000, qty: 140, demand: 45, ts: 1_700_000_000, change24: 0 },
          neutral: { floor: 24_000, market: 25_000, qty: 20, demand: 6, ts: 1_700_000_000, change24: 0 }
        },
        local: null
      },
      {
        key: "14342::",
        id: 14342,
        bkey: "",
        sfx: "",
        name: "Mooncloth",
        category: "trade goods",
        icon: "inv_fabric_moonrag_01",
        quality: 1,
        prices: {
          horde: { floor: 180_000, market: 185_000, qty: 12, demand: 8, ts: 1_700_000_000, change24: 0 }
        },
        local: null
      }
    ];
    const { ctx, spies } = makeContext({ lookupItems: extraItems });

    // 1. Explicit multi-material price query
    const matRes = runLocalCopilotTurn("Price of Dream Dust & Mooncloth", ctx);
    expect(matRes.model).toBe("local-engine");
    expect(matRes.toolsUsed).toContain("search_items");
    expect(matRes.text).toContain("Dream Dust");
    expect(matRes.text).toContain("Mooncloth");
    expect(matRes.actions[0]?.view).toBe("lookup");

    // 2. Bare material/item name fallback
    const bareRes = runLocalCopilotTurn("Dream Dust", ctx);
    expect(bareRes.text).toContain("Dream Dust");
    expect(bareRes.text).toContain("Horde **2g 00s**");

    // 3. Numeric item ID price query
    const idRes = runLocalCopilotTurn("how much is 14342", ctx);
    expect(idRes.text).toContain("Mooncloth");
    expect(idRes.text).toContain("18g 00s");

    // 4. DE material prices board
    const deMatsRes = runLocalCopilotTurn("DE material prices", ctx);
    expect(deMatsRes.text).toContain("Disenchanting Material Prices");
    expect(deMatsRes.text).toContain("Dream Dust");
    expect(deMatsRes.actions.some(a => a.view === "crafting" && a.craftingMode === "de")).toBe(true);

    // 5. Crafting with profession + max cost ("Runecloth Bag" costs 2g 20s -> fits "under 3g")
    const craftRes = runLocalCopilotTurn("Best Tailoring bags under 3g", ctx);
    expect(craftRes.toolsUsed).toContain("query_crafting");
    expect(craftRes.text).toContain("Runecloth Bag");

    // 6. Craft -> DE
    const deRes = runLocalCopilotTurn("Top Craft -> DE with Salvager", ctx);
    expect(deRes.text).toContain("Shadoweave Pants");

    // 7. Cross-house BW -> Horde
    const arbRes = runLocalCopilotTurn("Top Blackwater -> Horde arb", ctx);
    expect(arbRes.text).toContain("Black Lotus");

    // 8. Flips + Reverse
    expect(runLocalCopilotTurn("Best fast flips right now", ctx).text).toContain("Gray Dye");
    expect(runLocalCopilotTurn("Reverse sellback items", ctx).text).toContain("Rugged Leather");

    // 9. Sniper & Rare vendors
    expect(runLocalCopilotTurn("Top BoE sniper deals", ctx).text).toContain("Edgemaster's Handguards");
    expect(runLocalCopilotTurn("Rare vendor spawns", ctx).text).toContain("Formula: Enchant Cloak");

    // 10. Rep & Events
    expect(runLocalCopilotTurn("Cheapest Waylaid crate", ctx).text).toContain("Waylaid Supplies");

    // 11. Direct UI navigation
    const navRes = runLocalCopilotTurn("Open crafting helm", ctx);
    expect(navRes.toolsUsed).toContain("navigate_app");
    expect(spies.setCraftingFilters).toHaveBeenCalledWith({
      mode: "ah",
      category: "armor",
      slot: "head"
    });
    expect(spies.navigateView).toHaveBeenCalledWith("crafting");

    // 12. Graceful unknown query fallback
    const unknownRes = runLocalCopilotTurn("zzzznotanitem", ctx);
    expect(unknownRes.text).toContain("No items matched");
  });

  it("prevents navigation regex misroutes on trade/horde/herbs/tabs/deals/deck and parses <= / >= thresholds", () => {
    const { ctx, spies } = makeContext();

    // "open trade" and "go to horde flips" must go to trade, NOT crafting
    runLocalCopilotTurn("open trade", ctx);
    expect(spies.navigateView).toHaveBeenLastCalledWith("trade");
    expect(spies.setCraftingFilters).not.toHaveBeenCalled();

    runLocalCopilotTurn("go to horde flips", ctx);
    expect(spies.navigateView).toHaveBeenLastCalledWith("trade");
    expect(spies.setCraftingFilters).not.toHaveBeenCalled();

    runLocalCopilotTurn("open herbs", ctx);
    expect(spies.navigateView).toHaveBeenLastCalledWith("trade");

    runLocalCopilotTurn("open tabs", ctx);
    expect(spies.navigateView).toHaveBeenLastCalledWith("trade");

    // "deals" and "deck" must not trigger DE mode inside crafting
    runLocalCopilotTurn("open crafting deals", ctx);
    expect(spies.navigateView).toHaveBeenLastCalledWith("crafting");
    expect(spies.setCraftingFilters).toHaveBeenLastCalledWith({
      mode: "ah",
      category: undefined,
      slot: undefined
    });

    // Symbolic <= 5g, >= 20s, <= 7d thresholds
    const craftRes = runLocalCopilotTurn("Best tailoring bags <= 5g", ctx);
    expect(craftRes.text).toContain("Runecloth Bag");
    const tightCraftRes = runLocalCopilotTurn("Best tailoring bags <= 1g", ctx);
    expect(tightCraftRes.text).toContain("No profitable **AH** recipes matched");

    const flipRes = runLocalCopilotTurn("Best flips >= 20s <= 7d", ctx);
    expect(flipRes.text).toContain("Gray Dye");
    const highMinFlip = runLocalCopilotTurn("Best flips >= 50g <= 7d", ctx);
    expect(highMinFlip.text).toContain("No matching **fast** flips found");
  });

  it("includes Blackwater -> Horde DE snipes (5% Horde cut) in query_sniper and local Copilot", () => {
    const { ctx } = makeContext();
    const bwDeal: DisenchantDeal = {
      ...ctx.disenchantSnipes[0],
      id: 8176,
      name: "Nightscape Headband",
      buyHouse: "neutral",
      cost: 15_000,
      expectedDeNet: 29_000,
      profit: 14_000,
      roi: 14_000 / 15_000,
      primaryMatName: "Vision Dust"
    };
    ctx.bwDisenchantSnipes = [bwDeal];

    const bwOnly = executeCopilotTool("query_sniper", { kind: "de", house: "blackwater" }, ctx).result;
    const bwRows = bwOnly.deals as Array<Record<string, unknown>>;
    expect(bwRows).toHaveLength(1);
    expect(bwRows[0].name).toBe("Nightscape Headband");
    expect(bwRows[0].buyHouse).toBe("blackwater");
    expect(bwRows[0].route).toBe("Blackwater -> Horde (5% cut)");

    const hordeOnly = executeCopilotTool("query_sniper", { kind: "de", house: "horde" }, ctx).result;
    const hordeRows = hordeOnly.deals as Array<Record<string, unknown>>;
    expect(hordeRows.every(r => r.buyHouse === "horde")).toBe(true);
    expect(hordeRows.some(r => r.name === "Nightscape Headband")).toBe(false);

    const allRes = executeCopilotTool("query_sniper", { kind: "de", house: "all" }, ctx).result;
    const allRows = allRes.deals as Array<Record<string, unknown>>;
    expect(allRows.some(r => r.buyHouse === "blackwater")).toBe(true);
    expect(allRows.some(r => r.buyHouse === "horde")).toBe(true);

    const localRes = runLocalCopilotTurn("best blackwater de snipes", ctx);
    expect(localRes.text).toContain("Nightscape Headband");
    expect(localRes.text).toContain("BW → Horde 5%");
  });

  it("uses mining in GEMINI_TOOL_DECLARATIONS and validates craftingCategory/craftingSlot in navigate_app", () => {
    const { ctx, spies } = makeContext();
    const craftingTool = GEMINI_TOOL_DECLARATIONS.find(t => t.name === "query_crafting");
    const props = craftingTool?.parameters.properties as
      | Record<string, { description?: string }>
      | undefined;
    const profDesc = String(props?.profession?.description ?? "");
    expect(profDesc).toContain("mining");
    expect(profDesc).not.toContain("smelting");

    executeCopilotTool(
      "navigate_app",
      { view: "crafting", craftingCategory: "invalid-cat", craftingSlot: "invalid-slot" },
      ctx
    );
    expect(spies.setCraftingFilters).not.toHaveBeenCalled();
  });

  it("surfaces explicit errors for non-JSON 200 responses and Gemini safety blocks instead of returning 'Done.'", async () => {
    const { ctx } = makeContext();

    const spaFallbackFetch: typeof fetch = vi.fn(async () =>
      new Response("<!doctype html><html><body>Index</body></html>", { status: 200 })
    ) as unknown as typeof fetch;

    await expect(
      runCopilotTurn({
        history: [],
        userText: "Best flips",
        ctx,
        model: "gemini-3.8-flash",
        useProxy: true,
        fetchImpl: spaFallbackFetch
      })
    ).rejects.toThrow(/non-JSON/i);

    const safetyFinishFetch: typeof fetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          candidates: [{ finishReason: "SAFETY", content: { role: "model", parts: [] } }]
        }),
        { status: 200 }
      )
    ) as unknown as typeof fetch;

    await expect(
      runCopilotTurn({
        history: [],
        userText: "Best flips",
        ctx,
        model: "gemini-3.8-flash",
        useProxy: true,
        fetchImpl: safetyFinishFetch
      })
    ).rejects.toThrow(/SAFETY/);

    const promptBlockFetch: typeof fetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          promptFeedback: { blockReason: "PROHIBITED_CONTENT" },
          candidates: []
        }),
        { status: 200 }
      )
    ) as unknown as typeof fetch;

    await expect(
      runCopilotTurn({
        history: [],
        userText: "Best flips",
        ctx,
        model: "gemini-3.8-flash",
        useProxy: true,
        fetchImpl: promptBlockFetch
      })
    ).rejects.toThrow(/PROHIBITED_CONTENT/);
  });

  it("fetchAhPriceEuPvpHordeResult distinguishes ok, timeout, http_error, network_error, aborted, and invalid_csv", async () => {
    const okFetch = (async () =>
      new Response(
        "item_id,name,latest_floor_copper,last_seen_at\n25,Worn Shortsword,5500,2026-12-14T20:10:00Z\n",
        { status: 200 }
      )) as typeof fetch;
    const okRes = await fetchAhPriceEuPvpHordeResult({ fetchImpl: okFetch });
    expect(okRes.status).toBe("ok");
    if (okRes.status === "ok") expect(okRes.rows).toHaveLength(1);

    const httpFetch = (async () => new Response("down", { status: 503 })) as typeof fetch;
    await expect(fetchAhPriceEuPvpHordeResult({ fetchImpl: httpFetch })).resolves.toMatchObject({
      status: "http_error",
      httpStatus: 503
    });

    const netFetch = (async () => {
      throw new TypeError("Failed to fetch");
    }) as typeof fetch;
    await expect(fetchAhPriceEuPvpHordeResult({ fetchImpl: netFetch })).resolves.toMatchObject({
      status: "network_error"
    });

    const badCsvFetch = (async () =>
      new Response("<html>Cloudflare challenge</html>", { status: 200 })) as typeof fetch;
    await expect(fetchAhPriceEuPvpHordeResult({ fetchImpl: badCsvFetch })).resolves.toMatchObject({
      status: "invalid_csv"
    });

    const slowFetch = ((_input: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          reject(new DOMException("Timed out", "AbortError"));
        });
      })) as typeof fetch;
    await expect(
      fetchAhPriceEuPvpHordeResult({ fetchImpl: slowFetch, timeoutMs: 15 })
    ).resolves.toMatchObject({ status: "timeout" });

    const externalAbort = new AbortController();
    externalAbort.abort();
    await expect(
      fetchAhPriceEuPvpHordeResult({ fetchImpl: okFetch, signal: externalAbort.signal })
    ).resolves.toMatchObject({ status: "aborted" });
  });

  it("api/gemini.mjs enforces origin, validates tools, forwards x-goog-api-key, reads string body, and sanitizes 502 errors", async () => {
    const makeRes = () => {
      const headers: Record<string, string> = {};
      let body = "";
      return {
        statusCode: 200,
        headers,
        setHeader(k: string, v: string) {
          headers[k.toLowerCase()] = v;
        },
        end(chunk = "") {
          body = chunk;
        },
        json() {
          return JSON.parse(body || "{}");
        }
      };
    };

    const nodeProcess = (globalThis as unknown as {
      process: { env: Record<string, string | undefined> };
    }).process;
    const prevKey = nodeProcess.env.GEMINI_API_KEY;
    const prevFetch = globalThis.fetch;
    nodeProcess.env.GEMINI_API_KEY = "AIzaTestProxySecret123456";

    try {
      // 0. OPTIONS CORS preflight: allowed Vercel origin -> 204 + headers; GitHub Pages & evil origin -> 403
      const okPreflight = makeRes();
      await geminiHandler(
        {
          method: "OPTIONS",
          headers: { origin: "https://vendor-ledger-v2-exp.vercel.app", host: "vendor-ledger-v2.vercel.app" }
        },
        okPreflight
      );
      expect(okPreflight.statusCode).toBe(204);
      expect(okPreflight.headers["access-control-allow-origin"]).toBe("https://vendor-ledger-v2-exp.vercel.app");
      expect(okPreflight.headers["access-control-allow-methods"]).toContain("POST");

      const ghPagesPreflight = makeRes();
      await geminiHandler(
        {
          method: "OPTIONS",
          headers: { origin: "https://velhadas-ops.github.io", host: "vendor-ledger-v2.vercel.app" }
        },
        ghPagesPreflight
      );
      expect(ghPagesPreflight.statusCode).toBe(403);

      const badPreflight = makeRes();
      await geminiHandler(
        {
          method: "OPTIONS",
          headers: { origin: "https://evil.example.com", host: "vendor-ledger-v2.vercel.app" }
        },
        badPreflight
      );
      expect(badPreflight.statusCode).toBe(403);

      // 0b. GET returns configured status and active defaultModel ("gemini-3.5-flash-lite")
      const getRes = makeRes();
      await geminiHandler({ method: "GET", headers: { host: "vendor-ledger-v2.vercel.app" } }, getRes);
      expect(getRes.statusCode).toBe(200);
      expect(getRes.json()).toEqual({ ok: true, configured: true, defaultModel: "gemini-3.5-flash-lite" });

      // 1. Disallowed origin -> 403
      const badOriginRes = makeRes();
      await geminiHandler(
        {
          method: "POST",
          headers: { origin: "https://evil.example.com", host: "vendor-ledger-v2.vercel.app" },
          body: { contents: [{ role: "user", parts: [{ text: "hi" }] }] }
        },
        badOriginRes
      );
      expect(badOriginRes.statusCode).toBe(403);

      // 2. Disallowed tool (googleSearch) -> 400
      const badToolsRes = makeRes();
      await geminiHandler(
        {
          method: "POST",
          headers: { origin: "https://vendor-ledger-v2.vercel.app", host: "vendor-ledger-v2.vercel.app" },
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ text: "hi" }] }],
            tools: [{ googleSearch: {} }]
          })
        },
        badToolsRes
      );
      expect(badToolsRes.statusCode).toBe(400);

      // 3. Valid string body + x-goog-api-key header + clean URL + sanitized 502 error (redacts AIza... & AQ....)
      let seenUrl = "";
      let seenHeaderKey = "";
      globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        seenUrl = String(input);
        seenHeaderKey = ((init?.headers ?? {}) as Record<string, string>)["x-goog-api-key"] ?? "";
        throw new Error(
          "connect failed to https://generativelanguage.googleapis.com/v1beta?key=AIzaTestProxySecret123456 with AQ.DummySecretToken987654321"
        );
      }) as unknown as typeof fetch;

      const errRes = makeRes();
      await geminiHandler(
        {
          method: "POST",
          headers: { host: "localhost:3000" },
          socket: { remoteAddress: "10.0.0.55" },
          body: JSON.stringify({
            model: "gemini-2.5-flash", // deprecated model must fall back to gemini-3.5-flash-lite
            contents: [{ role: "user", parts: [{ text: "hi" }] }],
            tools: [{ functionDeclarations: [{ name: "search_items" }] }]
          })
        },
        errRes
      );
      expect(seenUrl).toBe(
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent"
      );
      expect(seenHeaderKey).toBe("AIzaTestProxySecret123456");
      expect(errRes.statusCode).toBe(502);
      const errBody = errRes.json() as { error: string };
      expect(errBody.error).not.toContain("AIzaTestProxySecret123456");
      expect(errBody.error).not.toContain("AQ.DummySecretToken987654321");
      expect(errBody.error).not.toContain("generativelanguage.googleapis.com");
    } finally {
      globalThis.fetch = prevFetch;
      if (prevKey === undefined) delete nodeProcess.env.GEMINI_API_KEY;
      else nodeProcess.env.GEMINI_API_KEY = prevKey;
    }
  });
});
