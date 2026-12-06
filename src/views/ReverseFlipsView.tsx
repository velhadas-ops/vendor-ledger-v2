import { Fragment, useDeferredValue, useMemo, useState } from "react";
import { ChevronDown, Download, ExternalLink, EyeOff, RotateCcw, Search, Star } from "lucide-react";
import { buildAuctionatorSearchList, downloadCsv } from "../domain/csv.ts";
import { roiPercent } from "../domain/money.ts";
import { filterReverseOpportunities } from "../domain/opportunities.ts";
import type { ReverseOpportunityItem } from "../domain/types.ts";
import { useSessionState } from "../hooks/useSessionState.ts";
import { CopyButton } from "../components/CopyButton.tsx";
import { ItemIcon, rarityTextClass } from "../components/ItemIcon.tsx";
import { Money } from "../components/Money.tsx";
import { CATEGORY_ICONS, WowIcon } from "../components/WowIcon.tsx";

interface ReverseFlipsViewProps {
  items: ReverseOpportunityItem[];
  watchlistSet: ReadonlySet<number>;
  ignoredSet: ReadonlySet<number>;
  onToggleWatchlist: (id: number) => void;
  onToggleIgnored: (id: number) => void;
}

type SortKey = "profit" | "totalProfit" | "roi" | "ah" | "sell" | "name";

export function ReverseFlipsView({
  items,
  watchlistSet,
  ignoredSet,
  onToggleWatchlist,
  onToggleIgnored
}: ReverseFlipsViewProps) {
  const [category, setCategory] = useSessionState("reverse:category", "all");
  const [query, setQuery] = useSessionState("reverse:query", "");
  const deferredQuery = useDeferredValue(query);
  const [minProfit, setMinProfit] = useSessionState("reverse:minProfit", "1");
  const [minRoi, setMinRoi] = useSessionState("reverse:minRoi", "0");
  const [maxCost, setMaxCost] = useSessionState("reverse:maxCost", "");
  const [sort, setSort] = useSessionState<SortKey>("reverse:sort", "profit");
  const [direction, setDirection] = useSessionState<"asc" | "desc">("reverse:dir", "desc");
  const [limit, setLimit] = useState(50);
  const [expandedId, setExpandedId] = useState<number | null>(null);

  const filtered = useMemo(
    () =>
      filterReverseOpportunities(items, {
        query: deferredQuery,
        category,
        minProfit,
        minRoi,
        maxCost,
        sort,
        direction,
        ignoredIds: ignoredSet
      }),
    [items, deferredQuery, category, minProfit, minRoi, maxCost, sort, direction, ignoredSet]
  );

  const toggleSort = (col: SortKey) => {
    if (sort === col) setDirection(d => (d === "asc" ? "desc" : "asc"));
    else {
      setSort(col);
      setDirection(["name", "ah"].includes(col) ? "asc" : "desc");
    }
  };

  const reset = () => {
    setCategory("all");
    setQuery("");
    setMinProfit("1");
    setMinRoi("0");
    setMaxCost("");
    setSort("profit");
    setDirection("desc");
    setLimit(50);
  };

  const totalPool = filtered.reduce((acc, i) => acc + i.profit, 0);
  const totalStackPool = filtered.reduce((acc, i) => acc + i.totalProfit, 0);
  const visible = filtered.slice(0, limit);
  const snipeShoppingList = useMemo(
    () =>
      buildAuctionatorSearchList(
        "AH to Vendor Snipes",
        filtered.slice(0, 25).map(i => i.name)
      ),
    [filtered]
  );

  return (
    <div className="space-y-4">
      <section className="fv-panel p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="text-[10.5px] font-bold tracking-[0.18em] uppercase text-[#c9a36b]">
              INSTANT VENDOR SELLBACK <span className="fv-sep" /> EU PVP HORDE
            </div>
            <h1 className="font-display text-[26px] sm:text-[30px] font-bold tracking-[-0.03em] text-[#f3f1eb] leading-tight mt-1">
              AH to vendor
            </h1>
            <p className="text-[13.5px] text-[#909aa8] mt-1 max-w-2xl">
              Horde AH listings priced below their verified WoW Forever client vendor sellback price. Zero AH cut — instant risk-free copper once verified in game.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {filtered.length > 0 && (
              <CopyButton text={snipeShoppingList} label="Copy top 25 for Auctionator" size="sm" />
            )}
            <button
              type="button"
              disabled={!filtered.length}
              onClick={() =>
                downloadCsv(
                  "vendor-ledger-ah-to-vendor.csv",
                  ["item_id", "item", "class", "ah_buyout_copper", "vendor_sell_copper", "profit_unit_copper", "qty", "roi_pct"],
                  filtered.map(i => [i.id, i.name, i.itemClass, i.ah, i.sell, i.profit, i.qty, Math.round(i.roi * 100)])
                )
              }
              className="fv-btn-ghost px-3 py-1.5 rounded-[8px] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
          </div>
        </div>

        <div className="fv-stat-strip grid-cols-2 lg:grid-cols-4 mt-5">
          <div className="fv-stat-cell px-4 py-3">
            <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#909aa8]">REVERSE FLIPS</div>
            <div className="text-[21px] font-bold text-[#8fd494] mt-0.5 tabular">{filtered.length.toLocaleString()}</div>
            <div className="text-[11px] text-[#667080]">{items.length.toLocaleString()} total below sellback</div>
          </div>
          <div className="fv-stat-cell px-4 py-3">
            <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#909aa8]">BEST SINGLE UNIT</div>
            <div className="mt-1">
              {filtered[0] ? <Money value={filtered[0].profit} sign="+" tone="positive" /> : <span className="text-[#667080]">—</span>}
            </div>
            <div className="text-[11px] text-[#c5cbd6] truncate">{filtered[0]?.name || "None found"}</div>
          </div>
          <div className="fv-stat-cell px-4 py-3">
            <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#909aa8]">TOTAL POOL</div>
            <div className="mt-1"><Money value={totalStackPool || null} tone="gold" /></div>
            <div className="text-[11px] text-[#667080]">
              1-unit sum: <Money value={totalPool || null} size="sm" tone="muted" />
            </div>
          </div>
          <div className="fv-stat-cell px-4 py-3">
            <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#909aa8]">VENDOR CUT</div>
            <div className="text-[21px] font-bold text-[#ffdf8e] mt-0.5 tabular">0%</div>
            <div className="text-[11px] text-[#667080]">Instant vendor sale</div>
          </div>
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-1.5">
        {[
          ["all", "All"],
          ["gear", "Gear"],
          ["materials", "Materials"],
          ["recipes", "Recipes"],
          ["consumables", "Consumables"],
          ["other", "Other"]
        ].map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setCategory(key)}
            className={`h-[36px] pl-2 pr-3 rounded-[8px] inline-flex items-center gap-2 font-ui text-[12.5px] font-semibold cursor-pointer ${
              category === key ? "fv-pill-active" : "fv-pill"
            }`}
          >
            <WowIcon icon={CATEGORY_ICONS[key]} size={20} ring={category === key ? "gold" : "bronze"} />
            <span>{label}</span>
          </button>
        ))}
      </div>

      <section className="fv-panel overflow-hidden">
        <div className="p-3.5 sm:p-4 border-b border-[rgba(168,186,206,0.12)] flex flex-wrap items-center gap-2.5 text-xs text-[#909aa8]">
          <div className="fv-inset rounded-[8px] flex items-center gap-2 px-3 h-9 flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-[#909aa8] shrink-0" />
            <input
              type="search"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Search reverse flips by name or ID…"
              className="w-full bg-transparent text-[13px] text-[#f1efe9] placeholder:text-[#667080] focus:outline-none"
            />
          </div>
          <label className="inline-flex items-center gap-1.5">
            <span>Min profit (copper)</span>
            <input
              type="number"
              min={1}
              step="1"
              value={minProfit}
              onChange={e => setMinProfit(e.target.value)}
              className="fv-inset w-20 h-8 px-2 rounded-[6px] text-[#f1efe9] tabular focus:outline-none"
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
              className="fv-inset w-16 h-8 px-2 rounded-[6px] text-[#f1efe9] tabular focus:outline-none"
            />
          </label>
          <label className="inline-flex items-center gap-1.5">
            <span>Max AH cost (g)</span>
            <input
              type="number"
              min={0}
              step="0.05"
              value={maxCost}
              onChange={e => setMaxCost(e.target.value)}
              placeholder="Any"
              className="fv-inset w-18 h-8 px-2 rounded-[6px] text-[#f1efe9] tabular focus:outline-none"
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
          <table className="w-full border-collapse min-w-[740px]">
            <thead>
              <tr className="fv-table-head text-[10.5px] font-bold uppercase tracking-[0.12em] text-[#909aa8]">
                <th className="py-3 pl-4 pr-3 text-left">
                  <button type="button" onClick={() => toggleSort("name")} className="hover:text-[#ffdf8e] cursor-pointer">
                    ITEM {sort === "name" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-3 px-3 text-right w-[130px]">
                  <button type="button" onClick={() => toggleSort("ah")} className="hover:text-[#ffdf8e] cursor-pointer">
                    AH BUYOUT {sort === "ah" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-3 px-3 text-right w-[130px]">
                  <button type="button" onClick={() => toggleSort("sell")} className="hover:text-[#ffdf8e] cursor-pointer">
                    VENDOR PAYS {sort === "sell" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-3 px-3 text-right w-[135px]">
                  <button type="button" onClick={() => toggleSort("profit")} className="hover:text-[#ffdf8e] cursor-pointer">
                    PROFIT / UNIT {sort === "profit" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th
                  className="py-3 px-3 text-right w-[145px]"
                  title="Upper bound if all listed units were priced at the lowest floor — verify stack price in game"
                >
                  <button type="button" onClick={() => toggleSort("totalProfit")} className="hover:text-[#ffdf8e] cursor-pointer">
                    UP TO (FLOOR) {sort === "totalProfit" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-3 px-3 text-right w-[90px]">
                  <button type="button" onClick={() => toggleSort("roi")} className="hover:text-[#ffdf8e] cursor-pointer">
                    ROI {sort === "roi" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-3 pl-1 pr-3 w-8" />
              </tr>
            </thead>
            <tbody>
              {!visible.length ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-sm text-[#909aa8]">
                    No Horde AH listings are below verified vendor sellback values in this scan.
                  </td>
                </tr>
              ) : (
                visible.map(item => {
                  const open = expandedId === item.id;
                  return (
                    <Fragment key={item.id}>
                      <tr
                        onClick={() => setExpandedId(open ? null : item.id)}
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
                              <div className={`font-ui text-[13.5px] font-semibold leading-snug truncate ${rarityTextClass(item.quality)}`}>
                                {item.name}
                              </div>
                              <div className="text-[11px] text-[#909aa8]">
                                #{item.id} <span className="fv-sep" /> {item.itemClass} <span className="fv-sep" />{" "}
                                {item.qty.toLocaleString()} listed
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right align-middle"><Money value={item.ah} /></td>
                        <td className="py-2.5 px-3 text-right align-middle"><Money value={item.sell} /></td>
                        <td className="py-2.5 px-3 text-right align-middle">
                          <Money value={item.profit} sign="+" tone="positive" />
                        </td>
                        <td className="py-2.5 px-3 text-right align-middle">
                          <Money value={item.totalProfit} tone="gold" size="sm" />
                          <div className="text-[10.5px] text-[#667080] tabular">up to {item.qty}×</div>
                        </td>
                        <td className="py-2.5 px-3 text-right align-middle text-xs font-bold text-[#8fd494] tabular">
                          +{roiPercent(item.roi)}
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
                              <p className="text-[#c5cbd6] max-w-xl">
                                Verify the cheapest listing’s exact stack size and buyout in game — the AH feed reports the lowest per-unit floor, not every listing’s price.
                              </p>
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
                                  Watch
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onToggleIgnored(item.id)}
                                  className="fv-btn-ghost px-2.5 py-1.5 rounded-[6px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <EyeOff className="w-3.5 h-3.5" />
                                  Hide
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

        <div className="flex items-center justify-between px-4 py-3 border-t border-[rgba(168,186,206,0.12)] text-xs text-[#909aa8]">
          <span>Showing {visible.length} of {filtered.length} reverse flips</span>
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
