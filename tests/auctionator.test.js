import test from "node:test";
import assert from "node:assert/strict";
import { parseAuctionator, auctionatorToScan } from "../dist/auctionator.js";
import { buildOpportunities, filterAndSort } from "../dist/core.js";

const text = new TextEncoder();
const join = (...parts) => Uint8Array.from(parts.flatMap(part => [...part]));

test("imports the serialized PvP Horde price and joins online item metadata", () => {
  const cbor = Uint8Array.from([
    0xa1, 0x43, 0x31, 0x32, 0x33,
    0xa3,
    0x41, 0x6d, 0x19, 0x03, 0xe8,
    0x41, 0x68, 0xa1, 0x44, 0x32, 0x35, 0x32, 0x39, 0x19, 0x03, 0xe8,
    0x41, 0x61, 0xa1, 0x44, 0x32, 0x35, 0x32, 0x39, 0x05
  ]);
  const file = join(text.encode('AUCTIONATOR_PRICE_DATABASE = {\n["PvP Horde"] = {\n"'), cbor, text.encode('",\n["serialized"] = true,\n},\n}'));
  const parsed = parseAuctionator(file.buffer);
  assert.equal(parsed.latestDay, 2529);
  assert.deepEqual(parsed.prices.get(123), { price: 1000, day: 2529, quantity: 5 });
  const online = {
    fields: ["id", "bkey", "sfx", "name", "q", "icon", "cls", "sub", "ilvl", "req", "minp", "mkt", "med", "qty", "n", "chg24", "inv", "sold_per_day", "sale_rate", "avg_sale"],
    rows: [[123, "", "", "Test Recipe", 1, "inv_scroll_03", 9, 0, 1, 0, 700, 800, 900, 2, 1, 0, 0, 4, .5, 800]]
  };
  const scan = auctionatorToScan(parsed, online, Date.UTC(2026, 11, 4));
  const opportunities = buildOpportunities(scan, { 123: { price: 100 } });
  assert.equal(opportunities[0].floor, 1000);
  assert.equal(opportunities[0].profit, 850);
  assert.equal(opportunities[0].demand, 4);
  assert.equal(opportunities[0].stockQty, 2);
  assert.equal(opportunities[0].stockDays, 0.5);
  assert.equal(opportunities[0].stockSource, "api");
  assert.equal(opportunities[0].icon, "inv_scroll_03");
  assert.equal(opportunities[0].source, "local");
});

test("rejects a file with no PvP Horde market", () => {
  const file = text.encode('AUCTIONATOR_PRICE_DATABASE = {\n["PvP Alliance"] = {}\n}');
  assert.throws(() => parseAuctionator(file.buffer), /No PvP Horde database/);
});

test("keeps the newest observation when an item appears in multiple chunks", () => {
  const chunk = (day, price) => Uint8Array.from([
    0xa1, 0x43, 0x31, 0x32, 0x33,
    0xa2, 0x41, 0x6d, 0x19, price >> 8, price & 255,
    0x41, 0x68, 0xa1, 0x44, ...text.encode(String(day)), 0x19, price >> 8, price & 255
  ]);
  const file = join(text.encode('AUCTIONATOR_PRICE_DATABASE = {\n["PvP Horde"] = {\n"'),
    chunk(2529, 1000), text.encode('",\n"'), chunk(2528, 500), text.encode('",\n},\n}'));
  const parsed = parseAuctionator(file.buffer);
  assert.equal(parsed.latestDay, 2529);
  assert.deepEqual(parsed.prices.get(123), { price: 1000, day: 2529, quantity: 0 });
  assert.equal(parsed.latestCount, 1);
});

test("uses the latest local prices when the online feed is unavailable", () => {
  const parsed = {
    latestDay: 2529,
    prices: new Map([
      [123, { price: 1000, day: 2529, quantity: 5 }],
      [456, { price: 2000, day: 2528, quantity: 2 }]
    ])
  };
  const scan = auctionatorToScan(parsed, null, Date.UTC(2026, 11, 4));
  const opportunities = buildOpportunities(scan, { 123: { price: 100 }, 456: { price: 100 } });
  assert.equal(scan.rows.length, 1);
  assert.equal(opportunities[0].name, "Item #123");
  assert.equal(opportunities[0].profit, 850);
  assert.equal(opportunities[0].demand, 0);
  assert.equal(opportunities[0].stockQty, 5);
  assert.equal(opportunities[0].stockSource, "local-peak");
  assert.equal(filterAndSort(opportunities, { query: "", category: "all", minProfit: 0, minDemand: 0, sort: "profit" }).length, 1);
});
