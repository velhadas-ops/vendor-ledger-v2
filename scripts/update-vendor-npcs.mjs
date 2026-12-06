import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = "https://everlookdb.com/downloads/npcs.json";
const input = process.argv[2];
const response = input ? await readFile(path.resolve(input), "utf8") : await (async () => {
  const result = await fetch(source);
  if (!result.ok) throw new Error(`NPC download failed: ${result.status}`);
  return result.text();
})();
const payload = JSON.parse(response);
if (!Array.isArray(payload.data) || payload.data.length < 1000) throw new Error("Unexpected NPC catalog format");

const vendorItems = JSON.parse(await readFile(path.join(root, "public", "vendor-items.json"), "utf8"));
const ids = new Set(Object.values(vendorItems).map(item => Number(item.npc)).filter(Number.isSafeInteger));
const names = new Map(payload.data.filter(npc => ids.has(Number(npc.id)) && npc.name).map(npc => [Number(npc.id), { name: npc.name, zone: npc.zone || null }]));
// NPCs absent from the Everlook export, checked against Forever Quest Log, Out of Games,
// WoW Forever KB, and Riverglades. These are names and zones, not verified waypoint pins.
const extras = {
  3482: { name: "Tari'qa", zone: "The Barrens" },
  216902: { name: "Wulmort Jinglepocket", zone: "Ironforge" },
  216924: { name: "Kaymard Copperpinch", zone: "Orgrimmar" },
  222687: { name: "Quartermaster Valdane", zone: "Feralas" },
  233428: { name: "Rune Broker", zone: "Durotar" },
  240607: { name: "Devon Woods", zone: "Eastern Plaguelands" },
  240654: { name: "Fizzlefuse", zone: null },
  242183: { name: "Abatha Rainwater", zone: "Eastern Plaguelands" }
};
for (const [id, npc] of Object.entries(extras)) if (ids.has(Number(id))) names.set(Number(id), npc);
const catalog = Object.fromEntries([...names].sort(([a], [b]) => a - b));
const output = `// Vendor NPC names from ${source}; waypoint coordinates are kept separately.\nexport const VENDOR_NPCS = Object.freeze(${JSON.stringify(catalog, null, 2)});\n`;
await writeFile(path.join(root, "src", "data", "vendor-npcs.js"), output);
const missing = [...ids].filter(id => !names.has(id)).sort((a, b) => a - b);
console.log(`Saved ${names.size}/${ids.size} vendor names. Missing NPC IDs: ${missing.join(", ") || "none"}.`);
