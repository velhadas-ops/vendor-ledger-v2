import { X, Radio, RefreshCw, Terminal } from "lucide-react";
import { CopyButton } from "./CopyButton.tsx";

interface CompanionModalProps {
  open: boolean;
  onClose: () => void;
  runningLocally: boolean;
  companionOnline: boolean;
  localStatus: string;
  onCheckNow: () => void;
}

export function CompanionModal({
  open,
  onClose,
  runningLocally,
  companionOnline,
  localStatus,
  onCheckNow
}: CompanionModalProps) {
  if (!open) return null;
  const origin = typeof window !== "undefined" ? location.origin : "https://vendor-ledger-v2.vercel.app";
  const isDefaultAllowed = runningLocally || origin === "https://vendor-ledger-v2.vercel.app";
  const psCmd = isDefaultAllowed
    ? "npm run companion"
    : `$env:WOW_LEDGER_ORIGIN = "${origin}"; npm run companion`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="fv-panel w-full max-w-lg p-5 border-[rgba(243,201,95,0.3)]"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 pb-3 border-b border-[rgba(168,186,206,0.14)]">
          <div>
            <span className="text-[10px] font-bold tracking-[0.16em] uppercase text-[#c9a36b]">
              LOCAL AUCTIONATOR BRIDGE
            </span>
            <h2 className="font-ui text-xl font-bold text-[#ffdf8e] mt-0.5">
              Connect Your PvP Horde Scan
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-[#909aa8] hover:text-[#f1efe9] rounded cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="mt-4 space-y-4 text-[13px] text-[#c5cbd6]">
          <div className="flex items-center justify-between gap-3 p-3 rounded-[8px] bg-[#0c0f14] border border-[rgba(168,186,206,0.14)]">
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                  companionOnline ? "bg-[#8fd494] shadow-[0_0_8px_#8fd494]" : "bg-[#f07a62]"
                }`}
              />
              <div className="min-w-0">
                <div className="font-semibold text-[#f1efe9]">
                  {companionOnline ? "Companion Connected (127.0.0.1:4173)" : "Companion Offline"}
                </div>
                <div className="text-xs text-[#909aa8] truncate">{localStatus}</div>
              </div>
            </div>
            <button
              type="button"
              onClick={onCheckNow}
              className="fv-btn-ghost px-2.5 py-1.5 rounded-[7px] text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Check
            </button>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#909aa8] inline-flex items-center gap-1.5">
                <Terminal className="w-3.5 h-3.5 text-[#c9a36b]" />
                Run in PowerShell (from vendor-ledger-v2)
              </span>
              <CopyButton text={psCmd} label="Copy command" />
            </div>
            <pre className="p-3 rounded-[8px] bg-[#0c0f14] border border-[rgba(168,186,206,0.14)] text-xs text-[#ffdf8e] overflow-x-auto font-mono">
              {psCmd}
            </pre>
          </div>

          <ol className="list-decimal list-inside space-y-1.5 text-xs text-[#909aa8] leading-relaxed">
            <li>
              In WoW Forever on <strong className="text-[#f1efe9]">EU PvP Horde</strong>, open the AH and run Auctionator’s{" "}
              <strong className="text-[#f1efe9]">Full Scan</strong>.
            </li>
            <li>
              Type <code className="px-1 py-0.5 rounded bg-[#0c0f14] text-[#f3c95f]">/reload</code> or log out so WoW flushes{" "}
              <code className="text-[#c5cbd6]">Auctionator.lua</code> to disk.
            </li>
            <li>
              The companion pushes updates automatically via SSE — your SavedVariables file never leaves your PC.
            </li>
          </ol>

          <div className="flex items-center gap-2 text-[11px] text-[#667080] pt-2 border-t border-[rgba(168,186,206,0.11)]">
            <Radio className="w-3.5 h-3.5 text-[#c9a36b] shrink-0" />
            <span>Custom WoW install? Set WOW_FOREVER_ACCOUNT_DIR to your _forever_\WTF\Account folder first.</span>
          </div>
        </div>
      </div>
    </div>
  );
}
