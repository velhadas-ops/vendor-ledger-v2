import { Fragment, useDeferredValue, useMemo, useState } from "react";
import {
  Check,
  ChevronDown,
  Download,
  ExternalLink,
  EyeOff,
  RotateCcw,
  Search,
  ShoppingCart,
  Star,
  Trash2,
  X
} from "lucide-react";
import { buildAuctionatorCappedShoppingList, downloadCsv } from "../domain/csv.ts";
import { roiPercent } from "../domain/money.ts";
import { filterReverseOpportunities } from "../domain/opportunities.ts";
import type { HouseKey, ReverseOpportunityItem } from "../domain/types.ts";
import { useSessionState } from "../hooks/useSessionState.ts";
import { CopyButton } from "../components/CopyButton.tsx";
import { DeskHero } from "../components/DeskHero.tsx";
import { DualHousePrice } from "../components/DualHousePrice.tsx";
import { ItemIcon, rarityTextClass } from "../components/ItemIcon.tsx";
import { Money } from "../components/Money.tsx";
import { DESK_ICONS } from "../components/WowIcon.tsx";

interface ReverseFlipsViewProps {
  items: ReverseOpportunityItem[];
  bwItems?: ReverseOpportunityItem[];
  houseFloors?: Map<number, Partial<Record<HouseKey, number>>>;
  bwMetaMap?: Map<number, import("../domain/history.ts").BwHouseMeta>;
  watchlistSet: ReadonlySet<number>;
  ignoredSet: ReadonlySet<number>;
  onToggleWatchlist: (id: number) => void;
  onToggleIgnored: (id: number) => void;
  embedded?: boolean;
}

type SortKey = "profit" | "totalProfit" | "roi" | "ah" | "sell" | "name";

export function ReverseFlipsView({
  items,
  bwItems = [],
  houseFloors,
  bwMetaMap,
  watchlistSet,
  ignoredSet,
  onToggleWatchlist,
  onToggleIgnored,
  embedded = false
}: ReverseFlipsViewProps) {
  const [buyHouse, setBuyHouse] = useSessionState<"horde" | "neutral">("reverse:house", "horde");
  const activeItems = buyHouse === "neutral" ? bwItems : items;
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
  const [hordeBasket, setHordeBasket] = useSessionState<Record<number, number>>("reverse:basket:horde", {});
  const [bwBasket, setBwBasket] = useSessionState<Record<number, number>>("reverse:basket:neutral", {});
  const basket = buyHouse === "neutral" ? bwBasket : hordeBasket;
  const setBasket = buyHouse === "neutral" ? setBwBasket : setHordeBasket;
  const isBw = buyHouse === "neutral";
  const hordeTabCount = useMemo(() => items.filter(i => !ignoredSet.has(i.id)).length, [items, ignoredSet]);
  const bwTabCount = useMemo(() => bwItems.filter(i => !ignoredSet.has(i.id)).length, [bwItems, ignoredSet]);
  const activeTotalCount = isBw ? bwTabCount : hordeTabCount;

  const filtered = useMemo(
    () =>
      filterReverseOpportunities(activeItems, {
        query: deferredQuery,
        category,
        minProfit,
        minRoi,
        maxCost,
        sort,
        direction,
        ignoredIds: ignoredSet
      }),
    [activeItems, deferredQuery, category, minProfit, minRoi, maxCost, sort, direction, ignoredSet]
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

  const itemsById = useMemo(() => new Map(activeItems.map(i => [i.id, i])), [activeItems]);

  const basketEntries = useMemo(() => {
    const out: {
      item: ReverseOpportunityItem;
      qty: number;
      buyCost: number;
      goldBack: number;
      netProfit: number;
    }[] = [];
    for (const [rawId, rawQty] of Object.entries(basket)) {
      const id = Number(rawId);
      const item = itemsById.get(id);
      if (!item) continue;
      const qty = Math.max(1, Math.min(item.qty, Math.floor(Number(rawQty) || 1)));
      out.push({
        item,
        qty,
        buyCost: item.ah * qty,
        goldBack: item.sell * qty,
        netProfit: item.profit * qty
      });
    }
    return out.sort((a, b) => b.netProfit - a.netProfit);
  }, [basket, itemsById]);

  const basketTotals = useMemo(() => {
    let units = 0;
    let buyCost = 0;
    let goldBack = 0;
    let netProfit = 0;
    for (const e of basketEntries) {
      units += e.qty;
      buyCost += e.buyCost;
      goldBack += e.goldBack;
      netProfit += e.netProfit;
    }
    const roi = buyCost > 0 ? netProfit / buyCost : 0;
    return { count: basketEntries.length, units, buyCost, goldBack, netProfit, roi };
  }, [basketEntries]);

  const toggleBasketItem = (item: ReverseOpportunityItem) => {
    setBasket(prev => {
      const next = { ...prev };
      if (next[item.id] !== undefined) {
        delete next[item.id];
      } else {
        next[item.id] = item.estCheapQty ?? item.qty;
      }
      return next;
    });
  };

  const setBasketQty = (id: number, raw: number, maxQty: number) => {
    const clamped = Math.max(1, Math.min(maxQty, Math.floor(raw) || 1));
    setBasket(prev => ({ ...prev, [id]: clamped }));
  };

  const selectTopN = (n: number) => {
    const next: Record<number, number> = {};
    for (const it of filtered.slice(0, n)) {
      next[it.id] = it.estCheapQty ?? it.qty;
    }
    setBasket(next);
  };

  const clearBasket = () => setBasket({});

  const basketShoppingList = useMemo(
    () =>
      buildAuctionatorCappedShoppingList(
        isBw ? "VL BW AH to Vendor Buy" : "VL AH to Vendor Buy",
        basketEntries.map(e => ({
          name: e.item.name,
          maxPriceCopper: Math.max(1, e.item.sell - 1),
          quantity: e.qty
        }))
      ),
    [basketEntries, isBw]
  );

  const snipeShoppingList = useMemo(
    () =>
      buildAuctionatorCappedShoppingList(
        isBw ? "BW AH to Vendor Snipes" : "AH to Vendor Snipes",
        filtered.slice(0, 25).map(i => ({
          name: i.name,
          maxPriceCopper: Math.max(1, i.sell - 1),
          quantity: i.qty
        }))
      ),
    [filtered, isBw]
  );

  const actionsBar = (
    <div className="flex flex-wrap items-center gap-1.5">
      {basketTotals.count > 0 ? (
        <CopyButton
          text={basketShoppingList}
          label={`Copy list (${basketTotals.count})`}
          size="sm"
          className="rounded-[6px]!"
        />
      ) : (
        filtered.length > 0 && (
          <CopyButton
            text={snipeShoppingList}
            label="Copy top 25"
            size="sm"
            className="rounded-[6px]!"
          />
        )
      )}
      <button
        type="button"
        disabled={!filtered.length}
        onClick={() =>
          downloadCsv(
            isBw ? "vendor-ledger-bw-ah-to-vendor.csv" : "vendor-ledger-ah-to-vendor.csv",
            ["item_id", "item", "class", "ah_buyout_copper", "vendor_sell_copper", "profit_unit_copper", "qty", "roi_pct"],
            filtered.map(i => [i.id, i.name, i.itemClass, i.ah, i.sell, i.profit, i.qty, Math.round(i.roi * 100)])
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
        <span className="text-[#978a73]">Matches</span>
        <strong className="text-[#7fd693] font-semibold tabular">
          {filtered.length.toLocaleString()}
        </strong>
        <span className="text-[#6e6354]">/ {activeTotalCount.toLocaleString()}</span>
      </span>
      <span className="fv-metric inline-flex items-center gap-1.5 min-w-0">
        <span className="text-[#978a73]">Best unit</span>
        {filtered[0] ? (
          <>
            <Money value={filtered[0].profit} sign="+" tone="positive" size="xs" />
            <span className="text-[#cdbfa7] truncate max-w-[140px]">{filtered[0].name}</span>
          </>
        ) : (
          <span className="text-[#6e6354]">—</span>
        )}
      </span>
      <span className="fv-metric inline-flex items-center gap-1.5">
        <span className="text-[#978a73]">Pool</span>
        <Money value={totalStackPool || null} tone="gold" size="xs" />
        {totalPool > 0 && (
          <span className="text-[#6e6354] hidden sm:inline">
            (1× <Money value={totalPool} size="xs" tone="muted" />)
          </span>
        )}
      </span>
      <span className="fv-metric inline-flex items-center gap-1.5">
        <span className="text-[#978a73]">Cut</span>
        <strong className="text-[#e5be67] font-semibold tabular">0%</strong>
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
          icon={DESK_ICONS.reverse}
          eyebrow="INSTANT VENDOR SELLBACK"
          eyebrowRight={isBw ? "EU PVP BLACKWATER" : "EU PVP HORDE"}
          title="AH → Vendor"
          description={
            isBw
              ? "Blackwater listings below verified NPC vendor sellback (0% buyer fee, 0% vendor cut)."
              : "Horde AH listings below verified NPC vendor sellback (0% vendor cut)."
          }
          actions={actionsBar}
        >
          <div className="mt-2.5 pt-2.5 border-t border-[rgba(214,177,120,0.10)]">{metricsBar}</div>
        </DeskHero>
      )}

      <div className="flex flex-wrap items-center gap-1.5">
        <div className="fv-tabs mr-1">
          <button
            type="button"
            onClick={() => setBuyHouse("horde")}
            className={`fv-tab ${buyHouse === "horde" ? "fv-tab-active" : ""}`}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-[#f07a62]" />
            <span>Horde AH</span>
            <span className="text-[11px] opacity-75 tabular">{hordeTabCount}</span>
          </button>
          <button
            type="button"
            onClick={() => setBuyHouse("neutral")}
            title="Buy below-vendor listings on Blackwater AH (0% buyer fee) and vendor straight to the NPC"
            className={`fv-tab ${buyHouse === "neutral" ? "fv-tab-active" : ""}`}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-[#e5be67]" />
            <span>Blackwater</span>
            <span className="text-[11px] opacity-75 tabular">{bwTabCount}</span>
          </button>
        </div>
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
            className={`h-8 px-3 rounded-[6px] text-xs font-medium cursor-pointer ${
              category === key ? "fv-pill-active" : "fv-pill"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Interactive Shopping List & Profit Calculator */}
      <section
        className={`fv-panel overflow-hidden ${
          basketTotals.count > 0 ? "border-[#e5be67]/30" : ""
        }`}
      >
        <div className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-[rgba(214,177,120,0.10)]">
          <div className="flex items-center gap-2 min-w-0">
            <ShoppingCart className="w-4 h-4 text-[#e5be67] shrink-0" />
            <span className="text-xs font-semibold text-[#f1efe9]">Shopping List</span>
            {basketTotals.count > 0 ? (
              <span className="text-xs text-[#e5be67] tabular">
                {basketTotals.count} item{basketTotals.count === 1 ? "" : "s"} · {basketTotals.units.toLocaleString()} units
              </span>
            ) : (
              <span className="text-xs text-[#978a73] truncate">
                Select rows below to build a price-capped Auctionator buy list.
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {basketTotals.count === 0 ? (
              <button
                type="button"
                disabled={!filtered.length}
                onClick={() => selectTopN(5)}
                className="fv-btn-ghost h-8 px-2.5 rounded-[6px] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                <Check className="w-3.5 h-3.5 text-[#7fd693]" />
                Select top 5
              </button>
            ) : (
              <>
                <CopyButton
                  text={basketShoppingList}
                  label={`Copy Auctionator (${basketTotals.count})`}
                  size="sm"
                  className="rounded-[6px]!"
                />
                <button
                  type="button"
                  onClick={clearBasket}
                  className="fv-btn-ghost h-8 px-2.5 rounded-[6px] text-xs font-medium inline-flex items-center gap-1 text-[#978a73] hover:text-[#f07a62] cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Clear
                </button>
              </>
            )}
          </div>
        </div>

        {basketTotals.count > 0 && (
          <div className="p-3.5 space-y-3">
            <div className="fv-metrics pb-2.5 border-b border-[rgba(214,177,120,0.10)]">
              <span className="fv-metric inline-flex items-center gap-1.5">
                <span className="text-[#978a73]">Buy cost</span>
                <Money value={basketTotals.buyCost} size="sm" />
              </span>
              <span className="fv-metric inline-flex items-center gap-1.5">
                <span className="text-[#978a73]">Vendor payout</span>
                <Money value={basketTotals.goldBack} size="sm" tone="gold" />
              </span>
              <span className="fv-metric inline-flex items-center gap-1.5">
                <span className="text-[#7fd693]">Net profit</span>
                <Money value={basketTotals.netProfit} size="sm" sign="+" tone="positive" />
                <span className="text-[#7fd693] font-semibold tabular">+{roiPercent(basketTotals.roi)}</span>
              </span>
            </div>

            <div className="space-y-1.5 max-h-[220px] overflow-y-auto pr-1">
              {basketEntries.map(({ item, qty, buyCost, goldBack, netProfit }) => (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-[6px] bg-[#0d0b09] border border-[rgba(214,177,120,0.16)] text-xs"
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <ItemIcon icon={item.icon} quality={item.quality} category={item.category} size="sm" />
                    <div className="min-w-0">
                      <div className={`font-ui font-semibold truncate ${rarityTextClass(item.quality)}`}>
                        {item.name}
                      </div>
                      <div className="text-[11px] text-[#6e6354] tabular">
                        Cap &lt; <Money value={item.sell} size="xs" tone="muted" /> · +{roiPercent(item.roi)} ROI
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] text-[#978a73]">Qty</span>
                    <input
                      type="number"
                      min={1}
                      max={item.qty}
                      value={qty}
                      onChange={e => setBasketQty(item.id, Number(e.target.value), item.qty)}
                      className="fv-inset w-16 h-7 px-2 rounded-[6px] text-xs text-[#f1efe9] text-right tabular focus:outline-none"
                    />
                    {qty < item.qty && (
                      <button
                        type="button"
                        onClick={() => setBasketQty(item.id, item.qty, item.qty)}
                        className="fv-btn-ghost px-2 h-7 rounded-[6px] text-[11px] font-medium cursor-pointer"
                        title={`Set to max listed (${item.qty})`}
                      >
                        Max
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-3 tabular text-right">
                    <div>
                      <div className="text-[10px] text-[#6e6354]">Buy</div>
                      <Money value={buyCost} size="sm" />
                    </div>
                    <div>
                      <div className="text-[10px] text-[#6e6354]">Back</div>
                      <Money value={goldBack} size="sm" tone="gold" />
                    </div>
                    <div className="min-w-[76px]">
                      <div className="text-[10px] text-[#7fd693]">Profit</div>
                      <Money value={netProfit} size="sm" sign="+" tone="positive" />
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleBasketItem(item)}
                      title="Remove from shopping list"
                      aria-label={`Remove ${item.name}`}
                      className="p-1 rounded-[5px] text-[#6e6354] hover:text-[#f07a62] hover:bg-[#f07a62]/10 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      <section className="fv-panel overflow-hidden">
        <div className="p-3 border-b border-[rgba(214,177,120,0.10)] flex flex-wrap items-center gap-2 text-xs text-[#978a73]">
          <div className="fv-inset rounded-[6px] flex items-center gap-2 px-2.5 h-8 flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-[#978a73] shrink-0" />
            <input
              type="search"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Search reverse flips by name or ID…"
              className="w-full bg-transparent text-xs text-[#f1efe9] placeholder:text-[#6e6354] focus:outline-none"
            />
          </div>
          <label className="inline-flex items-center gap-1.5">
            <span>Min profit (c)</span>
            <input
              type="number"
              min={1}
              step="1"
              value={minProfit}
              onChange={e => setMinProfit(e.target.value)}
              className="fv-inset w-20 h-8 px-2 rounded-[6px] text-xs text-[#f1efe9] tabular focus:outline-none"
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
            <span>Max AH (g)</span>
            <input
              type="number"
              min={0}
              step="0.05"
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
          <table className="w-full border-collapse min-w-[790px]">
            <thead>
              <tr className="fv-table-head text-[11px] font-semibold uppercase tracking-wider text-[#978a73]">
                <th className="py-2.5 pl-4 pr-1 text-left w-[42px]">
                  <span className="sr-only">Select</span>
                  <ShoppingCart className="w-3.5 h-3.5 text-[#978a73]" />
                </th>
                <th className="py-2.5 pl-2 pr-3 text-left">
                  <button type="button" onClick={() => toggleSort("name")} className="hover:text-[#e5be67] cursor-pointer">
                    Item {sort === "name" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-2.5 px-3 text-right w-[130px]">
                  <button type="button" onClick={() => toggleSort("ah")} className="hover:text-[#e5be67] cursor-pointer">
                    {isBw ? "BW Buyout" : "AH Buyout"} {sort === "ah" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-2.5 px-3 text-right w-[130px]">
                  <button type="button" onClick={() => toggleSort("sell")} className="hover:text-[#e5be67] cursor-pointer">
                    Vendor Pays {sort === "sell" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-2.5 px-3 text-right w-[135px]">
                  <button type="button" onClick={() => toggleSort("profit")} className="hover:text-[#e5be67] cursor-pointer">
                    Profit / Unit {sort === "profit" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th
                  className="py-2.5 px-3 text-right w-[145px]"
                  title="Upper bound if all listed units were priced at the lowest floor — verify stack price in game"
                >
                  <button type="button" onClick={() => toggleSort("totalProfit")} className="hover:text-[#e5be67] cursor-pointer">
                    Up To (Floor) {sort === "totalProfit" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-2.5 px-3 text-right w-[90px]">
                  <button type="button" onClick={() => toggleSort("roi")} className="hover:text-[#e5be67] cursor-pointer">
                    ROI {sort === "roi" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-2.5 pl-1 pr-3 w-8" />
              </tr>
            </thead>
            <tbody>
              {!visible.length ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-xs text-[#978a73]">
                    No {isBw ? "Blackwater" : "Horde"} AH listings are below verified vendor sellback values in this scan.
                  </td>
                </tr>
              ) : (
                visible.map(item => {
                  const open = expandedId === item.id;
                  const selected = basket[item.id] !== undefined;
                  return (
                    <Fragment key={item.id}>
                      <tr
                        onClick={() => setExpandedId(open ? null : item.id)}
                        className={`fv-row cursor-pointer ${open ? "fv-row-open" : ""} ${
                          selected ? "bg-[#e5be67]/[0.05]" : ""
                        }`}
                      >
                        <td
                          className="py-2 pl-4 pr-1 align-middle"
                          onClick={e => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => toggleBasketItem(item)}
                            aria-label={selected ? `Remove ${item.name} from shopping list` : `Add ${item.name} to shopping list`}
                            className={`w-4.5 h-4.5 rounded-[4px] border flex items-center justify-center cursor-pointer transition-colors ${
                              selected
                                ? "bg-[#e5be67] border-[#e5be67] text-[#0d0b09]"
                                : "bg-[#0d0b09] border-[rgba(214,177,120,0.24)] hover:border-[#e5be67]/70"
                            }`}
                          >
                            {selected && <Check className="w-3 h-3 stroke-[3]" />}
                          </button>
                        </td>
                        <td className="py-2 pl-2 pr-3">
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
                                <span className={`font-ui text-[13px] font-semibold leading-snug truncate ${rarityTextClass(item.quality)}`}>
                                  {item.name}
                                </span>
                                {item.depthTier === "deep" ? (
                                  <span
                                    title="Market value (cheapest 15% of stock) is at or below vendor sellback — deep profitable stock"
                                    className="px-1.5 py-[1px] rounded-[4px] text-[10px] font-medium bg-[#7fd693]/12 text-[#7fd693] border border-[#7fd693]/30"
                                  >
                                    Deep stock
                                  </span>
                                ) : (
                                  <span
                                    title="Only a thin slice (<15% of listed units) is priced below vendor sellback"
                                    className="px-1.5 py-[1px] rounded-[4px] text-[10px] font-medium bg-[#e5be67]/12 text-[#e5be67] border border-[#e5be67]/30"
                                  >
                                    Thin snipe
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-[#978a73]">
                                #{item.id} <span className="fv-sep" /> {item.itemClass} <span className="fv-sep" />{" "}
                                {item.qty.toLocaleString()} listed
                                {item.estCheapQty && item.estCheapQty < item.qty
                                  ? ` (~${item.estCheapQty} cheap)`
                                  : ""}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-2 px-3 text-right align-middle whitespace-nowrap">
                          {isBw ? (
                            <div className="inline-flex flex-col min-w-[136px] ml-auto">
                              <div className="rounded-[6px] bg-[#0d0b09] border border-[rgba(214,177,120,0.16)] divide-y divide-[rgba(214,177,120,0.10)] overflow-hidden">
                                <div
                                  title="Blackwater (BW) neutral AH buyout (0% buyer fee)"
                                  className="flex items-center justify-between gap-2 px-2 py-[3px] border-l-2 border-l-[#e5be67]/75"
                                >
                                  <span className="text-[9.5px] font-bold tracking-wider uppercase text-[#e5be67] leading-none shrink-0">
                                    BW
                                  </span>
                                  <Money value={item.ah} size="xs" tone="gold" />
                                </div>
                                <div
                                  title="EU PvP Horde AH reference floor"
                                  className="flex items-center justify-between gap-2 px-2 py-[3px] border-l-2 border-l-[#f07a62]/65"
                                >
                                  <span className="text-[9.5px] font-bold tracking-wider uppercase text-[#c48d85] leading-none shrink-0">
                                    H
                                  </span>
                                  <Money value={houseFloors?.get(item.id)?.horde ?? null} size="xs" tone="muted" />
                                </div>
                              </div>
                            </div>
                          ) : (
                            <DualHousePrice
                              hordeFloor={item.ah}
                              bwFloor={houseFloors?.get(item.id)?.neutral}
                              bwMeta={bwMetaMap?.get(item.id) ?? null}
                              mode="buy"
                            />
                          )}
                        </td>
                        <td className="py-2 px-3 text-right align-middle"><Money value={item.sell} /></td>
                        <td className="py-2 px-3 text-right align-middle">
                          <Money value={item.profit} sign="+" tone="positive" />
                        </td>
                        <td className="py-2 px-3 text-right align-middle">
                          <Money value={item.totalProfit} tone="gold" size="sm" />
                          <div className="text-[10.5px] text-[#6e6354] tabular">up to {item.qty}×</div>
                        </td>
                        <td className="py-2 px-3 text-right align-middle text-xs font-semibold text-[#7fd693] tabular">
                          +{roiPercent(item.roi)}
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
                          <td colSpan={8} className="p-0">
                            <div className="fv-det px-4 py-3.5 space-y-3 text-xs">
                              <div className="flex flex-wrap items-center gap-6">
                                {isBw ? (
                                  <>
                                    <div>
                                      <div className="text-[10.5px] uppercase tracking-wider text-[#e5be67]">Blackwater AH</div>
                                      <div className="mt-0.5"><Money value={item.ah} size="sm" tone="gold" /></div>
                                    </div>
                                    <div>
                                      <div className="text-[10.5px] uppercase tracking-wider text-[#f07a62]">Horde AH</div>
                                      <div className="mt-0.5">
                                        <Money
                                          value={houseFloors?.get(item.id)?.horde ?? null}
                                          size="sm"
                                          emptyText="Not listed"
                                        />
                                      </div>
                                    </div>
                                  </>
                                ) : (
                                  <>
                                    <div>
                                      <div className="text-[10.5px] uppercase tracking-wider text-[#f07a62]">Horde AH</div>
                                      <div className="mt-0.5"><Money value={item.ah} size="sm" /></div>
                                    </div>
                                    <div>
                                      <div className="text-[10.5px] uppercase tracking-wider text-[#e5be67]">Blackwater</div>
                                      <div className="mt-0.5">
                                        <Money
                                          value={houseFloors?.get(item.id)?.neutral ?? null}
                                          size="sm"
                                          tone="gold"
                                          emptyText="Not listed"
                                        />
                                      </div>
                                    </div>
                                  </>
                                )}
                                <div>
                                  <div className="text-[10.5px] uppercase tracking-wider text-[#7fd693]">NPC Sellback</div>
                                  <div className="mt-0.5"><Money value={item.sell} size="sm" /></div>
                                </div>
                              </div>
                              <div className="flex flex-wrap items-center justify-between gap-3">
                                <p className="text-[#cdbfa7] max-w-xl">
                                  Verify stack size and buyout in game — feed reports the lowest per-unit floor.
                                </p>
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
                                  <button
                                    type="button"
                                    onClick={() => onToggleIgnored(item.id)}
                                    className="fv-btn-ghost h-8 px-2.5 rounded-[6px] text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <EyeOff className="w-3.5 h-3.5" />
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

        <div className="flex items-center justify-between px-4 py-2.5 border-t border-[rgba(214,177,120,0.10)] text-xs text-[#978a73]">
          <span>Showing {visible.length} of {filtered.length} reverse flips</span>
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
