import { categoryOf, stockCoverage } from "./core.js";

export const CROSS_HOUSES = Object.freeze({ alliance: "Alliance", horde: "Horde", neutral: "Blackwater" });
export const CROSS_ROUTES = Object.freeze([
  ["horde", "neutral"], ["neutral", "horde"],
  ["alliance", "neutral"], ["neutral", "alliance"]
]);

export function assertAlignedHouseSnapshots(scans) {
  const timestamps = ["alliance", "horde", "neutral"].map(house => Number(scans?.[house]?.ts));
  if (timestamps.some(timestamp => !Number.isSafeInteger(timestamp) || timestamp <= 0)) {
    throw new Error("An auction house is missing a valid snapshot time.");
  }
  if (new Set(timestamps).size !== 1) {
    throw new Error("Auction houses are from different snapshot hours. Refresh after the next market update.");
  }
}

function plainItems(scan) {
  if (!Array.isArray(scan?.fields) || !Array.isArray(scan?.rows)) throw new Error("An auction house returned an unexpected format.");
  const index = Object.fromEntries(scan.fields.map((field, position) => [field, position]));
  for (const field of ["id", "bkey", "sfx", "name", "cls", "minp", "qty", "sold_per_day"]) {
    if (!(field in index)) throw new Error(`An auction house is missing ${field}.`);
  }
  const items = new Map();
  for (const row of scan.rows) {
    if (row[index.bkey] || row[index.sfx] || [2, 4].includes(Number(row[index.cls]))) continue;
    const id = Number(row[index.id]);
    const floor = Number(row[index.minp]);
    if (!Number.isSafeInteger(id) || id <= 0 || !Number.isSafeInteger(floor) || floor <= 0) continue;
    const previous = items.get(id);
    if (previous && previous.floor <= floor) continue;
    items.set(id, {
      id, name: String(row[index.name] || `Item #${id}`), floor,
      qty: Math.max(0, Number(row[index.qty]) || 0),
      demand: Math.max(0, Number(row[index.sold_per_day]) || 0),
      icon: String(row[index.icon] || ""),
      quality: Number(row[index.q]) || 0
    });
  }
  return items;
}

export function buildCrossHouseDeals(scans) {
  assertAlignedHouseSnapshots(scans);
  const markets = Object.fromEntries(Object.keys(CROSS_HOUSES).map(house => [house, plainItems(scans?.[house])]));
  const ids = new Set(Object.values(markets).flatMap(market => [...market.keys()]));
  const deals = [];
  for (const id of ids) {
    const prices = Object.fromEntries(Object.keys(CROSS_HOUSES).map(house => [house, markets[house].get(id)?.floor ?? null]));
    for (const [buyHouse, sellHouse] of CROSS_ROUTES) {
      const buyItem = markets[buyHouse].get(id);
      const sellItem = markets[sellHouse].get(id);
      if (!buyItem || !sellItem) continue;
      const cutPercent = sellHouse === "neutral" ? 15 : 5;
      const resaleAfterCut = Math.floor(sellItem.floor * (100 - cutPercent) / 100);
      const profit = resaleAfterCut - buyItem.floor;
      if (profit <= 0) continue;
      const demand = sellItem.demand;
      deals.push({
        id, name: sellItem.name || buyItem.name, category: categoryOf(sellItem.name || buyItem.name), icon: sellItem.icon || buyItem.icon,
        quality: sellItem.quality || buyItem.quality,
        buyHouse, sellHouse, buy: buyItem.floor, resale: sellItem.floor,
        resaleAfterCut, cutPercent, profit, roi: profit / buyItem.floor,
        demand, stockQty: sellItem.qty, stockDays: stockCoverage(sellItem.qty, demand),
        prices
      });
    }
  }
  return deals;
}

export function filterCrossHouseDeals(deals, filters = {}) {
  const query = String(filters.query || "").trim().toLowerCase();
  const route = filters.route || "all";
  const minProfit = Math.max(0, Number(filters.minProfit) || 0) * 10000;
  const minRoi = Math.max(0, Number(filters.minRoi) || 0);
  const minDaily = Math.max(0, Number(filters.minDaily) || 0);
  const maxStockDays = Number(filters.maxStockDays) > 0 ? Number(filters.maxStockDays) : Infinity;
  const sort = ["profit", "roi", "demand", "stockDays", "name", "route", "alliance", "horde", "neutral"].includes(filters.sort) ? filters.sort : "profit";
  const direction = filters.direction === "asc" || filters.direction === "desc"
    ? filters.direction : ["name", "route", "stockDays", "alliance", "horde", "neutral"].includes(sort) ? "asc" : "desc";
  const sortValue = item => sort === "route" ? `${item.buyHouse}-${item.sellHouse}` :
    ["alliance", "horde", "neutral"].includes(sort) ? item.prices[sort] : item[sort];
  return deals.filter(item =>
    (route === "all" || route === "horde" && (item.buyHouse === "horde" || item.sellHouse === "horde") || `${item.buyHouse}-${item.sellHouse}` === route) &&
    (!query || item.name.toLowerCase().includes(query) || String(item.id).includes(query)) &&
    item.profit >= minProfit && item.roi * 100 >= minRoi && item.demand >= minDaily &&
    (maxStockDays === Infinity || item.stockDays !== null && item.stockDays <= maxStockDays)
  ).sort((a, b) => {
    const left = sortValue(a);
    const right = sortValue(b);
    if (left === null || left === undefined) return right === null || right === undefined ? 0 : 1;
    if (right === null || right === undefined) return -1;
    const compared = typeof left === "string" ? left.localeCompare(right) : left - right;
    return (direction === "asc" ? compared : -compared) || b.profit - a.profit || a.name.localeCompare(b.name) || a.buyHouse.localeCompare(b.buyHouse);
  });
}
