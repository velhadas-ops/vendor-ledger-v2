import type { ItemHistorySummary } from "./history.ts";
import { copper, detectPriceAnomaly, effectiveVendorCost, stockCoverage } from "./money.ts";
import type { AuctionScan, HouseKey, PriceAnomaly } from "./types.ts";

export type RareVendorHub =
  | "Orgrimmar"
  | "Undercity"
  | "Booty Bay"
  | "Everlook"
  | "Moonglade"
  | "Other";

export interface RareVendorSpawnDef {
  id: number;
  name: string;
  profession: string;
  quality: number;
  baseCost: number; // Copper
  stockNote: string;
  npcId: number;
  vendorName: string;
  zone: string;
  hub: RareVendorHub;
  x: number;
  y: number;
}

export interface RareVendorSpawnRow extends RareVendorSpawnDef {
  icon: string;
  waypoint: string;
  vendorCost: number;
  floor: number | null;
  market: number | null;
  netResale: number | null;
  profit: number | null;
  roi: number | null;
  demand: number;
  qty: number;
  stockDays: number | null;
  saleRate: number;
  listed: boolean;
  med14d?: number | null;
  anomaly?: PriceAnomaly;
}

export interface RareVendorFilterState {
  hub?: RareVendorHub | "all";
  query?: string;
  minProfitGold?: number | string;
  includeUnlisted?: boolean;
  sort?: "profit" | "floor" | "demand" | "roi" | "vendorCost" | "zone" | "name";
  direction?: "asc" | "desc";
  ignoredIds?: ReadonlySet<number>;
}

/**
 * Curated Classic / WoW Forever Horde & Neutral limited-supply vendor spawns.
 * Every entry is a respawn-timer vendor recipe/item (typically stock 1) that
 * only appears periodically and flips for strong profit on the Horde AH.
 */
export const RARE_VENDOR_SPAWNS: readonly RareVendorSpawnDef[] = Object.freeze([
  // Moonglade (Neutral)
  {
    id: 16224,
    name: "Formula: Enchant Cloak - Superior Defense",
    profession: "Enchanting",
    quality: 1,
    baseCost: 20_000,
    stockNote: "Limited (1)",
    npcId: 12022,
    vendorName: "Lorelae Wintersong",
    zone: "Moonglade",
    hub: "Moonglade",
    x: 48.2,
    y: 40.1
  },
  {
    id: 16243,
    name: "Formula: Runed Arcanite Rod",
    profession: "Enchanting",
    quality: 1,
    baseCost: 22_000,
    stockNote: "Limited (1)",
    npcId: 12022,
    vendorName: "Lorelae Wintersong",
    zone: "Moonglade",
    hub: "Moonglade",
    x: 48.2,
    y: 40.1
  },

  // Everlook, Winterspring (Neutral)
  {
    id: 18656,
    name: "Schematic: Powerful Seaforium Charge",
    profession: "Engineering",
    quality: 2,
    baseCost: 16_000,
    stockNote: "Limited (1)",
    npcId: 11185,
    vendorName: "Xizzer Fizzbolt",
    zone: "Winterspring",
    hub: "Everlook",
    x: 60.8,
    y: 38.6
  },
  {
    id: 16050,
    name: "Schematic: Delicate Arcanite Converter",
    profession: "Engineering",
    quality: 1,
    baseCost: 20_000,
    stockNote: "Limited (1)",
    npcId: 11185,
    vendorName: "Xizzer Fizzbolt",
    zone: "Winterspring",
    hub: "Everlook",
    x: 60.8,
    y: 38.6
  },
  {
    id: 16046,
    name: "Schematic: Masterwork Target Dummy",
    profession: "Engineering",
    quality: 1,
    baseCost: 16_000,
    stockNote: "Limited (1)",
    npcId: 11185,
    vendorName: "Xizzer Fizzbolt",
    zone: "Winterspring",
    hub: "Everlook",
    x: 60.8,
    y: 38.6
  },
  {
    id: 16042,
    name: "Schematic: Thorium Widget",
    profession: "Engineering",
    quality: 1,
    baseCost: 12_000,
    stockNote: "Limited (1)",
    npcId: 11185,
    vendorName: "Xizzer Fizzbolt",
    zone: "Winterspring",
    hub: "Everlook",
    x: 60.8,
    y: 38.6
  },
  {
    id: 16043,
    name: "Schematic: Thorium Rifle",
    profession: "Engineering",
    quality: 1,
    baseCost: 12_000,
    stockNote: "Limited (1)",
    npcId: 11185,
    vendorName: "Xizzer Fizzbolt",
    zone: "Winterspring",
    hub: "Everlook",
    x: 60.8,
    y: 38.6
  },
  {
    id: 16041,
    name: "Schematic: Thorium Grenade",
    profession: "Engineering",
    quality: 1,
    baseCost: 12_000,
    stockNote: "Limited (1)",
    npcId: 11185,
    vendorName: "Xizzer Fizzbolt",
    zone: "Winterspring",
    hub: "Everlook",
    x: 60.8,
    y: 38.6
  },
  {
    id: 14526,
    name: "Pattern: Mooncloth",
    profession: "Tailoring",
    quality: 1,
    baseCost: 20_000,
    stockNote: "Limited (1)",
    npcId: 11189,
    vendorName: "Qia",
    zone: "Winterspring",
    hub: "Everlook",
    x: 61.2,
    y: 37.2
  },
  {
    id: 14468,
    name: "Pattern: Runecloth Bag",
    profession: "Tailoring",
    quality: 1,
    baseCost: 12_000,
    stockNote: "Limited (1)",
    npcId: 11189,
    vendorName: "Qia",
    zone: "Winterspring",
    hub: "Everlook",
    x: 61.2,
    y: 37.2
  },
  {
    id: 14481,
    name: "Pattern: Runecloth Gloves",
    profession: "Tailoring",
    quality: 1,
    baseCost: 16_000,
    stockNote: "Limited (1)",
    npcId: 11189,
    vendorName: "Qia",
    zone: "Winterspring",
    hub: "Everlook",
    x: 61.2,
    y: 37.2
  },

  // Orgrimmar (Horde Capital)
  {
    id: 215369,
    name: "Pattern: Invoker's Cord",
    profession: "Tailoring",
    quality: 2,
    baseCost: 736,
    stockNote: "Limited (1)",
    npcId: 3364,
    vendorName: "Borya",
    zone: "Orgrimmar",
    hub: "Orgrimmar",
    x: 63.1,
    y: 51.4
  },
  {
    id: 215370,
    name: "Pattern: Invoker's Mantle",
    profession: "Tailoring",
    quality: 2,
    baseCost: 700,
    stockNote: "Limited (1)",
    npcId: 3364,
    vendorName: "Borya",
    zone: "Orgrimmar",
    hub: "Orgrimmar",
    x: 63.1,
    y: 51.4
  },
  {
    id: 10317,
    name: "Pattern: Pink Mageweave Shirt",
    profession: "Tailoring",
    quality: 1,
    baseCost: 4_000,
    stockNote: "Limited (1)",
    npcId: 3364,
    vendorName: "Borya",
    zone: "Orgrimmar",
    hub: "Orgrimmar",
    x: 63.1,
    y: 51.4
  },
  {
    id: 10314,
    name: "Pattern: Lavender Mageweave Shirt",
    profession: "Tailoring",
    quality: 1,
    baseCost: 4_000,
    stockNote: "Limited (1)",
    npcId: 3364,
    vendorName: "Borya",
    zone: "Orgrimmar",
    hub: "Orgrimmar",
    x: 63.1,
    y: 51.4
  },
  {
    id: 5772,
    name: "Pattern: Red Woolen Bag",
    profession: "Tailoring",
    quality: 1,
    baseCost: 500,
    stockNote: "Limited (1)",
    npcId: 3364,
    vendorName: "Borya",
    zone: "Orgrimmar",
    hub: "Orgrimmar",
    x: 63.1,
    y: 51.4
  },
  {
    id: 13478,
    name: "Recipe: Elixir of Superior Defense",
    profession: "Alchemy",
    quality: 1,
    baseCost: 13_000,
    stockNote: "Limited (1)",
    npcId: 3348,
    vendorName: "Kor'geld",
    zone: "Orgrimmar",
    hub: "Orgrimmar",
    x: 56.1,
    y: 34.1
  },
  {
    id: 5642,
    name: "Recipe: Free Action Potion",
    profession: "Alchemy",
    quality: 1,
    baseCost: 1_800,
    stockNote: "Limited (1)",
    npcId: 3348,
    vendorName: "Kor'geld",
    zone: "Orgrimmar",
    hub: "Orgrimmar",
    x: 56.1,
    y: 34.1
  },
  {
    id: 5643,
    name: "Recipe: Great Rage Potion",
    profession: "Alchemy",
    quality: 1,
    baseCost: 2_000,
    stockNote: "Limited (1–2)",
    npcId: 3335,
    vendorName: "Hagrus",
    zone: "Orgrimmar",
    hub: "Orgrimmar",
    x: 46.0,
    y: 45.9
  },

  // Undercity (Horde Capital)
  {
    id: 18949,
    name: "Pattern: Barbaric Bracers",
    profession: "Leatherworking",
    quality: 2,
    baseCost: 2_000,
    stockNote: "Limited (1)",
    npcId: 4589,
    vendorName: "Joseph Moore",
    zone: "Undercity",
    hub: "Undercity",
    x: 70.1,
    y: 58.5
  },
  {
    id: 16217,
    name: "Formula: Enchant Shield - Greater Stamina",
    profession: "Enchanting",
    quality: 1,
    baseCost: 12_000,
    stockNote: "Limited (1)",
    npcId: 4561,
    vendorName: "Daniel Bartlett",
    zone: "Undercity",
    hub: "Undercity",
    x: 64.1,
    y: 37.4
  },
  {
    id: 13477,
    name: "Recipe: Superior Mana Potion",
    profession: "Alchemy",
    quality: 1,
    baseCost: 12_000,
    stockNote: "Limited (1)",
    npcId: 4610,
    vendorName: "Algernon",
    zone: "Undercity",
    hub: "Undercity",
    x: 51.7,
    y: 74.7
  },
  {
    id: 9301,
    name: "Recipe: Elixir of Shadow Power",
    profession: "Alchemy",
    quality: 1,
    baseCost: 10_000,
    stockNote: "Limited (1)",
    npcId: 4610,
    vendorName: "Algernon",
    zone: "Undercity",
    hub: "Undercity",
    x: 51.7,
    y: 74.7
  },
  {
    id: 10326,
    name: "Pattern: Tuxedo Jacket",
    profession: "Tailoring",
    quality: 1,
    baseCost: 5_000,
    stockNote: "Limited (1)",
    npcId: 4577,
    vendorName: "Millie Gregorian",
    zone: "Undercity",
    hub: "Undercity",
    x: 70.6,
    y: 29.6
  },
  {
    id: 10321,
    name: "Pattern: Tuxedo Shirt",
    profession: "Tailoring",
    quality: 1,
    baseCost: 4_500,
    stockNote: "Limited (1)",
    npcId: 4577,
    vendorName: "Millie Gregorian",
    zone: "Undercity",
    hub: "Undercity",
    x: 70.6,
    y: 29.6
  },
  {
    id: 10323,
    name: "Pattern: Tuxedo Pants",
    profession: "Tailoring",
    quality: 1,
    baseCost: 4_500,
    stockNote: "Limited (1)",
    npcId: 4577,
    vendorName: "Millie Gregorian",
    zone: "Undercity",
    hub: "Undercity",
    x: 70.6,
    y: 29.6
  },
  {
    id: 10311,
    name: "Pattern: Orange Martial Shirt",
    profession: "Tailoring",
    quality: 1,
    baseCost: 3_000,
    stockNote: "Limited (1)",
    npcId: 4577,
    vendorName: "Millie Gregorian",
    zone: "Undercity",
    hub: "Undercity",
    x: 70.6,
    y: 29.6
  },

  // Booty Bay, Stranglethorn Vale (Neutral)
  {
    id: 14635,
    name: "Pattern: Gem-studded Leather Belt",
    profession: "Leatherworking",
    quality: 1,
    baseCost: 3_000,
    stockNote: "Limited (1)",
    npcId: 2679,
    vendorName: "Rikqiz",
    zone: "Stranglethorn Vale",
    hub: "Booty Bay",
    x: 28.5,
    y: 76.0
  },
  {
    id: 18239,
    name: "Pattern: Shadowskin Gloves",
    profession: "Leatherworking",
    quality: 1,
    baseCost: 3_500,
    stockNote: "Limited (1)",
    npcId: 2679,
    vendorName: "Rikqiz",
    zone: "Stranglethorn Vale",
    hub: "Booty Bay",
    x: 28.5,
    y: 76.0
  },
  {
    id: 12162,
    name: "Plans: Hardened Iron Shortsword",
    profession: "Blacksmithing",
    quality: 1,
    baseCost: 3_000,
    stockNote: "Limited (1)",
    npcId: 2843,
    vendorName: "Jutak",
    zone: "Stranglethorn Vale",
    hub: "Booty Bay",
    x: 27.5,
    y: 77.5
  },
  {
    id: 12164,
    name: "Plans: Massive Iron Axe",
    profession: "Blacksmithing",
    quality: 1,
    baseCost: 4_400,
    stockNote: "Limited (1)",
    npcId: 2843,
    vendorName: "Jutak",
    zone: "Stranglethorn Vale",
    hub: "Booty Bay",
    x: 27.5,
    y: 77.5
  },
  {
    id: 13310,
    name: "Schematic: Accurate Scope",
    profession: "Engineering",
    quality: 1,
    baseCost: 2_000,
    stockNote: "Limited (1)",
    npcId: 2688,
    vendorName: "Mazk Snipeshot",
    zone: "Stranglethorn Vale",
    hub: "Booty Bay",
    x: 28.5,
    y: 75.1
  },
  {
    id: 10318,
    name: "Pattern: Admiral's Hat",
    profession: "Tailoring",
    quality: 1,
    baseCost: 7_000,
    stockNote: "Limited (1)",
    npcId: 2672,
    vendorName: "Cowardly Crosby",
    zone: "Stranglethorn Vale",
    hub: "Booty Bay",
    x: 27.0,
    y: 82.5
  },
  {
    id: 6057,
    name: "Recipe: Nature Protection Potion",
    profession: "Alchemy",
    quality: 1,
    baseCost: 2_000,
    stockNote: "Limited (1)",
    npcId: 2848,
    vendorName: "Glyx Brewright",
    zone: "Stranglethorn Vale",
    hub: "Booty Bay",
    x: 28.1,
    y: 78.1
  },

  // Other Horde / Neutral Hubs
  {
    id: 14639,
    name: "Schematic: Minor Recombobulator",
    profession: "Engineering",
    quality: 1,
    baseCost: 1_500,
    stockNote: "Limited (1)",
    npcId: 3495,
    vendorName: "Gagsprocket",
    zone: "The Barrens",
    hub: "Other",
    x: 62.4,
    y: 37.6
  },
  {
    id: 14634,
    name: "Recipe: Frost Oil",
    profession: "Alchemy",
    quality: 1,
    baseCost: 2_500,
    stockNote: "Limited (1)",
    npcId: 2480,
    vendorName: "Bro'kin",
    zone: "Alterac Mountains",
    hub: "Other",
    x: 38.3,
    y: 38.8
  },
  {
    id: 6068,
    name: "Recipe: Shadow Oil",
    profession: "Alchemy",
    quality: 1,
    baseCost: 1_500,
    stockNote: "Limited (1)",
    npcId: 4083,
    vendorName: "Montarr",
    zone: "Thousand Needles",
    hub: "Other",
    x: 45.2,
    y: 50.7
  }
]);

export function buildRareVendorSpawns(
  hordeScan: AuctionScan | null | undefined,
  options: {
    honoredDiscount?: boolean;
    historyMap?: Map<number, ItemHistorySummary> | null;
    houseFloors?: Map<number, Partial<Record<HouseKey, number>>> | null;
  } = {}
): RareVendorSpawnRow[] {
  const honored = Boolean(options.honoredDiscount);
  const scanMap = new Map<
    number,
    {
      name: string;
      icon: string;
      quality: number;
      floor: number;
      market: number;
      median: number;
      change24: number;
      demand: number;
      qty: number;
      saleRate: number;
    }
  >();

  if (Array.isArray(hordeScan?.fields) && Array.isArray(hordeScan?.rows)) {
    const idx = Object.fromEntries(hordeScan.fields.map((f, i) => [f, i]));
    if (idx.id !== undefined && idx.minp !== undefined) {
      for (const row of hordeScan.rows) {
        if ((idx.bkey !== undefined && row[idx.bkey]) || (idx.sfx !== undefined && row[idx.sfx])) {
          continue;
        }
        const id = Number(row[idx.id]);
        if (!Number.isSafeInteger(id) || id <= 0) continue;
        const floor = Number(row[idx.minp]) || 0;
        const prev = scanMap.get(id);
        if (prev && prev.floor > 0 && (floor <= 0 || floor >= prev.floor)) continue;
        scanMap.set(id, {
          name: idx.name !== undefined ? String(row[idx.name] || "") : "",
          icon: idx.icon !== undefined ? String(row[idx.icon] || "") : "",
          quality: idx.q !== undefined ? Number(row[idx.q]) || 1 : 1,
          floor,
          market: idx.mkt !== undefined ? Number(row[idx.mkt]) || 0 : 0,
          median: idx.med !== undefined ? Number(row[idx.med]) || 0 : 0,
          change24: idx.chg24 !== undefined ? Number(row[idx.chg24]) || 0 : 0,
          demand: idx.sold_per_day !== undefined ? Math.max(0, Number(row[idx.sold_per_day]) || 0) : 0,
          qty: idx.qty !== undefined ? Math.max(0, Number(row[idx.qty]) || 0) : 0,
          saleRate: idx.sale_rate !== undefined ? Math.max(0, Number(row[idx.sale_rate]) || 0) : 0
        });
      }
    }
  }

  return RARE_VENDOR_SPAWNS.map(def => {
    const live = scanMap.get(def.id);
    const vendorCost = effectiveVendorCost(def.baseCost, honored);
    const floor = live && live.floor > 0 ? live.floor : null;
    const market = live && live.market > 0 ? live.market : null;
    const netResale = floor !== null ? Math.floor(floor * 0.95) : null;
    const profit = netResale !== null ? netResale - vendorCost : null;
    const roi = profit !== null && vendorCost > 0 ? profit / vendorCost : null;
    const demand = live?.demand ?? 0;
    const qty = live?.qty ?? 0;

    const hist = options.historyMap?.get(def.id);
    const med14d = hist && hist.daysCovered >= 4 ? hist.med14d : null;
    const allyFloor = options.houseFloors?.get(def.id)?.alliance ?? null;
    let anomaly: PriceAnomaly =
      floor !== null
        ? detectPriceAnomaly(floor, market, live?.median ?? 0, live?.change24 ?? 0, med14d, allyFloor)
        : { level: "ok", ratio: null, reason: "" };
    if (
      anomaly.level !== "spike" &&
      floor !== null &&
      med14d &&
      med14d > 0 &&
      floor >= Math.round(med14d * 1.25) &&
      Math.floor(med14d * 0.95) <= vendorCost
    ) {
      anomaly = {
        level: "spike",
        ratio: floor / med14d,
        reason: `AH floor is ${(floor / med14d).toFixed(2)}× its 14d median (${copper(med14d)}) — loses gold at normal price.`
      };
    }

    return {
      ...def,
      name: live?.name || def.name,
      icon: live?.icon || "inv_scroll_06",
      quality: live?.quality || def.quality,
      waypoint: `/way ${def.zone} ${def.x.toFixed(1)} ${def.y.toFixed(1)} ${def.vendorName}`,
      vendorCost,
      floor,
      market,
      netResale,
      profit,
      roi,
      demand,
      qty,
      stockDays: stockCoverage(qty, demand),
      saleRate: live?.saleRate ?? 0,
      listed: floor !== null,
      med14d,
      anomaly
    };
  }).sort(
    (a, b) =>
      (b.profit ?? -Infinity) - (a.profit ?? -Infinity) ||
      b.demand - a.demand ||
      a.name.localeCompare(b.name)
  );
}

export type RareVendorCheckStatus = "bought" | "empty";

export interface RareVendorCheckEntry {
  status: RareVendorCheckStatus;
  atMs: number;
}

export interface RareVendorTimerState {
  phase: "untracked" | "cooling" | "checked-recently" | "window-open";
  label: string;
  detail: string;
  remainingMs: number;
  elapsedMs: number;
  minMinutes: number;
  maxMinutes: number;
}

export interface HubWaypointLoop {
  hub: Exclude<RareVendorHub, "Other">;
  vendorCount: number;
  vendorNames: string[];
  recipeCount: number;
  profitableCount: number;
  bestProfit: number | null;
  waypointMacro: string;
  readyCount: number;
  coolingCount: number;
  nextReadyInMs: number | null;
}

export function respawnWindowFor(def: Pick<RareVendorSpawnDef, "hub">): { minMinutes: number; maxMinutes: number } {
  if (def.hub === "Orgrimmar" || def.hub === "Undercity") {
    return { minMinutes: 30, maxMinutes: 60 };
  }
  return { minMinutes: 45, maxMinutes: 90 };
}

function formatShortMinutes(ms: number): string {
  const mins = Math.max(1, Math.ceil(ms / 60_000));
  if (mins >= 60) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m > 0 ? `${h}h ${m}m` : `${h}h`;
  }
  return `${mins}m`;
}

export function evaluateRareVendorTimer(
  def: Pick<RareVendorSpawnDef, "hub">,
  entry: RareVendorCheckEntry | null | undefined,
  nowMs: number
): RareVendorTimerState {
  const { minMinutes, maxMinutes } = respawnWindowFor(def);
  if (!entry || !Number.isFinite(entry.atMs) || entry.atMs <= 0) {
    return {
      phase: "untracked",
      label: "Ready to check",
      detail: `Limited stock · ~${minMinutes}–${maxMinutes}m respawn window`,
      remainingMs: 0,
      elapsedMs: 0,
      minMinutes,
      maxMinutes
    };
  }

  const elapsedMs = Math.max(0, nowMs - entry.atMs);
  const elapsedMin = Math.floor(elapsedMs / 60_000);
  const elapsedLabel = elapsedMin < 1 ? "just now" : `${formatShortMinutes(elapsedMs)} ago`;

  if (entry.status === "bought") {
    const minMs = minMinutes * 60_000;
    if (elapsedMs < minMs) {
      const remainingMs = minMs - elapsedMs;
      return {
        phase: "cooling",
        label: `Respawn ~${formatShortMinutes(remainingMs)}`,
        detail: `Bought ${elapsedLabel} · ~${minMinutes}–${maxMinutes}m respawn window`,
        remainingMs,
        elapsedMs,
        minMinutes,
        maxMinutes
      };
    }
    return {
      phase: "window-open",
      label: "Window open!",
      detail: `Bought ${elapsedLabel} · respawn window (~${minMinutes}–${maxMinutes}m) is active`,
      remainingMs: 0,
      elapsedMs,
      minMinutes,
      maxMinutes
    };
  }

  // status === "empty" (checked vendor and it was sold out)
  const recheckMs = 20 * 60_000;
  if (elapsedMs < recheckMs) {
    const remainingMs = recheckMs - elapsedMs;
    return {
      phase: "checked-recently",
      label: `Empty ${elapsedLabel}`,
      detail: `Checked sold out ${elapsedLabel} · recheck in ~${formatShortMinutes(remainingMs)}`,
      remainingMs,
      elapsedMs,
      minMinutes,
      maxMinutes
    };
  }

  return {
    phase: "window-open",
    label: "Recheck now",
    detail: `Last seen empty ${elapsedLabel} · worth checking again`,
    remainingMs: 0,
    elapsedMs,
    minMinutes,
    maxMinutes
  };
}

const HUB_LOOP_ORDER: readonly Exclude<RareVendorHub, "Other">[] = [
  "Orgrimmar",
  "Undercity",
  "Booty Bay",
  "Everlook",
  "Moonglade"
];

export function buildHubWaypointLoops(
  rows: RareVendorSpawnRow[],
  checks: Readonly<Record<number, RareVendorCheckEntry>>,
  nowMs: number,
  ignoredIds?: ReadonlySet<number>
): HubWaypointLoop[] {
  return HUB_LOOP_ORDER.map(hub => {
    const hubRows = rows.filter(r => r.hub === hub && !ignoredIds?.has(r.id));
    const uniqueVendors = new Map<number, { name: string; waypoint: string }>();
    let profitableCount = 0;
    let bestProfit: number | null = null;
    let readyCount = 0;
    let coolingCount = 0;
    let nextReadyInMs: number | null = null;

    for (const r of hubRows) {
      if (!uniqueVendors.has(r.npcId)) {
        uniqueVendors.set(r.npcId, { name: r.vendorName, waypoint: r.waypoint });
      }
      if ((r.profit ?? 0) >= 5000) profitableCount++;
      if (r.profit !== null && (bestProfit === null || r.profit > bestProfit)) {
        bestProfit = r.profit;
      }
      const timer = evaluateRareVendorTimer(r, checks[r.id], nowMs);
      if (timer.phase === "untracked" || timer.phase === "window-open") {
        readyCount++;
      } else {
        coolingCount++;
        if (nextReadyInMs === null || timer.remainingMs < nextReadyInMs) {
          nextReadyInMs = timer.remainingMs;
        }
      }
    }

    const vendorList = [...uniqueVendors.values()];
    return {
      hub,
      vendorCount: vendorList.length,
      vendorNames: vendorList.map(v => v.name),
      recipeCount: hubRows.length,
      profitableCount,
      bestProfit,
      waypointMacro: vendorList.map(v => v.waypoint).join("\n"),
      readyCount,
      coolingCount,
      nextReadyInMs
    };
  }).filter(h => h.vendorCount > 0);
}

export function filterRareVendorSpawns(
  rows: RareVendorSpawnRow[],
  filters: RareVendorFilterState = {}
): RareVendorSpawnRow[] {
  const hub = filters.hub ?? "all";
  const query = String(filters.query || "").trim().toLowerCase();
  const minProfitCopper =
    filters.minProfitGold === undefined || filters.minProfitGold === ""
      ? 0
      : Math.max(0, Number(filters.minProfitGold) || 0) * 10000;
  const includeUnlisted = filters.includeUnlisted ?? true;
  const sort = filters.sort ?? "profit";
  const defaultDir = sort === "vendorCost" || sort === "zone" || sort === "name" ? 1 : -1;
  const dir = filters.direction === "asc" ? 1 : filters.direction === "desc" ? -1 : defaultDir;

  return rows
    .filter(row => {
      if (filters.ignoredIds?.has(row.id)) return false;
      if (hub !== "all" && row.hub !== hub) return false;
      if (
        query &&
        !row.name.toLowerCase().includes(query) &&
        !row.vendorName.toLowerCase().includes(query) &&
        !row.zone.toLowerCase().includes(query) &&
        !row.profession.toLowerCase().includes(query) &&
        !String(row.id).includes(query)
      ) {
        return false;
      }
      if (!row.listed) {
        return includeUnlisted;
      }
      return (row.profit ?? -Infinity) >= minProfitCopper;
    })
    .sort((a, b) => {
      const cmp =
        sort === "name"
          ? a.name.localeCompare(b.name)
          : sort === "zone"
            ? a.zone.localeCompare(b.zone) || a.vendorName.localeCompare(b.vendorName)
            : ((a[sort] ?? -Infinity) as number) - ((b[sort] ?? -Infinity) as number);
      return cmp * dir || (b.profit ?? -Infinity) - (a.profit ?? -Infinity) || a.name.localeCompare(b.name);
    });
}
