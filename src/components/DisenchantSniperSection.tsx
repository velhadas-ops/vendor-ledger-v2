import { Fragment, useDeferredValue, useMemo, useState } from "react";
import {
  Check,
  ChevronDown,
  ExternalLink,
  EyeOff,
  RotateCcw,
  Search,
  ShoppingCart,
  Sparkles,
  Star,
  Trash2,
  X
} from "lucide-react";
import { buildAuctionatorCappedShoppingList } from "../domain/csv.ts";
import {
  filterDisenchantDeals,
  type DeMatPriceSummary,
  type DisenchantDeal,
  type DisenchantFilterState
} from "../domain/disenchant.ts";
import { roiPercent } from "../domain/money.ts";
import { useSessionState } from "../hooks/useSessionState.ts";
import { CopyButton } from "./CopyButton.tsx";
import { DualHousePrice } from "./DualHousePrice.tsx";
import { ItemIcon, rarityTextClass } from "./ItemIcon.tsx";
import { Money } from "./Money.tsx";
import { OrderBookStrip } from "./OrderBookStrip.tsx";
import { ProfitCell } from "./ProfitCell.tsx";
import { WowIcon } from "./WowIcon.tsx";

export type DeSourceKey = "ah" | "bw" | "craft";

export interface DisenchantSniperSectionProps {
  ahDeals?: DisenchantDeal[];
  bwDeals?: DisenchantDeal[];
  craftDeals?: DisenchantDeal[];
  keyMatPrices: DeMatPriceSummary[];
  allowedSources?: DeSourceKey[];
  arcaneSalvager?: boolean;
  onToggleArcaneSalvager?: () => void;
  loading: boolean;
  watchlistSet: ReadonlySet<number>;
  ignoredSet: ReadonlySet<number>;
  onToggleWatchlist: (id: number) => void;
  onToggleIgnored: (id: number) => void;
}

type DeSortKey = NonNullable<DisenchantFilterState["sort"]>;

const DEFAULT_SOURCES: DeSourceKey[] = ["ah", "bw", "craft"];

export function DisenchantSniperSection({
  ahDeals = [],
  bwDeals = [],
  craftDeals = [],
  keyMatPrices,
  allowedSources = DEFAULT_SOURCES,
  arcaneSalvager = false,
  onToggleArcaneSalvager,
  loading,
  watchlistSet,
  ignoredSet,
  onToggleWatchlist,
  onToggleIgnored
}: DisenchantSniperSectionProps) {
  const [source, setSource] = useSessionState<DeSourceKey>("de:source", allowedSources[0] ?? "ah");
  const activeSource: DeSourceKey = allowedSources.includes(source)
    ? source
    : (allowedSources[0] ?? "ah");

  const [category, setCategory] = useSessionState<"all" | "weapon" | "armor">("de:cat", "all");
  const [quality, setQuality] = useSessionState<"all" | "2" | "3" | "4">("de:qual", "all");
  const [targetMatId, setTargetMatId] = useSessionState<number | "all">("de:mat", "all");
  const [maxSkill, setMaxSkill] = useSessionState("de:maxSkill", "");
  const [minProfitSilver, setMinProfitSilver] = useSessionState("de:minProfitS:v2", "2");
  const [minRoiPct, setMinRoiPct] = useSessionState("de:minRoi:v2", "5");
  const [maxCostGold, setMaxCostGold] = useSessionState("de:maxCost", "");
  const [query, setQuery] = useSessionState("de:query", "");
  const deferredQuery = useDeferredValue(query);
  const [sort, setSort] = useSessionState<DeSortKey>("de:sort", "profit");
  const [direction, setDirection] = useSessionState<"asc" | "desc">("de:dir", "desc");
  const [limit, setLimit] = useState(50);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [matsOpen, setMatsOpen] = useState(false);
  const [ahBasketIds, setAhBasketIds] = useSessionState<number[]>("de:basket:ah", []);
  const [bwBasketIds, setBwBasketIds] = useSessionState<number[]>("de:basket:bw", []);

  const basketIds = activeSource === "bw" ? bwBasketIds : ahBasketIds;
  const setBasketIds = activeSource === "bw" ? setBwBasketIds : setAhBasketIds;

  const minProfitCopper = Math.max(0, Number(minProfitSilver) || 0) * 100;
  const minRoiRatio = Math.max(0, Number(minRoiPct) || 0) / 100;
  const countEligible = (list: DisenchantDeal[]) =>
    list.filter(d => !ignoredSet.has(d.id) && d.profit >= minProfitCopper && d.roi >= minRoiRatio).length;

  const ahTabCount = useMemo(
    () => countEligible(ahDeals),
    [ahDeals, ignoredSet, minProfitCopper, minRoiRatio]
  );
  const bwTabCount = useMemo(
    () => countEligible(bwDeals),
    [bwDeals, ignoredSet, minProfitCopper, minRoiRatio]
  );
  const craftTabCount = useMemo(
    () => countEligible(craftDeals),
    [craftDeals, ignoredSet, minProfitCopper, minRoiRatio]
  );

  const isAhMode = activeSource === "ah" || activeSource === "bw";
  const activePool =
    activeSource === "ah" ? ahDeals : activeSource === "bw" ? bwDeals : craftDeals;

  const filtered = useMemo(
    () =>
      filterDisenchantDeals(activePool, {
        category,
        quality,
        targetMatId,
        maxEnchantingSkill: maxSkill,
        minProfitSilver,
        minRoiPct,
        maxCostGold,
        query: deferredQuery,
        sort,
        direction,
        ignoredIds: ignoredSet
      }),
    [
      activePool,
      category,
      quality,
      targetMatId,
      maxSkill,
      minProfitSilver,
      minRoiPct,
      maxCostGold,
      deferredQuery,
      sort,
      direction,
      ignoredSet
    ]
  );

  const visible = filtered.slice(0, limit);
  const basketSet = useMemo(() => new Set(basketIds), [basketIds]);
  const byId = useMemo(
    () => new Map((activeSource === "bw" ? bwDeals : ahDeals).map(d => [d.id, d])),
    [activeSource, ahDeals, bwDeals]
  );

  const basketItems = useMemo(
    () => basketIds.map(id => byId.get(id)).filter((d): d is DisenchantDeal => Boolean(d)),
    [basketIds, byId]
  );

  const basketTotals = useMemo(() => {
    let cost = 0;
    let deNet = 0;
    let profit = 0;
    for (const d of basketItems) {
      cost += d.cost;
      deNet += d.expectedDeNet;
      profit += d.profit;
    }
    return {
      count: basketItems.length,
      cost,
      deNet,
      profit,
      roi: cost > 0 ? profit / cost : 0
    };
  }, [basketItems]);

  const safeCapFor = (d: DisenchantDeal) => {
    const minMargin = Math.max(200, (Number(minProfitSilver) || 0) * 100);
    const pctCap = Math.floor(d.expectedDeNet * 0.9);
    const marginCap = d.expectedDeNet - minMargin;
    return Math.max(1, Math.min(pctCap, marginCap));
  };

  const auctionatorImport = useMemo(() => {
    const list = basketItems.length > 0 ? basketItems : filtered.slice(0, 20);
    return buildAuctionatorCappedShoppingList(
      activeSource === "bw" ? "VL BW Disenchant Sniper" : "VL Disenchant Sniper",
      list.map(d => ({
        name: d.name,
        maxPriceCopper: safeCapFor(d),
        quantity: 1
      }))
    );
  }, [basketItems, filtered, minProfitSilver, activeSource]);

  const toggleBasket = (id: number) => {
    setBasketIds(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));
  };

  const toggleSort = (col: DeSortKey) => {
    if (sort === col) setDirection(d => (d === "asc" ? "desc" : "asc"));
    else {
      setSort(col);
      setDirection(col === "cost" || col === "name" ? "asc" : "desc");
    }
  };

  const reset = () => {
    setCategory("all");
    setQuality("all");
    setTargetMatId("all");
    setMaxSkill("");
    setMinProfitSilver("2");
    setMinRoiPct("5");
    setMaxCostGold("");
    setQuery("");
    setSort("profit");
    setDirection("desc");
    setLimit(50);
  };

  const allSourceTabs: { id: DeSourceKey; label: string; count: number; title?: string }[] = [
    { id: "ah", label: "Horde AH → DE", count: ahTabCount },
    {
      id: "bw",
      label: "BW → DE",
      count: bwTabCount,
      title: "Buy on Blackwater AH (0% buyer fee) → disenchant → sell mats on Horde AH (−5%)"
    },
    { id: "craft", label: "Craft → DE", count: craftTabCount }
  ];
  const sourceTabs = allSourceTabs.filter(t => allowedSources.includes(t.id));

  return (
    <div className="space-y-3">
      {/* Top Filter Strip: Optional Source Switcher + Gear Type + Rarity */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {sourceTabs.length > 1 && (
            <div className="fv-tabs h-8 mr-1">
              {sourceTabs.map(tab => (
                <button
                  key={tab.id}
                  type="button"
                  title={tab.title}
                  onClick={() => setSource(tab.id)}
                  className={`fv-tab ${activeSource === tab.id ? "fv-tab-active" : ""}`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`text-[11px] tabular ${
                      activeSource === tab.id ? "text-[#e5be67]" : "text-[#6e6354]"
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              ))}
            </div>
          )}

          {(
            [
              ["all", "All gear"],
              ["armor", "Armor"],
              ["weapon", "Weapons"]
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setCategory(key)}
              className={`h-8 px-2.5 rounded-[6px] text-xs font-medium cursor-pointer ${
                category === key ? "fv-pill-active" : "fv-pill"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {onToggleArcaneSalvager && (
            <button
              type="button"
              onClick={onToggleArcaneSalvager}
              aria-pressed={arcaneSalvager}
              title="Arcane Salvager: 50% chance for +1 extra Dust or Essence on Dust/Essence rolls (+0.5 avg; no bonus on Shards)"
              className={`h-8 px-2.5 rounded-[6px] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                arcaneSalvager ? "fv-pill-active" : "fv-pill"
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Arcane Salvager</span>
            </button>
          )}
          {(
            [
              ["all", "All rarities"],
              ["2", "Green"],
              ["3", "Blue"],
              ["4", "Epic"]
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setQuality(key)}
              className={`h-8 px-2.5 rounded-[6px] text-xs font-medium cursor-pointer ${
                quality === key ? "fv-pill-active" : "fv-pill"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Collapsible Enchanting Mat Prices */}
      {keyMatPrices.length > 0 && (
        <section className="fv-panel px-3.5 py-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setMatsOpen(o => !o)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#cdbfa7] hover:text-[#e5be67] cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#e5be67]" />
              <span>Enchanting Mat Prices ({keyMatPrices.length})</span>
              <ChevronDown
                className={`w-3.5 h-3.5 text-[#978a73] transition-transform ${
                  matsOpen ? "rotate-180 text-[#e5be67]" : ""
                }`}
              />
            </button>
            <div className="flex items-center gap-2 text-xs">
              {targetMatId !== "all" ? (
                <button
                  type="button"
                  onClick={() => setTargetMatId("all")}
                  className="font-medium text-[#e5be67] hover:underline cursor-pointer"
                >
                  Clear mat filter
                </button>
              ) : (
                <span className="text-[11px] text-[#6e6354] hidden sm:inline">
                  Filter by Dust, Essence, or Shard
                </span>
              )}
            </div>
          </div>
          {(matsOpen || targetMatId !== "all") && (
            <div className="flex flex-wrap gap-1.5 mt-2 pt-2 border-t border-[rgba(214,177,120,0.10)]">
              {keyMatPrices.map(mat => {
                const active = targetMatId === mat.matId;
                return (
                  <button
                    key={mat.matId}
                    type="button"
                    onClick={() => setTargetMatId(active ? "all" : mat.matId)}
                    title={`Filter gear that disenchants into ${mat.name}`}
                    className={`h-7 px-2 rounded-[6px] border inline-flex items-center gap-1.5 text-[11px] cursor-pointer transition-colors ${
                      active
                        ? "bg-[#e5be67]/12 border-[#e5be67]/45 text-[#f1efe9]"
                        : "bg-[#0d0b09] border-[rgba(214,177,120,0.16)] text-[#cdbfa7] hover:border-[rgba(214,177,120,0.26)]"
                    }`}
                  >
                    <WowIcon icon={mat.icon} size={14} />
                    <span className="font-medium">{mat.shortName}</span>
                    <Money value={mat.price} size="sm" tone="gold" />
                  </button>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* AH Buy -> DE Shopping List Bar */}
      {isAhMode && (
        <section
          className={`fv-panel overflow-hidden ${
            basketTotals.count > 0 ? "border-[#e5be67]/35" : ""
          }`}
        >
          <div className="px-3.5 py-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 flex-wrap text-xs">
              <ShoppingCart className="w-3.5 h-3.5 text-[#e5be67]" />
              <span className="font-semibold text-[#f1efe9]">
                {activeSource === "bw" ? "BW DE Buy List" : "DE Buy List"}
              </span>
              {basketTotals.count > 0 ? (
                <>
                  <span className="text-[#e5be67] font-semibold tabular">
                    {basketTotals.count} selected
                  </span>
                  <span className="text-[#978a73]">
                    Cost <Money value={basketTotals.cost} size="sm" />
                  </span>
                  <span className="text-[#978a73]">
                    DE (−5%) <Money value={basketTotals.deNet} size="sm" tone="gold" />
                  </span>
                  <span className="text-[#7fd693] font-semibold">
                    <Money value={basketTotals.profit} size="sm" sign="+" tone="positive" /> (+
                    {roiPercent(basketTotals.roi)})
                  </span>
                </>
              ) : (
                <span className="text-[#978a73]">
                  Select rows or copy top 20 with Auctionator caps below DE value
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              {basketTotals.count === 0 ? (
                <>
                  <button
                    type="button"
                    disabled={!filtered.length}
                    onClick={() => setBasketIds(filtered.slice(0, 5).map(d => d.id))}
                    className="fv-btn-ghost h-8 px-2.5 rounded-[6px] text-xs font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                  >
                    <Check className="w-3.5 h-3.5 text-[#7fd693]" />
                    Select top 5
                  </button>
                  {filtered.length > 0 && (
                    <CopyButton text={auctionatorImport} label="Copy top 20 (AH)" size="sm" />
                  )}
                </>
              ) : (
                <>
                  <CopyButton
                    text={auctionatorImport}
                    label={`Copy ${basketTotals.count} (AH)`}
                    size="sm"
                  />
                  <button
                    type="button"
                    onClick={() => setBasketIds([])}
                    className="fv-btn-ghost h-8 px-2.5 rounded-[6px] text-xs font-medium inline-flex items-center gap-1 text-[#978a73] hover:text-[#f07a62] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Clear
                  </button>
                </>
              )}
            </div>
          </div>

          {basketItems.length > 0 && (
            <div className="px-3.5 pb-2.5 flex flex-wrap gap-1.5">
              {basketItems.map(item => (
                <span
                  key={item.id}
                  className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[6px] bg-[#0d0b09] border border-[rgba(214,177,120,0.16)] text-[11px]"
                >
                  <span className={`font-medium ${rarityTextClass(item.quality)}`}>{item.name}</span>
                  <Money value={item.profit} size="sm" sign="+" tone="positive" />
                  <button
                    type="button"
                    onClick={() => toggleBasket(item.id)}
                    className="text-[#6e6354] hover:text-[#f07a62] cursor-pointer"
                    aria-label={`Remove ${item.name}`}
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Filter Bar & DE Table */}
      <section className="fv-panel overflow-hidden">
        <div className="p-3 border-b border-[rgba(214,177,120,0.10)] flex flex-wrap items-center gap-2 text-xs text-[#978a73]">
          <div className="fv-inset rounded-[6px] flex items-center gap-2 px-2.5 h-8 flex-1 min-w-[190px]">
            <Search className="w-3.5 h-3.5 text-[#978a73] shrink-0" />
            <input
              type="search"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder={
                isAhMode
                  ? "Search gear, dust, essence, or shard…"
                  : "Search craftable gear, profession, or reagent…"
              }
              className="w-full bg-transparent text-xs text-[#f1efe9] placeholder:text-[#6e6354] focus:outline-none"
            />
          </div>
          <label
            className="inline-flex items-center gap-1.5"
            title="Max Enchanting skill required"
          >
            <span>Ench</span>
            <input
              type="number"
              min={1}
              max={300}
              step="25"
              value={maxSkill}
              onChange={e => setMaxSkill(e.target.value)}
              placeholder="Any"
              className="fv-inset w-14 h-8 px-2 rounded-[6px] text-xs text-[#f1efe9] placeholder:text-[#6e6354] tabular focus:outline-none"
            />
          </label>
          <label className="inline-flex items-center gap-1.5">
            <span>Min profit (s)</span>
            <input
              type="number"
              min={0}
              step="5"
              value={minProfitSilver}
              onChange={e => setMinProfitSilver(e.target.value)}
              className="fv-inset w-14 h-8 px-2 rounded-[6px] text-xs text-[#f1efe9] tabular focus:outline-none"
            />
          </label>
          <label className="inline-flex items-center gap-1.5">
            <span>Min ROI %</span>
            <input
              type="number"
              min={0}
              step="5"
              value={minRoiPct}
              onChange={e => setMinRoiPct(e.target.value)}
              className="fv-inset w-14 h-8 px-2 rounded-[6px] text-xs text-[#f1efe9] tabular focus:outline-none"
            />
          </label>
          <label className="inline-flex items-center gap-1.5">
            <span>Max cost (g)</span>
            <input
              type="number"
              min={0}
              step="1"
              value={maxCostGold}
              onChange={e => setMaxCostGold(e.target.value)}
              placeholder="Any"
              className="fv-inset w-14 h-8 px-2 rounded-[6px] text-xs text-[#f1efe9] placeholder:text-[#6e6354] tabular focus:outline-none"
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
          <table className="w-full border-collapse min-w-[860px]">
            <thead>
              <tr className="fv-table-head text-[11px] font-semibold uppercase tracking-wider text-[#978a73]">
                {isAhMode && (
                  <th className="py-2.5 pl-3.5 pr-1 text-left w-[36px]">
                    <ShoppingCart className="w-3.5 h-3.5 text-[#978a73]" />
                  </th>
                )}
                <th className={`py-2.5 ${isAhMode ? "pl-1.5" : "pl-3.5"} pr-2 text-left`}>
                  <button
                    type="button"
                    onClick={() => toggleSort("name")}
                    className={`hover:text-[#e5be67] cursor-pointer ${sort === "name" ? "text-[#e5be67]" : ""}`}
                  >
                    ITEM {sort === "name" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-2.5 px-2.5 text-center w-[90px]">
                  <button
                    type="button"
                    onClick={() => toggleSort("itemLevel")}
                    className={`hover:text-[#e5be67] cursor-pointer ${sort === "itemLevel" ? "text-[#e5be67]" : ""}`}
                  >
                    ILVL / ENCH {sort === "itemLevel" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-2.5 px-2.5 text-left w-[210px]">EXPECTED DE YIELD</th>
                <th className="py-2.5 px-2.5 text-right w-[116px]">
                  <button
                    type="button"
                    onClick={() => toggleSort("cost")}
                    className={`hover:text-[#e5be67] cursor-pointer ${sort === "cost" ? "text-[#e5be67]" : ""}`}
                  >
                    {activeSource === "bw"
                      ? "BW BUY"
                      : activeSource === "ah"
                        ? "AH BUY"
                        : "CRAFT COST"}{" "}
                    {sort === "cost" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-2.5 px-2.5 text-right w-[120px]">
                  <button
                    type="button"
                    onClick={() => toggleSort("expectedDeNet")}
                    className={`hover:text-[#e5be67] cursor-pointer ${sort === "expectedDeNet" ? "text-[#e5be67]" : ""}`}
                  >
                    DE (−5%) {sort === "expectedDeNet" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-2.5 px-2.5 text-right w-[128px]">
                  <button
                    type="button"
                    onClick={() => toggleSort("profit")}
                    className={`hover:text-[#e5be67] cursor-pointer ${sort === "profit" ? "text-[#e5be67]" : ""}`}
                  >
                    PROFIT {sort === "profit" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-2.5 pl-1 pr-3 w-7" />
              </tr>
            </thead>
            <tbody>
              {loading && !activePool.length ? (
                <tr>
                  <td colSpan={isAhMode ? 8 : 7} className="py-10 text-center text-xs text-[#978a73]">
                    Calculating Classic disenchant yields against live Horde mat prices…
                  </td>
                </tr>
              ) : !visible.length ? (
                <tr>
                  <td colSpan={isAhMode ? 8 : 7} className="py-10 text-center text-xs text-[#978a73]">
                    No disenchant deals match these filters. Lower Min profit or clear filters.
                  </td>
                </tr>
              ) : (
                visible.map(deal => {
                  const open = expandedId === deal.id;
                  const selected = basketSet.has(deal.id);
                  return (
                    <Fragment key={`${deal.source}-${deal.buyHouse ?? "horde"}-${deal.id}`}>
                      <tr
                        onClick={() => setExpandedId(open ? null : deal.id)}
                        className={`fv-row cursor-pointer ${open ? "fv-row-open" : ""} ${
                          selected ? "bg-[#e5be67]/[0.05]" : ""
                        }`}
                      >
                        {isAhMode && (
                          <td
                            className="py-2 pl-3.5 pr-1 align-middle"
                            onClick={e => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => toggleBasket(deal.id)}
                              aria-label={
                                selected ? `Remove ${deal.name}` : `Add ${deal.name} to DE Buy List`
                              }
                              className={`w-4 h-4 rounded-[4px] border flex items-center justify-center cursor-pointer transition-colors ${
                                selected
                                  ? "bg-[#e5be67] border-[#e5be67] text-[#0d0b09]"
                                  : "bg-[#0d0b09] border-[rgba(214,177,120,0.24)] hover:border-[#e5be67]/70"
                              }`}
                            >
                              {selected && <Check className="w-3 h-3 stroke-[3]" />}
                            </button>
                          </td>
                        )}

                        <td className={`py-2 ${isAhMode ? "pl-1.5" : "pl-3.5"} pr-2 max-w-[260px]`}>
                          <div
                            data-item-id={deal.id}
                            data-item-name={deal.name}
                            data-item-quality={deal.quality}
                            data-item-icon={deal.icon}
                            className="flex items-center gap-2.5 min-w-0"
                          >
                            <ItemIcon icon={deal.icon} quality={deal.quality} category="gear" />
                            <div className="min-w-0">
                              <div
                                className={`font-ui text-[13px] font-semibold leading-snug truncate ${rarityTextClass(deal.quality)}`}
                              >
                                {deal.name}
                              </div>
                              <div className="text-[11px] text-[#6e6354] truncate">
                                {deal.source === "craft" && deal.profession
                                  ? `${deal.profession} (${deal.recipeSkill ?? 1})`
                                  : deal.category === "weapon"
                                    ? "Weapon"
                                    : "Armor"}
                                {deal.source === "ah" ? ` · ${deal.qty} listed` : ""}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="py-2 px-2.5 text-center align-middle whitespace-nowrap tabular">
                          <div className="text-xs font-medium text-[#f1efe9]">iLvl {deal.itemLevel}</div>
                          <div className="text-[10.5px] text-[#978a73]">Ench {deal.reqEnchanting}</div>
                        </td>

                        <td className="py-2 px-2.5 align-middle">
                          <div className="flex flex-wrap items-center gap-1">
                            {deal.yields.slice(0, 2).map(y => (
                              <span
                                key={y.matId}
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[5px] bg-[#0d0b09] border border-[rgba(214,177,120,0.16)] text-[10.5px] text-[#cdbfa7] tabular"
                              >
                                <WowIcon icon={y.icon} size={13} />
                                <span>
                                  {y.chancePct % 1 !== 0
                                    ? y.chancePct.toFixed(1)
                                    : Math.round(y.chancePct)}
                                  %
                                </span>
                                <span className="font-medium text-[#f1efe9]">{y.shortName}</span>
                              </span>
                            ))}
                          </div>
                        </td>

                        <td className="py-2 px-2.5 text-right align-middle whitespace-nowrap">
                          {activeSource === "craft" ? (
                            <div className="inline-flex flex-col items-end">
                              <Money value={deal.cost} size="sm" />
                              <div className="text-[10.5px] text-[#6e6354]">craft mats</div>
                            </div>
                          ) : activeSource === "bw" ? (
                            <div className="inline-flex flex-col min-w-[120px] ml-auto">
                              <div className="rounded-[6px] bg-[#0d0b09] border border-[rgba(214,177,120,0.16)] divide-y divide-[rgba(214,177,120,0.10)] overflow-hidden">
                                <div
                                  title="Blackwater (BW) neutral AH buyout (0% buyer fee)"
                                  className="flex items-center justify-between gap-2 px-2 py-[3px] border-l-2 border-l-[#e5be67]/80"
                                >
                                  <span className="text-[9.5px] font-bold uppercase text-[#e5be67] leading-none shrink-0">
                                    BW
                                  </span>
                                  <Money value={deal.cost} size="xs" tone="gold" />
                                </div>
                                {deal.hordeFloor !== null && (
                                  <div
                                    title="EU PvP Horde AH reference floor"
                                    className="flex items-center justify-between gap-2 px-2 py-[3px] border-l-2 border-l-[#f07a62]/65"
                                  >
                                    <span className="text-[9.5px] font-bold uppercase text-[#f07a62] leading-none shrink-0">
                                      H
                                    </span>
                                    <Money value={deal.hordeFloor} size="xs" tone="muted" />
                                  </div>
                                )}
                              </div>
                            </div>
                          ) : (
                            <DualHousePrice
                              hordeFloor={deal.hordeFloor ?? deal.cost}
                              bwFloor={deal.bhFloor}
                              mode="buy"
                            />
                          )}
                        </td>

                        <td className="py-2 px-2.5 text-right align-middle whitespace-nowrap">
                          <Money value={deal.expectedDeNet} size="sm" tone="gold" />
                          <div className="text-[10.5px] text-[#6e6354] tabular">
                            gross <Money value={deal.expectedDeGross} size="sm" tone="muted" />
                          </div>
                        </td>

                        <td className="py-2 px-2.5 text-right align-middle whitespace-nowrap">
                          <ProfitCell profit={deal.profit} roi={deal.roi} />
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
                          <td colSpan={isAhMode ? 8 : 7} className="p-0">
                            <div className="fv-det px-4 py-3 space-y-2.5 text-xs">
                              {isAhMode && (
                                <OrderBookStrip
                                  itemId={deal.id}
                                  house={activeSource === "bw" ? "neutral" : "horde"}
                                />
                              )}

                              {deal.source === "craft" && deal.reagentsSummary && (
                                <div className="px-3 py-2 rounded-[6px] bg-[#0d0b09] border border-[rgba(214,177,120,0.16)] text-[#cdbfa7]">
                                  <span className="text-[#e5be67] font-semibold">Craft mats: </span>
                                  {deal.reagentsSummary}
                                </div>
                              )}

                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                <div className="px-3 py-2 rounded-[6px] bg-[#0d0b09] border border-[rgba(214,177,120,0.16)] flex items-center justify-between gap-2">
                                  <div>
                                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[#f07a62]">
                                      Horde AH
                                    </div>
                                    <div className="text-[10.5px] text-[#6e6354] tabular">
                                      {deal.hordeFloor !== null ? `${deal.hordeQty} listed` : "Not listed"}
                                    </div>
                                  </div>
                                  <div className="text-right shrink-0">
                                    {deal.hordeFloor !== null ? (
                                      <>
                                        <Money value={deal.hordeFloor} size="sm" />
                                        {deal.source === "craft" &&
                                          Math.floor(deal.hordeFloor * 0.95) > deal.expectedDeNet && (
                                            <div className="text-[10px] font-medium text-[#e5be67]">
                                              Sell on AH instead
                                            </div>
                                          )}
                                      </>
                                    ) : (
                                      <span className="text-[#6e6354]">—</span>
                                    )}
                                  </div>
                                </div>

                                <div className="px-3 py-2 rounded-[6px] bg-[#0d0b09] border border-[rgba(214,177,120,0.16)] flex items-center justify-between gap-2">
                                  <div>
                                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[#e5be67]">
                                      Blackwater (BW)
                                    </div>
                                    <div className="text-[10.5px] text-[#6e6354] tabular">
                                      {deal.bhFloor !== null ? `${deal.bhQty} listed` : "Not listed"}
                                    </div>
                                  </div>
                                  <div className="text-right shrink-0">
                                    {deal.bhFloor !== null ? (
                                      <>
                                        <Money value={deal.bhFloor} size="sm" tone="gold" />
                                        {deal.bhFloor < deal.expectedDeNet ? (
                                          <div className="text-[10px] font-medium text-[#7fd693]">
                                            DE profit on BW
                                          </div>
                                        ) : Math.floor(deal.bhFloor * 0.85) > deal.expectedDeNet ? (
                                          <div className="text-[10px] font-medium text-[#e5be67]">
                                            Higher on BW
                                          </div>
                                        ) : null}
                                      </>
                                    ) : (
                                      <span className="text-[#6e6354]">—</span>
                                    )}
                                  </div>
                                </div>

                                <div className="px-3 py-2 rounded-[6px] bg-[#0d0b09] border border-[rgba(214,177,120,0.16)] flex items-center justify-between gap-2">
                                  <div>
                                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[#569bf0]">
                                      Alliance AH
                                    </div>
                                    <div className="text-[10.5px] text-[#6e6354]">
                                      {deal.allianceFloor !== null ? "Reference floor" : "Not listed"}
                                    </div>
                                  </div>
                                  <div className="text-right shrink-0">
                                    {deal.allianceFloor !== null ? (
                                      <Money value={deal.allianceFloor} size="sm" tone="muted" />
                                    ) : (
                                      <span className="text-[#6e6354]">—</span>
                                    )}
                                  </div>
                                </div>
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                {deal.yields.map(y => (
                                  <div
                                    key={y.matId}
                                    className="px-2.5 py-2 rounded-[6px] bg-[#0d0b09] border border-[rgba(214,177,120,0.16)] flex items-center justify-between gap-2"
                                  >
                                    <div className="flex items-center gap-2 min-w-0">
                                      <WowIcon icon={y.icon} size={20} />
                                      <div className="min-w-0">
                                        <div className="font-medium text-[#f1efe9] truncate">
                                          {y.name}
                                        </div>
                                        <div className="text-[10.5px] text-[#978a73] tabular">
                                          {y.chancePct}% ·{" "}
                                          {y.avgQty > (y.minQty + y.maxQty) / 2 + 0.01
                                            ? `avg ${y.avgQty.toFixed(1)}×`
                                            : y.minQty === y.maxQty
                                              ? `${y.minQty}×`
                                              : `${y.minQty}–${y.maxQty}×`}{" "}
                                          @ <Money value={y.unitPrice} size="sm" tone="muted" />
                                        </div>
                                      </div>
                                    </div>
                                    <div className="text-right shrink-0">
                                      <div className="text-[10px] text-[#6e6354]">EV</div>
                                      <Money value={y.expectedValue} size="sm" tone="gold" />
                                    </div>
                                  </div>
                                ))}
                              </div>

                              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                                <div className="text-[11px] text-[#978a73]">
                                  Safe cap (≥10% margin):{" "}
                                  <Money value={safeCapFor(deal)} size="sm" tone="gold" /> ·
                                  Break-even:{" "}
                                  <Money
                                    value={Math.max(1, deal.expectedDeNet - 1)}
                                    size="sm"
                                    tone="muted"
                                  />
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <CopyButton text={deal.name} label="Copy name" size="sm" />
                                  <a
                                    href={`https://umbralmarket.com/forever/item/${deal.id}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="fv-btn-ghost h-7 px-2.5 rounded-[6px] text-xs font-medium inline-flex items-center gap-1"
                                  >
                                    Umbral <ExternalLink className="w-3 h-3" />
                                  </a>
                                  <a
                                    href={`https://www.wowhead.com/forever/item=${deal.id}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="fv-btn-ghost h-7 px-2.5 rounded-[6px] text-xs font-medium inline-flex items-center gap-1"
                                  >
                                    Wowhead <ExternalLink className="w-3 h-3" />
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
            Showing {visible.length} of {filtered.length}{" "}
            {activeSource === "bw"
              ? "BW → DE snipes"
              : activeSource === "ah"
                ? "Horde AH → DE snipes"
                : "Craft → DE shuffles"}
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
    </div>
  );
}
