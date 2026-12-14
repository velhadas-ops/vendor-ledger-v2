import { useEffect, useId, useMemo, useRef, useState } from "react";
import { AlertTriangle, CalendarClock, Clock, RotateCw } from "lucide-react";
import {
  computeHouseActivity,
  fetchItemHourlyHistory,
  type HistoryPoint,
  type ItemHistorySummary
} from "../domain/history.ts";
import {
  computeHourlySellTiming,
  computeItemSellTiming,
  type SellTimingAction
} from "../domain/sellTiming.ts";
import { Money } from "./Money.tsx";

const ACTION_BADGE_STYLES: Record<SellTimingAction, string> = {
  "sell-now": "bg-[#7fd693]/14 text-[#9ee0ad] border-[#7fd693]/35",
  hold: "bg-[#f3c95f]/14 text-[#ffdf8e] border-[#f3c95f]/38",
  "buy-dip": "bg-[#5fb9ee]/14 text-[#9fd0f5] border-[#5fb9ee]/36",
  fair: "bg-[#1b1612] text-[#cdbfa7] border-[rgba(214,177,120,0.2)]"
};

const ACTIVITY_PILL_STYLES = {
  active: "bg-[#7fd693]/12 text-[#9ee0ad] border-[#7fd693]/34",
  thin: "bg-[#f3c95f]/12 text-[#ffdf8e] border-[#f3c95f]/34",
  dead: "bg-[#e06253]/14 text-[#f6a595] border-[#e06253]/36"
} as const;

type ChartPeriod = "24h" | "7d" | "30d" | "all";

const PERIOD_OPTIONS: { id: ChartPeriod; label: string }[] = [
  { id: "24h", label: "24h" },
  { id: "7d", label: "7d" },
  { id: "30d", label: "30d" },
  { id: "all", label: "All" }
];

const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;
const WEEKDAYS_UPPER = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"] as const;
const MONTHS_UPPER = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"] as const;

const CHART_HEIGHT = 252;
const CHART_PAD = { l: 62, r: 14, t: 14, b: 28 } as const;

export interface PriceHistoryChartProps {
  itemId: number;
  houseId: number;
  summary?: ItemHistorySummary | null;
  currentFloor?: number | null;
  /** Optional Blackwater (neutral AH) separate history & house ID (116) */
  bwHouseId?: number;
  bwSummary?: ItemHistorySummary | null;
  currentBwFloor?: number | null;
  defaultHouse?: "horde" | "bw";
}

function formatAxisCopper(copperVal: number, span: number): string {
  const v = Math.max(0, Math.round(copperVal));
  if (v === 0) return "0c";
  if (v >= 10_000) {
    let g = Math.floor(v / 10_000);
    let s = Math.round((v % 10_000) / 100);
    if (s === 100) {
      g += 1;
      s = 0;
    }
    if ((v >= 1_000_000 && span >= 50_000) || span >= 200_000) {
      return `${Math.round(v / 10_000).toLocaleString("en-US")}g`;
    }
    if (s === 0) return `${g.toLocaleString("en-US")}g`;
    return `${g.toLocaleString("en-US")}g ${s}s`;
  }
  if (v >= 100) {
    let s = Math.floor(v / 100);
    let c = Math.round(v % 100);
    if (c === 100) {
      s += 1;
      c = 0;
    }
    if (c === 0 || span >= 500) return `${Math.round(v / 100)}s`;
    return `${s}s ${c}c`;
  }
  return `${v}c`;
}

function formatXAxisTick(ts: number, period: ChartPeriod): string {
  const d = new Date(ts * 1000);
  if (period === "24h") {
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  }
  return `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}`;
}

function formatTooltipTimestamp(ts: number, hourly: boolean): string {
  const d = new Date(ts * 1000);
  const base = `${WEEKDAYS_UPPER[d.getDay()]} ${d.getDate()} ${MONTHS_UPPER[d.getMonth()]}`;
  if (!hourly) return base;
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${base}, ${hh}:${mm}`;
}

function buildLinePath(coords: { x: number; y: number }[]): string {
  return coords
    .map((c, i) => `${i === 0 ? "M" : "L"}${c.x.toFixed(1)},${c.y.toFixed(1)}`)
    .join(" ");
}

export function PriceHistoryChart({
  itemId,
  houseId,
  summary,
  currentFloor,
  bwHouseId = 116,
  bwSummary,
  currentBwFloor,
  defaultHouse = "horde"
}: PriceHistoryChartProps) {
  const uid = useId().replace(/:/g, "");
  const chartBoxRef = useRef<HTMLDivElement | null>(null);
  const [chartWidth, setChartWidth] = useState(680);

  const [activeHouse, setActiveHouse] = useState<"horde" | "bw">(defaultHouse);
  const [period, setPeriod] = useState<ChartPeriod>("30d");
  const [hourlyPoints, setHourlyPoints] = useState<HistoryPoint[] | null>(null);
  const [hourlyLoading, setHourlyLoading] = useState(false);
  const [hourlyErr, setHourlyErr] = useState("");
  const [retryToken, setRetryToken] = useState(0);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  // Toggleable series: Lowest buyout & Market value ON by default; Median OFF by default
  const [showMinp, setShowMinp] = useState(true);
  const [showMkt, setShowMkt] = useState(true);
  const [showMed, setShowMed] = useState(false);

  const selectedHouseId = activeHouse === "bw" ? bwHouseId : houseId;
  const selectedSummary = activeHouse === "bw" ? bwSummary : summary;
  const selectedFloor = activeHouse === "bw" ? currentBwFloor : currentFloor;
  const isBw = activeHouse === "bw";
  const isHourly = period === "24h" || period === "7d";

  // Keep SVG coordinates 1:1 with rendered pixel width so typography & markers stay razor-sharp
  useEffect(() => {
    const el = chartBoxRef.current;
    if (!el) return;
    const update = () => {
      const w = Math.floor(el.getBoundingClientRect().width);
      if (w >= 240) setChartWidth(w);
    };
    update();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Lazy-fetch hourly series on 24h / 7d
  useEffect(() => {
    setHoverIdx(null);
    if (!isHourly) {
      setHourlyLoading(false);
      setHourlyErr("");
      return;
    }
    let alive = true;
    setHourlyPoints(null);
    setHourlyLoading(true);
    setHourlyErr("");
    void fetchItemHourlyHistory(itemId, selectedHouseId, period)
      .then(pts => {
        if (alive) setHourlyPoints(pts);
      })
      .catch(() => {
        if (alive) {
          setHourlyErr(`${period} hourly ${isBw ? "Blackwater" : "Horde"} history unavailable`);
        }
      })
      .finally(() => {
        if (alive) setHourlyLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [period, isHourly, itemId, selectedHouseId, isBw, retryToken]);

  const points = useMemo<HistoryPoint[]>(() => {
    if (isHourly) return hourlyPoints ?? [];
    const all = selectedSummary?.points ?? [];
    if (period === "30d") {
      if (all.length <= 1) return all;
      const cutoff = all[all.length - 1].ts - 30 * 86_400;
      const in30 = all.filter(p => p.ts >= cutoff);
      return in30.length >= 2 ? in30.slice(-30) : all.slice(-30);
    }
    return all;
  }, [isHourly, hourlyPoints, selectedSummary, period]);

  const kpi = useMemo(() => {
    const latestPt =
      points.length > 0
        ? points[points.length - 1]
        : selectedSummary?.points?.length
          ? selectedSummary.points[selectedSummary.points.length - 1]
          : null;
    const lowestBuyout =
      selectedFloor && selectedFloor > 0 ? selectedFloor : (latestPt?.minp ?? null);
    const marketValue = latestPt?.mkt && latestPt.mkt > 0 ? latestPt.mkt : null;
    const med14d = selectedSummary?.med14d ?? null;

    let rangeLow: number | null = null;
    let rangeHigh: number | null = null;
    if (points.length > 0) {
      let lo = Infinity;
      let hi = -Infinity;
      for (const p of points) {
        if (p.minp < lo) lo = p.minp;
        if (p.minp > hi) hi = p.minp;
      }
      if (Number.isFinite(lo) && Number.isFinite(hi)) {
        rangeLow = lo;
        rangeHigh = hi;
      }
    } else if (selectedSummary?.low14d && selectedSummary?.high14d) {
      rangeLow = selectedSummary.low14d;
      rangeHigh = selectedSummary.high14d;
    }

    const spikePct =
      selectedFloor && med14d && selectedFloor >= med14d * 1.9
        ? Math.round(((selectedFloor - med14d) / med14d) * 100)
        : null;

    return { lowestBuyout, marketValue, med14d, rangeLow, rangeHigh, spikePct };
  }, [points, selectedSummary, selectedFloor]);

  const chart = useMemo(() => {
    if (points.length < 2) return null;
    const W = Math.max(320, chartWidth);
    const H = CHART_HEIGHT;
    const { l, r, t, b } = CHART_PAD;
    const plotW = Math.max(100, W - l - r);
    const plotH = Math.max(80, H - t - b);
    const plotBottom = t + plotH;

    // Dynamic Y-scale computed across currently enabled series only
    const activeSeriesVals: number[] = [];
    const anyEnabled = showMinp || showMkt || showMed;
    for (const p of points) {
      if (showMinp || !anyEnabled) activeSeriesVals.push(p.minp);
      if (showMkt && p.mkt > 0) activeSeriesVals.push(p.mkt);
      if (showMed && p.med > 0) activeSeriesVals.push(p.med);
    }

    let rawLo = Math.min(...activeSeriesVals);
    let rawHi = Math.max(...activeSeriesVals);
    if (!Number.isFinite(rawLo) || !Number.isFinite(rawHi)) return null;

    if (rawHi <= rawLo) {
      const cushion = Math.max(100, Math.round(rawHi * 0.1));
      rawLo = Math.max(0, rawLo - cushion);
      rawHi = rawHi + cushion;
    }

    const vPad = Math.max(1, (rawHi - rawLo) * 0.12);
    const yMin = Math.max(0, rawLo - vPad);
    const yMax = rawHi + vPad;
    const ySpan = Math.max(1, yMax - yMin);

    const firstTs = points[0].ts;
    const lastTs = points[points.length - 1].ts;
    const tsSpan = lastTs - firstTs;
    const useTsScale = tsSpan > 0;

    const xOfPoint = (pt: HistoryPoint, idx: number) =>
      useTsScale
        ? l + ((pt.ts - firstTs) / tsSpan) * plotW
        : l + (idx / Math.max(1, points.length - 1)) * plotW;

    const yOf = (val: number) => t + ((yMax - val) / ySpan) * plotH;

    const maxQ = Math.max(1, ...points.map(p => p.qty));
    const maxBarH = plotH * 0.22;

    const coords = points.map((pt, i) => {
      const x = xOfPoint(pt, i);
      const qtyH = pt.qty > 0 ? Math.max(2, (pt.qty / maxQ) * maxBarH) : 0;
      return {
        x,
        yMinp: yOf(pt.minp),
        yMkt: yOf(pt.mkt),
        yMed: yOf(pt.med),
        qtyH,
        pt
      };
    });

    // Compute clean non-overlapping bar width from typical adjacent point spacing
    let minGap = plotW / Math.max(1, points.length - 1);
    for (let i = 1; i < coords.length; i++) {
      const g = coords[i].x - coords[i - 1].x;
      if (g > 1 && g < minGap) minGap = g;
    }
    const barW = Math.max(2, Math.min(14, minGap * 0.62));

    const minpLineD = buildLinePath(coords.map(c => ({ x: c.x, y: c.yMinp })));
    const minpAreaD = `${minpLineD} L${coords[coords.length - 1].x.toFixed(1)},${plotBottom.toFixed(1)} L${coords[0].x.toFixed(1)},${plotBottom.toFixed(1)} Z`;
    const mktLineD = buildLinePath(coords.map(c => ({ x: c.x, y: c.yMkt })));
    const medLineD = buildLinePath(coords.map(c => ({ x: c.x, y: c.yMed })));

    // 5 evenly spaced horizontal gridlines & right-aligned Y-axis labels
    const yTicks = Array.from({ length: 5 }, (_, i) => {
      const frac = i / 4;
      const val = yMax - frac * ySpan;
      return {
        y: t + frac * plotH,
        val,
        label: formatAxisCopper(val, ySpan)
      };
    });

    // 5–7 evenly spaced X-axis ticks
    const desiredXTicks = W >= 720 ? 7 : W >= 500 ? 6 : 5;
    const xTickCount = Math.min(desiredXTicks, points.length);
    const xTicks: { x: number; label: string; anchor: "start" | "middle" | "end" }[] = [];
    if (xTickCount >= 2) {
      for (let i = 0; i < xTickCount; i++) {
        const frac = i / (xTickCount - 1);
        const tickTs = useTsScale
          ? Math.round(firstTs + frac * tsSpan)
          : points[Math.round(frac * (points.length - 1))].ts;
        const tickX = l + frac * plotW;
        xTicks.push({
          x: tickX,
          label: formatXAxisTick(tickTs, period),
          anchor: i === 0 ? "start" : i === xTickCount - 1 ? "end" : "middle"
        });
      }
    }

    // 14d median reference line when within visible Y bounds
    const med14Val = selectedSummary?.med14d ?? null;
    const med14Y =
      med14Val !== null && med14Val >= yMin && med14Val <= yMax ? yOf(med14Val) : null;

    return {
      W,
      H,
      l,
      r,
      t,
      b,
      plotW,
      plotH,
      plotBottom,
      barW,
      coords,
      minpLineD,
      minpAreaD,
      mktLineD,
      medLineD,
      yTicks,
      xTicks,
      med14Y,
      med14Val
    };
  }, [points, chartWidth, showMinp, showMkt, showMed, period, selectedSummary?.med14d]);

  const hovered = hoverIdx !== null && chart && chart.coords[hoverIdx] ? chart.coords[hoverIdx] : null;
  const flipTooltipLeft = hovered && chart ? hovered.x > chart.W * 0.62 : false;

  const itemTiming = useMemo(
    () => (selectedSummary ? computeItemSellTiming(selectedSummary, selectedFloor) : null),
    [selectedSummary, selectedFloor]
  );

  const hourlyTiming = useMemo(
    () => (hourlyPoints && hourlyPoints.length >= 36 ? computeHourlySellTiming([hourlyPoints]) : null),
    [hourlyPoints]
  );

  const houseActivity = useMemo(
    () => (selectedSummary ? computeHouseActivity(selectedSummary, selectedFloor) : null),
    [selectedSummary, selectedFloor]
  );

  const areaGradId = `um-area-${uid}`;
  const allDaysCount = selectedSummary?.points.length ?? 0;

  return (
    <div
      className="p-3.5 rounded-[8px] bg-[#14100d] border border-[rgba(214,177,120,0.16)] space-y-3"
      style={{ boxShadow: "inset 0 1px 0 rgba(243,201,95,0.06)" }}
    >
      {/* Header: Title + House Switcher + Umbral Period Segmented Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-3">
          <h4 className="font-ui text-[13.5px] font-bold text-[#f3e9d7] tracking-[0.01em] inline-flex items-center gap-1.5 m-0">
            <span className="text-[#f3c95f] text-[11px]" aria-hidden="true">
              ◆
            </span>
            Price history
          </h4>

          {/* House switcher: Horde AH (crimson) vs Blackwater (amber) */}
          <div
            role="group"
            aria-label="Auction house"
            className="inline-flex items-center gap-0.5 rounded-[6px] bg-[#0d0b09] p-0.5 border border-[rgba(214,177,120,0.16)]"
          >
            <button
              type="button"
              onClick={() => setActiveHouse("horde")}
              aria-pressed={activeHouse === "horde"}
              className={`px-2.5 py-1 rounded-[4px] text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors border ${
                activeHouse === "horde"
                  ? "bg-[#e0503f]/18 text-[#f6b0a1] border-[#e0503f]/42"
                  : "border-transparent text-[#978a73] hover:text-[#f3e9d7]"
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-[#e0503f]" />
              Horde AH
            </button>
            <button
              type="button"
              onClick={() => setActiveHouse("bw")}
              aria-pressed={activeHouse === "bw"}
              className={`px-2.5 py-1 rounded-[4px] text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors border ${
                activeHouse === "bw"
                  ? "bg-[#e0ad4a]/18 text-[#ffdf8e] border-[#e0ad4a]/42"
                  : "border-transparent text-[#978a73] hover:text-[#f3e9d7]"
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-[#e0ad4a]" />
              Blackwater
            </button>
          </div>
        </div>

        {/* Umbral segmented period buttons: 24h | 7d | 30d | All */}
        <div
          role="group"
          aria-label="History timeframe"
          className="inline-flex items-center gap-0.5 rounded-[6px] bg-[#0d0b09] p-0.5 border border-[rgba(214,177,120,0.16)]"
        >
          {PERIOD_OPTIONS.map(opt => {
            const active = period === opt.id;
            const title =
              opt.id === "all" && allDaysCount > 0
                ? `All archived history (${allDaysCount} days)`
                : opt.id === "30d"
                  ? "Last 30 days (daily)"
                  : `${opt.label} hourly history`;
            return (
              <button
                key={opt.id}
                type="button"
                title={title}
                onClick={() => setPeriod(opt.id)}
                aria-pressed={active}
                className={`px-2.5 py-1 rounded-[4px] text-[11px] font-semibold tabular cursor-pointer transition-colors border ${
                  active
                    ? "bg-[rgba(45,155,220,0.22)] text-[#9fd0f5] border-[#5fb9ee]/45"
                    : "border-transparent text-[#978a73] hover:text-[#f3e9d7] hover:bg-[rgba(214,177,120,0.06)]"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Compact KPI Summary Strip */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2 rounded-[6px] bg-[#0d0b09] border border-[rgba(214,177,120,0.12)] text-[11px] tabular">
        <div className="inline-flex items-baseline gap-1.5">
          <span className="text-[10px] uppercase tracking-[0.06em] font-semibold text-[#978a73]">
            Lowest Buyout
          </span>
          <Money value={kpi.lowestBuyout} size="sm" tone="gold" />
        </div>

        <span className="h-3.5 w-px bg-[rgba(214,177,120,0.14)] hidden sm:inline-block" aria-hidden="true" />

        <div className="inline-flex items-baseline gap-1.5">
          <span className="text-[10px] uppercase tracking-[0.06em] font-semibold text-[#978a73]">
            Market Value
          </span>
          <Money value={kpi.marketValue} size="sm" tone="default" />
        </div>

        <span className="h-3.5 w-px bg-[rgba(214,177,120,0.14)] hidden sm:inline-block" aria-hidden="true" />

        <div className="inline-flex items-baseline gap-1.5">
          <span className="text-[10px] uppercase tracking-[0.06em] font-semibold text-[#978a73]">
            14d Median
          </span>
          <Money value={kpi.med14d} size="sm" tone="default" />
        </div>

        {kpi.rangeLow !== null && kpi.rangeHigh !== null && (
          <>
            <span className="h-3.5 w-px bg-[rgba(214,177,120,0.14)] hidden md:inline-block" aria-hidden="true" />
            <div className="inline-flex items-baseline gap-1.5">
              <span className="text-[10px] uppercase tracking-[0.06em] font-semibold text-[#978a73]">
                Range
              </span>
              <span className="inline-flex items-baseline gap-1 text-[#cdbfa7]">
                <Money value={kpi.rangeLow} size="xs" tone="muted" />
                <span className="text-[#6e6354]">–</span>
                <Money value={kpi.rangeHigh} size="xs" tone="muted" />
              </span>
            </div>
          </>
        )}

        <div className="flex flex-wrap items-center gap-1.5 ml-auto">
          {houseActivity && (
            <span
              title={`${isBw ? "Blackwater" : "Horde"}-specific 14d listing presence & average daily inventory churn`}
              className={`px-2 py-0.5 rounded-[4px] border text-[10px] font-semibold tabular ${
                ACTIVITY_PILL_STYLES[houseActivity.tier]
              }`}
            >
              {isBw ? "BW " : ""}
              {houseActivity.label}
            </span>
          )}
          {kpi.spikePct !== null && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[4px] text-[10px] font-bold bg-[#e06253]/16 text-[#ff9f8c] border border-[#e06253]/42">
              <AlertTriangle className="w-2.5 h-2.5" />
              {isBw ? "BW " : ""}Spike Wall (+{kpi.spikePct}% vs 14d)
            </span>
          )}
        </div>
      </div>

      {/* Main Chart Area */}
      <div ref={chartBoxRef} className="relative w-full">
        {hourlyLoading && isHourly ? (
          <div
            className="w-full rounded-[6px] bg-[#0d0b09] border border-[rgba(214,177,120,0.10)] flex flex-col items-center justify-center gap-2 text-[11.5px] text-[#978a73]"
            style={{ height: CHART_HEIGHT }}
          >
            <Clock className="w-4 h-4 text-[#f3c95f] animate-pulse" />
            <span>
              Loading {period} hourly {isBw ? "Blackwater" : "Horde AH"} price &amp; supply history…
            </span>
          </div>
        ) : hourlyErr && isHourly ? (
          <div
            className="w-full rounded-[6px] bg-[#0d0b09] border border-[rgba(224,98,83,0.22)] flex flex-col items-center justify-center gap-2.5 px-4 text-center"
            style={{ height: CHART_HEIGHT }}
          >
            <span className="text-[11.5px] text-[#f6a595]">{hourlyErr}</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setRetryToken(n => n + 1)}
                className="fv-btn-ghost px-2.5 py-1 rounded-[5px] text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCw className="w-3 h-3" />
                Retry
              </button>
              <button
                type="button"
                onClick={() => setPeriod("30d")}
                className="px-2.5 py-1 rounded-[5px] text-[11px] font-semibold text-[#ffdf8e] bg-[#f3c95f]/14 border border-[#f3c95f]/35 cursor-pointer hover:bg-[#f3c95f]/22"
              >
                Back to 30d
              </button>
            </div>
          </div>
        ) : !chart ? (
          <div
            className="w-full px-4 rounded-[6px] bg-[#0d0b09] border border-[rgba(214,177,120,0.10)] flex flex-wrap items-center justify-between gap-3 text-[11.5px] text-[#978a73]"
            style={{ minHeight: 96 }}
          >
            <span>
              {!selectedSummary && !isHourly
                ? `No daily ${isBw ? "Blackwater" : "Horde AH"} history recorded for this item yet.`
                : `Not enough ${period} data points to plot a chart for ${isBw ? "Blackwater" : "Horde AH"}.`}
            </span>
            <div className="flex items-center gap-2">
              {period === "30d" && allDaysCount >= 2 && (
                <button
                  type="button"
                  onClick={() => setPeriod("all")}
                  className="fv-btn-ghost px-2.5 py-1 rounded-[5px] text-[11px] font-semibold cursor-pointer"
                >
                  View All ({allDaysCount}d)
                </button>
              )}
              {!isHourly && (
                <button
                  type="button"
                  onClick={() => setPeriod("7d")}
                  className="fv-btn-ghost px-2.5 py-1 rounded-[5px] text-[11px] font-semibold cursor-pointer"
                >
                  Check 7d Hourly
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="relative rounded-[6px] bg-[#0d0b09] border border-[rgba(214,177,120,0.10)] overflow-hidden">
            <svg
              viewBox={`0 0 ${chart.W} ${chart.H}`}
              width={chart.W}
              height={chart.H}
              role="img"
              aria-label={`Price history chart for ${isBw ? "Blackwater" : "Horde AH"} (${period})`}
              className="block w-full select-none cursor-crosshair"
              style={{ height: CHART_HEIGHT }}
              onMouseLeave={() => setHoverIdx(null)}
              onMouseMove={e => {
                const rect = e.currentTarget.getBoundingClientRect();
                const scaleX = chart.W / Math.max(1, rect.width);
                const mouseX = (e.clientX - rect.left) * scaleX;
                let nearest = 0;
                let bestDist = Infinity;
                for (let i = 0; i < chart.coords.length; i++) {
                  const dist = Math.abs(chart.coords[i].x - mouseX);
                  if (dist < bestDist) {
                    bestDist = dist;
                    nearest = i;
                  }
                }
                setHoverIdx(nearest);
              }}
            >
              <defs>
                <linearGradient id={areaGradId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="rgba(243,201,95,0.22)" />
                  <stop offset="100%" stopColor="rgba(243,201,95,0)" />
                </linearGradient>
              </defs>

              {/* 5 horizontal gridlines + right-aligned Y-axis price labels */}
              {chart.yTicks.map((tick, idx) => (
                <g key={`yg-${idx}`}>
                  <line
                    x1={chart.l}
                    x2={chart.W - chart.r}
                    y1={tick.y}
                    y2={tick.y}
                    stroke={idx === 4 ? "rgba(214,177,120,0.16)" : "rgba(214,177,120,0.10)"}
                    strokeWidth="1"
                  />
                  <text
                    x={chart.l - 8}
                    y={tick.y}
                    textAnchor="end"
                    dominantBaseline="middle"
                    fill="#978a73"
                    fontSize="10.5"
                    style={{ fontFamily: "var(--fv-f-mono)", fontVariantNumeric: "tabular-nums" }}
                  >
                    {tick.label}
                  </text>
                </g>
              ))}

              {/* X-axis ticks */}
              {chart.xTicks.map((tick, idx) => (
                <g key={`xg-${idx}`}>
                  <line
                    x1={tick.x}
                    x2={tick.x}
                    y1={chart.plotBottom}
                    y2={chart.plotBottom + 4}
                    stroke="rgba(214,177,120,0.18)"
                    strokeWidth="1"
                  />
                  <text
                    x={tick.x}
                    y={chart.plotBottom + 17}
                    textAnchor={tick.anchor}
                    fill="#978a73"
                    fontSize="10.5"
                    style={{ fontFamily: "var(--fv-f-mono)", fontVariantNumeric: "tabular-nums" }}
                  >
                    {tick.label}
                  </text>
                </g>
              ))}

              {/* Overlaid Available (qty) histogram anchored to baseline (max 22% plotH) */}
              {chart.coords.map((c, i) =>
                c.qtyH > 0 ? (
                  <rect
                    key={`q-${i}`}
                    x={Math.max(chart.l, Math.min(chart.W - chart.r - chart.barW, c.x - chart.barW / 2))}
                    y={chart.plotBottom - c.qtyH}
                    width={chart.barW}
                    height={c.qtyH}
                    rx="1.2"
                    fill={hoverIdx === i ? "rgba(243,201,95,0.46)" : "rgba(201,163,107,0.18)"}
                  />
                ) : null
              )}

              {/* 14d Median dashed reference line when within visible Y bounds */}
              {chart.med14Y !== null && (
                <g>
                  <line
                    x1={chart.l}
                    x2={chart.W - chart.r}
                    y1={chart.med14Y}
                    y2={chart.med14Y}
                    stroke="rgba(243,201,95,0.40)"
                    strokeDasharray="4 4"
                    strokeWidth="1"
                  />
                  <text
                    x={chart.W - chart.r - 3}
                    y={Math.max(chart.t + 9, chart.med14Y - 4)}
                    textAnchor="end"
                    fill="rgba(243,201,95,0.72)"
                    fontSize="9.5"
                    style={{ fontFamily: "var(--fv-f-mono)" }}
                  >
                    14d med
                  </text>
                </g>
              )}

              {/* Series 3: Median (OFF by default, dashed [4,4] parchment) */}
              {showMed && (
                <path
                  d={chart.medLineD}
                  fill="none"
                  stroke="#cdbfa7"
                  strokeWidth="1.6"
                  strokeDasharray="4 4"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              )}

              {/* Series 2: Market value (ON by default, solid azure) */}
              {showMkt && (
                <path
                  d={chart.mktLineD}
                  fill="none"
                  stroke="#5fb9ee"
                  strokeWidth="1.6"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              )}

              {/* Series 1: Lowest buyout (ON by default, area + golden glow + 2.2px solid gold) */}
              {showMinp && (
                <>
                  <path d={chart.minpAreaD} fill={`url(#${areaGradId})`} />
                  <path
                    d={chart.minpLineD}
                    fill="none"
                    stroke="#f3c95f"
                    strokeOpacity="0.22"
                    strokeWidth="5.5"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                  <path
                    d={chart.minpLineD}
                    fill="none"
                    stroke="#f3c95f"
                    strokeWidth="2.2"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                </>
              )}

              {/* Hover vertical crosshair & hollow circle markers on EVERY active series */}
              {hovered && (
                <g pointerEvents="none">
                  <line
                    x1={hovered.x}
                    x2={hovered.x}
                    y1={chart.t}
                    y2={chart.plotBottom}
                    stroke="rgba(243,233,215,0.28)"
                    strokeWidth="1"
                  />
                  {showMed && (
                    <circle
                      cx={hovered.x}
                      cy={hovered.yMed}
                      r="4"
                      fill="#14100d"
                      stroke="#cdbfa7"
                      strokeWidth="2"
                    />
                  )}
                  {showMkt && (
                    <circle
                      cx={hovered.x}
                      cy={hovered.yMkt}
                      r="4"
                      fill="#14100d"
                      stroke="#5fb9ee"
                      strokeWidth="2"
                    />
                  )}
                  {showMinp && (
                    <circle
                      cx={hovered.x}
                      cy={hovered.yMinp}
                      r="4"
                      fill="#14100d"
                      stroke="#f3c95f"
                      strokeWidth="2"
                    />
                  )}
                </g>
              )}
            </svg>

            {/* Auto-flipping floating hover tooltip card */}
            {hovered && (
              <div
                className="pointer-events-none absolute top-3 z-20 min-w-[196px] rounded-[7px] px-3 py-2.5 text-[11px] tabular"
                style={{
                  background: "rgba(16,13,10,0.96)",
                  border: "1px solid rgba(214,177,120,0.28)",
                  boxShadow: "0 14px 28px -8px rgba(0,0,0,0.85)",
                  ...(flipTooltipLeft
                    ? { right: `${Math.max(8, Math.min(chart.W - 204, chart.W - hovered.x + 14))}px` }
                    : { left: `${Math.max(8, Math.min(chart.W - 204, hovered.x + 14))}px` })
                }}
              >
                <div className="flex items-center justify-between gap-3 pb-1.5 mb-1.5 border-b border-[rgba(214,177,120,0.16)]">
                  <span className="text-[10px] font-bold tracking-[0.06em] uppercase text-[#cdbfa7]">
                    {formatTooltipTimestamp(hovered.pt.ts, isHourly)}
                  </span>
                  <span
                    className={`text-[9.5px] font-bold uppercase tracking-[0.05em] ${
                      isBw ? "text-[#e0ad4a]" : "text-[#e0503f]"
                    }`}
                  >
                    {isBw ? "BW" : "Horde"}
                  </span>
                </div>

                <div className="space-y-1">
                  {showMinp && (
                    <div className="flex items-center justify-between gap-4">
                      <span className="inline-flex items-center gap-1.5 text-[#cdbfa7]">
                        <span className="w-2 h-2 rounded-full bg-[#f3c95f]" />
                        Lowest buyout
                      </span>
                      <Money value={hovered.pt.minp} size="xs" tone="gold" />
                    </div>
                  )}
                  {showMkt && (
                    <div className="flex items-center justify-between gap-4">
                      <span className="inline-flex items-center gap-1.5 text-[#cdbfa7]">
                        <span className="w-2 h-2 rounded-full bg-[#5fb9ee]" />
                        Market value
                      </span>
                      <Money value={hovered.pt.mkt} size="xs" tone="default" />
                    </div>
                  )}
                  {showMed && (
                    <div className="flex items-center justify-between gap-4">
                      <span className="inline-flex items-center gap-1.5 text-[#cdbfa7]">
                        <span className="w-2 h-2 rounded-full bg-[#cdbfa7]" />
                        Median
                      </span>
                      <Money value={hovered.pt.med} size="xs" tone="muted" />
                    </div>
                  )}
                </div>

                <div className="mt-1.5 pt-1.5 border-t border-[rgba(214,177,120,0.14)] flex items-center justify-between gap-4">
                  <span className="inline-flex items-center gap-1.5 text-[#978a73]">
                    <span className="w-2 h-2 rounded-[2px] bg-[#c9a36b]/60" />
                    Available
                  </span>
                  <span className="font-semibold text-[#f3e9d7]">
                    {hovered.pt.qty.toLocaleString()} {hovered.pt.qty === 1 ? "unit" : "units"}
                  </span>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Clickable Series Legend Pills below the chart */}
      {chart && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Toggle price series">
            <button
              type="button"
              onClick={() => setShowMinp(v => !v)}
              aria-pressed={showMinp}
              className={`px-2.5 py-1 rounded-[5px] text-[11px] font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors border ${
                showMinp
                  ? "bg-[#f3c95f]/12 text-[#f3e9d7] border-[#f3c95f]/38"
                  : "bg-[#0d0b09] text-[#6e6354] border-[rgba(214,177,120,0.10)] hover:text-[#cdbfa7]"
              }`}
            >
              <span
                className="w-3.5 h-[2.5px] rounded-full"
                style={{ background: showMinp ? "#f3c95f" : "#6e6354" }}
              />
              Lowest buyout
            </button>

            <button
              type="button"
              onClick={() => setShowMkt(v => !v)}
              aria-pressed={showMkt}
              className={`px-2.5 py-1 rounded-[5px] text-[11px] font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors border ${
                showMkt
                  ? "bg-[#5fb9ee]/12 text-[#f3e9d7] border-[#5fb9ee]/38"
                  : "bg-[#0d0b09] text-[#6e6354] border-[rgba(214,177,120,0.10)] hover:text-[#cdbfa7]"
              }`}
            >
              <span
                className="w-3.5 h-[2px] rounded-full"
                style={{ background: showMkt ? "#5fb9ee" : "#6e6354" }}
              />
              Market value
            </button>

            <button
              type="button"
              onClick={() => setShowMed(v => !v)}
              aria-pressed={showMed}
              title="Toggle median listing price (off by default so outlier tail listings do not compress the Y-axis)"
              className={`px-2.5 py-1 rounded-[5px] text-[11px] font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors border ${
                showMed
                  ? "bg-[#cdbfa7]/14 text-[#f3e9d7] border-[#cdbfa7]/40"
                  : "bg-[#0d0b09] text-[#6e6354] border-[rgba(214,177,120,0.10)] hover:text-[#cdbfa7]"
              }`}
            >
              <span
                className="w-3.5 border-t-[2px] border-dashed"
                style={{ borderColor: showMed ? "#cdbfa7" : "#6e6354" }}
              />
              Median
            </button>
          </div>

          <div className="flex items-center gap-3 text-[10.5px] text-[#978a73]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-[2px] bg-[#c9a36b]/35 border border-[#c9a36b]/45" />
              Available qty
            </span>
            {chart.med14Y !== null && (
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 border-t border-dashed border-[#f3c95f]/65" />
                14d median
              </span>
            )}
          </div>
        </div>
      )}

      {/* Per-Item Sell Timing Strip (Daily 7-day DOW grid) */}
      {!isHourly && itemTiming && itemTiming.confidence !== "insufficient" && (
        <div className="pt-2.5 border-t border-[rgba(214,177,120,0.14)] flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.07em] text-[#978a73]">
                <CalendarClock className="w-3 h-3 text-[#f3c95f]" />
                {isBw ? "BW Sell Timing" : "Sell Timing"}
              </span>
              <span
                className={`px-1.5 py-[1px] rounded-[4px] border text-[10.5px] font-semibold ${ACTION_BADGE_STYLES[itemTiming.action]}`}
                title={itemTiming.actionDetail}
              >
                {itemTiming.actionLabel}
              </span>
            </div>

            {itemTiming.bestSellDay && itemTiming.bestBuyDay && (
              <div className="flex flex-wrap items-center gap-3 text-[10.5px] text-[#978a73] tabular">
                <span>
                  Peak:{" "}
                  <strong className="text-[#9ee0ad]">
                    {itemTiming.bestSellDay.label} (
                    {itemTiming.bestSellDay.deltaPct >= 0 ? "+" : ""}
                    {itemTiming.bestSellDay.deltaPct.toFixed(1)}%)
                  </strong>
                </span>
                <span>
                  Low:{" "}
                  <strong className="text-[#9fd0f5]">
                    {itemTiming.bestBuyDay.label} (
                    {itemTiming.bestBuyDay.deltaPct >= 0 ? "+" : ""}
                    {itemTiming.bestBuyDay.deltaPct.toFixed(1)}%)
                  </strong>
                </span>
              </div>
            )}
          </div>

          <div className="grid grid-cols-7 gap-1.5">
            {itemTiming.days.map(d => {
              const isBest = itemTiming.bestSellDay?.dow === d.dow && itemTiming.confidence !== "flat";
              const isBuy = itemTiming.bestBuyDay?.dow === d.dow && itemTiming.confidence !== "flat";
              const isToday = d.dow === itemTiming.todayDow;
              return (
                <div
                  key={d.dow}
                  title={`${d.fullLabel}: ${d.deltaPct >= 0 ? "+" : ""}${d.deltaPct.toFixed(1)}% vs 7d rolling median (${d.samples} wks)${d.qtyDeltaPct !== 0 ? ` · supply ${d.qtyDeltaPct > 0 ? "+" : ""}${d.qtyDeltaPct.toFixed(0)}%` : ""}`}
                  className={`px-1.5 py-1.5 rounded-[5px] border text-center tabular transition-colors ${
                    isBest
                      ? "bg-[#7fd693]/12 border-[#7fd693]/38 text-[#9ee0ad]"
                      : isBuy
                        ? "bg-[#5fb9ee]/10 border-[#5fb9ee]/32 text-[#9fd0f5]"
                        : "bg-[#0d0b09] border-[rgba(214,177,120,0.12)] text-[#cdbfa7]"
                  } ${isToday ? "ring-1 ring-[#f3c95f]/70" : ""}`}
                >
                  <div className="text-[9.5px] font-bold uppercase tracking-[0.06em] leading-tight">
                    {d.label}
                    {isToday ? "·" : ""}
                  </div>
                  <div className="text-[10.5px] font-semibold leading-tight mt-0.5">
                    {d.samples > 0 ? `${d.deltaPct >= 0 ? "+" : ""}${d.deltaPct.toFixed(0)}%` : "—"}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Hourly Sell Window Strip (active on 7d hourly data) */}
      {isHourly && hourlyTiming && (
        <div className="pt-2.5 border-t border-[rgba(214,177,120,0.14)] flex flex-wrap items-center justify-between gap-2 text-[11px] tabular">
          <span className="inline-flex items-center gap-1.5 text-[#9ee0ad] font-semibold">
            <Clock className="w-3 h-3 text-[#f3c95f]" />
            Best {isBw ? "BW " : ""}sell hours: {hourlyTiming.bestWindowLabel} {hourlyTiming.tzLabel} (
            {hourlyTiming.bestWindowDeltaPct >= 0 ? "+" : ""}
            {hourlyTiming.bestWindowDeltaPct.toFixed(1)}%)
          </span>
          <span className="text-[#978a73]">
            Cheapest buy:{" "}
            <strong className="text-[#9fd0f5]">
              {hourlyTiming.buyWindowLabel} ({hourlyTiming.buyWindowDeltaPct >= 0 ? "+" : ""}
              {hourlyTiming.buyWindowDeltaPct.toFixed(1)}%)
            </strong>
          </span>
        </div>
      )}
    </div>
  );
}
