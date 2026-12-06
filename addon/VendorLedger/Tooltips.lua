local _, ns = ...

local function extractItemIdFromLink(link)
  if type(link) ~= "string" then return nil end
  return tonumber(link:match("item:(%d+)"))
end

local function appendVendorLedgerLines(tooltip, itemId)
  if not tooltip or not tooltip.AddDoubleLine or not itemId or itemId <= 0 then return end
  if tooltip._vlLastItemId == itemId and tooltip._vlLastFrame == GetTime() then
    return
  end
  tooltip._vlLastItemId = itemId
  tooltip._vlLastFrame = GetTime()

  local ahPrice, ahSource = ns:GetAHPrice(itemId)
  local rare = ns.Data.RareSpawnsById[itemId]
  local vendor = ns.Data.Vendors[itemId]
  local sellback = ns:GetItemSellPrice(itemId)

  local addedHeader = false
  local function ensureHeader()
    if not addedHeader then
      tooltip:AddLine(" ")
      tooltip:AddDoubleLine("|cfff3c95fVendor Ledger|r", ahSource and ("|cff667080" .. ahSource .. "|r") or "")
      addedHeader = true
    end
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
    else
      tooltip:AddDoubleLine("  Vendor Buy:", ns:FormatMoney(buyCost))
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
end

local function handleTooltipData(tooltip, data)
  if not tooltip or not data then return end
  local itemId = data.id
  if not itemId and tooltip.GetItem then
    local _, link = tooltip:GetItem()
    itemId = extractItemIdFromLink(link)
  end
  if itemId then
    appendVendorLedgerLines(tooltip, tonumber(itemId))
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
          if id then appendVendorLedgerLines(self, id) end
        end)
      end
    end
  end
end
