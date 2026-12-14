import { Fragment, useDeferredValue, useEffect, useMemo, useState } from "react";
import {
  ChevronDown,
  ExternalLink,
  RotateCcw,
  Search,
  Star,
  TrendingDown,
  TrendingUp
} from "lucide-react";
import { buildAuctionatorCappedShoppingList } from "../domain/csv.ts";
import type { DurotarSupplyReport } from "../domain/durotarSupply.ts";
import {
  getDarkmoonSchedule,
  type DarkmoonMarketReport,
  type DmfTopPlay,
  type DmfTurnInDef,
  type EventBuySignal
} from "../domain/events.ts";
import type { ItemHistorySummary } from "../domain/history.ts";
import { copper, roiPercent } from "../domain/money.ts";
import type { HouseKey } from "../domain/types.ts";
import { useSessionState } from "../hooks/useSessionState.ts";
import { CopyButton } from "../components/CopyButton.tsx";
import { DeskHero, DeskTabs, MetricStrip } from "../components/DeskHero.tsx";
import { DurotarSupplySection } from "../components/DurotarSupplySection.tsx";
import { ItemIcon, rarityTextClass } from "../components/ItemIcon.tsx";
import { Money } from "../components/Money.tsx";
import { PriceHistoryChart } from "../components/PriceHistoryChart.tsx";
import { ProfitCell } from "../components/ProfitCell.tsx";
import { StockSpeed } from "../components/StockSpeed.tsx";
import { DESK_ICONS } from "../components/WowIcon.tsx";

export type EventsSubTab = "plays" | "turnins" | "decks" | "mats" | "durotar";
type DmfSubTab = Exclude<EventsSubTab, "durotar">;
type EventsTopTab = "durotar" | "dmf";

interface EventsViewProps {
  report: DarkmoonMarketReport;
  durotarReport?: DurotarSupplyReport | null;
  initialSubTab?: EventsSubTab;
  requestedTab?: EventsSubTab | null;
  onClearRequestedTab?: () => void;
  onOpenCraftingDurotar?: () => void;
  houseFloors: Map<number, Partial<Record<HouseKey, number>>>;
  historyMap?: Map<number, ItemHistorySummary>;
  bwHistoryMap?: Map<number, ItemHistorySummary>;
  bwMetaMap?: Map<number, import("../domain/history.ts").BwHouseMeta>;
  hordeHouseId?: number;
  bwHouseId?: number;
  crossLoading?: boolean;
  nowMs: number;
  loading: boolean;
  watchlistSet: ReadonlySet<number>;
  onToggleWatchlist: (id: number) => void;
}

type PlayKindFilter = "all" | DmfTopPlay["kind"];
type PlaySortKey = "profit" | "roi" | "buyPrice" | "bhPrice" | "refPrice" | "name";
type TierFilter = "all" | DmfTurnInDef["tier"];
type TurnInSort = "craftProfit" | "costPerTicket" | "floor" | "bhFloor" | "demand" | "name";
type MatSort = "upside" | "change24" | "floor" | "bhFloor" | "demand" | "name";

function SignalBadge({ signal, label }: { signal: EventBuySignal; label?: string }) {
  const styles: Record<EventBuySignal, { cls: string; text: string }> = {
    "buy-dip": {
      cls: "bg-[#7fd693]/12 text-[#7fd693] border-[#7fd693]/35",
      text: label || "Buy Dip"
    },
    "craft-profit": {
      cls: "bg-[#e5be67]/12 text-[#e5be67] border-[#e5be67]/35",
      text: label || "Craft"
    },
    stockpile: {
      cls: "bg-[#569bf0]/12 text-[#569bf0] border-[#569bf0]/35",
      text: label || "Stockpile"
    },
    spiked: {
      cls: "bg-[#f07a62]/12 text-[#f07a62] border-[#f07a62]/35",
      text: label || "Spiked"
    },
    watch: {
      cls: "bg-[rgba(214,177,120,0.06)] text-[#978a73] border-[rgba(214,177,120,0.18)]",
      text: label || "Watch"
    }
  };
  const s = styles[signal];
  return (
    <span
      className={`inline-flex items-center px-1.5 py-[2px] rounded-[5px] border text-[10px] font-semibold leading-none whitespace-nowrap ${s.cls}`}
    >
      {s.text}
    </span>
  );
}

function BhPriceCell({
  bhFloor,
  hordeFloor,
  bwMeta,
  crossLoading
}: {
  bhFloor: number | null;
  hordeFloor: number | null;
  bwMeta?: import("../domain/history.ts").BwHouseMeta | null;
  crossLoading?: boolean;
}) {
  if (bhFloor === null) {
    return <span className="text-xs text-[#6e6354]">{crossLoading ? "…" : "—"}</span>;
  }
  const cheaperOnBh = hordeFloor !== null && bhFloor < hordeFloor;
  const noBuyers = Boolean(
    bwMeta && (bwMeta.overpricedVsAlliance || bwMeta.isBwSpikeWall || bwMeta.tier === "dead")
  );
  const higherOnBh =
    hordeFloor !== null &&
    Math.floor(bhFloor * 0.85) > Math.floor(hordeFloor * 0.95) &&
    (!bwMeta || bwMeta.hasRealBuyers);
  return (
    <div title={bwMeta?.reason}>
      <Money
        value={bhFloor}
        size="sm"
        tone={cheaperOnBh || higherOnBh ? "positive" : noBuyers ? "muted" : "gold"}
      />
      {cheaperOnBh ? (
        <div className="text-[10px] font-medium text-[#7fd693] tabular">cheaper BW</div>
      ) : noBuyers && bwMeta ? (
        <div className="text-[10px] font-medium text-[#f07a62] tabular">{bwMeta.shortTag}</div>
      ) : higherOnBh ? (
        <div className="text-[10px] font-medium text-[#7fd693] tabular">
          {bwMeta?.shortTag ?? "higher BW"}
        </div>
      ) : bwMeta ? (
        <div
          className={`text-[10px] tabular ${bwMeta.hasRealBuyers ? "text-[#7fd693]" : "text-[#978a73]"}`}
        >
          {bwMeta.shortTag}
        </div>
      ) : null}
    </div>
  );
}

function HousePriceRow({
  floors,
  fallbackHorde,
  crossLoading
}: {
  floors?: Partial<Record<HouseKey, number>>;
  fallbackHorde?: number | null;
  crossLoading?: boolean;
}) {
  const horde = floors?.horde ?? fallbackHorde ?? null;
  const bh = floors?.neutral ?? null;
  const alliance = floors?.alliance ?? null;
  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
      <div className="px-3 py-2 rounded-[6px] bg-[#0d0b09] border border-[rgba(214,177,120,0.16)] flex items-center justify-between gap-2">
        <span className="text-[10.5px] font-semibold uppercase tracking-wider text-[#f07a62]">
          Horde AH
        </span>
        {horde !== null ? <Money value={horde} size="sm" /> : <span className="text-[#6e6354]">—</span>}
      </div>
      <div className="px-3 py-2 rounded-[6px] bg-[#0d0b09] border border-[rgba(214,177,120,0.16)] flex items-center justify-between gap-2">
        <span className="text-[10.5px] font-semibold uppercase tracking-wider text-[#e5be67]">
          Blackwater (BW)
        </span>
        {bh !== null ? (
          <Money value={bh} size="sm" tone="gold" />
        ) : (
          <span className="text-[#6e6354]">{crossLoading ? "Loading…" : "Unlisted"}</span>
        )}
      </div>
      <div className="px-3 py-2 rounded-[6px] bg-[#0d0b09] border border-[rgba(214,177,120,0.16)] flex items-center justify-between gap-2">
        <span className="text-[10.5px] font-semibold uppercase tracking-wider text-[#569bf0]">
          Alliance AH
        </span>
        {alliance !== null ? (
          <Money value={alliance} size="sm" tone="muted" />
        ) : (
          <span className="text-[#6e6354]">{crossLoading ? "Loading…" : "Unlisted"}</span>
        )}
      </div>
    </div>
  );
}

export function EventsView({
  report,
  durotarReport,
  initialSubTab,
  requestedTab,
  onClearRequestedTab,
  onOpenCraftingDurotar,
  houseFloors,
  historyMap,
  bwHistoryMap,
  bwMetaMap,
  hordeHouseId = 113,
  bwHouseId = 116,
  crossLoading,
  nowMs,
  loading,
  watchlistSet,
  onToggleWatchlist
}: EventsViewProps) {
  const defaultTop: EventsTopTab = initialSubTab === "durotar" ? "durotar" : "dmf";
  const defaultDmf: DmfSubTab =
    initialSubTab && initialSubTab !== "durotar" ? initialSubTab : "plays";

  const [topTab, setTopTab] = useSessionState<EventsTopTab>("events:topTab:v2", defaultTop);
  const [dmfTab, setDmfTab] = useSessionState<DmfSubTab>("events:dmfTab:v2", defaultDmf);

  useEffect(() => {
    if (!initialSubTab) return;
    if (initialSubTab === "durotar") {
      setTopTab("durotar");
    } else {
      setTopTab("dmf");
      setDmfTab(initialSubTab);
    }
  }, [initialSubTab, setTopTab, setDmfTab]);

  useEffect(() => {
    if (!requestedTab) return;
    if (requestedTab === "durotar") {
      setTopTab("durotar");
    } else {
      setTopTab("dmf");
      setDmfTab(requestedTab);
    }
    onClearRequestedTab?.();
  }, [requestedTab, setTopTab, setDmfTab, onClearRequestedTab]);

  // Buy Now Plays filters & sorting
  const [playKind, setPlayKind] = useSessionState<PlayKindFilter>("events:playKind", "all");
  const [playQuery, setPlayQuery] = useSessionState("events:playQuery", "");
  const deferredPlayQuery = useDeferredValue(playQuery);
  const [playSort, setPlaySort] = useSessionState<PlaySortKey>("events:playSort", "profit");
  const [playDir, setPlayDir] = useSessionState<"asc" | "desc">("events:playDir", "desc");
  const [expandedPlayKey, setExpandedPlayKey] = useState<string | null>(null);

  // Ticket Turn-Ins filters & sorting
  const [tierFilter, setTierFilter] = useSessionState<TierFilter>("events:tier", "20-ticket");
  const [turnInSort, setTurnInSort] = useSessionState<TurnInSort>("events:turnInSort", "costPerTicket");
  const [turnInDir, setTurnInDir] = useSessionState<"asc" | "desc">("events:turnInDir", "asc");
  const [expandedTurnIn, setExpandedTurnIn] = useState<number | null>(null);

  // Card Decks expand state
  const [expandedDeck, setExpandedDeck] = useState<number | null>(null);

  // Raw Mats sorting
  const [matSort, setMatSort] = useSessionState<MatSort>("events:matSort", "upside");
  const [matDir, setMatDir] = useSessionState<"asc" | "desc">("events:matDir", "desc");

  const schedule = useMemo(() => getDarkmoonSchedule(nowMs), [nowMs]);

  const filteredPlays = useMemo(() => {
    const q = deferredPlayQuery.trim().toLowerCase();
    const list = report.topPlays.filter(play => {
      if (playKind !== "all" && play.kind !== playKind) return false;
      if (
        q &&
        !play.name.toLowerCase().includes(q) &&
        !play.reason.toLowerCase().includes(q) &&
        !play.badge.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
    const dir = playDir === "asc" ? 1 : -1;
    return [...list].sort((a, b) => {
      if (playSort === "name") return a.name.localeCompare(b.name) * dir;
      const aBh = houseFloors.get(a.id)?.neutral ?? (playDir === "asc" ? Infinity : -1);
      const bBh = houseFloors.get(b.id)?.neutral ?? (playDir === "asc" ? Infinity : -1);
      const av =
        playSort === "profit"
          ? a.estProfit
          : playSort === "roi"
            ? a.buyPrice > 0
              ? a.estProfit / a.buyPrice
              : -1
            : playSort === "buyPrice"
              ? a.buyPrice
              : playSort === "bhPrice"
                ? aBh
                : a.refPrice;
      const bv =
        playSort === "profit"
          ? b.estProfit
          : playSort === "roi"
            ? b.buyPrice > 0
              ? b.estProfit / b.buyPrice
              : -1
            : playSort === "buyPrice"
              ? b.buyPrice
              : playSort === "bhPrice"
                ? bBh
                : b.refPrice;
      return (av - bv) * dir || b.estProfit - a.estProfit;
    });
  }, [report.topPlays, playKind, deferredPlayQuery, playSort, playDir, houseFloors]);

  const topBuyAuctionator = useMemo(
    () =>
      buildAuctionatorCappedShoppingList(
        "VL Darkmoon Faire Prep",
        filteredPlays
          .filter(p => p.kind !== "deck" && p.badge !== "DMF Vendor Flip")
          .slice(0, 20)
          .map(p => ({
            name: p.name,
            maxPriceCopper: p.maxBuyCap,
            quantity: p.suggestedQty
          }))
      ),
    [filteredPlays]
  );

  const filteredTurnIns = useMemo(() => {
    const list =
      tierFilter === "all"
        ? [...report.turnIns]
        : report.turnIns.filter(t => t.tier === tierFilter);
    const dir = turnInDir === "asc" ? 1 : -1;
    return list.sort((a, b) => {
      if (turnInSort === "name") return a.name.localeCompare(b.name) * dir;
      const aBh = houseFloors.get(a.id)?.neutral ?? (turnInDir === "asc" ? Infinity : -1);
      const bBh = houseFloors.get(b.id)?.neutral ?? (turnInDir === "asc" ? Infinity : -1);
      const av =
        turnInSort === "costPerTicket"
          ? a.costPerTicket ?? Infinity
          : turnInSort === "floor"
            ? a.floor ?? Infinity
            : turnInSort === "bhFloor"
              ? aBh
              : turnInSort === "craftProfit"
                ? a.craftProfit ?? -Infinity
                : a.demand;
      const bv =
        turnInSort === "costPerTicket"
          ? b.costPerTicket ?? Infinity
          : turnInSort === "floor"
            ? b.floor ?? Infinity
            : turnInSort === "bhFloor"
              ? bBh
              : turnInSort === "craftProfit"
                ? b.craftProfit ?? -Infinity
                : b.demand;
      return (av - bv) * dir;
    });
  }, [report.turnIns, tierFilter, turnInSort, turnInDir, houseFloors]);

  const sortedDecks = useMemo(
    () => [...report.decks].sort((a, b) => (b.assembleProfit ?? -Infinity) - (a.assembleProfit ?? -Infinity)),
    [report.decks]
  );

  const sortedExclusives = useMemo(
    () => [...report.exclusives].sort((a, b) => (b.vendorFlipProfit ?? -Infinity) - (a.vendorFlipProfit ?? -Infinity)),
    [report.exclusives]
  );

  const sortedRawMats = useMemo(() => {
    const dir = matDir === "asc" ? 1 : -1;
    return [...report.rawMats].sort((a, b) => {
      if (matSort === "name") return a.name.localeCompare(b.name) * dir;
      const aBh = houseFloors.get(a.id)?.neutral ?? (matDir === "asc" ? Infinity : -1);
      const bBh = houseFloors.get(b.id)?.neutral ?? (matDir === "asc" ? Infinity : -1);
      const aUpside =
        a.floor !== null && a.median > 0 ? Math.floor(a.median * 0.95) - a.floor : -Infinity;
      const bUpside =
        b.floor !== null && b.median > 0 ? Math.floor(b.median * 0.95) - b.floor : -Infinity;
      const av =
        matSort === "upside"
          ? aUpside
          : matSort === "change24"
            ? a.change24
            : matSort === "floor"
              ? a.floor ?? Infinity
              : matSort === "bhFloor"
                ? aBh
                : a.demand;
      const bv =
        matSort === "upside"
          ? bUpside
          : matSort === "change24"
            ? b.change24
            : matSort === "floor"
              ? b.floor ?? Infinity
              : matSort === "bhFloor"
                ? bBh
                : b.demand;
      return (av - bv) * dir;
    });
  }, [report.rawMats, matSort, matDir, houseFloors]);

  const togglePlaySort = (col: PlaySortKey) => {
    if (playSort === col) setPlayDir(d => (d === "asc" ? "desc" : "asc"));
    else {
      setPlaySort(col);
      setPlayDir(col === "buyPrice" || col === "bhPrice" || col === "name" ? "asc" : "desc");
    }
  };

  const toggleTurnInSort = (col: TurnInSort) => {
    if (turnInSort === col) setTurnInDir(d => (d === "asc" ? "desc" : "asc"));
    else {
      setTurnInSort(col);
      setTurnInDir(
        col === "costPerTicket" || col === "floor" || col === "bhFloor" || col === "name"
          ? "asc"
          : "desc"
      );
    }
  };

  const toggleMatSort = (col: MatSort) => {
    if (matSort === col) setMatDir(d => (d === "asc" ? "desc" : "asc"));
    else {
      setMatSort(col);
      setMatDir(col === "change24" || col === "floor" || col === "bhFloor" || col === "name" ? "asc" : "desc");
    }
  };

  const sortArrow = (active: boolean, dir: "asc" | "desc") =>
    active ? (dir === "asc" ? " ↑" : " ↓") : "";

  const bestForgery = durotarReport?.forgeryLoopRoutes[0] ?? null;
  const bestWrit = durotarReport?.evaluatedWrits.find(w => w.netBuyCost !== null) ?? null;
  const cheapestCrate = durotarReport?.cheapestEmptyCrates[0] ?? null;

  const metricItems =
    topTab === "durotar"
      ? [
          {
            label: "Forgery receipt",
            value: bestForgery ? <Money value={bestForgery.costPerReceipt} size="sm" tone="gold" /> : "—",
            sub: bestForgery ? `${copper(bestForgery.costToHonoredLegacy)} to Honored` : undefined
          },
          {
            label: "Best writ",
            value:
              bestWrit && bestWrit.netBuyCost !== null ? (
                bestWrit.netBuyCost < 0 ? (
                  <Money value={Math.abs(bestWrit.netBuyCost)} size="sm" sign="+" tone="positive" />
                ) : (
                  <Money value={bestWrit.netBuyCost} size="sm" tone="gold" />
                )
              ) : (
                "—"
              ),
            sub: bestWrit?.reqItemName
          },
          {
            label: "Crates",
            value: `${durotarReport?.totalCratesListed ?? 0}/30`,
            sub: cheapestCrate ? `from ${copper(cheapestCrate.floor)}` : undefined
          },
          {
            label: "Writs",
            value: `${durotarReport?.totalWritsListed ?? 0}/150`,
            sub: `${durotarReport?.writZoneBundles.length ?? 0} zone bundles`
          }
        ]
      : [
          {
            label: schedule.status === "active" ? "Live deals" : "Pre-event",
            value: report.buyNowCount
          },
          {
            label: "1,200 tickets",
            value: report.cheapest1200?.costFor1200Tickets ? (
              <Money value={report.cheapest1200.costFor1200Tickets} size="sm" tone="gold" />
            ) : (
              "—"
            ),
            sub: report.cheapest1200?.name
          },
          {
            label: "Best deck",
            value: report.bestDeckSpread?.assembleProfit ? (
              <Money value={report.bestDeckSpread.assembleProfit} size="sm" sign="+" tone="positive" />
            ) : (
              "—"
            ),
            sub: report.bestDeckSpread?.deckName
          },
          {
            label: "Best craft",
            value: report.bestCraftTurnIn?.craftProfit ? (
              <Money value={report.bestCraftTurnIn.craftProfit} size="sm" sign="+" tone="positive" />
            ) : (
              "—"
            ),
            sub: report.bestCraftTurnIn?.name
          }
        ];

  return (
    <div className="space-y-3">
      <DeskHero
        icon={DESK_ICONS.events}
        title={topTab === "durotar" ? "Durotar Supply & Rep" : "Darkmoon Faire"}
        description={
          topTab === "durotar"
            ? "Horde reputation & Merchant's Favor roadmap with live crate, writ, and cloth pricing."
            : `${schedule.headline} · ${schedule.subline}`
        }
        actions={
          topTab === "durotar" ? (
            <>
              <CopyButton text="/way The Barrens 42 34 Durotar Supply Camp" label="Camp /way" size="sm" />
              <CopyButton text="/way Orgrimmar 63.5 51.1 Rashona Straglash" label="Cloth /way" size="sm" />
            </>
          ) : (
            <>
              <CopyButton
                text={schedule.waypoint}
                label={`${schedule.location.split(" ")[0]} /way`}
                size="sm"
              />
              {report.topPlays.length > 0 && (
                <CopyButton text={topBuyAuctionator} label="Copy DMF List (AH)" size="sm" />
              )}
            </>
          )
        }
      >
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <DeskTabs
              active={topTab}
              onChange={id => setTopTab(id as EventsTopTab)}
              tabs={[
                {
                  id: "durotar",
                  label: "Durotar Supply",
                  count: durotarReport?.totalWritsListed
                },
                {
                  id: "dmf",
                  label: "Darkmoon Faire",
                  count: report.buyNowCount
                }
              ]}
            />

            {topTab === "dmf" && (
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    ["plays", "Buy Now", report.buyNowCount],
                    ["turnins", "Turn-Ins", report.turnIns.length],
                    ["decks", "Card Decks", report.decks.length],
                    ["mats", "Raw Mats & Pets", report.rawMats.length + report.exclusives.length]
                  ] as const
                ).map(([key, label, count]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setDmfTab(key)}
                    className={`h-8 px-2.5 rounded-[6px] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                      dmfTab === key ? "fv-pill-active" : "fv-pill"
                    }`}
                  >
                    <span>{label}</span>
                    <span className="text-[10.5px] opacity-75 tabular">{count}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <MetricStrip items={metricItems} />
        </div>
      </DeskHero>

      {/* ==================== DUROTAR SUPPLY ==================== */}
      {topTab === "durotar" && durotarReport && (
        <DurotarSupplySection
          report={durotarReport}
          onOpenCraftingDurotar={onOpenCraftingDurotar}
        />
      )}

      {/* ==================== DMF: BUY NOW ==================== */}
      {topTab === "dmf" && dmfTab === "plays" && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ["all", `All (${report.topPlays.length})`],
                ["deck", "Decks"],
                ["card", "Card Dips"],
                ["turn-in", "Turn-Ins"],
                ["exclusive", "Pets & Quest"],
                ["raw-mat", "Raw Mats"]
              ] as [PlayKindFilter, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setPlayKind(key)}
                className={`h-8 px-2.5 rounded-[6px] text-xs font-medium cursor-pointer ${
                  playKind === key ? "fv-pill-active" : "fv-pill"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <section className="fv-panel overflow-hidden">
            <div className="p-3 border-b border-[rgba(214,177,120,0.10)] flex flex-wrap items-center gap-2 text-xs text-[#978a73]">
              <div className="fv-inset rounded-[6px] flex items-center gap-2 px-2.5 h-8 flex-1 min-w-[200px]">
                <Search className="w-3.5 h-3.5 text-[#978a73] shrink-0" />
                <input
                  type="search"
                  value={playQuery}
                  onChange={e => setPlayQuery(e.target.value)}
                  placeholder="Filter Darkmoon plays by item, deck, or strategy…"
                  className="w-full bg-transparent text-xs text-[#f1efe9] placeholder:text-[#6e6354] focus:outline-none"
                />
              </div>

              {(playKind !== "all" || playQuery || playSort !== "profit" || playDir !== "desc") && (
                <button
                  type="button"
                  onClick={() => {
                    setPlayKind("all");
                    setPlayQuery("");
                    setPlaySort("profit");
                    setPlayDir("desc");
                  }}
                  className="fv-btn-ghost h-8 px-2.5 rounded-[6px] text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  Reset
                </button>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse min-w-[840px]">
                <thead>
                  <tr className="fv-table-head text-[11px] font-semibold uppercase tracking-wider text-[#978a73]">
                    <th className="py-2.5 pl-3.5 pr-3 text-left">
                      <button
                        type="button"
                        onClick={() => togglePlaySort("name")}
                        className={`hover:text-[#e5be67] cursor-pointer ${playSort === "name" ? "text-[#e5be67]" : ""}`}
                      >
                        ITEM &amp; STRATEGY{sortArrow(playSort === "name", playDir)}
                      </button>
                    </th>
                    <th className="py-2.5 px-3 text-right w-[116px]">
                      <button
                        type="button"
                        onClick={() => togglePlaySort("buyPrice")}
                        className={`hover:text-[#e5be67] cursor-pointer ${playSort === "buyPrice" ? "text-[#e5be67]" : ""}`}
                      >
                        BUY / COST{sortArrow(playSort === "buyPrice", playDir)}
                      </button>
                    </th>
                    <th className="py-2.5 px-3 text-right w-[116px]">
                      <button
                        type="button"
                        onClick={() => togglePlaySort("bhPrice")}
                        className={`hover:text-[#e5be67] cursor-pointer ${playSort === "bhPrice" ? "text-[#e5be67]" : "text-[#e5be67]/80"}`}
                      >
                        BW AH{sortArrow(playSort === "bhPrice", playDir)}
                      </button>
                    </th>
                    <th className="py-2.5 px-3 text-right w-[116px]">
                      <button
                        type="button"
                        onClick={() => togglePlaySort("refPrice")}
                        className={`hover:text-[#e5be67] cursor-pointer ${playSort === "refPrice" ? "text-[#e5be67]" : ""}`}
                      >
                        TARGET{sortArrow(playSort === "refPrice", playDir)}
                      </button>
                    </th>
                    <th className="py-2.5 px-3 text-right w-[124px]">
                      <button
                        type="button"
                        onClick={() => togglePlaySort("profit")}
                        className={`hover:text-[#e5be67] cursor-pointer ${playSort === "profit" ? "text-[#e5be67]" : ""}`}
                      >
                        PROFIT{sortArrow(playSort === "profit", playDir)}
                      </button>
                    </th>
                    <th className="py-2.5 px-3 text-right w-[80px]">
                      <button
                        type="button"
                        onClick={() => togglePlaySort("roi")}
                        className={`hover:text-[#e5be67] cursor-pointer ${playSort === "roi" ? "text-[#e5be67]" : ""}`}
                      >
                        ROI{sortArrow(playSort === "roi", playDir)}
                      </button>
                    </th>
                    <th className="py-2.5 pl-1 pr-3 w-7" />
                  </tr>
                </thead>
                <tbody>
                  {loading && !report.topPlays.length ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-xs text-[#978a73]">
                        Scanning live EU PvP Horde prices for Darkmoon Faire plays…
                      </td>
                    </tr>
                  ) : !filteredPlays.length ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-xs text-[#978a73]">
                        No Darkmoon plays match these filters.
                      </td>
                    </tr>
                  ) : (
                    filteredPlays.map(play => {
                      const rowKey = `${play.kind}-${play.id}-${play.badge}`;
                      const open = expandedPlayKey === rowKey;
                      const watched = watchlistSet.has(play.id);
                      const roi = play.buyPrice > 0 ? play.estProfit / play.buyPrice : null;
                      const floors = houseFloors.get(play.id);
                      const bhFloor = floors?.neutral ?? null;
                      const hordeCompare =
                        floors?.horde ?? (play.kind !== "deck" ? play.buyPrice : play.refPrice);
                      return (
                        <Fragment key={rowKey}>
                          <tr
                            onClick={() => setExpandedPlayKey(open ? null : rowKey)}
                            className={`fv-row cursor-pointer ${open ? "fv-row-open" : ""}`}
                          >
                            <td className="py-2 pl-3.5 pr-3">
                              <div
                                data-item-id={play.id}
                                data-item-name={play.name}
                                data-item-quality={play.quality}
                                data-item-icon={play.icon}
                                className="flex items-center gap-2.5 min-w-0"
                              >
                                <ItemIcon icon={play.icon} quality={play.quality} category="materials" />
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span
                                      className={`font-ui text-[13px] font-semibold leading-snug ${rarityTextClass(play.quality)}`}
                                    >
                                      {play.name}
                                    </span>
                                    <SignalBadge signal={play.signal} label={play.badge} />
                                  </div>
                                  <div
                                    className="text-[11px] text-[#978a73] truncate max-w-[380px] mt-0.5"
                                    title={play.reason}
                                  >
                                    {play.reason}
                                  </div>
                                </div>
                              </div>
                            </td>

                            <td className="py-2 px-3 text-right align-middle whitespace-nowrap">
                              <Money value={play.buyPrice} size="sm" />
                            </td>

                            <td className="py-2 px-3 text-right align-middle whitespace-nowrap">
                              <BhPriceCell
                                bhFloor={bhFloor}
                                hordeFloor={hordeCompare}
                                bwMeta={bwMetaMap?.get(play.id) ?? null}
                                crossLoading={crossLoading}
                              />
                            </td>

                            <td className="py-2 px-3 text-right align-middle whitespace-nowrap">
                              <Money value={play.refPrice} size="sm" tone="gold" />
                            </td>

                            <td className="py-2 px-3 text-right align-middle whitespace-nowrap">
                              <Money
                                value={play.estProfit}
                                size="sm"
                                sign={play.estProfit >= 0 ? "+" : ""}
                                tone={play.estProfit >= 0 ? "positive" : "negative"}
                              />
                            </td>

                            <td className="py-2 px-3 text-right align-middle whitespace-nowrap tabular">
                              {roi !== null ? (
                                <span
                                  className={`text-xs font-semibold ${
                                    roi >= 0.5
                                      ? "text-[#7fd693]"
                                      : roi >= 0.15
                                        ? "text-[#e5be67]"
                                        : "text-[#cdbfa7]"
                                  }`}
                                >
                                  +{roiPercent(roi)}
                                </span>
                              ) : (
                                <span className="text-xs text-[#6e6354]">—</span>
                              )}
                            </td>

                            <td className="py-2 pl-1 pr-3 text-right align-middle">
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
                                <div className="fv-det px-4 py-3 space-y-2.5 text-xs">
                                  <HousePriceRow
                                    floors={floors}
                                    fallbackHorde={play.kind !== "deck" ? play.buyPrice : play.refPrice}
                                    crossLoading={crossLoading}
                                  />

                                  <PriceHistoryChart
                                    itemId={play.id}
                                    houseId={hordeHouseId}
                                    summary={historyMap?.get(play.id)}
                                    currentFloor={play.kind !== "deck" ? play.buyPrice : play.refPrice}
                                    bwHouseId={bwHouseId}
                                    bwSummary={bwHistoryMap?.get(play.id)}
                                    currentBwFloor={bhFloor}
                                  />

                                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                                    <div className="text-[11px] text-[#978a73]">
                                      Cap <Money value={play.maxBuyCap} size="sm" tone="gold" /> · Qty{" "}
                                      <span className="text-[#f1efe9] font-semibold tabular">
                                        {play.suggestedQty}×
                                      </span>
                                    </div>

                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <CopyButton text={play.name} label="Copy name" size="sm" />
                                      <a
                                        href={`https://umbralmarket.com/forever/item/${play.id}`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="fv-btn-ghost h-7 px-2.5 rounded-[6px] text-xs font-medium inline-flex items-center gap-1"
                                      >
                                        Umbral <ExternalLink className="w-3 h-3" />
                                      </a>
                                      <a
                                        href={`https://www.wowhead.com/forever/item=${play.id}`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="fv-btn-ghost h-7 px-2.5 rounded-[6px] text-xs font-medium inline-flex items-center gap-1"
                                      >
                                        Wowhead <ExternalLink className="w-3 h-3" />
                                      </a>
                                      <button
                                        type="button"
                                        onClick={() => onToggleWatchlist(play.id)}
                                        className={`h-7 px-2.5 rounded-[6px] text-xs font-medium inline-flex items-center gap-1 cursor-pointer ${
                                          watched ? "fv-pill-active" : "fv-btn-ghost"
                                        }`}
                                      >
                                        <Star
                                          className={`w-3 h-3 ${watched ? "fill-[#e5be67]" : ""}`}
                                        />
                                        {watched ? "Watched" : "Watch"}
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
          </section>
        </div>
      )}

      {/* ==================== DMF: TICKET TURN-INS ==================== */}
      {topTab === "dmf" && dmfTab === "turnins" && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ["20-ticket", "20-Ticket (1,200 Grind)"],
                ["all", "All Tiers (21)"],
                ["12-ticket", "12-Ticket"],
                ["8-ticket", "8-Ticket"],
                ["4-ticket", "4-Ticket"],
                ["1-ticket", "1-Ticket"]
              ] as [TierFilter, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTierFilter(key)}
                className={`h-8 px-2.5 rounded-[6px] text-xs font-medium cursor-pointer ${
                  tierFilter === key ? "fv-pill-active" : "fv-pill"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <section className="fv-panel overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse min-w-[880px]">
                <thead>
                  <tr className="fv-table-head text-[11px] font-semibold uppercase tracking-wider text-[#978a73]">
                    <th className="py-2.5 pl-3.5 pr-3 text-left">
                      <button
                        type="button"
                        onClick={() => toggleTurnInSort("name")}
                        className={`hover:text-[#e5be67] cursor-pointer ${turnInSort === "name" ? "text-[#e5be67]" : ""}`}
                      >
                        TURN-IN ITEM{sortArrow(turnInSort === "name", turnInDir)}
                      </button>
                    </th>
                    <th className="py-2.5 px-3 text-right w-[116px]">
                      <button
                        type="button"
                        onClick={() => toggleTurnInSort("floor")}
                        className={`hover:text-[#e5be67] cursor-pointer ${turnInSort === "floor" ? "text-[#e5be67]" : ""}`}
                      >
                        HORDE AH{sortArrow(turnInSort === "floor", turnInDir)}
                      </button>
                    </th>
                    <th className="py-2.5 px-3 text-right w-[116px]">
                      <button
                        type="button"
                        onClick={() => toggleTurnInSort("bhFloor")}
                        className={`hover:text-[#e5be67] cursor-pointer ${turnInSort === "bhFloor" ? "text-[#e5be67]" : "text-[#e5be67]/80"}`}
                      >
                        BW AH{sortArrow(turnInSort === "bhFloor", turnInDir)}
                      </button>
                    </th>
                    <th className="py-2.5 px-3 text-right w-[128px]">
                      <button
                        type="button"
                        onClick={() => toggleTurnInSort("costPerTicket")}
                        className={`hover:text-[#e5be67] cursor-pointer ${turnInSort === "costPerTicket" ? "text-[#e5be67]" : ""}`}
                      >
                        COST / TIX{sortArrow(turnInSort === "costPerTicket", turnInDir)}
                      </button>
                    </th>
                    <th className="py-2.5 px-3 text-right w-[132px]">
                      <button
                        type="button"
                        onClick={() => toggleTurnInSort("craftProfit")}
                        className={`hover:text-[#e5be67] cursor-pointer ${turnInSort === "craftProfit" ? "text-[#e5be67]" : ""}`}
                      >
                        CRAFT PROFIT{sortArrow(turnInSort === "craftProfit", turnInDir)}
                      </button>
                    </th>
                    <th className="py-2.5 px-3 text-right w-[116px]">
                      <button
                        type="button"
                        onClick={() => toggleTurnInSort("demand")}
                        className={`hover:text-[#e5be67] cursor-pointer ${turnInSort === "demand" ? "text-[#e5be67]" : ""}`}
                      >
                        SELLS{sortArrow(turnInSort === "demand", turnInDir)}
                      </button>
                    </th>
                    <th className="py-2.5 pl-1 pr-3 w-7" />
                  </tr>
                </thead>
                <tbody>
                  {filteredTurnIns.map(row => {
                    const open = expandedTurnIn === row.id;
                    const floors = houseFloors.get(row.id);
                    const bhFloor = floors?.neutral ?? null;
                    return (
                      <Fragment key={row.id}>
                        <tr
                          onClick={() => setExpandedTurnIn(open ? null : row.id)}
                          className={`fv-row cursor-pointer ${open ? "fv-row-open" : ""}`}
                        >
                          <td className="py-2 pl-3.5 pr-3">
                            <div
                              data-item-id={row.id}
                              data-item-name={row.name}
                              data-item-quality={row.quality}
                              data-item-icon={row.icon}
                              className="flex items-center gap-2.5 min-w-0"
                            >
                              <ItemIcon icon={row.icon} quality={row.quality} category="materials" />
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span
                                    className={`font-ui text-[13px] font-semibold ${rarityTextClass(row.quality)}`}
                                  >
                                    {row.name}
                                  </span>
                                  <span className="px-1.5 py-[1px] rounded-[4px] text-[10px] font-medium bg-[#e5be67]/12 text-[#e5be67] border border-[#e5be67]/30">
                                    {row.turnInQty}× = {row.tickets}t
                                  </span>
                                  <SignalBadge signal={row.signal} />
                                </div>
                                <div className="text-[11px] text-[#6e6354]">
                                  {row.sourceType === "drop" ? "Mob drop" : row.sourceType} ·{" "}
                                  {row.npc} · {row.maxRep}
                                </div>
                              </div>
                            </div>
                          </td>

                          <td className="py-2 px-3 text-right align-middle whitespace-nowrap">
                            <Money value={row.floor} size="sm" />
                            <div className="text-[10.5px] tabular mt-0.5">
                              {row.change24 <= -5 ? (
                                <span className="text-[#7fd693] inline-flex items-center gap-0.5">
                                  <TrendingDown className="w-2.5 h-2.5" />
                                  {Math.round(row.change24)}%
                                </span>
                              ) : row.change24 >= 20 ? (
                                <span className="text-[#f07a62] inline-flex items-center gap-0.5">
                                  <TrendingUp className="w-2.5 h-2.5" />
                                  +{Math.round(row.change24)}%
                                </span>
                              ) : row.median > 0 ? (
                                <span className="text-[#6e6354]">
                                  med <Money value={row.median} size="sm" tone="muted" />
                                </span>
                              ) : null}
                            </div>
                          </td>

                          <td className="py-2 px-3 text-right align-middle whitespace-nowrap">
                            <BhPriceCell
                              bhFloor={bhFloor}
                              hordeFloor={row.floor}
                              bwMeta={bwMetaMap?.get(row.id) ?? null}
                              crossLoading={crossLoading}
                            />
                          </td>

                          <td className="py-2 px-3 text-right align-middle whitespace-nowrap">
                            <Money value={row.costPerTicket} size="sm" tone="gold" />
                            {row.costFor1200Tickets !== null && (
                              <div className="text-[10.5px] text-[#978a73] tabular mt-0.5">
                                1,200: <Money value={row.costFor1200Tickets} size="sm" tone="muted" />
                              </div>
                            )}
                          </td>

                          <td className="py-2 px-3 text-right align-middle whitespace-nowrap">
                            {row.craftProfit !== null ? (
                              <div>
                                <ProfitCell
                                  profit={row.craftProfit}
                                  roi={row.craftCost ? row.craftProfit / row.craftCost : null}
                                />
                                <div className="text-[10.5px] text-[#6e6354] tabular">
                                  mats <Money value={row.craftCost} size="sm" tone="muted" />
                                </div>
                              </div>
                            ) : (
                              <span className="text-xs text-[#6e6354]">—</span>
                            )}
                          </td>

                          <td className="py-2 px-3 text-right align-middle whitespace-nowrap">
                            <StockSpeed
                              demand={row.demand}
                              stockDays={row.stockDays}
                              stockQty={row.qty}
                              saleRate={row.saleRate}
                              bwMeta={bwMetaMap?.get(row.id) ?? null}
                            />
                          </td>

                          <td className="py-2 pl-1 pr-3 text-right align-middle">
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
                              <div className="fv-det px-4 py-3 space-y-2.5 text-xs">
                                <HousePriceRow
                                  floors={floors}
                                  fallbackHorde={row.floor}
                                  crossLoading={crossLoading}
                                />
                                <PriceHistoryChart
                                  itemId={row.id}
                                  houseId={hordeHouseId}
                                  summary={historyMap?.get(row.id)}
                                  currentFloor={row.floor}
                                  bwHouseId={bwHouseId}
                                  bwSummary={bwHistoryMap?.get(row.id)}
                                  currentBwFloor={bhFloor}
                                />
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="text-[#cdbfa7] max-w-xl">
                                    <span className="text-[#e5be67] font-semibold">
                                      {row.signalNote}.{" "}
                                    </span>
                                    {row.tip}
                                  </div>
                                  <div className="flex items-center gap-1.5">
                                    <CopyButton text={row.name} label="Copy name" size="sm" />
                                    <a
                                      href={`https://umbralmarket.com/forever/item/${row.id}`}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="fv-btn-ghost h-7 px-2.5 rounded-[6px] text-xs font-medium inline-flex items-center gap-1"
                                    >
                                      Umbral <ExternalLink className="w-3 h-3" />
                                    </a>
                                    <button
                                      type="button"
                                      onClick={() => onToggleWatchlist(row.id)}
                                      className={`h-7 px-2.5 rounded-[6px] text-xs font-medium inline-flex items-center gap-1 cursor-pointer ${
                                        watchlistSet.has(row.id) ? "fv-pill-active" : "fv-btn-ghost"
                                      }`}
                                    >
                                      <Star
                                        className={`w-3 h-3 ${
                                          watchlistSet.has(row.id) ? "fill-[#e5be67]" : ""
                                        }`}
                                      />
                                      {watchlistSet.has(row.id) ? "Watched" : "Watch"}
                                    </button>
                                  </div>
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* ==================== DMF: CARD DECKS ==================== */}
      {topTab === "dmf" && dmfTab === "decks" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 items-start">
          {sortedDecks.map(deck => {
            const open = expandedDeck === deck.deckId;
            const positive = (deck.assembleProfit ?? 0) > 0;
            const cardsImport = buildAuctionatorCappedShoppingList(
              `VL ${deck.deckName}`,
              deck.cards
                .filter(c => c.floor !== null)
                .map(c => ({
                  name: c.name,
                  maxPriceCopper: Math.max(1, Math.floor((c.median || c.floor || 1) * 1.05)),
                  quantity: 1
                }))
            );
            return (
              <section
                key={deck.deckId}
                className={`fv-panel overflow-hidden ${positive ? "border-[#7fd693]/35" : ""}`}
              >
                <div className="p-3.5 border-b border-[rgba(214,177,120,0.10)] space-y-2.5">
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <ItemIcon icon={deck.icon} quality={4} category="other" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-ui text-sm font-semibold text-[#c67df7] truncate">
                            {deck.deckName}
                          </span>
                          {deck.isSpikeTrap && (
                            <span
                              title={deck.spikeTrapReason || "Thin spike wall on Horde"}
                              className="px-1.5 py-[1px] rounded-[4px] text-[10px] font-semibold bg-[#f07a62]/12 text-[#f07a62] border border-[#f07a62]/35 shrink-0"
                            >
                              Spike
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-[#e5be67] font-medium truncate">
                          {deck.trinketName} · <span className="text-[#978a73] font-normal">{deck.role}</span>
                        </div>
                      </div>
                    </div>

                    <CopyButton text={cardsImport} label="Copy 8 cards" size="sm" />
                  </div>

                  <MetricStrip
                    className="pt-2!"
                    items={[
                      {
                        label: "8 cards",
                        value: <Money value={deck.assembleCost} size="sm" />,
                        sub: deck.missingCardCount > 0 ? `${deck.missingCardCount} missing` : undefined
                      },
                      {
                        label: "Horde",
                        value: <Money value={deck.deckFloor} size="sm" tone="gold" />,
                        sub: `${deck.deckQty} listed`
                      },
                      {
                        label: "BW",
                        value:
                          houseFloors.get(deck.deckId)?.neutral !== undefined ? (
                            <Money
                              value={houseFloors.get(deck.deckId)?.neutral ?? null}
                              size="sm"
                              tone="gold"
                            />
                          ) : crossLoading ? (
                            "…"
                          ) : (
                            "—"
                          )
                      },
                      {
                        label: "Profit",
                        value:
                          deck.assembleProfit !== null ? (
                            <Money
                              value={deck.assembleProfit}
                              size="sm"
                              sign={deck.assembleProfit >= 0 ? "+" : "−"}
                              tone={deck.assembleProfit >= 0 ? "positive" : "negative"}
                            />
                          ) : (
                            "—"
                          ),
                        sub:
                          deck.assembleRoi !== null && deck.assembleRoi > 0
                            ? `+${roiPercent(deck.assembleRoi)}`
                            : undefined
                      }
                    ]}
                  />

                  <button
                    type="button"
                    onClick={() => setExpandedDeck(open ? null : deck.deckId)}
                    className="w-full fv-btn-ghost h-8 px-3 rounded-[6px] text-xs font-medium flex items-center justify-between cursor-pointer"
                  >
                    <span>
                      {open ? "Hide" : "Show"} 8 cards ({deck.cards.filter(c => c.isDip).length}{" "}
                      dipped)
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 transition-transform ${open ? "rotate-180 text-[#e5be67]" : ""}`}
                    />
                  </button>
                </div>

                {open && (
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr className="fv-table-head text-[10px] font-semibold uppercase tracking-wider text-[#978a73]">
                        <th className="py-2 pl-3.5 pr-2 text-left">CARD</th>
                        <th className="py-2 px-2 text-right w-[44px]">QTY</th>
                        <th className="py-2 px-2 text-right w-[90px]">HORDE</th>
                        <th className="py-2 px-2 text-right w-[90px] text-[#e5be67]">BW</th>
                        <th className="py-2 pl-2 pr-3.5 text-right w-[90px]">MEDIAN</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[rgba(214,177,120,0.10)]">
                      {deck.cards.map(c => {
                        const cardBh = houseFloors.get(c.id)?.neutral ?? null;
                        return (
                          <tr key={c.id} className="hover:bg-[rgba(214,177,120,0.03)]">
                            <td className="py-1.5 pl-3.5 pr-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="w-9 text-[10px] font-semibold uppercase text-[#6e6354] shrink-0">
                                  {c.rank}
                                </span>
                                <a
                                  href={`https://umbralmarket.com/forever/item/${c.id}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="font-medium text-[#569bf0] hover:underline truncate"
                                >
                                  {c.name}
                                </a>
                                {c.isDip && (
                                  <span className="px-1.5 py-[1px] rounded-[4px] text-[10px] font-semibold bg-[#7fd693]/12 text-[#7fd693] border border-[#7fd693]/30 shrink-0">
                                    {c.change24 <= -10
                                      ? `${Math.round(c.change24)}%`
                                      : `−${c.discountVsMedianPct}%`}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-1.5 px-2 text-right text-[#6e6354] tabular">{c.qty}</td>
                            <td className="py-1.5 px-2 text-right whitespace-nowrap">
                              <Money value={c.floor} size="sm" />
                            </td>
                            <td className="py-1.5 px-2 text-right whitespace-nowrap">
                              {cardBh !== null ? (
                                <Money
                                  value={cardBh}
                                  size="sm"
                                  tone={c.floor !== null && cardBh < c.floor ? "positive" : "gold"}
                                />
                              ) : (
                                <span className="text-[#6e6354]">{crossLoading ? "…" : "—"}</span>
                              )}
                            </td>
                            <td className="py-1.5 pl-2 pr-3.5 text-right whitespace-nowrap">
                              <Money value={c.median || null} size="sm" tone="muted" />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </section>
            );
          })}
        </div>
      )}

      {/* ==================== DMF: RAW MATS & PETS ==================== */}
      {topTab === "dmf" && dmfTab === "mats" && (
        <div className="space-y-3">
          <section className="fv-panel overflow-hidden">
            <div className="px-3.5 py-2.5 border-b border-[rgba(214,177,120,0.10)] flex items-center justify-between gap-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#e5be67]">
                DMF Exclusive Pets &amp; Quest Items
              </h2>
              <span className="text-[11px] text-[#6e6354]">
                Flik 1g frogs &amp; Jubling quest mats
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse min-w-[820px]">
                <thead>
                  <tr className="fv-table-head text-[11px] font-semibold uppercase tracking-wider text-[#978a73]">
                    <th className="py-2.5 pl-3.5 pr-3 text-left">ITEM</th>
                    <th className="py-2.5 px-3 text-right w-[108px]">VENDOR</th>
                    <th className="py-2.5 px-3 text-right w-[112px]">HORDE AH</th>
                    <th className="py-2.5 px-3 text-right w-[112px] text-[#e5be67]">BW AH</th>
                    <th className="py-2.5 px-3 text-right w-[128px]">FLIP PROFIT</th>
                    <th className="py-2.5 pl-2 pr-3.5 text-right w-[82px]">PIN</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedExclusives.map(item => {
                    const bhFloor = houseFloors.get(item.id)?.neutral ?? null;
                    return (
                      <tr key={item.id} className="fv-row">
                        <td className="py-2 pl-3.5 pr-3">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <ItemIcon icon={item.icon} quality={item.quality} category="other" />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span
                                  className={`font-ui text-[13px] font-semibold ${rarityTextClass(item.quality)}`}
                                >
                                  {item.name}
                                </span>
                                <SignalBadge signal={item.signal} />
                              </div>
                              <div
                                className="text-[11px] text-[#978a73] truncate max-w-[380px]"
                                title={item.tip}
                              >
                                {item.role}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-2 px-3 text-right align-middle whitespace-nowrap">
                          {item.vendorCost ? (
                            <Money value={item.vendorCost} size="sm" />
                          ) : (
                            <span className="text-xs text-[#6e6354]">BRD</span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-right align-middle whitespace-nowrap">
                          <Money value={item.floor} size="sm" tone="gold" />
                        </td>
                        <td className="py-2 px-3 text-right align-middle whitespace-nowrap">
                          <BhPriceCell
                            bhFloor={bhFloor}
                            hordeFloor={item.floor}
                            bwMeta={bwMetaMap?.get(item.id) ?? null}
                            crossLoading={crossLoading}
                          />
                        </td>
                        <td className="py-2 px-3 text-right align-middle whitespace-nowrap">
                          {item.vendorFlipProfit !== null ? (
                            <ProfitCell
                              profit={item.vendorFlipProfit}
                              roi={item.vendorCost ? item.vendorFlipProfit / item.vendorCost : null}
                            />
                          ) : (
                            <span className="text-xs text-[#6e6354]">—</span>
                          )}
                        </td>
                        <td className="py-2 pl-2 pr-3.5 text-right align-middle">
                          {item.waypoint ? (
                            <CopyButton text={item.waypoint} label="/way" title={item.waypoint} />
                          ) : (
                            <span className="text-xs text-[#6e6354]">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <section className="fv-panel overflow-hidden">
            <div className="px-3.5 py-2.5 border-b border-[rgba(214,177,120,0.10)] flex items-center justify-between gap-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#e5be67]">
                Raw Material Stockpile
              </h2>
              <span className="text-[11px] text-[#6e6354]">
                Pre-Faire craft mats for Eng / BS / LW
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse min-w-[840px]">
                <thead>
                  <tr className="fv-table-head text-[11px] font-semibold uppercase tracking-wider text-[#978a73]">
                    <th className="py-2.5 pl-3.5 pr-3 text-left">
                      <button
                        type="button"
                        onClick={() => toggleMatSort("name")}
                        className={`hover:text-[#e5be67] cursor-pointer ${matSort === "name" ? "text-[#e5be67]" : ""}`}
                      >
                        RAW MATERIAL{sortArrow(matSort === "name", matDir)}
                      </button>
                    </th>
                    <th className="py-2.5 px-3 text-right w-[108px]">
                      <button
                        type="button"
                        onClick={() => toggleMatSort("floor")}
                        className={`hover:text-[#e5be67] cursor-pointer ${matSort === "floor" ? "text-[#e5be67]" : ""}`}
                      >
                        HORDE AH{sortArrow(matSort === "floor", matDir)}
                      </button>
                    </th>
                    <th className="py-2.5 px-3 text-right w-[112px]">
                      <button
                        type="button"
                        onClick={() => toggleMatSort("bhFloor")}
                        className={`hover:text-[#e5be67] cursor-pointer ${matSort === "bhFloor" ? "text-[#e5be67]" : "text-[#e5be67]/80"}`}
                      >
                        BW AH{sortArrow(matSort === "bhFloor", matDir)}
                      </button>
                    </th>
                    <th className="py-2.5 px-3 text-right w-[104px]">MEDIAN</th>
                    <th className="py-2.5 px-3 text-right w-[116px]">
                      <button
                        type="button"
                        onClick={() => toggleMatSort("upside")}
                        className={`hover:text-[#e5be67] cursor-pointer ${matSort === "upside" ? "text-[#e5be67]" : ""}`}
                      >
                        PROFIT{sortArrow(matSort === "upside", matDir)}
                      </button>
                    </th>
                    <th className="py-2.5 px-3 text-right w-[72px]">
                      <button
                        type="button"
                        onClick={() => toggleMatSort("change24")}
                        className={`hover:text-[#e5be67] cursor-pointer ${matSort === "change24" ? "text-[#e5be67]" : ""}`}
                      >
                        24H{sortArrow(matSort === "change24", matDir)}
                      </button>
                    </th>
                    <th className="py-2.5 pl-2 pr-3.5 text-right w-[116px]">
                      <button
                        type="button"
                        onClick={() => toggleMatSort("demand")}
                        className={`hover:text-[#e5be67] cursor-pointer ${matSort === "demand" ? "text-[#e5be67]" : ""}`}
                      >
                        SELLS{sortArrow(matSort === "demand", matDir)}
                      </button>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {sortedRawMats.map(mat => {
                    const upside =
                      mat.floor !== null && mat.median > 0
                        ? Math.floor(mat.median * 0.95) - mat.floor
                        : null;
                    const bhFloor = houseFloors.get(mat.id)?.neutral ?? null;
                    return (
                      <tr key={mat.id} className="fv-row">
                        <td className="py-2 pl-3.5 pr-3">
                          <div className="flex items-center gap-2.5">
                            <ItemIcon icon={mat.icon} quality={mat.quality} category="materials" />
                            <div>
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-ui text-[13px] font-semibold text-[#f1efe9]">
                                  {mat.name}
                                </span>
                                <SignalBadge signal={mat.signal} />
                              </div>
                              <div className="text-[11px] text-[#978a73]">{mat.role}</div>
                            </div>
                          </div>
                        </td>
                        <td className="py-2 px-3 text-right align-middle whitespace-nowrap">
                          <Money value={mat.floor} size="sm" />
                        </td>
                        <td className="py-2 px-3 text-right align-middle whitespace-nowrap">
                          <BhPriceCell
                            bhFloor={bhFloor}
                            hordeFloor={mat.floor}
                            bwMeta={bwMetaMap?.get(mat.id) ?? null}
                            crossLoading={crossLoading}
                          />
                        </td>
                        <td className="py-2 px-3 text-right align-middle whitespace-nowrap">
                          <Money value={mat.median || null} size="sm" tone="muted" />
                        </td>
                        <td className="py-2 px-3 text-right align-middle whitespace-nowrap">
                          {upside !== null ? (
                            <Money
                              value={upside}
                              size="sm"
                              sign={upside >= 0 ? "+" : ""}
                              tone={upside > 0 ? "positive" : upside < 0 ? "negative" : "muted"}
                            />
                          ) : (
                            <span className="text-xs text-[#6e6354]">—</span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-right align-middle whitespace-nowrap tabular text-xs font-semibold">
                          <span
                            className={
                              mat.change24 <= -5
                                ? "text-[#7fd693]"
                                : mat.change24 >= 15
                                  ? "text-[#f07a62]"
                                  : "text-[#978a73]"
                            }
                          >
                            {mat.change24 > 0
                              ? `+${Math.round(mat.change24)}%`
                              : `${Math.round(mat.change24)}%`}
                          </span>
                        </td>
                        <td className="py-2 pl-2 pr-3.5 text-right align-middle whitespace-nowrap">
                          <StockSpeed
                            demand={mat.demand}
                            stockDays={mat.stockDays}
                            stockQty={mat.qty}
                            saleRate={mat.saleRate}
                            bwMeta={bwMetaMap?.get(mat.id) ?? null}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
