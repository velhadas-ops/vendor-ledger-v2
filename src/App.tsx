import {
  lazy,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType
} from "react";
import {
  ArrowLeftRight,
  Bell,
  BellRing,
  BookOpen,
  CalendarClock,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Flame,
  Hammer,
  Menu,
  Radio,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Star,
  Target,
  Upload,
  X
} from "lucide-react";
import { buildCraftingDeals } from "./domain/crafting.ts";
import { filterCrossHouseDeals } from "./domain/crossHouse.ts";
import {
  buildCraftDisenchantShuffles,
  buildDisenchantSnipes,
  extractDeMatPrices,
  listKeyDeMatPrices
} from "./domain/disenchant.ts";
import { buildDarkmoonMarketReport } from "./domain/events.ts";
import { buildDurotarSupplyReport } from "./domain/durotarSupply.ts";
import { buildHistoricalDipDeals } from "./domain/history.ts";
import { buildMarketSeasonality } from "./domain/sellTiming.ts";
import { tradePicks } from "./domain/opportunities.ts";
import { evaluatePriceAlerts } from "./domain/priceAlerts.ts";
import { buildRareVendorSpawns } from "./domain/rareVendors.ts";
import { formatSnapshotFreshness } from "./domain/refreshSchedule.ts";
import { buildSniperDeals, filterSniperDeals } from "./domain/sniper.ts";
import { summarizeTradeLedger } from "./domain/tradeLedger.ts";
import { CommandPalette, type ViewId } from "./components/CommandPalette.tsx";
import { CompanionModal } from "./components/CompanionModal.tsx";
import { ItemTooltipLayer } from "./components/ItemTooltipLayer.tsx";
import { useMarketData } from "./hooks/useMarketData.ts";
import { useTraderPrefs } from "./hooks/useTraderPrefs.ts";
import { FlipsView, type FlipsTab } from "./views/FlipsView.tsx";

const SniperView = lazy(() =>
  import("./views/SniperView.tsx").then(m => ({ default: m.SniperView }))
);
const EventsView = lazy(() =>
  import("./views/EventsView.tsx").then(m => ({ default: m.EventsView }))
);
const SellTimingView = lazy(() =>
  import("./views/SellTimingView.tsx").then(m => ({ default: m.SellTimingView }))
);
const CraftingView = lazy(() =>
  import("./views/CraftingView.tsx").then(m => ({ default: m.CraftingView }))
);
const CrossHouseView = lazy(() =>
  import("./views/CrossHouseView.tsx").then(m => ({ default: m.CrossHouseView }))
);
const GoldGoalView = lazy(() =>
  import("./views/GoldGoalView.tsx").then(m => ({ default: m.GoldGoalView }))
);
const MyLedgerView = lazy(() =>
  import("./views/MyLedgerView.tsx").then(m => ({ default: m.MyLedgerView }))
);
const ItemLookupView = lazy(() =>
  import("./views/ItemLookupView.tsx").then(m => ({ default: m.ItemLookupView }))
);
const WatchlistView = lazy(() =>
  import("./views/WatchlistView.tsx").then(m => ({ default: m.WatchlistView }))
);

type CraftingMode = "all" | "ah" | "de" | "cooldowns";

const HASH_TO_VIEW: Record<string, ViewId> = {
  "#sniper": "sniper",
  "#events": "events",
  "#durotar-supply": "events",
  "#sell-timing": "timing",
  "#flips": "trade",
  "#trade-now": "trade",
  "#opportunities": "opportunities",
  "#crafting": "crafting",
  "#cross-house": "cross",
  "#reverse-flips": "reverse",
  "#gold-goal": "goal",
  "#my-ledger": "ledger",
  "#ledger": "ledger",
  "#lookup": "lookup",
  "#item-lookup": "lookup",
  "#watchlist": "watchlist"
};

const VIEW_TO_HASH: Record<ViewId, string> = {
  sniper: "#sniper",
  events: "#events",
  timing: "#sell-timing",
  trade: "#trade-now",
  opportunities: "#opportunities",
  crafting: "#crafting",
  cross: "#cross-house",
  reverse: "#reverse-flips",
  goal: "#gold-goal",
  ledger: "#ledger",
  lookup: "#item-lookup",
  watchlist: "#watchlist"
};

function initialViewFromHash(): ViewId {
  if (typeof window === "undefined") return "trade";
  return HASH_TO_VIEW[location.hash] || "trade";
}

function flipsTabForView(view: ViewId): FlipsTab {
  if (view === "opportunities") return "vendor";
  if (view === "reverse") return "reverse";
  return "fast";
}

function viewForFlipsTab(tab: FlipsTab): ViewId {
  if (tab === "vendor") return "opportunities";
  if (tab === "reverse") return "reverse";
  return "trade";
}

const HERO_META: Record<ViewId, { title: string; subtitle: string }> = {
  trade: {
    title: "Flips",
    subtitle: "High-velocity Horde vendor-to-AH arbitrage sorted by daily gold velocity."
  },
  opportunities: {
    title: "Vendor Catalog",
    subtitle: "Full EU PvP Horde vendor-to-AH catalog including manuals and First Aid books."
  },
  reverse: {
    title: "AH → Vendor",
    subtitle: "Horde & Blackwater listings below verified NPC vendor sellback with 0% vendor cut."
  },
  crafting: {
    title: "Crafting",
    subtitle: "Every WoW Forever recipe priced against live AH floors, vendor mats, and self-crafted intermediates."
  },
  cross: {
    title: "Cross-House",
    subtitle: "Three-house EU PvP spreads verified against Alliance & Horde floors to filter Blackwater ghost traps."
  },
  sniper: {
    title: "Sniper",
    subtitle: "Underpriced BoE gear, 14-day liquid market dips, disenchant snipes, and rare vendor spawns."
  },
  events: {
    title: "Rep & Events",
    subtitle: "Durotar Supply & Logistics reputation roadmap and Darkmoon Faire card arbitrage."
  },
  timing: {
    title: "Sell Timing",
    subtitle: "28-day detrended weekly peaks and 24-hour intraday clock across EU PvP Horde."
  },
  goal: {
    title: "Gold Goal",
    subtitle: "Character gold campaign planner combining Crafting, Sniper, Cross-House, and Vendor plays."
  },
  ledger: {
    title: "My Ledger",
    subtitle: "Realized P&L journal, open bag inventory, and TSM / CSV trade import."
  },
  watchlist: {
    title: "Watchlist",
    subtitle: "Starred items across all three EU PvP houses with hourly buyout price alerts."
  },
  lookup: {
    title: "Item Lookup",
    subtitle: "Search all indexed EU PvP items with three-house floors and 30-day price history."
  }
};

interface NavRow {
  id: ViewId;
  label: string;
  count?: number | string;
  icon: ComponentType<{ className?: string }>;
  isActive: (v: ViewId) => boolean;
}

export function App() {
  const {
    prefs,
    watchlistSet,
    ignoredSet,
    goalCheckedSet,
    toggleHonored,
    toggleVendorReagents,
    toggleHideSpikes,
    toggleHideAllianceVendors,
    toggleArcaneSalvager,
    toggleWatchlist,
    toggleIgnored,
    clearIgnored,
    toggleGoalChecked,
    clearGoalChecked,
    setProfessionSkill,
    updateGoldGoal,
    setPriceAlert,
    setCooldownUsed,
    setRareVendorCheck,
    addLedgerTrade,
    markLedgerTradeSold,
    deleteLedgerTrade,
    importLedgerTrades
  } = useTraderPrefs();

  const market = useMarketData(prefs.honoredDiscount);

  const [view, setView] = useState<ViewId>(initialViewFromHash);
  const [eventsRequestedTab, setEventsRequestedTab] = useState<"durotar" | null>(() =>
    typeof window !== "undefined" && location.hash === "#durotar-supply" ? "durotar" : null
  );
  const [craftingRequestedMode, setCraftingRequestedMode] = useState<CraftingMode | undefined>(undefined);
  const [lookupQuery, setLookupQuery] = useState("");
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [companionModalOpen, setCompanionModalOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const sidebarFileRef = useRef<HTMLInputElement>(null);
  const setupRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (!setupOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (setupRef.current && !setupRef.current.contains(e.target as Node)) {
        setSetupOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSetupOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [setupOpen]);

  const selectView = (next: ViewId) => {
    if (next !== "crafting") setCraftingRequestedMode(undefined);
    setView(next);
    setMobileNavOpen(false);
    const hash = VIEW_TO_HASH[next];
    if (location.hash !== hash) history.replaceState(null, "", hash);
  };

  const openCraftingCooldowns = () => {
    setCraftingRequestedMode("cooldowns");
    setView("crafting");
    setMobileNavOpen(false);
    if (location.hash !== "#crafting") history.replaceState(null, "", "#crafting");
  };

  useEffect(() => {
    const onHash = () => {
      if (location.hash === "#durotar-supply") {
        setEventsRequestedTab("durotar");
      }
      const mapped = HASH_TO_VIEW[location.hash];
      if (mapped) setView(mapped);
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
        houseFloors: market.houseFloors,
        useVendorReagents: prefs.useVendorReagents,
        honoredDiscount: prefs.honoredDiscount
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
    market.houseFloors,
    prefs.useVendorReagents,
    prefs.honoredDiscount
  ]);

  const fastFlipsCount = useMemo(
    () =>
      tradePicks(market.opportunities, {
        hideSpikes: prefs.hideSpikes,
        hideAllianceVendors: prefs.hideAllianceVendors,
        ignoredIds: ignoredSet
      }).length,
    [market.opportunities, prefs.hideSpikes, prefs.hideAllianceVendors, ignoredSet]
  );

  const profitableCraftingCount = useMemo(
    () =>
      hordeCraftingDeals.filter(
        d =>
          !ignoredSet.has(d.id) &&
          d.profit !== null &&
          d.profit > 0 &&
          (!prefs.hideSpikes || d.anomaly.level !== "spike")
      ).length,
    [hordeCraftingDeals, ignoredSet, prefs.hideSpikes]
  );

  const realisticCrossHouseCount = useMemo(
    () =>
      filterCrossHouseDeals(market.crossHouseDeals, {
        route: "horde",
        minProfit: "0.25",
        minRoi: "5",
        minDaily: "1",
        maxStockDays: "14",
        hideGhostListings: true,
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
    () =>
      buildDisenchantSnipes(
        market.activeScan ?? market.onlineScan,
        deMatPrices,
        market.houseScans,
        "horde",
        prefs.arcaneSalvager
      ),
    [market.activeScan, market.onlineScan, deMatPrices, market.houseScans, prefs.arcaneSalvager]
  );

  const bwDisenchantSnipes = useMemo(
    () =>
      buildDisenchantSnipes(
        market.houseScans?.neutral,
        deMatPrices,
        market.houseScans,
        "neutral",
        prefs.arcaneSalvager
      ),
    [market.houseScans, deMatPrices, prefs.arcaneSalvager]
  );

  const craftDeShuffles = useMemo(
    () =>
      buildCraftDisenchantShuffles(market.recipeData, market.activeScan ?? market.onlineScan, {
        itemCatalog: market.itemCatalog,
        vendors: market.vendors,
        honoredDiscount: prefs.honoredDiscount,
        useVendorReagents: prefs.useVendorReagents,
        matPrices: deMatPrices,
        houseScans: market.houseScans,
        arcaneSalvager: prefs.arcaneSalvager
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
      market.houseScans,
      prefs.arcaneSalvager
    ]
  );

  const rareVendorSpawns = useMemo(
    () =>
      buildRareVendorSpawns(market.activeScan ?? market.onlineScan, {
        honoredDiscount: prefs.honoredDiscount,
        historyMap: market.historyMap,
        houseFloors: market.houseFloors
      }),
    [market.activeScan, market.onlineScan, prefs.honoredDiscount, market.historyMap, market.houseFloors]
  );

  const darkmoonReport = useMemo(
    () =>
      buildDarkmoonMarketReport(market.activeScan ?? market.onlineScan, {
        historyMap: market.historyMap,
        houseFloors: market.houseFloors,
        bwMetaMap: market.bwMetaMap
      }),
    [market.activeScan, market.onlineScan, market.historyMap, market.houseFloors, market.bwMetaMap]
  );

  const durotarReport = useMemo(
    () => buildDurotarSupplyReport(market.activeScan ?? market.onlineScan, hordeCraftingDeals),
    [market.activeScan, market.onlineScan, hordeCraftingDeals]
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

  const hotSniperCount = useMemo(
    () =>
      filterSniperDeals(sniperDeals, {
        hotOnly: false,
        minProfitGold: "1",
        minDiscountPct: "15",
        minSaleRatePct: "15",
        ignoredIds: ignoredSet
      }).length,
    [sniperDeals, ignoredSet]
  );

  const ledgerSummary = useMemo(
    () => summarizeTradeLedger(prefs.tradeLedger, nowMs),
    [prefs.tradeLedger, nowMs]
  );

  const freshness = useMemo(() => {
    if (market.source === "local") {
      return {
        label: market.localModified
          ? `Local · ${new Date(market.localModified).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
          : "Waiting for local scan",
        detail: market.localStatus,
        stale: !market.companionOnline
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
    market.companionOnline,
    market.onlineScan,
    market.loading,
    nowMs
  ]);

  const primaryDesks: NavRow[] = [
    {
      id: "trade",
      label: "Flips",
      count: fastFlipsCount,
      icon: Flame,
      isActive: v => v === "trade" || v === "opportunities" || v === "reverse"
    },
    {
      id: "crafting",
      label: "Crafting",
      count: profitableCraftingCount,
      icon: Hammer,
      isActive: v => v === "crafting"
    },
    {
      id: "cross",
      label: "Cross-House",
      count: realisticCrossHouseCount,
      icon: ArrowLeftRight,
      isActive: v => v === "cross"
    },
    {
      id: "sniper",
      label: "Sniper",
      count: hotSniperCount,
      icon: Crosshair,
      isActive: v => v === "sniper"
    },
    {
      id: "events",
      label: "Rep & Events",
      count: darkmoonReport.buyNowCount || undefined,
      icon: Sparkles,
      isActive: v => v === "events"
    },
    {
      id: "timing",
      label: "Sell Timing",
      count: seasonalityReport.categories[0]?.bestSellDay?.label || undefined,
      icon: CalendarClock,
      isActive: v => v === "timing"
    }
  ];

  const utilityDesks: NavRow[] = [
    {
      id: "goal",
      label: "Gold Goal",
      count: prefs.goldGoal.targetGold ? `${prefs.goldGoal.targetGold}g` : undefined,
      icon: Target,
      isActive: v => v === "goal"
    },
    {
      id: "ledger",
      label: "My Ledger",
      count: ledgerSummary.openCount || undefined,
      icon: BookOpen,
      isActive: v => v === "ledger"
    },
    {
      id: "watchlist",
      label: "Watchlist",
      count: prefs.watchlistIds.length || undefined,
      icon: Star,
      isActive: v => v === "watchlist"
    },
    {
      id: "lookup",
      label: "Lookup",
      icon: Search,
      isActive: v => v === "lookup"
    }
  ];

  const activeSetupCount =
    Number(prefs.honoredDiscount) +
    Number(prefs.useVendorReagents) +
    Number(prefs.hideAllianceVendors) +
    Number(prefs.hideSpikes) +
    Number(prefs.arcaneSalvager);

  const handleGlobalSearch = (q: string) => {
    setLookupQuery(q);
    selectView("lookup");
  };

  const isFlipsView = view === "trade" || view === "opportunities" || view === "reverse";
  const heroMeta =
    view === "events" && eventsRequestedTab === "durotar"
      ? {
          title: "Rep & Events",
          subtitle: "Durotar Supply & Logistics reputation roadmap with live crate, writ, and cloth pricing."
        }
      : HERO_META[view];

  const trackedItemsCount =
    market.lookupItems.length || market.houseFloors.size || (market.activeScan ?? market.onlineScan)?.rows.length || 0;
  const liveDealsCount =
    fastFlipsCount + profitableCraftingCount + realisticCrossHouseCount + hotSniperCount;

  const telemetryStatusLabel = useMemo(() => {
    if (market.marketError) return "FEED OFFLINE";
    if (market.source === "local") {
      return market.localModified
        ? `LOCAL SCAN · ${new Date(market.localModified).toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit"
          })}`
        : "WAITING FOR LOCAL SCAN";
    }
    if (!market.onlineScan) return market.loading ? "CONNECTING…" : "NO SNAPSHOT";
    const ageMin = Math.max(0, Math.floor((nowMs - market.onlineScan.ts * 1000) / 60_000));
    return `BLIZZARD UPDATE · ${ageMin < 1 ? "just now" : `${ageMin}m ago`}`;
  }, [market.marketError, market.source, market.localModified, market.onlineScan, market.loading, nowMs]);

  const hordeRowCount = (market.activeScan ?? market.onlineScan)?.rows.length ?? 0;
  const allianceRowCount = market.houseScans?.alliance?.rows.length ?? 0;
  const bwRowCount = market.houseScans?.neutral?.rows.length ?? 0;

  return (
    <div className="min-h-dvh flex flex-col bg-transparent text-[#f3e9d7]">
      {/* Hidden Auctionator.lua File Input */}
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

      {/* Umbral-Style 56px Sticky Blue-Teal Navigation Bar */}
      <header className="sticky top-0 z-40 h-14 bg-[#0c0a09]/92 backdrop-blur-md border-b border-[rgba(214,177,120,0.16)]">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-full flex items-center justify-between gap-2.5">
          {/* Left: Brand Emblem + Glowing Blue-Teal Capsule with 6 Primary Desks */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => selectView("trade")}
              className="inline-flex items-center gap-2.5 text-left cursor-pointer group shrink-0"
            >
              <img
                src="./assets/vendor-ledger-logo.png"
                alt="Vendor Ledger"
                className="w-7 h-7 rounded-[6px] object-cover border border-[rgba(243,201,95,0.42)] shadow-[0_0_12px_rgba(95,185,238,0.24)] bg-[#14100d] shrink-0"
              />
              <span className="font-ui text-[15px] font-bold tracking-tight text-[#f3e9d7] group-hover:text-[#ffdf8e] transition-colors whitespace-nowrap">
                Vendor Ledger
              </span>
            </button>

            <nav
              aria-label="Primary trading desks"
              className="hidden lg:inline-flex items-center gap-0.5 p-1 rounded-[10px] fv-teal-capsule"
            >
              {primaryDesks.map(item => {
                const Icon = item.icon;
                const active = item.isActive(view);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectView(item.id)}
                    aria-current={active ? "page" : undefined}
                    className={`fv-teal-nav-item h-7 px-2 xl:px-2.5 rounded-[7px] font-ui text-[11.5px] xl:text-[12px] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                      active ? "fv-teal-nav-active font-bold" : "font-semibold"
                    }`}
                  >
                    {active && (
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-2.5 -top-[1px] h-[2px] rounded-full bg-gradient-to-r from-transparent via-[#f3c95f] to-transparent shadow-[0_0_8px_rgba(243,201,95,0.9)]"
                      />
                    )}
                    {active ? (
                      <span
                        aria-hidden="true"
                        className="text-[9px] leading-none text-[#f3c95f] drop-shadow-[0_0_6px_rgba(243,201,95,0.85)]"
                      >
                        ◆
                      </span>
                    ) : (
                      <Icon className="hidden xl:inline-block w-3.5 h-3.5 text-[#88c8ec]/85 shrink-0" />
                    )}
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Right: Utility Links + Live Source Pill + Refresh + Responsive Menu */}
          <div className="flex items-center gap-1.5 xl:gap-2 shrink-0">
            <nav aria-label="Utility desks" className="hidden xl:flex items-center gap-0.5">
              {utilityDesks.map(item => {
                const active = item.isActive(view);
                const isWatchlist = item.id === "watchlist";
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectView(item.id)}
                    aria-current={active ? "page" : undefined}
                    title={
                      isWatchlist && triggeredAlerts.length > 0
                        ? `Triggered alerts: ${triggeredAlerts.map(a => a.itemName).join(", ")}`
                        : isWatchlist && armedAlertCount > 0
                          ? `${armedAlertCount} price alerts armed`
                          : item.label
                    }
                    className={`h-8 px-2 xl:px-2.5 rounded-[6px] font-ui text-[11.5px] xl:text-[12px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                      active
                        ? "bg-[rgba(95,185,238,0.14)] border border-[rgba(95,185,238,0.38)] text-[#eef8ff]"
                        : "text-[#cdbfa7] border border-transparent hover:text-[#f3e9d7] hover:bg-[rgba(214,177,120,0.07)]"
                    }`}
                  >
                    {active && (
                      <span aria-hidden="true" className="text-[8px] text-[#f3c95f] leading-none">
                        ◆
                      </span>
                    )}
                    <span>{item.label}</span>
                    {isWatchlist && (triggeredAlerts.length > 0 || armedAlertCount > 0) && (
                      <span
                        className={`inline-flex items-center gap-1 px-1.5 py-[1px] rounded-full text-[10px] font-semibold tabular leading-tight ${
                          triggeredAlerts.length > 0
                            ? "bg-[#7fd693]/16 text-[#7fd693] border border-[#7fd693]/40"
                            : "bg-[#f3c95f]/14 text-[#f3c95f] border border-[#f3c95f]/34"
                        }`}
                      >
                        {triggeredAlerts.length > 0 ? (
                          <BellRing className="w-2.5 h-2.5" />
                        ) : (
                          <Bell className="w-2.5 h-2.5" />
                        )}
                        {triggeredAlerts.length > 0 ? triggeredAlerts.length : armedAlertCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            <div
              className="hidden sm:inline-flex items-center h-8 p-0.5 rounded-[7px] bg-[#14100d] border border-[rgba(214,177,120,0.2)] text-[11px] font-ui font-semibold"
              role="group"
              aria-label="Header data source indicator"
            >
              <button
                type="button"
                onClick={() => market.setSource("api")}
                title={freshness.detail}
                className={`h-full px-2 rounded-[5px] inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  market.source === "api"
                    ? "bg-[rgba(38,124,176,0.3)] border border-[rgba(95,185,238,0.42)] text-[#eef8ff]"
                    : "text-[#978a73] border border-transparent hover:text-[#f3e9d7]"
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                    market.marketError
                      ? "bg-[#e06253]"
                      : market.loading
                        ? "bg-[#f3c95f]"
                        : freshness.stale
                          ? "bg-[#f3c95f]"
                          : "bg-[#7fd693]"
                  }`}
                />
                <span>Online</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  market.setSource("local");
                  void market.pollLocal();
                }}
                title={market.localStatus}
                className={`h-full px-2 rounded-[5px] inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  market.source === "local"
                    ? "bg-[rgba(243,201,95,0.16)] border border-[rgba(243,201,95,0.42)] text-[#ffdf8e]"
                    : "text-[#978a73] border border-transparent hover:text-[#f3e9d7]"
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                    market.companionOnline ? "bg-[#7fd693]" : "bg-[#6e6354]"
                  }`}
                />
                <span>Local</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => (market.source === "local" ? market.pollLocal() : market.loadMarket(true))}
              disabled={market.loading}
              aria-label="Refresh market feed"
              className="fv-btn-ghost h-8 px-2 xl:px-2.5 text-xs font-ui font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${market.loading ? "animate-spin" : ""}`} />
              <span className="hidden xl:inline">Refresh</span>
            </button>

            <button
              type="button"
              onClick={() => setMobileNavOpen(o => !o)}
              className="xl:hidden fv-btn-ghost h-8 w-8 inline-flex items-center justify-center shrink-0 cursor-pointer"
              aria-label="Toggle navigation menu"
              aria-expanded={mobileNavOpen}
            >
              {mobileNavOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Responsive Drawer Menu (< xl) */}
        {mobileNavOpen && (
          <div className="xl:hidden absolute inset-x-0 top-14 z-40 bg-[#110e0b]/98 backdrop-blur-md border-b border-[rgba(214,177,120,0.24)] shadow-[0_24px_48px_-12px_rgba(0,0,0,0.95)] px-4 py-3 space-y-3">
            <div className="lg:hidden grid grid-cols-2 sm:grid-cols-3 gap-1.5">
              {primaryDesks.map(item => {
                const Icon = item.icon;
                const active = item.isActive(view);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectView(item.id)}
                    className={`h-9 px-2.5 rounded-[7px] font-ui text-xs font-semibold flex items-center justify-between gap-2 cursor-pointer ${
                      active
                        ? "fv-teal-nav-active"
                        : "bg-[#14100d] border border-[rgba(214,177,120,0.16)] text-[#cdbfa7]"
                    }`}
                  >
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <Icon className="w-3.5 h-3.5 shrink-0 text-[#5fb9ee]" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.count !== undefined && (
                      <span className="text-[11px] text-[#978a73] tabular shrink-0">
                        {typeof item.count === "number" ? item.count.toLocaleString() : item.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="lg:pt-0 pt-2 lg:border-t-0 border-t border-[rgba(214,177,120,0.14)] grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {utilityDesks.map(item => {
                const Icon = item.icon;
                const active = item.isActive(view);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectView(item.id)}
                    className={`h-8 px-2.5 rounded-[6px] font-ui text-xs font-medium flex items-center justify-between gap-1.5 cursor-pointer ${
                      active
                        ? "bg-[rgba(95,185,238,0.16)] border border-[rgba(95,185,238,0.4)] text-[#eef8ff]"
                        : "bg-[#14100d] border border-[rgba(214,177,120,0.14)] text-[#cdbfa7]"
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5 min-w-0">
                      <Icon className="w-3.5 h-3.5 shrink-0 text-[#c9a36b]" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.count !== undefined && (
                      <span className="text-[10.5px] text-[#978a73] tabular shrink-0">
                        {typeof item.count === "number" ? item.count.toLocaleString() : item.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </header>

      {/* Atmospheric Painted Hero Banner (~138px, full-width) */}
      <section className="relative w-full min-h-[138px] overflow-hidden border-b border-[rgba(214,177,120,0.14)] flex items-center">
        <img
          src="./assets/hero-banner.png"
          alt=""
          aria-hidden="true"
          className="absolute inset-0 w-full h-full object-cover object-[center_35%] pointer-events-none select-none"
        />
        <div aria-hidden="true" className="fv-hero-overlay absolute inset-0 pointer-events-none" />

        <div className="relative z-10 w-full max-w-[1440px] mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-4">
          {/* Left: Ornate Logo Crest + Divider + Eyebrow + Sculpted Gold Cinzel Title + Subtitle */}
          <div className="flex items-center gap-3.5 sm:gap-4 min-w-0 flex-1">
            <div className="w-[60px] h-[60px] rounded-[12px] p-[2px] bg-gradient-to-b from-[#f3c95f]/70 via-[#c9a36b]/40 to-[#5fb9ee]/50 shadow-[0_0_24px_-4px_rgba(95,185,238,0.35),0_10px_24px_-8px_rgba(0,0,0,0.9)] shrink-0">
              <img
                src="./assets/vendor-ledger-logo.png"
                alt="Vendor Ledger Crest"
                className="w-full h-full rounded-[10px] object-cover bg-[#14100d]"
              />
            </div>

            <div
              aria-hidden="true"
              className="hidden sm:block w-px h-12 bg-gradient-to-b from-transparent via-[rgba(214,177,120,0.44)] to-transparent shrink-0"
            />

            <div className="min-w-0 flex-1">
              <div className="font-ui text-[10.5px] font-bold tracking-[0.2em] uppercase text-[#c9a36b] flex items-center gap-1.5">
                <span>VENDOR LEDGER</span>
                <span aria-hidden="true" className="text-[#f3c95f] text-[9px]">◆</span>
                <span className="text-[#f3a69b]">HORDE · PVP · EU</span>
              </div>
              <h1 className="fv-hero-title text-[26px] sm:text-[32px] font-bold leading-[1.08] tracking-[0.02em] mt-0.5 truncate">
                {heroMeta.title}
              </h1>
              <p className="text-[12.5px] sm:text-[13px] text-[#cdbfa7] leading-snug mt-0.5 max-w-2xl truncate">
                {heroMeta.subtitle}
              </p>
            </div>
          </div>

          {/* Right: Umbral Dark Glass Live Telemetry Card */}
          <div className="hidden md:block rounded-[10px] bg-[#0d0b09]/78 backdrop-blur-md border border-[rgba(214,177,120,0.24)] shadow-[0_14px_32px_-10px_rgba(0,0,0,0.9),inset_0_1px_0_rgba(255,223,142,0.12)] px-4 py-2.5 shrink-0 min-w-[244px]">
            <div className="grid grid-cols-2 gap-4 items-center">
              <div>
                <div className="font-ui text-[10px] font-bold tracking-[0.12em] uppercase text-[#978a73]">
                  ITEMS TRACKED
                </div>
                <div className="font-mono-num text-[17px] font-semibold text-[#f3e9d7] leading-tight mt-0.5">
                  {trackedItemsCount.toLocaleString()}
                </div>
              </div>
              <div className="pl-4 border-l border-[rgba(214,177,120,0.16)]">
                <div className="font-ui text-[10px] font-bold tracking-[0.12em] uppercase text-[#978a73]">
                  LIVE DEALS
                </div>
                <div className="font-mono-num text-[17px] font-semibold text-[#ffdf8e] leading-tight mt-0.5">
                  {liveDealsCount.toLocaleString()}
                </div>
              </div>
            </div>

            <div
              className="mt-2 pt-1.5 border-t border-[rgba(214,177,120,0.14)] flex items-center gap-2 text-[10.5px] font-ui font-semibold tracking-[0.06em] uppercase text-[#cdbfa7]"
              title={freshness.detail}
            >
              <span className="relative flex h-2 w-2 shrink-0">
                {!market.marketError && !freshness.stale && (
                  <span
                    className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-60 ${
                      market.loading ? "bg-[#f3c95f]" : "bg-[#7fd693]"
                    }`}
                  />
                )}
                <span
                  className={`relative inline-flex rounded-full h-2 w-2 ${
                    market.marketError
                      ? "bg-[#e06253]"
                      : market.loading || freshness.stale
                        ? "bg-[#f3c95f]"
                        : "bg-[#7fd693]"
                  }`}
                />
              </span>
              <span className="truncate">{telemetryStatusLabel}</span>
            </div>
          </div>
        </div>
      </section>

      {/* Framed Umbral Control Toolbar directly below Hero Banner */}
      <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 pt-3">
        <div className="relative rounded-[8px] bg-[#14100d] border border-[rgba(214,177,120,0.2)] shadow-[inset_0_1px_0_rgba(243,201,95,0.08),0_12px_28px_-14px_rgba(0,0,0,0.85)] px-3 py-2 flex flex-wrap items-center justify-between gap-2.5">
          {/* Left: Online | Local Switch + House Indicator Pills */}
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <div className="fv-tabs h-8" role="group" aria-label="Price data source">
              <button
                type="button"
                onClick={() => market.setSource("api")}
                className={`fv-tab ${market.source === "api" ? "fv-tab-active" : ""}`}
              >
                Online
              </button>
              <button
                type="button"
                onClick={() => {
                  market.setSource("local");
                  void market.pollLocal();
                }}
                className={`fv-tab ${market.source === "local" ? "fv-tab-active" : ""}`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    market.companionOnline ? "bg-[#7fd693]" : "bg-[#6e6354]"
                  }`}
                />
                <span>Local</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5" aria-label="Tracked auction houses">
              <span
                title={`EU PvP Horde (Primary) · ${hordeRowCount.toLocaleString()} listings indexed`}
                className="h-7 px-2.5 rounded-[6px] inline-flex items-center gap-1.5 font-ui text-[11.5px] font-semibold bg-[#e0503f]/16 border border-[#e0503f]/48 text-[#ffb2a6] shadow-[0_0_16px_-4px_rgba(224,80,63,0.48)]"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-[#e0503f] shadow-[0_0_6px_rgba(224,80,63,0.95)]" />
                <span>Horde</span>
              </span>
              <span
                title={`EU PvP Alliance · ${allianceRowCount.toLocaleString()} listings tracked for floor cross-check`}
                className="h-7 px-2.5 rounded-[6px] inline-flex items-center gap-1.5 font-ui text-[11.5px] font-medium bg-[#4f93ea]/12 border border-[#4f93ea]/34 text-[#9bc8ff]"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-[#4f93ea]" />
                <span>Alliance</span>
              </span>
              <span
                title={`Booty Bay Neutral (Blackwater) · ${bwRowCount.toLocaleString()} listings tracked`}
                className="h-7 px-2.5 rounded-[6px] inline-flex items-center gap-1.5 font-ui text-[11.5px] font-medium bg-[#e0ad4a]/12 border border-[#e0ad4a]/34 text-[#f5cf7f]"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-[#e0ad4a]" />
                <span>Blackwater</span>
              </span>
            </div>
          </div>

          {/* Right: Global / Command Palette Search + Glowing Blue-Teal SETUP CTA */}
          <div className="flex items-center gap-2 flex-1 sm:flex-initial justify-end min-w-[240px]">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="fv-inset h-8 px-2.5 flex-1 sm:w-[240px] lg:w-[280px] flex items-center justify-between gap-2 text-left text-xs text-[#978a73] hover:border-[rgba(214,177,120,0.34)] hover:text-[#cdbfa7] cursor-pointer"
            >
              <span className="inline-flex items-center gap-2 truncate">
                <Search className="w-3.5 h-3.5 text-[#c9a36b] shrink-0" />
                <span className="truncate">Search items, IDs, or desks…</span>
              </span>
              <span className="inline-flex items-center gap-1 shrink-0">
                <kbd className="px-1.5 py-0.5 rounded bg-[#191410] border border-[rgba(214,177,120,0.2)] text-[10px] font-mono-num font-medium text-[#978a73]">
                  /
                </kbd>
                <kbd className="hidden md:inline-block px-1.5 py-0.5 rounded bg-[#191410] border border-[rgba(214,177,120,0.2)] text-[10px] font-mono-num font-medium text-[#978a73]">
                  Ctrl K
                </kbd>
              </span>
            </button>

            <div ref={setupRef} className="relative shrink-0">
              <button
                type="button"
                onClick={() => setSetupOpen(o => !o)}
                aria-expanded={setupOpen}
                aria-haspopup="dialog"
                className="fv-teal-cta h-8 px-3 rounded-[6px] font-ui text-[11.5px] font-bold tracking-[0.06em] uppercase inline-flex items-center gap-1.5 cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#88d4ff]" />
                <span>SETUP</span>
                {activeSetupCount > 0 && (
                  <span className="px-1.5 py-[1px] rounded bg-[#0a263c]/85 border border-[#f3c95f]/45 text-[10px] font-mono-num text-[#ffdf8e] leading-tight">
                    {activeSetupCount}
                  </span>
                )}
                {setupOpen ? (
                  <ChevronUp className="w-3.5 h-3.5 text-[#c2dff2]" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5 text-[#c2dff2]" />
                )}
              </button>

              {setupOpen && (
                <div
                  role="dialog"
                  aria-label="Trader setup options"
                  className="absolute right-0 top-[calc(100%+8px)] z-40 w-[300px] sm:w-[320px] rounded-[10px] bg-[#14100d] border border-[rgba(214,177,120,0.28)] shadow-[0_24px_48px_-12px_rgba(0,0,0,0.95),0_0_24px_-8px_rgba(95,185,238,0.28),inset_0_1px_0_rgba(255,223,142,0.12)] p-3.5"
                >
                  <div className="flex items-center justify-between gap-2 pb-2.5 mb-2.5 border-b border-[rgba(214,177,120,0.16)]">
                    <span className="font-ui text-[11px] font-bold tracking-[0.14em] uppercase text-[#c9a36b]">
                      Trader Setup
                    </span>
                    <button
                      type="button"
                      onClick={() => setSetupOpen(false)}
                      className="p-1 text-[#978a73] hover:text-[#f3e9d7] rounded cursor-pointer"
                      aria-label="Close setup drawer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="space-y-2 text-xs">
                    <label className="flex items-center justify-between gap-2 cursor-pointer text-[#cdbfa7] hover:text-[#f3e9d7] transition-colors">
                      <span>Honored Discount (−10%)</span>
                      <input
                        type="checkbox"
                        checked={prefs.honoredDiscount}
                        onChange={toggleHonored}
                        className="accent-[#f3c95f] w-3.5 h-3.5 cursor-pointer"
                      />
                    </label>
                    <label className="flex items-center justify-between gap-2 cursor-pointer text-[#cdbfa7] hover:text-[#f3e9d7] transition-colors">
                      <span>Vendor Mats</span>
                      <input
                        type="checkbox"
                        checked={prefs.useVendorReagents}
                        onChange={toggleVendorReagents}
                        className="accent-[#f3c95f] w-3.5 h-3.5 cursor-pointer"
                      />
                    </label>
                    <label className="flex items-center justify-between gap-2 cursor-pointer text-[#cdbfa7] hover:text-[#f3e9d7] transition-colors">
                      <span>Hide Alliance Vendors</span>
                      <input
                        type="checkbox"
                        checked={prefs.hideAllianceVendors}
                        onChange={toggleHideAllianceVendors}
                        className="accent-[#f3c95f] w-3.5 h-3.5 cursor-pointer"
                      />
                    </label>
                    <label className="flex items-center justify-between gap-2 cursor-pointer text-[#cdbfa7] hover:text-[#f3e9d7] transition-colors">
                      <span>Hide Spikes</span>
                      <input
                        type="checkbox"
                        checked={prefs.hideSpikes}
                        onChange={toggleHideSpikes}
                        className="accent-[#f3c95f] w-3.5 h-3.5 cursor-pointer"
                      />
                    </label>
                    <label
                      className="flex items-center justify-between gap-2 cursor-pointer text-[#cdbfa7] hover:text-[#f3e9d7] transition-colors"
                      title="50% chance for +1 extra Dust or Essence on Dust/Essence DE rolls (+0.5 expected; shards unchanged)"
                    >
                      <span>Arcane Salvager (DE+)</span>
                      <input
                        type="checkbox"
                        checked={prefs.arcaneSalvager}
                        onChange={toggleArcaneSalvager}
                        className="accent-[#f3c95f] w-3.5 h-3.5 cursor-pointer"
                      />
                    </label>
                  </div>

                  <div className="pt-2.5 mt-2.5 border-t border-[rgba(214,177,120,0.14)] space-y-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setSetupOpen(false);
                        sidebarFileRef.current?.click();
                      }}
                      className="w-full fv-btn-ghost h-8 px-2.5 text-xs font-ui font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5 text-[#f3c95f]" />
                      <span>
                        {market.localParsed ? "Reload Auctionator.lua" : "Load Auctionator.lua"}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSetupOpen(false);
                        setCompanionModalOpen(true);
                      }}
                      className="w-full fv-btn-ghost h-8 px-2.5 text-xs font-ui font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Radio className="w-3.5 h-3.5 text-[#5fb9ee]" />
                      <span>Companion</span>
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          market.companionOnline ? "bg-[#7fd693]" : "bg-[#6e6354]"
                        }`}
                      />
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Main Active Desk Area */}
      <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 py-3.5 min-w-0">
          {market.marketError && (
            <div className="mb-3 px-3.5 py-2.5 rounded-[6px] bg-[#e06253]/10 border border-[#e06253]/30 text-xs text-[#e06253] flex items-center justify-between gap-3">
              <span>Could not load Umbral Market EU PvP Horde feed: {market.marketError}</span>
              <button
                type="button"
                onClick={() => market.loadMarket(true)}
                className="fv-btn-ghost h-7 px-2.5 text-xs font-medium shrink-0 cursor-pointer"
              >
                Retry
              </button>
            </div>
          )}

          {isFlipsView && (
            <FlipsView
              initialTab={flipsTabForView(view)}
              onTabChange={tab => selectView(viewForFlipsTab(tab))}
              items={market.opportunities}
              firstAidBooks={market.firstAidBooks}
              reverseItems={market.reverseOpportunities}
              bwReverseItems={market.bwReverseOpportunities}
              vendors={market.vendors}
              houseFloors={market.houseFloors}
              bwMetaMap={market.bwMetaMap}
              hideSpikes={prefs.hideSpikes}
              hideAllianceVendors={prefs.hideAllianceVendors}
              watchlistSet={watchlistSet}
              ignoredSet={ignoredSet}
              onToggleWatchlist={toggleWatchlist}
              onToggleIgnored={toggleIgnored}
              onOpenLookup={handleGlobalSearch}
            />
          )}

          <Suspense
            fallback={
              <div className="fv-panel py-14 text-center text-xs text-[#978a73]">
                Loading desk…
              </div>
            }
          >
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
                arcaneSalvager={prefs.arcaneSalvager}
                onToggleArcaneSalvager={toggleArcaneSalvager}
                isLocalLiveScan={market.source === "local"}
                onLoadAuctionatorFile={market.loadAuctionatorFile}
              />
            )}

            {view === "events" && (
              <EventsView
                report={darkmoonReport}
                durotarReport={durotarReport}
                requestedTab={eventsRequestedTab}
                onClearRequestedTab={() => setEventsRequestedTab(null)}
                onOpenCraftingDurotar={() => {
                  try {
                    sessionStorage.setItem("vl2:crafting:source", JSON.stringify("durotar"));
                    sessionStorage.setItem("vl2:crafting:prof", JSON.stringify("tailoring"));
                  } catch {
                    // ignore storage errors
                  }
                  selectView("crafting");
                }}
                houseFloors={market.houseFloors}
                historyMap={market.historyMap}
                bwHistoryMap={market.bwHistoryMap}
                bwMetaMap={market.bwMetaMap}
                hordeHouseId={market.hordeHouseId}
                bwHouseId={market.bwHouseId}
                crossLoading={market.crossLoading}
                nowMs={nowMs}
                loading={market.loading}
                watchlistSet={watchlistSet}
                onToggleWatchlist={toggleWatchlist}
              />
            )}

            {view === "timing" && (
              <SellTimingView
                report={seasonalityReport}
                hordeHouseId={market.hordeHouseId}
                bwHouseId={market.bwHouseId}
                bwHistoryMap={market.bwHistoryMap}
                bwMetaMap={market.bwMetaMap}
                historyLoading={market.historyLoading}
                watchlistSet={watchlistSet}
                ignoredSet={ignoredSet}
                onToggleWatchlist={toggleWatchlist}
                onToggleIgnore={toggleIgnored}
              />
            )}

            {view === "crafting" && (
              <CraftingView
                recipeData={market.recipeData}
                recipeLoading={market.recipeLoading}
                recipeError={market.recipeError}
                onlineScan={market.onlineScan}
                activeScan={market.activeScan}
                isLocalLiveScan={market.source === "local"}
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
                craftDeShuffles={craftDeShuffles}
                deKeyMatPrices={deKeyMatPrices}
                cooldownUsedAt={prefs.cooldownUsedAt}
                nowMs={nowMs}
                onSetCooldownUsed={setCooldownUsed}
                initialMode={craftingRequestedMode}
                arcaneSalvager={prefs.arcaneSalvager}
                onToggleArcaneSalvager={toggleArcaneSalvager}
                onOpenDurotarGuide={() => {
                  setEventsRequestedTab("durotar");
                  selectView("events");
                }}
              />
            )}

            {view === "cross" && (
              <CrossHouseView
                deals={market.crossHouseDeals}
                houseScans={market.houseScans}
                historyMap={market.historyMap}
                bwHistoryMap={market.bwHistoryMap}
                bwMetaMap={market.bwMetaMap}
                hordeHouseId={market.hordeHouseId}
                bwHouseId={market.bwHouseId}
                loading={market.crossLoading}
                error={market.crossError}
                watchlistSet={watchlistSet}
                ignoredSet={ignoredSet}
                onToggleWatchlist={toggleWatchlist}
                onToggleIgnored={toggleIgnored}
                onOpenLookup={handleGlobalSearch}
              />
            )}

            {view === "goal" && (
              <GoldGoalView
                opportunities={market.opportunities}
                craftingDeals={hordeCraftingDeals}
                crossHouseDeals={market.crossHouseDeals}
                reverseOpportunities={market.reverseOpportunities}
                sniperDeals={sniperDeals}
                vendors={market.vendors}
                houseFloors={market.houseFloors}
                historyMap={market.historyMap}
                hideSpikes={prefs.hideSpikes}
                hideAllianceVendors={prefs.hideAllianceVendors}
                watchlistSet={watchlistSet}
                ignoredSet={ignoredSet}
                onToggleWatchlist={toggleWatchlist}
                onToggleIgnored={toggleIgnored}
                goalState={prefs.goldGoal}
                onUpdateGoal={updateGoldGoal}
                myProfessions={prefs.myProfessions}
                onSetProfessionSkill={setProfessionSkill}
                cooldownUsedAt={prefs.cooldownUsedAt}
                nowMs={nowMs}
                onSetCooldownUsed={setCooldownUsed}
                onOpenCooldowns={openCraftingCooldowns}
                goalCheckedSet={goalCheckedSet}
                onToggleGoalChecked={toggleGoalChecked}
                onClearGoalChecked={clearGoalChecked}
                priceSource={market.source}
                snapshotTs={market.activeScan?.ts ?? market.onlineScan?.ts ?? null}
                lastUpdatedMs={market.lastUpdatedMs}
                loadingPrices={market.loading}
                onRefreshPrices={() => (market.source === "local" ? market.pollLocal() : market.loadMarket(true))}
              />
            )}

            {view === "ledger" && (
              <MyLedgerView
                trades={prefs.tradeLedger}
                summary={ledgerSummary}
                onAddTrade={addLedgerTrade}
                onMarkSold={markLedgerTradeSold}
                onDeleteTrade={deleteLedgerTrade}
                onImportTrades={importLedgerTrades}
                lookupItems={market.lookupItems}
                houseFloors={market.houseFloors}
                bwMetaMap={market.bwMetaMap}
                ignoredIds={prefs.ignoredIds}
                onToggleIgnored={toggleIgnored}
              />
            )}

            {view === "lookup" && (
              <ItemLookupView
                items={market.lookupItems}
                vendors={market.vendors}
                houseFloors={market.houseFloors}
                historyMap={market.historyMap}
                bwHistoryMap={market.bwHistoryMap}
                bwMetaMap={market.bwMetaMap}
                hordeHouseId={market.hordeHouseId}
                bwHouseId={market.bwHouseId}
                honoredDiscount={prefs.honoredDiscount}
                query={lookupQuery}
                onQueryChange={setLookupQuery}
                watchlistSet={watchlistSet}
                onToggleWatchlist={toggleWatchlist}
              />
            )}

            {view === "watchlist" && (
              <WatchlistView
                lookupItems={market.lookupItems}
                vendors={market.vendors}
                bwMetaMap={market.bwMetaMap}
                honoredDiscount={prefs.honoredDiscount}
                watchlistIds={prefs.watchlistIds}
                ignoredIds={prefs.ignoredIds}
                priceAlerts={prefs.priceAlerts}
                onToggleWatchlist={toggleWatchlist}
                onToggleIgnored={toggleIgnored}
                onClearIgnored={clearIgnored}
                onSetPriceAlert={setPriceAlert}
              />
            )}
          </Suspense>
        </main>

        {/* Minimal Footer */}
        <footer className="mt-6 border-t border-[rgba(214,177,120,0.14)] py-4 px-5 text-center text-[11px] text-[#6e6354] space-y-1">
          <p>
            <a
              href="https://umbralmarket.com/forever"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#c9a36b] hover:text-[#f3c95f] hover:underline transition-colors"
            >
              Umbral Market
            </a>{" "}
            ·{" "}
            <a
              href="https://forever-ah.com"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#c9a36b] hover:text-[#f3c95f] hover:underline transition-colors"
            >
              Forever AH
            </a>{" "}
            ·{" "}
            <a
              href="https://github.com/erorus/shatari-data"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#c9a36b] hover:text-[#f3c95f] hover:underline transition-colors"
            >
              Shatari / Wowhead
            </a>{" "}
            ·{" "}
            <a
              href="https://gblaku.github.io/wow-forever-kb/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#c9a36b] hover:text-[#f3c95f] hover:underline transition-colors"
            >
              Forever KB
            </a>{" "}
            ·{" "}
            <a
              href="https://azeroth.wiki/forever/map"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#c9a36b] hover:text-[#f3c95f] hover:underline transition-colors"
            >
              Azeroth Wiki
            </a>
          </p>
          <p className="text-[10.5px] text-[#6e6354]/85">
            Vendor Ledger · EU PvP Horde · Verify live listings, stack sizes, and AH deposits in game.
          </p>
        </footer>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        lookupItems={market.lookupItems}
        onSelectView={selectView}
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
