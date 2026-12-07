import { Fragment, useDeferredValue, useMemo, useState } from "react";
import {
  ChevronDown,
  ExternalLink,
  EyeOff,
  RotateCcw,
  Search,
  Star,
  TrendingDown
} from "lucide-react";
import { buildAuctionatorCappedShoppingList } from "../domain/csv.ts";
import {
  filterHistoricalDipDeals,
  type HistoricalDipDeal,
  type HistoricalDipFilterState
} from "../domain/history.ts";
import { roiPercent } from "../domain/money.ts";
import { useSessionState } from "../hooks/useSessionState.ts";
import { DualHousePrice } from "./DualHousePrice.tsx";
import { CopyButton } from "./CopyButton.tsx";
import { ItemIcon, rarityTextClass } from "./ItemIcon.tsx";
import { Money } from "./Money.tsx";
import { PriceHistoryChart } from "./PriceHistoryChart.tsx";
import { ProfitCell } from "./ProfitCell.tsx";
import { StockSpeed } from "./StockSpeed.tsx";
import { HOUSE_ICONS, WowIcon } from "./WowIcon.tsx";

interface MarketDipsSectionProps {
  deals: HistoricalDipDeal[];
  hordeHouseId: number;
  bwHouseId?: number;
  bwHistoryMap?: Map<number, import("../domain/history.ts").ItemHistorySummary>;
  bwMetaMap?: Map<number, import("../domain/history.ts").BwHouseMeta>;
  loading: boolean;
  historyLoading: boolean;
  watchlistSet: ReadonlySet<number>;
  ignoredSet: ReadonlySet<number>;
  onToggleWatchlist: (id: number) => void;
  onToggleIgnored: (id: number) => void;
}

type DipSortKey = NonNullable<HistoricalDipFilterState["sort"]>;

export function MarketDipsSection({
  deals,
  hordeHouseId,
  bwHouseId = 116,
  bwHistoryMap,
  bwMetaMap,
  loading,
  historyLoading,
  watchlistSet,
  ignoredSet,
  onToggleWatchlist,
  onToggleIgnored
}: MarketDipsSectionProps) {
  const [category, setCategory] = useSessionState<"all" | HistoricalDipDeal["category"]>("dips:cat", "all");
  const [minDiscount, setMinDiscount] = useSessionState("dips:minDisc", "20");
  const [minProfitSilver, setMinProfitSilver] = useSessionState("dips:minProfitS", "5");
  const [minDaily, setMinDaily] = useSessionState("dips:minDaily", "10");
  const [maxBuyGold, setMaxBuyGold] = useSessionState("dips:maxBuy", "");
  const [query, setQuery] = useSessionState("dips:query", "");
  const deferredQuery = useDeferredValue(query);
  const [sort, setSort] = useSessionState<DipSortKey>("dips:sort", "profit");
  const [direction, setDirection] = useSessionState<"asc" | "desc">("dips:dir", "desc");
  const [limit, setLimit] = useState(50);
  const [expandedId, setExpandedId] = useState<number | null>(null);

  const filtered = useMemo(
    () =>
      filterHistoricalDipDeals(deals, {
        category,
        minDiscountPct: minDiscount,
        minProfitSilver,
        minDaily,
        maxBuyGold,
        query: deferredQuery,
        sort,
        direction,
        ignoredIds: ignoredSet
      }),
    [deals, category, minDiscount, minProfitSilver, minDaily, maxBuyGold, deferredQuery, sort, direction, ignoredSet]
  );

  const visible = filtered.slice(0, limit);

  const auctionatorImport = useMemo(
    () =>
      buildAuctionatorCappedShoppingList(
        "VL 14d Market Dips",
        filtered.slice(0, 20).map(d => ({
          name: d.name,
          maxPriceCopper: Math.max(1, Math.floor(d.med14d * 0.85)),
          quantity: Math.min(20, Math.max(1, Math.round(d.demand / 2)))
        }))
      ),
    [filtered]
  );

  const toggleSort = (col: DipSortKey) => {
    if (sort === col) setDirection(d => (d === "asc" ? "desc" : "asc"));
    else {
      setSort(col);
      setDirection(col === "floor" ? "asc" : "desc");
    }
  };

  const reset = () => {
    setCategory("all");
    setMinDiscount("20");
    setMinProfitSilver("5");
    setMinDaily("10");
    setMaxBuyGold("");
    setQuery("");
    setSort("profit");
    setDirection("desc");
    setLimit(50);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ["all", "All dips"],
              ["trade-goods", "Trade Goods & Mats"],
              ["consumable", "Consumables & Potions"],
              ["recipe", "Recipes"],
              ["other", "Other"]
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

        {filtered.length > 0 && (
          <CopyButton text={auctionatorImport} label="Copy top 20 dips (Auctionator)" size="sm" />
        )}
      </div>

      <section className="fv-panel overflow-hidden">
        <div className="p-3.5 sm:p-4 border-b border-[rgba(168,186,206,0.12)] flex flex-wrap items-center gap-2.5 text-xs text-[#909aa8]">
          <div className="fv-inset rounded-[8px] flex items-center gap-2 px-3 h-9 flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-[#909aa8] shrink-0" />
            <input
              type="search"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Search herbs, flasks, mats, potions, or recipes near 14d low…"
              className="w-full bg-transparent text-[13px] text-[#f1efe9] placeholder:text-[#667080] focus:outline-none"
            />
          </div>
          <label className="inline-flex items-center gap-1.5">
            <span>Min dip %</span>
            <input
              type="number"
              min={15}
              max={90}
              step="5"
              value={minDiscount}
              onChange={e => setMinDiscount(e.target.value)}
              className="fv-inset w-16 h-8 px-2 rounded-[6px] text-[#f1efe9] tabular focus:outline-none"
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
            <span>Min /day</span>
            <input
              type="number"
              min={0}
              step="5"
              value={minDaily}
              onChange={e => setMinDaily(e.target.value)}
              className="fv-inset w-16 h-8 px-2 rounded-[6px] text-[#f1efe9] tabular focus:outline-none"
            />
          </label>
          <label className="inline-flex items-center gap-1.5">
            <span>Max buy (g)</span>
            <input
              type="number"
              min={0}
              step="1"
              value={maxBuyGold}
              onChange={e => setMaxBuyGold(e.target.value)}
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
                <th className="py-3 pl-4 pr-3 text-left">ITEM</th>
                <th className="py-3 px-3 text-right w-[118px]">
                  <button
                    type="button"
                    onClick={() => toggleSort("floor")}
                    className={`hover:text-[#ffdf8e] cursor-pointer ${sort === "floor" ? "text-[#ffdf8e]" : ""}`}
                  >
                    HORDE AH {sort === "floor" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-3 px-3 text-right w-[118px]">14D MEDIAN</th>
                <th className="py-3 px-3 text-right w-[108px]">
                  <button
                    type="button"
                    onClick={() => toggleSort("discount")}
                    className={`hover:text-[#ffdf8e] cursor-pointer ${sort === "discount" ? "text-[#ffdf8e]" : ""}`}
                  >
                    DIP VS 14D {sort === "discount" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-3 px-3 text-right w-[136px]">
                  <button
                    type="button"
                    onClick={() => toggleSort("profit")}
                    className={`hover:text-[#ffdf8e] cursor-pointer ${sort === "profit" ? "text-[#ffdf8e]" : ""}`}
                  >
                    NET PROFIT {sort === "profit" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-3 px-3 text-right w-[124px]">
                  <button
                    type="button"
                    onClick={() => toggleSort("demand")}
                    className={`hover:text-[#ffdf8e] cursor-pointer ${sort === "demand" ? "text-[#ffdf8e]" : ""}`}
                  >
                    SELLS {sort === "demand" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-3 pl-1 pr-3 w-8" />
              </tr>
            </thead>
            <tbody>
              {(loading || historyLoading) && !deals.length ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-sm text-[#909aa8]">
                    Loading 30-day EU PvP Horde price history from Umbral Market…
                  </td>
                </tr>
              ) : !visible.length ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-sm text-[#909aa8]">
                    No historical dips match these filters. Try lowering Min dip % or Min /day.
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
                        <td className="py-2.5 pl-4 pr-3">
                          <div
                            data-item-id={deal.id}
                            data-item-name={deal.name}
                            data-item-quality={deal.quality}
                            data-item-icon={deal.icon}
                            className="flex items-center gap-2.5 min-w-0"
                          >
                            <ItemIcon icon={deal.icon} quality={deal.quality} category="materials" />
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className={`font-ui text-[13.5px] font-semibold truncate ${rarityTextClass(deal.quality)}`}>
                                  {deal.name}
                                </span>
                                {deal.isAt14dLow && (
                                  <span className="px-1.5 py-[1px] rounded-[4px] text-[10px] font-bold bg-[#8fd494]/16 text-[#9ee0ad] border border-[#8fd494]/40">
                                    14D LOW
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-[#667080]">
                                {deal.qty.toLocaleString()} listed
                                {deal.bhFloor !== null ? " · Also on BW" : ""}
                                {deal.history.daysCovered ? ` · ${deal.history.daysCovered}d tracked` : ""}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="py-2 px-3 text-right align-middle whitespace-nowrap">
                          <DualHousePrice
                            hordeFloor={deal.floor}
                            bwFloor={deal.bhFloor}
                            bwMeta={bwMetaMap?.get(deal.id) ?? null}
                            mode="buy"
                          />
                        </td>

                        <td className="py-2.5 px-3 text-right align-middle whitespace-nowrap">
                          <Money value={deal.med14d} size="sm" tone="gold" />
                        </td>

                        <td className="py-2.5 px-3 text-right align-middle whitespace-nowrap tabular">
                          <span className="inline-flex items-center gap-0.5 text-xs font-bold text-[#8fd494]">
                            <TrendingDown className="w-3 h-3" />
                            −{deal.discountVs14dPct}%
                          </span>
                        </td>

                        <td className="py-2.5 px-3 text-right align-middle whitespace-nowrap">
                          <ProfitCell profit={deal.estProfit} roi={deal.roi} />
                        </td>

                        <td className="py-2.5 px-3 text-right align-middle whitespace-nowrap">
                          <StockSpeed
                            demand={deal.demand}
                            stockDays={deal.stockDays}
                            stockQty={deal.qty}
                            saleRate={deal.saleRate}
                            bwMeta={bwMetaMap?.get(deal.id) ?? null}
                          />
                        </td>

                        <td className="py-2.5 pl-1 pr-3 text-right align-middle">
                          <ChevronDown
                            className={`w-4 h-4 text-[#667080] transition-transform duration-150 inline-block ${
                              open ? "rotate-180 text-[#c67df7]" : ""
                            }`}
                          />
                        </td>
                      </tr>

                      {open && (
                        <tr>
                          <td colSpan={7} className="p-0">
                            <div className="fv-det px-5 py-4 space-y-3 text-xs">
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                <div className="px-3 py-2 rounded-[7px] bg-[#0c0f14] border border-[rgba(224,80,63,0.25)] flex items-center justify-between gap-2">
                                  <span className="inline-flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-[#e0503f]">
                                    <WowIcon icon={HOUSE_ICONS.horde} size={16} ring="horde" />
                                    Horde AH
                                  </span>
                                  <Money value={deal.floor} size="sm" />
                                </div>
                                <div className="px-3 py-2 rounded-[7px] bg-[#0c0f14] border border-[rgba(224,173,74,0.26)] flex items-center justify-between gap-2">
                                  <span className="inline-flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-[#e0ad4a]">
                                    <WowIcon icon={HOUSE_ICONS.neutral} size={16} ring="neutral" />
                                    Blackwater (BW)
                                  </span>
                                  {deal.bhFloor !== null ? (
                                    <Money value={deal.bhFloor} size="sm" tone="gold" />
                                  ) : (
                                    <span className="text-[#667080]">Not listed</span>
                                  )}
                                </div>
                                <div className="px-3 py-2 rounded-[7px] bg-[#0c0f14] border border-[rgba(79,147,234,0.22)] flex items-center justify-between gap-2">
                                  <span className="inline-flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-[#7ab3f8]">
                                    <WowIcon icon={HOUSE_ICONS.alliance} size={16} ring="alliance" />
                                    Alliance AH
                                  </span>
                                  {deal.allianceFloor !== null ? (
                                    <Money value={deal.allianceFloor} size="sm" tone="muted" />
                                  ) : (
                                    <span className="text-[#667080]">Not listed</span>
                                  )}
                                </div>
                              </div>

                              <PriceHistoryChart
                                itemId={deal.id}
                                houseId={hordeHouseId}
                                summary={deal.history}
                                currentFloor={deal.floor}
                                bwHouseId={bwHouseId}
                                bwSummary={bwHistoryMap?.get(deal.id)}
                                currentBwFloor={deal.bhFloor}
                              />

                              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                                <span className="text-[11px] text-[#909aa8]">
                                  Target resale: <Money value={deal.med14d} size="sm" tone="gold" /> (+{roiPercent(deal.roi)} ROI after 5% AH cut)
                                </span>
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
            Showing {visible.length} of {filtered.length} historical 14d dips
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
