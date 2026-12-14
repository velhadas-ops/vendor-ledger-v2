import craftGearMetaJson from "../data/craft-gear-meta.json";
import type { AuctionatorObservation, AuctionatorParsed, AuctionScan, ItemCatalog } from "./types.ts";

type CraftGearTuple = [cls: number, sub: number, inv: number, quality: number, ilvl: number, bonding: number];
const CRAFT_GEAR_META = craftGearMetaJson as unknown as Record<string, CraftGearTuple>;

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const MAX_FILE_BYTES = 40 * 1024 * 1024;
const MAX_NODES = 2_000_000;

function findBytes(haystack: Uint8Array, needle: Uint8Array, from = 0): number {
  outer: for (let i = from; i <= haystack.length - needle.length; i++) {
    for (let j = 0; j < needle.length; j++) if (haystack[i + j] !== needle[j]) continue outer;
    return i;
  }
  return -1;
}

function isSpace(byte: number | undefined): boolean {
  return byte === 9 || byte === 10 || byte === 13 || byte === 32;
}

function readLuaString(bytes: Uint8Array, from: number): { value: Uint8Array; end: number } {
  if (bytes[from] !== 34) throw new Error("Expected a serialized Auctionator scan chunk.");
  const output = new Uint8Array(bytes.length - from);
  let write = 0;
  let i = from + 1;
  for (; i < bytes.length; i++) {
    const byte = bytes[i];
    if (byte === 34) return { value: output.slice(0, write), end: i + 1 };
    if (byte !== 92) {
      output[write++] = byte;
      continue;
    }
    const next = bytes[++i];
    if (next === undefined) break;
    if (next >= 48 && next <= 57) {
      let value = next - 48;
      for (let digits = 1; digits < 3 && bytes[i + 1] >= 48 && bytes[i + 1] <= 57; digits++) {
        value = value * 10 + bytes[++i] - 48;
      }
      output[write++] = value & 255;
    } else if (next === 120) {
      const hex = decoder.decode(bytes.slice(i + 1, i + 3));
      if (!/^[0-9a-f]{2}$/i.test(hex)) throw new Error("Invalid hexadecimal escape in Auctionator file.");
      output[write++] = parseInt(hex, 16);
      i += 2;
    } else if (next === 122) {
      while (isSpace(bytes[i + 1])) i++;
    } else {
      output[write++] =
        ({ 97: 7, 98: 8, 102: 12, 110: 10, 114: 13, 116: 9, 118: 11 } as Record<number, number>)[next] ??
        next;
    }
  }
  throw new Error("Unterminated Auctionator scan chunk.");
}

export function decodeCbor(bytes: Uint8Array): unknown {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 0;
  let nodes = 0;
  const BREAK = Symbol("CBOR break");

  const ensure = (count: number) => {
    if (offset + count > bytes.length) throw new Error("Truncated Auctionator CBOR data.");
  };

  function number(size: 1 | 2 | 4 | 8): number {
    ensure(size);
    let value: number;
    if (size === 1) value = view.getUint8(offset);
    else if (size === 2) value = view.getUint16(offset);
    else if (size === 4) value = view.getUint32(offset);
    else {
      const big = view.getBigUint64(offset);
      if (big > BigInt(Number.MAX_SAFE_INTEGER)) {
        throw new Error("Auctionator value exceeds safe integer range.");
      }
      value = Number(big);
    }
    offset += size;
    return value;
  }

  function argument(additional: number): number {
    if (additional < 24) return additional;
    if (additional === 24) return number(1);
    if (additional === 25) return number(2);
    if (additional === 26) return number(4);
    if (additional === 27) return number(8);
    if (additional === 31) return -1;
    throw new Error("Unsupported Auctionator CBOR length.");
  }

  function read(depth = 0): unknown {
    if (++nodes > MAX_NODES || depth > 64) throw new Error("Auctionator data exceeds parsing limits.");
    ensure(1);
    const initial = bytes[offset++];
    if (initial === 255) return BREAK;
    const major = initial >> 5;
    const extra = initial & 31;
    if (major === 7) {
      if (extra === 20) return false;
      if (extra === 21) return true;
      if (extra === 22 || extra === 23) return null;
      if (extra === 25) {
        const half = number(2);
        const exponent = (half >> 10) & 31;
        const fraction = half & 1023;
        return (
          (half & 32768 ? -1 : 1) *
          (exponent === 31
            ? fraction
              ? NaN
              : Infinity
            : exponent === 0
              ? 2 ** -14 * (fraction / 1024)
              : 2 ** (exponent - 15) * (1 + fraction / 1024))
        );
      }
      if (extra === 26) {
        ensure(4);
        const value = view.getFloat32(offset);
        offset += 4;
        return value;
      }
      if (extra === 27) {
        ensure(8);
        const value = view.getFloat64(offset);
        offset += 8;
        return value;
      }
      return extra < 24 ? extra : number(1);
    }
    const length = argument(extra);
    if (major === 0) return length;
    if (major === 1) return -1 - length;
    if (major === 6) return read(depth + 1);
    if (major === 2 || major === 3) {
      if (length === -1) {
        const parts: unknown[] = [];
        while (true) {
          const part = read(depth + 1);
          if (part === BREAK) break;
          parts.push(part);
        }
        return major === 3
          ? parts.join("")
          : Uint8Array.from((parts as Uint8Array[]).flatMap(part => [...part]));
      }
      ensure(length);
      const value = bytes.subarray(offset, offset + length);
      offset += length;
      return major === 3 ? decoder.decode(value) : value;
    }
    if (major === 4) {
      const value: unknown[] = [];
      if (length === -1) {
        while (true) {
          const part = read(depth + 1);
          if (part === BREAK) break;
          value.push(part);
        }
      } else {
        for (let i = 0; i < length; i++) value.push(read(depth + 1));
      }
      return value;
    }
    if (major === 5) {
      const value = Object.create(null) as Record<string, unknown>;
      const add = () => {
        const key = read(depth + 1);
        const item = read(depth + 1);
        if (key === BREAK || item === BREAK) throw new Error("Invalid Auctionator map.");
        value[key instanceof Uint8Array ? decoder.decode(key) : String(key)] = item;
      };
      if (length === -1) {
        while (bytes[offset] !== 255) add();
        offset++;
      } else {
        for (let i = 0; i < length; i++) add();
      }
      return value;
    }
    throw new Error("Unsupported Auctionator CBOR value.");
  }

  const result = read();
  if (offset !== bytes.length) throw new Error("Trailing bytes in Auctionator scan chunk.");
  return result;
}

export function parseAuctionator(buffer: ArrayBuffer | Uint8Array): AuctionatorParsed {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  if (bytes.length > MAX_FILE_BYTES) throw new Error("Auctionator file is larger than 40 MB.");
  const header = encoder.encode("AUCTIONATOR_PRICE_DATABASE = {");
  const realm = encoder.encode('["PvP Horde"] = {');
  const section = findBytes(bytes, header);
  if (section < 0) throw new Error("This is not an Auctionator SavedVariables file.");
  const start = findBytes(bytes, realm, section + header.length);
  if (start < 0) {
    throw new Error("No PvP Horde database found. Scan on a PvP Horde character, then log out or /reload.");
  }
  let pos = start + realm.length;
  const prices = new Map<number, AuctionatorObservation>();
  let chunks = 0;
  let latestDay = -1;
  while (pos < bytes.length) {
    while (isSpace(bytes[pos]) || bytes[pos] === 44) pos++;
    if (bytes[pos] !== 34) break;
    const chunk = readLuaString(bytes, pos);
    pos = chunk.end;
    const data = decodeCbor(chunk.value);
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      throw new Error("Auctionator scan chunk is not an item map.");
    }
    chunks++;
    for (const [key, value] of Object.entries(data as Record<string, Record<string, unknown>>)) {
      if (!/^\d+$/.test(key) || !value || typeof value !== "object") continue;
      const price = Number(value.m);
      if (!Number.isSafeInteger(price) || price <= 0) continue;
      const hMap = value.h && typeof value.h === "object" ? (value.h as Record<string, unknown>) : null;
      const aMap = value.a && typeof value.a === "object" ? (value.a as Record<string, unknown>) : null;
      const days = hMap ? Object.keys(hMap).map(Number).filter(Number.isInteger) : [];
      const day = days.length ? Math.max(...days) : -1;
      if (day > latestDay) latestDay = day;
      const id = Number(key);
      const previous = prices.get(id);
      if (!previous || day >= previous.day) {
        prices.set(id, { price, day, quantity: Number(aMap?.[day]) || 0 });
      }
    }
  }
  if (!chunks || !prices.size || latestDay < 0) {
    throw new Error(
      `No usable serialized PvP Horde prices found (${chunks} chunks, ${prices.size} prices, day ${latestDay}). Run a full Auctionator scan and log out or /reload.`
    );
  }
  return {
    prices,
    chunks,
    latestDay,
    latestCount: [...prices.values()].filter(item => item.day === latestDay).length
  };
}

export function auctionatorToScan(
  parsed: AuctionatorParsed,
  onlineScan: AuctionScan | null,
  fileModified: number,
  options?: { itemCatalog?: ItemCatalog | null }
): AuctionScan {
  const fields = [
    "id",
    "bkey",
    "sfx",
    "name",
    "q",
    "icon",
    "cls",
    "sub",
    "ilvl",
    "req",
    "minp",
    "mkt",
    "med",
    "qty",
    "n",
    "chg24",
    "inv",
    "sold_per_day",
    "sale_rate",
    "avg_sale",
    "stock_qty",
    "stock_source"
  ];
  const onlineIndex = onlineScan?.fields
    ? Object.fromEntries(onlineScan.fields.map((field, index) => [field, index]))
    : null;
  const meta = new Map<number, (string | number | null | undefined)[]>();
  const variantMeta = new Map<number, (string | number | null | undefined)[]>();
  const variantQty = new Map<number, number>();
  if (onlineIndex && onlineScan) {
    for (const row of onlineScan.rows) {
      const id = Number(row[onlineIndex.id]);
      if (!Number.isSafeInteger(id) || id <= 0) continue;
      if (!row[onlineIndex.bkey] && !row[onlineIndex.sfx]) {
        meta.set(id, row);
      } else {
        if (!variantMeta.has(id)) variantMeta.set(id, row);
        if (onlineIndex.qty !== undefined) {
          variantQty.set(id, (variantQty.get(id) ?? 0) + (Number(row[onlineIndex.qty]) || 0));
        }
      }
    }
  }
  const catalogNames = new Map<number, string>();
  if (Array.isArray(options?.itemCatalog?.items)) {
    for (const [id, name] of options.itemCatalog.items) {
      if (Number.isSafeInteger(id) && name) catalogNames.set(id, String(name));
    }
  }
  const rows: (string | number | null | undefined)[][] = [];
  for (const [id, item] of parsed.prices) {
    if (item.day !== parsed.latestDay) continue;
    const exactRow = meta.get(id);
    const metaRow = exactRow ?? variantMeta.get(id);
    const getExact = (field: string) => (onlineIndex ? exactRow?.[onlineIndex[field]] : undefined);
    const getMeta = (field: string) => (onlineIndex ? metaRow?.[onlineIndex[field]] : undefined);
    const gearMeta = CRAFT_GEAR_META[String(id)];
    const onlineQty = (Number(getExact("qty")) || 0) || (exactRow ? 0 : variantQty.get(id) ?? 0);
    // When Auctionator records only min buyout without stack counts (quantity === 0), fall back to online qty or 1
    // and tag stock_source as "local-uncounted" so crafting/DE checks do not treat missing counts as "0 listed".
    const effectiveQty = item.quantity > 0 ? item.quantity : onlineQty > 0 ? onlineQty : 1;
    const stockSource =
      onlineQty > 0 ? "api" : item.quantity > 0 ? "local-peak" : "local-uncounted";
    rows.push([
      id,
      "",
      "",
      getMeta("name") || catalogNames.get(id) || `Item #${id}`,
      getMeta("q") ?? gearMeta?.[3] ?? 1,
      getMeta("icon") || "",
      getMeta("cls") ?? gearMeta?.[0] ?? 0,
      getMeta("sub") ?? gearMeta?.[1] ?? 0,
      getMeta("ilvl") ?? gearMeta?.[4] ?? 0,
      getMeta("req") ?? 0,
      item.price,
      getExact("mkt") ?? getMeta("mkt") ?? 0,
      item.price,
      effectiveQty,
      0,
      0,
      Number(getMeta("inv")) || gearMeta?.[2] || 0,
      getExact("sold_per_day") ?? getMeta("sold_per_day") ?? 0,
      getExact("sale_rate") ?? getMeta("sale_rate") ?? 0,
      getExact("avg_sale") ?? getMeta("avg_sale") ?? 0,
      onlineQty > 0 ? onlineQty : effectiveQty,
      stockSource
    ]);
  }
  return {
    region: "eu",
    faction: "horde",
    label: "PvP",
    source: "local",
    ts: Math.floor(fileModified / 1000),
    observationDay: parsed.latestDay,
    metadataTs: onlineScan?.ts ?? null,
    fields,
    rows
  };
}
