import { buildOpportunities, buildFirstAidBooks, buildReverseOpportunities, filterAndSort, filterReverseOpportunities, tradePicks, planGoldGoal, moneyParts, speedLabel, stockSpeedFill, FAST_SALE_MIN_DAILY, FAST_SALE_MIN_PROFIT, FAST_SALE_MAX_STOCK_DAYS } from "./core.js";
import { auctionatorToScan } from "./auctionator.js";
import { buildCrossHouseDeals, filterCrossHouseDeals, CROSS_HOUSES } from "./cross-house.js";

const API = "https://umbralmarket.com/api/forever/v1";
const LOCAL_COMPANION_URL = "http://127.0.0.1:4173/api/local-scan";
const runningLocally = location.hostname === "127.0.0.1" || location.hostname === "localhost";
const $ = id => document.getElementById(id);
const state = { query: "", category: "all", minProfit: 0, minDemand: 1, minRoi: 0, maxCost: "", maxListings: "", maxStockDays: "", sort: "potential", direction: "desc" };
const tradeState = { query: "", category: "all", minSales: FAST_SALE_MIN_DAILY, minProfit: FAST_SALE_MIN_PROFIT / 10000, maxCost: "", maxStockDays: FAST_SALE_MAX_STOCK_DAYS, sort: "demand" };
const reverseState = { query: "", category: "all", minProfit: 1, minRoi: 0, maxCost: "", sort: "profit", direction: "desc" };
const crossState = { query: "", route: "horde", minProfit: 1, minRoi: 5, minDaily: 10, maxStockDays: 3, sort: "profit", direction: "desc" };
let tradeLimit = 25;
let reverseLimit = 50;
let crossLimit = 50;
let allItems = [];
let allReverseItems = [];
let crossDeals = [];
let crossScans = null;
let crossLoading = false;
let crossError = "";
let crossFetchedAt = 0;
let lastMarketAttemptAt = 0;
let marketLoadFailed = false;
let pvpSet = null;
let firstAidItems = [];
let visibleItems = [];
let displayLimit = 50;
let loading = false;
let vendors = null;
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
    if (crossScans && crossScans.horde.ts !== scan.ts) { crossScans = null; crossDeals = []; }
    onlineScan = scan;
    marketLoadFailed = false;
    showSource();
    if (currentView === "cross") loadCrossHouse();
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
  if (crossScans && crossScans.horde.ts === onlineScan.ts && Date.now() - crossFetchedAt < 55 * 60 * 1000) {
    renderCross();
    return;
  }
  crossLoading = true;
  crossError = "";
  renderCross();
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
    crossScans = { alliance, horde, neutral };
    crossDeals = buildCrossHouseDeals(crossScans);
    crossFetchedAt = Date.now();
  } catch (error) {
    crossScans = null;
    crossDeals = [];
    crossError = error.message;
  } finally {
    crossLoading = false;
    renderCross();
    updateMetrics();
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

function icon(item) {
  const el = document.createElement("span");
  el.className = "item-icon";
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

function itemCell(item) {
  const outer = document.createElement("div");
  outer.className = "item-cell";
  const words = document.createElement("span");
  const name = document.createElement("span");
  name.className = "item-name";
  name.textContent = item.name;
  const meta = document.createElement("span");
  meta.className = "item-meta";
  meta.textContent = `#${item.id} · ${item.category === "supplies" ? "Other supplies" : item.category[0].toUpperCase() + item.category.slice(1)}`;
  words.append(name, meta);
  outer.append(icon(item), words);
  return outer;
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
  const body = $("results");
  body.replaceChildren();
  if (!subset.length) {
    const row = document.createElement("tr");
    cell(row, "No items match these filters. Clear filters or choose another category.", "loading-cell").colSpan = 7;
    body.append(row);
  }
  for (const item of subset) {
    const row = document.createElement("tr");
    cell(row, itemCell(item));
    cell(row, money(item.cost), "num");
    cell(row, item.listed === false ? "No listing" : money(item.floor), "num");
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
    const details = document.createElement("button");
    details.type = "button";
    details.className = "details-button";
    details.textContent = "Details";
    details.setAttribute("aria-label", `Details for ${item.name}`);
    details.addEventListener("click", () => openItem(item));
    cell(row, details);
    body.append(row);
  }
  $("showing").textContent = `Showing ${subset.length.toLocaleString()} of ${visibleItems.length.toLocaleString()} items`;
  $("more").hidden = subset.length >= visibleItems.length;
  renderTrade();
  renderReverse();
  renderCross();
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
    const itemWrap = document.createElement("div");
    itemWrap.className = "trade-item";
    const rank = document.createElement("span");
    rank.className = "trade-rank";
    rank.textContent = String(index + 1).padStart(2, "0");
    itemWrap.append(rank, itemCell(item));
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
    const itemWrap = document.createElement("div");
    itemWrap.className = "trade-item";
    const rank = document.createElement("span");
    rank.className = "trade-rank";
    rank.textContent = String(index + 1).padStart(2, "0");
    itemWrap.append(rank, itemCell(item));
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
    cell(row, !crossScans ? "Waiting for all three online auction houses." : "No cross-house routes match these filters. Lower the thresholds or try another direction.", "loading-cell").colSpan = 7;
    results.append(row);
  }
  for (const [index, item] of picks.slice(0, crossLimit).entries()) {
    const row = document.createElement("tr");
    const itemWrap = document.createElement("div");
    itemWrap.className = "trade-item";
    const rank = document.createElement("span");
    rank.className = "trade-rank";
    rank.textContent = String(index + 1).padStart(2, "0");
    itemWrap.append(rank, itemCell(item));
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
    const button = document.createElement("button");
    button.className = "trade-action";
    button.type = "button";
    button.textContent = "Details ↗";
    button.setAttribute("aria-label", `Cross-house details for ${item.name}, ${CROSS_HOUSES[item.buyHouse]} to ${CROSS_HOUSES[item.sellHouse]}`);
    button.addEventListener("click", () => openCrossItem(item));
    cell(row, button);
    results.append(row);
  }
  $("cross-more").hidden = picks.length <= crossLimit;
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
    const itemWrap = itemCell(item);
    const vendorLink = document.createElement("a");
    vendorLink.className = "goal-vendor";
    vendorLink.href = `https://www.wowhead.com/forever/npc=${route.npc}`;
    vendorLink.target = "_blank";
    vendorLink.rel = "noopener noreferrer";
    vendorLink.textContent = `${route.name} · ${route.zone} ↗`;
    itemWrap.lastChild.append(vendorLink);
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
  currentView = view;
  const trade = view === "trade";
  const reverse = view === "reverse";
  const cross = view === "cross";
  const goal = view === "goal";
  $("opportunities-view").hidden = trade || reverse || cross || goal;
  $("trade-view").hidden = !trade;
  $("reverse-flips").hidden = !reverse;
  $("cross-house").hidden = !cross;
  $("gold-goal").hidden = !goal;
  document.querySelector(".source-panel").hidden = cross;
  $("notice").hidden = cross;
  $("view-opportunities").classList.toggle("active", !trade && !reverse && !cross && !goal);
  $("view-trade").classList.toggle("active", trade);
  $("view-reverse").classList.toggle("active", reverse);
  $("view-cross").classList.toggle("active", cross);
  $("view-goal").classList.toggle("active", goal);
  $("view-opportunities").setAttribute("aria-selected", String(!trade && !reverse && !cross && !goal));
  $("view-trade").setAttribute("aria-selected", String(trade));
  $("view-reverse").setAttribute("aria-selected", String(reverse));
  $("view-cross").setAttribute("aria-selected", String(cross));
  $("view-goal").setAttribute("aria-selected", String(goal));
  $("view-eyebrow").textContent = cross ? "THREE-HOUSE PRICES" : reverse ? "THE REVERSE FLIP" : goal ? "THE PLAN" : trade ? "THE SHORTLIST" : "THE WATCHLIST";
  $("view-title").textContent = cross ? "Cross-house" : reverse ? "AH to vendor" : goal ? "Gold goal" : trade ? "Trade now" : "Vendor opportunities";
  $("view-description").textContent = cross ? "Compare Alliance, Horde, and Blackwater on EU PvP." : reverse ? "Find AH buyouts below the amount a vendor pays you." : goal ? "Build a restrained buy list toward the gold you need." : trade ? "The busiest profitable vendor flips in your selected AH price source." : "Match vendor purchase prices against your selected Horde price source.";
  $("market-note").textContent = cross ? "Cross-house uses the online scans for all three houses. Profit is after the destination cut, before deposit and travel." : reverse ? "Reverse profits use vendor sellback minus AH buyout per unit. Check the full listing and stack before buying." : "Check stock and deposit in game before listing. Sales are a TSM regional average per auction house, not observed on this realm.";
  $("export").hidden = trade || reverse || cross || goal;
  for (const link of document.querySelectorAll(".rail-link")) link.classList.toggle("active", link.getAttribute("href") === (cross ? "#cross-house" : reverse ? "#reverse-flips" : goal ? "#gold-goal" : trade ? "#trade-now" : "#opportunities"));
  if (cross) { renderCross(); loadCrossHouse(); }
  else if (wasCross) showSource();
  updateMetrics();
}

function stat(label, value, green = false) {
  const div = document.createElement("div");
  div.className = `dialog-stat${green ? " green" : ""}`;
  const caption = document.createElement("span");
  caption.textContent = label;
  const strong = document.createElement("strong");
  if (value instanceof Node) strong.append(value);
  else strong.textContent = value;
  div.append(caption, strong);
  return div;
}

function openItem(item, tradeAction = false) {
  const content = $("dialog-content");
  content.replaceChildren();
  const top = document.createElement("div");
  top.className = "dialog-top";
  const title = document.createElement("div");
  const h2 = document.createElement("h2");
  h2.textContent = item.name;
  const subtitle = document.createElement("p");
  subtitle.textContent = `Item #${item.id} · EU PvP Horde`;
  title.append(h2, subtitle);
  top.append(icon(item), title);
  const stats = document.createElement("div");
  stats.className = "dialog-stats";
  stats.append(
    stat("Vendor catalog cost", money(item.cost)),
    stat("Lowest AH buyout", item.listed === false ? "No listing" : money(item.floor)),
    stat("Profit after 5% cut", item.profit === null ? "Unavailable" : money(Math.abs(item.profit), item.profit < 0 ? "−" : "+"), item.profit > 0),
    stat("TSM estimated sales / day · average house", item.demand ? item.demand.toLocaleString(undefined, { maximumFractionDigits: 1 }) : "Unavailable"),
    stat(item.source === "local" ? "Max units seen that day" : "Units currently listed", item.qty.toLocaleString()),
    stat("Est. days of stock · speed proxy", item.stockDays === null ? "Unavailable" : `${stockDaysText(item.stockDays)} days · ${speedLabel(item.stockDays)}`),
    stat(item.source === "local" ? "API market value" : "Market value", item.market ? money(item.market) : "Unavailable")
  );
  const note = document.createElement("p");
  note.className = "dialog-note";
  note.textContent = `The catalog records ${item.vendorCount ?? "an unknown number of"} vendor sources. ${item.listed === false ? "This item had no listing in the selected scan. " : ""}${item.source === "local" ? "Auctionator's price is the last observed minimum for this item on the latest scan day, not an exact live listing. " : ""}Check a Horde-accessible seller and the actual per-unit cost, stock, and AH deposit in game. Stock speed divides ${item.stockSource === "local-peak" ? "Auctionator's highest quantity seen that day" : "current online listed units"} by TSM regional estimated daily sales for an average auction house. It is a proxy, not observed sale time; daily potential assumes you capture all estimated sales.`;
  const links = document.createElement("div");
  links.className = "dialog-links";
  for (const [label, href] of [
    ["View on Wowhead", `https://www.wowhead.com/forever/item=${item.id}`],
    ["View AH prices", `https://umbralmarket.com/forever/item/${item.id}`],
    ...(item.vendorNpc ? [["Example vendor · verify access", `https://www.wowhead.com/forever/npc=${item.vendorNpc}`]] : [])
  ]) {
    const a = document.createElement("a");
    a.textContent = label;
    a.href = href;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    links.append(a);
  }
  content.append(top, stats);
  if (tradeAction) {
    const checklist = document.createElement("div");
    checklist.className = "trade-checklist";
    const heading = document.createElement("strong");
    heading.textContent = "Before you buy and list";
    const list = document.createElement("ol");
    for (const instruction of [
      "Find a Horde-accessible vendor and confirm the per-unit price and stock.",
      "Check the current Horde AH floor and deposit in game.",
      "Buy a small quantity first, then list below the current floor only if the net margin remains positive."
    ]) { const li = document.createElement("li"); li.textContent = instruction; list.append(li); }
    checklist.append(heading, list);
    content.append(checklist);
  }
  content.append(note, links);
  $("item-dialog").showModal();
}

function openReverseItem(item) {
  const content = $("dialog-content");
  content.replaceChildren();
  const top = document.createElement("div");
  top.className = "dialog-top";
  const title = document.createElement("div");
  const h2 = document.createElement("h2");
  h2.textContent = item.name;
  const subtitle = document.createElement("p");
  subtitle.textContent = `Item #${item.id} · EU PvP Horde · AH to vendor`;
  title.append(h2, subtitle);
  top.append(icon(item), title);
  const stats = document.createElement("div");
  stats.className = "dialog-stats";
  stats.append(
    stat("AH buyout per unit", money(item.ah)),
    stat("Vendor sellback per unit", money(item.sell)),
    stat("Profit per unit · no AH cut", money(item.profit, "+"), true),
    stat("Return on AH cost", roiPercent(item.roi)),
    stat(item.source === "local" ? "Max units seen that day" : "Units currently listed", item.qty.toLocaleString())
  );
  const note = document.createElement("p");
  note.className = "dialog-note";
  note.textContent = `${item.source === "local" ? "Auctionator recorded this minimum earlier on the latest scan day; it is not a live listing. " : "The API price is a market snapshot, not a live order. "}The per-unit floor does not reveal the cheapest listing's stack size or remaining quantity. Verify the total AH buyout and the vendor's actual sell value before buying. The sellback value comes from visible WoW Forever client item data.`;
  const links = document.createElement("div");
  links.className = "dialog-links";
  for (const [label, href] of [
    ["View item on Wowhead", `https://www.wowhead.com/forever/item=${item.id}`],
    ["View AH prices", `https://umbralmarket.com/forever/item/${item.id}`],
    ["Sellback data source", "https://gblaku.github.io/wow-forever-kb/"]
  ]) {
    const link = document.createElement("a");
    link.textContent = label;
    link.href = href;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    links.append(link);
  }
  content.append(top, stats, note, links);
  $("item-dialog").showModal();
}

function openCrossItem(item) {
  const content = $("dialog-content");
  content.replaceChildren();
  const top = document.createElement("div");
  top.className = "dialog-top";
  const title = document.createElement("div");
  const heading = document.createElement("h2");
  heading.textContent = item.name;
  const subtitle = document.createElement("p");
  subtitle.textContent = `Item #${item.id} · EU PvP · ${CROSS_HOUSES[item.buyHouse]} → ${CROSS_HOUSES[item.sellHouse]}`;
  title.append(heading, subtitle);
  top.append(icon(item), title);
  const stats = document.createElement("div");
  stats.className = "dialog-stats";
  for (const [house, label] of Object.entries(CROSS_HOUSES)) {
    stats.append(stat(`${label} AH floor / unit`, item.prices[house] === null ? "No listing" : money(item.prices[house])));
  }
  stats.append(
    stat(`Buy on ${CROSS_HOUSES[item.buyHouse]}`, money(item.buy)),
    stat(`Sell on ${CROSS_HOUSES[item.sellHouse]} · after ${item.cutPercent}% cut`, money(item.resaleAfterCut)),
    stat("Profit / unit · before deposit", money(item.profit, "+"), true),
    stat("Return on buyout · before deposit", roiPercent(item.roi)),
    stat("Est. sales / day · regional average house", item.demand ? item.demand.toLocaleString(undefined, { maximumFractionDigits: 1 }) : "Unavailable"),
    stat("Destination stock · speed proxy", item.stockDays === null ? "Unavailable" : `${item.stockQty.toLocaleString()} listed · ${stockDaysText(item.stockDays)} days`)
  );
  const note = document.createElement("p");
  note.className = "dialog-note";
  note.textContent = "Prices are hourly snapshots and show the cheapest per-unit listing, which may contain only one unit. Deposit, travel, resale price changes, and unsold listings can erase the margin. Sales per day are a regional estimate, not confirmed sales on this realm. Check the exact listing, house access, and deposit in game before moving one unit at a time.";
  const links = document.createElement("div");
  links.className = "dialog-links";
  for (const [label, href] of [
    ["View three-house prices", `https://umbralmarket.com/forever/item/${item.id}`],
    ["Compare with Booty Bay Broker", "https://bootybaybroker.com/forever/arbitrage?region=eu&realm=camwow-eu4-realm-2-pvp"],
    ["View item on Wowhead", `https://www.wowhead.com/forever/item=${item.id}`]
  ]) {
    const link = document.createElement("a");
    link.textContent = label;
    link.href = href;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    links.append(link);
  }
  content.append(top, stats, note, links);
  $("item-dialog").showModal();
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
  if (currentView === "cross") crossFetchedAt = 0;
  return currentView === "cross" || source === "api" ? loadMarket() : pollLocal();
});
$("source-api").addEventListener("click", () => { sourceChosen = true; source = "api"; showSource(); if (!onlineScan) loadMarket(); });
$("source-local").addEventListener("click", () => { sourceChosen = true; source = "local"; showSource(); pollLocal(); });
$("export").addEventListener("click", exportCSV);
$("view-opportunities").addEventListener("click", () => { selectView("opportunities"); history.replaceState(null, "", "#opportunities"); });
$("view-trade").addEventListener("click", () => { selectView("trade"); history.replaceState(null, "", "#trade-now"); });
$("view-reverse").addEventListener("click", () => { selectView("reverse"); history.replaceState(null, "", "#reverse-flips"); });
$("view-cross").addEventListener("click", () => { selectView("cross"); history.replaceState(null, "", "#cross-house"); });
$("view-goal").addEventListener("click", () => { selectView("goal"); history.replaceState(null, "", "#gold-goal"); });
document.querySelector('.rail-link[href="#opportunities"]').addEventListener("click", () => selectView("opportunities"));
document.querySelector('.rail-link[href="#trade-now"]').addEventListener("click", () => selectView("trade"));
document.querySelector('.rail-link[href="#reverse-flips"]').addEventListener("click", () => selectView("reverse"));
document.querySelector('.rail-link[href="#cross-house"]').addEventListener("click", () => selectView("cross"));
document.querySelector('.rail-link[href="#gold-goal"]').addEventListener("click", () => selectView("goal"));
window.addEventListener("hashchange", () => { if (location.hash === "#trade-now") selectView("trade"); else if (location.hash === "#reverse-flips") selectView("reverse"); else if (location.hash === "#cross-house") selectView("cross"); else if (location.hash === "#gold-goal") selectView("goal"); else if (location.hash === "#opportunities") selectView("opportunities"); });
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
document.querySelector(".market-sidebar").addEventListener("click", event => {
  const category = event.target.closest("button[data-browse-category]");
  if (category) {
    selectView("opportunities");
    history.replaceState(null, "", "#opportunities");
    $("categories").querySelector(`button[data-category="${category.dataset.browseCategory}"]`).click();
    document.querySelector(".market-content").scrollIntoView({ behavior: "smooth", block: "start" });
    return;
  }
  const view = event.target.closest("button[data-side-view]");
  if (view) {
    const target = view.dataset.sideView;
    selectView(target);
    history.replaceState(null, "", target === "goal" ? "#gold-goal" : target === "reverse" ? "#reverse-flips" : target === "cross" ? "#cross-house" : "#trade-now");
    document.querySelector(".market-content").scrollIntoView({ behavior: "smooth", block: "start" });
  }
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
if (location.hash === "#trade-now") selectView("trade");
else if (location.hash === "#reverse-flips") selectView("reverse");
else if (location.hash === "#cross-house") selectView("cross");
else if (location.hash === "#gold-goal") selectView("goal");
