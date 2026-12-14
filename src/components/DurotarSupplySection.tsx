import { useMemo, useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  MapPin,
  Search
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
import { DeskTabs } from "./DeskHero.tsx";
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
        return (
          (a.grossBuyCost ?? Infinity) - (b.grossBuyCost ?? Infinity) ||
          a.reqItemName.localeCompare(b.reqItemName)
        );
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
    () =>
      buildWritBundleShoppingList(
        "VL Top Writs + Quest Items",
        filteredWrits.filter(w => w.grossBuyCost !== null).slice(0, 8)
      ),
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
    <div className="space-y-3">
      {/* 1. Interactive 5-Stage Rep Roadmap */}
      <section className="fv-panel p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[#f1efe9]">Rep Stage Roadmap</h2>
            <p className="text-xs text-[#978a73]">
              Crates give <span className="text-[#e5be67]">Merchant&apos;s Favor</span> · Writs &amp;
              Forged Receipts give <span className="text-[#7fd693]">Reputation</span>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="fv-inset h-8 px-2.5 rounded-[6px] inline-flex items-center gap-2 text-xs text-[#cdbfa7] cursor-pointer">
              <input
                type="checkbox"
                checked={legacyBonus}
                onChange={e => setLegacyBonus(e.target.checked)}
                className="accent-[#e5be67] w-3.5 h-3.5 cursor-pointer"
              />
              <span>+10% Legacy Rep</span>
            </label>
            <a
              href="https://www.wowhead.com/forever/guide/durotar-supply-and-logistics-reputation-professions"
              target="_blank"
              rel="noopener noreferrer"
              className="fv-btn-ghost h-8 px-2.5 rounded-[6px] text-xs font-medium inline-flex items-center gap-1.5"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Guide
            </a>
          </div>
        </div>

        {/* 5-Stage selector */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
          {DUROTAR_STAGE_ROADMAP.map(s => {
            const active = s.id === activeStage.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setStage(s.id)}
                className={`px-2.5 py-2 rounded-[6px] text-left transition-colors cursor-pointer border ${
                  active
                    ? "fv-pill-active"
                    : "bg-[#0d0b09] border-[rgba(214,177,120,0.16)] text-[#cdbfa7] hover:border-[rgba(214,177,120,0.24)]"
                }`}
              >
                <div className="text-xs font-semibold leading-tight">{s.shortLabel}</div>
                <div className="text-[10.5px] text-[#978a73] mt-0.5 truncate">{s.repRange}</div>
              </button>
            );
          })}
        </div>

        {/* Active stage briefing */}
        <div className="fv-inset rounded-[6px] p-3 space-y-2.5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="text-xs font-semibold text-[#f1efe9]">
                {activeStage.title}{" "}
                <span className="text-[11px] font-normal text-[#e5be67]">
                  · {activeStage.repRange}
                </span>
              </div>
              <p className="text-xs text-[#7fd693] mt-0.5">{activeStage.nextAction}</p>
            </div>
            {activeStage.waypoint && (
              <CopyButton text={activeStage.waypoint} label="Copy /way" size="sm" />
            )}
          </div>

          <ul className="space-y-1 text-xs text-[#cdbfa7]">
            {activeStage.bullets.map((b, i) => (
              <li key={i} className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#7fd693] shrink-0 mt-0.5" />
                <span>{b}</span>
              </li>
            ))}
          </ul>

          <div className="pt-2 border-t border-[rgba(214,177,120,0.10)] grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
            <div className="rounded-[6px] bg-[#14100d] border border-[rgba(214,177,120,0.16)] px-2.5 py-2">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#978a73]">
                1st Crate → Friendly
              </div>
              <div className="text-[#f1efe9] font-semibold mt-0.5 tabular">
                +{firstCrateRep.toLocaleString()} rep · {remainingToFriendly.toLocaleString()} left
              </div>
              <div className="text-[10.5px] text-[#6e6354]">
                ~{Math.ceil(remainingToFriendly / (legacyBonus ? 220 : 200))} Artisan or{" "}
                {Math.ceil(remainingToFriendly / (legacyBonus ? 138 : 125))} Expert writs
              </div>
            </div>

            <div className="rounded-[6px] bg-[#14100d] border border-[rgba(214,177,120,0.16)] px-2.5 py-2">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#978a73]">
                Friendly → Honored
              </div>
              <div className="text-[#e5be67] font-semibold mt-0.5 tabular">
                {receiptsToHonored} crates · {favorToHonored.toLocaleString()} Favor
              </div>
              <div className="text-[10.5px] text-[#6e6354] flex items-center gap-1">
                <span>Empty crate cost:</span>
                {receiptsCrateCost !== null ? <Money value={receiptsCrateCost} size="sm" /> : "—"}
              </div>
            </div>

            <div className="rounded-[6px] bg-[#14100d] border border-[rgba(214,177,120,0.16)] px-2.5 py-2">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#978a73]">
                Addon Helper
              </div>
              <div className="text-[#7fd693] font-semibold mt-0.5">Waylaid &amp; Writs</div>
              <div className="text-[10.5px] text-[#6e6354]">
                Zone bundles &amp; 1-click bag combine
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Live Forgery Loop Calculator */}
      {report.forgeryLoopRoutes.length > 0 && (
        <section className="fv-panel overflow-hidden">
          <div className="px-3.5 py-2.5 border-b border-[rgba(214,177,120,0.10)] flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-[#f1efe9]">
                Forgery Loop · Fill → 15 Favor → Receipt (+{receiptRep} Rep)
              </h3>
              <p className="text-xs text-[#978a73]">
                Cheapest gold per 15 Favor + 1 empty crate across all 30 Waylaid Crates.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <DeskTabs
                active={String(maxCrateLevel)}
                onChange={id => setMaxCrateLevel(Number(id))}
                tabs={[
                  { id: "60", label: "All (Lv 35+)" },
                  { id: "20", label: "Lv 20+" },
                  { id: "10", label: "Lv 10+" }
                ]}
              />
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
            <table className="w-full border-collapse min-w-[680px]">
              <thead>
                <tr className="fv-table-head text-[11px] font-semibold uppercase tracking-wider text-[#978a73]">
                  <th className="py-2.5 pl-3.5 pr-2 text-left">CRATE + FILL BUNDLE</th>
                  <th className="py-2.5 px-2 text-right w-[100px]">MAT / EA</th>
                  <th className="py-2.5 px-2 text-right w-[112px]">15 FAVOR</th>
                  <th className="py-2.5 px-2 text-right w-[118px]">PER +{receiptRep} REP</th>
                  <th className="py-2.5 pl-2 pr-3.5 text-right w-[148px]">
                    TO HONORED ({receiptsToHonored}×)
                  </th>
                </tr>
              </thead>
              <tbody>
                {filteredForgeryRoutes.slice(0, 10).map((r, idx) => (
                  <tr
                    key={`${r.crateId}-${r.fillItemId}`}
                    className={`fv-row text-xs ${idx === 0 ? "bg-[#7fd693]/[0.04]" : ""}`}
                  >
                    <td className="py-2 pl-3.5 pr-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        {idx === 0 && (
                          <span className="px-1.5 py-[1px] rounded-[4px] text-[10px] font-semibold bg-[#7fd693]/12 text-[#7fd693] border border-[#7fd693]/35">
                            BEST
                          </span>
                        )}
                        <span className="font-semibold text-[#f1efe9]">
                          {r.fillQtyPerCrate}× {r.fillItemName}
                        </span>
                        <span className="text-[11px] text-[#6e6354]">
                          {r.crateName.replace(/^Waylaid Crate:\s*/i, "")} ({r.favorPerCrate}F · Lv{" "}
                          {r.reqLevel})
                        </span>
                      </div>
                    </td>
                    <td className="py-2 px-2 text-right">
                      <Money value={r.fillUnitFloor} size="sm" />
                    </td>
                    <td className="py-2 px-2 text-right">
                      <Money value={r.costPer15Favor} size="sm" />
                    </td>
                    <td className="py-2 px-2 text-right font-semibold">
                      <Money value={r.costPerReceipt} size="sm" tone={idx === 0 ? "positive" : "default"} />
                    </td>
                    <td className="py-2 pl-2 pr-3.5 text-right font-semibold">
                      <Money
                        value={legacyBonus ? r.costToHonoredLegacy : r.costToHonoredBase}
                        size="sm"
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

      {/* 3. Craftsman's Writs (150 Writs + 1-Trip Zone Bundles) */}
      {buyableWrits.length > 0 && (
        <section id="craftsman-writs-table" className="fv-panel overflow-hidden">
          <div className="px-3.5 py-2.5 border-b border-[rgba(214,177,120,0.10)] flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-[#f1efe9]">
                Craftsman&apos;s Writs ({report.evaluatedWrits.length} priced)
              </h3>
              <p className="text-xs text-[#978a73]">
                Writ + quest item cost minus Coin Pouch (~35s / 75s / 1.5g), ranked by net cost/rep.
              </p>
            </div>
            {writShoppingList && (
              <CopyButton text={writShoppingList} label="Copy Top 8 (AH)" size="sm" />
            )}
          </div>

          {/* 1-Trip Zone Bundles */}
          {report.writZoneBundles.length > 0 && (
            <div className="px-3.5 py-2.5 border-b border-[rgba(214,177,120,0.10)] bg-[#0d0b09]/60 space-y-2">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="font-semibold uppercase tracking-wider text-[#7fd693]">
                  1-Trip Zone Bundles
                </span>
                <span className="text-[#6e6354]">Click a zone to filter</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                {report.writZoneBundles.slice(0, 4).map(bundle => {
                  const repGain = legacyBonus
                    ? Math.round(bundle.totalRepBase * 1.1)
                    : bundle.totalRepBase;
                  const netPerRep = repGain > 0 ? Math.round(bundle.totalNetBuyCost / repGain) : 0;
                  const bundleAh = buildWritBundleShoppingList(`VL ${bundle.zone} Writs`, bundle.writs);
                  return (
                    <div
                      key={bundle.zone}
                      className="rounded-[6px] p-2.5 bg-[#14100d] border border-[rgba(214,177,120,0.16)] hover:border-[rgba(214,177,120,0.24)] flex flex-col justify-between gap-2"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setWritQuery(
                                writQuery.toLowerCase() === bundle.zone.toLowerCase()
                                  ? ""
                                  : bundle.zone
                              )
                            }
                            className="text-xs font-semibold text-[#f1efe9] hover:text-[#e5be67] text-left truncate cursor-pointer"
                          >
                            {bundle.zone}
                          </button>
                          <span className="text-[10.5px] font-semibold text-[#7fd693] shrink-0 tabular">
                            {bundle.writs.length}w · +{repGain}r
                          </span>
                        </div>
                        <div
                          className="text-[10.5px] text-[#978a73] mt-0.5 truncate"
                          title={bundle.writs.map(w => w.reqItemName).join(", ")}
                        >
                          {bundle.writs.map(w => w.reqItemName).join(" · ")}
                        </div>
                        <div className="text-[10.5px] text-[#cdbfa7] mt-1 flex items-center gap-1.5 flex-wrap">
                          <span>Net</span>
                          {bundle.totalNetBuyCost <= 0 ? (
                            <Money
                              value={Math.abs(bundle.totalNetBuyCost)}
                              size="sm"
                              sign="+"
                              tone="positive"
                            />
                          ) : (
                            <Money value={bundle.totalNetBuyCost} size="sm" tone="gold" />
                          )}
                          <span className="text-[#6e6354]">({(netPerRep / 100).toFixed(1)}s/r)</span>
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-1.5 pt-1.5 border-t border-[rgba(214,177,120,0.10)]">
                        {bundle.waypointMacro ? (
                          <CopyButton text={bundle.waypointMacro} label="/way" size="sm" />
                        ) : (
                          <span />
                        )}
                        {bundleAh && <CopyButton text={bundleAh} label="AH" size="sm" />}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Filter & Sort Toolbar */}
          <div className="p-3 border-b border-[rgba(214,177,120,0.10)] flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ["all", `All (${buyableWrits.length})`],
                  ["Artisan", `Artisan (+${legacyBonus ? 220 : 200}r)`],
                  ["Expert", `Expert (+${legacyBonus ? 138 : 125}r)`],
                  ["Journeyman", `Journeyman (+${legacyBonus ? 82 : 75}r)`]
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setWritTier(k)}
                  className={`h-8 px-2.5 rounded-[6px] text-xs font-medium cursor-pointer ${
                    writTier === k ? "fv-pill-active" : "fv-pill"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <DeskTabs
                active={writSort}
                onChange={id => setWritSort(id as "netRep" | "gross" | "best")}
                tabs={[
                  { id: "netRep", label: "g/Rep (Net)" },
                  { id: "gross", label: "Lowest Buy" },
                  { id: "best", label: "Self-Craft" }
                ]}
              />
              <div className="fv-inset rounded-[6px] flex items-center gap-1.5 px-2.5 h-8 w-44">
                <Search className="w-3.5 h-3.5 text-[#978a73] shrink-0" />
                <input
                  type="search"
                  value={writQuery}
                  onChange={e => setWritQuery(e.target.value)}
                  placeholder="Item, zone, NPC…"
                  className="w-full bg-transparent text-xs text-[#f1efe9] placeholder:text-[#6e6354] focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse min-w-[800px]">
              <thead>
                <tr className="fv-table-head text-[11px] font-semibold uppercase tracking-wider text-[#978a73]">
                  <th className="py-2.5 pl-3.5 pr-2 text-left">WRIT &amp; QUEST ITEM</th>
                  <th className="py-2.5 px-2 text-right w-[88px]">WRIT</th>
                  <th className="py-2.5 px-2 text-right w-[120px]">ITEM</th>
                  <th className="py-2.5 px-2 text-right w-[134px]">GROSS → NET</th>
                  <th className="py-2.5 px-2 text-right w-[108px]">REP · /REP</th>
                  <th className="py-2.5 pl-2 pr-3.5 text-right w-[184px]">NPC &amp; /WAY</th>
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
                      className={`fv-row text-xs ${idx < 3 && !writQuery ? "bg-[#e5be67]/[0.03]" : ""}`}
                    >
                      <td className="py-2 pl-3.5 pr-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <ItemIcon icon={w.itemIcon || w.icon} quality={w.quality} size="sm" />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-semibold text-[#f1efe9] truncate">
                                {w.reqQty > 1 ? `${w.reqQty}× ` : ""}
                                {w.reqItemName}
                              </span>
                              <span
                                className={`px-1.5 py-[1px] rounded-[4px] text-[10px] font-medium border ${
                                  w.tier === "Artisan"
                                    ? "bg-[#c67df7]/12 text-[#c67df7] border-[#c67df7]/30"
                                    : w.tier === "Expert"
                                      ? "bg-[#569bf0]/12 text-[#569bf0] border-[#569bf0]/30"
                                      : "bg-[#7fd693]/12 text-[#7fd693] border-[#7fd693]/30"
                                }`}
                              >
                                {w.tier}
                              </span>
                            </div>
                            <div className="text-[10.5px] text-[#6e6354]">
                              {w.professions.join(" / ") || "Crafted"} · {w.writQty}w · {w.itemQty}i
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-2 px-2 text-right whitespace-nowrap">
                        <Money value={w.writFloor} size="sm" emptyText="—" />
                      </td>
                      <td className="py-2 px-2 text-right whitespace-nowrap">
                        <Money value={w.ahItemTotal} size="sm" emptyText="—" />
                        {craftCheaper && w.craftItemTotal !== null && (
                          <div className="text-[10px] text-[#7fd693] tabular">
                            Craft <Money value={w.craftItemTotal} size="sm" tone="positive" />
                          </div>
                        )}
                      </td>
                      <td className="py-2 px-2 text-right whitespace-nowrap">
                        {grossCost !== null && netCost !== null ? (
                          <div>
                            <div className="text-[10.5px] text-[#978a73]">
                              <Money value={grossCost} size="sm" tone="muted" />
                            </div>
                            <div className="font-semibold">
                              {netCost <= 0 ? (
                                <Money
                                  value={Math.abs(netCost)}
                                  size="sm"
                                  sign="+"
                                  tone="positive"
                                />
                              ) : (
                                <Money
                                  value={netCost}
                                  size="sm"
                                  tone={netCost <= 5000 ? "positive" : "default"}
                                />
                              )}
                            </div>
                          </div>
                        ) : (
                          <span className="text-[#6e6354]">—</span>
                        )}
                      </td>
                      <td className="py-2 px-2 text-right whitespace-nowrap tabular">
                        <div className="font-semibold text-[#7fd693]">+{repGain}r</div>
                        <div className="text-[10.5px] text-[#978a73]">
                          {netPerRep !== null
                            ? netPerRep <= 0
                              ? "Free"
                              : `${(netPerRep / 100).toFixed(1)}s/r`
                            : "—"}
                        </div>
                      </td>
                      <td className="py-2 pl-2 pr-3.5 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <div className="text-right min-w-0">
                            <div
                              className="text-[11px] font-medium text-[#f1efe9] truncate max-w-[112px]"
                              title={`${w.npc ?? "Unknown"} (${w.zone ?? "—"})`}
                            >
                              {w.zone || "High-tier"}
                            </div>
                            <div
                              className="text-[10px] text-[#6e6354] truncate max-w-[112px]"
                              title={w.npc ?? ""}
                            >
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
                    <td colSpan={6} className="py-8 text-center text-xs text-[#6e6354]">
                      No Craftsman&apos;s Writs match this filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="px-3.5 py-2 border-t border-[rgba(214,177,120,0.10)] flex flex-wrap items-center justify-between gap-2 text-xs text-[#978a73]">
            <span>Pouch: Journeyman ~35s · Expert ~75s · Artisan ~1g 50s · 24h CD</span>
            {filteredWrits.length > 15 && (
              <button
                type="button"
                onClick={() => setShowAllWrits(s => !s)}
                className="fv-btn-ghost h-8 px-2.5 rounded-[6px] text-xs font-medium cursor-pointer"
              >
                {showAllWrits ? "Show top 15" : `Show all ${filteredWrits.length}`}
              </button>
            )}
          </div>
        </section>
      )}

      {/* 4. 2-Col Crates & Orgrimmar Cloth Strip */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <section className="fv-panel p-3.5 flex flex-col justify-between gap-2.5">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#e5be67]">
                  Empty Crates &amp; Fills
                </h3>
                <div className="text-[11px] text-[#6e6354]">
                  {report.totalCratesListed} listed · click row for fills
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <DeskTabs
                  active={crateSort}
                  onChange={id => setCrateSort(id as "empty" | "favor")}
                  tabs={[
                    { id: "empty", label: "Empty" },
                    { id: "favor", label: "g/Favor" }
                  ]}
                />
                {crateShoppingList && (
                  <CopyButton text={crateShoppingList} label="Copy AH" size="sm" />
                )}
              </div>
            </div>

            <div className="divide-y divide-[rgba(214,177,120,0.10)] text-xs">
              {(showAllCrates ? sortedCrates : sortedCrates.slice(0, 8)).map(c => {
                const open = expandedCrateId === c.id;
                const best = c.bestFill;
                return (
                  <div key={c.id} className="py-1.5">
                    <button
                      type="button"
                      onClick={() => setExpandedCrateId(open ? null : c.id)}
                      className="w-full text-left flex items-start justify-between gap-2 cursor-pointer"
                    >
                      <div className="flex items-start gap-2 min-w-0">
                        <ItemIcon icon={c.icon} quality={c.quality} size="sm" />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`truncate font-semibold ${rarityTextClass(c.quality)}`}
                            >
                              {c.name.replace(/^Waylaid Crate:\s*/i, "")}
                            </span>
                            {c.favorPerCrate && (
                              <span className="text-[10px] font-semibold text-[#e5be67] shrink-0">
                                {c.favorPerCrate}F
                              </span>
                            )}
                          </div>
                          {best && best.totalFillCost !== null ? (
                            <div className="text-[10.5px] text-[#7fd693] truncate">
                              {best.qty}× {best.itemName} (
                              <Money value={best.totalFillCost} size="sm" />)
                            </div>
                          ) : (
                            <div className="text-[10.5px] text-[#6e6354]">
                              {c.qty.toLocaleString()} listed
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="text-right shrink-0 flex items-start gap-1">
                        <div>
                          <Money value={c.floor} size="sm" />
                          <div className="text-[10px] text-[#6e6354] tabular">
                            {best?.copperPerFavor ? (
                              <>
                                <Money value={best.copperPerFavor} size="sm" />/F
                              </>
                            ) : (
                              `${c.qty.toLocaleString()}`
                            )}
                          </div>
                        </div>
                        <ChevronDown
                          className={`w-3.5 h-3.5 text-[#6e6354] mt-0.5 transition-transform ${
                            open ? "rotate-180 text-[#e5be67]" : ""
                          }`}
                        />
                      </div>
                    </button>

                    {open && c.fillOptions && c.fillOptions.length > 0 && (
                      <div className="mt-2 ml-7 p-2 rounded-[6px] bg-[#0d0b09] border border-[rgba(214,177,120,0.16)] space-y-1">
                        <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-[#978a73] pb-1 border-b border-[rgba(214,177,120,0.10)]">
                          <span>Fill options</span>
                          {best && best.unitFloor && (
                            <CopyButton
                              text={buildAuctionatorCappedShoppingList(
                                `VL Fill ${c.name.replace(/^Waylaid Crate:\s*/i, "")}`,
                                [
                                  {
                                    name: c.name,
                                    maxPriceCopper: Math.max(100, Math.round(c.floor * 1.25)),
                                    quantity: 5
                                  },
                                  {
                                    name: best.itemName,
                                    maxPriceCopper: Math.max(
                                      50,
                                      Math.round(best.unitFloor * 1.15)
                                    ),
                                    quantity: best.qty * 5
                                  }
                                ]
                              )}
                              label="Copy 5×"
                              size="sm"
                            />
                          )}
                        </div>
                        {c.fillOptions.map((opt, idx) => (
                          <div
                            key={opt.itemId}
                            className={`flex items-center justify-between gap-2 text-[11px] ${
                              idx === 0 ? "text-[#7fd693] font-medium" : "text-[#cdbfa7]"
                            }`}
                          >
                            <span className="truncate">
                              {opt.qty}× {opt.itemName}
                              {idx === 0 ? " ★" : ""}
                            </span>
                            <span className="shrink-0 tabular">
                              {opt.totalFillCost !== null ? (
                                <Money value={opt.totalFillCost} size="sm" />
                              ) : (
                                <span className="text-[#6e6354]">—</span>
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
                <div className="py-6 text-center text-[#6e6354]">Loading Horde crates…</div>
              )}
            </div>
          </div>

          <div className="pt-2 border-t border-[rgba(214,177,120,0.10)] flex items-center justify-between gap-2 text-[11px] text-[#978a73]">
            <span>Green: 10–40F · White: 5–20F</span>
            {sortedCrates.length > 8 && (
              <button
                type="button"
                onClick={() => setShowAllCrates(s => !s)}
                className="text-[#e5be67] hover:underline font-medium cursor-pointer"
              >
                {showAllCrates ? "Show top 8" : `Show all ${sortedCrates.length}`}
              </button>
            )}
          </div>
        </section>

        <section className="fv-panel p-3.5 flex flex-col justify-between gap-2.5">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#f07a62]">
                  Orgrimmar City Cloth (−10%)
                </h3>
                <div className="text-[11px] text-[#6e6354]">
                  Rashona Straglash · The Drag (63.5, 51.1)
                </div>
              </div>
              <CopyButton text="/way Orgrimmar 63.5 51.1 Rashona Straglash" label="/way" size="sm" />
            </div>

            <div className="divide-y divide-[rgba(214,177,120,0.10)] text-xs">
              {report.orgrimmarCloth.map(c => (
                <div key={c.id} className="py-1.5 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-[#f1efe9]">
                      {c.qty}× {c.name}
                    </div>
                    <div className="text-[10.5px] text-[#6e6354]">
                      +{legacyBonus ? Math.round(c.rep * 1.1) : c.rep} rep (1-time)
                    </div>
                  </div>
                  <div className="text-right">
                    <Money value={c.totalCost} size="sm" emptyText="—" />
                    {c.unitFloor !== null && (
                      <div className="text-[10px] text-[#6e6354]">
                        <Money value={c.unitFloor} size="sm" /> /ea
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="pt-2 border-t border-[rgba(214,177,120,0.10)] space-y-1 text-xs">
            <div className="flex items-center justify-between text-[#cdbfa7]">
              <span>Initial 4 turn-ins (+{legacyBonus ? "1,540" : "1,400"} rep)</span>
              <Money value={report.orgrimmarInitialClothTotal} size="sm" emptyText="—" />
            </div>
            <div className="flex items-center justify-between text-[#978a73]">
              <span>Repeatable Runecloth / 1,000 rep</span>
              <Money value={report.runeclothCostPer1000Rep} size="sm" emptyText="—" />
            </div>
          </div>
        </section>
      </div>

      {/* 5. Tailoring Vendor Catalog (67 Patterns) */}
      <section className="fv-panel overflow-hidden">
        <div className="px-3.5 py-2.5 border-b border-[rgba(214,177,120,0.10)] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-[#f1efe9]">
              Durotar Supply Tailoring Catalog ({report.tailoringPatterns.length})
            </h3>
            <p className="text-xs text-[#978a73]">
              {tradeableCount} Reagent Bags are AH-tradeable; armor patterns craft BoP gear.
            </p>
          </div>
          {onOpenCraftingDurotar && (
            <button
              type="button"
              onClick={onOpenCraftingDurotar}
              className="fv-btn-ghost h-8 px-2.5 rounded-[6px] text-xs font-medium text-[#e5be67] cursor-pointer"
            >
              Open in Crafting →
            </button>
          )}
        </div>

        <div className="p-3 border-b border-[rgba(214,177,120,0.10)] flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ["tradeable", `AH Bags (${tradeableCount})`],
                ["all", `All (${report.tailoringPatterns.length})`],
                ["30", "30 Favor"],
                ["60", "60 Favor"],
                ["90", "90 Favor"]
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setPatternFilter(k)}
                className={`h-8 px-2.5 rounded-[6px] text-xs font-medium cursor-pointer ${
                  patternFilter === k ? "fv-pill-active" : "fv-pill"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="fv-inset rounded-[6px] flex items-center gap-1.5 px-2.5 h-8 w-44">
            <Search className="w-3.5 h-3.5 text-[#978a73] shrink-0" />
            <input
              type="search"
              value={patternQuery}
              onChange={e => setPatternQuery(e.target.value)}
              placeholder="Filter pattern or slot…"
              className="w-full bg-transparent text-xs text-[#f1efe9] placeholder:text-[#6e6354] focus:outline-none"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse min-w-[660px]">
            <thead>
              <tr className="fv-table-head text-[11px] font-semibold uppercase tracking-wider text-[#978a73]">
                <th className="py-2.5 pl-3.5 pr-2 text-left">PATTERN</th>
                <th className="py-2.5 px-2 text-center w-[74px]">SKILL</th>
                <th className="py-2.5 px-2 text-right w-[100px]">FAVOR</th>
                <th className="py-2.5 px-2 text-center w-[96px]">TYPE</th>
                <th className="py-2.5 px-2 text-right w-[108px]">CRAFT</th>
                <th className="py-2.5 px-2 text-right w-[108px]">HORDE AH</th>
                <th className="py-2.5 pl-2 pr-3.5 text-right w-[122px]">PROFIT</th>
              </tr>
            </thead>
            <tbody>
              {filteredPatterns.map(p => (
                <tr key={p.name} className="fv-row text-xs">
                  <td className="py-2 pl-3.5 pr-2 font-semibold text-[#f1efe9]">
                    <div className="flex items-center gap-2">
                      {p.icon && <ItemIcon icon={p.icon} quality={p.tradeable ? 2 : 1} size="sm" />}
                      <span>{p.name}</span>
                      <span className="text-[10.5px] font-normal text-[#6e6354]">{p.slot}</span>
                    </div>
                  </td>
                  <td className="py-2 px-2 text-center text-[#cdbfa7] tabular">{p.skill}</td>
                  <td className="py-2 px-2 text-right font-semibold text-[#e5be67] tabular">
                    {p.favorCost.toLocaleString()}F
                  </td>
                  <td className="py-2 px-2 text-center">
                    {p.tradeable ? (
                      <span className="px-1.5 py-0.5 rounded-[5px] text-[10px] font-medium bg-[#7fd693]/12 text-[#7fd693] border border-[#7fd693]/30">
                        Tradeable
                      </span>
                    ) : (
                      <span className="px-1.5 py-0.5 rounded-[5px] text-[10px] font-medium bg-[rgba(214,177,120,0.06)] text-[#978a73] border border-[rgba(214,177,120,0.18)]">
                        BoP
                      </span>
                    )}
                  </td>
                  <td className="py-2 px-2 text-right">
                    <Money value={p.craftCost} size="sm" emptyText="—" />
                  </td>
                  <td className="py-2 px-2 text-right">
                    {p.floor !== null ? (
                      <div>
                        <Money value={p.floor} size="sm" />
                        {p.demand !== null && (
                          <div className="text-[10px] text-[#6e6354] tabular">
                            {p.demand.toFixed(1)}/d
                          </div>
                        )}
                      </div>
                    ) : (
                      <span className="text-[#6e6354]">—</span>
                    )}
                  </td>
                  <td className="py-2 pl-2 pr-3.5 text-right">
                    {p.profit !== null ? (
                      <ProfitCell
                        profit={p.profit}
                        roi={p.craftCost && p.craftCost > 0 ? p.profit / p.craftCost : null}
                      />
                    ) : (
                      <span className="text-[#6e6354] text-[11px]">Personal</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 6. Vendor Directory */}
      <section className="fv-panel p-3.5 space-y-2.5">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-[#e5be67]">
          Reputation Vendors (/way Pins)
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2">
          {DUROTAR_VENDOR_DIRECTORY.map(v => (
            <div
              key={v.id}
              className={`rounded-[6px] p-2.5 border space-y-1 ${
                v.highlight
                  ? "bg-[#e5be67]/[0.05] border-[#e5be67]/30"
                  : "bg-[#0d0b09] border-[rgba(214,177,120,0.16)]"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#c2a05a]">
                    {v.faction}
                  </div>
                  <div className="text-xs font-semibold text-[#f1efe9] leading-tight">{v.name}</div>
                </div>
                <CopyButton text={v.waypoint} label="/way" size="sm" />
              </div>
              <div className="text-[11px] text-[#7fd693] font-medium">{v.role}</div>
              <div className="text-[11px] text-[#978a73] leading-snug">{v.notes}</div>
              <div className="flex items-center gap-1 text-[10.5px] text-[#6e6354]">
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
