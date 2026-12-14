import type { BwHouseMeta, ItemHistorySummary } from "./history.ts";
import { copper } from "./money.ts";
import type { AuctionScan, HouseKey, HouseScans } from "./types.ts";

export type RadarGroup = "transmute" | "essence" | "staple";

export type RadarSignal =
  | "arb-bh-to-horde"
  | "arb-horde-to-bh"
  | "ghost-trap"
  | "watch";

export interface RadarWatchEntry {
  id: number;
  name: string;
  group: RadarGroup;
  tag: string;
}

export const TRANSMUTE_RADAR_ITEMS: readonly RadarWatchEntry[] = Object.freeze([
  // High-velocity Transmutes & Cooldowns (outputs + key inputs)
  { id: 12360, name: "Arcanite Bar", group: "transmute", tag: "48h Transmute" },
  { id: 12363, name: "Arcane Crystal", group: "transmute", tag: "Arcanite mat" },
  { id: 14342, name: "Mooncloth", group: "transmute", tag: "4d Tailoring CD" },
  { id: 14256, name: "Felcloth", group: "transmute", tag: "Mooncloth mat" },
  { id: 15409, name: "Refined Deeprock Salt", group: "transmute", tag: "3d Salt CD" },
  { id: 15407, name: "Cured Rugged Hide", group: "transmute", tag: "Leatherworking CD" },
  { id: 12655, name: "Enchanted Thorium Bar", group: "transmute", tag: "Enchanting bar" },
  { id: 11371, name: "Dark Iron Bar", group: "transmute", tag: "Raid smelting" },

  // Transmute Essences & High-Turnover Elementals
  { id: 7080, name: "Essence of Water", group: "essence", tag: "24h Transmute" },
  { id: 7082, name: "Essence of Air", group: "essence", tag: "24h Transmute" },
  { id: 7078, name: "Essence of Fire", group: "essence", tag: "24h Transmute" },
  { id: 7076, name: "Essence of Earth", group: "essence", tag: "24h Transmute" },
  { id: 12808, name: "Essence of Undeath", group: "essence", tag: "Undeath→Water mat" },
  { id: 12803, name: "Living Essence", group: "essence", tag: "Life→Earth mat" },
  { id: 7077, name: "Heart of Fire", group: "essence", tag: "Elem. Fire split" },
  { id: 7067, name: "Elemental Earth", group: "essence", tag: "Raid protection mat" },
  { id: 7068, name: "Elemental Fire", group: "essence", tag: "GFPP mat" },

  // High-Velocity Endgame Raid & Enchanting Staples
  { id: 13468, name: "Black Lotus", group: "staple", tag: "Flask mat" },
  { id: 12811, name: "Righteous Orb", group: "staple", tag: "Crusader mat" },
  { id: 14344, name: "Large Brilliant Shard", group: "staple", tag: "Endgame shard" },
  { id: 16203, name: "Greater Eternal Essence", group: "staple", tag: "Endgame essence" },
  { id: 15417, name: "Devilsaur Leather", group: "staple", tag: "BiS leather" },
  { id: 13444, name: "Major Mana Potion", group: "staple", tag: "Raid consumable" },
  { id: 13452, name: "Elixir of the Mongoose", group: "staple", tag: "Raid consumable" },
  { id: 13512, name: "Flask of Supreme Power", group: "staple", tag: "Raid flask" },
  { id: 13510, name: "Flask of the Titans", group: "staple", tag: "Raid flask" }
]);

export interface TransmuteRadarRow {
  id: number;
  name: string;
  group: RadarGroup;
  tag: string;
  icon: string;
  quality: number;
  hordeFloor: number | null;
  bhFloor: number | null;
  allianceFloor: number | null;
  hordeQty: number;
  hordeAuctions: number;
  bhQty: number;
  bhAuctions: number;
  demand: number;
  saleRate: number | null;
  hordeToBhProfit: number | null;
  bhToHordeProfit: number | null;
  cheaperBuyHouse: HouseKey | null;
  buySavings: number;
  signal: RadarSignal;
  signalLabel: string;
  signalNote: string;
  bestProfit: number | null;
  bestRoi: number | null;
}

interface ScanItemSummary {
  name: string;
  icon: string;
  quality: number;
  floor: number;
  qty: number;
  auctions: number;
  demand: number;
  saleRate: number | null;
}

function indexTrackedItems(
  scan: AuctionScan | undefined,
  trackedIds: ReadonlySet<number>
): Map<number, ScanItemSummary> {
  const map = new Map<number, ScanItemSummary>();
  if (!Array.isArray(scan?.fields) || !Array.isArray(scan?.rows)) return map;
  const idx = Object.fromEntries(scan.fields.map((f, i) => [f, i]));
  if (idx.id === undefined || idx.minp === undefined) return map;

  for (const row of scan.rows) {
    if ((idx.bkey !== undefined && row[idx.bkey]) || (idx.sfx !== undefined && row[idx.sfx])) {
      continue;
    }
    const id = Number(row[idx.id]);
    if (!trackedIds.has(id)) continue;
    const floor = Number(row[idx.minp]);
    if (!Number.isSafeInteger(floor) || floor <= 0) continue;
    const prev = map.get(id);
    if (prev && prev.floor <= floor) continue;
    const rawSr =
      idx.sale_rate === undefined || row[idx.sale_rate] == null ? NaN : Number(row[idx.sale_rate]);
    map.set(id, {
      name: idx.name === undefined ? "" : String(row[idx.name] || ""),
      icon: idx.icon === undefined ? "" : String(row[idx.icon] || ""),
      quality: idx.q === undefined ? 1 : Number(row[idx.q]) || 1,
      floor,
      qty: idx.qty === undefined ? 0 : Math.max(0, Number(row[idx.qty]) || 0),
      auctions: idx.n === undefined ? 0 : Math.max(0, Number(row[idx.n]) || 0),
      demand: idx.sold_per_day === undefined ? 0 : Math.max(0, Number(row[idx.sold_per_day]) || 0),
      saleRate: Number.isFinite(rawSr) && rawSr >= 0 ? rawSr : null
    });
  }
  return map;
}

function medianOf(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

const SIGNAL_ORDER: Record<RadarSignal, number> = {
  "arb-bh-to-horde": 3,
  "arb-horde-to-bh": 3,
  watch: 2,
  "ghost-trap": 1
};

export function buildTransmuteRadar(
  houseScans: Partial<HouseScans> | null | undefined,
  watchlist: readonly RadarWatchEntry[] = TRANSMUTE_RADAR_ITEMS,
  options: {
    historyMap?: Map<number, ItemHistorySummary> | null;
    bwHistoryMap?: Map<number, ItemHistorySummary> | null;
    bwMetaMap?: Map<number, BwHouseMeta> | null;
  } = {}
): TransmuteRadarRow[] {
  if (!houseScans?.horde && !houseScans?.neutral) return [];
  const trackedIds = new Set(watchlist.map(w => w.id));
  const hordeMap = indexTrackedItems(houseScans.horde, trackedIds);
  const bhMap = indexTrackedItems(houseScans.neutral, trackedIds);
  const allyMap = indexTrackedItems(houseScans.alliance, trackedIds);

  const rows: TransmuteRadarRow[] = [];

  for (const entry of watchlist) {
    const h = hordeMap.get(entry.id);
    const bh = bhMap.get(entry.id);
    const al = allyMap.get(entry.id);
    if (!h && !bh) continue;

    const hordeFloor = h?.floor ?? null;
    const bhFloor = bh?.floor ?? null;
    const allianceFloor = al?.floor ?? null;
    const demand = h?.demand ?? bh?.demand ?? 0;
    const saleRate = h?.saleRate ?? bh?.saleRate ?? null;

    const hordeToBhProfit =
      hordeFloor !== null && bhFloor !== null
        ? Math.floor(bhFloor * 0.85) - hordeFloor
        : null;
    const bhToHordeProfit =
      hordeFloor !== null && bhFloor !== null
        ? Math.floor(hordeFloor * 0.95) - bhFloor
        : null;

    const hordeToBhBuyerOk =
      allianceFloor === null || (bhFloor !== null && bhFloor <= allianceFloor * 1.05);

    const hordeHist = options.historyMap?.get(entry.id);
    const hordeMed14d = hordeHist && hordeHist.daysCovered >= 4 ? hordeHist.med14d : null;
    const hordeMed3d =
      hordeHist && hordeHist.points.length >= 3
        ? medianOf(hordeHist.points.slice(-3).map(p => p.minp))
        : null;
    const bwHist = options.bwHistoryMap?.get(entry.id);
    const bwMed14d = bwHist && bwHist.daysCovered >= 4 ? bwHist.med14d : null;
    const bwMeta = options.bwMetaMap?.get(entry.id) ?? null;

    // Catch Horde 14d reset traps while allowing sustained 3-day market repricing
    const hordeEffectiveMed =
      hordeMed14d !== null &&
      hordeMed3d !== null &&
      hordeMed3d > hordeMed14d * 1.15 &&
      (h?.auctions ?? 0) >= 5
        ? hordeMed3d
        : hordeMed14d;
    const hordeResetTrap =
      hordeFloor !== null &&
      bhFloor !== null &&
      hordeEffectiveMed !== null &&
      hordeEffectiveMed > 0 &&
      hordeFloor >= Math.round(hordeEffectiveMed * 1.2) &&
      Math.floor(hordeEffectiveMed * 0.95) <= bhFloor;

    // Catch BW spike/dead traps on Horde -> BW trades
    const bwSpikeOrDeadTrap =
      hordeFloor !== null &&
      bhFloor !== null &&
      (Boolean(bwMeta?.isBwSpikeWall) ||
        Boolean(bwMeta?.overpricedVsAlliance) ||
        bwMeta?.tier === "dead" ||
        (bwMed14d !== null &&
          bwMed14d > 0 &&
          bhFloor >= Math.round(bwMed14d * 1.25) &&
          Math.floor(bwMed14d * 0.85) <= hordeFloor));

    let cheaperBuyHouse: HouseKey | null = null;
    let buySavings = 0;
    if (hordeFloor !== null && bhFloor !== null && hordeFloor !== bhFloor) {
      if (bhFloor < hordeFloor) {
        cheaperBuyHouse = "neutral";
        buySavings = hordeFloor - bhFloor;
      } else {
        cheaperBuyHouse = "horde";
        buySavings = bhFloor - hordeFloor;
      }
    }

    let signal: RadarSignal = "watch";
    let signalLabel = "No arb";
    let signalNote = "Spread inside 5%/15% cut";
    let bestProfit: number | null =
      bhToHordeProfit !== null && hordeToBhProfit !== null
        ? Math.max(
            hordeResetTrap ? -Infinity : bhToHordeProfit,
            hordeToBhBuyerOk && !bwSpikeOrDeadTrap ? hordeToBhProfit : -Infinity
          )
        : !hordeResetTrap && bhToHordeProfit !== null
          ? bhToHordeProfit
          : hordeToBhBuyerOk && !bwSpikeOrDeadTrap
            ? hordeToBhProfit
            : null;
    let bestRoi: number | null = null;

    const bhToHordeActionable = bhToHordeProfit !== null && bhToHordeProfit > 0 && !hordeResetTrap;
    const hordeToBhActionable =
      hordeToBhProfit !== null && hordeToBhProfit > 0 && hordeToBhBuyerOk && !bwSpikeOrDeadTrap;

    if (
      bhToHordeActionable &&
      (!hordeToBhActionable || bhToHordeProfit >= (hordeToBhProfit ?? 0))
    ) {
      signal = "arb-bh-to-horde";
      signalLabel = "Buy BH → Horde";
      signalNote = `${bh?.auctions ?? 0} on BH · sells on Horde (5% cut)`;
      bestProfit = bhToHordeProfit;
      bestRoi = bhFloor ? bhToHordeProfit / bhFloor : null;
    } else if (hordeToBhActionable) {
      signal = "arb-horde-to-bh";
      signalLabel = "Buy Horde → BH";
      signalNote =
        allianceFloor === null
          ? `Unlisted Alliance · ${bh?.auctions ?? 0} BH`
          : allianceFloor > (bhFloor ?? 0)
            ? `Ally saves ${copper(allianceFloor - (bhFloor ?? 0))} · ${bh?.auctions ?? 0} BH`
            : `Matches Alliance · ${bh?.auctions ?? 0} BH`;
      bestProfit = hordeToBhProfit;
      bestRoi = hordeFloor ? hordeToBhProfit / hordeFloor : null;
    } else if (bhToHordeProfit !== null && bhToHordeProfit > 0 && hordeResetTrap) {
      signal = "ghost-trap";
      signalLabel = "Horde reset trap";
      signalNote = `Horde ${hordeEffectiveMed === hordeMed3d ? "3d" : "14d"} med is ${copper(hordeEffectiveMed ?? 0)} — buying on BW at ${copper(bhFloor ?? 0)} loses gold`;
      bestProfit = null;
      bestRoi = null;
    } else if (hordeToBhProfit !== null && hordeToBhProfit > 0 && (!hordeToBhBuyerOk || bwSpikeOrDeadTrap)) {
      signal = "ghost-trap";
      signalLabel = !hordeToBhBuyerOk ? "BH trap (Ally cheaper)" : "BW spike / dead trap";
      signalNote = !hordeToBhBuyerOk
        ? `Alliance is ${copper(allianceFloor ?? 0)} — won't sell on BH`
        : bwMeta?.reason || `BW 14d med (${copper(bwMed14d ?? 0)}) loses gold after 15% cut`;
      bestProfit = null;
      bestRoi = null;
    } else if (cheaperBuyHouse === "neutral" && buySavings >= 500) {
      signal = "watch";
      signalLabel = "Cheaper mat on BH";
      signalNote = `Save ${copper(buySavings)} buying on BH vs Horde`;
    } else if (hordeFloor === null || bhFloor === null) {
      signal = "watch";
      signalLabel = bhFloor === null ? "Unlisted on BH" : "Unlisted on Horde";
      signalNote = "Needs both houses to price-check";
      bestProfit = null;
    }

    rows.push({
      id: entry.id,
      name: h?.name || bh?.name || entry.name,
      group: entry.group,
      tag: entry.tag,
      icon: h?.icon || bh?.icon || al?.icon || "",
      quality: h?.quality ?? bh?.quality ?? 1,
      hordeFloor,
      bhFloor,
      allianceFloor,
      hordeQty: h?.qty ?? 0,
      hordeAuctions: h?.auctions ?? 0,
      bhQty: bh?.qty ?? 0,
      bhAuctions: bh?.auctions ?? 0,
      demand,
      saleRate,
      hordeToBhProfit,
      bhToHordeProfit,
      cheaperBuyHouse,
      buySavings,
      signal,
      signalLabel,
      signalNote,
      bestProfit: bestProfit !== null && Number.isFinite(bestProfit) ? bestProfit : null,
      bestRoi
    });
  }

  return rows.sort((a, b) => {
    const orderDiff = SIGNAL_ORDER[b.signal] - SIGNAL_ORDER[a.signal];
    if (orderDiff !== 0) return orderDiff;
    if (
      (a.signal === "arb-bh-to-horde" || a.signal === "arb-horde-to-bh") &&
      (b.signal === "arb-bh-to-horde" || b.signal === "arb-horde-to-bh")
    ) {
      return (b.bestProfit ?? 0) - (a.bestProfit ?? 0) || b.demand - a.demand;
    }
    return b.demand - a.demand || a.name.localeCompare(b.name);
  });
}
