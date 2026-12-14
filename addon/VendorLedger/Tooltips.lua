local _, ns = ...

local function extractItemIdFromLink(link)
  if type(link) ~= "string" then return nil end
  return tonumber(link:match("item:(%d+)"))
end

local function appendVendorLedgerLines(tooltip, itemId, itemLink)
  if not tooltip or not tooltip.AddDoubleLine or not itemId or itemId <= 0 then return end
  local itemKey = itemLink or itemId
  if tooltip._vlLastItemKey == itemKey and tooltip._vlLastFrame == GetTime() then
    return
  end
  tooltip._vlLastItemKey = itemKey
  tooltip._vlLastFrame = GetTime()

  local ahPrice, ahSource, ahAgeDays = ns:GetAHPrice(itemId, itemLink)
  local rare = ns.Data.RareSpawnsById[itemId]
  local vendor = ns.Data.Vendors[itemId]
  local sellback = ns.GetBestSellbackPrice and ns:GetBestSellbackPrice(itemId) or ns:GetItemSellPrice(itemId)
  local deValue, deMeta = nil, nil
  if ns.GetDisenchantPrice then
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
    local verdictInfo = ns:AnalyzeItemExit(itemId, 1, false, nil, itemLink)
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
    appendVendorLedgerLines(tooltip, tonumber(itemId), itemLink)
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
