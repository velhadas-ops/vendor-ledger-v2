import { buildOpportunities, buildFirstAidBooks, filterAndSort, tradePicks, planGoldGoal, moneyParts, FAST_SALE_MIN_DAILY, FAST_SALE_MIN_PROFIT } from "./core.js";
import { auctionatorToScan } from "./auctionator.js";

const API = "https://umbralmarket.com/api/forever/v1";
const LOCAL_COMPANION_URL = "http://127.0.0.1:4173/api/local-scan";
const runningLocally = location.hostname === "127.0.0.1" || location.hostname === "localhost";
const $ = id => document.getElementById(id);
const state = { query: "", category: "all", minProfit: 0, minDemand: 1, minRoi: 0, maxCost: "", maxListings: "", sort: "potential", direction: "desc" };
const SALES_BAR_FULL = 500;
const tradeState = { query: "", category: "all", minSales: FAST_SALE_MIN_DAILY, minProfit: FAST_SALE_MIN_PROFIT / 10000, maxCost: "", sort: "demand" };
let tradeLimit = 25;
let allItems = [];
let firstAidItems = [];
let visibleItems = [];
let displayLimit = 50;
let loading = false;
let vendors = null;
let onlineScan = null;
let localParsed = null;
let localFile = null;
let localVersion = null;
let localStatus = runningLocally ? "Looking for a PvP Horde Auctionator scan…" : "Click Connect Auctionator scan to check the companion on this PC.";
let companionOnline = false;
let localConnected = runningLocally;
let checkingLocal = false;
let sourceChosen = false;
let source = "api";
let activeScan = null;

function setStatus(message, kind = "") {
  $("feed-status").className = `feed-status ${kind}`;
  $("feed-status").innerHTML = '<span class="status-pulse"></span>';
  $("feed-status").append(document.createTextNode(message));
}

function notice(message, kind = "") {
  $("notice").textContent = message;
  $("notice").className = `notice ${kind}`;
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
  $("metric-catalog").textContent = vendors ? Object.keys(vendors).length.toLocaleString() : "—";
  if (!activeScan || !vendors) {
    allItems = [];
    firstAidItems = [];
    $("metric-matches").textContent = "—";
    $("metric-scanned").textContent = "—";
    $("scan-time").textContent = source === "local" ? "Waiting for a saved Auctionator scan" : "Waiting for auction feed";
    $("export").disabled = true;
    if (source === "local") {
      setStatus(companionOnline ? "Waiting for local scan" : "Local companion needed", "error");
      notice(companionOnline ? "No usable PvP Horde scan was found yet. Run a Full Scan in Auctionator, then /reload or log out." : runningLocally ? "Start this site with npm start to let the local companion find Auctionator.lua automatically." : "Run npm start on this PC, allow this site's origin in the companion, then click Connect Auctionator scan. Your browser may ask for local network access.", "warning");
    }
    render();
    return;
  }
  allItems = buildOpportunities(activeScan, vendors);
  firstAidItems = buildFirstAidBooks(activeScan, vendors);
  $("metric-matches").textContent = allItems.length.toLocaleString();
  $("metric-scanned").textContent = activeScan.rows.length.toLocaleString();
  $("export").disabled = false;
  displayLimit = 50;
  if (source === "local") {
    const observed = new Date(Date.UTC(2020, 0, 1) + localParsed.latestDay * 86400000);
    $("scan-time").textContent = `Auctionator observations: ${observed.toLocaleDateString()} · file saved ${new Date(localFile.lastModified).toLocaleString()}`;
    setStatus("Local scan updating automatically");
    notice("Prices come from the latest saved PvP Horde Auctionator observations. The file does not identify EU, and each price is the last observed minimum, not a live listing. Check the AH before posting.", "warning");
  } else {
    const scanDate = new Date(Number(activeScan.ts) * 1000);
    const ageMinutes = Math.round((Date.now() - scanDate.getTime()) / 60000);
    $("scan-time").textContent = `Auction snapshot: ${scanDate.toLocaleString()}`;
    if (ageMinutes > 150) {
      setStatus("Auction scan is stale", "error");
      notice(`The latest auction snapshot is ${ageMinutes} minutes old. Check current prices in game before trading.`, "warning");
    } else {
      setStatus("Market data live");
      notice("Prices use the lowest current buyout. Profit includes the 5% Horde auction cut. Vendor access, stock, bundle size, and deposit still need an in-game check.");
    }
  }
  render();
}

async function loadMarket() {
  if (loading) return;
  loading = true;
  $("refresh").disabled = true;
  if (source === "api") { setStatus("Updating market"); notice("Loading vendor catalog and auction prices…"); }
  try {
    if (!vendors) vendors = await getJSON("./vendor-items.json");
    const houses = await getJSON(`${API}/houses?region=eu`);
    const pvp = houses.sets?.find(set => set.ruleset === "pvp" && !set.empty);
    if (!pvp) throw new Error("EU PvP auction house is unavailable in the house index.");
    const scan = await getJSON(`${API}/items?region=eu&set=${encodeURIComponent(pvp.set)}&faction=horde`);
    if (scan.region !== "eu" || scan.faction !== "horde" || scan.set !== pvp.set || scan.house !== pvp.houses.horde) {
      throw new Error("Auction feed does not match EU PvP Horde.");
    }
    onlineScan = scan;
    showSource();
  } catch (error) {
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

async function pollLocal() {
  if (checkingLocal) return;
  checkingLocal = true;
  try {
    const url = new URL(runningLocally ? "./api/local-scan" : LOCAL_COMPANION_URL, location.href);
    if (localVersion) url.searchParams.set("version", localVersion);
    const response = await fetch(url, { cache: "no-store" });
    if (response.status === 304) { companionOnline = true; return; }
    if (!response.ok) throw new Error(`Local companion returned ${response.status}`);
    const result = await response.json();
    companionOnline = true;
    localConnected = true;
    if (!result.available) {
      localParsed = null;
      localFile = null;
      localVersion = null;
      localStatus = result.reason;
      if (source === "local") showSource();
      return;
    }
    localStatus = `${result.latestCount.toLocaleString()} item prices found · saved ${new Date(result.fileModified).toLocaleString()} · checking every 10 seconds`;
    if (result.version === localVersion) return;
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
    localConnected = false;
    localStatus = runningLocally ? "Local companion is unavailable. Run npm start from the project folder." : "Local companion unavailable. Run npm start on this PC and set WOW_LEDGER_ORIGIN to this site's exact https:// address.";
    if (source === "local") {
      setStatus("Local companion unavailable", "error");
      notice(localStatus, "error");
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

function updateSortHeadings() {
  for (const button of document.querySelectorAll(".sort-heading")) {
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
    const bar = document.createElement("span");
    bar.className = "demand-bar";
    const fill = document.createElement("i");
    fill.style.width = `${Math.max(3, Math.min(100, Math.log10(item.demand + 1) * 27))}%`;
    bar.append(fill);
    demandCell.append(bar);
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
    const salesBar = document.createElement("span");
    salesBar.className = "trade-sales-bar";
    salesBar.setAttribute("aria-hidden", "true");
    const salesFill = document.createElement("i");
    salesFill.style.width = `${Math.max(5, Math.min(100, item.demand / SALES_BAR_FULL * 100))}%`;
    salesBar.append(salesFill);
    sales.title = "Sales bar reaches full width at 500 TSM estimated daily sales for an average auction house";
    sales.append(salesNumber, salesBar);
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
    document.createTextNode("The buy-now batch projects "),
    money(immediateProfit),
    document.createTextNode(` if every copy sells. Reaching the full goal would require ${plan.waves.length} waves at unchanged prices; later restocks are hypothetical.`)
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
    const bar = document.createElement("span");
    bar.className = "trade-sales-bar";
    bar.setAttribute("aria-hidden", "true");
    const fill = document.createElement("i");
    fill.style.width = `${Math.max(5, Math.min(100, item.demand / SALES_BAR_FULL * 100))}%`;
    bar.append(fill);
    sales.append(salesNumber, bar);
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
  const trade = view === "trade";
  const goal = view === "goal";
  $("opportunities-view").hidden = trade || goal;
  $("trade-view").hidden = !trade;
  $("gold-goal").hidden = !goal;
  $("view-opportunities").classList.toggle("active", !trade && !goal);
  $("view-trade").classList.toggle("active", trade);
  $("view-goal").classList.toggle("active", goal);
  $("view-opportunities").setAttribute("aria-selected", String(!trade && !goal));
  $("view-trade").setAttribute("aria-selected", String(trade));
  $("view-goal").setAttribute("aria-selected", String(goal));
  $("view-eyebrow").textContent = goal ? "THE PLAN" : trade ? "THE SHORTLIST" : "THE WATCHLIST";
  $("view-title").textContent = goal ? "Gold goal" : trade ? "Trade now" : "Vendor opportunities";
  $("view-description").textContent = goal ? "Build a restrained buy list toward the gold you need." : trade ? "The busiest profitable vendor flips in your selected AH price source." : "Match vendor purchase prices against your selected Horde price source.";
  $("export").hidden = trade || goal;
  for (const link of document.querySelectorAll(".rail-link")) link.classList.toggle("active", link.getAttribute("href") === (goal ? "#gold-goal" : trade ? "#trade-now" : "#opportunities"));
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
    stat(item.source === "local" ? "API market value" : "Market value", item.market ? money(item.market) : "Unavailable")
  );
  const note = document.createElement("p");
  note.className = "dialog-note";
  note.textContent = `The catalog records ${item.vendorCount ?? "an unknown number of"} vendor sources. ${item.listed === false ? "This item had no listing in the selected scan. " : ""}${item.source === "local" ? "Auctionator's price is the last observed minimum for this item on the latest scan day, not an exact live listing. " : ""}Check a Horde-accessible seller and the actual per-unit cost, stock, and AH deposit in game. TSM sales are the regional average for one auction house, not observed sales on this realm; daily potential assumes you capture all of them.`;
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

$("refresh").addEventListener("click", () => source === "local" ? pollLocal() : loadMarket());
$("source-api").addEventListener("click", () => { sourceChosen = true; source = "api"; showSource(); if (!onlineScan) loadMarket(); });
$("source-local").addEventListener("click", () => { sourceChosen = true; source = "local"; showSource(); pollLocal(); });
$("export").addEventListener("click", exportCSV);
$("view-opportunities").addEventListener("click", () => { selectView("opportunities"); history.replaceState(null, "", "#opportunities"); });
$("view-trade").addEventListener("click", () => { selectView("trade"); history.replaceState(null, "", "#trade-now"); });
$("view-goal").addEventListener("click", () => { selectView("goal"); history.replaceState(null, "", "#gold-goal"); });
document.querySelector('.rail-link[href="#opportunities"]').addEventListener("click", () => selectView("opportunities"));
document.querySelector('.rail-link[href="#trade-now"]').addEventListener("click", () => selectView("trade"));
document.querySelector('.rail-link[href="#gold-goal"]').addEventListener("click", () => selectView("goal"));
window.addEventListener("hashchange", () => { if (location.hash === "#trade-now") selectView("trade"); else if (location.hash === "#gold-goal") selectView("goal"); else if (location.hash === "#opportunities") selectView("opportunities"); });
$("goal-form").addEventListener("submit", event => { event.preventDefault(); renderGoal(); });
for (const id of ["goal-name", "goal-amount", "goal-budget"]) $(id).addEventListener("input", renderGoal);
for (const [id, key] of [["trade-search", "query"], ["trade-min-sales", "minSales"], ["trade-min-profit", "minProfit"], ["trade-max-cost", "maxCost"]]) {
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
  Object.assign(tradeState, { query: "", category: "all", minSales: FAST_SALE_MIN_DAILY, minProfit: FAST_SALE_MIN_PROFIT / 10000, maxCost: "", sort: "demand" });
  for (const [id, value] of [["trade-search", ""], ["trade-min-sales", String(FAST_SALE_MIN_DAILY)], ["trade-min-profit", String(FAST_SALE_MIN_PROFIT / 10000)], ["trade-max-cost", ""]]) $(id).value = value;
  tradeLimit = 25;
  renderTrade();
});
$("trade-more").addEventListener("click", () => { tradeLimit += 25; renderTrade(); });
$("search").addEventListener("input", event => { state.query = event.target.value; displayLimit = 50; render(); });
$("min-profit").addEventListener("input", event => { state.minProfit = event.target.value; displayLimit = 50; render(); });
$("min-demand").addEventListener("input", event => { state.minDemand = event.target.value; displayLimit = 50; render(); });
$("min-roi").addEventListener("input", event => { state.minRoi = event.target.value; displayLimit = 50; render(); });
$("max-cost").addEventListener("input", event => { state.maxCost = event.target.value; displayLimit = 50; render(); });
$("max-listings").addEventListener("input", event => { state.maxListings = event.target.value; displayLimit = 50; render(); });
$("sort").addEventListener("change", event => { state.sort = event.target.value; state.direction = ["name", "cost", "qty"].includes(state.sort) ? "asc" : "desc"; render(); });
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
  Object.assign(state, { query: "", minProfit: 0, minDemand: state.category === "firstaid" || state.category === "manuals" ? 0 : 1, minRoi: 0, maxCost: "", maxListings: "", sort: "potential", direction: "desc" });
  for (const [id, value] of [["search", ""], ["min-profit", "0"], ["min-demand", String(state.minDemand)], ["min-roi", "0"], ["max-cost", ""], ["max-listings", ""], ["sort", "potential"]]) $(id).value = value;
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
    history.replaceState(null, "", target === "goal" ? "#gold-goal" : "#trade-now");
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
setInterval(() => { if (runningLocally || source === "local" && localConnected) pollLocal(); }, 10000);
document.addEventListener("visibilitychange", () => { if (!document.hidden && (runningLocally || source === "local" && localConnected)) pollLocal(); });
if (location.hash === "#trade-now") selectView("trade");
else if (location.hash === "#gold-goal") selectView("goal");
