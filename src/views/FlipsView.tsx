import { lazy, Suspense, useEffect, useMemo, useState, type ComponentProps, type ComponentType } from "react";
import type { BwHouseMeta } from "../domain/history.ts";
import { tradePicks } from "../domain/opportunities.ts";
import type {
  HouseKey,
  OpportunityItem,
  ReverseOpportunityItem,
  VendorCatalog
} from "../domain/types.ts";
import { DeskHero, DeskTabs } from "../components/DeskHero.tsx";
import { TradeNowView } from "./TradeNowView.tsx";

const OpportunitiesView = lazy(() =>
  import("./OpportunitiesView.tsx").then(m => ({ default: m.OpportunitiesView }))
);
const ReverseFlipsView = lazy(() =>
  import("./ReverseFlipsView.tsx").then(m => ({ default: m.ReverseFlipsView }))
);

export type FlipsTab = "fast" | "vendor" | "reverse";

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
  onTabChange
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

  const fastCount = useMemo(
    () =>
      tradePicks(items, {
        hideSpikes,
        hideAllianceVendors,
        ignoredIds: ignoredSet
      }).length,
    [items, hideSpikes, hideAllianceVendors, ignoredSet]
  );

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
