import { useState } from "react";
import { ArrowLeftRight, CalendarClock, Sparkles, Store } from "lucide-react";
import type { DarkmoonMarketReport } from "../domain/events.ts";
import type { ItemHistorySummary } from "../domain/history.ts";
import type { MarketSeasonalityReport } from "../domain/sellTiming.ts";
import type {
  CrossHouseDeal,
  HouseKey,
  HouseScans,
  OpportunityItem,
  ReverseOpportunityItem,
  VendorCatalog
} from "../domain/types.ts";
import { CrossHouseView } from "./CrossHouseView.tsx";
import { EventsView } from "./EventsView.tsx";
import { OpportunitiesView } from "./OpportunitiesView.tsx";
import { ReverseFlipsView } from "./ReverseFlipsView.tsx";
import { SellTimingView } from "./SellTimingView.tsx";
import { TradeNowView } from "./TradeNowView.tsx";

export type MarketSubTab = "bw" | "events" | "vendors" | "timing";
export type VendorSubMode = "fast" | "all" | "reverse";

interface MarketHubViewProps {
  subTab: MarketSubTab;
  onSubTabChange: (tab: MarketSubTab) => void;
  initialVendorMode?: VendorSubMode;
  // Cross-House
  crossHouseDeals: CrossHouseDeal[];
  houseScans: HouseScans | null;
  crossLoading: boolean;
  crossError: string;
  // Events (Darkmoon Faire)
  darkmoonReport: DarkmoonMarketReport;
  historyMap: Map<number, ItemHistorySummary> | null;
  bwHistoryMap?: Map<number, ItemHistorySummary> | null;
  bwMetaMap?: Map<number, import("../domain/history.ts").BwHouseMeta> | null;
  historyLoading: boolean;
  hordeHouseId: number;
  bwHouseId?: number;
  nowMs: number;
  loading: boolean;
  // Vendor & Instant Flips
  opportunities: OpportunityItem[];
  firstAidBooks: OpportunityItem[];
  reverseOpportunities: ReverseOpportunityItem[];
  bwReverseOpportunities?: ReverseOpportunityItem[];
  vendors: VendorCatalog | null;
  houseFloors: Map<number, Partial<Record<HouseKey, number>>>;
  hideSpikes: boolean;
  hideAllianceVendors: boolean;
  // Sell Timing
  seasonalityReport: MarketSeasonalityReport;
  // Shared actions
  watchlistSet: ReadonlySet<number>;
  ignoredSet: ReadonlySet<number>;
  onToggleWatchlist: (id: number) => void;
  onToggleIgnored: (id: number) => void;
  onOpenLookup: (q: string) => void;
}

export function MarketHubView({
  subTab,
  onSubTabChange,
  initialVendorMode = "fast",
  crossHouseDeals,
  houseScans,
  crossLoading,
  crossError,
  darkmoonReport,
  historyMap,
  bwHistoryMap,
  bwMetaMap,
  historyLoading,
  hordeHouseId,
  bwHouseId = 116,
  nowMs,
  loading,
  opportunities,
  firstAidBooks,
  reverseOpportunities,
  bwReverseOpportunities = [],
  vendors,
  houseFloors,
  hideSpikes,
  hideAllianceVendors,
  seasonalityReport,
  watchlistSet,
  ignoredSet,
  onToggleWatchlist,
  onToggleIgnored,
  onOpenLookup
}: MarketHubViewProps) {
  const [vendorMode, setVendorMode] = useState<VendorSubMode>(initialVendorMode);

  return (
    <div className="space-y-4">
      {/* Consolidated Market & Arb Sub-Tab Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-[9px] bg-[#0e131b] border border-[rgba(168,186,206,0.14)]">
          <button
            type="button"
            onClick={() => onSubTabChange("bw")}
            className={`px-3 py-1.5 rounded-[7px] text-[12px] font-bold inline-flex items-center gap-1.5 cursor-pointer ${
              subTab === "bw"
                ? "bg-[#f3c95f]/16 text-[#ffdf8e] border border-[#f3c95f]/35"
                : "text-[#909aa8] hover:text-[#f1efe9] border border-transparent"
            }`}
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
            Blackwater Arb
          </button>

          <button
            type="button"
            onClick={() => onSubTabChange("events")}
            className={`px-3 py-1.5 rounded-[7px] text-[12px] font-bold inline-flex items-center gap-1.5 cursor-pointer ${
              subTab === "events"
                ? "bg-[#f3c95f]/16 text-[#ffdf8e] border border-[#f3c95f]/35"
                : "text-[#909aa8] hover:text-[#f1efe9] border border-transparent"
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            Darkmoon Faire
            {darkmoonReport.buyNowCount > 0 && (
              <span className="px-1.5 py-[1px] rounded-full text-[10px] bg-[#c67df7]/20 text-[#e4c2ff] tabular">
                {darkmoonReport.buyNowCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => onSubTabChange("vendors")}
            className={`px-3 py-1.5 rounded-[7px] text-[12px] font-bold inline-flex items-center gap-1.5 cursor-pointer ${
              subTab === "vendors"
                ? "bg-[#f3c95f]/16 text-[#ffdf8e] border border-[#f3c95f]/35"
                : "text-[#909aa8] hover:text-[#f1efe9] border border-transparent"
            }`}
          >
            <Store className="w-3.5 h-3.5" />
            Vendor &amp; Instant Flips
          </button>

          <button
            type="button"
            onClick={() => onSubTabChange("timing")}
            className={`px-3 py-1.5 rounded-[7px] text-[12px] font-bold inline-flex items-center gap-1.5 cursor-pointer ${
              subTab === "timing"
                ? "bg-[#f3c95f]/16 text-[#ffdf8e] border border-[#f3c95f]/35"
                : "text-[#909aa8] hover:text-[#f1efe9] border border-transparent"
            }`}
          >
            <CalendarClock className="w-3.5 h-3.5" />
            Sell Timing
          </button>
        </div>

        {subTab === "vendors" && (
          <div className="inline-flex items-center gap-1 p-0.5 rounded-[7px] bg-[#0c1017] border border-[rgba(168,186,206,0.14)] text-[11px]">
            {(
              [
                ["fast", "Fast Vendor Flips"],
                ["all", "All Vendors"],
                ["reverse", `AH → Vendor (${reverseOpportunities.length})`]
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setVendorMode(id)}
                className={`px-2.5 py-1 rounded-[5px] font-semibold cursor-pointer ${
                  vendorMode === id
                    ? "bg-[#8fd494]/18 text-[#9ee0ad]"
                    : "text-[#8e98a6] hover:text-[#f1efe9]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>

      {subTab === "bw" && (
        <CrossHouseView
          deals={crossHouseDeals}
          houseScans={houseScans}
          historyMap={historyMap}
          bwHistoryMap={bwHistoryMap}
          bwMetaMap={bwMetaMap}
          hordeHouseId={hordeHouseId}
          bwHouseId={bwHouseId}
          loading={crossLoading}
          error={crossError}
          watchlistSet={watchlistSet}
          ignoredSet={ignoredSet}
          onToggleWatchlist={onToggleWatchlist}
          onToggleIgnored={onToggleIgnored}
          onOpenLookup={onOpenLookup}
        />
      )}

      {subTab === "events" && (
        <EventsView
          report={darkmoonReport}
          houseFloors={houseFloors}
          historyMap={historyMap ?? undefined}
          bwHistoryMap={bwHistoryMap ?? undefined}
          bwMetaMap={bwMetaMap ?? undefined}
          hordeHouseId={hordeHouseId}
          bwHouseId={bwHouseId}
          crossLoading={crossLoading}
          nowMs={nowMs}
          loading={loading}
          watchlistSet={watchlistSet}
          onToggleWatchlist={onToggleWatchlist}
        />
      )}

      {subTab === "vendors" && vendorMode === "fast" && (
        <TradeNowView
          items={opportunities}
          vendors={vendors}
          houseFloors={houseFloors}
          bwMetaMap={bwMetaMap ?? undefined}
          hideSpikes={hideSpikes}
          hideAllianceVendors={hideAllianceVendors}
          watchlistSet={watchlistSet}
          ignoredSet={ignoredSet}
          onToggleWatchlist={onToggleWatchlist}
          onToggleIgnored={onToggleIgnored}
        />
      )}

      {subTab === "vendors" && vendorMode === "all" && (
        <OpportunitiesView
          items={opportunities}
          firstAidBooks={firstAidBooks}
          vendors={vendors}
          houseFloors={houseFloors}
          bwMetaMap={bwMetaMap ?? undefined}
          hideSpikes={hideSpikes}
          hideAllianceVendors={hideAllianceVendors}
          watchlistSet={watchlistSet}
          ignoredSet={ignoredSet}
          onToggleWatchlist={onToggleWatchlist}
          onToggleIgnored={onToggleIgnored}
          onOpenLookup={onOpenLookup}
        />
      )}

      {subTab === "vendors" && vendorMode === "reverse" && (
        <ReverseFlipsView
          items={reverseOpportunities}
          bwItems={bwReverseOpportunities}
          houseFloors={houseFloors}
          bwMetaMap={bwMetaMap ?? undefined}
          watchlistSet={watchlistSet}
          ignoredSet={ignoredSet}
          onToggleWatchlist={onToggleWatchlist}
          onToggleIgnored={onToggleIgnored}
        />
      )}

      {subTab === "timing" && (
        <SellTimingView
          report={seasonalityReport}
          hordeHouseId={hordeHouseId}
          bwHouseId={bwHouseId}
          bwHistoryMap={bwHistoryMap}
          bwMetaMap={bwMetaMap}
          historyLoading={historyLoading}
          watchlistSet={watchlistSet}
          ignoredSet={ignoredSet}
          onToggleWatchlist={onToggleWatchlist}
          onToggleIgnore={onToggleIgnored}
        />
      )}
    </div>
  );
}
