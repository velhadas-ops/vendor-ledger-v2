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

interface DeskEntry {
  id: ViewId;
  group: "primary" | "utility";
  label: string;
  desc: string;
  keywords: string;
}

const DESKS: DeskEntry[] = [
  {
    id: "trade",
    group: "primary",
    label: "Flips",
    desc: "Fast Flips · All Vendor → AH · AH → Vendor (0% cut)",
    keywords: "trade now opportunities vendor reverse sellback fast flips"
  },
  {
    id: "crafting",
    group: "primary",
    label: "Crafting",
    desc: "Craft → AH · Craft → DE · Profession Cooldowns",
    keywords: "recipes professions disenchant shuffle transmute mooncloth salt"
  },
  {
    id: "cross",
    group: "primary",
    label: "Cross-House",
    desc: "Horde ↔ Blackwater routes & Transmutes radar",
    keywords: "neutral booty bay arbitrage bw spreads transmutes"
  },
  {
    id: "sniper",
    group: "primary",
    label: "Sniper",
    desc: "Gear Snipes · 14d Dips · AH → DE · Rare Vendors",
    keywords: "boe underpriced disenchant dips rare spawns"
  },
  {
    id: "events",
    group: "primary",
    label: "Rep & Events",
    desc: "Durotar Supply & Logistics · Darkmoon Faire",
    keywords: "durotar supply crates writs favor dmf darkmoon cards"
  },
  {
    id: "timing",
    group: "primary",
    label: "Sell Timing",
    desc: "Weekly price heatmap, 24h clock & swing table",
    keywords: "best day hour seasonality peak sell"
  },
  {
    id: "goal",
    group: "utility",
    label: "Gold Goal",
    desc: "Character gold campaign & progress tracker",
    keywords: "mount target campaign plan"
  },
  {
    id: "ledger",
    group: "utility",
    label: "My Ledger",
    desc: "Realized P&L log & open bag inventory",
    keywords: "trades profit loss inventory history"
  },
  {
    id: "watchlist",
    group: "utility",
    label: "Watchlist",
    desc: "Starred items, price alerts & ignored items",
    keywords: "alerts notifications starred hidden"
  },
  {
    id: "lookup",
    group: "utility",
    label: "Item Lookup",
    desc: "Search all EU PvP items & 3-house prices",
    keywords: "catalog search price check"
  }
];

const QUICK_SUB_DESKS: DeskEntry[] = [
  {
    id: "opportunities",
    group: "primary",
    label: "Flips · All Vendor → AH",
    desc: "Full vendor-to-AH catalog & First Aid books",
    keywords: "opportunities all vendor manuals books"
  },
  {
    id: "reverse",
    group: "primary",
    label: "Flips · AH → Vendor",
    desc: "Buy below NPC sellback for 0% cut instant gold",
    keywords: "reverse sellback instant vendor 0%"
  }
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

  const { primaryMatches, utilityMatches } = useMemo(() => {
    const q = query.trim().toLowerCase();
    const pool = q ? [...DESKS, ...QUICK_SUB_DESKS] : DESKS;
    const matches = q
      ? pool.filter(
          v =>
            v.label.toLowerCase().includes(q) ||
            v.desc.toLowerCase().includes(q) ||
            v.keywords.toLowerCase().includes(q)
        )
      : pool;
    return {
      primaryMatches: matches.filter(m => m.group === "primary"),
      utilityMatches: matches.filter(m => m.group === "utility")
    };
  }, [query]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[10vh] px-4 bg-black/75 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="fv-panel w-full max-w-xl overflow-hidden border-[rgba(214,177,120,0.26)] shadow-[0_24px_54px_-12px_rgba(0,0,0,0.95),0_0_28px_-10px_rgba(95,185,238,0.28)]"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 px-3.5 h-11 border-b border-[rgba(214,177,120,0.16)] bg-[#0d0b09]">
          <Search className="w-4 h-4 text-[#f3c95f] shrink-0" />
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
            placeholder="Search any item, ID, or jump to a desk…"
            className="flex-1 bg-transparent text-xs text-[#f3e9d7] placeholder:text-[#6e6354] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-[#978a73] hover:text-[#f3e9d7] rounded cursor-pointer"
            aria-label="Close command palette"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[65vh] overflow-y-auto divide-y divide-[rgba(214,177,120,0.10)] bg-[#14100d]">
          {itemMatches.length > 0 && (
            <div className="p-1.5">
              <div className="font-ui px-2.5 py-1 text-[10px] font-semibold tracking-[0.12em] uppercase text-[#6e6354]">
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
                  className="w-full flex items-center justify-between gap-3 px-2.5 py-1.5 rounded-[6px] hover:bg-[rgba(214,177,120,0.07)] text-left transition-colors cursor-pointer"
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
                      <div className={`font-ui text-xs font-semibold truncate ${rarityTextClass(item.quality)}`}>
                        {item.name}
                      </div>
                      <div className="text-[11px] text-[#978a73]">
                        #{item.id} · {item.category}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0 text-right">
                    <div>
                      <div className="font-ui text-[10px] uppercase tracking-wider text-[#e0503f]">Horde</div>
                      <Money value={item.prices.horde?.floor} size="sm" />
                    </div>
                    <div>
                      <div className="font-ui text-[10px] uppercase tracking-wider text-[#f3c95f]">BW</div>
                      <Money value={item.prices.neutral?.floor} size="sm" />
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}

          {primaryMatches.length > 0 && (
            <div className="p-1.5">
              <div className="font-ui px-2.5 py-1 text-[10px] font-semibold tracking-[0.12em] uppercase text-[#6e6354]">
                Trading Desks
              </div>
              {primaryMatches.map(view => (
                <button
                  key={view.id}
                  type="button"
                  onClick={() => {
                    onSelectView(view.id);
                    onClose();
                  }}
                  className="w-full flex items-center justify-between gap-3 px-2.5 py-1.5 rounded-[6px] hover:bg-[rgba(214,177,120,0.07)] text-left transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="font-ui text-xs font-semibold text-[#f3e9d7]">{view.label}</div>
                    <div className="text-[11px] text-[#978a73] truncate">{view.desc}</div>
                  </div>
                  <ArrowRight className="w-3.5 h-3.5 text-[#6e6354] shrink-0" />
                </button>
              ))}
            </div>
          )}

          {utilityMatches.length > 0 && (
            <div className="p-1.5">
              <div className="font-ui px-2.5 py-1 text-[10px] font-semibold tracking-[0.12em] uppercase text-[#6e6354]">
                Tools & Ledger
              </div>
              {utilityMatches.map(view => (
                <button
                  key={view.id}
                  type="button"
                  onClick={() => {
                    onSelectView(view.id);
                    onClose();
                  }}
                  className="w-full flex items-center justify-between gap-3 px-2.5 py-1.5 rounded-[6px] hover:bg-[rgba(214,177,120,0.07)] text-left transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="font-ui text-xs font-semibold text-[#f3e9d7]">{view.label}</div>
                    <div className="text-[11px] text-[#978a73] truncate">{view.desc}</div>
                  </div>
                  <ArrowRight className="w-3.5 h-3.5 text-[#6e6354] shrink-0" />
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
              className="w-full flex items-center justify-between px-3.5 py-2.5 text-xs text-[#f3c95f] hover:bg-[#f3c95f]/10 cursor-pointer"
            >
              <span className="inline-flex items-center gap-2 font-ui font-medium">
                <Sparkles className="w-3.5 h-3.5" />
                Open Item Lookup for “{query.trim()}”
              </span>
              <kbd className="px-1.5 py-0.5 rounded bg-[#0d0b09] border border-[rgba(214,177,120,0.22)] text-[10px] text-[#978a73] font-mono-num">
                Enter
              </kbd>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
