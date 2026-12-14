import { CRAFTING_PROFESSIONS } from "./crafting.ts";
import type {
  AuctionScan,
  CraftingProfession,
  CraftingRecipeFeed,
  ItemCatalog,
  SellbackCatalog,
  VendorCatalog
} from "./types.ts";

export type TooltipLineTone =
  | "title"
  | "gold"
  | "green"
  | "white"
  | "muted"
  | "amber"
  | "split"
  | "sellprice"
  | "divider";

export interface TooltipLine {
  tone: TooltipLineTone;
  text: string;
  rightText?: string;
  quality?: number;
  copperValue?: number;
}

export interface ParsedItemTooltip {
  id: number;
  name: string;
  quality: number;
  icon: string;
  source: "umbral" | "forever";
  lines: TooltipLine[];
}

export interface ForeverTooltipContext {
  onlineScan: AuctionScan | null;
  vendors: VendorCatalog | null;
  sellbacks: SellbackCatalog | null;
  recipeData: CraftingRecipeFeed | null;
  itemCatalog: ItemCatalog | null;
  hordeHouseId?: number;
}

const ITEM_CLASS_LABELS: Readonly<Record<number, string>> = Object.freeze({
  0: "Consumable",
  1: "Container",
  2: "Weapon",
  4: "Armor",
  5: "Reagent",
  6: "Projectile",
  7: "Trade Goods",
  9: "Recipe",
  12: "Quest Item",
  15: "Miscellaneous"
});

export interface UmbralTooltipLine {
  t?: string;
  r?: string;
  c?: string;
  k?: string;
  m?: number;
}

export interface UmbralTooltipPayload {
  id?: number;
  name?: string;
  q?: number;
  icon?: string;
  lines?: UmbralTooltipLine[];
  price?: { minp?: number; mkt?: number; qty?: number; ts?: number };
}

/**
 * Parses Umbral Market's native WoW Forever tooltip JSON (`/api/forever/v1/item/{id}/tooltip`),
 * supporting both classic items and 200,000+ WoW Forever custom items.
 */
export function parseUmbralTooltipPayload(
  id: number,
  payload: UmbralTooltipPayload,
  verifiedSellback?: number | null
): ParsedItemTooltip {
  const name = String(payload.name || `Item #${id}`);
  const quality = Number.isFinite(Number(payload.q)) ? Number(payload.q) : 1;
  const icon = String(payload.icon || "");
  const lines: TooltipLine[] = [{ tone: "title", text: name, quality }];
  const overrideSell =
    verifiedSellback != null && Number.isSafeInteger(verifiedSellback) && verifiedSellback > 0
      ? verifiedSellback
      : null;

  for (const row of payload.lines || []) {
    if (row.k === "hr" || row.k === "sp") {
      lines.push({ tone: "divider", text: "" });
      continue;
    }
    if (row.k === "money" && typeof row.m === "number" && row.m > 0) {
      const label = (row.t || "Sell Price").replace(/:\s*$/, "");
      const copperValue = /^sell price$/i.test(label) && overrideSell !== null ? overrideSell : row.m;
      lines.push({
        tone: "sellprice",
        text: label,
        copperValue
      });
      continue;
    }
    const text = String(row.t || "").trim();
    const rightText = row.r ? String(row.r).trim() : undefined;
    if (!text && !rightText) continue;
    if (rightText) {
      lines.push({ tone: "split", text, rightText });
      continue;
    }
    const tone: TooltipLineTone =
      row.c === "g"
        ? "green"
        : row.c === "y"
          ? "gold"
          : row.c === "gr"
            ? "muted"
            : row.c === "r"
              ? "amber"
              : row.k === "desc" || row.k === "set"
                ? "amber"
                : "white";
    lines.push({ tone, text });
  }

  if (payload.price?.minp && payload.price.minp > 0) {
    lines.push({ tone: "divider", text: "" });
    lines.push({
      tone: "sellprice",
      text: `Horde AH (${payload.price.qty ?? 1} listed)`,
      copperValue: payload.price.minp
    });
  }

  return {
    id,
    name,
    quality,
    icon,
    source: "umbral",
    lines: lines.slice(0, 28)
  };
}

/**
 * Builds a rich WoW-style fallback tooltip for WoW Forever custom items
 * (items not present on Classic Era Wowhead, e.g. IDs >= 200000).
 */
export function buildForeverFallbackTooltip(
  id: number,
  fallbackMeta: { name?: string; quality?: number; icon?: string },
  ctx: ForeverTooltipContext
): ParsedItemTooltip {
  let name = fallbackMeta.name || `Item #${id}`;
  let quality = fallbackMeta.quality ?? 1;
  let icon = fallbackMeta.icon || "";
  let ilvl: number | null = null;
  let reqLevel: number | null = null;
  let itemClassLabel = "";

  // Look up item metadata from live Umbral scan
  if (ctx.onlineScan && Array.isArray(ctx.onlineScan.fields)) {
    const idx = Object.fromEntries(ctx.onlineScan.fields.map((f, i) => [f, i]));
    for (const row of ctx.onlineScan.rows) {
      if (Number(row[idx.id]) !== id) continue;
      if ((idx.bkey !== undefined && row[idx.bkey]) || (idx.sfx !== undefined && row[idx.sfx])) continue;
      if (idx.name !== undefined && row[idx.name]) name = String(row[idx.name]);
      if (idx.q !== undefined && row[idx.q] != null) quality = Number(row[idx.q]) || quality;
      if (idx.icon !== undefined && row[idx.icon]) icon = String(row[idx.icon]);
      if (idx.ilvl !== undefined && Number(row[idx.ilvl]) > 0) ilvl = Number(row[idx.ilvl]);
      if (idx.req !== undefined && Number(row[idx.req]) > 0) reqLevel = Number(row[idx.req]);
      if (idx.cls !== undefined && row[idx.cls] != null) {
        itemClassLabel = ITEM_CLASS_LABELS[Number(row[idx.cls])] || "";
      }
      break;
    }
  }

  const catalogNames = new Map<number, string>();
  if (ctx.itemCatalog?.items) {
    for (const [cid, cname, ccls] of ctx.itemCatalog.items) {
      catalogNames.set(Number(cid), String(cname));
      if (Number(cid) === id) {
        if (!fallbackMeta.name || name === `Item #${id}`) name = String(cname);
        if (!itemClassLabel && ccls) itemClassLabel = String(ccls);
      }
    }
  }

  const lines: TooltipLine[] = [{ tone: "title", text: name, quality }];
  if (ilvl !== null || itemClassLabel) {
    lines.push({
      tone: "split",
      text: itemClassLabel || "WoW Forever Item",
      rightText: ilvl ? `Item Level ${ilvl}` : "WoW Forever"
    });
  } else {
    lines.push({ tone: "gold", text: "WoW Forever Custom Item" });
  }
  if (reqLevel !== null && reqLevel > 1) {
    lines.push({ tone: "white", text: `Requires Level ${reqLevel}` });
  }

  // Check if this item teaches a recipe OR is crafted by a recipe
  const recipes = ctx.recipeData?.recipes || [];
  const taughtRecipe = recipes.find(
    r =>
      Number(r.recipe) === id ||
      (Array.isArray(r.taught_by) && r.taught_by.some(tid => Number(tid) === id))
  );
  const producedBy = !taughtRecipe
    ? recipes.find(r => Number(r.product) === id)
    : undefined;

  if (taughtRecipe) {
    const profLabel =
      CRAFTING_PROFESSIONS[taughtRecipe.profession as CraftingProfession] ||
      taughtRecipe.profession;
    if (taughtRecipe.skill) {
      lines.push({ tone: "amber", text: `Requires ${profLabel} (${taughtRecipe.skill})` });
    }
    const productName =
      (taughtRecipe.product ? catalogNames.get(Number(taughtRecipe.product)) : null) ||
      taughtRecipe.name ||
      name.replace(/^(Recipe|Pattern|Plans|Schematic|Formula|Manual):\s*/i, "");
    lines.push({
      tone: "green",
      text: `Use: Teaches you how to craft ${productName}.`
    });
    if (Array.isArray(taughtRecipe.reagents) && taughtRecipe.reagents.length > 0) {
      const matText = taughtRecipe.reagents
        .map(([rid, qty]) => `${catalogNames.get(Number(rid)) || `Item #${rid}`}${qty > 1 ? ` (${qty})` : ""}`)
        .join(", ");
      lines.push({ tone: "divider", text: "" });
      lines.push({ tone: "muted", text: `Requires ${matText}` });
    }
  } else if (producedBy) {
    const profLabel =
      CRAFTING_PROFESSIONS[producedBy.profession as CraftingProfession] ||
      producedBy.profession;
    lines.push({
      tone: "green",
      text: `Crafted via ${profLabel}${producedBy.skill ? ` (${producedBy.skill})` : ""}${producedBy.qty && producedBy.qty > 1 ? ` · yields ×${producedBy.qty}` : ""}.`
    });
    if (Array.isArray(producedBy.reagents) && producedBy.reagents.length > 0) {
      const matText = producedBy.reagents
        .map(([rid, qty]) => `${catalogNames.get(Number(rid)) || `Item #${rid}`}${qty > 1 ? ` (${qty})` : ""}`)
        .join(", ");
      lines.push({ tone: "muted", text: `Reagents: ${matText}` });
    }
  } else if (/^Craftsman's Writ:/i.test(name)) {
    lines.push({
      tone: "green",
      text: "Use: Begins a Light's Hope Chapel Craftsman's Writ turn-in quest for Argent Dawn reputation & Insignias."
    });
  } else if (/^Waylaid Crate:/i.test(name)) {
    lines.push({
      tone: "green",
      text: "Supply crate turned in for faction Supply Officer reputation and bonus coin."
    });
  }

  const vendorBuy = ctx.vendors?.[id]?.price;
  if (vendorBuy && Number.isSafeInteger(vendorBuy) && vendorBuy > 0) {
    lines.push({ tone: "sellprice", text: "Vendor Cost", copperValue: vendorBuy });
  }
  const sellback = ctx.sellbacks?.values?.[id]?.[0];
  if (sellback && Number.isSafeInteger(sellback) && sellback > 0) {
    lines.push({ tone: "sellprice", text: "Sell Price", copperValue: sellback });
  }

  return { id, name, quality, icon, source: "forever", lines };
}

const TOOLTIP_TTL_MS = 15 * 60_000;
const tooltipCache = new Map<number, { at: number; data: ParsedItemTooltip }>();
const inflight = new Map<number, Promise<ParsedItemTooltip>>();

export function clearTooltipCache(): void {
  tooltipCache.clear();
}

export function getCachedTooltip(id: number): ParsedItemTooltip | undefined {
  const hit = tooltipCache.get(id);
  if (!hit) return undefined;
  if (Date.now() - hit.at > TOOLTIP_TTL_MS) {
    tooltipCache.delete(id);
    return undefined;
  }
  return hit.data;
}

export async function fetchItemTooltip(
  id: number,
  fallbackMeta: { name?: string; quality?: number; icon?: string },
  ctx: ForeverTooltipContext
): Promise<ParsedItemTooltip> {
  const cached = getCachedTooltip(id);
  if (cached) return cached;

  const existing = inflight.get(id);
  if (existing) return existing;

  const promise = (async (): Promise<ParsedItemTooltip> => {
    try {
      const houseId = ctx.hordeHouseId ?? 113;
      const res = await fetch(
        `https://umbralmarket.com/api/forever/v1/item/${id}/tooltip?region=eu&house=${houseId}`,
        { cache: "default" }
      );
      if (res.ok) {
        const data = (await res.json()) as UmbralTooltipPayload;
        if (data && Array.isArray(data.lines) && data.lines.length > 0) {
          const verifiedSellback = ctx.sellbacks?.values?.[id]?.[0] ?? null;
          const parsed = parseUmbralTooltipPayload(id, data, verifiedSellback);
          tooltipCache.set(id, { at: Date.now(), data: parsed });
          return parsed;
        }
      }
    } catch {
      // Network offline or blocked; fall back cleanly to local Forever tooltip
    }

    const fallback = buildForeverFallbackTooltip(id, fallbackMeta, ctx);
    tooltipCache.set(id, { at: Date.now(), data: fallback });
    return fallback;
  })().finally(() => {
    inflight.delete(id);
  });

  inflight.set(id, promise);
  return promise;
}
