import { Fragment, useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  ExternalLink,
  KeyRound,
  Loader2,
  Send,
  Settings2,
  Sparkles,
  Trash2,
  Wrench,
  X
} from "lucide-react";
import {
  COPILOT_MODELS,
  GEMINI_KEY_STORAGE,
  GEMINI_MODEL_STORAGE,
  checkProxyStatus,
  runCopilotTurn,
  runLocalCopilotTurn,
  type CopilotAction,
  type CopilotContext,
  type CopilotMessage,
  type CopilotModelId,
  type ProxyStatus
} from "../domain/aiCopilot.ts";

interface AiCopilotDrawerProps {
  open: boolean;
  onClose: () => void;
  ctx: CopilotContext;
}

const QUICK_PROMPTS = [
  "Price of Dream Dust & Illusion Dust",
  "DE material prices",
  "Best fast flips right now",
  "Top Craft -> DE with Salvager",
  "Best Tailoring crafts under 3g",
  "Top Blackwater -> Horde arb"
] as const;

const VALID_MODEL_IDS = new Set<string>(COPILOT_MODELS.map(m => m.id));

function readStoredString(key: string): string {
  try {
    return typeof localStorage !== "undefined" ? localStorage.getItem(key) ?? "" : "";
  } catch {
    return "";
  }
}

function writeStoredString(key: string, value: string | null) {
  try {
    if (typeof localStorage === "undefined") return;
    if (value === null || value === "") {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, value);
    }
  } catch {
    // ignore storage quota/privacy errors
  }
}

function resolveInitialModel(): CopilotModelId {
  const stored = readStoredString(GEMINI_MODEL_STORAGE).trim();
  return VALID_MODEL_IDS.has(stored) ? (stored as CopilotModelId) : COPILOT_MODELS[0].id;
}

function renderInlineMarkdown(line: string) {
  const tokens = line.split(/(`[^`]+`|\*\*[^*]+\*\*)/g);
  return tokens.map((token, idx) => {
    if (token.startsWith("**") && token.endsWith("**") && token.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-[#ffdf8e]">
          {token.slice(2, -2)}
        </strong>
      );
    }
    if (token.startsWith("`") && token.endsWith("`") && token.length > 2) {
      return (
        <code
          key={idx}
          className="px-1 py-[1px] rounded bg-[#0d0b09] border border-[rgba(214,177,120,0.2)] font-mono-num text-[11.5px] text-[#8fd9ff]"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    return <Fragment key={idx}>{token}</Fragment>;
  });
}

function MarkdownMessage({ text }: { text: string }) {
  const lines = text.split(/\r?\n/);
  const blocks: Array<
    | { kind: "ul"; items: string[] }
    | { kind: "ol"; items: string[] }
    | { kind: "p"; lines: string[] }
  > = [];

  for (const raw of lines) {
    const trimmed = raw.trim();
    if (!trimmed) {
      blocks.push({ kind: "p", lines: [] });
      continue;
    }

    const bulletMatch = raw.match(/^\s*[-*]\s+(.+)$/);
    if (bulletMatch) {
      const prev = blocks[blocks.length - 1];
      if (prev && prev.kind === "ul") {
        prev.items.push(bulletMatch[1]);
      } else {
        blocks.push({ kind: "ul", items: [bulletMatch[1]] });
      }
      continue;
    }

    const numMatch = raw.match(/^\s*\d+\.\s+(.+)$/);
    if (numMatch) {
      const prev = blocks[blocks.length - 1];
      if (prev && prev.kind === "ol") {
        prev.items.push(numMatch[1]);
      } else {
        blocks.push({ kind: "ol", items: [numMatch[1]] });
      }
      continue;
    }

    const prev = blocks[blocks.length - 1];
    if (prev && prev.kind === "p" && prev.lines.length > 0) {
      prev.lines.push(trimmed);
    } else {
      blocks.push({ kind: "p", lines: [trimmed] });
    }
  }

  return (
    <div className="space-y-2 text-[12.5px] leading-relaxed text-[#f3e9d7]">
      {blocks.map((block, bIdx) => {
        if (block.kind === "ul") {
          return (
            <ul key={bIdx} className="space-y-1 pl-4 list-disc marker:text-[#5fb9ee]">
              {block.items.map((item, i) => (
                <li key={i} className="pl-0.5">
                  {renderInlineMarkdown(item)}
                </li>
              ))}
            </ul>
          );
        }
        if (block.kind === "ol") {
          return (
            <ol key={bIdx} className="space-y-1 pl-4 list-decimal marker:text-[#c9a36b]">
              {block.items.map((item, i) => (
                <li key={i} className="pl-0.5">
                  {renderInlineMarkdown(item)}
                </li>
              ))}
            </ol>
          );
        }
        if (block.lines.length === 0) return null;
        return (
          <p key={bIdx} className="space-y-1">
            {block.lines.map((line, i) => (
              <Fragment key={i}>
                {i > 0 && <br />}
                {renderInlineMarkdown(line)}
              </Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}

export function AiCopilotDrawer({ open, onClose, ctx }: AiCopilotDrawerProps) {
  const [messages, setMessages] = useState<CopilotMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);

  const [proxyStatus, setProxyStatus] = useState<ProxyStatus | null>(null);
  const [probingProxy, setProbingProxy] = useState(false);
  const probedOnceRef = useRef(false);

  const [savedKey, setSavedKey] = useState<string>(() => readStoredString(GEMINI_KEY_STORAGE).trim());
  const [keyDraft, setKeyDraft] = useState<string>(() => readStoredString(GEMINI_KEY_STORAGE).trim());
  const [model, setModel] = useState<CopilotModelId>(resolveInitialModel);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [keyFeedback, setKeyFeedback] = useState<string | null>(null);

  const inputRef = useRef<HTMLTextAreaElement>(null);
  const scrollEndRef = useRef<HTMLDivElement>(null);

  // Probe /api/gemini once on first drawer open
  useEffect(() => {
    if (!open || probedOnceRef.current) return;
    let active = true;
    setProbingProxy(true);
    void checkProxyStatus()
      .then(status => {
        if (!active) return;
        probedOnceRef.current = true;
        setProxyStatus(status);
        setProbingProxy(false);
        if (
          status.defaultModel &&
          VALID_MODEL_IDS.has(status.defaultModel) &&
          !readStoredString(GEMINI_MODEL_STORAGE)
        ) {
          setModel(status.defaultModel as CopilotModelId);
        }
      })
      .catch(() => {
        if (!active) return;
        setProbingProxy(false);
      });
    return () => {
      active = false;
      setProbingProxy(false);
    };
  }, [open]);

  // Escape key closes drawer
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  // Focus textarea when opened
  useEffect(() => {
    if (!open) return;
    const id = setTimeout(() => {
      inputRef.current?.focus();
    }, 60);
    return () => clearTimeout(id);
  }, [open]);

  // Scroll to newest message
  useEffect(() => {
    if (!open) return;
    scrollEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [open, messages, loading]);

  const handleSaveKey = useCallback(() => {
    const trimmed = keyDraft.trim();
    writeStoredString(GEMINI_KEY_STORAGE, trimmed || null);
    setSavedKey(trimmed);
    setKeyDraft(trimmed);
    setKeyFeedback(trimmed ? "Saved locally" : "Cleared");
    setTimeout(() => setKeyFeedback(null), 2000);
  }, [keyDraft]);

  const handleClearKey = useCallback(() => {
    writeStoredString(GEMINI_KEY_STORAGE, null);
    setSavedKey("");
    setKeyDraft("");
    setKeyFeedback("Cleared");
    setTimeout(() => setKeyFeedback(null), 2000);
  }, []);

  const handleModelChange = useCallback((nextModel: string) => {
    if (!VALID_MODEL_IDS.has(nextModel)) return;
    const typed = nextModel as CopilotModelId;
    setModel(typed);
    writeStoredString(GEMINI_MODEL_STORAGE, typed);
  }, []);

  const executeNavigationAction = useCallback(
    (action: CopilotAction) => {
      if (action.view === "lookup" && action.lookupQuery) {
        ctx.actions.openLookup(action.lookupQuery);
      } else {
        if (
          action.view === "crafting" &&
          (action.craftingMode || action.craftingCategory || action.craftingSlot)
        ) {
          ctx.actions.setCraftingFilters({
            mode: action.craftingMode,
            category: action.craftingCategory,
            slot: action.craftingSlot
          });
        }
        if (action.view === "events" && action.eventsTab) {
          ctx.actions.setEventsTab(action.eventsTab);
        }
        ctx.actions.navigateView(action.view);
      }
      if (typeof window !== "undefined" && window.innerWidth < 640) {
        onClose();
      }
    },
    [ctx.actions, onClose]
  );

  const sendPrompt = useCallback(
    async (rawText: string) => {
      const trimmed = rawText.trim();
      if (!trimmed || loading) return;

      const userMsg: CopilotMessage = {
        id: `u-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        role: "user",
        text: trimmed
      };

      const historySnapshot = messages;
      setMessages(prev => [...prev, userMsg]);
      setInput("");
      setLoading(true);

      try {
        const useProxy = Boolean(proxyStatus?.available && proxyStatus?.configured);
        const result =
          savedKey || useProxy
            ? await runCopilotTurn({
                history: historySnapshot,
                userText: trimmed,
                ctx,
                model,
                apiKey: savedKey || undefined,
                useProxy
              })
            : runLocalCopilotTurn(trimmed, ctx);
        const assistantMsg: CopilotMessage = {
          id: `a-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          role: "assistant",
          text: result.text,
          toolsUsed: result.toolsUsed,
          actions: result.actions
        };
        setMessages(prev => [...prev, assistantMsg]);
      } catch (err) {
        const msgText = err instanceof Error ? err.message : "Failed to contact Gemini Copilot.";
        const errMsg: CopilotMessage = {
          id: `e-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          role: "assistant",
          text: msgText,
          error: true
        };
        setMessages(prev => [...prev, errMsg]);
      } finally {
        setLoading(false);
      }
    },
    [loading, messages, proxyStatus, ctx, model, savedKey]
  );

  const handleTextareaKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void sendPrompt(input);
    }
  };

  if (!open) return null;

  const hasBrowserKey = savedKey.length > 0;
  const hasProxy = Boolean(proxyStatus?.available && proxyStatus?.configured);

  const badgeInfo = hasBrowserKey
    ? {
        label: "Browser API Key",
        cls: "bg-[#5fb9ee]/14 border-[#5fb9ee]/42 text-[#9ad9ff]",
        dot: "bg-[#5fb9ee]"
      }
    : hasProxy
      ? {
          label: "Gemini AI Live",
          cls: "bg-[#7fd693]/12 border-[#7fd693]/38 text-[#8fe2a3]",
          dot: "bg-[#7fd693]"
        }
      : probingProxy
        ? {
            label: "Checking…",
            cls: "bg-[#5fb9ee]/14 border-[#5fb9ee]/42 text-[#9ad9ff]",
            dot: "bg-[#5fb9ee]"
          }
        : proxyStatus?.status === "error"
          ? {
              label: "Local Mode (Proxy Error)",
              cls: "bg-[#e8a855]/12 border-[#e8a855]/42 text-[#f3c95f]",
              dot: "bg-[#e8a855]"
            }
          : proxyStatus?.status === "unconfigured"
            ? {
                label: "Local Mode (Proxy Unconfigured)",
                cls: "bg-[#7fd693]/12 border-[#7fd693]/38 text-[#8fe2a3]",
                dot: "bg-[#7fd693]"
              }
            : {
                label: "Built-in Local Mode",
                cls: "bg-[#7fd693]/12 border-[#7fd693]/38 text-[#8fe2a3]",
                dot: "bg-[#7fd693]"
              };

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 z-40 bg-black/60 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Right Slide-Over Drawer */}
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Market Copilot"
        className="fixed inset-y-0 right-0 z-50 w-full sm:w-[430px] flex flex-col bg-[#100d0b] border-l border-[rgba(214,177,120,0.22)] shadow-[-24px_0_56px_rgba(0,0,0,0.92),0_0_28px_-12px_rgba(95,185,238,0.22)]"
      >
        {/* Header */}
        <div className="shrink-0 px-4 py-3 border-b border-[rgba(214,177,120,0.22)] bg-[#14100d] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-7 h-7 rounded-[7px] bg-gradient-to-b from-[#5fb9ee]/22 to-[#144c70]/45 border border-[#5fb9ee]/45 flex items-center justify-center shrink-0 shadow-[0_0_16px_-4px_rgba(95,185,238,0.5)]">
              <Sparkles className="w-3.5 h-3.5 text-[#8fd9ff]" />
            </span>
            <div className="min-w-0">
              <h2 className="font-display text-[15px] font-bold text-[#ffdf8e] tracking-wide truncate leading-tight">
                Market Copilot
              </h2>
              <div className="flex items-center gap-1.5 mt-0.5">
                <button
                  type="button"
                  onClick={() => setSettingsOpen(s => !s)}
                  title="Toggle Gemini connection settings"
                  className={`inline-flex items-center gap-1.5 px-1.5 py-[1px] rounded border text-[10px] font-ui font-semibold cursor-pointer transition-opacity hover:opacity-90 ${badgeInfo.cls}`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${badgeInfo.dot}`} />
                  <span>{badgeInfo.label}</span>
                </button>
                <span className="text-[10px] text-[#6e6354] font-mono-num truncate">
                  {ctx.snapshotMeta.trackedCount.toLocaleString()} items
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => setMessages([])}
                disabled={loading}
                title="Clear chat"
                aria-label="Clear chat"
                className="h-7 px-2 rounded-[6px] inline-flex items-center gap-1 text-[11px] font-ui font-medium text-[#978a73] hover:text-[#f3e9d7] hover:bg-[#1b1612] border border-transparent hover:border-[rgba(214,177,120,0.22)] cursor-pointer disabled:opacity-40"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Clear</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setSettingsOpen(s => !s)}
              aria-expanded={settingsOpen}
              aria-label="Copilot settings"
              title="Copilot Settings"
              className={`h-7 w-7 rounded-[6px] inline-flex items-center justify-center border cursor-pointer transition-colors ${
                settingsOpen
                  ? "bg-[#5fb9ee]/16 border-[#5fb9ee]/45 text-[#8fd9ff]"
                  : "text-[#978a73] border-transparent hover:text-[#f3e9d7] hover:bg-[#1b1612] hover:border-[rgba(214,177,120,0.22)]"
              }`}
            >
              <Settings2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Market Copilot"
              className="h-7 w-7 rounded-[6px] inline-flex items-center justify-center text-[#978a73] hover:text-[#f3e9d7] hover:bg-[#1b1612] border border-transparent hover:border-[rgba(214,177,120,0.22)] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Collapsible Settings Bar */}
        {settingsOpen && (
          <div className="shrink-0 px-4 py-3 bg-[#14100d]/95 border-b border-[rgba(214,177,120,0.22)] space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-ui text-[10.5px] font-bold tracking-[0.12em] uppercase text-[#c9a36b] inline-flex items-center gap-1.5">
                <KeyRound className="w-3 h-3 text-[#5fb9ee]" />
                Gemini Connection
              </span>
              <a
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-ui font-medium text-[#5fb9ee] hover:text-[#8fd9ff] hover:underline"
              >
                Get AI Studio Key
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>

            <div className="space-y-1">
              <label htmlFor="copilot-api-key" className="block text-[11px] text-[#978a73]">
                {hasProxy
                  ? "Shared Gemini AI proxy is live for all visitors (key stored server-side only). Optional: paste your own Google AI Studio key to override."
                  : "Built-in Local Mode active ($0, instant). Set GEMINI_API_KEY in Vercel Environment Variables for shared Gemini AI, or paste a personal local-only key below:"}
              </label>
              {!hasBrowserKey && proxyStatus?.status === "unconfigured" && (
                <div className="text-[10.5px] text-[#c9a36b] font-ui">
                  Server proxy reachable, but GEMINI_API_KEY is not configured — using Local Mode.
                </div>
              )}
              {!hasBrowserKey && (proxyStatus?.status === "error" || proxyStatus?.status === "unavailable") && proxyStatus.error && (
                <div className="text-[10.5px] text-[#e8a855] font-ui">
                  Proxy {proxyStatus.status}: {proxyStatus.error}. Using Local Mode.
                </div>
              )}
              <div className="flex items-center gap-1.5">
                <input
                  id="copilot-api-key"
                  type="password"
                  value={keyDraft}
                  onChange={e => setKeyDraft(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleSaveKey();
                    }
                  }}
                  placeholder={hasProxy ? "Optional (Shared Gemini AI is live)" : "AIza..."}
                  autoComplete="off"
                  className="fv-input flex-1 min-w-0 font-mono-num text-[11.5px]"
                />
                <button
                  type="button"
                  onClick={handleSaveKey}
                  className="h-8 px-2.5 rounded-[6px] font-ui text-[11px] font-semibold bg-[#5fb9ee]/18 border border-[#5fb9ee]/45 text-[#d8f1ff] hover:bg-[#5fb9ee]/28 cursor-pointer shrink-0 inline-flex items-center gap-1"
                >
                  {keyFeedback === "Saved locally" ? <Check className="w-3 h-3" /> : null}
                  Save
                </button>
                {savedKey && (
                  <button
                    type="button"
                    onClick={handleClearKey}
                    className="fv-btn-ghost h-8 px-2 text-[11px] font-ui cursor-pointer shrink-0"
                  >
                    Clear
                  </button>
                )}
              </div>
              {keyFeedback && (
                <div className="text-[10.5px] text-[#7fd693] font-ui">{keyFeedback}</div>
              )}
            </div>

            <div className="flex items-center justify-between gap-2">
              <label htmlFor="copilot-model-select" className="text-[11px] text-[#978a73] shrink-0">
                Model
              </label>
              <select
                id="copilot-model-select"
                value={model}
                onChange={e => handleModelChange(e.target.value)}
                className="fv-input flex-1 min-w-0 max-w-[240px] text-[11.5px] font-ui cursor-pointer"
              >
                {COPILOT_MODELS.map(m => (
                  <option key={m.id} value={m.id} className="bg-[#14100d] text-[#f3e9d7]">
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        {/* Message Stream */}
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3.5">
          {messages.length === 0 ? (
            <div className="space-y-4">
              <div className="p-3.5 rounded-[8px] bg-[#14100d] border border-[rgba(214,177,120,0.22)] space-y-1.5">
                <div className="font-ui text-[11px] font-bold uppercase tracking-[0.12em] text-[#5fb9ee]">
                  Live EU PvP Market Intelligence
                </div>
                <p className="text-xs text-[#cdbfa7] leading-relaxed">
                  {hasBrowserKey || hasProxy
                    ? "Ask for material prices, flips, Craft → DE shuffles, Blackwater arbitrage, underpriced BoE snipes, or open any desk — switch Gemini models anytime in ⚙️ Settings."
                    : "Ask for material prices, flips, Craft → DE shuffles, Blackwater arbitrage, underpriced BoE snipes, or open any desk instantly — works right now in Built-in Local Mode ($0, no API key needed)."}
                </p>
              </div>

              <div className="space-y-2">
                <div className="font-ui text-[10.5px] font-bold uppercase tracking-[0.12em] text-[#978a73]">
                  Quick Prompts
                </div>
                <div className="flex flex-col gap-1.5">
                  {QUICK_PROMPTS.map(prompt => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => void sendPrompt(prompt)}
                      disabled={loading}
                      className="w-full text-left px-3 py-2 rounded-[7px] bg-[#14100d] border border-[rgba(214,177,120,0.22)] hover:border-[#5fb9ee]/55 hover:bg-[#191410] text-xs font-ui font-medium text-[#f3e9d7] hover:text-[#eef8ff] flex items-center justify-between gap-2 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <span className="truncate">{prompt}</span>
                      <ArrowUpRight className="w-3.5 h-3.5 text-[#5fb9ee] shrink-0" />
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            messages.map(msg => {
              if (msg.role === "user") {
                return (
                  <div key={msg.id} className="flex justify-end">
                    <div className="max-w-[88%] px-3 py-2 rounded-[8px] bg-gradient-to-b from-[#1a3e59] to-[#11293d] border border-[#5fb9ee]/40 text-[12.5px] leading-relaxed text-[#eef8ff] whitespace-pre-wrap">
                      {msg.text}
                    </div>
                  </div>
                );
              }

              return (
                <div key={msg.id} className="space-y-2">
                  <div
                    className={`px-3.5 py-2.5 rounded-[8px] border ${
                      msg.error
                        ? "bg-[#e06253]/10 border-[#e06253]/40 text-[#f6b0a1]"
                        : "bg-[#14100d] border-[rgba(214,177,120,0.22)]"
                    }`}
                  >
                    {msg.error ? (
                      <div className="flex items-start gap-2 text-xs leading-relaxed">
                        <AlertTriangle className="w-4 h-4 text-[#e06253] shrink-0 mt-0.5" />
                        <div className="space-y-1.5 min-w-0">
                          <div>{msg.text}</div>
                          {!hasBrowserKey && !hasProxy && (
                            <button
                              type="button"
                              onClick={() => setSettingsOpen(true)}
                              className="text-[11px] font-ui font-semibold text-[#5fb9ee] hover:underline cursor-pointer"
                            >
                              Open Copilot Settings →
                            </button>
                          )}
                        </div>
                      </div>
                    ) : (
                      <MarkdownMessage text={msg.text} />
                    )}
                  </div>

                  {msg.toolsUsed && msg.toolsUsed.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1 px-0.5">
                      {msg.toolsUsed.map(tool => (
                        <span
                          key={tool}
                          className="inline-flex items-center gap-1 px-1.5 py-[2px] rounded bg-[#5fb9ee]/10 border border-[#5fb9ee]/30 text-[10px] font-mono-num text-[#8fd9ff]"
                        >
                          <Wrench className="w-2.5 h-2.5 text-[#5fb9ee]" />
                          {tool}
                        </span>
                      ))}
                    </div>
                  )}

                  {msg.actions && msg.actions.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 px-0.5">
                      {msg.actions.map((action, idx) => (
                        <button
                          key={`${action.view}-${idx}`}
                          type="button"
                          onClick={() => executeNavigationAction(action)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[6px] bg-gradient-to-b from-[#1e5a82]/85 to-[#123955]/95 border border-[#5fb9ee]/50 hover:border-[#f3c95f]/70 text-[11px] font-ui font-semibold text-[#eef8ff] cursor-pointer transition-colors"
                        >
                          <span>{action.label}</span>
                          <ArrowUpRight className="w-3 h-3 text-[#8fd9ff]" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}

          {loading && (
            <div className="px-3.5 py-2.5 rounded-[8px] bg-[#14100d] border border-[rgba(214,177,120,0.22)] inline-flex items-center gap-2 text-xs text-[#978a73]">
              <Loader2 className="w-3.5 h-3.5 text-[#5fb9ee] animate-spin shrink-0" />
              <span>Querying live ledger data…</span>
            </div>
          )}

          <div ref={scrollEndRef} />
        </div>

        {/* Input Composer */}
        <div className="shrink-0 p-3 border-t border-[rgba(214,177,120,0.22)] bg-[#14100d]/95">
          <div className="flex items-end gap-2 p-2 rounded-[8px] bg-[#0d0b09] border border-[rgba(214,177,120,0.22)] focus-within:border-[#5fb9ee]/65 transition-colors">
            <textarea
              ref={inputRef}
              rows={2}
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={handleTextareaKeyDown}
              disabled={loading}
              placeholder="Ask material prices, flips, Craft → DE, arb, or 'open crafting'…"
              aria-label="Ask Market Copilot"
              className="flex-1 min-w-0 resize-none bg-transparent text-xs text-[#f3e9d7] placeholder:text-[#6e6354] focus:outline-none leading-relaxed"
            />
            <button
              type="button"
              onClick={() => void sendPrompt(input)}
              disabled={loading || input.trim().length === 0}
              aria-label="Send message"
              className="h-8 px-2.5 rounded-[6px] fv-teal-cta inline-flex items-center justify-center gap-1 text-xs font-ui font-semibold shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            </button>
          </div>
          <div className="mt-1.5 flex items-center justify-between text-[10px] text-[#6e6354] px-0.5">
            <span>Enter to send · Shift+Enter newline</span>
            <span>Esc to close</span>
          </div>
        </div>
      </aside>
    </>
  );
}
