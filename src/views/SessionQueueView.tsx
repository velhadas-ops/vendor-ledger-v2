import { Fragment, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronRight,
  Coins,
  EyeOff,
  PlusCircle,
  ShieldCheck,
  Upload,
  Zap
} from "lucide-react";
import { CopyButton } from "../components/CopyButton.tsx";
import { DeskHero } from "../components/DeskHero.tsx";
import { DualHousePrice } from "../components/DualHousePrice.tsx";
import { ItemIcon, rarityTextClass } from "../components/ItemIcon.tsx";
import { Money } from "../components/Money.tsx";
import { PriceHistoryChart } from "../components/PriceHistoryChart.tsx";
import { DESK_ICONS } from "../components/WowIcon.tsx";
import { CRAFTING_PROFESSIONS } from "../domain/crafting.ts";
import type { BwHouseMeta, ItemHistorySummary } from "../domain/history.ts";
import type { SessionPlay, SessionQueueResult } from "../domain/sessionQueue.ts";
import type { LedgerSummary, TradeHouse, TradeStrategyTag } from "../domain/tradeLedger.ts";
import type { CraftingProfession } from "../domain/types.ts";

interface SessionQueueViewProps {
  queue: SessionQueueResult;
  ledgerSummary: LedgerSummary;
  historyMap: Map<number, ItemHistorySummary> | null;
  bwHistoryMap?: Map<number, ItemHistorySummary> | null;
  bwMetaMap?: Map<number, BwHouseMeta> | null;
  hordeHouseId: number;
  bwHouseId?: number;
  budgetGold: string;
  onBudgetGoldChange: (val: string) => void;
  useBlackwater: boolean;
  onToggleBlackwater: () => void;
  myProfessions: Partial<Record<CraftingProfession, number>>;
  onSetProfessionSkill: (prof: CraftingProfession, skill: number | null) => void;
  isLocalLiveScan: boolean;
  includeHourlySnipes: boolean;
  onToggleHourlySnipes: () => void;
  localStatus: string;
  onLoadAuctionatorFile: (file: File) => Promise<{ ok: boolean; count?: number; error?: string }>;
  onLogBuy: (input: {
    itemId: number;
    itemName: string;
    icon: string;
    quality: number;
    strategy: TradeStrategyTag;
    qty: number;
    buyUnitCopper: number;
    buyHouse: TradeHouse;
  }) => void;
  onToggleIgnore: (id: number) => void;
  onOpenLedger: () => void;
  loading: boolean;
}

const STRATEGY_PILL: Record<TradeStrategyTag, string> = {
  craft: "bg-[#c67df7]/12 text-[#dcb2fb] border-[#c67df7]/30",
  "bw-arb": "bg-[#e0ad4a]/12 text-[#ebc77b] border-[#e0ad4a]/30",
  vendor: "bg-[#8fd494]/12 text-[#9ee0ad] border-[#8fd494]/30",
  dip: "bg-[#72b5e8]/12 text-[#9fd0f5] border-[#72b5e8]/30",
  dmf: "bg-[#e393c7]/12 text-[#f0b4db] border-[#e393c7]/30",
  snipe: "bg-[#f07a62]/12 text-[#f6a595] border-[#f07a62]/30",
  other: "bg-[#1a202b] text-[#9aa5b4] border-[rgba(168,186,206,0.2)]"
};

const QUICK_PROFS: { id: CraftingProfession; label: string }[] = [
  { id: "alchemy", label: "Alch" },
  { id: "enchanting", label: "Ench" },
  { id: "engineering", label: "Eng" },
  { id: "tailoring", label: "Tailor" },
  { id: "blacksmithing", label: "BS" },
  { id: "leatherworking", label: "LW" },
  { id: "cooking", label: "Cook" },
  { id: "first-aid", label: "FA" },
  { id: "mining", label: "Smelt" }
];

const BUDGET_PRESETS = ["50", "150", "300", "600", "1200"];

export function SessionQueueView({
  queue,
  ledgerSummary,
  historyMap,
  bwHistoryMap,
  bwMetaMap,
  hordeHouseId,
  bwHouseId = 116,
  budgetGold,
  onBudgetGoldChange,
  useBlackwater,
  onToggleBlackwater,
  myProfessions,
  onSetProfessionSkill,
  isLocalLiveScan,
  includeHourlySnipes,
  onToggleHourlySnipes,
  localStatus,
  onLoadAuctionatorFile,
  onLogBuy,
  onToggleIgnore,
  onOpenLedger,
  loading
}: SessionQueueViewProps) {
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [loggedKeys, setLoggedKeys] = useState<Record<string, boolean>>({});
  const [uploadMsg, setUploadMsg] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadMsg("Parsing Auctionator.lua…");
    const res = await onLoadAuctionatorFile(file);
    setUploadMsg(
      res.ok
        ? `Live scan active (${res.count?.toLocaleString()} prices)`
        : res.error || "Failed to parse file"
    );
    e.target.value = "";
  };

  const handleLogBuy = (play: SessionPlay) => {
    onLogBuy({
      itemId: play.itemId,
      itemName: play.name,
      icon: play.icon,
      quality: play.quality,
      strategy: play.strategy,
      qty: play.qty,
      buyUnitCopper: play.unitCost,
      buyHouse: play.buyHouse
    });
    setLoggedKeys(prev => ({ ...prev, [play.key]: true }));
  };

  const profCount = Object.keys(myProfessions).length;

  return (
    <div className="space-y-4">
      <DeskHero
        icon={DESK_ICONS.session}
        eyebrow="15-Minute Gold Execution Queue"
        eyebrowRight={isLocalLiveScan ? "Live Auctionator Scan Active" : "Durable 60m+ Edges Only"}
        title="Run This Session"
        description="Stop tab-hopping across thousands of rows. Set your working gold, professions, and Blackwater access — then paste one combined Auctionator shopping list into WoW and execute."
        accentRgba="rgba(243,201,95,0.14)"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {queue.hordeShoppingList && (
              <CopyButton
                text={queue.hordeShoppingList}
                label="Copy Horde Shopping List"
                size="sm"
              />
            )}
            {queue.bwShoppingList && (
              <CopyButton
                text={queue.bwShoppingList}
                label="Copy BW List"
                size="sm"
              />
            )}
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              title="Drop your WoW SavedVariables/Auctionator.lua to unlock live 10-second snipe prices directly in your browser"
              className="fv-btn-ghost px-2.5 py-1.5 rounded-[7px] text-[11.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5 text-[#f3c95f]" />
              Load Auctionator.lua
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".lua"
              onChange={handleFile}
              className="hidden"
            />
          </div>
        }
      >
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 mt-3.5">
          <div className="fv-kpi px-3.5 py-2.5">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#848e9c]">
              Session Capital
            </div>
            <div className="mt-1">
              <Money value={queue.allocatedCostCopper} size="lg" tone="gold" />
            </div>
            <div className="text-[11px] text-[#848e9c] mt-0.5 tabular">
              of {budgetGold || "250"}g budget across {queue.plays.length} plays
            </div>
          </div>

          <div className="fv-kpi px-3.5 py-2.5">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#848e9c]">
              Est. Session Profit
            </div>
            <div className="mt-1">
              <Money value={queue.expectedNetProfitCopper} size="lg" tone="positive" sign="+" />
            </div>
            <div className="text-[11px] text-[#9ee0ad] mt-0.5 tabular">
              +{queue.expectedRoiPct}% net ROI (after AH cuts)
            </div>
          </div>

          <div className="fv-kpi px-3.5 py-2.5">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#848e9c]">
              Data Edge Mode
            </div>
            <div className="text-[16px] font-bold text-[#f1efe9] leading-tight mt-1 flex items-center gap-1.5">
              {isLocalLiveScan ? (
                <>
                  <Zap className="w-4 h-4 text-[#8fd494]" />
                  <span className="text-[#9ee0ad]">Live Local Scan</span>
                </>
              ) : (
                <>
                  <ShieldCheck className="w-4 h-4 text-[#f3c95f]" />
                  <span>Lag-Safe Edges</span>
                </>
              )}
            </div>
            <div className="text-[11px] text-[#848e9c] mt-0.5 truncate" title={uploadMsg || localStatus}>
              {uploadMsg ||
                (isLocalLiveScan
                  ? "Using your fresh Auctionator.lua"
                  : `${queue.skippedLiveOnlyCount} fragile hourly snipes filtered out`)}
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenLedger}
            className="fv-kpi px-3.5 py-2.5 text-left hover:border-[#f3c95f]/40 transition-colors cursor-pointer"
          >
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#848e9c]">
              My Realized Profit
            </div>
            <div className="mt-1">
              {ledgerSummary.closedCount > 0 ? (
                <Money
                  value={Math.abs(ledgerSummary.realizedProfitCopper)}
                  size="lg"
                  tone={ledgerSummary.realizedProfitCopper >= 0 ? "positive" : "negative"}
                  sign={ledgerSummary.realizedProfitCopper >= 0 ? "+" : "−"}
                />
              ) : (
                <span className="text-[15px] font-bold text-[#c5cbd6]">No trades logged</span>
              )}
            </div>
            <div className="text-[11px] text-[#848e9c] mt-0.5 tabular">
              {ledgerSummary.openCount} in bags · click to open My Ledger
            </div>
          </button>
        </div>
      </DeskHero>

      {/* Compact Session Setup Bar */}
      <section className="fv-panel p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Gold Budget */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#909aa8]">
              <Coins className="w-3.5 h-3.5 text-[#f3c95f]" />
              Budget
            </span>
            <div className="inline-flex items-center gap-1">
              <input
                type="number"
                min={10}
                max={50000}
                step={25}
                value={budgetGold}
                onChange={e => onBudgetGoldChange(e.target.value)}
                aria-label="Session gold budget"
                className="fv-input w-[78px] px-2 py-1 rounded-[6px] text-[12px] font-bold tabular text-[#ffdf8e]"
              />
              <span className="text-[11px] text-[#848e9c] font-semibold">g</span>
            </div>
            <div className="inline-flex items-center gap-1">
              {BUDGET_PRESETS.map(p => (
                <button
                  key={p}
                  type="button"
                  onClick={() => onBudgetGoldChange(p)}
                  className={`px-2 py-0.5 rounded-[5px] text-[11px] font-semibold tabular cursor-pointer border ${
                    budgetGold === p
                      ? "bg-[#f3c95f]/16 text-[#ffdf8e] border-[#f3c95f]/40"
                      : "bg-[#0d1118] text-[#848e9c] border-[rgba(168,186,206,0.14)] hover:text-[#f1efe9]"
                  }`}
                >
                  {p}g
                </button>
              ))}
            </div>
          </div>

          {/* Toggles: Blackwater + Include hourly snipes */}
          <div className="flex flex-wrap items-center gap-2 text-[11.5px]">
            <button
              type="button"
              onClick={onToggleBlackwater}
              className={`px-2.5 py-1 rounded-[6px] font-semibold border cursor-pointer transition-colors ${
                useBlackwater
                  ? "bg-[#e0ad4a]/14 text-[#f0c96d] border-[#e0ad4a]/35"
                  : "bg-[#0d1118] text-[#788290] border-[rgba(168,186,206,0.14)]"
              }`}
            >
              {useBlackwater ? "✓ Blackwater (BW) On" : "Blackwater (BW) Off"}
            </button>

            {!isLocalLiveScan && (
              <button
                type="button"
                onClick={onToggleHourlySnipes}
                title="Hourly web snapshots can be 15–55m old. Turn on only if you want to check fast BoE/vendor snipes anyway."
                className={`px-2.5 py-1 rounded-[6px] font-semibold border cursor-pointer transition-colors ${
                  includeHourlySnipes
                    ? "bg-[#f07a62]/14 text-[#f6a595] border-[#f07a62]/35"
                    : "bg-[#0d1118] text-[#788290] border-[rgba(168,186,206,0.14)] hover:text-[#c5cbd6]"
                }`}
              >
                {includeHourlySnipes ? "⚠ Hourly Snipes Included" : "Fast Snipes: Live Scan Only"}
              </button>
            )}
          </div>
        </div>

        {/* Inline Profession Selector */}
        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-[rgba(168,186,206,0.1)]">
          <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#848e9c] mr-1">
            My Professions ({profCount === 0 ? "All" : profCount}):
          </span>
          {QUICK_PROFS.map(p => {
            const active = Boolean(myProfessions[p.id]);
            return (
              <button
                key={p.id}
                type="button"
                title={CRAFTING_PROFESSIONS[p.id]}
                onClick={() => onSetProfessionSkill(p.id, active ? null : 300)}
                className={`px-2 py-0.5 rounded-[5px] text-[11px] font-semibold border cursor-pointer transition-colors ${
                  active
                    ? "bg-[#c67df7]/18 text-[#e4c2ff] border-[#c67df7]/40"
                    : "bg-[#0d1118] text-[#848e9c] border-[rgba(168,186,206,0.12)] hover:text-[#f1efe9]"
                }`}
              >
                {active ? `✓ ${p.label}` : p.label}
              </button>
            );
          })}
          {profCount === 0 && (
            <span className="text-[10.5px] text-[#667080] ml-1">
              Click yours to restrict crafts to recipes you can make right now.
            </span>
          )}
        </div>
      </section>

      {/* Optional NPC Vendor Quick-Stop Strip */}
      {queue.vendorBuyList.length > 0 && (
        <div className="px-3.5 py-2.5 rounded-[9px] bg-[#10161e] border border-[rgba(143,212,148,0.22)] flex flex-wrap items-center gap-2 text-[11.5px]">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#9ee0ad] shrink-0">
            Vendor Stops:
          </span>
          {queue.vendorBuyList.slice(0, 6).map(v => (
            <span
              key={v.name}
              className="px-2 py-0.5 rounded-[5px] bg-[#0b0f15] border border-[rgba(168,186,206,0.12)] text-[#d5dce6] tabular"
            >
              <strong className="text-[#ffdf8e]">{v.qty}×</strong> {v.name}
            </span>
          ))}
        </div>
      )}

      {/* Top 12 Executable Plays Table */}
      <section className="fv-panel overflow-hidden">
        <div className="px-4 py-3 border-b border-[rgba(168,186,206,0.12)] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[13.5px] font-bold text-[#f1efe9]">
              Top {queue.plays.length} Plays to Run Right Now
            </h2>
            <p className="text-[11px] text-[#848e9c]">
              Diversified within your {budgetGold || "250"}g budget (capped at ≤32% per item &amp; realistic daily turnover). Click <strong>Log Buy</strong> once purchased to track real gold/hr in My Ledger.
            </p>
          </div>
          {queue.hordeShoppingList && (
            <CopyButton
              text={queue.hordeShoppingList}
              label={`Copy ${queue.plays.length}-Play Auctionator List`}
              size="sm"
            />
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="fv-table-head">
              <tr>
                <th className="py-2.5 pl-2.5 pr-1.5">Play &amp; Action</th>
                <th className="py-2.5 px-1.5 text-right">Horde / BW</th>
                <th className="py-2.5 px-1.5 text-right">Qty &amp; Cost</th>
                <th className="py-2.5 px-1.5 text-right">Est. Profit</th>
                <th className="py-2.5 px-1.5">Timing</th>
                <th className="py-2.5 pl-1.5 pr-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[rgba(168,186,206,0.08)] text-[12px]">
              {loading && queue.plays.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-[#848e9c]">
                    Building your session queue from live EU PvP Horde &amp; Blackwater scans…
                  </td>
                </tr>
              ) : queue.plays.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-[#848e9c]">
                    No durable plays fit {budgetGold}g with your current filters. Try raising your budget, enabling Blackwater, or clearing profession filters.
                  </td>
                </tr>
              ) : (
                queue.plays.map((play, idx) => {
                  const open = expandedKey === play.key;
                  const logged = Boolean(loggedKeys[play.key]);
                  return (
                    <Fragment key={play.key}>
                      <tr
                        onClick={() => setExpandedKey(open ? null : play.key)}
                        className={`cursor-pointer transition-colors ${
                          open ? "bg-[#151b26]" : "hover:bg-[#121721]"
                        }`}
                      >
                        <td className="py-2 pl-2.5 pr-1.5">
                          <div className="flex items-start gap-1.5 min-w-0">
                            <span className="text-[#596272] mt-1 shrink-0">
                              {open ? (
                                <ChevronDown className="w-3.5 h-3.5" />
                              ) : (
                                <ChevronRight className="w-3.5 h-3.5" />
                              )}
                            </span>
                            <span className="w-4 text-[10.5px] font-bold text-[#667080] tabular mt-1 shrink-0">
                              {idx + 1}.
                            </span>
                            <ItemIcon icon={play.icon} quality={play.quality} size="sm" />
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1">
                                <span
                                  data-item-id={play.itemId}
                                  data-item-name={play.name}
                                  data-item-quality={play.quality}
                                  data-item-icon={play.icon}
                                  className={`font-semibold truncate max-w-[175px] ${rarityTextClass(
                                    play.quality
                                  )}`}
                                >
                                  {play.name}
                                </span>
                                <span
                                  className={`px-1.5 py-[1px] rounded-[4px] border text-[9.5px] font-semibold whitespace-nowrap ${
                                    STRATEGY_PILL[play.strategy]
                                  }`}
                                >
                                  {play.strategyLabel}
                                </span>
                                {play.ledgerBadge === "proven" && (
                                  <span className="px-1 py-[1px] rounded-[4px] bg-[#8fd494]/16 text-[#9ee0ad] border border-[#8fd494]/35 text-[9px] font-bold">
                                    PROVEN
                                  </span>
                                )}
                              </div>
                              <div className="text-[10.5px] text-[#8c96a4] mt-0.5 truncate max-w-[245px]">
                                {play.actionStep}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="py-2 px-1.5 text-right whitespace-nowrap">
                          <DualHousePrice
                            hordeFloor={play.hordeFloor}
                            bwFloor={play.bwFloor}
                            bwMeta={bwMetaMap?.get(play.itemId) ?? null}
                            mode={play.priceMode}
                          />
                        </td>

                        <td className="py-2 px-1.5 text-right whitespace-nowrap tabular">
                          <div className="font-bold text-[#f1efe9] text-[11.5px]">
                            {play.qty}×{" "}
                            <span className="font-normal text-[#848e9c]">
                              @ <Money value={play.unitCost} size="xs" tone="muted" />
                            </span>
                          </div>
                          <div className="text-[11px] mt-0.5">
                            <Money value={play.totalCost} size="xs" tone="gold" />
                          </div>
                        </td>

                        <td className="py-2 px-1.5 text-right whitespace-nowrap tabular">
                          <Money value={play.totalProfit} size="xs" tone="positive" sign="+" />
                          <div className="text-[10px] text-[#848e9c] mt-0.5">
                            +{Math.round(play.roi * 100)}% ·{" "}
                            {play.demand >= 10 ? `${Math.round(play.demand)}/d` : `${play.demand.toFixed(1)}/d`}
                          </div>
                        </td>

                        <td className="py-2 px-1.5 whitespace-nowrap">
                          <span
                            className={`inline-block px-1.5 py-0.5 rounded-[5px] border text-[10px] font-semibold ${
                              play.timingAction === "sell-now"
                                ? "bg-[#8fd494]/14 text-[#9ee0ad] border-[#8fd494]/35"
                                : play.timingAction === "hold"
                                  ? "bg-[#f3c95f]/12 text-[#ffdf8e] border-[#f3c95f]/35"
                                  : play.timingAction === "buy-dip"
                                    ? "bg-[#72b5e8]/12 text-[#9fd0f5] border-[#72b5e8]/35"
                                    : "bg-[#141922] text-[#909aa8] border-[rgba(168,186,206,0.16)]"
                            }`}
                          >
                            {play.timingLabel}
                          </span>
                        </td>

                        <td className="py-2 pl-1.5 pr-2.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={e => {
                                e.stopPropagation();
                                handleLogBuy(play);
                              }}
                              className={`px-2 py-1 rounded-[6px] text-[10.5px] font-semibold inline-flex items-center gap-1 border cursor-pointer transition-colors ${
                                logged
                                  ? "bg-[#8fd494]/16 text-[#9ee0ad] border-[#8fd494]/40"
                                  : "fv-btn-gold"
                              }`}
                            >
                              {logged ? (
                                <>
                                  <Check className="w-3 h-3" />
                                  Logged
                                </>
                              ) : (
                                <>
                                  <PlusCircle className="w-3 h-3" />
                                  Log
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              title="Mute this item from future Session Queues"
                              onClick={e => {
                                e.stopPropagation();
                                onToggleIgnore(play.itemId);
                              }}
                              className="p-1 rounded-[5px] text-[#667080] hover:text-[#f07a62] hover:bg-[#1a202b] cursor-pointer"
                            >
                              <EyeOff className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>

                      {open && (
                        <tr className="bg-[#0d1118]">
                          <td colSpan={6} className="px-4 py-3.5">
                            <div className="space-y-3">
                              <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
                                <span className="text-[#aeb7c4]">
                                  <strong className="text-[#f1efe9]">{play.durabilityNote}</strong> ·{" "}
                                  Buy {play.qty}× ({play.buyHouse.toUpperCase()}) → Sell on{" "}
                                  {play.sellHouse.toUpperCase()}
                                </span>
                                {play.shoppingTerms.length > 0 && (
                                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#848e9c]">
                                    <span>Shopping items:</span>
                                    {play.shoppingTerms.map(t => (
                                      <span
                                        key={`${t.source}:${t.name}`}
                                        className="px-1.5 py-0.5 rounded-[4px] bg-[#131822] border border-[rgba(168,186,206,0.14)] text-[#d5dce6]"
                                      >
                                        {t.qty}× {t.name}
                                      </span>
                                    ))}
                                  </div>
                                )}
                              </div>
                              <PriceHistoryChart
                                itemId={play.itemId}
                                houseId={hordeHouseId}
                                summary={historyMap?.get(play.itemId) ?? null}
                                currentFloor={play.hordeFloor}
                                bwHouseId={bwHouseId}
                                bwSummary={bwHistoryMap?.get(play.itemId) ?? null}
                                currentBwFloor={play.bwFloor}
                                defaultHouse={play.sellHouse === "bw" ? "bw" : "horde"}
                              />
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
  );
}
