import { describe, expect, it } from "vitest";

interface FsLike {
  existsSync(p: string): boolean;
  readdirSync(p: string): string[];
  readFileSync(p: string, enc: "utf8"): string;
}

interface PathLike {
  join(...parts: string[]): string;
  basename(p: string): string;
  resolve(...parts: string[]): string;
}

interface UrlLike {
  fileURLToPath(u: URL): string;
}

async function loadAddonScanContext() {
  const fsId = "node:fs";
  const pathId = "node:path";
  const urlId = "node:url";
  const [fsMod, pathMod, urlMod] = (await Promise.all([
    import(/* @vite-ignore */ fsId),
    import(/* @vite-ignore */ pathId),
    import(/* @vite-ignore */ urlId)
  ])) as [FsLike, PathLike, UrlLike];

  const root = pathMod.resolve(urlMod.fileURLToPath(new URL("..", import.meta.url)));

  const listLuaFiles = (dir: string): string[] => {
    if (!fsMod.existsSync(dir)) return [];
    return fsMod
      .readdirSync(dir)
      .filter((name: string) => name.endsWith(".lua"))
      .sort()
      .map((name: string) => pathMod.join(dir, name));
  };

  return { fs: fsMod, path: pathMod, root, listLuaFiles };
}

function stripLuaComments(src: string): string {
  return src.replace(/--\[\[[\s\S]*?\]\]/g, "").replace(/--[^\r\n]*/g, "");
}

describe("WoW addon CPU hygiene (no idle OnUpdate or unthrottled BAG_UPDATE loops)", () => {
  it("discovers VendorLedger Lua files", async () => {
    const { path, root, listLuaFiles } = await loadAddonScanContext();
    const vendorLuaFiles = listLuaFiles(path.join(root, "addon", "VendorLedger"));
    expect(vendorLuaFiles.length).toBeGreaterThanOrEqual(8);
  });

  it("forbids persistent SetScript('OnUpdate', ...) loops across all addons", async () => {
    const { fs, path, root, listLuaFiles } = await loadAddonScanContext();
    const allLuaFiles = [
      ...listLuaFiles(path.join(root, "addon", "VendorLedger")),
      ...listLuaFiles(path.join(root, "addon", "LedgerSniper"))
    ];

    const strictZeroOnUpdate = new Set([
      "BagOverlays.lua",
      "Inventory.lua",
      "Tooltips.lua",
      "Scanner.lua",
      "Panel.lua"
    ]);

    for (const file of allLuaFiles) {
      const name = path.basename(file);
      const code = stripLuaComments(fs.readFileSync(file, "utf8"));
      const setsNonNilOnUpdate = /SetScript\s*\(\s*["']OnUpdate["']\s*,\s*(?!nil\b)/.test(code);

      if (strictZeroOnUpdate.has(name)) {
        expect(setsNonNilOnUpdate, `${name} must never attach an OnUpdate handler`).toBe(false);
      }

      if (setsNonNilOnUpdate) {
        const clearsOnUpdate = /SetScript\s*\(\s*["']OnUpdate["']\s*,\s*nil\s*\)/.test(code);
        expect(
          clearsOnUpdate,
          `${name} attaches SetScript("OnUpdate", ...) without clearing it via SetScript("OnUpdate", nil)`
        ).toBe(true);
      }
    }
  });

  it("forbids raw unthrottled RegisterEvent('BAG_UPDATE') — must use BAG_UPDATE_DELAYED", async () => {
    const { fs, path, root, listLuaFiles } = await loadAddonScanContext();
    const allLuaFiles = [
      ...listLuaFiles(path.join(root, "addon", "VendorLedger")),
      ...listLuaFiles(path.join(root, "addon", "LedgerSniper"))
    ];

    for (const file of allLuaFiles) {
      const name = path.basename(file);
      const code = stripLuaComments(fs.readFileSync(file, "utf8"));
      const usesRawBagUpdate = /RegisterEvent\s*\(\s*["']BAG_UPDATE["']\s*\)/.test(code);
      expect(usesRawBagUpdate, `${name} must use BAG_UPDATE_DELAYED instead of raw BAG_UPDATE`).toBe(false);
    }
  });

  it("stops the BagOverlays 30s ticker cleanly when overlays and the Bags tab are hidden", async () => {
    const { fs, path, root } = await loadAddonScanContext();
    const bagOverlaysPath = path.join(root, "addon", "VendorLedger", "BagOverlays.lua");
    const code = stripLuaComments(fs.readFileSync(bagOverlaysPath, "utf8"));
    expect(code).toContain("NewTicker(30");
    expect(code).toMatch(/:Cancel\s*\(\s*\)/);
  });
});
