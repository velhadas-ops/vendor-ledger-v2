import type { ReactNode } from "react";

export interface DeskHeroProps {
  icon?: string;
  eyebrow?: string;
  eyebrowRight?: string;
  title: string;
  description?: string;
  accentRgba?: string;
  actions?: ReactNode;
  children?: ReactNode;
}

/**
 * Compact minimalist page header (~72–96px) used across Vendor Ledger desks.
 * Keeps all legacy DeskHero props backward-compatible while eliminating heavy
 * radial glows, 40px icon frames, and noisy uppercase eyebrows.
 */
export function DeskHero({
  title,
  description,
  actions,
  children
}: DeskHeroProps) {
  return (
    <section className="fv-panel px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-[18px] font-semibold tracking-[-0.02em] text-[#f1efe9] leading-snug truncate">
            {title}
          </h1>
          {description && (
            <p className="text-xs text-[#8c95a4] mt-0.5 truncate leading-snug">
              {description}
            </p>
          )}
        </div>

        {actions && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {actions}
          </div>
        )}
      </div>

      {children && <div className="mt-2.5">{children}</div>}
    </section>
  );
}

export interface MetricStripItem {
  label: string;
  value: ReactNode;
  sub?: string;
}

export interface MetricStripProps {
  items: MetricStripItem[];
  className?: string;
}

/**
 * Sleek 1-row inline hairline-divided metric strip replacing giant KPI card grids.
 */
export function MetricStrip({ items, className = "" }: MetricStripProps) {
  if (!items.length) return null;
  return (
    <div
      className={`fv-metrics pt-2.5 border-t border-[rgba(255,255,255,0.08)] ${className}`.trim()}
    >
      {items.map((item, idx) => (
        <div key={`${item.label}-${idx}`} className="fv-metric">
          <span className="text-[11px] text-[#8c95a4]">{item.label}</span>
          <span className="text-xs font-semibold text-[#f1efe9] tabular">
            {item.value}
          </span>
          {item.sub && (
            <span className="text-[11px] text-[#656e7d] tabular">{item.sub}</span>
          )}
        </div>
      ))}
    </div>
  );
}

export interface DeskTabItem {
  id: string;
  label: string;
  count?: number | string;
}

export interface DeskTabsProps {
  tabs: DeskTabItem[];
  active: string;
  onChange: (id: string) => void;
  className?: string;
}

/**
 * Unified 32px segmented tab bar with flat warm-gold active state.
 */
export function DeskTabs({
  tabs,
  active,
  onChange,
  className = ""
}: DeskTabsProps) {
  return (
    <div
      role="tablist"
      className={`fv-tabs h-8 max-w-full overflow-x-auto no-scrollbar ${className}`.trim()}
    >
      {tabs.map(tab => {
        const isActive = tab.id === active;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(tab.id)}
            className={`fv-tab ${isActive ? "fv-tab-active" : ""}`}
          >
            <span>{tab.label}</span>
            {tab.count !== undefined && tab.count !== "" && (
              <span
                className={`text-[11px] tabular ${
                  isActive ? "text-[#e5be67]" : "text-[#656e7d]"
                }`}
              >
                {typeof tab.count === "number"
                  ? tab.count.toLocaleString()
                  : tab.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
