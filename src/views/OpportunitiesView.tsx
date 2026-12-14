import { Fragment, useDeferredValue, useMemo, useState } from "react";
import { ChevronDown, Download, RotateCcw, Search } from "lucide-react";
import { downloadCsv } from "../domain/csv.ts";
import { filterAndSort } from "../domain/opportunities.ts";
import type { HouseKey, OpportunityItem, VendorCatalog } from "../domain/types.ts";
import { useSessionState } from "../hooks/useSessionState.ts";
import { AnomalyBadge } from "../components/AnomalyBadge.tsx";
import { DeskHero } from "../components/DeskHero.tsx";
import { ItemIcon, rarityTextClass } from "../components/ItemIcon.tsx";
import { Money } from "../components/Money.tsx";
import { ProfitCell } from "../components/ProfitCell.tsx";
import { StockSpeed } from "../components/StockSpeed.tsx";
import { VendorBadge } from "../components/VendorBadge.tsx";
import { DESK_ICONS } from "../components/WowIcon.tsx";
import { OpportunityExpandedDetail } from "./TradeNowView.tsx";

interface OpportunitiesViewProps {
  items: OpportunityItem[];
  firstAidBooks: OpportunityItem[];
  vendors: VendorCatalog | null;
  houseFloors: Map<number, Partial<Record<HouseKey, number>>>;
  bwMetaMap?: Map<number, import("../domain/history.ts").BwHouseMeta>;
  hideSpikes: boolean;
  hideAllianceVendors: boolean;
  watchlistSet: ReadonlySet<number>;
  ignoredSet: ReadonlySet<number>;
  onToggleWatchlist: (id: number) => void;
  onToggleIgnored: (id: number) => void;
  onOpenLookup: (query: string) => void;
  embedded?: boolean;
}

type SortKey = "potential" | "profit" | "demand" | "stockDays" | "roi" | "cost" | "floor" | "name";

export function OpportunitiesView({
  items,
  firstAidBooks,
  vendors,
  houseFloors,
  bwMetaMap,
  hideSpikes,
  hideAllianceVendors,
  watchlistSet,
  ignoredSet,
  onToggleWatchlist,
  onToggleIgnored,
  onOpenLookup,
  embedded = false
}: OpportunitiesViewProps) {
  const [category, setCategory] = useSessionState("opps:category", "all");
  const [query, setQuery] = useSessionState("opps:query", "");
  const deferredQuery = useDeferredValue(query);
  const [minProfit, setMinProfit] = useSessionState("opps:minProfit", "0");
  const [minRoi, setMinRoi] = useSessionState("opps:minRoi", "0");
  const [maxCost, setMaxCost] = useSessionState("opps:maxCost", "");
  const [minDemand, setMinDemand] = useSessionState("opps:minDemand", "1");
  const [maxStockDays, setMaxStockDays] = useSessionState("opps:maxStock", "");
  const [hideLimitedStock, setHideLimitedStock] = useSessionState("opps:hideLimited", false);
  const [sort, setSort] = useSessionState<SortKey>("opps:sort", "potential");
  const [direction, setDirection] = useSessionState<"asc" | "desc">("opps:dir", "desc");
  const [limit, setLimit] = useState(50);
  const [expandedId, setExpandedId] = useState<number | null>(null);

  const candidates = useMemo(() => {
    if (category === "firstaid") return firstAidBooks;
    if (category === "manuals") {
      const bookIds = new Set(firstAidBooks.map(b => b.id));
      return [...items.filter(i => i.category === "manuals" && !bookIds.has(i.id)), ...firstAidBooks];
    }
    return items;
  }, [category, items, firstAidBooks]);

  const filtered = useMemo(
    () =>
      filterAndSort(candidates, {
        query: deferredQuery,
        category: category === "firstaid" ? "all" : category,
        minProfit,
        minDemand,
        minRoi,
        maxCost,
        maxListings: "",
        maxStockDays,
        sort,
        direction,
        includeLosses: category === "firstaid" || category === "manuals",
        hideSpikes,
        hideAllianceVendors: hideAllianceVendors && category !== "firstaid",
        hideLimitedStock,
        ignoredIds: ignoredSet
      }),
    [candidates, deferredQuery, category, minProfit, minDemand, minRoi, maxCost, maxStockDays, hideLimitedStock, sort, direction, hideSpikes, hideAllianceVendors, ignoredSet]
  );

  const toggleSort = (col: SortKey) => {
    if (sort === col) setDirection(d => (d === "asc" ? "desc" : "asc"));
    else {
      setSort(col);
      setDirection(["name", "cost", "stockDays"].includes(col) ? "asc" : "desc");
    }
  };

  const reset = () => {
    const defaultDemand = category === "firstaid" || category === "manuals" ? "0" : "1";
    setQuery("");
    setMinProfit("0");
    setMinRoi("0");
    setMaxCost("");
    setMinDemand(defaultDemand);
    setMaxStockDays("");
    setSort("potential");
    setDirection("desc");
    setLimit(50);
  };

  const eligibleCount = useMemo(
    () =>
      items.filter(
        i =>
          !ignoredSet.has(i.id) &&
          (!hideSpikes || i.anomaly.level !== "spike") &&
          (!hideAllianceVendors || !i.allianceOnlyVendor)
      ).length,
    [items, ignoredSet, hideSpikes, hideAllianceVendors]
  );

  const visible = filtered.slice(0, limit);

  const exportBtn = (
    <button
      type="button"
      disabled={!filtered.length}
      onClick={() =>
        downloadCsv(
          "vendor-ledger-opportunities.csv",
          ["item_id", "item", "category", "vendor_cost", "horde_floor", "net_profit", "roi_pct", "est_sales_day", "potential_day"],
          filtered.map(i => [
            i.id,
            i.name,
            i.category,
            i.cost,
            i.listed === false ? "" : i.floor,
            i.profit ?? "",
            i.roi !== null ? Math.round(i.roi * 100) : "",
            i.demand,
            Math.round(i.potential)
          ])
        )
      }
      className="fv-btn-ghost h-8 px-3 rounded-[6px] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
    >
      <Download className="w-3.5 h-3.5" />
      Export CSV
    </button>
  );

  const metricsBar = (
    <div className="fv-metrics">
      <span className="fv-metric inline-flex items-center gap-1.5">
        <span className="text-[#978a73]">Profitable</span>
        <strong className="text-[#7fd693] font-semibold tabular">{eligibleCount.toLocaleString()}</strong>
      </span>
      <span className="fv-metric inline-flex items-center gap-1.5">
        <span className="text-[#978a73]">Filtered</span>
        <strong className="text-[#f1efe9] font-semibold tabular">{filtered.length.toLocaleString()}</strong>
      </span>
      <span className="fv-metric inline-flex items-center gap-1.5">
        <span className="text-[#978a73]">Catalog</span>
        <strong className="text-[#f1efe9] font-semibold tabular">
          {vendors ? Object.keys(vendors).length.toLocaleString() : "—"}
        </strong>
      </span>
      <span className="fv-metric inline-flex items-center gap-1.5">
        <span className="text-[#978a73]">AH cut</span>
        <strong className="text-[#e5be67] font-semibold tabular">5% deducted</strong>
      </span>
    </div>
  );

  return (
    <div className="space-y-3">
      {embedded ? (
        <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
          {metricsBar}
          {exportBtn}
        </div>
      ) : (
        <DeskHero
          icon={DESK_ICONS.opportunities}
          eyebrow="VENDOR CATALOG"
          eyebrowRight="EU PVP HORDE"
          title="All Vendor → AH"
          description="Every vendor item compared against Horde buyouts (5% cut deducted), with BW & Alliance floors."
          actions={exportBtn}
        >
          <div className="mt-2.5 pt-2.5 border-t border-[rgba(214,177,120,0.10)]">{metricsBar}</div>
        </DeskHero>
      )}

      {/* Category Chips */}
      <div className="flex flex-wrap items-center gap-1.5">
        {[
          ["all", "All goods"],
          ["firstaid", "First Aid books (4)"],
          ["manuals", "Manuals"],
          ["recipes", "Recipes"],
          ["potions", "Potions"],
          ["supplies", "Supplies"]
        ].map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => {
              const wasBookTab = category === "firstaid" || category === "manuals";
              const isBookTab = key === "firstaid" || key === "manuals";
              setCategory(key);
              if (isBookTab && minDemand === "1") setMinDemand("0");
              else if (wasBookTab && !isBookTab && minDemand === "0") setMinDemand("1");
              setLimit(50);
            }}
            className={`h-8 px-3 rounded-[6px] text-xs font-medium cursor-pointer ${
              category === key ? "fv-pill-active" : "fv-pill"
            }`}
          >
            {label}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setHideLimitedStock(v => !v)}
          title="Hide vendor recipes with limited supply / respawn timers that aren't always in stock"
          className={`h-8 px-3 rounded-[6px] text-xs font-medium cursor-pointer ml-auto ${
            hideLimitedStock ? "fv-pill-active" : "fv-pill"
          }`}
        >
          {hideLimitedStock ? "Hiding limited stock" : "Hide limited stock"}
        </button>
      </div>

      <section className="fv-panel overflow-hidden">
        <div className="p-3 border-b border-[rgba(214,177,120,0.10)] flex flex-wrap items-center gap-2 text-xs text-[#978a73]">
          <div className="fv-inset rounded-[6px] flex items-center gap-2 px-2.5 h-8 flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-[#978a73] shrink-0" />
            <input
              type="search"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Search vendor goods by name or ID…"
              className="w-full bg-transparent text-xs text-[#f1efe9] placeholder:text-[#6e6354] focus:outline-none"
            />
          </div>
          <label className="inline-flex items-center gap-1.5">
            <span>Min profit (g)</span>
            <input
              type="number"
              min={0}
              step="0.05"
              value={minProfit}
              onChange={e => setMinProfit(e.target.value)}
              className="fv-inset w-18 h-8 px-2 rounded-[6px] text-xs text-[#f1efe9] tabular focus:outline-none"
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
              className="fv-inset w-16 h-8 px-2 rounded-[6px] text-xs text-[#f1efe9] tabular focus:outline-none"
            />
          </label>
          <label className="inline-flex items-center gap-1.5">
            <span>Min sales/d</span>
            <input
              type="number"
              min={0}
              step="1"
              value={minDemand}
              onChange={e => setMinDemand(e.target.value)}
              className="fv-inset w-16 h-8 px-2 rounded-[6px] text-xs text-[#f1efe9] tabular focus:outline-none"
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
              placeholder="Any"
              className="fv-inset w-16 h-8 px-2 rounded-[6px] text-xs text-[#f1efe9] tabular focus:outline-none"
            />
          </label>
          <label className="inline-flex items-center gap-1.5">
            <span>Max cost (g)</span>
            <input
              type="number"
              min={0}
              step="0.1"
              value={maxCost}
              onChange={e => setMaxCost(e.target.value)}
              placeholder="Any"
              className="fv-inset w-16 h-8 px-2 rounded-[6px] text-xs text-[#f1efe9] tabular focus:outline-none"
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
          <table className="w-full border-collapse min-w-[820px]">
            <thead>
              <tr className="fv-table-head text-[11px] font-semibold uppercase tracking-wider text-[#978a73]">
                <th className="py-2.5 pl-4 pr-3 text-left">
                  <button type="button" onClick={() => toggleSort("name")} className="hover:text-[#e5be67] cursor-pointer">
                    Item &amp; Vendor {sort === "name" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-2.5 px-3 text-right w-[125px]">
                  <button type="button" onClick={() => toggleSort("cost")} className="hover:text-[#e5be67] cursor-pointer">
                    Vendor {sort === "cost" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-2.5 px-3 text-right w-[198px]">
                  <button type="button" onClick={() => toggleSort("floor")} className="hover:text-[#e5be67] cursor-pointer">
                    AH Floors {sort === "floor" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-2.5 px-3 text-right w-[140px]">
                  <button type="button" onClick={() => toggleSort("profit")} className="hover:text-[#e5be67] cursor-pointer">
                    Net Profit {sort === "profit" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-2.5 px-3 text-right w-[130px]">
                  <button type="button" onClick={() => toggleSort("demand")} className="hover:text-[#e5be67] cursor-pointer">
                    Sales / Speed {sort === "demand" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-2.5 px-3 text-right w-[135px]">
                  <button type="button" onClick={() => toggleSort("potential")} className="hover:text-[#e5be67] cursor-pointer">
                    Potential {sort === "potential" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-2.5 pl-1 pr-3 w-8" />
              </tr>
            </thead>
            <tbody>
              {!visible.length ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-xs text-[#978a73]">
                    No vendor flips match these filters.
                    {query.trim() && (
                      <button
                        type="button"
                        onClick={() => onOpenLookup(query)}
                        className="text-[#e5be67] hover:underline ml-2 cursor-pointer"
                      >
                        Search all EU PvP items for “{query}” ↗
                      </button>
                    )}
                  </td>
                </tr>
              ) : (
                visible.map(item => {
                  const open = expandedId === item.id;
                  const floors = houseFloors.get(item.id);
                  const pos = item.profit !== null && item.profit > 0;
                  return (
                    <Fragment key={item.id}>
                      <tr
                        onClick={() => setExpandedId(open ? null : item.id)}
                        className={`fv-row cursor-pointer ${open ? "fv-row-open" : ""}`}
                      >
                        <td className="py-2 pl-4 pr-3">
                          <div
                            data-item-id={item.id}
                            data-item-name={item.name}
                            data-item-quality={item.quality}
                            data-item-icon={item.icon}
                            className="flex items-center gap-2.5 min-w-0"
                          >
                            <ItemIcon icon={item.icon} quality={item.quality} category={item.category} />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className={`font-ui text-[13px] font-semibold leading-snug ${rarityTextClass(item.quality)}`}>
                                  {item.name}
                                </span>
                                {item.allianceOnlyVendor && (
                                  <span
                                    title="Representative vendor is in an Alliance-controlled zone — Horde cannot buy directly"
                                    className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-[#4f93ea]/12 text-[#7ab3f8] border border-[#4f93ea]/30"
                                  >
                                    Alliance vendor
                                  </span>
                                )}
                                {item.limitedStock && (
                                  <span
                                    title="Limited vendor supply on a respawn timer — not always in stock when you visit"
                                    className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-[#e8a25a]/12 text-[#f3bd7e] border border-[#e8a25a]/30"
                                  >
                                    Limited stock
                                  </span>
                                )}
                                <AnomalyBadge anomaly={item.anomaly} />
                              </div>
                              <div className="mt-0.5">
                                <VendorBadge item={item} vendors={vendors} compact />
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="py-2 px-3 text-right align-middle">
                          <Money value={item.cost} />
                        </td>

                        <td className="py-2 px-3 align-middle">
                          <div className="inline-flex flex-col min-w-[148px]">
                            <div className="rounded-[6px] bg-[#0d0b09] border border-[rgba(214,177,120,0.16)] divide-y divide-[rgba(214,177,120,0.10)] overflow-hidden">
                              <div
                                className="flex items-center justify-between gap-2 px-2 py-[3px] border-l-2 border-l-[#f07a62]/70"
                                title="Horde AH lowest buyout (used for profit unless Local Auctionator is active)"
                              >
                                <span className="text-[9.5px] font-bold tracking-wider uppercase text-[#c48d85]">H</span>
                                <Money value={floors?.horde ?? (item.listed === false ? null : item.floor)} size="xs" tone="gold" />
                              </div>
                              <div
                                className={`flex items-center justify-between gap-2 px-2 py-[3px] border-l-2 ${
                                  bwMetaMap?.get(item.id)?.hasRealBuyers
                                    ? "border-l-[#7fd693]/65"
                                    : bwMetaMap?.get(item.id)?.overpricedVsAlliance || bwMetaMap?.get(item.id)?.tier === "dead"
                                      ? "border-l-[rgba(214,177,120,0.24)]"
                                      : "border-l-[#e5be67]/60"
                                }`}
                                title={bwMetaMap?.get(item.id)?.reason ?? "Blackwater (BW) neutral AH floor"}
                              >
                                <span className="inline-flex items-center gap-1 text-[9.5px] font-bold tracking-wider uppercase text-[#a89572]">
                                  BW
                                  {bwMetaMap?.get(item.id) && floors?.neutral ? (
                                    <span
                                      className={`w-[5px] h-[5px] rounded-full ${
                                        bwMetaMap.get(item.id)!.hasRealBuyers
                                          ? "bg-[#7fd693]"
                                          : bwMetaMap.get(item.id)!.tier === "thin" && !bwMetaMap.get(item.id)!.overpricedVsAlliance
                                            ? "bg-[#e5be67]"
                                            : "border border-[#6e6354]"
                                      }`}
                                    />
                                  ) : null}
                                </span>
                                <Money value={floors?.neutral} size="xs" tone="muted" />
                              </div>
                              <div
                                className="flex items-center justify-between gap-2 px-2 py-[2.5px] border-l-2 border-l-[#569bf0]/55"
                                title="Alliance AH reference floor"
                              >
                                <span className="text-[9.5px] font-semibold tracking-wider uppercase text-[#7b9bc4]">A</span>
                                <Money value={floors?.alliance} size="xs" tone="muted" />
                              </div>
                            </div>
                            {item.source === "local" && (
                              <div
                                className="flex items-center justify-between gap-2 px-2 py-0.5 mt-0.5 rounded-[5px] bg-[#1b1612] border border-[#e5be67]/30"
                                title="Saved Auctionator Horde price driving Net Profit"
                              >
                                <span className="text-[10px] font-semibold text-[#e5be67]">Local</span>
                                <Money value={item.listed === false ? null : item.floor} size="sm" tone="gold" />
                              </div>
                            )}
                          </div>
                        </td>

                        <td className="py-2 px-3 text-right align-middle">
                          <ProfitCell
                            profit={item.profit}
                            roi={item.roi}
                            emptyText="Unlisted"
                            emptyRoiText="Check AH"
                          />
                        </td>

                        <td className="py-2 px-3 text-right align-middle">
                          <StockSpeed
                            demand={item.demand}
                            stockDays={item.stockDays}
                            stockQty={item.stockQty}
                            bwMeta={bwMetaMap?.get(item.id) ?? null}
                          />
                        </td>

                        <td className="py-2 px-3 text-right align-middle">
                          <Money value={pos && item.demand > 0 ? item.potential : null} tone="gold" />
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
                          <td colSpan={7} className="p-0">
                            <OpportunityExpandedDetail
                              item={item}
                              vendors={vendors}
                              floors={floors}
                              isWatched={watchlistSet.has(item.id)}
                              isIgnored={ignoredSet.has(item.id)}
                              onToggleWatchlist={onToggleWatchlist}
                              onToggleIgnored={onToggleIgnored}
                            />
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

        <div className="flex items-center justify-between px-4 py-2.5 border-t border-[rgba(214,177,120,0.10)] text-xs text-[#978a73]">
          <span>
            Showing {visible.length.toLocaleString()} of {filtered.length.toLocaleString()} items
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
