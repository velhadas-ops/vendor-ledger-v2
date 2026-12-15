import {
  fetchItemHourlyHistory,
  type HistoryPoint,
  type ItemHistorySummary
} from "./history.ts";
import { stockCoverage } from "./money.ts";
import type { AuctionScan, HouseKey } from "./types.ts";

export type TimingCategory = "all" | "consumable" | "trade-goods" | "recipe" | "gear";
export type SellTimingAction = "sell-now" | "hold" | "buy-dip" | "fair";
export type TimingConfidence = "high" | "medium" | "flat" | "insufficient";

// Mon-first ordering for EU WoW weekly raid rhythm (0=Sun..6=Sat in JS Date)
export const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;
export const WEEKDAY_SHORT: Record<number, string> = {
  0: "Sun",
  1: "Mon",
  2: "Tue",
  3: "Wed",
  4: "Thu",
  5: "Fri",
  6: "Sat"
};
export const WEEKDAY_FULL: Record<number, string> = {
  0: "Sunday",
  1: "Monday",
  2: "Tuesday",
  3: "Wednesday",
  4: "Thursday",
  5: "Friday",
  6: "Saturday"
};

export interface DayTimingStat {
  dow: number; // 0=Sun..6=Sat
  label: string; // Mon..Sun
  fullLabel: string;
  deltaPct: number; // detrended median % vs rolling 7d baseline
  meanDeltaPct: number; // detrended trimmed mean % vs rolling 7d baseline
  medianPrice: number | null;
  qtyDeltaPct: number; // median supply % vs rolling 7d baseline
  samples: number;
}

export interface ItemSellTiming {
  days: DayTimingStat[]; // ordered Mon..Sun
  todayDow: number;
  bestSellDay: DayTimingStat | null;
  bestBuyDay: DayTimingStat | null;
  weeklySpreadPct: number;
  confidence: TimingConfidence;
  action: SellTimingAction;
  actionLabel: string;
  actionDetail: string;
  daysSampled: number;
}

export interface HourTimingStat {
  hour: number; // 0..23 in user local timezone
  label: string; // "00:00"
  deltaPct: number; // detrended % vs 24h rolling baseline
  qtyDeltaPct: number; // supply % vs 24h rolling baseline
  medianPrice: number | null;
  samples: number;
}

export interface HourlySellTiming {
  hours: HourTimingStat[]; // 0..23
  currentHour: number;
  bestWindowStart: number;
  bestWindowEnd: number; // exclusive (wrap mod 24)
  bestWindowLabel: string;
  bestWindowDeltaPct: number;
  buyWindowStart: number;
  buyWindowEnd: number;
  buyWindowLabel: string;
  buyWindowDeltaPct: number;
  intradaySpreadPct: number;
  tzLabel: string;
  pointsCount: number;
}

export interface CategoryWeeklyProfile {
  category: TimingCategory;
  label: string;
  itemCount: number;
  days: DayTimingStat[]; // ordered Mon..Sun
  bestSellDay: DayTimingStat | null;
  bestBuyDay: DayTimingStat | null;
  spreadPct: number;
}

export interface WeeklySwingItem {
  id: number;
  name: string;
  icon: string;
  quality: number;
  category: Exclude<TimingCategory, "all">;
  floor: number;
  bwFloor: number | null;
  med14d: number;
  demand: number;
  qty: number;
  stockDays: number | null;
  buyDay: DayTimingStat;
  sellDay: DayTimingStat;
  buyDayMed: number;
  sellDayMed: number;
  weeklySpreadPct: number;
  estExtraProfit: number; // net extra copper buying on buyDay vs selling on sellDay (after 5% AH cut)
  sellerHoldGain: number; // extra copper an existing seller captures on sellDay vs buyDay (no double-trade)
  timing: ItemSellTiming;
  history: ItemHistorySummary;
}

export interface MarketSeasonalityReport {
  todayDow: number;
  categories: CategoryWeeklyProfile[];
  swings: WeeklySwingItem[];
  allItems: WeeklySwingItem[];
  analyzedItems: number;
  sellNowCount: number;
  holdCount: number;
  buyDipCount: number;
  verdictTitle: string;
  verdictSubtitle: string;
  verdictTone: SellTimingAction;
}

// 6 high-volume EU PvP Horde benchmarks spanning raid consumes, herbs & enchanting
export const INTRADAY_BENCHMARK_ITEMS: { id: number; name: string }[] = [
  { id: 13452, name: "Elixir of the Mongoose" },
  { id: 13444, name: "Major Mana Potion" },
  { id: 14344, name: "Large Brilliant Shard" },
  { id: 13468, name: "Black Lotus" },
  { id: 13457, name: "Greater Fire Protection Potion" },
  { id: 13512, name: "Flask of Supreme Power" }
];

function medianOf(values: number[]): number {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

function trimmedMean(values: number[]): number {
  if (!values.length) return 0;
  if (values.length <= 4) return values.reduce((a, b) => a + b, 0) / values.length;
  const s = [...values].sort((a, b) => a - b);
  const trim = Math.max(1, Math.floor(s.length * 0.1));
  const slice = s.slice(trim, s.length - trim);
  if (!slice.length) return medianOf(s);
  return slice.reduce((a, b) => a + b, 0) / slice.length;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function utcDateKey(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

function formatHourRange(start: number, end: number): string {
  const s = `${String(((start % 24) + 24) % 24).padStart(2, "0")}:00`;
  const e = `${String(((end % 24) + 24) % 24).padStart(2, "0")}:00`;
  return `${s}–${e}`;
}

function localTimezoneLabel(): string {
  try {
    const parts = new Intl.DateTimeFormat(undefined, { timeZoneName: "short" }).formatToParts(new Date());
    return parts.find(p => p.type === "timeZoneName")?.value || "Local";
  } catch {
    return "Local";
  }
}

/**
 * Picks the cleaner clearing price (`mkt`) over single-stack `minp` snipes so
 * one mispriced 1-stack listing cannot fabricate a fake weekday crash.
 */
function effectivePointPrice(pt: HistoryPoint): number {
  return pt.mkt > 0 ? pt.mkt : pt.minp;
}

/**
 * Detrends a daily price series against each point's local 7-day rolling median
 * so macro multi-week inflation or deflation cannot fake a weekday pattern.
 */
function detrendDailyPoints(points: HistoryPoint[], nowMs: number) {
  const todayKey = utcDateKey(nowMs);
  // Drop in-progress partial UTC today so early-morning prices don't skew today's weekday average
  const completed = points.filter((pt, idx) => {
    if (idx !== points.length - 1) return true;
    return utcDateKey(pt.ts * 1000) !== todayKey;
  });
  const usable = completed.length >= 10 ? completed : points;
  const len = usable.length;
  const out: { dow: number; priceRatio: number; qtyRatio: number; price: number }[] = [];

  for (let i = 1; i < len - 1; i++) {
    const pt = usable[i];
    const pVal = pt ? effectivePointPrice(pt) : 0;
    if (!pt || pVal <= 0) continue;
    // Symmetric pair-midpoint median: median of (p[i-d] + p[i+d]) / 2 for d = 1..k (k <= 3).
    // Exact zero bias on any linear uptrend/downtrend, never collapses to y[i]/y[i]=1 on steep trends,
    // and immune to any single-day spike wall (a spike affects at most 1 of the 3 pairs).
    const maxD = Math.min(3, i, len - 1 - i);
    const pairMids: number[] = [];
    const pairQtyMids: number[] = [];
    for (let d = 1; d <= maxD; d++) {
      const lp = effectivePointPrice(usable[i - d]);
      const rp = effectivePointPrice(usable[i + d]);
      if (lp > 0 && rp > 0) {
        pairMids.push((lp + rp) / 2);
        pairQtyMids.push((usable[i - d].qty + usable[i + d].qty) / 2);
      }
    }
    if (!pairMids.length) continue;
    const baseP = medianOf(pairMids);
    if (baseP <= 0) continue;
    const priceRatio = pVal / baseP;
    // Ignore extreme single-day spike walls (>2.4x) or 1c glitches (<0.35x)
    if (priceRatio > 2.4 || priceRatio < 0.35) continue;

    const baseQ = pairQtyMids.length ? medianOf(pairQtyMids) : 0;
    const qtyRatio = baseQ > 0 ? Math.min(3, Math.max(0.2, pt.qty / baseQ)) : 1;
    const dow = new Date(pt.ts * 1000).getUTCDay();
    out.push({ dow, priceRatio, qtyRatio, price: pVal });
  }
  return out;
}

/**
 * Computes detrended day-of-week sell timing for a single item.
 */
export function computeItemSellTiming(
  history: ItemHistorySummary | null | undefined,
  currentFloor: number | null | undefined,
  nowMs: number = Date.now()
): ItemSellTiming {
  const todayDow = new Date(nowMs).getUTCDay();
  const emptyDays: DayTimingStat[] = WEEKDAY_ORDER.map(dow => ({
    dow,
    label: WEEKDAY_SHORT[dow],
    fullLabel: WEEKDAY_FULL[dow],
    deltaPct: 0,
    meanDeltaPct: 0,
    medianPrice: null,
    qtyDeltaPct: 0,
    samples: 0
  }));

  if (!history || history.points.length < 10) {
    return {
      days: emptyDays,
      todayDow,
      bestSellDay: null,
      bestBuyDay: null,
      weeklySpreadPct: 0,
      confidence: "insufficient",
      action: "fair",
      actionLabel: "Not enough history",
      actionDetail: "Need at least 2 weeks of daily scans to detect weekly sell peaks.",
      daysSampled: history?.points.length ?? 0
    };
  }

  const detrended = detrendDailyPoints(history.points, nowMs);
  const buckets = new Map<number, { ratios: number[]; qtyRatios: number[]; prices: number[] }>();
  for (const dow of WEEKDAY_ORDER) buckets.set(dow, { ratios: [], qtyRatios: [], prices: [] });

  for (const d of detrended) {
    const b = buckets.get(d.dow);
    if (!b) continue;
    b.ratios.push(d.priceRatio);
    b.qtyRatios.push(d.qtyRatio);
    b.prices.push(d.price);
  }

  const rawDays: DayTimingStat[] = WEEKDAY_ORDER.map(dow => {
    const b = buckets.get(dow)!;
    const medR = b.ratios.length ? medianOf(b.ratios) : 1;
    const meanR = b.ratios.length ? trimmedMean(b.ratios) : 1;
    const qMed = b.qtyRatios.length ? medianOf(b.qtyRatios) : 1;
    return {
      dow,
      label: WEEKDAY_SHORT[dow],
      fullLabel: WEEKDAY_FULL[dow],
      deltaPct: round1((medR - 1) * 100),
      meanDeltaPct: round1((meanR - 1) * 100),
      medianPrice: b.prices.length ? Math.round(medianOf(b.prices)) : null,
      qtyDeltaPct: round1((qMed - 1) * 100),
      samples: b.ratios.length
    };
  });

  // Center populated weekday deltas around 0% so convex/concave macro curves never leave all 7 days negative or positive
  const popRaw = rawDays.filter(d => d.samples >= 2);
  const deltaOffset = popRaw.length
    ? popRaw.reduce((s, d) => s + d.deltaPct, 0) / popRaw.length
    : 0;
  const meanOffset = popRaw.length
    ? popRaw.reduce((s, d) => s + d.meanDeltaPct, 0) / popRaw.length
    : 0;
  const days: DayTimingStat[] = rawDays.map(d =>
    d.samples >= 2
      ? {
          ...d,
          deltaPct: round1(d.deltaPct - deltaOffset),
          meanDeltaPct: round1(d.meanDeltaPct - meanOffset)
        }
      : d
  );

  const populated = days.filter(d => d.samples >= 2);
  if (populated.length < 5) {
    return {
      days,
      todayDow,
      bestSellDay: null,
      bestBuyDay: null,
      weeklySpreadPct: 0,
      confidence: "insufficient",
      action: "fair",
      actionLabel: "Sparse history",
      actionDetail: "Too many unlisted days to rank weekdays reliably.",
      daysSampled: detrended.length
    };
  }

  // Rank strictly by detrended median (`deltaPct`) so bestSellDay / bestBuyDay ALWAYS match
  // the displayed weekday percentages (breaking near-ties with trimmed mean).
  const sorted = [...populated].sort((a, b) =>
    Math.abs(b.deltaPct - a.deltaPct) > 0.15
      ? b.deltaPct - a.deltaPct
      : b.meanDeltaPct - a.meanDeltaPct
  );
  const bestSellDay = sorted[0];
  const bestBuyDay = sorted[sorted.length - 1];

  const bestFactor = 1 + bestSellDay.deltaPct / 100;
  const worstFactor = Math.max(0.25, 1 + bestBuyDay.deltaPct / 100);
  const weeklySpreadPct = Math.max(0, round1(((bestFactor - worstFactor) / worstFactor) * 100));

  const minSamples = Math.min(...populated.map(d => d.samples));
  const confidence: TimingConfidence =
    weeklySpreadPct < 4
      ? "flat"
      : detrended.length >= 18 && minSamples >= 3 && weeklySpreadPct >= 6
        ? "high"
        : "medium";

  const med14 = history.med14d ?? null;
  const pctVsMed =
    currentFloor && currentFloor > 0 && med14 && med14 > 0
      ? ((currentFloor - med14) / med14) * 100
      : null;

  const todayStat = days.find(d => d.dow === todayDow) ?? null;
  const upliftWaitPct =
    todayStat && bestSellDay ? round1(bestSellDay.deltaPct - todayStat.deltaPct) : 0;

  let action: SellTimingAction = "fair";
  let actionLabel = "Fair";
  let actionDetail =
    confidence === "flat"
      ? `Steady price all week (${weeklySpreadPct.toFixed(1)}% spread). List whenever supply is thin.`
      : `Near 14d median. Peak day is ${bestSellDay.fullLabel} (${bestSellDay.deltaPct >= 0 ? "+" : ""}${bestSellDay.deltaPct.toFixed(1)}%).`;

  if (pctVsMed !== null && pctVsMed >= 8) {
    action = "sell-now";
    actionLabel = "Sell Now";
    actionDetail = `Currently +${Math.round(pctVsMed)}% above 14d median — strong listing window right now.`;
  } else if (pctVsMed !== null && pctVsMed <= -10) {
    action = "buy-dip";
    actionLabel = `Buy Dip → ${bestSellDay.label}`;
    actionDetail = `Trading ${Math.round(pctVsMed)}% below 14d median. Avoid dumping; peak sell day is ${bestSellDay.fullLabel}.`;
  } else if (
    confidence !== "flat" &&
    todayDow === bestSellDay.dow &&
    (pctVsMed === null || pctVsMed >= -3)
  ) {
    action = "sell-now";
    actionLabel = `Sell Today (${bestSellDay.label})`;
    actionDetail = `${bestSellDay.fullLabel} is historically this item's highest day (+${weeklySpreadPct.toFixed(0)}% above ${bestBuyDay.label} lows).`;
  } else if (confidence !== "flat" && upliftWaitPct >= 4.5 && todayDow !== bestSellDay.dow) {
    action = "hold";
    actionLabel = `Hold for ${bestSellDay.label}`;
    actionDetail = `${bestSellDay.fullLabel} historically averages +${upliftWaitPct.toFixed(1)}% higher than ${WEEKDAY_SHORT[todayDow]}.`;
  }

  return {
    days,
    todayDow,
    bestSellDay,
    bestBuyDay,
    weeklySpreadPct,
    confidence,
    action,
    actionLabel,
    actionDetail,
    daysSampled: detrended.length
  };
}

/**
 * Detrends 7-day hourly price series against each hour's rolling 24h median and
 * finds the highest-paying 3-hour Sell Window and cheapest 3-hour Buy Window in local time.
 */
export function computeHourlySellTiming(
  seriesList: HistoryPoint[][],
  nowMs: number = Date.now()
): HourlySellTiming | null {
  const buckets = Array.from({ length: 24 }, () => ({
    ratios: [] as number[],
    qtyRatios: [] as number[],
    prices: [] as number[]
  }));
  let totalPoints = 0;

  for (const rawPoints of seriesList) {
    const pts = rawPoints.filter(p => effectivePointPrice(p) > 0).sort((a, b) => a.ts - b.ts);
    if (pts.length < 36) continue;
    totalPoints += pts.length;
    const len = pts.length;

    for (let i = 0; i < len; i++) {
      const pt = pts[i];
      const pVal = effectivePointPrice(pt);
      const start = Math.max(0, Math.min(i - 12, len - 24));
      const end = Math.min(len, start + 24);
      const win = pts.slice(start, end);
      if (win.length < 12) continue;

      const baseP = medianOf(win.map(effectivePointPrice));
      if (baseP <= 0) continue;
      const ratio = pVal / baseP;
      if (ratio > 2.2 || ratio < 0.4) continue;

      const baseQ = medianOf(win.map(w => w.qty));
      const qRatio = baseQ > 0 ? Math.min(3, Math.max(0.2, pt.qty / baseQ)) : 1;

      const localHour = new Date(pt.ts * 1000).getHours();
      buckets[localHour].ratios.push(ratio);
      buckets[localHour].qtyRatios.push(qRatio);
      buckets[localHour].prices.push(pVal);
    }
  }

  const populatedHours = buckets.filter(b => b.ratios.length >= 2).length;
  if (populatedHours < 16) return null;

  const hours: HourTimingStat[] = buckets.map((b, hour) => {
    const meanR = b.ratios.length ? trimmedMean(b.ratios) : 1;
    const qMed = b.qtyRatios.length ? medianOf(b.qtyRatios) : 1;
    return {
      hour,
      label: `${String(hour).padStart(2, "0")}:00`,
      deltaPct: round1((meanR - 1) * 100),
      qtyDeltaPct: round1((qMed - 1) * 100),
      medianPrice: b.prices.length ? Math.round(medianOf(b.prices)) : null,
      samples: b.ratios.length
    };
  });

  // Find best & cheapest contiguous 3-hour rolling window (wrapping around midnight)
  let bestStart = 0;
  let bestAvg = -Infinity;
  let buyStart = 0;
  let buyAvg = Infinity;

  for (let h = 0; h < 24; h++) {
    const avg =
      (hours[h].deltaPct + hours[(h + 1) % 24].deltaPct + hours[(h + 2) % 24].deltaPct) / 3;
    if (avg > bestAvg) {
      bestAvg = avg;
      bestStart = h;
    }
    if (avg < buyAvg) {
      buyAvg = avg;
      buyStart = h;
    }
  }

  const bestFactor = 1 + bestAvg / 100;
  const buyFactor = Math.max(0.3, 1 + buyAvg / 100);
  const intradaySpreadPct = Math.max(0, round1(((bestFactor - buyFactor) / buyFactor) * 100));

  return {
    hours,
    currentHour: new Date(nowMs).getHours(),
    bestWindowStart: bestStart,
    bestWindowEnd: (bestStart + 3) % 24,
    bestWindowLabel: formatHourRange(bestStart, bestStart + 3),
    bestWindowDeltaPct: round1(bestAvg),
    buyWindowStart: buyStart,
    buyWindowEnd: (buyStart + 3) % 24,
    buyWindowLabel: formatHourRange(buyStart, buyStart + 3),
    buyWindowDeltaPct: round1(buyAvg),
    intradaySpreadPct,
    tzLabel: localTimezoneLabel(),
    pointsCount: totalPoints
  };
}

function classifyItemClass(cls: number): Exclude<TimingCategory, "all"> | null {
  if (cls === 0) return "consumable";
  if (cls === 7) return "trade-goods";
  if (cls === 9) return "recipe";
  if (cls === 2 || cls === 4) return "gear";
  return null;
}

const CATEGORY_META: { id: TimingCategory; label: string }[] = [
  { id: "all", label: "All Liquid Market" },
  { id: "consumable", label: "Raid Consumables" },
  { id: "trade-goods", label: "Trade Goods & Mats" },
  { id: "recipe", label: "Recipes & Schematics" },
  { id: "gear", label: "BoE Gear" }
];

/**
 * Builds the market-wide EU PvP Horde weekly seasonality matrix across 5 categories
 * plus the ranked list of liquid items with repeatable Buy-Day -> Sell-Day swings.
 */
export function buildMarketSeasonality(
  hordeScan: AuctionScan | null | undefined,
  historyMap: Map<number, ItemHistorySummary> | null | undefined,
  houseFloors?: Map<number, Partial<Record<HouseKey, number>>> | null,
  nowMs: number = Date.now()
): MarketSeasonalityReport {
  const todayDow = new Date(nowMs).getUTCDay();
  const emptyReport: MarketSeasonalityReport = {
    todayDow,
    categories: CATEGORY_META.map(c => ({
      category: c.id,
      label: c.label,
      itemCount: 0,
      days: WEEKDAY_ORDER.map(dow => ({
        dow,
        label: WEEKDAY_SHORT[dow],
        fullLabel: WEEKDAY_FULL[dow],
        deltaPct: 0,
        meanDeltaPct: 0,
        medianPrice: null,
        qtyDeltaPct: 0,
        samples: 0
      })),
      bestSellDay: null,
      bestBuyDay: null,
      spreadPct: 0
    })),
    swings: [],
    allItems: [],
    analyzedItems: 0,
    sellNowCount: 0,
    holdCount: 0,
    buyDipCount: 0,
    verdictTitle: "Waiting for 28-day market history…",
    verdictSubtitle: "Loading Umbral Market EU PvP Horde daily series to map weekly sell peaks.",
    verdictTone: "fair"
  };

  if (!Array.isArray(hordeScan?.fields) || !Array.isArray(hordeScan?.rows) || !historyMap || historyMap.size === 0) {
    return emptyReport;
  }

  const idx = Object.fromEntries(hordeScan.fields.map((f, i) => [f, i]));
  for (const req of ["id", "name", "minp"]) {
    if (!(req in idx)) return emptyReport;
  }

  const catBuckets = new Map<
    TimingCategory,
    {
      itemCount: number;
      byDow: Map<number, { ratios: number[]; qtyRatios: number[] }>;
    }
  >();
  for (const c of CATEGORY_META) {
    const byDow = new Map<number, { ratios: number[]; qtyRatios: number[] }>();
    for (const dow of WEEKDAY_ORDER) byDow.set(dow, { ratios: [], qtyRatios: [] });
    catBuckets.set(c.id, { itemCount: 0, byDow });
  }

  const seen = new Set<number>();
  const swings: WeeklySwingItem[] = [];
  const allItems: WeeklySwingItem[] = [];
  let analyzedItems = 0;

  for (const row of hordeScan.rows) {
    if ((idx.bkey !== undefined && row[idx.bkey]) || (idx.sfx !== undefined && row[idx.sfx])) continue;
    const id = Number(row[idx.id]);
    const floor = Number(row[idx.minp]);
    if (!Number.isSafeInteger(id) || id <= 0 || seen.has(id) || !Number.isFinite(floor) || floor <= 0) {
      continue;
    }
    seen.add(id);

    const demand = idx.sold_per_day === undefined ? 0 : Math.max(0, Number(row[idx.sold_per_day]) || 0);
    if (demand < 1) continue;

    const hist = historyMap.get(id);
    if (!hist || hist.daysCovered < 14 || !hist.med14d) continue;

    const cls = idx.cls === undefined ? 15 : Number(row[idx.cls]);
    const cat = classifyItemClass(cls);
    const detrended = detrendDailyPoints(hist.points, nowMs);
    if (detrended.length < 14) continue;

    // Only feed liquid (>=3/d, >=5s) items into the market-wide category heatmap
    if (demand >= 3 && floor >= 500) {
      analyzedItems++;
      const allBucket = catBuckets.get("all")!;
      allBucket.itemCount++;
      const specificBucket = cat ? catBuckets.get(cat)! : null;
      if (specificBucket) specificBucket.itemCount++;

      for (const pt of detrended) {
        allBucket.byDow.get(pt.dow)!.ratios.push(pt.priceRatio);
        allBucket.byDow.get(pt.dow)!.qtyRatios.push(pt.qtyRatio);
        if (specificBucket) {
          specificBucket.byDow.get(pt.dow)!.ratios.push(pt.priceRatio);
          specificBucket.byDow.get(pt.dow)!.qtyRatios.push(pt.qtyRatio);
        }
      }
    }

    if (!cat) continue;
    const qty = idx.qty === undefined ? 0 : Math.max(0, Number(row[idx.qty]) || 0);
    const stockDays = stockCoverage(qty, demand);

    const timing = computeItemSellTiming(hist, floor, nowMs);
    if (timing.confidence === "insufficient" || !timing.bestSellDay || !timing.bestBuyDay) {
      continue;
    }

    // Anchor expected Buy-Day and Sell-Day prices to the recent 14-day market baseline
    // scaled by the detrended weekday delta (prevents macro price trends from distorting prices).
    const baseline = hist.med14d;
    const buyDayMed = Math.max(1, Math.round(baseline * (1 + timing.bestBuyDay.deltaPct / 100)));
    const rawSellDayMed = Math.max(buyDayMed, Math.round(baseline * (1 + timing.bestSellDay.deltaPct / 100)));
    const sellDayMed = Math.min(rawSellDayMed, Math.round(baseline * 1.45));
    const sellerHoldGain = Math.max(0, sellDayMed - buyDayMed);
    const estExtraProfit = Math.floor(sellDayMed * 0.95) - buyDayMed;

    const floors = houseFloors?.get(id);
    const entry: WeeklySwingItem = {
      id,
      name: String(row[idx.name] || `Item #${id}`),
      icon: idx.icon === undefined ? "" : String(row[idx.icon] || ""),
      quality: idx.q === undefined ? 1 : Number(row[idx.q]) || 1,
      category: cat,
      floor,
      bwFloor: floors?.neutral ?? null,
      med14d: hist.med14d,
      demand,
      qty,
      stockDays,
      buyDay: timing.bestBuyDay,
      sellDay: timing.bestSellDay,
      buyDayMed,
      sellDayMed,
      weeklySpreadPct: timing.weeklySpreadPct,
      estExtraProfit,
      sellerHoldGain,
      timing,
      history: hist
    };

    allItems.push(entry);

    // Reject structural falling knives & flat/tiny spreads from the curated weekly swing plays list
    const isFallingKnife = stockDays !== null && stockDays > 14 && (hist.trend7dPct ?? 0) <= -20;
    if (
      !isFallingKnife &&
      demand >= 3 &&
      floor >= 500 &&
      timing.confidence !== "flat" &&
      timing.weeklySpreadPct >= 6 &&
      estExtraProfit >= 50
    ) {
      swings.push(entry);
    }
  }

  const categories: CategoryWeeklyProfile[] = CATEGORY_META.map(meta => {
    const b = catBuckets.get(meta.id)!;
    const rawDays: DayTimingStat[] = WEEKDAY_ORDER.map(dow => {
      const slot = b.byDow.get(dow)!;
      const meanR = slot.ratios.length ? trimmedMean(slot.ratios) : 1;
      const medR = slot.ratios.length ? medianOf(slot.ratios) : 1;
      const qMed = slot.qtyRatios.length ? medianOf(slot.qtyRatios) : 1;
      return {
        dow,
        label: WEEKDAY_SHORT[dow],
        fullLabel: WEEKDAY_FULL[dow],
        deltaPct: round1((meanR - 1) * 100),
        meanDeltaPct: round1((medR - 1) * 100),
        medianPrice: null,
        qtyDeltaPct: round1((qMed - 1) * 100),
        samples: slot.ratios.length
      };
    });

    // Center the 7-day trimmed-mean ratios around 0% so slight positive skew doesn't make all 7 days look green
    const populatedRaw = rawDays.filter(d => d.samples > 0);
    const meanOffset = populatedRaw.length
      ? populatedRaw.reduce((sum, d) => sum + d.deltaPct, 0) / populatedRaw.length
      : 0;
    const days: DayTimingStat[] = rawDays.map(d => ({
      ...d,
      deltaPct: d.samples > 0 ? round1(d.deltaPct - meanOffset) : 0
    }));

    const populated = days.filter(d => d.samples > 0);
    const sorted = [...populated].sort((a, b) => b.deltaPct - a.deltaPct);
    const bestSellDay = sorted[0] ?? null;
    const bestBuyDay = sorted[sorted.length - 1] ?? null;
    const spreadPct =
      bestSellDay && bestBuyDay
        ? Math.max(0, round1(((1 + bestSellDay.deltaPct / 100) / Math.max(0.3, 1 + bestBuyDay.deltaPct / 100) - 1) * 100))
        : 0;

    return {
      category: meta.id,
      label: meta.label,
      itemCount: b.itemCount,
      days,
      bestSellDay,
      bestBuyDay,
      spreadPct
    };
  });

  swings.sort(
    (a, b) =>
      b.estExtraProfit * Math.log10(b.demand + 2) - a.estExtraProfit * Math.log10(a.demand + 2) ||
      b.weeklySpreadPct - a.weeklySpreadPct
  );
  allItems.sort(
    (a, b) =>
      Math.max(0, b.sellerHoldGain) * Math.log10(b.demand + 2) -
        Math.max(0, a.sellerHoldGain) * Math.log10(a.demand + 2) ||
      b.demand - a.demand
  );

  const sellNowCount = swings.filter(s => s.timing.action === "sell-now").length;
  const holdCount = swings.filter(s => s.timing.action === "hold").length;
  const buyDipCount = swings.filter(s => s.timing.action === "buy-dip").length;

  const allProfile = categories[0];
  const raidProfile = categories.find(c => c.category === "consumable");
  const todayAll = allProfile.days.find(d => d.dow === todayDow);
  const bestAll = allProfile.bestSellDay;
  const buyAll = allProfile.bestBuyDay;
  const bestRaid = raidProfile?.bestSellDay ?? bestAll;

  if (analyzedItems === 0 || !bestAll || !buyAll) {
    return {
      todayDow,
      categories,
      swings,
      allItems,
      analyzedItems,
      sellNowCount,
      holdCount,
      buyDipCount,
      verdictTitle: "Insufficient 28-day liquid history",
      verdictSubtitle: "Not enough liquid items with 14+ days of EU PvP Horde history to map weekly sell peaks.",
      verdictTone: "fair"
    };
  }

  let verdictTone: SellTimingAction = "fair";
  let verdictTitle = `${WEEKDAY_FULL[todayDow]}: Balanced Market`;
  let verdictSubtitle = `Peak sell day across ${analyzedItems.toLocaleString()} liquid items is ${bestAll.fullLabel} (${bestAll.deltaPct >= 0 ? "+" : ""}${bestAll.deltaPct.toFixed(1)}%), while ${buyAll.fullLabel} is cheapest for restocking.`;

  if (bestAll && todayDow === bestAll.dow) {
    verdictTone = "sell-now";
    verdictTitle = `${WEEKDAY_FULL[todayDow]}: Prime Sell Day`;
    verdictSubtitle = `Historically the highest-paying day of the week across EU PvP Horde (${bestAll.deltaPct >= 0 ? "+" : ""}${bestAll.deltaPct.toFixed(1)}% market-wide${bestRaid ? `, ${bestRaid.deltaPct >= 0 ? "+" : ""}${bestRaid.deltaPct.toFixed(1)}% on consumables` : ""}). List stock before evening undercut waves.`;
  } else if (buyAll && todayDow === buyAll.dow) {
    verdictTone = "buy-dip";
    verdictTitle = `${WEEKDAY_FULL[todayDow]}: Buyer's Dip — Hold High-Value Stock`;
    verdictSubtitle = `${WEEKDAY_FULL[todayDow]} is historically the cheapest day (${buyAll.deltaPct.toFixed(1)}%). Great day to snipe dips & stock mats; hold raid consumables for ${bestRaid?.fullLabel ?? "Wednesday"}.`;
  } else if (todayAll && bestAll && bestAll.deltaPct - todayAll.deltaPct >= 1.5) {
    verdictTone = "hold";
    verdictTitle = `${WEEKDAY_FULL[todayDow]}: Pre-Peak Build — Hold Consumables for ${bestRaid?.label ?? "Wed"}`;
    verdictSubtitle = `Today tracks ${todayAll.deltaPct >= 0 ? "+" : ""}${todayAll.deltaPct.toFixed(1)}% vs rolling median. Selling on ${bestAll.fullLabel} (${bestAll.deltaPct >= 0 ? "+" : ""}${bestAll.deltaPct.toFixed(1)}%) historically captures an extra +${(bestAll.deltaPct - todayAll.deltaPct).toFixed(1)}% market-wide.`;
  }

  return {
    todayDow,
    categories,
    swings,
    allItems,
    analyzedItems,
    sellNowCount,
    holdCount,
    buyDipCount,
    verdictTitle,
    verdictSubtitle,
    verdictTone
  };
}

// 10m cache for the combined 6-benchmark intraday market clock
const benchmarkClockCache = new Map<number, { at: number; data: HourlySellTiming | null }>();
const BENCHMARK_TTL_MS = 10 * 60_000;

export async function fetchMarketIntradayClock(
  houseId: number,
  nowMs: number = Date.now()
): Promise<HourlySellTiming | null> {
  const hit = benchmarkClockCache.get(houseId);
  if (hit && Date.now() - hit.at < BENCHMARK_TTL_MS) {
    return hit.data ? { ...hit.data, currentHour: new Date(nowMs).getHours() } : null;
  }

  const settled = await Promise.allSettled(
    INTRADAY_BENCHMARK_ITEMS.map(item => fetchItemHourlyHistory(item.id, houseId, "7d"))
  );
  const fulfilled = settled.filter(
    (r): r is PromiseFulfilledResult<HistoryPoint[]> => r.status === "fulfilled"
  );
  if (fulfilled.length === 0) {
    throw new Error("Unable to reach Umbral Market hourly history");
  }
  const series = fulfilled
    .filter(r => r.value.length >= 24)
    .map(r => r.value);

  const computed = computeHourlySellTiming(series, nowMs);
  benchmarkClockCache.set(houseId, { at: Date.now(), data: computed });
  return computed;
}
