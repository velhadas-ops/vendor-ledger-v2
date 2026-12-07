import type { ItemHistorySummary } from "./history.ts";
import { copper, detectPriceAnomaly, effectiveVendorCost, stockCoverage } from "./money.ts";
import {
  GOLD_GOAL_VENDOR_ROUTES,
  isLikelyAllianceOnlyVendor,
  isLimitedStockVendorItem
} from "./vendorWaypoints.ts";
import type {
  AuctionScan,
  GoldGoalPlan,
  GoldGoalRow,
  GoldGoalWave,
  HouseKey,
  ItemCategory,
  OpportunityItem,
  ReverseCategory,
  ReverseOpportunityItem,
  SellbackCatalog,
  VendorCatalog
} from "./types.ts";

export const AH_CUT = 0.05;
export const FAST_SALE_MIN_DAILY = 5;
export const FAST_SALE_MIN_PROFIT = 500;
export const FAST_SALE_MAX_STOCK_DAYS = 7;
export const GOLD_GOAL_BATCH_LIMIT = 3;
export const GOLD_GOAL_MAX_ITEMS = 5;
export const GOLD_GOAL_MAX_WAVES = 10;
export const GOLD_GOAL_MIN_DAILY = 5;
export const GOLD_GOAL_MIN_PROFIT = 1000;
export const GOLD_GOAL_MAX_STOCK_DAYS = 3;

export const FIRST_AID_BOOKS = [
  { id: 16084, name: "Expert First Aid - Under Wraps", icon: "inv_misc_book_08" },
  { id: 16112, name: "Manual: Heavy Silk Bandage", icon: "inv_misc_book_03" },
  { id: 16113, name: "Manual: Mageweave Bandage", icon: "inv_misc_book_03" },
  { id: 255729, name: "Manual: Major Healing Potion", icon: "" }
] as const;

export function categoryOf(name: string): ItemCategory {
  if (/^Expert First Aid - Under Wraps$/i.test(name)) return "manuals";
  if (/^manual:/i.test(name)) return "manuals";
  if (/^(recipe|pattern|plans|schematic|formula|design|technique):/i.test(name)) return "recipes";
  if (/\b(potion|elixir|flask|draught)\b/i.test(name)) return "potions";
  return "supplies";
}

export function buildFirstAidBooks(
  scan: AuctionScan | null,
  vendors: VendorCatalog,
  options: {
    honoredDiscount?: boolean;
    historyMap?: Map<number, ItemHistorySummary> | null;
    houseFloors?: Map<number, Partial<Record<HouseKey, number>>> | null;
  } = {}
): OpportunityItem[] {
  if (!Array.isArray(scan?.fields) || !Array.isArray(scan?.rows)) return [];
  const indexes = Object.fromEntries(scan.fields.map((field, index) => [field, index]));
  const rows = new Map<number, (string | number | null | undefined)[]>();
  for (const row of scan.rows) {
    if (row[indexes.bkey] || row[indexes.sfx]) continue;
    rows.set(Number(row[indexes.id]), row);
  }
  const honored = Boolean(options.honoredDiscount);
  return FIRST_AID_BOOKS.flatMap(book => {
    const vendor = vendors[book.id];
    if (!vendor) return [];
    const row = rows.get(book.id);
    const get = (field: string) => row?.[indexes[field]];
    const baseCost = Number(vendor.price);
    if (!Number.isSafeInteger(baseCost) || baseCost <= 0) return [];
    const cost = effectiveVendorCost(baseCost, honored);
    const rawFloor = Number(get("minp"));
    const floor = Number.isSafeInteger(rawFloor) && rawFloor > 0 ? rawFloor : 0;
    const net = floor ? Math.floor((floor * 95) / 100) : 0;
    const profit = floor ? net - cost : null;
    const demand = Math.max(0, Number(get("sold_per_day")) || 0);
    const market = Number(get("mkt")) || 0;
    const median = Number(get("med")) || 0;
    const change24 = Number(get("chg24")) || 0;
    return [
      {
        id: book.id,
        name: String(get("name") || book.name),
        category: "manuals" as const,
        firstAid: true,
        baseCost,
        cost,
        ah: floor,
        floor,
        net,
        profit,
        listed: floor > 0,
        source: scan.source || "api",
        roi: profit === null ? null : profit / cost,
        demand,
        potential: profit !== null && profit > 0 ? profit * demand : 0,
        qty: Number(get("qty")) || 0,
        stockQty: Number(get("stock_qty") ?? get("qty")) || 0,
        stockSource: String(get("stock_source") || (scan.source === "local" ? "local-peak" : "api")),
        stockDays: stockCoverage(get("stock_qty") ?? get("qty"), demand),
        auctions: Number(get("n")) || 0,
        market,
        median,
        saleRate: Number(get("sale_rate")) || 0,
        change24,
        quality: Number(get("q")) || 0,
        icon: String(get("icon") || book.icon),
        vendorNpc: Number(vendor.npc) || null,
        vendorCount: Number(vendor.npccount) || null,
        allianceOnlyVendor: isLikelyAllianceOnlyVendor(vendor.npc, vendor.npccount, book.id),
        limitedStock: isLimitedStockVendorItem(book.id),
        anomaly: (() => {
          const hist = options.historyMap?.get(book.id);
          const hMed = hist && hist.daysCovered >= 4 ? hist.med14d : null;
          const allyFloor = options.houseFloors?.get(book.id)?.alliance ?? null;
          return detectPriceAnomaly(floor, market, median, change24, hMed, allyFloor);
        })()
      }
    ];
  });
}

export function buildOpportunities(
  scan: AuctionScan,
  vendors: VendorCatalog,
  options: {
    priceBasis?: string;
    honoredDiscount?: boolean;
    sellbacks?: SellbackCatalog | null;
    historyMap?: Map<number, ItemHistorySummary> | null;
    houseFloors?: Map<number, Partial<Record<HouseKey, number>>> | null;
  } = {}
): OpportunityItem[] {
  const priceBasis = options.priceBasis || "minp";
  const honored = Boolean(options.honoredDiscount);
  const sellbackValues = options.sellbacks?.values || null;
  if (!Array.isArray(scan?.fields) || !Array.isArray(scan?.rows)) {
    throw new Error("Auction feed returned an unexpected format.");
  }
  const indexes = Object.fromEntries(scan.fields.map((field, index) => [field, index]));
  for (const required of ["id", "name", "bkey", "sfx", "minp", "mkt", "qty", "sold_per_day"]) {
    if (!(required in indexes)) throw new Error(`Auction feed is missing ${required}.`);
  }
  const result: OpportunityItem[] = [];
  for (const row of scan.rows) {
    const id = Number(row[indexes.id]);
    const vendor = vendors[id];
    if (!vendor || row[indexes.bkey] || row[indexes.sfx]) continue;
    const baseCost = Number(vendor.price);
    const ah = Number(row[indexes[priceBasis]]);
    if (!Number.isFinite(baseCost) || baseCost <= 0 || !Number.isFinite(ah) || ah <= 0) continue;
    // Guard against corrupted stack-unit vendor prices (e.g., throwing weapons where Shatari buy <= Forever single-item sellback)
    const verifiedSellback = sellbackValues?.[id]?.[0];
    if (
      verifiedSellback !== undefined &&
      Number.isSafeInteger(verifiedSellback) &&
      verifiedSellback > 0 &&
      baseCost <= verifiedSellback
    ) {
      continue;
    }
    const cost = effectiveVendorCost(baseCost, honored);
    const net = Math.floor((ah * 95) / 100);
    const profit = net - cost;
    if (profit <= 0) continue;
    const demand = Math.max(0, Number(row[indexes.sold_per_day]) || 0);
    const name = String(row[indexes.name] || `Item ${id}`);
    const floor = Number(row[indexes.minp]) || 0;
    const market = Number(row[indexes.mkt]) || 0;
    const median = indexes.med === undefined ? 0 : Number(row[indexes.med]) || 0;
    const change24 = indexes.chg24 === undefined ? 0 : Number(row[indexes.chg24]) || 0;
    const stockIndex = indexes.stock_qty ?? indexes.qty;
    result.push({
      id,
      name,
      category: categoryOf(name),
      baseCost,
      cost,
      ah,
      net,
      profit,
      source: scan.source || "api",
      roi: profit / cost,
      demand,
      potential: profit * demand,
      qty: Number(row[indexes.qty]) || 0,
      stockQty: Number(row[stockIndex]) || 0,
      stockSource:
        indexes.stock_source === undefined
          ? scan.source === "local"
            ? "local-peak"
            : "api"
          : String(row[indexes.stock_source] || "local-peak"),
      stockDays: stockCoverage(row[stockIndex], demand),
      auctions: indexes.n === undefined ? 0 : Number(row[indexes.n]) || 0,
      market,
      median,
      floor,
      saleRate: indexes.sale_rate === undefined ? 0 : Number(row[indexes.sale_rate]) || 0,
      change24,
      quality: indexes.q === undefined ? 0 : Number(row[indexes.q]) || 0,
      icon: indexes.icon === undefined ? "" : String(row[indexes.icon] || ""),
      vendorNpc: Number(vendor.npc) || null,
      vendorCount: Number(vendor.npccount) || null,
      allianceOnlyVendor: isLikelyAllianceOnlyVendor(vendor.npc, vendor.npccount, id),
      limitedStock: isLimitedStockVendorItem(id),
      anomaly: (() => {
        const hist = options.historyMap?.get(id);
        const hMed = hist && hist.daysCovered >= 4 ? hist.med14d : null;
        const allyFloor = options.houseFloors?.get(id)?.alliance ?? null;
        const base = detectPriceAnomaly(floor, market, median, change24, hMed, allyFloor);
        // Flag vendor flips whose entire profit disappears at the item's true 14-day Horde median
        if (
          base.level !== "spike" &&
          hMed &&
          hMed > 0 &&
          floor >= Math.round(hMed * 1.1) &&
          Math.floor(hMed * 0.95) <= cost
        ) {
          return {
            level: "spike" as const,
            ratio: floor / hMed,
            reason: `AH floor is ${(floor / hMed).toFixed(2)}× its 14d median (${copper(hMed)}) — loses gold at normal price.`
          };
        }
        return base;
      })()
    });
  }
  return result;
}

export interface OpportunityFilterState {
  query: string;
  category: string;
  minProfit: number | string;
  minDemand: number | string;
  minRoi: number | string;
  maxCost: number | string;
  maxListings: number | string;
  maxStockDays: number | string;
  sort: string;
  direction?: "asc" | "desc";
  includeLosses?: boolean;
  hideSpikes?: boolean;
  hideAllianceVendors?: boolean;
  hideLimitedStock?: boolean;
  ignoredIds?: ReadonlySet<number>;
}

export function filterAndSort(items: OpportunityItem[], state: OpportunityFilterState): OpportunityItem[] {
  const query = (state.query || "").trim().toLowerCase();
  const minProfit = Math.max(0, Number(state.minProfit) || 0) * 10000;
  const minDemand = Math.max(0, Number(state.minDemand) || 0);
  const minRoi = Math.max(0, Number(state.minRoi) || 0);
  const maxCost = Number(state.maxCost) > 0 ? Number(state.maxCost) * 10000 : Infinity;
  const maxListings = Number(state.maxListings) > 0 ? Number(state.maxListings) : Infinity;
  const maxStockDays = Number(state.maxStockDays) > 0 ? Number(state.maxStockDays) : Infinity;

  const filtered = items.filter(
    item =>
      (!state.ignoredIds || !state.ignoredIds.has(item.id)) &&
      (!state.hideSpikes || item.anomaly.level !== "spike") &&
      (!state.hideAllianceVendors || !item.allianceOnlyVendor) &&
      (!state.hideLimitedStock || !item.limitedStock) &&
      (state.category === "all" || item.category === state.category) &&
      (!query || item.name.toLowerCase().includes(query) || String(item.id).includes(query)) &&
      ((state.includeLosses && minProfit === 0) || (item.profit !== null && item.profit >= minProfit)) &&
      ((state.includeLosses && minRoi === 0) || (item.roi !== null && item.roi * 100 >= minRoi)) &&
      item.demand >= minDemand &&
      item.cost <= maxCost &&
      item.qty <= maxListings &&
      (maxStockDays === Infinity ||
        (item.stockDays !== null && Number.isFinite(item.stockDays) && item.stockDays <= maxStockDays))
  );

  const validSorts = ["name", "potential", "profit", "demand", "roi", "cost", "floor", "qty", "stockDays"] as const;
  const sortKey = (validSorts as readonly string[]).includes(state.sort)
    ? (state.sort as (typeof validSorts)[number])
    : "potential";
  const direction =
    state.direction === "asc"
      ? 1
      : state.direction === "desc"
        ? -1
        : ["name", "cost", "qty", "stockDays"].includes(sortKey)
          ? 1
          : -1;

  filtered.sort((a, b) => {
    const left = a[sortKey];
    const right = b[sortKey];
    if (left == null) return right == null ? a.name.localeCompare(b.name) : 1;
    if (right == null) return -1;
    const compared =
      sortKey === "name" ? String(left).localeCompare(String(right)) : Number(left) - Number(right);
    return compared * direction || b.demand - a.demand || a.name.localeCompare(b.name);
  });

  return filtered;
}

export interface TradeFilterState {
  query?: string;
  category?: string;
  minSales?: number | string;
  minProfit?: number | string;
  maxCost?: number | string;
  maxStockDays?: number | string;
  sort?: string;
  direction?: "asc" | "desc";
  hideSpikes?: boolean;
  hideAllianceVendors?: boolean;
  hideLimitedStock?: boolean;
  ignoredIds?: ReadonlySet<number>;
}

export function tradePicks(items: OpportunityItem[], filters: TradeFilterState = {}): OpportunityItem[] {
  const query = String(filters.query || "").trim().toLowerCase();
  const category = filters.category || "all";
  const minSales =
    filters.minSales === undefined || filters.minSales === ""
      ? FAST_SALE_MIN_DAILY
      : Math.max(0, Number(filters.minSales) || 0);
  const minProfit =
    filters.minProfit === undefined || filters.minProfit === ""
      ? FAST_SALE_MIN_PROFIT
      : Math.max(0, (Number(filters.minProfit) || 0) * 10000);
  const maxCost = Number(filters.maxCost) > 0 ? Number(filters.maxCost) * 10000 : Infinity;
  const maxStockDays =
    filters.maxStockDays === undefined || filters.maxStockDays === ""
      ? FAST_SALE_MAX_STOCK_DAYS
      : Number(filters.maxStockDays) > 0
        ? Number(filters.maxStockDays)
        : Infinity;
  const validSorts = ["demand", "profit", "potential", "stockDays", "roi", "cost", "floor", "name"] as const;
  const sort = (validSorts as readonly string[]).includes(filters.sort || "")
    ? (filters.sort as (typeof validSorts)[number])
    : "demand";
  const defaultDir = ["stockDays", "cost", "name"].includes(sort) ? 1 : -1;
  const direction = filters.direction === "asc" ? 1 : filters.direction === "desc" ? -1 : defaultDir;

  return items
    .filter(
      item =>
        (!filters.ignoredIds || !filters.ignoredIds.has(item.id)) &&
        (filters.hideSpikes === false || item.anomaly.level !== "spike") &&
        (filters.hideAllianceVendors === false || !item.allianceOnlyVendor) &&
        (filters.hideLimitedStock === false || !item.limitedStock) &&
        item.profit !== null &&
        item.profit > 0 &&
        item.demand > 0 &&
        (category === "all" || item.category === category) &&
        (!query || item.name.toLowerCase().includes(query) || String(item.id).includes(query)) &&
        item.demand >= minSales &&
        item.profit >= minProfit &&
        item.cost <= maxCost &&
        item.stockDays !== null &&
        Number.isFinite(item.stockDays) &&
        item.stockDays <= maxStockDays
    )
    .sort((a, b) => {
      const left = a[sort];
      const right = b[sort];
      if (left == null) return right == null ? 0 : 1;
      if (right == null) return -1;
      const compared =
        sort === "name" ? String(left).localeCompare(String(right)) : Number(left) - Number(right);
      return (
        compared * direction ||
        b.demand - a.demand ||
        (b.profit ?? 0) - (a.profit ?? 0) ||
        a.name.localeCompare(b.name)
      );
    });
}

export function buildReverseOpportunities(
  scan: AuctionScan,
  sellbacks: SellbackCatalog | Record<number, [number, string, string]>
): ReverseOpportunityItem[] {
  if (!Array.isArray(scan?.fields) || !Array.isArray(scan?.rows)) {
    throw new Error("Auction feed returned an unexpected format.");
  }
  const indexes = Object.fromEntries(scan.fields.map((field, index) => [field, index]));
  for (const required of ["id", "bkey", "sfx", "minp"]) {
    if (!(required in indexes)) throw new Error(`Auction feed is missing ${required}.`);
  }
  const values = ("values" in sellbacks ? sellbacks.values : sellbacks) as Record<
    number,
    [number, string, string]
  >;
  if (!values || typeof values !== "object") throw new Error("Vendor sellback catalog is unavailable.");

  const categories: Record<string, ReverseCategory> = {
    Armor: "gear",
    Weapon: "gear",
    Recipe: "recipes",
    "Trade Goods": "materials",
    Consumable: "consumables"
  };

  const bestById = new Map<number, ReverseOpportunityItem>();
  for (const row of scan.rows) {
    // Include random-enchant greens (bkey/sfx!) since their NPC vendor sellback equals the base item ID
    const id = Number(row[indexes.id]);
    const data = values[id];
    if (!Array.isArray(data)) continue;
    const [sell, catalogName, itemClass] = data;
    const ah = Number(row[indexes.minp]);
    if (!Number.isSafeInteger(ah) || ah <= 0 || !Number.isSafeInteger(sell) || sell <= ah) continue;
    const scanName = indexes.name === undefined ? "" : String(row[indexes.name] || "");
    const profit = sell - ah;
    const qty = indexes.qty === undefined ? 0 : Number(row[indexes.qty]) || 0;
    const market = indexes.mkt === undefined ? 0 : Number(row[indexes.mkt]) || 0;
    // Umbral's mkt is the average of the cheapest 15% of listed units:
    // If mkt <= sell, >=15% of listed stock is below vendor price ("deep");
    // if mkt > sell, only a thin slice (<15% of stock) is actually below vendor price!
    const depthTier: "deep" | "thin" = market > 0 && market <= sell ? "deep" : "thin";
    const estCheapQty =
      qty <= 0
        ? 1
        : depthTier === "deep"
          ? Math.max(1, Math.min(qty, Math.ceil(qty * 0.25)))
          : Math.max(1, Math.min(qty, Math.min(20, Math.ceil(qty * 0.05))));

    const prev = bestById.get(id);
    if (prev) {
      const mergedQty = prev.qty + qty;
      const bestAh = Math.min(prev.ah, ah);
      const bestProfit = sell - bestAh;
      const mergedCheapQty = (prev.estCheapQty ?? 1) + estCheapQty;
      bestById.set(id, {
        ...prev,
        ah: bestAh,
        profit: bestProfit,
        qty: mergedQty,
        totalProfit: bestProfit * Math.max(1, mergedQty),
        roi: bestProfit / bestAh,
        depthTier: prev.depthTier === "deep" || depthTier === "deep" ? "deep" : "thin",
        estCheapQty: Math.min(mergedQty || 1, mergedCheapQty)
      });
      continue;
    }

    bestById.set(id, {
      id,
      name: scanName && !/^Item #\d+$/.test(scanName) ? scanName : catalogName || `Item #${id}`,
      category: categories[itemClass] || "other",
      itemClass,
      ah,
      sell,
      profit,
      totalProfit: profit * Math.max(1, qty),
      roi: profit / ah,
      icon: indexes.icon === undefined ? "" : String(row[indexes.icon] || ""),
      quality: indexes.q === undefined ? 0 : Number(row[indexes.q]) || 0,
      qty,
      market,
      depthTier,
      estCheapQty,
      source: scan.source || "api"
    });
  }
  return [...bestById.values()];
}

export interface ReverseFilterState {
  query?: string;
  category?: string;
  minProfit?: number | string;
  minRoi?: number | string;
  maxCost?: number | string;
  sort?: string;
  direction?: "asc" | "desc";
  ignoredIds?: ReadonlySet<number>;
}

export function filterReverseOpportunities(
  items: ReverseOpportunityItem[],
  filters: ReverseFilterState = {}
): ReverseOpportunityItem[] {
  const query = String(filters.query || "").trim().toLowerCase();
  const category = filters.category || "all";
  const minProfit = Math.max(1, Number(filters.minProfit) || 0);
  const minRoi = Math.max(0, Number(filters.minRoi) || 0);
  const maxCost = Number(filters.maxCost) > 0 ? Number(filters.maxCost) * 10000 : Infinity;
  const validSorts = ["profit", "totalProfit", "roi", "ah", "sell", "qty", "name"] as const;
  const sort = (validSorts as readonly string[]).includes(filters.sort || "")
    ? (filters.sort as (typeof validSorts)[number])
    : "profit";
  const direction = filters.direction === "asc" ? 1 : -1;

  return items
    .filter(
      item =>
        (!filters.ignoredIds || !filters.ignoredIds.has(item.id)) &&
        (category === "all" || item.category === category) &&
        (!query || item.name.toLowerCase().includes(query) || String(item.id).includes(query)) &&
        item.profit >= minProfit &&
        item.roi * 100 >= minRoi &&
        item.ah <= maxCost
    )
    .sort((a, b) => {
      const compared = sort === "name" ? a.name.localeCompare(b.name) : Number(a[sort]) - Number(b[sort]);
      return compared * direction || b.profit - a.profit || a.name.localeCompare(b.name);
    });
}

interface SingleGoalResult {
  target: number;
  budget: number;
  rows: Omit<GoldGoalRow, "wave">[];
  spent: number;
  profit: number;
  effort: number;
  units: number;
  maxProfit: number;
  shortfall: number;
  reached: boolean;
  candidateCount: number;
  batchLimit: number;
}

function planSingleGoal(
  items: OpportunityItem[],
  {
    targetGold,
    budgetGold = "",
    batchLimit = GOLD_GOAL_BATCH_LIMIT,
    ignoredIds
  }: {
    targetGold?: number | string;
    budgetGold?: number | string | null;
    batchLimit?: number;
    ignoredIds?: ReadonlySet<number>;
  } = {}
): SingleGoalResult {
  const target = Math.max(0, Math.round((Number(targetGold) || 0) * 10000));
  const budget =
    budgetGold === "" || budgetGold == null
      ? Infinity
      : Math.max(0, Math.round((Number(budgetGold) || 0) * 10000));
  const limit = Math.max(
    1,
    Math.min(GOLD_GOAL_BATCH_LIMIT, Math.floor(Number(batchLimit) || GOLD_GOAL_BATCH_LIMIT))
  );

  const candidates = items
    .filter(
      item =>
        GOLD_GOAL_VENDOR_ROUTES[item.id] &&
        (!ignoredIds || !ignoredIds.has(item.id)) &&
        item.demand >= GOLD_GOAL_MIN_DAILY &&
        item.profit !== null &&
        item.profit >= GOLD_GOAL_MIN_PROFIT &&
        item.stockDays !== null &&
        Number.isFinite(item.stockDays) &&
        item.stockDays <= GOLD_GOAL_MAX_STOCK_DAYS &&
        item.cost > 0 &&
        item.cost <= budget &&
        item.floor > 0
    )
    .sort(
      (a, b) =>
        (b.profit ?? 0) * b.demand - (a.profit ?? 0) * a.demand ||
        (b.profit ?? 0) - (a.profit ?? 0) ||
        b.demand - a.demand ||
        a.name.localeCompare(b.name)
    );

  const maxProfit = [...candidates]
    .sort((a, b) => (b.profit ?? 0) - (a.profit ?? 0))
    .slice(0, GOLD_GOAL_MAX_ITEMS)
    .reduce((total, item) => total + (item.profit ?? 0) * limit, 0);

  const empty: SingleGoalResult = {
    target,
    budget,
    rows: [],
    spent: 0,
    profit: 0,
    effort: 0,
    units: 0,
    maxProfit,
    shortfall: target,
    reached: false,
    candidateCount: candidates.length,
    batchLimit: limit
  };
  if (!target || !candidates.length) return empty;

  const bestSingleProfit = Math.max(...candidates.map(item => item.profit ?? 0));
  const minimumItems = Math.min(4, Math.max(1, Math.ceil(target / (bestSingleProfit * limit))));

  const compare = (a: SingleGoalResult, b: SingleGoalResult | null) => {
    if (!b) return -1;
    if (a.reached !== b.reached) return a.reached ? -1 : 1;
    if (!a.reached) return b.profit - a.profit || a.spent - b.spent || a.effort - b.effort;
    return (
      a.effort - b.effort ||
      a.units - b.units ||
      a.spent - b.spent ||
      a.profit - b.profit ||
      a.rows.length - b.rows.length
    );
  };

  const search = (sizes: number[]): SingleGoalResult | null => {
    let best: SingleGoalResult | null = null;
    const visit = (
      start: number,
      size: number,
      rows: { item: OpportunityItem; quantity: number }[],
      spent: number,
      profit: number,
      effort: number,
      units: number
    ) => {
      if (rows.length === size) {
        const attempt: SingleGoalResult = {
          target,
          budget,
          rows: rows.map(({ item, quantity }) => ({
            item,
            route: GOLD_GOAL_VENDOR_ROUTES[item.id],
            quantity,
            spend: item.cost * quantity,
            profit: (item.profit ?? 0) * quantity
          })),
          spent,
          profit,
          effort,
          units,
          maxProfit,
          shortfall: Math.max(0, target - profit),
          reached: profit >= target,
          candidateCount: candidates.length,
          batchLimit: limit
        };
        if (compare(attempt, best) < 0) best = attempt;
        return;
      }
      if (best?.reached && effort > best.effort) return;
      for (let index = start; index <= candidates.length - (size - rows.length); index++) {
        const item = candidates[index];
        const unitProfit = item.profit ?? 0;
        for (let quantity = 1; quantity <= limit && spent + item.cost * quantity <= budget; quantity++) {
          const nextEffort = effort + quantity / item.demand;
          if (best?.reached && nextEffort > best.effort) break;
          visit(
            index + 1,
            size,
            [...rows, { item, quantity }],
            spent + item.cost * quantity,
            profit + unitProfit * quantity,
            nextEffort,
            units + quantity
          );
        }
      }
    };
    for (const size of sizes) visit(0, size, [], 0, 0, 0, 0);
    return best;
  };

  return (
    search([1, 2, 3, 4, 5].filter(size => size >= minimumItems && size <= candidates.length)) ||
    search([3, 2, 1].filter(size => size < minimumItems && size <= candidates.length)) ||
    empty
  );
}

export function planGoldGoal(
  items: OpportunityItem[],
  options: {
    targetGold?: number | string;
    budgetGold?: number | string | null;
    batchLimit?: number;
    ignoredIds?: ReadonlySet<number>;
  } = {}
): GoldGoalPlan {
  const first = planSingleGoal(items, options);
  const withOneWave: GoldGoalPlan = {
    ...first,
    waves: first.rows.length ? [{ rows: first.rows, profit: first.profit, spent: first.spent }] : [],
    rows: first.rows.map(row => ({ ...row, wave: 1 }))
  };
  if (
    !first.target ||
    first.reached ||
    !first.profit ||
    (options.budgetGold !== "" && options.budgetGold != null)
  ) {
    return withOneWave;
  }

  const waves: GoldGoalWave[] = [];
  let remaining = first.target;
  let spent = 0;
  let profit = 0;
  for (let index = 0; index < GOLD_GOAL_MAX_WAVES && remaining > 0; index++) {
    // When remaining exceeds a full wave's maxProfit, the optimal full wave is identical to Wave 1.
    const wave =
      index === 0 || remaining >= first.maxProfit
        ? first
        : planSingleGoal(items, { ...options, targetGold: remaining / 10000 });
    if (!wave.profit) break;
    waves.push({ rows: wave.rows, profit: wave.profit, spent: wave.spent });
    spent += wave.spent;
    profit += wave.profit;
    remaining = Math.max(0, first.target - profit);
  }
  return {
    ...first,
    waves,
    rows: waves.flatMap((wave, index) => wave.rows.map(row => ({ ...row, wave: index + 1 }))),
    spent,
    profit,
    shortfall: remaining,
    reached: remaining === 0
  };
}
