import { useCallback, useEffect, useState } from "react";
import type { CraftingProfession } from "../domain/types.ts";

const STORAGE_KEY = "vendor-ledger-v2:prefs";

export interface TraderPrefs {
  honoredDiscount: boolean;
  useVendorReagents: boolean;
  hideSpikes: boolean;
  hideAllianceVendors: boolean;
  watchlistIds: number[];
  ignoredIds: number[];
  goalCheckedKeys: string[];
  myProfessions: Partial<Record<CraftingProfession, number>>;
}

const DEFAULT_PREFS: TraderPrefs = {
  honoredDiscount: false,
  useVendorReagents: true,
  hideSpikes: false,
  hideAllianceVendors: true,
  watchlistIds: [],
  ignoredIds: [],
  goalCheckedKeys: [],
  myProfessions: {}
};

function loadPrefs(): TraderPrefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<TraderPrefs>;
    return {
      honoredDiscount: Boolean(parsed.honoredDiscount),
      useVendorReagents: parsed.useVendorReagents ?? true,
      hideSpikes: Boolean(parsed.hideSpikes),
      hideAllianceVendors: parsed.hideAllianceVendors ?? true,
      watchlistIds: Array.isArray(parsed.watchlistIds) ? parsed.watchlistIds.filter(Number.isInteger) : [],
      ignoredIds: Array.isArray(parsed.ignoredIds) ? parsed.ignoredIds.filter(Number.isInteger) : [],
      goalCheckedKeys: Array.isArray(parsed.goalCheckedKeys) ? parsed.goalCheckedKeys.map(String) : [],
      myProfessions: parsed.myProfessions && typeof parsed.myProfessions === "object" ? parsed.myProfessions : {}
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
    setProfessionSkill
  };
}
