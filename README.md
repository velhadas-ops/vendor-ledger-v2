# Vendor Ledger v2 — WoW Forever (EU PvP Horde)

Ground-up rebuild of Vendor Ledger built with **Vite + React 19 + TypeScript + Tailwind CSS v4**, styled in Umbral Market's dark obsidian-parchment & bronze aesthetic and focused exclusively on **EU PvP Horde** (with EU PvP Alliance & Blackwater reference pricing).

## What's New in v2

- **Umbral-Matched Obsidian & Bronze Design System**: Warm `#0b0908` parchment grain canvas, bronze hairline panels, `Cinzel` / `Philosopher` / `Outfit` typography with tabular numerals, tilted 3D gold/silver/copper coin icons, WoW rarity icon frames, and zero duplicate navigation chrome.
- **Inline Accordion Row Expansion & Batch Calculators**: Click any row in **Crafting**, **Trade now**, **Opportunities**, **Cross-house**, **AH to vendor**, or **Item lookup** to expand an inline detail drawer with interactive quantity/craft steppers (`×1`, `×5`, `×20`, `×100`), shopping list copy, and Auctionator search-string export.
- **Vendor-Reagent Crafting Pricing**: Automatically prices vendor-sold reagents (vials, threads, dyes, fluxes, spices) from the vendor catalog when cheaper than the AH (toggleable).
- **Honored −10% Vendor Discount Toggle**: Applies the 10% faction reputation discount across Opportunities, Trade now, Crafting vendor mats, and Gold Goal plans.
- **Price-Spike Trap Protection**: Flags items where the AH floor is `≥ 1.5×` or `≥ 2.2×` market value so single-listing reset traps don't fool you (plus a global **Hide traps** toggle).
- **Gold Goal Route Grouping & Checklist**: Group Wave 1 purchases by **Zone**, check off bought items (saved in `localStorage`), and copy all TomTom `/way` commands in one click.
- **`Ctrl+K` / `/` Command Palette, Watchlist & Hidden Items**: Instantly search the entire WoW Forever catalog, star favorite flips, or hide Alliance-only/camped vendor items permanently.
- **Upgraded Local Companion (`scripts/companion-server.mjs`)**: Serves `/api/health`, `/api/local-scan`, and real-time Server-Sent Events (`/api/events`) so Auctionator scans push to the UI right after `/reload`.

## Development & Verification

```powershell
npm install
npm run dev          # Vite dev server (proxies /api/* to 127.0.0.1:4173)
npm run companion    # Local Auctionator.lua watcher on 127.0.0.1:4173
npm run build        # Runs tsc --noEmit + vitest run + vite build
npm test             # Run Vitest unit tests
```

## Connect Local Auctionator Scan to Hosted Vercel Site

```powershell
$env:WOW_LEDGER_ORIGIN = "https://vendor-ledger-v2-velhadas-ops.vercel.app"
npm run companion
```

## In-game bag prices

`addon/VendorLedger` reads Auctionator's last scanned minimum buyout. Bag badges now show the **AH buyout per item** (`AH 1.5g`), while the Bag & Bank panel shows that unit price and the net value of the stack after the 5% auction cut separately. Hover an item to see the exact price, source, and Auctionator scan day. Run a fresh Auctionator scan when the AH changes; prices older than yesterday are excluded from bag decisions. Gear variants require their own scanned price, so an unscanned suffix no longer inherits the base item's price. Bagnon and Blizzard bag badges refresh within 30 seconds while open, or immediately after closing the AH.

## Data Credits

- **Auctions & Recipes**: [Umbral Market](https://umbralmarket.com/forever)
- **Vendor Prices**: [Project Shatari / Wowhead](https://github.com/erorus/shatari-data)
- **Sellback Values**: [Forever KB](https://gblaku.github.io/wow-forever-kb/)
- **Vendor Names & Item Catalog**: [EverlookDB](https://everlookdb.com/data.html)
- **Verified Waypoints**: [Azeroth Wiki](https://azeroth.wiki/forever/map)
