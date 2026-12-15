import { describe, expect, it } from "vitest";
import {
  AHPRICE_EU_PVP_HORDE_URL,
  fetchAhPriceEuPvpHorde,
  mergeAhPriceOverlay,
  parseAhPriceCsv,
  type AhPriceRow
} from "../src/domain/ahprice.ts";
import type { AuctionatorObservation, AuctionScan } from "../src/domain/types.ts";
import { createCompanionServer } from "../scripts/companion-server.mjs";
import { LocalScanCache } from "../scripts/local-scan.mjs";
import {
  decodeTsmBase32,
  mergeLocalSources,
  parseForeverForgeAuction,
  parseTsmAppHelper,
  tsMsToAuctionatorDay
} from "../scripts/local-parsers.mjs";

async function loadNodeBuiltins() {
  const fsId = "node:fs/promises";
  const osId = "node:os";
  const pathId = "node:path";
  const zlibId = "node:zlib";
  const [fs, os, path, zlib] = await Promise.all([
    import(/* @vite-ignore */ fsId),
    import(/* @vite-ignore */ osId),
    import(/* @vite-ignore */ pathId),
    import(/* @vite-ignore */ zlibId)
  ]);
  return { fs, os, path, zlib };
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

// Minimal CBOR encoder for test fixtures (supports unsigned ints, UTF-8 byte strings, arrays, and maps)
function encodeCbor(value: unknown): Uint8Array {
  const bytes: number[] = [];
  const pushHead = (major: number, n: number) => {
    const prefix = major << 5;
    if (n < 24) {
      bytes.push(prefix | n);
    } else if (n < 0x100) {
      bytes.push(prefix | 24, n);
    } else if (n < 0x10000) {
      bytes.push(prefix | 25, (n >> 8) & 0xff, n & 0xff);
    } else {
      bytes.push(prefix | 26, (n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff);
    }
  };
  const write = (v: unknown) => {
    if (typeof v === "number") {
      pushHead(0, v);
    } else if (v instanceof Uint8Array) {
      pushHead(2, v.length);
      for (const b of v) bytes.push(b);
    } else if (typeof v === "string") {
      const enc = new TextEncoder().encode(v);
      pushHead(3, enc.length);
      for (const b of enc) bytes.push(b);
    } else if (Array.isArray(v)) {
      pushHead(4, v.length);
      for (const item of v) write(item);
    } else if (v && typeof v === "object") {
      const entries = Object.entries(v);
      pushHead(5, entries.length);
      for (const [k, val] of entries) {
        write(k);
        write(val);
      }
    }
  };
  write(value);
  return Uint8Array.from(bytes);
}

async function packForeverForgeBlob(obj: unknown): Promise<string> {
  const { zlib } = await loadNodeBuiltins();
  const cbor = encodeCbor(obj);
  const deflated: Uint8Array = zlib.deflateRawSync(cbor);
  return bytesToBase64(deflated);
}

describe("ahprice.com CSV parser and fetcher", () => {
  it("parses valid rows, quoted names with commas, BOM/CRLF, deduplicates by freshest ts, and rejects bad values", () => {
    const csv = [
      "\uFEFFitem_id,name,market_avg_copper,latest_floor_copper,samples,last_seen_at,true_value_copper",
      "25,Worn Shortsword,7775,5500,413,2026-12-14T17:43:29Z,9900",
      '3899,"Legends of the Gurubashi, Volume 3",10100,10100,1,2026-12-14T20:15:00Z,10100',
      '4306,"Silk ""Fine"" Cloth",1200,950,55,2026-12-14T19:00:00Z,1100',
      "25,Worn Shortsword,7900,6200,420,2026-12-14T20:30:00Z,9900", // newer duplicate of 25
      "35,Zero Price,1000,0,5,2026-12-14T20:30:00Z,1000", // invalid floor 0
      "36,Float Price,1000,12.5,5,2026-12-14T20:30:00Z,1000", // invalid non-integer floor
      "bad,Bad Id,1000,500,5,2026-12-14T20:30:00Z,1000", // invalid id
      "37,Bad Ts,1000,500,5,not-a-date,1000" // invalid timestamp
    ].join("\r\n");

    const rows = parseAhPriceCsv(csv);
    expect(rows).toHaveLength(3);

    const item25 = rows.find(r => r.id === 25);
    expect(item25).toEqual({
      id: 25,
      name: "Worn Shortsword",
      floorCopper: 6200,
      marketAvgCopper: 7900,
      trueValueCopper: 9900,
      samples: 420,
      ts: Math.floor(Date.parse("2026-12-14T20:30:00Z") / 1000)
    });
    expect(item25?.qty).toBeUndefined(); // samples must NOT be treated as live qty

    const item3899 = rows.find(r => r.id === 3899);
    expect(item3899?.name).toBe("Legends of the Gurubashi, Volume 3");
    expect(item3899?.floorCopper).toBe(10100);

    const item4306 = rows.find(r => r.id === 4306);
    expect(item4306?.name).toBe('Silk "Fine" Cloth');
    expect(item4306?.floorCopper).toBe(950);
  });

  it("fetches EU PvP Horde CSV with no-store and falls back gracefully on errors", async () => {
    let seenUrl = "";
    let seenCache: RequestCache | undefined;
    const okFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      seenUrl = String(input);
      seenCache = init?.cache;
      return new Response(
        "item_id,name,market_avg_copper,latest_floor_copper,samples,last_seen_at,true_value_copper\n25,Worn Shortsword,7775,5500,413,2026-12-14T20:10:00Z,9900\n",
        { status: 200 }
      );
    }) as typeof fetch;

    const okRows = await fetchAhPriceEuPvpHorde({ fetchImpl: okFetch, timeoutMs: 2000 });
    expect(seenUrl).toBe(AHPRICE_EU_PVP_HORDE_URL);
    expect(seenCache).toBe("no-store");
    expect(okRows).toHaveLength(1);
    expect(okRows?.[0].floorCopper).toBe(5500);

    const failFetch = (async () => new Response("down", { status: 503 })) as typeof fetch;
    expect(await fetchAhPriceEuPvpHorde({ fetchImpl: failFetch })).toBeNull();

    const throwFetch = (async () => {
      throw new Error("CORS / network failure");
    }) as typeof fetch;
    expect(await fetchAhPriceEuPvpHorde({ fetchImpl: throwFetch })).toBeNull();
  });
});

describe("mergeAhPriceOverlay timestamp gating & immutability", () => {
  const baseTs = 1797278400; // 2026-12-14T20:00:00Z

  function makeUmbralScan(): AuctionScan {
    return {
      region: "eu",
      faction: "horde",
      set: "eu-pvp",
      house: 113,
      ts: baseTs,
      fields: ["id", "bkey", "sfx", "name", "minp", "mkt", "qty"],
      rows: [
        [25, "", "", "Worn Shortsword", 7000, 7500, 4], // plain row -> fresher overlay should win
        [25, "25:123", "of the Bear", "Worn Shortsword of the Bear", 9500, 9500, 1], // suffix variant -> MUST stay untouched
        [35, "", "", "Bent Staff", 6900, 6500, 2], // equal ts -> MUST NOT override
        [36, "", "", "Worn Mace", 6899, 9500, 5], // older ts -> MUST NOT override
        [37, "", "", "Worn Axe", 5393, 5000, 3] // no overlay -> MUST remain intact
      ]
    };
  }

  it("only overrides plain rows when ahprice.ts > umbral.ts, leaves variants untouched, and keeps umbralScan immutable", () => {
    const umbral = makeUmbralScan();
    const originalSnapshot = structuredClone(umbral);
    Object.freeze(umbral);
    Object.freeze(umbral.rows);
    for (const r of umbral.rows) Object.freeze(r);

    const overlayRows: AhPriceRow[] = [
      {
        id: 25,
        name: "Worn Shortsword",
        floorCopper: 5400,
        marketAvgCopper: 7500,
        trueValueCopper: 7000,
        samples: 100,
        ts: baseTs + 300, // strictly newer
        qty: 7
      },
      {
        id: 35,
        name: "Bent Staff",
        floorCopper: 4000,
        marketAvgCopper: 6500,
        trueValueCopper: 6500,
        samples: 50,
        ts: baseTs // equal -> ignored
      },
      {
        id: 36,
        name: "Worn Mace",
        floorCopper: 3000,
        marketAvgCopper: 9500,
        trueValueCopper: 9500,
        samples: 50,
        ts: baseTs - 60 // older -> ignored
      },
      {
        id: 99999,
        name: "Unknown Item",
        floorCopper: 1234,
        marketAvgCopper: null,
        trueValueCopper: null,
        samples: 1,
        ts: baseTs + 600 // not in umbralScan -> must not crash or alter count
      }
    ];

    const result = mergeAhPriceOverlay(umbral, overlayRows);

    expect(result.overlayCount).toBe(1);
    expect(result.latestOverlayTs).toBe(baseTs + 300);
    expect(result.scan.ts).toBe(baseTs); // Preserves Umbral snapshot ts for 3-house alignment
    expect(result.scan.rows).toHaveLength(5); // Never deletes items

    // Plain row 25 updated
    expect(result.scan.rows[0][4]).toBe(5400);
    expect(result.scan.rows[0][6]).toBe(7);

    // Suffix variant row 25 untouched
    expect(result.scan.rows[1][4]).toBe(9500);
    expect(result.scan.rows[1][6]).toBe(1);

    // Equal & older ts untouched
    expect(result.scan.rows[2][4]).toBe(6900);
    expect(result.scan.rows[3][4]).toBe(6899);
    expect(result.scan.rows[4][4]).toBe(5393);

    // Original Umbral scan completely untouched
    expect(umbral).toEqual(originalSnapshot);
  });
});

describe("scripts/local-parsers.mjs decoders and multi-source merge", () => {
  it("decodes ForeverForge_Auction.lua packed market pieces and plain Lua entries (Horde only)", async () => {
    const encoder = new TextEncoder();
    const hordePiece = await packForeverForgeBlob({
      p: [encoder.encode("Unknown-Horde"), encoder.encode("items")],
      d: {
        "25": { low: 5900, rate: 5900, qty: 8, t: 1797273161, full: 1797273161 },
        "1234:567": { low: 1000, qty: 1, t: 1797273161 } // suffix key ignored
      }
    });
    const neutralPiece = await packForeverForgeBlob({
      p: [encoder.encode("Unknown-Neutral"), encoder.encode("items")],
      d: {
        "25": { low: 99999, qty: 1, t: 1797279999 }, // Neutral must be ignored
        "88": { low: 4444, qty: 2, t: 1797279999 }
      }
    });

    const lua = `
ForeverForgeAuctionDB = {
  ["lastFullScan"] = 1797273161,
  ["packed"] = {
    ["pieces"] = {
      ["market"] = {
        "${hordePiece}",
        "${neutralPiece}",
      },
    },
  },
  ["market"] = {
    ["Unknown-Horde"] = {
      ["items"] = {
        [1082] = {
          ["low"] = 2301,
          ["qty"] = 126,
          ["t"] = 1797274000,
        },
      },
    },
  },
}
`;

    const prices = parseForeverForgeAuction(lua);
    expect(prices.size).toBe(2);
    expect(prices.get(25)).toEqual({
      price: 5900,
      day: tsMsToAuctionatorDay(1797273161 * 1000),
      quantity: 8,
      tsMs: 1797273161 * 1000
    });
    expect(prices.get(1082)).toEqual({
      price: 2301,
      day: tsMsToAuctionatorDay(1797274000 * 1000),
      quantity: 126,
      tsMs: 1797274000 * 1000
    });
    expect(prices.has(88)).toBe(false);
  });

  it("decodes TradeSkillMaster_AppHelper EU PvP Horde Base-32 tables and ignores other factions/suffixes", () => {
    expect(decodeTsmBase32("2458")).toBe(69800);
    expect(decodeTsmBase32("7PV")).toBe(7999);
    expect(decodeTsmBase32("C")).toBe(12);

    const appData = [
      'select(2, ...).LoadData("AUCTIONDB_NON_COMMODITY_DATA","PvP-Alliance",[[return {downloadTime=1797279999,fields={"itemString","minBuyout","numAuctions","marketValueRecent"},data={{9381,1,1,1}}}]])',
      'select(2, ...).LoadData("AUCTIONDB_NON_COMMODITY_DATA","PvP-Horde",[[return {downloadTime=1797278668,fields={"itemString","minBuyout","numAuctions","marketValueRecent"},data={{9381,2458,3,2458},{11305,7PV,C,7PV},{"i:15114::1:12730",50,1,50}}}]])'
    ].join("\n");

    const prices = parseTsmAppHelper(appData);
    expect(prices.size).toBe(2);
    expect(prices.get(9381)).toEqual({
      price: 69800,
      day: tsMsToAuctionatorDay(1797278668 * 1000),
      quantity: 3,
      tsMs: 1797278668 * 1000
    });
    expect(prices.get(11305)).toEqual({
      price: 7999,
      day: tsMsToAuctionatorDay(1797278668 * 1000),
      quantity: 12,
      tsMs: 1797278668 * 1000
    });

    // Empty SavedVariables returns empty Map cleanly
    const emptySv = `TradeSkillMaster_AppHelperDB = { ["fullScan"] = { ["data"] = {}, ["updateTime"] = 0 } }`;
    expect(parseTsmAppHelper(emptySv).size).toBe(0);
  });

  it("merges multi-source local scans preferring freshest tsMs, then day, then ForeverForge > Auctionator > TSM", () => {
    const day = 2539;
    const tOld = Date.UTC(2026, 11, 14, 18, 0, 0);
    const tMid = Date.UTC(2026, 11, 14, 19, 30, 0);
    const tNew = Date.UTC(2026, 11, 14, 20, 5, 0);

    const auctionatorMap = new Map([
      [100, { price: 5000, day, quantity: 4, tsMs: tMid }], // fresher than FF(100)
      [200, { price: 8000, day, quantity: 2, tsMs: tMid }], // tied with FF(200) -> FF wins
      [300, { price: 3000, day, quantity: 1, tsMs: tMid }] // older than TSM(300) -> TSM wins
    ]);

    const foreverForgeMap = new Map([
      [100, { price: 5500, day, quantity: 3, tsMs: tOld }],
      [200, { price: 7800, day, quantity: 5, tsMs: tMid }],
      [400, { price: 12000, day, quantity: 9, tsMs: tNew }]
    ]);

    const tsmMap = new Map([
      [300, { price: 2700, day, quantity: 11, tsMs: tNew }],
      [500, { price: 999, day: day - 2, quantity: 1, tsMs: tOld - 2 * 86_400_000 }]
    ]);

    const merged = mergeLocalSources([
      { name: "tsm", prices: tsmMap },
      { name: "auctionator", prices: auctionatorMap },
      { name: "foreverforge", prices: foreverForgeMap }
    ]);

    expect(merged.latestDay).toBe(day);
    expect(merged.latestCount).toBe(4); // items 100, 200, 300, 400 on latestDay (500 is older day)
    expect(merged.sources).toEqual(["tsm", "auctionator", "foreverforge"]);

    expect(merged.prices.get(100)?.price).toBe(5000);
    expect(merged.prices.get(100)?.source).toBe("auctionator");

    expect(merged.prices.get(200)?.price).toBe(7800);
    expect(merged.prices.get(200)?.source).toBe("foreverforge");

    expect(merged.prices.get(300)?.price).toBe(2700);
    expect(merged.prices.get(300)?.source).toBe("tsm");

    expect(merged.prices.get(400)?.price).toBe(12000);
    expect(merged.prices.get(400)?.source).toBe("foreverforge");
  });
});

describe("LocalScanCache multi-addon discovery and companion experimental CORS", () => {
  it("works gracefully with ForeverForge + TSM AppData even when Auctionator.lua is absent", async () => {
    const { fs, os, path } = await loadNodeBuiltins();
    const tmpRoot: string = await fs.mkdtemp(path.join(os.tmpdir(), "vl2-local-scan-"));
    try {
      const accountRoot: string = path.join(tmpRoot, "WTF", "Account");
      const svDir: string = path.join(accountRoot, "103302702#1", "SavedVariables");
      const tsmDir: string = path.join(tmpRoot, "Interface", "AddOns", "TradeSkillMaster_AppHelper");
      await fs.mkdir(svDir, { recursive: true });
      await fs.mkdir(tsmDir, { recursive: true });

      const ffLua = `
ForeverForgeAuctionDB = {
  ["lastFullScan"] = 1797273161,
  ["market"] = {
    ["Unknown-Horde"] = {
      ["items"] = {
        [25] = { ["low"] = 5800, ["qty"] = 6, ["t"] = 1797273161 },
        [1082] = { ["low"] = 2301, ["qty"] = 40, ["t"] = 1797273161 },
      },
    },
  },
}
`;
      await fs.writeFile(path.join(svDir, "ForeverForge_Auction.lua"), ffLua, "utf8");

      const cache = new LocalScanCache([accountRoot]);
      const snap1 = await cache.snapshot();
      expect(snap1.available).toBe(true);
      expect(snap1.sources).toEqual(["foreverforge"]);
      expect(snap1.latestCount).toBe(2);
      const map1 = new Map<number, AuctionatorObservation>(
        (snap1.prices ?? []) as unknown as [number, AuctionatorObservation][]
      );
      expect(map1.get(25)?.price).toBe(5800);

      // Now add fresher TSM AppData.lua (overrides item 25 and adds item 11305)
      const tsmLua =
        'select(2, ...).LoadData("AUCTIONDB_NON_COMMODITY_DATA","PvP-Horde",[[return {downloadTime=1797278668,fields={"itemString","minBuyout","numAuctions","marketValueRecent"},data={{25,52S,A,52S},{11305,7PV,C,7PV}}}]])';
      await fs.writeFile(path.join(tsmDir, "AppData.lua"), tsmLua, "utf8");

      const snap2 = await cache.snapshot();
      expect(snap2.available).toBe(true);
      expect(snap2.sources).toContain("foreverforge");
      expect(snap2.sources).toContain("tsm");
      expect(snap2.version).not.toBe(snap1.version);
      const map2 = new Map<number, AuctionatorObservation>(
        (snap2.prices ?? []) as unknown as [number, AuctionatorObservation][]
      );
      expect(map2.get(25)?.price).toBe(decodeTsmBase32("52S")); // fresher TSM won for 25
      expect(map2.get(1082)?.price).toBe(2301); // ForeverForge kept for 1082
      expect(map2.get(11305)?.price).toBe(7999); // TSM added 11305
    } finally {
      await fs.rm(tmpRoot, { recursive: true, force: true });
    }
  });

  it("allows https://vendor-ledger-v2-exp.vercel.app alongside prod origin in companion CORS", async () => {
    const fakeCache = {
      async snapshot() {
        return {
          available: true,
          version: "exp-v1",
          fileModified: 1797278668000,
          latestDay: 2539,
          latestCount: 1,
          chunks: 1,
          sources: ["foreverforge", "tsm"],
          prices: [[11305, { price: 7999, day: 2539, quantity: 12 }]]
        };
      }
    };
    const server = createCompanionServer(fakeCache as never);
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address() as { port: number };
    const base = `http://127.0.0.1:${addr.port}`;

    try {
      for (const origin of [
        "https://vendor-ledger-v2.vercel.app",
        "https://vendor-ledger-v2-exp.vercel.app"
      ]) {
        const preflight = await fetch(`${base}/api/local-scan`, {
          method: "OPTIONS",
          headers: {
            Origin: origin,
            "Access-Control-Request-Private-Network": "true"
          }
        });
        expect(preflight.status).toBe(204);
        expect(preflight.headers.get("access-control-allow-origin")).toBe(origin);
        expect(preflight.headers.get("access-control-allow-private-network")).toBe("true");

        const res = await fetch(`${base}/api/local-scan`, { headers: { Origin: origin } });
        expect(res.status).toBe(200);
        expect(res.headers.get("access-control-allow-origin")).toBe(origin);
        const body = await res.json();
        expect(body.sources).toEqual(["foreverforge", "tsm"]);
      }

      const rejected = await fetch(`${base}/api/health`, {
        headers: { Origin: "https://untrusted.example.com" }
      });
      expect(rejected.status).toBe(403);
    } finally {
      await new Promise<void>(resolve => server.close(() => resolve()));
    }
  });

  it("retains cross-midnight multi-source scans within latestDay - 2 and preserves parse error reasons", async () => {
    const { fs, os, path } = await loadNodeBuiltins();
    const tmpRoot: string = await fs.mkdtemp(path.join(os.tmpdir(), "vl2-midnight-"));
    try {
      const accountRoot: string = path.join(tmpRoot, "WTF", "Account");
      const svDir: string = path.join(accountRoot, "103302702#1", "SavedVariables");
      const tsmDir: string = path.join(tmpRoot, "Interface", "AddOns", "TradeSkillMaster_AppHelper");
      await fs.mkdir(svDir, { recursive: true });
      await fs.mkdir(tsmDir, { recursive: true });

      const tDayAfterMidnight = Math.floor(Date.UTC(2026, 11, 15, 0, 5, 0) / 1000); // day D+1
      const tDayBeforeMidnight = Math.floor(Date.UTC(2026, 11, 14, 23, 55, 0) / 1000); // day D
      const tTwoDaysBefore = Math.floor(Date.UTC(2026, 11, 13, 12, 0, 0) / 1000); // day D-1 (latestDay - 2)
      const tTooOld = Math.floor(Date.UTC(2026, 11, 11, 12, 0, 0) / 1000); // day D-3 (outside window)

      const ffLua = `
ForeverForgeAuctionDB = {
  ["lastFullScan"] = ${tDayBeforeMidnight},
  ["market"] = {
    ["EU-PvP-Horde"] = {
      ["items"] = {
        [1001] = { ["low"] = 5000, ["qty"] = 4, ["t"] = ${tDayBeforeMidnight} },
        [1002] = { ["low"] = 6000, ["qty"] = 2, ["t"] = ${tTwoDaysBefore} },
        [1003] = { ["low"] = 7000, ["qty"] = 1, ["t"] = ${tTooOld} },
      },
    },
  },
}
`;
      await fs.writeFile(path.join(svDir, "ForeverForge_Auction.lua"), ffLua, "utf8");

      const tsmLua = `select(2, ...).LoadData("AUCTIONDB_NON_COMMODITY_DATA","PvP-Horde",[[return {downloadTime=${tDayAfterMidnight},fields={"itemString","minBuyout","numAuctions"},data={{2001,7PV,3}}}]])`;
      await fs.writeFile(path.join(tsmDir, "AppData.lua"), tsmLua, "utf8");

      const cache = new LocalScanCache([accountRoot]);
      const snap = await cache.snapshot();
      expect(snap.available).toBe(true);
      expect(snap.latestDay).toBe(tsMsToAuctionatorDay(tDayAfterMidnight * 1000));
      const priceMap = new Map<number, AuctionatorObservation>(
        (snap.prices ?? []) as unknown as [number, AuctionatorObservation][]
      );
      expect(priceMap.has(2001)).toBe(true); // post-midnight TSM
      expect(priceMap.has(1001)).toBe(true); // pre-midnight ForeverForge (retained!)
      expect(priceMap.has(1002)).toBe(true); // latestDay - 2 (retained!)
      expect(priceMap.has(1003)).toBe(false); // latestDay - 4 (excluded)
      expect(snap.latestCount).toBe(priceMap.size);

      // Verify parse failure reasons are surfaced when all found files fail
      await fs.rm(path.join(tsmDir, "AppData.lua"));
      await fs.writeFile(path.join(svDir, "ForeverForge_Auction.lua"), "corrupt_table = {}", "utf8");
      const errSnap = await cache.snapshot();
      expect(errSnap.available).toBe(false);
      expect(errSnap.reason).toContain("Not a ForeverForge_Auction SavedVariables file");
    } finally {
      await fs.rm(tmpRoot, { recursive: true, force: true });
    }
  });

  it("rejects PvE, Normal, RP, and Alliance realms in ForeverForge market and packed.prices fallback", async () => {
    const pricesBlob = await packForeverForgeBlob({
      "EU-PvE-Horde": { "101": { "20800": 1111 } },
      "Normal-Horde": { "102": { "20800": 2222 } },
      "RP-Horde": { "103": { "20800": 3333 } },
      "EU-PvP-Alliance": { "104": { "20800": 4444 } },
      "EU-PvP-Horde": { "105": { "20800": 5555 } },
      Horde: { "106": { "20800": 6666 } }
    });

    const luaFallback = `
ForeverForgeAuctionDB = {
  ["packed"] = {
    ["prices"] = "${pricesBlob}",
  },
}
`;
    const fallbackPrices = parseForeverForgeAuction(luaFallback);
    expect(fallbackPrices.has(101)).toBe(false);
    expect(fallbackPrices.has(102)).toBe(false);
    expect(fallbackPrices.has(103)).toBe(false);
    expect(fallbackPrices.has(104)).toBe(false);
    expect(fallbackPrices.get(105)?.price).toBe(5555);
    expect(fallbackPrices.get(106)?.price).toBe(6666);

    const plainLua = `
ForeverForgeAuctionDB = {
  ["market"] = {
    ["EU-PvE-Horde"] = {
      ["items"] = { [201] = { ["low"] = 1000, ["qty"] = 1, ["t"] = 1797274000 } },
    },
    ["Normal-Horde"] = {
      ["items"] = { [202] = { ["low"] = 1000, ["qty"] = 1, ["t"] = 1797274000 } },
    },
    ["RP-Horde"] = {
      ["items"] = { [203] = { ["low"] = 1000, ["qty"] = 1, ["t"] = 1797274000 } },
    },
    ["EU-PvP-Horde"] = {
      ["items"] = { [204] = { ["low"] = 4200, ["qty"] = 3, ["t"] = 1797274000 } },
    },
  },
}
`;
    const plainPrices = parseForeverForgeAuction(plainLua);
    expect(plainPrices.size).toBe(1);
    expect(plainPrices.get(204)?.price).toBe(4200);
  });

  it("caps inflateRawSync output at 64 MB for oversized packed ForeverForge blobs", async () => {
    const { zlib } = await loadNodeBuiltins();
    const bomb = new Uint8Array(65 * 1024 * 1024);
    const deflated: Uint8Array = zlib.deflateRawSync(bomb);
    const b64 = bytesToBase64(deflated);
    const lua = `
ForeverForgeAuctionDB = {
  ["packed"] = {
    ["market"] = "${b64}",
  },
}
`;
    const prices = parseForeverForgeAuction(lua);
    expect(prices.size).toBe(0);
  });
});
