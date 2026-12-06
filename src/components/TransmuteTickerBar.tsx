import { useMemo, useRef } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp } from "lucide-react";
import {
  buildTransmuteRadar,
  type TransmuteRadarRow
} from "../domain/transmuteRadar.ts";
import type { HouseScans } from "../domain/types.ts";
import { useSessionState } from "../hooks/useSessionState.ts";

interface TransmuteTickerBarProps {
  houseScans: HouseScans | null;
  loading: boolean;
  onOpenLookup: (query: string) => void;
  onOpenCrossHouse: () => void;
}

const MIN_TICKER_ARB_COPPER = 200; // Ignore sub-2s copper noise

const SHORT_NAMES: Readonly<Record<number, string>> = Object.freeze({
  14342: "Mooncloth",
  12360: "Arcanite Bar",
  12363: "Arcane Crystal",
  15409: "Refined Salt",
  15407: "Cured Hide",
  12655: "Ench. Thorium",
  11371: "Dark Iron Bar",
  14256: "Felcloth",
  7080: "Ess. Water",
  7082: "Ess. Air",
  7078: "Ess. Fire",
  7076: "Ess. Earth",
  12808: "Ess. Undeath",
  12803: "Living Ess.",
  7077: "Heart of Fire",
  7067: "Elem. Earth",
  7068: "Elem. Fire"
});

function compactPrice(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "—";
  const abs = Math.abs(Math.round(value));
  const g = Math.floor(abs / 10000);
  const s = Math.floor((abs % 10000) / 100);
  const c = abs % 100;
  if (g >= 100) return `${g.toLocaleString()}g`;
  if (g > 0) return s > 0 ? `${g}g ${String(s).padStart(2, "0")}s` : `${g}g`;
  if (s > 0) return c > 0 ? `${s}s ${String(c).padStart(2, "0")}c` : `${s}s`;
  return `${c}c`;
}

function isMeaningfulArb(row: TransmuteRadarRow): boolean {
  return (
    (row.signal === "arb-bh-to-horde" || row.signal === "arb-horde-to-bh") &&
    (row.bestProfit ?? 0) >= MIN_TICKER_ARB_COPPER
  );
}

export function TransmuteTickerBar({
  houseScans,
  loading,
  onOpenLookup,
  onOpenCrossHouse
}: TransmuteTickerBarProps) {
  const [collapsed, setCollapsed] = useSessionState("ticker:collapsed", false);
  const scrollerRef = useRef<HTMLDivElement>(null);

  const rows = useMemo(() => {
    const all = buildTransmuteRadar(houseScans).filter(
      r => r.group === "transmute" || r.group === "essence"
    );
    const arbs = all.filter(isMeaningfulArb);
    const nonTraps = all.filter(r => !isMeaningfulArb(r) && r.signal !== "ghost-trap");
    const traps = all.filter(r => r.signal === "ghost-trap");
    return [...arbs, ...nonTraps, ...traps];
  }, [houseScans]);

  const liveArbCount = useMemo(() => rows.filter(isMeaningfulArb).length, [rows]);

  const nudge = (delta: number) => {
    scrollerRef.current?.scrollBy({ left: delta, behavior: "smooth" });
  };

  if (collapsed) {
    return (
      <div className="bg-[#090d14]/95 border-b border-[rgba(168,186,206,0.1)]">
        <div className="max-w-[1680px] mx-auto px-4 sm:px-6 h-7 flex items-center justify-between text-[11px]">
          <button
            type="button"
            onClick={() => setCollapsed(false)}
            className="inline-flex items-center gap-2 text-[#8c95a4] hover:text-[#f1efe9] cursor-pointer"
          >
            <span className="font-bold uppercase tracking-[0.14em] text-[#c9a36b] text-[10px]">
              Transmute Tape · H vs BH
            </span>
            {liveArbCount > 0 && (
              <span className="inline-flex items-center gap-1 text-[#7fd693] font-semibold">
                <span className="w-1.5 h-1.5 rounded-full bg-[#7fd693]" />
                {liveArbCount} live
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setCollapsed(false)}
            className="text-[#8c95a4] hover:text-[#ffdf8e] inline-flex items-center gap-1 cursor-pointer"
          >
            <span>Show</span>
            <ChevronDown className="w-3 h-3" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <section
      aria-label="Live transmute Horde vs Blackwater market tape"
      className="bg-[#090d14]/95 border-b border-[rgba(168,186,206,0.12)]"
    >
      <div className="max-w-[1680px] mx-auto px-3 sm:px-5 h-[46px] flex items-center">
        {/* Left Market Tape Label */}
        <button
          type="button"
          onClick={onOpenCrossHouse}
          title="Open Cross-House Arbitrage desk"
          className="shrink-0 pr-3.5 h-full flex items-center gap-2 border-r border-[rgba(168,186,206,0.11)] cursor-pointer group"
        >
          <span
            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
              liveArbCount > 0
                ? "bg-[#7fd693] shadow-[0_0_8px_#7fd693]"
                : "bg-[#636c7b]"
            }`}
          />
          <div className="text-left leading-none">
            <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#d2ad68] group-hover:text-[#ffe294]">
              Transmutes
            </div>
            <div className="text-[10px] text-[#8c95a4] mt-1 font-medium tabular">
              {liveArbCount > 0
                ? `${liveArbCount} live ${liveArbCount === 1 ? "arb" : "arbs"}`
                : loading
                  ? "Syncing…"
                  : "H vs BH"}
            </div>
          </div>
        </button>

        {/* Sleek Scrollable Hairline Tape with Soft Edge Fade */}
        <div className="relative flex-1 min-w-0 h-full overflow-hidden">
          <div
            ref={scrollerRef}
            className="no-scrollbar h-full overflow-x-auto flex items-stretch divide-x divide-[rgba(168,186,206,0.09)] pr-10"
          >
            {!rows.length ? (
              <div className="px-4 flex items-center text-xs text-[#636c7b]">
                {loading
                  ? "Syncing Horde & Blackwater prices…"
                  : "Waiting for aligned Horde & Blackwater snapshots…"}
              </div>
            ) : (
              rows.map(row => {
                const arb = isMeaningfulArb(row);
                const isBhToH = arb && row.signal === "arb-bh-to-horde";
                const isHToBh = arb && row.signal === "arb-horde-to-bh";
                const label = SHORT_NAMES[row.id] || row.name;
                const iconUrl = row.icon
                  ? `https://wow.zamimg.com/images/wow/icons/small/${row.icon.toLowerCase()}.jpg`
                  : "";

                return (
                  <button
                    key={row.id}
                    type="button"
                    onClick={() => onOpenLookup(row.name)}
                    title={`${row.name} (${row.tag})\nHorde: ${compactPrice(row.hordeFloor)} · Blackwater: ${compactPrice(row.bhFloor)} · Alliance: ${compactPrice(row.allianceFloor)}\n${row.signalNote}`}
                    className={`group shrink-0 px-3.5 h-full flex items-center gap-2.5 text-left transition-colors cursor-pointer hover:bg-white/[0.035] ${
                      isBhToH
                        ? "shadow-[inset_0_-2px_0_rgba(127,214,147,0.65)]"
                        : isHToBh
                          ? "shadow-[inset_0_-2px_0_rgba(243,201,95,0.65)]"
                          : ""
                    }`}
                  >
                    {iconUrl ? (
                      <img
                        src={iconUrl}
                        alt=""
                        loading="lazy"
                        className="w-[20px] h-[20px] rounded-[4px] border border-[rgba(168,186,206,0.22)] shrink-0 object-cover"
                      />
                    ) : (
                      <span className="w-[20px] h-[20px] rounded-[4px] bg-[#171c24] border border-[rgba(168,186,206,0.2)] shrink-0" />
                    )}

                    <div className="leading-none">
                      <div className="flex items-baseline gap-2 whitespace-nowrap">
                        <span className="text-[12px] font-semibold text-[#eceae4] group-hover:text-white">
                          {label}
                        </span>
                        {isBhToH && row.bestProfit !== null && (
                          <span className="text-[11px] font-mono-num font-semibold text-[#7fd693]">
                            +{compactPrice(row.bestProfit)}
                          </span>
                        )}
                        {isHToBh && row.bestProfit !== null && (
                          <span className="text-[11px] font-mono-num font-semibold text-[#f3c95f]">
                            +{compactPrice(row.bestProfit)}
                          </span>
                        )}
                        {!arb && row.cheaperBuyHouse === "neutral" && row.buySavings >= 500 && (
                          <span className="text-[10.5px] font-mono-num font-medium text-[#7ab6f7]">
                            BH −{compactPrice(row.buySavings)}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 text-[10.5px] font-mono-num mt-1 whitespace-nowrap">
                        <span className={isHToBh ? "text-[#f1efe9]" : "text-[#9aa3b2]"}>
                          <span className="text-[#e55947] font-semibold">H</span>{" "}
                          {compactPrice(row.hordeFloor)}
                        </span>
                        <span
                          className={
                            isBhToH
                              ? "text-[#7fd693] text-[10px]"
                              : isHToBh
                                ? "text-[#f3c95f] text-[10px]"
                                : "text-[#4a5568]"
                          }
                        >
                          {isBhToH ? "←" : isHToBh ? "→" : "/"}
                        </span>
                        <span className={isBhToH ? "text-[#f1efe9]" : "text-[#9aa3b2]"}>
                          <span className="text-[#e8b551] font-semibold">BH</span>{" "}
                          {compactPrice(row.bhFloor)}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* Right edge smooth fade */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-[#090d14] to-transparent"
          />
        </div>

        {/* Clean Scroll & Collapse Controls */}
        <div className="shrink-0 pl-2 flex items-center gap-0.5 border-l border-[rgba(168,186,206,0.11)]">
          <button
            type="button"
            onClick={() => nudge(-320)}
            aria-label="Scroll transmutes left"
            className="p-1 rounded text-[#8c95a4] hover:text-[#f1efe9] hover:bg-white/[0.06] cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => nudge(320)}
            aria-label="Scroll transmutes right"
            className="p-1 rounded text-[#8c95a4] hover:text-[#f1efe9] hover:bg-white/[0.06] cursor-pointer"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setCollapsed(true)}
            title="Hide transmute tape"
            aria-label="Hide transmute tape"
            className="p-1 rounded text-[#636c7b] hover:text-[#ffdf8e] hover:bg-white/[0.06] cursor-pointer"
          >
            <ChevronUp className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </section>
  );
}
