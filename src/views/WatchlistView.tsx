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
      className="mt-2.5 p-2.5 rounded-[6px] bg-[#0d0b09] border border-[rgba(214,177,120,0.20)] flex flex-wrap items-center gap-2 text-xs"
    >
      <span className="text-[11px] font-semibold uppercase tracking-wider text-[#e5be67]">
        Alert when
      </span>
      <select
        value={house}
        onChange={e => setHouse(e.target.value as HouseKey)}
        className="fv-inset h-8 px-2.5 rounded-[6px] text-xs text-[#f1efe9] focus:outline-none"
      >
        <option value="horde" className="bg-[#14100d]">Horde AH</option>
        <option value="neutral" className="bg-[#14100d]">Blackwater</option>
        <option value="alliance" className="bg-[#14100d]">Alliance AH</option>
      </select>
      <select
        value={direction}
        onChange={e => setDirection(e.target.value as AlertDirection)}
        className="fv-inset h-8 px-2.5 rounded-[6px] text-xs text-[#f1efe9] focus:outline-none"
      >
        <option value="below" className="bg-[#14100d]">≤ Below</option>
        <option value="above" className="bg-[#14100d]">≥ Above</option>
      </select>
      <div className="fv-inset h-8 px-2.5 rounded-[6px] inline-flex items-center gap-1">
        <input
          type="number"
          min={0}
          step="any"
          value={goldInput}
          onChange={e => setGoldInput(e.target.value)}
          className="w-16 bg-transparent text-xs text-[#e5be67] font-semibold tabular focus:outline-none"
        />
        <span className="text-[#e5be67] font-semibold">g</span>
      </div>
      <button
        type="submit"
        className="fv-btn-primary h-8 px-3 rounded-[6px] text-xs font-semibold cursor-pointer"
      >
        Save alert
      </button>
      <button
        type="button"
        onClick={onCancel}
        className="fv-btn-ghost h-8 w-8 rounded-[6px] inline-flex items-center justify-center text-[#978a73] hover:text-[#f1efe9] cursor-pointer"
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
    <div className="space-y-3">
      <DeskHero
        icon={DESK_ICONS.watchlist}
        eyebrow="WATCHLIST"
        eyebrowRight="HOURLY PRICE ALERTS"
        title="Watchlist"
        description="Track prices across all three EU PvP houses and set hourly buyout alerts."
        actions={
          shoppingList ? (
            <CopyButton
              text={shoppingList}
              label="Copy Auctionator list"
              size="sm"
              className="rounded-[6px]!"
            />
          ) : undefined
        }
      >
        {triggeredAlerts.length > 0 && (
          <div className="mt-2.5 pt-2.5 border-t border-[rgba(214,177,120,0.10)] flex items-center gap-2 text-xs text-[#7fd693]">
            <BellRing className="w-3.5 h-3.5 shrink-0" />
            <span className="font-medium">
              {triggeredAlerts.length} alert{triggeredAlerts.length === 1 ? "" : "s"} triggered:{" "}
              {triggeredAlerts
                .map(
                  a => `${a.itemName} (${HOUSE_LABELS[a.rule.house]} ${copper(a.currentCopper ?? 0)})`
                )
                .join(" · ")}
            </span>
          </div>
        )}
      </DeskHero>

      {/* Starred Watchlist */}
      <section className="fv-panel overflow-hidden">
        <div className="px-4 py-2.5 border-b border-[rgba(214,177,120,0.10)] flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#f1efe9]">
            Starred Items ({watchlistIds.length})
          </h2>
          <span className="text-xs text-[#978a73] tabular">
            {evaluatedAlerts.length} active alert{evaluatedAlerts.length === 1 ? "" : "s"}
          </span>
        </div>
        {!sortedWatchlistIds.length ? (
          <div className="py-10 px-4 text-center text-xs text-[#978a73]">
            No starred items yet — expand any row across the app and click <strong className="text-[#e5be67]">Watch</strong>.
          </div>
        ) : (
          <div className="divide-y divide-[rgba(214,177,120,0.10)]">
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
                  className={`px-4 py-2.5 transition-colors ${
                    alertEval?.triggered
                      ? "bg-[#7fd693]/[0.06] hover:bg-[#7fd693]/[0.09]"
                      : "hover:bg-[rgba(214,177,120,0.03)]"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div
                      data-item-id={id}
                      data-item-name={item?.name || `Item #${id}`}
                      data-item-quality={item?.quality ?? 1}
                      data-item-icon={item?.icon || ""}
                      className="flex items-center gap-2.5 min-w-0"
                    >
                      <ItemIcon icon={item?.icon} quality={item?.quality ?? 1} />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className={`font-ui text-[13px] font-semibold ${rarityTextClass(item?.quality)}`}>
                            {item?.name || `Item #${id}`}
                          </span>
                          {chg24 !== null && chg24 !== 0 && (
                            <span
                              className={`text-[11px] font-mono-num font-medium ${
                                chg24 > 0 ? "text-[#7fd693]" : "text-[#f07a62]"
                              }`}
                            >
                              {chg24 > 0 ? "+" : ""}{Math.round(chg24)}% 24h
                            </span>
                          )}
                          {bestArb && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium bg-[#569bf0]/12 text-[#8cc0fb] border border-[#569bf0]/30">
                              {bestArb.label} +{copper(bestArb.profit)}
                            </span>
                          )}
                          {alertEval && (
                            <span
                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium border ${
                                alertEval.triggered
                                  ? "bg-[#7fd693]/14 text-[#7fd693] border-[#7fd693]/35"
                                  : "bg-[#0d0b09] text-[#cdbfa7] border-[rgba(214,177,120,0.20)]"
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
                          <div className="text-[10px] uppercase tracking-wider text-[#978a73]">Vendor</div>
                          <Money value={vendorPrice} size="sm" />
                        </div>
                      )}
                      <div>
                        <div className="text-[10px] uppercase tracking-wider text-[#f07a62]">Horde</div>
                        <Money value={hordeFloor} size="sm" />
                      </div>
                      <div>
                        <div className="text-[10px] uppercase tracking-wider text-[#e5be67]">Blackwater</div>
                        <Money value={bhFloor} size="sm" tone="muted" />
                      </div>
                      <div className="hidden sm:block">
                        <div className="text-[10px] uppercase tracking-wider text-[#6ba5ec]">Alliance</div>
                        <Money value={allyFloor} size="sm" tone="muted" />
                      </div>
                      {flipProfit !== null && (
                        <div>
                          <div className="text-[10px] uppercase tracking-wider text-[#978a73]">Flip Net</div>
                          <Money
                            value={flipProfit}
                            sign={flipProfit > 0 ? "+" : flipProfit < 0 ? "−" : ""}
                            tone={flipProfit > 0 ? "positive" : flipProfit < 0 ? "negative" : "muted"}
                            size="sm"
                          />
                        </div>
                      )}
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setEditingAlertId(isEditing ? null : id)}
                          className={`h-8 w-8 rounded-[6px] inline-flex items-center justify-center cursor-pointer border ${
                            alertEval
                              ? "text-[#7fd693] bg-[#7fd693]/12 border-[#7fd693]/30 hover:bg-[#7fd693]/20"
                              : "fv-btn-ghost text-[#978a73] hover:text-[#e5be67]"
                          }`}
                          title={alertEval ? "Edit price alert" : "Set target price alert"}
                        >
                          {alertEval?.triggered ? <BellRing className="w-3.5 h-3.5" /> : <Bell className="w-3.5 h-3.5" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleWatchlist(id)}
                          className="fv-btn-ghost h-8 w-8 rounded-[6px] inline-flex items-center justify-center text-[#e5be67] hover:text-[#f07a62] cursor-pointer"
                          title="Remove from watchlist"
                        >
                          <Star className="w-3.5 h-3.5 fill-current" />
                        </button>
                      </div>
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
        <div className="px-4 py-2.5 border-b border-[rgba(214,177,120,0.10)] flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#cdbfa7]">
            Hidden Items ({ignoredIds.length})
          </h2>
          {ignoredIds.length > 0 && (
            <button
              type="button"
              onClick={onClearIgnored}
              className="fv-btn-ghost h-8 px-2.5 rounded-[6px] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Restore all
            </button>
          )}
        </div>
        {!ignoredIds.length ? (
          <div className="py-7 px-4 text-center text-xs text-[#6e6354]">
            No hidden items.
          </div>
        ) : (
          <div className="divide-y divide-[rgba(214,177,120,0.10)]">
            {ignoredIds.map(id => {
              const item = byId.get(id);
              return (
                <div key={id} className="flex items-center justify-between px-4 py-2 text-xs">
                  <div
                    data-item-id={id}
                    data-item-name={item?.name || `Item #${id}`}
                    data-item-quality={item?.quality ?? 1}
                    data-item-icon={item?.icon || ""}
                    className="flex items-center gap-2.5"
                  >
                    <ItemIcon icon={item?.icon} quality={item?.quality ?? 1} size="sm" />
                    <span className="font-semibold text-[#cdbfa7]">{item?.name || `Item #${id}`}</span>
                    <span className="text-[#6e6354]">#{id}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onToggleIgnored(id)}
                    className="fv-btn-ghost h-8 px-2.5 rounded-[6px] text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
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
