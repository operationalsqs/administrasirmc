import {useEffect, useMemo, useState, type FormEvent} from 'react';
import {
  Check,
  Copy,
  CreditCard,
  FileText,
  Mail,
  Plus,
  Search,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import {
  addDaysToYmd,
  addDaysYmd,
  buildInvoiceShareMessage,
  formatDateIndo,
  formatRupiah,
  todayYmd,
} from '../../lib/format.ts';
import {ROLE_PERMISSIONS} from '../../lib/rbac.ts';
import {
  deleteSqsInvoice,
  saveSqsInvoice,
  updateSqsInvoicePayment,
} from '../../lib/sheetsService.ts';
import type {
  AppDataPayload,
  DocumentArchiveEntry,
  InvoiceSummary,
  PaymentStatus,
} from '../../types/sqs.ts';
import type {ConfirmRequest} from '../ConfirmDialog.tsx';
import {RupiahInput} from '../RupiahInput.tsx';
import {PaymentStatusLabel} from '../StatusText.tsx';

interface InvoiceViewProps {
  data: AppDataPayload;
  accessToken: string;
  spreadsheetId: string;
  preselectedQtnNo?: string | null;
  onClearPreselectedQtn?: () => void;
  onRefresh: () => Promise<void>;
  onPatchData?: (updater: (prev: AppDataPayload) => AppDataPayload) => void;
  onOpenArchiveDoc: (entry: DocumentArchiveEntry) => void;
  onConfirm: (req: ConfirmRequest) => void;
}

export function InvoiceView({
  data,
  accessToken,
  spreadsheetId,
  preselectedQtnNo,
  onClearPreselectedQtn,
  onRefresh,
  onPatchData,
  onOpenArchiveDoc,
  onConfirm,
}: InvoiceViewProps) {
  const canCreateDraft = ROLE_PERMISSIONS.canCreateInvoiceDraft(data.user.role);
  const canVerifyPayment = ROLE_PERMISSIONS.canVerifyInvoicePayment(data.user.role);
  const canDelete = ROLE_PERMISSIONS.canDeleteInvoice(data.user.role);

  const [showBuilder, setShowBuilder] = useState(false);
  const [search, setSearch] = useState('');
  const [payFilter, setPayFilter] = useState<'Semua' | PaymentStatus>('Semua');

  const eligibleQuotations = useMemo(() => {
    const invoicedQtnNos = new Set(data.invoices.map((i) => i.qtnNo));
    return data.quotations.filter((q) => !invoicedQtnNos.has(q.no));
  }, [data.quotations, data.invoices]);

  const [selectedQtnNo, setSelectedQtnNo] = useState('');
  const [date, setDate] = useState(todayYmd());
  const [dueDateMode, setDueDateMode] = useState<'date' | 'custom'>('date');
  const [dueDate, setDueDate] = useState(addDaysYmd(14));
  const [dueDateCustom, setDueDateCustom] = useState('');
  const [initialPaidMode, setInitialPaidMode] = useState<'nominal' | 'persen'>(
    'nominal'
  );
  const [initialPaidInput, setInitialPaidInput] = useState(0);
  const [submitting, setSubmitting] = useState(false);

  const [editingInv, setEditingInv] = useState<InvoiceSummary | null>(null);
  const [editPaidMode, setEditPaidMode] = useState<'nominal' | 'persen'>(
    'nominal'
  );
  const [editPaidInput, setEditPaidInput] = useState(0);
  const [editDueDateMode, setEditDueDateMode] = useState<'date' | 'custom'>(
    'date'
  );
  const [editDueDate, setEditDueDate] = useState(todayYmd());
  const [editDueDateCustom, setEditDueDateCustom] = useState('');

  const [shareInv, setShareInv] = useState<InvoiceSummary | null>(null);
  const [copiedShare, setCopiedShare] = useState(false);

  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
    actionInvNo?: string;
  } | null>(null);

  // Automatically open billing builder if navigated from a Quotation row
  useEffect(() => {
    if (!preselectedQtnNo) return;
    const exists = eligibleQuotations.some((q) => q.no === preselectedQtnNo);
    if (exists) {
      setSelectedQtnNo(preselectedQtnNo);
      setInitialPaidMode('nominal');
      setInitialPaidInput(0);
      setShowBuilder(true);
      setFeedback(null);
    }
    onClearPreselectedQtn?.();
  }, [preselectedQtnNo, eligibleQuotations, onClearPreselectedQtn]);

  const activeQtnNo =
    selectedQtnNo && eligibleQuotations.some((q) => q.no === selectedQtnNo)
      ? selectedQtnNo
      : eligibleQuotations[0]?.no ?? '';

  const activeQtn = useMemo(
    () => eligibleQuotations.find((q) => q.no === activeQtnNo) ?? null,
    [eligibleQuotations, activeQtnNo]
  );

  const computedInitialPaid = useMemo(() => {
    if (!activeQtn || !canVerifyPayment) return 0;
    if (initialPaidMode === 'persen') {
      const pct = Math.max(0, Math.min(100, Number(initialPaidInput) || 0));
      return Math.round((activeQtn.total * pct) / 100);
    }
    return Math.max(0, Math.min(activeQtn.total, Math.round(Number(initialPaidInput) || 0)));
  }, [activeQtn, canVerifyPayment, initialPaidMode, initialPaidInput]);

  const computedEditedPaid = useMemo(() => {
    if (!editingInv) return 0;
    if (editPaidMode === 'persen') {
      const pct = Math.max(0, Math.min(100, Number(editPaidInput) || 0));
      return Math.round((editingInv.total * pct) / 100);
    }
    return Math.max(0, Math.min(editingInv.total, Math.round(Number(editPaidInput) || 0)));
  }, [editingInv, editPaidMode, editPaidInput]);

  const filteredInvoices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.invoices.filter((inv) => {
      if (payFilter !== 'Semua' && inv.status !== payFilter) return false;
      if (!q) return true;
      return (
        inv.no.toLowerCase().includes(q) ||
        inv.qtnNo.toLowerCase().includes(q) ||
        inv.company.toLowerCase().includes(q)
      );
    });
  }, [data.invoices, search, payFilter]);

  function handleCreateInvoice(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    if (!activeQtn) {
      setFeedback({
        type: 'error',
        text: 'Tidak ada Quotation yang siap dibuatkan Invoice Tagihan.',
      });
      return;
    }

    const resolvedDueDate =
      dueDateMode === 'custom' ? dueDateCustom.trim() : dueDate.trim();
    if (!resolvedDueDate) {
      setFeedback({
        type: 'error',
        text: 'Isi Jatuh Tempo terlebih dahulu.',
      });
      return;
    }

    const safePaid = computedInitialPaid;
    const due = Math.max(0, activeQtn.total - safePaid);
    const statusLabel =
      due === 0 ? 'LUNAS' : safePaid > 0 ? 'Dibayar Sebagian' : 'Belum Dibayar (Tagihan)';

    onConfirm({
      title: due === 0 ? 'Terbitkan Invoice Lunas' : 'Terbitkan Invoice Tagihan Client',
      description:
        due === 0
          ? `Invoice dari ${activeQtn.no} (${activeQtn.company}) dengan total ${formatRupiah(activeQtn.total)} yang sudah dibayar penuh (Status: LUNAS) akan disimpan ke Google Sheets. Lanjutkan?`
          : `Invoice tagihan dari ${activeQtn.no} (${activeQtn.company}) dengan jatuh tempo ${formatDateIndo(resolvedDueDate)}, total ${formatRupiah(activeQtn.total)}, sudah dibayar ${formatRupiah(safePaid)}, dan sisa tagihan ${formatRupiah(due)} (${statusLabel}) akan disimpan ke Google Sheets. Lanjutkan?`,
      confirmLabel: due === 0 ? 'Terbitkan Invoice Lunas' : 'Terbitkan Tagihan',
      onConfirm: async () => {
        setSubmitting(true);
        try {
          const res = await saveSqsInvoice(
            spreadsheetId,
            accessToken,
            data.user,
            {qtnNo: activeQtn.no, date, dueDate: resolvedDueDate, paid: safePaid}
          );
          onPatchData?.((prev) => {
            const partnerPhone =
              prev.mitra.find(
                (m) => m.name.trim().toLowerCase() === activeQtn.company.trim().toLowerCase()
              )?.phone ?? '';
            const qtnArchive = prev.archive.find(
              (a) => a.type === 'QUOTATION' && a.number === activeQtn.no
            );
            const paymentStatus = res.status as PaymentStatus;
            const newInvoice: InvoiceSummary = {
              no: res.no,
              qtnNo: activeQtn.no,
              company: activeQtn.company,
              pic: activeQtn.pic,
              address: activeQtn.address,
              email: activeQtn.email,
              phone: partnerPhone || undefined,
              date,
              dueDate: resolvedDueDate,
              subtotal: activeQtn.subtotal,
              discount: activeQtn.discount,
              taxLabel: activeQtn.taxLabel,
              taxRate: activeQtn.taxRate,
              taxAmount: activeQtn.taxAmount,
              total: res.total,
              paid: res.paid,
              due: res.due,
              status: paymentStatus,
              notes: activeQtn.notes,
            };
            const newArchive: DocumentArchiveEntry = {
              id: `INV-${res.no}`,
              date,
              type: 'INVOICE',
              number: res.no,
              company: activeQtn.company,
              createdBy: data.user.userId,
              versionLabel: 'SHEETS-SNAPSHOT',
              snapshot: {
                type: 'INVOICE',
                no: res.no,
                qtnNo: activeQtn.no,
                company: activeQtn.company,
                pic: activeQtn.pic,
                address: activeQtn.address,
                email: activeQtn.email,
                phone: partnerPhone || qtnArchive?.snapshot.phone || '',
                date,
                dueDate: resolvedDueDate,
                subtotal: activeQtn.subtotal,
                discount: activeQtn.discount,
                taxLabel: activeQtn.taxLabel,
                taxRate: activeQtn.taxRate,
                taxAmount: activeQtn.taxAmount,
                total: res.total,
                paid: res.paid,
                due: res.due,
                paymentStatus,
                notes: activeQtn.notes,
                items: qtnArchive?.snapshot.items ?? [],
              },
            };
            return {
              ...prev,
              invoices: [newInvoice, ...prev.invoices],
              archive: [newArchive, ...prev.archive],
              stats: {
                ...prev.stats,
                invoiceCount: prev.stats.invoiceCount + 1,
                invoiceValue: prev.stats.invoiceValue + res.total,
                unpaidInvoiceCount:
                  prev.stats.unpaidInvoiceCount + (res.due > 0 ? 1 : 0),
                outstandingDue: prev.stats.outstandingDue + res.due,
              },
            };
          });
          await onRefresh();
          setShowBuilder(false);
          setSelectedQtnNo('');
          setInitialPaidInput(0);
          setFeedback({
            type: 'success',
            text:
              res.due === 0
                ? `Invoice ${res.no} berhasil diterbitkan dengan status LUNAS. Siap dikirim ke client.`
                : `Invoice Tagihan ${res.no} berhasil diterbitkan (${res.status} · Sisa tagihan ${formatRupiah(res.due)}). Siap dikirim ke client.`,
            actionInvNo: res.no,
          });
        } catch (err) {
          setFeedback({
            type: 'error',
            text:
              err instanceof Error ? err.message : 'Gagal membuat invoice tagihan.',
          });
        } finally {
          setSubmitting(false);
        }
      },
    });
  }

  function handleUpdatePayment(e: FormEvent) {
    e.preventDefault();
    if (!editingInv) return;
    const invNo = editingInv.no;
    const nextPaid = computedEditedPaid;
    const nextDue = Math.max(0, editingInv.total - nextPaid);
    const nextDueDate =
      editDueDateMode === 'custom'
        ? editDueDateCustom.trim()
        : editDueDate.trim();
    if (!nextDueDate) {
      setFeedback({
        type: 'error',
        text: 'Jatuh tempo tidak boleh kosong.',
      });
      return;
    }

    onConfirm({
      title: nextDue === 0 ? `Lunasi Invoice ${invNo}` : `Perbarui Tagihan ${invNo}`,
      description:
        nextDue === 0
          ? `Invoice ${invNo} akan diperbarui menjadi dibayar penuh ${formatRupiah(nextPaid)} (Status: LUNAS) di Google Sheets. Lanjutkan?`
          : `Tagihan ${invNo} akan diperbarui menjadi sudah dibayar ${formatRupiah(nextPaid)} (sisa ${formatRupiah(nextDue)}) dengan jatuh tempo ${formatDateIndo(nextDueDate)} di Google Sheets. Lanjutkan?`,
      confirmLabel: nextDue === 0 ? 'Simpan Pelunasan' : 'Simpan Perubahan',
      onConfirm: async () => {
        setFeedback(null);
        setSubmitting(true);
        try {
          const res = await updateSqsInvoicePayment(
            spreadsheetId,
            accessToken,
            data.user,
            invNo,
            nextPaid,
            nextDueDate
          );
          const oldDue = editingInv.due;
          const nextStatus = res.status as PaymentStatus;
          onPatchData?.((prev) => ({
            ...prev,
            invoices: prev.invoices.map((inv) =>
              inv.no === invNo
                ? {
                    ...inv,
                    paid: nextPaid,
                    due: res.due,
                    status: nextStatus,
                    dueDate: nextDueDate,
                  }
                : inv
            ),
            archive: prev.archive.map((a) =>
              a.type === 'INVOICE' && a.number === invNo
                ? {
                    ...a,
                    snapshot: {
                      ...a.snapshot,
                      paid: nextPaid,
                      due: res.due,
                      paymentStatus: nextStatus,
                      dueDate: nextDueDate,
                    },
                  }
                : a
            ),
            stats: {
              ...prev.stats,
              unpaidInvoiceCount: Math.max(
                0,
                prev.stats.unpaidInvoiceCount +
                  (res.due > 0 ? 1 : 0) -
                  (oldDue > 0 ? 1 : 0)
              ),
              outstandingDue: Math.max(
                0,
                prev.stats.outstandingDue + (res.due - oldDue)
              ),
            },
          }));
          await onRefresh();
          setEditingInv(null);
          setFeedback({
            type: 'success',
            text:
              res.due === 0
                ? `Invoice ${invNo} telah dilunasi (Status: LUNAS). Invoice siap dicetak atau dikirim ke client.`
                : `Tagihan ${invNo} diperbarui (${res.status} · Sisa tagihan ${formatRupiah(res.due)} · Jatuh tempo ${formatDateIndo(nextDueDate)}).`,
            actionInvNo: invNo,
          });
        } catch (err) {
          setFeedback({
            type: 'error',
            text:
              err instanceof Error
                ? err.message
                : 'Gagal memperbarui pembayaran.',
          });
        } finally {
          setSubmitting(false);
        }
      },
    });
  }

  function handleOpenPdf(invNo: string) {
    const entry = data.archive.find(
      (a) => a.type === 'INVOICE' && a.number === invNo
    );
    if (entry) {
      onOpenArchiveDoc(entry);
    } else {
      setFeedback({
        type: 'error',
        text: `Dokumen untuk ${invNo} belum ditemukan.`,
      });
    }
  }

  function handleDeleteInvoice(invNo: string, company: string) {
    setFeedback(null);
    onConfirm({
      title: `Hapus Invoice ${invNo}?`,
      description: `Invoice ${invNo} (${company}) beserta rincian baris dan arsipnya akan dihapus permanen dari Google Sheets. Tindakan ini tidak dapat dibatalkan.`,
      confirmLabel: 'Hapus Invoice',
      variant: 'danger',
      onConfirm: async () => {
        try {
          await deleteSqsInvoice(
            spreadsheetId,
            accessToken,
            data.user,
            invNo
          );
          onPatchData?.((prev) => {
            const removed = prev.invoices.find((inv) => inv.no === invNo);
            return {
              ...prev,
              invoices: prev.invoices.filter((inv) => inv.no !== invNo),
              archive: prev.archive.filter(
                (a) => !(a.type === 'INVOICE' && a.number === invNo)
              ),
              stats: {
                ...prev.stats,
                invoiceCount: Math.max(
                  0,
                  prev.stats.invoiceCount - (removed ? 1 : 0)
                ),
                invoiceValue: Math.max(
                  0,
                  prev.stats.invoiceValue - (removed?.total ?? 0)
                ),
                unpaidInvoiceCount: Math.max(
                  0,
                  prev.stats.unpaidInvoiceCount -
                    (removed && removed.due > 0 ? 1 : 0)
                ),
                outstandingDue: Math.max(
                  0,
                  prev.stats.outstandingDue - (removed?.due ?? 0)
                ),
              },
            };
          });
          await onRefresh();
          setFeedback({
            type: 'success',
            text: `Invoice ${invNo} berhasil dihapus dari Google Sheets.`,
          });
        } catch (err) {
          setFeedback({
            type: 'error',
            text:
              err instanceof Error ? err.message : 'Gagal menghapus invoice.',
          });
        }
      },
    });
  }

  function openShareModal(inv: InvoiceSummary) {
    setCopiedShare(false);
    setShareInv(inv);
  }

  async function handleCopyShareMessage(inv: InvoiceSummary) {
    const text = buildInvoiceShareMessage({
      no: inv.no,
      qtnNo: inv.qtnNo,
      company: inv.company,
      pic: inv.pic,
      date: inv.date,
      dueDate: inv.dueDate,
      total: inv.total,
      paid: inv.paid,
      due: inv.due,
    });
    try {
      await navigator.clipboard.writeText(text);
      setCopiedShare(true);
      setTimeout(() => setCopiedShare(false), 2500);
    } catch {
      setFeedback({
        type: 'error',
        text: 'Gagal menyalin otomatis. Silakan blok dan salin teks tagihan secara manual.',
      });
    }
  }

  const actionInvObj = useMemo(() => {
    if (!feedback?.actionInvNo) return null;
    return data.invoices.find((i) => i.no === feedback.actionInvNo) ?? null;
  }, [feedback, data.invoices]);

  const shareMessage = useMemo(() => {
    if (!shareInv) return '';
    return buildInvoiceShareMessage({
      no: shareInv.no,
      qtnNo: shareInv.qtnNo,
      company: shareInv.company,
      pic: shareInv.pic,
      date: shareInv.date,
      dueDate: shareInv.dueDate,
      total: shareInv.total,
      paid: shareInv.paid,
      due: shareInv.due,
    });
  }, [shareInv]);

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          className={`rounded-xl border px-5 py-3.5 text-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            feedback.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-[#365314]'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          <span>{feedback.text}</span>
          {feedback.type === 'success' && actionInvObj && (
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => openShareModal(actionInvObj)}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#111214] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#24272d] cursor-pointer whitespace-nowrap"
              >
                <Send className="h-3.5 w-3.5" />
                {actionInvObj.due === 0
                  ? 'Kirim Invoice Lunas'
                  : actionInvObj.paid > 0
                    ? 'Kirim Sisa Tagihan'
                    : 'Kirim ke Client'}
              </button>
              <button
                type="button"
                onClick={() => handleOpenPdf(actionInvObj.no)}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#dce0e6] bg-[#f2f4f7] px-3 py-1.5 text-xs font-semibold text-[#3f6212] hover:bg-[#e9ecf1] cursor-pointer whitespace-nowrap"
              >
                <FileText className="h-3.5 w-3.5" />
                Buka PDF
              </button>
            </div>
          )}
        </div>
      )}

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="h-4 w-4 text-[#6b7280] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari invoice, QTN, atau klien..."
              className="pl-10 pr-4 py-2 rounded-full border border-[#dce0e6] bg-[#f6f7f9] text-xs text-[#181a1f] placeholder:text-[#868d9b] w-64 focus:border-[#111214] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] border border-[#e6e8ec] rounded-full">
            {(
              ['Semua', 'Belum Dibayar', 'Dibayar Sebagian', 'Lunas'] as const
            ).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setPayFilter(st)}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-full transition-colors cursor-pointer whitespace-nowrap ${
                  payFilter === st
                    ? 'bg-[#111214] text-white font-semibold'
                    : 'text-[#6b7280] hover:text-[#111214]'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        {canCreateDraft && (
          <button
            type="button"
            onClick={() => {
              setFeedback(null);
              if (!selectedQtnNo && eligibleQuotations[0]) {
                setSelectedQtnNo(eligibleQuotations[0].no);
              }
              setInitialPaidMode('nominal');
              setInitialPaidInput(0);
              setShowBuilder(!showBuilder);
            }}
            className="inline-flex items-center gap-2 rounded-full bg-[#111214] px-4 py-2 text-xs font-semibold text-white hover:bg-[#24272d] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {showBuilder ? (
              <>
                <X className="h-4 w-4" />
                Tutup Form
              </>
            ) : (
              <>
                <Plus className="h-4 w-4" />
                {canVerifyPayment ? 'Buat Invoice Tagihan' : 'Buat Draft Invoice'}
              </>
            )}
          </button>
        )}
      </div>

      {showBuilder && canCreateDraft && (
        <section className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] p-6">
          <h2 className="text-base font-bold text-[#111214] font-display mb-1">
            Terbitkan Invoice Tagihan dari Quotation
          </h2>
          <p className="text-xs text-[#6b7280] mb-5">
            Setiap Quotation yang dibuat langsung siap diterbitkan sebagai
            Invoice Tagihan (status awal <b>Belum Dibayar</b> kecuali Anda
            mengisi DP awal).
          </p>

          {eligibleQuotations.length === 0 ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800">
              Semua Quotation yang ada sudah memiliki Invoice Tagihan. Buat
              Quotation baru terlebih dahulu di menu <b>Quotation</b>.
            </div>
          ) : (
            <form onSubmit={handleCreateInvoice} className="space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
                <div className="md:col-span-5">
                  <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                    Pilih Quotation
                  </label>
                  <select
                    required
                    value={activeQtnNo}
                    onChange={(e) => setSelectedQtnNo(e.target.value)}
                    className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
                  >
                    {eligibleQuotations.map((q) => (
                      <option key={q.no} value={q.no}>
                        {q.no} — {q.company} ({formatRupiah(q.total)})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-3">
                  <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                    Tanggal Tagihan
                  </label>
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
                  />
                </div>

                <div className="md:col-span-4">
                  <div className="flex items-center justify-between mb-1.5 gap-2">
                    <label className="block text-xs font-medium text-[#4a505c]">
                      Jatuh Tempo
                    </label>
                    <div className="inline-flex rounded-full border border-[#e6e8ec] bg-[#f6f7f9] p-0.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setDueDateMode('date')}
                        className={`px-2.5 py-0.5 rounded-full font-medium cursor-pointer ${
                          dueDateMode === 'date'
                            ? 'bg-[#111214] text-white'
                            : 'text-[#6b7280] hover:text-[#111214]'
                        }`}
                      >
                        Pilih Tanggal
                      </button>
                      <button
                        type="button"
                        onClick={() => setDueDateMode('custom')}
                        className={`px-2.5 py-0.5 rounded-full font-medium cursor-pointer ${
                          dueDateMode === 'custom'
                            ? 'bg-[#111214] text-white'
                            : 'text-[#6b7280] hover:text-[#111214]'
                        }`}
                      >
                        Teks Custom
                      </button>
                    </div>
                  </div>

                  {dueDateMode === 'date' ? (
                    <>
                      <input
                        type="date"
                        required
                        value={dueDate}
                        onChange={(e) => setDueDate(e.target.value)}
                        className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
                      />
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {[
                          {label: 'Hari Ini', days: 0},
                          {label: '+3 Hari', days: 3},
                          {label: '+7 Hari', days: 7},
                          {label: '+14 Hari', days: 14},
                          {label: '+30 Hari', days: 30},
                        ].map((preset) => (
                          <button
                            key={preset.days}
                            type="button"
                            onClick={() =>
                              setDueDate(addDaysToYmd(date, preset.days))
                            }
                            className="rounded-full border border-[#e6e8ec] bg-[#f2f4f7] px-2.5 py-0.5 text-[11px] font-medium text-[#4a505c] hover:border-[#111214] hover:text-[#3f6212] cursor-pointer"
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>
                    </>
                  ) : (
                    <input
                      type="text"
                      required
                      value={dueDateCustom}
                      onChange={(e) => setDueDateCustom(e.target.value)}
                      placeholder="Contoh: H-7 Pelaksanaan / Cash / 7 Hari Kerja"
                      className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] placeholder:text-[#868d9b] focus:border-[#111214] focus:outline-none"
                    />
                  )}
                </div>
              </div>

              {activeQtn && (
                <div className="rounded-2xl border border-[#e6e8ec] bg-[#f2f4f7] p-4 grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
                  <div className="lg:col-span-5 space-y-1 text-xs">
                    <div className="font-semibold text-[#111214]">
                      Ringkasan Tagihan Client
                    </div>
                    <div className="text-[#6b7280]">
                      Kepada:{' '}
                      <span className="font-medium text-[#262a32]">
                        {activeQtn.company}
                      </span>
                    </div>
                    {((activeQtn.taxAmount ?? 0) !== 0 ||
                      (activeQtn.taxRate ?? 0) > 0) && (
                      <div className="text-[#6b7280]">
                        {activeQtn.taxLabel ||
                          `Pajak (${activeQtn.taxRate ?? 0}%)`}
                        :{' '}
                        <span className="font-mono text-[#262a32]">
                          {(activeQtn.taxAmount ?? 0) < 0
                            ? `- ${formatRupiah(Math.abs(activeQtn.taxAmount ?? 0))}`
                            : formatRupiah(activeQtn.taxAmount ?? 0)}
                        </span>
                      </div>
                    )}
                    <div className="text-[#6b7280]">
                      Total Quotation:{' '}
                      <span className="font-mono font-semibold text-[#111214]">
                        {formatRupiah(activeQtn.total)}
                      </span>
                    </div>
                  </div>

                  <div className="lg:col-span-4">
                    {canVerifyPayment ? (
                      <>
                        <label className="block text-xs font-medium text-[#4a505c] mb-1">
                          DP / Sudah Dibayar Awal (biarkan 0 untuk tagihan penuh)
                        </label>
                        <div className="flex items-center gap-1.5">
                          <select
                            value={initialPaidMode}
                            onChange={(e) => {
                              setInitialPaidMode(
                                e.target.value as 'nominal' | 'persen'
                              );
                              setInitialPaidInput(0);
                            }}
                            className="rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-2.5 py-2 text-xs font-medium text-[#181a1f]"
                          >
                            <option value="nominal">Rp</option>
                            <option value="persen">%</option>
                          </select>
                          {initialPaidMode === 'nominal' ? (
                            <RupiahInput
                              value={initialPaidInput}
                              max={activeQtn.total}
                              onChange={setInitialPaidInput}
                              align="left"
                              className="w-full"
                              ariaLabel="DP atau sudah dibayar awal"
                            />
                          ) : (
                            <input
                              type="number"
                              min={0}
                              max={100}
                              value={initialPaidInput}
                              onChange={(e) =>
                                setInitialPaidInput(
                                  Math.max(0, Math.min(100, Number(e.target.value) || 0))
                                )
                              }
                              className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs font-mono text-[#181a1f]"
                            />
                          )}
                        </div>
                        {initialPaidMode === 'persen' && initialPaidInput > 0 && (
                          <div className="mt-1 text-[11px] text-[#6b7280] font-mono">
                            Setara {formatRupiah(computedInitialPaid)}
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-[11px] text-amber-800">
                        Mode Draft Sekretaris: Invoice diterbitkan dengan status{' '}
                        <strong>Belum Dibayar</strong>. Konfirmasi pembayaran
                        dilakukan oleh Bendahara / Management.
                      </div>
                    )}
                  </div>

                  <div className="lg:col-span-3 lg:text-right">
                    {computedInitialPaid >= activeQtn.total ? (
                      <>
                        <div className="text-[11px] text-[#6b7280]">
                          Status Pembayaran
                        </div>
                        <div className="text-lg font-extrabold font-display text-[#3f6212]">
                          LUNAS
                        </div>
                        <div className="text-[11px] font-medium text-[#3f6212] font-mono">
                          Dibayar Penuh {formatRupiah(computedInitialPaid)}
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="text-[11px] text-[#6b7280]">
                          Sisa yang Ditagihkan
                        </div>
                        <div className="text-lg font-bold font-mono text-[#3f6212]">
                          {formatRupiah(Math.max(0, activeQtn.total - computedInitialPaid))}
                        </div>
                        <div
                          className={`text-[11px] font-medium ${
                            computedInitialPaid > 0 ? 'text-amber-700' : 'text-rose-700'
                          }`}
                        >
                          {computedInitialPaid === 0
                            ? 'Status: Belum Dibayar'
                            : 'Status: Dibayar Sebagian'}
                        </div>
                      </>
                    )}
                  </div>
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-full bg-[#111214] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#24272d] disabled:opacity-60 cursor-pointer"
                >
                  {submitting
                    ? 'Menerbitkan...'
                    : 'Terbitkan Invoice Tagihan'}
                </button>
              </div>
            </form>
          )}
        </section>
      )}

      {/* Share / Send to Client Modal */}
      {shareInv && (
        <div
          className="fixed inset-0 z-40 bg-[#111214]/40 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Kirim Tagihan ${shareInv.no}`}
        >
          <div className="w-full max-w-lg rounded-2xl border border-[#dce0e6] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-base font-bold text-[#111214] font-display">
                  {shareInv.due === 0
                    ? 'Kirim Invoice Lunas ke Client'
                    : shareInv.paid > 0
                      ? 'Kirim Tagihan Sisa Pembayaran ke Client'
                      : 'Kirim Invoice Tagihan ke Client'}
                </h3>
                <p className="text-xs text-[#6b7280] mt-0.5">
                  {shareInv.no} · {shareInv.company}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShareInv(null)}
                className="text-[#6b7280] hover:text-[#111214] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-xl border border-[#e6e8ec] bg-[#f2f4f7] p-3.5 grid grid-cols-2 gap-2 text-xs">
              <div>
                <span className="text-[#6b7280]">PIC:</span>{' '}
                <span className="font-medium text-[#111214]">
                  {shareInv.pic || '-'}
                </span>
              </div>
              <div>
                <span className="text-[#6b7280]">Jatuh Tempo:</span>{' '}
                <span className="font-medium text-[#111214]">
                  {formatDateIndo(shareInv.dueDate)}
                </span>
              </div>
              <div>
                <span className="text-[#6b7280]">Total Invoice:</span>{' '}
                <span className="font-mono font-medium text-[#111214]">
                  {formatRupiah(shareInv.total)}
                </span>
              </div>
              <div>
                <span className="text-[#6b7280]">Sudah Dibayar:</span>{' '}
                <span className="font-mono font-medium text-[#3f6212]">
                  {formatRupiah(shareInv.paid)}
                  {shareInv.total > 0 && shareInv.paid > 0
                    ? ` (${Math.round((shareInv.paid / shareInv.total) * 100)}%)`
                    : ''}
                </span>
              </div>
              <div>
                <span className="text-[#6b7280]">Email:</span>{' '}
                <span className="font-medium text-[#111214]">
                  {shareInv.email || '-'}
                </span>
              </div>
              <div>
                {shareInv.due === 0 ? (
                  <>
                    <span className="text-[#6b7280]">Status:</span>{' '}
                    <span className="font-extrabold text-[#3f6212] tracking-wide">
                      LUNAS
                    </span>
                  </>
                ) : (
                  <>
                    <span className="text-[#6b7280]">Sisa Tagihan:</span>{' '}
                    <span className="font-mono font-bold text-amber-700">
                      {formatRupiah(shareInv.due)}
                    </span>
                  </>
                )}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                {shareInv.due === 0
                  ? 'Draft Pesan Pelunasan (Siap Kirim via WhatsApp / Email)'
                  : 'Draft Pesan Tagihan (Siap Kirim via WhatsApp / Email)'}
              </label>
              <textarea
                readOnly
                rows={10}
                value={shareMessage}
                className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2.5 text-xs text-[#262a32] font-sans focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  const invNo = shareInv.no;
                  setShareInv(null);
                  handleOpenPdf(invNo);
                }}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#dce0e6] bg-[#f2f4f7] px-3.5 py-2 text-xs font-medium text-[#262a32] hover:bg-[#e9ecf1] cursor-pointer whitespace-nowrap"
              >
                <FileText className="h-3.5 w-3.5" />
                Unduh / Cetak PDF
              </button>

              {shareInv.email && (
                <a
                  href={`mailto:${encodeURIComponent(shareInv.email)}?subject=${encodeURIComponent(`Invoice Tagihan ${shareInv.no} - ${shareInv.company}`)}&body=${encodeURIComponent(shareMessage)}`}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#dce0e6] bg-[#f2f4f7] px-3.5 py-2 text-xs font-medium text-[#262a32] hover:bg-[#e9ecf1] whitespace-nowrap"
                >
                  <Mail className="h-3.5 w-3.5" />
                  Kirim Email
                </a>
              )}

              <button
                type="button"
                onClick={() => void handleCopyShareMessage(shareInv)}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#111214] px-4 py-2 text-xs font-semibold text-white hover:bg-[#24272d] cursor-pointer whitespace-nowrap"
              >
                {copiedShare ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    Pesan Tersalin!
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    {shareInv.due === 0 ? 'Salin Pesan Lunas' : 'Salin Pesan Tagihan'}
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Payment Update Modal */}
      {editingInv && (
        <div
          className="fixed inset-0 z-40 bg-[#111214]/40 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#dce0e6] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-[#111214] font-display">
                Edit Jatuh Tempo & Pembayaran
              </h3>
              <button
                type="button"
                onClick={() => setEditingInv(null)}
                className="text-[#6b7280] hover:text-[#111214] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="text-xs text-[#4a505c] space-y-1 mb-4 pb-4 border-b border-[#e6e8ec]">
              <div>
                Nomor:{' '}
                <span className="font-mono font-semibold text-[#3f6212]">
                  {editingInv.no}
                </span>
              </div>
              <div>Klien: {editingInv.company}</div>
              <div>
                Total Tagihan:{' '}
                <span className="font-mono font-semibold text-[#111214]">
                  {formatRupiah(editingInv.total)}
                </span>
              </div>
            </div>

            <form onSubmit={handleUpdatePayment} className="space-y-4">
              <div>
                <div className="flex items-center justify-between mb-1.5 gap-2">
                  <label className="block text-xs font-medium text-[#4a505c]">
                    Jatuh Tempo
                  </label>
                  <div className="inline-flex rounded-full border border-[#e6e8ec] bg-[#f6f7f9] p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setEditDueDateMode('date')}
                      className={`px-2.5 py-0.5 rounded-full font-medium cursor-pointer ${
                        editDueDateMode === 'date'
                          ? 'bg-[#111214] text-white'
                          : 'text-[#6b7280] hover:text-[#111214]'
                      }`}
                    >
                      Pilih Tanggal
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditDueDateMode('custom')}
                      className={`px-2.5 py-0.5 rounded-full font-medium cursor-pointer ${
                        editDueDateMode === 'custom'
                          ? 'bg-[#111214] text-white'
                          : 'text-[#6b7280] hover:text-[#111214]'
                      }`}
                    >
                      Teks Custom
                    </button>
                  </div>
                </div>

                {editDueDateMode === 'date' ? (
                  <>
                    <input
                      type="date"
                      required
                      value={editDueDate}
                      onChange={(e) => setEditDueDate(e.target.value)}
                      className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
                    />
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {[
                        {label: 'Hari Ini', days: 0},
                        {label: '+3 Hari', days: 3},
                        {label: '+7 Hari', days: 7},
                        {label: '+14 Hari', days: 14},
                        {label: '+30 Hari', days: 30},
                      ].map((preset) => (
                        <button
                          key={preset.days}
                          type="button"
                          onClick={() =>
                            setEditDueDate(
                              addDaysToYmd(
                                editingInv.date || todayYmd(),
                                preset.days
                              )
                            )
                          }
                          className="rounded-full border border-[#e6e8ec] bg-[#f2f4f7] px-2.5 py-0.5 text-[11px] font-medium text-[#4a505c] hover:border-[#111214] hover:text-[#3f6212] cursor-pointer"
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </>
                ) : (
                  <input
                    type="text"
                    required
                    value={editDueDateCustom}
                    onChange={(e) => setEditDueDateCustom(e.target.value)}
                    placeholder="Contoh: H-7 Pelaksanaan / Cash / 7 Hari Kerja"
                    className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] placeholder:text-[#868d9b] focus:border-[#111214] focus:outline-none"
                  />
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                  Total Sudah Dibayar Client ({editPaidMode === 'persen' ? '%' : 'Rp'})
                </label>
                <div className="flex items-center gap-2">
                  <select
                    value={editPaidMode}
                    onChange={(e) => {
                      const nextMode = e.target.value as 'nominal' | 'persen';
                      setEditPaidMode(nextMode);
                      if (nextMode === 'persen') {
                        const pct =
                          editingInv.total > 0
                            ? Math.round((computedEditedPaid / editingInv.total) * 100)
                            : 0;
                        setEditPaidInput(pct);
                      } else {
                        setEditPaidInput(computedEditedPaid);
                      }
                    }}
                    className="rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-2.5 py-2 text-xs font-medium text-[#181a1f]"
                  >
                    <option value="nominal">Rp</option>
                    <option value="persen">%</option>
                  </select>
                  {editPaidMode === 'nominal' ? (
                    <RupiahInput
                      value={editPaidInput}
                      max={editingInv.total}
                      onChange={setEditPaidInput}
                      align="left"
                      className="w-full"
                      inputClassName="text-sm!"
                      ariaLabel="Total sudah dibayar client"
                    />
                  ) : (
                    <input
                      type="number"
                      min={0}
                      max={100}
                      required
                      value={editPaidInput}
                      onChange={(e) =>
                        setEditPaidInput(
                          Math.max(0, Math.min(100, Number(e.target.value) || 0))
                        )
                      }
                      className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-sm font-mono text-[#181a1f]"
                    />
                  )}
                </div>
                <div className="mt-2 flex items-center justify-between text-xs text-[#6b7280]">
                  <span>
                    Dibayar:{' '}
                    <span className="font-mono font-semibold text-[#3f6212]">
                      {formatRupiah(computedEditedPaid)}
                    </span>{' '}
                    {computedEditedPaid >= editingInv.total ? (
                      <>
                        · Status:{' '}
                        <span className="font-bold text-[#3f6212]">LUNAS</span>
                      </>
                    ) : (
                      <>
                        · Sisa:{' '}
                        <span className="font-mono font-semibold text-[#111214]">
                          {formatRupiah(Math.max(0, editingInv.total - computedEditedPaid))}
                        </span>
                      </>
                    )}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setEditPaidMode('nominal');
                      setEditPaidInput(editingInv.total);
                    }}
                    className="text-[#3f6212] font-semibold hover:underline cursor-pointer"
                  >
                    Lunasi Penuh
                  </button>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingInv(null)}
                  className="rounded-full border border-[#dce0e6] bg-[#f2f4f7] px-4 py-2 text-xs font-medium text-[#262a32] hover:bg-[#e9ecf1] cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-full bg-[#111214] px-4 py-2 text-xs font-semibold text-white hover:bg-[#24272d] disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? 'Menyimpan...' : 'Simpan Perubahan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <section className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] overflow-hidden">
        <div className="px-6 py-4 border-b border-[#e6e8ec] flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[#111214]">
            Daftar Invoice / Tagihan Client
          </h2>
          <span className="text-xs font-mono text-[#6b7280]">
            {filteredInvoices.length} tagihan
          </span>
        </div>

        {filteredInvoices.length === 0 ? (
          <div className="p-10 text-center text-sm text-[#6b7280]">
            Belum ada invoice tagihan yang tercatat.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#f2f4f7] text-[#6b7280] border-b border-[#e6e8ec]">
                <tr>
                  <th className="px-4 py-3 font-medium">No Invoice</th>
                  <th className="px-4 py-3 font-medium">Ref Quotation</th>
                  <th className="px-4 py-3 font-medium">Klien / Komunitas</th>
                  <th className="px-4 py-3 font-medium">Jatuh Tempo</th>
                  <th className="px-4 py-3 font-medium text-right">
                    Total Tagihan
                  </th>
                  <th className="px-4 py-3 font-medium text-right">Dibayar</th>
                  <th className="px-4 py-3 font-medium text-right">
                    Sisa Tagihan
                  </th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eff1f5]">
                {filteredInvoices.map((inv) => (
                  <tr key={inv.no} className="hover:bg-[#f4f5f8]">
                    <td className="px-4 py-3 font-mono font-medium text-[#3f6212] whitespace-nowrap">
                      {inv.no}
                    </td>
                    <td className="px-4 py-3 font-mono text-[#6b7280] whitespace-nowrap">
                      {inv.qtnNo}
                    </td>
                    <td className="px-4 py-3 font-medium text-[#111214]">
                      {inv.company}
                    </td>
                    <td className="px-4 py-3 text-[#4a505c] whitespace-nowrap">
                      {formatDateIndo(inv.dueDate)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-[#181a1f] whitespace-nowrap">
                      {formatRupiah(inv.total)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-[#3f6212] whitespace-nowrap">
                      {formatRupiah(inv.paid)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold text-[#111214] whitespace-nowrap">
                      {inv.due === 0 ? (
                        <span className="font-sans font-semibold text-[#3f6212]">
                          —
                        </span>
                      ) : (
                        formatRupiah(inv.due)
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <PaymentStatusLabel status={inv.status} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openShareModal(inv)}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#111214] px-2.5 py-1 text-xs font-medium text-white hover:bg-[#24272d] cursor-pointer whitespace-nowrap"
                        >
                          <Send className="h-3.5 w-3.5" />
                          {inv.paid > 0 && inv.due > 0 ? 'Kirim Sisa' : 'Kirim'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenPdf(inv.no)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#dce0e6] bg-[#f2f4f7] px-2.5 py-1 text-xs font-medium text-[#3f6212] hover:bg-[#e9ecf1] cursor-pointer whitespace-nowrap"
                        >
                          <FileText className="h-3.5 w-3.5" />
                          PDF
                        </button>
                        {canVerifyPayment && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingInv(inv);
                              setEditPaidMode('nominal');
                              setEditPaidInput(inv.paid);
                              const isIso = /^\d{4}-\d{2}-\d{2}$/.test(
                                inv.dueDate || ''
                              );
                              setEditDueDateMode(isIso ? 'date' : 'custom');
                              setEditDueDate(
                                isIso ? inv.dueDate : todayYmd()
                              );
                              setEditDueDateCustom(
                                isIso ? '' : inv.dueDate || ''
                              );
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#dce0e6] bg-[#f2f4f7] px-2.5 py-1 text-xs font-medium text-[#262a32] hover:bg-[#e9ecf1] cursor-pointer whitespace-nowrap"
                          >
                            <CreditCard className="h-3.5 w-3.5" />
                            Edit / Bayar
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() =>
                              handleDeleteInvoice(inv.no, inv.company)
                            }
                            title={`Hapus ${inv.no}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50/80 px-2 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100 cursor-pointer whitespace-nowrap"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Hapus
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
