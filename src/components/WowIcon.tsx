import { useEffect, useState, type ReactNode } from "react";
import type {
  CraftingCategory,
  CraftingProfession,
  CraftingSlot,
  HouseKey
} from "../domain/types.ts";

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
  crafting: "trade_blacksmithing",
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

export const CRAFTING_CATEGORY_ICONS: Record<CraftingCategory | "all", string> = {
  all: "inv_misc_bag_10_black",
  armor: "inv_chest_plate06",
  weapon: "inv_sword_04",
  bag: "inv_misc_bag_08",
  consumable: "inv_potion_54",
  "trade-goods": "inv_fabric_moonrag_01",
  enchant: "inv_enchant_formulagood_01",
  other: "inv_misc_gear_01"
};

export const CRAFTING_SLOT_ICONS: Record<CraftingSlot | "all", string> = {
  all: "inv_chest_plate06",
  head: "inv_helmet_06",
  shoulder: "inv_shoulder_09",
  chest: "inv_chest_cloth_17",
  wrist: "inv_bracer_07",
  hands: "inv_gauntlets_05",
  waist: "inv_belt_04",
  legs: "inv_pants_04",
  feet: "inv_boots_05",
  back: "inv_misc_cape_02",
  offhand: "inv_shield_06",
  "weapon-1h": "inv_sword_04",
  "weapon-2h": "inv_axe_09",
  ranged: "inv_weapon_bow_07",
  jewelry: "inv_jewelry_ring_03",
  bag: "inv_misc_bag_08",
  consumable: "inv_potion_54",
  "trade-goods": "inv_fabric_moonrag_01",
  enchant: "inv_enchant_formulagood_01",
  other: "inv_misc_gear_01"
};

export const SNIPER_FILTER_ICONS: Record<"all" | "epic" | "weapon" | "armor" | "rare", string> = {
  all: "ability_hunter_snipershot",
  epic: "inv_enchant_shardnexuslarge",
  weapon: "inv_sword_04",
  armor: "inv_chest_plate06",
  rare: "inv_enchant_shardbrilliantlarge"
};

interface WowIconProps {
  icon: string;
  size?: number;
  ring?: "bronze" | "gold" | "horde" | "alliance" | "neutral" | "teal" | "none";
  fallback?: ReactNode;
  className?: string;
}

const RING_STYLES: Record<NonNullable<WowIconProps["ring"]>, string> = {
  bronze: "border-[rgba(214,177,120,0.28)]",
  gold: "border-[rgba(243,201,95,0.62)] shadow-[0_0_10px_-3px_rgba(243,201,95,0.55)]",
  horde: "border-[rgba(224,80,63,0.65)]",
  alliance: "border-[rgba(79,147,234,0.65)]",
  neutral: "border-[rgba(224,173,74,0.65)]",
  teal: "border-[rgba(95,185,238,0.58)] shadow-[0_0_10px_-3px_rgba(95,185,238,0.5)]",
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

  useEffect(() => {
    setStage(0);
  }, [slug]);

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
      className={`inline-grid place-items-center shrink-0 overflow-hidden rounded-[5px] border bg-[#1b1612] ${RING_STYLES[ring]} ${className}`}
    >
      {src ? (
        <img
          src={src}
          alt=""
          className="w-full h-full object-cover block scale-[1.06]"
          onError={() => setStage(prev => (prev < 2 ? ((prev + 1) as 1 | 2) : 2))}
        />
      ) : (
        fallback ?? <span className="text-[10px] text-[#c9a36b]">✦</span>
      )}
    </span>
  );
}
