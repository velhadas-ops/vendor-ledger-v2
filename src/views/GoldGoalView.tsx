import { Fragment, useDeferredValue, useMemo, useState } from "react";
import { ArrowRight, Check, ChevronDown, Compass, ExternalLink, EyeOff, Plus, RefreshCw, RotateCcw, Sparkles, Star, TrendingUp, User, X } from "lucide-react";
import { buildAuctionatorSearchList } from "../domain/csv.ts";
import { CRAFTING_PROFESSIONS } from "../domain/crafting.ts";
import {
  buildGoldCampaign,
  CAMPAIGN_STRATEGY_ORDER,
  maxProfessionSkillForLevel,
  type CampaignStrategy,
  type PlayBuySource
} from "../domain/goldCampaign.ts";
import { formatSnapshotFreshness } from "../domain/refreshSchedule.ts";
import type { SniperDeal } from "../domain/sniper.ts";
import type {
  CraftingDeal,
  CraftingProfession,
  CrossHouseDeal,
  HouseKey,
  OpportunityItem,
  PriceSourceKey,
  ReverseOpportunityItem,
  VendorCatalog
} from "../domain/types.ts";
import type { GoldGoalState } from "../hooks/useTraderPrefs.ts";
import { CopyButton } from "../components/CopyButton.tsx";
import { DeskHero } from "../components/DeskHero.tsx";
import { ItemIcon, rarityTextClass } from "../components/ItemIcon.tsx";
import { Money } from "../components/Money.tsx";
import { ProfitCell } from "../components/ProfitCell.tsx";
import { StockSpeed } from "../components/StockSpeed.tsx";
import { VendorBadge } from "../components/VendorBadge.tsx";
import { DESK_ICONS } from "../components/WowIcon.tsx";

interface GoldGoalViewProps {
  opportunities: OpportunityItem[];
  craftingDeals: CraftingDeal[];
  crossHouseDeals: CrossHouseDeal[];
  reverseOpportunities: ReverseOpportunityItem[];
  sniperDeals: SniperDeal[];
  vendors: VendorCatalog | null;
  houseFloors: ReadonlyMap<number, Partial<Record<HouseKey, number>>>;
  historyMap?: ReadonlyMap<number, import("../domain/history.ts").ItemHistorySummary> | null;
  hideSpikes: boolean;
  hideAllianceVendors: boolean;
  watchlistSet: ReadonlySet<number>;
  ignoredSet: ReadonlySet<number>;
  onToggleWatchlist: (id: number) => void;
  onToggleIgnored: (id: number) => void;
  goalState: GoldGoalState;
  onUpdateGoal: (patch: Partial<GoldGoalState>) => void;
  myProfessions: Partial<Record<CraftingProfession, number>>;
  onSetProfessionSkill: (prof: CraftingProfession, skill: number | null) => void;
  cooldownUsedAt?: Readonly<Record<string, number>>;
  nowMs: number;
  onSetCooldownUsed?: (key: string, usedAtMs: number | null) => void;
  onOpenCooldowns?: () => void;
  goalCheckedSet: ReadonlySet<string>;
  onToggleGoalChecked: (key: string) => void;
  onClearGoalChecked: () => void;
  priceSource: PriceSourceKey;
  snapshotTs: number | null;
  lastUpdatedMs: number | null;
  loadingPrices: boolean;
  onRefreshPrices: () => void;
}

const STRATEGY_META: Record<
  CampaignStrategy,
  {
    label: string;
    groupTitle: string;
    short: string;
    desc: string;
    bar: string;
    badge: string;
    accentBorder: string;
  }
> = {
  crafting: {
    label: "Crafting & CDs",
    groupTitle: "Crafting & Cooldowns",
    short: "Crafting",
    desc: "Fast crafts & cooldowns",
    bar: "bg-[#e5be67]",
    badge: "bg-[#e5be67]/12 text-[#e5be67] border-[#e5be67]/30",
    accentBorder: "border-l-[#e5be67]"
  },
  sniper: {
    label: "AH Sniper",
    groupTitle: "AH Sniper Flips (BoE Gear & Epics)",
    short: "Sniper",
    desc: "Underpriced gear ≥2g",
    bar: "bg-[#c67df7]",
    badge: "bg-[#c67df7]/12 text-[#dcb0fb] border-[#c67df7]/30",
    accentBorder: "border-l-[#c67df7]"
  },
  crossHouse: {
    label: "Cross-House",
    groupTitle: "Cross-House Arbitrage (Horde ↔ Blackwater)",
    short: "Cross-house",
    desc: "Verified Horde ↔ BW",
    bar: "bg-[#569bf0]",
    badge: "bg-[#569bf0]/12 text-[#8cc0fb] border-[#569bf0]/30",
    accentBorder: "border-l-[#569bf0]"
  },
  vendor: {
    label: "Vendor Flips",
    groupTitle: "Horde Vendor → AH Flips",
    short: "Vendor",
    desc: "Buy NPC → list Horde AH",
    bar: "bg-[#7fd693]",
    badge: "bg-[#7fd693]/12 text-[#7fd693] border-[#7fd693]/30",
    accentBorder: "border-l-[#7fd693]"
  },
  reverse: {
    label: "Instant Snipes",
    groupTitle: "Instant AH → Vendor Snipes",
    short: "Instant",
    desc: "Below vendor sellback",
    bar: "bg-[#f07a62]",
    badge: "bg-[#f07a62]/12 text-[#f07a62] border-[#f07a62]/30",
    accentBorder: "border-l-[#f07a62]"
  }
};

function marketSourceTag(source: PlayBuySource): { label: string; cls: string } {
  if (source === "vendor") {
    return {
      label: "Vendor",
      cls: "bg-[#7fd693]/12 text-[#7fd693] border border-[#7fd693]/30"
    };
  }
  if (source === "ah-neutral") {
    return {
      label: "Blackwater",
      cls: "bg-[#e5be67]/12 text-[#e5be67] border border-[#e5be67]/30"
    };
  }
  return {
    label: "Horde AH",
    cls: "bg-[#f07a62]/12 text-[#f07a62] border border-[#f07a62]/30"
  };
}

const PRESETS = [
  { target: "90", label: "90g · Lv40 Mount", objective: "Level 40 Mount" },
  { target: "250", label: "250g · Raid Prep", objective: "Pre-BiS & Consumables" },
  { target: "1000", label: "1,000g · Epic Mount", objective: "100% Epic Mount" },
  { target: "2000", label: "2,000g · Bankroll", objective: "Trading Bankroll" }
];

const PROF_LIST: CraftingProfession[] = [
  "alchemy",
  "blacksmithing",
  "enchanting",
  "engineering",
  "leatherworking",
  "tailoring",
  "cooking",
  "first-aid",
  "mining"
];

export function GoldGoalView({
  opportunities,
  craftingDeals,
  crossHouseDeals,
  reverseOpportunities,
  sniperDeals,
  vendors,
  houseFloors,
  hideSpikes,
  hideAllianceVendors,
  watchlistSet,
  ignoredSet,
  onToggleWatchlist,
  onToggleIgnored,
  goalState,
  onUpdateGoal,
  myProfessions,
  onSetProfessionSkill,
  nowMs,
  onOpenCooldowns,
  goalCheckedSet,
  onToggleGoalChecked,
  onClearGoalChecked,
  priceSource,
  snapshotTs,
  lastUpdatedMs,
  loadingPrices,
  onRefreshPrices
}: GoldGoalViewProps) {
  const [strategyFilter, setStrategyFilter] = useState<CampaignStrategy | "all">("all");
  const [expandedPlayKey, setExpandedPlayKey] = useState<string | null>(null);

  const craftByKey = useMemo(() => {
    const map = new Map<string, CraftingDeal>();
    for (const d of craftingDeals) {
      map.set(`craft-${d.profession}-${d.spell ?? d.recipeId ?? d.id}`, d);
    }
    return map;
  }, [craftingDeals]);

  const deferredTarget = useDeferredValue(goalState.targetGold);
  const deferredCurrent = useDeferredValue(goalState.currentGold);
  const deferredCapital = useDeferredValue(goalState.workingCapitalGold);
  const deferredLevel = useDeferredValue(goalState.characterLevel);

  const activeProfEntries = useMemo(
    () =>
      PROF_LIST.filter(p => (myProfessions[p] ?? 0) > 0).map(p => [p, myProfessions[p]!] as const),
    [myProfessions]
  );

  const plan = useMemo(
    () =>
      buildGoldCampaign(
        {
          opportunities,
          craftingDeals,
          crossHouseDeals,
          reverseOpportunities,
          sniperDeals,
          vendors
        },
        {
          targetGold: deferredTarget,
          currentGold: deferredCurrent,
          workingCapitalGold: deferredCapital,
          characterLevel: deferredLevel,
          fitToCurrentGold: goalState.fitToCurrentGold,
          strategies: goalState.strategies,
          professions: goalState.professions,
          professionSkills: myProfessions,
          maxPlays: 15,
          hideSpikes,
          hideAllianceVendors,
          ignoredIds: ignoredSet
        }
      ),
    [
      opportunities,
      craftingDeals,
      crossHouseDeals,
      reverseOpportunities,
      sniperDeals,
      vendors,
      deferredTarget,
      deferredCurrent,
      deferredCapital,
      deferredLevel,
      goalState.fitToCurrentGold,
      goalState.strategies,
      goalState.professions,
      myProfessions,
      hideSpikes,
      hideAllianceVendors,
      ignoredSet
    ]
  );

  const groupedPlays = useMemo(() => {
    const strategies =
      strategyFilter === "all" ? CAMPAIGN_STRATEGY_ORDER : ([strategyFilter] as readonly CampaignStrategy[]);
    return strategies
      .map(strategy => {
        const plays = plan.plays.filter(p => p.strategy === strategy);
        const dailySpend = plays.reduce((s, p) => s + p.dailySpend, 0);
        const dailyProfit = plays.reduce((s, p) => s + p.dailyProfit, 0);
        const doneInGroup = plays.filter(p => goalCheckedSet.has(p.key)).length;
        const hordeTerms = [...new Set(plays.filter(p => p.buySource === "ah-horde").flatMap(p => p.shoppingTerms))];
        const neutralTerms = [...new Set(plays.filter(p => p.buySource === "ah-neutral").flatMap(p => p.shoppingTerms))];
        const waypoints = [...new Set(plays.map(p => p.waypointCommand).filter(Boolean) as string[])];
        return {
          strategy,
          plays,
          dailySpend,
          dailyProfit,
          doneInGroup,
          hordeTerms,
          neutralTerms,
          waypoints
        };
      })
      .filter(g => g.plays.length > 0);
  }, [plan.plays, strategyFilter, goalCheckedSet]);

  const allWaypoints = useMemo(() => {
    const unique = [...new Set(plan.plays.map(p => p.waypointCommand).filter(Boolean) as string[])];
    return unique.join("\n");
  }, [plan.plays]);

  const hordeShoppingTerms = useMemo(
    () => [...new Set(plan.plays.filter(p => p.buySource === "ah-horde").flatMap(p => p.shoppingTerms))],
    [plan.plays]
  );

  const neutralShoppingTerms = useMemo(
    () => [...new Set(plan.plays.filter(p => p.buySource === "ah-neutral").flatMap(p => p.shoppingTerms))],
    [plan.plays]
  );

  const hordeAuctionatorList = useMemo(
    () =>
      hordeShoppingTerms.length > 0
        ? buildAuctionatorSearchList(`Goal Horde AH: ${goalState.objective || "1000g"}`, hordeShoppingTerms)
        : "",
    [hordeShoppingTerms, goalState.objective]
  );

  const neutralAuctionatorList = useMemo(
    () =>
      neutralShoppingTerms.length > 0
        ? buildAuctionatorSearchList(`Goal Blackwater AH: ${goalState.objective || "1000g"}`, neutralShoppingTerms)
        : "",
    [neutralShoppingTerms, goalState.objective]
  );

  const freshness = useMemo(() => formatSnapshotFreshness(snapshotTs, nowMs), [snapshotTs, nowMs]);
  const lastCheckedText = useMemo(
    () => (lastUpdatedMs ? new Date(lastUpdatedMs).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : null),
    [lastUpdatedMs]
  );

  const doneCount = plan.plays.filter(p => goalCheckedSet.has(p.key)).length;
  const doneProfit = plan.plays
    .filter(p => goalCheckedSet.has(p.key))
    .reduce((sum, p) => sum + p.dailyProfit, 0);

  const addEarnedGold = (deltaGold: number) => {
    const cur = Math.max(0, Number(goalState.currentGold) || 0);
    onUpdateGoal({ currentGold: String(Math.round((cur + deltaGold) * 100) / 100) });
  };

  const toggleStrategy = (s: CampaignStrategy) => {
    onUpdateGoal({
      strategies: { ...goalState.strategies, [s]: !goalState.strategies[s] }
    });
  };

  const toggleCharacterProfession = (prof: CraftingProfession) => {
    const current = myProfessions[prof] ?? 0;
    if (current > 0) {
      onSetProfessionSkill(prof, null);
    } else {
      const charLvl = Math.min(60, Math.max(1, Number(goalState.characterLevel) || 60));
      onSetProfessionSkill(prof, maxProfessionSkillForLevel(charLvl));
      if (!goalState.strategies.crafting) {
        onUpdateGoal({ strategies: { ...goalState.strategies, crafting: true } });
      }
    }
  };

  const clearAllCharacterProfessions = () => {
    for (const [prof] of activeProfEntries) {
      onSetProfessionSkill(prof, null);
    }
    if (goalState.professions.length > 0) {
      onUpdateGoal({ professions: [] });
    }
  };

  const handleOpenCooldowns = () => {
    if (onOpenCooldowns) {
      onOpenCooldowns();
    } else {
      window.location.hash = "#crafting";
    }
  };

  const goalReached = plan.targetCopper > 0 && plan.remainingCopper === 0;

  return (
    <div className="space-y-3">
      {/* Compact Campaign Header + 1-Row Goal Inputs + Slim Progress Bar */}
      <DeskHero
        icon={DESK_ICONS.goal}
        eyebrow="GOLD CAMPAIGN"
        eyebrowRight="EU PVP HORDE"
        title={goalState.objective || "Gold Goal"}
        description="Grouped daily action playbook combining live Crafting, Sniper, Cross-House, Vendor, and Instant flips."
        actions={
          <>
            {hordeAuctionatorList && (
              <CopyButton
                text={hordeAuctionatorList}
                label={`Horde AH (${hordeShoppingTerms.length})`}
                size="sm"
                className="rounded-[6px]!"
              />
            )}
            {neutralAuctionatorList && (
              <CopyButton
                text={neutralAuctionatorList}
                label={`BW AH (${neutralShoppingTerms.length})`}
                size="sm"
                className="rounded-[6px]!"
              />
            )}
            {allWaypoints && (
              <CopyButton text={allWaypoints} label="Copy /way" size="sm" className="rounded-[6px]!" />
            )}
          </>
        }
      >
        <div className="mt-3 pt-3 border-t border-[rgba(214,177,120,0.10)] space-y-3">
          {/* Sleek 1-Row Goal Inputs + Presets */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <input
              type="text"
              value={goalState.objective}
              maxLength={60}
              onChange={e => onUpdateGoal({ objective: e.target.value })}
              placeholder="Objective"
              aria-label="Objective"
              className="fv-inset h-8 px-2.5 rounded-[6px] text-xs text-[#f1efe9] w-44 focus:outline-none"
            />
            <label className="inline-flex items-center gap-1.5 text-[#978a73]">
              <span>Target</span>
              <span className="fv-inset h-8 px-2 rounded-[6px] inline-flex items-center gap-1">
                <input
                  type="number"
                  min={1}
                  step="10"
                  value={goalState.targetGold}
                  onChange={e => onUpdateGoal({ targetGold: e.target.value })}
                  className="w-16 bg-transparent text-xs font-semibold text-[#e5be67] tabular focus:outline-none"
                />
                <span className="text-[#e5be67] font-semibold">g</span>
              </span>
            </label>
            <label className="inline-flex items-center gap-1.5 text-[#978a73]">
              <span>Have</span>
              <span className="fv-inset h-8 px-2 rounded-[6px] inline-flex items-center gap-1">
                <input
                  type="number"
                  min={0}
                  step="5"
                  value={goalState.currentGold}
                  onChange={e => onUpdateGoal({ currentGold: e.target.value })}
                  className="w-16 bg-transparent text-xs font-semibold text-[#7fd693] tabular focus:outline-none"
                />
                <span className="text-[#e5be67] font-semibold">g</span>
              </span>
            </label>
            <label className="inline-flex items-center gap-1.5 text-[#978a73]">
              <span>Cap</span>
              <span className="fv-inset h-8 px-2 rounded-[6px] inline-flex items-center gap-1">
                <input
                  type="number"
                  min={0}
                  step="10"
                  value={goalState.workingCapitalGold}
                  onChange={e => onUpdateGoal({ workingCapitalGold: e.target.value })}
                  placeholder="Any"
                  className="w-14 bg-transparent text-xs text-[#f1efe9] tabular placeholder:text-[#6e6354] focus:outline-none"
                />
                <span className="text-[#978a73]">g</span>
              </span>
            </label>

            <div className="flex flex-wrap items-center gap-1 ml-auto">
              {PRESETS.map(p => {
                const active = goalState.targetGold === p.target;
                return (
                  <button
                    key={p.target}
                    type="button"
                    onClick={() => onUpdateGoal({ targetGold: p.target, objective: p.objective })}
                    className={`h-8 px-2.5 rounded-[6px] text-xs font-medium cursor-pointer ${
                      active ? "fv-pill-active" : "fv-pill"
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Slim Progress Bar + Quick Sales Log */}
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="fv-metrics">
                <span className="fv-metric inline-flex items-center gap-1.5">
                  <span className="font-mono-num font-semibold text-[#e5be67]">{plan.progressPct.toFixed(1)}%</span>
                  {goalReached && (
                    <span className="inline-flex items-center gap-1 text-[#7fd693] font-semibold">
                      <Sparkles className="w-3 h-3" />
                      Reached
                    </span>
                  )}
                </span>
                <span className="fv-metric inline-flex items-center gap-1.5">
                  <span className="text-[#978a73]">Needed</span>
                  <Money value={plan.remainingCopper} tone={goalReached ? "positive" : "gold"} size="xs" />
                </span>
                <span className="fv-metric inline-flex items-center gap-1.5">
                  <span className="text-[#978a73]">Daily profit</span>
                  <Money value={plan.totalDailyProfit || null} sign={plan.totalDailyProfit > 0 ? "+" : ""} tone="positive" size="xs" />
                </span>
                <span className="fv-metric inline-flex items-center gap-1.5">
                  <span className="text-[#978a73]">Est.</span>
                  <strong className="text-[#e5be67] font-semibold tabular">
                    {goalReached
                      ? "Done"
                      : plan.estimatedDays !== null
                        ? `~${plan.estimatedDays}d`
                        : "—"}
                  </strong>
                </span>
                <span className="fv-metric inline-flex items-center gap-1.5">
                  <span className="text-[#978a73]">Capital</span>
                  <Money value={plan.totalDailySpend} size="xs" />
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1">
                <span className="text-[11px] text-[#6e6354] mr-0.5">Log:</span>
                {[10, 25, 50, 100].map(amt => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => addEarnedGold(amt)}
                    className="fv-btn-ghost h-7 px-2 rounded-[6px] text-[11px] font-medium inline-flex items-center gap-0.5 cursor-pointer"
                  >
                    <Plus className="w-2.5 h-2.5 text-[#7fd693]" />
                    {amt}g
                  </button>
                ))}
              </div>
            </div>

            <div className="h-1.5 w-full rounded-full bg-[#0d0b09] overflow-hidden border border-[rgba(214,177,120,0.10)]">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  goalReached ? "bg-[#7fd693]" : "bg-[#e5be67]"
                }`}
                style={{ width: `${Math.min(100, Math.max(0, plan.progressPct))}%` }}
              />
            </div>
          </div>
        </div>
      </DeskHero>

      {/* Character Profile & Route Advisor (Flat Obsidian) */}
      <section className="fv-panel p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <User className="w-4 h-4 text-[#e5be67]" />
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#f1efe9]">
              Character &amp; Route Advisor
            </h2>
            <span className="px-2 py-0.5 rounded-[5px] text-[11px] font-medium bg-[#0d0b09] text-[#e5be67] border border-[rgba(214,177,120,0.16)] tabular">
              Lv {plan.routeBrief.characterLevel} · cap {plan.routeBrief.maxSkillCap}
            </span>
            <span className="px-2 py-0.5 rounded-[5px] text-[11px] font-medium bg-[#0d0b09] text-[#cdbfa7] border border-[rgba(214,177,120,0.16)]">
              {plan.routeBrief.bankrollLabel}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleOpenCooldowns}
              className="fv-btn-ghost h-8 px-2.5 rounded-[6px] text-xs font-medium text-[#e5be67] inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Manage Cooldowns</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onUpdateGoal({ fitToCurrentGold: !goalState.fitToCurrentGold })}
              className={`h-8 px-2.5 rounded-[6px] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                goalState.fitToCurrentGold ? "fv-pill-active" : "fv-pill"
              }`}
              title="Caps today's playbook spend to the gold you currently have on hand."
            >
              <Check className={`w-3.5 h-3.5 ${goalState.fitToCurrentGold ? "opacity-100" : "opacity-30"}`} />
              Fit to current gold
            </button>
            {activeProfEntries.length > 0 && (
              <button
                type="button"
                onClick={clearAllCharacterProfessions}
                className="fv-btn-ghost h-8 px-2.5 rounded-[6px] text-xs font-medium cursor-pointer"
              >
                Use all professions
              </button>
            )}
          </div>
        </div>

        {/* Character Level + Presets */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <label className="inline-flex items-center gap-1.5 text-[#978a73]">
            <span>Level</span>
            <input
              type="number"
              min={1}
              max={60}
              value={goalState.characterLevel}
              onChange={e => onUpdateGoal({ characterLevel: e.target.value })}
              className="fv-inset w-14 h-8 px-2 rounded-[6px] text-xs font-semibold text-[#e5be67] tabular text-center focus:outline-none"
            />
          </label>
          <div className="flex flex-wrap items-center gap-1">
            {[20, 35, 40, 50, 60].map(lvl => (
              <button
                key={lvl}
                type="button"
                onClick={() => onUpdateGoal({ characterLevel: String(lvl) })}
                className={`h-8 px-2.5 rounded-[6px] text-xs font-medium cursor-pointer ${
                  plan.routeBrief.characterLevel === lvl ? "fv-pill-active" : "fv-pill"
                }`}
              >
                Lv {lvl}
              </button>
            ))}
          </div>
          {plan.routeBrief.filteredByZoneCount > 0 && (
            <span className="text-[11px] text-[#978a73] ml-auto">
              {plan.routeBrief.filteredByZoneCount} high-level {plan.routeBrief.filteredByZoneCount === 1 ? "zone" : "zones"} skipped
            </span>
          )}
        </div>

        {/* Profession Chips */}
        <div className="space-y-2 pt-2 border-t border-[rgba(214,177,120,0.10)]">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-[#978a73] mr-1">Professions:</span>
            {PROF_LIST.map(prof => {
              const skill = myProfessions[prof] ?? 0;
              const active = skill > 0;
              return (
                <button
                  key={prof}
                  type="button"
                  onClick={() => toggleCharacterProfession(prof)}
                  className={`h-8 px-2.5 rounded-[6px] inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer ${
                    active ? "fv-pill-active" : "fv-pill"
                  }`}
                >
                  <span>{CRAFTING_PROFESSIONS[prof]}</span>
                  {active && (
                    <span className="text-[10.5px] font-mono-num opacity-80 tabular">{skill}</span>
                  )}
                </button>
              );
            })}
          </div>

          {activeProfEntries.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              {activeProfEntries.map(([prof, skill]) => (
                <div
                  key={prof}
                  className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-[6px] bg-[#0d0b09] border border-[rgba(214,177,120,0.20)] text-xs"
                >
                  <span className="font-medium text-[#f1efe9]">{CRAFTING_PROFESSIONS[prof]}</span>
                  <input
                    type="number"
                    min={1}
                    max={300}
                    value={skill}
                    onChange={e => onSetProfessionSkill(prof, Number(e.target.value) || 1)}
                    aria-label={`${CRAFTING_PROFESSIONS[prof]} skill level`}
                    className="fv-inset w-13 h-6 px-1.5 rounded-[4px] text-xs font-semibold text-[#e5be67] text-center tabular focus:outline-none"
                  />
                  <div className="hidden sm:inline-flex items-center gap-0.5">
                    {[75, 150, 225, 300]
                      .filter(tier => tier <= plan.routeBrief.maxSkillCap || tier === skill)
                      .map(tier => (
                        <button
                          key={tier}
                          type="button"
                          onClick={() => onSetProfessionSkill(prof, tier)}
                          className={`px-1.5 py-0.5 rounded text-[10.5px] font-medium cursor-pointer ${
                            skill === tier
                              ? "bg-[#e5be67]/15 text-[#e5be67]"
                              : "text-[#6e6354] hover:text-[#cdbfa7]"
                          }`}
                        >
                          {tier}
                        </button>
                      ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => onSetProfessionSkill(prof, null)}
                    aria-label={`Remove ${CRAFTING_PROFESSIONS[prof]}`}
                    className="p-0.5 text-[#6e6354] hover:text-[#f07a62] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
              {plan.routeBrief.filteredBySkillCount > 0 && (
                <span className="text-[11px] text-[#978a73]">
                  {plan.routeBrief.filteredBySkillCount} recipes above skill hidden
                </span>
              )}
            </div>
          )}
        </div>

        {/* Route Brief */}
        <div className="p-3 rounded-[6px] bg-[#0d0b09] border border-[rgba(214,177,120,0.16)] space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Compass className="w-4 h-4 text-[#e5be67] shrink-0" />
              <span className="text-xs font-semibold text-[#f1efe9] truncate">
                {plan.routeBrief.headline}
              </span>
            </div>
            {plan.routeBrief.exceedsCurrentGold && !goalState.fitToCurrentGold && (
              <button
                type="button"
                onClick={() => onUpdateGoal({ fitToCurrentGold: true })}
                className="fv-pill-active h-7 px-2.5 rounded-[6px] text-[11px] font-medium cursor-pointer"
              >
                Exceeds {goalState.currentGold}g — Fit to gold
              </button>
            )}
          </div>

          {plan.routeBrief.steps.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
              {plan.routeBrief.steps.map(step => (
                <div
                  key={step.badge}
                  className="p-2.5 rounded-[6px] bg-[#14100d] border border-[rgba(214,177,120,0.16)] space-y-0.5"
                >
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#e5be67]">
                    {step.badge}
                  </div>
                  <div className="text-xs font-semibold text-[#f1efe9] leading-snug">
                    {step.title}
                  </div>
                  <div className="text-[11px] text-[#978a73] leading-snug">
                    {step.detail}
                  </div>
                </div>
              ))}
            </div>
          )}

          {plan.routeBrief.nextUnlocks.length > 0 && (
            <div className="pt-2 border-t border-[rgba(214,177,120,0.10)] flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="inline-flex items-center gap-1 font-semibold text-[#7fd693]">
                <TrendingUp className="w-3.5 h-3.5" />
                Next unlocks:
              </span>
              {plan.routeBrief.nextUnlocks.map(u => (
                <span
                  key={`${u.profession}-${u.itemId}`}
                  data-item-id={u.itemId}
                  data-item-name={u.name}
                  className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[5px] bg-[#14100d] border border-[rgba(214,177,120,0.16)] text-[#cdbfa7] cursor-help"
                >
                  <span className="font-semibold text-[#e5be67]">
                    {CRAFTING_PROFESSIONS[u.profession]} {u.requiredSkill}
                  </span>
                  <span className="text-[#6e6354]">(+{u.skillGap})</span>
                  <span>→ {u.name}</span>
                  <Money value={u.dailyProfit} sign="+" tone="positive" size="xs" />
                  <span className="text-[#6e6354]">/d</span>
                </span>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Strategy Mix Cards (Flat Obsidian) */}
      <section className="fv-panel p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#f1efe9]">
              Gold Engines
            </h2>
            <span className="text-xs text-[#978a73]">Toggle strategies for today's run</span>
          </div>
          <button
            type="button"
            onClick={handleOpenCooldowns}
            className="text-xs font-medium text-[#e5be67] hover:underline inline-flex items-center gap-1 cursor-pointer"
          >
            Manage Cooldowns →
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-2">
          {CAMPAIGN_STRATEGY_ORDER.map(strategy => {
            const meta = STRATEGY_META[strategy];
            const active = Boolean(goalState.strategies[strategy]);
            const stat = plan.breakdown.find(b => b.strategy === strategy);
            return (
              <button
                key={strategy}
                type="button"
                onClick={() => toggleStrategy(strategy)}
                className={`p-2.5 rounded-[6px] text-left transition-colors cursor-pointer border-l-2 ${meta.accentBorder} ${
                  active
                    ? "bg-[#1b1612] border border-[rgba(214,177,120,0.24)]"
                    : "bg-[#0d0b09] border border-[rgba(214,177,120,0.10)] opacity-55 hover:opacity-85"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#f1efe9] whitespace-nowrap">{meta.label}</span>
                  <span className="text-[11px] font-mono-num text-[#978a73] tabular shrink-0">
                    {plan.poolCounts[strategy]}
                  </span>
                </div>
                <div className="text-[11px] text-[#978a73] mt-0.5 truncate">{meta.desc}</div>
                {active && stat && (
                  <div className="mt-1.5 flex items-center justify-between text-[11px]">
                    <Money value={stat.dailyProfit} sign="+" tone="positive" size="xs" />
                    <span className="text-[#e5be67] font-semibold tabular">{Math.round(stat.sharePct)}%</span>
                  </div>
                )}
              </button>
            );
          })}
        </div>

        {plan.breakdown.length > 0 && (
          <div className="space-y-1.5">
            <div className="h-1.5 w-full rounded-full overflow-hidden flex bg-[#0d0b09] gap-[2px]">
              {plan.breakdown.map(b => (
                <div
                  key={b.strategy}
                  className={`${STRATEGY_META[b.strategy].bar} h-full transition-all`}
                  style={{ width: `${Math.max(3, b.sharePct)}%` }}
                  title={`${STRATEGY_META[b.strategy].label}: ${Math.round(b.sharePct)}% of daily profit`}
                />
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-4 text-[11px] text-[#978a73]">
              {plan.breakdown.map(b => (
                <span key={b.strategy} className="inline-flex items-center gap-1.5">
                  <span className={`w-2 h-2 rounded-full ${STRATEGY_META[b.strategy].bar}`} />
                  <span>{STRATEGY_META[b.strategy].short}</span>
                  <strong className="text-[#f1efe9] tabular">{Math.round(b.sharePct)}%</strong>
                </span>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Today's Grouped Playbook */}
      <section className="fv-panel overflow-hidden">
        <div className="px-4 py-3 border-b border-[rgba(214,177,120,0.10)] flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#f1efe9]">
              Today's Playbook ({plan.plays.length})
            </h2>
            {plan.plays.length > 0 && (
              <span className="text-xs text-[#7fd693] tabular">
                {doneCount}/{plan.plays.length} done
                {doneProfit > 0 && (
                  <>
                    {" "}· <Money value={doneProfit} sign="+" tone="positive" size="xs" />
                  </>
                )}
              </span>
            )}
            <span
              className="inline-flex items-center gap-1.5 px-2 h-7 rounded-[6px] bg-[#0d0b09] border border-[rgba(214,177,120,0.16)] text-[11px] text-[#978a73]"
              title={freshness.detail}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  loadingPrices
                    ? "bg-[#e5be67] animate-pulse"
                    : freshness.stale
                      ? "bg-[#e8a25a]"
                      : "bg-[#7fd693]"
                }`}
              />
              <span>
                {priceSource === "local" ? "Auctionator Local" : freshness.label}
                {lastCheckedText ? ` · ${lastCheckedText}` : ""}
              </span>
            </span>
            <button
              type="button"
              onClick={onRefreshPrices}
              disabled={loadingPrices}
              className="fv-btn-ghost h-8 px-2.5 rounded-[6px] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              title="Re-fetch latest hourly prices and recalculate Gold Goal"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingPrices ? "animate-spin" : ""}`} />
              <span>{loadingPrices ? "Updating…" : "Refresh"}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="fv-tabs">
              {(["all", ...CAMPAIGN_STRATEGY_ORDER] as const).map(tab => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setStrategyFilter(tab)}
                  className={`fv-tab ${strategyFilter === tab ? "fv-tab-active" : ""}`}
                >
                  {tab === "all" ? "All" : STRATEGY_META[tab].short}
                </button>
              ))}
            </div>
            {doneCount > 0 && (
              <button
                type="button"
                onClick={onClearGoalChecked}
                className="fv-btn-ghost h-8 px-2.5 rounded-[6px] text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Reset run
              </button>
            )}
          </div>
        </div>

        {!groupedPlays.length ? (
          <div className="py-10 px-4 text-center text-xs text-[#978a73]">
            {plan.plays.length
              ? "No plays in this strategy group. Switch back to All."
              : "No plays fit your current strategy toggles and spend cap."}
          </div>
        ) : (
          <div className="p-3 space-y-3">
            {groupedPlays.map(group => {
              const meta = STRATEGY_META[group.strategy];
              const groupHordeList =
                group.hordeTerms.length > 0
                  ? buildAuctionatorSearchList(`Goal · ${meta.label} (Horde AH)`, group.hordeTerms)
                  : "";
              const groupNeutralList =
                group.neutralTerms.length > 0
                  ? buildAuctionatorSearchList(`Goal · ${meta.label} (Blackwater AH)`, group.neutralTerms)
                  : "";
              const groupWaypoints = group.waypoints.join("\n");

              const hordeButtonLabel =
                group.strategy === "crafting"
                  ? `Copy AH mats (${group.hordeTerms.length})`
                  : group.strategy === "crossHouse"
                    ? `Copy Horde buys (${group.hordeTerms.length})`
                    : `Copy Auctionator (${group.hordeTerms.length})`;

              return (
                <div
                  key={group.strategy}
                  className={`rounded-[6px] border border-[rgba(214,177,120,0.16)] border-l-2 ${meta.accentBorder} bg-[#0d0b09] overflow-hidden`}
                >
                  <div className="px-3.5 py-2 bg-[#14100d] border-b border-[rgba(214,177,120,0.10)] flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <h3 className="text-xs font-semibold text-[#f1efe9]">
                        {meta.groupTitle}
                      </h3>
                      <span className={`px-1.5 py-0.5 rounded text-[10.5px] font-medium border ${meta.badge}`}>
                        {group.plays.length}
                      </span>
                      {group.doneInGroup > 0 && (
                        <span className="text-[11px] font-medium text-[#7fd693] tabular">
                          {group.doneInGroup}/{group.plays.length} done
                        </span>
                      )}
                      <span className="hidden md:inline-flex items-center gap-1.5 text-xs text-[#978a73] ml-1">
                        <span>Capital</span>
                        <Money value={group.dailySpend} size="xs" />
                        <span>·</span>
                        <span>Daily</span>
                        <Money value={group.dailyProfit} sign="+" tone="positive" size="xs" />
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {groupHordeList && (
                        <CopyButton text={groupHordeList} label={hordeButtonLabel} size="xs" />
                      )}
                      {groupNeutralList && (
                        <CopyButton
                          text={groupNeutralList}
                          label={`BW buys (${group.neutralTerms.length})`}
                          size="xs"
                        />
                      )}
                      {groupWaypoints && (
                        <CopyButton text={groupWaypoints} label="Copy /way" size="xs" />
                      )}
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse min-w-[860px]">
                      <thead>
                        <tr className="fv-table-head text-[11px] font-semibold uppercase tracking-wider text-[#978a73]">
                          <th className="py-2 pl-4 pr-2 w-10 text-center">Done</th>
                          <th className="py-2 px-3 text-left">Play &amp; Action</th>
                          <th className="py-2 px-3 text-right w-[230px]">Buy / Sell</th>
                          <th className="py-2 px-3 text-right w-[120px]">Capital</th>
                          <th className="py-2 px-3 text-right w-[140px]">Daily Profit</th>
                          <th className="py-2 px-3 text-right w-[120px]">Speed / CD</th>
                          <th className="py-2 pl-2 pr-4 text-right w-[185px]">Tools</th>
                          <th className="py-2 pl-1 pr-3 w-8" />
                        </tr>
                      </thead>
                      <tbody>
                        {group.plays.map(play => {
                          const checked = goalCheckedSet.has(play.key);
                          const open = expandedPlayKey === play.key;
                          const buyTag = marketSourceTag(play.buySource);
                          const sellTag = marketSourceTag(play.sellSource);
                          const floors = houseFloors.get(play.itemId);
                          const craftDeal = play.strategy === "crafting" ? craftByKey.get(play.key) : undefined;
                          const watched = watchlistSet.has(play.itemId);
                          const rowAhList =
                            play.shoppingTerms.length > 0
                              ? buildAuctionatorSearchList(play.name, play.shoppingTerms)
                              : "";
                          return (
                            <Fragment key={play.key}>
                              <tr
                                onClick={() => setExpandedPlayKey(open ? null : play.key)}
                                className={`fv-row cursor-pointer ${open ? "fv-row-open" : ""} ${checked ? "opacity-45" : ""}`}
                              >
                                <td
                                  className="py-2 pl-4 pr-2 text-center align-middle"
                                  onClick={e => e.stopPropagation()}
                                >
                                  <button
                                    type="button"
                                    onClick={() => onToggleGoalChecked(play.key)}
                                    aria-label={`Mark ${play.name} done`}
                                    className={`w-4.5 h-4.5 rounded-[4px] inline-grid place-items-center border cursor-pointer transition-colors ${
                                      checked
                                        ? "bg-[#7fd693] border-[#7fd693] text-[#0d0b09]"
                                        : "bg-[#0d0b09] border-[rgba(214,177,120,0.24)] hover:border-[#e5be67]"
                                    }`}
                                  >
                                    {checked && <Check className="w-3 h-3 stroke-[3]" />}
                                  </button>
                                </td>

                                <td className="py-2 px-3 align-middle">
                                  <div
                                    data-item-id={play.itemId}
                                    data-item-name={play.name}
                                    data-item-quality={play.quality}
                                    data-item-icon={play.icon}
                                    className="flex items-center gap-2.5 min-w-0"
                                  >
                                    <ItemIcon icon={play.icon} quality={play.quality} category={play.category} />
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-2 flex-wrap">
                                        <span
                                          className={`font-ui text-[13px] font-semibold leading-snug ${
                                            checked ? "line-through" : ""
                                          } ${rarityTextClass(play.quality)}`}
                                        >
                                          {play.name}
                                        </span>
                                      </div>
                                      <div className="text-[11px] text-[#cdbfa7] mt-0.5">{play.actionLabel}</div>
                                      {play.strategy === "vendor" ? (
                                        <div className="mt-0.5">
                                          <VendorBadge
                                            item={{ id: play.itemId, vendorNpc: play.vendorNpc }}
                                            vendors={vendors}
                                            compact
                                          />
                                        </div>
                                      ) : (
                                        <div className="text-[11px] text-[#6e6354]">{play.subLabel}</div>
                                      )}
                                    </div>
                                  </div>
                                </td>

                                <td className="py-2 px-3 text-right align-middle">
                                  <div className="flex flex-col items-end gap-1">
                                    <div className="inline-flex items-center justify-end gap-1.5 whitespace-nowrap">
                                      <span className="text-[10px] font-medium uppercase tracking-wider text-[#6e6354]">
                                        {play.strategy === "crafting" ? "Mats" : "Buy"}
                                      </span>
                                      <span className={`px-1.5 py-[1px] rounded-[4px] text-[9.5px] font-medium leading-tight ${buyTag.cls}`}>
                                        {buyTag.label}
                                      </span>
                                      <Money value={play.unitCost} size="sm" />
                                    </div>
                                    <div className="inline-flex items-center justify-end gap-1.5 whitespace-nowrap">
                                      <span className="text-[10px] font-medium uppercase tracking-wider text-[#6e6354]">
                                        {play.strategy === "sniper" ? "Relist" : "Sell"}
                                      </span>
                                      <span className={`px-1.5 py-[1px] rounded-[4px] text-[9.5px] font-medium leading-tight ${sellTag.cls}`}>
                                        {sellTag.label}
                                      </span>
                                      <Money value={play.unitSell || null} size="sm" tone="gold" />
                                    </div>
                                  </div>
                                </td>

                                <td className="py-2 px-3 text-right align-middle">
                                  <Money value={play.dailySpend} />
                                  <div className="text-[10.5px] text-[#6e6354] mt-0.5 tabular">
                                    {play.cooldownHours ? "per craft" : `${play.unitsPerDay}× / day`}
                                  </div>
                                </td>

                                <td className="py-2 px-3 text-right align-middle">
                                  <ProfitCell profit={play.dailyProfit} roi={play.roi} />
                                </td>

                                <td className="py-2 px-3 text-right align-middle">
                                  {play.cooldownHours ? (
                                    <div className="flex flex-col items-end">
                                      <span className="text-xs font-semibold text-[#f07a62]">
                                        {play.cooldownHours % 24 === 0 ? `${play.cooldownHours / 24}d CD` : `${play.cooldownHours}h CD`}
                                      </span>
                                      <span className="text-[10.5px] text-[#6e6354]">amortized / day</span>
                                    </div>
                                  ) : play.stockDays === 0 ? (
                                    <div className="flex flex-col items-end">
                                      <span className="text-xs font-semibold text-[#7fd693]">Instant</span>
                                      <span className="text-[10.5px] text-[#6e6354]">0% vendor</span>
                                    </div>
                                  ) : (
                                    <StockSpeed demand={play.demand} stockDays={play.stockDays} />
                                  )}
                                </td>

                                <td
                                  className="py-2 pl-2 pr-2 text-right align-middle"
                                  onClick={e => e.stopPropagation()}
                                >
                                  <div className="inline-flex items-center justify-end gap-1.5">
                                    {play.waypointCommand ? (
                                      <CopyButton text={play.waypointCommand} label="/way" />
                                    ) : rowAhList ? (
                                      <CopyButton
                                        text={rowAhList}
                                        label={play.strategy === "crafting" ? "AH mats" : "AH list"}
                                      />
                                    ) : null}
                                    <a
                                      href={`https://umbralmarket.com/forever/item/${play.itemId}`}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="fv-btn-ghost h-7 px-2 rounded-[6px] text-[11px] font-medium inline-flex items-center gap-1"
                                      title="Check on Umbral Market"
                                    >
                                      AH <ExternalLink className="w-2.5 h-2.5" />
                                    </a>
                                    <button
                                      type="button"
                                      onClick={() => onToggleIgnored(play.itemId)}
                                      title="Skip this item and replace with next best play"
                                      className="p-1.5 rounded-[5px] text-[#6e6354] hover:text-[#f07a62] hover:bg-[#f07a62]/10 cursor-pointer"
                                    >
                                      <EyeOff className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </td>

                                <td className="py-2 pl-1 pr-3 text-right align-middle">
                                  <ChevronDown
                                    className={`w-4 h-4 text-[#6e6354] transition-transform duration-150 inline-block ${
                                      open ? "rotate-180 text-[#e5be67]" : ""
                                    }`}
                                  />
                                </td>
                              </tr>

                              {open && (
                                <tr>
                                  <td colSpan={8} className="p-0">
                                    <div className="fv-det px-4 py-3.5 space-y-3 text-xs">
                                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                                        <div className="p-2.5 rounded-[6px] bg-[#0d0b09] border border-[rgba(214,177,120,0.16)]">
                                          <div className="text-[10.5px] uppercase tracking-wider text-[#978a73]">Unit Profit</div>
                                          <div className="mt-1">
                                            <Money value={play.unitProfit} sign="+" tone="positive" size="sm" />
                                          </div>
                                          <div className="text-[10.5px] text-[#6e6354] mt-0.5">
                                            {play.cooldownHours ? "per CD craft" : `${play.unitsPerDay}× daily cap`}
                                          </div>
                                        </div>
                                        <div className="p-2.5 rounded-[6px] bg-[#0d0b09] border border-[rgba(214,177,120,0.16)]">
                                          <div className="text-[10.5px] uppercase tracking-wider text-[#f07a62]">Horde AH</div>
                                          <div className="mt-1">
                                            <Money value={floors?.horde ?? null} size="sm" />
                                          </div>
                                          <div className="text-[10.5px] text-[#6e6354] mt-0.5">EU PvP Horde</div>
                                        </div>
                                        <div className="p-2.5 rounded-[6px] bg-[#0d0b09] border border-[rgba(214,177,120,0.16)]">
                                          <div className="text-[10.5px] uppercase tracking-wider text-[#e5be67]">Blackwater</div>
                                          <div className="mt-1">
                                            <Money value={floors?.neutral ?? null} size="sm" />
                                          </div>
                                          <div className="text-[10.5px] text-[#6e6354] mt-0.5">Neutral reference</div>
                                        </div>
                                        <div className="p-2.5 rounded-[6px] bg-[#0d0b09] border border-[rgba(214,177,120,0.16)]">
                                          <div className="text-[10.5px] uppercase tracking-wider text-[#6ba5ec]">Alliance AH</div>
                                          <div className="mt-1">
                                            <Money value={floors?.alliance ?? null} size="sm" tone="muted" />
                                          </div>
                                          <div className="text-[10.5px] text-[#6e6354] mt-0.5">Cross-faction ceiling</div>
                                        </div>
                                      </div>

                                      {craftDeal && craftDeal.materials.length > 0 && (
                                        <div className="p-2.5 rounded-[6px] bg-[#0d0b09] border border-[rgba(214,177,120,0.16)] space-y-1.5">
                                          <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[#e5be67]">
                                            Reagents ({craftDeal.yieldQty > 1 ? `yields ×${craftDeal.yieldQty}` : "1× craft"})
                                          </div>
                                          <div className="flex flex-wrap gap-1.5">
                                            {craftDeal.materials.map((m, idx) => (
                                              <span
                                                key={`${m.id}-${idx}`}
                                                data-item-id={m.id}
                                                data-item-name={m.name}
                                                data-item-icon={m.icon}
                                                className="inline-flex items-center gap-1.5 px-2 py-1 rounded-[5px] bg-[#14100d] border border-[rgba(214,177,120,0.16)] text-[11px]"
                                              >
                                                <span className="font-semibold text-[#e5be67] tabular">{m.quantity}×</span>
                                                <span className="text-[#f1efe9]">{m.name}</span>
                                                <Money value={m.subtotal} size="xs" />
                                                <span
                                                  className={`text-[9.5px] font-semibold uppercase ${
                                                    m.priceSource === "vendor"
                                                      ? "text-[#7fd693]"
                                                      : (m.priceSource as string) === "craft"
                                                        ? "text-[#e5be67]"
                                                        : "text-[#f07a62]"
                                                  }`}
                                                >
                                                  {m.priceSource === "vendor"
                                                    ? "Vendor"
                                                    : (m.priceSource as string) === "craft"
                                                      ? "Craft"
                                                      : "AH"}
                                                </span>
                                              </span>
                                            ))}
                                          </div>
                                        </div>
                                      )}

                                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                                        <div className="text-[11px] text-[#978a73]">
                                          Item #{play.itemId} · {play.subLabel}
                                        </div>
                                        <div className="flex flex-wrap items-center gap-1.5">
                                          <CopyButton text={play.name} label="Copy name" size="sm" className="rounded-[6px]!" />
                                          {rowAhList && (
                                            <CopyButton
                                              text={rowAhList}
                                              label={play.strategy === "crafting" ? "Copy AH mats" : "Copy AH list"}
                                              size="sm"
                                              className="rounded-[6px]!"
                                            />
                                          )}
                                          {play.waypointCommand && (
                                            <CopyButton text={play.waypointCommand} label="Copy /way" size="sm" className="rounded-[6px]!" />
                                          )}
                                          <a
                                            href={`https://umbralmarket.com/forever/item/${play.itemId}`}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="fv-btn-ghost h-8 px-2.5 rounded-[6px] text-xs font-medium inline-flex items-center gap-1"
                                          >
                                            Umbral <ExternalLink className="w-3 h-3" />
                                          </a>
                                          <a
                                            href={`https://www.wowhead.com/forever/item=${play.itemId}`}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="fv-btn-ghost h-8 px-2.5 rounded-[6px] text-xs font-medium inline-flex items-center gap-1"
                                          >
                                            Wowhead <ExternalLink className="w-3 h-3" />
                                          </a>
                                          <button
                                            type="button"
                                            onClick={() => onToggleWatchlist(play.itemId)}
                                            className={`h-8 px-2.5 rounded-[6px] text-xs font-medium inline-flex items-center gap-1 cursor-pointer ${
                                              watched ? "fv-pill-active" : "fv-btn-ghost"
                                            }`}
                                          >
                                            <Star className={`w-3.5 h-3.5 ${watched ? "fill-[#e5be67]" : ""}`} />
                                            {watched ? "Watched" : "Watch"}
                                          </button>
                                        </div>
                                      </div>
                                    </div>
                                  </td>
                                </tr>
                              )}
                            </Fragment>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
