import { useMemo, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  EyeOff,
  FileSpreadsheet,
  Plus,
  Search,
  Star,
  Trash2,
  Trophy
} from "lucide-react";
import { DeskHero } from "../components/DeskHero.tsx";
import { DualHousePrice } from "../components/DualHousePrice.tsx";
import { ItemIcon, rarityTextClass } from "../components/ItemIcon.tsx";
import { Money } from "../components/Money.tsx";
import { DESK_ICONS } from "../components/WowIcon.tsx";
import type { ItemHistorySummary } from "../domain/history.ts";
import type { PriceAlertRule } from "../domain/priceAlerts.ts";
import {
  computeNetTradeProfit,
  parseAccountingCsv,
  type LedgerSummary,
  type LedgerTrade,
  type TradeHouse,
  type TradeStrategyTag
} from "../domain/tradeLedger.ts";
import type { HouseKey, LookupItem, VendorCatalog } from "../domain/types.ts";
import { ItemLookupView } from "./ItemLookupView.tsx";
import { WatchlistView } from "./WatchlistView.tsx";

export type LedgerSubTab = "pnl" | "lookup" | "watchlist";

interface MyLedgerViewProps {
  subTab: LedgerSubTab;
  onSubTabChange: (tab: LedgerSubTab) => void;
  trades: LedgerTrade[];
  summary: LedgerSummary;
  onAddTrade: (input: {
    itemId: number;
    itemName: string;
    icon?: string;
    quality?: number;
    strategy?: TradeStrategyTag;
    qty: number;
    buyUnitCopper: number;
    buyHouse?: TradeHouse;
    note?: string;
  }) => void;
  onMarkSold: (tradeId: string, sellUnitCopper: number, sellHouse: TradeHouse) => void;
  onDeleteTrade: (tradeId: string) => void;
  onImportTrades: (trades: LedgerTrade[]) => void;
  // Pass-through props for Item Lookup & Watchlist sub-tabs
  lookupItems: LookupItem[];
  vendors: VendorCatalog | null;
  houseFloors: Map<number, Partial<Record<HouseKey, number>>>;
  historyMap: Map<number, ItemHistorySummary> | null;
  bwHistoryMap?: Map<number, ItemHistorySummary> | null;
  bwMetaMap?: Map<number, import("../domain/history.ts").BwHouseMeta> | null;
  hordeHouseId: number;
  bwHouseId?: number;
  honoredDiscount: boolean;
  lookupQuery: string;
  onLookupQueryChange: (q: string) => void;
  watchlistIds: number[];
  ignoredIds: number[];
  watchlistSet: ReadonlySet<number>;
  priceAlerts: Record<number, PriceAlertRule>;
  onToggleWatchlist: (id: number) => void;
  onToggleIgnored: (id: number) => void;
  onClearIgnored: () => void;
  onSetPriceAlert: (itemId: number, rule: PriceAlertRule | null) => void;
}

function formatAge(ms: number): string {
  const hrs = Math.max(0, (Date.now() - ms) / 3600_000);
  if (hrs < 1) return "<1h";
  if (hrs < 24) return `${Math.round(hrs)}h`;
  return `${(hrs / 24).toFixed(1)}d`;
}

export function MyLedgerView({
  subTab,
  onSubTabChange,
  trades,
  summary,
  onAddTrade,
  onMarkSold,
  onDeleteTrade,
  onImportTrades,
  lookupItems,
  vendors,
  houseFloors,
  historyMap,
  bwHistoryMap,
  bwMetaMap,
  hordeHouseId,
  bwHouseId = 116,
  honoredDiscount,
  lookupQuery,
  onLookupQueryChange,
  watchlistIds,
  ignoredIds,
  watchlistSet,
  priceAlerts,
  onToggleWatchlist,
  onToggleIgnored,
  onClearIgnored,
  onSetPriceAlert
}: MyLedgerViewProps) {
  // Quick manual log form
  const [formName, setFormName] = useState("");
  const [formQty, setFormQty] = useState("1");
  const [formBuyGold, setFormBuyGold] = useState("");
  const [formHouse, setFormHouse] = useState<TradeHouse>("horde");
  const [showImport, setShowImport] = useState(false);
  const [csvInput, setCsvInput] = useState("");
  const [importMsg, setImportMsg] = useState("");

  // Per-open-row inline sell price drafts (in gold)
  const [sellDrafts, setSellDrafts] = useState<Record<string, string>>({});
  const [sellHouses, setSellHouses] = useState<Record<string, TradeHouse>>({});

  const itemMetaById = useMemo(() => {
    const map = new Map<number, { name: string; icon: string; quality: number }>();
    for (const item of lookupItems) {
      if (!map.has(item.id)) {
        map.set(item.id, { name: item.name, icon: item.icon, quality: item.quality });
      }
    }
    return map;
  }, [lookupItems]);

  const itemByLowerName = useMemo(() => {
    const map = new Map<string, LookupItem>();
    for (const item of lookupItems) {
      if (!item.bkey && !item.sfx) {
        const key = item.name.toLowerCase();
        if (!map.has(key)) map.set(key, item);
      }
    }
    return map;
  }, [lookupItems]);

  const openTrades = useMemo(() => trades.filter(t => t.soldAtMs === null), [trades]);
  const closedTrades = useMemo(() => trades.filter(t => t.soldAtMs !== null), [trades]);

  const handleQuickAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = formName.trim();
    const goldVal = Number(formBuyGold);
    const qty = Math.max(1, Math.round(Number(formQty) || 1));
    if (!clean || !Number.isFinite(goldVal) || goldVal <= 0) return;

    const match = itemByLowerName.get(clean.toLowerCase());
    onAddTrade({
      itemId: match?.id ?? 0,
      itemName: match?.name ?? clean,
      icon: match?.icon ?? "",
      quality: match?.quality ?? 1,
      strategy: formHouse === "bw" ? "bw-arb" : formHouse === "vendor" ? "vendor" : "other",
      qty,
      buyUnitCopper: Math.round(goldVal * 10_000),
      buyHouse: formHouse
    });
    setFormName("");
    setFormQty("1");
    setFormBuyGold("");
  };

  const handleCsvImport = () => {
    const { imported, skipped } = parseAccountingCsv(csvInput, itemMetaById);
    if (imported.length > 0) {
      onImportTrades(imported);
      setCsvInput("");
      setShowImport(false);
    }
    setImportMsg(
      imported.length > 0
        ? `Imported ${imported.length} trades${skipped ? ` (${skipped} skipped)` : ""}.`
        : "No valid rows found. Paste CSV with headers like itemString/name,qty,price,time,type."
    );
  };

  const ignoredSet = useMemo(() => new Set(ignoredIds), [ignoredIds]);

  return (
    <div className="space-y-4">
      {/* Sub-Tab Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1 p-1 rounded-[9px] bg-[#0e131b] border border-[rgba(168,186,206,0.14)]">
          <button
            type="button"
            onClick={() => onSubTabChange("pnl")}
            className={`px-3 py-1.5 rounded-[7px] text-[12px] font-bold inline-flex items-center gap-1.5 cursor-pointer ${
              subTab === "pnl"
                ? "bg-[#f3c95f]/16 text-[#ffdf8e] border border-[#f3c95f]/35"
                : "text-[#909aa8] hover:text-[#f1efe9] border border-transparent"
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            Profit &amp; Bags
            {summary.openCount > 0 && (
              <span className="px-1.5 py-[1px] rounded-full text-[10px] bg-[#8fd494]/18 text-[#9ee0ad] tabular">
                {summary.openCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => onSubTabChange("lookup")}
            className={`px-3 py-1.5 rounded-[7px] text-[12px] font-bold inline-flex items-center gap-1.5 cursor-pointer ${
              subTab === "lookup"
                ? "bg-[#f3c95f]/16 text-[#ffdf8e] border border-[#f3c95f]/35"
                : "text-[#909aa8] hover:text-[#f1efe9] border border-transparent"
            }`}
          >
            <Search className="w-3.5 h-3.5" />
            Item Lookup
          </button>

          <button
            type="button"
            onClick={() => onSubTabChange("watchlist")}
            className={`px-3 py-1.5 rounded-[7px] text-[12px] font-bold inline-flex items-center gap-1.5 cursor-pointer ${
              subTab === "watchlist"
                ? "bg-[#f3c95f]/16 text-[#ffdf8e] border border-[#f3c95f]/35"
                : "text-[#909aa8] hover:text-[#f1efe9] border border-transparent"
            }`}
          >
            <Star className="w-3.5 h-3.5" />
            Watchlist &amp; Alerts
            {watchlistIds.length > 0 && (
              <span className="px-1.5 py-[1px] rounded-full text-[10px] bg-[#f3c95f]/18 text-[#ffdf8e] tabular">
                {watchlistIds.length}
              </span>
            )}
          </button>
        </div>
      </div>

      {subTab === "lookup" ? (
        <ItemLookupView
          items={lookupItems}
          vendors={vendors}
          houseFloors={houseFloors}
          historyMap={historyMap ?? undefined}
          bwHistoryMap={bwHistoryMap ?? undefined}
          bwMetaMap={bwMetaMap ?? undefined}
          hordeHouseId={hordeHouseId}
          bwHouseId={bwHouseId}
          honoredDiscount={honoredDiscount}
          query={lookupQuery}
          onQueryChange={onLookupQueryChange}
          watchlistSet={watchlistSet}
          onToggleWatchlist={onToggleWatchlist}
        />
      ) : subTab === "watchlist" ? (
        <WatchlistView
          lookupItems={lookupItems}
          vendors={vendors}
          honoredDiscount={honoredDiscount}
          watchlistIds={watchlistIds}
          ignoredIds={ignoredIds}
          priceAlerts={priceAlerts}
          onToggleWatchlist={onToggleWatchlist}
          onToggleIgnored={onToggleIgnored}
          onClearIgnored={onClearIgnored}
          onSetPriceAlert={onSetPriceAlert}
        />
      ) : (
        <>
          <DeskHero
            icon={DESK_ICONS.ledger}
            eyebrow="Real Gold / Hour & Feedback Loop"
            eyebrowRight={`${summary.openCount} Open · ${summary.closedCount} Closed`}
            title="My Profit & Bags Ledger"
            description="Track what you actually bought and sold. Proven winners get automatically prioritized in Run This Session; dead stock and losers can be muted in 1 click."
            accentRgba="rgba(143,212,148,0.12)"
            actions={
              <button
                type="button"
                onClick={() => setShowImport(s => !s)}
                className="fv-btn-ghost px-3 py-1.5 rounded-[7px] text-[11.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-[#f3c95f]" />
                Import TSM / CSV
              </button>
            }
          >
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 mt-3.5">
              <div className="fv-kpi px-3.5 py-2.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#848e9c]">
                  Realized Net Profit
                </div>
                <div className="mt-1">
                  <Money
                    value={Math.abs(summary.realizedProfitCopper)}
                    size="lg"
                    tone={summary.realizedProfitCopper >= 0 ? "positive" : "negative"}
                    sign={summary.realizedProfitCopper >= 0 ? "+" : "−"}
                  />
                </div>
                <div className="text-[11px] text-[#848e9c] mt-0.5 tabular">
                  7d: <Money value={summary.realizedProfit7dCopper} size="xs" tone="muted" />
                </div>
              </div>

              <div className="fv-kpi px-3.5 py-2.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#848e9c]">
                  Capital In Bags
                </div>
                <div className="mt-1">
                  <Money value={summary.capitalInBagsCopper} size="lg" tone="gold" />
                </div>
                <div className="text-[11px] text-[#848e9c] mt-0.5 tabular">
                  across {summary.openCount} open {summary.openCount === 1 ? "position" : "positions"}
                </div>
              </div>

              <div className="fv-kpi px-3.5 py-2.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#848e9c]">
                  Win Rate &amp; Avg ROI
                </div>
                <div className="text-[18px] font-bold text-[#f1efe9] leading-tight mt-1 tabular">
                  {summary.winRatePct !== null ? `${summary.winRatePct}%` : "—"}
                </div>
                <div className="text-[11px] text-[#848e9c] mt-0.5 tabular">
                  {summary.avgRoiPct !== null ? `${summary.avgRoiPct >= 0 ? "+" : ""}${summary.avgRoiPct}% realized ROI` : "Log your first sale"}
                </div>
              </div>

              <div className="fv-kpi px-3.5 py-2.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#848e9c]">
                  Est. Gold / AH Hour
                </div>
                <div className="mt-1">
                  {summary.goldPerHourCopper !== null ? (
                    <Money value={summary.goldPerHourCopper} size="lg" tone="gold" />
                  ) : (
                    <span className="text-[18px] font-bold text-[#667080]">—</span>
                  )}
                </div>
                <div className="text-[11px] text-[#848e9c] mt-0.5">
                  based on closed sessions
                </div>
              </div>
            </div>
          </DeskHero>

          {/* Optional CSV Import Drawer */}
          {showImport && (
            <section className="fv-panel p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="text-[12.5px] font-bold text-[#f1efe9]">
                  Paste TSM Accounting or Custom Trade CSV
                </div>
                <span className="text-[11px] text-[#848e9c]">
                  Columns: itemString (or name), quantity, price (copper), time, type (buy/sale)
                </span>
              </div>
              <textarea
                rows={4}
                value={csvInput}
                onChange={e => setCsvInput(e.target.value)}
                placeholder={'itemString,itemName,quantity,price,time,type\ni:13452,Elixir of the Mongoose,10,48500,1796580000,buy'}
                className="fv-input w-full p-2.5 rounded-[7px] text-[11.5px] font-mono"
              />
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-[#9ee0ad]">{importMsg}</span>
                <button
                  type="button"
                  onClick={handleCsvImport}
                  className="fv-btn-gold px-3 py-1.5 rounded-[7px] text-[11.5px] font-semibold cursor-pointer"
                >
                  Import Rows
                </button>
              </div>
            </section>
          )}

          {/* Quick Manual Log Bar */}
          <form
            onSubmit={handleQuickAdd}
            className="fv-panel p-3.5 flex flex-wrap items-center gap-2 text-[12px]"
          >
            <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#909aa8] mr-1">
              Quick Log Buy:
            </span>
            <input
              type="text"
              value={formName}
              onChange={e => setFormName(e.target.value)}
              placeholder="Item name (e.g. Elixir of the Mongoose)"
              className="fv-input flex-1 min-w-[200px] px-2.5 py-1.5 rounded-[7px] text-[12px]"
            />
            <input
              type="number"
              min={1}
              value={formQty}
              onChange={e => setFormQty(e.target.value)}
              placeholder="Qty"
              aria-label="Quantity"
              className="fv-input w-[64px] px-2 py-1.5 rounded-[7px] text-[12px] tabular"
            />
            <div className="inline-flex items-center gap-1">
              <input
                type="number"
                min={0.01}
                step="0.01"
                value={formBuyGold}
                onChange={e => setFormBuyGold(e.target.value)}
                placeholder="Unit g"
                aria-label="Unit buy price in gold"
                className="fv-input w-[84px] px-2 py-1.5 rounded-[7px] text-[12px] tabular"
              />
              <span className="text-[11px] text-[#848e9c]">g ea</span>
            </div>
            <select
              value={formHouse}
              onChange={e => setFormHouse(e.target.value as TradeHouse)}
              className="fv-input px-2 py-1.5 rounded-[7px] text-[11.5px] font-semibold"
            >
              <option value="horde">Horde AH</option>
              <option value="bw">Blackwater</option>
              <option value="vendor">Vendor</option>
            </select>
            <button
              type="submit"
              className="fv-btn-gold px-3 py-1.5 rounded-[7px] text-[11.5px] font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add to Bags
            </button>
          </form>

          {/* Performance Feedback Loop: Top Gold Printers vs Dead / Losing Items */}
          {(summary.topWinners.length > 0 || summary.underperformers.length > 0) && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
              <section className="fv-panel p-3.5 space-y-2">
                <h3 className="text-[12.5px] font-bold text-[#9ee0ad] flex items-center gap-1.5">
                  <Trophy className="w-3.5 h-3.5" />
                  Proven Gold Printers (Boosted in Run Session)
                </h3>
                {summary.topWinners.length === 0 ? (
                  <p className="text-[11.5px] text-[#848e9c]">
                    Close profitable trades to build your proven-winner list.
                  </p>
                ) : (
                  <div className="divide-y divide-[rgba(168,186,206,0.08)] text-[11.5px]">
                    {summary.topWinners.map(w => (
                      <div key={w.itemId || w.itemName} className="py-1.5 flex items-center justify-between gap-2">
                        <span className={`font-semibold truncate ${rarityTextClass(w.quality)}`}>
                          {w.itemName}
                        </span>
                        <span className="inline-flex items-center gap-2.5 shrink-0 tabular">
                          <span className="text-[10.5px] text-[#848e9c]">{w.winRatePct}% win</span>
                          <Money value={w.realizedProfitCopper} size="xs" tone="positive" sign="+" />
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="fv-panel p-3.5 space-y-2">
                <h3 className="text-[12.5px] font-bold text-[#f6a595] flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  Slow Stock &amp; Losers (Mute to Stop Buying)
                </h3>
                {summary.underperformers.length === 0 ? (
                  <p className="text-[11.5px] text-[#848e9c]">
                    No stale bags (&gt;5d) or losing items flagged right now.
                  </p>
                ) : (
                  <div className="divide-y divide-[rgba(168,186,206,0.08)] text-[11.5px]">
                    {summary.underperformers.map(u => {
                      const muted = u.itemId > 0 && ignoredSet.has(u.itemId);
                      return (
                        <div key={u.itemId || u.itemName} className="py-1.5 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <span className={`font-semibold truncate block ${rarityTextClass(u.quality)}`}>
                              {u.itemName}
                            </span>
                            <span className="text-[10.5px] text-[#848e9c]">
                              {u.status === "stale"
                                ? `Sitting unsold ${u.oldestOpenDays}d`
                                : `Realized loss (${u.losses}L/${u.wins}W)`}
                            </span>
                          </div>
                          {u.itemId > 0 && (
                            <button
                              type="button"
                              onClick={() => onToggleIgnored(u.itemId)}
                              className={`px-2 py-0.5 rounded-[5px] text-[10.5px] font-semibold border inline-flex items-center gap-1 cursor-pointer shrink-0 ${
                                muted
                                  ? "bg-[#1a202b] text-[#909aa8] border-[rgba(168,186,206,0.2)]"
                                  : "bg-[#f07a62]/14 text-[#f6a595] border-[#f07a62]/35"
                              }`}
                            >
                              <EyeOff className="w-3 h-3" />
                              {muted ? "Muted" : "Mute in Queue"}
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* Open Positions (In Bags / Posted) */}
          <section className="fv-panel overflow-hidden">
            <div className="px-4 py-3 border-b border-[rgba(168,186,206,0.12)]">
              <h2 className="text-[13px] font-bold text-[#f1efe9]">
                In Bags / Posted on AH ({openTrades.length})
              </h2>
              <p className="text-[11px] text-[#848e9c]">
                When an auction sells in your mailbox, confirm the sale price and click <strong>Sold</strong> to lock in real net profit.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="fv-table-head">
                  <tr>
                    <th className="py-2.5 pl-3.5 pr-2">Item</th>
                    <th className="py-2.5 px-2 text-right">Bought</th>
                    <th className="py-2.5 px-2 text-right">Live Horde / BW</th>
                    <th className="py-2.5 px-2 text-right">Est. Profit Now</th>
                    <th className="py-2.5 pl-2 pr-3.5 text-right">Mark Sold</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[rgba(168,186,206,0.08)] text-[12px]">
                  {openTrades.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-[#848e9c]">
                        No open bag positions yet. Click <strong>Log Buy</strong> on any play in <strong>Run Session</strong> or add a buy above.
                      </td>
                    </tr>
                  ) : (
                    openTrades.map(t => {
                      const floors = t.itemId > 0 ? houseFloors.get(t.itemId) : undefined;
                      const hordeLive = floors?.horde ?? null;
                      const bwLive = floors?.neutral ?? null;
                      const chosenHouse = sellHouses[t.id] ?? "horde";
                      const defaultGold =
                        hordeLive && hordeLive > 0
                          ? (hordeLive / 10_000).toFixed(2)
                          : ((t.buyUnitCopper * 1.25) / 10_000).toFixed(2);
                      const draftVal = sellDrafts[t.id] ?? defaultGold;
                      const sellCopper = Math.max(0, Math.round((Number(draftVal) || 0) * 10_000));
                      const estNowProfit =
                        sellCopper > 0
                          ? computeNetTradeProfit(t.qty, t.buyUnitCopper, sellCopper, chosenHouse)
                          : null;

                      return (
                        <tr key={t.id} className="hover:bg-[#121721]">
                          <td className="py-2.5 pl-3.5 pr-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <ItemIcon icon={t.icon} quality={t.quality} size="sm" />
                              <div className="min-w-0">
                                <div className={`font-semibold truncate max-w-[220px] ${rarityTextClass(t.quality)}`}>
                                  {t.itemName}
                                </div>
                                <div className="text-[10.5px] text-[#788290]">
                                  {t.qty}× from {t.buyHouse.toUpperCase()} · {formatAge(t.boughtAtMs)} ago
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="py-2.5 px-2 text-right whitespace-nowrap tabular">
                            <Money value={t.buyUnitCopper * t.qty} size="sm" tone="gold" />
                            <div className="text-[10px] text-[#788290]">
                              <Money value={t.buyUnitCopper} size="xs" tone="muted" /> ea
                            </div>
                          </td>
                          <td className="py-2 px-2 text-right whitespace-nowrap">
                            <DualHousePrice
                              hordeFloor={hordeLive}
                              bwFloor={bwLive}
                              bwMeta={t.itemId > 0 ? bwMetaMap?.get(t.itemId) ?? null : null}
                              mode="sell"
                            />
                          </td>
                          <td className="py-2.5 px-2 text-right whitespace-nowrap tabular">
                            {estNowProfit !== null ? (
                              <Money
                                value={Math.abs(estNowProfit)}
                                size="sm"
                                tone={estNowProfit >= 0 ? "positive" : "negative"}
                                sign={estNowProfit >= 0 ? "+" : "−"}
                              />
                            ) : (
                              "—"
                            )}
                          </td>
                          <td className="py-2.5 pl-2 pr-3.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                value={draftVal}
                                onChange={e =>
                                  setSellDrafts(prev => ({ ...prev, [t.id]: e.target.value }))
                                }
                                aria-label={`Sale price per unit in gold for ${t.itemName}`}
                                className="fv-input w-[72px] px-1.5 py-1 rounded-[5px] text-[11px] tabular text-right"
                              />
                              <select
                                value={chosenHouse}
                                onChange={e =>
                                  setSellHouses(prev => ({
                                    ...prev,
                                    [t.id]: e.target.value as TradeHouse
                                  }))
                                }
                                className="fv-input px-1.5 py-1 rounded-[5px] text-[10.5px] font-semibold"
                              >
                                <option value="horde">H (−5%)</option>
                                <option value="bw">BW (−15%)</option>
                                <option value="vendor">Vend (0%)</option>
                              </select>
                              <button
                                type="button"
                                onClick={() => onMarkSold(t.id, sellCopper, chosenHouse)}
                                className="px-2 py-1 rounded-[5px] bg-[#8fd494]/16 text-[#9ee0ad] border border-[#8fd494]/40 hover:bg-[#8fd494]/25 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <CheckCircle2 className="w-3 h-3" />
                                Sold
                              </button>
                              <button
                                type="button"
                                title="Delete entry"
                                onClick={() => onDeleteTrade(t.id)}
                                className="p-1 rounded-[5px] text-[#667080] hover:text-[#f07a62] cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* Closed Trades History */}
          {closedTrades.length > 0 && (
            <section className="fv-panel overflow-hidden">
              <div className="px-4 py-3 border-b border-[rgba(168,186,206,0.12)]">
                <h2 className="text-[13px] font-bold text-[#f1efe9]">
                  Closed Sales History ({closedTrades.length})
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="fv-table-head">
                    <tr>
                      <th className="py-2.5 pl-3.5 pr-2">Item</th>
                      <th className="py-2.5 px-2 text-right">Buy Total</th>
                      <th className="py-2.5 px-2 text-right">Sale Total</th>
                      <th className="py-2.5 px-2 text-right">Realized Net</th>
                      <th className="py-2.5 pl-2 pr-3.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[rgba(168,186,206,0.08)] text-[12px]">
                    {closedTrades.slice(0, 50).map(t => {
                      const net = t.netProfitCopper ?? 0;
                      const buyTotal = t.buyUnitCopper * t.qty;
                      const sellTotal = (t.sellUnitCopper ?? 0) * t.qty;
                      return (
                        <tr key={t.id} className="hover:bg-[#121721]">
                          <td className="py-2 pl-3.5 pr-2">
                            <div className="flex items-center gap-2">
                              <ItemIcon icon={t.icon} quality={t.quality} size="sm" />
                              <div>
                                <div className={`font-semibold ${rarityTextClass(t.quality)}`}>
                                  {t.itemName}
                                </div>
                                <div className="text-[10.5px] text-[#788290]">
                                  {t.qty}× · sold on {(t.sellHouse ?? "horde").toUpperCase()}
                                  {t.soldAtMs ? ` · ${formatAge(t.soldAtMs)} ago` : ""}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="py-2 px-2 text-right tabular">
                            <Money value={buyTotal} size="sm" tone="muted" />
                          </td>
                          <td className="py-2 px-2 text-right tabular">
                            <Money value={sellTotal} size="sm" tone="gold" />
                          </td>
                          <td className="py-2 px-2 text-right tabular">
                            <Money
                              value={Math.abs(net)}
                              size="sm"
                              tone={net >= 0 ? "positive" : "negative"}
                              sign={net >= 0 ? "+" : "−"}
                            />
                          </td>
                          <td className="py-2 pl-2 pr-3.5 text-right">
                            <button
                              type="button"
                              title="Remove trade"
                              onClick={() => onDeleteTrade(t.id)}
                              className="p-1 rounded-[5px] text-[#667080] hover:text-[#f07a62] cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
