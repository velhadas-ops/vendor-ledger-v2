import { Money } from "./Money.tsx";

interface BwPriceTagProps {
  bwFloor: number | null | undefined;
  hordeFloor?: number | null;
}

/**
 * Compact inline Blackwater (BW) AH floor readout placed directly beneath Horde AH prices
 * so both Horde and BW prices are visible at a glance on every row across the entire app.
 */
export function BwPriceTag({ bwFloor, hordeFloor }: BwPriceTagProps) {
  if (bwFloor === undefined || bwFloor === null || bwFloor <= 0) {
    return (
      <div className="text-[10px] text-[#667080]/80 tabular mt-0.5 whitespace-nowrap">
        BW <span className="text-[#667080]">—</span>
      </div>
    );
  }
  const cheaperOnBw = hordeFloor !== undefined && hordeFloor !== null && bwFloor < hordeFloor;
  return (
    <div
      className="text-[10px] tabular mt-0.5 whitespace-nowrap inline-flex items-center justify-end gap-1"
      title={
        cheaperOnBw
          ? "Cheaper on Blackwater (BW) AH than Horde AH"
          : "Live Blackwater (BW) AH floor"
      }
    >
      <span className="font-bold text-[#e0ad4a]">BW</span>
      <Money value={bwFloor} size="sm" tone={cheaperOnBw ? "positive" : "gold"} />
    </div>
  );
}
