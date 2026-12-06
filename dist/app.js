import { buildOpportunities, buildFirstAidBooks, buildReverseOpportunities, filterAndSort, filterReverseOpportunities, tradePicks, planGoldGoal, moneyParts, speedLabel, stockSpeedFill, FAST_SALE_MIN_DAILY, FAST_SALE_MIN_PROFIT, FAST_SALE_MAX_STOCK_DAYS } from "./core.js";
import { auctionatorToScan } from "./auctionator.js";
import { buildCrossHouseDeals, filterCrossHouseDeals, CROSS_HOUSES } from "./cross-house.js";
import { buildItemLookup, searchItemLookup } from "./lookup.js";
import { vendorWaypoint } from "./vendor-waypoints.js";
import { buildCraftingDeals, filterCraftingDeals, CRAFTING_HOUSES, CRAFTING_PROFESSIONS } from "./crafting.js";

const API = "https://umbralmarket.com/api/forever/v1";
const LOCAL_COMPANION_URL = "http://127.0.0.1:4173/api/local-scan";
const runningLocally = location.hostname === "127.0.0.1" || location.hostname === "localhost";
const $ = id => document.getElementById(id);
const state = { query: "", category: "all", minProfit: 0, minDemand: 1, minRoi: 0, maxCost: "", maxListings: "", maxStockDays: "", sort: "potential", direction: "desc" };
const tradeState = { query: "", category: "all", minSales: FAST_SALE_MIN_DAILY, minProfit: FAST_SALE_MIN_PROFIT / 10000, maxCost: "", maxStockDays: FAST_SALE_MAX_STOCK_DAYS, sort: "demand" };
const reverseState = { query: "", category: "all", minProfit: 1, minRoi: 0, maxCost: "", sort: "profit", direction: "desc" };
const crossState = { query: "", route: "horde", minProfit: 1, minRoi: 5, minDaily: 10, maxStockDays: 3, sort: "profit", direction: "desc" };
const lookupState = { query: "", sort: "relevance" };
const craftingState = { house: "horde", profession: "all", query: "", minDaily: "", minSaleRate: 0, minProfit: "", maxStockDays: "", maxSkill: "", source: "all", sort: "name", direction: "asc" };
let craftingLimit = 50;
let recipeData = null;
let recipeLoading = false;
let recipeError = "";
let craftingCache = { recipeData: null, scan: null, itemCatalog: null, house: "", deals: [] };
let localCraftingScan = { version: null, online: null, scan: null };
let lookupLimit = 50;
let lookupCache = null;
let tradeLimit = 25;
let reverseLimit = 50;
let crossLimit = 50;
let allItems = [];
let allReverseItems = [];
let crossDeals = [];
let crossScans = null;
let houseScans = null;
let crossLoading = false;
let crossError = "";
let crossFetchedAt = 0;
let floorCache = { scans: null, prices: new Map() };
let lastMarketAttemptAt = 0;
let marketLoadFailed = false;
let pvpSet = null;
let firstAidItems = [];
let visibleItems = [];
let displayLimit = 50;
let loading = false;
let vendors = null;
let itemCatalog = null;
let sellbacks = null;
let sellbackError = "";
let onlineScan = null;
let localParsed = null;
let localFile = null;
let localVersion = null;
let localStatus = runningLocally ? "Looking for a PvP Horde Auctionator scan…" : "Click Connect Auctionator scan to check the companion on this PC.";
let companionOnline = false;
let checkingLocal = false;
let sourceChosen = false;
let source = "api";
let activeScan = null;
let currentView = "opportunities";

function updateMetrics() {
  const reverse = currentView === "reverse";
  const cross = currentView === "cross";
  const lookup = currentView === "lookup";
  const crafting = currentView === "crafting";
  if (crafting) {
    const scan = craftingScan();
    let deals = [];
    if (recipeData) {
      try { deals = craftingDeals(); }
      catch { /* The crafting panel shows the feed error. */ }
    }
    $("metric-matches-label").textContent = "PRICEABLE RECIPES";
    $("metric-matches").textContent = recipeData ? deals.filter(item => item.profit !== null).length.toLocaleString() : "—";
    $("metric-matches-sub").textContent = "All materials and output listed";
    $("metric-catalog-label").textContent = "RECIPES INDEXED";
    $("metric-catalog").textContent = recipeData ? deals.length.toLocaleString() : "—";
    $("metric-catalog-sub").textContent = "Eight crafting professions";
    $("metric-scanned").textContent = scan ? scan.rows.length.toLocaleString() : "—";
    $("metric-scanned-sub").textContent = "Rows in selected price source";
    $("metric-cut-label").textContent = "SELLING HOUSE CUT";
    $("metric-cut-value").firstChild.textContent = craftingState.house === "neutral" ? "15" : "5";
    $("metric-cut-value").lastElementChild.hidden = false;
    $("metric-cut-sub").textContent = "Already removed from crafting profit";
    return;
  }
  if (lookup) {
    $("metric-matches-label").textContent = "ITEMS INDEXED";
    $("metric-matches").textContent = lookupItems().length.toLocaleString();
    $("metric-matches-sub").textContent = "Across available auction scans";
    $("metric-catalog-label").textContent = "HOUSES AVAILABLE";
    $("metric-catalog").textContent = String(onlineScan ? houseScans ? 3 : 1 : 0);
    $("metric-catalog-sub").textContent = "Horde · Alliance · Blackwater";
    $("metric-scanned").textContent = onlineScan ? onlineScan.rows.length.toLocaleString() : "—";
    $("metric-scanned-sub").textContent = "Horde item and variant rows";
    $("metric-cut-label").textContent = "LOCAL SCAN";
    $("metric-cut-value").firstChild.textContent = localParsed ? localParsed.latestCount.toLocaleString() : "—";
    $("metric-cut-value").lastElementChild.hidden = true;
    $("metric-cut-sub").textContent = localParsed ? "Saved Auctionator item prices" : "Connect Auctionator on this PC";
    return;
  }
  $("metric-matches-label").textContent = cross ? "PROFITABLE ROUTES" : reverse ? "REVERSE FLIPS" : "PROFITABLE MATCHES";
  $("metric-matches").textContent = cross ? crossScans ? crossDeals.length.toLocaleString() : "—" : !activeScan ? "—" : (reverse ? allReverseItems.length : allItems.length).toLocaleString();
  $("metric-matches-sub").textContent = cross ? "Before deposits and travel" : reverse ? "AH buyout below vendor sellback" : "Vendor items above cost";
  $("metric-catalog-label").textContent = cross ? "HOUSES COMPARED" : reverse ? "SELLBACK CATALOG" : "VENDOR CATALOG";
  $("metric-catalog").textContent = cross ? crossScans ? "3" : "—" : reverse ? sellbacks ? Object.keys(sellbacks.values).length.toLocaleString() : "—" : vendors ? Object.keys(vendors).length.toLocaleString() : "—";
  $("metric-catalog-sub").textContent = cross ? "Alliance · Horde · Blackwater" : reverse ? "Verified WoW Forever sell values" : "WoW Forever item prices";
  $("metric-scanned").textContent = cross ? crossScans ? Object.values(crossScans).reduce((total, scan) => total + scan.rows.length, 0).toLocaleString() : "—" : activeScan ? activeScan.rows.length.toLocaleString() : "—";
  $("metric-scanned-sub").textContent = cross ? "Rows across three houses" : "Item and variant rows";
  $("metric-cut-label").textContent = cross ? "RESALE HOUSE CUT" : reverse ? "VENDOR SALE CUT" : "AUCTION HOUSE CUT";
  $("metric-cut-value").firstChild.textContent = cross ? "5 / 15" : reverse ? "0" : "5";
  $("metric-cut-value").lastElementChild.hidden = false;
  $("metric-cut-sub").textContent = cross ? "Faction / Blackwater (assumed)" : reverse ? "No AH cut on vendor sales" : "Already removed from profit";
}

function setStatus(message, kind = "") {
  $("feed-status").className = `feed-status ${kind}`;
  $("feed-status").innerHTML = '<span class="status-pulse"></span>';
  $("feed-status").append(document.createTextNode(message));
}

function notice(message, kind = "") {
  $("notice").textContent = message;
  $("notice").className = `notice ${kind}`;
}

function localObservationDate(day) {
  return new Date(Date.UTC(2020, 0, 1) + day * 86400000);
}

function localScanStatus(parsed, file) {
  return `${parsed.latestCount.toLocaleString()} item prices · observations ${localObservationDate(parsed.latestDay).toLocaleDateString()} · file saved ${new Date(file.lastModified).toLocaleString()} · checking every 10 seconds`;
}

async function getJSON(url) {
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) throw new Error(`${response.status} from ${new URL(url, location.href).hostname}`);
  return response.json();
}

function showSource() {
  $("source-api").classList.toggle("active", source === "api");
  $("source-local").classList.toggle("active", source === "local");
  $("source-api").setAttribute("aria-pressed", String(source === "api"));
  $("source-local").setAttribute("aria-pressed", String(source === "local"));
  $("import-panel").hidden = source !== "local";
  $("source-description").textContent = source === "api" ? "Hourly Blizzard snapshot via Umbral Market" : "Auctionator prices from the local companion on this PC";
  $("refresh").lastChild.textContent = source === "api" ? " Refresh market" : " Check local scan";
  $("import-status").textContent = localStatus;
  activeScan = source === "api" ? onlineScan : localParsed ? auctionatorToScan(localParsed, onlineScan, localFile.lastModified) : null;
  if (!activeScan || !vendors) {
    allItems = [];
    allReverseItems = [];
    firstAidItems = [];
    $("metric-scanned").textContent = "—";
    $("scan-time").textContent = source === "local" ? "Waiting for a saved Auctionator scan" : "Waiting for auction feed";
    $("export").disabled = true;
    if (source === "local") {
      setStatus(companionOnline ? "Waiting for local scan" : "Local companion needed", "error");
      notice(companionOnline ? "No usable PvP Horde scan was found yet. Run a Full Scan in Auctionator, then /reload or log out." : runningLocally ? "Start this site with npm start to let the local companion find Auctionator.lua automatically." : "Run npm start on this PC, allow this site's origin in the companion, then click Connect Auctionator scan. Your browser may ask for local network access.", "warning");
    }
    updateMetrics();
    render();
    return;
  }
  allItems = buildOpportunities(activeScan, vendors);
  allReverseItems = sellbacks ? buildReverseOpportunities(activeScan, sellbacks) : [];
  firstAidItems = buildFirstAidBooks(activeScan, vendors);
  $("metric-scanned").textContent = activeScan.rows.length.toLocaleString();
  $("export").disabled = false;
  displayLimit = 50;
  if (source === "local") {
    const observed = localObservationDate(localParsed.latestDay);
    const observationDaysOld = Math.floor(Date.now() / 86400000) - Math.floor(observed.getTime() / 86400000);
    $("scan-time").textContent = `Auctionator observations: ${observed.toLocaleDateString()} · file saved ${new Date(localFile.lastModified).toLocaleString()}`;
    setStatus(!companionOnline ? "Saved scan · companion offline" : observationDaysOld > 0 ? "Local prices observed on an earlier day" : "Local scan updating automatically", !companionOnline || observationDaysOld > 1 ? "error" : "");
    notice(`${companionOnline ? "" : "The local companion is disconnected; these prices cannot update until it reconnects. "}${observationDaysOld > 0 ? `The latest Auctionator price observations are from ${observed.toLocaleDateString()}, even though the file was saved later. ` : ""}Prices come from the latest saved PvP Horde Auctionator observations. The file does not identify EU, and each price is the last observed minimum, not a live listing. Check the AH before posting.`, "warning");
  } else {
    const scanDate = new Date(Number(activeScan.ts) * 1000);
    const ageMinutes = Math.round((Date.now() - scanDate.getTime()) / 60000);
    $("scan-time").textContent = `Auction snapshot: ${scanDate.toLocaleString()}`;
    if (ageMinutes > 150) {
      setStatus("Auction scan is stale", "error");
      notice(`The latest auction snapshot is ${ageMinutes} minutes old. Check current prices in game before trading.`, "warning");
    } else {
      setStatus("Market data live");
      notice("Prices use the lowest current buyout. AH resale profit includes the 5% cut; direct vendor sales do not. Check exact listings, vendor values, and stack sizes in game.");
    }
  }
  updateMetrics();
  render();
}

async function loadMarket() {
  if (loading) return;
  loading = true;
  lastMarketAttemptAt = Date.now();
  $("refresh").disabled = true;
  if (source === "api") { setStatus("Updating market"); notice("Loading vendor catalog and auction prices…"); }
  try {
    if (!vendors) vendors = await getJSON("./vendor-items.json");
    if (!itemCatalog) {
      try { itemCatalog = await getJSON("./item-catalog.json"); }
      catch { itemCatalog = null; }
    }
    if (!sellbacks) {
      try { sellbacks = await getJSON("./vendor-sell-values.json"); sellbackError = ""; }
      catch (error) { sellbackError = error.message; }
    }
    const houses = await getJSON(`${API}/houses?region=eu`);
    const pvp = houses.sets?.find(set => set.ruleset === "pvp" && !set.empty);
    if (!pvp) throw new Error("EU PvP auction house is unavailable in the house index.");
    const scan = await getJSON(`${API}/items?region=eu&set=${encodeURIComponent(pvp.set)}&faction=horde`);
    if (scan.region !== "eu" || scan.faction !== "horde" || scan.set !== pvp.set || scan.house !== pvp.houses.horde) {
      throw new Error("Auction feed does not match EU PvP Horde.");
    }
    pvpSet = pvp;
    if (houseScans && houseScans.horde.ts !== scan.ts) { houseScans = null; crossScans = null; crossDeals = []; }
    onlineScan = scan;
    marketLoadFailed = false;
    showSource();
    loadCrossHouse();
    if (currentView === "crafting") {
      renderCrafting();
      if (craftingState.house === "alliance" || craftingState.house === "neutral") loadCrossHouse();
    }
  } catch (error) {
    marketLoadFailed = true;
    if (source === "api") {
      setStatus("Feed unavailable", "error");
      notice(`Could not load online auction data: ${error.message}. The local companion can still provide Auctionator prices.`, "error");
      if (!onlineScan) { allItems = []; render(); }
    } else if (localParsed) {
      showSource();
    }
  } finally {
    loading = false;
    $("refresh").disabled = false;
  }
}

async function loadCrossHouse() {
  if (!pvpSet || !onlineScan || crossLoading) return;
  if (houseScans && houseScans.horde.ts === onlineScan.ts && Date.now() - crossFetchedAt < 55 * 60 * 1000) {
    renderCross();
    renderLookup();
    renderCrafting();
    if (currentView === "opportunities") render();
    return;
  }
  crossLoading = true;
  crossError = "";
  renderCross();
  renderCrafting();
  renderLookup();
  try {
    const set = pvpSet;
    const [alliance, neutral] = await Promise.all(["alliance", "neutral"].map(faction =>
      getJSON(`${API}/items?region=eu&set=${encodeURIComponent(set.set)}&faction=${faction}`)
    ));
    const horde = onlineScan;
    for (const [faction, scan] of Object.entries({ alliance, horde, neutral })) {
      if (scan.region !== "eu" || scan.set !== set.set || scan.faction !== faction || scan.house !== set.houses[faction]) {
        throw new Error(`${faction} scan does not match EU PvP.`);
      }
    }
    houseScans = { alliance, horde, neutral };
    crossFetchedAt = Date.now();
    crossDeals = buildCrossHouseDeals(houseScans);
    crossScans = houseScans;
  } catch (error) {
    crossScans = null;
    crossDeals = [];
    crossError = error.message;
    if (!houseScans || houseScans.horde !== onlineScan) houseScans = null;
  } finally {
    crossLoading = false;
    renderCross();
    renderLookup();
    renderCrafting();
    if (currentView === "opportunities") render();
    updateMetrics();
  }
}

function craftingScan() {
  if (craftingState.house === "horde") return onlineScan;
  if (craftingState.house === "alliance" || craftingState.house === "neutral") return houseScans?.[craftingState.house] || null;
  if (!localParsed || !localFile) return null;
  if (localCraftingScan.version !== localVersion || localCraftingScan.online !== onlineScan) {
    localCraftingScan = { version: localVersion, online: onlineScan, scan: auctionatorToScan(localParsed, onlineScan, localFile.lastModified) };
  }
  return localCraftingScan.scan;
}

function craftingDeals() {
  const scan = craftingScan();
  if (!recipeData) return [];
  if (craftingCache.recipeData !== recipeData || craftingCache.scan !== scan || craftingCache.itemCatalog !== itemCatalog || craftingCache.house !== craftingState.house) {
    craftingCache = { recipeData, scan, itemCatalog, house: craftingState.house, deals: buildCraftingDeals(recipeData, scan, craftingState.house, itemCatalog) };
  }
  return craftingCache.deals;
}

async function loadRecipes() {
  if (recipeLoading || recipeData) return;
  recipeLoading = true;
  recipeError = "";
  renderCrafting();
  try {
    const data = await getJSON(`${API}/recipes`);
    if (!Array.isArray(data.recipes)) throw new Error("Recipe feed returned no recipe list.");
    recipeData = data;
  } catch (error) {
    recipeError = error.message;
  } finally {
    recipeLoading = false;
    renderCrafting();
    if (currentView === "crafting") updateMetrics();
  }
}

async function pollLocal() {
  if (checkingLocal) return;
  checkingLocal = true;
  try {
    const url = new URL(runningLocally ? "./api/local-scan" : LOCAL_COMPANION_URL, location.href);
    if (localVersion) url.searchParams.set("version", localVersion);
    const response = await fetch(url, { cache: "no-store" });
    if (response.status === 304) {
      const wasOffline = !companionOnline;
      companionOnline = true;
      if (localParsed && localFile) localStatus = localScanStatus(localParsed, localFile);
      if (wasOffline && source === "local") showSource();
      return;
    }
    if (!response.ok) throw new Error(`Local companion returned ${response.status}`);
    const result = await response.json();
    const wasOffline = !companionOnline;
    companionOnline = true;
    if (!result.available) {
      localParsed = null;
      localFile = null;
      localVersion = null;
      localStatus = result.reason;
      if (source === "local") showSource();
      else if (currentView === "lookup") { renderLookup(); updateMetrics(); }
      if (currentView === "crafting") { renderCrafting(); updateMetrics(); }
      return;
    }
    localStatus = localScanStatus(result, { lastModified: result.fileModified });
    if (result.version === localVersion) {
      if (wasOffline && source === "local") showSource();
      return;
    }
    localParsed = { latestDay: result.latestDay, latestCount: result.latestCount, chunks: result.chunks, prices: new Map(result.prices) };
    localFile = { lastModified: result.fileModified };
    localVersion = result.version;
    if (!sourceChosen) {
      source = "local";
      state.minDemand = 0;
      $("min-demand").value = "0";
      state.sort = "profit";
      state.direction = "desc";
      $("sort").value = "profit";
    }
    showSource();
    if (currentView === "crafting") { renderCrafting(); updateMetrics(); }
  } catch (error) {
    companionOnline = false;
    localStatus = runningLocally ? "Local companion is unavailable. Run npm start from the project folder." : "Local companion unavailable. Run npm start on this PC and set WOW_LEDGER_ORIGIN to this site's exact https:// address.";
    if (source === "local") {
      if (localParsed) showSource();
      else { setStatus("Local companion unavailable", "error"); notice(localStatus, "error"); }
    }
  } finally {
    $("import-status").textContent = localStatus;
    checkingLocal = false;
  }
}

function cell(row, value, className = "") {
  const td = document.createElement("td");
  td.className = className;
  if (value instanceof Node) td.append(value);
  else td.textContent = value;
  row.append(td);
  return td;
}

function money(value, sign = "") {
  const allParts = moneyParts(value);
  const parts = allParts.filter(part => part.amount > 0);
  if (!parts.length) parts.push(allParts.at(-1));
  const el = document.createElement("span");
  el.className = "money";
  el.setAttribute("role", "img");
  el.setAttribute("aria-label", `${sign === "−" ? "minus " : sign === "+" ? "plus " : ""}${parts.map(part => `${part.amount} ${part.kind}${part.amount === 1 ? "" : "s"}`).join(" ")}`);
  if (sign) {
    const prefix = document.createElement("span");
    prefix.className = "money-sign";
    prefix.textContent = sign;
    prefix.setAttribute("aria-hidden", "true");
    el.append(prefix);
  }
  for (const part of parts) {
    const group = document.createElement("span");
    group.className = "money-part";
    group.setAttribute("aria-hidden", "true");
    const amount = document.createElement("span");
    amount.textContent = part.display;
    const coin = document.createElement("span");
    coin.className = `coin-icon coin-${part.kind}`;
    group.append(amount, coin);
    el.append(group);
  }
  return el;
}

function roiPercent(ratio) {
  const percent = ratio * 100;
  return `${percent.toLocaleString(undefined, { maximumFractionDigits: percent < 1 ? 2 : percent < 100 ? 1 : 0 })}%`;
}

function stockDaysText(days) {
  return days > 0 && days < 0.1 ? "<0.1" : days.toLocaleString(undefined, { maximumFractionDigits: 1 });
}

function cooldownText(hours) {
  return hours % 24 === 0 ? `${hours / 24}-day cooldown` : `${hours}h cooldown`;
}

function stockSpeed(item) {
  const badge = document.createElement("span");
  badge.className = `stock-speed ${item.stockDays === null ? "unknown" : item.stockDays <= 1 ? "fast" : item.stockDays <= 3 ? "steady" : "slow"}`;
  badge.textContent = item.stockDays === null ? "Stock speed unknown" :
    `${item.stockDays < 0.1 ? "" : "≈"}${stockDaysText(item.stockDays)}d stock · ${speedLabel(item.stockDays)}`;
  const stockBasis = item.stockSource === "local-peak" ? "Auctionator's highest observed quantity that day" : "current online listed units";
  badge.title = item.stockDays === null ? "A stock estimate needs both listed quantity and estimated daily sales." :
    `${item.stockQty.toLocaleString()} ${stockBasis} ÷ ${item.demand.toLocaleString(undefined, { maximumFractionDigits: 1 })} TSM estimated daily sales for an average house. This is a market speed proxy, not a measured sale time.`;
  return badge;
}

function stockSpeedBar(item, compact = false) {
  const bar = document.createElement("span");
  const band = item.stockDays === null ? "unknown" : item.stockDays <= 1 ? "fast" : item.stockDays <= 3 ? "steady" : "slow";
  bar.className = `${compact ? "demand-bar" : "trade-sales-bar"} speed-bar ${band}`;
  bar.setAttribute("aria-hidden", "true");
  bar.title = item.stockDays === null
    ? "Stock speed unavailable without listed quantity and estimated daily sales."
    : `Stock-speed bar: ${stockDaysText(item.stockDays)} days of listed stock. Green is fast (up to 1 day), gold is steady (up to 3 days), and red is slow (more than 3 days).`;
  const fill = document.createElement("i");
  fill.style.width = `${stockSpeedFill(item.stockDays)}%`;
  bar.append(fill);
  return bar;
}

function updateSortHeadings() {
  for (const button of document.querySelectorAll(".table-wrap thead button[data-sort]")) {
    const active = button.dataset.sort === state.sort;
    button.classList.toggle("active", active);
    button.parentElement.setAttribute("aria-sort", active ? state.direction === "asc" ? "ascending" : "descending" : "none");
    button.querySelector(".sort-arrow").textContent = active ? state.direction === "asc" ? "↑" : "↓" : "↕";
  }
}

const RARITY_NAMES = ["Poor", "Common", "Uncommon", "Rare", "Epic", "Legendary", "Artifact", "Heirloom"];

function rarityClass(item) {
  if (item.quality == null) return "";
  const quality = Number(item.quality);
  return Number.isInteger(quality) && quality >= 0 && quality < RARITY_NAMES.length && (quality > 0 || item.icon) ? `rarity-${quality}` : "";
}

function icon(item) {
  const el = document.createElement("span");
  el.className = `item-icon ${rarityClass(item)}`.trim();
  el.setAttribute("aria-hidden", "true");
  const fallback = item.category === "recipes" ? "✧" : item.category === "manuals" ? "≡" : item.category === "potions" ? "◈" : "✦";
  if (/^[a-z0-9_]+$/i.test(item.icon)) {
    const img = document.createElement("img");
    const iconName = item.icon.toLowerCase();
    img.src = `https://wow.zamimg.com/images/wow/icons/large/${iconName}.jpg`;
    img.alt = "";
    img.loading = "lazy";
    img.addEventListener("error", () => {
      if (!img.dataset.fallback) {
        img.dataset.fallback = "blizzard";
        img.src = `https://render-eu.worldofwarcraft.com/icons/56/${iconName}.jpg`;
      } else {
        img.remove();
        el.textContent = fallback;
      }
    });
    el.append(img);
  } else {
    el.textContent = fallback;
  }
  return el;
}

function vendorInfo(item, route = null) {
  const place = vendorWaypoint(item, vendors, route);
  if (!place) return null;
  const info = document.createElement("span");
  info.className = "vendor-info";
  const link = document.createElement("a");
  link.href = `https://www.wowhead.com/forever/npc=${place.npc}`;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.textContent = place.name ? `${place.name}${place.zone ? ` · ${place.zone}` : ""} ↗` : `Vendor #${place.npc} ↗`;
  info.append(link);
  if (place.command) {
    const copy = document.createElement("button");
    copy.type = "button";
    copy.className = "way-copy";
    copy.textContent = "Copy /way";
    copy.title = place.command;
    copy.setAttribute("aria-label", `Copy waypoint for ${place.name} in ${place.zone}`);
    copy.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(place.command);
        copy.textContent = "Copied ✓";
        setTimeout(() => { if (copy.isConnected) copy.textContent = "Copy /way"; }, 2500);
      } catch {
        copy.textContent = "Copy failed";
      }
    });
    info.append(copy);
  }
  return info;
}

function itemCell(item, onOpen, route = null, showVendor = true) {
  const outer = document.createElement("div");
  outer.className = `item-cell ${rarityClass(item)}`.trim();
  const words = document.createElement("span");
  const name = document.createElement(onOpen ? "button" : "span");
  name.className = onOpen ? "item-name item-open" : "item-name";
  name.textContent = item.name;
  if (rarityClass(item)) name.title = `${RARITY_NAMES[Number(item.quality)]} quality`;
  if (onOpen) {
    name.type = "button";
    name.setAttribute("aria-label", `Open details for ${item.name}`);
    name.addEventListener("click", onOpen);
  }
  const meta = document.createElement("span");
  meta.className = "item-meta";
  meta.textContent = `#${item.id} · ${item.category === "supplies" ? "Other supplies" : item.category[0].toUpperCase() + item.category.slice(1)}`;
  words.append(name, meta);
  const vendor = showVendor ? vendorInfo(item, route) : null;
  if (vendor) words.append(vendor);
  outer.append(icon(item), words);
  return outer;
}

function clickableRow(row, onOpen) {
  row.classList.add("openable-row");
  row.addEventListener("click", event => {
    if (event.target instanceof Element && event.target.closest("button, a")) return;
    onOpen();
  });
}

function houseFloors() {
  const scans = houseScans || (onlineScan ? { horde: onlineScan } : null);
  if (!scans) return new Map();
  if (floorCache.scans === scans) return floorCache.prices;
  const prices = new Map();
  for (const [house, scan] of Object.entries(scans)) {
    const index = Object.fromEntries(scan.fields.map((field, position) => [field, position]));
    for (const row of scan.rows) {
      if (row[index.bkey] || row[index.sfx]) continue;
      const id = Number(row[index.id]);
      const floor = Number(row[index.minp]);
      if (!Number.isSafeInteger(id) || id <= 0 || !Number.isSafeInteger(floor) || floor <= 0) continue;
      const item = prices.get(id) || {};
      item[house] = Math.min(item[house] ?? Infinity, floor);
      prices.set(id, item);
    }
  }
  floorCache = { scans, prices };
  return prices;
}

function opportunityHousePrices(item, floorIndex) {
  const values = floorIndex.get(item.id) || {};
  const wrap = document.createElement("div");
  wrap.className = "opportunity-house-prices";
  for (const [house, label] of [["horde", "Horde"], ["alliance", "Alliance"], ["neutral", "Blackwater"]]) {
    const chip = document.createElement("span");
    chip.className = `opportunity-house-price${house === "horde" ? " primary-house" : ""}`;
    const snapshot = houseScans?.[house] || (house === "horde" ? onlineScan : null);
    chip.title = `${CRAFTING_HOUSES[house]} AH · ${values[house] ? "lowest online buyout" : snapshot ? "no listing" : "loading"}${snapshot ? ` · ${new Date(snapshot.ts * 1000).toLocaleString()}` : ""}`;
    const key = document.createElement("b");
    key.textContent = label;
    chip.append(key, values[house] ? money(values[house]) : document.createTextNode(houseScans ? "—" : "…"));
    wrap.append(chip);
  }
  if (item.source === "local") {
    const note = document.createElement("span");
    note.className = "item-meta";
    note.textContent = "Local Horde · ";
    note.title = "Net profit uses this saved Auctionator floor, not the online Horde floor above.";
    note.append(item.listed === false ? document.createTextNode("no price") : money(item.floor));
    wrap.append(note);
  }
  return wrap;
}

function render() {
  updateSortHeadings();
  for (const button of document.querySelectorAll("[data-browse-category]")) {
    button.classList.toggle("active", button.dataset.browseCategory === state.category);
  }
  $("book-note").hidden = state.category !== "firstaid";
  const books = new Map(firstAidItems.map(item => [item.id, item]));
  const candidates = state.category === "firstaid" ? firstAidItems :
    state.category === "manuals" ? [...allItems.filter(item => item.category === "manuals" && !books.has(item.id)), ...firstAidItems] : allItems;
  visibleItems = filterAndSort(candidates, {
    ...state,
    category: state.category === "firstaid" ? "all" : state.category,
    includeLosses: state.category === "firstaid" || state.category === "manuals"
  });
  $("result-count").textContent = `${visibleItems.length.toLocaleString()} matches`;
  const subset = visibleItems.slice(0, displayLimit);
  const floorIndex = houseFloors();
  const body = $("results");
  body.replaceChildren();
  if (!subset.length) {
    const row = document.createElement("tr");
    const empty = cell(row, "No vendor flips match these filters. ", "loading-cell");
    empty.colSpan = 6;
    const searchAll = document.createElement("button");
    searchAll.className = "text-button";
    searchAll.type = "button";
    searchAll.textContent = "Search all auction items ↗";
    searchAll.addEventListener("click", () => goToLookup(state.query));
    empty.append(searchAll);
    body.append(row);
  }
  for (const item of subset) {
    const row = document.createElement("tr");
    const open = () => openItem(item);
    clickableRow(row, open);
    cell(row, itemCell(item, open));
    cell(row, money(item.cost), "num");
    cell(row, opportunityHousePrices(item, floorIndex), "num");
    const profitCell = cell(row, "", `num profit${item.profit === null ? " unavailable" : item.profit < 0 ? " loss" : ""}`);
    const profitValue = item.profit === null ? document.createElement("span") : money(Math.abs(item.profit), item.profit < 0 ? "−" : "+");
    if (item.profit === null) profitValue.textContent = "No auction";
    const roiValue = document.createElement("span");
    roiValue.className = "item-meta";
    roiValue.textContent = item.roi === null ? "Check the AH" : `${Math.round(item.roi * 100).toLocaleString()}% return`;
    profitCell.append(profitValue, roiValue);
    const demandCell = cell(row, "", "num");
    demandCell.append(document.createTextNode(item.demand ? item.demand.toLocaleString(undefined, { maximumFractionDigits: 1 }) : "—"));
    demandCell.append(stockSpeedBar(item, true));
    demandCell.append(stockSpeed(item));
    cell(row, item.profit > 0 && item.demand ? money(item.potential) : "—", "num potential");
    body.append(row);
  }
  $("showing").textContent = `Showing ${subset.length.toLocaleString()} of ${visibleItems.length.toLocaleString()} items`;
  $("more").hidden = subset.length >= visibleItems.length;
  renderTrade();
  renderReverse();
  renderCross();
  renderLookup();
  renderGoal();
}

function renderTrade() {
  const picks = tradePicks(allItems, tradeState);
  $("trade-count").textContent = `${picks.length.toLocaleString()} matching ${picks.length === 1 ? "flip" : "flips"}`;
  for (const button of $("trade-categories").querySelectorAll("button[data-trade-category]")) {
    const active = button.dataset.tradeCategory === tradeState.category;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  }
  for (const button of $("trade-ranks").querySelectorAll("button[data-trade-sort]")) {
    const active = button.dataset.tradeSort === tradeState.sort;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  }
  for (const button of document.querySelectorAll("[data-trade-heading]")) {
    const active = button.dataset.tradeHeading === tradeState.sort;
    button.classList.toggle("active", active);
    button.parentElement.setAttribute("aria-sort", active ? "descending" : "none");
    button.querySelector(".sort-arrow").textContent = active ? "↓" : "↕";
  }
  const results = $("trade-results");
  results.replaceChildren();
  if (!picks.length) {
    const row = document.createElement("tr");
    const message = allItems.length && !allItems.some(item => item.demand > 0)
      ? "Sales estimates are unavailable for this scan. Try the online price source or check back when market metadata loads."
      : "No fast-sale flips match these filters. Try another category or check again after the next scan.";
    cell(row, message, "loading-cell").colSpan = 7;
    results.append(row);
  }
  for (const [index, item] of picks.slice(0, tradeLimit).entries()) {
    const row = document.createElement("tr");
    const open = () => openItem(item, true);
    clickableRow(row, open);
    const itemWrap = document.createElement("div");
    itemWrap.className = "trade-item";
    const rank = document.createElement("span");
    rank.className = "trade-rank";
    rank.textContent = String(index + 1).padStart(2, "0");
    itemWrap.append(rank, itemCell(item, open));
    cell(row, itemWrap);
    const sales = cell(row, "", "num trade-sales");
    const salesNumber = document.createElement("span");
    salesNumber.className = "trade-sales-number";
    salesNumber.textContent = item.demand.toLocaleString(undefined, { maximumFractionDigits: 1 });
    sales.title = "The number is estimated daily sales. The bar shows stock speed from listed units ÷ daily sales.";
    sales.append(salesNumber, stockSpeedBar(item), stockSpeed(item));
    const profitCell = cell(row, money(item.profit), "num trade-profit");
    const returnValue = document.createElement("span");
    returnValue.className = "item-meta";
    returnValue.textContent = `${Math.round(item.roi * 100).toLocaleString()}% ROI`;
    returnValue.title = "Return on vendor cost: net profit ÷ vendor cost × 100";
    profitCell.append(returnValue);
    cell(row, money(item.cost), "num");
    cell(row, money(item.floor), "num");
    cell(row, money(item.potential), "num trade-potential");
    const button = document.createElement("button");
    button.className = "trade-action";
    button.type = "button";
    button.textContent = "Buy / sell now ↗";
    button.setAttribute("aria-label", `Review buying and selling ${item.name}`);
    button.addEventListener("click", () => openItem(item, true));
    cell(row, button);
    results.append(row);
  }
  $("trade-more").hidden = picks.length <= tradeLimit;
}

function renderReverse() {
  const picks = filterReverseOpportunities(allReverseItems, reverseState);
  $("reverse-count").textContent = `${picks.length.toLocaleString()} matching · ${allReverseItems.length.toLocaleString()} profitable`;
  for (const button of $("reverse-categories").querySelectorAll("button[data-reverse-category]")) {
    const active = button.dataset.reverseCategory === reverseState.category;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  }
  for (const button of $("reverse-ranks").querySelectorAll("button[data-reverse-sort]")) {
    const active = button.dataset.reverseSort === reverseState.sort;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  }
  for (const button of document.querySelectorAll("[data-reverse-heading]")) {
    const active = button.dataset.reverseHeading === reverseState.sort;
    button.classList.toggle("active", active);
    button.parentElement.setAttribute("aria-sort", active ? reverseState.direction === "asc" ? "ascending" : "descending" : "none");
    button.querySelector(".sort-arrow").textContent = active ? reverseState.direction === "asc" ? "↑" : "↓" : "↕";
  }
  const results = $("reverse-results");
  results.replaceChildren();
  if (!picks.length) {
    const row = document.createElement("tr");
    const message = !activeScan ? "Waiting for a Horde auction scan." : !sellbacks ? `Vendor sellback values are unavailable${sellbackError ? ` (${sellbackError})` : ""}. Refresh the page to retry.` :
      !allReverseItems.length ? "No AH items are below their verified vendor sellback values in this scan." :
        "No reverse flips match these filters. Lower the minimum profit or choose another category.";
    cell(row, message, "loading-cell").colSpan = 6;
    results.append(row);
  }
  for (const [index, item] of picks.slice(0, reverseLimit).entries()) {
    const row = document.createElement("tr");
    const open = () => openReverseItem(item);
    clickableRow(row, open);
    const itemWrap = document.createElement("div");
    itemWrap.className = "trade-item";
    const rank = document.createElement("span");
    rank.className = "trade-rank";
    rank.textContent = String(index + 1).padStart(2, "0");
    itemWrap.append(rank, itemCell(item, open));
    cell(row, itemWrap);
    cell(row, money(item.ah), "num");
    cell(row, money(item.sell), "num");
    cell(row, money(item.profit, "+"), "num trade-profit");
    cell(row, roiPercent(item.roi), "num reverse-roi");
    const button = document.createElement("button");
    button.className = "trade-action";
    button.type = "button";
    button.textContent = "Verify ↗";
    button.setAttribute("aria-label", `Verify AH to vendor flip for ${item.name}`);
    button.addEventListener("click", () => openReverseItem(item));
    cell(row, button);
    results.append(row);
  }
  $("reverse-more").hidden = picks.length <= reverseLimit;
}

function lookupItems() {
  const alliance = houseScans?.horde === onlineScan ? houseScans.alliance : null;
  const neutral = houseScans?.horde === onlineScan ? houseScans.neutral : null;
  if (lookupCache?.horde === onlineScan && lookupCache?.alliance === alliance && lookupCache?.neutral === neutral && lookupCache?.local === localParsed && lookupCache?.catalog === itemCatalog) return lookupCache.items;
  const items = buildItemLookup({ horde: onlineScan, alliance, neutral }, localParsed, itemCatalog);
  lookupCache = { horde: onlineScan, alliance, neutral, local: localParsed, catalog: itemCatalog, items };
  return items;
}

function lookupPrice(value, missing = "No listing") {
  return value ? money(value) : missing;
}

function openLookupItem(item) {
  const available = Object.entries(item.prices).filter(([, listing]) => listing?.floor > 0);
  const cheapest = available.sort((a, b) => a[1].floor - b[1].floor)[0];
  const title = cheapest ? `LOWEST LISTED BUYOUT · ${CROSS_HOUSES[cheapest[0]].toUpperCase()}` : item.local ? "SAVED HORDE PRICE" : "NO CURRENT BUYOUT";
  const value = cheapest ? cheapest[1].floor : item.local?.price;
  const subtitle = `${item.category}${item.bkey || item.sfx ? ` · variant ${item.bkey || "base"}/${item.sfx || "base"}` : ""}`;
  const facts = Object.entries(CROSS_HOUSES).map(([house, label]) => {
    const listing = item.prices[house];
    return {
      label: `${label.toUpperCase()} AH`,
      value: lookupPrice(listing?.floor, houseScans || house === "horde" ? "No listing" : "Not loaded"),
      note: listing ? `${listing.qty.toLocaleString()} units · ${new Date(listing.ts * 1000).toLocaleString()}` : "No matching item and variant listing in this snapshot."
    };
  });
  facts.push({
    label: "MY AUCTIONATOR · HORDE",
    value: lookupPrice(item.local?.price, "No saved price"),
    note: item.local ? `Last observed ${localObservationDate(item.local.day).toLocaleDateString()} · ${item.local.quantity.toLocaleString()} units seen` : "The local companion has no saved plain-item price."
  });
  const vendorCost = Number(vendors?.[item.id]?.price);
  if (!item.bkey && !item.sfx && Number.isSafeInteger(vendorCost) && vendorCost > 0) {
    facts.push({ label: "VENDOR CATALOG COST", value: money(vendorCost), note: "Vendor name and zone are shown when known. Copy /way appears only for verified coordinates." });
  }
  const demand = item.prices.horde?.demand ?? item.prices.alliance?.demand ?? item.prices.neutral?.demand;
  facts.push({ label: "TSM EST. SALES / DAY", value: demand ? demand.toLocaleString(undefined, { maximumFractionDigits: 1 }) : "Unavailable", note: "Regional average, not measured sales on this realm." });
  showDetail(
    detailHeader(item, "ITEM PRICE CHECK", subtitle),
    detailLead(title, value ? money(value) : "No listed price", cheapest ? "Lowest per-unit buyout in the available EU PvP snapshots. Each house is shown separately below." : "No current auction listing is available for this item. A saved Auctionator observation, if shown, may be older.", cheapest ? "positive" : ""),
    detailFacts(facts, "PRICES BY SOURCE"),
    detailAction(value ? "Before you trade" : "No market comparison yet", value ? ["Check the exact item and variant, stack size, and current buyout in game.", "A price gap alone is not net profit. Cross-house travel, auction cuts, deposits, and sale time matter."] : ["This item has no matching auction buyout in the available snapshots.", "Some catalog items cannot be traded. Check the item on Wowhead or in game."]),
    detailMethod("Online floors come from Umbral Market hourly EU PvP snapshots. Auctionator is a separate saved PvP Horde observation and may be older. Variants remain separate; only the plain item can use a local Auctionator price."),
    detailLinks([["View AH prices", `https://umbralmarket.com/forever/item/${item.id}`], ["View on Wowhead", `https://www.wowhead.com/forever/item=${item.id}`]])
  );
}

function renderLookup() {
  const status = $("lookup-status");
  if (currentView === "lookup") $("refresh").lastChild.textContent = " Refresh all houses";
  if (crossLoading) {
    status.textContent = "Horde prices are ready. Loading Alliance and Blackwater…";
    status.className = "notice";
  } else if (crossError && !houseScans) {
    status.textContent = `Horde prices are available. Alliance and Blackwater could not be compared: ${crossError}. Refresh to retry.`;
    status.className = "notice warning";
  } else if (houseScans) {
    const timestamps = Object.entries(houseScans).map(([house, scan]) => `${CROSS_HOUSES[house]} ${new Date(scan.ts * 1000).toLocaleString()}`);
    const ageMinutes = Math.round((Date.now() - Math.min(...Object.values(houseScans).map(scan => scan.ts)) * 1000) / 60000);
    status.textContent = `${ageMinutes > 150 ? `Oldest online snapshot is ${ageMinutes} minutes old. Check prices in game. ` : ""}Online snapshots: ${timestamps.join(" · ")}${localParsed ? ` · Auctionator observed ${localObservationDate(localParsed.latestDay).toLocaleDateString()}` : ""}`;
    status.className = ageMinutes > 150 ? "notice warning" : "notice";
  } else {
    status.textContent = onlineScan ? "Horde prices are ready. Waiting for Alliance and Blackwater…" : localParsed ? "Saved Auctionator prices are ready. Waiting for the online market…" : "Loading the auction item index…";
    status.className = "notice";
  }
  if (currentView === "lookup") setStatus(houseScans ? "Three-house lookup ready" : crossError ? "Horde lookup available" : crossLoading ? "Loading all houses" : "Loading item index", crossError && !houseScans ? "error" : "");
  const results = $("lookup-results");
  results.replaceChildren();
  const matches = searchItemLookup(lookupItems(), lookupState.query, lookupState.sort);
  $("lookup-count").textContent = lookupState.query.trim() ? `${matches.length.toLocaleString()} matching ${matches.length === 1 ? "item" : "items"}` : "Search an item";
  if (!matches.length) {
    const row = document.createElement("tr");
    cell(row, lookupState.query.trim() ? "No item with this name or ID appears in the game catalog or available auction scans. Check spelling or try its item ID." : "Enter an item name or ID to compare prices across the full item catalog and auction scans.", "loading-cell").colSpan = 6;
    results.append(row);
  }
  for (const item of matches.slice(0, lookupLimit)) {
    const row = document.createElement("tr");
    const open = () => openLookupItem(item);
    clickableRow(row, open);
    const named = itemCell(item, open);
    if (item.bkey || item.sfx) {
      const meta = named.querySelector(".item-meta");
      meta.textContent += ` · variant ${item.bkey || "base"}/${item.sfx || "base"}`;
    }
    cell(row, named);
    for (const house of ["horde", "alliance", "neutral"]) {
      cell(row, lookupPrice(item.prices[house]?.floor, houseScans || house === "horde" ? "—" : "Loading"), "num");
    }
    const saved = cell(row, lookupPrice(item.local?.price, "—"), "num");
    if (item.local) {
      const note = document.createElement("span");
      note.className = "item-meta";
      note.textContent = `Observed ${localObservationDate(item.local.day).toLocaleDateString()}`;
      saved.append(note);
    }
    const demand = item.prices.horde?.demand ?? item.prices.alliance?.demand ?? item.prices.neutral?.demand;
    cell(row, demand ? demand.toLocaleString(undefined, { maximumFractionDigits: 1 }) : "—", "num");
    results.append(row);
  }
  $("lookup-more").hidden = matches.length <= lookupLimit;
}

function renderCross() {
  const status = $("cross-status");
  if (currentView === "cross") $("refresh").lastChild.textContent = " Refresh all houses";
  if (crossLoading) {
    status.textContent = "Comparing the three EU PvP auction houses…";
    status.className = "notice";
  } else if (crossError) {
    status.textContent = `Cross-house prices are unavailable: ${crossError}. Refresh market to retry.`;
    status.className = "notice error";
    $("cross-scan-times").textContent = "Prices by Umbral Market · EU PvP";
  } else if (crossScans) {
    const oldest = Math.min(...Object.values(crossScans).map(scan => Number(scan.ts) || 0));
    const ageMinutes = Math.round((Date.now() - oldest * 1000) / 60000);
    status.textContent = ageMinutes > 150
      ? `The oldest house scan is ${ageMinutes} minutes old. Check all three prices in game before trading.`
      : "Three online houses compared. Profit includes the selling cut and excludes the listing deposit.";
    status.className = ageMinutes > 150 ? "notice warning" : "notice";
    $("cross-scan-times").textContent = Object.entries(crossScans).map(([house, scan]) =>
      `${CROSS_HOUSES[house]} ${new Date(scan.ts * 1000).toLocaleString()}`
    ).join(" · ");
  } else {
    status.textContent = "Waiting for the three online auction scans…";
    status.className = "notice";
  }
  if (currentView === "cross") setStatus(crossError ? "Cross-house feed unavailable" : crossLoading ? "Comparing three houses" : crossScans ? "Cross-house data ready" : "Waiting for auction feed", crossError ? "error" : "");
  if (currentView === "cross") $("scan-time").textContent = crossScans
    ? `Oldest house snapshot: ${new Date(Math.min(...Object.values(crossScans).map(scan => Number(scan.ts))) * 1000).toLocaleString()}`
    : "Waiting for three-house snapshots";
  const picks = filterCrossHouseDeals(crossDeals, crossState);
  $("cross-count").textContent = `${picks.length.toLocaleString()} matching · ${crossDeals.length.toLocaleString()} profitable routes`;
  for (const button of $("cross-routes").querySelectorAll("button[data-cross-route]")) {
    const active = button.dataset.crossRoute === crossState.route;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  }
  for (const button of $("cross-ranks").querySelectorAll("button[data-cross-sort]")) {
    const active = button.dataset.crossSort === crossState.sort;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  }
  for (const heading of document.querySelectorAll(".cross-table thead th[aria-sort]")) heading.setAttribute("aria-sort", "none");
  for (const button of document.querySelectorAll(".cross-table thead button[data-cross-heading]")) {
    const active = button.dataset.crossHeading === crossState.sort;
    button.classList.toggle("active", active);
    if (active) button.closest("th").setAttribute("aria-sort", crossState.direction === "asc" ? "ascending" : "descending");
    button.querySelector(".sort-arrow").textContent = active ? crossState.direction === "asc" ? "↑" : "↓" : "↕";
  }
  const results = $("cross-results");
  results.replaceChildren();
  if (!picks.length) {
    const row = document.createElement("tr");
    cell(row, !crossScans ? "Waiting for all three online auction houses." : "No cross-house routes match these filters. Lower the thresholds or try another direction.", "loading-cell").colSpan = 6;
    results.append(row);
  }
  for (const [index, item] of picks.slice(0, crossLimit).entries()) {
    const row = document.createElement("tr");
    const open = () => openCrossItem(item);
    clickableRow(row, open);
    const itemWrap = document.createElement("div");
    itemWrap.className = "trade-item";
    const rank = document.createElement("span");
    rank.className = "trade-rank";
    rank.textContent = String(index + 1).padStart(2, "0");
    itemWrap.append(rank, itemCell(item, open));
    cell(row, itemWrap);
    const prices = document.createElement("div");
    prices.className = "cross-prices";
    for (const [house, label] of Object.entries(CROSS_HOUSES)) {
      const chip = document.createElement("span");
      chip.className = `cross-price${house === item.buyHouse ? " buy" : house === item.sellHouse ? " sell" : ""}`;
      const name = document.createElement("b");
      name.textContent = label;
      chip.append(name, item.prices[house] === null ? document.createTextNode("—") : money(item.prices[house]));
      prices.append(chip);
    }
    cell(row, prices);
    const route = document.createElement("div");
    route.className = "cross-route";
    route.textContent = `${CROSS_HOUSES[item.buyHouse]} → ${CROSS_HOUSES[item.sellHouse]}`;
    const routeNote = document.createElement("small");
    routeNote.textContent = item.buyHouse === "alliance" || item.sellHouse === "alliance"
      ? `Alliance character needed · ${item.cutPercent}% cut`
      : `Sell cut ${item.cutPercent}%`;
    route.append(routeNote);
    cell(row, route);
    const profit = cell(row, money(item.profit, "+"), "num trade-profit");
    const profitNote = document.createElement("span");
    profitNote.className = "item-meta";
    profitNote.textContent = "Before deposit";
    profit.append(profitNote);
    cell(row, roiPercent(item.roi), "num reverse-roi");
    const sales = cell(row, "", "num trade-sales");
    const salesNumber = document.createElement("span");
    salesNumber.className = "trade-sales-number";
    salesNumber.textContent = item.demand ? item.demand.toLocaleString(undefined, { maximumFractionDigits: 1 }) : "—";
    sales.append(salesNumber, stockSpeedBar(item), stockSpeed(item));
    results.append(row);
  }
  $("cross-more").hidden = picks.length <= crossLimit;
}

function renderCrafting() {
  const status = $("crafting-status");
  if (currentView === "crafting") $("refresh").lastChild.textContent = craftingState.house === "local" ? " Check local scan" : " Refresh crafting prices";
  const scan = craftingScan();
  let deals = [];
  let calculationError = "";
  try { deals = craftingDeals(); } catch (error) { calculationError = error.message; }
  if (recipeError || calculationError) {
    status.textContent = `Crafting data is unavailable: ${recipeError || calculationError}. Refresh the page to retry.`;
    status.className = "notice error";
  } else if (craftingState.house === "local" && !scan) {
    status.textContent = "No saved Horde Auctionator scan is connected on this PC. Run the local companion, scan the AH, and /reload.";
    status.className = "notice warning";
  } else if (!scan && crossError && ["alliance", "neutral"].includes(craftingState.house)) {
    status.textContent = `This house's prices are unavailable: ${crossError}. Refresh market to retry.`;
    status.className = "notice error";
  } else if (!scan || !recipeData) {
    status.textContent = !recipeData ? "Loading WoW Forever recipes…" : `Showing the full recipe catalog. Waiting for ${CRAFTING_HOUSES[craftingState.house]} auction prices…`;
    status.className = "notice";
  } else {
    const scanDate = new Date(Number(scan.ts) * 1000);
    status.textContent = `${CRAFTING_HOUSES[craftingState.house]} · ${craftingState.house === "local" ? "saved Auctionator observations" : `online snapshot ${scanDate.toLocaleString()}`} · ${deals.length.toLocaleString()} recipes in the catalog. Missing listings and losses remain visible. Check material stack prices in game before crafting.`;
    status.className = "notice";
  }
  for (const button of $("crafting-houses").querySelectorAll("button")) {
    const active = button.dataset.craftHouse === craftingState.house;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  }
  for (const button of $("crafting-professions").querySelectorAll("button")) {
    const active = button.dataset.craftProfession === craftingState.profession;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  }
  for (const button of $("crafting-ranks").querySelectorAll("button")) {
    const active = button.dataset.craftSort === craftingState.sort;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  }
  for (const button of $("crafting-rates").querySelectorAll("button")) {
    const active = Number(button.dataset.craftRate) === Number(craftingState.minSaleRate);
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  }
  for (const button of document.querySelectorAll(".crafting-table thead button[data-craft-heading]")) {
    const active = button.dataset.craftHeading === craftingState.sort;
    button.classList.toggle("active", active);
    button.closest("th").setAttribute("aria-sort", active ? craftingState.direction === "asc" ? "ascending" : "descending" : "none");
    button.querySelector(".sort-arrow").textContent = active ? craftingState.direction === "asc" ? "↑" : "↓" : "↕";
  }
  const matches = filterCraftingDeals(deals, craftingState);
  $("crafting-count").textContent = `${matches.length.toLocaleString()} of ${deals.length.toLocaleString()} recipes · ${deals.filter(item => item.profit !== null).length.toLocaleString()} priced · ${deals.filter(item => item.profit > 0).length.toLocaleString()} profitable`;
  const body = $("crafting-results");
  body.replaceChildren();
  if (!matches.length) {
    const row = document.createElement("tr");
    cell(row, !recipeData ? "Waiting for the recipe catalog." : "No recipes match these filters. Clear filters to browse the full catalog.", "loading-cell").colSpan = 6;
    body.append(row);
  }
  for (const item of matches.slice(0, craftingLimit)) {
    const row = document.createElement("tr");
    const open = () => openCraftingItem(item);
    clickableRow(row, open);
    const named = itemCell(item, open, null, false);
    named.querySelector(".item-meta").textContent = `${item.recipeName !== item.name ? `${item.recipeName} · ` : ""}${CRAFTING_PROFESSIONS[item.profession] || item.profession} · ${item.skill === null ? "Skill unknown" : `Skill ${item.skill}`} · ${item.yieldQty} made${item.cooldownHours ? ` · ${cooldownText(item.cooldownHours)}` : ""}`;
    cell(row, named);
    const sourceCell = cell(row, item.taughtBy.length ? "Recipe item" : "Trainer / spell", "craft-source");
    if (item.taughtBy.length) {
      const sourceName = itemCatalog?.items?.find(entry => entry[0] === item.taughtBy[0])?.[1];
      if (sourceName) sourceCell.append(detailNode("span", "item-meta", sourceName));
    }
    const materialCell = cell(row, item.cost === null ? "Price unavailable" : money(item.cost), "num");
    const materialNote = document.createElement("span");
    materialNote.className = "item-meta";
    materialNote.textContent = item.cost === null ? `${item.materials.filter(material => material.subtotal === null).length || item.materials.length} material prices missing` : `${item.materials.length} ${item.materials.length === 1 ? "reagent" : "reagents"} / craft`;
    materialCell.append(materialNote);
    cell(row, item.floor === null ? "No AH listing" : money(item.floor), "num");
    const profitCell = cell(row, item.profit === null ? "Not priced" : money(Math.abs(item.profit), item.profit < 0 ? "−" : "+"), `num profit${item.profit < 0 ? " loss" : item.profit === null ? " unavailable" : ""}`);
    const roi = document.createElement("span");
    roi.className = "item-meta";
    roi.textContent = item.roi === null ? "Need output + materials" : `${roiPercent(item.roi)} return`;
    profitCell.append(roi);
    const demandCell = cell(row, item.demand === null ? "Unknown" : item.demand.toLocaleString(undefined, { maximumFractionDigits: 1 }), "num trade-sales");
    if (item.demand !== null) demandCell.append(stockSpeedBar(item), stockSpeed(item));
    const rate = document.createElement("span");
    rate.className = "item-meta";
    rate.textContent = item.saleRate === null ? "Sale rate unavailable" : `${Math.round(item.saleRate * 100)}% regional sale rate`;
    demandCell.append(rate);
    body.append(row);
  }
  $("crafting-more").hidden = matches.length <= craftingLimit;
}

function renderGoal() {
  const amount = $("goal-amount").value;
  const budget = $("goal-budget").value;
  const objective = $("goal-name").value.trim() || "your objective";
  const plan = planGoldGoal(allItems, { targetGold: amount, budgetGold: budget });
  $("goal-target").replaceChildren(money(plan.target));
  const firstWave = plan.waves[0];
  const immediateProfit = firstWave?.profit || 0;
  $("goal-spend-label").textContent = "BUY NOW · VENDOR SPEND";
  $("goal-spend").replaceChildren(money(firstWave?.spent || 0));
  $("goal-profit-label").textContent = "BUY NOW · IF SOLD";
  $("goal-profit").replaceChildren(money(immediateProfit));
  $("goal-gap-label").textContent = "AFTER FIRST WAVE";
  $("goal-gap").replaceChildren(money(Math.max(0, plan.target - immediateProfit)));
  const units = plan.rows.reduce((total, row) => total + row.quantity, 0);
  const staged = plan.waves.length > 1;
  $("goal-list-label").textContent = staged ? "STAGED BUY PLAN" : plan.reached ? "BUY LIST" : "CURRENT LIST";
  $("goal-count").textContent = staged ? `${plan.waves.length} waves · ${units} total units` : `${plan.rows.length} ${plan.rows.length === 1 ? "item" : "items"} · ${units} ${units === 1 ? "unit" : "units"}`;
  $("goal-guide").textContent = staged ? "Buy wave 1 now. Restock later waves only after earlier copies sell." : "Post one copy of each item; hold the others until a sale.";
  const status = $("goal-status");
  status.classList.toggle("success", immediateProfit >= plan.target && plan.target > 0);
  if (!plan.target) status.textContent = "Enter the extra gold you need to build a buy list.";
  else if (!plan.candidateCount && budget !== "") status.textContent = "No vetted vendor item qualifies within this spending limit and scan. Increase the budget or check a new scan.";
  else if (!plan.candidateCount) status.textContent = "No vetted Horde vendor items qualify in this scan. Try the online source or check again after a new scan.";
  else if (staged && plan.reached) status.replaceChildren(
    document.createTextNode(`Only ${plan.candidateCount} vetted items pass the stock-speed check. The buy-now batch projects `),
    money(immediateProfit),
    document.createTextNode(` if every copy sells. This does not meet the goal now; ${plan.waves.length} waves at unchanged prices would be needed. Later restocks are hypothetical.`)
  );
  else if (staged) status.textContent = `The staged scenario still falls short after ${plan.waves.length} waves. Buy wave 1 only if current prices and stock check out in game.`;
  else if (plan.reached) status.textContent = `This ${plan.rows.length}-item list covers ${objective} in projected profit if all ${units} ${units === 1 ? "unit sells" : "units sell"}. Post one copy of each item at a time.`;
  else if (budget !== "") status.textContent = `This list fits your spending limit but falls short of ${objective}. The remaining profit target is shown below.`;
  else status.replaceChildren(
    document.createTextNode(`At current prices, the three-copy cap projects at most `),
    money(plan.profit),
    document.createTextNode(` from this ${plan.rows.length}-item list. ${objective} still needs `),
    money(plan.shortfall),
    document.createTextNode(` more; check a new scan before buying.`)
  );
  const body = $("goal-results");
  body.replaceChildren();
  if (!plan.rows.length) {
    const row = document.createElement("tr");
    cell(row, plan.target ? "No vetted Horde vendor items with usable prices and demand were found." : "Enter a gold goal above zero to see a buy list.", "loading-cell").colSpan = 7;
    body.append(row);
    return;
  }
  let currentWave = 0;
  for (const { item, route, quantity, spend, profit, wave } of plan.rows) {
    if (staged && wave !== currentWave) {
      currentWave = wave;
      const heading = document.createElement("tr");
      heading.className = "goal-wave-row";
      const label = cell(heading, wave === 1 ? `WAVE ${wave} · BUY NOW` : `WAVE ${wave} · RESTOCK AFTER EARLIER SALES`);
      label.colSpan = 7;
      body.append(heading);
    }
    const row = document.createElement("tr");
    const open = () => openItem(item, true);
    clickableRow(row, open);
    const itemWrap = itemCell(item, open, route);
    cell(row, itemWrap);
    cell(row, `×${quantity}`, "num goal-quantity");
    const costCell = cell(row, money(spend), "num");
    const unitCost = document.createElement("span");
    unitCost.className = "item-meta";
    unitCost.textContent = `${quantity} × vendor price`;
    costCell.append(unitCost);
    cell(row, money(item.floor), "num");
    cell(row, money(profit), "num goal-profit");
    const sales = cell(row, "", "num trade-sales");
    const salesNumber = document.createElement("span");
    salesNumber.className = "trade-sales-number";
    salesNumber.textContent = item.demand.toLocaleString(undefined, { maximumFractionDigits: 1 });
    sales.append(salesNumber, stockSpeedBar(item), stockSpeed(item));
    const button = document.createElement("button");
    button.className = "trade-action";
    button.type = "button";
    button.textContent = "Verify ↗";
    button.setAttribute("aria-label", `Verify vendor and auction price for ${item.name}`);
    button.addEventListener("click", () => openItem(item, true));
    cell(row, button);
    body.append(row);
  }
}

function selectView(view) {
  const wasCross = currentView === "cross";
  const wasLookup = currentView === "lookup";
  const wasCrafting = currentView === "crafting";
  currentView = view;
  const trade = view === "trade";
  const reverse = view === "reverse";
  const cross = view === "cross";
  const goal = view === "goal";
  const lookup = view === "lookup";
  const crafting = view === "crafting";
  $("opportunities-view").hidden = trade || reverse || cross || goal || lookup || crafting;
  $("item-lookup").hidden = !lookup;
  $("trade-view").hidden = !trade;
  $("reverse-flips").hidden = !reverse;
  $("cross-house").hidden = !cross;
  $("crafting").hidden = !crafting;
  $("gold-goal").hidden = !goal;
  document.querySelector(".source-panel").hidden = cross || lookup || crafting;
  $("notice").hidden = cross || lookup || crafting;
  $("view-eyebrow").textContent = crafting ? "THE CRAFTING DESK" : lookup ? "THE FULL MARKET" : cross ? "THREE-HOUSE PRICES" : reverse ? "THE REVERSE FLIP" : goal ? "THE PLAN" : trade ? "THE SHORTLIST" : "THE WATCHLIST";
  $("view-title").textContent = crafting ? "Crafting profits" : lookup ? "Item lookup" : cross ? "Cross-house" : reverse ? "AH to vendor" : goal ? "Gold goal" : trade ? "Trade now" : "Vendor opportunities";
  $("view-description").textContent = crafting ? "Browse every recipe across eight crafting professions. Compare materials, output prices, and selling signals, including crafts with losses or missing listings." : lookup ? "Find any item in the game catalog, then compare its available EU PvP auction prices." : cross ? "Compare Alliance, Horde, and Blackwater on EU PvP." : reverse ? "Find AH buyouts below the amount a vendor pays you." : goal ? "Build a restrained buy list toward the gold you need." : trade ? "The busiest profitable vendor flips in your selected AH price source." : "Match vendor purchase prices against your selected Horde price source.";
  $("export").hidden = trade || reverse || cross || goal || lookup || crafting;
  for (const link of document.querySelectorAll(".rail-link, .sidebar-link")) {
    const active = link.getAttribute("href") === (crafting ? "#crafting" : lookup ? "#item-lookup" : cross ? "#cross-house" : reverse ? "#reverse-flips" : goal ? "#gold-goal" : trade ? "#trade-now" : "#opportunities");
    link.classList.toggle("active", active);
    if (active) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  if (cross) { renderCross(); loadCrossHouse(); }
  else if (lookup) { renderLookup(); loadCrossHouse(); }
  else if (crafting) {
    renderCrafting();
    loadRecipes();
    if (craftingState.house === "alliance" || craftingState.house === "neutral") loadCrossHouse();
    if (craftingState.house === "local") pollLocal();
  }
  else if (wasCross || wasLookup || wasCrafting) showSource();
  updateMetrics();
}

function goToLookup(query = "") {
  lookupState.query = String(query).trim();
  $("lookup-search").value = lookupState.query;
  $("global-lookup-search").value = lookupState.query;
  lookupLimit = 50;
  history.replaceState(null, "", "#item-lookup");
  selectView("lookup");
  $("trade-now").scrollIntoView({ block: "start" });
  $("lookup-search").focus({ preventScroll: true });
}

function detailNode(tag, className = "", text = undefined) {
  const element = document.createElement(tag);
  element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function detailValue(container, value) {
  if (value instanceof Node) container.append(value);
  else container.textContent = value;
}

function detailHeader(item, kind, subtitle, showVendor = true) {
  const header = detailNode("header", "detail-header");
  header.classList.add(...(rarityClass(item) ? [rarityClass(item)] : []));
  const copy = detailNode("div", "detail-header-copy");
  copy.append(
    detailNode("span", "detail-kicker", kind),
    detailNode("h2", "", item.name),
    detailNode("p", "", `${item.category === "crafted" && !item.productId ? `Spell #${item.spell || item.id}` : `Item #${item.id}`} · ${subtitle}`)
  );
  copy.querySelector("h2").id = "detail-title";
  const vendor = showVendor ? vendorInfo(item) : null;
  if (vendor) copy.append(vendor);
  header.append(icon(item), copy);
  return header;
}

function detailLead(label, value, context, tone = "") {
  const lead = detailNode("section", `detail-lead ${tone}`.trim());
  lead.setAttribute("aria-label", label);
  const main = detailNode("div", "detail-lead-main");
  const amount = detailNode("strong", "detail-lead-value");
  detailValue(amount, value);
  main.append(detailNode("span", "detail-lead-label", label), amount);
  lead.append(main, detailNode("p", "detail-lead-context", context));
  return lead;
}

function detailFlow(steps) {
  const section = detailNode("section", "detail-section");
  section.append(detailNode("h3", "detail-section-title", "THE TRADE"));
  const grid = detailNode("div", "detail-flow");
  for (const [index, step] of steps.entries()) {
    const card = detailNode("div", `detail-flow-step${index === steps.length - 1 ? " final" : ""}${step.tone ? ` ${step.tone}` : ""}`);
    const amount = detailNode("strong", "detail-flow-value");
    detailValue(amount, step.value);
    card.append(detailNode("span", "detail-flow-label", step.label), amount);
    if (step.note) card.append(detailNode("small", "", step.note));
    grid.append(card);
  }
  section.append(grid);
  return section;
}

function detailFacts(facts, title = "MARKET SIGNALS") {
  const section = detailNode("section", "detail-section");
  section.append(detailNode("h3", "detail-section-title", title));
  const grid = detailNode("div", "detail-facts");
  for (const fact of facts) {
    const card = detailNode("div", "detail-fact");
    const value = detailNode("strong", "detail-fact-value");
    detailValue(value, fact.value);
    card.append(detailNode("span", "detail-fact-label", fact.label), value);
    if (fact.note) card.append(detailNode("small", "", fact.note));
    if (fact.bar) card.append(fact.bar);
    grid.append(card);
  }
  section.append(grid);
  return section;
}

function detailAction(title, steps) {
  const section = detailNode("section", "detail-action");
  section.append(detailNode("h3", "", title));
  const list = detailNode("ul");
  for (const step of steps) list.append(detailNode("li", "", step));
  section.append(list);
  return section;
}

function detailMethod(text) {
  const details = detailNode("details", "detail-method");
  details.append(detailNode("summary", "", "How these numbers are estimated"), detailNode("p", "", text));
  return details;
}

function detailLinks(links) {
  const nav = detailNode("nav", "detail-links");
  nav.setAttribute("aria-label", "Item links");
  for (const [index, [label, href]] of links.entries()) {
    const link = detailNode("a", index === 0 ? "primary" : "", `${label} ↗`);
    link.href = href;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    nav.append(link);
  }
  return nav;
}

function showDetail(...sections) {
  const dialog = $("item-dialog");
  $("dialog-content").replaceChildren(...sections);
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
}

function openItem(item, tradeAction = false) {
  const vendor = vendorWaypoint(item, vendors);
  const hasListing = item.listed !== false && item.profit !== null;
  const hasProfit = hasListing && item.profit > 0;
  const result = !hasListing ? "No listing" : money(Math.abs(item.profit), item.profit < 0 ? "−" : "+");
  const returnText = item.roi === null ? "No auction price to compare" : `${Math.round(item.roi * 100).toLocaleString()}% return on vendor cost`;
  const signals = [
    { label: "EST. SALES / DAY", value: item.demand ? item.demand.toLocaleString(undefined, { maximumFractionDigits: 1 }) : "Unavailable", note: "TSM regional average house" },
    { label: "STOCK SPEED", value: item.stockDays === null ? "Unavailable" : speedLabel(item.stockDays), note: item.stockDays === null ? "No usable stock estimate" : `${stockDaysText(item.stockDays)} days of listed stock`, bar: stockSpeedBar(item) },
    { label: item.source === "local" ? "MAX UNITS SEEN" : "UNITS LISTED", value: (item.qty ?? 0).toLocaleString(), note: item.source === "local" ? "Highest seen on scan day" : "Online snapshot" },
    { label: "MARKET VALUE", value: item.market ? money(item.market) : "Unavailable", note: item.source === "local" ? "Online reference value" : "Online snapshot" }
  ];
  const action = hasProfit
    ? ["Confirm the vendor is accessible and has stock at this price.", "Check the live Horde AH floor, stack size, and deposit.", "Start with one copy and wait for sales before restocking."]
    : ["Check the live Horde AH price before buying.", "Wait for a positive margin after the 5% auction cut."];
  const method = `Vendor catalog cost is matched to the ${item.source === "local" ? "last Auctionator minimum observed on the scan day" : "hourly online auction snapshot"}. The catalog records ${item.vendorCount ?? "an unknown number of"} vendor sources. Stock speed divides ${item.stockSource === "local-peak" ? "the highest quantity Auctionator saw that day" : "online listed units"} by TSM regional estimated daily sales. It is a proxy, not a measured sale time. Deposits, vendor access, unsold listings, and price changes can reduce or erase the margin.`;
  showDetail(
    detailHeader(item, tradeAction ? "TRADE NOW · VENDOR TO AH" : "VENDOR TO AUCTION HOUSE", `EU PvP Horde · ${item.source === "local" ? "Saved Auctionator scan" : "Online AH snapshot"}`),
    detailLead(hasProfit ? "NET PROFIT / ITEM" : "CURRENT MARGIN / ITEM", result, `${returnText} · 5% auction cut included`, hasProfit ? "positive" : "caution"),
    detailFlow([
      { label: "BUY FROM VENDOR", value: money(item.cost), note: "Catalog price per unit" },
      { label: "SELL ON HORDE AH", value: hasListing ? money(item.floor) : "No listing", note: "Lowest observed buyout" },
      { label: "RECEIVE AFTER 5% CUT", value: hasListing ? money(item.cost + item.profit) : "Unavailable", note: "Before deposit or unsold listings", tone: hasProfit ? "" : "caution" }
    ]),
    detailFacts(signals),
    detailAction(hasProfit ? "BEFORE YOU BUY" : "WAIT FOR A BETTER PRICE", action),
    detailMethod(method),
    detailLinks([
      ["Check AH prices", `https://umbralmarket.com/forever/item/${item.id}`],
      ["View on Wowhead", `https://www.wowhead.com/forever/item=${item.id}`],
      ...(vendor ? [[`Vendor: ${vendor.name || `NPC #${vendor.npc}`}`, `https://www.wowhead.com/forever/npc=${vendor.npc}`]] : [])
    ])
  );
}

function openReverseItem(item) {
  const method = `${item.source === "local" ? "Auctionator recorded this minimum earlier on the scan day; it is not a live listing." : "The API price is an hourly snapshot, not a live order."} The floor is a per-unit price and does not reveal the cheapest listing's full stack or remaining quantity. Verify the total buyout and the vendor's actual sellback value before buying. Sellback data comes from the WoW Forever client item data.`;
  showDetail(
    detailHeader(item, "AH TO VENDOR · DIRECT SELLBACK", `EU PvP Horde · ${item.source === "local" ? "Saved Auctionator scan" : "Online AH snapshot"}`),
    detailLead("NET PROFIT / ITEM", money(item.profit, "+"), `${roiPercent(item.roi)} return on AH cost · no auction cut`, "positive"),
    detailFlow([
      { label: "BUY ON HORDE AH", value: money(item.ah), note: "Observed per-unit floor" },
      { label: "SELL TO VENDOR", value: money(item.sell), note: "Verified client sellback" },
      { label: "KEEP PER UNIT", value: money(item.profit, "+"), note: "No AH resale fee" }
    ]),
    detailFacts([
      { label: item.source === "local" ? "MAX UNITS SEEN" : "UNITS LISTED", value: (item.qty ?? 0).toLocaleString(), note: item.source === "local" ? "Highest seen on scan day" : "Online snapshot" },
      { label: "RETURN ON BUYOUT", value: roiPercent(item.roi), note: "Profit divided by AH cost" }
    ], "QUICK CHECK"),
    detailAction("VERIFY BEFORE BUYING", ["Open the exact AH listing and confirm its total stack buyout.", "Check the in-game vendor sell value before buying the item."]),
    detailMethod(method),
    detailLinks([
      ["Check AH prices", `https://umbralmarket.com/forever/item/${item.id}`],
      ["View on Wowhead", `https://www.wowhead.com/forever/item=${item.id}`],
      ["Sellback data", "https://gblaku.github.io/wow-forever-kb/"]
    ])
  );
}

function openCrossItem(item) {
  const route = `${CROSS_HOUSES[item.buyHouse]} → ${CROSS_HOUSES[item.sellHouse]}`;
  const method = "All three prices are hourly snapshots of the cheapest per-unit listing. A listing may contain only one unit. The destination house cut is included; deposit, travel, price changes, and unsold listings are not. Sales per day are a TSM regional estimate, not confirmed EU PvP sales. Verify house access and trade one unit at a time.";
  showDetail(
    detailHeader(item, "CROSS-HOUSE · THREE MARKET ROUTE", `EU PvP · ${route}`),
    detailLead("NET PROFIT / UNIT", money(item.profit, "+"), `${roiPercent(item.roi)} return · ${item.cutPercent}% selling house cut included`, "positive"),
    detailFlow([
      { label: `BUY · ${CROSS_HOUSES[item.buyHouse].toUpperCase()}`, value: money(item.buy), note: "Cheapest observed unit" },
      { label: `SELL · ${CROSS_HOUSES[item.sellHouse].toUpperCase()}`, value: money(item.prices[item.sellHouse]), note: "Observed floor before cut" },
      { label: "KEEP AFTER HOUSE CUT", value: money(item.profit, "+"), note: "Before deposit and travel" }
    ]),
    detailFacts(Object.entries(CROSS_HOUSES).map(([house, label]) => ({
      label: `${label.toUpperCase()} AH FLOOR`,
      value: item.prices[house] === null ? "No listing" : money(item.prices[house]),
      note: house === item.buyHouse ? "Buy here" : house === item.sellHouse ? "Sell here" : "Reference house"
    })), "ALL THREE HOUSES"),
    detailFacts([
      { label: "EST. SALES / DAY", value: item.demand ? item.demand.toLocaleString(undefined, { maximumFractionDigits: 1 }) : "Unavailable", note: "TSM regional average house" },
      { label: "DESTINATION STOCK", value: item.stockDays === null ? "Unavailable" : `${stockDaysText(item.stockDays)} days`, note: item.stockDays === null ? "No usable stock estimate" : `${(item.stockQty ?? 0).toLocaleString()} units · ${speedLabel(item.stockDays)}`, bar: stockSpeedBar(item) }
    ]),
    detailAction("BEFORE MOVING STOCK", ["Check the exact buy listing, destination floor, and deposit in game.", "Confirm character access to both houses and move one unit first."]),
    detailMethod(method),
    detailLinks([
      ["Three-house prices", `https://umbralmarket.com/forever/item/${item.id}`],
      ["Booty Bay Broker", "https://bootybaybroker.com/forever/arbitrage?region=eu&realm=camwow-eu4-realm-2-pvp"],
      ["View on Wowhead", `https://www.wowhead.com/forever/item=${item.id}`]
    ])
  );
}

function openCraftingItem(item) {
  const materials = detailNode("section", "detail-section");
  materials.append(detailNode("h3", "detail-section-title", "MATERIALS FOR ONE CRAFT"));
  const list = detailNode("div", "crafting-materials");
  for (const reagent of item.materials) {
    const line = detailNode("div", "crafting-material");
    const link = detailNode("a", "", `${reagent.quantity} × ${reagent.name} ↗`);
    link.href = `https://umbralmarket.com/forever/item/${reagent.id}`;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    line.append(link, reagent.subtotal === null ? detailNode("span", "item-meta", reagent.missingReason || "Price unavailable") : money(reagent.subtotal));
    list.append(line);
  }
  materials.append(list);
  const sources = detailNode("section", "detail-section");
  sources.append(detailNode("h3", "detail-section-title", "LEARN THE RECIPE"));
  if (!item.taughtBy.length) sources.append(detailNode("p", "crafting-source-note", "No recipe item is listed in the feed; check a profession trainer or the spell in game."));
  else for (const id of item.taughtBy) {
    const name = itemCatalog?.items?.find(row => row[0] === id)?.[1] || `Recipe item #${id}`;
    const line = detailNode("div", "crafting-recipe-source");
    const link = detailNode("a", "", `${name} ↗`);
    link.href = `https://umbralmarket.com/forever/item/${id}`;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    line.append(link);
    const vendor = vendorInfo({ id, name, category: "recipes" });
    if (vendor) line.append(vendor);
    sources.append(line);
  }
  const positive = item.profit > 0;
  const noPrice = item.profit === null;
  const priceOrMissing = value => value === null ? "Price unavailable" : money(value);
  showDetail(
    detailHeader(item, "PROFESSION CRAFT · AUCTION RESALE", `${item.recipeName !== item.name ? `${item.recipeName} · ` : ""}${CRAFTING_PROFESSIONS[item.profession] || item.profession} · ${CRAFTING_HOUSES[item.house]}`, false),
    detailLead("NET PROFIT / CRAFT", noPrice ? "Not priced" : money(Math.abs(item.profit), positive ? "+" : "−"), `${noPrice ? "Output or material listing missing" : `${roiPercent(item.roi)} return`} · ${item.yieldQty} output · ${item.cutPercent}% selling cut`, positive ? "positive" : "caution"),
    detailFlow([
      { label: "BUY ALL MATERIALS", value: priceOrMissing(item.cost), note: "Lowest listed per-unit prices" },
      { label: `SELL ${item.yieldQty} OUTPUT`, value: priceOrMissing(item.gross), note: `At ${CRAFTING_HOUSES[item.house]} floor` },
      { label: "RECEIVE AFTER CUT", value: priceOrMissing(item.net), note: "Before deposit or unsold listings" }
    ]),
    materials,
    detailFacts([
      { label: "EST. SALES / DAY", value: item.demand ? item.demand.toLocaleString(undefined, { maximumFractionDigits: 1 }) : "Unavailable", note: "Regional TSM average per item" },
      { label: "SALE RATE", value: item.saleRate === null ? "Unavailable" : `${Math.round(item.saleRate * 100)}%`, note: "Regional TSM estimate, not realm sales" },
      { label: "LISTED OUTPUT UNITS", value: item.stockQty === null ? "No listing" : item.stockQty.toLocaleString(), note: item.house === "local" ? "Highest seen on scan day" : "Selected AH snapshot" },
      { label: "STOCK SPEED", value: item.stockDays === null ? "Unavailable" : speedLabel(item.stockDays), note: item.stockDays === null ? "No usable demand estimate" : `${stockDaysText(item.stockDays)} days of listed stock`, bar: stockSpeedBar(item) },
      { label: "DAILY POTENTIAL", value: item.dailyPotential ? money(item.dailyPotential) : "Unavailable", note: item.cooldownHours ? `One character · ${cooldownText(item.cooldownHours)} included` : "Capped at three crafts per day; check cooldowns" }
    ]),
    sources,
    detailAction("BEFORE YOU CRAFT", ["Confirm the entire reagent quantity is available at the assumed per-unit prices.", "Check recipe access, skill, cooldown, output stack size, and deposit in game.", "Start with one craft to avoid flooding a slow market."]),
    detailMethod("Material cost sums each required reagent at its lowest plain-item per-unit buyout. The feed reports total listed units, not how many are available at that floor. Revenue is output quantity times the product floor, less the selected house cut. Sales/day is a regional TSM estimate, stock speed is listed units divided by that estimate, and daily potential is capped at three crafts or a known cooldown per character. Other cooldowns, recipe acquisition, deposits, relisting, and unsold stock can reduce the result."),
    detailLinks([...(item.productId ? [["Check crafted item", `https://umbralmarket.com/forever/item/${item.productId}`], ["View on Wowhead", `https://www.wowhead.com/forever/item=${item.productId}`]] : []), ["View crafting market", "https://umbralmarket.com/forever/crafting?region=eu"]])
  );
}

function exportCSV() {
  const headers = ["item_id", "item", "category", "price_source", "source_saved_at", "vendor_cost_copper", "ah_floor_copper", "profit_after_cut_copper", "roi_percent", "estimated_sales_per_day_average_house", "theoretical_profit_copper_per_day", "units_listed_or_daily_max", "wowhead_url"];
  const safe = value => {
    let text = String(value ?? "");
    if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return `"${text.replaceAll('"', '""')}"`;
  };
  const lines = [headers.join(","), ...visibleItems.map(item => [item.id, item.name, item.category, item.source, new Date(activeScan.ts * 1000).toISOString(), item.cost, item.listed === false ? "" : item.floor, item.profit, item.roi === null ? "" : Math.round(item.roi * 100), item.demand, Math.round(item.potential), item.qty, `https://www.wowhead.com/forever/item=${item.id}`].map(safe).join(","))];
  const url = URL.createObjectURL(new Blob([lines.join("\r\n")], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = "forever-eu-pvp-horde-vendor-flips.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

$("refresh").addEventListener("click", () => {
  if (["cross", "lookup", "crafting"].includes(currentView)) crossFetchedAt = 0;
  if (currentView === "crafting" && craftingState.house === "local") return pollLocal();
  return ["cross", "lookup", "crafting"].includes(currentView) || source === "api" ? loadMarket() : pollLocal();
});
$("source-api").addEventListener("click", () => { sourceChosen = true; source = "api"; showSource(); if (!onlineScan) loadMarket(); });
$("source-local").addEventListener("click", () => { sourceChosen = true; source = "local"; showSource(); pollLocal(); });
$("export").addEventListener("click", exportCSV);
document.querySelector('.rail-link[href="#opportunities"]').addEventListener("click", () => selectView("opportunities"));
document.querySelector('.rail-link[href="#item-lookup"]').addEventListener("click", () => selectView("lookup"));
document.querySelector('.brand').addEventListener("click", () => selectView("opportunities"));
document.querySelector('.rail-link[href="#trade-now"]').addEventListener("click", () => selectView("trade"));
document.querySelector('.rail-link[href="#reverse-flips"]').addEventListener("click", () => selectView("reverse"));
document.querySelector('.rail-link[href="#cross-house"]').addEventListener("click", () => selectView("cross"));
document.querySelector('.rail-link[href="#crafting"]').addEventListener("click", () => selectView("crafting"));
document.querySelector('.rail-link[href="#gold-goal"]').addEventListener("click", () => selectView("goal"));
window.addEventListener("hashchange", () => { if (location.hash === "#item-lookup") selectView("lookup"); else if (location.hash === "#trade-now") selectView("trade"); else if (location.hash === "#reverse-flips") selectView("reverse"); else if (location.hash === "#cross-house") selectView("cross"); else if (location.hash === "#crafting") selectView("crafting"); else if (location.hash === "#gold-goal") selectView("goal"); else if (location.hash === "#opportunities") selectView("opportunities"); });
$("global-lookup-form").addEventListener("submit", event => { event.preventDefault(); goToLookup($("global-lookup-search").value); });
$("lookup-search").addEventListener("input", event => { lookupState.query = event.target.value; lookupLimit = 50; renderLookup(); });
$("lookup-sort").addEventListener("change", event => { lookupState.sort = event.target.value; lookupLimit = 50; renderLookup(); });
$("lookup-more").addEventListener("click", () => { lookupLimit += 50; renderLookup(); });
$("crafting-houses").addEventListener("click", event => {
  const button = event.target.closest("button[data-craft-house]");
  if (!button) return;
  craftingState.house = button.dataset.craftHouse;
  craftingLimit = 50;
  renderCrafting();
  updateMetrics();
  if (["alliance", "neutral"].includes(craftingState.house)) loadCrossHouse();
  if (craftingState.house === "local") pollLocal();
});
$("crafting-professions").addEventListener("click", event => {
  const button = event.target.closest("button[data-craft-profession]");
  if (!button) return;
  craftingState.profession = button.dataset.craftProfession;
  craftingLimit = 50;
  renderCrafting();
});
$("crafting-ranks").addEventListener("click", event => {
  const button = event.target.closest("button[data-craft-sort]");
  if (!button) return;
  craftingState.sort = button.dataset.craftSort;
  craftingState.direction = ["name", "stockDays"].includes(craftingState.sort) ? "asc" : "desc";
  craftingLimit = 50;
  renderCrafting();
});
$("crafting-rates").addEventListener("click", event => {
  const button = event.target.closest("button[data-craft-rate]");
  if (!button) return;
  craftingState.minSaleRate = Number(button.dataset.craftRate);
  craftingLimit = 50;
  renderCrafting();
});
document.querySelector(".crafting-table thead").addEventListener("click", event => {
  const button = event.target.closest("button[data-craft-heading]");
  if (!button) return;
  const key = button.dataset.craftHeading;
  craftingState.direction = craftingState.sort === key ? craftingState.direction === "asc" ? "desc" : "asc" : ["name", "cost", "stockDays"].includes(key) ? "asc" : "desc";
  craftingState.sort = key;
  craftingLimit = 50;
  renderCrafting();
});
for (const [id, key] of [["crafting-search", "query"], ["crafting-min-daily", "minDaily"], ["crafting-min-profit", "minProfit"], ["crafting-max-stock", "maxStockDays"], ["crafting-max-skill", "maxSkill"]]) {
  $(id).addEventListener("input", event => { craftingState[key] = event.target.value; craftingLimit = 50; renderCrafting(); });
}
$("crafting-source").addEventListener("change", event => { craftingState.source = event.target.value; craftingLimit = 50; renderCrafting(); });
$("crafting-reset").addEventListener("click", () => {
  Object.assign(craftingState, { profession: "all", query: "", minDaily: "", minSaleRate: 0, minProfit: "", maxStockDays: "", maxSkill: "", source: "all", sort: "name", direction: "asc" });
  for (const [id, value] of [["crafting-search", ""], ["crafting-min-daily", ""], ["crafting-min-profit", ""], ["crafting-max-stock", ""], ["crafting-max-skill", ""], ["crafting-source", "all"]]) $(id).value = value;
  craftingLimit = 50;
  renderCrafting();
});
$("crafting-more").addEventListener("click", () => { craftingLimit += 50; renderCrafting(); });
$("goal-form").addEventListener("submit", event => { event.preventDefault(); renderGoal(); });
for (const id of ["goal-name", "goal-amount", "goal-budget"]) $(id).addEventListener("input", renderGoal);
for (const [id, key] of [["trade-search", "query"], ["trade-min-sales", "minSales"], ["trade-min-profit", "minProfit"], ["trade-max-cost", "maxCost"], ["trade-max-stock-days", "maxStockDays"]]) {
  $(id).addEventListener("input", event => { tradeState[key] = event.target.value; tradeLimit = 25; renderTrade(); });
}
$("trade-categories").addEventListener("click", event => {
  const button = event.target.closest("button[data-trade-category]");
  if (!button) return;
  tradeState.category = button.dataset.tradeCategory;
  tradeLimit = 25;
  renderTrade();
});
$("trade-ranks").addEventListener("click", event => {
  const button = event.target.closest("button[data-trade-sort]");
  if (!button) return;
  tradeState.sort = button.dataset.tradeSort;
  tradeLimit = 25;
  renderTrade();
});
document.querySelector(".trade-table thead").addEventListener("click", event => {
  const button = event.target.closest("button[data-trade-heading]");
  if (!button) return;
  tradeState.sort = button.dataset.tradeHeading;
  tradeLimit = 25;
  renderTrade();
});
$("trade-reset").addEventListener("click", () => {
  Object.assign(tradeState, { query: "", category: "all", minSales: FAST_SALE_MIN_DAILY, minProfit: FAST_SALE_MIN_PROFIT / 10000, maxCost: "", maxStockDays: FAST_SALE_MAX_STOCK_DAYS, sort: "demand" });
  for (const [id, value] of [["trade-search", ""], ["trade-min-sales", String(FAST_SALE_MIN_DAILY)], ["trade-min-profit", String(FAST_SALE_MIN_PROFIT / 10000)], ["trade-max-cost", ""], ["trade-max-stock-days", String(FAST_SALE_MAX_STOCK_DAYS)]]) $(id).value = value;
  tradeLimit = 25;
  renderTrade();
});
$("trade-more").addEventListener("click", () => { tradeLimit += 25; renderTrade(); });
for (const [id, key] of [["reverse-search", "query"], ["reverse-min-profit", "minProfit"], ["reverse-min-roi", "minRoi"], ["reverse-max-cost", "maxCost"]]) {
  $(id).addEventListener("input", event => { reverseState[key] = event.target.value; reverseLimit = 50; renderReverse(); });
}
$("reverse-categories").addEventListener("click", event => {
  const button = event.target.closest("button[data-reverse-category]");
  if (!button) return;
  reverseState.category = button.dataset.reverseCategory;
  reverseLimit = 50;
  renderReverse();
});
$("reverse-ranks").addEventListener("click", event => {
  const button = event.target.closest("button[data-reverse-sort]");
  if (!button) return;
  reverseState.sort = button.dataset.reverseSort;
  reverseState.direction = reverseState.sort === "ah" ? "asc" : "desc";
  reverseLimit = 50;
  renderReverse();
});
document.querySelector(".reverse-table thead").addEventListener("click", event => {
  const button = event.target.closest("button[data-reverse-heading]");
  if (!button) return;
  const key = button.dataset.reverseHeading;
  reverseState.direction = reverseState.sort === key ? reverseState.direction === "asc" ? "desc" : "asc" : ["name", "ah"].includes(key) ? "asc" : "desc";
  reverseState.sort = key;
  reverseLimit = 50;
  renderReverse();
});
$("reverse-reset").addEventListener("click", () => {
  Object.assign(reverseState, { query: "", category: "all", minProfit: 1, minRoi: 0, maxCost: "", sort: "profit", direction: "desc" });
  for (const [id, value] of [["reverse-search", ""], ["reverse-min-profit", "1"], ["reverse-min-roi", "0"], ["reverse-max-cost", ""]]) $(id).value = value;
  reverseLimit = 50;
  renderReverse();
});
$("reverse-more").addEventListener("click", () => { reverseLimit += 50; renderReverse(); });
for (const [id, key] of [["cross-search", "query"], ["cross-min-profit", "minProfit"], ["cross-min-roi", "minRoi"], ["cross-min-daily", "minDaily"], ["cross-max-stock-days", "maxStockDays"]]) {
  $(id).addEventListener("input", event => { crossState[key] = event.target.value; crossLimit = 50; renderCross(); });
}
$("cross-routes").addEventListener("click", event => {
  const button = event.target.closest("button[data-cross-route]");
  if (!button) return;
  crossState.route = button.dataset.crossRoute;
  crossLimit = 50;
  renderCross();
});
$("cross-ranks").addEventListener("click", event => {
  const button = event.target.closest("button[data-cross-sort]");
  if (!button) return;
  crossState.sort = button.dataset.crossSort;
  crossState.direction = crossState.sort === "stockDays" ? "asc" : "desc";
  crossLimit = 50;
  renderCross();
});
document.querySelector(".cross-table thead").addEventListener("click", event => {
  const button = event.target.closest("button[data-cross-heading]");
  if (!button) return;
  const key = button.dataset.crossHeading;
  crossState.direction = crossState.sort === key
    ? crossState.direction === "asc" ? "desc" : "asc"
    : ["name", "route", "alliance", "horde", "neutral"].includes(key) ? "asc" : "desc";
  crossState.sort = key;
  crossLimit = 50;
  renderCross();
});
$("cross-reset").addEventListener("click", () => {
  Object.assign(crossState, { query: "", route: "horde", minProfit: 1, minRoi: 5, minDaily: 10, maxStockDays: 3, sort: "profit", direction: "desc" });
  for (const [id, value] of [["cross-search", ""], ["cross-min-profit", "1"], ["cross-min-roi", "5"], ["cross-min-daily", "10"], ["cross-max-stock-days", "3"]]) $(id).value = value;
  crossLimit = 50;
  renderCross();
});
$("cross-more").addEventListener("click", () => { crossLimit += 50; renderCross(); });
$("search").addEventListener("input", event => { state.query = event.target.value; displayLimit = 50; render(); });
$("min-profit").addEventListener("input", event => { state.minProfit = event.target.value; displayLimit = 50; render(); });
$("min-demand").addEventListener("input", event => { state.minDemand = event.target.value; displayLimit = 50; render(); });
$("min-roi").addEventListener("input", event => { state.minRoi = event.target.value; displayLimit = 50; render(); });
$("max-cost").addEventListener("input", event => { state.maxCost = event.target.value; displayLimit = 50; render(); });
$("max-listings").addEventListener("input", event => { state.maxListings = event.target.value; displayLimit = 50; render(); });
$("max-stock-days").addEventListener("input", event => { state.maxStockDays = event.target.value; displayLimit = 50; render(); });
$("sort").addEventListener("change", event => { state.sort = event.target.value; state.direction = ["name", "cost", "qty", "stockDays"].includes(state.sort) ? "asc" : "desc"; render(); });
document.querySelector(".table-wrap thead").addEventListener("click", event => {
  const button = event.target.closest("button[data-sort]");
  if (!button) return;
  const key = button.dataset.sort;
  state.direction = state.sort === key ? state.direction === "desc" ? "asc" : "desc" : ["name", "cost"].includes(key) ? "asc" : "desc";
  state.sort = key;
  $("sort").value = key;
  displayLimit = 50;
  render();
});
$("clear-filters").addEventListener("click", () => {
  Object.assign(state, { query: "", minProfit: 0, minDemand: state.category === "firstaid" || state.category === "manuals" ? 0 : 1, minRoi: 0, maxCost: "", maxListings: "", maxStockDays: "", sort: "potential", direction: "desc" });
  for (const [id, value] of [["search", ""], ["min-profit", "0"], ["min-demand", String(state.minDemand)], ["min-roi", "0"], ["max-cost", ""], ["max-listings", ""], ["max-stock-days", ""], ["sort", "potential"]]) $(id).value = value;
  displayLimit = 50;
  render();
});
$("categories").addEventListener("click", event => {
  const button = event.target.closest("button[data-category]");
  if (!button) return;
  state.category = button.dataset.category;
  if ((state.category === "firstaid" || state.category === "manuals") && Number(state.minDemand) === 1) {
    state.minDemand = 0;
    $("min-demand").value = "0";
  }
  for (const tab of $("categories").querySelectorAll("button")) tab.classList.toggle("active", tab === button);
  displayLimit = 50;
  render();
});
$("more").addEventListener("click", () => { displayLimit += 50; render(); });
$("dialog-close").addEventListener("click", () => $("item-dialog").close());
$("item-dialog").addEventListener("click", event => { if (event.target === $("item-dialog")) $("item-dialog").close(); });
loadMarket();
if (runningLocally) pollLocal();
else {
  $("source-local").textContent = "Connect Auctionator scan";
  $("import-panel").querySelector("p").textContent = "Run the local companion on this PC to use your saved Auctionator prices. Set WOW_LEDGER_ORIGIN to this site's exact https:// address, run npm start, then click Connect Auctionator scan. The browser may ask for local network access. The scan stays on this PC.";
}
setInterval(() => { if (runningLocally || source === "local") pollLocal(); }, 10000);
document.addEventListener("visibilitychange", () => { if (!document.hidden && (runningLocally || source === "local")) pollLocal(); });
const marketRefreshDue = () => lastMarketAttemptAt && Date.now() - lastMarketAttemptAt >= (marketLoadFailed ? 5 : 60) * 60 * 1000;
setInterval(() => { if (!document.hidden && marketRefreshDue()) loadMarket(); }, 60000);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && marketRefreshDue()) loadMarket();
});
if (location.hash === "#item-lookup") selectView("lookup");
else if (location.hash === "#trade-now") selectView("trade");
else if (location.hash === "#reverse-flips") selectView("reverse");
else if (location.hash === "#cross-house") selectView("cross");
else if (location.hash === "#crafting") selectView("crafting");
else if (location.hash === "#gold-goal") selectView("goal");
