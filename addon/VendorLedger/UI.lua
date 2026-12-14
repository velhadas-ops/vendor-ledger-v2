local _, ns = ...

-- =========================================================================
-- Lightweight 5-Tab Dashboard (UI.lua)
--   1. Bag & Bank       -> Live bag/bank profit verdicts (Sell AH / DE / Vendor / Keep)
--   2. AH -> Vendor     -> Instant 0%-cut items priced below NPC sell value
--   3. Waylaid Crates   -> All 30 Durotar Supply crates, cheapest fills & Forgery Loop
--   4. Rare Vendors     -> 37 limited-stock rare spawns + Quick Hub /way Loops & timers
--   5. Cooldowns & Goal -> Compact Gold Goal tracker + 9 live profession cooldowns
-- =========================================================================

local BG_DARK = { 0.055, 0.07, 0.095, 0.96 }
local BG_CARD = { 0.085, 0.105, 0.14, 0.96 }
local BG_ROW = { 0.075, 0.095, 0.125, 0.9 }
local BG_ROW_ALT = { 0.09, 0.112, 0.15, 0.9 }
local BORDER_GOLD = { 0.82, 0.68, 0.41, 0.55 }
local BORDER_SUB = { 0.66, 0.73, 0.81, 0.22 }

local BACKDROP_SOLID = {
  bgFile = "Interface\\Buttons\\WHITE8X8",
  edgeFile = "Interface\\Buttons\\WHITE8X8",
  edgeSize = 1,
  insets = { left = 1, right = 1, top = 1, bottom = 1 }
}

local function stylePanel(frame, bg, border)
  frame:SetBackdrop(BACKDROP_SOLID)
  frame:SetBackdropColor(unpack(bg or BG_CARD))
  frame:SetBackdropBorderColor(unpack(border or BORDER_SUB))
end

local function makeButton(parent, label, width, height, onClick, accent)
  local btn = CreateFrame("Button", nil, parent, "BackdropTemplate")
  btn:SetSize(width, height)
  stylePanel(btn, accent and { 0.16, 0.30, 0.39, 0.95 } or { 0.10, 0.13, 0.17, 0.95 }, accent and BORDER_GOLD or BORDER_SUB)
  local txt = btn:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
  txt:SetPoint("CENTER")
  txt:SetText(label)
  btn.label = txt
  btn:SetScript("OnEnter", function(self)
    self:SetBackdropBorderColor(0.95, 0.79, 0.37, 0.85)
  end)
  btn:SetScript("OnLeave", function(self)
    self:SetBackdropBorderColor(unpack(self._active and BORDER_GOLD or (accent and BORDER_GOLD or BORDER_SUB)))
  end)
  btn:SetScript("OnClick", onClick)
  return btn
end

local function attachItemTooltip(frame, itemId, itemLink)
  frame:EnableMouse(true)
  frame:SetScript("OnEnter", function(self)
    if not itemId or itemId <= 0 then return end
    GameTooltip:SetOwner(self, "ANCHOR_RIGHT")
    if itemLink and GameTooltip.SetHyperlink then
      GameTooltip:SetHyperlink(itemLink)
    elseif GameTooltip.SetItemByID then
      GameTooltip:SetItemByID(itemId)
    else
      GameTooltip:SetHyperlink("item:" .. tostring(itemId))
    end
    GameTooltip:Show()
  end)
  frame:SetScript("OnLeave", function()
    GameTooltip:Hide()
  end)
end

local activeTab = "bags"
local bagFilter = "ALL"
local bagIncludeBank = true
local sellbackMinCopper = 50
local crateSortMode = "favor"
local crateMaxLevel = 60
local crateView = "crates"
local writTierFilter = "ALL"
local writTierButtons = {}
local crateHeaderCols = {}
local selectedHub = "All"

local tabButtons = {}
local tabPanels = {}
local bagRows = {}
local bagFilterButtons = {}
local sellbackRows = {}
local sellbackFilterButtons = {}
local crateRows = {}
local crateSortButtons = {}
local crateLevelButtons = {}
local rareRows = {}
local hubFilterButtons = {}
local cdRows = {}

function ns:InitUI()
  local f = CreateFrame("Frame", "VendorLedgerMainFrame", UIParent, "BackdropTemplate")
  f:SetSize(720, 480)
  f:SetPoint("CENTER")
  f:SetMovable(true)
  f:EnableMouse(true)
  f:RegisterForDrag("LeftButton")
  f:SetClampedToScreen(true)
  f:SetFrameStrata("HIGH")
  f:Hide()
  stylePanel(f, BG_DARK, BORDER_GOLD)
  table.insert(UISpecialFrames, "VendorLedgerMainFrame")

  f:SetScript("OnDragStart", f.StartMoving)
  f:SetScript("OnDragStop", f.StopMovingOrSizing)

  ns.mainFrame = f

  -- Header
  local header = CreateFrame("Frame", nil, f, "BackdropTemplate")
  header:SetPoint("TOPLEFT", 1, -1)
  header:SetPoint("TOPRIGHT", -1, -1)
  header:SetHeight(46)
  stylePanel(header, { 0.08, 0.10, 0.14, 1 }, { 0, 0, 0, 0 })

  local icon = header:CreateTexture(nil, "ARTWORK")
  icon:SetSize(26, 26)
  icon:SetPoint("LEFT", 12, 0)
  icon:SetTexture("Interface\\Icons\\INV_Misc_Coin_01")

  local title = header:CreateFontString(nil, "OVERLAY", "GameFontNormalLarge")
  title:SetPoint("LEFT", icon, "RIGHT", 10, 5)
  title:SetText("|cfff3c95fVendor Ledger|r")

  local sub = header:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
  sub:SetPoint("TOPLEFT", title, "BOTTOMLEFT", 0, -1)
  sub:SetTextColor(0.56, 0.60, 0.66)
  f.subTitle = sub

  local closeBtn = makeButton(header, "|cfff07a62X|r", 26, 24, function() f:Hide() end)
  closeBtn:SetPoint("RIGHT", -10, 0)

  local badgesBtn = makeButton(header, "Bag Badges: ON", 116, 24, function()
    VendorLedgerDB.bagOverlays = not (VendorLedgerDB.bagOverlays ~= false)
    if ns.RefreshAllBagOverlays then ns:RefreshAllBagOverlays(true) end
    ns:RefreshUI()
  end)
  badgesBtn:SetPoint("RIGHT", closeBtn, "LEFT", -8, 0)
  f.badgesBtn = badgesBtn

  -- 5 Clean Tabs
  local tabBar = CreateFrame("Frame", nil, f)
  tabBar:SetPoint("TOPLEFT", 12, -54)
  tabBar:SetPoint("TOPRIGHT", -12, -54)
  tabBar:SetHeight(28)

  local tabs = {
    { key = "bags", label = "Bag & Bank" },
    { key = "sellback", label = "AH -> Vendor" },
    { key = "crates", label = "Crates & Writs" },
    { key = "rare", label = "Rare Vendors" },
    { key = "cooldowns", label = "Cooldowns & Goal" }
  }
  local prevTab = nil
  for _, t in ipairs(tabs) do
    local b = makeButton(tabBar, t.label, 134, 26, function()
      ns:OpenTab(t.key)
    end)
    if prevTab then
      b:SetPoint("LEFT", prevTab, "RIGHT", 6, 0)
    else
      b:SetPoint("LEFT", 0, 0)
    end
    tabButtons[t.key] = b
    prevTab = b
  end

  local content = CreateFrame("Frame", nil, f)
  content:SetPoint("TOPLEFT", 12, -88)
  content:SetPoint("BOTTOMRIGHT", -12, 12)

  -- ==================== TAB 1: BAG & BANK ====================
  local bagsPanel = CreateFrame("Frame", nil, content)
  bagsPanel:SetAllPoints()
  tabPanels.bags = bagsPanel

  local bagCard = CreateFrame("Frame", nil, bagsPanel, "BackdropTemplate")
  bagCard:SetPoint("TOPLEFT", 0, 0)
  bagCard:SetPoint("TOPRIGHT", 0, 0)
  bagCard:SetHeight(66)
  stylePanel(bagCard, BG_CARD, BORDER_SUB)

  local bagSummaryTxt = bagCard:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
  bagSummaryTxt:SetPoint("TOPLEFT", 10, -8)
  bagSummaryTxt:SetPoint("TOPRIGHT", -10, -8)
  bagSummaryTxt:SetJustifyH("LEFT")
  bagsPanel.summaryTxt = bagSummaryTxt

  local bagHintTxt = bagCard:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
  bagHintTxt:SetPoint("TOPLEFT", bagSummaryTxt, "BOTTOMLEFT", 0, -4)
  bagHintTxt:SetPoint("TOPRIGHT", bagSummaryTxt, "BOTTOMRIGHT", 0, -4)
  bagHintTxt:SetJustifyH("LEFT")
  bagHintTxt:SetTextColor(0.56, 0.60, 0.66)
  bagsPanel.hintTxt = bagHintTxt

  local filterDefs = {
    { key = "ALL", label = "All", w = 44 },
    { key = "AH", label = "|cff7fd693Sell AH|r", w = 72 },
    { key = "DE", label = "|cffb589f7Disenchant|r", w = 86 },
    { key = "VENDOR", label = "|cfff3c95fVendor It|r", w = 80 },
    { key = "KEEP", label = "|cff7ec8e3Keep|r", w = 56 }
  }
  local prevF = nil
  for _, fd in ipairs(filterDefs) do
    local fb = makeButton(bagCard, fd.label, fd.w, 22, function()
      bagFilter = fd.key
      ns:RefreshBagsTab()
    end)
    if prevF then
      fb:SetPoint("LEFT", prevF, "RIGHT", 5, 0)
    else
      fb:SetPoint("BOTTOMLEFT", 10, 7)
    end
    bagFilterButtons[fd.key] = fb
    prevF = fb
  end

  local btnSellSafe = makeButton(bagCard, "|cfff3c95fSell Grey Junk|r", 108, 22, function()
    if ns.SellSafeVendorItems then ns:SellSafeVendorItems() end
    C_Timer.After(0.25, function() ns:RefreshBagsTab() end)
  end)
  btnSellSafe:SetPoint("BOTTOMRIGHT", -10, 7)

  local btnBankToggle = makeButton(bagCard, "Bags + Bank", 94, 22, function()
    bagIncludeBank = not bagIncludeBank
    ns:RefreshBagsTab()
  end)
  btnBankToggle:SetPoint("RIGHT", btnSellSafe, "LEFT", -6, 0)
  bagsPanel.btnBankToggle = btnBankToggle

  local bagHeader = CreateFrame("Frame", nil, bagsPanel, "BackdropTemplate")
  bagHeader:SetPoint("TOPLEFT", 0, -70)
  bagHeader:SetPoint("TOPRIGHT", -24, -70)
  bagHeader:SetHeight(22)
  stylePanel(bagHeader, { 0.06, 0.08, 0.11, 0.96 }, BORDER_SUB)

  local function makeBagCol(text, point, x, width, align)
    local fs = bagHeader:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
    fs:SetPoint(point, x, 0)
    if width then fs:SetWidth(width) end
    fs:SetJustifyH(align or "LEFT")
    fs:SetTextColor(0.60, 0.65, 0.72)
    fs:SetText(text)
  end
  makeBagCol("ITEM, LOCATION & REASON", "LEFT", 10, 300, "LEFT")
  makeBagCol("VERDICT", "LEFT", 316, 102, "CENTER")
  makeBagCol("NPC VENDOR", "LEFT", 422, 98, "RIGHT")
  makeBagCol("AH / EA · BEST VALUE", "RIGHT", -12, 144, "RIGHT")

  local bagScroll = CreateFrame("ScrollFrame", nil, bagsPanel, "UIPanelScrollFrameTemplate")
  bagScroll:SetPoint("TOPLEFT", 0, -94)
  bagScroll:SetPoint("BOTTOMRIGHT", -24, 0)
  local bagChild = CreateFrame("Frame", nil, bagScroll)
  bagChild:SetSize(670, 1)
  bagScroll:SetScrollChild(bagChild)

  local bagEmpty = bagChild:CreateFontString(nil, "OVERLAY", "GameFontHighlight")
  bagEmpty:SetPoint("TOPLEFT", 14, -20)
  bagEmpty:SetWidth(630)
  bagEmpty:SetJustifyH("LEFT")
  bagEmpty:SetTextColor(0.60, 0.65, 0.72)
  bagEmpty:Hide()
  bagsPanel.empty = bagEmpty
  bagsPanel.child = bagChild

  -- ==================== TAB 2: AH -> VENDOR (0% CUT) ====================
  local sbPanel = CreateFrame("Frame", nil, content)
  sbPanel:SetAllPoints()
  sbPanel:Hide()
  tabPanels.sellback = sbPanel

  local sbCard = CreateFrame("Frame", nil, sbPanel, "BackdropTemplate")
  sbCard:SetPoint("TOPLEFT", 0, 0)
  sbCard:SetPoint("TOPRIGHT", 0, 0)
  sbCard:SetHeight(66)
  stylePanel(sbCard, BG_CARD, BORDER_SUB)

  local sbSummaryTxt = sbCard:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
  sbSummaryTxt:SetPoint("TOPLEFT", 10, -8)
  sbSummaryTxt:SetPoint("TOPRIGHT", -10, -8)
  sbSummaryTxt:SetJustifyH("LEFT")
  sbPanel.summaryTxt = sbSummaryTxt

  local sbHintTxt = sbCard:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
  sbHintTxt:SetPoint("TOPLEFT", sbSummaryTxt, "BOTTOMLEFT", 0, -4)
  sbHintTxt:SetPoint("TOPRIGHT", sbSummaryTxt, "BOTTOMRIGHT", 0, -4)
  sbHintTxt:SetJustifyH("LEFT")
  sbHintTxt:SetTextColor(0.56, 0.60, 0.66)
  sbHintTxt:SetText("Buy ONLY below the NPC Vendor column -> sell straight to any NPC for instant 0%-cut gold.")

  local sbFilters = {
    { min = 25, label = "All (25c+)", w = 78 },
    { min = 50, label = "50c+ / ea", w = 76 },
    { min = 100, label = "|cff7fd6931s+ (Best)|r", w = 88 }
  }
  local prevSb = nil
  for _, sf in ipairs(sbFilters) do
    local b = makeButton(sbCard, sf.label, sf.w, 22, function()
      sellbackMinCopper = sf.min
      ns:RefreshSellbackTab()
    end)
    if prevSb then
      b:SetPoint("LEFT", prevSb, "RIGHT", 5, 0)
    else
      b:SetPoint("BOTTOMLEFT", 10, 7)
    end
    sellbackFilterButtons[sf.min] = b
    prevSb = b
  end

  local btnSbRefresh = makeButton(sbCard, "Refresh", 64, 22, function()
    ns:RefreshSellbackTab(true)
  end)
  btnSbRefresh:SetPoint("BOTTOMRIGHT", -10, 7)

  local btnSbSearchAll = makeButton(sbCard, "|cff7fd693Search Top 10 in AH|r", 142, 22, function()
    local deals = ns.ScanSellbackDeals and ns:ScanSellbackDeals(sellbackMinCopper, false) or {}
    ns:SearchSellbacksInAH(deals, 10)
  end, true)
  btnSbSearchAll:SetPoint("RIGHT", btnSbRefresh, "LEFT", -6, 0)

  local sbHeader = CreateFrame("Frame", nil, sbPanel, "BackdropTemplate")
  sbHeader:SetPoint("TOPLEFT", 0, -70)
  sbHeader:SetPoint("TOPRIGHT", -24, -70)
  sbHeader:SetHeight(22)
  stylePanel(sbHeader, { 0.06, 0.08, 0.11, 0.96 }, BORDER_SUB)

  local function makeSbCol(text, point, x, width, align)
    local fs = sbHeader:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
    fs:SetPoint(point, x, 0)
    if width then fs:SetWidth(width) end
    fs:SetJustifyH(align or "LEFT")
    fs:SetTextColor(0.60, 0.65, 0.72)
    fs:SetText(text)
  end
  makeSbCol("ITEM (BUY BELOW NPC PRICE)", "LEFT", 10, 260, "LEFT")
  makeSbCol("AH FLOOR", "LEFT", 280, 92, "RIGHT")
  makeSbCol("NPC PAYS (MAX)", "LEFT", 380, 102, "RIGHT")
  makeSbCol("PROFIT / EA", "LEFT", 490, 96, "RIGHT")
  makeSbCol("ACTION", "RIGHT", -12, 74, "CENTER")

  local sbScroll = CreateFrame("ScrollFrame", nil, sbPanel, "UIPanelScrollFrameTemplate")
  sbScroll:SetPoint("TOPLEFT", 0, -94)
  sbScroll:SetPoint("BOTTOMRIGHT", -24, 0)
  local sbChild = CreateFrame("Frame", nil, sbScroll)
  sbChild:SetSize(670, 1)
  sbScroll:SetScrollChild(sbChild)

  local sbEmpty = sbChild:CreateFontString(nil, "OVERLAY", "GameFontHighlight")
  sbEmpty:SetPoint("TOPLEFT", 14, -20)
  sbEmpty:SetWidth(630)
  sbEmpty:SetJustifyH("LEFT")
  sbEmpty:SetTextColor(0.60, 0.65, 0.72)
  sbEmpty:Hide()
  sbPanel.empty = sbEmpty
  sbPanel.child = sbChild

  -- ==================== TAB 3: WAYLAID CRATES (DUROTAR SUPPLY) ====================
  local cratesPanel = CreateFrame("Frame", nil, content)
  cratesPanel:SetAllPoints()
  cratesPanel:Hide()
  tabPanels.crates = cratesPanel

  local crateCard = CreateFrame("Frame", nil, cratesPanel, "BackdropTemplate")
  crateCard:SetPoint("TOPLEFT", 0, 0)
  crateCard:SetPoint("TOPRIGHT", 0, 0)
  crateCard:SetHeight(78)
  stylePanel(crateCard, BG_CARD, BORDER_SUB)

  local crateSummaryTxt = crateCard:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
  crateSummaryTxt:SetPoint("TOPLEFT", 10, -8)
  crateSummaryTxt:SetPoint("TOPRIGHT", -118, -8)
  crateSummaryTxt:SetJustifyH("LEFT")
  cratesPanel.summaryTxt = crateSummaryTxt

  local btnView = makeButton(crateCard, "View: Writs", 104, 20, function()
    crateView = (crateView == "crates") and "writs" or "crates"
    ns:RefreshCratesTab()
  end, true)
  btnView:SetPoint("TOPRIGHT", -8, -5)
  cratesPanel.btnView = btnView

  local crateHintTxt = crateCard:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
  crateHintTxt:SetPoint("TOPLEFT", crateSummaryTxt, "BOTTOMLEFT", 0, -4)
  crateHintTxt:SetPoint("TOPRIGHT", crateSummaryTxt, "BOTTOMRIGHT", 0, -4)
  crateHintTxt:SetJustifyH("LEFT")
  crateHintTxt:SetTextColor(0.56, 0.60, 0.66)
  cratesPanel.hintTxt = crateHintTxt

  local sortDefs = {
    { key = "favor", label = "|cff7fd693Best g/Favor|r", w = 86 },
    { key = "empty", label = "Empty Floor", w = 78 }
  }
  local prevCrateCtrl = nil
  for _, sd in ipairs(sortDefs) do
    local sb = makeButton(crateCard, sd.label, sd.w, 22, function()
      crateSortMode = sd.key
      ns:RefreshCratesTab()
    end)
    if prevCrateCtrl then
      sb:SetPoint("LEFT", prevCrateCtrl, "RIGHT", 4, 0)
    else
      sb:SetPoint("BOTTOMLEFT", 10, 7)
    end
    crateSortButtons[sd.key] = sb
    prevCrateCtrl = sb
  end

  local lvlDefs = {
    { lvl = 60, label = "All Lv35+", w = 64 },
    { lvl = 20, label = "Lv20+", w = 48 },
    { lvl = 10, label = "Lv10+", w = 48 }
  }
  for idx, ld in ipairs(lvlDefs) do
    local lb = makeButton(crateCard, ld.label, ld.w, 22, function()
      crateMaxLevel = ld.lvl
      ns:RefreshCratesTab()
    end)
    lb:SetPoint("LEFT", prevCrateCtrl, "RIGHT", idx == 1 and 8 or 4, 0)
    crateLevelButtons[ld.lvl] = lb
    prevCrateCtrl = lb
  end

  local btnLegacyRep = makeButton(crateCard, "Legacy +10%", 88, 22, function()
    VendorLedgerDB.legacyRepBonus = not (VendorLedgerDB.legacyRepBonus ~= false)
    if ns.InvalidateWritCache then ns:InvalidateWritCache() end
    ns:RefreshCratesTab()
  end)
  btnLegacyRep:SetPoint("LEFT", prevCrateCtrl, "RIGHT", 8, 0)
  cratesPanel.btnLegacyRep = btnLegacyRep

  -- Writs view: tier filter buttons occupy the same slot as the crate sort/level buttons
  local tierDefs = {
    { key = "ALL", label = "All Writs", w = 66 },
    { key = "A", label = "|cffb589f7Artisan|r", w = 64 },
    { key = "E", label = "|cff7ec8e3Expert|r", w = 58 },
    { key = "J", label = "|cff7fd693Journeyman|r", w = 80 }
  }
  local prevTier = nil
  for _, td in ipairs(tierDefs) do
    local tb = makeButton(crateCard, td.label, td.w, 22, function()
      writTierFilter = td.key
      ns:RefreshCratesTab()
    end)
    if prevTier then
      tb:SetPoint("LEFT", prevTier, "RIGHT", 4, 0)
    else
      tb:SetPoint("BOTTOMLEFT", 10, 7)
    end
    tb:Hide()
    writTierButtons[td.key] = tb
    prevTier = tb
  end

  local btnOrgClothWay = makeButton(crateCard, "Org Cloth /way", 94, 22, function()
    ns:SetWaypoint("Orgrimmar", 63.5, 51.1, "Rashona Straglash (Orgrimmar Cloth QM)", 1454)
  end)
  btnOrgClothWay:SetPoint("BOTTOMRIGHT", -10, 7)

  local btnCampWay = makeButton(crateCard, "|cfff3c95fCamp /way|r", 78, 22, function()
    ns:SetWaypoint("The Barrens", 42.0, 34.0, "Durotar Supply Camp (Kurvelk & Vendors)", 1413)
  end, true)
  btnCampWay:SetPoint("RIGHT", btnOrgClothWay, "LEFT", -5, 0)

  local crateHeader = CreateFrame("Frame", nil, cratesPanel, "BackdropTemplate")
  crateHeader:SetPoint("TOPLEFT", 0, -82)
  crateHeader:SetPoint("TOPRIGHT", -24, -82)
  crateHeader:SetHeight(22)
  stylePanel(crateHeader, { 0.06, 0.08, 0.11, 0.96 }, BORDER_SUB)

  local function makeCrateCol(text, point, x, width, align)
    local fs = crateHeader:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
    fs:SetPoint(point, x, 0)
    if width then fs:SetWidth(width) end
    fs:SetJustifyH(align or "LEFT")
    fs:SetTextColor(0.60, 0.65, 0.72)
    fs:SetText(text)
    return fs
  end
  crateHeaderCols[1] = makeCrateCol("WAYLAID CRATE (FAVOR · LV)", "LEFT", 10, 206, "LEFT")
  crateHeaderCols[2] = makeCrateCol("EMPTY AH", "LEFT", 220, 72, "RIGHT")
  crateHeaderCols[3] = makeCrateCol("CHEAPEST FILL BUNDLE", "LEFT", 300, 202, "LEFT")
  crateHeaderCols[4] = makeCrateCol("COST / FAVOR", "LEFT", 506, 82, "RIGHT")
  crateHeaderCols[5] = makeCrateCol("ACTION", "RIGHT", -10, 68, "CENTER")

  local crateScroll = CreateFrame("ScrollFrame", nil, cratesPanel, "UIPanelScrollFrameTemplate")
  crateScroll:SetPoint("TOPLEFT", 0, -106)
  crateScroll:SetPoint("BOTTOMRIGHT", -24, 0)
  local crateChild = CreateFrame("Frame", nil, crateScroll)
  crateChild:SetSize(670, 1)
  crateScroll:SetScrollChild(crateChild)

  local crateEmpty = crateChild:CreateFontString(nil, "OVERLAY", "GameFontHighlight")
  crateEmpty:SetPoint("TOPLEFT", 14, -20)
  crateEmpty:SetWidth(630)
  crateEmpty:SetJustifyH("LEFT")
  crateEmpty:SetTextColor(0.60, 0.65, 0.72)
  crateEmpty:Hide()
  cratesPanel.empty = crateEmpty
  cratesPanel.child = crateChild

  -- ==================== TAB 4: RARE VENDORS ====================
  local rarePanel = CreateFrame("Frame", nil, content)
  rarePanel:SetAllPoints()
  rarePanel:Hide()
  tabPanels.rare = rarePanel

  local hubBox = CreateFrame("Frame", nil, rarePanel, "BackdropTemplate")
  hubBox:SetPoint("TOPLEFT", 0, 0)
  hubBox:SetPoint("TOPRIGHT", 0, 0)
  hubBox:SetHeight(60)
  stylePanel(hubBox, BG_CARD, BORDER_SUB)

  local hubTitle = hubBox:CreateFontString(nil, "OVERLAY", "GameFontNormalSmall")
  hubTitle:SetPoint("TOPLEFT", 10, -7)
  hubTitle:SetText("|cfff3c95fQuick Hub /way Loops|r  |cff909aa8Click a hub to pin rare vendors & filter below|r")

  local honoredBtn = makeButton(hubBox, "Honored -10%: OFF", 120, 20, function()
    VendorLedgerDB.honored = not VendorLedgerDB.honored
    ns:RefreshUI()
  end)
  honoredBtn:SetPoint("TOPRIGHT", -8, -5)
  rarePanel.honoredBtn = honoredBtn

  local hubs = { "All", "Orgrimmar", "Undercity", "Booty Bay", "Everlook", "Moonglade" }
  local prevHub = nil
  for _, h in ipairs(hubs) do
    local w = h == "All" and 48 or 104
    local hb = makeButton(hubBox, h == "All" and "All" or (h .. " /way"), w, 24, function()
      selectedHub = h
      if h ~= "All" then ns:PinHubLoop(h) end
      ns:RefreshRareTab()
    end)
    if prevHub then
      hb:SetPoint("LEFT", prevHub, "RIGHT", 6, 0)
    else
      hb:SetPoint("BOTTOMLEFT", 10, 7)
    end
    hubFilterButtons[h] = hb
    prevHub = hb
  end

  local rareScroll = CreateFrame("ScrollFrame", nil, rarePanel, "UIPanelScrollFrameTemplate")
  rareScroll:SetPoint("TOPLEFT", 0, -68)
  rareScroll:SetPoint("BOTTOMRIGHT", -24, 0)
  local rareChild = CreateFrame("Frame", nil, rareScroll)
  rareChild:SetSize(670, 1)
  rareScroll:SetScrollChild(rareChild)
  rarePanel.child = rareChild

  -- ==================== TAB 3: COOLDOWNS & GOLD GOAL ====================
  local cdPanel = CreateFrame("Frame", nil, content)
  cdPanel:SetAllPoints()
  cdPanel:Hide()
  tabPanels.cooldowns = cdPanel

  -- Compact Gold Goal Strip at top
  local goalCard = CreateFrame("Frame", nil, cdPanel, "BackdropTemplate")
  goalCard:SetPoint("TOPLEFT", 0, 0)
  goalCard:SetPoint("TOPRIGHT", 0, 0)
  goalCard:SetHeight(104)
  stylePanel(goalCard, BG_CARD, BORDER_SUB)

  local goalHeadline = goalCard:CreateFontString(nil, "OVERLAY", "GameFontNormal")
  goalHeadline:SetPoint("TOPLEFT", 12, -9)
  cdPanel.goalHeadline = goalHeadline

  local statsText = goalCard:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
  statsText:SetPoint("TOPRIGHT", -12, -10)
  cdPanel.statsText = statsText

  local barBg = CreateFrame("Frame", nil, goalCard, "BackdropTemplate")
  barBg:SetPoint("TOPLEFT", 12, -32)
  barBg:SetPoint("TOPRIGHT", -12, -32)
  barBg:SetHeight(18)
  stylePanel(barBg, { 0.04, 0.055, 0.08, 1 }, BORDER_SUB)

  local barFill = barBg:CreateTexture(nil, "ARTWORK")
  barFill:SetPoint("TOPLEFT", 2, -2)
  barFill:SetPoint("BOTTOMLEFT", 2, 2)
  barFill:SetColorTexture(0.95, 0.79, 0.37, 0.9)
  barFill:SetWidth(1)
  cdPanel.barFill = barFill
  cdPanel.barBg = barBg

  local barPct = barBg:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
  barPct:SetPoint("CENTER")
  cdPanel.barPct = barPct

  local presets = {
    { gold = 90, title = "Lv 40 Mount" },
    { gold = 250, title = "Raid Prep" },
    { gold = 1000, title = "Epic Mount" },
    { gold = 2000, title = "Goblin Bank" }
  }
  local prevPreset = nil
  for _, pr in ipairs(presets) do
    local pb = makeButton(goalCard, pr.gold .. "g · " .. pr.title, 158, 22, function()
      VendorLedgerDB.goalGold = pr.gold
      VendorLedgerDB.goalTitle = pr.title
      ns:RefreshCooldownsTab()
    end)
    if prevPreset then
      pb:SetPoint("LEFT", prevPreset, "RIGHT", 6, 0)
    else
      pb:SetPoint("BOTTOMLEFT", 12, 10)
    end
    prevPreset = pb
  end

  local cdScroll = CreateFrame("ScrollFrame", nil, cdPanel, "UIPanelScrollFrameTemplate")
  cdScroll:SetPoint("TOPLEFT", 0, -112)
  cdScroll:SetPoint("BOTTOMRIGHT", -24, 0)
  local cdChild = CreateFrame("Frame", nil, cdScroll)
  cdChild:SetSize(670, 1)
  cdScroll:SetScrollChild(cdChild)
  cdPanel.child = cdChild

  -- Lightweight 30s ticker ONLY for countdown tabs when open
  C_Timer.NewTicker(30, function()
    if ns.mainFrame and ns.mainFrame:IsShown() and (activeTab == "rare" or activeTab == "cooldowns") then
      ns:RefreshUI()
    end
  end)
end

function ns:RefreshBagsTab()
  local p = tabPanels.bags
  local child = p.child
  for _, row in ipairs(bagRows) do row:Hide() end

  local inv = ns.ScanInventory and ns:ScanInventory(bagIncludeBank)
    or { items = {}, bankSource = "none", totals = { AH = { count = 0, value = 0, gain = 0 }, DE = { count = 0, value = 0, gain = 0 }, VENDOR = { count = 0, value = 0, gain = 0 }, KEEP = { count = 0, value = 0, gain = 0 } } }
  local t = inv.totals

  p.summaryTxt:SetText(
    "|cff7fd693Sell AH:|r " .. ns:FormatMoney(t.AH.value) .. " (" .. t.AH.count .. ")" ..
    "   ·   |cffb589f7Disenchant:|r " .. ns:FormatMoney(t.DE.value) .. " (" .. t.DE.count .. ")" ..
    "   ·   |cfff3c95fVendor It:|r " .. ns:FormatMoney(t.VENDOR.value) .. " (" .. t.VENDOR.count .. ")" ..
    "   ·   |cff7ec8e3Keep:|r " .. t.KEEP.count
  )

  local bankNote = bagIncludeBank
    and (inv.bankSource == "cached" and "Bank synced" or (inv.bankSource == "ProfPlanner" and "Bank via ProfPlanner" or "Open Bank once to sync bank"))
    or "Bags only"
  local extraTotal = (t.AH.gain or 0) + (t.DE.gain or 0)
  p.hintTxt:SetText(
    "Extra profit over vendoring: " .. ns:FormatMoney(extraTotal, true) .. "   ·   " .. bankNote
  )

  for key, btn in pairs(bagFilterButtons) do
    btn._active = (bagFilter == key)
    stylePanel(btn, btn._active and { 0.16, 0.30, 0.39, 0.95 } or { 0.10, 0.13, 0.17, 0.95 }, btn._active and BORDER_GOLD or BORDER_SUB)
  end
  p.btnBankToggle.label:SetText(bagIncludeBank and "|cff7ec8e3Bags + Bank|r" or "Bags Only")

  local filtered = {}
  for _, it in ipairs(inv.items) do
    if bagFilter == "ALL" or it.verdict == bagFilter then
      table.insert(filtered, it)
    end
  end

  local rowH = 40
  if #filtered == 0 then
    p.empty:SetText(
      "No matching items found.\n\n" ..
      "Run an |cfff3c95fAuctionator Full Scan|r at the AH so Vendor Ledger can price every item in your bags & bank."
    )
    p.empty:Show()
    child:SetHeight(1)
    return
  end
  p.empty:Hide()

  local qColors = { [0] = "|cff9d9d9d", [1] = "|cfff1efe9", [2] = "|cff1eff00", [3] = "|cff0070dd", [4] = "|cffa335ee" }
  local maxShow = math.min(#filtered, 80)
  for idx = 1, maxShow do
    local it = filtered[idx]
    local row = bagRows[idx]
    if not row then
      row = CreateFrame("Frame", nil, child, "BackdropTemplate")
      row:SetSize(670, rowH - 2)
      row.icon = row:CreateTexture(nil, "ARTWORK")
      row.icon:SetSize(24, 24)
      row.icon:SetPoint("LEFT", 8, 0)

      row.nameText = row:CreateFontString(nil, "OVERLAY", "GameFontNormalSmall")
      row.nameText:SetPoint("TOPLEFT", row.icon, "TOPRIGHT", 8, 0)
      row.nameText:SetWidth(272)
      row.nameText:SetJustifyH("LEFT")

      row.subText = row:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
      row.subText:SetPoint("TOPLEFT", row.nameText, "BOTTOMLEFT", 0, -1)
      row.subText:SetWidth(272)
      row.subText:SetJustifyH("LEFT")
      row.subText:SetTextColor(0.60, 0.65, 0.72)

      row.verdictText = row:CreateFontString(nil, "OVERLAY", "GameFontNormalSmall")
      row.verdictText:SetPoint("LEFT", 316, 0)
      row.verdictText:SetWidth(102)
      row.verdictText:SetJustifyH("CENTER")

      row.vendorText = row:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
      row.vendorText:SetPoint("LEFT", 422, 0)
      row.vendorText:SetWidth(98)
      row.vendorText:SetJustifyH("RIGHT")

      row.bestTop = row:CreateFontString(nil, "OVERLAY", "GameFontNormalSmall")
      row.bestTop:SetPoint("RIGHT", -10, 6)
      row.bestTop:SetWidth(144)
      row.bestTop:SetJustifyH("RIGHT")

      row.bestBot = row:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
      row.bestBot:SetPoint("RIGHT", -10, -7)
      row.bestBot:SetWidth(144)
      row.bestBot:SetJustifyH("RIGHT")

      bagRows[idx] = row
    end

    row:ClearAllPoints()
    row:SetPoint("TOPLEFT", 0, -(idx - 1) * rowH)
    stylePanel(row, idx % 2 == 0 and BG_ROW_ALT or BG_ROW, BORDER_SUB)
    row.icon:SetTexture(ns:GetItemIcon(it.id))

    local qc = qColors[it.quality or 1] or "|cfff1efe9"
    row.nameText:SetText(qc .. it.name .. "|r  |cff909aa8" .. it.locText .. "|r")
    row.subText:SetText(it.reason or "")
    row.verdictText:SetText(it.badge)
    row.vendorText:SetText(it.vendorTotal > 0 and ns:FormatMoney(it.vendorTotal) or "|cff667080—|r")

    if it.verdict == "AH" then
      row.bestTop:SetText("AH " .. ns:FormatMoney(it.ahPrice))
      row.bestBot:SetText("|cff909aa8Net stack " .. ns:FormatMoney(it.ahNetTotal) .. "|r")
    elseif it.verdict == "DE" then
      row.bestTop:SetText("|cffb589f7" .. ns:FormatMoney(it.deTotal) .. "|r")
      row.bestBot:SetText("|cff7fd693" .. ns:FormatMoney(it.gainVsVendor, true) .. " vs NPC|r")
    elseif it.verdict == "VENDOR" then
      row.bestTop:SetText(ns:FormatMoney(it.vendorTotal))
      row.bestBot:SetText("|cff909aa8Safe to vendor|r")
    else
      row.bestTop:SetText("|cff7ec8e3Protected|r")
      row.bestBot:SetText("|cff909aa8ProfPlanner route|r")
    end

    attachItemTooltip(row, it.id, it.itemLink)
    row:Show()
  end
  child:SetHeight(math.max(1, maxShow * rowH))
end

function ns:RefreshSellbackTab(forceRefresh)
  local p = tabPanels.sellback
  local child = p.child
  for _, row in ipairs(sellbackRows) do row:Hide() end

  local deals, totalAll = {}, 0
  if ns.ScanSellbackDeals then
    deals, totalAll = ns:ScanSellbackDeals(sellbackMinCopper, forceRefresh)
  end

  for minVal, btn in pairs(sellbackFilterButtons) do
    btn._active = (sellbackMinCopper == minVal)
    stylePanel(btn, btn._active and { 0.16, 0.30, 0.39, 0.95 } or { 0.10, 0.13, 0.17, 0.95 }, btn._active and BORDER_GOLD or BORDER_SUB)
  end

  p.summaryTxt:SetText(
    string.format(
      "|cff7fd693%d item(s) below NPC vendor price|r  |cff909aa8(%d total >=25c in your latest Auctionator scan · 0%% AH cut)|r",
      #deals, totalAll or #deals
    )
  )

  local rowH = 38
  if #deals == 0 then
    p.empty:SetText(
      "No fresh AH -> Vendor deals found at this minimum profit.\n\n" ..
      "1. Run an |cfff3c95fAuctionator Full Scan|r at the Auction House.\n" ..
      "2. Click |cfff3c95fRefresh|r (or try |cfff3c95fAll (25c+)|r above)."
    )
    p.empty:Show()
    child:SetHeight(1)
    return
  end
  p.empty:Hide()

  local qColors = { [0] = "|cff9d9d9d", [1] = "|cfff1efe9", [2] = "|cff1eff00", [3] = "|cff0070dd", [4] = "|cffa335ee" }
  local maxShow = math.min(#deals, 60)
  for idx = 1, maxShow do
    local s = deals[idx]
    local row = sellbackRows[idx]
    if not row then
      row = CreateFrame("Frame", nil, child, "BackdropTemplate")
      row:SetSize(670, rowH - 2)
      row.icon = row:CreateTexture(nil, "ARTWORK")
      row.icon:SetSize(24, 24)
      row.icon:SetPoint("LEFT", 8, 0)

      row.nameText = row:CreateFontString(nil, "OVERLAY", "GameFontNormalSmall")
      row.nameText:SetPoint("LEFT", row.icon, "RIGHT", 8, 0)
      row.nameText:SetWidth(235)
      row.nameText:SetJustifyH("LEFT")

      row.ahText = row:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
      row.ahText:SetPoint("LEFT", 280, 0)
      row.ahText:SetWidth(92)
      row.ahText:SetJustifyH("RIGHT")

      row.npcText = row:CreateFontString(nil, "OVERLAY", "GameFontNormalSmall")
      row.npcText:SetPoint("LEFT", 380, 0)
      row.npcText:SetWidth(102)
      row.npcText:SetJustifyH("RIGHT")

      row.profitText = row:CreateFontString(nil, "OVERLAY", "GameFontNormalSmall")
      row.profitText:SetPoint("LEFT", 490, 0)
      row.profitText:SetWidth(96)
      row.profitText:SetJustifyH("RIGHT")

      row.searchBtn = makeButton(row, "Search AH", 74, 22, nil)
      row.searchBtn:SetPoint("RIGHT", -8, 0)

      sellbackRows[idx] = row
    end

    row:ClearAllPoints()
    row:SetPoint("TOPLEFT", 0, -(idx - 1) * rowH)
    stylePanel(row, idx % 2 == 0 and BG_ROW_ALT or BG_ROW, BORDER_SUB)
    row.icon:SetTexture(ns:GetItemIcon(s.id))
    local qc = qColors[s.quality or 1] or "|cfff1efe9"
    row.nameText:SetText(qc .. s.name .. "|r")
    row.ahText:SetText(ns:FormatMoney(s.ah))
    row.npcText:SetText("|cfff3c95f" .. ns:FormatMoney(s.sellback) .. "|r")
    row.profitText:SetText(ns:FormatMoney(s.profit, true))
    attachItemTooltip(row, s.id)

    row.searchBtn:SetScript("OnClick", function()
      ns:SearchSellbacksInAH({ s }, 1)
    end)
    row:Show()
  end
  child:SetHeight(math.max(1, maxShow * rowH))
end

local function ensureCrateRow(idx, child, rowH)
  local row = crateRows[idx]
  if row then return row end
  row = CreateFrame("Frame", nil, child, "BackdropTemplate")
  row:SetSize(670, rowH - 2)

  row.icon = row:CreateTexture(nil, "ARTWORK")
  row.icon:SetSize(24, 24)
  row.icon:SetPoint("LEFT", 8, 0)

  row.nameText = row:CreateFontString(nil, "OVERLAY", "GameFontNormalSmall")
  row.nameText:SetPoint("TOPLEFT", row.icon, "TOPRIGHT", 8, 1)
  row.nameText:SetWidth(176)
  row.nameText:SetJustifyH("LEFT")

  row.subText = row:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
  row.subText:SetPoint("TOPLEFT", row.nameText, "BOTTOMLEFT", 0, -1)
  row.subText:SetWidth(176)
  row.subText:SetJustifyH("LEFT")
  row.subText:SetTextColor(0.60, 0.65, 0.72)

  row.emptyText = row:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
  row.emptyText:SetPoint("LEFT", 220, 0)
  row.emptyText:SetWidth(72)
  row.emptyText:SetJustifyH("RIGHT")

  row.fillTop = row:CreateFontString(nil, "OVERLAY", "GameFontNormalSmall")
  row.fillTop:SetPoint("LEFT", 300, 6)
  row.fillTop:SetWidth(202)
  row.fillTop:SetJustifyH("LEFT")

  row.fillBot = row:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
  row.fillBot:SetPoint("LEFT", 300, -7)
  row.fillBot:SetWidth(202)
  row.fillBot:SetJustifyH("LEFT")
  row.fillBot:SetTextColor(0.60, 0.65, 0.72)

  row.favorTop = row:CreateFontString(nil, "OVERLAY", "GameFontNormalSmall")
  row.favorTop:SetPoint("LEFT", 506, 6)
  row.favorTop:SetWidth(82)
  row.favorTop:SetJustifyH("RIGHT")

  row.favorBot = row:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
  row.favorBot:SetPoint("LEFT", 506, -7)
  row.favorBot:SetWidth(82)
  row.favorBot:SetJustifyH("RIGHT")
  row.favorBot:SetTextColor(0.60, 0.65, 0.72)

  row.buyBtn = makeButton(row, "|cff7fd693Buy AH|r", 68, 22, nil)
  row.buyBtn:SetPoint("RIGHT", -8, 0)

  crateRows[idx] = row
  return row
end

local function setActive(btn, active)
  btn._active = active
  stylePanel(btn, active and { 0.16, 0.30, 0.39, 0.95 } or { 0.10, 0.13, 0.17, 0.95 }, active and BORDER_GOLD or BORDER_SUB)
end

function ns:SetCratesSubView(view)
  crateView = (view == "writs") and "writs" or "crates"
end

function ns:RefreshWritsView(p)
  local child = p.child
  for key, btn in pairs(writTierButtons) do setActive(btn, writTierFilter == key) end

  local list = ns.ScanCraftsmanWrits and ns:ScanCraftsmanWrits(writTierFilter) or {}
  local priced, best = 0, nil
  for _, ev in ipairs(list) do
    if ev.net then
      priced = priced + 1
      if not best then best = ev end
    end
  end

  if best then
    p.summaryTxt:SetText(
      "|cfff3c95fBest Writ:|r |cff7fd693" .. best.writ.qty .. "x " .. best.writ.req .. "|r (" .. ns:GetWritTierName(best.writ.t) ..
      ") -> net " .. ns:FormatMoney(best.net) .. " for +" .. best.repGain .. " rep"
    )
  else
    p.summaryTxt:SetText(
      "|cfff3c95fCraftsman's Writs:|r Run an |cfff3c95fAuctionator Full Scan|r to price all 150 writs + their quest items."
    )
  end
  p.hintTxt:SetText(
    priced .. " of " .. #list .. " writs priced (writ + quest item - coin pouch)  ·  Click a row for /way to the turn-in NPC"
  )

  local rowH = 40
  local maxShow = math.min(#list, 60)
  if maxShow == 0 then
    p.empty:SetText("No Craftsman's Writs match this tier filter.")
    p.empty:Show()
    child:SetHeight(1)
    return
  end
  p.empty:Hide()

  local tierColor = { A = "|cffb589f7", E = "|cff7ec8e3", J = "|cff7fd693" }
  for idx = 1, maxShow do
    local ev = list[idx]
    local w = ev.writ
    local row = ensureCrateRow(idx, child, rowH)
    row:ClearAllPoints()
    row:SetPoint("TOPLEFT", 0, -(idx - 1) * rowH)
    stylePanel(row, idx % 2 == 0 and BG_ROW_ALT or BG_ROW, BORDER_SUB)
    row.icon:SetTexture(ns:GetItemIcon(w.reqId))

    local doneTag = (ns.IsWritDoneToday and ns:IsWritDoneToday(w)) and " |cff7fd693[Done]|r" or ""
    row.nameText:SetText("|cff0070dd" .. (w.qty > 1 and (w.qty .. "x ") or "") .. w.req .. "|r" .. doneTag)
    row.subText:SetText((tierColor[w.t] or "") .. ns:GetWritTierName(w.t) .. "|r · +" .. ev.repGain .. " rep")
    row.emptyText:SetText(ev.writFloor and ns:FormatMoney(ev.writFloor) or "|cff667080No scan|r")
    row.fillTop:SetText("Item " .. (ev.itemTotal and ns:FormatMoney(ev.itemTotal) or "|cff667080No scan|r"))
    row.fillBot:SetText((w.npc or "See quest log") .. (w.zone and (" · " .. w.zone) or ""))
    if ev.net then
      row.favorTop:SetText(ev.net <= 0 and ("|cff7fd693" .. ns:FormatMoney(-ev.net, true) .. "|r") or ns:FormatMoney(ev.net))
      row.favorBot:SetText(ev.copperPerRep and ev.copperPerRep > 0 and (ns:FormatMoney(math.floor(ev.copperPerRep + 0.5)) .. "/rep") or "free rep")
    else
      row.favorTop:SetText("|cff667080—|r")
      row.favorBot:SetText("")
    end

    attachItemTooltip(row, w.id)
    row:SetScript("OnMouseUp", function() ns:SetWritWaypoint(w) end)
    row.buyBtn:SetScript("OnClick", function()
      if ns.SearchWritInAH then ns:SearchWritInAH(ev) end
    end)
    row:Show()
  end
  child:SetHeight(math.max(1, maxShow * rowH))
end

function ns:RefreshCratesTab()
  local p = tabPanels.crates
  if not p then return end
  local child = p.child
  for _, row in ipairs(crateRows) do row:Hide() end

  local isWrits = (crateView == "writs")
  if p.btnView then
    p.btnView.label:SetText(isWrits and "View: Crates" or "|cff0070ddView: Writs|r")
  end
  for _, btn in pairs(crateSortButtons) do btn:SetShown(not isWrits) end
  for _, btn in pairs(crateLevelButtons) do btn:SetShown(not isWrits) end
  for _, btn in pairs(writTierButtons) do btn:SetShown(isWrits) end
  local headers = isWrits
    and { "WRIT QUEST ITEM (TIER · REP)", "WRIT AH", "QUEST ITEM · TURN-IN", "NET COST", "ACTION" }
    or { "WAYLAID CRATE (FAVOR · LV)", "EMPTY AH", "CHEAPEST FILL BUNDLE", "COST / FAVOR", "ACTION" }
  for i, fs in ipairs(crateHeaderCols) do fs:SetText(headers[i]) end

  local legacyOn = VendorLedgerDB.legacyRepBonus ~= false
  local repPerReceipt = legacyOn and 55 or 50
  local receiptsFriendlyToHonored = math.ceil(6000 / repPerReceipt)

  for key, btn in pairs(crateSortButtons) do
    btn._active = (crateSortMode == key)
    stylePanel(btn, btn._active and { 0.16, 0.30, 0.39, 0.95 } or { 0.10, 0.13, 0.17, 0.95 }, btn._active and BORDER_GOLD or BORDER_SUB)
  end
  for lvl, btn in pairs(crateLevelButtons) do
    btn._active = (crateMaxLevel == lvl)
    stylePanel(btn, btn._active and { 0.16, 0.30, 0.39, 0.95 } or { 0.10, 0.13, 0.17, 0.95 }, btn._active and BORDER_GOLD or BORDER_SUB)
  end
  if p.btnLegacyRep then
    p.btnLegacyRep._active = legacyOn
    p.btnLegacyRep.label:SetText(legacyOn and "|cff7fd693Legacy +10%|r" or "|cff909aa8Legacy: OFF|r")
    stylePanel(p.btnLegacyRep, legacyOn and { 0.16, 0.30, 0.39, 0.95 } or { 0.10, 0.13, 0.17, 0.95 }, legacyOn and BORDER_GOLD or BORDER_SUB)
  end

  if isWrits then
    ns:RefreshWritsView(p)
    return
  end

  local list, bestForgery, cheapestEmpty = {}, nil, nil
  if ns.ScanWaylaidCrates then
    list, bestForgery, cheapestEmpty = ns:ScanWaylaidCrates(crateSortMode, crateMaxLevel)
  end

  if bestForgery and bestForgery.bestFill and bestForgery.costPerReceipt then
    local fToH = bestForgery.costPerReceipt * receiptsFriendlyToHonored
    p.summaryTxt:SetText(
      "|cfff3c95fBest Forgery:|r |cff7fd693" .. bestForgery.crate.short .. "|r (" .. bestForgery.crate.favor .. "F) + " ..
      bestForgery.bestFill.qty .. "x " .. bestForgery.bestFill.name .. " -> " ..
      ns:FormatMoney(bestForgery.costPerReceipt) .. " / +" .. repPerReceipt .. "r (~" .. ns:FormatMoney(fToH) .. " Fr->Hon)"
    )
  else
    p.summaryTxt:SetText(
      "|cfff3c95fDurotar Supply & Logistics:|r Run an |cfff3c95fAuctionator Full Scan|r at the AH to price all 30 Waylaid Crates & 96 fills."
    )
  end

  if cheapestEmpty then
    p.hintTxt:SetText(
      "Cheapest throwaway empty crate: " .. cheapestEmpty.crate.short .. " (" .. ns:FormatMoney(cheapestEmpty.floor) .. ")  ·  Hover any row for all fill options"
    )
  else
    p.hintTxt:SetText(
      "Kurvelk Shadowhoof (/way The Barrens 42.0 34.0) sells Forged Receipts for 15 Favor -> +" .. repPerReceipt .. " rep with any empty crate."
    )
  end

  local rowH = 40
  if #list == 0 then
    p.empty:SetText("No Waylaid Crates match this level filter.")
    p.empty:Show()
    child:SetHeight(1)
    return
  end
  p.empty:Hide()

  for idx, ev in ipairs(list) do
    local c = ev.crate
    local row = ensureCrateRow(idx, child, rowH)

    row:ClearAllPoints()
    row:SetPoint("TOPLEFT", 0, -(idx - 1) * rowH)
    stylePanel(row, idx % 2 == 0 and BG_ROW_ALT or BG_ROW, BORDER_SUB)
    row.icon:SetTexture(ns:GetItemIcon(c.id))

    local qc = c.quality == 2 and "|cff1eff00" or "|cfff1efe9"
    row.nameText:SetText(qc .. c.short .. "|r")
    row.subText:SetText("|cfff3c95f" .. c.favor .. "F|r · Lv " .. c.reqLevel .. " · " .. #c.options .. " fills")
    row.emptyText:SetText(ev.crateFloor and ns:FormatMoney(ev.crateFloor) or "|cff667080No scan|r")

    if ev.bestFill then
      row.fillTop:SetText("|cff7fd693" .. ev.bestFill.qty .. "x " .. ev.bestFill.name .. "|r")
      row.fillBot:SetText("Fill " .. ns:FormatMoney(ev.bestFill.fillTotal) .. " (" .. ns:FormatMoney(ev.bestFill.unitPrice) .. " ea)")
      row.favorTop:SetText(ns:FormatMoney(ev.copperPerFavor) .. "/F")
      row.favorBot:SetText(ev.costPerReceipt and (ns:FormatMoney(ev.costPerReceipt) .. "/+" .. repPerReceipt .. "r") or "")
    else
      local firstOpt = c.options[1]
      row.fillTop:SetText(firstOpt and ("|cff909aa8" .. firstOpt.qty .. "x " .. firstOpt.name .. "|r") or "|cff667080—|r")
      row.fillBot:SetText("|cff667080Scan AH for fill prices|r")
      row.favorTop:SetText("|cff667080—|r")
      row.favorBot:SetText("")
    end

    attachItemTooltip(row, c.id)
    row:SetScript("OnMouseUp", nil)
    row.buyBtn:SetScript("OnClick", function()
      if ns.SearchCrateInAH then ns:SearchCrateInAH(ev) end
    end)
    row:Show()
  end
  child:SetHeight(math.max(1, #list * rowH))
end

function ns:RefreshRareTab()
  local p = tabPanels.rare
  local child = p.child
  for _, row in ipairs(rareRows) do row:Hide() end

  p.honoredBtn.label:SetText(VendorLedgerDB.honored and "|cff7fd693Honored -10%: ON|r" or "Honored -10%: OFF")

  for h, btn in pairs(hubFilterButtons) do
    btn._active = (selectedHub == h)
    stylePanel(btn, btn._active and { 0.16, 0.30, 0.39, 0.95 } or { 0.10, 0.13, 0.17, 0.95 }, btn._active and BORDER_GOLD or BORDER_SUB)
  end

  local list = {}
  for _, r in ipairs(ns.Data.RareSpawns) do
    if selectedHub == "All" or r.hub == selectedHub then
      local ah = ns:GetAHPrice(r.id)
      local buy = ns:EffectiveVendorCost(r.cost)
      local profit = ah and (math.floor(ah * 0.95) - buy) or nil
      table.insert(list, { spawn = r, ah = ah, buy = buy, profit = profit })
    end
  end
  table.sort(list, function(a, b)
    local pa = a.profit or -999999999
    local pb = b.profit or -999999999
    if pa ~= pb then return pa > pb end
    return a.spawn.name < b.spawn.name
  end)

  local rowH = 42
  for idx, entry in ipairs(list) do
    local r = entry.spawn
    local row = rareRows[idx]
    if not row then
      row = CreateFrame("Frame", nil, child, "BackdropTemplate")
      row:SetSize(670, rowH - 2)
      row.icon = row:CreateTexture(nil, "ARTWORK")
      row.icon:SetSize(26, 26)
      row.icon:SetPoint("LEFT", 8, 0)

      row.nameText = row:CreateFontString(nil, "OVERLAY", "GameFontNormalSmall")
      row.nameText:SetPoint("TOPLEFT", row.icon, "TOPRIGHT", 8, -1)
      row.nameText:SetWidth(225)
      row.nameText:SetJustifyH("LEFT")

      row.vendorText = row:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
      row.vendorText:SetPoint("TOPLEFT", row.nameText, "BOTTOMLEFT", 0, -1)
      row.vendorText:SetWidth(225)
      row.vendorText:SetJustifyH("LEFT")
      row.vendorText:SetTextColor(0.79, 0.64, 0.42)

      row.priceText = row:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
      row.priceText:SetPoint("LEFT", 268, 7)
      row.priceText:SetWidth(120)
      row.priceText:SetJustifyH("RIGHT")

      row.profitText = row:CreateFontString(nil, "OVERLAY", "GameFontNormalSmall")
      row.profitText:SetPoint("LEFT", 268, -7)
      row.profitText:SetWidth(120)
      row.profitText:SetJustifyH("RIGHT")

      row.timerText = row:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
      row.timerText:SetPoint("LEFT", 398, 0)
      row.timerText:SetWidth(100)
      row.timerText:SetJustifyH("CENTER")

      row.pinBtn = makeButton(row, "Pin", 42, 22, nil)
      row.pinBtn:SetPoint("RIGHT", -114, 0)

      row.boughtBtn = makeButton(row, "|cff7fd693Bought|r", 52, 22, nil)
      row.boughtBtn:SetPoint("RIGHT", -58, 0)

      row.emptyBtn = makeButton(row, "Empty", 48, 22, nil)
      row.emptyBtn:SetPoint("RIGHT", -6, 0)

      rareRows[idx] = row
    end

    row:ClearAllPoints()
    row:SetPoint("TOPLEFT", 0, -(idx - 1) * rowH)
    stylePanel(row, idx % 2 == 0 and BG_ROW_ALT or BG_ROW, BORDER_SUB)
    row.icon:SetTexture(ns:GetItemIcon(r.id))
    row.nameText:SetText("|cfff1efe9" .. r.name .. "|r")
    row.vendorText:SetText(r.vendor .. " · " .. r.zone .. " (" .. r.stock .. ")")
    row.priceText:SetText(ns:FormatMoney(entry.buy) .. " -> " .. ns:FormatMoney(entry.ah))
    row.profitText:SetText(entry.profit and ns:FormatMoney(entry.profit, true) or "|cff667080No AH scan|r")

    local phase, timerLabel = ns:GetRareTimer(r)
    if phase == "open" then
      row.timerText:SetText("|cff7fd693" .. timerLabel .. "|r")
    elseif phase == "cooling" then
      row.timerText:SetText("|cfff3c95f" .. timerLabel .. "|r")
    elseif phase == "empty" then
      row.timerText:SetText("|cff909aa8" .. timerLabel .. "|r")
    else
      row.timerText:SetText("|cff667080" .. timerLabel .. "|r")
    end

    attachItemTooltip(row, r.id)
    row.pinBtn:SetScript("OnClick", function()
      ns:SetWaypoint(r.zone, r.x, r.y, r.vendor .. " (" .. r.name .. ")", r.mapId)
    end)
    row.boughtBtn:SetScript("OnClick", function()
      ns:SetRareCheck(r.id, "bought")
    end)
    row.emptyBtn:SetScript("OnClick", function()
      ns:SetRareCheck(r.id, "empty")
    end)
    row:Show()
  end
  child:SetHeight(math.max(1, #list * rowH))
end

function ns:RefreshCooldownsTab()
  local p = tabPanels.cooldowns
  local child = p.child

  -- Update compact Gold Goal header
  local curMoney = GetMoney() or 0
  local targetCopper = math.max(10000, (VendorLedgerDB.goalGold or 1000) * 10000)
  local remaining = math.max(0, targetCopper - curMoney)
  local pct = math.min(100, (curMoney / targetCopper) * 100)
  local earnedToday = (VendorLedgerCharDB and VendorLedgerCharDB.earnedToday) or 0

  p.goalHeadline:SetText("|cfff3c95f" .. (VendorLedgerDB.goalTitle or "Gold Goal") .. "|r  (" .. (VendorLedgerDB.goalGold or 1000) .. "g)")
  p.statsText:SetText(
    "Gold: " .. ns:FormatMoney(curMoney) ..
    "  ·  Need: " .. ns:FormatMoney(remaining) ..
    "  ·  Today: " .. ns:FormatMoney(earnedToday, true)
  )
  local barW = p.barBg:GetWidth()
  local totalW = (barW and barW > 50) and (barW - 4) or 664
  p.barFill:SetWidth(math.max(2, totalW * (pct / 100)))
  p.barPct:SetText(string.format("%.1f%%", pct))

  -- Update Cooldowns rows
  for _, row in ipairs(cdRows) do row:Hide() end
  local rowH = 44
  for idx, cd in ipairs(ns.Data.Cooldowns) do
    local row = cdRows[idx]
    if not row then
      row = CreateFrame("Frame", nil, child, "BackdropTemplate")
      row:SetSize(670, rowH - 2)
      row.icon = row:CreateTexture(nil, "ARTWORK")
      row.icon:SetSize(28, 28)
      row.icon:SetPoint("LEFT", 8, 0)

      row.nameText = row:CreateFontString(nil, "OVERLAY", "GameFontNormal")
      row.nameText:SetPoint("TOPLEFT", row.icon, "TOPRIGHT", 8, 0)

      row.subText = row:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
      row.subText:SetPoint("TOPLEFT", row.nameText, "BOTTOMLEFT", 0, -1)
      row.subText:SetTextColor(0.56, 0.60, 0.66)

      row.profitText = row:CreateFontString(nil, "OVERLAY", "GameFontNormalSmall")
      row.profitText:SetPoint("LEFT", 310, 0)
      row.profitText:SetWidth(110)
      row.profitText:SetJustifyH("RIGHT")

      row.cdText = row:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
      row.cdText:SetPoint("LEFT", 430, 0)
      row.cdText:SetWidth(90)
      row.cdText:SetJustifyH("CENTER")

      row.markBtn = makeButton(row, "Mark used", 74, 22, nil)
      row.markBtn:SetPoint("RIGHT", -56, 0)

      row.resetBtn = makeButton(row, "Reset", 46, 22, nil)
      row.resetBtn:SetPoint("RIGHT", -6, 0)

      cdRows[idx] = row
    end

    local prodPrice = ns:GetAHPrice(cd.productId)
    local matCost = 0
    local matsOk = true
    for _, m in ipairs(cd.mats) do
      local pr = ns:GetAHPrice(m[1])
      if pr then matCost = matCost + pr * m[2] else matsOk = false end
    end
    local profit = (prodPrice and matsOk) and (math.floor(prodPrice * 0.95) - matCost) or nil
    local rem = ns:GetCooldownStatus(cd)

    row:ClearAllPoints()
    row:SetPoint("TOPLEFT", 0, -(idx - 1) * rowH)
    stylePanel(row, idx % 2 == 0 and BG_ROW_ALT or BG_ROW, BORDER_SUB)
    row.icon:SetTexture(ns:GetItemIcon(cd.productId))
    row.nameText:SetText("|cfff1efe9" .. cd.name .. "|r")
    row.subText:SetText(cd.prof .. " · " .. (cd.hours % 24 == 0 and (cd.hours / 24 .. "d CD") or (cd.hours .. "h CD")))
    row.profitText:SetText(profit and ns:FormatMoney(profit, true) or "|cff667080Scan AH|r")
    row.cdText:SetText(ns:FormatDuration(rem))
    attachItemTooltip(row, cd.productId)

    row.markBtn:SetScript("OnClick", function()
      VendorLedgerCharDB.cooldowns[cd.key] = time()
      ns:RefreshCooldownsTab()
    end)
    row.resetBtn:SetScript("OnClick", function()
      VendorLedgerCharDB.cooldowns[cd.key] = nil
      ns:RefreshCooldownsTab()
    end)
    row:Show()
  end
  child:SetHeight(math.max(1, #ns.Data.Cooldowns * rowH))
end

function ns:RefreshUI()
  if not ns.mainFrame then return end
  ns.mainFrame.subTitle:SetText(
    "Recent scanned prices via " .. ns:GetPriceSourceName() .. " · Lightweight v" .. ns.VERSION
  )
  if ns.mainFrame.badgesBtn then
    ns.mainFrame.badgesBtn.label:SetText(
      VendorLedgerDB.bagOverlays ~= false and "|cff7fd693Bag Badges: ON|r" or "|cff909aa8Bag Badges: OFF|r"
    )
  end

  for key, btn in pairs(tabButtons) do
    btn._active = (activeTab == key)
    stylePanel(btn, btn._active and { 0.16, 0.30, 0.39, 0.95 } or { 0.10, 0.13, 0.17, 0.95 }, btn._active and BORDER_GOLD or BORDER_SUB)
  end
  for key, panel in pairs(tabPanels) do
    panel:SetShown(activeTab == key)
  end

  if activeTab == "bags" then
    ns:RefreshBagsTab()
  elseif activeTab == "sellback" then
    ns:RefreshSellbackTab()
  elseif activeTab == "crates" then
    ns:RefreshCratesTab()
  elseif activeTab == "rare" then
    ns:RefreshRareTab()
  elseif activeTab == "cooldowns" then
    ns:RefreshCooldownsTab()
  end
end

function ns:GetActiveTab()
  return activeTab
end

function ns:OpenTab(key)
  if key == "goal" then key = "cooldowns" end
  if key == "rep" or key == "durotar" or key == "crate" or key == "favor" then key = "crates" end
  if not tabPanels[key] then key = "bags" end
  activeTab = key
  if ns.mainFrame then
    ns.mainFrame:Show()
    ns:RefreshUI()
  end
end

function ns:ToggleUI()
  if not ns.mainFrame then return end
  if ns.mainFrame:IsShown() then
    ns.mainFrame:Hide()
  else
    ns.mainFrame:Show()
    ns:RefreshUI()
  end
end
