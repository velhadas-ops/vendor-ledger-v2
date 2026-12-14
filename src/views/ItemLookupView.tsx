import { Fragment, useDeferredValue, useMemo, useState } from "react";
import { ChevronDown, ExternalLink, Search, Star } from "lucide-react";
import type { BwHouseMeta, ItemHistorySummary } from "../domain/history.ts";
import { searchItemLookup } from "../domain/lookup.ts";
import { effectiveVendorCost, localObservationDate } from "../domain/money.ts";
import type { HouseKey, LookupItem, VendorCatalog } from "../domain/types.ts";
import { CopyButton } from "../components/CopyButton.tsx";
import { DeskHero } from "../components/DeskHero.tsx";
import { ItemIcon, rarityTextClass } from "../components/ItemIcon.tsx";
import { Money } from "../components/Money.tsx";
import { PriceHistoryChart } from "../components/PriceHistoryChart.tsx";
import { VendorBadge } from "../components/VendorBadge.tsx";
import { DESK_ICONS } from "../components/WowIcon.tsx";

interface ItemLookupViewProps {
  items: LookupItem[];
  vendors: VendorCatalog | null;
  houseFloors?: Map<number, Partial<Record<HouseKey, number>>>;
  historyMap?: Map<number, ItemHistorySummary>;
  bwHistoryMap?: Map<number, ItemHistorySummary>;
  bwMetaMap?: Map<number, BwHouseMeta>;
  hordeHouseId?: number;
  bwHouseId?: number;
  honoredDiscount: boolean;
  query: string;
  onQueryChange: (q: string) => void;
  watchlistSet: ReadonlySet<number>;
  onToggleWatchlist: (id: number) => void;
}

type SortKey = "relevance" | "horde" | "alliance" | "neutral" | "demand";

export function ItemLookupView({
  items,
  vendors,
  houseFloors,
  historyMap,
  bwHistoryMap,
  bwMetaMap,
  hordeHouseId = 113,
  bwHouseId = 116,
  honoredDiscount,
  query,
  onQueryChange,
  watchlistSet,
  onToggleWatchlist
}: ItemLookupViewProps) {
  const deferredQuery = useDeferredValue(query);
  const [sort, setSort] = useState<SortKey>("relevance");
  const [direction, setDirection] = useState<"asc" | "desc">("asc");
  const [listedOnly, setListedOnly] = useState(false);
  const [limit, setLimit] = useState(50);
  const [expandedKey, setExpandedKey] = useState<string | null>(null);

  const matches = useMemo(() => {
    const raw = searchItemLookup(items, deferredQuery, sort, direction);
    if (!listedOnly) return raw;
    return raw.filter(i => Boolean(i.prices.horde || i.prices.neutral || i.prices.alliance || i.local));
  }, [items, deferredQuery, sort, direction, listedOnly]);

  const toggleSort = (col: SortKey) => {
    if (sort === col) setDirection(d => (d === "asc" ? "desc" : "asc"));
    else {
      setSort(col);
      setDirection(col === "demand" ? "desc" : "asc");
    }
  };

  const visible = matches.slice(0, limit);
  const hasLocalScan = useMemo(() => items.some(i => Boolean(i.local)), [items]);
  const colSpan = hasLocalScan ? 7 : 6;

  return (
    <div className="space-y-3">
      <DeskHero
        icon={DESK_ICONS.lookup}
        eyebrow="ITEM CATALOG"
        eyebrowRight="EU PVP"
        title="Item Lookup"
        description={`Search ${items.length.toLocaleString()} indexed items across Horde, Blackwater, and Alliance AH with 30d history.`}
      >
        <div className="mt-2.5 pt-2.5 border-t border-[rgba(214,177,120,0.10)] flex flex-wrap items-center gap-2">
          <div className="fv-inset rounded-[6px] flex items-center gap-2 px-2.5 h-8 flex-1 min-w-[220px]">
            <Search className="w-3.5 h-3.5 text-[#978a73] shrink-0" />
            <input
              type="search"
              value={query}
              onChange={e => {
                onQueryChange(e.target.value);
                setLimit(50);
              }}
              placeholder="Search Mooncloth, Arcane Crystal, Portals Deck, 14342…"
              className="w-full bg-transparent text-xs text-[#f1efe9] placeholder:text-[#6e6354] focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() => setListedOnly(v => !v)}
            className={`h-8 px-3 rounded-[6px] text-xs font-medium cursor-pointer ${
              listedOnly ? "fv-pill-active" : "fv-pill"
            }`}
          >
            Listed only
          </button>
          <div className="flex flex-wrap items-center gap-1 text-xs">
            {["Mooncloth", "Arcane Crystal", "Portals Deck", "Thorium Widget"].map(term => (
              <button
                key={term}
                type="button"
                onClick={() => onQueryChange(term)}
                className="fv-pill h-8 px-2.5 rounded-[6px] text-xs font-medium cursor-pointer"
              >
                {term}
              </button>
            ))}
          </div>
        </div>
      </DeskHero>

      <section className="fv-panel overflow-hidden">
        <div className="px-4 py-2 border-b border-[rgba(214,177,120,0.10)] flex flex-wrap items-center justify-between gap-2 text-xs text-[#978a73]">
          <span>
            {query.trim()
              ? `${matches.length.toLocaleString()} matches for “${query.trim()}”`
              : `Top ${visible.length} traded items · ${items.length.toLocaleString()} indexed`}
          </span>
          {query.trim() && (
            <button
              type="button"
              onClick={() => onQueryChange("")}
              className="text-[#e5be67] hover:underline cursor-pointer"
            >
              Clear search
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse min-w-[820px]">
            <thead>
              <tr className="fv-table-head text-[11px] font-semibold uppercase tracking-wider text-[#978a73]">
                <th className="py-2.5 pl-4 pr-3 text-left">Item</th>
                <th className="py-2.5 px-3 text-right w-[134px]">
                  <button
                    type="button"
                    onClick={() => toggleSort("horde")}
                    className={`hover:text-[#f07a62] cursor-pointer ${sort === "horde" ? "text-[#f07a62]" : "text-[#d98a7a]"}`}
                  >
                    Horde AH {sort === "horde" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-2.5 px-3 text-right w-[150px]">
                  <button
                    type="button"
                    onClick={() => toggleSort("neutral")}
                    className={`hover:text-[#e5be67] cursor-pointer ${sort === "neutral" ? "text-[#e5be67]" : "text-[#c9a861]"}`}
                  >
                    Blackwater {sort === "neutral" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-2.5 px-3 text-right w-[124px]">
                  <button
                    type="button"
                    onClick={() => toggleSort("alliance")}
                    className={`hover:text-[#8cc0fb] cursor-pointer ${sort === "alliance" ? "text-[#8cc0fb]" : "text-[#6ba5ec]"}`}
                  >
                    Alliance AH {sort === "alliance" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                {hasLocalScan && <th className="py-2.5 px-3 text-right w-[118px]">Auctionator</th>}
                <th className="py-2.5 px-3 text-right w-[104px]">
                  <button
                    type="button"
                    onClick={() => toggleSort("demand")}
                    className={`hover:text-[#e5be67] cursor-pointer ${sort === "demand" ? "text-[#e5be67]" : ""}`}
                  >
                    Sales / d {sort === "demand" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-2.5 pl-1 pr-3 w-8" />
              </tr>
            </thead>
            <tbody>
              {!items.length ? (
                <tr>
                  <td colSpan={colSpan} className="py-10 px-4 text-center text-xs text-[#978a73]">
                    Loading EU PvP catalog…
                  </td>
                </tr>
              ) : !visible.length ? (
                <tr>
                  <td colSpan={colSpan} className="py-10 px-4 text-center text-xs text-[#978a73]">
                    No items match “{query}”.
                  </td>
                </tr>
              ) : (
                visible.map(item => {
                  const open = expandedKey === item.key;
                  const fallbackFloors = houseFloors?.get(item.id);
                  const hordeFloor = item.prices.horde?.floor ?? fallbackFloors?.horde ?? null;
                  const bwFloor = item.prices.neutral?.floor ?? fallbackFloors?.neutral ?? null;
                  const allyFloor = item.prices.alliance?.floor ?? fallbackFloors?.alliance ?? null;
                  const demand =
                    item.prices.horde?.demand ??
                    item.prices.alliance?.demand ??
                    item.prices.neutral?.demand ??
                    null;
                  const vendorPrice =
                    !item.bkey && !item.sfx && vendors?.[item.id]?.price
                      ? effectiveVendorCost(vendors[item.id].price, honoredDiscount)
                      : null;
                  const bwMeta = bwMetaMap?.get(item.id) ?? null;
                  const cheaperOnBw = hordeFloor !== null && bwFloor !== null && bwFloor < hordeFloor;
                  const higherOnBw =
                    hordeFloor !== null &&
                    bwFloor !== null &&
                    Math.floor(bwFloor * 0.85) > Math.floor(hordeFloor * 0.95) &&
                    (!bwMeta || bwMeta.hasRealBuyers);

                  return (
                    <Fragment key={item.key}>
                      <tr
                        onClick={() => setExpandedKey(open ? null : item.key)}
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
                              <div className={`font-ui text-[13px] font-semibold truncate ${rarityTextClass(item.quality)}`}>
                                {item.name}
                              </div>
                              <div className="text-[11px] text-[#978a73]">
                                #{item.id} <span className="fv-sep" /> {item.category}
                                {(item.bkey || item.sfx) && (
                                  <>
                                    <span className="fv-sep" /> variant {item.sfx || item.bkey}
                                  </>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-2 px-3 text-right align-middle whitespace-nowrap">
                          <Money value={hordeFloor} size="sm" />
                          {item.prices.horde?.qty ? (
                            <div className="text-[10px] text-[#6e6354] tabular">{item.prices.horde.qty} listed</div>
                          ) : null}
                        </td>
                        <td className="py-2 px-3 text-right align-middle whitespace-nowrap" title={bwMeta?.reason}>
                          {bwFloor !== null ? (
                            <>
                              <Money
                                value={bwFloor}
                                size="sm"
                                tone={
                                  cheaperOnBw || higherOnBw
                                    ? "positive"
                                    : bwMeta && (bwMeta.overpricedVsAlliance || bwMeta.isBwSpikeWall || bwMeta.tier === "dead")
                                      ? "muted"
                                      : "gold"
                                }
                              />
                              <div className="text-[10px] tabular mt-0.5 flex items-center justify-end gap-1.5">
                                {item.prices.neutral?.qty ? (
                                  <span className="text-[#6e6354]">{item.prices.neutral.qty.toLocaleString()} ah</span>
                                ) : null}
                                {cheaperOnBw ? (
                                  <span className="font-medium text-[#7fd693]">cheaper</span>
                                ) : bwMeta && (bwMeta.overpricedVsAlliance || bwMeta.isBwSpikeWall || bwMeta.tier === "dead") ? (
                                  <span className="font-medium text-[#d99789]">{bwMeta.shortTag}</span>
                                ) : higherOnBw ? (
                                  <span className="font-medium text-[#7fd693]">{bwMeta?.shortTag ?? "higher"}</span>
                                ) : bwMeta ? (
                                  <span className={bwMeta.hasRealBuyers ? "text-[#7fd693]" : "text-[#a89572]"}>
                                    {bwMeta.shortTag}
                                  </span>
                                ) : null}
                              </div>
                            </>
                          ) : (
                            <span className="text-xs text-[#6e6354]">—</span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-right align-middle whitespace-nowrap">
                          <Money value={allyFloor} size="sm" tone="muted" />
                        </td>
                        {hasLocalScan && (
                          <td className="py-2 px-3 text-right align-middle whitespace-nowrap">
                            <Money value={item.local?.price} size="sm" />
                            {item.local && (
                              <div className="text-[10px] text-[#6e6354]">
                                {localObservationDate(item.local.day).toLocaleDateString()}
                              </div>
                            )}
                          </td>
                        )}
                        <td className="py-2 px-3 text-right align-middle text-xs font-medium text-[#cdbfa7] tabular whitespace-nowrap">
                          <div>
                            {demand && demand > 0 ? `≈${demand.toLocaleString("en-US", { maximumFractionDigits: 1 })}/d` : "—"}
                          </div>
                          {bwMeta && (
                            <div
                              title={bwMeta.reason}
                              className={`text-[10px] font-medium mt-0.5 ${
                                bwMeta.sellTone === "fast" || bwMeta.sellTone === "steady"
                                  ? "text-[#7fd693]"
                                  : bwMeta.sellTone === "slow"
                                    ? "text-[#e5be67]"
                                    : bwMeta.sellTone === "dead"
                                      ? "text-[#d99789]"
                                      : "text-[#6e6354]"
                              }`}
                            >
                              {bwMeta.sellLabel}
                            </div>
                          )}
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
                          <td colSpan={colSpan} className="p-0">
                            <div className="fv-det px-4 py-3.5 space-y-3 text-xs">
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                <div className="px-3 py-2 rounded-[6px] bg-[#0d0b09] border border-[rgba(214,177,120,0.16)] flex items-center justify-between gap-2">
                                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#f07a62]">
                                    <span className="w-1.5 h-1.5 rounded-full bg-[#f07a62]" />
                                    Horde AH
                                  </span>
                                  {hordeFloor !== null ? <Money value={hordeFloor} size="sm" /> : <span className="text-[#6e6354]">Unlisted</span>}
                                </div>
                                <div className="px-3 py-2 rounded-[6px] bg-[#0d0b09] border border-[rgba(214,177,120,0.16)] flex items-center justify-between gap-2">
                                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#e5be67]">
                                    <span className="w-1.5 h-1.5 rounded-full bg-[#e5be67]" />
                                    Blackwater
                                  </span>
                                  {bwFloor !== null ? <Money value={bwFloor} size="sm" tone="gold" /> : <span className="text-[#6e6354]">Unlisted</span>}
                                </div>
                                <div className="px-3 py-2 rounded-[6px] bg-[#0d0b09] border border-[rgba(214,177,120,0.16)] flex items-center justify-between gap-2">
                                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#6ba5ec]">
                                    <span className="w-1.5 h-1.5 rounded-full bg-[#6ba5ec]" />
                                    Alliance AH
                                  </span>
                                  {allyFloor !== null ? <Money value={allyFloor} size="sm" tone="muted" /> : <span className="text-[#6e6354]">Unlisted</span>}
                                </div>
                              </div>

                              <PriceHistoryChart
                                itemId={item.id}
                                houseId={hordeHouseId}
                                summary={historyMap?.get(item.id)}
                                currentFloor={hordeFloor}
                                bwHouseId={bwHouseId}
                                bwSummary={bwHistoryMap?.get(item.id)}
                                currentBwFloor={bwFloor}
                              />

                              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                                <div className="space-y-1">
                                  {vendorPrice !== null && (
                                    <div className="flex items-center gap-2">
                                      <span className="text-[#978a73]">Vendor cost:</span>
                                      <Money value={vendorPrice} size="sm" />
                                    </div>
                                  )}
                                  <VendorBadge item={item} vendors={vendors} />
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <CopyButton text={item.name} label="Copy name" size="sm" className="rounded-[6px]!" />
                                  <a
                                    href={`https://umbralmarket.com/forever/item/${item.id}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="fv-btn-ghost h-8 px-2.5 rounded-[6px] text-xs font-medium inline-flex items-center gap-1"
                                  >
                                    Umbral <ExternalLink className="w-3 h-3" />
                                  </a>
                                  <a
                                    href={`https://www.wowhead.com/forever/item=${item.id}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="fv-btn-ghost h-8 px-2.5 rounded-[6px] text-xs font-medium inline-flex items-center gap-1"
                                  >
                                    Wowhead <ExternalLink className="w-3 h-3" />
                                  </a>
                                  <button
                                    type="button"
                                    onClick={() => onToggleWatchlist(item.id)}
                                    className={`h-8 px-2.5 rounded-[6px] text-xs font-medium inline-flex items-center gap-1 cursor-pointer ${
                                      watchlistSet.has(item.id) ? "fv-pill-active" : "fv-btn-ghost"
                                    }`}
                                  >
                                    <Star className={`w-3.5 h-3.5 ${watchlistSet.has(item.id) ? "fill-[#e5be67]" : ""}`} />
                                    {watchlistSet.has(item.id) ? "Watched" : "Watch"}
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

        {matches.length > limit && (
          <div className="flex items-center justify-between px-4 py-2.5 border-t border-[rgba(214,177,120,0.10)] text-xs text-[#978a73]">
            <span>Showing {visible.length} of {matches.length} matches</span>
            <button
              type="button"
              onClick={() => setLimit(l => l + 50)}
              className="fv-btn-ghost h-8 px-3 rounded-[6px] text-xs font-medium cursor-pointer"
            >
              Show 50 more
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
