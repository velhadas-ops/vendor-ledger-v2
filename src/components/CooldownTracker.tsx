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
import { PROFESSION_ICONS, WowIcon } from "./WowIcon.tsx";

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
    <section className="fv-panel p-4 sm:p-5 space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="fv-diamond-head font-ui text-[14px] font-semibold text-[#ffdf8e]">
            Daily Cooldown Tracker
          </span>
          {readyTracked > 0 ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-[#8fd494]/16 text-[#9ee0ad] border border-[#8fd494]/40">
              <CheckCircle2 className="w-3 h-3" />
              {readyTracked} tracked {readyTracked === 1 ? "CD" : "CDs"} ready!
            </span>
          ) : activeTracked.length > 0 ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-[#1a222f] text-[#c5cbd6] border border-[rgba(168,186,206,0.16)]">
              <Clock className="w-3 h-3 text-[#f3c95f]" />
              {activeTracked.length} running
            </span>
          ) : (
            <span className="text-xs text-[#667080]">
              Click “Mark used” when you craft to track your 24h–96h timers + cheapest mat house
            </span>
          )}
        </div>

        {hasMyProfs && (
          <button
            type="button"
            onClick={() => setOnlyMyProfs(v => !v)}
            className={`h-[28px] px-2.5 rounded-[7px] text-[11.5px] font-semibold cursor-pointer ${
              onlyMyProfs ? "fv-pill-active" : "fv-pill"
            }`}
          >
            {onlyMyProfs ? "Showing my professions" : "Filter to my professions"}
          </button>
        )}
      </div>

      {!visible.length ? (
        <div className="py-5 text-center text-xs text-[#909aa8]">
          None of your selected professions have Classic cooldown crafts. Toggle off “Showing my professions” to compare all {allCooldowns.length} cooldowns.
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
                className={`p-3 rounded-[9px] border transition-colors flex flex-col justify-between gap-2.5 ${
                  trackedAndReady
                    ? "bg-[#8fd494]/[0.08] border-[#8fd494]/40"
                    : onCooldown
                      ? "bg-[#0c0f14]/90 border-[rgba(168,186,206,0.12)] opacity-85"
                      : matchesChar
                        ? "bg-[#12161d] border-[rgba(243,201,95,0.28)]"
                        : "bg-[#12161d] border-[rgba(168,186,206,0.12)]"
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
                      <div className="flex items-center gap-1.5 text-[10.5px] text-[#909aa8] mt-0.5">
                        <WowIcon icon={PROFESSION_ICONS[cd.def.profession]} size={13} ring="bronze" />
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
                        <div className="text-[10px] tabular">
                          {hasBwSavings ? (
                            <span className="text-[#ffdf8e] font-semibold">Best mats (w/ BW)</span>
                          ) : (
                            <span className="text-[#667080]">Horde mats</span>
                          )}
                          {cd.dailyProfit !== null && cd.dailyProfit > 0 && (
                            <span className="text-[#667080]"> · +{copper(cd.dailyProfit)}/d</span>
                          )}
                        </div>
                        {hasBwSavings && cd.profitHorde !== null && (
                          <div className="text-[10px] text-[#909aa8] tabular">
                            Horde mats: {cd.profitHorde >= 0 ? "+" : "−"}
                            {copper(Math.abs(cd.profitHorde))}
                          </div>
                        )}
                      </>
                    ) : (
                      <span className="text-xs text-[#667080]">—</span>
                    )}
                  </div>
                </div>

                {cd.isSpiked && cd.med14d !== null && (
                  <div className="text-[10.5px] px-2 py-1 rounded-[6px] bg-[#f07a62]/12 border border-[#f07a62]/30 text-[#f5a898]">
                    Spiked on AH — priced conservatively at 14d median (<strong>{copper(cd.med14d)}</strong>)
                  </div>
                )}

                {cd.bhMatSavings >= 500 && (
                  <div className="text-[10.5px] px-2 py-1 rounded-[6px] bg-[#e0ad4a]/10 border border-[#e0ad4a]/25 text-[#ffdf8e]">
                    Buy {cd.cheaperBhMats.join(", ")} on Blackwater to save{" "}
                    <strong>{copper(cd.bhMatSavings)}</strong>
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 pt-1 border-t border-[rgba(168,186,206,0.09)]">
                  <span
                    className={`inline-flex items-center gap-1 text-[11px] font-semibold tabular ${
                      trackedAndReady
                        ? "text-[#9ee0ad]"
                        : onCooldown
                          ? "text-[#ffdf8e]"
                          : "text-[#909aa8]"
                    }`}
                  >
                    <Clock className="w-3 h-3" />
                    {cd.usedAtMs === null
                      ? "Not tracked"
                      : formatCooldownRemaining(cd.remainingMs)}
                  </span>

                  <div className="inline-flex items-center gap-1.5">
                    {cd.usedAtMs !== null && (
                      <button
                        type="button"
                        onClick={() => onSetCooldownUsed(cd.def.key, null)}
                        className="p-1 rounded-[5px] text-[#667080] hover:text-[#f1efe9] cursor-pointer"
                        title="Reset timer"
                      >
                        <RotateCcw className="w-3 h-3" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onSetCooldownUsed(cd.def.key, Date.now())}
                      className={`px-2 py-1 rounded-[6px] text-[11px] font-semibold cursor-pointer ${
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
