import type {
  CraftingDeal,
  CraftingProfession,
  CrossHouseDeal,
  OpportunityItem,
  ReverseOpportunityItem,
  VendorCatalog
} from "./types.ts";
import { copper, speedBand } from "./money.ts";
import { vendorWaypoint } from "./vendorWaypoints.ts";
import { CROSS_HOUSES } from "./crossHouse.ts";
import { CRAFTING_PROFESSIONS, isCraftingDealLiquid, sharedCooldownGroupFor } from "./crafting.ts";
import type { SniperDeal } from "./sniper.ts";

export type CampaignStrategy = "vendor" | "crafting" | "crossHouse" | "reverse" | "sniper";
export const CAMPAIGN_STRATEGY_ORDER: readonly CampaignStrategy[] = [
  "crafting",
  "sniper",
  "crossHouse",
  "vendor",
  "reverse"
];
export type PlayBuySource = "ah-horde" | "ah-neutral" | "vendor";

export type BankrollTier = "starter" | "growth" | "accelerator";

export interface SkillUnlockHint {
  profession: CraftingProfession;
  requiredSkill: number;
  currentSkill: number;
  skillGap: number;
  name: string;
  itemId: number;
  dailyProfit: number;
  unitProfit: number;
  cooldownHours: number | null;
}

export interface TailoredRouteStep {
  title: string;
  detail: string;
  badge: string;
}

export interface TailoredRouteBrief {
  characterLevel: number;
  maxSkillCap: number;
  bankrollTier: BankrollTier;
  bankrollLabel: string;
  headline: string;
  steps: TailoredRouteStep[];
  nextUnlocks: SkillUnlockHint[];
  exceedsCurrentGold: boolean;
  filteredByZoneCount: number;
  filteredBySkillCount: number;
}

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
  buySource: PlayBuySource;
  sellSource: PlayBuySource;
  unitsPerDay: number;
  unitCost: number;
  unitSell: number;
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
  characterLevel?: number | string;
  fitToCurrentGold?: boolean;
  strategies: Partial<Record<CampaignStrategy, boolean>>;
  professions: CraftingProfession[]; // Empty = all professions (unless professionSkills is set)
  professionSkills?: Partial<Record<CraftingProfession, number>>;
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
  routeBrief: TailoredRouteBrief;
}

export interface BuildCampaignSources {
  opportunities: OpportunityItem[];
  craftingDeals: CraftingDeal[];
  crossHouseDeals: CrossHouseDeal[];
  reverseOpportunities: ReverseOpportunityItem[];
  sniperDeals?: SniperDeal[];
  vendors: VendorCatalog | null;
}

const ZONE_MIN_LEVEL: Readonly<Record<string, number>> = Object.freeze({
  orgrimmar: 1,
  undercity: 1,
  "thunder bluff": 1,
  durotar: 1,
  mulgore: 1,
  "tirisfal glades": 1,
  "the barrens": 10,
  "silverpine forest": 10,
  "stonetalon mountains": 18,
  "hillsbrad foothills": 20,
  ashenvale: 20,
  "thousand needles": 25,
  "alterac mountains": 30,
  "arathi highlands": 30,
  desolace: 30,
  "stranglethorn vale": 30,
  "dustwallow marsh": 35,
  "swamp of sorrows": 35,
  badlands: 36,
  feralas: 40,
  tanaris: 40,
  "the hinterlands": 40,
  "searing gorge": 43,
  azshara: 45,
  "blasted lands": 45,
  felwood: 48,
  "un'goro crater": 48,
  "burning steppes": 50,
  "western plaguelands": 50,
  "eastern plaguelands": 53,
  winterspring: 53,
  silithus: 55,
  moonglade: 45
});

export function maxProfessionSkillForLevel(level: number): number {
  if (level >= 35) return 300;
  if (level >= 20) return 225;
  if (level >= 10) return 150;
  return 75;
}

export function zoneMinLevel(zone: string | null | undefined): number {
  if (!zone) return 1;
  const normalized = zone.trim().toLowerCase();
  return ZONE_MIN_LEVEL[normalized] ?? 1;
}

function parseCharacterLevel(level: number | string | undefined): number {
  const num = Number(level);
  if (!Number.isFinite(num) || num <= 0) return 60;
  return Math.min(60, Math.max(1, Math.round(num)));
}

function toCopper(gold: number | string): number {
  const num = Number(gold);
  return Number.isFinite(num) && num > 0 ? Math.round(num * 10000) : 0;
}

/** Gold Goal only keeps Fast (<=1d) and Steady (<=3d) movers — never Slow, Rare, or Unknown stock. */
function isFastOrSteady(stockDays: number | null): boolean {
  const band = speedBand(stockDays);
  return band === "fast" || band === "steady";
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
  const rawBudgetCopper =
    config.workingCapitalGold === "" || config.workingCapitalGold == null
      ? Infinity
      : toCopper(config.workingCapitalGold);
  const capitalBudgetCopper =
    config.fitToCurrentGold && currentCopper > 0
      ? Math.min(rawBudgetCopper, currentCopper)
      : rawBudgetCopper;

  const characterLevel = parseCharacterLevel(config.characterLevel);
  const maxSkillCap = maxProfessionSkillForLevel(characterLevel);
  const maxPlays = Math.max(4, Math.min(20, config.maxPlays ?? 15));
  const ignored = config.ignoredIds;
  const hideSpikes = config.hideSpikes ?? true;
  const hideAlliance = config.hideAllianceVendors ?? true;

  // Resolve active character professions + skills:
  // If professionSkills has entries, those exact professions + skill levels govern crafting!
  // Otherwise fall back to legacy config.professions list (at maxSkillCap for their character level).
  const skillEntries = Object.entries(config.professionSkills || {}).filter(
    ([, skill]) => typeof skill === "number" && skill > 0
  ) as [CraftingProfession, number][];
  const hasExplicitSkills = skillEntries.length > 0;
  const activeSkills = new Map<CraftingProfession, number>(skillEntries);
  const profFilter = hasExplicitSkills
    ? new Set<CraftingProfession>(activeSkills.keys())
    : new Set<CraftingProfession>(config.professions || []);

  const pools: Record<CampaignStrategy, CampaignPlay[]> = {
    vendor: [],
    crafting: [],
    sniper: [],
    crossHouse: [],
    reverse: []
  };

  let filteredByZoneCount = 0;
  let filteredBySkillCount = 0;
  const unlockCandidates: SkillUnlockHint[] = [];

  // 1. Horde Vendor Flips (fast/steady, always-in-stock only, realistic cap <= 3/day, zone-level aware)
  for (const item of sources.opportunities) {
    if (ignored?.has(item.id)) continue;
    if (hideSpikes && item.anomaly.level === "spike") continue;
    if (hideAlliance && item.allianceOnlyVendor) continue;
    if (item.limitedStock) continue;
    if (
      item.profit === null ||
      item.profit < 500 ||
      item.demand < 5 ||
      !isFastOrSteady(item.stockDays) ||
      item.cost <= 0
    ) {
      continue;
    }
    const wp = vendorWaypoint(item, sources.vendors);
    const reqZoneLevel = zoneMinLevel(wp?.zone);
    if (reqZoneLevel > characterLevel + 5) {
      filteredByZoneCount++;
      continue;
    }
    const unitsPerDay = Math.min(3, Math.max(1, Math.floor(item.demand / 5)));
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
      buySource: "vendor",
      sellSource: "ah-horde",
      unitsPerDay,
      unitCost: item.cost,
      unitSell: item.floor ?? 0,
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
      shoppingTerms: []
    });
  }

  // 2. Crafting & Cooldowns (skill-level gated + unlock hints)
  for (const deal of sources.craftingDeals) {
    if (ignored?.has(deal.id)) continue;
    if (profFilter.size > 0 && !profFilter.has(deal.profession)) continue;
    if (hideSpikes && deal.anomaly.level === "spike") continue;
    if (deal.profit === null || deal.profit <= 0 || deal.cost === null || deal.cost <= 0) continue;

    const isInstantVendor = deal.vendorBeatsAh && deal.profit >= 50;
    const isCooldownGold =
      deal.cooldownHours !== null &&
      deal.profit >= 5000 &&
      (deal.demand ?? 0) >= 3 &&
      (deal.vendorBeatsAh || isFastOrSteady(deal.stockDays) || isCraftingDealLiquid(deal));
    const isFastCraft =
      !deal.vendorBeatsAh &&
      deal.profit >= 1000 &&
      (deal.demand ?? 0) >= 8 &&
      (isFastOrSteady(deal.stockDays) || isCraftingDealLiquid(deal));

    if (!isInstantVendor && !isCooldownGold && !isFastCraft) continue;

    // Sub-day 1h transmutes (Iron->Gold, Mithril->Truesilver) capped at realistic 2/day, never 24/day nonstop
    const unitsPerDay = deal.cooldownDays
      ? deal.cooldownHours !== null && deal.cooldownHours < 20
        ? Math.min(2, Number((1 / deal.cooldownDays).toFixed(2)))
        : Number((1 / deal.cooldownDays).toFixed(2))
      : isInstantVendor
        ? 5
        : Math.min(3, Math.max(1, Math.floor((deal.demand ?? 8) / 6)));

    const dailyProfit = Math.floor(deal.profit * unitsPerDay);
    const dailySpend = Math.ceil(deal.cost * (deal.cooldownDays ? 1 : unitsPerDay));
    if (dailyProfit <= 0) continue;

    const charProfSkill = hasExplicitSkills ? activeSkills.get(deal.profession) ?? 0 : maxSkillCap;
    if (deal.skill !== null && deal.skill > charProfSkill) {
      filteredBySkillCount++;
      if (hasExplicitSkills && deal.skill <= maxSkillCap) {
        unlockCandidates.push({
          profession: deal.profession,
          requiredSkill: deal.skill,
          currentSkill: charProfSkill,
          skillGap: deal.skill - charProfSkill,
          name: deal.name,
          itemId: deal.id,
          dailyProfit,
          unitProfit: deal.profit,
          cooldownHours: deal.cooldownHours
        });
      }
      continue;
    }

    const ahReagents = deal.materials.filter(m => m.priceSource !== "vendor").map(m => m.name);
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
      buySource: ahReagents.length > 0 ? "ah-horde" : "vendor",
      sellSource: deal.vendorBeatsAh ? "vendor" : "ah-horde",
      unitsPerDay,
      unitCost: deal.cost,
      unitSell: deal.vendorBeatsAh ? (deal.vendorSellValue ?? 0) : (deal.gross ?? deal.floor ?? 0),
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
      shoppingTerms: ahReagents
    });
  }

  // Deduplicate mutually exclusive shared cooldown crafts (e.g. Alchemy transmutes share 1 timer:
  // keep ONLY the #1 highest-dailyProfit transmute instead of stacking Arcanite + Legionite + Essences!)
  const bestSharedCdByGroup = new Map<string, CampaignPlay>();
  for (const play of pools.crafting) {
    const srcDeal = sources.craftingDeals.find(
      d => `craft-${d.profession}-${d.spell ?? d.recipeId ?? d.id}` === play.key
    );
    const cdGroup = srcDeal ? sharedCooldownGroupFor(srcDeal) : null;
    if (!cdGroup) continue;
    const prev = bestSharedCdByGroup.get(cdGroup);
    if (!prev || play.dailyProfit > prev.dailyProfit) {
      bestSharedCdByGroup.set(cdGroup, play);
    }
  }
  if (bestSharedCdByGroup.size > 0) {
    const winningKeys = new Set([...bestSharedCdByGroup.values()].map(p => p.key));
    pools.crafting = pools.crafting.filter(play => {
      const srcDeal = sources.craftingDeals.find(
        d => `craft-${d.profession}-${d.spell ?? d.recipeId ?? d.id}` === play.key
      );
      const cdGroup = srcDeal ? sharedCooldownGroupFor(srcDeal) : null;
      return !cdGroup || winningKeys.has(play.key);
    });
  }

  // 2b. AH Sniper Flips (underpriced BoE gear & epics on Horde AH, aligned with SniperView rules)
  for (const deal of sources.sniperDeals || []) {
    if (ignored?.has(deal.id)) continue;
    if (deal.tier !== "hot" || deal.profit < 20000 || deal.floor <= 0) continue;
    if (deal.discountPct < 15) continue;
    if (deal.quality < 4 && deal.saleRate < 0.15) continue;
    const sniperStockDays =
      deal.stockDays !== undefined && deal.stockDays !== null
        ? deal.stockDays
        : deal.demand > 0
          ? Number((deal.qty / deal.demand).toFixed(2))
          : null;
    const turnoverOk =
      deal.quality >= 4
        ? sniperStockDays !== null && sniperStockDays <= 10
        : isFastOrSteady(sniperStockDays);
    if (!turnoverOk) continue;
    pools.sniper.push({
      key: `sniper-${deal.id}`,
      strategy: "sniper",
      itemId: deal.id,
      name: deal.name,
      icon: deal.icon,
      quality: deal.quality,
      category: deal.category,
      actionLabel: `Snipe Horde AH (−${Math.round(deal.discountPct)}%) → Relist at fair value`,
      subLabel: deal.reason,
      buySource: "ah-horde",
      sellSource: "ah-horde",
      unitsPerDay: 1,
      unitCost: deal.floor,
      unitSell: deal.targetResale,
      unitProfit: deal.profit,
      dailySpend: deal.floor,
      dailyProfit: deal.profit,
      roi: deal.roi,
      demand: deal.demand,
      stockDays: sniperStockDays,
      cooldownHours: null,
      waypointCommand: null,
      vendorLabel: null,
      vendorNpc: null,
      shoppingTerms: [deal.name]
    });
  }

  // 3. Cross-House Arbitrage (verified real-liquidity Horde ↔ Blackwater routes only — Fast/Steady movers)
  for (const deal of sources.crossHouseDeals) {
    if (ignored?.has(deal.id)) continue;
    if (deal.buyHouse !== "horde" && deal.sellHouse !== "horde") continue;
    if (deal.sellability !== "verified") continue;
    const minDemand = deal.sellHouse === "neutral" ? 8 : 5;
    if (
      deal.profit < 3000 || // >= 30s profit per unit on verified liquid routes
      deal.roi < 0.08 ||
      deal.demand < minDemand ||
      !isFastOrSteady(deal.stockDays)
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
      buySource: deal.buyHouse === "neutral" ? "ah-neutral" : "ah-horde",
      sellSource: deal.sellHouse === "neutral" ? "ah-neutral" : "ah-horde",
      unitsPerDay,
      unitCost: deal.buy,
      unitSell: deal.resale,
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
      buySource: "ah-horde",
      sellSource: "vendor",
      unitsPerDay: 1,
      unitCost: item.ah,
      unitSell: item.sell,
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
    sniper: pools.sniper.length,
    crossHouse: pools.crossHouse.length,
    reverse: pools.reverse.length
  };

  // Diversified selection across enabled strategies within working capital
  const enabled = CAMPAIGN_STRATEGY_ORDER.filter(
    s => Boolean(config.strategies[s]) && pools[s].length > 0
  );

  const selected: CampaignPlay[] = [];
  const usedItems = new Set<number>();
  const cursors: Record<CampaignStrategy, number> = {
    vendor: 0,
    crafting: 0,
    sniper: 0,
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

  const breakdown: StrategyBreakdown[] = CAMPAIGN_STRATEGY_ORDER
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

  // Deduplicate and rank next skill unlocks right above the character's current profession skill
  const seenUnlocks = new Set<string>();
  const nextUnlocks = unlockCandidates
    .sort((a, b) => b.dailyProfit - a.dailyProfit || a.skillGap - b.skillGap)
    .filter(u => {
      const k = `${u.profession}-${u.itemId}`;
      if (seenUnlocks.has(k)) return false;
      seenUnlocks.add(k);
      return true;
    })
    .slice(0, 3);

  const bankrollTier: BankrollTier =
    currentCopper < 250_000
      ? "starter"
      : currentCopper < 1_500_000
        ? "growth"
        : "accelerator";
  const bankrollLabel =
    bankrollTier === "starter"
      ? "Starter Bankroll (<25g)"
      : bankrollTier === "growth"
        ? "Growth Bankroll (25–150g)"
        : "Accelerator Bankroll (150g+)";

  const profSummary = hasExplicitSkills
    ? skillEntries
        .map(([p, s]) => `${CRAFTING_PROFESSIONS[p]} ${s}`)
        .join(" + ")
    : profFilter.size > 0
      ? [...profFilter].map(p => CRAFTING_PROFESSIONS[p]).join(" + ")
      : "No crafting filter";

  const targetText = targetCopper > 0 ? copper(targetCopper) : "your goal";
  const etaText =
    remainingCopper === 0
      ? "Goal reached!"
      : estimatedDays !== null
        ? `~${estimatedDays} ${estimatedDays === 1 ? "day" : "days"} at +${copper(totalDailyProfit)}/day`
        : "adjust strategies or bankroll cap";

  const headline = `Lv ${characterLevel} · ${profSummary} → ${targetText} (${etaText})`;

  const topCraft = selected.find(p => p.strategy === "crafting");
  const topSniper = selected.find(p => p.strategy === "sniper");
  const topCross = selected.find(p => p.strategy === "crossHouse");
  const topVendor = selected.find(p => p.strategy === "vendor");
  const topReverse = selected.find(p => p.strategy === "reverse");
  const topUnlock = nextUnlocks[0];

  const steps: TailoredRouteStep[] = [];

  if (topCraft) {
    steps.push({
      badge: "Step 1 · Highest Margin",
      title: `Run your ${CRAFTING_PROFESSIONS[topCraft.category as CraftingProfession] || "Crafting"} anchor (${topCraft.name})`,
      detail: `${topCraft.actionLabel} for +${copper(topCraft.dailyProfit)}/day (${Math.round(topCraft.roi * 100)}% ROI). Always keep cooldown crafts rolling on timer.`
    });
  } else if (topSniper) {
    steps.push({
      badge: "Step 1 · High-Ticket Snipe",
      title: `Snipe underpriced Horde BoE gear (${topSniper.name})`,
      detail: `${topSniper.actionLabel} for +${copper(topSniper.dailyProfit)}/flip (${Math.round(topSniper.roi * 100)}% ROI).`
    });
  } else if (topVendor) {
    steps.push({
      badge: "Step 1 · Low-Capital Engine",
      title: `Sweep safe Lv ${characterLevel} Horde vendor flips (${topVendor.name})`,
      detail: `${topVendor.actionLabel} from ${topVendor.subLabel} for +${copper(topVendor.dailyProfit)}/day with minimal upfront gold.`
    });
  }

  if (topSniper && !steps.some(s => s.title.includes(topSniper.name))) {
    steps.push({
      badge: `Step ${steps.length + 1} · AH Sniper Flip`,
      title: `Snipe Horde AH gear (${topSniper.name})`,
      detail: `Buy at ${copper(topSniper.unitCost)} → relist ~${copper(topSniper.unitSell)} for +${copper(topSniper.unitProfit)} net profit.`
    });
  } else if (topCross) {
    steps.push({
      badge: `Step ${steps.length + 1} · Verified Arbitrage`,
      title: `Flip verified Blackwater ↔ Horde spreads (${topCross.name})`,
      detail: `${topCross.actionLabel} for +${copper(topCross.dailyProfit)}/day.${characterLevel < 30 ? " Take the safe neutral boat from Ratchet → Booty Bay." : ""}`
    });
  } else if (topVendor && steps.length < 2) {
    steps.push({
      badge: `Step ${steps.length + 1} · Fast Turnover`,
      title: `Stack Horde vendor flips (${topVendor.name})`,
      detail: `${topVendor.actionLabel} from ${topVendor.subLabel} for +${copper(topVendor.dailyProfit)}/day.`
    });
  }

  if (topUnlock) {
    steps.push({
      badge: `Step ${steps.length + 1} · Next Skill Spike`,
      title: `Level ${CRAFTING_PROFESSIONS[topUnlock.profession]} ${topUnlock.currentSkill} → ${topUnlock.requiredSkill} (+${topUnlock.skillGap})`,
      detail: `Unlocks ${topUnlock.name} (+${copper(topUnlock.unitProfit)}/craft${topUnlock.cooldownHours ? `, ${topUnlock.cooldownHours % 24 === 0 ? `${topUnlock.cooldownHours / 24}d CD` : `${topUnlock.cooldownHours}h CD`}` : ""}) to accelerate your target.`
    });
  } else if (topCross && !steps.some(s => s.title.includes(topCross.name))) {
    steps.push({
      badge: `Step ${steps.length + 1} · Verified Arbitrage`,
      title: `Flip verified Blackwater ↔ Horde spreads (${topCross.name})`,
      detail: `${topCross.actionLabel} for +${copper(topCross.dailyProfit)}/day.${characterLevel < 30 ? " Take the safe neutral boat from Ratchet → Booty Bay." : ""}`
    });
  } else if (topReverse) {
    steps.push({
      badge: `Step ${steps.length + 1} · Zero-Risk Cash`,
      title: `Snipe instant AH → Vendor flips (${topReverse.name})`,
      detail: `Guaranteed +${copper(topReverse.unitProfit)} instant profit (0% AH cut) whenever underpriced items hit Horde AH.`
    });
  } else if (bankrollTier === "starter") {
    steps.push({
      badge: `Step ${steps.length + 1} · Compound Bankroll`,
      title: "Reinvest every sale until you hit 50g+ working capital",
      detail: "Once above 50g, enable high-ticket AH Sniper gear flips and Blackwater ↔ Horde transmutes for faster daily compounding."
    });
  } else {
    steps.push({
      badge: `Step ${steps.length + 1} · Watch Live Spreads`,
      title: "Check AH Sniper & Cross-House Transmutes each hour",
      detail: "Snipe underpriced Horde BoE weapons and fast-moving Mooncloth, Salt, and Essence spreads to shave days off your goal."
    });
  }

  const routeBrief: TailoredRouteBrief = {
    characterLevel,
    maxSkillCap,
    bankrollTier,
    bankrollLabel,
    headline,
    steps,
    nextUnlocks,
    exceedsCurrentGold: currentCopper > 0 && totalDailySpend > currentCopper,
    filteredByZoneCount,
    filteredBySkillCount
  };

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
    poolCounts,
    routeBrief
  };
}
