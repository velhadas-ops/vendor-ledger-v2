import { VENDOR_NPCS } from "../data/vendor-npcs.js";
import type { VendorCatalog, VendorRoute, WaypointInfo } from "./types.ts";

// Verified Horde / neutral vendor coordinates for WoW Forever (checked against ClassicDB / Azeroth Wiki NPC maps).
export const VERIFIED_LOCATIONS: Readonly<Record<number, { name: string; zone: string; x: number; y: number }>> = Object.freeze({
  4558: { name: "Lauren Newcomb", zone: "Undercity", x: 63.8, y: 38.0 },
  3027: { name: "Naal Mistrunner", zone: "Thunder Bluff", x: 51.0, y: 52.3 },
  8137: { name: "Gikkix", zone: "Tanaris", x: 66.6, y: 22.1 },
  8145: { name: "Sheendra Tallgrass", zone: "Feralas", x: 74.5, y: 42.7 },
  13476: { name: "Balai Lok'Wein", zone: "Dustwallow Marsh", x: 36.5, y: 30.4 },
  15419: { name: "Kania", zone: "Silithus", x: 52.0, y: 39.7 },
  3364: { name: "Borya", zone: "Orgrimmar", x: 63.1, y: 51.4 },
  3368: { name: "Borstan", zone: "Orgrimmar", x: 56.2, y: 61.6 },
  3323: { name: "Horthus", zone: "Orgrimmar", x: 45.4, y: 56.5 },
  3405: { name: "Zeal'aya", zone: "Orgrimmar", x: 55.0, y: 39.4 },
  3333: { name: "Shankys", zone: "Orgrimmar", x: 70.0, y: 29.8 },
  6929: { name: "Innkeeper Gryshka", zone: "Orgrimmar", x: 54.1, y: 68.4 },
  3482: { name: "Tari'qa", zone: "The Barrens", x: 52.0, y: 30.0 },
  5594: { name: "Alchemist Pestlezugg", zone: "Tanaris", x: 50.9, y: 27.0 },
  2821: { name: "Keena", zone: "Arathi Highlands", x: 73.0, y: 34.0 },
  2664: { name: "Kelsey Yance", zone: "Stranglethorn Vale", x: 42.8, y: 74.3 },
  3556: { name: "Andrew Hilbert", zone: "Silverpine Forest", x: 43.2, y: 40.6 }
});

export const GOLD_GOAL_VENDOR_ROUTES: Readonly<Record<number, VendorRoute>> = Object.freeze({
  85: { name: "Lauren Newcomb", zone: "Undercity", npc: 4558 },
  195: { name: "Lauren Newcomb", zone: "Undercity", npc: 4558 },
  210: { name: "Lauren Newcomb", zone: "Undercity", npc: 4558 },
  714: { name: "Lauren Newcomb", zone: "Undercity", npc: 4558 },
  3771: { name: "Borstan", zone: "Orgrimmar", npc: 3368 },
  3682: { name: "Keena", zone: "Arathi Highlands", npc: 2821 },
  5486: { name: "Tari'qa", zone: "The Barrens", npc: 3482 },
  5488: { name: "Tari'qa", zone: "The Barrens", npc: 3482 },
  6328: { name: "Naal Mistrunner", zone: "Thunder Bluff", npc: 3027 },
  6330: { name: "Naal Mistrunner", zone: "Thunder Bluff", npc: 3027 },
  6892: { name: "Andrew Hilbert", zone: "Silverpine Forest", npc: 3556 },
  9303: { name: "Alchemist Pestlezugg", zone: "Tanaris", npc: 5594 },
  13939: { name: "Gikkix", zone: "Tanaris", npc: 8137 },
  13941: { name: "Kelsey Yance", zone: "Stranglethorn Vale", npc: 2664 },
  13945: { name: "Gikkix", zone: "Tanaris", npc: 8137 },
  13948: { name: "Sheendra Tallgrass", zone: "Feralas", npc: 8145 },
  16112: { name: "Balai Lok'Wein", zone: "Dustwallow Marsh", npc: 13476 },
  16113: { name: "Balai Lok'Wein", zone: "Dustwallow Marsh", npc: 13476 },
  17020: { name: "Horthus", zone: "Orgrimmar", npc: 3323 },
  17021: { name: "Horthus", zone: "Orgrimmar", npc: 3323 },
  17026: { name: "Horthus", zone: "Orgrimmar", npc: 3323 },
  17028: { name: "Horthus", zone: "Orgrimmar", npc: 3323 },
  17029: { name: "Horthus", zone: "Orgrimmar", npc: 3323 },
  17030: { name: "Horthus", zone: "Orgrimmar", npc: 3323 },
  17031: { name: "Horthus", zone: "Orgrimmar", npc: 3323 },
  17032: { name: "Horthus", zone: "Orgrimmar", npc: 3323 },
  17034: { name: "Horthus", zone: "Orgrimmar", npc: 3323 },
  17035: { name: "Horthus", zone: "Orgrimmar", npc: 3323 },
  17036: { name: "Horthus", zone: "Orgrimmar", npc: 3323 },
  17037: { name: "Horthus", zone: "Orgrimmar", npc: 3323 },
  17038: { name: "Horthus", zone: "Orgrimmar", npc: 3323 },
  17062: { name: "Shankys", zone: "Orgrimmar", npc: 3333 },
  20754: { name: "Kania", zone: "Silithus", npc: 15419 },
  20755: { name: "Kania", zone: "Silithus", npc: 15419 },
  22250: { name: "Zeal'aya", zone: "Orgrimmar", npc: 3405 },
  215369: { name: "Borya", zone: "Orgrimmar", npc: 3364 }
});

// Zones strictly controlled by Alliance (no Horde vendor access).
export const ALLIANCE_ONLY_ZONES: ReadonlySet<string> = new Set([
  "Stormwind City",
  "Ironforge",
  "Darnassus",
  "Elwynn Forest",
  "Dun Morogh",
  "Teldrassil",
  "Loch Modan",
  "Westfall",
  "Redridge Mountains",
  "Darkshore",
  "Wetlands",
  "Duskwood",
  "Azuremyst Isle",
  "Bloodmyst Isle",
  "Deeprun Tram"
]);

// Known Alliance-only NPCs located in contested zones or WotLK/Stormwind-only mappings.
export const KNOWN_ALLIANCE_ONLY_NPCS: ReadonlySet<number> = new Set([
  4897,  // Helenia Olden (Theramore Isle, Dustwallow Marsh — Recipe: Dragonbreath Chili)
  7744,  // Innkeeper Thulfram (Aerie Peak, The Hinterlands - Rhapsody Malt)
  2381,  // Micha Yance (Southshore, Hillsbrad Foothills)
  2380,  // Nandar Branson (Southshore, Hillsbrad Foothills)
  3178,  // Stuart Fleming (Wetlands)
  1465,  // Drac Roughcut (Loch Modan)
  29491  // Karandonna (Stylish Black Shirt — Lisbeth Schneider in Stormwind only on Classic/Forever)
]);

// Limited-supply / respawn-timer vendor recipes (NOT always in stock when you visit the vendor).
// Includes all 37 tracked Rare Vendor Spawns so none leak into unlimited-stock Vendor Flips / Gold Goal / Queue.
export const LIMITED_STOCK_VENDOR_ITEMS: ReadonlySet<number> = new Set([
  // All 37 curated Horde & Neutral Rare Vendor Spawns
  16224, 16243, // Moonglade
  18656, 16050, 16046, 16042, 16043, 16041, 14526, 14468, 14481, // Everlook
  215369, 215370, 10317, 10314, 5772, 13478, 5642, 5643, // Orgrimmar
  18949, 16217, 13477, 9301, 10326, 10321, 10323, 10311, // Undercity
  14635, 18239, 12162, 12164, 13310, 10318, 6057, // Booty Bay
  14639, 14634, 6068, // Ratchet / Alterac / Freewind Post
  // Additional Classic limited-stock enchanting formulas
  6377,   // Formula: Enchant Boots - Minor Agility (limited stock 1)
  6342    // Formula: Enchant Chest - Minor Intellect (limited stock 1)
]);

export function isLimitedStockVendorItem(itemId: number | null | undefined): boolean {
  return Boolean(itemId && LIMITED_STOCK_VENDOR_ITEMS.has(Number(itemId)));
}

export function isLikelyAllianceOnlyVendor(
  npcId: number | null | undefined,
  vendorCount: number | null | undefined,
  itemId?: number | null
): boolean {
  // Curated Horde-accessible Gold Goal routes are verified Horde/neutral regardless of Shatari's representative NPC.
  if (itemId && GOLD_GOAL_VENDOR_ROUTES[itemId]) return false;
  const npc = Number(npcId);
  if (!Number.isSafeInteger(npc) || npc <= 0) return false;
  const count = Number(vendorCount) || 1;
  // Widely stocked multi-faction staples (10+ vendors across Azeroth) are accessible to Horde too.
  if (count >= 10) return false;
  if (KNOWN_ALLIANCE_ONLY_NPCS.has(npc)) return true;
  const zone = VENDOR_NPCS[npc]?.zone;
  return Boolean(zone && ALLIANCE_ONLY_ZONES.has(zone) && count <= 5);
}

export function vendorWaypoint(
  item: { id?: number; bkey?: string; sfx?: string; vendorNpc?: number | null } | null | undefined,
  catalog: VendorCatalog | null = null,
  route: VendorRoute | null = null
): WaypointInfo | null {
  if (item?.bkey || item?.sfx) return null;
  const itemId = item?.id;
  const npc = Number(
    route?.npc ||
      (itemId ? GOLD_GOAL_VENDOR_ROUTES[itemId]?.npc : undefined) ||
      item?.vendorNpc ||
      (itemId ? catalog?.[itemId]?.npc : undefined)
  );
  if (!Number.isSafeInteger(npc) || npc <= 0) return null;
  const location = VERIFIED_LOCATIONS[npc];
  if (location) {
    return {
      npc,
      ...location,
      command: `/way ${location.zone} ${location.x.toFixed(1)} ${location.y.toFixed(1)} ${location.name}`
    };
  }
  return {
    npc,
    name: VENDOR_NPCS[npc]?.name || null,
    zone: VENDOR_NPCS[npc]?.zone || null,
    command: null
  };
}

export function buildMultiWayMacro(waypoints: (WaypointInfo | null | undefined)[]): string {
  const seen = new Set<number>();
  const lines: string[] = [];
  for (const wp of waypoints) {
    if (!wp?.command || seen.has(wp.npc)) continue;
    seen.add(wp.npc);
    lines.push(wp.command);
  }
  return lines.join("\n");
}
