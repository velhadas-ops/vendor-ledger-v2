import { categoryOf } from "./opportunities.ts";
import { computeHouseActivity, type HouseActivityMetrics, type ItemHistorySummary } from "./history.ts";
import { classicAhDeposit24h, copper, stockCoverage } from "./money.ts";
import type {
  AuctionScan,
  CrossHouseDeal,
  CrossHouseSellability,
  HouseKey,
  HouseScans,
  SellbackCatalog
} from "./types.ts";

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
  auctions: number;
  market: number | null;
  saleRate: number | null;
  avgSale: number | null;
  icon: string;
  quality: number;
  isGear: boolean;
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
    if (row[index.bkey] || row[index.sfx]) continue;
    const cls = Number(row[index.cls]);
    const isGear = cls === 2 || cls === 4;
    const quality = index.q === undefined ? 0 : Number(row[index.q]) || 0;
    // Allow fixed-stat Rare (q=3) & Epic (q=4) non-suffixed Weapons/Armor (e.g. Flurry Axe, Shadowcraft Belt)
    // while still skipping white/green random gear that lacks consistent cross-house pricing.
    if (isGear && quality < 3) continue;
    const id = Number(row[index.id]);
    const floor = Number(row[index.minp]);
    if (!Number.isSafeInteger(id) || id <= 0 || !Number.isSafeInteger(floor) || floor <= 0) continue;
    const previous = items.get(id);
    if (previous && previous.floor <= floor) continue;
    const rawMkt = index.mkt === undefined ? NaN : Number(row[index.mkt]);
    const rawSaleRate =
      index.sale_rate === undefined || row[index.sale_rate] == null
        ? NaN
        : Number(row[index.sale_rate]);
    const rawAvgSale = index.avg_sale === undefined ? NaN : Number(row[index.avg_sale]);
    items.set(id, {
      id,
      name: String(row[index.name] || `Item #${id}`),
      floor,
      qty: Math.max(0, Number(row[index.qty]) || 0),
      demand: Math.max(0, Number(row[index.sold_per_day]) || 0),
      auctions: index.n === undefined ? 0 : Math.max(0, Number(row[index.n]) || 0),
      market: Number.isFinite(rawMkt) && rawMkt > 0 ? Math.round(rawMkt) : null,
      saleRate: Number.isFinite(rawSaleRate) && rawSaleRate >= 0 ? rawSaleRate : null,
      avgSale: Number.isFinite(rawAvgSale) && rawAvgSale > 0 ? Math.round(rawAvgSale) : null,
      icon: index.icon === undefined ? "" : String(row[index.icon] || ""),
      quality,
      isGear
    });
  }
  return items;
}

interface SellabilityResult {
  otherFactionHouse: HouseKey | null;
  otherFactionFloor: number | null;
  buyerSavings: number | null;
  sellability: CrossHouseSellability;
  sellabilityReason: string;
}

export function evaluateCrossHouseSellability(
  buyHouse: HouseKey,
  sellHouse: HouseKey,
  sellItem: PlainMarketItem,
  prices: Record<HouseKey, number | null>,
  hordeMed14d?: number | null,
  bwMed14d?: number | null,
  bwActivity?: HouseActivityMetrics | null,
  buyFloor?: number | null,
  deposit24h?: number | null
): SellabilityResult {
  const salePct = sellItem.saleRate !== null ? `${Math.round(sellItem.saleRate * 100)}% sell rate` : null;
  const cutPct = sellHouse === "neutral" ? 15 : 5;
  const dealProfit =
    buyFloor && buyFloor > 0 ? Math.floor((sellItem.floor * (100 - cutPct)) / 100) - buyFloor : null;

  if (sellHouse === "neutral") {
    const otherFactionHouse: HouseKey = buyHouse === "horde" ? "alliance" : "horde";
    const otherName = CROSS_HOUSES[otherFactionHouse];
    const otherFloor = prices[otherFactionHouse];
    const buyerSavings = otherFloor !== null ? otherFloor - sellItem.floor : null;

    // Ghost / phantom trap checks (why Horde -> Blackwater listings sit unsold forever)
    if (otherFloor !== null && sellItem.floor > otherFloor * 1.05) {
      return {
        otherFactionHouse,
        otherFactionFloor: otherFloor,
        buyerSavings,
        sellability: "ghost",
        sellabilityReason: `Cheaper on ${otherName} AH (${copper(otherFloor)}) — buyers won't pay more on Blackwater`
      };
    }
    if (bwMed14d && bwMed14d > 0 && sellItem.floor >= Math.round(bwMed14d * 1.85)) {
      return {
        otherFactionHouse,
        otherFactionFloor: otherFloor,
        buyerSavings,
        sellability: "ghost",
        sellabilityReason: `BW 14d spike wall (${(sellItem.floor / bwMed14d).toFixed(1)}× above BW 14d med ${copper(bwMed14d)})`
      };
    }
    if (
      bwMed14d &&
      bwMed14d > 0 &&
      buyFloor &&
      buyFloor > 0 &&
      sellItem.floor >= Math.round(bwMed14d * 1.25) &&
      Math.floor(bwMed14d * 0.85) <= buyFloor
    ) {
      return {
        otherFactionHouse,
        otherFactionFloor: otherFloor,
        buyerSavings,
        sellability: "ghost",
        sellabilityReason: `BW reset trap — BW 14d med (${copper(bwMed14d)}) loses gold after 15% cut vs ${copper(buyFloor)} buy`
      };
    }
    if (deposit24h && dealProfit !== null && deposit24h >= dealProfit) {
      return {
        otherFactionHouse,
        otherFactionFloor: otherFloor,
        buyerSavings,
        sellability: "ghost",
        sellabilityReason: `Deposit trap — 1× 24h BW deposit (${copper(deposit24h)}) exceeds profit (${copper(dealProfit)})`
      };
    }
    if (bwActivity && bwActivity.tier === "dead") {
      return {
        otherFactionHouse,
        otherFactionFloor: otherFloor,
        buyerSavings,
        sellability: "ghost",
        sellabilityReason: `Dead on BW (${bwActivity.label}) — shared region volume hides zero BW buyers`
      };
    }
    if (sellItem.market !== null && sellItem.floor > sellItem.market * 2.2) {
      return {
        otherFactionHouse,
        otherFactionFloor: otherFloor,
        buyerSavings,
        sellability: "ghost",
        sellabilityReason: `Spiked ${(sellItem.floor / sellItem.market).toFixed(1)}× above Blackwater market (${copper(sellItem.market)})`
      };
    }
    if (sellItem.auctions > 0 && sellItem.auctions < 2 && sellItem.demand < 10) {
      return {
        otherFactionHouse,
        otherFactionFloor: otherFloor,
        buyerSavings,
        sellability: "ghost",
        sellabilityReason: `Lone Blackwater listing (1 auction) with slow demand (${sellItem.demand.toFixed(1)}/d)`
      };
    }

    // Verified real-buyer Blackwater demand (requires real BW 14d activity when BW history is loaded)
    const hasBuyerIncentive = otherFloor === null || sellItem.floor <= otherFloor * 1.02;
    const hasDepth = sellItem.auctions >= 3;
    const hasVelocity = sellItem.demand >= 8 && (sellItem.saleRate === null || sellItem.saleRate >= 0.35);
    const priceSane = sellItem.market === null || sellItem.floor <= sellItem.market * 1.6;
    const bwActiveOk = !bwActivity || bwActivity.tier === "active";
    const depositSafe = !deposit24h || dealProfit === null || deposit24h < Math.round(dealProfit * 0.5);

    if (hasBuyerIncentive && hasDepth && hasVelocity && priceSane && bwActiveOk && depositSafe) {
      let reason: string;
      const bwTag = bwActivity ? ` · BW ${bwActivity.avgDailyDrop14d.toFixed(1)}/d churn` : "";
      if (otherFloor === null) {
        reason = `Unlisted on ${otherName} AH · ${sellItem.auctions} BW listings${bwTag}`;
      } else if (sellItem.floor < Math.floor(otherFloor * 0.95)) {
        reason = `${otherName} saves ${copper(otherFloor - sellItem.floor)} (goblin relist margin) · ${sellItem.auctions} BW listings${bwTag}`;
      } else if (buyerSavings !== null && buyerSavings > 0) {
        reason = `${otherName} saves ${copper(buyerSavings)} vs ${otherName} AH · ${sellItem.auctions} BW listings${bwTag}`;
      } else {
        reason = `Matches ${otherName} AH floor · ${sellItem.auctions} BW listings${bwTag}`;
      }
      return {
        otherFactionHouse,
        otherFactionFloor: otherFloor,
        buyerSavings,
        sellability: "verified",
        sellabilityReason: reason
      };
    }

    // Speculative / thin neutral trade (real price ceiling, but weak depth, BW turnover, or steep deposit)
    let reason: string;
    if (!depositSafe && deposit24h && dealProfit !== null) {
      reason = `High 3× BW deposit (${copper(deposit24h)}/24h vs ${copper(dealProfit)} profit) — 2 expiries erase gain`;
    } else if (bwActivity && bwActivity.tier === "thin") {
      reason = `Thin BW turnover (${bwActivity.label}) — list 1–2 max & watch 3× deposit`;
    } else if (sellItem.auctions > 0 && sellItem.auctions < 3) {
      reason = `Thin Blackwater depth (${sellItem.auctions} ${sellItem.auctions === 1 ? "listing" : "listings"})`;
    } else if (sellItem.saleRate !== null && sellItem.saleRate < 0.35) {
      reason = `Slow sell-through (${Math.round(sellItem.saleRate * 100)}% sale rate)`;
    } else if (sellItem.demand < 8) {
      reason = `Low regional demand (${sellItem.demand.toFixed(1)}/d)`;
    } else if (sellItem.market !== null && sellItem.floor > sellItem.market * 1.6) {
      reason = `Elevated above Blackwater market (${copper(sellItem.market)})`;
    } else {
      reason = `Narrow discount vs ${otherName} AH — slower Blackwater turnover`;
    }

    return {
      otherFactionHouse,
      otherFactionFloor: otherFloor,
      buyerSavings,
      sellability: "speculative",
      sellabilityReason: reason
    };
  }

  // Selling on a main faction AH (Blackwater -> Horde or Blackwater -> Alliance)
  const destName = CROSS_HOUSES[sellHouse];
  if (
    sellHouse === "horde" &&
    hordeMed14d &&
    hordeMed14d > 0 &&
    sellItem.floor >= Math.round(hordeMed14d * 1.65)
  ) {
    return {
      otherFactionHouse: null,
      otherFactionFloor: null,
      buyerSavings: null,
      sellability: "ghost",
      sellabilityReason: `Horde 14d reset wall (${(sellItem.floor / hordeMed14d).toFixed(1)}× above 14d med ${copper(hordeMed14d)})`
    };
  }
  if (
    sellHouse === "horde" &&
    hordeMed14d &&
    hordeMed14d > 0 &&
    buyFloor &&
    buyFloor > 0 &&
    sellItem.floor >= Math.round(hordeMed14d * 1.1) &&
    Math.floor(hordeMed14d * 0.95) <= buyFloor
  ) {
    return {
      otherFactionHouse: null,
      otherFactionFloor: null,
      buyerSavings: null,
      sellability: "ghost",
      sellabilityReason: `Reset trap — Horde 14d med (${copper(hordeMed14d)}) loses gold vs ${copper(buyFloor)} buy`
    };
  }
  if (deposit24h && dealProfit !== null && deposit24h >= dealProfit) {
    return {
      otherFactionHouse: null,
      otherFactionFloor: null,
      buyerSavings: null,
      sellability: "ghost",
      sellabilityReason: `Deposit trap — 1× 24h deposit (${copper(deposit24h)}) exceeds profit (${copper(dealProfit)})`
    };
  }
  if (sellItem.market !== null && sellItem.floor > sellItem.market * 2.0) {
    return {
      otherFactionHouse: null,
      otherFactionFloor: null,
      buyerSavings: null,
      sellability: "ghost",
      sellabilityReason: `${destName} AH spiked ${(sellItem.floor / sellItem.market).toFixed(1)}× above market (${copper(sellItem.market)})`
    };
  }
  if (sellItem.auctions > 0 && sellItem.auctions < 2 && sellItem.demand < 5) {
    return {
      otherFactionHouse: null,
      otherFactionFloor: null,
      buyerSavings: null,
      sellability: "ghost",
      sellabilityReason: `Thin ${destName} AH (1 listing, ${sellItem.demand.toFixed(1)}/d)`
    };
  }

  const factionVerified = sellItem.isGear
    ? sellItem.demand >= 1 &&
      (sellItem.saleRate === null || sellItem.saleRate >= 0.2) &&
      sellItem.auctions >= 3 &&
      (sellItem.market === null || sellItem.floor <= sellItem.market * 1.6)
    : sellItem.demand >= 5 &&
      (sellItem.saleRate === null || sellItem.saleRate >= 0.3) &&
      sellItem.auctions >= 3 &&
      (sellItem.market === null || sellItem.floor <= sellItem.market * 1.6);

  if (factionVerified) {
    return {
      otherFactionHouse: null,
      otherFactionFloor: null,
      buyerSavings: null,
      sellability: "verified",
      sellabilityReason: `Liquid on ${destName} AH · ${sellItem.auctions} listings${salePct ? ` · ${salePct}` : ""}`
    };
  }

  const reason =
    sellItem.auctions > 0 && sellItem.auctions < 3
      ? `Thin ${destName} depth (${sellItem.auctions} ${sellItem.auctions === 1 ? "listing" : "listings"})`
      : sellItem.saleRate !== null && sellItem.saleRate < 0.30
        ? `Lower sell-through (${Math.round(sellItem.saleRate * 100)}% sale rate)`
        : sellItem.demand < 5
          ? `Low demand on ${destName} AH (${sellItem.demand.toFixed(1)}/d)`
          : `Slightly above normal ${destName} market value`;

  return {
    otherFactionHouse: null,
    otherFactionFloor: null,
    buyerSavings: null,
    sellability: "speculative",
    sellabilityReason: reason
  };
}

export function buildCrossHouseDeals(
  scans: Partial<HouseScans>,
  options: {
    historyMap?: Map<number, ItemHistorySummary> | null;
    bwHistoryMap?: Map<number, ItemHistorySummary> | null;
    sellbacks?: SellbackCatalog | null;
  } = {}
): CrossHouseDeal[] {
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
  const sellbackValues = options.sellbacks?.values || null;
  const hasBwHistory = Boolean(options.bwHistoryMap && options.bwHistoryMap.size > 0);

  const deals: CrossHouseDeal[] = [];
  for (const id of ids) {
    const prices: Record<HouseKey, number | null> = {
      alliance: markets.alliance.get(id)?.floor ?? null,
      horde: markets.horde.get(id)?.floor ?? null,
      neutral: markets.neutral.get(id)?.floor ?? null
    };
    const hist = options.historyMap?.get(id);
    const hordeMed14d = hist && hist.daysCovered >= 4 ? hist.med14d : null;
    const bwHist = options.bwHistoryMap?.get(id);
    const bwMed14d = bwHist && bwHist.daysCovered >= 4 ? bwHist.med14d : null;
    const bwItem = markets.neutral.get(id);
    const bwActivity = hasBwHistory
      ? computeHouseActivity(bwHist, bwItem?.floor ?? null, bwItem?.auctions ?? null)
      : null;
    const unitSellback = sellbackValues?.[id]?.[0] ? Number(sellbackValues[id][0]) : null;
    for (const [buyHouse, sellHouse] of CROSS_ROUTES) {
      const buyItem = markets[buyHouse].get(id);
      const sellItem = markets[sellHouse].get(id);
      if (!buyItem || !sellItem) continue;
      const cutPercent = sellHouse === "neutral" ? 15 : 5;
      const resaleAfterCut = Math.floor((sellItem.floor * (100 - cutPercent)) / 100);
      const profit = resaleAfterCut - buyItem.floor;
      if (profit <= 0) continue;
      const demand = sellItem.demand;
      const deposit24h = classicAhDeposit24h(unitSellback, sellHouse);
      const sellabilityInfo = evaluateCrossHouseSellability(
        buyHouse,
        sellHouse,
        sellItem,
        prices,
        sellHouse === "horde" ? hordeMed14d : null,
        sellHouse === "neutral" ? bwMed14d : null,
        sellHouse === "neutral" ? bwActivity : null,
        buyItem.floor,
        deposit24h
      );
      deals.push({
        id,
        name: sellItem.name || buyItem.name,
        category: categoryOf(sellItem.name || buyItem.name),
        isGear: buyItem.isGear || sellItem.isGear,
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
        buyQty: buyItem.qty,
        buyAuctions: buyItem.auctions,
        sellAuctions: sellItem.auctions,
        saleRate: sellItem.saleRate,
        market: sellItem.market,
        avgSale: sellItem.avgSale,
        deposit24h,
        med14d: hordeMed14d,
        bwMed14d,
        bwActivityTier: bwActivity?.tier ?? null,
        bwDailyChurn: bwActivity?.avgDailyDrop14d ?? null,
        bwDaysListed14d: bwActivity?.daysListed14d ?? null,
        ...sellabilityInfo,
        prices
      });
    }
  }
  return deals;
}

export interface CrossHouseFilterState {
  query?: string;
  route?: string;
  itemKind?: "all" | "commodity" | "gear";
  minProfit?: number | string;
  minRoi?: number | string;
  minDaily?: number | string;
  maxStockDays?: number | string;
  hideGhostListings?: boolean;
  verifiedOnly?: boolean;
  sort?: string;
  direction?: "asc" | "desc";
  ignoredIds?: ReadonlySet<number>;
}

const SELLABILITY_RANK: Record<CrossHouseSellability, number> = {
  verified: 3,
  speculative: 2,
  ghost: 1
};

export function filterCrossHouseDeals(
  deals: CrossHouseDeal[],
  filters: CrossHouseFilterState = {}
): CrossHouseDeal[] {
  const query = String(filters.query || "").trim().toLowerCase();
  const route = filters.route || "all";
  const itemKind = filters.itemKind || "all";
  const minProfit = Math.max(0, Number(filters.minProfit) || 0) * 10000;
  const minRoi = Math.max(0, Number(filters.minRoi) || 0);
  const minDaily = Math.max(0, Number(filters.minDaily) || 0);
  const maxStockDays = Number(filters.maxStockDays) > 0 ? Number(filters.maxStockDays) : Infinity;
  const hideGhostListings = Boolean(filters.hideGhostListings);
  const verifiedOnly = Boolean(filters.verifiedOnly);

  const validSorts = [
    "profit",
    "roi",
    "demand",
    "stockDays",
    "sellability",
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
    if (sort === "sellability") return SELLABILITY_RANK[item.sellability];
    if (sort === "alliance" || sort === "horde" || sort === "neutral") return item.prices[sort];
    return item[sort];
  };

  return deals
    .filter(
      item =>
        (!filters.ignoredIds || !filters.ignoredIds.has(item.id)) &&
        (!hideGhostListings || item.sellability !== "ghost") &&
        (!verifiedOnly || item.sellability === "verified") &&
        (itemKind === "all" || (itemKind === "gear" ? Boolean(item.isGear) : !item.isGear)) &&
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
        SELLABILITY_RANK[b.sellability] - SELLABILITY_RANK[a.sellability] ||
        b.profit - a.profit ||
        a.name.localeCompare(b.name) ||
        a.buyHouse.localeCompare(b.buyHouse)
      );
    });
}
