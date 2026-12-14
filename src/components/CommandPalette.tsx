import { useEffect, useMemo, useRef, useState } from "react";
import { Search, X, ArrowRight, Sparkles } from "lucide-react";
import { searchItemLookup } from "../domain/lookup.ts";
import type { LookupItem } from "../domain/types.ts";
import { ItemIcon, rarityTextClass } from "./ItemIcon.tsx";
import { Money } from "./Money.tsx";

export type ViewId =
  | "sniper"
  | "events"
  | "timing"
  | "trade"
  | "opportunities"
  | "crafting"
  | "cross"
  | "reverse"
  | "goal"
  | "ledger"
  | "lookup"
  | "watchlist";

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  lookupItems: LookupItem[];
  onSelectView: (view: ViewId) => void;
  onInspectLookupQuery: (query: string) => void;
}

const VIEWS: { id: ViewId; label: string; desc: string }[] = [
  { id: "sniper", label: "AH Sniper", desc: "Underpriced Horde BoE weapons, DE sniper & rare vendor spawns" },
  { id: "events", label: "Events & Rep · Darkmoon / Durotar Supply", desc: "Durotar Supply & Logistics rep guide, Tailoring Favor patterns, Waylaid Crates, Writs & Darkmoon Faire" },
  { id: "timing", label: "Sell timing", desc: "Best days & hours to sell higher · 28d heatmap & 24h intraday clock" },
  { id: "trade", label: "Trade now", desc: "Fast-selling Horde vendor flips" },
  { id: "crafting", label: "Crafting profits", desc: "9 professions with vendor-mat & BW hints" },
  { id: "opportunities", label: "Vendor opportunities", desc: "All vendor-to-AH flips & First Aid books" },
  { id: "cross", label: "Cross-house", desc: "Horde ↔ Blackwater spreads & Transmutes tab" },
  { id: "reverse", label: "AH to vendor", desc: "Buy on AH below instant vendor sellback" },
  { id: "goal", label: "Gold goal", desc: "Character-tailored campaign & cooldown tracker" },
  { id: "ledger", label: "My Ledger", desc: "Real trade P&L log, open bag inventory & gold earned" },
  { id: "lookup", label: "Item lookup", desc: "Search every WoW Forever item & variant" },
  { id: "watchlist", label: "Watchlist & Alerts", desc: "Starred items, hourly AH price alerts & hidden items" }
];

export function CommandPalette({
  open,
  onClose,
  lookupItems,
  onSelectView,
  onInspectLookupQuery
}: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery("");
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const itemMatches = useMemo(() => {
    if (!query.trim()) return [];
    return searchItemLookup(lookupItems, query, "relevance").slice(0, 8);
  }, [lookupItems, query]);

  const viewMatches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return VIEWS;
    return VIEWS.filter(v => v.label.toLowerCase().includes(q) || v.desc.toLowerCase().includes(q));
  }, [query]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[10vh] px-4 bg-black/75 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="fv-panel w-full max-w-2xl overflow-hidden border-[rgba(243,201,95,0.3)]"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-[rgba(168,186,206,0.16)] bg-[#0c0f14]">
          <Search className="w-4 h-4 text-[#c9a36b] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={e => setQuery(e.target.value)}
            onKeyDown={e => {
              if (e.key === "Enter" && query.trim()) {
                onInspectLookupQuery(query.trim());
                onClose();
              }
            }}
            placeholder="Search any WoW Forever item, item ID, or jump to a trading desk…"
            className="flex-1 bg-transparent text-sm text-[#f1efe9] placeholder:text-[#667080] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-[#909aa8] hover:text-[#f1efe9] rounded cursor-pointer"
            aria-label="Close command palette"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[65vh] overflow-y-auto divide-y divide-[rgba(168,186,206,0.09)]">
          {itemMatches.length > 0 && (
            <div className="p-2">
              <div className="px-2.5 py-1.5 text-[10px] font-bold tracking-[0.14em] uppercase text-[#909aa8]">
                Items on EU PvP ({itemMatches.length})
              </div>
              {itemMatches.map(item => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    onInspectLookupQuery(item.name);
                    onClose();
                  }}
                  className="w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-[7px] hover:bg-[#f3c95f]/8 text-left transition-colors cursor-pointer"
                >
                  <div
                    data-item-id={item.id}
                    data-item-name={item.name}
                    data-item-quality={item.quality}
                    data-item-icon={item.icon}
                    className="flex items-center gap-2.5 min-w-0"
                  >
                    <ItemIcon icon={item.icon} quality={item.quality} size="sm" />
                    <div className="min-w-0">
                      <div className={`font-ui text-sm font-bold truncate ${rarityTextClass(item.quality)}`}>
                        {item.name}
                      </div>
                      <div className="text-[11px] text-[#909aa8]">
                        #{item.id} · {item.category}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0 text-right">
                    <div>
                      <div className="text-[10px] uppercase tracking-wider text-[#e0503f]">Horde</div>
                      <Money value={item.prices.horde?.floor} size="sm" />
                    </div>
                    <div>
                      <div className="text-[10px] uppercase tracking-wider text-[#e0ad4a]">Blackwater</div>
                      <Money value={item.prices.neutral?.floor} size="sm" />
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}

          {viewMatches.length > 0 && (
            <div className="p-2">
              <div className="px-2.5 py-1.5 text-[10px] font-bold tracking-[0.14em] uppercase text-[#909aa8]">
                Trading Desks
              </div>
              {viewMatches.map(view => (
                <button
                  key={view.id}
                  type="button"
                  onClick={() => {
                    onSelectView(view.id);
                    onClose();
                  }}
                  className="w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-[7px] hover:bg-[#f3c95f]/8 text-left transition-colors cursor-pointer"
                >
                  <div>
                    <div className="font-ui text-sm font-bold text-[#f1efe9]">{view.label}</div>
                    <div className="text-xs text-[#909aa8]">{view.desc}</div>
                  </div>
                  <ArrowRight className="w-3.5 h-3.5 text-[#8f6a3d]" />
                </button>
              ))}
            </div>
          )}

          {query.trim() && (
            <button
              type="button"
              onClick={() => {
                onInspectLookupQuery(query.trim());
                onClose();
              }}
              className="w-full flex items-center justify-between px-4 py-3 text-xs text-[#f3c95f] hover:bg-[#f3c95f]/10 cursor-pointer"
            >
              <span className="inline-flex items-center gap-2">
                <Sparkles className="w-3.5 h-3.5" />
                Open full Item Lookup for “{query.trim()}”
              </span>
              <kbd className="px-1.5 py-0.5 rounded bg-[#0c0f14] border border-[rgba(168,186,206,0.2)] text-[10px]">
                Enter
              </kbd>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
