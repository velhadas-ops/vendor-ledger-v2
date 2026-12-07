import { sharedCooldownGroupFor } from "./crafting.ts";
import { buildAuctionatorCappedShoppingList } from "./csv.ts";
import type { DarkmoonMarketReport } from "./events.ts";
import type { HistoricalDipDeal, ItemHistorySummary } from "./history.ts";
import { computeItemSellTiming, type SellTimingAction } from "./sellTiming.ts";
import type { SniperDeal } from "./sniper.ts";
import type { LedgerItemPerf, TradeHouse, TradeStrategyTag } from "./tradeLedger.ts";
import type {
  CraftingDeal,
  CraftingProfession,
  CrossHouseDeal,
  HouseKey,
  OpportunityItem,
  ReverseOpportunityItem
} from "./types.ts";

export type SessionDurability = "durable" | "medium" | "live-only";

export interface SessionShoppingTerm {
  name: string;
  maxPriceCopper: number;
  qty: number;
  source: "ah" | "bw" | "vendor";
}

export interface SessionPlay {
  key: string;
  itemId: number;
  name: string;
  icon: string;
  quality: number;
  strategy: TradeStrategyTag;
  strategyLabel: string;
  durability: SessionDurability;
  durabilityNote: string;
  qty: number;
  unitCost: number;
  totalCost: number;
  unitProfit: number;
  totalProfit: number;
  roi: number;
  demand: number;
  hordeFloor: number | null;
  bwFloor: number | null;
  buyHouse: TradeHouse;
  sellHouse: TradeHouse;
  priceMode: "buy" | "sell";
  actionStep: string;
  timingAction: SellTimingAction;
  timingLabel: string;
  ledgerBadge: "proven" | "slow" | null;
  score: number;
  shoppingTerms: SessionShoppingTerm[];
  profession?: CraftingProfession;
}

export interface SessionQueueOptions {
  budgetGold: number;
  useBlackwater: boolean;
  myProfessions: Partial<Record<CraftingProfession, number>>;
  isLocalLiveScan: boolean;
  includeHourlySnipes?: boolean;
  hideAllianceVendors?: boolean;
  ignoredIds?: ReadonlySet<number>;
  ledgerStats?: Map<number, LedgerItemPerf>;
  maxPlays?: number;
  nowMs?: number;
}

export interface SessionQueueResult {
  plays: SessionPlay[];
  totalBudgetCopper: number;
  allocatedCostCopper: number;
  remainingCopper: number;
  expectedNetProfitCopper: number;
  expectedRoiPct: number;
  hordeShoppingList: string;
  bwShoppingList: string;
  vendorBuyList: SessionShoppingTerm[];
  skippedLiveOnlyCount: number;
  hasProfessionsConfigured: boolean;
}

function ledgerMultiplier(perf: LedgerItemPerf | undefined): {
  mult: number;
  badge: "proven" | "slow" | null;
} {
  if (!perf) return { mult: 1, badge: null };
  if (perf.status === "winner") return { mult: 1.3, badge: "proven" };
  if (perf.status === "loser") return { mult: 0.25, badge: "slow" };
  if (perf.status === "stale") return { mult: 0.4, badge: "slow" };
  return { mult: 1, badge: null };
}

function timingOf(
  historyMap: Map<number, ItemHistorySummary> | null | undefined,
  itemId: number,
  hordeFloor: number | null,
  nowMs: number
): { action: SellTimingAction; label: string } {
  const hist = historyMap?.get(itemId);
  if (!hist) return { action: "fair", label: "Post anytime" };
  const t = computeItemSellTiming(hist, hordeFloor, nowMs);
  if (t.confidence === "insufficient" || t.confidence === "flat") {
    return { action: "fair", label: "Steady all week" };
  }
  return { action: t.action, label: t.actionLabel };
}

export function buildSessionQueue(
  sources: {
    craftingDeals: CraftingDeal[];
    crossHouseDeals: CrossHouseDeal[];
    opportunities: OpportunityItem[];
    darkmoonReport: DarkmoonMarketReport | null;
    historicalDips: HistoricalDipDeal[];
    sniperDeals: SniperDeal[];
    reverseOpportunities: ReverseOpportunityItem[];
    historyMap: Map<number, ItemHistorySummary> | null;
    houseFloors: Map<number, Partial<Record<HouseKey, number>>>;
  },
  opts: SessionQueueOptions
): SessionQueueResult {
  const nowMs = opts.nowMs ?? Date.now();
  const budgetGold = Math.max(10, Number(opts.budgetGold) || 200);
  const totalBudgetCopper = Math.round(budgetGold * 10_000);
  const maxPerPlayCopper = Math.max(25_000, Math.round(totalBudgetCopper * 0.32));
  const maxPlays = opts.maxPlays ?? 12;
  const ignored = opts.ignoredIds;
  const profKeys = Object.keys(opts.myProfessions) as CraftingProfession[];
  const hasProfessionsConfigured = profKeys.length > 0;
  const allowLiveOnly = opts.isLocalLiveScan || Boolean(opts.includeHourlySnipes);

  const candidates: SessionPlay[] = [];
  let skippedLiveOnlyCount = 0;

  // 1. CRAFTING (Durable edge — survives 60m delay when demand & turnover are real)
  // Track mutually exclusive shared cooldown groups so we only queue the #1 best Alchemy transmute per session
  const bestSharedCdCraft = new Map<string, SessionPlay>();
  const nonSharedCraftCandidates: SessionPlay[] = [];
  for (const deal of sources.craftingDeals) {
    if (!deal.productId || ignored?.has(deal.productId)) continue;
    if (deal.anomaly?.level === "spike") continue;
    const hasMissingMat = deal.materials.some(m => m.priceSource === "missing" || m.subtotal === null);
    if (hasMissingMat || deal.cost === null || deal.profit === null || deal.profit < 4000) continue;
    const demand = deal.demand ?? 0;
    if (demand < 5) continue;
    if (deal.stockDays !== null && deal.stockDays > 10) continue;
    if (deal.roi !== null && deal.roi < 0.14) continue;

    if (hasProfessionsConfigured) {
      const skill = opts.myProfessions[deal.profession];
      if (!skill || (deal.skill && skill < deal.skill)) continue;
    }

    const hordeFloor = deal.floor ?? sources.houseFloors.get(deal.productId)?.horde ?? null;
    const bwFloor = sources.houseFloors.get(deal.productId)?.neutral ?? null;
    const { mult: lMult, badge } = ledgerMultiplier(opts.ledgerStats?.get(deal.productId));
    const timing = timingOf(sources.historyMap, deal.productId, hordeFloor, nowMs);

    // Cooldown crafts (Mooncloth 4d, Arcanite 48h, Transmutes 23h) can only be crafted 1x per session!
    const isCooldownCraft = deal.cooldownHours !== null && deal.cooldownHours > 0;
    const maxByDemand = isCooldownCraft ? 1 : Math.max(1, Math.min(20, Math.floor(demand * 0.4)));
    const maxByCap = Math.max(1, Math.floor(maxPerPlayCopper / Math.max(1, deal.cost)));
    const qty = isCooldownCraft ? 1 : Math.max(1, Math.min(maxByDemand, maxByCap));
    const totalCost = deal.cost * qty;
    const totalProfit = deal.profit * qty;
    if (totalCost > totalBudgetCopper || totalProfit < 10_000) continue;

    const cdLabel = isCooldownCraft && deal.cooldownHours
      ? deal.cooldownHours >= 24 && deal.cooldownHours % 24 === 0
        ? `${deal.cooldownHours / 24}d CD`
        : `${deal.cooldownHours}h CD`
      : null;

    const shoppingTerms: SessionShoppingTerm[] = deal.materials
      .filter(m => m.unitPrice !== null && m.unitPrice > 0)
      .map(m => ({
        name: m.name,
        maxPriceCopper: Math.round((m.unitPrice ?? 1) * 1.05),
        qty: Math.max(1, Math.ceil(m.quantity * qty)),
        source: m.priceSource === "vendor" ? "vendor" : "ah"
      }));

    const score =
      totalProfit *
      1.25 *
      lMult *
      Math.min(2.2, 0.7 + Math.log10(demand + 1));

    const craftPlay: SessionPlay = {
      key: `craft:${deal.productId}`,
      itemId: deal.productId,
      name: deal.name,
      icon: deal.icon,
      quality: deal.quality ?? 1,
      strategy: "craft",
      strategyLabel: `Craft · ${deal.profession.replace("-", " ")}`,
      durability: "durable",
      durabilityNote: "Survives 60m lag · steady craft margin",
      qty,
      unitCost: deal.cost,
      totalCost,
      unitProfit: deal.profit,
      totalProfit,
      roi: deal.roi ?? deal.profit / Math.max(1, deal.cost),
      demand,
      hordeFloor,
      bwFloor,
      buyHouse: "horde",
      sellHouse: deal.vendorBeatsAh ? "vendor" : "horde",
      priceMode: "sell",
      actionStep: cdLabel
        ? `Buy mats for 1× (${cdLabel}) → craft → post on Horde`
        : `Buy mats for ${qty}× on Horde AH → craft → post on Horde`,
      timingAction: timing.action,
      timingLabel: timing.label,
      ledgerBadge: badge,
      score,
      shoppingTerms,
      profession: deal.profession
    };

    const cdGroup = sharedCooldownGroupFor(deal);
    if (cdGroup) {
      const prev = bestSharedCdCraft.get(cdGroup);
      if (!prev || craftPlay.unitProfit > prev.unitProfit) {
        bestSharedCdCraft.set(cdGroup, craftPlay);
      }
    } else {
      nonSharedCraftCandidates.push(craftPlay);
    }
  }
  candidates.push(...bestSharedCdCraft.values(), ...nonSharedCraftCandidates);

  // 2. BLACKWATER ↔ HORDE ARB (Durable edge — strictly Horde ↔ BW, never Alliance-only routes)
  if (opts.useBlackwater) {
    for (const deal of sources.crossHouseDeals) {
      if (ignored?.has(deal.id)) continue;
      if (deal.sellability === "ghost") continue;
      const isHordeBwRoute =
        (deal.buyHouse === "neutral" && deal.sellHouse === "horde") ||
        (deal.buyHouse === "horde" && deal.sellHouse === "neutral");
      if (!isHordeBwRoute) continue;
      // When selling ON Blackwater, require verified real BW buyer activity (not thin/dead shared region volume)
      if (deal.sellHouse === "neutral") {
        if (deal.sellability !== "verified") continue;
        if (deal.bwActivityTier && deal.bwActivityTier !== "active") continue;
      }
      if (deal.profit < 20_000 || deal.roi < 0.2) continue;
      if (deal.demand < 3 || deal.buyQty < 1) continue;

      const hist = sources.historyMap?.get(deal.id);
      if (hist?.med14d && deal.sellHouse === "horde" && deal.resale >= hist.med14d * 1.85) {
        continue;
      }

      const hordeFloor =
        sources.houseFloors.get(deal.id)?.horde ??
        deal.prices.horde ??
        (deal.sellHouse === "horde" ? deal.resale : deal.buy);
      const bwFloor =
        sources.houseFloors.get(deal.id)?.neutral ??
        deal.prices.neutral ??
        (deal.buyHouse === "neutral" ? deal.buy : deal.resale);
      const { mult: lMult, badge } = ledgerMultiplier(opts.ledgerStats?.get(deal.id));
      const timing = timingOf(sources.historyMap, deal.id, hordeFloor, nowMs);

      const maxByDemand = Math.max(1, Math.min(10, Math.floor(deal.demand * 0.45)));
      const maxByCap = Math.max(1, Math.floor(maxPerPlayCopper / Math.max(1, deal.buy)));
      const qty = Math.max(1, Math.min(deal.buyQty, maxByDemand, maxByCap));
      const totalCost = deal.buy * qty;
      const totalProfit = deal.profit * qty;
      if (totalCost > totalBudgetCopper || totalProfit < 20_000) continue;

      const buyH: TradeHouse = deal.buyHouse === "neutral" ? "bw" : "horde";
      const sellH: TradeHouse = deal.sellHouse === "neutral" ? "bw" : "horde";
      const maxSafeBuy = Math.max(1, Math.floor(deal.resaleAfterCut * 0.88));

      const score =
        totalProfit *
        1.15 *
        lMult *
        Math.min(2.0, 0.7 + Math.log10(deal.demand + 1));

      candidates.push({
        key: `bw:${deal.id}:${buyH}-${sellH}`,
        itemId: deal.id,
        name: deal.name,
        icon: deal.icon,
        quality: deal.quality,
        strategy: "bw-arb",
        strategyLabel: buyH === "bw" ? "BW → Horde Arb" : "Horde → BW Arb",
        durability: "durable",
        durabilityNote: "Survives 60m lag · cross-house travel moat",
        qty,
        unitCost: deal.buy,
        totalCost,
        unitProfit: deal.profit,
        totalProfit,
        roi: deal.roi,
        demand: deal.demand,
        hordeFloor,
        bwFloor,
        buyHouse: buyH,
        sellHouse: sellH,
        priceMode: "buy",
        actionStep:
          buyH === "bw"
            ? `Buy ${qty}× on Blackwater (Booty Bay) → post on Horde AH`
            : `Buy ${qty}× on Horde AH → post on Blackwater (15% cut)`,
        timingAction: timing.action,
        timingLabel: timing.label,
        ledgerBadge: badge,
        score,
        shoppingTerms: [
          {
            name: deal.name,
            maxPriceCopper: maxSafeBuy,
            qty,
            source: buyH === "bw" ? "bw" : "ah"
          }
        ]
      });
    }
  }

  // 3. FAST HORDE VENDOR → AH FLIPS (Durable edge — unlimited NPC stock only)
  for (const opp of sources.opportunities) {
    if (ignored?.has(opp.id)) continue;
    if (opp.listed === false || opp.limitedStock || opp.anomaly?.level === "spike") continue;
    if (opp.profit === null || opp.roi === null) continue;
    if (opp.profit < 2500 || opp.demand < 8 || opp.roi < 0.35) continue;
    if (opp.stockDays !== null && opp.stockDays > 10) continue;
    if (opts.hideAllianceVendors !== false && opp.allianceOnlyVendor) continue;

    const hordeFloor = opp.floor;
    const bwFloor = sources.houseFloors.get(opp.id)?.neutral ?? null;
    const { mult: lMult, badge } = ledgerMultiplier(opts.ledgerStats?.get(opp.id));
    const timing = timingOf(sources.historyMap, opp.id, hordeFloor, nowMs);

    const maxByDemand = Math.max(1, Math.min(15, Math.floor(opp.demand * 0.35)));
    const maxByCap = Math.max(1, Math.floor(maxPerPlayCopper / Math.max(1, opp.cost)));
    const qty = Math.max(1, Math.min(maxByDemand, maxByCap));
    const totalCost = opp.cost * qty;
    const totalProfit = opp.profit * qty;
    if (totalCost > totalBudgetCopper || totalProfit < 10_000) continue;

    const score =
      totalProfit *
      1.1 *
      lMult *
      Math.min(1.9, 0.7 + Math.log10(opp.demand + 1));

    candidates.push({
      key: `vendor:${opp.id}`,
      itemId: opp.id,
      name: opp.name,
      icon: opp.icon,
      quality: opp.quality,
      strategy: "vendor",
      strategyLabel: "Vendor → Horde AH",
      durability: "durable",
      durabilityNote: "Survives 60m lag · NPC supply",
      qty,
      unitCost: opp.cost,
      totalCost,
      unitProfit: opp.profit,
      totalProfit,
      roi: opp.roi,
      demand: opp.demand,
      hordeFloor,
      bwFloor,
      buyHouse: "vendor",
      sellHouse: "horde",
      priceMode: "sell",
      actionStep: `Buy ${qty}× from Horde vendor → post on Horde AH`,
      timingAction: timing.action,
      timingLabel: timing.label,
      ledgerBadge: badge,
      score,
      shoppingTerms: [
        {
          name: opp.name,
          maxPriceCopper: opp.cost,
          qty,
          source: "vendor"
        }
      ]
    });
  }

  // 4. 14D MARKET DIPS (Medium durability — multi-hour/weekend mean reversion)
  for (const dip of sources.historicalDips) {
    if (ignored?.has(dip.id)) continue;
    if (dip.discountVs14dPct < 18 || dip.demand < 8 || dip.estProfit < 5000) continue;
    if (dip.stockDays !== null && dip.stockDays > 10) continue;

    const hordeFloor = dip.floor;
    const bwFloor = dip.bhFloor ?? sources.houseFloors.get(dip.id)?.neutral ?? null;
    const { mult: lMult, badge } = ledgerMultiplier(opts.ledgerStats?.get(dip.id));
    const timing = timingOf(sources.historyMap, dip.id, hordeFloor, nowMs);

    const maxByDemand = Math.max(1, Math.min(20, Math.floor(dip.demand * 0.35)));
    const maxByCap = Math.max(1, Math.floor(maxPerPlayCopper / Math.max(1, dip.floor)));
    const qty = Math.max(1, Math.min(Math.max(1, dip.qty), maxByDemand, maxByCap));
    const totalCost = dip.floor * qty;
    const totalProfit = dip.estProfit * qty;
    if (totalCost > totalBudgetCopper || totalProfit < 15_000) continue;

    const score =
      totalProfit *
      0.95 *
      lMult *
      Math.min(2.0, 0.7 + Math.log10(dip.demand + 1));

    candidates.push({
      key: `dip:${dip.id}`,
      itemId: dip.id,
      name: dip.name,
      icon: dip.icon,
      quality: dip.quality,
      strategy: "dip",
      strategyLabel: `14d Dip (−${dip.discountVs14dPct}%)`,
      durability: "medium",
      durabilityNote: "Multi-hour dip · relist into peak window",
      qty,
      unitCost: dip.floor,
      totalCost,
      unitProfit: dip.estProfit,
      totalProfit,
      roi: dip.roi,
      demand: dip.demand,
      hordeFloor,
      bwFloor,
      buyHouse: "horde",
      sellHouse: "horde",
      priceMode: "buy",
      actionStep: `Buy ${qty}× at −${dip.discountVs14dPct}% below 14d median → relist near peak`,
      timingAction: timing.action,
      timingLabel: timing.label,
      ledgerBadge: badge,
      score,
      shoppingTerms: [
        {
          name: dip.name,
          maxPriceCopper: Math.max(1, Math.floor(dip.med14d * 0.85)),
          qty,
          source: "ah"
        }
      ]
    });
  }

  // 5. DARKMOON FAIRE STOCKING (Durable pre-event dips from turn-ins & decks)
  if (sources.darkmoonReport) {
    for (const ti of sources.darkmoonReport.turnIns) {
      if (ignored?.has(ti.id) || ti.isWallTrap || ti.floor === null) continue;
      if (ti.signal !== "buy-dip" && ti.signal !== "craft-profit") continue;
      const target = ti.med14d ?? ti.median;
      if (!target || target <= ti.floor) continue;
      const unitProfit = Math.floor(target * 0.95) - ti.floor;
      if (unitProfit < 2000) continue;

      const hordeFloor = ti.floor;
      const bwFloor = sources.houseFloors.get(ti.id)?.neutral ?? null;
      const { mult: lMult, badge } = ledgerMultiplier(opts.ledgerStats?.get(ti.id));
      const qty = Math.max(1, Math.min(20, Math.floor(maxPerPlayCopper / Math.max(1, ti.floor))));
      const totalCost = ti.floor * qty;
      const totalProfit = unitProfit * qty;
      if (totalCost > totalBudgetCopper || totalProfit < 12_000) continue;

      candidates.push({
        key: `dmf:${ti.id}`,
        itemId: ti.id,
        name: ti.name,
        icon: ti.icon,
        quality: ti.quality,
        strategy: "dmf",
        strategyLabel: "Darkmoon Pre-Event",
        durability: "durable",
        durabilityNote: "Survives 60m lag · hold for Faire week",
        qty,
        unitCost: ti.floor,
        totalCost,
        unitProfit,
        totalProfit,
        roi: unitProfit / Math.max(1, ti.floor),
        demand: Math.max(1, ti.demand),
        hordeFloor,
        bwFloor,
        buyHouse: "horde",
        sellHouse: "horde",
        priceMode: "buy",
        actionStep: `Stock ${qty}× DMF turn-in below 14d baseline → sell during Faire`,
        timingAction: "hold",
        timingLabel: "Hold for Faire",
        ledgerBadge: badge,
        score: totalProfit * 1.05 * lMult,
        shoppingTerms: [
          {
            name: ti.name,
            maxPriceCopper: Math.round(ti.floor * 1.05),
            qty,
            source: "ah"
          }
        ]
      });
    }
  }

  // 6. FAST SNIPES (Live local scan ONLY unless user explicitly enables hourly snipes)
  const liveCandidates: SessionPlay[] = [];
  for (const deal of sources.sniperDeals) {
    if (ignored?.has(deal.id) || deal.profit < 20_000 || deal.discountPct < 20 || deal.saleRate < 0.2) {
      continue;
    }
    if (deal.floor > maxPerPlayCopper || deal.floor > totalBudgetCopper) continue;
    const hordeFloor = deal.floor;
    const bwFloor = sources.houseFloors.get(deal.id)?.neutral ?? null;
    const { mult: lMult, badge } = ledgerMultiplier(opts.ledgerStats?.get(deal.id));

    liveCandidates.push({
      key: `snipe:${deal.id}`,
      itemId: deal.id,
      name: deal.name,
      icon: deal.icon,
      quality: deal.quality,
      strategy: "snipe",
      strategyLabel: `Live BoE Snipe (−${deal.discountPct}%)`,
      durability: "live-only",
      durabilityNote: opts.isLocalLiveScan
        ? "Verified by your live Auctionator scan"
        : "Hourly web data — verify in-game fast",
      qty: 1,
      unitCost: deal.floor,
      totalCost: deal.floor,
      unitProfit: deal.profit,
      totalProfit: deal.profit,
      roi: deal.roi,
      demand: deal.demand,
      hordeFloor,
      bwFloor,
      buyHouse: "horde",
      sellHouse: "horde",
      priceMode: "buy",
      actionStep: `Snipe 1× on Horde AH (−${deal.discountPct}% off fair) → relist at median`,
      timingAction: "sell-now",
      timingLabel: "Relist immediately",
      ledgerBadge: badge,
      score: deal.profit * (opts.isLocalLiveScan ? 1.35 : 0.7) * lMult,
      shoppingTerms: [
        {
          name: deal.name,
          maxPriceCopper: Math.max(1, Math.floor(deal.targetResale * 0.8)),
          qty: 1,
          source: "ah"
        }
      ]
    });
  }

  for (const rev of sources.reverseOpportunities) {
    if (ignored?.has(rev.id) || rev.profit < 1000) continue;
    const qty = Math.max(1, Math.min(rev.estCheapQty ?? rev.qty, 10));
    const totalCost = rev.ah * qty;
    const totalProfit = rev.profit * qty;
    if (totalCost > totalBudgetCopper || totalProfit < 10_000) continue;

    liveCandidates.push({
      key: `rev:${rev.id}`,
      itemId: rev.id,
      name: rev.name,
      icon: rev.icon,
      quality: rev.quality,
      strategy: "snipe",
      strategyLabel: "AH → Vendor (0% cut)",
      durability: "live-only",
      durabilityNote: opts.isLocalLiveScan
        ? "Live scan · instant vendor gold"
        : "Hourly web data — fast snipe",
      qty,
      unitCost: rev.ah,
      totalCost,
      unitProfit: rev.profit,
      totalProfit,
      roi: rev.roi,
      demand: 99,
      hordeFloor: rev.ah,
      bwFloor: sources.houseFloors.get(rev.id)?.neutral ?? null,
      buyHouse: "horde",
      sellHouse: "vendor",
      priceMode: "buy",
      actionStep: `Buy ${qty}× under vendor sellback → vendor immediately`,
      timingAction: "sell-now",
      timingLabel: "Instant vendor",
      ledgerBadge: null,
      score: totalProfit * (opts.isLocalLiveScan ? 1.4 : 0.65),
      shoppingTerms: [
        {
          name: rev.name,
          maxPriceCopper: Math.max(1, rev.sell - 1),
          qty,
          source: "ah"
        }
      ]
    });
  }

  if (allowLiveOnly) {
    candidates.push(...liveCandidates);
  } else {
    skippedLiveOnlyCount = liveCandidates.length;
  }

  const bestByItem = new Map<number, SessionPlay>();
  for (const c of candidates) {
    const prev = bestByItem.get(c.itemId);
    if (!prev || c.score > prev.score) bestByItem.set(c.itemId, c);
  }

  const ranked = [...bestByItem.values()].sort((a, b) => b.score - a.score);

  const selected: SessionPlay[] = [];
  const strategyCounts = new Map<TradeStrategyTag, number>();
  let remaining = totalBudgetCopper;

  const trySelect = (list: SessionPlay[], enforceDiversity: boolean) => {
    for (const play of list) {
      if (selected.length >= maxPlays) break;
      if (selected.some(s => s.itemId === play.itemId)) continue;
      if (enforceDiversity && (strategyCounts.get(play.strategy) ?? 0) >= 5) continue;

      let chosen = play;
      if (play.totalCost > remaining) {
        const affordableQty = Math.floor(remaining / Math.max(1, play.unitCost));
        if (affordableQty < 1 || play.unitProfit * affordableQty < 5000) continue;
        const scale = affordableQty / play.qty;
        chosen = {
          ...play,
          qty: affordableQty,
          totalCost: play.unitCost * affordableQty,
          totalProfit: play.unitProfit * affordableQty,
          actionStep: play.actionStep.replace(/\b\d+×/, `${affordableQty}×`),
          shoppingTerms: play.shoppingTerms.map(t => ({
            ...t,
            qty: Math.max(1, Math.ceil(t.qty * scale))
          }))
        };
      }

      selected.push(chosen);
      remaining -= chosen.totalCost;
      strategyCounts.set(chosen.strategy, (strategyCounts.get(chosen.strategy) ?? 0) + 1);
    }
  };

  trySelect(ranked, true);
  if (selected.length < maxPlays && remaining >= 10_000) {
    trySelect(ranked, false);
  }

  const hordeTerms = new Map<string, { name: string; maxPriceCopper: number }>();
  const bwTerms = new Map<string, { name: string; maxPriceCopper: number }>();
  const vendorTerms = new Map<string, SessionShoppingTerm>();

  for (const play of selected) {
    for (const term of play.shoppingTerms) {
      const k = term.name.toLowerCase();
      if (term.source === "ah") {
        const prev = hordeTerms.get(k);
        if (!prev || term.maxPriceCopper < prev.maxPriceCopper) {
          hordeTerms.set(k, { name: term.name, maxPriceCopper: term.maxPriceCopper });
        }
      } else if (term.source === "bw") {
        const prev = bwTerms.get(k);
        if (!prev || term.maxPriceCopper < prev.maxPriceCopper) {
          bwTerms.set(k, { name: term.name, maxPriceCopper: term.maxPriceCopper });
        }
      } else {
        const prev = vendorTerms.get(k);
        if (prev) {
          vendorTerms.set(k, { ...prev, qty: prev.qty + term.qty });
        } else {
          vendorTerms.set(k, { ...term });
        }
      }
    }
  }

  const allocatedCostCopper = totalBudgetCopper - remaining;
  const expectedNetProfitCopper = selected.reduce((s, p) => s + p.totalProfit, 0);
  const expectedRoiPct =
    allocatedCostCopper > 0 ? Math.round((expectedNetProfitCopper / allocatedCostCopper) * 100) : 0;

  return {
    plays: selected,
    totalBudgetCopper,
    allocatedCostCopper,
    remainingCopper: remaining,
    expectedNetProfitCopper,
    expectedRoiPct,
    hordeShoppingList: hordeTerms.size
      ? buildAuctionatorCappedShoppingList(`VL Session ${budgetGold}g (Horde)`, [...hordeTerms.values()])
      : "",
    bwShoppingList: bwTerms.size
      ? buildAuctionatorCappedShoppingList(`VL Session ${budgetGold}g (BW)`, [...bwTerms.values()])
      : "",
    vendorBuyList: [...vendorTerms.values()],
    skippedLiveOnlyCount,
    hasProfessionsConfigured
  };
}
