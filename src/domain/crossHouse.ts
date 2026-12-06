import { categoryOf } from "./opportunities.ts";
import { stockCoverage } from "./money.ts";
import type { AuctionScan, CrossHouseDeal, HouseKey, HouseScans } from "./types.ts";

export const CROSS_HOUSES: Readonly<Record<HouseKey, string>> = Object.freeze({
  alliance: "Alliance",
  horde: "Horde",
  neutral: "Blackwater"
});

export const CROSS_ROUTES: readonly [HouseKey, HouseKey][] = Object.freeze([
  ["horde", "neutral"],
  ["neutral", "horde"],
  ["alliance", "neutral"],
  ["neutral", "alliance"]
]);

export function assertAlignedHouseSnapshots(scans: Partial<HouseScans> | null | undefined): void {
  const timestamps = (["alliance", "horde", "neutral"] as const).map(house => Number(scans?.[house]?.ts));
  if (timestamps.some(timestamp => !Number.isSafeInteger(timestamp) || timestamp <= 0)) {
    throw new Error("An auction house is missing a valid snapshot time.");
  }
  if (new Set(timestamps).size !== 1) {
    throw new Error("Auction houses are from different snapshot hours. Refresh after the next market update.");
  }
}

interface PlainMarketItem {
  id: number;
  name: string;
  floor: number;
  qty: number;
  demand: number;
  icon: string;
  quality: number;
}

function plainItems(scan: AuctionScan | undefined): Map<number, PlainMarketItem> {
  if (!Array.isArray(scan?.fields) || !Array.isArray(scan?.rows)) {
    throw new Error("An auction house returned an unexpected format.");
  }
  const index = Object.fromEntries(scan.fields.map((field, position) => [field, position]));
  for (const field of ["id", "bkey", "sfx", "name", "cls", "minp", "qty", "sold_per_day"]) {
    if (!(field in index)) throw new Error(`An auction house is missing ${field}.`);
  }
  const items = new Map<number, PlainMarketItem>();
  for (const row of scan.rows) {
    if (row[index.bkey] || row[index.sfx] || [2, 4].includes(Number(row[index.cls]))) continue;
    const id = Number(row[index.id]);
    const floor = Number(row[index.minp]);
    if (!Number.isSafeInteger(id) || id <= 0 || !Number.isSafeInteger(floor) || floor <= 0) continue;
    const previous = items.get(id);
    if (previous && previous.floor <= floor) continue;
    items.set(id, {
      id,
      name: String(row[index.name] || `Item #${id}`),
      floor,
      qty: Math.max(0, Number(row[index.qty]) || 0),
      demand: Math.max(0, Number(row[index.sold_per_day]) || 0),
      icon: index.icon === undefined ? "" : String(row[index.icon] || ""),
      quality: index.q === undefined ? 0 : Number(row[index.q]) || 0
    });
  }
  return items;
}

export function buildCrossHouseDeals(scans: Partial<HouseScans>): CrossHouseDeal[] {
  assertAlignedHouseSnapshots(scans);
  const markets: Record<HouseKey, Map<number, PlainMarketItem>> = {
    alliance: plainItems(scans.alliance),
    horde: plainItems(scans.horde),
    neutral: plainItems(scans.neutral)
  };
  const ids = new Set<number>([
    ...markets.alliance.keys(),
    ...markets.horde.keys(),
    ...markets.neutral.keys()
  ]);

  const deals: CrossHouseDeal[] = [];
  for (const id of ids) {
    const prices: Record<HouseKey, number | null> = {
      alliance: markets.alliance.get(id)?.floor ?? null,
      horde: markets.horde.get(id)?.floor ?? null,
      neutral: markets.neutral.get(id)?.floor ?? null
    };
    for (const [buyHouse, sellHouse] of CROSS_ROUTES) {
      const buyItem = markets[buyHouse].get(id);
      const sellItem = markets[sellHouse].get(id);
      if (!buyItem || !sellItem) continue;
      const cutPercent = sellHouse === "neutral" ? 15 : 5;
      const resaleAfterCut = Math.floor((sellItem.floor * (100 - cutPercent)) / 100);
      const profit = resaleAfterCut - buyItem.floor;
      if (profit <= 0) continue;
      const demand = sellItem.demand;
      deals.push({
        id,
        name: sellItem.name || buyItem.name,
        category: categoryOf(sellItem.name || buyItem.name),
        icon: sellItem.icon || buyItem.icon,
        quality: sellItem.quality || buyItem.quality,
        buyHouse,
        sellHouse,
        buy: buyItem.floor,
        resale: sellItem.floor,
        resaleAfterCut,
        cutPercent,
        profit,
        roi: profit / buyItem.floor,
        demand,
        stockQty: sellItem.qty,
        stockDays: stockCoverage(sellItem.qty, demand),
        prices
      });
    }
  }
  return deals;
}

export interface CrossHouseFilterState {
  query?: string;
  route?: string;
  minProfit?: number | string;
  minRoi?: number | string;
  minDaily?: number | string;
  maxStockDays?: number | string;
  sort?: string;
  direction?: "asc" | "desc";
  ignoredIds?: ReadonlySet<number>;
}

export function filterCrossHouseDeals(
  deals: CrossHouseDeal[],
  filters: CrossHouseFilterState = {}
): CrossHouseDeal[] {
  const query = String(filters.query || "").trim().toLowerCase();
  const route = filters.route || "all";
  const minProfit = Math.max(0, Number(filters.minProfit) || 0) * 10000;
  const minRoi = Math.max(0, Number(filters.minRoi) || 0);
  const minDaily = Math.max(0, Number(filters.minDaily) || 0);
  const maxStockDays = Number(filters.maxStockDays) > 0 ? Number(filters.maxStockDays) : Infinity;

  const validSorts = [
    "profit",
    "roi",
    "demand",
    "stockDays",
    "name",
    "route",
    "alliance",
    "horde",
    "neutral"
  ] as const;
  const sort = (validSorts as readonly string[]).includes(filters.sort || "")
    ? (filters.sort as (typeof validSorts)[number])
    : "profit";
  const direction =
    filters.direction === "asc" || filters.direction === "desc"
      ? filters.direction
      : ["name", "route", "stockDays", "alliance", "horde", "neutral"].includes(sort)
        ? "asc"
        : "desc";

  const sortValue = (item: CrossHouseDeal): string | number | null => {
    if (sort === "route") return `${item.buyHouse}-${item.sellHouse}`;
    if (sort === "alliance" || sort === "horde" || sort === "neutral") return item.prices[sort];
    return item[sort];
  };

  return deals
    .filter(
      item =>
        (!filters.ignoredIds || !filters.ignoredIds.has(item.id)) &&
        (route === "all" ||
          (route === "horde" && (item.buyHouse === "horde" || item.sellHouse === "horde")) ||
          `${item.buyHouse}-${item.sellHouse}` === route) &&
        (!query || item.name.toLowerCase().includes(query) || String(item.id).includes(query)) &&
        item.profit >= minProfit &&
        item.roi * 100 >= minRoi &&
        item.demand >= minDaily &&
        (maxStockDays === Infinity || (item.stockDays !== null && item.stockDays <= maxStockDays))
    )
    .sort((a, b) => {
      const left = sortValue(a);
      const right = sortValue(b);
      if (left === null || left === undefined) return right === null || right === undefined ? 0 : 1;
      if (right === null || right === undefined) return -1;
      const compared = typeof left === "string" ? left.localeCompare(String(right)) : left - Number(right);
      return (
        (direction === "asc" ? compared : -compared) ||
        b.profit - a.profit ||
        a.name.localeCompare(b.name) ||
        a.buyHouse.localeCompare(b.buyHouse)
      );
    });
}
