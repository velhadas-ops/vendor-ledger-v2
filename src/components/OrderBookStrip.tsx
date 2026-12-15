import { useEffect, useState } from "react";

export type OrderBookHouse = "horde" | "alliance" | "neutral";

export interface OrderBookStripProps {
  itemId: number;
  house?: OrderBookHouse;
}

interface OrderBookTier {
  unitBuyout: number;
  qty: number;
}

interface OrderBookData {
  tiers: OrderBookTier[];
  totalListed: number;
  undercutQty: number | null;
}

interface CacheEntry {
  data: OrderBookData | null;
  expiresAt: number;
}

interface ForeverAhRow {
  quantity?: number;
  buyout?: number | null;
  unit_buyout?: number | null;
  count?: number;
}

interface ForeverAhResponse {
  total_quantity?: number;
  rows?: ForeverAhRow[];
}

const HOUSE_IDS: Record<OrderBookHouse, number> = {
  alliance: 18,
  horde: 21,
  neutral: 24
};

const CACHE_TTL_MS = 15 * 60 * 1000;
const MIN_REQUEST_GAP_MS = 350;

const orderBookCache = new Map<string, CacheEntry>();
const inFlightRequests = new Map<string, Promise<OrderBookData | null>>();
let throttleQueue: Promise<void> = Promise.resolve();
let lastFetchAt = 0;

function scheduleThrottled<T>(task: () => Promise<T>): Promise<T> {
  const run = throttleQueue.then(async () => {
    const waitMs = Math.max(0, MIN_REQUEST_GAP_MS - (Date.now() - lastFetchAt));
    if (waitMs > 0) {
      await new Promise(resolve => setTimeout(resolve, waitMs));
    }
    lastFetchAt = Date.now();
    return task();
  });
  throttleQueue = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

function formatCompactCopper(copperAmount: number): string {
  const value = Math.max(0, Math.round(copperAmount));
  const gold = Math.floor(value / 10000);
  const silver = Math.floor((value % 10000) / 100);
  const copper = value % 100;

  if (gold > 0) {
    if (silver > 0) return `${gold.toLocaleString("en-US")}g ${silver}s`;
    return `${gold.toLocaleString("en-US")}g`;
  }
  if (silver > 0) {
    if (copper > 0) return `${silver}s ${copper}c`;
    return `${silver}s`;
  }
  return `${copper}c`;
}

function parseOrderBook(payload: ForeverAhResponse): OrderBookData | null {
  const rows = Array.isArray(payload?.rows) ? payload.rows : [];
  if (!rows.length) return null;

  const byPrice = new Map<number, number>();
  let summedQty = 0;

  for (const row of rows) {
    const stackQty = Math.max(1, Math.round(Number(row.quantity) || 1));
    const listingCount = Math.max(1, Math.round(Number(row.count) || 1));
    const totalRowQty = stackQty * listingCount;

    const rawUnit = Number(row.unit_buyout);
    const rawBuyout = Number(row.buyout);
    const unitBuyout =
      Number.isFinite(rawUnit) && rawUnit > 0
        ? Math.round(rawUnit)
        : Number.isFinite(rawBuyout) && rawBuyout > 0
          ? Math.round(rawBuyout / stackQty)
          : 0;

    if (unitBuyout <= 0) continue;
    byPrice.set(unitBuyout, (byPrice.get(unitBuyout) ?? 0) + totalRowQty);
    summedQty += totalRowQty;
  }

  if (byPrice.size === 0) return null;

  const sortedTiers: OrderBookTier[] = [...byPrice.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([unitBuyout, qty]) => ({ unitBuyout, qty }));

  const apiTotal = Number(payload.total_quantity);
  const totalListed =
    Number.isFinite(apiTotal) && apiTotal > 0 ? Math.round(apiTotal) : summedQty;

  let undercutQty: number | null = null;
  if (sortedTiers.length >= 2) {
    const first = sortedTiers[0];
    const second = sortedTiers[1];
    if (first.qty <= 2 && first.unitBuyout < second.unitBuyout * 0.85) {
      undercutQty = first.qty;
    }
  }

  return {
    tiers: sortedTiers.slice(0, 5),
    totalListed,
    undercutQty
  };
}

function fetchOrderBook(
  itemId: number,
  house: OrderBookHouse
): Promise<OrderBookData | null> {
  const houseId = HOUSE_IDS[house];
  const key = `${houseId}:${itemId}`;
  const now = Date.now();

  const cached = orderBookCache.get(key);
  if (cached && cached.expiresAt > now) {
    return Promise.resolve(cached.data);
  }

  const existing = inFlightRequests.get(key);
  if (existing) return existing;

  const req = scheduleThrottled(async () => {
    try {
      const res = await fetch(
        `https://forever-ah.com/v1/houses/${houseId}/items/${itemId}/auctions`,
        { headers: { Accept: "application/json" } }
      );
      if (!res.ok) {
        if (res.status === 404) {
          orderBookCache.set(key, { data: null, expiresAt: Date.now() + CACHE_TTL_MS });
        }
        return null;
      }
      const json = (await res.json()) as ForeverAhResponse;
      const parsed = parseOrderBook(json);
      orderBookCache.set(key, { data: parsed, expiresAt: Date.now() + CACHE_TTL_MS });
      return parsed;
    } catch {
      return null;
    } finally {
      inFlightRequests.delete(key);
    }
  });

  inFlightRequests.set(key, req);
  return req;
}

/**
 * Compact single-line live buyout wall fetched lazily from forever-ah.com
 * when an expanded table row mounts. Silently renders nothing on error/empty.
 */
export function OrderBookStrip({
  itemId,
  house = "horde"
}: OrderBookStripProps) {
  const houseId = HOUSE_IDS[house];
  const cacheKey = `${houseId}:${itemId}`;

  const [data, setData] = useState<OrderBookData | null>(() => {
    const cached = orderBookCache.get(cacheKey);
    return cached && cached.expiresAt > Date.now() ? cached.data : null;
  });

  useEffect(() => {
    if (!Number.isFinite(itemId) || itemId <= 0) {
      setData(null);
      return;
    }

    const cached = orderBookCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      setData(cached.data);
      return;
    }

    let cancelled = false;
    void fetchOrderBook(itemId, house).then(result => {
      if (!cancelled) setData(result);
    });

    return () => {
      cancelled = true;
    };
  }, [cacheKey, itemId, house]);

  if (!data || data.tiers.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-2.5 py-1.5 rounded-[6px] bg-[#0d0b09] border border-[rgba(214,177,120,0.16)] text-[11px] leading-tight">
      <span className="text-[#978a73] font-medium shrink-0">
        Buyout wall (forever-ah):
      </span>

      <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[#f3e9d7] tabular">
        {data.tiers.map((tier, idx) => (
          <span key={tier.unitBuyout} className="inline-flex items-center gap-1.5">
            {idx > 0 && <span className="text-[#6e6354]">·</span>}
            <span>
              <span className="text-[#978a73]">{tier.qty}×</span>{" "}
              <span className="font-medium text-[#f3c95f]">
                {formatCompactCopper(tier.unitBuyout)}
              </span>
            </span>
          </span>
        ))}
        <span className="text-[#6e6354]">·</span>
        <span className="text-[#978a73]">
          {data.totalListed.toLocaleString("en-US")} total listed
        </span>
      </span>

      {data.undercutQty !== null && (
        <span className="ml-auto inline-flex items-center px-1.5 py-0.5 rounded-[4px] bg-[#f3c95f]/14 border border-[#f3c95f]/35 text-[10px] font-medium text-[#ffdf8e] whitespace-nowrap">
          {data.undercutQty === 1 ? "1-item undercut" : `${data.undercutQty}-item undercut`}
        </span>
      )}
    </div>
  );
}
