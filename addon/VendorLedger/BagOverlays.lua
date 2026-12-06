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
--   Green  +Xg / +Xs / AH  -> SELL ON AH (beats NPC vendor & disenchant)
--   Purple DE              -> DISENCHANT (beats NPC vendor & net AH)
--   Gold   NPC             -> VENDOR IT (safe to sell to any NPC)
--   Cyan   KEEP            -> Protected for your ProfPlanner route
-- =========================================================================

local C = C_Container
local hookedBagAddons = {}
local overlayRegistry = setmetatable({}, { __mode = "k" })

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

  local pill = holder:CreateTexture(nil, "OVERLAY", nil, 1)
  pill:SetPoint("TOPLEFT", holder, "TOPLEFT", 1, -1)
  pill:SetPoint("TOPRIGHT", holder, "TOPRIGHT", -1, -1)
  pill:SetHeight(12)
  pill:SetColorTexture(0.03, 0.04, 0.06, 0.78)
  pill:Hide()

  local tag = holder:CreateFontString(nil, "OVERLAY", "NumberFontNormalSmall")
  tag:SetPoint("TOP", holder, "TOP", 0, -1)
  tag:SetJustifyH("CENTER")
  tag:Hide()

  local ov = { holder = holder, border = border, pill = pill, tag = tag }
  button._vlOverlay = ov
  overlayRegistry[button] = ov
  return ov
end

local function hideOverlay(button)
  local ov = button and button._vlOverlay
  if not ov then return end
  ov.border:Hide()
  ov.pill:Hide()
  ov.tag:Hide()
end

local function formatCompactProfit(copper)
  if not copper or copper <= 0 then return "AH" end
  if copper >= 100000 then
    return string.format("+%dg", math.floor(copper / 10000))
  elseif copper >= 10000 then
    return string.format("+%.1fg", copper / 10000)
  elseif copper >= 100 then
    return string.format("+%ds", math.floor(copper / 100))
  end
  return "AH"
end

function ns:ApplyBagSlotOverlay(button, itemId, count, isBound, quality, hasNoValue)
  if not button then return end
  if VendorLedgerDB and VendorLedgerDB.bagOverlays == false then
    hideOverlay(button)
    return
  end
  if not itemId or itemId <= 0 or hasNoValue or not ns.AnalyzeItemExit then
    hideOverlay(button)
    return
  end

  local info = ns:AnalyzeItemExit(itemId, count or 1, isBound == true, quality)
  if not info then
    hideOverlay(button)
    return
  end

  local ov = getOrCreateSlotOverlay(button)
  if not ov then return end

  if info.verdict == "AH" then
    ov.border:SetVertexColor(0.32, 0.90, 0.48, 0.85)
    ov.border:Show()
    ov.pill:Show()
    ov.tag:SetText("|cff7fd693" .. formatCompactProfit(info.gainVsVendor) .. "|r")
    ov.tag:Show()
  elseif info.verdict == "DE" then
    ov.border:SetVertexColor(0.71, 0.54, 0.97, 0.88)
    ov.border:Show()
    ov.pill:Show()
    ov.tag:SetText("|cffb589f7DE|r")
    ov.tag:Show()
  elseif info.verdict == "KEEP" then
    ov.border:SetVertexColor(0.49, 0.78, 0.89, 0.85)
    ov.border:Show()
    ov.pill:Show()
    ov.tag:SetText("|cff7ec8e3KEEP|r")
    ov.tag:Show()
  elseif info.verdict == "VENDOR" then
    -- Subtle pill only (no bright glow) so profitable AH/DE/KEEP slots pop visually
    ov.border:Hide()
    ov.pill:Show()
    ov.tag:SetText("|cfff3c95fNPC|r")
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
  if C and C.GetContainerItemInfo then
    local info = C.GetContainerItemInfo(bag, slot)
    if type(info) == "table" and info.itemID then
      ns:ApplyBagSlotOverlay(button, info.itemID, info.stackCount, info.isBound, info.quality, info.hasNoValue)
    else
      hideOverlay(button)
    end
  elseif GetContainerItemInfo then
    local _, count, _, quality, _, _, link, _, hasNoValue, itemId = GetContainerItemInfo(bag, slot)
    if not itemId and type(link) == "string" then
      itemId = tonumber(link:match("item:(%d+)"))
    end
    if itemId then
      ns:ApplyBagSlotOverlay(button, itemId, count, false, quality, hasNoValue)
    else
      hideOverlay(button)
    end
  else
    hideOverlay(button)
  end
end

-- Update a Bagnon / BagBrother item button directly from its self.info table.
local function updateBagBrotherButton(button)
  if not button then return end
  local info = button.info
  if not button.hasItem or type(info) ~= "table" or not info.itemID then
    hideOverlay(button)
    return
  end
  -- Bagnon sometimes omits stackCount/isBound on cached frames; read live container info when not cached
  local itemId = info.itemID
  local count = info.stackCount or 1
  local bound = info.isBound == true
  local quality = info.quality
  local hasNoValue = info.hasNoValue == true

  if button.IsCached and not button:IsCached() and button.GetBag and button.GetID and C and C.GetContainerItemInfo then
    local bag, slot = button:GetBag(), button:GetID()
    if type(bag) == "number" and type(slot) == "number" then
      local live = C.GetContainerItemInfo(bag, slot)
      if type(live) == "table" and live.itemID == itemId then
        count = live.stackCount or count
        bound = live.isBound == true
        quality = live.quality or quality
        hasNoValue = live.hasNoValue == true
      end
    end
  end

  ns:ApplyBagSlotOverlay(button, itemId, count, bound, quality, hasNoValue)
end

local BAG_ADDON_NAMES = { "Bagnon", "Combuctor", "BagBrother" }

local function hookBagBrother()
  for _, addonName in ipairs(BAG_ADDON_NAMES) do
    if not hookedBagAddons[addonName] then
      local BB = rawget(_G, addonName)
      if type(BB) == "table" and BB.Item and type(BB.Item.Update) == "function" then
        hookedBagAddons[addonName] = true
        hooksecurefunc(BB.Item, "Update", updateBagBrotherButton)
        rawset(BB.Item, "__bindList", nil)
        if type(BB.ContainerItem) == "table" then
          if type(BB.ContainerItem.Update) == "function" then
            hooksecurefunc(BB.ContainerItem, "Update", updateBagBrotherButton)
          end
          rawset(BB.ContainerItem, "__bindList", nil)
        end
        -- Also refresh any Bagnon buttons that were already constructed before our hook
        if BB.Frames and type(BB.Frames.Update) == "function" then
          pcall(BB.Frames.Update, BB.Frames)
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

function ns:RefreshAllBagOverlays()
  -- 1. Refresh Bagnon / Combuctor / BagBrother frames if loaded
  hookBagBrother()
  if VendorLedgerDB and VendorLedgerDB.bagOverlays == false then
    for btn in pairs(overlayRegistry) do
      hideOverlay(btn)
    end
    return
  end

  for _, addonName in ipairs(BAG_ADDON_NAMES) do
    local BB = rawget(_G, addonName)
    if type(BB) == "table" and BB.Frames and type(BB.Frames.Update) == "function" then
      pcall(BB.Frames.Update, BB.Frames)
    end
  end
  -- Also re-evaluate every tracked Bagnon button directly in case Bagnon cached its bindList earlier
  for btn in pairs(overlayRegistry) do
    if btn.info then
      updateBagBrotherButton(btn)
    end
  end

  -- 2. Refresh Blizzard default bags
  if ContainerFrameCombinedBags and ContainerFrameCombinedBags:IsShown() then
    updateBlizzardContainerFrame(ContainerFrameCombinedBags)
  end
  for i = 1, (NUM_CONTAINER_FRAMES or 13) do
    local f = _G["ContainerFrame" .. i]
    if f and f:IsShown() then
      updateBlizzardContainerFrame(f)
    end
  end

  -- 3. Refresh Blizzard default bank slots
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
  f:RegisterEvent("BAG_UPDATE_DELAYED")
  f:RegisterEvent("BANKFRAME_OPENED")
  f:SetScript("OnEvent", function(_, event, arg1)
    if event == "ADDON_LOADED" and (arg1 == "BagBrother" or arg1 == "Bagnon" or arg1 == "Bagnon_Bank") then
      hookBagBrother()
    elseif event == "PLAYER_ENTERING_WORLD" then
      C_Timer.After(1.0, function()
        hookBagBrother()
        ns:RefreshAllBagOverlays()
      end)
    elseif event == "BAG_UPDATE_DELAYED" or event == "BANKFRAME_OPENED" then
      C_Timer.After(0.08, function()
        ns:RefreshAllBagOverlays()
      end)
    end
  end)
end
