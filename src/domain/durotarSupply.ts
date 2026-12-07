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

export interface LiveSupplyItem {
  id: number;
  name: string;
  icon: string;
  quality: number;
  floor: number;
  qty: number;
  demand: number;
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

export interface DurotarSupplyReport {
  cheapestEmptyCrates: LiveSupplyItem[];
  cheapestWrits: LiveSupplyItem[];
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
  options: readonly { itemId: number; itemName: string; qty: number }[];
}

// Verified WoW Forever Apprentice Waylaid Crate fill bundles for live Forgery Loop pricing
export const VERIFIED_FORGERY_CRATES: readonly CrateFillBundleDef[] = Object.freeze([
  {
    crateId: 248683,
    crateName: "Waylaid Crate: Apprentice Ore",
    favorPerCrate: 5,
    options: [
      { itemId: 2770, itemName: "Copper Ore", qty: 20 },
      { itemId: 2771, itemName: "Tin Ore", qty: 20 }
    ]
  },
  {
    crateId: 248684,
    crateName: "Waylaid Crate: Apprentice Textiles",
    favorPerCrate: 5,
    options: [
      { itemId: 2589, itemName: "Linen Cloth", qty: 40 },
      { itemId: 2318, itemName: "Light Leather", qty: 20 }
    ]
  },
  {
    crateId: 248682,
    crateName: "Waylaid Crate: Apprentice Herbs",
    favorPerCrate: 5,
    options: [
      { itemId: 2447, itemName: "Peacebloom", qty: 20 },
      { itemId: 765, itemName: "Silverleaf", qty: 20 },
      { itemId: 2449, itemName: "Earthroot", qty: 10 },
      { itemId: 785, itemName: "Mageroyal", qty: 10 },
      { itemId: 2450, itemName: "Briarthorn", qty: 10 }
    ]
  },
  {
    crateId: 248685,
    crateName: "Waylaid Crate: Apprentice Curiosities",
    favorPerCrate: 5,
    options: [
      { itemId: 10940, itemName: "Strange Dust", qty: 20 },
      { itemId: 10939, itemName: "Greater Magic Essence", qty: 4 },
      { itemId: 10978, itemName: "Small Glimmering Shard", qty: 6 },
      { itemId: 11084, itemName: "Large Glimmering Shard", qty: 2 }
    ]
  },
  {
    crateId: 248704,
    crateName: "Waylaid Crate: Apprentice Parts",
    favorPerCrate: 10,
    options: [
      { itemId: 4359, itemName: "Handful of Copper Bolts", qty: 16 },
      { itemId: 4361, itemName: "Copper Tube", qty: 16 },
      { itemId: 4363, itemName: "Copper Modulator", qty: 4 }
    ]
  }
]);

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
        const prevFloor = floorById.get(id);
        if (!prevFloor || floor < prevFloor) floorById.set(id, floor);

        const name = String(row[idx.name] || "");
        const qty = idx.qty === undefined ? 0 : Math.max(0, Number(row[idx.qty]) || 0);
        const demand = idx.sold_per_day === undefined ? 0 : Math.max(0, Number(row[idx.sold_per_day]) || 0);
        const icon = idx.icon === undefined ? "" : String(row[idx.icon] || "");
        const quality = idx.q === undefined ? 1 : Number(row[idx.q]) || 1;

        if (/^Waylaid Crate:/i.test(name)) {
          const prev = crateMap.get(id);
          if (!prev || floor < prev.floor) {
            crateMap.set(id, { id, name, icon, quality, floor, qty, demand });
          }
        } else if (/^Craftsman's Writ:/i.test(name)) {
          const prev = writMap.get(id);
          if (!prev || floor < prev.floor) {
            writMap.set(id, { id, name, icon, quality, floor, qty, demand });
          }
        }
      }
      crates.push(...crateMap.values());
      writs.push(...writMap.values());
    }
  }

  crates.sort((a, b) => a.floor - b.floor || b.qty - a.qty || a.name.localeCompare(b.name));
  writs.sort((a, b) => a.floor - b.floor || b.demand - a.demand || a.name.localeCompare(b.name));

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

  // Compute live Forgery Loop routes: cheap crate fill -> 15 Merchant's Favor -> Forged Receipt + 1 cheap empty crate = 50/55 rep
  const forgeryLoopRoutes: ForgeryLoopRoute[] = [];
  const sacrificeCost = cheapestCrateFloor ?? 0;
  for (const def of VERIFIED_FORGERY_CRATES) {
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
        cratesPerReceipt,
        fillItemId: opt.itemId,
        fillItemName: opt.itemName,
        fillQtyPerCrate: opt.qty,
        fillQtyPerReceipt: Math.round(cratesPerReceipt * opt.qty),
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
    cheapestEmptyCrates: crates.slice(0, 12),
    cheapestWrits: writs.slice(0, 15),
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
