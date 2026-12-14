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
import { DeskHero, DeskTabs, MetricStrip } from "../components/DeskHero.tsx";
import { ItemIcon, rarityTextClass } from "../components/ItemIcon.tsx";
import { Money } from "../components/Money.tsx";
import { OrderBookStrip } from "../components/OrderBookStrip.tsx";
import { PriceHistoryChart } from "../components/PriceHistoryChart.tsx";
import { ProfitCell } from "../components/ProfitCell.tsx";
import { StockSpeed } from "../components/StockSpeed.tsx";
import { TransmuteArbRadar } from "../components/TransmuteArbRadar.tsx";
import { DESK_ICONS } from "../components/WowIcon.tsx";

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
  horde: "text-[#f07a62]",
  alliance: "text-[#569bf0]",
  neutral: "text-[#e5be67]"
};

const SELLABILITY_BADGE: Record<
  CrossHouseSellability,
  { label: string; cls: string; icon: "check" | "warn" | "ghost" }
> = {
  verified: {
    label: "Real buyer",
    cls: "bg-[#7fd693]/12 text-[#7fd693] border-[#7fd693]/35",
    icon: "check"
  },
  speculative: {
    label: "Thin / risky",
    cls: "bg-[#e5be67]/12 text-[#e5be67] border-[#e5be67]/35",
    icon: "warn"
  },
  ghost: {
    label: "Ghost trap",
    cls: "bg-[#f07a62]/12 text-[#f07a62] border-[#f07a62]/35",
    icon: "ghost"
  }
};

function shortSellabilityHint(deal: CrossHouseDeal): string {
  if (deal.sellHouse === "neutral") {
    const otherName = deal.otherFactionHouse ? CROSS_HOUSES[deal.otherFactionHouse] : "Other";
    if (
      deal.sellability === "ghost" &&
      deal.otherFactionFloor !== null &&
      deal.resale > deal.otherFactionFloor * 1.05
    ) {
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
  return `${CROSS_HOUSES[deal.sellHouse]} · ${deal.sellAuctions} listed`;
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
  const [itemKind, setItemKind] = useSessionState<"all" | "commodity" | "gear">(
    "cross:kind",
    "all"
  );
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

  const effectiveMinDaily = itemKind === "gear" ? Math.min(Number(minDaily) || 0, 0.5) : minDaily;
  const effectiveMaxStock =
    itemKind === "gear" ? Math.max(Number(maxStockDays) || 15, 15) : maxStockDays;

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
      setDirection(
        ["name", "stockDays", "horde", "alliance", "neutral"].includes(col) ? "asc" : "desc"
      );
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
    <div className="space-y-3">
      <DeskHero
        icon={DESK_ICONS.cross}
        title="Cross-House Arbitrage"
        description="Three-house EU PvP spreads verified against Alliance & Horde floors to filter Blackwater ghost traps."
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
            className="fv-btn-ghost h-8 px-3 rounded-[6px] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        }
      >
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <DeskTabs
              active={deskTab}
              onChange={id => setDeskTab(id as "routes" | "transmutes")}
              tabs={[
                { id: "routes", label: "Horde ↔ BW Routes", count: filtered.length },
                { id: "transmutes", label: "Transmutes & Staples" }
              ]}
            />

            {deskTab === "routes" && (
              <DeskTabs
                active={itemKind}
                onChange={id => setItemKind(id as "all" | "commodity" | "gear")}
                tabs={[
                  { id: "all", label: "All items" },
                  { id: "commodity", label: "Commodities" },
                  { id: "gear", label: "BoE Gear", count: gearArbCount }
                ]}
              />
            )}
          </div>

          <MetricStrip
            items={[
              {
                label: "Routes",
                value: filtered.length.toLocaleString(),
                sub: `${routeStats.verified.toLocaleString()} verified`
              },
              {
                label: "Best spread",
                value: filtered[0] ? (
                  <Money value={filtered[0].profit} size="sm" sign="+" tone="positive" />
                ) : (
                  "—"
                ),
                sub: filtered[0]?.name
              },
              {
                label: "Ghost traps",
                value: routeStats.ghost.toLocaleString(),
                sub: hideGhostListings ? "blocked" : "shown"
              },
              {
                label: "Snapshot",
                value: error ? (
                  <span className="text-[#f07a62]">Mismatch</span>
                ) : houseScans ? (
                  <span className="text-[#7fd693]">Aligned</span>
                ) : loading ? (
                  "Loading…"
                ) : (
                  "Pending"
                ),
                sub: houseScans
                  ? new Date(houseScans.horde.ts * 1000).toLocaleTimeString()
                  : undefined
              }
            ]}
          />
        </div>
      </DeskHero>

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
                ["horde-neutral", "Horde → BW"],
                ["neutral-horde", "BW → Horde"],
                ["all", "All"],
                ["alliance-neutral", "Ally → BW"],
                ["neutral-alliance", "BW → Ally"]
              ].map(([key, label]) => {
                const count = routeCounts[key] ?? 0;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setRoute(key)}
                    className={`h-8 px-2.5 rounded-[6px] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                      route === key ? "fv-pill-active" : "fv-pill"
                    }`}
                  >
                    <span>{label}</span>
                    <span className="text-[10.5px] opacity-75 tabular">{count}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setHideGhostListings(v => !v)}
                title="Hides Blackwater listings priced above the other faction's AH and spike traps."
                className={`h-8 px-2.5 rounded-[6px] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                  hideGhostListings ? "fv-pill-active" : "fv-pill"
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Hide ghost traps</span>
                {routeStats.ghost > 0 && (
                  <span className="text-[10.5px] opacity-75 tabular">{routeStats.ghost}</span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setVerifiedOnly(v => !v)}
                title="Only trades with verified buyer demand"
                className={`h-8 px-2.5 rounded-[6px] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                  verifiedOnly ? "fv-pill-active" : "fv-pill"
                }`}
              >
                <span>Real buyers</span>
                <span className="text-[10.5px] opacity-75 tabular">{routeStats.verified}</span>
              </button>
            </div>
          </div>

          <section className="fv-panel overflow-hidden">
            {error && (
              <div className="px-3.5 py-2 text-xs bg-[#f07a62]/10 border-b border-[#f07a62]/25 text-[#f07a62]">
                {error}
              </div>
            )}

            <div className="p-3 border-b border-[rgba(214,177,120,0.10)] flex flex-wrap items-center gap-2 text-xs text-[#978a73]">
              <div className="fv-inset rounded-[6px] flex items-center gap-2 px-2.5 h-8 flex-1 min-w-[190px]">
                <Search className="w-3.5 h-3.5 text-[#978a73] shrink-0" />
                <input
                  type="search"
                  value={query}
                  onChange={e => setQuery(e.target.value)}
                  placeholder="Search items by name or ID…"
                  className="w-full bg-transparent text-xs text-[#f1efe9] placeholder:text-[#6e6354] focus:outline-none"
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
                  className="fv-inset w-16 h-8 px-2 rounded-[6px] text-xs text-[#f1efe9] tabular focus:outline-none"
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
                  className="fv-inset w-14 h-8 px-2 rounded-[6px] text-xs text-[#f1efe9] tabular focus:outline-none"
                />
              </label>
              <label className="inline-flex items-center gap-1.5">
                <span>Min /d</span>
                <input
                  type="number"
                  min={0}
                  step="1"
                  value={minDaily}
                  onChange={e => setMinDaily(e.target.value)}
                  className="fv-inset w-14 h-8 px-2 rounded-[6px] text-xs text-[#f1efe9] tabular focus:outline-none"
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
                  className="fv-inset w-14 h-8 px-2 rounded-[6px] text-xs text-[#f1efe9] tabular focus:outline-none"
                />
              </label>
              <button
                type="button"
                onClick={reset}
                className="fv-btn-ghost h-8 px-2.5 rounded-[6px] text-xs font-medium inline-flex items-center gap-1 cursor-pointer ml-auto"
              >
                <RotateCcw className="w-3 h-3" />
                Reset
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse min-w-[840px]">
                <thead>
                  <tr className="fv-table-head text-[11px] font-semibold uppercase tracking-wider text-[#978a73]">
                    <th className="py-2.5 pl-3.5 pr-2 text-left">
                      <button
                        type="button"
                        onClick={() => toggleSort("name")}
                        className={`hover:text-[#e5be67] cursor-pointer ${sort === "name" ? "text-[#e5be67]" : ""}`}
                      >
                        ITEM {sort === "name" ? (direction === "asc" ? "↑" : "↓") : ""}
                      </button>
                    </th>
                    <th className="py-2.5 px-2 text-right w-[100px]">
                      <button
                        type="button"
                        onClick={() => toggleSort("horde")}
                        className="text-[#f07a62] hover:opacity-80 cursor-pointer"
                      >
                        HORDE {sort === "horde" ? (direction === "asc" ? "↑" : "↓") : ""}
                      </button>
                    </th>
                    <th className="py-2.5 px-2 text-right w-[104px]">
                      <button
                        type="button"
                        onClick={() => toggleSort("neutral")}
                        className="text-[#e5be67] hover:opacity-80 cursor-pointer"
                      >
                        BW {sort === "neutral" ? (direction === "asc" ? "↑" : "↓") : ""}
                      </button>
                    </th>
                    <th className="py-2.5 px-2 text-right w-[100px] hidden lg:table-cell">
                      <button
                        type="button"
                        onClick={() => toggleSort("alliance")}
                        className="text-[#569bf0] hover:opacity-80 cursor-pointer"
                      >
                        ALLIANCE {sort === "alliance" ? (direction === "asc" ? "↑" : "↓") : ""}
                      </button>
                    </th>
                    <th className="py-2.5 px-2.5 text-left w-[195px]">
                      <button
                        type="button"
                        onClick={() => toggleSort("sellability")}
                        className={`hover:text-[#e5be67] cursor-pointer ${sort === "sellability" ? "text-[#e5be67]" : ""}`}
                      >
                        ROUTE {sort === "sellability" ? (direction === "asc" ? "↑" : "↓") : ""}
                      </button>
                    </th>
                    <th className="py-2.5 px-2 text-right w-[122px]">
                      <button
                        type="button"
                        onClick={() => toggleSort("profit")}
                        className={`hover:text-[#e5be67] cursor-pointer ${sort === "profit" ? "text-[#e5be67]" : ""}`}
                      >
                        PROFIT {sort === "profit" ? (direction === "asc" ? "↑" : "↓") : ""}
                      </button>
                    </th>
                    <th className="py-2.5 px-2 text-right w-[106px]">
                      <button
                        type="button"
                        onClick={() => toggleSort("demand")}
                        className={`hover:text-[#e5be67] cursor-pointer ${sort === "demand" ? "text-[#e5be67]" : ""}`}
                      >
                        SELLS {sort === "demand" ? (direction === "asc" ? "↑" : "↓") : ""}
                      </button>
                    </th>
                    <th className="py-2.5 pl-1 pr-3 w-7" />
                  </tr>
                </thead>
                <tbody>
                  {loading && !deals.length ? (
                    <tr>
                      <td colSpan={8} className="py-10 text-center text-xs text-[#978a73]">
                        Loading Alliance, Horde, and Blackwater snapshots…
                      </td>
                    </tr>
                  ) : !visible.length ? (
                    <tr>
                      <td colSpan={8} className="py-10 text-center text-xs text-[#978a73]">
                        <div>No realistic cross-house routes match these filters.</div>
                        {hideGhostListings && routeStats.ghost > 0 && (
                          <div className="text-[11px] text-[#6e6354] mt-1">
                            {routeStats.ghost} overpriced Blackwater ghost{" "}
                            {routeStats.ghost === 1 ? "trap" : "traps"} hidden.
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
                            <td className="py-2 pl-3.5 pr-2 max-w-[260px]">
                              <div
                                data-item-id={deal.id}
                                data-item-name={deal.name}
                                data-item-quality={deal.quality}
                                data-item-icon={deal.icon}
                                className="flex items-center gap-2.5 min-w-0"
                              >
                                <ItemIcon
                                  icon={deal.icon}
                                  quality={deal.quality}
                                  category={deal.category}
                                />
                                <div className="min-w-0">
                                  <div
                                    className={`font-ui text-[13px] font-semibold leading-snug truncate ${rarityTextClass(deal.quality)}`}
                                  >
                                    {deal.name}
                                  </div>
                                  <div className="text-[10.5px] text-[#6e6354] flex items-center gap-1.5">
                                    <span>#{deal.id}</span>
                                    {deal.isGear && (
                                      <span className="text-[#c67df7]">· BoE Gear</span>
                                    )}
                                  </div>
                                </div>
                              </div>
                            </td>

                            {(["horde", "neutral", "alliance"] as HouseKey[]).map(h => (
                              <td
                                key={h}
                                className={`py-2 px-2 text-right align-middle whitespace-nowrap ${
                                  h === "alliance" ? "hidden lg:table-cell" : ""
                                }`}
                              >
                                <div
                                  className={`inline-block px-1.5 py-0.5 rounded-[4px] ${
                                    h === deal.buyHouse
                                      ? "bg-[#7fd693]/10 border border-[#7fd693]/25"
                                      : h === deal.sellHouse
                                        ? "bg-[#e5be67]/10 border border-[#e5be67]/25"
                                        : ""
                                  }`}
                                >
                                  {deal.prices[h] !== null ? (
                                    <Money value={deal.prices[h]} size="sm" />
                                  ) : (
                                    <span className="text-[11px] text-[#6e6354]">—</span>
                                  )}
                                </div>
                              </td>
                            ))}

                            <td className="py-2 px-2.5 align-middle">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="inline-flex items-center gap-1 text-[11.5px] font-semibold whitespace-nowrap">
                                  <span className={HOUSE_COLORS[deal.buyHouse]}>
                                    {CROSS_HOUSES[deal.buyHouse]}
                                  </span>
                                  <ArrowRight className="w-3 h-3 text-[#6e6354]" />
                                  <span className={HOUSE_COLORS[deal.sellHouse]}>
                                    {CROSS_HOUSES[deal.sellHouse]}
                                  </span>
                                </span>
                                <span
                                  title={deal.sellabilityReason}
                                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[5px] border text-[10px] font-semibold leading-none ${badge.cls}`}
                                >
                                  {badge.icon === "check" && (
                                    <ShieldCheck className="w-2.5 h-2.5 shrink-0" />
                                  )}
                                  {badge.icon === "warn" && (
                                    <AlertTriangle className="w-2.5 h-2.5 shrink-0" />
                                  )}
                                  {badge.icon === "ghost" && (
                                    <ShieldAlert className="w-2.5 h-2.5 shrink-0" />
                                  )}
                                  <span>{badge.label}</span>
                                </span>
                              </div>
                              <div
                                className="text-[10.5px] text-[#978a73] mt-0.5 truncate max-w-[190px]"
                                title={deal.sellabilityReason}
                              >
                                {shortSellabilityHint(deal)} · {deal.cutPercent}% cut
                              </div>
                            </td>

                            <td className="py-2 px-2 text-right align-middle whitespace-nowrap">
                              <ProfitCell profit={deal.profit} roi={deal.roi} />
                            </td>

                            <td className="py-2 px-2 text-right align-middle whitespace-nowrap">
                              {deal.sellHouse === "neutral" && bwMetaMap?.get(deal.id) ? (
                                (() => {
                                  const bm = bwMetaMap.get(deal.id)!;
                                  const toneCls =
                                    bm.sellTone === "fast" || bm.sellTone === "steady"
                                      ? "text-[#7fd693]"
                                      : bm.sellTone === "slow"
                                        ? "text-[#e5be67]"
                                        : bm.sellTone === "dead"
                                          ? "text-[#f07a62]"
                                          : "text-[#6e6354]";
                                  return (
                                    <div className="inline-flex flex-col items-end" title={bm.reason}>
                                      <span className={`text-[11px] font-semibold tabular ${toneCls}`}>
                                        {bm.sellLabel}
                                      </span>
                                      <span className="text-[10px] text-[#6e6354] tabular">
                                        {deal.stockQty.toLocaleString()} BW · {bm.daysListed14d}/14d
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

                            <td className="py-2 pl-1 pr-3 text-right">
                              <ChevronDown
                                className={`w-4 h-4 text-[#6e6354] transition-transform duration-150 inline-block ${
                                  open ? "rotate-180 text-[#e5be67]" : ""
                                }`}
                              />
                            </td>
                          </tr>
                          {open && (
                            <tr>
                              <td colSpan={8} className="p-0">
                                <div className="fv-det px-4 py-3 space-y-2.5 text-xs">
                                  <OrderBookStrip itemId={deal.id} house={deal.buyHouse} />

                                  <div
                                    className={`px-2.5 py-1.5 rounded-[6px] border inline-flex items-center gap-2 text-xs font-medium ${badge.cls}`}
                                  >
                                    {badge.icon === "check" && (
                                      <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                                    )}
                                    {badge.icon === "warn" && (
                                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                                    )}
                                    {badge.icon === "ghost" && (
                                      <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                                    )}
                                    <span>
                                      <strong>{badge.label}:</strong> {deal.sellabilityReason}
                                    </span>
                                  </div>

                                  <div className="flex flex-wrap items-center justify-between gap-3">
                                    <div className="flex flex-wrap items-center gap-5">
                                      <div>
                                        <div className="text-[10px] uppercase tracking-wider text-[#978a73]">
                                          Buy ({CROSS_HOUSES[deal.buyHouse]})
                                        </div>
                                        <div className="mt-0.5">
                                          <Money value={deal.buy} size="sm" />
                                        </div>
                                      </div>
                                      <div>
                                        <div className="text-[10px] uppercase tracking-wider text-[#978a73]">
                                          Sell ({CROSS_HOUSES[deal.sellHouse]} −{deal.cutPercent}%)
                                        </div>
                                        <div className="mt-0.5">
                                          <Money value={deal.resaleAfterCut} size="sm" />
                                        </div>
                                      </div>
                                      <div>
                                        <div className="text-[10px] uppercase tracking-wider text-[#7fd693]">
                                          Net / unit
                                        </div>
                                        <div className="mt-0.5">
                                          <Money value={deal.profit} size="sm" sign="+" tone="positive" />
                                        </div>
                                      </div>
                                      <div>
                                        <div className="text-[10px] uppercase tracking-wider text-[#978a73]">
                                          Buy depth
                                        </div>
                                        <div className="mt-0.5 font-medium text-[#f1efe9] tabular">
                                          {deal.buyAuctions} · {deal.buyQty.toLocaleString()} qty
                                        </div>
                                      </div>
                                      <div>
                                        <div className="text-[10px] uppercase tracking-wider text-[#978a73]">
                                          Dest depth
                                        </div>
                                        <div className="mt-0.5 font-medium text-[#f1efe9] tabular">
                                          {deal.sellAuctions} · {deal.stockQty.toLocaleString()} qty
                                        </div>
                                      </div>
                                      {deal.saleRate !== null && (
                                        <div>
                                          <div className="text-[10px] uppercase tracking-wider text-[#978a73]">
                                            Sell rate
                                          </div>
                                          <div className="mt-0.5 font-medium text-[#f1efe9] tabular">
                                            {Math.round(deal.saleRate * 100)}%
                                          </div>
                                        </div>
                                      )}
                                      {deal.med14d && (
                                        <div>
                                          <div className="text-[10px] uppercase tracking-wider text-[#978a73]">
                                            Horde 14d
                                          </div>
                                          <div className="mt-0.5">
                                            <Money value={deal.med14d} size="sm" tone="gold" />
                                          </div>
                                        </div>
                                      )}
                                      {deal.bwMed14d && (
                                        <div>
                                          <div className="text-[10px] uppercase tracking-wider text-[#e5be67]">
                                            BW 14d
                                          </div>
                                          <div className="mt-0.5">
                                            <Money value={deal.bwMed14d} size="sm" tone="gold" />
                                          </div>
                                        </div>
                                      )}
                                      {deal.bwActivityTier && (
                                        <div>
                                          <div className="text-[10px] uppercase tracking-wider text-[#e5be67]">
                                            BW churn
                                          </div>
                                          <div className="mt-0.5 font-medium text-[#f1efe9] tabular">
                                            ~{(deal.bwDailyChurn ?? 0).toFixed(1)}/d (
                                            {deal.bwDaysListed14d ?? 0}/14d)
                                          </div>
                                        </div>
                                      )}
                                      {deal.deposit24h && (
                                        <div>
                                          <div className="text-[10px] uppercase tracking-wider text-[#978a73]">
                                            24h dep{deal.sellHouse === "neutral" ? " (3×)" : ""}
                                          </div>
                                          <div className="mt-0.5">
                                            <Money
                                              value={deal.deposit24h}
                                              size="sm"
                                              tone={
                                                deal.deposit24h >= deal.profit * 0.4
                                                  ? "negative"
                                                  : "muted"
                                              }
                                            />
                                          </div>
                                        </div>
                                      )}
                                    </div>

                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <a
                                        href={`https://umbralmarket.com/forever/item/${deal.id}`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="fv-btn-ghost h-7 px-2.5 rounded-[6px] text-xs font-medium inline-flex items-center gap-1"
                                      >
                                        Umbral <ExternalLink className="w-3 h-3" />
                                      </a>
                                      <a
                                        href="https://bootybaybroker.com/forever/arbitrage?region=eu&realm=camwow-eu4-realm-2-pvp"
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="fv-btn-ghost h-7 px-2.5 rounded-[6px] text-xs font-medium inline-flex items-center gap-1"
                                      >
                                        BB Broker <ExternalLink className="w-3 h-3" />
                                      </a>
                                      <button
                                        type="button"
                                        onClick={() => onToggleWatchlist(deal.id)}
                                        className={`h-7 px-2.5 rounded-[6px] text-xs font-medium inline-flex items-center gap-1 cursor-pointer ${
                                          watchlistSet.has(deal.id) ? "fv-pill-active" : "fv-btn-ghost"
                                        }`}
                                      >
                                        <Star
                                          className={`w-3 h-3 ${
                                            watchlistSet.has(deal.id) ? "fill-[#e5be67]" : ""
                                          }`}
                                        />
                                        {watchlistSet.has(deal.id) ? "Watched" : "Watch"}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => onToggleIgnored(deal.id)}
                                        className="fv-btn-ghost h-7 px-2.5 rounded-[6px] text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                                      >
                                        <EyeOff className="w-3 h-3" />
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

            <div className="flex items-center justify-between px-3.5 py-2.5 border-t border-[rgba(214,177,120,0.10)] text-xs text-[#978a73]">
              <span>
                Showing {visible.length} of {filtered.length} routes
              </span>
              {filtered.length > limit && (
                <button
                  type="button"
                  onClick={() => setLimit(l => l + 50)}
                  className="fv-btn-ghost h-8 px-3 rounded-[6px] text-xs font-medium cursor-pointer"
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
