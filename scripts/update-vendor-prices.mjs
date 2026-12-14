import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const vendorItemsPath = path.join(root, "public", "vendor-items.json");

function parseCsvLine(line) {
  const out = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      out.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

async function resolveLatestForeverBuild() {
  const override = process.argv[2];
  if (override) return override;
  const res = await fetch("https://wago.tools/api/builds");
  if (!res.ok) throw new Error(`wago.tools builds returned HTTP ${res.status}`);
  const builds = await res.json();
  const wowf = builds?.wowf;
  if (!Array.isArray(wowf) || wowf.length === 0 || !wowf[0]?.version) {
    throw new Error("Could not resolve latest WoW Forever (wowf) client build from wago.tools.");
  }
  return String(wowf[0].version);
}

const build = await resolveLatestForeverBuild();
const csvRes = await fetch(`https://wago.tools/db2/ItemSparse/csv?build=${encodeURIComponent(build)}`);
if (!csvRes.ok) throw new Error(`ItemSparse CSV for ${build} returned HTTP ${csvRes.status}`);
const csvText = await csvRes.text();
const lines = csvText.split(/\r?\n/).filter(Boolean);
if (lines.length < 10000) throw new Error(`Unexpected ItemSparse row count (${lines.length}).`);

const header = parseCsvLine(lines[0]);
const col = Object.fromEntries(header.map((name, i) => [name, i]));
for (const req of ["ID", "BuyPrice", "SellPrice", "VendorStackCount"]) {
  if (!(req in col)) throw new Error(`ItemSparse CSV missing column ${req}.`);
}

const db2Prices = new Map();
for (let i = 1; i < lines.length; i++) {
  const row = parseCsvLine(lines[i]);
  const id = Number(row[col.ID]);
  const buy = Number(row[col.BuyPrice]) || 0;
  const sell = Number(row[col.SellPrice]) || 0;
  const vendorStack = Math.max(1, Number(row[col.VendorStackCount]) || 1);
  if (!Number.isSafeInteger(id) || id <= 0 || buy <= 0) continue;
  // DB2 BuyPrice is the price for VendorStackCount units (e.g. 5 vials, 20 symbols, 200 arrows).
  // Use conservative ceiling for sub-copper ammo (e.g. 300c / 200 = 1.5c -> 2c) so profits are never overstated.
  const unitPrice = Math.max(1, Math.ceil(buy / vendorStack));
  db2Prices.set(id, { unitPrice, buy, sell, vendorStack });
}

const vendorItems = JSON.parse(await readFile(vendorItemsPath, "utf8"));
let updatedCount = 0;
let stackFixedCount = 0;
let singleFixedCount = 0;
let unchangedCount = 0;
let skippedCount = 0;

for (const [idStr, entry] of Object.entries(vendorItems)) {
  const id = Number(idStr);
  const db2 = db2Prices.get(id);
  if (!db2) {
    skippedCount++;
    continue;
  }
  if (entry.price !== db2.unitPrice) {
    entry.price = db2.unitPrice;
    updatedCount++;
    if (db2.vendorStack > 1) stackFixedCount++;
    else singleFixedCount++;
  } else {
    unchangedCount++;
  }
}

await writeFile(vendorItemsPath, JSON.stringify(vendorItems));
console.log(
  `Synced public/vendor-items.json against WoW Forever DB2 ${build}: ` +
    `${updatedCount} updated (${stackFixedCount} stack-unit, ${singleFixedCount} single-unit), ` +
    `${unchangedCount} unchanged, ${skippedCount} not in DB2.`
);
