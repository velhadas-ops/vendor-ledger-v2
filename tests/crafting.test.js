import test from "node:test";
import assert from "node:assert/strict";
import { buildCraftingDeals, filterCraftingDeals } from "../dist/crafting.js";

const fields = ["id", "bkey", "sfx", "name", "minp", "qty", "sold_per_day", "icon"];
const scan = rows => ({ ts: 100, fields, rows });
const row = (id, name, price, qty, sold = 0, bkey = "") => [id, bkey, "", name, price, qty, sold, "inv_misc_questionmark"];

test("crafting applies output yield and the selected house cut to one complete reagent basket", () => {
  const recipes = { recipes: [{ recipe: 7, name: "Two potions", profession: "alchemy", product: 10, qty: 2, reagents: [[1, 3], [2, 1]], taught_by: [50], skill: 100 }] };
  const prices = scan([row(10, "Potion", 20000, 10, 20), row(1, "Herb", 5000, 3), row(2, "Vial", 1000, 1)]);
  const [horde] = buildCraftingDeals(recipes, prices, "horde");
  const [blackwater] = buildCraftingDeals(recipes, prices, "neutral");
  assert.equal(horde.cost, 16000);
  assert.equal(horde.net, 38000);
  assert.equal(horde.profit, 22000);
  assert.equal(blackwater.net, 34000);
  assert.equal(blackwater.profit, 18000);
  assert.equal(horde.dailyPotential, 66000);
  assert.equal(horde.stockDays, 0.5);
  assert.deepEqual(horde.taughtBy, [50]);
});

test("crafting keeps recipes with missing or insufficient materials without inventing profit", () => {
  const recipes = { recipes: [
    { name: "No herb", profession: "alchemy", product: 10, qty: 1, reagents: [[1, 3]] },
    { name: "Variant reagent", profession: "alchemy", product: 10, qty: 1, reagents: [[2, 1]] }
  ] };
  const deals = buildCraftingDeals(recipes, scan([row(10, "Potion", 20000, 1, 10), row(1, "Herb", 5000, 2), row(2, "Odd vial", 500, 4, 0, "bonus")]));
  assert.equal(deals.length, 2);
  assert.deepEqual(deals.map(item => item.profit), [null, null]);
  assert.deepEqual(deals.map(item => item.materials[0].missingReason), ["Only 2 listed", "No AH listing"]);
});

test("repeated reagent entries cannot use the same listed units twice", () => {
  const recipes = { recipes: [{ name: "Repeated herb", profession: "alchemy", product: 10, qty: 1, reagents: [[1, 2], [1, 2]] }] };
  const missing = buildCraftingDeals(recipes, scan([row(10, "Potion", 20000, 4, 10), row(1, "Herb", 1000, 3)]));
  assert.equal(missing.length, 1);
  assert.equal(missing[0].cost, null);
  assert.equal(missing[0].profit, null);
  assert.equal(buildCraftingDeals(recipes, scan([row(10, "Potion", 20000, 4, 10), row(1, "Herb", 1000, 4)]))[0].cost, 4000);
});

test("full crafting catalog includes unlisted outputs, losses, and enchants; filters narrow only on request", () => {
  const recipes = { recipes: [
    { recipe: 7, name: "Mooncloth", profession: "tailoring", product: 10, qty: 1, reagents: [[1, 1]] },
    { recipe: 8, name: "Unlisted gloves", profession: "leatherworking", product: 11, qty: 1, reagents: [[1, 1]] },
    { recipe: null, spell: 42, name: "Enchant Gloves", profession: "enchanting", product: null, qty: 1, reagents: [[1, 1]] },
    { recipe: 9, name: "Catch a fish", profession: "fishing", product: 12, qty: 1, reagents: [] }
  ] };
  const catalog = { items: [[10, "Mooncloth"], [11, "Leather Gloves"], [1, "Felcloth"]] };
  const deals = buildCraftingDeals(recipes, scan([row(10, "Mooncloth", 1000, 1, 2), row(1, "Felcloth", 5000, 2)]), "horde", catalog);
  assert.equal(deals.length, 3);
  assert.equal(deals[0].profit, -4050);
  assert.equal(deals[1].name, "Leather Gloves");
  assert.equal(deals[1].profit, null);
  assert.equal(deals[2].productId, null);
  assert.equal(deals[2].profit, null);
  assert.equal(filterCraftingDeals(deals, { query: "felcloth" }).length, 3);
  assert.equal(filterCraftingDeals(deals, { minProfit: 0 }).length, 0);
  assert.equal(buildCraftingDeals(recipes, null, "horde", catalog).length, 3);
});

test("an exact crafted-item search ranks the item ahead of recipes using it as material", () => {
  const recipes = { recipes: [
    { name: "Mooncloth", profession: "tailoring", product: 10, qty: 1, reagents: [[1, 1]] },
    { name: "Argent Shoulders", profession: "tailoring", product: 11, qty: 1, reagents: [[10, 4]] }
  ] };
  const deals = buildCraftingDeals(recipes, null, "horde", { items: [[10, "Mooncloth"], [11, "Argent Shoulders"], [1, "Felcloth"]] });
  assert.deepEqual(filterCraftingDeals(deals, { query: "mooncloth", sort: "name", direction: "asc" }).map(item => item.name), ["Mooncloth", "Argent Shoulders"]);
});

test("known Mooncloth and Arcanite cooldowns cap per-character daily potential", () => {
  const prices = scan([row(14342, "Mooncloth", 100000, 20, 40), row(12360, "Arcanite Bar", 100000, 20, 40), row(1, "Reagent", 10000, 50)]);
  const recipes = { recipes: [
    { name: "Mooncloth", profession: "tailoring", product: 14342, qty: 1, reagents: [[1, 1]], spell: 18560 },
    { name: "Transmute: Arcanite", profession: "alchemy", product: 12360, qty: 1, reagents: [[1, 1]], spell: 17187 }
  ] };
  const deals = buildCraftingDeals(recipes, prices);
  assert.equal(deals[0].cooldownDays, 4);
  assert.equal(deals[0].dailyPotential, Math.floor(deals[0].profit / 4));
  assert.equal(deals[1].cooldownDays, 2);
  assert.equal(deals[1].dailyPotential, Math.floor(deals[1].profit / 2));
});

test("elemental transmutes use the observed 23-hour cap without applying it to elemental fire", () => {
  const prices = scan([row(10, "Essence of Water", 20000, 10, 30), row(11, "Elemental Fire", 20000, 10, 30), row(1, "Reagent", 5000, 10)]);
  const recipes = { recipes: [
    { name: "Transmute: Undeath to Water", profession: "alchemy", product: 10, qty: 1, reagents: [[1, 1]] },
    { name: "Transmute: Elemental Fire", profession: "alchemy", product: 11, qty: 1, reagents: [[1, 1]] }
  ] };
  const deals = buildCraftingDeals(recipes, prices);
  assert.equal(deals[0].cooldownHours, 23);
  assert.equal(deals[0].dailyPotential, Math.floor(deals[0].profit * 24 / 23));
  assert.equal(deals[1].cooldownHours, null);
  assert.equal(deals[1].dailyPotential, deals[1].profit * 3);
});

test("crafting quick filters keep fast sales and allow profession, source, skill, and sort changes", () => {
  const prices = scan([row(10, "Potion", 20000, 4, 20), row(11, "Slow potion", 30000, 100, 1), row(1, "Herb", 5000, 10)]);
  const recipes = { recipes: [
    { recipe: 7, name: "Fast", profession: "alchemy", product: 10, qty: 1, reagents: [[1, 1]], taught_by: [], skill: 100 },
    { recipe: 8, name: "Slow", profession: "tailoring", product: 11, qty: 1, reagents: [[1, 1]], taught_by: [99], skill: 250 }
  ] };
  const deals = buildCraftingDeals(recipes, prices);
  assert.deepEqual(filterCraftingDeals(deals, { minDaily: 10, maxStockDays: 3 }).map(item => item.id), [10]);
  assert.deepEqual(filterCraftingDeals(deals, { profession: "tailoring", source: "item", maxSkill: 300 }).map(item => item.id), [11]);
  assert.deepEqual(filterCraftingDeals(deals, { source: "trainer", maxSkill: 150 }).map(item => item.id), [10]);
  assert.deepEqual(filterCraftingDeals(deals, { sort: "profit", direction: "desc" }).map(item => item.id), [11, 10]);
});

test("sale-rate quick filter removes products with weak or unknown sell-through", () => {
  const prices = { ts: 100, fields: [...fields, "sale_rate"], rows: [
    [...row(10, "Reliable", 20000, 5, 20), 0.6],
    [...row(11, "Unreliable", 20000, 5, 20), 0.2],
    [...row(12, "Unknown", 20000, 5, 20), null],
    [...row(1, "Herb", 5000, 10), 0.5]
  ] };
  const recipes = { recipes: [10, 11, 12].map(id => ({ name: `Craft ${id}`, profession: "alchemy", product: id, qty: 1, reagents: [[1, 1]] })) };
  const deals = buildCraftingDeals(recipes, prices);
  assert.deepEqual(filterCraftingDeals(deals, { minSaleRate: 33 }).map(item => item.id), [10]);
  assert.equal(filterCraftingDeals(deals, { minSaleRate: 0 }).length, 3);
});
