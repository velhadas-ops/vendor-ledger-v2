import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { VENDOR_NPCS } from "../src/data/vendor-npcs.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(root, "addon", "VendorLedger");

const ZONE_MAP_IDS = {
  Orgrimmar: 1454,
  Undercity: 1458,
  "Thunder Bluff": 1456,
  Durotar: 1411,
  Mulgore: 1412,
  "Tirisfal Glades": 1420,
  "The Barrens": 1413,
  "Silverpine Forest": 1421,
  "Stranglethorn Vale": 1434,
  Tanaris: 1446,
  "Arathi Highlands": 1417,
  Ashenvale: 1440,
  Feralas: 1444,
  "Dustwallow Marsh": 1445,
  Silithus: 1451,
  Winterspring: 1452,
  Moonglade: 1450,
  "Alterac Mountains": 1416,
  "Thousand Needles": 1441
};

const ALLIANCE_ZONES = new Set([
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

const KNOWN_ALLIANCE_NPCS = new Set([4897, 7744, 2381, 2380, 3178, 1465, 29491]);
const LIMITED_IDS = new Set([
  16224, 16243,
  18656, 16050, 16046, 16042, 16043, 16041, 14526, 14468, 14481,
  215369, 215370, 10317, 10314, 5772, 13478, 5642, 5643,
  18949, 16217, 13477, 9301, 10326, 10321, 10323, 10311,
  14635, 18239, 12162, 12164, 13310, 10318, 6057,
  14639, 14634, 6068,
  6377, 6342
]);

const VERIFIED_LOCATIONS = {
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
};

const HORDE_ROUTE_OVERRIDES = {
  85: 4558,
  195: 4558,
  210: 4558,
  714: 4558,
  3771: 3368,
  3682: 2821,
  5486: 3482,
  5488: 3482,
  6328: 3027,
  6330: 3027,
  6892: 3556,
  9303: 5594,
  13939: 8137,
  13941: 2664,
  13945: 8137,
  13948: 8145,
  16112: 13476,
  16113: 13476,
  17020: 3323,
  17021: 3323,
  17026: 3323,
  17028: 3323,
  17029: 3323,
  17030: 3323,
  17031: 3323,
  17032: 3323,
  17034: 3323,
  17035: 3323,
  17036: 3323,
  17037: 3323,
  17038: 3323,
  17062: 3333,
  20754: 15419,
  20755: 15419,
  22250: 3405,
  215369: 3364
};

const RARE_SPAWNS = [
  // Moonglade
  { id: 16224, name: "Formula: Enchant Cloak - Superior Defense", prof: "Enchanting", cost: 20000, stock: "Limited (1)", npcId: 12022, vendor: "Lorelae Wintersong", zone: "Moonglade", hub: "Moonglade", x: 48.2, y: 40.1, minM: 45, maxM: 90 },
  { id: 16243, name: "Formula: Runed Arcanite Rod", prof: "Enchanting", cost: 22000, stock: "Limited (1)", npcId: 12022, vendor: "Lorelae Wintersong", zone: "Moonglade", hub: "Moonglade", x: 48.2, y: 40.1, minM: 45, maxM: 90 },
  // Everlook
  { id: 18656, name: "Schematic: Powerful Seaforium Charge", prof: "Engineering", cost: 16000, stock: "Limited (1)", npcId: 11185, vendor: "Xizzer Fizzbolt", zone: "Winterspring", hub: "Everlook", x: 60.8, y: 38.6, minM: 45, maxM: 90 },
  { id: 16050, name: "Schematic: Delicate Arcanite Converter", prof: "Engineering", cost: 20000, stock: "Limited (1)", npcId: 11185, vendor: "Xizzer Fizzbolt", zone: "Winterspring", hub: "Everlook", x: 60.8, y: 38.6, minM: 45, maxM: 90 },
  { id: 16046, name: "Schematic: Masterwork Target Dummy", prof: "Engineering", cost: 16000, stock: "Limited (1)", npcId: 11185, vendor: "Xizzer Fizzbolt", zone: "Winterspring", hub: "Everlook", x: 60.8, y: 38.6, minM: 45, maxM: 90 },
  { id: 16042, name: "Schematic: Thorium Widget", prof: "Engineering", cost: 12000, stock: "Limited (1)", npcId: 11185, vendor: "Xizzer Fizzbolt", zone: "Winterspring", hub: "Everlook", x: 60.8, y: 38.6, minM: 45, maxM: 90 },
  { id: 16043, name: "Schematic: Thorium Rifle", prof: "Engineering", cost: 12000, stock: "Limited (1)", npcId: 11185, vendor: "Xizzer Fizzbolt", zone: "Winterspring", hub: "Everlook", x: 60.8, y: 38.6, minM: 45, maxM: 90 },
  { id: 16041, name: "Schematic: Thorium Grenade", prof: "Engineering", cost: 12000, stock: "Limited (1)", npcId: 11185, vendor: "Xizzer Fizzbolt", zone: "Winterspring", hub: "Everlook", x: 60.8, y: 38.6, minM: 45, maxM: 90 },
  { id: 14526, name: "Pattern: Mooncloth", prof: "Tailoring", cost: 20000, stock: "Limited (1)", npcId: 11189, vendor: "Qia", zone: "Winterspring", hub: "Everlook", x: 61.2, y: 37.2, minM: 45, maxM: 90 },
  { id: 14468, name: "Pattern: Runecloth Bag", prof: "Tailoring", cost: 12000, stock: "Limited (1)", npcId: 11189, vendor: "Qia", zone: "Winterspring", hub: "Everlook", x: 61.2, y: 37.2, minM: 45, maxM: 90 },
  { id: 14481, name: "Pattern: Runecloth Gloves", prof: "Tailoring", cost: 16000, stock: "Limited (1)", npcId: 11189, vendor: "Qia", zone: "Winterspring", hub: "Everlook", x: 61.2, y: 37.2, minM: 45, maxM: 90 },
  // Orgrimmar
  { id: 215369, name: "Pattern: Invoker's Cord", prof: "Tailoring", cost: 736, stock: "Limited (1)", npcId: 3364, vendor: "Borya", zone: "Orgrimmar", hub: "Orgrimmar", x: 63.1, y: 51.4, minM: 30, maxM: 60 },
  { id: 215370, name: "Pattern: Invoker's Mantle", prof: "Tailoring", cost: 700, stock: "Limited (1)", npcId: 3364, vendor: "Borya", zone: "Orgrimmar", hub: "Orgrimmar", x: 63.1, y: 51.4, minM: 30, maxM: 60 },
  { id: 10317, name: "Pattern: Pink Mageweave Shirt", prof: "Tailoring", cost: 4000, stock: "Limited (1)", npcId: 3364, vendor: "Borya", zone: "Orgrimmar", hub: "Orgrimmar", x: 63.1, y: 51.4, minM: 30, maxM: 60 },
  { id: 10314, name: "Pattern: Lavender Mageweave Shirt", prof: "Tailoring", cost: 4000, stock: "Limited (1)", npcId: 3364, vendor: "Borya", zone: "Orgrimmar", hub: "Orgrimmar", x: 63.1, y: 51.4, minM: 30, maxM: 60 },
  { id: 5772, name: "Pattern: Red Woolen Bag", prof: "Tailoring", cost: 500, stock: "Limited (1)", npcId: 3364, vendor: "Borya", zone: "Orgrimmar", hub: "Orgrimmar", x: 63.1, y: 51.4, minM: 30, maxM: 60 },
  { id: 13478, name: "Recipe: Elixir of Superior Defense", prof: "Alchemy", cost: 13000, stock: "Limited (1)", npcId: 3348, vendor: "Kor'geld", zone: "Orgrimmar", hub: "Orgrimmar", x: 56.1, y: 34.1, minM: 30, maxM: 60 },
  { id: 5642, name: "Recipe: Free Action Potion", prof: "Alchemy", cost: 1800, stock: "Limited (1)", npcId: 3348, vendor: "Kor'geld", zone: "Orgrimmar", hub: "Orgrimmar", x: 56.1, y: 34.1, minM: 30, maxM: 60 },
  { id: 5643, name: "Recipe: Great Rage Potion", prof: "Alchemy", cost: 2000, stock: "Limited (1-2)", npcId: 3335, vendor: "Hagrus", zone: "Orgrimmar", hub: "Orgrimmar", x: 46.0, y: 45.9, minM: 30, maxM: 60 },
  // Undercity
  { id: 18949, name: "Pattern: Barbaric Bracers", prof: "Leatherworking", cost: 2000, stock: "Limited (1)", npcId: 4589, vendor: "Joseph Moore", zone: "Undercity", hub: "Undercity", x: 70.1, y: 58.5, minM: 30, maxM: 60 },
  { id: 16217, name: "Formula: Enchant Shield - Greater Stamina", prof: "Enchanting", cost: 12000, stock: "Limited (1)", npcId: 4561, vendor: "Daniel Bartlett", zone: "Undercity", hub: "Undercity", x: 64.1, y: 37.4, minM: 30, maxM: 60 },
  { id: 13477, name: "Recipe: Superior Mana Potion", prof: "Alchemy", cost: 12000, stock: "Limited (1)", npcId: 4610, vendor: "Algernon", zone: "Undercity", hub: "Undercity", x: 51.7, y: 74.7, minM: 30, maxM: 60 },
  { id: 9301, name: "Recipe: Elixir of Shadow Power", prof: "Alchemy", cost: 10000, stock: "Limited (1)", npcId: 4610, vendor: "Algernon", zone: "Undercity", hub: "Undercity", x: 51.7, y: 74.7, minM: 30, maxM: 60 },
  { id: 10326, name: "Pattern: Tuxedo Jacket", prof: "Tailoring", cost: 5000, stock: "Limited (1)", npcId: 4577, vendor: "Millie Gregorian", zone: "Undercity", hub: "Undercity", x: 70.6, y: 29.6, minM: 30, maxM: 60 },
  { id: 10321, name: "Pattern: Tuxedo Shirt", prof: "Tailoring", cost: 4500, stock: "Limited (1)", npcId: 4577, vendor: "Millie Gregorian", zone: "Undercity", hub: "Undercity", x: 70.6, y: 29.6, minM: 30, maxM: 60 },
  { id: 10323, name: "Pattern: Tuxedo Pants", prof: "Tailoring", cost: 4500, stock: "Limited (1)", npcId: 4577, vendor: "Millie Gregorian", zone: "Undercity", hub: "Undercity", x: 70.6, y: 29.6, minM: 30, maxM: 60 },
  { id: 10311, name: "Pattern: Orange Martial Shirt", prof: "Tailoring", cost: 3000, stock: "Limited (1)", npcId: 4577, vendor: "Millie Gregorian", zone: "Undercity", hub: "Undercity", x: 70.6, y: 29.6, minM: 30, maxM: 60 },
  // Booty Bay
  { id: 14635, name: "Pattern: Gem-studded Leather Belt", prof: "Leatherworking", cost: 3000, stock: "Limited (1)", npcId: 2679, vendor: "Rikqiz", zone: "Stranglethorn Vale", hub: "Booty Bay", x: 28.5, y: 76.0, minM: 45, maxM: 90 },
  { id: 18239, name: "Pattern: Shadowskin Gloves", prof: "Leatherworking", cost: 3500, stock: "Limited (1)", npcId: 2679, vendor: "Rikqiz", zone: "Stranglethorn Vale", hub: "Booty Bay", x: 28.5, y: 76.0, minM: 45, maxM: 90 },
  { id: 12162, name: "Plans: Hardened Iron Shortsword", prof: "Blacksmithing", cost: 3000, stock: "Limited (1)", npcId: 2843, vendor: "Jutak", zone: "Stranglethorn Vale", hub: "Booty Bay", x: 27.5, y: 77.5, minM: 45, maxM: 90 },
  { id: 12164, name: "Plans: Massive Iron Axe", prof: "Blacksmithing", cost: 4400, stock: "Limited (1)", npcId: 2843, vendor: "Jutak", zone: "Stranglethorn Vale", hub: "Booty Bay", x: 27.5, y: 77.5, minM: 45, maxM: 90 },
  { id: 13310, name: "Schematic: Accurate Scope", prof: "Engineering", cost: 2000, stock: "Limited (1)", npcId: 2688, vendor: "Mazk Snipeshot", zone: "Stranglethorn Vale", hub: "Booty Bay", x: 28.5, y: 75.1, minM: 45, maxM: 90 },
  { id: 10318, name: "Pattern: Admiral's Hat", prof: "Tailoring", cost: 7000, stock: "Limited (1)", npcId: 2672, vendor: "Cowardly Crosby", zone: "Stranglethorn Vale", hub: "Booty Bay", x: 27.0, y: 82.5, minM: 45, maxM: 90 },
  { id: 6057, name: "Recipe: Nature Protection Potion", prof: "Alchemy", cost: 2000, stock: "Limited (1)", npcId: 2848, vendor: "Glyx Brewright", zone: "Stranglethorn Vale", hub: "Booty Bay", x: 28.1, y: 78.1, minM: 45, maxM: 90 },
  // Other
  { id: 14639, name: "Schematic: Minor Recombobulator", prof: "Engineering", cost: 1500, stock: "Limited (1)", npcId: 3495, vendor: "Gagsprocket", zone: "The Barrens", hub: "Other", x: 62.4, y: 37.6, minM: 45, maxM: 90 },
  { id: 14634, name: "Recipe: Frost Oil", prof: "Alchemy", cost: 2500, stock: "Limited (1)", npcId: 2480, vendor: "Bro'kin", zone: "Alterac Mountains", hub: "Other", x: 38.3, y: 38.8, minM: 45, maxM: 90 },
  { id: 6068, name: "Recipe: Shadow Oil", prof: "Alchemy", cost: 1500, stock: "Limited (1)", npcId: 4083, vendor: "Montarr", zone: "Thousand Needles", hub: "Other", x: 45.2, y: 50.7, minM: 45, maxM: 90 }
];

const COOLDOWNS = [
  { key: "mooncloth", name: "Mooncloth", prof: "Tailoring", hours: 96, spellId: 18560, productId: 14342, mats: [[14256, 2]] },
  { key: "salt", name: "Refined Deeprock Salt", prof: "Leatherworking", hours: 72, spellId: 19566, productId: 15409, mats: [[8150, 1]] },
  { key: "arcanite", name: "Transmute: Arcanite", prof: "Alchemy", hours: 48, spellId: 17187, productId: 12360, mats: [[12359, 1], [12363, 1]] },
  { key: "legionite", name: "Transmute: Legionite", prof: "Alchemy", hours: 48, spellId: 1317279, productId: 251290, mats: [[251291, 1], [248819, 1]] },
  { key: "undeath_water", name: "Transmute: Undeath to Water", prof: "Alchemy", hours: 23, spellId: 17563, productId: 7080, mats: [[12808, 1]] },
  { key: "earth_water", name: "Transmute: Earth to Water", prof: "Alchemy", hours: 23, spellId: 17561, productId: 7080, mats: [[7076, 1]] },
  { key: "fire_earth", name: "Transmute: Fire to Earth", prof: "Alchemy", hours: 23, spellId: 17560, productId: 7076, mats: [[7078, 1]] },
  { key: "water_air", name: "Transmute: Water to Air", prof: "Alchemy", hours: 23, spellId: 17562, productId: 7082, mats: [[7080, 1]] },
  { key: "air_fire", name: "Transmute: Air to Fire", prof: "Alchemy", hours: 23, spellId: 17559, productId: 7078, mats: [[7082, 1]] }
];

function luaStr(s) {
  return `"${String(s ?? "").replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\r?\n/g, " ")}"`;
}

async function main() {
  const vendorsJson = JSON.parse(await readFile(path.join(root, "public", "vendor-items.json"), "utf8"));
  const catalogJson = JSON.parse(await readFile(path.join(root, "public", "item-catalog.json"), "utf8"));
  const sellbacksJson = JSON.parse(await readFile(path.join(root, "public", "vendor-sell-values.json"), "utf8"));

  const itemNames = new Map((catalogJson.items || []).map(r => [Number(r[0]), String(r[1])]));
  const sellbackValues = sellbacksJson.values || {};

  const vendorEntries = [];
  for (const [idStr, v] of Object.entries(vendorsJson)) {
    const id = Number(idStr);
    if (!Number.isSafeInteger(id) || id <= 0) continue;
    const price = Number(v.price);
    if (!Number.isSafeInteger(price) || price <= 0) continue;
    // Skip corrupted buy <= sellback entries
    const sb = Number(sellbackValues[id]?.[0] || 0);
    if (sb > 0 && price <= sb) continue;

    const overrideNpc = HORDE_ROUTE_OVERRIDES[id];
    const npcId = overrideNpc || Number(v.npc) || 0;
    const count = Number(v.npccount) || 1;
    const npcInfo = VERIFIED_LOCATIONS[npcId] || VENDOR_NPCS[npcId] || null;
    const zone = npcInfo?.zone || "";

    // Filter out Alliance-only vendors (keep curated Horde overrides & multi-faction staples)
    if (!overrideNpc) {
      if (KNOWN_ALLIANCE_NPCS.has(npcId)) continue;
      if (zone && ALLIANCE_ZONES.has(zone) && count <= 5) continue;
    }

    const name = itemNames.get(id) || `Item #${id}`;
    const verified = VERIFIED_LOCATIONS[npcId] || null;
    // Multi-vendor staples (6+ vendors) whose representative NPC happens to be in an Alliance city
    // are still sold by Horde vendors — never display "Stormwind City / Ironforge / Darnassus" to Horde!
    const isAllianceCityStub = !verified && zone && ALLIANCE_ZONES.has(zone);
    const resolvedZone = isAllianceCityStub ? "" : (verified?.zone || zone);
    const resolvedVendor = isAllianceCityStub
      ? "Horde Vendor (Multi-city)"
      : (verified?.name || npcInfo?.name || `NPC #${npcId}`);
    vendorEntries.push({
      id,
      name,
      price,
      npcId: isAllianceCityStub ? 0 : npcId,
      vendor: resolvedVendor,
      zone: resolvedZone,
      x: verified?.x ?? null,
      y: verified?.y ?? null,
      mapId: ZONE_MAP_IDS[resolvedZone] ?? null,
      limited: LIMITED_IDS.has(id)
    });
  }
  vendorEntries.sort((a, b) => a.id - b.id);

  const lines = [
    "-- Auto-generated by scripts/build-addon-data.mjs from Vendor Ledger v2 catalogs.",
    "local _, ns = ...",
    "ns.Data = ns.Data or {}",
    "",
    "ns.Data.ZoneMapIDs = {"
  ];
  for (const [z, mid] of Object.entries(ZONE_MAP_IDS)) {
    lines.push(`  [${luaStr(z)}] = ${mid},`);
  }
  lines.push("}", "");

  lines.push("ns.Data.RareSpawns = {");
  for (const r of RARE_SPAWNS) {
    const mid = ZONE_MAP_IDS[r.zone] || 0;
    lines.push(
      `  { id = ${r.id}, name = ${luaStr(r.name)}, prof = ${luaStr(r.prof)}, cost = ${r.cost}, stock = ${luaStr(r.stock)}, npcId = ${r.npcId}, vendor = ${luaStr(r.vendor)}, zone = ${luaStr(r.zone)}, hub = ${luaStr(r.hub)}, x = ${r.x}, y = ${r.y}, mapId = ${mid}, minM = ${r.minM}, maxM = ${r.maxM} },`
    );
  }
  lines.push("}", "");

  lines.push("ns.Data.RareSpawnsById = {}");
  lines.push("ns.Data.RareSpawnsByNpc = {}");
  lines.push("for _, r in ipairs(ns.Data.RareSpawns) do");
  lines.push("  ns.Data.RareSpawnsById[r.id] = r");
  lines.push("  ns.Data.RareSpawnsByNpc[r.npcId] = ns.Data.RareSpawnsByNpc[r.npcId] or {}");
  lines.push("  table.insert(ns.Data.RareSpawnsByNpc[r.npcId], r)");
  lines.push("end", "");

  lines.push("ns.Data.Cooldowns = {");
  for (const c of COOLDOWNS) {
    const matsLua = c.mats.map(([mid, qty]) => `{ ${mid}, ${qty} }`).join(", ");
    lines.push(
      `  { key = ${luaStr(c.key)}, name = ${luaStr(c.name)}, prof = ${luaStr(c.prof)}, hours = ${c.hours}, spellId = ${c.spellId}, productId = ${c.productId}, mats = { ${matsLua} } },`
    );
  }
  lines.push("}", "");

  lines.push("ns.Data.Vendors = {");
  for (const v of vendorEntries) {
    const coords = v.x != null && v.y != null ? `, x = ${v.x}, y = ${v.y}` : "";
    const mapPart = v.mapId ? `, mapId = ${v.mapId}` : "";
    const limPart = v.limited ? ", limited = true" : "";
    lines.push(
      `  [${v.id}] = { name = ${luaStr(v.name)}, price = ${v.price}, npcId = ${v.npcId}, vendor = ${luaStr(v.vendor)}, zone = ${luaStr(v.zone)}${coords}${mapPart}${limPart} },`
    );
  }
  lines.push("}", "");

  await mkdir(outDir, { recursive: true });
  await writeFile(path.join(outDir, "Data.lua"), lines.join("\n"), "utf8");
  console.log(`Generated addon/VendorLedger/Data.lua (${RARE_SPAWNS.length} rare spawns, ${vendorEntries.length} Horde vendor items, ${COOLDOWNS.length} cooldowns).`);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
