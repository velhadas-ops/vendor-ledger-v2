import type { AuctionScan } from "./types.ts";

export const AHPRICE_EU_PVP_HORDE_URL =
  "https://ahprice.com/api/v1/export/prices.csv?realm=eu-pvp-horde&faction=horde";

const DEFAULT_TIMEOUT_MS = 6_000;

export interface AhPriceRow {
  id: number;
  name: string;
  floorCopper: number;
  marketAvgCopper: number | null;
  trueValueCopper: number | null;
  samples: number | null;
  ts: number;
  qty?: number | null;
}

export interface AhPriceOverlayState {
  count: number;
  latestTs: number | null;
}

export interface AhPriceOverlayResult {
  scan: AuctionScan;
  overlayCount: number;
  latestOverlayTs: number | null;
}

export type AhPriceFetchResult =
  | { status: "ok"; rows: AhPriceRow[] }
  | { status: "timeout"; error: string }
  | { status: "aborted"; error: string }
  | { status: "http_error"; error: string; httpStatus: number }
  | { status: "network_error"; error: string }
  | { status: "invalid_csv"; error: string };

/**
 * Parse a single RFC-4180 CSV line, supporting quoted values with embedded commas and "" escapes.
 */
function parseCsvLine(line: string): string[] {
  const fields: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      fields.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  fields.push(current);
  return fields;
}

function parsePositiveInt(raw: string | undefined): number | null {
  if (raw === undefined) return null;
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const value = Number(trimmed);
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}

function parseNonNegativeInt(raw: string | undefined): number | null {
  if (raw === undefined) return null;
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const value = Number(trimmed);
  return Number.isSafeInteger(value) && value >= 0 ? value : null;
}

function parseTimestampSec(raw: string | undefined): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^\d+$/.test(trimmed)) {
    const num = Number(trimmed);
    if (!Number.isSafeInteger(num) || num <= 0) return null;
    // Normalize milliseconds to seconds if > 1e12
    return num > 1_000_000_000_000 ? Math.floor(num / 1000) : num;
  }
  const ms = Date.parse(trimmed);
  if (!Number.isFinite(ms) || ms <= 0) return null;
  return Math.floor(ms / 1000);
}

interface ParsedAhPriceCsvDetailed {
  valid: boolean;
  rows: AhPriceRow[];
  reason?: string;
}

function parseAhPriceCsvDetailed(csvText: string): ParsedAhPriceCsvDetailed {
  if (!csvText || typeof csvText !== "string") {
    return { valid: false, rows: [], reason: "Empty ahprice.com response." };
  }
  const cleaned = csvText.charCodeAt(0) === 0xfeff ? csvText.slice(1) : csvText;
  const trimmedStart = cleaned.trimStart();
  if (!trimmedStart) {
    return { valid: false, rows: [], reason: "Empty ahprice.com CSV payload." };
  }
  if (trimmedStart.startsWith("<")) {
    return { valid: false, rows: [], reason: "ahprice.com returned HTML instead of CSV." };
  }

  const lines = cleaned.split(/\r?\n/);
  let headerIdx = -1;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].trim().length > 0) {
      headerIdx = i;
      break;
    }
  }
  if (headerIdx < 0) {
    return { valid: false, rows: [], reason: "ahprice.com CSV has no header line." };
  }

  const headers = parseCsvLine(lines[headerIdx]).map(h => h.trim().toLowerCase());
  const col = (names: string[]): number => {
    for (const name of names) {
      const idx = headers.indexOf(name);
      if (idx >= 0) return idx;
    }
    return -1;
  };

  const idIdx = col(["item_id", "id"]);
  const nameIdx = col(["name", "item_name"]);
  const floorIdx = col(["latest_floor_copper", "floor_copper", "min_buyout_copper", "minp"]);
  const marketIdx = col(["market_avg_copper", "market_copper"]);
  const trueValIdx = col(["true_value_copper"]);
  const samplesIdx = col(["samples"]);
  const tsIdx = col(["last_seen_at", "updated_at", "timestamp", "ts"]);
  const qtyIdx = col(["qty", "quantity", "listed_qty"]);

  if (idIdx < 0 || floorIdx < 0 || tsIdx < 0) {
    return { valid: false, rows: [], reason: "ahprice.com CSV is missing required item/price/timestamp columns." };
  }

  const byId = new Map<number, AhPriceRow>();
  let nonEmptyDataLines = 0;

  for (let i = headerIdx + 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line || !line.trim()) continue;
    nonEmptyDataLines++;
    const cols = parseCsvLine(line);
    const id = parsePositiveInt(cols[idIdx]);
    const floorCopper = parsePositiveInt(cols[floorIdx]);
    const ts = parseTimestampSec(cols[tsIdx]);
    if (id === null || floorCopper === null || ts === null) continue;

    const existing = byId.get(id);
    if (existing && existing.ts >= ts) continue;

    const row: AhPriceRow = {
      id,
      name: nameIdx >= 0 ? (cols[nameIdx] ?? "").trim() : "",
      floorCopper,
      marketAvgCopper: marketIdx >= 0 ? parsePositiveInt(cols[marketIdx]) : null,
      trueValueCopper: trueValIdx >= 0 ? parsePositiveInt(cols[trueValIdx]) : null,
      samples: samplesIdx >= 0 ? parseNonNegativeInt(cols[samplesIdx]) : null,
      ts
    };
    if (qtyIdx >= 0) {
      const qty = parsePositiveInt(cols[qtyIdx]);
      if (qty !== null) row.qty = qty;
    }
    byId.set(id, row);
  }

  if (nonEmptyDataLines > 0 && byId.size === 0) {
    return { valid: false, rows: [], reason: "ahprice.com CSV had data rows, but none parsed cleanly." };
  }

  return { valid: true, rows: [...byId.values()] };
}

/**
 * Parse ahprice.com `/api/v1/export/prices.csv` output into typed rows.
 * Deduplicates by item_id, keeping the freshest timestamp.
 */
export function parseAhPriceCsv(csvText: string): AhPriceRow[] {
  return parseAhPriceCsvDetailed(csvText).rows;
}

export async function fetchAhPriceEuPvpHordeResult(options?: {
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
}): Promise<AhPriceFetchResult> {
  const timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const fetchImpl = options?.fetchImpl ?? (typeof fetch === "function" ? fetch : null);
  if (!fetchImpl) {
    return { status: "network_error", error: "Fetch API is unavailable." };
  }

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const externalSignal = options?.signal;
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      clearTimeout(timer);
      return { status: "aborted", error: "ahprice.com request was aborted." };
    }
    externalSignal.addEventListener("abort", onExternalAbort, { once: true });
  }

  try {
    const response = await fetchImpl(AHPRICE_EU_PVP_HORDE_URL, {
      cache: "no-store",
      signal: controller.signal
    });
    if (!response.ok) {
      return {
        status: "http_error",
        error: `ahprice.com returned HTTP ${response.status}`,
        httpStatus: response.status
      };
    }
    const text = await response.text();
    const parsed = parseAhPriceCsvDetailed(text);
    if (!parsed.valid) {
      return {
        status: "invalid_csv",
        error: parsed.reason || "Invalid CSV from ahprice.com."
      };
    }
    return { status: "ok", rows: parsed.rows };
  } catch (err) {
    if (timedOut) {
      return {
        status: "timeout",
        error: `ahprice.com request timed out after ${timeoutMs}ms.`
      };
    }
    if (externalSignal?.aborted || (err instanceof Error && err.name === "AbortError")) {
      return { status: "aborted", error: "ahprice.com request was aborted." };
    }
    return {
      status: "network_error",
      error: err instanceof Error ? err.message : "Network or CORS error reaching ahprice.com."
    };
  } finally {
    clearTimeout(timer);
    if (externalSignal) externalSignal.removeEventListener("abort", onExternalAbort);
  }
}

export async function fetchAhPriceEuPvpHorde(options?: {
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
}): Promise<AhPriceRow[] | null> {
  const result = await fetchAhPriceEuPvpHordeResult(options);
  return result.status === "ok" ? result.rows : null;
}

/**
 * Timestamp-gated overlay of crowdsourced ahprice.com observations onto an Umbral scan.
 *
 * Rules:
 * - Strictly immutable: never mutates `umbralScan` or any of its rows.
 * - Strictly timestamp-gated: ONLY overrides when `ahpriceRow.ts > umbralScan.ts` AND price is a positive integer.
 * - Only overrides base plain rows (`!bkey && !sfx`), leaving random-suffix variants untouched.
 * - Never deletes rows and never overwrites fresher or equal-timestamp Umbral prices.
 * - Preserves `umbralScan.ts` on the returned scan so 3-house alignment and refresh schedules remain intact.
 */
export function mergeAhPriceOverlay(
  umbralScan: AuctionScan,
  ahpriceRows: readonly AhPriceRow[]
): AhPriceOverlayResult {
  if (!ahpriceRows || ahpriceRows.length === 0 || !umbralScan?.fields?.length || !umbralScan.rows?.length) {
    return { scan: umbralScan, overlayCount: 0, latestOverlayTs: null };
  }

  const fieldIndex = Object.fromEntries(umbralScan.fields.map((field, index) => [field, index]));
  const idIdx = fieldIndex.id;
  const minpIdx = fieldIndex.minp;
  if (idIdx === undefined || minpIdx === undefined) {
    return { scan: umbralScan, overlayCount: 0, latestOverlayTs: null };
  }

  const bkeyIdx = fieldIndex.bkey;
  const sfxIdx = fieldIndex.sfx;
  const qtyIdx = fieldIndex.qty;
  const umbralTs = Number(umbralScan.ts) || 0;

  const eligible = new Map<number, AhPriceRow>();
  for (const row of ahpriceRows) {
    if (
      !row ||
      !Number.isSafeInteger(row.id) ||
      row.id <= 0 ||
      !Number.isSafeInteger(row.floorCopper) ||
      row.floorCopper <= 0 ||
      !Number.isSafeInteger(row.ts) ||
      row.ts <= umbralTs
    ) {
      continue;
    }
    const prev = eligible.get(row.id);
    if (!prev || row.ts > prev.ts) {
      eligible.set(row.id, row);
    }
  }

  if (eligible.size === 0) {
    return { scan: umbralScan, overlayCount: 0, latestOverlayTs: null };
  }

  let overlayCount = 0;
  let latestOverlayTs: number | null = null;
  const nextRows = umbralScan.rows.map(row => {
    const id = Number(row[idIdx]);
    if (!Number.isSafeInteger(id) || id <= 0) return row;

    const isVariant =
      (bkeyIdx !== undefined && Boolean(row[bkeyIdx])) ||
      (sfxIdx !== undefined && Boolean(row[sfxIdx]));
    if (isVariant) return row;

    const overlay = eligible.get(id);
    if (!overlay) return row;

    const cloned = row.slice();
    cloned[minpIdx] = overlay.floorCopper;
    if (qtyIdx !== undefined && overlay.qty != null && Number.isSafeInteger(overlay.qty) && overlay.qty > 0) {
      cloned[qtyIdx] = overlay.qty;
    }

    overlayCount++;
    if (latestOverlayTs === null || overlay.ts > latestOverlayTs) {
      latestOverlayTs = overlay.ts;
    }
    return cloned;
  });

  if (overlayCount === 0) {
    return { scan: umbralScan, overlayCount: 0, latestOverlayTs: null };
  }

  return {
    scan: {
      ...umbralScan,
      rows: nextRows
    },
    overlayCount,
    latestOverlayTs
  };
}
