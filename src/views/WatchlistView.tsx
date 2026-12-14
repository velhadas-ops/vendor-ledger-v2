import { useMemo, useState } from "react";
import { Bell, BellRing, Eye, Star, Trash2, X } from "lucide-react";
import { buildAuctionatorSearchList } from "../domain/csv.ts";
import { copper, effectiveVendorCost } from "../domain/money.ts";
import {
  evaluatePriceAlerts,
  type AlertDirection,
  type PriceAlertRule
} from "../domain/priceAlerts.ts";
import type { BwHouseMeta } from "../domain/history.ts";
import type { HouseKey, LookupItem, VendorCatalog } from "../domain/types.ts";
import { CopyButton } from "../components/CopyButton.tsx";
import { DeskHero } from "../components/DeskHero.tsx";
import { ItemIcon, rarityTextClass } from "../components/ItemIcon.tsx";
import { Money } from "../components/Money.tsx";
import { VendorBadge } from "../components/VendorBadge.tsx";
import { DESK_ICONS } from "../components/WowIcon.tsx";

interface WatchlistViewProps {
  lookupItems: LookupItem[];
  vendors: VendorCatalog | null;
  bwMetaMap?: Map<number, BwHouseMeta>;
  honoredDiscount: boolean;
  watchlistIds: number[];
  ignoredIds: number[];
  priceAlerts: Record<number, PriceAlertRule>;
  onToggleWatchlist: (id: number) => void;
  onToggleIgnored: (id: number) => void;
  onClearIgnored: () => void;
  onSetPriceAlert: (itemId: number, rule: PriceAlertRule | null) => void;
}

const HOUSE_LABELS: Record<HouseKey, string> = {
  horde: "Horde AH",
  neutral: "Blackwater",
  alliance: "Alliance AH"
};

function AlertEditor({
  itemId,
  existing,
  defaultCopper,
  onSave,
  onCancel
}: {
  itemId: number;
  existing?: PriceAlertRule;
  defaultCopper: number | null;
  onSave: (rule: PriceAlertRule) => void;
  onCancel: () => void;
}) {
  const [house, setHouse] = useState<HouseKey>(existing?.house ?? "horde");
  const [direction, setDirection] = useState<AlertDirection>(existing?.direction ?? "below");
  const [goldInput, setGoldInput] = useState(
    existing
      ? String(Number((existing.targetCopper / 10000).toFixed(2)))
      : defaultCopper
        ? String(Number(((defaultCopper * 0.9) / 10000).toFixed(2)))
        : "10"
  );

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const targetCopper = Math.round((Number(goldInput) || 0) * 10000);
    if (targetCopper <= 0) return;
    onSave({ itemId, house, direction, targetCopper });
  };

  return (
    <form
      onSubmit={submit}
      className="mt-2.5 p-2.5 rounded-[8px] bg-[#0c0f14] border border-[rgba(243,201,95,0.28)] flex flex-wrap items-center gap-2 text-xs"
    >
      <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#c9a36b]">
        Alert when
      </span>
      <select
        value={house}
        onChange={e => setHouse(e.target.value as HouseKey)}
        className="fv-inset h-7 px-2 rounded-[6px] text-[#f1efe9] focus:outline-none"
      >
        <option value="horde" className="bg-[#12161d]">Horde AH</option>
        <option value="neutral" className="bg-[#12161d]">Blackwater</option>
        <option value="alliance" className="bg-[#12161d]">Alliance AH</option>
      </select>
      <select
        value={direction}
        onChange={e => setDirection(e.target.value as AlertDirection)}
        className="fv-inset h-7 px-2 rounded-[6px] text-[#f1efe9] focus:outline-none"
      >
        <option value="below" className="bg-[#12161d]">≤ Below</option>
        <option value="above" className="bg-[#12161d]">≥ Above</option>
      </select>
      <div className="fv-inset h-7 px-2 rounded-[6px] inline-flex items-center gap-1">
        <input
          type="number"
          min={0}
          step="any"
          value={goldInput}
          onChange={e => setGoldInput(e.target.value)}
          className="w-16 bg-transparent text-[#ffdf8e] font-bold tabular focus:outline-none"
        />
        <span className="text-[#f3c95f] font-bold">g</span>
      </div>
      <button
        type="submit"
        className="fv-pill-active h-7 px-2.5 rounded-[6px] text-[11px] font-semibold cursor-pointer"
      >
        Save alert
      </button>
      <button
        type="button"
        onClick={onCancel}
        className="text-[#909aa8] hover:text-[#f1efe9] p-1 cursor-pointer"
        aria-label="Cancel alert"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </form>
  );
}

export function WatchlistView({
  lookupItems,
  vendors,
  bwMetaMap,
  honoredDiscount,
  watchlistIds,
  ignoredIds,
  priceAlerts,
  onToggleWatchlist,
  onToggleIgnored,
  onClearIgnored,
  onSetPriceAlert
}: WatchlistViewProps) {
  const [editingAlertId, setEditingAlertId] = useState<number | null>(null);

  const byId = useMemo(() => {
    const map = new Map<number, LookupItem>();
    for (const item of lookupItems) {
      if (!item.bkey && !item.sfx) map.set(item.id, item);
    }
    return map;
  }, [lookupItems]);

  const evaluatedAlerts = useMemo(
    () => evaluatePriceAlerts(priceAlerts, byId),
    [priceAlerts, byId]
  );
  const alertMap = useMemo(
    () => new Map(evaluatedAlerts.map(a => [a.rule.itemId, a])),
    [evaluatedAlerts]
  );
  const triggeredAlerts = evaluatedAlerts.filter(a => a.triggered);

  const sortedWatchlistIds = useMemo(
    () =>
      [...watchlistIds].sort((a, b) => {
        const ta = alertMap.get(a)?.triggered ? 1 : 0;
        const tb = alertMap.get(b)?.triggered ? 1 : 0;
        return tb - ta;
      }),
    [watchlistIds, alertMap]
  );

  const shoppingList = useMemo(() => {
    const names = watchlistIds
      .map(id => byId.get(id)?.name)
      .filter((n): n is string => Boolean(n));
    return names.length ? buildAuctionatorSearchList("Vendor Ledger Watchlist", names) : "";
  }, [watchlistIds, byId]);

  return (
    <div className="space-y-4">
      <DeskHero
        icon={DESK_ICONS.watchlist}
        eyebrow="PERSONAL DESK"
        eyebrowRight="HOURLY AH PRICE ALERTS"
        title="Watchlist & Price Alerts"
        description="Compare all three EU PvP houses, live Horde ↔ Blackwater arbitrage, and set target-price alerts checked on each hourly AH publish."
        accentRgba="rgba(243,201,95,0.12)"
        actions={
          shoppingList ? (
            <CopyButton text={shoppingList} label="Copy Watchlist for Auctionator" size="sm" />
          ) : undefined
        }
      >
        {triggeredAlerts.length > 0 && (
          <div className="mt-4 p-3.5 rounded-[9px] bg-[#8fd494]/10 border border-[#8fd494]/35 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-[#9ee0ad] font-semibold">
              <BellRing className="w-4 h-4 shrink-0 animate-pulse" />
              <span>
                {triggeredAlerts.length} price {triggeredAlerts.length === 1 ? "alert" : "alerts"} triggered right now:{" "}
                {triggeredAlerts
                  .map(
                    a =>
                      `${a.itemName} (${HOUSE_LABELS[a.rule.house]} ${copper(a.currentCopper ?? 0)})`
                  )
                  .join(" · ")}
              </span>
            </div>
          </div>
        )}
      </DeskHero>

      {/* Watchlist */}
      <section className="fv-panel overflow-hidden">
        <div className="px-4 py-3 border-b border-[rgba(168,186,206,0.12)] flex items-center justify-between">
          <span className="fv-diamond-head font-ui text-base font-bold text-[#ffdf8e]">
            Starred Watchlist ({watchlistIds.length})
          </span>
          <span className="text-xs text-[#667080]">
            {evaluatedAlerts.length} active {evaluatedAlerts.length === 1 ? "alert" : "alerts"}
          </span>
        </div>
        {!sortedWatchlistIds.length ? (
          <div className="py-12 px-4 text-center text-sm text-[#909aa8]">
            No starred items yet. Expand any row in Trade Now, Crafting, Opportunities, Cross-house, Sniper, Gold Goal, or Lookup and click{" "}
            <strong className="text-[#ffdf8e]">Watch</strong>.
          </div>
        ) : (
          <div className="divide-y divide-[rgba(168,186,206,0.09)]">
            {sortedWatchlistIds.map(id => {
              const item = byId.get(id);
              const vendorPrice = vendors?.[id]?.price
                ? effectiveVendorCost(vendors[id].price, honoredDiscount)
                : null;
              const hordeFloor = item?.prices.horde?.floor ?? null;
              const bhFloor = item?.prices.neutral?.floor ?? null;
              const allyFloor = item?.prices.alliance?.floor ?? null;
              const chg24 = item?.prices.horde?.change24 ?? null;
              const flipProfit =
                vendorPrice !== null && hordeFloor !== null
                  ? Math.floor((hordeFloor * 95) / 100) - vendorPrice
                  : null;

              const bwMeta = bwMetaMap?.get(id) ?? null;
              const bhToHorde =
                hordeFloor !== null && bhFloor !== null
                  ? Math.floor((hordeFloor * 95) / 100) - bhFloor
                  : null;
              const hordeToBh =
                hordeFloor !== null && bhFloor !== null
                  ? Math.floor((bhFloor * 85) / 100) - hordeFloor
                  : null;
              const bwSellable =
                !bwMeta ||
                (bwMeta.hasRealBuyers &&
                  !bwMeta.overpricedVsAlliance &&
                  !bwMeta.isBwSpikeWall &&
                  bwMeta.tier !== "dead");
              const hordeToBhValid =
                hordeToBh !== null &&
                hordeToBh > 0 &&
                bwSellable &&
                (allyFloor === null || (bhFloor !== null && bhFloor <= allyFloor * 1.05));
              const bestArb =
                bhToHorde !== null && bhToHorde > 0 && (!hordeToBhValid || bhToHorde >= (hordeToBh ?? 0))
                  ? { label: "BW → Horde", profit: bhToHorde }
                  : hordeToBhValid && hordeToBh !== null
                    ? { label: "Horde → BW", profit: hordeToBh }
                    : null;

              const alertEval = alertMap.get(id);
              const isEditing = editingAlertId === id;

              return (
                <div
                  key={id}
                  className={`px-4 py-3.5 transition-colors ${
                    alertEval?.triggered
                      ? "bg-[#8fd494]/[0.07] hover:bg-[#8fd494]/[0.1]"
                      : "hover:bg-[#f3c95f]/5"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div
                      data-item-id={id}
                      data-item-name={item?.name || `Item #${id}`}
                      data-item-quality={item?.quality ?? 1}
                      data-item-icon={item?.icon || ""}
                      className="flex items-center gap-3 min-w-0"
                    >
                      <ItemIcon icon={item?.icon} quality={item?.quality ?? 1} />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className={`font-ui text-[13.5px] font-semibold ${rarityTextClass(item?.quality)}`}>
                            {item?.name || `Item #${id}`}
                          </span>
                          {chg24 !== null && chg24 !== 0 && (
                            <span
                              className={`text-[10.5px] font-mono-num font-semibold ${
                                chg24 > 0 ? "text-[#8fd494]" : "text-[#f07a62]"
                              }`}
                            >
                              {chg24 > 0 ? "+" : ""}{Math.round(chg24)}% 24h
                            </span>
                          )}
                          {bestArb && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[5px] text-[10px] font-semibold bg-[#569bf0]/15 text-[#8cc0fb] border border-[#569bf0]/35">
                              {bestArb.label} +{copper(bestArb.profit)}
                            </span>
                          )}
                          {alertEval && (
                            <span
                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[5px] text-[10px] font-semibold border ${
                                alertEval.triggered
                                  ? "bg-[#8fd494]/18 text-[#9ee0ad] border-[#8fd494]/45"
                                  : "bg-[#1a222f] text-[#c5cbd6] border-[rgba(168,186,206,0.2)]"
                              }`}
                            >
                              {alertEval.triggered ? <BellRing className="w-2.5 h-2.5" /> : <Bell className="w-2.5 h-2.5" />}
                              {HOUSE_LABELS[alertEval.rule.house]}{" "}
                              {alertEval.rule.direction === "below" ? "≤" : "≥"}{" "}
                              {copper(alertEval.rule.targetCopper)}
                              <button
                                type="button"
                                onClick={() => onSetPriceAlert(id, null)}
                                className="ml-0.5 hover:text-[#f07a62] cursor-pointer"
                                title="Remove alert"
                              >
                                <X className="w-2.5 h-2.5" />
                              </button>
                            </span>
                          )}
                        </div>
                        <VendorBadge item={{ id }} vendors={vendors} compact />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-4 text-right">
                      {vendorPrice !== null && (
                        <div>
                          <div className="text-[10px] uppercase tracking-wider text-[#909aa8]">Vendor</div>
                          <Money value={vendorPrice} size="sm" />
                        </div>
                      )}
                      <div>
                        <div className="text-[10px] uppercase tracking-wider text-[#e0503f]">Horde AH</div>
                        <Money value={hordeFloor} size="sm" />
                      </div>
                      <div>
                        <div className="text-[10px] uppercase tracking-wider text-[#e0ad4a]">Blackwater</div>
                        <Money value={bhFloor} size="sm" tone="muted" />
                      </div>
                      <div className="hidden sm:block">
                        <div className="text-[10px] uppercase tracking-wider text-[#4f93ea]">Alliance</div>
                        <Money value={allyFloor} size="sm" tone="muted" />
                      </div>
                      {flipProfit !== null && (
                        <div>
                          <div className="text-[10px] uppercase tracking-wider text-[#909aa8]">Flip Net</div>
                          <Money
                            value={flipProfit}
                            sign={flipProfit > 0 ? "+" : flipProfit < 0 ? "−" : ""}
                            tone={flipProfit > 0 ? "positive" : flipProfit < 0 ? "negative" : "muted"}
                            size="sm"
                          />
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => setEditingAlertId(isEditing ? null : id)}
                        className={`p-1.5 rounded-[6px] cursor-pointer ${
                          alertEval
                            ? "text-[#8fd494] bg-[#8fd494]/12 hover:bg-[#8fd494]/20"
                            : "text-[#909aa8] hover:text-[#ffdf8e] hover:bg-[#f3c95f]/10"
                        }`}
                        title={alertEval ? "Edit price alert" : "Set target price alert"}
                      >
                        {alertEval?.triggered ? <BellRing className="w-4 h-4" /> : <Bell className="w-4 h-4" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleWatchlist(id)}
                        className="p-1.5 rounded-[6px] text-[#f3c95f] hover:bg-[#f07a62]/15 hover:text-[#f07a62] cursor-pointer"
                        title="Remove from watchlist"
                      >
                        <Star className="w-4 h-4 fill-current" />
                      </button>
                    </div>
                  </div>

                  {isEditing && (
                    <AlertEditor
                      itemId={id}
                      existing={priceAlerts[id]}
                      defaultCopper={hordeFloor ?? bhFloor}
                      onSave={rule => {
                        onSetPriceAlert(id, rule);
                        setEditingAlertId(null);
                      }}
                      onCancel={() => setEditingAlertId(null)}
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Hidden / Ignored items */}
      <section className="fv-panel overflow-hidden">
        <div className="px-4 py-3 border-b border-[rgba(168,186,206,0.12)] flex items-center justify-between">
          <span className="fv-diamond-head font-ui text-base font-bold text-[#c5cbd6]">
            Hidden Items ({ignoredIds.length})
          </span>
          {ignoredIds.length > 0 && (
            <button
              type="button"
              onClick={onClearIgnored}
              className="fv-btn-ghost px-2.5 py-1 rounded-[6px] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Restore all
            </button>
          )}
        </div>
        {!ignoredIds.length ? (
          <div className="py-8 px-4 text-center text-xs text-[#667080]">
            No hidden items. Hide Alliance-only or permanently camped vendors from any item detail panel to keep your tables clean.
          </div>
        ) : (
          <div className="divide-y divide-[rgba(168,186,206,0.09)]">
            {ignoredIds.map(id => {
              const item = byId.get(id);
              return (
                <div key={id} className="flex items-center justify-between px-4 py-2.5 text-sm">
                  <div
                    data-item-id={id}
                    data-item-name={item?.name || `Item #${id}`}
                    data-item-quality={item?.quality ?? 1}
                    data-item-icon={item?.icon || ""}
                    className="flex items-center gap-2.5"
                  >
                    <ItemIcon icon={item?.icon} quality={item?.quality ?? 1} size="sm" />
                    <span className="font-ui font-bold text-[#c5cbd6]">{item?.name || `Item #${id}`}</span>
                    <span className="text-xs text-[#667080]">#{id}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onToggleIgnored(id)}
                    className="fv-btn-ghost px-2.5 py-1 rounded-[6px] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Restore
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
