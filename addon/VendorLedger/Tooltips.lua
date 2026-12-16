local _, ns = ...

local function extractItemIdFromLink(link)
  if type(link) ~= "string" then return nil end
  return tonumber(link:match("item:(%d+)"))
end

local function detectTooltipSlotContext(tooltip, itemId, data)
  local count, isBound, quality = 1, false, nil
  local owner = tooltip and tooltip.GetOwner and tooltip:GetOwner() or nil
  if owner then
    if owner.hasItem and type(owner.info) == "table" and owner.info.itemID == itemId then
      return owner.info.stackCount or 1, owner.info.isBound == true, owner.info.quality
    end
    local bag, slot
    if type(owner.GetBagID) == "function" and type(owner.GetID) == "function" then
      bag = owner:GetBagID()
      slot = owner:GetID()
    elseif type(owner.bagID) == "number" and type(owner.GetID) == "function" then
      bag = owner.bagID
      slot = owner:GetID()
    elseif type(owner.GetName) == "function" and type(owner.GetID) == "function" then
      local oName = owner:GetName()
      if type(oName) == "string" then
        if oName:match("^BankFrameItem%d+$") then
          bag = (Enum and Enum.BagIndex and Enum.BagIndex.Bank) or BANK_CONTAINER or -1
          slot = owner:GetID()
        elseif oName:match("^ContainerFrame%d+Item%d+$") then
          local parent = owner.GetParent and owner:GetParent()
          bag = parent and parent.GetID and parent:GetID() or nil
          slot = owner:GetID()
        end
      end
    end
    if bag ~= nil and slot ~= nil then
      if C_Container and C_Container.GetContainerItemInfo then
        local info = C_Container.GetContainerItemInfo(bag, slot)
        if type(info) == "table" and info.itemID == itemId then
          return info.stackCount or 1, info.isBound == true, info.quality
        end
      elseif GetContainerItemInfo then
        local _, c, _, q, _, _, _, _, _, id, b = GetContainerItemInfo(bag, slot)
        if id == itemId then
          return c or 1, b == true, q
        end
      end
    end
  end
  if type(data) == "table" and type(data.lines) == "table" and ITEM_SOULBOUND then
    for i = 1, math.min(#data.lines, 8) do
      local line = data.lines[i]
      if type(line) == "table" and line.leftText == ITEM_SOULBOUND then
        isBound = true
        break
      end
    end
  end
  return count, isBound, quality
end

local function appendVendorLedgerLines(tooltip, itemId, itemLink, data)
  if not tooltip or not tooltip.AddDoubleLine or not itemId or itemId <= 0 then return end
  local itemKey = itemLink or itemId
  if tooltip._vlLastItemKey == itemKey and tooltip._vlLastFrame == GetTime() then
    return
  end
  tooltip._vlLastItemKey = itemKey
  tooltip._vlLastFrame = GetTime()

  local ahPrice, ahSource, ahAgeDays = ns:GetAHPrice(itemId, itemLink)
  local rare = ns.Data and ns.Data.RareSpawnsById and ns.Data.RareSpawnsById[itemId] or nil
  local vendor = ns.Data and ns.Data.Vendors and ns.Data.Vendors[itemId] or nil
  local sellback = ns.GetBestSellbackPrice and ns:GetBestSellbackPrice(itemId) or ns:GetItemSellPrice(itemId)
  local slotCount, slotBound, slotQuality
  if ns.AnalyzeItemExit then
    slotCount, slotBound, slotQuality = detectTooltipSlotContext(tooltip, itemId, data)
  end
  if slotQuality == nil then
    local getInfo = (C_Item and C_Item.GetItemInfo) or GetItemInfo
    if getInfo then
      local _, _, q = getInfo(itemLink or itemId)
      slotQuality = q
    end
  end
  local deValue, deMeta = nil, nil
  if ns.GetDisenchantPrice and (slotQuality == nil or slotQuality >= 2) then
    deValue, deMeta = ns:GetDisenchantPrice(itemId, itemLink)
  end
  local ppNeed = ns.GetProfPlannerNeedForItem and ns:GetProfPlannerNeedForItem(itemId) or nil
  local ppVendorCost = (not rare and not vendor and type(ProfPlannerDB) == "table" and type(ProfPlannerDB.vendorPrices) == "table")
    and ProfPlannerDB.vendorPrices[itemId] or nil

  local addedHeader = false
  local function ensureHeader()
    if not addedHeader then
      tooltip:AddLine(" ")
      local ageText = ""
      if (ahSource == "ForeverForge" or ahSource == "Auctionator") and type(ahAgeDays) == "number" then
        ageText = ahAgeDays == 0 and " · today" or " · yesterday"
      end
      tooltip:AddDoubleLine("|cfff3c95fVendor Ledger|r", ahSource and ("|cff667080" .. ahSource .. ageText .. "|r") or "")
      addedHeader = true
    end
  end

  if ahPrice then
    ensureHeader()
    tooltip:AddDoubleLine("AH buyout / item (last scan):", ns:FormatMoney(ahPrice))
  end

  if deValue and deValue > 0 then
    ensureHeader()
    local deLabel = (deMeta and deMeta.salvager) and "DE EV (Salvager, 5% cut):" or "DE EV (5% cut):"
    tooltip:AddDoubleLine(deLabel, "|cffb589f7" .. ns:FormatMoney(deValue) .. "|r")
  end

  if rare then
    ensureHeader()
    local buyCost = ns:EffectiveVendorCost(rare.cost)
    tooltip:AddDoubleLine(
      "|cffe8a25aRare Vendor (" .. rare.stock .. "):|r",
      "|cfff3c95f" .. rare.vendor .. " · " .. rare.zone .. "|r"
    )
    if ahPrice then
      local netProfit = math.floor(ahPrice * 0.95) - buyCost
      tooltip:AddDoubleLine(
        "  Buy " .. ns:FormatMoney(buyCost) .. " -> AH " .. ns:FormatMoney(ahPrice),
        ns:FormatMoney(netProfit, true)
      )
    else
      tooltip:AddDoubleLine("  Vendor Buy:", ns:FormatMoney(buyCost))
    end
    local _, timerLabel = ns:GetRareTimer(rare)
    tooltip:AddDoubleLine("  Respawn Status:", "|cffc5cbd6" .. timerLabel .. "|r")
  elseif vendor then
    ensureHeader()
    local buyCost = ns:EffectiveVendorCost(vendor.price)
    local loc = vendor.zone and vendor.zone ~= "" and (vendor.vendor .. " · " .. vendor.zone) or vendor.vendor
    tooltip:AddDoubleLine("|cffc9a36bHorde Vendor:|r", "|cfff1efe9" .. loc .. "|r")
    if ahPrice then
      local netProfit = math.floor(ahPrice * 0.95) - buyCost
      tooltip:AddDoubleLine(
        "  Buy " .. ns:FormatMoney(buyCost) .. " -> AH " .. ns:FormatMoney(ahPrice),
        ns:FormatMoney(netProfit, true)
      )
      if ppNeed and netProfit >= 300 then
        tooltip:AddDoubleLine(
          "  |cff7ec8e3ProfPlanner Route:|r",
          "|cff7fd693Buy extra & flip!|r"
        )
      end
    else
      tooltip:AddDoubleLine("  Vendor Buy:", ns:FormatMoney(buyCost))
    end
  elseif ppVendorCost and type(ppVendorCost) == "number" and ppVendorCost > 0 then
    ensureHeader()
    tooltip:AddDoubleLine("|cff7ec8e3Vendor (ProfPlanner):|r", ns:FormatMoney(ppVendorCost))
    if ahPrice then
      local netProfit = math.floor(ahPrice * 0.95) - ppVendorCost
      tooltip:AddDoubleLine("  Vendor -> AH (-5%):", ns:FormatMoney(netProfit, true))
    end
  end

  if ahPrice and sellback and sellback > ahPrice then
    ensureHeader()
    local instantProfit = sellback - ahPrice
    tooltip:AddDoubleLine(
      "|cff7fd693Instant AH -> Vendor (0% cut):|r",
      ns:FormatMoney(instantProfit, true)
    )
  end

  -- Instant Bag/Bank Verdict: tells you right away whether to SELL ON AH, DISENCHANT, VENDOR IT, or KEEP!
  if ns.AnalyzeItemExit then
    local verdictInfo = ns:AnalyzeItemExit(itemId, slotCount or 1, slotBound == true, slotQuality, itemLink)
    if verdictInfo then
      ensureHeader()
      tooltip:AddDoubleLine("Verdict: " .. verdictInfo.badge, "|cffc5cbd6" .. verdictInfo.reason .. "|r")
    end
  end
end

local function handleTooltipData(tooltip, data)
  if not tooltip or not data then return end
  local itemLink
  if tooltip.GetItem then _, itemLink = tooltip:GetItem() end
  local itemId = extractItemIdFromLink(itemLink) or data.id
  if itemId then
    appendVendorLedgerLines(tooltip, tonumber(itemId), itemLink, data)
  end
end

function ns:InitTooltips()
  if TooltipDataProcessor and TooltipDataProcessor.AddTooltipPostCall and Enum and Enum.TooltipDataType then
    TooltipDataProcessor.AddTooltipPostCall(Enum.TooltipDataType.Item, handleTooltipData)
  else
    local tips = { GameTooltip, ItemRefTooltip, ShoppingTooltip1, ShoppingTooltip2 }
    for _, tip in ipairs(tips) do
      if tip and tip.HookScript then
        tip:HookScript("OnTooltipSetItem", function(self)
          local _, link = self:GetItem()
          local id = extractItemIdFromLink(link)
          if id then appendVendorLedgerLines(self, id, link) end
        end)
      end
    end
  end
end
