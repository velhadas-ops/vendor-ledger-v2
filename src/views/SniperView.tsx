import { Fragment, useDeferredValue, useMemo, useState } from "react";
import {
  ChevronDown,
  Crosshair,
  Download,
  ExternalLink,
  EyeOff,
  Flame,
  RotateCcw,
  Search,
  Star,
  TrendingDown
} from "lucide-react";
import { buildAuctionatorSearchList, downloadCsv } from "../domain/csv.ts";
import {
  filterSniperDeals,
  type SniperDeal,
  type SniperFilterState
} from "../domain/sniper.ts";
import { useSessionState } from "../hooks/useSessionState.ts";
import { CopyButton } from "../components/CopyButton.tsx";
import { ItemIcon, rarityTextClass } from "../components/ItemIcon.tsx";
import { Money } from "../components/Money.tsx";
import { ProfitCell } from "../components/ProfitCell.tsx";
import { DESK_ICONS, WowIcon } from "../components/WowIcon.tsx";

interface SniperViewProps {
  deals: SniperDeal[];
  loading: boolean;
  watchlistSet: ReadonlySet<number>;
  ignoredSet: ReadonlySet<number>;
  onToggleWatchlist: (id: number) => void;
  onToggleIgnored: (id: number) => void;
}

type SortKey = NonNullable<SniperFilterState["sort"]>;
type SegmentKey = NonNullable<SniperFilterState["segment"]>;

export function SniperView({
  deals,
  loading,
  watchlistSet,
  ignoredSet,
  onToggleWatchlist,
  onToggleIgnored
}: SniperViewProps) {
  const [segment, setSegment] = useSessionState<SegmentKey>("sniper:segment", "all");
  const [query, setQuery] = useSessionState("sniper:query", "");
  const deferredQuery = useDeferredValue(query);
  const [hotOnly, setHotOnly] = useSessionState("sniper:hotOnly", true);
  const [minProfitGold, setMinProfitGold] = useSessionState("sniper:minProfit", "2");
  const [minDiscountPct, setMinDiscountPct] = useSessionState("sniper:minDiscount", "18");
  const [minSaleRatePct, setMinSaleRatePct] = useSessionState("sniper:minSaleRate", "20");
  const [maxBuyoutGold, setMaxBuyoutGold] = useSessionState("sniper:maxBuyout", "");
  const [sort, setSort] = useSessionState<SortKey>("sniper:sort", "profit");
  const [direction, setDirection] = useSessionState<"asc" | "desc">("sniper:dir", "desc");
  const [limit, setLimit] = useState(50);
  const [expandedId, setExpandedId] = useState<number | null>(null);

  const filtered = useMemo(
    () =>
      filterSniperDeals(deals, {
        query: deferredQuery,
        segment,
        hotOnly,
        minProfitGold,
        minDiscountPct,
        minSaleRatePct,
        maxBuyoutGold,
        sort,
        direction,
        ignoredIds: ignoredSet
      }),
    [
      deals,
      deferredQuery,
      segment,
      hotOnly,
      minProfitGold,
      minDiscountPct,
      minSaleRatePct,
      maxBuyoutGold,
      sort,
      direction,
      ignoredSet
    ]
  );

  const stats = useMemo(() => {
    const epics = filtered.filter(d => d.quality >= 4).length;
    const weapons = filtered.filter(d => d.category === "weapon").length;
    const avgDiscount = filtered.length
      ? Math.round(filtered.reduce((s, d) => s + d.discountPct, 0) / filtered.length)
      : 0;
    return { epics, weapons, avgDiscount, best: filtered[0] ?? null };
  }, [filtered]);

  const toggleSort = (col: SortKey) => {
    if (sort === col) setDirection(d => (d === "asc" ? "desc" : "asc"));
    else {
      setSort(col);
      setDirection(col === "floor" || col === "name" ? "asc" : "desc");
    }
  };

  const reset = () => {
    setSegment("all");
    setQuery("");
    setHotOnly(true);
    setMinProfitGold("2");
    setMinDiscountPct("18");
    setMinSaleRatePct("20");
    setMaxBuyoutGold("");
    setSort("profit");
    setDirection("desc");
    setLimit(50);
  };

  const visible = filtered.slice(0, limit);
  const shoppingString = useMemo(
    () =>
      buildAuctionatorSearchList(
        "Horde Gear Sniper",
        filtered.slice(0, 20).map(d => d.name)
      ),
    [filtered]
  );

  return (
    <div className="space-y-4">
      {/* Focused Hero */}
      <section
        className="fv-panel relative overflow-hidden p-5 sm:p-6"
        style={{
          backgroundImage:
            "radial-gradient(500px 210px at 96% 0%, rgba(198,125,247,0.13), transparent 72%), linear-gradient(180deg, #171c24 0%, #12161d 150px)"
        }}
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <WowIcon icon={DESK_ICONS.sniper} size={44} ring="gold" className="mt-0.5 rounded-[9px]!" />
            <div>
              <div className="text-[10.5px] font-bold tracking-[0.18em] uppercase text-[#c9a36b]">
                LIVE HORDE AH SNIPER <span className="fv-sep" /> BOE WEAPONS, EPICS &amp; GEAR
              </div>
              <h1 className="font-display text-[26px] sm:text-[30px] font-bold tracking-[-0.03em] text-[#f3f1eb] leading-tight mt-0.5">
                AH Sniper
              </h1>
              <p className="text-[13.5px] text-[#909aa8] mt-1 max-w-2xl">
                Catches underpriced Horde BoE weapons, epics, and steady-selling gear right now — cross-checked against 24h price crashes, Horde median, and Alliance fair value to block fake wall traps.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {filtered.length > 0 && (
              <CopyButton text={shoppingString} label="Copy top 20 for Auctionator" size="sm" />
            )}
            <button
              type="button"
              disabled={!filtered.length}
              onClick={() =>
                downloadCsv(
                  "vendor-ledger-sniper.csv",
                  [
                    "item_id",
                    "item",
                    "type",
                    "quality",
                    "ilvl",
                    "buyout_copper",
                    "fair_value_copper",
                    "est_profit_copper",
                    "discount_pct",
                    "roi_pct",
                    "change24_pct",
                    "sales_day",
                    "sale_rate_pct",
                    "reason"
                  ],
                  filtered.map(d => [
                    d.id,
                    d.name,
                    d.category,
                    d.quality,
                    d.itemLevel,
                    d.floor,
                    d.targetResale,
                    d.profit,
                    d.discountPct,
                    Math.round(d.roi * 100),
                    Math.round(d.change24),
                    d.demand,
                    Math.round(d.saleRate * 100),
                    d.reason
                  ])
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
            <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#909aa8]">LIVE SNIPES</div>
            <div className="text-[21px] font-bold text-[#8fd494] mt-0.5 tabular">{filtered.length.toLocaleString()}</div>
            <div className="text-[11px] text-[#667080]">
              {stats.epics} epics · {stats.weapons} weapons
            </div>
          </div>
          <div className="fv-stat-cell px-4 py-3">
            <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#909aa8]">TOP SNIPE PROFIT</div>
            <div className="mt-1">
              {stats.best ? <Money value={stats.best.profit} sign="+" tone="positive" /> : <span className="text-[#667080]">—</span>}
            </div>
            <div className="text-[11px] text-[#c5cbd6] truncate">{stats.best?.name || "Scanning live listings"}</div>
          </div>
          <div className="fv-stat-cell px-4 py-3">
            <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#909aa8]">AVG DISCOUNT</div>
            <div className="text-[21px] font-bold text-[#ffdf8e] mt-0.5 tabular">
              {stats.avgDiscount > 0 ? `−${stats.avgDiscount}%` : "—"}
            </div>
            <div className="text-[11px] text-[#667080]">Below conservative fair value</div>
          </div>
          <div className="fv-stat-cell px-4 py-3">
            <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#909aa8]">ANTI-TRAP GUARD</div>
            <div className="text-[16px] font-bold text-[#c67df7] mt-1">Alliance-capped</div>
            <div className="text-[11px] text-[#667080]">≥2 listings · 5% Horde cut</div>
          </div>
        </div>
      </section>

      {/* Segment & Confidence Pills */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ["all", "All gear"],
              ["epic", "Epics"],
              ["weapon", "Weapons"],
              ["armor", "Armor"],
              ["rare", "Rares (Blue)"]
            ] as [SegmentKey, string][]
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setSegment(key)}
              className={`h-[34px] px-3 rounded-[8px] font-ui text-[12.5px] font-semibold cursor-pointer ${
                segment === key ? "fv-pill-active" : "fv-pill"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setHotOnly(v => !v)}
          title="Only show confirmed snipes (active wall undercut, ≥18% 24h price crash, or well below Alliance AH)."
          className={`h-[34px] px-3 rounded-[8px] font-ui text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer border transition-colors ${
            hotOnly
              ? "bg-[#8fd494]/14 text-[#9ee0ad] border-[#8fd494]/40"
              : "fv-pill text-[#909aa8]"
          }`}
        >
          <Flame className="w-3.5 h-3.5" />
          <span>Hot snipes only</span>
        </button>
      </div>

      {/* Filter Bar & Sniper Table */}
      <section className="fv-panel overflow-hidden">
        <div className="p-3.5 sm:p-4 border-b border-[rgba(168,186,206,0.12)] flex flex-wrap items-center gap-2.5 text-xs text-[#909aa8]">
          <div className="fv-inset rounded-[8px] flex items-center gap-2 px-3 h-9 flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-[#909aa8] shrink-0" />
            <input
              type="search"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Search weapons, epics, armor by name or ID…"
              className="w-full bg-transparent text-[13px] text-[#f1efe9] placeholder:text-[#667080] focus:outline-none"
            />
          </div>
          <label className="inline-flex items-center gap-1.5">
            <span>Min profit (g)</span>
            <input
              type="number"
              min={1}
              step="1"
              value={minProfitGold}
              onChange={e => setMinProfitGold(e.target.value)}
              className="fv-inset w-16 h-8 px-2 rounded-[6px] text-[#f1efe9] tabular focus:outline-none"
            />
          </label>
          <label className="inline-flex items-center gap-1.5">
            <span>Min discount %</span>
            <input
              type="number"
              min={0}
              step="5"
              value={minDiscountPct}
              onChange={e => setMinDiscountPct(e.target.value)}
              className="fv-inset w-16 h-8 px-2 rounded-[6px] text-[#f1efe9] tabular focus:outline-none"
            />
          </label>
          <label className="inline-flex items-center gap-1.5">
            <span>Min sell %</span>
            <input
              type="number"
              min={0}
              step="5"
              value={minSaleRatePct}
              onChange={e => setMinSaleRatePct(e.target.value)}
              className="fv-inset w-16 h-8 px-2 rounded-[6px] text-[#f1efe9] tabular focus:outline-none"
            />
          </label>
          <label className="inline-flex items-center gap-1.5">
            <span>Max buyout (g)</span>
            <input
              type="number"
              min={0}
              step="10"
              value={maxBuyoutGold}
              onChange={e => setMaxBuyoutGold(e.target.value)}
              placeholder="Any"
              className="fv-inset w-20 h-8 px-2 rounded-[6px] text-[#f1efe9] placeholder:text-[#667080] tabular focus:outline-none"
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
          <table className="w-full border-collapse min-w-[880px]">
            <thead>
              <tr className="fv-table-head text-[10.5px] font-bold uppercase tracking-[0.12em] text-[#909aa8]">
                <th className="py-3 pl-4 pr-2 text-left">
                  <button type="button" onClick={() => toggleSort("name")} className="hover:text-[#ffdf8e] cursor-pointer">
                    ITEM {sort === "name" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-3 px-2.5 text-right w-[124px]">
                  <button type="button" onClick={() => toggleSort("floor")} className="hover:text-[#ffdf8e] cursor-pointer">
                    BUY NOW {sort === "floor" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-3 px-2.5 text-right w-[124px]">FAIR VALUE</th>
                <th className="py-3 px-2.5 text-left w-[210px]">
                  <button type="button" onClick={() => toggleSort("discountPct")} className="hover:text-[#ffdf8e] cursor-pointer">
                    SNIPE SIGNAL {sort === "discountPct" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-3 px-2.5 text-right w-[136px]">
                  <button type="button" onClick={() => toggleSort("profit")} className="hover:text-[#ffdf8e] cursor-pointer">
                    EST. PROFIT {sort === "profit" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-3 px-2.5 text-right w-[112px]">
                  <button type="button" onClick={() => toggleSort("demand")} className="hover:text-[#ffdf8e] cursor-pointer">
                    LIQUIDITY {sort === "demand" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-3 pl-1 pr-3 w-7" />
              </tr>
            </thead>
            <tbody>
              {loading && !deals.length ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-sm text-[#909aa8]">
                    Scanning live EU PvP Horde weapons, epics, and gear…
                  </td>
                </tr>
              ) : !visible.length ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-sm text-[#909aa8]">
                    No gear snipes match these filters. Try clearing Max buyout or toggling off Hot snipes only.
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
                        <td className="py-2.5 pl-4 pr-2 max-w-[270px]">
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
                              <div className="text-[11px] text-[#667080]">
                                {deal.category === "weapon" ? "Weapon" : "Armor"}
                                {deal.itemLevel > 0 && ` · iLvl ${deal.itemLevel}`}
                                {` · #${deal.id}`}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="py-2.5 px-2.5 text-right align-middle whitespace-nowrap">
                          <Money value={deal.floor} size="sm" />
                          {deal.change24 <= -10 && (
                            <div className="text-[10.5px] font-mono-num font-semibold text-[#f07a62] mt-0.5 inline-flex items-center gap-0.5">
                              <TrendingDown className="w-3 h-3" />
                              {Math.round(deal.change24)}% 24h
                            </div>
                          )}
                        </td>

                        <td className="py-2.5 px-2.5 text-right align-middle whitespace-nowrap">
                          <Money value={deal.targetResale} size="sm" tone="muted" />
                          <div className="text-[10.5px] font-mono-num text-[#8fd494] mt-0.5">
                            −{deal.discountPct}% off
                          </div>
                        </td>

                        <td className="py-2.5 px-2.5 align-middle">
                          <span
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[5px] border text-[10.5px] font-semibold leading-none ${
                              deal.tier === "hot"
                                ? "bg-[#8fd494]/14 text-[#9ee0ad] border-[#8fd494]/40"
                                : "bg-[#f3c95f]/12 text-[#ffdf8e] border-[#f3c95f]/35"
                            }`}
                          >
                            <Crosshair className="w-3 h-3 shrink-0" />
                            <span>{deal.tier === "hot" ? "Hot snipe" : "Value dip"}</span>
                          </span>
                          <div className="text-[10.5px] text-[#909aa8] mt-0.5 truncate max-w-[205px]" title={deal.reason}>
                            {deal.reason}
                          </div>
                        </td>

                        <td className="py-2.5 px-2.5 text-right align-middle whitespace-nowrap">
                          <ProfitCell profit={deal.profit} roi={deal.roi} />
                        </td>

                        <td className="py-2.5 px-2.5 text-right align-middle whitespace-nowrap">
                          <div className="text-xs font-semibold text-[#f1efe9] tabular">
                            ≈{deal.demand.toLocaleString("en-US", { maximumFractionDigits: 1 })}/d
                          </div>
                          <div className="text-[10.5px] text-[#909aa8] tabular mt-0.5">
                            {Math.round(deal.saleRate * 100)}% sell · {deal.auctions} ah
                          </div>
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
                              <div className="flex flex-wrap items-center gap-6">
                                <div>
                                  <div className="text-[10px] uppercase tracking-wider text-[#909aa8]">Buy on Horde AH</div>
                                  <div className="mt-1"><Money value={deal.floor} /></div>
                                </div>
                                <div>
                                  <div className="text-[10px] uppercase tracking-wider text-[#909aa8]">Target resale (−5%)</div>
                                  <div className="mt-1"><Money value={deal.netResale} /></div>
                                </div>
                                <div>
                                  <div className="text-[10px] uppercase tracking-wider text-[#8fd494]">Est. net profit</div>
                                  <div className="mt-1"><Money value={deal.profit} sign="+" tone="positive" /></div>
                                </div>
                                <div>
                                  <div className="text-[10px] uppercase tracking-wider text-[#909aa8]">Horde median</div>
                                  <div className="mt-1"><Money value={deal.median || null} size="sm" tone="muted" /></div>
                                </div>
                                <div>
                                  <div className="text-[10px] uppercase tracking-wider text-[#4f93ea]">Alliance floor</div>
                                  <div className="mt-1"><Money value={deal.allianceFloor} size="sm" tone="muted" /></div>
                                </div>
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
                                  href={`https://www.wowhead.com/classic/item=${deal.id}`}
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
            Showing {visible.length} of {filtered.length} gear snipes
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
