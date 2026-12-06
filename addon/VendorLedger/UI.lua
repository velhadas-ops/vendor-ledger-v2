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

local activeTab = "prof"
local profSubView = "route"
local selectedHub = "All"
local flipSearch = ""
local tabButtons = {}
local tabPanels = {}
local profRows = {}
local rareRows = {}
local flipRows = {}
local cdRows = {}
local hubFilterButtons = {}

function ns:InitUI()
  local f = CreateFrame("Frame", "VendorLedgerMainFrame", UIParent, "BackdropTemplate")
  f:SetSize(740, 500)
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

  local honoredBtn = makeButton(header, "Honored -10%: OFF", 126, 26, function()
    VendorLedgerDB.honored = not VendorLedgerDB.honored
    ns:RefreshUI()
  end)
  honoredBtn:SetPoint("RIGHT", closeBtn, "LEFT", -8, 0)
  f.honoredBtn = honoredBtn

  -- Tab Bar
  local tabBar = CreateFrame("Frame", nil, f)
  tabBar:SetPoint("TOPLEFT", 12, -56)
  tabBar:SetPoint("TOPRIGHT", -12, -56)
  tabBar:SetHeight(28)

  local tabs = {
    { key = "prof", label = "Prof & AH" },
    { key = "rare", label = "Rare Vendors (37)" },
    { key = "flips", label = "Vendor Flips" },
    { key = "goal", label = "Gold Goal" },
    { key = "cooldowns", label = "Cooldowns" }
  }
  local prevTab = nil
  for _, t in ipairs(tabs) do
    local b = makeButton(tabBar, t.label, 136, 26, function()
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
  content:SetPoint("TOPLEFT", 12, -90)
  content:SetPoint("BOTTOMRIGHT", -12, 12)

  -- ==================== TAB 0: PROFPLANNER & AUCTIONATOR ====================
  local profPanel = CreateFrame("Frame", nil, content)
  profPanel:SetAllPoints()
  tabPanels.prof = profPanel

  local profCard = CreateFrame("Frame", nil, profPanel, "BackdropTemplate")
  profCard:SetPoint("TOPLEFT", 0, 0)
  profCard:SetPoint("TOPRIGHT", 0, 0)
  profCard:SetHeight(92)
  stylePanel(profCard, BG_CARD, BORDER_SUB)

  local profRoutesTxt = profCard:CreateFontString(nil, "OVERLAY", "GameFontNormalSmall")
  profRoutesTxt:SetPoint("TOPLEFT", 10, -8)
  profRoutesTxt:SetPoint("TOPRIGHT", -10, -8)
  profRoutesTxt:SetJustifyH("LEFT")
  profPanel.routesTxt = profRoutesTxt

  local profBudgetTxt = profCard:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
  profBudgetTxt:SetPoint("TOPLEFT", profRoutesTxt, "BOTTOMLEFT", 0, -5)
  profBudgetTxt:SetPoint("TOPRIGHT", profRoutesTxt, "BOTTOMRIGHT", 0, -5)
  profBudgetTxt:SetJustifyH("LEFT")
  profPanel.budgetTxt = profBudgetTxt

  local btnSendMats = makeButton(profCard, "|cff7ec8e3ProfPlanner -> AH|r", 136, 24, function()
    ns:SendProfPlannerMatsToAuctionator()
  end, true)
  btnSendMats:SetPoint("BOTTOMLEFT", 10, 8)

  local btnSendSnipes = makeButton(profCard, "|cff7fd693Sellbacks -> AH|r", 122, 24, function()
    ns:SendSellbacksToAuctionator()
  end, true)
  btnSendSnipes:SetPoint("LEFT", btnSendMats, "RIGHT", 6, 0)

  local btnSendRare = makeButton(profCard, "Rare AH List", 90, 24, function()
    ns:SendRareSpawnsToAuctionator()
  end)
  btnSendRare:SetPoint("LEFT", btnSendSnipes, "RIGHT", 6, 0)

  local btnSubSnipe = makeButton(profCard, "Sellback Snipes", 118, 24, function()
    profSubView = "sellbacks"
    ns:RefreshProfTab()
  end)
  btnSubSnipe:SetPoint("BOTTOMRIGHT", -10, 8)
  profPanel.btnSubSnipe = btnSubSnipe

  local btnSubRoute = makeButton(profCard, "ProfPlanner Route", 124, 24, function()
    profSubView = "route"
    ns:RefreshProfTab()
  end)
  btnSubRoute:SetPoint("RIGHT", btnSubSnipe, "LEFT", -6, 0)
  profPanel.btnSubRoute = btnSubRoute

  local profScroll = CreateFrame("ScrollFrame", nil, profPanel, "UIPanelScrollFrameTemplate")
  profScroll:SetPoint("TOPLEFT", 0, -100)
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

  -- Live 30s refresh ticker while window is open
  C_Timer.NewTicker(30, function()
    if ns.mainFrame and ns.mainFrame:IsShown() then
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

function ns:RefreshProfTab()
  local p = tabPanels.prof
  local child = p.child
  for _, row in ipairs(profRows) do row:Hide() end

  local summary = ns:GetProfPlannerSummary()
  local snipes = ns:ScanSellbackSnipes(1, 50)
  local totalSnipeProfit = 0
  for _, s in ipairs(snipes) do totalSnipeProfit = totalSnipeProfit + s.profit end

  -- Route headline
  if not summary.installed then
    p.routesTxt:SetText("|cff909aa8ProfPlanner not detected — enable ProfPlanner to sync leveling routes automatically.|r")
  elseif #summary.routes == 0 then
    p.routesTxt:SetText("|cfff3c95fProfPlanner connected|r  |cff909aa8Open a profession window once so ProfPlanner saves your active route.|r")
  else
    local parts = {}
    for _, rt in ipairs(summary.routes) do
      table.insert(parts, string.format("|cff7ec8e3%s|r %d->%d (%s)", rt.prof, rt.skill, rt.target, ns:FormatMoney(rt.cost)))
    end
    p.routesTxt:SetText("|cfff3c95fActive ProfPlanner:|r  " .. table.concat(parts, "  ·  "))
  end

  local curGold = GetMoney() or 0
  local coverTxt = summary.totalCost == 0
    and "|cff7fd693No pending mat spend|r"
    or (curGold >= summary.totalCost
      and ("|cff7fd693Funded!|r (" .. ns:FormatMoney(curGold - summary.totalCost) .. " spare)")
      or ("|cfff3c95fNeed " .. ns:FormatMoney(summary.totalCost - curGold) .. " more|r"))

  p.budgetTxt:SetText(
    "Route Cost: " .. ns:FormatMoney(summary.totalCost) ..
    "  ·  " .. coverTxt ..
    (summary.vendorSavings > 0 and ("  ·  Vendor Savings: " .. ns:FormatMoney(summary.vendorSavings, true)) or "") ..
    "  ·  Sellback Snipes: |cff7fd693" .. #snipes .. "|r" ..
    (totalSnipeProfit > 0 and (" (" .. ns:FormatMoney(totalSnipeProfit, true) .. ")") or "")
  )

  p.btnSubRoute._active = (profSubView == "route")
  stylePanel(p.btnSubRoute, p.btnSubRoute._active and { 0.16, 0.30, 0.39, 0.95 } or { 0.10, 0.13, 0.17, 0.95 }, p.btnSubRoute._active and BORDER_GOLD or BORDER_SUB)
  p.btnSubSnipe._active = (profSubView == "sellbacks")
  stylePanel(p.btnSubSnipe, p.btnSubSnipe._active and { 0.16, 0.30, 0.39, 0.95 } or { 0.10, 0.13, 0.17, 0.95 }, p.btnSubSnipe._active and BORDER_GOLD or BORDER_SUB)
  p.btnSubSnipe.label:SetText(string.format("Sellbacks (%d)", #snipes))
  p.btnSubRoute.label:SetText(string.format("Route Mats (%d)", #summary.mats))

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
      row.nameText:SetWidth(270)
      row.nameText:SetJustifyH("LEFT")

      row.subText = row:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
      row.subText:SetPoint("TOPLEFT", row.nameText, "BOTTOMLEFT", 0, -1)
      row.subText:SetWidth(270)
      row.subText:SetJustifyH("LEFT")

      row.priceText = row:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
      row.priceText:SetPoint("LEFT", 320, 0)
      row.priceText:SetWidth(160)
      row.priceText:SetJustifyH("RIGHT")

      row.tagText = row:CreateFontString(nil, "OVERLAY", "GameFontNormalSmall")
      row.tagText:SetPoint("LEFT", 488, 0)
      row.tagText:SetWidth(122)
      row.tagText:SetJustifyH("RIGHT")

      row.actionBtn = makeButton(row, "Snipe", 64, 22, nil)
      row.actionBtn:SetPoint("RIGHT", -8, 0)

      profRows[idx] = row
    end
    return row
  end

  if profSubView == "route" then
    count = #summary.mats
    if count == 0 then
      p.empty:SetText(
        "No ProfPlanner materials left to buy right now.\n\n" ..
        "Open your profession window (e.g. Tailoring, Alchemy, Blacksmithing, Engineering) so |cfff3c95fProfPlanner|r calculates your next milestone, then reopen |cfff3c95f/vl|r.\n\n" ..
        "Tip: Click |cff7fd693Sellbacks (" .. #snipes .. ")|r above to view instant 0%-cut AH -> Vendor snipes right now!"
      )
      p.empty:Show()
    else
      p.empty:Hide()
      for idx, m in ipairs(summary.mats) do
        local row = getOrCreateProfRow(idx)
        row:ClearAllPoints()
        row:SetPoint("TOPLEFT", 0, -(idx - 1) * rowH)
        stylePanel(row, idx % 2 == 0 and BG_ROW_ALT or BG_ROW, BORDER_SUB)
        row.icon:SetTexture(ns:GetItemIcon(m.id))
        row.nameText:SetText("|cfff1efe9" .. m.name .. "|r |cff909aa8x" .. m.buy .. "|r")

        if m.useVendor then
          local loc = (m.vName or "Vendor") .. (m.vZone and m.vZone ~= "" and (" · " .. m.vZone) or "")
          row.subText:SetText("|cffc9a36bBuy at NPC: " .. loc .. "|r")
        else
          row.subText:SetText("|cff7ec8e3Buy on AH|r |cff909aa8(" .. table.concat(m.profs, ", ") .. ")|r")
        end

        row.priceText:SetText(ns:FormatMoney(m.unitCost) .. " ea (" .. ns:FormatMoney(m.lineCost) .. ")")

        if m.flipProfit then
          row.tagText:SetText("|cff7fd693BUY EXTRA " .. ns:FormatMoney(m.flipProfit, true) .. "|r")
        elseif m.vendorSaving > 0 then
          row.tagText:SetText("|cff7fd693Save " .. ns:FormatMoney(m.vendorSaving) .. "|r")
        else
          row.tagText:SetText(m.useVendor and "|cffc9a36bVendor best|r" or "|cff909aa8AH best|r")
        end

        attachItemTooltip(row, m.id)

        if m.useVendor and m.vx and m.vy then
          row.actionBtn:Show()
          row.actionBtn.label:SetText("Pin NPC")
          row.actionBtn:SetScript("OnClick", function()
            ns:SetWaypoint(m.vZone, m.vx, m.vy, (m.vName or "Vendor") .. " (" .. m.name .. ")", m.vMapId)
          end)
        elseif not m.useVendor then
          row.actionBtn:Show()
          row.actionBtn.label:SetText("Buy AH")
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
        row.subText:SetText("|cff7fd693Instant 0% cut:|r |cff909aa8Buy on AH -> Sell to any NPC vendor|r")
        row.priceText:SetText(ns:FormatMoney(s.ah) .. " -> " .. ns:FormatMoney(s.sellback))
        row.tagText:SetText(ns:FormatMoney(s.profit, true))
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

  for key, btn in pairs(tabButtons) do
    btn._active = (activeTab == key)
    stylePanel(btn, btn._active and { 0.16, 0.30, 0.39, 0.95 } or { 0.10, 0.13, 0.17, 0.95 }, btn._active and BORDER_GOLD or BORDER_SUB)
  end
  for key, panel in pairs(tabPanels) do
    panel:SetShown(activeTab == key)
  end

  if activeTab == "prof" then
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
