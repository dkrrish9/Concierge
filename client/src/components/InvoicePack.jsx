import { ArrowLeft, Download, FileText, Lock, Printer, Receipt } from 'lucide-react';
import { inr, inr2 } from '../utils/format.js';

const SIM_DISCLAIMER =
  'Simulated reimbursement preview — synthetic GSTINs & invoice numbers, not a valid GST tax invoice issued by Swiggy';
const LIVE_DISCLAIMER =
  'Live MCP order preview — invoice numbers & partner GSTINs shown are preview placeholders; obtain official GST tax invoices from your Swiggy order history';

const finiteNum = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

function csvCell(v) {
  const raw = v == null ? '' : String(v);
  const safe = typeof v !== 'number' && /^\s*[=+\-@\t\r\n]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replaceAll('"', '""')}"`;
}

function moneyNum(v) {
  const num = Number(v);
  return Number.isFinite(num) ? num.toFixed(2) : '0.00';
}

function resolveServerMode(stream, serverModes, mcpStatus) {
  const raw = serverModes?.[stream] ?? mcpStatus?.[stream];
  return typeof raw === 'string' ? raw : raw?.mode || 'simulated';
}

function getModeMeta(mode) {
  if (mode === 'live') {
    return {
      label: 'Live',
      className: 'bg-veg-bg text-veg print:border print:border-veg/40',
    };
  }
  if (mode === 'simulated-fallback') {
    return {
      label: 'Simulated fallback',
      className: 'bg-warn-bg text-warn-ink print:border print:border-warn-ink/40',
    };
  }
  return {
    label: 'Simulated',
    className:
      'border border-rose-border bg-blush-100 text-burgundy-900 print:border-rose-strong',
  };
}

function getStatusMeta(inv) {
  const isFallback =
    inv.resolvedMode === 'simulated-fallback' ||
    inv.status === 'SIMULATED_FALLBACK' ||
    inv.approvalStatus === 'SIMULATED_FALLBACK';

  if (isFallback) {
    return {
      label: inv.orderId ? `Fallback · ${inv.orderId}` : 'Simulated fallback',
      csvStatus: 'SIMULATED_FALLBACK',
      className: 'bg-warn-bg text-warn-ink print:border print:border-warn-ink/40',
    };
  }
  if (inv.orderId) {
    return {
      label: `Confirmed · ${inv.orderId}`,
      csvStatus: inv.status || 'Approved',
      className: 'bg-veg-bg text-veg print:border print:border-veg/40',
    };
  }
  if (inv.isApproved) {
    return {
      label: 'Approved',
      csvStatus: inv.status || 'Approved',
      className: 'bg-veg-bg text-veg print:border print:border-veg/40',
    };
  }
  return {
    label: 'Draft',
    csvStatus: inv.status || 'Draft',
    className: 'bg-warn-bg text-warn-ink print:border print:border-warn-ink/40',
  };
}

function buildInvoices(invoicePack, approvals, serverModes, mcpStatus) {
  const foodMode = resolveServerMode('food', serverModes, mcpStatus);
  const imMode = resolveServerMode('im', serverModes, mcpStatus);
  const foodInvoices = Array.isArray(invoicePack.foodInvoices) ? invoicePack.foodInvoices : [];

  const list = foodInvoices.map((inv) => {
    const resolvedMode = inv.mode || approvals?.food?.mode || foodMode;
    return {
      ...inv,
      stream: 'food',
      streamLabel: 'Food MCP · 5% GST',
      csvStream: 'Food MCP',
      streamClass: 'text-burgundy-900',
      taxable: finiteNum(inv.taxableValue ?? inv.taxable ?? 0),
      cgstVal: finiteNum(inv.cgst ?? 0),
      sgstVal: finiteNum(inv.sgst ?? 0),
      gstVal: finiteNum(inv.gstTotal ?? inv.gst ?? 0),
      fees: finiteNum(inv.fees ?? inv.deliveryFee ?? 0),
      totalVal: finiteNum(inv.total ?? 0),
      resolvedMode,
      approvalStatus: approvals?.food?.status,
      isApproved: Boolean(inv.approved || approvals?.food?.approved || inv.orderId),
    };
  });

  if (invoicePack.imInvoice) {
    const inv = invoicePack.imInvoice;
    const resolvedMode = inv.mode || approvals?.im?.mode || imMode;
    list.push({
      ...inv,
      stream: 'im',
      streamLabel: inv.gstRateLabel ? `Instamart MCP · ${inv.gstRateLabel} GST` : 'Instamart MCP · 12–18% GST',
      csvStream: 'Instamart MCP',
      streamClass: 'text-im-ink',
      taxable: finiteNum(inv.taxableValue ?? inv.taxable ?? 0),
      cgstVal: finiteNum(inv.cgst ?? 0),
      sgstVal: finiteNum(inv.sgst ?? 0),
      gstVal: finiteNum(inv.gstTotal ?? inv.gst ?? 0),
      fees: finiteNum(inv.fees ?? (inv.handlingFee || 0) + (inv.deliveryFee || 0)),
      totalVal: finiteNum(inv.total ?? 0),
      resolvedMode,
      approvalStatus: approvals?.im?.status,
      isApproved: Boolean(inv.approved || approvals?.im?.approved || inv.orderId),
    });
  }

  return { foodMode, imMode, allInvoices: list };
}

function downloadCsv(invoicePack, allInvoices, totals, anySim = true) {
  const rows = [
    ['Pack ID', invoicePack.packId || ''],
    ['Event', invoicePack.eventName || ''],
    ['Drop Point', invoicePack.dropPoint || ''],
    ['Date', invoicePack.date || ''],
    ['Disclaimer', anySim ? SIM_DISCLAIMER : LIVE_DISCLAIMER],
    [],
    [
      'Invoice No',
      'Stream',
      'Mode',
      'Order ID',
      'Issued By',
      'GSTIN',
      'FSSAI',
      'HSN/SAC',
      'Taxable (INR)',
      'CGST',
      'SGST',
      'Total GST',
      'Fees',
      'Total (INR)',
      'Status',
    ],
    ...allInvoices.map((inv) => [
      inv.invoiceNo || '',
      inv.csvStream,
      inv.resolvedMode,
      inv.orderId || '',
      inv.issuedBy || '',
      inv.gstin || '',
      inv.fssai || '',
      inv.hsnSac || '',
      moneyNum(inv.taxable),
      moneyNum(inv.cgstVal),
      moneyNum(inv.sgstVal),
      moneyNum(inv.gstVal),
      moneyNum(inv.fees),
      moneyNum(inv.totalVal),
      getStatusMeta(inv).csvStatus,
    ]),
    [
      'Totals',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      moneyNum(totals.taxable),
      moneyNum(totals.cgst),
      moneyNum(totals.sgst),
      moneyNum(totals.gst),
      moneyNum(totals.fees),
      moneyNum(totals.total),
      '',
    ],
  ];

  const csv = rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
  const blob = new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const safePackId = String(invoicePack.packId || 'invoice-pack').replace(/[^a-zA-Z0-9_-]/g, '_');
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safePackId}-reimbursement.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function InvoicePack({
  invoicePack,
  approvals = {},
  serverModes = {},
  mcpStatus,
  onBackToPlan,
}) {
  if (!invoicePack) {
    return (
      <section className="rounded-[14px] border border-rose-border bg-white p-8 text-center shadow-xs">
        <Receipt size={28} className="mx-auto text-burgundy-700" aria-hidden="true" />
        <h2 className="mt-3 text-base font-bold text-burgundy-950">No invoice pack yet</h2>
        <p className="mx-auto mt-1 max-w-[48ch] text-[0.84rem] text-ink-muted">
          Generate a catering plan first to preview the collated Food MCP and Instamart MCP
          reimbursement invoices.
        </p>
        {onBackToPlan && (
          <button
            type="button"
            className="mt-4 inline-flex cursor-pointer items-center gap-1.5 rounded-[10px] border border-rose-strong bg-blush-50 px-4 py-2 text-[0.83rem] font-semibold text-burgundy-900 transition hover:bg-blush-200"
            onClick={onBackToPlan}
          >
            <ArrowLeft size={15} aria-hidden="true" />
            Back to Plan
          </button>
        )}
      </section>
    );
  }

  const { foodMode, imMode, allInvoices } = buildInvoices(
    invoicePack,
    approvals,
    serverModes,
    mcpStatus,
  );
  const anySim =
    foodMode !== 'live' || imMode !== 'live' || allInvoices.some((inv) => inv.resolvedMode !== 'live');

  const totals = allInvoices.reduce(
    (acc, inv) => ({
      taxable: acc.taxable + inv.taxable,
      cgst: acc.cgst + inv.cgstVal,
      sgst: acc.sgst + inv.sgstVal,
      gst: acc.gst + inv.gstVal,
      fees: acc.fees + inv.fees,
      total: acc.total + inv.totalVal,
    }),
    { taxable: 0, cgst: 0, sgst: 0, gst: 0, fees: 0, total: 0 },
  );

  const variance = Number(invoicePack.varianceFromBudget ?? 0);

  return (
    <section className="rounded-[14px] border border-rose-border bg-white shadow-xs print:border-print-border print:shadow-none">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-blush-200 px-5 py-4">
        <div>
          <h2 className="m-0 flex items-center gap-2 text-base font-bold text-burgundy-950">
            <Receipt size={18} aria-hidden="true" />
            College Accounts Reimbursement &amp; GST Invoice Pack
          </h2>
          <p className="mt-1 text-[0.8rem] text-ink-muted">
            Pack <span className="font-mono">{invoicePack.packId}</span> · {invoicePack.eventName} ·{' '}
            {invoicePack.dropPoint} · {invoicePack.date}
            {anySim ? ' · Includes simulated stream(s)' : ''}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 print:hidden">
          {onBackToPlan && (
            <button
              type="button"
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-[10px] border border-rose-border bg-white px-3.5 py-2.5 text-[0.83rem] font-semibold text-burgundy-900 transition hover:bg-blush-50"
              onClick={onBackToPlan}
            >
              <ArrowLeft size={15} aria-hidden="true" />
              Back to Plan
            </button>
          )}
          <button
            type="button"
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-[10px] border border-rose-strong bg-blush-50 px-3.5 py-2.5 text-[0.83rem] font-semibold text-burgundy-900 transition hover:bg-blush-200"
            onClick={() => downloadCsv(invoicePack, allInvoices, totals, anySim)}
          >
            <Download size={15} aria-hidden="true" />
            Download CSV
          </button>
          <button
            type="button"
            className="inline-flex cursor-pointer items-center gap-2 rounded-[10px] bg-linear-to-br from-burgundy-900 to-burgundy-700 px-4.5 py-2.5 text-[0.86rem] font-bold text-white shadow-xs transition hover:-translate-y-px hover:opacity-95"
            onClick={() => window.print()}
          >
            <Printer size={15} aria-hidden="true" />
            Print / Save PDF
          </button>
        </div>
      </div>

      <div className="p-5">
        <div
          role="note"
          className="mb-4 rounded-xl border border-warn-ink/25 bg-warn-bg px-3.5 py-2.5 text-[0.8rem] font-medium text-warn-ink print:border-warn-ink/50 print:text-[10px]"
        >
          {anySim ? SIM_DISCLAIMER : LIVE_DISCLAIMER}
        </div>

        <div className="mb-4.5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 print:grid-cols-4 print:gap-2">
          <div className="rounded-xl border border-rose-border bg-blush-50 px-4 py-3.5">
            <div className="text-[0.72rem] font-bold tracking-wider text-ink-subtle uppercase">
              Approved Cap
            </div>
            <div className="mt-1 font-serif text-[1.48rem] leading-tight font-bold text-burgundy-950">
              {inr(invoicePack.budgetCap)}
            </div>
          </div>
          <div className="rounded-xl border border-rose-border bg-blush-50 px-4 py-3.5">
            <div className="text-[0.72rem] font-bold tracking-wider text-ink-subtle uppercase">
              Combined Spend
            </div>
            <div className="mt-1 font-serif text-[1.48rem] leading-tight font-bold text-burgundy-950">
              {inr(invoicePack.grandTotal)}
            </div>
          </div>
          <div className="rounded-xl border border-rose-border bg-blush-50 px-4 py-3.5">
            <div className="text-[0.72rem] font-bold tracking-wider text-ink-subtle uppercase">
              Budget Variance
            </div>
            <div
              className={`mt-1 font-serif text-[1.48rem] leading-tight font-bold ${
                variance >= 0 ? 'text-veg' : 'text-nonveg'
              }`}
            >
              {variance >= 0 ? `${inr(variance)} left` : `${inr(Math.abs(variance))} over`}
            </div>
          </div>
          <div className="rounded-xl border border-rose-border bg-blush-50 px-4 py-3.5">
            <div className="text-[0.72rem] font-bold tracking-wider text-ink-subtle uppercase">
              Total GST (Collated)
            </div>
            <div className="mt-1 font-serif text-[1.48rem] leading-tight font-bold text-burgundy-950">
              {inr(invoicePack.totalGst)}
            </div>
            <div className="mt-1 text-[0.77rem] text-ink-muted">
              {inr2(invoicePack.perHeadActual)} actual / head
            </div>
          </div>
        </div>

        <div
          role="region"
          className="overflow-x-auto print:overflow-visible"
          tabIndex={0}
          aria-label="Invoice breakdown table"
        >
          <table className="w-full border-collapse text-[0.82rem] print:text-[10px]">
            <caption className="sr-only">
              Collated Food MCP and Instamart MCP reimbursement invoice breakdown for{' '}
              {invoicePack.eventName}
            </caption>
            <thead>
              <tr className="bg-blush-50 text-[0.72rem] tracking-wider text-ink-subtle uppercase print:text-[10px]">
                <th
                  scope="col"
                  className="border-b border-blush-200 px-2.5 py-2.5 text-left print:px-1.5 print:py-1.5 print:text-[10px]"
                >
                  Invoice &amp; Stream
                </th>
                <th
                  scope="col"
                  className="border-b border-blush-200 px-2.5 py-2.5 text-left print:px-1.5 print:py-1.5 print:text-[10px]"
                >
                  Issued By / GSTIN
                </th>
                <th
                  scope="col"
                  className="border-b border-blush-200 px-2.5 py-2.5 text-left print:px-1.5 print:py-1.5 print:text-[10px]"
                >
                  HSN / SAC
                </th>
                <th
                  scope="col"
                  className="border-b border-blush-200 px-2.5 py-2.5 text-right font-mono print:px-1.5 print:py-1.5 print:text-[10px]"
                >
                  Taxable
                </th>
                <th
                  scope="col"
                  className="border-b border-blush-200 px-2.5 py-2.5 text-right font-mono print:px-1.5 print:py-1.5 print:text-[10px]"
                >
                  CGST
                </th>
                <th
                  scope="col"
                  className="border-b border-blush-200 px-2.5 py-2.5 text-right font-mono print:px-1.5 print:py-1.5 print:text-[10px]"
                >
                  SGST
                </th>
                <th
                  scope="col"
                  className="border-b border-blush-200 px-2.5 py-2.5 text-right font-mono print:px-1.5 print:py-1.5 print:text-[10px]"
                >
                  Fees
                </th>
                <th
                  scope="col"
                  className="border-b border-blush-200 px-2.5 py-2.5 text-right font-mono print:px-1.5 print:py-1.5 print:text-[10px]"
                >
                  Total
                </th>
                <th
                  scope="col"
                  className="border-b border-blush-200 px-2.5 py-2.5 text-left print:px-1.5 print:py-1.5 print:text-[10px]"
                >
                  Status &amp; Mode
                </th>
              </tr>
            </thead>
            <tbody>
              {allInvoices.map((inv) => {
                const statusMeta = getStatusMeta(inv);
                const modeMeta = getModeMeta(inv.resolvedMode);
                return (
                  <tr key={inv.invoiceNo} className="print:break-inside-avoid">
                    <td className="border-b border-blush-200 px-2.5 py-2.5 print:px-1.5 print:py-1.5 print:text-[10px]">
                      <div className="font-mono text-[0.77rem] font-bold print:text-[10px]">
                        {inv.invoiceNo}
                      </div>
                      <div className={`text-[0.72rem] print:text-[10px] ${inv.streamClass}`}>
                        {inv.streamLabel}
                      </div>
                    </td>
                    <td className="border-b border-blush-200 px-2.5 py-2.5 print:px-1.5 print:py-1.5 print:text-[10px]">
                      <div className="font-semibold">{inv.issuedBy}</div>
                      <div className="font-mono text-[0.71rem] text-ink-muted print:text-[10px]">
                        GSTIN {inv.gstin}
                        {inv.fssai ? ` · FSSAI ${inv.fssai}` : ''}
                      </div>
                    </td>
                    <td className="border-b border-blush-200 px-2.5 py-2.5 font-mono text-[0.74rem] print:px-1.5 print:py-1.5 print:text-[10px]">
                      {inv.hsnSac}
                    </td>
                    <td className="border-b border-blush-200 px-2.5 py-2.5 text-right font-mono whitespace-nowrap print:px-1.5 print:py-1.5 print:text-[10px]">
                      {inr2(inv.taxable)}
                    </td>
                    <td className="border-b border-blush-200 px-2.5 py-2.5 text-right font-mono whitespace-nowrap print:px-1.5 print:py-1.5 print:text-[10px]">
                      {inr2(inv.cgstVal)}
                    </td>
                    <td className="border-b border-blush-200 px-2.5 py-2.5 text-right font-mono whitespace-nowrap print:px-1.5 print:py-1.5 print:text-[10px]">
                      {inr2(inv.sgstVal)}
                    </td>
                    <td className="border-b border-blush-200 px-2.5 py-2.5 text-right font-mono whitespace-nowrap print:px-1.5 print:py-1.5 print:text-[10px]">
                      {inr2(inv.fees)}
                    </td>
                    <td className="border-b border-blush-200 px-2.5 py-2.5 text-right font-mono font-bold whitespace-nowrap print:px-1.5 print:py-1.5 print:text-[10px]">
                      {inr2(inv.totalVal)}
                    </td>
                    <td className="border-b border-blush-200 px-2.5 py-2.5 print:px-1.5 print:py-1.5 print:text-[10px]">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-block rounded-md px-2 py-0.5 text-[0.72rem] font-bold print:px-1 print:text-[9px] ${statusMeta.className}`}
                        >
                          {statusMeta.label}
                        </span>
                        <span
                          className={`inline-block rounded-md px-2 py-0.5 text-[0.68rem] font-semibold print:px-1 print:text-[9px] ${modeMeta.className}`}
                        >
                          {modeMeta.label}
                        </span>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="bg-blush-50 font-bold text-burgundy-950 print:break-inside-avoid">
                <th
                  scope="row"
                  colSpan={3}
                  className="border-t-2 border-rose-border px-2.5 py-2.5 text-left print:px-1.5 print:py-1.5 print:text-[10px]"
                >
                  Totals{' '}
                  <span className="ml-1 font-mono text-[0.73rem] font-medium text-ink-muted print:text-[9px]">
                    (GST {inr2(totals.gst)})
                  </span>
                </th>
                <td className="border-t-2 border-rose-border px-2.5 py-2.5 text-right font-mono whitespace-nowrap print:px-1.5 print:py-1.5 print:text-[10px]">
                  {inr2(totals.taxable)}
                </td>
                <td className="border-t-2 border-rose-border px-2.5 py-2.5 text-right font-mono whitespace-nowrap print:px-1.5 print:py-1.5 print:text-[10px]">
                  {inr2(totals.cgst)}
                </td>
                <td className="border-t-2 border-rose-border px-2.5 py-2.5 text-right font-mono whitespace-nowrap print:px-1.5 print:py-1.5 print:text-[10px]">
                  {inr2(totals.sgst)}
                </td>
                <td className="border-t-2 border-rose-border px-2.5 py-2.5 text-right font-mono whitespace-nowrap print:px-1.5 print:py-1.5 print:text-[10px]">
                  {inr2(totals.fees)}
                </td>
                <td className="border-t-2 border-rose-border px-2.5 py-2.5 text-right font-mono whitespace-nowrap print:px-1.5 print:py-1.5 print:text-[10px]">
                  {inr2(totals.total)}
                </td>
                <td className="border-t-2 border-rose-border px-2.5 py-2.5 text-left text-[0.72rem] font-medium text-ink-muted print:px-1.5 print:py-1.5 print:text-[10px]">
                  {allInvoices.length} invoice{allInvoices.length === 1 ? '' : 's'}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        <p className="mt-3 flex items-center gap-1.5 text-[0.78rem] text-ink-muted print:text-[10px]">
          <FileText size={14} className="shrink-0" aria-hidden="true" />
          <span>{invoicePack.note}</span>
        </p>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-xl border-[1.5px] border-dashed border-rose-strong bg-blush-50 px-4.5 py-3.5 print:hidden">
          <div>
            <div className="flex flex-wrap items-center gap-1.5 text-[0.88rem] font-bold text-burgundy-950">
              <Lock size={15} aria-hidden="true" />
              Club Credit / Treasurer Approval Link
              <span className="inline-flex items-center rounded-full border border-rose-border bg-blush-100 px-2 py-0.5 text-[0.67rem] font-semibold text-burgundy-900">
                Phase 2/3 Roadmap
              </span>
            </div>
            <div className="mt-0.5 text-[0.78rem] text-ink-muted">
              Swiggy-for-Work style college billing account so student organisers stop fronting
              personal money via UPI. Planned for the Phase 2/3 institutional pilot — disabled in
              this preview.
            </div>
          </div>
          <button
            type="button"
            className="inline-flex cursor-not-allowed items-center gap-1.5 rounded-full border border-dashed border-rose-strong bg-white px-3 py-1.5 text-[0.75rem] font-semibold text-ink-muted opacity-90"
            disabled
            aria-describedby="treasurer-roadmap-note"
          >
            <Lock size={13} aria-hidden="true" />
            Send to Treasurer (Preview)
          </button>
          <span id="treasurer-roadmap-note" className="sr-only">
            Planned for Phase 2/3 institutional pilot; unavailable in this demo preview.
          </span>
        </div>
      </div>
    </section>
  );
}
