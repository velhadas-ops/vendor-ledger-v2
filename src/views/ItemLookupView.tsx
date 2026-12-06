import { Fragment, useDeferredValue, useMemo, useState } from "react";
import { ChevronDown, ExternalLink, Search, Star } from "lucide-react";
import { searchItemLookup } from "../domain/lookup.ts";
import { effectiveVendorCost, localObservationDate } from "../domain/money.ts";
import type { LookupItem, VendorCatalog } from "../domain/types.ts";
import { CopyButton } from "../components/CopyButton.tsx";
import { ItemIcon, rarityTextClass } from "../components/ItemIcon.tsx";
import { Money } from "../components/Money.tsx";
import { VendorBadge } from "../components/VendorBadge.tsx";

interface ItemLookupViewProps {
  items: LookupItem[];
  vendors: VendorCatalog | null;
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
  honoredDiscount,
  query,
  onQueryChange,
  watchlistSet,
  onToggleWatchlist
}: ItemLookupViewProps) {
  const deferredQuery = useDeferredValue(query);
  const [sort, setSort] = useState<SortKey>("relevance");
  const [direction, setDirection] = useState<"asc" | "desc">("asc");
  const [limit, setLimit] = useState(50);
  const [expandedKey, setExpandedKey] = useState<string | null>(null);

  const matches = useMemo(
    () => searchItemLookup(items, deferredQuery, sort, direction),
    [items, deferredQuery, sort, direction]
  );

  const toggleSort = (col: SortKey) => {
    if (sort === col) setDirection(d => (d === "asc" ? "desc" : "asc"));
    else {
      setSort(col);
      setDirection(col === "demand" ? "desc" : "asc");
    }
  };

  const visible = matches.slice(0, limit);

  return (
    <div className="space-y-4">
      <section className="fv-panel p-5 sm:p-6">
        <div className="text-[10.5px] font-bold tracking-[0.18em] uppercase text-[#c9a36b]">
          FULL ITEM CATALOG <span className="fv-sep" /> EU PVP
        </div>
        <h1 className="font-display text-[26px] sm:text-[30px] font-bold tracking-[-0.03em] text-[#f3f1eb] leading-tight mt-1">
          Item lookup
        </h1>
        <p className="text-[13.5px] text-[#909aa8] mt-1 max-w-2xl">
          Search {items.length.toLocaleString()} indexed WoW Forever items and auction variants by name or ID. Compare Horde, Alliance, Blackwater, vendor cost, and your saved Horde Auctionator scan side by side.
        </p>

        <div className="flex flex-wrap items-center gap-3 mt-4">
          <div className="fv-inset rounded-[8px] flex items-center gap-2.5 px-3.5 h-10 flex-1 min-w-[240px]">
            <Search className="w-4 h-4 text-[#c9a36b] shrink-0" />
            <input
              type="search"
              value={query}
              onChange={e => {
                onQueryChange(e.target.value);
                setLimit(50);
              }}
              placeholder="Search e.g. Mooncloth, Arcane Crystal, 14342…"
              className="w-full bg-transparent text-sm text-[#f1efe9] placeholder:text-[#667080] focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-1.5 text-xs">
            <span className="text-[#667080]">Try:</span>
            {["Mooncloth", "Arcane Crystal", "Black Lotus", "Heavy Silk Bandage"].map(term => (
              <button
                key={term}
                type="button"
                onClick={() => onQueryChange(term)}
                className="fv-pill px-2.5 py-1.5 rounded-[7px] text-xs cursor-pointer"
              >
                {term}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="fv-panel overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse min-w-[780px]">
            <thead>
              <tr className="fv-table-head text-[10.5px] font-bold uppercase tracking-[0.12em] text-[#909aa8]">
                <th className="py-3 pl-4 pr-3 text-left">ITEM</th>
                <th className="py-3 px-3 text-right w-[130px]">
                  <button type="button" onClick={() => toggleSort("horde")} className="hover:text-[#e0503f] cursor-pointer">
                    HORDE AH {sort === "horde" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-3 px-3 text-right w-[130px]">
                  <button type="button" onClick={() => toggleSort("alliance")} className="hover:text-[#4f93ea] cursor-pointer">
                    ALLIANCE AH {sort === "alliance" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-3 px-3 text-right w-[130px]">
                  <button type="button" onClick={() => toggleSort("neutral")} className="hover:text-[#e0ad4a] cursor-pointer">
                    BLACKWATER {sort === "neutral" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-3 px-3 text-right w-[130px]">AUCTIONATOR</th>
                <th className="py-3 px-3 text-right w-[110px]">
                  <button type="button" onClick={() => toggleSort("demand")} className="hover:text-[#ffdf8e] cursor-pointer">
                    SALES / D {sort === "demand" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-3 pl-1 pr-3 w-8" />
              </tr>
            </thead>
            <tbody>
              {!query.trim() ? (
                <tr>
                  <td colSpan={7} className="py-14 text-center text-sm text-[#909aa8]">
                    Enter any item name or item ID above to compare prices across EU PvP.
                  </td>
                </tr>
              ) : !visible.length ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-sm text-[#909aa8]">
                    No items match “{query}”. Check spelling or search by numeric item ID.
                  </td>
                </tr>
              ) : (
                visible.map(item => {
                  const open = expandedKey === item.key;
                  const demand = item.prices.horde?.demand ?? item.prices.alliance?.demand ?? item.prices.neutral?.demand ?? null;
                  const vendorPrice = !item.bkey && !item.sfx && vendors?.[item.id]?.price
                    ? effectiveVendorCost(vendors[item.id].price, honoredDiscount)
                    : null;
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
                                    <span className="fv-sep" /> variant {item.bkey || "base"}/{item.sfx || "base"}
                                  </>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right"><Money value={item.prices.horde?.floor} /></td>
                        <td className="py-2.5 px-3 text-right"><Money value={item.prices.alliance?.floor} tone="muted" /></td>
                        <td className="py-2.5 px-3 text-right"><Money value={item.prices.neutral?.floor} tone="muted" /></td>
                        <td className="py-2.5 px-3 text-right">
                          <Money value={item.local?.price} />
                          {item.local && (
                            <div className="text-[10.5px] text-[#667080]">
                              {localObservationDate(item.local.day).toLocaleDateString()}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right text-xs font-semibold text-[#c5cbd6] tabular">
                          {demand && demand > 0 ? `≈${demand.toLocaleString("en-US", { maximumFractionDigits: 1 })}` : "—"}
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
                            <div className="fv-det px-5 py-4 flex flex-wrap items-center justify-between gap-4 text-xs">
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
