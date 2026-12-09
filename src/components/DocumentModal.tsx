import {useState} from 'react';
import {Check, Copy, Printer, X} from 'lucide-react';
import {
  buildInvoiceShareMessage,
  calcDiscount,
  formatDateIndo,
  formatRupiah,
} from '../lib/format.ts';
import {
  SQS_COMPANY,
  type DocumentArchiveEntry,
} from '../types/sqs.ts';
import {DirectorSignature, SqsLogo} from './BrandMark.tsx';

interface DocumentModalProps {
  entry: DocumentArchiveEntry;
  onClose: () => void;
}

export function DocumentModal({entry, onClose}: DocumentModalProps) {
  const doc = entry.snapshot;
  const isInv = doc.type === 'INVOICE';
  const [copied, setCopied] = useState(false);

  const dueAmount = Number(doc.due ?? Math.max(0, doc.total - Number(doc.paid ?? 0)));
  const paidAmount = Number(doc.paid ?? 0);
  const paidPct =
    doc.total > 0 ? Math.round((paidAmount / doc.total) * 100) : 0;
  const isPaidOff = isInv && dueAmount === 0;
  const paymentLabel =
    dueAmount === 0
      ? 'LUNAS'
      : paidAmount > 0
        ? `DIBAYAR SEBAGIAN (${paidPct}%)`
        : 'BELUM DIBAYAR (TAGIHAN)';

  async function handleCopyBillingText() {
    const msg = buildInvoiceShareMessage({
      no: doc.no,
      qtnNo: doc.qtnNo,
      company: doc.company,
      pic: doc.pic,
      date: doc.date,
      dueDate: doc.dueDate,
      total: doc.total,
      paid: paidAmount,
      due: dueAmount,
    });
    try {
      await navigator.clipboard.writeText(msg);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // ignore clipboard errors
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-[1px] overflow-y-auto p-4 sm:p-8 flex justify-center items-start"
      role="dialog"
      aria-modal="true"
      aria-label={`Pratinjau ${doc.type} ${doc.no}`}
    >
      <div className="w-full max-w-[820px] bg-white rounded-xl border border-slate-200 shadow-2xl overflow-hidden print-only-sheet">
        {/* Action Header (hidden when printing) */}
        <div className="no-print flex flex-wrap items-center justify-between gap-4 px-6 py-4 bg-slate-50 border-b border-slate-200">
          <div>
            <div className="text-sm font-semibold text-slate-900">
              {isInv ? (isPaidOff ? 'INVOICE · LUNAS' : 'INVOICE / TAGIHAN') : 'QUOTATION'} · {doc.no}
            </div>
            <div className="text-xs text-slate-500">
              {entry.versionLabel} · Diarsipkan {entry.date} oleh{' '}
              {entry.createdBy}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isInv && (
              <button
                type="button"
                onClick={() => void handleCopyBillingText()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer whitespace-nowrap"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-700" />
                    Teks Tersalin
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    {isPaidOff ? 'Salin Teks Lunas' : 'Salin Teks Tagihan'}
                  </>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 rounded-lg bg-[#17324d] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1e4266] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Printer className="h-4 w-4" />
              Cetak / Simpan PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              <X className="h-4 w-4" />
              Tutup
            </button>
          </div>
        </div>

        {/* Printable A4 Sheet */}
        <div className="p-8 sm:p-12 text-[#26384d] text-[13px] leading-relaxed bg-white">
          {/* Letterhead */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b-4 border-[#c59a45]">
            <SqsLogo className="h-14 sm:h-16 w-auto max-w-[240px] shrink-0" />
            <div className="sm:text-right">
              <div className="text-lg font-bold text-[#17324d] tracking-tight font-display">
                {SQS_COMPANY.COMPANY}
              </div>
              <div className="text-xs text-slate-600 mt-1">
                {SQS_COMPANY.ADDRESS}
              </div>
              <div className="text-xs text-slate-600">
                {SQS_COMPANY.EMAIL} | {SQS_COMPANY.PHONE}
              </div>
            </div>
          </div>

          {/* Document Title & Invoice Billing Status */}
          <div className="my-6 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div>
              {isInv && (
                isPaidOff ? (
                  <div className="inline-flex items-center gap-2.5">
                    <span className="inline-block rounded-md border-2 border-emerald-700 bg-emerald-50 px-3.5 py-1 text-sm font-extrabold tracking-widest text-emerald-700 uppercase">
                      LUNAS
                    </span>
                    <span className="text-xs font-semibold text-emerald-800">
                      Pembayaran Diterima Penuh
                    </span>
                  </div>
                ) : (
                  <div
                    className={`inline-block text-xs font-bold tracking-wide uppercase ${
                      paidAmount > 0 ? 'text-amber-700' : 'text-red-700'
                    }`}
                  >
                    Status: {paymentLabel}
                  </div>
                )
              )}
            </div>
            <div className="text-right text-[#17324d] text-3xl font-bold tracking-tight font-display">
              {isInv ? (isPaidOff ? 'INVOICE' : 'INVOICE / TAGIHAN') : 'QUOTATION'}
            </div>
          </div>

          {/* Meta Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 mb-7">
            <div className="sm:col-span-8 space-y-1">
              <div>
                <span className="font-semibold text-slate-800">Nomor:</span>{' '}
                <span className="font-mono">{doc.no}</span>
              </div>
              {isInv && doc.qtnNo && (
                <div>
                  <span className="font-semibold text-slate-800">
                    Ref. Quotation:
                  </span>{' '}
                  <span className="font-mono">{doc.qtnNo}</span>
                </div>
              )}
              <div>
                <span className="font-semibold text-slate-800">Kepada:</span>{' '}
                {doc.company}
              </div>
              <div>
                <span className="font-semibold text-slate-800">PIC:</span>{' '}
                {doc.pic || '-'}
              </div>
              <div>
                <span className="font-semibold text-slate-800">Alamat:</span>{' '}
                {doc.address || '-'}
              </div>
            </div>
            <div className="sm:col-span-4 sm:text-right space-y-1">
              <div>
                <span className="font-semibold text-slate-800">Tanggal:</span>{' '}
                {formatDateIndo(doc.date)}
              </div>
              <div>
                <span className="font-semibold text-slate-800">
                  {isInv ? 'Jatuh Tempo:' : 'Berlaku Sampai:'}
                </span>{' '}
                <div>
                  {formatDateIndo(isInv ? doc.dueDate : doc.validUntil)}
                </div>
              </div>
            </div>
          </div>

          {/* Line Items Table */}
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="bg-[#17324d] text-white">
                <th className="border border-[#17324d] px-3 py-2.5 text-center w-10">
                  No
                </th>
                <th className="border border-[#17324d] px-3 py-2.5 text-left">
                  Deskripsi
                </th>
                <th className="border border-[#17324d] px-3 py-2.5 text-center w-14">
                  Qty
                </th>
                <th className="border border-[#17324d] px-3 py-2.5 text-right w-32">
                  Harga Satuan
                </th>
                <th className="border border-[#17324d] px-3 py-2.5 text-right w-32">
                  Diskon
                </th>
                <th className="border border-[#17324d] px-3 py-2.5 text-right w-32">
                  Jumlah
                </th>
              </tr>
            </thead>
            <tbody>
              {doc.items.map((it, idx) => {
                const gross = Number(it.qty) * Number(it.price);
                const cut = calcDiscount(
                  gross,
                  it.discountType,
                  it.discountValue
                );
                const discountLabel =
                  it.discountType === 'persen'
                    ? `${it.discountValue}% (${formatRupiah(cut)})`
                    : formatRupiah(cut);
                return (
                  <tr key={`${it.code}-${idx}`}>
                    <td className="border border-slate-300 px-3 py-2 text-center font-mono">
                      {idx + 1}
                    </td>
                    <td className="border border-slate-300 px-3 py-2">
                      {it.description}
                    </td>
                    <td className="border border-slate-300 px-3 py-2 text-center font-mono">
                      {it.qty}
                    </td>
                    <td className="border border-slate-300 px-3 py-2 text-right font-mono">
                      {formatRupiah(it.price)}
                    </td>
                    <td className="border border-slate-300 px-3 py-2 text-right font-mono">
                      {discountLabel}
                    </td>
                    <td className="border border-slate-300 px-3 py-2 text-right font-mono font-medium">
                      {formatRupiah(it.total)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {/* Totals */}
          <div className="mt-5 flex justify-end">
            <table className="w-full sm:w-80 border-collapse text-xs">
              <tbody>
                <tr>
                  <td className="py-2 px-2 border-b border-slate-200">
                    Subtotal
                  </td>
                  <td className="py-2 px-2 border-b border-slate-200 text-right font-mono">
                    {formatRupiah(doc.subtotal)}
                  </td>
                </tr>
                <tr>
                  <td className="py-2 px-2 border-b border-slate-200">
                    Total Diskon
                  </td>
                  <td className="py-2 px-2 border-b border-slate-200 text-right font-mono">
                    {formatRupiah(doc.discount)}
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 px-2 border-b-2 border-[#c59a45] text-sm font-bold text-[#17324d]">
                    {isInv ? 'Total Tagihan' : 'Total'}
                  </td>
                  <td className="py-2.5 px-2 border-b-2 border-[#c59a45] text-right font-mono text-sm font-bold text-[#17324d]">
                    {formatRupiah(doc.total)}
                  </td>
                </tr>
                {isInv && (
                  isPaidOff ? (
                    <>
                      <tr>
                        <td className="py-2 px-2 border-b border-slate-200">
                          Total Dibayar (100%)
                        </td>
                        <td className="py-2 px-2 border-b border-slate-200 text-right font-mono font-semibold text-emerald-700">
                          {formatRupiah(paidAmount)}
                        </td>
                      </tr>
                      <tr className="bg-emerald-50">
                        <td className="py-2.5 px-2 border-b border-emerald-200 text-sm font-bold text-emerald-800">
                          Status Pembayaran
                        </td>
                        <td className="py-2.5 px-2 border-b border-emerald-200 text-right text-base font-extrabold tracking-wider text-emerald-700">
                          LUNAS
                        </td>
                      </tr>
                    </>
                  ) : (
                    <>
                      <tr>
                        <td className="py-2 px-2 border-b border-slate-200">
                          Sudah Dibayar / DP{paidAmount > 0 ? ` (${paidPct}%)` : ''}
                        </td>
                        <td className="py-2 px-2 border-b border-slate-200 text-right font-mono">
                          {formatRupiah(paidAmount)}
                        </td>
                      </tr>
                      <tr className="bg-slate-50">
                        <td className="py-2.5 px-2 border-b border-slate-300 text-base font-bold text-[#17324d]">
                          Sisa Tagihan
                        </td>
                        <td className="py-2.5 px-2 border-b border-slate-300 text-right font-mono text-base font-bold text-[#17324d]">
                          {formatRupiah(dueAmount)}
                        </td>
                      </tr>
                    </>
                  )
                )}
              </tbody>
            </table>
          </div>

          {/* Payment Bank Transfer / Settlement Confirmation */}
          {isInv && (
            isPaidOff ? (
              <div className="mt-6 rounded-lg border border-emerald-300 bg-emerald-50/60 px-4 py-3 text-xs space-y-1">
                <div className="font-bold text-emerald-800 uppercase tracking-wide">
                  Keterangan Pelunasan · LUNAS
                </div>
                <div className="text-slate-700">
                  Pembayaran sebesar{' '}
                  <span className="font-mono font-bold text-emerald-800">
                    {formatRupiah(paidAmount)}
                  </span>{' '}
                  telah diterima penuh oleh{' '}
                  <span className="font-semibold">{SQS_COMPANY.COMPANY}</span>.
                  Terima kasih atas kepercayaan dan kerja sama Anda.
                </div>
              </div>
            ) : (
              <div className="mt-6 rounded-lg border border-[#c59a45]/60 bg-amber-50/40 px-4 py-3 text-xs space-y-1">
                <div className="font-bold text-[#17324d]">
                  Informasi Pembayaran (Transfer Bank)
                </div>
                <div className="text-slate-800">
                  Transfer ke{' '}
                  <span className="font-mono font-bold text-[#17324d]">
                    {SQS_COMPANY.BANK_ACCOUNT}
                  </span>{' '}
                  <span className="font-semibold">({SQS_COMPANY.BANK_NAME})</span>{' '}
                  a.n.{' '}
                  <span className="font-semibold">{SQS_COMPANY.BANK_HOLDER}</span>
                </div>
                <div className="text-slate-600">
                  Mohon selesaikan pembayaran sebelum{' '}
                  <span className="font-semibold text-slate-800">
                    {formatDateIndo(doc.dueDate)}
                  </span>{' '}
                  dan konfirmasi bukti transfer ke {SQS_COMPANY.PHONE} /{' '}
                  {SQS_COMPANY.EMAIL}.
                </div>
              </div>
            )
          )}

          {doc.notes && (
            <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs">
              <span className="font-semibold text-slate-800">Catatan:</span>{' '}
              {doc.notes}
            </div>
          )}

          {/* Signature */}
          <div className="mt-10 flex justify-end">
            <div className="w-72 text-center text-xs">
              <div>Hormat kami,</div>
              <div className="font-bold text-[#17324d] mt-0.5">
                {SQS_COMPANY.COMPANY}
              </div>
              <div className="flex justify-center my-2">
                <DirectorSignature className="h-20 w-auto max-w-[230px]" />
              </div>
              <div className="font-bold underline text-[#17324d]">
                {SQS_COMPANY.DIRECTOR}
              </div>
              <div className="text-slate-600">{SQS_COMPANY.DIRECTOR_TITLE}</div>
            </div>
          </div>

          {/* Footer */}
          <div className="mt-8 pt-3 border-t border-[#c59a45] text-center text-[11px] text-slate-500">
            Dokumen diterbitkan melalui SQS Administration System.
          </div>
        </div>
      </div>
    </div>
  );
}
