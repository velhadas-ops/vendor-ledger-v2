import { useState } from "react";
import { Check, Copy } from "lucide-react";

interface CopyButtonProps {
  text: string;
  label: string;
  title?: string;
  size?: "xs" | "sm";
  className?: string;
}

export function CopyButton({ text, label, title, size = "xs", className = "" }: CopyButtonProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked
    }
  };

  const pad =
    size === "sm"
      ? "h-8 px-3 rounded-[8px] text-xs font-semibold gap-1.5"
      : "h-[24px] px-2 rounded-[6px] text-[11px] font-medium gap-1";

  return (
    <button
      type="button"
      onClick={handleCopy}
      title={title || text}
      className={`inline-flex items-center whitespace-nowrap transition-colors cursor-pointer ${pad} ${
        copied
          ? "bg-[#8fd494]/18 text-[#8fd494] border border-[#8fd494]/40"
          : "bg-[#171c24] text-[#c5cbd6] border border-[rgba(168,186,206,0.22)] hover:border-[#f3c95f]/50 hover:text-[#ffdf8e]"
      } ${className}`}
    >
      {copied ? <Check className="w-3 h-3 shrink-0" /> : <Copy className="w-3 h-3 shrink-0" />}
      <span>{copied ? "Copied" : label}</span>
    </button>
  );
}
