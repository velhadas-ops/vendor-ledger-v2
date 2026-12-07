import { useMemo, useState } from "react";
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Radio,
  ShieldAlert,
  ShieldCheck,
  Sparkles
} from "lucide-react";
import { buildAuctionatorSearchList } from "../domain/csv.ts";
import type { BwHouseMeta, ItemHistorySummary } from "../domain/history.ts";
import {
  buildTransmuteRadar,
  type RadarGroup,
  type RadarSignal,
  type TransmuteRadarRow
} from "../domain/transmuteRadar.ts";
import type { HouseScans } from "../domain/types.ts";
import { CopyButton } from "./CopyButton.tsx";
import { ItemIcon, rarityTextClass } from "./ItemIcon.tsx";
import { Money } from "./Money.tsx";
import { ProfitCell } from "./ProfitCell.tsx";
import { HOUSE_ICONS, PROFESSION_ICONS, WowIcon } from "./WowIcon.tsx";

interface TransmuteArbRadarProps {
  houseScans: HouseScans | null;
  historyMap?: Map<number, ItemHistorySummary> | null;
  bwHistoryMap?: Map<number, ItemHistorySummary> | null;
  bwMetaMap?: Map<number, BwHouseMeta> | null;
  loading: boolean;
  error: string;
  onOpenCrossHouse: () => void;
  onOpenLookup: (query: string) => void;
}

const GROUP_LABELS: { key: "all" | RadarGroup; label: string }[] = [
  { key: "all", label: "All staples" },
  { key: "transmute", label: "Transmutes & CDs" },
  { key: "essence", label: "Essences & Mats" },
  { key: "staple", label: "Raid staples" }
];

const SIGNAL_STYLE: Record<RadarSignal, string> = {
  "arb-bh-to-horde": "bg-[#8fd494]/14 text-[#9ee0ad] border-[#8fd494]/40",
  "arb-horde-to-bh": "bg-[#f3c95f]/14 text-[#ffdf8e] border-[#f3c95f]/40",
  "ghost-trap": "bg-[#f07a62]/14 text-[#f59582] border-[#f07a62]/40",
  watch: "bg-[#6380a0]/12 text-[#9eb4cc] border-[#6380a0]/25"
};

function isActionable(row: TransmuteRadarRow): boolean {
  return row.signal === "arb-bh-to-horde" || row.signal === "arb-horde-to-bh";
}

export function TransmuteArbRadar({
  houseScans,
  historyMap,
  bwHistoryMap,
  bwMetaMap,
  loading,
  error,
  onOpenCrossHouse,
  onOpenLookup
}: TransmuteArbRadarProps) {
  const [group, setGroup] = useState<"all" | RadarGroup>("all");
  const [arbOnly, setArbOnly] = useState(false);
  const [hideTraps, setHideTraps] = useState(true);
  const [showAll, setShowAll] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  const allRows = useMemo(
    () => buildTransmuteRadar(houseScans, undefined, { historyMap, bwHistoryMap, bwMetaMap }),
    [houseScans, historyMap, bwHistoryMap, bwMetaMap]
  );

  const counts = useMemo(() => {
    let arbs = 0;
    let traps = 0;
    let matSavings = 0;
    for (const r of allRows) {
      if (isActionable(r)) arbs++;
      else if (r.signal === "ghost-trap") traps++;
      else if (r.cheaperBuyHouse === "neutral" && r.buySavings >= 500) matSavings++;
    }
    return { arbs, traps, matSavings, total: allRows.length };
  }, [allRows]);

  const filtered = useMemo(
    () =>
      allRows.filter(row => {
        if (group !== "all" && row.group !== group) return false;
        if (arbOnly && !isActionable(row)) return false;
        if (hideTraps && row.signal === "ghost-trap") return false;
        return true;
      }),
    [allRows, group, arbOnly, hideTraps]
  );

  const visible = showAll ? filtered : filtered.slice(0, 6);

  const arbShoppingList = useMemo(() => {
    const terms = allRows.filter(isActionable).map(r => r.name);
    return terms.length
      ? buildAuctionatorSearchList("BH Transmute Arbs", terms)
      : "";
  }, [allRows]);

  return (
    <section
      className="fv-panel overflow-hidden"
      style={{
        backgroundImage:
          "radial-gradient(480px 180px at 96% 0%, rgba(86,155,240,0.11), transparent 72%)"
      }}
    >
      {/* Header */}
      <div className="px-4 sm:px-5 py-4 border-b border-[rgba(168,186,206,0.12)] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <WowIcon icon={PROFESSION_ICONS.alchemy} size={36} ring="gold" className="rounded-[8px]! shrink-0" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[10px] font-bold tracking-[0.16em] uppercase text-[#c9a36b]">
                LIVE HORDE ↔ BLACKWATER RADAR
              </span>
              {counts.arbs > 0 ? (
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-[#8fd494]/14 text-[#9ee0ad] border border-[#8fd494]/35">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#8fd494] animate-pulse" />
                  {counts.arbs} live {counts.arbs === 1 ? "arb" : "arbs"}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-[#1a222f] text-[#909aa8] border border-[rgba(168,186,206,0.14)]">
                  <Radio className="w-3 h-3" />
                  {loading ? "Syncing 3 houses…" : `Watching ${counts.total} staples`}
                </span>
              )}
              {counts.matSavings > 0 && (
                <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-medium bg-[#569bf0]/12 text-[#8cc0fb] border border-[#569bf0]/30">
                  {counts.matSavings} cheaper mats on BH
                </span>
              )}
            </div>
            <h2 className="font-display text-[17px] sm:text-[18.5px] font-bold tracking-[-0.02em] text-[#f3f1eb] leading-snug mt-0.5">
              Transmutes &amp; high-velocity arbitrage check
            </h2>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {arbShoppingList && (
            <CopyButton text={arbShoppingList} label="Copy arb list" size="sm" />
          )}
          <button
            type="button"
            onClick={onOpenCrossHouse}
            className="fv-btn-ghost h-8 px-3 rounded-[8px] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
          >
            Full Cross-House
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setCollapsed(c => !c)}
            aria-label={collapsed ? "Expand transmute radar" : "Collapse transmute radar"}
            className="fv-btn-ghost p-1.5 rounded-[7px] text-[#909aa8] hover:text-[#ffdf8e] cursor-pointer"
          >
            {collapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {!collapsed && (
        <>
          {error && (
            <div className="px-4 py-2 text-xs bg-[#f07a62]/10 border-b border-[#f07a62]/25 text-[#f07a62]">
              Cross-house snapshot note: {error}
            </div>
          )}

          {/* Filter pills */}
          <div className="px-4 sm:px-5 py-2.5 border-b border-[rgba(168,186,206,0.1)] flex flex-wrap items-center justify-between gap-2 bg-[#0f131a]/60">
            <div className="flex flex-wrap items-center gap-1.5">
              {GROUP_LABELS.map(g => (
                <button
                  key={g.key}
                  type="button"
                  onClick={() => setGroup(g.key)}
                  className={`h-[29px] px-2.5 rounded-[7px] text-[11.5px] font-semibold cursor-pointer ${
                    group === g.key ? "fv-pill-active" : "fv-pill"
                  }`}
                >
                  {g.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setArbOnly(v => !v)}
                className={`h-[29px] px-2.5 rounded-[7px] text-[11.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer border ${
                  arbOnly
                    ? "bg-[#8fd494]/14 text-[#9ee0ad] border-[#8fd494]/40"
                    : "fv-pill text-[#c5cbd6]"
                }`}
              >
                <Sparkles className="w-3 h-3" />
                <span>Arbs only</span>
                <span className="px-1 py-0.5 rounded bg-black/25 text-[10px] tabular leading-none">
                  {counts.arbs}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setHideTraps(v => !v)}
                title="Hide Blackwater listings priced higher than Alliance AH (unlikely to sell on BH)."
                className={`h-[29px] px-2.5 rounded-[7px] text-[11.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer border ${
                  hideTraps
                    ? "bg-[#8fd494]/12 text-[#9ee0ad] border-[#8fd494]/35"
                    : "fv-pill text-[#909aa8]"
                }`}
              >
                <ShieldCheck className="w-3 h-3" />
                <span>Hide BH traps</span>
                {counts.traps > 0 && (
                  <span className="px-1 py-0.5 rounded bg-black/25 text-[10px] tabular leading-none">
                    {counts.traps}
                  </span>
                )}
              </button>
            </div>
          </div>

          {/* Radar Table */}
          <div className="overflow-x-auto">
            <table className="w-full border-collapse min-w-[780px]">
              <thead>
                <tr className="fv-table-head text-[10px] font-bold uppercase tracking-[0.12em] text-[#909aa8]">
                  <th className="py-2.5 pl-4 pr-2 text-left">TRANSMUTE / STAPLE</th>
                  <th className="py-2.5 px-2 text-right w-[112px]">
                    <span className="inline-flex items-center gap-1">
                      <WowIcon icon={HOUSE_ICONS.horde} size={13} ring="horde" />
                      <span>HORDE</span>
                    </span>
                  </th>
                  <th className="py-2.5 px-2 text-right w-[116px]">
                    <span className="inline-flex items-center gap-1">
                      <WowIcon icon={HOUSE_ICONS.neutral} size={13} ring="neutral" />
                      <span>BLACKWATER</span>
                    </span>
                  </th>
                  <th className="py-2.5 px-2 text-right w-[112px] hidden lg:table-cell">
                    <span className="inline-flex items-center gap-1">
                      <WowIcon icon={HOUSE_ICONS.alliance} size={13} ring="alliance" />
                      <span>ALLIANCE</span>
                    </span>
                  </th>
                  <th className="py-2.5 px-2.5 text-left w-[210px]">ARBITRAGE SIGNAL</th>
                  <th className="py-2.5 pl-2 pr-4 text-right w-[134px]">NET / GAP</th>
                </tr>
              </thead>
              <tbody>
                {!allRows.length ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-xs text-[#909aa8]">
                      {loading
                        ? "Syncing Horde, Blackwater, and Alliance snapshots for transmute staples…"
                        : "Waiting for aligned Horde & Blackwater snapshots…"}
                    </td>
                  </tr>
                ) : !visible.length ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-xs text-[#909aa8]">
                      No transmute staples match this filter right now. Toggle off &ldquo;Arbs only&rdquo; to monitor live spreads.
                    </td>
                  </tr>
                ) : (
                  visible.map(row => {
                    const buyIsHorde = row.signal === "arb-horde-to-bh";
                    const buyIsBh = row.signal === "arb-bh-to-horde";
                    const actionable = isActionable(row);
                    return (
                      <tr
                        key={row.id}
                        onClick={() => onOpenLookup(row.name)}
                        className="fv-row cursor-pointer"
                      >
                        <td className="py-2 pl-4 pr-2">
                          <div
                            data-item-id={row.id}
                            data-item-name={row.name}
                            data-item-quality={row.quality}
                            data-item-icon={row.icon}
                            className="flex items-center gap-2.5 min-w-0"
                          >
                            <ItemIcon icon={row.icon} quality={row.quality} category="supplies" size="sm" />
                            <div className="min-w-0">
                              <div className={`font-ui text-[13px] font-semibold leading-snug truncate ${rarityTextClass(row.quality)}`}>
                                {row.name}
                              </div>
                              <div className="text-[10.5px] text-[#667080] flex items-center gap-1.5">
                                <span>{row.tag}</span>
                                <span>·</span>
                                <span className="tabular text-[#909aa8]">≈{Math.round(row.demand)}/d</span>
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="py-2 px-2 text-right align-middle whitespace-nowrap">
                          <div
                            className={`inline-block px-1.5 py-0.5 rounded ${
                              buyIsHorde
                                ? "bg-[#8fd494]/10 border border-[#8fd494]/30"
                                : buyIsBh
                                  ? "bg-[#f3c95f]/10 border border-[#f3c95f]/30"
                                  : ""
                            }`}
                          >
                            <Money value={row.hordeFloor} size="sm" />
                          </div>
                        </td>

                        <td className="py-2 px-2 text-right align-middle whitespace-nowrap">
                          <div
                            className={`inline-block px-1.5 py-0.5 rounded ${
                              buyIsBh
                                ? "bg-[#8fd494]/10 border border-[#8fd494]/30"
                                : buyIsHorde
                                  ? "bg-[#f3c95f]/10 border border-[#f3c95f]/30"
                                  : ""
                            }`}
                          >
                            <Money value={row.bhFloor} size="sm" />
                          </div>
                          <div className="text-[10px] text-[#667080] tabular mt-0.5">
                            {row.bhAuctions > 0 ? `${row.bhAuctions} listed` : "unlisted"}
                          </div>
                        </td>

                        <td className="py-2 px-2 text-right align-middle whitespace-nowrap hidden lg:table-cell">
                          <Money value={row.allianceFloor} size="sm" tone="muted" />
                        </td>

                        <td className="py-2 px-2.5 align-middle">
                          <span
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[5px] border text-[10.5px] font-semibold leading-none ${SIGNAL_STYLE[row.signal]}`}
                          >
                            {actionable && <ShieldCheck className="w-3 h-3 shrink-0" />}
                            {row.signal === "ghost-trap" && <ShieldAlert className="w-3 h-3 shrink-0" />}
                            <span>{row.signalLabel}</span>
                          </span>
                          <div className="text-[10.5px] text-[#909aa8] mt-0.5 truncate max-w-[205px]" title={row.signalNote}>
                            {row.signalNote}
                          </div>
                        </td>

                        <td className="py-2 pl-2 pr-4 text-right align-middle whitespace-nowrap">
                          {actionable && row.bestProfit !== null ? (
                            <ProfitCell profit={row.bestProfit} roi={row.bestRoi} />
                          ) : row.bestProfit !== null ? (
                            <div className="inline-flex flex-col items-end">
                              <Money
                                value={Math.abs(row.bestProfit)}
                                sign="−"
                                tone="muted"
                                size="sm"
                              />
                              <span className="text-[10px] text-[#667080]">to breakeven</span>
                            </div>
                          ) : (
                            <span className="text-xs text-[#667080]">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Footer */}
          {filtered.length > 6 && (
            <div className="px-4 py-2.5 border-t border-[rgba(168,186,206,0.1)] flex items-center justify-between text-xs text-[#909aa8] bg-[#0f131a]/40">
              <span>
                Showing {visible.length} of {filtered.length} tracked transmutes &amp; high-velocity staples
              </span>
              <button
                type="button"
                onClick={() => setShowAll(v => !v)}
                className="fv-btn-ghost px-2.5 py-1 rounded-[6px] text-xs font-semibold cursor-pointer"
              >
                {showAll ? "Show top 6" : `Show all ${filtered.length}`}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
