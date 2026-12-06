import { categoryOf } from "./core.js";

const HOUSES = ["horde", "alliance", "neutral"];

function itemCategory(name, itemClass) {
  const kind = String(itemClass || "").toLowerCase();
  if (["weapon", "armor", "2", "4"].includes(kind)) return "gear";
  if (["trade goods", "7"].includes(kind)) return "trade goods";
  if (["recipe", "9"].includes(kind)) return "recipes";
  if (["consumable", "0"].includes(kind)) return "consumables";
  if (["quest", "12"].includes(kind)) return "quest";
  if (["miscellaneous", "15"].includes(kind)) return "miscellaneous";
  return categoryOf(name);
}

export function buildItemLookup(scans = {}, local = null, catalog = null) {
  const items = new Map();
  for (const [rawId, rawName, rawCategory] of catalog?.items || []) {
    const id = Number(rawId);
    const name = String(rawName || "").trim();
    if (!Number.isSafeInteger(id) || id <= 0 || !name) continue;
    const kind = String(rawCategory || "").toLowerCase();
    items.set(`${id}::`, {
      key: `${id}::`, id, bkey: "", sfx: "", name,
      category: itemCategory(name, kind),
      icon: "", quality: 0, prices: {}, local: null
    });
  }
  for (const house of HOUSES) {
    const scan = scans[house];
    if (!Array.isArray(scan?.fields) || !Array.isArray(scan?.rows)) continue;
    const field = Object.fromEntries(scan.fields.map((name, index) => [name, index]));
    if (field.id === undefined || field.name === undefined || field.minp === undefined) continue;
    for (const row of scan.rows) {
      const id = Number(row[field.id]);
      if (!Number.isSafeInteger(id) || id <= 0) continue;
      const bkey = String(row[field.bkey] ?? "");
      const sfx = String(row[field.sfx] ?? "");
      const key = `${id}:${bkey}:${sfx}`;
      let item = items.get(key);
      if (!item) {
        item = { key, id, bkey, sfx, name: `Item #${id}`, category: "supplies", icon: "", quality: 0, prices: {}, local: null };
        items.set(key, item);
      }
      const name = String(row[field.name] || "").trim();
      if (name) {
        item.name = name;
        item.category = itemCategory(name, row[field.cls]);
      }
      if (!item.icon) item.icon = String(row[field.icon] || "");
      item.quality = Number(row[field.q]) || item.quality;
      const floor = Number(row[field.minp]);
      if (!Number.isSafeInteger(floor) || floor <= 0) continue;
      const previous = item.prices[house];
      if (!previous || floor < previous.floor) item.prices[house] = {
        floor,
        market: Number(row[field.mkt]) || 0,
        qty: Math.max(0, Number(row[field.qty]) || 0),
        demand: Math.max(0, Number(row[field.sold_per_day]) || 0),
        ts: Number(scan.ts) || 0
      };
    }
  }
  for (const [rawId, observation] of local?.prices || []) {
    const id = Number(rawId);
    if (!Number.isSafeInteger(id) || id <= 0 || observation.day !== local.latestDay) continue;
    const price = Number(observation.price);
    if (!Number.isSafeInteger(price) || price <= 0) continue;
    const key = `${id}::`;
    let item = items.get(key);
    if (!item) {
      item = { key, id, bkey: "", sfx: "", name: `Item #${id}`, category: "supplies", icon: "", quality: 0, prices: {}, local: null };
      items.set(key, item);
    }
    item.local = { price, quantity: Math.max(0, Number(observation.quantity) || 0), day: observation.day };
  }
  return [...items.values()];
}

export function searchItemLookup(items, query, sort = "relevance") {
  const term = String(query || "").trim().toLocaleLowerCase();
  if (!term) return [];
  const rank = item => {
    const name = item.name.toLocaleLowerCase();
    if (String(item.id) === term || name === term) return 0;
    if (name.startsWith(term)) return 1;
    if (name.includes(term)) return 2;
    if (String(item.id).includes(term)) return 3;
    return 4;
  };
  const price = (item, house) => item.prices[house]?.floor ?? Infinity;
  return items.filter(item => rank(item) < 4).sort((a, b) => {
    const relevance = rank(a) - rank(b);
    if (relevance) return relevance;
    const priceOrder = ["horde", "alliance", "neutral"].includes(sort) ? price(a, sort) - price(b, sort) : 0;
    return priceOrder || a.name.localeCompare(b.name) || a.id - b.id || a.key.localeCompare(b.key);
  });
}
