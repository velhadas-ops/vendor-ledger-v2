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
 * Compact Umbral Stone & Bronze sub-header strip paired cleanly below the main
 * painted Hero Banner (no duplicate giant H1). Preserves all DeskHero props.
 */
export function DeskHero({
  title,
  description,
  actions,
  children
}: DeskHeroProps) {
  return (
    <section className="fv-panel relative overflow-hidden px-3.5 py-2.5">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#5fb9ee]/35 to-[#f3c95f]/35"
      />

      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-0 flex-1 flex items-center gap-2">
          <span
            aria-hidden="true"
            className="text-[#f3c95f] text-[10px] leading-none shrink-0 drop-shadow-[0_0_6px_rgba(243,201,95,0.5)]"
          >
            ◆
          </span>
          <h2 className="font-ui text-[13px] font-bold tracking-[0.01em] text-[#f3e9d7] leading-snug truncate">
            {title}
          </h2>
          {description && (
            <p className="hidden xl:block text-[11.5px] text-[#978a73] truncate leading-snug before:content-['·'] before:mr-2 before:text-[#6e6354]">
              {description}
            </p>
          )}
        </div>

        {actions && (
          <div className="flex flex-wrap items-center gap-2 shrink-0 max-w-full">
            {actions}
          </div>
        )}
      </div>

      {children && <div className="mt-2">{children}</div>}

      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-[#c9a36b]/25 via-[#5fb9ee]/18 to-transparent"
      />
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
 * Tactile bronze-framed KPI tile strip with subtle gradient depth.
 */
export function MetricStrip({ items, className = "" }: MetricStripProps) {
  if (!items.length) return null;
  return (
    <div className={`fv-metrics ${className}`.trim()}>
      {items.map((item, idx) => (
        <div key={`${item.label}-${idx}`} className="fv-metric">
          <span className="font-ui text-[11px] font-medium text-[#978a73]">{item.label}</span>
          <span className="text-xs font-semibold text-[#f3e9d7] tabular">
            {item.value}
          </span>
          {item.sub && (
            <span className="text-[11px] text-[#6e6354] tabular">{item.sub}</span>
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
 * Unified 32px segmented tab bar with warm stone/bronze frame and subtle teal/gold active highlight.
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
            {isActive && (
              <span
                aria-hidden="true"
                className="text-[8px] leading-none text-[#5fb9ee] drop-shadow-[0_0_6px_rgba(95,185,238,0.85)]"
              >
                ◆
              </span>
            )}
            <span>{tab.label}</span>
            {tab.count !== undefined && tab.count !== "" && (
              <span
                className={`text-[11px] tabular ${
                  isActive ? "text-[#ffdf8e]" : "text-[#6e6354]"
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
