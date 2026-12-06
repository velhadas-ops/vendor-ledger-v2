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
  if (!scan) return new Map();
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
      quality: field.q === undefined || row[field.q] == null ? null : Number(row[field.q]),
      qty: Math.max(0, Number(row[field.qty]) || 0), demand: Math.max(0, Number(row[field.sold_per_day]) || 0),
      saleRate: field.sale_rate === undefined || row[field.sale_rate] == null ? null : Number(row[field.sale_rate])
    });
  }
  return prices;
}

export function buildCraftingDeals(recipeData, scan, house = "horde", itemCatalog = null) {
  if (!Array.isArray(recipeData?.recipes)) throw new Error("Recipe feed has an unexpected format.");
  if (!(house in CRAFTING_HOUSES)) throw new Error("Unknown crafting price source.");
  const prices = plainPrices(scan);
  const names = new Map((itemCatalog?.items || []).map(([id, name]) => [Number(id), String(name)]));
  const cutPercent = house === "neutral" ? 15 : 5;
  const deals = [];
  for (const recipe of recipeData.recipes) {
    if (!(recipe.profession in CRAFTING_PROFESSIONS)) continue;
    const productId = Number(recipe.product);
    const hasProduct = Number.isSafeInteger(productId) && productId > 0;
    const yieldQty = Number.isSafeInteger(Number(recipe.qty)) && Number(recipe.qty) > 0 ? Number(recipe.qty) : 1;
    const product = hasProduct ? prices.get(productId) : null;
    const materials = [];
    const unitsNeeded = new Map();
    let cost = 0;
    let complete = Array.isArray(recipe.reagents) && recipe.reagents.length > 0;
    for (const pair of Array.isArray(recipe.reagents) ? recipe.reagents : []) {
      const reagentId = Number(pair?.[0]);
      const quantity = Number(pair?.[1]);
      const listed = prices.get(reagentId);
      const totalNeeded = (unitsNeeded.get(reagentId) || 0) + quantity;
      if (!Number.isSafeInteger(reagentId) || reagentId <= 0 || !Number.isSafeInteger(quantity) || quantity <= 0) { complete = false; continue; }
      unitsNeeded.set(reagentId, totalNeeded);
      const available = !!listed && listed.qty >= totalNeeded && Number.isSafeInteger(listed.floor * quantity);
      if (!available) complete = false;
      const subtotal = available ? listed.floor * quantity : null;
      if (subtotal !== null) cost += subtotal;
      materials.push({ id: reagentId, name: listed?.name || names.get(reagentId) || `Item #${reagentId}`, icon: listed?.icon || "", quantity, unitPrice: available ? listed.floor : null, subtotal, listedQty: listed?.qty ?? 0, missingReason: !listed ? "No AH listing" : !available ? `Only ${listed.qty} listed` : "" });
    }
    if (!complete || !Number.isSafeInteger(cost) || cost <= 0) cost = null;
    const gross = product && Number.isSafeInteger(product.floor * yieldQty) ? product.floor * yieldQty : null;
    const net = gross === null ? null : Math.floor(gross * (100 - cutPercent) / 100);
    const profit = net === null || cost === null ? null : net - cost;
    const demand = product?.demand ?? null;
    const stockDays = product ? stockCoverage(product.qty, demand) : null;
    const cooldownHours = cooldownHoursFor(recipe);
    const cooldownDays = cooldownHours ? cooldownHours / 24 : null;
    const dailyPotential = profit === null || demand === null ? null : profit > 0 && demand > 0 ? Math.floor(profit * Math.min(demand / yieldQty, 3, cooldownDays ? 1 / cooldownDays : Infinity)) : 0;
    deals.push({
      id: hasProduct ? productId : Number(recipe.recipe) || Number(recipe.spell) || 0,
      productId: hasProduct ? productId : null,
      name: product?.name || (hasProduct ? names.get(productId) : null) || String(recipe.name || `Recipe #${recipe.recipe || recipe.spell || "?"}`),
      category: "crafted", icon: product?.icon || "", quality: product?.quality ?? null, recipeName: String(recipe.name || product?.name || "Unknown recipe"),
      recipeId: Number(recipe.recipe) || null, spell: Number(recipe.spell) || null,
      profession: recipe.profession, skill: Number.isFinite(Number(recipe.skill)) && recipe.skill !== null ? Number(recipe.skill) : null,
      taughtBy: Array.isArray(recipe.taught_by) ? recipe.taught_by.filter(id => Number.isSafeInteger(Number(id)) && Number(id) > 0).map(Number) : [],
      yieldQty, cooldownHours, cooldownDays, materials, cost, floor: product?.floor ?? null, gross, net, profit, roi: profit === null ? null : profit / cost,
      demand, saleRate: product && Number.isFinite(product.saleRate) ? product.saleRate : null,
      stockQty: product?.qty ?? null, stockSource: house === "local" ? "local-peak" : "online", stockDays, dailyPotential, cutPercent, house
    });
  }
  return deals;
}

export function filterCraftingDeals(deals, filters = {}) {
  const query = String(filters.query || "").trim().toLowerCase();
  const profession = filters.profession || "all";
  const minProfit = filters.minProfit === "" || filters.minProfit == null ? null : Number(filters.minProfit) * 10000;
  const minDaily = filters.minDaily === "" || filters.minDaily == null ? null : Number(filters.minDaily);
  const minSaleRate = Math.max(0, Number(filters.minSaleRate) || 0) / 100;
  const maxStockDays = Number(filters.maxStockDays) > 0 ? Number(filters.maxStockDays) : Infinity;
  const maxSkill = Number(filters.maxSkill) > 0 ? Number(filters.maxSkill) : Infinity;
  const source = filters.source || "all";
  const sort = ["dailyPotential", "profit", "roi", "demand", "stockDays", "cost", "floor", "name", "skill"].includes(filters.sort) ? filters.sort : "name";
  const direction = filters.direction === "asc" ? 1 : -1;
  return deals.filter(item =>
    (profession === "all" || item.profession === profession) &&
    (source === "all" || source === "trainer" && item.taughtBy.length === 0 || source === "item" && item.taughtBy.length > 0) &&
    (!query || `${item.name} ${item.recipeName} ${item.id} ${item.recipeId || ""} ${item.spell || ""} ${item.taughtBy.join(" ")} ${item.materials.map(material => `${material.name} ${material.id}`).join(" ")}`.toLowerCase().includes(query)) &&
    (minProfit === null || item.profit !== null && item.profit >= minProfit) &&
    (minDaily === null || item.demand !== null && item.demand >= minDaily) && (minSaleRate === 0 || item.saleRate !== null && item.saleRate >= minSaleRate) &&
    (maxStockDays === Infinity || item.stockDays !== null && item.stockDays <= maxStockDays) &&
    (maxSkill === Infinity || item.skill !== null && item.skill <= maxSkill)
  ).sort((a, b) => {
    if (query && sort === "name") {
      const relevance = item => {
        const names = [item.name, item.recipeName].map(name => name.toLowerCase());
        if (names.includes(query)) return 0;
        if (names.some(name => name.startsWith(query))) return 1;
        if (names.some(name => name.includes(query))) return 2;
        return 3;
      };
      const rankDifference = relevance(a) - relevance(b);
      if (rankDifference) return rankDifference;
    }
    const left = sort === "name" ? a.recipeName : a[sort];
    const right = sort === "name" ? b.recipeName : b[sort];
    if (left == null) return right == null ? 0 : 1;
    if (right == null) return -1;
    const compared = sort === "name" ? left.localeCompare(right) : left - right;
    return compared * direction || (b.demand ?? -1) - (a.demand ?? -1) || (b.profit ?? -Infinity) - (a.profit ?? -Infinity) || a.name.localeCompare(b.name) || (a.recipeId ?? 0) - (b.recipeId ?? 0);
  });
}
