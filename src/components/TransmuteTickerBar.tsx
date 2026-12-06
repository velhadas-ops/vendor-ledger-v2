import { useMemo } from "react";
import { ArrowRight, ChevronDown, ChevronUp, ShieldCheck } from "lucide-react";
import { CROSS_HOUSES } from "../domain/crossHouse.ts";
import type { CrossHouseDeal } from "../domain/types.ts";
import { useSessionState } from "../hooks/useSessionState.ts";
import { ItemIcon, rarityTextClass } from "./ItemIcon.tsx";
import { Money } from "./Money.tsx";

interface TransmuteTickerBarProps {
  deals: CrossHouseDeal[];
  loading: boolean;
  ignoredSet: ReadonlySet<number>;
  onOpenLookup: (query: string) => void;
  onOpenCrossHouse: () => void;
}

const MIN_BIG_ARB_COPPER = 20_000; // >= 2g net profit after house cut

export function TransmuteTickerBar({
  deals,
  loading,
  ignoredSet,
  onOpenLookup,
  onOpenCrossHouse
}: TransmuteTickerBarProps) {
  const [collapsed, setCollapsed] = useSessionState("ticker:collapsed", false);

  // Pull all realistic, non-ghost Horde <-> Blackwater arbitrage deals with >= 2g profit,
  // sorted strictly by highest net profit first (preferring verified real buyers when close).
  const bigArbs = useMemo(() => {
    const eligible = deals.filter(
      d =>
        !ignoredSet.has(d.id) &&
        (d.buyHouse === "horde" || d.sellHouse === "horde") &&
        d.sellability !== "ghost" &&
        d.profit >= MIN_BIG_ARB_COPPER &&
        d.demand >= 5 &&
        d.stockDays !== null &&
        d.stockDays <= 7
    );
    return eligible.sort(
      (a, b) =>
        b.profit - a.profit ||
        (b.sellability === "verified" ? 1 : 0) - (a.sellability === "verified" ? 1 : 0) ||
        b.demand - a.demand
    );
  }, [deals, ignoredSet]);

  // Fallback best spread if nothing is currently >= 2g (for clean status text)
  const bestSub2g = useMemo(() => {
    if (bigArbs.length > 0) return null;
    const candidates = deals
      .filter(
        d =>
          !ignoredSet.has(d.id) &&
          (d.buyHouse === "horde" || d.sellHouse === "horde") &&
          d.sellability !== "ghost" &&
          d.demand >= 5 &&
          d.stockDays !== null &&
          d.stockDays <= 7
      )
      .sort((a, b) => b.profit - a.profit);
    return candidates[0] ?? null;
  }, [deals, ignoredSet, bigArbs.length]);

  const topFour = bigArbs.slice(0, 4);
  const extraCount = Math.max(0, bigArbs.length - topFour.length);

  if (collapsed) {
    return (
      <div className="max-w-[1680px] w-full mx-auto px-4 sm:px-6 pt-3">
        <div
          className="px-4 py-2 rounded-[10px] border border-[#2f6e6e]/60 flex items-center justify-between gap-3 text-xs shadow-[0_8px_24px_rgba(0,0,0,0.4)]"
          style={{
            background: "linear-gradient(90deg, #0d2226 0%, #101f29 60%, #1a1b16 100%)"
          }}
        >
          <button
            type="button"
            onClick={() => setCollapsed(false)}
            className="inline-flex items-center gap-2 text-[#e6f2ef] hover:text-[#ffdf8e] cursor-pointer"
          >
            <span
              className={`w-2 h-2 rounded-full ${
                bigArbs.length > 0 ? "bg-[#7fd693] shadow-[0_0_8px_#7fd693]" : "bg-[#636c7b]"
              }`}
            />
            <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#ffe294]">
              Top ≥2g Horde ↔ Blackwater Arbs
            </span>
            {bigArbs.length > 0 && (
              <span className="px-1.5 py-0.5 rounded-full text-[10.5px] font-bold bg-[#7fd693]/18 text-[#9ee0ad] border border-[#7fd693]/40 tabular">
                {bigArbs.length} live
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setCollapsed(false)}
            className="text-xs font-semibold text-[#a7c8c7] hover:text-[#ffdf8e] inline-flex items-center gap-1 cursor-pointer"
          >
            <span>Expand</span>
            <ChevronDown className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-[1680px] w-full mx-auto px-4 sm:px-6 pt-3">
      <section
        aria-label="Top 2g+ Horde and Blackwater arbitrage opportunities"
        className="rounded-[12px] border border-[#2e6b6b]/60 border-t-2 border-t-[#f3c95f]/75 px-4 py-3.5 space-y-3 shadow-[0_14px_34px_rgba(0,0,0,0.48),inset_0_1px_0_rgba(127,214,147,0.14)]"
        style={{
          background:
            "radial-gradient(560px 220px at 0% 0%, rgba(46,160,140,0.22), transparent 68%), radial-gradient(480px 200px at 100% 0%, rgba(243,201,95,0.14), transparent 70%), linear-gradient(135deg, #0d2126 0%, #101e29 52%, #181a17 100%)"
        }}
      >
        {/* Clean Header Row */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2.5">
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                bigArbs.length > 0
                  ? "bg-[#7fd693] shadow-[0_0_10px_#7fd693]"
                  : "bg-[#636c7b]"
              }`}
            />
            <span className="text-[11.5px] font-bold uppercase tracking-[0.15em] text-[#ffe294]">
              Top Horde ↔ Blackwater Arbitrage (≥ 2g profit)
            </span>
            {bigArbs.length > 0 && (
              <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#7fd693]/18 text-[#a8ebb6] border border-[#7fd693]/45 tabular">
                {bigArbs.length} live {bigArbs.length === 1 ? "deal" : "deals"}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onOpenCrossHouse}
              className="px-2.5 py-1 rounded-[7px] text-xs font-semibold text-[#e2f1ef] bg-[#132b34]/90 border border-[#3a757e]/50 hover:border-[#f3c95f]/65 hover:text-[#ffe294] inline-flex items-center gap-1 cursor-pointer transition-colors"
            >
              <span>{extraCount > 0 ? `View all ${bigArbs.length} deals` : "Cross-house desk"}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setCollapsed(true)}
              aria-label="Collapse top arbitrage strip"
              className="p-1 rounded text-[#8eb3b5] hover:text-[#ffdf8e] hover:bg-white/[0.07] cursor-pointer"
            >
              <ChevronUp className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Fixed 4-Column Non-Scrolling Grid (No Scrollbar, Big Readable Cards) */}
        {loading && !deals.length ? (
          <div className="py-3 text-xs text-[#a5c2c4]">
            Checking live Horde, Blackwater, and Alliance snapshots for ≥ 2g arbitrage…
          </div>
        ) : topFour.length === 0 ? (
          <div className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[#a5c2c4]">
            <span>
              No verified Horde ↔ Blackwater spreads above <strong className="text-[#ffe294]">2g</strong> right now — auto-checking every 5 minutes.
            </span>
            {bestSub2g && (
              <span className="inline-flex items-center gap-1.5 text-[#dceae9]">
                <span>Closest right now:</span>
                <strong className="text-[#f3f1eb]">{bestSub2g.name}</strong>
                <Money value={bestSub2g.profit} sign="+" tone="positive" size="sm" />
              </span>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
            {topFour.map(deal => {
              const isHordeToBh = deal.sellHouse === "neutral";
              const verified = deal.sellability === "verified";
              return (
                <button
                  key={`${deal.id}-${deal.buyHouse}-${deal.sellHouse}`}
                  type="button"
                  data-item-id={deal.id}
                  data-item-name={deal.name}
                  data-item-quality={deal.quality}
                  data-item-icon={deal.icon}
                  onClick={() => onOpenLookup(deal.name)}
                  className={`group p-3 rounded-[9px] bg-[#0b1821]/90 border border-[#346974]/45 border-l-2 ${
                    isHordeToBh ? "border-l-[#f3c95f]" : "border-l-[#7fd693]"
                  } hover:border-[#f3c95f]/80 hover:bg-[#10222f] transition-all text-left cursor-pointer flex flex-col justify-between gap-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]`}
                >
                  {/* Top: Icon + Name + Highlighted Profit Callout */}
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <ItemIcon icon={deal.icon} quality={deal.quality} category={deal.category} size="sm" />
                      <div className="min-w-0">
                        <div
                          className={`font-ui text-[13.5px] font-semibold leading-snug truncate group-hover:text-white ${rarityTextClass(deal.quality)}`}
                        >
                          {deal.name}
                        </div>
                        <div className="flex items-center gap-1.5 text-[11px] mt-0.5 whitespace-nowrap">
                          <span className={deal.buyHouse === "horde" ? "text-[#f27160] font-semibold" : "text-[#f3c95f] font-semibold"}>
                            {deal.buyHouse === "neutral" ? "BH" : CROSS_HOUSES[deal.buyHouse]}
                          </span>
                          <ArrowRight className="w-3 h-3 text-[#6c9298] shrink-0" />
                          <span className={deal.sellHouse === "horde" ? "text-[#f27160] font-semibold" : "text-[#f3c95f] font-semibold"}>
                            {deal.sellHouse === "neutral" ? "BH" : CROSS_HOUSES[deal.sellHouse]}
                          </span>
                          {verified && (
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#8ce29f] ml-0.5">
                              <ShieldCheck className="w-3 h-3 shrink-0" />
                              <span>Verified</span>
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0 px-2 py-1 rounded-[7px] bg-[#7fd693]/12 border border-[#7fd693]/30">
                      <Money value={deal.profit} sign="+" tone="positive" size="md" />
                      <div className="text-[10px] font-mono-num text-[#a6d9b1] mt-0.5">
                        +{Math.round(deal.roi * 100)}% ROI
                      </div>
                    </div>
                  </div>

                  {/* Bottom: Clean Buy -> Sell Price Row */}
                  <div className="pt-2 border-t border-[#346974]/30 flex items-center justify-between gap-2 text-[11.5px]">
                    <div className="inline-flex items-center gap-1.5 text-[#bfd5d7]">
                      <span className="text-[10px] uppercase tracking-wider text-[#7ea4a9]">Buy</span>
                      <Money value={deal.buy} size="sm" />
                    </div>
                    <div className="inline-flex items-center gap-1.5 text-[#bfd5d7]">
                      <span className="text-[10px] uppercase tracking-wider text-[#7ea4a9]">
                        Sell ({isHordeToBh ? "−15%" : "−5%"})
                      </span>
                      <Money value={deal.resale} size="sm" />
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
