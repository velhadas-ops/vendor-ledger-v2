import type { ItemHistorySummary } from "./history.ts";
import type { CraftingProfession, HouseKey } from "./types.ts";

export interface CooldownDefinition {
  key: string;
  name: string;
  profession: CraftingProfession;
  hours: number;
  productId: number;
  productName: string;
  icon: string;
  reagents: readonly [number, number, string][];
}

export const CLASSIC_COOLDOWNS: readonly CooldownDefinition[] = Object.freeze([
  {
    key: "mooncloth",
    name: "Mooncloth",
    profession: "tailoring",
    hours: 96,
    productId: 14342,
    productName: "Mooncloth",
    icon: "inv_fabric_moonrag_01",
    reagents: [[14256, 2, "Felcloth"]]
  },
  {
    key: "arcanite",
    name: "Transmute: Arcanite",
    profession: "alchemy",
    hours: 48,
    productId: 12360,
    productName: "Arcanite Bar",
    icon: "inv_misc_stonetablet_05",
    reagents: [
      [12359, 1, "Thorium Bar"],
      [12363, 1, "Arcane Crystal"]
    ]
  },
  {
    key: "legionite",
    name: "Transmute: Legionite",
    profession: "alchemy",
    hours: 48,
    productId: 251290,
    productName: "Legionite Bar",
    icon: "inv_ingot_feliron",
    reagents: [
      [251291, 1, "Heavy Thorium Bar"],
      [248819, 1, "Fel Crystal"]
    ]
  },
  {
    key: "salt-shaker",
    name: "Salt Shaker",
    profession: "leatherworking",
    hours: 72,
    productId: 15409,
    productName: "Refined Deeprock Salt",
    icon: "inv_misc_dust_02",
    reagents: [[8150, 1, "Deeprock Salt"]]
  },
  {
    key: "undeath-to-water",
    name: "Transmute: Undeath to Water",
    profession: "alchemy",
    hours: 23,
    productId: 7080,
    productName: "Essence of Water",
    icon: "spell_nature_acid_01",
    reagents: [[12808, 1, "Essence of Undeath"]]
  },
  {
    key: "earth-to-water",
    name: "Transmute: Earth to Water",
    profession: "alchemy",
    hours: 23,
    productId: 7080,
    productName: "Essence of Water",
    icon: "spell_nature_acid_01",
    reagents: [[7076, 1, "Essence of Earth"]]
  },
  {
    key: "fire-to-earth",
    name: "Transmute: Fire to Earth",
    profession: "alchemy",
    hours: 23,
    productId: 7076,
    productName: "Essence of Earth",
    icon: "spell_nature_strengthofearthtotem02",
    reagents: [[7078, 1, "Essence of Fire"]]
  },
  {
    key: "water-to-air",
    name: "Transmute: Water to Air",
    profession: "alchemy",
    hours: 23,
    productId: 7082,
    productName: "Essence of Air",
    icon: "spell_nature_earthbind",
    reagents: [[7080, 1, "Essence of Water"]]
  },
  {
    key: "life-to-earth",
    name: "Transmute: Life to Earth",
    profession: "alchemy",
    hours: 23,
    productId: 7076,
    productName: "Essence of Earth",
    icon: "spell_nature_strengthofearthtotem02",
    reagents: [[12803, 1, "Living Essence"]]
  }
]);

export interface EvaluatedCooldown {
  def: CooldownDefinition;
  usedAtMs: number | null;
  readyAtMs: number | null;
  remainingMs: number;
  isReady: boolean;
  hordeProductFloor: number | null;
  hordeNet: number | null;
  hordeMatCost: number | null;
  bestMatCost: number | null;
  bhMatSavings: number;
  cheaperBhMats: string[];
  usesBhOnlyMats: boolean;
  profitHorde: number | null;
  profitBestMats: number | null;
  dailyProfit: number | null;
  med14d: number | null;
  isSpiked: boolean;
}

export function formatCooldownRemaining(remainingMs: number): string {
  if (remainingMs <= 0) return "Ready now";
  const totalMinutes = Math.ceil(remainingMs / 60_000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const mins = totalMinutes % 60;
  if (days > 0) return `${days}d ${hours}h left`;
  if (hours > 0) return `${hours}h ${mins}m left`;
  return `${mins}m left`;
}

export function evaluateCooldowns(
  houseFloors: ReadonlyMap<number, Partial<Record<HouseKey, number>>>,
  cooldownUsedAt: Readonly<Record<string, number>>,
  nowMs: number,
  defs: readonly CooldownDefinition[] = CLASSIC_COOLDOWNS,
  historyMap?: ReadonlyMap<number, ItemHistorySummary> | null
): EvaluatedCooldown[] {
  return defs
    .map(def => {
      const usedAtMs =
        typeof cooldownUsedAt[def.key] === "number" && cooldownUsedAt[def.key] > 0
          ? cooldownUsedAt[def.key]
          : null;
      const readyAtMs = usedAtMs !== null ? usedAtMs + def.hours * 3_600_000 : null;
      const remainingMs = readyAtMs !== null ? Math.max(0, readyAtMs - nowMs) : 0;
      const isReady = remainingMs === 0;

      const productPrices = houseFloors.get(def.productId);
      const hordeProductFloor = productPrices?.horde ?? null;
      const hist = historyMap?.get(def.productId);
      const med14d = hist && hist.daysCovered >= 4 && hist.med14d ? hist.med14d : null;
      const isSpiked = Boolean(
        hordeProductFloor !== null && med14d !== null && hordeProductFloor >= Math.round(med14d * 1.65)
      );
      const effectiveFloor =
        hordeProductFloor !== null && isSpiked && med14d !== null ? med14d : hordeProductFloor;
      const hordeNet = effectiveFloor !== null ? Math.floor((effectiveFloor * 95) / 100) : null;

      let hordeMatCost: number | null = 0;
      let bestMatCost: number | null = 0;
      const cheaperBhMats: string[] = [];
      let usesBhOnlyMats = false;

      for (const [matId, qty, matName] of def.reagents) {
        const prices = houseFloors.get(matId);
        const hPrice = prices?.horde ?? null;
        const bhPrice = prices?.neutral ?? null;
        if (hPrice === null) {
          hordeMatCost = null;
        } else if (hordeMatCost !== null) {
          hordeMatCost += hPrice * qty;
        }

        const bestUnit =
          hPrice !== null && bhPrice !== null
            ? Math.min(hPrice, bhPrice)
            : hPrice ?? bhPrice;
        if (bestUnit === null) {
          bestMatCost = null;
        } else if (bestMatCost !== null) {
          bestMatCost += bestUnit * qty;
        }

        if (hPrice === null && bhPrice !== null) {
          usesBhOnlyMats = true;
        }
        if (hPrice !== null && bhPrice !== null && bhPrice < hPrice) {
          cheaperBhMats.push(matName);
        }
      }

      const bhMatSavings =
        hordeMatCost !== null && bestMatCost !== null ? Math.max(0, hordeMatCost - bestMatCost) : 0;
      const profitHorde = hordeNet !== null && hordeMatCost !== null ? hordeNet - hordeMatCost : null;
      const profitBestMats = hordeNet !== null && bestMatCost !== null ? hordeNet - bestMatCost : null;
      const dailyProfit =
        profitBestMats !== null ? Math.floor(profitBestMats / (def.hours / 24)) : null;

      return {
        def,
        usedAtMs,
        readyAtMs,
        remainingMs,
        isReady,
        hordeProductFloor,
        hordeNet,
        hordeMatCost,
        bestMatCost,
        bhMatSavings,
        cheaperBhMats,
        usesBhOnlyMats,
        profitHorde,
        profitBestMats,
        dailyProfit,
        med14d,
        isSpiked
      };
    })
    .sort((a, b) => (b.dailyProfit ?? -Infinity) - (a.dailyProfit ?? -Infinity));
}
