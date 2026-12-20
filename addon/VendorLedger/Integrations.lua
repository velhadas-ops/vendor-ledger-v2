local _, ns = ...

-- =========================================================================
-- Lightweight Read-Only Price & ProfPlanner Helpers (Integrations.lua)
-- =========================================================================
-- Zero AH UI clutter, zero full-DB scanning, zero shopping list side effects.
-- Purely feeds O(1) read-only data into BagOverlays, Inventory, Tooltips,
-- and Merchant highlights:
--   * Ledger Sniper / ForeverForge Horde-only material prices for DE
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

local DE_MIN_UNITS = {}
for _, id in pairs(DE_DUST) do DE_MIN_UNITS[id] = 3 end
for _, id in pairs(DE_ESSENCE) do DE_MIN_UNITS[id] = 2 end
for _, id in pairs(DE_SHARD) do DE_MIN_UNITS[id] = 1 end

local ESSENCE_PAIRS = {
  { DE_ESSENCE.lmagic, DE_ESSENCE.gmagic },
  { DE_ESSENCE.lastral, DE_ESSENCE.gastral },
  { DE_ESSENCE.lmystic, DE_ESSENCE.gmystic },
  { DE_ESSENCE.lnether, DE_ESSENCE.gnether },
  { DE_ESSENCE.leternal, DE_ESSENCE.geternal },
}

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

local HORDE_MAX_AGE = 86400
local deCache

local function positiveInt(n)
  return type(n) == "number" and n > 0 and n < math.huge and n == math.floor(n)
end

local function fresh(at, now)
  return positiveInt(at) and at <= now and now - at < HORDE_MAX_AGE
end

-- Match Ledger Sniper. Only visit the 24 material IDs. The active AH,
-- Auctionator imports and shared timestamps cannot establish Horde resale.
local function readMaterials(items, at, isForge)
  local prices, count = {}, 0
  for id, minimum in pairs(DE_MIN_UNITS) do
    local row = items[tostring(id)] or items[id]
    if type(row) == "table" then
      local price, units
      if isForge then
        if row.cheapAt == at then price, units = row.cheapRate, row.cheap end
        if not row.src and row.t == at and positiveInt(row.low) then
          price = positiveInt(price) and math.min(price, row.low) or row.low
          units = units or row.qty
        end
      else
        price, units = row.price, row.units
      end
      if positiveInt(price) and positiveInt(units) and units >= minimum then
        prices[id] = price
        count = count + 1
      end
    end
  end
  return prices, count
end

local function hordeMaterials()
  if not GetCurrentRegion or GetCurrentRegion() ~= 3 or not UnitFactionGroup
      or UnitFactionGroup("player") ~= "Horde" then return nil end
  local rules = Enum and Enum.GameRule
  if C_GameRules and C_GameRules.IsGameRuleActive and rules and rules.PvPRuleset then
    if not C_GameRules.IsGameRuleActive(rules.PvPRuleset)
        or (rules.RPRuleset and C_GameRules.IsGameRuleActive(rules.RPRuleset)) then return nil end
  end
  local now = time()
  local saved = type(LedgerSniperDB) == "table" and LedgerSniperDB.hordeScan
  if type(saved) ~= "table" or saved.market ~= "EU-PvP-Horde" or type(saved.items) ~= "table"
      or not fresh(saved.at, now) then saved = nil end
  local book = getForgeHordeBook(ForeverForgeAuction)
  if book and not fresh(book.ownFull, now) then book = nil end
  if not saved and not book then return nil end
  local cityAt, forgeAt = saved and saved.at or 0, book and book.ownFull or 0
  local cityItems, forgeItems = saved and saved.items, book and book.items
  if deCache and deCache.cityItems == cityItems and deCache.forgeItems == forgeItems
      and deCache.cityAt == cityAt and deCache.forgeAt == forgeAt then
    return deCache.prices
  end

  -- Use the newest complete snapshot. If both are partial, keep the one
  -- with more usable rows. Never fill gaps from a different snapshot.
  local prices, count = {}, 0
  if cityItems then prices, count = readMaterials(cityItems, cityAt, false) end
  if forgeItems and (count < 12 or forgeAt >= cityAt) then
    local other, otherCount = readMaterials(forgeItems, forgeAt, true)
    if (forgeAt >= cityAt and (otherCount >= 12 or otherCount >= count))
        or (count < 12 and otherCount > count) then prices = other end
  end
  for _, pair in ipairs(ESSENCE_PAIRS) do
    local lesser, greater = pair[1], pair[2]
    local l, g = prices[lesser], prices[greater]
    if g then prices[lesser] = math.min(l or math.huge, math.floor(g / 3)) end
    if l then prices[greater] = math.min(g or math.huge, l * 3) end
  end
  deCache = { cityItems = cityItems, forgeItems = forgeItems, cityAt = cityAt, forgeAt = forgeAt, prices = prices }
  return prices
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
  if not canDE or not outcomes then
    return nil, nil
  end

  local prices = hordeMaterials()
  if not prices then return nil, nil end
  local gross = 0
  for _, o in ipairs(outcomes) do
    local pct, matId, minQ, maxQ = o[1], o[2], o[3], o[4]
    if pct > 0 then
      local matPrice = prices[matId]
      if not matPrice or matPrice <= 0 then return nil, nil end
      local bonus = (salvagerOn and not DE_SHARD_IDS[matId]) and 0.5 or 0
      gross = gross + (pct / 100) * ((minQ + maxQ) / 2 + bonus) * matPrice
    end
  end
  return math.floor(gross * 95 / 100), { salvager = salvagerOn, source = "brackets" }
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
    deCache = nil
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
