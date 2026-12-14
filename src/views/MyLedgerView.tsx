import { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  EyeOff,
  FileSpreadsheet,
  Plus,
  Trash2,
  Trophy
} from "lucide-react";
import { DeskHero } from "../components/DeskHero.tsx";
import { DualHousePrice } from "../components/DualHousePrice.tsx";
import { ItemIcon, rarityTextClass } from "../components/ItemIcon.tsx";
import { Money } from "../components/Money.tsx";
import { DESK_ICONS } from "../components/WowIcon.tsx";
import type { BwHouseMeta } from "../domain/history.ts";
import {
  computeNetTradeProfit,
  parseAccountingCsv,
  type LedgerSummary,
  type LedgerTrade,
  type TradeHouse,
  type TradeStrategyTag
} from "../domain/tradeLedger.ts";
import type { HouseKey, LookupItem } from "../domain/types.ts";

interface MyLedgerViewProps {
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
  lookupItems: LookupItem[];
  houseFloors: Map<number, Partial<Record<HouseKey, number>>>;
  bwMetaMap?: Map<number, BwHouseMeta> | null;
  ignoredIds: number[];
  onToggleIgnored: (id: number) => void;
}

function formatAge(ms: number): string {
  const hrs = Math.max(0, (Date.now() - ms) / 3600_000);
  if (hrs < 1) return "<1h";
  if (hrs < 24) return `${Math.round(hrs)}h`;
  return `${(hrs / 24).toFixed(1)}d`;
}

export function MyLedgerView({
  trades,
  summary,
  onAddTrade,
  onMarkSold,
  onDeleteTrade,
  onImportTrades,
  lookupItems,
  houseFloors,
  bwMetaMap,
  ignoredIds,
  onToggleIgnored
}: MyLedgerViewProps) {
  const [formName, setFormName] = useState("");
  const [formQty, setFormQty] = useState("1");
  const [formBuyGold, setFormBuyGold] = useState("");
  const [formHouse, setFormHouse] = useState<TradeHouse>("horde");
  const [showImport, setShowImport] = useState(false);
  const [csvInput, setCsvInput] = useState("");
  const [importMsg, setImportMsg] = useState("");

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
        : "No valid rows found. Paste CSV with headers: itemString/name, quantity, price, time, type."
    );
  };

  const ignoredSet = useMemo(() => new Set(ignoredIds), [ignoredIds]);

  return (
    <div className="space-y-3">
      <DeskHero
        icon={DESK_ICONS.ledger}
        eyebrow="TRADE LEDGER"
        eyebrowRight={`${summary.openCount} Open · ${summary.closedCount} Closed`}
        title="My Ledger"
        description="Log buys and sales to track realized profit, bags capital, and proven winners."
        actions={
          <button
            type="button"
            onClick={() => setShowImport(s => !s)}
            className="fv-btn-ghost h-8 px-3 rounded-[6px] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-[#e5be67]" />
            Import TSM / CSV
          </button>
        }
      >
        <div className="mt-2.5 pt-2.5 border-t border-[rgba(214,177,120,0.10)]">
          <div className="fv-metrics">
            <span className="fv-metric inline-flex items-center gap-1.5">
              <span className="text-[#978a73]">Realized net</span>
              <Money
                value={Math.abs(summary.realizedProfitCopper)}
                size="xs"
                tone={summary.realizedProfitCopper >= 0 ? "positive" : "negative"}
                sign={summary.realizedProfitCopper >= 0 ? "+" : "−"}
              />
              <span className="text-[#6e6354] tabular">
                (7d: <Money value={summary.realizedProfit7dCopper} size="xs" tone="muted" />)
              </span>
            </span>
            <span className="fv-metric inline-flex items-center gap-1.5">
              <span className="text-[#978a73]">In bags</span>
              <Money value={summary.capitalInBagsCopper} size="xs" tone="gold" />
              <span className="text-[#6e6354] tabular">({summary.openCount} open)</span>
            </span>
            <span className="fv-metric inline-flex items-center gap-1.5">
              <span className="text-[#978a73]">Win rate</span>
              <strong className="text-[#f1efe9] font-semibold tabular">
                {summary.winRatePct !== null ? `${summary.winRatePct}%` : "—"}
              </strong>
              {summary.avgRoiPct !== null && (
                <span className="text-[#978a73] tabular">
                  ({summary.avgRoiPct >= 0 ? "+" : ""}{summary.avgRoiPct}% ROI)
                </span>
              )}
            </span>
            <span className="fv-metric inline-flex items-center gap-1.5">
              <span className="text-[#978a73]">Gold / h</span>
              {summary.goldPerHourCopper !== null ? (
                <Money value={summary.goldPerHourCopper} size="xs" tone="gold" />
              ) : (
                <strong className="text-[#6e6354] font-semibold">—</strong>
              )}
            </span>
          </div>
        </div>
      </DeskHero>

      {/* Optional CSV Import Drawer */}
      {showImport && (
        <section className="fv-panel p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[#f1efe9]">Import TSM Accounting or Trade CSV</span>
            <span className="text-[#978a73]">
              Columns: itemString (or name), quantity, price (copper), time, type (buy/sale)
            </span>
          </div>
          <textarea
            rows={4}
            value={csvInput}
            onChange={e => setCsvInput(e.target.value)}
            placeholder={'itemString,itemName,quantity,price,time,type\ni:13452,Elixir of the Mongoose,10,48500,1796580000,buy'}
            className="fv-inset w-full p-2.5 rounded-[6px] text-xs font-mono text-[#f1efe9] placeholder:text-[#6e6354] focus:outline-none"
          />
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-[#7fd693]">{importMsg}</span>
            <button
              type="button"
              onClick={handleCsvImport}
              className="fv-btn-primary h-8 px-3 rounded-[6px] text-xs font-semibold cursor-pointer"
            >
              Import Rows
            </button>
          </div>
        </section>
      )}

      {/* Quick Manual Log Bar (Unified h-8) */}
      <form
        onSubmit={handleQuickAdd}
        className="fv-panel p-3 flex flex-wrap items-center gap-2 text-xs"
      >
        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#978a73] mr-1">
          Log Buy
        </span>
        <input
          type="text"
          value={formName}
          onChange={e => setFormName(e.target.value)}
          placeholder="Item name (e.g. Elixir of the Mongoose)"
          className="fv-inset flex-1 min-w-[200px] h-8 px-2.5 rounded-[6px] text-xs text-[#f1efe9] placeholder:text-[#6e6354] focus:outline-none"
        />
        <input
          type="number"
          min={1}
          value={formQty}
          onChange={e => setFormQty(e.target.value)}
          placeholder="Qty"
          aria-label="Quantity"
          className="fv-inset w-16 h-8 px-2 rounded-[6px] text-xs text-[#f1efe9] tabular focus:outline-none"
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
            className="fv-inset w-20 h-8 px-2 rounded-[6px] text-xs text-[#f1efe9] placeholder:text-[#6e6354] tabular focus:outline-none"
          />
          <span className="text-[#978a73]">g ea</span>
        </div>
        <select
          value={formHouse}
          onChange={e => setFormHouse(e.target.value as TradeHouse)}
          className="fv-inset h-8 px-2.5 rounded-[6px] text-xs font-medium text-[#f1efe9] focus:outline-none"
        >
          <option value="horde" className="bg-[#14100d]">Horde AH</option>
          <option value="bw" className="bg-[#14100d]">Blackwater</option>
          <option value="vendor" className="bg-[#14100d]">Vendor</option>
        </select>
        <button
          type="submit"
          className="fv-btn-primary h-8 px-3 rounded-[6px] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Add to Bags
        </button>
      </form>

      {/* Performance Feedback: Winners vs Slow / Losing */}
      {(summary.topWinners.length > 0 || summary.underperformers.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <section className="fv-panel p-3.5 space-y-2">
            <h3 className="text-xs font-semibold text-[#7fd693] flex items-center gap-1.5">
              <Trophy className="w-3.5 h-3.5" />
              Proven Winners
            </h3>
            {summary.topWinners.length === 0 ? (
              <p className="text-xs text-[#978a73]">Close profitable trades to build your winner list.</p>
            ) : (
              <div className="divide-y divide-[rgba(214,177,120,0.10)] text-xs">
                {summary.topWinners.map(w => (
                  <div key={w.itemId || w.itemName} className="py-1.5 flex items-center justify-between gap-2">
                    <span className={`font-medium truncate ${rarityTextClass(w.quality)}`}>
                      {w.itemName}
                    </span>
                    <span className="inline-flex items-center gap-2.5 shrink-0 tabular">
                      <span className="text-[11px] text-[#978a73]">{w.winRatePct}% win</span>
                      <Money value={w.realizedProfitCopper} size="xs" tone="positive" sign="+" />
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="fv-panel p-3.5 space-y-2">
            <h3 className="text-xs font-semibold text-[#f07a62] flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5" />
              Slow Stock &amp; Losers
            </h3>
            {summary.underperformers.length === 0 ? (
              <p className="text-xs text-[#978a73]">No stale bags (&gt;5d) or losing items flagged.</p>
            ) : (
              <div className="divide-y divide-[rgba(214,177,120,0.10)] text-xs">
                {summary.underperformers.map(u => {
                  const muted = u.itemId > 0 && ignoredSet.has(u.itemId);
                  return (
                    <div key={u.itemId || u.itemName} className="py-1.5 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <span className={`font-medium truncate block ${rarityTextClass(u.quality)}`}>
                          {u.itemName}
                        </span>
                        <span className="text-[11px] text-[#978a73]">
                          {u.status === "stale"
                            ? `Unsold ${u.oldestOpenDays}d`
                            : `Realized loss (${u.losses}L/${u.wins}W)`}
                        </span>
                      </div>
                      {u.itemId > 0 && (
                        <button
                          type="button"
                          onClick={() => onToggleIgnored(u.itemId)}
                          className={`h-7 px-2 rounded-[6px] text-[11px] font-medium border inline-flex items-center gap-1 cursor-pointer shrink-0 ${
                            muted
                              ? "fv-btn-ghost text-[#978a73]"
                              : "bg-[#f07a62]/12 text-[#f07a62] border-[#f07a62]/30"
                          }`}
                        >
                          <EyeOff className="w-3 h-3" />
                          {muted ? "Muted" : "Mute"}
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

      {/* Open Positions */}
      <section className="fv-panel overflow-hidden">
        <div className="px-4 py-2.5 border-b border-[rgba(214,177,120,0.10)] flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#f1efe9]">
            Open Positions ({openTrades.length})
          </h2>
          <span className="text-xs text-[#978a73]">
            Confirm mailbox sale price and click Sold to lock in net profit.
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="fv-table-head text-[11px] font-semibold uppercase tracking-wider text-[#978a73]">
                <th className="py-2.5 pl-4 pr-2">Item</th>
                <th className="py-2.5 px-2 text-right">Bought</th>
                <th className="py-2.5 px-2 text-right">Live Horde / BW</th>
                <th className="py-2.5 px-2 text-right">Est. Profit</th>
                <th className="py-2.5 pl-2 pr-4 text-right">Mark Sold</th>
              </tr>
            </thead>
            <tbody className="text-xs">
              {openTrades.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-xs text-[#978a73]">
                    No open bag positions yet. Log a buy above or import a TSM / CSV log.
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
                    <tr key={t.id} className="fv-row">
                      <td className="py-2 pl-4 pr-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <ItemIcon icon={t.icon} quality={t.quality} size="sm" />
                          <div className="min-w-0">
                            <div className={`font-semibold truncate max-w-[220px] ${rarityTextClass(t.quality)}`}>
                              {t.itemName}
                            </div>
                            <div className="text-[11px] text-[#978a73]">
                              {t.qty}× from {t.buyHouse.toUpperCase()} · {formatAge(t.boughtAtMs)} ago
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-2 px-2 text-right whitespace-nowrap tabular">
                        <Money value={t.buyUnitCopper * t.qty} size="sm" tone="gold" />
                        <div className="text-[10.5px] text-[#978a73]">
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
                      <td className="py-2 px-2 text-right whitespace-nowrap tabular">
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
                      <td className="py-2 pl-2 pr-4 text-right whitespace-nowrap">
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
                            className="fv-inset w-18 h-7 px-2 rounded-[6px] text-xs text-[#f1efe9] tabular text-right focus:outline-none"
                          />
                          <select
                            value={chosenHouse}
                            onChange={e =>
                              setSellHouses(prev => ({
                                ...prev,
                                [t.id]: e.target.value as TradeHouse
                              }))
                            }
                            className="fv-inset h-7 px-1.5 rounded-[6px] text-[11px] font-medium text-[#f1efe9] focus:outline-none"
                          >
                            <option value="horde" className="bg-[#14100d]">H (−5%)</option>
                            <option value="bw" className="bg-[#14100d]">BW (−15%)</option>
                            <option value="vendor" className="bg-[#14100d]">Vend (0%)</option>
                          </select>
                          <button
                            type="button"
                            onClick={() => onMarkSold(t.id, sellCopper, chosenHouse)}
                            className="h-7 px-2.5 rounded-[6px] bg-[#7fd693]/14 text-[#7fd693] border border-[#7fd693]/35 hover:bg-[#7fd693]/22 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            Sold
                          </button>
                          <button
                            type="button"
                            title="Delete entry"
                            onClick={() => onDeleteTrade(t.id)}
                            className="p-1.5 rounded-[5px] text-[#6e6354] hover:text-[#f07a62] cursor-pointer"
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
          <div className="px-4 py-2.5 border-b border-[rgba(214,177,120,0.10)]">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#f1efe9]">
              Closed Sales ({closedTrades.length})
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="fv-table-head text-[11px] font-semibold uppercase tracking-wider text-[#978a73]">
                  <th className="py-2.5 pl-4 pr-2">Item</th>
                  <th className="py-2.5 px-2 text-right">Buy Total</th>
                  <th className="py-2.5 px-2 text-right">Sale Total</th>
                  <th className="py-2.5 px-2 text-right">Realized Net</th>
                  <th className="py-2.5 pl-2 pr-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="text-xs">
                {closedTrades.slice(0, 50).map(t => {
                  const net = t.netProfitCopper ?? 0;
                  const buyTotal = t.buyUnitCopper * t.qty;
                  const sellTotal = (t.sellUnitCopper ?? 0) * t.qty;
                  return (
                    <tr key={t.id} className="fv-row">
                      <td className="py-2 pl-4 pr-2">
                        <div className="flex items-center gap-2">
                          <ItemIcon icon={t.icon} quality={t.quality} size="sm" />
                          <div>
                            <div className={`font-semibold ${rarityTextClass(t.quality)}`}>
                              {t.itemName}
                            </div>
                            <div className="text-[11px] text-[#978a73]">
                              {t.qty}× · {(t.sellHouse ?? "horde").toUpperCase()}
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
                      <td className="py-2 pl-2 pr-4 text-right">
                        <button
                          type="button"
                          title="Remove trade"
                          onClick={() => onDeleteTrade(t.id)}
                          className="p-1.5 rounded-[5px] text-[#6e6354] hover:text-[#f07a62] cursor-pointer"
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
    </div>
  );
}
