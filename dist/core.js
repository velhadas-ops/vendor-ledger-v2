export const AH_CUT = 0.05;
export const FAST_SALE_MIN_DAILY = 10;
export const FAST_SALE_MIN_PROFIT = 500;
export const FAST_SALE_MAX_STOCK_DAYS = 3;
export const GOLD_GOAL_BATCH_LIMIT = 3;
export const GOLD_GOAL_MAX_ITEMS = 5;
export const GOLD_GOAL_MAX_WAVES = 10;
export const GOLD_GOAL_MIN_DAILY = 5;
export const GOLD_GOAL_MIN_PROFIT = 1000;
export const GOLD_GOAL_MAX_STOCK_DAYS = 3;
export const GOLD_GOAL_VENDOR_ROUTES = Object.freeze({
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

export function stockCoverage(quantity, dailySales) {
  const qty = Number(quantity);
  const sales = Number(dailySales);
  return Number.isFinite(qty) && qty > 0 && Number.isFinite(sales) && sales > 0
    ? qty / sales : null;
}

export function speedLabel(days) {
  if (days === null || !Number.isFinite(days)) return "Speed unknown";
  if (days <= 1) return "Sells fast";
  if (days <= 3) return "Sells steadily";
  if (days <= 14) return "Sells slowly";
  return "Rarely sells";
}

export function stockSpeedFill(days) {
  if (days === null || !Number.isFinite(days) || days < 0) return 0;
  if (days <= 1) return Math.round(75 + (1 - days) * 25);
  if (days <= 3) return Math.round(45 + (3 - days) * 15);
  if (days <= 14) return Math.round(5 + (14 - days) * 40 / 11);
  return Math.max(3, Math.round(70 / days));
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
    if (!Number.isSafeInteger(cost) || cost <= 0) return [];
    const rawFloor = Number(get("minp"));
    const floor = Number.isSafeInteger(rawFloor) && rawFloor > 0 ? rawFloor : 0;
    const net = floor ? Math.floor(floor * 95 / 100) : 0;
    const profit = floor ? net - cost : null;
    const demand = Math.max(0, Number(get("sold_per_day")) || 0);
    return [{
      id: book.id, name: String(get("name") || book.name), category: "manuals", firstAid: true,
      cost, ah: floor, floor, net, profit, listed: floor > 0, source: scan.source || "api",
      roi: profit === null ? null : profit / cost, demand,
      potential: profit > 0 ? profit * demand : 0,
      qty: Number(get("qty")) || 0, stockQty: Number(get("stock_qty") ?? get("qty")) || 0,
      stockSource: String(get("stock_source") || (scan.source === "local" ? "local-peak" : "api")),
      stockDays: stockCoverage(get("stock_qty") ?? get("qty"), demand), auctions: Number(get("n")) || 0,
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
      stockQty: Number(row[indexes.stock_qty ?? indexes.qty]) || 0,
      stockSource: indexes.stock_source === undefined ? scan.source === "local" ? "local-peak" : "api" : String(row[indexes.stock_source] || "local-peak"),
      stockDays: stockCoverage(row[indexes.stock_qty ?? indexes.qty], demand),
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
  const maxStockDays = Number(state.maxStockDays) > 0 ? Number(state.maxStockDays) : Infinity;
  const filtered = items.filter(item =>
    (state.category === "all" || item.category === state.category) &&
    (!query || item.name.toLowerCase().includes(query) || String(item.id).includes(query)) &&
    (state.includeLosses && minProfit === 0 || item.profit !== null && item.profit >= minProfit) &&
    (state.includeLosses && minRoi === 0 || item.roi !== null && item.roi * 100 >= minRoi) &&
    item.demand >= minDemand && item.cost <= maxCost && item.qty <= maxListings &&
    (maxStockDays === Infinity || item.stockDays !== null && Number.isFinite(item.stockDays) && item.stockDays <= maxStockDays)
  );
  const sortKey = ["name", "potential", "profit", "demand", "roi", "cost", "floor", "qty", "stockDays"].includes(state.sort) ? state.sort : "potential";
  const direction = state.direction === "asc" ? 1 : state.direction === "desc" ? -1 : ["name", "cost", "qty", "stockDays"].includes(sortKey) ? 1 : -1;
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
  const maxStockDays = Math.min(FAST_SALE_MAX_STOCK_DAYS, Number(filters.maxStockDays) > 0 ? Number(filters.maxStockDays) : FAST_SALE_MAX_STOCK_DAYS);
  const sort = ["demand", "profit", "potential", "stockDays"].includes(filters.sort) ? filters.sort : "demand";
  return items.filter(item => item.profit > 0 && item.demand > 0 &&
    (category === "all" || item.category === category) &&
    (!query || item.name.toLowerCase().includes(query) || String(item.id).includes(query)) &&
    item.demand >= minSales && item.profit >= minProfit && item.cost <= maxCost &&
    item.stockDays !== null && Number.isFinite(item.stockDays) && item.stockDays <= maxStockDays)
    .sort((a, b) => (sort === "stockDays" ? a.stockDays - b.stockDays : b[sort] - a[sort]) || b.demand - a.demand || b.profit - a.profit || a.name.localeCompare(b.name));
}

export function buildReverseOpportunities(scan, sellbacks) {
  if (!Array.isArray(scan?.fields) || !Array.isArray(scan?.rows)) throw new Error("Auction feed returned an unexpected format.");
  const indexes = Object.fromEntries(scan.fields.map((field, index) => [field, index]));
  for (const required of ["id", "bkey", "sfx", "minp"]) {
    if (!(required in indexes)) throw new Error(`Auction feed is missing ${required}.`);
  }
  const values = sellbacks?.values || sellbacks;
  if (!values || typeof values !== "object") throw new Error("Vendor sellback catalog is unavailable.");
  const categories = { Armor: "gear", Weapon: "gear", Recipe: "recipes", "Trade Goods": "materials", Consumable: "consumables" };
  const result = [];
  for (const row of scan.rows) {
    if (row[indexes.bkey] || row[indexes.sfx]) continue;
    const id = Number(row[indexes.id]);
    const data = values[id];
    if (!Array.isArray(data)) continue;
    const [sell, catalogName, itemClass] = data;
    const ah = Number(row[indexes.minp]);
    if (!Number.isSafeInteger(ah) || ah <= 0 || !Number.isSafeInteger(sell) || sell <= ah) continue;
    const scanName = indexes.name === undefined ? "" : String(row[indexes.name] || "");
    const profit = sell - ah;
    result.push({
      id, name: scanName && !/^Item #\d+$/.test(scanName) ? scanName : catalogName || `Item #${id}`,
      category: categories[itemClass] || "other", itemClass, ah, sell, profit, roi: profit / ah,
      icon: indexes.icon === undefined ? "" : String(row[indexes.icon] || ""),
      quality: indexes.q === undefined ? 0 : Number(row[indexes.q]) || 0,
      qty: indexes.qty === undefined ? 0 : Number(row[indexes.qty]) || 0,
      source: scan.source || "api"
    });
  }
  return result;
}

export function filterReverseOpportunities(items, filters = {}) {
  const query = String(filters.query || "").trim().toLowerCase();
  const category = filters.category || "all";
  const minProfit = Math.max(1, Number(filters.minProfit) || 0);
  const minRoi = Math.max(0, Number(filters.minRoi) || 0);
  const maxCost = Number(filters.maxCost) > 0 ? Number(filters.maxCost) * 10000 : Infinity;
  const sort = ["profit", "roi", "ah", "sell", "name"].includes(filters.sort) ? filters.sort : "profit";
  const direction = filters.direction === "asc" ? 1 : -1;
  return items.filter(item => (category === "all" || item.category === category) &&
    (!query || item.name.toLowerCase().includes(query) || String(item.id).includes(query)) &&
    item.profit >= minProfit && item.roi * 100 >= minRoi && item.ah <= maxCost)
    .sort((a, b) => {
      const compared = sort === "name" ? a.name.localeCompare(b.name) : a[sort] - b[sort];
      return compared * direction || b.profit - a.profit || a.name.localeCompare(b.name);
    });
}

function planSingleGoal(items, { targetGold, budgetGold = "", batchLimit = GOLD_GOAL_BATCH_LIMIT } = {}) {
  const target = Math.max(0, Math.round((Number(targetGold) || 0) * 10000));
  const budget = budgetGold === "" || budgetGold == null ? Infinity : Math.max(0, Math.round((Number(budgetGold) || 0) * 10000));
  const limit = Math.max(1, Math.min(GOLD_GOAL_BATCH_LIMIT, Math.floor(Number(batchLimit) || GOLD_GOAL_BATCH_LIMIT)));
  const candidates = items.filter(item => GOLD_GOAL_VENDOR_ROUTES[item.id] &&
    item.demand >= GOLD_GOAL_MIN_DAILY && item.profit >= GOLD_GOAL_MIN_PROFIT &&
    item.stockDays !== null && Number.isFinite(item.stockDays) && item.stockDays <= GOLD_GOAL_MAX_STOCK_DAYS &&
    item.cost > 0 && item.cost <= budget && item.floor > 0)
    .sort((a, b) => b.profit * b.demand - a.profit * a.demand || b.profit - a.profit || b.demand - a.demand || a.name.localeCompare(b.name));
  const maxProfit = [...candidates].sort((a, b) => b.profit - a.profit)
    .slice(0, GOLD_GOAL_MAX_ITEMS).reduce((total, item) => total + item.profit * limit, 0);
  const empty = { target, budget, rows: [], spent: 0, profit: 0, maxProfit,
    shortfall: target, reached: false, candidateCount: candidates.length, batchLimit: limit };
  if (!target || !candidates.length) return empty;
  const bestSingleProfit = Math.max(...candidates.map(item => item.profit));
  // One route can contribute up to `limit` copies in a restrained wave.
  // Dividing by per-copy profit forced extra routes for goals a single
  // three-copy purchase could already cover.
  const minimumItems = Math.min(4, Math.max(1, Math.ceil(target / (bestSingleProfit * limit))));

  // Compare whole shopping lists. A greedy extra-copy pass kept choosing the
  // same high-demand items even when a smaller goal needed a different mix.
  const compare = (a, b) => {
    if (!b) return -1;
    if (a.reached !== b.reached) return a.reached ? -1 : 1;
    if (!a.reached) return b.profit - a.profit || a.spent - b.spent || a.effort - b.effort;
    return a.effort - b.effort || a.units - b.units || a.spent - b.spent ||
      a.profit - b.profit || a.rows.length - b.rows.length;
  };
  const search = sizes => {
    let best = null;
    const visit = (start, size, rows, spent, profit, effort, units) => {
      if (rows.length === size) {
        const attempt = { target, budget, rows: rows.map(({ item, quantity }) => ({
          item, route: GOLD_GOAL_VENDOR_ROUTES[item.id], quantity,
          spend: item.cost * quantity, profit: item.profit * quantity
        })), spent, profit, effort, units, maxProfit,
        shortfall: Math.max(0, target - profit), reached: profit >= target,
        candidateCount: candidates.length, batchLimit: limit };
        if (compare(attempt, best) < 0) best = attempt;
        return;
      }
      for (let index = start; index <= candidates.length - (size - rows.length); index++) {
        const item = candidates[index];
        for (let quantity = 1; quantity <= limit && spent + item.cost * quantity <= budget; quantity++) {
          visit(index + 1, size, [...rows, { item, quantity }],
            spent + item.cost * quantity, profit + item.profit * quantity,
            effort + quantity / item.demand, units + quantity);
        }
      }
    };
    for (const size of sizes) visit(0, size, [], 0, 0, 0, 0);
    return best;
  };
  return search([1, 2, 3, 4, 5].filter(size => size >= minimumItems && size <= candidates.length)) ||
    search([3, 2, 1].filter(size => size < minimumItems && size <= candidates.length)) || empty;
}

export function planGoldGoal(items, options = {}) {
  const first = planSingleGoal(items, options);
  const withOneWave = { ...first, waves: first.rows.length ? [{ rows: first.rows, profit: first.profit, spent: first.spent }] : [],
    rows: first.rows.map(row => ({ ...row, wave: 1 })) };
  if (!first.target || first.reached || !first.profit || options.budgetGold !== "" && options.budgetGold != null) return withOneWave;

  const waves = [];
  let remaining = first.target;
  let spent = 0;
  let profit = 0;
  for (let index = 0; index < GOLD_GOAL_MAX_WAVES && remaining > 0; index++) {
    const wave = index === 0 ? first : planSingleGoal(items, { ...options, targetGold: remaining / 10000 });
    if (!wave.profit) break;
    waves.push({ rows: wave.rows, profit: wave.profit, spent: wave.spent });
    spent += wave.spent;
    profit += wave.profit;
    remaining = Math.max(0, first.target - profit);
  }
  return { ...first, waves, rows: waves.flatMap((wave, index) => wave.rows.map(row => ({ ...row, wave: index + 1 }))),
    spent, profit, shortfall: remaining, reached: remaining === 0 };
}
