import { Money } from "./Money.tsx";

export interface DualHousePriceProps {
  /** Primary EU PvP Horde AH floor in copper */
  hordeFloor: number | null | undefined;
  /** Live Blackwater (BW) neutral AH floor in copper */
  bwFloor: number | null | undefined;
  /**
   * "buy"  -> highlights BW in sage green when BW is cheaper to buy than Horde.
   * "sell" -> highlights BW in sage green when net payout on BW (after 15% cut) beats Horde (after 5% cut).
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
 * Uses a single calm obsidian recessed card with subtle left faction accents instead of
 * loud colored boxes, keeping tables effortless to scan over dozens of rows.
 */
export function DualHousePrice({
  hordeFloor,
  bwFloor,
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
  const bwIsWin = mode === "sell" ? bwHigherNetSell : bwCheaperToBuy;

  const bwTitle = !hasBw
    ? "Not currently listed on Blackwater (BW) AH"
    : mode === "sell"
      ? bwHigherNetSell
        ? "Blackwater (BW) nets more gold than Horde even after the 15% neutral AH cut"
        : "Live Blackwater (BW) neutral AH floor (15% AH cut)"
      : bwCheaperToBuy
        ? "Cheaper to buy on Blackwater (BW) AH than Horde AH"
        : "Live Blackwater (BW) neutral AH floor";

  return (
    <div
      className={`inline-flex flex-col min-w-[134px] ${
        align === "right" ? "ml-auto" : ""
      }`}
    >
      <div className="rounded-[6px] bg-[#0c1017]/90 border border-[rgba(168,186,206,0.12)] divide-y divide-[rgba(168,186,206,0.07)] overflow-hidden">
        {/* Row 1: Horde AH */}
        <div
          title="EU PvP Horde AH lowest buyout (5% AH cut)"
          className="flex items-center justify-between gap-2.5 pl-2 pr-2 py-[3px] border-l-2 border-l-[#b85249]/75"
        >
          <span className="text-[9.5px] font-bold tracking-wider uppercase text-[#b88985] leading-none shrink-0">
            {hordeLabel}
          </span>
          <Money value={hasHorde ? hordeFloor : null} size="xs" tone="gold" />
        </div>

        {/* Row 2: Blackwater (BW) AH */}
        <div
          title={bwTitle}
          className={`flex items-center justify-between gap-2.5 pl-2 pr-2 py-[3px] border-l-2 ${
            bwIsWin
              ? "border-l-[#7cc984]/80 bg-[#8fd494]/[0.05]"
              : hasBw
                ? "border-l-[#c59a4f]/65"
                : "border-l-[rgba(168,186,206,0.16)]"
          }`}
        >
          <span
            className={`text-[9.5px] font-bold tracking-wider uppercase leading-none shrink-0 ${
              bwIsWin
                ? "text-[#8fd494]"
                : hasBw
                  ? "text-[#a89572]"
                  : "text-[#586272]"
            }`}
          >
            BW
          </span>
          <Money
            value={hasBw ? bwFloor : null}
            size="xs"
            tone={bwIsWin ? "positive" : "muted"}
          />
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
