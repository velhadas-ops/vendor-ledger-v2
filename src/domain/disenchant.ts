import type { ItemHistorySummary } from "./history.ts";
import { effectiveVendorCost } from "./money.ts";
import { isLikelyAllianceOnlyVendor } from "./vendorWaypoints.ts";
import type { AuctionScan, CraftingRecipeFeed, HouseKey, ItemCatalog, VendorCatalog } from "./types.ts";

export interface DeMatInfo {
  id: number;
  name: string;
  shortName: string;
  kind: "dust" | "essence" | "shard" | "crystal";
  icon: string;
}

export const DE_MATS: Readonly<Record<number, DeMatInfo>> = Object.freeze({
  10940: { id: 10940, name: "Strange Dust", shortName: "Strange Dust", kind: "dust", icon: "inv_enchant_duststrange" },
  11083: { id: 11083, name: "Soul Dust", shortName: "Soul Dust", kind: "dust", icon: "inv_enchant_dustsoul" },
  11137: { id: 11137, name: "Vision Dust", shortName: "Vision Dust", kind: "dust", icon: "inv_enchant_dustvision" },
  11176: { id: 11176, name: "Dream Dust", shortName: "Dream Dust", kind: "dust", icon: "inv_enchant_dustdream" },
  16204: { id: 16204, name: "Illusion Dust", shortName: "Illusion Dust", kind: "dust", icon: "inv_enchant_dustillusion" },

  10938: { id: 10938, name: "Lesser Magic Essence", shortName: "L. Magic", kind: "essence", icon: "inv_enchant_essencemagicsmall" },
  10939: { id: 10939, name: "Greater Magic Essence", shortName: "G. Magic", kind: "essence", icon: "inv_enchant_essencemagiclarge" },
  10998: { id: 10998, name: "Lesser Astral Essence", shortName: "L. Astral", kind: "essence", icon: "inv_enchant_essenceastralsmall" },
  11082: { id: 11082, name: "Greater Astral Essence", shortName: "G. Astral", kind: "essence", icon: "inv_enchant_essenceastrallarge" },
  11134: { id: 11134, name: "Lesser Mystic Essence", shortName: "L. Mystic", kind: "essence", icon: "inv_enchant_essencemysticalsmall" },
  11135: { id: 11135, name: "Greater Mystic Essence", shortName: "G. Mystic", kind: "essence", icon: "inv_enchant_essencemysticallarge" },
  11174: { id: 11174, name: "Lesser Nether Essence", shortName: "L. Nether", kind: "essence", icon: "inv_enchant_essencenethersmall" },
  11175: { id: 11175, name: "Greater Nether Essence", shortName: "G. Nether", kind: "essence", icon: "inv_enchant_essencenetherlarge" },
  16202: { id: 16202, name: "Lesser Eternal Essence", shortName: "L. Eternal", kind: "essence", icon: "inv_enchant_essenceeternalsmall" },
  16203: { id: 16203, name: "Greater Eternal Essence", shortName: "G. Eternal", kind: "essence", icon: "inv_enchant_essenceeternallarge" },

  10978: { id: 10978, name: "Small Glimmering Shard", shortName: "Sm. Glimmer", kind: "shard", icon: "inv_enchant_shardglimmeringsmall" },
  11084: { id: 11084, name: "Large Glimmering Shard", shortName: "Lg. Glimmer", kind: "shard", icon: "inv_enchant_shardglimmeringlarge" },
  11138: { id: 11138, name: "Small Glowing Shard", shortName: "Sm. Glow", kind: "shard", icon: "inv_enchant_shardglowingsmall" },
  11139: { id: 11139, name: "Large Glowing Shard", shortName: "Lg. Glow", kind: "shard", icon: "inv_enchant_shardglowinglarge" },
  11177: { id: 11177, name: "Small Radiant Shard", shortName: "Sm. Radiant", kind: "shard", icon: "inv_enchant_shardradientsmall" },
  11178: { id: 11178, name: "Large Radiant Shard", shortName: "Lg. Radiant", kind: "shard", icon: "inv_enchant_shardradientlarge" },
  14343: { id: 14343, name: "Small Brilliant Shard", shortName: "Sm. Brilliant", kind: "shard", icon: "inv_enchant_shardbrilliantsmall" },
  14344: { id: 14344, name: "Large Brilliant Shard", shortName: "Lg. Brilliant", kind: "shard", icon: "inv_enchant_shardbrilliantlarge" },

  20725: { id: 20725, name: "Nexus Crystal", shortName: "Nexus Crystal", kind: "crystal", icon: "inv_enchant_shardnexuslarge" }
});

// Lesser -> Greater Essence 3:1 conversion pairs (selling value = max(lesser, greater / 3))
const LESSER_TO_GREATER: Readonly<Record<number, number>> = Object.freeze({
  10938: 10939,
  10998: 11082,
  11134: 11135,
  11174: 11175,
  16202: 16203
});

interface DeOutcomeEntry {
  matId: number;
  chancePct: number; // 0-100
  minQty: number;
  maxQty: number;
}

interface DeBracket {
  minIlvl: number;
  maxIlvl: number;
  outcomes: readonly DeOutcomeEntry[];
}

// Verified Classic Era / WoW Forever Disenchant probability brackets (sourced from Auctionator Classic)
const ARMOR_UNCOMMON: readonly DeBracket[] = [
  { minIlvl: 5,  maxIlvl: 15, outcomes: [{ matId: 10940, chancePct: 80, minQty: 1, maxQty: 2 }, { matId: 10938, chancePct: 20, minQty: 1, maxQty: 2 }] },
  { minIlvl: 16, maxIlvl: 20, outcomes: [{ matId: 10940, chancePct: 75, minQty: 2, maxQty: 3 }, { matId: 10939, chancePct: 20, minQty: 1, maxQty: 2 }, { matId: 10978, chancePct: 5, minQty: 1, maxQty: 1 }] },
  { minIlvl: 21, maxIlvl: 25, outcomes: [{ matId: 10940, chancePct: 75, minQty: 4, maxQty: 6 }, { matId: 10998, chancePct: 15, minQty: 1, maxQty: 2 }, { matId: 10978, chancePct: 10, minQty: 1, maxQty: 1 }] },
  { minIlvl: 26, maxIlvl: 30, outcomes: [{ matId: 11083, chancePct: 75, minQty: 1, maxQty: 2 }, { matId: 11082, chancePct: 20, minQty: 1, maxQty: 2 }, { matId: 11084, chancePct: 5, minQty: 1, maxQty: 1 }] },
  { minIlvl: 31, maxIlvl: 35, outcomes: [{ matId: 11083, chancePct: 75, minQty: 2, maxQty: 5 }, { matId: 11134, chancePct: 20, minQty: 1, maxQty: 2 }, { matId: 11138, chancePct: 5, minQty: 1, maxQty: 1 }] },
  { minIlvl: 36, maxIlvl: 40, outcomes: [{ matId: 11137, chancePct: 75, minQty: 1, maxQty: 2 }, { matId: 11135, chancePct: 20, minQty: 1, maxQty: 2 }, { matId: 11139, chancePct: 5, minQty: 1, maxQty: 1 }] },
  { minIlvl: 41, maxIlvl: 45, outcomes: [{ matId: 11137, chancePct: 75, minQty: 2, maxQty: 5 }, { matId: 11174, chancePct: 20, minQty: 1, maxQty: 2 }, { matId: 11177, chancePct: 5, minQty: 1, maxQty: 1 }] },
  { minIlvl: 46, maxIlvl: 50, outcomes: [{ matId: 11176, chancePct: 75, minQty: 1, maxQty: 2 }, { matId: 11175, chancePct: 20, minQty: 1, maxQty: 2 }, { matId: 11178, chancePct: 5, minQty: 1, maxQty: 1 }] },
  { minIlvl: 51, maxIlvl: 55, outcomes: [{ matId: 11176, chancePct: 75, minQty: 2, maxQty: 5 }, { matId: 16202, chancePct: 20, minQty: 1, maxQty: 2 }, { matId: 14343, chancePct: 5, minQty: 1, maxQty: 1 }] },
  { minIlvl: 56, maxIlvl: 60, outcomes: [{ matId: 16204, chancePct: 75, minQty: 1, maxQty: 2 }, { matId: 16203, chancePct: 20, minQty: 1, maxQty: 2 }, { matId: 14344, chancePct: 5, minQty: 1, maxQty: 1 }] },
  { minIlvl: 61, maxIlvl: 65, outcomes: [{ matId: 16204, chancePct: 75, minQty: 2, maxQty: 5 }, { matId: 16203, chancePct: 20, minQty: 2, maxQty: 3 }, { matId: 14344, chancePct: 5, minQty: 1, maxQty: 1 }] }
];

const WEAPON_UNCOMMON: readonly DeBracket[] = [
  { minIlvl: 6,  maxIlvl: 15, outcomes: [{ matId: 10940, chancePct: 20, minQty: 1, maxQty: 2 }, { matId: 10938, chancePct: 80, minQty: 1, maxQty: 2 }] },
  { minIlvl: 16, maxIlvl: 20, outcomes: [{ matId: 10940, chancePct: 20, minQty: 2, maxQty: 3 }, { matId: 10939, chancePct: 75, minQty: 1, maxQty: 2 }, { matId: 10978, chancePct: 5, minQty: 1, maxQty: 1 }] },
  { minIlvl: 21, maxIlvl: 25, outcomes: [{ matId: 10940, chancePct: 15, minQty: 4, maxQty: 6 }, { matId: 10998, chancePct: 75, minQty: 1, maxQty: 2 }, { matId: 10978, chancePct: 10, minQty: 1, maxQty: 1 }] },
  { minIlvl: 26, maxIlvl: 30, outcomes: [{ matId: 11083, chancePct: 20, minQty: 1, maxQty: 2 }, { matId: 11082, chancePct: 75, minQty: 1, maxQty: 2 }, { matId: 11084, chancePct: 5, minQty: 1, maxQty: 1 }] },
  { minIlvl: 31, maxIlvl: 35, outcomes: [{ matId: 11083, chancePct: 20, minQty: 2, maxQty: 5 }, { matId: 11134, chancePct: 75, minQty: 1, maxQty: 2 }, { matId: 11138, chancePct: 5, minQty: 1, maxQty: 1 }] },
  { minIlvl: 36, maxIlvl: 40, outcomes: [{ matId: 11137, chancePct: 20, minQty: 1, maxQty: 2 }, { matId: 11135, chancePct: 75, minQty: 1, maxQty: 2 }, { matId: 11139, chancePct: 5, minQty: 1, maxQty: 1 }] },
  { minIlvl: 41, maxIlvl: 45, outcomes: [{ matId: 11137, chancePct: 20, minQty: 2, maxQty: 5 }, { matId: 11174, chancePct: 75, minQty: 1, maxQty: 2 }, { matId: 11177, chancePct: 5, minQty: 1, maxQty: 1 }] },
  { minIlvl: 46, maxIlvl: 50, outcomes: [{ matId: 11176, chancePct: 20, minQty: 1, maxQty: 2 }, { matId: 11175, chancePct: 75, minQty: 1, maxQty: 2 }, { matId: 11178, chancePct: 5, minQty: 1, maxQty: 1 }] },
  { minIlvl: 51, maxIlvl: 55, outcomes: [{ matId: 11176, chancePct: 20, minQty: 2, maxQty: 5 }, { matId: 16202, chancePct: 75, minQty: 1, maxQty: 2 }, { matId: 14343, chancePct: 5, minQty: 1, maxQty: 1 }] },
  { minIlvl: 56, maxIlvl: 60, outcomes: [{ matId: 16204, chancePct: 20, minQty: 1, maxQty: 2 }, { matId: 16203, chancePct: 75, minQty: 1, maxQty: 2 }, { matId: 14344, chancePct: 5, minQty: 1, maxQty: 1 }] },
  { minIlvl: 61, maxIlvl: 65, outcomes: [{ matId: 16204, chancePct: 20, minQty: 2, maxQty: 5 }, { matId: 16203, chancePct: 75, minQty: 2, maxQty: 3 }, { matId: 14344, chancePct: 5, minQty: 1, maxQty: 1 }] }
];

const GEAR_RARE: readonly DeBracket[] = [
  { minIlvl: 11, maxIlvl: 25, outcomes: [{ matId: 10978, chancePct: 100, minQty: 1, maxQty: 1 }] },
  { minIlvl: 26, maxIlvl: 30, outcomes: [{ matId: 11084, chancePct: 100, minQty: 1, maxQty: 1 }] },
  { minIlvl: 31, maxIlvl: 35, outcomes: [{ matId: 11138, chancePct: 100, minQty: 1, maxQty: 1 }] },
  { minIlvl: 36, maxIlvl: 40, outcomes: [{ matId: 11139, chancePct: 100, minQty: 1, maxQty: 1 }] },
  { minIlvl: 41, maxIlvl: 45, outcomes: [{ matId: 11177, chancePct: 100, minQty: 1, maxQty: 1 }] },
  { minIlvl: 46, maxIlvl: 50, outcomes: [{ matId: 11178, chancePct: 100, minQty: 1, maxQty: 1 }] },
  { minIlvl: 51, maxIlvl: 55, outcomes: [{ matId: 14343, chancePct: 100, minQty: 1, maxQty: 1 }] },
  { minIlvl: 56, maxIlvl: 65, outcomes: [{ matId: 14344, chancePct: 99.5, minQty: 1, maxQty: 1 }, { matId: 20725, chancePct: 0.5, minQty: 1, maxQty: 1 }] }
];

const GEAR_EPIC: readonly DeBracket[] = [
  { minIlvl: 40, maxIlvl: 45, outcomes: [{ matId: 11177, chancePct: 100, minQty: 2, maxQty: 4 }] },
  { minIlvl: 46, maxIlvl: 50, outcomes: [{ matId: 11178, chancePct: 100, minQty: 2, maxQty: 4 }] },
  { minIlvl: 51, maxIlvl: 55, outcomes: [{ matId: 14343, chancePct: 100, minQty: 2, maxQty: 4 }] },
  // Classic Era / WoW Forever: level 56-60 epics (iLvl 56-80) yield 1x Nexus Crystal (not 1-2x)
  { minIlvl: 56, maxIlvl: 80, outcomes: [{ matId: 20725, chancePct: 100, minQty: 1, maxQty: 1 }] }
];

// Non-disenchantable inventory slots in Classic WoW:
// 0 = Non-equip (toys like Piccolo of the Flaming Fire), 4 = Shirt, 19 = Tabard, 24 = Ammo
const NON_DE_INV_SLOTS = new Set([0, 4, 19, 24]);

export function isDisenchantableGear(
  itemClass: number,
  itemSubClass?: number | null,
  invType?: number | null
): boolean {
  if (itemClass !== 2 && itemClass !== 4) return false;
  // Fishing poles (Weapon subclass 20) & Misc weapon (14) cannot be disenchanted
  if (itemClass === 2 && (itemSubClass === 20 || itemSubClass === 14)) return false;
  // Non-equip, Shirts, Tabards, Ammo cannot be disenchanted
  if (invType !== undefined && invType !== null && NON_DE_INV_SLOTS.has(invType)) return false;
  // Armor subclass 0 (Misc armor like rings/necks/trinkets/offhands) is only DE-able when equippable
  if (itemClass === 4 && itemSubClass === 0 && (invType === undefined || invType === null || invType === 0)) {
    return false;
  }
  return true;
}

// Curated fallback metadata for classic high-volume Craft -> DE shuffle staples
// so they stay visible even when 0 copies are currently listed on Horde AH.
const CLASSIC_CRAFT_DE_FALLBACK: Readonly<
  Record<number, { cls: number; quality: number; ilvl: number; name: string; icon: string }>
> = Object.freeze({
  15086: { cls: 4, quality: 2, ilvl: 57, name: "Wicked Leather Headband", icon: "inv_misc_bandage_13" },
  15084: { cls: 4, quality: 2, ilvl: 58, name: "Wicked Leather Bracers", icon: "inv_bracer_07" },
  15083: { cls: 4, quality: 2, ilvl: 56, name: "Wicked Leather Gauntlets", icon: "inv_gauntlets_31" },
  15088: { cls: 4, quality: 2, ilvl: 61, name: "Wicked Leather Belt", icon: "inv_belt_03" },
  13856: { cls: 4, quality: 2, ilvl: 56, name: "Runecloth Belt", icon: "inv_belt_15" },
  13857: { cls: 4, quality: 2, ilvl: 57, name: "Runecloth Tunic", icon: "inv_chest_cloth_04" },
  13860: { cls: 4, quality: 2, ilvl: 58, name: "Runecloth Cloak", icon: "inv_misc_cape_06" },
  13863: { cls: 4, quality: 2, ilvl: 59, name: "Runecloth Gloves", icon: "inv_gauntlets_19" },
  13864: { cls: 4, quality: 2, ilvl: 60, name: "Runecloth Boots", icon: "inv_boots_05" },
  13866: { cls: 4, quality: 2, ilvl: 61, name: "Runecloth Headband", icon: "inv_misc_bandana_03" },
  12408: { cls: 4, quality: 2, ilvl: 57, name: "Thorium Bracers", icon: "inv_bracer_13" },
  12406: { cls: 4, quality: 2, ilvl: 56, name: "Thorium Belt", icon: "inv_belt_30" },
  12409: { cls: 4, quality: 2, ilvl: 58, name: "Thorium Boots", icon: "inv_boots_plate_08" },
  12410: { cls: 4, quality: 2, ilvl: 59, name: "Thorium Helm", icon: "inv_helmet_23" },
  12425: { cls: 4, quality: 2, ilvl: 57, name: "Imperial Plate Bracers", icon: "inv_bracer_19" },
  12424: { cls: 4, quality: 2, ilvl: 56, name: "Imperial Plate Belt", icon: "inv_belt_34" },
  12427: { cls: 4, quality: 2, ilvl: 59, name: "Imperial Plate Helm", icon: "inv_helmet_22" },
  12416: { cls: 4, quality: 2, ilvl: 57, name: "Radiant Belt", icon: "inv_belt_33" },
  12418: { cls: 4, quality: 2, ilvl: 59, name: "Radiant Gloves", icon: "inv_gauntlets_29" },
  10003: { cls: 4, quality: 2, ilvl: 47, name: "Black Mageweave Gloves", icon: "inv_gauntlets_05" },
  9998:  { cls: 4, quality: 2, ilvl: 46, name: "Black Mageweave Vest", icon: "inv_chest_cloth_07" },
  10026: { cls: 4, quality: 2, ilvl: 46, name: "Black Mageweave Boots", icon: "inv_boots_05" },
  3835:  { cls: 4, quality: 2, ilvl: 34, name: "Green Iron Bracers", icon: "inv_bracer_06" },
  3836:  { cls: 4, quality: 2, ilvl: 34, name: "Green Iron Helm", icon: "inv_helmet_03" },
  3842:  { cls: 4, quality: 2, ilvl: 36, name: "Green Iron Leggings", icon: "inv_pants_05" },
  3844:  { cls: 4, quality: 2, ilvl: 37, name: "Green Iron Hauberk", icon: "inv_chest_chain_08" },
  8176:  { cls: 4, quality: 2, ilvl: 41, name: "Nightscape Headband", icon: "inv_belt_24" },
  8175:  { cls: 4, quality: 2, ilvl: 41, name: "Nightscape Tunic", icon: "inv_chest_leather_03" },
  11288: { cls: 2, quality: 2, ilvl: 23, name: "Greater Magic Wand", icon: "inv_staff_07" },
  11287: { cls: 2, quality: 2, ilvl: 13, name: "Lesser Magic Wand", icon: "inv_staff_02" }
});

export function requiredEnchantingSkill(itemLevel: number, quality: number): number {
  if (quality === 2) {
    if (itemLevel <= 20) return 1;
    if (itemLevel <= 25) return 25;
    if (itemLevel <= 30) return 50;
    if (itemLevel <= 35) return 75;
    if (itemLevel <= 40) return 100;
    if (itemLevel <= 45) return 125;
    if (itemLevel <= 50) return 150;
    if (itemLevel <= 55) return 175;
    if (itemLevel <= 60) return 200;
    return 225;
  }
  if (quality === 3) {
    if (itemLevel <= 25) return 25;
    if (itemLevel <= 30) return 50;
    if (itemLevel <= 35) return 75;
    if (itemLevel <= 40) return 100;
    if (itemLevel <= 45) return 125;
    if (itemLevel <= 50) return 150;
    if (itemLevel <= 55) return 175;
    return 200;
  }
  return 225;
}

export function findDeBracket(
  itemClass: number,
  quality: number,
  itemLevel: number
): readonly DeOutcomeEntry[] | null {
  if ((itemClass !== 2 && itemClass !== 4) || itemLevel < 5 || itemLevel > 80) return null;
  let table: readonly DeBracket[] | null = null;
  if (quality === 2) {
    table = itemClass === 2 ? WEAPON_UNCOMMON : ARMOR_UNCOMMON;
  } else if (quality === 3) {
    table = GEAR_RARE;
  } else if (quality === 4) {
    table = GEAR_EPIC;
  }
  if (!table) return null;
  for (const bracket of table) {
    if (itemLevel >= bracket.minIlvl && itemLevel <= bracket.maxIlvl) {
      return bracket.outcomes;
    }
  }
  return null;
}

export interface DeYieldLine {
  matId: number;
  name: string;
  shortName: string;
  icon: string;
  kind: DeMatInfo["kind"];
  chancePct: number;
  minQty: number;
  maxQty: number;
  avgQty: number;
  unitPrice: number;
  expectedValue: number; // copper (gross)
}

export interface DeMatPriceSummary {
  matId: number;
  name: string;
  shortName: string;
  icon: string;
  kind: DeMatInfo["kind"];
  price: number;
}

export interface DisenchantDeal {
  id: number;
  name: string;
  icon: string;
  quality: number;
  itemLevel: number;
  category: "weapon" | "armor";
  reqEnchanting: number;
  source: "ah" | "craft";
  buyHouse?: "horde" | "neutral";
  profession?: string;
  recipeSkill?: number;
  reagentsSummary?: string;
  cost: number; // AH buyout OR Craft mat cost (copper)
  expectedDeGross: number; // Gross expected DE value (copper)
  expectedDeNet: number; // After 5% AH cut on mats (copper)
  profit: number; // expectedDeNet - cost (copper)
  roi: number;
  qty: number; // AH listed qty (or 1 for craft)
  totalProfit: number; // upper bound profit * qty
  yields: DeYieldLine[];
  primaryMatId: number;
  primaryMatName: string;
  hordeFloor: number | null;
  hordeQty: number;
  bhFloor: number | null; // Blackwater (Neutral) AH floor if listed
  bhQty: number;
  allianceFloor: number | null;
}

export interface DisenchantFilterState {
  source?: "ah" | "craft";
  category?: "all" | "weapon" | "armor";
  quality?: "all" | "2" | "3" | "4";
  targetMatId?: number | "all";
  maxEnchantingSkill?: number | string;
  minProfitSilver?: number | string;
  minRoiPct?: number | string;
  maxCostGold?: number | string;
  query?: string;
  sort?: "profit" | "roi" | "cost" | "expectedDeNet" | "itemLevel" | "name";
  direction?: "asc" | "desc";
  ignoredIds?: ReadonlySet<number>;
}

/**
 * Extracts live Horde AH floor prices for all 24 Classic enchanting materials,
 * capping temporary buyout resets against each mat's 14d Horde median (+15% max) when history is loaded,
 * and applying 3x Lesser -> 1x Greater Essence conversion when Greater pays more.
 */
export function extractDeMatPrices(
  hordeScan: AuctionScan | null | undefined,
  historyMap?: Map<number, ItemHistorySummary> | null
): Map<number, number> {
  const raw = new Map<number, number>();
  if (!Array.isArray(hordeScan?.fields) || !Array.isArray(hordeScan?.rows)) return raw;
  const idx = Object.fromEntries(hordeScan.fields.map((f, i) => [f, i]));
  if (idx.id === undefined || idx.minp === undefined) return raw;

  for (const row of hordeScan.rows) {
    if ((idx.bkey !== undefined && row[idx.bkey]) || (idx.sfx !== undefined && row[idx.sfx])) {
      continue;
    }
    const id = Number(row[idx.id]);
    if (!(id in DE_MATS)) continue;
    const price = Number(row[idx.minp]);
    if (!Number.isSafeInteger(price) || price <= 0) continue;
    const prev = raw.get(id);
    if (!prev || price < prev) raw.set(id, price);
  }

  // Cap spiked enchanting mats (e.g. Nexus Crystal +15% or Lesser Mystic Essence reset) against 14d Horde median (+5%)
  // so thin Craft->DE shuffles don't show fake +3% profit that loses gold once mat prices normalize.
  if (historyMap && historyMap.size > 0) {
    for (const [matId, livePrice] of raw.entries()) {
      const hist = historyMap.get(matId);
      if (hist && hist.daysCovered >= 4 && hist.med14d && hist.med14d > 0) {
        const safeCap = Math.round(hist.med14d * 1.05);
        if (livePrice > safeCap) {
          raw.set(matId, safeCap);
        }
      }
    }
  }

  // Apply 3:1 Lesser <-> Greater Essence value check (when selling, 3 Lesser can become 1 Greater)
  const effective = new Map<number, number>(raw);
  for (const [lesserStr, greaterId] of Object.entries(LESSER_TO_GREATER)) {
    const lesserId = Number(lesserStr);
    const lPrice = raw.get(lesserId) ?? 0;
    const gPrice = raw.get(greaterId) ?? 0;
    if (gPrice > 0) {
      const converted = Math.floor(gPrice / 3);
      if (converted > lPrice) {
        effective.set(lesserId, converted);
      }
    }
  }
  return effective;
}

export function listKeyDeMatPrices(matPrices: Map<number, number>): DeMatPriceSummary[] {
  const featuredIds = [
    16204, 16203, 14344, 20725, // Illusion Dust, G. Eternal, Lg. Brilliant, Nexus
    11176, 11175, 14343,        // Dream Dust, G. Nether, Sm. Brilliant
    11137, 11135, 11178,        // Vision Dust, G. Mystic, Lg. Radiant
    11083, 11082, 10940         // Soul Dust, G. Astral, Strange Dust
  ];
  const out: DeMatPriceSummary[] = [];
  for (const id of featuredIds) {
    const info = DE_MATS[id];
    const price = matPrices.get(id);
    if (info && price && price > 0) {
      out.push({
        matId: id,
        name: info.name,
        shortName: info.shortName,
        icon: info.icon,
        kind: info.kind,
        price
      });
    }
  }
  return out;
}

export function evaluateDisenchantValue(
  itemClass: number,
  quality: number,
  itemLevel: number,
  matPrices: Map<number, number>
): { gross: number; net: number; yields: DeYieldLine[] } | null {
  const outcomes = findDeBracket(itemClass, quality, itemLevel);
  if (!outcomes) return null;

  let grossFloat = 0;
  let pricedChance = 0;
  const yields: DeYieldLine[] = [];

  for (const o of outcomes) {
    const info = DE_MATS[o.matId];
    if (!info) continue;
    const avgQty = (o.minQty + o.maxQty) / 2;
    const unitPrice = matPrices.get(o.matId) ?? 0;
    const expectedValue = Math.round((o.chancePct / 100) * avgQty * unitPrice);
    if (unitPrice > 0) {
      grossFloat += (o.chancePct / 100) * avgQty * unitPrice;
      pricedChance += o.chancePct;
    }
    yields.push({
      matId: o.matId,
      name: info.name,
      shortName: info.shortName,
      icon: info.icon,
      kind: info.kind,
      chancePct: o.chancePct,
      minQty: o.minQty,
      maxQty: o.maxQty,
      avgQty,
      unitPrice,
      expectedValue
    });
  }

  // Require at least 75% of the probability mass to have live AH prices
  if (pricedChance < 75 || grossFloat <= 0) return null;

  const gross = Math.floor(grossFloat);
  const net = Math.floor(gross * 0.95); // 5% AH cut when selling enchanting mats
  yields.sort((a, b) => b.expectedValue - a.expectedValue);
  return { gross, net, yields };
}

interface ScanFloorEntry {
  floor: number;
  qty: number;
}

function indexScanFloorsById(scan: AuctionScan | null | undefined): Map<number, ScanFloorEntry> {
  const map = new Map<number, ScanFloorEntry>();
  if (!Array.isArray(scan?.fields) || !Array.isArray(scan?.rows)) return map;
  const idx = Object.fromEntries(scan.fields.map((f, i) => [f, i]));
  if (idx.id === undefined || idx.minp === undefined) return map;

  for (const row of scan.rows) {
    const id = Number(row[idx.id]);
    const floor = Number(row[idx.minp]);
    if (!Number.isSafeInteger(id) || id <= 0 || !Number.isSafeInteger(floor) || floor <= 0) continue;
    const qty = Math.max(1, idx.qty === undefined ? 1 : Number(row[idx.qty]) || 1);
    const prev = map.get(id);
    if (!prev) {
      map.set(id, { floor, qty });
    } else {
      map.set(id, { floor: Math.min(prev.floor, floor), qty: prev.qty + qty });
    }
  }
  return map;
}

/**
 * Mode A: Scans live AH gear listings (Horde or Blackwater) for items whose Net Expected DE Value
 * (selling mats on Horde AH, -5% cut) exceeds their current AH buyout floor.
 */
export function buildDisenchantSnipes(
  sourceScan: AuctionScan | null | undefined,
  matPrices?: Map<number, number>,
  houseScans?: Partial<Record<HouseKey, AuctionScan>> | null,
  buyHouse: "horde" | "neutral" = "horde"
): DisenchantDeal[] {
  if (!Array.isArray(sourceScan?.fields) || !Array.isArray(sourceScan?.rows)) return [];
  const idx = Object.fromEntries(sourceScan.fields.map((f, i) => [f, i]));
  for (const req of ["id", "name", "cls", "minp"]) {
    if (!(req in idx)) return [];
  }

  const prices = matPrices ?? extractDeMatPrices(houseScans?.horde ?? sourceScan);
  if (prices.size === 0) return [];

  const hordeFloors = indexScanFloorsById(houseScans?.horde ?? (buyHouse === "horde" ? sourceScan : null));
  const bhFloors = indexScanFloorsById(houseScans?.neutral ?? (buyHouse === "neutral" ? sourceScan : null));
  const allianceFloors = indexScanFloorsById(houseScans?.alliance);

  const bestById = new Map<number, DisenchantDeal>();

  for (const row of sourceScan.rows) {
    // Allow random-enchant green gear too (bkey/sfx!) since "... of the Monkey" greens DE identically!
    const cls = Number(row[idx.cls]);
    const sub = idx.sub === undefined ? null : Number(row[idx.sub]);
    const inv = idx.inv === undefined ? null : Number(row[idx.inv]);
    if (!isDisenchantableGear(cls, sub, inv)) continue;
    const quality = idx.q === undefined ? 0 : Number(row[idx.q]);
    if (quality < 2 || quality > 4) continue;
    const itemLevel = idx.ilvl === undefined ? 0 : Number(row[idx.ilvl]) || 0;
    if (itemLevel < 5 || itemLevel > 80) continue;

    const id = Number(row[idx.id]);
    const floor = Number(row[idx.minp]);
    if (!Number.isSafeInteger(id) || id <= 0 || !Number.isSafeInteger(floor) || floor <= 0) continue;

    const evalDe = evaluateDisenchantValue(cls, quality, itemLevel, prices);
    if (!evalDe) continue;

    const profit = evalDe.net - floor;
    if (profit < 100) continue; // at least 1s net expected profit

    const qty = Math.max(1, idx.qty === undefined ? 1 : Number(row[idx.qty]) || 1);
    const prev = bestById.get(id);
    if (prev && prev.cost <= floor) continue;

    const primary = evalDe.yields[0];
    const hInfo = hordeFloors.get(id);
    const bhInfo = bhFloors.get(id);
    const aInfo = allianceFloors.get(id);
    bestById.set(id, {
      id,
      name: String(row[idx.name] || `Item #${id}`),
      icon: idx.icon === undefined ? "" : String(row[idx.icon] || ""),
      quality,
      itemLevel,
      category: cls === 2 ? "weapon" : "armor",
      reqEnchanting: requiredEnchantingSkill(itemLevel, quality),
      source: "ah",
      buyHouse,
      cost: floor,
      expectedDeGross: evalDe.gross,
      expectedDeNet: evalDe.net,
      profit,
      roi: profit / floor,
      qty,
      totalProfit: profit * qty,
      yields: evalDe.yields,
      primaryMatId: primary?.matId ?? 0,
      primaryMatName: primary?.shortName ?? "",
      hordeFloor: hInfo?.floor ?? (buyHouse === "horde" ? floor : null),
      hordeQty: hInfo?.qty ?? (buyHouse === "horde" ? qty : 0),
      bhFloor: bhInfo?.floor ?? (buyHouse === "neutral" ? floor : null),
      bhQty: bhInfo?.qty ?? (buyHouse === "neutral" ? qty : 0),
      allianceFloor: aInfo?.floor ?? null
    });
  }

  return [...bestById.values()].sort((a, b) => b.profit - a.profit || b.roi - a.roi);
}

/**
 * Mode B: Craft -> Disenchant Shuffle (Tailoring, Leatherworking, Blacksmithing, Engineering).
 * Finds craftable green/blue gear whose Net Expected DE Value beats total reagent crafting cost.
 */
export function buildCraftDisenchantShuffles(
  recipeFeed: CraftingRecipeFeed | null | undefined,
  hordeScan: AuctionScan | null | undefined,
  options: {
    itemCatalog?: ItemCatalog | null;
    vendors?: VendorCatalog | null;
    honoredDiscount?: boolean;
    useVendorReagents?: boolean;
    matPrices?: Map<number, number>;
    houseScans?: Partial<Record<HouseKey, AuctionScan>> | null;
  } = {}
): DisenchantDeal[] {
  if (!Array.isArray(recipeFeed?.recipes) || !Array.isArray(hordeScan?.fields) || !Array.isArray(hordeScan?.rows)) {
    return [];
  }

  const matPrices = options.matPrices ?? extractDeMatPrices(hordeScan);
  if (matPrices.size === 0) return [];

  const hordeFloors = indexScanFloorsById(hordeScan);
  const bhFloors = indexScanFloorsById(options.houseScans?.neutral);
  const allianceFloors = indexScanFloorsById(options.houseScans?.alliance);

  // Index live Horde AH reagent prices + gear metadata across all 3 houses (+ classic DE shuffle fallbacks)
  const idx = Object.fromEntries(hordeScan.fields.map((f, i) => [f, i]));
  const ahFloorById = new Map<number, number>();
  const gearMetaById = new Map<number, { cls: number; quality: number; ilvl: number; icon: string; name: string }>();

  for (const [idStr, fb] of Object.entries(CLASSIC_CRAFT_DE_FALLBACK)) {
    gearMetaById.set(Number(idStr), fb);
  }

  const scanGearMeta = (scan: AuctionScan | null | undefined, recordReagents: boolean) => {
    if (!Array.isArray(scan?.fields) || !Array.isArray(scan?.rows)) return;
    const sIdx = Object.fromEntries(scan.fields.map((f, i) => [f, i]));
    for (const row of scan.rows) {
      if ((sIdx.bkey !== undefined && row[sIdx.bkey]) || (sIdx.sfx !== undefined && row[sIdx.sfx])) continue;
      const id = Number(row[sIdx.id]);
      if (!Number.isSafeInteger(id) || id <= 0) continue;
      if (recordReagents) {
        const floor = Number(row[sIdx.minp]);
        if (Number.isSafeInteger(floor) && floor > 0) {
          const prev = ahFloorById.get(id);
          if (!prev || floor < prev) ahFloorById.set(id, floor);
        }
      }
      const cls = sIdx.cls === undefined ? 0 : Number(row[sIdx.cls]);
      const sub = sIdx.sub === undefined ? null : Number(row[sIdx.sub]);
      const inv = sIdx.inv === undefined ? null : Number(row[sIdx.inv]);
      const quality = sIdx.q === undefined ? 0 : Number(row[sIdx.q]);
      const ilvl = sIdx.ilvl === undefined ? 0 : Number(row[sIdx.ilvl]) || 0;
      if (isDisenchantableGear(cls, sub, inv) && quality >= 2 && ilvl >= 5) {
        gearMetaById.set(id, {
          cls,
          quality,
          ilvl,
          icon: sIdx.icon === undefined ? "" : String(row[sIdx.icon] || ""),
          name: String(row[sIdx.name] || `Item #${id}`)
        });
      }
    }
  };

  scanGearMeta(options.houseScans?.alliance, false);
  scanGearMeta(options.houseScans?.neutral, false);
  scanGearMeta(hordeScan, true);
  void idx;

  // Index Horde vendor prices for reagents (thread, dye, flux, etc.)
  const vendorCostById = new Map<number, number>();
  if (options.useVendorReagents !== false && options.vendors) {
    for (const [idStr, v] of Object.entries(options.vendors)) {
      const id = Number(idStr);
      if (!Number.isSafeInteger(id) || id <= 0 || !v || v.price <= 0) continue;
      if (isLikelyAllianceOnlyVendor(v.npc ?? null, v.npccount ?? null)) continue;
      vendorCostById.set(id, effectiveVendorCost(v.price, Boolean(options.honoredDiscount)));
    }
  }

  const catalogById = new Map<number, { name: string; icon: string }>();
  if (Array.isArray(options.itemCatalog?.items)) {
    for (const [id, name, icon] of options.itemCatalog.items) {
      catalogById.set(id, { name, icon: icon || "" });
    }
  }
  const deals: DisenchantDeal[] = [];
  const seenProduct = new Set<number>();

  for (const recipe of recipeFeed.recipes) {
    const productId = recipe.product;
    if (recipe.qty !== 1 || !productId || seenProduct.has(productId) || !Array.isArray(recipe.reagents)) continue;
    const meta = gearMetaById.get(productId);
    if (!meta) continue;

    const evalDe = evaluateDisenchantValue(meta.cls, meta.quality, meta.ilvl, matPrices);
    if (!evalDe) continue;

    let craftCost = 0;
    let missingReagent = false;
    const reagentParts: string[] = [];

    for (const [reagentId, qty] of recipe.reagents) {
      const vCost = vendorCostById.get(reagentId);
      const aCost = ahFloorById.get(reagentId);
      const unitCost =
        vCost !== undefined && (aCost === undefined || vCost <= aCost) ? vCost : aCost;
      if (!unitCost || unitCost <= 0) {
        missingReagent = true;
        break;
      }
      craftCost += unitCost * qty;
      const rName = catalogById.get(reagentId)?.name || `#${reagentId}`;
      reagentParts.push(`${qty}× ${rName}`);
    }

    if (missingReagent || craftCost <= 0) continue;
    const profit = evalDe.net - craftCost;
    if (profit < 100) continue;

    seenProduct.add(productId);
    const primary = evalDe.yields[0];
    const hInfo = hordeFloors.get(productId);
    const bhInfo = bhFloors.get(productId);
    const aInfo = allianceFloors.get(productId);
    deals.push({
      id: productId,
      name: recipe.name || meta.name,
      icon: meta.icon || catalogById.get(productId)?.icon || "",
      quality: meta.quality,
      itemLevel: meta.ilvl,
      category: meta.cls === 2 ? "weapon" : "armor",
      reqEnchanting: requiredEnchantingSkill(meta.ilvl, meta.quality),
      source: "craft",
      profession: recipe.profession,
      recipeSkill: recipe.skill ?? undefined,
      reagentsSummary: reagentParts.join(" + "),
      cost: craftCost,
      expectedDeGross: evalDe.gross,
      expectedDeNet: evalDe.net,
      profit,
      roi: profit / craftCost,
      qty: 1,
      totalProfit: profit,
      yields: evalDe.yields,
      primaryMatId: primary?.matId ?? 0,
      primaryMatName: primary?.shortName ?? "",
      hordeFloor: hInfo?.floor ?? null,
      hordeQty: hInfo?.qty ?? 0,
      bhFloor: bhInfo?.floor ?? null,
      bhQty: bhInfo?.qty ?? 0,
      allianceFloor: aInfo?.floor ?? null
    });
  }

  return deals.sort((a, b) => b.profit - a.profit || b.roi - a.roi);
}

export function filterDisenchantDeals(
  deals: DisenchantDeal[],
  filters: DisenchantFilterState = {}
): DisenchantDeal[] {
  const query = String(filters.query || "").trim().toLowerCase();
  const category = filters.category || "all";
  const quality = filters.quality || "all";
  const targetMatId = filters.targetMatId ?? "all";
  const maxSkill =
    filters.maxEnchantingSkill !== undefined && String(filters.maxEnchantingSkill).trim() !== ""
      ? Math.max(1, Number(filters.maxEnchantingSkill) || 300)
      : Infinity;
  const minProfit = Math.max(0, Number(filters.minProfitSilver) || 0) * 100;
  const minRoi = Math.max(0, Number(filters.minRoiPct) || 0) / 100;
  const maxCost =
    filters.maxCostGold !== undefined && String(filters.maxCostGold).trim() !== ""
      ? Math.max(0, Number(filters.maxCostGold) || 0) * 10000
      : Infinity;
  const ignored = filters.ignoredIds;

  const out = deals.filter(d => {
    if (ignored?.has(d.id)) return false;
    if (category !== "all" && d.category !== category) return false;
    if (quality !== "all" && String(d.quality) !== quality) return false;
    if (targetMatId !== "all" && !d.yields.some(y => y.matId === targetMatId)) return false;
    if (d.reqEnchanting > maxSkill) return false;
    if (d.profit < minProfit) return false;
    if (d.roi < minRoi) return false;
    if (d.cost > maxCost) return false;
    if (query) {
      const hay = `${d.name} ${d.id} ${d.primaryMatName} ${d.profession || ""} ${d.reagentsSummary || ""}`.toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  });

  const sort = filters.sort || "profit";
  const dir = filters.direction === "asc" ? 1 : -1;
  out.sort((a, b) => {
    if (sort === "name") return dir * a.name.localeCompare(b.name);
    const av = Number(a[sort]) || 0;
    const bv = Number(b[sort]) || 0;
    return dir * (av - bv) || b.profit - a.profit;
  });
  return out;
}
