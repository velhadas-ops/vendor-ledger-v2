import { Fragment, useEffect, useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  CalendarClock,
  ChevronDown,
  ChevronRight,
  Clock,
  Download,
  EyeOff,
  Search,
  Star,
  TrendingUp
} from "lucide-react";
import { DualHousePrice } from "../components/DualHousePrice.tsx";
import { DeskHero } from "../components/DeskHero.tsx";
import { ItemIcon, rarityTextClass } from "../components/ItemIcon.tsx";
import { Money } from "../components/Money.tsx";
import { PriceHistoryChart } from "../components/PriceHistoryChart.tsx";
import { DESK_ICONS } from "../components/WowIcon.tsx";
import { downloadCsv } from "../domain/csv.ts";
import {
  fetchMarketIntradayClock,
  INTRADAY_BENCHMARK_ITEMS,
  WEEKDAY_FULL,
  WEEKDAY_ORDER,
  WEEKDAY_SHORT,
  type HourlySellTiming,
  type MarketSeasonalityReport,
  type SellTimingAction,
  type TimingCategory,
  type WeeklySwingItem
} from "../domain/sellTiming.ts";

interface SellTimingViewProps {
  report: MarketSeasonalityReport;
  hordeHouseId: number;
  bwHouseId?: number;
  bwHistoryMap?: Map<number, import("../domain/history.ts").ItemHistorySummary> | null;
  bwMetaMap?: Map<number, import("../domain/history.ts").BwHouseMeta> | null;
  historyLoading: boolean;
  watchlistSet: ReadonlySet<number>;
  ignoredSet: ReadonlySet<number>;
  onToggleWatchlist: (id: number) => void;
  onToggleIgnore: (id: number) => void;
}

type SortKey = "profit" | "spread" | "demand" | "floor";

const ACTION_META: Record<
  SellTimingAction,
  { badge: string; label: string; dot: string }
> = {
  "sell-now": {
    badge: "bg-[#8fd494]/16 text-[#9ee0ad] border-[#8fd494]/40",
    label: "Sell Now",
    dot: "bg-[#8fd494]"
  },
  hold: {
    badge: "bg-[#f3c95f]/14 text-[#ffdf8e] border-[#f3c95f]/40",
    label: "Hold",
    dot: "bg-[#f3c95f]"
  },
  "buy-dip": {
    badge: "bg-[#72b5e8]/15 text-[#9fd0f5] border-[#72b5e8]/40",
    label: "Buy Dip",
    dot: "bg-[#72b5e8]"
  },
  fair: {
    badge: "bg-[#1a202b] text-[#9aa5b4] border-[rgba(168,186,206,0.2)]",
    label: "Fair",
    dot: "bg-[#667080]"
  }
};

const CAT_BADGES: Record<Exclude<TimingCategory, "all">, string> = {
  consumable: "Consumable",
  "trade-goods": "Trade Goods",
  recipe: "Recipe",
  gear: "BoE Gear"
};

function formatStockDaysLabel(days: number | null): string {
  if (days === null || !Number.isFinite(days)) return "—";
  if (days < 1) return "<1d stock";
  if (days < 10) return `${days.toFixed(1)}d stock`;
  return `${Math.round(days)}d stock`;
}

function heatCellClass(deltaPct: number, isBest: boolean, isBuy: boolean): string {
  if (isBest && deltaPct >= 1.5) {
    return "bg-[#8fd494]/20 border-[#8fd494]/45 text-[#b4ecc0]";
  }
  if (deltaPct >= 2) {
    return "bg-[#8fd494]/14 border-[#8fd494]/30 text-[#9ee0ad]";
  }
  if (deltaPct >= 0.8) {
    return "bg-[#8fd494]/7 border-[#8fd494]/18 text-[#c2dfc7]";
  }
  if (isBuy && deltaPct <= -0.5) {
    return "bg-[#72b5e8]/18 border-[#72b5e8]/42 text-[#aad7fa]";
  }
  if (deltaPct <= -0.8) {
    return "bg-[#72b5e8]/10 border-[#72b5e8]/24 text-[#9fd0f5]";
  }
  return "bg-[#11151d] border-[rgba(168,186,206,0.1)] text-[#9aa5b4]";
}

export function SellTimingView({
  report,
  hordeHouseId,
  bwHouseId = 116,
  bwHistoryMap,
  bwMetaMap,
  historyLoading,
  watchlistSet,
  ignoredSet,
  onToggleWatchlist,
  onToggleIgnore
}: SellTimingViewProps) {
  const [category, setCategory] = useState<TimingCategory>("all");
  const [actionFilter, setActionFilter] = useState<"all" | SellTimingAction>("all");
  const [peakDayFilter, setPeakDayFilter] = useState<number | "all">("all");
  const [minDemand, setMinDemand] = useState<number>(5);
  const [minSpread, setMinSpread] = useState<number>(6);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortKey>("profit");
  const [direction, setDirection] = useState<"asc" | "desc">("desc");
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [pageSize, setPageSize] = useState(60);

  // Intraday 24-hour market clock (6 EU PvP benchmarks, cached 10m)
  const [clock, setClock] = useState<HourlySellTiming | null>(null);
  const [clockLoading, setClockLoading] = useState(false);
  const [clockErr, setClockErr] = useState("");
  const [hoverHour, setHoverHour] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    setClockLoading(true);
    setClockErr("");
    void fetchMarketIntradayClock(hordeHouseId)
      .then(data => {
        if (alive) setClock(data);
      })
      .catch(() => {
        if (alive) setClockErr("Unable to load 7d hourly benchmark clock right now.");
      })
      .finally(() => {
        if (alive) setClockLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [hordeHouseId]);

  const toggleSort = (key: SortKey) => {
    if (sort === key) {
      setDirection(d => (d === "desc" ? "asc" : "desc"));
    } else {
      setSort(key);
      setDirection("desc");
    }
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    // When searching by name/ID or choosing "All (incl. steady)", search across ALL analyzed items
    // (including steady/cooldown items like Mooncloth, Runecloth, Cured Rugged Hide) instead of only big-swing plays.
    const pool = q || minSpread === 0 ? report.allItems : report.swings;
    const list = pool.filter(item => {
      if (ignoredSet.has(item.id)) return false;
      if (q) {
        if (!item.name.toLowerCase().includes(q) && String(item.id) !== q) return false;
        if (category !== "all" && item.category !== category) return false;
        if (actionFilter !== "all" && item.timing.action !== actionFilter) return false;
        return true;
      }
      if (category !== "all" && item.category !== category) return false;
      if (actionFilter !== "all" && item.timing.action !== actionFilter) return false;
      if (peakDayFilter !== "all" && item.sellDay.dow !== peakDayFilter) return false;
      if (item.demand < minDemand) return false;
      if (minSpread > 0 && item.weeklySpreadPct < minSpread) return false;
      return true;
    });

    const dir = direction === "asc" ? 1 : -1;
    return [...list].sort((a, b) => {
      const av =
        sort === "profit"
          ? a.estExtraProfit > 0 ? a.estExtraProfit : a.sellerHoldGain
          : sort === "spread"
            ? a.weeklySpreadPct
            : sort === "demand"
              ? a.demand
              : a.floor;
      const bv =
        sort === "profit"
          ? b.estExtraProfit > 0 ? b.estExtraProfit : b.sellerHoldGain
          : sort === "spread"
            ? b.weeklySpreadPct
            : sort === "demand"
              ? b.demand
              : b.floor;
      return (av - bv) * dir || b.demand - a.demand;
    });
  }, [
    report.swings,
    report.allItems,
    ignoredSet,
    category,
    actionFilter,
    peakDayFilter,
    minDemand,
    minSpread,
    query,
    sort,
    direction
  ]);

  const swingSummary = useMemo(() => {
    const pool = minSpread === 0 ? report.allItems : report.swings;
    let total = 0;
    let sellNowCount = 0;
    let holdCount = 0;
    let buyDipCount = 0;
    for (const item of pool) {
      if (ignoredSet.has(item.id)) continue;
      if (item.demand < minDemand) continue;
      if (minSpread > 0 && item.weeklySpreadPct < minSpread) continue;
      total++;
      if (item.timing.action === "sell-now") sellNowCount++;
      else if (item.timing.action === "hold") holdCount++;
      else if (item.timing.action === "buy-dip") buyDipCount++;
    }
    return { total, sellNowCount, holdCount, buyDipCount };
  }, [report.swings, report.allItems, ignoredSet, minDemand, minSpread]);

  const visible = filtered.slice(0, pageSize);
  const allProfile = report.categories[0];
  const raidProfile = report.categories.find(c => c.category === "consumable");
  const activeHourStat =
    clock && hoverHour !== null
      ? clock.hours[hoverHour]
      : clock
        ? clock.hours[clock.currentHour]
        : null;

  const isInWindow = (hour: number, start: number) =>
    hour === start || hour === (start + 1) % 24 || hour === (start + 2) % 24;

  const exportCsv = () => {
    downloadCsv(
      `vendor-ledger-sell-timing-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        "Item ID",
        "Name",
        "Category",
        "Action",
        "Horde Floor (copper)",
        "BW Floor (copper)",
        "Buy Day",
        "Buy Day Med",
        "Sell Day",
        "Sell Day Med",
        "Weekly Uplift %",
        "Est Extra Profit (copper)",
        "Daily Sold"
      ],
      filtered.map(r => [
        r.id,
        r.name,
        r.category,
        r.timing.actionLabel,
        r.floor,
        r.bwFloor ?? "",
        r.buyDay.fullLabel,
        r.buyDayMed,
        r.sellDay.fullLabel,
        r.sellDayMed,
        r.weeklySpreadPct,
        r.estExtraProfit,
        r.demand.toFixed(1)
      ])
    );
  };

  const renderSortIcon = (key: SortKey) => {
    if (sort !== key) return null;
    return direction === "desc" ? (
      <ArrowDown className="w-3 h-3 inline ml-0.5 text-[#f3c95f]" />
    ) : (
      <ArrowUp className="w-3 h-3 inline ml-0.5 text-[#f3c95f]" />
    );
  };

  const maxAbsHourDelta = useMemo(() => {
    if (!clock) return 4;
    return Math.max(3, ...clock.hours.map(h => Math.abs(h.deltaPct)));
  }, [clock]);

  return (
    <div className="space-y-4">
      <DeskHero
        icon={DESK_ICONS.timing}
        eyebrow="EU PvP Horde · Sell Timing"
        eyebrowRight={`${report.analyzedItems.toLocaleString()} Liquid Items (28d Detrended)`}
        title="Best Days & Hours to Sell"
        description="Detrended weekly peaks and live 24-hour intraday windows computed from Umbral Market EU PvP Horde history so you list into peak demand instead of weekend or overnight undercuts."
        accentRgba="rgba(143,212,148,0.13)"
        actions={
          <button
            type="button"
            onClick={exportCsv}
            disabled={!filtered.length}
            className="fv-btn-gold px-3 py-1.5 rounded-[7px] text-[11.5px] font-semibold inline-flex items-center gap-1.5 disabled:opacity-45 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV ({filtered.length})
          </button>
        }
      >
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 mt-3.5">
          <div className="fv-kpi px-3.5 py-2.5">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#848e9c]">
              Best Sell Day
            </div>
            <div className="text-[18px] font-bold text-[#9ee0ad] leading-tight mt-1">
              {allProfile?.bestSellDay ? allProfile.bestSellDay.fullLabel : "—"}
            </div>
            <div className="text-[11px] text-[#848e9c] mt-0.5 tabular">
              {allProfile?.bestSellDay
                ? `${allProfile.bestSellDay.deltaPct >= 0 ? "+" : ""}${allProfile.bestSellDay.deltaPct.toFixed(1)}% mkt${raidProfile?.bestSellDay ? ` · ${raidProfile.bestSellDay.label} ${raidProfile.bestSellDay.deltaPct >= 0 ? "+" : ""}${raidProfile.bestSellDay.deltaPct.toFixed(1)}% consumes` : ""}`
                : "Loading 28d history"}
            </div>
          </div>

          <div className="fv-kpi px-3.5 py-2.5">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#848e9c]">
              Cheapest Buy Day
            </div>
            <div className="text-[18px] font-bold text-[#9fd0f5] leading-tight mt-1">
              {allProfile?.bestBuyDay ? allProfile.bestBuyDay.fullLabel : "—"}
            </div>
            <div className="text-[11px] text-[#848e9c] mt-0.5 tabular">
              {allProfile?.bestBuyDay
                ? `${allProfile.bestBuyDay.deltaPct >= 0 ? "+" : ""}${allProfile.bestBuyDay.deltaPct.toFixed(1)}% vs 7d rolling median`
                : "Loading 28d history"}
            </div>
          </div>

          <div className="fv-kpi px-3.5 py-2.5">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#848e9c]">
              Peak Sell Hours
            </div>
            <div className="text-[18px] font-bold text-[#e4c2ff] leading-tight mt-1 tabular">
              {clock ? clock.bestWindowLabel : clockLoading ? "Loading…" : "—"}
            </div>
            <div className="text-[11px] text-[#848e9c] mt-0.5 tabular">
              {clock
                ? `${clock.tzLabel} · ${clock.bestWindowDeltaPct >= 0 ? "+" : ""}${clock.bestWindowDeltaPct.toFixed(1)}% vs low ${clock.buyWindowLabel}`
                : "6 EU PvP Horde raid benchmarks"}
            </div>
          </div>

          <div className="fv-kpi px-3.5 py-2.5">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#848e9c]">
              Weekly Swing Plays
            </div>
            <div className="text-[18px] font-bold text-[#f1efe9] leading-tight mt-1 tabular">
              {swingSummary.total.toLocaleString()}
            </div>
            <div className="text-[11px] text-[#848e9c] mt-0.5 tabular">
              {swingSummary.sellNowCount} sell now · {swingSummary.holdCount} hold · {swingSummary.buyDipCount} buy dip
            </div>
          </div>
        </div>
      </DeskHero>

      {/* Right Now Market Verdict Banner */}
      <div
        className={`px-4 py-3 rounded-[10px] border flex flex-wrap items-center justify-between gap-3 ${
          report.verdictTone === "sell-now"
            ? "bg-[#8fd494]/8 border-[#8fd494]/35"
            : report.verdictTone === "buy-dip"
              ? "bg-[#72b5e8]/8 border-[#72b5e8]/35"
              : report.verdictTone === "hold"
                ? "bg-[#f3c95f]/8 border-[#f3c95f]/35"
                : "bg-[#11151d] border-[rgba(168,186,206,0.16)]"
        }`}
      >
        <div className="flex items-start gap-2.5 min-w-0">
          <CalendarClock className="w-4 h-4 text-[#f3c95f] shrink-0 mt-0.5" />
          <div className="min-w-0">
            <div className="text-[12.5px] font-bold text-[#f1efe9] leading-snug">
              {report.verdictTitle}
            </div>
            <p className="text-[11.5px] text-[#aeb7c4] leading-relaxed mt-0.5">
              {report.verdictSubtitle}
              {clock && (
                <>
                  {" "}
                  Intraday peak window:{" "}
                  <strong className="text-[#9ee0ad]">
                    {clock.bestWindowLabel} {clock.tzLabel}
                  </strong>{" "}
                  (cheapest listing hours:{" "}
                  <strong className="text-[#9fd0f5]">{clock.buyWindowLabel}</strong>).
                </>
              )}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setActionFilter(prev => (prev === "sell-now" ? "all" : "sell-now"))}
            className={`px-2.5 py-1 rounded-[6px] text-[11px] font-semibold border cursor-pointer ${
              actionFilter === "sell-now"
                ? "bg-[#8fd494]/20 text-[#9ee0ad] border-[#8fd494]/45"
                : "bg-[#0d1118] text-[#c5cbd6] border-[rgba(168,186,206,0.18)] hover:border-[#8fd494]/40"
            }`}
          >
            Sell Now ({swingSummary.sellNowCount})
          </button>
          <button
            type="button"
            onClick={() => setActionFilter(prev => (prev === "hold" ? "all" : "hold"))}
            className={`px-2.5 py-1 rounded-[6px] text-[11px] font-semibold border cursor-pointer ${
              actionFilter === "hold"
                ? "bg-[#f3c95f]/20 text-[#ffdf8e] border-[#f3c95f]/45"
                : "bg-[#0d1118] text-[#c5cbd6] border-[rgba(168,186,206,0.18)] hover:border-[#f3c95f]/40"
            }`}
          >
            Hold ({swingSummary.holdCount})
          </button>
        </div>
      </div>

      {/* Top Two-Column Analytics: Weekly Heatmap + 24h Intraday Sell Clock */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3.5 items-stretch">
        {/* Weekly Category Heatmap */}
        <section className="xl:col-span-7 fv-card p-4 flex flex-col justify-between gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[13px] font-bold text-[#f1efe9] flex items-center gap-1.5">
                <TrendingUp className="w-3.5 h-3.5 text-[#8fd494]" />
                Weekly Price Cycle by Category
              </h2>
              <p className="text-[11px] text-[#848e9c] mt-0.5">
                Detrended % vs each item&apos;s rolling 7-day median (removes macro inflation &amp; spike traps). Click a category to filter below.
              </p>
            </div>
            <span className="text-[10.5px] font-semibold text-[#ffdf8e] px-2 py-0.5 rounded-[5px] bg-[#f3c95f]/10 border border-[#f3c95f]/30">
              Today: {WEEKDAY_SHORT[report.todayDow]}
            </span>
          </div>

          {historyLoading && report.analyzedItems === 0 ? (
            <div className="h-[190px] grid place-items-center text-[12px] text-[#909aa8]">
              Analyzing 28 days of EU PvP Horde market history…
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-separate border-spacing-y-1 text-[11px]">
                <thead>
                  <tr className="text-[10px] uppercase tracking-wider text-[#7e8896]">
                    <th className="text-left font-bold pb-1 pr-2 whitespace-nowrap">Category</th>
                    {WEEKDAY_ORDER.map(dow => (
                      <th
                        key={dow}
                        className={`text-center font-bold pb-1 px-0.5 whitespace-nowrap ${
                          dow === report.todayDow ? "text-[#ffdf8e]" : ""
                        }`}
                      >
                        {WEEKDAY_SHORT[dow]}
                      </th>
                    ))}
                    <th className="text-right font-bold pb-1 pl-2 whitespace-nowrap">Peak / Low</th>
                  </tr>
                </thead>
                <tbody>
                  {report.categories.map(row => {
                    const selected = category === row.category;
                    return (
                      <tr
                        key={row.category}
                        onClick={() => setCategory(row.category)}
                        className={`cursor-pointer transition-colors ${
                          selected ? "bg-[#f3c95f]/6" : "hover:bg-[#141923]"
                        }`}
                      >
                        <td className="py-1 pr-2 rounded-l-[6px] whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                selected ? "bg-[#f3c95f]" : "bg-[#3a4454]"
                              }`}
                            />
                            <span
                              className={`font-semibold ${
                                selected ? "text-[#ffdf8e]" : "text-[#e4e8ef]"
                              }`}
                            >
                              {row.label}
                            </span>
                            <span className="text-[10px] text-[#667080] tabular">
                              ({row.itemCount})
                            </span>
                          </div>
                        </td>
                        {row.days.map(d => {
                          const isBest = row.bestSellDay?.dow === d.dow;
                          const isBuy = row.bestBuyDay?.dow === d.dow;
                          const isToday = d.dow === report.todayDow;
                          return (
                            <td key={d.dow} className="px-0.5 py-0.5">
                              <div
                                title={`${row.label} · ${d.fullLabel}: ${d.deltaPct >= 0 ? "+" : ""}${d.deltaPct.toFixed(1)}% vs 7d rolling median (${d.samples.toLocaleString()} item-days)`}
                                className={`px-1 py-1.5 rounded-[5px] border text-center font-semibold tabular leading-none ${heatCellClass(
                                  d.deltaPct,
                                  isBest,
                                  isBuy
                                )} ${isToday ? "ring-1 ring-[#f3c95f]/70" : ""}`}
                              >
                                {d.samples > 0
                                  ? `${d.deltaPct >= 0 ? "+" : ""}${d.deltaPct.toFixed(1)}%`
                                  : "—"}
                              </div>
                            </td>
                          );
                        })}
                        <td className="py-1 pl-2 rounded-r-[6px] text-right whitespace-nowrap tabular">
                          {row.bestSellDay && row.bestBuyDay ? (
                            <span className="text-[10.5px]">
                              <strong className="text-[#9ee0ad]">{row.bestSellDay.label}</strong>
                              <span className="text-[#596272] mx-1">/</span>
                              <strong className="text-[#9fd0f5]">{row.bestBuyDay.label}</strong>
                            </span>
                          ) : (
                            "—"
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* 24-Hour Intraday Sell Clock */}
        <section className="xl:col-span-5 fv-card p-4 flex flex-col justify-between gap-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-[13px] font-bold text-[#f1efe9] flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-[#c67df7]" />
                24-Hour Intraday Sell Clock
              </h2>
              <p className="text-[11px] text-[#848e9c] mt-0.5">
                7-day hourly cycle across {INTRADAY_BENCHMARK_ITEMS.length} liquid raid &amp; mat benchmarks ({clock?.tzLabel ?? "Local"} time).
              </p>
            </div>
            {clock && (
              <span className="px-2 py-0.5 rounded-[5px] text-[10.5px] font-semibold bg-[#8fd494]/14 text-[#9ee0ad] border border-[#8fd494]/35 tabular">
                Best: {clock.bestWindowLabel}
              </span>
            )}
          </div>

          {clockLoading ? (
            <div className="h-[155px] grid place-items-center text-[11.5px] text-[#909aa8]">
              Loading 7-day hourly EU PvP Horde benchmarks…
            </div>
          ) : clockErr ? (
            <div className="h-[155px] grid place-items-center text-[11.5px] text-[#f07a62]">
              {clockErr}
            </div>
          ) : clock ? (
            <div className="space-y-2.5">
              {/* 24-bar chart centered around 0% */}
              <div
                className="relative h-[118px] px-1 pt-2 pb-1 rounded-[7px] bg-[#0a0d13] border border-[rgba(168,186,206,0.12)] flex items-end gap-[2px]"
                onMouseLeave={() => setHoverHour(null)}
              >
                {/* Zero baseline */}
                <div className="pointer-events-none absolute left-1 right-1 top-1/2 border-t border-dashed border-[rgba(168,186,206,0.18)]" />
                {clock.hours.map(h => {
                  const pct = h.deltaPct;
                  const mag = Math.min(1, Math.abs(pct) / maxAbsHourDelta);
                  const barH = Math.max(4, Math.round(mag * 44));
                  const isSellWin = isInWindow(h.hour, clock.bestWindowStart);
                  const isBuyWin = isInWindow(h.hour, clock.buyWindowStart);
                  const isNow = h.hour === clock.currentHour;
                  const isHover = h.hour === hoverHour;
                  const positive = pct >= 0;

                  const barColor = isSellWin
                    ? "bg-[#8fd494]"
                    : isBuyWin
                      ? "bg-[#72b5e8]"
                      : positive
                        ? "bg-[#8fd494]/55"
                        : "bg-[#66758c]/55";

                  return (
                    <div
                      key={h.hour}
                      onMouseEnter={() => setHoverHour(h.hour)}
                      className={`relative flex-1 h-full flex flex-col items-center justify-center cursor-crosshair rounded-[3px] ${
                        isHover ? "bg-[#f3c95f]/10" : ""
                      }`}
                    >
                      <div className="relative w-full h-[96px]">
                        <div
                          className={`absolute left-[1px] right-[1px] rounded-[2px] transition-all ${barColor} ${
                            isNow ? "ring-1 ring-[#ffdf8e]" : ""
                          }`}
                          style={
                            positive
                              ? { bottom: "50%", height: `${barH}px` }
                              : { top: "50%", height: `${barH}px` }
                          }
                        />
                      </div>
                      {isNow && (
                        <span
                          title="Your current hour"
                          className="w-1.5 h-1.5 rounded-full bg-[#ffdf8e] absolute bottom-0.5"
                        />
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Axis ticks */}
              <div className="flex justify-between text-[9.5px] text-[#667080] tabular px-1">
                <span>00:00</span>
                <span>06:00</span>
                <span>12:00</span>
                <span>18:00</span>
                <span>23:00</span>
              </div>

              {/* Active / Current hour readout */}
              {activeHourStat && (
                <div className="px-2.5 py-2 rounded-[7px] bg-[#0c1017] border border-[rgba(168,186,206,0.12)] flex flex-wrap items-center justify-between gap-2 text-[11px] tabular">
                  <span className="font-semibold text-[#f1efe9]">
                    {activeHourStat.label} {clock.tzLabel}
                    {activeHourStat.hour === clock.currentHour && (
                      <span className="ml-1.5 px-1.5 py-[1px] rounded-[4px] text-[9.5px] bg-[#f3c95f]/15 text-[#ffdf8e] border border-[#f3c95f]/35">
                        NOW
                      </span>
                    )}
                  </span>
                  <div className="flex items-center gap-3">
                    <span className="text-[#909aa8]">
                      Price:{" "}
                      <strong
                        className={
                          activeHourStat.deltaPct >= 0.5
                            ? "text-[#9ee0ad]"
                            : activeHourStat.deltaPct <= -0.5
                              ? "text-[#9fd0f5]"
                              : "text-[#f1efe9]"
                        }
                      >
                        {activeHourStat.deltaPct >= 0 ? "+" : ""}
                        {activeHourStat.deltaPct.toFixed(1)}%
                      </strong>
                    </span>
                    <span className="text-[#909aa8]">
                      AH Supply:{" "}
                      <strong className="text-[#e4e8ef]">
                        {activeHourStat.qtyDeltaPct >= 0 ? "+" : ""}
                        {activeHourStat.qtyDeltaPct.toFixed(0)}%
                      </strong>
                    </span>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-[#848e9c]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-[2px] bg-[#8fd494]" />
                  Sell Peak: <strong className="text-[#c9d3df]">{clock.bestWindowLabel}</strong>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-[2px] bg-[#72b5e8]" />
                  Buy Dip: <strong className="text-[#c9d3df]">{clock.buyWindowLabel}</strong>
                </span>
                <span className="tabular text-[#9ee0ad] font-semibold">
                  +{clock.intradaySpreadPct.toFixed(1)}% swing
                </span>
              </div>
            </div>
          ) : null}
        </section>
      </div>

      {/* Filter Bar + Weekly Swing Plays Table */}
      <section className="fv-card overflow-hidden">
        <div className="p-3.5 border-b border-[rgba(168,186,206,0.12)] space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[13px] font-bold text-[#f1efe9]">
                Item-by-Item Weekly Sell Timing ({filtered.length.toLocaleString()})
              </h2>
              <p className="text-[11px] text-[#848e9c]">
                {query.trim()
                  ? `Searching all ${report.allItems.length.toLocaleString()} tracked items (including steady/cooldown items like Mooncloth & Runecloth). Click any row for its 28-day chart & 7-day hourly clock.`
                  : "Detrended market clearing prices (mkt) — filters out single-stack snipes. Type any item name (e.g. Mooncloth) to check its sell timing even if steady."}
              </p>
            </div>

            {/* Search */}
            <div className="relative w-full sm:w-[240px]">
              <Search className="w-3.5 h-3.5 text-[#667080] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={query}
                onChange={e => setQuery(e.target.value)}
                placeholder="Filter item name or ID…"
                className="fv-input w-full pl-8 pr-2.5 py-1.5 rounded-[7px] text-[12px]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            {/* Category pills */}
            <div className="inline-flex flex-wrap items-center gap-1 bg-[#0b0e14] p-0.5 rounded-[7px] border border-[rgba(168,186,206,0.12)]">
              {(
                [
                  ["all", "All"],
                  ["consumable", "Consumables"],
                  ["trade-goods", "Trade Goods"],
                  ["recipe", "Recipes"],
                  ["gear", "BoE Gear"]
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setCategory(id)}
                  className={`px-2 py-1 rounded-[5px] font-semibold cursor-pointer ${
                    category === id
                      ? "bg-[#f3c95f]/18 text-[#ffdf8e]"
                      : "text-[#8e98a6] hover:text-[#f1efe9]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Action filter */}
            <div className="inline-flex flex-wrap items-center gap-1 bg-[#0b0e14] p-0.5 rounded-[7px] border border-[rgba(168,186,206,0.12)]">
              {(
                [
                  ["all", "Any Action"],
                  ["sell-now", "Sell Now"],
                  ["hold", "Hold"],
                  ["buy-dip", "Buy Dip"]
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActionFilter(id)}
                  className={`px-2 py-1 rounded-[5px] font-semibold cursor-pointer ${
                    actionFilter === id
                      ? "bg-[#8fd494]/18 text-[#9ee0ad]"
                      : "text-[#8e98a6] hover:text-[#f1efe9]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Peak Sell Day dropdown */}
            <label className="inline-flex items-center gap-1.5 text-[#8e98a6]">
              <span>Peak Day</span>
              <select
                value={peakDayFilter}
                onChange={e =>
                  setPeakDayFilter(e.target.value === "all" ? "all" : Number(e.target.value))
                }
                className="fv-input px-2 py-1 rounded-[6px] text-[11px] font-semibold"
              >
                <option value="all">Any</option>
                {WEEKDAY_ORDER.map(d => (
                  <option key={d} value={d}>
                    {WEEKDAY_FULL[d]}
                  </option>
                ))}
              </select>
            </label>

            <label className="inline-flex items-center gap-1.5 text-[#8e98a6]">
              <span>Min Sold/d</span>
              <select
                value={minDemand}
                onChange={e => setMinDemand(Number(e.target.value))}
                className="fv-input px-2 py-1 rounded-[6px] text-[11px] font-semibold tabular"
              >
                <option value={1}>1+</option>
                <option value={3}>3+</option>
                <option value={5}>5+</option>
                <option value={15}>15+</option>
                <option value={40}>40+</option>
              </select>
            </label>

            <label className="inline-flex items-center gap-1.5 text-[#8e98a6]">
              <span>Min Spread</span>
              <select
                value={minSpread}
                onChange={e => setMinSpread(Number(e.target.value))}
                className="fv-input px-2 py-1 rounded-[6px] text-[11px] font-semibold tabular"
              >
                <option value={0}>All (incl. steady)</option>
                <option value={6}>6%+</option>
                <option value={10}>10%+</option>
                <option value={15}>15%+</option>
                <option value={25}>25%+</option>
              </select>
            </label>

            <label className="inline-flex items-center gap-1.5 text-[#8e98a6] ml-auto">
              <span>Sort</span>
              <select
                value={sort}
                onChange={e => {
                  setSort(e.target.value as SortKey);
                  setDirection("desc");
                }}
                className="fv-input px-2 py-1 rounded-[6px] text-[11px] font-semibold"
              >
                <option value="profit">Extra Profit</option>
                <option value="spread">Weekly Uplift %</option>
                <option value="demand">Daily Sold</option>
                <option value="floor">Live Floor</option>
              </select>
            </label>
          </div>
        </div>

        {/* Data Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="fv-table-head">
              <tr>
                <th className="py-2.5 pl-3 pr-2">Item</th>
                <th className="py-2.5 px-2">Right Now</th>
                <th
                  onClick={() => toggleSort("floor")}
                  className="py-2.5 px-2 text-right cursor-pointer hover:text-[#f1efe9]"
                >
                  Horde / BW {renderSortIcon("floor")}
                </th>
                <th className="py-2.5 px-2 text-right">Buy Day</th>
                <th className="py-2.5 px-2 text-right">Sell Day</th>
                <th
                  onClick={() => toggleSort("profit")}
                  className="py-2.5 px-2 text-right cursor-pointer hover:text-[#f1efe9]"
                >
                  Extra Profit / Uplift {renderSortIcon("profit")}
                </th>
                <th
                  onClick={() => toggleSort("demand")}
                  className="py-2.5 pl-2 pr-3 text-right cursor-pointer hover:text-[#f1efe9]"
                >
                  Sold/d {renderSortIcon("demand")}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[rgba(168,186,206,0.08)] text-[12px]">
              {visible.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-[#848e9c]">
                    {historyLoading
                      ? "Loading 28-day EU PvP Horde price history…"
                      : "No items match these timing filters. Try lowering Min Spread or Min Sold/d."}
                  </td>
                </tr>
              ) : (
                visible.map((item: WeeklySwingItem) => {
                  const open = expandedId === item.id;
                  const starred = watchlistSet.has(item.id);
                  const act = ACTION_META[item.timing.action];
                  return (
                    <Fragment key={item.id}>
                      <tr
                        onClick={() => setExpandedId(open ? null : item.id)}
                        className={`cursor-pointer transition-colors ${
                          open ? "bg-[#151b26]" : "hover:bg-[#121721]"
                        }`}
                      >
                        <td className="py-2.5 pl-3 pr-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-[#667080] shrink-0">
                              {open ? (
                                <ChevronDown className="w-3.5 h-3.5" />
                              ) : (
                                <ChevronRight className="w-3.5 h-3.5" />
                              )}
                            </span>
                            <button
                              type="button"
                              onClick={e => {
                                e.stopPropagation();
                                onToggleWatchlist(item.id);
                              }}
                              aria-label={starred ? "Remove from watchlist" : "Add to watchlist"}
                              className={`shrink-0 cursor-pointer ${
                                starred
                                  ? "text-[#f3c95f]"
                                  : "text-[#495364] hover:text-[#c9a36b]"
                              }`}
                            >
                              <Star className={`w-3.5 h-3.5 ${starred ? "fill-current" : ""}`} />
                            </button>
                            <ItemIcon
                              icon={item.icon}
                              quality={item.quality}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <div
                                data-wow-item-id={item.id}
                                data-wow-item-name={item.name}
                                className={`font-semibold truncate max-w-[205px] ${rarityTextClass(
                                  item.quality
                                )}`}
                              >
                                {item.name}
                              </div>
                              <div className="text-[10.5px] text-[#788290] flex items-center gap-1.5">
                                <span>{CAT_BADGES[item.category]}</span>
                                {item.timing.confidence === "high" && (
                                  <span className="text-[#8fd494]">· High conf</span>
                                )}
                                {item.timing.confidence === "flat" && (
                                  <span className="text-[#9fd0f5]">· Steady all week</span>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="py-2.5 px-2 whitespace-nowrap">
                          <span
                            title={item.timing.actionDetail}
                            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[5px] border text-[10.5px] font-semibold ${act.badge}`}
                          >
                            <span className={`w-1.5 h-1.5 rounded-full ${act.dot}`} />
                            {item.timing.actionLabel}
                          </span>
                        </td>

                        <td className="py-2 px-2 text-right whitespace-nowrap">
                          <DualHousePrice
                            hordeFloor={item.floor}
                            bwFloor={item.bwFloor}
                            bwMeta={bwMetaMap?.get(item.id) ?? null}
                            mode="buy"
                          />
                        </td>

                        <td className="py-2.5 px-2 text-right whitespace-nowrap tabular">
                          <div className="text-[11px] font-bold text-[#9fd0f5]">
                            {item.buyDay.label}{" "}
                            <span className="font-normal text-[#788290]">
                              ({item.buyDay.deltaPct >= 0 ? "+" : ""}
                              {item.buyDay.deltaPct.toFixed(0)}%)
                            </span>
                          </div>
                          <div className="text-[10.5px] text-[#848e9c]">
                            <Money value={item.buyDayMed} size="sm" tone="muted" />
                          </div>
                        </td>

                        <td className="py-2.5 px-2 text-right whitespace-nowrap tabular">
                          <div className="text-[11px] font-bold text-[#9ee0ad]">
                            {item.sellDay.label}{" "}
                            <span className="font-normal text-[#788290]">
                              ({item.sellDay.deltaPct >= 0 ? "+" : ""}
                              {item.sellDay.deltaPct.toFixed(0)}%)
                            </span>
                          </div>
                          <div className="text-[10.5px] text-[#848e9c]">
                            <Money value={item.sellDayMed} size="sm" tone="muted" />
                          </div>
                        </td>

                        <td className="py-2.5 px-2 text-right whitespace-nowrap tabular">
                          {item.estExtraProfit > 0 ? (
                            <>
                              <Money value={item.estExtraProfit} size="sm" tone="positive" sign="+" />
                              <div className="text-[10.5px] font-semibold text-[#9ee0ad]/85 mt-0.5">
                                +{item.weeklySpreadPct.toFixed(1)}%{" "}
                                <span className="font-normal text-[#667080]">(−5% AH)</span>
                              </div>
                            </>
                          ) : (
                            <>
                              <Money value={item.sellerHoldGain} size="sm" tone="muted" sign="+" />
                              <div className="text-[10.5px] font-semibold text-[#9fd0f5]/85 mt-0.5">
                                +{item.weeklySpreadPct.toFixed(1)}%{" "}
                                <span className="font-normal text-[#667080]">(hold vs dip)</span>
                              </div>
                            </>
                          )}
                        </td>

                        <td className="py-2.5 pl-2 pr-3 text-right whitespace-nowrap tabular">
                          <div className="font-semibold text-[#e4e8ef]">
                            {item.demand >= 10 ? Math.round(item.demand) : item.demand.toFixed(1)}/d
                          </div>
                          <div className="text-[10px] text-[#788290]">
                            {formatStockDaysLabel(item.stockDays)}
                          </div>
                          {bwMetaMap?.get(item.id) && (
                            <div
                              title={bwMetaMap.get(item.id)!.reason}
                              className={`text-[10px] font-semibold mt-0.5 ${
                                bwMetaMap.get(item.id)!.sellTone === "fast" || bwMetaMap.get(item.id)!.sellTone === "steady"
                                  ? "text-[#8fd494]"
                                  : bwMetaMap.get(item.id)!.sellTone === "slow"
                                    ? "text-[#d9b066]"
                                    : bwMetaMap.get(item.id)!.sellTone === "dead"
                                      ? "text-[#d99789]"
                                      : "text-[#5f6978]"
                              }`}
                            >
                              {bwMetaMap.get(item.id)!.sellLabel}
                            </div>
                          )}
                        </td>
                      </tr>

                      {open && (
                        <tr className="bg-[#0d1118]">
                          <td colSpan={7} className="px-4 py-3.5">
                            <div className="space-y-3">
                              <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
                                <p className="text-[#c5cbd6]">{item.timing.actionDetail}</p>
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => onToggleWatchlist(item.id)}
                                    className="fv-btn-ghost px-2.5 py-1 rounded-[6px] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <Star
                                      className={`w-3 h-3 ${starred ? "text-[#f3c95f] fill-current" : ""}`}
                                    />
                                    {starred ? "Starred" : "Watch"}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onToggleIgnore(item.id)}
                                    className="fv-btn-ghost px-2.5 py-1 rounded-[6px] text-[11px] font-semibold inline-flex items-center gap-1 text-[#909aa8] hover:text-[#f07a62] cursor-pointer"
                                  >
                                    <EyeOff className="w-3 h-3" />
                                    Hide
                                  </button>
                                </div>
                              </div>

                              <PriceHistoryChart
                                itemId={item.id}
                                houseId={hordeHouseId}
                                summary={item.history}
                                currentFloor={item.floor}
                                bwHouseId={bwHouseId}
                                bwSummary={bwHistoryMap?.get(item.id) ?? null}
                                currentBwFloor={item.bwFloor}
                              />
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {filtered.length > visible.length && (
          <div className="p-3 border-t border-[rgba(168,186,206,0.1)] text-center">
            <button
              type="button"
              onClick={() => setPageSize(s => s + 60)}
              className="fv-btn-ghost px-4 py-1.5 rounded-[7px] text-[11.5px] font-semibold cursor-pointer"
            >
              Show more ({filtered.length - visible.length} remaining)
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
