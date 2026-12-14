import { Fragment, useDeferredValue, useMemo, useState } from "react";
import {
  ChevronDown,
  Clock,
  Crosshair,
  Download,
  ExternalLink,
  EyeOff,
  Flame,
  MapPin,
  RotateCcw,
  Search,
  Sparkles,
  Star,
  TrendingDown
} from "lucide-react";
import { buildAuctionatorSearchList, downloadCsv } from "../domain/csv.ts";
import type { DeMatPriceSummary, DisenchantDeal } from "../domain/disenchant.ts";
import type { HistoricalDipDeal, ItemHistorySummary } from "../domain/history.ts";
import {
  buildHubWaypointLoops,
  evaluateRareVendorTimer,
  filterRareVendorSpawns,
  type RareVendorCheckEntry,
  type RareVendorCheckStatus,
  type RareVendorFilterState,
  type RareVendorHub,
  type RareVendorSpawnRow
} from "../domain/rareVendors.ts";
import {
  filterSniperDeals,
  type SniperDeal,
  type SniperFilterState
} from "../domain/sniper.ts";
import type { HouseKey } from "../domain/types.ts";
import { useSessionState } from "../hooks/useSessionState.ts";
import { AnomalyBadge } from "../components/AnomalyBadge.tsx";
import { DualHousePrice } from "../components/DualHousePrice.tsx";
import { CopyButton } from "../components/CopyButton.tsx";
import { DeskHero } from "../components/DeskHero.tsx";
import { DisenchantSniperSection } from "../components/DisenchantSniperSection.tsx";
import { ItemIcon, rarityTextClass } from "../components/ItemIcon.tsx";
import { MarketDipsSection } from "../components/MarketDipsSection.tsx";
import { Money } from "../components/Money.tsx";
import { PriceHistoryChart } from "../components/PriceHistoryChart.tsx";
import { ProfitCell } from "../components/ProfitCell.tsx";
import { StockSpeed } from "../components/StockSpeed.tsx";
import { DESK_ICONS } from "../components/WowIcon.tsx";

interface SniperViewProps {
  deals: SniperDeal[];
  historicalDips: HistoricalDipDeal[];
  disenchantSnipes: DisenchantDeal[];
  bwDisenchantSnipes?: DisenchantDeal[];
  craftDeShuffles: DisenchantDeal[];
  deKeyMatPrices: DeMatPriceSummary[];
  rareVendorSpawns: RareVendorSpawnRow[];
  rareVendorChecks: Readonly<Record<number, RareVendorCheckEntry>>;
  houseFloors?: Map<number, Partial<Record<HouseKey, number>>>;
  historyMap?: Map<number, ItemHistorySummary>;
  bwHistoryMap?: Map<number, ItemHistorySummary>;
  bwMetaMap?: Map<number, import("../domain/history.ts").BwHouseMeta>;
  hordeHouseId?: number;
  bwHouseId?: number;
  historyLoading?: boolean;
  nowMs: number;
  loading: boolean;
  watchlistSet: ReadonlySet<number>;
  ignoredSet: ReadonlySet<number>;
  onToggleWatchlist: (id: number) => void;
  onToggleIgnored: (id: number) => void;
  onSetRareVendorCheck: (itemId: number, status: RareVendorCheckStatus | null, atMs?: number) => void;
  isLocalLiveScan?: boolean;
  onLoadAuctionatorFile?: (file: File) => Promise<{ ok: boolean; count?: number; error?: string }>;
}

type SortKey = NonNullable<SniperFilterState["sort"]>;
type SegmentKey = NonNullable<SniperFilterState["segment"]>;
type SniperMode = "gear" | "dips" | "de" | "vendors";
type RareSortKey = NonNullable<RareVendorFilterState["sort"]>;

const RARE_HUBS: readonly (RareVendorHub | "all")[] = [
  "all",
  "Orgrimmar",
  "Undercity",
  "Booty Bay",
  "Everlook",
  "Moonglade",
  "Other"
];

export function SniperView({
  deals,
  historicalDips,
  disenchantSnipes,
  bwDisenchantSnipes = [],
  craftDeShuffles,
  deKeyMatPrices,
  rareVendorSpawns,
  rareVendorChecks,
  houseFloors,
  historyMap,
  bwHistoryMap,
  bwMetaMap,
  hordeHouseId = 113,
  bwHouseId = 116,
  historyLoading = false,
  nowMs,
  loading,
  watchlistSet,
  ignoredSet,
  onToggleWatchlist,
  onToggleIgnored,
  onSetRareVendorCheck,
  isLocalLiveScan = false,
  onLoadAuctionatorFile
}: SniperViewProps) {
  const [mode, setMode] = useSessionState<SniperMode>("sniper:mode", "gear");
  const [segment, setSegment] = useSessionState<SegmentKey>("sniper:segment", "all");
  const [query, setQuery] = useSessionState("sniper:query", "");
  const deferredQuery = useDeferredValue(query);
  const [hotOnly, setHotOnly] = useSessionState("sniper:hotOnly:v2", false);
  const [minProfitGold, setMinProfitGold] = useSessionState("sniper:minProfit:v2", "1");
  const [minDiscountPct, setMinDiscountPct] = useSessionState("sniper:minDiscount:v2", "15");
  const [minSaleRatePct, setMinSaleRatePct] = useSessionState("sniper:minSaleRate:v2", "15");
  const [maxBuyoutGold, setMaxBuyoutGold] = useSessionState("sniper:maxBuyout", "");
  const [sort, setSort] = useSessionState<SortKey>("sniper:sort", "profit");
  const [direction, setDirection] = useSessionState<"asc" | "desc">("sniper:dir", "desc");
  const [limit, setLimit] = useState(50);
  const [expandedId, setExpandedId] = useState<number | null>(null);

  // Rare Vendor Spawns filter state
  const [rareHub, setRareHub] = useSessionState<RareVendorHub | "all">("sniper:rareHub", "all");
  const [rareQuery, setRareQuery] = useSessionState("sniper:rareQuery", "");
  const deferredRareQuery = useDeferredValue(rareQuery);
  const [rareMinProfit, setRareMinProfit] = useSessionState("sniper:rareMinProfit", "0.5");
  const [rareIncludeUnlisted, setRareIncludeUnlisted] = useSessionState("sniper:rareUnlisted", false);
  const [rareSort, setRareSort] = useSessionState<RareSortKey>("sniper:rareSort", "profit");
  const [rareDir, setRareDir] = useSessionState<"asc" | "desc">("sniper:rareDir", "desc");
  const [expandedRareId, setExpandedRareId] = useState<number | null>(null);

  const filtered = useMemo(
    () =>
      filterSniperDeals(deals, {
        query: deferredQuery,
        segment,
        hotOnly,
        minProfitGold,
        minDiscountPct,
        minSaleRatePct,
        maxBuyoutGold,
        sort,
        direction,
        ignoredIds: ignoredSet
      }),
    [
      deals,
      deferredQuery,
      segment,
      hotOnly,
      minProfitGold,
      minDiscountPct,
      minSaleRatePct,
      maxBuyoutGold,
      sort,
      direction,
      ignoredSet
    ]
  );

  const stats = useMemo(() => {
    const epics = filtered.filter(d => d.quality >= 4).length;
    const weapons = filtered.filter(d => d.category === "weapon").length;
    const hotCount = filtered.filter(d => d.tier === "hot").length;
    const poolHotCount = deals.filter(d => !ignoredSet.has(d.id) && d.tier === "hot").length;
    const poolTotalCount = deals.filter(d => !ignoredSet.has(d.id)).length;
    const avgDiscount = filtered.length
      ? Math.round(filtered.reduce((s, d) => s + d.discountPct, 0) / filtered.length)
      : 0;
    return { epics, weapons, hotCount, poolHotCount, poolTotalCount, avgDiscount, best: filtered[0] ?? null };
  }, [filtered, deals, ignoredSet]);

  const toggleSort = (col: SortKey) => {
    if (sort === col) setDirection(d => (d === "asc" ? "desc" : "asc"));
    else {
      setSort(col);
      setDirection(col === "floor" || col === "name" ? "asc" : "desc");
    }
  };

  const reset = () => {
    setSegment("all");
    setQuery("");
    setHotOnly(false);
    setMinProfitGold("1");
    setMinDiscountPct("15");
    setMinSaleRatePct("15");
    setMaxBuyoutGold("");
    setSort("profit");
    setDirection("desc");
    setLimit(50);
  };

  const showAllPoolDeals = () => {
    setSegment("all");
    setQuery("");
    setHotOnly(false);
    setMinProfitGold("0.5");
    setMinDiscountPct("12");
    setMinSaleRatePct("0");
    setMaxBuyoutGold("");
    setSort("profit");
    setDirection("desc");
  };

  const visible = filtered.slice(0, limit);
  const shoppingString = useMemo(
    () =>
      buildAuctionatorSearchList(
        "Horde Gear Sniper",
        filtered.slice(0, 20).map(d => d.name)
      ),
    [filtered]
  );

  const filteredRare = useMemo(
    () =>
      filterRareVendorSpawns(rareVendorSpawns, {
        hub: rareHub,
        query: deferredRareQuery,
        minProfitGold: rareMinProfit,
        includeUnlisted: rareIncludeUnlisted,
        sort: rareSort,
        direction: rareDir,
        ignoredIds: ignoredSet
      }),
    [rareVendorSpawns, rareHub, deferredRareQuery, rareMinProfit, rareIncludeUnlisted, rareSort, rareDir, ignoredSet]
  );

  const hubLoops = useMemo(
    () => buildHubWaypointLoops(rareVendorSpawns, rareVendorChecks, nowMs, ignoredSet),
    [rareVendorSpawns, rareVendorChecks, nowMs, ignoredSet]
  );

  const rareStats = useMemo(() => {
    const profitableAll = rareVendorSpawns.filter(r => !ignoredSet.has(r.id) && (r.profit ?? 0) >= 5000).length;
    const uniqueWaypoints = [...new Set(filteredRare.map(r => r.waypoint))];
    const unlisted = filteredRare.filter(r => !r.listed).length;
    const best = filteredRare.find(r => (r.profit ?? 0) > 0) ?? null;
    return {
      profitableAll,
      uniqueVendorCount: uniqueWaypoints.length,
      waypointMacro: uniqueWaypoints.join("\n"),
      unlisted,
      best
    };
  }, [rareVendorSpawns, filteredRare, ignoredSet]);

  const toggleRareSort = (col: RareSortKey) => {
    if (rareSort === col) setRareDir(d => (d === "asc" ? "desc" : "asc"));
    else {
      setRareSort(col);
      setRareDir(col === "vendorCost" || col === "zone" || col === "name" ? "asc" : "desc");
    }
  };

  const resetRare = () => {
    setRareHub("all");
    setRareQuery("");
    setRareMinProfit("0.5");
    setRareIncludeUnlisted(false);
    setRareSort("profit");
    setRareDir("desc");
  };

  const dipsStats = useMemo(() => {
    const visibleDips = historicalDips.filter(d => !ignoredSet.has(d.id));
    const actionable = visibleDips.filter(
      d => d.discountVs14dPct >= 20 && d.estProfit >= 500 && d.demand >= 10
    );
    const atLowCount = actionable.filter(d => d.isAt14dLow).length;
    return {
      visibleDips,
      totalCount: visibleDips.length,
      actionableCount: actionable.length,
      atLowCount,
      best: actionable[0] ?? visibleDips[0] ?? null
    };
  }, [historicalDips, ignoredSet]);

  const deStats = useMemo(() => {
    const visibleAh = disenchantSnipes.filter(d => !ignoredSet.has(d.id));
    const visibleCraft = craftDeShuffles.filter(d => !ignoredSet.has(d.id));
    const actionableAh = visibleAh.filter(d => d.profit >= 200 && d.roi >= 0.05);
    const actionableCraft = visibleCraft.filter(d => d.profit >= 200 && d.roi >= 0.05);
    const bestAh = actionableAh[0] ?? visibleAh[0] ?? null;
    const bestCraft = actionableCraft[0] ?? visibleCraft[0] ?? null;
    return {
      visibleAh,
      ahCount: actionableAh.length,
      craftCount: actionableCraft.length,
      bestAh,
      bestCraft
    };
  }, [disenchantSnipes, craftDeShuffles, ignoredSet]);

  return (
    <div className="space-y-4">
      <DeskHero
        icon={DESK_ICONS.sniper}
        eyebrow={
          mode === "vendors"
            ? "LIMITED-SUPPLY VENDOR SNIPES"
            : mode === "de"
              ? "CLASSIC DISENCHANT ARBITRAGE"
              : mode === "dips"
                ? "14-DAY HISTORICAL DIPS"
                : "LIVE HORDE AH SNIPER"
        }
        eyebrowRight={
          mode === "vendors"
            ? "RESPAWN TIMERS"
            : mode === "de"
              ? "DUST · ESSENCE · SHARDS"
              : mode === "dips"
                ? "MATS, CONSUMABLES & RECIPES"
                : "BOE WEAPONS, EPICS & GEAR"
        }
        title={
          mode === "vendors"
            ? "Rare Vendor Spawns"
            : mode === "de"
              ? "Disenchant Sniper"
              : mode === "dips"
                ? "14d Market Dips"
                : "AH Sniper"
        }
        description={
          mode === "vendors"
            ? "Horde & Neutral vendors that only stock rare recipes periodically (1 in stock on a respawn timer). Check them when passing through capitals or run a /way snipe loop."
            : mode === "de"
              ? "Finds Horde AH gear and craftable greens/blues whose expected Disenchant value (dust, essences, shards −5% AH cut) beats buyout or craft cost."
              : mode === "dips"
                ? "Finds fast-moving trade goods, consumables, and recipes trading well below their 14-day Horde median — with falling-knife protection."
                : "Catches underpriced Horde BoE weapons, epics, and steady-selling gear right now — cross-checked against 24h price crashes, Horde median, and Alliance fair value to block fake wall traps."
        }
        accentRgba={
          mode === "vendors"
            ? "rgba(243,201,95,0.13)"
            : mode === "de"
              ? "rgba(181,137,247,0.16)"
              : mode === "dips"
                ? "rgba(143,212,148,0.13)"
                : "rgba(198,125,247,0.13)"
        }
        actions={
          mode === "dips" ? (
            <button
              type="button"
              disabled={!dipsStats.visibleDips.length}
              onClick={() =>
                downloadCsv(
                  "vendor-ledger-14d-dips.csv",
                  ["item_id", "item", "horde_copper", "med14d_copper", "discount_pct", "profit_copper", "bw_copper", "sales_day"],
                  dipsStats.visibleDips.map(d => [
                    d.id,
                    d.name,
                    d.floor,
                    d.med14d,
                    d.discountVs14dPct,
                    d.estProfit,
                    d.bhFloor ?? "",
                    d.demand
                  ])
                )
              }
              className="fv-btn-ghost h-8 px-3 rounded-[8px] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
          ) : mode === "de" ? (
            <button
              type="button"
              disabled={!deStats.visibleAh.length}
              onClick={() =>
                downloadCsv(
                  "vendor-ledger-de-sniper.csv",
                  ["item_id", "item", "type", "quality", "ilvl", "req_ench", "buy_copper", "de_net_copper", "profit_copper", "roi_pct", "primary_mat"],
                  deStats.visibleAh.map(d => [
                    d.id,
                    d.name,
                    d.category,
                    d.quality,
                    d.itemLevel,
                    d.reqEnchanting,
                    d.cost,
                    d.expectedDeNet,
                    d.profit,
                    Math.round(d.roi * 100),
                    d.primaryMatName
                  ])
                )
              }
              className="fv-btn-ghost h-8 px-3 rounded-[8px] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
          ) : mode === "gear" ? (
            <>
              {filtered.length > 0 && (
                <CopyButton text={shoppingString} label="Copy top 20 for Auctionator" size="sm" />
              )}
              <button
                type="button"
                disabled={!filtered.length}
                onClick={() =>
                  downloadCsv(
                    "vendor-ledger-sniper.csv",
                    [
                      "item_id",
                      "item",
                      "type",
                      "quality",
                      "ilvl",
                      "buyout_copper",
                      "fair_value_copper",
                      "est_profit_copper",
                      "discount_pct",
                      "roi_pct",
                      "change24_pct",
                      "sales_day",
                      "sale_rate_pct",
                      "reason"
                    ],
                    filtered.map(d => [
                      d.id,
                      d.name,
                      d.category,
                      d.quality,
                      d.itemLevel,
                      d.floor,
                      d.targetResale,
                      d.profit,
                      d.discountPct,
                      Math.round(d.roi * 100),
                      Math.round(d.change24),
                      d.demand,
                      Math.round(d.saleRate * 100),
                      d.reason
                    ])
                  )
                }
                className="fv-btn-ghost h-8 px-3 rounded-[8px] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
            </>
          ) : (
            <>
              {rareStats.waypointMacro && (
                <CopyButton
                  text={rareStats.waypointMacro}
                  label={`Copy /way route (${rareStats.uniqueVendorCount} vendors)`}
                  size="sm"
                />
              )}
              <button
                type="button"
                disabled={!filteredRare.length}
                onClick={() =>
                  downloadCsv(
                    "vendor-ledger-rare-vendors.csv",
                    [
                      "item_id",
                      "item",
                      "profession",
                      "vendor",
                      "zone",
                      "waypoint",
                      "stock",
                      "vendor_cost_copper",
                      "horde_ah_copper",
                      "net_profit_copper",
                      "sales_day"
                    ],
                    filteredRare.map(r => [
                      r.id,
                      r.name,
                      r.profession,
                      r.vendorName,
                      r.zone,
                      r.waypoint,
                      r.stockNote,
                      r.vendorCost,
                      r.floor ?? "",
                      r.profit ?? "",
                      r.demand
                    ])
                  )
                }
                className="fv-btn-ghost h-8 px-3 rounded-[8px] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
            </>
          )
        }
      >

        {/* Desk Mode Switcher */}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <div className="fv-inset rounded-[9px] p-1 inline-flex items-center gap-1">
            <button
              type="button"
              onClick={() => setMode("gear")}
              className={`h-8 px-3 rounded-[7px] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                mode === "gear" ? "fv-pill-active" : "text-[#909aa8] hover:text-[#f1efe9]"
              }`}
            >
              <Crosshair className="w-3.5 h-3.5 text-[#c67df7]" />
              <span>AH Gear Snipes</span>
              <span className="px-1.5 py-[1px] rounded-full text-[10px] font-bold bg-black/30 text-[#c5cbd6] tabular">
                {filtered.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setMode("dips")}
              className={`h-8 px-3 rounded-[7px] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                mode === "dips" ? "fv-pill-active" : "text-[#909aa8] hover:text-[#f1efe9]"
              }`}
            >
              <TrendingDown className="w-3.5 h-3.5 text-[#8fd494]" />
              <span>14d Market Dips</span>
              <span className="px-1.5 py-[1px] rounded-full text-[10px] font-bold bg-[#8fd494]/20 text-[#9ee0ad] tabular">
                {dipsStats.actionableCount}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setMode("de")}
              className={`h-8 px-3 rounded-[7px] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                mode === "de" ? "fv-pill-active" : "text-[#909aa8] hover:text-[#f1efe9]"
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 text-[#b589f7]" />
              <span>Disenchant Sniper</span>
              <span className="px-1.5 py-[1px] rounded-full text-[10px] font-bold bg-[#b589f7]/20 text-[#e4c2ff] tabular">
                {deStats.ahCount}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setMode("vendors")}
              className={`h-8 px-3 rounded-[7px] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                mode === "vendors" ? "fv-pill-active" : "text-[#909aa8] hover:text-[#f1efe9]"
              }`}
            >
              <Clock className="w-3.5 h-3.5 text-[#f3c95f]" />
              <span>Rare Vendor Spawns</span>
              <span className="px-1.5 py-[1px] rounded-full text-[10px] font-bold bg-[#f3c95f]/20 text-[#ffdf8e] tabular">
                {rareStats.profitableAll}
              </span>
            </button>
          </div>
        </div>

        {/* Honest Live-Scan Guard for fast BoE / DE snipes */}
        {!isLocalLiveScan && (mode === "gear" || mode === "de") && (
          <div className="mt-3 px-3 py-2 rounded-[7px] bg-[#f3c95f]/[0.07] border border-[#f3c95f]/28 flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
            <span className="text-[#d6ccb4]">
              <strong className="text-[#ffdf8e]">Hourly web snapshot active:</strong> fast BoE &amp; DE snipes often sell in minutes. Load your fresh <code className="text-[#ffdf8e]">Auctionator.lua</code> for live prices or copy the Auctionator Shopping List to scan live in-game.
            </span>
            {onLoadAuctionatorFile && (
              <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] text-[11px] font-semibold bg-[#f3c95f]/18 text-[#ffdf8e] border border-[#f3c95f]/45 hover:bg-[#f3c95f]/28 transition-colors cursor-pointer shrink-0">
                Load Auctionator.lua
                <input
                  type="file"
                  accept=".lua"
                  className="hidden"
                  onChange={e => {
                    const f = e.target.files?.[0];
                    if (f) void onLoadAuctionatorFile(f);
                    e.target.value = "";
                  }}
                />
              </label>
            )}
          </div>
        )}

        {mode === "dips" ? (
          <div className="fv-stat-strip grid-cols-2 lg:grid-cols-4 mt-4">
            <div className="fv-stat-cell px-4 py-3">
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#909aa8]">14D MARKET DIPS</div>
              <div className="text-[21px] font-bold text-[#8fd494] mt-0.5 tabular">{dipsStats.actionableCount.toLocaleString()}</div>
              <div className="text-[11px] text-[#667080]">
                Fast ≥20% dips ({dipsStats.totalCount.toLocaleString()} in 15%+ pool)
              </div>
            </div>
            <div className="fv-stat-cell px-4 py-3">
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#909aa8]">TOP DIP PROFIT</div>
              <div className="mt-1">
                {dipsStats.best ? (
                  <Money value={dipsStats.best.estProfit} sign="+" tone="positive" />
                ) : (
                  <span className="text-[#667080]">—</span>
                )}
              </div>
              <div className="text-[11px] text-[#c5cbd6] truncate">
                {dipsStats.best ? `${dipsStats.best.name} (−${dipsStats.best.discountVs14dPct}%)` : "Loading 30d history"}
              </div>
            </div>
            <div className="fv-stat-cell px-4 py-3">
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#909aa8]">AT 14D LOW</div>
              <div className="text-[21px] font-bold text-[#ffdf8e] mt-0.5 tabular">
                {dipsStats.atLowCount}
              </div>
              <div className="text-[11px] text-[#667080]">Trading within 8% of 2-week bottom</div>
            </div>
            <div className="fv-stat-cell px-4 py-3">
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#909aa8]">HISTORY DEPTH</div>
              <div className="text-[16px] font-bold text-[#c67df7] mt-1">30d Daily + 7d Hourly</div>
              <div className="text-[11px] text-[#667080]">Click any item for live price chart</div>
            </div>
          </div>
        ) : mode === "de" ? (
          <div className="fv-stat-strip grid-cols-2 lg:grid-cols-4 mt-4">
            <div className="fv-stat-cell px-4 py-3">
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#909aa8]">AH DE SNIPES</div>
              <div className="text-[21px] font-bold text-[#c67df7] mt-0.5 tabular">{deStats.ahCount.toLocaleString()}</div>
              <div className="text-[11px] text-[#667080]">Gear priced below net DE value</div>
            </div>
            <div className="fv-stat-cell px-4 py-3">
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#909aa8]">TOP AH DE PROFIT</div>
              <div className="mt-1">
                {deStats.bestAh ? (
                  <Money value={deStats.bestAh.profit} sign="+" tone="positive" />
                ) : (
                  <span className="text-[#667080]">—</span>
                )}
              </div>
              <div className="text-[11px] text-[#c5cbd6] truncate">
                {deStats.bestAh?.name || (loading ? "Scanning live gear…" : "No AH DE snipes right now")}
              </div>
            </div>
            <div className="fv-stat-cell px-4 py-3">
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#909aa8]">CRAFT → DE SHUFFLES</div>
              <div className="text-[21px] font-bold text-[#ffdf8e] mt-0.5 tabular">{deStats.craftCount.toLocaleString()}</div>
              <div className="text-[11px] text-[#c5cbd6] truncate">
                {deStats.bestCraft ? `Top: ${deStats.bestCraft.name}` : "Tailoring / LW / BS / Eng"}
              </div>
            </div>
            <div className="fv-stat-cell px-4 py-3">
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#909aa8]">MAT CONVERSION</div>
              <div className="text-[16px] font-bold text-[#8fd494] mt-1">3:1 Essence + 5% cut</div>
              <div className="text-[11px] text-[#667080]">Classic Era exact DE brackets</div>
            </div>
          </div>
        ) : mode === "gear" ? (
          <div className="fv-stat-strip grid-cols-2 lg:grid-cols-4 mt-4">
            <div className="fv-stat-cell px-4 py-3">
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#909aa8]">LIVE SNIPES</div>
              <div className="text-[21px] font-bold text-[#8fd494] mt-0.5 tabular">{filtered.length.toLocaleString()}</div>
              <div className="text-[11px] text-[#667080]">
                {stats.hotCount} hot · {stats.epics} epics · {stats.weapons} weapons
              </div>
            </div>
            <div className="fv-stat-cell px-4 py-3">
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#909aa8]">TOP SNIPE PROFIT</div>
              <div className="mt-1">
                {stats.best ? <Money value={stats.best.profit} sign="+" tone="positive" /> : <span className="text-[#667080]">—</span>}
              </div>
              <div className="text-[11px] text-[#c5cbd6] truncate">
                {stats.best?.name ||
                  (loading && !deals.length
                    ? "Scanning live listings…"
                    : stats.poolTotalCount > 0
                      ? `${stats.poolTotalCount} deals hidden by filters`
                      : "No mispriced gear in current scan")}
              </div>
            </div>
            <div className="fv-stat-cell px-4 py-3">
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#909aa8]">AVG DISCOUNT</div>
              <div className="text-[21px] font-bold text-[#ffdf8e] mt-0.5 tabular">
                {stats.avgDiscount > 0 ? `−${stats.avgDiscount}%` : "—"}
              </div>
              <div className="text-[11px] text-[#667080]">Below conservative fair value</div>
            </div>
            <div className="fv-stat-cell px-4 py-3">
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#909aa8]">ANTI-TRAP GUARD</div>
              <div className="text-[16px] font-bold text-[#c67df7] mt-1">14d Med + Ally</div>
              <div className="text-[11px] text-[#667080]">Deposit drag · 5% Horde cut</div>
            </div>
          </div>
        ) : (
          <div className="fv-stat-strip grid-cols-2 lg:grid-cols-4 mt-4">
            <div className="fv-stat-cell px-4 py-3">
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#909aa8]">MATCHING SPAWNS</div>
              <div className="text-[21px] font-bold text-[#ffdf8e] mt-0.5 tabular">{filteredRare.length}</div>
              <div className="text-[11px] text-[#667080]">
                {rareStats.profitableAll} paying ≥50s on Horde AH
              </div>
            </div>
            <div className="fv-stat-cell px-4 py-3">
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#909aa8]">TOP VENDOR SNIPE</div>
              <div className="mt-1">
                {rareStats.best ? (
                  <Money value={rareStats.best.profit} sign="+" tone="positive" />
                ) : (
                  <span className="text-[#667080]">—</span>
                )}
              </div>
              <div className="text-[11px] text-[#c5cbd6] truncate">
                {rareStats.best ? `${rareStats.best.name} (${rareStats.best.vendorName})` : "Adjust filters"}
              </div>
            </div>
            <div className="fv-stat-cell px-4 py-3">
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#909aa8]">VENDORS IN ROUTE</div>
              <div className="text-[21px] font-bold text-[#8cc0fb] mt-0.5 tabular">{rareStats.uniqueVendorCount}</div>
              <div className="text-[11px] text-[#667080]">All with verified /way pins</div>
            </div>
            <div className="fv-stat-cell px-4 py-3">
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#909aa8]">NOT ON HORDE AH</div>
              <div className="text-[21px] font-bold text-[#9ee0ad] mt-0.5 tabular">{rareStats.unlisted}</div>
              <div className="text-[11px] text-[#667080]">0 listings — set your own price</div>
            </div>
          </div>
        )}
      </DeskHero>

      {mode === "dips" ? (
        <MarketDipsSection
          deals={historicalDips}
          hordeHouseId={hordeHouseId}
          bwHouseId={bwHouseId}
          bwHistoryMap={bwHistoryMap}
          bwMetaMap={bwMetaMap}
          loading={loading}
          historyLoading={historyLoading}
          watchlistSet={watchlistSet}
          ignoredSet={ignoredSet}
          onToggleWatchlist={onToggleWatchlist}
          onToggleIgnored={onToggleIgnored}
        />
      ) : mode === "de" ? (
        <DisenchantSniperSection
          ahDeals={disenchantSnipes}
          bwDeals={bwDisenchantSnipes}
          craftDeals={craftDeShuffles}
          keyMatPrices={deKeyMatPrices}
          loading={loading}
          watchlistSet={watchlistSet}
          ignoredSet={ignoredSet}
          onToggleWatchlist={onToggleWatchlist}
          onToggleIgnored={onToggleIgnored}
        />
      ) : mode === "vendors" ? (
        <>
          {/* Quick Hub /way Snipe Loops */}
          <section className="fv-panel p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="fv-diamond-head font-ui text-[13.5px] font-semibold text-[#ffdf8e]">
                  Quick Hub /way Loops
                </span>
                <span className="text-xs text-[#667080]">
                  Paste once in-game whenever you arrive at a hub to pin every rare vendor there
                </span>
              </div>
              {Object.keys(rareVendorChecks).length > 0 && (
                <span className="text-[11px] font-semibold text-[#9ee0ad]">
                  {Object.keys(rareVendorChecks).length} timer{Object.keys(rareVendorChecks).length === 1 ? "" : "s"} tracked
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-2.5">
              {hubLoops.map(loop => {
                const selected = rareHub === loop.hub;
                return (
                  <div
                    key={loop.hub}
                    className={`p-3 rounded-[9px] border transition-colors flex flex-col justify-between gap-2 ${
                      selected
                        ? "bg-[#1a2634] border-[rgba(243,201,95,0.48)]"
                        : "bg-[#0e1218] border-[rgba(168,186,206,0.13)] hover:border-[rgba(168,186,206,0.28)]"
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <button
                          type="button"
                          onClick={() => setRareHub(selected ? "all" : loop.hub)}
                          className="font-ui text-[13px] font-bold text-[#f3f1eb] hover:text-[#ffdf8e] cursor-pointer text-left truncate"
                          title={`Filter table to ${loop.hub}`}
                        >
                          {loop.hub}
                        </button>
                        <span className="px-1.5 py-[1px] rounded text-[10px] font-semibold bg-[#171d27] text-[#c9a36b] border border-[rgba(210,173,104,0.28)] whitespace-nowrap">
                          {loop.vendorCount} {loop.vendorCount === 1 ? "vendor" : "vendors"}
                        </span>
                      </div>
                      <div
                        className="text-[11px] text-[#909aa8] truncate"
                        title={loop.vendorNames.join(", ")}
                      >
                        {loop.vendorNames.join(", ")}
                      </div>
                      {loop.bestProfit !== null && loop.bestProfit > 0 && (
                        <div className="text-[10.5px] text-[#667080] inline-flex items-center gap-1">
                          <span>Top</span>
                          <Money value={loop.bestProfit} sign="+" tone="positive" size="sm" />
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-[rgba(168,186,206,0.1)]">
                      <span
                        className={`text-[10.5px] font-semibold ${
                          loop.coolingCount > 0 ? "text-[#ffdf8e]" : "text-[#8fd494]"
                        }`}
                      >
                        {loop.coolingCount > 0
                          ? `${loop.coolingCount} on timer`
                          : `${loop.recipeCount} to check`}
                      </span>
                      <CopyButton
                        text={loop.waypointMacro}
                        label="/way loop"
                        title={loop.waypointMacro}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Hub Filter Pills */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {RARE_HUBS.map(hub => (
                <button
                  key={hub}
                  type="button"
                  onClick={() => setRareHub(hub)}
                  className={`h-[34px] px-3 rounded-[8px] font-ui text-[12.5px] font-semibold cursor-pointer ${
                    rareHub === hub ? "fv-pill-active" : "fv-pill"
                  }`}
                >
                  {hub === "all" ? "All hubs" : hub}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setRareIncludeUnlisted(v => !v)}
              title="Show rare vendor recipes that currently have 0 listings on the Horde AH (open market)."
              className={`h-[34px] px-3 rounded-[8px] font-ui text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer border transition-colors ${
                rareIncludeUnlisted
                  ? "bg-[#f3c95f]/14 text-[#ffdf8e] border-[#f3c95f]/35"
                  : "fv-pill text-[#909aa8]"
              }`}
            >
              <span>Include unlisted (0 on AH)</span>
            </button>
          </div>

          {/* Rare Vendor Spawns Table */}
          <section className="fv-panel overflow-hidden">
            <div className="p-3.5 sm:p-4 border-b border-[rgba(168,186,206,0.12)] flex flex-wrap items-center gap-2.5 text-xs text-[#909aa8]">
              <div className="fv-inset rounded-[8px] flex items-center gap-2 px-3 h-9 flex-1 min-w-[200px]">
                <Search className="w-4 h-4 text-[#909aa8] shrink-0" />
                <input
                  type="search"
                  value={rareQuery}
                  onChange={e => setRareQuery(e.target.value)}
                  placeholder="Search recipe, vendor, zone, or profession…"
                  className="w-full bg-transparent text-[13px] text-[#f1efe9] placeholder:text-[#667080] focus:outline-none"
                />
              </div>
              <label className="inline-flex items-center gap-1.5">
                <span>Min profit (g)</span>
                <input
                  type="number"
                  min={0}
                  step="0.5"
                  value={rareMinProfit}
                  onChange={e => setRareMinProfit(e.target.value)}
                  className="fv-inset w-16 h-8 px-2 rounded-[6px] text-[#f1efe9] tabular focus:outline-none"
                />
              </label>
              <button
                type="button"
                onClick={resetRare}
                className="inline-flex items-center gap-1 text-[#909aa8] hover:text-[#ffdf8e] cursor-pointer ml-auto"
              >
                <RotateCcw className="w-3 h-3" />
                Reset
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse min-w-[1080px]">
                <thead>
                  <tr className="fv-table-head text-[10.5px] font-bold uppercase tracking-[0.12em] text-[#909aa8]">
                    <th className="py-3 pl-4 pr-2 text-left">
                      <button type="button" onClick={() => toggleRareSort("name")} className="hover:text-[#ffdf8e] cursor-pointer">
                        RARE RECIPE / ITEM {rareSort === "name" ? (rareDir === "asc" ? "↑" : "↓") : ""}
                      </button>
                    </th>
                    <th className="py-3 px-2.5 text-left w-[220px]">
                      <button type="button" onClick={() => toggleRareSort("zone")} className="hover:text-[#ffdf8e] cursor-pointer">
                        VENDOR &amp; /WAY {rareSort === "zone" ? (rareDir === "asc" ? "↑" : "↓") : ""}
                      </button>
                    </th>
                    <th className="py-3 px-2.5 text-right w-[96px]">
                      <button type="button" onClick={() => toggleRareSort("vendorCost")} className="hover:text-[#ffdf8e] cursor-pointer">
                        BUY {rareSort === "vendorCost" ? (rareDir === "asc" ? "↑" : "↓") : ""}
                      </button>
                    </th>
                    <th className="py-3 px-2.5 text-right w-[112px]">
                      <button type="button" onClick={() => toggleRareSort("floor")} className="hover:text-[#ffdf8e] cursor-pointer">
                        HORDE AH {rareSort === "floor" ? (rareDir === "asc" ? "↑" : "↓") : ""}
                      </button>
                    </th>
                    <th className="py-3 px-2.5 text-right w-[124px]">
                      <button type="button" onClick={() => toggleRareSort("profit")} className="hover:text-[#ffdf8e] cursor-pointer">
                        NET PROFIT {rareSort === "profit" ? (rareDir === "asc" ? "↑" : "↓") : ""}
                      </button>
                    </th>
                    <th className="py-3 px-2.5 text-right w-[120px]">
                      <button type="button" onClick={() => toggleRareSort("demand")} className="hover:text-[#ffdf8e] cursor-pointer">
                        SELLS {rareSort === "demand" ? (rareDir === "asc" ? "↑" : "↓") : ""}
                      </button>
                    </th>
                    <th className="py-3 px-2.5 text-right w-[148px]">RESPAWN / CHECK</th>
                    <th className="py-3 pl-2 pr-2 text-right w-[104px]">TOOLS</th>
                    <th className="py-3 pl-1 pr-3 w-8" />
                  </tr>
                </thead>
                <tbody>
                  {!filteredRare.length ? (
                    <tr>
                      <td colSpan={9} className="py-12 px-4 text-center text-sm text-[#909aa8]">
                        No rare vendor spawns match your current filters. Lower Min profit or switch to All hubs.
                      </td>
                    </tr>
                  ) : (
                    filteredRare.map(row => {
                      const watched = watchlistSet.has(row.id);
                      const open = expandedRareId === row.id;
                      const checkEntry = rareVendorChecks[row.id];
                      const timer = evaluateRareVendorTimer(row, checkEntry, nowMs);
                      return (
                        <Fragment key={row.id}>
                          <tr
                            onClick={() => setExpandedRareId(open ? null : row.id)}
                            className={`fv-row cursor-pointer ${open ? "fv-row-open" : ""} ${
                              timer.phase === "cooling" || timer.phase === "checked-recently" ? "opacity-75" : ""
                            }`}
                          >
                            <td className="py-2.5 pl-4 pr-2 align-middle">
                              <div
                                data-item-id={row.id}
                                data-item-name={row.name}
                                data-item-quality={row.quality}
                                data-item-icon={row.icon}
                                className="flex items-center gap-3 min-w-0"
                              >
                                <ItemIcon icon={row.icon} quality={row.quality} category="recipes" />
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className={`font-ui text-[13.5px] font-semibold leading-snug ${rarityTextClass(row.quality)}`}>
                                      {row.name}
                                    </span>
                                    <span
                                      title="Limited-supply vendor item on a respawn timer — buy immediately whenever you see it in stock"
                                      className="px-1.5 py-[1px] rounded-[4px] text-[10px] font-semibold bg-[#e8a25a]/15 text-[#f3bd7e] border border-[#e8a25a]/35"
                                    >
                                      {row.stockNote}
                                    </span>
                                  </div>
                                  <div className="text-[11px] text-[#667080] mt-0.5">
                                    {row.profession}
                                    {row.demand > 0 ? ` · ≈${row.demand.toFixed(1)}/d` : ""}
                                  </div>
                                </div>
                              </div>
                            </td>

                            <td className="py-2.5 px-2.5 align-middle">
                              <div className="flex flex-col items-start gap-1 text-[12px]">
                                <a
                                  href={`https://www.wowhead.com/forever/npc=${row.npcId}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onClick={e => e.stopPropagation()}
                                  className="inline-flex items-center gap-1 text-[#c9a36b] hover:text-[#ffdf8e] hover:underline font-medium"
                                >
                                  <MapPin className="w-3 h-3 shrink-0 text-[#8f6a3d]" />
                                  <span>
                                    {row.vendorName} · {row.zone}
                                  </span>
                                  <ExternalLink className="w-2.5 h-2.5 opacity-70" />
                                </a>
                                <CopyButton text={row.waypoint} label="/way" title={row.waypoint} />
                              </div>
                            </td>

                            <td className="py-2.5 px-2.5 text-right align-middle">
                              <Money value={row.vendorCost} size="sm" />
                            </td>

                            <td className="py-2 px-2.5 text-right align-middle whitespace-nowrap">
                              <DualHousePrice
                                hordeFloor={row.listed ? row.floor : null}
                                bwFloor={houseFloors?.get(row.id)?.neutral}
                                bwMeta={bwMetaMap?.get(row.id) ?? null}
                                mode="sell"
                                subNote={row.listed ? `${row.qty} on Horde` : "0 on Horde · open market"}
                              />
                            </td>

                            <td className="py-2.5 px-2.5 text-right align-middle">
                              {row.profit !== null ? (
                                <div className="inline-flex flex-col items-end gap-0.5">
                                  <ProfitCell profit={row.profit} roi={row.roi} />
                                  {row.anomaly && row.anomaly.level !== "ok" && (
                                    <AnomalyBadge anomaly={row.anomaly} />
                                  )}
                                </div>
                              ) : (
                                <span className="text-xs text-[#667080]">Open market</span>
                              )}
                            </td>

                            <td className="py-2.5 px-2.5 text-right align-middle whitespace-nowrap">
                              <StockSpeed
                                demand={row.demand}
                                stockDays={row.stockDays}
                                stockQty={row.qty}
                                saleRate={row.saleRate}
                                bwMeta={bwMetaMap?.get(row.id) ?? null}
                              />
                            </td>

                            <td
                              className="py-2.5 px-2.5 text-right align-middle"
                              onClick={e => e.stopPropagation()}
                            >
                              <div className="flex flex-col items-end gap-1" title={timer.detail}>
                                <span
                                  className={`text-[11px] font-semibold tabular ${
                                    timer.phase === "window-open"
                                      ? "text-[#8fd494]"
                                      : timer.phase === "cooling"
                                        ? "text-[#ffdf8e]"
                                        : timer.phase === "checked-recently"
                                          ? "text-[#909aa8]"
                                          : "text-[#667080]"
                                  }`}
                                >
                                  {timer.label}
                                </span>
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => onSetRareVendorCheck(row.id, "bought", Date.now())}
                                    className="px-1.5 h-[22px] rounded-[5px] text-[10.5px] font-semibold bg-[#8fd494]/14 text-[#9ee0ad] border border-[#8fd494]/35 hover:bg-[#8fd494]/24 cursor-pointer"
                                    title={`Mark bought now — starts ~${timer.minMinutes}–${timer.maxMinutes}m respawn timer`}
                                  >
                                    Bought
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onSetRareVendorCheck(row.id, "empty", Date.now())}
                                    className="px-1.5 h-[22px] rounded-[5px] text-[10.5px] font-semibold bg-[#171c24] text-[#909aa8] border border-[rgba(168,186,206,0.2)] hover:text-[#f1efe9] cursor-pointer"
                                    title="Mark checked empty — reminds you to recheck in ~20m"
                                  >
                                    Empty
                                  </button>
                                  {checkEntry && (
                                    <button
                                      type="button"
                                      onClick={() => onSetRareVendorCheck(row.id, null)}
                                      className="p-0.5 text-[#667080] hover:text-[#ffdf8e] cursor-pointer"
                                      title="Clear timer"
                                      aria-label={`Reset timer for ${row.name}`}
                                    >
                                      <RotateCcw className="w-3 h-3" />
                                    </button>
                                  )}
                                </div>
                              </div>
                            </td>

                            <td
                              className="py-2.5 pl-2 pr-2 text-right align-middle"
                              onClick={e => e.stopPropagation()}
                            >
                              <div className="inline-flex items-center justify-end gap-1">
                                <button
                                  type="button"
                                  onClick={() => onToggleWatchlist(row.id)}
                                  title={watched ? "Remove from Watchlist" : "Add to Watchlist & set price alert"}
                                  className={`p-1.5 rounded-[5px] cursor-pointer ${
                                    watched
                                      ? "text-[#f3c95f] bg-[#f3c95f]/12"
                                      : "text-[#667080] hover:text-[#ffdf8e] hover:bg-white/5"
                                  }`}
                                >
                                  <Star className={`w-3.5 h-3.5 ${watched ? "fill-[#f3c95f]" : ""}`} />
                                </button>
                                <a
                                  href={`https://umbralmarket.com/forever/item/${row.id}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="fv-btn-ghost px-2 py-1 rounded-[5px] text-[11px] font-semibold inline-flex items-center gap-1"
                                  title="Check on Umbral Market"
                                >
                                  AH <ExternalLink className="w-2.5 h-2.5" />
                                </a>
                                <button
                                  type="button"
                                  onClick={() => onToggleIgnored(row.id)}
                                  title="Hide this item"
                                  className="p-1.5 rounded-[5px] text-[#667080] hover:text-[#f07a62] hover:bg-[#f07a62]/10 cursor-pointer"
                                >
                                  <EyeOff className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>

                            <td className="py-2.5 pl-1 pr-3 text-right align-middle">
                              <ChevronDown
                                className={`w-4 h-4 text-[#667080] transition-transform duration-150 inline-block ${
                                  open ? "rotate-180 text-[#f3c95f]" : ""
                                }`}
                              />
                            </td>
                          </tr>

                          {open && (
                            <tr>
                              <td colSpan={9} className="p-0">
                                <div className="fv-det px-5 py-4 space-y-3 text-xs">
                                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                                    <div className="p-2.5 rounded-[7px] bg-[#0c0f14] border border-[rgba(168,186,206,0.12)]">
                                      <div className="text-[10px] uppercase tracking-wider text-[#909aa8]">Vendor Spawn</div>
                                      <div className="mt-1 font-semibold text-[#ffdf8e]">{row.vendorName}</div>
                                      <div className="text-[10.5px] text-[#667080] mt-0.5">
                                        {row.zone} ({row.x.toFixed(1)}, {row.y.toFixed(1)}) · {row.stockNote}
                                      </div>
                                    </div>
                                    <div className="p-2.5 rounded-[7px] bg-[#0c0f14] border border-[rgba(168,186,206,0.12)]">
                                      <div className="text-[10px] uppercase tracking-wider text-[#909aa8]">Vendor Cost</div>
                                      <div className="mt-1"><Money value={row.vendorCost} size="sm" /></div>
                                      <div className="text-[10.5px] text-[#667080] mt-0.5">Base {row.baseCost !== row.vendorCost ? "−10% Honored" : "NPC price"}</div>
                                    </div>
                                    <div className="p-2.5 rounded-[7px] bg-[#0c0f14] border border-[rgba(168,186,206,0.12)]">
                                      <div className="text-[10px] uppercase tracking-wider text-[#909aa8]">Horde AH Resale (−5%)</div>
                                      <div className="mt-1"><Money value={row.netResale} size="sm" tone="gold" /></div>
                                      <div className="text-[10.5px] text-[#667080] mt-0.5">
                                        {row.listed ? `${row.qty} listed · ${row.profession}` : "0 listed on Horde AH"}
                                      </div>
                                    </div>
                                    <div className="p-2.5 rounded-[7px] bg-[#0c0f14] border border-[rgba(143,212,148,0.22)]">
                                      <div className="text-[10px] uppercase tracking-wider text-[#8fd494]">Respawn Status</div>
                                      <div className="mt-1 font-semibold text-[#f1efe9]">{timer.label}</div>
                                      <div className="text-[10.5px] text-[#667080] mt-0.5">{timer.detail}</div>
                                    </div>
                                  </div>

                                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                                    <code className="px-2.5 py-1 rounded-[6px] bg-[#0c0f14] border border-[rgba(168,186,206,0.14)] text-[11px] text-[#ffdf8e] font-mono">
                                      {row.waypoint}
                                    </code>
                                    <div className="flex flex-wrap items-center gap-2">
                                      <CopyButton text={row.waypoint} label="Copy /way" size="sm" />
                                      <CopyButton text={row.name} label="Copy name" size="sm" />
                                      <a
                                        href={`https://www.wowhead.com/forever/npc=${row.npcId}`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="fv-btn-ghost px-2.5 py-1.5 rounded-[6px] font-semibold inline-flex items-center gap-1"
                                      >
                                        Vendor Map <ExternalLink className="w-3 h-3" />
                                      </a>
                                      <a
                                        href={`https://www.wowhead.com/forever/item=${row.id}`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="fv-btn-ghost px-2.5 py-1.5 rounded-[6px] font-semibold inline-flex items-center gap-1"
                                      >
                                        Wowhead <ExternalLink className="w-3 h-3" />
                                      </a>
                                      <a
                                        href={`https://umbralmarket.com/forever/item/${row.id}`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="fv-btn-ghost px-2.5 py-1.5 rounded-[6px] font-semibold inline-flex items-center gap-1"
                                      >
                                        Umbral <ExternalLink className="w-3 h-3" />
                                      </a>
                                    </div>
                                  </div>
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
                Showing {filteredRare.length} of {rareVendorSpawns.length} curated limited-supply Horde &amp; neutral vendor spawns
              </span>
              <span className="text-[11px] text-[#667080]">
                Tip: Park an alt at Everlook / Moonglade / Booty Bay or check Borya &amp; Kor&apos;geld in Orgrimmar between queues
              </span>
            </div>
          </section>
        </>
      ) : (
        <>

      {/* Segment & Confidence Pills */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ["all", "All gear"],
              ["epic", "Epics"],
              ["weapon", "Weapons"],
              ["armor", "Armor"],
              ["rare", "Rares (Blue)"]
            ] as [SegmentKey, string][]
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setSegment(key)}
              className={`h-[34px] px-3 rounded-[8px] font-ui text-[12.5px] font-semibold cursor-pointer ${
                segment === key ? "fv-pill-active" : "fv-pill"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setHotOnly(v => !v)}
          title="Only show confirmed snipes (active wall undercut, ≥18% 24h price crash, or well below Alliance AH)."
          className={`h-[34px] px-3 rounded-[8px] font-ui text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer border transition-colors ${
            hotOnly
              ? "bg-[#8fd494]/14 text-[#9ee0ad] border-[#8fd494]/40"
              : "fv-pill text-[#909aa8]"
          }`}
        >
          <Flame className="w-3.5 h-3.5" />
          <span>Hot snipes only</span>
        </button>
      </div>

      {/* Filter Bar & Sniper Table */}
      <section className="fv-panel overflow-hidden">
        <div className="p-3.5 sm:p-4 border-b border-[rgba(168,186,206,0.12)] flex flex-wrap items-center gap-2.5 text-xs text-[#909aa8]">
          <div className="fv-inset rounded-[8px] flex items-center gap-2 px-3 h-9 flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-[#909aa8] shrink-0" />
            <input
              type="search"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Search weapons, epics, armor by name or ID…"
              className="w-full bg-transparent text-[13px] text-[#f1efe9] placeholder:text-[#667080] focus:outline-none"
            />
          </div>
          <label className="inline-flex items-center gap-1.5">
            <span>Min profit (g)</span>
            <input
              type="number"
              min={0.5}
              step="0.5"
              value={minProfitGold}
              onChange={e => setMinProfitGold(e.target.value)}
              className="fv-inset w-16 h-8 px-2 rounded-[6px] text-[#f1efe9] tabular focus:outline-none"
            />
          </label>
          <label className="inline-flex items-center gap-1.5">
            <span>Min discount %</span>
            <input
              type="number"
              min={0}
              step="5"
              value={minDiscountPct}
              onChange={e => setMinDiscountPct(e.target.value)}
              className="fv-inset w-16 h-8 px-2 rounded-[6px] text-[#f1efe9] tabular focus:outline-none"
            />
          </label>
          <label className="inline-flex items-center gap-1.5">
            <span>Min sell %</span>
            <input
              type="number"
              min={0}
              step="5"
              value={minSaleRatePct}
              onChange={e => setMinSaleRatePct(e.target.value)}
              className="fv-inset w-16 h-8 px-2 rounded-[6px] text-[#f1efe9] tabular focus:outline-none"
            />
          </label>
          <label className="inline-flex items-center gap-1.5">
            <span>Max buyout (g)</span>
            <input
              type="number"
              min={0}
              step="10"
              value={maxBuyoutGold}
              onChange={e => setMaxBuyoutGold(e.target.value)}
              placeholder="Any"
              className="fv-inset w-20 h-8 px-2 rounded-[6px] text-[#f1efe9] placeholder:text-[#667080] tabular focus:outline-none"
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
          <table className="w-full border-collapse min-w-[840px]">
            <thead>
              <tr className="fv-table-head text-[10.5px] font-bold uppercase tracking-[0.12em] text-[#909aa8]">
                <th className="py-3 pl-4 pr-2 text-left">
                  <button type="button" onClick={() => toggleSort("name")} className="hover:text-[#ffdf8e] cursor-pointer">
                    ITEM {sort === "name" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-3 px-2 text-right w-[118px]">
                  <button type="button" onClick={() => toggleSort("floor")} className="hover:text-[#ffdf8e] cursor-pointer">
                    BUY NOW {sort === "floor" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-3 px-2 text-right w-[112px]">FAIR VALUE</th>
                <th className="py-3 px-2 text-left w-[190px]">
                  <button type="button" onClick={() => toggleSort("discountPct")} className="hover:text-[#ffdf8e] cursor-pointer">
                    SNIPE SIGNAL {sort === "discountPct" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-3 px-2 text-right w-[124px]">
                  <button type="button" onClick={() => toggleSort("profit")} className="hover:text-[#ffdf8e] cursor-pointer">
                    EST. PROFIT {sort === "profit" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-3 px-2 text-right w-[114px]">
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
                  <td colSpan={7} className="py-12 text-center text-sm text-[#909aa8]">
                    Scanning live EU PvP Horde weapons, epics, and gear…
                  </td>
                </tr>
              ) : !visible.length ? (
                <tr>
                  <td colSpan={7} className="py-12 px-4 text-center text-sm text-[#909aa8]">
                    <div className="space-y-2.5">
                      <div>
                        {stats.poolTotalCount > 0
                          ? `No gear snipes match your current filters — ${stats.poolTotalCount} live deal${stats.poolTotalCount === 1 ? "" : "s"} (${stats.poolHotCount} Hot) exist in the current scan.`
                          : "No mispriced liquid BoE gear found in the latest hourly Horde snapshot. Try 14d Market Dips, Disenchant Sniper, or load a fresh Auctionator.lua scan."}
                      </div>
                      {stats.poolTotalCount > 0 && (
                        <button
                          type="button"
                          onClick={showAllPoolDeals}
                          className="fv-btn-primary h-8 px-3.5 rounded-[7px] text-xs font-semibold cursor-pointer"
                        >
                          Show all {stats.poolTotalCount} live gear deals
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                visible.map(deal => {
                  const open = expandedId === deal.id;
                  return (
                    <Fragment key={deal.id}>
                      <tr
                        onClick={() => setExpandedId(open ? null : deal.id)}
                        className={`fv-row cursor-pointer ${open ? "fv-row-open" : ""}`}
                      >
                        <td className="py-2.5 pl-4 pr-2 max-w-[270px]">
                          <div
                            data-item-id={deal.id}
                            data-item-name={deal.name}
                            data-item-quality={deal.quality}
                            data-item-icon={deal.icon}
                            className="flex items-center gap-2.5 min-w-0"
                          >
                            <ItemIcon icon={deal.icon} quality={deal.quality} category="gear" />
                            <div className="min-w-0">
                              <div className={`font-ui text-[13.5px] font-semibold leading-snug truncate ${rarityTextClass(deal.quality)}`}>
                                {deal.name}
                              </div>
                              <div className="text-[11px] text-[#667080]">
                                {deal.category === "weapon" ? "Weapon" : "Armor"}
                                {deal.itemLevel > 0 && ` · iLvl ${deal.itemLevel}`}
                                {` · #${deal.id}`}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="py-2 px-2.5 text-right align-middle whitespace-nowrap">
                          <DualHousePrice
                            hordeFloor={deal.floor}
                            bwFloor={houseFloors?.get(deal.id)?.neutral}
                            bwMeta={bwMetaMap?.get(deal.id) ?? null}
                            mode="buy"
                            subNote={deal.change24 <= -10 ? `${Math.round(deal.change24)}% 24h` : undefined}
                          />
                        </td>

                        <td className="py-2.5 px-2.5 text-right align-middle whitespace-nowrap">
                          <Money value={deal.targetResale} size="sm" tone="muted" />
                          <div className="text-[10.5px] font-mono-num text-[#8fd494] mt-0.5">
                            −{deal.discountPct}% off
                          </div>
                        </td>

                        <td className="py-2.5 px-2.5 align-middle">
                          <span
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[5px] border text-[10.5px] font-semibold leading-none ${
                              deal.tier === "hot"
                                ? "bg-[#8fd494]/14 text-[#9ee0ad] border-[#8fd494]/40"
                                : "bg-[#f3c95f]/12 text-[#ffdf8e] border-[#f3c95f]/35"
                            }`}
                          >
                            <Crosshair className="w-3 h-3 shrink-0" />
                            <span>{deal.tier === "hot" ? "Hot snipe" : "Value dip"}</span>
                          </span>
                          <div className="text-[10.5px] text-[#909aa8] mt-0.5 truncate max-w-[205px]" title={deal.reason}>
                            {deal.reason}
                          </div>
                        </td>

                        <td className="py-2.5 px-2.5 text-right align-middle whitespace-nowrap">
                          <ProfitCell profit={deal.profit} roi={deal.roi} />
                        </td>

                        <td className="py-2.5 px-2.5 text-right align-middle whitespace-nowrap">
                          <StockSpeed
                            demand={deal.demand}
                            stockDays={deal.stockDays}
                            stockQty={deal.qty}
                            saleRate={deal.saleRate}
                            bwMeta={bwMetaMap?.get(deal.id) ?? null}
                          />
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
                          <td colSpan={7} className="p-0">
                            <div className="fv-det px-5 py-4 space-y-3 text-xs">
                              <PriceHistoryChart
                                itemId={deal.id}
                                houseId={hordeHouseId}
                                summary={historyMap?.get(deal.id)}
                                currentFloor={deal.floor}
                                bwHouseId={bwHouseId}
                                bwSummary={bwHistoryMap?.get(deal.id)}
                                currentBwFloor={houseFloors?.get(deal.id)?.neutral ?? null}
                              />
                              <div className="flex flex-wrap items-center justify-between gap-4">
                              <div className="flex flex-wrap items-center gap-6">
                                <div>
                                  <div className="text-[10px] uppercase tracking-wider text-[#909aa8]">Buy on Horde AH</div>
                                  <div className="mt-1"><Money value={deal.floor} /></div>
                                </div>
                                <div>
                                  <div className="text-[10px] uppercase tracking-wider text-[#909aa8]">Target resale (−5%)</div>
                                  <div className="mt-1"><Money value={deal.netResale} /></div>
                                </div>
                                <div>
                                  <div className="text-[10px] uppercase tracking-wider text-[#8fd494]">Est. net profit</div>
                                  <div className="mt-1"><Money value={deal.profit} sign="+" tone="positive" /></div>
                                  {deal.estDepositDrag ? (
                                    <div className="text-[10px] text-[#667080] mt-0.5">
                                      after −<Money value={deal.estDepositDrag} size="sm" tone="muted" /> relist deposit
                                    </div>
                                  ) : null}
                                </div>
                                <div>
                                  <div className="text-[10px] uppercase tracking-wider text-[#909aa8]">14d Horde med</div>
                                  <div className="mt-1"><Money value={deal.histMed14d ?? (deal.median || null)} size="sm" tone="muted" /></div>
                                </div>
                                <div>
                                  <div className="text-[10px] uppercase tracking-wider text-[#e0ad4a]">Blackwater (BW)</div>
                                  <div className="mt-1">
                                    <Money
                                      value={houseFloors?.get(deal.id)?.neutral ?? null}
                                      size="sm"
                                      tone="gold"
                                      emptyText="Not listed"
                                    />
                                  </div>
                                </div>
                                <div>
                                  <div className="text-[10px] uppercase tracking-wider text-[#4f93ea]">Alliance floor</div>
                                  <div className="mt-1"><Money value={deal.allianceFloor} size="sm" tone="muted" /></div>
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-2">
                                <CopyButton text={deal.name} label="Copy name" size="sm" />
                                <a
                                  href={`https://umbralmarket.com/forever/item/${deal.id}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="fv-btn-ghost px-2.5 py-1.5 rounded-[6px] font-semibold inline-flex items-center gap-1"
                                >
                                  Umbral <ExternalLink className="w-3 h-3" />
                                </a>
                                <a
                                  href={`https://www.wowhead.com/forever/item=${deal.id}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="fv-btn-ghost px-2.5 py-1.5 rounded-[6px] font-semibold inline-flex items-center gap-1"
                                >
                                  Wowhead <ExternalLink className="w-3 h-3" />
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
            Showing {visible.length} of {filtered.length} gear snipes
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
