import React, { useState } from 'react';
import { ChevronDown, ChevronRight, Terminal, X } from 'lucide-react';

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'food', label: 'Food MCP' },
  { id: 'im', label: 'Instamart MCP' },
  { id: 'gemini', label: 'Gemini Tools' },
];

const SERVER_TAG = {
  food: 'bg-[#721936] text-[#ffdce7]',
  im: 'bg-[#9f390e] text-[#ffe3d4]',
  gemini: 'bg-[#1f4f82] text-[#d6ebff]',
};

export default function TraceDrawer({ open, onClose, trace }) {
  const [filter, setFilter] = useState('all');
  const [expanded, setExpanded] = useState({});

  if (!open) return null;

  const filtered = filter === 'all' ? trace : trace.filter((t) => t.server === filter);
  const toggle = (id) => setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));

  return (
    <div
      className="fixed inset-0 z-60 flex justify-end bg-ink/40 print:hidden"
      onClick={onClose}
    >
      <aside
        className="flex h-full w-[min(620px,96vw)] flex-col bg-[#1c1015] text-[#f6e9ed] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-white/12 px-5 py-4">
          <h2 className="m-0 flex items-center gap-2 text-base font-bold">
            <Terminal size={17} />
            Live MCP JSON-RPC Trace
            <span className="rounded-full bg-white/20 px-2 py-0.5 font-mono text-[0.7rem]">
              {trace.length}
            </span>
          </h2>
          <button
            className="grid cursor-pointer place-items-center rounded-lg border border-white/20 p-1.5 text-white hover:bg-white/10"
            onClick={onClose}
            aria-label="Close trace drawer"
          >
            <X size={17} />
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5 border-b border-white/8 px-5 py-2.5">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              className={`cursor-pointer rounded-full border px-2.5 py-1 text-[0.73rem] font-semibold transition ${
                filter === f.id
                  ? 'border-burgundy-700 bg-burgundy-700 text-white'
                  : 'border-white/20 bg-transparent text-[#e6ced6] hover:bg-white/10'
              }`}
              onClick={() => setFilter(f.id)}
            >
              {f.label} ({f.id === 'all' ? trace.length : trace.filter((t) => t.server === f.id).length})
            </button>
          ))}
        </div>

        <div className="flex flex-1 flex-col gap-2.5 overflow-y-auto px-4 pt-3.5 pb-7">
          {filtered.length === 0 ? (
            <p className="text-[0.84rem] text-[#cbb1ba]">
              No tool calls recorded for this filter yet. Click “Update Deterministic Plan” to stream
              Food MCP &amp; Instamart MCP calls.
            </p>
          ) : (
            filtered.map((entry) => {
              const isOpen = Boolean(expanded[entry.id]);
              return (
                <div
                  className="overflow-hidden rounded-[10px] border border-white/12 bg-white/4"
                  key={entry.id}
                >
                  <button
                    className="flex w-full cursor-pointer items-center justify-between gap-2 px-3 py-2.5 text-left text-[0.78rem]"
                    onClick={() => toggle(entry.id)}
                  >
                    <div className="flex flex-wrap items-center gap-1.5">
                      {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                      <span
                        className={`rounded-[5px] px-1.5 py-0.5 text-[0.67rem] font-bold uppercase ${
                          SERVER_TAG[entry.server] || 'bg-[#4e3440] text-[#ebd5de]'
                        }`}
                      >
                        {entry.server}
                      </span>
                      <span className="font-mono font-semibold text-white">{entry.tool}</span>
                      <span
                        className={`rounded-[5px] px-1.5 py-0.5 text-[0.67rem] font-bold uppercase ${
                          entry.mode === 'live'
                            ? 'bg-[#155c33] text-[#c8f7d9]'
                            : 'bg-[#4e3440] text-[#ebd5de]'
                        }`}
                      >
                        {entry.mode}
                      </span>
                    </div>
                    <span className="font-mono text-[0.7rem] text-[#cbb1ba]">
                      {entry.durationMs} ms
                    </span>
                  </button>
                  {isOpen && (
                    <pre className="m-0 max-h-65 overflow-x-auto border-t border-white/10 bg-[#12090d] px-3 py-2.5 font-mono text-[0.69rem] text-[#f0dbe2]">
                      {JSON.stringify(
                        {
                          endpoint: entry.endpoint,
                          method: entry.method,
                          request: entry.request,
                          response: entry.response,
                        },
                        null,
                        2,
                      )}
                    </pre>
                  )}
                </div>
              );
            })
          )}
        </div>
      </aside>
    </div>
  );
}
