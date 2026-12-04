# Vendor Ledger — WoW Forever

A browser based vendor to auction house flip analyzer for **EU PvP Horde**. It compares a WoW Forever vendor item catalog with either the hourly online auction feed or a local Auctionator scan, removes the 5% auction house cut, and ranks positive margins by estimated demand.

The default watchlist shows profitable matches. The **First Aid books** view tracks all four vendor-sold books in the current Forever catalog: Expert First Aid - Under Wraps, Manual: Heavy Silk Bandage, Manual: Mageweave Bandage, and Manual: Major Healing Potion. This view also shows losses and missing AH listings so no book disappears just because it is not currently profitable. The **Manuals** view includes these books alongside other profitable manuals.

Filters include item search, minimum profit, minimum ROI, maximum vendor cost, minimum TSM average-house sales estimate, maximum units seen, and sorting. **Clear filters** resets the values for the selected category. In the First Aid and Manuals views, a zero profit or ROI threshold leaves loss-making books visible; raising either threshold narrows to positive results.

Click any table heading to sort by that column. Click it again to reverse the order. The displayed gold, silver, and copper values use coin icons; CSV exports retain raw copper amounts for calculations.

The **Trade now** tab is a compact ranked list of profitable items with an estimated sales rate. It excludes items below **10 TSM estimated daily sales for an average auction house** or **5 silver net profit per item**. The filters can raise these minimums; use All opportunities to research slower goods. The sales column shows both the number and a bar that fills at 500 sales per day. Net profit per item also shows ROI, calculated as net profit divided by vendor cost. One-click category and ranking filters sit above item search, minimum net profit per item, and maximum vendor cost. Click the sales, profit, or potential column heading to rank the list. Each **Buy / sell now** button opens the vendor and AH prices, source links, and a short in-game verification checklist. The button does not place an in-game order. Sales rates are regional estimates; market potential is not expected personal profit.

The **Gold goal** tab accepts the extra profit needed for an objective and an optional amount of gold available for vendor purchases. It updates the buy list as the target changes: small goals can use fewer items, while larger goals spread across **four or five items** from a curated set of Horde-accessible vendor routes with at least **five TSM estimated daily sales for an average auction house** and **10 silver net profit per item**. It compares complete item and quantity combinations to meet the goal with lower sales effort. Each wave is capped at **three purchases per item**. If one wave cannot cover the target, the planner shows later restock waves separately. Buy only wave one now; buy later waves after earlier copies sell, while posting only one copy of each item at a time. This avoids flooding the AH with your own copies, though it does not guarantee a quick sale. The summary shows only first-wave vendor spending, projected profit if all copies sell, and the gap after that first wave. Later waves are hypothetical restock scenarios. With a spending budget, it makes one budget-limited wave and shows any remaining gap. The user must verify vendor stock, current prices, AH competition, and deposits in game. TSM sales estimates are regional averages for one auction house, not observed realm sales.

## Deploy online with GitHub and Vercel

The live site is [Vendor Ledger](https://vendor-ledger-velhadas-ops.vercel.app/). Its source is the private [velhadas-ops/vendor-ledger](https://github.com/velhadas-ops/vendor-ledger) repository. `vercel.json` selects the static `dist` directory and runs the tests as the build gate. Each push to `main` redeploys the site. No API key is required for the public online AH feed.

The hosted site starts with **Online AH API**. A public website cannot directly browse your WoW folders. To use **Auctionator** from the hosted page, run the companion on the same PC and explicitly allow the deployed site's exact HTTPS origin:

```powershell
$env:WOW_LEDGER_ORIGIN = "https://vendor-ledger-velhadas-ops.vercel.app"
npm start
```

Click **Connect Auctionator scan** on the hosted page and allow the browser's local network access prompt if it appears. The companion listens only on `127.0.0.1:4173`, reads the saved scan locally, and accepts cross-origin requests only from that one configured origin. If you change domains, restart the companion with the new origin. The local website at `http://127.0.0.1:4173/` continues to detect scans automatically without this setting. On phones or other PCs, use the online AH source.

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

- **Auctions:** [Umbral Market's free WoW Forever API](https://umbralmarket.com/forever/developers), which republishes Blizzard's hourly auction data. The app asks the house index for the EU PvP set, then downloads the Horde item table. Prices are copper per unit. Their API requires a visible credit link, provided in the footer.
- **Sales estimates:** TradeSkillMaster regional figures included in Umbral's item table. The sales-per-day field is a regional average for one auction house, **not** measured EU PvP Horde sales.
- **Local prices:** Your Auctionator SavedVariables file. The online feed still supplies item names, icons, and sales estimates when available; local prices replace online prices for calculations. If the online feed is unavailable, the local analysis can run with item IDs and no sales estimate.
- **Item icons:** Blizzard's official icon renderer, using icon names from the auction feed.
- **Vendor purchase prices:** [Project Shatari's `vendor-items.forever.json`](https://github.com/erorus/shatari-data/blob/master/vendor-items.forever.json), generated from Wowhead's WoW Forever vendor data. The Apache 2.0 license is retained in `SHATARI-LICENSE.txt`. Refresh the bundled catalog with `powershell -File scripts/update-vendors.ps1`.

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
