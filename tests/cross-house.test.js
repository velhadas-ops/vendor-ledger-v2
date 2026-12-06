import test from "node:test";
import assert from "node:assert/strict";
import { buildCrossHouseDeals, filterCrossHouseDeals } from "../dist/cross-house.js";

const fields = ["id", "bkey", "sfx", "name", "cls", "minp", "qty", "sold_per_day", "icon", "q"];
const scan = rows => ({ fields, rows });

test("compares the same plain item across three houses and applies the destination cut", () => {
  const deals = buildCrossHouseDeals({
    alliance: scan([[1, "", "", "Potion", 0, 10000, 5, 20, "inv_potion", 1]]),
    horde: scan([[1, "", "", "Potion", 0, 9000, 3, 20, "inv_potion", 1]]),
    neutral: scan([[1, "", "", "Potion", 0, 20000, 10, 20, "inv_potion", 1]])
  });
  assert.deepEqual(deals.map(item => `${item.buyHouse}-${item.sellHouse}`), ["horde-neutral", "alliance-neutral"]);
  assert.equal(deals[0].resaleAfterCut, 17000);
  assert.equal(deals[0].profit, 8000);
  assert.equal(deals[0].roi, 8000 / 9000);
  assert.equal(deals[0].stockDays, 0.5);
  assert.deepEqual(deals[0].prices, { alliance: 10000, horde: 9000, neutral: 20000 });
  assert.deepEqual(filterCrossHouseDeals(deals, { route: "horde" }).map(item => item.buyHouse), ["horde"]);
});

test("uses the 5% faction cut on Blackwater-to-faction deals", () => {
  const deals = buildCrossHouseDeals({
    alliance: scan([[1, "", "", "Recipe", 9, 20000, 8, 12, "", 1]]),
    horde: scan([[1, "", "", "Recipe", 9, 18000, 8, 12, "", 1]]),
    neutral: scan([[1, "", "", "Recipe", 9, 10000, 2, 12, "", 1]])
  });
  const toAlliance = deals.find(item => item.sellHouse === "alliance");
  assert.equal(toAlliance.resaleAfterCut, 19000);
  assert.equal(toAlliance.profit, 9000);
  assert.equal(toAlliance.cutPercent, 5);
  assert.equal(deals.some(item => item.buyHouse === "alliance" && item.sellHouse === "horde"), false);
});

test("excludes variants and gear, then filters fast profitable routes", () => {
  const scans = {
    alliance: scan([
      [1, "", "", "Fast Recipe", 9, 10000, 3, 20, "", 1],
      [2, "bonus", "", "Variant", 9, 100, 1, 20, "", 1],
      [3, "", "", "Sword", 2, 100, 1, 20, "", 1],
      [4, "", "", "Slow Recipe", 9, 10000, 100, 2, "", 1]
    ]),
    horde: scan([]),
    neutral: scan([
      [1, "", "", "Fast Recipe", 9, 20000, 10, 20, "", 1],
      [2, "", "", "Variant", 9, 20000, 10, 20, "", 1],
      [3, "", "", "Sword", 2, 20000, 10, 20, "", 1],
      [4, "", "", "Slow Recipe", 9, 20000, 100, 2, "", 1]
    ])
  };
  const deals = buildCrossHouseDeals(scans);
  assert.deepEqual(deals.map(item => item.id), [1, 4]);
  assert.deepEqual(filterCrossHouseDeals(deals, { route: "alliance-neutral", minProfit: 0.5,
    minRoi: 5, minDaily: 10, maxStockDays: 3 }).map(item => item.id), [1]);
  assert.deepEqual(filterCrossHouseDeals(deals, { query: "slow", sort: "stockDays" }).map(item => item.id), [4]);
  assert.throws(() => buildCrossHouseDeals({ alliance: scan([]), horde: scan([]) }), /unexpected format/);
});
