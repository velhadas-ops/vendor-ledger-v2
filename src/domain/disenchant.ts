import {
  CRAFTING_SLOT_LABELS,
  CRAFT_GEAR_META,
  buildReagentPricingContext,
  classifyCraftItem,
  deriveRecipeSkill,
  priceRecipeMaterials
} from "./crafting.ts";
import type { ItemHistorySummary } from "./history.ts";
import type {
  AuctionScan,
  CraftingMaterial,
  CraftingRecipeFeed,
  CraftingSlot,
  HouseKey,
  ItemCatalog,
  VendorCatalog
} from "./types.ts";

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

// Bidirectional 3:1 Lesser <-> Greater Essence conversion pairs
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
  slot?: CraftingSlot;
  slotLabel?: string;
  reqEnchanting: number;
  source: "ah" | "craft";
  buyHouse?: "horde" | "neutral";
  arcaneSalvager?: boolean;
  profession?: string;
  recipeSkill?: number;
  recipeSkillEstimated?: boolean;
  isBop?: boolean;
  recipeId?: number | null;
  spell?: number | null;
  taughtBy?: number[];
  taughtByNames?: string[];
  reagentsSummary?: string;
  materials?: CraftingMaterial[];
  usesVendorReagent?: boolean;
  usesCraftedSubMat?: boolean;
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
  slot?: "all" | CraftingSlot;
  quality?: "all" | "2" | "3" | "4";
  profession?: string;
  targetMatId?: number | "all";
  maxEnchantingSkill?: number | string;
  minProfitSilver?: number | string;
  minRoiPct?: number | string;
  maxCostGold?: number | string;
  includeBop?: boolean;
  query?: string;
  sort?: "profit" | "roi" | "cost" | "expectedDeNet" | "itemLevel" | "name";
  direction?: "asc" | "desc";
  ignoredIds?: ReadonlySet<number>;
}

/**
 * Extracts live Horde AH floor prices for all 24 Classic enchanting materials,
 * capping temporary 1-day spikes against max(med14d, avg7d) * 1.15 when history is loaded,
 * and applying bidirectional 3:1 Lesser <-> Greater Essence conversion.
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

  // Cap 1-day spikes against max(med14d, avg7d) * 1.15 so real multi-day weekly demand (e.g. Dream/Illusion Dust) isn't crushed
  if (historyMap && historyMap.size > 0) {
    for (const [matId, livePrice] of raw.entries()) {
      const hist = historyMap.get(matId);
      if (hist && hist.daysCovered >= 4 && hist.med14d && hist.med14d > 0) {
        const baseline = Math.max(hist.med14d, hist.avg7d ?? hist.med14d);
        const safeCap = Math.round(baseline * 1.15);
        if (livePrice > safeCap) {
          raw.set(matId, safeCap);
        }
      }
    }
  }

  // Bidirectional 3:1 Lesser <-> Greater Essence conversion:
  // - 3 Lesser -> 1 Greater (lesser value >= floor(greater / 3))
  // - 1 Greater -> 3 Lesser (greater value >= 3 * lesser)
  const effective = new Map<number, number>(raw);
  for (const [lesserStr, greaterId] of Object.entries(LESSER_TO_GREATER)) {
    const lesserId = Number(lesserStr);
    const lPrice = raw.get(lesserId) ?? 0;
    const gPrice = raw.get(greaterId) ?? 0;
    if (gPrice > 0) {
      const lFromGreater = Math.floor(gPrice / 3);
      if (lFromGreater > lPrice) {
        effective.set(lesserId, lFromGreater);
      }
    }
    if (lPrice > 0) {
      const gFromLesser = lPrice * 3;
      if (gFromLesser > gPrice) {
        effective.set(greaterId, gFromLesser);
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
  matPrices: Map<number, number>,
  arcaneSalvager = false
): { gross: number; net: number; yields: DeYieldLine[] } | null {
  const outcomes = findDeBracket(itemClass, quality, itemLevel);
  if (!outcomes) return null;

  let grossFloat = 0;
  let pricedChance = 0;
  const yields: DeYieldLine[] = [];

  for (const o of outcomes) {
    const info = DE_MATS[o.matId];
    if (!info) continue;
    // WoW Forever Arcane Salvager: 50% chance for +1 extra Dust or Essence on Dust/Essence rolls (+0 on Shards/Crystals).
    const salvagerBonus =
      arcaneSalvager && (info.kind === "dust" || info.kind === "essence") ? 0.5 : 0;
    const avgQty = (o.minQty + o.maxQty) / 2 + salvagerBonus;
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

export const computeExpectedDeValue = evaluateDisenchantValue;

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
  buyHouse: "horde" | "neutral" = "horde",
  optionsOrSalvager: boolean | { arcaneSalvager?: boolean } = false
): DisenchantDeal[] {
  if (!Array.isArray(sourceScan?.fields) || !Array.isArray(sourceScan?.rows)) return [];
  const idx = Object.fromEntries(sourceScan.fields.map((f, i) => [f, i]));
  for (const req of ["id", "name", "cls", "minp"]) {
    if (!(req in idx)) return [];
  }

  const arcaneSalvager =
    typeof optionsOrSalvager === "boolean"
      ? optionsOrSalvager
      : Boolean(optionsOrSalvager?.arcaneSalvager);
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

    const evalDe = evaluateDisenchantValue(cls, quality, itemLevel, prices, arcaneSalvager);
    if (!evalDe) continue;

    const profit = evalDe.net - floor;
    if (profit < 100) continue; // at least 1s net expected profit

    const qty = Math.max(1, idx.qty === undefined ? 1 : Number(row[idx.qty]) || 1);
    const prev = bestById.get(id);
    if (prev && prev.cost <= floor) continue;

    const primary = evalDe.yields[0];
    const itemName = String(row[idx.name] || `Item #${id}`);
    const classified = classifyCraftItem(
      id,
      itemName,
      null,
      cls,
      inv !== null && Number.isFinite(inv) ? inv : null
    );
    const hInfo = hordeFloors.get(id);
    const bhInfo = bhFloors.get(id);
    const aInfo = allianceFloors.get(id);
    bestById.set(id, {
      id,
      name: itemName,
      icon: idx.icon === undefined ? "" : String(row[idx.icon] || ""),
      quality,
      itemLevel,
      category: cls === 2 ? "weapon" : "armor",
      slot: classified.slot,
      slotLabel: CRAFTING_SLOT_LABELS[classified.slot],
      reqEnchanting: requiredEnchantingSkill(itemLevel, quality),
      source: "ah",
      buyHouse,
      arcaneSalvager,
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
 * Mode B: Craft -> Disenchant Shuffle (Tailoring, Leatherworking, Blacksmithing, Engineering, Enchanting).
 * Uses DB2 craft-gear-meta + live AH metadata so unlisted craftables are never skipped,
 * enforces vendor safety filters + AH qty checks, and optionally self-crafts intermediate sub-mats.
 */
export function buildCraftDisenchantShuffles(
  recipeFeed: CraftingRecipeFeed | null | undefined,
  hordeScan: AuctionScan | null | undefined,
  options: {
    itemCatalog?: ItemCatalog | null;
    vendors?: VendorCatalog | null;
    honoredDiscount?: boolean;
    useVendorReagents?: boolean;
    craftSubMats?: boolean;
    includeBop?: boolean;
    arcaneSalvager?: boolean;
    matPrices?: Map<number, number>;
    houseScans?: Partial<Record<HouseKey, AuctionScan>> | null;
  } = {}
): DisenchantDeal[] {
  if (!Array.isArray(recipeFeed?.recipes) || !Array.isArray(hordeScan?.fields) || !Array.isArray(hordeScan?.rows)) {
    return [];
  }

  const arcaneSalvager = Boolean(options.arcaneSalvager);
  const matPrices = options.matPrices ?? extractDeMatPrices(hordeScan);
  if (matPrices.size === 0) return [];

  const hordeFloors = indexScanFloorsById(hordeScan);
  const bhFloors = indexScanFloorsById(options.houseScans?.neutral);
  const allianceFloors = indexScanFloorsById(options.houseScans?.alliance);

  // Seed gear metadata directly from DB2 + Forever KB/tooltip craft-gear-meta.json (1,521+ items)
  const gearMetaById = new Map<
    number,
    { cls: number; inv: number | null; quality: number; ilvl: number; icon: string; name: string; isBop: boolean }
  >();
  for (const [idStr, tuple] of Object.entries(CRAFT_GEAR_META)) {
    const id = Number(idStr);
    const [cls, sub, inv, quality, ilvl, bonding] = tuple;
    if (!isDisenchantableGear(cls, sub, inv) || quality < 2 || ilvl < 5) continue;
    gearMetaById.set(id, {
      cls,
      inv: Number.isFinite(inv) ? inv : null,
      quality,
      ilvl,
      icon: "",
      name: `Item #${id}`,
      isBop: bonding === 1
    });
  }

  // Enrich icons/names and pick up any additional AH-listed gear (including random-suffix bkey/sfx items)
  const scanGearMeta = (scan: AuctionScan | null | undefined) => {
    if (!Array.isArray(scan?.fields) || !Array.isArray(scan?.rows)) return;
    const sIdx = Object.fromEntries(scan.fields.map((f, i) => [f, i]));
    for (const row of scan.rows) {
      const id = Number(row[sIdx.id]);
      if (!Number.isSafeInteger(id) || id <= 0) continue;
      const icon = sIdx.icon === undefined ? "" : String(row[sIdx.icon] || "");
      const name = String(row[sIdx.name] || `Item #${id}`);
      const invRaw = sIdx.inv === undefined || row[sIdx.inv] == null ? null : Number(row[sIdx.inv]);
      const inv = invRaw !== null && Number.isFinite(invRaw) ? invRaw : null;
      const existing = gearMetaById.get(id);
      if (existing) {
        if (!existing.icon && icon) existing.icon = icon;
        if (existing.name.startsWith("Item #") && name) existing.name = name;
        if (existing.inv == null && inv != null) existing.inv = inv;
        continue;
      }
      const cls = sIdx.cls === undefined ? 0 : Number(row[sIdx.cls]);
      const sub = sIdx.sub === undefined ? null : Number(row[sIdx.sub]);
      const quality = sIdx.q === undefined ? 0 : Number(row[sIdx.q]);
      const ilvl = sIdx.ilvl === undefined ? 0 : Number(row[sIdx.ilvl]) || 0;
      if (isDisenchantableGear(cls, sub, inv) && quality >= 2 && ilvl >= 5) {
        gearMetaById.set(id, {
          cls,
          inv,
          quality,
          ilvl,
          icon,
          name,
          isBop: false
        });
      }
    }
  };

  scanGearMeta(options.houseScans?.alliance);
  scanGearMeta(options.houseScans?.neutral);
  scanGearMeta(hordeScan);

  const pricingCtx = buildReagentPricingContext(recipeFeed, hordeScan, {
    itemCatalog: options.itemCatalog,
    vendors: options.vendors,
    useVendorReagents: options.useVendorReagents !== false,
    honoredDiscount: Boolean(options.honoredDiscount),
    craftSubMats: options.craftSubMats !== false
  });

  // item-catalog.json stores [id, name, itemClass] (NOT icon!)
  const catalogNames = new Map<number, string>();
  if (Array.isArray(options.itemCatalog?.items)) {
    for (const [id, name] of options.itemCatalog.items) {
      if (Number.isSafeInteger(id) && name) catalogNames.set(id, String(name));
    }
  }

  const bestByProduct = new Map<number, DisenchantDeal>();

  for (const recipe of recipeFeed.recipes) {
    const productId = Number(recipe.product);
    if ((recipe.qty ?? 1) !== 1 || !Number.isSafeInteger(productId) || productId <= 0) continue;
    if (!Array.isArray(recipe.reagents) || recipe.reagents.length === 0) continue;

    const meta = gearMetaById.get(productId);
    if (!meta) continue;
    if (options.includeBop === false && meta.isBop) continue;

    const evalDe = evaluateDisenchantValue(meta.cls, meta.quality, meta.ilvl, matPrices, arcaneSalvager);
    if (!evalDe) continue;

    const priced = priceRecipeMaterials(recipe, pricingCtx);
    if (!priced.complete || priced.cost === null || priced.cost <= 0) continue;

    const profit = evalDe.net - priced.cost;
    if (profit < 100) continue;

    const prev = bestByProduct.get(productId);
    if (prev && prev.cost <= priced.cost) continue;

    const primary = evalDe.yields[0];
    const hInfo = hordeFloors.get(productId);
    const bhInfo = bhFloors.get(productId);
    const aInfo = allianceFloors.get(productId);
    const derivedSkill = deriveRecipeSkill(recipe);
    const taughtBy = Array.isArray(recipe.taught_by)
      ? recipe.taught_by
          .filter(id => Number.isSafeInteger(Number(id)) && Number(id) > 0)
          .map(Number)
      : [];

    const itemName = recipe.name || meta.name || catalogNames.get(productId) || `Item #${productId}`;
    const classified = classifyCraftItem(productId, itemName, recipe.profession, meta.cls, meta.inv);

    bestByProduct.set(productId, {
      id: productId,
      name: itemName,
      icon: meta.icon,
      quality: meta.quality,
      itemLevel: meta.ilvl,
      category: meta.cls === 2 ? "weapon" : "armor",
      slot: classified.slot,
      slotLabel: CRAFTING_SLOT_LABELS[classified.slot],
      reqEnchanting: requiredEnchantingSkill(meta.ilvl, meta.quality),
      source: "craft",
      arcaneSalvager,
      profession: recipe.profession,
      recipeSkill: derivedSkill.skill ?? undefined,
      recipeSkillEstimated: derivedSkill.estimated,
      isBop: meta.isBop,
      recipeId: Number(recipe.recipe) || null,
      spell: Number(recipe.spell) || null,
      taughtBy,
      taughtByNames: taughtBy.map(id => catalogNames.get(id) || `Recipe item #${id}`),
      reagentsSummary: priced.materials.map(m => `${m.quantity}× ${m.name}`).join(" + "),
      materials: priced.materials,
      usesVendorReagent: priced.usesVendorReagent,
      usesCraftedSubMat: priced.usesCraftedSubMat,
      cost: priced.cost,
      expectedDeGross: evalDe.gross,
      expectedDeNet: evalDe.net,
      profit,
      roi: profit / priced.cost,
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

  return [...bestByProduct.values()].sort((a, b) => b.profit - a.profit || b.roi - a.roi);
}

export function filterDisenchantDeals(
  deals: DisenchantDeal[],
  filters: DisenchantFilterState = {}
): DisenchantDeal[] {
  const query = String(filters.query || "").trim().toLowerCase();
  const category = filters.category || "all";
  const slot = filters.slot || "all";
  const quality = filters.quality || "all";
  const profession = filters.profession || "all";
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
  const includeBop = Boolean(filters.includeBop);
  const ignored = filters.ignoredIds;

  const out = deals.filter(d => {
    if (ignored?.has(d.id)) return false;
    if (d.source === "craft" && d.isBop && !includeBop) return false;
    if (category !== "all" && d.category !== category) return false;
    if (slot !== "all" && (d.slot ?? classifyCraftItem(d.id, d.name, d.profession).slot) !== slot) {
      return false;
    }
    if (quality !== "all" && String(d.quality) !== quality) return false;
    if (profession !== "all" && d.profession !== profession) return false;
    if (targetMatId !== "all" && !d.yields.some(y => y.matId === targetMatId)) return false;
    if (d.reqEnchanting > maxSkill) return false;
    if (d.profit < minProfit) return false;
    if (d.roi < minRoi) return false;
    if (d.cost > maxCost) return false;
    if (query) {
      const matHay = d.materials
        ? d.materials
            .map(m => `${m.name} ${m.id} ${m.craftIngredients?.map(i => `${i.name} ${i.id}`).join(" ") || ""}`)
            .join(" ")
        : "";
      const hay = `${d.name} ${d.id} ${d.primaryMatName} ${d.profession || ""} ${d.reagentsSummary || ""} ${matHay}`.toLowerCase();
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
