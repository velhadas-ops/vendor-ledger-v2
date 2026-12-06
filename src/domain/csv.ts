export function buildCsv(headers: string[], rows: (string | number | null | undefined)[][]): string {
  const safe = (value: string | number | null | undefined) => {
    let text = String(value ?? "");
    if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return `"${text.replaceAll('"', '""')}"`;
  };
  return [headers.join(","), ...rows.map(row => row.map(safe).join(","))].join("\r\n");
}

export function downloadCsv(filename: string, headers: string[], rows: (string | number | null | undefined)[][]): void {
  const content = buildCsv(headers, rows);
  const url = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Generates an Auctionator Shopping List import string (^1^S<name>^...) or plain item search list.
 * Plain newline-separated exact search terms work universally with Auctionator's shopping tab import.
 */
export function buildAuctionatorSearchList(listName: string, itemNames: string[]): string {
  const unique = [...new Set(itemNames.map(n => n.trim()).filter(Boolean))];
  const escaped = unique.map(name => `"${name.replaceAll('"', "")}"`);
  return `${listName}^${escaped.join("^")}`;
}

export interface AuctionatorShoppingEntry {
  name: string;
  maxPriceCopper?: number | null;
  quantity?: number | null;
}

/**
 * Generates an Auctionator Shopping List import string with exact item matching,
 * optional max buyout price cap (in copper, converted to Auctionator's gold float),
 * and optional target quantity matching Auctionator.Search.ReconstituteAdvancedSearch.
 */
export function buildAuctionatorCappedShoppingList(
  listName: string,
  entries: AuctionatorShoppingEntry[]
): string {
  const seen = new Set<string>();
  const terms: string[] = [];
  for (const entry of entries) {
    const clean = entry.name.trim().replaceAll('"', "").replaceAll(";", "").replaceAll("^", "");
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    const maxGold =
      entry.maxPriceCopper != null && entry.maxPriceCopper > 0
        ? String(Number((entry.maxPriceCopper / 10000).toFixed(4)))
        : "";
    const qty =
      entry.quantity != null && entry.quantity > 0 ? String(Math.floor(entry.quantity)) : "";
    // Fields: query;cat;minIlvl;maxIlvl;minLvl;maxLvl;minCraft;maxCraft;minPrice;maxPrice;quality;tier;exp;qty
    terms.push(`"${clean}";;;;;;;;;${maxGold};;#;;${qty}`);
  }
  return `${listName}^${terms.join("^")}`;
}
