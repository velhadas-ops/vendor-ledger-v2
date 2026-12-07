import { useCallback, useEffect, useState } from "react";
import type { CampaignStrategy } from "../domain/goldCampaign.ts";
import type { PriceAlertRule } from "../domain/priceAlerts.ts";
import type { RareVendorCheckEntry, RareVendorCheckStatus } from "../domain/rareVendors.ts";
import {
  closeLedgerTrade,
  createOpenTrade,
  type LedgerTrade,
  type TradeHouse,
  type TradeStrategyTag
} from "../domain/tradeLedger.ts";
import type { CraftingProfession } from "../domain/types.ts";

const STORAGE_KEY = "vendor-ledger-v2:prefs";

export interface GoldGoalState {
  objective: string;
  targetGold: string;
  currentGold: string;
  workingCapitalGold: string;
  characterLevel: string;
  fitToCurrentGold: boolean;
  strategies: Record<CampaignStrategy, boolean>;
  professions: CraftingProfession[];
}

export interface TraderPrefs {
  honoredDiscount: boolean;
  useVendorReagents: boolean;
  hideSpikes: boolean;
  hideAllianceVendors: boolean;
  watchlistIds: number[];
  ignoredIds: number[];
  goalCheckedKeys: string[];
  myProfessions: Partial<Record<CraftingProfession, number>>;
  priceAlerts: Record<number, PriceAlertRule>;
  cooldownUsedAt: Record<string, number>;
  rareVendorChecks: Record<number, RareVendorCheckEntry>;
  sessionBudgetGold: string;
  useBlackwater: boolean;
  tradeLedger: LedgerTrade[];
  goldGoal: GoldGoalState;
}

const DEFAULT_GOLD_GOAL: GoldGoalState = {
  objective: "100% Epic Mount",
  targetGold: "1000",
  currentGold: "0",
  workingCapitalGold: "",
  characterLevel: "60",
  fitToCurrentGold: false,
  strategies: {
    crafting: true,
    sniper: true,
    crossHouse: true,
    vendor: true,
    reverse: true
  },
  professions: []
};

const DEFAULT_PREFS: TraderPrefs = {
  honoredDiscount: false,
  useVendorReagents: true,
  hideSpikes: false,
  hideAllianceVendors: true,
  watchlistIds: [],
  ignoredIds: [],
  goalCheckedKeys: [],
  myProfessions: {},
  priceAlerts: {},
  cooldownUsedAt: {},
  rareVendorChecks: {},
  sessionBudgetGold: "250",
  useBlackwater: true,
  tradeLedger: [],
  goldGoal: DEFAULT_GOLD_GOAL
};

function loadPrefs(): TraderPrefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<TraderPrefs>;
    const gg = parsed.goldGoal;
    return {
      honoredDiscount: Boolean(parsed.honoredDiscount),
      useVendorReagents: parsed.useVendorReagents ?? true,
      hideSpikes: Boolean(parsed.hideSpikes),
      hideAllianceVendors: parsed.hideAllianceVendors ?? true,
      watchlistIds: Array.isArray(parsed.watchlistIds) ? parsed.watchlistIds.filter(Number.isInteger) : [],
      ignoredIds: Array.isArray(parsed.ignoredIds) ? parsed.ignoredIds.filter(Number.isInteger) : [],
      goalCheckedKeys: Array.isArray(parsed.goalCheckedKeys) ? parsed.goalCheckedKeys.map(String) : [],
      myProfessions: parsed.myProfessions && typeof parsed.myProfessions === "object" ? parsed.myProfessions : {},
      priceAlerts: parsed.priceAlerts && typeof parsed.priceAlerts === "object" ? parsed.priceAlerts : {},
      cooldownUsedAt: parsed.cooldownUsedAt && typeof parsed.cooldownUsedAt === "object" ? parsed.cooldownUsedAt : {},
      rareVendorChecks:
        parsed.rareVendorChecks && typeof parsed.rareVendorChecks === "object"
          ? parsed.rareVendorChecks
          : {},
      sessionBudgetGold:
        typeof parsed.sessionBudgetGold === "string" && parsed.sessionBudgetGold.trim() !== ""
          ? parsed.sessionBudgetGold
          : "250",
      useBlackwater: parsed.useBlackwater ?? true,
      tradeLedger: Array.isArray(parsed.tradeLedger)
        ? parsed.tradeLedger.filter(
            (t): t is LedgerTrade =>
              Boolean(t) &&
              typeof t.id === "string" &&
              typeof t.itemName === "string" &&
              Number.isFinite(t.qty) &&
              Number.isFinite(t.buyUnitCopper)
          )
        : [],
      goldGoal: gg
        ? {
            objective: typeof gg.objective === "string" ? gg.objective : DEFAULT_GOLD_GOAL.objective,
            targetGold: typeof gg.targetGold === "string" ? gg.targetGold : DEFAULT_GOLD_GOAL.targetGold,
            currentGold: typeof gg.currentGold === "string" ? gg.currentGold : DEFAULT_GOLD_GOAL.currentGold,
            workingCapitalGold:
              typeof gg.workingCapitalGold === "string" ? gg.workingCapitalGold : "",
            characterLevel:
              typeof gg.characterLevel === "string" && gg.characterLevel !== ""
                ? gg.characterLevel
                : DEFAULT_GOLD_GOAL.characterLevel,
            fitToCurrentGold: Boolean(gg.fitToCurrentGold),
            strategies: {
              crafting: gg.strategies?.crafting ?? true,
              sniper: gg.strategies?.sniper ?? true,
              crossHouse: gg.strategies?.crossHouse ?? true,
              vendor: gg.strategies?.vendor ?? true,
              reverse: gg.strategies?.reverse ?? true
            },
            professions: Array.isArray(gg.professions) ? gg.professions : []
          }
        : DEFAULT_GOLD_GOAL
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function useTraderPrefs() {
  const [prefs, setPrefs] = useState<TraderPrefs>(loadPrefs);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      // Ignore storage quota errors in private browsing.
    }
  }, [prefs]);

  const toggleHonored = useCallback(() => {
    setPrefs(p => ({ ...p, honoredDiscount: !p.honoredDiscount }));
  }, []);

  const toggleVendorReagents = useCallback(() => {
    setPrefs(p => ({ ...p, useVendorReagents: !p.useVendorReagents }));
  }, []);

  const toggleHideSpikes = useCallback(() => {
    setPrefs(p => ({ ...p, hideSpikes: !p.hideSpikes }));
  }, []);

  const toggleHideAllianceVendors = useCallback(() => {
    setPrefs(p => ({ ...p, hideAllianceVendors: !p.hideAllianceVendors }));
  }, []);

  const toggleWatchlist = useCallback((id: number) => {
    setPrefs(p => {
      const exists = p.watchlistIds.includes(id);
      return {
        ...p,
        watchlistIds: exists ? p.watchlistIds.filter(x => x !== id) : [...p.watchlistIds, id]
      };
    });
  }, []);

  const toggleIgnored = useCallback((id: number) => {
    setPrefs(p => {
      const exists = p.ignoredIds.includes(id);
      return {
        ...p,
        ignoredIds: exists ? p.ignoredIds.filter(x => x !== id) : [...p.ignoredIds, id]
      };
    });
  }, []);

  const clearIgnored = useCallback(() => {
    setPrefs(p => ({ ...p, ignoredIds: [] }));
  }, []);

  const toggleGoalChecked = useCallback((key: string) => {
    setPrefs(p => {
      const exists = p.goalCheckedKeys.includes(key);
      return {
        ...p,
        goalCheckedKeys: exists ? p.goalCheckedKeys.filter(k => k !== key) : [...p.goalCheckedKeys, key]
      };
    });
  }, []);

  const clearGoalChecked = useCallback(() => {
    setPrefs(p => ({ ...p, goalCheckedKeys: [] }));
  }, []);

  const setProfessionSkill = useCallback((prof: CraftingProfession, skill: number | null) => {
    setPrefs(p => {
      const next = { ...p.myProfessions };
      if (skill == null || skill <= 0) delete next[prof];
      else next[prof] = Math.min(300, Math.max(1, Math.round(skill)));
      return { ...p, myProfessions: next };
    });
  }, []);

  const updateGoldGoal = useCallback((patch: Partial<GoldGoalState>) => {
    setPrefs(p => ({ ...p, goldGoal: { ...p.goldGoal, ...patch } }));
  }, []);

  const setPriceAlert = useCallback((itemId: number, rule: PriceAlertRule | null) => {
    setPrefs(p => {
      const next = { ...p.priceAlerts };
      if (!rule) delete next[itemId];
      else next[itemId] = rule;
      return { ...p, priceAlerts: next };
    });
  }, []);

  const setCooldownUsed = useCallback((key: string, usedAtMs: number | null) => {
    setPrefs(p => {
      const next = { ...p.cooldownUsedAt };
      if (usedAtMs == null || usedAtMs <= 0) delete next[key];
      else next[key] = usedAtMs;
      return { ...p, cooldownUsedAt: next };
    });
  }, []);

  const setRareVendorCheck = useCallback(
    (itemId: number, status: RareVendorCheckStatus | null, atMs: number = Date.now()) => {
      setPrefs(p => {
        const next = { ...p.rareVendorChecks };
        if (!status) delete next[itemId];
        else next[itemId] = { status, atMs };
        return { ...p, rareVendorChecks: next };
      });
    },
    []
  );

  const setSessionBudgetGold = useCallback((val: string) => {
    setPrefs(p => ({ ...p, sessionBudgetGold: val }));
  }, []);

  const toggleUseBlackwater = useCallback(() => {
    setPrefs(p => ({ ...p, useBlackwater: !p.useBlackwater }));
  }, []);

  const addLedgerTrade = useCallback(
    (input: {
      itemId: number;
      itemName: string;
      icon?: string;
      quality?: number;
      strategy?: TradeStrategyTag;
      qty: number;
      buyUnitCopper: number;
      buyHouse?: TradeHouse;
      note?: string;
    }) => {
      const entry = createOpenTrade(input);
      setPrefs(p => ({ ...p, tradeLedger: [entry, ...p.tradeLedger].slice(0, 500) }));
    },
    []
  );

  const markLedgerTradeSold = useCallback(
    (tradeId: string, sellUnitCopper: number, sellHouse: TradeHouse = "horde") => {
      setPrefs(p => ({
        ...p,
        tradeLedger: p.tradeLedger.map(t =>
          t.id === tradeId ? closeLedgerTrade(t, sellUnitCopper, sellHouse) : t
        )
      }));
    },
    []
  );

  const deleteLedgerTrade = useCallback((tradeId: string) => {
    setPrefs(p => ({
      ...p,
      tradeLedger: p.tradeLedger.filter(t => t.id !== tradeId)
    }));
  }, []);

  const importLedgerTrades = useCallback((incoming: LedgerTrade[]) => {
    if (!incoming.length) return;
    setPrefs(p => ({
      ...p,
      tradeLedger: [...incoming, ...p.tradeLedger].slice(0, 500)
    }));
  }, []);

  return {
    prefs,
    watchlistSet: new Set(prefs.watchlistIds),
    ignoredSet: new Set(prefs.ignoredIds),
    goalCheckedSet: new Set(prefs.goalCheckedKeys),
    toggleHonored,
    toggleVendorReagents,
    toggleHideSpikes,
    toggleHideAllianceVendors,
    toggleWatchlist,
    toggleIgnored,
    clearIgnored,
    toggleGoalChecked,
    clearGoalChecked,
    setProfessionSkill,
    updateGoldGoal,
    setPriceAlert,
    setCooldownUsed,
    setRareVendorCheck,
    setSessionBudgetGold,
    toggleUseBlackwater,
    addLedgerTrade,
    markLedgerTradeSold,
    deleteLedgerTrade,
    importLedgerTrades
  };
}
