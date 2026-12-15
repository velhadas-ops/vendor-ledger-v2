import { evaluatePriceAgainstHistory, type BwHouseMeta, type ItemHistorySummary } from "./history.ts";
import { stockCoverage } from "./money.ts";
import type { AuctionScan, HouseKey } from "./types.ts";

export type EventBuySignal = "buy-dip" | "craft-profit" | "stockpile" | "spiked" | "watch";

export interface DmfTurnInDef {
  id: number;
  name: string;
  tier: "20-ticket" | "12-ticket" | "8-ticket" | "4-ticket" | "1-ticket";
  tickets: number;
  turnInQty: number;
  maxRep: string;
  sourceType: "engineering" | "leatherworking" | "blacksmithing" | "drop";
  npc: string;
  craftReagents?: readonly [number, number][];
  tip: string;
}

export interface DmfTurnInRow extends DmfTurnInDef {
  icon: string;
  quality: number;
  floor: number | null;
  median: number;
  qty: number;
  change24: number;
  demand: number;
  saleRate: number;
  stockDays: number | null;
  discountVsMedianPct: number | null;
  costPerTurnIn: number | null;
  costPerTicket: number | null;
  costFor1200Tickets: number | null;
  craftCost: number | null;
  craftProfit: number | null;
  med14d: number | null;
  trend7dPct: number | null;
  isWallTrap: boolean;
  signal: EventBuySignal;
  signalNote: string;
}

export interface DmfDeckCardRow {
  id: number;
  name: string;
  rank: string;
  icon: string;
  floor: number | null;
  median: number;
  qty: number;
  change24: number;
  demand: number;
  discountVsMedianPct: number | null;
  isDip: boolean;
}

export interface DmfDeckRow {
  deckId: number;
  deckName: string;
  trinketName: string;
  role: string;
  icon: string;
  deckFloor: number | null;
  deckMedian: number;
  deckMed14d: number | null;
  deckQty: number;
  deckDemand: number;
  isSpikeTrap: boolean;
  spikeTrapReason: string | null;
  assembleCost: number | null;
  missingCardCount: number;
  assembleProfit: number | null; // floor(safeDeckPrice * 0.95) - assembleCost
  assembleRoi: number | null;
  cards: DmfDeckCardRow[];
}

export interface DmfSpecialItemDef {
  id: number;
  name: string;
  group: "raw-mat" | "exclusive";
  role: string;
  vendorCost?: number;
  waypoint?: string;
  tip: string;
}

export interface DmfSpecialItemRow extends DmfSpecialItemDef {
  icon: string;
  quality: number;
  floor: number | null;
  median: number;
  qty: number;
  change24: number;
  demand: number;
  saleRate: number;
  stockDays: number | null;
  discountVsMedianPct: number | null;
  vendorFlipProfit: number | null;
  med14d: number | null;
  trend7dPct: number | null;
  signal: EventBuySignal;
  signalNote: string;
}

export interface DmfTopPlay {
  id: number;
  name: string;
  icon: string;
  quality: number;
  kind: "turn-in" | "card" | "deck" | "raw-mat" | "exclusive";
  badge: string;
  signal: EventBuySignal;
  buyPrice: number;
  refPrice: number; // Median, Deck resale, or Craft resale
  estProfit: number; // Est. copper gain per unit / deck
  reason: string;
  maxBuyCap: number; // Recommended Auctionator maxPrice cap (copper)
  suggestedQty: number;
}

export interface DarkmoonMarketReport {
  turnIns: DmfTurnInRow[];
  decks: DmfDeckRow[];
  rawMats: DmfSpecialItemRow[];
  exclusives: DmfSpecialItemRow[];
  topPlays: DmfTopPlay[];
  cheapest1200: DmfTurnInRow | null;
  bestCraftTurnIn: DmfTurnInRow | null;
  bestDeckSpread: DmfDeckRow | null;
  buyNowCount: number;
}

// Verified Classic Era / WoW Forever Darkmoon Faire Ticket Turn-Ins
export const DMF_TURN_INS: readonly DmfTurnInDef[] = Object.freeze([
  // 20-ticket repeatable to 1,200+ tickets (the biggest gold movers!)
  {
    id: 15994,
    name: "Thorium Widget",
    tier: "20-ticket",
    tickets: 20,
    turnInQty: 6,
    maxRep: "Repeatable (1,200+ tickets)",
    sourceType: "engineering",
    npc: "Rinling",
    craftReagents: [[12359, 3], [14047, 1]],
    tip: "360 widgets = 1,200 tickets. Crafts from 3× Thorium Bar + 1× Runecloth."
  },
  {
    id: 15564,
    name: "Rugged Armor Kit",
    tier: "20-ticket",
    tickets: 20,
    turnInQty: 8,
    maxRep: "Repeatable (1,200+ tickets)",
    sourceType: "leatherworking",
    npc: "Chronos",
    craftReagents: [[8170, 5]],
    tip: "480 kits = 1,200 tickets. Crafts from 5× Rugged Leather."
  },
  {
    id: 12644,
    name: "Dense Grinding Stone",
    tier: "20-ticket",
    tickets: 20,
    turnInQty: 8,
    maxRep: "Repeatable (1,200+ tickets)",
    sourceType: "blacksmithing",
    npc: "Kerri Hicks",
    craftReagents: [[12365, 4]],
    tip: "480 stones = 1,200 tickets. Crafts from 4× Dense Stone — huge volume."
  },
  {
    id: 19933,
    name: "Glowing Scorpid Blood",
    tier: "20-ticket",
    tickets: 20,
    turnInQty: 10,
    maxRep: "Repeatable (1,200+ tickets)",
    sourceType: "drop",
    npc: "Yebb Neblegear",
    tip: "600 bloods = 1,200 tickets. Often the cheapest 20-ticket drop right before DMF."
  },
  {
    id: 11404,
    name: "Evil Bat Eye",
    tier: "20-ticket",
    tickets: 20,
    turnInQty: 10,
    maxRep: "Repeatable (1,200+ tickets)",
    sourceType: "drop",
    npc: "Yebb Neblegear",
    tip: "600 eyes = 1,200 tickets. Spikes heavily on DMF opening weekend."
  },

  // 12-ticket (up to 2,500 rep)
  {
    id: 5117,
    name: "Vibrant Plume",
    tier: "12-ticket",
    tickets: 12,
    turnInQty: 5,
    maxRep: "Up to 2,500 rep",
    sourceType: "drop",
    npc: "Yebb Neblegear",
    tip: "Very cheap per-ticket option for players starting their DMF grind."
  },
  {
    id: 11590,
    name: "Mechanical Repair Kit",
    tier: "12-ticket",
    tickets: 12,
    turnInQty: 6,
    maxRep: "Up to 2,500 rep",
    sourceType: "engineering",
    npc: "Rinling",
    craftReagents: [[3860, 1], [4338, 1], [10505, 1]],
    tip: "Engineering mid-tier turn-in; also used by raiders."
  },
  {
    id: 7945,
    name: "Big Black Mace",
    tier: "12-ticket",
    tickets: 12,
    turnInQty: 1,
    maxRep: "Up to 2,500 rep",
    sourceType: "blacksmithing",
    npc: "Kerri Hicks",
    tip: "Single-item Blacksmithing turn-in (12 tickets per mace)."
  },
  {
    id: 8185,
    name: "Turtle Scale Leggings",
    tier: "12-ticket",
    tickets: 12,
    turnInQty: 1,
    maxRep: "Up to 2,500 rep",
    sourceType: "leatherworking",
    npc: "Chronos",
    tip: "Single-item Leatherworking turn-in (12 tickets per pair)."
  },

  // 8-ticket (up to 1,100 rep)
  {
    id: 4582,
    name: "Soft Bushy Tail",
    tier: "8-ticket",
    tickets: 8,
    turnInQty: 5,
    maxRep: "Up to 1,100 rep",
    sourceType: "drop",
    npc: "Yebb Neblegear",
    tip: "Fast early-rep drop turn-in; cheap to stockpile off-week."
  },
  {
    id: 3835,
    name: "Green Iron Bracers",
    tier: "8-ticket",
    tickets: 8,
    turnInQty: 3,
    maxRep: "Up to 1,100 rep",
    sourceType: "blacksmithing",
    npc: "Kerri Hicks",
    tip: "Popular leveling craft that doubles as an 8-ticket DMF turn-in."
  },
  {
    id: 5739,
    name: "Barbaric Harness",
    tier: "8-ticket",
    tickets: 8,
    turnInQty: 3,
    maxRep: "Up to 1,100 rep",
    sourceType: "leatherworking",
    npc: "Chronos",
    tip: "Leatherworking 8-ticket turn-in."
  },
  {
    id: 9313,
    name: "Green Firework",
    tier: "8-ticket",
    tickets: 8,
    turnInQty: 36,
    maxRep: "Up to 1,100 rep",
    sourceType: "engineering",
    npc: "Rinling",
    tip: "36 per turn-in — watch for spike traps, sell into hype if already inflated."
  },

  // 4-ticket (up to 500 rep)
  {
    id: 3486,
    name: "Heavy Grinding Stone",
    tier: "4-ticket",
    tickets: 4,
    turnInQty: 7,
    maxRep: "Up to 500 rep",
    sourceType: "blacksmithing",
    npc: "Kerri Hicks",
    craftReagents: [[2838, 3]],
    tip: "Crafts from 3× Heavy Stone; high daily turnover."
  },
  {
    id: 4375,
    name: "Whirring Bronze Gizmo",
    tier: "4-ticket",
    tickets: 4,
    turnInQty: 7,
    maxRep: "Up to 500 rep",
    sourceType: "engineering",
    npc: "Rinling",
    craftReagents: [[2841, 2], [2592, 1]],
    tip: "Crafts from 2× Bronze Bar + 1× Wool Cloth."
  },
  {
    id: 11407,
    name: "Torn Bear Pelt",
    tier: "4-ticket",
    tickets: 4,
    turnInQty: 5,
    maxRep: "Up to 500 rep",
    sourceType: "drop",
    npc: "Yebb Neblegear",
    tip: "Early rep drop turn-in."
  },
  {
    id: 2314,
    name: "Toughened Leather Armor",
    tier: "4-ticket",
    tickets: 4,
    turnInQty: 3,
    maxRep: "Up to 500 rep",
    sourceType: "leatherworking",
    npc: "Chronos",
    tip: "Early Leatherworking turn-in."
  },

  // 1-ticket (starter rep)
  {
    id: 5134,
    name: "Small Furry Paw",
    tier: "1-ticket",
    tickets: 1,
    turnInQty: 5,
    maxRep: "Up to 170 rep",
    sourceType: "drop",
    npc: "Yebb Neblegear",
    tip: "Starter drop turn-in."
  },
  {
    id: 3240,
    name: "Coarse Weightstone",
    tier: "1-ticket",
    tickets: 1,
    turnInQty: 10,
    maxRep: "Up to 170 rep",
    sourceType: "blacksmithing",
    npc: "Kerri Hicks",
    tip: "Starter Blacksmithing turn-in."
  },
  {
    id: 4363,
    name: "Copper Modulator",
    tier: "1-ticket",
    tickets: 1,
    turnInQty: 5,
    maxRep: "Up to 170 rep",
    sourceType: "engineering",
    npc: "Rinling",
    tip: "Starter Engineering turn-in."
  },
  {
    id: 2309,
    name: "Embossed Leather Boots",
    tier: "1-ticket",
    tickets: 1,
    turnInQty: 3,
    maxRep: "Up to 170 rep",
    sourceType: "leatherworking",
    npc: "Chronos",
    tip: "Starter Leatherworking turn-in."
  }
]);

// All 4 Classic Darkmoon Decks + their exact 8 individual card IDs
const DMF_DECK_DEFS = [
  {
    deckId: 19228,
    deckName: "Beasts Deck",
    trinketName: "Darkmoon Card: Blue Dragon",
    role: "Healer BiS (Priest / Druid / Shaman)",
    cards: [
      { id: 19227, rank: "Ace", name: "Ace of Beasts" },
      { id: 19230, rank: "Two", name: "Two of Beasts" },
      { id: 19231, rank: "Three", name: "Three of Beasts" },
      { id: 19232, rank: "Four", name: "Four of Beasts" },
      { id: 19233, rank: "Five", name: "Five of Beasts" },
      { id: 19234, rank: "Six", name: "Six of Beasts" },
      { id: 19235, rank: "Seven", name: "Seven of Beasts" },
      { id: 19236, rank: "Eight", name: "Eight of Beasts" }
    ]
  },
  {
    deckId: 19267,
    deckName: "Elementals Deck",
    trinketName: "Darkmoon Card: Maelstrom",
    role: "Melee / PvP Burst",
    cards: [
      { id: 19268, rank: "Ace", name: "Ace of Elementals" },
      { id: 19269, rank: "Two", name: "Two of Elementals" },
      { id: 19270, rank: "Three", name: "Three of Elementals" },
      { id: 19271, rank: "Four", name: "Four of Elementals" },
      { id: 19272, rank: "Five", name: "Five of Elementals" },
      { id: 19273, rank: "Six", name: "Six of Elementals" },
      { id: 19274, rank: "Seven", name: "Seven of Elementals" },
      { id: 19275, rank: "Eight", name: "Eight of Elementals" }
    ]
  },
  {
    deckId: 19277,
    deckName: "Portals Deck",
    trinketName: "Darkmoon Card: Twisting Nether",
    role: "PvP / Solo Self-Res",
    cards: [
      { id: 19276, rank: "Ace", name: "Ace of Portals" },
      { id: 19278, rank: "Two", name: "Two of Portals" },
      { id: 19279, rank: "Three", name: "Three of Portals" },
      { id: 19280, rank: "Four", name: "Four of Portals" },
      { id: 19281, rank: "Five", name: "Five of Portals" },
      { id: 19282, rank: "Six", name: "Six of Portals" },
      { id: 19283, rank: "Seven", name: "Seven of Portals" },
      { id: 19284, rank: "Eight", name: "Eight of Portals" }
    ]
  },
  {
    deckId: 19257,
    deckName: "Warlords Deck",
    trinketName: "Darkmoon Card: Heroism",
    role: "Solo / Tank Sustain",
    cards: [
      { id: 19258, rank: "Ace", name: "Ace of Warlords" },
      { id: 19259, rank: "Two", name: "Two of Warlords" },
      { id: 19260, rank: "Three", name: "Three of Warlords" },
      { id: 19261, rank: "Four", name: "Four of Warlords" },
      { id: 19262, rank: "Five", name: "Five of Warlords" },
      { id: 19263, rank: "Six", name: "Six of Warlords" },
      { id: 19264, rank: "Seven", name: "Seven of Warlords" },
      { id: 19265, rank: "Eight", name: "Eight of Warlords" }
    ]
  }
] as const;

export const DMF_SPECIAL_ITEMS: readonly DmfSpecialItemDef[] = Object.freeze([
  // Raw materials behind the biggest DMF ticket crafts
  {
    id: 12359,
    name: "Thorium Bar",
    group: "raw-mat",
    role: "Crafts Thorium Widget (3× per widget)",
    tip: "Stockpile before DMF opens — Engineering ticket crafters burn thousands of bars."
  },
  {
    id: 14047,
    name: "Runecloth",
    group: "raw-mat",
    role: "Crafts Thorium Widget (1× per widget)",
    tip: "Paired with Thorium Bar for 20-ticket turn-ins; high liquidity."
  },
  {
    id: 8170,
    name: "Rugged Leather",
    group: "raw-mat",
    role: "Crafts Rugged Armor Kit (5× per kit)",
    tip: "2,400 Rugged Leather needed per 1,200-ticket necklace."
  },
  {
    id: 12365,
    name: "Dense Stone",
    group: "raw-mat",
    role: "Crafts Dense Grinding Stone (4× per stone)",
    tip: "1,920 Dense Stone per 1,200 tickets — huge demand surge during DMF."
  },
  {
    id: 2838,
    name: "Heavy Stone",
    group: "raw-mat",
    role: "Crafts Heavy Grinding Stone (3× per stone)",
    tip: "Used for 4-ticket rep turn-ins."
  },
  {
    id: 3860,
    name: "Mithril Bar",
    group: "raw-mat",
    role: "Crafts Mechanical Repair Kit",
    tip: "Used for 12-ticket Engineering turn-ins."
  },
  {
    id: 4338,
    name: "Mageweave Cloth",
    group: "raw-mat",
    role: "Crafts Mechanical Repair Kit",
    tip: "Paired with Mithril Bar for 12-ticket turn-ins."
  },
  {
    id: 2841,
    name: "Bronze Bar",
    group: "raw-mat",
    role: "Crafts Whirring Bronze Gizmo (2× per gizmo)",
    tip: "Used for 4-ticket Engineering turn-ins."
  },
  {
    id: 2592,
    name: "Wool Cloth",
    group: "raw-mat",
    role: "Crafts Whirring Bronze Gizmo (1× per gizmo)",
    tip: "Low-level Engineering turn-in mat."
  },

  // DMF Exclusive NPC Pets & Quest Items
  {
    id: 11325,
    name: "Dark Iron Ale Mug",
    group: "exclusive",
    role: "Jubling Pet Quest (2× needed at DMF)",
    tip: "Sold by Plugger Spazzring in BRD — players pay 2g–10g on AH during DMF to skip BRD!"
  },
  {
    id: 11027,
    name: "Wood Frog Box",
    group: "exclusive",
    role: "DMF Vendor Pet (Flik · Limited 1)",
    vendorCost: 10_000,
    waypoint: "/way Mulgore 37.2 38.6 Flik (Darkmoon Faire)",
    tip: "Costs 1g from Flik during DMF week (limited stock) — resells for 15g–30g+ off-week!"
  },
  {
    id: 11026,
    name: "Tree Frog Box",
    group: "exclusive",
    role: "DMF Vendor Pet (Flik · Unlimited)",
    vendorCost: 10_000,
    waypoint: "/way Mulgore 37.2 38.6 Flik (Darkmoon Faire)",
    tip: "Costs 1g from Flik during DMF week — easy off-week flip to pet collectors."
  },
  {
    id: 19221,
    name: "Darkmoon Special Reserve",
    group: "exclusive",
    role: "DMF Vendor Drink (Sylannia)",
    vendorCost: 50,
    waypoint: "/way Mulgore 37.2 38.6 Sylannia (Darkmoon Faire)",
    tip: "Exclusive DMF beverage."
  }
]);

interface ScanIndexRow {
  name: string;
  icon: string;
  quality: number;
  floor: number;
  median: number;
  qty: number;
  auctions: number;
  change24: number;
  demand: number;
  saleRate: number;
}

function medianOf(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

function indexPlainScan(scan: AuctionScan | null | undefined): Map<number, ScanIndexRow> {
  const map = new Map<number, ScanIndexRow>();
  if (!Array.isArray(scan?.fields) || !Array.isArray(scan?.rows)) return map;
  const idx = Object.fromEntries(scan.fields.map((f, i) => [f, i]));
  if (idx.id === undefined || idx.minp === undefined) return map;

  for (const row of scan.rows) {
    if ((idx.bkey !== undefined && row[idx.bkey]) || (idx.sfx !== undefined && row[idx.sfx])) continue;
    const id = Number(row[idx.id]);
    const floor = Number(row[idx.minp]);
    if (!Number.isSafeInteger(id) || id <= 0 || !Number.isSafeInteger(floor) || floor <= 0) continue;
    const prev = map.get(id);
    if (prev && prev.floor <= floor) continue;
    map.set(id, {
      name: idx.name === undefined ? `Item #${id}` : String(row[idx.name] || `Item #${id}`),
      icon: idx.icon === undefined ? "" : String(row[idx.icon] || ""),
      quality: idx.q === undefined ? 1 : Number(row[idx.q]) || 1,
      floor,
      median: idx.med === undefined ? floor : Math.max(0, Number(row[idx.med]) || floor),
      qty: idx.qty === undefined ? 0 : Math.max(0, Number(row[idx.qty]) || 0),
      auctions: idx.n === undefined ? 0 : Math.max(0, Number(row[idx.n]) || 0),
      change24: idx.chg24 === undefined ? 0 : Number(row[idx.chg24]) || 0,
      demand: idx.sold_per_day === undefined ? 0 : Math.max(0, Number(row[idx.sold_per_day]) || 0),
      saleRate: idx.sale_rate === undefined ? 0 : Math.max(0, Number(row[idx.sale_rate]) || 0)
    });
  }
  return map;
}

function classifyPreEventSignal(
  floor: number | null,
  median: number,
  change24: number,
  demand: number,
  craftProfit: number | null
): { signal: EventBuySignal; note: string; discountPct: number | null } {
  if (floor === null) {
    return { signal: "watch", note: "Not currently listed on Horde AH", discountPct: null };
  }
  const discountPct = median > 0 ? Math.round(((median - floor) / median) * 100) : 0;

  // Crafting into a rising Faire-week price is the #1 live-DMF play — check BEFORE marking "spiked"!
  if (craftProfit !== null && craftProfit >= 150) {
    return {
      signal: "craft-profit",
      note:
        change24 >= 20
          ? `Craft into +${Math.round(change24)}% DMF demand surge`
          : "Profitable to craft ahead of / during DMF",
      discountPct
    };
  }
  if (change24 >= 40) {
    return {
      signal: "spiked",
      note: `Already +${Math.round(change24)}% in 24h — sell into hype, don't chase`,
      discountPct
    };
  }
  if (discountPct >= 12 || change24 <= -10) {
    const why =
      discountPct >= 12
        ? `${discountPct}% below Horde median`
        : `${Math.round(change24)}% 24h dip`;
    return { signal: "buy-dip", note: `${why} — strong pre-DMF buy`, discountPct };
  }
  if (demand >= 40) {
    return { signal: "stockpile", note: "High-velocity DMF staple near fair value", discountPct };
  }
  return { signal: "watch", note: "Fair price — monitor for dips", discountPct };
}

export function getDarkmoonSchedule(nowMs = Date.now()): {
  status: "active" | "setup" | "upcoming";
  headline: string;
  subline: string;
  daysUntilOpen: number;
  location: "Mulgore (Horde)" | "Elwynn Forest (Alliance)";
  waypoint: string;
} {
  const now = new Date(nowMs);
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();

  // Classic Vanilla Darkmoon Faire schedule: setup starts on the first Friday of the month,
  // and the Faire opens the following Monday (3 days later) for 7 days.
  const firstFridayOf = (y: number, m: number) => {
    const d = new Date(Date.UTC(y, m, 1, 0, 0, 0));
    const offset = (5 - d.getUTCDay() + 7) % 7;
    return new Date(Date.UTC(y, m, 1 + offset, 0, 0, 0));
  };

  let setupStart = firstFridayOf(year, month);
  let open = new Date(setupStart.getTime() + 3 * 86_400_000); // Following Monday
  let close = new Date(open.getTime() + 7 * 86_400_000);
  if (nowMs >= close.getTime()) {
    const nextMonth = month === 11 ? 0 : month + 1;
    const nextYear = month === 11 ? year + 1 : year;
    setupStart = firstFridayOf(nextYear, nextMonth);
    open = new Date(setupStart.getTime() + 3 * 86_400_000);
    close = new Date(open.getTime() + 7 * 86_400_000);
  }
  const isMulgore = setupStart.getUTCMonth() % 2 === 1;
  const location = isMulgore ? "Mulgore (Horde)" : "Elwynn Forest (Alliance)";
  const waypoint = isMulgore
    ? "/way Mulgore 37.2 38.6 Darkmoon Faire"
    : "/way Elwynn Forest 41.8 69.4 Darkmoon Faire";

  if (nowMs >= open.getTime() && nowMs < close.getTime()) {
    const daysLeft = Math.max(1, Math.ceil((close.getTime() - nowMs) / 86_400_000));
    return {
      status: "active",
      headline: `Darkmoon Faire LIVE (${daysLeft}d left)`,
      subline: `Classic cycle (1st Fri setup → Mon open) · Est. ${location}`,
      daysUntilOpen: 0,
      location,
      waypoint
    };
  }
  if (nowMs >= setupStart.getTime() && nowMs < open.getTime()) {
    const hoursLeft = Math.max(1, Math.ceil((open.getTime() - nowMs) / 3_600_000));
    return {
      status: "setup",
      headline: `Setup Weekend — Opens in ~${hoursLeft}h`,
      subline: `Last cheap buy window before Monday open · Est. ${location}`,
      daysUntilOpen: 1,
      location,
      waypoint
    };
  }
  const daysUntilOpen = Math.max(1, Math.ceil((open.getTime() - nowMs) / 86_400_000));
  return {
    status: "upcoming",
    headline: `Opens in ${daysUntilOpen} day${daysUntilOpen === 1 ? "" : "s"}`,
    subline: `Accumulate dips & craft ticket mats early · Est. ${location}`,
    daysUntilOpen,
    location,
    waypoint
  };
}

export function buildDarkmoonMarketReport(
  hordeScan: AuctionScan | null | undefined,
  options: {
    historyMap?: Map<number, ItemHistorySummary> | null;
    houseFloors?: Map<number, Partial<Record<HouseKey, number>>> | null;
    bwMetaMap?: Map<number, BwHouseMeta> | null;
  } = {}
): DarkmoonMarketReport {
  const byId = indexPlainScan(hordeScan);
  const historyMap = options.historyMap ?? null;
  const houseFloors = options.houseFloors ?? null;
  const bwMetaMap = options.bwMetaMap ?? null;
  const topPlays: DmfTopPlay[] = [];

  // 1. Ticket Turn-Ins
  const turnIns: DmfTurnInRow[] = DMF_TURN_INS.map(def => {
    const live = byId.get(def.id);
    const hist = historyMap?.get(def.id);
    const floor = live?.floor ?? null;
    const med14d = hist && hist.daysCovered >= 4 ? hist.med14d : null;
    const median = med14d ?? (live?.median ?? 0);
    const qty = live?.qty ?? 0;
    const change24 = live?.change24 ?? 0;
    const demand = live?.demand ?? 0;
    const saleRate = live?.saleRate ?? 0;
    const evalHist = evaluatePriceAgainstHistory(floor, hist);

    let craftCost: number | null = null;
    if (def.craftReagents) {
      let sum = 0;
      let ok = true;
      for (const [rId, rQty] of def.craftReagents) {
        const rLive = byId.get(rId);
        if (!rLive) {
          ok = false;
          break;
        }
        sum += rLive.floor * rQty;
      }
      if (ok && sum > 0) craftCost = sum;
    }

    const craftProfit =
      craftCost !== null && floor !== null ? Math.floor(floor * 0.95) - craftCost : null;
    const costPerTurnIn = floor !== null ? floor * def.turnInQty : null;
    const costPerTicket = costPerTurnIn !== null ? Math.round(costPerTurnIn / def.tickets) : null;
    const costFor1200Tickets =
      def.tier === "20-ticket" && costPerTurnIn !== null ? costPerTurnIn * 60 : null;

    const sig = evalHist.isWallTrap
      ? {
          signal: "spiked" as EventBuySignal,
          note: `Wall trap: ${evalHist.pctVs14d ?? 0}% above 14d median — don't buy`,
          discountPct: evalHist.pctVs14d !== null ? -evalHist.pctVs14d : null
        }
      : classifyPreEventSignal(floor, median, change24, demand, craftProfit);

    const row: DmfTurnInRow = {
      ...def,
      icon: live?.icon || "",
      quality: live?.quality ?? 1,
      floor,
      median,
      qty,
      change24,
      demand,
      saleRate,
      stockDays: stockCoverage(qty, demand),
      discountVsMedianPct: sig.discountPct,
      costPerTurnIn,
      costPerTicket,
      costFor1200Tickets,
      craftCost,
      craftProfit,
      med14d,
      trend7dPct: hist?.trend7dPct ?? null,
      isWallTrap: evalHist.isWallTrap,
      signal: sig.signal,
      signalNote: sig.note
    };

    if (floor !== null && !evalHist.isWallTrap && (sig.signal === "buy-dip" || sig.signal === "craft-profit")) {
      const estProfit =
        sig.signal === "craft-profit" && craftProfit
          ? craftProfit
          : Math.max(0, Math.floor(median * 0.95) - floor);
      if (estProfit >= 150) {
        topPlays.push({
          id: def.id,
          name: def.name,
          icon: row.icon,
          quality: row.quality,
          kind: "turn-in",
          badge: sig.signal === "craft-profit" ? `Craft (${def.tier})` : `Dip (${def.tier})`,
          signal: sig.signal,
          buyPrice: sig.signal === "craft-profit" && craftCost ? craftCost : floor,
          refPrice: sig.signal === "craft-profit" ? floor : median,
          estProfit,
          reason: sig.note,
          maxBuyCap: Math.max(1, Math.floor((median || floor) * 0.92)),
          suggestedQty: def.turnInQty * 5
        });
      }
    }

    // Blackwater -> Horde DMF Turn-In arbitrage (e.g., cheaper Thorium Widgets on BH during Faire week)
    const bhFloor = houseFloors?.get(def.id)?.neutral ?? null;
    if (floor !== null && !evalHist.isWallTrap && bhFloor !== null && bhFloor > 0) {
      const bhToHordeProfit = Math.floor(floor * 0.95) - bhFloor;
      if (bhToHordeProfit >= 200 && bhToHordeProfit / bhFloor >= 0.06) {
        topPlays.push({
          id: def.id,
          name: def.name,
          icon: row.icon,
          quality: row.quality,
          kind: "turn-in",
          badge: "BW → Horde",
          signal: "buy-dip",
          buyPrice: bhFloor,
          refPrice: floor,
          estProfit: bhToHordeProfit,
          reason: `Buy cheaper on Blackwater AH → resell on Horde (${def.tier} turn-in)`,
          maxBuyCap: Math.max(1, Math.floor(floor * 0.90)),
          suggestedQty: def.turnInQty * 5
        });
      }
    }

    return row;
  });

  // 2. Darkmoon Card Decks + Individual Card Dip Snipes
  const decks: DmfDeckRow[] = DMF_DECK_DEFS.map(def => {
    const deckLive = byId.get(def.deckId);
    const deckHist = historyMap?.get(def.deckId);
    const deckAllyFloor = houseFloors?.get(def.deckId)?.alliance ?? null;
    let assembleSum = 0;
    let missingCardCount = 0;

    const cards: DmfDeckCardRow[] = def.cards.map(c => {
      const cl = byId.get(c.id);
      const ch = historyMap?.get(c.id);
      const floor = cl?.floor ?? null;
      const median = (ch && ch.daysCovered >= 4 && ch.med14d) ? ch.med14d : (cl?.median ?? 0);
      const change24 = cl?.change24 ?? 0;
      const discountPct = floor !== null && median > 0 ? Math.round(((median - floor) / median) * 100) : null;
      const evalCard = evaluatePriceAgainstHistory(floor, ch);
      // Only flag a real dip when current floor is genuinely below real median (never fabricate +25% targets!)
      const isDip =
        floor !== null &&
        median > floor &&
        !evalCard.isWallTrap &&
        discountPct !== null &&
        discountPct >= 15;

      if (floor !== null) assembleSum += floor;
      else missingCardCount++;

      if (isDip && floor !== null && median > floor) {
        const estProfit = Math.floor(median * 0.95) - floor;
        if (estProfit >= 3000) {
          topPlays.push({
            id: c.id,
            name: c.name,
            icon: cl?.icon || "",
            quality: 3,
            kind: "card",
            badge: "Card Dip",
            signal: "buy-dip",
            buyPrice: floor,
            refPrice: median,
            estProfit,
            reason: `${discountPct}% below ${ch && ch.daysCovered >= 4 ? "14d median" : "median"} — ${def.deckName} card`,
            maxBuyCap: Math.max(1, Math.floor(median * 0.85)),
            suggestedQty: 1
          });
        }
      }

      // Blackwater -> Horde Darkmoon Card arbitrage (aligned with Cross-House repricing & trap checks)
      const cardBhFloor = houseFloors?.get(c.id)?.neutral ?? null;
      const cardAllyFloor = houseFloors?.get(c.id)?.alliance ?? null;
      if (floor !== null && cardBhFloor !== null && cardBhFloor > 0) {
        const bhToHordeProfit = Math.floor(floor * 0.95) - cardBhFloor;
        const cardAuctions = cl?.auctions || cl?.qty || 0;
        const cardDemand = cl?.demand ?? 0;
        const cardMed14d = ch && ch.daysCovered >= 4 ? ch.med14d : null;
        const cardMed3d =
          ch && ch.points.length >= 3 ? medianOf(ch.points.slice(-3).map(p => p.minp)) : null;

        const hasDepth =
          cardAuctions >= 2 ||
          (cardAuctions >= 1 &&
            cardDemand >= 1 &&
            cardMed14d !== null &&
            cardMed14d > 0 &&
            floor <= cardMed14d * 1.25);

        let isCardTrap = !hasDepth;
        if (!isCardTrap && cardMed14d && cardMed14d > 0) {
          const recentEstablished =
            cardMed3d !== null &&
            cardMed3d >= cardMed14d * 1.3 &&
            floor <= cardMed3d * 1.35 &&
            cardAuctions >= 5;
          const multiHouseShift =
            cardAuctions >= 10 &&
            cardDemand >= 2 &&
            (cl?.saleRate === undefined || cl.saleRate === 0 || cl.saleRate >= 0.25) &&
            ((cardAllyFloor !== null && cardAllyFloor >= cardMed14d * 1.4) ||
              cardBhFloor >= cardMed14d * 1.4);
          const profitsAtMed14d =
            Math.floor(cardMed14d * 0.95) > cardBhFloor &&
            (floor < Math.round(cardMed14d * 5) ||
              Math.floor(cardMed14d * 0.95) - cardBhFloor >= 2500);

          if (floor >= Math.round(cardMed14d * 1.65)) {
            if (!recentEstablished && !multiHouseShift && !profitsAtMed14d) {
              isCardTrap = true;
            }
          } else {
            const effectiveBaseline =
              cardMed3d !== null && cardMed3d > cardMed14d * 1.15 && cardAuctions >= 5
                ? cardMed3d
                : cardMed14d;
            if (
              floor >= Math.round(effectiveBaseline * 1.1) &&
              Math.floor(effectiveBaseline * 0.95) <= cardBhFloor &&
              !multiHouseShift
            ) {
              isCardTrap = true;
            }
          }
        }

        if (!isCardTrap && bhToHordeProfit >= 10_000 && bhToHordeProfit / cardBhFloor >= 0.1) {
          topPlays.push({
            id: c.id,
            name: c.name,
            icon: cl?.icon || "",
            quality: cl?.quality ?? 3,
            kind: "card",
            badge: "BW → Horde",
            signal: "buy-dip",
            buyPrice: cardBhFloor,
            refPrice: floor,
            estProfit: bhToHordeProfit,
            reason: `Buy cheaper on Blackwater AH → resell on Horde (${def.deckName} card · ${cardAuctions} listed)`,
            maxBuyCap: Math.max(1, Math.floor(floor * 0.9)),
            suggestedQty: 1
          });
        }
      }

      return {
        id: c.id,
        name: c.name,
        rank: c.rank,
        icon: cl?.icon || "",
        floor,
        median,
        qty: cl?.qty ?? 0,
        change24,
        demand: cl?.demand ?? 0,
        discountVsMedianPct: discountPct,
        isDip
      };
    });

    const assembleCost = missingCardCount === 0 ? assembleSum : null;
    const deckFloor = deckLive?.floor ?? null;
    const deckMed14d = deckHist && deckHist.daysCovered >= 4 ? deckHist.med14d : null;
    const deckEval = evaluatePriceAgainstHistory(deckFloor, deckHist);
    const lowStockSpike =
      deckFloor !== null && (deckLive?.qty ?? 0) <= 2 && (deckLive?.change24 ?? 0) >= 120;
    const allyWallTrap =
      deckFloor !== null &&
      deckAllyFloor !== null &&
      (deckLive?.qty ?? 0) <= 2 &&
      deckFloor >= Math.round(deckAllyFloor * 2.2);
    const medResetTrap =
      deckFloor !== null &&
      deckMed14d !== null &&
      assembleCost !== null &&
      deckFloor >= Math.round(deckMed14d * 1.15) &&
      Math.floor(deckMed14d * 0.95) <= assembleCost;
    const isSpikeTrap = deckEval.isWallTrap || lowStockSpike || allyWallTrap || medResetTrap;

    let spikeTrapReason: string | null = null;
    if (isSpikeTrap) {
      if (deckEval.isWallTrap && deckMed14d) {
        spikeTrapReason = `14d median is ${Math.round(deckMed14d / 10000)}g (+${deckEval.pctVs14d ?? 0}% spike wall)`;
      } else if (medResetTrap && deckMed14d && assembleCost !== null) {
        spikeTrapReason = `14d median (${Math.round(deckMed14d / 10000)}g) loses gold vs ${Math.round(assembleCost / 10000)}g card cost`;
      } else if (allyWallTrap && deckAllyFloor) {
        spikeTrapReason = `Thin listing vs Alliance ${Math.round(deckAllyFloor / 10000)}g`;
      } else {
        spikeTrapReason = `+${Math.round(deckLive?.change24 ?? 0)}% thin-stock spike (${deckLive?.qty ?? 0} listed)`;
      }
    }

    // Use realistic resale cap when current Horde floor is a spike trap (or cap at 14d median + 10% for deck arb)
    const effectiveDeckResale =
      deckFloor === null
        ? null
        : isSpikeTrap
          ? Math.min(
              deckFloor,
              deckEval.safeReference ?? deckFloor,
              deckMed14d ?? deckFloor,
              deckAllyFloor ? Math.round(deckAllyFloor * 1.25) : deckFloor
            )
          : deckMed14d && deckFloor > Math.round(deckMed14d * 1.15)
            ? Math.round(deckMed14d * 1.1)
            : deckFloor;

    const assembleProfit =
      assembleCost !== null && effectiveDeckResale !== null
        ? Math.floor(effectiveDeckResale * 0.95) - assembleCost
        : null;
    const assembleRoi =
      assembleProfit !== null && assembleCost && assembleCost > 0 ? assembleProfit / assembleCost : null;

    if (
      !isSpikeTrap &&
      assembleProfit !== null &&
      assembleProfit >= 15_000 &&
      assembleCost !== null &&
      effectiveDeckResale !== null &&
      deckFloor !== null
    ) {
      topPlays.push({
        id: def.deckId,
        name: def.deckName,
        icon: deckLive?.icon || "",
        quality: 4,
        kind: "deck",
        badge: "Deck Arbitrage",
        signal: "buy-dip",
        buyPrice: assembleCost,
        refPrice: effectiveDeckResale,
        estProfit: assembleProfit,
        reason: `8 cards cost less than finished ${def.deckName} (−5% AH cut)`,
        maxBuyCap: Math.floor(effectiveDeckResale * 0.95),
        suggestedQty: 1
      });
    }

    return {
      deckId: def.deckId,
      deckName: def.deckName,
      trinketName: def.trinketName,
      role: def.role,
      icon: deckLive?.icon || "",
      deckFloor,
      deckMedian: deckMed14d ?? (deckLive?.median ?? 0),
      deckMed14d,
      deckQty: deckLive?.qty ?? 0,
      deckDemand: deckLive?.demand ?? 0,
      isSpikeTrap,
      spikeTrapReason,
      assembleCost,
      missingCardCount,
      assembleProfit,
      assembleRoi,
      cards
    };
  });

  // 3. Raw Mats & DMF Exclusives
  const buildSpecial = (def: DmfSpecialItemDef): DmfSpecialItemRow => {
    const live = byId.get(def.id);
    const hist = historyMap?.get(def.id);
    const floor = live?.floor ?? null;
    const med14d = hist && hist.daysCovered >= 4 ? hist.med14d : null;
    const median = med14d ?? (live?.median ?? 0);
    const qty = live?.qty ?? 0;
    const change24 = live?.change24 ?? 0;
    const demand = live?.demand ?? 0;
    const saleRate = live?.saleRate ?? 0;
    const vendorFlipProfit =
      def.vendorCost !== undefined && floor !== null ? Math.floor(floor * 0.95) - def.vendorCost : null;
    const evalHist = evaluatePriceAgainstHistory(floor, hist);

    const sig = evalHist.isWallTrap
      ? {
          signal: "spiked" as EventBuySignal,
          note: `Wall trap: ${evalHist.pctVs14d ?? 0}% above 14d median — don't buy`,
          discountPct: evalHist.pctVs14d !== null ? -evalHist.pctVs14d : null
        }
      : classifyPreEventSignal(floor, median, change24, demand, null);

    if (
      def.group === "exclusive" &&
      !evalHist.isWallTrap &&
      vendorFlipProfit !== null &&
      vendorFlipProfit >= 10_000 &&
      def.vendorCost
    ) {
      topPlays.push({
        id: def.id,
        name: def.name,
        icon: live?.icon || "",
        quality: live?.quality ?? 1,
        kind: "exclusive",
        badge: "DMF Vendor Flip",
        signal: "buy-dip",
        buyPrice: def.vendorCost,
        refPrice: floor ?? def.vendorCost,
        estProfit: vendorFlipProfit,
        reason: `Buy at DMF vendor for 1g → resell off-week`,
        maxBuyCap: def.vendorCost,
        suggestedQty: 1
      });
    } else if (floor !== null && !evalHist.isWallTrap && sig.signal === "buy-dip") {
      const estProfit = Math.max(0, Math.floor(median * 0.95) - floor);
      if (estProfit >= 40) {
        topPlays.push({
          id: def.id,
          name: def.name,
          icon: live?.icon || "",
          quality: live?.quality ?? 1,
          kind: def.group === "raw-mat" ? "raw-mat" : "exclusive",
          badge: def.group === "raw-mat" ? "Raw Mat Dip" : "Quest Dip",
          signal: "buy-dip",
          buyPrice: floor,
          refPrice: median,
          estProfit,
          reason: `${sig.note} (${def.role})`,
          maxBuyCap: Math.max(1, Math.floor((median || floor) * 0.92)),
          suggestedQty: def.group === "raw-mat" ? 100 : 10
        });
      }
    }

    // Horde -> Blackwater DMF Exclusive / Raw Mat spread (e.g., Dark Iron Ale Mug 2s Horde -> 33s BH)
    const spBh = houseFloors?.get(def.id)?.neutral ?? null;
    const spAlly = houseFloors?.get(def.id)?.alliance ?? null;
    const spBwMeta = bwMetaMap?.get(def.id) ?? null;
    if (floor !== null && spBh !== null && spBh > 0 && (!spBwMeta || spBwMeta.hasRealBuyers)) {
      const hordeToBh = Math.floor(spBh * 0.85) - floor;
      const allyAllows = spAlly === null || spBh <= Math.round(spAlly * 1.05);
      if (hordeToBh >= 1500 && allyAllows && demand >= 5) {
        topPlays.push({
          id: def.id,
          name: def.name,
          icon: live?.icon || "",
          quality: live?.quality ?? 1,
          kind: def.group === "raw-mat" ? "raw-mat" : "exclusive",
          badge: "Horde → BW",
          signal: "buy-dip",
          buyPrice: floor,
          refPrice: spBh,
          estProfit: hordeToBh,
          reason: `Buy cheap on Horde → list on Blackwater (−15% cut · ${def.role})`,
          maxBuyCap: Math.max(1, Math.floor(spBh * 0.70)),
          suggestedQty: def.group === "raw-mat" ? 50 : 10
        });
      }
    }

    return {
      ...def,
      icon: live?.icon || "",
      quality: live?.quality ?? 1,
      floor,
      median,
      qty,
      change24,
      demand,
      saleRate,
      stockDays: stockCoverage(qty, demand),
      discountVsMedianPct: sig.discountPct,
      vendorFlipProfit,
      med14d,
      trend7dPct: hist?.trend7dPct ?? null,
      signal:
        !evalHist.isWallTrap && vendorFlipProfit !== null && vendorFlipProfit >= 10_000
          ? "buy-dip"
          : sig.signal,
      signalNote:
        !evalHist.isWallTrap && vendorFlipProfit !== null && vendorFlipProfit >= 10_000
          ? "Buy at DMF vendor during Faire week, sell off-week"
          : sig.note
    };
  };

  const rawMats = DMF_SPECIAL_ITEMS.filter(i => i.group === "raw-mat").map(buildSpecial);
  const exclusives = DMF_SPECIAL_ITEMS.filter(i => i.group === "exclusive").map(buildSpecial);

  topPlays.sort((a, b) => b.estProfit - a.estProfit);

  const cheapest1200 =
    [...turnIns]
      .filter(t => t.costFor1200Tickets !== null)
      .sort((a, b) => (a.costFor1200Tickets ?? Infinity) - (b.costFor1200Tickets ?? Infinity))[0] ?? null;

  const bestCraftTurnIn =
    [...turnIns]
      .filter(t => !t.isWallTrap && (t.craftProfit ?? 0) > 0)
      .sort((a, b) => (b.craftProfit ?? 0) - (a.craftProfit ?? 0))[0] ?? null;

  const bestDeckSpread =
    [...decks]
      .filter(d => !d.isSpikeTrap && (d.assembleProfit ?? 0) > 0)
      .sort((a, b) => (b.assembleProfit ?? 0) - (a.assembleProfit ?? 0))[0] ?? null;

  return {
    turnIns,
    decks,
    rawMats,
    exclusives,
    topPlays,
    cheapest1200,
    bestCraftTurnIn,
    bestDeckSpread,
    buyNowCount: topPlays.length
  };
}
