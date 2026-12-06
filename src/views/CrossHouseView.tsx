import { Fragment, useDeferredValue, useMemo, useState } from "react";
import { ArrowRight, ChevronDown, Download, ExternalLink, EyeOff, RotateCcw, Search, Star } from "lucide-react";
import { CROSS_HOUSES, filterCrossHouseDeals } from "../domain/crossHouse.ts";
import { downloadCsv } from "../domain/csv.ts";
import { roiPercent } from "../domain/money.ts";
import type { CrossHouseDeal, HouseKey, HouseScans } from "../domain/types.ts";
import { ItemIcon, rarityTextClass } from "../components/ItemIcon.tsx";
import { Money } from "../components/Money.tsx";
import { StockSpeed } from "../components/StockSpeed.tsx";
import { HOUSE_ICONS, WowIcon } from "../components/WowIcon.tsx";

interface CrossHouseViewProps {
  deals: CrossHouseDeal[];
  houseScans: HouseScans | null;
  loading: boolean;
  error: string;
  watchlistSet: ReadonlySet<number>;
  ignoredSet: ReadonlySet<number>;
  onToggleWatchlist: (id: number) => void;
  onToggleIgnored: (id: number) => void;
}

type SortKey = "profit" | "roi" | "demand" | "stockDays" | "name" | "horde" | "alliance" | "neutral";

const HOUSE_COLORS: Record<HouseKey, string> = {
  horde: "text-[#e0503f]",
  alliance: "text-[#4f93ea]",
  neutral: "text-[#e0ad4a]"
};

export function CrossHouseView({
  deals,
  houseScans,
  loading,
  error,
  watchlistSet,
  ignoredSet,
  onToggleWatchlist,
  onToggleIgnored
}: CrossHouseViewProps) {
  const [route, setRoute] = useState("horde");
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const [minProfit, setMinProfit] = useState("1");
  const [minRoi, setMinRoi] = useState("5");
  const [minDaily, setMinDaily] = useState("10");
  const [maxStockDays, setMaxStockDays] = useState("3");
  const [sort, setSort] = useState<SortKey>("profit");
  const [direction, setDirection] = useState<"asc" | "desc">("desc");
  const [limit, setLimit] = useState(50);
  const [expandedKey, setExpandedKey] = useState<string | null>(null);

  const filtered = useMemo(
    () =>
      filterCrossHouseDeals(deals, {
        query: deferredQuery,
        route,
        minProfit,
        minRoi,
        minDaily,
        maxStockDays,
        sort,
        direction,
        ignoredIds: ignoredSet
      }),
    [deals, deferredQuery, route, minProfit, minRoi, minDaily, maxStockDays, sort, direction, ignoredSet]
  );

  const toggleSort = (col: SortKey) => {
    if (sort === col) setDirection(d => (d === "asc" ? "desc" : "asc"));
    else {
      setSort(col);
      setDirection(["name", "stockDays", "horde", "alliance", "neutral"].includes(col) ? "asc" : "desc");
    }
  };

  const reset = () => {
    setRoute("horde");
    setQuery("");
    setMinProfit("1");
    setMinRoi("5");
    setMinDaily("10");
    setMaxStockDays("3");
    setSort("profit");
    setDirection("desc");
    setLimit(50);
  };

  const visible = filtered.slice(0, limit);

  return (
    <div className="space-y-4">
      <section className="fv-panel p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="text-[10.5px] font-bold tracking-[0.18em] uppercase text-[#c9a36b]">
              EU PVP <span className="fv-sep" /> THREE AUCTION HOUSES
            </div>
            <h1 className="font-display text-[26px] sm:text-[30px] font-bold tracking-[-0.03em] text-[#f3f1eb] leading-tight mt-1">
              Cross-house arbitrage
            </h1>
            <p className="text-[13.5px] text-[#909aa8] mt-1 max-w-2xl">
              Compare aligned hourly snapshots across Horde, Blackwater, and Alliance on EU PvP. Applies 5% faction cut or 15% Blackwater cut.
            </p>
          </div>
          <button
            type="button"
            disabled={!filtered.length}
            onClick={() =>
              downloadCsv(
                "vendor-ledger-cross-house.csv",
                ["item_id", "item", "buy_house", "sell_house", "buy_copper", "sell_copper", "cut_pct", "profit_copper", "roi_pct", "est_sales_day"],
                filtered.map(d => [d.id, d.name, d.buyHouse, d.sellHouse, d.buy, d.resale, d.cutPercent, d.profit, Math.round(d.roi * 100), d.demand])
              )
            }
            className="fv-btn-ghost px-3 py-1.5 rounded-[8px] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>

        <div className="fv-stat-strip grid-cols-2 lg:grid-cols-4 mt-5">
          <div className="fv-stat-cell px-4 py-3">
            <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#909aa8]">MATCHING ROUTES</div>
            <div className="text-[21px] font-bold text-[#8fd494] mt-0.5 tabular">{filtered.length.toLocaleString()}</div>
            <div className="text-[11px] text-[#667080]">{deals.length.toLocaleString()} total profitable</div>
          </div>
          <div className="fv-stat-cell px-4 py-3">
            <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#909aa8]">BEST SPREAD</div>
            <div className="mt-1">
              {filtered[0] ? <Money value={filtered[0].profit} sign="+" tone="positive" /> : <span className="text-[#667080]">—</span>}
            </div>
            <div className="text-[11px] text-[#c5cbd6] truncate">{filtered[0]?.name || "Waiting for scans"}</div>
          </div>
          <div className="fv-stat-cell px-4 py-3">
            <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#909aa8]">SNAPSHOT ALIGNMENT</div>
            <div className={`text-[17px] font-bold mt-1 ${error ? "text-[#f07a62]" : houseScans ? "text-[#8fd494]" : "text-[#909aa8]"}`}>
              {error ? "Mismatch" : houseScans ? "Aligned" : loading ? "Loading…" : "Pending"}
            </div>
            <div className="text-[11px] text-[#667080]">
              {houseScans ? new Date(houseScans.horde.ts * 1000).toLocaleTimeString() : "Requires same hour"}
            </div>
          </div>
          <div className="fv-stat-cell px-4 py-3">
            <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#909aa8]">HOUSE CUTS</div>
            <div className="text-[21px] font-bold text-[#ffdf8e] mt-0.5 tabular">5% / 15%</div>
            <div className="text-[11px] text-[#667080]">Faction / Blackwater</div>
          </div>
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-1.5">
        {[
          ["horde", "Horde routes"],
          ["horde-neutral", "Horde → Blackwater"],
          ["neutral-horde", "Blackwater → Horde"],
          ["all", "All routes"],
          ["alliance-neutral", "Alliance → Blackwater"],
          ["neutral-alliance", "Blackwater → Alliance"]
        ].map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setRoute(key)}
            className={`h-[34px] px-3 rounded-[8px] font-ui text-[12.5px] font-semibold cursor-pointer ${
              route === key ? "fv-pill-active" : "fv-pill"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <section className="fv-panel overflow-hidden">
        {error && (
          <div className="px-4 py-2.5 text-xs bg-[#f07a62]/10 border-b border-[#f07a62]/25 text-[#f07a62]">
            {error}
          </div>
        )}

        <div className="p-3.5 sm:p-4 border-b border-[rgba(168,186,206,0.12)] flex flex-wrap items-center gap-2.5 text-xs text-[#909aa8]">
          <div className="fv-inset rounded-[8px] flex items-center gap-2 px-3 h-9 flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-[#909aa8] shrink-0" />
            <input
              type="search"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Search cross-house items by name or ID…"
              className="w-full bg-transparent text-[13px] text-[#f1efe9] placeholder:text-[#667080] focus:outline-none"
            />
          </div>
          <label className="inline-flex items-center gap-1.5">
            <span>Min profit (g)</span>
            <input
              type="number"
              min={0}
              step="0.25"
              value={minProfit}
              onChange={e => setMinProfit(e.target.value)}
              className="fv-inset w-18 h-8 px-2 rounded-[6px] text-[#f1efe9] tabular focus:outline-none"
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
            <span>Min sales/d</span>
            <input
              type="number"
              min={0}
              step="1"
              value={minDaily}
              onChange={e => setMinDaily(e.target.value)}
              className="fv-inset w-16 h-8 px-2 rounded-[6px] text-[#f1efe9] tabular focus:outline-none"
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
              className="fv-inset w-16 h-8 px-2 rounded-[6px] text-[#f1efe9] tabular focus:outline-none"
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
          <table className="w-full border-collapse min-w-[820px]">
            <thead>
              <tr className="fv-table-head text-[10.5px] font-bold uppercase tracking-[0.12em] text-[#909aa8]">
                <th className="py-3 pl-4 pr-3 text-left">
                  <button type="button" onClick={() => toggleSort("name")} className="hover:text-[#ffdf8e] cursor-pointer">
                    ITEM {sort === "name" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-3 px-3 text-right w-[125px]">
                  <button type="button" onClick={() => toggleSort("horde")} className="inline-flex items-center gap-1.5 hover:text-[#e0503f] cursor-pointer">
                    <WowIcon icon={HOUSE_ICONS.horde} size={15} ring="horde" />
                    <span>HORDE</span>
                  </button>
                </th>
                <th className="py-3 px-3 text-right w-[135px]">
                  <button type="button" onClick={() => toggleSort("neutral")} className="inline-flex items-center gap-1.5 hover:text-[#e0ad4a] cursor-pointer">
                    <WowIcon icon={HOUSE_ICONS.neutral} size={15} ring="neutral" />
                    <span>BLACKWATER</span>
                  </button>
                </th>
                <th className="py-3 px-3 text-right w-[125px] hidden xl:table-cell">
                  <button type="button" onClick={() => toggleSort("alliance")} className="inline-flex items-center gap-1.5 hover:text-[#4f93ea] cursor-pointer">
                    <WowIcon icon={HOUSE_ICONS.alliance} size={15} ring="alliance" />
                    <span>ALLIANCE</span>
                  </button>
                </th>
                <th className="py-3 px-3 text-left w-[155px]">ROUTE</th>
                <th className="py-3 px-3 text-right w-[135px]">
                  <button type="button" onClick={() => toggleSort("profit")} className="hover:text-[#ffdf8e] cursor-pointer">
                    PROFIT {sort === "profit" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-3 px-3 text-right w-[120px]">
                  <button type="button" onClick={() => toggleSort("demand")} className="hover:text-[#ffdf8e] cursor-pointer">
                    SELLS {sort === "demand" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-3 pl-1 pr-3 w-8" />
              </tr>
            </thead>
            <tbody>
              {loading && !deals.length ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-sm text-[#909aa8]">
                    Loading Alliance, Horde, and Blackwater snapshots…
                  </td>
                </tr>
              ) : !visible.length ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-sm text-[#909aa8]">
                    No cross-house routes match these filters.
                  </td>
                </tr>
              ) : (
                visible.map(deal => {
                  const key = `${deal.id}-${deal.buyHouse}-${deal.sellHouse}`;
                  const open = expandedKey === key;
                  return (
                    <Fragment key={key}>
                      <tr
                        onClick={() => setExpandedKey(open ? null : key)}
                        className={`fv-row cursor-pointer ${open ? "fv-row-open" : ""}`}
                      >
                        <td className="py-2.5 pl-4 pr-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <ItemIcon icon={deal.icon} quality={deal.quality} category={deal.category} />
                            <div className="min-w-0">
                              <div className={`font-ui text-[13.5px] font-semibold leading-snug truncate ${rarityTextClass(deal.quality)}`}>
                                {deal.name}
                              </div>
                              <div className="text-[11px] text-[#667080]">#{deal.id}</div>
                            </div>
                          </div>
                        </td>

                        {(["horde", "neutral", "alliance"] as HouseKey[]).map(h => (
                          <td
                            key={h}
                            className={`py-2.5 px-3 text-right align-middle ${h === "alliance" ? "hidden xl:table-cell" : ""}`}
                          >
                            <div
                              className={`inline-block px-1.5 py-0.5 rounded ${
                                h === deal.buyHouse
                                  ? "bg-[#8fd494]/10 border border-[#8fd494]/25"
                                  : h === deal.sellHouse
                                    ? "bg-[#f3c95f]/10 border border-[#f3c95f]/25"
                                    : ""
                              }`}
                            >
                              <Money value={deal.prices[h]} size="sm" />
                            </div>
                          </td>
                        ))}

                        <td className="py-2.5 px-3 align-middle">
                          <div className="inline-flex items-center gap-1.5 text-xs font-semibold">
                            <span className={HOUSE_COLORS[deal.buyHouse]}>{CROSS_HOUSES[deal.buyHouse]}</span>
                            <ArrowRight className="w-3 h-3 text-[#667080]" />
                            <span className={HOUSE_COLORS[deal.sellHouse]}>{CROSS_HOUSES[deal.sellHouse]}</span>
                          </div>
                          <div className="text-[10.5px] text-[#667080]">{deal.cutPercent}% dest. cut</div>
                        </td>

                        <td className="py-2.5 px-3 text-right align-middle">
                          <Money value={deal.profit} sign="+" tone="positive" />
                          <div className="text-[11px] font-bold text-[#7fbf84] mt-0.5 tabular">
                            +{roiPercent(deal.roi)}
                          </div>
                        </td>

                        <td className="py-2.5 px-3 text-right align-middle">
                          <StockSpeed demand={deal.demand} stockDays={deal.stockDays} stockQty={deal.stockQty} />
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
                          <td colSpan={8} className="p-0">
                            <div className="fv-det px-5 py-4 flex flex-wrap items-center justify-between gap-4 text-xs">
                              <div className="flex flex-wrap items-center gap-6">
                                <div>
                                  <div className="text-[10px] uppercase tracking-wider text-[#909aa8]">
                                    Buy ({CROSS_HOUSES[deal.buyHouse]})
                                  </div>
                                  <div className="mt-1"><Money value={deal.buy} /></div>
                                </div>
                                <div>
                                  <div className="text-[10px] uppercase tracking-wider text-[#909aa8]">
                                    Sell ({CROSS_HOUSES[deal.sellHouse]} after {deal.cutPercent}%)
                                  </div>
                                  <div className="mt-1"><Money value={deal.resaleAfterCut} /></div>
                                </div>
                                <div>
                                  <div className="text-[10px] uppercase tracking-wider text-[#8fd494]">Net / unit</div>
                                  <div className="mt-1"><Money value={deal.profit} sign="+" tone="positive" /></div>
                                </div>
                                <div>
                                  <div className="text-[10px] uppercase tracking-wider text-[#909aa8]">Dest. listed</div>
                                  <div className="mt-1 font-semibold text-[#f1efe9] tabular">
                                    {deal.stockQty.toLocaleString()} units
                                  </div>
                                </div>
                              </div>
                              <div className="flex flex-wrap items-center gap-2">
                                <a
                                  href={`https://umbralmarket.com/forever/item/${deal.id}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="fv-btn-ghost px-2.5 py-1.5 rounded-[6px] font-semibold inline-flex items-center gap-1"
                                >
                                  Umbral <ExternalLink className="w-3 h-3" />
                                </a>
                                <a
                                  href="https://bootybaybroker.com/forever/arbitrage?region=eu&realm=camwow-eu4-realm-2-pvp"
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="fv-btn-ghost px-2.5 py-1.5 rounded-[6px] font-semibold inline-flex items-center gap-1"
                                >
                                  Booty Bay Broker <ExternalLink className="w-3 h-3" />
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
            Showing {visible.length} of {filtered.length} routes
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
