import {
  ALL_CRAFTSMAN_WRITS,
  type CraftsmanWritDef,
  type WritTier
} from "./craftsmanWrits.ts";
import type { AuctionScan, CraftingDeal } from "./types.ts";

export interface DurotarTailoringPatternDef {
  name: string;
  skill: number;
  favorCost: number;
  slot: "Boots" | "Gloves" | "Sash" | "Circlet" | "Gown" | "Leggings" | "Handwraps" | "Bag" | "Shoulders" | "Cuffs" | "Waistcord" | "Sandals" | "Certification";
  tradeable: boolean;
}

export interface DurotarTailoringPatternRow extends DurotarTailoringPatternDef {
  productId: number | null;
  floor: number | null;
  craftCost: number | null;
  profit: number | null;
  demand: number | null;
  icon: string;
}

export interface CrateFillOptionLive {
  itemId: number;
  itemName: string;
  qty: number;
  unitFloor: number | null;
  totalFillCost: number | null;
  totalCratePlusFill: number | null;
  copperPerFavor: number | null;
}

export interface LiveSupplyItem {
  id: number;
  name: string;
  icon: string;
  quality: number;
  floor: number;
  qty: number;
  demand: number;
  favorPerCrate?: number;
  reqLevel?: number;
  bestFill?: CrateFillOptionLive | null;
  fillOptions?: CrateFillOptionLive[];
}

export interface ClothTurnInLine {
  id: number;
  name: string;
  qty: number;
  rep: number;
  unitFloor: number | null;
  totalCost: number | null;
  repeatable?: boolean;
}

export interface RepVendorGuideCard {
  id: string;
  name: string;
  faction: string;
  role: string;
  zone: string;
  waypoint: string;
  notes: string;
  highlight?: boolean;
}

export type DurotarStageId =
  | "neutral-start"
  | "neutral-writs"
  | "friendly-push"
  | "honored-recipes"
  | "orgrimmar-city";

export interface DurotarStageStep {
  id: DurotarStageId;
  shortLabel: string;
  title: string;
  repRange: string;
  nextAction: string;
  bullets: readonly string[];
  waypoint?: string;
}

const TAILOR_SETS_6 = ["Shining", "Shadow", "Pristine", "Pearly", "Flame", "Silky"] as const;
const TAILOR_NETHER_6 = ["Netherfroth", "Netherflame", "Netherpearl", "Nethershine", "Netherlight", "Nethergeld"] as const;
const TAILOR_END_6 = ["Black", "Fiery", "Frothing", "Gilded", "Golden", "Radiant"] as const;

export const DUROTAR_TAILORING_PATTERNS: readonly DurotarTailoringPatternDef[] = Object.freeze([
  ...TAILOR_SETS_6.map(p => ({ name: `${p} Boots`, skill: 60, favorCost: 30, slot: "Boots" as const, tradeable: false })),
  ...TAILOR_SETS_6.map(p => ({ name: `${p} Gloves`, skill: 75, favorCost: 30, slot: "Gloves" as const, tradeable: false })),
  ...TAILOR_SETS_6.map(p => ({ name: `${p} Sash`, skill: 85, favorCost: 30, slot: "Sash" as const, tradeable: false })),
  ...TAILOR_SETS_6.map(p => ({ name: `${p} Circlet`, skill: 100, favorCost: 30, slot: "Circlet" as const, tradeable: false })),
  ...TAILOR_SETS_6.map(p => ({ name: `${p} Gown`, skill: 110, favorCost: 30, slot: "Gown" as const, tradeable: false })),
  ...TAILOR_SETS_6.map(p => ({ name: `${p} Leggings`, skill: 125, favorCost: 30, slot: "Leggings" as const, tradeable: false })),
  ...(["Radiant", "Golden", "Frothing", "Fiery", "Black"] as const).map(p => ({
    name: `${p} Handwraps`,
    skill: 165,
    favorCost: 60,
    slot: "Handwraps" as const,
    tradeable: false
  })),
  { name: "Mageweave Reagent Bag", skill: 190, favorCost: 60, slot: "Bag", tradeable: true },
  ...TAILOR_NETHER_6.map(p => ({ name: `${p} Shoulders`, skill: 195, favorCost: 60, slot: "Shoulders" as const, tradeable: false })),
  ...TAILOR_NETHER_6.map(p => ({ name: `${p} Cuffs`, skill: 205, favorCost: 60, slot: "Cuffs" as const, tradeable: false })),
  ...TAILOR_END_6.map(p => ({ name: `${p} Waistcord`, skill: 215, favorCost: 60, slot: "Waistcord" as const, tradeable: false })),
  { name: "Runecloth Reagent Bag", skill: 215, favorCost: 60, slot: "Bag", tradeable: true },
  ...TAILOR_END_6.map(p => ({ name: `${p} Sandals`, skill: 235, favorCost: 90, slot: "Sandals" as const, tradeable: false })),
  { name: "Tailoring Certification", skill: 300, favorCost: 1000, slot: "Certification", tradeable: false }
]);

const TAILOR_FAVOR_BY_NAME = new Map<string, DurotarTailoringPatternDef>(
  DUROTAR_TAILORING_PATTERNS.map(p => [p.name.toLowerCase(), p])
);

/**
 * Looks up whether a crafting recipe is a Durotar Supply and Logistics Merchant's Favor unlock.
 * Matches exact verified Tailoring Favor catalog + WoW Forever custom vendor recipe range when applicable.
 */
export function getDurotarFavorInfo(
  recipeName: string,
  profession: string
): { favorCost: number; tradeable: boolean; slot: string } | null {
  if (profession === "tailoring") {
    const clean = recipeName.replace(/^Pattern:\s*/i, "").trim().toLowerCase();
    const hit = TAILOR_FAVOR_BY_NAME.get(clean);
    if (hit) return { favorCost: hit.favorCost, tradeable: hit.tradeable, slot: hit.slot };
  }
  return null;
}

export const DUROTAR_VENDOR_DIRECTORY: readonly RepVendorGuideCard[] = Object.freeze([
  {
    id: "dsl-camp",
    name: "Durotar Supply & Logistics Camp",
    faction: "Durotar Supply and Logistics",
    role: "Main Horde Camp · All 7 Profession Vendors + Crate Turn-In + Rotating Neutral AH/Bank",
    zone: "The Barrens (west of Crossroads)",
    waypoint: "/way The Barrens 42 34 Durotar Supply Camp",
    notes: "Turn in filled Waylaid Crates here for Merchant's Favor and buy all 67 Tailoring patterns (30–90 Favor) + other profession recipes.",
    highlight: true
  },
  {
    id: "kurvelk",
    name: "Kurvelk Shadowhoof (Uncertified Scribe)",
    faction: "Durotar Supply and Logistics (Friendly)",
    role: "Sells Forged Delivery Receipts (15 Merchant's Favor each)",
    zone: "The Barrens (trees just south of camp vendors)",
    waypoint: "/way The Barrens 42 34 Kurvelk Shadowhoof",
    notes: "At Friendly, slap a Forged Delivery Receipt onto any cheap empty Waylaid Crate for +50 Rep (+55 w/ 10% Legacy) without flying across Azeroth.",
    highlight: true
  },
  {
    id: "rashona",
    name: "Rashona Straglash (Orgrimmar Cloth QM)",
    faction: "Orgrimmar (City −10% Vendor Discount)",
    role: "Orgrimmar Cloth Turn-Ins (Wool, Silk, Mageweave, Runecloth)",
    zone: "Orgrimmar · The Drag",
    waypoint: "/way Orgrimmar 63.5 51.1 Rashona Straglash",
    notes: "Gives Orgrimmar rep for the Honored −10% vendor discount (Borya, trainers, mounts). Don't confuse with Vehena in Valley of Spirits (Darkspear Trolls)."
  },
  {
    id: "borya",
    name: "Borya (Tailoring Supplies)",
    faction: "Orgrimmar",
    role: "Thread, Dyes & Limited Patterns (Invoker's Cord, etc.)",
    zone: "Orgrimmar · The Drag",
    waypoint: "/way Orgrimmar 63.1 51.4 Borya",
    notes: "Standard Orgrimmar tailoring supply vendor — Honored with Orgrimmar gives −10% off every thread, dye, and limited pattern here."
  },
  {
    id: "meilosh",
    name: "Meilosh (Timbermaw Hold)",
    faction: "Timbermaw Hold",
    role: "Pattern: Wisdom of the Timbermaw (Honored) & Mantle (Revered)",
    zone: "Timbermaw Hold Tunnel",
    waypoint: "/way Felwood 65.5 2.9 Timbermaw Hold",
    notes: "Endgame caster tailoring patterns unlocked via Deadwood / Winterfall furbolg beads & feathers."
  },
  {
    id: "zandalar",
    name: "Rin'wosho the Trader (Zandalar Tribe)",
    faction: "Zandalar Tribe",
    role: "Bloodvine Set: Boots (Friendly), Leggings (Honored), Vest (Revered)",
    zone: "Stranglethorn Vale · Yojamba Isle",
    waypoint: "/way Stranglethorn Vale 15.1 16.0 Yojamba Isle",
    notes: "BiS caster hit tailoring set — grind via Zul'Gurub coins & bijous (tradeable on AH)."
  },
  {
    id: "argent-dawn",
    name: "Quartermaster Miranda Breechlock",
    faction: "Argent Dawn",
    role: "Pattern: Argent Boots (Honored) & Argent Shoulders (Revered)",
    zone: "Eastern Plaguelands · Light's Hope Chapel",
    waypoint: "/way Eastern Plaguelands 81.6 60.0 Miranda Breechlock",
    notes: "Classic resistance/utility tailoring patterns unlocked via Scourgestones & Plaguelands quests."
  }
]);

export const DUROTAR_STAGE_ROADMAP: readonly DurotarStageStep[] = Object.freeze([
  {
    id: "neutral-start",
    shortLabel: "1. Neutral (0/3000)",
    title: "Prep Legacy Bonus & Turn In Your 1st Waylaid Crate",
    repRange: "Neutral 0 → 2,200 / 3,000",
    nextAction: "Grab +10% Legacy Rep first, then fill 1 cheap Apprentice crate for an instant +2,200 rep & +50 Favor.",
    waypoint: "/way The Barrens 42 34 Durotar Supply Camp",
    bullets: [
      "First: put 5 Legacy Points into +10% Reputation (10 Legacy Points total) before turning anything in.",
      "Buy or loot 1 cheap Waylaid Crate (e.g. Apprentice Curiosities or Apprentice Parts), fill ONE bundle, and hand it in at the camp west of Crossroads.",
      "Your very first crate awards a one-time +2,000 rep (+2,200 w/ Legacy) + 50 Merchant's Favor. Note: all normal crates AFTER the first give Favor only — NOT rep."
    ]
  },
  {
    id: "neutral-writs",
    shortLabel: "2. Push Friendly",
    title: "Run 4–10 Daily Craftsman's Writs to Hit Friendly",
    repRange: "Neutral 2,200 → Friendly 0 / 6,000",
    nextAction: "Buy cheap Craftsman's Writs + their turn-in item on the AH (no profession required!) to earn the last 800–1,000 rep.",
    waypoint: "/way The Barrens 42 34 Durotar Supply Camp",
    bullets: [
      "Journeyman Writs give +75 rep (+82 w/ Legacy), Expert give +125 (+138), Artisan give +200 (+220) plus coin pouches (30s–1g 45s).",
      "Each specific writ has a 24h cooldown, so you can do many DIFFERENT writs in a single day — only ~4–5 Artisan writs or ~7–10 Expert/Journeyman writs to reach Friendly.",
      "Use the CurseForge addon 'Waylaid & Writs' in-game to bundle turn-ins by zone and see exact coin pouch net cost."
    ]
  },
  {
    id: "friendly-push",
    shortLabel: "3. Friendly → Honored",
    title: "Choose Fast Lane (Forged Receipts) or Cheap Lane (Daily Writs)",
    repRange: "Friendly 0 → Honored 0 / 12,000",
    nextAction: "Fastest zero-travel push: buy Forged Delivery Receipts from Kurvelk Shadowhoof (15 Favor each) + cheap empty crates.",
    waypoint: "/way The Barrens 42 34 Kurvelk Shadowhoof",
    bullets: [
      "Fast Lane (zero flying): Kurvelk Shadowhoof (trees just south of camp vendors) sells Forged Delivery Receipts for 15 Merchant's Favor. Slap onto any cheap empty Waylaid Crate = +50 rep (+55 w/ Legacy).",
      "Total Friendly → Honored via Receipts: 110 cheap crates + 1,650 Favor (w/ 10% Legacy) or 120 crates + 1,800 Favor without.",
      "Cheap Gold Lane: Keep running the cheapest zone-bundled daily Craftsman's Writs (you earn coin pouches back and save your Merchant's Favor for patterns)."
    ]
  },
  {
    id: "honored-recipes",
    shortLabel: "4. Unlock & Profit",
    title: "Spend Merchant's Favor Smartly on Tailoring Patterns",
    repRange: "Honored+ · Farming Merchant's Favor",
    nextAction: "Unlock Runecloth & Mageweave Reagent Bags FIRST for AH gold — the other 65 Tailoring armor patterns are BoP.",
    waypoint: "/way The Barrens 42 34 Durotar Supply Camp",
    bullets: [
      "Fill green (Uncommon) Waylaid Crates for double Favor: Apprentice 10, Journeyman 20, Expert 30, Artisan 40 Favor (white crates pay half).",
      "Gold Priority for Tailors: Unlock Pattern: Runecloth Reagent Bag (Skill 215, 60 Favor) and Pattern: Mageweave Reagent Bag (Skill 190, 60 Favor) first — they are the 2 AH-tradeable gold-makers.",
      "The other 65 Durotar Supply Tailoring armor patterns (30–90 Favor) craft BoP personal gear — only buy slots your character actually wears. Advertising License is Honored (1,200 Favor); 'the Tailor' title is Skill 300 (1,000 Favor)."
    ]
  },
  {
    id: "orgrimmar-city",
    shortLabel: "5. Orgrimmar −10%",
    title: "Hit Honored With Orgrimmar City for −10% Vendor Discount",
    repRange: "Orgrimmar City Faction (Separate from Durotar Supply!)",
    nextAction: "Turn in 60× Wool, Silk, Mageweave & Runecloth at Rashona Straglash in The Drag (+1,400 rep) + Durotar/Barrens quests.",
    waypoint: "/way Orgrimmar 63.5 51.1 Rashona Straglash",
    bullets: [
      "Orgrimmar City rep is separate from Durotar Supply and Logistics — hitting Honored unlocks a permanent −10% discount at Borya and all Orgrimmar/Durotar NPC vendors.",
      "Visit Rashona Straglash in The Drag (/way 63.5 51.1) — NOT Vehena in Valley of Spirits (Vehena gives Darkspear Troll rep).",
      "One-time cloth donations: 60× Wool (lvl 12), 60× Silk (lvl 26), 60× Mageweave (lvl 40), 60× Runecloth (lvl 50) = 350 rep each (1,400 total), then repeatable 20× Runecloth = 75 rep."
    ]
  }
]);

export interface ForgeryLoopRoute {
  crateId: number;
  crateName: string;
  favorPerCrate: number;
  reqLevel: number;
  cratesPerReceipt: number;
  fillItemId: number;
  fillItemName: string;
  fillQtyPerCrate: number;
  fillQtyPerReceipt: number;
  crateFloor: number;
  fillUnitFloor: number;
  costPer15Favor: number;
  costPerReceipt: number; // 15 Favor fill cost + 1 cheapest empty sacrifice crate
  costPer100RepBase: number; // costPerReceipt * 2 (50 rep/receipt)
  costToHonoredLegacy: number; // 110 receipts (6,050 rep w/ +10% Legacy)
  costToHonoredBase: number; // 120 receipts (6,000 rep without Legacy)
}

export interface EvaluatedCraftsmanWrit {
  writId: number;
  questId: number;
  writName: string;
  tier: WritTier;
  rep: number;
  pouchCopper: number;
  reqItemId: number;
  reqItemName: string;
  reqQty: number;
  professions: readonly string[];
  npc: string | null;
  zone: string | null;
  mapId: number | null;
  x: number | null;
  y: number | null;
  waypoint: string | null;
  writFloor: number | null;
  writQty: number;
  writDemand: number;
  icon: string;
  quality: number;
  itemFloor: number | null;
  itemQty: number;
  itemIcon: string;
  ahItemTotal: number | null;
  craftUnitCost: number | null;
  craftItemTotal: number | null;
  bestItemSource: "buy" | "craft" | null;
  bestItemTotal: number | null;
  grossBuyCost: number | null;
  grossBestCost: number | null;
  netBuyCost: number | null;
  netBestCost: number | null;
  copperPerRepBuyGross: number | null;
  copperPerRepBuyNet: number | null;
  copperPerRepBestNet: number | null;
}

export interface WritZoneBundle {
  zone: string;
  writs: EvaluatedCraftsmanWrit[];
  totalRepBase: number;
  totalGrossBuyCost: number;
  totalNetBuyCost: number;
  copperPerRepNet: number;
  sameNpcCount: number;
  waypointMacro: string;
}

export interface DurotarSupplyReport {
  cheapestEmptyCrates: LiveSupplyItem[];
  cheapestWrits: LiveSupplyItem[];
  evaluatedWrits: EvaluatedCraftsmanWrit[];
  writZoneBundles: WritZoneBundle[];
  forgeryLoopRoutes: ForgeryLoopRoute[];
  tailoringPatterns: DurotarTailoringPatternRow[];
  orgrimmarCloth: ClothTurnInLine[];
  orgrimmarInitialClothTotal: number | null;
  runeclothCostPer1000Rep: number | null;
  forgedReceiptCrateCost110: number | null;
  forgedReceiptCrateCost120: number | null;
  totalCratesListed: number;
  totalWritsListed: number;
}

interface CrateFillBundleDef {
  crateId: number;
  crateName: string;
  favorPerCrate: number;
  reqLevel: number;
  options: readonly { itemId: number; itemName: string; qty: number }[];
}

// All 30 WoW Forever Waylaid Crates (verified verbatim from live WoW Forever client tooltips & EU PvP Horde AH)
export const ALL_WAYLAID_CRATES: readonly CrateFillBundleDef[] = Object.freeze([
  // Common (white) raw-mat crates: Apprentice 5F, Journeyman 10F, Expert 15F, Artisan 20F
  {
    crateId: 248682,
    crateName: "Waylaid Crate: Apprentice Herbs",
    favorPerCrate: 5,
    reqLevel: 10,
    options: [
      { itemId: 2447, itemName: "Peacebloom", qty: 20 },
      { itemId: 765, itemName: "Silverleaf", qty: 20 },
      { itemId: 2449, itemName: "Earthroot", qty: 10 },
      { itemId: 785, itemName: "Mageroyal", qty: 10 },
      { itemId: 2450, itemName: "Briarthorn", qty: 10 }
    ]
  },
  {
    crateId: 248683,
    crateName: "Waylaid Crate: Apprentice Ore",
    favorPerCrate: 5,
    reqLevel: 10,
    options: [
      { itemId: 2770, itemName: "Copper Ore", qty: 20 },
      { itemId: 2771, itemName: "Tin Ore", qty: 20 }
    ]
  },
  {
    crateId: 248684,
    crateName: "Waylaid Crate: Apprentice Textiles",
    favorPerCrate: 5,
    reqLevel: 10,
    options: [
      { itemId: 2589, itemName: "Linen Cloth", qty: 40 },
      { itemId: 2318, itemName: "Light Leather", qty: 20 }
    ]
  },
  {
    crateId: 248685,
    crateName: "Waylaid Crate: Apprentice Curiosities",
    favorPerCrate: 5,
    reqLevel: 10,
    options: [
      { itemId: 10940, itemName: "Strange Dust", qty: 20 },
      { itemId: 10939, itemName: "Greater Magic Essence", qty: 4 },
      { itemId: 10978, itemName: "Small Glimmering Shard", qty: 6 },
      { itemId: 11084, itemName: "Large Glimmering Shard", qty: 2 }
    ]
  },
  {
    crateId: 248686,
    crateName: "Waylaid Crate: Journeyman Herbs",
    favorPerCrate: 10,
    reqLevel: 10,
    options: [
      { itemId: 3820, itemName: "Stranglekelp", qty: 10 },
      { itemId: 2453, itemName: "Bruiseweed", qty: 10 },
      { itemId: 3355, itemName: "Wild Steelbloom", qty: 10 },
      { itemId: 3369, itemName: "Grave Moss", qty: 10 },
      { itemId: 3356, itemName: "Kingsblood", qty: 10 }
    ]
  },
  {
    crateId: 248687,
    crateName: "Waylaid Crate: Journeyman Ore",
    favorPerCrate: 10,
    reqLevel: 10,
    options: [
      { itemId: 2775, itemName: "Silver Ore", qty: 10 },
      { itemId: 2772, itemName: "Iron Ore", qty: 20 }
    ]
  },
  {
    crateId: 248688,
    crateName: "Waylaid Crate: Journeyman Textiles",
    favorPerCrate: 10,
    reqLevel: 10,
    options: [
      { itemId: 2592, itemName: "Wool Cloth", qty: 20 },
      { itemId: 4306, itemName: "Silk Cloth", qty: 40 },
      { itemId: 2319, itemName: "Medium Leather", qty: 20 }
    ]
  },
  {
    crateId: 248689,
    crateName: "Waylaid Crate: Journeyman Curiosities",
    favorPerCrate: 10,
    reqLevel: 10,
    options: [
      { itemId: 11083, itemName: "Soul Dust", qty: 20 },
      { itemId: 11082, itemName: "Greater Astral Essence", qty: 4 },
      { itemId: 11138, itemName: "Small Glowing Shard", qty: 6 },
      { itemId: 11139, itemName: "Large Glowing Shard", qty: 2 }
    ]
  },
  {
    crateId: 248690,
    crateName: "Waylaid Crate: Earthly Expert Herbs",
    favorPerCrate: 15,
    reqLevel: 20,
    options: [
      { itemId: 3357, itemName: "Liferoot", qty: 20 },
      { itemId: 3818, itemName: "Fadeleaf", qty: 10 },
      { itemId: 3821, itemName: "Goldthorn", qty: 10 },
      { itemId: 3358, itemName: "Khadgar's Whisker", qty: 10 }
    ]
  },
  {
    crateId: 248691,
    crateName: "Waylaid Crate: Flowering Expert Herbs",
    favorPerCrate: 15,
    reqLevel: 20,
    options: [
      { itemId: 3819, itemName: "Wintersbite", qty: 10 },
      { itemId: 4625, itemName: "Firebloom", qty: 10 },
      { itemId: 8831, itemName: "Purple Lotus", qty: 20 },
      { itemId: 8836, itemName: "Arthas' Tears", qty: 10 }
    ]
  },
  {
    crateId: 248692,
    crateName: "Waylaid Crate: Expert Ore",
    favorPerCrate: 15,
    reqLevel: 20,
    options: [
      { itemId: 2776, itemName: "Gold Ore", qty: 10 },
      { itemId: 3858, itemName: "Mithril Ore", qty: 20 }
    ]
  },
  {
    crateId: 248693,
    crateName: "Waylaid Crate: Expert Textiles",
    favorPerCrate: 15,
    reqLevel: 20,
    options: [
      { itemId: 4338, itemName: "Mageweave Cloth", qty: 40 },
      { itemId: 4234, itemName: "Heavy Leather", qty: 20 }
    ]
  },
  {
    crateId: 248694,
    crateName: "Waylaid Crate: Expert Curiosities",
    favorPerCrate: 15,
    reqLevel: 20,
    options: [
      { itemId: 11137, itemName: "Vision Dust", qty: 20 },
      { itemId: 11135, itemName: "Greater Mystic Essence", qty: 4 },
      { itemId: 11177, itemName: "Small Radiant Shard", qty: 6 },
      { itemId: 11178, itemName: "Large Radiant Shard", qty: 2 }
    ]
  },
  {
    crateId: 248695,
    crateName: "Waylaid Crate: Earthly Artisan Herbs",
    favorPerCrate: 20,
    reqLevel: 35,
    options: [
      { itemId: 13464, itemName: "Golden Sansam", qty: 10 },
      { itemId: 8838, itemName: "Sungrass", qty: 20 },
      { itemId: 8839, itemName: "Blindweed", qty: 10 },
      { itemId: 8845, itemName: "Ghost Mushroom", qty: 10 },
      { itemId: 8846, itemName: "Gromsblood", qty: 10 }
    ]
  },
  {
    crateId: 248696,
    crateName: "Waylaid Crate: Flowering Artisan Herbs",
    favorPerCrate: 20,
    reqLevel: 35,
    options: [
      { itemId: 13463, itemName: "Dreamfoil", qty: 20 },
      { itemId: 13465, itemName: "Mountain Silversage", qty: 20 },
      { itemId: 13466, itemName: "Plaguebloom", qty: 20 },
      { itemId: 13467, itemName: "Icecap", qty: 20 }
    ]
  },
  {
    crateId: 248697,
    crateName: "Waylaid Crate: Artisan Ore",
    favorPerCrate: 20,
    reqLevel: 35,
    options: [
      { itemId: 7911, itemName: "Truesilver Ore", qty: 10 },
      { itemId: 10620, itemName: "Thorium Ore", qty: 20 },
      { itemId: 11370, itemName: "Dark Iron Ore", qty: 20 }
    ]
  },
  {
    crateId: 248698,
    crateName: "Waylaid Crate: Artisan Textiles",
    favorPerCrate: 20,
    reqLevel: 35,
    options: [
      { itemId: 14047, itemName: "Runecloth", qty: 40 },
      { itemId: 4304, itemName: "Thick Leather", qty: 20 },
      { itemId: 8170, itemName: "Rugged Leather", qty: 20 }
    ]
  },
  {
    crateId: 248699,
    crateName: "Waylaid Crate: Artisan Curiosities",
    favorPerCrate: 20,
    reqLevel: 35,
    options: [
      { itemId: 11176, itemName: "Dream Dust", qty: 20 },
      { itemId: 11175, itemName: "Greater Nether Essence", qty: 4 },
      { itemId: 14343, itemName: "Small Brilliant Shard", qty: 6 },
      { itemId: 14344, itemName: "Large Brilliant Shard", qty: 2 }
    ]
  },
  // Uncommon (green) crafted-goods crates: Apprentice 10F, Journeyman 20F, Expert 30F, Artisan 40F
  {
    crateId: 248702,
    crateName: "Waylaid Crate: Apprentice Fabrics",
    favorPerCrate: 10,
    reqLevel: 10,
    options: [
      { itemId: 4231, itemName: "Cured Light Hide", qty: 2 },
      { itemId: 2996, itemName: "Bolt of Linen Cloth", qty: 20 }
    ]
  },
  {
    crateId: 248703,
    crateName: "Waylaid Crate: Apprentice Ingots",
    favorPerCrate: 10,
    reqLevel: 10,
    options: [
      { itemId: 2840, itemName: "Copper Bar", qty: 20 },
      { itemId: 3576, itemName: "Tin Bar", qty: 20 },
      { itemId: 2841, itemName: "Bronze Bar", qty: 10 }
    ]
  },
  {
    crateId: 248704,
    crateName: "Waylaid Crate: Apprentice Parts",
    favorPerCrate: 10,
    reqLevel: 10,
    options: [
      { itemId: 4359, itemName: "Handful of Copper Bolts", qty: 16 },
      { itemId: 4361, itemName: "Copper Tube", qty: 16 },
      { itemId: 4363, itemName: "Copper Modulator", qty: 4 }
    ]
  },
  {
    crateId: 248705,
    crateName: "Waylaid Crate: Journeyman Fabrics",
    favorPerCrate: 20,
    reqLevel: 10,
    options: [
      { itemId: 2997, itemName: "Bolt of Woolen Cloth", qty: 6 },
      { itemId: 4305, itemName: "Bolt of Silk Cloth", qty: 10 },
      { itemId: 4233, itemName: "Cured Medium Hide", qty: 2 }
    ]
  },
  {
    crateId: 248706,
    crateName: "Waylaid Crate: Journeyman Ingots",
    favorPerCrate: 20,
    reqLevel: 10,
    options: [
      { itemId: 2842, itemName: "Silver Bar", qty: 10 },
      { itemId: 3575, itemName: "Iron Bar", qty: 20 }
    ]
  },
  {
    crateId: 248707,
    crateName: "Waylaid Crate: Journeyman Parts",
    favorPerCrate: 20,
    reqLevel: 10,
    options: [
      { itemId: 4371, itemName: "Bronze Tube", qty: 8 },
      { itemId: 4375, itemName: "Whirring Bronze Gizmo", qty: 7 },
      { itemId: 4382, itemName: "Bronze Framework", qty: 4 },
      { itemId: 10558, itemName: "Gold Power Core", qty: 45 }
    ]
  },
  {
    crateId: 248708,
    crateName: "Waylaid Crate: Expert Fabrics",
    favorPerCrate: 30,
    reqLevel: 20,
    options: [
      { itemId: 4339, itemName: "Bolt of Mageweave", qty: 8 },
      { itemId: 4236, itemName: "Cured Heavy Hide", qty: 2 }
    ]
  },
  {
    crateId: 248709,
    crateName: "Waylaid Crate: Expert Ingots",
    favorPerCrate: 30,
    reqLevel: 20,
    options: [
      { itemId: 3860, itemName: "Mithril Bar", qty: 20 },
      { itemId: 3859, itemName: "Steel Bar", qty: 15 },
      { itemId: 3577, itemName: "Gold Bar", qty: 10 }
    ]
  },
  {
    crateId: 248710,
    crateName: "Waylaid Crate: Expert Parts",
    favorPerCrate: 30,
    reqLevel: 20,
    options: [
      { itemId: 4387, itemName: "Iron Strut", qty: 8 },
      { itemId: 10559, itemName: "Mithril Tube", qty: 5 },
      { itemId: 10560, itemName: "Unstable Trigger", qty: 12 },
      { itemId: 10561, itemName: "Mithril Casing", qty: 5 }
    ]
  },
  {
    crateId: 248711,
    crateName: "Waylaid Crate: Artisan Fabrics",
    favorPerCrate: 40,
    reqLevel: 35,
    options: [
      { itemId: 14048, itemName: "Bolt of Runecloth", qty: 8 },
      { itemId: 8172, itemName: "Cured Thick Hide", qty: 2 }
    ]
  },
  {
    crateId: 248712,
    crateName: "Waylaid Crate: Artisan Ingots",
    favorPerCrate: 40,
    reqLevel: 35,
    options: [
      { itemId: 11371, itemName: "Dark Iron Bar", qty: 2 },
      { itemId: 6037, itemName: "Truesilver Bar", qty: 10 },
      { itemId: 12359, itemName: "Thorium Bar", qty: 20 }
    ]
  },
  {
    crateId: 248713,
    crateName: "Waylaid Crate: Artisan Parts",
    favorPerCrate: 40,
    reqLevel: 35,
    options: [
      { itemId: 15994, itemName: "Thorium Widget", qty: 5 },
      { itemId: 18631, itemName: "Truesilver Transformer", qty: 5 },
      { itemId: 16000, itemName: "Thorium Tube", qty: 2 }
    ]
  }
]);

const CRATE_DEF_BY_ID = new Map<number, CrateFillBundleDef>(
  ALL_WAYLAID_CRATES.map(c => [c.crateId, c])
);

const ORG_CLOTH_IDS = [
  { id: 2592, name: "Wool Cloth", qty: 60, rep: 350 },
  { id: 4306, name: "Silk Cloth", qty: 60, rep: 350 },
  { id: 4338, name: "Mageweave Cloth", qty: 60, rep: 350 },
  { id: 14047, name: "Runecloth", qty: 60, rep: 350 }
] as const;

export function buildDurotarSupplyReport(
  hordeScan: AuctionScan | null | undefined,
  craftingDeals: readonly CraftingDeal[] = []
): DurotarSupplyReport {
  const crates: LiveSupplyItem[] = [];
  const writs: LiveSupplyItem[] = [];
  const floorById = new Map<number, number>();
  const qtyById = new Map<number, number>();
  const iconById = new Map<number, string>();
  const writRowById = new Map<number, LiveSupplyItem>();

  if (Array.isArray(hordeScan?.fields) && Array.isArray(hordeScan?.rows)) {
    const idx = Object.fromEntries(hordeScan.fields.map((f, i) => [f, i]));
    if (idx.id !== undefined && idx.minp !== undefined && idx.name !== undefined) {
      const crateMap = new Map<number, LiveSupplyItem>();
      const writMap = new Map<number, LiveSupplyItem>();
      for (const row of hordeScan.rows) {
        if ((idx.bkey !== undefined && row[idx.bkey]) || (idx.sfx !== undefined && row[idx.sfx])) {
          continue;
        }
        const id = Number(row[idx.id]);
        const floor = Number(row[idx.minp]);
        if (!Number.isSafeInteger(id) || id <= 0 || !Number.isSafeInteger(floor) || floor <= 0) {
          continue;
        }
        const qty = idx.qty === undefined ? 0 : Math.max(0, Number(row[idx.qty]) || 0);
        const icon = idx.icon === undefined ? "" : String(row[idx.icon] || "");
        const prevFloor = floorById.get(id);
        if (!prevFloor || floor < prevFloor) {
          floorById.set(id, floor);
          qtyById.set(id, qty);
          if (icon) iconById.set(id, icon);
        }

        const name = String(row[idx.name] || "");
        const demand = idx.sold_per_day === undefined ? 0 : Math.max(0, Number(row[idx.sold_per_day]) || 0);
        const quality = idx.q === undefined ? 1 : Number(row[idx.q]) || 1;

        if (/^Waylaid Crate:/i.test(name)) {
          const prev = crateMap.get(id);
          if (!prev || floor < prev.floor) {
            crateMap.set(id, { id, name, icon, quality, floor, qty, demand });
          }
        } else if (/^Craftsman's Writ:/i.test(name)) {
          const prev = writMap.get(id);
          if (!prev || floor < prev.floor) {
            const entry = { id, name, icon, quality, floor, qty, demand };
            writMap.set(id, entry);
            writRowById.set(id, entry);
          }
        }
      }
      crates.push(...crateMap.values());
      writs.push(...writMap.values());
    }
  }

  crates.sort((a, b) => a.floor - b.floor || b.qty - a.qty || a.name.localeCompare(b.name));
  writs.sort((a, b) => a.floor - b.floor || b.demand - a.demand || a.name.localeCompare(b.name));

  // Index cheapest craft cost per productId from live craftingDeals
  const craftCostByProductId = new Map<number, number>();
  for (const deal of craftingDeals) {
    const cost = deal.cost;
    if (!deal.productId || cost === null || !Number.isFinite(cost) || cost <= 0) continue;
    const prev = craftCostByProductId.get(deal.productId);
    if (prev === undefined || cost < prev) {
      craftCostByProductId.set(deal.productId, cost);
    }
  }

  // Evaluate all 150 Craftsman's Writs using BOTH writ floor + required quest item (AH buy vs craft) - coin pouch
  const evaluatedWrits: EvaluatedCraftsmanWrit[] = ALL_CRAFTSMAN_WRITS.map((def: CraftsmanWritDef) => {
    const liveWrit = writRowById.get(def.writId);
    const writFloor = liveWrit?.floor ?? floorById.get(def.writId) ?? null;
    const itemFloor = floorById.get(def.reqItemId) ?? null;
    const ahItemTotal = itemFloor !== null ? itemFloor * def.reqQty : null;
    const craftUnitCost = craftCostByProductId.get(def.reqItemId) ?? null;
    const craftItemTotal = craftUnitCost !== null ? craftUnitCost * def.reqQty : null;

    let bestItemSource: "buy" | "craft" | null = null;
    let bestItemTotal: number | null = null;
    if (ahItemTotal !== null && craftItemTotal !== null) {
      if (craftItemTotal < ahItemTotal) {
        bestItemSource = "craft";
        bestItemTotal = craftItemTotal;
      } else {
        bestItemSource = "buy";
        bestItemTotal = ahItemTotal;
      }
    } else if (ahItemTotal !== null) {
      bestItemSource = "buy";
      bestItemTotal = ahItemTotal;
    } else if (craftItemTotal !== null) {
      bestItemSource = "craft";
      bestItemTotal = craftItemTotal;
    }

    const grossBuyCost = writFloor !== null && ahItemTotal !== null ? writFloor + ahItemTotal : null;
    const grossBestCost = writFloor !== null && bestItemTotal !== null ? writFloor + bestItemTotal : null;
    const netBuyCost = grossBuyCost !== null ? grossBuyCost - def.pouchCopper : null;
    const netBestCost = grossBestCost !== null ? grossBestCost - def.pouchCopper : null;
    const waypoint =
      def.zone && def.x !== null && def.y !== null
        ? `/way ${def.zone} ${def.x} ${def.y}${def.npc ? ` ${def.npc}` : ""}`
        : null;

    return {
      writId: def.writId,
      questId: def.questId,
      writName: `Craftsman's Writ: ${def.reqItemName}`,
      tier: def.tier,
      rep: def.rep,
      pouchCopper: def.pouchCopper,
      reqItemId: def.reqItemId,
      reqItemName: def.reqItemName,
      reqQty: def.reqQty,
      professions: def.professions,
      npc: def.npc,
      zone: def.zone,
      mapId: def.mapId,
      x: def.x,
      y: def.y,
      waypoint,
      writFloor,
      writQty: liveWrit?.qty ?? qtyById.get(def.writId) ?? 0,
      writDemand: liveWrit?.demand ?? 0,
      icon: liveWrit?.icon || iconById.get(def.writId) || iconById.get(def.reqItemId) || "",
      quality: liveWrit?.quality ?? 3,
      itemFloor,
      itemQty: qtyById.get(def.reqItemId) ?? 0,
      itemIcon: iconById.get(def.reqItemId) || "",
      ahItemTotal,
      craftUnitCost,
      craftItemTotal,
      bestItemSource,
      bestItemTotal,
      grossBuyCost,
      grossBestCost,
      netBuyCost,
      netBestCost,
      copperPerRepBuyGross: grossBuyCost !== null ? Math.round(grossBuyCost / def.rep) : null,
      copperPerRepBuyNet: netBuyCost !== null ? Math.round(netBuyCost / def.rep) : null,
      copperPerRepBestNet: netBestCost !== null ? Math.round(netBestCost / def.rep) : null
    };
  });

  evaluatedWrits.sort(
    (a, b) =>
      (a.copperPerRepBuyNet ?? Infinity) - (b.copperPerRepBuyNet ?? Infinity) ||
      (a.grossBuyCost ?? Infinity) - (b.grossBuyCost ?? Infinity) ||
      a.reqItemName.localeCompare(b.reqItemName)
  );

  // Build top multi-writ Zone Turn-In Bundles (fly once, turn in 2-5 cheap writs!)
  const byZone = new Map<string, EvaluatedCraftsmanWrit[]>();
  for (const w of evaluatedWrits) {
    if (!w.zone || w.grossBuyCost === null || w.netBuyCost === null) continue;
    if ((w.copperPerRepBuyNet ?? Infinity) > 2500) continue; // Keep <= 25s/rep net in zone bundles
    const list = byZone.get(w.zone) ?? [];
    list.push(w);
    byZone.set(w.zone, list);
  }
  const writZoneBundles: WritZoneBundle[] = [];
  for (const [zone, list] of byZone.entries()) {
    if (list.length < 2) continue;
    const picks = list.slice(0, 5);
    const totalRepBase = picks.reduce((s, w) => s + w.rep, 0);
    const totalGrossBuyCost = picks.reduce((s, w) => s + (w.grossBuyCost ?? 0), 0);
    const totalNetBuyCost = picks.reduce((s, w) => s + (w.netBuyCost ?? 0), 0);
    const npcCounts = new Map<string, number>();
    for (const w of picks) {
      if (w.npc) npcCounts.set(w.npc, (npcCounts.get(w.npc) ?? 0) + 1);
    }
    const sameNpcCount = Math.max(0, ...npcCounts.values());
    const uniqueWays = [...new Set(picks.map(w => w.waypoint).filter((x): x is string => Boolean(x)))];
    writZoneBundles.push({
      zone,
      writs: picks,
      totalRepBase,
      totalGrossBuyCost,
      totalNetBuyCost,
      copperPerRepNet: totalRepBase > 0 ? Math.round(totalNetBuyCost / totalRepBase) : 0,
      sameNpcCount,
      waypointMacro: uniqueWays.join("\n")
    });
  }
  writZoneBundles.sort(
    (a, b) => a.copperPerRepNet - b.copperPerRepNet || b.totalRepBase - a.totalRepBase || a.zone.localeCompare(b.zone)
  );

  // Match 67 Tailoring patterns against live CraftingDeal objects
  const tailorDealByName = new Map<string, CraftingDeal>();
  for (const deal of craftingDeals) {
    if (deal.profession !== "tailoring") continue;
    const key = deal.name.toLowerCase();
    const prev = tailorDealByName.get(key);
    if (!prev || (deal.profit ?? -Infinity) > (prev.profit ?? -Infinity)) {
      tailorDealByName.set(key, deal);
    }
  }

  const tailoringPatterns: DurotarTailoringPatternRow[] = DUROTAR_TAILORING_PATTERNS.map(def => {
    const deal = tailorDealByName.get(def.name.toLowerCase());
    return {
      ...def,
      productId: deal?.productId ?? null,
      floor: deal?.floor ?? null,
      craftCost: deal?.cost ?? null,
      profit: deal?.profit ?? null,
      demand: deal?.demand ?? null,
      icon: deal?.icon ?? ""
    };
  });

  const orgrimmarCloth: ClothTurnInLine[] = ORG_CLOTH_IDS.map(c => {
    const unitFloor = floorById.get(c.id) ?? null;
    return {
      id: c.id,
      name: c.name,
      qty: c.qty,
      rep: c.rep,
      unitFloor,
      totalCost: unitFloor !== null ? unitFloor * c.qty : null
    };
  });

  const orgrimmarInitialClothTotal = orgrimmarCloth.every(c => c.totalCost !== null)
    ? orgrimmarCloth.reduce((sum, c) => sum + (c.totalCost ?? 0), 0)
    : null;

  const runeFloor = floorById.get(14047) ?? null;
  // 20 Runecloth = 75 rep -> 1,000 rep requires 13.333 turn-ins = ~267 Runecloth
  const runeclothCostPer1000Rep = runeFloor !== null ? Math.round((1000 / 75) * 20 * runeFloor) : null;

  const cheapestCrateFloor = crates[0]?.floor ?? null;
  const forgedReceiptCrateCost110 = cheapestCrateFloor !== null ? cheapestCrateFloor * 110 : null;
  const forgedReceiptCrateCost120 = cheapestCrateFloor !== null ? cheapestCrateFloor * 120 : null;

  // Enrich every live Waylaid Crate with its Favor reward, reqLevel, and sorted fill options (cheapest first!)
  const enrichedCrates: LiveSupplyItem[] = crates.map(c => {
    const def = CRATE_DEF_BY_ID.get(c.id);
    if (!def) return c;
    const fillOptions: CrateFillOptionLive[] = def.options
      .map(opt => {
        const unitFloor = floorById.get(opt.itemId) ?? null;
        const totalFillCost = unitFloor !== null ? unitFloor * opt.qty : null;
        const totalCratePlusFill = totalFillCost !== null ? c.floor + totalFillCost : null;
        const copperPerFavor =
          totalCratePlusFill !== null ? Math.round(totalCratePlusFill / def.favorPerCrate) : null;
        return {
          itemId: opt.itemId,
          itemName: opt.itemName,
          qty: opt.qty,
          unitFloor,
          totalFillCost,
          totalCratePlusFill,
          copperPerFavor
        };
      })
      .sort((a, b) => (a.totalFillCost ?? Infinity) - (b.totalFillCost ?? Infinity));
    const bestFill = fillOptions.find(o => o.totalFillCost !== null) ?? fillOptions[0] ?? null;
    return {
      ...c,
      favorPerCrate: def.favorPerCrate,
      reqLevel: def.reqLevel,
      bestFill,
      fillOptions
    };
  });

  // Compute live Forgery Loop routes across ALL 30 Waylaid Crates:
  // cheap crate fill -> 15 Merchant's Favor -> Forged Receipt + 1 cheap empty crate = 50/55 rep
  const forgeryLoopRoutes: ForgeryLoopRoute[] = [];
  const sacrificeCost = cheapestCrateFloor ?? 0;
  for (const def of ALL_WAYLAID_CRATES) {
    const crateFloor = floorById.get(def.crateId);
    if (!crateFloor || crateFloor <= 0) continue;
    const cratesPerReceipt = 15 / def.favorPerCrate;
    for (const opt of def.options) {
      const fillUnitFloor = floorById.get(opt.itemId);
      if (!fillUnitFloor || fillUnitFloor <= 0) continue;
      const costPer15Favor = Math.round(cratesPerReceipt * (crateFloor + fillUnitFloor * opt.qty));
      const costPerReceipt = costPer15Favor + sacrificeCost;
      forgeryLoopRoutes.push({
        crateId: def.crateId,
        crateName: def.crateName,
        favorPerCrate: def.favorPerCrate,
        reqLevel: def.reqLevel,
        cratesPerReceipt,
        fillItemId: opt.itemId,
        fillItemName: opt.itemName,
        fillQtyPerCrate: opt.qty,
        fillQtyPerReceipt: Math.max(1, Math.round(cratesPerReceipt * opt.qty)),
        crateFloor,
        fillUnitFloor,
        costPer15Favor,
        costPerReceipt,
        costPer100RepBase: costPerReceipt * 2,
        costToHonoredLegacy: costPerReceipt * 110,
        costToHonoredBase: costPerReceipt * 120
      });
    }
  }
  forgeryLoopRoutes.sort((a, b) => a.costPerReceipt - b.costPerReceipt || a.fillItemName.localeCompare(b.fillItemName));

  return {
    cheapestEmptyCrates: enrichedCrates,
    cheapestWrits: writs.slice(0, 15),
    evaluatedWrits,
    writZoneBundles,
    forgeryLoopRoutes,
    tailoringPatterns,
    orgrimmarCloth,
    orgrimmarInitialClothTotal,
    runeclothCostPer1000Rep,
    forgedReceiptCrateCost110,
    forgedReceiptCrateCost120,
    totalCratesListed: crates.length,
    totalWritsListed: writs.length
  };
}
