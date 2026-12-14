import craftGearMetaJson from "../data/craft-gear-meta.json";
import { getDurotarFavorInfo } from "./durotarSupply.ts";
import type { ItemHistorySummary } from "./history.ts";
import { classicAhDeposit24h, copper, detectPriceAnomaly, effectiveVendorCost, stockCoverage } from "./money.ts";
import { isLikelyAllianceOnlyVendor, isLimitedStockVendorItem } from "./vendorWaypoints.ts";
import type {
  AuctionScan,
  CraftingDeal,
  CraftingHouseKey,
  CraftingMaterial,
  CraftingProfession,
  CraftingRecipeFeed,
  CraftingRecipeRaw,
  CraftingSubIngredient,
  HouseKey,
  ItemCatalog,
  SellbackCatalog,
  VendorCatalog
} from "./types.ts";

export type CraftGearMetaTuple = [
  cls: number,
  sub: number,
  inv: number,
  quality: number,
  ilvl: number,
  bonding: number
];

export const CRAFT_GEAR_META: Readonly<Record<string, CraftGearMetaTuple>> =
  craftGearMetaJson as unknown as Record<string, CraftGearMetaTuple>;

// Non-gear crafted BoP items (Enchanting rods, sigils, etc.) that cannot be sold on the AH.
export const BOP_NON_GEAR_IDS: ReadonlySet<number> = new Set([
  16207, // Runed Arcanite Rod
  6218,  // Runed Copper Rod
  11130, // Runed Golden Rod
  6339,  // Runed Silver Rod
  11145, // Runed Truesilver Rod
  228978, // Sigil of Flowing Waters
  217308, // Sigil of Innovation
  277132  // Harvester Override Signalcaster
]);

export function isCraftedItemBop(productId: number | null | undefined): boolean {
  if (!productId) return false;
  const gm = CRAFT_GEAR_META[String(productId)];
  return Boolean(gm?.[5] === 1 || BOP_NON_GEAR_IDS.has(productId));
}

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
export const SEASONAL_VENDOR_REAGENTS: ReadonlySet<number> = new Set([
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

export function cooldownHoursFor(recipe: Pick<CraftingRecipeRaw, "spell" | "name">): number | null {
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

export function deriveRecipeSkill(
  recipe: Pick<CraftingRecipeRaw, "skill" | "yellow" | "grey">
): { skill: number | null; estimated: boolean } {
  const rawSkill = recipe.skill !== null && recipe.skill !== undefined ? Number(recipe.skill) : NaN;
  if (Number.isFinite(rawSkill) && rawSkill > 0) {
    return { skill: rawSkill, estimated: false };
  }
  const yellow = recipe.yellow !== null && recipe.yellow !== undefined ? Number(recipe.yellow) : NaN;
  const grey = recipe.grey !== null && recipe.grey !== undefined ? Number(recipe.grey) : NaN;
  if (Number.isFinite(yellow) && yellow > 0) {
    if (Number.isFinite(grey) && grey >= yellow) {
      const step = Math.min(20, Math.round((grey - yellow) / 2));
      return { skill: Math.max(1, Math.min(300, yellow - step)), estimated: true };
    }
    return { skill: Math.max(1, Math.min(300, yellow)), estimated: true };
  }
  if (Number.isFinite(grey) && grey > 0) {
    return { skill: Math.max(1, Math.min(300, grey - 20)), estimated: true };
  }
  return { skill: null, estimated: false };
}

export interface PlainPriceEntry {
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
  uncountedLocal: boolean;
}

export function indexScanPrices(
  scan: AuctionScan | null | undefined,
  options: { strict?: boolean } = {}
): {
  prices: Map<number, PlainPriceEntry>;
  variantPrices: Map<number, PlainPriceEntry>;
  isLocalScan: boolean;
} {
  if (!scan) return { prices: new Map(), variantPrices: new Map(), isLocalScan: false };
  if (!Array.isArray(scan?.fields) || !Array.isArray(scan?.rows)) {
    throw new Error("Crafting auction scan has an unexpected format.");
  }
  const field = Object.fromEntries(scan.fields.map((name, i) => [name, i]));
  const strict = options.strict !== false;
  const required = strict ? ["id", "bkey", "sfx", "minp", "qty", "sold_per_day"] : ["id", "minp"];
  for (const name of required) {
    if (!(name in field)) throw new Error(`Crafting auction scan is missing ${name}.`);
  }
  const isLocalScan = scan.source === "local";
  const prices = new Map<number, PlainPriceEntry>();
  const variantPrices = new Map<number, PlainPriceEntry>();

  for (const row of scan.rows) {
    const id = Number(row[field.id]);
    const floor = Number(row[field.minp]);
    if (!Number.isSafeInteger(id) || id <= 0 || !Number.isSafeInteger(floor) || floor <= 0) continue;
    const isVariant = Boolean(
      (field.bkey !== undefined && row[field.bkey]) || (field.sfx !== undefined && row[field.sfx])
    );
    const qty = field.qty === undefined ? 1 : Math.max(0, Number(row[field.qty]) || 0);
    const stockSource = field.stock_source === undefined ? "" : String(row[field.stock_source] || "");
    const uncountedLocal = isLocalScan && (qty <= 0 || stockSource === "local-uncounted");
    const demand = field.sold_per_day === undefined ? 0 : Math.max(0, Number(row[field.sold_per_day]) || 0);
    const entry: PlainPriceEntry = {
      id,
      floor,
      market: field.mkt === undefined ? 0 : Number(row[field.mkt]) || 0,
      median: field.med === undefined ? 0 : Number(row[field.med]) || 0,
      change24: field.chg24 === undefined ? 0 : Number(row[field.chg24]) || 0,
      name: String(row[field.name] || `Item #${id}`),
      icon: field.icon === undefined ? "" : String(row[field.icon] || ""),
      quality: field.q === undefined || row[field.q] == null ? null : Number(row[field.q]),
      qty,
      demand,
      saleRate:
        field.sale_rate === undefined || row[field.sale_rate] == null ? null : Number(row[field.sale_rate]),
      uncountedLocal
    };

    if (!isVariant) {
      const old = prices.get(id);
      if (!old || floor < old.floor) prices.set(id, entry);
    } else {
      const old = variantPrices.get(id);
      if (!old) {
        variantPrices.set(id, entry);
      } else {
        const useNewFloor = floor < old.floor;
        variantPrices.set(id, {
          ...(useNewFloor ? entry : old),
          qty: old.qty + qty,
          demand: Math.max(old.demand, demand),
          uncountedLocal: old.uncountedLocal || uncountedLocal
        });
      }
    }
  }
  return { prices, variantPrices, isLocalScan };
}

interface RawBatchIngredient {
  id: number;
  name: string;
  icon: string;
  qty: number;
  unitPrice: number;
  ahUnitPrice: number | null;
  vendorUnitPrice: number | null;
  priceSource: "ah" | "vendor";
  listedQty: number;
  uncountedLocal: boolean;
}

interface SubCraftPlan {
  productId: number;
  recipeName: string;
  yieldQty: number;
  batchCost: number;
  unitCost: number;
  rawPerBatch: RawBatchIngredient[];
}

export interface ReagentPricingContext {
  prices: Map<number, PlainPriceEntry>;
  variantPrices: Map<number, PlainPriceEntry>;
  isLocalScan: boolean;
  names: Map<number, string>;
  classes: Map<number, string>;
  vendorCostById: Map<number, number>;
  subPlansByProf: Map<CraftingProfession, Map<number, SubCraftPlan>>;
  craftSubMats: boolean;
}

export function buildReagentPricingContext(
  recipeData: CraftingRecipeFeed,
  scan: AuctionScan | null | undefined,
  options: {
    itemCatalog?: ItemCatalog | null;
    vendors?: VendorCatalog | null;
    useVendorReagents?: boolean;
    honoredDiscount?: boolean;
    craftSubMats?: boolean;
    strictScanFields?: boolean;
  } = {}
): ReagentPricingContext {
  const { prices, variantPrices, isLocalScan } = indexScanPrices(scan, {
    strict: options.strictScanFields ?? false
  });
  const names = new Map<number, string>();
  const classes = new Map<number, string>();
  for (const [id, name, cls] of options.itemCatalog?.items || []) {
    const numId = Number(id);
    if (!Number.isSafeInteger(numId) || numId <= 0) continue;
    names.set(numId, String(name));
    if (cls) classes.set(numId, String(cls));
  }

  const vendorCostById = new Map<number, number>();
  if (options.useVendorReagents && options.vendors) {
    const honored = Boolean(options.honoredDiscount);
    for (const [idStr, vendorEntry] of Object.entries(options.vendors)) {
      const reagentId = Number(idStr);
      if (!Number.isSafeInteger(reagentId) || reagentId <= 0 || !vendorEntry) continue;
      if (
        SEASONAL_VENDOR_REAGENTS.has(reagentId) ||
        isLimitedStockVendorItem(reagentId) ||
        isLikelyAllianceOnlyVendor(vendorEntry.npc ?? null, vendorEntry.npccount ?? null, reagentId)
      ) {
        continue;
      }
      const reagentClass = classes.get(reagentId);
      if (reagentClass !== "Trade Goods" && (Number(vendorEntry.npccount) || 0) < 10) continue;
      if (Number.isSafeInteger(vendorEntry.price) && vendorEntry.price > 0) {
        vendorCostById.set(reagentId, effectiveVendorCost(vendorEntry.price, honored));
      }
    }
  }

  const craftSubMats = options.craftSubMats !== false;
  const subPlansByProf = new Map<CraftingProfession, Map<number, SubCraftPlan>>();

  if (craftSubMats && Array.isArray(recipeData?.recipes)) {
    const eligibleSubs: {
      recipe: CraftingRecipeRaw;
      profession: CraftingProfession;
      productId: number;
      yieldQty: number;
    }[] = [];

    for (const r of recipeData.recipes) {
      if (!(r.profession in CRAFTING_PROFESSIONS)) continue;
      const productId = Number(r.product);
      if (!Number.isSafeInteger(productId) || productId <= 0) continue;
      if (!Array.isArray(r.reagents) || r.reagents.length === 0) continue;
      if (r.reagents.some(([rid]) => Number(rid) === productId)) continue;
      if (cooldownHoursFor(r) !== null) continue;
      if (isCraftedItemBop(productId) || CRAFT_GEAR_META[String(productId)]) continue;
      const yieldQty = Number.isSafeInteger(Number(r.qty)) && Number(r.qty) > 0 ? Number(r.qty) : 1;
      eligibleSubs.push({
        recipe: r,
        profession: r.profession as CraftingProfession,
        productId,
        yieldQty
      });
    }

    // Solve intermediate sub-crafts per profession (same profession + Smelting) in 3 topological passes
    for (const targetProf of Object.keys(CRAFTING_PROFESSIONS) as CraftingProfession[]) {
      const profSubs = eligibleSubs.filter(
        s => s.profession === targetProf || s.profession === "mining"
      );
      const planMap = new Map<number, SubCraftPlan>();

      for (let pass = 0; pass < 3; pass++) {
        let improved = false;
        for (const sub of profSubs) {
          const rawMerged = new Map<number, RawBatchIngredient>();
          let batchCost = 0;
          let valid = true;

          for (const pair of sub.recipe.reagents || []) {
            const rid = Number(pair?.[0]);
            const qty = Number(pair?.[1]);
            if (!Number.isSafeInteger(rid) || rid <= 0 || !Number.isSafeInteger(qty) || qty <= 0) {
              valid = false;
              break;
            }
            const listed = prices.get(rid);
            const vendorPrice = vendorCostById.get(rid) ?? null;
            const nestedPlan = planMap.get(rid);

            const ahOk =
              !!listed &&
              (listed.uncountedLocal || listed.qty >= qty) &&
              Number.isSafeInteger(listed.floor * qty);
            const pickVendor =
              vendorPrice !== null && (!ahOk || !listed || vendorPrice <= listed.floor);

            const directUnitCost = pickVendor
              ? vendorPrice
              : ahOk && listed
                ? listed.floor
                : null;

            const useNested =
              nestedPlan !== undefined &&
              nestedPlan.productId !== sub.productId &&
              !nestedPlan.rawPerBatch.some(ing => ing.id === sub.productId) &&
              (directUnitCost === null || nestedPlan.unitCost < directUnitCost);

            if (useNested && nestedPlan) {
              batchCost += nestedPlan.unitCost * qty;
              for (const raw of nestedPlan.rawPerBatch) {
                const addQty = Math.ceil((raw.qty * qty) / nestedPlan.yieldQty);
                const prev = rawMerged.get(raw.id);
                if (prev) {
                  prev.qty += addQty;
                } else {
                  rawMerged.set(raw.id, { ...raw, qty: addQty });
                }
              }
            } else if (pickVendor && vendorPrice !== null) {
              batchCost += vendorPrice * qty;
              const prev = rawMerged.get(rid);
              if (prev) {
                prev.qty += qty;
              } else {
                rawMerged.set(rid, {
                  id: rid,
                  name: listed?.name || names.get(rid) || `Item #${rid}`,
                  icon: listed?.icon || "",
                  qty,
                  unitPrice: vendorPrice,
                  ahUnitPrice: listed?.floor ?? null,
                  vendorUnitPrice: vendorPrice,
                  priceSource: "vendor",
                  listedQty: listed?.qty ?? 0,
                  uncountedLocal: Boolean(listed?.uncountedLocal)
                });
              }
            } else if (ahOk && listed) {
              batchCost += listed.floor * qty;
              const prev = rawMerged.get(rid);
              if (prev) {
                prev.qty += qty;
              } else {
                rawMerged.set(rid, {
                  id: rid,
                  name: listed.name || names.get(rid) || `Item #${rid}`,
                  icon: listed.icon || "",
                  qty,
                  unitPrice: listed.floor,
                  ahUnitPrice: listed.floor,
                  vendorUnitPrice: vendorPrice,
                  priceSource: "ah",
                  listedQty: listed.qty,
                  uncountedLocal: listed.uncountedLocal
                });
              }
            } else {
              valid = false;
              break;
            }
          }

          if (!valid || !Number.isSafeInteger(batchCost) || batchCost <= 0) continue;

          // Verify cumulative AH raw quantities don't exceed listed stock
          let stockOk = true;
          for (const raw of rawMerged.values()) {
            if (raw.priceSource === "ah" && !raw.uncountedLocal && raw.listedQty < raw.qty) {
              stockOk = false;
              break;
            }
          }
          if (!stockOk) continue;

          const unitCost = Math.max(1, Math.ceil(batchCost / sub.yieldQty));
          const prevPlan = planMap.get(sub.productId);
          if (!prevPlan || unitCost < prevPlan.unitCost) {
            planMap.set(sub.productId, {
              productId: sub.productId,
              recipeName: String(sub.recipe.name || names.get(sub.productId) || `Item #${sub.productId}`),
              yieldQty: sub.yieldQty,
              batchCost,
              unitCost,
              rawPerBatch: [...rawMerged.values()]
            });
            improved = true;
          }
        }
        if (!improved) break;
      }

      subPlansByProf.set(targetProf, planMap);
    }
  }

  return {
    prices,
    variantPrices,
    isLocalScan,
    names,
    classes,
    vendorCostById,
    subPlansByProf,
    craftSubMats
  };
}

export function priceRecipeMaterials(
  recipe: Pick<CraftingRecipeRaw, "profession" | "reagents">,
  ctx: ReagentPricingContext
): {
  materials: CraftingMaterial[];
  cost: number | null;
  complete: boolean;
  usesVendorReagent: boolean;
  usesCraftedSubMat: boolean;
} {
  const materials: CraftingMaterial[] = [];
  const ahUnitsNeeded = new Map<number, number>();
  let cost: number | null = 0;
  let complete = Array.isArray(recipe.reagents) && recipe.reagents.length > 0;
  let usesVendorReagent = false;
  let usesCraftedSubMat = false;
  const subPlans = ctx.subPlansByProf.get(recipe.profession as CraftingProfession);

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

    const listed = ctx.prices.get(reagentId);
    const vendorPrice = ctx.vendorCostById.get(reagentId) ?? null;
    const subPlan = ctx.craftSubMats ? subPlans?.get(reagentId) : undefined;

    const ahAvailableForPair =
      !!listed &&
      (listed.uncountedLocal || listed.qty >= (ahUnitsNeeded.get(reagentId) || 0) + quantity) &&
      Number.isSafeInteger(listed.floor * quantity);

    const pickVendorDirect =
      vendorPrice !== null &&
      Number.isSafeInteger(vendorPrice * quantity) &&
      (!ahAvailableForPair || !listed || vendorPrice <= listed.floor);

    let subFeasible = false;
    let expandedRaw: CraftingSubIngredient[] | undefined;
    if (
      subPlan &&
      (vendorPrice === null || subPlan.unitCost < vendorPrice) &&
      (!ahAvailableForPair || !listed || subPlan.unitCost < listed.floor)
    ) {
      subFeasible = true;
      const builtRaw: CraftingSubIngredient[] = [];
      for (const raw of subPlan.rawPerBatch) {
        const rawQty = Math.ceil((raw.qty * quantity) / subPlan.yieldQty);
        if (
          raw.priceSource === "ah" &&
          !raw.uncountedLocal &&
          raw.listedQty < (ahUnitsNeeded.get(raw.id) || 0) + rawQty
        ) {
          subFeasible = false;
          break;
        }
        builtRaw.push({
          id: raw.id,
          name: raw.name,
          icon: raw.icon,
          quantity: rawQty,
          unitPrice: raw.unitPrice,
          ahUnitPrice: raw.ahUnitPrice,
          vendorUnitPrice: raw.vendorUnitPrice,
          priceSource: raw.priceSource,
          subtotal: raw.unitPrice * rawQty,
          listedQty: raw.listedQty,
          missingReason: ""
        });
      }
      if (subFeasible) expandedRaw = builtRaw;
    }

    let unitPrice: number | null = null;
    let priceSource: CraftingMaterial["priceSource"] = "missing";
    let missingReason = "";
    let craftUnitPrice: number | null = null;
    let craftRecipeName: string | null = null;
    let craftIngredients: CraftingSubIngredient[] | undefined;

    if (subFeasible && subPlan && expandedRaw) {
      for (const ing of expandedRaw) {
        if (ing.priceSource === "ah") {
          ahUnitsNeeded.set(ing.id, (ahUnitsNeeded.get(ing.id) || 0) + ing.quantity);
        } else if (ing.priceSource === "vendor") {
          usesVendorReagent = true;
        }
      }
      unitPrice = subPlan.unitCost;
      priceSource = "craft";
      craftUnitPrice = subPlan.unitCost;
      craftRecipeName = subPlan.recipeName;
      craftIngredients = expandedRaw;
      usesCraftedSubMat = true;
    } else if (pickVendorDirect && vendorPrice !== null) {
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
      name: listed?.name || ctx.names.get(reagentId) || `Item #${reagentId}`,
      icon: listed?.icon || "",
      quantity,
      unitPrice,
      ahUnitPrice: listed?.floor ?? null,
      vendorUnitPrice: vendorPrice,
      ...(craftUnitPrice !== null ? { craftUnitPrice, craftRecipeName, craftIngredients } : {}),
      priceSource,
      subtotal,
      listedQty: listed?.qty ?? 0,
      missingReason
    });
  }

  if (!complete || !Number.isSafeInteger(cost) || cost <= 0) cost = null;
  return { materials, cost, complete, usesVendorReagent, usesCraftedSubMat };
}

export interface BuildCraftingOptions {
  itemCatalog?: ItemCatalog | null;
  vendors?: VendorCatalog | null;
  sellbacks?: SellbackCatalog | null;
  historyMap?: Map<number, ItemHistorySummary> | null;
  houseFloors?: Map<number, Partial<Record<HouseKey, number>>> | null;
  useVendorReagents?: boolean;
  honoredDiscount?: boolean;
  craftSubMats?: boolean;
}

export function buildCraftingDeals(
  recipeData: CraftingRecipeFeed,
  scan: AuctionScan | null,
  house: CraftingHouseKey = "horde",
  options: BuildCraftingOptions = {}
): CraftingDeal[] {
  if (!Array.isArray(recipeData?.recipes)) throw new Error("Recipe feed has an unexpected format.");
  if (!(house in CRAFTING_HOUSES)) throw new Error("Unknown crafting price source.");

  const ctx = buildReagentPricingContext(recipeData, scan, {
    itemCatalog: options.itemCatalog,
    vendors: options.vendors,
    useVendorReagents: options.useVendorReagents,
    honoredDiscount: options.honoredDiscount,
    craftSubMats: options.craftSubMats,
    strictScanFields: true
  });

  const sellbackValues = options.sellbacks?.values || null;
  const cutPercent = house === "neutral" ? 15 : 5;
  const isHordeSide = house === "horde" || house === "local";
  const deals: CraftingDeal[] = [];
  const hasSaltShakerProduct = recipeData.recipes.some(r => Number(r.product) === 15409);
  const scanHasSaltItems = ctx.prices.has(15409) || ctx.prices.has(8150);
  const recipesToProcess =
    hasSaltShakerProduct || !scanHasSaltItems
      ? recipeData.recipes
      : [...recipeData.recipes, SYNTHETIC_SALT_SHAKER_RECIPE];

  for (const recipe of recipesToProcess) {
    if (!(recipe.profession in CRAFTING_PROFESSIONS)) continue;
    const profession = recipe.profession as CraftingProfession;
    const productId = Number(recipe.product);
    // Skip un-sellable formula/enchant spell recipes (product === null) from AH profit tables
    if (!Number.isSafeInteger(productId) || productId <= 0) continue;

    const yieldQty =
      Number.isSafeInteger(Number(recipe.qty)) && Number(recipe.qty) > 0 ? Number(recipe.qty) : 1;
    const product = ctx.prices.get(productId) ?? ctx.variantPrices.get(productId) ?? null;
    const isBop = isCraftedItemBop(productId);

    const { materials, cost, usesVendorReagent } = priceRecipeMaterials(recipe, ctx);

    const productFloor = !isBop && product ? product.floor : null;
    const gross =
      productFloor !== null && Number.isSafeInteger(productFloor * yieldQty)
        ? productFloor * yieldQty
        : null;
    const ahNet = gross === null ? null : Math.floor((gross * (100 - cutPercent)) / 100);
    const unitSellback = sellbackValues?.[productId]?.[0] ? Number(sellbackValues[productId][0]) : null;
    const vendorSellValue =
      unitSellback && Number.isSafeInteger(unitSellback * yieldQty) ? unitSellback * yieldQty : null;
    const vendorBeatsAh = vendorSellValue !== null && (ahNet === null || vendorSellValue > ahNet);
    const net = vendorBeatsAh ? vendorSellValue : ahNet;
    const profit = net === null || cost === null ? null : net - cost;
    const demand = !isBop && product ? product.demand : null;
    const stockDays = !isBop && product ? stockCoverage(product.qty, demand) : null;
    const cooldownHours = cooldownHoursFor(recipe);
    const cooldownDays = cooldownHours ? cooldownHours / 24 : null;
    const cooldownRate = cooldownDays
      ? cooldownHours !== null && cooldownHours < 20
        ? Math.min(3, 1 / cooldownDays)
        : 1 / cooldownDays
      : 20;
    const dailyPotential =
      profit === null
        ? null
        : vendorBeatsAh
          ? profit > 0
            ? Math.floor(profit * cooldownRate)
            : 0
          : demand === null
            ? null
            : profit > 0 && demand > 0
              ? Math.floor(profit * Math.min(demand / yieldQty, cooldownRate))
              : 0;

    const taughtBy = Array.isArray(recipe.taught_by)
      ? recipe.taught_by
          .filter(id => Number.isSafeInteger(Number(id)) && Number(id) > 0)
          .map(Number)
      : [];

    const derivedSkill = deriveRecipeSkill(recipe);
    const hMed =
      (options.historyMap?.get(productId)?.daysCovered ?? 0) >= 4
        ? options.historyMap?.get(productId)?.med14d ?? null
        : null;
    const allianceFloor = isHordeSide ? options.houseFloors?.get(productId)?.alliance ?? null : null;

    deals.push({
      id: productId,
      productId,
      name:
        product?.name ||
        ctx.names.get(productId) ||
        String(recipe.name || `Recipe #${recipe.recipe || recipe.spell || "?"}`),
      category: "crafted",
      icon: product?.icon || "",
      quality: product?.quality ?? CRAFT_GEAR_META[String(productId)]?.[3] ?? null,
      recipeName: String(recipe.name || product?.name || "Unknown recipe"),
      recipeId: Number(recipe.recipe) || null,
      spell: Number(recipe.spell) || null,
      profession,
      skill: derivedSkill.skill,
      skillEstimated: derivedSkill.estimated,
      isBop,
      taughtBy,
      taughtByNames: taughtBy.map(id => ctx.names.get(id) || `Recipe item #${id}`),
      yieldQty,
      cooldownHours,
      cooldownDays,
      materials,
      usesVendorReagent,
      cost,
      floor: productFloor,
      market: !isBop && product ? product.market || null : null,
      vendorSellValue,
      vendorBeatsAh,
      gross,
      net,
      profit,
      roi: profit === null || cost === null ? null : profit / cost,
      demand,
      saleRate: !isBop && product && Number.isFinite(product.saleRate) ? product.saleRate : null,
      stockQty: !isBop && product ? product.qty : null,
      stockSource: house === "local" ? "local-peak" : "online",
      stockDays,
      dailyPotential,
      cutPercent,
      house,
      deposit24h: classicAhDeposit24h(unitSellback, house === "neutral" ? "neutral" : "horde"),
      med14d: hMed,
      anomaly: (() => {
        if (isBop || vendorBeatsAh) return { level: "ok" as const, ratio: null, reason: "" };
        const base = detectPriceAnomaly(
          product?.floor,
          product?.market,
          product?.median,
          product?.change24,
          isHordeSide ? hMed : null,
          allianceFloor
        );
        // Catch thin 0-demand troll listings (e.g., Bottomless Bag 1 listed at 2.9x-3.1x Alliance AH)
        if (
          base.level !== "spike" &&
          isHordeSide &&
          product &&
          product.demand < 0.25 &&
          product.qty <= 2 &&
          allianceFloor &&
          allianceFloor > 0 &&
          product.floor > allianceFloor * 2.5
        ) {
          const allyRatio = product.floor / allianceFloor;
          return {
            level: "spike" as const,
            ratio: allyRatio,
            reason: `Low-demand thin listing (${product.qty} listed, ${product.demand.toFixed(2)}/d) priced ${allyRatio.toFixed(1)}× Alliance AH (${copper(allianceFloor)}).`
          };
        }
        // Catch 1.15x-1.64x buyout resets where crafting loses gold once AH reverts to its 14d median
        if (
          base.level !== "spike" &&
          isHordeSide &&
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
  hideBop?: boolean;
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
        (!filters.hideBop || !item.isBop) &&
        (!filters.hideSpikes || item.anomaly.level !== "spike") &&
        (!filters.profitableOnly || (item.profit !== null && item.profit > 0)) &&
        (profession === "all" || item.profession === profession) &&
        (source === "all" ||
          (source === "trainer" && item.taughtBy.length === 0) ||
          (source === "item" && item.taughtBy.length > 0) ||
          (source === "durotar" && getDurotarFavorInfo(item.name, item.profession) !== null)) &&
        (!query ||
          `${item.name} ${item.recipeName} ${item.id} ${item.recipeId || ""} ${item.spell || ""} ${item.taughtBy.join(" ")} ${item.materials.map(material => `${material.name} ${material.id} ${material.craftIngredients?.map(ing => `${ing.name} ${ing.id}`).join(" ") || ""}`).join(" ")}`
            .toLowerCase()
            .includes(query)) &&
        (minProfit === null || (item.profit !== null && item.profit >= minProfit)) &&
        // Profitable vendor-sellback crafts don't rely on AH demand, sale rate, or AH stock days
        ((item.vendorBeatsAh && item.profit !== null && item.profit > 0) ||
          ((minDaily === null || (item.demand !== null && item.demand >= minDaily)) &&
            (minSaleRate === 0 || (item.saleRate !== null && item.saleRate >= minSaleRate)) &&
            (maxStockDays === Infinity || (item.stockDays !== null && item.stockDays <= maxStockDays)))) &&
        // Max-skill crafters (300+) can craft recipes whose skill metadata is null in the feed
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
