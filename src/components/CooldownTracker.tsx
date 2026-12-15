import { useMemo, useState } from "react";
import { CheckCircle2, Clock, RotateCcw } from "lucide-react";
import { CRAFTING_PROFESSIONS } from "../domain/crafting.ts";
import {
  evaluateCooldowns,
  formatCooldownRemaining
} from "../domain/cooldowns.ts";
import type { ItemHistorySummary } from "../domain/history.ts";
import { copper } from "../domain/money.ts";
import type { CraftingProfession, HouseKey } from "../domain/types.ts";
import { ItemIcon } from "./ItemIcon.tsx";
import { Money } from "./Money.tsx";

interface CooldownTrackerProps {
  houseFloors: ReadonlyMap<number, Partial<Record<HouseKey, number>>>;
  historyMap?: ReadonlyMap<number, ItemHistorySummary> | null;
  myProfessions: Partial<Record<CraftingProfession, number>>;
  cooldownUsedAt: Readonly<Record<string, number>>;
  nowMs: number;
  onSetCooldownUsed: (key: string, usedAtMs: number | null) => void;
}

export function CooldownTracker({
  houseFloors,
  historyMap,
  myProfessions,
  cooldownUsedAt,
  nowMs,
  onSetCooldownUsed
}: CooldownTrackerProps) {
  const hasMyProfs = useMemo(
    () => Object.values(myProfessions).some(s => typeof s === "number" && s > 0),
    [myProfessions]
  );
  const [onlyMyProfs, setOnlyMyProfs] = useState(false);

  const allCooldowns = useMemo(
    () => evaluateCooldowns(houseFloors, cooldownUsedAt, nowMs, undefined, historyMap),
    [houseFloors, cooldownUsedAt, nowMs, historyMap]
  );

  const visible = useMemo(() => {
    if (!onlyMyProfs || !hasMyProfs) return allCooldowns;
    return allCooldowns.filter(c => (myProfessions[c.def.profession] ?? 0) > 0);
  }, [allCooldowns, onlyMyProfs, hasMyProfs, myProfessions]);

  const activeTracked = allCooldowns.filter(c => c.usedAtMs !== null);
  const readyTracked = activeTracked.filter(c => c.isReady).length;

  return (
    <section className="fv-panel p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#f1efe9]">
            Daily Cooldowns
          </h2>
          {readyTracked > 0 ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[5px] text-[11px] font-medium bg-[#7fd693]/12 text-[#7fd693] border border-[#7fd693]/30">
              <CheckCircle2 className="w-3 h-3" />
              {readyTracked} ready
            </span>
          ) : activeTracked.length > 0 ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[5px] text-[11px] font-medium bg-[#0d0b09] text-[#cdbfa7] border border-[rgba(214,177,120,0.16)]">
              <Clock className="w-3 h-3 text-[#e5be67]" />
              {activeTracked.length} running
            </span>
          ) : (
            <span className="text-xs text-[#978a73]">
              Track 24h–96h profession cooldowns and cheapest mat source.
            </span>
          )}
        </div>

        {hasMyProfs && (
          <button
            type="button"
            onClick={() => setOnlyMyProfs(v => !v)}
            className={`h-8 px-3 rounded-[6px] text-xs font-medium cursor-pointer ${
              onlyMyProfs ? "fv-pill-active" : "fv-pill"
            }`}
          >
            {onlyMyProfs ? "My professions" : "Filter to my professions"}
          </button>
        )}
      </div>

      {!visible.length ? (
        <div className="py-6 text-center text-xs text-[#978a73]">
          None of your selected professions have Classic cooldown crafts.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
          {visible.map(cd => {
            const onCooldown = cd.usedAtMs !== null && !cd.isReady;
            const trackedAndReady = cd.usedAtMs !== null && cd.isReady;
            const profit = cd.profitBestMats;
            const hasBwSavings = cd.bhMatSavings > 0 && cd.cheaperBhMats.length > 0;
            const matchesChar = (myProfessions[cd.def.profession] ?? 0) > 0;

            return (
              <div
                key={cd.def.key}
                className={`p-3 rounded-[6px] border flex flex-col justify-between gap-2.5 transition-colors ${
                  trackedAndReady
                    ? "bg-[#7fd693]/[0.06] border-[#7fd693]/35"
                    : onCooldown
                      ? "bg-[#0d0b09] border-[rgba(214,177,120,0.12)] opacity-80"
                      : matchesChar
                        ? "bg-[#0d0b09] border-[#e5be67]/30"
                        : "bg-[#0d0b09] border-[rgba(214,177,120,0.16)]"
                }`}
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div
                    data-item-id={cd.def.productId}
                    data-item-name={cd.def.productName}
                    data-item-quality={2}
                    data-item-icon={cd.def.icon}
                    className="flex items-center gap-2.5 min-w-0"
                  >
                    <ItemIcon icon={cd.def.icon} quality={2} size="sm" />
                    <div className="min-w-0">
                      <div className="text-[13px] font-semibold text-[#f1efe9] truncate">
                        {cd.def.name}
                      </div>
                      <div className="flex items-center gap-1.5 text-[11px] text-[#978a73] mt-0.5">
                        <span>{CRAFTING_PROFESSIONS[cd.def.profession]}</span>
                        <span>·</span>
                        <span>{cd.def.hours % 24 === 0 ? `${cd.def.hours / 24}d CD` : `${cd.def.hours}h CD`}</span>
                      </div>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    {profit !== null ? (
                      <>
                        <Money
                          value={profit}
                          sign={profit > 0 ? "+" : profit < 0 ? "−" : ""}
                          tone={profit > 0 ? "positive" : profit < 0 ? "negative" : "muted"}
                          size="sm"
                        />
                        <div className="text-[10.5px] tabular mt-0.5">
                          {hasBwSavings ? (
                            <span className="text-[#e5be67] font-medium">Best w/ BW</span>
                          ) : cd.usesBhOnlyMats ? (
                            <span className="text-[#e5be67] font-medium">BW mats only</span>
                          ) : (
                            <span className="text-[#6e6354]">Horde mats</span>
                          )}
                          {cd.dailyProfit !== null && cd.dailyProfit > 0 && (
                            <span className="text-[#6e6354]"> · +{copper(cd.dailyProfit)}/d</span>
                          )}
                        </div>
                        {hasBwSavings && cd.profitHorde !== null && (
                          <div className="text-[10px] text-[#978a73] tabular">
                            Horde: {cd.profitHorde >= 0 ? "+" : "−"}
                            {copper(Math.abs(cd.profitHorde))}
                          </div>
                        )}
                      </>
                    ) : (
                      <span className="text-xs text-[#6e6354]">—</span>
                    )}
                  </div>
                </div>

                {cd.isSpiked && cd.med14d !== null && (
                  <div className="text-[11px] px-2.5 py-1.5 rounded-[5px] bg-[#f07a62]/10 border border-[#f07a62]/25 text-[#f07a62]">
                    Spiked on AH — priced at 14d median (<strong>{copper(cd.med14d)}</strong>)
                  </div>
                )}

                {cd.bhMatSavings >= 500 && (
                  <div className="text-[11px] px-2.5 py-1.5 rounded-[5px] bg-[#e5be67]/10 border border-[#e5be67]/25 text-[#e5be67]">
                    Buy {cd.cheaperBhMats.join(", ")} on Blackwater to save{" "}
                    <strong>{copper(cd.bhMatSavings)}</strong>
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[rgba(214,177,120,0.10)]">
                  <span
                    className={`inline-flex items-center gap-1.5 text-xs font-medium tabular ${
                      trackedAndReady
                        ? "text-[#7fd693]"
                        : onCooldown
                          ? "text-[#e5be67]"
                          : "text-[#978a73]"
                    }`}
                  >
                    <Clock className="w-3.5 h-3.5" />
                    {cd.usedAtMs === null
                      ? "Not tracked"
                      : formatCooldownRemaining(cd.remainingMs)}
                  </span>

                  <div className="inline-flex items-center gap-1.5">
                    {cd.usedAtMs !== null && (
                      <button
                        type="button"
                        onClick={() => onSetCooldownUsed(cd.def.key, null)}
                        className="fv-btn-ghost h-8 w-8 rounded-[6px] inline-flex items-center justify-center text-[#978a73] hover:text-[#f1efe9] cursor-pointer"
                        title="Reset timer"
                        aria-label="Reset cooldown timer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onSetCooldownUsed(cd.def.key, Date.now())}
                      className={`h-8 px-3 rounded-[6px] text-xs font-medium cursor-pointer ${
                        onCooldown ? "fv-btn-ghost" : "fv-pill-active"
                      }`}
                    >
                      {onCooldown ? "Restart CD" : "Mark used"}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
