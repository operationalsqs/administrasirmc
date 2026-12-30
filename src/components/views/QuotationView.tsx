import {useMemo, useState, type FormEvent} from 'react';
import {
  Check,
  Copy,
  FileText,
  Pencil,
  Plus,
  Receipt,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {RMC_APPS_SCRIPT_CODE} from '../../lib/appsScriptTemplate.ts';
import {
  addDaysYmd,
  calcDiscount,
  DEFAULT_QUOTATION_TC,
  formatDateIndo,
  formatRupiah,
  todayYmd,
} from '../../lib/format.ts';
import {
  deleteSqsQuotation,
  saveSqsQuotation,
  updateSqsQuotation,
} from '../../lib/sheetsService.ts';
import {ROLE_PERMISSIONS} from '../../lib/rbac.ts';
import type {
  AppDataPayload,
  DiscountType,
  DocumentArchiveEntry,
  QuotationSummary,
  TaxMode,
} from '../../types/sqs.ts';
import type {ConfirmRequest} from '../ConfirmDialog.tsx';
import {RupiahInput} from '../RupiahInput.tsx';

interface QuotationViewProps {
  data: AppDataPayload;
  accessToken: string;
  spreadsheetId: string;
  appsScriptOutdated?: boolean;
  onRefresh: () => Promise<void>;
  onPatchData?: (updater: (prev: AppDataPayload) => AppDataPayload) => void;
  onOpenArchiveDoc: (entry: DocumentArchiveEntry) => void;
  onGoToDatabase: () => void;
  onOpenUsers?: () => void;
  onCreateInvoice: (qtnNo: string) => void;
  onConfirm: (req: ConfirmRequest) => void;
}

interface DraftLine {
  code: string;
  description: string;
  qty: number;
  price: number;
  discountType: DiscountType;
  discountValue: number;
}

type BillingFilter = 'Semua' | 'Belum Ditagih' | 'Sudah Ditagih';
type TaxPresetKey = 'none' | 'pph23' | 'ppn' | 'umkm' | 'custom';

function suggestNextQuotationNo(
  quotations: Array<{no: string}>,
  dateStr: string
): string {
  const yearMatch = String(dateStr || '').match(/^(\d{4})/);
  const year = yearMatch ? yearMatch[1] : todayYmd().slice(0, 4);
  const maxSeq = quotations
    .map((q) => q.no)
    .filter((n) => n.includes(`/${year}`))
    .reduce((max, n) => {
      const m = n.match(/\/(\d+)\/\d{4}$/);
      const num = m ? Number(m[1]) : 0;
      return Number.isFinite(num) && num > max ? num : max;
    }, 0);
  return `QTN/RMC/${String(maxSeq + 1).padStart(3, '0')}/${year}`;
}

export function QuotationView({
  data,
  accessToken,
  spreadsheetId,
  appsScriptOutdated = false,
  onRefresh,
  onPatchData,
  onOpenArchiveDoc,
  onGoToDatabase,
  onOpenUsers,
  onCreateInvoice,
  onConfirm,
}: QuotationViewProps) {
  const canCreate = ROLE_PERMISSIONS.canManageQuotations(data.user.role);

  const [showBuilder, setShowBuilder] = useState(false);
  const [editingQtnNo, setEditingQtnNo] = useState<string | null>(null);
  const [copiedCodeGs, setCopiedCodeGs] = useState(false);
  const [search, setSearch] = useState('');
  const [billingFilter, setBillingFilter] = useState<BillingFilter>('Semua');

  const [quotationNo, setQuotationNo] = useState(() =>
    suggestNextQuotationNo(data.quotations, todayYmd())
  );
  const [partnerId, setPartnerId] = useState(data.mitra[0]?.id ?? '');
  const [date, setDate] = useState(todayYmd());
  const [validUntil, setValidUntil] = useState(addDaysYmd(14));
  const [docDiscountType, setDocDiscountType] =
    useState<DiscountType>('nominal');
  const [docDiscountValue, setDocDiscountValue] = useState(0);
  const [taxPreset, setTaxPreset] = useState<TaxPresetKey>('none');
  const [taxRate, setTaxRate] = useState(0);
  const [taxMode, setTaxMode] = useState<TaxMode>('add');
  const [taxLabel, setTaxLabel] = useState('');
  const [notes, setNotes] = useState(DEFAULT_QUOTATION_TC);
  const [lines, setLines] = useState<DraftLine[]>(() => {
    const firstSvc = data.services[0];
    return [
      {
        code: firstSvc?.code ?? 'CUSTOM',
        description: firstSvc?.name ?? '',
        qty: 1,
        price: firstSvc?.price ?? 0,
        discountType: 'nominal',
        discountValue: 0,
      },
    ];
  });

  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
    createdQtnNo?: string;
  } | null>(null);

  const invoiceByQtn = useMemo(() => {
    return new Map(data.invoices.map((inv) => [inv.qtnNo, inv]));
  }, [data.invoices]);

  const totals = useMemo(() => {
    let subtotal = 0;
    let itemDiscount = 0;
    for (const line of lines) {
      const gross =
        Math.max(0, Number(line.qty) || 0) * Math.max(0, Number(line.price) || 0);
      const cut = calcDiscount(gross, line.discountType, line.discountValue);
      subtotal += gross;
      itemDiscount += cut;
    }
    const remaining = subtotal - itemDiscount;
    const docCut = calcDiscount(remaining, docDiscountType, docDiscountValue);
    const totalDiscount = itemDiscount + docCut;
    const afterDiscount = Math.max(0, subtotal - totalDiscount);
    const safeTaxRate = Math.max(0, Math.min(100, Number(taxRate) || 0));
    const rawTax = Math.round((afterDiscount * safeTaxRate) / 100);
    const taxAmount =
      rawTax === 0 ? 0 : taxMode === 'deduct' ? -rawTax : rawTax;
    const total = Math.max(0, afterDiscount + taxAmount);
    return {subtotal, totalDiscount, taxAmount, total};
  }, [lines, docDiscountType, docDiscountValue, taxRate, taxMode]);

  const filteredQuotations = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.quotations.filter((item) => {
      const hasInv = invoiceByQtn.has(item.no);
      if (billingFilter === 'Belum Ditagih' && hasInv) return false;
      if (billingFilter === 'Sudah Ditagih' && !hasInv) return false;
      if (!q) return true;
      return (
        item.no.toLowerCase().includes(q) ||
        item.company.toLowerCase().includes(q) ||
        item.pic.toLowerCase().includes(q)
      );
    });
  }, [data.quotations, invoiceByQtn, search, billingFilter]);

  function openNewBuilder() {
    setFeedback(null);
    setEditingQtnNo(null);
    const nextDate = todayYmd();
    setDate(nextDate);
    setValidUntil(addDaysYmd(14));
    if (!partnerId && data.mitra[0]) {
      setPartnerId(data.mitra[0].id);
    }
    setDocDiscountType('nominal');
    setDocDiscountValue(0);
    setTaxPreset('none');
    setTaxRate(0);
    setTaxMode('add');
    setTaxLabel('');
    setNotes(DEFAULT_QUOTATION_TC);
    const firstSvc = data.services[0];
    setLines([
      {
        code: firstSvc?.code ?? 'CUSTOM',
        description: firstSvc?.name ?? '',
        qty: 1,
        price: firstSvc?.price ?? 0,
        discountType: 'nominal',
        discountValue: 0,
      },
    ]);
    setQuotationNo(suggestNextQuotationNo(data.quotations, nextDate));
    setShowBuilder(true);
  }

  function openEditBuilder(q: QuotationSummary) {
    setFeedback(null);
    const matchedPartner = data.mitra.find(
      (m) => m.name.trim().toLowerCase() === q.company.trim().toLowerCase()
    );
    const archiveEntry = data.archive.find(
      (a) => a.type === 'QUOTATION' && a.number === q.no
    );
    const archivedItems = archiveEntry?.snapshot.items ?? [];

    setEditingQtnNo(q.no);
    setQuotationNo(q.no);
    setPartnerId(matchedPartner?.id ?? data.mitra[0]?.id ?? '');
    setDate(q.date || todayYmd());
    setValidUntil(q.validUntil || addDaysYmd(14));
    setDocDiscountType(q.discountType || 'nominal');
    setDocDiscountValue(Number(q.discountValue) || 0);

    const existingTaxRate = Number(q.taxRate ?? 0) || 0;
    const existingTaxAmt = Number(q.taxAmount ?? 0) || 0;
    if (existingTaxRate > 0 || existingTaxAmt !== 0) {
      const rate = existingTaxRate > 0 ? existingTaxRate : 2;
      const mode: TaxMode = existingTaxAmt < 0 ? 'deduct' : 'add';
      const preset: TaxPresetKey =
        rate === 2
          ? 'pph23'
          : rate === 11
            ? 'ppn'
            : rate === 0.5
              ? 'umkm'
              : 'custom';
      setTaxPreset(preset);
      setTaxRate(rate);
      setTaxMode(mode);
      setTaxLabel(
        q.taxLabel?.trim() ||
          (preset === 'pph23'
            ? mode === 'deduct'
              ? `Potongan PPh 23 (${rate}%)`
              : `PPh 23 Jasa (${rate}%)`
            : `Pajak (${rate}%)`)
      );
    } else {
      setTaxPreset('none');
      setTaxRate(0);
      setTaxMode('add');
      setTaxLabel('');
    }

    setNotes(q.notes?.trim() ? q.notes : DEFAULT_QUOTATION_TC);
    setLines(
      archivedItems.length > 0
        ? archivedItems.map((it) => ({
            code: it.code || 'CUSTOM',
            description: it.description || '',
            qty: Number(it.qty) || 1,
            price: Number(it.price) || 0,
            discountType: it.discountType === 'persen' ? 'persen' : 'nominal',
            discountValue: Number(it.discountValue) || 0,
          }))
        : [
            {
              code: 'CUSTOM',
              description: '',
              qty: 1,
              price: q.subtotal || 0,
              discountType: 'nominal',
              discountValue: 0,
            },
          ]
    );
    setShowBuilder(true);
    if (typeof window !== 'undefined') {
      window.scrollTo({top: 0, behavior: 'smooth'});
    }
  }

  async function handleCopyLatestCodeGs() {
    try {
      await navigator.clipboard.writeText(RMC_APPS_SCRIPT_CODE);
      setCopiedCodeGs(true);
      setTimeout(() => setCopiedCodeGs(false), 2500);
    } catch {
      onOpenUsers?.();
    }
  }

  function handleSelectTaxPreset(next: TaxPresetKey) {
    setTaxPreset(next);
    if (next === 'none') {
      setTaxRate(0);
      setTaxMode('add');
      setTaxLabel('');
    } else if (next === 'pph23') {
      setTaxRate(2);
      setTaxMode('add');
      setTaxLabel('PPh 23 Jasa (2%)');
    } else if (next === 'ppn') {
      setTaxRate(11);
      setTaxMode('add');
      setTaxLabel('PPN (11%)');
    } else if (next === 'umkm') {
      setTaxRate(0.5);
      setTaxMode('add');
      setTaxLabel('PPh Final UMKM (0,5%)');
    } else {
      const nextRate = taxRate > 0 ? taxRate : 2;
      setTaxRate(nextRate);
      setTaxLabel((prev) => prev.trim() || `Pajak (${nextRate}%)`);
    }
  }

  function handleToggleTaxMode(nextMode: TaxMode) {
    setTaxMode(nextMode);
    if (taxPreset === 'pph23') {
      setTaxLabel(
        nextMode === 'deduct'
          ? `Potongan PPh 23 (${taxRate}%)`
          : `PPh 23 Jasa (${taxRate}%)`
      );
    }
  }

  function handleSelectService(index: number, code: string) {
    const svc = data.services.find((s) => s.code === code);
    setLines((prev) =>
      prev.map((line, i) => {
        if (i !== index) return line;
        if (!svc) return {...line, code: 'CUSTOM'};
        return {
          ...line,
          code: svc.code,
          description: svc.name,
          price: svc.price,
        };
      })
    );
  }

  function updateLine(index: number, patch: Partial<DraftLine>) {
    setLines((prev) =>
      prev.map((line, i) => (i === index ? {...line, ...patch} : line))
    );
  }

  function addLine() {
    const svc = data.services[0];
    setLines((prev) => [
      ...prev,
      {
        code: svc?.code ?? 'CUSTOM',
        description: svc?.name ?? '',
        qty: 1,
        price: svc?.price ?? 0,
        discountType: 'nominal',
        discountValue: 0,
      },
    ]);
  }

  function removeLine(index: number) {
    if (lines.length <= 1) return;
    setLines((prev) => prev.filter((_, i) => i !== index));
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const chosenPartnerId = partnerId || data.mitra[0]?.id || '';
    if (!chosenPartnerId) {
      setFeedback({
        type: 'error',
        text: 'Pilih klien terlebih dahulu. Jika belum ada klien, tambahkan di menu Database Klien.',
      });
      return;
    }

    const customNo = quotationNo.trim();
    const isEditing = Boolean(editingQtnNo);
    if (
      customNo &&
      data.quotations.some(
        (q) =>
          q.no.trim() !== (editingQtnNo ?? '').trim() &&
          q.no.trim().toLowerCase() === customNo.toLowerCase()
      )
    ) {
      setFeedback({
        type: 'error',
        text: `Nomor Quotation "${customNo}" sudah ada. Silakan gunakan nomor lain.`,
      });
      return;
    }

    const partnerObj = data.mitra.find((m) => m.id === chosenPartnerId);
    const targetNoLabel = customNo ? ` (${customNo})` : '';
    onConfirm({
      title: isEditing
        ? `Simpan Perubahan Quotation ${editingQtnNo}`
        : 'Simpan Quotation ke Google Sheets',
      description: isEditing
        ? `Perubahan pada Quotation ${editingQtnNo}${customNo && customNo !== editingQtnNo ? ` (diubah menjadi ${customNo})` : ''} untuk ${partnerObj?.name || chosenPartnerId} senilai ${formatRupiah(totals.total)} akan diperbarui di Google Sheets. Lanjutkan?`
        : `Quotation baru${targetNoLabel} untuk ${partnerObj?.name || chosenPartnerId} senilai ${formatRupiah(totals.total)} (${lines.length} baris layanan) akan ditambahkan ke sheet Quotation Register, Quotation Lines, dan Document Archive. Lanjutkan?`,
      confirmLabel: isEditing ? 'Simpan Perubahan' : 'Simpan Quotation',
      onConfirm: async () => {
        setSubmitting(true);
        try {
          const safeTaxRate = Math.max(0, Math.min(100, Number(taxRate) || 0));
          const resolvedTaxLabel =
            safeTaxRate > 0
              ? taxLabel.trim() || `Pajak (${safeTaxRate}%)`
              : '';
          const payload = {
            no: customNo || undefined,
            partnerId: chosenPartnerId,
            date,
            validUntil,
            discountType: docDiscountType,
            discountValue: docDiscountValue,
            taxLabel: resolvedTaxLabel,
            taxRate: safeTaxRate,
            taxMode,
            notes,
            items: lines,
          };
          const prevEditingNo = editingQtnNo;
          const res = prevEditingNo
            ? await updateSqsQuotation(
                spreadsheetId,
                accessToken,
                data.user,
                prevEditingNo,
                payload
              )
            : await saveSqsQuotation(
                spreadsheetId,
                accessToken,
                data.user,
                payload
              );

          const resolvedTaxAmt = res.tax ?? totals.taxAmount;
          const lineItems = lines.map((it, idx) => {
            const qty = Math.max(0, Number(it.qty) || 0);
            const price = Math.max(0, Number(it.price) || 0);
            const gross = Math.round(qty * price);
            const cut = calcDiscount(gross, it.discountType, it.discountValue);
            return {
              code: it.code || 'CUSTOM',
              description: it.description,
              qty,
              price,
              discountType: it.discountType,
              discountValue: it.discountValue,
              total: gross - cut,
              order: idx + 1,
            };
          });
          const companyName = partnerObj?.name || chosenPartnerId;
          const nextSummary: QuotationSummary = {
            no: res.no,
            company: companyName,
            pic: partnerObj?.pic || '',
            address: partnerObj?.address || '',
            email: partnerObj?.email || '',
            date,
            validUntil,
            subtotal: res.subtotal,
            discountType: docDiscountType,
            discountValue: docDiscountValue,
            discount: res.discount,
            taxLabel: resolvedTaxLabel || undefined,
            taxRate: safeTaxRate || undefined,
            taxAmount: resolvedTaxAmt || undefined,
            total: res.total,
            status: 'Terbit',
            notes,
          };
          const nextArchive: DocumentArchiveEntry = {
            id: `QTN-${res.no}`,
            date,
            type: 'QUOTATION',
            number: res.no,
            company: companyName,
            createdBy: data.user.userId,
            versionLabel: 'SHEETS-SNAPSHOT',
            snapshot: {
              type: 'QUOTATION',
              no: res.no,
              company: companyName,
              pic: partnerObj?.pic || '',
              address: partnerObj?.address || '',
              email: partnerObj?.email || '',
              phone: partnerObj?.phone || '',
              date,
              validUntil,
              subtotal: res.subtotal,
              discount: res.discount,
              taxLabel: resolvedTaxLabel || undefined,
              taxRate: safeTaxRate || undefined,
              taxAmount: resolvedTaxAmt || undefined,
              total: res.total,
              notes,
              items: lineItems,
            },
          };
          onPatchData?.((prev) => {
            const matchNo = prevEditingNo ?? res.no;
            const oldQtn = prev.quotations.find((q) => q.no === matchNo);
            const qtnExists = Boolean(oldQtn);
            const arcExists = prev.archive.some(
              (a) => a.type === 'QUOTATION' && a.number === matchNo
            );
            return {
              ...prev,
              quotations: qtnExists
                ? prev.quotations.map((q) => (q.no === matchNo ? nextSummary : q))
                : [nextSummary, ...prev.quotations],
              archive: arcExists
                ? prev.archive.map((a) =>
                    a.type === 'QUOTATION' && a.number === matchNo ? nextArchive : a
                  )
                : [nextArchive, ...prev.archive],
              invoices:
                prevEditingNo && res.no !== prevEditingNo
                  ? prev.invoices.map((inv) =>
                      inv.qtnNo === prevEditingNo ? {...inv, qtnNo: res.no} : inv
                    )
                  : prev.invoices,
              stats: {
                ...prev.stats,
                quotationCount: prev.stats.quotationCount + (qtnExists ? 0 : 1),
                quotationValue: Math.max(
                  0,
                  prev.stats.quotationValue - (oldQtn?.total ?? 0) + res.total
                ),
              },
            };
          });
          await onRefresh();
          setShowBuilder(false);
          setEditingQtnNo(null);
          setNotes(DEFAULT_QUOTATION_TC);
          setDocDiscountValue(0);
          setTaxPreset('none');
          setTaxRate(0);
          setTaxMode('add');
          setTaxLabel('');
          setQuotationNo('');

          const numberIgnored = Boolean(customNo && res.no !== customNo);
          const taxIgnored = Boolean(safeTaxRate > 0 && res.tax === undefined);
          if (numberIgnored || taxIgnored) {
            setFeedback({
              type: 'error',
              text: `Quotation tersimpan sebagai ${res.no} tanpa pembaruan penuh karena Code.gs di Google Sheet masih versi lama. Klik "Salin Code.gs Terbaru" di atas, tempel di Apps Script Google Sheet, lalu pilih Deploy -> Kelola deployment -> Edit -> Versi baru.`,
            });
          } else {
            setFeedback({
              type: 'success',
              text: isEditing
                ? `Quotation ${res.no} berhasil diperbarui (${formatRupiah(res.total)}).`
                : `Quotation ${res.no} berhasil disimpan (${formatRupiah(res.total)}) dan siap dijadikan Invoice Tagihan.`,
              createdQtnNo: invoiceByQtn.has(res.no) ? undefined : res.no,
            });
          }
        } catch (err) {
          const msg =
            err instanceof Error ? err.message : 'Gagal menyimpan quotation.';
          setFeedback({
            type: 'error',
            text: /Aksi tidak dikenal:\s*updateQuotation/i.test(msg)
              ? 'Fitur Edit Quotation membutuhkan Code.gs terbaru di Google Sheet. Klik "Salin Code.gs Terbaru" di atas, tempel di Apps Script, lalu pilih Deploy -> Kelola deployment -> Edit -> Versi baru.'
              : msg,
          });
        } finally {
          setSubmitting(false);
        }
      },
    });
  }

  function handleOpenPdf(qtnNo: string) {
    const entry = data.archive.find(
      (a) => a.type === 'QUOTATION' && a.number === qtnNo
    );
    if (entry) {
      onOpenArchiveDoc(entry);
    } else {
      setFeedback({
        type: 'error',
        text: `Arsip dokumen untuk ${qtnNo} belum ditemukan.`,
      });
    }
  }

  function handleDeleteQuotation(qtnNo: string, company: string) {
    setFeedback(null);
    onConfirm({
      title: `Hapus Quotation ${qtnNo}?`,
      description: `Quotation ${qtnNo} (${company}) beserta rincian baris layanan dan arsipnya akan dihapus permanen dari Google Sheets. Tindakan ini tidak dapat dibatalkan.`,
      confirmLabel: 'Hapus Quotation',
      variant: 'danger',
      onConfirm: async () => {
        try {
          await deleteSqsQuotation(
            spreadsheetId,
            accessToken,
            data.user,
            qtnNo
          );
          onPatchData?.((prev) => {
            const removed = prev.quotations.find((q) => q.no === qtnNo);
            return {
              ...prev,
              quotations: prev.quotations.filter((q) => q.no !== qtnNo),
              archive: prev.archive.filter(
                (a) => !(a.type === 'QUOTATION' && a.number === qtnNo)
              ),
              stats: {
                ...prev.stats,
                quotationCount: Math.max(
                  0,
                  prev.stats.quotationCount - (removed ? 1 : 0)
                ),
                quotationValue: Math.max(
                  0,
                  prev.stats.quotationValue - (removed?.total ?? 0)
                ),
              },
            };
          });
          await onRefresh();
          setFeedback({
            type: 'success',
            text: `Quotation ${qtnNo} berhasil dihapus dari Google Sheets.`,
          });
        } catch (err) {
          setFeedback({
            type: 'error',
            text:
              err instanceof Error
                ? err.message
                : 'Gagal menghapus quotation.',
          });
        }
      },
    });
  }

  return (
    <div className="space-y-6">
      {appsScriptOutdated && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-5 py-3.5 text-xs text-amber-900 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="leading-relaxed">
            <strong className="text-amber-700">
              Code.gs di Google Sheet perlu diperbarui:
            </strong>{' '}
            Versi Apps Script yang aktif belum mendukung nomor quotation manual, edit quotation, dan kolom pajak. Salin Code.gs terbaru lalu di Apps Script pilih{' '}
            <strong>Deploy &rarr; Kelola deployment &rarr; Edit &rarr; Versi baru</strong>.
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleCopyLatestCodeGs()}
              className="inline-flex items-center gap-1.5 rounded-full bg-amber-400 hover:bg-amber-300 text-slate-950 px-3.5 py-1.5 text-xs font-bold cursor-pointer whitespace-nowrap"
            >
              {copiedCodeGs ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  Code.gs Tersalin!
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  Salin Code.gs Terbaru
                </>
              )}
            </button>
            {onOpenUsers && (
              <button
                type="button"
                onClick={onOpenUsers}
                className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-[#f2f4f7] hover:bg-[#e9ecf1] text-amber-900 px-3 py-1.5 text-xs font-medium cursor-pointer whitespace-nowrap"
              >
                Panduan di Manajemen Akun
              </button>
            )}
          </div>
        </div>
      )}

      {feedback && (
        <div
          className={`rounded-xl border px-5 py-3.5 text-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            feedback.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-[#365314]'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          <span>{feedback.text}</span>
          {feedback.type === 'success' && feedback.createdQtnNo && canCreate && (
            <button
              type="button"
              onClick={() => onCreateInvoice(feedback.createdQtnNo!)}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#111214] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#24272d] cursor-pointer whitespace-nowrap shrink-0"
            >
              <Receipt className="h-3.5 w-3.5" />
              Buat Invoice Tagihan
            </button>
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
              placeholder="Cari nomor, klien, atau PIC..."
              className="pl-10 pr-4 py-2 rounded-full border border-[#dce0e6] bg-[#f6f7f9] text-xs text-[#181a1f] placeholder:text-[#868d9b] w-64 focus:border-[#111214] focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] border border-[#e6e8ec] rounded-full">
            {(['Semua', 'Belum Ditagih', 'Sudah Ditagih'] as const).map(
              (st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setBillingFilter(st)}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-full transition-colors cursor-pointer whitespace-nowrap ${
                    billingFilter === st
                      ? 'bg-[#111214] text-white font-semibold'
                      : 'text-[#6b7280] hover:text-[#111214]'
                  }`}
                >
                  {st}
                </button>
              )
            )}
          </div>
        </div>

        {canCreate && (
          <button
            type="button"
            onClick={() => {
              if (showBuilder) {
                setShowBuilder(false);
                setEditingQtnNo(null);
              } else {
                openNewBuilder();
              }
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
                Buat Quotation
              </>
            )}
          </button>
        )}
      </div>

      {showBuilder && canCreate && (
        <section className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] p-6">
          <div className="flex items-center justify-between pb-4 mb-5 border-b border-[#e6e8ec]">
            <div>
              <h2 className="text-base font-bold text-[#111214] font-display">
                {editingQtnNo
                  ? `Edit Quotation ${editingQtnNo}`
                  : 'Buat Quotation Baru'}
              </h2>
              <p className="text-xs text-[#6b7280] mt-0.5">
                {editingQtnNo
                  ? 'Ubah nomor quotation, rincian layanan, pajak (PPh 23 2%), atau catatan lalu simpan perubahan.'
                  : 'Nomor quotation bisa diisi manual (mis. melanjutkan nomor sebelumnya) atau dikosongkan agar dibuat otomatis saat disimpan.'}
              </p>
            </div>
          </div>

          {data.mitra.length === 0 ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                Database Klien masih kosong. Tambahkan minimal satu klien
                sebelum menerbitkan Quotation.
              </div>
              <button
                type="button"
                onClick={onGoToDatabase}
                className="rounded-full bg-[#111214] px-4 py-2 text-xs font-semibold text-white hover:bg-[#24272d] cursor-pointer whitespace-nowrap"
              >
                Tambah Klien di Database
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                    Nomor Quotation (Manual / Otomatis)
                  </label>
                  <input
                    type="text"
                    value={quotationNo}
                    onChange={(e) => setQuotationNo(e.target.value)}
                    placeholder="Contoh: QTN/RMC/010/2026"
                    className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs font-mono text-[#181a1f] placeholder:text-[#868d9b] focus:border-[#111214] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                    Klien / Instansi
                  </label>
                  <select
                    required
                    value={partnerId}
                    onChange={(e) => setPartnerId(e.target.value)}
                    className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
                  >
                    <option value="">-- Pilih Klien --</option>
                    {data.mitra.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} ({m.pic || m.id})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                    Tanggal Quotation
                  </label>
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                    Berlaku Sampai (Valid Until)
                  </label>
                  <input
                    type="date"
                    required
                    value={validUntil}
                    onChange={(e) => setValidUntil(e.target.value)}
                    className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold text-[#262a32]">
                    Rincian Layanan
                  </span>
                  <button
                    type="button"
                    onClick={addLine}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#3f6212] hover:underline cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Tambah Baris
                  </button>
                </div>

                <div className="overflow-x-auto border border-[#e6e8ec] rounded-xl bg-[#f6f7f9]">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#f2f4f7] text-[#6b7280] border-b border-[#e6e8ec]">
                      <tr>
                        <th className="px-3 py-2.5 font-medium w-44">
                          Preset Layanan
                        </th>
                        <th className="px-3 py-2.5 font-medium">Deskripsi</th>
                        <th className="px-3 py-2.5 font-medium w-20">Qty</th>
                        <th className="px-3 py-2.5 font-medium w-36">
                          Harga Satuan (Rp)
                        </th>
                        <th className="px-3 py-2.5 font-medium w-44">Diskon</th>
                        <th className="px-3 py-2.5 font-medium text-right w-36">
                          Total Baris
                        </th>
                        <th className="px-2 py-2.5 w-10"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#eff1f5]">
                      {lines.map((line, idx) => {
                        const gross =
                          (Number(line.qty) || 0) * (Number(line.price) || 0);
                        const cut = calcDiscount(
                          gross,
                          line.discountType,
                          line.discountValue
                        );
                        const lineTotal = Math.max(0, gross - cut);
                        return (
                          <tr key={idx}>
                            <td className="px-3 py-2">
                              <select
                                value={line.code}
                                onChange={(e) =>
                                  handleSelectService(idx, e.target.value)
                                }
                                className="w-full rounded-lg border border-[#dce0e6] bg-[#f6f7f9] px-2 py-1.5 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
                              >
                                {data.services.map((s) => (
                                  <option key={s.code} value={s.code}>
                                    {s.code} — {s.name}
                                  </option>
                                ))}
                                <option value="CUSTOM">Custom / Lainnya</option>
                              </select>
                            </td>
                            <td className="px-3 py-2">
                              <input
                                type="text"
                                required
                                value={line.description}
                                onChange={(e) =>
                                  updateLine(idx, {description: e.target.value})
                                }
                                placeholder="Deskripsi layanan"
                                className="w-full rounded-lg border border-[#dce0e6] bg-[#f6f7f9] px-2.5 py-1.5 text-xs text-[#181a1f] placeholder:text-[#868d9b] focus:border-[#111214] focus:outline-none"
                              />
                            </td>
                            <td className="px-3 py-2">
                              <input
                                type="number"
                                min={1}
                                required
                                value={line.qty}
                                onChange={(e) =>
                                  updateLine(idx, {
                                    qty: Math.max(1, Number(e.target.value)),
                                  })
                                }
                                className="w-full rounded-lg border border-[#dce0e6] bg-[#f6f7f9] px-2 py-1.5 text-xs font-mono text-right text-[#181a1f] focus:border-[#111214] focus:outline-none"
                              />
                            </td>
                            <td className="px-3 py-2">
                              <RupiahInput
                                required
                                value={line.price}
                                onChange={(val) =>
                                  updateLine(idx, {price: val})
                                }
                                className="rounded-lg!"
                                inputClassName="py-1.5!"
                                ariaLabel={`Harga satuan baris ${idx + 1}`}
                              />
                            </td>
                            <td className="px-3 py-2">
                              <div className="flex items-center gap-1">
                                <select
                                  value={line.discountType}
                                  onChange={(e) =>
                                    updateLine(idx, {
                                      discountType: e.target
                                        .value as DiscountType,
                                      discountValue: 0,
                                    })
                                  }
                                  className="rounded-lg border border-[#dce0e6] bg-[#f6f7f9] px-1.5 py-1.5 text-xs text-[#181a1f]"
                                >
                                  <option value="nominal">Rp</option>
                                  <option value="persen">%</option>
                                </select>
                                {line.discountType === 'nominal' ? (
                                  <RupiahInput
                                    value={line.discountValue}
                                    onChange={(val) =>
                                      updateLine(idx, {discountValue: val})
                                    }
                                    showPrefix={false}
                                    className="w-full rounded-lg!"
                                    inputClassName="py-1.5! px-2!"
                                    ariaLabel={`Diskon baris ${idx + 1}`}
                                  />
                                ) : (
                                  <input
                                    type="number"
                                    min={0}
                                    max={100}
                                    value={line.discountValue}
                                    onChange={(e) =>
                                      updateLine(idx, {
                                        discountValue: Math.max(
                                          0,
                                          Math.min(100, Number(e.target.value) || 0)
                                        ),
                                      })
                                    }
                                    className="w-full rounded-lg border border-[#dce0e6] bg-[#f6f7f9] px-2 py-1.5 text-xs font-mono text-right text-[#181a1f]"
                                  />
                                )}
                              </div>
                            </td>
                            <td className="px-3 py-2 text-right font-mono font-medium text-[#111214] whitespace-nowrap">
                              {formatRupiah(lineTotal)}
                            </td>
                            <td className="px-2 py-2 text-center">
                              <button
                                type="button"
                                disabled={lines.length <= 1}
                                onClick={() => removeLine(idx)}
                                className="text-[#7b8290] hover:text-rose-700 disabled:opacity-30 cursor-pointer"
                                title="Hapus baris"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-2">
                <div className="lg:col-span-7 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                        Diskon Tambahan Dokumen
                      </label>
                      <div className="flex items-center gap-2">
                        <select
                          value={docDiscountType}
                          onChange={(e) => {
                            setDocDiscountType(e.target.value as DiscountType);
                            setDocDiscountValue(0);
                          }}
                          className="rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f]"
                        >
                          <option value="nominal">Nominal (Rp)</option>
                          <option value="persen">Persen (%)</option>
                        </select>
                        {docDiscountType === 'nominal' ? (
                          <RupiahInput
                            value={docDiscountValue}
                            onChange={setDocDiscountValue}
                            className="w-full"
                            ariaLabel="Diskon tambahan dokumen"
                          />
                        ) : (
                          <input
                            type="number"
                            min={0}
                            max={100}
                            value={docDiscountValue}
                            onChange={(e) =>
                              setDocDiscountValue(
                                Math.max(0, Math.min(100, Number(e.target.value) || 0))
                              )
                            }
                            className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs font-mono text-right text-[#181a1f]"
                          />
                        )}
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                        Pajak (Berlaku untuk Jasa RMC: 2%)
                      </label>
                      <select
                        value={taxPreset}
                        onChange={(e) =>
                          handleSelectTaxPreset(e.target.value as TaxPresetKey)
                        }
                        className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
                      >
                        <option value="none">Tanpa Pajak (0%)</option>
                        <option value="pph23">PPh Pasal 23 Jasa (2%)</option>
                        <option value="umkm">PPh Final UMKM (0,5%)</option>
                        <option value="ppn">PPN (11%)</option>
                        <option value="custom">Tarif Kustom (%)</option>
                      </select>
                    </div>
                  </div>

                  {taxPreset !== 'none' && (
                    <div className="rounded-xl border border-emerald-200 bg-[#f4f5f8] p-3.5 space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                        <div className="sm:col-span-5">
                          <label className="block text-[11px] font-medium text-[#6b7280] mb-1">
                            Label Pajak di Dokumen
                          </label>
                          <input
                            type="text"
                            value={taxLabel}
                            onChange={(e) => setTaxLabel(e.target.value)}
                            placeholder="Contoh: PPh 23 Jasa (2%)"
                            className="w-full rounded-lg border border-[#dce0e6] bg-[#f6f7f9] px-2.5 py-1.5 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
                          />
                        </div>
                        <div className="sm:col-span-3">
                          <label className="block text-[11px] font-medium text-[#6b7280] mb-1">
                            Tarif (%)
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={100}
                            step="0.1"
                            value={taxRate}
                            onChange={(e) => {
                              const nextRate = Math.max(
                                0,
                                Math.min(100, Number(e.target.value) || 0)
                              );
                              setTaxRate(nextRate);
                              if (taxPreset === 'pph23') {
                                setTaxLabel(
                                  taxMode === 'deduct'
                                    ? `Potongan PPh 23 (${nextRate}%)`
                                    : `PPh 23 Jasa (${nextRate}%)`
                                );
                              } else if (taxPreset === 'custom') {
                                setTaxLabel(`Pajak (${nextRate}%)`);
                              }
                            }}
                            className="w-full rounded-lg border border-[#dce0e6] bg-[#f6f7f9] px-2.5 py-1.5 text-xs font-mono text-right text-[#181a1f] focus:border-[#111214] focus:outline-none"
                          />
                        </div>
                        <div className="sm:col-span-4">
                          <label className="block text-[11px] font-medium text-[#6b7280] mb-1">
                            Pengaruh ke Total
                          </label>
                          <div className="grid grid-cols-2 rounded-lg border border-[#dce0e6] bg-[#f6f7f9] p-0.5 text-[11px]">
                            <button
                              type="button"
                              onClick={() => handleToggleTaxMode('add')}
                              className={`rounded-md py-1 font-medium cursor-pointer transition-colors ${
                                taxMode === 'add'
                                  ? 'bg-[#111214] text-white'
                                  : 'text-[#6b7280] hover:text-[#111214]'
                              }`}
                            >
                              + Tambah
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleTaxMode('deduct')}
                              className={`rounded-md py-1 font-medium cursor-pointer transition-colors ${
                                taxMode === 'deduct'
                                  ? 'bg-amber-600 text-white'
                                  : 'text-[#6b7280] hover:text-[#111214]'
                              }`}
                            >
                              - Potong
                            </button>
                          </div>
                        </div>
                      </div>
                      <p className="text-[11px] text-[#6b7280] leading-relaxed">
                        Untuk jasa komunitas/event seperti RMC, tarif yang umum berlaku adalah{' '}
                        <span className="text-[#3f6212] font-medium">PPh Pasal 23 sebesar 2%</span>.
                        Pilih <span className="text-[#262a32]">+ Tambah</span> jika ditambahkan ke tagihan klien, atau{' '}
                        <span className="text-[#262a32]">- Potong</span> jika dipotong langsung oleh klien.
                      </p>
                    </div>
                  )}

                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <label className="block text-xs font-medium text-[#4a505c]">
                        Catatan Quotation (Terms &amp; Conditions Otomatis)
                      </label>
                      <div className="flex items-center gap-2.5 text-[11px]">
                        {notes !== DEFAULT_QUOTATION_TC && (
                          <button
                            type="button"
                            onClick={() => setNotes(DEFAULT_QUOTATION_TC)}
                            className="text-[#3f6212] hover:underline cursor-pointer"
                          >
                            Isi T&amp;C Default
                          </button>
                        )}
                        {notes && (
                          <button
                            type="button"
                            onClick={() => setNotes('')}
                            className="text-[#6b7280] hover:text-rose-700 cursor-pointer"
                          >
                            Kosongkan
                          </button>
                        )}
                      </div>
                    </div>
                    <textarea
                      rows={6}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Syarat pembayaran, jadwal pelaksanaan, atau keterangan tambahan..."
                      className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] placeholder:text-[#868d9b] focus:border-[#111214] focus:outline-none leading-relaxed"
                    />
                  </div>
                </div>

                <div className="lg:col-span-5 rounded-2xl border border-[#e6e8ec] bg-[#f2f4f7] p-5 space-y-3 h-fit">
                  <div className="flex justify-between text-xs text-[#4a505c]">
                    <span>Subtotal</span>
                    <span className="font-mono text-[#111214]">
                      {formatRupiah(totals.subtotal)}
                    </span>
                  </div>
                  <div className="flex justify-between text-xs text-[#4a505c]">
                    <span>Total Diskon</span>
                    <span className="font-mono text-rose-700">
                      - {formatRupiah(totals.totalDiscount)}
                    </span>
                  </div>
                  <div className="flex justify-between text-xs text-[#4a505c]">
                    <span>
                      {taxRate > 0
                        ? taxLabel.trim() || `Pajak (${taxRate}%)`
                        : 'Pajak (0%)'}
                    </span>
                    <span
                      className={`font-mono ${
                        totals.taxAmount < 0
                          ? 'text-amber-700'
                          : totals.taxAmount > 0
                            ? 'text-[#3f6212]'
                            : 'text-[#6b7280]'
                      }`}
                    >
                      {totals.taxAmount < 0
                        ? `- ${formatRupiah(Math.abs(totals.taxAmount))}`
                        : totals.taxAmount > 0
                          ? `+ ${formatRupiah(totals.taxAmount)}`
                          : 'Rp 0'}
                    </span>
                  </div>
                  <div className="pt-3 border-t border-[#e6e8ec] flex justify-between items-baseline">
                    <span className="text-sm font-bold text-[#111214]">
                      Total Akhir
                    </span>
                    <span className="text-xl font-bold font-mono text-[#3f6212]">
                      {formatRupiah(totals.total)}
                    </span>
                  </div>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full mt-2 rounded-full bg-[#111214] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#24272d] disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    {submitting
                      ? 'Menyimpan ke Google Sheets...'
                      : editingQtnNo
                        ? 'Simpan Perubahan Quotation'
                        : 'Terbitkan & Arsipkan Quotation'}
                  </button>
                </div>
              </div>
            </form>
          )}
        </section>
      )}

      <section className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] overflow-hidden">
        <div className="px-6 py-4 border-b border-[#e6e8ec] flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[#111214]">
            Quotation Register
          </h2>
          <span className="text-xs font-mono text-[#6b7280]">
            {filteredQuotations.length} dokumen
          </span>
        </div>

        {filteredQuotations.length === 0 ? (
          <div className="p-10 text-center text-sm text-[#6b7280]">
            Tidak ada quotation yang sesuai filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#f2f4f7] text-[#6b7280] border-b border-[#e6e8ec]">
                <tr>
                  <th className="px-4 py-3 font-medium">Nomor</th>
                  <th className="px-4 py-3 font-medium">Klien / Komunitas</th>
                  <th className="px-4 py-3 font-medium">PIC</th>
                  <th className="px-4 py-3 font-medium">Tanggal</th>
                  <th className="px-4 py-3 font-medium text-right">Total</th>
                  <th className="px-4 py-3 font-medium">Status Tagihan</th>
                  <th className="px-4 py-3 font-medium text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eff1f5]">
                {filteredQuotations.map((q) => {
                  const linkedInv = invoiceByQtn.get(q.no);
                  return (
                    <tr key={q.no} className="hover:bg-[#f4f5f8]">
                      <td className="px-4 py-3 font-mono font-medium text-[#3f6212] whitespace-nowrap">
                        {q.no}
                      </td>
                      <td className="px-4 py-3 font-medium text-[#111214]">
                        {q.company}
                      </td>
                      <td className="px-4 py-3 text-[#4a505c]">{q.pic || '-'}</td>
                      <td className="px-4 py-3 text-[#6b7280] whitespace-nowrap">
                        {formatDateIndo(q.date)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-medium text-[#111214] whitespace-nowrap">
                        {formatRupiah(q.total)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {linkedInv ? (
                          <span className="text-xs font-medium text-[#3f6212]">
                            Sudah Ditagih ·{' '}
                            <span className="font-mono">{linkedInv.no}</span>
                          </span>
                        ) : (
                          <span className="text-xs font-medium text-amber-700">
                            Belum Ditagih
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {canCreate && !linkedInv && (
                            <button
                              type="button"
                              onClick={() => onCreateInvoice(q.no)}
                              className="inline-flex items-center gap-1 rounded-lg bg-[#111214] px-2.5 py-1 text-xs font-medium text-white hover:bg-[#24272d] cursor-pointer whitespace-nowrap"
                            >
                              <Receipt className="h-3.5 w-3.5" />
                              Buat Tagihan
                            </button>
                          )}
                          {canCreate && (
                            <button
                              type="button"
                              onClick={() => openEditBuilder(q)}
                              title={`Edit ${q.no}`}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#dce0e6] bg-[#f2f4f7] px-2.5 py-1 text-xs font-medium text-[#262a32] hover:bg-[#e9ecf1] cursor-pointer whitespace-nowrap"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              Edit
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleOpenPdf(q.no)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#dce0e6] bg-[#f2f4f7] px-2.5 py-1 text-xs font-medium text-[#3f6212] hover:bg-[#e9ecf1] cursor-pointer whitespace-nowrap"
                          >
                            <FileText className="h-3.5 w-3.5" />
                            PDF
                          </button>
                          {canCreate && !linkedInv && (
                            <button
                              type="button"
                              onClick={() => handleDeleteQuotation(q.no, q.company)}
                              title={`Hapus ${q.no}`}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50/80 px-2 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100 cursor-pointer whitespace-nowrap"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Hapus
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
