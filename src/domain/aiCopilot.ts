import type { ViewId } from "../components/CommandPalette.tsx";
import {
  dealCraftingCategory,
  dealCraftingSlot,
  isCraftingDealLiquid
} from "./crafting.ts";
import type { DisenchantDeal } from "./disenchant.ts";
import type {
  DurotarSupplyReport
} from "./durotarSupply.ts";
import type { DarkmoonMarketReport } from "./events.ts";
import type { ItemHistorySummary } from "./history.ts";
import { searchItemLookup } from "./lookup.ts";
import { effectiveVendorCost } from "./money.ts";
import type { RareVendorSpawnRow } from "./rareVendors.ts";
import type { SniperDeal } from "./sniper.ts";
import { vendorWaypoint } from "./vendorWaypoints.ts";
import type {
  CraftingCategory,
  CraftingDeal,
  CraftingSlot,
  CrossHouseDeal,
  HouseKey,
  LookupItem,
  OpportunityItem,
  PriceSourceKey,
  ReverseOpportunityItem,
  VendorCatalog
} from "./types.ts";

export const GEMINI_KEY_STORAGE = "vl_gemini_api_key";
export const GEMINI_MODEL_STORAGE = "vl_gemini_model";

export const COPILOT_MODELS = [
  { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash-Lite (Fast · Default)" },
  { id: "gemini-3.8-flash", label: "Gemini 3.8 Flash (Smart)" },
  { id: "gemini-3-flash-preview", label: "Gemini 3 Flash Preview" }
] as const;

export type CopilotModelId = (typeof COPILOT_MODELS)[number]["id"];

export interface CopilotAction {
  label: string;
  view: ViewId;
  craftingMode?: "all" | "ah" | "de" | "cooldowns";
  craftingCategory?: "all" | CraftingCategory;
  craftingSlot?: "all" | CraftingSlot;
  lookupQuery?: string;
  eventsTab?: "darkmoon" | "durotar";
}

export interface CopilotMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  toolsUsed?: string[];
  actions?: CopilotAction[];
  error?: boolean;
}

export interface CopilotNavigationActions {
  navigateView: (view: ViewId) => void;
  setCraftingFilters: (opts: {
    mode?: "all" | "ah" | "de" | "cooldowns";
    category?: "all" | CraftingCategory;
    slot?: "all" | CraftingSlot;
  }) => void;
  openLookup: (query: string) => void;
  setEventsTab: (tab: "darkmoon" | "durotar") => void;
}

export interface CopilotContext {
  lookupItems: LookupItem[];
  opportunities: OpportunityItem[];
  reverseOpportunities: ReverseOpportunityItem[];
  hordeCraftingDeals: CraftingDeal[];
  craftDeShuffles: DisenchantDeal[];
  crossHouseDeals: CrossHouseDeal[];
  sniperDeals: SniperDeal[];
  disenchantSnipes: DisenchantDeal[];
  bwDisenchantSnipes?: DisenchantDeal[];
  rareVendorSpawns: RareVendorSpawnRow[];
  durotarSupplyReport: DurotarSupplyReport | null;
  darkmoonReport: DarkmoonMarketReport | null;
  vendors: VendorCatalog | null;
  houseFloors: Map<number, Partial<Record<HouseKey, number>>>;
  historyMap: Map<number, ItemHistorySummary>;
  prefs: {
    honoredDiscount: boolean;
    useVendorReagents: boolean;
    arcaneSalvager: boolean;
    hideSpikes: boolean;
    hideAllianceVendors: boolean;
  };
  snapshotMeta: {
    source: PriceSourceKey;
    ts: number | null;
    trackedCount: number;
  };
  actions: CopilotNavigationActions;
}

export type ProxyStatusState = "ready" | "unconfigured" | "unavailable" | "error";

export interface ProxyStatus {
  available: boolean;
  configured: boolean;
  status: ProxyStatusState;
  error?: string;
  defaultModel?: string;
}

export function formatCopperPlain(copper: number | null | undefined): string {
  if (copper === null || copper === undefined || !Number.isFinite(copper)) return "—";
  const rounded = Math.round(copper);
  const sign = rounded < 0 ? "-" : "";
  const abs = Math.abs(rounded);
  const g = Math.floor(abs / 10_000);
  const s = Math.floor((abs % 10_000) / 100);
  const c = abs % 100;
  const parts: string[] = [];
  if (g > 0) parts.push(`${g}g`);
  if (s > 0 || g > 0) parts.push(`${g > 0 && s < 10 ? "0" : ""}${s}s`);
  if (g === 0 && (c > 0 || parts.length === 0)) parts.push(`${c}c`);
  return `${sign}${parts.join(" ")}`;
}

function clampLimit(raw: unknown, fallback = 8, max = 15): number {
  const n = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.min(max, Math.max(1, Math.floor(n)));
}

function asNumber(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

function asQuery(raw: unknown): string {
  return typeof raw === "string" ? raw.trim().toLowerCase() : "";
}

export const GEMINI_TOOL_DECLARATIONS = [
  {
    name: "search_items",
    description:
      "Search tracked WoW Forever EU PvP items by name or numeric item ID. Returns Horde/Alliance/Blackwater AH floors, 24h & 14d medians, sales/day, stock days, and NPC vendor cost.",
    parameters: {
      type: "OBJECT",
      properties: {
        query: { type: "STRING", description: "Item name substring or numeric item ID." },
        limit: { type: "INTEGER", description: "Max results (default 8, max 15)." }
      },
      required: ["query"]
    }
  },
  {
    name: "query_flips",
    description:
      "Query live Vendor-to-AH flips (fast liquid flips or full vendor catalog) or AH-to-Vendor 0%-cut instant sellbacks.",
    parameters: {
      type: "OBJECT",
      properties: {
        mode: {
          type: "STRING",
          enum: ["fast", "all_vendor", "reverse"],
          description: "'fast' = liquid flips sorted by daily gold velocity; 'all_vendor' = all vendor-to-AH items; 'reverse' = AH->Vendor 0%-cut profits."
        },
        minProfitGold: { type: "NUMBER", description: "Minimum profit per unit in gold (e.g., 0.5 for 50s)." },
        maxStockDays: { type: "NUMBER", description: "Maximum supply days (e.g., 7 for <=7d)." },
        query: { type: "STRING", description: "Optional name or vendor filter." },
        limit: { type: "INTEGER", description: "Max rows to return (default 8, max 15)." }
      }
    }
  },
  {
    name: "query_crafting",
    description:
      "Query profitable WoW Forever recipes across Craft->AH, Craft->DE (with Arcane Salvager awareness), or Cooldowns. Can filter by profession, category, slot, max mat cost, or min profit.",
    parameters: {
      type: "OBJECT",
      properties: {
        mode: {
          type: "STRING",
          enum: ["ah", "de", "cooldowns"],
          description: "'ah' = Craft->AH profit, 'de' = Craft->DE profit, 'cooldowns' = cooldown recipes only (Mooncloth, Salt, Arcanite)."
        },
        profession: {
          type: "STRING",
          description: "Optional profession (alchemy, blacksmithing, enchanting, engineering, leatherworking, tailoring, cooking, first-aid, mining)."
        },
        category: {
          type: "STRING",
          enum: ["all", "armor", "weapon", "bag", "consumable", "trade-goods", "enchant"],
          description: "Optional category filter."
        },
        slot: {
          type: "STRING",
          description: "Optional gear slot (head, shoulder, chest, wrist, hands, waist, legs, feet, back, offhand, weapon-1h, weapon-2h, ranged)."
        },
        maxMatCostGold: { type: "NUMBER", description: "Max material cost in gold." },
        minProfitGold: { type: "NUMBER", description: "Minimum profit in gold." },
        query: { type: "STRING", description: "Optional recipe/item substring." },
        limit: { type: "INTEGER", description: "Max rows to return (default 8, max 15)." }
      }
    }
  },
  {
    name: "query_cross_house",
    description:
      "Query three-house EU PvP arbitrage routes between Booty Bay Neutral (Blackwater) and Horde (filtered against ghost traps via 14d BW sellability).",
    parameters: {
      type: "OBJECT",
      properties: {
        direction: {
          type: "STRING",
          enum: ["bw_to_horde", "horde_to_bw", "all"],
          description: "Arbitrage route direction."
        },
        minProfitGold: { type: "NUMBER", description: "Minimum net profit in gold." },
        query: { type: "STRING", description: "Optional item name filter." },
        limit: { type: "INTEGER", description: "Max rows to return (default 8, max 15)." }
      }
    }
  },
  {
    name: "query_sniper",
    description:
      "Query live Sniper deals: underpriced BoE gear snipes, AH->Disenchant flips (Horde and Blackwater->Horde at 5% Horde mat cut), or Limited-Stock Rare Vendor spawns with /way coordinates.",
    parameters: {
      type: "OBJECT",
      properties: {
        kind: {
          type: "STRING",
          enum: ["gear", "de", "rare_vendors"],
          description: "'gear' = BoE snipes, 'de' = AH->DE gear flips, 'rare_vendors' = rare limited-stock vendor recipes."
        },
        house: {
          type: "STRING",
          enum: ["all", "horde", "blackwater"],
          description: "For kind='de': filter buy auction house ('all', 'horde', or 'blackwater' buying BW gear and selling DE mats on Horde)."
        },
        minProfitGold: { type: "NUMBER", description: "Minimum net profit in gold." },
        minDiscountPct: { type: "NUMBER", description: "Minimum discount percentage (for BoE gear snipes)." },
        query: { type: "STRING", description: "Optional name filter." },
        limit: { type: "INTEGER", description: "Max rows to return (default 8, max 15)." }
      }
    }
  },
  {
    name: "query_rep_and_events",
    description:
      "Query Durotar Supply & Logistics reputation (cheapest empty Waylaid crates, cheapest fills, Forgery loop cost per 50 rep, cheapest Craftsman's Writs) and Darkmoon Faire card/turn-in arbitrage.",
    parameters: {
      type: "OBJECT",
      properties: {
        focus: {
          type: "STRING",
          enum: ["durotar", "darkmoon", "all"],
          description: "Which event/reputation data to summarize."
        }
      }
    }
  },
  {
    name: "navigate_app",
    description:
      "Open a desk or apply filters directly inside the Vendor Ledger UI when the user asks to go somewhere, inspect an item, or open a filtered view.",
    parameters: {
      type: "OBJECT",
      properties: {
        view: {
          type: "STRING",
          enum: [
            "trade",
            "opportunities",
            "reverse",
            "crafting",
            "cross",
            "sniper",
            "events",
            "timing",
            "goal",
            "ledger",
            "watchlist",
            "lookup"
          ],
          description: "Target view ID."
        },
        craftingMode: {
          type: "STRING",
          enum: ["all", "ah", "de", "cooldowns"],
          description: "Optional Crafting tab mode."
        },
        craftingCategory: {
          type: "STRING",
          description: "Optional Crafting category ('all', 'armor', 'weapon', 'bag', 'consumable', 'trade-goods', 'enchant')."
        },
        craftingSlot: {
          type: "STRING",
          description: "Optional Crafting gear slot (e.g., 'head', 'chest', 'hands', 'feet', 'weapon-1h')."
        },
        lookupQuery: {
          type: "STRING",
          description: "Optional item name/ID to pre-fill Item Lookup."
        },
        eventsTab: {
          type: "STRING",
          enum: ["darkmoon", "durotar"],
          description: "Optional tab when opening Rep & Events."
        }
      },
      required: ["view"]
    }
  }
];

const VALID_CRAFTING_CATEGORIES = new Set<string>([
  "all",
  "armor",
  "weapon",
  "bag",
  "consumable",
  "trade-goods",
  "enchant",
  "other"
]);

const VALID_CRAFTING_SLOTS = new Set<string>([
  "all",
  "head",
  "shoulder",
  "chest",
  "wrist",
  "hands",
  "waist",
  "legs",
  "feet",
  "back",
  "offhand",
  "weapon-1h",
  "weapon-2h",
  "ranged",
  "jewelry",
  "bag",
  "consumable",
  "trade-goods",
  "enchant",
  "other"
]);

const VIEW_LABELS: Record<ViewId, string> = {
  trade: "Flips",
  opportunities: "Vendor Catalog",
  reverse: "AH → Vendor",
  crafting: "Crafting",
  cross: "Cross-House",
  sniper: "Sniper",
  events: "Rep & Events",
  timing: "Sell Timing",
  goal: "Gold Goal",
  ledger: "My Ledger",
  watchlist: "Watchlist",
  lookup: "Item Lookup"
};

export interface ToolExecutionOutput {
  result: Record<string, unknown>;
  action?: CopilotAction;
}

export function executeCopilotTool(
  name: string,
  args: Record<string, unknown>,
  ctx: CopilotContext
): ToolExecutionOutput {
  if (name === "search_items") {
    const query = typeof args.query === "string" ? args.query.trim() : "";
    const limit = clampLimit(args.limit, 8, 15);
    const matches = searchItemLookup(ctx.lookupItems, query).slice(0, limit);
    return {
      result: {
        count: matches.length,
        items: matches.map(item => {
          const horde = item.prices.horde;
          const ally = item.prices.alliance;
          const bw = item.prices.neutral?.floor ?? ctx.houseFloors.get(item.id)?.neutral;
          const hist = ctx.historyMap.get(item.id);
          const v = ctx.vendors?.[item.id];
          const wp = v ? vendorWaypoint({ id: item.id, vendorNpc: v.npc }, ctx.vendors) : null;
          return {
            id: item.id,
            name: item.name,
            category: item.category,
            hordeFloor: formatCopperPlain(horde?.floor),
            hordeMarket: formatCopperPlain(horde?.market),
            hordeQty: horde?.qty ?? 0,
            salesPerDay: horde ? Number(horde.demand.toFixed(1)) : 0,
            allianceFloor: formatCopperPlain(ally?.floor),
            blackwaterFloor: formatCopperPlain(bw),
            med14d: formatCopperPlain(hist?.med14d),
            trend7dPct: hist?.trend7dPct ?? null,
            vendorBuyCost: v ? formatCopperPlain(effectiveVendorCost(v.price, ctx.prefs.honoredDiscount)) : null,
            vendorNpc: wp?.name ?? null,
            vendorZone: wp?.zone ?? null
          };
        })
      }
    };
  }

  if (name === "query_flips") {
    const mode = typeof args.mode === "string" ? args.mode : "fast";
    const minProfitCopper = (asNumber(args.minProfitGold) ?? 0) * 10_000;
    const maxStockDays = asNumber(args.maxStockDays);
    const query = asQuery(args.query);
    const limit = clampLimit(args.limit, 8, 15);

    if (mode === "reverse") {
      const rows = ctx.reverseOpportunities
        .filter(r => {
          if (r.profit < minProfitCopper) return false;
          if (query && !r.name.toLowerCase().includes(query)) return false;
          return true;
        })
        .sort((a, b) => b.totalProfit - a.totalProfit)
        .slice(0, limit)
        .map(r => ({
          id: r.id,
          name: r.name,
          category: r.category,
          ahBuyout: formatCopperPlain(r.ah),
          npcSellback: formatCopperPlain(r.sell),
          profitEach: formatCopperPlain(r.profit),
          totalProfit: formatCopperPlain(r.totalProfit),
          roiPct: Math.round(r.roi * 100),
          listedQty: r.qty
        }));
      return { result: { mode: "reverse", count: rows.length, deals: rows } };
    }

    const rows = ctx.opportunities
      .filter(d => {
        if (ctx.prefs.hideAllianceVendors && d.allianceOnlyVendor) return false;
        if (ctx.prefs.hideSpikes && d.anomaly.level === "spike") return false;
        if (d.profit === null || d.profit <= 0 || d.profit < minProfitCopper) return false;
        if (mode === "fast") {
          if (d.limitedStock) return false;
          if (d.demand < 5 || (d.stockDays !== null && d.stockDays > (maxStockDays ?? 7))) return false;
        } else if (maxStockDays !== null && d.stockDays !== null && d.stockDays > maxStockDays) {
          return false;
        }
        if (query) {
          const wp = vendorWaypoint({ id: d.id, vendorNpc: d.vendorNpc }, ctx.vendors);
          const hay = `${d.name} ${wp?.name ?? ""} ${wp?.zone ?? ""}`.toLowerCase();
          if (!hay.includes(query)) return false;
        }
        return true;
      })
      .sort((a, b) =>
        mode === "fast"
          ? (b.profit ?? 0) * b.demand - (a.profit ?? 0) * a.demand
          : (b.profit ?? 0) - (a.profit ?? 0)
      )
      .slice(0, limit)
      .map(d => {
        const wp = vendorWaypoint({ id: d.id, vendorNpc: d.vendorNpc }, ctx.vendors);
        const vendorLabel = wp?.name ? (wp.zone ? `${wp.name} (${wp.zone})` : wp.name) : null;
        return {
          id: d.id,
          name: d.name,
          category: d.category,
          vendorNpc: vendorLabel,
          vendorCost: formatCopperPlain(d.cost),
          hordeFloor: formatCopperPlain(d.ah),
          profitEach: formatCopperPlain(d.profit),
          roiPct: d.roi !== null ? Math.round(d.roi * 100) : null,
          salesPerDay: Number(d.demand.toFixed(1)),
          stockDays: d.stockDays !== null ? Number(d.stockDays.toFixed(1)) : null,
          dailyPotential: formatCopperPlain(Math.round((d.profit ?? 0) * d.demand))
        };
      });

    return { result: { mode, count: rows.length, deals: rows } };
  }

  if (name === "query_crafting") {
    const mode = typeof args.mode === "string" ? args.mode : "ah";
    const profession = asQuery(args.profession);
    const category = typeof args.category === "string" ? args.category : "all";
    const slot = typeof args.slot === "string" ? args.slot : "all";
    const maxMatCostCopper = asNumber(args.maxMatCostGold) !== null ? (asNumber(args.maxMatCostGold) ?? 0) * 10_000 : null;
    const minProfitCopper = (asNumber(args.minProfitGold) ?? 0) * 10_000;
    const query = asQuery(args.query);
    const limit = clampLimit(args.limit, 8, 15);

    if (mode === "de") {
      const rows = ctx.craftDeShuffles
        .filter(d => {
          if (d.profit <= 0 || d.profit < minProfitCopper) return false;
          if (maxMatCostCopper !== null && d.cost > maxMatCostCopper) return false;
          if (profession && (d.profession || "").toLowerCase() !== profession) return false;
          if (slot !== "all" && d.slot !== slot) return false;
          if (category !== "all" && category !== d.category) return false;
          if (query && !d.name.toLowerCase().includes(query)) return false;
          return true;
        })
        .sort((a, b) => b.profit - a.profit)
        .slice(0, limit)
        .map(d => ({
          id: d.id,
          name: d.name,
          profession: d.profession,
          slot: d.slotLabel || d.category,
          arcaneSalvager: Boolean(d.arcaneSalvager),
          craftCost: formatCopperPlain(d.cost),
          expectedDeNet: formatCopperPlain(d.expectedDeNet),
          profit: formatCopperPlain(d.profit),
          roiPct: Math.round(d.roi * 100),
          primaryMat: d.primaryMatName,
          reagents: d.reagentsSummary || null
        }));
      return { result: { mode: "de", salvagerActive: ctx.prefs.arcaneSalvager, count: rows.length, deals: rows } };
    }

    const rows = ctx.hordeCraftingDeals
      .filter(d => {
        if (d.isBop || d.profit === null || d.profit <= 0 || d.profit < minProfitCopper) return false;
        if (ctx.prefs.hideSpikes && d.anomaly.level === "spike") return false;
        if (mode === "cooldowns" && !d.cooldownHours) return false;
        if (profession && d.profession.toLowerCase() !== profession) return false;
        if (category !== "all" && dealCraftingCategory(d) !== category) return false;
        if (slot !== "all" && dealCraftingSlot(d) !== slot) return false;
        if (maxMatCostCopper !== null && d.cost !== null && d.cost > maxMatCostCopper) return false;
        if (query && !d.name.toLowerCase().includes(query) && !d.recipeName.toLowerCase().includes(query)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => (b.profit ?? 0) - (a.profit ?? 0))
      .slice(0, limit)
      .map(d => ({
        id: d.productId ?? d.id,
        name: d.name,
        profession: d.profession,
        category: dealCraftingCategory(d),
        slot: dealCraftingSlot(d),
        liquid: isCraftingDealLiquid(d),
        cooldownDays: d.cooldownDays,
        matCost: formatCopperPlain(d.cost),
        sellPrice: formatCopperPlain(d.floor),
        profit: formatCopperPlain(d.profit),
        roiPct: d.roi !== null ? Math.round(d.roi * 100) : null,
        salesPerDay: d.demand !== null ? Number(d.demand.toFixed(1)) : null,
        stockDays: d.stockDays !== null ? Number(d.stockDays.toFixed(1)) : null,
        materials: d.materials.slice(0, 5).map(m => `${m.quantity}x ${m.name} (${formatCopperPlain(m.subtotal)})`)
      }));

    return { result: { mode, count: rows.length, deals: rows } };
  }

  if (name === "query_cross_house") {
    const direction = typeof args.direction === "string" ? args.direction : "all";
    const minProfitCopper = (asNumber(args.minProfitGold) ?? 0) * 10_000;
    const query = asQuery(args.query);
    const limit = clampLimit(args.limit, 8, 15);

    const rows = ctx.crossHouseDeals
      .filter(d => {
        if (d.sellability === "ghost") return false;
        if (d.profit < minProfitCopper) return false;
        if (direction === "bw_to_horde" && !(d.buyHouse === "neutral" && d.sellHouse === "horde")) return false;
        if (direction === "horde_to_bw" && !(d.buyHouse === "horde" && d.sellHouse === "neutral")) return false;
        if (query && !d.name.toLowerCase().includes(query)) return false;
        return true;
      })
      .sort((a, b) => b.profit - a.profit)
      .slice(0, limit)
      .map(d => ({
        id: d.id,
        name: d.name,
        route: `${d.buyHouse} -> ${d.sellHouse}`,
        buyPrice: formatCopperPlain(d.buy),
        resalePrice: formatCopperPlain(d.resale),
        profitAfterCut: formatCopperPlain(d.profit),
        roiPct: Math.round(d.roi * 100),
        sellability: d.sellability,
        salesPerDay: d.demand ? Number(d.demand.toFixed(1)) : 0,
        note: d.sellabilityReason
      }));

    return { result: { direction, count: rows.length, deals: rows } };
  }

  if (name === "query_sniper") {
    const kind = typeof args.kind === "string" ? args.kind : "gear";
    const minProfitCopper = (asNumber(args.minProfitGold) ?? 0) * 10_000;
    const minDiscountPct = asNumber(args.minDiscountPct) ?? 0;
    const query = asQuery(args.query);
    const limit = clampLimit(args.limit, 8, 15);

    if (kind === "de") {
      const rawHouse = typeof args.house === "string" ? args.house.toLowerCase() : "all";
      const houseFilter =
        rawHouse === "horde" || rawHouse === "blackwater" || rawHouse === "neutral"
          ? rawHouse === "neutral"
            ? "blackwater"
            : rawHouse
          : "all";
      const combined = [
        ...(houseFilter === "blackwater"
          ? []
          : ctx.disenchantSnipes.map(d => ({ ...d, buyHouse: "horde" as const }))),
        ...(houseFilter === "horde"
          ? []
          : (ctx.bwDisenchantSnipes ?? []).map(d => ({ ...d, buyHouse: "neutral" as const })))
      ];
      const rows = combined
        .filter(d => {
          if (d.profit < minProfitCopper) return false;
          if (query && !d.name.toLowerCase().includes(query)) return false;
          return true;
        })
        .sort((a, b) => b.profit - a.profit)
        .slice(0, limit)
        .map(d => ({
          id: d.id,
          name: d.name,
          ilvl: d.itemLevel,
          buyHouse: d.buyHouse === "neutral" ? "blackwater" : "horde",
          route: d.buyHouse === "neutral" ? "Blackwater -> Horde (5% cut)" : "Horde -> Horde (5% cut)",
          buyout: formatCopperPlain(d.cost),
          expectedDeNet: formatCopperPlain(d.expectedDeNet),
          profit: formatCopperPlain(d.profit),
          roiPct: Math.round(d.roi * 100),
          primaryMat: d.primaryMatName,
          arcaneSalvager: Boolean(d.arcaneSalvager)
        }));
      return {
        result: {
          kind: "de",
          house: houseFilter,
          salvagerActive: ctx.prefs.arcaneSalvager,
          count: rows.length,
          deals: rows
        }
      };
    }

    if (kind === "rare_vendors") {
      const rows = ctx.rareVendorSpawns
        .filter(r => {
          if ((r.profit ?? -Infinity) < minProfitCopper) return false;
          if (query && !r.name.toLowerCase().includes(query) && !r.zone.toLowerCase().includes(query)) return false;
          return true;
        })
        .sort((a, b) => (b.profit ?? -Infinity) - (a.profit ?? -Infinity))
        .slice(0, limit)
        .map(r => ({
          id: r.id,
          name: r.name,
          vendor: `${r.vendorName} (${r.zone})`,
          waypoint: r.waypoint,
          vendorCost: formatCopperPlain(r.vendorCost),
          ahFloor: formatCopperPlain(r.floor),
          profit: formatCopperPlain(r.profit),
          roiPct: r.roi !== null ? Math.round(r.roi * 100) : null
        }));
      return { result: { kind: "rare_vendors", count: rows.length, spawns: rows } };
    }

    const rows = ctx.sniperDeals
      .filter(d => {
        if (d.profit < minProfitCopper || d.discountPct < minDiscountPct) return false;
        if (query && !d.name.toLowerCase().includes(query)) return false;
        return true;
      })
      .sort((a, b) => b.profit - a.profit)
      .slice(0, limit)
      .map(d => ({
        id: d.id,
        name: d.name,
        category: d.category,
        ilvl: d.itemLevel,
        buyout: formatCopperPlain(d.floor),
        fairValue: formatCopperPlain(d.targetResale),
        profit: formatCopperPlain(d.profit),
        discountPct: Math.round(d.discountPct),
        roiPct: Math.round(d.roi * 100),
        salesPerDay: Number(d.demand.toFixed(1)),
        tier: d.tier,
        reason: d.reason
      }));

    return { result: { kind: "gear", count: rows.length, deals: rows } };
  }

  if (name === "query_rep_and_events") {
    const focus = typeof args.focus === "string" ? args.focus : "all";
    const out: Record<string, unknown> = { focus };

    if ((focus === "durotar" || focus === "all") && ctx.durotarSupplyReport) {
      const rep = ctx.durotarSupplyReport;
      out.durotar = {
        totalCratesListed: rep.totalCratesListed,
        totalWritsListed: rep.totalWritsListed,
        cheapestEmptyCrates: rep.cheapestEmptyCrates.slice(0, 5).map(c => ({
          id: c.id,
          name: c.name,
          crateFloor: formatCopperPlain(c.floor),
          favorPerCrate: c.favorPerCrate,
          bestFill: c.bestFill
            ? `${c.bestFill.qty}x ${c.bestFill.itemName} (${formatCopperPlain(c.bestFill.totalFillCost)})`
            : null,
          totalCratePlusFill: formatCopperPlain(c.bestFill?.totalCratePlusFill),
          copperPerFavor: formatCopperPlain(c.bestFill?.copperPerFavor)
        })),
        cheapestForgeryRoutes: rep.forgeryLoopRoutes.slice(0, 5).map(r => ({
          crateName: r.crateName,
          fillItem: `${r.fillQtyPerReceipt}x ${r.fillItemName}`,
          costPer50RepReceipt: formatCopperPlain(r.costPerReceipt),
          costToHonoredBase: formatCopperPlain(r.costToHonoredBase)
        })),
        cheapestWrits: rep.evaluatedWrits
          .filter(w => w.netBuyCost !== null)
          .slice(0, 5)
          .map(w => ({
            name: w.writName,
            tier: w.tier,
            zone: w.zone,
            npc: w.npc,
            rep: w.rep,
            buyCostNet: formatCopperPlain(w.netBuyCost),
            costPerRepNet: formatCopperPlain(w.copperPerRepBuyNet)
          })),
        runeclothPer1000Rep: formatCopperPlain(rep.runeclothCostPer1000Rep)
      };
    }

    if ((focus === "darkmoon" || focus === "all") && ctx.darkmoonReport) {
      const dmf = ctx.darkmoonReport;
      out.darkmoon = {
        buyNowCount: dmf.buyNowCount,
        topPlays: dmf.topPlays.slice(0, 6).map(p => ({
          id: p.id,
          name: p.name,
          badge: p.badge,
          buyPrice: formatCopperPlain(p.buyPrice),
          refPrice: formatCopperPlain(p.refPrice),
          estProfit: formatCopperPlain(p.estProfit),
          reason: p.reason
        })),
        cheapest1200Tickets: dmf.cheapest1200
          ? {
              name: dmf.cheapest1200.name,
              costFor1200: formatCopperPlain(dmf.cheapest1200.costFor1200Tickets)
            }
          : null,
        bestDeckSpread: dmf.bestDeckSpread
          ? {
              deckName: dmf.bestDeckSpread.deckName,
              assembleCost: formatCopperPlain(dmf.bestDeckSpread.assembleCost),
              assembleProfit: formatCopperPlain(dmf.bestDeckSpread.assembleProfit)
            }
          : null
      };
    }

    return { result: out };
  }

  if (name === "navigate_app") {
    const view = (typeof args.view === "string" && args.view in VIEW_LABELS ? args.view : "trade") as ViewId;
    const craftingMode =
      args.craftingMode === "all" ||
      args.craftingMode === "ah" ||
      args.craftingMode === "de" ||
      args.craftingMode === "cooldowns"
        ? args.craftingMode
        : undefined;
    const craftingCategory =
      typeof args.craftingCategory === "string" && VALID_CRAFTING_CATEGORIES.has(args.craftingCategory)
        ? (args.craftingCategory as "all" | CraftingCategory)
        : undefined;
    const craftingSlot =
      typeof args.craftingSlot === "string" && VALID_CRAFTING_SLOTS.has(args.craftingSlot)
        ? (args.craftingSlot as "all" | CraftingSlot)
        : undefined;
    const lookupQuery = typeof args.lookupQuery === "string" ? args.lookupQuery.trim() : undefined;
    const eventsTab =
      args.eventsTab === "darkmoon" || args.eventsTab === "durotar" ? args.eventsTab : undefined;

    if (view === "lookup" && lookupQuery) {
      ctx.actions.openLookup(lookupQuery);
    } else {
      if (view === "crafting" && (craftingMode || craftingCategory || craftingSlot)) {
        ctx.actions.setCraftingFilters({
          mode: craftingMode,
          category: craftingCategory,
          slot: craftingSlot
        });
      }
      if (view === "events" && eventsTab) {
        ctx.actions.setEventsTab(eventsTab);
      }
      ctx.actions.navigateView(view);
    }

    const parts = [`Open ${VIEW_LABELS[view]}`];
    if (craftingMode) parts.push(craftingMode.toUpperCase());
    if (craftingCategory && craftingCategory !== "all") parts.push(craftingCategory);
    if (craftingSlot && craftingSlot !== "all") parts.push(craftingSlot);
    if (eventsTab) parts.push(eventsTab === "durotar" ? "Durotar Supply" : "Darkmoon Faire");
    if (lookupQuery) parts.push(`"${lookupQuery}"`);

    const action: CopilotAction = {
      label: parts.join(" · "),
      view,
      craftingMode,
      craftingCategory,
      craftingSlot,
      lookupQuery,
      eventsTab
    };

    return {
      result: { navigated: true, view, label: action.label },
      action
    };
  }

  return { result: { error: `Unknown tool: ${name}` } };
}

export async function checkProxyStatus(fetchImpl: typeof fetch = fetch): Promise<ProxyStatus> {
  try {
    const res = await fetchImpl("/api/gemini", { cache: "no-store" });
    if (!res.ok) {
      return {
        available: false,
        configured: false,
        status: "unavailable",
        error: `Proxy returned HTTP ${res.status}`
      };
    }
    let data: { ok?: boolean; configured?: boolean; defaultModel?: string } | null = null;
    if (typeof res.text === "function") {
      const rawText = await res.text();
      try {
        data = rawText ? (JSON.parse(rawText) as { ok?: boolean; configured?: boolean; defaultModel?: string }) : null;
      } catch {
        return {
          available: false,
          configured: false,
          status: "unavailable",
          error: "Proxy endpoint returned non-JSON response"
        };
      }
    } else if (typeof res.json === "function") {
      data = (await res.json()) as { ok?: boolean; configured?: boolean; defaultModel?: string };
    }
    if (!data || typeof data !== "object") {
      return {
        available: false,
        configured: false,
        status: "unavailable",
        error: "Proxy endpoint returned empty response"
      };
    }
    const available = Boolean(data.ok);
    const configured = Boolean(data.configured);
    if (!available) {
      return {
        available: false,
        configured,
        status: "unavailable",
        error: "Proxy reported unavailable",
        defaultModel: data.defaultModel
      };
    }
    return {
      available: true,
      configured,
      status: configured ? "ready" : "unconfigured",
      defaultModel: data.defaultModel
    };
  } catch (err) {
    return {
      available: false,
      configured: false,
      status: "error",
      error: err instanceof Error ? err.message : "Failed to reach proxy"
    };
  }
}

interface GeminiPart {
  text?: string;
  thought?: boolean;
  functionCall?: { name: string; args?: Record<string, unknown> };
  functionResponse?: { name: string; response: Record<string, unknown> };
}

interface GeminiContent {
  role: "user" | "model";
  parts: GeminiPart[];
}

interface GeminiApiResponse {
  candidates?: Array<{
    content?: GeminiContent;
    finishReason?: string;
    finishMessage?: string;
  }>;
  promptFeedback?: {
    blockReason?: string;
    blockReasonMessage?: string;
  };
  error?: { message?: string } | string;
}

function buildSystemInstruction(ctx: CopilotContext): string {
  const tsText = ctx.snapshotMeta.ts
    ? new Date(ctx.snapshotMeta.ts * 1000).toUTCString()
    : "No snapshot loaded yet";

  return [
    "You are the Vendor Ledger Market Copilot for WoW Forever (EU PvP Horde, with Alliance & Blackwater Neutral AH awareness).",
    `Snapshot source: ${ctx.snapshotMeta.source === "local" ? "Local companion scan" : "Umbral Market online"}, items tracked: ${ctx.snapshotMeta.trackedCount.toLocaleString()}, snapshot time: ${tsText}.`,
    `Active Trader Setup flags: honoredDiscount=${ctx.prefs.honoredDiscount} (-10% vendor cost), useVendorReagents=${ctx.prefs.useVendorReagents}, arcaneSalvager=${ctx.prefs.arcaneSalvager} (+0.5 Dust/Essence), hideSpikes=${ctx.prefs.hideSpikes}, hideAllianceVendors=${ctx.prefs.hideAllianceVendors}.`,
    "Rules:",
    "1. ALWAYS call the provided live tools before stating ANY prices, profits, vendor costs, rep routes, or item stats. Never guess or invent numbers.",
    "2. Keep answers concise, scannable, and practical (short bullet list with gold/silver/copper values, ROI %, and sales/day velocity).",
    "3. Note AH 5% cut (15% on Blackwater) and ghost/trap risks when relevant.",
    "4. If the user asks to open or filter a view, call `navigate_app` immediately."
  ].join("\n");
}

export interface RunCopilotTurnInput {
  history: CopilotMessage[];
  userText: string;
  ctx: CopilotContext;
  model: CopilotModelId;
  apiKey?: string;
  useProxy: boolean;
  fetchImpl?: typeof fetch;
}

export interface RunCopilotTurnResult {
  text: string;
  toolsUsed: string[];
  actions: CopilotAction[];
  model: CopilotModelId | "local-engine";
}

async function callGeminiEndpoint(
  payload: Record<string, unknown>,
  model: CopilotModelId,
  apiKey: string | undefined,
  useProxy: boolean,
  fetchImpl: typeof fetch
): Promise<GeminiApiResponse> {
  const trimmedKey = apiKey?.trim();
  const endpoint = trimmedKey
    ? `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`
    : useProxy
      ? "/api/gemini"
      : null;

  if (!endpoint) {
    throw new Error(
      "No Gemini API key configured. Paste a Google AI Studio key in Copilot Settings or configure GEMINI_API_KEY on Vercel."
    );
  }

  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (trimmedKey) {
    headers["x-goog-api-key"] = trimmedKey;
  }

  const signal =
    typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
      ? AbortSignal.timeout(45_000)
      : undefined;

  const requestBody = trimmedKey ? payload : { ...payload, model };
  const res = await fetchImpl(endpoint, {
    method: "POST",
    headers,
    body: JSON.stringify(requestBody),
    ...(signal ? { signal } : {})
  });

  let data: GeminiApiResponse = {};
  if (typeof res.text === "function") {
    const rawText = await res.text();
    if (!rawText) {
      if (res.ok) {
        throw new Error(`Gemini endpoint returned an empty non-JSON response (HTTP ${res.status}).`);
      }
    } else {
      try {
        data = JSON.parse(rawText) as GeminiApiResponse;
      } catch {
        if (res.ok) {
          throw new Error(`Gemini endpoint returned non-JSON response (HTTP ${res.status}).`);
        }
        data = {};
      }
    }
  } else if (typeof res.json === "function") {
    try {
      data = (await res.json()) as GeminiApiResponse;
    } catch {
      if (res.ok) {
        throw new Error(`Gemini endpoint returned non-JSON response (HTTP ${res.status}).`);
      }
      data = {};
    }
  }

  if (!res.ok) {
    const errMsg =
      typeof data.error === "string"
        ? data.error
        : data.error?.message || `Gemini request failed (HTTP ${res.status})`;
    throw new Error(errMsg);
  }
  return data;
}

export async function runCopilotTurn({
  history,
  userText,
  ctx,
  model,
  apiKey,
  useProxy,
  fetchImpl = fetch
}: RunCopilotTurnInput): Promise<RunCopilotTurnResult> {
  const contents: GeminiContent[] = history
    .filter(m => !m.error && m.text.trim().length > 0)
    .slice(-10)
    .map(m => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.text }]
    }));

  contents.push({
    role: "user",
    parts: [{ text: userText.trim() }]
  });

  const systemInstruction = {
    parts: [{ text: buildSystemInstruction(ctx) }]
  };

  const tools = [{ functionDeclarations: GEMINI_TOOL_DECLARATIONS }];
  const generationConfig = { temperature: 0.2 };

  const toolsUsed: string[] = [];
  const actions: CopilotAction[] = [];

  for (let round = 0; round < 5; round++) {
    const response = await callGeminiEndpoint(
      { contents, systemInstruction, tools, generationConfig },
      model,
      apiKey,
      useProxy,
      fetchImpl
    );

    const candidate = response.candidates?.[0];
    const modelContent = candidate?.content;
    const parts = modelContent?.parts ?? [];
    const calls = parts.filter(p => p.functionCall);

    if (calls.length === 0) {
      const replyText = parts
        .filter(p => !p.thought)
        .map(p => p.text ?? "")
        .join("")
        .trim();
      if (!replyText) {
        const blockReason = response.promptFeedback?.blockReason;
        const blockMsg = response.promptFeedback?.blockReasonMessage;
        const finishReason = candidate?.finishReason;
        const finishMsg = candidate?.finishMessage;
        if (blockReason) {
          throw new Error(
            `Gemini blocked the request (${blockReason}${blockMsg ? `: ${blockMsg}` : ""}).`
          );
        }
        if (finishReason && finishReason !== "STOP") {
          throw new Error(
            `Gemini stopped before replying (${finishReason}${finishMsg ? `: ${finishMsg}` : ""}).`
          );
        }
        throw new Error("Gemini returned an empty response.");
      }
      return {
        text: replyText,
        toolsUsed: [...new Set(toolsUsed)],
        actions,
        model
      };
    }

    contents.push({
      role: "model",
      parts
    });

    const responseParts: GeminiPart[] = [];
    for (const part of calls) {
      const fc = part.functionCall!;
      toolsUsed.push(fc.name);
      const output = executeCopilotTool(fc.name, fc.args ?? {}, ctx);
      if (output.action) actions.push(output.action);
      responseParts.push({
        functionResponse: {
          name: fc.name,
          response: output.result
        }
      });
    }

    contents.push({
      role: "user",
      parts: responseParts
    });
  }

  return {
    text: "Reached tool-call limit for this turn. Try narrowing your question.",
    toolsUsed: [...new Set(toolsUsed)],
    actions,
    model
  };
}

const DE_MAT_LOOKUP_GROUPS: ReadonlyArray<{ kind: "dust" | "essence" | "shard" | "crystal"; id: number }> = [
  { kind: "dust", id: 10940 },
  { kind: "dust", id: 11083 },
  { kind: "dust", id: 11137 },
  { kind: "dust", id: 11176 },
  { kind: "dust", id: 16204 },
  { kind: "essence", id: 10938 },
  { kind: "essence", id: 10939 },
  { kind: "essence", id: 10998 },
  { kind: "essence", id: 11082 },
  { kind: "essence", id: 11134 },
  { kind: "essence", id: 11135 },
  { kind: "essence", id: 11174 },
  { kind: "essence", id: 11175 },
  { kind: "essence", id: 16202 },
  { kind: "essence", id: 16203 },
  { kind: "shard", id: 10978 },
  { kind: "shard", id: 11084 },
  { kind: "shard", id: 11138 },
  { kind: "shard", id: 11139 },
  { kind: "shard", id: 11177 },
  { kind: "shard", id: 11178 },
  { kind: "shard", id: 14343 },
  { kind: "shard", id: 14344 },
  { kind: "crystal", id: 20725 }
];

const LOCAL_PROFESSIONS: ReadonlyArray<[RegExp, string]> = [
  [/\balchemy|\balch\b/i, "alchemy"],
  [/\bblacksmith|\bbs\b/i, "blacksmithing"],
  [/\benchant/i, "enchanting"],
  [/\bengineer|\beng\b/i, "engineering"],
  [/\bleatherwork|\blw\b/i, "leatherworking"],
  [/\btailor/i, "tailoring"],
  [/\bcook/i, "cooking"],
  [/\bfirst\s*aid/i, "first-aid"],
  [/\bsmelt|\bmining\b/i, "mining"]
];

const LOCAL_CRAFT_SLOTS: ReadonlyArray<[RegExp, CraftingSlot]> = [
  [/\b(?:helm|helms|head|mask|goggles|circlet)\b/i, "head"],
  [/\b(?:shoulder|shoulders|spaulder)\b/i, "shoulder"],
  [/\b(?:chest|robe|robes|tunic|breastplate)\b/i, "chest"],
  [/\b(?:wrist|bracer|bracers|cuffs)\b/i, "wrist"],
  [/\b(?:gloves|hands|gauntlet|gauntlets|handwraps)\b/i, "hands"],
  [/\b(?:belt|belts|waist|sash|girdle|waistcord)\b/i, "waist"],
  [/\b(?:legs|pants|leggings)\b/i, "legs"],
  [/\b(?:boots|feet|sandals)\b/i, "feet"],
  [/\b(?:cloak|cloaks|back|cape)\b/i, "back"],
  [/\b(?:shield|shields|offhand|off-hand)\b/i, "offhand"],
  [/\b(?:1h|one-hand|dagger|mace|sword|axe)\b/i, "weapon-1h"],
  [/\b(?:2h|two-hand|staff|polearm|flamberge)\b/i, "weapon-2h"],
  [/\b(?:ranged|bow|gun|crossbow|wand)\b/i, "ranged"]
];

const LOCAL_CRAFT_CATEGORIES: ReadonlyArray<[RegExp, CraftingCategory]> = [
  [/\barmor\b/i, "armor"],
  [/\bweapon|weapons\b/i, "weapon"],
  [/\bbag|bags\b/i, "bag"],
  [/\bconsumable|consumables|flask|elixir|potion\b/i, "consumable"],
  [/\btrade\s*goods\b/i, "trade-goods"],
  [/\benchant|enchants\b/i, "enchant"]
];

function parseGoldValue(rawVal: string, unit: string): number {
  const num = Number(rawVal);
  if (!Number.isFinite(num)) return 0;
  return unit.toLowerCase().startsWith("s") ? num / 100 : num;
}

function extractThresholds(text: string) {
  const maxMatch = text.match(/(?:<=?|\b(?:under|below|max|less\s+than|cheaper\s+than)\b)\s*(\d+(?:\.\d+)?)\s*(g|gold|s|silver)\b/i);
  const minMatch = text.match(/(?:>=?|\b(?:over|above|min|at\s+least)\b)\s*(\d+(?:\.\d+)?)\s*(g|gold|s|silver)\b/i);
  const stockMatch = text.match(/(?:<=?|\b(?:under|within|max)\b)\s*(\d+)\s*(?:d|day|days)\b/i);
  return {
    maxCostGold: maxMatch ? parseGoldValue(maxMatch[1], maxMatch[2]) : undefined,
    minProfitGold: minMatch ? parseGoldValue(minMatch[1], minMatch[2]) : undefined,
    maxStockDays: stockMatch ? Number(stockMatch[1]) : undefined
  };
}

function cleanItemSearchTerms(raw: string): string[] {
  const stripped = raw
    .replace(/[?!.]+$/g, "")
    .replace(
      /^(?:please\s+)?(?:can you\s+|could you\s+)?(?:tell me\s+|check\s+|show me\s+|find\s+|search\s+|lookup\s+|look up\s+)?(?:what(?:'s|s| is| are)?\s+)?(?:the\s+)?(?:current\s+|live\s+)?(?:price|prices|cost|value|worth|floor)\s+(?:for|of|on)\s+/i,
      ""
    )
    .replace(
      /^(?:please\s+)?(?:how\s+much\s+(?:is|are|does|do|for)\s+)/i,
      ""
    )
    .replace(/\b(?:on|at|in)\s+(?:the\s+)?(?:horde|alliance|blackwater|bw|ah|auction\s*house)\b/gi, "")
    .trim();

  if (!stripped) return [];
  return stripped
    .split(/\s*(?:,|&|\band\b)\s*/i)
    .map(part =>
      part
        .replace(/\b(?:price|prices|cost|worth|value)\b/gi, "")
        .replace(/^(?:a|an|the|some)\s+/i, "")
        .trim()
    )
    .filter(part => part.length >= 2);
}

function formatSearchItemsReply(
  items: Array<Record<string, unknown>>,
  heading: string
): string {
  const lines = items.map(it => {
    const details = [
      `Horde **${it.hordeFloor}** (Qty ${it.hordeQty}, ${it.salesPerDay}/d)`
    ];
    if (it.med14d && it.med14d !== "—") {
      const trend = typeof it.trend7dPct === "number" ? ` ${it.trend7dPct > 0 ? "+" : ""}${Math.round(it.trend7dPct)}% 7d` : "";
      details.push(`14d Med \`${it.med14d}\`${trend}`);
    }
    if (it.blackwaterFloor && it.blackwaterFloor !== "—") {
      details.push(`BW \`${it.blackwaterFloor}\``);
    }
    if (it.allianceFloor && it.allianceFloor !== "—") {
      details.push(`Ally \`${it.allianceFloor}\``);
    }
    if (it.vendorBuyCost) {
      details.push(`Vendor \`${it.vendorBuyCost}\` (${it.vendorNpc ?? "NPC"})`);
    }
    return `- **${it.name}** (\`#${it.id}\`) — ${details.join(" · ")}`;
  });
  return `${heading}\n\n${lines.join("\n")}`;
}

/**
 * Zero-API local market copilot engine. Runs completely offline / at $0
 * by routing natural-language material price queries, flips, Crafting/DE,
 * cross-house, sniper, rep routes, and UI navigation through the exact
 * `executeCopilotTool` functions used by Gemini.
 */
export function runLocalCopilotTurn(
  userText: string,
  ctx: CopilotContext
): RunCopilotTurnResult {
  const raw = userText.trim();
  const lower = raw.toLowerCase();
  const thresholds = extractThresholds(raw);
  const toolsUsed: string[] = [];
  const actions: CopilotAction[] = [];

  const runTool = (toolName: string, args: Record<string, unknown>) => {
    toolsUsed.push(toolName);
    const out = executeCopilotTool(toolName, args, ctx);
    if (out.action) actions.push(out.action);
    return out.result;
  };

  // 1. Direct UI navigation commands ("open ...", "go to ...", "take me to ...")
  if (/^\s*(?:open|go\s+to|take\s+me\s+to|switch\s+to|show\s+tab|navigate\s+to)\b/i.test(lower)) {
    const matchedProf = LOCAL_PROFESSIONS.find(([re]) => re.test(lower))?.[1];
    const matchedSlot = LOCAL_CRAFT_SLOTS.find(([re]) => re.test(lower))?.[1];
    const matchedCat = LOCAL_CRAFT_CATEGORIES.find(([re]) => re.test(lower))?.[1];

    let view: ViewId = "trade";
    let craftingMode: "all" | "ah" | "de" | "cooldowns" | undefined;
    let eventsTab: "darkmoon" | "durotar" | undefined;
    let lookupQuery: string | undefined;

    if (/\b(?:craft\w*|tailor\w*|alch\w*|bs|blacksmith\w*|enchant\w*|engineer\w*|lw|leatherwork\w*|cook\w*|smelt\w*|cooldowns?|de)\b/i.test(lower) && !/\bsniper\b/i.test(lower)) {
      view = "crafting";
      if (/\b(?:cooldowns?|cd)\b/i.test(lower)) craftingMode = "cooldowns";
      else if (/\b(?:de|disenchant\w*|salvager)\b/i.test(lower)) craftingMode = "de";
      else craftingMode = "ah";
    } else if (/\bcross|blackwater|\bbw\b|neutral|arb/i.test(lower)) {
      view = "cross";
    } else if (/\bsniper|snipe|rare\s*vendor/i.test(lower)) {
      view = "sniper";
    } else if (/\bdurotar|waylaid|crate|forgery|writ\b/i.test(lower)) {
      view = "events";
      eventsTab = "durotar";
    } else if (/\bdarkmoon|dmf|event|rep\b/i.test(lower)) {
      view = "events";
      eventsTab = "darkmoon";
    } else if (/\btiming|season|sell\s*day/i.test(lower)) {
      view = "timing";
    } else if (/\bgoal|campaign/i.test(lower)) {
      view = "goal";
    } else if (/\bledger|journal/i.test(lower)) {
      view = "ledger";
    } else if (/\bwatch/i.test(lower)) {
      view = "watchlist";
    } else if (/\blookup|search\b/i.test(lower)) {
      view = "lookup";
      const q = raw.replace(/^\s*(?:open|go\s+to|take\s+me\s+to)\s+(?:item\s+)?(?:lookup|search)\s*/i, "").trim();
      if (q) lookupQuery = q;
    } else if (/\breverse|sellback/i.test(lower)) {
      view = "reverse";
    } else if (/\bvendor\s*catalog|opportunities\b/i.test(lower)) {
      view = "opportunities";
    }

    const res = runTool("navigate_app", {
      view,
      craftingMode,
      craftingCategory: matchedCat ?? (matchedSlot && !matchedProf ? (matchedSlot.startsWith("weapon") || matchedSlot === "ranged" ? "weapon" : "armor") : undefined),
      craftingSlot: matchedSlot,
      eventsTab,
      lookupQuery
    });
    return {
      text: `Navigated to **${String(res.label ?? view)}**.`,
      toolsUsed,
      actions,
      model: "local-engine"
    };
  }

  // 2. DE / Enchanting Material Price Board ("DE material prices", "dust prices", "essence prices", "shard prices")
  if (
    /\b(?:de|disenchant|enchanting)\s+(?:mat|mats|material|materials)\b/i.test(lower) ||
    /\b(?:dust|essence|shard)s?\s+(?:price|prices|cost|board|sheet)s?\b/i.test(lower) ||
    /\b(?:price|prices|cost)\s+(?:of|for)\s+(?:de\s+mats|enchanting\s+mats|dusts|essences|shards)\b/i.test(lower)
  ) {
    const wantKind = /\bdust/i.test(lower)
      ? "dust"
      : /\bessence/i.test(lower)
        ? "essence"
        : /\bshard/i.test(lower)
          ? "shard"
          : null;
    const lookupIds = new Set(ctx.lookupItems.map(i => i.id));
    const targetIds = DE_MAT_LOOKUP_GROUPS
      .filter(m => (!wantKind || m.kind === wantKind) && (lookupIds.size === 0 || lookupIds.has(m.id)))
      .slice(0, 12);

    const foundItems: Array<Record<string, unknown>> = [];
    for (const mat of targetIds) {
      const res = runTool("search_items", { query: String(mat.id), limit: 1 });
      const rows = (res.items as Array<Record<string, unknown>> | undefined) ?? [];
      const exact = rows.find(r => r.id === mat.id);
      if (exact) foundItems.push(exact);
    }

    actions.push({ label: "Open Crafting · DE", view: "crafting", craftingMode: "de" });
    return {
      text:
        foundItems.length > 0
          ? formatSearchItemsReply(
              foundItems,
              `**Live EU PvP Disenchanting Material Prices** (${foundItems.length} tracked)`
            )
          : "No enchanting material listings matched in your current snapshot.",
      toolsUsed: [...new Set(toolsUsed)],
      actions,
      model: "local-engine"
    };
  }

  // 3. Explicit Item / Material Price Query ("price of ...", "how much is ...", "cost of ...", numeric ID)
  const isExplicitPriceQuery =
    /\b(?:price|prices|cost|value|worth)\s+(?:of|for|on)\b/i.test(lower) ||
    /\bhow\s+much\s+(?:is|are|does|do|for)\b/i.test(lower) ||
    /^\s*(?:check|search|lookup|look\s+up|find)\s+/i.test(lower) ||
    /^\s*\d{3,6}\s*$/.test(raw);

  if (isExplicitPriceQuery) {
    const terms = cleanItemSearchTerms(raw);
    const seenIds = new Set<number>();
    const items: Array<Record<string, unknown>> = [];

    for (const term of terms.slice(0, 5)) {
      const res = runTool("search_items", { query: term, limit: terms.length > 1 ? 3 : 6 });
      const rows = (res.items as Array<Record<string, unknown>> | undefined) ?? [];
      for (const row of rows) {
        const id = Number(row.id);
        if (!seenIds.has(id)) {
          seenIds.add(id);
          items.push(row);
        }
      }
    }

    const firstTerm = terms[0] ?? raw;
    actions.push({ label: `Open Lookup · "${firstTerm}"`, view: "lookup", lookupQuery: firstTerm });

    return {
      text:
        items.length > 0
          ? formatSearchItemsReply(
              items.slice(0, 10),
              `**Live EU PvP Prices** (${items.length} match${items.length === 1 ? "" : "es"})`
            )
          : `No live EU PvP items found matching \`${firstTerm}\`. Try a shorter name or numeric item ID.`,
      toolsUsed: [...new Set(toolsUsed)],
      actions,
      model: "local-engine"
    };
  }

  // 4. Crafting (Craft -> AH, Craft -> DE, Cooldowns)
  const matchedProf = LOCAL_PROFESSIONS.find(([re]) => re.test(lower))?.[1];
  const matchedSlot = LOCAL_CRAFT_SLOTS.find(([re]) => re.test(lower))?.[1];
  const matchedCat = LOCAL_CRAFT_CATEGORIES.find(([re]) => re.test(lower))?.[1];
  const isCraftDe = /\b(?:craft\s*(?:->|to)?\s*de|de\s*shuffle|shuffle|salvager)\b/i.test(lower);
  const isCooldowns = /\b(?:cooldown|cooldowns|cd|transmute|mooncloth|arcanite)\b/i.test(lower) && /\bcraft|best|top|profit|cooldown|cd\b/i.test(lower);

  if (
    isCraftDe ||
    isCooldowns ||
    /\b(?:craft|crafts|crafting|recipe|recipes)\b/i.test(lower) ||
    Boolean(matchedProf)
  ) {
    const mode = isCraftDe ? "de" : isCooldowns ? "cooldowns" : "ah";
    const res = runTool("query_crafting", {
      mode,
      profession: matchedProf,
      category: matchedCat ?? "all",
      slot: matchedSlot ?? "all",
      maxMatCostGold: thresholds.maxCostGold,
      minProfitGold: thresholds.minProfitGold,
      limit: 6
    });
    const deals = (res.deals as Array<Record<string, unknown>> | undefined) ?? [];
    actions.push({
      label: mode === "de" ? "Open Crafting · DE" : mode === "cooldowns" ? "Open Cooldowns" : "Open Crafting",
      view: "crafting",
      craftingMode: mode,
      craftingCategory: matchedCat,
      craftingSlot: matchedSlot
    });

    if (deals.length === 0) {
      return {
        text: `No profitable **${mode.toUpperCase()}** recipes matched those filters right now.`,
        toolsUsed: [...new Set(toolsUsed)],
        actions,
        model: "local-engine"
      };
    }

    const lines = deals.map(d =>
      mode === "de"
        ? `- **${d.name}** (${d.profession}) — Craft \`${d.craftCost}\` → DE Net \`${d.expectedDeNet}\` · **+${d.profit}** (\`${d.roiPct}%\` ROI · ${d.primaryMat})`
        : `- **${d.name}** (${d.profession}) — Mats \`${d.matCost}\` → Sell \`${d.sellPrice}\` · **+${d.profit}** (\`${d.roiPct ?? 0}%\` ROI${d.salesPerDay !== null ? ` · ${d.salesPerDay}/d` : ""})`
    );
    const salvagerTag = mode === "de" ? ` · Salvager ${ctx.prefs.arcaneSalvager ? "ON" : "OFF"}` : "";
    return {
      text: `**Top Crafting (${mode.toUpperCase()}${matchedProf ? ` · ${matchedProf}` : ""}${salvagerTag})**\n\n${lines.join("\n")}`,
      toolsUsed: [...new Set(toolsUsed)],
      actions,
      model: "local-engine"
    };
  }

  // 5. Cross-House / Blackwater Arbitrage (skip when user specifically asked for DE / Disenchant snipes)
  if (
    /\b(?:cross[\s-]*house|blackwater|booty\s*bay|\bbw\b|neutral|arb|arbitrage)\b/i.test(lower) &&
    !/\b(?:de|disenchant)\b/i.test(lower)
  ) {
    const direction =
      /\bhorde\s*(?:->|to)\s*(?:bw|blackwater|neutral)\b/i.test(lower)
        ? "horde_to_bw"
        : /\b(?:bw|blackwater|neutral)\s*(?:->|to)\s*horde\b/i.test(lower)
          ? "bw_to_horde"
          : "all";
    const res = runTool("query_cross_house", {
      direction,
      minProfitGold: thresholds.minProfitGold,
      limit: 6
    });
    const deals = (res.deals as Array<Record<string, unknown>> | undefined) ?? [];
    actions.push({ label: "Open Cross-House", view: "cross" });
    if (deals.length === 0) {
      return {
        text: "No non-ghost Cross-House arbitrage deals matched right now.",
        toolsUsed: [...new Set(toolsUsed)],
        actions,
        model: "local-engine"
      };
    }
    const lines = deals.map(
      d =>
        `- **${d.name}** (\`${d.route}\`) — Buy \`${d.buyPrice}\` → Sell \`${d.resalePrice}\` · **+${d.profitAfterCut}** (\`${d.roiPct}%\` ROI · ${d.sellability} · ${d.salesPerDay}/d)`
    );
    return {
      text: `**Top Cross-House Arbitrage (${direction.replace(/_/g, " ")})**\n\n${lines.join("\n")}`,
      toolsUsed: [...new Set(toolsUsed)],
      actions,
      model: "local-engine"
    };
  }

  // 6. Flips & Reverse Sellbacks
  if (/\b(?:flip|flips|vendor\s+to\s+ah|reverse|sellback|ah\s*(?:->|to)\s*vendor)\b/i.test(lower)) {
    const isReverse = /\b(?:reverse|sellback|ah\s*(?:->|to)\s*vendor)\b/i.test(lower);
    const mode = isReverse ? "reverse" : /\ball\s*vendor\b/i.test(lower) ? "all_vendor" : "fast";
    const res = runTool("query_flips", {
      mode,
      minProfitGold: thresholds.minProfitGold,
      maxStockDays: thresholds.maxStockDays,
      limit: 6
    });
    const deals = (res.deals as Array<Record<string, unknown>> | undefined) ?? [];
    actions.push({
      label: isReverse ? "Open AH → Vendor" : "Open Flips",
      view: isReverse ? "reverse" : "trade"
    });
    if (deals.length === 0) {
      return {
        text: `No matching **${mode}** flips found right now.`,
        toolsUsed: [...new Set(toolsUsed)],
        actions,
        model: "local-engine"
      };
    }
    const lines = deals.map(d =>
      isReverse
        ? `- **${d.name}** — AH \`${d.ahBuyout}\` → NPC \`${d.npcSellback}\` · **+${d.profitEach}** each (\`${d.roiPct}%\` ROI · Qty ${d.listedQty})`
        : `- **${d.name}** — Buy \`${d.vendorCost}\` (${d.vendorNpc}) → AH \`${d.hordeFloor}\` · **+${d.profitEach}** (\`${d.roiPct}%\` ROI · ${d.salesPerDay}/d · \`${d.dailyPotential}/d\`)`
    );
    return {
      text: `**Top ${isReverse ? "AH → Vendor (0% Cut)" : "Vendor → AH Flips"}**\n\n${lines.join("\n")}`,
      toolsUsed: [...new Set(toolsUsed)],
      actions,
      model: "local-engine"
    };
  }

  // 7. Sniper / AH -> DE / Rare Vendors
  if (/\b(?:sniper|snipe|snipes|boe|underpriced|rare\s*vendor|rare\s*spawn|limited\s*stock|ah\s*(?:->|to)\s*de)\b/i.test(lower)) {
    const kind = /\brare\b/i.test(lower)
      ? "rare_vendors"
      : /\b(?:de|disenchant)\b/i.test(lower)
        ? "de"
        : "gear";
    const house =
      kind === "de"
        ? /\b(?:blackwater|booty\s*bay|\bbw\b|neutral)\b/i.test(lower)
          ? "blackwater"
          : /\bhorde\b/i.test(lower)
            ? "horde"
            : "all"
        : undefined;
    const res = runTool("query_sniper", {
      kind,
      ...(house ? { house } : {}),
      minProfitGold: thresholds.minProfitGold,
      limit: 6
    });
    actions.push({ label: "Open Sniper", view: "sniper" });

    if (kind === "rare_vendors") {
      const spawns = (res.spawns as Array<Record<string, unknown>> | undefined) ?? [];
      const lines = spawns.map(
        s =>
          `- **${s.name}** — ${s.vendor} \`${s.waypoint}\` · Vendor \`${s.vendorCost}\` → AH \`${s.ahFloor}\` · **+${s.profit}**`
      );
      return {
        text: spawns.length
          ? `**Top Rare Vendor Spawns**\n\n${lines.join("\n")}`
          : "No profitable rare vendor spawns found in this snapshot.",
        toolsUsed: [...new Set(toolsUsed)],
        actions,
        model: "local-engine"
      };
    }

    const deals = (res.deals as Array<Record<string, unknown>> | undefined) ?? [];
    const lines = deals.map(d =>
      kind === "de"
        ? `- **${d.name}** (iLvl ${d.ilvl} · \`${d.buyHouse === "blackwater" ? "BW → Horde 5%" : "Horde 5%"}\`) — Buy \`${d.buyout}\` → DE Net \`${d.expectedDeNet}\` · **+${d.profit}** (\`${d.roiPct}%\` ROI · ${d.primaryMat})`
        : `- **${d.name}** (iLvl ${d.ilvl}) — Buy \`${d.buyout}\` (Wall \`${d.fairValue}\`, \`-${d.discountPct}%\`) · **+${d.profit}** (\`${d.salesPerDay}/d\`)`
    );
    return {
      text: deals.length
        ? `**Top Sniper Deals (${kind === "de" ? `AH → DE${house && house !== "all" ? ` · ${house === "blackwater" ? "Blackwater → Horde" : "Horde"}` : ""}` : "BoE Gear"})**\n\n${lines.join("\n")}`
        : "No matching Sniper deals found right now.",
      toolsUsed: [...new Set(toolsUsed)],
      actions,
      model: "local-engine"
    };
  }

  // 8. Rep & Events (Durotar Supply, Waylaid Crates, Forgery, Writs, Darkmoon)
  if (/\b(?:durotar|waylaid|crate|crates|forgery|writ|writs|darkmoon|dmf|deck|ticket|tickets)\b/i.test(lower)) {
    const isDmf = /\b(?:darkmoon|dmf|deck|ticket|tickets)\b/i.test(lower) && !/\b(?:crate|waylaid|forgery|writ|durotar)\b/i.test(lower);
    const focus = isDmf ? "darkmoon" : "durotar";
    const res = runTool("query_rep_and_events", { focus });
    actions.push({
      label: isDmf ? "Open Darkmoon Events" : "Open Durotar Supply",
      view: "events",
      eventsTab: isDmf ? "darkmoon" : "durotar"
    });

    const parts: string[] = [];
    const durotar = res.durotar as Record<string, unknown> | undefined;
    if (durotar) {
      const crates = (durotar.cheapestEmptyCrates as Array<Record<string, unknown>> | undefined) ?? [];
      const forgery = (durotar.cheapestForgeryRoutes as Array<Record<string, unknown>> | undefined) ?? [];
      const writs = (durotar.cheapestWrits as Array<Record<string, unknown>> | undefined) ?? [];
      if (crates.length) {
        parts.push(
          "**Cheapest Waylaid Crates & Fills**\n" +
            crates
              .slice(0, 4)
              .map(
                c =>
                  `- **${c.name}** — Crate \`${c.crateFloor}\` + \`${c.bestFill ?? "—"}\` = **${c.totalCratePlusFill}** (${c.favorPerCrate} Favor · \`${c.copperPerFavor}\`/Favor)`
              )
              .join("\n")
        );
      }
      if (forgery.length) {
        parts.push(
          "**Cheapest Forgery Loop (50 rep / receipt)**\n" +
            forgery
              .slice(0, 3)
              .map(r => `- **${r.crateName}** (${r.fillItem}) — \`${r.costPer50RepReceipt}\` per 50 rep`)
              .join("\n")
        );
      }
      if (writs.length) {
        parts.push(
          "**Cheapest Craftsman's Writs**\n" +
            writs
              .slice(0, 3)
              .map(w => `- **${w.name}** (${w.zone}) — \`${w.buyCostNet}\` net (${w.rep} rep · \`${w.costPerRepNet}\`/rep)`)
              .join("\n")
        );
      }
    }

    const dmf = res.darkmoon as Record<string, unknown> | undefined;
    if (dmf) {
      const plays = (dmf.topPlays as Array<Record<string, unknown>> | undefined) ?? [];
      if (plays.length) {
        parts.push(
          "**Darkmoon Faire Top Plays**\n" +
            plays
              .slice(0, 4)
              .map(p => `- **${p.name}** (\`${p.badge}\`) — Buy \`${p.buyPrice}\` vs \`${p.refPrice}\` · **+${p.estProfit}**`)
              .join("\n")
        );
      }
    }

    return {
      text: parts.length > 0 ? parts.join("\n\n") : "No Rep & Event deals matched in this snapshot.",
      toolsUsed: [...new Set(toolsUsed)],
      actions,
      model: "local-engine"
    };
  }

  // 9. Smart fallback: treat any bare material/item name ("Dream Dust", "Mooncloth") as an item lookup!
  const fallbackTerms = cleanItemSearchTerms(raw);
  const foundFallback: Array<Record<string, unknown>> = [];
  const seenFallback = new Set<number>();
  for (const term of fallbackTerms.slice(0, 4)) {
    const res = runTool("search_items", { query: term, limit: 6 });
    const rows = (res.items as Array<Record<string, unknown>> | undefined) ?? [];
    for (const row of rows) {
      const id = Number(row.id);
      if (!seenFallback.has(id)) {
        seenFallback.add(id);
        foundFallback.push(row);
      }
    }
  }

  if (foundFallback.length > 0) {
    const first = fallbackTerms[0] ?? raw;
    actions.push({ label: `Open Lookup · "${first}"`, view: "lookup", lookupQuery: first });
    return {
      text: formatSearchItemsReply(
        foundFallback.slice(0, 8),
        `**Live EU PvP Prices** (${foundFallback.length} match${foundFallback.length === 1 ? "" : "es"})`
      ),
      toolsUsed: [...new Set(toolsUsed)],
      actions,
      model: "local-engine"
    };
  }

  return {
    text: [
      `No items matched \`${raw}\`. Try asking for:`,
      `- **Material / item prices**: \`Dream Dust\`, \`Price of Felcloth & Mooncloth\`, \`DE material prices\``,
      `- **Flips & Arbitrage**: \`Best fast flips\`, \`Blackwater to Horde arb\`, \`Reverse sellbacks\``,
      `- **Crafting & Sniper**: \`Best Tailoring helms under 3g\`, \`Top Craft -> DE with Salvager\`, \`Rare vendor spawns\``,
      `- **Navigation**: \`Open Crafting Helm\`, \`Open Sniper\``
    ].join("\n"),
    toolsUsed: [...new Set(toolsUsed)],
    actions,
    model: "local-engine"
  };
}
