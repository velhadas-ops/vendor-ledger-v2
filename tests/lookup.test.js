import test from "node:test";
import assert from "node:assert/strict";
import { buildItemLookup, searchItemLookup } from "../dist/lookup.js";

const fields = ["id", "bkey", "sfx", "name", "q", "icon", "cls", "minp", "mkt", "qty", "sold_per_day"];
const scan = (rows, ts = 100) => ({ fields, rows, ts });
const row = (id, name, price, bkey = "", sfx = "") => [id, bkey, sfx, name, 1, "inv_fabric_moonrag_01", 7, price, price * 2, 7, 12];

test("finds Mooncloth outside the vendor catalog and compares three AH prices with a saved scan", () => {
  const items = buildItemLookup({
    horde: scan([row(14342, "Mooncloth", 350000)]),
    alliance: scan([row(14342, "Mooncloth", 390000)]),
    neutral: scan([row(14342, "Mooncloth", 420000)])
  }, { latestDay: 2500, prices: new Map([[14342, { price: 340000, day: 2500, quantity: 3 }]]) });
  const found = searchItemLookup(items, "mooncloth");
  assert.equal(found.length, 1);
  assert.deepEqual(Object.fromEntries(Object.entries(found[0].prices).map(([house, listing]) => [house, listing.floor])), { horde: 350000, alliance: 390000, neutral: 420000 });
  assert.equal(found[0].local.price, 340000);
  assert.equal(searchItemLookup(items, "14342")[0].name, "Mooncloth");
});

test("keeps variants separate and does not apply an old or plain Auctionator price to them", () => {
  const items = buildItemLookup({
    horde: scan([row(100, "Sword", 10000, "bonus-a", "1"), row(100, "Sword", 20000)]),
    alliance: scan([row(100, "Sword", 30000, "bonus-a", "1"), row(100, "Sword", 40000, "bonus-b", "2")])
  }, { latestDay: 10, prices: new Map([[100, { price: 15000, day: 9, quantity: 1 }]]) });
  assert.equal(items.length, 3);
  assert.equal(items.find(item => item.bkey === "bonus-a").prices.alliance.floor, 30000);
  assert.equal(items.find(item => item.bkey === "bonus-a").prices.horde.floor, 10000);
  assert.equal(items.find(item => item.bkey === "bonus-a").local, null);
  assert.equal(items.find(item => !item.bkey).local, null);
  assert.equal(items.find(item => item.bkey === "bonus-b").prices.horde, undefined);
});

test("retains local-only IDs for ID searches without inventing a name", () => {
  const items = buildItemLookup({}, { latestDay: 10, prices: new Map([[999, { price: 12000, day: 10, quantity: 2 }]]) });
  assert.equal(searchItemLookup(items, "999")[0].name, "Item #999");
  assert.equal(searchItemLookup(items, "mooncloth").length, 0);
  assert.equal(searchItemLookup(items, "").length, 0);
});

test("finds catalog items by name when every auction house has no listing", () => {
  const items = buildItemLookup({}, null, { items: [[777, "Unlisted Mooncloth Sample", "Trade Goods"]] });
  const [found] = searchItemLookup(items, "unlisted mooncloth");
  assert.equal(found.id, 777);
  assert.equal(found.category, "trade goods");
  assert.deepEqual(found.prices, {});
});
