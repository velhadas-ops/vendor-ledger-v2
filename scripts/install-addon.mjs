import { cp, mkdir, readdir, rm, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const srcDir = path.join(root, "addon", "VendorLedger");

async function findWowAddOnsDir() {
  const candidates = [
    process.env.WOW_FOREVER_ADDONS_DIR,
    process.env.WOW_FOREVER_DIR && path.join(process.env.WOW_FOREVER_DIR, "Interface", "AddOns"),
    "C:\\Program Files (x86)\\World of Warcraft\\_forever_\\Interface\\AddOns",
    "C:\\Program Files\\World of Warcraft\\_forever_\\Interface\\AddOns",
    "D:\\World of Warcraft\\_forever_\\Interface\\AddOns"
  ].filter(Boolean);

  for (const dir of candidates) {
    try {
      const info = await stat(dir);
      if (info.isDirectory()) return dir;
    } catch {
      // Try next candidate
    }
  }
  return null;
}

async function main() {
  const addonsDir = await findWowAddOnsDir();
  if (!addonsDir) {
    throw new Error(
      "Could not find WoW Forever Interface\\AddOns folder. Set WOW_FOREVER_DIR and re-run."
    );
  }
  const destDir = path.join(addonsDir, "VendorLedger");
  const srcFiles = new Set(await readdir(srcDir));

  // Remove stale/orphaned files (e.g., SupplyCrates.lua from v2.x) before and after copy.
  let existing = [];
  try {
    existing = await readdir(destDir);
  } catch {
    existing = [];
  }
  const staleFiles = existing.filter(name => !srcFiles.has(name));

  await rm(destDir, { recursive: true, force: true });
  await mkdir(destDir, { recursive: true });
  await cp(srcDir, destDir, { recursive: true });

  const installed = await readdir(destDir);
  for (const name of installed) {
    if (!srcFiles.has(name)) {
      await rm(path.join(destDir, name), { recursive: true, force: true });
      if (!staleFiles.includes(name)) staleFiles.push(name);
    }
  }

  if (staleFiles.length > 0) {
    console.log(`Cleaned stale files from ${destDir}: ${staleFiles.join(", ")}`);
  }
  console.log(`Installed VendorLedger addon (${srcFiles.size} files) to: ${destDir}`);
}

main().catch(err => {
  console.error(err.message || err);
  process.exit(1);
});
