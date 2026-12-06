import { Fragment, useDeferredValue, useMemo, useState } from "react";
import { ChevronDown, Download, ExternalLink, EyeOff, Minus, Plus, RotateCcw, Search, Star } from "lucide-react";
import { buildAuctionatorSearchList, downloadCsv } from "../domain/csv.ts";
import { roiPercent, speedLabel, stockDaysText } from "../domain/money.ts";
import {
  FAST_SALE_MAX_STOCK_DAYS,
  FAST_SALE_MIN_DAILY,
  FAST_SALE_MIN_PROFIT,
  tradePicks
} from "../domain/opportunities.ts";
import type { HouseKey, HouseScans, OpportunityItem, VendorCatalog } from "../domain/types.ts";
import { useSessionState } from "../hooks/useSessionState.ts";
import { AnomalyBadge } from "../components/AnomalyBadge.tsx";
import { CopyButton } from "../components/CopyButton.tsx";
import { ItemIcon, rarityTextClass } from "../components/ItemIcon.tsx";
import { Money } from "../components/Money.tsx";
import { ProfitCell } from "../components/ProfitCell.tsx";
import { StockSpeed } from "../components/StockSpeed.tsx";
import { TransmuteArbRadar } from "../components/TransmuteArbRadar.tsx";
import { VendorBadge } from "../components/VendorBadge.tsx";
import { CATEGORY_ICONS, WowIcon } from "../components/WowIcon.tsx";

interface TradeNowViewProps {
  items: OpportunityItem[];
  vendors: VendorCatalog | null;
  houseFloors: Map<number, Partial<Record<HouseKey, number>>>;
  houseScans: HouseScans | null;
  crossLoading: boolean;
  crossError: string;
  hideSpikes: boolean;
  hideAllianceVendors: boolean;
  watchlistSet: ReadonlySet<number>;
  ignoredSet: ReadonlySet<number>;
  onToggleWatchlist: (id: number) => void;
  onToggleIgnored: (id: number) => void;
  onOpenCrossHouse: () => void;
  onOpenLookup: (query: string) => void;
}

type SortKey = "demand" | "profit" | "potential" | "stockDays" | "roi" | "cost" | "floor";

function OpportunityExpandedDetail({
  item,
  vendors,
  floors,
  isWatched,
  isIgnored,
  onToggleWatchlist,
  onToggleIgnored
}: {
  item: OpportunityItem;
  vendors: VendorCatalog | null;
  floors?: Partial<Record<HouseKey, number>>;
  isWatched: boolean;
  isIgnored: boolean;
  onToggleWatchlist: (id: number) => void;
  onToggleIgnored: (id: number) => void;
}) {
  const [qty, setQty] = useState(1);
  const spend = item.cost * qty;
  const netReturn = item.net * qty;
  const profit = item.profit !== null ? item.profit * qty : null;

  return (
    <div className="fv-det px-5 py-5">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="text-[10.5px] font-bold tracking-[0.15em] uppercase text-[#c9a36b]">
                TRADE PLANNER
              </span>
              <span className="text-xs text-[#667080] ml-2">5% Horde AH cut already deducted</span>
            </div>
            <div className="flex items-center gap-1.5">
              <div className="inline-flex items-center rounded-[7px] fv-inset p-0.5">
                <button
                  type="button"
                  onClick={() => setQty(q => Math.max(1, q - 1))}
                  className="p-1 text-[#c5cbd6] hover:text-[#ffdf8e] cursor-pointer"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <input
                  type="number"
                  min={1}
                  max={200}
                  value={qty}
                  onChange={e => setQty(Math.max(1, Math.min(200, Number(e.target.value) || 1)))}
                  className="w-10 text-center text-xs font-bold bg-transparent text-[#f1efe9] focus:outline-none tabular"
                />
                <button
                  type="button"
                  onClick={() => setQty(q => Math.min(200, q + 1))}
                  className="p-1 text-[#c5cbd6] hover:text-[#ffdf8e] cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
              {[1, 3, 5, 10].map(n => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setQty(n)}
                  className={`px-2 py-1 rounded-[6px] text-[11px] font-semibold cursor-pointer ${
                    qty === n ? "fv-pill-active" : "fv-pill"
                  }`}
                >
                  ×{n}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="p-3 rounded-[8px] bg-[#0c0f14]/75 border border-[rgba(168,186,206,0.12)]">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#909aa8]">
                1. Buy from vendor ({qty}×)
              </div>
              <div className="mt-1.5"><Money value={spend} size="md" /></div>
              <div className="text-[11px] text-[#667080] mt-0.5">
                {item.cost < item.baseCost ? "Honored -10% applied" : "Base vendor price"}
              </div>
            </div>
            <div className="p-3 rounded-[8px] bg-[#0c0f14]/75 border border-[rgba(168,186,206,0.12)]">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#909aa8]">
                2. Net after 5% cut
              </div>
              <div className="mt-1.5"><Money value={item.listed === false ? null : netReturn} size="md" /></div>
              <div className="text-[11px] text-[#667080] mt-0.5">Before AH deposit</div>
            </div>
            <div className="p-3 rounded-[8px] bg-[#12161d] border border-[rgba(143,212,148,0.25)]">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#8fd494]">
                3. Net profit
              </div>
              <div className="mt-1.5">
                <Money
                  value={profit}
                  sign={profit !== null && profit > 0 ? "+" : profit !== null && profit < 0 ? "−" : ""}
                  tone={profit !== null && profit > 0 ? "positive" : profit !== null && profit < 0 ? "negative" : "muted"}
                  size="md"
                />
              </div>
              <div className="text-[11px] text-[#909aa8] mt-0.5">
                {item.roi !== null ? `${roiPercent(item.roi)} return` : "No listing"}
              </div>
            </div>
          </div>

          <div className="p-3 rounded-[8px] bg-[#0c0f14]/75 border border-[rgba(168,186,206,0.12)] flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#c9a36b] mb-1">
                REPRESENTATIVE VENDOR ({item.vendorCount ?? 1} known)
              </div>
              <VendorBadge item={item} vendors={vendors} />
            </div>
            <CopyButton text={item.name} label="Copy item name" size="sm" />
          </div>
        </div>

        <div className="lg:col-span-5 lg:border-l lg:border-[rgba(168,186,206,0.12)] lg:pl-6 space-y-3">
          <div className="text-[10.5px] font-bold tracking-[0.15em] uppercase text-[#c9a36b]">
            EU PVP MARKET SIGNALS
          </div>
          <dl className="divide-y divide-[rgba(168,186,206,0.07)] text-xs">
            <div className="flex justify-between py-1.5">
              <dt className="text-[#e0503f]">Horde AH floor</dt>
              <dd><Money value={floors?.horde ?? (item.listed === false ? null : item.floor)} size="sm" /></dd>
            </div>
            <div className="flex justify-between py-1.5">
              <dt className="text-[#4f93ea]">Alliance AH floor</dt>
              <dd><Money value={floors?.alliance} size="sm" tone="muted" /></dd>
            </div>
            <div className="flex justify-between py-1.5">
              <dt className="text-[#e0ad4a]">Blackwater AH floor</dt>
              <dd><Money value={floors?.neutral} size="sm" tone="muted" /></dd>
            </div>
            <div className="flex justify-between py-1.5">
              <dt className="text-[#909aa8]">Market value (TSM)</dt>
              <dd><Money value={item.market || null} size="sm" tone="muted" /></dd>
            </div>
            <div className="flex justify-between py-1.5">
              <dt className="text-[#909aa8]">Listed units · Stock speed</dt>
              <dd className="text-[#f1efe9] tabular">
                {item.stockQty.toLocaleString()} units ·{" "}
                {item.stockDays !== null ? `${stockDaysText(item.stockDays)}d (${speedLabel(item.stockDays)})` : "—"}
              </dd>
            </div>
          </dl>

          <div className="flex flex-wrap items-center gap-2 pt-2">
            <a
              href={`https://umbralmarket.com/forever/item/${item.id}`}
              target="_blank"
              rel="noopener noreferrer"
              className="fv-btn-ghost px-2.5 py-1.5 rounded-[6px] text-xs font-semibold inline-flex items-center gap-1"
            >
              Umbral Item <ExternalLink className="w-3 h-3" />
            </a>
            <a
              href={`https://www.wowhead.com/forever/item=${item.id}`}
              target="_blank"
              rel="noopener noreferrer"
              className="fv-btn-ghost px-2.5 py-1.5 rounded-[6px] text-xs font-semibold inline-flex items-center gap-1"
            >
              Wowhead <ExternalLink className="w-3 h-3" />
            </a>
            <button
              type="button"
              onClick={() => onToggleWatchlist(item.id)}
              className={`px-2.5 py-1.5 rounded-[6px] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer ${
                isWatched ? "fv-pill-active" : "fv-btn-ghost"
              }`}
            >
              <Star className={`w-3.5 h-3.5 ${isWatched ? "fill-[#f3c95f]" : ""}`} />
              {isWatched ? "Watched" : "Watch"}
            </button>
            <button
              type="button"
              onClick={() => onToggleIgnored(item.id)}
              className="fv-btn-ghost px-2.5 py-1.5 rounded-[6px] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <EyeOff className="w-3.5 h-3.5" />
              {isIgnored ? "Unhide" : "Hide"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export { OpportunityExpandedDetail };

export function TradeNowView({
  items,
  vendors,
  houseFloors,
  houseScans,
  crossLoading,
  crossError,
  hideSpikes,
  hideAllianceVendors,
  watchlistSet,
  ignoredSet,
  onToggleWatchlist,
  onToggleIgnored,
  onOpenCrossHouse,
  onOpenLookup
}: TradeNowViewProps) {
  const [query, setQuery] = useSessionState("trade:query", "");
  const deferredQuery = useDeferredValue(query);
  const [category, setCategory] = useSessionState("trade:category", "all");
  const [minSales, setMinSales] = useSessionState("trade:minSales", String(FAST_SALE_MIN_DAILY));
  const [minProfit, setMinProfit] = useSessionState("trade:minProfit", String(FAST_SALE_MIN_PROFIT / 10000));
  const [maxCost, setMaxCost] = useSessionState("trade:maxCost", "");
  const [maxStockDays, setMaxStockDays] = useSessionState("trade:maxStock", String(FAST_SALE_MAX_STOCK_DAYS));
  const [sort, setSort] = useSessionState<SortKey>("trade:sort", "demand");
  const [direction, setDirection] = useSessionState<"asc" | "desc">("trade:dir", "desc");
  const [limit, setLimit] = useState(30);
  const [expandedId, setExpandedId] = useState<number | null>(null);

  const picks = useMemo(
    () =>
      tradePicks(items, {
        query: deferredQuery,
        category,
        minSales,
        minProfit,
        maxCost,
        maxStockDays,
        sort,
        direction,
        hideSpikes,
        hideAllianceVendors,
        ignoredIds: ignoredSet
      }),
    [items, deferredQuery, category, minSales, minProfit, maxCost, maxStockDays, sort, direction, hideSpikes, hideAllianceVendors, ignoredSet]
  );

  const topPick = picks[0] ?? null;
  const avgRoi = picks.length
    ? picks.reduce((sum, item) => sum + (item.roi ?? 0), 0) / picks.length
    : null;

  const toggleSort = (col: SortKey) => {
    if (sort === col) setDirection(d => (d === "asc" ? "desc" : "asc"));
    else {
      setSort(col);
      setDirection(["stockDays", "cost"].includes(col) ? "asc" : "desc");
    }
  };

  const reset = () => {
    setQuery("");
    setCategory("all");
    setMinSales(String(FAST_SALE_MIN_DAILY));
    setMinProfit(String(FAST_SALE_MIN_PROFIT / 10000));
    setMaxCost("");
    setMaxStockDays(String(FAST_SALE_MAX_STOCK_DAYS));
    setSort("demand");
    setDirection("desc");
    setLimit(30);
  };

  const visible = picks.slice(0, limit);
  const shoppingString = buildAuctionatorSearchList(
    "Trade Now Flips",
    visible.slice(0, 20).map(i => i.name)
  );

  return (
    <div className="space-y-4">
      <section
        className="fv-panel relative overflow-hidden p-5 sm:p-6"
        style={{
          backgroundImage:
            "radial-gradient(440px 200px at 96% 0%, rgba(143,212,148,0.11), transparent 70%), linear-gradient(180deg, #171c24 0%, #12161d 140px)"
        }}
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="text-[10.5px] font-bold tracking-[0.18em] uppercase text-[#c9a36b]">
              FAST-GOLD SHORTLIST <span className="fv-sep" /> EU PVP HORDE
            </div>
            <h1 className="font-display text-[26px] sm:text-[30px] font-bold tracking-[-0.03em] text-[#f3f1eb] leading-tight mt-1">
              Trade now
            </h1>
            <p className="text-[13.5px] text-[#909aa8] mt-1 max-w-2xl">
              Active Horde-accessible vendor flips: defaults to ≥5 TSM daily sales, ≥5s net profit after the 5% cut, and ≤7d listed stock. Adjust any filter freely below.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {visible.length > 0 && (
              <CopyButton text={shoppingString} label="Copy top 20 for Auctionator" size="sm" />
            )}
            <button
              type="button"
              disabled={!picks.length}
              onClick={() =>
                downloadCsv(
                  "vendor-ledger-trade-now.csv",
                  ["item_id", "item", "category", "vendor_cost", "ah_floor", "net_profit", "roi_pct", "est_sales_day", "stock_days"],
                  picks.map(i => [i.id, i.name, i.category, i.cost, i.floor, i.profit ?? "", i.roi !== null ? Math.round(i.roi * 100) : "", i.demand, i.stockDays?.toFixed(2) ?? ""])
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
            <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#909aa8]">FAST FLIPS</div>
            <div className="text-[21px] font-bold text-[#8fd494] mt-0.5 tabular">{picks.length.toLocaleString()}</div>
            <div className="text-[11px] text-[#667080]">Pass speed & margin gate</div>
          </div>
          <div className="fv-stat-cell px-4 py-3">
            <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#909aa8]">AVG RETURN</div>
            <div className="text-[21px] font-bold text-[#ffdf8e] mt-0.5 tabular">
              {avgRoi !== null ? roiPercent(avgRoi) : "—"}
            </div>
            <div className="text-[11px] text-[#667080]">Net profit ÷ vendor cost</div>
          </div>
          <div className="fv-stat-cell px-4 py-3">
            <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#909aa8]">TOP RANKED</div>
            <div className="mt-1">
              {topPick ? <Money value={topPick.profit} sign="+" tone="positive" /> : <span className="text-[#667080]">—</span>}
            </div>
            <div className="text-[11px] text-[#c5cbd6] truncate">{topPick?.name || "Waiting for scan"}</div>
          </div>
          <div className="fv-stat-cell px-4 py-3">
            <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#909aa8]">STOCK CEILING</div>
            <div className="text-[21px] font-bold text-[#f1efe9] mt-0.5 tabular">
              {maxStockDays ? `≤ ${maxStockDays}d` : "Any"}
            </div>
            <div className="text-[11px] text-[#667080]">Listed units ÷ daily sales</div>
          </div>
        </div>
      </section>

      {/* Always-live Horde ↔ Blackwater Transmute & High-Velocity Arbitrage Radar */}
      <TransmuteArbRadar
        houseScans={houseScans}
        loading={crossLoading}
        error={crossError}
        onOpenCrossHouse={onOpenCrossHouse}
        onOpenLookup={onOpenLookup}
      />

      {/* Category & Quick Speed Chips */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            ["all", "All"],
            ["recipes", "Recipes"],
            ["manuals", "Manuals"],
            ["potions", "Potions"],
            ["supplies", "Supplies"]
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

        <div className="flex flex-wrap items-center gap-1.5">
          {[
            ["1", "≤1d Ultra-fast"],
            ["3", "≤3d Fast"],
            ["7", "≤7d Steady"]
          ].map(([days, lbl]) => (
            <button
              key={days}
              type="button"
              onClick={() => setMaxStockDays(days)}
              className={`h-[32px] px-3 rounded-[8px] text-xs font-semibold cursor-pointer ${
                maxStockDays === days ? "fv-pill-active" : "fv-pill"
              }`}
            >
              {lbl}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setMaxCost(maxCost === "1" ? "" : "1")}
            className={`h-[32px] px-3 rounded-[8px] text-xs font-semibold cursor-pointer ${
              maxCost === "1" ? "fv-pill-active" : "fv-pill"
            }`}
          >
            Budget ≤1g
          </button>
        </div>
      </div>

      {/* Table Panel */}
      <section className="fv-panel overflow-hidden">
        <div className="p-3.5 sm:p-4 border-b border-[rgba(168,186,206,0.12)] flex flex-wrap items-center gap-2.5 text-xs text-[#909aa8]">
          <div className="fv-inset rounded-[8px] flex items-center gap-2 px-3 h-9 flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-[#909aa8] shrink-0" />
            <input
              type="search"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Filter shortlist by name or item ID…"
              className="w-full bg-transparent text-[13px] text-[#f1efe9] placeholder:text-[#667080] focus:outline-none"
            />
          </div>
          <label className="inline-flex items-center gap-1.5">
            <span>Min sales/d</span>
            <input
              type="number"
              min={0}
              step="1"
              value={minSales}
              onChange={e => setMinSales(e.target.value)}
              className="fv-inset w-16 h-8 px-2 rounded-[6px] text-[#f1efe9] tabular focus:outline-none"
            />
          </label>
          <label className="inline-flex items-center gap-1.5">
            <span>Min profit (g)</span>
            <input
              type="number"
              min={0}
              step="0.05"
              value={minProfit}
              onChange={e => setMinProfit(e.target.value)}
              className="fv-inset w-18 h-8 px-2 rounded-[6px] text-[#f1efe9] tabular focus:outline-none"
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
              className="fv-inset w-16 h-8 px-2 rounded-[6px] text-[#f1efe9] tabular focus:outline-none"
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
          <table className="w-full border-collapse min-w-[780px]">
            <thead>
              <tr className="fv-table-head text-[10.5px] font-bold uppercase tracking-[0.12em] text-[#909aa8]">
                <th className="py-3 pl-4 pr-3 text-left">ITEM & VENDOR</th>
                <th className="py-3 px-3 text-right w-[130px]">
                  <button type="button" onClick={() => toggleSort("cost")} className="hover:text-[#ffdf8e] cursor-pointer">
                    VENDOR {sort === "cost" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-3 px-3 text-right w-[130px]">
                  <button type="button" onClick={() => toggleSort("floor")} className="hover:text-[#ffdf8e] cursor-pointer">
                    HORDE AH {sort === "floor" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-3 px-3 text-right w-[145px]">
                  <button type="button" onClick={() => toggleSort("profit")} className="hover:text-[#ffdf8e] cursor-pointer">
                    NET PROFIT {sort === "profit" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-3 px-3 text-right w-[130px]">
                  <button type="button" onClick={() => toggleSort("demand")} className="hover:text-[#ffdf8e] cursor-pointer">
                    SALES / SPEED {sort === "demand" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-3 px-3 text-right w-[135px]">
                  <button type="button" onClick={() => toggleSort("potential")} className="hover:text-[#ffdf8e] cursor-pointer">
                    POTENTIAL / D {sort === "potential" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-3 pl-1 pr-3 w-8" />
              </tr>
            </thead>
            <tbody>
              {!visible.length ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-sm text-[#909aa8]">
                    No fast-selling flips match these filters right now.
                  </td>
                </tr>
              ) : (
                visible.map((item, idx) => {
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
                            <span className="text-[11px] font-bold text-[#667080] w-5 tabular shrink-0">
                              {String(idx + 1).padStart(2, "0")}
                            </span>
                            <ItemIcon icon={item.icon} quality={item.quality} category={item.category} />
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className={`font-ui text-[13.5px] font-semibold leading-snug ${rarityTextClass(item.quality)}`}>
                                  {item.name}
                                </span>
                                {item.allianceOnlyVendor && (
                                  <span
                                    title="Representative vendor is in an Alliance-controlled zone — Horde cannot buy directly"
                                    className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-[#4f93ea]/15 text-[#7ab3f8] border border-[#4f93ea]/35"
                                  >
                                    Alliance vendor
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
                        <td className="py-2.5 px-3 text-right align-middle">
                          <Money value={item.cost} />
                        </td>
                        <td className="py-2.5 px-3 text-right align-middle">
                          <Money value={item.floor} />
                        </td>
                        <td className="py-2.5 px-3 text-right align-middle">
                          <ProfitCell profit={item.profit} roi={item.roi} />
                        </td>
                        <td className="py-2.5 px-3 text-right align-middle">
                          <StockSpeed demand={item.demand} stockDays={item.stockDays} stockQty={item.stockQty} />
                        </td>
                        <td className="py-2.5 px-3 text-right align-middle">
                          <Money value={item.potential} tone="gold" />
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
                            <OpportunityExpandedDetail
                              item={item}
                              vendors={vendors}
                              floors={houseFloors.get(item.id)}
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

        <div className="flex items-center justify-between px-4 py-3 border-t border-[rgba(168,186,206,0.12)] text-xs text-[#909aa8]">
          <span>
            Showing {visible.length} of {picks.length} fast flips
          </span>
          {picks.length > limit && (
            <button
              type="button"
              onClick={() => setLimit(l => l + 30)}
              className="fv-btn-ghost px-3 py-1.5 rounded-[7px] text-xs font-semibold cursor-pointer"
            >
              Show more
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
