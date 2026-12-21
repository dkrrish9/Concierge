import React from 'react';
import { Download, FileText, Lock, Printer, Receipt } from 'lucide-react';

const inr = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;

function downloadCsv(invoicePack) {
  const rows = [
    ['Invoice No', 'Stream', 'Issued By', 'GSTIN', 'HSN/SAC', 'Taxable (INR)', 'CGST', 'SGST', 'Total GST', 'Fees', 'Total (INR)', 'Status'],
    ...invoicePack.foodInvoices.map((inv) => [
      inv.invoiceNo,
      'Food MCP',
      inv.issuedBy,
      inv.gstin,
      inv.hsnSac,
      inv.taxableValue,
      inv.cgst,
      inv.sgst,
      inv.gstTotal,
      inv.deliveryFee,
      inv.total,
      inv.status,
    ]),
    [
      invoicePack.imInvoice.invoiceNo,
      'Instamart MCP',
      invoicePack.imInvoice.issuedBy,
      invoicePack.imInvoice.gstin,
      invoicePack.imInvoice.hsnSac,
      invoicePack.imInvoice.taxableValue,
      invoicePack.imInvoice.cgst,
      invoicePack.imInvoice.sgst,
      invoicePack.imInvoice.gstTotal,
      invoicePack.imInvoice.handlingFee + invoicePack.imInvoice.deliveryFee,
      invoicePack.imInvoice.total,
      invoicePack.imInvoice.status,
    ],
  ];
  const csv = rows.map((r) => r.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${invoicePack.packId}-reimbursement.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export default function InvoicePack({ invoicePack, mcpStatus }) {
  if (!invoicePack) return null;
  const isAllSim = mcpStatus?.food?.mode !== 'live' && mcpStatus?.im?.mode !== 'live';

  const allInvoices = [
    ...invoicePack.foodInvoices.map((inv) => ({
      ...inv,
      streamLabel: 'Food MCP · 5% GST',
      streamClass: 'text-burgundy-900',
      fees: inv.deliveryFee,
    })),
    {
      ...invoicePack.imInvoice,
      streamLabel: 'Instamart MCP · 12–18% GST',
      streamClass: 'text-im',
      fees: invoicePack.imInvoice.handlingFee + invoicePack.imInvoice.deliveryFee,
    },
  ];

  return (
    <section className="rounded-[14px] border border-rose-border bg-white shadow-xs print:break-inside-avoid print:border-[#d8c2ca] print:shadow-none">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-blush-200 px-5 py-4">
        <div>
          <h2 className="m-0 flex items-center gap-2 text-base font-bold text-burgundy-950">
            <Receipt size={18} />
            College Accounts Reimbursement &amp; GST Invoice Pack
          </h2>
          <p className="mt-1 text-[0.8rem] text-ink-muted">
            Pack <span className="font-mono">{invoicePack.packId}</span> · {invoicePack.eventName} ·{' '}
            {invoicePack.dropPoint} · {invoicePack.date}
            {isAllSim ? ' · Simulated GSTINs (connect live Swiggy MCP for real tax invoices)' : ''}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 print:hidden">
          <button
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-[10px] border border-rose-strong bg-blush-50 px-3.5 py-2.5 text-[0.83rem] font-semibold text-burgundy-900 transition hover:bg-blush-200"
            onClick={() => downloadCsv(invoicePack)}
          >
            <Download size={15} />
            Download CSV
          </button>
          <button
            className="inline-flex cursor-pointer items-center gap-2 rounded-[10px] bg-linear-to-br from-burgundy-900 to-burgundy-700 px-4.5 py-2.5 text-[0.86rem] font-bold text-white shadow-xs transition hover:-translate-y-px hover:opacity-95"
            onClick={() => window.print()}
          >
            <Printer size={15} />
            Print / Save PDF
          </button>
        </div>
      </div>

      <div className="p-5">
        <div className="mb-4.5 grid grid-cols-2 gap-3 lg:grid-cols-4">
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
                invoicePack.varianceFromBudget >= 0 ? 'text-veg' : 'text-nonveg'
              }`}
            >
              {invoicePack.varianceFromBudget >= 0
                ? `${inr(invoicePack.varianceFromBudget)} left`
                : `${inr(Math.abs(invoicePack.varianceFromBudget))} over`}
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
              ₹{invoicePack.perHeadActual.toFixed(2)} actual / head
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-[0.82rem]">
            <thead>
              <tr className="bg-blush-50 text-[0.72rem] tracking-wider text-ink-subtle uppercase">
                <th className="border-b border-blush-200 px-2.5 py-2.5 text-left">Invoice &amp; Stream</th>
                <th className="border-b border-blush-200 px-2.5 py-2.5 text-left">Issued By / GSTIN</th>
                <th className="border-b border-blush-200 px-2.5 py-2.5 text-left">HSN / SAC</th>
                <th className="border-b border-blush-200 px-2.5 py-2.5 text-right font-mono">Taxable</th>
                <th className="border-b border-blush-200 px-2.5 py-2.5 text-right font-mono">CGST</th>
                <th className="border-b border-blush-200 px-2.5 py-2.5 text-right font-mono">SGST</th>
                <th className="border-b border-blush-200 px-2.5 py-2.5 text-right font-mono">Fees</th>
                <th className="border-b border-blush-200 px-2.5 py-2.5 text-right font-mono">Total</th>
                <th className="border-b border-blush-200 px-2.5 py-2.5 text-left">Status</th>
              </tr>
            </thead>
            <tbody>
              {allInvoices.map((inv) => (
                <tr key={inv.invoiceNo}>
                  <td className="border-b border-blush-200 px-2.5 py-2.5">
                    <div className="font-mono text-[0.77rem] font-bold">{inv.invoiceNo}</div>
                    <div className={`text-[0.72rem] ${inv.streamClass}`}>{inv.streamLabel}</div>
                  </td>
                  <td className="border-b border-blush-200 px-2.5 py-2.5">
                    <div className="font-semibold">{inv.issuedBy}</div>
                    <div className="font-mono text-[0.71rem] text-ink-muted">
                      GSTIN {inv.gstin}
                      {inv.fssai ? ` · FSSAI ${inv.fssai}` : ''}
                    </div>
                  </td>
                  <td className="border-b border-blush-200 px-2.5 py-2.5 font-mono text-[0.74rem]">
                    {inv.hsnSac}
                  </td>
                  <td className="border-b border-blush-200 px-2.5 py-2.5 text-right font-mono">
                    {inr(inv.taxableValue)}
                  </td>
                  <td className="border-b border-blush-200 px-2.5 py-2.5 text-right font-mono">
                    {inr(inv.cgst)}
                  </td>
                  <td className="border-b border-blush-200 px-2.5 py-2.5 text-right font-mono">
                    {inr(inv.sgst)}
                  </td>
                  <td className="border-b border-blush-200 px-2.5 py-2.5 text-right font-mono">
                    {inr(inv.fees)}
                  </td>
                  <td className="border-b border-blush-200 px-2.5 py-2.5 text-right font-mono font-bold">
                    {inr(inv.total)}
                  </td>
                  <td className="border-b border-blush-200 px-2.5 py-2.5">
                    <span
                      className={
                        inv.orderId
                          ? 'rounded-md bg-veg-bg px-2 py-0.5 text-[0.72rem] font-bold text-veg'
                          : 'rounded-lg bg-warn-bg px-2 py-1 text-[0.75rem] font-semibold text-warn-ink'
                      }
                    >
                      {inv.orderId ? `Confirmed · ${inv.orderId}` : 'Draft'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <p className="mt-3 flex items-center gap-1.5 text-[0.78rem] text-ink-muted">
          <FileText size={14} />
          {invoicePack.note}
        </p>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-xl border-[1.5px] border-dashed border-rose-strong bg-blush-50 px-4.5 py-3.5 print:hidden">
          <div>
            <div className="flex flex-wrap items-center gap-1.5 text-[0.88rem] font-bold text-burgundy-950">
              <Lock size={15} />
              Club Credit / Treasurer Approval Link
              <span className="inline-flex items-center rounded-full border border-rose-border bg-blush-100 px-2 py-0.5 text-[0.67rem] font-semibold text-burgundy-900">
                Phase 2/3 Roadmap
              </span>
            </div>
            <div className="mt-0.5 text-[0.78rem] text-ink-muted">
              Swiggy-for-Work style college billing account so student organisers stop fronting personal money via UPI.
            </div>
          </div>
          <button
            className="inline-flex cursor-not-allowed items-center gap-1.5 rounded-full border border-dashed border-rose-strong bg-white px-3 py-1.5 text-[0.75rem] font-semibold text-ink-muted opacity-90"
            disabled
            title="Planned for Phase 2/3 institutional pilot"
          >
            <Lock size={13} />
            Send to Treasurer (Preview)
          </button>
        </div>
      </div>
    </section>
  );
}
