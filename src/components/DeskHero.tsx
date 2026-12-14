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
 * Sleek bottom-attached bronze trim strip seamlessly docked directly below the Painted Hero Banner.
 * Eliminates duplicate desk title/subtitle boxes while preserving full DeskHero prop compatibility.
 */
export function DeskHero({
  title,
  actions,
  children
}: DeskHeroProps) {
  const hasChildren =
    children !== undefined && children !== null && children !== false;

  if (!actions && !hasChildren) return null;

  const tabsFirst = title === "Crafting" && Boolean(actions) && hasChildren;

  return (
    <section className="fv-desk-trim -mx-4 sm:-mx-6 px-4 sm:px-6 py-2.5 mb-3">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        {tabsFirst ? (
          <>
            <div className="flex flex-wrap items-center gap-2 shrink-0 max-w-full">
              {actions}
            </div>
            <div className="min-w-[min(100%,340px)] flex-1 flex flex-wrap justify-start xl:justify-end [&>.fv-metrics]:justify-start xl:[&>.fv-metrics]:justify-end [&>*:first-child]:mt-0 [&>*:first-child]:pt-0 [&>*:first-child]:border-t-0">
              {children}
            </div>
          </>
        ) : (
          <>
            {hasChildren && (
              <div className="min-w-[min(100%,340px)] flex-1 [&>*:first-child]:mt-0 [&>*:first-child]:pt-0 [&>*:first-child]:border-t-0">
                {children}
              </div>
            )}

            {actions && (
              <div className="flex flex-wrap items-center gap-2 shrink-0 max-w-full">
                {actions}
              </div>
            )}
          </>
        )}
      </div>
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
 * Borderless warm-surface KPI chip strip.
 */
export function MetricStrip({ items, className = "" }: MetricStripProps) {
  if (!items.length) return null;
  return (
    <div className={`fv-metrics ${className}`.trim()}>
      {items.map((item, idx) => (
        <div
          key={`${item.label}-${idx}`}
          className="fv-metric bg-[#1b1612]/75 border border-transparent"
        >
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
 * Unified 32px segmented tab bar with Umbral blue-teal active pill and gold ◆ diamond marker.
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
                className="text-[8px] leading-none text-[#f3c95f] drop-shadow-[0_0_6px_rgba(243,201,95,0.85)]"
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
