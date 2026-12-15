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
import { DeskHero, DeskTabs, MetricStrip } from "../components/DeskHero.tsx";
import { DualHousePrice } from "../components/DualHousePrice.tsx";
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
    badge: "bg-[#7fd693]/12 text-[#7fd693] border-[#7fd693]/35",
    label: "Sell Now",
    dot: "bg-[#7fd693]"
  },
  hold: {
    badge: "bg-[#e5be67]/12 text-[#e5be67] border-[#e5be67]/35",
    label: "Hold",
    dot: "bg-[#e5be67]"
  },
  "buy-dip": {
    badge: "bg-[#569bf0]/12 text-[#569bf0] border-[#569bf0]/35",
    label: "Buy Dip",
    dot: "bg-[#569bf0]"
  },
  fair: {
    badge: "bg-[rgba(214,177,120,0.06)] text-[#978a73] border-[rgba(214,177,120,0.18)]",
    label: "Fair",
    dot: "bg-[#6e6354]"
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
    return "bg-[#7fd693]/18 border-[#7fd693]/45 text-[#7fd693]";
  }
  if (deltaPct >= 2) {
    return "bg-[#7fd693]/12 border-[#7fd693]/30 text-[#7fd693]";
  }
  if (deltaPct >= 0.8) {
    return "bg-[#7fd693]/6 border-[#7fd693]/18 text-[#c2dfc7]";
  }
  if (isBuy && deltaPct <= -0.5) {
    return "bg-[#569bf0]/18 border-[#569bf0]/40 text-[#569bf0]";
  }
  if (deltaPct <= -0.8) {
    return "bg-[#569bf0]/10 border-[#569bf0]/24 text-[#9fd0f5]";
  }
  return "bg-[#0d0b09] border-[rgba(214,177,120,0.16)] text-[#978a73]";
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

  const [clock, setClock] = useState<HourlySellTiming | null>(null);
  const [clockLoading, setClockLoading] = useState(false);
  const [clockErr, setClockErr] = useState("");
  const [clockNonce, setClockNonce] = useState(0);
  const [hoverHour, setHoverHour] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    setClockLoading(true);
    setClockErr("");
    void fetchMarketIntradayClock(hordeHouseId)
      .then(data => {
        if (alive) setClock(data);
      })
      .catch(err => {
        if (alive) {
          setClockErr(
            err instanceof Error && err.message
              ? err.message
              : "Unable to load 7d hourly benchmark clock right now."
          );
        }
      })
      .finally(() => {
        if (alive) setClockLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [hordeHouseId, clockNonce]);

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
          ? a.estExtraProfit > 0
            ? a.estExtraProfit
            : a.sellerHoldGain
          : sort === "spread"
            ? a.weeklySpreadPct
            : sort === "demand"
              ? a.demand
              : a.floor;
      const bv =
        sort === "profit"
          ? b.estExtraProfit > 0
            ? b.estExtraProfit
            : b.sellerHoldGain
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
      <ArrowDown className="w-3 h-3 inline ml-0.5 text-[#e5be67]" />
    ) : (
      <ArrowUp className="w-3 h-3 inline ml-0.5 text-[#e5be67]" />
    );
  };

  const maxAbsHourDelta = useMemo(() => {
    if (!clock) return 4;
    return Math.max(3, ...clock.hours.map(h => Math.abs(h.deltaPct)));
  }, [clock]);

  return (
    <div className="space-y-3">
      <DeskHero
        icon={DESK_ICONS.timing}
        title="Sell Timing"
        description={`28-day detrended weekly peaks and 24h intraday clock across ${report.analyzedItems.toLocaleString()} EU PvP Horde items.`}
        actions={
          <button
            type="button"
            onClick={exportCsv}
            disabled={!filtered.length}
            className="fv-btn-primary h-8 px-3 rounded-[6px] text-xs inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV ({filtered.length})
          </button>
        }
      >
        <MetricStrip
          items={[
            {
              label: "Best sell",
              value: (
                <span className="text-[#7fd693]">
                  {allProfile?.bestSellDay ? allProfile.bestSellDay.fullLabel : "—"}
                </span>
              ),
              sub: allProfile?.bestSellDay
                ? `${allProfile.bestSellDay.deltaPct >= 0 ? "+" : ""}${allProfile.bestSellDay.deltaPct.toFixed(1)}%${raidProfile?.bestSellDay ? ` · ${raidProfile.bestSellDay.label} consumes` : ""}`
                : undefined
            },
            {
              label: "Best buy",
              value: (
                <span className="text-[#569bf0]">
                  {allProfile?.bestBuyDay ? allProfile.bestBuyDay.fullLabel : "—"}
                </span>
              ),
              sub: allProfile?.bestBuyDay
                ? `${allProfile.bestBuyDay.deltaPct >= 0 ? "+" : ""}${allProfile.bestBuyDay.deltaPct.toFixed(1)}%`
                : undefined
            },
            {
              label: "Peak hours",
              value: clock ? clock.bestWindowLabel : clockLoading ? "Loading…" : "—",
              sub: clock ? `${clock.tzLabel} · low ${clock.buyWindowLabel}` : undefined
            },
            {
              label: "Swings",
              value: swingSummary.total.toLocaleString(),
              sub: `${swingSummary.sellNowCount} sell · ${swingSummary.holdCount} hold · ${swingSummary.buyDipCount} dip`
            }
          ]}
        />
      </DeskHero>

      {/* Sleek 1-Row Market Verdict Bar */}
      <div
        className={`fv-panel px-3.5 py-2 flex flex-wrap items-center justify-between gap-2.5 text-xs ${
          report.verdictTone === "sell-now"
            ? "border-[#7fd693]/35"
            : report.verdictTone === "buy-dip"
              ? "border-[#569bf0]/35"
              : report.verdictTone === "hold"
                ? "border-[#e5be67]/35"
                : ""
        }`}
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <CalendarClock className="w-3.5 h-3.5 text-[#e5be67] shrink-0" />
          <span className="font-semibold text-[#f1efe9] shrink-0">
            {!historyLoading && report.analyzedItems === 0 && report.verdictTitle.startsWith("Waiting")
              ? "28-day history unavailable"
              : report.verdictTitle}
          </span>
          <span className="text-[#978a73] truncate">
            {!historyLoading && report.analyzedItems === 0 && report.verdictTitle.startsWith("Waiting")
              ? "28-day history unavailable — retry refresh"
              : report.verdictSubtitle}
            {clock ? ` · Peak ${clock.bestWindowLabel} ${clock.tzLabel}` : ""}
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setActionFilter(prev => (prev === "sell-now" ? "all" : "sell-now"))}
            className={`h-8 px-2.5 rounded-[6px] text-xs font-medium cursor-pointer ${
              actionFilter === "sell-now" ? "fv-pill-active" : "fv-pill"
            }`}
          >
            Sell Now ({swingSummary.sellNowCount})
          </button>
          <button
            type="button"
            onClick={() => setActionFilter(prev => (prev === "hold" ? "all" : "hold"))}
            className={`h-8 px-2.5 rounded-[6px] text-xs font-medium cursor-pointer ${
              actionFilter === "hold" ? "fv-pill-active" : "fv-pill"
            }`}
          >
            Hold ({swingSummary.holdCount})
          </button>
        </div>
      </div>

      {/* Two-Column Analytics: Weekly Heatmap + 24h Intraday Sell Clock */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 items-stretch">
        {/* Weekly Category Heatmap */}
        <section className="xl:col-span-7 fv-panel p-3.5 flex flex-col justify-between gap-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <TrendingUp className="w-3.5 h-3.5 text-[#7fd693]" />
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#f1efe9]">
                Weekly Cycle by Category
              </h2>
              <span className="text-[11px] text-[#6e6354] hidden sm:inline">
                · % vs 7d rolling median
              </span>
            </div>
            <span className="text-[11px] font-medium text-[#e5be67] px-2 py-0.5 rounded-[5px] bg-[#e5be67]/10 border border-[#e5be67]/30">
              Today: {WEEKDAY_SHORT[report.todayDow]}
            </span>
          </div>

          {historyLoading && report.analyzedItems === 0 ? (
            <div className="h-[180px] grid place-items-center text-xs text-[#978a73]">
              Analyzing 28 days of EU PvP Horde history…
            </div>
          ) : !historyLoading && report.analyzedItems === 0 ? (
            <div className="h-[180px] grid place-items-center text-xs text-[#978a73] text-center px-4">
              28-day history unavailable — retry refresh
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-separate border-spacing-y-1 text-[11px]">
                <thead>
                  <tr className="text-[10px] uppercase tracking-wider text-[#978a73]">
                    <th className="text-left font-semibold pb-1 pr-2 whitespace-nowrap">Category</th>
                    {WEEKDAY_ORDER.map(dow => (
                      <th
                        key={dow}
                        className={`text-center font-semibold pb-1 px-0.5 whitespace-nowrap ${
                          dow === report.todayDow ? "text-[#e5be67]" : ""
                        }`}
                      >
                        {WEEKDAY_SHORT[dow]}
                      </th>
                    ))}
                    <th className="text-right font-semibold pb-1 pl-2 whitespace-nowrap">
                      Peak / Low
                    </th>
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
                          selected ? "bg-[#e5be67]/[0.06]" : "hover:bg-[rgba(214,177,120,0.04)]"
                        }`}
                      >
                        <td className="py-1 pr-2 rounded-l-[6px] whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                selected ? "bg-[#e5be67]" : "bg-[#2c231b]"
                              }`}
                            />
                            <span
                              className={`font-medium ${
                                selected ? "text-[#e5be67]" : "text-[#f3e9d7]"
                              }`}
                            >
                              {row.label}
                            </span>
                            <span className="text-[10px] text-[#6e6354] tabular">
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
                                title={`${row.label} · ${d.fullLabel}: ${d.deltaPct >= 0 ? "+" : ""}${d.deltaPct.toFixed(1)}% (${d.samples.toLocaleString()} samples)`}
                                className={`px-1 py-1.5 rounded-[5px] border text-center font-semibold tabular leading-none ${heatCellClass(
                                  d.deltaPct,
                                  isBest,
                                  isBuy
                                )} ${isToday ? "ring-1 ring-[#e5be67]/70" : ""}`}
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
                              <strong className="text-[#7fd693]">{row.bestSellDay.label}</strong>
                              <span className="text-[#6e6354] mx-1">/</span>
                              <strong className="text-[#569bf0]">{row.bestBuyDay.label}</strong>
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
        <section className="xl:col-span-5 fv-panel p-3.5 flex flex-col justify-between gap-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-[#e5be67]" />
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#f1efe9]">
                24h Intraday Clock
              </h2>
              <span className="text-[11px] text-[#6e6354]">
                · {INTRADAY_BENCHMARK_ITEMS.length} benchmarks ({clock?.tzLabel ?? "Local"})
              </span>
            </div>
            {clock && (
              <span className="px-2 py-0.5 rounded-[5px] text-[10.5px] font-semibold bg-[#7fd693]/12 text-[#7fd693] border border-[#7fd693]/35 tabular">
                Peak {clock.bestWindowLabel}
              </span>
            )}
          </div>

          {clockLoading ? (
            <div className="h-[150px] grid place-items-center text-xs text-[#978a73]">
              Loading 7-day hourly benchmarks…
            </div>
          ) : clockErr ? (
            <div className="h-[150px] flex flex-col items-center justify-center gap-2 text-xs text-[#f07a62] text-center px-4">
              <span>{clockErr}</span>
              <button
                type="button"
                onClick={() => setClockNonce(n => n + 1)}
                className="fv-btn-ghost h-7 px-2.5 text-xs font-medium text-[#f3e9d7] cursor-pointer"
              >
                Retry
              </button>
            </div>
          ) : clock ? (
            <div className="space-y-2">
              <div
                className="relative h-[112px] px-1 pt-2 pb-1 rounded-[6px] bg-[#0d0b09] border border-[rgba(214,177,120,0.16)] flex items-end gap-[2px]"
                onMouseLeave={() => setHoverHour(null)}
              >
                <div className="pointer-events-none absolute left-1 right-1 top-1/2 border-t border-dashed border-[rgba(214,177,120,0.24)]" />
                {clock.hours.map(h => {
                  const pct = h.deltaPct;
                  const mag = Math.min(1, Math.abs(pct) / maxAbsHourDelta);
                  const barH = Math.max(4, Math.round(mag * 42));
                  const isSellWin = isInWindow(h.hour, clock.bestWindowStart);
                  const isBuyWin = isInWindow(h.hour, clock.buyWindowStart);
                  const isNow = h.hour === clock.currentHour;
                  const isHover = h.hour === hoverHour;
                  const positive = pct >= 0;

                  const barColor = isSellWin
                    ? "bg-[#7fd693]"
                    : isBuyWin
                      ? "bg-[#569bf0]"
                      : positive
                        ? "bg-[#7fd693]/50"
                        : "bg-[#6e6354]/50";

                  return (
                    <div
                      key={h.hour}
                      onMouseEnter={() => setHoverHour(h.hour)}
                      className={`relative flex-1 h-full flex flex-col items-center justify-center cursor-crosshair rounded-[3px] ${
                        isHover ? "bg-[#e5be67]/12" : ""
                      }`}
                    >
                      <div className="relative w-full h-[90px]">
                        <div
                          className={`absolute left-[1px] right-[1px] rounded-[2px] transition-all ${barColor} ${
                            isNow ? "ring-1 ring-[#e5be67]" : ""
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
                          title="Current hour"
                          className="w-1.5 h-1.5 rounded-full bg-[#e5be67] absolute bottom-0.5"
                        />
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="flex justify-between text-[10px] text-[#6e6354] tabular px-1">
                <span>00:00</span>
                <span>06:00</span>
                <span>12:00</span>
                <span>18:00</span>
                <span>23:00</span>
              </div>

              {activeHourStat && (
                <div className="px-2.5 py-1.5 rounded-[6px] bg-[#0d0b09] border border-[rgba(214,177,120,0.16)] flex flex-wrap items-center justify-between gap-2 text-[11px] tabular">
                  <span className="font-semibold text-[#f1efe9]">
                    {activeHourStat.label} {clock.tzLabel}
                    {activeHourStat.hour === clock.currentHour && (
                      <span className="ml-1.5 px-1.5 py-[1px] rounded-[4px] text-[9.5px] bg-[#e5be67]/14 text-[#e5be67] border border-[#e5be67]/30">
                        NOW
                      </span>
                    )}
                  </span>
                  <div className="flex items-center gap-3">
                    <span className="text-[#978a73]">
                      Price{" "}
                      <strong
                        className={
                          activeHourStat.deltaPct >= 0.5
                            ? "text-[#7fd693]"
                            : activeHourStat.deltaPct <= -0.5
                              ? "text-[#569bf0]"
                              : "text-[#f1efe9]"
                        }
                      >
                        {activeHourStat.deltaPct >= 0 ? "+" : ""}
                        {activeHourStat.deltaPct.toFixed(1)}%
                      </strong>
                    </span>
                    <span className="text-[#978a73]">
                      Supply{" "}
                      <strong className="text-[#f1efe9]">
                        {activeHourStat.qtyDeltaPct >= 0 ? "+" : ""}
                        {activeHourStat.qtyDeltaPct.toFixed(0)}%
                      </strong>
                    </span>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#978a73]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-[2px] bg-[#7fd693]" />
                  Peak <strong className="text-[#f1efe9]">{clock.bestWindowLabel}</strong>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-[2px] bg-[#569bf0]" />
                  Dip <strong className="text-[#f1efe9]">{clock.buyWindowLabel}</strong>
                </span>
                <span className="tabular text-[#7fd693] font-semibold">
                  +{clock.intradaySpreadPct.toFixed(1)}% swing
                </span>
              </div>
            </div>
          ) : null}
        </section>
      </div>

      {/* Filter Bar + Weekly Swing Plays Table */}
      <section className="fv-panel overflow-hidden">
        <div className="p-3 border-b border-[rgba(214,177,120,0.10)] space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#f1efe9]">
                Item Weekly Timing ({filtered.length.toLocaleString()})
              </h2>
              {query.trim() && (
                <span className="text-[11px] text-[#978a73]">
                  Searching all {report.allItems.length.toLocaleString()} items
                </span>
              )}
            </div>

            <div className="fv-inset rounded-[6px] flex items-center gap-2 px-2.5 h-8 w-full sm:w-[240px]">
              <Search className="w-3.5 h-3.5 text-[#978a73] shrink-0" />
              <input
                type="search"
                value={query}
                onChange={e => setQuery(e.target.value)}
                placeholder="Filter item name or ID…"
                className="w-full bg-transparent text-xs text-[#f1efe9] placeholder:text-[#6e6354] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <DeskTabs
              active={category}
              onChange={id => setCategory(id as TimingCategory)}
              tabs={[
                { id: "all", label: "All" },
                { id: "consumable", label: "Consumables" },
                { id: "trade-goods", label: "Trade Goods" },
                { id: "recipe", label: "Recipes" },
                { id: "gear", label: "BoE Gear" }
              ]}
            />

            <DeskTabs
              active={actionFilter}
              onChange={id => setActionFilter(id as "all" | SellTimingAction)}
              tabs={[
                { id: "all", label: "Any" },
                { id: "sell-now", label: "Sell Now" },
                { id: "hold", label: "Hold" },
                { id: "buy-dip", label: "Buy Dip" }
              ]}
            />

            <label className="inline-flex items-center gap-1.5 text-[#978a73]">
              <span>Peak</span>
              <select
                value={peakDayFilter}
                onChange={e =>
                  setPeakDayFilter(e.target.value === "all" ? "all" : Number(e.target.value))
                }
                className="fv-inset h-8 px-2 rounded-[6px] text-xs text-[#f1efe9] font-medium focus:outline-none"
              >
                <option value="all">Any day</option>
                {WEEKDAY_ORDER.map(d => (
                  <option key={d} value={d}>
                    {WEEKDAY_FULL[d]}
                  </option>
                ))}
              </select>
            </label>

            <label className="inline-flex items-center gap-1.5 text-[#978a73]">
              <span>Min /d</span>
              <select
                value={minDemand}
                onChange={e => setMinDemand(Number(e.target.value))}
                className="fv-inset h-8 px-2 rounded-[6px] text-xs text-[#f1efe9] font-medium tabular focus:outline-none"
              >
                <option value={1}>1+</option>
                <option value={3}>3+</option>
                <option value={5}>5+</option>
                <option value={15}>15+</option>
                <option value={40}>40+</option>
              </select>
            </label>

            <label className="inline-flex items-center gap-1.5 text-[#978a73]">
              <span>Spread</span>
              <select
                value={minSpread}
                onChange={e => setMinSpread(Number(e.target.value))}
                className="fv-inset h-8 px-2 rounded-[6px] text-xs text-[#f1efe9] font-medium tabular focus:outline-none"
              >
                <option value={0}>All (incl. steady)</option>
                <option value={6}>6%+</option>
                <option value={10}>10%+</option>
                <option value={15}>15%+</option>
                <option value={25}>25%+</option>
              </select>
            </label>

            <label className="inline-flex items-center gap-1.5 text-[#978a73] ml-auto">
              <span>Sort</span>
              <select
                value={sort}
                onChange={e => {
                  setSort(e.target.value as SortKey);
                  setDirection("desc");
                }}
                className="fv-inset h-8 px-2 rounded-[6px] text-xs text-[#f1efe9] font-medium focus:outline-none"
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
                <th className="py-2.5 pl-3.5 pr-2">Item</th>
                <th className="py-2.5 px-2">Right Now</th>
                <th
                  onClick={() => toggleSort("floor")}
                  className="py-2.5 px-2 text-right cursor-pointer hover:text-[#e5be67]"
                >
                  Horde / BW {renderSortIcon("floor")}
                </th>
                <th className="py-2.5 px-2 text-right">Buy Day</th>
                <th className="py-2.5 px-2 text-right">Sell Day</th>
                <th
                  onClick={() => toggleSort("profit")}
                  className="py-2.5 px-2 text-right cursor-pointer hover:text-[#e5be67]"
                >
                  Extra Profit {renderSortIcon("profit")}
                </th>
                <th
                  onClick={() => toggleSort("demand")}
                  className="py-2.5 pl-2 pr-3.5 text-right cursor-pointer hover:text-[#e5be67]"
                >
                  Sold/d {renderSortIcon("demand")}
                </th>
              </tr>
            </thead>
            <tbody className="text-xs">
              {visible.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-[#978a73]">
                    {historyLoading
                      ? "Loading 28-day EU PvP Horde price history…"
                      : "No items match these filters. Lower Min Spread or Min Sold/d."}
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
                        className={`fv-row cursor-pointer ${open ? "fv-row-open" : ""}`}
                      >
                        <td className="py-2 pl-3.5 pr-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-[#6e6354] shrink-0">
                              {open ? (
                                <ChevronDown className="w-3.5 h-3.5 text-[#e5be67]" />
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
                                  ? "text-[#e5be67]"
                                  : "text-[#6e6354] hover:text-[#e5be67]"
                              }`}
                            >
                              <Star className={`w-3.5 h-3.5 ${starred ? "fill-current" : ""}`} />
                            </button>
                            <ItemIcon icon={item.icon} quality={item.quality} size="sm" />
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
                              <div className="text-[10.5px] text-[#6e6354] flex items-center gap-1.5">
                                <span>{CAT_BADGES[item.category]}</span>
                                {item.timing.confidence === "high" && (
                                  <span className="text-[#7fd693]">· High conf</span>
                                )}
                                {item.timing.confidence === "flat" && (
                                  <span className="text-[#569bf0]">· Steady</span>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="py-2 px-2 whitespace-nowrap">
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

                        <td className="py-2 px-2 text-right whitespace-nowrap tabular">
                          <div className="text-[11px] font-semibold text-[#569bf0]">
                            {item.buyDay.label}{" "}
                            <span className="font-normal text-[#6e6354]">
                              ({item.buyDay.deltaPct >= 0 ? "+" : ""}
                              {item.buyDay.deltaPct.toFixed(0)}%)
                            </span>
                          </div>
                          <div className="text-[10.5px] text-[#978a73]">
                            <Money value={item.buyDayMed} size="sm" tone="muted" />
                          </div>
                        </td>

                        <td className="py-2 px-2 text-right whitespace-nowrap tabular">
                          <div className="text-[11px] font-semibold text-[#7fd693]">
                            {item.sellDay.label}{" "}
                            <span className="font-normal text-[#6e6354]">
                              ({item.sellDay.deltaPct >= 0 ? "+" : ""}
                              {item.sellDay.deltaPct.toFixed(0)}%)
                            </span>
                          </div>
                          <div className="text-[10.5px] text-[#978a73]">
                            <Money value={item.sellDayMed} size="sm" tone="muted" />
                          </div>
                        </td>

                        <td className="py-2 px-2 text-right whitespace-nowrap tabular">
                          {item.estExtraProfit > 0 ? (
                            <>
                              <Money value={item.estExtraProfit} size="sm" tone="positive" sign="+" />
                              <div className="text-[10.5px] font-medium text-[#7fd693]/85 mt-0.5">
                                +{item.weeklySpreadPct.toFixed(1)}%{" "}
                                <span className="font-normal text-[#6e6354]">(−5%)</span>
                              </div>
                            </>
                          ) : (
                            <>
                              <Money value={item.sellerHoldGain} size="sm" tone="muted" sign="+" />
                              <div className="text-[10.5px] font-medium text-[#569bf0]/85 mt-0.5">
                                +{item.weeklySpreadPct.toFixed(1)}%{" "}
                                <span className="font-normal text-[#6e6354]">(hold)</span>
                              </div>
                            </>
                          )}
                        </td>

                        <td className="py-2 pl-2 pr-3.5 text-right whitespace-nowrap tabular">
                          <div className="font-semibold text-[#f1efe9]">
                            {item.demand >= 10 ? Math.round(item.demand) : item.demand.toFixed(1)}/d
                          </div>
                          <div className="text-[10px] text-[#6e6354]">
                            {formatStockDaysLabel(item.stockDays)}
                          </div>
                          {bwMetaMap?.get(item.id) && (
                            <div
                              title={bwMetaMap.get(item.id)!.reason}
                              className={`text-[10px] font-medium mt-0.5 ${
                                bwMetaMap.get(item.id)!.sellTone === "fast" ||
                                bwMetaMap.get(item.id)!.sellTone === "steady"
                                  ? "text-[#7fd693]"
                                  : bwMetaMap.get(item.id)!.sellTone === "slow"
                                    ? "text-[#e5be67]"
                                    : bwMetaMap.get(item.id)!.sellTone === "dead"
                                      ? "text-[#f07a62]"
                                      : "text-[#6e6354]"
                              }`}
                            >
                              {bwMetaMap.get(item.id)!.sellLabel}
                            </div>
                          )}
                        </td>
                      </tr>

                      {open && (
                        <tr>
                          <td colSpan={7} className="p-0">
                            <div className="fv-det px-4 py-3 space-y-2.5">
                              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                <p className="text-[#cdbfa7]">{item.timing.actionDetail}</p>
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => onToggleWatchlist(item.id)}
                                    className="fv-btn-ghost h-7 px-2.5 rounded-[6px] text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <Star
                                      className={`w-3 h-3 ${
                                        starred ? "text-[#e5be67] fill-current" : ""
                                      }`}
                                    />
                                    {starred ? "Watched" : "Watch"}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onToggleIgnore(item.id)}
                                    className="fv-btn-ghost h-7 px-2.5 rounded-[6px] text-xs font-medium inline-flex items-center gap-1 text-[#978a73] hover:text-[#f07a62] cursor-pointer"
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
          <div className="p-3 border-t border-[rgba(214,177,120,0.10)] text-center">
            <button
              type="button"
              onClick={() => setPageSize(s => s + 60)}
              className="fv-btn-ghost h-8 px-4 rounded-[6px] text-xs font-medium cursor-pointer"
            >
              Show more ({filtered.length - visible.length} remaining)
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
