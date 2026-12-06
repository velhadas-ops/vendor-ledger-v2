import { writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const base = "https://gblaku.github.io/wow-forever-kb/api/";
const fetchJSON = async name => {
  const response = await fetch(`${base}${name}`);
  if (!response.ok) throw new Error(`${name} returned HTTP ${response.status}`);
  return response.json();
};

const [meta, items] = await Promise.all([fetchJSON("meta.json"), fetchJSON("items.json")]);
if (meta.game !== "World of Warcraft: Forever" || !Array.isArray(items) || items.length < 20000) {
  throw new Error("Unexpected WoW Forever sellback catalog.");
}
const values = Object.create(null);
for (const item of items) {
  if (item.hidden !== 0 || item.estimated !== 0 ||
      !Number.isSafeInteger(item.id) || item.id <= 0 ||
      !Number.isSafeInteger(item.sell_price_copper) || item.sell_price_copper <= 0 ||
      !item.name || !item.item_class) continue;
  values[item.id] = [item.sell_price_copper, item.name, item.item_class];
}
if (Object.keys(values).length < 8000) throw new Error("Too few verified sellback values; update cancelled.");
const target = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../public/vendor-sell-values.json");
await writeFile(target, JSON.stringify({
  source: "https://gblaku.github.io/wow-forever-kb/api/items.json",
  generated: meta.generated_utc,
  clientBuild: meta.client_build,
  values
}));
console.log(`Updated ${Object.keys(values).length} WoW Forever vendor sellback values from build ${meta.client_build}.`);
