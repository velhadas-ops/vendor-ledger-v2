import { moneyParts } from "../domain/money.ts";

interface MoneyProps {
  value: number | null | undefined;
  sign?: "+" | "−" | "";
  tone?: "default" | "positive" | "negative" | "gold" | "muted";
  size?: "xs" | "sm" | "md" | "lg";
  emptyText?: string;
}

function CoinSvg({ kind, size }: { kind: "gold" | "silver" | "copper"; size: number }) {
  const palette =
    kind === "gold"
      ? { hi: "#fff4b8", mid: "#f2bd24", lo: "#9b6b0e", rim: "#4d3104", edge: "#ffe89a" }
      : kind === "silver"
        ? { hi: "#f5f8fc", mid: "#c9d0d8", lo: "#6d7885", rim: "#323840", edge: "#e6ecf3" }
        : { hi: "#ffc89e", mid: "#dd8f5a", lo: "#8c4920", rim: "#421d08", edge: "#f5b384" };
  const gid = `c-${kind}`;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 14 14"
      aria-hidden="true"
      className="inline-block shrink-0 align-[-2px] ml-[2px] drop-shadow-[0_1px_1px_rgba(0,0,0,0.65)]"
    >
      <defs>
        <radialGradient id={gid} cx="35%" cy="30%" r="70%">
          <stop offset="0%" stopColor={palette.hi} />
          <stop offset="55%" stopColor={palette.mid} />
          <stop offset="100%" stopColor={palette.lo} />
        </radialGradient>
      </defs>
      <ellipse cx="7" cy="7.6" rx="5.6" ry="5.1" fill={palette.rim} opacity="0.88" />
      <ellipse cx="7" cy="6.7" rx="5.3" ry="4.8" fill={`url(#${gid})`} stroke={palette.rim} strokeWidth="0.7" />
      <ellipse cx="7" cy="6.7" rx="3.9" ry="3.5" fill="none" stroke={palette.edge} strokeWidth="0.45" opacity="0.4" />
      <ellipse cx="5.6" cy="5.2" rx="1.9" ry="1.15" fill="#fff" opacity="0.38" transform="rotate(-20 5.6 5.2)" />
    </svg>
  );
}

export function Money({
  value,
  sign = "",
  tone = "default",
  size = "md",
  emptyText = "—"
}: MoneyProps) {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return <span className="text-[#6e6354]">{emptyText}</span>;
  }
  const allParts = moneyParts(Math.abs(value));
  const parts = allParts.filter(p => p.amount > 0);
  if (!parts.length) parts.push(allParts[allParts.length - 1]);

  const primaryClass =
    tone === "positive"
      ? "text-[#7fd693] font-bold"
      : tone === "negative"
        ? "text-[#e06253] font-bold"
        : tone === "gold"
          ? "text-[#ffdf8e] font-bold"
          : tone === "muted"
            ? "text-[#cdbfa7] font-medium"
            : "text-[#f3e9d7] font-semibold";

  const secondaryClass =
    tone === "positive"
      ? "text-[#8fc79c] font-medium"
      : tone === "negative"
        ? "text-[#d98a7a] font-medium"
        : "text-[#cdbfa7] font-medium";

  const textSize =
    size === "lg"
      ? "text-[16px]"
      : size === "md"
        ? "text-[13.5px]"
        : size === "xs"
          ? "text-[11px]"
          : "text-[12px]";
  const coinSize = size === "lg" ? 14 : size === "md" ? 13 : size === "xs" ? 10 : 11;
  const gapClass = size === "xs" ? "gap-1" : "gap-1.5";

  const ariaLabel = `${sign === "−" ? "minus " : sign === "+" ? "plus " : ""}${parts
    .map(p => `${p.amount} ${p.kind}`)
    .join(" ")}`;

  return (
    <span
      role="img"
      aria-label={ariaLabel}
      className={`inline-flex items-baseline ${gapClass} whitespace-nowrap tabular ${textSize}`}
    >
      {sign && (
        <span aria-hidden="true" className={primaryClass}>
          {sign}
        </span>
      )}
      {parts.map((part, idx) => (
        <span
          key={part.kind}
          aria-hidden="true"
          className={`inline-flex items-baseline ${idx === 0 ? primaryClass : secondaryClass}`}
        >
          <span>{part.display}</span>
          <CoinSvg kind={part.kind} size={coinSize} />
        </span>
      ))}
    </span>
  );
}
