export type TradeHouse = "horde" | "bw" | "vendor";
export type TradeStrategyTag =
  | "craft"
  | "bw-arb"
  | "dip"
  | "vendor"
  | "dmf"
  | "snipe"
  | "other";

export interface LedgerTrade {
  id: string;
  itemId: number;
  itemName: string;
  icon: string;
  quality: number;
  strategy: TradeStrategyTag;
  qty: number;
  buyUnitCopper: number;
  buyHouse: TradeHouse;
  boughtAtMs: number;
  /** Null while still in bags / posted on AH */
  soldAtMs: number | null;
  /** Gross sale unit price in copper (before AH cut) */
  sellUnitCopper: number | null;
  sellHouse: TradeHouse | null;
  /** Net realized profit in copper across full qty (after 5% Horde / 15% BW / 0% Vendor cut) */
  netProfitCopper: number | null;
  note?: string;
}

export interface LedgerItemPerf {
  itemId: number;
  itemName: string;
  icon: string;
  quality: number;
  closedTrades: number;
  openTrades: number;
  openQty: number;
  openCostCopper: number;
  oldestOpenDays: number;
  wins: number;
  losses: number;
  winRatePct: number;
  realizedProfitCopper: number;
  avgHoldHours: number | null;
  status: "winner" | "neutral" | "loser" | "stale";
}

export interface LedgerSummary {
  openCount: number;
  closedCount: number;
  capitalInBagsCopper: number;
  realizedProfitCopper: number;
  realizedProfit7dCopper: number;
  realizedProfit24hCopper: number;
  winRatePct: number | null;
  avgRoiPct: number | null;
  goldPerHourCopper: number | null;
  itemStats: Map<number, LedgerItemPerf>;
  topWinners: LedgerItemPerf[];
  underperformers: LedgerItemPerf[];
}

export function ahCutRate(house: TradeHouse): number {
  if (house === "bw") return 0.15;
  if (house === "horde") return 0.05;
  return 0;
}

export function computeNetTradeProfit(
  qty: number,
  buyUnitCopper: number,
  sellUnitCopper: number,
  sellHouse: TradeHouse
): number {
  const gross = Math.max(0, Math.round(sellUnitCopper)) * Math.max(1, Math.round(qty));
  const netSale = Math.floor(gross * (1 - ahCutRate(sellHouse)));
  const cost = Math.max(0, Math.round(buyUnitCopper)) * Math.max(1, Math.round(qty));
  return netSale - cost;
}

export function createOpenTrade(input: {
  itemId: number;
  itemName: string;
  icon?: string;
  quality?: number;
  strategy?: TradeStrategyTag;
  qty: number;
  buyUnitCopper: number;
  buyHouse?: TradeHouse;
  boughtAtMs?: number;
  note?: string;
}): LedgerTrade {
  const now = input.boughtAtMs ?? Date.now();
  return {
    id: `tr_${now}_${Math.random().toString(36).slice(2, 8)}`,
    itemId: input.itemId,
    itemName: input.itemName,
    icon: input.icon ?? "",
    quality: input.quality ?? 1,
    strategy: input.strategy ?? "other",
    qty: Math.max(1, Math.round(input.qty)),
    buyUnitCopper: Math.max(1, Math.round(input.buyUnitCopper)),
    buyHouse: input.buyHouse ?? "horde",
    boughtAtMs: now,
    soldAtMs: null,
    sellUnitCopper: null,
    sellHouse: null,
    netProfitCopper: null,
    note: input.note
  };
}

export function closeLedgerTrade(
  trade: LedgerTrade,
  sellUnitCopper: number,
  sellHouse: TradeHouse = "horde",
  soldAtMs: number = Date.now()
): LedgerTrade {
  const netProfitCopper = computeNetTradeProfit(
    trade.qty,
    trade.buyUnitCopper,
    sellUnitCopper,
    sellHouse
  );
  return {
    ...trade,
    soldAtMs,
    sellUnitCopper: Math.max(0, Math.round(sellUnitCopper)),
    sellHouse,
    netProfitCopper
  };
}

/**
 * Summarizes real realized profit, capital tied up in bags, win rate, and per-item
 * performance so the Session Queue automatically prioritizes proven winners and flags dead stock.
 */
export function summarizeTradeLedger(
  trades: LedgerTrade[],
  nowMs: number = Date.now()
): LedgerSummary {
  const itemBuckets = new Map<
    number,
    {
      itemName: string;
      icon: string;
      quality: number;
      closedTrades: number;
      openTrades: number;
      openQty: number;
      openCostCopper: number;
      oldestOpenMs: number | null;
      wins: number;
      losses: number;
      realizedProfitCopper: number;
      holdHoursSum: number;
      holdSamples: number;
    }
  >();

  let openCount = 0;
  let closedCount = 0;
  let capitalInBagsCopper = 0;
  let realizedProfitCopper = 0;
  let realizedProfit7dCopper = 0;
  let realizedProfit24hCopper = 0;
  let totalWins = 0;
  let totalClosedCost = 0;

  const dayAgo = nowMs - 24 * 3600_000;
  const weekAgo = nowMs - 7 * 24 * 3600_000;
  const sessionDays = new Set<string>();

  for (const t of trades) {
    let b = itemBuckets.get(t.itemId);
    if (!b) {
      b = {
        itemName: t.itemName,
        icon: t.icon,
        quality: t.quality,
        closedTrades: 0,
        openTrades: 0,
        openQty: 0,
        openCostCopper: 0,
        oldestOpenMs: null,
        wins: 0,
        losses: 0,
        realizedProfitCopper: 0,
        holdHoursSum: 0,
        holdSamples: 0
      };
      itemBuckets.set(t.itemId, b);
    }

    const totalCost = t.buyUnitCopper * t.qty;
    if (t.soldAtMs === null || t.netProfitCopper === null) {
      openCount++;
      capitalInBagsCopper += totalCost;
      b.openTrades++;
      b.openQty += t.qty;
      b.openCostCopper += totalCost;
      if (b.oldestOpenMs === null || t.boughtAtMs < b.oldestOpenMs) {
        b.oldestOpenMs = t.boughtAtMs;
      }
    } else {
      closedCount++;
      totalClosedCost += totalCost;
      realizedProfitCopper += t.netProfitCopper;
      if (t.soldAtMs >= weekAgo) realizedProfit7dCopper += t.netProfitCopper;
      if (t.soldAtMs >= dayAgo) realizedProfit24hCopper += t.netProfitCopper;
      sessionDays.add(new Date(t.soldAtMs).toISOString().slice(0, 10));

      b.closedTrades++;
      b.realizedProfitCopper += t.netProfitCopper;
      if (t.netProfitCopper > 0) {
        totalWins++;
        b.wins++;
      } else {
        b.losses++;
      }
      if (t.soldAtMs >= t.boughtAtMs) {
        b.holdHoursSum += (t.soldAtMs - t.boughtAtMs) / 3600_000;
        b.holdSamples++;
      }
    }
  }

  const itemStats = new Map<number, LedgerItemPerf>();
  for (const [itemId, b] of itemBuckets.entries()) {
    const oldestOpenDays =
      b.oldestOpenMs !== null ? Math.max(0, (nowMs - b.oldestOpenMs) / (24 * 3600_000)) : 0;
    const winRatePct =
      b.closedTrades > 0 ? Math.round((b.wins / b.closedTrades) * 100) : 0;
    const avgHoldHours =
      b.holdSamples > 0 ? Math.round((b.holdHoursSum / b.holdSamples) * 10) / 10 : null;

    let status: LedgerItemPerf["status"] = "neutral";
    if (b.closedTrades >= 1 && b.realizedProfitCopper > 0 && winRatePct >= 60) {
      status = "winner";
    } else if (b.closedTrades >= 1 && b.realizedProfitCopper < 0) {
      status = "loser";
    } else if (b.openTrades > 0 && oldestOpenDays >= 5) {
      status = "stale";
    }

    itemStats.set(itemId, {
      itemId,
      itemName: b.itemName,
      icon: b.icon,
      quality: b.quality,
      closedTrades: b.closedTrades,
      openTrades: b.openTrades,
      openQty: b.openQty,
      openCostCopper: b.openCostCopper,
      oldestOpenDays: Math.round(oldestOpenDays * 10) / 10,
      wins: b.wins,
      losses: b.losses,
      winRatePct,
      realizedProfitCopper: b.realizedProfitCopper,
      avgHoldHours,
      status
    });
  }

  const allPerfs = [...itemStats.values()];
  const topWinners = allPerfs
    .filter(p => p.realizedProfitCopper > 0)
    .sort((a, b) => b.realizedProfitCopper - a.realizedProfitCopper)
    .slice(0, 8);

  const underperformers = allPerfs
    .filter(p => p.status === "loser" || p.status === "stale")
    .sort((a, b) => a.realizedProfitCopper - b.realizedProfitCopper || b.oldestOpenDays - a.oldestOpenDays)
    .slice(0, 8);

  // Estimate realized gold per active trading hour (assume ~30m AH session per active trading day)
  const estHours = Math.max(0.5, sessionDays.size * 0.5);
  const goldPerHourCopper =
    closedCount > 0 ? Math.round(realizedProfitCopper / estHours) : null;

  return {
    openCount,
    closedCount,
    capitalInBagsCopper,
    realizedProfitCopper,
    realizedProfit7dCopper,
    realizedProfit24hCopper,
    winRatePct: closedCount > 0 ? Math.round((totalWins / closedCount) * 100) : null,
    avgRoiPct:
      totalClosedCost > 0 ? Math.round((realizedProfitCopper / totalClosedCost) * 100) : null,
    goldPerHourCopper,
    itemStats,
    topWinners,
    underperformers
  };
}

/**
 * Parses TSM Accounting CSV exports or simple CSV (`itemString/name,qty,price,time,type`)
 * into LedgerTrade records so players can import real WoW sale/purchase logs in 1 paste.
 */
export function parseAccountingCsv(
  csvText: string,
  itemNameById?: Map<number, { name: string; icon: string; quality: number }>
): { imported: LedgerTrade[]; skipped: number } {
  const lines = csvText
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return { imported: [], skipped: 0 };

  const header = lines[0].toLowerCase().split(",").map(s => s.replace(/^"|"$/g, "").trim());
  const col = (names: string[]) => header.findIndex(h => names.some(n => h.includes(n)));

  const iItem = col(["itemstring", "item_id", "itemid", "item"]);
  const iName = col(["itemname", "item name", "name"]);
  const iQty = col(["quantity", "qty", "stack"]);
  const iPrice = col(["price", "buyout", "copper", "cost"]);
  const iTime = col(["time", "date", "timestamp"]);
  const iType = col(["type", "action", "source"]);

  if (iPrice < 0 || (iItem < 0 && iName < 0)) return { imported: [], skipped: lines.length - 1 };

  const imported: LedgerTrade[] = [];
  let skipped = 0;

  for (let idx = 1; idx < lines.length; idx++) {
    const parts = lines[idx].split(",").map(s => s.replace(/^"|"$/g, "").trim());
    const rawItem = iItem >= 0 ? parts[iItem] ?? "" : "";
    const idMatch = rawItem.match(/i:(\d+)/) || rawItem.match(/^(\d+)$/);
    const itemId = idMatch ? Number(idMatch[1]) : 0;
    const meta = itemId > 0 ? itemNameById?.get(itemId) : undefined;
    const itemName = (iName >= 0 && parts[iName]) || meta?.name || rawItem || `Item #${itemId}`;
    const qty = Math.max(1, Math.round(Number(iQty >= 0 ? parts[iQty] : 1) || 1));
    const price = Math.round(Number(parts[iPrice]) || 0);
    if (!itemName || price <= 0) {
      skipped++;
      continue;
    }

    let tsMs = Date.now();
    if (iTime >= 0 && parts[iTime]) {
      const num = Number(parts[iTime]);
      if (Number.isFinite(num) && num > 1_000_000_000) {
        tsMs = num > 10_000_000_000 ? num : num * 1000;
      } else {
        const parsedDate = Date.parse(parts[iTime]);
        if (Number.isFinite(parsedDate)) tsMs = parsedDate;
      }
    }

    const typeStr = (iType >= 0 ? parts[iType] : "buy").toLowerCase();
    const isSale = typeStr.includes("sale") || typeStr.includes("sell") || typeStr.includes("auction");

    if (isSale) {
      // Standalone sale record (cost unknown -> estimate 0 cost flagged in note so user can adjust)
      imported.push({
        id: `imp_${tsMs}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
        itemId,
        itemName,
        icon: meta?.icon ?? "",
        quality: meta?.quality ?? 1,
        strategy: "other",
        qty,
        buyUnitCopper: Math.round(price * 0.75),
        buyHouse: "horde",
        boughtAtMs: tsMs - 3600_000,
        soldAtMs: tsMs,
        sellUnitCopper: price,
        sellHouse: "horde",
        netProfitCopper: computeNetTradeProfit(qty, Math.round(price * 0.75), price, "horde"),
        note: "Imported sale (verify buy cost)"
      });
    } else {
      imported.push(
        createOpenTrade({
          itemId,
          itemName,
          icon: meta?.icon ?? "",
          quality: meta?.quality ?? 1,
          strategy: "other",
          qty,
          buyUnitCopper: price,
          buyHouse: "horde",
          boughtAtMs: tsMs,
          note: "Imported purchase"
        })
      );
    }
  }

  return { imported, skipped };
}
