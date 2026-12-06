import { roiPercent } from "../domain/money.ts";
import { Money } from "./Money.tsx";

interface ProfitCellProps {
  profit: number | null;
  roi: number | null;
  emptyText?: string;
  emptyRoiText?: string;
}

export function ProfitCell({
  profit,
  roi,
  emptyText = "—",
  emptyRoiText
}: ProfitCellProps) {
  const pos = profit !== null && profit > 0;
  const neg = profit !== null && profit < 0;

  return (
    <div className="flex flex-col items-end">
      <Money
        value={profit}
        sign={pos ? "+" : neg ? "−" : ""}
        tone={pos ? "positive" : neg ? "negative" : "muted"}
        emptyText={emptyText}
      />
      {roi !== null ? (
        <span
          title="Return on cost: net profit ÷ buy/material cost"
          className="mt-1 inline-flex items-center gap-1 px-1.5 py-[1px] rounded-[4px] bg-[#0d121a] border border-[rgba(168,186,206,0.15)] text-[10px] leading-[14px] font-medium text-[#7e8897] tabular"
        >
          <span>ROI</span>
          <b className={pos ? "text-[#b6d9be] font-semibold" : neg ? "text-[#dea094] font-semibold" : "text-[#909aa8] font-semibold"}>
            {pos ? "+" : ""}
            {roiPercent(roi)}
          </b>
        </span>
      ) : emptyRoiText ? (
        <span className="mt-1 text-[10.5px] text-[#667080]">{emptyRoiText}</span>
      ) : null}
    </div>
  );
}
