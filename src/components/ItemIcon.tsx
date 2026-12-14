import { useState } from "react";

interface ItemIconProps {
  icon?: string | null;
  quality?: number | null;
  category?: string;
  size?: "sm" | "md" | "lg";
  badge?: number | string | null;
}

const RARITY_BORDER: Record<number, string> = {
  0: "#9d9d9d",
  1: "#8f7f67",
  2: "#1eff00",
  3: "#2a86ee",
  4: "#b54bf7",
  5: "#ff8000",
  6: "#e6cc80",
  7: "#00ccff"
};

const RARITY_AURA: Record<number, string> = {
  2: "0 0 0 1px #060504, 0 0 10px -2px rgba(30,255,0,0.34), inset 0 0 0 1px rgba(30,255,0,0.22)",
  3: "0 0 0 1px #060504, 0 0 10px -2px rgba(42,134,238,0.40), inset 0 0 0 1px rgba(42,134,238,0.25)",
  4: "0 0 0 1px #060504, 0 0 12px -2px rgba(181,75,247,0.46), inset 0 0 0 1px rgba(181,75,247,0.28)",
  5: "0 0 0 1px #060504, 0 0 14px -1px rgba(255,128,0,0.52), inset 0 0 0 1px rgba(255,128,0,0.32)",
  6: "0 0 0 1px #060504, 0 0 10px -2px rgba(230,204,128,0.36), inset 0 0 0 1px rgba(230,204,128,0.24)",
  7: "0 0 0 1px #060504, 0 0 10px -2px rgba(0,204,255,0.36), inset 0 0 0 1px rgba(0,204,255,0.24)"
};

export function rarityTextClass(quality?: number | null): string {
  if (quality == null || !Number.isInteger(quality) || quality < 0 || quality > 7) {
    return "text-[#f3e9d7]";
  }
  return `rarity-${quality}`;
}

export function ItemIcon({ icon, quality = 1, category, size = "md", badge }: ItemIconProps) {
  const [stage, setStage] = useState<0 | 1 | 2>(0);
  const validName = icon && /^[a-z0-9_]+$/i.test(icon) ? icon.toLowerCase() : null;
  const dims =
    size === "lg" ? "w-12 h-12 rounded-[7px]" : size === "sm" ? "w-[26px] h-[26px] rounded-[5px]" : "w-10 h-10 rounded-[6px]";

  const q = quality == null ? 1 : Number(quality);
  const borderColor = RARITY_BORDER[q] || "#8f7f67";
  const boxShadow =
    RARITY_AURA[q] || "0 0 0 1px #060504, inset 0 1px 0 rgba(255,255,255,0.12)";
  const fallbackGlyph =
    category === "recipes" ? "✧" : category === "manuals" ? "≡" : category === "potions" ? "◈" : "✦";

  const src =
    stage === 0 && validName
      ? `https://wow.zamimg.com/images/wow/icons/large/${validName}.jpg`
      : stage === 1 && validName
        ? `https://render-eu.worldofwarcraft.com/icons/56/${validName}.jpg`
        : null;

  return (
    <span
      aria-hidden="true"
      className={`relative inline-grid place-items-center shrink-0 overflow-hidden bg-[#14100d] text-[#c9a36b] select-none ${dims}`}
      style={{
        border: `1px solid ${borderColor}`,
        boxShadow
      }}
    >
      {src ? (
        <img
          src={src}
          alt=""
          loading="lazy"
          className="w-full h-full object-cover block"
          onError={() => setStage(prev => (prev < 2 ? ((prev + 1) as 1 | 2) : 2))}
        />
      ) : (
        <span className={size === "sm" ? "text-xs" : "text-base"}>{fallbackGlyph}</span>
      )}
      {badge != null && Number(badge) > 1 && (
        <span className="absolute right-0.5 bottom-0.5 px-1 py-0 text-[10px] font-bold leading-[13px] rounded bg-black/85 text-[#f3e9d7] border border-[rgba(214,177,120,0.3)]">
          {badge}
        </span>
      )}
    </span>
  );
}
