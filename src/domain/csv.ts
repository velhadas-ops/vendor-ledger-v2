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
