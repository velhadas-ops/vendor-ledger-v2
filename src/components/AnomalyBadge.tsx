import { AlertTriangle } from "lucide-react";
import type { PriceAnomaly } from "../domain/types.ts";

export function AnomalyBadge({ anomaly }: { anomaly: PriceAnomaly }) {
  if (anomaly.level === "ok") return null;
  const isSpike = anomaly.level === "spike";
  return (
    <span
      title={anomaly.reason}
      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold tracking-wide ${
        isSpike
          ? "bg-[#f07a62]/15 text-[#f07a62] border border-[#f07a62]/35"
          : "bg-[#f3c95f]/12 text-[#f3c95f] border border-[#f3c95f]/30"
      }`}
    >
      <AlertTriangle className="w-2.5 h-2.5 shrink-0" />
      {isSpike ? `${anomaly.ratio?.toFixed(1)}× trap` : "Elevated"}
    </span>
  );
}
