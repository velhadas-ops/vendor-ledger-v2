import { useState, type ReactNode } from "react";
import type { CraftingProfession, HouseKey } from "../domain/types.ts";

export const PROFESSION_ICONS: Record<CraftingProfession | "all", string> = {
  all: "inv_misc_bag_10_black",
  alchemy: "trade_alchemy",
  blacksmithing: "trade_blacksmithing",
  enchanting: "trade_engraving",
  engineering: "trade_engineering",
  leatherworking: "trade_leatherworking",
  tailoring: "trade_tailoring",
  cooking: "inv_misc_food_15",
  "first-aid": "spell_holy_sealofsacrifice",
  mining: "trade_mining"
};

export const HOUSE_ICONS: Record<HouseKey | "local", string> = {
  horde: "inv_bannerpvp_01",
  alliance: "inv_bannerpvp_02",
  neutral: "inv_misc_coin_02",
  local: "inv_misc_spyglass_03"
};

export const DESK_ICONS = {
  session: "inv_misc_coin_01",
  crafting: "trade_blacksmithing",
  market: "inv_misc_map_01",
  sniper: "ability_hunter_snipershot",
  ledger: "inv_misc_book_09",
  events: "inv_misc_ticket_darkmoon_01",
  timing: "inv_misc_pocketwatch_01",
  trade: "inv_misc_coin_01",
  opportunities: "inv_misc_bag_08",
  cross: "inv_misc_map_01",
  reverse: "inv_misc_coin_06",
  goal: "ability_mount_ridinghorse",
  lookup: "inv_misc_spyglass_02",
  watchlist: "inv_misc_book_09"
} as const;

export const CATEGORY_ICONS: Record<string, string> = {
  all: "inv_misc_bag_10",
  firstaid: "inv_misc_book_08",
  manuals: "inv_misc_book_03",
  recipes: "inv_scroll_03",
  potions: "inv_potion_54",
  supplies: "inv_fabric_mageweave_01",
  gear: "inv_chest_plate06",
  materials: "inv_ore_mithril_02",
  consumables: "inv_potion_51",
  other: "inv_misc_gem_01"
};

interface WowIconProps {
  icon: string;
  size?: number;
  ring?: "bronze" | "gold" | "horde" | "alliance" | "neutral" | "none";
  fallback?: ReactNode;
  className?: string;
}

const RING_STYLES: Record<NonNullable<WowIconProps["ring"]>, string> = {
  bronze: "border-[rgba(168,186,206,0.3)]",
  gold: "border-[rgba(243,201,95,0.62)] shadow-[0_0_10px_-3px_rgba(243,201,95,0.55)]",
  horde: "border-[rgba(224,80,63,0.65)]",
  alliance: "border-[rgba(79,147,234,0.65)]",
  neutral: "border-[rgba(224,173,74,0.65)]",
  none: "border-black/70"
};

export function WowIcon({
  icon,
  size = 22,
  ring = "bronze",
  fallback,
  className = ""
}: WowIconProps) {
  const [stage, setStage] = useState<0 | 1 | 2>(0);
  const slug = icon.toLowerCase();
  const src =
    stage === 0
      ? `https://wow.zamimg.com/images/wow/icons/medium/${slug}.jpg`
      : stage === 1
        ? `https://render-eu.worldofwarcraft.com/icons/36/${slug}.jpg`
        : null;

  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size, boxShadow: "0 0 0 1px rgba(0,0,0,0.85)" }}
      className={`inline-grid place-items-center shrink-0 overflow-hidden rounded-[5px] border bg-[#141922] ${RING_STYLES[ring]} ${className}`}
    >
      {src ? (
        <img
          src={src}
          alt=""
          loading="lazy"
          className="w-full h-full object-cover block scale-[1.06]"
          onError={() => setStage(prev => (prev < 2 ? ((prev + 1) as 1 | 2) : 2))}
        />
      ) : (
        fallback ?? <span className="text-[10px] text-[#c9a36b]">✦</span>
      )}
    </span>
  );
}
