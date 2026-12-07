import type { ReactNode } from "react";
import { WowIcon } from "./WowIcon.tsx";

interface DeskHeroProps {
  icon: string;
  eyebrow: string;
  eyebrowRight?: string;
  title: string;
  description: string;
  accentRgba?: string;
  actions?: ReactNode;
  children?: ReactNode;
}

/**
 * Unified hero panel used across every Vendor Ledger desk for consistent
 * visual hierarchy, iconography, spacing, ambient glow, and action alignment.
 */
export function DeskHero({
  icon,
  eyebrow,
  eyebrowRight,
  title,
  description,
  accentRgba = "rgba(243,201,95,0.12)",
  actions,
  children
}: DeskHeroProps) {
  return (
    <section
      className="fv-panel relative overflow-hidden p-4 sm:p-5"
      style={{
        backgroundImage: `radial-gradient(520px 200px at 96% 0%, ${accentRgba}, transparent 72%), linear-gradient(180deg, #161c25 0%, #11151c 140px)`
      }}
    >
      <div className="flex flex-wrap lg:flex-nowrap items-start justify-between gap-3.5">
        <div className="flex items-start gap-3 flex-1 min-w-[260px]">
          <WowIcon icon={icon} size={40} ring="gold" className="mt-0.5 rounded-[9px]! shrink-0" />
          <div className="min-w-0">
            <div className="text-[10px] font-bold tracking-[0.18em] uppercase text-[#c9a36b]">
              {eyebrow}
              {eyebrowRight && (
                <>
                  <span className="fv-sep" />
                  {eyebrowRight}
                </>
              )}
            </div>
            <h1 className="font-display text-[23px] sm:text-[26px] font-bold tracking-[-0.03em] text-[#f3f1eb] leading-tight mt-0.5">
              {title}
            </h1>
            <p className="text-[13px] text-[#909aa8] mt-1 max-w-2xl leading-snug">
              {description}
            </p>
          </div>
        </div>

        {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
      </div>

      {children}
    </section>
  );
}
