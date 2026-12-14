import { Fragment, useDeferredValue, useEffect, useMemo, useState } from "react";
import {
  ChevronDown,
  Compass,
  ExternalLink,
  Flame,
  Hammer,
  Layers,
  MapPin,
  Package,
  RotateCcw,
  Search,
  Sparkles,
  Star,
  Ticket,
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
import { DeskHero } from "../components/DeskHero.tsx";
import { DurotarSupplySection } from "../components/DurotarSupplySection.tsx";
import { ItemIcon, rarityTextClass } from "../components/ItemIcon.tsx";
import { Money } from "../components/Money.tsx";
import { PriceHistoryChart } from "../components/PriceHistoryChart.tsx";
import { ProfitCell } from "../components/ProfitCell.tsx";
import { StockSpeed } from "../components/StockSpeed.tsx";
import { DESK_ICONS, HOUSE_ICONS, WowIcon } from "../components/WowIcon.tsx";

interface EventsViewProps {
  report: DarkmoonMarketReport;
  durotarReport?: DurotarSupplyReport | null;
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

export type EventsSubTab = "plays" | "turnins" | "decks" | "mats" | "durotar";
type PlayKindFilter = "all" | DmfTopPlay["kind"];
type PlaySortKey = "profit" | "roi" | "buyPrice" | "bhPrice" | "refPrice" | "name";
type TierFilter = "all" | DmfTurnInDef["tier"];
type TurnInSort = "craftProfit" | "costPerTicket" | "floor" | "bhFloor" | "demand" | "name";
type MatSort = "upside" | "change24" | "floor" | "bhFloor" | "demand" | "name";

function SignalBadge({ signal, label }: { signal: EventBuySignal; label?: string }) {
  const styles: Record<EventBuySignal, { cls: string; text: string }> = {
    "buy-dip": {
      cls: "bg-[#8fd494]/16 text-[#9ee0ad] border-[#8fd494]/40",
      text: label || "Buy Dip"
    },
    "craft-profit": {
      cls: "bg-[#f3c95f]/15 text-[#ffdf8e] border-[#f3c95f]/40",
      text: label || "Craft for DMF"
    },
    stockpile: {
      cls: "bg-[#4f93ea]/15 text-[#9bc5ff] border-[#4f93ea]/35",
      text: label || "Stockpile"
    },
    spiked: {
      cls: "bg-[#f07a62]/15 text-[#ff9f8c] border-[#f07a62]/40",
      text: label || "Spiked — Sell"
    },
    watch: {
      cls: "bg-[#171c24] text-[#909aa8] border-[rgba(168,186,206,0.2)]",
      text: label || "Watch"
    }
  };
  const s = styles[signal];
  return (
    <span className={`inline-flex items-center gap-1 px-1.5 py-[2px] rounded-[5px] border text-[10px] font-semibold leading-none whitespace-nowrap ${s.cls}`}>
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
    return (
      <span className="text-xs text-[#667080]">
        {crossLoading ? "…" : "—"}
      </span>
    );
  }
  const cheaperOnBh = hordeFloor !== null && bhFloor < hordeFloor;
  const noBuyers = Boolean(bwMeta && (bwMeta.overpricedVsAlliance || bwMeta.isBwSpikeWall || bwMeta.tier === "dead"));
  const higherOnBh = hordeFloor !== null && Math.floor(bhFloor * 0.85) > Math.floor(hordeFloor * 0.95) && (!bwMeta || bwMeta.hasRealBuyers);
  return (
    <div title={bwMeta?.reason}>
      <Money value={bhFloor} size="sm" tone={cheaperOnBh || higherOnBh ? "positive" : noBuyers ? "muted" : "gold"} />
      {cheaperOnBh ? (
        <div className="text-[10px] font-semibold text-[#8fd494] tabular">cheaper on BW</div>
      ) : noBuyers && bwMeta ? (
        <div className="text-[10px] font-semibold text-[#d99789] tabular">{bwMeta.shortTag}</div>
      ) : higherOnBh ? (
        <div className="text-[10px] font-semibold text-[#8fd494] tabular">{bwMeta?.shortTag ?? "higher on BW"}</div>
      ) : bwMeta ? (
        <div className={`text-[10px] tabular ${bwMeta.hasRealBuyers ? "text-[#8fd494]" : "text-[#a89572]"}`}>{bwMeta.shortTag}</div>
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
      <div className="px-3 py-2 rounded-[7px] bg-[#0c0f14] border border-[rgba(224,80,63,0.25)] flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-[#e0503f]">
          <WowIcon icon={HOUSE_ICONS.horde} size={16} ring="horde" />
          Horde AH
        </span>
        {horde !== null ? <Money value={horde} size="sm" /> : <span className="text-[#667080]">—</span>}
      </div>
      <div className="px-3 py-2 rounded-[7px] bg-[#0c0f14] border border-[rgba(224,173,74,0.26)] flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-[#e0ad4a]">
          <WowIcon icon={HOUSE_ICONS.neutral} size={16} ring="neutral" />
          Blackwater (BW)
        </span>
        {bh !== null ? (
          <Money value={bh} size="sm" tone="gold" />
        ) : (
          <span className="text-[#667080]">{crossLoading ? "Loading…" : "Not listed"}</span>
        )}
      </div>
      <div className="px-3 py-2 rounded-[7px] bg-[#0c0f14] border border-[rgba(79,147,234,0.22)] flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-[#7ab3f8]">
          <WowIcon icon={HOUSE_ICONS.alliance} size={16} ring="alliance" />
          Alliance AH
        </span>
        {alliance !== null ? (
          <Money value={alliance} size="sm" tone="muted" />
        ) : (
          <span className="text-[#667080]">{crossLoading ? "Loading…" : "Not listed"}</span>
        )}
      </div>
    </div>
  );
}

export function EventsView({
  report,
  durotarReport,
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
  const [subTab, setSubTab] = useSessionState<EventsSubTab>("events:tab", "plays");

  useEffect(() => {
    if (requestedTab) {
      setSubTab(requestedTab);
      onClearRequestedTab?.();
    }
  }, [requestedTab, setSubTab, onClearRequestedTab]);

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

  // Card Decks expand state (default collapsed so all 4 decks form a symmetric 2x2 grid with no empty void)
  const [expandedDeck, setExpandedDeck] = useState<number | null>(null);

  // Raw Mats sorting
  const [matSort, setMatSort] = useSessionState<MatSort>("events:matSort", "upside");
  const [matDir, setMatDir] = useSessionState<"asc" | "desc">("events:matDir", "desc");

  const schedule = useMemo(() => getDarkmoonSchedule(nowMs), [nowMs]);

  const filteredPlays = useMemo(() => {
    const q = deferredPlayQuery.trim().toLowerCase();
    const list = report.topPlays.filter(play => {
      if (playKind !== "all" && play.kind !== playKind) return false;
      if (q && !play.name.toLowerCase().includes(q) && !play.reason.toLowerCase().includes(q) && !play.badge.toLowerCase().includes(q)) {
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
            ? a.buyPrice > 0 ? a.estProfit / a.buyPrice : -1
            : playSort === "buyPrice"
              ? a.buyPrice
              : playSort === "bhPrice"
                ? aBh
                : a.refPrice;
      const bv =
        playSort === "profit"
          ? b.estProfit
          : playSort === "roi"
            ? b.buyPrice > 0 ? b.estProfit / b.buyPrice : -1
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
      const aUpside = a.floor !== null && a.median > 0 ? Math.floor(a.median * 0.95) - a.floor : -Infinity;
      const bUpside = b.floor !== null && b.median > 0 ? Math.floor(b.median * 0.95) - b.floor : -Infinity;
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
      setTurnInDir(col === "costPerTicket" || col === "floor" || col === "bhFloor" || col === "name" ? "asc" : "desc");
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

  return (
    <div className="space-y-4">
      <DeskHero
        icon={DESK_ICONS.events}
        eyebrow="EVENT MARKET INTELLIGENCE"
        eyebrowRight={subTab === "durotar" ? "HORDE REP & MERCHANT'S FAVOR" : schedule.headline.toUpperCase()}
        title={subTab === "durotar" ? "Durotar Supply & Rep" : "Darkmoon Faire"}
        description={
          subTab === "durotar"
            ? "Step-by-step Horde reputation & Merchant's Favor roadmap for Tailoring and Durotar Supply vendors, paired with live EU PvP Horde crate, writ, and cloth prices."
            : `Pre-event stockpile radar & live Faire arbitrage. ${schedule.subline}. Sort by Net Profit to spot undervalued Card Decks, dipped cards, profitable ticket crafts, and 1g Faire pets.`
        }
        accentRgba="rgba(181,137,247,0.16)"
        actions={
          subTab === "durotar" ? (
            <>
              <CopyButton text="/way The Barrens 42 34 Durotar Supply Camp" label="Copy Camp /way" size="sm" />
              <CopyButton text="/way Orgrimmar 63.5 51.1 Rashona Straglash" label="Copy Cloth /way" size="sm" />
            </>
          ) : (
            <>
              <CopyButton text={schedule.waypoint} label={`Copy ${schedule.location.split(" ")[0]} /way`} size="sm" />
              {report.topPlays.length > 0 && (
                <CopyButton text={topBuyAuctionator} label="Copy DMF Buy List (Auctionator)" size="sm" />
              )}
            </>
          )
        }
      >
        {/* Sub-Tab Strip (removed redundant LIVE pill already shown in Hero eyebrow) */}
        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2">
          <div className="fv-inset rounded-[9px] p-1 inline-flex flex-wrap items-center gap-1">
            {(
              [
                ["plays", "Buy Now Plays", Flame, report.buyNowCount],
                ["turnins", "Ticket Turn-Ins", Ticket, report.turnIns.length],
                ["decks", "Card Decks", Layers, report.decks.length],
                ["mats", "Raw Mats & Pets", Package, report.rawMats.length + report.exclusives.length],
                ["durotar", "Durotar Supply & Rep", Compass, durotarReport?.tailoringPatterns.length ?? 68]
              ] as const
            ).map(([key, label, Icon, count]) => (
              <button
                key={key}
                type="button"
                onClick={() => setSubTab(key)}
                className={`h-8 px-3 rounded-[7px] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  subTab === key ? "fv-pill-active" : "text-[#909aa8] hover:text-[#f1efe9]"
                }`}
              >
                <Icon className="w-3.5 h-3.5 text-[#c67df7]" />
                <span>{label}</span>
                <span className="px-1.5 py-[1px] rounded-full text-[10px] font-bold bg-black/30 text-[#c5cbd6] tabular">
                  {count}
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* 4 Hero KPIs */}
        {subTab === "durotar" ? (
          <div className="fv-stat-strip grid-cols-2 lg:grid-cols-4 mt-3.5">
            <div className="fv-stat-cell px-4 py-3">
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#909aa8]">
                CHEAPEST FORGERY REP
              </div>
              <div className="mt-1 flex items-baseline gap-1">
                {bestForgery ? (
                  <>
                    <Money value={bestForgery.costPerReceipt} tone="gold" />
                    <span className="text-[11px] text-[#667080]">/ receipt</span>
                  </>
                ) : (
                  <span className="text-[#667080]">—</span>
                )}
              </div>
              <div className="text-[11px] text-[#c5cbd6] truncate">
                {bestForgery
                  ? `${bestForgery.fillItemName} (${copper(bestForgery.costToHonoredLegacy)} to Honored)`
                  : "Scanning Horde AH"}
              </div>
            </div>

            <div className="fv-stat-cell px-4 py-3">
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#909aa8]">
                BEST WRIT NET COST
              </div>
              <div className="mt-1">
                {bestWrit && bestWrit.netBuyCost !== null ? (
                  bestWrit.netBuyCost < 0 ? (
                    <Money value={Math.abs(bestWrit.netBuyCost)} sign="+" tone="positive" />
                  ) : (
                    <Money value={bestWrit.netBuyCost} tone="gold" />
                  )
                ) : (
                  <span className="text-[#667080]">—</span>
                )}
              </div>
              <div className="text-[11px] text-[#c5cbd6] truncate">
                {bestWrit
                  ? `${bestWrit.reqItemName} (+${bestWrit.rep} rep)`
                  : "Scanning 150 writs"}
              </div>
            </div>

            <div className="fv-stat-cell px-4 py-2.5">
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#909aa8]">
                LISTED CRATES
              </div>
              <div className="text-[20px] font-bold text-[#8fd494] mt-0.5 tabular">
                {durotarReport?.totalCratesListed ?? 0}
                <span className="text-xs font-semibold text-[#667080] ml-1">/ 30</span>
              </div>
              <div className="text-[11px] text-[#667080] truncate">
                {cheapestCrate
                  ? `Cheapest empty: ${copper(cheapestCrate.floor)}`
                  : "Waylaid Crates on Horde AH"}
              </div>
            </div>

            <div className="fv-stat-cell px-4 py-2.5">
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#909aa8]">
                LISTED WRITS
              </div>
              <div className="text-[20px] font-bold text-[#c67df7] mt-0.5 tabular">
                {durotarReport?.totalWritsListed ?? 0}
                <span className="text-xs font-semibold text-[#667080] ml-1">/ 150</span>
              </div>
              <div className="text-[11px] text-[#667080]">
                {durotarReport?.writZoneBundles.length ?? 0} multi-writ zone bundles
              </div>
            </div>
          </div>
        ) : (
          <div className="fv-stat-strip grid-cols-2 lg:grid-cols-4 mt-3.5">
            <div className="fv-stat-cell px-4 py-2.5">
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#909aa8]">
                {schedule.status === "active" ? "LIVE FAIRE DEALS" : "PRE-EVENT DEALS"}
              </div>
              <div className="text-[20px] font-bold text-[#8fd494] mt-0.5 tabular">{report.buyNowCount}</div>
              <div className="text-[11px] text-[#667080]">Dips, BW spreads, crafts &amp; pets</div>
            </div>

            <div className="fv-stat-cell px-4 py-3">
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#909aa8]">CHEAPEST 1,200 TICKETS</div>
              <div className="mt-1">
                {report.cheapest1200?.costFor1200Tickets ? (
                  <Money value={report.cheapest1200.costFor1200Tickets} tone="gold" />
                ) : (
                  <span className="text-[#667080]">—</span>
                )}
              </div>
              <div className="text-[11px] text-[#c5cbd6] truncate">
                {report.cheapest1200
                  ? `${report.cheapest1200.name} (${report.cheapest1200.turnInQty * 60}×)`
                  : "Scanning Horde AH"}
              </div>
            </div>

            <div className="fv-stat-cell px-4 py-3">
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#909aa8]">BEST DECK ASSEMBLY</div>
              <div className="mt-1">
                {report.bestDeckSpread?.assembleProfit ? (
                  <Money value={report.bestDeckSpread.assembleProfit} sign="+" tone="positive" />
                ) : (
                  <span className="text-[#667080]">No positive spread</span>
                )}
              </div>
              <div className="text-[11px] text-[#c5cbd6] truncate">
                {report.bestDeckSpread
                  ? `${report.bestDeckSpread.deckName} (8 cards → deck)`
                  : "Check individual card dips"}
              </div>
            </div>

            <div className="fv-stat-cell px-4 py-3">
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#909aa8]">BEST CRAFT FOR DMF</div>
              <div className="mt-1">
                {report.bestCraftTurnIn?.craftProfit ? (
                  <Money value={report.bestCraftTurnIn.craftProfit} sign="+" tone="positive" />
                ) : (
                  <span className="text-[#667080]">—</span>
                )}
              </div>
              <div className="text-[11px] text-[#c5cbd6] truncate">
                {report.bestCraftTurnIn
                  ? `${report.bestCraftTurnIn.name} (${report.bestCraftTurnIn.sourceType})`
                  : "Buy dips directly"}
              </div>
            </div>
          </div>
        )}
      </DeskHero>

      {/* ==================== SUB-TAB 0: DUROTAR SUPPLY & REP GUIDE ==================== */}
      {subTab === "durotar" && durotarReport && (
        <DurotarSupplySection
          report={durotarReport}
          onOpenCraftingDurotar={onOpenCraftingDurotar}
        />
      )}

      {/* ==================== SUB-TAB 1: BUY NOW TOP PLAYS ==================== */}
      {subTab === "plays" && (
        <div className="space-y-3">
          {/* Category Filter Pills */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ["all", `All plays (${report.topPlays.length})`],
                  ["deck", "Card Decks"],
                  ["card", "Card Dips"],
                  ["turn-in", "Ticket Turn-Ins"],
                  ["exclusive", "DMF Pets & Quest"],
                  ["raw-mat", "Raw Mats"]
                ] as [PlayKindFilter, string][]
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setPlayKind(key)}
                  className={`h-[34px] px-3 rounded-[8px] font-ui text-[12px] font-semibold cursor-pointer ${
                    playKind === key ? "fv-pill-active" : "fv-pill"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <section className="fv-panel overflow-hidden">
            {/* Search & Quick Sort Bar */}
            <div className="p-3.5 sm:p-4 border-b border-[rgba(168,186,206,0.12)] flex flex-wrap items-center gap-2.5 text-xs text-[#909aa8]">
              <div className="fv-inset rounded-[8px] flex items-center gap-2 px-3 h-9 flex-1 min-w-[220px]">
                <Search className="w-4 h-4 text-[#909aa8] shrink-0" />
                <input
                  type="search"
                  value={playQuery}
                  onChange={e => setPlayQuery(e.target.value)}
                  placeholder="Filter Darkmoon plays by item, deck, card, or strategy…"
                  className="w-full bg-transparent text-[13px] text-[#f1efe9] placeholder:text-[#667080] focus:outline-none"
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
                  className="inline-flex items-center gap-1 text-[#909aa8] hover:text-[#ffdf8e] cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  Reset
                </button>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse min-w-[880px]">
                <thead>
                  <tr className="fv-table-head text-[10.5px] font-bold uppercase tracking-[0.12em] text-[#909aa8]">
                    <th className="py-3 pl-4 pr-3 text-left">
                      <button
                        type="button"
                        onClick={() => togglePlaySort("name")}
                        className={`hover:text-[#ffdf8e] cursor-pointer ${playSort === "name" ? "text-[#ffdf8e]" : ""}`}
                      >
                        ITEM &amp; STRATEGY{sortArrow(playSort === "name", playDir)}
                      </button>
                    </th>
                    <th className="py-3 px-3 text-right w-[124px]">
                      <button
                        type="button"
                        onClick={() => togglePlaySort("buyPrice")}
                        className={`hover:text-[#ffdf8e] cursor-pointer ${playSort === "buyPrice" ? "text-[#ffdf8e]" : ""}`}
                      >
                        BUY / COST{sortArrow(playSort === "buyPrice", playDir)}
                      </button>
                    </th>
                    <th className="py-3 px-3 text-right w-[126px]">
                      <button
                        type="button"
                        onClick={() => togglePlaySort("bhPrice")}
                        className={`hover:text-[#ffdf8e] cursor-pointer ${playSort === "bhPrice" ? "text-[#ffdf8e]" : "text-[#e0ad4a]"}`}
                      >
                        BW AH{sortArrow(playSort === "bhPrice", playDir)}
                      </button>
                    </th>
                    <th className="py-3 px-3 text-right w-[124px]">
                      <button
                        type="button"
                        onClick={() => togglePlaySort("refPrice")}
                        className={`hover:text-[#ffdf8e] cursor-pointer ${playSort === "refPrice" ? "text-[#ffdf8e]" : ""}`}
                      >
                        TARGET{sortArrow(playSort === "refPrice", playDir)}
                      </button>
                    </th>
                    <th className="py-3 px-3 text-right w-[136px]">
                      <button
                        type="button"
                        onClick={() => togglePlaySort("profit")}
                        className={`hover:text-[#ffdf8e] cursor-pointer ${playSort === "profit" ? "text-[#ffdf8e]" : ""}`}
                      >
                        NET PROFIT{sortArrow(playSort === "profit", playDir)}
                      </button>
                    </th>
                    <th className="py-3 px-3 text-right w-[86px]">
                      <button
                        type="button"
                        onClick={() => togglePlaySort("roi")}
                        className={`hover:text-[#ffdf8e] cursor-pointer ${playSort === "roi" ? "text-[#ffdf8e]" : ""}`}
                      >
                        ROI{sortArrow(playSort === "roi", playDir)}
                      </button>
                    </th>
                    <th className="py-3 pl-1 pr-3 w-8" />
                  </tr>
                </thead>
                <tbody>
                  {loading && !report.topPlays.length ? (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-sm text-[#909aa8]">
                        Scanning live EU PvP Horde prices for Darkmoon Faire opportunities…
                      </td>
                    </tr>
                  ) : !filteredPlays.length ? (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-sm text-[#909aa8]">
                        No Darkmoon plays match these filters. Try switching category or checking Ticket Turn-Ins &amp; Card Decks.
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
                      const hordeCompare = floors?.horde ?? (play.kind !== "deck" ? play.buyPrice : play.refPrice);
                      return (
                        <Fragment key={rowKey}>
                          <tr
                            onClick={() => setExpandedPlayKey(open ? null : rowKey)}
                            className={`fv-row cursor-pointer ${open ? "fv-row-open" : ""}`}
                          >
                            <td className="py-2.5 pl-4 pr-3">
                              <div
                                data-item-id={play.id}
                                data-item-name={play.name}
                                data-item-quality={play.quality}
                                data-item-icon={play.icon}
                                className="flex items-center gap-2.5 min-w-0"
                              >
                                <ItemIcon icon={play.icon} quality={play.quality} category="materials" />
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className={`font-ui text-[13.5px] font-semibold leading-snug ${rarityTextClass(play.quality)}`}>
                                      {play.name}
                                    </span>
                                    <SignalBadge signal={play.signal} label={play.badge} />
                                  </div>
                                  <div className="text-[11px] text-[#909aa8] truncate max-w-[380px] mt-0.5" title={play.reason}>
                                    {play.reason}
                                  </div>
                                </div>
                              </div>
                            </td>

                            <td className="py-2.5 px-3 text-right align-middle whitespace-nowrap">
                              <Money value={play.buyPrice} size="sm" />
                            </td>

                            <td className="py-2.5 px-3 text-right align-middle whitespace-nowrap">
                              <BhPriceCell
                                bhFloor={bhFloor}
                                hordeFloor={hordeCompare}
                                bwMeta={bwMetaMap?.get(play.id) ?? null}
                                crossLoading={crossLoading}
                              />
                            </td>

                            <td className="py-2.5 px-3 text-right align-middle whitespace-nowrap">
                              <Money value={play.refPrice} size="sm" tone="gold" />
                            </td>

                            <td className="py-2.5 px-3 text-right align-middle whitespace-nowrap">
                              <Money
                                value={play.estProfit}
                                size="sm"
                                sign={play.estProfit >= 0 ? "+" : ""}
                                tone={play.estProfit >= 0 ? "positive" : "negative"}
                              />
                            </td>

                            <td className="py-2.5 px-3 text-right align-middle whitespace-nowrap tabular">
                              {roi !== null ? (
                                <span
                                  className={`text-xs font-bold ${
                                    roi >= 0.5 ? "text-[#8fd494]" : roi >= 0.15 ? "text-[#ffdf8e]" : "text-[#c5cbd6]"
                                  }`}
                                >
                                  +{roiPercent(roi)}
                                </span>
                              ) : (
                                <span className="text-xs text-[#667080]">—</span>
                              )}
                            </td>

                            <td className="py-2.5 pl-1 pr-3 text-right align-middle">
                              <ChevronDown
                                className={`w-4 h-4 text-[#667080] transition-transform duration-150 inline-block ${
                                  open ? "rotate-180 text-[#c67df7]" : ""
                                }`}
                              />
                            </td>
                          </tr>

                          {open && (
                            <tr>
                              <td colSpan={7} className="p-0">
                                <div className="fv-det px-5 py-4 space-y-3 text-xs">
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

                                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                                    <div className="text-[#c5cbd6] space-y-0.5">
                                      <div>{play.reason}</div>
                                      <div className="text-[11px] text-[#909aa8]">
                                        Recommended AH cap:{" "}
                                        <Money value={play.maxBuyCap} size="sm" tone="gold" /> · Suggested qty:{" "}
                                        <span className="text-[#f1efe9] font-semibold tabular">{play.suggestedQty}×</span>
                                      </div>
                                    </div>

                                    <div className="flex flex-wrap items-center gap-2">
                                      <CopyButton text={play.name} label="Copy name" size="sm" />
                                      <a
                                        href={`https://umbralmarket.com/forever/item/${play.id}`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="fv-btn-ghost px-2.5 py-1.5 rounded-[6px] font-semibold inline-flex items-center gap-1"
                                      >
                                        Umbral <ExternalLink className="w-3 h-3" />
                                      </a>
                                      <a
                                        href={`https://www.wowhead.com/forever/item=${play.id}`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="fv-btn-ghost px-2.5 py-1.5 rounded-[6px] font-semibold inline-flex items-center gap-1"
                                      >
                                        Wowhead <ExternalLink className="w-3 h-3" />
                                      </a>
                                      <button
                                        type="button"
                                        onClick={() => onToggleWatchlist(play.id)}
                                        className={`px-2.5 py-1.5 rounded-[6px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                                          watched ? "fv-pill-active" : "fv-btn-ghost"
                                        }`}
                                      >
                                        <Star className={`w-3.5 h-3.5 ${watched ? "fill-[#f3c95f]" : ""}`} />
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

      {/* ==================== SUB-TAB 2: TICKET TURN-INS ==================== */}
      {subTab === "turnins" && (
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
                className={`h-[34px] px-3 rounded-[8px] font-ui text-[12px] font-semibold cursor-pointer ${
                  tierFilter === key ? "fv-pill-active" : "fv-pill"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <section className="fv-panel overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse min-w-[920px]">
                <thead>
                  <tr className="fv-table-head text-[10.5px] font-bold uppercase tracking-[0.12em] text-[#909aa8]">
                    <th className="py-3 pl-4 pr-3 text-left">
                      <button
                        type="button"
                        onClick={() => toggleTurnInSort("name")}
                        className={`hover:text-[#ffdf8e] cursor-pointer ${turnInSort === "name" ? "text-[#ffdf8e]" : ""}`}
                      >
                        TURN-IN ITEM{sortArrow(turnInSort === "name", turnInDir)}
                      </button>
                    </th>
                    <th className="py-3 px-3 text-right w-[124px]">
                      <button
                        type="button"
                        onClick={() => toggleTurnInSort("floor")}
                        className={`hover:text-[#ffdf8e] cursor-pointer ${turnInSort === "floor" ? "text-[#ffdf8e]" : ""}`}
                      >
                        HORDE AH{sortArrow(turnInSort === "floor", turnInDir)}
                      </button>
                    </th>
                    <th className="py-3 px-3 text-right w-[124px]">
                      <button
                        type="button"
                        onClick={() => toggleTurnInSort("bhFloor")}
                        className={`hover:text-[#ffdf8e] cursor-pointer ${turnInSort === "bhFloor" ? "text-[#ffdf8e]" : "text-[#e0ad4a]"}`}
                      >
                        BW AH{sortArrow(turnInSort === "bhFloor", turnInDir)}
                      </button>
                    </th>
                    <th className="py-3 px-3 text-right w-[136px]">
                      <button
                        type="button"
                        onClick={() => toggleTurnInSort("costPerTicket")}
                        className={`hover:text-[#ffdf8e] cursor-pointer ${turnInSort === "costPerTicket" ? "text-[#ffdf8e]" : ""}`}
                      >
                        COST / TICKET{sortArrow(turnInSort === "costPerTicket", turnInDir)}
                      </button>
                    </th>
                    <th className="py-3 px-3 text-right w-[140px]">
                      <button
                        type="button"
                        onClick={() => toggleTurnInSort("craftProfit")}
                        className={`hover:text-[#ffdf8e] cursor-pointer ${turnInSort === "craftProfit" ? "text-[#ffdf8e]" : ""}`}
                      >
                        NET CRAFT PROFIT{sortArrow(turnInSort === "craftProfit", turnInDir)}
                      </button>
                    </th>
                    <th className="py-3 px-3 text-right w-[124px]">
                      <button
                        type="button"
                        onClick={() => toggleTurnInSort("demand")}
                        className={`hover:text-[#ffdf8e] cursor-pointer ${turnInSort === "demand" ? "text-[#ffdf8e]" : ""}`}
                      >
                        SELLS{sortArrow(turnInSort === "demand", turnInDir)}
                      </button>
                    </th>
                    <th className="py-3 pl-1 pr-3 w-8" />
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
                          <td className="py-2.5 pl-4 pr-3">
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
                                  <span className={`font-ui text-[13.5px] font-semibold ${rarityTextClass(row.quality)}`}>
                                    {row.name}
                                  </span>
                                  <span className="px-1.5 py-[1px] rounded-[4px] text-[10px] font-semibold bg-[#f3c95f]/14 text-[#ffdf8e] border border-[#f3c95f]/30">
                                    {row.turnInQty}× = {row.tickets} tix
                                  </span>
                                  <SignalBadge signal={row.signal} />
                                </div>
                                <div className="text-[11px] text-[#667080] mt-0.5">
                                  {row.sourceType === "drop" ? "Mob drop" : row.sourceType} · {row.npc} · {row.maxRep}
                                </div>
                              </div>
                            </div>
                          </td>

                          <td className="py-2.5 px-3 text-right align-middle whitespace-nowrap">
                            <Money value={row.floor} size="sm" />
                            <div className="text-[10.5px] tabular mt-0.5">
                              {row.change24 <= -5 ? (
                                <span className="text-[#8fd494] inline-flex items-center gap-0.5">
                                  <TrendingDown className="w-2.5 h-2.5" />
                                  {Math.round(row.change24)}% 24h
                                </span>
                              ) : row.change24 >= 20 ? (
                                <span className="text-[#f07a62] inline-flex items-center gap-0.5">
                                  <TrendingUp className="w-2.5 h-2.5" />
                                  +{Math.round(row.change24)}% 24h
                                </span>
                              ) : row.median > 0 ? (
                                <span className="text-[#667080]">
                                  med <Money value={row.median} size="sm" tone="muted" />
                                </span>
                              ) : null}
                            </div>
                          </td>

                          <td className="py-2.5 px-3 text-right align-middle whitespace-nowrap">
                            <BhPriceCell bhFloor={bhFloor} hordeFloor={row.floor} bwMeta={bwMetaMap?.get(row.id) ?? null} crossLoading={crossLoading} />
                          </td>

                          <td className="py-2.5 px-3 text-right align-middle whitespace-nowrap">
                            <Money value={row.costPerTicket} size="sm" tone="gold" />
                            {row.costFor1200Tickets !== null && (
                              <div className="text-[10.5px] text-[#909aa8] tabular mt-0.5">
                                1,200: <Money value={row.costFor1200Tickets} size="sm" tone="muted" />
                              </div>
                            )}
                          </td>

                          <td className="py-2.5 px-3 text-right align-middle whitespace-nowrap">
                            {row.craftProfit !== null ? (
                              <div>
                                <ProfitCell
                                  profit={row.craftProfit}
                                  roi={row.craftCost ? row.craftProfit / row.craftCost : null}
                                />
                                <div className="text-[10.5px] text-[#667080] tabular">
                                  mats <Money value={row.craftCost} size="sm" tone="muted" />
                                </div>
                              </div>
                            ) : (
                              <span className="text-xs text-[#667080]">—</span>
                            )}
                          </td>

                          <td className="py-2.5 px-3 text-right align-middle whitespace-nowrap">
                            <StockSpeed
                              demand={row.demand}
                              stockDays={row.stockDays}
                              stockQty={row.qty}
                              saleRate={row.saleRate}
                              bwMeta={bwMetaMap?.get(row.id) ?? null}
                            />
                          </td>

                          <td className="py-2.5 pl-1 pr-3 text-right align-middle">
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
                              <div className="fv-det px-5 py-4 space-y-3 text-xs">
                                <HousePriceRow floors={floors} fallbackHorde={row.floor} crossLoading={crossLoading} />
                                <PriceHistoryChart
                                  itemId={row.id}
                                  houseId={hordeHouseId}
                                  summary={historyMap?.get(row.id)}
                                  currentFloor={row.floor}
                                  bwHouseId={bwHouseId}
                                  bwSummary={bwHistoryMap?.get(row.id)}
                                  currentBwFloor={bhFloor}
                                />
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                  <div className="text-[#c5cbd6] max-w-xl">
                                    <span className="text-[#ffdf8e] font-semibold">{row.signalNote}. </span>
                                    {row.tip}
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <CopyButton text={row.name} label="Copy name" size="sm" />
                                    <a
                                      href={`https://umbralmarket.com/forever/item/${row.id}`}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="fv-btn-ghost px-2.5 py-1.5 rounded-[6px] font-semibold inline-flex items-center gap-1"
                                    >
                                      Umbral <ExternalLink className="w-3 h-3" />
                                    </a>
                                    <button
                                      type="button"
                                      onClick={() => onToggleWatchlist(row.id)}
                                      className={`px-2.5 py-1.5 rounded-[6px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                                        watchlistSet.has(row.id) ? "fv-pill-active" : "fv-btn-ghost"
                                      }`}
                                    >
                                      <Star className={`w-3.5 h-3.5 ${watchlistSet.has(row.id) ? "fill-[#f3c95f]" : ""}`} />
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

      {/* ==================== SUB-TAB 3: DARKMOON CARD DECKS ==================== */}
      {subTab === "decks" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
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
                className={`fv-panel overflow-hidden ${positive ? "border-[rgba(143,212,148,0.38)]" : ""}`}
              >
                <div className="p-4 border-b border-[rgba(168,186,206,0.12)] space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <ItemIcon icon={deck.icon} quality={4} category="other" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-ui text-[15px] font-bold text-[#c67df7] truncate">{deck.deckName}</span>
                          {deck.isSpikeTrap && (
                            <span
                              title={deck.spikeTrapReason || "Current Horde listing is a thin spike wall"}
                              className="px-1.5 py-[2px] rounded-[4px] text-[10px] font-bold bg-[#f07a62]/15 text-[#ff9f8c] border border-[#f07a62]/40 shrink-0 whitespace-nowrap"
                            >
                              Spike Trap
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-[#ffdf8e] font-semibold">{deck.trinketName}</div>
                        <div className="text-[11px] text-[#909aa8]">{deck.role}</div>
                      </div>
                    </div>

                    <CopyButton text={cardsImport} label="Copy 8 cards (AH)" size="sm" />
                  </div>

                  <div className="fv-stat-strip grid-cols-2 sm:grid-cols-4">
                    <div className="fv-stat-cell px-3 py-2">
                      <div className="text-[9.5px] font-bold uppercase tracking-wider text-[#909aa8]">8 CARDS COST</div>
                      <div className="mt-0.5"><Money value={deck.assembleCost} size="sm" /></div>
                      <div className="text-[10px] text-[#667080]">
                        {deck.missingCardCount > 0 ? `${deck.missingCardCount} missing` : "All 8 listed"}
                      </div>
                    </div>
                    <div className="fv-stat-cell px-3 py-2">
                      <div className="text-[9.5px] font-bold uppercase tracking-wider text-[#e0503f]">HORDE DECK</div>
                      <div className="mt-0.5"><Money value={deck.deckFloor} size="sm" tone="gold" /></div>
                      <div className="text-[10px] text-[#667080] tabular">{deck.deckQty} listed</div>
                    </div>
                    <div className="fv-stat-cell px-3 py-2">
                      <div className="text-[9.5px] font-bold uppercase tracking-wider text-[#e0ad4a]">BW DECK</div>
                      <div className="mt-0.5">
                        {houseFloors.get(deck.deckId)?.neutral !== undefined ? (
                          <Money value={houseFloors.get(deck.deckId)?.neutral ?? null} size="sm" tone="gold" />
                        ) : (
                          <span className="text-xs text-[#667080]">{crossLoading ? "…" : "—"}</span>
                        )}
                      </div>
                      <div className="text-[10px] text-[#667080]">Blackwater AH</div>
                    </div>
                    <div className="fv-stat-cell px-3 py-2">
                      <div className="text-[9.5px] font-bold uppercase tracking-wider text-[#909aa8]">NET PROFIT (−5%)</div>
                      <div className="mt-0.5">
                        {deck.assembleProfit !== null ? (
                          <Money
                            value={deck.assembleProfit}
                            size="sm"
                            sign={deck.assembleProfit >= 0 ? "+" : "−"}
                            tone={deck.assembleProfit >= 0 ? "positive" : "negative"}
                          />
                        ) : (
                          <span className="text-xs text-[#667080]">—</span>
                        )}
                      </div>
                      <div className="text-[10px] text-[#8fd494] tabular">
                        {deck.assembleRoi !== null && deck.assembleRoi > 0 ? `+${roiPercent(deck.assembleRoi)} ROI` : "Check card dips"}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setExpandedDeck(open ? null : deck.deckId)}
                    className="w-full fv-btn-ghost h-8 px-3 rounded-[7px] text-xs font-semibold flex items-center justify-between cursor-pointer"
                  >
                    <span>
                      {open ? "Hide" : "Show"} all 8 cards ({deck.cards.filter(c => c.isDip).length} dipped right now)
                    </span>
                    <ChevronDown className={`w-4 h-4 transition-transform ${open ? "rotate-180 text-[#f3c95f]" : ""}`} />
                  </button>
                </div>

                {open && (
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr className="fv-table-head text-[10px] font-bold uppercase tracking-wider text-[#909aa8]">
                        <th className="py-2 pl-4 pr-2 text-left">CARD</th>
                        <th className="py-2 px-2 text-right w-[46px]">QTY</th>
                        <th className="py-2 px-2 text-right w-[94px]">HORDE</th>
                        <th className="py-2 px-2 text-right w-[94px] text-[#e0ad4a]">BW</th>
                        <th className="py-2 pl-2 pr-4 text-right w-[94px]">MEDIAN</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[rgba(168,186,206,0.08)]">
                      {deck.cards.map(c => {
                        const cardBh = houseFloors.get(c.id)?.neutral ?? null;
                        return (
                          <tr key={c.id} className="hover:bg-white/[0.02]">
                            <td className="py-2 pl-4 pr-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="w-10 text-[10px] font-bold uppercase text-[#667080] shrink-0">{c.rank}</span>
                                <a
                                  href={`https://umbralmarket.com/forever/item/${c.id}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="font-semibold text-[#7ab3f8] hover:underline truncate"
                                >
                                  {c.name}
                                </a>
                                {c.isDip && (
                                  <span className="px-1.5 py-[1px] rounded-[4px] text-[10px] font-bold bg-[#8fd494]/16 text-[#9ee0ad] border border-[#8fd494]/40 shrink-0">
                                    DIP {c.change24 <= -10 ? `${Math.round(c.change24)}%` : `−${c.discountVsMedianPct}%`}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-2 px-2 text-right text-[#667080] tabular">{c.qty}</td>
                            <td className="py-2 px-2 text-right whitespace-nowrap"><Money value={c.floor} size="sm" /></td>
                            <td className="py-2 px-2 text-right whitespace-nowrap">
                              {cardBh !== null ? (
                                <Money
                                  value={cardBh}
                                  size="sm"
                                  tone={c.floor !== null && cardBh < c.floor ? "positive" : "gold"}
                                />
                              ) : (
                                <span className="text-[#667080]">{crossLoading ? "…" : "—"}</span>
                              )}
                            </td>
                            <td className="py-2 pl-2 pr-4 text-right whitespace-nowrap">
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

      {/* ==================== SUB-TAB 4: RAW MATS & DMF EXCLUSIVES ==================== */}
      {subTab === "mats" && (
        <div className="space-y-4">
          {/* DMF Exclusive Vendor Pets & Jubling Quest (aligned table!) */}
          <section className="fv-panel overflow-hidden">
            <div className="px-4 py-3 border-b border-[rgba(168,186,206,0.12)] flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#f3c95f]" />
              <div>
                <div className="font-ui text-[13.5px] font-bold text-[#f1efe9]">
                  Darkmoon Faire Exclusive Pets &amp; Quest Items
                </div>
                <div className="text-xs text-[#909aa8]">
                  Buy Frog Boxes from Flik (1g) during Faire week to resell off-week, or stock Dark Iron Ale Mugs for the Jubling pet quest.
                </div>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse min-w-[860px]">
                <thead>
                  <tr className="fv-table-head text-[10.5px] font-bold uppercase tracking-[0.12em] text-[#909aa8]">
                    <th className="py-3 pl-4 pr-3 text-left">ITEM</th>
                    <th className="py-3 px-3 text-right w-[112px]">DMF VENDOR</th>
                    <th className="py-3 px-3 text-right w-[116px]">HORDE AH</th>
                    <th className="py-3 px-3 text-right w-[116px] text-[#e0ad4a]">BW AH</th>
                    <th className="py-3 px-3 text-right w-[136px]">NET FLIP PROFIT</th>
                    <th className="py-3 pl-2 pr-4 text-right w-[88px]">PIN</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedExclusives.map(item => {
                    const bhFloor = houseFloors.get(item.id)?.neutral ?? null;
                    return (
                      <tr key={item.id} className="fv-row">
                        <td className="py-2.5 pl-4 pr-3">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <ItemIcon icon={item.icon} quality={item.quality} category="other" />
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className={`font-ui text-[13.5px] font-semibold ${rarityTextClass(item.quality)}`}>
                                  {item.name}
                                </span>
                                <SignalBadge signal={item.signal} />
                              </div>
                              <div className="text-[11px] text-[#909aa8] mt-0.5 truncate max-w-[400px]" title={item.tip}>
                                {item.role} — {item.tip}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right align-middle whitespace-nowrap">
                          {item.vendorCost ? <Money value={item.vendorCost} size="sm" /> : <span className="text-xs text-[#667080]">BRD Tavern</span>}
                        </td>
                        <td className="py-2.5 px-3 text-right align-middle whitespace-nowrap">
                          <Money value={item.floor} size="sm" tone="gold" />
                        </td>
                        <td className="py-2.5 px-3 text-right align-middle whitespace-nowrap">
                          <BhPriceCell bhFloor={bhFloor} hordeFloor={item.floor} bwMeta={bwMetaMap?.get(item.id) ?? null} crossLoading={crossLoading} />
                        </td>
                        <td className="py-2.5 px-3 text-right align-middle whitespace-nowrap">
                          {item.vendorFlipProfit !== null ? (
                            <ProfitCell
                              profit={item.vendorFlipProfit}
                              roi={item.vendorCost ? item.vendorFlipProfit / item.vendorCost : null}
                            />
                          ) : (
                            <span className="text-xs text-[#667080]">—</span>
                          )}
                        </td>
                        <td className="py-2.5 pl-2 pr-4 text-right align-middle">
                          {item.waypoint ? (
                            <CopyButton text={item.waypoint} label="/way" title={item.waypoint} />
                          ) : (
                            <span className="text-xs text-[#667080]">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* Raw Crafting Materials Stockpile Table (sortable!) */}
          <section className="fv-panel overflow-hidden">
            <div className="px-4 py-3 border-b border-[rgba(168,186,206,0.12)] flex items-center gap-2">
              <Hammer className="w-4 h-4 text-[#c67df7]" />
              <div>
                <div className="font-ui text-[13.5px] font-bold text-[#f1efe9]">
                  Raw Material Stockpile (Fuel for DMF Crafters)
                </div>
                <div className="text-xs text-[#909aa8]">
                  Buy these raw mats cheap before DMF opens — Engineers, Blacksmiths, and Leatherworkers buy thousands during Faire week.
                </div>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse min-w-[880px]">
                <thead>
                  <tr className="fv-table-head text-[10.5px] font-bold uppercase tracking-[0.12em] text-[#909aa8]">
                    <th className="py-3 pl-4 pr-3 text-left">
                      <button
                        type="button"
                        onClick={() => toggleMatSort("name")}
                        className={`hover:text-[#ffdf8e] cursor-pointer ${matSort === "name" ? "text-[#ffdf8e]" : ""}`}
                      >
                        RAW MATERIAL{sortArrow(matSort === "name", matDir)}
                      </button>
                    </th>
                    <th className="py-3 px-3 text-right w-[112px]">
                      <button
                        type="button"
                        onClick={() => toggleMatSort("floor")}
                        className={`hover:text-[#ffdf8e] cursor-pointer ${matSort === "floor" ? "text-[#ffdf8e]" : ""}`}
                      >
                        HORDE AH{sortArrow(matSort === "floor", matDir)}
                      </button>
                    </th>
                    <th className="py-3 px-3 text-right w-[116px]">
                      <button
                        type="button"
                        onClick={() => toggleMatSort("bhFloor")}
                        className={`hover:text-[#ffdf8e] cursor-pointer ${matSort === "bhFloor" ? "text-[#ffdf8e]" : "text-[#e0ad4a]"}`}
                      >
                        BW AH{sortArrow(matSort === "bhFloor", matDir)}
                      </button>
                    </th>
                    <th className="py-3 px-3 text-right w-[110px]">MEDIAN</th>
                    <th className="py-3 px-3 text-right w-[124px]">
                      <button
                        type="button"
                        onClick={() => toggleMatSort("upside")}
                        className={`hover:text-[#ffdf8e] cursor-pointer ${matSort === "upside" ? "text-[#ffdf8e]" : ""}`}
                      >
                        NET PROFIT{sortArrow(matSort === "upside", matDir)}
                      </button>
                    </th>
                    <th className="py-3 px-3 text-right w-[76px]">
                      <button
                        type="button"
                        onClick={() => toggleMatSort("change24")}
                        className={`hover:text-[#ffdf8e] cursor-pointer ${matSort === "change24" ? "text-[#ffdf8e]" : ""}`}
                      >
                        24H{sortArrow(matSort === "change24", matDir)}
                      </button>
                    </th>
                    <th className="py-3 pl-2 pr-4 text-right w-[124px]">
                      <button
                        type="button"
                        onClick={() => toggleMatSort("demand")}
                        className={`hover:text-[#ffdf8e] cursor-pointer ${matSort === "demand" ? "text-[#ffdf8e]" : ""}`}
                      >
                        SELLS{sortArrow(matSort === "demand", matDir)}
                      </button>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {sortedRawMats.map(mat => {
                    const upside = mat.floor !== null && mat.median > 0 ? Math.floor(mat.median * 0.95) - mat.floor : null;
                    const bhFloor = houseFloors.get(mat.id)?.neutral ?? null;
                    return (
                      <tr key={mat.id} className="fv-row">
                        <td className="py-2.5 pl-4 pr-3">
                          <div className="flex items-center gap-2.5">
                            <ItemIcon icon={mat.icon} quality={mat.quality} category="materials" />
                            <div>
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-ui text-[13.5px] font-semibold text-[#f1efe9]">{mat.name}</span>
                                <SignalBadge signal={mat.signal} />
                              </div>
                              <div className="text-[11px] text-[#909aa8] mt-0.5">{mat.role}</div>
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right align-middle whitespace-nowrap">
                          <Money value={mat.floor} size="sm" />
                        </td>
                        <td className="py-2.5 px-3 text-right align-middle whitespace-nowrap">
                          <BhPriceCell bhFloor={bhFloor} hordeFloor={mat.floor} bwMeta={bwMetaMap?.get(mat.id) ?? null} crossLoading={crossLoading} />
                        </td>
                        <td className="py-2.5 px-3 text-right align-middle whitespace-nowrap">
                          <Money value={mat.median || null} size="sm" tone="muted" />
                        </td>
                        <td className="py-2.5 px-3 text-right align-middle whitespace-nowrap">
                          {upside !== null ? (
                            <Money
                              value={upside}
                              size="sm"
                              sign={upside >= 0 ? "+" : ""}
                              tone={upside > 0 ? "positive" : upside < 0 ? "negative" : "muted"}
                            />
                          ) : (
                            <span className="text-xs text-[#667080]">—</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right align-middle whitespace-nowrap tabular text-xs font-semibold">
                          <span
                            className={
                              mat.change24 <= -5
                                ? "text-[#8fd494]"
                                : mat.change24 >= 15
                                  ? "text-[#f07a62]"
                                  : "text-[#909aa8]"
                            }
                          >
                            {mat.change24 > 0 ? `+${Math.round(mat.change24)}%` : `${Math.round(mat.change24)}%`}
                          </span>
                        </td>
                        <td className="py-2.5 pl-2 pr-4 text-right align-middle whitespace-nowrap">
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

          <div className="text-[11px] text-[#667080] flex items-center gap-1.5 px-1">
            <MapPin className="w-3.5 h-3.5 text-[#8f6a3d]" />
            <span>
              Darkmoon Faire alternates monthly between Mulgore (Horde) and Elwynn Forest (Alliance) — setup starts the first Friday of each month and opens Sunday for 7 days.
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
