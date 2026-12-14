local _, ns = ...

-- =========================================================================
-- Durotar Supply & Logistics: All 30 Waylaid Crates & Live Fill Calculator
-- Zero background CPU: pure O(1) lookups against Auctionator / TSM scan data.
-- =========================================================================

ns.Data = ns.Data or {}

ns.Data.WaylaidCrates = {
  -- Common (white, q=1) raw-material crates: Apprentice 5F, Journeyman 10F, Expert 15F, Artisan 20F
  {
    id = 248682, name = "Waylaid Crate: Apprentice Herbs", short = "Apprentice Herbs",
    favor = 5, reqLevel = 10, quality = 1,
    options = {
      { id = 2447, name = "Peacebloom", qty = 20 },
      { id = 765,  name = "Silverleaf", qty = 20 },
      { id = 2449, name = "Earthroot", qty = 10 },
      { id = 785,  name = "Mageroyal", qty = 10 },
      { id = 2450, name = "Briarthorn", qty = 10 },
    }
  },
  {
    id = 248683, name = "Waylaid Crate: Apprentice Ore", short = "Apprentice Ore",
    favor = 5, reqLevel = 10, quality = 1,
    options = {
      { id = 2770, name = "Copper Ore", qty = 20 },
      { id = 2771, name = "Tin Ore", qty = 20 },
    }
  },
  {
    id = 248684, name = "Waylaid Crate: Apprentice Textiles", short = "Apprentice Textiles",
    favor = 5, reqLevel = 10, quality = 1,
    options = {
      { id = 2589, name = "Linen Cloth", qty = 40 },
      { id = 2318, name = "Light Leather", qty = 20 },
    }
  },
  {
    id = 248685, name = "Waylaid Crate: Apprentice Curiosities", short = "Apprentice Curiosities",
    favor = 5, reqLevel = 10, quality = 1,
    options = {
      { id = 10940, name = "Strange Dust", qty = 20 },
      { id = 10939, name = "Greater Magic Essence", qty = 4 },
      { id = 10978, name = "Small Glimmering Shard", qty = 6 },
      { id = 11084, name = "Large Glimmering Shard", qty = 2 },
    }
  },
  {
    id = 248686, name = "Waylaid Crate: Journeyman Herbs", short = "Journeyman Herbs",
    favor = 10, reqLevel = 10, quality = 1,
    options = {
      { id = 3820, name = "Stranglekelp", qty = 10 },
      { id = 2453, name = "Bruiseweed", qty = 10 },
      { id = 3355, name = "Wild Steelbloom", qty = 10 },
      { id = 3369, name = "Grave Moss", qty = 10 },
      { id = 3356, name = "Kingsblood", qty = 10 },
    }
  },
  {
    id = 248687, name = "Waylaid Crate: Journeyman Ore", short = "Journeyman Ore",
    favor = 10, reqLevel = 10, quality = 1,
    options = {
      { id = 2775, name = "Silver Ore", qty = 10 },
      { id = 2772, name = "Iron Ore", qty = 20 },
    }
  },
  {
    id = 248688, name = "Waylaid Crate: Journeyman Textiles", short = "Journeyman Textiles",
    favor = 10, reqLevel = 10, quality = 1,
    options = {
      { id = 2592, name = "Wool Cloth", qty = 20 },
      { id = 4306, name = "Silk Cloth", qty = 40 },
      { id = 2319, name = "Medium Leather", qty = 20 },
    }
  },
  {
    id = 248689, name = "Waylaid Crate: Journeyman Curiosities", short = "Journeyman Curiosities",
    favor = 10, reqLevel = 10, quality = 1,
    options = {
      { id = 11083, name = "Soul Dust", qty = 20 },
      { id = 11082, name = "Greater Astral Essence", qty = 4 },
      { id = 11138, name = "Small Glowing Shard", qty = 6 },
      { id = 11139, name = "Large Glowing Shard", qty = 2 },
    }
  },
  {
    id = 248690, name = "Waylaid Crate: Earthly Expert Herbs", short = "Earthly Expert Herbs",
    favor = 15, reqLevel = 20, quality = 1,
    options = {
      { id = 3357, name = "Liferoot", qty = 20 },
      { id = 3818, name = "Fadeleaf", qty = 10 },
      { id = 3821, name = "Goldthorn", qty = 10 },
      { id = 3358, name = "Khadgar's Whisker", qty = 10 },
    }
  },
  {
    id = 248691, name = "Waylaid Crate: Flowering Expert Herbs", short = "Flowering Expert Herbs",
    favor = 15, reqLevel = 20, quality = 1,
    options = {
      { id = 3819, name = "Wintersbite", qty = 10 },
      { id = 4625, name = "Firebloom", qty = 10 },
      { id = 8831, name = "Purple Lotus", qty = 20 },
      { id = 8836, name = "Arthas' Tears", qty = 10 },
    }
  },
  {
    id = 248692, name = "Waylaid Crate: Expert Ore", short = "Expert Ore",
    favor = 15, reqLevel = 20, quality = 1,
    options = {
      { id = 2776, name = "Gold Ore", qty = 10 },
      { id = 3858, name = "Mithril Ore", qty = 20 },
    }
  },
  {
    id = 248693, name = "Waylaid Crate: Expert Textiles", short = "Expert Textiles",
    favor = 15, reqLevel = 20, quality = 1,
    options = {
      { id = 4338, name = "Mageweave Cloth", qty = 40 },
      { id = 4234, name = "Heavy Leather", qty = 20 },
    }
  },
  {
    id = 248694, name = "Waylaid Crate: Expert Curiosities", short = "Expert Curiosities",
    favor = 15, reqLevel = 20, quality = 1,
    options = {
      { id = 11137, name = "Vision Dust", qty = 20 },
      { id = 11135, name = "Greater Mystic Essence", qty = 4 },
      { id = 11177, name = "Small Radiant Shard", qty = 6 },
      { id = 11178, name = "Large Radiant Shard", qty = 2 },
    }
  },
  {
    id = 248695, name = "Waylaid Crate: Earthly Artisan Herbs", short = "Earthly Artisan Herbs",
    favor = 20, reqLevel = 35, quality = 1,
    options = {
      { id = 13464, name = "Golden Sansam", qty = 10 },
      { id = 8838,  name = "Sungrass", qty = 20 },
      { id = 8839,  name = "Blindweed", qty = 10 },
      { id = 8845,  name = "Ghost Mushroom", qty = 10 },
      { id = 8846,  name = "Gromsblood", qty = 10 },
    }
  },
  {
    id = 248696, name = "Waylaid Crate: Flowering Artisan Herbs", short = "Flowering Artisan Herbs",
    favor = 20, reqLevel = 35, quality = 1,
    options = {
      { id = 13463, name = "Dreamfoil", qty = 20 },
      { id = 13465, name = "Mountain Silversage", qty = 20 },
      { id = 13466, name = "Plaguebloom", qty = 20 },
      { id = 13467, name = "Icecap", qty = 20 },
    }
  },
  {
    id = 248697, name = "Waylaid Crate: Artisan Ore", short = "Artisan Ore",
    favor = 20, reqLevel = 35, quality = 1,
    options = {
      { id = 7911,  name = "Truesilver Ore", qty = 10 },
      { id = 10620, name = "Thorium Ore", qty = 20 },
      { id = 11370, name = "Dark Iron Ore", qty = 20 },
    }
  },
  {
    id = 248698, name = "Waylaid Crate: Artisan Textiles", short = "Artisan Textiles",
    favor = 20, reqLevel = 35, quality = 1,
    options = {
      { id = 14047, name = "Runecloth", qty = 40 },
      { id = 4304,  name = "Thick Leather", qty = 20 },
      { id = 8170,  name = "Rugged Leather", qty = 20 },
    }
  },
  {
    id = 248699, name = "Waylaid Crate: Artisan Curiosities", short = "Artisan Curiosities",
    favor = 20, reqLevel = 35, quality = 1,
    options = {
      { id = 11176, name = "Dream Dust", qty = 20 },
      { id = 11175, name = "Greater Nether Essence", qty = 4 },
      { id = 14343, name = "Small Brilliant Shard", qty = 6 },
      { id = 14344, name = "Large Brilliant Shard", qty = 2 },
    }
  },

  -- Uncommon (green, q=2) crafted-goods crates: Apprentice 10F, Journeyman 20F, Expert 30F, Artisan 40F
  {
    id = 248702, name = "Waylaid Crate: Apprentice Fabrics", short = "Apprentice Fabrics",
    favor = 10, reqLevel = 10, quality = 2,
    options = {
      { id = 4231, name = "Cured Light Hide", qty = 2 },
      { id = 2996, name = "Bolt of Linen Cloth", qty = 20 },
    }
  },
  {
    id = 248703, name = "Waylaid Crate: Apprentice Ingots", short = "Apprentice Ingots",
    favor = 10, reqLevel = 10, quality = 2,
    options = {
      { id = 2840, name = "Copper Bar", qty = 20 },
      { id = 3576, name = "Tin Bar", qty = 20 },
      { id = 2841, name = "Bronze Bar", qty = 10 },
    }
  },
  {
    id = 248704, name = "Waylaid Crate: Apprentice Parts", short = "Apprentice Parts",
    favor = 10, reqLevel = 10, quality = 2,
    options = {
      { id = 4359, name = "Handful of Copper Bolts", qty = 16 },
      { id = 4361, name = "Copper Tube", qty = 16 },
      { id = 4363, name = "Copper Modulator", qty = 4 },
    }
  },
  {
    id = 248705, name = "Waylaid Crate: Journeyman Fabrics", short = "Journeyman Fabrics",
    favor = 20, reqLevel = 10, quality = 2,
    options = {
      { id = 2997, name = "Bolt of Woolen Cloth", qty = 6 },
      { id = 4305, name = "Bolt of Silk Cloth", qty = 10 },
      { id = 4233, name = "Cured Medium Hide", qty = 2 },
    }
  },
  {
    id = 248706, name = "Waylaid Crate: Journeyman Ingots", short = "Journeyman Ingots",
    favor = 20, reqLevel = 10, quality = 2,
    options = {
      { id = 2842, name = "Silver Bar", qty = 10 },
      { id = 3575, name = "Iron Bar", qty = 20 },
    }
  },
  {
    id = 248707, name = "Waylaid Crate: Journeyman Parts", short = "Journeyman Parts",
    favor = 20, reqLevel = 10, quality = 2,
    options = {
      { id = 4371,  name = "Bronze Tube", qty = 8 },
      { id = 4375,  name = "Whirring Bronze Gizmo", qty = 7 },
      { id = 4382,  name = "Bronze Framework", qty = 4 },
      { id = 10558, name = "Gold Power Core", qty = 45 },
    }
  },
  {
    id = 248708, name = "Waylaid Crate: Expert Fabrics", short = "Expert Fabrics",
    favor = 30, reqLevel = 20, quality = 2,
    options = {
      { id = 4339, name = "Bolt of Mageweave", qty = 8 },
      { id = 4236, name = "Cured Heavy Hide", qty = 2 },
    }
  },
  {
    id = 248709, name = "Waylaid Crate: Expert Ingots", short = "Expert Ingots",
    favor = 30, reqLevel = 20, quality = 2,
    options = {
      { id = 3860, name = "Mithril Bar", qty = 20 },
      { id = 3859, name = "Steel Bar", qty = 15 },
      { id = 3577, name = "Gold Bar", qty = 10 },
    }
  },
  {
    id = 248710, name = "Waylaid Crate: Expert Parts", short = "Expert Parts",
    favor = 30, reqLevel = 20, quality = 2,
    options = {
      { id = 4387,  name = "Iron Strut", qty = 8 },
      { id = 10559, name = "Mithril Tube", qty = 5 },
      { id = 10560, name = "Unstable Trigger", qty = 12 },
      { id = 10561, name = "Mithril Casing", qty = 5 },
    }
  },
  {
    id = 248711, name = "Waylaid Crate: Artisan Fabrics", short = "Artisan Fabrics",
    favor = 40, reqLevel = 35, quality = 2,
    options = {
      { id = 14048, name = "Bolt of Runecloth", qty = 8 },
      { id = 8172,  name = "Cured Thick Hide", qty = 2 },
    }
  },
  {
    id = 248712, name = "Waylaid Crate: Artisan Ingots", short = "Artisan Ingots",
    favor = 40, reqLevel = 35, quality = 2,
    options = {
      { id = 11371, name = "Dark Iron Bar", qty = 2 },
      { id = 6037,  name = "Truesilver Bar", qty = 10 },
      { id = 12359, name = "Thorium Bar", qty = 20 },
    }
  },
  {
    id = 248713, name = "Waylaid Crate: Artisan Parts", short = "Artisan Parts",
    favor = 40, reqLevel = 35, quality = 2,
    options = {
      { id = 15994, name = "Thorium Widget", qty = 5 },
      { id = 18631, name = "Truesilver Transformer", qty = 5 },
      { id = 16000, name = "Thorium Tube", qty = 2 },
    }
  },
}

ns.Data.WaylaidCratesById = {}
for _, crate in ipairs(ns.Data.WaylaidCrates) do
  ns.Data.WaylaidCratesById[crate.id] = crate
end

local cheapestEmptyCache = nil
local cheapestEmptyCacheAt = 0

function ns:InvalidateCrateCache()
  cheapestEmptyCache = nil
  cheapestEmptyCacheAt = 0
end

-- O(1)-amortized (60s TTL) lookup of the cheapest throwaway empty Waylaid Crate across all 30
-- so tooltips and the Waylaid Crates tab show identical Forgery Loop numbers.
function ns:GetCheapestEmptyCrate()
  local now = GetTime and GetTime() or 0
  if cheapestEmptyCache ~= nil and (now - cheapestEmptyCacheAt) < 60 then
    return cheapestEmptyCache or nil
  end
  local best = nil
  for _, c in ipairs(ns.Data.WaylaidCrates) do
    local p = ns:GetAHPrice(c.id)
    if p and p > 0 and (not best or p < best.floor) then
      best = { crate = c, floor = p }
    end
  end
  cheapestEmptyCache = best or false
  cheapestEmptyCacheAt = now
  return best
end

-- Evaluates a single Waylaid Crate against live Auctionator / TSM scan prices.
function ns:EvaluateWaylaidCrate(crateDef, sacrificeFloor)
  if not crateDef then return nil end
  if sacrificeFloor == nil then
    local cheapest = ns:GetCheapestEmptyCrate()
    sacrificeFloor = cheapest and cheapest.floor or nil
  end
  local crateFloor = ns:GetAHPrice(crateDef.id)
  local evalOpts = {}
  for _, opt in ipairs(crateDef.options) do
    local unitPrice = ns:GetAHPrice(opt.id)
    local fillTotal = unitPrice and (unitPrice * opt.qty) or nil
    local combined = (fillTotal and crateFloor) and (crateFloor + fillTotal) or fillTotal
    local copperPerFavor = combined and math.floor(combined / crateDef.favor + 0.5) or nil
    table.insert(evalOpts, {
      id = opt.id,
      name = opt.name,
      qty = opt.qty,
      unitPrice = unitPrice,
      fillTotal = fillTotal,
      combined = combined,
      copperPerFavor = copperPerFavor,
    })
  end

  table.sort(evalOpts, function(a, b)
    local fa = a.fillTotal or 999999999
    local fb = b.fillTotal or 999999999
    if fa ~= fb then return fa < fb end
    return a.name < b.name
  end)

  local best = evalOpts[1]
  if best and not best.fillTotal then best = nil end

  local totalCratePlusFill = nil
  local copperPerFavor = nil
  local costPer15Favor = nil
  local costPerReceipt = nil
  if best and best.fillTotal then
    totalCratePlusFill = (crateFloor or 0) + best.fillTotal
    copperPerFavor = math.floor(totalCratePlusFill / crateDef.favor + 0.5)
    costPer15Favor = math.floor((15 / crateDef.favor) * totalCratePlusFill + 0.5)
    costPerReceipt = costPer15Favor + (sacrificeFloor or crateFloor or 0)
  end

  return {
    crate = crateDef,
    crateFloor = crateFloor,
    bestFill = best,
    options = evalOpts,
    totalCratePlusFill = totalCratePlusFill,
    copperPerFavor = copperPerFavor,
    costPer15Favor = costPer15Favor,
    costPerReceipt = costPerReceipt,
  }
end

-- Scans all 30 Waylaid Crates using live Auctionator/TSM scan prices.
function ns:ScanWaylaidCrates(sortMode, maxLevel)
  maxLevel = tonumber(maxLevel) or 60
  sortMode = sortMode or "favor"

  -- First pass: find cheapest throwaway empty crate for Forged Delivery Receipts
  local cheapestEmpty = nil
  for _, c in ipairs(ns.Data.WaylaidCrates) do
    local p = ns:GetAHPrice(c.id)
    if p and p > 0 and (not cheapestEmpty or p < cheapestEmpty.floor) then
      cheapestEmpty = { crate = c, floor = p }
    end
  end
  local sacrificeFloor = cheapestEmpty and cheapestEmpty.floor or 0

  local rows = {}
  local bestForgery = nil
  for _, c in ipairs(ns.Data.WaylaidCrates) do
    if c.reqLevel <= maxLevel then
      local ev = ns:EvaluateWaylaidCrate(c, sacrificeFloor)
      table.insert(rows, ev)
      if ev.costPerReceipt and (not bestForgery or ev.costPerReceipt < bestForgery.costPerReceipt) then
        bestForgery = ev
      end
    end
  end

  table.sort(rows, function(a, b)
    if sortMode == "empty" then
      local pa = a.crateFloor or 999999999
      local pb = b.crateFloor or 999999999
      if pa ~= pb then return pa < pb end
    end
    local fa = a.copperPerFavor or 999999999
    local fb = b.copperPerFavor or 999999999
    if fa ~= fb then return fa < fb end
    return a.crate.short < b.crate.short
  end)

  return rows, bestForgery, cheapestEmpty
end

-- Opens a temporary Auctionator search for a Waylaid Crate + its cheapest fill item!
function ns:SearchCrateInAH(crateEval)
  if not crateEval or not crateEval.crate then return false end
  local isAHOpen = (AuctionFrame and AuctionFrame:IsShown()) or (AuctionHouseFrame and AuctionHouseFrame:IsShown())
  if not isAHOpen then
    ns:Print("Open the |cfff3c95fAuction House|r first, then click |cff7fd693Buy AH|r to search both the crate and its cheapest fill mat.")
    return false
  end
  local api = Auctionator and Auctionator.API and Auctionator.API.v1
  if not api or type(api.MultiSearchAdvanced) ~= "function" then
    ns:Print("|cfff07a62Auctionator v1 search API not available.|r")
    return false
  end

  local terms = {}
  local cName = crateEval.crate.name:gsub('["%;%^]', "")
  table.insert(terms, {
    searchString = cName,
    isExact = true,
    categoryKey = "",
    maxPrice = crateEval.crateFloor and math.max(100, math.floor(crateEval.crateFloor * 1.25)) or nil
  })
  if crateEval.bestFill and crateEval.bestFill.name then
    local fName = crateEval.bestFill.name:gsub('["%;%^]', "")
    table.insert(terms, {
      searchString = fName,
      isExact = true,
      categoryKey = "",
      maxPrice = crateEval.bestFill.unitPrice and math.max(50, math.floor(crateEval.bestFill.unitPrice * 1.2)) or nil
    })
  end

  local ok, err = pcall(api.MultiSearchAdvanced, ns.ADDON_NAME, terms)
  if ok then
    local fillDesc = crateEval.bestFill
      and (crateEval.bestFill.qty .. "x " .. crateEval.bestFill.name)
      or "fill mats"
    ns:Print("Searching AH for |cfff3c95f" .. crateEval.crate.short .. "|r + |cff7fd693" .. fillDesc .. "|r (" .. crateEval.crate.favor .. " Favor).")
    return true
  else
    ns:Print("|cfff07a62Auctionator search error:|r " .. tostring(err))
    return false
  end
end


-- =========================================================================
-- Craftsman's Writs: all 150 verified writs (WoW Forever 1.60.1)
-- t = tier (J/E/A), rep = base rep, pouch = avg Coin Pouch copper,
-- reqId/req/qty = required quest item, npc/zone/map/x/y = turn-in.
-- =========================================================================
ns.Data.CraftsmanWrits = {
  { id=264116, q=94316, t="A", rep=200, pouch=15047, reqId=9224, req="Potion of Demon Slaying", qty=1, npc="Archmage Xylem", zone="Azshara", map=1447, x=29.5, y=40.5 },
  { id=264117, q=94317, t="A", rep=200, pouch=15047, reqId=12190, req="Dreamless Sleep Potion", qty=1, npc="Kum'isha the Collector", zone="Blasted Lands", map=1419, x=51.9, y=35.5 },
  { id=264118, q=94318, t="A", rep=200, pouch=15047, reqId=13457, req="Greater Fire Protection Potion", qty=1, npc="Gorzeeki Wildeyes", zone="Burning Steppes", map=1428, x=12.6, y=31.4 },
  { id=264119, q=94319, t="A", rep=200, pouch=15047, reqId=9233, req="Draught of Detect Demon", qty=1, npc="Hastings", zone="Deadwind Pass", map=1430, x=47, y=75.3 },
  { id=264120, q=94320, t="A", rep=200, pouch=15047, reqId=9088, req="Gift of Arthas", qty=1, npc="Adon", zone="Eastern Plaguelands", map=1423, x=50.9, y=11.5 },
  { id=264121, q=94321, t="A", rep=200, pouch=15047, reqId=13513, req="Flask of Chromatic Resistance", qty=1, npc=nil, zone=nil, map=nil, x=nil, y=nil },
  { id=264122, q=94322, t="A", rep=200, pouch=15047, reqId=3387, req="Limited Invulnerability Potion", qty=1, npc="Jarund Stoutstrider", zone="Silithus", map=1451, x=82.1, y=18.1 },
  { id=264123, q=94323, t="A", rep=200, pouch=15047, reqId=18253, req="Major Rejuvenation Potion", qty=1, npc="Kirala Fairgrass", zone="Western Plaguelands", map=1422, x=59.6, y=53.2 },
  { id=264124, q=94324, t="A", rep=200, pouch=15047, reqId=246948, req="Distilled Firewater", qty=1, npc="Bor'dorc", zone="Winterspring", map=1452, x=64.8, y=33.2 },
  { id=264125, q=94325, t="A", rep=200, pouch=15047, reqId=12417, req="Radiant Circlet", qty=1, npc="Rayan Dawnrisen", zone="Azshara", map=1447, x=30, y=40.2 },
  { id=264126, q=94326, t="A", rep=200, pouch=15047, reqId=12416, req="Radiant Belt", qty=1, npc="Kum'isha the Collector", zone="Blasted Lands", map=1419, x=51.9, y=35.5 },
  { id=264127, q=94327, t="A", rep=200, pouch=15047, reqId=7929, req="Orcish War Leggings", qty=1, npc="Ugkragg", zone="Burning Steppes", map=1428, x=38.4, y=35.4 },
  { id=264128, q=94328, t="A", rep=200, pouch=15047, reqId=7969, req="Mithril Spurs", qty=1, npc="Calliard", zone="Deadwind Pass", map=1430, x=48, y=68.2 },
  { id=264129, q=94329, t="A", rep=200, pouch=15047, reqId=12422, req="Imperial Plate Chest", qty=1, npc="Injured Soldier", zone="Eastern Plaguelands", map=1423, x=63, y=43.3 },
  { id=264130, q=94330, t="A", rep=200, pouch=15047, reqId=20549, req="Darkrune Gauntlets", qty=1, npc=nil, zone=nil, map=nil, x=nil, y=nil },
  { id=264131, q=94331, t="A", rep=200, pouch=15047, reqId=12775, req="Huge Thorium Battleaxe", qty=1, npc=nil, zone=nil, map=nil, x=nil, y=nil },
  { id=264132, q=94332, t="A", rep=200, pouch=15047, reqId=15872, req="Arcanite Skeleton Key", qty=1, npc=nil, zone=nil, map=nil, x=nil, y=nil },
  { id=264133, q=94333, t="A", rep=200, pouch=15047, reqId=7947, req="Ebon Shiv", qty=1, npc="Xizzer Fizzbolt", zone="Winterspring", map=1452, x=60.8, y=38.6 },
  { id=264134, q=94334, t="A", rep=200, pouch=15047, reqId=16023, req="Masterwork Target Dummy", qty=1, npc="Rayan Dawnrisen", zone="Azshara", map=1447, x=30, y=40.2 },
  { id=264135, q=94335, t="A", rep=200, pouch=15047, reqId=10504, req="Green Lens", qty=1, npc="Kum'isha the Collector", zone="Blasted Lands", map=1419, x=51.9, y=35.5 },
  { id=264136, q=94336, t="A", rep=200, pouch=15047, reqId=15996, req="Lifelike Mechanical Toad", qty=1, npc="Ugkragg", zone="Burning Steppes", map=1428, x=38.4, y=35.4 },
  { id=264137, q=94337, t="A", rep=200, pouch=15047, reqId=18645, req="Gnomish Alarm-O-Bot", qty=1, npc="Hastings", zone="Deadwind Pass", map=1430, x=47, y=75.3 },
  { id=264138, q=94338, t="A", rep=200, pouch=15047, reqId=18587, req="Goblin Jumper Cables XL", qty=1, npc="Caretaker Alen", zone="Eastern Plaguelands", map=1423, x=69.9, y=53.7 },
  { id=264139, q=94339, t="A", rep=200, pouch=15047, reqId=18232, req="Field Repair Bot 74A", qty=1, npc="Kaylaena Springwhisper", zone="Mount Hyjal", map=2482, x=60.1, y=61.2 },
  { id=264140, q=94340, t="A", rep=200, pouch=15047, reqId=18631, req="Truesilver Transformer", qty=1, npc="Khur Hornstriker", zone="Silithus", map=1451, x=48.7, y=37 },
  { id=264141, q=94341, t="A", rep=200, pouch=15047, reqId=10548, req="Sniper Scope", qty=1, npc="Suspicious Adventurer", zone="Western Plaguelands", map=1422, x=65.7, y=76.1 },
  { id=264142, q=94342, t="A", rep=200, pouch=15047, reqId=21277, req="Tranquil Mechanical Yeti", qty=1, npc=nil, zone=nil, map=nil, x=nil, y=nil },
  { id=264143, q=94343, t="A", rep=200, pouch=15047, reqId=15087, req="Wicked Leather Pants", qty=1, npc=nil, zone=nil, map=nil, x=nil, y=nil },
  { id=264144, q=94344, t="A", rep=200, pouch=15047, reqId=18258, req="Gordok Ogre Suit", qty=1, npc=nil, zone="Blasted Lands", map=nil, x=5, y=1 },
  { id=264145, q=94345, t="A", rep=200, pouch=15047, reqId=15053, req="Volcanic Breastplate", qty=1, npc=nil, zone=nil, map=nil, x=nil, y=nil },
  { id=264146, q=94346, t="A", rep=200, pouch=15047, reqId=15094, req="Runic Leather Headband", qty=1, npc="Hastings", zone="Deadwind Pass", map=1430, x=47, y=75.3 },
  { id=264147, q=94347, t="A", rep=200, pouch=15047, reqId=15084, req="Wicked Leather Bracers", qty=1, npc="Quartermaster Miranda Breechlock", zone="Eastern Plaguelands", map=1423, x=71.8, y=50.3 },
  { id=264148, q=94348, t="A", rep=200, pouch=15047, reqId=15075, req="Chimeric Vest", qty=1, npc="Earthcaller Franzahl", zone="Winterspring", map=1452, x=54, y=90.4 },
  { id=264149, q=94349, t="A", rep=200, pouch=15047, reqId=15080, req="Heavy Scorpid Helm", qty=1, npc=nil, zone=nil, map=nil, x=nil, y=nil },
  { id=264150, q=94350, t="A", rep=200, pouch=15047, reqId=15092, req="Runic Leather Bracers", qty=1, npc="Fallen Adventurer", zone="Western Plaguelands", map=1422, x=38.2, y=72.4 },
  { id=264151, q=94351, t="A", rep=200, pouch=15047, reqId=15071, req="Frostsaber Boots", qty=1, npc="Blixxrak", zone="Winterspring", map=1452, x=61.7, y=37.8 },
  { id=264152, q=94352, t="A", rep=200, pouch=15047, reqId=14130, req="Wizardweave Turban", qty=1, npc="Joy Ar'nareth", zone="Azshara", map=1447, x=30, y=40.1 },
  { id=264153, q=94353, t="A", rep=200, pouch=15047, reqId=14046, req="Runecloth Bag", qty=1, npc="Kum'isha the Collector", zone="Blasted Lands", map=1419, x=51.9, y=35.5 },
  { id=264154, q=94354, t="A", rep=200, pouch=15047, reqId=13864, req="Runecloth Boots", qty=1, npc="Gorzeeki Wildeyes", zone="Burning Steppes", map=1428, x=12.6, y=31.4 },
  { id=264155, q=94355, t="A", rep=200, pouch=15047, reqId=10036, req="Tuxedo Jacket", qty=1, npc="Hastings", zone="Deadwind Pass", map=1430, x=47, y=75.3 },
  { id=264156, q=94356, t="A", rep=200, pouch=15047, reqId=14108, req="Felcloth Boots", qty=1, npc="Egan", zone="Eastern Plaguelands", map=1423, x=11.4, y=26.6 },
  { id=264157, q=94357, t="A", rep=200, pouch=15047, reqId=22251, req="Cenarion Herb Bag", qty=1, npc=nil, zone=nil, map=nil, x=nil, y=nil },
  { id=264158, q=94358, t="A", rep=200, pouch=15047, reqId=10025, req="Shadoweave Mask", qty=1, npc="Hermit Ortell", zone="Silithus", map=1451, x=67, y=69.6 },
  { id=264159, q=94359, t="A", rep=200, pouch=15047, reqId=14141, req="Ghostweave Vest", qty=1, npc="An Old Tombstone", zone="Western Plaguelands", map=nil, x=4, y=9 },
  { id=264160, q=94360, t="A", rep=200, pouch=15047, reqId=21340, req="Soul Pouch", qty=1, npc="Zelizax", zone="Winterspring", map=1452, x=57.6, y=88.1 },
  { id=264056, q=94256, t="E", rep=125, pouch=7509, reqId=6050, req="Frost Protection Potion", qty=1, npc="Lotwil Veriatus", zone="Badlands", map=1418, x=25.9, y=44.9 },
  { id=264057, q=94257, t="E", rep=125, pouch=7509, reqId=3823, req="Lesser Invisibility Potion", qty=1, npc="Centaur Pariah", zone="Desolace", map=1443, x=50.4, y=86.7 },
  { id=264058, q=94258, t="E", rep=125, pouch=7509, reqId=4623, req="Lesser Stoneshield Potion", qty=1, npc="Mudcrush Durtfeet", zone="Dustwallow Marsh", map=1445, x=35.2, y=38.2 },
  { id=264059, q=94259, t="E", rep=125, pouch=7509, reqId=6052, req="Nature Protection Potion", qty=1, npc="Greta Mosshoof", zone="Felwood", map=1448, x=51.2, y=82.1 },
  { id=264060, q=94260, t="E", rep=125, pouch=7509, reqId=10592, req="Catseye Draught", qty=1, npc="Scout Raroul", zone="Feralas", map=1444, x=72.4, y=52.5 },
  { id=264061, q=94261, t="E", rep=125, pouch=7509, reqId=5633, req="Great Rage Potion", qty=1, npc="Dendrite Starblaze", zone="Moonglade", map=1450, x=56.2, y=30.6 },
  { id=264062, q=94262, t="E", rep=125, pouch=7509, reqId=3827, req="Mana Potion", qty=1, npc="Spek", zone="Riverglades", map=2548, x=76.9, y=54.1 },
  { id=264063, q=94263, t="E", rep=125, pouch=7509, reqId=6049, req="Fire Protection Potion", qty=1, npc="Durganon", zone="Searing Gorge", map=1427, x=41, y=58.4 },
  { id=264064, q=94264, t="E", rep=125, pouch=7509, reqId=3824, req="Shadow Oil", qty=1, npc="Mukomonji", zone="Swamp of Sorrows", map=1435, x=62.4, y=52.9 },
  { id=264065, q=94265, t="E", rep=125, pouch=7509, reqId=9061, req="Goblin Rocket Fuel", qty=1, npc="Alchemist Pestlezugg", zone="Tanaris", map=1446, x=50.9, y=27 },
  { id=264066, q=94266, t="E", rep=125, pouch=7509, reqId=8949, req="Elixir of Agility", qty=1, npc="Juo", zone="The Hinterlands", map=1425, x=80.1, y=55.4 },
  { id=264067, q=94267, t="E", rep=125, pouch=7509, reqId=9144, req="Wildvine Potion", qty=1, npc="Spark Nilminer", zone="Un'Goro Crater", map=1449, x=43.5, y=7.4 },
  { id=264068, q=94268, t="E", rep=125, pouch=7509, reqId=7922, req="Steel Plate Helm", qty=1, npc="Furious Shadowforge Digger", zone="Badlands", map=1418, x=44.4, y=11.4 },
  { id=264069, q=94269, t="E", rep=125, pouch=7509, reqId=9060, req="Inlaid Mithril Cylinder", qty=1, npc="Bibbly F'utzbuckle", zone="Desolace", map=1443, x=62.3, y=39 },
  { id=264070, q=94270, t="E", rep=125, pouch=7509, reqId=6041, req="Steel Weapon Chain", qty=1, npc="Ugbert", zone="Dustwallow Marsh", map=1445, x=40.8, y=28 },
  { id=264071, q=94271, t="E", rep=125, pouch=7509, reqId=7928, req="Ornate Mithril Shoulders", qty=1, npc="Taronn Redfeather", zone="Felwood", map=1448, x=50.8, y=81.6 },
  { id=264072, q=94272, t="E", rep=125, pouch=7509, reqId=7942, req="Blue Glittering Axe", qty=1, npc="Scout Raroul", zone="Feralas", map=1444, x=72.4, y=52.5 },
  { id=264073, q=94273, t="E", rep=125, pouch=7509, reqId=3853, req="Moonsteel Broadsword", qty=1, npc="Meliri", zone="Moonglade", map=1450, x=51.2, y=42.3 },
  { id=264074, q=94274, t="E", rep=125, pouch=7509, reqId=3837, req="Golden Scale Coif", qty=1, npc="Spek", zone="Riverglades", map=2548, x=76.9, y=54.1 },
  { id=264075, q=94275, t="E", rep=125, pouch=7509, reqId=7964, req="Solid Sharpening Stone", qty=1, npc="Master Smith Burninate", zone="Searing Gorge", map=1427, x=38.8, y=28.5 },
  { id=264076, q=94276, t="E", rep=125, pouch=7509, reqId=7943, req="Wicked Mithril Blade", qty=1, npc="Mukomonji", zone="Swamp of Sorrows", map=1435, x=62.4, y=52.9 },
  { id=264077, q=94277, t="E", rep=125, pouch=7509, reqId=11144, req="Truesilver Rod", qty=1, npc="Spigot Operator Luglunket", zone="Tanaris", map=1446, x=52.4, y=28.4 },
  { id=264078, q=94278, t="E", rep=125, pouch=7509, reqId=9366, req="Golden Scale Gauntlets", qty=1, npc="Gilveradin Sunchaser", zone="The Hinterlands", map=1425, x=26.7, y=48.6 },
  { id=264079, q=94279, t="E", rep=125, pouch=7509, reqId=7941, req="Heavy Mithril Axe", qty=1, npc="Torwa Pathfinder", zone="Un'Goro Crater", map=1449, x=71.6, y=76 },
  { id=264080, q=94280, t="E", rep=125, pouch=7509, reqId=4396, req="Mechanical Dragonling", qty=1, npc="Garyanne Fleezlebop", zone="Badlands", map=1418, x=67.7, y=51.7 },
  { id=264081, q=94281, t="E", rep=125, pouch=7509, reqId=4392, req="Advanced Target Dummy", qty=1, npc="Bibbly F'utzbuckle", zone="Desolace", map=1443, x=62.3, y=39 },
  { id=264082, q=94282, t="E", rep=125, pouch=7509, reqId=4393, req="Craftsman's Monocle", qty=1, npc="The Ravenous", zone="Dustwallow Marsh", map=1445, x=54, y=56.5 },
  { id=264083, q=94283, t="E", rep=125, pouch=7509, reqId=4395, req="Goblin Land Mine", qty=1, npc="Jessir Moonbow", zone="Felwood", map=1448, x=51.3, y=82.1 },
  { id=264084, q=94284, t="E", rep=125, pouch=7509, reqId=10501, req="Catseye Ultra Goggles", qty=1, npc="Scout Raroul", zone="Feralas", map=1444, x=72.4, y=52.5 },
  { id=264085, q=94285, t="E", rep=125, pouch=7509, reqId=10560, req="Unstable Trigger", qty=1, npc="Narianna", zone="Moonglade", map=1450, x=53.3, y=42.7 },
  { id=264086, q=94286, t="E", rep=125, pouch=7509, reqId=4852, req="Flash Bomb", qty=1, npc="Spek", zone="Riverglades", map=2548, x=76.9, y=54.1 },
  { id=264087, q=94287, t="E", rep=125, pouch=7509, reqId=10500, req="Fire Goggles", qty=1, npc="Durganon", zone="Searing Gorge", map=1427, x=41, y=58.4 },
  { id=264088, q=94288, t="E", rep=125, pouch=7509, reqId=10514, req="Mithril Frag Bomb", qty=1, npc="Bullets Bigblast", zone="Swamp of Sorrows", map=1435, x=70.1, y=41.7 },
  { id=264089, q=94289, t="E", rep=125, pouch=7509, reqId=10498, req="Gyromatic Micro-Adjuster", qty=1, npc="Jhordy Lapforge", zone="Tanaris", map=1446, x=52.3, y=26.9 },
  { id=264090, q=94290, t="E", rep=125, pouch=7509, reqId=11590, req="Mechanical Repair Kit", qty=1, npc="Rhapsody Shindigger", zone="The Hinterlands", map=1425, x=26.9, y=48.5 },
  { id=264091, q=94291, t="E", rep=125, pouch=7509, reqId=16005, req="Dark Iron Bomb", qty=1, npc="Gibbert", zone="Un'Goro Crater", map=1449, x=44.1, y=7.2 },
  { id=264092, q=94292, t="E", rep=125, pouch=7509, reqId=8174, req="Comfortable Leather Hat", qty=1, npc="Garek", zone="Badlands", map=1418, x=61.9, y=54.3 },
  { id=264093, q=94293, t="E", rep=125, pouch=7509, reqId=5965, req="Guardian Cloak", qty=1, npc="Azore Aldamort", zone="Desolace", map=1443, x=38.9, y=27.2 },
  { id=264094, q=94294, t="E", rep=125, pouch=7509, reqId=7378, req="Dusky Bracers", qty=1, npc="The Ravenous", zone="Dustwallow Marsh", map=1445, x=54, y=56.5 },
  { id=264095, q=94295, t="E", rep=125, pouch=7509, reqId=8214, req="Wild Leather Helmet", qty=1, npc="Ivy Leafrunner", zone="Felwood", map=1448, x=50.9, y=81.7 },
  { id=264096, q=94296, t="E", rep=125, pouch=7509, reqId=8210, req="Wild Leather Shoulders", qty=1, npc="Scout Raroul", zone="Feralas", map=1444, x=72.4, y=52.5 },
  { id=264097, q=94297, t="E", rep=125, pouch=7509, reqId=8217, req="Quickdraw Quiver", qty=1, npc="Narianna", zone="Moonglade", map=1450, x=53.3, y=42.7 },
  { id=264098, q=94298, t="E", rep=125, pouch=7509, reqId=7391, req="Swift Boots", qty=1, npc="Spek", zone="Riverglades", map=2548, x=76.9, y=54.1 },
  { id=264099, q=94299, t="E", rep=125, pouch=7509, reqId=8192, req="Nightscape Shoulders", qty=1, npc="Evonice Sootsmoker", zone="Searing Gorge", map=1427, x=38.4, y=27.7 },
  { id=264100, q=94300, t="E", rep=125, pouch=7509, reqId=8201, req="Big Voodoo Mask", qty=1, npc="Mukomonji", zone="Swamp of Sorrows", map=1435, x=62.4, y=52.9 },
  { id=264101, q=94301, t="E", rep=125, pouch=7509, reqId=8200, req="Big Voodoo Robe", qty=1, npc="Yeh'kinya", zone="Tanaris", map=1446, x=67, y=22.4 },
  { id=264102, q=94302, t="E", rep=125, pouch=7509, reqId=8189, req="Turtle Scale Breastplate", qty=1, npc="Juo", zone="The Hinterlands", map=1425, x=80.1, y=55.4 },
  { id=264103, q=94303, t="E", rep=125, pouch=7509, reqId=8218, req="Thick Leather Ammo Pouch", qty=1, npc="Nergal", zone="Un'Goro Crater", map=1449, x=43.2, y=7.8 },
  { id=264104, q=94304, t="E", rep=125, pouch=7509, reqId=10050, req="Mageweave Bag", qty=1, npc="Rigglefuzz", zone="Badlands", map=1418, x=42.4, y=52.9 },
  { id=264105, q=94305, t="E", rep=125, pouch=7509, reqId=10023, req="Shadoweave Gloves", qty=1, npc="Willow", zone="Desolace", map=1443, x=62, y=39.4 },
  { id=264106, q=94306, t="E", rep=125, pouch=7509, reqId=7063, req="Crimson Silk Robe", qty=1, npc="Tabetha", zone="Dustwallow Marsh", map=1445, x=46, y=57 },
  { id=264107, q=94307, t="E", rep=125, pouch=7509, reqId=10004, req="Shadoweave Robe", qty=1, npc="Eridan Bluewind", zone="Felwood", map=1448, x=51.2, y=81.4 },
  { id=264108, q=94308, t="E", rep=125, pouch=7509, reqId=22246, req="Enchanted Mageweave Pouch", qty=1, npc="Impsy", zone="Felwood", map=1448, x=41.4, y=44.8 },
  { id=264109, q=94309, t="E", rep=125, pouch=7509, reqId=4329, req="Star Belt", qty=1, npc="Mylentha Riverbend", zone="Moonglade", map=1450, x=51.8, y=32.8 },
  { id=264110, q=94310, t="E", rep=125, pouch=7509, reqId=9998, req="Black Mageweave Vest", qty=1, npc="Spek", zone="Riverglades", map=2548, x=76.9, y=54.1 },
  { id=264111, q=94311, t="E", rep=125, pouch=7509, reqId=10009, req="Red Mageweave Pants", qty=1, npc="Lookout Captain Lolo Longstriker", zone="Searing Gorge", map=1427, x=37.7, y=26.6 },
  { id=264112, q=94312, t="E", rep=125, pouch=7509, reqId=10052, req="Orange Martial Shirt", qty=1, npc="Bullets Bigblast", zone="Swamp of Sorrows", map=1435, x=70.1, y=41.7 },
  { id=264113, q=94313, t="E", rep=125, pouch=7509, reqId=10008, req="White Bandit Mask", qty=1, npc="Vizzklick", zone="Tanaris", map=1446, x=51, y=27.4 },
  { id=264114, q=94314, t="E", rep=125, pouch=7509, reqId=10042, req="Cindercloth Robe", qty=1, npc="Atal'ai Exile", zone="The Hinterlands", map=1425, x=33.8, y=75.2 },
  { id=264115, q=94315, t="E", rep=125, pouch=7509, reqId=7061, req="Earthen Silk Belt", qty=1, npc="Petra Grossen", zone="Un'Goro Crater", map=1449, x=43.2, y=7.3 },
  { id=264011, q=94004, t="J", rep=75, pouch=3486, reqId=3391, req="Elixir of Ogre Strength", qty=1, npc="Sos'mol", zone="Alterac Mountains", map=1416, x=38.4, y=61.1 },
  { id=264012, q=94212, t="J", rep=75, pouch=3486, reqId=3383, req="Elixir of Wisdom", qty=1, npc="Muggol Breezebeard", zone="Arathi Highlands", map=1417, x=48.7, y=55.8 },
  { id=264013, q=94213, t="J", rep=75, pouch=3486, reqId=3385, req="Lesser Mana Potion", qty=1, npc="Ash'alari", zone="Ashenvale", map=1440, x=60.2, y=72.7 },
  { id=264014, q=94214, t="J", rep=75, pouch=3486, reqId=6048, req="Shadow Protection Potion", qty=1, npc="Kzixx", zone="Duskwood", map=1431, x=81.8, y=19.8 },
  { id=264015, q=94215, t="J", rep=75, pouch=3486, reqId=5634, req="Free Action Potion", qty=1, npc="Webbed Mudsnout Gnoll", zone="Hillsbrad Foothills", map=1424, x=62.4, y=69.2 },
  { id=264016, q=94216, t="J", rep=75, pouch=3486, reqId=3390, req="Elixir of Lesser Agility", qty=1, npc="Ziz Fizziks", zone="Stonetalon Mountains", map=1442, x=59, y=62.6 },
  { id=264017, q=94217, t="J", rep=75, pouch=3486, reqId=3388, req="Lesser Troll's Blood Elixir", qty=1, npc="Short John Mithril", zone="Stranglethorn Vale", map=1434, x=29.6, y=47.4 },
  { id=264018, q=94218, t="J", rep=75, pouch=3486, reqId=8951, req="Elixir of Defense", qty=1, npc="Rizzle Brassbolts", zone="Thousand Needles", map=1441, x=77.2, y=77.4 },
  { id=264019, q=94219, t="J", rep=75, pouch=3486, reqId=5996, req="Draught of Water Breathing", qty=1, npc="Kixxle", zone="Wetlands", map=1437, x=50.2, y=37.7 },
  { id=264020, q=94220, t="J", rep=75, pouch=3486, reqId=5540, req="Pearl-handled Dagger", qty=1, npc="Alan Sneeks", zone="Alterac Mountains", map=1416, x=30.6, y=61 },
  { id=264021, q=94221, t="J", rep=75, pouch=3486, reqId=11128, req="Golden Rod", qty=1, npc="Muggol Breezebeard", zone="Arathi Highlands", map=1417, x=48.7, y=55.8 },
  { id=264022, q=94222, t="J", rep=75, pouch=3486, reqId=5541, req="Iridescent Hammer", qty=1, npc="Cowardly Peon", zone="Ashenvale", map=1440, x=78.5, y=68.9 },
  { id=264023, q=94223, t="J", rep=75, pouch=3486, reqId=15869, req="Silver Skeleton Key", qty=1, npc="Battered Trunk", zone="Duskwood", map=1431, x=26.3, y=36.2 },
  { id=264024, q=94224, t="J", rep=75, pouch=3486, reqId=3491, req="Heavy Bronze Mace", qty=1, npc="Gorgrash", zone="Hillsbrad Foothills", map=1424, x=80, y=48.5 },
  { id=264025, q=94225, t="J", rep=75, pouch=3486, reqId=2865, req="Rough Bronze Leggings", qty=1, npc="Ziz Fizziks", zone="Stonetalon Mountains", map=1442, x=59, y=62.6 },
  { id=264026, q=94226, t="J", rep=75, pouch=3486, reqId=3485, req="Green Iron Gauntlets", qty=1, npc="\"Sea Wolf\" MacKinley", zone="Stranglethorn Vale", map=1434, x=27.8, y=77.1 },
  { id=264027, q=94227, t="J", rep=75, pouch=3486, reqId=3848, req="Big Bronze Knife", qty=1, npc="\"Plucky\" Johnson", zone="Thousand Needles", map=1441, x=79.6, y=75.6 },
  { id=264028, q=94228, t="J", rep=75, pouch=3486, reqId=3484, req="Green Iron Boots", qty=1, npc="Kixxle", zone="Wetlands", map=1437, x=50.2, y=37.7 },
  { id=264029, q=94229, t="J", rep=75, pouch=3486, reqId=5507, req="Ornate Spyglass", qty=1, npc="Alan Sneeks", zone="Alterac Mountains", map=1416, x=30.6, y=61 },
  { id=264030, q=94230, t="J", rep=75, pouch=3486, reqId=4384, req="Explosive Sheep", qty=1, npc="Alyce", zone="Arathi Highlands", map=1417, x=34, y=23.3 },
  { id=264031, q=94231, t="J", rep=75, pouch=3486, reqId=4383, req="Moonsight Rifle", qty=1, npc="Grembly", zone="Ashenvale", map=1440, x=82.1, y=51 },
  { id=264032, q=94232, t="J", rep=75, pouch=3486, reqId=4381, req="Minor Recombobulator", qty=1, npc="Kzixx", zone="Duskwood", map=1431, x=81.8, y=19.8 },
  { id=264033, q=94233, t="J", rep=75, pouch=3486, reqId=6712, req="Practice Lock", qty=1, npc="Gorgrash", zone="Hillsbrad Foothills", map=1424, x=80, y=48.5 },
  { id=264034, q=94234, t="J", rep=75, pouch=3486, reqId=4373, req="Shadow Goggles", qty=1, npc="Ziz Fizziks", zone="Stonetalon Mountains", map=1442, x=59, y=62.6 },
  { id=264035, q=94235, t="J", rep=75, pouch=3486, reqId=7506, req="Gnomish Universal Remote", qty=1, npc="Scooty", zone="Stranglethorn Vale", map=1434, x=27.6, y=77.5 },
  { id=264036, q=94236, t="J", rep=75, pouch=3486, reqId=4380, req="Big Bronze Bomb", qty=1, npc="Razzeric", zone="Thousand Needles", map=1441, x=80.3, y=76.1 },
  { id=264037, q=94237, t="J", rep=75, pouch=3486, reqId=8069, req="Crafted Solid Shot", qty=200, npc="Kixxle", zone="Wetlands", map=1437, x=50.2, y=37.7 },
  { id=264038, q=94238, t="J", rep=75, pouch=3486, reqId=18662, req="Heavy Leather Ball", qty=1, npc="Sos'mol", zone="Alterac Mountains", map=1416, x=38.4, y=61.1 },
  { id=264039, q=94239, t="J", rep=75, pouch=3486, reqId=5958, req="Fine Leather Pants", qty=1, npc="Alyce", zone="Arathi Highlands", map=1417, x=34, y=23.3 },
  { id=264040, q=94240, t="J", rep=75, pouch=3486, reqId=7349, req="Herbalist's Gloves", qty=1, npc="Murache", zone="Ashenvale", map=1440, x=64.8, y=80.2 },
  { id=264041, q=94241, t="J", rep=75, pouch=3486, reqId=2317, req="Dark Leather Tunic", qty=1, npc="Kzixx", zone="Duskwood", map=1431, x=81.8, y=19.8 },
  { id=264042, q=94242, t="J", rep=75, pouch=3486, reqId=7358, req="Pilferer's Gloves", qty=1, npc="Kris Legace", zone="Hillsbrad Foothills", map=1424, x=80.1, y=38.9 },
  { id=264043, q=94243, t="J", rep=75, pouch=3486, reqId=7371, req="Heavy Quiver", qty=1, npc="Ziz Fizziks", zone="Stonetalon Mountains", map=1442, x=59, y=62.6 },
  { id=264044, q=94244, t="J", rep=75, pouch=3486, reqId=4252, req="Dark Leather Shoulders", qty=1, npc="Narkk", zone="Stranglethorn Vale", map=1434, x=28.1, y=74.4 },
  { id=264045, q=94245, t="J", rep=75, pouch=3486, reqId=4254, req="Barbaric Gloves", qty=1, npc="Goblin Pit Boss", zone="Thousand Needles", map=1441, x=79.9, y=76.7 },
  { id=264046, q=94246, t="J", rep=75, pouch=3486, reqId=7284, req="Red Whelp Gloves", qty=1, npc="Kixxle", zone="Wetlands", map=1437, x=50.2, y=37.7 },
  { id=264047, q=94247, t="J", rep=75, pouch=3486, reqId=5766, req="Lesser Wizard's Robe", qty=1, npc="Alan Sneeks", zone="Alterac Mountains", map=1416, x=30.6, y=61 },
  { id=264048, q=94248, t="J", rep=75, pouch=3486, reqId=6263, req="Blue Overalls", qty=1, npc="Alyce", zone="Arathi Highlands", map=1417, x=34, y=23.3 },
  { id=264049, q=94249, t="J", rep=75, pouch=3486, reqId=7048, req="Azure Silk Hood", qty=1, npc="Cowardly Peon", zone="Ashenvale", map=1440, x=78.5, y=68.9 },
  { id=264050, q=94250, t="J", rep=75, pouch=3486, reqId=4245, req="Small Silk Pack", qty=1, npc="Kzixx", zone="Duskwood", map=1431, x=81.8, y=19.8 },
  { id=264051, q=94251, t="J", rep=75, pouch=3486, reqId=4317, req="Phoenix Pants", qty=1, npc="Bath'rah the Windwatcher", zone="Alterac Mountains", map=1416, x=80.5, y=66.9 },
  { id=264052, q=94252, t="J", rep=75, pouch=3486, reqId=4313, req="Red Woolen Boots", qty=1, npc="Ziz Fizziks", zone="Stonetalon Mountains", map=1442, x=59, y=62.6 },
  { id=264053, q=94253, t="J", rep=75, pouch=3486, reqId=10048, req="Colorful Kilt", qty=1, npc="Hekshi", zone="Stranglethorn Vale", map=1434, x=50.7, y=19.3 },
  { id=264054, q=94254, t="J", rep=75, pouch=3486, reqId=6264, req="Greater Adept's Robe", qty=1, npc="Magus Tirth", zone="Thousand Needles", map=1441, x=78.3, y=75.7 },
  { id=264055, q=94255, t="J", rep=75, pouch=3486, reqId=4321, req="Spider Silk Slippers", qty=1, npc="Kixxle", zone="Wetlands", map=1437, x=50.2, y=37.7 },
}

ns.Data.CraftsmanWritsById = {}
ns.Data.WritsByReqItem = {}
for _, w in ipairs(ns.Data.CraftsmanWrits) do
  ns.Data.CraftsmanWritsById[w.id] = w
  ns.Data.WritsByReqItem[w.reqId] = w
end

local WRIT_TIER_NAME = { J = "Journeyman", E = "Expert", A = "Artisan" }
function ns:GetWritTierName(code) return WRIT_TIER_NAME[code] or "Writ" end

function ns:IsWritDoneToday(w)
  if not w or not w.q then return false end
  if C_QuestLog and C_QuestLog.IsQuestFlaggedCompleted then
    local ok, done = pcall(C_QuestLog.IsQuestFlaggedCompleted, w.q)
    return ok and done == true
  elseif IsQuestFlaggedCompleted then
    local ok, done = pcall(IsQuestFlaggedCompleted, w.q)
    return ok and done == true
  end
  return false
end

function ns:GetWritRepGain(w)
  if not w then return 0 end
  local legacyOn = not (VendorLedgerDB and VendorLedgerDB.legacyRepBonus == false)
  return legacyOn and math.floor(w.rep * 1.1 + 0.5) or w.rep
end

-- Prices one writ: writ AH floor + qty x quest item AH floor - average coin pouch.
function ns:EvaluateCraftsmanWrit(w)
  if not w then return nil end
  local writFloor = ns:GetAHPrice(w.id)
  local itemFloor = ns:GetAHPrice(w.reqId)
  local itemTotal = itemFloor and (itemFloor * w.qty) or nil
  local gross = (writFloor and itemTotal) and (writFloor + itemTotal) or nil
  local net = gross and (gross - (w.pouch or 0)) or nil
  local repGain = ns:GetWritRepGain(w)
  return {
    writ = w,
    writFloor = writFloor,
    itemFloor = itemFloor,
    itemTotal = itemTotal,
    gross = gross,
    net = net,
    repGain = repGain,
    copperPerRep = (net and repGain > 0) and (net / repGain) or nil,
  }
end

local writScanCache, writScanAt = nil, 0
function ns:InvalidateWritCache() writScanCache, writScanAt = nil, 0 end

-- Ranks all 150 writs by net copper per rep (60s cache; only runs when the tab is opened).
function ns:ScanCraftsmanWrits(tierFilter)
  local now = GetTime and GetTime() or 0
  if not writScanCache or (now - writScanAt) >= 60 then
    local rows = {}
    for _, w in ipairs(ns.Data.CraftsmanWrits) do
      table.insert(rows, ns:EvaluateCraftsmanWrit(w))
    end
    table.sort(rows, function(a, b)
      local ca = a.copperPerRep or 999999999
      local cb = b.copperPerRep or 999999999
      if ca ~= cb then return ca < cb end
      return a.writ.req < b.writ.req
    end)
    writScanCache, writScanAt = rows, now
  end
  if not tierFilter or tierFilter == "ALL" then return writScanCache end
  local out = {}
  for _, r in ipairs(writScanCache) do
    if r.writ.t == tierFilter then table.insert(out, r) end
  end
  return out
end

function ns:SetWritWaypoint(w)
  if not w or not w.zone or not w.x or not w.y then
    ns:Print("No verified turn-in location for this writ yet. Open the quest log after using the writ.")
    return false
  end
  ns:SetWaypoint(w.zone, w.x, w.y, (w.npc or "Writ turn-in") .. " (" .. w.req .. ")", w.map)
  return true
end

-- Opens an Auctionator search for the writ AND its required quest item.
function ns:SearchWritInAH(ev)
  if not ev or not ev.writ then return false end
  local isAHOpen = (AuctionFrame and AuctionFrame:IsShown()) or (AuctionHouseFrame and AuctionHouseFrame:IsShown())
  if not isAHOpen then
    ns:Print("Open the |cfff3c95fAuction House|r first, then click |cff7fd693Buy AH|r to search the writ and its quest item.")
    return false
  end
  local api = Auctionator and Auctionator.API and Auctionator.API.v1
  if not api or type(api.MultiSearchAdvanced) ~= "function" then
    ns:Print("|cfff07a62Auctionator v1 search API not available.|r")
    return false
  end
  local w = ev.writ
  local terms = {
    {
      searchString = ("Craftsman's Writ: " .. w.req):gsub('[\"%;%^]', ""),
      isExact = true,
      categoryKey = "",
      maxPrice = ev.writFloor and math.max(100, math.floor(ev.writFloor * 1.25)) or nil
    },
    {
      searchString = w.req:gsub('[\"%;%^]', ""),
      isExact = true,
      categoryKey = "",
      maxPrice = ev.itemFloor and math.max(50, math.floor(ev.itemFloor * 1.2)) or nil
    }
  }
  local ok, err = pcall(api.MultiSearchAdvanced, ns.ADDON_NAME, terms)
  if ok then
    ns:Print("Searching AH for |cff0070ddCraftsman's Writ: " .. w.req .. "|r + |cff7fd693" .. w.qty .. "x " .. w.req .. "|r (+" .. ev.repGain .. " rep).")
    return true
  end
  ns:Print("|cfff07a62Auctionator search error:|r " .. tostring(err))
  return false
end
