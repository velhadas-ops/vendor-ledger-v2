local _, ns = ...

local overlays = {}
local lastAlertNpcGuid = nil
local sellSafeBtn = nil
local sellFlipsBtn = nil

local function updateMerchantSellButton()
  if not MerchantFrame or not MerchantFrame:IsShown() then
    if sellSafeBtn then sellSafeBtn:Hide() end
    if sellFlipsBtn then sellFlipsBtn:Hide() end
    return
  end
  if not sellSafeBtn then
    sellSafeBtn = CreateFrame("Button", "VendorLedgerMerchantSellBtn", MerchantFrame, "BackdropTemplate")
    sellSafeBtn:SetSize(124, 22)
    sellSafeBtn:SetPoint("TOPRIGHT", MerchantFrame, "TOPRIGHT", -34, -30)
    sellSafeBtn:SetBackdrop({
      bgFile = "Interface\\Buttons\\WHITE8X8",
      edgeFile = "Interface\\Buttons\\WHITE8X8",
      edgeSize = 1,
      insets = { left = 1, right = 1, top = 1, bottom = 1 }
    })
    sellSafeBtn:SetBackdropColor(0.08, 0.11, 0.15, 0.96)
    sellSafeBtn:SetBackdropBorderColor(0.82, 0.68, 0.41, 0.7)
    local lbl = sellSafeBtn:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
    lbl:SetPoint("CENTER")
    sellSafeBtn.label = lbl
    sellSafeBtn:SetScript("OnEnter", function(self)
      self:SetBackdropBorderColor(0.95, 0.79, 0.37, 1)
      GameTooltip:SetOwner(self, "ANCHOR_TOP")
      GameTooltip:AddLine("|cfff3c95fVendor Ledger — Sell Grey Junk|r")
      GameTooltip:AddLine("Sells ONLY grey junk (Poor quality) from your bags.", 1, 1, 1, true)
      GameTooltip:AddLine("|cff7fd693Never touches quest items, buff food, potions, white mats, or green+ gear.|r", 0.5, 0.85, 0.58, true)
      GameTooltip:Show()
    end)
    sellSafeBtn:SetScript("OnLeave", function(self)
      self:SetBackdropBorderColor(0.82, 0.68, 0.41, 0.7)
      GameTooltip:Hide()
    end)
    sellSafeBtn:SetScript("OnClick", function()
      if ns.SellSafeVendorItems then
        ns:SellSafeVendorItems()
        C_Timer.After(0.25, updateMerchantSellButton)
      end
    end)
  end

  if not sellFlipsBtn then
    sellFlipsBtn = CreateFrame("Button", "VendorLedgerMerchantFlipsBtn", MerchantFrame, "BackdropTemplate")
    sellFlipsBtn:SetSize(134, 22)
    sellFlipsBtn:SetPoint("RIGHT", sellSafeBtn, "LEFT", -4, 0)
    sellFlipsBtn:SetBackdrop({
      bgFile = "Interface\\Buttons\\WHITE8X8",
      edgeFile = "Interface\\Buttons\\WHITE8X8",
      edgeSize = 1,
      insets = { left = 1, right = 1, top = 1, bottom = 1 }
    })
    sellFlipsBtn:SetBackdropColor(0.08, 0.16, 0.12, 0.96)
    sellFlipsBtn:SetBackdropBorderColor(0.45, 0.85, 0.55, 0.8)
    local lbl = sellFlipsBtn:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
    lbl:SetPoint("CENTER")
    sellFlipsBtn.label = lbl
    sellFlipsBtn:SetScript("OnEnter", function(self)
      self:SetBackdropBorderColor(0.65, 0.95, 0.72, 1)
      GameTooltip:SetOwner(self, "ANCHOR_TOP")
      GameTooltip:AddLine("|cff7fd693Vendor Ledger — Cash Out AH -> Vendor Flips|r")
      GameTooltip:AddLine("Trade Goods in your bags where NPC pays MORE than AH:", 0.8, 0.85, 0.9, true)
      if ns.GetBagSellbackFlips then
        local _, summary = ns:GetBagSellbackFlips()
        for i, agg in ipairs(summary) do
          if i <= 10 then
            GameTooltip:AddDoubleLine(
              string.format("  %s x%d", agg.name, agg.count),
              ns:FormatMoney(agg.payout)
            )
          end
        end
        if #summary > 10 then
          GameTooltip:AddLine("  +" .. (#summary - 10) .. " more...", 0.6, 0.65, 0.72)
        end
      end
      GameTooltip:AddLine(" ")
      GameTooltip:AddLine("|cff909aa8Never sells quest items, food/consumables, gear, or ProfPlanner mats.|r", 0.6, 0.65, 0.72, true)
      GameTooltip:Show()
    end)
    sellFlipsBtn:SetScript("OnLeave", function(self)
      self:SetBackdropBorderColor(0.45, 0.85, 0.55, 0.8)
      GameTooltip:Hide()
    end)
    sellFlipsBtn:SetScript("OnClick", function()
      if ns.SellBagSellbackFlips then
        ns:SellBagSellbackFlips()
        C_Timer.After(0.25, updateMerchantSellButton)
      end
    end)
  end

  if ns.ScanInventory then
    local inv = ns:ScanInventory(false)
    local safeVal, safeStacks = 0, 0
    for _, it in ipairs(inv.items) do
      if it.verdict == "VENDOR" and it.quality == 0 and it.bagCount > 0 then
        safeStacks = safeStacks + 1
        safeVal = safeVal + (it.vendorTotal or 0)
      end
    end
    if safeStacks > 0 then
      sellSafeBtn.label:SetText("|cfff3c95fSell Junk|r (" .. ns:FormatMoney(safeVal) .. ")")
    else
      sellSafeBtn.label:SetText("|cff909aa8No Junk|r")
    end
    sellSafeBtn:Show()
  end

  if ns.GetBagSellbackFlips then
    local slots, _, flipTotal = ns:GetBagSellbackFlips()
    if #slots > 0 then
      sellFlipsBtn.label:SetText("|cff7fd693Sell Flips|r (" .. ns:FormatMoney(flipTotal) .. ")")
      sellFlipsBtn:Show()
    else
      sellFlipsBtn:Hide()
    end
  end
end

local function getOrCreateOverlay(slotIndex)
  if overlays[slotIndex] then return overlays[slotIndex] end
  local btn = _G["MerchantItem" .. slotIndex .. "ItemButton"]
  if not btn then return nil end

  local border = btn:CreateTexture(nil, "OVERLAY")
  border:SetAllPoints(btn)
  border:SetTexture("Interface\\Buttons\\UI-ActionButton-Border")
  border:SetBlendMode("ADD")
  border:Hide()

  local tag = btn:CreateFontString(nil, "OVERLAY", "NumberFontNormalSmall")
  tag:SetPoint("TOP", btn, "TOP", 0, -2)
  tag:SetJustifyH("CENTER")
  tag:Hide()

  overlays[slotIndex] = { border = border, tag = tag }
  return overlays[slotIndex]
end

local function clearOverlays()
  for _, ov in pairs(overlays) do
    ov.border:Hide()
    ov.tag:Hide()
  end
end

local function getMerchantSlotInfo(index)
  if C_MerchantFrame and C_MerchantFrame.GetItemInfo then
    local info = C_MerchantFrame.GetItemInfo(index)
    if info then
      return info.price or 0, info.stackCount or 1, info.numAvailable or -1
    end
  end
  if GetMerchantItemInfo then
    local _, _, price, quantity, numAvailable = GetMerchantItemInfo(index)
    return price or 0, quantity or 1, numAvailable or -1
  end
  return 0, 1, -1
end

local function getMerchantItemId(index)
  if GetMerchantItemID then
    local id = GetMerchantItemID(index)
    if id and id > 0 then return id end
  end
  local link = GetMerchantItemLink and GetMerchantItemLink(index) or nil
  if link then
    return tonumber(link:match("item:(%d+)"))
  end
  return nil
end

local function updateMerchantHighlights()
  clearOverlays()
  if not MerchantFrame or not MerchantFrame:IsShown() then return end
  if MerchantFrame.selectedTab and MerchantFrame.selectedTab ~= 1 then return end

  local page = MerchantFrame.page or 1
  local perPage = MERCHANT_ITEMS_PER_PAGE or 10
  local numItems = GetMerchantNumItems() or 0
  local minProfit = (VendorLedgerDB and VendorLedgerDB.minFlipCopper) or 500

  for slot = 1, perPage do
    local index = (page - 1) * perPage + slot
    if index <= numItems then
      local itemId = getMerchantItemId(index)
      if itemId then
        local price, quantity, numAvailable = getMerchantSlotInfo(index)
        local unitPrice = (price and quantity and quantity > 0) and math.floor(price / quantity) or price or 0
        local ahPrice = ns:GetAHPrice(itemId)
        local rare = ns.Data.RareSpawnsById[itemId]
        local ov = getOrCreateOverlay(slot)

        if ov and unitPrice > 0 then
          local netProfit = ahPrice and (math.floor(ahPrice * 0.95) - unitPrice) or nil
          local ppNeed = ns.GetProfPlannerNeedForItem and ns:GetProfPlannerNeedForItem(itemId) or nil
          local isAvailable = (numAvailable == -1 or (numAvailable and numAvailable > 0))
          if rare and numAvailable and numAvailable > 0 then
            ov.border:SetVertexColor(0.95, 0.79, 0.37, 0.95)
            ov.border:Show()
            ov.tag:SetText("|cfff3c95fRARE|r")
            ov.tag:Show()
          elseif ppNeed and isAvailable then
            ov.border:SetVertexColor(0.49, 0.78, 0.89, 0.95)
            ov.border:Show()
            if netProfit and netProfit >= minProfit then
              ov.tag:SetText("|cff7ec8e3ROUTE+|r")
            else
              ov.tag:SetText("|cff7ec8e3ROUTE|r")
            end
            ov.tag:Show()
          elseif netProfit and netProfit >= minProfit and isAvailable then
            ov.border:SetVertexColor(0.35, 0.9, 0.45, 0.85)
            ov.border:Show()
            if netProfit >= 10000 then
              ov.tag:SetText(string.format("|cff7fd693+%.1fg|r", netProfit / 10000))
            else
              ov.tag:SetText(string.format("|cff7fd693+%ds|r", math.floor(netProfit / 100)))
            end
            ov.tag:Show()
          end
        end
      end
    end
  end
end

local function scanRareMerchantStock()
  local guid = UnitGUID("npc")
  local npcId = ns:GetNpcIdFromGUID(guid)
  if not npcId then return end

  local tracked = ns.Data.RareSpawnsByNpc[npcId]
  if not tracked or #tracked == 0 then return end

  -- Build map of currently stocked items on this NPC
  local stocked = {}
  local numItems = GetMerchantNumItems() or 0
  for i = 1, numItems do
    local itemId = getMerchantItemId(i)
    if itemId then
      local price, _, numAvailable = getMerchantSlotInfo(i)
      stocked[itemId] = { numAvailable = numAvailable or 0, price = price or 0 }
    end
  end

  local foundAny = false
  local shouldAnnounce = (guid ~= lastAlertNpcGuid)
  lastAlertNpcGuid = guid

  for _, spawn in ipairs(tracked) do
    local info = stocked[spawn.id]
    if info and info.numAvailable > 0 then
      foundAny = true
      if shouldAnnounce then
        local ahPrice = ns:GetAHPrice(spawn.id)
        local buyCost = info.price > 0 and info.price or ns:EffectiveVendorCost(spawn.cost)
        local profitText = ahPrice
          and (" (" .. ns:FormatMoney(math.floor(ahPrice * 0.95) - buyCost, true) .. " est.)")
          or ""
        ns:Print("|cff7fd693IN STOCK at " .. spawn.vendor .. ":|r |cfff3c95f" .. spawn.name .. "|r" .. profitText)
      end
    else
      -- Automatically mark empty if not recently bought
      local cur = VendorLedgerDB.rareChecks and VendorLedgerDB.rareChecks[spawn.id]
      if not cur or cur.status ~= "bought" or (time() - (cur.at or 0)) >= (spawn.minM * 60) then
        ns:SetRareCheck(spawn.id, "empty")
      end
    end
  end

  if foundAny and shouldAnnounce and VendorLedgerDB.soundAlert then
    local soundId = (SOUNDKIT and SOUNDKIT.READY_CHECK) or 8960
    if C_Sound and C_Sound.PlaySound then
      pcall(C_Sound.PlaySound, soundId, "Master")
    elseif PlaySound then
      pcall(PlaySound, soundId, "Master")
    end
  end
end

function ns:InitMerchant()
  local f = CreateFrame("Frame")
  f:RegisterEvent("MERCHANT_SHOW")
  f:RegisterEvent("MERCHANT_UPDATE")
  f:RegisterEvent("MERCHANT_CLOSED")
  f:SetScript("OnEvent", function(_, event)
    if event == "MERCHANT_CLOSED" then
      lastAlertNpcGuid = nil
      clearOverlays()
      if sellSafeBtn then sellSafeBtn:Hide() end
      if sellFlipsBtn then sellFlipsBtn:Hide() end
      return
    end
    C_Timer.After(0.05, function()
      scanRareMerchantStock()
      updateMerchantHighlights()
      updateMerchantSellButton()
    end)
  end)

  if MerchantFrame_UpdateMerchantInfo then
    hooksecurefunc("MerchantFrame_UpdateMerchantInfo", updateMerchantHighlights)
  end

  -- Automatically log "bought" respawn timer the moment you purchase a tracked rare recipe!
  if BuyMerchantItem then
    hooksecurefunc("BuyMerchantItem", function(index)
      local itemId = getMerchantItemId(index)
      if itemId and ns.Data.RareSpawnsById[itemId] then
        ns:SetRareCheck(itemId, "bought")
        local spawn = ns.Data.RareSpawnsById[itemId]
        ns:Print("Logged |cff7fd693Bought|r for " .. spawn.name .. " — respawn window starts in ~" .. spawn.minM .. "m.")
      end
    end)
  end
end
