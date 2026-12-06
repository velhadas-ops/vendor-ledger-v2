# Vendor Ledger — WoW Forever

A browser based arbitrage analyzer for **EU PvP Horde**. It compares vendor purchase prices with either the hourly online auction feed or a local Auctionator scan, removes the 5% auction house cut, and ranks positive margins by estimated demand. The reverse tab finds AH buyouts below the amount a vendor pays for the same item.

The default watchlist shows profitable matches. The **First Aid books** view tracks all four vendor-sold books in the current Forever catalog: Expert First Aid - Under Wraps, Manual: Heavy Silk Bandage, Manual: Mageweave Bandage, and Manual: Major Healing Potion. This view also shows losses and missing AH listings so no book disappears just because it is not currently profitable. The **Manuals** view includes these books alongside other profitable manuals.

Filters include item search, minimum profit, minimum ROI, maximum vendor cost, minimum TSM average-house sales estimate, maximum units seen, maximum estimated days of stock, and sorting by stock turnover. **Clear filters** resets the values for the selected category. In the First Aid and Manuals views, a zero profit or ROI threshold leaves loss-making books visible; raising either threshold narrows to positive results.

Click any table heading to sort by that column. Click it again to reverse the order. The displayed gold, silver, and copper values use coin icons; CSV exports retain raw copper amounts for calculations.

The **Opportunities** AH floor column shows the online Horde (H), Alliance (A), and Blackwater (B) per-unit floors together. The profit and ROI columns continue to use the selected Horde source; when Auctionator is selected, the cell also labels its saved Horde price. The other house prices are references, not inputs to that vendor-flip profit.

The **Trade now** tab is a compact ranked list of profitable items with an estimated sales rate and stock cover. It requires **10 TSM estimated daily sales for an average auction house**, **5 silver net profit per item**, and **at most 3 estimated days of stock**. The sales column shows the estimated sales-per-day number, then a bar and label based on days of listed stock. A steady item with 2.5 days of stock gets a roughly half-filled gold bar even if its sales-per-day number is small relative to other items. The same bar meaning applies in All opportunities, Cross-house, and Gold goal. Reduce maximum stock days to 1 to focus on the fastest turnover. Net profit per item also shows ROI, calculated as net profit divided by vendor cost. One-click category and ranking filters include fastest stock. Each **Buy / sell now** button opens the vendor and AH prices and source links. The button does not place an in-game order. Market potential is theoretical, not expected personal profit.

**Stock cover** is listed units divided by TSM estimated daily sales for an average auction house. We label up to 1 day as fast, up to 3 days as steady, up to 14 days as slow, and more as rare, following the [Booty Bay Broker selling-speed bands](https://bootybaybroker.com/methodology#sales-speed). This is our own proxy because the sales estimate comes from TSM rather than Booty Bay Broker's observed listing changes. Online listings use the latest EU PvP Horde snapshot. When using local Auctionator prices, stock comes from that online snapshot if available; otherwise the local quantity is the highest seen that day. Neither source proves an individual item sold. Green Firework currently illustrates the issue: 328 listed units divided by 33.4 estimated daily sales is about 9.8 days of stock, so it is excluded from Trade now.

The **AH to vendor** tab scans the selected EU PvP Horde price source for items whose AH per-unit buyout is below their vendor sellback value. Profit is `vendor sellback − AH per-unit buyout`; ROI is `profit ÷ AH buyout`. Direct vendor sales have no AH cut or deposit. Search, item category, minimum profit in copper, minimum ROI, maximum AH cost, and column sorting narrow the list. The AH feed supplies only an aggregate per-unit floor, so verify the cheapest listing's stack size, available quantity, and total buyout before buying. The local Auctionator price is the last observed minimum, not a live order. The bundled sellback catalog comes from visible, non-estimated WoW Forever client items in [Forever KB](https://github.com/gBlaku/wow-forever-kb); refresh it with `npm run update:sellbacks`.

The **Cross-house** tab compares the hourly EU PvP Alliance, Horde, and Blackwater auction floors for the same plain item ID. It shows all three prices and evaluates Horde↔Blackwater and Alliance↔Blackwater routes. Horde routes are selected first; Alliance routes require an Alliance character. Alliance↔Horde is shown as a price reference, since those houses do not provide a direct transfer route. Profit per unit is `floor(destination floor × (1 − destination cut)) − source floor`, with a 5% faction cut or an assumed 15% Blackwater cut. ROI divides that profit by the source buyout. The default list requires at least 1 gold profit per unit, 5% ROI, 10 estimated sales per day, and no more than three estimated days of stock at the destination. Click an item, house price, route, profit, return, or sales heading to sort; click again to reverse the order. Route chips, ranking chips, search, and threshold controls update the list immediately. The tab always uses the online feeds, even when vendor flips use local Auctionator data, because the local scan covers Horde only. It refuses to calculate from house snapshots with different timestamps. Deposits, travel, failed listings, and price changes are excluded. Compare with [Booty Bay Broker's cross-house page](https://bootybaybroker.com/forever/arbitrage?region=eu&realm=camwow-eu4-realm-2-pvp) and verify the exact listings in game.

The **Item lookup** tab and the search in the hero cover the bundled WoW Forever item name catalog plus every available EU PvP auction row. Search by name or item ID, including items outside the vendor flip lists. The table shows Horde, Alliance, and Blackwater lowest per-unit buyouts beside the latest saved Horde Auctionator observation. A missing price means no matching listing in that source; a catalog-only item can still be found by name. Auction variants remain separate. Click a row to compare prices, listed quantities, timestamps, regional estimated sales, and any known vendor catalog cost. This view does not rank or filter by profit or selling speed.

The **Crafting** tab joins [Umbral Market's WoW Forever recipe feed](https://umbralmarket.com/forever/developers#recipes) to the selected EU PvP house's auction scan. It lists the eight crafting professions and calculates one complete reagent basket per craft using plain-item per-unit buyouts. Output revenue is `floor(output quantity × output floor × (1 − house cut))`; profit subtracts the reagent cost. The default shortlist requires at least 10 regional estimated sales per day, 5 silver profit per craft, at least a 33% regional TSM sale rate, and no more than three estimated days of listed output stock. Filter by profession, recipe name or item ID, whether a recipe item is listed, and skill; click any heading to sort. Horde, Alliance, Blackwater, and saved Horde Auctionator prices are separate source choices. A recipe is excluded when any reagent or output has no price or total listed reagent quantity is insufficient. Cheapest per-unit buyout may not cover the whole basket at that price. Daily potential assumes at most three crafts per day and applies known four-day Mooncloth, two-day Arcanite and Legionite, 23-hour elemental transmute, and one-hour metal transmute cooldowns per character. Other cooldowns, recipe access, deposits, actual sell-through, and price changes can lower realized profit. The item detail shows each material, its cost, the source recipe item, and any verified vendor waypoint.

The **Gold goal** tab accepts the extra profit needed for an objective and an optional amount of gold available for vendor purchases. It updates the buy list as the target changes: small goals can use fewer items, while larger goals spread across up to **five items** from a curated set of Horde-accessible vendor routes with at least **five TSM estimated daily sales for an average auction house**, **10 silver net profit per item**, and **at most three estimated days of stock**. If fewer than four items pass, the plan uses only those qualifying items. It compares complete item and quantity combinations to meet the goal with lower sales effort, counting up to three copies per route before requiring more routes. Each wave is capped at **three purchases per item**. If one wave cannot cover the target, the planner shows later restock waves separately. Buy only wave one now; buy later waves after earlier copies sell, while posting only one copy of each item at a time. This avoids flooding the AH with your own copies, though it does not guarantee a quick sale. The summary shows only first-wave vendor spending, projected profit if all copies sell, and the gap after that first wave. Later waves are hypothetical restock scenarios. With a spending budget, it makes one budget-limited wave and shows any remaining gap. The user must verify vendor stock, current prices, AH competition, and deposits in game. TSM sales estimates are regional averages for one auction house, not observed realm sales.

Item rows in every tab show the representative catalog vendor's name and zone when known, with a link to its NPC page. Seven verified Horde or neutral NPC locations, including every curated Gold goal vendor, also have **Copy /way**. The copied command contains the zone, coordinates, and vendor name for TomTom or a compatible waypoint addon. Items without a verified location show the vendor link without a waypoint; items with no vendor source show neither. An unresolved vendor is labeled with its NPC ID.

## Deploy online with GitHub and Vercel

The live site is [Vendor Ledger](https://vendor-ledger-velhadas-ops.vercel.app/). Its source is the private [velhadas-ops/vendor-ledger](https://github.com/velhadas-ops/vendor-ledger) repository. `vercel.json` selects the static `dist` directory and runs the tests as the build gate. Each push to `main` redeploys the site. No API key is required for the public online AH feed.

The hosted site starts with **Online AH API**. A public website cannot directly browse your WoW folders. To use **Auctionator** from the hosted page, run the companion on the same PC and explicitly allow the deployed site's exact HTTPS origin:

```powershell
$env:WOW_LEDGER_ORIGIN = "https://vendor-ledger-velhadas-ops.vercel.app"
npm start
```

Click **Connect Auctionator scan** on the hosted page and allow the browser's local network access prompt if it appears. The companion listens only on `127.0.0.1:4173`, reads the saved scan locally, and accepts cross-origin requests only from that one configured origin. If you change domains, restart the companion with the new origin. The local website at `http://127.0.0.1:4173/` continues to detect scans automatically without this setting. On phones or other PCs, use the online AH source.

While open, the page refreshes the online feed about once per hour. The local view shows both Auctionator's latest observation day and the file save time, since a newly saved file can contain older prices. If the companion disconnects, saved prices are marked as offline and the page keeps retrying the local connection. A failed online feed is retried after five minutes.

## Run locally

Run the local companion from the project folder:

```powershell
npm start
```

Open `http://127.0.0.1:4173/`. The companion binds only to this computer, serves the website, and finds `Auctionator.lua` under standard WoW Forever account folders. The browser does not need folder access or a file picker. It checks for saved changes every 10 seconds while open, and checks again when you return to the tab. The browser needs internet access for the online auction feed and optional item names, icons, and sales estimates.

If WoW is installed somewhere else, set `WOW_FOREVER_ACCOUNT_DIR` to the `_forever_/WTF/Account` directory before running `npm start`.

## Use your own Auctionator scan

1. In WoW Forever, open the AH and run Auctionator's **Full Scan**.
2. Type `/reload` or log out so WoW writes SavedVariables to disk.
3. Keep the local companion running. The site detects the newest valid PvP Horde scan and selects it automatically. You can switch to **Online AH API** at any time.

The companion parses Auctionator's serialized CBOR price database on your computer and serves only the latest PvP Horde item prices to the local page. The file is never uploaded. The database key does not identify EU, so verify that the saved scan comes from your EU account. Auctionator stores each item's last observed minimum price and the highest quantity seen that day; it does not store an exact timestamp for each price or a complete live listing. The site shows the file's saved time. Verify prices in game before trading.

## Data

- **Auctions and recipes:** [Umbral Market's free WoW Forever API](https://umbralmarket.com/forever/developers), which republishes Blizzard's hourly auction data and offers the profession recipe list. The app asks the house index for the EU PvP set, then downloads Horde, Alliance, and Blackwater for the corresponding views. Prices are copper per unit. Their API requires a visible credit link, provided in the footer.
- **Sales estimates:** TradeSkillMaster regional figures included in Umbral's item table. The sales-per-day field is a regional average for one auction house, **not** measured EU PvP Horde sales.
- **Local prices:** Your Auctionator SavedVariables file. The online feed still supplies item names, icons, and sales estimates when available; local prices replace online prices for calculations. If the online feed is unavailable, the local analysis can run with item IDs and no sales estimate.
- **Item icons:** Blizzard's official icon renderer, using icon names from the auction feed.
- **Item names:** [EverlookDB's WoW Forever client item export](https://everlookdb.com/data.html), compacted into `dist/item-catalog.json` for name and ID search when no auction listing exists.
- **Vendor purchase prices:** [Project Shatari's `vendor-items.forever.json`](https://github.com/erorus/shatari-data/blob/master/vendor-items.forever.json), generated from Wowhead's WoW Forever vendor data. The Apache 2.0 license is retained in `SHATARI-LICENSE.txt`. Refresh the bundled catalog with `powershell -File scripts/update-vendors.ps1`.
- **Vendor waypoints:** Verified NPC coordinates from [Azeroth Wiki's WoW Forever maps](https://azeroth.wiki/forever/map). The map is a guide to the vendor, not a guarantee of current stock or access.
- **Vendor names and zones:** A slim bundle of NPC records from [EverlookDB's WoW Forever export](https://everlookdb.com/data.html), with a few missing IDs cross-checked against [Forever Quest Log](https://foreverquestlog.com/data-sources/), [Out of Games](https://outof.games/realms/forever/), [Riverglades](https://riverglades.de/), and [WoW Forever KB](https://github.com/gBlaku/wow-forever-kb). Refresh it with `npm run update:vendor-npcs`. Names and zones do not confirm faction access or exact coordinates.
- **Vendor sellback values:** [Forever KB's WoW Forever item dataset](https://github.com/gBlaku/wow-forever-kb), built from client item tables. The bundled catalog excludes hidden and Classic-estimated items. Its generated build and source are recorded in `dist/vendor-sell-values.json`.

The catalog names a representative vendor NPC and the number of known vendor sources, but does not prove Horde access, stock level, bundle size, or the effective reputation discounted cost. Those must be checked in game. The default analyzer excludes item variants and shows positive margins at the lowest current buyout; the First Aid and Manuals views can also show losses. It does not include AH deposits, travel time, or failed listings.

**Market potential** is `profit per item × TSM estimated daily sales for an average auction house`. It is a theoretical one-house opportunity under ideal conditions, not expected personal earnings.

## Calculation

```text
net sale price = floor(lowest AH buyout × 0.95)
profit per item = net sale price − catalog vendor price
```

## Future addon

The same item ID and copper based calculation can be reused in an addon. The local companion already reads Auctionator's saved prices for the website. A future in-game addon would need its own way to receive fresh external data and should verify vendor stock and prices as the player opens a merchant window.

## Verification

```powershell
npm test
```
