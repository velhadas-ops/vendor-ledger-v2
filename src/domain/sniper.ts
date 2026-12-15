import type { ItemHistorySummary } from "./history.ts";
import { classicAhDeposit24h, stockCoverage } from "./money.ts";
import type { AuctionScan, HouseScans, SellbackCatalog } from "./types.ts";

export type SniperCategory = "weapon" | "armor";
export type SniperTier = "hot" | "watch";

export interface SniperDeal {
  id: number;
  name: string;
  icon: string;
  quality: number;
  itemLevel: number;
  reqLevel: number;
  category: SniperCategory;
  floor: number;
  market: number;
  median: number;
  histMed14d?: number | null;
  targetResale: number;
  netResale: number;
  deposit24h?: number | null;
  estDepositDrag?: number;
  profit: number;
  roi: number;
  discountPct: number;
  change24: number;
  demand: number;
  saleRate: number;
  auctions: number;
  qty: number;
  stockDays: number | null;
  allianceFloor: number | null;
  tier: SniperTier;
  reason: string;
}

export interface SniperFilterState {
  query?: string;
  segment?: "all" | "weapon" | "armor" | "epic" | "rare";
  hotOnly?: boolean;
  minProfitGold?: number | string;
  minDiscountPct?: number | string;
  minSaleRatePct?: number | string;
  maxBuyoutGold?: number | string;
  sort?: "profit" | "discountPct" | "roi" | "demand" | "floor" | "saleRate" | "name";
  direction?: "asc" | "desc";
  ignoredIds?: ReadonlySet<number>;
}

interface AllyRef {
  floor: number;
  median: number;
}

function indexAllianceGear(scan: AuctionScan | null | undefined): Map<number, AllyRef> {
  const map = new Map<number, AllyRef>();
  if (!Array.isArray(scan?.fields) || !Array.isArray(scan?.rows)) return map;
  const idx = Object.fromEntries(scan.fields.map((f, i) => [f, i]));
  if (idx.id === undefined || idx.minp === undefined) return map;

  for (const row of scan.rows) {
    if ((idx.bkey !== undefined && row[idx.bkey]) || (idx.sfx !== undefined && row[idx.sfx])) {
      continue;
    }
    const cls = idx.cls === undefined ? 0 : Number(row[idx.cls]);
    if (cls !== 2 && cls !== 4) continue;
    const id = Number(row[idx.id]);
    const floor = Number(row[idx.minp]);
    if (!Number.isSafeInteger(id) || id <= 0 || !Number.isSafeInteger(floor) || floor <= 0) continue;
    const prev = map.get(id);
    if (prev && prev.floor <= floor) continue;
    map.set(id, {
      floor,
      median: idx.med === undefined ? 0 : Math.max(0, Number(row[idx.med]) || 0)
    });
  }
  return map;
}

export function buildSniperDeals(
  hordeScan: AuctionScan | null | undefined,
  houseScans?: Partial<HouseScans> | null,
  historyMap?: Map<number, ItemHistorySummary> | null,
  sellbacks?: SellbackCatalog | null
): SniperDeal[] {
  if (!Array.isArray(hordeScan?.fields) || !Array.isArray(hordeScan?.rows)) return [];
  const idx = Object.fromEntries(hordeScan.fields.map((f, i) => [f, i]));
  for (const req of ["id", "name", "cls", "minp", "mkt"]) {
    if (!(req in idx)) return [];
  }

  const allyMap = indexAllianceGear(houseScans?.alliance);
  const sellbackValues = sellbacks?.values ?? null;
  const bestById = new Map<number, SniperDeal>();

  for (const row of hordeScan.rows) {
    if ((idx.bkey !== undefined && row[idx.bkey]) || (idx.sfx !== undefined && row[idx.sfx])) {
      continue;
    }
    const cls = Number(row[idx.cls]);
    if (cls !== 2 && cls !== 4) continue; // Weapons (2) & Armor (4)

    const quality = idx.q === undefined ? 1 : Number(row[idx.q]) || 0;
    if (quality < 2) continue; // Skip poor/common vendor trash

    const id = Number(row[idx.id]);
    const floor = Number(row[idx.minp]);
    const market = Number(row[idx.mkt]) || 0;
    const median = idx.med === undefined ? 0 : Number(row[idx.med]) || 0;
    const change24 = idx.chg24 === undefined ? 0 : Number(row[idx.chg24]) || 0;
    const auctions = idx.n === undefined ? 0 : Math.max(0, Number(row[idx.n]) || 0);
    const qty = idx.qty === undefined ? 0 : Math.max(0, Number(row[idx.qty]) || 0);
    const demand = idx.sold_per_day === undefined ? 0 : Math.max(0, Number(row[idx.sold_per_day]) || 0);
    const saleRate = idx.sale_rate === undefined ? 0 : Math.max(0, Number(row[idx.sale_rate]) || 0);

    if (!Number.isSafeInteger(id) || id <= 0 || !Number.isSafeInteger(floor) || floor <= 0 || market <= 0) {
      continue;
    }
    const hist = historyMap?.get(id);
    const histMed14d = hist && hist.daysCovered >= 5 && hist.med14d ? hist.med14d : 0;

    // Require at least 2 active auctions on Horde unless backed by >= 5 days of 14d Horde history
    // (or local Auctionator scan depth where auction count `n` is 0 and qty >= 2).
    const allowLocalDepth = (hordeScan.source === "local" || auctions === 0) && qty >= 2;
    if (auctions < 2 && !allowLocalDepth && histMed14d <= 0) continue;

    // Liquidity gate: steady sales for rares/uncommons; epics move slower but carry larger margins
    const isLiquid =
      (demand >= 0.5 && saleRate >= 0.15) ||
      (quality >= 4 && demand >= 0.12);
    if (!isLiquid) continue;

    const stockDays = stockCoverage(qty, demand);
    // Reject structural falling knives (crashing multi-day prices with heavy inventory)
    if (
      hist &&
      hist.trend7dPct !== null &&
      (hist.trend7dPct <= -55 || (stockDays !== null && stockDays > 6 && hist.trend7dPct <= -30))
    ) {
      continue;
    }

    const ally = allyMap.get(id);
    const allyRef = ally ? (ally.median > 0 ? Math.min(ally.median, Math.round(ally.floor * 1.10)) : ally.floor) : 0;

    // Anti-trap fair value: anchor to true 14-day Horde daily-floor median (1.00×) and Alliance
    // reference (+8% max) so temporary Horde spikes never manufacture fake snipes, while genuine
    // multi-day dips below the 14-day Horde floor are properly surfaced.
    const capWithGuards = (val: number) => {
      let capped = val;
      if (allyRef > 0) capped = Math.min(capped, Math.round(allyRef * 1.08));
      if (histMed14d > 0) capped = Math.min(capped, histMed14d);
      return capped;
    };

    const saneMarket = capWithGuards(market);
    const saneMed = median > 0 ? capWithGuards(median) : 0;
    const saneHist14 = histMed14d > 0 ? capWithGuards(histMed14d) : 0;
    const yesterday =
      change24 <= -15 && change24 > -90
        ? Math.round(floor / (1 + change24 / 100))
        : 0;
    const rawSaneYesterday = yesterday > 0 ? capWithGuards(yesterday) : 0;
    const saneYesterday =
      histMed14d === 0 && allyRef === 0
        ? Math.min(rawSaneYesterday, Math.max(saneMarket, saneMed))
        : rawSaneYesterday;

    const targetResale = Math.max(saneMarket, saneMed, saneHist14, saneYesterday);
    if (targetResale <= floor) continue;

    const netResale = Math.floor((targetResale * 95) / 100);
    // Account for Classic WoW listing deposit lost on expired relists before sale
    // (deposit is refunded when sold, lost only on failed listings: ~(1 - saleRate) / saleRate)
    const unitSellback = sellbackValues?.[id]?.[0] ?? null;
    const deposit24h = classicAhDeposit24h(unitSellback, "horde");
    const expectedFailedListings =
      saleRate > 0 ? Math.min(5, Math.max(0, Math.round((1 - saleRate) / saleRate))) : 2;
    const estDepositDrag = deposit24h ? deposit24h * expectedFailedListings : 0;
    const profit = netResale - floor - estDepositDrag;
    const discountPct = Math.round((1 - floor / targetResale) * 100);
    if (profit < 5_000 || discountPct < 12) continue; // Keep >= 50s net floor in raw pool, UI defaults to >= 1g / >= 15%

    const reasons: string[] = [];
    if (floor <= market * 0.88) {
      reasons.push(`Undercut ${Math.round((1 - floor / market) * 100)}% below wall`);
    }
    if (change24 <= -18) {
      reasons.push(`Dropped ${Math.abs(Math.round(change24))}% in 24h`);
    }
    if (histMed14d > 0 && floor <= histMed14d * 0.85) {
      reasons.push(`${Math.round((1 - floor / histMed14d) * 100)}% below 14d med`);
    }
    if (ally && floor <= ally.floor * 0.82) {
      reasons.push(`${Math.round((1 - floor / ally.floor) * 100)}% below Alliance`);
    }

    const turnoverOkForHot = quality >= 4 || stockDays === null || stockDays <= 10;
    const tier: SniperTier = reasons.length > 0 && turnoverOkForHot ? "hot" : "watch";
    if (!reasons.length) {
      reasons.push(`${discountPct}% below Horde fair value`);
    } else if (!turnoverOkForHot && stockDays !== null) {
      reasons.push(`Slow stock (${stockDays.toFixed(1)}d)`);
    }

    const prev = bestById.get(id);
    if (prev && prev.floor <= floor) continue;

    bestById.set(id, {
      id,
      name: String(row[idx.name] || `Item #${id}`),
      icon: idx.icon === undefined ? "" : String(row[idx.icon] || ""),
      quality,
      itemLevel: idx.ilvl === undefined ? 0 : Number(row[idx.ilvl]) || 0,
      reqLevel: idx.req === undefined ? 0 : Number(row[idx.req]) || 0,
      category: cls === 2 ? "weapon" : "armor",
      floor,
      market,
      median,
      histMed14d: histMed14d > 0 ? histMed14d : null,
      targetResale,
      netResale,
      deposit24h,
      estDepositDrag,
      profit,
      roi: profit / floor,
      discountPct,
      change24,
      demand,
      saleRate,
      auctions,
      qty,
      stockDays,
      allianceFloor: ally?.floor ?? null,
      tier,
      reason: reasons.join(" · ")
    });
  }

  return [...bestById.values()].sort(
    (a, b) =>
      (b.tier === "hot" ? 1 : 0) - (a.tier === "hot" ? 1 : 0) ||
      b.profit - a.profit ||
      b.demand - a.demand
  );
}

export function filterSniperDeals(
  deals: SniperDeal[],
  filters: SniperFilterState = {}
): SniperDeal[] {
  const query = String(filters.query || "").trim().toLowerCase();
  const segment = filters.segment || "all";
  const hotOnly = Boolean(filters.hotOnly);
  const minProfit = Math.max(0, Number(filters.minProfitGold) || 0) * 10000;
  const minDiscount = Math.max(0, Number(filters.minDiscountPct) || 0);
  const minSaleRate = Math.max(0, Number(filters.minSaleRatePct) || 0) / 100;
  const maxBuyout =
    Number(filters.maxBuyoutGold) > 0 ? Number(filters.maxBuyoutGold) * 10000 : Infinity;

  const sort = filters.sort || "profit";
  const dir =
    filters.direction === "asc"
      ? 1
      : filters.direction === "desc"
        ? -1
        : sort === "floor" || sort === "name"
          ? 1
          : -1;

  return deals
    .filter(item => {
      if (filters.ignoredIds?.has(item.id)) return false;
      if (hotOnly && item.tier !== "hot") return false;
      if (segment === "weapon" && item.category !== "weapon") return false;
      if (segment === "armor" && item.category !== "armor") return false;
      if (segment === "epic" && item.quality < 4) return false;
      if (segment === "rare" && item.quality !== 3) return false;
      if (query && !item.name.toLowerCase().includes(query) && !String(item.id).includes(query)) {
        return false;
      }
      if (item.profit < minProfit) return false;
      if (item.discountPct < minDiscount) return false;
      // Allow Epics (q >= 4) through even if saleRate is lower than rare gear floor
      if (minSaleRate > 0 && item.quality < 4 && item.saleRate < minSaleRate) return false;
      if (item.floor > maxBuyout) return false;
      return true;
    })
    .sort((a, b) => {
      const cmp =
        sort === "name"
          ? a.name.localeCompare(b.name) * dir
          : (Number(a[sort]) - Number(b[sort])) * dir;
      return cmp || b.profit - a.profit || a.name.localeCompare(b.name);
    });
}
