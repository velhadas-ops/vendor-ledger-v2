import { stockCoverage } from "./core.js";

export const CRAFTING_HOUSES = Object.freeze({ horde: "Horde", neutral: "Blackwater", alliance: "Alliance", local: "My Auctionator · Horde" });
export const CRAFTING_PROFESSIONS = Object.freeze({
  alchemy: "Alchemy", blacksmithing: "Blacksmithing", enchanting: "Enchanting", engineering: "Engineering",
  leatherworking: "Leatherworking", tailoring: "Tailoring", cooking: "Cooking", "first-aid": "First Aid"
});
const KNOWN_COOLDOWN_HOURS = Object.freeze({ 18560: 96, 17187: 48, 1317279: 48 });

function cooldownHoursFor(recipe) {
  if (KNOWN_COOLDOWN_HOURS[Number(recipe.spell)]) return KNOWN_COOLDOWN_HOURS[Number(recipe.spell)];
  if (/^Transmute: (Iron to Gold|Mithril to Truesilver)$/i.test(recipe.name || "")) return 1;
  if (/^Transmute: (Air to Fire|Earth to Life|Earth to Water|Fire to Earth|Life to Earth|Undeath to Water|Water to Air|Water to Undeath)$/i.test(recipe.name || "")) return 23;
  return null;
}

function plainPrices(scan) {
  if (!Array.isArray(scan?.fields) || !Array.isArray(scan?.rows)) throw new Error("Crafting auction scan has an unexpected format.");
  const field = Object.fromEntries(scan.fields.map((name, i) => [name, i]));
  for (const name of ["id", "bkey", "sfx", "minp", "qty", "sold_per_day"]) {
    if (!(name in field)) throw new Error(`Crafting auction scan is missing ${name}.`);
  }
  const prices = new Map();
  for (const row of scan.rows) {
    if (row[field.bkey] || row[field.sfx]) continue;
    const id = Number(row[field.id]);
    const floor = Number(row[field.minp]);
    if (!Number.isSafeInteger(id) || id <= 0 || !Number.isSafeInteger(floor) || floor <= 0) continue;
    const old = prices.get(id);
    if (old && old.floor <= floor) continue;
    prices.set(id, {
      id, floor, name: String(row[field.name] || `Item #${id}`), icon: String(row[field.icon] || ""),
      qty: Math.max(0, Number(row[field.qty]) || 0), demand: Math.max(0, Number(row[field.sold_per_day]) || 0),
      saleRate: field.sale_rate === undefined || row[field.sale_rate] == null ? null : Number(row[field.sale_rate])
    });
  }
  return prices;
}

export function buildCraftingDeals(recipeData, scan, house = "horde") {
  if (!Array.isArray(recipeData?.recipes)) throw new Error("Recipe feed has an unexpected format.");
  if (!(house in CRAFTING_HOUSES)) throw new Error("Unknown crafting price source.");
  const prices = plainPrices(scan);
  const cutPercent = house === "neutral" ? 15 : 5;
  const deals = [];
  for (const recipe of recipeData.recipes) {
    const productId = Number(recipe.product);
    const yieldQty = Number(recipe.qty);
    if (!Number.isSafeInteger(productId) || productId <= 0 || !Number.isSafeInteger(yieldQty) || yieldQty <= 0 || !Array.isArray(recipe.reagents) || !recipe.reagents.length) continue;
    const product = prices.get(productId);
    if (!product) continue;
    const materials = [];
    const unitsNeeded = new Map();
    let cost = 0;
    let complete = true;
    for (const pair of recipe.reagents) {
      const reagentId = Number(pair?.[0]);
      const quantity = Number(pair?.[1]);
      const listed = prices.get(reagentId);
      const totalNeeded = (unitsNeeded.get(reagentId) || 0) + quantity;
      if (!Number.isSafeInteger(quantity) || quantity <= 0 || !listed || listed.qty < totalNeeded || !Number.isSafeInteger(listed.floor * quantity)) { complete = false; break; }
      unitsNeeded.set(reagentId, totalNeeded);
      const subtotal = listed.floor * quantity;
      cost += subtotal;
      materials.push({ id: reagentId, name: listed.name, icon: listed.icon, quantity, unitPrice: listed.floor, subtotal, listedQty: listed.qty });
    }
    if (!complete || !Number.isSafeInteger(cost) || cost <= 0) continue;
    const gross = product.floor * yieldQty;
    if (!Number.isSafeInteger(gross)) continue;
    const net = Math.floor(gross * (100 - cutPercent) / 100);
    const profit = net - cost;
    const demand = product.demand;
    const stockDays = stockCoverage(product.qty, demand);
    const cooldownHours = cooldownHoursFor(recipe);
    const cooldownDays = cooldownHours ? cooldownHours / 24 : null;
    const dailyPotential = profit > 0 && demand > 0 ? Math.floor(profit * Math.min(demand / yieldQty, 3, cooldownDays ? 1 / cooldownDays : Infinity)) : 0;
    deals.push({
      id: productId, name: product.name, category: "crafted", icon: product.icon, recipeName: String(recipe.name || product.name),
      recipeId: Number(recipe.recipe) || null, spell: Number(recipe.spell) || null,
      profession: recipe.profession, skill: Number.isFinite(Number(recipe.skill)) && recipe.skill !== null ? Number(recipe.skill) : null,
      taughtBy: Array.isArray(recipe.taught_by) ? recipe.taught_by.filter(id => Number.isSafeInteger(Number(id)) && Number(id) > 0).map(Number) : [],
      yieldQty, cooldownHours, cooldownDays, materials, cost, floor: product.floor, gross, net, profit, roi: profit / cost,
      demand, saleRate: Number.isFinite(product.saleRate) ? product.saleRate : null,
      stockQty: product.qty, stockSource: house === "local" ? "local-peak" : "online", stockDays, dailyPotential, cutPercent, house
    });
  }
  return deals;
}

export function filterCraftingDeals(deals, filters = {}) {
  const query = String(filters.query || "").trim().toLowerCase();
  const profession = filters.profession || "all";
  const minProfit = Math.max(0, Number(filters.minProfit) || 0) * 10000;
  const minDaily = Math.max(0, Number(filters.minDaily) || 0);
  const minSaleRate = Math.max(0, Number(filters.minSaleRate) || 0) / 100;
  const maxStockDays = Number(filters.maxStockDays) > 0 ? Number(filters.maxStockDays) : Infinity;
  const maxSkill = Number(filters.maxSkill) > 0 ? Number(filters.maxSkill) : Infinity;
  const source = filters.source || "all";
  const sort = ["dailyPotential", "profit", "roi", "demand", "stockDays", "cost", "name", "skill"].includes(filters.sort) ? filters.sort : "dailyPotential";
  const direction = filters.direction === "asc" ? 1 : -1;
  return deals.filter(item =>
    (profession === "all" || item.profession === profession) &&
    (source === "all" || source === "trainer" && item.taughtBy.length === 0 || source === "item" && item.taughtBy.length > 0) &&
    (!query || `${item.name} ${item.recipeName} ${item.id} ${item.taughtBy.join(" ")}`.toLowerCase().includes(query)) &&
    item.profit >= minProfit && item.demand >= minDaily && (minSaleRate === 0 || item.saleRate !== null && item.saleRate >= minSaleRate) &&
    (maxStockDays === Infinity || item.stockDays !== null && item.stockDays <= maxStockDays) &&
    (maxSkill === Infinity || item.skill !== null && item.skill <= maxSkill)
  ).sort((a, b) => {
    const left = a[sort], right = b[sort];
    if (left == null) return right == null ? 0 : 1;
    if (right == null) return -1;
    const compared = sort === "name" ? left.localeCompare(right) : left - right;
    return compared * direction || b.demand - a.demand || b.profit - a.profit || a.name.localeCompare(b.name) || (a.recipeId ?? 0) - (b.recipeId ?? 0);
  });
}
