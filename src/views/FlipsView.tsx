import { lazy, Suspense, useEffect, useMemo, useState, type ComponentProps, type ComponentType } from "react";
import { ArrowUpRight } from "lucide-react";
import type { BwHouseMeta } from "../domain/history.ts";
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
          {/* 3-Card "Best Moves Right Now" Strip */}
          <section aria-label="Best Moves Right Now" className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            {/* Card 1: Top Fast Flip */}
            <button
              type="button"
              onClick={() => topFastFlip && onOpenLookup(topFastFlip.name)}
              disabled={!topFastFlip}
              className="group text-left rounded-[10px] px-4 py-3.5 bg-gradient-to-br from-[#231b15]/95 via-[#1a1410]/95 to-[#130f0c]/95 border border-transparent hover:bg-[#271e17] hover:shadow-[0_12px_28px_-14px_rgba(0,0,0,0.9),inset_0_1px_0_rgba(243,201,95,0.18)] transition-all duration-150 cursor-pointer disabled:cursor-default flex flex-col justify-between gap-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[#e5be67]">
                  <WowIcon icon={DESK_ICONS.trade} size={15} ring="gold" />
                  Top Fast Flip
                </span>
                <span className="text-[10.5px] text-[#978a73] group-hover:text-[#e5be67] inline-flex items-center gap-0.5 transition-colors">
                  {topFastFlip ? `≈${Math.round(topFastFlip.demand)}/d` : "Live"}
                </span>
              </div>

              {topFastFlip ? (
                <div className="flex items-center gap-3 min-w-0">
                  <ItemIcon
                    icon={topFastFlip.icon}
                    quality={topFastFlip.quality}
                    category={topFastFlip.category}
                  />
                  <div className="min-w-0 flex-1">
                    <div
                      className={`font-ui text-[13.5px] font-semibold leading-snug truncate ${rarityTextClass(topFastFlip.quality)}`}
                    >
                      {topFastFlip.name}
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-2">
                      <Money value={topFastFlip.profit} sign="+" tone="positive" size="sm" />
                      <span className="text-[11px] text-[#978a73]">Vendor → AH</span>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="text-xs text-[#978a73] py-1">Scanning fast vendor flips…</div>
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
              className="group rounded-[10px] px-4 py-3.5 bg-gradient-to-br from-[#231b15]/95 via-[#1a1410]/95 to-[#130f0c]/95 border border-transparent hover:bg-[#271e17] hover:shadow-[0_12px_28px_-14px_rgba(0,0,0,0.9),inset_0_1px_0_rgba(95,185,238,0.22)] transition-all duration-150 flex flex-col justify-between gap-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[#9fd0f5]">
                  <WowIcon icon={DESK_ICONS.crafting} size={15} ring="none" />
                  Top Craft Profit
                </span>
                <span className="text-[10.5px] text-[#978a73] group-hover:text-[#9fd0f5] inline-flex items-center gap-0.5 transition-colors">
                  Crafting <ArrowUpRight className="w-3 h-3" />
                </span>
              </div>

              {topCraft ? (
                <div className="flex items-center gap-3 min-w-0">
                  <ItemIcon icon={topCraft.icon} quality={topCraft.quality} category="recipes" />
                  <div className="min-w-0 flex-1">
                    <div
                      className={`font-ui text-[13.5px] font-semibold leading-snug truncate ${rarityTextClass(topCraft.quality)}`}
                    >
                      {topCraft.name}
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-2">
                      <Money value={topCraft.profit} sign="+" tone="positive" size="sm" />
                      <span className="text-[11px] text-[#978a73]">per craft</span>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-3 min-w-0">
                  <WowIcon icon={DESK_ICONS.crafting} size={40} ring="bronze" />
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
              className="group rounded-[10px] px-4 py-3.5 bg-gradient-to-br from-[#231b15]/95 via-[#1a1410]/95 to-[#130f0c]/95 border border-transparent hover:bg-[#271e17] hover:shadow-[0_12px_28px_-14px_rgba(0,0,0,0.9),inset_0_1px_0_rgba(127,214,147,0.22)] transition-all duration-150 flex flex-col justify-between gap-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[#7fd693]">
                  <WowIcon icon={DESK_ICONS.sniper} size={15} ring="none" />
                  Hottest AH Sniper
                </span>
                <span className="text-[10.5px] text-[#978a73] group-hover:text-[#7fd693] inline-flex items-center gap-0.5 transition-colors">
                  AH Sniper <ArrowUpRight className="w-3 h-3" />
                </span>
              </div>

              {topSniper ? (
                <div className="flex items-center gap-3 min-w-0">
                  <ItemIcon icon={topSniper.icon} quality={topSniper.quality} category="gear" />
                  <div className="min-w-0 flex-1">
                    <div
                      className={`font-ui text-[13.5px] font-semibold leading-snug truncate ${rarityTextClass(topSniper.quality)}`}
                    >
                      {topSniper.name}
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-2">
                      <Money value={topSniper.profit} sign="+" tone="positive" size="sm" />
                      <span className="text-[11px] text-[#978a73]">underpriced BoE</span>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-3 min-w-0">
                  <WowIcon icon={DESK_ICONS.sniper} size={40} ring="bronze" />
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
