import { GOLD_GOAL_VENDOR_ROUTES } from "./core.js";
import { VENDOR_NPCS } from "./vendor-npcs.js";

// WoW Forever map coordinates, checked against Azeroth Wiki NPC pages.
const LOCATIONS = Object.freeze({
  4558: { name: "Lauren Newcomb", zone: "Undercity", x: 63.8, y: 38.0 },
  3027: { name: "Naal Mistrunner", zone: "Thunder Bluff", x: 51.0, y: 52.3 },
  8137: { name: "Gikkix", zone: "Tanaris", x: 66.6, y: 22.1 },
  8145: { name: "Sheendra Tallgrass", zone: "Feralas", x: 74.5, y: 42.7 },
  13476: { name: "Balai Lok'Wein", zone: "Dustwallow Marsh", x: 36.5, y: 30.4 },
  15419: { name: "Kania", zone: "Silithus", x: 52.0, y: 39.7 },
  3364: { name: "Borya", zone: "Orgrimmar", x: 63.1, y: 51.4 }
});

export function vendorWaypoint(item, catalog = null, route = null) {
  if (item?.bkey || item?.sfx) return null;
  const npc = Number(route?.npc || GOLD_GOAL_VENDOR_ROUTES[item?.id]?.npc || item?.vendorNpc || catalog?.[item?.id]?.npc);
  if (!Number.isSafeInteger(npc) || npc <= 0) return null;
  const location = LOCATIONS[npc];
  return location ? {
    npc, ...location,
    command: `/way ${location.zone} ${location.x.toFixed(1)} ${location.y.toFixed(1)} ${location.name}`
  } : { npc, name: VENDOR_NPCS[npc]?.name || null, zone: VENDOR_NPCS[npc]?.zone || null, command: null };
}
