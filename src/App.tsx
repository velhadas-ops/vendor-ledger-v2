import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeftRight,
  Bell,
  BellRing,
  BookOpen,
  CalendarClock,
  Crosshair,
  Flame,
  Hammer,
  Menu,
  Radio,
  RefreshCw,
  Repeat2,
  Search,
  Sparkles,
  Star,
  Store,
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
import { DESK_ICONS, HOUSE_ICONS, WowIcon } from "./components/WowIcon.tsx";
import { useMarketData } from "./hooks/useMarketData.ts";
import { useTraderPrefs } from "./hooks/useTraderPrefs.ts";
import type { LedgerSubTab } from "./views/MyLedgerView.tsx";
import { TradeNowView } from "./views/TradeNowView.tsx";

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
const OpportunitiesView = lazy(() =>
  import("./views/OpportunitiesView.tsx").then(m => ({ default: m.OpportunitiesView }))
);
const ReverseFlipsView = lazy(() =>
  import("./views/ReverseFlipsView.tsx").then(m => ({ default: m.ReverseFlipsView }))
);
const WatchlistView = lazy(() =>
  import("./views/WatchlistView.tsx").then(m => ({ default: m.WatchlistView }))
);

const HASH_TO_VIEW: Record<string, ViewId> = {
  "#sniper": "sniper",
  "#events": "events",
  "#durotar-supply": "events",
  "#sell-timing": "timing",
  "#trade-now": "trade",
  "#opportunities": "opportunities",
  "#crafting": "crafting",
  "#cross-house": "cross",
  "#reverse-flips": "reverse",
  "#gold-goal": "goal",
  "#ledger": "ledger",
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
  if (typeof window === "undefined") return "crafting";
  return HASH_TO_VIEW[location.hash] || "trade";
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
  const [ledgerSub, setLedgerSub] = useState<LedgerSubTab>("pnl");
  const [lookupQuery, setLookupQuery] = useState("");
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [companionModalOpen, setCompanionModalOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const sidebarFileRef = useRef<HTMLInputElement>(null);

  // Tick every 30s so "Blizzard · Xm ago" and next-1h-check tooltip stay live
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  const selectView = (next: ViewId) => {
    setView(next);
    setMobileNavOpen(false);
    const hash = VIEW_TO_HASH[next];
    if (location.hash !== hash) history.replaceState(null, "", hash);
  };

  useEffect(() => {
    const onHash = () => {
      const mapped = HASH_TO_VIEW[location.hash];
      if (mapped) setView(mapped);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  // Global keyboard shortcuts: Ctrl+K / Cmd+K or "/" opens Command Palette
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
        !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement)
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

  const visibleOpportunitiesCount = useMemo(
    () =>
      market.opportunities.filter(
        i =>
          !ignoredSet.has(i.id) &&
          (!prefs.hideSpikes || i.anomaly.level !== "spike") &&
          (!prefs.hideAllianceVendors || !i.allianceOnlyVendor)
      ).length,
    [market.opportunities, ignoredSet, prefs.hideSpikes, prefs.hideAllianceVendors]
  );

  const realisticCrossHouseCount = useMemo(
    () =>
      filterCrossHouseDeals(market.crossHouseDeals, {
        route: "horde",
        minProfit: "0.25",
        minRoi: "5",
        minDaily: "5",
        maxStockDays: "5",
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
        houseFloors: market.houseFloors
      }),
    [market.activeScan, market.onlineScan, market.historyMap, market.houseFloors]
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
        hotOnly: true,
        minProfitGold: "2",
        minDiscountPct: "18",
        minSaleRatePct: "20",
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
          ? `Auctionator · ${new Date(market.localModified).toLocaleTimeString()}`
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
  }, [market.source, market.localModified, market.localStatus, market.companionOnline, market.onlineScan, market.loading, nowMs]);

  const navItems: {
    id: ViewId;
    label: string;
    sub: string;
    count?: number | string;
    icon: React.ComponentType<{ className?: string }>;
    highlight?: boolean;
  }[] = [
    {
      id: "sniper",
      label: "AH Sniper",
      sub: "BoE snipes, DE & rare spawns",
      count: hotSniperCount,
      icon: Crosshair,
      highlight: true
    },
    {
      id: "events",
      label: "Events & Rep",
      sub: "Darkmoon & Durotar Supply",
      count: darkmoonReport.buyNowCount || undefined,
      icon: Sparkles,
      highlight: true
    },
    {
      id: "timing",
      label: "Sell timing",
      sub: "Best days & hours to sell",
      count: seasonalityReport.categories[0]?.bestSellDay?.label || undefined,
      icon: CalendarClock,
      highlight: true
    },
    { id: "trade", label: "Trade now", sub: "Fast-selling Horde flips", count: fastFlipsCount, icon: Flame },
    {
      id: "opportunities",
      label: "Vendor opportunities",
      sub: "All vendor → AH flips",
      count: visibleOpportunitiesCount,
      icon: Store
    },
    {
      id: "crafting",
      label: "Crafting profits",
      sub: "9 professions · vendor mats",
      count: hordeCraftingDeals.filter(
        d => !ignoredSet.has(d.id) && d.profit !== null && d.profit > 0 && (!prefs.hideSpikes || d.anomaly.level !== "spike")
      ).length,
      icon: Hammer
    },
    {
      id: "cross",
      label: "Cross-house",
      sub: "Horde ↔ BW · Transmutes tab",
      count: realisticCrossHouseCount,
      icon: ArrowLeftRight
    },
    {
      id: "reverse",
      label: "AH to vendor",
      sub: "Instant sellbacks (0% cut)",
      count: market.reverseOpportunities.filter(r => !ignoredSet.has(r.id)).length,
      icon: Repeat2
    },
    { id: "goal", label: "Gold goal", sub: `${prefs.goldGoal.targetGold || "1000"}g mount campaign`, icon: Target },
    {
      id: "ledger",
      label: "My Ledger",
      sub: "Real P&L · open bags & profit",
      count: ledgerSummary.openCount || undefined,
      icon: BookOpen
    },
    { id: "lookup", label: "Item lookup", sub: "Full catalog & 3-house check", icon: Search },
    {
      id: "watchlist",
      label: "Watchlist",
      sub: "Starred, alerts & hidden",
      count: prefs.watchlistIds.length || undefined,
      icon: Star
    }
  ];

  const topNavOrder: ViewId[] = [
    "sniper",
    "events",
    "trade",
    "opportunities",
    "crafting",
    "cross",
    "reverse",
    "goal"
  ];
  const topNavItems = topNavOrder.map(id => navItems.find(n => n.id === id)!);

  const handleGlobalSearch = (q: string) => {
    setLookupQuery(q);
    selectView("lookup");
  };

  return (
    <div className="min-h-dvh flex flex-col">
      {/* Top Global Rail with v1's obsidian-navy & petrol-blue/gold pill dock */}
      <header className="vl-rail sticky top-0 z-40 px-3 sm:px-5">
        <div className="max-w-[1680px] mx-auto min-h-[58px] py-2 flex flex-wrap xl:flex-nowrap items-center justify-between gap-2.5">
          {/* Brand Lockup + Edition Pill */}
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
              onClick={() => selectView("opportunities")}
              className="inline-flex items-center gap-2.5 text-left cursor-pointer"
            >
              <svg
                className="w-[30px] h-[30px] shrink-0"
                viewBox="0 0 40 40"
                fill="#101923"
                stroke="#e5d7c6"
                strokeWidth="1.9"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M20 2 36 11v18L20 38 4 29V11Z" />
                <path d="M10 15h20M12 21h16M15 27h10M20 7v26" />
              </svg>
              <span className="flex flex-col leading-none">
                <span className="font-serif text-[15px] font-bold tracking-[0.12em] text-[#f4ede3]">
                  VENDOR
                </span>
                <span className="text-[9px] font-semibold tracking-[0.54em] text-[#b8ac9b] mt-0.5 pl-[1px]">
                  LEDGER
                </span>
              </span>
            </button>

            <span className="hidden 2xl:inline-flex items-center gap-1.5 pl-3.5 border-l border-[#392f26] text-[10px] font-bold tracking-[0.13em] uppercase text-[#dbc79f] whitespace-nowrap">
              WOW FOREVER <span className="text-[#bd8640]">/</span> MARKET DESK
            </span>
          </div>

          {/* Center Floating Petrol-Blue / Gold Pill Dock */}
          <nav
            aria-label="Primary trading tools"
            className="vl-rail-dock order-3 xl:order-2 w-full xl:w-auto flex items-center gap-0.5 p-[3px] overflow-x-auto xl:overflow-visible xl:shrink-0"
          >
            {topNavItems.map(item => {
              const Icon = item.icon;
              const active = view === item.id;
              const shortLabel =
                item.id === "opportunities"
                  ? "Opportunities"
                  : item.id === "crafting"
                    ? "Crafting"
                    : item.id === "sniper"
                      ? "Sniper"
                      : item.label;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectView(item.id)}
                  aria-current={active ? "page" : undefined}
                  className={`vl-rail-tab h-[32px] px-2 xl:px-2.5 2xl:px-3 inline-flex items-center gap-1.5 text-[11px] 2xl:text-[11.5px] font-bold whitespace-nowrap shrink-0 cursor-pointer ${
                    active ? "vl-rail-tab-active" : ""
                  }`}
                >
                  <Icon className="vl-tab-icon w-[13.5px] h-[13.5px] shrink-0" />
                  <span>{shortLabel}</span>
                  {item.id === "sniper" && hotSniperCount > 0 && (
                    <span className="px-1.5 py-[1px] rounded-full text-[9.5px] font-bold bg-[#7fd693]/20 text-[#9ee0ad] border border-[#7fd693]/40 tabular leading-none">
                      {hotSniperCount}
                    </span>
                  )}
                  {item.id === "events" && darkmoonReport.buyNowCount > 0 && (
                    <span className="px-1.5 py-[1px] rounded-full text-[9.5px] font-bold bg-[#c67df7]/20 text-[#e4c2ff] border border-[#c67df7]/45 tabular leading-none">
                      {darkmoonReport.buyNowCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right Status + Realm + Refresh */}
          <div className="order-2 xl:order-3 flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => selectView("watchlist")}
              title={
                triggeredAlerts.length > 0
                  ? `Triggered alerts: ${triggeredAlerts.map(a => a.itemName).join(", ")}`
                  : armedAlertCount > 0
                    ? `${armedAlertCount} price ${armedAlertCount === 1 ? "alert" : "alerts"} armed · checked on each hourly AH publish — click to manage`
                    : "Price alerts (0 set) — click to add target-price alerts in Watchlist"
              }
              aria-label={
                triggeredAlerts.length > 0
                  ? `${triggeredAlerts.length} price alerts triggered`
                  : armedAlertCount > 0
                    ? `${armedAlertCount} price alerts armed`
                    : "Open Watchlist price alerts"
              }
              className={`inline-flex items-center gap-1.5 px-2 h-8 rounded-[7px] text-[11px] font-bold border cursor-pointer transition-colors ${
                triggeredAlerts.length > 0
                  ? "bg-[#8fd494]/16 text-[#9ee0ad] border-[#8fd494]/45 hover:bg-[#8fd494]/24"
                  : armedAlertCount > 0
                    ? "bg-[#f3c95f]/10 text-[#ffdf8e] border-[#f3c95f]/30 hover:bg-[#f3c95f]/18"
                    : "bg-[#0e151d] text-[#909aa8] border-[#2c3d4a] hover:text-[#f1efe9] hover:border-[#4b6478]"
              }`}
            >
              {triggeredAlerts.length > 0 ? (
                <BellRing className="w-3.5 h-3.5 animate-pulse" />
              ) : (
                <Bell className="w-3.5 h-3.5" />
              )}
              {triggeredAlerts.length > 0 ? (
                <>
                  <span>{triggeredAlerts.length}</span>
                  <span className="hidden 2xl:inline">{triggeredAlerts.length === 1 ? "alert" : "alerts"}</span>
                </>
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
                      : freshness.stale
                        ? "bg-[#e8a25a]"
                        : "bg-[#84c98e] shadow-[0_0_8px_#84c98e]"
                }`}
              />
              <span className="max-w-[155px] truncate">{market.marketError ? "Offline" : freshness.label}</span>
            </div>

            <button
              type="button"
              onClick={() => (market.source === "local" ? market.pollLocal() : market.loadMarket(true))}
              disabled={market.loading}
              className="vl-btn-cerulean h-8 px-3 rounded-[7px] text-[11.5px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${market.loading ? "animate-spin" : ""}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
          </div>
        </div>
      </header>

      {/* Streamlined Sticky Market Utility Bar (removed redundant Honored/Traps toggles already in sidebar) */}
      <div className="max-w-[1680px] w-full mx-auto px-4 sm:px-6 pt-3">
        <div className="fv-bar px-3 py-2 flex flex-wrap items-center gap-2.5">
          {/* Source Switcher */}
          <div className="fv-inset rounded-[8px] p-0.5 inline-flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => market.setSource("api")}
              className={`px-2.5 h-7 rounded-[6px] text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5 transition-colors ${
                market.source === "api" ? "fv-horde-pill" : "text-[#909aa8] hover:text-[#f1efe9]"
              }`}
            >
              <WowIcon icon={HOUSE_ICONS.horde} size={15} ring="horde" />
              <span>Online AH (EU PvP)</span>
            </button>
            <button
              type="button"
              onClick={() => {
                market.setSource("local");
                void market.pollLocal();
              }}
              className={`px-2.5 h-7 rounded-[6px] text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5 transition-colors ${
                market.source === "local" ? "fv-pill-active" : "text-[#909aa8] hover:text-[#f1efe9]"
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${market.companionOnline ? "bg-[#8fd494]" : "bg-[#667080]"}`}
              />
              Auctionator Local
            </button>
          </div>

          <button
            type="button"
            onClick={() => setCompanionModalOpen(true)}
            className="fv-btn-ghost h-8 px-2.5 rounded-[7px] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Radio className="w-3.5 h-3.5 text-[#c9a36b]" />
            <span className="hidden md:inline">Companion</span>
          </button>

          {/* Command Palette / Quick Search Bar (hidden on Item Lookup so there aren't 2 stacked search bars) */}
          {view !== "lookup" ? (
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="fv-inset h-8 px-3 rounded-[8px] flex-1 min-w-[200px] flex items-center justify-between gap-2 text-left text-[12.5px] text-[#667080] hover:border-[rgba(243,201,95,0.4)] transition-colors cursor-pointer"
            >
              <span className="inline-flex items-center gap-2 truncate">
                <Search className="w-3.5 h-3.5 text-[#909aa8] shrink-0" />
                <span className="truncate">Search any EU PvP item, ID, or jump to a desk…</span>
              </span>
              <kbd className="hidden sm:inline-block px-1.5 py-0.5 rounded bg-[#171c24] border border-[rgba(168,186,206,0.2)] text-[10px] font-bold text-[#c9a36b]">
                / or Ctrl K
              </kbd>
            </button>
          ) : (
            <div className="flex-1" />
          )}

          {/* Quick counts summary */}
          <div className="hidden xl:flex items-center gap-3.5 text-xs text-[#909aa8] pl-1">
            <div className="flex items-baseline gap-1.5">
              <span className="text-[10px] uppercase tracking-wider text-[#667080]">SCANNED</span>
              <span className="font-bold text-[#f1efe9] tabular">
                {market.activeScan ? market.activeScan.rows.length.toLocaleString() : "—"}
              </span>
            </div>
            <div className="h-4 w-px bg-[rgba(168,186,206,0.14)]" />
            <div className="flex items-baseline gap-1.5">
              <span className="text-[10px] uppercase tracking-wider text-[#667080]">HORDE FLIPS</span>
              <span className="font-bold text-[#8fd494] tabular">{visibleOpportunitiesCount.toLocaleString()}</span>
            </div>
            {seasonalityReport.categories[0]?.bestSellDay && (
              <>
                <div className="h-4 w-px bg-[rgba(168,186,206,0.14)]" />
                <button
                  type="button"
                  onClick={() => selectView("timing")}
                  title={seasonalityReport.verdictSubtitle}
                  className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[5px] bg-[#8fd494]/10 border border-[#8fd494]/30 text-[11px] font-semibold text-[#9ee0ad] hover:bg-[#8fd494]/18 transition-colors cursor-pointer"
                >
                  <CalendarClock className="w-3 h-3" />
                  <span>
                    Peak sell: {seasonalityReport.categories[0].bestSellDay.label}
                  </span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Main 2-Column Workspace */}
      <div className="max-w-[1680px] w-full mx-auto px-4 sm:px-6 py-4 flex-1 grid grid-cols-1 lg:grid-cols-[240px_minmax(0,1fr)] gap-4 items-start">
        {/* Left Sidebar (Umbral Browse panel) */}
        <aside className={`${mobileNavOpen ? "block" : "hidden"} lg:block lg:sticky lg:top-[74px] space-y-3`}>
          <nav className="fv-panel p-3" aria-label="Trading desks">
            <div className="px-2.5 pt-1 pb-2.5">
              <span className="fv-diamond-head font-ui text-[15.5px] font-bold text-[#f3c95f]">
                Browse Desks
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
                        <div className="font-ui text-[13px] font-semibold leading-tight truncate">{item.label}</div>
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

          {view === "trade" && (
            <TradeNowView
              items={market.opportunities}
              vendors={market.vendors}
              houseFloors={market.houseFloors}
              bwMetaMap={market.bwMetaMap}
              hideSpikes={prefs.hideSpikes}
              hideAllianceVendors={prefs.hideAllianceVendors}
              watchlistSet={watchlistSet}
              ignoredSet={ignoredSet}
              onToggleWatchlist={toggleWatchlist}
              onToggleIgnored={toggleIgnored}
            />
          )}

          <Suspense
            fallback={
              <div className="fv-panel py-16 text-center text-sm text-[#909aa8]">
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

            {view === "opportunities" && (
              <OpportunitiesView
                items={market.opportunities}
                firstAidBooks={market.firstAidBooks}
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

            {view === "reverse" && (
              <ReverseFlipsView
                items={market.reverseOpportunities}
                bwItems={market.bwReverseOpportunities}
                houseFloors={market.houseFloors}
                bwMetaMap={market.bwMetaMap}
                watchlistSet={watchlistSet}
                ignoredSet={ignoredSet}
                onToggleWatchlist={toggleWatchlist}
                onToggleIgnored={toggleIgnored}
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
      </div>

      {/* Footer matching Umbral Market .fv-foot */}
      <footer className="mt-8 border-t border-[rgba(168,186,206,0.12)] py-6 px-4 text-center text-xs text-[#667080] space-y-2">
        <p>
          <a href="https://umbralmarket.com/forever" target="_blank" rel="noopener noreferrer" className="text-[#c9a36b] hover:underline">
            Data by Umbral Market
          </a>{" "}
          · Vendor prices via{" "}
          <a href="https://github.com/erorus/shatari-data" target="_blank" rel="noopener noreferrer" className="text-[#c9a36b] hover:underline">
            Project Shatari / Wowhead
          </a>{" "}
          · Sellbacks via{" "}
          <a href="https://gblaku.github.io/wow-forever-kb/" target="_blank" rel="noopener noreferrer" className="text-[#c9a36b] hover:underline">
            Forever KB
          </a>{" "}
          · Waypoints via{" "}
          <a href="https://azeroth.wiki/forever/map" target="_blank" rel="noopener noreferrer" className="text-[#c9a36b] hover:underline">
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
