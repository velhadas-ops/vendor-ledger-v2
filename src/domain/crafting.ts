import { getDurotarFavorInfo } from "./durotarSupply.ts";
import type { ItemHistorySummary } from "./history.ts";
import { classicAhDeposit24h, copper, detectPriceAnomaly, effectiveVendorCost, stockCoverage } from "./money.ts";
import { isLikelyAllianceOnlyVendor } from "./vendorWaypoints.ts";
import type {
  AuctionScan,
  CraftingDeal,
  CraftingHouseKey,
  CraftingMaterial,
  CraftingProfession,
  CraftingRecipeFeed,
  CraftingRecipeRaw,
  HouseKey,
  ItemCatalog,
  SellbackCatalog,
  VendorCatalog
} from "./types.ts";

export const CRAFTING_HOUSES: Readonly<Record<CraftingHouseKey, string>> = Object.freeze({
  horde: "Horde",
  neutral: "Blackwater",
  alliance: "Alliance",
  local: "My Auctionator · Horde"
});

export const CRAFTING_PROFESSIONS: Readonly<Record<CraftingProfession, string>> = Object.freeze({
  alchemy: "Alchemy",
  blacksmithing: "Blacksmithing",
  enchanting: "Enchanting",
  engineering: "Engineering",
  leatherworking: "Leatherworking",
  tailoring: "Tailoring",
  cooking: "Cooking",
  "first-aid": "First Aid",
  mining: "Smelting"
});

/**
 * Single source of truth for whether a crafting deal sells reliably on the AH.
 * High-volume commodities & cooldown crafts (Mooncloth 100+/d, Arcanite Bar 110+/d,
 * Essences 240+/d) naturally carry 3–8d of total 48h auction depth while selling within hours.
 */
export function isCraftingDealLiquid(deal: CraftingDeal): boolean {
  if (deal.vendorBeatsAh) return true;
  if (deal.stockDays === null || !Number.isFinite(deal.stockDays)) return false;
  const demand = deal.demand ?? 0;
  if (deal.cooldownHours !== null && demand >= 5 && deal.stockDays <= 8) return true;
  if (demand >= 50 && deal.stockDays <= 8) return true;
  return demand >= 10 && deal.stockDays <= 7;
}

// Seasonal / holiday-only vendor items that are unavailable most of the year.
const SEASONAL_VENDOR_REAGENTS: ReadonlySet<number> = new Set([
  17194, // Holiday Spices
  17196, // Holiday Spirits
  17202  // Snowball
]);

const KNOWN_COOLDOWN_HOURS: Readonly<Record<number, number>> = Object.freeze({
  18560: 96,   // Mooncloth
  19566: 72,   // Salt Shaker (Refined Deeprock Salt)
  17187: 48,   // Transmute: Arcanite
  1317279: 48  // Transmute: Legionite
});

const SYNTHETIC_SALT_SHAKER_RECIPE: CraftingRecipeRaw = Object.freeze({
  recipe: 15846,
  spell: 19566,
  name: "Salt Shaker: Refined Deeprock Salt",
  profession: "leatherworking",
  skill: 250,
  product: 15409,
  qty: 1,
  reagents: [[8150, 1] as [number, number]],
  taught_by: []
});

/**
 * Returns a shared-cooldown group key for mutually exclusive cooldown crafts
 * (e.g. Classic/Forever Alchemy transmutes share one timer so you cannot run
 * Arcanite + Legionite + Essence of Water + Essence of Earth simultaneously).
 */
export function sharedCooldownGroupFor(
  deal: Pick<CraftingDeal, "profession" | "cooldownHours" | "recipeName" | "spell">
): string | null {
  if (!deal.cooldownHours || deal.cooldownHours <= 0) return null;
  if (deal.profession === "alchemy") {
    if (deal.cooldownHours >= 20) return "alchemy-transmute";
    if (/^Transmute:\s*(Iron to Gold|Mithril to Truesilver)$/i.test(deal.recipeName || "")) {
      return "alchemy-metal-transmute";
    }
  }
  if (deal.spell === 18560 || /^Mooncloth$/i.test(deal.recipeName || "")) return "tailoring-mooncloth";
  if (deal.spell === 19566 || /Salt Shaker|Refined Deeprock Salt/i.test(deal.recipeName || "")) {
    return "lw-salt-shaker";
  }
  return null;
}

function cooldownHoursFor(recipe: CraftingRecipeRaw): number | null {
  const spell = Number(recipe.spell);
  if (KNOWN_COOLDOWN_HOURS[spell]) return KNOWN_COOLDOWN_HOURS[spell];
  if (/^Transmute: (Iron to Gold|Mithril to Truesilver)$/i.test(recipe.name || "")) return 1;
  if (
    /^Transmute: (Air to Fire|Earth to Life|Earth to Water|Fire to Earth|Life to Earth|Undeath to Water|Water to Air|Water to Undeath)$/i.test(
      recipe.name || ""
    )
  ) {
    return 23;
  }
  return null;
}

interface PlainPriceEntry {
  id: number;
  floor: number;
  market: number;
  median: number;
  change24: number;
  name: string;
  icon: string;
  quality: number | null;
  qty: number;
  demand: number;
  saleRate: number | null;
}

function plainPrices(scan: AuctionScan | null | undefined): Map<number, PlainPriceEntry> {
  if (!scan) return new Map();
  if (!Array.isArray(scan?.fields) || !Array.isArray(scan?.rows)) {
    throw new Error("Crafting auction scan has an unexpected format.");
  }
  const field = Object.fromEntries(scan.fields.map((name, i) => [name, i]));
  for (const name of ["id", "bkey", "sfx", "minp", "qty", "sold_per_day"]) {
    if (!(name in field)) throw new Error(`Crafting auction scan is missing ${name}.`);
  }
  const prices = new Map<number, PlainPriceEntry>();
  for (const row of scan.rows) {
    if (row[field.bkey] || row[field.sfx]) continue;
    const id = Number(row[field.id]);
    const floor = Number(row[field.minp]);
    if (!Number.isSafeInteger(id) || id <= 0 || !Number.isSafeInteger(floor) || floor <= 0) continue;
    const old = prices.get(id);
    if (old && old.floor <= floor) continue;
    prices.set(id, {
      id,
      floor,
      market: field.mkt === undefined ? 0 : Number(row[field.mkt]) || 0,
      median: field.med === undefined ? 0 : Number(row[field.med]) || 0,
      change24: field.chg24 === undefined ? 0 : Number(row[field.chg24]) || 0,
      name: String(row[field.name] || `Item #${id}`),
      icon: field.icon === undefined ? "" : String(row[field.icon] || ""),
      quality: field.q === undefined || row[field.q] == null ? null : Number(row[field.q]),
      qty: Math.max(0, Number(row[field.qty]) || 0),
      demand: Math.max(0, Number(row[field.sold_per_day]) || 0),
      saleRate:
        field.sale_rate === undefined || row[field.sale_rate] == null ? null : Number(row[field.sale_rate])
    });
  }
  return prices;
}

export interface BuildCraftingOptions {
  itemCatalog?: ItemCatalog | null;
  vendors?: VendorCatalog | null;
  sellbacks?: SellbackCatalog | null;
  historyMap?: Map<number, ItemHistorySummary> | null;
  houseFloors?: Map<number, Partial<Record<HouseKey, number>>> | null;
  useVendorReagents?: boolean;
  honoredDiscount?: boolean;
}

export function buildCraftingDeals(
  recipeData: CraftingRecipeFeed,
  scan: AuctionScan | null,
  house: CraftingHouseKey = "horde",
  options: BuildCraftingOptions = {}
): CraftingDeal[] {
  if (!Array.isArray(recipeData?.recipes)) throw new Error("Recipe feed has an unexpected format.");
  if (!(house in CRAFTING_HOUSES)) throw new Error("Unknown crafting price source.");

  const prices = plainPrices(scan);
  const names = new Map<number, string>();
  const classes = new Map<number, string>();
  for (const [id, name, cls] of options.itemCatalog?.items || []) {
    const numId = Number(id);
    names.set(numId, String(name));
    if (cls) classes.set(numId, String(cls));
  }
  const vendors = options.useVendorReagents ? options.vendors || null : null;
  const sellbackValues = options.sellbacks?.values || null;
  const honored = Boolean(options.honoredDiscount);
  const cutPercent = house === "neutral" ? 15 : 5;
  const deals: CraftingDeal[] = [];
  const hasSaltShakerProduct = recipeData.recipes.some(r => Number(r.product) === 15409);
  const scanHasSaltItems = prices.has(15409) || prices.has(8150);
  const recipesToProcess =
    hasSaltShakerProduct || !scanHasSaltItems
      ? recipeData.recipes
      : [...recipeData.recipes, SYNTHETIC_SALT_SHAKER_RECIPE];

  for (const recipe of recipesToProcess) {
    if (!(recipe.profession in CRAFTING_PROFESSIONS)) continue;
    const profession = recipe.profession as CraftingProfession;
    const productId = Number(recipe.product);
    const hasProduct = Number.isSafeInteger(productId) && productId > 0;
    const yieldQty =
      Number.isSafeInteger(Number(recipe.qty)) && Number(recipe.qty) > 0 ? Number(recipe.qty) : 1;
    const product = hasProduct ? prices.get(productId) : null;

    const materials: CraftingMaterial[] = [];
    const ahUnitsNeeded = new Map<number, number>();
    let cost: number | null = 0;
    let complete = Array.isArray(recipe.reagents) && recipe.reagents.length > 0;
    let usesVendorReagent = false;

    for (const pair of Array.isArray(recipe.reagents) ? recipe.reagents : []) {
      const reagentId = Number(pair?.[0]);
      const quantity = Number(pair?.[1]);
      if (
        !Number.isSafeInteger(reagentId) ||
        reagentId <= 0 ||
        !Number.isSafeInteger(quantity) ||
        quantity <= 0
      ) {
        complete = false;
        continue;
      }
      const listed = prices.get(reagentId);
      const vendorEntry = vendors?.[reagentId];
      // Only auto-price reagents from vendors when they are widely stocked, non-seasonal, Horde-accessible staples
      const reagentClass = classes.get(reagentId);
      const isReliableVendorMat =
        Boolean(vendorEntry) &&
        !SEASONAL_VENDOR_REAGENTS.has(reagentId) &&
        !isLikelyAllianceOnlyVendor(vendorEntry?.npc, vendorEntry?.npccount) &&
        (reagentClass === "Trade Goods" || (Number(vendorEntry?.npccount) || 0) >= 10);
      const vendorPrice =
        isReliableVendorMat &&
        vendorEntry &&
        Number.isSafeInteger(vendorEntry.price) &&
        vendorEntry.price > 0
          ? effectiveVendorCost(vendorEntry.price, honored)
          : null;

      const ahAvailableForPair =
        !!listed &&
        listed.qty >= (ahUnitsNeeded.get(reagentId) || 0) + quantity &&
        Number.isSafeInteger(listed.floor * quantity);

      // Prefer vendor price when enabled and cheaper than AH (or when AH lacks stock)
      const pickVendor =
        vendorPrice !== null &&
        Number.isSafeInteger(vendorPrice * quantity) &&
        (!ahAvailableForPair || !listed || vendorPrice <= listed.floor);

      let unitPrice: number | null = null;
      let priceSource: "ah" | "vendor" | "missing" = "missing";
      let missingReason = "";

      if (pickVendor && vendorPrice !== null) {
        unitPrice = vendorPrice;
        priceSource = "vendor";
        usesVendorReagent = true;
      } else if (ahAvailableForPair && listed) {
        ahUnitsNeeded.set(reagentId, (ahUnitsNeeded.get(reagentId) || 0) + quantity);
        unitPrice = listed.floor;
        priceSource = "ah";
      } else {
        complete = false;
        missingReason = !listed ? "No AH listing" : `Only ${listed.qty} listed`;
      }

      const subtotal = unitPrice !== null ? unitPrice * quantity : null;
      if (subtotal !== null && cost !== null) cost += subtotal;

      materials.push({
        id: reagentId,
        name: listed?.name || names.get(reagentId) || `Item #${reagentId}`,
        icon: listed?.icon || "",
        quantity,
        unitPrice,
        ahUnitPrice: listed?.floor ?? null,
        vendorUnitPrice: vendorPrice,
        priceSource,
        subtotal,
        listedQty: listed?.qty ?? 0,
        missingReason
      });
    }

    if (!complete || !Number.isSafeInteger(cost) || cost <= 0) cost = null;

    const gross =
      product && Number.isSafeInteger(product.floor * yieldQty) ? product.floor * yieldQty : null;
    const ahNet = gross === null ? null : Math.floor((gross * (100 - cutPercent)) / 100);
    const unitSellback = hasProduct && sellbackValues?.[productId]?.[0] ? Number(sellbackValues[productId][0]) : null;
    const vendorSellValue =
      unitSellback && Number.isSafeInteger(unitSellback * yieldQty) ? unitSellback * yieldQty : null;
    const vendorBeatsAh = vendorSellValue !== null && (ahNet === null || vendorSellValue > ahNet);
    const net = vendorBeatsAh ? vendorSellValue : ahNet;
    const profit = net === null || cost === null ? null : net - cost;
    const demand = product?.demand ?? null;
    const stockDays = product ? stockCoverage(product.qty, demand) : null;
    const cooldownHours = cooldownHoursFor(recipe);
    const cooldownDays = cooldownHours ? cooldownHours / 24 : null;
    const dailyPotential =
      profit === null
        ? null
        : vendorBeatsAh
          ? profit > 0
            ? Math.floor(profit * Math.min(3, cooldownDays ? 1 / cooldownDays : Infinity))
            : 0
          : demand === null
            ? null
            : profit > 0 && demand > 0
              ? Math.floor(profit * Math.min(demand / yieldQty, 3, cooldownDays ? 1 / cooldownDays : Infinity))
              : 0;

    const taughtBy = Array.isArray(recipe.taught_by)
      ? recipe.taught_by
          .filter(id => Number.isSafeInteger(Number(id)) && Number(id) > 0)
          .map(Number)
      : [];

    deals.push({
      id: hasProduct ? productId : Number(recipe.recipe) || Number(recipe.spell) || 0,
      productId: hasProduct ? productId : null,
      name:
        product?.name ||
        (hasProduct ? names.get(productId) : null) ||
        String(recipe.name || `Recipe #${recipe.recipe || recipe.spell || "?"}`),
      category: "crafted",
      icon: product?.icon || "",
      quality: product?.quality ?? null,
      recipeName: String(recipe.name || product?.name || "Unknown recipe"),
      recipeId: Number(recipe.recipe) || null,
      spell: Number(recipe.spell) || null,
      profession,
      skill: Number.isFinite(Number(recipe.skill)) && recipe.skill !== null ? Number(recipe.skill) : null,
      taughtBy,
      taughtByNames: taughtBy.map(id => names.get(id) || `Recipe item #${id}`),
      yieldQty,
      cooldownHours,
      cooldownDays,
      materials,
      usesVendorReagent,
      cost,
      floor: product?.floor ?? null,
      market: product?.market || null,
      vendorSellValue,
      vendorBeatsAh,
      gross,
      net,
      profit,
      roi: profit === null || cost === null ? null : profit / cost,
      demand,
      saleRate: product && Number.isFinite(product.saleRate) ? product.saleRate : null,
      stockQty: product?.qty ?? null,
      stockSource: house === "local" ? "local-peak" : "online",
      stockDays,
      dailyPotential,
      cutPercent,
      house,
      deposit24h: classicAhDeposit24h(unitSellback, house === "neutral" ? "neutral" : "horde"),
      med14d:
        hasProduct && (options.historyMap?.get(productId)?.daysCovered ?? 0) >= 4
          ? options.historyMap?.get(productId)?.med14d ?? null
          : null,
      anomaly: (() => {
        if (vendorBeatsAh) return { level: "ok" as const, ratio: null, reason: "" };
        const hMed =
          hasProduct && (options.historyMap?.get(productId)?.daysCovered ?? 0) >= 4
            ? options.historyMap?.get(productId)?.med14d ?? null
            : null;
        const base = detectPriceAnomaly(
          product?.floor,
          product?.market,
          product?.median,
          product?.change24,
          house === "horde" ? hMed : null,
          hasProduct && house === "horde" ? options.houseFloors?.get(productId)?.alliance ?? null : null
        );
        // Catch 1.15x-1.64x buyout resets where crafting loses gold once AH reverts to its 14d median
        if (
          base.level !== "spike" &&
          house === "horde" &&
          hMed &&
          hMed > 0 &&
          product?.floor &&
          cost !== null &&
          profit !== null &&
          profit > 0 &&
          product.floor >= Math.round(hMed * 1.15)
        ) {
          const netAtMed = Math.floor((hMed * yieldQty * (100 - cutPercent)) / 100) - cost;
          if (netAtMed <= 0) {
            return {
              level: "spike" as const,
              ratio: product.floor / hMed,
              reason: `AH floor is ${(product.floor / hMed).toFixed(2)}× its 14d median (${copper(hMed)}) — loses ${copper(-netAtMed)} at normal price.`
            };
          }
        }
        const dep24 = classicAhDeposit24h(unitSellback, house === "neutral" ? "neutral" : "horde");
        if (base.level === "ok" && dep24 && profit !== null && profit > 0 && dep24 >= profit) {
          return {
            level: "elevated" as const,
            ratio: null,
            reason: `24h AH deposit (${copper(dep24)}) exceeds unit profit (${copper(profit)}) — 1 expiry erases gain.`
          };
        }
        return base;
      })()
    });
  }
  return deals;
}

export interface CraftingFilterState {
  query?: string;
  profession?: string;
  minProfit?: number | string | null;
  minDaily?: number | string | null;
  minSaleRate?: number | string;
  maxStockDays?: number | string;
  maxSkill?: number | string;
  source?: string;
  sort?: string;
  direction?: "asc" | "desc";
  profitableOnly?: boolean;
  hideSpikes?: boolean;
  ignoredIds?: ReadonlySet<number>;
}

export function filterCraftingDeals(
  deals: CraftingDeal[],
  filters: CraftingFilterState = {}
): CraftingDeal[] {
  const query = String(filters.query || "").trim().toLowerCase();
  const profession = filters.profession || "all";
  const minProfit =
    filters.minProfit === "" || filters.minProfit == null ? null : Number(filters.minProfit) * 10000;
  const minDaily =
    filters.minDaily === "" || filters.minDaily == null ? null : Number(filters.minDaily);
  const minSaleRate = Math.max(0, Number(filters.minSaleRate) || 0) / 100;
  const maxStockDays = Number(filters.maxStockDays) > 0 ? Number(filters.maxStockDays) : Infinity;
  const maxSkill = Number(filters.maxSkill) > 0 ? Number(filters.maxSkill) : Infinity;
  const source = filters.source || "all";

  const validSorts = [
    "dailyPotential",
    "profit",
    "roi",
    "demand",
    "stockDays",
    "cost",
    "floor",
    "name",
    "skill"
  ] as const;
  const sort = (validSorts as readonly string[]).includes(filters.sort || "")
    ? (filters.sort as (typeof validSorts)[number])
    : "profit";
  const direction = filters.direction === "asc" ? 1 : -1;

  return deals
    .filter(
      item =>
        (!filters.ignoredIds || !filters.ignoredIds.has(item.id)) &&
        (!filters.hideSpikes || item.anomaly.level !== "spike") &&
        (!filters.profitableOnly || (item.profit !== null && item.profit > 0)) &&
        (profession === "all" || item.profession === profession) &&
        (source === "all" ||
          (source === "trainer" && item.taughtBy.length === 0) ||
          (source === "item" && item.taughtBy.length > 0) ||
          (source === "durotar" && getDurotarFavorInfo(item.name, item.profession) !== null)) &&
        (!query ||
          `${item.name} ${item.recipeName} ${item.id} ${item.recipeId || ""} ${item.spell || ""} ${item.taughtBy.join(" ")} ${item.materials.map(material => `${material.name} ${material.id}`).join(" ")}`
            .toLowerCase()
            .includes(query)) &&
        (minProfit === null || (item.profit !== null && item.profit >= minProfit)) &&
        // Profitable vendor-sellback crafts don't rely on AH demand, sale rate, or AH stock days
        ((item.vendorBeatsAh && item.profit !== null && item.profit > 0) ||
          ((minDaily === null || (item.demand !== null && item.demand >= minDaily)) &&
            (minSaleRate === 0 || (item.saleRate !== null && item.saleRate >= minSaleRate)) &&
            (maxStockDays === Infinity || (item.stockDays !== null && item.stockDays <= maxStockDays)))) &&
        // Max-skill crafters (300+) can craft recipes whose skill metadata is null in the feed (e.g. Cured Rugged Hide, Shadoweave Gloves)
        (maxSkill === Infinity || maxSkill >= 300 || (item.skill !== null && item.skill <= maxSkill))
    )
    .sort((a, b) => {
      if (query && sort === "name") {
        const relevance = (item: CraftingDeal) => {
          const itemNames = [item.name, item.recipeName].map(name => name.toLowerCase());
          if (itemNames.includes(query)) return 0;
          if (itemNames.some(name => name.startsWith(query))) return 1;
          if (itemNames.some(name => name.includes(query))) return 2;
          return 3;
        };
        const rankDifference = relevance(a) - relevance(b);
        if (rankDifference) return rankDifference;
      }
      const left = sort === "name" ? a.recipeName : a[sort];
      const right = sort === "name" ? b.recipeName : b[sort];
      if (left == null) return right == null ? 0 : 1;
      if (right == null) return -1;
      const compared =
        sort === "name" ? String(left).localeCompare(String(right)) : Number(left) - Number(right);
      return (
        compared * direction ||
        (b.demand ?? -1) - (a.demand ?? -1) ||
        (b.profit ?? -Infinity) - (a.profit ?? -Infinity) ||
        a.name.localeCompare(b.name) ||
        (a.recipeId ?? 0) - (b.recipeId ?? 0)
      );
    });
}
