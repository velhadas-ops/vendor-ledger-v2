import { Fragment, useDeferredValue, useMemo, useState } from "react";
import { Check, MapPin, RotateCcw } from "lucide-react";
import { planGoldGoal } from "../domain/opportunities.ts";
import { buildMultiWayMacro, vendorWaypoint } from "../domain/vendorWaypoints.ts";
import type { GoldGoalRow, OpportunityItem, VendorCatalog } from "../domain/types.ts";
import { CopyButton } from "../components/CopyButton.tsx";
import { ItemIcon, rarityTextClass } from "../components/ItemIcon.tsx";
import { Money } from "../components/Money.tsx";
import { StockSpeed } from "../components/StockSpeed.tsx";
import { VendorBadge } from "../components/VendorBadge.tsx";

interface GoldGoalViewProps {
  items: OpportunityItem[];
  vendors: VendorCatalog | null;
  ignoredSet: ReadonlySet<number>;
  goalCheckedSet: ReadonlySet<string>;
  onToggleGoalChecked: (key: string) => void;
  onClearGoalChecked: () => void;
}

export function GoldGoalView({
  items,
  vendors,
  ignoredSet,
  goalCheckedSet,
  onToggleGoalChecked,
  onClearGoalChecked
}: GoldGoalViewProps) {
  const [objective, setObjective] = useState("Mount training");
  const [targetGold, setTargetGold] = useState("30");
  const [budgetGold, setBudgetGold] = useState("");
  const deferredTarget = useDeferredValue(targetGold);
  const deferredBudget = useDeferredValue(budgetGold);
  const [groupByZone, setGroupByZone] = useState(false);

  const plan = useMemo(
    () => planGoldGoal(items, { targetGold: deferredTarget, budgetGold: deferredBudget, ignoredIds: ignoredSet }),
    [items, deferredTarget, deferredBudget, ignoredSet]
  );

  const firstWave = plan.waves[0];
  const immediateProfit = firstWave?.profit ?? 0;
  const firstWaveRows = useMemo(() => plan.rows.filter(r => r.wave === 1), [plan.rows]);

  const allWaypointsMacro = useMemo(() => {
    const wps = firstWaveRows.map(r => vendorWaypoint(r.item, vendors, r.route));
    return buildMultiWayMacro(wps);
  }, [firstWaveRows, vendors]);

  const groupedByZone = useMemo(() => {
    const map = new Map<string, GoldGoalRow[]>();
    for (const row of firstWaveRows) {
      const z = row.route.zone;
      const list = map.get(z) || [];
      list.push(row);
      map.set(z, list);
    }
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [firstWaveRows]);

  const checkedCount = firstWaveRows.filter(r => goalCheckedSet.has(`w1-${r.item.id}`)).length;

  return (
    <div className="space-y-4">
      <section className="fv-panel p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="text-[10.5px] font-bold tracking-[0.18em] uppercase text-[#c9a36b]">
              DIVERSIFIED GOLD PLAN <span className="fv-sep" /> VETTED HORDE ROUTES
            </div>
            <h1 className="font-display text-[26px] sm:text-[30px] font-bold tracking-[-0.03em] text-[#f3f1eb] leading-tight mt-1">
              Gold goal planner
            </h1>
            <p className="text-[13.5px] text-[#909aa8] mt-1 max-w-2xl">
              Builds a measured multi-wave shopping list from curated Horde-accessible vendors (≤3 copies per item per wave, ≤3d listed stock). Post one copy at a time.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {allWaypointsMacro && (
              <CopyButton text={allWaypointsMacro} label="Copy all Wave 1 /way macros" size="sm" />
            )}
          </div>
        </div>

        {/* Inputs */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-5">
          <label className="block">
            <span className="block text-[10px] font-bold uppercase tracking-[0.14em] text-[#909aa8] mb-1.5">
              Objective
            </span>
            <input
              type="text"
              value={objective}
              maxLength={60}
              onChange={e => setObjective(e.target.value)}
              className="fv-inset w-full h-10 px-3 rounded-[8px] text-sm text-[#f1efe9] focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="block text-[10px] font-bold uppercase tracking-[0.14em] text-[#909aa8] mb-1.5">
              Extra gold needed
            </span>
            <div className="fv-inset h-10 px-3 rounded-[8px] flex items-center gap-2">
              <input
                type="number"
                min={0.01}
                step="1"
                value={targetGold}
                onChange={e => setTargetGold(e.target.value)}
                className="w-full bg-transparent text-sm font-bold text-[#ffdf8e] tabular focus:outline-none"
              />
              <span className="text-xs font-bold text-[#f3c95f]">g</span>
            </div>
          </label>
          <label className="block">
            <span className="block text-[10px] font-bold uppercase tracking-[0.14em] text-[#909aa8] mb-1.5">
              Optional spend budget
            </span>
            <div className="fv-inset h-10 px-3 rounded-[8px] flex items-center gap-2">
              <input
                type="number"
                min={0}
                step="1"
                value={budgetGold}
                onChange={e => setBudgetGold(e.target.value)}
                placeholder="Any"
                className="w-full bg-transparent text-sm text-[#f1efe9] tabular placeholder:text-[#667080] focus:outline-none"
              />
              <span className="text-xs font-bold text-[#f3c95f]">g</span>
            </div>
          </label>
        </div>

        {/* Preset Goals */}
        <div className="flex flex-wrap items-center gap-1.5 mt-3">
          <span className="text-[11px] text-[#667080] mr-1">Quick targets:</span>
          {[
            ["10", "10g · Skills"],
            ["30", "30g · Bags & gear"],
            ["90", "90g · Lv 40 Mount"],
            ["900", "900g · Epic Mount"]
          ].map(([amt, lbl]) => (
            <button
              key={amt}
              type="button"
              onClick={() => {
                setTargetGold(amt);
                setObjective(lbl.split("·")[1]?.trim() || objective);
              }}
              className={`px-2.5 py-1 rounded-[6px] text-[11px] font-semibold cursor-pointer ${
                targetGold === amt ? "fv-pill-active" : "fv-pill"
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>

        {/* Summary Strip */}
        <div className="fv-stat-strip grid-cols-2 lg:grid-cols-4 mt-5">
          <div className="fv-stat-cell px-4 py-3">
            <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#909aa8]">PROFIT TARGET</div>
            <div className="mt-1"><Money value={plan.target} size="lg" /></div>
            <div className="text-[11px] text-[#667080] truncate">{objective || "Goal"}</div>
          </div>
          <div className="fv-stat-cell px-4 py-3">
            <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#909aa8]">WAVE 1 SPEND</div>
            <div className="mt-1"><Money value={firstWave?.spent ?? 0} size="lg" /></div>
            <div className="text-[11px] text-[#667080]">Buy now from vendors</div>
          </div>
          <div className="fv-stat-cell px-4 py-3">
            <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#909aa8]">WAVE 1 IF SOLD</div>
            <div className="mt-1"><Money value={immediateProfit} sign="+" tone="positive" size="lg" /></div>
            <div className="text-[11px] text-[#667080]">After 5% AH cut</div>
          </div>
          <div className="fv-stat-cell px-4 py-3">
            <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#909aa8]">AFTER WAVE 1</div>
            <div className="mt-1">
              <Money
                value={Math.max(0, plan.target - immediateProfit)}
                tone={immediateProfit >= plan.target && plan.target > 0 ? "positive" : "gold"}
                size="lg"
              />
            </div>
            <div className="text-[11px] text-[#667080]">
              {immediateProfit >= plan.target && plan.target > 0
                ? "Target covered in 1 wave!"
                : `${plan.waves.length} waves projected`}
            </div>
          </div>
        </div>
      </section>

      {/* Buy List Panel */}
      <section className="fv-panel overflow-hidden">
        <div className="px-4 py-3 border-b border-[rgba(168,186,206,0.12)] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="fv-diamond-head font-ui text-base font-bold text-[#ffdf8e]">
              Shopping List ({firstWaveRows.length} routes in Wave 1)
            </span>
            {firstWaveRows.length > 0 && (
              <span className="text-xs text-[#8fd494] tabular">
                {checkedCount}/{firstWaveRows.length} bought
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <div className="fv-inset rounded-[7px] p-0.5 inline-flex items-center gap-0.5 text-xs">
              <button
                type="button"
                onClick={() => setGroupByZone(false)}
                className={`px-2.5 py-1 rounded-[5px] font-semibold cursor-pointer ${!groupByZone ? "fv-pill-active" : "text-[#909aa8]"}`}
              >
                By Wave
              </button>
              <button
                type="button"
                onClick={() => setGroupByZone(true)}
                className={`px-2.5 py-1 rounded-[5px] font-semibold cursor-pointer inline-flex items-center gap-1 ${groupByZone ? "fv-pill-active" : "text-[#909aa8]"}`}
              >
                <MapPin className="w-3 h-3" />
                By Zone (Wave 1)
              </button>
            </div>
            {checkedCount > 0 && (
              <button
                type="button"
                onClick={onClearGoalChecked}
                className="text-xs text-[#909aa8] hover:text-[#ffdf8e] inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Clear ticks
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse min-w-[760px]">
            <thead>
              <tr className="fv-table-head text-[10.5px] font-bold uppercase tracking-[0.12em] text-[#909aa8]">
                <th className="py-3 pl-4 pr-2 w-10 text-center">DONE</th>
                <th className="py-3 px-3 text-left">ITEM & VENDOR ROUTE</th>
                <th className="py-3 px-3 text-right w-[70px]">BUY</th>
                <th className="py-3 px-3 text-right w-[135px]">VENDOR SPEND</th>
                <th className="py-3 px-3 text-right w-[130px]">HORDE AH / EA</th>
                <th className="py-3 px-3 text-right w-[140px]">PROJECTED NET</th>
                <th className="py-3 px-3 text-right w-[130px]">SALES / SPEED</th>
              </tr>
            </thead>
            <tbody>
              {!plan.rows.length ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-sm text-[#909aa8]">
                    {plan.target
                      ? "No vetted Horde vendor routes qualify under this scan and budget."
                      : "Enter a gold target above zero to generate a shopping list."}
                  </td>
                </tr>
              ) : groupByZone ? (
                groupedByZone.map(([zone, rows]) => (
                  <Fragment key={zone}>
                    <tr className="fv-group-head">
                      <td colSpan={7} className="px-4 py-2">
                        <span className="font-ui text-[13.5px] font-semibold text-[#ffdf8e]">{zone}</span>
                        <span className="text-xs text-[#667080] ml-2">
                          {rows.length} {rows.length === 1 ? "item" : "items"}
                        </span>
                      </td>
                    </tr>
                    {rows.map(r => {
                      const checkKey = `w1-${r.item.id}`;
                      const checked = goalCheckedSet.has(checkKey);
                      return (
                        <tr key={checkKey} className={`fv-row ${checked ? "opacity-50" : ""}`}>
                          <td className="py-2.5 pl-4 pr-2 text-center">
                            <button
                              type="button"
                              onClick={() => onToggleGoalChecked(checkKey)}
                              aria-label={`Mark ${r.item.name} bought`}
                              className={`w-5 h-5 rounded-[5px] inline-grid place-items-center border cursor-pointer transition-colors ${
                                checked
                                  ? "bg-[#8fd494] border-[#8fd494] text-[#0b0908]"
                                  : "bg-[#0c0f14] border-[rgba(168,186,206,0.28)] hover:border-[#f3c95f]"
                              }`}
                            >
                              {checked && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                            </button>
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="flex items-center gap-3">
                              <ItemIcon icon={r.item.icon} quality={r.item.quality} category={r.item.category} />
                              <div>
                                <div className={`font-ui text-[13.5px] font-semibold ${checked ? "line-through" : ""} ${rarityTextClass(r.item.quality)}`}>
                                  {r.item.name}
                                </div>
                                <VendorBadge item={r.item} vendors={vendors} route={r.route} />
                              </div>
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-right font-bold text-[#ffdf8e] tabular">×{r.quantity}</td>
                          <td className="py-2.5 px-3 text-right"><Money value={r.spend} /></td>
                          <td className="py-2.5 px-3 text-right"><Money value={r.item.floor} /></td>
                          <td className="py-2.5 px-3 text-right"><Money value={r.profit} sign="+" tone="positive" /></td>
                          <td className="py-2.5 px-3 text-right">
                            <StockSpeed demand={r.item.demand} stockDays={r.item.stockDays} stockQty={r.item.stockQty} />
                          </td>
                        </tr>
                      );
                    })}
                  </Fragment>
                ))
              ) : (
                plan.waves.map((wave, waveIdx) => (
                  <Fragment key={waveIdx}>
                    {plan.waves.length > 1 && (
                      <tr className="fv-group-head">
                        <td colSpan={7} className="px-4 py-2">
                          <span className={`font-ui text-[14.5px] font-bold ${waveIdx === 0 ? "text-[#8fd494]" : "text-[#c9a36b]"}`}>
                            {waveIdx === 0 ? "Wave 1 · Buy now" : `Wave ${waveIdx + 1} · Restock after earlier sales`}
                          </span>
                          <span className="text-xs text-[#667080] ml-3">
                            Spend <Money value={wave.spent} size="sm" tone="muted" /> → Net{" "}
                            <Money value={wave.profit} sign="+" size="sm" tone="positive" />
                          </span>
                        </td>
                      </tr>
                    )}
                    {wave.rows.map(r => {
                      const checkKey = `w${waveIdx + 1}-${r.item.id}`;
                      const checked = goalCheckedSet.has(checkKey);
                      return (
                        <tr key={checkKey} className={`fv-row ${checked ? "opacity-50" : ""}`}>
                          <td className="py-2.5 pl-4 pr-2 text-center">
                            <button
                              type="button"
                              onClick={() => onToggleGoalChecked(checkKey)}
                              aria-label={`Mark ${r.item.name} bought`}
                              className={`w-5 h-5 rounded-[5px] inline-grid place-items-center border cursor-pointer transition-colors ${
                                checked
                                  ? "bg-[#8fd494] border-[#8fd494] text-[#0b0908]"
                                  : "bg-[#0c0f14] border-[rgba(168,186,206,0.28)] hover:border-[#f3c95f]"
                              }`}
                            >
                              {checked && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                            </button>
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="flex items-center gap-3">
                              <ItemIcon icon={r.item.icon} quality={r.item.quality} category={r.item.category} />
                              <div>
                                <div className={`font-ui text-[13.5px] font-semibold ${checked ? "line-through" : ""} ${rarityTextClass(r.item.quality)}`}>
                                  {r.item.name}
                                </div>
                                <VendorBadge item={r.item} vendors={vendors} route={r.route} />
                              </div>
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-right font-bold text-[#ffdf8e] tabular">×{r.quantity}</td>
                          <td className="py-2.5 px-3 text-right"><Money value={r.spend} /></td>
                          <td className="py-2.5 px-3 text-right"><Money value={r.item.floor} /></td>
                          <td className="py-2.5 px-3 text-right"><Money value={r.profit} sign="+" tone="positive" /></td>
                          <td className="py-2.5 px-3 text-right">
                            <StockSpeed demand={r.item.demand} stockDays={r.item.stockDays} stockQty={r.item.stockQty} />
                          </td>
                        </tr>
                      );
                    })}
                  </Fragment>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
