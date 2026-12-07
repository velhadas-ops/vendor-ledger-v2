import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeftRight,
  Bell,
  BellRing,
  BookOpen,
  CalendarClock,
  Crosshair,
  Hammer,
  Menu,
  Radio,
  RefreshCw,
  Search,
  Upload,
  X,
  Zap
} from "lucide-react";
import { buildCraftingDeals, CRAFTING_PROFESSIONS } from "./domain/crafting.ts";
import { filterCrossHouseDeals } from "./domain/crossHouse.ts";
import {
  buildCraftDisenchantShuffles,
  buildDisenchantSnipes,
  extractDeMatPrices,
  listKeyDeMatPrices
} from "./domain/disenchant.ts";
import { buildDarkmoonMarketReport } from "./domain/events.ts";
import { buildHistoricalDipDeals } from "./domain/history.ts";
import { evaluatePriceAlerts } from "./domain/priceAlerts.ts";
import { buildRareVendorSpawns } from "./domain/rareVendors.ts";
import { formatSnapshotFreshness } from "./domain/refreshSchedule.ts";
import { buildMarketSeasonality } from "./domain/sellTiming.ts";
import { buildSessionQueue } from "./domain/sessionQueue.ts";
import { buildSniperDeals, filterSniperDeals } from "./domain/sniper.ts";
import { summarizeTradeLedger } from "./domain/tradeLedger.ts";
import { CommandPalette, type ViewId } from "./components/CommandPalette.tsx";
import { CompanionModal } from "./components/CompanionModal.tsx";
import { ItemTooltipLayer } from "./components/ItemTooltipLayer.tsx";
import { DESK_ICONS, HOUSE_ICONS, WowIcon } from "./components/WowIcon.tsx";
import { useMarketData } from "./hooks/useMarketData.ts";
import { useTraderPrefs } from "./hooks/useTraderPrefs.ts";
import type { MarketSubTab, VendorSubMode } from "./views/MarketHubView.tsx";
import type { LedgerSubTab } from "./views/MyLedgerView.tsx";
import { SessionQueueView } from "./views/SessionQueueView.tsx";

const CraftingView = lazy(() =>
  import("./views/CraftingView.tsx").then(m => ({ default: m.CraftingView }))
);
const MarketHubView = lazy(() =>
  import("./views/MarketHubView.tsx").then(m => ({ default: m.MarketHubView }))
);
const SniperView = lazy(() =>
  import("./views/SniperView.tsx").then(m => ({ default: m.SniperView }))
);
const MyLedgerView = lazy(() =>
  import("./views/MyLedgerView.tsx").then(m => ({ default: m.MyLedgerView }))
);

interface RouteTarget {
  view: ViewId;
  marketSub?: MarketSubTab;
  vendorMode?: VendorSubMode;
  ledgerSub?: LedgerSubTab;
}

const HASH_ROUTES: Record<string, RouteTarget> = {
  "#session": { view: "session" },
  "#gold-goal": { view: "session" },
  "#crafting": { view: "crafting" },
  "#market": { view: "market", marketSub: "bw" },
  "#cross-house": { view: "market", marketSub: "bw" },
  "#events": { view: "market", marketSub: "events" },
  "#trade-now": { view: "market", marketSub: "vendors", vendorMode: "fast" },
  "#opportunities": { view: "market", marketSub: "vendors", vendorMode: "all" },
  "#reverse-flips": { view: "market", marketSub: "vendors", vendorMode: "reverse" },
  "#sell-timing": { view: "market", marketSub: "timing" },
  "#sniper": { view: "sniper" },
  "#ledger": { view: "ledger", ledgerSub: "pnl" },
  "#item-lookup": { view: "ledger", ledgerSub: "lookup" },
  "#watchlist": { view: "ledger", ledgerSub: "watchlist" }
};

const VIEW_TO_HASH: Record<ViewId, string> = {
  session: "#session",
  crafting: "#crafting",
  market: "#market",
  sniper: "#sniper",
  ledger: "#ledger"
};

function resolveInitialRoute(): RouteTarget {
  if (typeof window === "undefined") return { view: "session" };
  return HASH_ROUTES[location.hash] || { view: "session" };
}

export function App() {
  const {
    prefs,
    watchlistSet,
    ignoredSet,
    toggleHonored,
    toggleVendorReagents,
    toggleHideSpikes,
    toggleHideAllianceVendors,
    toggleWatchlist,
    toggleIgnored,
    clearIgnored,
    setProfessionSkill,
    setPriceAlert,
    setRareVendorCheck,
    setSessionBudgetGold,
    toggleUseBlackwater,
    addLedgerTrade,
    markLedgerTradeSold,
    deleteLedgerTrade,
    importLedgerTrades
  } = useTraderPrefs();

  const market = useMarketData(prefs.honoredDiscount);

  const initRoute = resolveInitialRoute();
  const [view, setView] = useState<ViewId>(initRoute.view);
  const [marketSub, setMarketSub] = useState<MarketSubTab>(initRoute.marketSub ?? "bw");
  const [vendorMode, setVendorMode] = useState<VendorSubMode>(initRoute.vendorMode ?? "fast");
  const [ledgerSub, setLedgerSub] = useState<LedgerSubTab>(initRoute.ledgerSub ?? "pnl");
  const [includeHourlySnipes, setIncludeHourlySnipes] = useState(false);

  const [lookupQuery, setLookupQuery] = useState("");
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [companionModalOpen, setCompanionModalOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const sidebarFileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  const selectView = (
    next: ViewId,
    opts?: { marketSub?: MarketSubTab; vendorMode?: VendorSubMode; ledgerSub?: LedgerSubTab }
  ) => {
    setView(next);
    if (opts?.marketSub) setMarketSub(opts.marketSub);
    if (opts?.vendorMode) setVendorMode(opts.vendorMode);
    if (opts?.ledgerSub) setLedgerSub(opts.ledgerSub);
    setMobileNavOpen(false);
    const hash = VIEW_TO_HASH[next];
    if (location.hash !== hash) history.replaceState(null, "", hash);
  };

  useEffect(() => {
    const onHash = () => {
      const mapped = HASH_ROUTES[location.hash];
      if (!mapped) return;
      setView(mapped.view);
      if (mapped.marketSub) setMarketSub(mapped.marketSub);
      if (mapped.vendorMode) setVendorMode(mapped.vendorMode);
      if (mapped.ledgerSub) setLedgerSub(mapped.ledgerSub);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen(open => !open);
        return;
      }
      if (
        e.key === "/" &&
        !paletteOpen &&
        !(
          e.target instanceof HTMLInputElement ||
          e.target instanceof HTMLTextAreaElement ||
          e.target instanceof HTMLSelectElement
        )
      ) {
        e.preventDefault();
        setPaletteOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [paletteOpen]);

  const hordeCraftingDeals = useMemo(() => {
    if (!market.recipeData) return [];
    try {
      return buildCraftingDeals(market.recipeData, market.activeScan ?? market.onlineScan, "horde", {
        itemCatalog: market.itemCatalog,
        vendors: market.vendors,
        sellbacks: market.sellbacks,
        historyMap: market.historyMap,
        honoredDiscount: prefs.honoredDiscount,
        useVendorReagents: prefs.useVendorReagents
      });
    } catch {
      return [];
    }
  }, [
    market.recipeData,
    market.activeScan,
    market.onlineScan,
    market.itemCatalog,
    market.vendors,
    market.sellbacks,
    market.historyMap,
    prefs.honoredDiscount,
    prefs.useVendorReagents
  ]);

  const realisticCrossHouseCount = useMemo(
    () =>
      filterCrossHouseDeals(market.crossHouseDeals, {
        minProfit: 1,
        minDaily: 2,
        minRoi: 15,
        ignoredIds: ignoredSet
      }).length,
    [market.crossHouseDeals, ignoredSet]
  );

  const evaluatedAlerts = useMemo(() => {
    if (!Object.keys(prefs.priceAlerts).length || !market.lookupItems.length) return [];
    const byId = new Map(
      market.lookupItems.filter(i => !i.bkey && !i.sfx).map(i => [i.id, i])
    );
    return evaluatePriceAlerts(prefs.priceAlerts, byId);
  }, [prefs.priceAlerts, market.lookupItems]);

  const triggeredAlerts = useMemo(
    () => evaluatedAlerts.filter(a => a.triggered),
    [evaluatedAlerts]
  );
  const armedAlertCount = Object.keys(prefs.priceAlerts).length;

  const sniperDeals = useMemo(
    () =>
      buildSniperDeals(
        market.activeScan ?? market.onlineScan,
        market.houseScans,
        market.historyMap,
        market.sellbacks
      ),
    [market.activeScan, market.onlineScan, market.houseScans, market.historyMap, market.sellbacks]
  );

  const deMatPrices = useMemo(
    () => extractDeMatPrices(market.activeScan ?? market.onlineScan, market.historyMap),
    [market.activeScan, market.onlineScan, market.historyMap]
  );
  const deKeyMatPrices = useMemo(() => listKeyDeMatPrices(deMatPrices), [deMatPrices]);

  const disenchantSnipes = useMemo(
    () => buildDisenchantSnipes(market.activeScan ?? market.onlineScan, deMatPrices, market.houseScans, "horde"),
    [market.activeScan, market.onlineScan, deMatPrices, market.houseScans]
  );

  const bwDisenchantSnipes = useMemo(
    () => buildDisenchantSnipes(market.houseScans?.neutral, deMatPrices, market.houseScans, "neutral"),
    [market.houseScans, deMatPrices]
  );

  const craftDeShuffles = useMemo(
    () =>
      buildCraftDisenchantShuffles(market.recipeData, market.activeScan ?? market.onlineScan, {
        itemCatalog: market.itemCatalog,
        vendors: market.vendors,
        honoredDiscount: prefs.honoredDiscount,
        useVendorReagents: prefs.useVendorReagents,
        matPrices: deMatPrices,
        houseScans: market.houseScans
      }),
    [
      market.recipeData,
      market.activeScan,
      market.onlineScan,
      market.itemCatalog,
      market.vendors,
      prefs.honoredDiscount,
      prefs.useVendorReagents,
      deMatPrices,
      market.houseScans
    ]
  );

  const rareVendorSpawns = useMemo(
    () =>
      buildRareVendorSpawns(market.activeScan ?? market.onlineScan, {
        honoredDiscount: prefs.honoredDiscount
      }),
    [market.activeScan, market.onlineScan, prefs.honoredDiscount]
  );

  const darkmoonReport = useMemo(
    () =>
      buildDarkmoonMarketReport(market.activeScan ?? market.onlineScan, {
        historyMap: market.historyMap,
        houseFloors: market.houseFloors
      }),
    [market.activeScan, market.onlineScan, market.historyMap, market.houseFloors]
  );

  const historicalDips = useMemo(
    () =>
      buildHistoricalDipDeals(
        market.activeScan ?? market.onlineScan,
        market.historyMap,
        market.houseFloors,
        market.vendors
      ),
    [market.activeScan, market.onlineScan, market.historyMap, market.houseFloors, market.vendors]
  );

  const seasonalityReport = useMemo(
    () =>
      buildMarketSeasonality(
        market.activeScan ?? market.onlineScan,
        market.historyMap,
        market.houseFloors
      ),
    [market.activeScan, market.onlineScan, market.historyMap, market.houseFloors]
  );

  const ledgerSummary = useMemo(
    () => summarizeTradeLedger(prefs.tradeLedger, nowMs),
    [prefs.tradeLedger, nowMs]
  );

  const sessionQueue = useMemo(
    () =>
      buildSessionQueue(
        {
          craftingDeals: hordeCraftingDeals,
          crossHouseDeals: market.crossHouseDeals,
          opportunities: market.opportunities,
          darkmoonReport,
          historicalDips,
          sniperDeals,
          reverseOpportunities: market.reverseOpportunities,
          historyMap: market.historyMap,
          houseFloors: market.houseFloors
        },
        {
          budgetGold: Number(prefs.sessionBudgetGold) || 250,
          useBlackwater: prefs.useBlackwater,
          myProfessions: prefs.myProfessions,
          isLocalLiveScan: market.source === "local",
          includeHourlySnipes,
          hideAllianceVendors: prefs.hideAllianceVendors,
          ignoredIds: ignoredSet,
          ledgerStats: ledgerSummary.itemStats,
          nowMs
        }
      ),
    [
      hordeCraftingDeals,
      market.crossHouseDeals,
      market.opportunities,
      darkmoonReport,
      historicalDips,
      sniperDeals,
      market.reverseOpportunities,
      market.historyMap,
      market.houseFloors,
      prefs.sessionBudgetGold,
      prefs.useBlackwater,
      prefs.myProfessions,
      market.source,
      includeHourlySnipes,
      prefs.hideAllianceVendors,
      ignoredSet,
      ledgerSummary.itemStats,
      nowMs
    ]
  );

  const hotSniperCount = useMemo(
    () =>
      filterSniperDeals(sniperDeals, {
        hotOnly: true,
        minProfitGold: "2",
        minDiscountPct: "18",
        minSaleRatePct: "20",
        ignoredIds: ignoredSet
      }).length,
    [sniperDeals, ignoredSet]
  );

  const freshness = useMemo(() => {
    if (market.source === "local") {
      return {
        label: market.localModified
          ? `Live Scan · ${new Date(market.localModified).toLocaleTimeString()}`
          : "Waiting for local scan",
        detail: market.localStatus,
        stale: !market.localParsed
      };
    }
    if (!market.onlineScan) {
      return {
        label: market.loading ? "Connecting…" : "No snapshot",
        detail: "Connecting to Umbral Market EU PvP Horde feed",
        stale: false
      };
    }
    return formatSnapshotFreshness(market.onlineScan.ts, nowMs);
  }, [
    market.source,
    market.localModified,
    market.localStatus,
    market.localParsed,
    market.onlineScan,
    market.loading,
    nowMs
  ]);

  // Consolidated 5-desk navigation (cut from 11 fragmented desks)
  const navItems: {
    id: ViewId;
    label: string;
    sub: string;
    count?: number | string;
    icon: React.ComponentType<{ className?: string }>;
    highlight?: boolean;
  }[] = [
    {
      id: "session",
      label: "Run Session",
      sub: "Top 12 plays + 1-click list",
      count: sessionQueue.plays.length || undefined,
      icon: Zap,
      highlight: true
    },
    {
      id: "crafting",
      label: "Crafting",
      sub: "9 professions · vendor mats",
      count: market.recipeData?.recipes.filter(r => r.profession in CRAFTING_PROFESSIONS).length,
      icon: Hammer
    },
    {
      id: "market",
      label: "Market & Arb",
      sub: "BW Arb · DMF · Vendors · Timing",
      count: realisticCrossHouseCount || undefined,
      icon: ArrowLeftRight
    },
    {
      id: "sniper",
      label: "Live Sniper",
      sub: "BoE · DE · 14d Dips · Rares",
      count: hotSniperCount || undefined,
      icon: Crosshair
    },
    {
      id: "ledger",
      label: "My Ledger",
      sub: "Gold/hr · Lookup · Watchlist",
      count: ledgerSummary.openCount || prefs.watchlistIds.length || undefined,
      icon: BookOpen
    }
  ];

  const handleGlobalSearch = (q: string) => {
    setLookupQuery(q);
    selectView("ledger", { ledgerSub: "lookup" });
  };

  return (
    <div className="min-h-dvh flex flex-col">
      {/* Top Global Rail */}
      <header className="vl-rail sticky top-0 z-40 px-3 sm:px-5">
        <div className="max-w-[1680px] mx-auto min-h-[58px] py-2 flex flex-wrap xl:flex-nowrap items-center justify-between gap-2.5">
          {/* Brand Lockup */}
          <div className="flex items-center gap-3.5 shrink-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(o => !o)}
              className="lg:hidden p-1.5 rounded-[7px] fv-btn-ghost cursor-pointer"
              aria-label="Toggle navigation menu"
            >
              {mobileNavOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => selectView("session")}
              className="flex items-center gap-2.5 text-left cursor-pointer group"
            >
              <span className="vl-seal-badge w-[34px] h-[34px] rounded-[9px] grid place-items-center shrink-0">
                <svg viewBox="0 0 24 24" className="w-[18px] h-[18px]" fill="none" aria-hidden="true">
                  <path
                    d="M4.5 17.5L19.5 6.5M6.2 7.2L17.8 17.2"
                    stroke="#f3cf7b"
                    strokeWidth="2.1"
                    strokeLinecap="round"
                  />
                  <circle cx="12" cy="12" r="2.7" fill="#f3cf7b" stroke="#22170a" strokeWidth="1" />
                </svg>
              </span>
              <span className="leading-none">
                <span className="block font-display text-[17.5px] font-bold tracking-[0.06em] vl-gold-title leading-none">
                  VENDOR LEDGER
                </span>
                <span className="hidden sm:block text-[10px] tracking-[0.14em] uppercase text-[#a59a84] mt-1">
                  EU PVP HORDE · GOLD DESK
                </span>
              </span>
            </button>
          </div>

          {/* Spacious 5-Desk Center Pill Dock */}
          <nav
            aria-label="Primary trading desks"
            className="vl-rail-dock order-3 xl:order-2 w-full xl:w-auto flex items-center gap-1 p-[3px] overflow-x-auto xl:overflow-visible xl:shrink-0"
          >
            {navItems.map(item => {
              const Icon = item.icon;
              const active = view === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectView(item.id)}
                  aria-current={active ? "page" : undefined}
                  className={`vl-rail-tab h-[32px] px-3 inline-flex items-center gap-1.5 text-[11.5px] font-bold whitespace-nowrap shrink-0 cursor-pointer ${
                    active ? "vl-rail-tab-active" : ""
                  }`}
                >
                  <Icon className="vl-tab-icon w-[13.5px] h-[13.5px] shrink-0" />
                  <span>{item.label}</span>
                  {item.id === "session" && sessionQueue.plays.length > 0 && (
                    <span className="px-1.5 py-[1px] rounded-full text-[9.5px] font-bold bg-[#f3c95f]/20 text-[#ffdf8e] border border-[#f3c95f]/40 tabular leading-none">
                      {sessionQueue.plays.length}
                    </span>
                  )}
                  {item.id === "sniper" && hotSniperCount > 0 && (
                    <span className="px-1.5 py-[1px] rounded-full text-[9.5px] font-bold bg-[#7fd693]/20 text-[#9ee0ad] border border-[#7fd693]/40 tabular leading-none">
                      {hotSniperCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right Status + Alerts + Refresh */}
          <div className="order-2 xl:order-3 flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => selectView("ledger", { ledgerSub: "watchlist" })}
              title={
                triggeredAlerts.length > 0
                  ? `Triggered alerts: ${triggeredAlerts.map(a => a.itemName).join(", ")}`
                  : armedAlertCount > 0
                    ? `${armedAlertCount} price alerts armed — click to manage`
                    : "Watchlist & price alerts"
              }
              aria-label="Open Watchlist & Alerts"
              className={`inline-flex items-center gap-1.5 px-2 h-8 rounded-[7px] text-[11px] font-bold border cursor-pointer transition-colors ${
                triggeredAlerts.length > 0
                  ? "bg-[#8fd494]/16 text-[#9ee0ad] border-[#8fd494]/45 hover:bg-[#8fd494]/24"
                  : armedAlertCount > 0
                    ? "bg-[#f3c95f]/10 text-[#ffdf8e] border-[#f3c95f]/30"
                    : "bg-[#0e151d] text-[#909aa8] border-[#2c3d4a] hover:text-[#f1efe9]"
              }`}
            >
              {triggeredAlerts.length > 0 ? (
                <BellRing className="w-3.5 h-3.5 animate-pulse" />
              ) : (
                <Bell className="w-3.5 h-3.5" />
              )}
              {triggeredAlerts.length > 0 ? (
                <span>{triggeredAlerts.length}</span>
              ) : armedAlertCount > 0 ? (
                <span>{armedAlertCount}</span>
              ) : null}
            </button>

            <span className="hidden 2xl:inline-flex items-center gap-1.5 pl-1 pr-2.5 py-0.5 rounded-[7px] text-[11px] font-bold bg-[#131b24] border border-[#354c5a] text-[#f0d496]">
              <WowIcon icon={HOUSE_ICONS.horde} size={18} ring="horde" />
              <span>EU · PvP · Horde</span>
            </span>

            <div
              className="hidden md:inline-flex items-center gap-1.5 px-2.5 h-8 rounded-[7px] bg-[#0e151d] border border-[#2c3d4a] text-[11px] text-[#c9bea6]"
              title={freshness.detail}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  market.marketError
                    ? "bg-[#f07a62]"
                    : market.loading
                      ? "bg-[#f3c95f] animate-pulse"
                      : market.source === "local"
                        ? "bg-[#7fd693] shadow-[0_0_8px_#7fd693]"
                        : freshness.stale
                          ? "bg-[#e8a25a]"
                          : "bg-[#84c98e]"
                }`}
              />
              <span className="font-semibold whitespace-nowrap">{freshness.label}</span>
            </div>

            <button
              type="button"
              onClick={() => (market.source === "local" ? market.pollLocal() : market.loadMarket(true))}
              disabled={market.loading}
              className="vl-refresh-btn h-8 px-2.5 rounded-[7px] text-[11.5px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${market.loading ? "animate-spin" : ""}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
          </div>
        </div>
      </header>

      {/* Secondary Utility Strip */}
      <div className="border-b border-[rgba(168,186,206,0.1)] bg-[#0c0f15]/95">
        <div className="max-w-[1680px] mx-auto px-4 sm:px-6 py-1.5 flex flex-wrap items-center justify-between gap-2.5">
          {/* Source Selector */}
          <div className="flex items-center gap-1.5">
            <div
              role="radiogroup"
              aria-label="Horde price source"
              className="inline-flex rounded-[7px] bg-[#141922] border border-[rgba(168,186,206,0.14)] p-0.5 text-[11.5px]"
            >
              <button
                type="button"
                role="radio"
                aria-checked={market.source === "api"}
                onClick={() => market.setSource("api")}
                className={`px-2.5 py-1 rounded-[5px] font-semibold transition-colors cursor-pointer ${
                  market.source === "api"
                    ? "bg-[#f3c95f]/15 text-[#ffdf8e]"
                    : "text-[#909aa8] hover:text-[#f1efe9]"
                }`}
              >
                Umbral (1h)
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={market.source === "local"}
                onClick={() => {
                  if (market.localParsed) market.setSource("local");
                  else setCompanionModalOpen(true);
                }}
                className={`px-2.5 py-1 rounded-[5px] font-semibold transition-colors inline-flex items-center gap-1.5 cursor-pointer ${
                  market.source === "local"
                    ? "bg-[#8fd494]/18 text-[#9ee0ad]"
                    : "text-[#909aa8] hover:text-[#f1efe9]"
                }`}
              >
                <Radio
                  className={`w-3 h-3 ${
                    market.localParsed || market.companionOnline ? "text-[#8fd494]" : "text-[#667080]"
                  }`}
                />
                <span>Live Auctionator</span>
              </button>
            </div>
          </div>

          {/* Command Search */}
          {!(view === "ledger" && ledgerSub === "lookup") ? (
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="flex-1 min-w-[210px] max-w-[440px] flex items-center justify-between gap-3 px-3 py-1.5 rounded-[7px] bg-[#12161f] border border-[rgba(168,186,206,0.14)] hover:border-[rgba(243,201,95,0.42)] text-[12px] text-[#909aa8] cursor-pointer transition-colors"
            >
              <span className="inline-flex items-center gap-2 truncate">
                <Search className="w-3.5 h-3.5 text-[#c9a36b] shrink-0" />
                <span className="truncate">Jump to any item or desk…</span>
              </span>
              <kbd className="hidden sm:inline-block px-1.5 py-0.5 rounded text-[10px] font-mono bg-[#0b0e14] border border-[rgba(168,186,206,0.14)] text-[#909aa8]">
                Ctrl K
              </kbd>
            </button>
          ) : (
            <div className="flex-1" />
          )}

          {/* Peak Sell Day + Scanned Count */}
          <div className="hidden xl:flex items-center gap-3.5 text-xs text-[#909aa8] pl-1">
            <div className="flex items-baseline gap-1.5">
              <span className="text-[10px] uppercase tracking-wider text-[#667080]">SCANNED</span>
              <span className="font-bold text-[#f1efe9] tabular">
                {market.activeScan ? market.activeScan.rows.length.toLocaleString() : "—"}
              </span>
            </div>
            {seasonalityReport.categories[0]?.bestSellDay && (
              <>
                <div className="h-4 w-px bg-[rgba(168,186,206,0.14)]" />
                <button
                  type="button"
                  onClick={() => selectView("market", { marketSub: "timing" })}
                  title={seasonalityReport.verdictSubtitle}
                  className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[5px] bg-[#8fd494]/10 border border-[#8fd494]/30 text-[11px] font-semibold text-[#9ee0ad] hover:bg-[#8fd494]/18 transition-colors cursor-pointer"
                >
                  <CalendarClock className="w-3 h-3" />
                  <span>Peak sell: {seasonalityReport.categories[0].bestSellDay.label}</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Main 2-Column Workspace */}
      <div className="max-w-[1680px] w-full mx-auto px-4 sm:px-6 py-4 flex-1 grid grid-cols-1 lg:grid-cols-[240px_minmax(0,1fr)] gap-4 items-start">
        {/* Clean 5-Desk Sidebar */}
        <aside className={`${mobileNavOpen ? "block" : "hidden"} lg:block lg:sticky lg:top-[74px] space-y-3`}>
          <nav className="fv-panel p-3" aria-label="Trading desks">
            <div className="px-2.5 pt-1 pb-2.5">
              <span className="fv-diamond-head font-ui text-[15px] font-bold text-[#f3c95f]">
                Gold Desks
              </span>
            </div>

            <div className="space-y-1">
              {navItems.map(item => {
                const Icon = item.icon;
                const active = view === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectView(item.id)}
                    className={`relative w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-[7px] text-left transition-all cursor-pointer ${
                      active
                        ? "fv-pill-active"
                        : item.highlight
                          ? "bg-[#f3c95f]/[0.05] border border-[rgba(243,201,95,0.24)] hover:border-[rgba(243,201,95,0.48)] text-[#f1efe9]"
                          : "border border-transparent hover:bg-[#1e2530]/80 text-[#c5cbd6] hover:text-[#f1efe9]"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <WowIcon
                        icon={DESK_ICONS[item.id]}
                        size={26}
                        ring={active || item.highlight ? "gold" : "bronze"}
                        fallback={<Icon className="w-3.5 h-3.5 text-[#c9a36b]" />}
                      />
                      <div className="min-w-0">
                        <div className="font-ui text-[13px] font-semibold leading-tight truncate">
                          {item.label}
                        </div>
                        <div className="text-[10.5px] text-[#667080] truncate">{item.sub}</div>
                      </div>
                    </div>
                    {item.count !== undefined && (
                      <span
                        className={`text-[11px] font-semibold tabular shrink-0 ${
                          active ? "text-[#ffdf8e]" : "text-[#667080]"
                        }`}
                      >
                        {item.count.toLocaleString()}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </nav>

          {/* Direct Auctionator.lua Loader + Trader Modifiers */}
          <div className="fv-panel p-3.5 space-y-2.5 text-xs">
            <div className="text-[10px] font-bold uppercase tracking-[0.15em] text-[#909aa8]">
              TRADER SETUP
            </div>
            <button
              type="button"
              onClick={() => sidebarFileRef.current?.click()}
              className="w-full fv-btn-ghost px-2.5 py-1.5 rounded-[7px] text-[11.5px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5 text-[#f3c95f]" />
              {market.localParsed ? "Reload Auctionator.lua" : "Load Auctionator.lua"}
            </button>
            <input
              ref={sidebarFileRef}
              type="file"
              accept=".lua"
              className="hidden"
              onChange={e => {
                const f = e.target.files?.[0];
                if (f) void market.loadAuctionatorFile(f);
                e.target.value = "";
              }}
            />

            <label className="flex items-center justify-between gap-2 cursor-pointer text-[#c5cbd6]">
              <span>Honored vendor −10%</span>
              <input
                type="checkbox"
                checked={prefs.honoredDiscount}
                onChange={toggleHonored}
                className="accent-[#f3c95f] w-4 h-4 cursor-pointer"
              />
            </label>
            <label className="flex items-center justify-between gap-2 cursor-pointer text-[#c5cbd6]">
              <span>Vendor mats in crafting</span>
              <input
                type="checkbox"
                checked={prefs.useVendorReagents}
                onChange={toggleVendorReagents}
                className="accent-[#f3c95f] w-4 h-4 cursor-pointer"
              />
            </label>
            <label className="flex items-center justify-between gap-2 cursor-pointer text-[#c5cbd6]">
              <span>Hide Alliance vendors</span>
              <input
                type="checkbox"
                checked={prefs.hideAllianceVendors}
                onChange={toggleHideAllianceVendors}
                className="accent-[#f3c95f] w-4 h-4 cursor-pointer"
              />
            </label>
            <label className="flex items-center justify-between gap-2 cursor-pointer text-[#c5cbd6]">
              <span>Hide ≥2.2× spike traps</span>
              <input
                type="checkbox"
                checked={prefs.hideSpikes}
                onChange={toggleHideSpikes}
                className="accent-[#f3c95f] w-4 h-4 cursor-pointer"
              />
            </label>
          </div>
        </aside>

        {/* Active Desk View */}
        <main className="min-w-0">
          {market.marketError && (
            <div className="mb-4 p-3.5 rounded-[9px] bg-[#f07a62]/10 border border-[#f07a62]/30 text-xs text-[#f07a62] flex items-center justify-between gap-3">
              <span>Could not load Umbral Market EU PvP Horde feed: {market.marketError}</span>
              <button
                type="button"
                onClick={() => market.loadMarket(true)}
                className="fv-btn-ghost px-2.5 py-1 rounded-[6px] text-xs font-semibold shrink-0 cursor-pointer"
              >
                Retry
              </button>
            </div>
          )}

          {view === "session" && (
            <SessionQueueView
              queue={sessionQueue}
              ledgerSummary={ledgerSummary}
              historyMap={market.historyMap}
              bwHistoryMap={market.bwHistoryMap}
              bwMetaMap={market.bwMetaMap}
              hordeHouseId={market.hordeHouseId}
              bwHouseId={market.bwHouseId}
              budgetGold={prefs.sessionBudgetGold}
              onBudgetGoldChange={setSessionBudgetGold}
              useBlackwater={prefs.useBlackwater}
              onToggleBlackwater={toggleUseBlackwater}
              myProfessions={prefs.myProfessions}
              onSetProfessionSkill={setProfessionSkill}
              isLocalLiveScan={market.source === "local"}
              includeHourlySnipes={includeHourlySnipes}
              onToggleHourlySnipes={() => setIncludeHourlySnipes(v => !v)}
              localStatus={market.localStatus}
              onLoadAuctionatorFile={market.loadAuctionatorFile}
              onLogBuy={addLedgerTrade}
              onToggleIgnore={toggleIgnored}
              onOpenLedger={() => selectView("ledger", { ledgerSub: "pnl" })}
              loading={market.loading}
            />
          )}

          <Suspense
            fallback={
              <div className="fv-panel py-16 text-center text-sm text-[#909aa8]">
                Loading desk…
              </div>
            }
          >
            {view === "crafting" && (
              <CraftingView
                recipeData={market.recipeData}
                recipeLoading={market.recipeLoading}
                recipeError={market.recipeError}
                onlineScan={market.onlineScan}
                houseScans={market.houseScans}
                houseFloors={market.houseFloors}
                historyMap={market.historyMap}
                bwMetaMap={market.bwMetaMap}
                localScan={market.localScan}
                itemCatalog={market.itemCatalog}
                vendors={market.vendors}
                sellbacks={market.sellbacks}
                honoredDiscount={prefs.honoredDiscount}
                useVendorReagents={prefs.useVendorReagents}
                hideSpikes={prefs.hideSpikes}
                onToggleVendorReagents={toggleVendorReagents}
                watchlistSet={watchlistSet}
                ignoredSet={ignoredSet}
                onToggleWatchlist={toggleWatchlist}
                onToggleIgnored={toggleIgnored}
                myProfessions={prefs.myProfessions}
                onSetProfessionSkill={setProfessionSkill}
              />
            )}

            {view === "market" && (
              <MarketHubView
                subTab={marketSub}
                onSubTabChange={setMarketSub}
                initialVendorMode={vendorMode}
                crossHouseDeals={market.crossHouseDeals}
                houseScans={market.houseScans}
                crossLoading={market.crossLoading}
                crossError={market.crossError}
                darkmoonReport={darkmoonReport}
                historyMap={market.historyMap}
                bwHistoryMap={market.bwHistoryMap}
                bwMetaMap={market.bwMetaMap}
                historyLoading={market.historyLoading}
                hordeHouseId={market.hordeHouseId}
                bwHouseId={market.bwHouseId}
                nowMs={nowMs}
                loading={market.loading}
                opportunities={market.opportunities}
                firstAidBooks={market.firstAidBooks}
                reverseOpportunities={market.reverseOpportunities}
                bwReverseOpportunities={market.bwReverseOpportunities}
                vendors={market.vendors}
                houseFloors={market.houseFloors}
                hideSpikes={prefs.hideSpikes}
                hideAllianceVendors={prefs.hideAllianceVendors}
                seasonalityReport={seasonalityReport}
                watchlistSet={watchlistSet}
                ignoredSet={ignoredSet}
                onToggleWatchlist={toggleWatchlist}
                onToggleIgnored={toggleIgnored}
                onOpenLookup={handleGlobalSearch}
              />
            )}

            {view === "sniper" && (
              <SniperView
                deals={sniperDeals}
                historicalDips={historicalDips}
                disenchantSnipes={disenchantSnipes}
                bwDisenchantSnipes={bwDisenchantSnipes}
                craftDeShuffles={craftDeShuffles}
                deKeyMatPrices={deKeyMatPrices}
                rareVendorSpawns={rareVendorSpawns}
                rareVendorChecks={prefs.rareVendorChecks}
                houseFloors={market.houseFloors}
                historyMap={market.historyMap}
                bwHistoryMap={market.bwHistoryMap}
                bwMetaMap={market.bwMetaMap}
                hordeHouseId={market.hordeHouseId}
                bwHouseId={market.bwHouseId}
                historyLoading={market.historyLoading}
                nowMs={nowMs}
                loading={market.loading}
                watchlistSet={watchlistSet}
                ignoredSet={ignoredSet}
                onToggleWatchlist={toggleWatchlist}
                onToggleIgnored={toggleIgnored}
                onSetRareVendorCheck={setRareVendorCheck}
                isLocalLiveScan={market.source === "local"}
                onLoadAuctionatorFile={market.loadAuctionatorFile}
              />
            )}

            {view === "ledger" && (
              <MyLedgerView
                subTab={ledgerSub}
                onSubTabChange={setLedgerSub}
                trades={prefs.tradeLedger}
                summary={ledgerSummary}
                onAddTrade={addLedgerTrade}
                onMarkSold={markLedgerTradeSold}
                onDeleteTrade={deleteLedgerTrade}
                onImportTrades={importLedgerTrades}
                lookupItems={market.lookupItems}
                vendors={market.vendors}
                houseFloors={market.houseFloors}
                historyMap={market.historyMap}
                bwHistoryMap={market.bwHistoryMap}
                bwMetaMap={market.bwMetaMap}
                hordeHouseId={market.hordeHouseId}
                bwHouseId={market.bwHouseId}
                honoredDiscount={prefs.honoredDiscount}
                lookupQuery={lookupQuery}
                onLookupQueryChange={setLookupQuery}
                watchlistIds={prefs.watchlistIds}
                ignoredIds={prefs.ignoredIds}
                watchlistSet={watchlistSet}
                priceAlerts={prefs.priceAlerts}
                onToggleWatchlist={toggleWatchlist}
                onToggleIgnored={toggleIgnored}
                onClearIgnored={clearIgnored}
                onSetPriceAlert={setPriceAlert}
              />
            )}
          </Suspense>
        </main>
      </div>

      {/* Footer */}
      <footer className="mt-8 border-t border-[rgba(168,186,206,0.12)] py-6 px-4 text-center text-xs text-[#667080] space-y-2">
        <p>
          <a
            href="https://umbralmarket.com/forever"
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#c9a36b] hover:underline"
          >
            Data by Umbral Market
          </a>{" "}
          · Vendor prices via{" "}
          <a
            href="https://github.com/erorus/shatari-data"
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#c9a36b] hover:underline"
          >
            Project Shatari / Wowhead
          </a>{" "}
          · Sellbacks via{" "}
          <a
            href="https://gblaku.github.io/wow-forever-kb/"
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#c9a36b] hover:underline"
          >
            Forever KB
          </a>{" "}
          · Waypoints via{" "}
          <a
            href="https://azeroth.wiki/forever/map"
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#c9a36b] hover:underline"
          >
            Azeroth Wiki
          </a>
        </p>
        <p className="text-[11px] text-[#667080]/80">
          Vendor Ledger v2 · EU PvP Horde · Always verify live listings, stack sizes, vendor stock, and AH deposits in game before trading.
        </p>
      </footer>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        lookupItems={market.lookupItems}
        onSelectView={v => selectView(v)}
        onInspectLookupQuery={handleGlobalSearch}
      />

      <CompanionModal
        open={companionModalOpen}
        onClose={() => setCompanionModalOpen(false)}
        runningLocally={market.runningLocally}
        companionOnline={market.companionOnline}
        localStatus={market.localStatus}
        onCheckNow={() => void market.pollLocal()}
      />

      <ItemTooltipLayer
        onlineScan={market.onlineScan}
        vendors={market.vendors}
        sellbacks={market.sellbacks}
        recipeData={market.recipeData}
        itemCatalog={market.itemCatalog}
        houseFloors={market.houseFloors}
        historyMap={market.historyMap}
        bwMetaMap={market.bwMetaMap}
        hordeHouseId={market.hordeHouseId}
      />
    </div>
  );
}
