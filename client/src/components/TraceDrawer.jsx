import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronRight, Copy, Terminal, X } from 'lucide-react';

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'food', label: 'Food' },
  { id: 'im', label: 'Instamart' },
  { id: 'gemini', label: 'Gemini' },
];

const SERVER_TAG = {
  food: 'bg-burgundy-800 text-trace-tag-food-ink',
  im: 'bg-trace-tag-im-bg text-trace-tag-im-ink',
  gemini: 'bg-trace-tag-gemini-bg text-trace-tag-gemini-ink',
};

const SERVER_LABEL = {
  food: 'FOOD',
  im: 'INSTAMART',
  gemini: 'GEMINI',
};

const MODE_BADGE = {
  live: 'bg-veg-ink text-trace-live-ink',
  'simulated-fallback': 'bg-warn-bg text-warn-ink',
  fallback: 'bg-warn-bg text-warn-ink',
  simulated: 'bg-trace-tag-sim-bg text-trace-tag-sim-ink',
};

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function safeStringify(value) {
  const seen = new WeakSet();
  try {
    return JSON.stringify(
      value,
      (_key, val) => {
        if (typeof val === 'bigint') return val.toString();
        if (val && typeof val === 'object') {
          if (seen.has(val)) return '[Circular]';
          seen.add(val);
        }
        return val;
      },
      2,
    );
  } catch {
    return '[Unserializable payload]';
  }
}

function formatTimestamp(ts) {
  if (!ts) return null;
  const date = new Date(ts);
  if (Number.isNaN(date.getTime())) return String(ts);
  return date.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
    hourCycle: 'h23',
  });
}

export default function TraceDrawer({ open, onClose, trace = [], triggerRef }) {
  const [filter, setFilter] = useState('all');
  const [expanded, setExpanded] = useState({});
  const [copiedId, setCopiedId] = useState(null);
  const copyTimerRef = useRef(null);
  useEffect(() => () => clearTimeout(copyTimerRef.current), []);
  const copyEntry = async (uid, payload) => {
    try {
      await navigator.clipboard.writeText(safeStringify(payload));
      clearTimeout(copyTimerRef.current);
      setCopiedId(uid);
      copyTimerRef.current = setTimeout(
        () => setCopiedId((cur) => (cur === uid ? null : cur)),
        1500,
      );
    } catch {
      // Clipboard blocked
    }
  };
  const dialogRef = useRef(null);
  const closeBtnRef = useRef(null);
  const onCloseRef = useRef(onClose);
  const wasOpenRef = useRef(false);

  onCloseRef.current = onClose;

  const traceWithKeys = useMemo(() => {
    const seen = new Map();
    return trace.map((entry, idx) => {
      const base = entry.id != null && entry.id !== '' ? String(entry.id) : `idx-${idx}`;
      const count = seen.get(base) || 0;
      seen.set(base, count + 1);
      const uid = count === 0 ? base : `${base}-${count}`;
      return { entry, uid };
    });
  }, [trace]);

  const traceSignature =
    traceWithKeys.length === 0
      ? ''
      : `${traceWithKeys[0].uid}|${trace[0]?.timestamp ?? ''}|${trace[0]?.tool ?? ''}`;

  useEffect(() => {
    setExpanded({});
  }, [traceSignature]);

  useEffect(() => {
    if (!open) {
      if (wasOpenRef.current) {
        wasOpenRef.current = false;
        triggerRef?.current?.focus?.();
      }
      return undefined;
    }

    wasOpenRef.current = true;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeBtnRef.current?.focus();

    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseRef.current?.();
        return;
      }
      if (e.key !== 'Tab' || !dialogRef.current) return;
      const focusables = [...dialogRef.current.querySelectorAll(FOCUSABLE_SELECTOR)];
      if (focusables.length === 0) {
        e.preventDefault();
        dialogRef.current.focus();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey) {
        if (document.activeElement === first || !dialogRef.current.contains(document.activeElement)) {
          e.preventDefault();
          last.focus();
        }
      } else if (
        document.activeElement === last ||
        !dialogRef.current.contains(document.activeElement)
      ) {
        e.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, triggerRef]);

  const filtered = useMemo(
    () => (filter === 'all' ? traceWithKeys : traceWithKeys.filter(({ entry }) => entry.server === filter)),
    [filter, traceWithKeys],
  );

  if (!open) return null;

  const liveCount = trace.filter((t) => t.mode === 'live').length;
  const fallbackCount = trace.filter(
    (t) => t.mode === 'fallback' || t.mode === 'simulated-fallback',
  ).length;
  const simCount = trace.length - liveCount - fallbackCount;
  let summaryLabel = 'Simulated';
  let summaryClass = MODE_BADGE.simulated;
  if (trace.length === 0) {
    summaryLabel = null;
  } else if (liveCount > 0 && fallbackCount === 0 && simCount === 0) {
    summaryLabel = 'Live';
    summaryClass = MODE_BADGE.live;
  } else if (liveCount === 0 && fallbackCount > 0) {
    summaryLabel = 'Simulated fallback';
    summaryClass = MODE_BADGE['simulated-fallback'];
  } else if (liveCount > 0) {
    const parts = [`${liveCount} live`];
    if (fallbackCount > 0) parts.push(`${fallbackCount} fallback`);
    if (simCount > 0) parts.push(`${simCount} sim`);
    summaryLabel = parts.join(' · ');
    summaryClass = MODE_BADGE['simulated-fallback'];
  }

  const allExpanded = filtered.length > 0 && filtered.every(({ uid }) => Boolean(expanded[uid]));
  const toggle = (uid) => setExpanded((prev) => ({ ...prev, [uid]: !prev[uid] }));
  const toggleAll = () => {
    setExpanded((prev) => {
      const next = { ...prev };
      for (const { uid } of filtered) {
        next[uid] = !allExpanded;
      }
      return next;
    });
  };

  const activeFilterLabel = FILTERS.find((f) => f.id === filter)?.label || 'selected';

  return (
    <div
      className="fixed inset-0 z-60 flex justify-end bg-ink/40 print:hidden"
      onClick={onClose}
    >
      <aside
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="trace-drawer-title"
        tabIndex={-1}
        className="flex h-full w-[min(620px,96vw)] flex-col bg-trace-bg text-trace-ink shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-white/12 px-5 py-4">
          <h2 id="trace-drawer-title" className="m-0 flex min-w-0 flex-wrap items-center gap-2 text-base font-bold">
            <Terminal size={17} aria-hidden="true" />
            MCP JSON-RPC Trace
            {summaryLabel && (
              <span className={`rounded-full px-2 py-0.5 text-[0.68rem] font-bold ${summaryClass}`}>
                {summaryLabel}
              </span>
            )}
            <span className="rounded-full bg-white/20 px-2 py-0.5 font-mono text-[0.7rem]">
              {trace.length}
            </span>
          </h2>
          <button
            ref={closeBtnRef}
            type="button"
            className="grid shrink-0 cursor-pointer place-items-center rounded-lg border border-white/20 p-1.5 text-white hover:bg-white/10"
            onClick={onClose}
            aria-label="Close trace drawer"
          >
            <X size={17} aria-hidden="true" />
          </button>
        </div>

        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-white/8 px-5 py-2.5">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter trace entries">
            {FILTERS.map((f) => {
              const count =
                f.id === 'all' ? trace.length : trace.filter((t) => t.server === f.id).length;
              return (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={filter === f.id}
                  className={`cursor-pointer rounded-full border px-2.5 py-1 text-[0.73rem] font-semibold transition ${
                    filter === f.id
                      ? 'border-burgundy-700 bg-burgundy-700 text-white'
                      : 'border-white/20 bg-transparent text-trace-muted hover:bg-white/10'
                  }`}
                  onClick={() => setFilter(f.id)}
                >
                  {f.label} ({count})
                </button>
              );
            })}
          </div>
          <button
            type="button"
            disabled={filtered.length === 0}
            className="shrink-0 cursor-pointer whitespace-nowrap rounded-full border border-white/20 px-2.5 py-1 text-[0.72rem] font-semibold text-trace-muted transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-45"
            onClick={toggleAll}
          >
            {allExpanded ? 'Collapse All' : 'Expand All'}
          </button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto px-4 pt-3.5 pb-4">
          {filtered.length === 0 ? (
            <p className="text-[0.84rem] text-trace-subtle">
              {trace.length === 0
                ? 'No tool calls recorded yet. Update the plan or approve a cart to inspect Food, Instamart, and Gemini calls.'
                : `No ${activeFilterLabel} tool calls recorded yet for this plan.`}
            </p>
          ) : (
            filtered.map(({ entry, uid }) => {
              const isOpen = Boolean(expanded[uid]);
              const panelId = `trace-panel-${uid}`;
              const formattedTime = formatTimestamp(entry.timestamp);
              const payload = {
                endpoint: entry.endpoint,
                method: entry.method,
                request: entry.request,
                response: entry.response,
                ...(entry.error !== undefined ? { error: entry.error } : {}),
                ...(entry.priorTurnBeforeFallback ? { priorTurnBeforeFallback: true } : {}),
              };
              const badgeClass = entry.priorTurnBeforeFallback
                ? MODE_BADGE['simulated-fallback']
                : MODE_BADGE[entry.mode] || MODE_BADGE.simulated;
              const badgeText = entry.priorTurnBeforeFallback
                ? 'live (pre-fallback)'
                : entry.mode || 'simulated';
              return (
                <div
                  className="shrink-0 overflow-hidden rounded-[10px] border border-white/12 bg-white/4"
                  key={uid}
                >
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={isOpen ? panelId : undefined}
                    className="flex w-full cursor-pointer items-center justify-between gap-2 px-3 py-2.5 text-left text-[0.78rem]"
                    onClick={() => toggle(uid)}
                  >
                    <span className="flex min-w-0 flex-wrap items-center gap-1.5">
                      {isOpen ? (
                        <ChevronDown size={14} className="shrink-0" aria-hidden="true" />
                      ) : (
                        <ChevronRight size={14} className="shrink-0" aria-hidden="true" />
                      )}
                      <span
                        className={`rounded-[5px] px-1.5 py-0.5 text-[0.67rem] font-bold uppercase ${
                          SERVER_TAG[entry.server] || 'bg-trace-tag-sim-bg text-trace-tag-sim-ink'
                        }`}
                      >
                        {SERVER_LABEL[entry.server] || entry.server || 'UNKNOWN'}
                      </span>
                      <span className="break-all font-mono font-semibold text-white">
                        {entry.tool || entry.method || 'call'}
                      </span>
                      <span className={`rounded-[5px] px-1.5 py-0.5 text-[0.67rem] font-bold uppercase ${badgeClass}`}>
                        {badgeText}
                      </span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-0.5 text-right">
                      <span className="shrink-0 whitespace-nowrap font-mono text-[0.7rem] text-trace-subtle">
                        {typeof entry.durationMs === 'number' ? `${entry.durationMs} ms` : '—'}
                      </span>
                      {formattedTime && (
                        <time
                          dateTime={typeof entry.timestamp === 'string' ? entry.timestamp : undefined}
                          className="whitespace-nowrap font-mono text-[0.64rem] text-trace-faint"
                        >
                          {formattedTime}
                        </time>
                      )}
                    </span>
                  </button>
                  {isOpen && (
                    <div
                      id={panelId}
                      role="region"
                      aria-label={`JSON payload for ${entry.tool || entry.method || 'call'}`}
                    >
                      <div className="flex justify-end border-t border-white/10 bg-trace-code px-3 pt-2">
                        <button
                          type="button"
                          onClick={() => copyEntry(uid, payload)}
                          className="inline-flex cursor-pointer items-center gap-1 rounded border border-white/15 bg-white/5 px-2 py-0.5 text-[0.68rem] font-semibold text-trace-muted hover:bg-white/15"
                        >
                          {copiedId === uid ? (
                            <Check size={11} aria-hidden="true" />
                          ) : (
                            <Copy size={11} aria-hidden="true" />
                          )}
                          {copiedId === uid ? 'Copied' : 'Copy JSON'}
                        </button>
                      </div>
                      <pre
                        tabIndex={0}
                        aria-label={`JSON payload for ${entry.tool || entry.method || 'call'}`}
                        className="m-0 max-h-96 overflow-auto whitespace-pre-wrap break-words bg-trace-code px-3 py-2.5 font-mono text-[0.69rem] text-trace-code-ink"
                      >
                        {safeStringify(payload)}
                      </pre>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        <p className="m-0 shrink-0 border-t border-white/8 px-5 py-2.5 text-[0.71rem] text-trace-subtle">
          Review live <code className="font-mono text-trace-muted">get_addresses</code> output before
          sharing screen recordings.
        </p>
      </aside>
    </div>
  );
}
