import type { BwHouseMeta } from "../domain/history.ts";
import { Money } from "./Money.tsx";

export interface DualHousePriceProps {
  /** Primary EU PvP Horde AH floor in copper */
  hordeFloor: number | null | undefined;
  /** Live Blackwater (BW) neutral AH floor in copper */
  bwFloor: number | null | undefined;
  /**
   * Optional whole-app Blackwater buyer-reality metadata (from house=116 28d history + Alliance ceiling).
   * Prevents fake green "sell on BW" signals when BW is dead, spiked, or more expensive than Alliance AH.
   */
  bwMeta?: BwHouseMeta | null;
  /**
   * "buy"  -> highlights BW in sage green when BW is cheaper to buy than Horde.
   * "sell" -> highlights BW in sage green ONLY when net payout on BW (after 15% cut) beats Horde
   *           AND BW has verified real buyers (not dead / not priced above Alliance AH).
   */
  mode?: "buy" | "sell";
  /** Optional override when showing a local Auctionator scan for Horde */
  hordeLabel?: string;
  /** Optional alignment inside container (default "right" for table numeric columns) */
  align?: "left" | "right";
  /** Optional extra note rendered cleanly underneath (e.g. "Local scan") */
  subNote?: string;
}

/**
 * Unified Umbral-inspired Horde + Blackwater (BW) price cell used across every desk.
 * Uses a single calm obsidian recessed card with subtle 2px left faction accents and a
 * 1-glance BW buyer-reality indicator (solid sage dot = active BW buyers, amber = thin BW,
 * hollow dim dot = no real BW buyers / Alliance cheaper / dead).
 */
export function DualHousePrice({
  hordeFloor,
  bwFloor,
  bwMeta,
  mode = "buy",
  hordeLabel = "H",
  align = "right",
  subNote
}: DualHousePriceProps) {
  const hasHorde =
    hordeFloor !== null &&
    hordeFloor !== undefined &&
    Number.isFinite(hordeFloor) &&
    hordeFloor > 0;
  const hasBw =
    bwFloor !== null &&
    bwFloor !== undefined &&
    Number.isFinite(bwFloor) &&
    bwFloor > 0;

  const bwCheaperToBuy = hasHorde && hasBw && bwFloor < hordeFloor;
  const bwHigherNetSell =
    hasHorde && hasBw && Math.floor(bwFloor * 0.85) > Math.floor(hordeFloor * 0.95);

  const bwNoRealBuyers = Boolean(
    bwMeta &&
      hasBw &&
      (bwMeta.overpricedVsAlliance || bwMeta.isBwSpikeWall || bwMeta.tier === "dead")
  );
  const bwActiveBuyers = Boolean(bwMeta && hasBw && bwMeta.hasRealBuyers);
  const bwThin = Boolean(bwMeta && hasBw && !bwNoRealBuyers && bwMeta.tier === "thin");

  // On sell columns, ONLY light up BW green if BW actually has real buyers!
  const bwIsWin =
    mode === "sell"
      ? bwHigherNetSell && (!bwMeta || bwMeta.hasRealBuyers)
      : bwCheaperToBuy;

  const bwTitle = !hasBw
    ? "Not currently listed on Blackwater (BW) AH"
    : bwMeta
      ? `${bwMeta.reason}${mode === "sell" && bwHigherNetSell && bwMeta.hasRealBuyers ? " · Nets more than Horde after 15% cut" : mode === "buy" && bwCheaperToBuy ? " · Cheaper to buy on BW than Horde" : ""}`
      : mode === "sell"
        ? bwHigherNetSell
          ? "Blackwater (BW) nets more gold than Horde after the 15% neutral AH cut"
          : "Live Blackwater (BW) neutral AH floor (15% AH cut)"
        : bwCheaperToBuy
          ? "Cheaper to buy on Blackwater (BW) AH than Horde AH"
          : "Live Blackwater (BW) neutral AH floor";

  return (
    <div
      className={`inline-flex flex-col min-w-[136px] ${
        align === "right" ? "ml-auto" : ""
      }`}
    >
      <div className="rounded-[6px] bg-[#0c1017]/90 border border-[rgba(168,186,206,0.12)] divide-y divide-[rgba(168,186,206,0.07)] overflow-hidden">
        {/* Row 1: Horde AH */}
        <div
          title="EU PvP Horde AH lowest buyout (5% AH cut)"
          className="flex items-center justify-between gap-2 pl-2 pr-2 py-[3px] border-l-2 border-l-[#b85249]/75"
        >
          <span className="text-[9.5px] font-bold tracking-wider uppercase text-[#b88985] leading-none shrink-0">
            {hordeLabel}
          </span>
          <Money value={hasHorde ? hordeFloor : null} size="xs" tone="gold" />
        </div>

        {/* Row 2: Blackwater (BW) AH with real buyer-activity cue */}
        <div
          title={bwTitle}
          className={`flex items-center justify-between gap-2 pl-2 pr-2 py-[3px] border-l-2 ${
            bwIsWin
              ? "border-l-[#7cc984]/80 bg-[#8fd494]/[0.05]"
              : !hasBw || (mode === "sell" && bwNoRealBuyers)
                ? "border-l-[rgba(168,186,206,0.18)]"
                : bwActiveBuyers
                  ? "border-l-[#7cc984]/55"
                  : "border-l-[#c59a4f]/60"
          }`}
        >
          <span
            className={`inline-flex items-center gap-1 text-[9.5px] font-bold tracking-wider uppercase leading-none shrink-0 ${
              bwIsWin
                ? "text-[#8fd494]"
                : !hasBw || (mode === "sell" && bwNoRealBuyers)
                  ? "text-[#5f6978]"
                  : "text-[#a89572]"
            }`}
          >
            <span>BW</span>
            {hasBw && bwMeta && (
              <span
                aria-label={bwMeta.shortTag}
                className={`w-[5px] h-[5px] rounded-full shrink-0 ${
                  bwActiveBuyers
                    ? "bg-[#7cc984]"
                    : bwThin
                      ? "bg-[#c59a4f]"
                      : "border border-[#6a7484] bg-transparent"
                }`}
              />
            )}
          </span>
          <span className={mode === "sell" && bwNoRealBuyers ? "opacity-60" : ""}>
            <Money
              value={hasBw ? bwFloor : null}
              size="xs"
              tone={bwIsWin ? "positive" : "muted"}
            />
          </span>
        </div>
      </div>

      {subNote && (
        <div className="text-[9.5px] text-[#788290] text-right leading-none mt-1 pr-0.5">
          {subNote}
        </div>
      )}
    </div>
  );
}
