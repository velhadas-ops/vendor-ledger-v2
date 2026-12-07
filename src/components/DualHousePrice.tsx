import { Money } from "./Money.tsx";

export interface DualHousePriceProps {
  /** Primary EU PvP Horde AH floor in copper */
  hordeFloor: number | null | undefined;
  /** Live Blackwater (BW) neutral AH floor in copper */
  bwFloor: number | null | undefined;
  /**
   * "buy"  -> highlights BW in emerald when BW is cheaper to buy than Horde.
   * "sell" -> highlights BW in emerald when net payout on BW (after 15% cut) beats Horde (after 5% cut).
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
 * Single unified Horde + Blackwater (BW) price display used across every Vendor Ledger desk.
 * Both rows live inside matching fixed-rail capsules:
 * - Top row:    Crimson dot + "H"  -> Horde AH price (primary gold)
 * - Bottom row: Amber/Emerald dot + "BW" -> Blackwater AH price (emerald when BW beats Horde)
 */
export function DualHousePrice({
  hordeFloor,
  bwFloor,
  mode = "buy",
  hordeLabel = "H",
  align = "right",
  subNote
}: DualHousePriceProps) {
  const hasHorde = hordeFloor !== null && hordeFloor !== undefined && Number.isFinite(hordeFloor) && hordeFloor > 0;
  const hasBw = bwFloor !== null && bwFloor !== undefined && Number.isFinite(bwFloor) && bwFloor > 0;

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
      className={`inline-flex flex-col gap-[3px] min-w-[132px] ${
        align === "right" ? "ml-auto" : ""
      }`}
    >
      {/* Row 1: Horde AH */}
      <div
        title="EU PvP Horde AH lowest buyout (5% AH cut)"
        className="flex items-center justify-between gap-2 px-1.5 py-[2.5px] rounded-[5px] bg-[#e0503f]/[0.09] border border-[#e0503f]/28"
      >
        <span className="inline-flex items-center gap-1 text-[9.5px] font-extrabold tracking-wider uppercase text-[#f48a7c] leading-none shrink-0">
          <span className="w-[5px] h-[5px] rounded-full bg-[#e0503f] shrink-0" />
          {hordeLabel}
        </span>
        <Money value={hasHorde ? hordeFloor : null} size="xs" tone="gold" />
      </div>

      {/* Row 2: Blackwater (BW) AH */}
      <div
        title={bwTitle}
        className={`flex items-center justify-between gap-2 px-1.5 py-[2.5px] rounded-[5px] border ${
          bwIsWin
            ? "bg-[#8fd494]/[0.11] border-[#8fd494]/38"
            : hasBw
              ? "bg-[#e0ad4a]/[0.06] border-[#e0ad4a]/22"
              : "bg-[#0d1118]/75 border-[rgba(168,186,206,0.1)]"
        }`}
      >
        <span
          className={`inline-flex items-center gap-1 text-[9.5px] font-extrabold tracking-wider uppercase leading-none shrink-0 ${
            bwIsWin ? "text-[#9ee0ad]" : hasBw ? "text-[#e5bc68]" : "text-[#586272]"
          }`}
        >
          <span
            className={`w-[5px] h-[5px] rounded-full shrink-0 ${
              bwIsWin ? "bg-[#8fd494]" : hasBw ? "bg-[#e0ad4a]" : "bg-[#495262]"
            }`}
          />
          BW
        </span>
        <Money
          value={hasBw ? bwFloor : null}
          size="xs"
          tone={bwIsWin ? "positive" : "muted"}
        />
      </div>

      {subNote && (
        <div className="text-[9.5px] text-[#788290] text-right leading-none pr-0.5">
          {subNote}
        </div>
      )}
    </div>
  );
}
