import { useEffect, useMemo, useState } from "react";
import { Activity, CalendarClock, Clock } from "lucide-react";
import {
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
  "sell-now": "bg-[#8fd494]/16 text-[#9ee0ad] border-[#8fd494]/40",
  hold: "bg-[#f3c95f]/14 text-[#ffdf8e] border-[#f3c95f]/40",
  "buy-dip": "bg-[#72b5e8]/15 text-[#9fd0f5] border-[#72b5e8]/40",
  fair: "bg-[#1a202b] text-[#9aa5b4] border-[rgba(168,186,206,0.2)]"
};

interface PriceHistoryChartProps {
  itemId: number;
  houseId: number;
  summary?: ItemHistorySummary | null;
  currentFloor?: number | null;
}

function formatAxisDate(ts: number, hourly: boolean): string {
  const d = new Date(ts * 1000);
  if (hourly) {
    return d.toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
  }
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function PriceHistoryChart({
  itemId,
  houseId,
  summary,
  currentFloor
}: PriceHistoryChartProps) {
  const [range, setRange] = useState<"30d" | "7d-hourly">("30d");
  const [hourlyPoints, setHourlyPoints] = useState<HistoryPoint[] | null>(null);
  const [hourlyLoading, setHourlyLoading] = useState(false);
  const [hourlyErr, setHourlyErr] = useState("");
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  useEffect(() => {
    setHoverIdx(null);
    if (range !== "7d-hourly") return;
    let alive = true;
    setHourlyLoading(true);
    setHourlyErr("");
    void fetchItemHourlyHistory(itemId, houseId, "7d")
      .then(pts => {
        if (alive) setHourlyPoints(pts);
      })
      .catch(() => {
        if (alive) setHourlyErr("Hourly history unavailable");
      })
      .finally(() => {
        if (alive) setHourlyLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [range, itemId, houseId]);

  const points = useMemo(() => {
    if (range === "7d-hourly") return hourlyPoints ?? [];
    return summary?.points ?? [];
  }, [range, hourlyPoints, summary]);

  const chart = useMemo(() => {
    if (points.length < 2) return null;
    const W = 540;
    const H = 112;
    const padX = 8;
    const padY = 10;
    const prices = points.map(p => p.minp);
    const qtys = points.map(p => p.qty);
    const minP = Math.min(...prices);
    const maxP = Math.max(...prices);
    const spanP = Math.max(1, maxP - minP);
    const maxQ = Math.max(1, ...qtys);

    const xOf = (i: number) =>
      padX + (i / Math.max(1, points.length - 1)) * (W - padX * 2);
    const yOf = (p: number) =>
      H - padY - ((p - minP) / spanP) * (H - padY * 2);

    const coords = points.map((pt, i) => ({
      x: xOf(i),
      y: yOf(pt.minp),
      qtyH: Math.max(2, Math.round((pt.qty / maxQ) * 26)),
      pt
    }));

    const lineD = coords
      .map((c, i) => `${i === 0 ? "M" : "L"}${c.x.toFixed(1)},${c.y.toFixed(1)}`)
      .join(" ");
    const areaD = `${lineD} L${coords[coords.length - 1].x.toFixed(1)},${(H - padY).toFixed(1)} L${coords[0].x.toFixed(1)},${(H - padY).toFixed(1)} Z`;

    const med14Y =
      range === "30d" && summary?.med14d && summary.med14d >= minP && summary.med14d <= maxP
        ? yOf(summary.med14d)
        : null;

    return { W, H, padY, coords, lineD, areaD, minP, maxP, med14Y };
  }, [points, range, summary?.med14d]);

  const activePoint =
    hoverIdx !== null && chart && chart.coords[hoverIdx]
      ? chart.coords[hoverIdx]
      : chart
        ? chart.coords[chart.coords.length - 1]
        : null;

  const itemTiming = useMemo(
    () => (summary ? computeItemSellTiming(summary, currentFloor) : null),
    [summary, currentFloor]
  );

  const hourlyTiming = useMemo(
    () => (hourlyPoints && hourlyPoints.length >= 36 ? computeHourlySellTiming([hourlyPoints]) : null),
    [hourlyPoints]
  );

  if (!summary && range === "30d") {
    return (
      <div className="px-3 py-2.5 rounded-[8px] bg-[#0c0f14] border border-[rgba(168,186,206,0.12)] flex items-center justify-between gap-2 text-[11px] text-[#667080]">
        <span className="inline-flex items-center gap-1.5">
          <Activity className="w-3.5 h-3.5 text-[#c67df7]" />
          No daily history recorded for this item yet.
        </span>
        <button
          type="button"
          onClick={() => setRange("7d-hourly")}
          className="fv-btn-ghost px-2 py-1 rounded-[5px] text-[10.5px] font-semibold text-[#c5cbd6] cursor-pointer"
        >
          Load 7d Hourly
        </button>
      </div>
    );
  }

  return (
    <div className="p-3 rounded-[8px] bg-[#0c0f14] border border-[rgba(168,186,206,0.14)] space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-3 text-[11px]">
          <span className="inline-flex items-center gap-1.5 font-bold uppercase tracking-wider text-[10px] text-[#c9a36b]">
            <Activity className="w-3.5 h-3.5 text-[#c67df7]" />
            Horde AH Price History
          </span>
          {summary?.med14d && (
            <span className="text-[#909aa8]">
              14d med: <Money value={summary.med14d} size="sm" tone="gold" />
            </span>
          )}
          {summary?.low14d && summary?.high14d && (
            <span className="text-[#667080] hidden sm:inline">
              14d range: <Money value={summary.low14d} size="sm" tone="muted" /> –{" "}
              <Money value={summary.high14d} size="sm" tone="muted" />
            </span>
          )}
          {summary?.trend7dPct !== null && summary?.trend7dPct !== undefined && (
            <span
              className={`font-semibold tabular ${
                summary.trend7dPct <= -10
                  ? "text-[#8fd494]"
                  : summary.trend7dPct >= 15
                    ? "text-[#f07a62]"
                    : "text-[#909aa8]"
              }`}
            >
              7d: {summary.trend7dPct > 0 ? `+${summary.trend7dPct}%` : `${summary.trend7dPct}%`}
            </span>
          )}
          {currentFloor && summary?.med14d && currentFloor >= summary.med14d * 1.9 && (
            <span className="px-1.5 py-[1px] rounded-[4px] text-[10px] font-bold bg-[#f07a62]/15 text-[#ff9f8c] border border-[#f07a62]/40">
              Spike Wall (+{Math.round(((currentFloor - summary.med14d) / summary.med14d) * 100)}% vs 14d)
            </span>
          )}
        </div>

        <div className="inline-flex items-center gap-1 rounded-[6px] bg-[#141922] p-0.5 border border-[rgba(168,186,206,0.14)]">
          <button
            type="button"
            onClick={() => setRange("30d")}
            className={`px-2 py-0.5 rounded-[4px] text-[10.5px] font-semibold cursor-pointer ${
              range === "30d" ? "bg-[#f3c95f]/20 text-[#ffdf8e]" : "text-[#909aa8] hover:text-[#f1efe9]"
            }`}
          >
            {summary?.daysCovered ?? 30}d Daily
          </button>
          <button
            type="button"
            onClick={() => setRange("7d-hourly")}
            className={`px-2 py-0.5 rounded-[4px] text-[10.5px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
              range === "7d-hourly" ? "bg-[#c67df7]/22 text-[#e4c2ff]" : "text-[#909aa8] hover:text-[#f1efe9]"
            }`}
          >
            <Clock className="w-2.5 h-2.5" />
            7d Hourly
          </button>
        </div>
      </div>

      {hourlyLoading && range === "7d-hourly" ? (
        <div className="h-[112px] grid place-items-center text-[11px] text-[#909aa8]">
          Loading 7-day hourly Horde AH history…
        </div>
      ) : hourlyErr && range === "7d-hourly" ? (
        <div className="h-[72px] grid place-items-center text-[11px] text-[#f07a62]">{hourlyErr}</div>
      ) : chart ? (
        <div className="space-y-1.5">
          <div className="relative">
            <svg
              viewBox={`0 0 ${chart.W} ${chart.H}`}
              className="w-full h-[112px] overflow-visible select-none"
              onMouseLeave={() => setHoverIdx(null)}
              onMouseMove={e => {
                const rect = e.currentTarget.getBoundingClientRect();
                const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
                const idx = Math.round(ratio * (chart.coords.length - 1));
                setHoverIdx(idx);
              }}
            >
              <defs>
                <linearGradient id={`hist-grad-${itemId}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#c67df7" stopOpacity="0.28" />
                  <stop offset="100%" stopColor="#c67df7" stopOpacity="0.01" />
                </linearGradient>
              </defs>

              {/* Supply volume bars along bottom */}
              {chart.coords.map((c, i) => (
                <rect
                  key={`q-${i}`}
                  x={c.x - Math.max(1.5, 220 / chart.coords.length)}
                  y={chart.H - chart.padY - c.qtyH}
                  width={Math.max(2, 440 / chart.coords.length)}
                  height={c.qtyH}
                  rx="1"
                  fill={hoverIdx === i ? "rgba(243,201,95,0.45)" : "rgba(168,186,206,0.12)"}
                />
              ))}

              {/* 14d median dashed guide */}
              {chart.med14Y !== null && (
                <line
                  x1={8}
                  x2={chart.W - 8}
                  y1={chart.med14Y}
                  y2={chart.med14Y}
                  stroke="rgba(243,201,95,0.45)"
                  strokeDasharray="4 4"
                  strokeWidth="1"
                />
              )}

              {/* Area + Price line */}
              <path d={chart.areaD} fill={`url(#hist-grad-${itemId})`} />
              <path
                d={chart.lineD}
                fill="none"
                stroke="#c67df7"
                strokeWidth="2"
                strokeLinejoin="round"
                strokeLinecap="round"
              />

              {/* Active point indicator */}
              {activePoint && (
                <>
                  <line
                    x1={activePoint.x}
                    x2={activePoint.x}
                    y1={chart.padY}
                    y2={chart.H - chart.padY}
                    stroke="rgba(243,201,95,0.35)"
                    strokeWidth="1"
                  />
                  <circle
                    cx={activePoint.x}
                    cy={activePoint.y}
                    r="4"
                    fill="#ffdf8e"
                    stroke="#0c0f14"
                    strokeWidth="1.5"
                  />
                </>
              )}
            </svg>
          </div>

          {activePoint && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#909aa8] tabular">
              <span>
                {formatAxisDate(activePoint.pt.ts, range === "7d-hourly")}
              </span>
              <span className="inline-flex items-center gap-3">
                <span>
                  Floor: <Money value={activePoint.pt.minp} size="sm" tone="gold" />
                </span>
                <span>
                  Qty: <span className="text-[#f1efe9] font-semibold">{activePoint.pt.qty.toLocaleString()}</span>
                </span>
              </span>
            </div>
          )}

          {/* Per-Item Sell Timing Strip (weekday profile in 30d view, peak sell hours in 7d Hourly view) */}
          {range === "30d" && itemTiming && itemTiming.confidence !== "insufficient" && (
            <div className="pt-2 mt-1 border-t border-[rgba(168,186,206,0.1)] flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[#909aa8]">
                    <CalendarClock className="w-3 h-3 text-[#f3c95f]" />
                    Sell Timing
                  </span>
                  <span
                    className={`px-1.5 py-[1px] rounded-[4px] border text-[10.5px] font-semibold ${ACTION_BADGE_STYLES[itemTiming.action]}`}
                    title={itemTiming.actionDetail}
                  >
                    {itemTiming.actionLabel}
                  </span>
                </div>
                {itemTiming.bestSellDay && itemTiming.bestBuyDay && (
                  <div className="flex flex-wrap items-center gap-2.5 text-[10.5px] text-[#909aa8] tabular">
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

              <div className="grid grid-cols-7 gap-1">
                {itemTiming.days.map(d => {
                  const isBest = itemTiming.bestSellDay?.dow === d.dow && itemTiming.confidence !== "flat";
                  const isBuy = itemTiming.bestBuyDay?.dow === d.dow && itemTiming.confidence !== "flat";
                  const isToday = d.dow === itemTiming.todayDow;
                  return (
                    <div
                      key={d.dow}
                      title={`${d.fullLabel}: ${d.deltaPct >= 0 ? "+" : ""}${d.deltaPct.toFixed(1)}% vs 7d rolling median (${d.samples} wks)${d.qtyDeltaPct !== 0 ? ` · supply ${d.qtyDeltaPct > 0 ? "+" : ""}${d.qtyDeltaPct.toFixed(0)}%` : ""}`}
                      className={`px-1.5 py-1 rounded-[5px] border text-center tabular ${
                        isBest
                          ? "bg-[#8fd494]/12 border-[#8fd494]/40 text-[#9ee0ad]"
                          : isBuy
                            ? "bg-[#72b5e8]/10 border-[#72b5e8]/32 text-[#9fd0f5]"
                            : "bg-[#11151d] border-[rgba(168,186,206,0.1)] text-[#909aa8]"
                      } ${isToday ? "ring-1 ring-[#f3c95f]/65" : ""}`}
                    >
                      <div className="text-[9.5px] font-bold uppercase tracking-wider leading-tight">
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

          {range === "7d-hourly" && hourlyTiming && (
            <div className="pt-2 mt-1 border-t border-[rgba(168,186,206,0.1)] flex flex-wrap items-center justify-between gap-2 text-[11px] tabular">
              <span className="inline-flex items-center gap-1.5 text-[#9ee0ad] font-semibold">
                <Clock className="w-3 h-3" />
                Best sell hours: {hourlyTiming.bestWindowLabel} {hourlyTiming.tzLabel} (
                {hourlyTiming.bestWindowDeltaPct >= 0 ? "+" : ""}
                {hourlyTiming.bestWindowDeltaPct.toFixed(1)}%)
              </span>
              <span className="text-[#909aa8]">
                Cheapest buy:{" "}
                <strong className="text-[#9fd0f5]">
                  {hourlyTiming.buyWindowLabel} ({hourlyTiming.buyWindowDeltaPct >= 0 ? "+" : ""}
                  {hourlyTiming.buyWindowDeltaPct.toFixed(1)}%)
                </strong>
              </span>
            </div>
          )}
        </div>
      ) : (
        <div className="text-[11px] text-[#667080]">Not enough data points to chart yet.</div>
      )}
    </div>
  );
}
