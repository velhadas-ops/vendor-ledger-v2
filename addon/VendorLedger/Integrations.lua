local _, ns = ...

-- =========================================================================
-- Lightweight Read-Only Price & ProfPlanner Helpers (Integrations.lua)
-- =========================================================================
-- Zero AH UI clutter, zero full-DB scanning, zero shopping list side effects.
-- Purely feeds O(1) read-only data into BagOverlays, Inventory, Tooltips,
-- and Merchant highlights:
--   * Auctionator v1 Disenchant & Vendor price lookup
--   * ProfPlannerDB.needs O(1) cached map (protects leveling mats as KEEP/RT)
--   * Cache invalidation when Auction House closes after a scan
-- =========================================================================

local function getAuctionatorV1()
  if Auctionator and Auctionator.API and Auctionator.API.v1 then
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
  local db = Auctionator and Auctionator.Database and Auctionator.Database.db
  if type(db) == "table" then
    local hasAge = Auctionator.Database.GetPriceAge ~= nil
    local getInfo = (C_Item and C_Item.GetItemInfo) or GetItemInfo
    local bestById = {}
    for dbKey, entry in pairs(db) do
      -- Support both plain base item IDs ("10040") and random-suffix green keys ("10040:123" / "g:10040:...")
      local keyStr = tostring(dbKey)
      local itemId = tonumber(dbKey) or tonumber(keyStr:match("^(%d+):")) or tonumber(keyStr:match("^g:(%d+)"))
      if itemId and itemId > 0 and type(entry) == "table" and type(entry.m) == "number" and entry.m > 0 then
        -- Strictly use WoW client's true Sell Price (11th return of GetItemInfo) — NEVER vendor buy price!
        local name, _, quality, _, _, _, _, _, _, _, sellback
        if getInfo then
          name, _, quality, _, _, _, _, _, _, _, sellback = getInfo(itemId)
        end
        if type(sellback) == "number" and sellback > entry.m then
          local profit = sellback - entry.m
          if profit >= 25 then
            local age = hasAge and Auctionator.Database:GetPriceAge(dbKey) or 0
            if age == nil or age <= 1 then
              name = name or ns:GetItemNameSafe(itemId)
              if name then
                local prev = bestById[itemId]
                if not prev or entry.m < prev.ah then
                  bestById[itemId] = {
                    id = itemId,
                    name = name,
                    quality = quality or 1,
                    ah = entry.m,
                    sellback = sellback,
                    profit = profit,
                    roi = profit / entry.m
                  }
                end
              end
            end
          end
        end
      end
    end
    for _, rec in pairs(bestById) do
      table.insert(results, rec)
    end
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
    if ns.InvalidateCrateCache then ns:InvalidateCrateCache() end
    if ns.InvalidateWritCache then ns:InvalidateWritCache() end
    if ns.InvalidateInventoryCache then ns:InvalidateInventoryCache() end
  end)
end
