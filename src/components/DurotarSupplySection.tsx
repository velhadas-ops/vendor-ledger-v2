import { useMemo, useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  Compass,
  ExternalLink,
  MapPin,
  Package,
  Sparkles,
  Store
} from "lucide-react";
import { buildAuctionatorCappedShoppingList } from "../domain/csv.ts";
import {
  DUROTAR_STAGE_ROADMAP,
  DUROTAR_VENDOR_DIRECTORY,
  type DurotarStageId,
  type DurotarSupplyReport,
  type EvaluatedCraftsmanWrit
} from "../domain/durotarSupply.ts";
import type { WritTier } from "../domain/craftsmanWrits.ts";
import { useSessionState } from "../hooks/useSessionState.ts";
import { CopyButton } from "./CopyButton.tsx";
import { ItemIcon, rarityTextClass } from "./ItemIcon.tsx";
import { Money } from "./Money.tsx";
import { ProfitCell } from "./ProfitCell.tsx";

interface DurotarSupplySectionProps {
  report: DurotarSupplyReport;
  onOpenCraftingDurotar?: () => void;
}

type PatternFilter = "tradeable" | "all" | "30" | "60" | "90";

export function DurotarSupplySection({
  report,
  onOpenCraftingDurotar
}: DurotarSupplySectionProps) {
  const [stage, setStage] = useSessionState<DurotarStageId>("durotar:stage", "neutral-start");
  const [legacyBonus, setLegacyBonus] = useSessionState<boolean>("durotar:legacy10", true);
  const [maxCrateLevel, setMaxCrateLevel] = useSessionState<number>("durotar:maxLv", 60);
  const [crateSort, setCrateSort] = useSessionState<"empty" | "favor">("durotar:crateSort", "empty");
  const [showAllCrates, setShowAllCrates] = useState(false);
  const [expandedCrateId, setExpandedCrateId] = useState<number | null>(null);
  const [writTier, setWritTier] = useSessionState<"all" | WritTier>("durotar:writTier", "all");
  const [writSort, setWritSort] = useSessionState<"netRep" | "gross" | "best">("durotar:writSort", "netRep");
  const [writQuery, setWritQuery] = useState("");
  const [showAllWrits, setShowAllWrits] = useState(false);
  const [patternFilter, setPatternFilter] = useSessionState<PatternFilter>("durotar:patFilter", "tradeable");
  const [patternQuery, setPatternQuery] = useState("");

  const activeStage =
    DUROTAR_STAGE_ROADMAP.find(s => s.id === stage) ?? DUROTAR_STAGE_ROADMAP[0];

  const firstCrateRep = legacyBonus ? 2200 : 2000;
  const remainingToFriendly = 3000 - firstCrateRep;
  const receiptRep = legacyBonus ? 55 : 50;
  const receiptsToHonored = Math.ceil(6000 / receiptRep);
  const favorToHonored = receiptsToHonored * 15;
  const receiptsCrateCost = legacyBonus
    ? report.forgedReceiptCrateCost110
    : report.forgedReceiptCrateCost120;

  const crateShoppingList = useMemo(() => {
    const picks = report.cheapestEmptyCrates.slice(0, 6);
    if (!picks.length) return "";
    return buildAuctionatorCappedShoppingList(
      "VL Cheap Empty Waylaid Crates",
      picks.map(c => ({
        name: c.name,
        maxPriceCopper: Math.max(100, Math.round(c.floor * 1.25)),
        quantity: 20
      }))
    );
  }, [report.cheapestEmptyCrates]);

  const buildWritBundleShoppingList = (title: string, picks: readonly EvaluatedCraftsmanWrit[]) => {
    const items: { name: string; maxPriceCopper: number; quantity: number }[] = [];
    for (const w of picks) {
      if (w.writFloor !== null) {
        items.push({
          name: w.writName,
          maxPriceCopper: Math.max(100, Math.round(w.writFloor * 1.25)),
          quantity: 1
        });
      }
      if (w.itemFloor !== null) {
        items.push({
          name: w.reqItemName,
          maxPriceCopper: Math.max(50, Math.round(w.itemFloor * 1.2)),
          quantity: w.reqQty
        });
      }
    }
    return items.length ? buildAuctionatorCappedShoppingList(title, items) : "";
  };

  const buyableWrits = useMemo(
    () => report.evaluatedWrits.filter(w => w.grossBuyCost !== null),
    [report.evaluatedWrits]
  );

  const filteredWrits = useMemo(() => {
    const q = writQuery.trim().toLowerCase();
    const list = report.evaluatedWrits.filter(w => {
      if (w.writFloor === null && w.grossBestCost === null) return false;
      if (writTier !== "all" && w.tier !== writTier) return false;
      if (
        q &&
        !w.reqItemName.toLowerCase().includes(q) &&
        !(w.zone || "").toLowerCase().includes(q) &&
        !(w.npc || "").toLowerCase().includes(q) &&
        !w.professions.some(p => p.toLowerCase().includes(q))
      ) {
        return false;
      }
      return true;
    });
    const sorted = [...list];
    sorted.sort((a, b) => {
      if (writSort === "gross") {
        return (a.grossBuyCost ?? Infinity) - (b.grossBuyCost ?? Infinity) || a.reqItemName.localeCompare(b.reqItemName);
      }
      if (writSort === "best") {
        return (
          (a.copperPerRepBestNet ?? Infinity) - (b.copperPerRepBestNet ?? Infinity) ||
          (a.grossBestCost ?? Infinity) - (b.grossBestCost ?? Infinity)
        );
      }
      return (
        (a.copperPerRepBuyNet ?? Infinity) - (b.copperPerRepBuyNet ?? Infinity) ||
        (a.grossBuyCost ?? Infinity) - (b.grossBuyCost ?? Infinity)
      );
    });
    return sorted;
  }, [report.evaluatedWrits, writTier, writSort, writQuery]);

  const writShoppingList = useMemo(
    () => buildWritBundleShoppingList("VL Top Writs + Quest Items", filteredWrits.filter(w => w.grossBuyCost !== null).slice(0, 8)),
    [filteredWrits]
  );

  const filteredForgeryRoutes = useMemo(
    () => report.forgeryLoopRoutes.filter(r => r.reqLevel <= maxCrateLevel),
    [report.forgeryLoopRoutes, maxCrateLevel]
  );

  const sortedCrates = useMemo(() => {
    const list = [...report.cheapestEmptyCrates];
    if (crateSort === "favor") {
      list.sort(
        (a, b) =>
          (a.bestFill?.copperPerFavor ?? Infinity) - (b.bestFill?.copperPerFavor ?? Infinity) ||
          a.floor - b.floor
      );
    }
    return list;
  }, [report.cheapestEmptyCrates, crateSort]);

  const bestForgery = filteredForgeryRoutes[0] ?? null;
  const bestForgeryShoppingList = useMemo(() => {
    if (!bestForgery) return "";
    const sacrifice = report.cheapestEmptyCrates[0];
    const items = [
      {
        name: bestForgery.fillItemName,
        maxPriceCopper: Math.max(50, Math.round(bestForgery.fillUnitFloor * 1.15)),
        quantity: bestForgery.fillQtyPerReceipt * 10
      },
      {
        name: bestForgery.crateName,
        maxPriceCopper: Math.max(100, Math.round(bestForgery.crateFloor * 1.25)),
        quantity: Math.max(1, Math.ceil(bestForgery.cratesPerReceipt * 10))
      }
    ];
    if (sacrifice && sacrifice.id !== bestForgery.crateId) {
      items.push({
        name: sacrifice.name,
        maxPriceCopper: Math.max(100, Math.round(sacrifice.floor * 1.25)),
        quantity: 10
      });
    }
    return buildAuctionatorCappedShoppingList("VL Forgery Loop (10x Receipts)", items);
  }, [bestForgery, report.cheapestEmptyCrates]);

  const filteredPatterns = useMemo(() => {
    const q = patternQuery.trim().toLowerCase();
    return report.tailoringPatterns.filter(p => {
      if (patternFilter === "tradeable" && !p.tradeable) return false;
      if (patternFilter === "30" && p.favorCost !== 30) return false;
      if (patternFilter === "60" && p.favorCost !== 60) return false;
      if (patternFilter === "90" && p.favorCost !== 90) return false;
      if (q && !p.name.toLowerCase().includes(q) && !p.slot.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [report.tailoringPatterns, patternFilter, patternQuery]);

  const tradeableCount = useMemo(
    () => report.tailoringPatterns.filter(p => p.tradeable).length,
    [report.tailoringPatterns]
  );

  return (
    <div className="space-y-4">
      {/* 1. Interactive "What Do I Do Next?" Rep Stage Roadmap */}
      <section className="fv-panel p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-[#c9a36b]">
              DUROTAR SUPPLY &amp; LOGISTICS · HORDE REP ROADMAP
            </div>
            <h2 className="font-display text-lg font-bold text-[#f1efe9] mt-0.5">
              What to do next for Tailoring &amp; Horde vendors
            </h2>
            <p className="text-xs text-[#909aa8] mt-1 max-w-[74ch]">
              Pick your current reputation stage below to see the exact next step, waypoints, and live EU PvP Horde AH prices.
              Remember the core rule: <strong className="text-[#ffdf8e]">Waylaid Crates</strong> give <strong className="text-[#ffdf8e]">Merchant's Favor</strong> (currency), while <strong className="text-[#9ee0ad]">Craftsman's Writs</strong> (and Friendly Forged Receipts) give <strong className="text-[#9ee0ad]">Reputation</strong>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="fv-inset px-3 py-1.5 rounded-[8px] inline-flex items-center gap-2 text-xs text-[#c5cbd6] cursor-pointer">
              <input
                type="checkbox"
                checked={legacyBonus}
                onChange={e => setLegacyBonus(e.target.checked)}
                className="accent-[#f3c95f] w-3.5 h-3.5 cursor-pointer"
              />
              <span>+10% Legacy Rep Bonus</span>
            </label>
            <a
              href="https://www.wowhead.com/forever/guide/durotar-supply-and-logistics-reputation-professions"
              target="_blank"
              rel="noopener noreferrer"
              className="fv-btn-ghost h-8 px-2.5 rounded-[8px] text-xs font-semibold inline-flex items-center gap-1.5 text-[#c9a36b]"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Wowhead Guide
            </a>
          </div>
        </div>

        {/* Stage selector pills */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          {DUROTAR_STAGE_ROADMAP.map(s => {
            const active = s.id === activeStage.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setStage(s.id)}
                className={`px-3 py-2 rounded-[8px] text-left transition-colors cursor-pointer border ${
                  active
                    ? "fv-pill-active"
                    : "bg-[#12161e] border-[rgba(168,186,206,0.16)] text-[#c5cbd6] hover:border-[rgba(243,201,95,0.38)]"
                }`}
              >
                <div className="text-[11.5px] font-bold leading-tight">{s.shortLabel}</div>
                <div className="text-[10px] text-[#909aa8] mt-0.5 truncate">{s.repRange}</div>
              </button>
            );
          })}
        </div>

        {/* Active stage actionable briefing */}
        <div className="fv-inset rounded-[10px] p-4 space-y-3 border border-[rgba(243,201,95,0.22)]">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-[#ffdf8e]">
                NEXT STEP · {activeStage.repRange}
              </div>
              <div className="font-ui text-[15px] font-bold text-[#f1efe9] mt-0.5">
                {activeStage.title}
              </div>
              <p className="text-xs text-[#9ee0ad] mt-1 font-medium">{activeStage.nextAction}</p>
            </div>
            {activeStage.waypoint && (
              <CopyButton text={activeStage.waypoint} label="Copy /way" size="sm" />
            )}
          </div>

          <ul className="space-y-1.5 text-xs text-[#c5cbd6]">
            {activeStage.bullets.map((b, i) => (
              <li key={i} className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#8fd494] shrink-0 mt-0.5" />
                <span>{b}</span>
              </li>
            ))}
          </ul>

          {/* Live dynamic math strip for the selected stage */}
          <div className="pt-2 border-t border-[rgba(168,186,206,0.12)] grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
            <div className="rounded-[8px] bg-[#0c1017] border border-[rgba(168,186,206,0.12)] px-3 py-2">
              <div className="text-[10px] font-bold uppercase tracking-[0.1em] text-[#909aa8]">
                1ST CRATE → FRIENDLY GAP
              </div>
              <div className="text-[#f1efe9] font-bold mt-0.5 tabular">
                +{firstCrateRep.toLocaleString()} rep → {remainingToFriendly.toLocaleString()} left
              </div>
              <div className="text-[10.5px] text-[#667080]">
                ~{Math.ceil(remainingToFriendly / (legacyBonus ? 220 : 200))} Artisan or{" "}
                {Math.ceil(remainingToFriendly / (legacyBonus ? 138 : 125))} Expert writs
              </div>
            </div>

            <div className="rounded-[8px] bg-[#0c1017] border border-[rgba(168,186,206,0.12)] px-3 py-2">
              <div className="text-[10px] font-bold uppercase tracking-[0.1em] text-[#909aa8]">
                FRIENDLY → HONORED (RECEIPTS)
              </div>
              <div className="text-[#ffdf8e] font-bold mt-0.5 tabular">
                {receiptsToHonored} crates · {favorToHonored.toLocaleString()} Favor
              </div>
              <div className="text-[10.5px] text-[#667080] flex items-center gap-1">
                <span>Empty crate cost:</span>
                {receiptsCrateCost !== null ? (
                  <Money value={receiptsCrateCost} />
                ) : (
                  <span>—</span>
                )}
              </div>
            </div>

            <div className="rounded-[8px] bg-[#0c1017] border border-[rgba(168,186,206,0.12)] px-3 py-2">
              <div className="text-[10px] font-bold uppercase tracking-[0.1em] text-[#909aa8]">
                IN-GAME ADDON COMPANION
              </div>
              <div className="text-[#9ee0ad] font-bold mt-0.5">Waylaid &amp; Writs (CurseForge)</div>
              <div className="text-[10.5px] text-[#667080]">
                Zone-bundled writ turn-ins, coin pouch est. &amp; 1-click bag combine
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 1b. Live Forgery Loop Calculator (All 30 Waylaid Crates: Fill -> 15 Favor -> Forged Receipt = 50/55 Rep) */}
      {report.forgeryLoopRoutes.length > 0 && (
        <section className="fv-panel overflow-hidden border-[rgba(143,212,148,0.28)]">
          <div className="px-4 py-3.5 border-b border-[rgba(168,186,206,0.12)] flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#9ee0ad]">
                AFTER FRIENDLY · ZERO-TRAVEL FORGERY LOOP (ALL 30 CRATES)
              </div>
              <h3 className="font-ui text-sm font-bold text-[#f1efe9] mt-0.5">
                Cheapest Fill Mats → 15 Favor → Forged Receipt (+{receiptRep} Rep)
              </h3>
              <p className="text-xs text-[#909aa8] mt-0.5">
                Ranks all 30 Waylaid Crates (Apprentice 5/10F → Artisan 20/40F) by cheapest gold per 15 Favor + 1 throwaway empty crate for <strong className="text-[#9ee0ad]">+{receiptRep} rep</strong>.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <div className="fv-inset rounded-[8px] p-0.5 inline-flex items-center gap-0.5">
                {(
                  [
                    [60, "All (Lv 35+)"],
                    [20, "Lv 20+"],
                    [10, "Lv 10+"]
                  ] as const
                ).map(([lv, label]) => (
                  <button
                    key={lv}
                    type="button"
                    onClick={() => setMaxCrateLevel(lv)}
                    className={`h-7 px-2 rounded-[6px] text-[11px] font-semibold cursor-pointer ${
                      maxCrateLevel === lv ? "fv-pill-active" : "text-[#909aa8] hover:text-[#f1efe9]"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {bestForgery && bestForgeryShoppingList && (
                <CopyButton
                  text={bestForgeryShoppingList}
                  label={`Copy Best (${bestForgery.fillItemName})`}
                  size="sm"
                />
              )}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse min-w-[700px]">
              <thead>
                <tr className="fv-table-head text-[10.5px] font-bold uppercase tracking-[0.12em] text-[#909aa8]">
                  <th className="py-2.5 pl-4 pr-2 text-left">CRATE + FILL BUNDLE (FOR 15 FAVOR)</th>
                  <th className="py-2.5 px-2 text-right w-[105px]">MAT / EA</th>
                  <th className="py-2.5 px-2 text-right w-[120px]">15 FAVOR COST</th>
                  <th className="py-2.5 px-2 text-right w-[125px]">COST / +{receiptRep} REP</th>
                  <th className="py-2.5 pl-2 pr-4 text-right w-[155px]">
                    FRIENDLY → HONORED ({receiptsToHonored}×)
                  </th>
                </tr>
              </thead>
              <tbody>
                {filteredForgeryRoutes.slice(0, 10).map((r, idx) => (
                  <tr key={`${r.crateId}-${r.fillItemId}`} className={`fv-row text-xs ${idx === 0 ? "bg-[#8fd494]/[0.05]" : ""}`}>
                    <td className="py-2 pl-4 pr-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        {idx === 0 && (
                          <span className="px-1.5 py-[1px] rounded-[4px] text-[9.5px] font-bold bg-[#8fd494]/18 text-[#9ee0ad] border border-[#8fd494]/40">
                            CHEAPEST
                          </span>
                        )}
                        <span className="font-semibold text-[#f1efe9]">
                          {r.fillQtyPerCrate}× {r.fillItemName}
                        </span>
                        <span className="text-[11px] text-[#667080]">
                          in {r.crateName.replace(/^Waylaid Crate:\s*/i, "")} ({r.favorPerCrate}F · Lv {r.reqLevel})
                        </span>
                      </div>
                    </td>
                    <td className="py-2 px-2 text-right">
                      <Money value={r.fillUnitFloor} />
                    </td>
                    <td className="py-2 px-2 text-right">
                      <Money value={r.costPer15Favor} />
                    </td>
                    <td className="py-2 px-2 text-right font-semibold">
                      <Money value={r.costPerReceipt} tone={idx === 0 ? "positive" : "default"} />
                    </td>
                    <td className="py-2 pl-2 pr-4 text-right font-bold">
                      <Money
                        value={legacyBonus ? r.costToHonoredLegacy : r.costToHonoredBase}
                        tone={idx === 0 ? "gold" : "default"}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* 1c. Best Craftsman's Writs & Quest Items to Buy (All 150 Writs priced: Writ + Quest Item - Coin Pouch) */}
      {buyableWrits.length > 0 && (
        <section id="craftsman-writs-table" className="fv-panel overflow-hidden border-[rgba(243,201,95,0.28)]">
          <div className="px-4 py-3.5 border-b border-[rgba(168,186,206,0.12)] flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#ffdf8e]">
                BEST QUEST ITEMS TO BUY · ALL {report.evaluatedWrits.length} CRAFTSMAN&apos;S WRITS
              </div>
              <h3 className="font-ui text-sm font-bold text-[#f1efe9] mt-0.5">
                Cheapest Craftsman&apos;s Writs + Required Quest Items (No Profession Required)
              </h3>
              <p className="text-xs text-[#909aa8] mt-0.5 max-w-[82ch]">
                Prices <strong className="text-[#f1efe9]">BOTH the Writ + its exact Quest Item qty</strong> on live Horde AH (and compares against crafting it yourself), then subtracts the guaranteed Coin Pouch (~35s / 75s / 1.5g) to rank true net copper per rep.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {writShoppingList && (
                <CopyButton text={writShoppingList} label="Copy Top 8 (Writs + Items)" size="sm" />
              )}
            </div>
          </div>

          {/* Best Multi-Writ Zone Turn-In Bundles */}
          {report.writZoneBundles.length > 0 && (
            <div className="px-4 py-3 border-b border-[rgba(168,186,206,0.1)] bg-[#0c1017]/60 space-y-2">
              <div className="flex items-center justify-between gap-2 text-[10.5px]">
                <span className="font-bold uppercase tracking-[0.12em] text-[#9ee0ad]">
                  Best 1-Trip Zone Bundles (Fly Once · Turn In 2–5 Cheap Writs)
                </span>
                <span className="text-[#667080]">Click a zone to filter the table below</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                {report.writZoneBundles.slice(0, 4).map(bundle => {
                  const repGain = legacyBonus ? Math.round(bundle.totalRepBase * 1.1) : bundle.totalRepBase;
                  const netPerRep = repGain > 0 ? Math.round(bundle.totalNetBuyCost / repGain) : 0;
                  const bundleAh = buildWritBundleShoppingList(`VL ${bundle.zone} Writs`, bundle.writs);
                  return (
                    <div
                      key={bundle.zone}
                      className="rounded-[8px] p-2.5 bg-[#10151e] border border-[rgba(168,186,206,0.14)] hover:border-[rgba(243,201,95,0.38)] flex flex-col justify-between gap-2"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-1.5">
                          <button
                            type="button"
                            onClick={() => setWritQuery(writQuery.toLowerCase() === bundle.zone.toLowerCase() ? "" : bundle.zone)}
                            className="font-ui text-xs font-bold text-[#f1efe9] hover:text-[#ffdf8e] text-left truncate cursor-pointer"
                          >
                            {bundle.zone}
                          </button>
                          <span className="px-1.5 py-[1px] rounded-[4px] text-[9.5px] font-bold bg-[#8fd494]/16 text-[#9ee0ad] border border-[#8fd494]/35 shrink-0 tabular">
                            {bundle.writs.length} writs · +{repGain}r
                          </span>
                        </div>
                        <div className="text-[10.5px] text-[#909aa8] mt-1 truncate" title={bundle.writs.map(w => w.reqItemName).join(", ")}>
                          {bundle.writs.map(w => w.reqItemName).join(" · ")}
                        </div>
                        <div className="text-[10.5px] text-[#c5cbd6] mt-1 flex items-center gap-1.5 flex-wrap">
                          <span>Net:</span>
                          {bundle.totalNetBuyCost <= 0 ? (
                            <span className="font-bold text-[#9ee0ad]">
                              +<Money value={Math.abs(bundle.totalNetBuyCost)} tone="positive" /> profit
                            </span>
                          ) : (
                            <Money value={bundle.totalNetBuyCost} tone="gold" />
                          )}
                          <span className="text-[#667080]">
                            ({(netPerRep / 100).toFixed(1)}s/rep)
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-1.5 pt-1.5 border-t border-[rgba(168,186,206,0.1)]">
                        {bundle.waypointMacro ? (
                          <CopyButton text={bundle.waypointMacro} label="/way" size="sm" />
                        ) : (
                          <span />
                        )}
                        {bundleAh && <CopyButton text={bundleAh} label="Copy AH" size="sm" />}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Filter & Sort Toolbar */}
          <div className="px-4 py-2.5 border-b border-[rgba(168,186,206,0.1)] flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ["all", `All Tiers (${buyableWrits.length})`],
                  ["Artisan", `Artisan (+${legacyBonus ? 220 : 200}r)`],
                  ["Expert", `Expert (+${legacyBonus ? 138 : 125}r)`],
                  ["Journeyman", `Journeyman (+${legacyBonus ? 82 : 75}r)`]
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setWritTier(k)}
                  className={`h-7 px-2.5 rounded-[7px] text-xs font-semibold cursor-pointer ${
                    writTier === k ? "fv-pill-active" : "fv-pill"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="fv-inset rounded-[7px] p-0.5 inline-flex items-center text-[11px]">
                {(
                  [
                    ["netRep", "Best g/Rep (Net)"],
                    ["gross", "Lowest Buy Cost"],
                    ["best", "Incl. Self-Craft"]
                  ] as const
                ).map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setWritSort(k)}
                    className={`px-2 py-0.5 rounded-[5px] font-semibold cursor-pointer ${
                      writSort === k ? "fv-pill-active" : "text-[#909aa8] hover:text-[#f1efe9]"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <input
                type="search"
                value={writQuery}
                onChange={e => setWritQuery(e.target.value)}
                placeholder="Filter item, zone, NPC…"
                className="fv-inset rounded-[7px] h-7 px-2.5 text-xs text-[#f1efe9] placeholder:text-[#667080] focus:outline-none w-44"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse min-w-[820px]">
              <thead>
                <tr className="fv-table-head text-[10.5px] font-bold uppercase tracking-[0.12em] text-[#909aa8]">
                  <th className="py-2.5 pl-4 pr-2 text-left">WRIT &amp; REQUIRED QUEST ITEM</th>
                  <th className="py-2.5 px-2 text-right w-[90px]">WRIT AH</th>
                  <th className="py-2.5 px-2 text-right w-[125px]">QUEST ITEM</th>
                  <th className="py-2.5 px-2 text-right w-[140px]">TOTAL → NET (-POUCH)</th>
                  <th className="py-2.5 px-2 text-right w-[112px]">REP · NET/REP</th>
                  <th className="py-2.5 pl-2 pr-4 text-right w-[190px]">TURN-IN NPC &amp; /WAY</th>
                </tr>
              </thead>
              <tbody>
                {(showAllWrits ? filteredWrits : filteredWrits.slice(0, 15)).map((w, idx) => {
                  const repGain = legacyBonus ? Math.round(w.rep * 1.1) : w.rep;
                  const netCost = writSort === "best" ? w.netBestCost : w.netBuyCost;
                  const grossCost = writSort === "best" ? w.grossBestCost : w.grossBuyCost;
                  const netPerRep = netCost !== null && repGain > 0 ? netCost / repGain : null;
                  const craftCheaper =
                    w.craftItemTotal !== null &&
                    w.ahItemTotal !== null &&
                    w.craftItemTotal < w.ahItemTotal - 500;
                  const singleList = buildWritBundleShoppingList(`VL ${w.reqItemName}`, [w]);
                  return (
                    <tr
                      key={w.writId}
                      className={`fv-row text-xs ${idx < 3 && !writQuery ? "bg-[#f3c95f]/[0.035]" : ""}`}
                    >
                      <td className="py-2 pl-4 pr-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <ItemIcon icon={w.itemIcon || w.icon} quality={w.quality} size="sm" />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-semibold text-[#f1efe9] truncate">
                                {w.reqQty > 1 ? `${w.reqQty}× ` : ""}
                                {w.reqItemName}
                              </span>
                              <span
                                className={`px-1.5 py-[1px] rounded-[4px] text-[9.5px] font-bold border ${
                                  w.tier === "Artisan"
                                    ? "bg-[#b589f7]/14 text-[#e4c2ff] border-[#b589f7]/35"
                                    : w.tier === "Expert"
                                      ? "bg-[#4f93ea]/14 text-[#8cc0fb] border-[#4f93ea]/35"
                                      : "bg-[#8fd494]/14 text-[#9ee0ad] border-[#8fd494]/35"
                                }`}
                              >
                                {w.tier}
                              </span>
                              {w.reqQty > 1 && (
                                <span className="px-1 py-[1px] rounded-[4px] text-[9.5px] font-bold bg-[#f3c95f]/15 text-[#ffdf8e]">
                                  Qty {w.reqQty}
                                </span>
                              )}
                            </div>
                            <div className="text-[10.5px] text-[#667080]">
                              {w.professions.join(" / ") || "Crafted"} · {w.writQty} writs · {w.itemQty} items on AH
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-2 px-2 text-right whitespace-nowrap">
                        <Money value={w.writFloor} emptyText="Unlisted" />
                      </td>
                      <td className="py-2 px-2 text-right whitespace-nowrap">
                        <div>
                          <Money value={w.ahItemTotal} emptyText="Unlisted" />
                        </div>
                        {craftCheaper && w.craftItemTotal !== null && (
                          <div className="text-[10px] text-[#9ee0ad] tabular">
                            Craft: <Money value={w.craftItemTotal} size="sm" tone="positive" />
                          </div>
                        )}
                      </td>
                      <td className="py-2 px-2 text-right whitespace-nowrap">
                        {grossCost !== null && netCost !== null ? (
                          <div>
                            <div className="text-[10.5px] text-[#909aa8]">
                              <Money value={grossCost} size="sm" tone="muted" /> gross
                            </div>
                            <div className="font-bold">
                              {netCost <= 0 ? (
                                <span className="text-[#9ee0ad]">
                                  +<Money value={Math.abs(netCost)} tone="positive" /> net
                                </span>
                              ) : (
                                <Money value={netCost} tone={netCost <= 5000 ? "positive" : "default"} />
                              )}
                            </div>
                          </div>
                        ) : (
                          <span className="text-[#667080]">—</span>
                        )}
                      </td>
                      <td className="py-2 px-2 text-right whitespace-nowrap tabular">
                        <div className="font-semibold text-[#9ee0ad]">+{repGain} rep</div>
                        <div className="text-[10.5px] text-[#909aa8]">
                          {netPerRep !== null
                            ? netPerRep <= 0
                              ? "Free / profit"
                              : `${(netPerRep / 100).toFixed(1)}s/rep`
                            : "—"}
                        </div>
                      </td>
                      <td className="py-2 pl-2 pr-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <div className="text-right min-w-0">
                            <div className="text-[11px] font-semibold text-[#f1efe9] truncate max-w-[118px]" title={`${w.npc ?? "Unknown"} (${w.zone ?? "—"})`}>
                              {w.zone || "High-tier"}
                            </div>
                            <div className="text-[10px] text-[#667080] truncate max-w-[118px]" title={w.npc ?? ""}>
                              {w.npc || "—"}
                            </div>
                          </div>
                          {w.waypoint && <CopyButton text={w.waypoint} label="/way" size="sm" />}
                          {singleList && <CopyButton text={singleList} label="AH" size="sm" />}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {!filteredWrits.length && (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-xs text-[#667080]">
                      No Craftsman&apos;s Writs match this filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="px-4 py-2.5 border-t border-[rgba(168,186,206,0.1)] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#909aa8]">
            <span>
              Coin Pouch est.: Journeyman ~35s · Expert ~75s · Artisan ~1g 50s · 24h CD per unique writ
            </span>
            {filteredWrits.length > 15 && (
              <button
                type="button"
                onClick={() => setShowAllWrits(s => !s)}
                className="text-[#ffdf8e] hover:underline font-semibold cursor-pointer"
              >
                {showAllWrits ? "Show top 15" : `Show all ${filteredWrits.length} writs`}
              </button>
            )}
          </div>
        </section>
      )}

      {/* 2. Live Horde AH Market Trackers: Empty Crates · Orgrimmar City Cloth */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Cheapest Empty Waylaid Crates + Cheapest Fill Item for Each Crate */}
        <section className="fv-panel p-4 flex flex-col justify-between gap-3">
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Package className="w-4 h-4 text-[#f3c95f]" />
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#f1efe9]">
                    Cheapest Crates &amp; Fill Items
                  </div>
                  <div className="text-[10.5px] text-[#667080]">
                    {report.totalCratesListed} listed · click any crate for all fills
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <div className="fv-inset rounded-[6px] p-0.5 inline-flex items-center text-[10px]">
                  <button
                    type="button"
                    onClick={() => setCrateSort("empty")}
                    className={`px-1.5 py-0.5 rounded-[4px] font-semibold cursor-pointer ${
                      crateSort === "empty" ? "fv-pill-active" : "text-[#909aa8]"
                    }`}
                  >
                    Empty
                  </button>
                  <button
                    type="button"
                    onClick={() => setCrateSort("favor")}
                    className={`px-1.5 py-0.5 rounded-[4px] font-semibold cursor-pointer ${
                      crateSort === "favor" ? "fv-pill-active" : "text-[#909aa8]"
                    }`}
                  >
                    g/Favor
                  </button>
                </div>
                {crateShoppingList && (
                  <CopyButton text={crateShoppingList} label="Copy AH" size="sm" />
                )}
              </div>
            </div>

            <div className="divide-y divide-[rgba(168,186,206,0.08)] text-xs">
              {(showAllCrates ? sortedCrates : sortedCrates.slice(0, 8)).map(c => {
                const open = expandedCrateId === c.id;
                const best = c.bestFill;
                return (
                  <div key={c.id} className="py-1.5">
                    <button
                      type="button"
                      onClick={() => setExpandedCrateId(open ? null : c.id)}
                      className="w-full text-left flex items-start justify-between gap-2 cursor-pointer group"
                    >
                      <div className="flex items-start gap-2 min-w-0">
                        <ItemIcon icon={c.icon} quality={c.quality} size="sm" />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className={`truncate font-semibold ${rarityTextClass(c.quality)}`}>
                              {c.name.replace(/^Waylaid Crate:\s*/i, "")}
                            </span>
                            {c.favorPerCrate && (
                              <span className="px-1 py-[1px] rounded-[4px] text-[9.5px] font-bold bg-[#f3c95f]/14 text-[#ffdf8e] border border-[#f3c95f]/30 shrink-0">
                                {c.favorPerCrate}F
                              </span>
                            )}
                          </div>
                          {best && best.totalFillCost !== null ? (
                            <div className="text-[10.5px] text-[#9ee0ad] truncate mt-0.5">
                              Fill: <span className="font-semibold">{best.qty}× {best.itemName}</span>{" "}
                              <span className="text-[#909aa8]">(</span>
                              <Money value={best.totalFillCost} />
                              <span className="text-[#909aa8]">)</span>
                            </div>
                          ) : (
                            <div className="text-[10.5px] text-[#667080] mt-0.5">
                              {c.qty.toLocaleString()} empty listed
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="text-right shrink-0 flex items-start gap-1">
                        <div>
                          <Money value={c.floor} />
                          <div className="text-[10px] text-[#667080] tabular">
                            {best?.copperPerFavor ? (
                              <>
                                <Money value={best.copperPerFavor} />/F
                              </>
                            ) : (
                              `${c.qty.toLocaleString()} listed`
                            )}
                          </div>
                        </div>
                        <ChevronDown
                          className={`w-3.5 h-3.5 text-[#667080] mt-0.5 transition-transform ${
                            open ? "rotate-180 text-[#ffdf8e]" : ""
                          }`}
                        />
                      </div>
                    </button>

                    {open && c.fillOptions && c.fillOptions.length > 0 && (
                      <div className="mt-2 ml-7 p-2 rounded-[7px] bg-[#0c1017] border border-[rgba(168,186,206,0.14)] space-y-1">
                        <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-[0.08em] text-[#909aa8] pb-1 border-b border-[rgba(168,186,206,0.08)]">
                          <span>All fill bundles (pick 1)</span>
                          {best && best.unitFloor && (
                            <CopyButton
                              text={buildAuctionatorCappedShoppingList(`VL Fill ${c.name.replace(/^Waylaid Crate:\s*/i, "")}`, [
                                { name: c.name, maxPriceCopper: Math.max(100, Math.round(c.floor * 1.25)), quantity: 5 },
                                { name: best.itemName, maxPriceCopper: Math.max(50, Math.round(best.unitFloor * 1.15)), quantity: best.qty * 5 }
                              ])}
                              label="Copy 5×"
                              size="sm"
                            />
                          )}
                        </div>
                        {c.fillOptions.map((opt, idx) => (
                          <div
                            key={opt.itemId}
                            className={`flex items-center justify-between gap-2 text-[11px] ${
                              idx === 0 ? "text-[#9ee0ad] font-semibold" : "text-[#c5cbd6]"
                            }`}
                          >
                            <span className="truncate">
                              {opt.qty}× {opt.itemName}
                              {idx === 0 ? " ★" : ""}
                            </span>
                            <span className="shrink-0 tabular">
                              {opt.totalFillCost !== null ? (
                                <Money value={opt.totalFillCost} />
                              ) : (
                                <span className="text-[#667080]">Unlisted</span>
                              )}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
              {!sortedCrates.length && (
                <div className="py-6 text-center text-[#667080]">Loading Horde crates…</div>
              )}
            </div>
          </div>

          <div className="pt-2 border-t border-[rgba(168,186,206,0.1)] flex items-center justify-between gap-2 text-[10.5px] text-[#909aa8]">
            <span>Green: 10–40F · White: 5–20F</span>
            {sortedCrates.length > 8 && (
              <button
                type="button"
                onClick={() => setShowAllCrates(s => !s)}
                className="text-[#ffdf8e] hover:underline font-semibold cursor-pointer"
              >
                {showAllCrates ? "Show top 8" : `Show all ${sortedCrates.length}`}
              </button>
            )}
          </div>
        </section>

        {/* Orgrimmar City Rep Cloth Cost (Honored -10% Discount) */}
        <section className="fv-panel p-4 flex flex-col justify-between gap-3">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Store className="w-4 h-4 text-[#e0503f]" />
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#f1efe9]">
                    Orgrimmar City Cloth (−10%)
                  </div>
                  <div className="text-[10.5px] text-[#667080]">
                    Rashona Straglash · The Drag (63.5, 51.1)
                  </div>
                </div>
              </div>
              <CopyButton text="/way Orgrimmar 63.5 51.1 Rashona Straglash" label="/way" size="sm" />
            </div>

            <div className="divide-y divide-[rgba(168,186,206,0.08)] text-xs">
              {report.orgrimmarCloth.map(c => (
                <div key={c.id} className="py-2 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-[#f1efe9]">
                      {c.qty}× {c.name}
                    </div>
                    <div className="text-[10.5px] text-[#667080]">
                      +{legacyBonus ? Math.round(c.rep * 1.1) : c.rep} Orgrimmar rep (1-time)
                    </div>
                  </div>
                  <div className="text-right">
                    <Money value={c.totalCost} emptyText="—" />
                    {c.unitFloor !== null && (
                      <div className="text-[10px] text-[#667080]">
                        <Money value={c.unitFloor} /> /ea
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="pt-2 border-t border-[rgba(168,186,206,0.1)] space-y-1 text-[11px]">
            <div className="flex items-center justify-between text-[#c5cbd6]">
              <span>All 4 initial turn-ins (+{legacyBonus ? "1,540" : "1,400"} rep):</span>
              <Money value={report.orgrimmarInitialClothTotal} emptyText="—" />
            </div>
            <div className="flex items-center justify-between text-[#909aa8]">
              <span>Repeatable Runecloth per 1,000 rep:</span>
              <Money value={report.runeclothCostPer1000Rep} emptyText="—" />
            </div>
          </div>
        </section>
      </div>

      {/* 3. Durotar Supply Tailoring Recipes (67 Patterns + Certification) */}
      <section className="fv-panel overflow-hidden">
        <div className="px-4 py-3.5 border-b border-[rgba(168,186,206,0.12)] flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#f3c95f]" />
              <h3 className="font-ui text-sm font-bold text-[#f1efe9]">
                Durotar Supply Tailoring Vendor Catalog (67 Patterns + Title)
              </h3>
            </div>
            <p className="text-xs text-[#909aa8] mt-0.5">
              Only the <strong className="text-[#9ee0ad]">{tradeableCount} Reagent Bags</strong> are AH-tradeable gold-makers — the 65 armor patterns craft <strong className="text-[#c5cbd6]">BoP personal gear</strong>. Unlock the bags first if your goal is gold.
            </p>
          </div>
          {onOpenCraftingDurotar && (
            <button
              type="button"
              onClick={onOpenCraftingDurotar}
              className="fv-btn-ghost px-3 py-1.5 rounded-[7px] text-xs font-semibold text-[#ffdf8e] cursor-pointer"
            >
              Open in Crafting Profits →
            </button>
          )}
        </div>

        <div className="px-4 py-2.5 border-b border-[rgba(168,186,206,0.1)] flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ["tradeable", `AH Gold-Makers (${tradeableCount})`],
                ["all", `All Patterns (${report.tailoringPatterns.length})`],
                ["30", "30 Favor (Sk 60–125)"],
                ["60", "60 Favor (Sk 165–215)"],
                ["90", "90 Favor (Sk 235)"]
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setPatternFilter(k)}
                className={`h-7 px-2.5 rounded-[7px] text-xs font-semibold cursor-pointer ${
                  patternFilter === k ? "fv-pill-active" : "fv-pill"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <input
            type="search"
            value={patternQuery}
            onChange={e => setPatternQuery(e.target.value)}
            placeholder="Filter pattern or slot…"
            className="fv-inset rounded-[7px] h-7 px-2.5 text-xs text-[#f1efe9] placeholder:text-[#667080] focus:outline-none w-48"
          />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse min-w-[680px]">
            <thead>
              <tr className="fv-table-head text-[10.5px] font-bold uppercase tracking-[0.12em] text-[#909aa8]">
                <th className="py-2.5 pl-4 pr-2 text-left">PATTERN</th>
                <th className="py-2.5 px-2 text-center w-[80px]">SKILL</th>
                <th className="py-2.5 px-2 text-right w-[105px]">FAVOR COST</th>
                <th className="py-2.5 px-2 text-center w-[95px]">TYPE</th>
                <th className="py-2.5 px-2 text-right w-[115px]">CRAFT COST</th>
                <th className="py-2.5 px-2 text-right w-[115px]">HORDE AH</th>
                <th className="py-2.5 pl-2 pr-4 text-right w-[130px]">EST. PROFIT</th>
              </tr>
            </thead>
            <tbody>
              {filteredPatterns.map(p => (
                <tr key={p.name} className="fv-row text-xs">
                  <td className="py-2 pl-4 pr-2 font-semibold text-[#f1efe9]">
                    <div className="flex items-center gap-2">
                      {p.icon && <ItemIcon icon={p.icon} quality={p.tradeable ? 2 : 1} size="sm" />}
                      <span>{p.name}</span>
                      <span className="text-[10.5px] font-normal text-[#667080]">{p.slot}</span>
                    </div>
                  </td>
                  <td className="py-2 px-2 text-center text-[#c5cbd6] tabular">{p.skill}</td>
                  <td className="py-2 px-2 text-right font-semibold text-[#ffdf8e] tabular">
                    {p.favorCost.toLocaleString()} Favor
                  </td>
                  <td className="py-2 px-2 text-center">
                    {p.tradeable ? (
                      <span className="px-1.5 py-0.5 rounded-[5px] text-[10px] font-semibold bg-[#8fd494]/14 text-[#9ee0ad] border border-[#8fd494]/35">
                        AH Tradeable
                      </span>
                    ) : (
                      <span className="px-1.5 py-0.5 rounded-[5px] text-[10px] font-semibold bg-[#171c24] text-[#909aa8] border border-[rgba(168,186,206,0.2)]">
                        BoP / Title
                      </span>
                    )}
                  </td>
                  <td className="py-2 px-2 text-right">
                    <Money value={p.craftCost} emptyText="—" />
                  </td>
                  <td className="py-2 px-2 text-right">
                    {p.floor !== null ? (
                      <div>
                        <Money value={p.floor} />
                        {p.demand !== null && (
                          <div className="text-[10px] text-[#667080] tabular">{p.demand.toFixed(1)}/d</div>
                        )}
                      </div>
                    ) : (
                      <span className="text-[#667080]">—</span>
                    )}
                  </td>
                  <td className="py-2 pl-2 pr-4 text-right">
                    {p.profit !== null ? (
                      <ProfitCell
                        profit={p.profit}
                        roi={p.craftCost && p.craftCost > 0 ? p.profit / p.craftCost : null}
                      />
                    ) : (
                      <span className="text-[#667080] text-[11px]">Personal</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 4. Horde & Tailoring Rep Vendor Directory (/way pins) */}
      <section className="fv-panel p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Compass className="w-4 h-4 text-[#c9a36b]" />
          <h3 className="font-ui text-sm font-bold text-[#f1efe9]">
            Horde &amp; Tailoring Reputation Vendors (/way Quick Pins)
          </h3>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {DUROTAR_VENDOR_DIRECTORY.map(v => (
            <div
              key={v.id}
              className={`rounded-[9px] p-3 border space-y-1.5 ${
                v.highlight
                  ? "bg-[#f3c95f]/[0.05] border-[rgba(243,201,95,0.28)]"
                  : "bg-[#0e131b] border-[rgba(168,186,206,0.14)]"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[10px] font-bold uppercase tracking-[0.1em] text-[#c9a36b]">
                    {v.faction}
                  </div>
                  <div className="font-ui text-[13px] font-bold text-[#f1efe9] leading-tight">
                    {v.name}
                  </div>
                </div>
                <CopyButton text={v.waypoint} label="/way" size="sm" />
              </div>
              <div className="text-[11px] text-[#9ee0ad] font-medium">{v.role}</div>
              <div className="text-[11px] text-[#909aa8] leading-relaxed">{v.notes}</div>
              <div className="flex items-center gap-1 text-[10.5px] text-[#667080] pt-0.5">
                <MapPin className="w-3 h-3 shrink-0" />
                <span>{v.zone}</span>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
