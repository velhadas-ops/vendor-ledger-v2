import { useEffect, useRef, useState } from "react";
import {
  fetchItemTooltip,
  getCachedTooltip,
  type ForeverTooltipContext,
  type ParsedItemTooltip,
  type TooltipLine
} from "../domain/itemTooltip.ts";
import type { HouseKey } from "../domain/types.ts";
import { Money } from "./Money.tsx";
import { rarityTextClass } from "./ItemIcon.tsx";

interface ItemTooltipLayerProps extends ForeverTooltipContext {
  houseFloors?: Map<number, Partial<Record<HouseKey, number>>>;
}

interface HoverState {
  id: number;
  name?: string;
  quality?: number;
  icon?: string;
  x: number;
  y: number;
  tooltip: ParsedItemTooltip | null;
  loading: boolean;
}

function renderLine(line: TooltipLine, idx: number) {
  if (line.tone === "divider") {
    return <div key={idx} className="my-1.5 border-t border-[rgba(168,186,206,0.16)]" />;
  }
  if (line.tone === "title") {
    return (
      <div
        key={idx}
        className={`font-ui text-[13.5px] font-bold leading-snug ${rarityTextClass(line.quality)}`}
      >
        {line.text}
      </div>
    );
  }
  if (line.tone === "split") {
    return (
      <div key={idx} className="flex items-center justify-between gap-4 text-[11.5px] text-[#e6e4de]">
        <span>{line.text}</span>
        {line.rightText && <span className="text-[#ffd100] font-medium">{line.rightText}</span>}
      </div>
    );
  }
  if (line.tone === "sellprice" && line.copperValue !== undefined) {
    return (
      <div key={idx} className="flex items-center gap-2 text-[11.5px] text-[#c5cbd6] pt-0.5">
        <span>{line.text}:</span>
        <Money value={line.copperValue} size="sm" />
      </div>
    );
  }
  if (line.tone === "green") {
    return (
      <div key={idx} className="text-[11.5px] leading-snug text-[#4be264]">
        {line.text}
      </div>
    );
  }
  if (line.tone === "gold") {
    return (
      <div key={idx} className="text-[11.5px] leading-snug text-[#ffd100]">
        {line.text}
      </div>
    );
  }
  if (line.tone === "amber") {
    return (
      <div key={idx} className="text-[11.5px] leading-snug text-[#f3c95f]">
        {line.text}
      </div>
    );
  }
  if (line.tone === "muted") {
    return (
      <div key={idx} className="text-[11px] leading-snug text-[#8c95a4]">
        {line.text}
      </div>
    );
  }
  return (
    <div key={idx} className="text-[11.5px] leading-snug text-[#eceae4]">
      {line.text}
    </div>
  );
}

export function ItemTooltipLayer(ctx: ItemTooltipLayerProps) {
  const [hover, setHover] = useState<HoverState | null>(null);
  const ctxRef = useRef(ctx);
  ctxRef.current = ctx;

  const activeTargetRef = useRef<HTMLElement | null>(null);
  const timerRef = useRef<number | null>(null);
  const reqIdRef = useRef(0);
  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const clearTimer = () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };

    const hide = () => {
      clearTimer();
      activeTargetRef.current = null;
      reqIdRef.current++;
      setHover(null);
    };

    const findItemEl = (target: EventTarget | null): HTMLElement | null => {
      if (!(target instanceof Element)) return null;
      return target.closest<HTMLElement>("[data-item-id]");
    };

    const showForElement = (el: HTMLElement, x: number, y: number) => {
      const id = Number(el.dataset.itemId);
      if (!Number.isSafeInteger(id) || id <= 0) return;
      const meta = {
        name: el.dataset.itemName || undefined,
        quality: el.dataset.itemQuality ? Number(el.dataset.itemQuality) : undefined,
        icon: el.dataset.itemIcon || undefined
      };
      const cached = getCachedTooltip(id);
      if (cached) {
        setHover({ id, ...meta, x, y, tooltip: cached, loading: false });
        return;
      }

      const myReq = ++reqIdRef.current;
      setHover({ id, ...meta, x, y, tooltip: null, loading: true });

      void fetchItemTooltip(id, meta, ctxRef.current).then(parsed => {
        if (reqIdRef.current !== myReq) return;
        setHover(cur => (cur && cur.id === id ? { ...cur, tooltip: parsed, loading: false } : cur));
      });
    };

    const onPointerOver = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const el = findItemEl(e.target);
      if (!el) return;
      if (activeTargetRef.current === el) return;
      activeTargetRef.current = el;
      clearTimer();
      const id = Number(el.dataset.itemId);
      const cached = getCachedTooltip(id);
      if (cached) {
        showForElement(el, e.clientX, e.clientY);
      } else {
        const cx = e.clientX;
        const cy = e.clientY;
        timerRef.current = window.setTimeout(() => {
          if (activeTargetRef.current === el) {
            showForElement(el, cx, cy);
          }
        }, 120);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!activeTargetRef.current) return;
      const el = findItemEl(e.target);
      if (!el) {
        hide();
        return;
      }
      setHover(cur => (cur ? { ...cur, x: e.clientX, y: e.clientY } : cur));
    };

    const onPointerOut = (e: PointerEvent) => {
      if (!activeTargetRef.current) return;
      const next = findItemEl(e.relatedTarget);
      if (next !== activeTargetRef.current) {
        hide();
      }
    };

    const onScrollOrDown = () => {
      if (activeTargetRef.current) hide();
    };

    document.addEventListener("pointerover", onPointerOver);
    document.addEventListener("pointermove", onPointerMove);
    document.addEventListener("pointerout", onPointerOut);
    document.addEventListener("pointerdown", onScrollOrDown);
    window.addEventListener("scroll", onScrollOrDown, true);

    return () => {
      clearTimer();
      document.removeEventListener("pointerover", onPointerOver);
      document.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerout", onPointerOut);
      document.removeEventListener("pointerdown", onScrollOrDown);
      window.removeEventListener("scroll", onScrollOrDown, true);
    };
  }, []);

  if (!hover) return null;

  const vw = typeof window !== "undefined" ? window.innerWidth : 1440;
  const vh = typeof window !== "undefined" ? window.innerHeight : 900;
  const cardW = cardRef.current?.offsetWidth || 310;
  const cardH = cardRef.current?.offsetHeight || 160;
  const offset = 16;

  let left = hover.x + offset;
  if (left + cardW > vw - 12) {
    left = Math.max(12, hover.x - cardW - offset);
  }
  let top = hover.y + offset;
  if (top + cardH > vh - 12) {
    top = Math.max(12, hover.y - cardH - offset);
  }

  const icon = hover.tooltip?.icon || hover.icon || "";
  const iconUrl = icon
    ? `https://wow.zamimg.com/images/wow/icons/medium/${icon.toLowerCase()}.jpg`
    : "";
  const liveFloors = ctx.houseFloors?.get(hover.id);
  const hordeLive = liveFloors?.horde ?? null;
  const bwLive = liveFloors?.neutral ?? null;

  return (
    <div
      ref={cardRef}
      role="tooltip"
      style={{ transform: `translate3d(${Math.round(left)}px, ${Math.round(top)}px, 0)` }}
      className="fixed top-0 left-0 z-[100] pointer-events-none max-w-[335px] min-w-[235px] rounded-[9px] bg-[#0a0f18]/[0.97] border border-[rgba(210,173,104,0.42)] shadow-[0_18px_46px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.08)] p-3 backdrop-blur-md"
    >
      <div className="flex items-start gap-2.5">
        {iconUrl && (
          <img
            src={iconUrl}
            alt=""
            className="w-8 h-8 rounded-[5px] border border-[rgba(210,173,104,0.45)] shrink-0 mt-0.5 object-cover"
          />
        )}
        <div className="min-w-0 flex-1 space-y-0.5">
          {hover.loading && !hover.tooltip ? (
            <>
              <div className={`font-ui text-[13px] font-bold ${rarityTextClass(hover.quality)}`}>
                {hover.name || `Item #${hover.id}`}
              </div>
              <div className="text-[11px] text-[#8c95a4]">Loading WoW tooltip…</div>
            </>
          ) : hover.tooltip ? (
            hover.tooltip.lines.map((line, i) => renderLine(line, i))
          ) : null}
        </div>
      </div>

      {/* Live EU PvP Horde & Blackwater (BW) Price Footer on EVERY item tooltip */}
      <div className="mt-2.5 pt-2 border-t border-[rgba(168,186,206,0.15)] grid grid-cols-2 gap-1.5 text-[11px]">
        <div className="flex items-center justify-between gap-1.5 px-2 py-1 rounded-[5px] bg-[#0c1017] border border-[rgba(168,186,206,0.12)] border-l-2 border-l-[#b85249]/75">
          <span className="font-bold text-[#b88985] uppercase text-[9.5px] tracking-wider">H</span>
          {hordeLive !== null ? (
            <Money value={hordeLive} size="xs" tone="gold" />
          ) : (
            <span className="text-[#667080]">—</span>
          )}
        </div>
        <div
          className={`flex items-center justify-between gap-1.5 px-2 py-1 rounded-[5px] bg-[#0c1017] border border-[rgba(168,186,206,0.12)] border-l-2 ${
            hordeLive !== null && bwLive !== null && bwLive < hordeLive
              ? "border-l-[#7cc984]/80"
              : "border-l-[#c59a4f]/65"
          }`}
        >
          <span
            className={`font-bold uppercase text-[9.5px] tracking-wider ${
              hordeLive !== null && bwLive !== null && bwLive < hordeLive
                ? "text-[#8fd494]"
                : "text-[#a89572]"
            }`}
          >
            BW
          </span>
          {bwLive !== null ? (
            <Money
              value={bwLive}
              size="xs"
              tone={hordeLive !== null && bwLive < hordeLive ? "positive" : "muted"}
            />
          ) : (
            <span className="text-[#667080]">—</span>
          )}
        </div>
      </div>
    </div>
  );
}
