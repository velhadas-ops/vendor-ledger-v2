local _, ns = ...

local function updatePosition(btn, angleDeg)
  local rad = math.rad(angleDeg or 215)
  local radius = 80
  btn:ClearAllPoints()
  btn:SetPoint("CENTER", Minimap, "CENTER", math.cos(rad) * radius, math.sin(rad) * radius)
end

function ns:InitMinimap()
  if not Minimap then return end

  local btn = CreateFrame("Button", "VendorLedgerMinimapButton", Minimap)
  btn:SetSize(31, 31)
  btn:SetFrameStrata("MEDIUM")
  btn:SetFrameLevel(8)
  btn:RegisterForClicks("LeftButtonUp", "RightButtonUp")
  btn:RegisterForDrag("LeftButton")
  btn:SetHighlightTexture("Interface\\Minimap\\UI-Minimap-ZoomButton-Highlight")

  local bg = btn:CreateTexture(nil, "BACKGROUND")
  bg:SetSize(20, 20)
  bg:SetPoint("CENTER", 0, 0)
  bg:SetTexture("Interface\\Icons\\INV_Misc_Coin_01")
  bg:SetTexCoord(0.08, 0.92, 0.08, 0.92)

  local border = btn:CreateTexture(nil, "OVERLAY")
  border:SetSize(53, 53)
  border:SetPoint("TOPLEFT", 0, 0)
  border:SetTexture("Interface\\Minimap\\MiniMap-TrackingBorder")

  updatePosition(btn, VendorLedgerDB.minimapAngle or 215)

  btn:SetScript("OnDragStart", function(self)
    self:SetScript("OnUpdate", function()
      local mx, my = Minimap:GetCenter()
      local cx, cy = GetCursorPosition()
      local scale = Minimap:GetEffectiveScale()
      cx, cy = cx / scale, cy / scale
      local deg = math.deg(math.atan2(cy - my, cx - mx))
      VendorLedgerDB.minimapAngle = deg
      updatePosition(self, deg)
    end)
  end)

  btn:SetScript("OnDragStop", function(self)
    self:SetScript("OnUpdate", nil)
  end)

  btn:SetScript("OnClick", function(_, button)
    if IsShiftKeyDown and IsShiftKeyDown() then
      ns:OpenTab("crates")
    elseif button == "RightButton" then
      ns:OpenTab("rare")
    else
      ns:ToggleUI()
    end
  end)

  btn:SetScript("OnEnter", function(self)
    GameTooltip:SetOwner(self, "ANCHOR_LEFT")
    GameTooltip:AddLine("|cfff3c95fVendor Ledger|r |cff909aa8v" .. ns.VERSION .. "|r")
    local cur = GetMoney() or 0
    local goalG = VendorLedgerDB.goalGold or 1000
    local pct = math.min(100, (cur / math.max(10000, goalG * 10000)) * 100)
    GameTooltip:AddDoubleLine("Gold Goal (" .. goalG .. "g):", string.format("|cfff3c95f%.1f%%|r (%s)", pct, ns:FormatMoney(cur)))
    GameTooltip:AddDoubleLine("AH Price Source:", "|cff7fd693" .. ns:GetPriceSourceName() .. "|r")
    GameTooltip:AddDoubleLine("ProfPlanner Bridge:", (ns.HasProfPlanner and ns:HasProfPlanner()) and "|cff7ec8e3Connected|r" or "|cff909aa8Not loaded|r")
    GameTooltip:AddLine(" ")
    GameTooltip:AddLine("|cff909aa8Left-click: Toggle Ledger (/vl)|r")
    GameTooltip:AddLine("|cff909aa8Shift-click: Waylaid Crates (/vl crates)|r")
    GameTooltip:AddLine("|cff909aa8Right-click: Rare Vendor Spawns|r")
    GameTooltip:AddLine("|cff909aa8Drag: Move minimap button|r")
    GameTooltip:Show()
  end)

  btn:SetScript("OnLeave", function()
    GameTooltip:Hide()
  end)
end
