import { categoryOf } from "./opportunities.ts";
import type {
  AuctionatorParsed,
  AuctionScan,
  HouseKey,
  ItemCatalog,
  LookupItem
} from "./types.ts";

const HOUSES: readonly HouseKey[] = ["horde", "alliance", "neutral"];

function itemCategory(name: string, itemClass: unknown): string {
  const kind = String(itemClass || "").toLowerCase();
  if (["weapon", "armor", "2", "4"].includes(kind)) return "gear";
  if (["trade goods", "7"].includes(kind)) return "trade goods";
  if (["recipe", "9"].includes(kind)) return "recipes";
  if (["consumable", "0"].includes(kind)) return "consumables";
  if (["quest", "12"].includes(kind)) return "quest";
  if (["miscellaneous", "15"].includes(kind)) return "miscellaneous";
  return categoryOf(name);
}

export function buildItemLookup(
  scans: Partial<Record<HouseKey, AuctionScan | null>> = {},
  local: AuctionatorParsed | null = null,
  catalog: ItemCatalog | null = null
): LookupItem[] {
  const items = new Map<string, LookupItem>();

  for (const [rawId, rawName, rawCategory] of catalog?.items || []) {
    const id = Number(rawId);
    const name = String(rawName || "").trim();
    if (!Number.isSafeInteger(id) || id <= 0 || !name) continue;
    const kind = String(rawCategory || "").toLowerCase();
    items.set(`${id}::`, {
      key: `${id}::`,
      id,
      bkey: "",
      sfx: "",
      name,
      category: itemCategory(name, kind),
      icon: "",
      quality: 0,
      prices: {},
      local: null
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
        item = {
          key,
          id,
          bkey,
          sfx,
          name: `Item #${id}`,
          category: "supplies",
          icon: "",
          quality: 0,
          prices: {},
          local: null
        };
        items.set(key, item);
      }
      const name = String(row[field.name] || "").trim();
      if (name) {
        item.name = name;
        item.category = itemCategory(name, row[field.cls]);
      }
      if (!item.icon && field.icon !== undefined) item.icon = String(row[field.icon] || "");
      if (field.q !== undefined) item.quality = Number(row[field.q]) || item.quality;
      const floor = Number(row[field.minp]);
      if (!Number.isSafeInteger(floor) || floor <= 0) continue;
      const previous = item.prices[house];
      if (!previous || floor < previous.floor) {
        item.prices[house] = {
          floor,
          market: field.mkt === undefined ? 0 : Number(row[field.mkt]) || 0,
          qty: field.qty === undefined ? 0 : Math.max(0, Number(row[field.qty]) || 0),
          demand: field.sold_per_day === undefined ? 0 : Math.max(0, Number(row[field.sold_per_day]) || 0),
          ts: Number(scan.ts) || 0,
          change24: field.chg24 === undefined ? 0 : Number(row[field.chg24]) || 0
        };
      }
    }
  }

  for (const [rawId, observation] of local?.prices || []) {
    const id = Number(rawId);
    if (!Number.isSafeInteger(id) || id <= 0 || observation.day !== local!.latestDay) continue;
    const price = Number(observation.price);
    if (!Number.isSafeInteger(price) || price <= 0) continue;
    const key = `${id}::`;
    let item = items.get(key);
    if (!item) {
      item = {
        key,
        id,
        bkey: "",
        sfx: "",
        name: `Item #${id}`,
        category: "supplies",
        icon: "",
        quality: 0,
        prices: {},
        local: null
      };
      items.set(key, item);
    }
    item.local = {
      price,
      quantity: Math.max(0, Number(observation.quantity) || 0),
      day: observation.day
    };
  }

  return [...items.values()];
}

export function searchItemLookup(
  items: LookupItem[],
  query: string,
  sort: "relevance" | "horde" | "alliance" | "neutral" | "demand" = "relevance",
  direction: "asc" | "desc" = "asc"
): LookupItem[] {
  const term = String(query || "").trim().toLocaleLowerCase();
  const dir = direction === "desc" ? -1 : 1;
  const price = (item: LookupItem, house: HouseKey) => item.prices[house]?.floor ?? null;
  const demandOf = (item: LookupItem) =>
    item.prices.horde?.demand ?? item.prices.alliance?.demand ?? item.prices.neutral?.demand ?? 0;
  const isListed = (item: LookupItem) =>
    Boolean(item.prices.horde || item.prices.neutral || item.prices.alliance || item.local);

  // When search is empty, return the most actively traded listed EU PvP items so Lookup is immediately useful
  if (!term) {
    const listed = items.filter(i => !i.bkey && !i.sfx && (i.prices.horde || i.prices.neutral));
    return listed.sort((a, b) => {
      if (sort === "relevance" || sort === "demand") {
        const cmp = (demandOf(b) - demandOf(a)) * (sort === "demand" && direction === "asc" ? -1 : 1);
        return cmp || a.name.localeCompare(b.name);
      }
      const left = price(a, sort);
      const right = price(b, sort);
      if (left == null) return right == null ? a.name.localeCompare(b.name) : 1;
      if (right == null) return -1;
      return (left - right) * dir || demandOf(b) - demandOf(a);
    });
  }

  const tokens = term.split(/\s+/).filter(Boolean);

  const rank = (item: LookupItem) => {
    const name = item.name.toLocaleLowerCase();
    const idStr = String(item.id);
    if (idStr === term || name === term) return 0;
    if (name.startsWith(term)) return 1;
    if (name.includes(term)) return 2;
    if (tokens.length > 1 && tokens.every(t => name.includes(t))) return 3;
    if (idStr.includes(term)) return 4;
    return 5;
  };

  return items
    .filter(item => rank(item) < 5)
    .sort((a, b) => {
      if (sort === "relevance") {
        // Put listed items above unlisted catalog stubs within the same match tier,
        // and plain base items above suffix variants, then sort by demand!
        const rDiff = rank(a) - rank(b);
        if (rDiff !== 0) return rDiff;
        const listedDiff = (isListed(b) ? 1 : 0) - (isListed(a) ? 1 : 0);
        if (listedDiff !== 0) return listedDiff;
        const plainDiff = (!b.bkey && !b.sfx ? 1 : 0) - (!a.bkey && !a.sfx ? 1 : 0);
        if (plainDiff !== 0) return plainDiff;
        const demandDiff = demandOf(b) - demandOf(a);
        if (demandDiff !== 0) return demandDiff;
        return a.name.localeCompare(b.name) || a.id - b.id || a.key.localeCompare(b.key);
      }
      const left = sort === "demand" ? demandOf(a) : price(a, sort);
      const right = sort === "demand" ? demandOf(b) : price(b, sort);
      if (left == null) return right == null ? a.name.localeCompare(b.name) : 1;
      if (right == null) return -1;
      const cmp = (left - right) * dir;
      return cmp || rank(a) - rank(b) || a.name.localeCompare(b.name);
    });
}
