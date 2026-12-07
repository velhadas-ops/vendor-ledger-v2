import { useEffect, useMemo, useState } from "react";
import { Activity, CalendarClock, Clock } from "lucide-react";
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
  "sell-now": "bg-[#8fd494]/16 text-[#9ee0ad] border-[#8fd494]/40",
  hold: "bg-[#f3c95f]/14 text-[#ffdf8e] border-[#f3c95f]/40",
  "buy-dip": "bg-[#72b5e8]/15 text-[#9fd0f5] border-[#72b5e8]/40",
  fair: "bg-[#1a202b] text-[#9aa5b4] border-[rgba(168,186,206,0.2)]"
};

const ACTIVITY_PILL_STYLES = {
  active: "bg-[#8fd494]/14 text-[#9ee0ad] border-[#8fd494]/35",
  thin: "bg-[#f3c95f]/14 text-[#ffdf8e] border-[#f3c95f]/35",
  dead: "bg-[#f07a62]/14 text-[#f6a595] border-[#f07a62]/35"
} as const;

interface PriceHistoryChartProps {
  itemId: number;
  houseId: number;
  summary?: ItemHistorySummary | null;
  currentFloor?: number | null;
  /** Optional Blackwater (neutral AH) separate 28d history & house ID (116) */
  bwHouseId?: number;
  bwSummary?: ItemHistorySummary | null;
  currentBwFloor?: number | null;
  defaultHouse?: "horde" | "bw";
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
  currentFloor,
  bwHouseId = 116,
  bwSummary,
  currentBwFloor,
  defaultHouse = "horde"
}: PriceHistoryChartProps) {
  const [activeHouse, setActiveHouse] = useState<"horde" | "bw">(defaultHouse);
  const [range, setRange] = useState<"30d" | "7d-hourly">("30d");
  const [hourlyPoints, setHourlyPoints] = useState<HistoryPoint[] | null>(null);
  const [hourlyLoading, setHourlyLoading] = useState(false);
  const [hourlyErr, setHourlyErr] = useState("");
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const selectedHouseId = activeHouse === "bw" ? bwHouseId : houseId;
  const selectedSummary = activeHouse === "bw" ? bwSummary : summary;
  const selectedFloor = activeHouse === "bw" ? currentBwFloor : currentFloor;
  const isBw = activeHouse === "bw";

  const strokeColor = isBw ? "#e0ad4a" : "#c67df7";
  const gradId = `hist-grad-${itemId}-${activeHouse}`;

  useEffect(() => {
    setHoverIdx(null);
    setHourlyPoints(null);
    if (range !== "7d-hourly") return;
    let alive = true;
    setHourlyLoading(true);
    setHourlyErr("");
    void fetchItemHourlyHistory(itemId, selectedHouseId, "7d")
      .then(pts => {
        if (alive) setHourlyPoints(pts);
      })
      .catch(() => {
        if (alive) setHourlyErr(`7d hourly ${isBw ? "Blackwater" : "Horde"} history unavailable`);
      })
      .finally(() => {
        if (alive) setHourlyLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [range, itemId, selectedHouseId, isBw]);

  const points = useMemo(() => {
    if (range === "7d-hourly") return hourlyPoints ?? [];
    return selectedSummary?.points ?? [];
  }, [range, hourlyPoints, selectedSummary]);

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
      qtyH: Math.max(2, Math.round((pt.qty / maxQ) * 28)),
      pt
    }));

    const lineD = coords
      .map((c, i) => `${i === 0 ? "M" : "L"}${c.x.toFixed(1)},${c.y.toFixed(1)}`)
      .join(" ");
    const areaD = `${lineD} L${coords[coords.length - 1].x.toFixed(1)},${(H - padY).toFixed(1)} L${coords[0].x.toFixed(1)},${(H - padY).toFixed(1)} Z`;

    const med14Y =
      range === "30d" &&
      selectedSummary?.med14d &&
      selectedSummary.med14d >= minP &&
      selectedSummary.med14d <= maxP
        ? yOf(selectedSummary.med14d)
        : null;

    return { W, H, padY, coords, lineD, areaD, minP, maxP, med14Y };
  }, [points, range, selectedSummary?.med14d]);

  const activePoint =
    hoverIdx !== null && chart && chart.coords[hoverIdx]
      ? chart.coords[hoverIdx]
      : chart
        ? chart.coords[chart.coords.length - 1]
        : null;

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

  return (
    <div className="p-3 rounded-[8px] bg-[#0c0f14] border border-[rgba(168,186,206,0.14)] space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2.5 text-[11px]">
          {/* House Toggle: Horde AH vs Blackwater (BW) separate price & volume history */}
          <div className="inline-flex items-center gap-0.5 rounded-[6px] bg-[#141922] p-0.5 border border-[rgba(168,186,206,0.14)]">
            <button
              type="button"
              onClick={() => setActiveHouse("horde")}
              className={`px-2 py-0.5 rounded-[4px] text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                activeHouse === "horde"
                  ? "bg-[#c67df7]/20 text-[#e4c2ff]"
                  : "text-[#909aa8] hover:text-[#f1efe9]"
              }`}
            >
              <Activity className="w-3 h-3 text-[#c67df7]" />
              Horde AH
            </button>
            <button
              type="button"
              onClick={() => setActiveHouse("bw")}
              className={`px-2 py-0.5 rounded-[4px] text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                activeHouse === "bw"
                  ? "bg-[#e0ad4a]/22 text-[#ffdf8e]"
                  : "text-[#909aa8] hover:text-[#f1efe9]"
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-[#e0ad4a]" />
              Blackwater (BW)
            </button>
          </div>

          {selectedSummary?.med14d && (
            <span className="text-[#909aa8]">
              14d med: <Money value={selectedSummary.med14d} size="sm" tone="gold" />
            </span>
          )}
          {selectedSummary?.low14d && selectedSummary?.high14d && (
            <span className="text-[#667080] hidden sm:inline">
              14d: <Money value={selectedSummary.low14d} size="xs" tone="muted" /> –{" "}
              <Money value={selectedSummary.high14d} size="xs" tone="muted" />
            </span>
          )}
          {houseActivity && (
            <span
              title={`${isBw ? "Blackwater" : "Horde"}-specific 14d listing presence & average daily inventory churn (separate from shared region volume)`}
              className={`px-1.5 py-[1px] rounded-[4px] border text-[10px] font-semibold tabular ${
                ACTIVITY_PILL_STYLES[houseActivity.tier]
              }`}
            >
              {isBw ? "BW " : ""}
              {houseActivity.label}
            </span>
          )}
          {selectedFloor && selectedSummary?.med14d && selectedFloor >= selectedSummary.med14d * 1.9 && (
            <span className="px-1.5 py-[1px] rounded-[4px] text-[10px] font-bold bg-[#f07a62]/15 text-[#ff9f8c] border border-[#f07a62]/40">
              {isBw ? "BW " : ""}Spike Wall (+
              {Math.round(((selectedFloor - selectedSummary.med14d) / selectedSummary.med14d) * 100)}
              % vs 14d)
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
            {selectedSummary?.daysCovered ?? 28}d Daily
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
          Loading 7-day hourly {isBw ? "Blackwater (BW)" : "Horde"} AH price &amp; volume history…
        </div>
      ) : hourlyErr && range === "7d-hourly" ? (
        <div className="h-[72px] grid place-items-center text-[11px] text-[#f07a62]">{hourlyErr}</div>
      ) : !selectedSummary && range === "30d" ? (
        <div className="h-[72px] px-3 rounded-[6px] bg-[#0a0d13] border border-[rgba(168,186,206,0.08)] flex items-center justify-between gap-2 text-[11px] text-[#848e9c]">
          <span>
            No 28-day daily {isBw ? "Blackwater (BW)" : "Horde"} history recorded for this item (rarely or never listed on {isBw ? "Blackwater" : "Horde"}).
          </span>
          <button
            type="button"
            onClick={() => setRange("7d-hourly")}
            className="fv-btn-ghost px-2 py-1 rounded-[5px] text-[10.5px] font-semibold text-[#c5cbd6] cursor-pointer shrink-0"
          >
            Check 7d Hourly
          </button>
        </div>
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
                <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={strokeColor} stopOpacity="0.28" />
                  <stop offset="100%" stopColor={strokeColor} stopOpacity="0.01" />
                </linearGradient>
              </defs>

              {/* House-specific supply volume bars along bottom */}
              {chart.coords.map((c, i) => (
                <rect
                  key={`q-${i}`}
                  x={c.x - Math.max(1.5, 220 / chart.coords.length)}
                  y={chart.H - chart.padY - c.qtyH}
                  width={Math.max(2, 440 / chart.coords.length)}
                  height={c.qtyH}
                  rx="1"
                  fill={
                    hoverIdx === i
                      ? "rgba(243,201,95,0.55)"
                      : isBw
                        ? "rgba(224,173,74,0.22)"
                        : "rgba(168,186,206,0.14)"
                  }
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
              <path d={chart.areaD} fill={`url(#${gradId})`} />
              <path
                d={chart.lineD}
                fill="none"
                stroke={strokeColor}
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
                {formatAxisDate(activePoint.pt.ts, range === "7d-hourly")} ·{" "}
                <strong className={isBw ? "text-[#e5bc68]" : "text-[#d5a8fa]"}>
                  {isBw ? "Blackwater (BW)" : "Horde AH"}
                </strong>
              </span>
              <span className="inline-flex items-center gap-3">
                <span>
                  Floor: <Money value={activePoint.pt.minp} size="sm" tone="gold" />
                </span>
                <span>
                  {isBw ? "BW Listed" : "Horde Listed"}:{" "}
                  <span className="text-[#f1efe9] font-semibold">
                    {activePoint.pt.qty.toLocaleString()}
                  </span>
                </span>
              </span>
            </div>
          )}

          {/* Per-Item Sell Timing Strip */}
          {range === "30d" && itemTiming && itemTiming.confidence !== "insufficient" && (
            <div className="pt-2 mt-1 border-t border-[rgba(168,186,206,0.1)] flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[#909aa8]">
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
                Best {isBw ? "BW " : ""}sell hours: {hourlyTiming.bestWindowLabel} {hourlyTiming.tzLabel} (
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
