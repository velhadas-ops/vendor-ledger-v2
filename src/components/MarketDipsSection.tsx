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
import { CopyButton } from "./CopyButton.tsx";
import { DualHousePrice } from "./DualHousePrice.tsx";
import { ItemIcon, rarityTextClass } from "./ItemIcon.tsx";
import { Money } from "./Money.tsx";
import { OrderBookStrip } from "./OrderBookStrip.tsx";
import { PriceHistoryChart } from "./PriceHistoryChart.tsx";
import { ProfitCell } from "./ProfitCell.tsx";
import { StockSpeed } from "./StockSpeed.tsx";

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
  const [category, setCategory] = useSessionState<"all" | HistoricalDipDeal["category"]>(
    "dips:cat",
    "all"
  );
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
    [
      deals,
      category,
      minDiscount,
      minProfitSilver,
      minDaily,
      maxBuyGold,
      deferredQuery,
      sort,
      direction,
      ignoredSet
    ]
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
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ["all", "All dips"],
              ["trade-goods", "Trade Goods"],
              ["consumable", "Consumables"],
              ["recipe", "Recipes"],
              ["other", "Other"]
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

        {filtered.length > 0 && (
          <CopyButton text={auctionatorImport} label="Copy top 20 (AH)" size="sm" />
        )}
      </div>

      <section className="fv-panel overflow-hidden">
        <div className="p-3 border-b border-[rgba(214,177,120,0.10)] flex flex-wrap items-center gap-2 text-xs text-[#978a73]">
          <div className="fv-inset rounded-[6px] flex items-center gap-2 px-2.5 h-8 flex-1 min-w-[190px]">
            <Search className="w-3.5 h-3.5 text-[#978a73] shrink-0" />
            <input
              type="search"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Search herbs, flasks, mats, potions, or recipes…"
              className="w-full bg-transparent text-xs text-[#f1efe9] placeholder:text-[#6e6354] focus:outline-none"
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
              className="fv-inset w-14 h-8 px-2 rounded-[6px] text-xs text-[#f1efe9] tabular focus:outline-none"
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
            <span>Min /day</span>
            <input
              type="number"
              min={0}
              step="5"
              value={minDaily}
              onChange={e => setMinDaily(e.target.value)}
              className="fv-inset w-14 h-8 px-2 rounded-[6px] text-xs text-[#f1efe9] tabular focus:outline-none"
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
          <table className="w-full border-collapse min-w-[840px]">
            <thead>
              <tr className="fv-table-head text-[11px] font-semibold uppercase tracking-wider text-[#978a73]">
                <th className="py-2.5 pl-3.5 pr-3 text-left">ITEM</th>
                <th className="py-2.5 px-3 text-right w-[116px]">
                  <button
                    type="button"
                    onClick={() => toggleSort("floor")}
                    className={`hover:text-[#e5be67] cursor-pointer ${sort === "floor" ? "text-[#e5be67]" : ""}`}
                  >
                    HORDE AH {sort === "floor" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-2.5 px-3 text-right w-[112px]">14D MEDIAN</th>
                <th className="py-2.5 px-3 text-right w-[104px]">
                  <button
                    type="button"
                    onClick={() => toggleSort("discount")}
                    className={`hover:text-[#e5be67] cursor-pointer ${sort === "discount" ? "text-[#e5be67]" : ""}`}
                  >
                    DIP VS 14D {sort === "discount" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-2.5 px-3 text-right w-[128px]">
                  <button
                    type="button"
                    onClick={() => toggleSort("profit")}
                    className={`hover:text-[#e5be67] cursor-pointer ${sort === "profit" ? "text-[#e5be67]" : ""}`}
                  >
                    NET PROFIT {sort === "profit" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-2.5 px-3 text-right w-[118px]">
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
              {(loading || historyLoading) && !deals.length ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-xs text-[#978a73]">
                    Loading 30-day EU PvP Horde price history…
                  </td>
                </tr>
              ) : !visible.length ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-xs text-[#978a73]">
                    No historical dips match these filters. Lower Min dip % or Min /day.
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
                        <td className="py-2 pl-3.5 pr-3">
                          <div
                            data-item-id={deal.id}
                            data-item-name={deal.name}
                            data-item-quality={deal.quality}
                            data-item-icon={deal.icon}
                            className="flex items-center gap-2.5 min-w-0"
                          >
                            <ItemIcon icon={deal.icon} quality={deal.quality} category="materials" />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span
                                  className={`font-ui text-[13px] font-semibold truncate ${rarityTextClass(deal.quality)}`}
                                >
                                  {deal.name}
                                </span>
                                {deal.isAt14dLow && (
                                  <span className="px-1.5 py-[1px] rounded-[4px] text-[10px] font-semibold bg-[#7fd693]/12 text-[#7fd693] border border-[#7fd693]/30">
                                    14D LOW
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-[#6e6354]">
                                {deal.qty.toLocaleString()} listed
                                {deal.bhFloor !== null ? " · BW" : ""}
                                {deal.history.daysCovered ? ` · ${deal.history.daysCovered}d` : ""}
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

                        <td className="py-2 px-3 text-right align-middle whitespace-nowrap">
                          <Money value={deal.med14d} size="sm" tone="gold" />
                        </td>

                        <td className="py-2 px-3 text-right align-middle whitespace-nowrap tabular">
                          <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-[#7fd693]">
                            <TrendingDown className="w-3 h-3" />
                            −{deal.discountVs14dPct}%
                          </span>
                        </td>

                        <td className="py-2 px-3 text-right align-middle whitespace-nowrap">
                          <ProfitCell profit={deal.estProfit} roi={deal.roi} />
                        </td>

                        <td className="py-2 px-3 text-right align-middle whitespace-nowrap">
                          <StockSpeed
                            demand={deal.demand}
                            stockDays={deal.stockDays}
                            stockQty={deal.qty}
                            saleRate={deal.saleRate}
                            bwMeta={bwMetaMap?.get(deal.id) ?? null}
                          />
                        </td>

                        <td className="py-2 pl-1 pr-3 text-right align-middle">
                          <ChevronDown
                            className={`w-4 h-4 text-[#6e6354] transition-transform duration-150 inline-block ${
                              open ? "rotate-180 text-[#e5be67]" : ""
                            }`}
                          />
                        </td>
                      </tr>

                      {open && (
                        <tr>
                          <td colSpan={7} className="p-0">
                            <div className="fv-det px-4 py-3 space-y-2.5 text-xs">
                              <OrderBookStrip itemId={deal.id} house="horde" />

                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                <div className="px-3 py-2 rounded-[6px] bg-[#0d0b09] border border-[rgba(214,177,120,0.16)] flex items-center justify-between gap-2">
                                  <span className="text-[10.5px] font-semibold uppercase tracking-wider text-[#f07a62]">
                                    Horde AH
                                  </span>
                                  <Money value={deal.floor} size="sm" />
                                </div>
                                <div className="px-3 py-2 rounded-[6px] bg-[#0d0b09] border border-[rgba(214,177,120,0.16)] flex items-center justify-between gap-2">
                                  <span className="text-[10.5px] font-semibold uppercase tracking-wider text-[#e5be67]">
                                    Blackwater (BW)
                                  </span>
                                  {deal.bhFloor !== null ? (
                                    <Money value={deal.bhFloor} size="sm" tone="gold" />
                                  ) : (
                                    <span className="text-[#6e6354]">Unlisted</span>
                                  )}
                                </div>
                                <div className="px-3 py-2 rounded-[6px] bg-[#0d0b09] border border-[rgba(214,177,120,0.16)] flex items-center justify-between gap-2">
                                  <span className="text-[10.5px] font-semibold uppercase tracking-wider text-[#569bf0]">
                                    Alliance AH
                                  </span>
                                  {deal.allianceFloor !== null ? (
                                    <Money value={deal.allianceFloor} size="sm" tone="muted" />
                                  ) : (
                                    <span className="text-[#6e6354]">Unlisted</span>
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
                                <span className="text-[11px] text-[#978a73]">
                                  Target: <Money value={deal.med14d} size="sm" tone="gold" /> (+
                                  {roiPercent(deal.roi)} ROI after 5% cut)
                                </span>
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
            Showing {visible.length} of {filtered.length} historical 14d dips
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
