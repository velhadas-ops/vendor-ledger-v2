import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  fetchAhPriceEuPvpHordeResult,
  mergeAhPriceOverlay,
  type AhPriceOverlayState,
  type AhPriceRow
} from "../domain/ahprice.ts";
import { auctionatorToScan, parseAuctionator } from "../domain/auctionator.ts";
import { buildCrossHouseDeals } from "../domain/crossHouse.ts";
import { buildBwMetaMap, buildHistoryMap, type BulkHistoryFeed } from "../domain/history.ts";
import { clearTooltipCache } from "../domain/itemTooltip.ts";
import { buildItemLookup } from "../domain/lookup.ts";
import { localObservationDate } from "../domain/money.ts";
import { evaluateMarketRefresh } from "../domain/refreshSchedule.ts";
import {
  buildFirstAidBooks,
  buildOpportunities,
  buildReverseOpportunities
} from "../domain/opportunities.ts";
import type {
  AuctionatorParsed,
  AuctionScan,
  CraftingRecipeFeed,
  HouseKey,
  HouseScans,
  ItemCatalog,
  LocalScanPayload,
  PriceSourceKey,
  SellbackCatalog,
  VendorCatalog
} from "../domain/types.ts";

const API = "https://umbralmarket.com/api/forever/v1";
const LOCAL_BASE = "http://127.0.0.1:4173";

interface HouseIndexSet {
  set: string;
  ruleset: string;
  empty?: boolean;
  houses: Record<HouseKey, number>;
}

export interface AhPriceStatusState {
  state: "idle" | "loading" | "ok" | "timeout" | "network_error" | "http_error" | "aborted" | "invalid_csv";
  error?: string;
  rowCount?: number;
}

async function fetchJson<T>(url: string, cache: RequestCache = "no-store"): Promise<T> {
  const response = await fetch(url, { cache });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} from ${new URL(url, location.href).hostname}`);
  }
  return response.json() as Promise<T>;
}

export function useMarketData(honoredDiscount: boolean) {
  const runningLocally =
    typeof window !== "undefined" &&
    (location.hostname === "127.0.0.1" || location.hostname === "localhost");
  const servedByCompanion = typeof window !== "undefined" && runningLocally && location.port === "4173";

  const [source, setSourceState] = useState<PriceSourceKey>("api");
  const sourceChosenRef = useRef(false);
  const sourceRef = useRef<PriceSourceKey>("api");
  sourceRef.current = source;

  const [vendors, setVendors] = useState<VendorCatalog | null>(null);
  const [sellbacks, setSellbacks] = useState<SellbackCatalog | null>(null);
  const [itemCatalog, setItemCatalog] = useState<ItemCatalog | null>(null);
  const [recipeData, setRecipeData] = useState<CraftingRecipeFeed | null>(null);

  const [rawOnlineScan, setRawOnlineScan] = useState<AuctionScan | null>(null);
  const [ahpriceRows, setAhpriceRows] = useState<AhPriceRow[]>([]);
  const [ahpriceStatus, setAhpriceStatus] = useState<AhPriceStatusState>({ state: "idle" });
  const [catalogWarning, setCatalogWarning] = useState<string>("");
  const [houseScans, setHouseScans] = useState<HouseScans | null>(null);
  const [historyFeed, setHistoryFeed] = useState<BulkHistoryFeed | null>(null);
  const [bwHistoryFeed, setBwHistoryFeed] = useState<BulkHistoryFeed | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [pvpSet, setPvpSet] = useState<HouseIndexSet | null>(null);

  const [loading, setLoading] = useState(false);
  const [lastUpdatedMs, setLastUpdatedMs] = useState<number | null>(null);
  const [marketError, setMarketError] = useState<string>("");
  const [crossLoading, setCrossLoading] = useState(false);
  const [crossError, setCrossError] = useState<string>("");
  const [recipeLoading, setRecipeLoading] = useState(false);
  const [recipeError, setRecipeError] = useState<string>("");

  const [localParsed, setLocalParsed] = useState<AuctionatorParsed | null>(null);
  const [localModified, setLocalModified] = useState<number | null>(null);
  const [localVersion, setLocalVersion] = useState<string | null>(null);
  const [companionOnline, setCompanionOnline] = useState(false);
  const [localStatus, setLocalStatus] = useState<string>(
    runningLocally
      ? "Checking local companion for EU PvP Horde Auctionator scan…"
      : "Connect the local companion on your PC to use saved Auctionator scans."
  );

  // Refs keep async callbacks 100% stable and avoid re-triggering mount effects
  const vendorsRef = useRef<VendorCatalog | null>(null);
  const sellbacksRef = useRef<SellbackCatalog | null>(null);
  const itemCatalogRef = useRef<ItemCatalog | null>(null);
  const recipeDataRef = useRef<CraftingRecipeFeed | null>(null);
  const pvpSetRef = useRef<HouseIndexSet | null>(null);
  const onlineScanRef = useRef<AuctionScan | null>(null);
  const houseScansRef = useRef<HouseScans | null>(null);
  const localVersionRef = useRef<string | null>(null);

  const { onlineScan, ahpriceOverlay } = useMemo<{
    onlineScan: AuctionScan | null;
    ahpriceOverlay: AhPriceOverlayState;
  }>(() => {
    if (!rawOnlineScan) {
      return {
        onlineScan: null,
        ahpriceOverlay: { count: 0, latestTs: null }
      };
    }
    const merged = mergeAhPriceOverlay(rawOnlineScan, ahpriceRows);
    return {
      onlineScan: merged.scan,
      ahpriceOverlay: {
        count: merged.overlayCount,
        latestTs: merged.latestOverlayTs
      }
    };
  }, [rawOnlineScan, ahpriceRows]);

  vendorsRef.current = vendors;
  sellbacksRef.current = sellbacks;
  itemCatalogRef.current = itemCatalog;
  recipeDataRef.current = recipeData;
  pvpSetRef.current = pvpSet;
  onlineScanRef.current = onlineScan;
  houseScansRef.current = houseScans;
  localVersionRef.current = localVersion;

  const checkingLocalRef = useRef(false);
  const loadingMarketRef = useRef(false);
  const ahpriceLoadingRef = useRef(false);
  const crossLoadingRef = useRef(false);
  const historyLoadingRef = useRef(false);
  const historyTsRef = useRef<number>(0);
  const recipeLoadingRef = useRef(false);
  const lastMarketAttemptRef = useRef(0);
  const marketErrorRef = useRef("");
  const housesMisalignedRef = useRef(false);

  const setSource = useCallback((next: PriceSourceKey) => {
    sourceChosenRef.current = true;
    setSourceState(next);
  }, []);

  const loadCrossHouse = useCallback(
    async (setOverride?: HouseIndexSet | null, hordeOverride?: AuctionScan | null, force = false) => {
      const targetSet = setOverride ?? pvpSetRef.current;
      const horde = hordeOverride ?? onlineScanRef.current;
      if (!targetSet || !horde || crossLoadingRef.current) return;
      if (!force && houseScansRef.current && houseScansRef.current.horde.ts === horde.ts) return;

      crossLoadingRef.current = true;
      setCrossLoading(true);
      setCrossError("");
      try {
        const [alliance, neutral] = await Promise.all(
          (["alliance", "neutral"] as const).map(faction =>
            fetchJson<AuctionScan>(
              `${API}/items?region=eu&set=${encodeURIComponent(targetSet.set)}&faction=${faction}`
            )
          )
        );
        for (const [faction, scan] of Object.entries({ alliance, horde, neutral })) {
          if (
            scan.region !== "eu" ||
            scan.set !== targetSet.set ||
            scan.faction !== faction ||
            scan.house !== targetSet.houses[faction as HouseKey]
          ) {
            throw new Error(`${faction} scan does not match EU PvP.`);
          }
        }
        const aligned = alliance.ts === horde.ts && neutral.ts === horde.ts;
        housesMisalignedRef.current = !aligned;
        if (aligned || !houseScansRef.current) {
          // Keep the last aligned 3-house snapshot during mid-hour rollovers instead of wiping Cross-House deals.
          const currentHorde =
            onlineScanRef.current && onlineScanRef.current.ts === horde.ts
              ? onlineScanRef.current
              : horde;
          setHouseScans({ alliance, horde: currentHorde, neutral });
        } else {
          setCrossError(
            "Auction houses are mid-rollover to the new hour. Keeping previous aligned 3-house prices and retrying in 2m."
          );
        }
      } catch (err) {
        housesMisalignedRef.current = true;
        setCrossError(err instanceof Error ? err.message : String(err));
      } finally {
        crossLoadingRef.current = false;
        setCrossLoading(false);
      }
    },
    []
  );

  const loadHistory = useCallback(
    async (setOverride?: HouseIndexSet | null, scanTs?: number, force = false) => {
      const targetSet = setOverride ?? pvpSetRef.current;
      const hordeId = targetSet?.houses.horde;
      const neutralId = targetSet?.houses.neutral;
      if (!hordeId || historyLoadingRef.current) return;
      if (!force && scanTs && historyTsRef.current === scanTs) return;
      historyLoadingRef.current = true;
      setHistoryLoading(true);
      try {
        const [hordeRes, bwRes] = await Promise.allSettled([
          fetchJson<BulkHistoryFeed>(`${API}/history?region=eu&house=${hordeId}`, "default"),
          neutralId
            ? fetchJson<BulkHistoryFeed>(`${API}/history?region=eu&house=${neutralId}`, "default")
            : Promise.resolve(null)
        ]);
        if (hordeRes.status === "fulfilled" && hordeRes.value && Array.isArray(hordeRes.value.days) && hordeRes.value.items) {
          setHistoryFeed(hordeRes.value);
          if (scanTs) historyTsRef.current = scanTs;
        }
        if (bwRes.status === "fulfilled" && bwRes.value && Array.isArray(bwRes.value.days) && bwRes.value.items) {
          setBwHistoryFeed(bwRes.value);
        }
      } catch {
        // Non-fatal: history enriches medians, trap detection & sparklines when available
      } finally {
        historyLoadingRef.current = false;
        setHistoryLoading(false);
      }
    },
    []
  );

  const loadRecipes = useCallback(async () => {
    if (recipeLoadingRef.current || recipeDataRef.current) return;
    recipeLoadingRef.current = true;
    setRecipeLoading(true);
    setRecipeError("");
    try {
      const data = await fetchJson<CraftingRecipeFeed>(`${API}/recipes`);
      if (!Array.isArray(data.recipes)) throw new Error("Recipe feed returned no recipe list.");
      setRecipeData(data);
    } catch (err) {
      setRecipeError(err instanceof Error ? err.message : String(err));
    } finally {
      recipeLoadingRef.current = false;
      setRecipeLoading(false);
    }
  }, []);

  const loadStaticCatalogs = useCallback(async () => {
    const tasks: Promise<void>[] = [];
    const failures: string[] = [];
    if (!vendorsRef.current) {
      tasks.push(
        fetchJson<VendorCatalog>("./vendor-items.json", "default")
          .then(data => {
            vendorsRef.current = data;
            setVendors(data);
          })
          .catch(err => {
            failures.push(`vendor-items.json (${err instanceof Error ? err.message : String(err)})`);
          })
      );
    }
    if (!sellbacksRef.current) {
      tasks.push(
        fetchJson<SellbackCatalog>("./vendor-sell-values.json", "default")
          .then(data => {
            sellbacksRef.current = data;
            setSellbacks(data);
          })
          .catch(err => {
            failures.push(`vendor-sell-values.json (${err instanceof Error ? err.message : String(err)})`);
          })
      );
    }
    if (!itemCatalogRef.current) {
      tasks.push(
        fetchJson<ItemCatalog>("./item-catalog.json", "default")
          .then(data => {
            itemCatalogRef.current = data;
            setItemCatalog(data);
          })
          .catch(err => {
            failures.push(`item-catalog.json (${err instanceof Error ? err.message : String(err)})`);
          })
      );
    }
    await Promise.all(tasks);
    if (failures.length > 0) {
      setCatalogWarning(`Static catalog load incomplete: ${failures.join("; ")}`);
    } else if (vendorsRef.current && sellbacksRef.current && itemCatalogRef.current) {
      setCatalogWarning("");
    }
  }, []);

  const loadAhPriceOverlay = useCallback(async () => {
    if (ahpriceLoadingRef.current) return;
    ahpriceLoadingRef.current = true;
    setAhpriceStatus({ state: "loading" });
    try {
      const result = await fetchAhPriceEuPvpHordeResult();
      if (result.status === "ok") {
        if (result.rows.length > 0) {
          setAhpriceRows(result.rows);
        }
        setAhpriceStatus({ state: "ok", rowCount: result.rows.length });
      } else {
        setAhpriceStatus({ state: result.status, error: result.error });
      }
    } catch (err) {
      setAhpriceStatus({
        state: "network_error",
        error: err instanceof Error ? err.message : String(err)
      });
    } finally {
      ahpriceLoadingRef.current = false;
    }
  }, []);

  const loadMarket = useCallback(
    async (forceCross = false) => {
      if (loadingMarketRef.current) return;
      loadingMarketRef.current = true;
      lastMarketAttemptRef.current = Date.now();
      setLoading(true);
      setMarketError("");
      try {
        await loadStaticCatalogs();
        const houses = await fetchJson<{ sets?: HouseIndexSet[] }>(`${API}/houses?region=eu`);
        const pvp = houses.sets?.find(s => s.ruleset === "pvp" && !s.empty);
        if (!pvp) throw new Error("EU PvP auction house is unavailable in the house index.");
        const scan = await fetchJson<AuctionScan>(
          `${API}/items?region=eu&set=${encodeURIComponent(pvp.set)}&faction=horde`
        );
        if (
          scan.region !== "eu" ||
          scan.faction !== "horde" ||
          scan.set !== pvp.set ||
          scan.house !== pvp.houses.horde
        ) {
          throw new Error("Auction feed does not match EU PvP Horde.");
        }
        setPvpSet(pvp);
        setRawOnlineScan(scan);
        clearTooltipCache();
        setLastUpdatedMs(Date.now());
        marketErrorRef.current = "";
        if (!recipeDataRef.current) void loadRecipes();
        void loadCrossHouse(pvp, scan, forceCross);
        void loadHistory(pvp, scan.ts, forceCross);
        void loadAhPriceOverlay();
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        marketErrorRef.current = msg;
        setMarketError(msg);
      } finally {
        loadingMarketRef.current = false;
        setLoading(false);
      }
    },
    [loadStaticCatalogs, loadCrossHouse, loadHistory, loadRecipes, loadAhPriceOverlay]
  );

  const companionEndpoint = useCallback(
    (path: string) => (servedByCompanion ? path : `${LOCAL_BASE}${path}`),
    [servedByCompanion]
  );

  const pollLocal = useCallback(async () => {
    if (checkingLocalRef.current) return;
    checkingLocalRef.current = true;
    try {
      const url = new URL(companionEndpoint("/api/local-scan"), location.href);
      if (localVersionRef.current) url.searchParams.set("version", localVersionRef.current);
      let response: Response;
      try {
        response = await fetch(url, { cache: "no-store" });
      } catch {
        setCompanionOnline(false);
        setLocalStatus(
          runningLocally
            ? "Local companion offline. Run `npm run companion` to auto-read Auctionator.lua."
            : "Local companion offline. Run `npm run companion` with WOW_LEDGER_ORIGIN set to this URL."
        );
        return;
      }

      if (response.status === 304) {
        setCompanionOnline(true);
        return;
      }
      if (!response.ok) {
        setCompanionOnline(false);
        setLocalStatus(
          response.status === 403
            ? "Local companion rejected origin (HTTP 403). Check WOW_LEDGER_ORIGIN."
            : `Local companion error (HTTP ${response.status}).`
        );
        return;
      }

      let payload: LocalScanPayload;
      try {
        payload = (await response.json()) as LocalScanPayload;
      } catch {
        setCompanionOnline(false);
        setLocalStatus("Local companion returned invalid JSON.");
        return;
      }

      setCompanionOnline(true);
      if (!payload.available || !payload.prices || payload.latestDay == null || !payload.fileModified) {
        setLocalParsed(null);
        setLocalModified(null);
        setLocalVersion(null);
        setLocalStatus(payload.reason || "No PvP Horde Auctionator scan found.");
        return;
      }
      const parsed: AuctionatorParsed = {
        latestDay: payload.latestDay,
        latestCount: payload.latestCount ?? payload.prices.length,
        chunks: payload.chunks ?? 1,
        prices: new Map(payload.prices)
      };
      setLocalParsed(parsed);
      setLocalModified(payload.fileModified);
      setLocalVersion(payload.version ?? null);
      setLastUpdatedMs(Date.now());
      const sources = (payload as LocalScanPayload & { sources?: string[] }).sources;
      const sourceSuffix = sources && sources.length > 0 ? ` · ${sources.join("+")}` : "";
      setLocalStatus(
        `${parsed.latestCount.toLocaleString()} prices${sourceSuffix} · observed ${localObservationDate(parsed.latestDay).toLocaleDateString()} · file saved ${new Date(payload.fileModified).toLocaleTimeString()}`
      );
      if (!sourceChosenRef.current && servedByCompanion) {
        setSourceState("local");
      }
    } finally {
      checkingLocalRef.current = false;
    }
  }, [companionEndpoint, runningLocally, servedByCompanion]);

  // Initial load + snapshot-anchored 1-hour auto-refresh + tab wake-up check
  useEffect(() => {
    void loadMarket();
    void loadRecipes();
    if (runningLocally) void pollLocal();

    const maybeRefresh = () => {
      if (document.hidden) return;
      const decision = evaluateMarketRefresh({
        nowMs: Date.now(),
        lastAttemptMs: lastMarketAttemptRef.current,
        snapshotTsSec: onlineScanRef.current?.ts ?? null,
        hadError: Boolean(marketErrorRef.current),
        housesMisaligned: housesMisalignedRef.current
      });
      if (decision.due) {
        void loadMarket(true);
      }
    };

    const tick = setInterval(maybeRefresh, 30_000);
    const onVisible = () => {
      if (!document.hidden) {
        maybeRefresh();
        if (servedByCompanion || sourceRef.current === "local") void pollLocal();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      clearInterval(tick);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [loadMarket, loadRecipes, pollLocal, runningLocally, servedByCompanion]);

  // Open SSE push stream only once companion is verified online
  useEffect(() => {
    if (!companionOnline) return;
    let sse: EventSource | null = null;
    try {
      sse = new EventSource(companionEndpoint("/api/events"));
      sse.addEventListener("scan", () => {
        void pollLocal();
      });
    } catch {
      // Fallback to interval polling below.
    }
    return () => {
      sse?.close();
    };
  }, [companionOnline, companionEndpoint, pollLocal]);

  // Keep houseScans.horde aligned when ahprice overlay updates onlineScan
  useEffect(() => {
    if (!onlineScan) return;
    setHouseScans(prev => {
      if (!prev) return prev;
      if (prev.horde === onlineScan || prev.horde.ts !== onlineScan.ts) return prev;
      return { ...prev, horde: onlineScan };
    });
  }, [onlineScan]);

  // Periodic local scan poll when user selects local source or runs from companion
  useEffect(() => {
    if (!servedByCompanion && source !== "local") return;
    const interval = setInterval(() => {
      if (!document.hidden) void pollLocal();
    }, 10_000);
    return () => clearInterval(interval);
  }, [servedByCompanion, source, pollLocal]);

  const localScan = useMemo(
    () => (localParsed && localModified ? auctionatorToScan(localParsed, onlineScan, localModified) : null),
    [localParsed, onlineScan, localModified]
  );

  const activeScan = source === "local" ? localScan : onlineScan;

  const historyMap = useMemo(() => buildHistoryMap(historyFeed), [historyFeed]);
  const bwHistoryMap = useMemo(() => buildHistoryMap(bwHistoryFeed), [bwHistoryFeed]);

  const houseFloors = useMemo(() => {
    const latestHorde = activeScan ?? onlineScan;
    const scans: Partial<Record<HouseKey, AuctionScan>> = {
      ...(houseScans || {}),
      ...(latestHorde ? { horde: latestHorde } : {})
    };
    const plain = new Map<number, Partial<Record<HouseKey, number>>>();
    const variantFallback = new Map<number, Partial<Record<HouseKey, number>>>();
    for (const [house, scan] of Object.entries(scans) as [HouseKey, AuctionScan | undefined][]) {
      if (!scan) continue;
      const idx = Object.fromEntries(scan.fields.map((f, i) => [f, i]));
      for (const row of scan.rows) {
        const id = Number(row[idx.id]);
        const floor = Number(row[idx.minp]);
        if (!Number.isSafeInteger(id) || id <= 0 || !Number.isSafeInteger(floor) || floor <= 0) continue;
        const isVariant = Boolean(row[idx.bkey] || row[idx.sfx]);
        const target = isVariant ? variantFallback : plain;
        const cur = target.get(id) || {};
        cur[house] = Math.min(cur[house] ?? Infinity, floor);
        target.set(id, cur);
      }
    }
    // Prefer exact plain item floor, falling back to cheapest suffix variant if no plain entry exists
    for (const [id, vFloors] of variantFallback) {
      const cur = plain.get(id) || {};
      for (const h of ["horde", "alliance", "neutral"] as HouseKey[]) {
        if (cur[h] === undefined && vFloors[h] !== undefined) {
          cur[h] = vFloors[h];
        }
      }
      plain.set(id, cur);
    }
    return plain;
  }, [houseScans, activeScan, onlineScan]);

  const opportunities = useMemo(() => {
    if (!activeScan || !vendors) return [];
    try {
      return buildOpportunities(activeScan, vendors, { honoredDiscount, sellbacks, historyMap, houseFloors });
    } catch {
      return [];
    }
  }, [activeScan, vendors, honoredDiscount, sellbacks, historyMap, houseFloors]);

  const firstAidBooks = useMemo(() => {
    if (!activeScan || !vendors) return [];
    return buildFirstAidBooks(activeScan, vendors, { honoredDiscount, historyMap, houseFloors });
  }, [activeScan, vendors, honoredDiscount, historyMap, houseFloors]);

  const reverseOpportunities = useMemo(() => {
    if (!activeScan || !sellbacks) return [];
    try {
      return buildReverseOpportunities(activeScan, sellbacks);
    } catch {
      return [];
    }
  }, [activeScan, sellbacks]);

  const bwReverseOpportunities = useMemo(() => {
    const neutral = houseScans?.neutral;
    if (!neutral || !sellbacks) return [];
    try {
      return buildReverseOpportunities(neutral, sellbacks);
    } catch {
      return [];
    }
  }, [houseScans?.neutral, sellbacks]);

  const { crossHouseDeals, crossHouseAlignError } = useMemo(() => {
    if (!houseScans) return { crossHouseDeals: [], crossHouseAlignError: crossError };
    try {
      return {
        crossHouseDeals: buildCrossHouseDeals(houseScans, { historyMap, bwHistoryMap, sellbacks }),
        crossHouseAlignError: crossError
      };
    } catch (err) {
      return {
        crossHouseDeals: [],
        crossHouseAlignError: err instanceof Error ? err.message : String(err)
      };
    }
  }, [houseScans, crossError, historyMap, bwHistoryMap, sellbacks]);

  const lookupItems = useMemo(() => {
    const horde = activeScan ?? onlineScan;
    const alliance = houseScans?.alliance ?? null;
    const neutral = houseScans?.neutral ?? null;
    return buildItemLookup({ horde, alliance, neutral }, localParsed, itemCatalog);
  }, [activeScan, onlineScan, houseScans, localParsed, itemCatalog]);

  const bwMetaMap = useMemo(
    () => buildBwMetaMap(houseScans, bwHistoryMap, houseFloors),
    [houseScans, bwHistoryMap, houseFloors]
  );

  const loadAuctionatorFile = useCallback(async (file: File) => {
    try {
      const buf = await file.arrayBuffer();
      const parsed = parseAuctionator(buf);
      const modified = file.lastModified || Date.now();
      setLocalParsed(parsed);
      setLocalModified(modified);
      setLocalVersion(`file:${file.name}:${modified}`);
      setLocalStatus(
        `Loaded ${parsed.latestCount.toLocaleString()} live PvP Horde prices from ${file.name} (${new Date(modified).toLocaleTimeString()}).`
      );
      sourceChosenRef.current = true;
      setSourceState("local");
      return { ok: true as const, count: parsed.latestCount };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setLocalStatus(`Could not parse ${file.name}: ${msg}`);
      return { ok: false as const, error: msg };
    }
  }, []);

  return {
    runningLocally,
    source,
    setSource,
    vendors,
    sellbacks,
    itemCatalog,
    recipeData,
    onlineScan,
    ahpriceOverlay,
    ahpriceStatus,
    catalogWarning,
    localScan,
    activeScan,
    houseScans,
    hordeHouseId: pvpSet?.houses.horde ?? 113,
    bwHouseId: pvpSet?.houses.neutral ?? 116,
    historyMap,
    bwHistoryMap,
    historyLoading,
    loading,
    lastUpdatedMs,
    marketError,
    crossLoading,
    crossError: crossHouseAlignError,
    recipeLoading,
    recipeError,
    localParsed,
    localModified,
    companionOnline,
    localStatus,
    opportunities,
    firstAidBooks,
    reverseOpportunities,
    bwReverseOpportunities,
    crossHouseDeals,
    lookupItems,
    houseFloors,
    bwMetaMap,
    loadMarket,
    loadCrossHouse,
    loadRecipes,
    pollLocal,
    loadAuctionatorFile
  };
}
