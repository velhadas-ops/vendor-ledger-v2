import { ExternalLink, MapPin } from "lucide-react";
import { vendorWaypoint } from "../domain/vendorWaypoints.ts";
import type { VendorCatalog, VendorRoute } from "../domain/types.ts";
import { CopyButton } from "./CopyButton.tsx";

interface VendorBadgeProps {
  item: { id?: number; bkey?: string; sfx?: string; vendorNpc?: number | null };
  vendors: VendorCatalog | null;
  route?: VendorRoute | null;
  compact?: boolean;
  stacked?: boolean;
}

export function VendorBadge({ item, vendors, route = null, compact = false, stacked = false }: VendorBadgeProps) {
  const place = vendorWaypoint(item, vendors, route);
  if (!place) return null;

  return (
    <span
      className={
        stacked
          ? "flex flex-col items-start gap-1 text-[11.5px] text-[#909aa8]"
          : "inline-flex items-center gap-1.5 whitespace-nowrap text-[11.5px] text-[#909aa8]"
      }
    >
      <a
        href={`https://www.wowhead.com/forever/npc=${place.npc}`}
        target="_blank"
        rel="noopener noreferrer"
        onClick={e => e.stopPropagation()}
        className="inline-flex items-center gap-1 text-[#c9a36b] hover:text-[#ffdf8e] hover:underline whitespace-nowrap"
      >
        {!compact && <MapPin className="w-3 h-3 shrink-0 text-[#8f6a3d]" />}
        <span>
          {place.name || `NPC #${place.npc}`}
          {place.zone ? ` · ${place.zone}` : ""}
        </span>
        <ExternalLink className="w-2.5 h-2.5 opacity-70" />
      </a>
      {place.command && <CopyButton text={place.command} label="/way" title={place.command} />}
    </span>
  );
}
