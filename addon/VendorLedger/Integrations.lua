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

function ns:GetBestSellbackPrice(itemId)
  local sell = ns:GetItemSellPrice(itemId)
  if sell and sell > 0 then return sell end
  local vendorCache = rawget(_G, "AUCTIONATOR_VENDOR_PRICE_CACHE")
  if type(vendorCache) == "table" then
    local cached = vendorCache[tostring(itemId)]
    if type(cached) == "number" and cached > 0 then
      return cached
    end
  end
  return nil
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

function ns:InitIntegrations()
  -- Only listen for AH closing so newly scanned Auctionator prices refresh our lightweight caches
  local f = CreateFrame("Frame")
  f:RegisterEvent("AUCTION_HOUSE_CLOSED")
  f:SetScript("OnEvent", function()
    ppNeedCache = nil
    ppNeedCacheAt = 0
    if ns.InvalidateInventoryCache then ns:InvalidateInventoryCache() end
  end)
end
