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

-- Push a named Shopping List into Auctionator (auto-searches immediately if AH is open!).
function ns:PushAuctionatorList(listName, entries)
  local api = getAuctionatorV1()
  if not api or not api.CreateShoppingList then
    ns:Print("|cfff07a62Auctionator v1 Shopping List API not found.|r Make sure Auctionator is enabled.")
    return false, 0
  end
  local searchStrings = {}
  local seen = {}
  for _, e in ipairs(entries or {}) do
    local name = e.name or (e.id and ns:GetItemNameSafe(e.id))
    if name and not seen[name] then
      seen[name] = true
      local str = buildSearchTerm(api, name, e.maxPrice, e.quantity)
      if str then
        table.insert(searchStrings, str)
      end
    end
  end
  if #searchStrings == 0 then
    ns:Print("Nothing to send to Auctionator for |cfff3c95f" .. tostring(listName) .. "|r.")
    return false, 0
  end
  local ok, err = pcall(api.CreateShoppingList, ns.ADDON_NAME, listName, searchStrings)
  if not ok then
    ns:Print("|cfff07a62Auctionator rejected list:|r " .. tostring(err))
    return false, 0
  end

  if ns:IsAuctionHouseOpen() and AuctionatorTabs_Shopping and AuctionatorTabs_Shopping.Click then
    pcall(function()
      AuctionatorTabs_Shopping:Click()
      if Auctionator.Shopping and Auctionator.Shopping.ListManager and Auctionator.EventBus then
        local list = Auctionator.Shopping.ListManager:GetByName(listName)
        if list and Auctionator.Shopping.Tab and Auctionator.Shopping.Tab.Events and Auctionator.Shopping.Tab.Events.ListSearchRequested then
          Auctionator.EventBus
            :RegisterSource(ns.PushAuctionatorList, "VendorLedger Shopping Search")
            :Fire(ns.PushAuctionatorList, Auctionator.Shopping.Tab.Events.ListSearchRequested, list)
            :UnregisterSource(ns.PushAuctionatorList)
        end
      end
    end)
    ns:Print(string.format("Started Auctionator search |cfff3c95f%s|r (%d items).", listName, #searchStrings))
  else
    ns:Print(string.format("Saved Auctionator shopping list |cfff3c95f%s|r (%d items). Open the AH -> Shopping tab to run it.", listName, #searchStrings))
  end
  return true, #searchStrings
end

-- Instant AH -> Vendor Sellback Sniper (0% AH cut: buy off AH, vendor right away!).
function ns:ScanSellbackSnipes(maxAgeDays, limit)
  local results = {}
  if not (Auctionator and Auctionator.Database and type(Auctionator.Database.db) == "table") then
    return results
  end
  local ageLimit = maxAgeDays or 1
  local minProfit = 25 -- at least 25c net instant profit
  for dbKey, entry in pairs(Auctionator.Database.db) do
    local itemId = tonumber(dbKey)
    if itemId and itemId > 0 and type(entry) == "table" and type(entry.m) == "number" and entry.m > 0 then
      local sellback = ns:GetBestSellbackPrice(itemId)
      if sellback and sellback > entry.m then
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
  if limit and #results > limit then
    local trimmed = {}
    for i = 1, limit do trimmed[i] = results[i] end
    return trimmed
  end
  return results
end

function ns:SendSellbacksToAuctionator()
  local snipes = ns:ScanSellbackSnipes(1, 30)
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

local function findMyProfPlannerNeeds()
  if type(ProfPlannerDB) ~= "table" or type(ProfPlannerDB.needs) ~= "table" then
    return nil, nil
  end
  local myName = (UnitName("player") or ""):lower()
  local myRealm = (GetRealmName and GetRealmName() or ""):gsub("%s", ""):lower()
  local bestKey, bestTable = nil, nil
  for key, tbl in pairs(ProfPlannerDB.needs) do
    if type(key) == "string" and type(tbl) == "table" then
      local n, r = key:match("^(.-)%-(.*)$")
      if n and n:lower() == myName then
        local cleanR = (r or ""):gsub("%s", ""):lower()
        if cleanR == myRealm or myRealm == "" then
          return key, tbl
        end
        bestKey, bestTable = key, tbl
      end
    end
  end
  return bestKey, bestTable
end

-- Quick lookup: is itemId needed by ANY active ProfPlanner route on this character?
function ns:GetProfPlannerNeedForItem(itemId)
  if not itemId then return nil end
  local _, myNeeds = findMyProfPlannerNeeds()
  if not myNeeds then return nil end
  local totalNeed, totalBuy = 0, 0
  local profs = {}
  for prof, plan in pairs(myNeeds) do
    if type(plan) == "table" then
      local e = type(plan.items) == "table" and plan.items[itemId] or nil
      if type(e) == "table" and (e.need or 0) > 0 then
        totalNeed = totalNeed + (e.need or 0)
        totalBuy = totalBuy + (e.buy or 0)
        table.insert(profs, prof)
      elseif type(plan.recipes) == "table" and plan.recipes[itemId] then
        totalNeed = totalNeed + 1
        totalBuy = totalBuy + 1
        table.insert(profs, prof .. " recipe")
      end
    end
  end
  if totalNeed > 0 then
    return { need = totalNeed, buy = totalBuy, profs = profs }
  end
  return nil
end

-- Full structured summary of the current character's ProfPlanner routes + profit opportunities.
function ns:GetProfPlannerSummary()
  local summary = {
    installed = ns:HasProfPlanner(),
    routes = {},
    mats = {},
    totalCost = 0,
    vendorSavings = 0,
    flipBonusCount = 0
  }
  local _, myNeeds = findMyProfPlannerNeeds()
  if not myNeeds then return summary end

  local matIndex = {}
  for prof, plan in pairs(myNeeds) do
    if type(plan) == "table" and type(plan.items) == "table" then
      local routeCost = 0
      local itemsToBuy = 0
      for itemId, e in pairs(plan.items) do
        if type(e) == "table" and (e.buy or 0) > 0 and not e.craft then
          itemsToBuy = itemsToBuy + 1
          local ah = ns:GetAHPrice(itemId)
          local vCost, vName, vZone, vx, vy, vMapId, vLimited = ns:GetBestVendorBuy(itemId)
          local useVendor = vCost ~= nil and (ah == nil or vCost <= ah)
          local unitCost = useVendor and vCost or (ah or 0)
          local lineCost = unitCost * e.buy
          routeCost = routeCost + lineCost

          local vendorSaving = (useVendor and ah and ah > vCost) and ((ah - vCost) * e.buy) or 0
          local flipProfit = (vCost and not vLimited and ah) and (math.floor(ah * 0.95) - vCost) or nil
          if flipProfit and flipProfit < 300 then flipProfit = nil end

          local existing = matIndex[itemId]
          if existing then
            existing.buy = existing.buy + e.buy
            existing.need = existing.need + (e.need or e.buy)
            existing.lineCost = existing.lineCost + lineCost
            table.insert(existing.profs, prof)
          else
            local row = {
              id = itemId,
              name = ns:GetItemNameSafe(itemId) or ("Item #" .. tostring(itemId)),
              buy = e.buy,
              need = e.need or e.buy,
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
              profs = { prof }
            }
            matIndex[itemId] = row
            table.insert(summary.mats, row)
            if flipProfit then
              summary.flipBonusCount = summary.flipBonusCount + 1
            end
          end
          summary.vendorSavings = summary.vendorSavings + vendorSaving
        end
      end

      -- Also include AH recipes/patterns that ProfPlanner wants to buy
      for _, p in ipairs(type(plan.ahPatterns) == "table" and plan.ahPatterns or {}) do
        if p.itemID and not matIndex[p.itemID] then
          local ah = ns:GetAHPrice(p.itemID)
          local vCost, vName, vZone, vx, vy, vMapId = ns:GetBestVendorBuy(p.itemID)
          local useVendor = vCost ~= nil and (ah == nil or vCost <= ah)
          local unitCost = useVendor and vCost or (ah or 0)
          routeCost = routeCost + unitCost
          local row = {
            id = p.itemID,
            name = ns:GetItemNameSafe(p.itemID) or (p.recipe and ("Recipe: " .. tostring(p.recipe)) or ("Recipe #" .. tostring(p.itemID))),
            buy = 1,
            need = 1,
            ah = ah,
            vCost = vCost,
            vName = vName,
            vZone = vZone,
            vx = vx,
            vy = vy,
            vMapId = vMapId,
            useVendor = useVendor,
            unitCost = unitCost,
            lineCost = unitCost,
            vendorSaving = 0,
            flipProfit = nil,
            isRecipe = true,
            profs = { prof }
          }
          matIndex[p.itemID] = row
          table.insert(summary.mats, row)
        end
      end

      summary.totalCost = summary.totalCost + routeCost
      table.insert(summary.routes, {
        prof = prof,
        skill = tonumber(plan.skill) or 0,
        target = tonumber(plan.target) or 0,
        step = plan.step,
        cost = routeCost,
        itemsToBuy = itemsToBuy
      })
    end
  end

  table.sort(summary.routes, function(a, b) return a.prof < b.prof end)
  table.sort(summary.mats, function(a, b)
    -- Surface "Buy extra & flip!" bonus mats first, then highest spend
    local af = a.flipProfit and 1 or 0
    local bf = b.flipProfit and 1 or 0
    if af ~= bf then return af > bf end
    if a.lineCost ~= b.lineCost then return a.lineCost > b.lineCost end
    return a.name < b.name
  end)
  return summary
end

function ns:SendProfPlannerMatsToAuctionator()
  local summary = ns:GetProfPlannerSummary()
  if not summary.installed then
    ns:Print("ProfPlanner is not loaded. Enable |cfff3c95fProfPlanner|r and open your profession window once.")
    return
  end
  local entries = {}
  local skippedVendor = 0
  for _, m in ipairs(summary.mats) do
    if m.useVendor then
      skippedVendor = skippedVendor + 1
    else
      -- Cap maxPrice slightly above last AH price (+15%) so you never accidentally buy gouged stacks
      local cap = m.ah and math.floor(m.ah * 1.15) or nil
      table.insert(entries, {
        id = m.id,
        name = m.name,
        quantity = m.buy,
        maxPrice = cap
      })
    end
  end
  if #entries == 0 then
    if skippedVendor > 0 then
      ns:Print(string.format("All %d needed mats are cheaper from NPC vendors! Check the |cfff3c95fProf & AH|r tab to pin them.", skippedVendor))
    else
      ns:Print("No ProfPlanner AH mats needed right now. Open your profession window to refresh ProfPlanner's route.")
    end
    return
  end
  local ok = ns:PushAuctionatorList("VL: ProfPlanner Mats", entries)
  if ok and skippedVendor > 0 then
    ns:Print(string.format("|cff7fd693Saved gold:|r Left out %d vendor-cheaper item(s) — buy those from NPCs instead of AH.", skippedVendor))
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
    ahBar:SetSize(470, 32)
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

    local function makeAHBtn(text, width, anchorTo, xOff, onClick)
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
      b:SetScript("OnEnter", function(self) self:SetBackdropBorderColor(0.95, 0.79, 0.37, 0.9) end)
      b:SetScript("OnLeave", function(self) self:SetBackdropBorderColor(0.66, 0.73, 0.81, 0.30) end)
      b:SetScript("OnClick", onClick)
      return b
    end

    local b1 = makeAHBtn("|cff7fd693Snipe Sellbacks|r", 112, lbl, 10, function()
      ns:SendSellbacksToAuctionator()
    end)
    local b2 = makeAHBtn("|cff7ec8e3ProfPlanner Mats|r", 118, b1, 6, function()
      ns:SendProfPlannerMatsToAuctionator()
    end)
    local b3 = makeAHBtn("Rare AH", 66, b2, 6, function()
      ns:SendRareSpawnsToAuctionator()
    end)
    makeAHBtn("Open /vl", 64, b3, 6, function()
      ns:OpenTab("prof")
    end)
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
    end
  end)
end
