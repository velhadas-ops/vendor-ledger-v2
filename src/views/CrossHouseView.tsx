import { Fragment, useDeferredValue, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  ChevronDown,
  Download,
  ExternalLink,
  EyeOff,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Star
} from "lucide-react";
import { CROSS_HOUSES, filterCrossHouseDeals } from "../domain/crossHouse.ts";
import { downloadCsv } from "../domain/csv.ts";
import type { ItemHistorySummary } from "../domain/history.ts";
import { copper } from "../domain/money.ts";
import type {
  CrossHouseDeal,
  CrossHouseSellability,
  HouseKey,
  HouseScans
} from "../domain/types.ts";
import { useSessionState } from "../hooks/useSessionState.ts";
import { DeskHero } from "../components/DeskHero.tsx";
import { ItemIcon, rarityTextClass } from "../components/ItemIcon.tsx";
import { Money } from "../components/Money.tsx";
import { PriceHistoryChart } from "../components/PriceHistoryChart.tsx";
import { ProfitCell } from "../components/ProfitCell.tsx";
import { StockSpeed } from "../components/StockSpeed.tsx";
import { TransmuteArbRadar } from "../components/TransmuteArbRadar.tsx";
import { DESK_ICONS } from "../components/WowIcon.tsx";
import { HOUSE_ICONS, WowIcon } from "../components/WowIcon.tsx";

interface CrossHouseViewProps {
  deals: CrossHouseDeal[];
  houseScans: HouseScans | null;
  historyMap?: Map<number, ItemHistorySummary> | null;
  bwHistoryMap?: Map<number, ItemHistorySummary> | null;
  bwMetaMap?: Map<number, import("../domain/history.ts").BwHouseMeta> | null;
  hordeHouseId?: number;
  bwHouseId?: number;
  loading: boolean;
  error: string;
  watchlistSet: ReadonlySet<number>;
  ignoredSet: ReadonlySet<number>;
  onToggleWatchlist: (id: number) => void;
  onToggleIgnored: (id: number) => void;
  onOpenLookup: (query: string) => void;
}

type SortKey =
  | "profit"
  | "roi"
  | "demand"
  | "stockDays"
  | "sellability"
  | "name"
  | "horde"
  | "alliance"
  | "neutral";

const HOUSE_COLORS: Record<HouseKey, string> = {
  horde: "text-[#e0503f]",
  alliance: "text-[#4f93ea]",
  neutral: "text-[#e0ad4a]"
};

const SELLABILITY_BADGE: Record<
  CrossHouseSellability,
  { label: string; cls: string; icon: "check" | "warn" | "ghost" }
> = {
  verified: {
    label: "Real buyer",
    cls: "bg-[#8fd494]/12 text-[#9ee0ad] border-[#8fd494]/35",
    icon: "check"
  },
  speculative: {
    label: "Thin / risky",
    cls: "bg-[#f3c95f]/12 text-[#ffdf8e] border-[#f3c95f]/35",
    icon: "warn"
  },
  ghost: {
    label: "Ghost trap",
    cls: "bg-[#f07a62]/14 text-[#f59582] border-[#f07a62]/40",
    icon: "ghost"
  }
};

function shortSellabilityHint(deal: CrossHouseDeal): string {
  if (deal.sellHouse === "neutral") {
    const otherName = deal.otherFactionHouse ? CROSS_HOUSES[deal.otherFactionHouse] : "Other";
    if (deal.sellability === "ghost" && deal.otherFactionFloor !== null && deal.resale > deal.otherFactionFloor * 1.05) {
      return `${otherName} is ${copper(deal.otherFactionFloor)}`;
    }
    if (deal.otherFactionFloor === null) {
      return `Unlisted ${otherName} · ${deal.sellAuctions} BW`;
    }
    if (deal.buyerSavings !== null && deal.buyerSavings > 0) {
      return `${otherName} saves ${copper(deal.buyerSavings)}`;
    }
    return `${deal.sellAuctions} BW listings`;
  }
  if (deal.sellAuctions === 0) {
    return `Unlisted ${CROSS_HOUSES[deal.sellHouse]} · 14d med`;
  }
  return `${CROSS_HOUSES[deal.sellHouse]} AH · ${deal.sellAuctions} listed`;
}

export function CrossHouseView({
  deals,
  houseScans,
  historyMap,
  bwHistoryMap,
  bwMetaMap,
  hordeHouseId = 113,
  bwHouseId = 116,
  loading,
  error,
  watchlistSet,
  ignoredSet,
  onToggleWatchlist,
  onToggleIgnored,
  onOpenLookup
}: CrossHouseViewProps) {
  const [deskTab, setDeskTab] = useSessionState<"routes" | "transmutes">("cross:tab", "routes");
  const [itemKind, setItemKind] = useSessionState<"all" | "commodity" | "gear">("cross:kind", "all");
  const [route, setRoute] = useSessionState("cross:route", "horde");
  const [query, setQuery] = useSessionState("cross:query", "");
  const deferredQuery = useDeferredValue(query);
  const [minProfit, setMinProfit] = useSessionState("cross:minProfit", "0.25");
  const [minRoi, setMinRoi] = useSessionState("cross:minRoi", "5");
  const [minDaily, setMinDaily] = useSessionState("cross:minDaily:v2", "1");
  const [maxStockDays, setMaxStockDays] = useSessionState("cross:maxStock:v2", "14");
  const [hideGhostListings, setHideGhostListings] = useSessionState("cross:hideGhost", true);
  const [verifiedOnly, setVerifiedOnly] = useSessionState("cross:verifiedOnly", false);
  const [sort, setSort] = useSessionState<SortKey>("cross:sort", "profit");
  const [direction, setDirection] = useSessionState<"asc" | "desc">("cross:dir", "desc");
  const [limit, setLimit] = useState(50);
  const [expandedKey, setExpandedKey] = useState<string | null>(null);

  // High-ticket Rare/Epic BoE gear sells slower than herbs (0.5-4/d vs 50/d), so relax daily/stock caps in BoE Gear view
  const effectiveMinDaily = itemKind === "gear" ? Math.min(Number(minDaily) || 0, 0.5) : minDaily;
  const effectiveMaxStock = itemKind === "gear" ? Math.max(Number(maxStockDays) || 15, 15) : maxStockDays;

  const filtered = useMemo(
    () =>
      filterCrossHouseDeals(deals, {
        query: deferredQuery,
        route,
        itemKind,
        minProfit,
        minRoi,
        minDaily: effectiveMinDaily,
        maxStockDays: effectiveMaxStock,
        hideGhostListings,
        verifiedOnly,
        sort,
        direction,
        ignoredIds: ignoredSet
      }),
    [
      deals,
      deferredQuery,
      route,
      itemKind,
      minProfit,
      minRoi,
      effectiveMinDaily,
      effectiveMaxStock,
      hideGhostListings,
      verifiedOnly,
      sort,
      direction,
      ignoredSet
    ]
  );

  const gearArbCount = useMemo(
    () =>
      filterCrossHouseDeals(deals, {
        route,
        itemKind: "gear",
        minProfit,
        minRoi,
        minDaily: 0.5,
        maxStockDays: 15,
        hideGhostListings,
        verifiedOnly,
        ignoredIds: ignoredSet
      }).length,
    [deals, route, minProfit, minRoi, hideGhostListings, verifiedOnly, ignoredSet]
  );

  // Count how many ghost traps exist under the exact same non-sellability filters so the user sees what was caught
  const routeStats = useMemo(() => {
    const allForFilters = filterCrossHouseDeals(deals, {
      query: deferredQuery,
      route,
      itemKind,
      minProfit,
      minRoi,
      minDaily: effectiveMinDaily,
      maxStockDays: effectiveMaxStock,
      hideGhostListings: false,
      verifiedOnly: false,
      ignoredIds: ignoredSet
    });
    let verified = 0;
    let ghost = 0;
    for (const d of allForFilters) {
      if (d.sellability === "verified") verified++;
      else if (d.sellability === "ghost") ghost++;
    }
    return { verified, ghost, total: allForFilters.length };
  }, [
    deals,
    deferredQuery,
    route,
    itemKind,
    minProfit,
    minRoi,
    effectiveMinDaily,
    effectiveMaxStock,
    ignoredSet
  ]);

  const routeCounts = useMemo(() => {
    const matching = filterCrossHouseDeals(deals, {
      query: deferredQuery,
      route: "all",
      itemKind,
      minProfit,
      minRoi,
      minDaily: effectiveMinDaily,
      maxStockDays: effectiveMaxStock,
      hideGhostListings,
      verifiedOnly,
      ignoredIds: ignoredSet
    });
    const counts: Record<string, number> = {
      all: matching.length,
      horde: 0,
      "horde-neutral": 0,
      "neutral-horde": 0,
      "alliance-neutral": 0,
      "neutral-alliance": 0
    };
    for (const d of matching) {
      const rKey = `${d.buyHouse}-${d.sellHouse}`;
      if (rKey in counts) counts[rKey]++;
      if (d.buyHouse === "horde" || d.sellHouse === "horde") counts.horde++;
    }
    return counts;
  }, [
    deals,
    deferredQuery,
    itemKind,
    minProfit,
    minRoi,
    effectiveMinDaily,
    effectiveMaxStock,
    hideGhostListings,
    verifiedOnly,
    ignoredSet
  ]);

  const toggleSort = (col: SortKey) => {
    if (sort === col) setDirection(d => (d === "asc" ? "desc" : "asc"));
    else {
      setSort(col);
      setDirection(["name", "stockDays", "horde", "alliance", "neutral"].includes(col) ? "asc" : "desc");
    }
  };

  const reset = () => {
    setItemKind("all");
    setRoute("horde");
    setQuery("");
    setMinProfit("0.25");
    setMinRoi("5");
    setMinDaily("1");
    setMaxStockDays("14");
    setHideGhostListings(true);
    setVerifiedOnly(false);
    setSort("profit");
    setDirection("desc");
    setLimit(50);
  };

  const visible = filtered.slice(0, limit);

  return (
    <div className="space-y-4">
      <DeskHero
        icon={DESK_ICONS.cross}
        eyebrow="EU PVP"
        eyebrowRight="THREE-HOUSE BUYER VERIFICATION"
        title="Cross-house arbitrage"
        description="Cross-checks all three EU PvP houses to filter out Blackwater ghost listings priced above Alliance AH — surfacing only spreads where another faction actually has a reason to buy."
        accentRgba="rgba(86,155,240,0.12)"
        actions={
          <button
            type="button"
            disabled={!filtered.length}
            onClick={() =>
              downloadCsv(
                "vendor-ledger-cross-house.csv",
                [
                  "item_id",
                  "item",
                  "buy_house",
                  "sell_house",
                  "sellability",
                  "sellability_reason",
                  "buy_copper",
                  "sell_copper",
                  "alliance_copper",
                  "cut_pct",
                  "profit_copper",
                  "roi_pct",
                  "est_sales_day",
                  "sell_auctions",
                  "sale_rate_pct"
                ],
                filtered.map(d => [
                  d.id,
                  d.name,
                  d.buyHouse,
                  d.sellHouse,
                  d.sellability,
                  d.sellabilityReason,
                  d.buy,
                  d.resale,
                  d.prices.alliance ?? "",
                  d.cutPercent,
                  d.profit,
                  Math.round(d.roi * 100),
                  d.demand,
                  d.sellAuctions,
                  d.saleRate !== null ? Math.round(d.saleRate * 100) : ""
                ])
              )
            }
            className="fv-btn-ghost h-8 px-3 rounded-[8px] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        }
      >
        <div className="fv-stat-strip grid-cols-2 lg:grid-cols-4 mt-5">
          <div className="fv-stat-cell px-4 py-3">
            <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#909aa8]">REALISTIC ROUTES</div>
            <div className="text-[21px] font-bold text-[#8fd494] mt-0.5 tabular">{filtered.length.toLocaleString()}</div>
            <div className="text-[11px] text-[#667080]">
              {routeStats.verified.toLocaleString()} verified real buyers
            </div>
          </div>
          <div className="fv-stat-cell px-4 py-3">
            <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#909aa8]">BEST SPREAD</div>
            <div className="mt-1">
              {filtered[0] ? <Money value={filtered[0].profit} sign="+" tone="positive" /> : <span className="text-[#667080]">—</span>}
            </div>
            <div className="text-[11px] text-[#c5cbd6] truncate">{filtered[0]?.name || "Waiting for scans"}</div>
          </div>
          <div className="fv-stat-cell px-4 py-3">
            <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#909aa8]">GHOST / SPIKE TRAPS</div>
            <div className={`text-[21px] font-bold mt-0.5 tabular ${routeStats.ghost > 0 ? "text-[#f59582]" : "text-[#909aa8]"}`}>
              {routeStats.ghost.toLocaleString()}
            </div>
            <div className="text-[11px] text-[#667080]">
              {hideGhostListings ? "Blocked (overpriced / spiked)" : "Visible in table"}
            </div>
          </div>
          <div className="fv-stat-cell px-4 py-3">
            <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#909aa8]">SNAPSHOT ALIGNMENT</div>
            <div className={`text-[17px] font-bold mt-1 ${error ? "text-[#f07a62]" : houseScans ? "text-[#8fd494]" : "text-[#909aa8]"}`}>
              {error ? "Mismatch" : houseScans ? "Aligned" : loading ? "Loading…" : "Pending"}
            </div>
            <div className="text-[11px] text-[#667080]">
              {houseScans ? `${new Date(houseScans.horde.ts * 1000).toLocaleTimeString()} · 5% / 15% cut` : "Requires same hour"}
            </div>
          </div>
        </div>
      </DeskHero>

      {/* Clean Desk Mode Switcher: All Routes vs Transmutes & Staples */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="fv-inset p-1 rounded-[9px] inline-flex items-center gap-1">
          <button
            type="button"
            onClick={() => setDeskTab("routes")}
            className={`h-8 px-3.5 rounded-[7px] font-ui text-[12.5px] font-semibold cursor-pointer ${
              deskTab === "routes" ? "fv-pill-active" : "text-[#909aa8] hover:text-[#f1efe9]"
            }`}
          >
            All cross-house routes ({filtered.length})
          </button>
          <button
            type="button"
            onClick={() => setDeskTab("transmutes")}
            className={`h-8 px-3.5 rounded-[7px] font-ui text-[12.5px] font-semibold cursor-pointer ${
              deskTab === "transmutes" ? "fv-pill-active" : "text-[#909aa8] hover:text-[#f1efe9]"
            }`}
          >
            Transmutes &amp; high-velocity staples
          </button>
        </div>

        {deskTab === "routes" && (
          <div className="fv-inset p-1 rounded-[9px] inline-flex items-center gap-1 text-[11.5px]">
            {(
              [
                ["all", "All items"],
                ["commodity", "Commodities"],
                ["gear", `Rare / Epic BoE Gear (${gearArbCount})`]
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setItemKind(k)}
                className={`h-7 px-2.5 rounded-[6px] font-semibold cursor-pointer ${
                  itemKind === k
                    ? "bg-[#c67df7]/20 text-[#e4c2ff] border border-[#c67df7]/40"
                    : "text-[#909aa8] hover:text-[#f1efe9]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>

      {deskTab === "transmutes" ? (
        <TransmuteArbRadar
          houseScans={houseScans}
          historyMap={historyMap}
          bwHistoryMap={bwHistoryMap}
          bwMetaMap={bwMetaMap}
          loading={loading}
          error={error}
          onOpenLookup={onOpenLookup}
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            ["horde", "Horde routes"],
            ["horde-neutral", "Horde → Blackwater"],
            ["neutral-horde", "Blackwater → Horde"],
            ["all", "All routes"],
            ["alliance-neutral", "Alliance → Blackwater"],
            ["neutral-alliance", "Blackwater → Alliance"]
          ].map(([key, label]) => {
            const count = routeCounts[key] ?? 0;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setRoute(key)}
                className={`h-[34px] px-3 rounded-[8px] font-ui text-[12.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                  route === key ? "fv-pill-active" : "fv-pill"
                }`}
              >
                <span>{label}</span>
                <span className="px-1.5 py-0.5 rounded bg-black/25 text-[10.5px] tabular leading-none">
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setHideGhostListings(v => !v)}
            title="Hides Blackwater listings priced above the other faction's AH, spiked prices, and lone scalper traps."
            className={`h-[34px] px-3 rounded-[8px] font-ui text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer border transition-colors ${
              hideGhostListings
                ? "bg-[#8fd494]/14 text-[#9ee0ad] border-[#8fd494]/40"
                : "fv-pill text-[#909aa8]"
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Hide ghost traps</span>
            {routeStats.ghost > 0 && (
              <span className="px-1.5 py-0.5 rounded bg-black/30 text-[10.5px] tabular">
                {routeStats.ghost}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setVerifiedOnly(v => !v)}
            title="Only show trades with verified buyer demand (cheaper than or unlisted on the other faction AH, ≥3 listings, ≥35% sell rate)."
            className={`h-[34px] px-3 rounded-[8px] font-ui text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer border transition-colors ${
              verifiedOnly
                ? "fv-pill-active"
                : "fv-pill text-[#c5cbd6]"
            }`}
          >
            <span>Real buyers only</span>
            <span className="px-1.5 py-0.5 rounded bg-black/25 text-[10.5px] tabular">
              {routeStats.verified}
            </span>
          </button>
        </div>
      </div>

      <section className="fv-panel overflow-hidden">
        {error && (
          <div className="px-4 py-2.5 text-xs bg-[#f07a62]/10 border-b border-[#f07a62]/25 text-[#f07a62]">
            {error}
          </div>
        )}

        <div className="p-3.5 sm:p-4 border-b border-[rgba(168,186,206,0.12)] flex flex-wrap items-center gap-2.5 text-xs text-[#909aa8]">
          <div className="fv-inset rounded-[8px] flex items-center gap-2 px-3 h-9 flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-[#909aa8] shrink-0" />
            <input
              type="search"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Search cross-house items by name or ID…"
              className="w-full bg-transparent text-[13px] text-[#f1efe9] placeholder:text-[#667080] focus:outline-none"
            />
          </div>
          <label className="inline-flex items-center gap-1.5">
            <span>Min profit (g)</span>
            <input
              type="number"
              min={0}
              step="0.25"
              value={minProfit}
              onChange={e => setMinProfit(e.target.value)}
              className="fv-inset w-18 h-8 px-2 rounded-[6px] text-[#f1efe9] tabular focus:outline-none"
            />
          </label>
          <label className="inline-flex items-center gap-1.5">
            <span>Min ROI %</span>
            <input
              type="number"
              min={0}
              step="5"
              value={minRoi}
              onChange={e => setMinRoi(e.target.value)}
              className="fv-inset w-16 h-8 px-2 rounded-[6px] text-[#f1efe9] tabular focus:outline-none"
            />
          </label>
          <label className="inline-flex items-center gap-1.5">
            <span>Min sales/d</span>
            <input
              type="number"
              min={0}
              step="1"
              value={minDaily}
              onChange={e => setMinDaily(e.target.value)}
              className="fv-inset w-16 h-8 px-2 rounded-[6px] text-[#f1efe9] tabular focus:outline-none"
            />
          </label>
          <label className="inline-flex items-center gap-1.5">
            <span>Max stock (d)</span>
            <input
              type="number"
              min={0.1}
              step="0.5"
              value={maxStockDays}
              onChange={e => setMaxStockDays(e.target.value)}
              className="fv-inset w-16 h-8 px-2 rounded-[6px] text-[#f1efe9] tabular focus:outline-none"
            />
          </label>
          <button
            type="button"
            onClick={reset}
            className="inline-flex items-center gap-1 text-[#909aa8] hover:text-[#ffdf8e] cursor-pointer ml-auto"
          >
            <RotateCcw className="w-3 h-3" />
            Reset
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse min-w-[860px]">
            <thead>
              <tr className="fv-table-head text-[10.5px] font-bold uppercase tracking-[0.12em] text-[#909aa8]">
                <th className="py-3 pl-4 pr-2 text-left">
                  <button type="button" onClick={() => toggleSort("name")} className="hover:text-[#ffdf8e] cursor-pointer">
                    ITEM {sort === "name" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-3 px-2 text-right w-[104px]">
                  <button type="button" onClick={() => toggleSort("horde")} className="inline-flex items-center gap-1 hover:text-[#e0503f] cursor-pointer">
                    <WowIcon icon={HOUSE_ICONS.horde} size={14} ring="horde" />
                    <span>HORDE</span>
                  </button>
                </th>
                <th className="py-3 px-2 text-right w-[108px]">
                  <button type="button" onClick={() => toggleSort("neutral")} className="inline-flex items-center gap-1 hover:text-[#e0ad4a] cursor-pointer">
                    <WowIcon icon={HOUSE_ICONS.neutral} size={14} ring="neutral" />
                    <span>BH</span>
                  </button>
                </th>
                <th className="py-3 px-2 text-right w-[104px] hidden lg:table-cell">
                  <button type="button" onClick={() => toggleSort("alliance")} className="inline-flex items-center gap-1 hover:text-[#4f93ea] cursor-pointer">
                    <WowIcon icon={HOUSE_ICONS.alliance} size={14} ring="alliance" />
                    <span>ALLIANCE</span>
                  </button>
                </th>
                <th className="py-3 px-2.5 text-left w-[195px]">
                  <button type="button" onClick={() => toggleSort("sellability")} className="hover:text-[#ffdf8e] cursor-pointer">
                    ROUTE &amp; BUYER CHECK {sort === "sellability" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-3 px-2 text-right w-[124px]">
                  <button type="button" onClick={() => toggleSort("profit")} className="hover:text-[#ffdf8e] cursor-pointer">
                    PROFIT {sort === "profit" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-3 px-2 text-right w-[104px]">
                  <button type="button" onClick={() => toggleSort("demand")} className="hover:text-[#ffdf8e] cursor-pointer">
                    SELLS {sort === "demand" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-3 pl-1 pr-3 w-7" />
              </tr>
            </thead>
            <tbody>
              {loading && !deals.length ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-sm text-[#909aa8]">
                    Loading Alliance, Horde, and Blackwater snapshots…
                  </td>
                </tr>
              ) : !visible.length ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-sm text-[#909aa8]">
                    <div>No realistic cross-house routes match these filters.</div>
                    {hideGhostListings && routeStats.ghost > 0 && (
                      <div className="text-xs text-[#667080] mt-1">
                        {routeStats.ghost} overpriced Blackwater ghost {routeStats.ghost === 1 ? "trap was" : "traps were"} hidden. Try lowering Min profit or toggling off Real buyers only.
                      </div>
                    )}
                  </td>
                </tr>
              ) : (
                visible.map(deal => {
                  const key = `${deal.id}-${deal.buyHouse}-${deal.sellHouse}`;
                  const open = expandedKey === key;
                  const badge = SELLABILITY_BADGE[deal.sellability];
                  return (
                    <Fragment key={key}>
                      <tr
                        onClick={() => setExpandedKey(open ? null : key)}
                        className={`fv-row cursor-pointer ${open ? "fv-row-open" : ""}`}
                      >
                        <td className="py-2.5 pl-4 pr-2 max-w-[260px]">
                          <div
                            data-item-id={deal.id}
                            data-item-name={deal.name}
                            data-item-quality={deal.quality}
                            data-item-icon={deal.icon}
                            className="flex items-center gap-2.5 min-w-0"
                          >
                            <ItemIcon icon={deal.icon} quality={deal.quality} category={deal.category} />
                            <div className="min-w-0">
                              <div className={`font-ui text-[13px] font-semibold leading-snug truncate ${rarityTextClass(deal.quality)}`}>
                                {deal.name}
                              </div>
                              <div className="text-[10.5px] text-[#667080] flex items-center gap-1.5">
                                <span>#{deal.id}</span>
                                {deal.isGear && (
                                  <span className="px-1 py-[0.5px] rounded-[3px] text-[9.5px] font-semibold bg-[#c67df7]/14 text-[#dcb2fb] border border-[#c67df7]/30">
                                    BoE Gear
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>

                        {(["horde", "neutral", "alliance"] as HouseKey[]).map(h => (
                          <td
                            key={h}
                            className={`py-2.5 px-2 text-right align-middle whitespace-nowrap ${h === "alliance" ? "hidden lg:table-cell" : ""}`}
                          >
                            <div
                              className={`inline-block px-1.5 py-0.5 rounded ${
                                h === deal.buyHouse
                                  ? "bg-[#8fd494]/10 border border-[#8fd494]/25"
                                  : h === deal.sellHouse
                                    ? "bg-[#f3c95f]/10 border border-[#f3c95f]/25"
                                    : ""
                              }`}
                            >
                              {deal.prices[h] !== null ? (
                                <Money value={deal.prices[h]} size="sm" />
                              ) : (
                                <span className="text-[11px] font-medium text-[#667080]">Unlisted</span>
                              )}
                            </div>
                          </td>
                        ))}

                        <td className="py-2.5 px-2.5 align-middle">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="inline-flex items-center gap-1 text-[11.5px] font-semibold whitespace-nowrap">
                              <span className={HOUSE_COLORS[deal.buyHouse]}>{CROSS_HOUSES[deal.buyHouse]}</span>
                              <ArrowRight className="w-3 h-3 text-[#667080]" />
                              <span className={HOUSE_COLORS[deal.sellHouse]}>{CROSS_HOUSES[deal.sellHouse]}</span>
                            </span>
                            <span
                              title={deal.sellabilityReason}
                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[5px] border text-[10px] font-semibold leading-none ${badge.cls}`}
                            >
                              {badge.icon === "check" && <ShieldCheck className="w-2.5 h-2.5 shrink-0" />}
                              {badge.icon === "warn" && <AlertTriangle className="w-2.5 h-2.5 shrink-0" />}
                              {badge.icon === "ghost" && <ShieldAlert className="w-2.5 h-2.5 shrink-0" />}
                              <span>{badge.label}</span>
                            </span>
                          </div>
                          <div className="text-[10.5px] text-[#909aa8] mt-0.5 truncate max-w-[190px]" title={deal.sellabilityReason}>
                            {shortSellabilityHint(deal)} · {deal.cutPercent}% cut
                          </div>
                        </td>

                        <td className="py-2.5 px-2 text-right align-middle whitespace-nowrap">
                          <ProfitCell profit={deal.profit} roi={deal.roi} />
                        </td>

                        <td className="py-2.5 px-2 text-right align-middle whitespace-nowrap">
                          {deal.sellHouse === "neutral" && bwMetaMap?.get(deal.id) ? (
                            (() => {
                              const bm = bwMetaMap.get(deal.id)!;
                              const toneCls =
                                bm.sellTone === "fast" || bm.sellTone === "steady"
                                  ? "text-[#8fd494]"
                                  : bm.sellTone === "slow"
                                    ? "text-[#d9b066]"
                                    : bm.sellTone === "dead"
                                      ? "text-[#d99789]"
                                      : "text-[#667080]";
                              return (
                                <div className="inline-flex flex-col items-end" title={bm.reason}>
                                  <span className={`text-[11px] font-bold tabular ${toneCls}`}>
                                    {bm.sellLabel}
                                  </span>
                                  <span className="text-[10px] text-[#788290] tabular">
                                    {deal.stockQty.toLocaleString()} BW qty · {bm.daysListed14d}/14d
                                  </span>
                                </div>
                              );
                            })()
                          ) : (
                            <StockSpeed
                              demand={deal.demand}
                              stockDays={deal.stockDays}
                              stockQty={deal.stockQty}
                              bwMeta={bwMetaMap?.get(deal.id) ?? null}
                            />
                          )}
                        </td>

                        <td className="py-2.5 pl-1 pr-3 text-right">
                          <ChevronDown
                            className={`w-4 h-4 text-[#667080] transition-transform duration-150 inline-block ${
                              open ? "rotate-180 text-[#f3c95f]" : ""
                            }`}
                          />
                        </td>
                      </tr>
                      {open && (
                        <tr>
                          <td colSpan={8} className="p-0">
                            <div className="fv-det px-5 py-4 space-y-3 text-xs">
                              <div
                                className={`px-3 py-2 rounded-[7px] border inline-flex items-center gap-2 text-xs font-medium ${badge.cls}`}
                              >
                                {badge.icon === "check" && <ShieldCheck className="w-4 h-4 shrink-0" />}
                                {badge.icon === "warn" && <AlertTriangle className="w-4 h-4 shrink-0" />}
                                {badge.icon === "ghost" && <ShieldAlert className="w-4 h-4 shrink-0" />}
                                <span>
                                  <strong>{badge.label}:</strong> {deal.sellabilityReason}
                                </span>
                              </div>

                              <div className="flex flex-wrap items-center justify-between gap-4">
                                <div className="flex flex-wrap items-center gap-6">
                                  <div>
                                    <div className="text-[10px] uppercase tracking-wider text-[#909aa8]">
                                      Buy ({CROSS_HOUSES[deal.buyHouse]})
                                    </div>
                                    <div className="mt-1"><Money value={deal.buy} /></div>
                                  </div>
                                  <div>
                                    <div className="text-[10px] uppercase tracking-wider text-[#909aa8]">
                                      Sell ({CROSS_HOUSES[deal.sellHouse]} after {deal.cutPercent}%)
                                    </div>
                                    <div className="mt-1"><Money value={deal.resaleAfterCut} /></div>
                                  </div>
                                  <div>
                                    <div className="text-[10px] uppercase tracking-wider text-[#8fd494]">Net / unit</div>
                                    <div className="mt-1"><Money value={deal.profit} sign="+" tone="positive" /></div>
                                  </div>
                                  <div>
                                    <div className="text-[10px] uppercase tracking-wider text-[#909aa8]">
                                      Buy stock ({CROSS_HOUSES[deal.buyHouse]})
                                    </div>
                                    <div className="mt-1 font-semibold text-[#f1efe9] tabular">
                                      {deal.buyAuctions} auctions · {deal.buyQty.toLocaleString()} qty
                                    </div>
                                  </div>
                                  <div>
                                    <div className="text-[10px] uppercase tracking-wider text-[#909aa8]">Dest. depth</div>
                                    <div className="mt-1 font-semibold text-[#f1efe9] tabular">
                                      {deal.sellAuctions} auctions · {deal.stockQty.toLocaleString()} qty
                                    </div>
                                  </div>
                                  {deal.saleRate !== null && (
                                    <div>
                                      <div className="text-[10px] uppercase tracking-wider text-[#909aa8]">Sell rate</div>
                                      <div className="mt-1 font-semibold text-[#f1efe9] tabular">
                                        {Math.round(deal.saleRate * 100)}%
                                      </div>
                                    </div>
                                  )}
                                  {deal.market !== null && (
                                    <div>
                                      <div className="text-[10px] uppercase tracking-wider text-[#909aa8]">
                                        {CROSS_HOUSES[deal.sellHouse]} market
                                      </div>
                                      <div className="mt-1"><Money value={deal.market} size="sm" /></div>
                                    </div>
                                  )}
                                  {deal.med14d && (
                                    <div>
                                      <div className="text-[10px] uppercase tracking-wider text-[#c9a36b]">Horde 14d med</div>
                                      <div className="mt-1"><Money value={deal.med14d} size="sm" tone="gold" /></div>
                                    </div>
                                  )}
                                  {deal.bwMed14d && (
                                    <div>
                                      <div className="text-[10px] uppercase tracking-wider text-[#e0ad4a]">BW 14d med</div>
                                      <div className="mt-1"><Money value={deal.bwMed14d} size="sm" tone="gold" /></div>
                                    </div>
                                  )}
                                  {deal.bwActivityTier && (
                                    <div>
                                      <div className="text-[10px] uppercase tracking-wider text-[#e0ad4a]">BW 14d churn</div>
                                      <div className="mt-1 font-semibold text-[#f1efe9] tabular">
                                        ~{(deal.bwDailyChurn ?? 0).toFixed(1)}/d ({deal.bwDaysListed14d ?? 0}/14d)
                                      </div>
                                    </div>
                                  )}
                                  {deal.deposit24h && (
                                    <div>
                                      <div className="text-[10px] uppercase tracking-wider text-[#909aa8]">
                                        24h deposit{deal.sellHouse === "neutral" ? " (BW 3×)" : ""}
                                      </div>
                                      <div className="mt-1">
                                        <Money
                                          value={deal.deposit24h}
                                          size="sm"
                                          tone={deal.deposit24h >= deal.profit * 0.4 ? "negative" : "muted"}
                                        />
                                      </div>
                                    </div>
                                  )}
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <a
                                    href={`https://umbralmarket.com/forever/item/${deal.id}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="fv-btn-ghost px-2.5 py-1.5 rounded-[6px] font-semibold inline-flex items-center gap-1"
                                  >
                                    Umbral <ExternalLink className="w-3 h-3" />
                                  </a>
                                  <a
                                    href="https://bootybaybroker.com/forever/arbitrage?region=eu&realm=camwow-eu4-realm-2-pvp"
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="fv-btn-ghost px-2.5 py-1.5 rounded-[6px] font-semibold inline-flex items-center gap-1"
                                  >
                                    Booty Bay Broker <ExternalLink className="w-3 h-3" />
                                  </a>
                                  <button
                                    type="button"
                                    onClick={() => onToggleWatchlist(deal.id)}
                                    className={`px-2.5 py-1.5 rounded-[6px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                                      watchlistSet.has(deal.id) ? "fv-pill-active" : "fv-btn-ghost"
                                    }`}
                                  >
                                    <Star className={`w-3.5 h-3.5 ${watchlistSet.has(deal.id) ? "fill-[#f3c95f]" : ""}`} />
                                    {watchlistSet.has(deal.id) ? "Watched" : "Watch"}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onToggleIgnored(deal.id)}
                                    className="fv-btn-ghost px-2.5 py-1.5 rounded-[6px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <EyeOff className="w-3.5 h-3.5" />
                                    Hide
                                  </button>
                                </div>
                              </div>

                              <PriceHistoryChart
                                itemId={deal.id}
                                houseId={hordeHouseId}
                                summary={historyMap?.get(deal.id) ?? null}
                                currentFloor={deal.prices.horde}
                                bwHouseId={bwHouseId}
                                bwSummary={bwHistoryMap?.get(deal.id) ?? null}
                                currentBwFloor={deal.prices.neutral}
                                defaultHouse={deal.sellHouse === "neutral" ? "bw" : "horde"}
                              />
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between px-4 py-3 border-t border-[rgba(168,186,206,0.12)] text-xs text-[#909aa8]">
          <span>
            Showing {visible.length} of {filtered.length} routes
          </span>
          {filtered.length > limit && (
            <button
              type="button"
              onClick={() => setLimit(l => l + 50)}
              className="fv-btn-ghost px-3 py-1.5 rounded-[7px] text-xs font-semibold cursor-pointer"
            >
              Show 50 more
            </button>
          )}
        </div>
      </section>
        </>
      )}
    </div>
  );
}
