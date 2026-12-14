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

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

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
      label: "Item Lookup",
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

  const renderSidebarContent = (isMobile = false) => (
    <div className="flex flex-col h-full bg-[#0e1117] text-[#c2c8d2]">
      {/* Wordmark */}
      <div className="h-12 px-4 flex items-center justify-between border-b border-[rgba(255,255,255,0.08)] shrink-0">
        <button
          type="button"
          onClick={() => selectView("trade")}
          className="text-left cursor-pointer group"
        >
          <div className="text-[12.5px] font-semibold tracking-[0.11em] text-[#f1efe9] leading-none group-hover:text-[#e5be67] transition-colors">
            VENDOR LEDGER
          </div>
          <div className="text-[11px] text-[#656e7d] mt-1 leading-none">
            EU PvP Horde
          </div>
        </button>

        {isMobile && (
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            className="p-1 text-[#8c95a4] hover:text-[#f1efe9] rounded cursor-pointer"
            aria-label="Close navigation"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Primary + Utility Navigation */}
      <nav aria-label="Trading desks" className="flex-1 overflow-y-auto px-2.5 py-3">
        <div className="space-y-0.5">
          {primaryDesks.map(item => {
            const Icon = item.icon;
            const active = item.isActive(view);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => selectView(item.id)}
                aria-current={active ? "page" : undefined}
                className={`w-full h-8 px-2.5 rounded-[6px] flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer ${
                  active
                    ? "bg-[#e5be67]/12 text-[#e5be67] font-semibold"
                    : "text-[#c2c8d2] hover:bg-white/[0.04] hover:text-[#f1efe9] font-medium"
                }`}
              >
                <span className="inline-flex items-center gap-2.5 min-w-0">
                  <Icon
                    className={`w-[15px] h-[15px] shrink-0 ${
                      active ? "text-[#e5be67]" : "text-[#8c95a4]"
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.count !== undefined && (
                  <span
                    className={`text-[11px] tabular shrink-0 ${
                      active ? "text-[#e5be67]" : "text-[#656e7d]"
                    }`}
                  >
                    {typeof item.count === "number"
                      ? item.count.toLocaleString()
                      : item.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="my-3 border-t border-[rgba(255,255,255,0.08)]" />

        <div className="space-y-0.5">
          {utilityDesks.map(item => {
            const Icon = item.icon;
            const active = item.isActive(view);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => selectView(item.id)}
                aria-current={active ? "page" : undefined}
                className={`w-full h-8 px-2.5 rounded-[6px] flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer ${
                  active
                    ? "bg-[#e5be67]/12 text-[#e5be67] font-semibold"
                    : "text-[#8c95a4] hover:bg-white/[0.04] hover:text-[#f1efe9] font-medium"
                }`}
              >
                <span className="inline-flex items-center gap-2.5 min-w-0">
                  <Icon
                    className={`w-[15px] h-[15px] shrink-0 ${
                      active ? "text-[#e5be67]" : "text-[#656e7d]"
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.count !== undefined && (
                  <span
                    className={`text-[11px] tabular shrink-0 ${
                      active ? "text-[#e5be67]" : "text-[#656e7d]"
                    }`}
                  >
                    {typeof item.count === "number"
                      ? item.count.toLocaleString()
                      : item.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Collapsible Trader Setup Footer */}
      <div className="border-t border-[rgba(255,255,255,0.08)] p-2.5 shrink-0">
        {setupOpen && (
          <div className="mb-2 pb-2.5 border-b border-[rgba(255,255,255,0.08)] space-y-2 px-1.5 text-xs">
            <label className="flex items-center justify-between gap-2 cursor-pointer text-[#c2c8d2]">
              <span>Honored −10%</span>
              <input
                type="checkbox"
                checked={prefs.honoredDiscount}
                onChange={toggleHonored}
                className="accent-[#e5be67] w-3.5 h-3.5 cursor-pointer"
              />
            </label>
            <label className="flex items-center justify-between gap-2 cursor-pointer text-[#c2c8d2]">
              <span>Vendor mats</span>
              <input
                type="checkbox"
                checked={prefs.useVendorReagents}
                onChange={toggleVendorReagents}
                className="accent-[#e5be67] w-3.5 h-3.5 cursor-pointer"
              />
            </label>
            <label className="flex items-center justify-between gap-2 cursor-pointer text-[#c2c8d2]">
              <span>Hide Alliance</span>
              <input
                type="checkbox"
                checked={prefs.hideAllianceVendors}
                onChange={toggleHideAllianceVendors}
                className="accent-[#e5be67] w-3.5 h-3.5 cursor-pointer"
              />
            </label>
            <label className="flex items-center justify-between gap-2 cursor-pointer text-[#c2c8d2]">
              <span>Hide spikes</span>
              <input
                type="checkbox"
                checked={prefs.hideSpikes}
                onChange={toggleHideSpikes}
                className="accent-[#e5be67] w-3.5 h-3.5 cursor-pointer"
              />
            </label>
            <label
              className="flex items-center justify-between gap-2 cursor-pointer text-[#c2c8d2]"
              title="50% chance for +1 extra Dust or Essence on Dust/Essence DE rolls (+0.5 expected; shards unchanged)"
            >
              <span>Arcane Salvager (DE+)</span>
              <input
                type="checkbox"
                checked={prefs.arcaneSalvager}
                onChange={toggleArcaneSalvager}
                className="accent-[#e5be67] w-3.5 h-3.5 cursor-pointer"
              />
            </label>

            <div className="pt-1.5 space-y-1.5">
              <button
                type="button"
                onClick={() => sidebarFileRef.current?.click()}
                className="w-full fv-btn-ghost h-8 px-2.5 text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5 text-[#e5be67]" />
                <span>{market.localParsed ? "Reload Auctionator.lua" : "Load Auctionator.lua"}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileNavOpen(false);
                  setCompanionModalOpen(true);
                }}
                className="w-full fv-btn-ghost h-8 px-2.5 text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Radio className="w-3.5 h-3.5 text-[#8c95a4]" />
                <span>Companion</span>
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    market.companionOnline ? "bg-[#7fd693]" : "bg-[#656e7d]"
                  }`}
                />
              </button>
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={() => setSetupOpen(o => !o)}
          aria-expanded={setupOpen}
          className="w-full h-8 px-2.5 rounded-[6px] flex items-center justify-between gap-2 text-xs font-medium text-[#8c95a4] hover:bg-white/[0.04] hover:text-[#f1efe9] transition-colors cursor-pointer"
        >
          <span className="inline-flex items-center gap-2 min-w-0">
            <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Setup · {activeSetupCount} active</span>
          </span>
          {setupOpen ? (
            <ChevronDown className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <ChevronUp className="w-3.5 h-3.5 shrink-0" />
          )}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh flex bg-[#0a0c10] text-[#f1efe9]">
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

      {/* Desktop Left Sidebar (216px, flat #0e1117, 1px right hairline) */}
      <aside className="hidden lg:block w-[216px] shrink-0 sticky top-0 h-dvh border-r border-[rgba(255,255,255,0.08)]">
        {renderSidebarContent(false)}
      </aside>

      {/* Mobile Drawer Sidebar (< lg) */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex bg-black/65"
          onClick={() => setMobileNavOpen(false)}
        >
          <aside
            className="w-[216px] h-full border-r border-[rgba(255,255,255,0.1)]"
            onClick={e => e.stopPropagation()}
          >
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Main Column: Slim 48px Top Bar + Active View */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-12 px-4 sm:px-5 bg-[#0a0c10]/95 backdrop-blur-xs border-b border-[rgba(255,255,255,0.08)] flex items-center justify-between gap-3">
          {/* Left: Mobile menu + Compact Ctrl+K Quick Search */}
          <div className="flex items-center gap-2.5 flex-1 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(o => !o)}
              className="lg:hidden fv-btn-ghost h-8 w-8 inline-flex items-center justify-center shrink-0 cursor-pointer"
              aria-label="Toggle navigation menu"
            >
              {mobileNavOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="fv-inset h-8 px-2.5 w-full max-w-sm flex items-center justify-between gap-2 text-left text-xs text-[#656e7d] hover:border-[rgba(255,255,255,0.14)] cursor-pointer"
            >
              <span className="inline-flex items-center gap-2 truncate">
                <Search className="w-3.5 h-3.5 text-[#8c95a4] shrink-0" />
                <span className="truncate">Search items, IDs, or desks…</span>
              </span>
              <kbd className="hidden sm:inline-block px-1.5 py-0.5 rounded bg-[#11141b] border border-[rgba(255,255,255,0.08)] text-[10px] font-medium text-[#8c95a4] shrink-0">
                Ctrl K
              </kbd>
            </button>
          </div>

          {/* Right: Source Toggle, Freshness, Alerts Bell, Refresh */}
          <div className="flex items-center gap-2 shrink-0">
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
                    market.companionOnline ? "bg-[#7fd693]" : "bg-[#656e7d]"
                  }`}
                />
                <span>Local</span>
              </button>
            </div>

            <div
              className="hidden md:inline-flex items-center gap-1.5 h-8 px-2 text-xs text-[#8c95a4]"
              title={freshness.detail}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  market.marketError
                    ? "bg-[#f07a62]"
                    : market.loading
                      ? "bg-[#e5be67] animate-pulse"
                      : freshness.stale
                        ? "bg-[#e5be67]"
                        : "bg-[#7fd693]"
                }`}
              />
              <span className="max-w-[140px] truncate tabular">
                {market.marketError ? "Offline" : freshness.label}
              </span>
            </div>

            <button
              type="button"
              onClick={() => selectView("watchlist")}
              title={
                triggeredAlerts.length > 0
                  ? `Triggered alerts: ${triggeredAlerts.map(a => a.itemName).join(", ")}`
                  : armedAlertCount > 0
                    ? `${armedAlertCount} price ${armedAlertCount === 1 ? "alert" : "alerts"} armed`
                    : "Watchlist price alerts"
              }
              aria-label={
                triggeredAlerts.length > 0
                  ? `${triggeredAlerts.length} price alerts triggered`
                  : armedAlertCount > 0
                    ? `${armedAlertCount} price alerts armed`
                    : "Open Watchlist price alerts"
              }
              className={`h-8 px-2 rounded-[6px] border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                triggeredAlerts.length > 0
                  ? "bg-[#7fd693]/14 text-[#7fd693] border-[#7fd693]/35 hover:bg-[#7fd693]/20"
                  : armedAlertCount > 0
                    ? "bg-[#e5be67]/12 text-[#e5be67] border-[#e5be67]/30 hover:bg-[#e5be67]/18"
                    : "bg-transparent text-[#8c95a4] border-[rgba(255,255,255,0.08)] hover:text-[#f1efe9] hover:border-[rgba(255,255,255,0.14)]"
              }`}
            >
              {triggeredAlerts.length > 0 ? (
                <BellRing className="w-3.5 h-3.5" />
              ) : (
                <Bell className="w-3.5 h-3.5" />
              )}
              {triggeredAlerts.length > 0 ? (
                <span className="tabular">{triggeredAlerts.length}</span>
              ) : armedAlertCount > 0 ? (
                <span className="tabular">{armedAlertCount}</span>
              ) : null}
            </button>

            <button
              type="button"
              onClick={() => (market.source === "local" ? market.pollLocal() : market.loadMarket(true))}
              disabled={market.loading}
              className="fv-btn-ghost h-8 px-2.5 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${market.loading ? "animate-spin" : ""}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
          </div>
        </header>

        {/* Active Desk View */}
        <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-5 py-4 min-w-0">
          {market.marketError && (
            <div className="mb-3 px-3.5 py-2.5 rounded-[6px] bg-[#f07a62]/10 border border-[#f07a62]/30 text-xs text-[#f07a62] flex items-center justify-between gap-3">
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
              <div className="fv-panel py-14 text-center text-xs text-[#8c95a4]">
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
        <footer className="mt-6 border-t border-[rgba(255,255,255,0.08)] py-4 px-5 text-center text-[11px] text-[#656e7d] space-y-1">
          <p>
            <a
              href="https://umbralmarket.com/forever"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#c2a05a] hover:underline"
            >
              Umbral Market
            </a>{" "}
            ·{" "}
            <a
              href="https://forever-ah.com"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#c2a05a] hover:underline"
            >
              Forever AH
            </a>{" "}
            ·{" "}
            <a
              href="https://github.com/erorus/shatari-data"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#c2a05a] hover:underline"
            >
              Shatari / Wowhead
            </a>{" "}
            ·{" "}
            <a
              href="https://gblaku.github.io/wow-forever-kb/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#c2a05a] hover:underline"
            >
              Forever KB
            </a>{" "}
            ·{" "}
            <a
              href="https://azeroth.wiki/forever/map"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#c2a05a] hover:underline"
            >
              Azeroth Wiki
            </a>
          </p>
          <p className="text-[10.5px] text-[#656e7d]/80">
            Vendor Ledger · EU PvP Horde · Verify live listings, stack sizes, and AH deposits in game.
          </p>
        </footer>
      </div>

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
