import { Fragment, useDeferredValue, useMemo, useState } from "react";
import { ChevronDown, Download, ExternalLink, EyeOff, Minus, Plus, RotateCcw, Search, Star } from "lucide-react";
import { downloadCsv } from "../domain/csv.ts";
import { roiPercent, speedLabel, stockDaysText } from "../domain/money.ts";
import {
  FAST_SALE_MAX_STOCK_DAYS,
  FAST_SALE_MIN_DAILY,
  FAST_SALE_MIN_PROFIT,
  tradePicks
} from "../domain/opportunities.ts";
import { buildMultiWayMacro, vendorWaypoint } from "../domain/vendorWaypoints.ts";
import type { HouseKey, OpportunityItem, VendorCatalog } from "../domain/types.ts";
import { useSessionState } from "../hooks/useSessionState.ts";
import { AnomalyBadge } from "../components/AnomalyBadge.tsx";
import { CopyButton } from "../components/CopyButton.tsx";
import { DeskHero } from "../components/DeskHero.tsx";
import { DualHousePrice } from "../components/DualHousePrice.tsx";
import { ItemIcon, rarityTextClass } from "../components/ItemIcon.tsx";
import { Money } from "../components/Money.tsx";
import { OrderBookStrip } from "../components/OrderBookStrip.tsx";
import { ProfitCell } from "../components/ProfitCell.tsx";
import { StockSpeed } from "../components/StockSpeed.tsx";
import { VendorBadge } from "../components/VendorBadge.tsx";
import { CATEGORY_ICONS, DESK_ICONS, WowIcon } from "../components/WowIcon.tsx";

interface TradeNowViewProps {
  items: OpportunityItem[];
  vendors: VendorCatalog | null;
  houseFloors: Map<number, Partial<Record<HouseKey, number>>>;
  bwMetaMap?: Map<number, import("../domain/history.ts").BwHouseMeta>;
  hideSpikes: boolean;
  hideAllianceVendors: boolean;
  watchlistSet: ReadonlySet<number>;
  ignoredSet: ReadonlySet<number>;
  onToggleWatchlist: (id: number) => void;
  onToggleIgnored: (id: number) => void;
  embedded?: boolean;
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
    <div className="fv-det px-4 py-4 space-y-3">
      <OrderBookStrip itemId={item.id} house="horde" />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs">
              <span className="font-semibold uppercase tracking-wider text-[11px] text-[#e5be67]">
                Trade Planner
              </span>
              <span className="text-[#978a73]">5% Horde AH cut deducted</span>
            </div>
            <div className="flex items-center gap-1.5">
              <div className="inline-flex items-center h-8 rounded-[6px] fv-inset px-1">
                <button
                  type="button"
                  onClick={() => setQty(q => Math.max(1, q - 1))}
                  className="p-1 text-[#cdbfa7] hover:text-[#f1efe9] cursor-pointer"
                  aria-label="Decrease quantity"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <input
                  type="number"
                  min={1}
                  max={200}
                  value={qty}
                  onChange={e => setQty(Math.max(1, Math.min(200, Number(e.target.value) || 1)))}
                  className="w-10 text-center text-xs font-semibold bg-transparent text-[#f1efe9] focus:outline-none tabular"
                />
                <button
                  type="button"
                  onClick={() => setQty(q => Math.min(200, q + 1))}
                  className="p-1 text-[#cdbfa7] hover:text-[#f1efe9] cursor-pointer"
                  aria-label="Increase quantity"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
              {[1, 3, 5, 10].map(n => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setQty(n)}
                  className={`h-8 px-2.5 rounded-[6px] text-xs font-medium cursor-pointer ${
                    qty === n ? "fv-pill-active" : "fv-pill"
                  }`}
                >
                  ×{n}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div className="p-2.5 rounded-[6px] bg-[#0d0b09] border border-[rgba(214,177,120,0.16)]">
              <div className="text-[10.5px] font-medium uppercase tracking-wider text-[#978a73]">
                Buy vendor ({qty}×)
              </div>
              <div className="mt-1">
                <Money value={spend} size="sm" />
              </div>
              <div className="text-[11px] text-[#6e6354] mt-0.5">
                {item.cost < item.baseCost ? "Honored −10%" : "Base price"}
              </div>
            </div>
            <div className="p-2.5 rounded-[6px] bg-[#0d0b09] border border-[rgba(214,177,120,0.16)]">
              <div className="text-[10.5px] font-medium uppercase tracking-wider text-[#978a73]">
                Net after 5% cut
              </div>
              <div className="mt-1">
                <Money value={item.listed === false ? null : netReturn} size="sm" />
              </div>
              <div className="text-[11px] text-[#6e6354] mt-0.5">Before deposit</div>
            </div>
            <div className="p-2.5 rounded-[6px] bg-[#0d0b09] border border-[#7fd693]/25">
              <div className="text-[10.5px] font-medium uppercase tracking-wider text-[#7fd693]">
                Net profit
              </div>
              <div className="mt-1">
                <Money
                  value={profit}
                  sign={profit !== null && profit > 0 ? "+" : profit !== null && profit < 0 ? "−" : ""}
                  tone={profit !== null && profit > 0 ? "positive" : profit !== null && profit < 0 ? "negative" : "muted"}
                  size="sm"
                />
              </div>
              <div className="text-[11px] text-[#978a73] mt-0.5">
                {item.roi !== null ? `${roiPercent(item.roi)} ROI` : "Unlisted"}
              </div>
            </div>
          </div>

          <div className="px-3 py-2 rounded-[6px] bg-[#0d0b09] border border-[rgba(214,177,120,0.16)] flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[10.5px] font-medium uppercase tracking-wider text-[#978a73] mb-0.5">
                Vendor ({item.vendorCount ?? 1} known)
              </div>
              <VendorBadge item={item} vendors={vendors} />
            </div>
            <CopyButton text={item.name} label="Copy name" size="sm" />
          </div>
        </div>

        <div className="lg:col-span-5 lg:border-l lg:border-[rgba(214,177,120,0.16)] lg:pl-5 space-y-2.5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#978a73]">
            EU PvP Market Signals
          </div>
          <dl className="divide-y divide-[rgba(214,177,120,0.10)] text-xs">
            <div className="flex justify-between py-1.5">
              <dt className="text-[#f07a62]">Horde AH floor</dt>
              <dd><Money value={floors?.horde ?? (item.listed === false ? null : item.floor)} size="sm" /></dd>
            </div>
            <div className="flex justify-between py-1.5">
              <dt className="text-[#6ba5ec]">Alliance AH floor</dt>
              <dd><Money value={floors?.alliance} size="sm" tone="muted" /></dd>
            </div>
            <div className="flex justify-between py-1.5">
              <dt className="text-[#e5be67]">Blackwater AH floor</dt>
              <dd><Money value={floors?.neutral} size="sm" tone="muted" /></dd>
            </div>
            <div className="flex justify-between py-1.5">
              <dt className="text-[#978a73]">Market value (TSM)</dt>
              <dd><Money value={item.market || null} size="sm" tone="muted" /></dd>
            </div>
            <div className="flex justify-between py-1.5">
              <dt className="text-[#978a73]">Stock · Speed</dt>
              <dd className="text-[#f1efe9] tabular">
                {item.stockQty.toLocaleString()} listed ·{" "}
                {item.stockDays !== null ? `${stockDaysText(item.stockDays)}d (${speedLabel(item.stockDays)})` : "—"}
              </dd>
            </div>
          </dl>

          <div className="flex flex-wrap items-center gap-1.5 pt-1">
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
                isWatched ? "fv-pill-active" : "fv-btn-ghost"
              }`}
            >
              <Star className={`w-3.5 h-3.5 ${isWatched ? "fill-[#e5be67]" : ""}`} />
              {isWatched ? "Watched" : "Watch"}
            </button>
            <button
              type="button"
              onClick={() => onToggleIgnored(item.id)}
              className="fv-btn-ghost h-8 px-2.5 rounded-[6px] text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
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
  bwMetaMap,
  hideSpikes,
  hideAllianceVendors,
  watchlistSet,
  ignoredSet,
  onToggleWatchlist,
  onToggleIgnored,
  embedded = false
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
  const medianRoi = useMemo(() => {
    const rois = picks
      .map(p => p.roi)
      .filter((r): r is number => r !== null && Number.isFinite(r))
      .sort((a, b) => a - b);
    if (!rois.length) return null;
    const mid = Math.floor(rois.length / 2);
    return rois.length % 2 === 1 ? rois[mid] : (rois[mid - 1] + rois[mid]) / 2;
  }, [picks]);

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
  const visibleWaypoints = useMemo(() => {
    const waypoints = visible.map(i => vendorWaypoint(i, vendors));
    const macro = buildMultiWayMacro(waypoints);
    const count = macro ? macro.split("\n").length : 0;
    return { macro, count };
  }, [visible, vendors]);

  const actionsBar = (
    <div className="flex flex-wrap items-center gap-1.5">
      {visibleWaypoints.macro && (
        <CopyButton
          text={visibleWaypoints.macro}
          label={`Copy /way (${visibleWaypoints.count})`}
          size="sm"
          className="rounded-[6px]!"
        />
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
        className="fv-btn-ghost h-8 px-3 rounded-[6px] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
      >
        <Download className="w-3.5 h-3.5" />
        Export CSV
      </button>
    </div>
  );

  const metricsBar = (
    <div className="fv-metrics">
      <span className="fv-metric inline-flex items-center gap-1.5">
        <span className="text-[#978a73]">Fast flips</span>
        <strong className="text-[#7fd693] font-semibold tabular">{picks.length.toLocaleString()}</strong>
      </span>
      <span className="fv-metric inline-flex items-center gap-1.5">
        <span className="text-[#978a73]">Median ROI</span>
        <strong className="text-[#e5be67] font-semibold tabular">
          {medianRoi !== null ? roiPercent(medianRoi) : "—"}
        </strong>
      </span>
      <span className="fv-metric inline-flex items-center gap-1.5 min-w-0">
        <span className="text-[#978a73]">Top</span>
        {topPick ? (
          <>
            <Money value={topPick.profit} sign="+" tone="positive" size="xs" />
            <span className="text-[#cdbfa7] truncate max-w-[160px]">{topPick.name}</span>
          </>
        ) : (
          <span className="text-[#6e6354]">—</span>
        )}
      </span>
      <span className="fv-metric inline-flex items-center gap-1.5">
        <span className="text-[#978a73]">Stock ceiling</span>
        <strong className="text-[#f1efe9] font-semibold tabular">
          {maxStockDays ? `≤${maxStockDays}d` : "Any"}
        </strong>
      </span>
    </div>
  );

  return (
    <div className="space-y-3">
      {embedded ? (
        <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
          {metricsBar}
          {actionsBar}
        </div>
      ) : (
        <DeskHero
          icon={DESK_ICONS.trade}
          eyebrow="FAST-GOLD SHORTLIST"
          eyebrowRight="EU PVP HORDE"
          title="Fast flips"
          description="High-velocity Horde vendor flips (≥5 daily sales, ≥5s net profit after 5% cut, ≤7d stock)."
          actions={actionsBar}
        >
          <div className="mt-2.5 pt-2.5 border-t border-[rgba(214,177,120,0.10)]">{metricsBar}</div>
        </DeskHero>
      )}

      {/* Category & Quick Speed Chips */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            ["all", "All"],
            ["recipes", "Recipes"],
            ["manuals", "Manuals"],
            ["potions", "Potions"],
            ["supplies", "Supplies"]
          ].map(([key, label]) => {
            const active = category === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setCategory(key)}
                className={`h-8 px-2.5 rounded-[6px] inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer transition-colors ${
                  active
                    ? "fv-pill-active"
                    : "bg-[#1b1612]/80 border border-transparent hover:bg-[#241d17] text-[#cdbfa7]"
                }`}
              >
                <WowIcon
                  icon={CATEGORY_ICONS[key] ?? CATEGORY_ICONS.all}
                  size={15}
                  ring={active ? "gold" : "none"}
                />
                <span>{label}</span>
              </button>
            );
          })}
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
              className={`h-8 px-2.5 rounded-[6px] text-xs font-medium cursor-pointer transition-colors ${
                maxStockDays === days
                  ? "fv-pill-active"
                  : "bg-[#1b1612]/80 border border-transparent hover:bg-[#241d17] text-[#cdbfa7]"
              }`}
            >
              {lbl}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setMaxCost(maxCost === "1" ? "" : "1")}
            className={`h-8 px-2.5 rounded-[6px] text-xs font-medium cursor-pointer transition-colors ${
              maxCost === "1"
                ? "fv-pill-active"
                : "bg-[#1b1612]/80 border border-transparent hover:bg-[#241d17] text-[#cdbfa7]"
            }`}
          >
            Budget ≤1g
          </button>
        </div>
      </div>

      {/* Table Panel */}
      <section className="fv-panel overflow-hidden">
        <div className="p-3 border-b border-[rgba(214,177,120,0.10)] flex flex-wrap items-center gap-2 text-xs text-[#978a73]">
          <div className="fv-inset rounded-[6px] flex items-center gap-2 px-2.5 h-8 flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-[#978a73] shrink-0" />
            <input
              type="search"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Filter shortlist by name or ID…"
              className="w-full bg-transparent text-xs text-[#f1efe9] placeholder:text-[#6e6354] focus:outline-none"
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
              className="fv-inset w-16 h-8 px-2 rounded-[6px] text-xs text-[#f1efe9] tabular focus:outline-none"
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
              className="fv-inset w-18 h-8 px-2 rounded-[6px] text-xs text-[#f1efe9] tabular focus:outline-none"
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
              className="fv-inset w-18 h-8 px-2 rounded-[6px] text-xs text-[#f1efe9] tabular focus:outline-none"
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
          <table className="w-full border-collapse min-w-[780px]">
            <thead>
              <tr className="fv-table-head text-[11px] font-semibold uppercase tracking-wider text-[#978a73]">
                <th className="py-2.5 pl-4 pr-3 text-left">Item &amp; Vendor</th>
                <th className="py-2.5 px-3 text-right w-[130px]">
                  <button type="button" onClick={() => toggleSort("cost")} className="hover:text-[#e5be67] cursor-pointer">
                    Vendor {sort === "cost" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-2.5 px-3 text-right w-[130px]">
                  <button type="button" onClick={() => toggleSort("floor")} className="hover:text-[#e5be67] cursor-pointer">
                    Horde AH {sort === "floor" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-2.5 px-3 text-right w-[145px]">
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
                    Potential / d {sort === "potential" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-2.5 pl-1 pr-3 w-8" />
              </tr>
            </thead>
            <tbody>
              {!visible.length ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-xs text-[#978a73]">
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
                        <td className="py-3 pl-4 pr-3">
                          <div
                            data-item-id={item.id}
                            data-item-name={item.name}
                            data-item-quality={item.quality}
                            data-item-icon={item.icon}
                            className="flex items-center gap-2.5 min-w-0"
                          >
                            <span className="text-[11px] font-medium text-[#6e6354] w-5 tabular shrink-0">
                              {String(idx + 1).padStart(2, "0")}
                            </span>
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
                                <AnomalyBadge anomaly={item.anomaly} />
                              </div>
                              <div className="mt-0.5">
                                <VendorBadge item={item} vendors={vendors} compact />
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right align-middle">
                          <Money value={item.cost} />
                        </td>
                        <td className="py-3 px-3 text-right align-middle whitespace-nowrap">
                          <DualHousePrice
                            hordeFloor={item.floor}
                            bwFloor={houseFloors.get(item.id)?.neutral}
                            bwMeta={bwMetaMap?.get(item.id) ?? null}
                            mode="sell"
                          />
                        </td>
                        <td className="py-3 px-3 text-right align-middle">
                          <ProfitCell profit={item.profit} roi={item.roi} />
                        </td>
                        <td className="py-3 px-3 text-right align-middle">
                          <StockSpeed
                            demand={item.demand}
                            stockDays={item.stockDays}
                            stockQty={item.stockQty}
                            bwMeta={bwMetaMap?.get(item.id) ?? null}
                          />
                        </td>
                        <td className="py-3 px-3 text-right align-middle">
                          <Money value={item.potential} tone="gold" />
                        </td>
                        <td className="py-3 pl-1 pr-3 text-right">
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

        <div className="flex items-center justify-between px-4 py-2.5 border-t border-[rgba(214,177,120,0.10)] text-xs text-[#978a73]">
          <span>
            Showing {visible.length} of {picks.length} fast flips
          </span>
          {picks.length > limit && (
            <button
              type="button"
              onClick={() => setLimit(l => l + 30)}
              className="fv-btn-ghost h-8 px-3 rounded-[6px] text-xs font-medium cursor-pointer"
            >
              Show more
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
