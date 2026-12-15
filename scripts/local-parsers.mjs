import { inflateRawSync, inflateSync } from "node:zlib";
import { decodeCbor } from "./auctionator-cbor.mjs";

const textDecoder = new TextDecoder();
const AUCTIONATOR_EPOCH_MS = Date.UTC(2020, 0, 1);
const DAY_MS = 86_400_000;
const MAX_FILE_BYTES = 80 * 1024 * 1024;

const DEFAULT_SOURCE_PRIORITY = {
  foreverforge: 3,
  auctionator: 2,
  tsm: 1
};

export function tsMsToAuctionatorDay(tsMs) {
  if (!Number.isFinite(tsMs) || tsMs <= 0) return -1;
  return Math.floor((tsMs - AUCTIONATOR_EPOCH_MS) / DAY_MS);
}

export function auctionatorDayToStartMs(day) {
  if (!Number.isInteger(day) || day < 0) return 0;
  return AUCTIONATOR_EPOCH_MS + day * DAY_MS;
}

function toUtf8Text(input) {
  if (typeof input === "string") return input;
  if (input instanceof Uint8Array) {
    if (input.byteLength > MAX_FILE_BYTES) throw new Error("Local addon file exceeds 80 MB parsing limit.");
    return textDecoder.decode(input);
  }
  if (input instanceof ArrayBuffer) {
    if (input.byteLength > MAX_FILE_BYTES) throw new Error("Local addon file exceeds 80 MB parsing limit.");
    return textDecoder.decode(new Uint8Array(input));
  }
  throw new Error("Unsupported input buffer for local addon parser.");
}

function decodeCborText(value) {
  return value instanceof Uint8Array ? textDecoder.decode(value) : String(value ?? "");
}

const MAX_INFLATE_BYTES = 64 * 1024 * 1024;

function decodePackedCborBlob(base64) {
  const raw = Buffer.from(base64, "base64");
  if (!raw.length) return null;
  let inflated;
  try {
    inflated = inflateRawSync(raw, { maxOutputLength: MAX_INFLATE_BYTES });
  } catch (err) {
    if (err && err.code === "ERR_BUFFER_TOO_LARGE") throw err;
    inflated = inflateSync(raw, { maxOutputLength: MAX_INFLATE_BYTES });
  }
  return decodeCbor(new Uint8Array(inflated.buffer, inflated.byteOffset, inflated.byteLength));
}

function isHordeMarketKey(key) {
  const s = String(key ?? "").trim();
  if (!s) return false;
  if (/(?:^|[\s_-])(alliance|neutral|pve|normal|rp|rppvp|us)(?:$|[\s_-])/i.test(s)) return false;
  return /(?:^|[\s_-])horde$/i.test(s);
}

function isEuPvpHordeRealmKey(key) {
  const s = String(key ?? "").trim();
  if (!s) return false;
  if (/(?:^|[\s_-])(alliance|neutral|pve|normal|rp|rppvp|us)(?:$|[\s_-])/i.test(s)) return false;
  return /pvp/i.test(s) && /horde/i.test(s);
}

/**
 * Decode a TSM Base-32 integer string (`0-9`, `A-V`).
 * Returns null if invalid or non-integer.
 */
export function decodeTsmBase32(raw) {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim().replace(/^["']|["']$/g, "");
  if (!trimmed || !/^[0-9A-Va-v]+$/.test(trimmed)) return null;
  const value = parseInt(trimmed, 32);
  return Number.isSafeInteger(value) && value >= 0 ? value : null;
}

function extractBalancedBlock(text, openBraceIndex) {
  if (openBraceIndex < 0 || text[openBraceIndex] !== "{") return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = openBraceIndex; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
    } else if (ch === "{") {
      depth++;
    } else if (ch === "}") {
      depth--;
      if (depth === 0) return { block: text.slice(openBraceIndex, i + 1), end: i + 1 };
    }
  }
  return null;
}

function upsertObservation(map, id, next) {
  const prev = map.get(id);
  if (
    !prev ||
    next.tsMs > prev.tsMs ||
    (next.tsMs === prev.tsMs && next.day > prev.day) ||
    (next.tsMs === prev.tsMs && next.day === prev.day && next.quantity > prev.quantity)
  ) {
    map.set(id, next);
  }
}

function ingestForeverForgeItemMap(itemMap, prices, fallbackTsSec) {
  if (!itemMap || typeof itemMap !== "object") return 0;
  let count = 0;
  for (const [key, entry] of Object.entries(itemMap)) {
    if (!/^\d+$/.test(key) || !entry || typeof entry !== "object") continue;
    const price = Number(entry.low ?? entry.rate);
    if (!Number.isSafeInteger(price) || price <= 0) continue;
    const tsSec = Number(entry.t || entry.full || fallbackTsSec || 0);
    const tsMs = Number.isFinite(tsSec) && tsSec > 0 ? Math.floor(tsSec * 1000) : 0;
    const day = tsMs > 0 ? tsMsToAuctionatorDay(tsMs) : -1;
    const quantity = Math.max(0, Math.floor(Number(entry.qty) || 0));
    const id = Number(key);
    upsertObservation(prices, id, { price, day, quantity, tsMs });
    count++;
  }
  return count;
}

function ingestPlainLuaMarketItems(text, prices, fallbackTsSec) {
  let searchFrom = 0;
  while (searchFrom < text.length) {
    const marketAnchor = text.indexOf('["market"] = {', searchFrom);
    if (marketAnchor < 0) break;
    const openIdx = text.indexOf("{", marketAnchor);
    const extracted = extractBalancedBlock(text, openIdx);
    if (!extracted) break;
    searchFrom = extracted.end;

    const marketBlock = extracted.block;
    const realmRegex = /\["([^"]+)"\]\s*=\s*\{/g;
    let match;
    while ((match = realmRegex.exec(marketBlock)) !== null) {
      const realmKey = match[1];
      const realmOpen = marketBlock.indexOf("{", match.index + match[0].length - 1);
      const realmBlock = extractBalancedBlock(marketBlock, realmOpen);
      if (!realmBlock) continue;
      realmRegex.lastIndex = realmOpen + realmBlock.block.length;
      if (!isHordeMarketKey(realmKey)) continue;

      const itemsMatch = realmBlock.block.match(/\["items"\]\s*=\s*\{/);
      if (!itemsMatch || itemsMatch.index === undefined) continue;
      const itemsOpen = realmBlock.block.indexOf("{", itemsMatch.index);
      const itemsBlock = extractBalancedBlock(realmBlock.block, itemsOpen);
      if (!itemsBlock) continue;

      const itemRegex = /\[(\d+)\]\s*=\s*\{/g;
      let itemMatch;
      while ((itemMatch = itemRegex.exec(itemsBlock.block)) !== null) {
        const entryOpen = itemsBlock.block.indexOf("{", itemMatch.index + itemMatch[0].length - 1);
        const entryBlock = extractBalancedBlock(itemsBlock.block, entryOpen);
        if (!entryBlock) continue;
        itemRegex.lastIndex = entryOpen + entryBlock.block.length;
        const id = Number(itemMatch[1]);
        if (!Number.isSafeInteger(id) || id <= 0) continue;

        const lowMatch = entryBlock.block.match(/\["(?:low|rate)"\]\s*=\s*(\d+)/);
        const price = lowMatch ? Number(lowMatch[1]) : 0;
        if (!Number.isSafeInteger(price) || price <= 0) continue;

        const qtyMatch = entryBlock.block.match(/\["qty"\]\s*=\s*(\d+)/);
        const tMatch = entryBlock.block.match(/\["t"\]\s*=\s*(\d+)/);
        const fullMatch = entryBlock.block.match(/\["full"\]\s*=\s*(\d+)/);
        const tsSec = Number(tMatch?.[1] || fullMatch?.[1] || fallbackTsSec || 0);
        const tsMs = Number.isFinite(tsSec) && tsSec > 0 ? Math.floor(tsSec * 1000) : 0;
        const day = tsMs > 0 ? tsMsToAuctionatorDay(tsMs) : -1;
        const quantity = qtyMatch ? Math.max(0, Math.floor(Number(qtyMatch[1]) || 0)) : 0;

        upsertObservation(prices, id, { price, day, quantity, tsMs });
      }
    }
  }
}

/**
 * Parse ForeverForge_Auction.lua (SavedVariables) for Horde market observations.
 * Supports:
 * 1. Packed market pieces (`ForeverForgeAuctionDB["packed"]["pieces"]["market"]`, Base64 -> Deflate -> CBOR).
 * 2. Packed whole market (`ForeverForgeAuctionDB["packed"]["market"]`, Base64 -> Deflate -> CBOR).
 * 3. Unpacked plain Lua `ForeverForgeAuctionDB["market"]["*-Horde"]["items"]`.
 * 4. Fallback to `ForeverForgeAuctionDB["packed"]["prices"]` daily lows if market table has no items.
 *
 * Returns `Map<number, { price: number, day: number, quantity: number, tsMs: number }>`.
 */
export function parseForeverForgeAuction(input, options = {}) {
  const text = toUtf8Text(input);
  if (!text.includes("ForeverForgeAuctionDB")) {
    throw new Error("Not a ForeverForge_Auction SavedVariables file.");
  }

  const prices = new Map();
  const lastFullScanMatch = text.match(/\["lastFullScan"\]\s*=\s*(\d+)/);
  const lastFullScanSec = lastFullScanMatch ? Number(lastFullScanMatch[1]) : 0;
  const fallbackTsSec =
    lastFullScanSec > 0
      ? lastFullScanSec
      : options.fileModified
        ? Math.floor(options.fileModified / 1000)
        : 0;

  // 1. Packed section: pieces.market & packed.market
  const packedAnchor = text.indexOf('["packed"] = {');
  if (packedAnchor >= 0) {
    const packedOpen = text.indexOf("{", packedAnchor);
    const packedExtracted = extractBalancedBlock(text, packedOpen);
    const packedBlock = packedExtracted ? packedExtracted.block : "";

    // 1a. Packed pieces -> market
    const piecesAnchor = packedBlock.indexOf('["pieces"] = {');
    if (piecesAnchor >= 0) {
      const piecesOpen = packedBlock.indexOf("{", piecesAnchor);
      const piecesExtracted = extractBalancedBlock(packedBlock, piecesOpen);
      const piecesBlock = piecesExtracted ? piecesExtracted.block : "";
      const marketPiecesAnchor = piecesBlock.indexOf('["market"] = {');
      if (marketPiecesAnchor >= 0) {
        const mpOpen = piecesBlock.indexOf("{", marketPiecesAnchor);
        const mpExtracted = extractBalancedBlock(piecesBlock, mpOpen);
        if (mpExtracted) {
          const strRegex = /"([A-Za-z0-9+/=]+)"/g;
          let m;
          while ((m = strRegex.exec(mpExtracted.block)) !== null) {
            try {
              const piece = decodePackedCborBlob(m[1]);
              if (!piece || !Array.isArray(piece.p) || !piece.d || typeof piece.d !== "object") continue;
              const pathParts = piece.p.map(decodeCborText);
              if (pathParts.length === 2 && isHordeMarketKey(pathParts[0]) && pathParts[1] === "items") {
                ingestForeverForgeItemMap(piece.d, prices, fallbackTsSec);
              } else if (pathParts.length === 1 && isHordeMarketKey(pathParts[0]) && piece.d.items) {
                ingestForeverForgeItemMap(piece.d.items, prices, fallbackTsSec);
              }
            } catch {
              // Skip unreadable piece and continue parsing remaining pieces.
            }
          }
        }
      }
    }

    // 1b. Whole packed market blob (when DB was small enough to pack as one string)
    const wholeMarketMatch = packedBlock.match(/\["market"\]\s*=\s*"([A-Za-z0-9+/=]+)"/);
    if (wholeMarketMatch) {
      try {
        const marketObj = decodePackedCborBlob(wholeMarketMatch[1]);
        if (marketObj && typeof marketObj === "object") {
          for (const [realmKey, realmVal] of Object.entries(marketObj)) {
            if (isHordeMarketKey(realmKey) && realmVal && typeof realmVal === "object" && realmVal.items) {
              ingestForeverForgeItemMap(realmVal.items, prices, fallbackTsSec);
            }
          }
        }
      } catch {
        // Ignore corrupt packed market blob.
      }
    }

    // 2. Plain Lua market table (outside packed)
    ingestPlainLuaMarketItems(text, prices, fallbackTsSec);

    // 3. Fallback: packed.prices daily lows if no Horde market items were present
    if (prices.size === 0) {
      const wholePricesMatch = packedBlock.match(/\["prices"\]\s*=\s*"([A-Za-z0-9+/=]+)"/);
      if (wholePricesMatch) {
        try {
          const pricesObj = decodePackedCborBlob(wholePricesMatch[1]);
          if (pricesObj && typeof pricesObj === "object") {
            for (const [realmKey, realmMap] of Object.entries(pricesObj)) {
              if (!isHordeMarketKey(realmKey) || !realmMap || typeof realmMap !== "object") continue;
              for (const [itemKey, dayMap] of Object.entries(realmMap)) {
                if (!/^\d+$/.test(itemKey) || !dayMap || typeof dayMap !== "object") continue;
                let maxUnixDay = -1;
                let latestPrice = 0;
                for (const [unixDayStr, copper] of Object.entries(dayMap)) {
                  const uDay = Number(unixDayStr);
                  const p = Number(copper);
                  if (!Number.isInteger(uDay) || !Number.isSafeInteger(p) || p <= 0) continue;
                  if (uDay > maxUnixDay) {
                    maxUnixDay = uDay;
                    latestPrice = p;
                  }
                }
                if (maxUnixDay > 0 && latestPrice > 0) {
                  const tsMs = maxUnixDay * DAY_MS;
                  const day = tsMsToAuctionatorDay(tsMs);
                  upsertObservation(prices, Number(itemKey), {
                    price: latestPrice,
                    day,
                    quantity: 0,
                    tsMs
                  });
                }
              }
            }
          }
        } catch {
          // Ignore corrupt packed prices blob.
        }
      }
    }
  } else {
    ingestPlainLuaMarketItems(text, prices, fallbackTsSec);
  }

  return prices;
}

function parsePlainTsmItemId(rawItemString) {
  const cleaned = String(rawItemString ?? "").trim().replace(/^["']|["']$/g, "");
  if (/^\d+$/.test(cleaned)) {
    const id = Number(cleaned);
    return Number.isSafeInteger(id) && id > 0 ? id : null;
  }
  const plainMatch = cleaned.match(/^i:(\d+)$/);
  if (plainMatch) {
    const id = Number(plainMatch[1]);
    return Number.isSafeInteger(id) && id > 0 ? id : null;
  }
  return null;
}

function ingestTsmLoadDataPayload(payloadText, prices, fallbackTsMs) {
  const downloadMatch = payloadText.match(/downloadTime\s*=\s*(\d+)/);
  const tsMs = downloadMatch ? Number(downloadMatch[1]) * 1000 : fallbackTsMs;
  const day = tsMs > 0 ? tsMsToAuctionatorDay(tsMs) : -1;

  const fieldsMatch = payloadText.match(/fields\s*=\s*\{([^}]+)\}/);
  if (!fieldsMatch) return;
  const fields = fieldsMatch[1]
    .split(",")
    .map(f => f.trim().replace(/^["']|["']$/g, ""));

  const itemIdx = fields.indexOf("itemString");
  const minBuyoutIdx = fields.indexOf("minBuyout");
  const numAuctionsIdx = fields.indexOf("numAuctions");
  const qtyIdx = numAuctionsIdx >= 0 ? numAuctionsIdx : fields.indexOf("quantity");
  if (itemIdx < 0 || minBuyoutIdx < 0) return;

  const dataAnchor = payloadText.indexOf("data={");
  if (dataAnchor < 0) return;
  const openIdx = payloadText.indexOf("{", dataAnchor);
  const extracted = extractBalancedBlock(payloadText, openIdx);
  if (!extracted) return;

  const inner = extracted.block.slice(1, -1).trim();
  if (!inner) return;

  const tupleRegex = /\{([^{}]+)\}/g;
  let tupleMatch;
  while ((tupleMatch = tupleRegex.exec(inner)) !== null) {
    const parts = tupleMatch[1].split(",");
    const id = parsePlainTsmItemId(parts[itemIdx]);
    if (id === null) continue;

    const minBuyout = decodeTsmBase32(parts[minBuyoutIdx]);
    if (minBuyout === null || minBuyout <= 0) continue;

    const quantity = qtyIdx >= 0 ? (decodeTsmBase32(parts[qtyIdx]) ?? 0) : 0;
    upsertObservation(prices, id, {
      price: minBuyout,
      day,
      quantity,
      tsMs
    });
  }
}

/**
 * Parse TradeSkillMaster_AppHelper EU PvP Horde price tables.
 * Supports:
 * 1. `Interface/AddOns/TradeSkillMaster_AppHelper/AppData.lua` (`LoadData("AUCTIONDB_NON_COMMODITY_DATA", "PvP-Horde", ...)` and `AUCTIONDB_MARKET_DATA`).
 * 2. `SavedVariables/TradeSkillMaster_AppHelper.lua` (`TradeSkillMaster_AppHelperDB` with `fullScan` / `LoadData` if populated).
 *
 * Returns `Map<number, { price: number, day: number, quantity: number, tsMs: number }>`.
 */
export function parseTsmAppHelper(input, options = {}) {
  const text = toUtf8Text(input);
  const prices = new Map();
  const fallbackTsMs = options.fileModified ? Math.floor(options.fileModified) : 0;

  // 1. AppData.lua LoadData(...) blocks
  const loadDataRegex = /LoadData\(\s*"([^"]+)"\s*,\s*"([^"]+)"\s*,\s*\[\[([\s\S]*?)\]\]\s*\)/g;
  let match;
  let matchedAnyLoadData = false;
  while ((match = loadDataRegex.exec(text)) !== null) {
    matchedAnyLoadData = true;
    const tag = match[1];
    const realmKey = match[2];
    const payload = match[3];
    if (
      (tag === "AUCTIONDB_NON_COMMODITY_DATA" || tag === "AUCTIONDB_MARKET_DATA") &&
      isEuPvpHordeRealmKey(realmKey)
    ) {
      ingestTsmLoadDataPayload(payload, prices, fallbackTsMs);
    }
  }

  // 2. SavedVariables TradeSkillMaster_AppHelperDB (optional fullScan table)
  if (!matchedAnyLoadData && text.includes("TradeSkillMaster_AppHelperDB")) {
    const fullScanAnchor = text.indexOf('["fullScan"] = {');
    if (fullScanAnchor >= 0) {
      const openIdx = text.indexOf("{", fullScanAnchor);
      const extracted = extractBalancedBlock(text, openIdx);
      if (extracted) {
        const updateMatch = extracted.block.match(/\["updateTime"\]\s*=\s*(\d+(?:\.\d+)?)/);
        const updateSec = updateMatch ? Number(updateMatch[1]) : 0;
        const tsMs = updateSec > 0 ? Math.floor(updateSec * 1000) : fallbackTsMs;
        const day = tsMs > 0 ? tsMsToAuctionatorDay(tsMs) : -1;

        const dataAnchor = extracted.block.indexOf('["data"] = {');
        if (dataAnchor >= 0) {
          const dataOpen = extracted.block.indexOf("{", dataAnchor);
          const dataExtracted = extractBalancedBlock(extracted.block, dataOpen);
          if (dataExtracted) {
            // Check for realm-scoped entries like ["PvP-Horde"] = { [itemId] = { minBuyout, ... } }
            const realmRegex = /\["([^"]+)"\]\s*=\s*\{/g;
            let realmMatch;
            while ((realmMatch = realmRegex.exec(dataExtracted.block)) !== null) {
              const rOpen = dataExtracted.block.indexOf("{", realmMatch.index + realmMatch[0].length - 1);
              const rBlock = extractBalancedBlock(dataExtracted.block, rOpen);
              if (!rBlock) continue;
              realmRegex.lastIndex = rOpen + rBlock.block.length;
              if (!isEuPvpHordeRealmKey(realmMatch[1])) continue;
              const entryRegex = /\[(\d+)\]\s*=\s*\{([^{}]+)\}/g;
              let eMatch;
              while ((eMatch = entryRegex.exec(rBlock.block)) !== null) {
                const id = Number(eMatch[1]);
                const body = eMatch[2];
                const priceMatch = body.match(/\["(?:minBuyout|price|low)"\]\s*=\s*(\d+)/);
                const qtyMatch = body.match(/\["(?:numAuctions|quantity|qty)"\]\s*=\s*(\d+)/);
                const price = priceMatch ? Number(priceMatch[1]) : 0;
                if (!Number.isSafeInteger(id) || id <= 0 || !Number.isSafeInteger(price) || price <= 0) continue;
                upsertObservation(prices, id, {
                  price,
                  day,
                  quantity: qtyMatch ? Math.max(0, Math.floor(Number(qtyMatch[1]) || 0)) : 0,
                  tsMs
                });
              }
            }
          }
        }
      }
    }
  }

  return prices;
}

/**
 * Convert an Auctionator `parseAuctionator()` result into the normalized local source map
 * (`Map<itemId, { price, day, quantity, tsMs }>`), assigning `fileModified` only to items
 * observed on `parsed.latestDay` so stale older-day items never masquerade as fresh scans.
 */
export function normalizeAuctionatorPrices(parsed, fileModified) {
  const prices = new Map();
  if (!parsed || !(parsed.prices instanceof Map)) return prices;
  const modMs = Number.isFinite(fileModified) && fileModified > 0 ? Math.floor(fileModified) : 0;
  for (const [id, item] of parsed.prices) {
    if (!Number.isSafeInteger(id) || id <= 0) continue;
    const price = Number(item.price);
    if (!Number.isSafeInteger(price) || price <= 0) continue;
    const day = Number.isInteger(item.day) ? item.day : -1;
    const quantity = Math.max(0, Math.floor(Number(item.quantity) || 0));
    const tsMs =
      day === parsed.latestDay && modMs > 0
        ? modMs
        : day >= 0
          ? auctionatorDayToStartMs(day)
          : 0;
    prices.set(id, { price, day, quantity, tsMs });
  }
  return prices;
}

/**
 * Merge multiple local addon price sources into one unified map, picking the freshest
 * observation per item:
 * 1. Higher `tsMs` wins (exact per-item Unix ms timestamp or latest-day file mtime).
 * 2. On equal/missing `tsMs`, higher `day` wins.
 * 3. On equal `tsMs` and `day`, higher source priority wins (`foreverforge` > `auctionator` > `tsm`),
 *    then higher observed `quantity`.
 *
 * Each element in `sources` is `{ name: string, prices: Map<number, { price, day, quantity, tsMs }>, priority?: number }`.
 */
export function mergeLocalSources(sources) {
  const merged = new Map();
  const activeSourceNames = [];
  let latestDay = -1;
  let latestTsMs = 0;

  if (!Array.isArray(sources)) {
    return { prices: merged, latestDay, latestCount: 0, latestTsMs, sources: activeSourceNames };
  }

  for (const src of sources) {
    if (!src || !(src.prices instanceof Map) || src.prices.size === 0) continue;
    const sourceName = String(src.name || "unknown");
    const priority =
      typeof src.priority === "number"
        ? src.priority
        : (DEFAULT_SOURCE_PRIORITY[sourceName.toLowerCase()] ?? 0);

    let contributed = false;

    for (const [id, obs] of src.prices) {
      if (!Number.isSafeInteger(id) || id <= 0 || !obs) continue;
      const price = Number(obs.price);
      if (!Number.isSafeInteger(price) || price <= 0) continue;

      const tsMs = Number.isFinite(obs.tsMs) && obs.tsMs > 0 ? Math.floor(obs.tsMs) : 0;
      const day = Number.isInteger(obs.day) && obs.day >= 0 ? obs.day : tsMs > 0 ? tsMsToAuctionatorDay(tsMs) : -1;
      const quantity = Math.max(0, Math.floor(Number(obs.quantity) || 0));

      contributed = true;
      if (day > latestDay) latestDay = day;
      if (tsMs > latestTsMs) latestTsMs = tsMs;

      const candidate = { price, day, quantity, tsMs, source: sourceName, _priority: priority };
      const existing = merged.get(id);
      if (!existing) {
        merged.set(id, candidate);
        continue;
      }

      const wins =
        candidate.tsMs > existing.tsMs ||
        (candidate.tsMs === existing.tsMs && candidate.day > existing.day) ||
        (candidate.tsMs === existing.tsMs &&
          candidate.day === existing.day &&
          candidate._priority > existing._priority) ||
        (candidate.tsMs === existing.tsMs &&
          candidate.day === existing.day &&
          candidate._priority === existing._priority &&
          candidate.quantity > existing.quantity);

      if (wins) {
        merged.set(id, candidate);
      }
    }

    if (contributed && !activeSourceNames.includes(sourceName)) {
      activeSourceNames.push(sourceName);
    }
  }

  const prices = new Map();
  let latestCount = 0;
  for (const [id, entry] of merged) {
    if (entry.day === latestDay && latestDay >= 0) latestCount++;
    prices.set(id, {
      price: entry.price,
      day: entry.day,
      quantity: entry.quantity,
      tsMs: entry.tsMs,
      source: entry.source
    });
  }

  return {
    prices,
    latestDay,
    latestCount,
    latestTsMs,
    sources: activeSourceNames
  };
}
