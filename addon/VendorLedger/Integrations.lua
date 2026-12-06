local _, ns = ...

-- =========================================================================
-- Auctionator + ProfPlanner Deep Integration Module
-- =========================================================================
-- 1. Auctionator v1 API:
--    - Live AH -> Vendor Sellback Sniper scanning Auctionator.Database.db
--    - 1-Click Shopping Lists (VL: Sellback Sniper, VL: ProfPlanner Mats,
--      VL: Cooldown Mats, VL: Rare Spawns) with exact names + maxPrice caps
--    - Live Disenchant price lookup for leveling crafts (AH vs DE vs Vendor)
--    - Compact AH Quick Bar anchored above AuctionFrame / AuctionHouseFrame
-- 2. ProfPlanner (ProfPlannerDB) Read-Only Bridge:
--    - Reads active leveling routes (ProfPlannerDB.needs[charKey])
--    - Computes live remaining leveling cost + vendor-cheaper savings
--    - Flags "Buy extra & flip!" items when a route mat is also a vendor flip
--    - Feeds ProfPlannerDB.vendorPrices into tooltip & flip helpers
-- =========================================================================

local function getAuctionatorV1()
  if Auctionator and Auctionator.API and Auctionator.API.v1 then
    return Auctionator.API.v1
  end
  return nil
end

function ns:HasAuctionatorShopping()
  local api = getAuctionatorV1()
  return api ~= nil and type(api.CreateShoppingList) == "function"
end

function ns:HasProfPlanner()
  return type(ProfPlannerDB) == "table"
end

function ns:IsAuctionHouseOpen()
  return (AuctionFrame and AuctionFrame:IsShown()) or (AuctionHouseFrame and AuctionHouseFrame:IsShown()) or false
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

function ns:GetDisenchantPrice(itemId)
  local api = getAuctionatorV1()
  if not api or not api.GetDisenchantPriceByItemID or type(itemId) ~= "number" or itemId <= 0 then
    return nil
  end
  local ok, val = pcall(api.GetDisenchantPriceByItemID, ns.ADDON_NAME, itemId)
  if ok and type(val) == "number" and val > 0 then
    return math.floor(val)
  end
  return nil
end

function ns:GetAuctionAgeDays(itemId)
  local api = getAuctionatorV1()
  if not api or not api.GetAuctionAgeByItemID or type(itemId) ~= "number" or itemId <= 0 then
    return nil
  end
  local ok, days = pcall(api.GetAuctionAgeByItemID, ns.ADDON_NAME, itemId)
  if ok and type(days) == "number" then
    return days
  end
  return nil
end

-- Pull vendor sellback price from WoW client OR Auctionator's vendor price cache.
function ns:GetBestSellbackPrice(itemId)
  local sell = ns:GetItemSellPrice(itemId)
  if sell and sell > 0 then return sell end
  local api = getAuctionatorV1()
  if api and api.GetVendorPriceByItemID then
    local ok, cached = pcall(api.GetVendorPriceByItemID, ns.ADDON_NAME, itemId)
    if ok and type(cached) == "number" and cached > 0 then
      return cached
    end
  end
  return nil
end

-- Pull vendor purchase price from VendorLedger Data OR ProfPlannerDB.vendorPrices.
function ns:GetBestVendorBuy(itemId)
  if ns.Data and ns.Data.Vendors and ns.Data.Vendors[itemId] then
    local v = ns.Data.Vendors[itemId]
    return ns:EffectiveVendorCost(v.price), v.vendor, v.zone, v.x, v.y, v.mapId, v.limited
  end
  if ns.Data and ns.Data.RareSpawnsById and ns.Data.RareSpawnsById[itemId] then
    local r = ns.Data.RareSpawnsById[itemId]
    return ns:EffectiveVendorCost(r.cost), r.vendor, r.zone, r.x, r.y, r.mapId, true
  end
  if type(ProfPlannerDB) == "table" and type(ProfPlannerDB.vendorPrices) == "table" then
    local ppPrice = ProfPlannerDB.vendorPrices[itemId]
    if type(ppPrice) == "number" and ppPrice > 0 then
      return ppPrice, "Vendor (ProfPlanner)", "", nil, nil, 0, false
    end
  end
  return nil
end

-- Build a clean Auctionator search string (exact match, optional maxPrice & quantity).
local function buildSearchTerm(api, name, maxPrice, quantity)
  if type(name) ~= "string" or name == "" then return nil end
  local cleaned = name:gsub('["%;%^]', "")
  if cleaned == "" then return nil end
  if api and api.ConvertToSearchString then
    local term = {
      searchString = cleaned,
      isExact = true,
      categoryKey = "",
    }
    if type(maxPrice) == "number" and maxPrice > 0 then
      term.maxPrice = math.floor(maxPrice)
    end
    if type(quantity) == "number" and quantity > 0 then
      term.quantity = math.floor(quantity)
    end
    local ok, s = pcall(api.ConvertToSearchString, ns.ADDON_NAME, term)
    if ok and type(s) == "string" and s ~= "" then
      return s
    end
  end
  return '"' .. cleaned .. '"'
end

-- Run an instant Auctionator search when at the AH (uses temporary MultiSearchAdvanced
-- so we never clutter the user's saved Shopping Lists sidebar!), or saves a named list
-- if clicked while away from the AH.
function ns:PushAuctionatorList(listName, entries)
  local api = getAuctionatorV1()
  if not api then
    ns:Print("|cfff07a62Auctionator v1 API not found.|r Make sure Auctionator is enabled.")
    return false, 0
  end

  local advancedTerms = {}
  local searchStrings = {}
  local seen = {}
  for _, e in ipairs(entries or {}) do
    local name = e.name or (e.id and ns:GetItemNameSafe(e.id))
    if type(name) == "string" and name ~= "" then
      local cleaned = name:gsub('["%;%^]', "")
      if cleaned ~= "" and not seen[cleaned] then
        seen[cleaned] = true
        local term = {
          searchString = cleaned,
          isExact = true,
          categoryKey = ""
        }
        if type(e.maxPrice) == "number" and e.maxPrice > 0 then
          term.maxPrice = math.floor(e.maxPrice)
        end
        if type(e.quantity) == "number" and e.quantity > 0 then
          term.quantity = math.floor(e.quantity)
        end
        table.insert(advancedTerms, term)
        local str = buildSearchTerm(api, cleaned, e.maxPrice, e.quantity)
        if str then table.insert(searchStrings, str) end
      end
    end
  end

  if #advancedTerms == 0 then
    ns:Print("Nothing to search in Auctionator for |cfff3c95f" .. tostring(listName) .. "|r.")
    return false, 0
  end

  -- Clean up legacy permanent "VL: Rare Spawns" clutter if present
  if Auctionator and Auctionator.Shopping and Auctionator.Shopping.ListManager then
    pcall(function()
      if Auctionator.Shopping.ListManager:GetIndexForName("VL: Rare Spawns") then
        Auctionator.Shopping.ListManager:Delete("VL: Rare Spawns")
      end
    end)
  end

  -- At the AH: use clean temporary MultiSearchAdvanced (no permanent sidebar clutter!)
  if ns:IsAuctionHouseOpen() and type(api.MultiSearchAdvanced) == "function" then
    local ok, err = pcall(api.MultiSearchAdvanced, ns.ADDON_NAME, advancedTerms)
    if ok then
      ns:Print(string.format("Searching |cfff3c95f%s|r (%d items — temporary search, no list clutter).", listName, #advancedTerms))
      return true, #advancedTerms
    else
      ns:Print("|cfff07a62Auctionator search error:|r " .. tostring(err))
    end
  end

  -- Away from AH: save as a Shopping List so it's ready when you walk to the AH
  if type(api.CreateShoppingList) == "function" then
    local ok, err = pcall(api.CreateShoppingList, ns.ADDON_NAME, listName, searchStrings)
    if not ok then
      ns:Print("|cfff07a62Auctionator rejected list:|r " .. tostring(err))
      return false, 0
    end
    ns:Print(string.format("Saved Auctionator list |cfff3c95f%s|r (%d items). Open the AH -> Shopping tab to run it.", listName, #searchStrings))
    return true, #searchStrings
  end
  return false, 0
end

-- Cached sellback scan (avoids iterating thousands of Auctionator DB keys repeatedly)
local sellbackCache = nil
local sellbackCacheAt = 0

function ns:InvalidateMarketCaches()
  sellbackCache = nil
  sellbackCacheAt = 0
  if ns.InvalidateInventoryCache then ns:InvalidateInventoryCache() end
end

-- Instant AH -> Vendor Sellback Sniper (0% AH cut: buy off AH, vendor right away!).
function ns:ScanSellbackSnipes(maxAgeDays, limit, forceRefresh)
  local now = GetTime()
  if not forceRefresh and sellbackCache and (now - sellbackCacheAt) < 60 then
    if limit and #sellbackCache > limit then
      local trimmed = {}
      for i = 1, limit do trimmed[i] = sellbackCache[i] end
      return trimmed
    end
    return sellbackCache
  end

  local results = {}
  if not (Auctionator and Auctionator.Database and type(Auctionator.Database.db) == "table") then
    return results
  end
  local ageLimit = maxAgeDays or 1
  local minProfit = 25 -- at least 25c net instant profit
  local vendorCache = rawget(_G, "AUCTIONATOR_VENDOR_PRICE_CACHE")
  for dbKey, entry in pairs(Auctionator.Database.db) do
    local itemId = tonumber(dbKey)
    if itemId and itemId > 0 and type(entry) == "table" and type(entry.m) == "number" and entry.m > 0 then
      -- Fast path: check Auctionator vendor cache directly before calling GetItemInfo (zero pcall overhead!)
      local sellback = (type(vendorCache) == "table" and vendorCache[dbKey]) or nil
      if not sellback and C_Item and C_Item.GetItemInfo then
        local _, _, _, _, _, _, _, _, _, _, sp = C_Item.GetItemInfo(itemId)
        sellback = sp
      end
      if type(sellback) == "number" and sellback > entry.m then
        local profit = sellback - entry.m
        if profit >= minProfit then
          local age = ns:GetAuctionAgeDays(itemId)
          if age == nil or age <= ageLimit then
            local name = ns:GetItemNameSafe(itemId)
            if name then
              table.insert(results, {
                id = itemId,
                name = name,
                ah = entry.m,
                sellback = sellback,
                profit = profit,
                age = age or 0
              })
            end
          end
        end
      end
    end
  end
  table.sort(results, function(a, b)
    if a.profit ~= b.profit then return a.profit > b.profit end
    return a.name < b.name
  end)
  sellbackCache = results
  sellbackCacheAt = now
  if limit and #results > limit then
    local trimmed = {}
    for i = 1, limit do trimmed[i] = results[i] end
    return trimmed
  end
  return results
end

function ns:SendSellbacksToAuctionator()
  -- Cap to top 15 best instant sellbacks so the AH search finishes fast
  local snipes = ns:ScanSellbackSnipes(1, 15, true)
  if #snipes == 0 then
    ns:Print("No fresh AH -> Vendor sellback snipes found. Run an |cfff3c95fAuctionator Full Scan|r first.")
    return
  end
  local entries = {}
  for _, s in ipairs(snipes) do
    table.insert(entries, {
      id = s.id,
      name = s.name,
      maxPrice = math.max(1, s.sellback - 1)
    })
  end
  ns:PushAuctionatorList("VL: Sellback Sniper", entries)
end

-- =========================================================================
-- ProfPlanner (ProfPlannerDB) Live Route & Profit Bridge
-- =========================================================================

local function findAllProfPlannerRoutes()
  local routes = {}
  if type(ProfPlannerDB) ~= "table" or type(ProfPlannerDB.needs) ~= "table" then
    return routes
  end
  local myName = (UnitName("player") or ""):lower()

  for charKey, tbl in pairs(ProfPlannerDB.needs) do
    if type(charKey) == "string" and type(tbl) == "table" then
      local charName = charKey:match("^(.-)%-") or charKey
      local isMe = (charName:lower() == myName)
      for prof, plan in pairs(tbl) do
        if type(plan) == "table" and (type(plan.items) == "table" or type(plan.ahPatterns) == "table") then
          local hasAny = false
          if type(plan.items) == "table" then
            for _, e in pairs(plan.items) do
              if type(e) == "table" and ((e.buy or 0) > 0 or (e.stepNeed or 0) > 0) and not e.craft then
                hasAny = true
                break
              end
            end
          end
          if not hasAny and type(plan.ahPatterns) == "table" and #plan.ahPatterns > 0 then
            hasAny = true
          end
          if hasAny then
            table.insert(routes, {
              id = charKey .. "::" .. prof,
              charKey = charKey,
              charName = charName,
              isMe = isMe,
              prof = prof,
              skill = tonumber(plan.skill) or 0,
              target = tonumber(plan.target) or 0,
              step = plan.step,
              plan = plan
            })
          end
        end
      end
    end
  end

  -- Sort: current character's routes first, primary crafting profs before First Aid/Cooking, then alpha
  local secondary = { ["First Aid"] = true, ["Cooking"] = true }
  table.sort(routes, function(a, b)
    if a.isMe ~= b.isMe then return a.isMe end
    local as = secondary[a.prof] and 1 or 0
    local bs = secondary[b.prof] and 1 or 0
    if as ~= bs then return as < bs end
    if a.charName ~= b.charName then return a.charName < b.charName end
    return a.prof < b.prof
  end)
  return routes
end

local function getLiveOwnedCount(itemId)
  if C_Item and C_Item.GetItemCount then
    return tonumber(C_Item.GetItemCount(itemId, true)) or 0
  elseif GetItemCount then
    return tonumber(GetItemCount(itemId, true)) or 0
  end
  return 0
end

-- Expose list of available ProfPlanner routes (this char first, or all chars if on a bank alt).
function ns:GetProfPlannerRoutes()
  local all = findAllProfPlannerRoutes()
  local mine = {}
  for _, r in ipairs(all) do
    if r.isMe then table.insert(mine, r) end
  end
  -- If this character has routes, show theirs first PLUS alts after; if bank alt, show all alts!
  return all, (#mine > 0)
end

-- O(1) cached ProfPlanner item-need map (rebuilt at most once every 10 seconds!)
local ppNeedCache = nil
local ppNeedCacheAt = 0

local function getMyProfPlannerNeedMap()
  local now = GetTime()
  if ppNeedCache and (now - ppNeedCacheAt) < 10 then
    return ppNeedCache
  end
  local map = {}
  if type(ProfPlannerDB) == "table" and type(ProfPlannerDB.needs) == "table" then
    local myName = (UnitName("player") or ""):lower()
    for charKey, tbl in pairs(ProfPlannerDB.needs) do
      if type(charKey) == "string" and type(tbl) == "table" then
        local charName = (charKey:match("^(.-)%-") or charKey):lower()
        if charName == myName then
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
    end
  end
  ppNeedCache = map
  ppNeedCacheAt = now
  return map
end

-- Quick O(1) lookup: is itemId needed by ANY active ProfPlanner route on this character?
function ns:GetProfPlannerNeedForItem(itemId)
  if not itemId then return nil end
  return getMyProfPlannerNeedMap()[itemId]
end

-- Classic intermediate crafts: when crafting from raw mats is cheaper than buying
-- the finished intermediate (e.g. 5x Mageweave Cloth -> 1x Bolt of Mageweave),
-- Vendor Ledger automatically switches the buy plan to the raw mat and shows your savings!
local CRAFT_INTERMEDIATES = {
  -- Tailoring Bolts
  [2996]  = { prof = "Tailoring",      rawId = 2589,  rawName = "Linen Cloth",          qty = 2 }, -- Bolt of Linen Cloth
  [2997]  = { prof = "Tailoring",      rawId = 2592,  rawName = "Wool Cloth",           qty = 3 }, -- Bolt of Woolen Cloth
  [4305]  = { prof = "Tailoring",      rawId = 4306,  rawName = "Silk Cloth",           qty = 4 }, -- Bolt of Silk Cloth
  [4339]  = { prof = "Tailoring",      rawId = 4338,  rawName = "Mageweave Cloth",      qty = 5 }, -- Bolt of Mageweave
  [14048] = { prof = "Tailoring",      rawId = 14047, rawName = "Runecloth",            qty = 5 }, -- Bolt of Runecloth
  -- Engineering Blasting Powders
  [4357]  = { prof = "Engineering",    rawId = 2835,  rawName = "Rough Stone",          qty = 1 }, -- Rough Blasting Powder
  [4364]  = { prof = "Engineering",    rawId = 2836,  rawName = "Coarse Stone",         qty = 1 }, -- Coarse Blasting Powder
  [4377]  = { prof = "Engineering",    rawId = 2838,  rawName = "Heavy Stone",          qty = 1 }, -- Heavy Blasting Powder
  [10505] = { prof = "Engineering",    rawId = 7912,  rawName = "Solid Stone",          qty = 2 }, -- Solid Blasting Powder
  [15992] = { prof = "Engineering",    rawId = 12365, rawName = "Dense Stone",          qty = 2 }, -- Dense Blasting Powder
  -- Blacksmithing Grinding Stones
  [3470]  = { prof = "Blacksmithing",  rawId = 2835,  rawName = "Rough Stone",          qty = 2 }, -- Rough Grinding Stone
  [3478]  = { prof = "Blacksmithing",  rawId = 2836,  rawName = "Coarse Stone",         qty = 2 }, -- Coarse Grinding Stone
  [3486]  = { prof = "Blacksmithing",  rawId = 2838,  rawName = "Heavy Stone",          qty = 3 }, -- Heavy Grinding Stone
  [7966]  = { prof = "Blacksmithing",  rawId = 7912,  rawName = "Solid Stone",          qty = 4 }, -- Solid Grinding Stone
  [12644] = { prof = "Blacksmithing",  rawId = 12365, rawName = "Dense Stone",          qty = 4 }, -- Dense Grinding Stone
  -- Leatherworking Leather Conversions
  [2318]  = { prof = "Leatherworking", rawId = 2934,  rawName = "Ruined Leather Scraps", qty = 3 }, -- Light Leather
  [2319]  = { prof = "Leatherworking", rawId = 2318,  rawName = "Light Leather",        qty = 4 }, -- Medium Leather
  [4234]  = { prof = "Leatherworking", rawId = 2319,  rawName = "Medium Leather",       qty = 5 }, -- Heavy Leather
  [4304]  = { prof = "Leatherworking", rawId = 4234,  rawName = "Heavy Leather",        qty = 6 }, -- Thick Leather
  [8170]  = { prof = "Leatherworking", rawId = 4304,  rawName = "Thick Leather",        qty = 6 }, -- Rugged Leather
}

-- Build shopping rows for ONE selected route (or all if selectedRouteId == nil),
-- with scope = "step" (current recipe only) or "milestone" (full target skill).
function ns:GetProfPlannerRouteDetail(selectedRouteId, scope)
  scope = scope or "milestone"
  local craftMatsEnabled = (VendorLedgerDB == nil) or (VendorLedgerDB.craftIntermediates ~= false)
  local routes = findAllProfPlannerRoutes()
  local detail = {
    installed = ns:HasProfPlanner(),
    routes = routes,
    selected = nil,
    scope = scope,
    hasStepItems = false,
    mats = {},
    stepCost = 0,
    milestoneCost = 0,
    totalCost = 0,
    vendorSavings = 0,
    craftSavings = 0,
    ahCount = 0,
    vendorCount = 0,
    unpricedCount = 0,
    flipBonusCount = 0
  }
  if #routes == 0 then return detail end

  -- Resolve selected route (default to first route = current char's primary crafting prof)
  for _, r in ipairs(routes) do
    if r.id == selectedRouteId then
      detail.selected = r
      break
    end
  end
  if not detail.selected then
    detail.selected = routes[1]
  end

  local rt = detail.selected
  local plan = rt.plan
  local matById = {}

  local function addOrMergeRow(row)
    local ex = matById[row.id]
    if ex then
      ex.need = ex.need + row.need
      ex.buy = math.max(0, ex.need - ex.have)
      ex.lineCost = ex.unitCost * ex.buy
      ex.craftSavings = (ex.craftSavings or 0) + (row.craftSavings or 0)
      if row.craftNote and not ex.craftNote then ex.craftNote = row.craftNote end
      if row.isStep then ex.isStep = true end
      return
    end
    matById[row.id] = row
    table.insert(detail.mats, row)
  end

  if type(plan.items) == "table" then
    for itemId, e in pairs(plan.items) do
      if type(e) == "table" and not e.craft then
        local totalNeed = tonumber(e.need) or 0
        local fullBuy = tonumber(e.buy) or 0
        local stepNeed = tonumber(e.stepNeed) or 0
        local liveHave = rt.isMe and getLiveOwnedCount(itemId) or math.max(0, totalNeed - fullBuy)

        -- Calculate accurate live remaining to buy for both Milestone and Current Step
        local milestoneBuy = rt.isMe and math.max(0, totalNeed - liveHave) or fullBuy
        local stepBuy = stepNeed > 0 and math.max(0, stepNeed - liveHave) or 0
        if stepNeed > 0 then detail.hasStepItems = true end

        local ah = ns:GetAHPrice(itemId)
        local vCost, vName, vZone, vx, vy, vMapId, vLimited = ns:GetBestVendorBuy(itemId)
        local useVendor = vCost ~= nil and (ah == nil or vCost <= ah)
        local unitCost = useVendor and vCost or (ah or 0)

        -- Evaluate Craft-vs-Buy for intermediates (e.g. 5x Mageweave Cloth -> 1x Bolt of Mageweave)
        local craftDef = craftMatsEnabled and CRAFT_INTERMEDIATES[itemId] or nil
        if craftDef and craftDef.prof ~= rt.prof then craftDef = nil end

        local function evalCraftOrDirect(qtyToAcquire)
          if not craftDef or qtyToAcquire <= 0 then
            return false, unitCost * qtyToAcquire, 0, 0, 0, 0
          end
          local rawAh = ns:GetAHPrice(craftDef.rawId)
          local rawVCost = ns:GetBestVendorBuy(craftDef.rawId)
          local rawUnit = (rawVCost and (not rawAh or rawVCost <= rawAh)) and rawVCost or (rawAh or 0)
          if rawUnit <= 0 then
            return false, unitCost * qtyToAcquire, 0, 0, 0, 0
          end
          local rawNeed = qtyToAcquire * craftDef.qty
          local rawHave = rt.isMe and getLiveOwnedCount(craftDef.rawId) or 0
          local rawBuy = math.max(0, rawNeed - rawHave)
          local craftTotalCost = rawBuy * rawUnit
          local directTotalCost = qtyToAcquire * unitCost
          -- Recommend crafting if raw mats cost less than buying finished intermediates (or we have no finished AH price)
          if directTotalCost == 0 or craftTotalCost < directTotalCost then
            local saved = math.max(0, directTotalCost - craftTotalCost)
            return true, craftTotalCost, saved, rawNeed, rawHave, rawBuy, rawUnit
          end
          return false, directTotalCost, 0, 0, 0, 0, 0
        end

        local _, stepEffectiveCost = evalCraftOrDirect(stepBuy)
        local _, mileEffectiveCost = evalCraftOrDirect(milestoneBuy)
        detail.stepCost = detail.stepCost + stepEffectiveCost
        detail.milestoneCost = detail.milestoneCost + mileEffectiveCost

        local wantNeed = (scope == "step") and stepNeed or totalNeed
        local wantBuy = (scope == "step") and stepBuy or milestoneBuy

        if wantNeed > 0 and (scope ~= "step" or stepNeed > 0) then
          local useCraft, effCost, craftSaved, rawNeed, rawHave, rawBuy, rawUnit = evalCraftOrDirect(wantBuy)
          if useCraft then
            local finishedName = ns:GetItemNameSafe(itemId) or ("Item #" .. tostring(itemId))
            local rawName = ns:GetItemNameSafe(craftDef.rawId) or craftDef.rawName
            local rawAh = ns:GetAHPrice(craftDef.rawId)
            local rawVCost, rawVName, rawVZone, rvx, rvy, rvMapId = ns:GetBestVendorBuy(craftDef.rawId)
            local rawUseVendor = rawVCost ~= nil and (rawAh == nil or rawVCost <= rawAh)

            detail.craftSavings = detail.craftSavings + craftSaved
            addOrMergeRow({
              id = craftDef.rawId,
              name = rawName,
              have = rawHave,
              need = rawNeed,
              buy = rawBuy,
              ah = rawAh,
              vCost = rawVCost,
              vName = rawVName,
              vZone = rawVZone,
              vx = rvx,
              vy = rvy,
              vMapId = rvMapId,
              useVendor = rawUseVendor,
              unitCost = rawUnit,
              lineCost = effCost,
              vendorSaving = 0,
              flipProfit = nil,
              craftSavings = craftSaved,
              craftNote = string.format("Craft %d %s (x%d ea)", wantBuy, finishedName, craftDef.qty),
              isStep = (stepNeed > 0)
            })
          else
            local lineCost = unitCost * wantBuy
            local vendorSaving = (useVendor and ah and ah > vCost and wantBuy > 0) and ((ah - vCost) * wantBuy) or 0
            local flipProfit = (vCost and not vLimited and ah) and (math.floor(ah * 0.95) - vCost) or nil
            if flipProfit and flipProfit < 300 then flipProfit = nil end

            if flipProfit then detail.flipBonusCount = detail.flipBonusCount + 1 end
            detail.vendorSavings = detail.vendorSavings + vendorSaving

            addOrMergeRow({
              id = itemId,
              name = ns:GetItemNameSafe(itemId) or ("Item #" .. tostring(itemId)),
              have = liveHave,
              need = wantNeed,
              buy = wantBuy,
              stepNeed = stepNeed,
              stepBuy = stepBuy,
              fullBuy = milestoneBuy,
              ah = ah,
              vCost = vCost,
              vName = vName,
              vZone = vZone,
              vx = vx,
              vy = vy,
              vMapId = vMapId,
              useVendor = useVendor,
              unitCost = unitCost,
              lineCost = lineCost,
              vendorSaving = vendorSaving,
              flipProfit = flipProfit,
              craftSavings = 0,
              isStep = (stepNeed > 0)
            })
          end
        end
      end
    end
  end

  -- Include AH recipes/patterns for Milestone view
  if scope ~= "step" and type(plan.ahPatterns) == "table" then
    for _, p in ipairs(plan.ahPatterns) do
      if p.itemID and not matById[p.itemID] then
        local ah = ns:GetAHPrice(p.itemID)
        local vCost, vName, vZone, vx, vy, vMapId = ns:GetBestVendorBuy(p.itemID)
        local useVendor = vCost ~= nil and (ah == nil or vCost <= ah)
        local unitCost = useVendor and vCost or (ah or 0)
        local liveHave = rt.isMe and getLiveOwnedCount(p.itemID) or 0
        local buyQty = liveHave > 0 and 0 or 1
        detail.milestoneCost = detail.milestoneCost + (unitCost * buyQty)
        addOrMergeRow({
          id = p.itemID,
          name = ns:GetItemNameSafe(p.itemID) or (p.recipe and ("Recipe: " .. tostring(p.recipe)) or ("Recipe #" .. tostring(p.itemID))),
          have = liveHave,
          need = 1,
          buy = buyQty,
          ah = ah,
          vCost = vCost,
          vName = vName,
          vZone = vZone,
          vx = vx,
          vy = vy,
          vMapId = vMapId,
          useVendor = useVendor,
          unitCost = unitCost,
          lineCost = unitCost * buyQty,
          vendorSaving = 0,
          flipProfit = nil,
          craftSavings = 0,
          isRecipe = true,
          isStep = false
        })
      end
    end
  end

  -- Recalculate AH/NPC/unpriced counts after merging any crafted intermediates
  detail.ahCount, detail.vendorCount, detail.unpricedCount = 0, 0, 0
  for _, m in ipairs(detail.mats) do
    if m.buy > 0 then
      if (m.unitCost or 0) <= 0 then
        detail.unpricedCount = detail.unpricedCount + 1
      end
      if m.useVendor then detail.vendorCount = detail.vendorCount + 1
      else detail.ahCount = detail.ahCount + 1 end
    end
  end

  detail.totalCost = (scope == "step") and detail.stepCost or detail.milestoneCost

  -- Sort: items you still need to BUY first, then Current Step items first, then Buy Extra Flips, then highest cost
  table.sort(detail.mats, function(a, b)
    local aNeed = a.buy > 0 and 1 or 0
    local bNeed = b.buy > 0 and 1 or 0
    if aNeed ~= bNeed then return aNeed > bNeed end
    local aStep = a.isStep and 1 or 0
    local bStep = b.isStep and 1 or 0
    if aStep ~= bStep then return aStep > bStep end
    local aFlip = a.flipProfit and 1 or 0
    local bFlip = b.flipProfit and 1 or 0
    if aFlip ~= bFlip then return aFlip > bFlip end
    if a.lineCost ~= b.lineCost then return a.lineCost > b.lineCost end
    return a.name < b.name
  end)

  return detail
end

function ns:SendProfPlannerMatsToAuctionator(selectedRouteId, scope)
  local detail = ns:GetProfPlannerRouteDetail(selectedRouteId, scope)
  if not detail.installed then
    ns:Print("ProfPlanner is not loaded. Enable |cfff3c95fProfPlanner|r and open your profession window once.")
    return
  end
  if not detail.selected then
    ns:Print("No ProfPlanner route saved yet. Open your profession window once so ProfPlanner plans your route.")
    return
  end
  local rt = detail.selected
  local entries = {}
  local skippedVendor = 0
  local summaryParts = {}
  for _, m in ipairs(detail.mats) do
    if m.buy > 0 then
      if m.useVendor then
        skippedVendor = skippedVendor + 1
      else
        local cap = m.ah and math.floor(m.ah * 1.15) or nil
        table.insert(entries, {
          id = m.id,
          name = m.name,
          quantity = m.buy,
          maxPrice = cap
        })
        if #summaryParts < 5 then
          table.insert(summaryParts, m.name .. " x" .. m.buy)
        end
      end
    end
  end
  if #entries == 0 then
    if skippedVendor > 0 then
      ns:Print(string.format("%s: all %d needed items are cheaper at NPC vendors — click |cfff3c95fPin NPC|r in /vl instead of buying on AH!", rt.prof, skippedVendor))
    else
      ns:Print(string.format("%s: you already have all needed mats for this %s!", rt.prof, scope == "step" and "step" or "milestone"))
    end
    return
  end
  local scopeLabel = (scope == "step") and "Step" or tostring(rt.target)
  local listName = "VL: " .. rt.prof .. " (" .. scopeLabel .. ")"
  local ok = ns:PushAuctionatorList(listName, entries)
  if ok then
    ns:Print("|cff7ec8e3Queued:|r " .. table.concat(summaryParts, ", ") .. (#entries > 5 and (", +" .. (#entries - 5) .. " more") or ""))
    if skippedVendor > 0 then
      ns:Print(string.format("|cff7fd693Saved gold:|r Left out %d vendor-cheaper item(s) — buy those from NPCs.", skippedVendor))
    end
  end
end

function ns:SendCooldownMatsToAuctionator(cd)
  if not cd or type(cd.mats) ~= "table" then return end
  local entries = {}
  for _, m in ipairs(cd.mats) do
    local itemId, qty = m[1], m[2]
    local ah = ns:GetAHPrice(itemId)
    table.insert(entries, {
      id = itemId,
      name = ns:GetItemNameSafe(itemId),
      quantity = qty,
      maxPrice = ah and math.floor(ah * 1.15) or nil
    })
  end
  ns:PushAuctionatorList("VL: " .. cd.name, entries)
end

function ns:SendRareSpawnsToAuctionator()
  local entries = {}
  for _, r in ipairs(ns.Data.RareSpawns or {}) do
    local buy = ns:EffectiveVendorCost(r.cost)
    -- Only snipe rare recipes on AH if listed below 1.5x vendor cost (or 5g cap for super-rare ones)
    local maxBid = math.max(buy * 2, 10000)
    table.insert(entries, {
      id = r.id,
      name = r.name,
      maxPrice = maxBid
    })
  end
  ns:PushAuctionatorList("VL: Rare Spawns", entries)
end

-- =========================================================================
-- Compact Quick-Action Bar docked above the Auction House frame
-- =========================================================================

local ahBar = nil

local function ensureAHQuickBar()
  local parent = (AuctionFrame and AuctionFrame:IsShown() and AuctionFrame)
    or (AuctionHouseFrame and AuctionHouseFrame:IsShown() and AuctionHouseFrame)
    or AuctionFrame or AuctionHouseFrame
  if not parent then return nil end

  if not ahBar then
    ahBar = CreateFrame("Frame", "VendorLedgerAHBar", parent, "BackdropTemplate")
    ahBar:SetSize(412, 32)
    ahBar:SetBackdrop({
      bgFile = "Interface\\Buttons\\WHITE8X8",
      edgeFile = "Interface\\Buttons\\WHITE8X8",
      edgeSize = 1,
      insets = { left = 1, right = 1, top = 1, bottom = 1 }
    })
    ahBar:SetBackdropColor(0.06, 0.08, 0.11, 0.96)
    ahBar:SetBackdropBorderColor(0.82, 0.68, 0.41, 0.7)

    local lbl = ahBar:CreateFontString(nil, "OVERLAY", "GameFontNormalSmall")
    lbl:SetPoint("LEFT", 10, 0)
    lbl:SetText("|cfff3c95fVendor Ledger|r")

    local function makeAHBtn(text, width, anchorTo, xOff, onClick, tipTitle, tipDesc)
      local b = CreateFrame("Button", nil, ahBar, "BackdropTemplate")
      b:SetSize(width, 22)
      b:SetPoint("LEFT", anchorTo, "RIGHT", xOff, 0)
      b:SetBackdrop({
        bgFile = "Interface\\Buttons\\WHITE8X8",
        edgeFile = "Interface\\Buttons\\WHITE8X8",
        edgeSize = 1,
        insets = { left = 1, right = 1, top = 1, bottom = 1 }
      })
      b:SetBackdropColor(0.11, 0.15, 0.20, 0.95)
      b:SetBackdropBorderColor(0.66, 0.73, 0.81, 0.30)
      local t = b:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
      t:SetPoint("CENTER")
      t:SetText(text)
      b:SetScript("OnEnter", function(self)
        self:SetBackdropBorderColor(0.95, 0.79, 0.37, 0.9)
        if tipTitle then
          GameTooltip:SetOwner(self, "ANCHOR_TOP")
          GameTooltip:AddLine("|cfff3c95f" .. tipTitle .. "|r")
          GameTooltip:AddLine(tipDesc, 1, 1, 1, true)
          GameTooltip:Show()
        end
      end)
      b:SetScript("OnLeave", function(self)
        self:SetBackdropBorderColor(0.66, 0.73, 0.81, 0.30)
        GameTooltip:Hide()
      end)
      b:SetScript("OnClick", onClick)
      return b
    end

    local b1 = makeAHBtn(
      "|cff7fd693Snipe Sellbacks|r", 112, lbl, 10,
      function() ns:SendSellbacksToAuctionator() end,
      "Instant 0%-Cut Sellback Sniper",
      "Searches ONLY items listed cheaper than NPC vendor sellback. Buy them and sell straight to any vendor for instant profit!"
    )
    local b2 = makeAHBtn(
      "|cfff3c95fSell Bag Profits|r", 108, b1, 6,
      function()
        if AuctionatorTabs_Selling and AuctionatorTabs_Selling.Click then
          pcall(AuctionatorTabs_Selling.Click, AuctionatorTabs_Selling)
        end
        if ns.OpenBagsFiltered then
          ns:OpenBagsFiltered("AH")
        else
          ns:OpenTab("bags")
        end
      end,
      "Sell Your Profitable Bag Items",
      "Switches to Auctionator Selling tab and opens your Bag & Bank list filtered to items that make more gold on AH than at NPC vendors."
    )
    makeAHBtn(
      "Open /vl", 68, b2, 6,
      function() ns:ToggleUI() end,
      "Open Vendor Ledger",
      "Open the full dashboard: Bag & Bank analyzer, ProfPlanner shopping, Rare Vendor /way routes, Vendor Flips, and Gold Goal."
    )
  end

  ahBar:SetParent(parent)
  ahBar:ClearAllPoints()
  ahBar:SetPoint("BOTTOMRIGHT", parent, "TOPRIGHT", 0, 2)
  ahBar:Show()
  return ahBar
end

function ns:InitIntegrations()
  local f = CreateFrame("Frame")
  f:RegisterEvent("AUCTION_HOUSE_SHOW")
  f:RegisterEvent("AUCTION_HOUSE_CLOSED")
  f:SetScript("OnEvent", function(_, event)
    if event == "AUCTION_HOUSE_SHOW" then
      C_Timer.After(0.15, function()
        ensureAHQuickBar()
      end)
    elseif event == "AUCTION_HOUSE_CLOSED" then
      if ahBar then ahBar:Hide() end
      ns:InvalidateMarketCaches()
    end
  end)
end
