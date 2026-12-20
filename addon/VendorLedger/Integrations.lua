local _, ns = ...

-- =========================================================================
-- Lightweight Read-Only Price & ProfPlanner Helpers (Integrations.lua)
-- =========================================================================
-- Zero AH UI clutter, zero full-DB scanning, zero shopping list side effects.
-- Purely feeds O(1) read-only data into BagOverlays, Inventory, Tooltips,
-- and Merchant highlights:
--   * ForeverForge_Auction Market & Auctionator v1 read-only price/DE lookup
--   * Classic / WoW Forever DE brackets with Arcane Salvager (+0.5 Dust/Essence)
--   * ProfPlannerDB.needs O(1) cached map (protects leveling mats as KEEP/RT)
--   * Cache invalidation when Auction House closes after a scan
-- =========================================================================

local function getAuctionatorV1()
  if type(Auctionator) == "table" and not rawget(Auctionator, "ForeverForgeStandIn")
     and Auctionator.API and Auctionator.API.v1 then
    return Auctionator.API.v1
  end
  return nil
end

function ns:HasProfPlanner()
  return type(ProfPlannerDB) == "table"
end

function ns:GetItemNameSafe(itemId)
  if not itemId or itemId <= 0 then return nil end
  if ns.Data then
    if ns.Data.RareSpawnsById and ns.Data.RareSpawnsById[itemId] then
      return ns.Data.RareSpawnsById[itemId].name
    end
    if ns.Data.Vendors and ns.Data.Vendors[itemId] then
      return ns.Data.Vendors[itemId].name
    end
  end
  if type(ProfPlannerDB) == "table" and type(ProfPlannerDB.itemNames) == "table" and ProfPlannerDB.itemNames[itemId] then
    return ProfPlannerDB.itemNames[itemId]
  end
  if C_Item and C_Item.GetItemInfo then
    local name = C_Item.GetItemInfo(itemId)
    if name then return name end
  elseif GetItemInfo then
    local name = GetItemInfo(itemId)
    if name then return name end
  end
  if C_Item and C_Item.GetItemNameByID then
    local name = C_Item.GetItemNameByID(itemId)
    if name then return name end
  end
  return nil
end

local DE_DUST = {
  strange = 10940,
  soul = 11083,
  vision = 11137,
  dream = 11176,
  illusion = 16204,
}

local DE_ESSENCE = {
  lmagic = 10938,
  gmagic = 10939,
  lastral = 10998,
  gastral = 11082,
  lmystic = 11134,
  gmystic = 11135,
  lnether = 11174,
  gnether = 11175,
  leternal = 16202,
  geternal = 16203,
}

local DE_SHARD = {
  sglim = 10978,
  lglim = 11084,
  sglow = 11138,
  lglow = 11139,
  srad = 11177,
  lrad = 11178,
  sbril = 14343,
  lbril = 14344,
  nexus = 20725,
}

local DE_SHARD_IDS = {}
for _, id in pairs(DE_SHARD) do
  DE_SHARD_IDS[id] = true
end

local ESSENCE_PAIR = {}
for _, pair in ipairs({
  { DE_ESSENCE.lmagic, DE_ESSENCE.gmagic },
  { DE_ESSENCE.lastral, DE_ESSENCE.gastral },
  { DE_ESSENCE.lmystic, DE_ESSENCE.gmystic },
  { DE_ESSENCE.lnether, DE_ESSENCE.gnether },
  { DE_ESSENCE.leternal, DE_ESSENCE.geternal },
}) do
  ESSENCE_PAIR[pair[1]] = { pair[2], 1 / 3 }
  ESSENCE_PAIR[pair[2]] = { pair[1], 3 }
end

-- Exact Classic / WoW Forever green DE brackets:
-- { upperIlvl, { dustId, min, max }, { essId, min, max }, { shardId, min, max } or nil, armorDustPct, armorEssPct, armorShardPct }
local DE_GREEN_BRACKETS = {
  { 15,  { DE_DUST.strange, 1, 2 },  { DE_ESSENCE.lmagic, 1, 2 },   nil,                       80, 20, 0 },
  { 20,  { DE_DUST.strange, 2, 3 },  { DE_ESSENCE.gmagic, 1, 2 },   { DE_SHARD.sglim, 1, 1 },  75, 20, 5 },
  { 25,  { DE_DUST.strange, 4, 6 },  { DE_ESSENCE.lastral, 1, 2 },  { DE_SHARD.sglim, 1, 1 },  75, 15, 10 },
  { 30,  { DE_DUST.soul, 1, 2 },     { DE_ESSENCE.gastral, 1, 2 },  { DE_SHARD.lglim, 1, 1 },  75, 20, 5 },
  { 35,  { DE_DUST.soul, 2, 5 },     { DE_ESSENCE.lmystic, 1, 2 },  { DE_SHARD.sglow, 1, 1 },  75, 20, 5 },
  { 40,  { DE_DUST.vision, 1, 2 },   { DE_ESSENCE.gmystic, 1, 2 },  { DE_SHARD.lglow, 1, 1 },  75, 20, 5 },
  { 45,  { DE_DUST.vision, 2, 5 },   { DE_ESSENCE.lnether, 1, 2 },  { DE_SHARD.srad, 1, 1 },   75, 20, 5 },
  { 50,  { DE_DUST.dream, 1, 2 },    { DE_ESSENCE.gnether, 1, 2 },  { DE_SHARD.lrad, 1, 1 },   75, 20, 5 },
  { 55,  { DE_DUST.dream, 2, 5 },    { DE_ESSENCE.leternal, 1, 2 }, { DE_SHARD.sbril, 1, 1 },  75, 20, 5 },
  { 60,  { DE_DUST.illusion, 1, 2 }, { DE_ESSENCE.geternal, 1, 2 }, { DE_SHARD.lbril, 1, 1 },  75, 20, 5 },
  { 999, { DE_DUST.illusion, 2, 5 }, { DE_ESSENCE.geternal, 2, 3 }, { DE_SHARD.lbril, 1, 1 },  75, 20, 5 },
}

local DE_BLUE_BRACKETS = {
  { 25,  DE_SHARD.sglim },
  { 30,  DE_SHARD.lglim },
  { 35,  DE_SHARD.sglow },
  { 40,  DE_SHARD.lglow },
  { 45,  DE_SHARD.srad },
  { 50,  DE_SHARD.lrad },
  { 55,  DE_SHARD.sbril },
  { 999, DE_SHARD.lbril },
}

local DE_PURPLE_BRACKETS = {
  { 45,  { DE_SHARD.srad, 2, 4 } },
  { 50,  { DE_SHARD.lrad, 2, 4 } },
  { 55,  { DE_SHARD.sbril, 2, 4 } },
  { 60,  { DE_SHARD.nexus, 1, 1 } },
  { 999, { DE_SHARD.nexus, 1, 1 } },
}

local NON_DE_EQUIP_LOCS = {
  INVTYPE_BODY = true,
  INVTYPE_TABARD = true,
  INVTYPE_BAG = true,
  INVTYPE_AMMO = true,
  INVTYPE_QUIVER = true,
}

function ns:IsArcaneSalvagerEnabled()
  return (not VendorLedgerDB) or (VendorLedgerDB.arcaneSalvager ~= false)
end

local function separateForgeBooks(forge)
  if not forge then return false end
  if forge.Get then
    local ok, split = pcall(forge.Get, "market.neutralBook", true)
    if not ok or split == false then return false end
  end
  return true
end

local function getForgeHordeBook(forge)
  if not (separateForgeBooks(forge) and forge.DB) then return nil end
  local ok, data = pcall(forge.DB)
  local books = ok and type(data) == "table" and data.market
  if type(books) ~= "table" then return nil end
  local book = books["PvP-Horde"]
  if not book and books["Unknown-Horde"] then
    for key in pairs(books) do
      if type(key) == "string" and key:match("%-Horde$") and key ~= "Unknown-Horde" then
        return nil
      end
    end
    book = books["Unknown-Horde"]
  end
  if type(book) == "table" and not book.neutral and type(book.items) == "table" then
    return book
  end
  return nil
end

local function isForgeNeutralBookOpen()
  local ffMarket = ForeverForgeAuction and ForeverForgeAuction.Market
  if not (ffMarket and ffMarket.Book) then return false end
  local ok, book = pcall(ffMarket.Book)
  return ok and type(book) == "table" and book.neutral == true
end

local function getDirectHordeMaterialPrice(matId)
  local nowSec = time and time() or 0
  local best, bestAt = nil, 0

  -- 1. Fresh LedgerSniper saved Horde city quote (< 60m old).
  local lsScan = type(LedgerSniperDB) == "table" and LedgerSniperDB.hordeScan or nil
  if type(lsScan) == "table" and lsScan.market == "EU-PvP-Horde" and type(lsScan.items) == "table"
     and type(lsScan.at) == "number" and lsScan.at <= nowSec and (nowSec - lsScan.at) < 3600 then
    local row = lsScan.items[matId] or lsScan.items[tostring(matId)]
    if type(row) == "table" and type(row.price) == "number" and row.price > 0 then
      best, bestAt = math.floor(row.price + 0.5), lsScan.at
    end
  end

  -- 2. Explicit ForeverForge Horde book (never the active Neutral book).
  local book = getForgeHordeBook(ForeverForgeAuction)
  if book then
    local e = book.items[tostring(matId)] or book.items[matId]
    if type(e) == "table" then
      local p, t = nil, nil
      if type(book.ownFull) == "number" and book.ownFull > 0 and e.cheapAt == book.ownFull
         and type(e.cheapRate) == "number" and e.cheapRate > 0 then
        p, t = e.cheapRate, book.ownFull
      elseif not e.src and type(e.low) == "number" and e.low > 0 and type(e.t) == "number" and e.t > 0 then
        p, t = e.low, e.t
      end
      if p and t and t <= nowSec and math.floor(math.max(0, nowSec - t) / 86400) <= 1 and t >= bestAt then
        best, bestAt = math.floor(p + 0.5), t
      end
    end
  end

  if best and best > 0 then return best end

  -- 3. Only fall back to generic GetAHPrice when NOT standing at a Neutral/Blackwater book.
  if not isForgeNeutralBookOpen() then
    local p = ns:GetAHPrice(matId)
    if p and p > 0 then return p end
  end
  return nil
end

local function getMaterialAHPrice(matId)
  local p = getDirectHordeMaterialPrice(matId)
  if p and p > 0 then return p end
  local pair = ESSENCE_PAIR[matId]
  if pair then
    local alt = getDirectHordeMaterialPrice(pair[1])
    if alt and alt > 0 then
      return math.floor(alt * pair[2] + 0.5)
    end
  end
  return nil
end

local function findBracketRow(rows, ilvl, ownUpper)
  if ownUpper then
    for _, row in ipairs(rows) do
      if row[1] == ownUpper then return row end
    end
  end
  for _, row in ipairs(rows) do
    if ilvl <= row[1] then return row end
  end
  return nil
end

local function getBracketOutcomes(itemId, itemLink)
  if ForeverForge and ForeverForge.NoDisenchant then
    local okNo, blocked = pcall(ForeverForge.NoDisenchant, itemLink or itemId)
    if okNo and blocked then return nil, false end
  end

  local quality, ilvl, equipLoc, classID, subClassID
  local getInfo = (C_Item and C_Item.GetItemInfo) or GetItemInfo
  if getInfo then
    local _, _, q, lv, _, _, _, _, eloc, _, _, cid, scid = getInfo(itemLink or itemId)
    quality, ilvl, equipLoc, classID, subClassID = q, lv, eloc, cid, scid
  end
  if itemLink and C_Item and C_Item.GetDetailedItemLevelInfo then
    local okLv, eff = pcall(C_Item.GetDetailedItemLevelInfo, itemLink)
    if okLv and type(eff) == "number" and eff > 0 then
      ilvl = eff
    end
  end

  if not quality or not classID then
    return nil, true
  end
  if quality < 2 or quality > 4 or (classID ~= 2 and classID ~= 4) then
    return nil, false
  end
  if not equipLoc or equipLoc == "" or NON_DE_EQUIP_LOCS[equipLoc] then
    return nil, false
  end
  if classID == 2 and (subClassID == 20 or subClassID == 14) then
    return nil, false
  end

  local ownUpper = nil
  local ffMarket = ForeverForgeAuction and ForeverForgeAuction.Market
  if ffMarket and ffMarket.ItemBand then
    local okB, b = pcall(ffMarket.ItemBand, itemId, itemLink)
    if okB and type(b) == "number" then ownUpper = b end
  end

  ilvl = tonumber(ilvl) or 1
  if quality == 2 then
    local row = findBracketRow(DE_GREEN_BRACKETS, ilvl, ownUpper)
    if not row then return nil, true end
    local isWeapon = (classID == 2)
    local dustPct, essPct, shardPct = row[5], row[6], row[7]
    if isWeapon then
      dustPct, essPct = essPct, dustPct
    end
    local ess = (isWeapon and (row[1] == 25 or row[1] == 30))
      and { DE_ESSENCE.gmagic, 1, 2 }
      or row[3]
    local out = {
      { dustPct, row[2][1], row[2][2], row[2][3] },
      { essPct, ess[1], ess[2], ess[3] },
    }
    if row[4] and shardPct > 0 then
      table.insert(out, { shardPct, row[4][1], row[4][2], row[4][3] })
    end
    return out, true
  elseif quality == 3 then
    local row = findBracketRow(DE_BLUE_BRACKETS, ilvl, ownUpper)
    if not row then return nil, true end
    return { { 100, row[2], 1, 1 } }, true
  elseif quality == 4 then
    local row = findBracketRow(DE_PURPLE_BRACKETS, ilvl, ownUpper)
    if not row then return nil, true end
    return { { 100, row[2][1], row[2][2], row[2][3] } }, true
  end
  return nil, false
end

function ns:GetDisenchantPrice(itemId, itemLink)
  if type(itemId) ~= "number" or itemId <= 0 then
    return nil, nil
  end

  local salvagerOn = ns:IsArcaneSalvagerEnabled()
  local outcomes, canDE = getBracketOutcomes(itemId, itemLink)
  if not canDE then
    return nil, nil
  end

  if outcomes then
    local ev = 0
    local missingPrice = false
    for _, o in ipairs(outcomes) do
      local pct, matId, minQ, maxQ = o[1], o[2], o[3], o[4]
      if pct > 0 then
        local matPrice = getMaterialAHPrice(matId)
        if not matPrice or matPrice <= 0 then
          missingPrice = true
          break
        end
        local baseMean = (minQ + maxQ) / 2
        local bonus = (salvagerOn and not DE_SHARD_IDS[matId]) and 0.5 or 0
        ev = ev + (pct / 100) * (baseMean + bonus) * (matPrice * 0.95)
      end
    end
    if not missingPrice and ev > 0 then
      return math.floor(ev + 0.5), { salvager = salvagerOn, source = "brackets" }
    end
  end

  -- Fallback 1: ForeverForgeAuction.Market DisenchantSpread if available (skip when at Blackwater/Neutral book).
  local ffMarket = ForeverForgeAuction and ForeverForgeAuction.Market
  if ffMarket and ffMarket.DisenchantSpread and not isForgeNeutralBookOpen() then
    local okS, spread = pcall(ffMarket.DisenchantSpread, ffMarket, itemId, itemLink, { salvager = salvagerOn })
    if okS and type(spread) == "table" and type(spread.avg) == "number" and spread.avg > 0
       and (type(spread.missing) ~= "table" or #spread.missing == 0) then
      return math.floor(spread.avg + 0.5), { salvager = salvagerOn, source = "ForeverForge" }
    end
  end

  -- Fallback 2: Auctionator v1 Disenchant EV when material prices aren't known.
  local api = getAuctionatorV1()
  if api and api.GetDisenchantPriceByItemID then
    local ok, val = pcall(api.GetDisenchantPriceByItemID, ns.ADDON_NAME, itemId)
    if ok and type(val) == "number" and val > 0 then
      return math.floor(val * 0.95 + 0.5), { salvager = false, source = "Auctionator" }
    end
  end
  return nil, nil
end

-- True NPC vendor sellback price (what the NPC pays YOU when selling an item).
-- IMPORTANT: Never use AUCTIONATOR_VENDOR_PRICE_CACHE here — Auctionator caches
-- merchant BUY prices (what the NPC charges you, 4x higher than sellback!).
function ns:GetBestSellbackPrice(itemId)
  return ns:GetItemSellPrice(itemId)
end

-- O(1) cached ProfPlanner item-need map (rebuilt at most once every 15 seconds)
local ppNeedCache = nil
local ppNeedCacheAt = 0

local function getMyProfPlannerNeedMap()
  local now = GetTime()
  if ppNeedCache and (now - ppNeedCacheAt) < 15 then
    return ppNeedCache
  end
  local map = {}
  if type(ProfPlannerDB) == "table" and type(ProfPlannerDB.needs) == "table" then
    local myName = (UnitName("player") or ""):lower()
    local rawRealm = (GetNormalizedRealmName and GetNormalizedRealmName()) or (GetRealmName and GetRealmName()) or ""
    local myRealm = rawRealm:lower():gsub("[%s%-']", "")
    local exactTables = {}
    local bareTables = {}
    local nameOnlyCount = 0
    for charKey, tbl in pairs(ProfPlannerDB.needs) do
      if type(charKey) == "string" and type(tbl) == "table" then
        local cName, cRealm = charKey:match("^(.-)%-(.+)$")
        if cName then
          if cName:lower() == myName then
            nameOnlyCount = nameOnlyCount + 1
            local normRealm = cRealm:lower():gsub("[%s%-']", "")
            if myRealm ~= "" and normRealm == myRealm then
              table.insert(exactTables, tbl)
            elseif myRealm == "" then
              table.insert(bareTables, tbl)
            end
          end
        elseif charKey:lower() == myName then
          nameOnlyCount = nameOnlyCount + 1
          table.insert(bareTables, tbl)
        end
      end
    end
    local matchedTables = (#exactTables > 0) and exactTables or ((nameOnlyCount == 1) and bareTables or {})
    for _, tbl in ipairs(matchedTables) do
      for prof, plan in pairs(tbl) do
        if type(plan) == "table" then
          if type(plan.items) == "table" then
            for itemId, e in pairs(plan.items) do
              if type(e) == "table" and (e.need or 0) > 0 then
                local cur = map[itemId]
                if cur then
                  cur.need = cur.need + (e.need or 0)
                  cur.buy = cur.buy + (e.buy or 0)
                  table.insert(cur.profs, prof)
                else
                  map[itemId] = { need = e.need or 0, buy = e.buy or 0, profs = { prof } }
                end
              end
            end
          end
          if type(plan.recipes) == "table" then
            for itemId in pairs(plan.recipes) do
              if not map[itemId] then
                map[itemId] = { need = 1, buy = 1, profs = { prof .. " recipe" } }
              end
            end
          end
        end
      end
    end
  end
  ppNeedCache = map
  ppNeedCacheAt = now
  return map
end

function ns:GetProfPlannerNeedForItem(itemId)
  if not itemId then return nil end
  return getMyProfPlannerNeedMap()[itemId]
end

-- On-demand AH -> Vendor scanner (0 background CPU: runs ONLY when tab/button is used, cached 60s).
local sellbackCache = nil
local sellbackCacheAt = 0

function ns:ScanSellbackDeals(minProfitCopper, forceRefresh)
  minProfitCopper = tonumber(minProfitCopper) or 25
  local now = GetTime()
  if not forceRefresh and sellbackCache and (now - sellbackCacheAt) < 60 then
    local filtered = {}
    for _, s in ipairs(sellbackCache) do
      if s.profit >= minProfitCopper then
        table.insert(filtered, s)
      end
    end
    return filtered, #sellbackCache
  end

  local results = {}
  local getInfo = (C_Item and C_Item.GetItemInfo) or GetItemInfo
  local bestById = {}

  local function considerDeal(itemId, ahPrice, ageDays)
    if not itemId or itemId <= 0 or type(ahPrice) ~= "number" or ahPrice <= 0 then return end
    if ageDays ~= nil and ageDays > 1 then return end
    -- Strictly use WoW client's true Sell Price (11th return of GetItemInfo) — NEVER vendor buy price!
    local name, _, quality, _, _, _, _, _, _, _, sellback
    if getInfo then
      name, _, quality, _, _, _, _, _, _, _, sellback = getInfo(itemId)
    end
    if type(sellback) == "number" and sellback > ahPrice then
      local profit = sellback - ahPrice
      if profit >= 25 then
        name = name or ns:GetItemNameSafe(itemId)
        if name then
          local prev = bestById[itemId]
          if not prev or ahPrice < prev.ah then
            bestById[itemId] = {
              id = itemId,
              name = name,
              quality = quality or 1,
              ah = ahPrice,
              sellback = sellback,
              profit = profit,
              roi = profit / ahPrice
            }
          end
        end
      end
    end
  end

  local ffMarket = ForeverForgeAuction and ForeverForgeAuction.Market
  if ffMarket and ffMarket.Book then
    local okBook, book = pcall(ffMarket.Book)
    if okBook and type(book) == "table" and type(book.items) == "table" then
      local nowSec = time()
      for key, entry in pairs(book.items) do
        local itemId = tonumber(key) or tonumber(tostring(key):match("^(%d+):"))
        if itemId and type(entry) == "table" and type(entry.low) == "number" and entry.low > 0 then
          local ageDays = (type(entry.t) == "number" and entry.t > 0)
            and math.floor(math.max(0, nowSec - entry.t) / 86400) or nil
          considerDeal(itemId, entry.low, ageDays)
        end
      end
    end
  end

  local db = Auctionator and not rawget(Auctionator, "ForeverForgeStandIn")
    and Auctionator.Database and Auctionator.Database.db
  if type(db) == "table" then
    local hasAge = Auctionator.Database.GetPriceAge ~= nil
    for dbKey, entry in pairs(db) do
      local keyStr = tostring(dbKey)
      local itemId = tonumber(dbKey) or tonumber(keyStr:match("^(%d+):")) or tonumber(keyStr:match("^g:(%d+)"))
      if itemId and type(entry) == "table" and type(entry.m) == "number" and entry.m > 0 then
        local age = hasAge and Auctionator.Database:GetPriceAge(dbKey) or 0
        considerDeal(itemId, entry.m, age)
      end
    end
  end

  for _, rec in pairs(bestById) do
    table.insert(results, rec)
  end

  table.sort(results, function(a, b)
    if a.profit ~= b.profit then return a.profit > b.profit end
    return a.name < b.name
  end)

  sellbackCache = results
  sellbackCacheAt = now

  local filtered = {}
  for _, s in ipairs(results) do
    if s.profit >= minProfitCopper then
      table.insert(filtered, s)
    end
  end
  return filtered, #results
end

-- Runs a clean TEMPORARY Auctionator search capped strictly at (sellback - 1c).
-- Every result Auctionator displays is guaranteed instant profit when vendored!
function ns:SearchSellbacksInAH(deals, maxCount)
  local isAHOpen = (AuctionFrame and AuctionFrame:IsShown()) or (AuctionHouseFrame and AuctionHouseFrame:IsShown())
  if not isAHOpen then
    ns:Print("Open the |cfff3c95fAuction House|r first, then click Search AH — every result shown will be strictly below NPC vendor price.")
    return false
  end
  local api = getAuctionatorV1()
  if not api or type(api.MultiSearchAdvanced) ~= "function" then
    ns:Print("|cfff07a62Auctionator v1 search API not available.|r")
    return false
  end

  local terms = {}
  local limit = maxCount or 10
  for _, s in ipairs(deals or {}) do
    if #terms >= limit then break end
    local cleaned = type(s.name) == "string" and s.name:gsub('["%;%^]', "") or ""
    if cleaned ~= "" and s.sellback and s.sellback > 1 then
      table.insert(terms, {
        searchString = cleaned,
        isExact = true,
        categoryKey = "",
        maxPrice = math.floor(s.sellback - 1)
      })
    end
  end

  if #terms == 0 then
    ns:Print("No AH -> Vendor items to search. Run an |cfff3c95fAuctionator Full Scan|r first.")
    return false
  end

  local ok, err = pcall(api.MultiSearchAdvanced, ns.ADDON_NAME, terms)
  if ok then
    ns:Print(string.format("Searching |cff7fd693%d AH -> Vendor deal(s)|r capped below NPC sell price (buy anything that shows up & vendor it!).", #terms))
    return true
  else
    ns:Print("|cfff07a62Auctionator search error:|r " .. tostring(err))
    return false
  end
end

function ns:InitIntegrations()
  -- Only listen for AH closing so newly scanned Auctionator prices refresh our lightweight caches
  local f = CreateFrame("Frame")
  f:RegisterEvent("AUCTION_HOUSE_CLOSED")
  f:SetScript("OnEvent", function()
    ppNeedCache = nil
    ppNeedCacheAt = 0
    sellbackCache = nil
    sellbackCacheAt = 0
    if ns.InvalidateInventoryCache then
      ns:InvalidateInventoryCache()
    elseif ns.InvalidatePriceCache then
      ns:InvalidatePriceCache()
    end
  end)
end
