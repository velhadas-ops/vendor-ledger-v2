import { useMemo } from "react";
import { ArrowRight, ChevronDown, ChevronUp, Radio } from "lucide-react";
import {
  buildTransmuteRadar,
  type TransmuteRadarRow
} from "../domain/transmuteRadar.ts";
import type { HouseScans } from "../domain/types.ts";
import { useSessionState } from "../hooks/useSessionState.ts";
import { ItemIcon } from "./ItemIcon.tsx";
import { PROFESSION_ICONS, WowIcon } from "./WowIcon.tsx";

interface TransmuteTickerBarProps {
  houseScans: HouseScans | null;
  loading: boolean;
  onOpenLookup: (query: string) => void;
  onOpenCrossHouse: () => void;
}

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

function isLiveArb(row: TransmuteRadarRow): boolean {
  return row.signal === "arb-bh-to-horde" || row.signal === "arb-horde-to-bh";
}

export function TransmuteTickerBar({
  houseScans,
  loading,
  onOpenLookup,
  onOpenCrossHouse
}: TransmuteTickerBarProps) {
  const [collapsed, setCollapsed] = useSessionState("ticker:collapsed", false);

  // Focus the always-on-top bar on transmutes & transmute essences/mats
  const rows = useMemo(() => {
    const all = buildTransmuteRadar(houseScans).filter(
      r => r.group === "transmute" || r.group === "essence"
    );
    // Keep actionable verified arbs first, then highest-velocity core transmutes (excluding ghost-only traps from top slots)
    const arbs = all.filter(isLiveArb);
    const nonTraps = all.filter(r => !isLiveArb(r) && r.signal !== "ghost-trap");
    const traps = all.filter(r => r.signal === "ghost-trap");
    return [...arbs, ...nonTraps, ...traps];
  }, [houseScans]);

  const liveArbCount = useMemo(() => rows.filter(isLiveArb).length, [rows]);

  if (collapsed) {
    return (
      <div className="max-w-[1680px] w-full mx-auto px-4 sm:px-6 pt-2">
        <div className="fv-bar px-3 py-1.5 flex items-center justify-between gap-3 text-xs">
          <button
            type="button"
            onClick={() => setCollapsed(false)}
            className="inline-flex items-center gap-2 text-[#c5cbd6] hover:text-[#ffdf8e] cursor-pointer"
          >
            <WowIcon icon={PROFESSION_ICONS.alchemy} size={18} ring="gold" />
            <span className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-[#c9a36b]">
              Transmute Ticker · Horde vs BH
            </span>
            {liveArbCount > 0 && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-[#8fd494]/15 text-[#9ee0ad] border border-[#8fd494]/35">
                <span className="w-1.5 h-1.5 rounded-full bg-[#8fd494] animate-pulse" />
                {liveArbCount} live {liveArbCount === 1 ? "arb" : "arbs"}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setCollapsed(false)}
            className="text-[11px] font-semibold text-[#909aa8] hover:text-[#ffdf8e] inline-flex items-center gap-1 cursor-pointer"
          >
            <span>Show bar</span>
            <ChevronDown className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-[1680px] w-full mx-auto px-4 sm:px-6 pt-2.5">
      <section
        aria-label="Live transmute Horde vs Blackwater price bar"
        className="fv-bar px-3 py-2 flex items-center gap-2.5"
      >
        {/* Left Title Badge */}
        <button
          type="button"
          onClick={onOpenCrossHouse}
          title="Open full Cross-House Arbitrage desk"
          className="shrink-0 pr-2.5 border-r border-[rgba(168,186,206,0.14)] flex items-center gap-2 text-left cursor-pointer group"
        >
          <WowIcon icon={PROFESSION_ICONS.alchemy} size={24} ring="gold" className="rounded-[6px]!" />
          <div className="leading-tight">
            <div className="text-[9.5px] font-bold uppercase tracking-[0.14em] text-[#c9a36b] group-hover:text-[#ffdf8e] inline-flex items-center gap-1">
              <span>Transmutes</span>
              <ArrowRight className="w-2.5 h-2.5 opacity-70" />
            </div>
            <div className="flex items-center gap-1.5 mt-0.5">
              {liveArbCount > 0 ? (
                <span className="inline-flex items-center gap-1 text-[10.5px] font-bold text-[#9ee0ad]">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#8fd494] animate-pulse" />
                  {liveArbCount} {liveArbCount === 1 ? "arb" : "arbs"}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-[10.5px] font-medium text-[#909aa8]">
                  <Radio className="w-2.5 h-2.5" />
                  {loading ? "Syncing…" : "H vs BH"}
                </span>
              )}
            </div>
          </div>
        </button>

        {/* Scrollable Horizontal Live Price Strip */}
        <div className="flex-1 min-w-0 overflow-x-auto">
          {!rows.length ? (
            <div className="py-1.5 text-xs text-[#909aa8]">
              {loading
                ? "Loading live Horde & Blackwater transmute prices…"
                : "Waiting for aligned Horde & Blackwater snapshots…"}
            </div>
          ) : (
            <div className="flex items-center gap-1.5 w-max">
              {rows.map(row => {
                const arb = isLiveArb(row);
                const isBhToH = row.signal === "arb-bh-to-horde";
                const isHToBh = row.signal === "arb-horde-to-bh";
                const isTrap = row.signal === "ghost-trap";
                const label = SHORT_NAMES[row.id] || row.name;
                return (
                  <button
                    key={row.id}
                    type="button"
                    onClick={() => onOpenLookup(row.name)}
                    title={`${row.name} (${row.tag}) — Horde: ${compactPrice(row.hordeFloor)} · Blackwater: ${compactPrice(row.bhFloor)} · Alliance: ${compactPrice(row.allianceFloor)} · ${row.signalNote}`}
                    className={`px-2.5 py-1.5 rounded-[8px] border text-left transition-colors cursor-pointer shrink-0 flex items-center gap-2 ${
                      isBhToH
                        ? "bg-[#8fd494]/[0.09] border-[#8fd494]/40 hover:bg-[#8fd494]/[0.15]"
                        : isHToBh
                          ? "bg-[#f3c95f]/[0.09] border-[#f3c95f]/40 hover:bg-[#f3c95f]/[0.15]"
                          : "bg-[#0d1118]/90 border-[rgba(168,186,206,0.12)] hover:border-[rgba(243,201,95,0.35)]"
                    }`}
                  >
                    <ItemIcon icon={row.icon} quality={row.quality} size="sm" />
                    <div className="leading-tight">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11.5px] font-semibold text-[#f1efe9] whitespace-nowrap">
                          {label}
                        </span>
                        {arb && row.bestProfit !== null && (
                          <span
                            className={`px-1 py-[1px] rounded text-[9.5px] font-bold tabular leading-none ${
                              isBhToH
                                ? "bg-[#8fd494]/20 text-[#9ee0ad]"
                                : "bg-[#f3c95f]/20 text-[#ffdf8e]"
                            }`}
                          >
                            {isBhToH ? "BH→H" : "H→BH"} +{compactPrice(row.bestProfit)}
                          </span>
                        )}
                        {!arb && row.cheaperBuyHouse === "neutral" && row.buySavings >= 500 && (
                          <span className="px-1 py-[1px] rounded text-[9.5px] font-semibold tabular leading-none bg-[#569bf0]/15 text-[#8cc0fb]">
                            BH −{compactPrice(row.buySavings)}
                          </span>
                        )}
                        {isTrap && (
                          <span className="px-1 py-[1px] rounded text-[9.5px] font-semibold leading-none bg-[#f07a62]/15 text-[#f59582]">
                            BH trap
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 text-[10.5px] font-mono-num mt-0.5 whitespace-nowrap">
                        <span>
                          <span className="text-[#e0503f] font-bold">H</span>{" "}
                          <span className="text-[#d9dee6]">{compactPrice(row.hordeFloor)}</span>
                        </span>
                        <span className="text-[#4a5568]">·</span>
                        <span>
                          <span className="text-[#e0ad4a] font-bold">BH</span>{" "}
                          <span className="text-[#d9dee6]">{compactPrice(row.bhFloor)}</span>
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Collapse Button */}
        <button
          type="button"
          onClick={() => setCollapsed(true)}
          title="Collapse Transmute price bar"
          aria-label="Collapse Transmute price bar"
          className="shrink-0 p-1.5 rounded-[6px] text-[#667080] hover:text-[#ffdf8e] hover:bg-white/5 cursor-pointer"
        >
          <ChevronUp className="w-3.5 h-3.5" />
        </button>
      </section>
    </div>
  );
}
