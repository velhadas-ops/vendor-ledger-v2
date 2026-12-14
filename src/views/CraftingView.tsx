import { Fragment, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronDown,
  Download,
  ExternalLink,
  EyeOff,
  Hammer,
  Layers,
  Minus,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Star,
  Store
} from "lucide-react";
import { evaluateCooldowns } from "../domain/cooldowns.ts";
import {
  buildCraftingDeals,
  CRAFTING_CATEGORY_LABELS,
  CRAFTING_CATEGORY_ORDER,
  CRAFTING_GEAR_SLOT_ORDER,
  CRAFTING_HOUSES,
  CRAFTING_PROFESSIONS,
  CRAFTING_SLOT_LABELS,
  classifyCraftItem,
  dealCraftingCategory,
  dealCraftingSlot,
  filterCraftingDeals,
  isCraftingDealLiquid
} from "../domain/crafting.ts";
import { buildAuctionatorSearchList, downloadCsv } from "../domain/csv.ts";
import {
  buildCraftDisenchantShuffles,
  DE_MATS,
  extractDeMatPrices,
  filterDisenchantDeals,
  listKeyDeMatPrices,
  type DeMatPriceSummary,
  type DisenchantDeal,
  type DisenchantFilterState
} from "../domain/disenchant.ts";
import { getDurotarFavorInfo } from "../domain/durotarSupply.ts";
import type { BwHouseMeta, ItemHistorySummary } from "../domain/history.ts";
import { copper, roiPercent, speedLabel, stockDaysText } from "../domain/money.ts";
import type {
  AuctionScan,
  CraftingCategory,
  CraftingDeal,
  CraftingHouseKey,
  CraftingMaterial,
  CraftingProfession,
  CraftingRecipeFeed,
  CraftingSlot,
  HouseKey,
  HouseScans,
  ItemCatalog,
  SellbackCatalog,
  VendorCatalog
} from "../domain/types.ts";
import { useSessionState } from "../hooks/useSessionState.ts";
import { AnomalyBadge } from "../components/AnomalyBadge.tsx";
import { CooldownTracker } from "../components/CooldownTracker.tsx";
import { CopyButton } from "../components/CopyButton.tsx";
import { DeskHero, DeskTabs, MetricStrip, type MetricStripItem } from "../components/DeskHero.tsx";
import { DualHousePrice } from "../components/DualHousePrice.tsx";
import { ItemIcon, rarityTextClass } from "../components/ItemIcon.tsx";
import { Money } from "../components/Money.tsx";
import { OrderBookStrip, type OrderBookHouse } from "../components/OrderBookStrip.tsx";
import { ProfitCell } from "../components/ProfitCell.tsx";
import { StockSpeed } from "../components/StockSpeed.tsx";
import { VendorBadge } from "../components/VendorBadge.tsx";
import { DESK_ICONS, HOUSE_ICONS, PROFESSION_ICONS, WowIcon } from "../components/WowIcon.tsx";

export type CraftingMode = "all" | "ah" | "de" | "cooldowns";
type ActiveCraftingTab = "ah" | "de" | "cooldowns";

export interface CraftingBrowseCounts {
  total: number;
  byCategory: Record<string, number>;
  bySlot: Record<string, number>;
}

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
  bwMetaMap?: Map<number, BwHouseMeta>;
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
  craftDeShuffles?: DisenchantDeal[];
  deKeyMatPrices?: DeMatPriceSummary[];
  cooldownUsedAt?: Readonly<Record<string, number>>;
  nowMs?: number;
  onSetCooldownUsed?: (key: string, ts: number | null) => void;
  initialMode?: CraftingMode;
  arcaneSalvager?: boolean;
  onToggleArcaneSalvager?: () => void;
  hasSidebarBrowse?: boolean;
  externalCategory?: "all" | CraftingCategory;
  externalSlot?: "all" | CraftingSlot;
  onExternalCategoryChange?: (c: "all" | CraftingCategory) => void;
  onExternalSlotChange?: (s: "all" | CraftingSlot) => void;
  onBrowseCounts?: (counts: CraftingBrowseCounts) => void;
}

type AhSortKey = "profit" | "dailyPotential" | "roi" | "demand" | "stockDays" | "cost" | "floor" | "name";
type DeSortKey = NonNullable<DisenchantFilterState["sort"]>;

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

const PROF_SHORT: Record<CraftingProfession, string> = {
  alchemy: "Alch",
  blacksmithing: "BS",
  enchanting: "Ench",
  engineering: "Eng",
  leatherworking: "LW",
  tailoring: "Tailor",
  cooking: "Cook",
  "first-aid": "Aid",
  mining: "Smelt"
};

const CRAFT_CAT_ICONS: Record<CraftingCategory | "all", string> = {
  all: "inv_misc_bag_10_black",
  armor: "inv_chest_plate06",
  weapon: "inv_sword_04",
  bag: "inv_misc_bag_08",
  consumable: "inv_potion_54",
  "trade-goods": "inv_fabric_moonrag_01",
  enchant: "inv_enchant_formulagood_01",
  other: "inv_misc_gear_01"
};

const CRAFT_SLOT_ICONS: Record<CraftingSlot | "all", string> = {
  all: "inv_chest_plate06",
  head: "inv_helmet_06",
  shoulder: "inv_shoulder_09",
  chest: "inv_chest_cloth_17",
  wrist: "inv_bracer_07",
  hands: "inv_gauntlets_05",
  waist: "inv_belt_04",
  legs: "inv_pants_04",
  feet: "inv_boots_05",
  back: "inv_misc_cape_02",
  offhand: "inv_shield_06",
  "weapon-1h": "inv_sword_04",
  "weapon-2h": "inv_axe_09",
  ranged: "inv_weapon_bow_07",
  jewelry: "inv_jewelry_ring_03",
  bag: "inv_misc_bag_08",
  consumable: "inv_potion_54",
  "trade-goods": "inv_fabric_moonrag_01",
  enchant: "inv_enchant_formulagood_01",
  other: "inv_misc_gear_01"
};

const GEAR_PROFESSIONS: ReadonlySet<CraftingProfession> = new Set([
  "blacksmithing",
  "leatherworking",
  "tailoring",
  "engineering"
]);

const BORDERLESS_PILL =
  "bg-[#1b1612]/80 border border-transparent hover:bg-[#241d17] text-[#cdbfa7] transition-colors";

const ACTIVE_TEAL_PILL =
  "bg-[rgba(45,155,220,0.22)] border border-[#5fb9ee]/45 text-[#9fd0f5] shadow-[0_0_12px_-4px_rgba(95,185,238,0.45)] transition-colors";

const EMPTY_COOLDOWNS: Readonly<Record<string, number>> = {};
const NOOP_COOLDOWN = () => {};

function cooldownText(hours: number): string {
  return hours % 24 === 0 ? `${hours / 24}d cd` : `${hours}h cd`;
}

function expandMaterialsForShopping(
  materials: CraftingMaterial[],
  crafts: number
): {
  shoppingListText: string;
  auctionatorTerms: string[];
  hasAhMat: boolean;
} {
  const aggregated = new Map<
    string,
    { id: number; name: string; quantity: number; source: "ah" | "vendor" | "missing" }
  >();

  const pushEntry = (
    id: number,
    name: string,
    quantity: number,
    source: "ah" | "vendor" | "missing"
  ) => {
    const key = `${id}|${source}`;
    const prev = aggregated.get(key);
    if (prev) prev.quantity += quantity;
    else aggregated.set(key, { id, name, quantity, source });
  };

  for (const m of materials) {
    if (m.priceSource === "craft" && m.craftIngredients && m.craftIngredients.length > 0) {
      for (const ing of m.craftIngredients) {
        pushEntry(ing.id, ing.name, ing.quantity * crafts, ing.priceSource);
      }
    } else {
      pushEntry(
        m.id,
        m.name,
        m.quantity * crafts,
        m.priceSource === "craft" ? "ah" : m.priceSource
      );
    }
  }

  const lines = [...aggregated.values()].map(
    entry => `${entry.quantity}x ${entry.name} (${entry.source === "vendor" ? "Vendor" : "AH"})`
  );
  const ahNames = [...aggregated.values()]
    .filter(entry => entry.source !== "vendor")
    .map(entry => entry.name);

  return {
    shoppingListText: lines.join("\n"),
    auctionatorTerms: ahNames,
    hasAhMat: ahNames.length > 0
  };
}

function MaterialRowsList({
  materials,
  crafts,
  house,
  houseLabel,
  houseFloors
}: {
  materials: CraftingMaterial[];
  crafts: number;
  house: CraftingHouseKey;
  houseLabel: string;
  houseFloors: Map<number, Partial<Record<HouseKey, number>>>;
}) {
  return (
    <div className="rounded-[6px] bg-[#0d0b09] border border-[rgba(214,177,120,0.16)] divide-y divide-[rgba(214,177,120,0.10)]">
      {materials.map((mat, idx) => {
        const subSavePerUnit =
          mat.priceSource === "craft" && mat.ahUnitPrice && mat.unitPrice !== null
            ? mat.ahUnitPrice - mat.unitPrice
            : 0;
        return (
          <div key={`${mat.id}-${idx}`} className="flex items-start justify-between gap-3 px-3 py-2">
            <div
              data-item-id={mat.id}
              data-item-name={mat.name}
              data-item-quality={1}
              data-item-icon={mat.icon}
              className="flex items-start gap-2.5 min-w-0"
            >
              <ItemIcon icon={mat.icon} quality={1} size="sm" />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-xs font-bold text-[#f3c95f] tabular">
                    {mat.quantity * crafts}×
                  </span>
                  <a
                    href={`https://umbralmarket.com/forever/item/${mat.id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[13px] font-medium text-[#f3e9d7] hover:text-[#f3c95f] hover:underline truncate"
                  >
                    {mat.name}
                  </a>
                  {mat.priceSource === "vendor" && (
                    <span
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-[#7fd693]/12 text-[#7fd693] border border-[#7fd693]/30"
                      title={
                        mat.ahUnitPrice
                          ? "Vendor cheaper than AH floor"
                          : "Bought from vendor (unlisted on AH)"
                      }
                    >
                      <Store className="w-2.5 h-2.5" />
                      Vendor
                    </span>
                  )}
                  {mat.priceSource === "craft" && (
                    <span
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-[#f3c95f]/12 text-[#f3c95f] border border-[#f3c95f]/30"
                      title={
                        subSavePerUnit > 0
                          ? `Self-crafted (${copper(mat.unitPrice ?? 0)}) saves ${copper(subSavePerUnit * mat.quantity * crafts)} vs AH (${copper(mat.ahUnitPrice ?? 0)})`
                          : "Self-crafted from raw materials"
                      }
                    >
                      <Hammer className="w-2.5 h-2.5" />
                      Craft{subSavePerUnit > 0 ? ` −${copper(subSavePerUnit * mat.quantity * crafts)}` : ""}
                    </span>
                  )}
                  {mat.priceSource === "ah" &&
                    house !== "neutral" &&
                    mat.unitPrice !== null &&
                    (() => {
                      const bhFloor = houseFloors.get(mat.id)?.neutral;
                      const unitSave = bhFloor ? mat.unitPrice - bhFloor : 0;
                      if (!bhFloor || unitSave < 500) return null;
                      return (
                        <span
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-[#f3c95f]/12 text-[#f3c95f] border border-[#f3c95f]/30"
                          title={`Blackwater floor is ${copper(bhFloor)} vs ${houseLabel} ${copper(mat.unitPrice)} — save ${copper(unitSave * mat.quantity * crafts)} on this batch`}
                        >
                          BW saves {copper(unitSave * mat.quantity * crafts)}
                        </span>
                      );
                    })()}
                </div>

                {mat.priceSource === "craft" && mat.craftIngredients && mat.craftIngredients.length > 0 ? (
                  <div className="text-[11px] text-[#978a73] mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="text-[#6e6354]">Uses:</span>
                    {mat.craftIngredients.map((ing, i) => (
                      <span key={`${ing.id}-${i}`} className="inline-flex items-center gap-1">
                        <span className="text-[#f3e9d7] font-medium tabular">{ing.quantity * crafts}×</span>
                        <span>{ing.name}</span>
                        <span className={ing.priceSource === "vendor" ? "text-[#7fd693]" : "text-[#978a73]"}>
                          ({ing.priceSource === "vendor" ? "Vendor" : copper(ing.unitPrice ?? 0)})
                        </span>
                      </span>
                    ))}
                  </div>
                ) : (
                  <div className="text-[11px] text-[#6e6354]">
                    {mat.priceSource === "vendor"
                      ? "Vendor supply"
                      : mat.listedQty > 0
                        ? `${mat.listedQty.toLocaleString()} listed on ${houseLabel}`
                        : mat.missingReason || "No AH listing"}
                  </div>
                )}
              </div>
            </div>

            <div className="text-right shrink-0">
              {mat.subtotal !== null ? (
                <>
                  <Money value={mat.subtotal * crafts} size="sm" />
                  {mat.quantity * crafts > 1 && mat.unitPrice !== null && (
                    <div className="text-[10.5px] text-[#6e6354]">
                      <Money value={mat.unitPrice} size="sm" tone="muted" /> ea
                    </div>
                  )}
                </>
              ) : (
                <span className="text-xs text-[#e06253]">{mat.missingReason || "No price"}</span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function BatchPicker({
  crafts,
  onChange
}: {
  crafts: number;
  onChange: (next: number) => void;
}) {
  return (
    <div className="flex items-center gap-1.5">
      <div className="inline-flex items-center rounded-[6px] fv-inset h-8 px-1">
        <button
          type="button"
          onClick={() => onChange(Math.max(1, crafts - 1))}
          className="p-1 text-[#cdbfa7] hover:text-[#f3c95f] cursor-pointer"
          aria-label="Decrease crafts"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
        <input
          type="number"
          min={1}
          max={999}
          value={crafts}
          onChange={e => onChange(Math.max(1, Math.min(999, Number(e.target.value) || 1)))}
          className="w-10 text-center text-xs font-semibold bg-transparent text-[#f3e9d7] focus:outline-none tabular"
          aria-label="Number of crafts"
        />
        <button
          type="button"
          onClick={() => onChange(Math.min(999, crafts + 1))}
          className="p-1 text-[#cdbfa7] hover:text-[#f3c95f] cursor-pointer"
          aria-label="Increase crafts"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
      </div>
      {[1, 5, 20, 100].map(preset => (
        <button
          key={preset}
          type="button"
          onClick={() => onChange(preset)}
          className={`h-8 px-2.5 rounded-[6px] text-xs font-medium cursor-pointer ${
            crafts === preset ? "fv-pill-active" : "fv-pill"
          }`}
        >
          ×{preset}
        </button>
      ))}
    </div>
  );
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

  const { shoppingListText, auctionatorTerms, hasAhMat } = useMemo(
    () => expandMaterialsForShopping(deal.materials, crafts),
    [deal.materials, crafts]
  );

  const auctionatorString = useMemo(
    () => buildAuctionatorSearchList(`Craft: ${deal.name}`, auctionatorTerms),
    [deal.name, auctionatorTerms]
  );

  const orderBookHouse: OrderBookHouse =
    deal.house === "neutral" ? "neutral" : deal.house === "alliance" ? "alliance" : "horde";

  return (
    <div className="fv-det px-4 py-4">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Materials & Batch Calculator */}
        <div className="lg:col-span-7 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-[11px] font-semibold tracking-wider uppercase text-[#f3c95f]">
                MATERIALS
              </span>
              <span className="text-xs text-[#6e6354] ml-2">
                for {crafts} {crafts === 1 ? "craft" : "crafts"} ({crafts * deal.yieldQty} output)
              </span>
            </div>
            <BatchPicker crafts={crafts} onChange={setCrafts} />
          </div>

          <MaterialRowsList
            materials={deal.materials}
            crafts={crafts}
            house={deal.house}
            houseLabel={CRAFTING_HOUSES[deal.house]}
            houseFloors={houseFloors}
          />

          <div className="rounded-[6px] bg-[#14100d] border border-[rgba(214,177,120,0.16)] px-3.5 py-2.5 space-y-1.5 text-xs">
            <div className="flex justify-between text-[#978a73]">
              <span>Materials total</span>
              <Money value={totalCost} size="sm" />
            </div>
            <div className="flex justify-between text-[#978a73]">
              <span>
                {deal.vendorBeatsAh
                  ? `Vendor sellback (${crafts * deal.yieldQty}× · 0% cut)`
                  : `Sells for, after ${deal.cutPercent}% cut (${crafts * deal.yieldQty}×)`}
              </span>
              <Money value={totalNet} size="sm" />
            </div>
            <div className="flex justify-between items-baseline pt-1.5 border-t border-[rgba(214,177,120,0.16)] font-semibold text-[#f3e9d7]">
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
            <CopyButton text={shoppingListText} label="Copy shopping list" size="sm" className="h-8!" />
            {hasAhMat && (
              <CopyButton text={auctionatorString} label="Copy for Auctionator" size="sm" className="h-8!" />
            )}
          </div>
        </div>

        {/* Right: Selling Signals, Order Book & Recipe Source */}
        <div className="lg:col-span-5 lg:border-l lg:border-[rgba(214,177,120,0.16)] lg:pl-5 space-y-3">
          <div>
            <span className="text-[11px] font-semibold tracking-wider uppercase text-[#f3c95f]">
              SELLING SIGNALS
            </span>
            <span className="text-xs text-[#6e6354] ml-2">per unit on {CRAFTING_HOUSES[deal.house]}</span>
          </div>

          {deal.productId && !deal.isBop && !deal.vendorBeatsAh && (
            <OrderBookStrip itemId={deal.productId} house={orderBookHouse} />
          )}

          <dl className="divide-y divide-[rgba(214,177,120,0.10)] text-xs">
            <div className="flex justify-between py-1.5">
              <dt className="text-[#978a73]">Cheapest buyout ({CRAFTING_HOUSES[deal.house]})</dt>
              <dd><Money value={deal.floor} size="sm" emptyText="Not listed" /></dd>
            </div>
            <div className="flex justify-between py-1.5">
              <dt className="text-[#f3c95f] font-medium">Blackwater (BW) floor</dt>
              <dd>
                <Money
                  value={deal.productId && !deal.isBop ? houseFloors.get(deal.productId)?.neutral : null}
                  size="sm"
                  tone="gold"
                  emptyText="Not listed"
                />
              </dd>
            </div>
            <div className="flex justify-between py-1.5">
              <dt className="text-[#978a73]">Market value</dt>
              <dd><Money value={deal.market} size="sm" tone="muted" /></dd>
            </div>
            {deal.med14d && (
              <div className="flex justify-between py-1.5">
                <dt className="text-[#978a73]">14-day median (Horde)</dt>
                <dd><Money value={deal.med14d} size="sm" tone="gold" /></dd>
              </div>
            )}
            {deal.deposit24h && !deal.vendorBeatsAh && (
              <div className="flex justify-between py-1.5">
                <dt className="text-[#978a73]">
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
              <dt className="text-[#978a73]">On sale now</dt>
              <dd className="text-[#f3e9d7] tabular">{deal.stockQty !== null ? `${deal.stockQty.toLocaleString()} units` : "—"}</dd>
            </div>
            <div className="flex justify-between py-1.5">
              <dt className="text-[#978a73]">Est. sold per day</dt>
              <dd className="text-[#f3e9d7] tabular">
                {deal.demand !== null ? `≈${deal.demand.toLocaleString("en-US", { maximumFractionDigits: 1 })}` : "—"}
              </dd>
            </div>
            <div className="flex justify-between py-1.5">
              <dt className="text-[#978a73]">Regional sale rate</dt>
              <dd className="text-[#f3e9d7] tabular">
                {deal.saleRate !== null ? `${Math.round(deal.saleRate * 100)}%` : "—"}
              </dd>
            </div>
            <div className="flex justify-between py-1.5">
              <dt className="text-[#978a73]">Stock speed</dt>
              <dd className="text-[#f3e9d7] tabular">
                {deal.stockDays !== null ? `${stockDaysText(deal.stockDays)}d · ${speedLabel(deal.stockDays)}` : "—"}
              </dd>
            </div>
            <div className="flex justify-between py-1.5">
              <dt className="text-[#978a73]">Vendor pays ({deal.yieldQty}×)</dt>
              <dd>
                <Money
                  value={deal.vendorSellValue}
                  size="sm"
                  tone={deal.vendorBeatsAh ? "positive" : "muted"}
                />
              </dd>
            </div>
            <div className="flex justify-between py-1.5">
              <dt className="text-[#978a73]">Daily potential</dt>
              <dd><Money value={deal.dailyPotential} size="sm" tone={deal.dailyPotential && deal.dailyPotential > 0 ? "gold" : "muted"} /></dd>
            </div>
          </dl>

          <div className="pt-2 border-t border-[rgba(214,177,120,0.16)] space-y-2">
            <span className="text-[11px] font-semibold tracking-wider uppercase text-[#f3c95f]">
              RECIPE SOURCE
            </span>
            {deal.taughtBy.length === 0 ? (
              <p className="text-xs text-[#978a73]">Learned from a profession trainer or quest/spell.</p>
            ) : (
              <div className="space-y-1.5">
                {deal.taughtBy.map((id, i) => (
                  <div key={id} className="p-2 rounded-[6px] bg-[#0d0b09] border border-[rgba(214,177,120,0.16)] space-y-1">
                    <a
                      href={`https://umbralmarket.com/forever/item/${id}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs font-medium text-[#f3c95f] hover:underline inline-flex items-center gap-1"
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

          <div className="flex flex-wrap items-center gap-2 pt-1">
            {deal.productId && (
              <>
                <a
                  href={`https://umbralmarket.com/forever/item/${deal.productId}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="fv-btn-ghost h-8 px-2.5 rounded-[6px] text-xs font-medium inline-flex items-center gap-1"
                >
                  Umbral Item <ExternalLink className="w-3 h-3" />
                </a>
                <a
                  href={`https://www.wowhead.com/forever/item=${deal.productId}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="fv-btn-ghost h-8 px-2.5 rounded-[6px] text-xs font-medium inline-flex items-center gap-1"
                >
                  Wowhead <ExternalLink className="w-3 h-3" />
                </a>
              </>
            )}
            <button
              type="button"
              onClick={() => onToggleWatchlist(deal.id)}
              className={`h-8 px-2.5 rounded-[6px] text-xs font-medium inline-flex items-center gap-1 cursor-pointer ${
                isWatched ? "fv-pill-active" : "fv-btn-ghost"
              }`}
            >
              <Star className={`w-3.5 h-3.5 ${isWatched ? "fill-[#f3c95f]" : ""}`} />
              {isWatched ? "Watched" : "Watch"}
            </button>
            <button
              type="button"
              onClick={() => onToggleIgnored(deal.id)}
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

function DeCraftExpandedDetail({
  deal,
  vendors,
  houseFloors,
  isWatched,
  isIgnored,
  onToggleWatchlist,
  onToggleIgnored
}: {
  deal: DisenchantDeal;
  vendors: VendorCatalog | null;
  houseFloors: Map<number, Partial<Record<HouseKey, number>>>;
  isWatched: boolean;
  isIgnored: boolean;
  onToggleWatchlist: (id: number) => void;
  onToggleIgnored: (id: number) => void;
}) {
  const [crafts, setCrafts] = useState(1);
  const materials = deal.materials ?? [];
  const totalCost = deal.cost * crafts;
  const totalDeNet = deal.expectedDeNet * crafts;
  const totalProfit = deal.profit * crafts;

  const { shoppingListText, auctionatorTerms, hasAhMat } = useMemo(
    () =>
      materials.length > 0
        ? expandMaterialsForShopping(materials, crafts)
        : {
            shoppingListText: deal.reagentsSummary || deal.name,
            auctionatorTerms: [],
            hasAhMat: false
          },
    [materials, crafts, deal.reagentsSummary, deal.name]
  );

  const auctionatorString = useMemo(
    () => buildAuctionatorSearchList(`Craft→DE: ${deal.name}`, auctionatorTerms),
    [deal.name, auctionatorTerms]
  );

  return (
    <div className="fv-det px-4 py-4">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Materials & Batch Calculator */}
        <div className="lg:col-span-7 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-[11px] font-semibold tracking-wider uppercase text-[#f3c95f]">
                CRAFTING MATERIALS
              </span>
              <span className="text-xs text-[#6e6354] ml-2">
                for {crafts} {crafts === 1 ? "craft" : "crafts"} → Disenchant
              </span>
            </div>
            <BatchPicker crafts={crafts} onChange={setCrafts} />
          </div>

          {materials.length > 0 ? (
            <MaterialRowsList
              materials={materials}
              crafts={crafts}
              house="horde"
              houseLabel="Horde"
              houseFloors={houseFloors}
            />
          ) : (
            <div className="rounded-[6px] bg-[#0d0b09] border border-[rgba(214,177,120,0.16)] px-3 py-2.5 text-xs text-[#cdbfa7]">
              {deal.reagentsSummary || "Reagents unavailable"}
            </div>
          )}

          <div className="rounded-[6px] bg-[#14100d] border border-[rgba(214,177,120,0.16)] px-3.5 py-2.5 space-y-1.5 text-xs">
            <div className="flex justify-between text-[#978a73]">
              <span>Materials total</span>
              <Money value={totalCost} size="sm" />
            </div>
            <div className="flex justify-between text-[#978a73]">
              <span>Expected DE payout (after 5% Horde mat cut)</span>
              <Money value={totalDeNet} size="sm" />
            </div>
            <div className="flex justify-between items-baseline pt-1.5 border-t border-[rgba(214,177,120,0.16)] font-semibold text-[#f3e9d7]">
              <span>Expected DE profit ({crafts === 1 ? "per craft" : `${crafts} crafts`})</span>
              <Money value={totalProfit} sign="+" tone="positive" size="md" />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <CopyButton text={shoppingListText} label="Copy shopping list" size="sm" className="h-8!" />
            {hasAhMat && (
              <CopyButton text={auctionatorString} label="Copy for Auctionator" size="sm" className="h-8!" />
            )}
          </div>
        </div>

        {/* Right: DE Yield Probability Table & Recipe Source */}
        <div className="lg:col-span-5 lg:border-l lg:border-[rgba(214,177,120,0.16)] lg:pl-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold tracking-wider uppercase text-[#f3c95f]">
              DISENCHANT YIELD ODDS{deal.arcaneSalvager ? " · SALVAGER ON" : ""}
            </span>
            <span className="text-[11px] text-[#6e6354] tabular">
              iLvl {deal.itemLevel} · Req Ench {deal.reqEnchanting}
            </span>
          </div>

          <div className="rounded-[6px] bg-[#0d0b09] border border-[rgba(214,177,120,0.16)] divide-y divide-[rgba(214,177,120,0.10)]">
            {deal.yields.map(y => {
              const hasSalvagerBonus =
                Boolean(deal.arcaneSalvager) && (y.kind === "dust" || y.kind === "essence");
              return (
                <div key={y.matId} className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <ItemIcon icon={y.icon} quality={y.kind === "crystal" ? 4 : y.kind === "shard" ? 3 : 2} size="sm" />
                    <div className="min-w-0">
                      <div className="font-medium text-[#f3e9d7] truncate">
                        {y.name}
                        {hasSalvagerBonus && (
                          <span className="ml-1.5 text-[10px] font-semibold text-[#f3c95f]">
                            +0.5 Salvager
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-[#6e6354] tabular">
                        {y.chancePct}% · {y.minQty === y.maxQty ? `${y.minQty}×` : `${y.minQty}–${y.maxQty}×`}
                        {hasSalvagerBonus ? ` (avg ${y.avgQty.toFixed(1)}×)` : ""} @{" "}
                        <Money value={y.unitPrice} size="xs" tone="muted" />
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <Money value={y.expectedValue * crafts} size="sm" tone="gold" />
                    <div className="text-[10.5px] text-[#6e6354]">EV contrib</div>
                  </div>
                </div>
              );
            })}
            <div className="flex items-center justify-between px-3 py-2 text-xs bg-[#14100d]">
              <span className="text-[#978a73]">Gross EV / Net (−5%)</span>
              <span className="tabular">
                <Money value={deal.expectedDeGross * crafts} size="xs" tone="muted" />
                <span className="text-[#6e6354] mx-1">→</span>
                <Money value={totalDeNet} size="sm" tone="positive" />
              </span>
            </div>
          </div>

          {deal.hordeFloor !== null && !deal.isBop && (
            <div className="rounded-[6px] bg-[#0d0b09] border border-[rgba(214,177,120,0.16)] px-3 py-2 flex items-center justify-between text-xs">
              <span className="text-[#978a73]">Direct Horde AH floor ({deal.hordeQty} listed)</span>
              <Money value={deal.hordeFloor} size="sm" />
            </div>
          )}

          {deal.isBop && (
            <div className="rounded-[6px] bg-[#f3c95f]/10 border border-[#f3c95f]/30 px-3 py-2 text-xs text-[#f3c95f]">
              Bind on Pickup — requires {deal.profession ? CRAFTING_PROFESSIONS[deal.profession as CraftingProfession] ?? deal.profession : "crafting"} and Enchanting ({deal.reqEnchanting}+) on the same character.
            </div>
          )}

          <div className="pt-1 border-t border-[rgba(214,177,120,0.16)] space-y-2">
            <span className="text-[11px] font-semibold tracking-wider uppercase text-[#f3c95f]">
              RECIPE SOURCE
            </span>
            {!deal.taughtBy || deal.taughtBy.length === 0 ? (
              <p className="text-xs text-[#978a73]">Learned from a profession trainer or quest.</p>
            ) : (
              <div className="space-y-1.5">
                {deal.taughtBy.map((id, i) => (
                  <div key={id} className="p-2 rounded-[6px] bg-[#0d0b09] border border-[rgba(214,177,120,0.16)] space-y-1">
                    <a
                      href={`https://umbralmarket.com/forever/item/${id}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs font-medium text-[#f3c95f] hover:underline inline-flex items-center gap-1"
                    >
                      {deal.taughtByNames?.[i] || `Recipe #${id}`}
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

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <a
              href={`https://umbralmarket.com/forever/item/${deal.id}`}
              target="_blank"
              rel="noopener noreferrer"
              className="fv-btn-ghost h-8 px-2.5 rounded-[6px] text-xs font-medium inline-flex items-center gap-1"
            >
              Umbral Item <ExternalLink className="w-3 h-3" />
            </a>
            <a
              href={`https://www.wowhead.com/forever/item=${deal.id}`}
              target="_blank"
              rel="noopener noreferrer"
              className="fv-btn-ghost h-8 px-2.5 rounded-[6px] text-xs font-medium inline-flex items-center gap-1"
            >
              Wowhead <ExternalLink className="w-3 h-3" />
            </a>
            <button
              type="button"
              onClick={() => onToggleWatchlist(deal.id)}
              className={`h-8 px-2.5 rounded-[6px] text-xs font-medium inline-flex items-center gap-1 cursor-pointer ${
                isWatched ? "fv-pill-active" : "fv-btn-ghost"
              }`}
            >
              <Star className={`w-3.5 h-3.5 ${isWatched ? "fill-[#f3c95f]" : ""}`} />
              {isWatched ? "Watched" : "Watch"}
            </button>
            <button
              type="button"
              onClick={() => onToggleIgnored(deal.id)}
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

function SellPriceCell({
  deal,
  house,
  houseFloors,
  bwMetaMap
}: {
  deal: CraftingDeal;
  house: CraftingHouseKey;
  houseFloors: Map<number, Partial<Record<HouseKey, number>>>;
  bwMetaMap?: Map<number, BwHouseMeta>;
}) {
  if (deal.vendorBeatsAh) {
    const unitVendor =
      deal.vendorSellValue !== null && deal.yieldQty > 1
        ? Math.round(deal.vendorSellValue / deal.yieldQty)
        : null;
    return (
      <div className="inline-flex flex-col items-end leading-tight text-right">
        <div className="inline-flex items-baseline gap-1.5">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#7fd693] leading-none">
            Vendor
          </span>
          <Money value={deal.vendorSellValue} size="sm" tone="positive" />
        </div>
        <div className="inline-flex items-center gap-1.5 mt-1 text-[10.5px] leading-none text-[#7c705d] tabular">
          {deal.gross !== null && (
            <>
              <span>AH</span>
              <Money value={deal.gross} size="xs" tone="muted" />
              <span>·</span>
            </>
          )}
          <span>
            0% cut{unitVendor !== null ? ` · ×${deal.yieldQty} (${copper(unitVendor)})` : ""}
          </span>
        </div>
      </div>
    );
  }

  const hordeUnit =
    deal.productId && !deal.isBop ? houseFloors.get(deal.productId)?.horde ?? null : null;
  const bwUnit =
    deal.productId && !deal.isBop ? houseFloors.get(deal.productId)?.neutral ?? null : null;
  const bwTotal = bwUnit !== null ? bwUnit * deal.yieldQty : null;
  const hordeTotal = hordeUnit !== null ? hordeUnit * deal.yieldQty : null;

  const subNote =
    deal.gross !== null
      ? deal.yieldQty > 1
        ? `×${deal.yieldQty} (${copper(deal.floor ?? 0)} ea) · −${deal.cutPercent}%`
        : `−${deal.cutPercent}%`
      : "unlisted";

  if (house === "neutral" || house === "alliance") {
    const isBw = house === "neutral";
    return (
      <div className="inline-flex flex-col items-end leading-tight text-right">
        <div className="inline-flex items-baseline gap-1.5">
          <span
            className={`text-[10px] font-semibold uppercase tracking-wider leading-none ${
              isBw ? "text-[#f3c95f]" : "text-[#5fb9ee]"
            }`}
          >
            {isBw ? "BW" : "A"}
          </span>
          <Money value={deal.gross} size="sm" tone="gold" />
        </div>
        <div className="inline-flex items-center gap-1.5 mt-1 text-[10.5px] leading-none text-[#7c705d] tabular">
          <span className="text-[10px] font-semibold uppercase text-[#978a73]">
            {isBw ? "H" : "BW"}
          </span>
          <Money value={isBw ? hordeTotal : bwTotal} size="xs" tone="muted" />
          <span>· {subNote}</span>
        </div>
      </div>
    );
  }

  return (
    <DualHousePrice
      hordeLabel={house === "local" ? "Local" : "H"}
      hordeFloor={deal.gross}
      bwFloor={bwTotal}
      bwMeta={deal.productId && !deal.isBop ? bwMetaMap?.get(deal.productId) ?? null : null}
      mode="sell"
      subNote={subNote}
    />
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
  onOpenDurotarGuide,
  craftDeShuffles,
  deKeyMatPrices,
  cooldownUsedAt = EMPTY_COOLDOWNS,
  nowMs,
  onSetCooldownUsed = NOOP_COOLDOWN,
  initialMode,
  arcaneSalvager,
  onToggleArcaneSalvager,
  hasSidebarBrowse = false,
  externalCategory,
  externalSlot,
  onExternalCategoryChange,
  onExternalSlotChange,
  onBrowseCounts
}: CraftingViewProps) {
  const [mode, setMode] = useSessionState<ActiveCraftingTab>(
    "crafting:mode:v2",
    initialMode && initialMode !== "all" ? initialMode : "ah"
  );
  useEffect(() => {
    if (initialMode) {
      setMode(initialMode === "all" ? "ah" : initialMode);
    }
  }, [initialMode, setMode]);

  const [house, setHouse] = useSessionState<CraftingHouseKey>("crafting:house", "horde");
  const [profession, setProfession] = useSessionState<CraftingProfession | "all">("crafting:prof", "all");
  const [query, setQuery] = useSessionState("crafting:query", "");
  const deferredQuery = useDeferredValue(query);

  // Craft -> AH state (fresh v2 key defaults profitableOnly to true!)
  const [localAhCategory, setLocalAhCategory] = useSessionState<"all" | CraftingCategory>("crafting:ah:cat:v1", "all");
  const [localAhSlot, setLocalAhSlot] = useSessionState<"all" | CraftingSlot>("crafting:ah:slot:v1", "all");
  const [slotsExpanded, setSlotsExpanded] = useState(false);
  const [groupByCategory, setGroupByCategory] = useSessionState<boolean>("crafting:ah:groupByCat:v1", false);
  const [profitableOnly, setProfitableOnly] = useSessionState("crafting:profOnly:v2", true);
  const [craftSubMats, setCraftSubMats] = useSessionState("crafting:subMats:v1", true);
  const [minProfit, setMinProfit] = useSessionState("crafting:minProfit", "");
  const [minDaily, setMinDaily] = useSessionState("crafting:minDaily", "");
  const [minSaleRate, setMinSaleRate] = useSessionState("crafting:minSaleRate", 0);
  const [maxStockDays, setMaxStockDays] = useSessionState("crafting:maxStock", "");
  const [sourceFilter, setSourceFilter] = useSessionState<"all" | "trainer" | "item" | "durotar">("crafting:source", "all");
  const [sort, setSort] = useSessionState<AhSortKey>("crafting:sort", "profit");
  const [direction, setDirection] = useSessionState<"asc" | "desc">("crafting:dir", "desc");
  const [limit, setLimit] = useState(60);
  const [expandedKey, setExpandedKey] = useState<string | null>(null);

  // Craft -> DE state
  const [localDeCategory, setLocalDeCategory] = useSessionState<"all" | "weapon" | "armor">("crafting:de:cat", "all");
  const [localDeSlot, setLocalDeSlot] = useSessionState<"all" | CraftingSlot>("crafting:de:slot:v1", "all");
  const [deQuality, setDeQuality] = useSessionState<"all" | "2" | "3" | "4">("crafting:de:qual", "all");
  const [deTargetMatId, setDeTargetMatId] = useSessionState<number | "all">("crafting:de:mat", "all");
  const [deMaxEnchSkill, setDeMaxEnchSkill] = useSessionState("crafting:de:enchSkill", "");
  const [deMinProfitSilver, setDeMinProfitSilver] = useSessionState("crafting:de:minS", "1");
  const [deMinRoiPct, setDeMinRoiPct] = useSessionState("crafting:de:minRoi", "0");
  const [deIncludeBop, setDeIncludeBop] = useSessionState("crafting:de:bop", false);
  const [deSort, setDeSort] = useSessionState<DeSortKey>("crafting:de:sort", "profit");
  const [deDir, setDeDir] = useSessionState<"asc" | "desc">("crafting:de:dir", "desc");
  const [deLimit, setDeLimit] = useState(60);
  const [deMatsOpen, setDeMatsOpen] = useState(false);

  // Sync external Browse tree category / slot with local state cleanly
  const ahCategory: "all" | CraftingCategory =
    externalCategory !== undefined && onExternalCategoryChange ? externalCategory : localAhCategory;
  const ahSlot: "all" | CraftingSlot =
    externalSlot !== undefined && onExternalSlotChange ? externalSlot : localAhSlot;
  const deCategory: "all" | "weapon" | "armor" =
    externalCategory !== undefined &&
    onExternalCategoryChange &&
    (externalCategory === "all" || externalCategory === "armor" || externalCategory === "weapon")
      ? externalCategory
      : localDeCategory;
  const deSlot: "all" | CraftingSlot =
    externalSlot !== undefined && onExternalSlotChange ? externalSlot : localDeSlot;

  const setAhCategory = useCallback(
    (next: "all" | CraftingCategory) => {
      setLocalAhCategory(next);
      if (next === "all" || next === "armor" || next === "weapon") {
        setLocalDeCategory(next);
      }
      onExternalCategoryChange?.(next);
    },
    [setLocalAhCategory, setLocalDeCategory, onExternalCategoryChange]
  );

  const setAhSlot = useCallback(
    (next: "all" | CraftingSlot) => {
      setLocalAhSlot(next);
      setLocalDeSlot(next);
      onExternalSlotChange?.(next);
    },
    [setLocalAhSlot, setLocalDeSlot, onExternalSlotChange]
  );

  const setDeCategory = useCallback(
    (next: "all" | "weapon" | "armor") => {
      setLocalDeCategory(next);
      setLocalAhCategory(next);
      onExternalCategoryChange?.(next);
    },
    [setLocalDeCategory, setLocalAhCategory, onExternalCategoryChange]
  );

  const setDeSlot = useCallback(
    (next: "all" | CraftingSlot) => {
      setLocalDeSlot(next);
      setLocalAhSlot(next);
      onExternalSlotChange?.(next);
    },
    [setLocalDeSlot, setLocalAhSlot, onExternalSlotChange]
  );

  const prevExternalCatRef = useRef(externalCategory);
  useEffect(() => {
    if (externalCategory !== undefined) {
      setLocalAhCategory(externalCategory);
      if (externalCategory === "all" || externalCategory === "armor" || externalCategory === "weapon") {
        setLocalDeCategory(externalCategory);
      } else if (prevExternalCatRef.current !== externalCategory && mode === "de") {
        setMode("ah");
      }
      if (prevExternalCatRef.current !== externalCategory) {
        setLimit(60);
        setDeLimit(60);
      }
    }
    prevExternalCatRef.current = externalCategory;
  }, [externalCategory, mode, setLocalAhCategory, setLocalDeCategory, setMode]);

  const prevExternalSlotRef = useRef(externalSlot);
  useEffect(() => {
    if (externalSlot !== undefined) {
      setLocalAhSlot(externalSlot);
      setLocalDeSlot(externalSlot);
      if (prevExternalSlotRef.current !== externalSlot) {
        setLimit(60);
        setDeLimit(60);
      }
    }
    prevExternalSlotRef.current = externalSlot;
  }, [externalSlot, setLocalAhSlot, setLocalDeSlot]);
  const [localArcaneSalvager, setLocalArcaneSalvager] = useSessionState(
    "crafting:de:salvager:v1",
    false
  );
  const effectiveArcaneSalvager = arcaneSalvager ?? localArcaneSalvager;
  const handleToggleArcaneSalvager =
    onToggleArcaneSalvager ?? (() => setLocalArcaneSalvager(v => !v));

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
        honoredDiscount,
        craftSubMats
      });
    } catch {
      return [];
    }
  }, [
    recipeData,
    selectedScan,
    house,
    itemCatalog,
    vendors,
    sellbacks,
    historyMap,
    houseFloors,
    useVendorReagents,
    honoredDiscount,
    craftSubMats
  ]);

  // DE mat prices & Craft -> DE shuffles (computed from Horde/active scan when recipeData is available,
  // or falls back to craftDeShuffles prop if recipeData isn't loaded yet)
  const deSourceScan = useMemo(() => {
    if (house === "local" && localScan) return localScan;
    return activeScan ?? onlineScan ?? selectedScan ?? null;
  }, [house, localScan, activeScan, onlineScan, selectedScan]);

  const computedMatPrices = useMemo(
    () => extractDeMatPrices(deSourceScan, historyMap),
    [deSourceScan, historyMap]
  );

  const keyMatPrices = useMemo(() => {
    const derived = listKeyDeMatPrices(computedMatPrices);
    return derived.length > 0 ? derived : deKeyMatPrices ?? [];
  }, [computedMatPrices, deKeyMatPrices]);

  const allCraftDeShuffles = useMemo(() => {
    if (recipeData && deSourceScan && computedMatPrices.size > 0) {
      return buildCraftDisenchantShuffles(recipeData, deSourceScan, {
        itemCatalog,
        vendors,
        honoredDiscount,
        useVendorReagents,
        craftSubMats,
        arcaneSalvager: effectiveArcaneSalvager,
        matPrices: computedMatPrices,
        houseScans
      });
    }
    return craftDeShuffles ?? [];
  }, [
    recipeData,
    deSourceScan,
    computedMatPrices,
    itemCatalog,
    vendors,
    honoredDiscount,
    useVendorReagents,
    craftSubMats,
    effectiveArcaneSalvager,
    houseScans,
    craftDeShuffles
  ]);

  const activeSkillCap = profession !== "all" ? myProfessions[profession] ?? "" : "";

  const profCounts = useMemo(() => {
    const counts: Record<string, number> = { all: 0 };
    if (mode === "de") {
      for (const d of allCraftDeShuffles) {
        if (ignoredSet.has(d.id)) continue;
        if (d.isBop && !deIncludeBop) continue;
        counts.all++;
        if (d.profession) counts[d.profession] = (counts[d.profession] || 0) + 1;
      }
      return counts;
    }
    for (const d of allDeals) {
      if (d.isBop) continue;
      counts.all++;
      counts[d.profession] = (counts[d.profession] || 0) + 1;
    }
    return counts;
  }, [mode, allDeals, allCraftDeShuffles, ignoredSet, deIncludeBop]);

  const ahCategoryCounts = useMemo(() => {
    const counts: Record<string, number> = { all: 0 };
    for (const d of allDeals) {
      if (d.isBop || ignoredSet.has(d.id)) continue;
      if (profession !== "all" && d.profession !== profession) continue;
      counts.all++;
      const cat = dealCraftingCategory(d);
      counts[cat] = (counts[cat] || 0) + 1;
    }
    return counts;
  }, [allDeals, ignoredSet, profession]);

  const ahCategoryList = useMemo(
    () => CRAFTING_CATEGORY_ORDER.filter(cat => (ahCategoryCounts[cat] ?? 0) > 0),
    [ahCategoryCounts]
  );

  const ahSlotCounts = useMemo(() => {
    const counts: Record<string, number> = { all: 0 };
    for (const d of allDeals) {
      if (d.isBop || ignoredSet.has(d.id)) continue;
      if (profession !== "all" && d.profession !== profession) continue;
      const cat = dealCraftingCategory(d);
      if (ahCategory !== "all" && cat !== ahCategory) continue;
      const s = dealCraftingSlot(d);
      if (!CRAFTING_GEAR_SLOT_ORDER.includes(s)) continue;
      counts.all++;
      counts[s] = (counts[s] || 0) + 1;
    }
    return counts;
  }, [allDeals, ignoredSet, profession, ahCategory]);

  const ahSlotList = useMemo(
    () => CRAFTING_GEAR_SLOT_ORDER.filter(s => (ahSlotCounts[s] ?? 0) > 0),
    [ahSlotCounts]
  );

  const deSlotCounts = useMemo(() => {
    const counts: Record<string, number> = { all: 0 };
    for (const d of allCraftDeShuffles) {
      if (ignoredSet.has(d.id)) continue;
      if (d.isBop && !deIncludeBop) continue;
      if (profession !== "all" && d.profession !== profession) continue;
      if (deCategory !== "all" && d.category !== deCategory) continue;
      const s = d.slot ?? classifyCraftItem(d.id, d.name, d.profession).slot;
      counts.all++;
      counts[s] = (counts[s] || 0) + 1;
    }
    return counts;
  }, [allCraftDeShuffles, ignoredSet, deIncludeBop, profession, deCategory]);

  const deSlotList = useMemo(
    () => CRAFTING_GEAR_SLOT_ORDER.filter(s => (deSlotCounts[s] ?? 0) > 0),
    [deSlotCounts]
  );

  // Emit live Browse tree counts (for active profession & mode), guarded by memoized sig ref
  const browseCountsPayload = useMemo(() => {
    const byCategory: Record<string, number> = {};
    const bySlot: Record<string, number> = {};
    let total = 0;

    if (mode === "de") {
      for (const d of allCraftDeShuffles) {
        if (ignoredSet.has(d.id)) continue;
        if (d.isBop && !deIncludeBop) continue;
        if (profession !== "all" && d.profession !== profession) continue;
        total++;
        if (d.category) {
          byCategory[d.category] = (byCategory[d.category] || 0) + 1;
        }
        const s = d.slot ?? classifyCraftItem(d.id, d.name, d.profession).slot;
        bySlot[s] = (bySlot[s] || 0) + 1;
      }
    } else {
      for (const d of allDeals) {
        if (d.isBop || ignoredSet.has(d.id)) continue;
        if (profession !== "all" && d.profession !== profession) continue;
        total++;
        const cat = dealCraftingCategory(d);
        byCategory[cat] = (byCategory[cat] || 0) + 1;
        const s = dealCraftingSlot(d);
        bySlot[s] = (bySlot[s] || 0) + 1;
      }
    }

    const catSig = Object.keys(byCategory)
      .sort()
      .map(k => `${k}:${byCategory[k]}`)
      .join(",");
    const slotSig = Object.keys(bySlot)
      .sort()
      .map(k => `${k}:${bySlot[k]}`)
      .join(",");
    const sig = `${total}|${catSig}|${slotSig}`;
    return { total, byCategory, bySlot, sig };
  }, [mode, allDeals, allCraftDeShuffles, ignoredSet, deIncludeBop, profession]);

  const lastBrowseSigRef = useRef<string>("");
  useEffect(() => {
    if (!onBrowseCounts) return;
    if (lastBrowseSigRef.current === browseCountsPayload.sig) return;
    lastBrowseSigRef.current = browseCountsPayload.sig;
    onBrowseCounts({
      total: browseCountsPayload.total,
      byCategory: browseCountsPayload.byCategory,
      bySlot: browseCountsPayload.bySlot
    });
  }, [onBrowseCounts, browseCountsPayload]);

  useEffect(() => {
    if (allDeals.length === 0) return;
    if (ahCategory !== "all" && (ahCategoryCounts[ahCategory] ?? 0) === 0) {
      setAhCategory("all");
    }
  }, [allDeals.length, ahCategory, ahCategoryCounts, setAhCategory]);

  useEffect(() => {
    if (allDeals.length === 0) return;
    if (ahSlot !== "all" && (ahSlotCounts[ahSlot] ?? 0) === 0) {
      setAhSlot("all");
    }
  }, [allDeals.length, ahSlot, ahSlotCounts, setAhSlot]);

  useEffect(() => {
    if (allCraftDeShuffles.length === 0) return;
    if (deSlot !== "all" && (deSlotCounts[deSlot] ?? 0) === 0) {
      setDeSlot("all");
    }
  }, [allCraftDeShuffles.length, deSlot, deSlotCounts, setDeSlot]);

  const filtered = useMemo(
    () =>
      filterCraftingDeals(allDeals, {
        query: deferredQuery,
        profession,
        category: ahCategory,
        slot: ahSlot,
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
        hideBop: true,
        ignoredIds: ignoredSet
      }),
    [
      allDeals,
      deferredQuery,
      profession,
      ahCategory,
      ahSlot,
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

  const filteredDe = useMemo(() => {
    const base = filterDisenchantDeals(allCraftDeShuffles, {
      source: "craft",
      category: deCategory,
      slot: deSlot,
      quality: deQuality,
      profession,
      targetMatId: deTargetMatId,
      maxEnchantingSkill: deMaxEnchSkill,
      minProfitSilver: deMinProfitSilver,
      minRoiPct: deMinRoiPct,
      includeBop: deIncludeBop,
      query: deferredQuery,
      sort: deSort,
      direction: deDir,
      ignoredIds: ignoredSet
    });
    if (activeSkillCap === "" || Number(activeSkillCap) >= 300) return base;
    const cap = Number(activeSkillCap);
    if (!Number.isFinite(cap) || cap <= 0) return base;
    return base.filter(d => d.recipeSkill !== undefined && d.recipeSkill <= cap);
  }, [
    allCraftDeShuffles,
    deCategory,
    deSlot,
    deQuality,
    profession,
    deTargetMatId,
    deMaxEnchSkill,
    deMinProfitSilver,
    deMinRoiPct,
    deIncludeBop,
    deferredQuery,
    deSort,
    deDir,
    ignoredSet,
    activeSkillCap
  ]);

  const effectiveNowMs = nowMs ?? Date.now();
  const cooldownEval = useMemo(
    () => evaluateCooldowns(houseFloors, cooldownUsedAt, effectiveNowMs, undefined, historyMap),
    [houseFloors, cooldownUsedAt, effectiveNowMs, historyMap]
  );

  // MetricStrip stats — strictly scoped to selected profession!
  const ahStats = useMemo(() => {
    let total = 0;
    let profitable = 0;
    let sellsWell = 0;
    let vendorShuffles = 0;
    let bestBet: CraftingDeal | null = null;
    for (const d of allDeals) {
      if (d.isBop || ignoredSet.has(d.id)) continue;
      if (profession !== "all" && d.profession !== profession) continue;
      total++;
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
    return { total, profitable, sellsWell, vendorShuffles, bestBet };
  }, [allDeals, ignoredSet, hideSpikes, profession]);

  const deStats = useMemo(() => {
    let boeCount = 0;
    let bopCount = 0;
    let best: DisenchantDeal | null = null;
    let roiSum = 0;
    for (const d of allCraftDeShuffles) {
      if (ignoredSet.has(d.id)) continue;
      if (profession !== "all" && d.profession !== profession) continue;
      if (d.isBop) bopCount++;
      else boeCount++;
      if (d.isBop && !deIncludeBop) continue;
      if (!best || d.profit > best.profit) best = d;
      roiSum += d.roi;
    }
    const visibleTotal = deIncludeBop ? boeCount + bopCount : boeCount;
    return {
      boeCount,
      bopCount,
      best,
      avgRoi: visibleTotal > 0 ? roiSum / visibleTotal : 0
    };
  }, [allCraftDeShuffles, ignoredSet, profession, deIncludeBop]);

  const cdStats = useMemo(() => {
    const tracked = cooldownEval.filter(c => c.usedAtMs !== null);
    const ready = tracked.filter(c => c.isReady).length;
    const best = cooldownEval.reduce<typeof cooldownEval[number] | null>(
      (acc, cur) =>
        (cur.dailyProfit ?? 0) > (acc?.dailyProfit ?? 0) ? cur : acc,
      null
    );
    return { tracked: tracked.length, ready, total: cooldownEval.length, best };
  }, [cooldownEval]);

  const metricsItems: MetricStripItem[] = useMemo(() => {
    const profLabel = profession === "all" ? "Recipes" : CRAFTING_PROFESSIONS[profession];
    if (mode === "de") {
      return [
        {
          label: profession === "all" ? "BoE shuffles" : `${profLabel} BoE`,
          value: deStats.boeCount.toLocaleString(),
          sub: deStats.bopCount > 0 ? `+${deStats.bopCount} BoP` : undefined
        },
        { label: "Matching", value: filteredDe.length.toLocaleString() },
        {
          label: "Top DE",
          value: deStats.best ? <Money value={deStats.best.profit} size="sm" sign="+" tone="positive" /> : "—",
          sub: deStats.best?.name
        },
        {
          label: "Avg ROI",
          value: deStats.avgRoi > 0 ? `${Math.round(deStats.avgRoi * 100)}%` : "—",
          sub: `5% mat cut${craftSubMats ? " · sub-crafts" : ""}${effectiveArcaneSalvager ? " · Salvager +0.5" : ""}`
        }
      ];
    }
    if (mode === "cooldowns") {
      return [
        { label: "Cooldowns", value: cdStats.total },
        { label: "Running", value: cdStats.tracked },
        { label: "Ready", value: cdStats.ready },
        {
          label: "Best daily",
          value: cdStats.best?.dailyProfit ? (
            <Money value={cdStats.best.dailyProfit} size="sm" sign="+" tone="positive" />
          ) : (
            "—"
          ),
          sub: cdStats.best?.def.name
        }
      ];
    }
    return [
      {
        label: profLabel,
        value: allDeals.length ? ahStats.total.toLocaleString() : "—"
      },
      {
        label: "Profitable",
        value: allDeals.length ? ahStats.profitable.toLocaleString() : "—",
        sub: `${ahStats.sellsWell} fast · ${ahStats.vendorShuffles} vendor`
      },
      {
        label: "Best bet",
        value: ahStats.bestBet ? (
          <Money value={ahStats.bestBet.profit} size="sm" sign="+" tone="positive" />
        ) : (
          "—"
        ),
        sub: ahStats.bestBet?.name
      },
      {
        label: "House",
        value: CRAFTING_HOUSES[house],
        sub: `${house === "neutral" ? "15%" : "5%"} cut · ${useVendorReagents ? "vendor mats" : "AH mats"}${craftSubMats ? " · sub-crafts" : ""}`
      }
    ];
  }, [
    mode,
    profession,
    allDeals.length,
    ahStats,
    deStats,
    filteredDe.length,
    cdStats,
    house,
    useVendorReagents,
    craftSubMats,
    effectiveArcaneSalvager
  ]);

  const toggleAhSort = (col: AhSortKey) => {
    if (sort === col) setDirection(d => (d === "asc" ? "desc" : "asc"));
    else {
      setSort(col);
      setDirection(["name", "cost", "stockDays"].includes(col) ? "asc" : "desc");
    }
    setLimit(60);
  };

  const toggleDeSort = (col: DeSortKey) => {
    if (deSort === col) setDeDir(d => (d === "asc" ? "desc" : "asc"));
    else {
      setDeSort(col);
      setDeDir(["name", "cost"].includes(col) ? "asc" : "desc");
    }
    setDeLimit(60);
  };

  const resetAhFilters = () => {
    setQuery("");
    setAhCategory("all");
    setAhSlot("all");
    setProfitableOnly(true);
    setCraftSubMats(true);
    setMinProfit("");
    setMinDaily("");
    setMinSaleRate(0);
    setMaxStockDays("");
    setSourceFilter("all");
    setSort("profit");
    setDirection("desc");
    setLimit(60);
  };

  const resetDeFilters = () => {
    setQuery("");
    setDeCategory("all");
    setDeSlot("all");
    setDeQuality("all");
    setDeTargetMatId("all");
    setDeMaxEnchSkill("");
    setDeMinProfitSilver("1");
    setDeMinRoiPct("0");
    setDeIncludeBop(false);
    setCraftSubMats(true);
    setDeSort("profit");
    setDeDir("desc");
    setDeLimit(60);
  };

  const applyFastPreset = () => {
    setMode("ah");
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
    if (mode === "de") {
      downloadCsv(
        "vendor-ledger-craft-de.csv",
        ["item", "id", "profession", "slot", "skill", "ilvl", "req_ench", "bop", "cost_copper", "de_net_copper", "profit_copper", "roi_pct", "primary_mat", "reagents"],
        filteredDe.map(d => [
          d.name,
          d.id,
          d.profession ?? "",
          d.slotLabel ?? (d.slot ? CRAFTING_SLOT_LABELS[d.slot] : ""),
          d.recipeSkill ?? "",
          d.itemLevel,
          d.reqEnchanting,
          d.isBop ? "BoP" : "BoE",
          d.cost,
          d.expectedDeNet,
          d.profit,
          Math.round(d.roi * 100),
          d.primaryMatName,
          d.reagentsSummary ?? ""
        ])
      );
      return;
    }
    downloadCsv(
      `vendor-ledger-crafting-${house}.csv`,
      ["recipe", "product_id", "profession", "category", "slot", "skill", "yield_qty", "materials_copper", "sell_gross_copper", "net_profit_copper", "roi_pct", "est_sales_day", "sale_rate_pct", "daily_potential_copper"],
      filtered.map(d => [
        d.recipeName,
        d.productId ?? "",
        d.profession,
        CRAFTING_CATEGORY_LABELS[dealCraftingCategory(d)],
        CRAFTING_SLOT_LABELS[dealCraftingSlot(d)],
        d.skill ?? "",
        d.yieldQty,
        d.cost ?? "",
        d.vendorBeatsAh ? d.vendorSellValue ?? "" : d.gross ?? "",
        d.profit ?? "",
        d.roi !== null ? Math.round(d.roi * 100) : "",
        d.demand ?? "",
        d.saleRate !== null ? Math.round(d.saleRate * 100) : "",
        d.dailyPotential ?? ""
      ])
    );
  };

  // Partition Craft -> AH into Category/Slot groups (when toggled) OR semantic profit tiers BEFORE pagination
  const { grouped, visibleCount } = useMemo(() => {
    if (groupByCategory) {
      const byGroup = new Map<
        string,
        { id: string; title: string; all: CraftingDeal[]; bestProfit: number }
      >();
      for (const d of filtered) {
        const cat = dealCraftingCategory(d);
        const slot = dealCraftingSlot(d);
        const groupId = slot !== "other" ? slot : cat !== "other" ? `cat-${cat}` : "other";
        const groupTitle =
          slot !== "other"
            ? CRAFTING_SLOT_LABELS[slot]
            : cat !== "other"
              ? CRAFTING_CATEGORY_LABELS[cat]
              : CRAFTING_SLOT_LABELS.other;
        let bucket = byGroup.get(groupId);
        if (!bucket) {
          bucket = { id: groupId, title: groupTitle, all: [], bestProfit: -Infinity };
          byGroup.set(groupId, bucket);
        }
        bucket.all.push(d);
        if (d.profit !== null && d.profit > bucket.bestProfit) {
          bucket.bestProfit = d.profit;
        }
      }

      const sortedBuckets = [...byGroup.values()]
        .map(b => {
          b.all.sort(
            (a, bDeal) =>
              (bDeal.profit ?? -Infinity) - (a.profit ?? -Infinity) ||
              (bDeal.demand ?? -1) - (a.demand ?? -1) ||
              a.name.localeCompare(bDeal.name)
          );
          return b;
        })
        .sort((a, b) => {
          if (b.bestProfit !== a.bestProfit) return b.bestProfit - a.bestProfit;
          return a.title.localeCompare(b.title);
        });

      let remaining = limit;
      const out: {
        id: string;
        title: string;
        subtitle: string;
        tone: "up" | "gold" | "down" | "muted";
        totalCount: number;
        items: CraftingDeal[];
      }[] = [];

      for (const b of sortedBuckets) {
        if (remaining <= 0) break;
        const take = b.all.slice(0, remaining);
        remaining -= take.length;
        const topDeal = b.all[0];
        const tone: "up" | "gold" | "down" | "muted" =
          b.bestProfit > 0 ? "gold" : topDeal?.profit === null ? "muted" : "down";
        const subtitle =
          b.bestProfit > -Infinity
            ? `Best: ${b.bestProfit >= 0 ? "+" : "−"}${copper(Math.abs(b.bestProfit))}`
            : "Unpriced";
        out.push({
          id: b.id,
          title: `${b.title} (${b.all.length})`,
          subtitle,
          tone,
          totalCount: b.all.length,
          items: take
        });
      }

      return {
        grouped: out,
        visibleCount: out.reduce((sum, g) => sum + g.items.length, 0)
      };
    }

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
  }, [filtered, groupByCategory, sort, direction, limit]);

  const visibleDe = filteredDe.slice(0, deLimit);

  // Top 3 profitable recipes for the active view ("◆ BEST MOVES RIGHT NOW")
  const bestAhMoves = useMemo(() => {
    const positive = filtered.filter(d => d.profit !== null && d.profit > 0);
    if (!positive.length) return [];
    const ranked = [...positive].sort((a, b) => {
      const aFast = a.vendorBeatsAh || isCraftingDealLiquid(a) ? 1 : 0;
      const bFast = b.vendorBeatsAh || isCraftingDealLiquid(b) ? 1 : 0;
      if (bFast !== aFast) return bFast - aFast;
      return (b.profit ?? 0) - (a.profit ?? 0) || (b.demand ?? 0) - (a.demand ?? 0);
    });
    return ranked.slice(0, 3);
  }, [filtered]);

  const bestDeMoves = useMemo(() => {
    const positive = filteredDe.filter(d => d.profit > 0);
    if (!positive.length) return [];
    return [...positive].sort((a, b) => b.profit - a.profit || b.roi - a.roi).slice(0, 3);
  }, [filteredDe]);

  const handleSelectBestAh = useCallback(
    (deal: CraftingDeal) => {
      const rowKey = `${deal.profession}-${deal.spell ?? deal.recipeId ?? deal.id}`;
      const isVisible = grouped.some(g =>
        g.items.some(item => `${item.profession}-${item.spell ?? item.recipeId ?? item.id}` === rowKey)
      );
      if (!isVisible) {
        setQuery(deal.name);
        setLimit(60);
      }
      setExpandedKey(prev => (prev === rowKey ? null : rowKey));
      if (typeof window !== "undefined") {
        window.requestAnimationFrame(() => {
          const escaped = typeof CSS !== "undefined" && CSS.escape ? CSS.escape(rowKey) : rowKey;
          document
            .querySelector(`[data-craft-row="${escaped}"]`)
            ?.scrollIntoView({ behavior: "smooth", block: "nearest" });
        });
      }
    },
    [grouped, setQuery]
  );

  const handleSelectBestDe = useCallback(
    (deal: DisenchantDeal) => {
      const rowKey = `de-${deal.id}`;
      const isVisible = visibleDe.some(item => item.id === deal.id);
      if (!isVisible) {
        setQuery(deal.name);
        setDeLimit(60);
      }
      setExpandedKey(prev => (prev === rowKey ? null : rowKey));
      if (typeof window !== "undefined") {
        window.requestAnimationFrame(() => {
          const escaped = typeof CSS !== "undefined" && CSS.escape ? CSS.escape(rowKey) : rowKey;
          document
            .querySelector(`[data-craft-row="${escaped}"]`)
            ?.scrollIntoView({ behavior: "smooth", block: "nearest" });
        });
      }
    },
    [visibleDe, setQuery]
  );
  const deMatFilterOptions = useMemo(() => {
    const ids = new Set<number>();
    for (const d of allCraftDeShuffles) {
      for (const y of d.yields) ids.add(y.matId);
    }
    return [...ids]
      .map(id => DE_MATS[id])
      .filter((m): m is NonNullable<typeof m> => Boolean(m))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [allCraftDeShuffles]);

  const topDeShoppingList = useMemo(() => {
    const sample = filteredDe.slice(0, 15);
    const allMats = sample.flatMap(d => d.materials ?? []);
    if (!allMats.length) return "";
    const { auctionatorTerms } = expandMaterialsForShopping(allMats, 1);
    return buildAuctionatorSearchList("Craft→DE Top Mats", auctionatorTerms);
  }, [filteredDe]);

  const autoShowAhSlots =
    ahCategory === "armor" ||
    ahCategory === "weapon" ||
    (profession !== "all" && GEAR_PROFESSIONS.has(profession)) ||
    ahSlot !== "all";
  const showAhSlotRow = ahSlotList.length > 0 && (autoShowAhSlots || slotsExpanded);

  return (
    <div className="space-y-3">
      <DeskHero
        icon={DESK_ICONS.crafting}
        title="Crafting"
        description={
          mode === "de"
            ? "Craft green, blue & epic gear and disenchant for profit with live sub-mat pricing."
            : mode === "cooldowns"
              ? "Track 24h–96h profession cooldowns with cheapest mat sourcing."
              : "Every WoW Forever recipe priced against live AH floors, vendor mats, and self-crafted intermediates."
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <DeskTabs
              active={mode}
              onChange={next => {
                setMode(next as ActiveCraftingTab);
                setExpandedKey(null);
              }}
              tabs={[
                { id: "ah", label: "Craft → AH", count: ahStats.profitable || undefined },
                { id: "de", label: "Craft → DE", count: deStats.boeCount || undefined },
                { id: "cooldowns", label: "Cooldowns", count: cdStats.ready > 0 ? `${cdStats.ready} ready` : cdStats.total }
              ]}
            />
            {mode === "ah" && (
              <button
                type="button"
                onClick={applyFastPreset}
                className="fv-btn-primary h-8 px-3 rounded-[6px] text-xs cursor-pointer"
              >
                Best sellers
              </button>
            )}
            {mode !== "cooldowns" && (
              <button
                type="button"
                onClick={exportCsv}
                disabled={mode === "de" ? !filteredDe.length : !filtered.length}
                className="fv-btn-ghost h-8 px-2.5 rounded-[6px] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                <Download className="w-3.5 h-3.5" />
                CSV
              </button>
            )}
          </div>
        }
      >
        <MetricStrip items={metricsItems} />
      </DeskHero>

      {mode === "cooldowns" ? (
        <CooldownTracker
          houseFloors={houseFloors}
          historyMap={historyMap}
          myProfessions={myProfessions}
          cooldownUsedAt={cooldownUsedAt}
          nowMs={effectiveNowMs}
          onSetCooldownUsed={onSetCooldownUsed}
        />
      ) : (
        <>
          {/* Profession Filter Chips with real WoW icons & borderless warm surfaces */}
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Professions">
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
                    setDeLimit(60);
                  }}
                  className={`h-8 px-2.5 rounded-[6px] inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap cursor-pointer ${
                    active ? "fv-pill-active" : BORDERLESS_PILL
                  }`}
                >
                  <WowIcon
                    icon={PROFESSION_ICONS[prof]}
                    size={16}
                    ring={active ? "gold" : "none"}
                  />
                  <span>{label}</span>
                  <span className={`text-[11px] tabular ${active ? "text-[#f3c95f]" : "text-[#6e6354]"}`}>
                    {count.toLocaleString()}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Sleek Category & Smart-Collapsible Gear-Slot Filter Strip (hidden on lg+ when left Browse tree is active) */}
          {mode === "ah" && ahCategoryList.length > 0 && (
            <div className={hasSidebarBrowse ? "lg:hidden space-y-1.5" : "space-y-1.5"}>
              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Categories">
                <button
                  type="button"
                  onClick={() => {
                    setAhCategory("all");
                    setAhSlot("all");
                    setLimit(60);
                  }}
                  className={`h-8 px-2.5 rounded-[6px] inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap cursor-pointer ${
                    ahCategory === "all" ? ACTIVE_TEAL_PILL : BORDERLESS_PILL
                  }`}
                >
                  <WowIcon
                    icon={CRAFT_CAT_ICONS.all}
                    size={16}
                    ring={ahCategory === "all" ? "gold" : "none"}
                  />
                  <span>All</span>
                  <span
                    className={`text-[11px] tabular ${ahCategory === "all" ? "text-[#5fb9ee]" : "text-[#6e6354]"}`}
                  >
                    {(ahCategoryCounts.all ?? 0).toLocaleString()}
                  </span>
                </button>
                {ahCategoryList.map(cat => {
                  const active = ahCategory === cat;
                  const count = ahCategoryCounts[cat] ?? 0;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => {
                        setAhCategory(cat);
                        if (cat !== "armor" && cat !== "weapon") {
                          setAhSlot("all");
                        }
                        setLimit(60);
                      }}
                      className={`h-8 px-2.5 rounded-[6px] inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap cursor-pointer ${
                        active ? ACTIVE_TEAL_PILL : BORDERLESS_PILL
                      }`}
                    >
                      <WowIcon
                        icon={CRAFT_CAT_ICONS[cat]}
                        size={16}
                        ring={active ? "gold" : "none"}
                      />
                      <span>{CRAFTING_CATEGORY_LABELS[cat]}</span>
                      <span className={`text-[11px] tabular ${active ? "text-[#5fb9ee]" : "text-[#6e6354]"}`}>
                        {count.toLocaleString()}
                      </span>
                    </button>
                  );
                })}

                {ahSlotList.length > 0 && !autoShowAhSlots && (
                  <button
                    type="button"
                    onClick={() => setSlotsExpanded(v => !v)}
                    aria-expanded={slotsExpanded}
                    className={`h-8 px-2.5 rounded-[6px] inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap cursor-pointer ${
                      slotsExpanded ? ACTIVE_TEAL_PILL : BORDERLESS_PILL
                    }`}
                  >
                    <WowIcon
                      icon="inv_helmet_06"
                      size={14}
                      ring={slotsExpanded ? "gold" : "none"}
                    />
                    <span>{slotsExpanded ? "Gear Slots ▴" : "Gear Slots ▾"}</span>
                  </button>
                )}
              </div>

              {showAhSlotRow && (
                <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Gear slots">
                  <button
                    type="button"
                    onClick={() => {
                      setAhSlot("all");
                      setLimit(60);
                    }}
                    className={`h-7 px-2 rounded-[5px] inline-flex items-center gap-1.5 text-[11.5px] font-medium whitespace-nowrap cursor-pointer ${
                      ahSlot === "all" ? ACTIVE_TEAL_PILL : BORDERLESS_PILL
                    }`}
                  >
                    <WowIcon
                      icon={CRAFT_SLOT_ICONS.all}
                      size={16}
                      ring={ahSlot === "all" ? "gold" : "none"}
                    />
                    <span>All Slots</span>
                    <span
                      className={`text-[10.5px] tabular ${ahSlot === "all" ? "text-[#5fb9ee]" : "text-[#6e6354]"}`}
                    >
                      {(ahSlotCounts.all ?? 0).toLocaleString()}
                    </span>
                  </button>
                  {ahSlotList.map(slot => {
                    const active = ahSlot === slot;
                    const count = ahSlotCounts[slot] ?? 0;
                    return (
                      <button
                        key={slot}
                        type="button"
                        onClick={() => {
                          setAhSlot(slot);
                          setLimit(60);
                        }}
                        className={`h-7 px-2 rounded-[5px] inline-flex items-center gap-1.5 text-[11.5px] font-medium whitespace-nowrap cursor-pointer ${
                          active ? ACTIVE_TEAL_PILL : BORDERLESS_PILL
                        }`}
                      >
                        <WowIcon
                          icon={CRAFT_SLOT_ICONS[slot]}
                          size={16}
                          ring={active ? "gold" : "none"}
                        />
                        <span>{CRAFTING_SLOT_LABELS[slot]}</span>
                        <span className={`text-[10.5px] tabular ${active ? "text-[#5fb9ee]" : "text-[#6e6354]"}`}>
                          {count.toLocaleString()}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {mode === "de" && deSlotList.length > 0 && (
            <div
              className={
                hasSidebarBrowse ? "lg:hidden flex flex-wrap items-center gap-1" : "flex flex-wrap items-center gap-1"
              }
              role="group"
              aria-label="Gear slots"
            >
              <button
                type="button"
                onClick={() => {
                  setDeSlot("all");
                  setDeLimit(60);
                }}
                className={`h-7 px-2 rounded-[5px] inline-flex items-center gap-1.5 text-[11.5px] font-medium whitespace-nowrap cursor-pointer ${
                  deSlot === "all" ? ACTIVE_TEAL_PILL : BORDERLESS_PILL
                }`}
              >
                <WowIcon
                  icon={CRAFT_SLOT_ICONS.all}
                  size={16}
                  ring={deSlot === "all" ? "gold" : "none"}
                />
                <span>All Slots</span>
                <span
                  className={`text-[10.5px] tabular ${deSlot === "all" ? "text-[#5fb9ee]" : "text-[#6e6354]"}`}
                >
                  {(deSlotCounts.all ?? 0).toLocaleString()}
                </span>
              </button>
              {deSlotList.map(slot => {
                const active = deSlot === slot;
                const count = deSlotCounts[slot] ?? 0;
                return (
                  <button
                    key={slot}
                    type="button"
                    onClick={() => {
                      setDeSlot(slot);
                      setDeLimit(60);
                    }}
                    className={`h-7 px-2 rounded-[5px] inline-flex items-center gap-1.5 text-[11.5px] font-medium whitespace-nowrap cursor-pointer ${
                      active ? ACTIVE_TEAL_PILL : BORDERLESS_PILL
                    }`}
                  >
                    <WowIcon
                      icon={CRAFT_SLOT_ICONS[slot]}
                      size={16}
                      ring={active ? "gold" : "none"}
                    />
                    <span>{CRAFTING_SLOT_LABELS[slot]}</span>
                    <span className={`text-[10.5px] tabular ${active ? "text-[#5fb9ee]" : "text-[#6e6354]"}`}>
                      {count.toLocaleString()}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Collapsible Key DE Mat Prices strip on Craft -> DE */}
          {mode === "de" && keyMatPrices.length > 0 && (
            <section className="fv-panel px-3.5 py-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setDeMatsOpen(o => !o)}
                  className="inline-flex items-center gap-2 text-xs font-medium text-[#f3e9d7] hover:text-[#f3c95f] cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#f3c95f]" />
                  <span>Live Horde DE mat values (14d/7d spike-capped · bidirectional 3:1 essences)</span>
                  <ChevronDown className={`w-3.5 h-3.5 text-[#6e6354] transition-transform ${deMatsOpen ? "rotate-180" : ""}`} />
                </button>
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  {keyMatPrices.slice(0, 4).map(m => (
                    <span key={m.matId} className="inline-flex items-center gap-1 text-[#978a73]">
                      <span>{m.shortName}:</span>
                      <Money value={m.price} size="xs" tone="gold" />
                    </span>
                  ))}
                </div>
              </div>
              {deMatsOpen && (
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2 pt-2.5 mt-2 border-t border-[rgba(214,177,120,0.10)]">
                  {keyMatPrices.map(m => (
                    <div
                      key={m.matId}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[6px] bg-[#0d0b09] border border-[rgba(214,177,120,0.16)] text-xs"
                    >
                      <span className="text-[#cdbfa7] truncate">{m.shortName}</span>
                      <Money value={m.price} size="xs" tone="gold" />
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* 3-Card "◆ BEST MOVES RIGHT NOW" Highlight Strip */}
          {mode === "ah" && bestAhMoves.length > 0 && (
            <section aria-label="Best Moves Right Now">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <div className="inline-flex items-center gap-2 font-ui text-[11.5px] font-bold uppercase tracking-[0.09em] text-[#c9a36b]">
                  <span className="text-[#f3c95f]">◆</span>
                  <span>Best Moves Right Now</span>
                </div>
                <div className="text-[11.5px] text-[#978a73]">
                  {ahSlot !== "all"
                    ? `${CRAFTING_SLOT_LABELS[ahSlot]} · highest net gold per craft`
                    : ahCategory !== "all"
                      ? `${CRAFTING_CATEGORY_LABELS[ahCategory]} · highest net gold per craft`
                      : "Highest net gold per craft · verified stock velocity"}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {bestAhMoves.map((deal, idx) => {
                  const rowKey = `${deal.profession}-${deal.spell ?? deal.recipeId ?? deal.id}`;
                  const isSelected = expandedKey === rowKey;
                  const dealSlot = dealCraftingSlot(deal);
                  const tagText = deal.cooldownHours
                    ? `${PROF_SHORT[deal.profession]} · CD`
                    : dealSlot !== "other"
                      ? `${PROF_SHORT[deal.profession]} · ${CRAFTING_SLOT_LABELS[dealSlot]}`
                      : CRAFTING_PROFESSIONS[deal.profession];
                  const roiText = deal.roi !== null ? `${Math.round(deal.roi * 100)}% ROI` : null;
                  const speedText = deal.vendorBeatsAh
                    ? "Vendor 0%"
                    : deal.stockDays !== null
                      ? `${stockDaysText(deal.stockDays)}d stock`
                      : deal.demand !== null
                        ? `≈${Math.round(deal.demand)}/d`
                        : CRAFTING_HOUSES[deal.house];
                  const rightSub = [roiText, speedText].filter(Boolean).join(" · ");

                  return (
                    <button
                      key={rowKey}
                      type="button"
                      onClick={() => handleSelectBestAh(deal)}
                      className={`group text-left rounded-[9px] px-3.5 py-3 transition-all duration-150 cursor-pointer flex items-center justify-between gap-3 ${
                        idx === 0
                          ? "bg-[radial-gradient(ellipse_80%_90%_at_100%_0%,rgba(95,185,238,0.09),transparent_60%),linear-gradient(180deg,#1f1813_0%,#130f0c_100%)] border border-[rgba(243,201,95,0.34)] shadow-[inset_0_1px_0_rgba(243,201,95,0.14),0_14px_28px_-20px_rgba(0,0,0,0.9)] hover:border-[rgba(243,201,95,0.55)]"
                          : "bg-gradient-to-b from-[#1a140f] to-[#130f0c] border border-[rgba(214,177,120,0.14)] shadow-[inset_0_1px_0_rgba(243,201,95,0.08),0_14px_28px_-20px_rgba(0,0,0,0.9)] hover:border-[rgba(214,177,120,0.30)] hover:from-[#211a14] hover:to-[#16110d]"
                      } ${isSelected ? "ring-1 ring-[#5fb9ee]/60" : ""}`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <ItemIcon
                          icon={deal.icon}
                          quality={deal.quality ?? 1}
                          category="recipes"
                          badge={deal.yieldQty > 1 ? deal.yieldQty : null}
                        />
                        <div className="min-w-0 flex-1">
                          <div
                            className={`font-ui text-[13.5px] font-bold leading-snug truncate ${rarityTextClass(deal.quality)}`}
                          >
                            {deal.name}
                          </div>
                          <div className="mt-1 flex items-center gap-1.5 text-[11px] text-[#978a73] min-w-0">
                            <span className="px-1.5 py-[1px] rounded-[4px] bg-[rgba(95,185,238,0.12)] text-[#9fd8f8] font-ui text-[10px] font-semibold whitespace-nowrap shrink-0">
                              {tagText}
                            </span>
                            {deal.cost !== null && (
                              <span className="truncate tabular">Cost {copper(deal.cost)}</span>
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <Money value={deal.profit} sign="+" tone="positive" size="md" />
                        {rightSub && (
                          <div className="mt-1 font-mono-num text-[11px] text-[#ffdf8e] whitespace-nowrap">
                            {rightSub}
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {mode === "de" && bestDeMoves.length > 0 && (
            <section aria-label="Best Moves Right Now">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <div className="inline-flex items-center gap-2 font-ui text-[11.5px] font-bold uppercase tracking-[0.09em] text-[#c9a36b]">
                  <span className="text-[#f3c95f]">◆</span>
                  <span>Best Moves Right Now</span>
                </div>
                <div className="text-[11.5px] text-[#978a73]">
                  Highest expected DE profit · live Horde mat values
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {bestDeMoves.map((deal, idx) => {
                  const rowKey = `de-${deal.id}`;
                  const isSelected = expandedKey === rowKey;
                  const profTag = deal.profession
                    ? PROF_SHORT[deal.profession as CraftingProfession] ?? deal.profession
                    : "Craft";
                  const slotTag = deal.slotLabel || (deal.slot ? CRAFTING_SLOT_LABELS[deal.slot] : "DE");
                  return (
                    <button
                      key={rowKey}
                      type="button"
                      onClick={() => handleSelectBestDe(deal)}
                      className={`group text-left rounded-[9px] px-3.5 py-3 transition-all duration-150 cursor-pointer flex items-center justify-between gap-3 ${
                        idx === 0
                          ? "bg-[radial-gradient(ellipse_80%_90%_at_100%_0%,rgba(95,185,238,0.09),transparent_60%),linear-gradient(180deg,#1f1813_0%,#130f0c_100%)] border border-[rgba(243,201,95,0.34)] shadow-[inset_0_1px_0_rgba(243,201,95,0.14),0_14px_28px_-20px_rgba(0,0,0,0.9)] hover:border-[rgba(243,201,95,0.55)]"
                          : "bg-gradient-to-b from-[#1a140f] to-[#130f0c] border border-[rgba(214,177,120,0.14)] shadow-[inset_0_1px_0_rgba(243,201,95,0.08),0_14px_28px_-20px_rgba(0,0,0,0.9)] hover:border-[rgba(214,177,120,0.30)] hover:from-[#211a14] hover:to-[#16110d]"
                      } ${isSelected ? "ring-1 ring-[#5fb9ee]/60" : ""}`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <ItemIcon icon={deal.icon} quality={deal.quality} />
                        <div className="min-w-0 flex-1">
                          <div
                            className={`font-ui text-[13.5px] font-bold leading-snug truncate ${rarityTextClass(deal.quality)}`}
                          >
                            {deal.name}
                          </div>
                          <div className="mt-1 flex items-center gap-1.5 text-[11px] text-[#978a73] min-w-0">
                            <span className="px-1.5 py-[1px] rounded-[4px] bg-[rgba(95,185,238,0.12)] text-[#9fd8f8] font-ui text-[10px] font-semibold whitespace-nowrap shrink-0">
                              {profTag} · {slotTag}
                            </span>
                            <span className="truncate tabular">Cost {copper(deal.cost)}</span>
                          </div>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <Money value={deal.profit} sign="+" tone="positive" size="md" />
                        <div className="mt-1 font-mono-num text-[11px] text-[#ffdf8e] whitespace-nowrap">
                          {Math.round(deal.roi * 100)}% ROI · Ench {deal.reqEnchanting}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* Main Table Panel */}
          <section className="fv-panel overflow-hidden">
            {mode === "ah" ? (
              <>
                {/* Craft -> AH Toolbar */}
                <div className="p-3 border-b border-[rgba(214,177,120,0.16)] space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="fv-inset flex items-center gap-2 px-2.5 h-8 flex-1 min-w-[240px]">
                      <Search className="w-3.5 h-3.5 text-[#978a73] shrink-0" />
                      <input
                        type="search"
                        value={query}
                        onChange={e => {
                          setQuery(e.target.value);
                          setLimit(60);
                        }}
                        placeholder="Search recipes, items, or mats…"
                        className="w-full bg-transparent text-xs text-[#f3e9d7] placeholder:text-[#6e6354] focus:outline-none"
                      />
                    </div>

                    {/* House source segmented bar */}
                    <div className="fv-tabs h-8">
                      {(["horde", "neutral", "alliance", "local"] as CraftingHouseKey[]).map(h => {
                        const active = house === h;
                        const houseRing = active
                          ? h === "horde"
                            ? "horde"
                            : h === "alliance"
                              ? "alliance"
                              : h === "neutral"
                                ? "neutral"
                                : "gold"
                          : "none";
                        return (
                          <button
                            key={h}
                            type="button"
                            onClick={() => setHouse(h)}
                            className={`fv-tab inline-flex items-center gap-1.5 ${active ? "fv-tab-active" : ""}`}
                          >
                            <WowIcon icon={HOUSE_ICONS[h]} size={15} ring={houseRing} />
                            <span>{h === "local" ? "Auctionator" : CRAFTING_HOUSES[h]}</span>
                          </button>
                        );
                      })}
                    </div>

                    <select
                      value={sourceFilter}
                      onChange={e => setSourceFilter(e.target.value as "all" | "trainer" | "item" | "durotar")}
                      aria-label="Recipe source"
                      className="fv-inset h-8 px-2.5 text-xs text-[#f3e9d7] focus:outline-none cursor-pointer"
                    >
                      <option value="all" className="bg-[#14100d]">Any source</option>
                      <option value="trainer" className="bg-[#14100d]">Trainer / spell</option>
                      <option value="item" className="bg-[#14100d]">Recipe item</option>
                      <option value="durotar" className="bg-[#14100d]">Durotar Supply (Favor)</option>
                    </select>

                    {onOpenDurotarGuide && (
                      <button
                        type="button"
                        onClick={onOpenDurotarGuide}
                        className="fv-btn-ghost h-8 px-2.5 rounded-[6px] text-xs font-medium text-[#f3c95f] inline-flex items-center gap-1 cursor-pointer"
                      >
                        Rep &amp; Favor →
                      </button>
                    )}

                    <select
                      value={sort}
                      onChange={e => {
                        const next = e.target.value as AhSortKey;
                        setSort(next);
                        setDirection(["name", "cost", "stockDays"].includes(next) ? "asc" : "desc");
                      }}
                      aria-label="Sort recipes"
                      className="fv-inset h-8 px-2.5 text-xs text-[#f3e9d7] focus:outline-none cursor-pointer"
                    >
                      <option value="profit" className="bg-[#14100d]">Sort: Best profit</option>
                      <option value="dailyPotential" className="bg-[#14100d]">Sort: Daily potential</option>
                      <option value="roi" className="bg-[#14100d]">Sort: Highest ROI</option>
                      <option value="demand" className="bg-[#14100d]">Sort: Most sales/day</option>
                      <option value="stockDays" className="bg-[#14100d]">Sort: Fastest stock</option>
                      <option value="name" className="bg-[#14100d]">Sort: Recipe name</option>
                    </select>
                  </div>

                  {/* Row 2: Skill, thresholds & toggles (all h-8) */}
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#978a73]">
                    {profession !== "all" && (
                      <label className="inline-flex items-center gap-1.5">
                        <span>{CRAFTING_PROFESSIONS[profession]} skill</span>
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
                          className="fv-inset w-14 h-8 px-2 text-center text-xs text-[#f3c95f] font-semibold tabular focus:outline-none"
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
                        className="fv-inset w-16 h-8 px-2 text-xs text-[#f3e9d7] tabular focus:outline-none"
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
                        className="fv-inset w-14 h-8 px-2 text-xs text-[#f3e9d7] tabular focus:outline-none"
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
                        className="fv-inset w-14 h-8 px-2 text-xs text-[#f3e9d7] tabular focus:outline-none"
                      />
                    </label>

                    <div className="inline-flex items-center gap-1">
                      <span className="mr-0.5">Sale rate:</span>
                      {[0, 33, 50].map(r => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => setMinSaleRate(r)}
                          className={`h-8 px-2 rounded-[6px] text-xs font-medium cursor-pointer ${
                            minSaleRate === r ? "fv-pill-active" : BORDERLESS_PILL
                          }`}
                        >
                          {r === 0 ? "Any" : `≥${r}%`}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() => setProfitableOnly(p => !p)}
                      className={`h-8 px-2.5 rounded-[6px] text-xs font-medium cursor-pointer ${
                        profitableOnly ? "fv-pill-active" : BORDERLESS_PILL
                      }`}
                    >
                      Profitable only
                    </button>

                    <button
                      type="button"
                      onClick={() => setCraftSubMats(v => !v)}
                      title="Price intermediate reagents (bolts, bars, grinding stones, hides) from raw mats when cheaper than AH"
                      className={`h-8 px-2.5 rounded-[6px] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                        craftSubMats ? "fv-pill-active" : BORDERLESS_PILL
                      }`}
                    >
                      <Hammer className="w-3 h-3" />
                      Craft sub-mats
                    </button>

                    <button
                      type="button"
                      onClick={onToggleVendorReagents}
                      title="Price vendor-sold reagents (vials, threads, dyes, fluxes) at vendor cost when cheaper than AH"
                      className={`h-8 px-2.5 rounded-[6px] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                        useVendorReagents ? "fv-pill-active" : BORDERLESS_PILL
                      }`}
                    >
                      <Store className="w-3 h-3" />
                      Vendor mats
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setGroupByCategory(v => !v);
                        setLimit(60);
                      }}
                      title="Group visible recipes by slot/category (Helm, Belt, 2H Weapon, Bags, etc.) sorted by best profit"
                      className={`h-8 px-2.5 rounded-[6px] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                        groupByCategory ? "fv-pill-active" : BORDERLESS_PILL
                      }`}
                    >
                      <Layers className="w-3 h-3" />
                      Group by Category
                    </button>

                    <button
                      type="button"
                      onClick={resetAhFilters}
                      className="ml-auto h-8 px-2 inline-flex items-center gap-1 text-xs text-[#978a73] hover:text-[#f3c95f] cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Reset
                    </button>
                  </div>
                </div>

                {/* Status Banner */}
                {(recipeError || (house === "local" && !localScan)) && (
                  <div className="px-4 py-2.5 text-xs bg-[#e06253]/12 border-b border-[#e06253]/28 text-[#f6a595]">
                    {recipeError ||
                      "No saved Horde Auctionator scan connected yet. Start the local companion and run a Full Scan + /reload."}
                  </div>
                )}

                {/* Craft -> AH Table */}
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse min-w-[780px]">
                    <thead>
                      <tr className="fv-table-head">
                        <th className="py-2.5 pl-4 pr-3 text-left">
                          <button type="button" onClick={() => toggleAhSort("name")} className="hover:text-[#f3c95f] cursor-pointer">
                            RECIPE {sort === "name" ? (direction === "asc" ? "↑" : "↓") : ""}
                          </button>
                        </th>
                        <th className="py-2.5 px-3 text-right w-[155px] hidden xl:table-cell">SOURCE</th>
                        <th className="py-2.5 px-3 text-right w-[130px]">
                          <button type="button" onClick={() => toggleAhSort("cost")} className="hover:text-[#f3c95f] cursor-pointer">
                            MATERIALS {sort === "cost" ? (direction === "asc" ? "↑" : "↓") : ""}
                          </button>
                        </th>
                        <th className="py-2.5 px-3 text-right w-[150px]">
                          <button type="button" onClick={() => toggleAhSort("floor")} className="hover:text-[#f3c95f] cursor-pointer">
                            SELLS FOR {sort === "floor" ? (direction === "asc" ? "↑" : "↓") : ""}
                          </button>
                        </th>
                        <th className="py-2.5 px-3 text-right w-[140px]">
                          <button type="button" onClick={() => toggleAhSort("profit")} className="hover:text-[#f3c95f] cursor-pointer">
                            PROFIT {sort === "profit" ? (direction === "asc" ? "↑" : "↓") : ""}
                          </button>
                        </th>
                        <th className="py-2.5 px-3 text-right w-[125px]">
                          <button type="button" onClick={() => toggleAhSort("demand")} className="hover:text-[#f3c95f] cursor-pointer">
                            SELLS {sort === "demand" ? (direction === "asc" ? "↑" : "↓") : ""}
                          </button>
                        </th>
                        <th className="py-2.5 pl-1 pr-3 w-8" aria-label="Expand" />
                      </tr>
                    </thead>
                    <tbody>
                      {recipeLoading && !allDeals.length ? (
                        <tr>
                          <td colSpan={7} className="py-12 text-center text-xs text-[#978a73]">
                            Loading WoW Forever recipes from Umbral Market…
                          </td>
                        </tr>
                      ) : !visibleCount ? (
                        <tr>
                          <td colSpan={7} className="py-12 text-center text-xs text-[#978a73]">
                            No recipes match your current filters.{" "}
                            <button type="button" onClick={resetAhFilters} className="text-[#f3c95f] hover:underline ml-1 cursor-pointer">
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
                                        className={`font-ui text-[13px] font-semibold ${
                                          group.tone === "up"
                                            ? "text-[#7fd693]"
                                            : group.tone === "gold"
                                              ? "text-[#f3c95f]"
                                              : group.tone === "down"
                                                ? "text-[#e06253]"
                                                : "text-[#978a73]"
                                        }`}
                                      >
                                        {group.title}
                                      </span>
                                      {!groupByCategory && (
                                        <span className="text-xs text-[#6e6354] tabular">{group.totalCount}</span>
                                      )}
                                    </div>
                                    <span className="text-[11px] text-[#6e6354] hidden sm:inline">{group.subtitle}</span>
                                  </div>
                                </td>
                              </tr>
                            )}
                            {group.items.map(deal => {
                              const rowKey = `${deal.profession}-${deal.spell ?? deal.recipeId ?? deal.id}`;
                              const open = expandedKey === rowKey;
                              const usesSubCraft = deal.materials.some(m => m.priceSource === "craft");
                              const dealCat = dealCraftingCategory(deal);
                              const dealSlot = dealCraftingSlot(deal);
                              const slotBadgeLabel =
                                dealSlot !== "other"
                                  ? CRAFTING_SLOT_LABELS[dealSlot]
                                  : dealCat !== "other"
                                    ? CRAFTING_CATEGORY_LABELS[dealCat]
                                    : CRAFTING_SLOT_LABELS.other;
                              return (
                                <Fragment key={rowKey}>
                                  <tr
                                    data-craft-row={rowKey}
                                    onClick={() => setExpandedKey(open ? null : rowKey)}
                                    className={`fv-row cursor-pointer ${open ? "fv-row-open" : ""}`}
                                  >
                                    <td className="py-3.5 pl-4 pr-3">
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
                                            <span className="px-1.5 py-[1px] rounded-[4px] text-[10px] font-medium bg-[rgba(214,177,120,0.08)] text-[#cdbfa7] whitespace-nowrap">
                                              {slotBadgeLabel}
                                            </span>
                                            {deal.yieldQty > 1 && (
                                              <span className="text-[11px] font-semibold text-[#f3c95f] tabular">
                                                ×{deal.yieldQty}
                                              </span>
                                            )}
                                            <AnomalyBadge anomaly={deal.anomaly} />
                                          </div>
                                          <div className="flex items-center flex-wrap text-[11px] text-[#978a73] mt-0.5">
                                            {deal.skill !== null && (
                                              <span className="font-semibold text-[#f3c95f] tabular">
                                                {deal.skillEstimated ? `~${deal.skill}` : deal.skill}
                                              </span>
                                            )}
                                            {deal.skill !== null && <span className="fv-sep" />}
                                            <span>{CRAFTING_PROFESSIONS[deal.profession]}</span>
                                            {deal.usesVendorReagent && (
                                              <>
                                                <span className="fv-sep" />
                                                <span className="text-[#7fd693]">vendor mat</span>
                                              </>
                                            )}
                                            {usesSubCraft && (
                                              <>
                                                <span className="fv-sep" />
                                                <span className="text-[#f3c95f]">sub-craft</span>
                                              </>
                                            )}
                                            {deal.cooldownHours && (
                                              <>
                                                <span className="fv-sep" />
                                                <span className="text-[#e06253]">{cooldownText(deal.cooldownHours)}</span>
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
                                                        ? `Durotar Supply & Logistics (${favor.favorCost} Merchant's Favor) — AH-tradeable`
                                                        : `Durotar Supply & Logistics (${favor.favorCost} Merchant's Favor) — BoP`
                                                    }
                                                    className="px-1.5 py-[1px] rounded-[4px] text-[10px] font-medium bg-[#f3c95f]/12 text-[#f3c95f] border border-[#f3c95f]/30"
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

                                    <td className="py-3.5 px-3 text-right hidden xl:table-cell">
                                      {(() => {
                                        const favor = getDurotarFavorInfo(deal.name, deal.profession);
                                        return favor ? (
                                          <>
                                            <div className="text-[10px] font-semibold uppercase tracking-wider text-[#f3c95f]">
                                              DUROTAR SUPPLY
                                            </div>
                                            <div className="text-[11px] text-[#c9a36b] truncate max-w-[145px] ml-auto">
                                              {favor.favorCost} Merchant's Favor
                                            </div>
                                          </>
                                        ) : (
                                          <>
                                            <div className="text-[10px] font-semibold uppercase tracking-wider text-[#c9a36b]">
                                              {deal.taughtBy.length ? "RECIPE ITEM" : "TRAINER"}
                                            </div>
                                            <div className="text-[11px] text-[#6e6354] truncate max-w-[145px] ml-auto">
                                              {deal.taughtByNames[0] || "Profession trainer"}
                                            </div>
                                          </>
                                        );
                                      })()}
                                    </td>

                                    <td className="py-3.5 px-3 text-right align-middle">
                                      <Money value={deal.cost} emptyText="Missing" />
                                      <div className="text-[11px] text-[#6e6354] mt-0.5">
                                        {deal.cost === null
                                          ? `${deal.materials.filter(m => m.subtotal === null).length} missing`
                                          : `${deal.materials.length} ${deal.materials.length === 1 ? "mat" : "mats"}`}
                                      </div>
                                    </td>

                                    <td className="py-3.5 px-3 text-right align-middle whitespace-nowrap">
                                      <SellPriceCell
                                        deal={deal}
                                        house={house}
                                        houseFloors={houseFloors}
                                        bwMetaMap={bwMetaMap}
                                      />
                                    </td>

                                    <td className="py-3.5 px-3 text-right align-middle">
                                      <ProfitCell profit={deal.profit} roi={deal.roi} />
                                    </td>

                                    <td className="py-3.5 px-3 text-right align-middle">
                                      {deal.vendorBeatsAh ? (
                                        <div className="flex flex-col items-end">
                                          <span className="text-[13px] font-semibold text-[#7fd693]">Always</span>
                                          <span className="text-[11px] text-[#6e6354]">to a vendor</span>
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

                                    <td className="py-3.5 pl-1 pr-3 text-right">
                                      <ChevronDown
                                        className={`w-4 h-4 text-[#6e6354] transition-transform duration-150 inline-block ${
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

                <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-t border-[rgba(214,177,120,0.16)] text-xs text-[#978a73]">
                  <span>
                    Showing {visibleCount.toLocaleString()} of {filtered.length.toLocaleString()} matching recipes
                  </span>
                  {filtered.length > limit && (
                    <button
                      type="button"
                      onClick={() => setLimit(l => l + 60)}
                      className="fv-btn-ghost h-8 px-3 rounded-[6px] text-xs font-medium cursor-pointer"
                    >
                      Show 60 more ({(filtered.length - limit).toLocaleString()} remaining)
                    </button>
                  )}
                </div>
              </>
            ) : (
              <>
                {/* Craft -> DE Toolbar */}
                <div className="p-3 border-b border-[rgba(214,177,120,0.16)] space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="fv-inset flex items-center gap-2 px-2.5 h-8 flex-1 min-w-[220px]">
                      <Search className="w-3.5 h-3.5 text-[#978a73] shrink-0" />
                      <input
                        type="search"
                        value={query}
                        onChange={e => {
                          setQuery(e.target.value);
                          setDeLimit(60);
                        }}
                        placeholder="Search crafted gear, DE mat, or reagents…"
                        className="w-full bg-transparent text-xs text-[#f3e9d7] placeholder:text-[#6e6354] focus:outline-none"
                      />
                    </div>

                    <div className="fv-tabs h-8">
                      {(
                        [
                          ["all", "All gear"],
                          ["armor", "Armor"],
                          ["weapon", "Weapons"]
                        ] as const
                      ).map(([k, label]) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => setDeCategory(k)}
                          className={`fv-tab ${deCategory === k ? "fv-tab-active" : ""}`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>

                    <div className="fv-tabs h-8">
                      {(
                        [
                          ["all", "All"],
                          ["2", "Green"],
                          ["3", "Blue"],
                          ["4", "Epic"]
                        ] as const
                      ).map(([k, label]) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => setDeQuality(k)}
                          className={`fv-tab ${deQuality === k ? "fv-tab-active" : ""}`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>

                    <select
                      value={String(deTargetMatId)}
                      onChange={e =>
                        setDeTargetMatId(e.target.value === "all" ? "all" : Number(e.target.value))
                      }
                      aria-label="Target disenchant mat"
                      className="fv-inset h-8 px-2.5 text-xs text-[#f3e9d7] focus:outline-none cursor-pointer"
                    >
                      <option value="all" className="bg-[#14100d]">Any DE mat</option>
                      {deMatFilterOptions.map(m => (
                        <option key={m.id} value={String(m.id)} className="bg-[#14100d]">
                          {m.name}
                        </option>
                      ))}
                    </select>

                    <select
                      value={deSort}
                      onChange={e => {
                        const next = e.target.value as DeSortKey;
                        setDeSort(next);
                        setDeDir(["name", "cost"].includes(next) ? "asc" : "desc");
                      }}
                      aria-label="Sort Craft to DE shuffles"
                      className="fv-inset h-8 px-2.5 text-xs text-[#f3e9d7] focus:outline-none cursor-pointer"
                    >
                      <option value="profit" className="bg-[#14100d]">Sort: Best profit</option>
                      <option value="roi" className="bg-[#14100d]">Sort: Highest ROI</option>
                      <option value="expectedDeNet" className="bg-[#14100d]">Sort: Best DE value</option>
                      <option value="cost" className="bg-[#14100d]">Sort: Lowest craft cost</option>
                      <option value="itemLevel" className="bg-[#14100d]">Sort: Item level</option>
                      <option value="name" className="bg-[#14100d]">Sort: Item name</option>
                    </select>
                  </div>

                  {/* Row 2: Skill, thresholds, toggles & top Auctionator list */}
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#978a73]">
                    {profession !== "all" && (
                      <label className="inline-flex items-center gap-1.5">
                        <span>{CRAFTING_PROFESSIONS[profession]} skill</span>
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
                          className="fv-inset w-14 h-8 px-2 text-center text-xs text-[#f3c95f] font-semibold tabular focus:outline-none"
                        />
                      </label>
                    )}

                    <label className="inline-flex items-center gap-1.5">
                      <span>Ench skill</span>
                      <input
                        type="number"
                        min={1}
                        max={300}
                        value={deMaxEnchSkill}
                        onChange={e => setDeMaxEnchSkill(e.target.value)}
                        placeholder="300"
                        className="fv-inset w-14 h-8 px-2 text-center text-xs text-[#f3c95f] font-semibold tabular focus:outline-none"
                      />
                    </label>

                    <label className="inline-flex items-center gap-1.5">
                      <span>Min profit (s)</span>
                      <input
                        type="number"
                        min={0}
                        step="1"
                        value={deMinProfitSilver}
                        onChange={e => setDeMinProfitSilver(e.target.value)}
                        placeholder="1"
                        className="fv-inset w-14 h-8 px-2 text-xs text-[#f3e9d7] tabular focus:outline-none"
                      />
                    </label>

                    <label className="inline-flex items-center gap-1.5">
                      <span>Min ROI (%)</span>
                      <input
                        type="number"
                        min={0}
                        step="5"
                        value={deMinRoiPct}
                        onChange={e => setDeMinRoiPct(e.target.value)}
                        placeholder="0"
                        className="fv-inset w-14 h-8 px-2 text-xs text-[#f3e9d7] tabular focus:outline-none"
                      />
                    </label>

                    <button
                      type="button"
                      onClick={() => setCraftSubMats(v => !v)}
                      title="Price intermediate reagents (bolts, bars, grinding stones, hides) from raw mats when cheaper than AH"
                      className={`h-8 px-2.5 rounded-[6px] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                        craftSubMats ? "fv-pill-active" : BORDERLESS_PILL
                      }`}
                    >
                      <Hammer className="w-3 h-3" />
                      Craft sub-mats
                    </button>

                    <button
                      type="button"
                      onClick={onToggleVendorReagents}
                      className={`h-8 px-2.5 rounded-[6px] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                        useVendorReagents ? "fv-pill-active" : BORDERLESS_PILL
                      }`}
                    >
                      <Store className="w-3 h-3" />
                      Vendor mats
                    </button>

                    <button
                      type="button"
                      onClick={handleToggleArcaneSalvager}
                      title="Arcane Salvager (Ench 140 campfire deployable): 50% chance for +1 extra Dust or Essence on Dust/Essence DE rolls (+0.5 expected; +0 on Shards/Crystals)"
                      className={`h-8 px-2.5 rounded-[6px] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                        effectiveArcaneSalvager ? "fv-pill-active" : BORDERLESS_PILL
                      }`}
                    >
                      <Sparkles className="w-3 h-3" />
                      Arcane Salvager
                    </button>

                    <button
                      type="button"
                      onClick={() => setDeIncludeBop(v => !v)}
                      title="Show Bind-on-Pickup crafts that can only be disenchanted if Crafter and Enchanter are on the same character"
                      className={`h-8 px-2.5 rounded-[6px] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                        deIncludeBop ? "fv-pill-active" : BORDERLESS_PILL
                      }`}
                    >
                      <span>Include BoP (same-char Ench)</span>
                      {deStats.bopCount > 0 && (
                        <span className="text-[11px] opacity-80 tabular">{deStats.bopCount}</span>
                      )}
                    </button>

                    {topDeShoppingList && (
                      <CopyButton
                        text={topDeShoppingList}
                        label="Copy Auctionator top mats"
                        size="sm"
                        className="h-8!"
                      />
                    )}

                    <button
                      type="button"
                      onClick={resetDeFilters}
                      className="ml-auto h-8 px-2 inline-flex items-center gap-1 text-xs text-[#978a73] hover:text-[#f3c95f] cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Reset
                    </button>
                  </div>
                </div>

                {/* Craft -> DE Table */}
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse min-w-[780px]">
                    <thead>
                      <tr className="fv-table-head">
                        <th className="py-2.5 pl-4 pr-3 text-left">
                          <button type="button" onClick={() => toggleDeSort("name")} className="hover:text-[#f3c95f] cursor-pointer">
                            CRAFTED GEAR {deSort === "name" ? (deDir === "asc" ? "↑" : "↓") : ""}
                          </button>
                        </th>
                        <th className="py-2.5 px-3 text-right w-[130px]">
                          <button type="button" onClick={() => toggleDeSort("cost")} className="hover:text-[#f3c95f] cursor-pointer">
                            CRAFT COST {deSort === "cost" ? (deDir === "asc" ? "↑" : "↓") : ""}
                          </button>
                        </th>
                        <th className="py-2.5 px-3 text-right w-[190px]">
                          <button type="button" onClick={() => toggleDeSort("expectedDeNet")} className="hover:text-[#f3c95f] cursor-pointer">
                            EXPECTED DE (−5%) {deSort === "expectedDeNet" ? (deDir === "asc" ? "↑" : "↓") : ""}
                          </button>
                        </th>
                        <th className="py-2.5 px-3 text-right w-[120px] hidden xl:table-cell">HORDE AH</th>
                        <th className="py-2.5 px-3 text-right w-[140px]">
                          <button type="button" onClick={() => toggleDeSort("profit")} className="hover:text-[#f3c95f] cursor-pointer">
                            PROFIT {deSort === "profit" ? (deDir === "asc" ? "↑" : "↓") : ""}
                          </button>
                        </th>
                        <th className="py-2.5 pl-1 pr-3 w-8" aria-label="Expand" />
                      </tr>
                    </thead>
                    <tbody>
                      {recipeLoading && !allCraftDeShuffles.length ? (
                        <tr>
                          <td colSpan={6} className="py-12 text-center text-xs text-[#978a73]">
                            Loading Craft → DE shuffles…
                          </td>
                        </tr>
                      ) : !visibleDe.length ? (
                        <tr>
                          <td colSpan={6} className="py-12 text-center text-xs text-[#978a73]">
                            No Craft → DE shuffles match your current filters.{" "}
                            <button type="button" onClick={resetDeFilters} className="text-[#f3c95f] hover:underline ml-1 cursor-pointer">
                              Reset filters
                            </button>
                          </td>
                        </tr>
                      ) : (
                        visibleDe.map(deal => {
                          const rowKey = `de-${deal.id}`;
                          const open = expandedKey === rowKey;
                          const profLabel = deal.profession
                            ? CRAFTING_PROFESSIONS[deal.profession as CraftingProfession] ?? deal.profession
                            : "";
                          return (
                            <Fragment key={rowKey}>
                              <tr
                                data-craft-row={rowKey}
                                onClick={() => setExpandedKey(open ? null : rowKey)}
                                className={`fv-row cursor-pointer ${open ? "fv-row-open" : ""}`}
                              >
                                <td className="py-3.5 pl-4 pr-3">
                                  <div
                                    data-item-id={deal.id}
                                    data-item-name={deal.name}
                                    data-item-quality={deal.quality}
                                    data-item-icon={deal.icon}
                                    className="flex items-center gap-3 min-w-0"
                                  >
                                    <ItemIcon icon={deal.icon} quality={deal.quality} />
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-2 flex-wrap">
                                        <span className={`font-ui text-[13.5px] font-semibold leading-snug ${rarityTextClass(deal.quality)}`}>
                                          {deal.name}
                                        </span>
                                        {(deal.slotLabel || deal.slot) && (
                                          <span className="px-1.5 py-[1px] rounded-[4px] text-[10px] font-medium bg-[rgba(214,177,120,0.08)] text-[#cdbfa7] whitespace-nowrap">
                                            {deal.slotLabel || (deal.slot ? CRAFTING_SLOT_LABELS[deal.slot] : "")}
                                          </span>
                                        )}
                                        {deal.isBop && (
                                          <span className="px-1.5 py-[1px] rounded-[4px] text-[10px] font-semibold bg-[#f3c95f]/12 text-[#f3c95f] border border-[#f3c95f]/30">
                                            BoP (same char)
                                          </span>
                                        )}
                                      </div>
                                      <div className="flex items-center flex-wrap text-[11px] text-[#978a73] mt-0.5">
                                        {profLabel && (
                                          <>
                                            <span>
                                              {profLabel}
                                              {deal.recipeSkill ? ` ${deal.recipeSkillEstimated ? `~${deal.recipeSkill}` : deal.recipeSkill}` : ""}
                                            </span>
                                            <span className="fv-sep" />
                                          </>
                                        )}
                                        <span className="tabular">iLvl {deal.itemLevel}</span>
                                        <span className="fv-sep" />
                                        <span className="tabular">Ench {deal.reqEnchanting}</span>
                                        {deal.usesCraftedSubMat && (
                                          <>
                                            <span className="fv-sep" />
                                            <span className="text-[#f3c95f]">sub-craft</span>
                                          </>
                                        )}
                                        {deal.usesVendorReagent && (
                                          <>
                                            <span className="fv-sep" />
                                            <span className="text-[#7fd693]">vendor mat</span>
                                          </>
                                        )}
                                      </div>
                                      {deal.reagentsSummary && (
                                        <div className="text-[11px] text-[#6e6354] truncate max-w-[440px]">
                                          {deal.reagentsSummary}
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                </td>

                                <td className="py-3.5 px-3 text-right align-middle">
                                  <Money value={deal.cost} />
                                  <div className="text-[11px] text-[#6e6354] mt-0.5">
                                    {deal.materials ? `${deal.materials.length} ${deal.materials.length === 1 ? "mat" : "mats"}` : "craft"}
                                  </div>
                                </td>

                                <td className="py-3.5 px-3 text-right align-middle">
                                  <Money value={deal.expectedDeNet} tone="gold" />
                                  <div className="text-[11px] text-[#978a73] mt-0.5 truncate max-w-[185px] ml-auto">
                                    {deal.yields[0]
                                      ? `${deal.yields[0].chancePct}% ${deal.yields[0].shortName}`
                                      : deal.primaryMatName}
                                  </div>
                                </td>

                                <td className="py-3.5 px-3 text-right align-middle hidden xl:table-cell">
                                  {deal.isBop ? (
                                    <span className="text-[11px] text-[#6e6354]">BoP</span>
                                  ) : deal.hordeFloor !== null ? (
                                    <>
                                      <Money value={deal.hordeFloor} size="sm" tone="muted" />
                                      <div className="text-[11px] text-[#6e6354]">{deal.hordeQty} listed</div>
                                    </>
                                  ) : (
                                    <span className="text-[11px] text-[#6e6354]">Unlisted</span>
                                  )}
                                </td>

                                <td className="py-3.5 px-3 text-right align-middle">
                                  <ProfitCell profit={deal.profit} roi={deal.roi} />
                                  <div className="text-[10.5px] text-[#6e6354] mt-0.5 tabular">
                                    {roiPercent(deal.roi)} ROI
                                  </div>
                                </td>

                                <td className="py-3.5 pl-1 pr-3 text-right">
                                  <ChevronDown
                                    className={`w-4 h-4 text-[#6e6354] transition-transform duration-150 inline-block ${
                                      open ? "rotate-180 text-[#f3c95f]" : ""
                                    }`}
                                  />
                                </td>
                              </tr>
                              {open && (
                                <tr>
                                  <td colSpan={6} className="p-0">
                                    <DeCraftExpandedDetail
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
                        })
                      )}
                    </tbody>
                  </table>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-t border-[rgba(214,177,120,0.16)] text-xs text-[#978a73]">
                  <span>
                    Showing {visibleDe.length.toLocaleString()} of {filteredDe.length.toLocaleString()} Craft → DE shuffles
                  </span>
                  {filteredDe.length > deLimit && (
                    <button
                      type="button"
                      onClick={() => setDeLimit(l => l + 60)}
                      className="fv-btn-ghost h-8 px-3 rounded-[6px] text-xs font-medium cursor-pointer"
                    >
                      Show 60 more ({(filteredDe.length - deLimit).toLocaleString()} remaining)
                    </button>
                  )}
                </div>
              </>
            )}
          </section>
        </>
      )}
    </div>
  );
}
