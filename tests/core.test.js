import test from "node:test";
import assert from "node:assert/strict";
import { buildOpportunities, buildFirstAidBooks, buildReverseOpportunities, filterReverseOpportunities, categoryOf, filterAndSort, tradePicks, planGoldGoal, stockCoverage, speedLabel, stockSpeedFill, copper, moneyParts, FAST_SALE_MIN_DAILY, FAST_SALE_MIN_PROFIT } from "../dist/core.js";

test("stock-speed bars track the same bands as the selling-speed label", () => {
  assert.equal(speedLabel(0.5), "Sells fast");
  assert.equal(speedLabel(2.5), "Sells steadily");
  assert.equal(speedLabel(8), "Sells slowly");
  assert.ok(stockSpeedFill(0.5) > stockSpeedFill(2.5));
  assert.ok(stockSpeedFill(2.5) > stockSpeedFill(8));
  assert.ok(stockSpeedFill(2.5) >= 45 && stockSpeedFill(2.5) <= 75);
  assert.equal(stockSpeedFill(null), 0);
});

const scan = {
  fields: ["id", "bkey", "sfx", "name", "minp", "mkt", "qty", "n", "sold_per_day", "sale_rate", "chg24", "q", "icon"],
  rows: [
    [1, "", "", "Manual: Example", 20000, 22000, 4, 2, 20, .5, 0, 1, ""],
    [2, "", "", "Healing Potion", 10000, 12000, 8, 3, 5, .2, 0, 1, ""],
    [3, "bonus", "", "Pattern: Variant", 50000, 51000, 1, 1, 3, .1, 0, 1, ""],
    [4, "", "", "Coarse Thread", 100, 110, 30, 2, 20, .4, 0, 1, ""]
  ]
};

test("matches vendor goods and removes the 5% auction cut in copper", () => {
  const items = buildOpportunities(scan, { 1: { price: 10000 }, 2: { price: 9600 }, 3: { price: 1000 }, 4: { price: 100 } });
  assert.deepEqual(items.map(item => item.id), [1]);
  assert.equal(items[0].profit, 9000);
  assert.equal(items[0].potential, 180000);
  assert.equal(items[0].category, "manuals");
});

test("filters and ranks by demand when selected", () => {
  const items = buildOpportunities(scan, { 1: { price: 10000 }, 2: { price: 5000 } });
  const visible = filterAndSort(items, { query: "", category: "all", minProfit: 0, minDemand: 0, sort: "demand" });
  assert.deepEqual(visible.map(item => item.id), [1, 2]);
  assert.deepEqual(filterAndSort(items, { query: "potion", category: "potions", minProfit: 0, minDemand: 0, sort: "profit" }).map(item => item.id), [2]);
});

test("trade shortlist excludes slow sellers and tiny margins before ranking", () => {
  const items = [
    { id: 1, name: "Fast", category: "potions", demand: 80, profit: 1000, cost: 2000, potential: 80000 },
    { id: 2, name: "Rich", category: "recipes", demand: 60, profit: 20000, cost: 5000, potential: 1200000 },
    { id: 3, name: "Loss", category: "recipes", demand: 90, profit: -100, cost: 100, potential: 0 },
    { id: 4, name: "No demand", category: "potions", demand: 0, profit: 30000, cost: 100, potential: 0 },
    { id: 5, name: "Slow rich", category: "recipes", demand: 9.9, profit: 30000, cost: 100, potential: 297000 },
    { id: 6, name: "Tiny margin", category: "potions", demand: 1000, profit: 499, cost: 100, potential: 499000 }
  ].map(item => ({ ...item, stockDays: 0.5 }));
  assert.equal(FAST_SALE_MIN_DAILY, 10);
  assert.equal(FAST_SALE_MIN_PROFIT, 500);
  assert.deepEqual(tradePicks(items, { sort: "demand" }).map(item => item.id), [1, 2]);
  assert.deepEqual(tradePicks(items, { sort: "profit" }).map(item => item.id), [2, 1]);
  assert.deepEqual(tradePicks(items, { sort: "potential" }).map(item => item.id), [2, 1]);
  assert.deepEqual(tradePicks(items, { minSales: 20, minProfit: 0, maxCost: .25 }).map(item => item.id), [1]);
  assert.deepEqual(tradePicks(items, { minSales: 100 }).map(item => item.id), []);
  assert.deepEqual(tradePicks(items, { minProfit: 1, maxCost: .25 }).map(item => item.id), []);
  assert.deepEqual(tradePicks(items, { category: "recipes" }).map(item => item.id), [2]);
  assert.deepEqual(tradePicks(items, { query: "fast" }).map(item => item.id), [1]);
  assert.deepEqual(tradePicks(items, { query: "2" }).map(item => item.id), [2]);
});

test("trade shortlist keeps active recipes and supplies alongside manuals", () => {
  const items = [
    { id: 1, name: "Manual", category: "manuals", demand: 58, profit: 1200, cost: 100, potential: 69600 },
    { id: 2, name: "Recipe", category: "recipes", demand: 20, profit: 2000, cost: 100, potential: 40000 },
    { id: 3, name: "Supply", category: "supplies", demand: 11, profit: 700, cost: 100, potential: 7700 },
    { id: 4, name: "Slow item", category: "recipes", demand: 9.9, profit: 10000, cost: 100, potential: 99000 }
  ].map(item => ({ ...item, stockDays: 0.5 }));
  assert.deepEqual(tradePicks(items).map(item => item.id), [1, 2, 3]);
  assert.deepEqual(tradePicks(items, { minSales: 25 }).map(item => item.id), [1]);
});

test("large stock backlog excludes Green Firework despite high daily volume", () => {
  const market = { fields: scan.fields, rows: [
    [9313, "", "", "Green Firework", 791, 900, 328, 12, 33.448, .296, 0, 1, ""],
    [6328, "", "", "Recipe: Longjaw Mud Snapper", 9000, 9500, 7, 3, 21.219, .643, 0, 1, ""]
  ] };
  const items = buildOpportunities(market, { 9313: { price: 20 }, 6328: { price: 400 } });
  const firework = items.find(item => item.id === 9313);
  assert.equal(firework.profit, 731);
  assert.ok(firework.stockDays > 9 && firework.stockDays < 10);
  assert.equal(speedLabel(firework.stockDays), "Sells slowly");
  assert.ok(stockCoverage(7, 21.219) < 1);
  assert.deepEqual(tradePicks(items).map(item => item.id), [6328]);
  assert.deepEqual(planGoldGoal(items, { targetGold: 1 }).rows.map(row => row.item.id), [6328]);
  assert.deepEqual(filterAndSort(items, { query: "", category: "all", minProfit: 0, minDemand: 0, maxStockDays: 3, sort: "stockDays" }).map(item => item.id), [6328]);
  assert.equal(stockCoverage(0, 33.448), null);
});

test("reverse flips compare AH per-unit buyout with verified vendor sellback", () => {
  const reverseScan = { source: "local", fields: ["id", "bkey", "sfx", "name", "minp", "qty", "icon"], rows: [
    [1, "", "", "Item #1", 100, 25, ""],
    [2, "", "", "Overpriced", 200, 3, ""],
    [3, "bonus", "", "Variant", 50, 2, ""],
    [4, "", "", "Cheap material", 50, 9, "inv_misc_01"]
  ] };
  const sellbacks = { values: { 1: [150, "Verified Sword", "Weapon"], 2: [100, "Overpriced", "Armor"],
    3: [100, "Variant", "Armor"], 4: [51, "Cheap material", "Trade Goods"] } };
  const items = buildReverseOpportunities(reverseScan, sellbacks);
  assert.deepEqual(items.map(item => item.id), [1, 4]);
  assert.equal(items[0].name, "Verified Sword");
  assert.equal(items[0].category, "gear");
  assert.equal(items[0].profit, 50);
  assert.equal(items[0].roi, 0.5);
  assert.equal(items[0].source, "local");
  assert.equal(items[1].profit, 1);
  assert.deepEqual(filterReverseOpportunities(items, { minProfit: 2 }).map(item => item.id), [1]);
  assert.deepEqual(filterReverseOpportunities(items, { category: "materials" }).map(item => item.id), [4]);
  assert.deepEqual(filterReverseOpportunities(items, { minRoi: 40 }).map(item => item.id), [1]);
  assert.deepEqual(filterReverseOpportunities(items, { maxCost: .005 }).map(item => item.id), [4]);
  assert.deepEqual(filterReverseOpportunities(items, { sort: "profit", direction: "asc" }).map(item => item.id), [4, 1]);
});

test("gold goal resizes the buy list as the target changes and keeps a useful partial list", () => {
  const items = [
    { id: 20754, name: "Formula: Lesser Mana Oil", demand: 10.7, profit: 18404, cost: 10000, floor: 29899 },
    { id: 13948, name: "Recipe: Mightfish Steak", demand: 7.5, profit: 26138, cost: 20000, floor: 48567 },
    { id: 20755, name: "Formula: Wizard Oil", demand: 7.2, profit: 25220, cost: 20000, floor: 47600 },
    { id: 195, name: "Tattered Cloth Boots", demand: 11.6, profit: 14119, cost: 36, floor: 14900 },
    { id: 13945, name: "Recipe: Nightfin Soup", demand: 5.7, profit: 17998, cost: 20000, floor: 39998 },
    { id: 16112, name: "Manual: Heavy Silk Bandage", demand: 58.1, profit: 1551, cost: 2200, floor: 3949 },
    { id: 13939, name: "Recipe: Spotted Yellowtail", demand: 5.1, profit: 14960, cost: 16000, floor: 32590 },
    { id: 5485, name: "Alliance-only recipe", demand: 100, profit: 100000, cost: 400, floor: 200000 },
    { id: 13949, name: "Slow recipe", demand: 4, profit: 100000, cost: 20000, floor: 200000 }
  ].map(item => ({ ...item, stockDays: 2 }));
  const one = planGoldGoal(items, { targetGold: 1 });
  assert.deepEqual(one.rows.map(row => [row.item.id, row.quantity]), [[195, 1]]);
  const four = planGoldGoal(items, { targetGold: 4 });
  assert.equal(four.reached, true);
  assert.deepEqual(four.rows.map(row => [row.item.id, row.quantity]), [[13948, 1], [195, 1]]);
  const ten = planGoldGoal(items, { targetGold: 10 });
  assert.equal(ten.reached, true);
  assert.equal(ten.rows.length, 2);
  assert.notDeepEqual(ten.rows.map(row => row.item.id), four.rows.map(row => row.item.id));
  const five = planGoldGoal(items, { targetGold: 30 });
  assert.equal(five.reached, true);
  assert.deepEqual(five.rows.map(row => [row.item.id, row.quantity]), [[20754, 3], [13948, 3], [20755, 3], [195, 3], [13945, 3]]);
  assert.equal(five.spent, 210108);
  assert.equal(five.profit, 305637);
  assert.equal(five.candidateCount, 7);
  assert.equal(five.rows[0].route.name, "Kania");
  const beyondCap = planGoldGoal(items, { targetGold: 40 });
  assert.equal(beyondCap.reached, true);
  assert.equal(beyondCap.waves.length, 2);
  assert.equal(beyondCap.rows.filter(row => row.wave === 1).length, 5);
  assert.equal(beyondCap.rows.filter(row => row.wave === 2).length, 2);
  assert.ok(beyondCap.profit >= beyondCap.target);
  assert.ok(beyondCap.rows.every(row => row.quantity <= 3));
  const muchLarger = planGoldGoal(items, { targetGold: 100 });
  assert.equal(muchLarger.reached, true);
  assert.equal(muchLarger.waves.length, 4);
  assert.ok(muchLarger.rows.length > beyondCap.rows.length);
  const pastWaveLimit = planGoldGoal(items, { targetGold: 400 });
  assert.equal(pastWaveLimit.reached, false);
  assert.equal(pastWaveLimit.waves.length, 10);
  assert.equal(pastWaveLimit.shortfall, pastWaveLimit.target - pastWaveLimit.profit);
  const funded = planGoldGoal(items, { targetGold: 30, budgetGold: 5 });
  assert.equal(funded.reached, false);
  assert.equal(funded.rows.length, 4);
  assert.equal(funded.profit, 114080);
  assert.ok(funded.spent <= 50000);
  assert.equal(funded.shortfall, funded.target - funded.profit);
  const onlyOne = planGoldGoal(items.slice(0, 1), { targetGold: 30 });
  assert.ok(onlyOne.waves.length > 1);
  assert.ok(onlyOne.rows.every(row => row.quantity <= 3 && row.item.id === 20754));
  assert.deepEqual(planGoldGoal(items, { targetGold: 0 }).rows, []);
});

test("gold goal can use additional verified Horde vendor routes", () => {
  const items = [
    { id: 6328, name: "Recipe: Longjaw Mud Snapper", demand: 21, profit: 8150, cost: 400, floor: 9000 },
    { id: 215369, name: "Pattern: Invoker's Cord", demand: 8, profit: 13371, cost: 736, floor: 14850 }
  ].map(item => ({ ...item, stockDays: 2 }));
  const plan = planGoldGoal(items, { targetGold: 3 });
  assert.equal(plan.reached, true);
  assert.deepEqual(plan.rows.map(row => [row.item.id, row.route.name]), [[6328, "Naal Mistrunner"], [215369, "Borya"]]);
});

test("gold goal counts all allowed copies before requiring additional vendor routes", () => {
  const items = [
    { id: 85, name: "Fast route", demand: 100, profit: 10000, cost: 1000, floor: 12000 },
    { id: 195, name: "Slow route one", demand: 5, profit: 10000, cost: 1000, floor: 12000 },
    { id: 210, name: "Slow route two", demand: 5, profit: 10000, cost: 1000, floor: 12000 }
  ].map(item => ({ ...item, stockDays: 1 }));
  const plan = planGoldGoal(items, { targetGold: 2.5 });
  assert.equal(plan.reached, true);
  assert.deepEqual(plan.rows.map(row => [row.item.id, row.quantity]), [[85, 3]]);
});

test("gold goal considers affordable routes before ranking candidates", () => {
  const expensiveIds = [85, 195, 210, 714, 6328, 13939, 13945, 13948, 20754];
  const items = expensiveIds.map(id => ({ id, name: `Expensive ${id}`, demand: 100, profit: 10000,
    cost: 100000, floor: 120000, stockDays: 1 }));
  items.push({ id: 16112, name: "Manual: Heavy Silk Bandage", demand: 5,
    profit: 2000, cost: 10000, floor: 13000, stockDays: 1 });
  assert.equal(planGoldGoal(items, { targetGold: .1 }).candidateCount, 10);
  const budgeted = planGoldGoal(items, { targetGold: .1, budgetGold: 1 });
  assert.equal(budgeted.candidateCount, 1);
  assert.equal(budgeted.reached, true);
  assert.deepEqual(budgeted.rows.map(row => row.item.id), [16112]);
  assert.ok(budgeted.spent <= 10000);
});

test("classifies recipe forms and renders copper", () => {
  assert.equal(categoryOf("Pattern: Silk Cloak"), "recipes");
  assert.equal(categoryOf("Expert First Aid - Under Wraps"), "manuals");
  assert.equal(categoryOf("Major Healing Potion"), "potions");
  assert.equal(copper(20304), "2g 03s 04c");
  assert.deepEqual(moneyParts(20304).map(part => [part.kind, part.display]), [["gold", "2"], ["silver", "03"], ["copper", "04"]]);
});

test("sorts a clicked column in both directions and keeps missing prices last", () => {
  const items = [
    { id: 1, name: "Alpha", category: "manuals", cost: 100, floor: 500, profit: 200, roi: 2, demand: 5, potential: 1000, qty: 3 },
    { id: 2, name: "Beta", category: "manuals", cost: 200, floor: 300, profit: 50, roi: .25, demand: 2, potential: 100, qty: 8 },
    { id: 3, name: "Gamma", category: "manuals", cost: 50, floor: 0, profit: null, roi: null, demand: 0, potential: 0, qty: 0 }
  ];
  const state = { query: "", category: "all", minProfit: 0, minDemand: 0, minRoi: 0, includeLosses: true, sort: "profit" };
  assert.deepEqual(filterAndSort(items, { ...state, direction: "desc" }).map(item => item.id), [1, 2, 3]);
  assert.deepEqual(filterAndSort(items, { ...state, direction: "asc" }).map(item => item.id), [2, 1, 3]);
  assert.deepEqual(filterAndSort(items, { ...state, sort: "cost", direction: "asc" }).map(item => item.id), [3, 1, 2]);
  assert.deepEqual(filterAndSort(items, { ...state, sort: "name", direction: "desc" }).map(item => item.id), [3, 2, 1]);
});

test("keeps all vendor sold First Aid books visible across profit states", () => {
  const books = buildFirstAidBooks({
    fields: scan.fields,
    rows: [
      [16084, "", "", "Expert First Aid - Under Wraps", 20000, 22000, 4, 2, 20, .5, 0, 1, "inv_misc_book_08"],
      [16112, "", "", "Manual: Heavy Silk Bandage", 1000, 1200, 8, 3, 5, .2, 0, 1, "inv_misc_book_03"]
    ]
  }, {
    16084: { price: 10000 }, 16112: { price: 2200 },
    16113: { price: 5000 }, 255729: { price: 80000 }
  });
  assert.deepEqual(books.map(book => book.id), [16084, 16112, 16113, 255729]);
  assert.equal(books[0].profit, 9000);
  assert.equal(books[1].profit, -1250);
  assert.equal(books[2].profit, null);
  const state = { query: "", category: "all", minProfit: 0, minDemand: 0, minRoi: 0, maxCost: "", maxListings: "", sort: "profit", includeLosses: true };
  assert.equal(filterAndSort(books, state).length, 4);
  assert.deepEqual(filterAndSort(books, { ...state, maxCost: .25 }).map(book => book.id), [16112]);
  assert.deepEqual(filterAndSort(books, { ...state, minRoi: 10 }).map(book => book.id), [16084]);
});
