import { useMemo } from "react";
import { Eye, Star, Trash2 } from "lucide-react";
import { effectiveVendorCost } from "../domain/money.ts";
import type { LookupItem, VendorCatalog } from "../domain/types.ts";
import { ItemIcon, rarityTextClass } from "../components/ItemIcon.tsx";
import { Money } from "../components/Money.tsx";
import { VendorBadge } from "../components/VendorBadge.tsx";

interface WatchlistViewProps {
  lookupItems: LookupItem[];
  vendors: VendorCatalog | null;
  honoredDiscount: boolean;
  watchlistIds: number[];
  ignoredIds: number[];
  onToggleWatchlist: (id: number) => void;
  onToggleIgnored: (id: number) => void;
  onClearIgnored: () => void;
}

export function WatchlistView({
  lookupItems,
  vendors,
  honoredDiscount,
  watchlistIds,
  ignoredIds,
  onToggleWatchlist,
  onToggleIgnored,
  onClearIgnored
}: WatchlistViewProps) {
  const byId = useMemo(() => {
    const map = new Map<number, LookupItem>();
    for (const item of lookupItems) {
      if (!item.bkey && !item.sfx) map.set(item.id, item);
    }
    return map;
  }, [lookupItems]);

  return (
    <div className="space-y-5">
      <section className="fv-panel p-5 sm:p-6">
        <div className="text-[10.5px] font-bold tracking-[0.18em] uppercase text-[#c9a36b]">
          PERSONAL DESK <span className="fv-sep" /> SAVED IN BROWSER
        </div>
        <h1 className="font-display text-[26px] sm:text-[30px] font-bold tracking-[-0.03em] text-[#f3f1eb] leading-tight mt-1">
          Watchlist & Hidden Items
        </h1>
        <p className="text-[13.5px] text-[#909aa8] mt-1 max-w-2xl">
          Track your favorite Horde flips and crafts in one clean list, and manage any camped or Alliance-only vendor items you’ve hidden from the main tables.
        </p>
      </section>

      {/* Watchlist */}
      <section className="fv-panel overflow-hidden">
        <div className="px-4 py-3 border-b border-[rgba(168,186,206,0.12)] flex items-center justify-between">
          <span className="fv-diamond-head font-ui text-base font-bold text-[#ffdf8e]">
            Starred Watchlist ({watchlistIds.length})
          </span>
        </div>
        {!watchlistIds.length ? (
          <div className="py-10 px-4 text-center text-sm text-[#909aa8]">
            No starred items yet. Expand any row in Trade Now, Crafting, Opportunities, Cross-house, or Lookup and click{" "}
            <strong className="text-[#ffdf8e]">Watch</strong>.
          </div>
        ) : (
          <div className="divide-y divide-[rgba(168,186,206,0.09)]">
            {watchlistIds.map(id => {
              const item = byId.get(id);
              const vendorPrice = vendors?.[id]?.price ? effectiveVendorCost(vendors[id].price, honoredDiscount) : null;
              const hordeFloor = item?.prices.horde?.floor ?? null;
              const flipProfit =
                vendorPrice !== null && hordeFloor !== null ? Math.floor((hordeFloor * 95) / 100) - vendorPrice : null;
              return (
                <div key={id} className="flex flex-wrap items-center justify-between gap-4 px-4 py-3 hover:bg-[#f3c95f]/5">
                  <div className="flex items-center gap-3 min-w-0">
                    <ItemIcon icon={item?.icon} quality={item?.quality ?? 1} />
                    <div className="min-w-0">
                      <div className={`font-ui text-[13.5px] font-semibold ${rarityTextClass(item?.quality)}`}>
                        {item?.name || `Item #${id}`}
                      </div>
                      <VendorBadge item={{ id }} vendors={vendors} compact />
                    </div>
                  </div>
                  <div className="flex items-center gap-5 text-right">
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
                      <Money value={item?.prices.neutral?.floor} size="sm" tone="muted" />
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
                      onClick={() => onToggleWatchlist(id)}
                      className="p-1.5 rounded-[6px] text-[#f3c95f] hover:bg-[#f07a62]/15 hover:text-[#f07a62] cursor-pointer"
                      title="Remove from watchlist"
                    >
                      <Star className="w-4 h-4 fill-current" />
                    </button>
                  </div>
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
                  <div className="flex items-center gap-2.5">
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
