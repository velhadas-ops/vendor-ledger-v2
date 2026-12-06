import { VENDOR_NPCS } from "../data/vendor-npcs.js";
import type { VendorCatalog, VendorRoute, WaypointInfo } from "./types.ts";

// Verified Horde / neutral vendor coordinates for WoW Forever (checked against Azeroth Wiki NPC maps).
export const VERIFIED_LOCATIONS: Readonly<Record<number, { name: string; zone: string; x: number; y: number }>> = Object.freeze({
  4558: { name: "Lauren Newcomb", zone: "Undercity", x: 63.8, y: 38.0 },
  3027: { name: "Naal Mistrunner", zone: "Thunder Bluff", x: 51.0, y: 52.3 },
  8137: { name: "Gikkix", zone: "Tanaris", x: 66.6, y: 22.1 },
  8145: { name: "Sheendra Tallgrass", zone: "Feralas", x: 74.5, y: 42.7 },
  13476: { name: "Balai Lok'Wein", zone: "Dustwallow Marsh", x: 36.5, y: 30.4 },
  15419: { name: "Kania", zone: "Silithus", x: 52.0, y: 39.7 },
  3364: { name: "Borya", zone: "Orgrimmar", x: 63.1, y: 51.4 }
});

export const GOLD_GOAL_VENDOR_ROUTES: Readonly<Record<number, VendorRoute>> = Object.freeze({
  85: { name: "Lauren Newcomb", zone: "Undercity", npc: 4558 },
  195: { name: "Lauren Newcomb", zone: "Undercity", npc: 4558 },
  210: { name: "Lauren Newcomb", zone: "Undercity", npc: 4558 },
  714: { name: "Lauren Newcomb", zone: "Undercity", npc: 4558 },
  6328: { name: "Naal Mistrunner", zone: "Thunder Bluff", npc: 3027 },
  13939: { name: "Gikkix", zone: "Tanaris", npc: 8137 },
  13945: { name: "Gikkix", zone: "Tanaris", npc: 8137 },
  13948: { name: "Sheendra Tallgrass", zone: "Feralas", npc: 8145 },
  16112: { name: "Balai Lok'Wein", zone: "Dustwallow Marsh", npc: 13476 },
  16113: { name: "Balai Lok'Wein", zone: "Dustwallow Marsh", npc: 13476 },
  20754: { name: "Kania", zone: "Silithus", npc: 15419 },
  20755: { name: "Kania", zone: "Silithus", npc: 15419 },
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
  7744,  // Innkeeper Thulfram (Aerie Peak, The Hinterlands - Rhapsody Malt)
  2381,  // Micha Yance (Southshore, Hillsbrad Foothills)
  2380,  // Nandar Branson (Southshore, Hillsbrad Foothills)
  3178,  // Stuart Fleming (Wetlands)
  1465,  // Drac Roughcut (Loch Modan)
  29491  // Karandonna (Stylish Black Shirt — Lisbeth Schneider in Stormwind only on Classic/Forever)
]);

// Limited-supply / respawn-timer vendor recipes (NOT always in stock when you visit the vendor).
export const LIMITED_STOCK_VENDOR_ITEMS: ReadonlySet<number> = new Set([
  215369, // Pattern: Invoker's Cord (Borya · Orgrimmar — limited stock / respawn timer in Forever)
  215370, // Pattern: Invoker's Mantle (limited stock / respawn timer in Forever)
  5643,   // Recipe: Great Rage Potion (limited stock 1-2)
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
