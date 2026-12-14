import { useMemo, useState } from "react";
import { Radio, ShieldAlert, ShieldCheck, Sparkles } from "lucide-react";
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

interface TransmuteArbRadarProps {
  houseScans: HouseScans | null;
  historyMap?: Map<number, ItemHistorySummary> | null;
  bwHistoryMap?: Map<number, ItemHistorySummary> | null;
  bwMetaMap?: Map<number, BwHouseMeta> | null;
  loading: boolean;
  error: string;
  onOpenCrossHouse?: () => void;
  onOpenLookup: (query: string) => void;
}

const GROUP_LABELS: { key: "all" | RadarGroup; label: string }[] = [
  { key: "all", label: "All staples" },
  { key: "transmute", label: "Transmutes" },
  { key: "essence", label: "Essences & Mats" },
  { key: "staple", label: "Raid staples" }
];

const SIGNAL_STYLE: Record<RadarSignal, string> = {
  "arb-bh-to-horde": "bg-[#7fd693]/12 text-[#7fd693] border-[#7fd693]/35",
  "arb-horde-to-bh": "bg-[#e5be67]/12 text-[#e5be67] border-[#e5be67]/35",
  "ghost-trap": "bg-[#f07a62]/12 text-[#f07a62] border-[#f07a62]/35",
  watch: "bg-[rgba(214,177,120,0.06)] text-[#978a73] border-[rgba(214,177,120,0.18)]"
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
  onOpenLookup
}: TransmuteArbRadarProps) {
  const [group, setGroup] = useState<"all" | RadarGroup>("all");
  const [arbOnly, setArbOnly] = useState(false);
  const [hideTraps, setHideTraps] = useState(true);
  const [showAll, setShowAll] = useState(false);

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
    return terms.length ? buildAuctionatorSearchList("BH Transmute Arbs", terms) : "";
  }, [allRows]);

  return (
    <section className="fv-panel overflow-hidden">
      {/* Compact Header */}
      <div className="px-3.5 py-2.5 border-b border-[rgba(214,177,120,0.10)] flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <h2 className="text-sm font-semibold text-[#f1efe9]">
            Transmutes &amp; High-Velocity Staples
          </h2>
          {counts.arbs > 0 ? (
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[5px] text-[11px] font-semibold bg-[#7fd693]/12 text-[#7fd693] border border-[#7fd693]/30 tabular">
              {counts.arbs} live {counts.arbs === 1 ? "arb" : "arbs"}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-xs text-[#978a73]">
              <Radio className="w-3 h-3" />
              {loading ? "Syncing…" : `Watching ${counts.total}`}
            </span>
          )}
          {counts.matSavings > 0 && (
            <span className="text-xs text-[#978a73] hidden sm:inline">
              · {counts.matSavings} cheaper on BW
            </span>
          )}
        </div>

        {arbShoppingList && (
          <CopyButton text={arbShoppingList} label="Copy arb list" size="sm" />
        )}
      </div>

      {error && (
        <div className="px-3.5 py-2 text-xs bg-[#f07a62]/10 border-b border-[#f07a62]/25 text-[#f07a62]">
          Cross-house snapshot note: {error}
        </div>
      )}

      {/* Filter Bar */}
      <div className="px-3.5 py-2 border-b border-[rgba(214,177,120,0.10)] flex flex-wrap items-center justify-between gap-2 bg-[#0d0b09]/60">
        <div className="flex flex-wrap items-center gap-1.5">
          {GROUP_LABELS.map(g => (
            <button
              key={g.key}
              type="button"
              onClick={() => setGroup(g.key)}
              className={`h-8 px-2.5 rounded-[6px] text-xs font-medium cursor-pointer ${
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
            className={`h-8 px-2.5 rounded-[6px] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
              arbOnly ? "fv-pill-active" : "fv-pill"
            }`}
          >
            <Sparkles className="w-3 h-3" />
            <span>Arbs only</span>
            <span className="text-[10.5px] opacity-75 tabular">{counts.arbs}</span>
          </button>

          <button
            type="button"
            onClick={() => setHideTraps(v => !v)}
            title="Hide Blackwater listings priced higher than Alliance AH"
            className={`h-8 px-2.5 rounded-[6px] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
              hideTraps ? "fv-pill-active" : "fv-pill"
            }`}
          >
            <ShieldCheck className="w-3 h-3" />
            <span>Hide BW traps</span>
            {counts.traps > 0 && (
              <span className="text-[10.5px] opacity-75 tabular">{counts.traps}</span>
            )}
          </button>
        </div>
      </div>

      {/* Radar Table */}
      <div className="overflow-x-auto">
        <table className="w-full border-collapse min-w-[760px]">
          <thead>
            <tr className="fv-table-head text-[11px] font-semibold uppercase tracking-wider text-[#978a73]">
              <th className="py-2.5 pl-3.5 pr-2 text-left">TRANSMUTE / STAPLE</th>
              <th className="py-2.5 px-2 text-right w-[108px] text-[#f07a62]">HORDE</th>
              <th className="py-2.5 px-2 text-right w-[112px] text-[#e5be67]">BLACKWATER</th>
              <th className="py-2.5 px-2 text-right w-[108px] hidden lg:table-cell text-[#569bf0]">
                ALLIANCE
              </th>
              <th className="py-2.5 px-2.5 text-left w-[205px]">SIGNAL</th>
              <th className="py-2.5 pl-2 pr-3.5 text-right w-[130px]">NET / GAP</th>
            </tr>
          </thead>
          <tbody>
            {!allRows.length ? (
              <tr>
                <td colSpan={6} className="py-8 text-center text-xs text-[#978a73]">
                  {loading
                    ? "Syncing Horde, Blackwater, and Alliance snapshots…"
                    : "Waiting for aligned Horde & Blackwater snapshots…"}
                </td>
              </tr>
            ) : !visible.length ? (
              <tr>
                <td colSpan={6} className="py-8 text-center text-xs text-[#978a73]">
                  No staples match this filter. Toggle off &ldquo;Arbs only&rdquo; to monitor live
                  spreads.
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
                    <td className="py-2 pl-3.5 pr-2">
                      <div
                        data-item-id={row.id}
                        data-item-name={row.name}
                        data-item-quality={row.quality}
                        data-item-icon={row.icon}
                        className="flex items-center gap-2.5 min-w-0"
                      >
                        <ItemIcon icon={row.icon} quality={row.quality} category="supplies" size="sm" />
                        <div className="min-w-0">
                          <div
                            className={`font-ui text-[13px] font-semibold leading-snug truncate ${rarityTextClass(row.quality)}`}
                          >
                            {row.name}
                          </div>
                          <div className="text-[10.5px] text-[#6e6354] flex items-center gap-1.5">
                            <span>{row.tag}</span>
                            <span>·</span>
                            <span className="tabular text-[#978a73]">≈{Math.round(row.demand)}/d</span>
                          </div>
                        </div>
                      </div>
                    </td>

                    <td className="py-2 px-2 text-right align-middle whitespace-nowrap">
                      <div
                        className={`inline-block px-1.5 py-0.5 rounded-[4px] ${
                          buyIsHorde
                            ? "bg-[#7fd693]/10 border border-[#7fd693]/30"
                            : buyIsBh
                              ? "bg-[#e5be67]/10 border border-[#e5be67]/30"
                              : ""
                        }`}
                      >
                        <Money value={row.hordeFloor} size="sm" />
                      </div>
                    </td>

                    <td className="py-2 px-2 text-right align-middle whitespace-nowrap">
                      <div
                        className={`inline-block px-1.5 py-0.5 rounded-[4px] ${
                          buyIsBh
                            ? "bg-[#7fd693]/10 border border-[#7fd693]/30"
                            : buyIsHorde
                              ? "bg-[#e5be67]/10 border border-[#e5be67]/30"
                              : ""
                        }`}
                      >
                        <Money value={row.bhFloor} size="sm" />
                      </div>
                      <div className="text-[10px] text-[#6e6354] tabular mt-0.5">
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
                      <div
                        className="text-[10.5px] text-[#978a73] mt-0.5 truncate max-w-[200px]"
                        title={row.signalNote}
                      >
                        {row.signalNote}
                      </div>
                    </td>

                    <td className="py-2 pl-2 pr-3.5 text-right align-middle whitespace-nowrap">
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
                          <span className="text-[10px] text-[#6e6354]">to breakeven</span>
                        </div>
                      ) : (
                        <span className="text-xs text-[#6e6354]">—</span>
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
        <div className="px-3.5 py-2 border-t border-[rgba(214,177,120,0.10)] flex items-center justify-between text-xs text-[#978a73]">
          <span>
            Showing {visible.length} of {filtered.length} tracked staples
          </span>
          <button
            type="button"
            onClick={() => setShowAll(v => !v)}
            className="fv-btn-ghost h-8 px-2.5 rounded-[6px] text-xs font-medium cursor-pointer"
          >
            {showAll ? "Show top 6" : `Show all ${filtered.length}`}
          </button>
        </div>
      )}
    </section>
  );
}
