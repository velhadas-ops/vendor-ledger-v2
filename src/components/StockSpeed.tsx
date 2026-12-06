import { speedBand, speedLabel, stockDaysText, stockSpeedFill } from "../domain/money.ts";

interface StockSpeedProps {
  demand: number | null;
  stockDays: number | null;
  stockQty?: number | null;
  saleRate?: number | null;
  compact?: boolean;
}

export function StockSpeed({ demand, stockDays, stockQty, saleRate, compact = false }: StockSpeedProps) {
  const band = speedBand(stockDays);
  const fill = stockSpeedFill(stockDays);
  const barColor =
    band === "fast"
      ? "bg-[#8fd494]"
      : band === "steady"
        ? "bg-[#f3c95f]"
        : band === "slow"
          ? "bg-[#e8a25a]"
          : band === "rare"
            ? "bg-[#f07a62]"
            : "bg-[#6e6354]";

  const labelColor =
    band === "fast"
      ? "text-[#8fd494]"
      : band === "steady"
        ? "text-[#f3c95f]"
        : band === "slow"
          ? "text-[#e8a25a]"
          : band === "rare"
            ? "text-[#f07a62]"
            : "text-[#6e6354]";

  const tooltip =
    stockDays !== null && demand
      ? `${(stockQty ?? 0).toLocaleString()} listed ÷ ${demand.toLocaleString("en-US", { maximumFractionDigits: 1 })} TSM regional est. sales/day = ${stockDaysText(stockDays)}d stock (${speedLabel(stockDays)})`
      : "Stock speed needs both listed units and TSM regional sales/day.";

  return (
    <div className="flex flex-col items-end gap-0.5 tabular" title={tooltip}>
      <div className="flex items-baseline gap-1.5">
        {saleRate != null && saleRate > 0 ? (
          <span
            className={`text-[13.5px] font-bold ${saleRate >= 0.45 ? "text-[#8fd494]" : saleRate >= 0.2 ? "text-[#f3e9d7]" : "text-[#978a73]"}`}
          >
            {Math.round(saleRate * 100)}%
          </span>
        ) : (
          <span className="text-[13.5px] font-semibold text-[#f3e9d7]">
            {demand && demand > 0 ? `≈${demand.toLocaleString("en-US", { maximumFractionDigits: 1 })}/d` : "—"}
          </span>
        )}
      </div>

      {!compact && saleRate != null && saleRate > 0 && (
        <span className="text-[11px] text-[#978a73]">
          {demand && demand > 0 ? `≈${demand.toLocaleString("en-US", { maximumFractionDigits: 1 })}/day` : "low vol"}
        </span>
      )}

      <div className="w-16 h-[3px] rounded-full bg-[#2a2119] overflow-hidden mt-0.5">
        <div className={`h-full rounded-full transition-all ${barColor}`} style={{ width: `${fill}%` }} />
      </div>

      <span className={`text-[10.5px] font-medium ${labelColor}`}>
        {stockDays !== null ? `${stockDays < 0.1 ? "" : "≈"}${stockDaysText(stockDays)}d · ${speedLabel(stockDays)}` : "Unknown"}
      </span>
    </div>
  );
}
