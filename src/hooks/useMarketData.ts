import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { auctionatorToScan } from "../domain/auctionator.ts";
import { buildCrossHouseDeals } from "../domain/crossHouse.ts";
import { buildItemLookup } from "../domain/lookup.ts";
import { localObservationDate } from "../domain/money.ts";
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

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} from ${new URL(url, location.href).hostname}`);
  }
  return response.json() as Promise<T>;
}

export function useMarketData(honoredDiscount: boolean) {
  const runningLocally =
    typeof window !== "undefined" &&
    (location.hostname === "127.0.0.1" || location.hostname === "localhost");

  const [source, setSourceState] = useState<PriceSourceKey>("api");
  const sourceChosenRef = useRef(false);

  const [vendors, setVendors] = useState<VendorCatalog | null>(null);
  const [sellbacks, setSellbacks] = useState<SellbackCatalog | null>(null);
  const [itemCatalog, setItemCatalog] = useState<ItemCatalog | null>(null);
  const [recipeData, setRecipeData] = useState<CraftingRecipeFeed | null>(null);

  const [onlineScan, setOnlineScan] = useState<AuctionScan | null>(null);
  const [houseScans, setHouseScans] = useState<HouseScans | null>(null);
  const [pvpSet, setPvpSet] = useState<HouseIndexSet | null>(null);

  const [loading, setLoading] = useState(false);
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

  const localVersionRef = useRef<string | null>(null);
  localVersionRef.current = localVersion;
  const checkingLocalRef = useRef(false);
  const loadingMarketRef = useRef(false);
  const crossLoadingRef = useRef(false);
  const recipeLoadingRef = useRef(false);
  const lastMarketAttemptRef = useRef(0);

  const setSource = useCallback((next: PriceSourceKey) => {
    sourceChosenRef.current = true;
    setSourceState(next);
  }, []);

  const loadCrossHouse = useCallback(
    async (setOverride?: HouseIndexSet | null, hordeOverride?: AuctionScan | null, force = false) => {
      const targetSet = setOverride ?? pvpSet;
      const horde = hordeOverride ?? onlineScan;
      if (!targetSet || !horde || crossLoadingRef.current) return;
      if (!force && houseScans && houseScans.horde.ts === horde.ts) return;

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
        setHouseScans({ alliance, horde, neutral });
      } catch (err) {
        setCrossError(err instanceof Error ? err.message : String(err));
      } finally {
        crossLoadingRef.current = false;
        setCrossLoading(false);
      }
    },
    [pvpSet, onlineScan, houseScans]
  );

  const loadRecipes = useCallback(async () => {
    if (recipeLoadingRef.current || recipeData) return;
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
  }, [recipeData]);

  const loadStaticCatalogs = useCallback(async () => {
    const tasks: Promise<void>[] = [];
    if (!vendors) {
      tasks.push(
        fetchJson<VendorCatalog>("/vendor-items.json")
          .then(setVendors)
          .catch(() => {})
      );
    }
    if (!sellbacks) {
      tasks.push(
        fetchJson<SellbackCatalog>("/vendor-sell-values.json")
          .then(setSellbacks)
          .catch(() => {})
      );
    }
    if (!itemCatalog) {
      tasks.push(
        fetchJson<ItemCatalog>("/item-catalog.json")
          .then(setItemCatalog)
          .catch(() => {})
      );
    }
    await Promise.all(tasks);
  }, [vendors, sellbacks, itemCatalog]);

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
        setOnlineScan(scan);
        void loadCrossHouse(pvp, scan, forceCross);
      } catch (err) {
        setMarketError(err instanceof Error ? err.message : String(err));
      } finally {
        loadingMarketRef.current = false;
        setLoading(false);
      }
    },
    [loadStaticCatalogs, loadCrossHouse]
  );

  const pollLocal = useCallback(async () => {
    if (checkingLocalRef.current) return;
    checkingLocalRef.current = true;
    try {
      const endpoint = runningLocally ? "/api/local-scan" : `${LOCAL_BASE}/api/local-scan`;
      const url = new URL(endpoint, location.href);
      if (localVersionRef.current) url.searchParams.set("version", localVersionRef.current);
      const response = await fetch(url, { cache: "no-store" });
      if (response.status === 304) {
        setCompanionOnline(true);
        return;
      }
      if (!response.ok) throw new Error(`Local companion returned ${response.status}`);
      const payload = (await response.json()) as LocalScanPayload;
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
      setLocalStatus(
        `${parsed.latestCount.toLocaleString()} prices · observed ${localObservationDate(parsed.latestDay).toLocaleDateString()} · file saved ${new Date(payload.fileModified).toLocaleTimeString()}`
      );
      if (!sourceChosenRef.current && runningLocally) {
        setSourceState("local");
      }
    } catch {
      setCompanionOnline(false);
      setLocalStatus(
        runningLocally
          ? "Local companion offline. Run `npm run companion` to auto-read Auctionator.lua."
          : "Local companion offline. Run `npm run companion` with WOW_LEDGER_ORIGIN set to this URL."
      );
    } finally {
      checkingLocalRef.current = false;
    }
  }, [runningLocally]);

  // Initial load + hourly online refresh
  useEffect(() => {
    void loadMarket();
    void loadRecipes();
    if (runningLocally) void pollLocal();

    const hourly = setInterval(() => {
      if (!document.hidden && Date.now() - lastMarketAttemptRef.current >= 55 * 60 * 1000) {
        void loadMarket(true);
      }
    }, 60_000);
    return () => clearInterval(hourly);
  }, [loadMarket, loadRecipes, pollLocal, runningLocally]);

  // Local companion SSE + fallback polling when local mode active or running locally
  useEffect(() => {
    if (!runningLocally && source !== "local") return;
    void pollLocal();

    let sse: EventSource | null = null;
    try {
      const sseUrl = runningLocally ? "/api/events" : `${LOCAL_BASE}/api/events`;
      sse = new EventSource(sseUrl);
      sse.addEventListener("scan", () => {
        void pollLocal();
      });
    } catch {
      // Fallback to interval polling below.
    }

    const interval = setInterval(() => {
      if (!document.hidden) void pollLocal();
    }, 10_000);

    return () => {
      sse?.close();
      clearInterval(interval);
    };
  }, [runningLocally, source, pollLocal]);

  const localScan = useMemo(
    () => (localParsed && localModified ? auctionatorToScan(localParsed, onlineScan, localModified) : null),
    [localParsed, onlineScan, localModified]
  );

  const activeScan = source === "local" ? localScan : onlineScan;

  const opportunities = useMemo(() => {
    if (!activeScan || !vendors) return [];
    try {
      return buildOpportunities(activeScan, vendors, { honoredDiscount });
    } catch {
      return [];
    }
  }, [activeScan, vendors, honoredDiscount]);

  const firstAidBooks = useMemo(() => {
    if (!activeScan || !vendors) return [];
    return buildFirstAidBooks(activeScan, vendors, { honoredDiscount });
  }, [activeScan, vendors, honoredDiscount]);

  const reverseOpportunities = useMemo(() => {
    if (!activeScan || !sellbacks) return [];
    try {
      return buildReverseOpportunities(activeScan, sellbacks);
    } catch {
      return [];
    }
  }, [activeScan, sellbacks]);

  const crossHouseDeals = useMemo(() => {
    if (!houseScans) return [];
    try {
      return buildCrossHouseDeals(houseScans);
    } catch {
      return [];
    }
  }, [houseScans]);

  const crossHouseAlignError = useMemo(() => {
    if (!houseScans) return crossError;
    try {
      buildCrossHouseDeals(houseScans);
      return crossError;
    } catch (err) {
      return err instanceof Error ? err.message : String(err);
    }
  }, [houseScans, crossError]);

  const lookupItems = useMemo(() => {
    const alliance = houseScans?.horde === onlineScan ? houseScans.alliance : null;
    const neutral = houseScans?.horde === onlineScan ? houseScans.neutral : null;
    return buildItemLookup({ horde: onlineScan, alliance, neutral }, localParsed, itemCatalog);
  }, [onlineScan, houseScans, localParsed, itemCatalog]);

  const houseFloors = useMemo(() => {
    const scans: Partial<Record<HouseKey, AuctionScan>> = houseScans || (onlineScan ? { horde: onlineScan } : {});
    const map = new Map<number, Partial<Record<HouseKey, number>>>();
    for (const [house, scan] of Object.entries(scans) as [HouseKey, AuctionScan | undefined][]) {
      if (!scan) continue;
      const idx = Object.fromEntries(scan.fields.map((f, i) => [f, i]));
      for (const row of scan.rows) {
        if (row[idx.bkey] || row[idx.sfx]) continue;
        const id = Number(row[idx.id]);
        const floor = Number(row[idx.minp]);
        if (!Number.isSafeInteger(id) || id <= 0 || !Number.isSafeInteger(floor) || floor <= 0) continue;
        const cur = map.get(id) || {};
        cur[house] = Math.min(cur[house] ?? Infinity, floor);
        map.set(id, cur);
      }
    }
    return map;
  }, [houseScans, onlineScan]);

  return {
    runningLocally,
    source,
    setSource,
    vendors,
    sellbacks,
    itemCatalog,
    recipeData,
    onlineScan,
    localScan,
    activeScan,
    houseScans,
    loading,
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
    crossHouseDeals,
    lookupItems,
    houseFloors,
    loadMarket,
    loadCrossHouse,
    loadRecipes,
    pollLocal
  };
}
