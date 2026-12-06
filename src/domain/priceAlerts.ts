import type { HouseKey, LookupItem } from "./types.ts";

export type AlertDirection = "below" | "above";

export interface PriceAlertRule {
  itemId: number;
  house: HouseKey;
  direction: AlertDirection;
  targetCopper: number;
}

export interface EvaluatedPriceAlert {
  rule: PriceAlertRule;
  itemName: string;
  currentCopper: number | null;
  triggered: boolean;
  deltaCopper: number | null;
}

export function evaluatePriceAlerts(
  rules: Record<number, PriceAlertRule>,
  itemsById: ReadonlyMap<number, LookupItem>
): EvaluatedPriceAlert[] {
  const results: EvaluatedPriceAlert[] = [];
  for (const rule of Object.values(rules)) {
    if (!Number.isSafeInteger(rule.targetCopper) || rule.targetCopper <= 0) continue;
    const item = itemsById.get(rule.itemId);
    const currentCopper = item?.prices[rule.house]?.floor ?? null;
    const triggered =
      currentCopper !== null &&
      (rule.direction === "below"
        ? currentCopper <= rule.targetCopper
        : currentCopper >= rule.targetCopper);
    const deltaCopper =
      currentCopper !== null ? currentCopper - rule.targetCopper : null;

    results.push({
      rule,
      itemName: item?.name || `Item #${rule.itemId}`,
      currentCopper,
      triggered,
      deltaCopper
    });
  }
  return results.sort((a, b) => Number(b.triggered) - Number(a.triggered) || a.itemName.localeCompare(b.itemName));
}
