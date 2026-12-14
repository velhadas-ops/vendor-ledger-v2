local _, ns = ...

-- =========================================================================
-- Bag & Bank Profit Analyzer (Inventory.lua)
-- =========================================================================
-- Scans all items in your Bags (including WoW Forever Reagent Bag) and Bank
-- (live when open, cached in VendorLedgerCharDB.bankSnapshot, with fallback
-- to ProfPlannerDB.inventory[playerGUID].bank), then gives an instant verdict
-- for every item:
--   KEEP   -> Needed by your ProfPlanner leveling route
--   AH     -> Net AH (-5% cut) beats both Vendor & Disenchant
--   DE     -> Auctionator Disenchant value beats both Vendor & Net AH
--   VENDOR -> Safe to sell to any NPC vendor (beats AH/DE or Soulbound)
-- =========================================================================

local C = C_Container

local function getBagNumSlots(bag)
  local n = (C and C.GetContainerNumSlots and C.GetContainerNumSlots(bag))
    or (GetContainerNumSlots and GetContainerNumSlots(bag)) or 0
  return type(n) == "number" and n or 0
end

local function getSlotInfo(bag, slot)
  if C and C.GetContainerItemInfo then
    local info = C.GetContainerItemInfo(bag, slot)
    if type(info) == "table" and info.itemID then
      return info.itemID, info.stackCount or 1, info.isBound == true, info.quality, info.hasNoValue == true, info.hyperlink
    end
    return nil
  end
  if GetContainerItemInfo then
    local _, count, _, quality, _, _, link, _, hasNoValue, itemId, isBound = GetContainerItemInfo(bag, slot)
    if not itemId and type(link) == "string" then
      itemId = tonumber(link:match("item:(%d+)"))
    end
    if itemId then
      return itemId, count or 1, isBound == true, quality, hasNoValue == true, link
    end
  end
  return nil
end

local function getBagIds()
  local list = {}
  local maxBag = NUM_BAG_SLOTS or 4
  for bag = 0, maxBag do
    table.insert(list, bag)
  end
  -- WoW Forever Reagent Bag support
  local E = rawget(_G, "Enum") and Enum.BagIndex
  local reagentBag = (E and E.ReagentBag)
    or (((tonumber(rawget(_G, "NUM_REAGENTBAG_SLOTS")) or 0) > 0) and (maxBag + 1))
    or nil
  if type(reagentBag) == "number" and reagentBag > maxBag then
    table.insert(list, reagentBag)
  end
  return list
end

local function getBankBagIds()
  local E = rawget(_G, "Enum") and Enum.BagIndex
  local list = { (E and E.Bank) or BANK_CONTAINER or -1 }
  local maxBag = NUM_BAG_SLOTS or 4
  local reagentBag = (E and E.ReagentBag) or maxBag
  local firstBank = (E and E.BankBag_1) or (math.max(maxBag, reagentBag) + 1)
  local numBankBags = NUM_BANKBAGSLOTS or 7
  for i = 0, numBankBags - 1 do
    local bagId = firstBank + i
    if getBagNumSlots(bagId) > 0 then
      table.insert(list, bagId)
    end
  end
  return list
end

local function isBankCurrentlyOpen()
  return (BankFrame and BankFrame:IsShown()) or false
end

local function getItemDetails(itemId, itemLink)
  local name = nil
  local quality, classID, subClassID = nil, nil, nil
  if C_Item and C_Item.GetItemInfo then
    local n, _, q, _, _, _, _, _, _, _, _, cid, scid = C_Item.GetItemInfo(itemLink or itemId)
    name = n
    quality, classID, subClassID = q, cid, scid
  elseif GetItemInfo then
    local n, _, q, _, _, _, _, _, _, _, _, cid, scid = GetItemInfo(itemLink or itemId)
    name = n
    quality, classID, subClassID = q, cid, scid
  end
  name = name or (ns.GetItemNameSafe and ns:GetItemNameSafe(itemId))
  return name or ("Item #" .. tostring(itemId)), quality or 1, classID, subClassID
end

local function isBagSlotQuestItem(bag, slot)
  if bag == nil or slot == nil then return false end
  if C and C.GetContainerItemQuestInfo then
    local ok, qInfo = pcall(C.GetContainerItemQuestInfo, bag, slot)
    if ok and type(qInfo) == "table" and (qInfo.isQuestItem or qInfo.questID) then
      return true
    end
  elseif GetContainerItemQuestInfo then
    local ok, isQuest, questId = pcall(GetContainerItemQuestInfo, bag, slot)
    if ok and (isQuest or questId) then
      return true
    end
  end
  return false
end

-- Returns true if an item should NEVER be marked "VENDOR IT" or auto-sold
-- (Quest items, Consumables like buff food/potions/water/bandages, bags, ammo, keys, tools/reagents).
local function isProtectedFromVendor(classID, subClassID, quality)
  if classID == 12 then return true end -- Quest item
  if classID == 0 then return true end  -- Consumable (buff food, water, potions, elixirs, bandages, scrolls)
  if classID == 1 or classID == 6 or classID == 11 or classID == 13 then return true end -- Bag, Ammo, Quiver, Key
  if classID == 15 and (quality or 1) >= 1 and subClassID ~= 0 then return true end -- Misc non-junk (Hearthstone, tools, reagents, pets, mounts)
  if classID == 9 and (quality or 1) >= 1 then return true end -- Recipes
  return false
end

-- Per-item price/DE lookup cache (30s TTL) so bag overlays do zero redundant pcalls
local itemPriceCache = {}
local itemPriceCacheGen = 1

function ns:InvalidateInventoryCache()
  itemPriceCache = {}
  itemPriceCacheGen = itemPriceCacheGen + 1
  ns._vlCacheGen = itemPriceCacheGen
end
ns._vlCacheGen = itemPriceCacheGen

local function getCachedItemEconomics(itemId, knownQuality, itemLink)
  local now = GetTime()
  local cacheKey = itemLink or itemId
  local c = itemPriceCache[cacheKey]
  if c and (now - c.at) < 30 then
    if type(knownQuality) == "number" and c.quality ~= knownQuality then
      c.quality = knownQuality
    end
    return c
  end

  local name, quality, classID, subClassID = getItemDetails(itemId, itemLink)
  if type(knownQuality) == "number" then quality = knownQuality end

  local sellback = (ns.GetBestSellbackPrice and ns:GetBestSellbackPrice(itemId))
    or (ns.GetItemSellPrice and ns:GetItemSellPrice(itemId)) or 0
  local ahPrice, ahSource, ahAgeDays = ns:GetAHPrice(itemId, itemLink)
  local deValue = (quality and quality >= 2 and ns.GetDisenchantPrice and ns:GetDisenchantPrice(itemId)) or 0

  c = {
    name = name,
    quality = quality,
    classID = classID,
    subClassID = subClassID,
    sellback = sellback,
    ahPrice = ahPrice,
    ahSource = ahSource,
    ahAgeDays = ahAgeDays,
    deValue = deValue,
    at = now
  }
  itemPriceCache[cacheKey] = c
  return c
end

-- Core decision engine used by BOTH the Bag & Bank tab AND Tooltips.lua.
-- Returns a structured verdict table or nil if the item has no economic value.
function ns:AnalyzeItemExit(itemId, count, isBound, knownQuality, itemLink)
  if type(itemId) ~= "number" or itemId <= 0 then return nil end
  count = math.max(1, tonumber(count) or 1)

  local eco = getCachedItemEconomics(itemId, knownQuality, itemLink)
  local name = eco.name
  local quality = eco.quality
  local classID = eco.classID
  local subClassID = eco.subClassID
  -- Never tag Quest items at all
  if classID == 12 then return nil end

  -- Protect empty Waylaid Crates from ever being labeled "VENDOR IT"
  local crateDef = ns.Data and ns.Data.WaylaidCratesById and ns.Data.WaylaidCratesById[itemId]
  if crateDef then
    local ev = ns.EvaluateWaylaidCrate and ns:EvaluateWaylaidCrate(crateDef)
    local fillNote = (ev and ev.bestFill)
      and string.format("%dF · Fill: %dx %s (%s)", crateDef.favor, ev.bestFill.qty, ev.bestFill.name, ns:FormatMoney(ev.bestFill.fillTotal))
      or string.format("%d Favor · Lv %d Durotar crate", crateDef.favor, crateDef.reqLevel)
    return {
      id = itemId,
      name = name,
      quality = quality,
      count = count,
      verdict = "KEEP",
      badge = "|cfff3c95fCRATE (" .. tostring(crateDef.favor) .. "F)|r",
      reason = fillNote,
      sellback = eco.sellback,
      vendorTotal = eco.sellback * count,
      ahPrice = eco.ahPrice,
      ahSource = eco.ahSource,
      ahAgeDays = eco.ahAgeDays,
      itemLink = itemLink,
      ahNet = (not isBound and eco.ahPrice and eco.ahPrice > 0) and math.floor(eco.ahPrice * 0.95) or 0,
      ahNetTotal = ((not isBound and eco.ahPrice and eco.ahPrice > 0) and math.floor(eco.ahPrice * 0.95) or 0) * count,
      deValue = 0,
      deTotal = 0,
      bestTotal = (eco.ahPrice or eco.sellback or 0) * count,
      gainVsVendor = 0,
      isBound = isBound
    }
  end
  -- Protect Craftsman's Writs from ever being labeled "VENDOR IT"
  local writDef = ns.Data and ns.Data.CraftsmanWritsById and ns.Data.CraftsmanWritsById[itemId]
  if writDef then
    local ev = ns.EvaluateCraftsmanWrit and ns:EvaluateCraftsmanWrit(writDef)
    local reqNote = (ev and ev.gross)
      and string.format("+%dr · %dx %s (Net %s)", ev.repGain, writDef.qty, writDef.req, ns:FormatMoney(ev.net))
      or string.format("+%dr · Needs %dx %s", ns:GetWritRepGain(writDef), writDef.qty, writDef.req)
    return {
      id = itemId,
      name = name,
      quality = quality,
      count = count,
      verdict = "KEEP",
      badge = "|cff0070ddWRIT (+" .. tostring(ns:GetWritRepGain(writDef)) .. "r)|r",
      reason = reqNote,
      sellback = eco.sellback,
      vendorTotal = eco.sellback * count,
      ahPrice = eco.ahPrice,
      ahSource = eco.ahSource,
      ahAgeDays = eco.ahAgeDays,
      itemLink = itemLink,
      ahNet = (not isBound and eco.ahPrice and eco.ahPrice > 0) and math.floor(eco.ahPrice * 0.95) or 0,
      ahNetTotal = ((not isBound and eco.ahPrice and eco.ahPrice > 0) and math.floor(eco.ahPrice * 0.95) or 0) * count,
      deValue = 0,
      deTotal = 0,
      bestTotal = (eco.ahPrice or eco.sellback or 0) * count,
      gainVsVendor = 0,
      isBound = isBound
    }
  end
  local sellback = eco.sellback
  local ahPrice = eco.ahPrice
  local ahNet = (not isBound and ahPrice and ahPrice > 0) and math.floor(ahPrice * 0.95) or 0
  local deValue = eco.deValue
  local ppNeed = ns.GetProfPlannerNeedForItem and ns:GetProfPlannerNeedForItem(itemId) or nil

  local vendorTotal = sellback * count
  local ahNetTotal = ahNet * count
  local deTotal = deValue * count

  -- 1. Protected for ProfPlanner leveling route?
  if ppNeed and (ppNeed.need or 0) > 0 then
    local extra = math.max(0, count - ppNeed.need)
    local profList = table.concat(ppNeed.profs or {}, ", ")
    if extra == 0 then
      return {
        id = itemId,
        name = name,
        quality = quality,
        count = count,
        verdict = "KEEP",
        badge = "|cff7ec8e3KEEP (Route)|r",
        reason = string.format("%s needs %d", profList ~= "" and profList or "Route", ppNeed.need),
        sellback = sellback,
        vendorTotal = vendorTotal,
        ahPrice = ahPrice,
        ahSource = eco.ahSource,
        ahAgeDays = eco.ahAgeDays,
        itemLink = itemLink,
        ahNet = ahNet,
        ahNetTotal = ahNetTotal,
        deValue = deValue,
        deTotal = deTotal,
        bestTotal = math.max(vendorTotal, ahNetTotal, deTotal),
        gainVsVendor = 0,
        isBound = isBound
      }
    end
  end

  -- Skip non-sellable clutter with zero value everywhere (Hearthstone, quest items, etc.)
  if sellback == 0 and ahNet == 0 and deValue == 0 then
    return nil
  end

  -- Grey junk (quality 0) is always VENDOR (nobody buys greys on AH)
  if quality == 0 then
    return {
      id = itemId,
      name = name,
      quality = quality,
      count = count,
      verdict = "VENDOR",
      badge = "|cfff3c95fVENDOR IT|r",
      reason = "Grey junk — sell to NPC",
      sellback = sellback,
      vendorTotal = vendorTotal,
      ahPrice = nil,
      ahNet = 0,
      ahNetTotal = 0,
      deValue = 0,
      deTotal = 0,
      bestTotal = vendorTotal,
      gainVsVendor = 0,
      isBound = isBound
    }
  end

  -- 2. Disenchant beats both NPC Vendor AND net AH?
  if deValue > sellback and (isBound or (ahPrice and deValue > ahNet)) and (deValue - sellback) >= 50 then
    local gainTotal = (deValue - sellback) * count
    return {
      id = itemId,
      name = name,
      quality = quality,
      count = count,
      verdict = "DE",
      badge = "|cffb589f7DISENCHANT|r",
      reason = string.format("DE %s (+%s vs NPC)", ns:FormatMoney(deValue), ns:FormatMoney(deValue - sellback)),
      sellback = sellback,
      vendorTotal = vendorTotal,
      ahPrice = ahPrice,
      ahSource = eco.ahSource,
      ahAgeDays = eco.ahAgeDays,
      itemLink = itemLink,
      ahNet = ahNet,
      ahNetTotal = ahNetTotal,
      deValue = deValue,
      deTotal = deTotal,
      bestTotal = deTotal,
      gainVsVendor = gainTotal,
      isBound = isBound
    }
  end

  -- 3. Net AH (-5% cut) meaningfully beats NPC Vendor?
  -- Require at least +1s50c stack profit (or +25% margin) so we don't tell players to auction 2s junk for 5c gain.
  local ahGainUnit = ahNet - sellback
  local ahGainTotal = ahGainUnit * count
  local worthAH = (not isBound) and ahNet > sellback and (
    ahGainTotal >= 150 or (sellback > 0 and ahGainUnit >= math.floor(sellback * 0.25) and ahGainTotal >= 50)
  )
  if worthAH then
    local extraNote = (ppNeed and count > ppNeed.need)
      and string.format("Keep %d, AH %d extra", ppNeed.need, count - ppNeed.need)
      or (sellback > 0
        and string.format("AH %s (+%s vs NPC)", ns:FormatMoney(ahPrice), ns:FormatMoney(ahGainUnit))
        or string.format("AH %s each", ns:FormatMoney(ahPrice)))
    return {
      id = itemId,
      name = name,
      quality = quality,
      count = count,
      verdict = "AH",
      badge = "|cff7fd693SELL ON AH|r",
      reason = extraNote,
      sellback = sellback,
      vendorTotal = vendorTotal,
      ahPrice = ahPrice,
      ahSource = eco.ahSource,
      ahAgeDays = eco.ahAgeDays,
      itemLink = itemLink,
      ahNet = ahNet,
      ahNetTotal = ahNetTotal,
      deValue = deValue,
      deTotal = deTotal,
      bestTotal = ahNetTotal,
      gainVsVendor = ahGainTotal,
      isBound = isBound
    }
  end

  -- 4. Otherwise: VENDOR IT only if it has vendor sell value AND is NOT protected
  --    (never tell the user to vendor buff food, potions, water, quest items, tools, keys, bags, or recipes!)
  if sellback > 0 and (isBound or ahPrice) and not isProtectedFromVendor(classID, subClassID, quality) then
    local why = isBound and "Soulbound — sell to NPC"
      or (ahPrice and ahPrice > 0 and ("NPC " .. ns:FormatMoney(sellback) .. " >= AH net " .. ns:FormatMoney(ahNet)))
      or "No AH profit — sell to NPC"
    return {
      id = itemId,
      name = name,
      quality = quality,
      classID = classID,
      count = count,
      verdict = "VENDOR",
      badge = "|cfff3c95fVENDOR IT|r",
      reason = why,
      sellback = sellback,
      vendorTotal = vendorTotal,
      ahPrice = ahPrice,
      ahSource = eco.ahSource,
      ahAgeDays = eco.ahAgeDays,
      itemLink = itemLink,
      ahNet = ahNet,
      ahNetTotal = ahNetTotal,
      deValue = deValue,
      deTotal = deTotal,
      bestTotal = vendorTotal,
      gainVsVendor = 0,
      isBound = isBound
    }
  end

  return nil
end

local function inventoryKey(itemId, itemLink, isBound)
  return tostring(itemLink or itemId) .. (isBound and ":bound" or ":tradeable")
end

function ns:SnapshotBank()
  if not isBankCurrentlyOpen() or not VendorLedgerCharDB then return end
  local snap = {}
  for _, bag in ipairs(getBankBagIds()) do
    for slot = 1, getBagNumSlots(bag) do
      local id, count, bound, quality, hasNoValue, link = getSlotInfo(bag, slot)
      if id and count and count > 0 then
        local key = inventoryKey(id, link, bound)
        local e = snap[key]
        if e then
          e.count = e.count + count
        else
          snap[key] = { id = id, count = count, bound = bound, quality = quality, link = link }
        end
      end
    end
  end
  VendorLedgerCharDB.bankSnapshot = snap
  VendorLedgerCharDB.bankSnapshotAt = time()
end

local function getBankItemsMap()
  if isBankCurrentlyOpen() then
    ns:SnapshotBank()
  end
  if VendorLedgerCharDB and type(VendorLedgerCharDB.bankSnapshot) == "table" and next(VendorLedgerCharDB.bankSnapshot) ~= nil then
    return VendorLedgerCharDB.bankSnapshot, "cached"
  end
  -- Automatic fallback: read ProfPlanner's already-recorded Bank inventory for this character!
  if type(ProfPlannerDB) == "table" and type(ProfPlannerDB.inventory) == "table" then
    local guid = UnitGUID and UnitGUID("player")
    local rec = guid and ProfPlannerDB.inventory[guid]
    if type(rec) == "table" and type(rec.bank) == "table" then
      local out = {}
      for id, count in pairs(rec.bank) do
        if type(id) == "number" and type(count) == "number" and count > 0 then
          out[id] = { count = count, bound = false }
        end
      end
      return out, "ProfPlanner"
    end
  end
  return {}, "none"
end

-- Scan Bags (+ optionally Bank) and return full categorized profit analysis.
function ns:ScanInventory(includeBank)
  local byKey = {}
  local bagCountTotal = 0
  local bankCountTotal = 0

  -- 1. Live Bags (always fresh)
  for _, bag in ipairs(getBagIds()) do
    for slot = 1, getBagNumSlots(bag) do
      local id, count, bound, quality, hasNoValue, link = getSlotInfo(bag, slot)
      if id and count and count > 0 and not isBagSlotQuestItem(bag, slot) then
        bagCountTotal = bagCountTotal + 1
        local key = inventoryKey(id, link, bound)
        local e = byKey[key]
        if e then
          e.bagCount = e.bagCount + count
          if quality and not e.quality then e.quality = quality end
        else
          byKey[key] = { id = id, itemLink = link, bagCount = count, bankCount = 0, bound = bound, quality = quality }
        end
      end
    end
  end

  -- 2. Bank (live if open, else cached snapshot / ProfPlanner bank cache)
  local bankSource = "none"
  if includeBank then
    local bankMap
    bankMap, bankSource = getBankItemsMap()
    for key, b in pairs(bankMap) do
      local id = b.id or (type(key) == "number" and key)
      if type(id) == "number" and b.count and b.count > 0 then
        bankCountTotal = bankCountTotal + 1
        local itemKey = inventoryKey(id, b.link, b.bound == true)
        local e = byKey[itemKey]
        if e then
          e.bankCount = e.bankCount + b.count
          if b.quality and not e.quality then e.quality = b.quality end
        else
          byKey[itemKey] = { id = id, itemLink = b.link, bagCount = 0, bankCount = b.count, bound = b.bound == true, quality = b.quality }
        end
      end
    end
  end

  local result = {
    items = {},
    bankSource = bankSource,
    totals = {
      AH = { count = 0, value = 0, gain = 0 },
      DE = { count = 0, value = 0, gain = 0 },
      VENDOR = { count = 0, value = 0, gain = 0 },
      KEEP = { count = 0, value = 0, gain = 0 }
    }
  }

  for _, e in pairs(byKey) do
    local totalQty = e.bagCount + e.bankCount
    local info = ns:AnalyzeItemExit(e.id, totalQty, e.bound, e.quality, e.itemLink)
    if info then
      info.bagCount = e.bagCount
      info.bankCount = e.bankCount
      if e.bagCount > 0 and e.bankCount > 0 then
        info.locText = string.format("Bag %d + Bank %d", e.bagCount, e.bankCount)
      elseif e.bankCount > 0 then
        info.locText = string.format("Bank x%d", e.bankCount)
      else
        info.locText = string.format("Bag x%d", e.bagCount)
      end
      table.insert(result.items, info)
      local bucket = result.totals[info.verdict]
      if bucket then
        bucket.count = bucket.count + 1
        bucket.value = bucket.value + (info.bestTotal or 0)
        bucket.gain = bucket.gain + (info.gainVsVendor or 0)
      end
    end
  end

  -- Sort: highest AH/DE profit gain first, then highest vendor value, then KEEP
  local order = { AH = 1, DE = 2, VENDOR = 3, KEEP = 4 }
  table.sort(result.items, function(a, b)
    local oa, ob = order[a.verdict] or 9, order[b.verdict] or 9
    if oa ~= ob then return oa < ob end
    if a.gainVsVendor ~= b.gainVsVendor then return a.gainVsVendor > b.gainVsVendor end
    if a.bestTotal ~= b.bestTotal then return a.bestTotal > b.bestTotal end
    return a.name < b.name
  end)

  return result
end

-- Safe 1-click sell: STRICTLY Poor (grey, quality == 0) junk in BAGS ONLY while at a merchant.
-- NEVER sells quest items, buff food, potions, drinks, white trade mats, recipes, tools, or green+ gear!
function ns:SellSafeVendorItems()
  if not (MerchantFrame and MerchantFrame:IsShown()) then
    ns:Print("Open any NPC vendor first to sell grey junk.")
    return
  end
  local soldSlots = 0
  local estCopper = 0
  for _, bag in ipairs(getBagIds()) do
    for slot = 1, getBagNumSlots(bag) do
      local id, count, bound, quality, hasNoValue = getSlotInfo(bag, slot)
      if id and count and count > 0 and not hasNoValue and quality == 0 and not isBagSlotQuestItem(bag, slot) then
        local eco = getCachedItemEconomics(id, quality)
        if eco.classID ~= 12 and eco.sellback and eco.sellback > 0 then
          local ppNeed = ns.GetProfPlannerNeedForItem and ns:GetProfPlannerNeedForItem(id) or nil
          if not ppNeed then
            if C and C.UseContainerItem then
              C.UseContainerItem(bag, slot)
            elseif UseContainerItem then
              UseContainerItem(bag, slot)
            end
            soldSlots = soldSlots + 1
            estCopper = estCopper + (eco.sellback * count)
          end
        end
      end
    end
  end
  if soldSlots > 0 then
    ns:Print(string.format("Sold |cff7fd693%d grey junk stack(s)|r for ~%s (quest items, food/consumables, white mats & gear untouched).", soldSlots, ns:FormatMoney(estCopper)))
  else
    ns:Print("No grey junk found in your bags.")
  end
end

-- Find items currently in BAGS that are active AH -> Vendor sellback flips
-- (Trade Goods where NPC vendor pays strictly MORE than live AH floor — never touches quest items,
--  buff food/consumables, gear, or ProfPlanner leveling mats!).
function ns:GetBagSellbackFlips()
  local slots = {}
  local byId = {}
  local summary = {}
  local totalCopper = 0

  for _, bag in ipairs(getBagIds()) do
    for slot = 1, getBagNumSlots(bag) do
      local id, count, bound, quality, hasNoValue = getSlotInfo(bag, slot)
      if id and count and count > 0 and not hasNoValue and not bound and not isBagSlotQuestItem(bag, slot) then
        local eco = getCachedItemEconomics(id, quality)
        local isWaylaidCrate = ns.Data and ns.Data.WaylaidCratesById and ns.Data.WaylaidCratesById[id]
        local isCraftsmanWrit = ns.Data and ns.Data.CraftsmanWritsById and ns.Data.CraftsmanWritsById[id]
        -- Trade Goods (classID == 7) only, quality 1-2, never Waylaid Crates or Writs, where NPC sellback strictly beats AH floor
        if not isWaylaidCrate and not isCraftsmanWrit and eco.classID == 7 and (eco.quality == 1 or eco.quality == 2)
           and eco.sellback and eco.sellback > 0
           and eco.ahPrice and eco.ahPrice > 0 and eco.sellback > eco.ahPrice then
          local ppNeed = ns.GetProfPlannerNeedForItem and ns:GetProfPlannerNeedForItem(id) or nil
          if not ppNeed then
            local payout = eco.sellback * count
            totalCopper = totalCopper + payout
            table.insert(slots, { bag = bag, slot = slot, id = id, count = count, payout = payout })
            local agg = byId[id]
            if agg then
              agg.count = agg.count + count
              agg.payout = agg.payout + payout
            else
              agg = { id = id, name = eco.name, count = count, payout = payout, sellback = eco.sellback, ah = eco.ahPrice }
              byId[id] = agg
              table.insert(summary, agg)
            end
          end
        end
      end
    end
  end

  table.sort(summary, function(a, b) return a.payout > b.payout end)
  return slots, summary, totalCopper
end

function ns:SellBagSellbackFlips()
  if not (MerchantFrame and MerchantFrame:IsShown()) then
    ns:Print("Open any NPC vendor first to sell AH -> Vendor flips.")
    return
  end
  local slots, summary, totalCopper = ns:GetBagSellbackFlips()
  if #slots == 0 then
    ns:Print("No AH -> Vendor Trade Goods flips found in your bags.")
    return
  end
  for _, s in ipairs(slots) do
    if C and C.UseContainerItem then
      C.UseContainerItem(s.bag, s.slot)
    elseif UseContainerItem then
      UseContainerItem(s.bag, s.slot)
    end
  end
  ns:Print(string.format("Sold |cff7fd693%d AH -> Vendor flip stack(s)|r (%d item types) for %s!", #slots, #summary, ns:FormatMoney(totalCopper)))
end

function ns:InitInventory()
  local bagRefreshPending = false
  local f = CreateFrame("Frame")
  f:RegisterEvent("BANKFRAME_OPENED")
  f:RegisterEvent("PLAYERBANKSLOTS_CHANGED")
  f:RegisterEvent("BAG_UPDATE_DELAYED")
  f:SetScript("OnEvent", function(_, event)
    if event == "BANKFRAME_OPENED" or event == "PLAYERBANKSLOTS_CHANGED" then
      ns:SnapshotBank()
    end
    if ns.mainFrame and ns.mainFrame:IsShown() and not bagRefreshPending then
      local tab = ns.GetActiveTab and ns:GetActiveTab()
      if tab == "bags" or tab == "crates" then
        bagRefreshPending = true
        C_Timer.After(0.4, function()
          bagRefreshPending = false
          if ns.mainFrame and ns.mainFrame:IsShown() and ns.RefreshUI then
            ns:RefreshUI()
          end
        end)
      end
    end
  end)
end
