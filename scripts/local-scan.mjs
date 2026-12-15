import { readdir, readFile, stat } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { parseAuctionator } from "./auctionator-cbor.mjs";
import {
  mergeLocalSources,
  normalizeAuctionatorPrices,
  parseForeverForgeAuction,
  parseTsmAppHelper
} from "./local-parsers.mjs";

export function defaultAccountRoots(env = process.env) {
  const roots = [env.WOW_FOREVER_ACCOUNT_DIR];
  for (const programFiles of [env["ProgramFiles(x86)"], env.ProgramFiles, "C:\\Program Files (x86)", "C:\\Program Files"]) {
    if (programFiles) roots.push(path.join(programFiles, "World of Warcraft", "_forever_", "WTF", "Account"));
  }
  return [...new Set(roots.filter(Boolean).map(root => path.resolve(root)))];
}

async function statIfFile(filePath) {
  try {
    const info = await stat(filePath);
    if (info.isFile()) return { path: filePath, modified: info.mtimeMs, size: info.size };
  } catch (error) {
    if (error.code !== "ENOENT" && error.code !== "EACCES") throw error;
  }
  return null;
}

export async function findAuctionatorFiles(roots) {
  const files = [];
  for (const root of roots) {
    let accounts;
    try { accounts = await readdir(root, { withFileTypes: true }); }
    catch (error) { if (error.code === "ENOENT" || error.code === "EACCES") continue; throw error; }
    for (const account of accounts) {
      if (!account.isDirectory()) continue;
      const found = await statIfFile(path.join(root, account.name, "SavedVariables", "Auctionator.lua"));
      if (found) files.push(found);
    }
  }
  return files.sort((a, b) => b.modified - a.modified || b.size - a.size);
}

const SAVED_VAR_ADDONS = [
  { kind: "auctionator", filename: "Auctionator.lua" },
  { kind: "foreverforge", filename: "ForeverForge_Auction.lua" },
  { kind: "tsm", filename: "TradeSkillMaster_AppHelper.lua" }
];

export async function findLocalAddonFiles(roots) {
  const files = [];
  const seenPaths = new Set();
  const pushUnique = (kind, info) => {
    if (!info) return;
    const key = path.resolve(info.path).toLowerCase();
    if (seenPaths.has(key)) return;
    seenPaths.add(key);
    files.push({ kind, ...info });
  };

  for (const root of roots) {
    let accounts;
    try {
      accounts = await readdir(root, { withFileTypes: true });
    } catch (error) {
      if (error.code === "ENOENT" || error.code === "EACCES") continue;
      throw error;
    }

    for (const account of accounts) {
      if (!account.isDirectory()) continue;
      const svDir = path.join(root, account.name, "SavedVariables");
      for (const addon of SAVED_VAR_ADDONS) {
        const found = await statIfFile(path.join(svDir, addon.filename));
        pushUnique(addon.kind, found);
      }
    }

    // Also discover TSM Desktop App live data in <WoW_Forever>/Interface/AddOns/TradeSkillMaster_AppHelper/AppData.lua
    const parentName = path.basename(path.dirname(root)).toLowerCase();
    const baseName = path.basename(root).toLowerCase();
    const wowRoots = [];
    if (baseName === "account" && parentName === "wtf") {
      wowRoots.push(path.resolve(root, "..", ".."));
    }
    wowRoots.push(root);

    for (const wowRoot of wowRoots) {
      const appDataPath = path.join(wowRoot, "Interface", "AddOns", "TradeSkillMaster_AppHelper", "AppData.lua");
      const found = await statIfFile(appDataPath);
      pushUnique("tsm", found);
    }
  }

  return files.sort((a, b) => b.modified - a.modified || b.size - a.size);
}

async function parseAddonFile(cache, file) {
  const key = `${file.kind}|${file.path}|${file.modified}|${file.size}`;
  const existing = cache.get(key);
  if (existing) return { key, entry: existing };

  let entry;
  try {
    const bytes = await readFile(file.path);
    if (file.kind === "auctionator") {
      const exact = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
      const parsed = parseAuctionator(exact);
      const prices = normalizeAuctionatorPrices(parsed, file.modified);
      entry = {
        available: prices.size > 0,
        kind: "auctionator",
        prices,
        chunks: parsed.chunks,
        fileModified: file.modified
      };
    } else if (file.kind === "foreverforge") {
      const prices = parseForeverForgeAuction(bytes, { fileModified: file.modified });
      entry = {
        available: prices.size > 0,
        kind: "foreverforge",
        prices,
        chunks: 1,
        fileModified: file.modified
      };
    } else if (file.kind === "tsm") {
      const prices = parseTsmAppHelper(bytes, { fileModified: file.modified });
      entry = {
        available: prices.size > 0,
        kind: "tsm",
        prices,
        chunks: 1,
        fileModified: file.modified
      };
    } else {
      entry = { available: false, reason: `Unsupported addon kind: ${file.kind}` };
    }
  } catch (error) {
    entry = { available: false, kind: file.kind, reason: error.message };
  }

  cache.set(key, entry);
  return { key, entry };
}

export class LocalScanCache {
  constructor(roots = defaultAccountRoots()) {
    this.roots = roots;
    this.cache = new Map();
  }

  /**
   * @returns {Promise<{
   *   available: boolean;
   *   reason?: string;
   *   version?: string;
   *   fileModified?: number;
   *   latestDay?: number;
   *   latestCount?: number;
   *   chunks?: number;
   *   sources?: string[];
   *   prices?: any[][];
   * }>}
   */
  async snapshot() {
    const files = await findLocalAddonFiles(this.roots);
    const currentKeys = new Set(files.map(file => `${file.kind}|${file.path}|${file.modified}|${file.size}`));
    for (const key of this.cache.keys()) {
      if (!currentKeys.has(key)) this.cache.delete(key);
    }

    const usable = [];
    const contributingKeys = [];
    const failureReasons = [];
    let totalChunks = 0;
    let maxFileModified = 0;

    for (const file of files) {
      const { key, entry } = await parseAddonFile(this.cache, file);
      if (entry.available && entry.prices?.size > 0) {
        usable.push({ name: entry.kind, prices: entry.prices });
        contributingKeys.push(key);
        totalChunks += entry.chunks || 1;
        if (file.modified > maxFileModified) maxFileModified = file.modified;
      } else if (entry.reason) {
        failureReasons.push(`${entry.kind || file.kind}: ${entry.reason}`);
      }
    }

    if (!usable.length) {
      return {
        available: false,
        reason: failureReasons.length
          ? `Failed to parse local addon price files (${failureReasons.join("; ")}).`
          : files.length
            ? "No usable PvP Horde scan found in local addon files (Auctionator, ForeverForge, TSM AppHelper)."
            : "No WoW Forever addon price files (Auctionator, ForeverForge, TSM AppHelper) were found in account folders."
      };
    }

    const merged = mergeLocalSources(usable);
    if (!merged.prices.size) {
      return {
        available: false,
        reason: "No usable PvP Horde scan found in local addon files."
      };
    }

    const minRetainedDay = merged.latestDay >= 0 ? merged.latestDay - 2 : -1;
    const prices = [];
    for (const [id, item] of merged.prices) {
      if (merged.latestDay >= 0 && item.day >= 0 && item.day < minRetainedDay) continue;
      prices.push([id, { price: item.price, day: item.day, quantity: item.quantity }]);
    }

    if (!prices.length) {
      return {
        available: false,
        reason: "No usable PvP Horde scan found for the recent observation window."
      };
    }

    const fileModified = Math.max(maxFileModified, merged.latestTsMs || 0);
    const version = createHash("sha256")
      .update(contributingKeys.sort().join("\n"))
      .digest("hex")
      .slice(0, 20);

    return {
      available: true,
      version,
      fileModified,
      latestDay: merged.latestDay,
      latestCount: prices.length,
      chunks: Math.max(1, totalChunks),
      sources: merged.sources,
      prices
    };
  }
}
