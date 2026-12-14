import { writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outPath = path.join(root, "src", "data", "craft-gear-meta.json");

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

function parseBondingText(raw) {
  const text = String(raw || "").toLowerCase();
  if (!text) return 0;
  if (text.includes("picked up") || text.includes("pickup") || text === "on_pickup" || text === "bop") return 1;
  if (text.includes("equipped") || text.includes("equip") || text === "on_equip" || text === "boe") return 2;
  if (text.includes("used") || text === "on_use" || text === "bou") return 3;
  return 0;
}

async function mapConcurrent(items, limit, fn) {
  const results = new Array(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await fn(items[idx]);
    }
  });
  await Promise.all(workers);
  return results;
}

const build = await resolveLatestForeverBuild();
const [itemRes, sparseRes, recipesRes, kbRes] = await Promise.all([
  fetch(`https://wago.tools/db2/Item/csv?build=${encodeURIComponent(build)}`),
  fetch(`https://wago.tools/db2/ItemSparse/csv?build=${encodeURIComponent(build)}`),
  fetch("https://umbralmarket.com/api/forever/v1/recipes"),
  fetch("https://gblaku.github.io/wow-forever-kb/api/items.json").catch(() => null)
]);

if (!itemRes.ok) throw new Error(`Item CSV for ${build} returned HTTP ${itemRes.status}`);
if (!sparseRes.ok) throw new Error(`ItemSparse CSV for ${build} returned HTTP ${sparseRes.status}`);
if (!recipesRes.ok) throw new Error(`Umbral /recipes returned HTTP ${recipesRes.status}`);

const [itemCsv, sparseCsv, recipesJson] = await Promise.all([
  itemRes.text(),
  sparseRes.text(),
  recipesRes.json()
]);

const itemLines = itemCsv.split(/\r?\n/).filter(Boolean);
const itemHeader = parseCsvLine(itemLines[0]);
const ih = Object.fromEntries(itemHeader.map((name, i) => [name, i]));
for (const req of ["ID", "ClassID", "SubclassID", "InventoryType"]) {
  if (!(req in ih)) throw new Error(`Item CSV missing column ${req}.`);
}
const db2Item = new Map();
for (let i = 1; i < itemLines.length; i++) {
  const row = parseCsvLine(itemLines[i]);
  const id = Number(row[ih.ID]);
  if (!Number.isSafeInteger(id) || id <= 0) continue;
  db2Item.set(id, [
    Number(row[ih.ClassID]) || 0,
    Number(row[ih.SubclassID]) || 0,
    Number(row[ih.InventoryType]) || 0
  ]);
}

const sparseLines = sparseCsv.split(/\r?\n/).filter(Boolean);
const sparseHeader = parseCsvLine(sparseLines[0]);
const sh = Object.fromEntries(sparseHeader.map((name, i) => [name, i]));
for (const req of ["ID", "OverallQualityID", "ItemLevel", "Bonding", "InventoryType"]) {
  if (!(req in sh)) throw new Error(`ItemSparse CSV missing column ${req}.`);
}
const db2Sparse = new Map();
for (let i = 1; i < sparseLines.length; i++) {
  const row = parseCsvLine(sparseLines[i]);
  const id = Number(row[sh.ID]);
  if (!Number.isSafeInteger(id) || id <= 0) continue;
  db2Sparse.set(id, {
    q: Number(row[sh.OverallQualityID]) || 0,
    ilvl: Number(row[sh.ItemLevel]) || 0,
    bonding: Number(row[sh.Bonding]) || 0,
    inv: Number(row[sh.InventoryType]) || 0
  });
}

const kbById = new Map();
if (kbRes && kbRes.ok) {
  const kbItems = await kbRes.json();
  if (Array.isArray(kbItems)) {
    for (const item of kbItems) {
      if (Number.isSafeInteger(item?.id)) kbById.set(item.id, item);
    }
  }
}

const craftProductIds = [
  ...new Set(
    (recipesJson?.recipes || [])
      .map(r => Number(r?.product))
      .filter(id => Number.isSafeInteger(id) && id > 0)
  )
].sort((a, b) => a - b);

const meta = {};
let fromDb2 = 0;
let fromKb = 0;
let fromTooltip = 0;
const tooltipCandidates = [];

for (const id of craftProductIds) {
  const it = db2Item.get(id);
  const sp = db2Sparse.get(id);
  if (it && sp) {
    const [cls, sub, itemInv] = it;
    const inv = itemInv || sp.inv || 0;
    if ((cls === 2 || cls === 4) && sp.q >= 2 && sp.ilvl > 0) {
      meta[id] = [cls, sub, inv, sp.q, sp.ilvl, sp.bonding];
      fromDb2++;
    }
    continue;
  }

  const kb = kbById.get(id);
  if (kb) {
    const cls =
      kb.item_class === "Weapon" ? 2 : kb.item_class === "Armor" ? 4 : (it?.[0] ?? 0);
    const sub = it?.[1] ?? 0;
    const inv = it?.[2] || Number(kb.inventory_type) || 0;
    const q = Number(kb.quality) || 0;
    const ilvl = Number(kb.item_level) || 0;
    const bonding = parseBondingText(kb.bonding);
    if ((cls === 2 || cls === 4) && q >= 2 && ilvl > 0) {
      meta[id] = [cls, sub, inv, q, ilvl, bonding];
      fromKb++;
    }
    continue;
  }

  if (it && (it[0] === 2 || it[0] === 4)) {
    tooltipCandidates.push(id);
  }
}

if (tooltipCandidates.length > 0) {
  const fetched = await mapConcurrent(tooltipCandidates, 12, async id => {
    try {
      const res = await fetch(
        `https://umbralmarket.com/api/forever/v1/item/${id}/tooltip?region=eu&house=21`,
        { signal: AbortSignal.timeout(8000) }
      );
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  });
  for (let i = 0; i < tooltipCandidates.length; i++) {
    const id = tooltipCandidates[i];
    const tip = fetched[i];
    const it = db2Item.get(id);
    if (!tip || !it) continue;
    const cls = Number(tip?.meta?.cls ?? tip?.meta?.class ?? it[0]) || it[0];
    const sub = Number(tip?.meta?.sub ?? it[1]) || it[1];
    const inv = Number(tip?.meta?.inv ?? it[2]) || it[2];
    const q = Number(tip.q) || 0;
    let ilvl = Number(tip?.meta?.ilvl) || 0;
    let bonding = parseBondingText(tip?.meta?.binding);
    for (const line of Array.isArray(tip.lines) ? tip.lines : []) {
      const text = String(line?.t || "");
      if (!ilvl) {
        const m = text.match(/^Item Level (\d+)$/i);
        if (m) ilvl = Number(m[1]);
      }
      if (!bonding) {
        bonding = parseBondingText(text);
      }
    }
    if ((cls === 2 || cls === 4) && q >= 2 && ilvl > 0) {
      meta[id] = [cls, sub, inv, q, ilvl, bonding];
      fromTooltip++;
    }
  }
}

const sortedMeta = Object.fromEntries(
  Object.keys(meta)
    .map(Number)
    .sort((a, b) => a - b)
    .map(id => [String(id), meta[id]])
);

const output = JSON.stringify(sortedMeta);
await writeFile(outPath, output, "utf8");

let bopCount = 0;
let boeCount = 0;
for (const entry of Object.values(sortedMeta)) {
  if (entry[5] === 1) bopCount++;
  else if (entry[5] === 2) boeCount++;
}

console.log(
  `Built src/data/craft-gear-meta.json (${build}): ${Object.keys(sortedMeta).length} items ` +
    `(DB2=${fromDb2}, KB=${fromKb}, Tooltip=${fromTooltip}; BoE=${boeCount}, BoP=${bopCount}), ` +
    `${(output.length / 1024).toFixed(1)} KB`
);
