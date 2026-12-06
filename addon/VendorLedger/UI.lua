local _, ns = ...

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

local function attachItemTooltip(frame, itemId)
  frame:EnableMouse(true)
  frame:SetScript("OnEnter", function(self)
    if not itemId or itemId <= 0 then return end
    GameTooltip:SetOwner(self, "ANCHOR_RIGHT")
    if GameTooltip.SetItemByID then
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
local profSubView = "route"
local selectedHub = "All"
local flipSearch = ""
local tabButtons = {}
local tabPanels = {}
local bagRows = {}
local bagFilterButtons = {}
local profRows = {}
local profRouteButtons = {}
local rareRows = {}
local flipRows = {}
local cdRows = {}
local hubFilterButtons = {}
ns.selectedProfRouteId = nil
ns.selectedProfScope = "step"

function ns:InitUI()
  local f = CreateFrame("Frame", "VendorLedgerMainFrame", UIParent, "BackdropTemplate")
  f:SetSize(760, 510)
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
  header:SetHeight(48)
  stylePanel(header, { 0.08, 0.10, 0.14, 1 }, { 0, 0, 0, 0 })

  local icon = header:CreateTexture(nil, "ARTWORK")
  icon:SetSize(28, 28)
  icon:SetPoint("LEFT", 12, 0)
  icon:SetTexture("Interface\\Icons\\INV_Misc_Coin_01")

  local title = header:CreateFontString(nil, "OVERLAY", "GameFontNormalLarge")
  title:SetPoint("LEFT", icon, "RIGHT", 10, 6)
  title:SetText("|cfff3c95fVendor Ledger|r")

  local sub = header:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
  sub:SetPoint("TOPLEFT", title, "BOTTOMLEFT", 0, -1)
  sub:SetTextColor(0.56, 0.60, 0.66)
  f.subTitle = sub

  local closeBtn = makeButton(header, "|cfff07a62X|r", 26, 26, function() f:Hide() end)
  closeBtn:SetPoint("RIGHT", -10, 0)

  local honoredBtn = makeButton(header, "Honored -10%: OFF", 122, 26, function()
    VendorLedgerDB.honored = not VendorLedgerDB.honored
    ns:RefreshUI()
  end)
  honoredBtn:SetPoint("RIGHT", closeBtn, "LEFT", -8, 0)
  f.honoredBtn = honoredBtn

  local badgesBtn = makeButton(header, "Bag Badges: ON", 116, 26, function()
    VendorLedgerDB.bagOverlays = not VendorLedgerDB.bagOverlays
    if ns.RefreshAllBagOverlays then ns:RefreshAllBagOverlays(true) end
    ns:RefreshUI()
  end)
  badgesBtn:SetPoint("RIGHT", honoredBtn, "LEFT", -6, 0)
  f.badgesBtn = badgesBtn

  -- Tab Bar
  local tabBar = CreateFrame("Frame", nil, f)
  tabBar:SetPoint("TOPLEFT", 12, -56)
  tabBar:SetPoint("TOPRIGHT", -12, -56)
  tabBar:SetHeight(28)

  local tabs = {
    { key = "bags", label = "Bag & Bank" },
    { key = "prof", label = "Prof & AH" },
    { key = "rare", label = "Rare Vendors" },
    { key = "flips", label = "Vendor Flips" },
    { key = "goal", label = "Gold Goal" },
    { key = "cooldowns", label = "Cooldowns" }
  }
  local prevTab = nil
  for _, t in ipairs(tabs) do
    local b = makeButton(tabBar, t.label, 118, 26, function()
      ns:OpenTab(t.key)
    end)
    if prevTab then
      b:SetPoint("LEFT", prevTab, "RIGHT", 5, 0)
    else
      b:SetPoint("LEFT", 0, 0)
    end
    tabButtons[t.key] = b
    prevTab = b
  end

  local content = CreateFrame("Frame", nil, f)
  content:SetPoint("TOPLEFT", 12, -90)
  content:SetPoint("BOTTOMRIGHT", -12, 12)

  -- ==================== TAB 00: BAG & BANK ANALYZER ====================
  local bagsPanel = CreateFrame("Frame", nil, content)
  bagsPanel:SetAllPoints()
  tabPanels.bags = bagsPanel

  local bagCard = CreateFrame("Frame", nil, bagsPanel, "BackdropTemplate")
  bagCard:SetPoint("TOPLEFT", 0, 0)
  bagCard:SetPoint("TOPRIGHT", 0, 0)
  bagCard:SetHeight(68)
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
    { key = "AH", label = "|cff7fd693Sell AH|r", w = 74 },
    { key = "DE", label = "|cffb589f7Disenchant|r", w = 88 },
    { key = "VENDOR", label = "|cfff3c95fVendor It|r", w = 82 },
    { key = "KEEP", label = "|cff7ec8e3Keep|r", w = 58 }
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

  local btnSellSafe = makeButton(bagCard, "|cfff3c95fSell Grey Junk|r", 112, 22, function()
    if ns.SellSafeVendorItems then ns:SellSafeVendorItems() end
    C_Timer.After(0.25, function() ns:RefreshBagsTab() end)
  end)
  btnSellSafe:SetPoint("BOTTOMRIGHT", -10, 7)
  bagsPanel.btnSellSafe = btnSellSafe

  local btnBankToggle = makeButton(bagCard, "Bags + Bank", 96, 22, function()
    bagIncludeBank = not bagIncludeBank
    ns:RefreshBagsTab()
  end)
  btnBankToggle:SetPoint("RIGHT", btnSellSafe, "LEFT", -6, 0)
  bagsPanel.btnBankToggle = btnBankToggle

  local bagHeader = CreateFrame("Frame", nil, bagsPanel, "BackdropTemplate")
  bagHeader:SetPoint("TOPLEFT", 0, -72)
  bagHeader:SetPoint("TOPRIGHT", -24, -72)
  bagHeader:SetHeight(22)
  stylePanel(bagHeader, { 0.06, 0.08, 0.11, 0.96 }, BORDER_SUB)

  local function makeBagCol(text, point, x, width, align)
    local fs = bagHeader:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
    fs:SetPoint(point, x, 0)
    if width then fs:SetWidth(width) end
    fs:SetJustifyH(align or "LEFT")
    fs:SetTextColor(0.60, 0.65, 0.72)
    fs:SetText(text)
    return fs
  end
  makeBagCol("ITEM, LOCATION & REASON", "LEFT", 10, 315, "LEFT")
  makeBagCol("VERDICT", "LEFT", 332, 108, "CENTER")
  makeBagCol("NPC VENDOR", "LEFT", 446, 105, "RIGHT")
  makeBagCol("BEST VALUE & GAIN", "RIGHT", -12, 148, "RIGHT")

  local bagScroll = CreateFrame("ScrollFrame", nil, bagsPanel, "UIPanelScrollFrameTemplate")
  bagScroll:SetPoint("TOPLEFT", 0, -96)
  bagScroll:SetPoint("BOTTOMRIGHT", -24, 0)
  local bagChild = CreateFrame("Frame", nil, bagScroll)
  bagChild:SetSize(710, 1)
  bagScroll:SetScrollChild(bagChild)

  local bagEmpty = bagChild:CreateFontString(nil, "OVERLAY", "GameFontHighlight")
  bagEmpty:SetPoint("TOPLEFT", 14, -20)
  bagEmpty:SetWidth(660)
  bagEmpty:SetJustifyH("LEFT")
  bagEmpty:SetTextColor(0.60, 0.65, 0.72)
  bagEmpty:Hide()
  bagsPanel.empty = bagEmpty
  bagsPanel.child = bagChild

  -- ==================== TAB 0: PROFPLANNER & AUCTIONATOR ====================
  local profPanel = CreateFrame("Frame", nil, content)
  profPanel:SetAllPoints()
  profPanel:Hide()
  tabPanels.prof = profPanel

  -- Row 1: Profession Picker Bar
  local profPickBar = CreateFrame("Frame", nil, profPanel, "BackdropTemplate")
  profPickBar:SetPoint("TOPLEFT", 0, 0)
  profPickBar:SetPoint("TOPRIGHT", 0, 0)
  profPickBar:SetHeight(34)
  stylePanel(profPickBar, BG_CARD, BORDER_SUB)
  profPanel.pickBar = profPickBar

  local pickLbl = profPickBar:CreateFontString(nil, "OVERLAY", "GameFontNormalSmall")
  pickLbl:SetPoint("LEFT", 10, 0)
  pickLbl:SetText("|cfff3c95fProfession:|r")
  profPanel.pickLbl = pickLbl

  local btnSubSnipe = makeButton(profPickBar, "|cff7fd693Sellbacks (0)|r", 112, 22, function()
    profSubView = "sellbacks"
    ns:RefreshProfTab()
  end)
  btnSubSnipe:SetPoint("RIGHT", -8, 0)
  profPanel.btnSubSnipe = btnSubSnipe

  -- Row 2: Active Route Summary + Scope Toggle + Auctionator Actions
  local profCard = CreateFrame("Frame", nil, profPanel, "BackdropTemplate")
  profCard:SetPoint("TOPLEFT", 0, -38)
  profCard:SetPoint("TOPRIGHT", 0, -38)
  profCard:SetHeight(66)
  stylePanel(profCard, BG_CARD, BORDER_SUB)

  local profRoutesTxt = profCard:CreateFontString(nil, "OVERLAY", "GameFontNormalSmall")
  profRoutesTxt:SetPoint("TOPLEFT", 10, -8)
  profRoutesTxt:SetPoint("TOPRIGHT", -10, -8)
  profRoutesTxt:SetJustifyH("LEFT")
  profPanel.routesTxt = profRoutesTxt

  local profBudgetTxt = profCard:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
  profBudgetTxt:SetPoint("TOPLEFT", profRoutesTxt, "BOTTOMLEFT", 0, -4)
  profBudgetTxt:SetPoint("TOPRIGHT", profRoutesTxt, "BOTTOMRIGHT", 0, -4)
  profBudgetTxt:SetJustifyH("LEFT")
  profPanel.budgetTxt = profBudgetTxt

  local btnScopeStep = makeButton(profCard, "Current Step Only", 122, 22, function()
    profSubView = "route"
    ns.selectedProfScope = "step"
    ns:RefreshProfTab()
  end)
  btnScopeStep:SetPoint("BOTTOMLEFT", 10, 7)
  profPanel.btnScopeStep = btnScopeStep

  local btnScopeFull = makeButton(profCard, "Full Milestone", 112, 22, function()
    profSubView = "route"
    ns.selectedProfScope = "milestone"
    ns:RefreshProfTab()
  end)
  btnScopeFull:SetPoint("LEFT", btnScopeStep, "RIGHT", 6, 0)
  profPanel.btnScopeFull = btnScopeFull

  local btnCraftToggle = makeButton(profCard, "Craft Raw: ON", 104, 22, function()
    VendorLedgerDB.craftIntermediates = not (VendorLedgerDB.craftIntermediates ~= false)
    ns:RefreshProfTab()
  end)
  btnCraftToggle:SetPoint("LEFT", btnScopeFull, "RIGHT", 6, 0)
  profPanel.btnCraftToggle = btnCraftToggle

  local btnSendSnipes = makeButton(profCard, "|cff7fd693Snipe Sellbacks|r", 112, 22, function()
    ns:SendSellbacksToAuctionator()
  end)
  btnSendSnipes:SetPoint("BOTTOMRIGHT", -10, 7)

  local btnSendMats = makeButton(profCard, "|cff7ec8e3Send to AH|r", 148, 22, function()
    ns:SendProfPlannerMatsToAuctionator(ns.selectedProfRouteId, ns.selectedProfScope)
  end, true)
  btnSendMats:SetPoint("RIGHT", btnSendSnipes, "LEFT", -6, 0)
  profPanel.btnSendMats = btnSendMats

  -- Row 3: Table Column Header
  local profHeader = CreateFrame("Frame", nil, profPanel, "BackdropTemplate")
  profHeader:SetPoint("TOPLEFT", 0, -108)
  profHeader:SetPoint("TOPRIGHT", -24, -108)
  profHeader:SetHeight(22)
  stylePanel(profHeader, { 0.06, 0.08, 0.11, 0.96 }, BORDER_SUB)

  local function makeColHdr(text, point, x, width, align)
    local fs = profHeader:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
    fs:SetPoint(point, x, 0)
    if width then fs:SetWidth(width) end
    fs:SetJustifyH(align or "LEFT")
    fs:SetTextColor(0.60, 0.65, 0.72)
    fs:SetText(text)
    return fs
  end
  profPanel.col1 = makeColHdr("ITEM & WHERE TO BUY", "LEFT", 10, 270, "LEFT")
  profPanel.col2 = makeColHdr("HAVE / NEED", "LEFT", 288, 86, "RIGHT")
  profPanel.col3 = makeColHdr("BUY QTY", "LEFT", 380, 76, "CENTER")
  profPanel.col4 = makeColHdr("EST. COST", "LEFT", 460, 146, "RIGHT")
  profPanel.col5 = makeColHdr("ACTION", "RIGHT", -16, 64, "CENTER")

  local profScroll = CreateFrame("ScrollFrame", nil, profPanel, "UIPanelScrollFrameTemplate")
  profScroll:SetPoint("TOPLEFT", 0, -132)
  profScroll:SetPoint("BOTTOMRIGHT", -24, 0)
  local profChild = CreateFrame("Frame", nil, profScroll)
  profChild:SetSize(690, 1)
  profScroll:SetScrollChild(profChild)

  local profEmpty = profChild:CreateFontString(nil, "OVERLAY", "GameFontHighlight")
  profEmpty:SetPoint("TOPLEFT", 14, -20)
  profEmpty:SetWidth(650)
  profEmpty:SetJustifyH("LEFT")
  profEmpty:SetTextColor(0.60, 0.65, 0.72)
  profEmpty:Hide()
  profPanel.empty = profEmpty
  profPanel.child = profChild

  -- ==================== TAB 1: RARE VENDORS ====================
  local rarePanel = CreateFrame("Frame", nil, content)
  rarePanel:SetAllPoints()
  rarePanel:Hide()
  tabPanels.rare = rarePanel

  -- Quick Hub /way Loop Strip
  local hubBox = CreateFrame("Frame", nil, rarePanel, "BackdropTemplate")
  hubBox:SetPoint("TOPLEFT", 0, 0)
  hubBox:SetPoint("TOPRIGHT", 0, 0)
  hubBox:SetHeight(62)
  stylePanel(hubBox, BG_CARD, BORDER_SUB)

  local hubTitle = hubBox:CreateFontString(nil, "OVERLAY", "GameFontNormalSmall")
  hubTitle:SetPoint("TOPLEFT", 10, -7)
  hubTitle:SetText("|cfff3c95fQuick Hub /way Loops|r  |cff909aa8Click a hub to pin all rare vendors & filter below|r")

  local hubs = { "All", "Orgrimmar", "Undercity", "Booty Bay", "Everlook", "Moonglade" }
  local prevHub = nil
  for _, h in ipairs(hubs) do
    local w = h == "All" and 54 or 106
    local hb = makeButton(hubBox, h == "All" and "All" or (h .. " /way"), w, 24, function()
      selectedHub = h
      if h ~= "All" then
        ns:PinHubLoop(h)
      end
      ns:RefreshUI()
    end)
    if prevHub then
      hb:SetPoint("LEFT", prevHub, "RIGHT", 6, 0)
    else
      hb:SetPoint("BOTTOMLEFT", 10, 8)
    end
    hubFilterButtons[h] = hb
    prevHub = hb
  end

  -- Rare Table ScrollFrame
  local rareScroll = CreateFrame("ScrollFrame", nil, rarePanel, "UIPanelScrollFrameTemplate")
  rareScroll:SetPoint("TOPLEFT", 0, -70)
  rareScroll:SetPoint("BOTTOMRIGHT", -24, 0)
  local rareChild = CreateFrame("Frame", nil, rareScroll)
  rareChild:SetSize(690, 1)
  rareScroll:SetScrollChild(rareChild)
  rarePanel.child = rareChild

  -- ==================== TAB 2: VENDOR FLIPS ====================
  local flipsPanel = CreateFrame("Frame", nil, content)
  flipsPanel:SetAllPoints()
  flipsPanel:Hide()
  tabPanels.flips = flipsPanel

  local searchBar = CreateFrame("Frame", nil, flipsPanel, "BackdropTemplate")
  searchBar:SetPoint("TOPLEFT", 0, 0)
  searchBar:SetPoint("TOPRIGHT", 0, 0)
  searchBar:SetHeight(36)
  stylePanel(searchBar, BG_CARD, BORDER_SUB)

  local searchLbl = searchBar:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
  searchLbl:SetPoint("LEFT", 10, 0)
  searchLbl:SetText("Search:")

  local searchInput = CreateFrame("EditBox", nil, searchBar, "BackdropTemplate")
  searchInput:SetSize(220, 22)
  searchInput:SetPoint("LEFT", searchLbl, "RIGHT", 8, 0)
  searchInput:SetAutoFocus(false)
  searchInput:SetFontObject("ChatFontNormal")
  searchInput:SetTextInsets(6, 6, 0, 0)
  stylePanel(searchInput, { 0.04, 0.055, 0.08, 1 }, BORDER_SUB)
  searchInput:SetScript("OnTextChanged", function(self)
    flipSearch = (self:GetText() or ""):lower()
    ns:RefreshFlipsTab()
  end)
  searchInput:SetScript("OnEscapePressed", function(self) self:ClearFocus() end)

  local flipsHint = searchBar:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
  flipsHint:SetPoint("RIGHT", -10, 0)
  flipsHint:SetTextColor(0.56, 0.60, 0.66)
  flipsHint:SetText("Always-in-stock Horde flips · live AH -5% cut")
  flipsPanel.hint = flipsHint

  local flipsScroll = CreateFrame("ScrollFrame", nil, flipsPanel, "UIPanelScrollFrameTemplate")
  flipsScroll:SetPoint("TOPLEFT", 0, -44)
  flipsScroll:SetPoint("BOTTOMRIGHT", -24, 0)
  local flipsChild = CreateFrame("Frame", nil, flipsScroll)
  flipsChild:SetSize(690, 1)
  flipsScroll:SetScrollChild(flipsChild)
  local flipsEmpty = flipsChild:CreateFontString(nil, "OVERLAY", "GameFontHighlight")
  flipsEmpty:SetPoint("TOPLEFT", 16, -24)
  flipsEmpty:SetWidth(650)
  flipsEmpty:SetJustifyH("LEFT")
  flipsEmpty:SetTextColor(0.60, 0.65, 0.72)
  flipsEmpty:SetText(
    "No profitable vendor flips matched yet.\n\n" ..
    "Visit the Auction House and run an |cfff3c95fAuctionator Full Scan|r (or TSM scan) so Vendor Ledger can price all 648 Horde vendor items live."
  )
  flipsEmpty:Hide()
  flipsPanel.empty = flipsEmpty
  flipsPanel.child = flipsChild

  -- ==================== TAB 3: GOLD GOAL ====================
  local goalPanel = CreateFrame("Frame", nil, content)
  goalPanel:SetAllPoints()
  goalPanel:Hide()
  tabPanels.goal = goalPanel

  local goalCard = CreateFrame("Frame", nil, goalPanel, "BackdropTemplate")
  goalCard:SetPoint("TOPLEFT", 0, 0)
  goalCard:SetPoint("TOPRIGHT", 0, 0)
  goalCard:SetHeight(230)
  stylePanel(goalCard, BG_CARD, BORDER_SUB)

  local charInfo = goalCard:CreateFontString(nil, "OVERLAY", "GameFontNormal")
  charInfo:SetPoint("TOPLEFT", 14, -14)
  goalPanel.charInfo = charInfo

  local goalHeadline = goalCard:CreateFontString(nil, "OVERLAY", "GameFontNormalLarge")
  goalHeadline:SetPoint("TOPLEFT", charInfo, "BOTTOMLEFT", 0, -6)
  goalPanel.goalHeadline = goalHeadline

  -- Progress bar
  local barBg = CreateFrame("Frame", nil, goalCard, "BackdropTemplate")
  barBg:SetPoint("TOPLEFT", 14, -70)
  barBg:SetPoint("TOPRIGHT", -14, -70)
  barBg:SetHeight(20)
  stylePanel(barBg, { 0.04, 0.055, 0.08, 1 }, BORDER_SUB)

  local barFill = barBg:CreateTexture(nil, "ARTWORK")
  barFill:SetPoint("TOPLEFT", 2, -2)
  barFill:SetPoint("BOTTOMLEFT", 2, 2)
  barFill:SetColorTexture(0.95, 0.79, 0.37, 0.9)
  barFill:SetWidth(1)
  goalPanel.barFill = barFill
  goalPanel.barBg = barBg

  local barPct = barBg:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
  barPct:SetPoint("CENTER")
  goalPanel.barPct = barPct

  local statsText = goalCard:CreateFontString(nil, "OVERLAY", "GameFontHighlight")
  statsText:SetPoint("TOPLEFT", barBg, "BOTTOMLEFT", 0, -14)
  statsText:SetJustifyH("LEFT")
  goalPanel.statsText = statsText

  -- Presets
  local presetLbl = goalCard:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
  presetLbl:SetPoint("BOTTOMLEFT", 14, 44)
  presetLbl:SetText("|cff909aa8Target presets:|r")

  local presets = {
    { gold = 90, title = "Level 40 Mount" },
    { gold = 250, title = "Raid Prep" },
    { gold = 1000, title = "100% Epic Mount" },
    { gold = 2000, title = "Goblin Bankroll" }
  }
  local prevPreset = nil
  for _, p in ipairs(presets) do
    local pb = makeButton(goalCard, p.gold .. "g · " .. p.title, 152, 24, function()
      VendorLedgerDB.goalGold = p.gold
      VendorLedgerDB.goalTitle = p.title
      ns:RefreshUI()
    end)
    if prevPreset then
      pb:SetPoint("LEFT", prevPreset, "RIGHT", 6, 0)
    else
      pb:SetPoint("BOTTOMLEFT", 14, 14)
    end
    prevPreset = pb
  end

  local goalNote = goalPanel:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
  goalNote:SetPoint("TOPLEFT", goalCard, "BOTTOMLEFT", 4, -14)
  goalNote:SetPoint("TOPRIGHT", goalCard, "BOTTOMRIGHT", -4, -14)
  goalNote:SetJustifyH("LEFT")
  goalNote:SetTextColor(0.60, 0.65, 0.72)
  goalNote:SetText(
    "Your current gold, level, and professions update automatically as you play.\n" ..
    "Run an Auctionator Full Scan at the AH to keep Vendor Flips, Rare Vendors, and Cooldown profits live.\n" ..
    "Opening any vendor automatically highlights profitable flips and plays a chime for limited-stock rare recipes!"
  )

  -- ==================== TAB 4: COOLDOWNS ====================
  local cdPanel = CreateFrame("Frame", nil, content)
  cdPanel:SetAllPoints()
  cdPanel:Hide()
  tabPanels.cooldowns = cdPanel

  local cdScroll = CreateFrame("ScrollFrame", nil, cdPanel, "UIPanelScrollFrameTemplate")
  cdScroll:SetPoint("TOPLEFT", 0, 0)
  cdScroll:SetPoint("BOTTOMRIGHT", -24, 0)
  local cdChild = CreateFrame("Frame", nil, cdScroll)
  cdChild:SetSize(690, 1)
  cdScroll:SetScrollChild(cdChild)
  cdPanel.child = cdChild

  -- Live 30s refresh ticker ONLY for countdown tabs (Rare Vendors & Cooldowns)
  C_Timer.NewTicker(30, function()
    if ns.mainFrame and ns.mainFrame:IsShown() and (activeTab == "rare" or activeTab == "cooldowns") then
      ns:RefreshUI()
    end
  end)
end

function ns:RefreshRareTab()
  local child = tabPanels.rare.child
  for _, row in ipairs(rareRows) do row:Hide() end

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

  local rowH = 44
  for idx, entry in ipairs(list) do
    local r = entry.spawn
    local row = rareRows[idx]
    if not row then
      row = CreateFrame("Frame", nil, child, "BackdropTemplate")
      row:SetSize(690, rowH - 2)
      row.icon = row:CreateTexture(nil, "ARTWORK")
      row.icon:SetSize(28, 28)
      row.icon:SetPoint("LEFT", 8, 0)

      row.nameText = row:CreateFontString(nil, "OVERLAY", "GameFontNormalSmall")
      row.nameText:SetPoint("TOPLEFT", row.icon, "TOPRIGHT", 8, -2)
      row.nameText:SetWidth(235)
      row.nameText:SetJustifyH("LEFT")

      row.vendorText = row:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
      row.vendorText:SetPoint("TOPLEFT", row.nameText, "BOTTOMLEFT", 0, -2)
      row.vendorText:SetWidth(235)
      row.vendorText:SetJustifyH("LEFT")
      row.vendorText:SetTextColor(0.79, 0.64, 0.42)

      row.priceText = row:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
      row.priceText:SetPoint("LEFT", 280, 7)
      row.priceText:SetWidth(120)
      row.priceText:SetJustifyH("RIGHT")

      row.profitText = row:CreateFontString(nil, "OVERLAY", "GameFontNormalSmall")
      row.profitText:SetPoint("LEFT", 280, -8)
      row.profitText:SetWidth(120)
      row.profitText:SetJustifyH("RIGHT")

      row.timerText = row:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
      row.timerText:SetPoint("LEFT", 412, 0)
      row.timerText:SetWidth(105)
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

function ns:RefreshFlipsTab()
  local child = tabPanels.flips.child
  for _, row in ipairs(flipRows) do row:Hide() end

  local list = {}
  local minProfit = (VendorLedgerDB and VendorLedgerDB.minFlipCopper) or 500
  for id, v in pairs(ns.Data.Vendors) do
    if not v.limited then
      local ah = ns:GetAHPrice(id)
      if ah and ah > 0 then
        local buy = ns:EffectiveVendorCost(v.price)
        local profit = math.floor(ah * 0.95) - buy
        if profit >= minProfit then
          local hay = (v.name .. " " .. v.vendor .. " " .. v.zone):lower()
          if flipSearch == "" or hay:find(flipSearch, 1, true) then
            table.insert(list, { id = id, v = v, ah = ah, buy = buy, profit = profit })
          end
        end
      end
    end
  end
  table.sort(list, function(a, b) return a.profit > b.profit end)

  tabPanels.flips.hint:SetText(string.format("%d profitable flips (source: %s)", #list, ns:GetPriceSourceName()))

  if tabPanels.flips.empty then
    tabPanels.flips.empty:SetShown(#list == 0)
  end

  local maxShow = math.min(#list, 60)
  local rowH = 40
  for idx = 1, maxShow do
    local entry = list[idx]
    local v = entry.v
    local row = flipRows[idx]
    if not row then
      row = CreateFrame("Frame", nil, child, "BackdropTemplate")
      row:SetSize(690, rowH - 2)
      row.icon = row:CreateTexture(nil, "ARTWORK")
      row.icon:SetSize(26, 26)
      row.icon:SetPoint("LEFT", 8, 0)

      row.nameText = row:CreateFontString(nil, "OVERLAY", "GameFontNormalSmall")
      row.nameText:SetPoint("TOPLEFT", row.icon, "TOPRIGHT", 8, -1)
      row.nameText:SetWidth(280)
      row.nameText:SetJustifyH("LEFT")

      row.vendorText = row:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
      row.vendorText:SetPoint("TOPLEFT", row.nameText, "BOTTOMLEFT", 0, -1)
      row.vendorText:SetWidth(280)
      row.vendorText:SetJustifyH("LEFT")
      row.vendorText:SetTextColor(0.79, 0.64, 0.42)

      row.priceText = row:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
      row.priceText:SetPoint("LEFT", 330, 0)
      row.priceText:SetWidth(175)
      row.priceText:SetJustifyH("RIGHT")

      row.profitText = row:CreateFontString(nil, "OVERLAY", "GameFontNormalSmall")
      row.profitText:SetPoint("LEFT", 515, 0)
      row.profitText:SetWidth(105)
      row.profitText:SetJustifyH("RIGHT")

      row.pinBtn = makeButton(row, "Pin", 48, 22, nil)
      row.pinBtn:SetPoint("RIGHT", -8, 0)

      flipRows[idx] = row
    end

    row:ClearAllPoints()
    row:SetPoint("TOPLEFT", 0, -(idx - 1) * rowH)
    stylePanel(row, idx % 2 == 0 and BG_ROW_ALT or BG_ROW, BORDER_SUB)
    row.icon:SetTexture(ns:GetItemIcon(entry.id))
    row.nameText:SetText("|cfff1efe9" .. v.name .. "|r")
    row.vendorText:SetText(v.vendor .. (v.zone ~= "" and (" · " .. v.zone) or ""))
    row.priceText:SetText(ns:FormatMoney(entry.buy) .. " -> " .. ns:FormatMoney(entry.ah))
    row.profitText:SetText(ns:FormatMoney(entry.profit, true))
    attachItemTooltip(row, entry.id)

    if v.x and v.y then
      row.pinBtn:Show()
      row.pinBtn:SetScript("OnClick", function()
        ns:SetWaypoint(v.zone, v.x, v.y, v.vendor .. " (" .. v.name .. ")", v.mapId)
      end)
    else
      row.pinBtn:Hide()
    end
    row:Show()
  end
  child:SetHeight(math.max(1, maxShow * rowH))
end

function ns:RefreshGoalTab()
  local p = tabPanels.goal
  local curMoney = GetMoney() or 0
  local targetCopper = math.max(10000, (VendorLedgerDB.goalGold or 1000) * 10000)
  local remaining = math.max(0, targetCopper - curMoney)
  local pct = math.min(100, (curMoney / targetCopper) * 100)
  local earnedToday = (VendorLedgerCharDB and VendorLedgerCharDB.earnedToday) or 0

  local profs = ns:GetPlayerProfessions()
  local profParts = {}
  for _, pr in ipairs(profs) do
    table.insert(profParts, pr.name .. " " .. pr.rank)
  end
  local profStr = #profParts > 0 and table.concat(profParts, " + ") or "No crafting professions detected"

  p.charInfo:SetText(
    string.format("|cffc9a36bLv %d %s|r  |cff909aa8·  %s|r",
      UnitLevel("player") or 60, UnitName("player") or "Character", profStr)
  )
  p.goalHeadline:SetText("|cfff3c95f" .. (VendorLedgerDB.goalTitle or "Gold Goal") .. "|r  (" .. (VendorLedgerDB.goalGold or 1000) .. "g)")

  local barW = p.barBg:GetWidth()
  local totalW = (barW and barW > 50) and (barW - 4) or 684
  p.barFill:SetWidth(math.max(2, totalW * (pct / 100)))
  p.barPct:SetText(string.format("%.1f%% complete", pct))

  p.statsText:SetText(
    "Current Gold: " .. ns:FormatMoney(curMoney) ..
    "    |    Still Needed: " .. ns:FormatMoney(remaining) ..
    "    |    Earned Today: " .. ns:FormatMoney(earnedToday, true)
  )
end

function ns:RefreshCooldownsTab()
  local child = tabPanels.cooldowns.child
  for _, row in ipairs(cdRows) do row:Hide() end

  local rowH = 48
  for idx, cd in ipairs(ns.Data.Cooldowns) do
    local row = cdRows[idx]
    if not row then
      row = CreateFrame("Frame", nil, child, "BackdropTemplate")
      row:SetSize(690, rowH - 2)
      row.icon = row:CreateTexture(nil, "ARTWORK")
      row.icon:SetSize(30, 30)
      row.icon:SetPoint("LEFT", 8, 0)

      row.nameText = row:CreateFontString(nil, "OVERLAY", "GameFontNormal")
      row.nameText:SetPoint("TOPLEFT", row.icon, "TOPRIGHT", 8, -1)

      row.subText = row:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
      row.subText:SetPoint("TOPLEFT", row.nameText, "BOTTOMLEFT", 0, -2)
      row.subText:SetTextColor(0.56, 0.60, 0.66)

      row.profitText = row:CreateFontString(nil, "OVERLAY", "GameFontNormalSmall")
      row.profitText:SetPoint("LEFT", 265, 0)
      row.profitText:SetWidth(100)
      row.profitText:SetJustifyH("RIGHT")

      row.cdText = row:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
      row.cdText:SetPoint("LEFT", 372, 0)
      row.cdText:SetWidth(86)
      row.cdText:SetJustifyH("CENTER")

      row.matsBtn = makeButton(row, "|cff7ec8e3Buy Mats|r", 68, 22, nil)
      row.matsBtn:SetPoint("RIGHT", -132, 0)

      row.markBtn = makeButton(row, "Mark used", 70, 22, nil)
      row.markBtn:SetPoint("RIGHT", -56, 0)

      row.resetBtn = makeButton(row, "Reset", 46, 22, nil)
      row.resetBtn:SetPoint("RIGHT", -6, 0)

      cdRows[idx] = row
    end

    local prodPrice = ns:GetAHPrice(cd.productId)
    local matCost = 0
    local matsOk = true
    for _, m in ipairs(cd.mats) do
      local p = ns:GetAHPrice(m[1])
      if p then matCost = matCost + p * m[2] else matsOk = false end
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

    row.matsBtn:SetScript("OnClick", function()
      ns:SendCooldownMatsToAuctionator(cd)
    end)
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
    and (inv.bankSource == "cached" and "Bank synced" or (inv.bankSource == "ProfPlanner" and "Bank via ProfPlanner" or "Open Bank once to include bank items"))
    or "Showing Bags only"
  local extraTotal = (t.AH.gain or 0) + (t.DE.gain or 0)
  p.hintTxt:SetText(
    "Extra profit by NOT vendoring AH/DE items: " .. ns:FormatMoney(extraTotal, true) ..
    "   ·   " .. bankNote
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

  local rowH = 42
  if #filtered == 0 then
    p.empty:SetText(
      "No matching items found in this view.\n\n" ..
      "Tip: Run an |cfff3c95fAuctionator Full Scan|r at the AH so Vendor Ledger can compare every item in your bags & bank against live AH and Disenchant prices."
    )
    p.empty:Show()
  else
    p.empty:Hide()
    local maxShow = math.min(#filtered, 80)
    for idx = 1, maxShow do
      local it = filtered[idx]
      local row = bagRows[idx]
      if not row then
        row = CreateFrame("Frame", nil, child, "BackdropTemplate")
        row:SetSize(710, rowH - 2)
        row.icon = row:CreateTexture(nil, "ARTWORK")
        row.icon:SetSize(26, 26)
        row.icon:SetPoint("LEFT", 8, 0)

        row.nameText = row:CreateFontString(nil, "OVERLAY", "GameFontNormalSmall")
        row.nameText:SetPoint("TOPLEFT", row.icon, "TOPRIGHT", 8, -1)
        row.nameText:SetWidth(285)
        row.nameText:SetJustifyH("LEFT")

        row.subText = row:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
        row.subText:SetPoint("TOPLEFT", row.nameText, "BOTTOMLEFT", 0, -1)
        row.subText:SetWidth(285)
        row.subText:SetJustifyH("LEFT")
        row.subText:SetTextColor(0.60, 0.65, 0.72)

        row.verdictText = row:CreateFontString(nil, "OVERLAY", "GameFontNormalSmall")
        row.verdictText:SetPoint("LEFT", 332, 0)
        row.verdictText:SetWidth(108)
        row.verdictText:SetJustifyH("CENTER")

        row.vendorText = row:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
        row.vendorText:SetPoint("LEFT", 446, 0)
        row.vendorText:SetWidth(105)
        row.vendorText:SetJustifyH("RIGHT")

        row.bestTop = row:CreateFontString(nil, "OVERLAY", "GameFontNormalSmall")
        row.bestTop:SetPoint("RIGHT", -12, 7)
        row.bestTop:SetWidth(148)
        row.bestTop:SetJustifyH("RIGHT")

        row.bestBot = row:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
        row.bestBot:SetPoint("RIGHT", -12, -7)
        row.bestBot:SetWidth(148)
        row.bestBot:SetJustifyH("RIGHT")

        bagRows[idx] = row
      end

      row:ClearAllPoints()
      row:SetPoint("TOPLEFT", 0, -(idx - 1) * rowH)
      stylePanel(row, idx % 2 == 0 and BG_ROW_ALT or BG_ROW, BORDER_SUB)
      row.icon:SetTexture(ns:GetItemIcon(it.id))

      local qColors = { [0] = "|cff9d9d9d", [1] = "|cfff1efe9", [2] = "|cff1eff00", [3] = "|cff0070dd", [4] = "|cffa335ee" }
      local qc = qColors[it.quality or 1] or "|cfff1efe9"
      row.nameText:SetText(qc .. it.name .. "|r  |cff909aa8" .. it.locText .. "|r")
      row.subText:SetText(it.reason or "")
      row.verdictText:SetText(it.badge)
      row.vendorText:SetText(it.vendorTotal > 0 and ns:FormatMoney(it.vendorTotal) or "|cff667080—|r")

      if it.verdict == "AH" then
        row.bestTop:SetText(ns:FormatMoney(it.ahNetTotal))
        row.bestBot:SetText(it.gainVsVendor > 0 and ("|cff7fd693" .. ns:FormatMoney(it.gainVsVendor, true) .. " vs NPC|r") or "|cff909aa8AH net (-5%)|r")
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

      attachItemTooltip(row, it.id)
      row:Show()
    end
    child:SetHeight(math.max(1, maxShow * rowH))
  end
end

function ns:RefreshProfTab()
  local p = tabPanels.prof
  local child = p.child
  for _, row in ipairs(profRows) do row:Hide() end
  for _, btn in ipairs(profRouteButtons) do btn:Hide() end

  local detail = ns:GetProfPlannerRouteDetail(ns.selectedProfRouteId, ns.selectedProfScope)
  -- If selected route has no Current Step items (e.g., First Aid), auto-fallback to Full Milestone
  if detail.selected and ns.selectedProfScope == "step" and not detail.hasStepItems then
    ns.selectedProfScope = "milestone"
    detail = ns:GetProfPlannerRouteDetail(detail.selected.id, "milestone")
  end
  if detail.selected then
    ns.selectedProfRouteId = detail.selected.id
  end

  local snipes = ns:ScanSellbackSnipes(1, 50)
  local totalSnipeProfit = 0
  for _, s in ipairs(snipes) do totalSnipeProfit = totalSnipeProfit + s.profit end

  -- Build dynamic Profession Picker pills (up to 4 visible cleanly next to Sellbacks button)
  local maxPills = math.min(#detail.routes, 4)
  local prevBtn = p.pickLbl
  for idx = 1, maxPills do
    local rt = detail.routes[idx]
    local btn = profRouteButtons[idx]
    local shortName = rt.isMe
      and string.format("%s %d", rt.prof, rt.skill)
      or string.format("%s: %s", rt.charName, rt.prof)
    local pillW = math.max(96, math.min(130, #shortName * 7 + 18))
    if not btn then
      btn = makeButton(p.pickBar, shortName, pillW, 22, nil)
      profRouteButtons[idx] = btn
    else
      btn:SetWidth(pillW)
      btn.label:SetText(shortName)
    end
    btn:ClearAllPoints()
    btn:SetPoint("LEFT", prevBtn, "RIGHT", idx == 1 and 8 or 5, 0)
    local isSel = (profSubView == "route" and detail.selected and detail.selected.id == rt.id)
    btn._active = isSel
    stylePanel(btn, isSel and { 0.16, 0.30, 0.39, 0.95 } or { 0.10, 0.13, 0.17, 0.95 }, isSel and BORDER_GOLD or BORDER_SUB)
    btn:SetScript("OnClick", function()
      profSubView = "route"
      ns.selectedProfRouteId = rt.id
      ns.selectedProfScope = "step"
      ns:RefreshProfTab()
    end)
    btn:Show()
    prevBtn = btn
  end

  p.btnSubSnipe._active = (profSubView == "sellbacks")
  stylePanel(p.btnSubSnipe, p.btnSubSnipe._active and { 0.16, 0.30, 0.39, 0.95 } or { 0.10, 0.13, 0.17, 0.95 }, p.btnSubSnipe._active and BORDER_GOLD or BORDER_SUB)
  p.btnSubSnipe.label:SetText(string.format("|cff7fd693Sellbacks (%d)|r", #snipes))

  -- Update Summary Card & Scope Buttons
  local rt = detail.selected
  if profSubView == "sellbacks" then
    p.routesTxt:SetText(string.format("|cff7fd693Instant AH -> Vendor Sellback Sniper|r  |cff909aa8(%d items found · 0%% AH cut)|r", #snipes))
    p.budgetTxt:SetText(
      "Total Instant Profit: " .. ns:FormatMoney(totalSnipeProfit, true) ..
      "  ·  |cff909aa8Click 'Snipe Sellbacks' to search & buy them all in Auctionator right now.|r"
    )
    p.btnScopeStep:Hide()
    p.btnScopeFull:Hide()
    p.btnCraftToggle:Hide()
    p.btnSendMats:Hide()
    p.col1:SetText("ITEM (BUY ON AH -> SELL TO NPC)")
    p.col2:SetText("AH BUY")
    p.col3:SetText("NPC SELL")
    p.col4:SetText("INSTANT PROFIT")
    p.col5:SetText("ACTION")
  else
    p.col1:SetText("ITEM & WHERE TO BUY")
    p.col2:SetText("HAVE / NEED")
    p.col3:SetText("BUY QTY")
    p.col4:SetText("EST. COST")
    p.col5:SetText("ACTION")

    if not detail.installed then
      p.routesTxt:SetText("|cff909aa8ProfPlanner not detected — enable ProfPlanner to sync leveling routes.|r")
      p.budgetTxt:SetText("You can still use |cff7fd693Sellbacks (" .. #snipes .. ")|r, Rare Vendors, and Vendor Flips.")
      p.btnScopeStep:Hide()
      p.btnScopeFull:Hide()
      p.btnCraftToggle:Hide()
      p.btnSendMats:Hide()
    elseif not rt then
      p.routesTxt:SetText("|cfff3c95fProfPlanner connected|r — open any profession window once to generate your route.")
      p.budgetTxt:SetText("Once opened, your professions will appear in the picker bar above with exact buy quantities.")
      p.btnScopeStep:Hide()
      p.btnScopeFull:Hide()
      p.btnCraftToggle:Hide()
      p.btnSendMats:Hide()
    else
      local whoPrefix = rt.isMe and "" or ("|cff909aa8" .. rt.charName .. "'s |r")
      local stepInfo = rt.step and ("  ·  Crafting Now: |cfff1efe9" .. tostring(rt.step) .. "|r") or ""
      p.routesTxt:SetText(
        whoPrefix .. string.format("|cff7ec8e3%s %d -> %d|r", rt.prof, rt.skill, rt.target) .. stepInfo
      )

      local curGold = GetMoney() or 0
      local coverTxt = detail.totalCost == 0
        and "|cff7fd693All mats owned!|r"
        or (curGold >= detail.totalCost
          and ("|cff7fd693Covered by your gold|r")
          or ("|cfff3c95fNeed " .. ns:FormatMoney(detail.totalCost - curGold) .. " more|r"))

      local scopeWord = (ns.selectedProfScope == "step") and "Step Cost" or ("Full " .. rt.target .. " Cost")
      local unpricedTxt = (detail.unpricedCount and detail.unpricedCount > 0)
        and (" |cfff07a62(+" .. detail.unpricedCount .. " unpriced)|r") or ""
      p.budgetTxt:SetText(
        scopeWord .. ": " .. ns:FormatMoney(detail.totalCost) .. unpricedTxt ..
        "  ·  " .. coverTxt ..
        string.format("  ·  |cff7ec8e3%d AH|r / |cffc9a36b%d NPC|r", detail.ahCount, detail.vendorCount) ..
        (detail.craftSavings and detail.craftSavings > 0 and ("  ·  |cff7fd693Craft Saves " .. ns:FormatMoney(detail.craftSavings, true) .. "|r") or "") ..
        (detail.vendorSavings > 0 and ("  ·  Save " .. ns:FormatMoney(detail.vendorSavings, true) .. " at NPCs") or "")
      )

      p.btnScopeStep:SetShown(detail.hasStepItems)
      p.btnScopeFull:Show()
      p.btnCraftToggle:Show()
      p.btnSendMats:Show()

      p.btnScopeStep._active = (ns.selectedProfScope == "step")
      stylePanel(p.btnScopeStep, p.btnScopeStep._active and { 0.16, 0.30, 0.39, 0.95 } or { 0.10, 0.13, 0.17, 0.95 }, p.btnScopeStep._active and BORDER_GOLD or BORDER_SUB)
      p.btnScopeStep.label:SetText("Step (" .. ns:FormatMoney(detail.stepCost) .. ")")
      p.btnScopeStep:SetWidth(124)

      p.btnScopeFull._active = (ns.selectedProfScope == "milestone")
      stylePanel(p.btnScopeFull, p.btnScopeFull._active and { 0.16, 0.30, 0.39, 0.95 } or { 0.10, 0.13, 0.17, 0.95 }, p.btnScopeFull._active and BORDER_GOLD or BORDER_SUB)
      p.btnScopeFull:ClearAllPoints()
      if detail.hasStepItems then
        p.btnScopeFull:SetPoint("LEFT", p.btnScopeStep, "RIGHT", 5, 0)
      else
        p.btnScopeFull:SetPoint("BOTTOMLEFT", 10, 7)
      end
      p.btnScopeFull.label:SetText("Full " .. rt.target .. " (" .. ns:FormatMoney(detail.milestoneCost) .. ")")
      p.btnScopeFull:SetWidth(134)

      local craftOn = (VendorLedgerDB == nil) or (VendorLedgerDB.craftIntermediates ~= false)
      p.btnCraftToggle._active = craftOn
      stylePanel(p.btnCraftToggle, craftOn and { 0.12, 0.24, 0.18, 0.95 } or { 0.10, 0.13, 0.17, 0.95 }, craftOn and BORDER_GOLD or BORDER_SUB)
      p.btnCraftToggle.label:SetText(craftOn and "|cff7fd693Craft Raw: ON|r" or "Craft Raw: OFF")
      p.btnCraftToggle:ClearAllPoints()
      p.btnCraftToggle:SetPoint("LEFT", p.btnScopeFull, "RIGHT", 5, 0)

      p.btnSendMats.label:SetText("|cff7ec8e3Send " .. rt.prof .. " -> AH|r")
    end
  end

  local rowH = 42
  local count = 0

  local function getOrCreateProfRow(idx)
    local row = profRows[idx]
    if not row then
      row = CreateFrame("Frame", nil, child, "BackdropTemplate")
      row:SetSize(690, rowH - 2)
      row.icon = row:CreateTexture(nil, "ARTWORK")
      row.icon:SetSize(26, 26)
      row.icon:SetPoint("LEFT", 8, 0)

      row.nameText = row:CreateFontString(nil, "OVERLAY", "GameFontNormalSmall")
      row.nameText:SetPoint("TOPLEFT", row.icon, "TOPRIGHT", 8, -1)
      row.nameText:SetWidth(242)
      row.nameText:SetJustifyH("LEFT")

      row.subText = row:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
      row.subText:SetPoint("TOPLEFT", row.nameText, "BOTTOMLEFT", 0, -1)
      row.subText:SetWidth(242)
      row.subText:SetJustifyH("LEFT")

      row.haveText = row:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
      row.haveText:SetPoint("LEFT", 288, 0)
      row.haveText:SetWidth(86)
      row.haveText:SetJustifyH("RIGHT")

      row.buyText = row:CreateFontString(nil, "OVERLAY", "GameFontNormal")
      row.buyText:SetPoint("LEFT", 380, 0)
      row.buyText:SetWidth(76)
      row.buyText:SetJustifyH("CENTER")

      row.costTop = row:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
      row.costTop:SetPoint("LEFT", 460, 7)
      row.costTop:SetWidth(146)
      row.costTop:SetJustifyH("RIGHT")

      row.costBot = row:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
      row.costBot:SetPoint("LEFT", 460, -7)
      row.costBot:SetWidth(146)
      row.costBot:SetJustifyH("RIGHT")

      row.actionBtn = makeButton(row, "Buy AH", 64, 22, nil)
      row.actionBtn:SetPoint("RIGHT", -8, 0)

      profRows[idx] = row
    end
    return row
  end

  if profSubView == "route" then
    count = #detail.mats
    if count == 0 then
      p.empty:SetText(
        "No materials listed for this view.\n\n" ..
        "Open your profession window in-game so |cfff3c95fProfPlanner|r saves your active route, then pick your profession above.\n\n" ..
        "Tip: Click |cff7fd693Sellbacks (" .. #snipes .. ")|r in the top-right to grab instant 0%-cut AH -> Vendor profit right now!"
      )
      p.empty:Show()
    else
      p.empty:Hide()
      for idx, m in ipairs(detail.mats) do
        local row = getOrCreateProfRow(idx)
        row:ClearAllPoints()
        row:SetPoint("TOPLEFT", 0, -(idx - 1) * rowH)
        stylePanel(row, idx % 2 == 0 and BG_ROW_ALT or BG_ROW, BORDER_SUB)
        row.icon:SetTexture(ns:GetItemIcon(m.id))
        row.nameText:SetText("|cfff1efe9" .. m.name .. "|r")

        if m.craftNote then
          row.subText:SetText("|cff7fd693" .. m.craftNote .. "|r")
        elseif m.useVendor then
          local loc = (m.vName or "Vendor") .. (m.vZone and m.vZone ~= "" and (" · " .. m.vZone) or "")
          row.subText:SetText("|cffc9a36bNPC: " .. loc .. "|r")
        else
          row.subText:SetText("|cff7ec8e3Auction House|r" .. (m.isStep and " |cff909aa8(needed now)|r" or ""))
        end

        row.haveText:SetText(string.format("|cff909aa8%d / %d|r", m.have, m.need))

        if m.buy > 0 then
          row.buyText:SetText("|cfff3c95fBUY " .. m.buy .. "|r")
        else
          row.buyText:SetText("|cff7fd693OWNED|r")
        end

        if m.buy > 0 then
          row.costTop:SetText((m.unitCost or 0) > 0 and ns:FormatMoney(m.lineCost) or "|cfff07a62No AH price|r")
        else
          row.costTop:SetText("|cff7fd6930c|r")
        end

        if m.buy > 0 and (m.unitCost or 0) <= 0 then
          row.costBot:SetText("|cfff07a62Not in AH scan yet|r")
        elseif m.craftSavings and m.craftSavings > 0 then
          row.costBot:SetText("|cff7fd693Save " .. ns:FormatMoney(m.craftSavings) .. " vs buying finished!|r")
        elseif m.flipProfit then
          row.costBot:SetText("|cff7fd693Buy extra " .. ns:FormatMoney(m.flipProfit, true) .. " flip!|r")
        elseif m.vendorSaving > 0 then
          row.costBot:SetText("|cff7fd693Save " .. ns:FormatMoney(m.vendorSaving) .. " vs AH|r")
        else
          row.costBot:SetText("|cff909aa8" .. ns:FormatMoney(m.unitCost) .. " each|r")
        end

        attachItemTooltip(row, m.id)

        if m.buy == 0 then
          row.actionBtn:Hide()
        elseif m.useVendor and m.vx and m.vy then
          row.actionBtn:Show()
          row.actionBtn.label:SetText("Pin NPC")
          row.actionBtn:SetScript("OnClick", function()
            ns:SetWaypoint(m.vZone, m.vx, m.vy, (m.vName or "Vendor") .. " (" .. m.name .. ")", m.vMapId)
          end)
        elseif not m.useVendor then
          row.actionBtn:Show()
          row.actionBtn.label:SetText("Buy " .. m.buy)
          row.actionBtn:SetScript("OnClick", function()
            ns:PushAuctionatorList("VL: " .. m.name, {
              { id = m.id, name = m.name, quantity = m.buy, maxPrice = m.ah and math.floor(m.ah * 1.15) or nil }
            })
          end)
        else
          row.actionBtn:Hide()
        end
        row:Show()
      end
    end
  else
    count = #snipes
    if count == 0 then
      p.empty:SetText(
        "No fresh AH -> Vendor sellback snipes detected in your Auctionator scan.\n\n" ..
        "Open the Auction House and run an |cfff3c95fAuctionator Full Scan|r — Vendor Ledger automatically finds every item listed below its NPC vendor sellback price (0% AH cut instant profit!)."
      )
      p.empty:Show()
    else
      p.empty:Hide()
      for idx, s in ipairs(snipes) do
        local row = getOrCreateProfRow(idx)
        row:ClearAllPoints()
        row:SetPoint("TOPLEFT", 0, -(idx - 1) * rowH)
        stylePanel(row, idx % 2 == 0 and BG_ROW_ALT or BG_ROW, BORDER_SUB)
        row.icon:SetTexture(ns:GetItemIcon(s.id))
        row.nameText:SetText("|cfff1efe9" .. s.name .. "|r")
        row.subText:SetText("|cff7fd693Buy on AH -> Sell to any NPC vendor (0% cut)|r")
        row.haveText:SetText(ns:FormatMoney(s.ah))
        row.buyText:SetText(ns:FormatMoney(s.sellback))
        row.costTop:SetText(ns:FormatMoney(s.profit, true))
        row.costBot:SetText("|cff909aa8instant per item|r")
        attachItemTooltip(row, s.id)
        row.actionBtn:Show()
        row.actionBtn.label:SetText("Snipe AH")
        row.actionBtn:SetScript("OnClick", function()
          ns:PushAuctionatorList("VL: Sellback Sniper", {
            { id = s.id, name = s.name, maxPrice = math.max(1, s.sellback - 1) }
          })
        end)
        row:Show()
      end
    end
  end

  child:SetHeight(math.max(1, count * rowH))
end

function ns:RefreshUI()
  if not ns.mainFrame then return end
  local ppStatus = ns:HasProfPlanner() and " + ProfPlanner" or ""
  ns.mainFrame.subTitle:SetText(
    "EU PvP Horde · " .. ns:GetPriceSourceName() .. ppStatus .. " · Standalone v" .. ns.VERSION
  )
  ns.mainFrame.honoredBtn.label:SetText(
    VendorLedgerDB.honored and "|cff7fd693Honored -10%: ON|r" or "Honored -10%: OFF"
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
  elseif activeTab == "prof" then
    ns:RefreshProfTab()
  elseif activeTab == "rare" then
    ns:RefreshRareTab()
  elseif activeTab == "flips" then
    ns:RefreshFlipsTab()
  elseif activeTab == "goal" then
    ns:RefreshGoalTab()
  elseif activeTab == "cooldowns" then
    ns:RefreshCooldownsTab()
  end
end

function ns:GetActiveTab()
  return activeTab
end

function ns:OpenBagsFiltered(filterKey)
  bagFilter = filterKey or "ALL"
  ns:OpenTab("bags")
end

function ns:OpenTab(key)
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
