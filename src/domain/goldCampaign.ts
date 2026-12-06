import type {
  CraftingDeal,
  CraftingProfession,
  CrossHouseDeal,
  OpportunityItem,
  ReverseOpportunityItem,
  VendorCatalog
} from "./types.ts";
import { vendorWaypoint } from "./vendorWaypoints.ts";
import { CROSS_HOUSES } from "./crossHouse.ts";
import { CRAFTING_PROFESSIONS } from "./crafting.ts";

export type CampaignStrategy = "vendor" | "crafting" | "crossHouse" | "reverse";

export interface CampaignPlay {
  key: string;
  strategy: CampaignStrategy;
  itemId: number;
  name: string;
  icon: string;
  quality: number;
  category: string;
  actionLabel: string;
  subLabel: string;
  unitsPerDay: number;
  unitCost: number;
  unitProfit: number;
  dailySpend: number;
  dailyProfit: number;
  roi: number;
  demand: number | null;
  stockDays: number | null;
  cooldownHours: number | null;
  waypointCommand: string | null;
  vendorLabel: string | null;
  vendorNpc: number | null;
  shoppingTerms: string[];
}

export interface CampaignConfig {
  targetGold: number | string;
  currentGold: number | string;
  workingCapitalGold: number | string;
  strategies: Record<CampaignStrategy, boolean>;
  professions: CraftingProfession[]; // Empty = all professions
  maxPlays?: number;
  hideSpikes?: boolean;
  hideAllianceVendors?: boolean;
  ignoredIds?: ReadonlySet<number>;
}

export interface StrategyBreakdown {
  strategy: CampaignStrategy;
  count: number;
  dailySpend: number;
  dailyProfit: number;
  sharePct: number;
}

export interface GoldCampaignPlan {
  targetCopper: number;
  currentCopper: number;
  remainingCopper: number;
  progressPct: number;
  capitalBudgetCopper: number;
  plays: CampaignPlay[];
  totalDailySpend: number;
  totalDailyProfit: number;
  estimatedDays: number | null;
  breakdown: StrategyBreakdown[];
  poolCounts: Record<CampaignStrategy, number>;
}

export interface BuildCampaignSources {
  opportunities: OpportunityItem[];
  craftingDeals: CraftingDeal[];
  crossHouseDeals: CrossHouseDeal[];
  reverseOpportunities: ReverseOpportunityItem[];
  vendors: VendorCatalog | null;
}

function toCopper(gold: number | string): number {
  const num = Number(gold);
  return Number.isFinite(num) && num > 0 ? Math.round(num * 10000) : 0;
}

export function buildGoldCampaign(
  sources: BuildCampaignSources,
  config: CampaignConfig
): GoldCampaignPlan {
  const targetCopper = toCopper(config.targetGold);
  const currentCopper = toCopper(config.currentGold);
  const remainingCopper = Math.max(0, targetCopper - currentCopper);
  const progressPct =
    targetCopper > 0 ? Math.min(100, (currentCopper / targetCopper) * 100) : 0;
  const capitalBudgetCopper =
    config.workingCapitalGold === "" || config.workingCapitalGold == null
      ? Infinity
      : toCopper(config.workingCapitalGold);

  const maxPlays = Math.max(4, Math.min(20, config.maxPlays ?? 12));
  const ignored = config.ignoredIds;
  const hideSpikes = config.hideSpikes ?? true;
  const hideAlliance = config.hideAllianceVendors ?? true;
  const profFilter = new Set(config.professions || []);

  const pools: Record<CampaignStrategy, CampaignPlay[]> = {
    vendor: [],
    crafting: [],
    crossHouse: [],
    reverse: []
  };

  // 1. Horde Vendor Flips (fast, realistic cap <= 3/day)
  for (const item of sources.opportunities) {
    if (ignored?.has(item.id)) continue;
    if (hideSpikes && item.anomaly.level === "spike") continue;
    if (hideAlliance && item.allianceOnlyVendor) continue;
    if (
      item.profit === null ||
      item.profit < 500 ||
      item.demand < 5 ||
      item.stockDays === null ||
      item.stockDays > 7 ||
      item.cost <= 0
    ) {
      continue;
    }
    const unitsPerDay = Math.min(3, Math.max(1, Math.floor(item.demand / 5)));
    const wp = vendorWaypoint(item, sources.vendors);
    pools.vendor.push({
      key: `vendor-${item.id}`,
      strategy: "vendor",
      itemId: item.id,
      name: item.name,
      icon: item.icon,
      quality: item.quality,
      category: item.category,
      actionLabel: `Buy ×${unitsPerDay} from vendor → List Horde AH`,
      subLabel: wp?.name ? `${wp.name}${wp.zone ? ` · ${wp.zone}` : ""}` : "Vendor route",
      unitsPerDay,
      unitCost: item.cost,
      unitProfit: item.profit,
      dailySpend: item.cost * unitsPerDay,
      dailyProfit: item.profit * unitsPerDay,
      roi: item.roi ?? item.profit / item.cost,
      demand: item.demand,
      stockDays: item.stockDays,
      cooldownHours: null,
      waypointCommand: wp?.command ?? null,
      vendorLabel: wp?.name ? `${wp.name}${wp.zone ? ` · ${wp.zone}` : ""}` : null,
      vendorNpc: wp?.npc ?? null,
      shoppingTerms: [item.name]
    });
  }

  // 2. Crafting & Cooldowns (fast AH crafts + cooldowns + instant vendor shuffles)
  for (const deal of sources.craftingDeals) {
    if (ignored?.has(deal.id)) continue;
    if (profFilter.size > 0 && !profFilter.has(deal.profession)) continue;
    if (hideSpikes && deal.anomaly.level === "spike") continue;
    if (deal.profit === null || deal.profit <= 0 || deal.cost === null || deal.cost <= 0) continue;

    const isInstantVendor = deal.vendorBeatsAh && deal.profit >= 50;
    const isCooldownGold = deal.cooldownHours !== null && deal.profit >= 5000 && (deal.demand ?? 0) >= 3;
    const isFastCraft =
      !deal.vendorBeatsAh &&
      deal.profit >= 1000 &&
      (deal.demand ?? 0) >= 8 &&
      deal.stockDays !== null &&
      deal.stockDays <= 3;

    if (!isInstantVendor && !isCooldownGold && !isFastCraft) continue;

    const unitsPerDay = deal.cooldownDays
      ? Number((1 / deal.cooldownDays).toFixed(2))
      : isInstantVendor
        ? 5
        : Math.min(3, Math.max(1, Math.floor((deal.demand ?? 8) / 6)));

    const dailyProfit = Math.floor(deal.profit * unitsPerDay);
    const dailySpend = Math.ceil(deal.cost * (deal.cooldownDays ? 1 : unitsPerDay));
    if (dailyProfit <= 0) continue;

    pools.crafting.push({
      key: `craft-${deal.profession}-${deal.spell ?? deal.recipeId ?? deal.id}`,
      strategy: "crafting",
      itemId: deal.id,
      name: deal.name,
      icon: deal.icon,
      quality: deal.quality ?? 1,
      category: deal.profession,
      actionLabel: deal.cooldownHours
        ? `Craft on ${deal.cooldownHours % 24 === 0 ? `${deal.cooldownHours / 24}d` : `${deal.cooldownHours}h`} CD → Sell Horde AH`
        : isInstantVendor
          ? `Craft ×${unitsPerDay} → Sell to vendor (0% cut)`
          : `Craft ×${unitsPerDay} → Sell Horde AH`,
      subLabel: `${CRAFTING_PROFESSIONS[deal.profession]}${deal.skill ? ` (${deal.skill})` : ""}${deal.usesVendorReagent ? " · uses vendor mat" : ""}`,
      unitsPerDay,
      unitCost: deal.cost,
      unitProfit: deal.profit,
      dailySpend,
      dailyProfit,
      roi: deal.roi ?? deal.profit / deal.cost,
      demand: deal.demand,
      stockDays: deal.vendorBeatsAh ? 0 : deal.stockDays,
      cooldownHours: deal.cooldownHours,
      waypointCommand: null,
      vendorLabel: null,
      vendorNpc: null,
      shoppingTerms: deal.materials.filter(m => m.priceSource !== "vendor").map(m => m.name)
    });
  }

  // 3. Cross-House Arbitrage (verified real-liquidity Horde ↔ Blackwater routes only — never ghost traps)
  for (const deal of sources.crossHouseDeals) {
    if (ignored?.has(deal.id)) continue;
    if (deal.buyHouse !== "horde" && deal.sellHouse !== "horde") continue;
    if (deal.sellability !== "verified") continue;
    const minDemand = deal.sellHouse === "neutral" ? 8 : 5;
    if (
      deal.profit < 3000 || // >= 30s profit per unit on verified liquid routes
      deal.roi < 0.08 ||
      deal.demand < minDemand ||
      deal.stockDays === null ||
      deal.stockDays > 5
    ) {
      continue;
    }
    // Selling on Blackwater has much lower volume than Horde AH, so keep neutral volume conservative (1/day)
    const unitsPerDay =
      deal.sellHouse === "neutral"
        ? 1
        : Math.min(2, Math.max(1, Math.floor(deal.demand / 15)));
    pools.crossHouse.push({
      key: `cross-${deal.id}-${deal.buyHouse}-${deal.sellHouse}`,
      strategy: "crossHouse",
      itemId: deal.id,
      name: deal.name,
      icon: deal.icon,
      quality: deal.quality,
      category: deal.category,
      actionLabel: `Buy ×${unitsPerDay} ${CROSS_HOUSES[deal.buyHouse]} → Sell ${CROSS_HOUSES[deal.sellHouse]}`,
      subLabel: `${deal.cutPercent}% cut · ${deal.sellabilityReason}`,
      unitsPerDay,
      unitCost: deal.buy,
      unitProfit: deal.profit,
      dailySpend: deal.buy * unitsPerDay,
      dailyProfit: deal.profit * unitsPerDay,
      roi: deal.roi,
      demand: deal.demand,
      stockDays: deal.stockDays,
      cooldownHours: null,
      waypointCommand: null,
      vendorLabel: null,
      vendorNpc: null,
      shoppingTerms: [deal.name]
    });
  }

  // 4. Instant AH → Vendor Snipes
  for (const item of sources.reverseOpportunities) {
    if (ignored?.has(item.id)) continue;
    if (item.profit < 200) continue; // >= 2s instant profit
    pools.reverse.push({
      key: `reverse-${item.id}`,
      strategy: "reverse",
      itemId: item.id,
      name: item.name,
      icon: item.icon,
      quality: item.quality,
      category: item.category,
      actionLabel: "Snipe Horde AH → Sell to vendor (0% cut)",
      subLabel: `${item.itemClass} · ${item.qty} listed`,
      unitsPerDay: 1,
      unitCost: item.ah,
      unitProfit: item.profit,
      dailySpend: item.ah,
      dailyProfit: item.profit,
      roi: item.roi,
      demand: null,
      stockDays: 0,
      cooldownHours: null,
      waypointCommand: null,
      vendorLabel: null,
      vendorNpc: null,
      shoppingTerms: [item.name]
    });
  }

  // Sort each pool by realistic daily profit (preferring faster stock & cleaner ROI on ties)
  const rankPlay = (a: CampaignPlay, b: CampaignPlay) =>
    b.dailyProfit - a.dailyProfit ||
    b.roi - a.roi ||
    (a.stockDays ?? 99) - (b.stockDays ?? 99) ||
    a.name.localeCompare(b.name);

  for (const key of Object.keys(pools) as CampaignStrategy[]) {
    pools[key].sort(rankPlay);
  }

  const poolCounts: Record<CampaignStrategy, number> = {
    vendor: pools.vendor.length,
    crafting: pools.crafting.length,
    crossHouse: pools.crossHouse.length,
    reverse: pools.reverse.length
  };

  // Diversified selection across enabled strategies within working capital
  const enabled = (["crafting", "crossHouse", "vendor", "reverse"] as CampaignStrategy[]).filter(
    s => config.strategies[s] && pools[s].length > 0
  );

  const selected: CampaignPlay[] = [];
  const usedItems = new Set<number>();
  const cursors: Record<CampaignStrategy, number> = {
    vendor: 0,
    crafting: 0,
    crossHouse: 0,
    reverse: 0
  };
  let spentSoFar = 0;

  // Round-robin pass guarantees diversification first, then fills remaining slots with highest daily profit
  const tryPickFrom = (strategy: CampaignStrategy): boolean => {
    const list = pools[strategy];
    while (cursors[strategy] < list.length) {
      const candidate = list[cursors[strategy]++];
      if (usedItems.has(candidate.itemId)) continue;
      if (spentSoFar + candidate.dailySpend > capitalBudgetCopper) continue;
      selected.push(candidate);
      usedItems.add(candidate.itemId);
      spentSoFar += candidate.dailySpend;
      return true;
    }
    return false;
  };

  // Pass 1: up to 3 top picks from each enabled strategy (balanced portfolio)
  for (let round = 0; round < 3 && selected.length < maxPlays; round++) {
    let pickedAny = false;
    for (const s of enabled) {
      if (selected.length >= maxPlays) break;
      if (tryPickFrom(s)) pickedAny = true;
    }
    if (!pickedAny) break;
  }

  // Pass 2: fill any remaining slots with best dailyProfit across all enabled strategies
  if (selected.length < maxPlays) {
    const leftovers = enabled
      .flatMap(s => pools[s].slice(cursors[s]))
      .sort(rankPlay);
    for (const candidate of leftovers) {
      if (selected.length >= maxPlays) break;
      if (usedItems.has(candidate.itemId)) continue;
      if (spentSoFar + candidate.dailySpend > capitalBudgetCopper) continue;
      selected.push(candidate);
      usedItems.add(candidate.itemId);
      spentSoFar += candidate.dailySpend;
    }
  }

  selected.sort(rankPlay);

  const totalDailySpend = selected.reduce((sum, p) => sum + p.dailySpend, 0);
  const totalDailyProfit = selected.reduce((sum, p) => sum + p.dailyProfit, 0);
  const estimatedDays =
    remainingCopper === 0
      ? 0
      : totalDailyProfit > 0
        ? Math.ceil(remainingCopper / totalDailyProfit)
        : null;

  const breakdown: StrategyBreakdown[] = (["crafting", "crossHouse", "vendor", "reverse"] as CampaignStrategy[])
    .map(strategy => {
      const subset = selected.filter(p => p.strategy === strategy);
      const dailyProfit = subset.reduce((s, p) => s + p.dailyProfit, 0);
      const dailySpend = subset.reduce((s, p) => s + p.dailySpend, 0);
      return {
        strategy,
        count: subset.length,
        dailySpend,
        dailyProfit,
        sharePct: totalDailyProfit > 0 ? (dailyProfit / totalDailyProfit) * 100 : 0
      };
    })
    .filter(b => b.count > 0);

  return {
    targetCopper,
    currentCopper,
    remainingCopper,
    progressPct,
    capitalBudgetCopper,
    plays: selected,
    totalDailySpend,
    totalDailyProfit,
    estimatedDays,
    breakdown,
    poolCounts
  };
}
