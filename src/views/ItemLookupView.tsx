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
import { DESK_ICONS, HOUSE_ICONS, WowIcon } from "../components/WowIcon.tsx";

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
    <div className="space-y-4">
      <DeskHero
        icon={DESK_ICONS.lookup}
        eyebrow="FULL ITEM CATALOG"
        eyebrowRight="EU PVP · HORDE + BLACKWATER"
        title="Item lookup"
        description={`Search ${items.length.toLocaleString()} indexed WoW Forever items and auction variants by name, multiple keywords, or ID. Compare Horde AH, Blackwater (BW), Alliance AH, vendor cost, and 30d history side by side.`}
        accentRgba="rgba(95,185,238,0.11)"
      >
        <div className="flex flex-wrap items-center gap-2.5 mt-4">
          <div className="fv-inset rounded-[8px] flex items-center gap-2.5 px-3.5 h-10 flex-1 min-w-[240px]">
            <Search className="w-4 h-4 text-[#c9a36b] shrink-0" />
            <input
              type="search"
              value={query}
              onChange={e => {
                onQueryChange(e.target.value);
                setLimit(50);
              }}
              placeholder="Search e.g. Mooncloth, Portals Deck, Thorium Widget, 14342…"
              className="w-full bg-transparent text-sm text-[#f1efe9] placeholder:text-[#667080] focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() => setListedOnly(v => !v)}
            className={`h-10 px-3 rounded-[8px] text-xs font-semibold cursor-pointer ${
              listedOnly ? "fv-pill-active" : "fv-pill"
            }`}
          >
            Listed on AH only
          </button>
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-[#667080]">Try:</span>
            {["Mooncloth", "Arcane Crystal", "Portals Deck", "Thorium Widget"].map(term => (
              <button
                key={term}
                type="button"
                onClick={() => onQueryChange(term)}
                className="fv-pill h-[34px] px-3 rounded-[8px] text-xs font-semibold cursor-pointer"
              >
                {term}
              </button>
            ))}
          </div>
        </div>
      </DeskHero>

      <section className="fv-panel overflow-hidden">
        <div className="px-4 py-2.5 border-b border-[rgba(168,186,206,0.1)] flex flex-wrap items-center justify-between gap-2 text-xs text-[#909aa8]">
          <span>
            {query.trim()
              ? `${matches.length.toLocaleString()} matches for “${query.trim()}” (listed items ranked first)`
              : `Showing top ${visible.length} most-traded EU PvP items — type above to search all ${items.length.toLocaleString()} items`}
          </span>
          {query.trim() && (
            <button
              type="button"
              onClick={() => onQueryChange("")}
              className="text-[#ffdf8e] hover:underline cursor-pointer"
            >
              Clear search
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse min-w-[820px]">
            <thead>
              <tr className="fv-table-head text-[10.5px] font-bold uppercase tracking-[0.12em] text-[#909aa8]">
                <th className="py-3 pl-4 pr-3 text-left">ITEM</th>
                <th className="py-3 px-3 text-right w-[134px]">
                  <button
                    type="button"
                    onClick={() => toggleSort("horde")}
                    className={`hover:text-[#ff8f80] cursor-pointer ${sort === "horde" ? "text-[#ff8f80]" : "text-[#e0503f]"}`}
                  >
                    HORDE AH {sort === "horde" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-3 px-3 text-right w-[150px]">
                  <button
                    type="button"
                    onClick={() => toggleSort("neutral")}
                    className={`hover:text-[#ffdf8e] cursor-pointer ${sort === "neutral" ? "text-[#ffdf8e]" : "text-[#e0ad4a]"}`}
                  >
                    BLACKWATER (BW) {sort === "neutral" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-3 px-3 text-right w-[124px]">
                  <button
                    type="button"
                    onClick={() => toggleSort("alliance")}
                    className={`hover:text-[#9bc5ff] cursor-pointer ${sort === "alliance" ? "text-[#9bc5ff]" : "text-[#5a9cf0]"}`}
                  >
                    ALLIANCE AH {sort === "alliance" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                {hasLocalScan && <th className="py-3 px-3 text-right w-[118px]">AUCTIONATOR</th>}
                <th className="py-3 px-3 text-right w-[104px]">
                  <button
                    type="button"
                    onClick={() => toggleSort("demand")}
                    className={`hover:text-[#ffdf8e] cursor-pointer ${sort === "demand" ? "text-[#ffdf8e]" : ""}`}
                  >
                    SALES / D {sort === "demand" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-3 pl-1 pr-3 w-8" />
              </tr>
            </thead>
            <tbody>
              {!items.length ? (
                <tr>
                  <td colSpan={colSpan} className="py-12 px-4 text-center text-sm text-[#909aa8]">
                    Loading live EU PvP catalog from Umbral Market…
                  </td>
                </tr>
              ) : !visible.length ? (
                <tr>
                  <td colSpan={colSpan} className="py-12 px-4 text-center text-sm text-[#909aa8]">
                    No items match “{query}”. Check spelling, turn off “Listed on AH only”, or search by numeric item ID.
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
                        <td className="py-2.5 pl-4 pr-3">
                          <div
                            data-item-id={item.id}
                            data-item-name={item.name}
                            data-item-quality={item.quality}
                            data-item-icon={item.icon}
                            className="flex items-center gap-3 min-w-0"
                          >
                            <ItemIcon icon={item.icon} quality={item.quality} category={item.category} />
                            <div className="min-w-0">
                              <div className={`font-ui text-[13.5px] font-semibold truncate ${rarityTextClass(item.quality)}`}>
                                {item.name}
                              </div>
                              <div className="text-[11px] text-[#909aa8]">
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
                        <td className="py-2.5 px-3 text-right align-middle whitespace-nowrap">
                          <Money value={hordeFloor} size="sm" />
                          {item.prices.horde?.qty ? (
                            <div className="text-[10px] text-[#667080] tabular">{item.prices.horde.qty} listed</div>
                          ) : null}
                        </td>
                        <td className="py-2.5 px-3 text-right align-middle whitespace-nowrap" title={bwMeta?.reason}>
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
                                  <span className="text-[#667080]">{item.prices.neutral.qty.toLocaleString()} ah</span>
                                ) : null}
                                {cheaperOnBw ? (
                                  <span className="font-semibold text-[#8fd494]">cheaper</span>
                                ) : bwMeta && (bwMeta.overpricedVsAlliance || bwMeta.isBwSpikeWall || bwMeta.tier === "dead") ? (
                                  <span className="font-semibold text-[#d99789]">{bwMeta.shortTag}</span>
                                ) : higherOnBw ? (
                                  <span className="font-semibold text-[#8fd494]">{bwMeta?.shortTag ?? "higher"}</span>
                                ) : bwMeta ? (
                                  <span className={bwMeta.hasRealBuyers ? "text-[#8fd494]" : "text-[#a89572]"}>
                                    {bwMeta.shortTag}
                                  </span>
                                ) : null}
                              </div>
                            </>
                          ) : (
                            <span className="text-xs text-[#667080]">—</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right align-middle whitespace-nowrap">
                          <Money value={allyFloor} size="sm" tone="muted" />
                        </td>
                        {hasLocalScan && (
                          <td className="py-2.5 px-3 text-right align-middle whitespace-nowrap">
                            <Money value={item.local?.price} size="sm" />
                            {item.local && (
                              <div className="text-[10px] text-[#667080]">
                                {localObservationDate(item.local.day).toLocaleDateString()}
                              </div>
                            )}
                          </td>
                        )}
                        <td className="py-2.5 px-3 text-right align-middle text-xs font-semibold text-[#c5cbd6] tabular whitespace-nowrap">
                          <div>
                            {demand && demand > 0 ? `≈${demand.toLocaleString("en-US", { maximumFractionDigits: 1 })}/d` : "—"}
                          </div>
                          {bwMeta && (
                            <div
                              title={bwMeta.reason}
                              className={`text-[10px] font-semibold mt-0.5 ${
                                bwMeta.sellTone === "fast" || bwMeta.sellTone === "steady"
                                  ? "text-[#8fd494]"
                                  : bwMeta.sellTone === "slow"
                                    ? "text-[#d9b066]"
                                    : bwMeta.sellTone === "dead"
                                      ? "text-[#d99789]"
                                      : "text-[#5f6978]"
                              }`}
                            >
                              {bwMeta.sellLabel}
                            </div>
                          )}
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
                          <td colSpan={colSpan} className="p-0">
                            <div className="fv-det px-5 py-4 space-y-3 text-xs">
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                <div className="px-3 py-2 rounded-[7px] bg-[#0c0f14] border border-[rgba(224,80,63,0.25)] flex items-center justify-between gap-2">
                                  <span className="inline-flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-[#e0503f]">
                                    <WowIcon icon={HOUSE_ICONS.horde} size={16} ring="horde" />
                                    Horde AH
                                  </span>
                                  {hordeFloor !== null ? <Money value={hordeFloor} size="sm" /> : <span className="text-[#667080]">Not listed</span>}
                                </div>
                                <div className="px-3 py-2 rounded-[7px] bg-[#0c0f14] border border-[rgba(224,173,74,0.26)] flex items-center justify-between gap-2">
                                  <span className="inline-flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-[#e0ad4a]">
                                    <WowIcon icon={HOUSE_ICONS.neutral} size={16} ring="neutral" />
                                    Blackwater (BW)
                                  </span>
                                  {bwFloor !== null ? <Money value={bwFloor} size="sm" tone="gold" /> : <span className="text-[#667080]">Not listed</span>}
                                </div>
                                <div className="px-3 py-2 rounded-[7px] bg-[#0c0f14] border border-[rgba(79,147,234,0.22)] flex items-center justify-between gap-2">
                                  <span className="inline-flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-[#7ab3f8]">
                                    <WowIcon icon={HOUSE_ICONS.alliance} size={16} ring="alliance" />
                                    Alliance AH
                                  </span>
                                  {allyFloor !== null ? <Money value={allyFloor} size="sm" tone="muted" /> : <span className="text-[#667080]">Not listed</span>}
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

                              <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
                                <div className="space-y-1.5">
                                  {vendorPrice !== null && (
                                    <div className="flex items-center gap-2">
                                      <span className="text-[#909aa8]">Vendor buy cost:</span>
                                      <Money value={vendorPrice} size="sm" />
                                    </div>
                                  )}
                                  <VendorBadge item={item} vendors={vendors} />
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <CopyButton text={item.name} label="Copy name" size="sm" />
                                  <a
                                    href={`https://umbralmarket.com/forever/item/${item.id}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="fv-btn-ghost px-2.5 py-1.5 rounded-[6px] font-semibold inline-flex items-center gap-1"
                                  >
                                    Umbral <ExternalLink className="w-3 h-3" />
                                  </a>
                                  <a
                                    href={`https://www.wowhead.com/forever/item=${item.id}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="fv-btn-ghost px-2.5 py-1.5 rounded-[6px] font-semibold inline-flex items-center gap-1"
                                  >
                                    Wowhead <ExternalLink className="w-3 h-3" />
                                  </a>
                                  <button
                                    type="button"
                                    onClick={() => onToggleWatchlist(item.id)}
                                    className={`px-2.5 py-1.5 rounded-[6px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                                      watchlistSet.has(item.id) ? "fv-pill-active" : "fv-btn-ghost"
                                    }`}
                                  >
                                    <Star className={`w-3.5 h-3.5 ${watchlistSet.has(item.id) ? "fill-[#f3c95f]" : ""}`} />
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
          <div className="flex items-center justify-between px-4 py-3 border-t border-[rgba(168,186,206,0.12)] text-xs text-[#909aa8]">
            <span>Showing {visible.length} of {matches.length} matches</span>
            <button
              type="button"
              onClick={() => setLimit(l => l + 50)}
              className="fv-btn-ghost px-3 py-1.5 rounded-[7px] text-xs font-semibold cursor-pointer"
            >
              Show 50 more
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
