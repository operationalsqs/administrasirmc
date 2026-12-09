import {useState} from 'react';
import {Check, Copy, Printer, X} from 'lucide-react';
import {
  buildInvoiceShareMessage,
  calcDiscount,
  formatDateIndo,
  formatRupiah,
  parseDocumentNotes,
} from '../lib/format.ts';
import {
  RMC_COMPANY,
  type DocumentArchiveEntry,
} from '../types/sqs.ts';
import {DirectorSignature, RmcLogo, RmcStamp} from './BrandMark.tsx';

interface DocumentModalProps {
  entry: DocumentArchiveEntry;
  onClose: () => void;
}

export function DocumentModal({entry, onClose}: DocumentModalProps) {
  const doc = entry.snapshot;
  const isInv = doc.type === 'INVOICE';
  const [copied, setCopied] = useState(false);
  const parsedNotes = parseDocumentNotes(doc.notes);

  const taxAmt = Number(doc.taxAmount ?? 0);
  const taxRateVal = Number(doc.taxRate ?? 0);
  const hasTax = taxAmt !== 0 || taxRateVal > 0 || Boolean(doc.taxLabel);
  const resolvedTaxLabel = doc.taxLabel || `Pajak (${taxRateVal}%)`;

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

  const hasSecondPage = parsedNotes.length > 0;

  return (
    <div
      className="print-modal-root fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-[1px] overflow-y-auto p-4 sm:p-8 flex justify-center items-start"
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
              {entry.versionLabel} · {hasSecondPage ? '2 Halaman · ' : ''}Diarsipkan {entry.date} oleh{' '}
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
              className="inline-flex items-center gap-2 rounded-lg bg-[#064e2b] px-4 py-2 text-xs font-semibold text-white hover:bg-[#00823b] transition-colors cursor-pointer whitespace-nowrap"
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

        {/* Printable A4 Sheet - Page 1 */}
        <div className="p-6 sm:p-10 print:p-0 text-[#1e3528] text-[13px] print:text-[12px] leading-relaxed print:leading-snug bg-white">
          {/* Letterhead */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 print:pb-3 border-b-4 border-[#009846]">
            <RmcLogo className="h-14 sm:h-16 print:h-12 w-auto max-w-[260px] shrink-0" />
            <div className="sm:text-right max-w-sm">
              <div className="text-lg font-bold text-[#064e2b] tracking-tight font-display">
                {RMC_COMPANY.COMPANY}
              </div>
              <div className="text-xs text-slate-600 mt-1">
                {RMC_COMPANY.ADDRESS}
              </div>
              <div className="text-xs text-slate-600">
                {RMC_COMPANY.EMAIL} | {RMC_COMPANY.PHONE}
              </div>
            </div>
          </div>

          {/* Document Title & Invoice Billing Status */}
          <div className="my-5 print:my-3 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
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
            <div className="text-right text-[#064e2b] text-2xl sm:text-3xl print:text-2xl font-bold tracking-tight font-display">
              {isInv ? (isPaidOff ? 'INVOICE' : 'INVOICE / TAGIHAN') : 'QUOTATION'}
            </div>
          </div>

          {/* Meta Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 mb-5 print:mb-3.5">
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
              <tr className="bg-[#064e2b] text-white">
                <th className="border border-[#064e2b] px-3 py-2 print:py-1.5 text-center w-10">
                  No
                </th>
                <th className="border border-[#064e2b] px-3 py-2 print:py-1.5 text-left">
                  Deskripsi
                </th>
                <th className="border border-[#064e2b] px-3 py-2 print:py-1.5 text-center w-14">
                  Qty
                </th>
                <th className="border border-[#064e2b] px-3 py-2 print:py-1.5 text-right w-32">
                  Harga Satuan
                </th>
                <th className="border border-[#064e2b] px-3 py-2 print:py-1.5 text-right w-32">
                  Diskon
                </th>
                <th className="border border-[#064e2b] px-3 py-2 print:py-1.5 text-right w-32">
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
                    <td className="border border-slate-300 px-3 py-1.5 text-center font-mono">
                      {idx + 1}
                    </td>
                    <td className="border border-slate-300 px-3 py-1.5">
                      {it.description}
                    </td>
                    <td className="border border-slate-300 px-3 py-1.5 text-center font-mono">
                      {it.qty}
                    </td>
                    <td className="border border-slate-300 px-3 py-1.5 text-right font-mono">
                      {formatRupiah(it.price)}
                    </td>
                    <td className="border border-slate-300 px-3 py-1.5 text-right font-mono">
                      {discountLabel}
                    </td>
                    <td className="border border-slate-300 px-3 py-1.5 text-right font-mono font-medium">
                      {formatRupiah(it.total)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {/* Totals */}
          <div className="print-avoid-break mt-4 print:mt-3 flex justify-end">
            <table className="w-full sm:w-80 border-collapse text-xs">
              <tbody>
                <tr>
                  <td className="py-2 print:py-1.5 px-2 border-b border-slate-200">
                    Subtotal
                  </td>
                  <td className="py-2 print:py-1.5 px-2 border-b border-slate-200 text-right font-mono">
                    {formatRupiah(doc.subtotal)}
                  </td>
                </tr>
                <tr>
                  <td className="py-2 print:py-1.5 px-2 border-b border-slate-200">
                    Total Diskon
                  </td>
                  <td className="py-2 print:py-1.5 px-2 border-b border-slate-200 text-right font-mono">
                    {formatRupiah(doc.discount)}
                  </td>
                </tr>
                <tr>
                  <td className="py-2 print:py-1.5 px-2 border-b border-slate-200">
                    {hasTax ? resolvedTaxLabel : 'Pajak (0%)'}
                  </td>
                  <td className="py-2 print:py-1.5 px-2 border-b border-slate-200 text-right font-mono">
                    {!hasTax
                      ? 'Rp 0'
                      : taxAmt < 0
                        ? `- ${formatRupiah(Math.abs(taxAmt))}`
                        : formatRupiah(taxAmt)}
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 print:py-2 px-2 border-b-2 border-[#009846] text-sm font-bold text-[#064e2b]">
                    {isInv ? 'Total Tagihan' : 'Total'}
                  </td>
                  <td className="py-2.5 print:py-2 px-2 border-b-2 border-[#009846] text-right font-mono text-sm font-bold text-[#064e2b]">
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
                        <td className="py-2.5 px-2 border-b border-slate-300 text-base font-bold text-[#064e2b]">
                          Sisa Tagihan
                        </td>
                        <td className="py-2.5 px-2 border-b border-slate-300 text-right font-mono text-base font-bold text-[#064e2b]">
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
              <div className="print-avoid-break mt-4 print:mt-3 rounded-lg border border-emerald-300 bg-emerald-50/60 px-4 py-2.5 text-xs space-y-1">
                <div className="font-bold text-emerald-800 uppercase tracking-wide">
                  Keterangan Pelunasan · LUNAS
                </div>
                <div className="text-slate-700">
                  Pembayaran sebesar{' '}
                  <span className="font-mono font-bold text-emerald-800">
                    {formatRupiah(paidAmount)}
                  </span>{' '}
                  telah diterima penuh oleh{' '}
                  <span className="font-semibold">{RMC_COMPANY.COMPANY}</span>.
                  Terima kasih atas kepercayaan dan kerja sama Anda.
                </div>
              </div>
            ) : (
              <div className="print-avoid-break mt-4 print:mt-3 rounded-lg border border-[#009846]/45 bg-emerald-50/45 px-4 py-2.5 text-xs space-y-1">
                <div className="font-bold text-[#064e2b]">
                  Informasi Pembayaran (Transfer Bank)
                </div>
                <div className="text-slate-800">
                  Transfer ke{' '}
                  <span className="font-mono font-bold text-[#064e2b]">
                    {RMC_COMPANY.BANK_ACCOUNT}
                  </span>{' '}
                  <span className="font-semibold">({RMC_COMPANY.BANK_NAME})</span>{' '}
                  a.n.{' '}
                  <span className="font-semibold">{RMC_COMPANY.BANK_HOLDER}</span>
                </div>
                <div className="text-slate-600">
                  Mohon selesaikan pembayaran sebelum{' '}
                  <span className="font-semibold text-slate-800">
                    {formatDateIndo(doc.dueDate)}
                  </span>{' '}
                  dan konfirmasi bukti transfer ke {RMC_COMPANY.PHONE} /{' '}
                  {RMC_COMPANY.EMAIL}.
                </div>
              </div>
            )
          )}

          {/* Signature with RMC Stamp */}
          <div className="print-avoid-break mt-6 print:mt-4 flex justify-end">
            <div className="w-72 text-center text-xs">
              <div>Hormat kami,</div>
              <div className="font-bold text-[#064e2b] mt-0.5">
                Ketua RMC
              </div>
              <div className="relative flex items-center justify-center my-1.5 min-h-[76px]">
                <RmcStamp className="absolute left-9 top-1/2 -translate-y-1/2" />
                <DirectorSignature className="relative z-10 h-[72px] w-auto max-w-[220px]" />
              </div>
              <div className="font-bold underline text-[#064e2b]">
                {RMC_COMPANY.DIRECTOR}
              </div>
            </div>
          </div>

          {/* Footer Page 1 */}
          <div className="print-avoid-break mt-5 print:mt-3 pt-2.5 border-t border-[#009846] flex items-center justify-between text-[11px] text-slate-500">
            <span>
              Dokumen diterbitkan melalui sistem {RMC_COMPANY.COMPANY}.
            </span>
            {hasSecondPage && (
              <span className="font-mono text-slate-400">Halaman 1 dari 2</span>
            )}
          </div>
        </div>

        {/* Printable A4 Sheet - Page 2 (Notes Only) */}
        {hasSecondPage && (
          <>
            <div className="no-print bg-slate-200/80 border-y border-slate-300 px-6 py-2.5 flex items-center justify-center gap-3 text-[11px] font-semibold uppercase tracking-widest text-slate-500">
              <span>Halaman 2 · Catatan</span>
            </div>

            <div className="print-page-break p-6 sm:p-10 print:p-0 text-[#1e3528] text-[13px] leading-relaxed bg-white">
              <div className="rounded-xl border border-slate-200/70 border-l-4 border-l-[#009846]/45 bg-slate-50/45 px-5 py-4 text-xs leading-relaxed text-slate-600 opacity-75">
                <div className="font-semibold uppercase tracking-wider text-[11px] text-slate-500 mb-3">
                  Note · Catatan
                </div>
                <div className="space-y-2.5">
                  {parsedNotes.map((item, idx) =>
                    item.kind === 'heading' ? (
                      <div
                        key={idx}
                        className="font-semibold text-slate-700 pt-1 text-[12px]"
                      >
                        {item.text}
                      </div>
                    ) : item.kind === 'point' ? (
                      <div key={idx} className="flex items-start gap-2.5">
                        <span className="font-semibold text-slate-600 shrink-0 min-w-[20px]">
                          {item.marker}
                        </span>
                        <div>
                          {item.title && (
                            <div className="font-semibold text-slate-700">
                              {item.title}
                            </div>
                          )}
                          <div>{item.text}</div>
                        </div>
                      </div>
                    ) : (
                      <div key={idx}>{item.text}</div>
                    )
                  )}
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
