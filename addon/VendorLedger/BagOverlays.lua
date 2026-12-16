local _, ns = ...

-- =========================================================================
-- Direct Bag & Bank Item Slot Overlays (BagOverlays.lua)
-- =========================================================================
-- Paints crisp, color-coded profit badges directly onto item icons inside:
--   * Bagnon / BagBrother (Bags, Bank, Reagent Bag, Guild Bank)
--   * Blizzard Default Bags (Classic ContainerFrame & Modern Combined Bags)
--   * Blizzard Default Bank Frame
--
-- Badges:
--   Green  AH Xg / Xs      -> latest scanned per-item buyout, not stack profit
--   Purple DE              -> DISENCHANT (beats NPC vendor & net AH)
--   Gold   NPC             -> VENDOR IT (safe to sell to any NPC)
--   Cyan   KEEP            -> Protected for your ProfPlanner route
-- =========================================================================

local C = C_Container
local hookedBagAddons = {}
local overlayRegistry = setmetatable({}, { __mode = "k" })
local overlayTicker = nil

local function hasVisibleOverlayOrBagsTab()
  for btn in pairs(overlayRegistry) do
    if btn.IsVisible and btn:IsVisible() then return true end
  end
  local curTab = (ns.GetActiveTab and ns:GetActiveTab()) or ns.activeTab
  return (ns.mainFrame and ns.mainFrame:IsShown() and curTab == "bags") or false
end

local function stopOverlayTicker()
  if overlayTicker and overlayTicker.Cancel then
    overlayTicker:Cancel()
  end
  overlayTicker = nil
end

local function ensureOverlayTicker()
  if overlayTicker or not (C_Timer and C_Timer.NewTicker) then return end
  if not hasVisibleOverlayOrBagsTab() then return end
  overlayTicker = C_Timer.NewTicker(30, function()
    if InCombatLockdown and InCombatLockdown() then return end
    local visible = false
    for btn in pairs(overlayRegistry) do
      if btn.IsVisible and btn:IsVisible() then visible = true break end
    end
    local curTab = (ns.GetActiveTab and ns:GetActiveTab()) or ns.activeTab
    local bagsTabOpen = ns.mainFrame and ns.mainFrame:IsShown() and curTab == "bags"
    if not visible and not bagsTabOpen then
      stopOverlayTicker()
      return
    end
    if visible then
      if ns.InvalidateInventoryCache then ns:InvalidateInventoryCache() end
      ns:RefreshAllBagOverlays(true)
    end
    if bagsTabOpen and ns.RefreshBagsTab then
      ns:RefreshBagsTab()
    end
  end)
end

local function getOrCreateSlotOverlay(button)
  if not button then return nil end
  if button._vlOverlay then return button._vlOverlay end

  local holder = CreateFrame("Frame", nil, button)
  holder:SetAllPoints(button)
  holder:SetFrameLevel((button:GetFrameLevel() or 1) + 4)

  local border = holder:CreateTexture(nil, "OVERLAY")
  border:SetAllPoints(holder)
  border:SetTexture("Interface\\Buttons\\UI-ActionButton-Border")
  border:SetBlendMode("ADD")
  border:Hide()

  -- Tiny outlined corner text (no opaque bar covering the item icon!)
  local tag = holder:CreateFontString(nil, "OVERLAY")
  local fontPath = STANDARD_TEXT_FONT or "Fonts\\FRIZQT__.TTF"
  tag:SetFont(fontPath, 9, "OUTLINE")
  tag:SetShadowOffset(1, -1)
  tag:SetShadowColor(0, 0, 0, 0.9)
  tag:SetPoint("TOPLEFT", holder, "TOPLEFT", 2, -1)
  tag:SetJustifyH("LEFT")
  tag:Hide()

  local ov = { holder = holder, border = border, tag = tag }
  button._vlOverlay = ov
  overlayRegistry[button] = ov
  return ov
end

local function hideOverlay(button)
  if not button then return end
  button._vlKey = nil
  local ov = button._vlOverlay
  if not ov then return end
  ov.border:Hide()
  ov.tag:Hide()
end

local function formatCompactPrice(copper)
  if not copper or copper <= 0 then return "?" end
  if copper >= 100000 then
    return string.format("%dg", math.floor(copper / 10000))
  elseif copper >= 10000 then
    return string.format("%.1fg", copper / 10000)
  elseif copper >= 100 then
    return string.format("%ds", math.floor(copper / 100))
  end
  return tostring(math.floor(copper)) .. "c"
end

function ns:ApplyBagSlotOverlay(button, itemId, count, isBound, quality, hasNoValue, itemLink)
  if not button then return end
  if VendorLedgerDB and VendorLedgerDB.bagOverlays == false then
    hideOverlay(button)
    return
  end
  if not itemId or itemId <= 0 or not ns.AnalyzeItemExit then
    hideOverlay(button)
    return
  end

  -- Fast skip if this exact button already rendered this exact item+stack+cache generation
  local key = tostring(itemLink or itemId) .. ":" .. tostring(count or 1) .. ":" .. (isBound and "1" or "0") .. ":" .. tostring(quality or "") .. ":" .. tostring(ns._vlCacheGen or 1)
  if button._vlKey == key and button._vlOverlay then
    if not overlayTicker and button.IsVisible and button:IsVisible() then
      ensureOverlayTicker()
    end
    return
  end
  button._vlKey = key

  local info = ns:AnalyzeItemExit(itemId, count or 1, isBound == true, quality, itemLink)
  if not info then
    hideOverlay(button)
    return
  end

  local ov = getOrCreateSlotOverlay(button)
  if not ov then return end
  if button.IsVisible and button:IsVisible() then
    ensureOverlayTicker()
  end

  if info.verdict == "AH" then
    local goldTier = info.ahPrice and info.ahPrice >= 10000
    if goldTier then
      ov.border:SetVertexColor(1.0, 0.82, 0.0, 0.65)
      ov.border:Show()
      ov.tag:SetText("|cffffd100AH " .. formatCompactPrice(info.ahPrice) .. "|r")
      ov.tag:Show()
    else
      ov.border:SetVertexColor(0.32, 0.90, 0.48, 0.38)
      ov.border:Show()
      ov.tag:SetText("|cff7fd693AH " .. formatCompactPrice(info.ahPrice) .. "|r")
      ov.tag:Show()
    end
  elseif info.verdict == "DE" then
    if info.deTotal and info.deTotal >= 10000 then
      ov.border:SetVertexColor(1.0, 0.82, 0.0, 0.55)
      ov.border:Show()
      ov.tag:SetText("|cffffd100DE|r")
      ov.tag:Show()
    else
      ov.border:SetVertexColor(0.71, 0.54, 0.97, 0.48)
      ov.border:Show()
      ov.tag:SetText("|cffb589f7DE|r")
      ov.tag:Show()
    end
  elseif info.verdict == "KEEP" then
    ov.border:SetVertexColor(0.49, 0.78, 0.89, 0.42)
    ov.border:Show()
    ov.tag:SetText("|cff7ec8e3RT|r")
    ov.tag:Show()
  elseif info.verdict == "VENDOR" then
    -- Muted silver tag (no border glow) so bright Gold is reserved strictly for 1g+ items
    ov.border:Hide()
    ov.tag:SetText("|cff9fa6b2$|r")
    ov.tag:Show()
  else
    hideOverlay(button)
  end
end

-- Update a standard Blizzard container button given bag & slot.
local function updateBlizzardButton(button, bag, slot)
  if not button then return end
  if bag == nil or slot == nil then
    hideOverlay(button)
    return
  end
  if ns.IsBagSlotQuestItem and ns:IsBagSlotQuestItem(bag, slot) then
    hideOverlay(button)
    return
  end
  if C and C.GetContainerItemInfo then
    local info = C.GetContainerItemInfo(bag, slot)
    if type(info) == "table" and info.itemID then
      ns:ApplyBagSlotOverlay(button, info.itemID, info.stackCount, info.isBound, info.quality, info.hasNoValue, info.hyperlink)
    else
      hideOverlay(button)
    end
  elseif GetContainerItemInfo then
    local _, count, _, quality, _, _, link, _, hasNoValue, itemId, isBound = GetContainerItemInfo(bag, slot)
    if not itemId and type(link) == "string" then
      itemId = tonumber(link:match("item:(%d+)"))
    end
    if itemId then
      ns:ApplyBagSlotOverlay(button, itemId, count, isBound == true, quality, hasNoValue, link)
    else
      hideOverlay(button)
    end
  else
    hideOverlay(button)
  end
end

-- Update a Bagnon / BagBrother item button directly from its self.info table.
-- Uses self.info directly (zero extra C_Container API calls per slot!).
local function updateBagBrotherButton(button)
  if not button then return end
  local info = button.info
  if not button.hasItem or type(info) ~= "table" or not info.itemID then
    hideOverlay(button)
    return
  end
  if info.isQuestItem or info.questID then
    hideOverlay(button)
    return
  end
  local count = info.stackCount or 1
  local isBound = info.isBound == true
  local fastKey = tostring(info.hyperlink or info.itemID) .. ":" .. tostring(count) .. ":" .. (isBound and "1" or "0") .. ":" .. tostring(info.quality or "") .. ":" .. tostring(ns._vlCacheGen or 1)
  if button._vlKey == fastKey and button._vlOverlay then
    if not overlayTicker and button.IsVisible and button:IsVisible() then
      ensureOverlayTicker()
    end
    return
  end
  local bag = button.bag or (button.GetBag and button:GetBag())
  local slot = button.GetID and button:GetID()
  if bag ~= nil and slot ~= nil and ns.IsBagSlotQuestItem and ns:IsBagSlotQuestItem(bag, slot) then
    hideOverlay(button)
    return
  end
  ns:ApplyBagSlotOverlay(
    button,
    info.itemID,
    count,
    isBound,
    info.quality,
    info.hasNoValue == true,
    info.hyperlink
  )
end

local BAG_ADDON_NAMES = { "Bagnon", "Combuctor", "BagBrother" }

local function hookBagBrother()
  for _, addonName in ipairs(BAG_ADDON_NAMES) do
    if not hookedBagAddons[addonName] then
      local BB = rawget(_G, addonName)
      if type(BB) == "table" and BB.Item and type(BB.Item.Update) == "function" then
        hookedBagAddons[addonName] = true
        -- Hook ONLY BB.Item.Update (ContainerItem:Update calls Super:Update, so hooking both ran twice per slot!)
        hooksecurefunc(BB.Item, "Update", updateBagBrotherButton)
        rawset(BB.Item, "__bindList", nil)
        if type(BB.ContainerItem) == "table" then
          rawset(BB.ContainerItem, "__bindList", nil)
        end
      end
    end
  end
end

local function updateBlizzardContainerFrame(frame)
  if not frame then return end
  -- Modern / WoW Forever combined & individual ContainerFrameMixin
  if frame.EnumerateValidItems then
    for _, btn in frame:EnumerateValidItems() do
      local bag = btn.GetBagID and btn:GetBagID() or (btn:GetParent() and btn:GetParent():GetID())
      local slot = btn:GetID()
      updateBlizzardButton(btn, bag, slot)
    end
    return
  end
  -- Classic Era ContainerFrame_Update fallback
  local frameName = frame.GetName and frame:GetName()
  local bagId = frame.GetID and frame:GetID()
  if frameName and bagId then
    local numSlots = frame.size or (C and C.GetContainerNumSlots and C.GetContainerNumSlots(bagId)) or 0
    for i = 1, numSlots do
      local btn = _G[frameName .. "Item" .. i]
      if btn then
        updateBlizzardButton(btn, bagId, btn:GetID())
      end
    end
  end
end

function ns:RefreshAllBagOverlays(forceFullRedraw)
  hookBagBrother()
  if VendorLedgerDB and VendorLedgerDB.bagOverlays == false then
    for btn in pairs(overlayRegistry) do
      hideOverlay(btn)
    end
    return
  end

  -- Only force Bagnon.Frames:Update() when explicitly requested (e.g. toggling Bag Badges ON)
  if forceFullRedraw then
    for btn in pairs(overlayRegistry) do btn._vlKey = nil end
    for _, addonName in ipairs(BAG_ADDON_NAMES) do
      local BB = rawget(_G, addonName)
      if type(BB) == "table" and BB.Frames and type(BB.Frames.Update) == "function" then
        pcall(BB.Frames.Update, BB.Frames)
        break
      end
    end
  end

  -- Refresh Blizzard default bags only if visible (skipped completely when Bagnon is active!)
  if ContainerFrameCombinedBags and ContainerFrameCombinedBags:IsShown() then
    updateBlizzardContainerFrame(ContainerFrameCombinedBags)
  end
  for i = 1, (NUM_CONTAINER_FRAMES or 13) do
    local f = _G["ContainerFrame" .. i]
    if f and f:IsShown() then
      updateBlizzardContainerFrame(f)
    end
  end

  -- Refresh Blizzard default bank slots only if visible
  if BankFrame and BankFrame:IsShown() then
    local bankContainer = (Enum and Enum.BagIndex and Enum.BagIndex.Bank) or BANK_CONTAINER or -1
    for i = 1, (NUM_BANKGENERIC_SLOTS or 28) do
      local btn = _G["BankFrameItem" .. i]
      if btn and btn:IsShown() then
        updateBlizzardButton(btn, bankContainer, btn:GetID())
      end
    end
  end
end

function ns:InitBagOverlays()
  hookBagBrother()

  -- Blizzard Classic ContainerFrame_Update
  if ContainerFrame_Update then
    hooksecurefunc("ContainerFrame_Update", updateBlizzardContainerFrame)
  end

  -- Blizzard Modern / Forever ContainerFrameMixin
  if ContainerFrameMixin and ContainerFrameMixin.UpdateItems then
    hooksecurefunc(ContainerFrameMixin, "UpdateItems", updateBlizzardContainerFrame)
  end
  if ContainerFrameCombinedBags and ContainerFrameCombinedBags.UpdateItems then
    hooksecurefunc(ContainerFrameCombinedBags, "UpdateItems", updateBlizzardContainerFrame)
  end

  -- Blizzard BankFrame item update
  if BankFrameItemButton_Update then
    hooksecurefunc("BankFrameItemButton_Update", function(btn)
      if btn and not btn.isBag then
        local bankContainer = (Enum and Enum.BagIndex and Enum.BagIndex.Bank) or BANK_CONTAINER or -1
        updateBlizzardButton(btn, bankContainer, btn:GetID())
      end
    end)
  end

  local f = CreateFrame("Frame")
  f:RegisterEvent("ADDON_LOADED")
  f:RegisterEvent("PLAYER_ENTERING_WORLD")
  f:RegisterEvent("AUCTION_HOUSE_CLOSED")
  f:SetScript("OnEvent", function(_, event, arg1)
    if event == "ADDON_LOADED" and (arg1 == "BagBrother" or arg1 == "Bagnon" or arg1 == "Bagnon_Bank") then
      hookBagBrother()
    elseif event == "PLAYER_ENTERING_WORLD" then
      C_Timer.After(1.0, function()
        hookBagBrother()
      end)
    elseif event == "AUCTION_HOUSE_CLOSED" then
      -- Refresh overlays once after AH scan/closing so new prices show up
      C_Timer.After(0.5, function()
        ns:RefreshAllBagOverlays(true)
        ensureOverlayTicker()
      end)
    end
  end)
end
