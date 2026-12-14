import { Fragment, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronDown,
  Download,
  ExternalLink,
  EyeOff,
  Minus,
  Plus,
  RotateCcw,
  Search,
  Star,
  Store
} from "lucide-react";
import {
  buildCraftingDeals,
  CRAFTING_HOUSES,
  CRAFTING_PROFESSIONS,
  filterCraftingDeals,
  isCraftingDealLiquid
} from "../domain/crafting.ts";
import { buildAuctionatorSearchList, downloadCsv } from "../domain/csv.ts";
import { getDurotarFavorInfo } from "../domain/durotarSupply.ts";
import type { ItemHistorySummary } from "../domain/history.ts";
import { copper, speedLabel, stockDaysText } from "../domain/money.ts";
import type {
  AuctionScan,
  CraftingDeal,
  CraftingHouseKey,
  CraftingProfession,
  CraftingRecipeFeed,
  HouseKey,
  HouseScans,
  ItemCatalog,
  SellbackCatalog,
  VendorCatalog
} from "../domain/types.ts";
import { useSessionState } from "../hooks/useSessionState.ts";
import { AnomalyBadge } from "../components/AnomalyBadge.tsx";
import { DualHousePrice } from "../components/DualHousePrice.tsx";
import { CopyButton } from "../components/CopyButton.tsx";
import { DeskHero } from "../components/DeskHero.tsx";
import { ItemIcon, rarityTextClass } from "../components/ItemIcon.tsx";
import { Money } from "../components/Money.tsx";
import { ProfitCell } from "../components/ProfitCell.tsx";
import { StockSpeed } from "../components/StockSpeed.tsx";
import { VendorBadge } from "../components/VendorBadge.tsx";
import { DESK_ICONS, HOUSE_ICONS, PROFESSION_ICONS, WowIcon } from "../components/WowIcon.tsx";

interface CraftingViewProps {
  recipeData: CraftingRecipeFeed | null;
  recipeLoading: boolean;
  recipeError: string;
  onlineScan: AuctionScan | null;
  activeScan?: AuctionScan | null;
  isLocalLiveScan?: boolean;
  houseScans: HouseScans | null;
  houseFloors: Map<number, Partial<Record<HouseKey, number>>>;
  historyMap?: Map<number, ItemHistorySummary>;
  bwMetaMap?: Map<number, import("../domain/history.ts").BwHouseMeta>;
  localScan: AuctionScan | null;
  itemCatalog: ItemCatalog | null;
  vendors: VendorCatalog | null;
  sellbacks: SellbackCatalog | null;
  honoredDiscount: boolean;
  useVendorReagents: boolean;
  hideSpikes: boolean;
  onToggleVendorReagents: () => void;
  watchlistSet: ReadonlySet<number>;
  ignoredSet: ReadonlySet<number>;
  onToggleWatchlist: (id: number) => void;
  onToggleIgnored: (id: number) => void;
  myProfessions: Partial<Record<CraftingProfession, number>>;
  onSetProfessionSkill: (prof: CraftingProfession, skill: number | null) => void;
  onOpenDurotarGuide?: () => void;
}

type SortKey = "profit" | "dailyPotential" | "roi" | "demand" | "stockDays" | "cost" | "floor" | "name";

const PROF_ORDER: (CraftingProfession | "all")[] = [
  "all",
  "alchemy",
  "blacksmithing",
  "enchanting",
  "engineering",
  "leatherworking",
  "tailoring",
  "cooking",
  "first-aid",
  "mining"
];

function cooldownText(hours: number): string {
  return hours % 24 === 0 ? `${hours / 24}d cd` : `${hours}h cd`;
}

function RecipeExpandedDetail({
  deal,
  vendors,
  houseFloors,
  isWatched,
  isIgnored,
  onToggleWatchlist,
  onToggleIgnored
}: {
  deal: CraftingDeal;
  vendors: VendorCatalog | null;
  houseFloors: Map<number, Partial<Record<HouseKey, number>>>;
  isWatched: boolean;
  isIgnored: boolean;
  onToggleWatchlist: (id: number) => void;
  onToggleIgnored: (id: number) => void;
}) {
  const [crafts, setCrafts] = useState(1);
  const totalCost = deal.cost !== null ? deal.cost * crafts : null;
  const totalNet = deal.net !== null ? deal.net * crafts : null;
  const totalProfit = deal.profit !== null ? deal.profit * crafts : null;

  const shoppingListText = deal.materials
    .map(m => `${m.quantity * crafts}x ${m.name} (${m.priceSource === "vendor" ? "Vendor" : "AH"})`)
    .join("\n");

  const auctionatorString = buildAuctionatorSearchList(
    `Craft: ${deal.name}`,
    deal.materials.filter(m => m.priceSource !== "vendor").map(m => m.name)
  );

  return (
    <div className="fv-det px-5 py-5">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Materials & Batch Calculator */}
        <div className="lg:col-span-7 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="text-[10.5px] font-bold tracking-[0.15em] uppercase text-[#c9a36b]">
                MATERIALS
              </span>
              <span className="text-xs text-[#667080] ml-2">
                for {crafts} {crafts === 1 ? "craft" : "crafts"} ({crafts * deal.yieldQty} output)
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <div className="inline-flex items-center rounded-[7px] fv-inset p-0.5">
                <button
                  type="button"
                  onClick={() => setCrafts(c => Math.max(1, c - 1))}
                  className="p-1 text-[#c5cbd6] hover:text-[#ffdf8e] cursor-pointer"
                  aria-label="Decrease crafts"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <input
                  type="number"
                  min={1}
                  max={999}
                  value={crafts}
                  onChange={e => setCrafts(Math.max(1, Math.min(999, Number(e.target.value) || 1)))}
                  className="w-11 text-center text-xs font-bold bg-transparent text-[#f1efe9] focus:outline-none tabular"
                  aria-label="Number of crafts"
                />
                <button
                  type="button"
                  onClick={() => setCrafts(c => Math.min(999, c + 1))}
                  className="p-1 text-[#c5cbd6] hover:text-[#ffdf8e] cursor-pointer"
                  aria-label="Increase crafts"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
              {[1, 5, 20, 100].map(preset => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setCrafts(preset)}
                  className={`px-2 py-1 rounded-[6px] text-[11px] font-semibold cursor-pointer ${
                    crafts === preset ? "fv-pill-active" : "fv-pill"
                  }`}
                >
                  ×{preset}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-[8px] bg-[#0c0f14]/70 border border-[rgba(168,186,206,0.12)] divide-y divide-[rgba(168,186,206,0.07)]">
            {deal.materials.map((mat, idx) => (
              <div key={`${mat.id}-${idx}`} className="flex items-center justify-between gap-3 px-3 py-2">
                <div
                  data-item-id={mat.id}
                  data-item-name={mat.name}
                  data-item-quality={1}
                  data-item-icon={mat.icon}
                  className="flex items-center gap-2.5 min-w-0"
                >
                  <ItemIcon icon={mat.icon} quality={1} size="sm" />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-xs font-bold text-[#ffdf8e] tabular">{mat.quantity * crafts}×</span>
                      <a
                        href={`https://umbralmarket.com/forever/item/${mat.id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[13px] font-medium text-[#f1efe9] hover:text-[#ffdf8e] hover:underline truncate"
                      >
                        {mat.name}
                      </a>
                      {mat.priceSource === "vendor" && (
                        <span
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-[#8fd494]/12 text-[#8fd494] border border-[#8fd494]/30"
                          title={
                            mat.ahUnitPrice
                              ? `Vendor cheaper than AH floor`
                              : `Bought from vendor (unlisted on AH)`
                          }
                        >
                          <Store className="w-2.5 h-2.5" />
                          Vendor
                        </span>
                      )}
                      {mat.priceSource === "ah" &&
                        deal.house !== "neutral" &&
                        mat.unitPrice !== null &&
                        (() => {
                          const bhFloor = houseFloors.get(mat.id)?.neutral;
                          const unitSave = bhFloor ? mat.unitPrice - bhFloor : 0;
                          if (!bhFloor || unitSave < 500) return null;
                          return (
                            <span
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-[#e0ad4a]/14 text-[#ffdf8e] border border-[#e0ad4a]/35"
                              title={`Blackwater floor is ${copper(bhFloor)} vs Horde ${copper(mat.unitPrice)} — save ${copper(unitSave * mat.quantity * crafts)} on this batch`}
                            >
                              BH saves {copper(unitSave * mat.quantity * crafts)}
                            </span>
                          );
                        })()}
                    </div>
                    <div className="text-[11px] text-[#667080]">
                      {mat.priceSource === "vendor"
                        ? "Vendor supply"
                        : mat.listedQty > 0
                          ? `${mat.listedQty.toLocaleString()} listed on ${CRAFTING_HOUSES[deal.house]}`
                          : mat.missingReason || "No AH listing"}
                    </div>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  {mat.subtotal !== null ? (
                    <>
                      <Money value={mat.subtotal * crafts} size="sm" />
                      {mat.quantity * crafts > 1 && mat.unitPrice !== null && (
                        <div className="text-[10.5px] text-[#667080]">
                          <Money value={mat.unitPrice} size="sm" tone="muted" /> ea
                        </div>
                      )}
                    </>
                  ) : (
                    <span className="text-xs text-[#f07a62]">{mat.missingReason || "No price"}</span>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Totals Summary */}
          <div className="rounded-[8px] bg-[#12161d] border border-[rgba(168,186,206,0.14)] px-3.5 py-2.5 space-y-1.5 text-xs">
            <div className="flex justify-between text-[#909aa8]">
              <span>Materials total</span>
              <Money value={totalCost} size="sm" />
            </div>
            <div className="flex justify-between text-[#909aa8]">
              <span>
                {deal.vendorBeatsAh
                  ? `Vendor sellback (${crafts * deal.yieldQty}× · 0% cut)`
                  : `Sells for, after ${deal.cutPercent}% cut (${crafts * deal.yieldQty}×)`}
              </span>
              <Money value={totalNet} size="sm" />
            </div>
            <div className="flex justify-between items-baseline pt-1.5 border-t border-[rgba(168,186,206,0.11)] font-bold text-[#f1efe9]">
              <span>Net profit ({crafts === 1 ? "per craft" : `${crafts} crafts`})</span>
              <Money
                value={totalProfit}
                sign={totalProfit != null && totalProfit > 0 ? "+" : totalProfit != null && totalProfit < 0 ? "−" : ""}
                tone={totalProfit != null && totalProfit > 0 ? "positive" : totalProfit != null && totalProfit < 0 ? "negative" : "muted"}
                size="md"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <CopyButton text={shoppingListText} label="Copy shopping list" size="sm" />
            {deal.materials.some(m => m.priceSource !== "vendor") && (
              <CopyButton text={auctionatorString} label="Copy for Auctionator" size="sm" />
            )}
          </div>
        </div>

        {/* Right: Selling Signals & Recipe Source */}
        <div className="lg:col-span-5 lg:border-l lg:border-[rgba(168,186,206,0.12)] lg:pl-6 space-y-4">
          <div>
            <span className="text-[10.5px] font-bold tracking-[0.15em] uppercase text-[#c9a36b]">
              SELLING SIGNALS
            </span>
            <span className="text-xs text-[#667080] ml-2">per unit on {CRAFTING_HOUSES[deal.house]}</span>
          </div>

          <dl className="divide-y divide-[rgba(168,186,206,0.07)] text-xs">
            <div className="flex justify-between py-1.5">
              <dt className="text-[#909aa8]">Cheapest buyout</dt>
              <dd><Money value={deal.floor} size="sm" emptyText="Not listed" /></dd>
            </div>
            <div className="flex justify-between py-1.5">
              <dt className="text-[#e0ad4a] font-semibold">Blackwater (BW) floor</dt>
              <dd>
                <Money
                  value={deal.productId ? houseFloors.get(deal.productId)?.neutral : null}
                  size="sm"
                  tone="gold"
                  emptyText="Not listed"
                />
              </dd>
            </div>
            <div className="flex justify-between py-1.5">
              <dt className="text-[#909aa8]">Market value</dt>
              <dd><Money value={deal.market} size="sm" tone="muted" /></dd>
            </div>
            {deal.med14d && (
              <div className="flex justify-between py-1.5">
                <dt className="text-[#909aa8]">14-day median (Horde)</dt>
                <dd><Money value={deal.med14d} size="sm" tone="gold" /></dd>
              </div>
            )}
            {deal.deposit24h && !deal.vendorBeatsAh && (
              <div className="flex justify-between py-1.5">
                <dt className="text-[#909aa8]">
                  24h AH deposit{deal.house === "neutral" ? " (BW 3×)" : ""}
                </dt>
                <dd>
                  <Money
                    value={deal.deposit24h}
                    size="sm"
                    tone={deal.demand !== null && deal.demand < 0.5 && deal.deposit24h >= 5000 ? "negative" : "muted"}
                  />
                </dd>
              </div>
            )}
            <div className="flex justify-between py-1.5">
              <dt className="text-[#909aa8]">On sale now</dt>
              <dd className="text-[#f1efe9] tabular">{deal.stockQty !== null ? `${deal.stockQty.toLocaleString()} units` : "—"}</dd>
            </div>
            <div className="flex justify-between py-1.5">
              <dt className="text-[#909aa8]">Est. sold per day (TSM)</dt>
              <dd className="text-[#f1efe9] tabular">
                {deal.demand !== null ? `≈${deal.demand.toLocaleString("en-US", { maximumFractionDigits: 1 })}` : "—"}
              </dd>
            </div>
            <div className="flex justify-between py-1.5">
              <dt className="text-[#909aa8]">Regional sale rate</dt>
              <dd className="text-[#f1efe9] tabular">
                {deal.saleRate !== null ? `${Math.round(deal.saleRate * 100)}%` : "—"}
              </dd>
            </div>
            <div className="flex justify-between py-1.5">
              <dt className="text-[#909aa8]">Stock speed</dt>
              <dd className="text-[#f1efe9] tabular">
                {deal.stockDays !== null ? `${stockDaysText(deal.stockDays)}d · ${speedLabel(deal.stockDays)}` : "—"}
              </dd>
            </div>
            <div className="flex justify-between py-1.5">
              <dt className="text-[#909aa8]">A vendor pays ({deal.yieldQty}×)</dt>
              <dd>
                <Money
                  value={deal.vendorSellValue}
                  size="sm"
                  tone={deal.vendorBeatsAh ? "positive" : "muted"}
                />
              </dd>
            </div>
            <div className="flex justify-between py-1.5">
              <dt className="text-[#909aa8]">Daily potential (capped)</dt>
              <dd><Money value={deal.dailyPotential} size="sm" tone={deal.dailyPotential && deal.dailyPotential > 0 ? "gold" : "muted"} /></dd>
            </div>
          </dl>

          {/* Where to get recipe */}
          <div className="pt-2 border-t border-[rgba(168,186,206,0.12)] space-y-2">
            <span className="text-[10.5px] font-bold tracking-[0.15em] uppercase text-[#c9a36b]">
              RECIPE SOURCE
            </span>
            {deal.taughtBy.length === 0 ? (
              <p className="text-xs text-[#909aa8]">Learned from a profession trainer or quest/spell.</p>
            ) : (
              <div className="space-y-1.5">
                {deal.taughtBy.map((id, i) => (
                  <div key={id} className="p-2.5 rounded-[7px] bg-[#0c0f14]/70 border border-[rgba(168,186,206,0.12)] space-y-1">
                    <a
                      href={`https://umbralmarket.com/forever/item/${id}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs font-semibold text-[#ffdf8e] hover:underline inline-flex items-center gap-1"
                    >
                      {deal.taughtByNames[i] || `Recipe #${id}`}
                      <ExternalLink className="w-3 h-3" />
                    </a>
                    <div>
                      <VendorBadge item={{ id }} vendors={vendors} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-2">
            {deal.productId && (
              <>
                <a
                  href={`https://umbralmarket.com/forever/item/${deal.productId}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="fv-btn-ghost px-2.5 py-1.5 rounded-[6px] text-xs font-semibold inline-flex items-center gap-1"
                >
                  Umbral Item <ExternalLink className="w-3 h-3" />
                </a>
                <a
                  href={`https://www.wowhead.com/forever/item=${deal.productId}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="fv-btn-ghost px-2.5 py-1.5 rounded-[6px] text-xs font-semibold inline-flex items-center gap-1"
                >
                  Wowhead <ExternalLink className="w-3 h-3" />
                </a>
              </>
            )}
            <button
              type="button"
              onClick={() => onToggleWatchlist(deal.id)}
              className={`px-2.5 py-1.5 rounded-[6px] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer ${
                isWatched ? "fv-pill-active" : "fv-btn-ghost"
              }`}
            >
              <Star className={`w-3.5 h-3.5 ${isWatched ? "fill-[#f3c95f]" : ""}`} />
              {isWatched ? "Watched" : "Watch"}
            </button>
            <button
              type="button"
              onClick={() => onToggleIgnored(deal.id)}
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

export function CraftingView({
  recipeData,
  recipeLoading,
  recipeError,
  onlineScan,
  activeScan,
  isLocalLiveScan,
  houseScans,
  houseFloors,
  historyMap,
  bwMetaMap,
  localScan,
  itemCatalog,
  vendors,
  sellbacks,
  honoredDiscount,
  useVendorReagents,
  hideSpikes,
  onToggleVendorReagents,
  watchlistSet,
  ignoredSet,
  onToggleWatchlist,
  onToggleIgnored,
  myProfessions,
  onSetProfessionSkill,
  onOpenDurotarGuide
}: CraftingViewProps) {
  const [house, setHouse] = useSessionState<CraftingHouseKey>("crafting:house", "horde");
  const [profession, setProfession] = useSessionState<CraftingProfession | "all">("crafting:prof", "all");
  const [query, setQuery] = useSessionState("crafting:query", "");
  const deferredQuery = useDeferredValue(query);
  const [profitableOnly, setProfitableOnly] = useSessionState("crafting:profOnly", false);
  const [minProfit, setMinProfit] = useSessionState("crafting:minProfit", "");
  const [minDaily, setMinDaily] = useSessionState("crafting:minDaily", "");
  const [minSaleRate, setMinSaleRate] = useSessionState("crafting:minSaleRate", 0);
  const [maxStockDays, setMaxStockDays] = useSessionState("crafting:maxStock", "");
  const [sourceFilter, setSourceFilter] = useSessionState<"all" | "trainer" | "item" | "durotar">("crafting:source", "all");
  const [sort, setSort] = useSessionState<SortKey>("crafting:sort", "profit");
  const [direction, setDirection] = useSessionState<"asc" | "desc">("crafting:dir", "desc");
  const [limit, setLimit] = useState(60);
  const [expandedKey, setExpandedKey] = useState<string | null>(null);

  const prevLocalActiveRef = useRef(false);
  const localActive = Boolean(isLocalLiveScan && localScan);
  useEffect(() => {
    if (localActive && !prevLocalActiveRef.current) {
      setHouse("local");
    } else if (!localActive && prevLocalActiveRef.current && house === "local") {
      setHouse("horde");
    }
    prevLocalActiveRef.current = localActive;
  }, [localActive, house, setHouse]);

  const selectedScan =
    house === "horde"
      ? isLocalLiveScan === undefined
        ? activeScan ?? onlineScan
        : onlineScan
      : house === "local"
        ? localScan
        : houseScans?.[house] ?? null;

  const allDeals = useMemo(() => {
    if (!recipeData) return [];
    try {
      return buildCraftingDeals(recipeData, selectedScan, house, {
        itemCatalog,
        vendors,
        sellbacks,
        historyMap,
        houseFloors,
        useVendorReagents,
        honoredDiscount
      });
    } catch {
      return [];
    }
  }, [recipeData, selectedScan, house, itemCatalog, vendors, sellbacks, historyMap, houseFloors, useVendorReagents, honoredDiscount]);

  const profCounts = useMemo(() => {
    const counts: Record<string, number> = { all: allDeals.length };
    for (const d of allDeals) counts[d.profession] = (counts[d.profession] || 0) + 1;
    return counts;
  }, [allDeals]);

  const activeSkillCap = profession !== "all" ? myProfessions[profession] ?? "" : "";

  const filtered = useMemo(
    () =>
      filterCraftingDeals(allDeals, {
        query: deferredQuery,
        profession,
        minProfit,
        minDaily,
        minSaleRate,
        maxStockDays,
        maxSkill: activeSkillCap,
        source: sourceFilter,
        sort,
        direction,
        profitableOnly,
        hideSpikes,
        ignoredIds: ignoredSet
      }),
    [
      allDeals,
      deferredQuery,
      profession,
      minProfit,
      minDaily,
      minSaleRate,
      maxStockDays,
      activeSkillCap,
      sourceFilter,
      sort,
      direction,
      profitableOnly,
      hideSpikes,
      ignoredSet
    ]
  );

  const stats = useMemo(() => {
    let profitable = 0;
    let sellsWell = 0;
    let vendorShuffles = 0;
    let bestBet: CraftingDeal | null = null;
    for (const d of allDeals) {
      if (ignoredSet.has(d.id)) continue;
      if (hideSpikes && d.anomaly.level === "spike") continue;
      if (d.profit !== null && d.profit > 0) {
        profitable++;
        const isFastAh = !d.vendorBeatsAh && isCraftingDealLiquid(d);
        if (d.vendorBeatsAh) vendorShuffles++;
        if (isFastAh) sellsWell++;
        if (isFastAh || d.vendorBeatsAh) {
          if (!bestBet || (d.dailyPotential ?? 0) > (bestBet.dailyPotential ?? 0)) bestBet = d;
        }
      }
    }
    return { profitable, sellsWell, vendorShuffles, bestBet };
  }, [allDeals, ignoredSet, hideSpikes]);

  const toggleSort = (col: SortKey) => {
    if (sort === col) setDirection(d => (d === "asc" ? "desc" : "asc"));
    else {
      setSort(col);
      setDirection(["name", "cost", "stockDays"].includes(col) ? "asc" : "desc");
    }
    setLimit(60);
  };

  const resetFilters = () => {
    setQuery("");
    setProfitableOnly(false);
    setMinProfit("");
    setMinDaily("");
    setMinSaleRate(0);
    setMaxStockDays("");
    setSourceFilter("all");
    setSort("profit");
    setDirection("desc");
    setLimit(60);
  };

  const applyFastPreset = () => {
    setProfitableOnly(true);
    setMinProfit("0.05");
    setMinDaily("10");
    setMinSaleRate(33);
    setMaxStockDays("7");
    setSort("dailyPotential");
    setDirection("desc");
    setLimit(60);
  };

  const exportCsv = () => {
    downloadCsv(
      `vendor-ledger-crafting-${house}.csv`,
      ["recipe", "product_id", "profession", "skill", "materials_copper", "sell_floor_copper", "net_profit_copper", "roi_pct", "est_sales_day", "sale_rate_pct", "daily_potential_copper"],
      filtered.map(d => [
        d.recipeName,
        d.productId ?? "",
        d.profession,
        d.skill ?? "",
        d.cost ?? "",
        d.floor ?? "",
        d.profit ?? "",
        d.roi !== null ? Math.round(d.roi * 100) : "",
        d.demand ?? "",
        d.saleRate !== null ? Math.round(d.saleRate * 100) : "",
        d.dailyPotential ?? ""
      ])
    );
  };

  // Partition into semantic tiers FIRST (before pagination) so all fast-selling & instant-vendor crafts appear at the top!
  const { grouped, visibleCount } = useMemo(() => {
    const useGroups = (sort === "profit" || sort === "dailyPotential") && direction === "desc";
    if (!useGroups) {
      const sliced = filtered.slice(0, limit);
      return {
        grouped: [{ id: "all", title: "", subtitle: "", tone: "default" as const, totalCount: filtered.length, items: sliced }],
        visibleCount: sliced.length
      };
    }

    const buckets: {
      id: string;
      title: string;
      subtitle: string;
      tone: "up" | "gold" | "down" | "muted";
      all: CraftingDeal[];
    }[] = [
      {
        id: "hot",
        title: "Sells well",
        subtitle: "Profitable · ≥10 sales/day (≤7d stock) or liquid cooldowns (≤8d stock)",
        tone: "up",
        all: []
      },
      {
        id: "vendor",
        title: "Instant vendor profit",
        subtitle: "Vendor pays more than AH after cut — guaranteed 0% cut sale",
        tone: "up",
        all: []
      },
      {
        id: "profitable",
        title: "Profitable · slower or unproven stock",
        subtitle: "Positive margin after house cut — verify sell-through",
        tone: "gold",
        all: []
      },
      {
        id: "loss",
        title: "Loses money right now",
        subtitle: "Reagents cost more than net payout",
        tone: "down",
        all: []
      },
      {
        id: "unpriced",
        title: "Missing listing or reagent price",
        subtitle: "Output or material unavailable in selected scan",
        tone: "muted",
        all: []
      }
    ];

    for (const d of filtered) {
      if (d.profit === null) buckets[4].all.push(d);
      else if (d.profit <= 0) buckets[3].all.push(d);
      else if (d.vendorBeatsAh) buckets[1].all.push(d);
      else if (isCraftingDealLiquid(d)) buckets[0].all.push(d);
      else buckets[2].all.push(d);
    }

    let remaining = limit;
    const out: {
      id: string;
      title: string;
      subtitle: string;
      tone: "up" | "gold" | "down" | "muted";
      totalCount: number;
      items: CraftingDeal[];
    }[] = [];
    for (const b of buckets) {
      if (!b.all.length || remaining <= 0) continue;
      const take = b.all.slice(0, remaining);
      remaining -= take.length;
      out.push({
        id: b.id,
        title: b.title,
        subtitle: b.subtitle,
        tone: b.tone,
        totalCount: b.all.length,
        items: take
      });
    }
    return {
      grouped: out,
      visibleCount: out.reduce((sum, g) => sum + g.items.length, 0)
    };
  }, [filtered, sort, direction, limit]);

  return (
    <div className="space-y-4">
      <DeskHero
        icon={DESK_ICONS.crafting}
        eyebrow="GOLD MAKING"
        eyebrowRight="EU PVP HORDE"
        title="Crafting profits"
        description="Every WoW Forever recipe across 9 professions priced against live auction floors — with automatic vendor-reagent pricing for vials, threads, fluxes, and spices."
        accentRgba="rgba(243,201,95,0.12)"
        actions={
          <>
            <button
              type="button"
              onClick={applyFastPreset}
              className="fv-btn-primary h-8 px-3 rounded-[8px] text-xs cursor-pointer"
            >
              Best sellers preset
            </button>
            <button
              type="button"
              onClick={exportCsv}
              disabled={!filtered.length}
              className="fv-btn-ghost h-8 px-3 rounded-[8px] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
          </>
        }
      >
        {/* Seamless 4-stat Umbral strip */}
        <div className="fv-stat-strip grid-cols-2 lg:grid-cols-4 mt-5">
          <div className="fv-stat-cell px-4 py-3">
            <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#909aa8]">RECIPES</div>
            <div className="text-[21px] font-bold text-[#f1efe9] mt-0.5 tabular">
              {allDeals.length ? allDeals.length.toLocaleString() : "—"}
            </div>
            <div className="text-[11px] text-[#667080]">Nine professions (incl. Smelting)</div>
          </div>
          <div className="fv-stat-cell px-4 py-3">
            <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#909aa8]">WORTH CRAFTING</div>
            <div className="text-[21px] font-bold text-[#8fd494] mt-0.5 tabular">
              {allDeals.length ? stats.profitable.toLocaleString() : "—"}
            </div>
            <div className="text-[11px] text-[#667080]">
              {stats.sellsWell} fast AH · {stats.vendorShuffles} instant vendor
            </div>
          </div>
          <div className="fv-stat-cell px-4 py-3">
            <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#909aa8]">BEST BET</div>
            <div className="mt-1 truncate">
              {stats.bestBet ? (
                <Money value={stats.bestBet.profit} sign="+" tone="positive" size="md" />
              ) : (
                <span className="text-[21px] font-bold text-[#667080]">—</span>
              )}
            </div>
            <div className="text-[11px] text-[#c5cbd6] truncate">
              {stats.bestBet ? stats.bestBet.name : "Waiting for prices"}
            </div>
          </div>
          <div className="fv-stat-cell px-4 py-3">
            <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#909aa8]">SELLING HOUSE</div>
            <div className="text-[18px] font-bold text-[#ffdf8e] mt-0.5">
              {CRAFTING_HOUSES[house]}
            </div>
            <div className="text-[11px] text-[#667080]">
              {house === "neutral" ? "15% Blackwater cut" : "5% faction cut"} ·{" "}
              {useVendorReagents ? "Vendor mats ON" : "AH mats only"}
            </div>
          </div>
        </div>
      </DeskHero>

      {/* Compact Profession Filter Chips (fits cleanly on 1 row at 1440px!) */}
      <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Professions">
        {PROF_ORDER.map(prof => {
          const active = profession === prof;
          const label = prof === "all" ? "All" : CRAFTING_PROFESSIONS[prof];
          const count = profCounts[prof] ?? 0;
          return (
            <button
              key={prof}
              type="button"
              onClick={() => {
                setProfession(prof);
                setLimit(60);
              }}
              className={`h-[30px] pl-1.5 pr-2 rounded-[7px] inline-flex items-center gap-1 text-[11px] font-ui font-semibold whitespace-nowrap cursor-pointer ${
                active ? "fv-pill-active" : "fv-pill"
              }`}
            >
              <WowIcon icon={PROFESSION_ICONS[prof]} size={16} ring={active ? "gold" : "bronze"} />
              <span>{label}</span>
              <span className={`text-[10px] font-sans font-medium tabular ${active ? "text-[#ffdf8e]/85" : "text-[#667080]"}`}>
                {count.toLocaleString()}
              </span>
            </button>
          );
        })}
      </div>

      {/* Main Table Panel */}
      <section className="fv-panel overflow-hidden">
        {/* Toolbar */}
        <div className="p-3 sm:p-3.5 border-b border-[rgba(168,186,206,0.12)] space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <div className="fv-inset rounded-[8px] flex items-center gap-2 px-3 h-8 flex-1 min-w-[260px]">
              <Search className="w-3.5 h-3.5 text-[#909aa8] shrink-0" />
              <input
                type="search"
                value={query}
                onChange={e => {
                  setQuery(e.target.value);
                  setLimit(60);
                }}
                placeholder="Search recipes, items, or mats…"
                className="w-full bg-transparent text-[12.5px] text-[#f1efe9] placeholder:text-[#667080] focus:outline-none"
              />
            </div>

            {/* Price source segmented pills with House Crests */}
            <div className="fv-inset rounded-[8px] p-0.5 inline-flex items-center gap-0.5">
              {(["horde", "neutral", "alliance", "local"] as CraftingHouseKey[]).map(h => (
                <button
                  key={h}
                  type="button"
                  onClick={() => setHouse(h)}
                  className={`px-2.5 h-8 rounded-[6px] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                    house === h
                      ? h === "horde"
                        ? "fv-horde-pill"
                        : "fv-pill-active"
                      : "text-[#909aa8] hover:text-[#f1efe9]"
                  }`}
                >
                  <WowIcon
                    icon={HOUSE_ICONS[h]}
                    size={16}
                    ring={h === "horde" ? "horde" : h === "alliance" ? "alliance" : h === "neutral" ? "neutral" : "bronze"}
                  />
                  <span>{h === "local" ? "Auctionator" : CRAFTING_HOUSES[h]}</span>
                </button>
              ))}
            </div>

            <select
              value={sourceFilter}
              onChange={e => setSourceFilter(e.target.value as "all" | "trainer" | "item" | "durotar")}
              aria-label="Recipe source"
              className="fv-inset rounded-[8px] h-9 px-2.5 text-xs text-[#f1efe9] focus:outline-none cursor-pointer"
            >
              <option value="all" className="bg-[#12161d]">Any source</option>
              <option value="trainer" className="bg-[#12161d]">Trainer / spell</option>
              <option value="item" className="bg-[#12161d]">Recipe item</option>
              <option value="durotar" className="bg-[#12161d]">Durotar Supply (Favor)</option>
            </select>

            <button
              type="button"
              onClick={() => setSourceFilter(s => (s === "durotar" ? "all" : "durotar"))}
              title="Filter to Durotar Supply and Logistics Merchant's Favor patterns (shows Favor cost on each recipe)"
              className={`h-9 px-2.5 rounded-[8px] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                sourceFilter === "durotar" ? "fv-pill-active" : "fv-pill"
              }`}
            >
              <span>Durotar Supply</span>
            </button>

            {onOpenDurotarGuide && (
              <button
                type="button"
                onClick={onOpenDurotarGuide}
                className="h-9 px-2.5 rounded-[8px] text-xs font-semibold fv-btn-ghost text-[#ffdf8e] border-[#f3c95f]/30 hover:border-[#f3c95f]/60 inline-flex items-center gap-1 cursor-pointer"
              >
                <span>Rep &amp; Favor Guide →</span>
              </button>
            )}

            <select
              value={sort}
              onChange={e => {
                const next = e.target.value as SortKey;
                setSort(next);
                setDirection(["name", "cost", "stockDays"].includes(next) ? "asc" : "desc");
              }}
              aria-label="Sort recipes"
              className="fv-inset rounded-[8px] h-9 px-2.5 text-xs text-[#f1efe9] focus:outline-none cursor-pointer"
            >
              <option value="profit" className="bg-[#12161d]">Order: Best profit</option>
              <option value="dailyPotential" className="bg-[#12161d]">Order: Daily potential</option>
              <option value="roi" className="bg-[#12161d]">Order: Highest ROI</option>
              <option value="demand" className="bg-[#12161d]">Order: Most sales/day</option>
              <option value="stockDays" className="bg-[#12161d]">Order: Fastest stock</option>
              <option value="name" className="bg-[#12161d]">Order: Recipe name</option>
            </select>
          </div>

          {/* Row 2: Skill, thresholds, vendor-mat toggle */}
          <div className="flex flex-wrap items-center gap-3 text-xs text-[#909aa8]">
            {profession !== "all" && (
              <label className="inline-flex items-center gap-2">
                <span>Your {CRAFTING_PROFESSIONS[profession]} skill</span>
                <input
                  type="number"
                  min={1}
                  max={300}
                  value={activeSkillCap}
                  onChange={e =>
                    onSetProfessionSkill(
                      profession,
                      e.target.value === "" ? null : Number(e.target.value)
                    )
                  }
                  placeholder="300"
                  className="fv-inset w-16 h-7 px-2 rounded-[6px] text-center text-[#ffdf8e] font-bold tabular focus:outline-none"
                />
              </label>
            )}

            <label className="inline-flex items-center gap-1.5">
              <span>Min profit (g)</span>
              <input
                type="number"
                step="0.05"
                value={minProfit}
                onChange={e => setMinProfit(e.target.value)}
                placeholder="Any"
                className="fv-inset w-18 h-7 px-2 rounded-[6px] text-[#f1efe9] tabular focus:outline-none"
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
                placeholder="Any"
                className="fv-inset w-16 h-7 px-2 rounded-[6px] text-[#f1efe9] tabular focus:outline-none"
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
                className="fv-inset w-16 h-7 px-2 rounded-[6px] text-[#f1efe9] tabular focus:outline-none"
              />
            </label>

            <div className="inline-flex items-center gap-1">
              <span className="mr-1">Sale rate:</span>
              {[0, 33, 50].map(r => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setMinSaleRate(r)}
                  className={`px-2 h-7 rounded-[6px] text-[11px] font-semibold cursor-pointer ${
                    minSaleRate === r ? "fv-pill-active" : "fv-pill"
                  }`}
                >
                  {r === 0 ? "Any" : `≥${r}%`}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setProfitableOnly(p => !p)}
              className={`px-2.5 h-7 rounded-[6px] text-[11px] font-semibold cursor-pointer ${
                profitableOnly ? "fv-pill-active" : "fv-pill"
              }`}
            >
              Profitable only
            </button>

            <button
              type="button"
              onClick={onToggleVendorReagents}
              title="Price vendor-sold reagents (vials, threads, dyes, fluxes) at vendor cost when cheaper than AH"
              className={`px-2.5 h-7 rounded-[6px] text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                useVendorReagents ? "fv-pill-active" : "fv-pill"
              }`}
            >
              <Store className="w-3 h-3" />
              Vendor mats: {useVendorReagents ? "ON" : "OFF"}
            </button>

            <button
              type="button"
              onClick={resetFilters}
              className="ml-auto inline-flex items-center gap-1 text-[11px] text-[#909aa8] hover:text-[#ffdf8e] cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              Reset
            </button>
          </div>
        </div>

        {/* Status Banner */}
        {(recipeError || (house === "local" && !localScan)) && (
          <div className="px-4 py-2.5 text-xs bg-[#f07a62]/10 border-b border-[#f07a62]/25 text-[#f07a62]">
            {recipeError ||
              "No saved Horde Auctionator scan connected yet. Start the local companion and run a Full Scan + /reload."}
          </div>
        )}

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full border-collapse min-w-[780px]">
            <thead>
              <tr className="fv-table-head text-[10.5px] font-bold uppercase tracking-[0.12em] text-[#909aa8]">
                <th className="py-3 pl-4 pr-3 text-left">
                  <button type="button" onClick={() => toggleSort("name")} className="hover:text-[#ffdf8e] cursor-pointer">
                    RECIPE {sort === "name" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-3 px-3 text-right w-[155px] hidden xl:table-cell">SOURCE</th>
                <th className="py-3 px-3 text-right w-[135px]">
                  <button type="button" onClick={() => toggleSort("cost")} className="hover:text-[#ffdf8e] cursor-pointer">
                    MATERIALS {sort === "cost" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-3 px-3 text-right w-[135px]">
                  <button type="button" onClick={() => toggleSort("floor")} className="hover:text-[#ffdf8e] cursor-pointer">
                    SELLS FOR {sort === "floor" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-3 px-3 text-right w-[145px]">
                  <button type="button" onClick={() => toggleSort("profit")} className="hover:text-[#ffdf8e] cursor-pointer">
                    PROFIT {sort === "profit" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-3 px-3 text-right w-[125px]">
                  <button type="button" onClick={() => toggleSort("demand")} className="hover:text-[#ffdf8e] cursor-pointer">
                    SELLS {sort === "demand" ? (direction === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="py-3 pl-1 pr-3 w-8" aria-label="Expand" />
              </tr>
            </thead>
            <tbody>
              {recipeLoading && !allDeals.length ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-sm text-[#909aa8]">
                    Loading WoW Forever recipes from Umbral Market…
                  </td>
                </tr>
              ) : !visibleCount ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-sm text-[#909aa8]">
                    No recipes match your current filters.{" "}
                    <button type="button" onClick={resetFilters} className="text-[#f3c95f] hover:underline ml-1 cursor-pointer">
                      Reset filters
                    </button>
                  </td>
                </tr>
              ) : (
                grouped.map(group => (
                  <Fragment key={group.id}>
                    {group.title && (
                      <tr className="fv-group-head">
                        <td colSpan={7} className="px-4 py-2">
                          <div className="flex items-baseline justify-between gap-3">
                            <div className="flex items-baseline gap-2.5">
                              <span
                                className={`font-ui text-[13.5px] font-semibold ${
                                  group.tone === "up"
                                    ? "text-[#8fd494]"
                                    : group.tone === "gold"
                                      ? "text-[#f3c95f]"
                                      : group.tone === "down"
                                        ? "text-[#f07a62]"
                                        : "text-[#909aa8]"
                                }`}
                              >
                                {group.title}
                              </span>
                              <span className="text-xs text-[#667080] tabular">{group.totalCount}</span>
                            </div>
                            <span className="text-[11px] text-[#667080] hidden sm:inline">{group.subtitle}</span>
                          </div>
                        </td>
                      </tr>
                    )}
                    {group.items.map(deal => {
                      const rowKey = `${deal.profession}-${deal.spell ?? deal.recipeId ?? deal.id}`;
                      const open = expandedKey === rowKey;
                      return (
                        <Fragment key={rowKey}>
                          <tr
                            onClick={() => setExpandedKey(open ? null : rowKey)}
                            className={`fv-row cursor-pointer ${open ? "fv-row-open" : ""}`}
                          >
                            <td className="py-2.5 pl-4 pr-3">
                              <div
                                data-item-id={deal.productId ?? deal.id}
                                data-item-name={deal.name}
                                data-item-quality={deal.quality ?? 1}
                                data-item-icon={deal.icon}
                                className="flex items-center gap-3 min-w-0"
                              >
                                <ItemIcon
                                  icon={deal.icon}
                                  quality={deal.quality ?? 1}
                                  category="recipes"
                                  badge={deal.yieldQty > 1 ? deal.yieldQty : null}
                                />
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className={`font-ui text-[13.5px] font-semibold leading-snug ${rarityTextClass(deal.quality)}`}>
                                      {deal.name}
                                    </span>
                                    <AnomalyBadge anomaly={deal.anomaly} />
                                  </div>
                                  <div className="flex items-center flex-wrap text-[11.5px] text-[#909aa8] mt-0.5">
                                    {deal.skill !== null && (
                                      <span className="font-bold text-[#e8a25a] tabular">{deal.skill}</span>
                                    )}
                                    {deal.skill !== null && <span className="fv-sep" />}
                                    <span>{CRAFTING_PROFESSIONS[deal.profession]}</span>
                                    {deal.usesVendorReagent && (
                                      <>
                                        <span className="fv-sep" />
                                        <span className="text-[#8fd494]">vendor mat</span>
                                      </>
                                    )}
                                    {deal.cooldownHours && (
                                      <>
                                        <span className="fv-sep" />
                                        <span className="text-[#eea08e]">{cooldownText(deal.cooldownHours)}</span>
                                      </>
                                    )}
                                    {(() => {
                                      const favor = getDurotarFavorInfo(deal.name, deal.profession);
                                      if (!favor) return null;
                                      return (
                                        <>
                                          <span className="fv-sep" />
                                          <span
                                            title={
                                              favor.tradeable
                                                ? `Durotar Supply & Logistics (${favor.favorCost} Merchant's Favor) — AH-tradeable gold-maker`
                                                : `Durotar Supply & Logistics (${favor.favorCost} Merchant's Favor) — BoP personal gear`
                                            }
                                            className="px-1.5 py-[1px] rounded-[4px] text-[10px] font-semibold bg-[#f3c95f]/14 text-[#ffdf8e] border border-[#f3c95f]/35"
                                          >
                                            {favor.favorCost} Favor{favor.tradeable ? " · AH" : " · BoP"}
                                          </span>
                                        </>
                                      );
                                    })()}
                                  </div>
                                </div>
                              </div>
                            </td>

                            <td className="py-2.5 px-3 text-right hidden xl:table-cell">
                              {(() => {
                                const favor = getDurotarFavorInfo(deal.name, deal.profession);
                                return favor ? (
                                  <>
                                    <div className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#ffdf8e]">
                                      DUROTAR SUPPLY
                                    </div>
                                    <div className="text-[11px] text-[#c9a36b] truncate max-w-[145px] ml-auto">
                                      {favor.favorCost} Merchant's Favor
                                    </div>
                                  </>
                                ) : (
                                  <>
                                    <div className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#c9a36b]">
                                      {deal.taughtBy.length ? "RECIPE ITEM" : "TRAINER"}
                                    </div>
                                    <div className="text-[11px] text-[#667080] truncate max-w-[145px] ml-auto">
                                      {deal.taughtByNames[0] || "Profession trainer"}
                                    </div>
                                  </>
                                );
                              })()}
                            </td>

                            <td className="py-2.5 px-3 text-right align-middle">
                              <Money value={deal.cost} emptyText="Missing" />
                              <div className="text-[11px] text-[#667080] mt-0.5">
                                {deal.cost === null
                                  ? `${deal.materials.filter(m => m.subtotal === null).length} missing`
                                  : `${deal.materials.length} ${deal.materials.length === 1 ? "mat" : "mats"}`}
                              </div>
                            </td>

                            <td className="py-2 px-3 text-right align-middle whitespace-nowrap">
                              <DualHousePrice
                                hordeFloor={deal.floor}
                                bwFloor={deal.productId ? houseFloors.get(deal.productId)?.neutral : null}
                                bwMeta={deal.productId ? bwMetaMap?.get(deal.productId) ?? null : null}
                                mode="sell"
                                subNote={
                                  deal.vendorBeatsAh
                                    ? "vendor pays more"
                                    : deal.floor !== null
                                      ? `−${deal.cutPercent}% cut`
                                      : "unlisted"
                                }
                              />
                            </td>

                            <td className="py-2.5 px-3 text-right align-middle">
                              <ProfitCell profit={deal.profit} roi={deal.roi} />
                            </td>

                            <td className="py-2.5 px-3 text-right align-middle">
                              {deal.vendorBeatsAh ? (
                                <div className="flex flex-col items-end">
                                  <span className="text-[13.5px] font-bold text-[#8fd494]">Always</span>
                                  <span className="text-[11px] text-[#667080]">to a vendor</span>
                                </div>
                              ) : (
                                <StockSpeed
                                  demand={deal.demand}
                                  stockDays={deal.stockDays}
                                  stockQty={deal.stockQty}
                                  saleRate={deal.saleRate}
                                  bwMeta={deal.productId ? bwMetaMap?.get(deal.productId) ?? null : null}
                                />
                              )}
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
                                <RecipeExpandedDetail
                                  deal={deal}
                                  vendors={vendors}
                                  houseFloors={houseFloors}
                                  isWatched={watchlistSet.has(deal.id)}
                                  isIgnored={ignoredSet.has(deal.id)}
                                  onToggleWatchlist={onToggleWatchlist}
                                  onToggleIgnored={onToggleIgnored}
                                />
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                  </Fragment>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-t border-[rgba(168,186,206,0.12)] text-xs text-[#909aa8]">
          <span>
            Showing {visibleCount.toLocaleString()} of {filtered.length.toLocaleString()} matching recipes
          </span>
          {filtered.length > limit && (
            <button
              type="button"
              onClick={() => setLimit(l => l + 60)}
              className="fv-btn-ghost px-3 py-1.5 rounded-[7px] text-xs font-semibold cursor-pointer"
            >
              Show 60 more ({(filtered.length - limit).toLocaleString()} remaining)
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
