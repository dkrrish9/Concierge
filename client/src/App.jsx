import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  GitFork,
  Layers,
  Lock,
  MapPin,
  Receipt,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  Store,
  Terminal,
  UtensilsCrossed,
} from 'lucide-react';
import TraceDrawer from './components/TraceDrawer.jsx';
import InvoicePack from './components/InvoicePack.jsx';

const inr = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;
const ALLERGY_OPTIONS = ['peanuts', 'nuts', 'dairy', 'gluten', 'soy', 'egg'];

const DEFAULT_FORM = {
  eventType: 'Hackathon',
  eventName: 'Campus CodeSprint Hackathon',
  headcount: 150,
  budgetPerHead: 200,
  vegPercent: 70,
  allergies: ['peanuts'],
  targetTime: '13:00',
  campusDropPoint: 'addr_campus_main_audi',
  prompt:
    'Organising a 150-person hackathon at Main Auditorium before 1:00 PM. ₹200/head cap (₹30,000 total), 70:30 veg to non-veg split, peanut-free, include drinks, snack crates, and eco disposables.',
};

const PILL_BASE = 'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-[0.74rem] font-semibold';
const PILL_LIVE = `${PILL_BASE} border-[#b7dec7] bg-veg-bg text-[#155c33]`;
const PILL_SIM = `${PILL_BASE} border-rose-border bg-blush-100 text-burgundy-900`;
const INPUT_CLS = 'rounded-[9px] border border-rose-border bg-white px-2.5 py-2 text-[0.84rem] outline-none focus:border-burgundy-700';

function ApprovePanel({ approval, confirmed, onConfirm, approving, onApprove, checkboxText, busyLabel, ctaLabel, buttonClass, orderLabel }) {
  return (
    <div className="flex flex-col gap-2.5 border-t border-blush-200 bg-blush-50 px-5 py-3.5">
      {approval?.approved ? (
        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-[10px] border border-[#b7dec7] bg-veg-bg px-3 py-2.5 text-[0.8rem] font-semibold text-[#155c33]">
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 size={16} />
            Confirmed ({approval.mode}) · <code className="font-mono text-[0.73rem]">{orderLabel}</code>
          </span>
          <span>ETA {approval.scheduledSlot}</span>
        </div>
      ) : (
        <>
          <label className="flex cursor-pointer items-start gap-2 text-[0.77rem] text-ink-muted">
            <input
              type="checkbox"
              className="mt-0.5 accent-burgundy-900"
              checked={confirmed}
              onChange={(e) => onConfirm(e.target.checked)}
            />
            <span>{checkboxText}</span>
          </label>
          <button
            className={`inline-flex cursor-pointer items-center justify-center gap-2 rounded-[10px] px-4.5 py-2.5 text-[0.86rem] font-bold text-white shadow-xs transition hover:-translate-y-px hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-55 ${buttonClass}`}
            disabled={!confirmed || approving}
            onClick={onApprove}
          >
            {approving ? busyLabel : ctaLabel}
          </button>
        </>
      )}
    </div>
  );
}

export default function App() {
  const [health, setHealth] = useState(null);
  const [presets, setPresets] = useState([DEFAULT_FORM]);
  const [addresses, setAddresses] = useState([]);
  const [form, setForm] = useState(DEFAULT_FORM);
  const [data, setData] = useState(null);
  const [trace, setTrace] = useState([]);
  const [approvals, setApprovals] = useState({ food: null, im: null });
  const [activeTab, setActiveTab] = useState('plan');
  const [traceOpen, setTraceOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [confirmed, setConfirmed] = useState({ im: false, food: false });
  const [approving, setApproving] = useState({ im: false, food: false });

  async function generatePlan(payload, usePrompt = false) {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, usePrompt }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to compute plan');
      setData(json);
      setTrace(json.trace || []);
      setApprovals(json.approvals || { food: null, im: null });
      setConfirmed({ im: false, food: false });
      if (json.plan?.input) {
        setForm((prev) => ({ ...json.plan.input, prompt: prev.prompt }));
      }
      if (json.mcp) {
        setHealth((h) => (h ? { ...h, mcp: json.mcp } : h));
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('connected')) {
      setNotice(`Connected ${params.get('connected').toUpperCase()} MCP via OAuth 2.1 + PKCE.`);
      window.history.replaceState({}, '', '/');
    } else if (params.get('oauthError')) {
      setError(`OAuth error: ${params.get('oauthError')}`);
      window.history.replaceState({}, '', '/');
    }

    Promise.all([fetch('/api/health').then((r) => r.json()), fetch('/api/preset').then((r) => r.json())])
      .then(([h, p]) => {
        setHealth(h);
        setAddresses(p.addresses || h.addresses || []);
        setPresets(p.presets || [p.preset]);
        const initial = p.preset || DEFAULT_FORM;
        setForm(initial);
        return generatePlan(initial, false);
      })
      .catch((err) => setError(`Could not reach backend server: ${err.message}`));
  }, []);

  async function handleApprove(server) {
    setApproving((a) => ({ ...a, [server]: true }));
    setError('');
    try {
      const res = await fetch(`/api/cart/${server}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ humanConfirmed: true }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || `Approval failed for ${server}`);
      setApprovals(json.approvals);
      setTrace((prev) => [...prev, ...(json.trace || [])]);
      setData((prev) => (prev ? { ...prev, invoicePack: json.invoicePack } : prev));
      setNotice(
        server === 'im'
          ? `Instamart MCP order confirmed (${json.approval.orderId}) for ${json.approval.scheduledSlot}. Food MCP checkout remains separate.`
          : `Food MCP order(s) confirmed (${json.approval.orderIds.join(', ')}) for ${json.approval.scheduledSlot}.`,
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setApproving((a) => ({ ...a, [server]: false }));
    }
  }

  async function handleDisconnect(server) {
    const res = await fetch(`/api/oauth/${server}/disconnect`, { method: 'POST' });
    const json = await res.json();
    if (json.mcp) setHealth((h) => (h ? { ...h, mcp: json.mcp } : h));
    setNotice(`Disconnected ${server.toUpperCase()} MCP session; reverted to simulated mode.`);
  }

  function toggleAllergy(a) {
    setForm((prev) => ({
      ...prev,
      allergies: prev.allergies.includes(a)
        ? prev.allergies.filter((x) => x !== a)
        : [...prev.allergies, a],
    }));
  }

  const plan = data?.plan;
  const foodCart = data?.foodCart;
  const imCart = data?.imCart;
  const foodWidth = plan ? Math.min(100, (plan.foodTotal / plan.budgetCap) * 100) : 0;
  const imWidth = plan ? Math.min(100 - foodWidth, (plan.instamartTotal / plan.budgetCap) * 100) : 0;
  const liveVeg = Math.round((form.headcount * form.vegPercent) / 100);
  const liveNonVeg = form.headcount - liveVeg;

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-rose-border bg-blush-50/92 backdrop-blur-md print:hidden">
        <div className="mx-auto flex max-w-330 flex-wrap items-center justify-between gap-4 px-5.5 py-3">
          <div className="flex items-center gap-3">
            <div className="grid size-9.5 place-items-center rounded-[11px] bg-linear-to-br from-burgundy-900 to-burgundy-700 text-white shadow-xs">
              <UtensilsCrossed size={19} />
            </div>
            <div>
              <div className="font-serif text-[1.2rem] leading-tight font-bold tracking-tight text-burgundy-950">
                Swiggy Campus Concierge
              </div>
              <div className="mt-0.5 text-[0.72rem] font-medium text-ink-muted">
                Food for Thought 2.0 · Dual MCP Bulk-Ordering Copilot
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className={health?.gemini?.configured ? PILL_LIVE : PILL_SIM}>
              <span
                className={`size-1.75 rounded-full ${
                  health?.gemini?.configured ? 'bg-veg' : 'bg-burgundy-700'
                }`}
              />
              <Sparkles size={12} />
              Gemini: {health?.gemini?.configured ? 'Live' : 'Fallback'}
            </span>

            {['food', 'im'].map((srv) => {
              const isLive = health?.mcp?.[srv]?.mode === 'live';
              const label = srv === 'food' ? 'Food MCP' : 'Instamart MCP';
              return (
                <span key={srv} className={isLive ? PILL_LIVE : PILL_SIM}>
                  <span className={`size-1.75 rounded-full ${isLive ? 'bg-veg' : 'bg-burgundy-700'}`} />
                  {label}: {isLive ? 'Live' : 'Sim'}
                  {isLive ? (
                    <button
                      className="ml-0.5 cursor-pointer border-l border-rose-border pl-1.5 text-[0.7rem] font-bold text-burgundy-800 underline underline-offset-2 hover:text-burgundy-950"
                      onClick={() => handleDisconnect(srv)}
                    >
                      Disconnect
                    </button>
                  ) : (
                    <a
                      className="ml-0.5 border-l border-rose-border pl-1.5 text-[0.7rem] font-bold text-burgundy-800 underline underline-offset-2 hover:text-burgundy-950"
                      href={`/api/oauth/${srv}/start`}
                    >
                      Connect
                    </a>
                  )}
                </span>
              );
            })}

            <button
              className="inline-flex cursor-pointer items-center gap-1.75 rounded-full border border-burgundy-950 bg-burgundy-900 px-3.25 py-1.75 text-[0.78rem] font-semibold text-white transition hover:-translate-y-px hover:bg-burgundy-950"
              onClick={() => setTraceOpen(true)}
            >
              <Terminal size={14} />
              JSON-RPC Trace
              <span className="rounded-full bg-white/20 px-1.75 py-0.5 font-mono text-[0.7rem]">
                {trace.length}
              </span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto flex max-w-330 flex-col gap-5 px-5.5 pt-5 pb-15 print:max-w-full print:p-0">
        <section className="grid grid-cols-[1.3fr_1fr] items-center gap-5 rounded-[18px] bg-linear-to-br from-burgundy-950 via-burgundy-900 to-[#832241] px-6.5 py-5.5 text-white shadow-[0_8px_24px_rgba(58,9,24,0.12)] max-lg:grid-cols-1 print:hidden">
          <div>
            <span className="inline-flex items-center gap-1.5 text-[0.72rem] font-bold tracking-[0.08em] text-[#f4c8d4] uppercase">
              <Layers size={13} />
              One Event Brief · Two Isolated Swiggy MCP Carts · Zero Fake Merge
            </span>
            <h1 className="my-1.5 font-serif text-[clamp(1.45rem,2.5vw,2.05rem)] leading-[1.15] font-bold">
              Bulk campus catering, mathematically split &amp; staged in seconds.
            </h1>
            <p className="m-0 max-w-[60ch] text-[0.9rem] text-[#f6e1e7]">
              Organisers drop one brief; deterministic backend code handles headcount splits, budget
              caps, and GST math while staging <strong>Instamart</strong> (~60 min early) and{' '}
              <strong>Food</strong> (~15 min before break) as separate manual checkouts.
            </p>
          </div>

          <div className="flex flex-col items-end gap-2.5 max-lg:items-start">
            <div className="text-[0.72rem] font-semibold tracking-[0.06em] text-[#f4c8d4] uppercase">
              Signature Demo Presets
            </div>
            <div className="flex flex-wrap justify-end gap-2 max-lg:justify-start">
              {presets.map((p) => {
                const active = form.eventType === p.eventType && form.headcount === p.headcount;
                return (
                  <button
                    key={p.eventType}
                    className={`cursor-pointer rounded-[10px] border px-3.25 py-2 text-[0.78rem] font-semibold transition ${
                      active
                        ? 'border-white bg-white text-burgundy-950'
                        : 'border-white/25 bg-white/9 text-white hover:bg-white/18'
                    }`}
                    onClick={() => {
                      setForm(p);
                      generatePlan(p, false);
                    }}
                  >
                    {p.eventType} · {p.headcount}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {error && (
          <div className="rounded-[10px] border border-[#f0c0bb] bg-nonveg-bg px-3.5 py-2.5 text-[0.83rem] font-semibold text-nonveg">
            {error}
          </div>
        )}
        {notice && (
          <div className="rounded-[10px] border border-[#b7dec7] bg-veg-bg px-3.5 py-2.5 text-[0.83rem] font-semibold text-[#155c33]">
            {notice}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
          <div className="inline-flex gap-1 rounded-xl border border-rose-border bg-blush-200 p-1">
            {[
              { id: 'plan', icon: Sparkles, label: '1. Plan & Dual Carts' },
              { id: 'invoices', icon: Receipt, label: '2. Invoice & Reimbursement Pack' },
            ].map(({ id, icon: Icon, label }) => (
              <button
                key={id}
                className={`inline-flex cursor-pointer items-center gap-1.75 rounded-[9px] px-3.75 py-2 text-[0.83rem] font-semibold transition ${
                  activeTab === id
                    ? 'bg-white text-burgundy-900 shadow-xs'
                    : 'bg-transparent text-ink-muted hover:text-burgundy-900'
                }`}
                onClick={() => setActiveTab(id)}
              >
                <Icon size={15} />
                {label}
              </button>
            ))}
          </div>

          <button
            className="inline-flex cursor-not-allowed items-center gap-1.75 rounded-full border border-dashed border-rose-strong bg-white px-3 py-1.75 text-[0.75rem] font-semibold text-ink-muted opacity-90"
            disabled
            title="Planned for Phase 2/3 college billing accounts"
          >
            <Lock size={13} />
            Club Credit / Treasurer Approval Link · Phase 2
          </button>
        </div>

        {activeTab === 'plan' ? (
          <>
            <section className="grid grid-cols-[1.08fr_1.2fr] items-start gap-4.5 max-lg:grid-cols-1">
              {/* Organiser Input Panel */}
              <div className="rounded-[14px] border border-rose-border bg-white shadow-xs">
                <div className="flex items-start justify-between gap-3 border-b border-blush-200 px-5 py-4">
                  <div>
                    <h2 className="m-0 text-base font-bold text-burgundy-950">Organiser Brief</h2>
                    <p className="mt-0.5 text-[0.8rem] text-ink-muted">
                      Natural-language prompt + synced structured controls (30–300 attendees)
                    </p>
                  </div>
                </div>
                <div className="p-5">
                  <textarea
                    className="min-h-20.5 w-full resize-y rounded-[11px] border border-rose-border bg-blush-50 px-3.5 py-3 text-[0.88rem] outline-none focus:border-burgundy-700 focus:ring-3 focus:ring-burgundy-700/10"
                    value={form.prompt}
                    onChange={(e) => setForm({ ...form, prompt: e.target.value })}
                    placeholder="e.g., 150-person hackathon at Main Audi before 1 PM, ₹200/head cap, 70:30 veg/non-veg, peanut-free..."
                  />

                  <div className="mt-3.5 grid grid-cols-2 gap-3">
                    <div className="flex flex-col gap-1.25">
                      <label className="text-[0.75rem] font-bold text-ink-muted">Event Type</label>
                      <select
                        className={INPUT_CLS}
                        value={form.eventType}
                        onChange={(e) => setForm({ ...form, eventType: e.target.value })}
                      >
                        <option>Hackathon</option>
                        <option>Workshop</option>
                        <option>Fest Crew</option>
                        <option>Club Meet</option>
                      </select>
                    </div>

                    <div className="flex flex-col gap-1.25">
                      <label className="text-[0.75rem] font-bold text-ink-muted">Target Meal Break</label>
                      <input
                        className={INPUT_CLS}
                        type="time"
                        value={form.targetTime}
                        onChange={(e) => setForm({ ...form, targetTime: e.target.value })}
                      />
                    </div>

                    <div className="flex flex-col gap-1.25">
                      <label className="flex items-center justify-between text-[0.75rem] font-bold text-ink-muted">
                        Headcount <span className="font-mono font-semibold text-burgundy-900">{form.headcount} ppl</span>
                      </label>
                      <input
                        className="w-full accent-burgundy-800"
                        type="range"
                        min="30"
                        max="300"
                        step="5"
                        value={form.headcount}
                        onChange={(e) => setForm({ ...form, headcount: Number(e.target.value) })}
                      />
                    </div>

                    <div className="flex flex-col gap-1.25">
                      <label className="flex items-center justify-between text-[0.75rem] font-bold text-ink-muted">
                        Budget / Head{' '}
                        <span className="font-mono font-semibold text-burgundy-900">
                          {inr(form.headcount * form.budgetPerHead)} cap
                        </span>
                      </label>
                      <input
                        className={INPUT_CLS}
                        type="number"
                        min="50"
                        max="1000"
                        step="10"
                        value={form.budgetPerHead}
                        onChange={(e) => setForm({ ...form, budgetPerHead: Number(e.target.value) })}
                      />
                    </div>

                    <div className="col-span-full flex flex-col gap-1.25">
                      <label className="flex items-center justify-between text-[0.75rem] font-bold text-ink-muted">
                        Veg / Non-Veg Split{' '}
                        <span className="font-mono font-semibold text-burgundy-900">
                          {form.vegPercent}% veg ({liveVeg} V / {liveNonVeg} NV)
                        </span>
                      </label>
                      <input
                        className="w-full accent-burgundy-800"
                        type="range"
                        min="0"
                        max="100"
                        step="5"
                        value={form.vegPercent}
                        onChange={(e) => setForm({ ...form, vegPercent: Number(e.target.value) })}
                      />
                    </div>

                    <div className="col-span-full flex flex-col gap-1.25">
                      <label className="inline-flex items-center gap-1.25 text-[0.75rem] font-bold text-ink-muted">
                        <MapPin size={13} /> Campus Drop Point
                      </label>
                      <select
                        className={INPUT_CLS}
                        value={form.campusDropPoint}
                        onChange={(e) => setForm({ ...form, campusDropPoint: e.target.value })}
                      >
                        {addresses.map((a) => (
                          <option key={a.addressId} value={a.addressId}>
                            {a.label} — {a.line}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="col-span-full flex flex-col gap-1.25">
                      <label className="text-[0.75rem] font-bold text-ink-muted">Allergies / Exclusions</label>
                      <div className="flex flex-wrap gap-1.5">
                        {ALLERGY_OPTIONS.map((a) => (
                          <button
                            key={a}
                            type="button"
                            className={`cursor-pointer rounded-full border px-2.5 py-1 text-[0.74rem] font-semibold transition ${
                              form.allergies.includes(a)
                                ? 'border-burgundy-900 bg-burgundy-900 text-white'
                                : 'border-rose-border bg-white text-ink-muted hover:bg-blush-100'
                            }`}
                            onClick={() => toggleAllergy(a)}
                          >
                            no {a}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap gap-2.5">
                    <button
                      className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-[10px] bg-linear-to-br from-burgundy-900 to-burgundy-700 px-4.5 py-2.5 text-[0.86rem] font-bold text-white shadow-xs transition hover:-translate-y-px hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-55"
                      disabled={loading}
                      onClick={() => generatePlan(form, false)}
                    >
                      <RefreshCw size={15} />
                      {loading ? 'Staging Dual Carts...' : 'Update Deterministic Plan'}
                    </button>
                    <button
                      className="inline-flex cursor-pointer items-center justify-center gap-1.75 rounded-[10px] border border-rose-strong bg-blush-50 px-3.75 py-2.5 text-[0.83rem] font-semibold text-burgundy-900 transition hover:bg-blush-200 disabled:opacity-55"
                      disabled={loading}
                      onClick={() => generatePlan(form, true)}
                    >
                      <Sparkles size={15} />
                      Parse Prompt with Copilot
                    </button>
                  </div>
                </div>
              </div>

              {/* Deterministic Summary Panel */}
              <div className="rounded-[14px] border border-rose-border bg-white shadow-xs">
                <div className="flex items-start justify-between gap-3 border-b border-blush-200 px-5 py-4">
                  <div>
                    <h2 className="m-0 text-base font-bold text-burgundy-950">Deterministic Concierge Plan</h2>
                    <p className="mt-0.5 text-[0.8rem] text-ink-muted">
                      All quantities, splits &amp; GST totals computed in backend code — never by the LLM
                    </p>
                  </div>
                  {plan && <span className={PILL_SIM}>{plan.tier.toUpperCase()} TIER</span>}
                </div>
                <div className="p-5">
                  {!plan ? (
                    <p className="text-ink-muted">Loading signature hackathon plan...</p>
                  ) : (
                    <>
                      <div className="grid grid-cols-2 gap-3">
                        <div className="rounded-xl border border-rose-border bg-blush-50 px-4 py-3.5">
                          <div className="text-[0.72rem] font-bold tracking-wider text-ink-subtle uppercase">
                            Meal Box Split
                          </div>
                          <div className="mt-1 font-serif text-[1.48rem] leading-tight font-bold text-burgundy-950">
                            {plan.headcount} boxes
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[0.77rem] text-ink-muted">
                            <span className="rounded-md bg-veg-bg px-1.75 py-0.5 text-[0.72rem] font-bold text-veg">
                              {plan.vegBoxes} Veg
                            </span>
                            <span className="rounded-md bg-nonveg-bg px-1.75 py-0.5 text-[0.72rem] font-bold text-nonveg">
                              {plan.nonVegBoxes} Non-Veg
                            </span>
                          </div>
                        </div>

                        <div className="rounded-xl border border-rose-border bg-blush-50 px-4 py-3.5">
                          <div className="text-[0.72rem] font-bold tracking-wider text-ink-subtle uppercase">
                            Grand Total vs Cap
                          </div>
                          <div className="mt-1 font-serif text-[1.48rem] leading-tight font-bold text-burgundy-950">
                            {inr(plan.grandTotal)}
                          </div>
                          <div className="mt-1 text-[0.77rem] text-ink-muted">
                            Cap {inr(plan.budgetCap)} ·{' '}
                            <strong className={plan.withinBudget ? 'text-veg' : 'text-nonveg'}>
                              {plan.withinBudget
                                ? `${inr(plan.buffer)} buffer`
                                : `${inr(Math.abs(plan.buffer))} over cap`}
                            </strong>
                          </div>
                        </div>

                        <div className="rounded-xl border border-rose-border bg-blush-50 px-4 py-3.5">
                          <div className="text-[0.72rem] font-bold tracking-wider text-ink-subtle uppercase">
                            Actual Cost / Head
                          </div>
                          <div className="mt-1 font-serif text-[1.48rem] leading-tight font-bold text-burgundy-950">
                            ₹{plan.perHeadActual.toFixed(2)}
                          </div>
                          <div className="mt-1 text-[0.77rem] text-ink-muted">
                            vs {inr(plan.budgetPerHead)} target ({plan.utilizationPct}% used)
                          </div>
                        </div>

                        <div className="rounded-xl border border-rose-border bg-blush-50 px-4 py-3.5">
                          <div className="text-[0.72rem] font-bold tracking-wider text-ink-subtle uppercase">
                            Supply Orchestration
                          </div>
                          <div className="mt-1 font-serif text-[1.48rem] leading-tight font-bold text-burgundy-950">
                            {plan.restaurantCount} + 1 Pod
                          </div>
                          <div className="mt-1 text-[0.77rem] text-ink-muted">
                            {plan.restaurantCount === 2 ? 'Split across 2 kitchens' : 'Single kitchen'} + Instamart
                          </div>
                        </div>
                      </div>

                      <div className="mt-3.5 rounded-xl border border-rose-border bg-white px-4 py-3.5">
                        <div className="mb-2 flex items-baseline justify-between gap-2.5 text-[0.82rem] font-semibold text-burgundy-950">
                          <span>Budget Allocation</span>
                          <span className="font-mono">
                            {inr(plan.grandTotal)} / {inr(plan.budgetCap)}
                          </span>
                        </div>
                        <div className="flex h-3 overflow-hidden rounded-full bg-blush-200">
                          <div
                            className={`h-full transition-all duration-250 ${
                              plan.withinBudget ? 'bg-burgundy-900' : 'bg-nonveg'
                            }`}
                            style={{ width: `${foodWidth}%` }}
                          />
                          <div
                            className="h-full bg-im transition-all duration-250"
                            style={{ width: `${imWidth}%` }}
                          />
                        </div>
                        <div className="mt-2 flex flex-wrap justify-between gap-3 text-[0.75rem] text-ink-muted">
                          <span className="inline-flex items-center gap-1.25">
                            <span className="inline-block size-2 rounded-[2px] bg-burgundy-900" />
                            Food MCP: <strong>{inr(plan.foodTotal)}</strong>
                          </span>
                          <span className="inline-flex items-center gap-1.25">
                            <span className="inline-block size-2 rounded-[2px] bg-im" />
                            Instamart MCP: <strong>{inr(plan.instamartTotal)}</strong>
                          </span>
                        </div>
                      </div>

                      <div className="mt-3.5 grid grid-cols-3 gap-2.5 max-lg:grid-cols-1">
                        <div className="rounded-[11px] border border-[#f3c8b2] bg-im-bg px-3 py-2.75">
                          <div className="font-mono text-[0.88rem] font-bold">{plan.schedule.instamartSlot}</div>
                          <div className="mt-0.75 text-[0.76rem] font-bold">Instamart MCP Drop</div>
                          <div className="mt-0.5 text-[0.71rem] opacity-80">Drinks, snacks &amp; disposables (~60 min early)</div>
                        </div>
                        <div className="rounded-[11px] border border-rose-strong bg-blush-100 px-3 py-2.75">
                          <div className="font-mono text-[0.88rem] font-bold">{plan.schedule.foodSlot}</div>
                          <div className="mt-0.75 text-[0.76rem] font-bold">Food MCP Drop</div>
                          <div className="mt-0.5 text-[0.71rem] opacity-80">{plan.headcount} hot meal boxes (~15 min early)</div>
                        </div>
                        <div className="rounded-[11px] border border-burgundy-950 bg-burgundy-950 px-3 py-2.75 text-white">
                          <div className="font-mono text-[0.88rem] font-bold">{plan.schedule.mealBreak}</div>
                          <div className="mt-0.75 text-[0.76rem] font-bold">{plan.input.eventType} Break</div>
                          <div className="mt-0.5 text-[0.71rem] opacity-80">On-time service at drop bay</div>
                        </div>
                      </div>

                      {plan.allergenWarnings?.length > 0 && (
                        <div className="mt-3 flex items-start gap-1.75 rounded-lg bg-warn-bg px-2.5 py-2 text-[0.75rem] font-semibold text-warn-ink">
                          <AlertTriangle size={15} className="mt-0.5 shrink-0" />
                          <div>
                            <strong>Allergen note:</strong> {plan.allergenWarnings.join(' · ')}
                          </div>
                        </div>
                      )}

                      <div className="mt-3.5 flex items-start gap-2.5 rounded-[11px] border-l-4 border-burgundy-800 bg-[#f8eff2] px-3.5 py-3 text-[0.81rem] text-ink">
                        <Sparkles size={16} className="mt-0.5 shrink-0 text-burgundy-900" />
                        <div>
                          <div className="mb-0.5 text-[0.76rem] font-bold text-burgundy-900">
                            AI Mode:{' '}
                            <code className="rounded border border-rose-border bg-white px-1.25 py-0.5 font-mono text-[0.73rem]">
                              {data.aiMode}
                            </code>{' '}
                            ({data.aiModel})
                          </div>
                          {data.aiMessage}
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </section>

            {/* Dual Staged Carts */}
            {foodCart && imCart && (
              <>
                <div className="no-merge-rule my-0.5 flex items-center gap-3 text-[0.76rem] font-bold tracking-[0.05em] text-burgundy-900 uppercase">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-strong bg-blush-200 px-3 py-1.25">
                    <GitFork size={13} />
                    No Fake Cart Merge · Separate MCP Servers · Separate Checkouts
                  </span>
                </div>

                <section className="grid grid-cols-2 items-stretch gap-4.5 max-lg:grid-cols-1">
                  {/* Instamart MCP Cart */}
                  <div className="flex flex-col overflow-hidden rounded-[14px] border border-t-4 border-rose-border border-t-im bg-white shadow-xs">
                    <div className="flex items-start justify-between gap-3 border-b border-blush-200 px-5 py-4">
                      <div>
                        <h3 className="m-0 flex items-center gap-2 text-base font-bold text-burgundy-950">
                          <ShoppingBag size={18} className="text-im" />
                          Instamart MCP Cart
                        </h3>
                        <p className="mt-1 text-[0.8rem] text-ink-muted">
                          <span className="rounded-[5px] border border-rose-border bg-blush-100 px-1.75 py-0.5 font-mono text-[0.71rem] text-burgundy-900">
                            {imCart.endpoint}
                          </span>{' '}
                          · {imCart.store.name}
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-1.25 whitespace-nowrap rounded-lg bg-im-bg px-2.5 py-1 text-[0.74rem] font-bold text-im">
                        <Clock size={13} />
                        {imCart.slot.label}
                      </span>
                    </div>

                    <div className="flex flex-1 flex-col gap-3 px-5 py-4">
                      <div className="text-[0.77rem] text-ink-muted">
                        {imCart.slot.offsetLabel} · {imCart.totalItemsCount} bulk packs across{' '}
                        {imCart.items.length} SKUs (ceil-scaled to {plan.headcount} people)
                      </div>

                      <div className="flex flex-col gap-2">
                        {imCart.items.map((item) => (
                          <div
                            className="flex items-start justify-between gap-3 rounded-[9px] border border-blush-200 bg-blush-50 px-2.75 py-2.25 text-[0.82rem]"
                            key={item.skuId}
                          >
                            <div>
                              <div className="font-semibold text-ink">{item.name}</div>
                              <div className="mt-0.5 font-mono text-[0.73rem] text-ink-muted">
                                {item.quantity} × {item.unitLabel} ({item.unitsCovered} units) · HSN{' '}
                                {item.hsn} · {Math.round(item.gstRate * 100)}% GST · {item.spinId}
                              </div>
                            </div>
                            <div className="whitespace-nowrap font-mono font-bold text-burgundy-950">
                              {inr(item.lineSubtotal)}
                            </div>
                          </div>
                        ))}
                      </div>

                      <div className="mt-auto flex flex-col gap-1.25 rounded-[11px] border border-rose-border bg-blush-100 px-3.5 py-3 text-[0.8rem]">
                        <div className="flex justify-between text-ink-muted">
                          <span>Items Subtotal</span>
                          <span className="font-mono">{inr(imCart.bill.subtotal)}</span>
                        </div>
                        <div className="flex justify-between text-ink-muted">
                          <span>GST (12%–18% SKU-level)</span>
                          <span className="font-mono">{inr(imCart.bill.gst)}</span>
                        </div>
                        <div className="flex justify-between text-ink-muted">
                          <span>Cold-Chain / Handling Fee</span>
                          <span className="font-mono">{inr(imCart.bill.handlingFee)}</span>
                        </div>
                        <div className="flex justify-between text-ink-muted">
                          <span>Delivery Fee</span>
                          <span className="font-mono">
                            {imCart.bill.deliveryFee === 0 ? 'FREE' : inr(imCart.bill.deliveryFee)}
                          </span>
                        </div>
                        <div className="mt-1 flex justify-between border-t border-dashed border-rose-strong pt-1.75 text-[0.96rem] font-bold text-burgundy-950">
                          <span>Instamart Checkout Total</span>
                          <span className="font-mono">{inr(imCart.bill.total)}</span>
                        </div>
                      </div>
                    </div>

                    <ApprovePanel
                      approval={approvals.im}
                      confirmed={confirmed.im}
                      onConfirm={(v) => setConfirmed((c) => ({ ...c, im: v }))}
                      approving={approving.im}
                      onApprove={() => handleApprove('im')}
                      orderLabel={approvals.im?.orderId}
                      checkboxText={
                        <>
                          I reviewed Instamart stock, quantities, and the {imCart.slot.label} slot.
                          Approve this <strong>separate</strong> Instamart MCP checkout.
                        </>
                      }
                      busyLabel="Calling Instamart checkout..."
                      ctaLabel={`Approve & Checkout Instamart · ${inr(imCart.bill.total)}`}
                      buttonClass="bg-linear-to-br from-[#c84b14] to-[#e36224]"
                    />
                  </div>

                  {/* Food MCP Cart */}
                  <div className="flex flex-col overflow-hidden rounded-[14px] border border-t-4 border-rose-border border-t-burgundy-900 bg-white shadow-xs">
                    <div className="flex items-start justify-between gap-3 border-b border-blush-200 px-5 py-4">
                      <div>
                        <h3 className="m-0 flex items-center gap-2 text-base font-bold text-burgundy-950">
                          <UtensilsCrossed size={18} className="text-burgundy-900" />
                          Food MCP Cart
                        </h3>
                        <p className="mt-1 text-[0.8rem] text-ink-muted">
                          <span className="rounded-[5px] border border-rose-border bg-blush-100 px-1.75 py-0.5 font-mono text-[0.71rem] text-burgundy-900">
                            {foodCart.endpoint}
                          </span>{' '}
                          · {foodCart.restaurants.length} partner kitchen(s)
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-1.25 whitespace-nowrap rounded-lg bg-blush-200 px-2.5 py-1 text-[0.74rem] font-bold text-burgundy-900">
                        <Clock size={13} />
                        {foodCart.slot.label}
                      </span>
                    </div>

                    <div className="flex flex-1 flex-col gap-3 px-5 py-4">
                      <div className="text-[0.77rem] text-ink-muted">
                        {foodCart.slot.offsetLabel} · {foodCart.vegBoxes} Veg + {foodCart.nonVegBoxes}{' '}
                        Non-Veg = {foodCart.totalBoxes} sealed meal boxes
                      </div>

                      {foodCart.restaurants.map((rest) => (
                        <div
                          className="flex flex-col gap-2 rounded-[11px] border border-rose-border bg-white p-3"
                          key={rest.restaurantId}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div>
                              <div className="flex items-center gap-1.5 text-[0.87rem] font-bold text-burgundy-950">
                                <Store size={14} className="text-burgundy-800" />
                                {rest.name}
                              </div>
                              <div className="text-[0.73rem] text-ink-muted">
                                {rest.cuisine} · {rest.distanceKm} km · ★ {rest.rating} · {rest.boxCount}{' '}
                                boxes ({rest.vegQty} V / {rest.nonVegQty} NV)
                              </div>
                            </div>
                            <span className="font-mono text-[0.84rem] font-bold">{inr(rest.bill.total)}</span>
                          </div>

                          <div className="flex flex-col gap-2">
                            {rest.items.map((item) => (
                              <div
                                className="flex items-start justify-between gap-3 rounded-[9px] border border-blush-200 bg-blush-50 px-2.75 py-2.25 text-[0.82rem]"
                                key={item.menuItemId}
                              >
                                <div>
                                  <div className="flex items-center gap-1.5 font-semibold text-ink">
                                    {item.isVeg ? (
                                      <span className="grid size-2.75 shrink-0 place-items-center rounded-[2px] border-[1.5px] border-veg">
                                        <span className="size-1.25 rounded-full bg-veg" />
                                      </span>
                                    ) : (
                                      <span className="grid size-2.75 shrink-0 place-items-center rounded-[2px] border-[1.5px] border-nonveg">
                                        <span className="size-0 border-x-[3px] border-b-[5px] border-x-transparent border-b-nonveg" />
                                      </span>
                                    )}
                                    {item.name}
                                  </div>
                                  <div className="mt-0.5 font-mono text-[0.73rem] text-ink-muted">
                                    {item.quantity} boxes × {inr(item.price)} · {item.menuItemId}
                                  </div>
                                </div>
                                <div className="whitespace-nowrap font-mono font-bold text-burgundy-950">
                                  {inr(item.lineSubtotal)}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}

                      <div className="mt-auto flex flex-col gap-1.25 rounded-[11px] border border-rose-border bg-blush-100 px-3.5 py-3 text-[0.8rem]">
                        <div className="flex justify-between text-ink-muted">
                          <span>Meal Boxes Subtotal</span>
                          <span className="font-mono">{inr(foodCart.bill.subtotal)}</span>
                        </div>
                        <div className="flex justify-between text-ink-muted">
                          <span>Bulk Packaging</span>
                          <span className="font-mono">{inr(foodCart.bill.packaging)}</span>
                        </div>
                        <div className="flex justify-between text-ink-muted">
                          <span>Restaurant GST (5% SAC 996331)</span>
                          <span className="font-mono">{inr(foodCart.bill.gst)}</span>
                        </div>
                        <div className="flex justify-between text-ink-muted">
                          <span>Delivery Fee (CAMPUSBULK waiver ≥ ₹5K)</span>
                          <span className="font-mono">
                            {foodCart.bill.deliveryFee === 0 ? 'FREE' : inr(foodCart.bill.deliveryFee)}
                          </span>
                        </div>
                        <div className="mt-1 flex justify-between border-t border-dashed border-rose-strong pt-1.75 text-[0.96rem] font-bold text-burgundy-950">
                          <span>Food MCP Checkout Total</span>
                          <span className="font-mono">{inr(foodCart.bill.total)}</span>
                        </div>
                      </div>
                    </div>

                    <ApprovePanel
                      approval={approvals.food}
                      confirmed={confirmed.food}
                      onConfirm={(v) => setConfirmed((c) => ({ ...c, food: v }))}
                      approving={approving.food}
                      onApprove={() => handleApprove('food')}
                      orderLabel={approvals.food?.orderIds?.join(', ')}
                      checkboxText={
                        <>
                          I verified partner availability, {foodCart.vegBoxes}V/{foodCart.nonVegBoxes}NV
                          split, and the {foodCart.slot.label} slot. Approve this{' '}
                          <strong>separate</strong> Food MCP order.
                        </>
                      }
                      busyLabel="Calling Food place_food_order..."
                      ctaLabel={`Approve & Place Food Order · ${inr(foodCart.bill.total)}`}
                      buttonClass="bg-linear-to-br from-burgundy-900 to-burgundy-700"
                    />
                  </div>
                </section>
              </>
            )}
          </>
        ) : (
          <InvoicePack invoicePack={data?.invoicePack} mcpStatus={health?.mcp} />
        )}
      </main>

      <TraceDrawer open={traceOpen} onClose={() => setTraceOpen(false)} trace={trace} />
    </>
  );
}
