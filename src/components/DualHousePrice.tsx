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
 * Clean 2-line typographic Horde + Blackwater (BW) price cell used across every desk.
 * Line 1: crisp Horde AH price right-aligned (no cramped inner box).
 * Line 2: subtle muted BW price with 1-glance buyer-reality dot + optional sub-note.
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

  const showHordeTag = Boolean(hordeLabel && hordeLabel !== "H");

  return (
    <div
      className={`inline-flex flex-col leading-tight ${
        align === "right" ? "items-end ml-auto text-right" : "items-start text-left"
      }`}
    >
      {/* Line 1: Crisp Horde AH price */}
      <div
        title="EU PvP Horde AH lowest buyout (5% AH cut)"
        className="inline-flex items-baseline gap-1.5"
      >
        {showHordeTag && (
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#978a73] leading-none">
            {hordeLabel}
          </span>
        )}
        <Money value={hasHorde ? hordeFloor : null} size="sm" tone="gold" />
      </div>

      {/* Line 2: Subtle muted BW price (+ optional subNote / -5%) */}
      <div
        title={bwTitle}
        className="inline-flex items-center gap-1.5 mt-1 text-[11px] leading-none"
      >
        <span
          className={`inline-flex items-center gap-1 text-[10px] font-semibold tracking-wide uppercase ${
            bwIsWin
              ? "text-[#7fd693]"
              : !hasBw || (mode === "sell" && bwNoRealBuyers)
                ? "text-[#6e6354]"
                : "text-[#978a73]"
          }`}
        >
          <span>BW</span>
          {hasBw && bwMeta && (
            <span
              aria-label={bwMeta.shortTag}
              className={`w-[5px] h-[5px] rounded-full shrink-0 ${
                bwActiveBuyers
                  ? "bg-[#7fd693]"
                  : bwThin
                    ? "bg-[#e0ad4a]"
                    : "border border-[#6e6354] bg-transparent"
              }`}
            />
          )}
        </span>
        <span className={mode === "sell" && bwNoRealBuyers ? "opacity-55" : ""}>
          <Money
            value={hasBw ? bwFloor : null}
            size="xs"
            tone={bwIsWin ? "positive" : "muted"}
          />
        </span>
        {subNote && (
          <span className="text-[10px] text-[#7c705d] tabular">
            · {subNote}
          </span>
        )}
      </div>
    </div>
  );
}
