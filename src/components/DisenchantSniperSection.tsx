import { Fragment, useDeferredValue, useMemo, useState } from "react";
import {
  Check,
  ChevronDown,
  ExternalLink,
  EyeOff,
  Hammer,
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
import { DualHousePrice } from "./DualHousePrice.tsx";
import { CopyButton } from "./CopyButton.tsx";
import { ItemIcon, rarityTextClass } from "./ItemIcon.tsx";
import { Money } from "./Money.tsx";
import { ProfitCell } from "./ProfitCell.tsx";
import { HOUSE_ICONS, WowIcon } from "./WowIcon.tsx";

interface DisenchantSniperSectionProps {
  ahDeals: DisenchantDeal[];
  bwDeals?: DisenchantDeal[];
  craftDeals: DisenchantDeal[];
  keyMatPrices: DeMatPriceSummary[];
  loading: boolean;
  watchlistSet: ReadonlySet<number>;
  ignoredSet: ReadonlySet<number>;
  onToggleWatchlist: (id: number) => void;
  onToggleIgnored: (id: number) => void;
}

type DeSortKey = NonNullable<DisenchantFilterState["sort"]>;

export function DisenchantSniperSection({
  ahDeals,
  bwDeals = [],
  craftDeals,
  keyMatPrices,
  loading,
  watchlistSet,
  ignoredSet,
  onToggleWatchlist,
  onToggleIgnored
}: DisenchantSniperSectionProps) {
  const [source, setSource] = useSessionState<"ah" | "bw" | "craft">("de:source", "ah");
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
  const basketIds = source === "bw" ? bwBasketIds : ahBasketIds;
  const setBasketIds = source === "bw" ? setBwBasketIds : setAhBasketIds;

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

  const isAhMode = source === "ah" || source === "bw";
  const activePool = source === "ah" ? ahDeals : source === "bw" ? bwDeals : craftDeals;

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
    () => new Map((source === "bw" ? bwDeals : ahDeals).map(d => [d.id, d])),
    [source, ahDeals, bwDeals]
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
    const pctCap = Math.floor(d.expectedDeNet * 0.90);
    const marginCap = d.expectedDeNet - minMargin;
    return Math.max(1, Math.min(pctCap, marginCap));
  };

  const auctionatorImport = useMemo(() => {
    const list = basketItems.length > 0 ? basketItems : filtered.slice(0, 20);
    return buildAuctionatorCappedShoppingList(
      source === "bw" ? "VL BW Disenchant Sniper" : "VL Disenchant Sniper",
      list.map(d => ({
        name: d.name,
        maxPriceCopper: safeCapFor(d),
        quantity: 1
      }))
    );
  }, [basketItems, filtered, minProfitSilver, source]);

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

  return (
    <div className="space-y-4">
      {/* Sub-mode Switcher (AH Buy -> DE vs Craft -> DE Shuffle) + Category/Quality Pills */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="fv-inset rounded-[9px] p-1 inline-flex items-center gap-1 mr-1">
            <button
              type="button"
              onClick={() => setSource("ah")}
              className={`h-7 px-2.5 rounded-[7px] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                source === "ah" ? "fv-pill-active" : "text-[#909aa8] hover:text-[#f1efe9]"
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 text-[#c67df7]" />
              <span>Horde AH → DE</span>
              <span className="px-1.5 py-[1px] rounded-full text-[10px] font-bold bg-black/30 text-[#c5cbd6] tabular">
                {ahTabCount}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setSource("bw")}
              title="Buy cheap gear on Blackwater AH (0% buyer fee) → disenchant → sell mats on Horde AH (−5%)"
              className={`h-7 px-2.5 rounded-[7px] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                source === "bw" ? "fv-pill-active" : "text-[#909aa8] hover:text-[#f1efe9]"
              }`}
            >
              <WowIcon icon={HOUSE_ICONS.neutral} size={14} ring="none" className="rounded-[3px]!" />
              <span>BW → DE</span>
              <span className="px-1.5 py-[1px] rounded-full text-[10px] font-bold bg-black/30 text-[#f3c95f] tabular">
                {bwTabCount}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setSource("craft")}
              className={`h-7 px-2.5 rounded-[7px] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                source === "craft" ? "fv-pill-active" : "text-[#909aa8] hover:text-[#f1efe9]"
              }`}
            >
              <Hammer className="w-3.5 h-3.5 text-[#f3c95f]" />
              <span>Craft → DE Shuffle</span>
              <span className="px-1.5 py-[1px] rounded-full text-[10px] font-bold bg-black/30 text-[#c5cbd6] tabular">
                {craftTabCount}
              </span>
            </button>
          </div>

          {(
            [
              ["all", "All gear"],
              ["armor", "Armor (Dust)"],
              ["weapon", "Weapons (Essence)"]
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setCategory(key)}
              className={`h-[34px] px-3 rounded-[8px] font-ui text-[12px] font-semibold cursor-pointer ${
                category === key ? "fv-pill-active" : "fv-pill"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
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
              className={`h-[34px] px-2.5 rounded-[8px] font-ui text-[12px] font-semibold cursor-pointer ${
                quality === key ? "fv-pill-active" : "fv-pill"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Collapsible Live Enchanting Material Prices Strip (saves vertical space above fold) */}
      {keyMatPrices.length > 0 && (
        <section className="fv-panel px-3.5 py-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setMatsOpen(o => !o)}
              className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] text-[#c5cbd6] hover:text-[#ffdf8e] cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#c67df7]" />
              <span>Enchanting Mat Prices ({keyMatPrices.length} live)</span>
              <ChevronDown className={`w-3.5 h-3.5 text-[#909aa8] transition-transform ${matsOpen ? "rotate-180 text-[#c67df7]" : ""}`} />
            </button>
            <div className="flex items-center gap-2 text-[11px]">
              {targetMatId !== "all" ? (
                <button
                  type="button"
                  onClick={() => setTargetMatId("all")}
                  className="font-semibold text-[#ffdf8e] hover:underline cursor-pointer"
                >
                  Clear mat filter
                </button>
              ) : (
                <span className="text-[#667080] hidden sm:inline">Expand to filter by Dust, Essence, or Shard</span>
              )}
            </div>
          </div>
          {(matsOpen || targetMatId !== "all") && (
            <div className="flex flex-wrap gap-1.5 mt-2.5 pt-2.5 border-t border-[rgba(168,186,206,0.1)]">
              {keyMatPrices.map(mat => {
                const active = targetMatId === mat.matId;
                return (
                  <button
                    key={mat.matId}
                    type="button"
                    onClick={() => setTargetMatId(active ? "all" : mat.matId)}
                    title={`Filter gear that disenchants into ${mat.name}`}
                    className={`px-2 py-1 rounded-[7px] border inline-flex items-center gap-1.5 text-[11.5px] cursor-pointer transition-colors ${
                      active
                        ? "bg-[#c67df7]/18 border-[#c67df7]/55 text-[#f1efe9]"
                        : "bg-[#0c0f14] border-[rgba(168,186,206,0.14)] text-[#c5cbd6] hover:border-[#c67df7]/40"
                    }`}
                  >
                    <WowIcon icon={mat.icon} size={16} />
                    <span className="font-semibold">{mat.shortName}</span>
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
            basketTotals.count > 0 ? "border-[rgba(198,125,247,0.4)]" : ""
          }`}
        >
          <div className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 flex-wrap text-xs">
              <ShoppingCart className="w-4 h-4 text-[#c67df7]" />
              <span className="font-ui font-bold text-[#f1efe9]">
                {source === "bw" ? "BW DE Buy List" : "DE Buy List"}
              </span>
              {basketTotals.count > 0 ? (
                <>
                  <span className="px-2 py-0.5 rounded-[5px] bg-[#c67df7]/15 text-[#e4c2ff] border border-[#c67df7]/35 font-semibold tabular">
                    {basketTotals.count} selected
                  </span>
                  <span className="text-[#909aa8]">
                    Cost: <Money value={basketTotals.cost} size="sm" />
                  </span>
                  <span className="text-[#909aa8]">
                    Est. DE (−5%): <Money value={basketTotals.deNet} size="sm" tone="gold" />
                  </span>
                  <span className="text-[#8fd494] font-semibold">
                    Profit: <Money value={basketTotals.profit} size="sm" sign="+" tone="positive" /> (+{roiPercent(basketTotals.roi)})
                  </span>
                </>
              ) : (
                <span className="text-[#909aa8]">
                  Check items below (or copy top 20) — Auctionator caps every item strictly below Expected DE Value
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              {basketTotals.count === 0 ? (
                <>
                  <button
                    type="button"
                    disabled={!filtered.length}
                    onClick={() => setBasketIds(filtered.slice(0, 5).map(d => d.id))}
                    className="fv-btn-ghost h-8 px-2.5 rounded-[8px] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                  >
                    <Check className="w-3.5 h-3.5 text-[#8fd494]" />
                    Select top 5
                  </button>
                  {filtered.length > 0 && (
                    <CopyButton
                      text={auctionatorImport}
                      label="Copy top 20 for Auctionator"
                      size="sm"
                    />
                  )}
                </>
              ) : (
                <>
                  <CopyButton
                    text={auctionatorImport}
                    label={`Copy ${basketTotals.count} for Auctionator`}
                    size="sm"
                  />
                  <button
                    type="button"
                    onClick={() => setBasketIds([])}
                    className="fv-btn-ghost h-8 px-2.5 rounded-[8px] text-xs font-semibold inline-flex items-center gap-1 text-[#909aa8] hover:text-[#f07a62] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Clear
                  </button>
                </>
              )}
            </div>
          </div>

          {basketItems.length > 0 && (
            <div className="px-4 pb-3 flex flex-wrap gap-1.5">
              {basketItems.map(item => (
                <span
                  key={item.id}
                  className="inline-flex items-center gap-1.5 px-2 py-1 rounded-[6px] bg-[#0c0f14] border border-[rgba(168,186,206,0.16)] text-[11px]"
                >
                  <span className={`font-semibold ${rarityTextClass(item.quality)}`}>{item.name}</span>
                  <span className="text-[#8fd494] tabular">
                    <Money value={item.profit} size="sm" sign="+" tone="positive" />
                  </span>
                  <button
                    type="button"
                    onClick={() => toggleBasket(item.id)}
                    className="text-[#667080] hover:text-[#f07a62] cursor-pointer"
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
        <div className="p-3.5 sm:p-4 border-b border-[rgba(168,186,206,0.12)] flex flex-wrap items-center gap-2.5 text-xs text-[#909aa8]">
          <div className="fv-inset rounded-[8px] flex items-center gap-2 px-3 h-9 flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-[#909aa8] shrink-0" />
            <input
              type="search"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder={
                isAhMode
                  ? "Search gear, dust, essence, or shard…"
                  : "Search craftable gear, profession, or reagent…"
              }
              className="w-full bg-transparent text-[13px] text-[#f1efe9] placeholder:text-[#667080] focus:outline-none"
            />
          </div>
          <label className="inline-flex items-center gap-1.5" title="Filter to gear your current Enchanting skill can disenchant">
            <span>My Ench skill</span>
            <input
              type="number"
              min={1}
              max={300}
              step="25"
              value={maxSkill}
              onChange={e => setMaxSkill(e.target.value)}
              placeholder="Any"
              className="fv-inset w-16 h-8 px-2 rounded-[6px] text-[#f1efe9] placeholder:text-[#667080] tabular focus:outline-none"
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
              className="fv-inset w-16 h-8 px-2 rounded-[6px] text-[#f1efe9] tabular focus:outline-none"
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
              className="fv-inset w-16 h-8 px-2 rounded-[6px] text-[#f1efe9] tabular focus:outline-none"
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
              className="fv-inset w-16 h-8 px-2 rounded-[6px] text-[#f1efe9] placeholder:text-[#667080] tabular focus:outline-none"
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
          <table className="w-full border-collapse min-w-[900px]">
            <thead>
              <tr className="fv-table-head text-[10.5px] font-bold uppercase tracking-[0.12em] text-[#909aa8]">
                {isAhMode && (
                  <th className="py-3 pl-4 pr-1 text-left w-[40px]">
                    <ShoppingCart className="w-3.5 h-3.5 text-[#909aa8]" />
                  </th>
                )}
                <th className={`py-3 ${isAhMode ? "pl-2" : "pl-4"} pr-2 text-left`}>
                  <button type="button" onClick={() => toggleSort("name")} className="hover:text-[#ffdf8e] cursor-pointer">
                    ITEM {sort === "name" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-3 px-2.5 text-center w-[94px]">
                  <button type="button" onClick={() => toggleSort("itemLevel")} className="hover:text-[#ffdf8e] cursor-pointer">
                    ILVL / ENCH {sort === "itemLevel" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-3 px-2.5 text-left w-[220px]">EXPECTED DE YIELD</th>
                <th className="py-3 px-2.5 text-right w-[114px]">
                  <button type="button" onClick={() => toggleSort("cost")} className="hover:text-[#ffdf8e] cursor-pointer">
                    {source === "bw" ? "BW BUY" : source === "ah" ? "AH BUY" : "CRAFT COST"} {sort === "cost" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-3 px-2.5 text-right w-[124px]">
                  <button type="button" onClick={() => toggleSort("expectedDeNet")} className="hover:text-[#ffdf8e] cursor-pointer">
                    DE VALUE (−5%) {sort === "expectedDeNet" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-3 px-2.5 text-right w-[132px]">
                  <button type="button" onClick={() => toggleSort("profit")} className="hover:text-[#ffdf8e] cursor-pointer">
                    EST. PROFIT {sort === "profit" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-3 pl-1 pr-3 w-7" />
              </tr>
            </thead>
            <tbody>
              {loading && !activePool.length ? (
                <tr>
                  <td colSpan={isAhMode ? 8 : 7} className="py-12 text-center text-sm text-[#909aa8]">
                    Calculating Classic disenchant yields against live EU PvP Horde mat prices…
                  </td>
                </tr>
              ) : !visible.length ? (
                <tr>
                  <td colSpan={isAhMode ? 8 : 7} className="py-12 text-center text-sm text-[#909aa8]">
                    No disenchant deals match these filters. Try lowering Min profit or clearing Target mat / Max skill.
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
                          selected ? "bg-[#c67df7]/[0.06]" : ""
                        }`}
                      >
                        {isAhMode && (
                          <td className="py-2.5 pl-4 pr-1 align-middle" onClick={e => e.stopPropagation()}>
                            <button
                              type="button"
                              onClick={() => toggleBasket(deal.id)}
                              aria-label={selected ? `Remove ${deal.name}` : `Add ${deal.name} to DE Buy List`}
                              className={`w-5 h-5 rounded-[5px] border flex items-center justify-center cursor-pointer transition-colors ${
                                selected
                                  ? "bg-[#c67df7] border-[#c67df7] text-[#0c0f14]"
                                  : "bg-[#12161e] border-[rgba(168,186,206,0.28)] hover:border-[#c67df7]/70"
                              }`}
                            >
                              {selected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                            </button>
                          </td>
                        )}

                        <td className={`py-2.5 ${isAhMode ? "pl-2" : "pl-4"} pr-2 max-w-[260px]`}>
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
                              <div className="text-[11px] text-[#667080] truncate">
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

                        <td className="py-2.5 px-2.5 text-center align-middle whitespace-nowrap tabular">
                          <div className="text-xs font-semibold text-[#f1efe9]">iLvl {deal.itemLevel}</div>
                          <div className="text-[10.5px] text-[#c67df7]">Ench {deal.reqEnchanting}</div>
                        </td>

                        <td className="py-2.5 px-2.5 align-middle">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {deal.yields.slice(0, 2).map(y => (
                              <span
                                key={y.matId}
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[5px] bg-[#0c0f14] border border-[rgba(168,186,206,0.14)] text-[10.5px] text-[#c5cbd6] tabular"
                              >
                                <WowIcon icon={y.icon} size={14} />
                                <span>{y.chancePct % 1 !== 0 ? y.chancePct.toFixed(1) : Math.round(y.chancePct)}%</span>
                                <span className="font-semibold text-[#f1efe9]">{y.shortName}</span>
                              </span>
                            ))}
                          </div>
                        </td>

                        <td className="py-2 px-2.5 text-right align-middle whitespace-nowrap">
                          {source === "craft" ? (
                            <div className="inline-flex flex-col items-end">
                              <Money value={deal.cost} size="sm" />
                              <div className="text-[10.5px] text-[#667080]">craft mats</div>
                            </div>
                          ) : source === "bw" ? (
                            <div className="inline-flex flex-col min-w-[126px] ml-auto">
                              <div className="rounded-[6px] bg-[#0c1017]/90 border border-[rgba(168,186,206,0.12)] divide-y divide-[rgba(168,186,206,0.07)] overflow-hidden">
                                <div
                                  title="Blackwater (BW) neutral AH buyout (0% buyer fee)"
                                  className="flex items-center justify-between gap-2 px-2 py-[3px] border-l-2 border-l-[#e0ad4a]/80"
                                >
                                  <span className="text-[9.5px] font-bold tracking-wider uppercase text-[#e0ad4a] leading-none shrink-0">
                                    BW
                                  </span>
                                  <Money value={deal.cost} size="xs" tone="gold" />
                                </div>
                                {deal.hordeFloor !== null && (
                                  <div
                                    title="EU PvP Horde AH reference floor"
                                    className="flex items-center justify-between gap-2 px-2 py-[3px] border-l-2 border-l-[#b85249]/65"
                                  >
                                    <span className="text-[9.5px] font-bold tracking-wider uppercase text-[#b88985] leading-none shrink-0">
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

                        <td className="py-2.5 px-2.5 text-right align-middle whitespace-nowrap">
                          <Money value={deal.expectedDeNet} size="sm" tone="gold" />
                          <div className="text-[10.5px] text-[#667080] tabular">
                            gross <Money value={deal.expectedDeGross} size="sm" tone="muted" />
                          </div>
                        </td>

                        <td className="py-2.5 px-2.5 text-right align-middle whitespace-nowrap">
                          <ProfitCell profit={deal.profit} roi={deal.roi} />
                        </td>

                        <td className="py-2.5 pl-1 pr-3 text-right">
                          <ChevronDown
                            className={`w-4 h-4 text-[#667080] transition-transform duration-150 inline-block ${
                              open ? "rotate-180 text-[#c67df7]" : ""
                            }`}
                          />
                        </td>
                      </tr>

                      {open && (
                        <tr>
                          <td colSpan={isAhMode ? 8 : 7} className="p-0">
                            <div className="fv-det px-5 py-4 space-y-3 text-xs">
                              {deal.source === "craft" && deal.reagentsSummary && (
                                <div className="px-3 py-2 rounded-[7px] bg-[#0c0f14] border border-[rgba(243,201,95,0.22)] text-[#c5cbd6]">
                                  <span className="text-[#ffdf8e] font-semibold">Craft mats: </span>
                                  {deal.reagentsSummary}
                                </div>
                              )}

                              {/* Auction House Prices: Horde AH & Blackwater (BH) */}
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                                <div className="p-2.5 rounded-[7px] bg-[#0c0f14] border border-[rgba(224,80,63,0.26)] flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-2 min-w-0">
                                    <WowIcon icon={HOUSE_ICONS.horde} size={20} ring="horde" />
                                    <div className="min-w-0">
                                      <div className="text-[10px] font-bold uppercase tracking-wider text-[#e0503f]">
                                        Horde AH
                                      </div>
                                      <div className="text-[10.5px] text-[#667080] tabular">
                                        {deal.hordeFloor !== null ? `${deal.hordeQty} listed` : "Not listed"}
                                      </div>
                                    </div>
                                  </div>
                                  <div className="text-right shrink-0">
                                    {deal.hordeFloor !== null ? (
                                      <>
                                        <Money value={deal.hordeFloor} size="sm" />
                                        {deal.source === "craft" && Math.floor(deal.hordeFloor * 0.95) > deal.expectedDeNet && (
                                          <div className="text-[10px] font-semibold text-[#ffdf8e]">Sell on AH instead</div>
                                        )}
                                      </>
                                    ) : (
                                      <span className="text-[#667080]">—</span>
                                    )}
                                  </div>
                                </div>

                                <div className="p-2.5 rounded-[7px] bg-[#0c0f14] border border-[rgba(224,173,74,0.28)] flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-2 min-w-0">
                                    <WowIcon icon={HOUSE_ICONS.neutral} size={20} ring="neutral" />
                                    <div className="min-w-0">
                                      <div className="text-[10px] font-bold uppercase tracking-wider text-[#e0ad4a]">
                                        Blackwater (BW)
                                      </div>
                                      <div className="text-[10.5px] text-[#909aa8] tabular">
                                        {deal.bhFloor !== null ? `${deal.bhQty} listed` : "Not listed"}
                                      </div>
                                    </div>
                                  </div>
                                  <div className="text-right shrink-0">
                                    {deal.bhFloor !== null ? (
                                      <>
                                        <Money value={deal.bhFloor} size="sm" tone="gold" />
                                        {deal.bhFloor < deal.expectedDeNet ? (
                                          <div className="text-[10px] font-semibold text-[#8fd494]">DE profit on BW</div>
                                        ) : Math.floor(deal.bhFloor * 0.85) > deal.expectedDeNet ? (
                                          <div className="text-[10px] font-semibold text-[#ffdf8e]">Worth more on BW</div>
                                        ) : null}
                                      </>
                                    ) : (
                                      <span className="text-[#667080]">—</span>
                                    )}
                                  </div>
                                </div>

                                <div className="p-2.5 rounded-[7px] bg-[#0c0f14] border border-[rgba(79,147,234,0.22)] flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-2 min-w-0">
                                    <WowIcon icon={HOUSE_ICONS.alliance} size={20} ring="alliance" />
                                    <div className="min-w-0">
                                      <div className="text-[10px] font-bold uppercase tracking-wider text-[#7ab3f8]">
                                        Alliance AH
                                      </div>
                                      <div className="text-[10.5px] text-[#909aa8]">
                                        {deal.allianceFloor !== null ? "Reference floor" : "Not listed"}
                                      </div>
                                    </div>
                                  </div>
                                  <div className="text-right shrink-0">
                                    {deal.allianceFloor !== null ? (
                                      <Money value={deal.allianceFloor} size="sm" tone="muted" />
                                    ) : (
                                      <span className="text-[#667080]">—</span>
                                    )}
                                  </div>
                                </div>
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                                {deal.yields.map(y => (
                                  <div
                                    key={y.matId}
                                    className="p-2.5 rounded-[7px] bg-[#0c0f14] border border-[rgba(168,186,206,0.14)] flex items-center justify-between gap-2"
                                  >
                                    <div className="flex items-center gap-2 min-w-0">
                                      <WowIcon icon={y.icon} size={22} />
                                      <div className="min-w-0">
                                        <div className="font-semibold text-[#f1efe9] truncate">{y.name}</div>
                                        <div className="text-[10.5px] text-[#909aa8] tabular">
                                          {y.chancePct}% · {y.minQty === y.maxQty ? `${y.minQty}×` : `${y.minQty}–${y.maxQty}×`} @{" "}
                                          <Money value={y.unitPrice} size="sm" tone="muted" />
                                        </div>
                                      </div>
                                    </div>
                                    <div className="text-right shrink-0">
                                      <div className="text-[10px] text-[#667080]">EV</div>
                                      <Money value={y.expectedValue} size="sm" tone="gold" />
                                    </div>
                                  </div>
                                ))}
                              </div>

                              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                                <div className="text-[11px] text-[#909aa8]">
                                  Safe AH cap (≥10% margin): <Money value={safeCapFor(deal)} size="sm" tone="gold" /> · Break-even:{" "}
                                  <Money value={Math.max(1, deal.expectedDeNet - 1)} size="sm" tone="muted" />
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
            Showing {visible.length} of {filtered.length}{" "}
            {source === "bw" ? "Blackwater → DE snipes" : source === "ah" ? "Horde AH → DE snipes" : "craft-to-DE shuffles"}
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
    </div>
  );
}
