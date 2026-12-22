import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  GitFork,
  Layers,
  Loader2,
  Lock,
  MapPin,
  Receipt,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  Store,
  Terminal,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import TraceDrawer from './components/TraceDrawer.jsx';
import InvoicePack from './components/InvoicePack.jsx';
import { inr, inr2 } from './utils/format.js';

const ALLERGY_OPTIONS = ['peanuts', 'nuts', 'dairy', 'gluten', 'soy', 'egg', 'sesame'];
const SERVER_LABELS = { food: 'Food', im: 'Instamart' };
const VALID_SERVERS = new Set(['food', 'im']);
const EVENT_DEFAULT_NAMES = {
  Hackathon: 'Campus Hackathon',
  Workshop: 'Campus Workshop',
  'Fest Crew': 'Campus Fest Crew',
  'Club Meet': 'Campus Club Meet',
};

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

const PILL_BASE =
  'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-[0.74rem] font-semibold';
const PILL_LIVE = `${PILL_BASE} border-veg-border bg-veg-bg text-veg-ink`;
const PILL_EXPIRING = `${PILL_BASE} border-warn-ink/30 bg-warn-bg text-warn-ink`;
const PILL_EXPIRED = `${PILL_BASE} border-nonveg-border bg-nonveg-bg text-nonveg`;
const PILL_SIM = `${PILL_BASE} border-rose-border bg-blush-100 text-burgundy-900`;
const PILL_NEUTRAL = `${PILL_BASE} border-rose-border bg-white text-ink-muted`;

function formatTokenCountdown(msRemaining) {
  const totalSec = Math.max(0, Math.floor(msRemaining / 1000));
  if (totalSec >= 86400) {
    const days = Math.floor(totalSec / 86400);
    const hrs = Math.floor((totalSec % 86400) / 3600);
    return `${days}d ${hrs}h`;
  }
  if (totalSec >= 3600) {
    const hrs = Math.floor(totalSec / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    return `${hrs}h ${String(mins).padStart(2, '0')}m`;
  }
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
const INPUT_CLS =
  'min-w-0 w-full rounded-[9px] border border-[#a57082] bg-white px-2.5 py-2 text-[0.84rem] outline-hidden focus:border-burgundy-700 focus:ring-3 focus:ring-burgundy-700/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-burgundy-700';

const TABS = [
  { id: 'plan', icon: Sparkles, label: '1. Plan & Dual Carts' },
  { id: 'invoices', icon: Receipt, label: '2. Invoice & Reimbursement Pack' },
];

function sanitizeShortError(value) {
  if (!value) return '';
  return String(value).replace(/\s+/g, ' ').trim().slice(0, 180);
}

async function fetchJson(url, opts = {}, timeoutMs = 20000) {
  const controller = new AbortController();
  let timedOut = false;
  const externalSignal = opts.signal;

  const onExternalAbort = () => controller.abort(externalSignal?.reason);
  if (externalSignal) {
    if (externalSignal.aborted) {
      throw new DOMException('Request aborted', 'AbortError');
    }
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    const res = await fetch(url, { ...opts, signal: controller.signal });
    const contentType = res.headers.get('content-type') || '';
    const isJson = contentType.toLowerCase().includes('application/json');

    if (!res.ok) {
      let body = null;
      if (isJson) {
        try {
          body = await res.json();
        } catch {
          body = null;
        }
      }
      const errMsg =
        body?.error ||
        body?.message ||
        `Request failed (HTTP ${res.status}${res.statusText ? ` ${res.statusText}` : ''})`;
      throw new Error(errMsg);
    }
    if (!isJson) {
      throw new Error(`Unexpected non-JSON response (HTTP ${res.status}).`);
    }
    return await res.json();
  } catch (err) {
    if (timedOut) {
      throw new Error(`Request timed out after ${Math.round(timeoutMs / 1000)}s. Please retry.`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

function validateBudgetPerHead(raw) {
  if (raw === '' || raw == null) {
    return 'Enter a budget per head between ₹50 and ₹1,000.';
  }
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 50 || n > 1000) {
    return 'Budget per head must be between ₹50 and ₹1,000.';
  }
  return '';
}

function sameAllergies(a = [], b = []) {
  const sa = [...a].sort();
  const sb = [...b].sort();
  return sa.length === sb.length && sa.every((val, i) => val === sb[i]);
}

function isPresetMatch(form, preset, { ignoreDropPoint = false } = {}) {
  return (
    form.eventType === preset.eventType &&
    Number(form.headcount) === Number(preset.headcount) &&
    Number(form.budgetPerHead) === Number(preset.budgetPerHead) &&
    Number(form.vegPercent) === Number(preset.vegPercent) &&
    form.targetTime === preset.targetTime &&
    (ignoreDropPoint || form.campusDropPoint === preset.campusDropPoint) &&
    sameAllergies(form.allergies, preset.allergies)
  );
}

function isFormStale(form, planInput) {
  if (!planInput) return false;
  if (form.budgetPerHead === '') return true;
  return !isPresetMatch(form, planInput);
}

function isFallbackApproval(approval) {
  return approval?.status === 'SIMULATED_FALLBACK' || approval?.mode === 'simulated-fallback';
}

function ApprovePanel({
  serverMode,
  approval,
  confirmed,
  onConfirm,
  overBudget,
  overBudgetConfirmed,
  onOverBudgetConfirm,
  approving,
  loading,
  approveError,
  onApprove,
  onModifyPlan,
  checkboxText,
  busyLabel,
  ctaLabel,
  buttonClass,
  orderLabel,
}) {
  const isFallback = isFallbackApproval(approval);
  const modeLabel = isFallback ? 'SIMULATED FALLBACK' : serverMode === 'live' ? 'LIVE' : 'SIMULATED';
  const fallbackErr = sanitizeShortError(approval?.fallbackError);

  return (
    <div className="flex flex-col gap-2.5 border-t border-blush-200 bg-blush-50 px-5 py-3.5">
      {approval?.approved ? (
        <div className="flex flex-col gap-2">
          <div
            role="status"
            className={`flex flex-wrap items-center justify-between gap-2.5 rounded-[10px] border px-3 py-2.5 text-[0.8rem] font-semibold ${
              isFallback
                ? 'border-warn-ink/35 bg-warn-bg text-warn-ink'
                : 'border-veg-border bg-veg-bg text-veg-ink'
            }`}
          >
            <div className="flex flex-col gap-0.5">
              <span className="inline-flex flex-wrap items-center gap-1.5">
                {isFallback ? (
                  <AlertTriangle size={16} aria-hidden="true" className="shrink-0" />
                ) : (
                  <CheckCircle2 size={16} aria-hidden="true" className="shrink-0" />
                )}
                {isFallback
                  ? 'Simulated fallback (live checkout failed)'
                  : `Confirmed (${approval.mode})`}{' '}
                · <code className="font-mono text-[0.73rem]">{orderLabel}</code>
              </span>
              {isFallback && fallbackErr && (
                <span className="text-[0.73rem] font-medium opacity-90">{fallbackErr}</span>
              )}
              {approval.orderIdWarning && (
                <span className="inline-flex items-center gap-1 text-[0.73rem] font-medium text-warn-ink">
                  <AlertTriangle size={12} aria-hidden="true" className="shrink-0" />
                  {approval.orderIdWarning}
                </span>
              )}
            </div>
            <span className="whitespace-nowrap">ETA {approval.scheduledSlot}</span>
          </div>

          <button
            type="button"
            className="w-fit cursor-pointer text-[0.75rem] font-semibold text-burgundy-800 underline underline-offset-2 hover:text-burgundy-950"
            onClick={onModifyPlan}
          >
            Modify / Re-plan
          </button>
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between gap-2">
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[0.68rem] font-bold tracking-wide uppercase ${
                isFallback
                  ? 'border-warn-ink/35 bg-warn-bg text-warn-ink'
                  : serverMode === 'live'
                    ? 'border-veg-border bg-veg-bg text-veg-ink'
                    : 'border-rose-border bg-blush-100 text-burgundy-900'
              }`}
            >
              <span
                aria-hidden="true"
                className={`size-1.5 rounded-full ${
                  isFallback ? 'bg-warn-ink' : serverMode === 'live' ? 'bg-veg' : 'bg-burgundy-700'
                }`}
              />
              {modeLabel}
            </span>
          </div>

          {isFallback && !approveError && (
            <div
              role="alert"
              className="rounded-[9px] border border-warn-ink/35 bg-warn-bg px-3 py-2 text-[0.75rem] font-semibold text-warn-ink"
            >
              Simulated fallback (live checkout failed
              {fallbackErr ? `: ${fallbackErr}` : ' — see JSON-RPC Trace'}). Disconnect MCP in the
              header to test simulated checkout directly.
            </div>
          )}

          {overBudget && (
            <div className="flex flex-col gap-1.5 rounded-[9px] border border-warn-ink/30 bg-warn-bg px-3 py-2 text-[0.75rem] text-warn-ink">
              <span className="inline-flex items-center gap-1.5 font-semibold">
                <AlertTriangle size={14} aria-hidden="true" className="shrink-0" />
                Plan exceeds budget cap. Explicit over-budget approval required.
              </span>
              <label className="flex cursor-pointer items-start gap-2 font-medium">
                <input
                  type="checkbox"
                  className="mt-0.5 accent-warn-ink disabled:cursor-not-allowed"
                  checked={overBudgetConfirmed}
                  disabled={approving || loading}
                  onChange={(e) => onOverBudgetConfirm(e.target.checked)}
                />
                <span>I acknowledge this cart exceeds the target budget cap.</span>
              </label>
            </div>
          )}

          <label className="flex cursor-pointer items-start gap-2 text-[0.77rem] text-ink-muted">
            <input
              type="checkbox"
              className="mt-0.5 accent-burgundy-900 disabled:cursor-not-allowed"
              checked={confirmed}
              disabled={approving || loading}
              onChange={(e) => onConfirm(e.target.checked)}
            />
            <span>{checkboxText}</span>
          </label>

          {approveError && (
            <div
              role="alert"
              className="rounded-[9px] border border-nonveg-border bg-nonveg-bg px-3 py-2 text-[0.75rem] font-semibold text-nonveg"
            >
              {approveError}
            </div>
          )}

          <button
            type="button"
            className={`inline-flex cursor-pointer items-center justify-center gap-2 rounded-[10px] px-4.5 py-2.5 text-[0.86rem] font-bold text-white shadow-xs transition hover:-translate-y-px hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-55 ${buttonClass}`}
            disabled={!confirmed || (overBudget && !overBudgetConfirmed) || approving || loading}
            onClick={onApprove}
          >
            {approving && <Loader2 size={15} className="animate-spin" aria-hidden="true" />}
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
  const [addressSource, setAddressSource] = useState('simulated');
  const [stagingKitchen, setStagingKitchen] = useState(null);
  const [form, setForm] = useState(DEFAULT_FORM);
  const [budgetError, setBudgetError] = useState('');
  const [data, setData] = useState(null);
  const [trace, setTrace] = useState([]);
  const [approvals, setApprovals] = useState({ food: null, im: null });
  const [activeTab, setActiveTab] = useState('plan');
  const [traceOpen, setTraceOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [noticeTone, setNoticeTone] = useState('success');
  const [statusAnnouncement, setStatusAnnouncement] = useState('');
  const [confirmed, setConfirmed] = useState({ im: false, food: false });
  const [overBudgetConfirmed, setOverBudgetConfirmed] = useState({ im: false, food: false });
  const [approving, setApproving] = useState({ im: false, food: false });
  const [approveError, setApproveError] = useState({ im: '', food: '' });
  const [disconnecting, setDisconnecting] = useState({ food: false, im: false });
  const [nowMs, setNowMs] = useState(() => Date.now());
  const refreshAttemptedRef = useRef(new Set());
  const expirySyncedRef = useRef(new Set());

  const hasLiveExpiry = ['food', 'im'].some(
    (srv) => health?.mcp?.[srv]?.mode === 'live' && health?.mcp?.[srv]?.expiresAt,
  );

  useEffect(() => {
    if (!hasLiveExpiry) return undefined;
    setNowMs(Date.now());
    const id = setInterval(() => {
      const now = Date.now();
      setNowMs(now);
      for (const srv of ['food', 'im']) {
        const status = health?.mcp?.[srv];
        if (!status || status.mode !== 'live' || !status.expiresAt) continue;
        const expMs = Date.parse(status.expiresAt);
        if (!Number.isFinite(expMs)) continue;
        const msLeft = expMs - now;
        const key = `${srv}:${status.expiresAt}`;
        if (msLeft <= 15_000 && status.canRefresh && !refreshAttemptedRef.current.has(key)) {
          refreshAttemptedRef.current.add(key);
          fetchJson(`/api/oauth/${srv}/refresh`, { method: 'POST' }, 10000)
            .then((json) => {
              if (json?.mcp) {
                setHealth((h) => (h ? { ...h, mcp: json.mcp } : h));
              }
            })
            .catch(() => {});
        } else if (msLeft <= 0 && !expirySyncedRef.current.has(key)) {
          expirySyncedRef.current.add(key);
          fetchJson('/api/health', {}, 10000)
            .then((h) => setHealth(h))
            .catch(() => {});
        }
      }
    }, 1000);
    return () => clearInterval(id);
  }, [hasLiveExpiry, health?.mcp?.food?.expiresAt, health?.mcp?.im?.expiresAt]);

  const planReqIdRef = useRef(0);
  const planEpochRef = useRef(0);
  const planAbortRef = useRef(null);
  const approveInFlightRef = useRef(new Set());
  const approvalsRef = useRef(approvals);
  approvalsRef.current = approvals;

  const initialQueryRef = useRef(null);
  if (initialQueryRef.current === null) {
    const params = new URLSearchParams(window.location.search);
    initialQueryRef.current = {
      connected: params.get('connected'),
      oauthError: params.get('oauthError'),
    };
  }

  const headerRef = useRef(null);
  const mainRef = useRef(null);
  const traceBtnRef = useRef(null);
  const briefRef = useRef(null);
  const tabRefs = useRef({});

  useEffect(() => {
    for (const el of [headerRef.current, mainRef.current]) {
      if (!el) continue;
      if (traceOpen) {
        el.setAttribute('inert', '');
      } else {
        el.removeAttribute('inert');
      }
    }
  }, [traceOpen]);

  function confirmOverwriteApprovals() {
    const current = approvalsRef.current;
    if (!current.food?.approved && !current.im?.approved) return true;
    return window.confirm(
      'Re-planning will clear your current cart approval(s) and stage fresh carts. Continue?',
    );
  }

  async function generatePlan(payload, usePrompt = false, opts = {}) {
    const { clearError = true, clearNotice = true, skipConfirm = false, signal } = opts;

    const bphErr = validateBudgetPerHead(payload.budgetPerHead);
    if (bphErr) {
      setBudgetError(bphErr);
      return false;
    }
    setBudgetError('');

    if (!skipConfirm && !confirmOverwriteApprovals()) {
      return false;
    }

    if (planAbortRef.current) {
      planAbortRef.current.abort();
    }
    const controller = new AbortController();
    planAbortRef.current = controller;
    const reqId = ++planReqIdRef.current;

    const onExternalAbort = () => controller.abort();
    if (signal) {
      if (signal.aborted) {
        controller.abort();
      } else {
        signal.addEventListener('abort', onExternalAbort, { once: true });
      }
    }

    setLoading(true);
    if (clearError) setError('');
    if (clearNotice) {
      setNotice('');
      setNoticeTone('success');
    }
    setApproveError({ im: '', food: '' });

    try {
      const normalizedPayload = {
        ...payload,
        budgetPerHead: Number(payload.budgetPerHead),
        headcount: Number(payload.headcount),
        vegPercent: Number(payload.vegPercent),
        usePrompt: usePrompt === true,
      };
      const json = await fetchJson(
        '/api/plan',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(normalizedPayload),
          signal: controller.signal,
        },
        60000,
      );
      if (reqId !== planReqIdRef.current) return false;

      planEpochRef.current += 1;
      setData(json);
      setTrace(json.trace || []);
      setApprovals(json.approvals || { food: null, im: null });
      setConfirmed({ im: false, food: false });
      setOverBudgetConfirmed({ im: false, food: false });
      if (json.addresses) setAddresses(json.addresses);
      if (json.addressSource) setAddressSource(json.addressSource);
      if (json.plan?.input) {
        setForm((prev) => ({ ...json.plan.input, prompt: prev.prompt }));
      }
      if (json.mcp) {
        setHealth((h) => (h ? { ...h, mcp: json.mcp } : h));
      }
      if (json.plan) {
        setStatusAnnouncement(
          `Plan updated for ${json.plan.headcount} attendees, grand total ${inr(json.plan.grandTotal)} against ${inr(json.plan.budgetCap)} cap.`,
        );
      }
      return true;
    } catch (err) {
      if (err?.name === 'AbortError' || reqId !== planReqIdRef.current) {
        return false;
      }
      setError(err.message);
      return false;
    } finally {
      if (signal) {
        signal.removeEventListener('abort', onExternalAbort);
      }
      if (!signal?.aborted && reqId === planReqIdRef.current) {
        setLoading(false);
      }
    }
  }

  async function bootstrapApp(signal, initialHasNotice = false, initialHasError = false) {
    setLoading(true);
    if (!initialHasError) setError('');
    try {
      const [h, p] = await Promise.all([
        fetchJson('/api/health', { signal }, 15000),
        fetchJson('/api/preset', { signal }, 15000),
      ]);
      if (signal?.aborted) return;

      setHealth(h);
      const addrList = p.addresses || h.addresses || [];
      const addrSrc = p.addressSource || h.addressSource || 'simulated';
      setAddresses(addrList);
      setAddressSource(addrSrc);
      const validPresets = (Array.isArray(p.presets) ? p.presets : [p.preset]).filter(Boolean);
      setPresets(validPresets.length ? validPresets : [DEFAULT_FORM]);
      const initial = { ...(p.preset || validPresets[0] || DEFAULT_FORM) };
      if (
        addrSrc === 'live' &&
        addrList.length > 0 &&
        !addrList.some((a) => a.addressId === initial.campusDropPoint)
      ) {
        initial.campusDropPoint = addrList[0].addressId;
      }
      setForm(initial);
      setBudgetError('');
      await generatePlan(initial, false, {
        clearError: !initialHasError,
        clearNotice: !initialHasNotice,
        skipConfirm: true,
        signal,
      });
    } catch (err) {
      if (err?.name === 'AbortError' || signal?.aborted) return;
      setLoading(false);
      setError(`Could not reach backend server: ${err.message}`);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    const { connected, oauthError } = initialQueryRef.current || {};
    let hasOAuthNotice = false;
    let hasOAuthError = false;

    if (connected) {
      if (VALID_SERVERS.has(connected)) {
        setNotice(`Connected ${SERVER_LABELS[connected]} MCP via OAuth 2.1 + PKCE.`);
        setNoticeTone('success');
        hasOAuthNotice = true;
      } else {
        setError('Invalid OAuth server returned in callback.');
        hasOAuthError = true;
      }
    } else if (oauthError) {
      setError(`OAuth error: ${oauthError}`);
      hasOAuthError = true;
    }

    if (window.location.search) {
      window.history.replaceState({}, '', '/');
    }

    bootstrapApp(controller.signal, hasOAuthNotice, hasOAuthError);

    return () => {
      controller.abort();
      if (planAbortRef.current) {
        planAbortRef.current.abort();
      }
    };
  }, []);

  async function handleApprove(server, restaurantIndex = null) {
    if (loading || approveInFlightRef.current.has(server)) return;
    approveInFlightRef.current.add(server);
    const epoch = planEpochRef.current;

    setApproving((a) => ({ ...a, [server]: true }));
    setApproveError((prev) => ({ ...prev, [server]: '' }));
    setError('');

    const needsOverBudget = Boolean(data?.plan && !data.plan.withinBudget);

    try {
      const json = await fetchJson(
        `/api/cart/${server}/approve`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            humanConfirmed: true,
            ...(needsOverBudget ? { overBudgetConfirmed: true } : {}),
            ...(restaurantIndex !== null ? { restaurantIndex } : {}),
          }),
        },
        25000,
      );

      if (epoch !== planEpochRef.current) return;

      const approval = {
        ...json.approval,
        fallbackError: json.approval?.fallbackError || json.trace?.[0]?.response?.fallbackError,
      };
      const isFallback = isFallbackApproval(approval);
      const otherServer = server === 'im' ? 'food' : 'im';
      const otherApproved = Boolean(approvalsRef.current[otherServer]?.approved);

      if (json.mcp) {
        setHealth((h) => (h ? { ...h, mcp: json.mcp } : h));
      }
      if (json.approvals && restaurantIndex !== null) {
        setApprovals(json.approvals);
        setConfirmed((c) => ({ ...c, food: false }));
      } else {
        setApprovals((prev) => ({ ...prev, [server]: approval }));
      }
      if (json.mcp) {
        setHealth((h) => (h ? { ...h, mcp: json.mcp } : h));
      }
      setTrace((prev) => [...prev, ...(json.trace || [])]);
      if (json.mcp) setHealth((h) => (h ? { ...h, mcp: json.mcp } : h));
      setData((prev) => {
        if (!prev || !json.invoicePack) return prev;
        const nextFood = json.foodCart ? { foodCart: json.foodCart } : {};
        const nextModes = json.serverModes ? { serverModes: json.serverModes } : {};
        if (!prev.invoicePack) {
          return { ...prev, ...nextFood, ...nextModes, invoicePack: json.invoicePack };
        }
        return {
          ...prev,
          ...nextFood,
          ...nextModes,
          invoicePack: {
            ...prev.invoicePack,
            packMode: json.invoicePack.packMode,
            anySimulated: json.invoicePack.anySimulated,
            ...(server === 'food'
              ? { foodInvoices: json.invoicePack.foodInvoices }
              : { imInvoice: json.invoicePack.imInvoice }),
          },
        };
      });

      const serverName = SERVER_LABELS[server];
      const orderText =
        server === 'im'
          ? approval.orderId || 'ID pending from live MCP'
          : approval.orderIds?.length
            ? approval.orderIds.join(', ')
            : 'IDs pending from live MCP';
      const sepReminder = otherApproved
        ? ''
        : ` ${SERVER_LABELS[otherServer]} checkout remains separate.`;

      if (isFallback) {
        const reason = sanitizeShortError(approval.fallbackError);
        setNoticeTone('warn');
        setNotice(
          `${serverName} checkout fell back to simulated mode (${approval.mode}) · ${orderText}.${reason ? ` Reason: ${reason}` : ''}${sepReminder}`,
        );
      } else {
        setNoticeTone('success');
        setNotice(
          `${serverName} order confirmed (${approval.mode}) · ${orderText} for ${approval.scheduledSlot}.${sepReminder}`,
        );
      }
    } catch (err) {
      if (epoch !== planEpochRef.current) return;
      setApproveError((prev) => ({ ...prev, [server]: err.message }));
      setError(`${SERVER_LABELS[server]} approval failed: ${err.message}`);
    } finally {
      approveInFlightRef.current.delete(server);
      setApproving((a) => ({ ...a, [server]: false }));
    }
  }

  async function handleStageFoodKitchen(index) {
    setStagingKitchen(index);
    setError('');
    try {
      const json = await fetchJson(
        `/api/cart/food/stage/${index}`,
        { method: 'POST' },
        20000,
      );
      if (json.mcp) {
        setHealth((h) => (h ? { ...h, mcp: json.mcp } : h));
      }
      setTrace((prev) => [...prev, ...(json.trace || [])]);
      if (json.foodCart) {
        setData((prev) => (prev ? { ...prev, foodCart: json.foodCart } : prev));
      }
      if (json.toolError) {
        setNotice('');
        setError(`Kitchen ${index + 1} staging error: ${json.toolError}`);
      } else {
        setNoticeTone('success');
        setNotice(`Staged Kitchen ${index + 1} in your live Swiggy Food cart.`);
        setConfirmed((c) => ({ ...c, food: false }));
      }
    } catch (err) {
      setNotice('');
      setError(`Kitchen ${index + 1} staging failed: ${err.message}`);
    } finally {
      setStagingKitchen(null);
    }
  }

  async function handleDisconnect(server) {
    if (!VALID_SERVERS.has(server) || disconnecting[server]) return;
    setDisconnecting((prev) => ({ ...prev, [server]: true }));
    setError('');
    try {
      const json = await fetchJson(`/api/oauth/${server}/disconnect`, { method: 'POST' }, 15000);
      if (json.mcp) setHealth((h) => (h ? { ...h, mcp: json.mcp } : h));
      if (json.addresses) setAddresses(json.addresses);
      if (json.addressSource) setAddressSource(json.addressSource);
      if (json.mcp) {
        setData((prev) =>
          prev
            ? {
                ...prev,
                serverModes: {
                  food: json.mcp.food?.mode || 'simulated',
                  im: json.mcp.im?.mode || 'simulated',
                },
              }
            : prev,
        );
      }
      let nextForm = form;
      if (
        Array.isArray(json.addresses) &&
        json.addresses.length > 0 &&
        !json.addresses.some((a) => a.addressId === form.campusDropPoint)
      ) {
        nextForm = { ...form, campusDropPoint: json.addresses[0].addressId };
        setForm(nextForm);
      }
      setNoticeTone('success');
      setNotice(`Disconnected ${SERVER_LABELS[server]} MCP session; reverted to simulated mode.`);
      await generatePlan(nextForm, false, { clearNotice: false, skipConfirm: true });
    } catch (err) {
      setNotice('');
      setError(`Could not disconnect ${SERVER_LABELS[server]} MCP: ${err.message}`);
    } finally {
      setDisconnecting((prev) => ({ ...prev, [server]: false }));
    }
  }

  function toggleAllergy(a) {
    setForm((prev) => ({
      ...prev,
      allergies: prev.allergies.includes(a)
        ? prev.allergies.filter((x) => x !== a)
        : [...prev.allergies, a],
    }));
  }

  function handleModifyPlan() {
    setActiveTab('plan');
    requestAnimationFrame(() => {
      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
      briefRef.current?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
      document.getElementById('brief-prompt')?.focus({ preventScroll: true });
    });
  }

  function handleTabKeyDown(e, index) {
    let nextIndex = null;
    if (e.key === 'ArrowRight') nextIndex = (index + 1) % TABS.length;
    else if (e.key === 'ArrowLeft') nextIndex = (index - 1 + TABS.length) % TABS.length;
    else if (e.key === 'Home') nextIndex = 0;
    else if (e.key === 'End') nextIndex = TABS.length - 1;
    if (nextIndex === null) return;
    e.preventDefault();
    const nextTab = TABS[nextIndex].id;
    setActiveTab(nextTab);
    tabRefs.current[nextTab]?.focus();
  }

  function handlePresetClick(preset) {
    if (loading || anyApproving) return;
    if (!confirmOverwriteApprovals()) return;
    setActiveTab('plan');
    const keepLiveDrop =
      addressSource === 'live' &&
      addresses.length > 0 &&
      !addresses.some((a) => a.addressId === preset.campusDropPoint);
    const nextPreset = keepLiveDrop
      ? {
          ...preset,
          campusDropPoint: addresses.some((a) => a.addressId === form.campusDropPoint)
            ? form.campusDropPoint
            : addresses[0].addressId,
        }
      : preset;
    setForm(nextPreset);
    setBudgetError('');
    generatePlan(nextPreset, false, { skipConfirm: true });
  }

  const plan = data?.plan;
  const foodCart = data?.foodCart;
  const imCart = data?.imCart;
  const anyApproving = approving.food || approving.im;
  const serverModes = useMemo(
    () => ({
      food: health?.mcp?.food?.mode || data?.serverModes?.food || 'simulated',
      im: health?.mcp?.im?.mode || data?.serverModes?.im || 'simulated',
    }),
    [data?.serverModes?.food, data?.serverModes?.im, health?.mcp?.food?.mode, health?.mcp?.im?.mode],
  );
  const latestImUpdateTrace = [...trace]
    .reverse()
    .find((t) => t.server === 'im' && t.tool === 'update_cart');
  const latestFoodUpdateTrace = [...trace]
    .reverse()
    .find((t) => t.server === 'food' && t.tool === 'update_food_cart');
  const imTraceErr =
    serverModes.im === 'live' && latestImUpdateTrace?.mode === 'simulated-fallback'
      ? latestImUpdateTrace
      : null;
  const foodTraceErr =
    serverModes.food === 'live' && latestFoodUpdateTrace?.mode === 'simulated-fallback'
      ? latestFoodUpdateTrace
      : null;
  const imStageError = imCart?.stageError || imTraceErr?.response?.fallbackError || null;
  const foodStageError =
    foodCart?.stageError ||
    foodCart?.restaurants?.find((r) => r.stageError)?.stageError ||
    foodTraceErr?.response?.fallbackError ||
    null;

  const geminiChecking = !health && !data;
  const isGeminiLive = data?.aiMode
    ? data.aiMode === 'gemini-live'
    : Boolean(health?.gemini?.configured);
  const geminiLabel = geminiChecking ? 'Checking...' : isGeminiLive ? 'Live' : 'Fallback';

  const isOverCap = Boolean(plan && plan.grandTotal > plan.budgetCap);
  const barScale = plan ? (isOverCap ? plan.grandTotal : plan.budgetCap) : 1;
  const foodWidth =
    plan && barScale > 0 ? Math.max(0, Math.min(100, (plan.foodTotal / barScale) * 100)) : 0;
  const imWidth =
    plan && barScale > 0
      ? Math.max(0, Math.min(100 - foodWidth, (plan.instamartTotal / barScale) * 100))
      : 0;
  const capMarkerPct = plan && isOverCap ? (plan.budgetCap / plan.grandTotal) * 100 : null;

  const numericBph = form.budgetPerHead === '' ? 0 : Number(form.budgetPerHead);
  const liveCap = Number.isFinite(numericBph) && numericBph > 0 ? form.headcount * numericBph : null;
  const liveVeg = Math.round((form.headcount * form.vegPercent) / 100);
  const liveNonVeg = form.headcount - liveVeg;
  const staleForm = isFormStale(form, plan?.input);
  const bothApproved = Boolean(approvals.im?.approved && approvals.food?.approved);

  return (
    <>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-burgundy-950 focus:px-4 focus:py-2 focus:text-sm focus:font-bold focus:text-white focus:shadow-lg"
      >
        Skip to main content
      </a>

      <header
        ref={headerRef}
        className="top-0 z-40 border-b border-rose-border bg-blush-50/92 backdrop-blur-md md:sticky print:hidden"
      >
        <div className="mx-auto flex max-w-330 flex-wrap items-center justify-between gap-4 px-5.5 py-3">
          <div className="flex items-center gap-3">
            <div className="grid size-9.5 shrink-0 place-items-center rounded-[11px] bg-linear-to-br from-burgundy-900 to-burgundy-700 text-white shadow-xs">
              <UtensilsCrossed size={19} aria-hidden="true" />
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
            <span className={geminiChecking ? PILL_NEUTRAL : isGeminiLive ? PILL_LIVE : PILL_SIM}>
              <span
                aria-hidden="true"
                className={`size-1.75 rounded-full ${
                  geminiChecking ? 'bg-ink-subtle' : isGeminiLive ? 'bg-veg' : 'bg-burgundy-700'
                }`}
              />
              <Sparkles size={12} aria-hidden="true" />
              Gemini: {geminiLabel}
            </span>

            {['food', 'im'].map((srv) => {
              const checking = !health;
              const status = health?.mcp?.[srv];
              const isLive = status?.mode === 'live';
              const isExpired = !isLive && Boolean(status?.expired);
              const expMs = isLive && status?.expiresAt ? Date.parse(status.expiresAt) : NaN;
              const remainingMs = Number.isFinite(expMs) ? Math.max(0, expMs - nowMs) : null;
              const isExpiringSoon = remainingMs !== null && remainingMs <= 120_000;
              const label = `${SERVER_LABELS[srv]} MCP`;

              let pillClass = PILL_SIM;
              let dotClass = 'bg-burgundy-700';
              let stateText = 'Sim';
              if (checking) {
                pillClass = PILL_NEUTRAL;
                dotClass = 'bg-ink-subtle';
                stateText = 'Checking...';
              } else if (isLive) {
                pillClass = isExpiringSoon ? PILL_EXPIRING : PILL_LIVE;
                dotClass = isExpiringSoon ? 'bg-warn-ink' : 'bg-veg';
                stateText = 'Live';
              } else if (isExpired) {
                pillClass = PILL_EXPIRED;
                dotClass = 'bg-nonveg';
                stateText = 'Expired';
              }

              return (
                <span key={srv} className={pillClass}>
                  <span aria-hidden="true" className={`size-1.75 rounded-full ${dotClass}`} />
                  {label}: {stateText}
                  {isLive && remainingMs !== null && (
                    <span
                      className="font-mono text-[0.7rem] opacity-85"
                      title={`Swiggy OAuth token expires ${new Date(status.expiresAt).toLocaleString('en-IN')}`}
                    >
                      · {formatTokenCountdown(remainingMs)}
                    </span>
                  )}
                  {!checking &&
                    (isLive ? (
                      <button
                        type="button"
                        aria-label={`Disconnect ${label}`}
                        className="ml-0.5 cursor-pointer border-l border-rose-border pl-1.5 text-[0.7rem] font-bold text-burgundy-800 underline underline-offset-2 hover:text-burgundy-950 disabled:cursor-not-allowed disabled:opacity-50"
                        disabled={disconnecting[srv]}
                        onClick={() => handleDisconnect(srv)}
                      >
                        {disconnecting[srv] ? 'Disconnecting...' : 'Disconnect'}
                      </button>
                    ) : isExpired ? (
                      <a
                        className="ml-0.5 border-l border-nonveg-border pl-1.5 text-[0.7rem] font-bold text-nonveg underline underline-offset-2 hover:opacity-80"
                        href={`/api/oauth/${srv}/start`}
                        title={`Your Swiggy ${SERVER_LABELS[srv]} OAuth token expired — click to sign in again`}
                      >
                        Reconnect
                      </a>
                    ) : (
                      <a
                        aria-label={`Connect ${label} via OAuth`}
                        className="ml-0.5 border-l border-rose-border pl-1.5 text-[0.7rem] font-bold text-burgundy-800 underline underline-offset-2 hover:text-burgundy-950"
                        href={`/api/oauth/${srv}/start`}
                        title={`Connect your Swiggy ${SERVER_LABELS[srv]} account via OAuth 2.1 + PKCE`}
                      >
                        Connect
                      </a>
                    ))}
                </span>
              );
            })}

            <button
              ref={traceBtnRef}
              type="button"
              className="inline-flex cursor-pointer items-center gap-1.75 rounded-full border border-burgundy-950 bg-burgundy-900 px-3.25 py-1.75 text-[0.78rem] font-semibold text-white transition hover:-translate-y-px hover:bg-burgundy-950"
              onClick={() => setTraceOpen(true)}
            >
              <Terminal size={14} aria-hidden="true" />
              JSON-RPC Trace
              <span className="rounded-full bg-white/20 px-1.75 py-0.5 font-mono text-[0.7rem]">
                {trace.length}
              </span>
            </button>
          </div>
        </div>
      </header>

      <main
        id="main-content"
        ref={mainRef}
        className="mx-auto flex max-w-330 flex-col gap-5 px-5.5 pt-5 pb-15 print:max-w-full print:p-0"
      >
        <div role="status" aria-live="polite" className="sr-only">
          {statusAnnouncement}
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-start justify-between gap-3 rounded-[10px] border border-nonveg-border bg-nonveg-bg px-3.5 py-2.5 text-[0.83rem] font-semibold text-nonveg print:hidden"
          >
            <span>{error}</span>
            <button
              type="button"
              aria-label="Dismiss error"
              className="shrink-0 cursor-pointer rounded p-0.5 text-nonveg hover:bg-nonveg/10"
              onClick={() => setError('')}
            >
              <X size={15} aria-hidden="true" />
            </button>
          </div>
        )}
        {notice && (
          <div
            role={noticeTone === 'warn' ? 'alert' : 'status'}
            className={`flex items-start justify-between gap-3 rounded-[10px] border px-3.5 py-2.5 text-[0.83rem] font-semibold print:hidden ${
              noticeTone === 'warn'
                ? 'border-warn-ink/35 bg-warn-bg text-warn-ink'
                : 'border-veg-border bg-veg-bg text-veg-ink'
            }`}
          >
            <span>{notice}</span>
            <button
              type="button"
              aria-label="Dismiss notice"
              className={`shrink-0 cursor-pointer rounded p-0.5 ${
                noticeTone === 'warn' ? 'hover:bg-warn-ink/10' : 'hover:bg-veg/10'
              }`}
              onClick={() => setNotice('')}
            >
              <X size={15} aria-hidden="true" />
            </button>
          </div>
        )}

        <section
          aria-label="Campus concierge overview and presets"
          className="grid grid-cols-[1.3fr_1fr] items-center gap-5 rounded-[18px] bg-linear-to-br from-burgundy-950 via-burgundy-900 to-hero-end px-6.5 py-5.5 text-white shadow-[0_8px_24px_rgba(58,9,24,0.12)] max-lg:grid-cols-1 print:hidden"
        >
          <div>
            <span className="inline-flex items-center gap-1.5 text-[0.72rem] font-bold tracking-[0.08em] text-hero-accent uppercase">
              <Layers size={13} aria-hidden="true" />
              One Event Brief · Two Isolated Swiggy MCP Carts · Separate Checkouts
            </span>
            <h1 className="my-1.5 font-serif text-[clamp(1.45rem,2.5vw,2.05rem)] leading-[1.15] font-bold">
              Bulk campus catering, mathematically split &amp; staged in seconds.
            </h1>
            <p className="m-0 max-w-[64ch] text-[0.9rem] text-hero-muted">
              Campus teams normally juggle phone calls, WhatsApp threads, UPI advances, and
              scattered receipts. Only Swiggy combines restaurants, Instamart dark stores, riders,
              and GST invoices under one roof—staging <strong>Instamart</strong> (~60 min early) and{' '}
              <strong>Food</strong> (~15 min before break) as separate manual checkouts with zero
              fake cart merge.
            </p>
          </div>

          <div className="flex flex-col items-end gap-2.5 max-lg:items-start">
            <div className="text-[0.72rem] font-semibold tracking-[0.06em] text-hero-accent uppercase">
              Signature Demo Presets
            </div>
            <div className="flex flex-wrap justify-end gap-2 max-lg:justify-start">
              {presets.filter(Boolean).map((p) => {
                const active = isPresetMatch(form, p, { ignoreDropPoint: addressSource === 'live' });
                return (
                  <button
                    key={`${p.eventType}-${p.headcount}`}
                    type="button"
                    aria-pressed={active}
                    disabled={loading || anyApproving}
                    className={`cursor-pointer rounded-[10px] border px-3.25 py-2 text-[0.78rem] font-semibold transition disabled:cursor-not-allowed disabled:opacity-55 ${
                      active
                        ? 'border-white bg-white text-burgundy-950'
                        : 'border-white/25 bg-white/9 text-white hover:bg-white/18'
                    }`}
                    onClick={() => handlePresetClick(p)}
                  >
                    {p.eventType} · {p.headcount}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
          <div
            role="tablist"
            aria-label="Concierge views"
            className="flex flex-wrap gap-1 rounded-xl border border-rose-border bg-blush-200 p-1 sm:inline-flex"
          >
            {TABS.map(({ id, icon: Icon, label }, idx) => {
              const selected = activeTab === id;
              return (
                <button
                  key={id}
                  id={`tab-${id}`}
                  ref={(el) => {
                    tabRefs.current[id] = el;
                  }}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-controls={`panel-${id}`}
                  tabIndex={selected ? 0 : -1}
                  className={`inline-flex cursor-pointer items-center gap-1.75 rounded-[9px] px-3.75 py-2 text-[0.83rem] font-semibold transition ${
                    selected
                      ? 'bg-white text-burgundy-900 shadow-xs'
                      : 'bg-transparent text-ink-muted hover:text-burgundy-900'
                  }`}
                  onClick={() => setActiveTab(id)}
                  onKeyDown={(e) => handleTabKeyDown(e, idx)}
                >
                  <Icon size={15} aria-hidden="true" />
                  {label}
                </button>
              );
            })}
          </div>

          <div
            className="inline-flex flex-wrap items-center gap-1.75 rounded-xl border border-dashed border-rose-strong bg-white px-3 py-1.75 text-left text-[0.74rem] font-semibold text-ink-muted sm:rounded-full"
            aria-label="Roadmap feature: Club Credit and Treasurer Approval Link stops UPI cash-fronting in Phase 2"
          >
            <Lock size={13} aria-hidden="true" className="shrink-0" />
            <span>Club Credit / Treasurer Approval Link · Phase 2</span>
            <span className="font-normal text-ink-subtle">(stops UPI cash-fronting)</span>
          </div>
        </div>

        {activeTab === 'plan' ? (
          <div
            role="tabpanel"
            id="panel-plan"
            aria-labelledby="tab-plan"
            className="flex flex-col gap-5"
          >
            <section
              ref={briefRef}
              aria-label="Organiser brief and deterministic concierge plan"
              className="grid grid-cols-[1.08fr_1.2fr] items-start gap-4.5 max-lg:grid-cols-1"
            >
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
                <form
                  className="p-5"
                  noValidate
                  onSubmit={(e) => {
                    e.preventDefault();
                    generatePlan(form, false);
                  }}
                >
                  <label
                    htmlFor="brief-prompt"
                    className="mb-1.25 block text-[0.75rem] font-bold text-ink-muted"
                  >
                    Natural-language event brief
                  </label>
                  <textarea
                    id="brief-prompt"
                    maxLength={600}
                    aria-describedby="brief-prompt-help"
                    className="min-h-20.5 w-full resize-y rounded-[11px] border border-[#a57082] bg-blush-50 px-3.5 py-3 text-[0.88rem] outline-hidden focus:border-burgundy-700 focus:ring-3 focus:ring-burgundy-700/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-burgundy-700"
                    value={form.prompt}
                    onChange={(e) => setForm((prev) => ({ ...prev, prompt: e.target.value }))}
                    placeholder="e.g., 150-person hackathon at Main Audi before 1 PM, ₹200/head cap, 70:30 veg/non-veg, peanut-free..."
                  />
                  <div
                    id="brief-prompt-help"
                    className="mt-1 flex justify-between gap-2 text-[0.7rem] text-ink-subtle"
                  >
                    <span>Click &ldquo;Parse Prompt with Copilot&rdquo; to apply text changes.</span>
                    <span className="font-mono">{form.prompt.length}/600</span>
                  </div>

                  <div className="mt-3.5 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="flex flex-col gap-1.25">
                      <label
                        htmlFor="brief-event-type"
                        className="text-[0.75rem] font-bold text-ink-muted"
                      >
                        Event Type
                      </label>
                      <select
                        id="brief-event-type"
                        className={INPUT_CLS}
                        value={form.eventType}
                        onChange={(e) => {
                          const nextType = e.target.value;
                          setForm((prev) => ({
                            ...prev,
                            eventType: nextType,
                            eventName: EVENT_DEFAULT_NAMES[nextType] || `Campus ${nextType}`,
                          }));
                        }}
                      >
                        <option>Hackathon</option>
                        <option>Workshop</option>
                        <option>Fest Crew</option>
                        <option>Club Meet</option>
                      </select>
                    </div>

                    <div className="flex flex-col gap-1.25">
                      <label
                        htmlFor="brief-target-time"
                        className="text-[0.75rem] font-bold text-ink-muted"
                      >
                        Target Meal Break
                      </label>
                      <input
                        id="brief-target-time"
                        className={INPUT_CLS}
                        type="time"
                        value={form.targetTime}
                        onChange={(e) =>
                          setForm((prev) => ({ ...prev, targetTime: e.target.value }))
                        }
                      />
                    </div>

                    <div className="flex flex-col gap-1.25">
                      <label
                        htmlFor="brief-headcount"
                        className="flex items-center justify-between text-[0.75rem] font-bold text-ink-muted"
                      >
                        <span>Headcount</span>
                        <span
                          id="brief-headcount-out"
                          className="font-mono font-semibold text-burgundy-900"
                        >
                          {form.headcount} ppl
                        </span>
                      </label>
                      <input
                        id="brief-headcount"
                        className="w-full accent-burgundy-800"
                        type="range"
                        min="30"
                        max="300"
                        step="1"
                        aria-describedby="brief-headcount-out"
                        aria-valuetext={`${form.headcount} attendees`}
                        value={form.headcount}
                        onChange={(e) =>
                          setForm((prev) => ({ ...prev, headcount: Number(e.target.value) }))
                        }
                      />
                    </div>

                    <div className="flex flex-col gap-1.25">
                      <label
                        htmlFor="brief-budget-per-head"
                        className="flex items-center justify-between text-[0.75rem] font-bold text-ink-muted"
                      >
                        <span>Budget / Head</span>
                        <span
                          id="brief-budget-out"
                          className="font-mono font-semibold text-burgundy-900"
                        >
                          {liveCap !== null ? `${inr(liveCap)} cap` : '—'}
                        </span>
                      </label>
                      <input
                        id="brief-budget-per-head"
                        className={INPUT_CLS}
                        type="number"
                        min="50"
                        max="1000"
                        step="10"
                        aria-invalid={Boolean(budgetError)}
                        aria-describedby={
                          budgetError ? 'brief-budget-out brief-budget-err' : 'brief-budget-out'
                        }
                        value={form.budgetPerHead}
                        onChange={(e) => {
                          const raw = e.target.value;
                          setForm((prev) => ({
                            ...prev,
                            budgetPerHead: raw === '' ? '' : Number(raw),
                          }));
                          if (budgetError && !validateBudgetPerHead(raw)) {
                            setBudgetError('');
                          }
                        }}
                        onBlur={(e) => setBudgetError(validateBudgetPerHead(e.target.value))}
                      />
                      {budgetError && (
                        <span
                          id="brief-budget-err"
                          role="alert"
                          className="text-[0.72rem] font-semibold text-nonveg"
                        >
                          {budgetError}
                        </span>
                      )}
                    </div>

                    <div className="col-span-full flex flex-col gap-1.25">
                      <label
                        htmlFor="brief-veg-percent"
                        className="flex items-center justify-between gap-2 text-[0.75rem] font-bold text-ink-muted"
                      >
                        <span>Veg / Non-Veg Split</span>
                        <span
                          id="brief-veg-out"
                          className="font-mono font-semibold text-burgundy-900"
                        >
                          {form.vegPercent}% veg ({liveVeg} V / {liveNonVeg} NV)
                        </span>
                      </label>
                      <input
                        id="brief-veg-percent"
                        className="w-full accent-burgundy-800"
                        type="range"
                        min="0"
                        max="100"
                        step="1"
                        aria-describedby="brief-veg-out"
                        aria-valuetext={`${form.vegPercent}% veg (${liveVeg} veg and ${liveNonVeg} non-veg boxes)`}
                        value={form.vegPercent}
                        onChange={(e) =>
                          setForm((prev) => ({ ...prev, vegPercent: Number(e.target.value) }))
                        }
                      />
                    </div>

                    <div className="col-span-full flex flex-col gap-1.25">
                      <label
                        htmlFor="brief-drop-point"
                        className="flex flex-wrap items-center justify-between gap-2 text-[0.75rem] font-bold text-ink-muted"
                      >
                        <span className="inline-flex items-center gap-1.25">
                          <MapPin size={13} aria-hidden="true" /> Campus Drop Point
                        </span>
                        {addressSource === 'live' ? (
                          <span className="rounded-full bg-veg-bg px-2 py-0.5 text-[0.68rem] font-bold text-veg">
                            Live Swiggy Addresses
                          </span>
                        ) : addressSource === 'live-empty' ? (
                          <span className="rounded-full bg-warn-bg px-2 py-0.5 text-[0.68rem] font-semibold text-warn-ink">
                            0 saved Swiggy addresses · using campus lat/lng
                          </span>
                        ) : (
                          <span className="text-[0.68rem] font-medium text-ink-subtle">
                            Simulated
                          </span>
                        )}
                      </label>
                      <select
                        id="brief-drop-point"
                        className={INPUT_CLS}
                        value={form.campusDropPoint}
                        onChange={(e) =>
                          setForm((prev) => ({ ...prev, campusDropPoint: e.target.value }))
                        }
                      >
                        {addresses.length === 0 ? (
                          <option value="">No campus drop points available</option>
                        ) : (
                          addresses.map((a) => (
                            <option key={a.addressId} value={a.addressId}>
                              {a.label} — {a.line}
                            </option>
                          ))
                        )}
                      </select>
                    </div>

                    <fieldset className="col-span-full m-0 border-0 p-0">
                      <legend className="mb-1.25 text-[0.75rem] font-bold text-ink-muted">
                        Allergies / Exclusions
                      </legend>
                      <div className="flex flex-wrap gap-1.5">
                        {ALLERGY_OPTIONS.map((a) => {
                          const active = form.allergies.includes(a);
                          return (
                            <button
                              key={a}
                              type="button"
                              aria-pressed={active}
                              className={`cursor-pointer rounded-full border px-2.5 py-1 text-[0.74rem] font-semibold transition ${
                                active
                                  ? 'border-burgundy-900 bg-burgundy-900 text-white'
                                  : 'border-rose-border bg-white text-ink-muted hover:bg-blush-100'
                              }`}
                              onClick={() => toggleAllergy(a)}
                            >
                              no {a}
                            </button>
                          );
                        })}
                      </div>
                    </fieldset>
                  </div>

                  {staleForm && (
                    <div
                      role="status"
                      className="mt-3 rounded-[9px] border border-warn-ink/30 bg-warn-bg px-3 py-2 text-[0.74rem] font-medium text-warn-ink"
                    >
                      Inputs changed since the staged plan — click <strong>Update Plan</strong> to
                      recompute both carts.
                    </div>
                  )}

                  <div className="mt-4 flex flex-wrap gap-2.5">
                    <button
                      type="submit"
                      className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-[10px] bg-linear-to-br from-burgundy-900 to-burgundy-700 px-4.5 py-2.5 text-[0.86rem] font-bold text-white shadow-xs transition hover:-translate-y-px hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-55"
                      disabled={loading || anyApproving || Boolean(budgetError)}
                    >
                      <RefreshCw
                        size={15}
                        aria-hidden="true"
                        className={loading ? 'animate-spin' : ''}
                      />
                      {loading ? 'Staging Dual Carts...' : 'Update Plan'}
                    </button>
                    <button
                      type="button"
                      className="inline-flex cursor-pointer items-center justify-center gap-1.75 rounded-[10px] border border-rose-strong bg-blush-50 px-3.75 py-2.5 text-[0.83rem] font-semibold text-burgundy-900 transition hover:bg-blush-200 disabled:cursor-not-allowed disabled:opacity-55"
                      disabled={loading || anyApproving || Boolean(budgetError)}
                      onClick={() => generatePlan(form, true)}
                    >
                      <Sparkles size={15} aria-hidden="true" />
                      Parse Prompt with Copilot
                    </button>
                  </div>
                  <p className="mt-2 mb-0 text-[0.71rem] text-ink-subtle">
                    Update Plan uses structured controls directly (
                    {isGeminiLive ? 'Gemini narrates tool results' : 'deterministic fallback'});
                    Parse Prompt sends the free-text brief above.
                  </p>
                </form>
              </div>

              {/* Deterministic Summary Panel */}
              <div
                aria-busy={loading}
                className="rounded-[14px] border border-rose-border bg-white shadow-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-blush-200 px-5 py-4">
                  <div>
                    <h2 className="m-0 text-base font-bold text-burgundy-950">
                      Deterministic Concierge Plan
                    </h2>
                    <p className="mt-0.5 text-[0.8rem] text-ink-muted">
                      All quantities, splits &amp; GST totals computed in backend code — never by
                      the LLM
                    </p>
                  </div>
                  {plan && (
                    <div className="flex flex-col items-end gap-0.5 max-sm:items-start">
                      <span className={PILL_SIM}>{plan.tier.toUpperCase()} TIER</span>
                      <span className="text-[0.68rem] text-ink-subtle">
                        Auto-selected from budget &amp; headcount
                      </span>
                    </div>
                  )}
                </div>
                <div className="p-5">
                  {!plan ? (
                    !loading ? (
                      <div className="flex flex-col items-start gap-3 rounded-xl border border-nonveg-border bg-nonveg-bg p-4 text-sm text-nonveg">
                        <p className="m-0 font-semibold">
                          {error || 'Could not load the signature hackathon plan. Please retry.'}
                        </p>
                        <button
                          type="button"
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-[9px] bg-burgundy-900 px-3.5 py-2 text-[0.8rem] font-bold text-white hover:bg-burgundy-950"
                          onClick={() => bootstrapApp(undefined, false, false)}
                        >
                          <RefreshCw size={14} aria-hidden="true" />
                          Retry
                        </button>
                      </div>
                    ) : (
                      <p className="text-ink-muted">Loading signature hackathon plan...</p>
                    )
                  ) : (
                    <>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="rounded-xl border border-rose-border bg-blush-50 px-4 py-3.5">
                          <div className="text-[0.72rem] font-bold tracking-wider text-ink-subtle uppercase">
                            Meal Box Split
                          </div>
                          <div className="mt-1 font-serif text-[1.48rem] leading-tight font-bold text-burgundy-950">
                            {plan.headcount} {plan.headcount === 1 ? 'box' : 'boxes'}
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
                            {inr2(plan.perHeadActual)}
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
                            {plan.restaurantCount}{' '}
                            {plan.restaurantCount === 1 ? 'Kitchen' : 'Kitchens'} + 1 Store
                          </div>
                          <div className="mt-1 text-[0.77rem] text-ink-muted">
                            {plan.restaurantCount === 2 ? 'Split across 2 kitchens' : 'Single kitchen'} + Instamart
                          </div>
                        </div>
                      </div>

                      <div className="mt-3.5 rounded-xl border border-rose-border bg-white px-4 py-3.5">
                        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2.5 text-[0.82rem] font-semibold text-burgundy-950">
                          <span className="inline-flex items-center gap-2">
                            Budget Allocation
                            {isOverCap && (
                              <span className="rounded-full bg-nonveg-bg px-2 py-0.5 text-[0.68rem] font-bold text-nonveg">
                                Over cap
                              </span>
                            )}
                          </span>
                          <span className="font-mono">
                            {inr(plan.grandTotal)} / {inr(plan.budgetCap)}
                          </span>
                        </div>
                        <div
                          role="progressbar"
                          aria-label="Budget allocation"
                          aria-valuemin={0}
                          aria-valuemax={plan.budgetCap}
                          aria-valuenow={Math.min(plan.grandTotal, plan.budgetCap)}
                          aria-valuetext={`${inr(plan.grandTotal)} of ${inr(plan.budgetCap)} budget (${plan.utilizationPct}% used${isOverCap ? ', over cap' : ''})`}
                          className="relative flex h-3 overflow-visible rounded-full bg-blush-200"
                        >
                          <div className="flex h-full w-full overflow-hidden rounded-full">
                            <div
                              className={`h-full transition-all duration-250 ${
                                isOverCap ? 'bg-nonveg' : 'bg-burgundy-900'
                              }`}
                              style={{ width: `${foodWidth}%` }}
                            />
                            <div
                              className="h-full bg-im transition-all duration-250"
                              style={{ width: `${imWidth}%` }}
                            />
                          </div>
                          {capMarkerPct !== null && (
                            <span
                              aria-hidden="true"
                              title={`Budget cap: ${inr(plan.budgetCap)}`}
                              className="absolute -top-1 -bottom-1 w-0.5 rounded-full bg-burgundy-950"
                              style={{ left: `${Math.min(99, Math.max(1, capMarkerPct))}%` }}
                            />
                          )}
                        </div>
                        <div className="mt-2 flex flex-wrap justify-between gap-3 text-[0.75rem] text-ink-muted">
                          <span className="inline-flex items-center gap-1.25">
                            <span
                              aria-hidden="true"
                              className={`inline-block size-2 rounded-[2px] ${
                                isOverCap ? 'bg-nonveg' : 'bg-burgundy-900'
                              }`}
                            />
                            Food MCP: <strong>{inr(plan.foodTotal)}</strong>
                          </span>
                          <span className="inline-flex items-center gap-1.25">
                            <span
                              aria-hidden="true"
                              className="inline-block size-2 rounded-[2px] bg-im"
                            />
                            Instamart MCP: <strong>{inr(plan.instamartTotal)}</strong>
                          </span>
                        </div>
                      </div>

                      {plan.includesSnackCrates === false && (
                        <div
                          role="status"
                          className="mt-3 flex items-start gap-1.75 rounded-lg border border-warn-ink/25 bg-warn-bg px-2.5 py-2 text-[0.75rem] font-semibold text-warn-ink"
                        >
                          <AlertTriangle
                            size={15}
                            aria-hidden="true"
                            className="mt-0.5 shrink-0"
                          />
                          <div>
                            Juice &amp; snack crates were trimmed from Instamart to stay closer to
                            your budget cap (water, cups, plates &amp; cutlery remain staged).
                          </div>
                        </div>
                      )}

                      <div className="mt-3.5 grid grid-cols-3 gap-2.5 max-lg:grid-cols-1">
                        <div className="rounded-[11px] border border-im-border bg-im-bg px-3 py-2.75">
                          <div className="font-mono text-[0.88rem] font-bold">
                            {plan.schedule.instamartSlot}
                          </div>
                          <div className="mt-0.75 text-[0.76rem] font-bold">Instamart MCP Drop</div>
                          <div className="mt-0.5 text-[0.71rem] opacity-80">
                            Drinks, snacks &amp; disposables (~60 min early)
                          </div>
                        </div>
                        <div className="rounded-[11px] border border-rose-strong bg-blush-100 px-3 py-2.75">
                          <div className="font-mono text-[0.88rem] font-bold">
                            {plan.schedule.foodSlot}
                          </div>
                          <div className="mt-0.75 text-[0.76rem] font-bold">Food MCP Drop</div>
                          <div className="mt-0.5 text-[0.71rem] opacity-80">
                            {plan.headcount} hot meal boxes (~15 min early)
                          </div>
                        </div>
                        <div className="rounded-[11px] border border-burgundy-950 bg-burgundy-950 px-3 py-2.75 text-white">
                          <div className="font-mono text-[0.88rem] font-bold">
                            {plan.schedule.mealBreak}
                          </div>
                          <div className="mt-0.75 text-[0.76rem] font-bold">
                            {plan.input.eventType} Break
                          </div>
                          <div className="mt-0.5 text-[0.71rem] opacity-80">
                            On-time service at drop bay
                          </div>
                        </div>
                      </div>

                      {plan.allergenWarnings?.length > 0 ? (
                        <div
                          role="alert"
                          className="mt-3 flex items-start gap-1.75 rounded-lg bg-warn-bg px-2.5 py-2 text-[0.75rem] font-semibold text-warn-ink"
                        >
                          <AlertTriangle
                            size={15}
                            aria-hidden="true"
                            className="mt-0.5 shrink-0"
                          />
                          <div>
                            <strong>Allergen note:</strong> {plan.allergenWarnings.join(' · ')}
                          </div>
                        </div>
                      ) : (
                        plan.input?.allergies?.length > 0 && (
                          <div
                            role="status"
                            className="mt-3 flex items-start gap-1.75 rounded-lg border border-veg-border bg-veg-bg px-2.5 py-2 text-[0.75rem] font-semibold text-veg-ink"
                          >
                            <CheckCircle2
                              size={15}
                              aria-hidden="true"
                              className="mt-0.5 shrink-0"
                            />
                            <div>
                              0 mock-catalog matches for {plan.input.allergies.join(', ')} — verify
                              live kitchen allergens before dispatch.
                            </div>
                          </div>
                        )
                      )}

                      <div className="mt-3.5 flex items-start gap-2.5 rounded-[11px] border-l-4 border-burgundy-800 bg-ai-bg px-3.5 py-3 text-[0.81rem] text-ink">
                        <Sparkles
                          size={16}
                          aria-hidden="true"
                          className="mt-0.5 shrink-0 text-burgundy-900"
                        />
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
                <div className="no-merge-rule my-0.5 flex items-center gap-3 text-center text-[0.76rem] font-bold tracking-[0.05em] text-burgundy-900 uppercase">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-strong bg-blush-200 px-3 py-1.25">
                    <GitFork size={13} aria-hidden="true" className="shrink-0" />
                    No Fake Cart Merge · Separate MCP Servers · Separate Checkouts
                  </span>
                </div>

                <h2 className="sr-only">Staged Dual MCP Carts</h2>
                <section
                  aria-label="Staged dual MCP carts"
                  className="grid grid-cols-2 items-stretch gap-4.5 max-lg:grid-cols-1"
                >
                  {/* Instamart MCP Cart */}
                  <div className="flex flex-col overflow-hidden rounded-[14px] border border-t-4 border-rose-border border-t-im bg-white shadow-xs">
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-blush-200 px-5 py-4">
                      <div className="min-w-0">
                        <h3 className="m-0 flex items-center gap-2 text-base font-bold text-burgundy-950">
                          <ShoppingBag size={18} aria-hidden="true" className="shrink-0 text-im" />
                          Instamart MCP Cart
                        </h3>
                        <p className="mt-1 flex flex-wrap items-center gap-1 text-[0.8rem] text-ink-muted">
                          <span className="min-w-0 break-all rounded-[5px] border border-rose-border bg-blush-100 px-1.75 py-0.5 font-mono text-[0.71rem] text-burgundy-900">
                            {imCart.endpoint}
                          </span>
                          <span>· {imCart.store.name}</span>
                        </p>
                      </div>
                      <span className="inline-flex shrink-0 items-center gap-1.25 whitespace-nowrap rounded-lg bg-im-bg px-2.5 py-1 text-[0.74rem] font-bold text-im-ink">
                        <Clock size={13} aria-hidden="true" />
                        {imCart.slot.label}
                      </span>
                    </div>

                    <div className="flex flex-1 flex-col gap-3 px-5 py-4">
                      <div className="text-[0.77rem] text-ink-muted">
                        {imCart.slot.offsetLabel} · {imCart.totalItemsCount} bulk packs across{' '}
                        {imCart.items.length} SKUs (ceil-scaled to {plan.headcount} people)
                      </div>

                      {imStageError && (
                        <div
                          role="alert"
                          className="flex items-start justify-between gap-2 rounded-[9px] border border-nonveg-border bg-nonveg-bg px-3 py-2 text-[0.76rem] font-semibold text-nonveg"
                        >
                          <span className="flex items-start gap-1.5">
                            <AlertTriangle size={14} aria-hidden="true" className="mt-0.5 shrink-0" />
                            <span>Live Instamart cart staging failed: {imStageError}</span>
                          </span>
                          <button
                            type="button"
                            className="shrink-0 cursor-pointer underline underline-offset-2"
                            onClick={() => setTraceOpen(true)}
                          >
                            View Trace
                          </button>
                        </div>
                      )}

                      <div className="flex flex-col gap-2">
                        {imCart.dataSource === 'live' && imCart.stageStatus === 'staged' && !imStageError && (
                          <div className="rounded-[9px] border border-veg-border bg-veg-bg px-3 py-1.5 text-[0.74rem] font-semibold text-veg-ink">
                            Live Swiggy Instamart cart synced
                            {imCart.liveSwiggyCart?.stagedTotal > 0
                              ? ` · Swiggy To Pay: ${inr(imCart.liveSwiggyCart.stagedTotal)}`
                              : '.'}
                          </div>
                        )}
                        {imCart.items.map((item) => (
                          <div
                            className="flex items-start justify-between gap-3 rounded-[9px] border border-blush-200 bg-blush-50 px-2.75 py-2.25 text-[0.82rem]"
                            key={item.skuId || item.spinId}
                          >
                            <div className="min-w-0">
                              <div className="font-semibold text-ink">{item.name}</div>
                              <div className="mt-0.5 font-mono text-[0.73rem] text-ink-muted">
                                {item.quantity} {item.unitLabel} × {inr(item.unitPrice)} (
                                {item.unitsCovered} units) · HSN {item.hsn} ·{' '}
                                {Math.round(item.gstRate * 100)}% GST
                                <span className="ml-1.5 text-[0.68rem] text-ink-subtle">
                                  · {item.spinId}
                                </span>
                              </div>
                              {item.plannedQuantity && item.plannedQuantity > item.quantity && (
                                <div className="mt-0.5 text-[0.71rem] font-semibold text-warn-ink">
                                  Planned {item.plannedQuantity} → Staged {item.quantity} in Swiggy
                                  {item.reducedReason
                                    ? ` (${item.reducedReason})`
                                    : ' (dark-store stock/order limit)'}
                                </div>
                              )}
                            </div>
                            <div className="shrink-0 whitespace-nowrap font-mono font-bold text-burgundy-950">
                              {inr(item.lineSubtotal)}
                            </div>
                          </div>
                        ))}
                      </div>

                      <div className="mt-auto flex flex-col gap-1.25 rounded-[11px] border border-rose-border bg-blush-100 px-3.5 py-3 text-[0.8rem]">
                        <div className="flex justify-between gap-3 text-ink-muted">
                          <span>Items Subtotal</span>
                          <span className="shrink-0 font-mono">{inr(imCart.bill.subtotal)}</span>
                        </div>
                        <div className="flex justify-between gap-3 text-ink-muted">
                          <span>
                            {imCart.bill.gstIncludedInMrp
                              ? 'Taxes (incl. in MRP)'
                              : 'GST (12%–18% SKU-level)'}
                          </span>
                          <span className="shrink-0 font-mono">
                            {imCart.bill.gstIncludedInMrp ? 'Incl.' : inr(imCart.bill.gst)}
                          </span>
                        </div>
                        {!imCart.bill.gstIncludedInMrp && (
                          <div className="flex justify-between gap-3 pl-2 text-[0.73rem] text-ink-subtle">
                            <span>CGST / SGST split (50% / 50%)</span>
                            <span className="shrink-0 font-mono">
                              {inr2(imCart.bill.cgst)} + {inr2(imCart.bill.sgst)}
                            </span>
                          </div>
                        )}
                        <div className="flex justify-between gap-3 text-ink-muted">
                          <span>Cold-Chain / Handling Fee</span>
                          <span className="shrink-0 font-mono">{inr(imCart.bill.handlingFee)}</span>
                        </div>
                        <div className="flex justify-between gap-3 text-ink-muted">
                          <span>
                            {imCart.dataSource === 'live'
                              ? 'Delivery Fee (Swiggy live)'
                              : 'Delivery Fee (free ≥ ₹999)'}
                          </span>
                          <span className="shrink-0 font-mono">
                            {imCart.bill.deliveryFee === 0 ? 'FREE' : inr(imCart.bill.deliveryFee)}
                          </span>
                        </div>
                        <div className="mt-1 flex justify-between gap-3 border-t border-dashed border-rose-strong pt-1.75 text-[0.96rem] font-bold text-burgundy-950">
                          <span>Instamart Checkout Total</span>
                          <span className="shrink-0 font-mono">{inr(imCart.bill.total)}</span>
                        </div>
                      </div>
                    </div>

                    <ApprovePanel
                      serverMode={
                        imCart.dataSource !== 'live' && serverModes.im === 'live'
                          ? 'simulated-fallback'
                          : serverModes.im
                      }
                      approval={approvals.im}
                      confirmed={confirmed.im}
                      onConfirm={(v) => setConfirmed((c) => ({ ...c, im: v }))}
                      overBudget={!plan.withinBudget}
                      overBudgetConfirmed={overBudgetConfirmed.im}
                      onOverBudgetConfirm={(v) =>
                        setOverBudgetConfirmed((prev) => ({ ...prev, im: v }))
                      }
                      approving={approving.im}
                      loading={loading}
                      approveError={approveError.im}
                      onApprove={() => handleApprove('im')}
                      onModifyPlan={handleModifyPlan}
                      orderLabel={approvals.im?.orderId || 'ID pending from live MCP'}
                      checkboxText={
                        <>
                          I reviewed Instamart stock, quantities, and the {imCart.slot.label} slot.
                          Approve this <strong>separate</strong> Instamart MCP checkout.
                        </>
                      }
                      busyLabel="Calling Instamart checkout..."
                      ctaLabel={`Approve & Checkout Instamart · ${inr(imCart.bill.total)}`}
                      buttonClass="bg-linear-to-br from-im-deep to-im"
                    />
                  </div>

                  {/* Food MCP Cart */}
                  <div className="flex flex-col overflow-hidden rounded-[14px] border border-t-4 border-rose-border border-t-burgundy-900 bg-white shadow-xs">
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-blush-200 px-5 py-4">
                      <div className="min-w-0">
                        <h3 className="m-0 flex items-center gap-2 text-base font-bold text-burgundy-950">
                          <UtensilsCrossed
                            size={18}
                            aria-hidden="true"
                            className="shrink-0 text-burgundy-900"
                          />
                          Food MCP Cart
                        </h3>
                        <p className="mt-1 flex flex-wrap items-center gap-1 text-[0.8rem] text-ink-muted">
                          <span className="min-w-0 break-all rounded-[5px] border border-rose-border bg-blush-100 px-1.75 py-0.5 font-mono text-[0.71rem] text-burgundy-900">
                            {foodCart.endpoint}
                          </span>
                          <span>· {foodCart.restaurants.length} partner kitchen(s)</span>
                        </p>
                      </div>
                      <span className="inline-flex shrink-0 items-center gap-1.25 whitespace-nowrap rounded-lg bg-blush-200 px-2.5 py-1 text-[0.74rem] font-bold text-burgundy-900">
                        <Clock size={13} aria-hidden="true" />
                        {foodCart.slot.label}
                      </span>
                    </div>

                    <div className="flex flex-1 flex-col gap-3 px-5 py-4">
                      <div className="text-[0.77rem] text-ink-muted">
                        {foodCart.slot.offsetLabel} · {foodCart.vegBoxes} Veg +{' '}
                        {foodCart.nonVegBoxes} Non-Veg = {foodCart.totalBoxes} sealed meal{' '}
                        {foodCart.totalBoxes === 1 ? 'box' : 'boxes'}
                      </div>

                      {foodStageError && (
                        <div
                          role="alert"
                          className="flex items-start justify-between gap-2 rounded-[9px] border border-nonveg-border bg-nonveg-bg px-3 py-2 text-[0.76rem] font-semibold text-nonveg"
                        >
                          <span className="flex items-start gap-1.5">
                            <AlertTriangle size={14} aria-hidden="true" className="mt-0.5 shrink-0" />
                            <span>Live Food cart staging failed: {foodStageError}</span>
                          </span>
                          <button
                            type="button"
                            className="shrink-0 cursor-pointer underline underline-offset-2"
                            onClick={() => setTraceOpen(true)}
                          >
                            View Trace
                          </button>
                        </div>
                      )}

                      {foodCart.restaurants.map((rest, idx) => {
                        const kApproved = approvals?.foodKitchens?.[idx]?.approved;
                        const isSeq = Boolean(
                          foodCart.sequentialStaging && foodCart.restaurants.length > 1,
                        );
                        const k1Done = Boolean(approvals?.foodKitchens?.[0]?.approved);
                        return (
                        <div
                          className="flex flex-col gap-2 rounded-[11px] border border-rose-border bg-white p-3"
                          key={rest.restaurantId}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5 text-[0.87rem] font-bold text-burgundy-950">
                                <Store
                                  size={14}
                                  aria-hidden="true"
                                  className="shrink-0 text-burgundy-800"
                                />
                                {rest.name}
                                {isSeq && (
                                  <span
                                    className={`rounded-full px-2 py-0.5 text-[0.67rem] font-bold ${
                                      kApproved
                                        ? 'bg-veg-bg text-veg'
                                        : rest.stageStatus === 'staged'
                                          ? 'bg-blush-200 text-burgundy-900'
                                          : rest.stageStatus === 'error'
                                            ? 'bg-nonveg-bg text-nonveg'
                                            : 'bg-warn-bg text-warn-ink'
                                    }`}
                                  >
                                    {kApproved
                                      ? 'Ordered ✓'
                                      : rest.stageStatus === 'staged'
                                        ? `Staged (${idx + 1} of ${foodCart.restaurants.length})`
                                        : rest.stageStatus === 'error'
                                          ? 'Staging Failed'
                                          : `Queued (${idx + 1} of ${foodCart.restaurants.length})`}
                                  </span>
                                )}
                                {rest.liveSwiggyCart?.stagedTotal > 0 && (
                                  <span className="rounded-full bg-veg-bg px-2 py-0.5 font-mono text-[0.67rem] font-semibold text-veg">
                                    Swiggy cart: {inr(rest.liveSwiggyCart.stagedTotal)}
                                  </span>
                                )}
                              </div>
                              <div className="text-[0.73rem] text-ink-muted">
                                {rest.cuisine} · {rest.distanceKm} km · ★ {rest.rating} ·{' '}
                                {rest.boxCount} {rest.boxCount === 1 ? 'box' : 'boxes'} (
                                {rest.vegQty} V / {rest.nonVegQty} NV)
                              </div>
                              <div className="mt-0.5 font-mono text-[0.7rem] text-ink-subtle">
                                Subtotal {inr(rest.bill.subtotal)} · Packaging{' '}
                                {inr(rest.bill.packaging)} · 5% GST {inr(rest.bill.gst)} · Delivery{' '}
                                {rest.bill.deliveryFee === 0 ? 'FREE' : inr(rest.bill.deliveryFee)}
                              </div>
                            </div>
                            <span className="shrink-0 whitespace-nowrap font-mono text-[0.84rem] font-bold">
                              {inr(rest.bill.total)}
                            </span>
                          </div>

                          <div className="flex flex-col gap-2">
                            {rest.items.map((item) => (
                              <div
                                className="flex items-start justify-between gap-3 rounded-[9px] border border-blush-200 bg-blush-50 px-2.75 py-2.25 text-[0.82rem]"
                                key={item.menuItemId}
                              >
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 font-semibold text-ink">
                                    {item.isVeg ? (
                                      <span
                                        role="img"
                                        aria-label="Veg"
                                        className="grid size-2.75 shrink-0 place-items-center rounded-[2px] border-[1.5px] border-veg"
                                      >
                                        <span className="size-1.25 rounded-full bg-veg" />
                                      </span>
                                    ) : (
                                      <span
                                        role="img"
                                        aria-label="Non-veg"
                                        className="grid size-2.75 shrink-0 place-items-center rounded-[2px] border-[1.5px] border-nonveg"
                                      >
                                        <span className="size-0 border-x-[3px] border-b-[5px] border-x-transparent border-b-nonveg" />
                                      </span>
                                    )}
                                    <span>{item.name}</span>
                                  </div>
                                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-mono text-[0.73rem] text-ink-muted">
                                    <span>
                                      {item.quantity} {item.quantity === 1 ? 'box' : 'boxes'} ×{' '}
                                      {inr(item.price)}
                                    </span>
                                    <span className="text-[0.68rem] text-ink-subtle">
                                      · {item.menuItemId}
                                    </span>
                                    {item.allergens?.length > 0 && (
                                      <span className="inline-flex flex-wrap gap-1 font-sans">
                                        {item.allergens.map((alg) => (
                                          <span
                                            key={alg}
                                            className="rounded border border-rose-border bg-white px-1.25 py-0.25 text-[0.66rem] font-semibold text-ink-subtle"
                                          >
                                            {alg}
                                          </span>
                                        ))}
                                      </span>
                                    )}
                                  </div>
                                </div>
                                <div className="shrink-0 whitespace-nowrap font-mono font-bold text-burgundy-950">
                                  {inr(item.lineSubtotal)}
                                </div>
                              </div>
                            ))}
                          </div>

                          {isSeq &&
                            !kApproved &&
                            (rest.stageStatus === 'error' ||
                              (idx === 1 && rest.stageStatus !== 'staged')) && (
                              <div className="mt-1 flex flex-col gap-1.5 rounded-[9px] border border-dashed border-rose-strong bg-blush-50 px-3 py-2">
                                <div className="text-[0.72rem] text-ink-muted">
                                  Swiggy Food holds 1 restaurant per cart — place Kitchen 1 first,
                                  then stage Kitchen 2 so Kitchen 1 isn’t overwritten.
                                </div>
                                <button
                                  type="button"
                                  disabled={
                                    (idx === 1 && !k1Done) ||
                                    stagingKitchen === idx ||
                                    loading ||
                                    anyApproving
                                  }
                                  onClick={() => handleStageFoodKitchen(idx)}
                                  className="inline-flex cursor-pointer items-center justify-center rounded-lg border border-burgundy-900 bg-white px-3 py-1.5 text-[0.76rem] font-bold text-burgundy-900 transition hover:bg-blush-100 disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                  {stagingKitchen === idx
                                    ? `Staging Kitchen ${idx + 1}...`
                                    : rest.stageStatus === 'error'
                                      ? `Retry Stage Kitchen ${idx + 1} in Swiggy Food Cart`
                                      : `Stage Kitchen ${idx + 1} in Swiggy Food Cart`}
                                </button>
                              </div>
                            )}
                        </div>
                        );
                      })}

                      <div className="mt-auto flex flex-col gap-1.25 rounded-[11px] border border-rose-border bg-blush-100 px-3.5 py-3 text-[0.8rem]">
                        <div className="flex justify-between gap-3 text-ink-muted">
                          <span>Meal Boxes Subtotal</span>
                          <span className="shrink-0 font-mono">{inr(foodCart.bill.subtotal)}</span>
                        </div>
                        <div className="flex justify-between gap-3 text-ink-muted">
                          <span>Bulk Packaging</span>
                          <span className="shrink-0 font-mono">{inr(foodCart.bill.packaging)}</span>
                        </div>
                        <div className="flex justify-between gap-3 text-ink-muted">
                          <span>
                            {foodCart.dataSource === 'live'
                              ? 'Restaurant GST (Swiggy live)'
                              : 'Restaurant GST (5% SAC 996331, on food + packaging)'}
                          </span>
                          <span className="shrink-0 font-mono">{inr(foodCart.bill.gst)}</span>
                        </div>
                        <div className="flex justify-between gap-3 text-ink-muted">
                          <span>
                            {foodCart.dataSource === 'live'
                              ? 'Delivery Fee (Swiggy live)'
                              : 'Delivery Fee (simulated CAMPUSBULK, waived ≥ ₹5K / kitchen)'}
                          </span>
                          <span className="shrink-0 font-mono">
                            {foodCart.bill.deliveryFee === 0
                              ? 'FREE'
                              : inr(foodCart.bill.deliveryFee)}
                          </span>
                        </div>
                        {foodCart.bill.couponDiscount > 0 && (
                          <div className="flex justify-between gap-3 font-semibold text-veg">
                            <span>Coupon ({foodCart.bill.couponCode || 'APPLIED'})</span>
                            <span className="shrink-0 font-mono">
                              -{inr(foodCart.bill.couponDiscount)}
                            </span>
                          </div>
                        )}
                        <div className="mt-1 flex justify-between gap-3 border-t border-dashed border-rose-strong pt-1.75 text-[0.96rem] font-bold text-burgundy-950">
                          <span>Food MCP Checkout Total</span>
                          <span className="shrink-0 font-mono">{inr(foodCart.bill.total)}</span>
                        </div>
                      </div>
                    </div>

                    {foodCart.sequentialStaging && foodCart.restaurants.length > 1 ? (
                      (() => {
                        const effectiveFoodMode =
                          foodCart.dataSource !== 'live' && serverModes.food === 'live'
                            ? 'simulated-fallback'
                            : serverModes.food;
                        const activeIdx = foodCart.restaurants.findIndex(
                          (r, idx) =>
                            r.stageStatus === 'staged' && !approvals?.foodKitchens?.[idx]?.approved,
                        );
                        const k1Done = Boolean(approvals?.foodKitchens?.[0]?.approved);
                        if (activeIdx < 0 && k1Done && !approvals.food) {
                          return (
                            <div
                              role="status"
                              className="border-t border-blush-200 bg-blush-50 px-5 py-3.5 text-[0.8rem] font-semibold text-burgundy-900"
                            >
                              Kitchen 1 ordered — click &ldquo;Stage Kitchen 2 in Swiggy Food Cart&rdquo; above to continue.
                            </div>
                          );
                        }
                        const idx = activeIdx >= 0 ? activeIdx : 0;
                        const activeKitchen = foodCart.restaurants[idx];
                        const kApproval = approvals?.foodKitchens?.[idx];
                        return (
                          <ApprovePanel
                            serverMode={effectiveFoodMode}
                            approval={approvals.food || kApproval}
                            confirmed={confirmed.food}
                            onConfirm={(v) => setConfirmed((c) => ({ ...c, food: v }))}
                            overBudget={!plan.withinBudget}
                            overBudgetConfirmed={overBudgetConfirmed.food}
                            onOverBudgetConfirm={(v) =>
                              setOverBudgetConfirmed((prev) => ({ ...prev, food: v }))
                            }
                            approving={approving.food}
                            loading={loading}
                            approveError={approveError.food}
                            onApprove={() => handleApprove('food', idx)}
                            onModifyPlan={handleModifyPlan}
                            orderLabel={
                              (approvals.food?.orderIds || kApproval?.orderIds)?.join(', ') ||
                              'IDs pending from live MCP'
                            }
                            checkboxText={
                              <>
                                I verified {activeKitchen.name} ({activeKitchen.vegQty}V/
                                {activeKitchen.nonVegQty}NV) and the {foodCart.slot.label} slot.
                                Approve Kitchen {idx + 1} of {foodCart.restaurants.length} on Swiggy
                                Food MCP.
                              </>
                            }
                            busyLabel={`Calling Food place_food_order (Kitchen ${idx + 1})...`}
                            ctaLabel={`Approve & Place Kitchen ${idx + 1} · ${inr(activeKitchen.bill.total)}`}
                            buttonClass="bg-linear-to-br from-burgundy-900 to-burgundy-700"
                          />
                        );
                      })()
                    ) : (
                      <ApprovePanel
                        serverMode={
                          foodCart.dataSource !== 'live' && serverModes.food === 'live'
                            ? 'simulated-fallback'
                            : serverModes.food
                        }
                        approval={approvals.food}
                        confirmed={confirmed.food}
                        onConfirm={(v) => setConfirmed((c) => ({ ...c, food: v }))}
                        overBudget={!plan.withinBudget}
                        overBudgetConfirmed={overBudgetConfirmed.food}
                        onOverBudgetConfirm={(v) =>
                          setOverBudgetConfirmed((prev) => ({ ...prev, food: v }))
                        }
                        approving={approving.food}
                        loading={loading}
                        approveError={approveError.food}
                        onApprove={() => handleApprove('food')}
                        onModifyPlan={handleModifyPlan}
                        orderLabel={
                          approvals.food?.orderIds?.length
                            ? approvals.food.orderIds.join(', ')
                            : 'IDs pending from live MCP'
                        }
                        checkboxText={
                          <>
                            I verified partner availability, {foodCart.vegBoxes}V/
                            {foodCart.nonVegBoxes}NV split, and the {foodCart.slot.label} slot.
                            Approve this <strong>separate</strong> Food MCP order.
                          </>
                        }
                        busyLabel="Calling Food place_food_order..."
                        ctaLabel={`Approve & Place Food Order · ${inr(foodCart.bill.total)}`}
                        buttonClass="bg-linear-to-br from-burgundy-900 to-burgundy-700"
                      />
                    )}
                  </div>
                </section>

                {bothApproved && (
                  <div
                    role="status"
                    className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-veg-border bg-veg-bg px-5 py-4 text-veg-ink shadow-xs print:hidden"
                  >
                    <div className="flex items-start gap-2.5">
                      <CheckCircle2 size={20} aria-hidden="true" className="mt-0.5 shrink-0" />
                      <div>
                        <div className="text-[0.92rem] font-bold">
                          Both separate MCP checkouts completed
                        </div>
                        <div className="text-[0.8rem] opacity-90">
                          Instamart and Food streams are ready in one collated reimbursement pack (
                          {inr(plan.grandTotal)} total).
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-[10px] bg-veg px-4 py-2 text-[0.83rem] font-bold text-white shadow-xs transition hover:-translate-y-px hover:opacity-95"
                      onClick={() => setActiveTab('invoices')}
                    >
                      View Collated Invoice Pack
                      <ArrowRight size={15} aria-hidden="true" />
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        ) : (
          <div role="tabpanel" id="panel-invoices" aria-labelledby="tab-invoices">
            <InvoicePack
              invoicePack={data?.invoicePack}
              approvals={approvals}
              serverModes={serverModes}
              onBackToPlan={() => setActiveTab('plan')}
            />
          </div>
        )}
      </main>

      <TraceDrawer
        open={traceOpen}
        onClose={() => setTraceOpen(false)}
        trace={trace}
        triggerRef={traceBtnRef}
      />
    </>
  );
}
