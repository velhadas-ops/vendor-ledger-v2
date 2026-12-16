local ADDON_NAME, ns = ...
ns.ADDON_NAME = ADDON_NAME
ns.VERSION = "3.0.0"

local GOLD_COLOR = "|cffffd100"
local SILVER_COLOR = "|cffc7c7cf"
local COPPER_COLOR = "|cffeda55f"
local GREEN = "|cff7fd693"
local RED = "|cfff07a62"
local MUTED = "|cff909aa8"
local AMBER = "|cfff3c95f"

function ns:Print(msg)
  DEFAULT_CHAT_FRAME:AddMessage(AMBER .. "[Vendor Ledger]|r " .. tostring(msg))
end

function ns:FormatMoney(copper, withSign)
  if copper == nil then
    return MUTED .. "—|r"
  end
  local n = math.floor(tonumber(copper) or 0)
  local sign = ""
  if n < 0 then
    sign = RED .. "-|r"
    n = -n
  elseif withSign and n > 0 then
    sign = GREEN .. "+|r"
  end
  local g = math.floor(n / 10000)
  local s = math.floor((n % 10000) / 100)
  local c = n % 100
  local parts = {}
  if g > 0 then
    table.insert(parts, g .. GOLD_COLOR .. "g|r")
  end
  if s > 0 or g > 0 then
    if g > 0 and s < 10 then
      table.insert(parts, "0" .. s .. SILVER_COLOR .. "s|r")
    else
      table.insert(parts, s .. SILVER_COLOR .. "s|r")
    end
  end
  if g == 0 and (c > 0 or #parts == 0) then
    table.insert(parts, c .. COPPER_COLOR .. "c|r")
  end
  return sign .. table.concat(parts, " ")
end

function ns:EffectiveVendorCost(baseCopper)
  local cost = tonumber(baseCopper) or 0
  if VendorLedgerDB and VendorLedgerDB.honored then
    return math.floor(cost * 0.9 + 0.5)
  end
  return cost
end

-- Price lookup freshness: accept today and yesterday only (<= 1 day old).
local MAX_PRICE_AGE_DAYS = 1

local function isVariantLink(itemId, itemLink)
  if type(itemLink) ~= "string" then return false end
  if C_Item and C_Item.GetItemNameByID then
    local variantName = C_Item.GetItemNameByID(itemLink)
    local baseName = C_Item.GetItemNameByID(itemId)
    if variantName and baseName then return variantName ~= baseName end
  end
  local rawLink = itemLink:match("|H(item:[^|]+)|h") or itemLink
  local suffix = select(8, strsplit(":", rawLink))
  return type(suffix) == "string" and tonumber(suffix) ~= nil and tonumber(suffix) ~= 0
end

local function isAuctionatorStandIn(addon)
  return type(addon) == "table" and rawget(addon, "ForeverForgeStandIn") == true
end

local ahPriceCache = {}

function ns:InvalidatePriceCache()
  ahPriceCache = {}
end

local function computeAHPrice(itemId, itemLink)
  local variant = isVariantLink(itemId, itemLink)

  -- 1. ForeverForge_Auction live market/floor API (supports exact random suffixes).
  local ffMarket = ForeverForgeAuction and ForeverForgeAuction.Market
  if ffMarket and ffMarket.Get then
    local ffKey
    if itemLink and ffMarket.KeyFor then
      local okK, k = pcall(ffMarket.KeyFor, itemId, itemLink)
      if okK and type(k) == "string" and not k:find("?", 1, true) then
        ffKey = k
      end
    elseif not variant then
      local hasSuffixes = false
      if ffMarket.HasSuffixes then
        local okS, res = pcall(ffMarket.HasSuffixes, itemId)
        hasSuffixes = okS and res == true
      end
      if not hasSuffixes then
        ffKey = tostring(itemId)
      end
    end
    if ffKey then
      local price, seenAt
      if ffMarket.BuyLow then
        local okL, low, t = pcall(ffMarket.BuyLow, ffMarket, ffKey)
        if okL and type(low) == "number" and low > 0 then
          price, seenAt = low, t
        end
      end
      if not price then
        local okG, entry = pcall(ffMarket.Get, ffMarket, ffKey)
        if okG and type(entry) == "table" and type(entry.low) == "number" and entry.low > 0 and entry.src ~= "Auctionator" then
          price, seenAt = entry.low, entry.t
        end
      end
      if type(price) == "number" and price > 0 then
        local ageDays = (type(seenAt) == "number" and seenAt > 0)
          and math.floor(math.max(0, time() - seenAt) / 86400) or 0
        if ageDays <= MAX_PRICE_AGE_DAYS then
          return math.floor(price + 0.5), "ForeverForge", ageDays
        end
      end
    end
  end

  -- 2. Auctionator v1 API (with exact suffix-variant check).
  local api = not isAuctionatorStandIn(Auctionator) and Auctionator and Auctionator.API and Auctionator.API.v1
  if api then
    local price, age
    if variant then
      -- Auctionator's public link API falls back to the base item when a suffix
      -- has no scan. That price belongs to a different item. Require its exact
      -- variant key when one can be resolved.
      local util = Auctionator.Utilities
      local db = Auctionator.Database
      if util and util.DBKeyFromLink and db and db.GetPrice and db.GetPriceAge then
        local keys
        local ok = pcall(util.DBKeyFromLink, itemLink, function(resolved) keys = resolved end)
        if ok and keys and keys[1] and keys[1] ~= tostring(itemId) then
          local gotPrice, exactPrice = pcall(db.GetPrice, db, keys[1])
          local gotAge, exactAge = pcall(db.GetPriceAge, db, keys[1])
          if gotPrice and gotAge then price, age = exactPrice, exactAge end
        end
      end
    elseif type(itemLink) == "string" and api.GetAuctionPriceByItemLink and api.GetAuctionAgeByItemLink then
      local gotPrice, linkPrice = pcall(api.GetAuctionPriceByItemLink, ADDON_NAME, itemLink)
      local gotAge, linkAge = pcall(api.GetAuctionAgeByItemLink, ADDON_NAME, itemLink)
      if gotPrice and gotAge then price, age = linkPrice, linkAge end
    elseif api.GetAuctionPriceByItemID and api.GetAuctionAgeByItemID then
      local gotPrice, idPrice = pcall(api.GetAuctionPriceByItemID, ADDON_NAME, itemId)
      local gotAge, idAge = pcall(api.GetAuctionAgeByItemID, ADDON_NAME, itemId)
      if gotPrice and gotAge then price, age = idPrice, idAge end
    end
    if type(price) == "number" and price > 0 and type(age) == "number" and age <= MAX_PRICE_AGE_DAYS then
      return price, "Auctionator", age
    end
  end

  -- 3. TSM base item price fallback (cannot distinguish random suffixes).
  if not variant and TSM_API and TSM_API.GetCustomPriceValue then
    local ok, price = pcall(TSM_API.GetCustomPriceValue, "dbminbuyout", "i:" .. tostring(itemId))
    if ok and type(price) == "number" and price > 0 then
      return price, "TSM", nil
    end
  end
  return nil, nil, nil
end

function ns:GetAHPrice(itemId, itemLink)
  if type(itemId) ~= "number" or itemId <= 0 then
    return nil, nil, nil
  end
  local cacheKey = itemLink or itemId
  local now = GetTime()
  local cached = ahPriceCache[cacheKey]
  if cached and (now - cached.at) < 30 then
    return cached.p, cached.s, cached.a
  end
  local p, s, a = computeAHPrice(itemId, itemLink)
  ahPriceCache[cacheKey] = { p = p, s = s, a = a, at = now }
  return p, s, a
end

function ns:GetPriceSourceName()
  if ForeverForgeAuction and ForeverForgeAuction.Market then
    return "ForeverForge"
  end
  if not isAuctionatorStandIn(Auctionator) and Auctionator and Auctionator.API and Auctionator.API.v1 then
    return "Auctionator"
  end
  if TSM_API and TSM_API.GetCustomPriceValue then
    return "TSM"
  end
  return "No AH addon"
end

function ns:GetItemSellPrice(itemId)
  if C_Item and C_Item.GetItemInfo then
    local _, _, _, _, _, _, _, _, _, _, sellPrice = C_Item.GetItemInfo(itemId)
    if type(sellPrice) == "number" and sellPrice > 0 then
      return sellPrice
    end
  elseif GetItemInfo then
    local _, _, _, _, _, _, _, _, _, _, sellPrice = GetItemInfo(itemId)
    if type(sellPrice) == "number" and sellPrice > 0 then
      return sellPrice
    end
  end
  return nil
end

function ns:GetItemIcon(itemId)
  if C_Item and C_Item.GetItemIconByID then
    local icon = C_Item.GetItemIconByID(itemId)
    if icon then return icon end
  elseif GetItemIcon then
    local icon = GetItemIcon(itemId)
    if icon then return icon end
  end
  return "Interface\\Icons\\INV_Misc_QuestionMark"
end

-- Extract numeric NPC ID from WoW Classic / Forever Creature GUID.
function ns:GetNpcIdFromGUID(guid)
  if type(guid) ~= "string" then return nil end
  local _, _, _, _, _, npcId = strsplit("-", guid)
  return tonumber(npcId)
end

-- Native WoW map pin + TomTom support + chat /way output.
function ns:SetWaypoint(zone, x, y, label, mapId)
  if not x or not y then
    self:Print("No verified coordinates for " .. tostring(label or "vendor") .. ".")
    return
  end
  local resolvedMap = mapId or (ns.Data and ns.Data.ZoneMapIDs and ns.Data.ZoneMapIDs[zone]) or 0
  local title = tostring(label or zone or "Vendor")
  local pinned = false

  if TomTom and TomTom.AddWaypoint and resolvedMap > 0 then
    local okTomTom = pcall(TomTom.AddWaypoint, TomTom, resolvedMap, x / 100, y / 100, {
      title = title,
      persistent = false,
      minimap = true,
      world = true
    })
    if okTomTom then
      pinned = true
    end
  end

  if C_Map and C_Map.SetUserWaypoint and resolvedMap > 0 then
    local canPin = (not C_Map.CanSetUserWaypointOnMap) or C_Map.CanSetUserWaypointOnMap(resolvedMap)
    if canPin then
      local mapPinned = false
      local ok = pcall(function()
        local point = nil
        if UiMapPoint and UiMapPoint.CreateFromCoordinates then
          point = UiMapPoint.CreateFromCoordinates(resolvedMap, x / 100, y / 100)
        elseif UiMapPoint and UiMapPoint.CreateFromVector2D and CreateVector2D then
          point = UiMapPoint.CreateFromVector2D(resolvedMap, CreateVector2D(x / 100, y / 100))
        end
        if point then
          C_Map.SetUserWaypoint(point)
          if C_SuperTrack and C_SuperTrack.SetSuperTrackedUserWaypoint then
            C_SuperTrack.SetSuperTrackedUserWaypoint(true)
          end
          mapPinned = true
        end
      end)
      if ok and mapPinned then
        pinned = true
      end
    end
  end

  local wayLine = string.format("/way %s %.1f %.1f %s", tostring(zone), x, y, title)
  if pinned then
    self:Print("Map pin set: " .. GREEN .. title .. "|r (" .. tostring(zone) .. " " .. string.format("%.1f, %.1f", x, y) .. ")")
  else
    self:Print(wayLine)
  end
end

function ns:PinHubLoop(hubName)
  local seen = {}
  local vendors = {}
  for _, r in ipairs((ns.Data and ns.Data.RareSpawns) or {}) do
    if r.hub == hubName and not seen[r.npcId] then
      seen[r.npcId] = true
      table.insert(vendors, r)
    end
  end
  if #vendors == 0 then
    self:Print("No rare vendors found for hub: " .. tostring(hubName))
    return
  end
  self:Print(AMBER .. hubName .. " Rare Vendor Loop (" .. #vendors .. " vendors):|r")
  for idx, v in ipairs(vendors) do
    if TomTom and TomTom.AddWaypoint and v.mapId and v.mapId > 0 then
      pcall(TomTom.AddWaypoint, TomTom, v.mapId, v.x / 100, v.y / 100, {
        title = v.vendor .. " (Rare Spawn)",
        persistent = false,
        minimap = true,
        world = true
      })
    elseif idx == 1 and C_Map and C_Map.SetUserWaypoint and v.mapId and v.mapId > 0 then
      local canPin = (not C_Map.CanSetUserWaypointOnMap) or C_Map.CanSetUserWaypointOnMap(v.mapId)
      if canPin then
        pcall(function()
          local point = nil
          if UiMapPoint and UiMapPoint.CreateFromCoordinates then
            point = UiMapPoint.CreateFromCoordinates(v.mapId, v.x / 100, v.y / 100)
          elseif UiMapPoint and UiMapPoint.CreateFromVector2D and CreateVector2D then
            point = UiMapPoint.CreateFromVector2D(v.mapId, CreateVector2D(v.x / 100, v.y / 100))
          end
          if point then
            C_Map.SetUserWaypoint(point)
            if C_SuperTrack and C_SuperTrack.SetSuperTrackedUserWaypoint then
              C_SuperTrack.SetSuperTrackedUserWaypoint(true)
            end
          end
        end)
      end
    end
    DEFAULT_CHAT_FRAME:AddMessage(
      string.format("  %d. |cfff3c95f%s|r — %s (%.1f, %.1f)  |cff909aa8/way %s %.1f %.1f %s|r",
        idx, v.vendor, v.zone, v.x, v.y, v.zone, v.x, v.y, v.vendor)
    )
  end
end

-- Rare vendor respawn timer evaluation (matches web app rules).
function ns:GetRareTimer(spawn)
  local checks = VendorLedgerDB and VendorLedgerDB.rareChecks or {}
  local entry = checks[spawn.id]
  local minM = spawn.minM or 30
  local maxM = spawn.maxM or 60
  if not entry or not entry.at then
    return "ready", "Ready to check", string.format("~%d-%dm respawn", minM, maxM), 0
  end
  local now = time()
  local elapsed = math.max(0, now - entry.at)
  local elapsedMin = math.floor(elapsed / 60)

  if entry.status == "bought" then
    local minSec = minM * 60
    if elapsed < minSec then
      local remMin = math.max(1, math.ceil((minSec - elapsed) / 60))
      return "cooling", "Respawn ~" .. remMin .. "m", "Bought " .. elapsedMin .. "m ago", minSec - elapsed
    end
    return "open", "Window open!", "Bought " .. elapsedMin .. "m ago", 0
  end

  local recheckSec = 20 * 60
  if elapsed < recheckSec then
    local remMin = math.max(1, math.ceil((recheckSec - elapsed) / 60))
    return "empty", "Empty " .. elapsedMin .. "m ago", "Recheck in ~" .. remMin .. "m", recheckSec - elapsed
  end
  return "open", "Recheck now", "Empty " .. elapsedMin .. "m ago", 0
end

function ns:SetRareCheck(itemId, status)
  VendorLedgerDB.rareChecks = VendorLedgerDB.rareChecks or {}
  if not status then
    VendorLedgerDB.rareChecks[itemId] = nil
  else
    VendorLedgerDB.rareChecks[itemId] = { status = status, at = time() }
  end
  if ns.RefreshUI then ns:RefreshUI() end
end

-- Cooldown check (reads live spell cooldown when known, falls back to manual DB).
function ns:GetCooldownStatus(cd)
  local remaining = 0
  local source = "manual"
  if cd.spellId and IsSpellKnown and IsSpellKnown(cd.spellId) then
    local start, duration
    if C_Spell and C_Spell.GetSpellCooldown then
      local info = C_Spell.GetSpellCooldown(cd.spellId)
      if info then start, duration = info.startTime, info.duration end
    elseif GetSpellCooldown then
      start, duration = GetSpellCooldown(cd.spellId)
    end
    if start and duration and duration > 60 then
      local rem = (start + duration) - GetTime()
      if rem > 0 then
        remaining = math.floor(rem)
        source = "live"
      end
    end
  end
  if remaining == 0 and VendorLedgerCharDB and VendorLedgerCharDB.cooldowns then
    local usedAt = VendorLedgerCharDB.cooldowns[cd.key]
    if usedAt then
      local rem = (usedAt + cd.hours * 3600) - time()
      if rem > 0 then
        remaining = rem
      end
    end
  end
  return remaining, source
end

function ns:FormatDuration(seconds)
  if not seconds or seconds <= 0 then
    return GREEN .. "Ready|r"
  end
  local h = math.floor(seconds / 3600)
  local m = math.floor((seconds % 3600) / 60)
  if h >= 24 then
    local d = math.floor(h / 24)
    return string.format("%s%dd %dh|r", AMBER, d, h % 24)
  elseif h > 0 then
    return string.format("%s%dh %dm|r", AMBER, h, m)
  else
    return string.format("%s%dm|r", AMBER, math.max(1, m))
  end
end

-- Today's realized gold tracking.
local function todayKey()
  return date("%Y-%m-%d")
end

local function updateTodayMoney()
  if not VendorLedgerCharDB then return end
  local cur = GetMoney() or 0
  local day = todayKey()
  if VendorLedgerCharDB.todayKey ~= day then
    VendorLedgerCharDB.todayKey = day
    VendorLedgerCharDB.todayStartMoney = cur
    VendorLedgerCharDB.lastMoney = cur
    VendorLedgerCharDB.earnedToday = 0
  else
    local prev = VendorLedgerCharDB.lastMoney or cur
    local delta = cur - prev
    if delta > 0 then
      VendorLedgerCharDB.earnedToday = (VendorLedgerCharDB.earnedToday or 0) + delta
    end
    VendorLedgerCharDB.lastMoney = cur
  end
end

local initFrame = CreateFrame("Frame")
initFrame:RegisterEvent("ADDON_LOADED")
initFrame:RegisterEvent("PLAYER_ENTERING_WORLD")
initFrame:RegisterEvent("PLAYER_MONEY")

initFrame:SetScript("OnEvent", function(_, event, arg1)
  if event == "ADDON_LOADED" and arg1 == ADDON_NAME then
    VendorLedgerDB = VendorLedgerDB or {}
    if VendorLedgerDB.honored == nil then VendorLedgerDB.honored = false end
    if VendorLedgerDB.goalGold == nil then VendorLedgerDB.goalGold = 1000 end
    if VendorLedgerDB.goalTitle == nil then VendorLedgerDB.goalTitle = "100% Epic Mount" end
    if VendorLedgerDB.minimapAngle == nil then VendorLedgerDB.minimapAngle = 215 end
    if VendorLedgerDB.minFlipCopper == nil then VendorLedgerDB.minFlipCopper = 500 end
    if VendorLedgerDB.soundAlert == nil then VendorLedgerDB.soundAlert = true end
    if VendorLedgerDB.bagOverlays == nil then VendorLedgerDB.bagOverlays = true end
    if VendorLedgerDB.arcaneSalvager == nil then VendorLedgerDB.arcaneSalvager = true end
    if VendorLedgerDB.craftIntermediates == nil then VendorLedgerDB.craftIntermediates = true end
    VendorLedgerDB.legacyRepBonus = nil
    VendorLedgerDB.rareChecks = VendorLedgerDB.rareChecks or {}

    VendorLedgerCharDB = VendorLedgerCharDB or {}
    VendorLedgerCharDB.cooldowns = VendorLedgerCharDB.cooldowns or {}
    if ns.InitIntegrations then ns:InitIntegrations() end
    if ns.InitInventory then ns:InitInventory() end
    if ns.InitBagOverlays then ns:InitBagOverlays() end
    ns:InitTooltips()
    ns:InitMerchant()
    ns:InitUI()
    ns:InitMinimap()
  elseif event == "PLAYER_ENTERING_WORLD" then
    updateTodayMoney()
    if ns.RefreshUI then ns:RefreshUI() end
  elseif event == "PLAYER_MONEY" then
    updateTodayMoney()
    if ns.mainFrame and ns.mainFrame:IsShown() and ns.RefreshUI then
      ns:RefreshUI()
    end
  end
end)

-- Slash commands
SLASH_VENDORLEDGER1 = "/vl"
SLASH_VENDORLEDGER2 = "/vendorledger"
SlashCmdList["VENDORLEDGER"] = function(msg)
  local cmd, rest = (msg or ""):match("^%s*(%S*)%s*(.-)%s*$")
  cmd = (cmd or ""):lower()
  if cmd == "" or cmd == "toggle" then
    ns:ToggleUI()
  elseif cmd == "bags" or cmd == "bag" or cmd == "bank" or cmd == "inv" then
    ns:OpenTab("bags")
  elseif cmd == "sellback" or cmd == "ah" or cmd == "snipe" then
    ns:OpenTab("sellback")
  elseif cmd == "badges" or cmd == "overlay" or cmd == "overlays" then
    VendorLedgerDB.bagOverlays = not (VendorLedgerDB.bagOverlays ~= false)
    if ns.RefreshAllBagOverlays then ns:RefreshAllBagOverlays(true) end
    if ns.RefreshUI then ns:RefreshUI() end
    ns:Print("Bag & Bank item badges: " .. (VendorLedgerDB.bagOverlays and "|cff7fd693ON|r" or "|cfff07a62OFF|r"))
  elseif cmd == "salvager" or cmd == "de" then
    VendorLedgerDB.arcaneSalvager = not (VendorLedgerDB.arcaneSalvager ~= false)
    if ns.InvalidateInventoryCache then ns:InvalidateInventoryCache() end
    if ns.RefreshAllBagOverlays then ns:RefreshAllBagOverlays(true) end
    if ns.RefreshUI then ns:RefreshUI() end
    ns:Print("Arcane Salvager (+0.5 Dust/Essence DE EV): " .. (VendorLedgerDB.arcaneSalvager and "|cff7fd693ON|r" or "|cfff07a62OFF|r"))
  elseif cmd == "rare" or cmd == "sniper" then
    ns:OpenTab("rare")
  elseif cmd == "cd" or cmd == "cooldowns" or cmd == "goal" then
    ns:OpenTab("cooldowns")
  elseif cmd == "way" then
    local target = (rest or ""):lower()
    local map = {
      org = "Orgrimmar", orgrimmar = "Orgrimmar",
      uc = "Undercity", undercity = "Undercity",
      bb = "Booty Bay", booty = "Booty Bay",
      everlook = "Everlook", win = "Everlook",
      moonglade = "Moonglade", moon = "Moonglade"
    }
    local hub = map[target]
    if hub then
      ns:PinHubLoop(hub)
    else
      ns:Print("Usage: /vl way org | uc | bb | everlook | moonglade")
    end
  else
    ns:Print("Commands: /vl · /vl bags · /vl sellback · /vl rare · /vl cd · /vl badges · /vl salvager · /vl way <org|uc|bb|everlook|moonglade>")
  end
end

function VendorLedger_OnAddonCompartmentClick()
  ns:ToggleUI()
end
