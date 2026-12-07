import type { MoneyPart, PriceAnomaly, SpeedBand } from "./types.ts";

export function effectiveVendorCost(basePrice: number, honoredDiscount = false): number {
  const clean = Math.max(0, Math.round(Number(basePrice) || 0));
  if (!honoredDiscount) return clean;
  // WoW Honored faction discount is 10% off vendor buy prices (rounded down to integer copper, minimum 1c if > 0)
  return clean > 0 ? Math.max(1, Math.floor((clean * 90) / 100)) : 0;
}

export function moneyParts(value: number): MoneyPart[] {
  const amount = Math.max(0, Math.round(Number(value) || 0));
  const gold = Math.floor(amount / 10000);
  const silver = Math.floor((amount % 10000) / 100);
  const copperPart = amount % 100;
  const parts: MoneyPart[] = [];
  if (gold) parts.push({ kind: "gold", amount: gold, display: gold.toLocaleString("en-US") });
  if (silver || gold) parts.push({ kind: "silver", amount: silver, display: String(silver).padStart(gold ? 2 : 1, "0") });
  parts.push({ kind: "copper", amount: copperPart, display: String(copperPart).padStart(silver || gold ? 2 : 1, "0") });
  return parts;
}

export function copper(value: number): string {
  return moneyParts(value)
    .map(part => `${part.display}${part.kind[0]}`)
    .join(" ");
}

export function roiPercent(ratio: number): string {
  const percent = ratio * 100;
  return `${percent.toLocaleString("en-US", {
    maximumFractionDigits: percent < 1 ? 2 : percent < 100 ? 1 : 0
  })}%`;
}

export function stockCoverage(quantity: unknown, dailySales: unknown): number | null {
  const qty = Number(quantity);
  const sales = Number(dailySales);
  return Number.isFinite(qty) && qty > 0 && Number.isFinite(sales) && sales > 0 ? qty / sales : null;
}

export function speedBand(days: number | null): SpeedBand {
  if (days === null || !Number.isFinite(days)) return "unknown";
  if (days <= 1) return "fast";
  if (days <= 3) return "steady";
  if (days <= 14) return "slow";
  return "rare";
}

export function speedLabel(days: number | null): string {
  switch (speedBand(days)) {
    case "fast":
      return "Fast";
    case "steady":
      return "Steady";
    case "slow":
      return "Slow";
    case "rare":
      return "Rare";
    default:
      return "Unknown";
  }
}

export function stockSpeedFill(days: number | null): number {
  if (days === null || !Number.isFinite(days) || days < 0) return 0;
  if (days <= 1) return Math.round(75 + (1 - days) * 25);
  if (days <= 3) return Math.round(45 + (3 - days) * 15);
  if (days <= 14) return Math.round(5 + ((14 - days) * 40) / 11);
  return Math.max(3, Math.round(70 / days));
}

export function stockDaysText(days: number): string {
  return days > 0 && days < 0.1 ? "<0.1" : days.toLocaleString("en-US", { maximumFractionDigits: 1 });
}

/**
 * Classic WoW 24-hour Auction House deposit:
 * - Horde / Alliance: 30% of NPC vendor sellback (15% for 12h, 60% for 48h)
 * - Blackwater (Neutral): 90% of NPC vendor sellback (3x faction AH!)
 */
export function classicAhDeposit24h(
  sellbackCopper: number | null | undefined,
  house: "horde" | "alliance" | "neutral" = "horde"
): number | null {
  const s = Number(sellbackCopper);
  if (!Number.isFinite(s) || s <= 0) return null;
  const rate = house === "neutral" ? 0.9 : 0.3;
  return Math.max(1, Math.floor(s * rate));
}

export function detectPriceAnomaly(
  floor: number | null | undefined,
  market: number | null | undefined,
  median?: number | null,
  change24?: number | null,
  historyMed14d?: number | null,
  allianceFloor?: number | null
): PriceAnomaly {
  const f = Number(floor) || 0;
  const h14 = Number(historyMed14d) || 0;
  const ally = Number(allianceFloor) || 0;

  // Catch 1-hour buyout resets where today's mkt spiked alongside floor, but 14-day history exposes it
  if (f > 0 && h14 > 0) {
    const histRatio = f / h14;
    if (histRatio >= 1.65) {
      return {
        level: "spike",
        ratio: histRatio,
        reason: `AH floor is ${histRatio.toFixed(1)}× its 14-day median (${copper(h14)}) — likely a temporary buyout reset.`
      };
    }
    if (histRatio >= 1.35) {
      return {
        level: "elevated",
        ratio: histRatio,
        reason: `AH floor is ${histRatio.toFixed(1)}× its 14-day median (${copper(h14)}) — verify before buying.`
      };
    }
  }

  // Catch extreme single-faction resets vs Alliance (e.g., 88g Horde craft that sells for 2.5g on Alliance)
  if (f > 0 && ally > 0 && f / ally >= 3.5 && f >= 50_000) {
    const allyRatio = f / ally;
    return {
      level: "spike",
      ratio: allyRatio,
      reason: `Horde floor is ${allyRatio.toFixed(1)}× Alliance AH (${copper(ally)}) — likely a reset wall.`
    };
  }

  const ref = Number(market) > 0 ? Number(market) : Number(median) > 0 ? Number(median) : 0;
  if (f <= 0 || ref <= 0) {
    return { level: "ok", ratio: null, reason: "" };
  }
  const ratio = f / ref;
  if (ratio >= 2.2) {
    return {
      level: "spike",
      ratio,
      reason: `AH floor is ${ratio.toFixed(1)}× market value — likely a reset or single overpriced listing.`
    };
  }
  if (ratio >= 1.5 || (Number.isFinite(Number(change24)) && Number(change24) >= 80)) {
    return {
      level: "elevated",
      ratio,
      reason: `AH floor is ${ratio.toFixed(1)}× market value — verify before buying.`
    };
  }
  return { level: "ok", ratio, reason: "" };
}

export function localObservationDate(day: number): Date {
  return new Date(Date.UTC(2020, 0, 1) + day * 86400000);
}
