import { Fragment, useDeferredValue, useMemo, useState } from "react";
import { Check, ChevronDown, Compass, ExternalLink, EyeOff, Plus, RefreshCw, RotateCcw, Sparkles, Star, TrendingUp, User, X } from "lucide-react";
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
import { CooldownTracker } from "../components/CooldownTracker.tsx";
import { CopyButton } from "../components/CopyButton.tsx";
import { ItemIcon, rarityTextClass } from "../components/ItemIcon.tsx";
import { Money } from "../components/Money.tsx";
import { ProfitCell } from "../components/ProfitCell.tsx";
import { StockSpeed } from "../components/StockSpeed.tsx";
import { VendorBadge } from "../components/VendorBadge.tsx";
import { DESK_ICONS, PROFESSION_ICONS, WowIcon } from "../components/WowIcon.tsx";

interface GoldGoalViewProps {
  opportunities: OpportunityItem[];
  craftingDeals: CraftingDeal[];
  crossHouseDeals: CrossHouseDeal[];
  reverseOpportunities: ReverseOpportunityItem[];
  sniperDeals: SniperDeal[];
  vendors: VendorCatalog | null;
  houseFloors: ReadonlyMap<number, Partial<Record<HouseKey, number>>>;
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
  cooldownUsedAt: Readonly<Record<string, number>>;
  nowMs: number;
  onSetCooldownUsed: (key: string, usedAtMs: number | null) => void;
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
    icon: string;
    bar: string;
    badge: string;
    accentBorder: string;
  }
> = {
  crafting: {
    label: "Crafting & CDs",
    groupTitle: "Crafting & Cooldowns",
    short: "Crafting",
    desc: "Fast crafts & daily cooldowns",
    icon: DESK_ICONS.crafting,
    bar: "bg-[#f3c95f]",
    badge: "bg-[#f3c95f]/15 text-[#ffdf8e] border-[#f3c95f]/35",
    accentBorder: "border-l-[#f3c95f]"
  },
  sniper: {
    label: "AH Sniper",
    groupTitle: "AH Sniper Flips (BoE Gear & Epics)",
    short: "Sniper",
    desc: "Underpriced Horde gear ≥2g",
    icon: DESK_ICONS.sniper,
    bar: "bg-[#c67df7]",
    badge: "bg-[#c67df7]/15 text-[#dcb0fb] border-[#c67df7]/35",
    accentBorder: "border-l-[#c67df7]"
  },
  crossHouse: {
    label: "Cross-House",
    groupTitle: "Cross-House Arbitrage (Horde ↔ Blackwater)",
    short: "Cross-house",
    desc: "Verified Horde ↔ Blackwater",
    icon: DESK_ICONS.cross,
    bar: "bg-[#569bf0]",
    badge: "bg-[#569bf0]/15 text-[#8cc0fb] border-[#569bf0]/35",
    accentBorder: "border-l-[#569bf0]"
  },
  vendor: {
    label: "Vendor Flips",
    groupTitle: "Horde Vendor → AH Flips",
    short: "Vendor",
    desc: "Buy NPC vendor → list Horde AH",
    icon: DESK_ICONS.opportunities,
    bar: "bg-[#7fd693]",
    badge: "bg-[#7fd693]/15 text-[#9ee0ad] border-[#7fd693]/35",
    accentBorder: "border-l-[#7fd693]"
  },
  reverse: {
    label: "Instant Snipes",
    groupTitle: "Instant AH → Vendor Snipes",
    short: "Instant",
    desc: "AH below vendor sellback (0% cut)",
    icon: DESK_ICONS.reverse,
    bar: "bg-[#f09a62]",
    badge: "bg-[#f09a62]/15 text-[#f6b98f] border-[#f09a62]/35",
    accentBorder: "border-l-[#f09a62]"
  }
};

function marketSourceTag(source: PlayBuySource): { label: string; cls: string } {
  if (source === "vendor") {
    return {
      label: "Vendor",
      cls: "bg-[#7fd693]/14 text-[#9ee0ad] border border-[#7fd693]/30"
    };
  }
  if (source === "ah-neutral") {
    return {
      label: "Blackwater",
      cls: "bg-[#f3c95f]/14 text-[#ffdf8e] border border-[#f3c95f]/35"
    };
  }
  return {
    label: "Horde AH",
    cls: "bg-[#e0503f]/15 text-[#f49d90] border border-[#e0503f]/35"
  };
}

const PRESETS = [
  { target: "90", label: "90g · Lv 40 Mount", objective: "Level 40 Mount" },
  { target: "250", label: "250g · Raid Prep", objective: "Pre-BiS & Consumables" },
  { target: "1000", label: "1,000g · 100% Epic Mount", objective: "100% Epic Mount" },
  { target: "2000", label: "2,000g · Goblin Bankroll", objective: "Trading Bankroll" }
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
  cooldownUsedAt,
  nowMs,
  onSetCooldownUsed,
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

  const goalReached = plan.targetCopper > 0 && plan.remainingCopper === 0;

  return (
    <div className="space-y-4">
      {/* Campaign Hero & Live Progress Tracker */}
      <section
        className="fv-panel relative overflow-hidden p-5 sm:p-6"
        style={{
          backgroundImage:
            "radial-gradient(520px 220px at 96% 0%, rgba(243,201,95,0.13), transparent 72%), linear-gradient(180deg, #171c24 0%, #12161d 160px)"
        }}
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <WowIcon icon={DESK_ICONS.goal} size={46} ring="gold" className="mt-0.5 rounded-[9px]!" />
            <div>
              <div className="text-[10.5px] font-bold tracking-[0.18em] uppercase text-[#c9a36b]">
                MULTI-STRATEGY GOLD CAMPAIGN <span className="fv-sep" /> EU PVP HORDE
              </div>
              <h1 className="font-display text-[26px] sm:text-[30px] font-bold tracking-[-0.03em] text-[#f3f1eb] leading-tight mt-0.5">
                {goalState.objective || "Gold Campaign"}
              </h1>
              <p className="text-[13.5px] text-[#909aa8] mt-1 max-w-2xl">
                Combines your best live Horde Crafting, AH Sniper flips, Cross-House spreads, Vendor Flips, and Instant Snipes into grouped daily action lists — Fast &amp; Steady movers only (Slow &amp; Rare excluded).
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {hordeAuctionatorList && (
              <CopyButton
                text={hordeAuctionatorList}
                label={`Copy Horde AH list (${hordeShoppingTerms.length})`}
                size="sm"
              />
            )}
            {neutralAuctionatorList && (
              <CopyButton
                text={neutralAuctionatorList}
                label={`Copy BH AH list (${neutralShoppingTerms.length})`}
                size="sm"
              />
            )}
            {allWaypoints && <CopyButton text={allWaypoints} label="Copy all /way" size="sm" />}
          </div>
        </div>

        {/* Presets */}
        <div className="flex flex-wrap items-center gap-1.5 mt-4">
          <span className="text-[11px] font-medium text-[#667080] mr-1">Presets:</span>
          {PRESETS.map(p => {
            const active = goalState.targetGold === p.target;
            return (
              <button
                key={p.target}
                type="button"
                onClick={() => onUpdateGoal({ targetGold: p.target, objective: p.objective })}
                className={`px-2.5 py-1 rounded-[7px] text-xs font-semibold cursor-pointer ${
                  active ? "fv-pill-active" : "fv-pill"
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>

        {/* Campaign Inputs */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mt-4">
          <label className="block">
            <span className="block text-[10px] font-bold uppercase tracking-[0.14em] text-[#909aa8] mb-1.5">
              Objective
            </span>
            <input
              type="text"
              value={goalState.objective}
              maxLength={60}
              onChange={e => onUpdateGoal({ objective: e.target.value })}
              className="fv-inset w-full h-10 px-3 rounded-[8px] text-sm text-[#f1efe9] focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="block text-[10px] font-bold uppercase tracking-[0.14em] text-[#909aa8] mb-1.5">
              Target gold
            </span>
            <div className="fv-inset h-10 px-3 rounded-[8px] flex items-center gap-2">
              <input
                type="number"
                min={1}
                step="10"
                value={goalState.targetGold}
                onChange={e => onUpdateGoal({ targetGold: e.target.value })}
                className="w-full bg-transparent text-sm font-bold text-[#ffdf8e] tabular focus:outline-none"
              />
              <span className="text-xs font-bold text-[#f3c95f]">g</span>
            </div>
          </label>
          <label className="block">
            <span className="block text-[10px] font-bold uppercase tracking-[0.14em] text-[#909aa8] mb-1.5">
              Gold you have now
            </span>
            <div className="fv-inset h-10 px-3 rounded-[8px] flex items-center gap-2">
              <input
                type="number"
                min={0}
                step="5"
                value={goalState.currentGold}
                onChange={e => onUpdateGoal({ currentGold: e.target.value })}
                className="w-full bg-transparent text-sm font-bold text-[#7fd693] tabular focus:outline-none"
              />
              <span className="text-xs font-bold text-[#f3c95f]">g</span>
            </div>
          </label>
          <label className="block">
            <span className="block text-[10px] font-bold uppercase tracking-[0.14em] text-[#909aa8] mb-1.5">
              Daily spend cap · optional
            </span>
            <div className="fv-inset h-10 px-3 rounded-[8px] flex items-center gap-2">
              <input
                type="number"
                min={0}
                step="10"
                value={goalState.workingCapitalGold}
                onChange={e => onUpdateGoal({ workingCapitalGold: e.target.value })}
                placeholder="No limit"
                className="w-full bg-transparent text-sm text-[#f1efe9] tabular placeholder:text-[#667080] focus:outline-none"
              />
              <span className="text-xs font-bold text-[#f3c95f]">g</span>
            </div>
          </label>
        </div>

        {/* Live Progress Bar + Quick Log Earned */}
        <div className="mt-5 p-3.5 rounded-[10px] bg-[#0c0f14] border border-[rgba(168,186,206,0.14)] space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-[#f1efe9]">Campaign Progress</span>
              <span className="font-mono-num font-bold text-[#ffdf8e]">
                {plan.progressPct.toFixed(1)}%
              </span>
              {goalReached && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#7fd693]/18 text-[#7fd693] border border-[#7fd693]/40 text-[11px] font-bold">
                  <Sparkles className="w-3 h-3" />
                  Goal reached!
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-[#667080]">Log sales:</span>
              {[10, 25, 50, 100].map(amt => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => addEarnedGold(amt)}
                  className="fv-btn-ghost px-2 py-0.5 rounded-[5px] text-[11px] font-semibold inline-flex items-center gap-0.5 cursor-pointer"
                >
                  <Plus className="w-2.5 h-2.5 text-[#7fd693]" />
                  {amt}g
                </button>
              ))}
            </div>
          </div>

          <div className="h-2.5 w-full rounded-full bg-[#171d27] overflow-hidden border border-[rgba(168,186,206,0.1)]">
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{
                width: `${plan.progressPct}%`,
                background: goalReached
                  ? "linear-gradient(90deg, #4ec974, #8fd494)"
                  : "linear-gradient(90deg, #27546a 0%, #c9a36b 65%, #f3c95f 100%)"
              }}
            />
          </div>
        </div>

        {/* 4-Stat Campaign Strip */}
        <div className="fv-stat-strip grid-cols-2 lg:grid-cols-4 mt-4">
          <div className="fv-stat-cell px-4 py-3">
            <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#909aa8]">STILL NEEDED</div>
            <div className="mt-1">
              <Money value={plan.remainingCopper} tone={goalReached ? "positive" : "gold"} size="lg" />
            </div>
            <div className="text-[11px] text-[#667080]">
              of <Money value={plan.targetCopper} size="sm" tone="muted" /> target
            </div>
          </div>

          <div className="fv-stat-cell px-4 py-3">
            <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#909aa8]">DAILY RUN PROFIT</div>
            <div className="mt-1">
              <Money value={plan.totalDailyProfit || null} sign={plan.totalDailyProfit > 0 ? "+" : ""} tone="positive" size="lg" />
            </div>
            <div className="text-[11px] text-[#667080]">
              Across {plan.plays.length} capped daily plays
            </div>
          </div>

          <div className="fv-stat-cell px-4 py-3">
            <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#909aa8]">EST. TIME TO GOAL</div>
            <div className="text-[22px] font-bold text-[#ffdf8e] mt-0.5 tabular">
              {goalReached
                ? "Done!"
                : plan.estimatedDays !== null
                  ? `~${plan.estimatedDays} ${plan.estimatedDays === 1 ? "day" : "days"}`
                  : "—"}
            </div>
            <div className="text-[11px] text-[#667080]">
              {plan.estimatedDays ? "At current live EU PvP margins" : "Enable strategies below"}
            </div>
          </div>

          <div className="fv-stat-cell px-4 py-3">
            <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#909aa8]">TODAY'S CAPITAL</div>
            <div className="mt-1"><Money value={plan.totalDailySpend} size="lg" /></div>
            <div className="text-[11px] text-[#667080]">
              {goalState.workingCapitalGold ? `Within ${goalState.workingCapitalGold}g cap` : "Total buy + mat spend"}
            </div>
          </div>
        </div>
      </section>

      {/* Tailored Character Profile & Highest-Speed Route Advisor */}
      <section
        className="fv-panel p-4 sm:p-5 space-y-4"
        style={{
          backgroundImage:
            "radial-gradient(460px 180px at 96% 0%, rgba(127,214,147,0.09), transparent 72%)"
        }}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-[10.5px] font-bold tracking-[0.16em] uppercase text-[#c9a36b]">
                <User className="w-3.5 h-3.5" />
                CHARACTER-TAILORED ROUTE ADVISOR
              </span>
              <span className="px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-[#1a222f] text-[#ffdf8e] border border-[rgba(243,201,95,0.28)]">
                Lv {plan.routeBrief.characterLevel} · max skill {plan.routeBrief.maxSkillCap}
              </span>
              <span className="px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-[#569bf0]/12 text-[#8cc0fb] border border-[#569bf0]/30">
                {plan.routeBrief.bankrollLabel}
              </span>
            </div>
            <h2 className="font-display text-[17px] sm:text-[18.5px] font-bold text-[#f3f1eb] mt-1">
              Set your level &amp; professions to unlock your fastest path
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onUpdateGoal({ fitToCurrentGold: !goalState.fitToCurrentGold })}
              className={`h-[32px] px-3 rounded-[8px] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer border transition-colors ${
                goalState.fitToCurrentGold
                  ? "bg-[#7fd693]/14 text-[#9ee0ad] border-[#7fd693]/40"
                  : "fv-pill text-[#c5cbd6]"
              }`}
              title="Caps today's playbook spend to the gold you currently have on hand."
            >
              <Check className={`w-3.5 h-3.5 ${goalState.fitToCurrentGold ? "opacity-100" : "opacity-30"}`} />
              Fit spend to my current gold
            </button>
            {activeProfEntries.length > 0 && (
              <button
                type="button"
                onClick={clearAllCharacterProfessions}
                className="fv-btn-ghost h-[32px] px-2.5 rounded-[8px] text-xs font-semibold cursor-pointer"
              >
                Use all professions
              </button>
            )}
          </div>
        </div>

        {/* Character Level + Quick Level Presets */}
        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <label className="inline-flex items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#909aa8]">
              Character Level
            </span>
            <input
              type="number"
              min={1}
              max={60}
              value={goalState.characterLevel}
              onChange={e => onUpdateGoal({ characterLevel: e.target.value })}
              className="fv-inset w-16 h-8 px-2.5 rounded-[7px] text-sm font-bold text-[#ffdf8e] tabular text-center focus:outline-none"
            />
          </label>
          <div className="flex flex-wrap items-center gap-1.5">
            {[20, 35, 40, 50, 60].map(lvl => (
              <button
                key={lvl}
                type="button"
                onClick={() => onUpdateGoal({ characterLevel: String(lvl) })}
                className={`h-8 px-2.5 rounded-[7px] text-xs font-semibold cursor-pointer ${
                  plan.routeBrief.characterLevel === lvl ? "fv-pill-active" : "fv-pill"
                }`}
              >
                Lv {lvl}
              </button>
            ))}
          </div>
          {plan.routeBrief.filteredByZoneCount > 0 && (
            <span className="text-[11px] text-[#909aa8] ml-auto">
              {plan.routeBrief.filteredByZoneCount} high-level vendor {plan.routeBrief.filteredByZoneCount === 1 ? "zone" : "zones"} safely skipped for Lv {plan.routeBrief.characterLevel}
            </span>
          )}
        </div>

        {/* Profession Picker */}
        <div className="space-y-2.5 pt-2 border-t border-[rgba(168,186,206,0.1)]">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#909aa8] mr-1">
              Your professions:
            </span>
            {PROF_LIST.map(prof => {
              const skill = myProfessions[prof] ?? 0;
              const active = skill > 0;
              return (
                <button
                  key={prof}
                  type="button"
                  onClick={() => toggleCharacterProfession(prof)}
                  className={`h-[32px] pl-1.5 pr-2.5 rounded-[7px] inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer ${
                    active ? "fv-pill-active" : "fv-pill"
                  }`}
                >
                  <WowIcon icon={PROFESSION_ICONS[prof]} size={17} ring={active ? "gold" : "bronze"} />
                  <span>{CRAFTING_PROFESSIONS[prof]}</span>
                  {active && (
                    <span className="px-1 py-0.5 rounded bg-black/30 text-[10px] font-mono-num text-[#ffdf8e] leading-none">
                      {skill}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Active Profession Skill Editors (1-300) */}
          {activeProfEntries.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {activeProfEntries.map(([prof, skill]) => (
                <div
                  key={prof}
                  className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-[8px] bg-[#0c0f14] border border-[rgba(243,201,95,0.28)] text-xs"
                >
                  <WowIcon icon={PROFESSION_ICONS[prof]} size={18} ring="gold" />
                  <span className="font-semibold text-[#f1efe9]">{CRAFTING_PROFESSIONS[prof]}</span>
                  <input
                    type="number"
                    min={1}
                    max={300}
                    value={skill}
                    onChange={e => onSetProfessionSkill(prof, Number(e.target.value) || 1)}
                    aria-label={`${CRAFTING_PROFESSIONS[prof]} skill level`}
                    className="fv-inset w-14 h-7 px-1.5 rounded-[5px] text-xs font-bold text-[#ffdf8e] text-center tabular focus:outline-none"
                  />
                  <div className="hidden sm:inline-flex items-center gap-1">
                    {[75, 150, 225, 300]
                      .filter(tier => tier <= plan.routeBrief.maxSkillCap || tier === skill)
                      .map(tier => (
                        <button
                          key={tier}
                          type="button"
                          onClick={() => onSetProfessionSkill(prof, tier)}
                          className={`px-1.5 py-0.5 rounded text-[10px] font-semibold cursor-pointer ${
                            skill === tier
                              ? "bg-[#f3c95f]/20 text-[#ffdf8e]"
                              : "text-[#667080] hover:text-[#c5cbd6]"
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
                    className="p-0.5 text-[#667080] hover:text-[#f07a62] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
              {plan.routeBrief.filteredBySkillCount > 0 && (
                <span className="text-[11px] text-[#909aa8]">
                  {plan.routeBrief.filteredBySkillCount} recipes above your skill hidden
                </span>
              )}
            </div>
          )}
        </div>

        {/* Live Tailored Highest-Speed Route Brief */}
        <div className="p-3.5 sm:p-4 rounded-[10px] bg-[#0c0f14] border border-[rgba(168,186,206,0.16)] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Compass className="w-4 h-4 text-[#f3c95f] shrink-0" />
              <span className="text-xs sm:text-[13px] font-bold text-[#f3f1eb] truncate">
                {plan.routeBrief.headline}
              </span>
            </div>
            {plan.routeBrief.exceedsCurrentGold && !goalState.fitToCurrentGold && (
              <button
                type="button"
                onClick={() => onUpdateGoal({ fitToCurrentGold: true })}
                className="px-2.5 py-1 rounded-[6px] text-[11px] font-semibold bg-[#f3c95f]/15 text-[#ffdf8e] border border-[#f3c95f]/35 hover:bg-[#f3c95f]/25 cursor-pointer"
              >
                Today's capital exceeds {goalState.currentGold}g — Fit to my gold
              </button>
            )}
          </div>

          {plan.routeBrief.steps.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              {plan.routeBrief.steps.map(step => (
                <div
                  key={step.badge}
                  className="p-3 rounded-[8px] bg-[#12161d] border border-[rgba(168,186,206,0.12)] space-y-1"
                >
                  <div className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#c9a36b]">
                    {step.badge}
                  </div>
                  <div className="text-[12.5px] font-semibold text-[#f1efe9] leading-snug">
                    {step.title}
                  </div>
                  <div className="text-[11px] text-[#909aa8] leading-relaxed">
                    {step.detail}
                  </div>
                </div>
              ))}
            </div>
          )}

          {plan.routeBrief.nextUnlocks.length > 0 && (
            <div className="pt-2.5 border-t border-[rgba(168,186,206,0.1)] flex flex-wrap items-center gap-2 text-[11px]">
              <span className="inline-flex items-center gap-1 font-semibold text-[#8fd494]">
                <TrendingUp className="w-3.5 h-3.5" />
                Biggest skill unlocks ahead:
              </span>
              {plan.routeBrief.nextUnlocks.map(u => (
                <span
                  key={`${u.profession}-${u.itemId}`}
                  data-item-id={u.itemId}
                  data-item-name={u.name}
                  className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[6px] bg-[#171c24] border border-[rgba(143,212,148,0.22)] text-[#c5cbd6] cursor-help"
                >
                  <span className="font-semibold text-[#ffdf8e]">
                    {CRAFTING_PROFESSIONS[u.profession]} {u.requiredSkill}
                  </span>
                  <span className="text-[#667080]">(+{u.skillGap})</span>
                  <span>→ {u.name}</span>
                  <Money value={u.dailyProfit} sign="+" tone="positive" size="sm" />
                  <span className="text-[#667080]">/d</span>
                </span>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Daily Cooldown Tracker */}
      <CooldownTracker
        houseFloors={houseFloors}
        myProfessions={myProfessions}
        cooldownUsedAt={cooldownUsedAt}
        nowMs={nowMs}
        onSetCooldownUsed={onSetCooldownUsed}
      />

      {/* Strategy Mix Cards */}
      <section className="fv-panel p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="fv-diamond-head font-ui text-[14px] font-semibold text-[#ffdf8e]">
            Your Gold Engines
          </span>
          <span className="text-xs text-[#667080]">Toggle which strategies you want in your daily 1,000g run</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-2.5">
          {CAMPAIGN_STRATEGY_ORDER.map(strategy => {
            const meta = STRATEGY_META[strategy];
            const active = Boolean(goalState.strategies[strategy]);
            const stat = plan.breakdown.find(b => b.strategy === strategy);
            return (
              <button
                key={strategy}
                type="button"
                onClick={() => toggleStrategy(strategy)}
                className={`p-3 rounded-[9px] text-left transition-all cursor-pointer flex items-start gap-3 ${
                  active
                    ? "fv-pill-active"
                    : "bg-[#0c0f14] border border-[rgba(168,186,206,0.12)] opacity-60 hover:opacity-90"
                }`}
              >
                <WowIcon icon={meta.icon} size={28} ring={active ? "gold" : "bronze"} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-semibold text-[#f1efe9] whitespace-nowrap">{meta.label}</span>
                    <span className="text-[10.5px] font-mono-num text-[#909aa8] whitespace-nowrap shrink-0">
                      {plan.poolCounts[strategy]} live
                    </span>
                  </div>
                  <div className="text-[11px] text-[#8c95a4] mt-0.5 truncate">{meta.desc}</div>
                  {active && stat && (
                    <div className="mt-1.5 flex items-center justify-between text-[11px]">
                      <Money value={stat.dailyProfit} sign="+" tone="positive" size="sm" />
                      <span className="text-[#ffdf8e] font-semibold tabular">{Math.round(stat.sharePct)}%</span>
                    </div>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {/* Visual Strategy Split Bar */}
        {plan.breakdown.length > 0 && (
          <div className="space-y-1.5">
            <div className="h-2 w-full rounded-full overflow-hidden flex bg-[#0c0f14] gap-[2px]">
              {plan.breakdown.map(b => (
                <div
                  key={b.strategy}
                  className={`${STRATEGY_META[b.strategy].bar} h-full transition-all`}
                  style={{ width: `${Math.max(3, b.sharePct)}%` }}
                  title={`${STRATEGY_META[b.strategy].label}: ${Math.round(b.sharePct)}% of daily profit`}
                />
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-4 text-[11px] text-[#909aa8]">
              {plan.breakdown.map(b => (
                <span key={b.strategy} className="inline-flex items-center gap-1.5">
                  <span className={`w-2 h-2 rounded-full ${STRATEGY_META[b.strategy].bar}`} />
                  <span>{STRATEGY_META[b.strategy].short}</span>
                  <b className="text-[#f1efe9] tabular">{Math.round(b.sharePct)}%</b>
                </span>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Today's Grouped Playbook */}
      <section className="fv-panel overflow-hidden">
        <div className="px-4 py-3 border-b border-[rgba(168,186,206,0.12)] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <span className="fv-diamond-head font-ui text-[14.5px] font-semibold text-[#ffdf8e]">
              Today's Playbook ({plan.plays.length} plays · {groupedPlays.length} {groupedPlays.length === 1 ? "group" : "groups"})
            </span>
            {plan.plays.length > 0 && (
              <span className="text-xs text-[#7fd693] tabular">
                {doneCount}/{plan.plays.length} done
                {doneProfit > 0 && (
                  <>
                    {" "}· <Money value={doneProfit} sign="+" tone="positive" size="sm" />
                  </>
                )}
              </span>
            )}
            <span
              className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[6px] bg-[#0c0f14] border border-[rgba(168,186,206,0.16)] text-[11px] text-[#909aa8]"
              title={freshness.detail}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  loadingPrices
                    ? "bg-[#f3c95f] animate-pulse"
                    : freshness.stale
                      ? "bg-[#e8a25a]"
                      : "bg-[#84c98e]"
                }`}
              />
              <span>
                {priceSource === "local" ? "Auctionator Local" : freshness.label}
                {lastCheckedText ? ` · checked ${lastCheckedText}` : ""}
              </span>
            </span>
            <button
              type="button"
              onClick={onRefreshPrices}
              disabled={loadingPrices}
              className="fv-btn-ghost h-7 px-2.5 rounded-[6px] text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              title="Re-fetch latest hourly prices and recalculate Gold Goal"
            >
              <RefreshCw className={`w-3 h-3 text-[#8cc0fb] ${loadingPrices ? "animate-spin" : ""}`} />
              <span>{loadingPrices ? "Updating…" : "Refresh prices"}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="fv-inset rounded-[7px] p-0.5 inline-flex items-center gap-0.5 text-xs flex-wrap">
              {(["all", ...CAMPAIGN_STRATEGY_ORDER] as const).map(tab => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setStrategyFilter(tab)}
                  className={`px-2 py-1 rounded-[5px] font-semibold cursor-pointer ${
                    strategyFilter === tab ? "fv-pill-active" : "text-[#909aa8] hover:text-[#f1efe9]"
                  }`}
                >
                  {tab === "all" ? "All groups" : STRATEGY_META[tab].short}
                </button>
              ))}
            </div>
            {doneCount > 0 && (
              <button
                type="button"
                onClick={onClearGoalChecked}
                className="text-xs text-[#909aa8] hover:text-[#ffdf8e] inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Reset run
              </button>
            )}
          </div>
        </div>

        {!groupedPlays.length ? (
          <div className="py-12 px-4 text-center text-sm text-[#909aa8]">
            {plan.plays.length
              ? "No plays in this strategy group. Switch back to All groups."
              : "No plays fit your current strategy toggles and spend cap. Enable more strategies or raise the spend cap."}
          </div>
        ) : (
          <div className="p-3 sm:p-4 space-y-4">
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
                    ? `Copy Horde AH buys (${group.hordeTerms.length})`
                    : `Copy Auctionator list (${group.hordeTerms.length})`;

              return (
                <div
                  key={group.strategy}
                  className={`rounded-[10px] border border-[rgba(168,186,206,0.14)] border-l-[3px] ${meta.accentBorder} bg-[#0e1218] overflow-hidden`}
                >
                  {/* Group Header */}
                  <div className="px-4 py-2.5 bg-[#131922] border-b border-[rgba(168,186,206,0.12)] flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                      <WowIcon icon={meta.icon} size={22} ring="bronze" />
                      <h3 className="font-ui text-[13.5px] font-bold text-[#f3f1eb]">
                        {meta.groupTitle}
                      </h3>
                      <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold border ${meta.badge}`}>
                        {group.plays.length} {group.plays.length === 1 ? "play" : "plays"}
                      </span>
                      {group.doneInGroup > 0 && (
                        <span className="text-[11px] font-semibold text-[#7fd693] tabular">
                          {group.doneInGroup}/{group.plays.length} done
                        </span>
                      )}
                      <span className="hidden md:inline-flex items-center gap-1.5 text-[11.5px] text-[#909aa8] ml-1">
                        <span>Capital</span>
                        <Money value={group.dailySpend} size="sm" />
                        <span className="text-[#4a5568]">·</span>
                        <span>Daily</span>
                        <Money value={group.dailyProfit} sign="+" tone="positive" size="sm" />
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {groupHordeList && (
                        <CopyButton text={groupHordeList} label={hordeButtonLabel} />
                      )}
                      {groupNeutralList && (
                        <CopyButton
                          text={groupNeutralList}
                          label={`Copy BH AH buys (${group.neutralTerms.length})`}
                        />
                      )}
                      {groupWaypoints && (
                        <CopyButton text={groupWaypoints} label="Copy group /way" />
                      )}
                    </div>
                  </div>

                  {/* Group Table */}
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse min-w-[860px]">
                      <thead>
                        <tr className="fv-table-head text-[10px] font-bold uppercase tracking-[0.12em] text-[#909aa8]">
                          <th className="py-2.5 pl-4 pr-2 w-10 text-center">DONE</th>
                          <th className="py-2.5 px-3 text-left">PLAY &amp; ACTION</th>
                          <th className="py-2.5 px-3 text-right w-[230px]">BUY / SELL PRICES</th>
                          <th className="py-2.5 px-3 text-right w-[120px]">CAPITAL</th>
                          <th className="py-2.5 px-3 text-right w-[140px]">DAILY PROFIT</th>
                          <th className="py-2.5 px-3 text-right w-[120px]">SPEED / CD</th>
                          <th className="py-2.5 pl-2 pr-4 text-right w-[185px]">TOOLS</th>
                          <th className="py-2.5 pl-1 pr-3 w-8" />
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
                                  className="py-2.5 pl-4 pr-2 text-center align-middle"
                                  onClick={e => e.stopPropagation()}
                                >
                                  <button
                                    type="button"
                                    onClick={() => onToggleGoalChecked(play.key)}
                                    aria-label={`Mark ${play.name} done`}
                                    className={`w-5 h-5 rounded-[5px] inline-grid place-items-center border cursor-pointer transition-colors ${
                                      checked
                                        ? "bg-[#7fd693] border-[#7fd693] text-[#0b0d11]"
                                        : "bg-[#0c0f14] border-[rgba(168,186,206,0.3)] hover:border-[#f3c95f]"
                                    }`}
                                  >
                                    {checked && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                                  </button>
                                </td>

                                <td className="py-2.5 px-3 align-middle">
                                  <div
                                    data-item-id={play.itemId}
                                    data-item-name={play.name}
                                    data-item-quality={play.quality}
                                    data-item-icon={play.icon}
                                    className="flex items-center gap-3 min-w-0"
                                  >
                                    <ItemIcon icon={play.icon} quality={play.quality} category={play.category} />
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-2 flex-wrap">
                                        <span
                                          className={`font-ui text-[13.5px] font-semibold leading-snug ${
                                            checked ? "line-through" : ""
                                          } ${rarityTextClass(play.quality)}`}
                                        >
                                          {play.name}
                                        </span>
                                      </div>
                                      <div className="text-[11.5px] text-[#c5cbd6] mt-0.5">{play.actionLabel}</div>
                                      {play.strategy === "vendor" ? (
                                        <div className="mt-1">
                                          <VendorBadge
                                            item={{ id: play.itemId, vendorNpc: play.vendorNpc }}
                                            vendors={vendors}
                                            compact
                                          />
                                        </div>
                                      ) : (
                                        <div className="text-[11px] text-[#667080]">{play.subLabel}</div>
                                      )}
                                    </div>
                                  </div>
                                </td>

                                <td className="py-2.5 px-3 text-right align-middle">
                                  <div className="flex flex-col items-end gap-1">
                                    <div className="inline-flex items-center justify-end gap-1.5 whitespace-nowrap">
                                      <span className="text-[10px] font-medium uppercase tracking-wider text-[#667080]">
                                        {play.strategy === "crafting" ? "Mats" : "Buy"}
                                      </span>
                                      <span className={`px-1.5 py-[1px] rounded-[4px] text-[9.5px] font-semibold leading-tight ${buyTag.cls}`}>
                                        {buyTag.label}
                                      </span>
                                      <Money value={play.unitCost} size="sm" />
                                    </div>
                                    <div className="inline-flex items-center justify-end gap-1.5 whitespace-nowrap">
                                      <span className="text-[10px] font-medium uppercase tracking-wider text-[#667080]">
                                        {play.strategy === "sniper" ? "Relist" : "Sell"}
                                      </span>
                                      <span className={`px-1.5 py-[1px] rounded-[4px] text-[9.5px] font-semibold leading-tight ${sellTag.cls}`}>
                                        {sellTag.label}
                                      </span>
                                      <Money value={play.unitSell || null} size="sm" tone="gold" />
                                    </div>
                                  </div>
                                </td>

                                <td className="py-2.5 px-3 text-right align-middle">
                                  <Money value={play.dailySpend} />
                                  <div className="text-[10.5px] text-[#667080] mt-0.5 tabular">
                                    {play.cooldownHours ? "per craft" : `${play.unitsPerDay}× / day`}
                                  </div>
                                </td>

                                <td className="py-2.5 px-3 text-right align-middle">
                                  <ProfitCell profit={play.dailyProfit} roi={play.roi} />
                                </td>

                                <td className="py-2.5 px-3 text-right align-middle">
                                  {play.cooldownHours ? (
                                    <div className="flex flex-col items-end">
                                      <span className="text-xs font-bold text-[#eea08e]">
                                        {play.cooldownHours % 24 === 0 ? `${play.cooldownHours / 24}d cooldown` : `${play.cooldownHours}h CD`}
                                      </span>
                                      <span className="text-[10.5px] text-[#667080]">amortized / day</span>
                                    </div>
                                  ) : play.stockDays === 0 ? (
                                    <div className="flex flex-col items-end">
                                      <span className="text-xs font-bold text-[#7fd693]">Instant</span>
                                      <span className="text-[10.5px] text-[#667080]">0% vendor sale</span>
                                    </div>
                                  ) : (
                                    <StockSpeed demand={play.demand} stockDays={play.stockDays} />
                                  )}
                                </td>

                                <td
                                  className="py-2.5 pl-2 pr-2 text-right align-middle"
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
                                      className="fv-btn-ghost px-2 py-1 rounded-[5px] text-[11px] font-semibold inline-flex items-center gap-1"
                                      title="Check on Umbral Market"
                                    >
                                      AH <ExternalLink className="w-2.5 h-2.5" />
                                    </a>
                                    <button
                                      type="button"
                                      onClick={() => onToggleIgnored(play.itemId)}
                                      title="Skip this item and replace with next best play"
                                      className="p-1.5 rounded-[5px] text-[#667080] hover:text-[#f07a62] hover:bg-[#f07a62]/10 cursor-pointer"
                                    >
                                      <EyeOff className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </td>

                                <td className="py-2.5 pl-1 pr-3 text-right align-middle">
                                  <ChevronDown
                                    className={`w-4 h-4 text-[#667080] transition-transform duration-150 inline-block ${
                                      open ? "rotate-180 text-[#f3c95f]" : ""
                                    }`}
                                  />
                                </td>
                              </tr>

                              {open && (
                                <tr>
                                  <td colSpan={8} className="p-0">
                                    <div className="fv-det px-5 py-4 space-y-3 text-xs">
                                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                                        <div className="p-2.5 rounded-[7px] bg-[#0c0f14] border border-[rgba(168,186,206,0.12)]">
                                          <div className="text-[10px] uppercase tracking-wider text-[#909aa8]">Unit Profit</div>
                                          <div className="mt-1">
                                            <Money value={play.unitProfit} sign="+" tone="positive" size="sm" />
                                          </div>
                                          <div className="text-[10.5px] text-[#667080] mt-0.5">
                                            {play.cooldownHours ? "per cooldown craft" : `${play.unitsPerDay}× daily cap`}
                                          </div>
                                        </div>
                                        <div className="p-2.5 rounded-[7px] bg-[#0c0f14] border border-[rgba(224,80,63,0.22)]">
                                          <div className="text-[10px] uppercase tracking-wider text-[#f49d90]">Horde AH Floor</div>
                                          <div className="mt-1">
                                            <Money value={floors?.horde ?? null} size="sm" />
                                          </div>
                                          <div className="text-[10.5px] text-[#667080] mt-0.5">Live EU PvP Horde</div>
                                        </div>
                                        <div className="p-2.5 rounded-[7px] bg-[#0c0f14] border border-[rgba(243,201,95,0.22)]">
                                          <div className="text-[10px] uppercase tracking-wider text-[#ffdf8e]">Blackwater AH</div>
                                          <div className="mt-1">
                                            <Money value={floors?.neutral ?? null} size="sm" />
                                          </div>
                                          <div className="text-[10.5px] text-[#667080] mt-0.5">Neutral reference</div>
                                        </div>
                                        <div className="p-2.5 rounded-[7px] bg-[#0c0f14] border border-[rgba(86,155,240,0.22)]">
                                          <div className="text-[10px] uppercase tracking-wider text-[#8cc0fb]">Alliance AH</div>
                                          <div className="mt-1">
                                            <Money value={floors?.alliance ?? null} size="sm" tone="muted" />
                                          </div>
                                          <div className="text-[10.5px] text-[#667080] mt-0.5">Cross-faction ceiling</div>
                                        </div>
                                      </div>

                                      {craftDeal && craftDeal.materials.length > 0 && (
                                        <div className="p-3 rounded-[8px] bg-[#0c0f14]/80 border border-[rgba(168,186,206,0.12)] space-y-1.5">
                                          <div className="text-[10px] font-bold uppercase tracking-wider text-[#c9a36b]">
                                            Crafting Reagents ({craftDeal.yieldQty > 1 ? `yields ×${craftDeal.yieldQty}` : "1× craft"})
                                          </div>
                                          <div className="flex flex-wrap gap-2">
                                            {craftDeal.materials.map((m, idx) => (
                                              <span
                                                key={`${m.id}-${idx}`}
                                                data-item-id={m.id}
                                                data-item-name={m.name}
                                                data-item-icon={m.icon}
                                                className="inline-flex items-center gap-1.5 px-2 py-1 rounded-[6px] bg-[#141a23] border border-[rgba(168,186,206,0.14)] text-[11px]"
                                              >
                                                <span className="font-bold text-[#ffdf8e] tabular">{m.quantity}×</span>
                                                <span className="text-[#f1efe9]">{m.name}</span>
                                                <Money value={m.subtotal} size="sm" />
                                                <span className={`text-[9.5px] font-semibold uppercase ${m.priceSource === "vendor" ? "text-[#9ee0ad]" : "text-[#f49d90]"}`}>
                                                  {m.priceSource === "vendor" ? "Vendor" : "AH"}
                                                </span>
                                              </span>
                                            ))}
                                          </div>
                                        </div>
                                      )}

                                      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                                        <div className="text-[11.5px] text-[#909aa8]">
                                          Item #{play.itemId} · {play.subLabel}
                                        </div>
                                        <div className="flex flex-wrap items-center gap-2">
                                          <CopyButton text={play.name} label="Copy name" size="sm" />
                                          {rowAhList && (
                                            <CopyButton
                                              text={rowAhList}
                                              label={play.strategy === "crafting" ? "Copy AH mats" : "Copy AH list"}
                                              size="sm"
                                            />
                                          )}
                                          {play.waypointCommand && (
                                            <CopyButton text={play.waypointCommand} label="Copy /way" size="sm" />
                                          )}
                                          <a
                                            href={`https://umbralmarket.com/forever/item/${play.itemId}`}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="fv-btn-ghost px-2.5 py-1.5 rounded-[6px] font-semibold inline-flex items-center gap-1"
                                          >
                                            Umbral <ExternalLink className="w-3 h-3" />
                                          </a>
                                          <a
                                            href={`https://www.wowhead.com/forever/item=${play.itemId}`}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="fv-btn-ghost px-2.5 py-1.5 rounded-[6px] font-semibold inline-flex items-center gap-1"
                                          >
                                            Wowhead <ExternalLink className="w-3 h-3" />
                                          </a>
                                          <button
                                            type="button"
                                            onClick={() => onToggleWatchlist(play.itemId)}
                                            className={`px-2.5 py-1.5 rounded-[6px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                                              watched ? "fv-pill-active" : "fv-btn-ghost"
                                            }`}
                                          >
                                            <Star className={`w-3.5 h-3.5 ${watched ? "fill-[#f3c95f]" : ""}`} />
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
