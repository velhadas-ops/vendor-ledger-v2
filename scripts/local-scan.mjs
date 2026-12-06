import { readdir, readFile, stat } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { parseAuctionator } from "./auctionator-cbor.mjs";

export function defaultAccountRoots(env = process.env) {
  const roots = [env.WOW_FOREVER_ACCOUNT_DIR];
  for (const programFiles of [env["ProgramFiles(x86)"], env.ProgramFiles, "C:\\Program Files (x86)", "C:\\Program Files"]) {
    if (programFiles) roots.push(path.join(programFiles, "World of Warcraft", "_forever_", "WTF", "Account"));
  }
  return [...new Set(roots.filter(Boolean).map(root => path.resolve(root)))];
}

export async function findAuctionatorFiles(roots) {
  const files = [];
  for (const root of roots) {
    let accounts;
    try { accounts = await readdir(root, { withFileTypes: true }); }
    catch (error) { if (error.code === "ENOENT" || error.code === "EACCES") continue; throw error; }
    for (const account of accounts) {
      if (!account.isDirectory()) continue;
      const file = path.join(root, account.name, "SavedVariables", "Auctionator.lua");
      try {
        const info = await stat(file);
        if (info.isFile()) files.push({ path: file, modified: info.mtimeMs, size: info.size });
      } catch (error) {
        if (error.code !== "ENOENT" && error.code !== "EACCES") throw error;
      }
    }
  }
  return files.sort((a, b) => b.modified - a.modified || b.size - a.size);
}

export class LocalScanCache {
  constructor(roots = defaultAccountRoots()) {
    this.roots = roots;
    this.cache = new Map();
  }

  async snapshot() {
    const files = await findAuctionatorFiles(this.roots);
    const currentKeys = new Set(files.map(file => `${file.path}|${file.modified}|${file.size}`));
    for (const key of this.cache.keys()) if (!currentKeys.has(key)) this.cache.delete(key);
    for (const file of files) {
      const key = `${file.path}|${file.modified}|${file.size}`;
      let cached = this.cache.get(key);
      if (!cached) {
        try {
          const bytes = await readFile(file.path);
          const exact = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
          const parsed = parseAuctionator(exact);
          const prices = [...parsed.prices].filter(([, item]) => item.day === parsed.latestDay);
          const version = createHash("sha256").update(key).digest("hex").slice(0, 20);
          cached = {
            available: true,
            version,
            fileModified: file.modified,
            latestDay: parsed.latestDay,
            latestCount: parsed.latestCount,
            chunks: parsed.chunks,
            prices
          };
        } catch (error) {
          cached = { available: false, reason: error.message };
        }
        this.cache.set(key, cached);
      }
      if (cached.available) return cached;
    }
    return {
      available: false,
      reason: files.length
        ? "No usable PvP Horde scan found in Auctionator.lua."
        : "Auctionator.lua was not found in WoW Forever account folders."
    };
  }
}
