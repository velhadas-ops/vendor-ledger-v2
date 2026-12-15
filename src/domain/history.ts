import { copper, stockCoverage } from "./money.ts";
import { isLikelyAllianceOnlyVendor } from "./vendorWaypoints.ts";
import type { AuctionScan, HouseKey, HouseScans, VendorCatalog } from "./types.ts";

const API = "https://umbralmarket.com/api/forever/v1";

export interface BulkHistoryFeed {
  days: number[];
  fields: string[];
  items: Record<string, (number[] | null)[]>;
  house?: number;
  region?: string;
}

export interface HourlyHistoryFeed {
  fields: string[];
  points: number[][];
  res: "1h" | "1d";
}

export interface HistoryPoint {
  ts: number; // unix seconds
  minp: number;
  mkt: number;
  med: number;
  qty: number;
}

export type HouseActivityTier = "active" | "thin" | "dead";

export interface HouseActivityMetrics {
  tier: HouseActivityTier;
  daysListed14d: number;
  avgDailyDrop14d: number;
  avgQty14d: number;
  priceChanges14d: number;
  estDailyGoldCopper: number;
  label: string;
}

export interface ItemHistorySummary {
  id: number;
  points: HistoryPoint[];
  daysCovered: number;
  daysListed14d: number;
  avgDailyDrop14d: number;
  priceChanges14d: number;
  avg7d: number | null;
  med14d: number | null;
  med30d: number | null;
  low14d: number | null;
  high14d: number | null;
  low30d: number | null;
  high30d: number | null;
  trend7dPct: number | null;
  supplyTrend7dPct: number | null;
  avgQty7d: number;
  avgQty14d: number;
}

export interface HistoricalDipDeal {
  id: number;
  name: string;
  icon: string;
  quality: number;
  itemClass: number;
  category: "trade-goods" | "consumable" | "recipe" | "other";
  floor: number;
  med14d: number;
  med30d: number | null;
  low14d: number | null;
  high14d: number | null;
  discountVs14dPct: number;
  isAt14dLow: boolean;
  estProfit: number; // floor(med14d * 0.95) - floor
  roi: number;
  qty: number;
  demand: number;
  saleRate: number;
  stockDays: number | null;
  change24: number;
  trend7dPct: number | null;
  bhFloor: number | null;
  allianceFloor: number | null;
  history: ItemHistorySummary;
}

export interface HistoricalDipFilterState {
  category?: "all" | HistoricalDipDeal["category"];
  minDiscountPct?: number | string;
  minProfitSilver?: number | string;
  minDaily?: number | string;
  maxBuyGold?: number | string;
  query?: string;
  sort?: "profit" | "discount" | "roi" | "demand" | "floor";
  direction?: "asc" | "desc";
  ignoredIds?: ReadonlySet<number>;
}

function medianOf(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

function meanOf(values: number[]): number | null {
  if (!values.length) return null;
  return Math.round(values.reduce((s, v) => s + v, 0) / values.length);
}

/**
 * Parses Umbral Market's bulk daily `/history?region=eu&house=X` payload into a fast O(1) map
 * of 7d/14d/30d price medians, lows, highs, supply drain trends, and full archived chart points.
 */
export function buildHistoryMap(feed: BulkHistoryFeed | null | undefined): Map<number, ItemHistorySummary> {
  const out = new Map<number, ItemHistorySummary>();
  if (!feed || !Array.isArray(feed.days) || !feed.days.length || !feed.items) return out;

  const days = feed.days;
  const fields = Array.isArray(feed.fields) ? feed.fields : ["minp", "mkt", "med", "qty"];
  const iMinp = fields.indexOf("minp");
  const iMkt = fields.indexOf("mkt");
  const iMed = fields.indexOf("med");
  const iQty = fields.indexOf("qty");
  if (iMinp < 0) return out;

  const latestDayTs = days[days.length - 1];
  const cutoff7d = latestDayTs - (6 * 86_400 + 3_600);
  const cutoff14d = latestDayTs - (13 * 86_400 + 3_600);
  const cutoff30d = latestDayTs - (29 * 86_400 + 3_600);
  const startIdx30 = Math.max(0, days.length - 30);

  for (const [idStr, series] of Object.entries(feed.items)) {
    const id = Number(idStr);
    if (!Number.isSafeInteger(id) || id <= 0 || !Array.isArray(series)) continue;

    // Preserve ALL available days on `points` so the chart's "All" tab shows full archived history,
    // while slicing the last 30 feed days for all 7d/14d/30d rolling metrics so calculations stay exact.
    const points: HistoryPoint[] = [];
    const last30: HistoryPoint[] = [];
    for (let i = 0; i < Math.min(days.length, series.length); i++) {
      const entry = series[i];
      if (!Array.isArray(entry)) continue;
      const minp = Number(entry[iMinp]);
      if (!Number.isFinite(minp) || minp <= 0) continue;
      const rawMkt = iMkt >= 0 && entry[iMkt] != null ? Number(entry[iMkt]) : NaN;
      const mkt = Number.isFinite(rawMkt) && rawMkt > 0 ? rawMkt : minp;
      const rawMed = iMed >= 0 && entry[iMed] != null ? Number(entry[iMed]) : NaN;
      const med = Number.isFinite(rawMed) && rawMed > 0 ? rawMed : mkt;
      const rawQty = iQty >= 0 && entry[iQty] != null ? Number(entry[iQty]) : 0;
      const qty = Number.isFinite(rawQty) ? Math.max(0, rawQty) : 0;
      const pt: HistoryPoint = { ts: days[i], minp, mkt, med, qty };
      points.push(pt);
      if (i >= startIdx30 && pt.ts >= cutoff30d) last30.push(pt);
    }

    if (!points.length) continue;

    const last7 = last30.filter(p => p.ts >= cutoff7d);
    const last14 = last30.filter(p => p.ts >= cutoff14d);
    const minp7 = last7.map(p => p.minp);
    const minp14 = last14.map(p => p.minp);
    const minp30 = last30.map(p => p.minp);

    // Exclude today (last point) from prior baseline when we have >= 4 days so a 1-day spike doesn't pollute med14d
    const baseline14 = minp14.length >= 4 ? minp14.slice(0, -1) : minp14;
    const baseline30 = minp30.length >= 6 ? minp30.slice(0, -1) : minp30;

    const avg7d = meanOf(minp7);
    const med14d = medianOf(baseline14);
    const med30d = medianOf(baseline30);
    const low14d = minp14.length ? Math.min(...minp14) : null;
    const high14d = minp14.length ? Math.max(...minp14) : null;
    const low30d = minp30.length ? Math.min(...minp30) : null;
    const high30d = minp30.length ? Math.max(...minp30) : null;

    const first7 = last7[0]?.minp ?? 0;
    const latest = last7[last7.length - 1]?.minp ?? 0;
    const trend7dPct =
      last7.length >= 3 && first7 > 0 ? Math.round(((latest - first7) / first7) * 100) : null;

    const recentQty = meanOf(last7.slice(-3).map(p => p.qty)) ?? 0;
    const priorQty = meanOf(last7.slice(0, Math.max(1, last7.length - 3)).map(p => p.qty)) ?? 0;
    const supplyTrend7dPct =
      last7.length >= 5 && priorQty >= 5 ? Math.round(((recentQty - priorQty) / priorQty) * 100) : null;

    const avgQty7d = meanOf(last7.map(p => p.qty)) ?? 0;
    const avgQty14d = meanOf(last14.map(p => p.qty)) ?? 0;

    // House-specific 14d listing presence & daily inventory churn (negative day-to-day qty drops)
    const tailStart = Math.max(0, days.length - 14);
    let daysListed14d = 0;
    let dropSum = 0;
    let dropIntervals = 0;
    let priceChanges14d = 0;
    let prevQty: number | null = null;
    let prevPrice: number | null = null;
    for (let i = tailStart; i < days.length; i++) {
      const entry = i < series.length ? series[i] : null;
      const valid = Array.isArray(entry) && Number.isFinite(Number(entry[iMinp])) && Number(entry[iMinp]) > 0;
      if (!valid) {
        if (prevQty !== null && prevQty > 0) {
          dropSum += prevQty;
          dropIntervals++;
        }
        prevQty = 0;
        prevPrice = null;
        continue;
      }
      daysListed14d++;
      const p = Number(entry[iMinp]);
      const q = iQty >= 0 && Number.isFinite(Number(entry[iQty])) ? Math.max(0, Number(entry[iQty])) : 0;
      if (prevQty !== null) {
        if (prevQty > q) dropSum += prevQty - q;
        dropIntervals++;
      }
      if (prevPrice !== null && prevPrice > 0 && Math.abs(p - prevPrice) / prevPrice >= 0.02) {
        priceChanges14d++;
      }
      prevQty = q;
      prevPrice = p;
    }
    const avgDailyDrop14d = dropIntervals > 0 ? Math.round((dropSum / dropIntervals) * 10) / 10 : 0;

    out.set(id, {
      id,
      points,
      daysCovered: last30.length,
      daysListed14d,
      avgDailyDrop14d,
      priceChanges14d,
      avg7d,
      med14d,
      med30d,
      low14d,
      high14d,
      low30d,
      high30d,
      trend7dPct,
      supplyTrend7dPct,
      avgQty7d,
      avgQty14d
    });
  }

  return out;
}

/**
 * Classifies true house-specific activity (especially critical on Blackwater neutral AH where
 * Umbral's `sold_per_day` is shared region-wide and does NOT reflect actual BW buyers).
 */
export function computeHouseActivity(
  history: ItemHistorySummary | null | undefined,
  liveFloor?: number | null,
  liveAuctions?: number | null
): HouseActivityMetrics {
  if (!history || history.daysListed14d === 0) {
    return {
      tier: "dead",
      daysListed14d: 0,
      avgDailyDrop14d: 0,
      avgQty14d: 0,
      priceChanges14d: 0,
      estDailyGoldCopper: 0,
      label: "No 14d house history"
    };
  }
  const refPrice = liveFloor && liveFloor > 0 ? liveFloor : history.med14d ?? 0;
  const estDailyGoldCopper = Math.round(history.avgDailyDrop14d * refPrice);
  const auctions = liveAuctions ?? (history.avgQty14d >= 10 ? 4 : history.avgQty14d >= 2 ? 2 : 1);

  let tier: HouseActivityTier = "dead";
  if (
    history.daysListed14d >= 10 &&
    auctions >= 4 &&
    (history.avgDailyDrop14d >= 3 || estDailyGoldCopper >= 250_000)
  ) {
    tier = "active";
  } else if (
    history.daysListed14d >= 6 &&
    auctions >= 2 &&
    (history.avgDailyDrop14d >= 0.8 || estDailyGoldCopper >= 50_000)
  ) {
    tier = "thin";
  }

  const churnStr =
    history.avgDailyDrop14d >= 10
      ? `~${Math.round(history.avgDailyDrop14d)}/d`
      : `~${history.avgDailyDrop14d.toFixed(1)}/d`;

  const label =
    tier === "active"
      ? `Active · ${churnStr} churn (${history.daysListed14d}/14d)`
      : tier === "thin"
        ? `Thin · ${churnStr} churn (${history.daysListed14d}/14d)`
        : `Dead/Ghost · ${churnStr} churn (${history.daysListed14d}/14d)`;

  return {
    tier,
    daysListed14d: history.daysListed14d,
    avgDailyDrop14d: history.avgDailyDrop14d,
    avgQty14d: history.avgQty14d,
    priceChanges14d: history.priceChanges14d,
    estDailyGoldCopper,
    label
  };
}

export interface BwHouseMeta {
  floor: number | null;
  qty: number;
  auctions: number;
  med14d: number | null;
  dailyChurn: number;
  daysListed14d: number;
  tier: HouseActivityTier;
  /** True only when BW has real active turnover AND is not overpriced vs Alliance AH or a 14d spike wall */
  hasRealBuyers: boolean;
  /** True when BW floor is >5% above Alliance AH floor (so Alliance buyers have zero reason to use BW) */
  overpricedVsAlliance: boolean;
  isBwSpikeWall: boolean;
  shortTag: string;
  /** Human-readable BW sell-steadiness verdict for SELLS columns ("Fast", "Steady", "Slow", "No buyers", "Dead", etc.) */
  sellLabel: string;
  sellTone: "fast" | "steady" | "slow" | "dead" | "unlisted";
  reason: string;
}

/**
 * Builds a whole-app lookup map of Blackwater (neutral AH) buyer reality for every item,
 * combining BW's own 28d history (house=116), live BW depth, and the Alliance AH price ceiling.
 */
export function buildBwMetaMap(
  houseScans: HouseScans | null | undefined,
  bwHistoryMap: Map<number, ItemHistorySummary> | null | undefined,
  houseFloors?: Map<number, Partial<Record<HouseKey, number>>> | null
): Map<number, BwHouseMeta> {
  const out = new Map<number, BwHouseMeta>();
  if (!bwHistoryMap || bwHistoryMap.size === 0) return out;
  const neutral = houseScans?.neutral;
  if (!neutral || !Array.isArray(neutral.fields) || !Array.isArray(neutral.rows)) return out;

  const idx = Object.fromEntries(neutral.fields.map((f, i) => [f, i]));
  if (idx.id === undefined || idx.minp === undefined) return out;

  const bwLive = new Map<number, { floor: number; qty: number; auctions: number }>();
  for (const row of neutral.rows) {
    if ((idx.bkey !== undefined && row[idx.bkey]) || (idx.sfx !== undefined && row[idx.sfx])) continue;
    const id = Number(row[idx.id]);
    const floor = Number(row[idx.minp]);
    if (!Number.isSafeInteger(id) || id <= 0 || !Number.isFinite(floor) || floor <= 0) continue;
    const qty = idx.qty !== undefined ? Math.max(0, Number(row[idx.qty]) || 0) : 0;
    const auctions = idx.n !== undefined ? Math.max(0, Number(row[idx.n]) || 0) : 0;
    const prev = bwLive.get(id);
    if (!prev || floor < prev.floor) {
      bwLive.set(id, { floor, qty, auctions });
    }
  }

  const allIds = new Set<number>([...bwLive.keys(), ...(bwHistoryMap?.keys() ?? [])]);
  for (const id of allIds) {
    const live = bwLive.get(id);
    const hist = bwHistoryMap?.get(id) ?? null;
    const floor = live?.floor ?? null;
    const qty = live?.qty ?? 0;
    const auctions = live?.auctions ?? 0;
    const allyFloor = houseFloors?.get(id)?.alliance ?? null;
    const med14d = hist && hist.daysCovered >= 4 ? hist.med14d : null;
    const act = computeHouseActivity(hist, floor, auctions);

    const overpricedVsAlliance =
      floor !== null && allyFloor !== null && allyFloor > 0 && floor > Math.round(allyFloor * 1.05);
    const isBwSpikeWall =
      floor !== null && med14d !== null && med14d > 0 && floor >= Math.round(med14d * 1.85);

    const hasRealBuyers =
      floor !== null &&
      act.tier === "active" &&
      !overpricedVsAlliance &&
      !isBwSpikeWall;

    const churnStr =
      act.avgDailyDrop14d >= 10
        ? `~${Math.round(act.avgDailyDrop14d)}/d`
        : `~${act.avgDailyDrop14d.toFixed(1)}/d`;

    let shortTag: string;
    let sellLabel: string;
    let sellTone: BwHouseMeta["sellTone"];
    let reason: string;
    if (floor === null) {
      shortTag = "unlisted";
      sellLabel = "BW: Unlisted";
      sellTone = "unlisted";
      reason = "Not currently listed on Blackwater (BW) AH";
    } else if (overpricedVsAlliance) {
      shortTag = "no buyers";
      sellLabel = "BW: No buyers";
      sellTone = "dead";
      reason = `No real BW buyers — Alliance AH already has it for ${copper(allyFloor)} (BW is ${copper(floor)}, ${churnStr} churn)`;
    } else if (isBwSpikeWall) {
      shortTag = "BW spike";
      sellLabel = "BW: Spike trap";
      sellTone = "dead";
      reason = `BW spike wall — ${(floor / (med14d || 1)).toFixed(1)}× above BW's own 14d median (${copper(med14d)})`;
    } else if (act.tier === "active") {
      shortTag = `BW ${churnStr}`;
      if (act.avgDailyDrop14d >= 10) {
        sellLabel = `BW: Fast (${churnStr})`;
        sellTone = "fast";
      } else {
        sellLabel = `BW: Steady (${churnStr})`;
        sellTone = "steady";
      }
      reason = `Active Blackwater market (${churnStr} BW churn · ${act.daysListed14d}/14d listed · ${auctions} auctions)`;
    } else if (act.tier === "thin") {
      shortTag = `thin ${churnStr}`;
      sellLabel = `BW: Slow (${churnStr})`;
      sellTone = "slow";
      reason = `Thin Blackwater turnover (${churnStr} BW churn · ${act.daysListed14d}/14d listed) — sells slowly, watch 3× deposit`;
    } else {
      shortTag = "dead BW";
      sellLabel = "BW: Dead";
      sellTone = "dead";
      reason = `Dead/ghost on Blackwater (${churnStr} BW churn · ${act.daysListed14d}/14d listed · ${auctions} auctions)`;
    }

    out.set(id, {
      floor,
      qty,
      auctions,
      med14d,
      dailyChurn: act.avgDailyDrop14d,
      daysListed14d: act.daysListed14d,
      tier: act.tier,
      hasRealBuyers,
      overpricedVsAlliance,
      isBwSpikeWall,
      shortTag,
      sellLabel,
      sellTone,
      reason
    });
  }

  return out;
}

/**
 * Evaluates a live AH floor against an item's true 14-day history to catch fake 1-day walls
 * (like a +460% single-auction spike) and confirm genuine multi-week dips.
 */
export function evaluatePriceAgainstHistory(
  floor: number | null,
  history: ItemHistorySummary | null | undefined
): {
  pctVs14d: number | null;
  isWallTrap: boolean;
  isNear14dLow: boolean;
  safeReference: number | null;
} {
  if (floor === null || floor <= 0 || !history || !history.med14d || history.daysCovered < 4) {
    return { pctVs14d: null, isWallTrap: false, isNear14dLow: false, safeReference: null };
  }
  const pctVs14d = Math.round(((floor - history.med14d) / history.med14d) * 100);
  const isWallTrap = floor >= Math.round(history.med14d * 1.9);
  const isNear14dLow = history.low14d !== null && floor <= Math.round(history.low14d * 1.08);
  const safeReference =
    history.med30d !== null ? Math.min(history.med14d, Math.round(history.med30d * 1.15)) : history.med14d;
  return { pctVs14d, isWallTrap, isNear14dLow, safeReference };
}

/**
 * Historical 14d Market Dip Scanner:
 * Finds fast-selling Trade Goods, Consumables, Recipes & Mats trading meaningfully below their
 * true 14-day Horde median floor (buy Sunday/off-peak dips, sell raid night / restock).
 */
export function buildHistoricalDipDeals(
  hordeScan: AuctionScan | null | undefined,
  historyMap: Map<number, ItemHistorySummary> | null | undefined,
  houseFloors?: Map<number, Partial<Record<HouseKey, number>>> | null,
  vendors?: VendorCatalog | null
): HistoricalDipDeal[] {
  if (!Array.isArray(hordeScan?.fields) || !Array.isArray(hordeScan?.rows) || !historyMap || historyMap.size === 0) {
    return [];
  }
  const idx = Object.fromEntries(hordeScan.fields.map((f, i) => [f, i]));
  for (const req of ["id", "name", "minp"]) {
    if (!(req in idx)) return [];
  }

  const bestById = new Map<number, HistoricalDipDeal>();

  for (const row of hordeScan.rows) {
    if ((idx.bkey !== undefined && row[idx.bkey]) || (idx.sfx !== undefined && row[idx.sfx])) continue;
    const id = Number(row[idx.id]);
    const floor = Number(row[idx.minp]);
    if (!Number.isSafeInteger(id) || id <= 0 || !Number.isSafeInteger(floor) || floor <= 0) continue;

    // Skip Horde-accessible NPC vendor items (e.g. 8s vendor recipes should never be "14d AH dips"!)
    const vEntry = vendors?.[id];
    if (vEntry && vEntry.price > 0 && !isLikelyAllianceOnlyVendor(vEntry.npc ?? null, vEntry.npccount ?? null, id)) {
      continue;
    }

    const hist = historyMap.get(id);
    if (!hist || hist.daysCovered < 5 || !hist.med14d || hist.med14d <= floor) continue;

    const cls = idx.cls === undefined ? 15 : Number(row[idx.cls]);
    // Skip BoE Weapons & Armor here (handled by Gear Sniper / DE Sniper)
    if (cls === 2 || cls === 4) continue;

    const demand = idx.sold_per_day === undefined ? 0 : Math.max(0, Number(row[idx.sold_per_day]) || 0);
    const saleRate = idx.sale_rate === undefined ? 0 : Math.max(0, Number(row[idx.sale_rate]) || 0);
    if (demand < 3) continue; // need real turnover

    const qty = idx.qty === undefined ? 0 : Math.max(0, Number(row[idx.qty]) || 0);
    const stockDays = stockCoverage(qty, demand);
    // Reject oversupplied dead weight (>14d stock) & structural falling knives:
    // -60%+ 7d collapses, or -25%+ 7d slides backed by >4d overhanging supply (preserves fast <=4d 1-day flash dips!)
    const trend7 = hist.trend7dPct ?? 0;
    if (stockDays !== null && stockDays > 14) continue;
    if (trend7 <= -60) continue;
    if (stockDays !== null && stockDays > 4 && trend7 <= -25) continue;

    const floors = houseFloors?.get(id);
    const allyFloor = floors?.alliance ?? null;

    // Conservative target: never exceed 30d median (+15%) AND cap against Alliance floor (+15%)
    // so permanent phase crashes (where Alliance is already 50% cheaper) don't look like bounces
    let targetRef =
      hist.med30d !== null ? Math.min(hist.med14d, Math.round(hist.med30d * 1.15)) : hist.med14d;
    if (allyFloor !== null && allyFloor > 0) {
      targetRef = Math.min(targetRef, Math.round(allyFloor * 1.15));
    }
    if (targetRef <= floor) continue;

    const discountVs14dPct = Math.round(((targetRef - floor) / targetRef) * 100);
    if (discountVs14dPct < 15) continue;

    const estProfit = Math.floor(targetRef * 0.95) - floor;
    if (estProfit < 100) continue; // at least 1s net flip profit per unit

    const prev = bestById.get(id);
    if (prev && prev.floor <= floor) continue;

    const change24 = idx.chg24 === undefined ? 0 : Number(row[idx.chg24]) || 0;
    const category: HistoricalDipDeal["category"] =
      cls === 7 ? "trade-goods" : cls === 0 ? "consumable" : cls === 9 ? "recipe" : "other";

    bestById.set(id, {
      id,
      name: String(row[idx.name] || `Item #${id}`),
      icon: idx.icon === undefined ? "" : String(row[idx.icon] || ""),
      quality: idx.q === undefined ? 1 : Number(row[idx.q]) || 1,
      itemClass: cls,
      category,
      floor,
      med14d: targetRef,
      med30d: hist.med30d,
      low14d: hist.low14d,
      high14d: hist.high14d,
      discountVs14dPct,
      isAt14dLow: hist.low14d !== null && floor <= Math.round(hist.low14d * 1.08),
      estProfit,
      roi: estProfit / floor,
      qty,
      demand,
      saleRate,
      stockDays,
      change24,
      trend7dPct: hist.trend7dPct,
      bhFloor: floors?.neutral ?? null,
      allianceFloor: allyFloor,
      history: hist
    });
  }

  return [...bestById.values()].sort(
    (a, b) => b.estProfit - a.estProfit || b.discountVs14dPct - a.discountVs14dPct
  );
}

export function filterHistoricalDipDeals(
  deals: HistoricalDipDeal[],
  state: HistoricalDipFilterState = {}
): HistoricalDipDeal[] {
  const category = state.category ?? "all";
  const minDiscount = Math.max(0, Number(state.minDiscountPct) || 0);
  const minProfitCopper = Math.max(0, Number(state.minProfitSilver) || 0) * 100;
  const minDaily = Math.max(0, Number(state.minDaily) || 0);
  const maxBuyCopper = Number(state.maxBuyGold) > 0 ? Number(state.maxBuyGold) * 10_000 : Infinity;
  const q = (state.query || "").trim().toLowerCase();
  const ignored = state.ignoredIds;

  const filtered = deals.filter(d => {
    if (ignored?.has(d.id)) return false;
    if (category !== "all" && d.category !== category) return false;
    if (d.discountVs14dPct < minDiscount) return false;
    if (d.estProfit < minProfitCopper) return false;
    if (d.demand < minDaily) return false;
    if (d.floor > maxBuyCopper) return false;
    if (q && !d.name.toLowerCase().includes(q) && String(d.id) !== q) return false;
    return true;
  });

  const sort = state.sort ?? "profit";
  const dir = state.direction === "asc" ? 1 : -1;
  return filtered.sort((a, b) => {
    const av =
      sort === "profit"
        ? a.estProfit
        : sort === "discount"
          ? a.discountVs14dPct
          : sort === "roi"
            ? a.roi
            : sort === "demand"
              ? a.demand
              : a.floor;
    const bv =
      sort === "profit"
        ? b.estProfit
        : sort === "discount"
          ? b.discountVs14dPct
          : sort === "roi"
            ? b.roi
            : sort === "demand"
              ? b.demand
              : b.floor;
    return (av - bv) * dir || b.estProfit - a.estProfit;
  });
}

// On-demand hourly history cache (per houseId:itemId:period, 10m TTL)
const hourlyCache = new Map<string, { at: number; points: HistoryPoint[] }>();
const hourlyInflight = new Map<string, Promise<HistoryPoint[]>>();
const HOURLY_TTL_MS = 10 * 60_000;

export async function fetchItemHourlyHistory(
  itemId: number,
  houseId: number,
  period: "24h" | "7d" = "7d"
): Promise<HistoryPoint[]> {
  const key = `${houseId}:${itemId}:${period}`;
  const hit = hourlyCache.get(key);
  if (hit && Date.now() - hit.at < HOURLY_TTL_MS) return hit.points;

  const existing = hourlyInflight.get(key);
  if (existing) return existing;

  const req = (async (): Promise<HistoryPoint[]> => {
    const res = await fetch(
      `${API}/history/${itemId}?region=eu&house=${houseId}&period=${period}`,
      { cache: "default" }
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as HourlyHistoryFeed;
    const fields = Array.isArray(data.fields) ? data.fields : ["ts", "minp", "mkt", "med", "qty"];
    const iTs = fields.indexOf("ts");
    const iMinp = fields.indexOf("minp");
    const iMkt = fields.indexOf("mkt");
    const iMed = fields.indexOf("med");
    const iQty = fields.indexOf("qty");
    if (iTs < 0 || iMinp < 0) return [];

    const points: HistoryPoint[] = [];
    for (const row of data.points || []) {
      if (!Array.isArray(row)) continue;
      const ts = Number(row[iTs]);
      const minp = Number(row[iMinp]);
      if (!Number.isFinite(ts) || !Number.isFinite(minp) || minp <= 0) continue;
      const rawMkt = iMkt >= 0 && row[iMkt] != null ? Number(row[iMkt]) : NaN;
      const mkt = Number.isFinite(rawMkt) && rawMkt > 0 ? rawMkt : minp;
      const rawMed = iMed >= 0 && row[iMed] != null ? Number(row[iMed]) : NaN;
      const med = Number.isFinite(rawMed) && rawMed > 0 ? rawMed : mkt;
      const rawQty = iQty >= 0 && row[iQty] != null ? Number(row[iQty]) : 0;
      const qty = Number.isFinite(rawQty) ? Math.max(0, rawQty) : 0;
      points.push({ ts, minp, mkt, med, qty });
    }
    points.sort((a, b) => a.ts - b.ts);
    hourlyCache.set(key, { at: Date.now(), points });
    return points;
  })();

  hourlyInflight.set(key, req);
  try {
    return await req;
  } finally {
    hourlyInflight.delete(key);
  }
}
