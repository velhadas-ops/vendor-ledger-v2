import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState
} from "react";
import {
  Bell,
  BellRing,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Menu,
  Radio,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Upload,
  X
} from "lucide-react";
import {
  buildCraftingDeals,
  CRAFTING_CATEGORY_LABELS,
  CRAFTING_SLOT_LABELS,
  dealCraftingCategory,
  dealCraftingSlot,
  isCraftingDealLiquid
} from "./domain/crafting.ts";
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
import { AiCopilotDrawer } from "./components/AiCopilotDrawer.tsx";
import { ItemTooltipLayer } from "./components/ItemTooltipLayer.tsx";
import type { CopilotContext } from "./domain/aiCopilot.ts";
import type { EventsSubTab } from "./views/EventsView.tsx";
import {
  CRAFTING_CATEGORY_ICONS,
  CRAFTING_SLOT_ICONS,
  DESK_ICONS,
  HOUSE_ICONS,
  WowIcon
} from "./components/WowIcon.tsx";
import type { CraftingCategory, CraftingSlot, PriceSourceKey } from "./domain/types.ts";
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
  icon: string;
  isActive: (v: ViewId) => boolean;
}

interface CraftBrowseCounts {
  total: number;
  byCategory: Record<string, number>;
  bySlot: Record<string, number>;
}

const ARMOR_BROWSE_SLOTS: readonly CraftingSlot[] = [
  "head",
  "shoulder",
  "chest",
  "wrist",
  "hands",
  "waist",
  "legs",
  "feet",
  "back",
  "offhand"
];

const WEAPON_BROWSE_SLOTS: readonly CraftingSlot[] = [
  "weapon-1h",
  "weapon-2h",
  "ranged"
];

const LEAF_BROWSE_CATEGORIES: readonly CraftingCategory[] = [
  "bag",
  "consumable",
  "trade-goods",
  "enchant"
];

const ARMOR_BROWSE_SLOT_SET = new Set<CraftingSlot>(ARMOR_BROWSE_SLOTS);
const WEAPON_BROWSE_SLOT_SET = new Set<CraftingSlot>(WEAPON_BROWSE_SLOTS);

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
  const usingLocalScan = Boolean(market.source === "local" && market.localScan);
  const effectiveSource: PriceSourceKey = usingLocalScan ? "local" : "api";

  const [view, setView] = useState<ViewId>(initialViewFromHash);
  const [eventsRequestedTab, setEventsRequestedTab] = useState<EventsSubTab | null>(() =>
    typeof window !== "undefined" && location.hash === "#durotar-supply" ? "durotar" : null
  );
  const [craftingRequestedMode, setCraftingRequestedMode] = useState<CraftingMode | undefined>(undefined);
  const [craftBrowseCategory, setCraftBrowseCategory] = useState<"all" | CraftingCategory>("all");
  const [craftBrowseSlot, setCraftBrowseSlot] = useState<"all" | CraftingSlot>("all");
  const [craftBrowseCounts, setCraftBrowseCounts] = useState<CraftBrowseCounts | null>(null);
  const [armorTreeOpen, setArmorTreeOpen] = useState(false);
  const [weaponsTreeOpen, setWeaponsTreeOpen] = useState(false);
  const [lookupQuery, setLookupQuery] = useState("");
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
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
      if (e.target instanceof Element && e.target.closest("[data-setup-trigger='true']")) {
        return;
      }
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

  useEffect(() => {
    if (!mobileNavOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileNavOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileNavOpen]);

  const selectView = useCallback((next: ViewId) => {
    if (next !== "crafting") setCraftingRequestedMode(undefined);
    setView(next);
    setMobileNavOpen(false);
    const hash = VIEW_TO_HASH[next];
    if (location.hash !== hash) history.replaceState(null, "", hash);
  }, []);

  const openCraftingCooldowns = () => {
    setCraftingRequestedMode("cooldowns");
    setView("crafting");
    setMobileNavOpen(false);
    if (location.hash !== "#crafting") history.replaceState(null, "", "#crafting");
  };

  const handleExternalCraftCategoryChange = useCallback((next: "all" | CraftingCategory) => {
    setCraftBrowseCategory(next);
    if (next === "armor") setArmorTreeOpen(true);
    else if (next === "weapon") setWeaponsTreeOpen(true);
  }, []);

  const handleExternalCraftSlotChange = useCallback((next: "all" | CraftingSlot) => {
    setCraftBrowseSlot(next);
    if (next !== "all") {
      if (ARMOR_BROWSE_SLOT_SET.has(next)) setArmorTreeOpen(true);
      else if (WEAPON_BROWSE_SLOT_SET.has(next)) setWeaponsTreeOpen(true);
    }
  }, []);

  useEffect(() => {
    const onHash = () => {
      if (location.hash === "#durotar-supply") {
        setEventsRequestedTab("durotar");
      }
      const mapped = HASH_TO_VIEW[location.hash];
      if (mapped) {
        if (mapped !== "crafting") setCraftingRequestedMode(undefined);
        setView(mapped);
      }
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setAiOpen(false);
        setPaletteOpen(open => !open);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "i") {
        e.preventDefault();
        setPaletteOpen(false);
        setSetupOpen(false);
        setAiOpen(open => !open);
        return;
      }
      if (
        e.key === "/" &&
        !paletteOpen &&
        !aiOpen &&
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
  }, [paletteOpen, aiOpen]);

  const hordeCraftingDeals = useMemo(() => {
    if (!market.recipeData) return [];
    try {
      return buildCraftingDeals(
        market.recipeData,
        market.activeScan ?? market.onlineScan,
        usingLocalScan ? "local" : "horde",
        {
          itemCatalog: market.itemCatalog,
          vendors: market.vendors,
          sellbacks: market.sellbacks,
          historyMap: market.historyMap,
          houseFloors: market.houseFloors,
          useVendorReagents: prefs.useVendorReagents,
          honoredDiscount: prefs.honoredDiscount
        }
      );
    } catch {
      return [];
    }
  }, [
    market.recipeData,
    market.activeScan,
    market.onlineScan,
    usingLocalScan,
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

  const vendorCatalogCount = useMemo(
    () =>
      market.opportunities.filter(
        i =>
          !ignoredSet.has(i.id) &&
          i.demand >= 1 &&
          (!prefs.hideSpikes || i.anomaly.level !== "spike") &&
          (!prefs.hideAllianceVendors || !i.allianceOnlyVendor)
      ).length,
    [market.opportunities, ignoredSet, prefs.hideSpikes, prefs.hideAllianceVendors]
  );

  const reverseFlipsCount = useMemo(
    () => market.reverseOpportunities.filter(r => !ignoredSet.has(r.id)).length,
    [market.reverseOpportunities, ignoredSet]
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

  const fallbackCraftCounts = useMemo<CraftBrowseCounts>(() => {
    const byCategory: Record<string, number> = {};
    const bySlot: Record<string, number> = {};
    let total = 0;
    for (const d of hordeCraftingDeals) {
      if (d.isBop || ignoredSet.has(d.id)) continue;
      total++;
      const cat = dealCraftingCategory(d);
      const slot = dealCraftingSlot(d);
      byCategory[cat] = (byCategory[cat] || 0) + 1;
      bySlot[slot] = (bySlot[slot] || 0) + 1;
    }
    return { total, byCategory, bySlot };
  }, [hordeCraftingDeals, ignoredSet]);

  const effectiveCraftCounts = craftBrowseCounts ?? fallbackCraftCounts;

  const getBrowseSlotCount = (slot: CraftingSlot): number => {
    if (craftBrowseCounts) return craftBrowseCounts.bySlot[slot] ?? 0;
    return fallbackCraftCounts.bySlot[slot] ?? 0;
  };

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

  const filteredSniperPool = useMemo(
    () =>
      filterSniperDeals(sniperDeals, {
        hotOnly: false,
        minProfitGold: "1",
        minDiscountPct: "15",
        minSaleRatePct: "15",
        ignoredIds: ignoredSet
      }),
    [sniperDeals, ignoredSet]
  );

  const hotSniperCount = filteredSniperPool.length;

  const flipsHighlights = useMemo(() => {
    let bestCraft: (typeof hordeCraftingDeals)[number] | null = null;
    for (const deal of hordeCraftingDeals) {
      if (ignoredSet.has(deal.id) || deal.isBop) continue;
      if (deal.profit === null || deal.profit <= 0) continue;
      if (prefs.hideSpikes && deal.anomaly.level === "spike") continue;
      if (!isCraftingDealLiquid(deal)) continue;
      if (!bestCraft || deal.profit > (bestCraft.profit ?? 0)) {
        bestCraft = deal;
      }
    }

    const bestSniper = filteredSniperPool[0] ?? null;

    return {
      topCraft: bestCraft
        ? {
            name: bestCraft.name,
            icon: bestCraft.icon,
            profit: bestCraft.profit ?? 0,
            quality: bestCraft.quality ?? 1
          }
        : null,
      topSniper: bestSniper
        ? {
            name: bestSniper.name,
            icon: bestSniper.icon,
            profit: bestSniper.profit,
            quality: bestSniper.quality
          }
        : null
    };
  }, [hordeCraftingDeals, ignoredSet, prefs.hideSpikes, filteredSniperPool]);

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
      icon: DESK_ICONS.trade,
      isActive: v => v === "trade" || v === "opportunities" || v === "reverse"
    },
    {
      id: "crafting",
      label: "Crafting",
      count: profitableCraftingCount,
      icon: DESK_ICONS.crafting,
      isActive: v => v === "crafting"
    },
    {
      id: "cross",
      label: "Cross-House",
      count: realisticCrossHouseCount,
      icon: DESK_ICONS.cross,
      isActive: v => v === "cross"
    },
    {
      id: "sniper",
      label: "Sniper",
      count: hotSniperCount,
      icon: DESK_ICONS.sniper,
      isActive: v => v === "sniper"
    },
    {
      id: "events",
      label: "Rep & Events",
      count: darkmoonReport.buyNowCount || undefined,
      icon: DESK_ICONS.events,
      isActive: v => v === "events"
    },
    {
      id: "timing",
      label: "Sell Timing",
      count: seasonalityReport.categories[0]?.bestSellDay?.label || undefined,
      icon: DESK_ICONS.timing,
      isActive: v => v === "timing"
    }
  ];

  const utilityDesks: NavRow[] = [
    {
      id: "goal",
      label: "Gold Goal",
      count: prefs.goldGoal.targetGold ? `${prefs.goldGoal.targetGold}g` : undefined,
      icon: DESK_ICONS.goal,
      isActive: v => v === "goal"
    },
    {
      id: "ledger",
      label: "My Ledger",
      count: ledgerSummary.openCount || undefined,
      icon: DESK_ICONS.ledger,
      isActive: v => v === "ledger"
    },
    {
      id: "watchlist",
      label: "Watchlist",
      count: prefs.watchlistIds.length || undefined,
      icon: DESK_ICONS.watchlist,
      isActive: v => v === "watchlist"
    },
    {
      id: "lookup",
      label: "Item Lookup",
      icon: DESK_ICONS.lookup,
      isActive: v => v === "lookup"
    }
  ];

  const activeSetupCount =
    Number(prefs.honoredDiscount) +
    Number(prefs.useVendorReagents) +
    Number(prefs.hideAllianceVendors) +
    Number(prefs.hideSpikes) +
    Number(prefs.arcaneSalvager);

  const handleGlobalSearch = useCallback(
    (q: string) => {
      setLookupQuery(q);
      selectView("lookup");
    },
    [selectView]
  );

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

  const setCraftingFilters = useCallback(
    (opts: {
      mode?: "all" | "ah" | "de" | "cooldowns";
      category?: "all" | CraftingCategory;
      slot?: "all" | CraftingSlot;
    }) => {
      if (opts.mode !== undefined) setCraftingRequestedMode(opts.mode);
      if (opts.category !== undefined) handleExternalCraftCategoryChange(opts.category);
      if (opts.slot !== undefined) handleExternalCraftSlotChange(opts.slot);
    },
    [handleExternalCraftCategoryChange, handleExternalCraftSlotChange]
  );

  const setEventsTabFromCopilot = useCallback((tab: "darkmoon" | "durotar") => {
    setEventsRequestedTab(tab === "darkmoon" ? "plays" : "durotar");
  }, []);

  const copilotCtx = useMemo<CopilotContext>(
    () => ({
      lookupItems: market.lookupItems,
      opportunities: market.opportunities,
      reverseOpportunities: market.reverseOpportunities,
      hordeCraftingDeals,
      craftDeShuffles,
      crossHouseDeals: market.crossHouseDeals,
      sniperDeals,
      disenchantSnipes,
      bwDisenchantSnipes,
      rareVendorSpawns,
      durotarSupplyReport: durotarReport,
      darkmoonReport,
      vendors: market.vendors,
      houseFloors: market.houseFloors,
      historyMap: market.historyMap,
      prefs: {
        honoredDiscount: prefs.honoredDiscount,
        useVendorReagents: prefs.useVendorReagents,
        arcaneSalvager: prefs.arcaneSalvager,
        hideSpikes: prefs.hideSpikes,
        hideAllianceVendors: prefs.hideAllianceVendors
      },
      snapshotMeta: {
        source: effectiveSource,
        ts: (market.activeScan ?? market.onlineScan)?.ts ?? null,
        trackedCount: trackedItemsCount
      },
      actions: {
        navigateView: selectView,
        setCraftingFilters,
        openLookup: handleGlobalSearch,
        setEventsTab: setEventsTabFromCopilot
      }
    }),
    [
      market.lookupItems,
      market.opportunities,
      market.reverseOpportunities,
      hordeCraftingDeals,
      craftDeShuffles,
      market.crossHouseDeals,
      sniperDeals,
      disenchantSnipes,
      bwDisenchantSnipes,
      rareVendorSpawns,
      durotarReport,
      darkmoonReport,
      market.vendors,
      market.houseFloors,
      market.historyMap,
      prefs.honoredDiscount,
      prefs.useVendorReagents,
      prefs.arcaneSalvager,
      prefs.hideSpikes,
      prefs.hideAllianceVendors,
      market.source,
      effectiveSource,
      market.activeScan,
      market.onlineScan,
      trackedItemsCount,
      selectView,
      setCraftingFilters,
      handleGlobalSearch,
      setEventsTabFromCopilot
    ]
  );
  const liveDealsCount =
    fastFlipsCount + profitableCraftingCount + realisticCrossHouseCount + hotSniperCount;

  const deskProfitableCount: number | null =
    view === "crafting"
      ? profitableCraftingCount
      : view === "cross"
        ? realisticCrossHouseCount
        : view === "sniper"
          ? hotSniperCount
          : view === "events"
            ? darkmoonReport.buyNowCount
            : view === "timing"
              ? seasonalityReport.swings.length
              : view === "reverse"
                ? reverseFlipsCount
                : view === "opportunities"
                  ? vendorCatalogCount
                  : view === "trade"
                    ? fastFlipsCount
                    : null;

  const activeBrowseBadge = useMemo(() => {
    if (view !== "crafting") return null;
    if (craftBrowseSlot !== "all") {
      const slotCount = getBrowseSlotCount(craftBrowseSlot);
      return `${CRAFTING_SLOT_LABELS[craftBrowseSlot]} (${slotCount.toLocaleString()})`;
    }
    if (craftBrowseCategory !== "all") {
      const catCount = effectiveCraftCounts.byCategory[craftBrowseCategory] ?? 0;
      return `${CRAFTING_CATEGORY_LABELS[craftBrowseCategory]} (${catCount.toLocaleString()})`;
    }
    return null;
  }, [view, craftBrowseSlot, craftBrowseCategory, effectiveCraftCounts, craftBrowseCounts, fallbackCraftCounts]);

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
    const base = `BLIZZARD UPDATE · ${ageMin < 1 ? "just now" : `${ageMin}m ago`}`;
    if (market.ahpriceOverlay.count > 0) {
      return `${base} · +${market.ahpriceOverlay.count.toLocaleString()} LIVE`;
    }
    if (
      market.ahpriceStatus.state !== "idle" &&
      market.ahpriceStatus.state !== "loading" &&
      market.ahpriceStatus.state !== "ok"
    ) {
      return `${base} · AHPRICE ${market.ahpriceStatus.state.toUpperCase()}`;
    }
    return base;
  }, [
    market.marketError,
    market.source,
    market.localModified,
    market.onlineScan,
    market.loading,
    market.ahpriceOverlay.count,
    market.ahpriceStatus.state,
    nowMs
  ]);

  const telemetryDetail = useMemo(() => {
    const parts = [freshness.detail];
    if (market.source === "api") {
      if (market.ahpriceOverlay.count > 0) {
        parts.push(`ahprice.com overlay: +${market.ahpriceOverlay.count.toLocaleString()} fresher floors`);
      } else if (
        market.ahpriceStatus.state !== "idle" &&
        market.ahpriceStatus.state !== "loading" &&
        market.ahpriceStatus.state !== "ok"
      ) {
        parts.push(`ahprice.com ${market.ahpriceStatus.state}: ${market.ahpriceStatus.error ?? "unavailable"}`);
      }
    }
    if (market.catalogWarning) {
      parts.push(`Catalog warning: ${market.catalogWarning}`);
    }
    return parts.filter(Boolean).join(" | ");
  }, [freshness.detail, market.source, market.ahpriceOverlay.count, market.ahpriceStatus, market.catalogWarning]);

  const hordeRowCount = (market.activeScan ?? market.onlineScan)?.rows.length ?? 0;
  const allianceRowCount = market.houseScans?.alliance?.rows.length ?? 0;
  const bwRowCount = market.houseScans?.neutral?.rows.length ?? 0;

  const renderNavItem = (item: NavRow) => {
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
        className={`fv-teal-nav-item w-full h-8 px-2.5 rounded-[7px] font-ui text-[12.5px] flex items-center justify-between gap-2 cursor-pointer ${
          active ? "fv-teal-nav-active font-semibold" : "font-medium"
        }`}
      >
        <span className="flex items-center gap-2.5 min-w-0">
          <WowIcon icon={item.icon} size={18} ring={active ? "teal" : "bronze"} />
          <span className="truncate">{item.label}</span>
        </span>
        <span className="flex items-center gap-1.5 shrink-0">
          {isWatchlist && (triggeredAlerts.length > 0 || armedAlertCount > 0) && (
            <span
              className={`inline-flex items-center gap-0.5 px-1.5 py-[1px] rounded-full text-[10px] font-semibold tabular leading-tight ${
                triggeredAlerts.length > 0
                  ? "bg-[#7fd693]/18 text-[#7fd693]"
                  : "bg-[#f3c95f]/14 text-[#f3c95f]"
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
          {item.count !== undefined && (
            <span
              className={`text-[11px] font-mono-num tabular ${
                active ? "text-[#ffdf8e] font-semibold" : "text-[#978a73]"
              }`}
            >
              {typeof item.count === "number" ? item.count.toLocaleString() : item.count}
            </span>
          )}
          {active && (
            <span
              aria-hidden="true"
              className="text-[9px] leading-none text-[#f3c95f] drop-shadow-[0_0_6px_rgba(243,201,95,0.85)]"
            >
              ◆
            </span>
          )}
        </span>
      </button>
    );
  };

  const renderExpandableBrowseGroup = (
    cat: "armor" | "weapon",
    label: string,
    slots: readonly CraftingSlot[],
    expanded: boolean,
    setExpanded: (fn: (prev: boolean) => boolean) => void,
    isMobileDrawer: boolean
  ) => {
    const isParentActive = craftBrowseCategory === cat;
    const catCount = effectiveCraftCounts.byCategory[cat] ?? 0;

    return (
      <div key={cat}>
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => {
            if (!expanded) {
              setExpanded(() => true);
              setCraftBrowseCategory(cat);
              setCraftBrowseSlot("all");
            } else if (craftBrowseCategory !== cat || craftBrowseSlot !== "all") {
              setCraftBrowseCategory(cat);
              setCraftBrowseSlot("all");
            } else {
              setExpanded(v => !v);
            }
          }}
          className={`w-full h-7 px-2 rounded-[6px] font-ui text-[12px] flex items-center justify-between gap-1.5 cursor-pointer ${
            isParentActive ? "fv-browse-row-active" : "fv-browse-row font-medium"
          }`}
        >
          <span className="flex items-center gap-2 min-w-0">
            <WowIcon
              icon={CRAFTING_CATEGORY_ICONS[cat]}
              size={16}
              ring={isParentActive ? "teal" : "bronze"}
            />
            <span className="truncate">{label}</span>
            {expanded ? (
              <ChevronDown className="w-3 h-3 text-[#5fb9ee] shrink-0" />
            ) : (
              <ChevronRight className="w-3 h-3 text-[#978a73] shrink-0" />
            )}
          </span>
          <span
            className={`text-[10.5px] font-mono-num tabular shrink-0 ${
              isParentActive ? "text-[#5fb9ee] font-semibold" : "text-[#6e6354]"
            }`}
          >
            {catCount.toLocaleString()}
          </span>
        </button>

        {expanded && (
          <div
            role="group"
            aria-label={`${label} slots`}
            className="mt-0.5 mb-1 ml-3.5 pl-2.5 border-l border-[rgba(214,177,120,0.16)] space-y-0.5"
          >
            {slots.map(slot => {
              const slotActive = craftBrowseSlot === slot && craftBrowseCategory === cat;
              const slotCount = getBrowseSlotCount(slot);
              return (
                <button
                  key={slot}
                  type="button"
                  onClick={() => {
                    setCraftBrowseCategory(cat);
                    setCraftBrowseSlot(slot);
                    if (isMobileDrawer) setMobileNavOpen(false);
                  }}
                  aria-current={slotActive ? "true" : undefined}
                  className={`w-full h-[26px] px-2 rounded-[5px] font-ui text-[11.5px] flex items-center justify-between gap-1.5 cursor-pointer ${
                    slotActive ? "fv-browse-child-active" : "fv-browse-child font-medium"
                  }`}
                >
                  <span className="flex items-center gap-1.5 min-w-0">
                    <WowIcon
                      icon={CRAFTING_SLOT_ICONS[slot]}
                      size={16}
                      ring={slotActive ? "teal" : "bronze"}
                    />
                    <span className="truncate">{CRAFTING_SLOT_LABELS[slot]}</span>
                  </span>
                  <span
                    className={`text-[10.5px] font-mono-num tabular shrink-0 ${
                      slotActive ? "text-[#ffdf8e] font-semibold" : "text-[#6e6354]"
                    }`}
                  >
                    {slotCount.toLocaleString()}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  const renderSidebarBody = (isMobileDrawer: boolean) => (
    <>
      {/* Top Brand Block: Floating Borderless Transparent Heraldic Crest */}
      <div className="relative px-3.5 pt-3 pb-2.5 border-b border-[rgba(214,177,120,0.1)] flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => selectView("trade")}
          className="flex items-center gap-2.5 text-left cursor-pointer group min-w-0"
        >
          <img
            src="./assets/vendor-ledger-logo.png"
            alt="Vendor Ledger"
            className="w-11 h-11 object-contain select-none shrink-0 drop-shadow-[0_6px_18px_rgba(0,0,0,0.85)]"
          />
          <div className="min-w-0">
            <div className="font-display text-[14px] font-bold tracking-[0.04em] uppercase text-[#f3e9d7] group-hover:text-[#ffdf8e] transition-colors truncate leading-tight">
              VENDOR LEDGER
            </div>
            <div className="mt-1 inline-flex items-center gap-1.5 text-[10.5px] font-ui font-semibold tracking-[0.02em] text-[#978a73] leading-tight">
              <span className="relative flex h-1.5 w-1.5 shrink-0">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#e0503f] opacity-70" />
                <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-[#e0503f] shadow-[0_0_6px_rgba(224,80,63,0.75)]" />
              </span>
              <span>EU PvP · Horde</span>
            </div>
          </div>
        </button>

        {isMobileDrawer && (
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            className="p-1.5 rounded-[6px] text-[#978a73] hover:text-[#f3e9d7] hover:bg-[#1b1612] cursor-pointer shrink-0"
            aria-label="Close navigation menu"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Navigation Groups */}
      <div className="flex-1 overflow-y-auto px-2.5 py-2.5 space-y-2.5 no-scrollbar">
        <div>
          <div className="px-2 pb-1 font-ui text-[10px] font-bold tracking-[0.12em] uppercase text-[#6e6354]">
            MARKET DESKS
          </div>
          <nav aria-label="Market desks" className="space-y-0.5">
            {primaryDesks.map(renderNavItem)}
          </nav>
        </div>

        {view === "crafting" && (
          <>
            <div className="fv-bronze-divider mx-1" />

            <div>
              <div className="px-2 pb-1.5 flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-ui text-[10.5px] font-bold tracking-[0.09em] uppercase text-[#c9a36b]">
                  <span
                    aria-hidden="true"
                    className="text-[9px] text-[#5fb9ee] drop-shadow-[0_0_6px_rgba(95,185,238,0.7)]"
                  >
                    ◆
                  </span>
                  <span>BROWSE</span>
                </span>
                {(craftBrowseCategory !== "all" || craftBrowseSlot !== "all") && (
                  <button
                    type="button"
                    onClick={() => {
                      setCraftBrowseCategory("all");
                      setCraftBrowseSlot("all");
                    }}
                    className="font-ui text-[10px] font-semibold text-[#5fb9ee] hover:text-[#ffdf8e] cursor-pointer"
                  >
                    Reset
                  </button>
                )}
              </div>

              <div role="tree" aria-label="Recipe categories" className="space-y-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setCraftBrowseCategory("all");
                    setCraftBrowseSlot("all");
                    if (isMobileDrawer) setMobileNavOpen(false);
                  }}
                  aria-current={craftBrowseCategory === "all" && craftBrowseSlot === "all" ? "true" : undefined}
                  className={`w-full h-7 px-2 rounded-[6px] font-ui text-[12px] flex items-center justify-between gap-1.5 cursor-pointer ${
                    craftBrowseCategory === "all" && craftBrowseSlot === "all"
                      ? "fv-browse-row-active"
                      : "fv-browse-row font-medium"
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <WowIcon
                      icon={CRAFTING_CATEGORY_ICONS.all}
                      size={16}
                      ring={craftBrowseCategory === "all" && craftBrowseSlot === "all" ? "teal" : "bronze"}
                    />
                    <span className="truncate">All Recipes</span>
                  </span>
                  <span
                    className={`text-[10.5px] font-mono-num tabular shrink-0 ${
                      craftBrowseCategory === "all" && craftBrowseSlot === "all"
                        ? "text-[#5fb9ee] font-semibold"
                        : "text-[#6e6354]"
                    }`}
                  >
                    {effectiveCraftCounts.total.toLocaleString()}
                  </span>
                </button>

                {renderExpandableBrowseGroup(
                  "armor",
                  CRAFTING_CATEGORY_LABELS.armor,
                  ARMOR_BROWSE_SLOTS,
                  armorTreeOpen,
                  setArmorTreeOpen,
                  isMobileDrawer
                )}

                {renderExpandableBrowseGroup(
                  "weapon",
                  CRAFTING_CATEGORY_LABELS.weapon,
                  WEAPON_BROWSE_SLOTS,
                  weaponsTreeOpen,
                  setWeaponsTreeOpen,
                  isMobileDrawer
                )}

                {LEAF_BROWSE_CATEGORIES.map(cat => {
                  const active = craftBrowseCategory === cat;
                  const count = effectiveCraftCounts.byCategory[cat] ?? 0;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => {
                        setCraftBrowseCategory(cat);
                        setCraftBrowseSlot("all");
                        if (isMobileDrawer) setMobileNavOpen(false);
                      }}
                      aria-current={active ? "true" : undefined}
                      className={`w-full h-7 px-2 rounded-[6px] font-ui text-[12px] flex items-center justify-between gap-1.5 cursor-pointer ${
                        active ? "fv-browse-row-active" : "fv-browse-row font-medium"
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <WowIcon
                          icon={CRAFTING_CATEGORY_ICONS[cat]}
                          size={16}
                          ring={active ? "teal" : "bronze"}
                        />
                        <span className="truncate">{CRAFTING_CATEGORY_LABELS[cat]}</span>
                      </span>
                      <span
                        className={`text-[10.5px] font-mono-num tabular shrink-0 ${
                          active ? "text-[#5fb9ee] font-semibold" : "text-[#6e6354]"
                        }`}
                      >
                        {count.toLocaleString()}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </>
        )}

        <div className="fv-bronze-divider mx-1" />

        <div>
          <div className="px-2 pb-1 font-ui text-[10px] font-bold tracking-[0.12em] uppercase text-[#6e6354]">
            UTILITIES
          </div>
          <nav aria-label="Utility desks" className="space-y-0.5">
            {utilityDesks.map(renderNavItem)}
          </nav>
        </div>
      </div>

      {/* Single Bottom Dock: Online | Local + Quick Toggles */}
      <div className="px-2.5 py-2.5 border-t border-[rgba(214,177,120,0.1)] bg-[#0e0b09]/85 space-y-2">
        <div
          className="grid grid-cols-2 p-0.5 rounded-[7px] bg-[#0b0908] border border-[rgba(214,177,120,0.14)] text-[11.5px] font-ui font-semibold"
          role="group"
          aria-label="Price data source"
        >
          <button
            type="button"
            onClick={() => market.setSource("api")}
            title={freshness.detail}
            className={`h-7 px-2 rounded-[5px] inline-flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
              market.source === "api"
                ? "bg-gradient-to-b from-[rgba(56,156,216,0.34)] to-[rgba(20,76,112,0.58)] border border-[rgba(95,185,238,0.48)] text-[#eef8ff] shadow-[0_0_12px_-3px_rgba(45,155,220,0.45)]"
                : "text-[#978a73] border border-transparent hover:text-[#f3e9d7]"
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                market.marketError
                  ? "bg-[#e06253]"
                  : market.loading || freshness.stale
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
            className={`h-7 px-2 rounded-[5px] inline-flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
              market.source === "local"
                ? "bg-[rgba(243,201,95,0.16)] border border-[rgba(243,201,95,0.44)] text-[#ffdf8e]"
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

        <div className="flex flex-wrap gap-1" role="group" aria-label="Quick trading modifiers">
          <button
            type="button"
            onClick={toggleHonored}
            aria-pressed={prefs.honoredDiscount}
            className={`px-2 py-1 rounded-[5px] font-ui text-[10px] font-semibold cursor-pointer transition-colors border ${
              prefs.honoredDiscount
                ? "bg-[#f3c95f]/15 border-[#f3c95f]/40 text-[#ffdf8e]"
                : "bg-[#16120e] border-[rgba(214,177,120,0.1)] text-[#7c705d] hover:text-[#cdbfa7]"
            }`}
          >
            Honored -10%
          </button>
          <button
            type="button"
            onClick={toggleVendorReagents}
            aria-pressed={prefs.useVendorReagents}
            className={`px-2 py-1 rounded-[5px] font-ui text-[10px] font-semibold cursor-pointer transition-colors border ${
              prefs.useVendorReagents
                ? "bg-[#7fd693]/14 border-[#7fd693]/35 text-[#8fc79c]"
                : "bg-[#16120e] border-[rgba(214,177,120,0.1)] text-[#7c705d] hover:text-[#cdbfa7]"
            }`}
          >
            Vendor Mats
          </button>
          <button
            type="button"
            onClick={toggleArcaneSalvager}
            aria-pressed={prefs.arcaneSalvager}
            title="50% chance for +1 extra Dust or Essence on Dust/Essence DE rolls (+0.5 expected)"
            className={`px-2 py-1 rounded-[5px] font-ui text-[10px] font-semibold cursor-pointer transition-colors border ${
              prefs.arcaneSalvager
                ? "bg-[#5fb9ee]/16 border-[#5fb9ee]/40 text-[#a6dcfb]"
                : "bg-[#16120e] border-[rgba(214,177,120,0.1)] text-[#7c705d] hover:text-[#cdbfa7]"
            }`}
          >
            Arcane Salvager
          </button>
        </div>
      </div>
    </>
  );

  return (
    <div className="min-h-dvh flex bg-transparent text-[#f3e9d7]">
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

      {/* Desktop Fixed 244px Left Navigation Rail */}
      <aside
        aria-label="Primary navigation"
        className="hidden lg:flex lg:flex-col lg:w-[244px] lg:shrink-0 lg:sticky lg:top-0 lg:h-dvh bg-[#100d0b] border-r border-[rgba(214,177,120,0.11)] select-none"
      >
        {renderSidebarBody(false)}
      </aside>

      {/* Collapsible Mobile Drawer (< lg) */}
      {mobileNavOpen && (
        <>
          <div
            className="fixed inset-0 z-40 bg-black/75 backdrop-blur-xs lg:hidden"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
          <aside
            aria-label="Mobile navigation"
            className="fixed inset-y-0 left-0 z-50 w-[244px] flex flex-col bg-[#100d0b] border-r border-[rgba(214,177,120,0.18)] shadow-[0_24px_56px_rgba(0,0,0,0.95)] lg:hidden"
          >
            {renderSidebarBody(true)}
          </aside>
        </>
      )}

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar 1: Slim 44px Sticky Command Bar */}
        <header className="sticky top-0 z-30 h-11 bg-[#0c0a09]/92 backdrop-blur-md border-b border-[rgba(214,177,120,0.12)]">
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-full flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <button
                type="button"
                onClick={() => setMobileNavOpen(o => !o)}
                className="lg:hidden fv-btn-ghost h-8 w-8 inline-flex items-center justify-center shrink-0 cursor-pointer"
                aria-label="Toggle navigation menu"
                aria-expanded={mobileNavOpen}
              >
                {mobileNavOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
              </button>

              <button
                type="button"
                onClick={() => setPaletteOpen(true)}
                className="fv-inset h-[30px] px-2.5 flex-1 min-w-0 max-w-[360px] flex items-center justify-between gap-2 text-left text-xs text-[#978a73] hover:border-[rgba(214,177,120,0.28)] hover:text-[#cdbfa7] overflow-hidden cursor-pointer"
              >
                <span className="inline-flex items-center gap-2 min-w-0 truncate">
                  <Search className="w-3.5 h-3.5 text-[#c9a36b] shrink-0" />
                  <span className="truncate">Search items, IDs, recipes, or desks…</span>
                </span>
                <span className="inline-flex items-center gap-1 shrink-0">
                  <kbd className="px-1.5 py-0.5 rounded bg-[#191410] border border-[rgba(214,177,120,0.18)] text-[10px] font-mono-num font-medium text-[#978a73]">
                    /
                  </kbd>
                  <kbd className="hidden md:inline-block px-1.5 py-0.5 rounded bg-[#191410] border border-[rgba(214,177,120,0.18)] text-[10px] font-mono-num font-medium text-[#978a73]">
                    Ctrl K
                  </kbd>
                </span>
              </button>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {/* WoW-Icon House Switcher */}
              <div
                className="hidden sm:inline-flex items-center gap-0.5 p-0.5 rounded-[7px] bg-[#0d0b09] border border-[rgba(214,177,120,0.14)]"
                role="group"
                aria-label="Tracked auction houses"
              >
                <span
                  title={`EU PvP Horde (Primary) · ${hordeRowCount.toLocaleString()} listings indexed`}
                  className="h-[26px] px-2.5 rounded-[5px] inline-flex items-center gap-1.5 font-ui text-[11.5px] font-semibold bg-gradient-to-b from-[#e0503f]/24 to-[#701c16]/42 border border-[#e0503f]/48 text-[#ffece8]"
                >
                  <WowIcon icon={HOUSE_ICONS.horde} size={15} ring="horde" />
                  <span>Horde</span>
                </span>
                <span
                  title={`EU PvP Alliance · ${allianceRowCount.toLocaleString()} listings tracked for floor cross-check`}
                  className="h-[26px] px-2 xl:px-2.5 rounded-[5px] inline-flex items-center gap-1.5 font-ui text-[11.5px] font-medium text-[#9bc8ff]"
                >
                  <WowIcon icon={HOUSE_ICONS.alliance} size={15} ring="alliance" />
                  <span className="hidden xl:inline">Alliance</span>
                </span>
                <span
                  title={`Booty Bay Neutral (Blackwater) · ${bwRowCount.toLocaleString()} listings tracked`}
                  className="h-[26px] px-2 xl:px-2.5 rounded-[5px] inline-flex items-center gap-1.5 font-ui text-[11.5px] font-medium text-[#f5cf7f]"
                >
                  <WowIcon icon={HOUSE_ICONS.neutral} size={15} ring="neutral" />
                  <span className="hidden xl:inline">Blackwater</span>
                </span>
              </div>

              {/* Glowing Blue-Teal SETUP CTA */}
              <div ref={setupRef} className="relative shrink-0">
                <button
                  type="button"
                  onClick={() => setSetupOpen(o => !o)}
                  aria-expanded={setupOpen}
                  aria-haspopup="dialog"
                  className="fv-teal-cta h-[30px] px-2.5 sm:px-3 rounded-[6px] font-ui text-[11.5px] font-bold tracking-[0.06em] uppercase inline-flex items-center gap-1.5 cursor-pointer"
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
                    className="absolute right-0 top-[calc(100%+8px)] z-40 w-[300px] sm:w-[320px] rounded-[10px] bg-[#14100d] border border-[rgba(214,177,120,0.26)] shadow-[0_24px_48px_-12px_rgba(0,0,0,0.95),0_0_24px_-8px_rgba(95,185,238,0.28),inset_0_1px_0_rgba(255,223,142,0.12)] p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2 pb-2.5 mb-2.5 border-b border-[rgba(214,177,120,0.14)]">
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

                    <div className="pt-2.5 mt-2.5 border-t border-[rgba(214,177,120,0.12)] space-y-1.5">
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

              <button
                type="button"
                onClick={() => {
                  setSetupOpen(false);
                  setAiOpen(o => !o);
                }}
                aria-expanded={aiOpen}
                aria-label="Ask AI Market Copilot"
                className={`h-[30px] px-2 sm:px-2.5 rounded-[6px] font-ui text-[11.5px] font-semibold inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap border cursor-pointer transition-colors ${
                  aiOpen
                    ? "bg-[#144c70]/65 border-[#5fb9ee]/70 text-[#eef8ff] shadow-[0_0_16px_-4px_rgba(95,185,238,0.55)]"
                    : "bg-[#14100d] border-[rgba(95,185,238,0.34)] text-[#d8f1ff] hover:border-[#5fb9ee]/65 hover:bg-[#144c70]/35"
                }`}
              >
                <Sparkles className="w-3.5 h-3.5 text-[#5fb9ee] shrink-0" />
                <span>Ask AI</span>
                <kbd className="hidden md:inline-block px-1 py-[1px] rounded bg-[#0d0b09] border border-[rgba(214,177,120,0.18)] text-[10px] font-mono-num font-medium text-[#978a73]">
                  Ctrl I
                </kbd>
              </button>

              <button
                type="button"
                onClick={() => (market.source === "local" ? market.pollLocal() : market.loadMarket(true))}
                disabled={market.loading}
                aria-label="Refresh market feed"
                className="fv-btn-ghost h-[30px] px-2 sm:px-2.5 text-xs font-ui font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${market.loading ? "animate-spin" : ""}`} />
                <span className="hidden sm:inline">Refresh</span>
              </button>
            </div>
          </div>
        </header>

        {/* Top Bar 2: Full-Presence ~156px Luminous Painted Citadel Hero Header */}
        <section className="relative w-full min-h-[156px] overflow-hidden bg-[#0b0908] flex items-center">
          <img
            src="./assets/hero-banner.png"
            alt=""
            className="absolute inset-0 w-full h-full object-cover pointer-events-none select-none"
            style={{ objectPosition: "60% 35%" }}
          />
          <div aria-hidden="true" className="fv-hero-overlay absolute inset-0 pointer-events-none" />

          <div className="relative z-10 w-full max-w-[1440px] mx-auto px-4 sm:px-6 py-4 flex items-center justify-between gap-4">
            {/* Left Hero Lockup: Floating Crest + Bronze Hairline + Gold Cinzel H1 */}
            <div className="flex items-center gap-4 min-w-0 flex-1">
              <img
                src="./assets/vendor-ledger-logo.png"
                alt="Vendor Ledger"
                className="hidden sm:block w-[76px] h-[76px] object-contain select-none shrink-0"
                style={{
                  filter:
                    "drop-shadow(0 6px 18px rgba(0, 0, 0, 0.85)) drop-shadow(0 0 14px rgba(243, 201, 95, 0.28))"
                }}
              />
              <span
                aria-hidden="true"
                className="hidden sm:block w-px h-14 bg-gradient-to-b from-transparent via-[rgba(214,177,120,0.38)] to-transparent shrink-0"
              />
              <div className="min-w-0 flex-1">
                <div className="font-ui text-[10.5px] font-bold tracking-[0.16em] uppercase text-[#c9a36b] flex items-center gap-1.5">
                  <span aria-hidden="true" className="text-[#5fb9ee] text-[9px]">◆</span>
                  <span>VENDOR LEDGER · EU PVP · HORDE</span>
                </div>
                <div className="mt-0.5 flex flex-wrap items-baseline gap-2.5 min-w-0">
                  <h1 className="fv-hero-title text-[28px] sm:text-[34px] font-bold leading-[1.06] tracking-[0.03em] uppercase truncate">
                    {heroMeta.title}
                  </h1>
                  {activeBrowseBadge && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[rgba(20,76,112,0.52)] border border-[rgba(95,185,238,0.42)] text-[11px] font-ui font-semibold text-[#cceaff]">
                      {activeBrowseBadge}
                    </span>
                  )}
                </div>
                <p className="text-[12.5px] text-[#cdbfa7] leading-snug mt-1 max-w-xl line-clamp-2">
                  {heroMeta.subtitle}
                </p>
              </div>
            </div>

            {/* Right: Frosted Dark-Glass Telemetry Card */}
            <div className="hidden md:block rounded-[10px] bg-[#0d0b09]/74 backdrop-blur-md border border-[rgba(214,177,120,0.22)] shadow-[0_14px_32px_-10px_rgba(0,0,0,0.9),inset_0_1px_0_rgba(255,223,142,0.1)] px-3.5 py-2.5 shrink-0 md:min-w-[264px] lg:min-w-[288px] xl:min-w-[316px]">
              <div className="grid grid-cols-3 gap-3 items-center">
                <div>
                  <div className="font-ui text-[9.5px] font-bold tracking-[0.11em] uppercase text-[#978a73]">
                    ITEMS TRACKED
                  </div>
                  <div className="font-mono-num text-[15px] font-semibold text-[#f3e9d7] leading-tight mt-0.5">
                    {trackedItemsCount.toLocaleString()}
                  </div>
                </div>
                <div className="pl-3 border-l border-[rgba(214,177,120,0.14)]">
                  <div className="font-ui text-[9.5px] font-bold tracking-[0.11em] uppercase text-[#978a73]">
                    LIVE DEALS
                  </div>
                  <div className="font-mono-num text-[15px] font-semibold text-[#ffdf8e] leading-tight mt-0.5">
                    {liveDealsCount.toLocaleString()}
                  </div>
                </div>
                <div className="pl-3 border-l border-[rgba(214,177,120,0.14)]">
                  <div className="font-ui text-[9.5px] font-bold tracking-[0.11em] uppercase text-[#978a73]">
                    PROFITABLE
                  </div>
                  <div className="font-mono-num text-[15px] font-semibold text-[#7fd693] leading-tight mt-0.5">
                    {deskProfitableCount !== null ? deskProfitableCount.toLocaleString() : "—"}
                  </div>
                </div>
              </div>

              <div
                className="mt-2 pt-1.5 border-t border-[rgba(214,177,120,0.14)] flex items-center gap-2 text-[10px] font-ui font-semibold tracking-[0.06em] uppercase text-[#cdbfa7]"
                title={telemetryDetail}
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

        {/* Main Active Desk Area */}
        <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 pt-0 pb-5 min-w-0">
          {market.marketError && (
            <div className="mt-3 mb-3 px-3.5 py-2.5 rounded-[6px] bg-[#e06253]/10 border border-[#e06253]/30 text-xs text-[#e06253] flex items-center justify-between gap-3">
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
              highlights={flipsHighlights}
              onNavigate={selectView}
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
                isLocalLiveScan={usingLocalScan}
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
                  setCraftBrowseCategory("all");
                  setCraftBrowseSlot("all");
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
                isLocalLiveScan={usingLocalScan}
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
                hasSidebarBrowse={true}
                externalCategory={craftBrowseCategory}
                externalSlot={craftBrowseSlot}
                onExternalCategoryChange={handleExternalCraftCategoryChange}
                onExternalSlotChange={handleExternalCraftSlotChange}
                onBrowseCounts={setCraftBrowseCounts}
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
                priceSource={effectiveSource}
                snapshotTs={(market.activeScan ?? market.onlineScan)?.ts ?? null}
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
        <footer className="mt-6 border-t border-[rgba(214,177,120,0.11)] py-4 px-5 text-center text-[11px] text-[#6e6354] space-y-1">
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
      </div>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        lookupItems={market.lookupItems}
        onSelectView={selectView}
        onInspectLookupQuery={handleGlobalSearch}
      />

      <AiCopilotDrawer
        open={aiOpen}
        onClose={() => setAiOpen(false)}
        ctx={copilotCtx}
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
