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
