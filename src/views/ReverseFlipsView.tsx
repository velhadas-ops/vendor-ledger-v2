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
import { DualHousePrice } from "../components/DualHousePrice.tsx";
import { CopyButton } from "../components/CopyButton.tsx";
import { DeskHero } from "../components/DeskHero.tsx";
import { ItemIcon, rarityTextClass } from "../components/ItemIcon.tsx";
import { Money } from "../components/Money.tsx";
import { CATEGORY_ICONS, DESK_ICONS, HOUSE_ICONS, WowIcon } from "../components/WowIcon.tsx";

interface ReverseFlipsViewProps {
  items: ReverseOpportunityItem[];
  bwItems?: ReverseOpportunityItem[];
  houseFloors?: Map<number, Partial<Record<HouseKey, number>>>;
  bwMetaMap?: Map<number, import("../domain/history.ts").BwHouseMeta>;
  watchlistSet: ReadonlySet<number>;
  ignoredSet: ReadonlySet<number>;
  onToggleWatchlist: (id: number) => void;
  onToggleIgnored: (id: number) => void;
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
  onToggleIgnored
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
  // Persisted shopping basket scoped per house: maps itemId -> chosen quantity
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
        // Default to realistic cheap-stack estimate so thin snipes don't overstate profit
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

  return (
    <div className="space-y-4">
      <DeskHero
        icon={DESK_ICONS.reverse}
        eyebrow="INSTANT VENDOR SELLBACK"
        eyebrowRight={isBw ? "EU PVP BLACKWATER (BW)" : "EU PVP HORDE"}
        title="AH to vendor"
        description={
          isBw
            ? "Blackwater (neutral) AH listings priced below their verified WoW Forever client vendor sellback price. 0% buyer fee & 0% vendor cut — instant risk-free copper once verified in game."
            : "Horde AH listings priced below their verified WoW Forever client vendor sellback price. Zero AH cut — instant risk-free copper once verified in game."
        }
        accentRgba="rgba(240,154,98,0.12)"
        actions={
          <>
            {basketTotals.count > 0 ? (
              <CopyButton
                text={basketShoppingList}
                label={`Copy list (${basketTotals.count}) for Auctionator`}
                size="sm"
              />
            ) : (
              filtered.length > 0 && (
                <CopyButton text={snipeShoppingList} label="Copy top 25 for Auctionator" size="sm" />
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
              className="fv-btn-ghost h-8 px-3 rounded-[8px] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
          </>
        }
      >
        <div className="fv-stat-strip grid-cols-2 lg:grid-cols-4 mt-5">
          <div className="fv-stat-cell px-4 py-3">
            <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#909aa8]">REVERSE FLIPS</div>
            <div className="text-[21px] font-bold text-[#8fd494] mt-0.5 tabular">{filtered.length.toLocaleString()}</div>
            <div className="text-[11px] text-[#667080]">{activeTotalCount.toLocaleString()} total below sellback</div>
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
      </DeskHero>

      <div className="flex flex-wrap items-center gap-1.5">
        <div className="fv-inset rounded-[9px] p-1 inline-flex items-center gap-1 mr-1">
          <button
            type="button"
            onClick={() => setBuyHouse("horde")}
            className={`h-7 px-2.5 rounded-[7px] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
              buyHouse === "horde" ? "fv-pill-active" : "text-[#909aa8] hover:text-[#f1efe9]"
            }`}
          >
            <WowIcon icon={HOUSE_ICONS.horde} size={14} ring="none" className="rounded-[3px]!" />
            <span>Horde AH</span>
            <span className="px-1.5 py-[1px] rounded-full text-[10px] font-bold bg-black/30 text-[#c5cbd6] tabular">
              {hordeTabCount}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setBuyHouse("neutral")}
            title="Buy below-vendor listings on Blackwater AH (0% buyer fee) and vendor straight to the goblin NPC"
            className={`h-7 px-2.5 rounded-[7px] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
              buyHouse === "neutral" ? "fv-pill-active" : "text-[#909aa8] hover:text-[#f1efe9]"
            }`}
          >
            <WowIcon icon={HOUSE_ICONS.neutral} size={14} ring="none" className="rounded-[3px]!" />
            <span>Blackwater (BW)</span>
            <span className="px-1.5 py-[1px] rounded-full text-[10px] font-bold bg-black/30 text-[#f3c95f] tabular">
              {bwTabCount}
            </span>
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
            className={`h-[34px] pl-2 pr-3 rounded-[8px] inline-flex items-center gap-2 font-ui text-[12.5px] font-semibold cursor-pointer ${
              category === key ? "fv-pill-active" : "fv-pill"
            }`}
          >
            <WowIcon icon={CATEGORY_ICONS[key]} size={20} ring={category === key ? "gold" : "bronze"} />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* Interactive Shopping List & Profit Calculator */}
      <section
        className={`fv-panel overflow-hidden ${
          basketTotals.count > 0 ? "border-[rgba(243,201,95,0.35)]" : ""
        }`}
      >
        <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 border-b border-[rgba(168,186,206,0.12)]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-[8px] bg-[#f3c95f]/12 border border-[#f3c95f]/30 flex items-center justify-center shrink-0">
              <ShoppingCart className="w-4 h-4 text-[#f3c95f]" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-ui text-[13.5px] font-bold text-[#f1efe9]">
                  Shopping List
                </span>
                {basketTotals.count > 0 ? (
                  <span className="px-2 py-0.5 rounded-[5px] text-[11px] font-semibold bg-[#f3c95f]/15 text-[#ffdf8e] border border-[#f3c95f]/35 tabular">
                    {basketTotals.count} item{basketTotals.count === 1 ? "" : "s"} · {basketTotals.units.toLocaleString()} units
                  </span>
                ) : (
                  <span className="text-xs text-[#909aa8]">
                    Select items below to calculate total AH cost, gold back from vendor, and export a price-capped Auctionator buy list
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {basketTotals.count === 0 ? (
              <button
                type="button"
                disabled={!filtered.length}
                onClick={() => selectTopN(5)}
                className="fv-btn-ghost h-8 px-3 rounded-[8px] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                <Check className="w-3.5 h-3.5 text-[#8fd494]" />
                Select top 5
              </button>
            ) : (
              <>
                <CopyButton
                  text={basketShoppingList}
                  label={`Copy for Auctionator (${basketTotals.count})`}
                  size="sm"
                />
                <button
                  type="button"
                  onClick={clearBasket}
                  className="fv-btn-ghost h-8 px-2.5 rounded-[8px] text-xs font-semibold inline-flex items-center gap-1 text-[#909aa8] hover:text-[#f07a62] cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Clear
                </button>
              </>
            )}
          </div>
        </div>

        {basketTotals.count > 0 && (
          <div className="p-4 space-y-3">
            <div className="fv-stat-strip grid-cols-1 sm:grid-cols-3">
              <div className="fv-stat-cell px-4 py-2.5">
                <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#909aa8]">TOTAL BUY COST (AH)</div>
                <div className="mt-1"><Money value={basketTotals.buyCost} size="lg" /></div>
                <div className="text-[11px] text-[#667080]">At current floor · capped below vendor</div>
              </div>
              <div className="fv-stat-cell px-4 py-2.5">
                <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#909aa8]">TOTAL GOLD BACK (VENDOR)</div>
                <div className="mt-1"><Money value={basketTotals.goldBack} size="lg" tone="gold" /></div>
                <div className="text-[11px] text-[#667080]">Instant 0%-cut payout at any NPC</div>
              </div>
              <div className="fv-stat-cell px-4 py-2.5">
                <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#8fd494]">TOTAL NET PROFIT</div>
                <div className="mt-1 flex items-baseline gap-2">
                  <Money value={basketTotals.netProfit} size="lg" sign="+" tone="positive" />
                  <span className="text-xs font-bold text-[#8fd494] tabular">+{roiPercent(basketTotals.roi)}</span>
                </div>
                <div className="text-[11px] text-[#667080]">Auctionator import caps every item &lt; vendor price</div>
              </div>
            </div>

            <div className="space-y-1.5 max-h-[220px] overflow-y-auto pr-1">
              {basketEntries.map(({ item, qty, buyCost, goldBack, netProfit }) => (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-[8px] bg-[#0c0f14] border border-[rgba(168,186,206,0.12)] text-xs"
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <ItemIcon icon={item.icon} quality={item.quality} category={item.category} size="sm" />
                    <div className="min-w-0">
                      <div className={`font-ui font-semibold truncate ${rarityTextClass(item.quality)}`}>
                        {item.name}
                      </div>
                      <div className="text-[10.5px] text-[#667080] tabular">
                        Buy &lt; <Money value={item.sell} size="sm" tone="muted" /> · +{roiPercent(item.roi)} ROI
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] text-[#909aa8]">Qty</span>
                    <input
                      type="number"
                      min={1}
                      max={item.qty}
                      value={qty}
                      onChange={e => setBasketQty(item.id, Number(e.target.value), item.qty)}
                      className="fv-inset w-16 h-7 px-2 rounded-[6px] text-[#f1efe9] text-right tabular focus:outline-none"
                    />
                    {qty < item.qty && (
                      <button
                        type="button"
                        onClick={() => setBasketQty(item.id, item.qty, item.qty)}
                        className="px-1.5 h-7 rounded-[5px] text-[10.5px] font-semibold bg-[#171c24] text-[#909aa8] hover:text-[#ffdf8e] border border-[rgba(168,186,206,0.18)] cursor-pointer"
                        title={`Set to max listed (${item.qty})`}
                      >
                        Max
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-3 tabular text-right">
                    <div>
                      <div className="text-[10px] text-[#667080]">Buy</div>
                      <Money value={buyCost} size="sm" />
                    </div>
                    <div>
                      <div className="text-[10px] text-[#667080]">Back</div>
                      <Money value={goldBack} size="sm" tone="gold" />
                    </div>
                    <div className="min-w-[78px]">
                      <div className="text-[10px] text-[#8fd494]">Profit</div>
                      <Money value={netProfit} size="sm" sign="+" tone="positive" />
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleBasketItem(item)}
                      title="Remove from shopping list"
                      aria-label={`Remove ${item.name}`}
                      className="p-1 rounded-[5px] text-[#667080] hover:text-[#f07a62] hover:bg-[#f07a62]/10 cursor-pointer"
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
          <table className="w-full border-collapse min-w-[790px]">
            <thead>
              <tr className="fv-table-head text-[10.5px] font-bold uppercase tracking-[0.12em] text-[#909aa8]">
                <th className="py-3 pl-4 pr-1 text-left w-[42px]">
                  <span className="sr-only">Select</span>
                  <ShoppingCart className="w-3.5 h-3.5 text-[#909aa8]" />
                </th>
                <th className="py-3 pl-2 pr-3 text-left">
                  <button type="button" onClick={() => toggleSort("name")} className="hover:text-[#ffdf8e] cursor-pointer">
                    ITEM {sort === "name" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-3 px-3 text-right w-[130px]">
                  <button type="button" onClick={() => toggleSort("ah")} className="hover:text-[#ffdf8e] cursor-pointer">
                    {isBw ? "BW BUYOUT" : "AH BUYOUT"} {sort === "ah" ? (direction === "asc" ? "↑" : "↓") : ""}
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
                  <td colSpan={8} className="py-12 text-center text-sm text-[#909aa8]">
                    No {isBw ? "Blackwater (BW)" : "Horde"} AH listings are below verified vendor sellback values in this scan.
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
                          selected ? "bg-[#f3c95f]/[0.05]" : ""
                        }`}
                      >
                        <td
                          className="py-2.5 pl-4 pr-1 align-middle"
                          onClick={e => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => toggleBasketItem(item)}
                            aria-label={selected ? `Remove ${item.name} from shopping list` : `Add ${item.name} to shopping list`}
                            className={`w-5 h-5 rounded-[5px] border flex items-center justify-center cursor-pointer transition-colors ${
                              selected
                                ? "bg-[#f3c95f] border-[#f3c95f] text-[#0c0f14]"
                                : "bg-[#12161e] border-[rgba(168,186,206,0.28)] hover:border-[#f3c95f]/70"
                            }`}
                          >
                            {selected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                          </button>
                        </td>
                        <td className="py-2.5 pl-2 pr-3">
                          <div
                            data-item-id={item.id}
                            data-item-name={item.name}
                            data-item-quality={item.quality}
                            data-item-icon={item.icon}
                            className="flex items-center gap-3 min-w-0"
                          >
                            <ItemIcon icon={item.icon} quality={item.quality} category={item.category} />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className={`font-ui text-[13.5px] font-semibold leading-snug truncate ${rarityTextClass(item.quality)}`}>
                                  {item.name}
                                </span>
                                {item.depthTier === "deep" ? (
                                  <span
                                    title="Market value (cheapest 15% of stock) is at or below vendor sellback — deep profitable stock"
                                    className="px-1.5 py-[1px] rounded-[4px] text-[10px] font-bold bg-[#8fd494]/16 text-[#9ee0ad] border border-[#8fd494]/40"
                                  >
                                    Deep stock
                                  </span>
                                ) : (
                                  <span
                                    title="Only a thin slice (<15% of listed units) is priced below vendor sellback — expect fewer units than total listed"
                                    className="px-1.5 py-[1px] rounded-[4px] text-[10px] font-semibold bg-[#f3c95f]/12 text-[#ffdf8e] border border-[#f3c95f]/30"
                                  >
                                    Thin snipe
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-[#909aa8]">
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
                              <div className="rounded-[6px] bg-[#0c1017]/90 border border-[rgba(168,186,206,0.12)] divide-y divide-[rgba(168,186,206,0.07)] overflow-hidden">
                                <div
                                  title="Blackwater (BW) neutral AH buyout (0% buyer fee)"
                                  className="flex items-center justify-between gap-2 px-2 py-[3px] border-l-2 border-l-[#e0ad4a]/80"
                                >
                                  <span className="text-[9.5px] font-bold tracking-wider uppercase text-[#e0ad4a] leading-none shrink-0">
                                    BW
                                  </span>
                                  <Money value={item.ah} size="xs" tone="gold" />
                                </div>
                                <div
                                  title="EU PvP Horde AH reference floor"
                                  className="flex items-center justify-between gap-2 px-2 py-[3px] border-l-2 border-l-[#b85249]/65"
                                >
                                  <span className="text-[9.5px] font-bold tracking-wider uppercase text-[#b88985] leading-none shrink-0">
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
                          <td colSpan={8} className="p-0">
                            <div className="fv-det px-5 py-4 space-y-3 text-xs">
                              <div className="flex flex-wrap items-center gap-6">
                                {isBw ? (
                                  <>
                                    <div>
                                      <div className="text-[10px] uppercase tracking-wider text-[#e0ad4a]">Blackwater AH</div>
                                      <div className="mt-0.5"><Money value={item.ah} size="sm" tone="gold" /></div>
                                    </div>
                                    <div>
                                      <div className="text-[10px] uppercase tracking-wider text-[#e0503f]">Horde AH</div>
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
                                      <div className="text-[10px] uppercase tracking-wider text-[#e0503f]">Horde AH</div>
                                      <div className="mt-0.5"><Money value={item.ah} size="sm" /></div>
                                    </div>
                                    <div>
                                      <div className="text-[10px] uppercase tracking-wider text-[#e0ad4a]">Blackwater (BW)</div>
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
                                  <div className="text-[10px] uppercase tracking-wider text-[#8fd494]">NPC Sellback</div>
                                  <div className="mt-0.5"><Money value={item.sell} size="sm" /></div>
                                </div>
                              </div>
                              <div className="flex flex-wrap items-center justify-between gap-4">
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
