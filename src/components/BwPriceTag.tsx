import { Money } from "./Money.tsx";

interface BwPriceTagProps {
  bwFloor: number | null | undefined;
  hordeFloor?: number | null;
}

/**
 * Compact block-level Blackwater (BW) AH floor readout placed directly beneath Horde AH prices
 * so both Horde and BW prices stack cleanly on two distinct lines on every row across the app.
 */
export function BwPriceTag({ bwFloor, hordeFloor }: BwPriceTagProps) {
  if (bwFloor === undefined || bwFloor === null || bwFloor <= 0) {
    return (
      <div className="flex items-center justify-end gap-1 text-[10.5px] text-[#667080] tabular mt-1 whitespace-nowrap">
        <span className="font-semibold text-[#8c7344]">BW</span>
        <span>—</span>
      </div>
    );
  }
  const cheaperOnBw = hordeFloor !== undefined && hordeFloor !== null && bwFloor < hordeFloor;
  return (
    <div
      className="flex items-center justify-end gap-1 text-[10.5px] tabular mt-1 whitespace-nowrap"
      title={
        cheaperOnBw
          ? "Cheaper on Blackwater (BW) AH than Horde AH"
          : "Live Blackwater (BW) AH floor"
      }
    >
      <span
        className={`px-1 py-[0.5px] rounded-[3px] text-[9.5px] font-bold leading-none ${
          cheaperOnBw
            ? "bg-[#8fd494]/16 text-[#9ee0ad] border border-[#8fd494]/35"
            : "bg-[#e0ad4a]/14 text-[#f0c96d] border border-[#e0ad4a]/30"
        }`}
      >
        BW
      </span>
      <Money value={bwFloor} size="sm" tone={cheaperOnBw ? "positive" : "gold"} />
    </div>
  );
}
