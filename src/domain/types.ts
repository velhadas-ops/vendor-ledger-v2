export type HouseKey = "horde" | "alliance" | "neutral";
export type PriceSourceKey = "api" | "local";
export type CraftingHouseKey = HouseKey | "local";
export type ItemCategory = "manuals" | "recipes" | "potions" | "supplies";
export type ReverseCategory = "gear" | "materials" | "recipes" | "consumables" | "other";
export type CraftingProfession =
  | "alchemy"
  | "blacksmithing"
  | "enchanting"
  | "engineering"
  | "leatherworking"
  | "tailoring"
  | "cooking"
  | "first-aid"
  | "mining";

export type CraftingCategory =
  | "armor"
  | "weapon"
  | "bag"
  | "consumable"
  | "trade-goods"
  | "enchant"
  | "other";

export type CraftingSlot =
  | "head"
  | "shoulder"
  | "chest"
  | "wrist"
  | "hands"
  | "waist"
  | "legs"
  | "feet"
  | "back"
  | "offhand"
  | "weapon-1h"
  | "weapon-2h"
  | "ranged"
  | "jewelry"
  | "bag"
  | "consumable"
  | "trade-goods"
  | "enchant"
  | "other";

export type SpeedBand = "fast" | "steady" | "slow" | "rare" | "unknown";
export type AnomalyLevel = "ok" | "elevated" | "spike";

export interface PriceAnomaly {
  level: AnomalyLevel;
  ratio: number | null;
  reason: string;
}

export interface AuctionScan {
  region?: string;
  faction?: string;
  set?: string;
  house?: number;
  label?: string;
  source?: PriceSourceKey;
  ts: number;
  observationDay?: number;
  metadataTs?: number | null;
  fields: string[];
  rows: (string | number | null | undefined)[][];
}

export interface HouseScans {
  alliance: AuctionScan;
  horde: AuctionScan;
  neutral: AuctionScan;
}

export interface VendorCatalogEntry {
  price: number;
  npc?: number | null;
  npccount?: number | null;
}

export type VendorCatalog = Record<number, VendorCatalogEntry>;

export interface SellbackCatalog {
  source?: string;
  generated?: string;
  clientBuild?: string;
  values: Record<number, [number, string, string]>;
}

export interface ItemCatalog {
  items: [number, string, string?][];
}

export interface VendorNpcRecord {
  name: string;
  zone: string | null;
}

export interface WaypointInfo {
  npc: number;
  name: string | null;
  zone: string | null;
  x?: number;
  y?: number;
  command: string | null;
}

export interface VendorRoute {
  name: string;
  zone: string;
  npc: number;
}

export interface MoneyPart {
  kind: "gold" | "silver" | "copper";
  amount: number;
  display: string;
}

export interface OpportunityItem {
  id: number;
  name: string;
  category: ItemCategory;
  firstAid?: boolean;
  baseCost: number;
  cost: number;
  ah: number;
  floor: number;
  net: number;
  profit: number | null;
  listed?: boolean;
  source: PriceSourceKey;
  roi: number | null;
  demand: number;
  potential: number;
  qty: number;
  stockQty: number;
  stockSource: string;
  stockDays: number | null;
  auctions: number;
  market: number;
  median: number;
  saleRate: number;
  change24: number;
  quality: number;
  icon: string;
  vendorNpc: number | null;
  vendorCount: number | null;
  allianceOnlyVendor: boolean;
  limitedStock?: boolean;
  anomaly: PriceAnomaly;
}

export interface ReverseOpportunityItem {
  id: number;
  name: string;
  category: ReverseCategory;
  itemClass: string;
  ah: number;
  sell: number;
  profit: number;
  totalProfit: number;
  roi: number;
  icon: string;
  quality: number;
  qty: number;
  market?: number;
  depthTier?: "deep" | "thin";
  estCheapQty?: number;
  source: PriceSourceKey;
}

export type CrossHouseSellability = "verified" | "speculative" | "ghost";

export interface CrossHouseDeal {
  id: number;
  name: string;
  category: ItemCategory;
  isGear?: boolean;
  icon: string;
  quality: number;
  buyHouse: HouseKey;
  sellHouse: HouseKey;
  buy: number;
  resale: number;
  resaleAfterCut: number;
  cutPercent: number;
  profit: number;
  roi: number;
  demand: number;
  stockQty: number;
  stockDays: number | null;
  buyQty: number;
  buyAuctions: number;
  sellAuctions: number;
  saleRate: number | null;
  market: number | null;
  avgSale: number | null;
  otherFactionHouse: HouseKey | null;
  otherFactionFloor: number | null;
  buyerSavings: number | null;
  sellability: CrossHouseSellability;
  sellabilityReason: string;
  deposit24h?: number | null;
  med14d?: number | null;
  bwMed14d?: number | null;
  bwActivityTier?: "active" | "thin" | "dead" | null;
  bwDailyChurn?: number | null;
  bwDaysListed14d?: number | null;
  prices: Record<HouseKey, number | null>;
}

export interface CraftingRecipeRaw {
  profession: string;
  product?: number | null;
  qty?: number | null;
  reagents?: [number, number][];
  name?: string;
  recipe?: number | null;
  spell?: number | null;
  skill?: number | null;
  yellow?: number | null;
  grey?: number | null;
  taught_by?: number[];
}

export interface CraftingRecipeFeed {
  recipes: CraftingRecipeRaw[];
}

export interface CraftingSubIngredient {
  id: number;
  name: string;
  icon: string;
  quantity: number;
  unitPrice: number | null;
  ahUnitPrice: number | null;
  vendorUnitPrice: number | null;
  priceSource: "ah" | "vendor" | "missing";
  subtotal: number | null;
  listedQty: number;
  missingReason: string;
}

export interface CraftingMaterial {
  id: number;
  name: string;
  icon: string;
  quantity: number;
  unitPrice: number | null;
  ahUnitPrice: number | null;
  vendorUnitPrice: number | null;
  craftUnitPrice?: number | null;
  craftRecipeName?: string | null;
  craftIngredients?: CraftingSubIngredient[];
  priceSource: "ah" | "vendor" | "craft" | "missing";
  subtotal: number | null;
  listedQty: number;
  missingReason: string;
}

export interface CraftingDeal {
  id: number;
  productId: number | null;
  name: string;
  category: CraftingCategory | "crafted";
  slot?: CraftingSlot;
  icon: string;
  quality: number | null;
  recipeName: string;
  recipeId: number | null;
  spell: number | null;
  profession: CraftingProfession;
  skill: number | null;
  skillEstimated?: boolean;
  isBop?: boolean;
  taughtBy: number[];
  taughtByNames: string[];
  yieldQty: number;
  cooldownHours: number | null;
  cooldownDays: number | null;
  materials: CraftingMaterial[];
  usesVendorReagent: boolean;
  cost: number | null;
  floor: number | null;
  market: number | null;
  vendorSellValue: number | null;
  vendorBeatsAh: boolean;
  gross: number | null;
  net: number | null;
  profit: number | null;
  roi: number | null;
  demand: number | null;
  saleRate: number | null;
  stockQty: number | null;
  stockSource: "online" | "local-peak";
  stockDays: number | null;
  dailyPotential: number | null;
  cutPercent: number;
  house: CraftingHouseKey;
  deposit24h?: number | null;
  med14d?: number | null;
  anomaly: PriceAnomaly;
}

export interface LookupHousePrice {
  floor: number;
  market: number;
  qty: number;
  demand: number;
  ts: number;
  change24: number;
}

export interface LookupItem {
  key: string;
  id: number;
  bkey: string;
  sfx: string;
  name: string;
  category: string;
  icon: string;
  quality: number;
  prices: Partial<Record<HouseKey, LookupHousePrice>>;
  local: { price: number; quantity: number; day: number } | null;
}

export interface AuctionatorObservation {
  price: number;
  day: number;
  quantity: number;
}

export interface AuctionatorParsed {
  prices: Map<number, AuctionatorObservation>;
  chunks: number;
  latestDay: number;
  latestCount: number;
}

export interface LocalScanPayload {
  available: boolean;
  reason?: string;
  version?: string;
  fileModified?: number;
  latestDay?: number;
  latestCount?: number;
  chunks?: number;
  prices?: [number, AuctionatorObservation][];
}
