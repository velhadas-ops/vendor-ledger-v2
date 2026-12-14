import { lazy, Suspense, useEffect, useMemo, useState, type ComponentProps, type ComponentType } from "react";
import { ArrowUpRight } from "lucide-react";
import type { BwHouseMeta } from "../domain/history.ts";
import { copper, stockDaysText } from "../domain/money.ts";
import { tradePicks } from "../domain/opportunities.ts";
import type {
  HouseKey,
  OpportunityItem,
  ReverseOpportunityItem,
  VendorCatalog
} from "../domain/types.ts";
import { DeskHero, DeskTabs } from "../components/DeskHero.tsx";
import { ItemIcon, rarityTextClass } from "../components/ItemIcon.tsx";
import { Money } from "../components/Money.tsx";
import { DESK_ICONS, WowIcon } from "../components/WowIcon.tsx";
import { TradeNowView } from "./TradeNowView.tsx";

const OpportunitiesView = lazy(() =>
  import("./OpportunitiesView.tsx").then(m => ({ default: m.OpportunitiesView }))
);
const ReverseFlipsView = lazy(() =>
  import("./ReverseFlipsView.tsx").then(m => ({ default: m.ReverseFlipsView }))
);

export type FlipsTab = "fast" | "vendor" | "reverse";

export interface BestMoveHighlight {
  name: string;
  icon: string;
  profit: number;
  quality: number;
  cost?: number | null;
  roi?: number | null;
  subMeta?: string | null;
}

export interface FlipsViewProps {
  items: OpportunityItem[];
  firstAidBooks: OpportunityItem[];
  reverseItems: ReverseOpportunityItem[];
  bwReverseItems?: ReverseOpportunityItem[];
  vendors: VendorCatalog | null;
  houseFloors: Map<number, Partial<Record<HouseKey, number>>>;
  bwMetaMap?: Map<number, BwHouseMeta>;
  hideSpikes: boolean;
  hideAllianceVendors: boolean;
  watchlistSet: ReadonlySet<number>;
  ignoredSet: ReadonlySet<number>;
  onToggleWatchlist: (id: number) => void;
  onToggleIgnored: (id: number) => void;
  onOpenLookup: (query: string) => void;
  initialTab?: FlipsTab;
  onTabChange?: (tab: FlipsTab) => void;
  highlights?: {
    topCraft?: BestMoveHighlight | null;
    topSniper?: BestMoveHighlight | null;
  };
  onNavigate?: (view: "crafting" | "sniper" | "cross") => void;
}

type EmbeddableTradeNow = ComponentType<ComponentProps<typeof TradeNowView> & { embedded?: boolean }>;
type EmbeddableOpportunities = ComponentType<ComponentProps<typeof OpportunitiesView> & { embedded?: boolean }>;
type EmbeddableReverseFlips = ComponentType<ComponentProps<typeof ReverseFlipsView> & { embedded?: boolean }>;

const EmbeddedTradeNow = TradeNowView as EmbeddableTradeNow;
const EmbeddedOpportunities = OpportunitiesView as EmbeddableOpportunities;
const EmbeddedReverseFlips = ReverseFlipsView as EmbeddableReverseFlips;

const TAB_DESCRIPTIONS: Record<FlipsTab, string> = {
  fast: "Fast-selling Horde vendor-to-AH flips with 5% AH cut deducted.",
  vendor: "Full Horde vendor-to-AH catalog including manuals and First Aid books.",
  reverse: "Buy on AH below NPC vendor sellback for instant 0%-cut profit."
};

export function FlipsView({
  items,
  firstAidBooks,
  reverseItems,
  bwReverseItems = [],
  vendors,
  houseFloors,
  bwMetaMap,
  hideSpikes,
  hideAllianceVendors,
  watchlistSet,
  ignoredSet,
  onToggleWatchlist,
  onToggleIgnored,
  onOpenLookup,
  initialTab = "fast",
  onTabChange,
  highlights,
  onNavigate
}: FlipsViewProps) {
  const [tab, setTab] = useState<FlipsTab>(initialTab);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const handleTabChange = (nextId: string) => {
    const next = nextId as FlipsTab;
    setTab(next);
    onTabChange?.(next);
  };

  const fastPicks = useMemo(
    () =>
      tradePicks(items, {
        hideSpikes,
        hideAllianceVendors,
        ignoredIds: ignoredSet
      }),
    [items, hideSpikes, hideAllianceVendors, ignoredSet]
  );

  const fastCount = fastPicks.length;
  const topFastFlip = fastPicks[0] ?? null;
  const topCraft = highlights?.topCraft ?? null;
  const topSniper = highlights?.topSniper ?? null;

  const vendorCount = useMemo(
    () =>
      items.filter(
        i =>
          !ignoredSet.has(i.id) &&
          i.demand >= 1 &&
          (!hideSpikes || i.anomaly.level !== "spike") &&
          (!hideAllianceVendors || !i.allianceOnlyVendor)
      ).length,
    [items, ignoredSet, hideSpikes, hideAllianceVendors]
  );

  const reverseCount = useMemo(
    () => reverseItems.filter(r => !ignoredSet.has(r.id)).length,
    [reverseItems, ignoredSet]
  );

  return (
    <div className="space-y-3">
      <DeskHero
        icon={DESK_ICONS.trade}
        title="Flips"
        description={TAB_DESCRIPTIONS[tab]}
        actions={
          <DeskTabs
            active={tab}
            onChange={handleTabChange}
            tabs={[
              { id: "fast", label: "Fast Flips", count: fastCount },
              { id: "vendor", label: "All Vendor → AH", count: vendorCount },
              { id: "reverse", label: "AH → Vendor (0% cut)", count: reverseCount }
            ]}
          />
        }
      />

      {tab === "fast" && (
        <>
          {/* 3-Card "◆ BEST MOVES RIGHT NOW" Strip */}
          <section aria-label="Best Moves Right Now">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <div className="inline-flex items-center gap-2 font-ui text-[11.5px] font-bold uppercase tracking-[0.09em] text-[#c9a36b]">
                <span className="text-[#f3c95f]">◆</span>
                <span>Best Moves Right Now</span>
              </div>
              <div className="text-[11.5px] text-[#978a73]">
                Highest net gold across desks · live scan velocity
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {/* Card 1: Top Fast Flip */}
              <button
                type="button"
                onClick={() => topFastFlip && onOpenLookup(topFastFlip.name)}
                disabled={!topFastFlip}
                className="group text-left rounded-[9px] px-3.5 py-3 bg-[radial-gradient(ellipse_80%_90%_at_100%_0%,rgba(95,185,238,0.09),transparent_60%),linear-gradient(180deg,#1a140f_0%,#130f0c_100%)] border border-[rgba(243,201,95,0.34)] shadow-[inset_0_1px_0_rgba(243,201,95,0.14),0_14px_28px_-20px_rgba(0,0,0,0.9)] hover:border-[rgba(243,201,95,0.55)] transition-all duration-150 cursor-pointer disabled:cursor-default flex items-center justify-between gap-3"
              >
                {topFastFlip ? (
                  <>
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <ItemIcon
                        icon={topFastFlip.icon}
                        quality={topFastFlip.quality}
                        category={topFastFlip.category}
                      />
                      <div className="min-w-0 flex-1">
                        <div
                          className={`font-ui text-[13.5px] font-bold leading-snug truncate ${rarityTextClass(topFastFlip.quality)}`}
                        >
                          {topFastFlip.name}
                        </div>
                        <div className="mt-1 flex items-center gap-1.5 text-[11px] text-[#978a73] min-w-0">
                          <span className="px-1.5 py-[1px] rounded-[4px] bg-[rgba(243,201,95,0.13)] text-[#ffdf8e] font-ui text-[10px] font-semibold whitespace-nowrap shrink-0">
                            Fast Flip
                          </span>
                          <span className="truncate tabular">Cost {copper(topFastFlip.cost)}</span>
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <Money value={topFastFlip.profit} sign="+" tone="positive" size="md" />
                      <div className="mt-1 font-mono-num text-[11px] text-[#ffdf8e] whitespace-nowrap">
                        {topFastFlip.roi !== null ? `${Math.round(topFastFlip.roi * 100)}% ROI` : "Vendor → AH"}
                        {" · "}
                        {topFastFlip.stockDays !== null
                          ? `${stockDaysText(topFastFlip.stockDays)}d stock`
                          : `≈${Math.round(topFastFlip.demand)}/d`}
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="flex items-center gap-2.5 min-w-0">
                    <WowIcon icon={DESK_ICONS.trade} size={36} ring="gold" />
                    <div className="min-w-0">
                      <div className="font-ui text-[13px] font-semibold text-[#f3e9d7]">Top Fast Flip</div>
                      <div className="text-[11px] text-[#978a73] mt-0.5">Scanning fast vendor flips…</div>
                    </div>
                  </div>
                )}
              </button>

              {/* Card 2: Top Craft Profit -> #crafting */}
              <a
                href="#crafting"
                onClick={e => {
                  if (onNavigate) {
                    e.preventDefault();
                    onNavigate("crafting");
                  }
                }}
                className="group rounded-[9px] px-3.5 py-3 bg-gradient-to-b from-[#1a140f] to-[#130f0c] border border-[rgba(214,177,120,0.14)] shadow-[inset_0_1px_0_rgba(243,201,95,0.09),0_14px_28px_-20px_rgba(0,0,0,0.9)] hover:border-[rgba(95,185,238,0.42)] hover:from-[#211a14] hover:to-[#16110d] transition-all duration-150 flex items-center justify-between gap-3"
              >
                {topCraft ? (
                  <>
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <ItemIcon icon={topCraft.icon} quality={topCraft.quality} category="recipes" />
                      <div className="min-w-0 flex-1">
                        <div
                          className={`font-ui text-[13.5px] font-bold leading-snug truncate ${rarityTextClass(topCraft.quality)}`}
                        >
                          {topCraft.name}
                        </div>
                        <div className="mt-1 flex items-center gap-1.5 text-[11px] text-[#978a73] min-w-0">
                          <span className="px-1.5 py-[1px] rounded-[4px] bg-[rgba(95,185,238,0.12)] text-[#9fd8f8] font-ui text-[10px] font-semibold whitespace-nowrap shrink-0">
                            Crafting
                          </span>
                          <span className="truncate tabular">
                            {topCraft.cost != null ? `Cost ${copper(topCraft.cost)}` : "per craft"}
                          </span>
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <Money value={topCraft.profit} sign="+" tone="positive" size="md" />
                      <div className="mt-1 font-mono-num text-[11px] text-[#ffdf8e] group-hover:text-[#9fd8f8] inline-flex items-center justify-end gap-0.5 whitespace-nowrap transition-colors">
                        <span>
                          {topCraft.roi != null
                            ? `${Math.round(topCraft.roi * 100)}% ROI`
                            : topCraft.subMeta || "Craft → AH"}
                        </span>
                        <ArrowUpRight className="w-3 h-3" />
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="flex items-center gap-2.5 min-w-0">
                    <WowIcon icon={DESK_ICONS.crafting} size={36} ring="bronze" />
                    <div className="min-w-0">
                      <div className="font-ui text-[13px] font-semibold text-[#f3e9d7]">
                        Explore Craft → AH &amp; DE
                      </div>
                      <div className="text-[11px] text-[#978a73] mt-0.5">
                        Live reagent margins &amp; sub-crafts
                      </div>
                    </div>
                  </div>
                )}
              </a>

              {/* Card 3: Hottest AH Sniper -> #sniper */}
              <a
                href="#sniper"
                onClick={e => {
                  if (onNavigate) {
                    e.preventDefault();
                    onNavigate("sniper");
                  }
                }}
                className="group rounded-[9px] px-3.5 py-3 bg-gradient-to-b from-[#1a140f] to-[#130f0c] border border-[rgba(214,177,120,0.14)] shadow-[inset_0_1px_0_rgba(243,201,95,0.09),0_14px_28px_-20px_rgba(0,0,0,0.9)] hover:border-[rgba(127,214,147,0.42)] hover:from-[#211a14] hover:to-[#16110d] transition-all duration-150 flex items-center justify-between gap-3"
              >
                {topSniper ? (
                  <>
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <ItemIcon icon={topSniper.icon} quality={topSniper.quality} category="gear" />
                      <div className="min-w-0 flex-1">
                        <div
                          className={`font-ui text-[13.5px] font-bold leading-snug truncate ${rarityTextClass(topSniper.quality)}`}
                        >
                          {topSniper.name}
                        </div>
                        <div className="mt-1 flex items-center gap-1.5 text-[11px] text-[#978a73] min-w-0">
                          <span className="px-1.5 py-[1px] rounded-[4px] bg-[rgba(127,214,147,0.12)] text-[#7fd693] font-ui text-[10px] font-semibold whitespace-nowrap shrink-0">
                            AH Sniper
                          </span>
                          <span className="truncate tabular">
                            {topSniper.cost != null ? `Buy ${copper(topSniper.cost)}` : "underpriced BoE"}
                          </span>
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <Money value={topSniper.profit} sign="+" tone="positive" size="md" />
                      <div className="mt-1 font-mono-num text-[11px] text-[#ffdf8e] group-hover:text-[#7fd693] inline-flex items-center justify-end gap-0.5 whitespace-nowrap transition-colors">
                        <span>
                          {topSniper.roi != null
                            ? `${Math.round(topSniper.roi * 100)}% ROI`
                            : topSniper.subMeta || "AH Sniper"}
                        </span>
                        <ArrowUpRight className="w-3 h-3" />
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="flex items-center gap-2.5 min-w-0">
                    <WowIcon icon={DESK_ICONS.sniper} size={36} ring="bronze" />
                    <div className="min-w-0">
                      <div className="font-ui text-[13px] font-semibold text-[#f3e9d7]">
                        Scan Live AH Snipes
                      </div>
                      <div className="text-[11px] text-[#978a73] mt-0.5">
                        Epics, 14d dips &amp; DE snipes
                      </div>
                    </div>
                  </div>
                )}
              </a>
            </div>
          </section>

          <EmbeddedTradeNow
            embedded
            items={items}
            vendors={vendors}
            houseFloors={houseFloors}
            bwMetaMap={bwMetaMap}
            hideSpikes={hideSpikes}
            hideAllianceVendors={hideAllianceVendors}
            watchlistSet={watchlistSet}
            ignoredSet={ignoredSet}
            onToggleWatchlist={onToggleWatchlist}
            onToggleIgnored={onToggleIgnored}
          />
        </>
      )}

      {tab === "vendor" && (
        <Suspense
          fallback={
            <div className="fv-panel py-12 text-center text-xs text-[#978a73]">
              Loading vendor catalog…
            </div>
          }
        >
          <EmbeddedOpportunities
            embedded
            items={items}
            firstAidBooks={firstAidBooks}
            vendors={vendors}
            houseFloors={houseFloors}
            bwMetaMap={bwMetaMap}
            hideSpikes={hideSpikes}
            hideAllianceVendors={hideAllianceVendors}
            watchlistSet={watchlistSet}
            ignoredSet={ignoredSet}
            onToggleWatchlist={onToggleWatchlist}
            onToggleIgnored={onToggleIgnored}
            onOpenLookup={onOpenLookup}
          />
        </Suspense>
      )}

      {tab === "reverse" && (
        <Suspense
          fallback={
            <div className="fv-panel py-12 text-center text-xs text-[#978a73]">
              Loading reverse flips…
            </div>
          }
        >
          <EmbeddedReverseFlips
            embedded
            items={reverseItems}
            bwItems={bwReverseItems}
            houseFloors={houseFloors}
            bwMetaMap={bwMetaMap}
            watchlistSet={watchlistSet}
            ignoredSet={ignoredSet}
            onToggleWatchlist={onToggleWatchlist}
            onToggleIgnored={onToggleIgnored}
          />
        </Suspense>
      )}
    </div>
  );
}
