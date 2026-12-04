export const AH_CUT = 0.05;
export const FAST_SALE_MIN_DAILY = 50;
export const FAST_SALE_MIN_PROFIT = 500;
export const GOLD_GOAL_BATCH_LIMIT = 3;
export const GOLD_GOAL_MAX_ITEMS = 5;
export const GOLD_GOAL_MIN_DAILY = 5;
export const GOLD_GOAL_MIN_PROFIT = 1000;
export const GOLD_GOAL_VENDOR_ROUTES = Object.freeze({
  195: { name: "Lauren Newcomb", zone: "Undercity", npc: 4558 },
  13939: { name: "Gikkix", zone: "Tanaris", npc: 8137 },
  13945: { name: "Gikkix", zone: "Tanaris", npc: 8137 },
  13948: { name: "Sheendra Tallgrass", zone: "Feralas", npc: 8145 },
  16112: { name: "Balai Lok'Wein", zone: "Dustwallow Marsh", npc: 13476 },
  20754: { name: "Kania", zone: "Silithus", npc: 15419 },
  20755: { name: "Kania", zone: "Silithus", npc: 15419 }
});
export const FIRST_AID_BOOKS = [
  { id: 16084, name: "Expert First Aid - Under Wraps", icon: "inv_misc_book_08" },
  { id: 16112, name: "Manual: Heavy Silk Bandage", icon: "inv_misc_book_03" },
  { id: 16113, name: "Manual: Mageweave Bandage", icon: "inv_misc_book_03" },
  { id: 255729, name: "Manual: Major Healing Potion", icon: "" }
];

export function moneyParts(value) {
  const amount = Math.max(0, Math.round(Number(value) || 0));
  const gold = Math.floor(amount / 10000);
  const silver = Math.floor((amount % 10000) / 100);
  const copperPart = amount % 100;
  const parts = [];
  if (gold) parts.push({ kind: "gold", amount: gold, display: gold.toLocaleString() });
  if (silver || gold) parts.push({ kind: "silver", amount: silver, display: String(silver).padStart(gold ? 2 : 1, "0") });
  parts.push({ kind: "copper", amount: copperPart, display: String(copperPart).padStart(silver || gold ? 2 : 1, "0") });
  return parts;
}

export function copper(value) {
  return moneyParts(value).map(part => `${part.display}${part.kind[0]}`).join(" ");
}

export function categoryOf(name) {
  if (/^Expert First Aid - Under Wraps$/i.test(name)) return "manuals";
  if (/^manual:/i.test(name)) return "manuals";
  if (/^(recipe|pattern|plans|schematic|formula|design|technique):/i.test(name)) return "recipes";
  if (/\b(potion|elixir|flask|draught)\b/i.test(name)) return "potions";
  return "supplies";
}

export function buildFirstAidBooks(scan, vendors) {
  if (!Array.isArray(scan?.fields) || !Array.isArray(scan?.rows)) return [];
  const indexes = Object.fromEntries(scan.fields.map((field, index) => [field, index]));
  const rows = new Map();
  for (const row of scan.rows) {
    if (row[indexes.bkey] || row[indexes.sfx]) continue;
    rows.set(Number(row[indexes.id]), row);
  }
  return FIRST_AID_BOOKS.flatMap(book => {
    const vendor = vendors[book.id];
    if (!vendor) return [];
    const row = rows.get(book.id);
    const get = field => row?.[indexes[field]];
    const cost = Number(vendor.price);
    const floor = Number(get("minp")) || 0;
    const net = floor ? Math.floor(floor * 0.95) : 0;
    const profit = floor ? net - cost : null;
    const demand = Math.max(0, Number(get("sold_per_day")) || 0);
    return [{
      id: book.id, name: String(get("name") || book.name), category: "manuals", firstAid: true,
      cost, ah: floor, floor, net, profit, listed: floor > 0, source: scan.source || "api",
      roi: profit === null ? null : profit / cost, demand,
      potential: profit > 0 ? profit * demand : 0,
      qty: Number(get("qty")) || 0, auctions: Number(get("n")) || 0,
      market: Number(get("mkt")) || 0, saleRate: Number(get("sale_rate")) || 0,
      change24: Number(get("chg24")) || 0, quality: Number(get("q")) || 0,
      icon: String(get("icon") || book.icon),
      vendorNpc: Number(vendor.npc) || null, vendorCount: Number(vendor.npccount) || null
    }];
  });
}

export function buildOpportunities(scan, vendors, priceBasis = "minp") {
  if (!Array.isArray(scan?.fields) || !Array.isArray(scan?.rows)) throw new Error("Auction feed returned an unexpected format.");
  const indexes = Object.fromEntries(scan.fields.map((field, index) => [field, index]));
  for (const required of ["id", "name", "bkey", "sfx", "minp", "mkt", "qty", "sold_per_day"]) {
    if (!(required in indexes)) throw new Error(`Auction feed is missing ${required}.`);
  }
  const result = [];
  for (const row of scan.rows) {
    const id = Number(row[indexes.id]);
    const vendor = vendors[id];
    if (!vendor || row[indexes.bkey] || row[indexes.sfx]) continue;
    const cost = Number(vendor.price);
    const ah = Number(row[indexes[priceBasis]]);
    if (!Number.isFinite(cost) || cost <= 0 || !Number.isFinite(ah) || ah <= 0) continue;
    const net = Math.floor((ah * 95) / 100);
    const profit = net - cost;
    if (profit <= 0) continue;
    const demand = Math.max(0, Number(row[indexes.sold_per_day]) || 0);
    const name = String(row[indexes.name] || `Item ${id}`);
    result.push({
      id, name, category: categoryOf(name), cost, ah, net, profit,
      source: scan.source || "api",
      roi: profit / cost,
      demand,
      potential: profit * demand,
      qty: Number(row[indexes.qty]) || 0,
      auctions: Number(row[indexes.n]) || 0,
      market: Number(row[indexes.mkt]) || 0,
      floor: Number(row[indexes.minp]) || 0,
      saleRate: Number(row[indexes.sale_rate]) || 0,
      change24: Number(row[indexes.chg24]) || 0,
      quality: Number(row[indexes.q]) || 0,
      icon: String(row[indexes.icon] || ""),
      vendorNpc: Number(vendor.npc) || null,
      vendorCount: Number(vendor.npccount) || null
    });
  }
  return result;
}

export function filterAndSort(items, state) {
  const query = state.query.trim().toLowerCase();
  const minProfit = Math.max(0, Number(state.minProfit) || 0) * 10000;
  const minDemand = Math.max(0, Number(state.minDemand) || 0);
  const minRoi = Math.max(0, Number(state.minRoi) || 0);
  const maxCost = Number(state.maxCost) > 0 ? Number(state.maxCost) * 10000 : Infinity;
  const maxListings = Number(state.maxListings) > 0 ? Number(state.maxListings) : Infinity;
  const filtered = items.filter(item =>
    (state.category === "all" || item.category === state.category) &&
    (!query || item.name.toLowerCase().includes(query) || String(item.id).includes(query)) &&
    (state.includeLosses && minProfit === 0 || item.profit !== null && item.profit >= minProfit) &&
    (state.includeLosses && minRoi === 0 || item.roi !== null && item.roi * 100 >= minRoi) &&
    item.demand >= minDemand && item.cost <= maxCost && item.qty <= maxListings
  );
  const sortKey = ["name", "potential", "profit", "demand", "roi", "cost", "floor", "qty"].includes(state.sort) ? state.sort : "potential";
  const direction = state.direction === "asc" ? 1 : state.direction === "desc" ? -1 : ["name", "cost", "qty"].includes(sortKey) ? 1 : -1;
  filtered.sort((a, b) => {
    const left = a[sortKey];
    const right = b[sortKey];
    if (left == null) return right == null ? a.name.localeCompare(b.name) : 1;
    if (right == null) return -1;
    const compared = sortKey === "name" ? left.localeCompare(right) : left - right;
    return compared * direction || b.demand - a.demand || a.name.localeCompare(b.name);
  });
  return filtered;
}

export function tradePicks(items, filters = {}) {
  const query = String(filters.query || "").trim().toLowerCase();
  const category = filters.category || "all";
  const minSales = Math.max(FAST_SALE_MIN_DAILY, Number(filters.minSales) || 0);
  const minProfit = Math.max(FAST_SALE_MIN_PROFIT, (Number(filters.minProfit) || 0) * 10000);
  const maxCost = Number(filters.maxCost) > 0 ? Number(filters.maxCost) * 10000 : Infinity;
  const sort = ["demand", "profit", "potential"].includes(filters.sort) ? filters.sort : "demand";
  return items.filter(item => item.profit > 0 && item.demand > 0 &&
    (category === "all" || item.category === category) &&
    (!query || item.name.toLowerCase().includes(query) || String(item.id).includes(query)) &&
    item.demand >= minSales && item.profit >= minProfit && item.cost <= maxCost)
    .sort((a, b) => b[sort] - a[sort] || b.demand - a.demand || b.profit - a.profit || a.name.localeCompare(b.name));
}

export function planGoldGoal(items, { targetGold, budgetGold = "", batchLimit = GOLD_GOAL_BATCH_LIMIT } = {}) {
  const target = Math.max(0, Math.round((Number(targetGold) || 0) * 10000));
  const budget = budgetGold === "" || budgetGold == null ? Infinity : Math.max(0, Math.round((Number(budgetGold) || 0) * 10000));
  const limit = Math.max(1, Math.min(GOLD_GOAL_BATCH_LIMIT, Math.floor(Number(batchLimit) || GOLD_GOAL_BATCH_LIMIT)));
  const candidates = items.filter(item => GOLD_GOAL_VENDOR_ROUTES[item.id] &&
    item.demand >= GOLD_GOAL_MIN_DAILY && item.profit >= GOLD_GOAL_MIN_PROFIT &&
    item.cost > 0 && item.floor > 0)
    .sort((a, b) => b.profit * b.demand - a.profit * a.demand || b.profit - a.profit || b.demand - a.demand || a.name.localeCompare(b.name));
  const selected = candidates.slice(0, GOLD_GOAL_MAX_ITEMS);
  const maxProfit = selected.reduce((total, item) => total + item.profit * limit, 0);
  const empty = { target, budget, rows: [], spent: 0, profit: 0, maxProfit,
    shortfall: target, reached: false, candidateCount: candidates.length, batchLimit: limit };
  if (!target || !selected.length) return empty;

  const groups = size => {
    const result = [];
    const visit = (start, picked) => {
      if (picked.length === size) { result.push(picked); return; }
      for (let index = start; index <= candidates.length - (size - picked.length); index++) visit(index + 1, [...picked, candidates[index]]);
    };
    visit(0, []);
    return result;
  };
  const attemptFor = chosen => {
    const basket = chosen.map(item => ({ item, route: GOLD_GOAL_VENDOR_ROUTES[item.id], quantity: 1 }));
    let spent = basket.reduce((total, row) => total + row.item.cost, 0);
    if (spent > budget) return null;
    let profit = basket.reduce((total, row) => total + row.item.profit, 0);
    while (profit < target) {
      const next = basket.filter(row => row.quantity > 0 && row.quantity < limit && spent + row.item.cost <= budget)
        .sort((a, b) => b.item.profit - a.item.profit || b.item.demand - a.item.demand)[0];
      if (!next) break;
      next.quantity += 1;
      spent += next.item.cost;
      profit += next.item.profit;
    }
    const rows = basket.filter(row => row.quantity).map(({ item, route, quantity }) => ({
      item, route, quantity, spend: item.cost * quantity, profit: item.profit * quantity
    }));
    const attempt = { target, budget, rows, spent, profit, maxProfit,
      shortfall: Math.max(0, target - profit), reached: profit >= target,
      candidateCount: candidates.length, batchLimit: limit };
    return attempt;
  };
  const plannedSizes = candidates.length >= 4 ? [4, 5].filter(size => size <= candidates.length) : [candidates.length];
  let attempts = plannedSizes.flatMap(size => groups(size).map(attemptFor).filter(Boolean));
  if (!attempts.length) attempts = [3, 2, 1].filter(size => size <= candidates.length)
    .flatMap(size => groups(size).map(attemptFor).filter(Boolean));
  if (!attempts.length) return empty;
  attempts.sort((a, b) => Number(b.reached) - Number(a.reached) ||
    (a.reached ? Math.min(...b.rows.map(row => row.item.demand)) - Math.min(...a.rows.map(row => row.item.demand)) : b.profit - a.profit) ||
    b.rows.length - a.rows.length || a.spent - b.spent);
  return attempts[0];
}
