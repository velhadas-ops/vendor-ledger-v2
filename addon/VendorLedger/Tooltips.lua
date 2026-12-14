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
  local deValue = ns.GetDisenchantPrice and ns:GetDisenchantPrice(itemId) or nil
  local ppNeed = ns.GetProfPlannerNeedForItem and ns:GetProfPlannerNeedForItem(itemId) or nil
  local ppVendorCost = (not rare and not vendor and type(ProfPlannerDB) == "table" and type(ProfPlannerDB.vendorPrices) == "table")
    and ProfPlannerDB.vendorPrices[itemId] or nil

  local addedHeader = false
  local function ensureHeader()
    if not addedHeader then
      tooltip:AddLine(" ")
      local ageText = ahSource == "Auctionator" and (ahAgeDays == 0 and " · today" or " · yesterday") or ""
      tooltip:AddDoubleLine("|cfff3c95fVendor Ledger|r", ahSource and ("|cff667080" .. ahSource .. ageText .. "|r") or "")
      addedHeader = true
    end
  end

  if ahPrice then
    ensureHeader()
    tooltip:AddDoubleLine("AH buyout / item (last scan):", ns:FormatMoney(ahPrice))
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

  -- Durotar Supply & Logistics: Waylaid Crate cheapest fill & Forgery Loop breakdown
  local crateDef = ns.Data and ns.Data.WaylaidCratesById and ns.Data.WaylaidCratesById[itemId]
  if crateDef and ns.EvaluateWaylaidCrate then
    ensureHeader()
    local ev = ns:EvaluateWaylaidCrate(crateDef)
    tooltip:AddDoubleLine(
      "|cfff3c95fWaylaid Crate:|r",
      "|cff7fd693" .. tostring(crateDef.favor) .. " Favor|r |cff909aa8· Lv " .. tostring(crateDef.reqLevel) .. "|r"
    )
    if ev and ev.bestFill then
      tooltip:AddDoubleLine(
        "|cff7fd693Cheapest Fill:|r " .. tostring(ev.bestFill.qty) .. "x " .. ev.bestFill.name,
        ns:FormatMoney(ev.bestFill.fillTotal) .. " |cff909aa8(" .. ns:FormatMoney(ev.copperPerFavor) .. "/F)|r"
      )
      local maxAlt = math.min(#ev.options, 4)
      for i = 2, maxAlt do
        local opt = ev.options[i]
        tooltip:AddDoubleLine(
          "  |cff909aa8Alt: " .. tostring(opt.qty) .. "x " .. opt.name .. "|r",
          opt.fillTotal and ns:FormatMoney(opt.fillTotal) or "|cff667080No AH scan|r"
        )
      end
      if ev.costPerReceipt then
        local repPerReceipt = (VendorLedgerDB and VendorLedgerDB.legacyRepBonus == false) and 50 or 55
        tooltip:AddDoubleLine(
          "  |cffc9a36bForgery Loop (15F):|r",
          ns:FormatMoney(ev.costPerReceipt) .. " |cff909aa8/ +" .. tostring(repPerReceipt) .. " rep|r"
        )
      end
    else
      local maxOpt = math.min(#crateDef.options, 4)
      for i = 1, maxOpt do
        local opt = crateDef.options[i]
        tooltip:AddDoubleLine(
          "  |cff909aa8Fill: " .. tostring(opt.qty) .. "x " .. opt.name .. "|r",
          "|cff667080Scan AH|r"
        )
      end
    end
  end

  -- Craftsman's Writs: required quest item, true cost (writ + item - coin pouch) & turn-in
  local writDef = ns.Data and ns.Data.CraftsmanWritsById and ns.Data.CraftsmanWritsById[itemId]
  if writDef and ns.EvaluateCraftsmanWrit then
    ensureHeader()
    local ev = ns:EvaluateCraftsmanWrit(writDef)
    local doneTag = (ns.IsWritDoneToday and ns:IsWritDoneToday(writDef)) and " |cff7fd693[Done today]|r" or ""
    tooltip:AddDoubleLine(
      "|cff0070ddCraftsman's Writ (" .. ns:GetWritTierName(writDef.t) .. "):|r" .. doneTag,
      "|cff7fd693+" .. tostring(ev.repGain) .. " rep|r |cff909aa8+ ~" .. ns:FormatMoney(writDef.pouch) .. " pouch|r"
    )
    local haveCount = (C_Item and C_Item.GetItemCount and C_Item.GetItemCount(writDef.reqId, true))
      or (GetItemCount and GetItemCount(writDef.reqId, true)) or 0
    local haveTag = haveCount > 0 and (" |cff7fd693(" .. tostring(haveCount) .. " owned)|r") or ""
    tooltip:AddDoubleLine(
      "  Needs: " .. tostring(writDef.qty) .. "x " .. writDef.req .. haveTag,
      ev.itemTotal and ns:FormatMoney(ev.itemTotal) or "|cff667080No AH scan|r"
    )
    if ev.gross then
      tooltip:AddDoubleLine(
        "  Writ + item (net of pouch):",
        ns:FormatMoney(ev.gross) .. " |cff909aa8-> " .. ns:FormatMoney(ev.net, true) .. "|r"
      )
      if ev.copperPerRep then
        tooltip:AddDoubleLine("  Net cost per rep:", ns:FormatMoney(math.max(0, math.floor(ev.copperPerRep + 0.5))))
      end
    end
    tooltip:AddDoubleLine(
      "  Turn in:",
      "|cfff1efe9" .. (writDef.npc or "See quest log") .. (writDef.zone and (" · " .. writDef.zone) or "") .. "|r"
    )
  end

  local usedByWrit = ns.Data and ns.Data.WritsByReqItem and ns.Data.WritsByReqItem[itemId]
  if usedByWrit then
    ensureHeader()
    tooltip:AddDoubleLine(
      "|cff0070ddWrit quest item:|r " .. tostring(usedByWrit.qty) .. "x",
      "|cff7fd693+" .. tostring(ns:GetWritRepGain(usedByWrit)) .. " rep|r |cff909aa8(" .. ns:GetWritTierName(usedByWrit.t) .. ")|r"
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
