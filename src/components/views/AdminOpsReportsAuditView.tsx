import {useEffect, useMemo, useState, type FormEvent} from 'react';
import {
  AlertTriangle,
  BookOpen,
  CalendarClock,
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileSignature,
  FileText,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  Search,
  ShieldCheck,
  Stamp,
  Trash2,
  X,
} from 'lucide-react';
import {RMC_APPS_SCRIPT_CODE} from '../../lib/appsScriptTemplate.ts';
import {formatDateIndo, formatRupiah, todayYmd} from '../../lib/format.ts';
import {
  createInitialTemplateFields,
  getLetterTemplateById,
  getTemplatesByCategory,
  LETTER_TEMPLATES,
  parseLetterDraftPayload,
  renderOfficialLetter,
  resolveLetterCategory,
  serializeLetterDraftPayload,
  type RenderedOfficialLetter,
} from '../../lib/letterTemplates.ts';
import {
  getDivisionNameById,
  getEffectiveManagementSubRole,
  getUserRoleDisplayLabel,
  ROLE_PERMISSIONS,
} from '../../lib/rbac.ts';
import {isAppsScriptSessionToken} from '../../lib/rmcApiClient.ts';
import {
  deleteSqsAgenda,
  deleteSqsLetter,
  listSqsAuditLogs,
  saveSqsAgenda,
  saveSqsLetter,
} from '../../lib/rmcOperationsService.ts';
import {
  RMC_COMPANY,
  RMC_DIVISIONS,
  type AgendaKind,
  type AgendaRecord,
  type AgendaStatus,
  type AppDataPayload,
  type AuditLogRecord,
  type LetterCategory,
  type LetterKind,
  type LetterRecord,
  type LetterStatus,
} from '../../types/sqs.ts';
import type {ConfirmRequest} from '../ConfirmDialog.tsx';
import {LetterPreviewModal, OfficialLetterPaper} from '../LetterPreviewModal.tsx';

interface OpsCommonProps {
  data: AppDataPayload;
  accessToken: string;
  spreadsheetId: string;
  onRefresh: () => Promise<void>;
  onPatchData?: (updater: (prev: AppDataPayload) => AppDataPayload) => void;
  onConfirm: (req: ConfirmRequest) => void;
}

interface CorrespondenceViewProps extends OpsCommonProps {
  appsScriptOutdated?: boolean;
  onOpenUsers?: () => void;
}

interface AgendasViewProps extends OpsCommonProps {
  appsScriptOutdated?: boolean;
  onOpenUsers?: () => void;
}

function isHttpUrl(raw: string): boolean {
  return /^https?:\/\//i.test(raw.trim());
}

function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const escape = (v: string | number) => {
    const s = String(v ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [
    headers.map(escape).join(','),
    ...rows.map((r) => r.map(escape).join(',')),
  ].join('\n');
  const blob = new Blob([csv], {type: 'text/csv;charset=utf-8;'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

// =========================================================================
// 1. SURAT MENYURAT & TEMPLATE RESMI (Management + Sekretaris)
// =========================================================================
export function CorrespondenceView({
  data,
  accessToken,
  spreadsheetId,
  appsScriptOutdated = false,
  onOpenUsers,
  onRefresh,
  onPatchData,
  onConfirm,
}: CorrespondenceViewProps) {
  const canEdit = ROLE_PERMISSIONS.canManageLetters(data.user);

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'Semua' | LetterCategory>('Semua');
  const [kindFilter, setKindFilter] = useState<'Semua' | LetterKind>('Semua');

  const [showForm, setShowForm] = useState(false);
  const [composerMode, setComposerMode] = useState<'template' | 'manual'>('template');
  const [editingNo, setEditingNo] = useState<string | null>(null);

  const [no, setNo] = useState('');
  const [category, setCategory] = useState<LetterCategory>('Internal');
  const [templateId, setTemplateId] = useState<string>('INT-01');
  const [templateFields, setTemplateFields] = useState<Record<string, string>>(() =>
    createInitialTemplateFields(LETTER_TEMPLATES[0], todayYmd())
  );
  const [headerAddress, setHeaderAddress] = useState<string>(RMC_COMPANY.ADDRESS);
  const [headerContact, setHeaderContact] = useState<string>(
    `${RMC_COMPANY.EMAIL} | ${RMC_COMPANY.PHONE}`
  );
  const [includeStamp, setIncludeStamp] = useState(true);
  const [showKopConfig, setShowKopConfig] = useState(false);

  const [kind, setKind] = useState<LetterKind>('Surat Keluar');
  const [subject, setSubject] = useState('');
  const [recipient, setRecipient] = useState('');
  const [customSubjectOverride, setCustomSubjectOverride] = useState(false);
  const [customRecipientOverride, setCustomRecipientOverride] = useState(false);
  const [date, setDate] = useState(todayYmd());
  const [fileUrl, setFileUrl] = useState('');
  const [status, setStatus] = useState<LetterStatus>('Draft');
  const [divisionId, setDivisionId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [copiedCodeGs, setCopiedCodeGs] = useState(false);
  const [previewLetter, setPreviewLetter] = useState<RenderedOfficialLetter | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const letters = data.letters ?? [];

  const counts = useMemo(() => {
    let internal = 0;
    let eksternal = 0;
    for (const l of letters) {
      if (resolveLetterCategory(l) === 'Internal') internal++;
      else eksternal++;
    }
    return {all: letters.length, internal, eksternal};
  }, [letters]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return letters.filter((l) => {
      const cat = resolveLetterCategory(l);
      if (categoryFilter !== 'Semua' && cat !== categoryFilter) return false;
      if (kindFilter !== 'Semua' && l.kind !== kindFilter) return false;
      if (!q) return true;
      const tpl = getLetterTemplateById(l.templateId);
      return (
        l.no.toLowerCase().includes(q) ||
        l.subject.toLowerCase().includes(q) ||
        l.recipient.toLowerCase().includes(q) ||
        (tpl?.name.toLowerCase().includes(q) ?? false)
      );
    });
  }, [letters, search, categoryFilter, kindFilter]);

  const templatesInSelectedCategory = useMemo(
    () => getTemplatesByCategory(category),
    [category]
  );

  const activeTemplate = useMemo(
    () => getLetterTemplateById(templateId) ?? templatesInSelectedCategory[0],
    [templateId, templatesInSelectedCategory]
  );

  const liveRendered = useMemo(
    () =>
      renderOfficialLetter({
        templateId: activeTemplate.id,
        no,
        date,
        fields: templateFields,
        headerAddress,
        headerContact,
        includeStamp,
      }),
    [activeTemplate.id, no, date, templateFields, headerAddress, headerContact, includeStamp]
  );

  const effectiveSubject =
    composerMode === 'template'
      ? (customSubjectOverride ? subject : liveRendered.computedSubject)
      : subject;

  const effectiveRecipient =
    composerMode === 'template'
      ? (customRecipientOverride ? recipient : liveRendered.computedRecipient)
      : recipient;

  function applyTemplateSelection(nextTplId: string, baseDate = date) {
    const tpl = getLetterTemplateById(nextTplId);
    if (!tpl) return;
    setCategory(tpl.category);
    setTemplateId(tpl.id);
    setKind(tpl.defaultKind);
    setTemplateFields(createInitialTemplateFields(tpl, baseDate));
    setCustomSubjectOverride(false);
    setCustomRecipientOverride(false);
  }

  function handleCategorySwitch(nextCat: LetterCategory) {
    setCategory(nextCat);
    if (composerMode === 'template') {
      const list = getTemplatesByCategory(nextCat);
      if (list[0] && activeTemplate.category !== nextCat) {
        applyTemplateSelection(list[0].id);
      }
    }
  }

  function openNew(mode: 'template' | 'manual', presetCategory?: LetterCategory) {
    const today = todayYmd();
    const nextCat = presetCategory ?? (categoryFilter === 'Semua' ? 'Internal' : categoryFilter);
    const defaultTpl = getTemplatesByCategory(nextCat)[0] ?? LETTER_TEMPLATES[0];
    setFeedback(null);
    setEditingNo(null);
    setNo('');
    setDate(today);
    setFileUrl('');
    setStatus('Draft');
    setDivisionId('');
    setHeaderAddress(RMC_COMPANY.ADDRESS);
    setHeaderContact(`${RMC_COMPANY.EMAIL} | ${RMC_COMPANY.PHONE}`);
    setIncludeStamp(true);
    setShowKopConfig(false);
    setComposerMode(mode);
    setCategory(nextCat);

    if (mode === 'template') {
      setTemplateId(defaultTpl.id);
      setKind(defaultTpl.defaultKind);
      setTemplateFields(createInitialTemplateFields(defaultTpl, today));
      setSubject('');
      setRecipient('');
      setCustomSubjectOverride(false);
      setCustomRecipientOverride(false);
    } else {
      setKind(nextCat === 'Internal' ? 'Surat Keluar' : 'Surat Masuk');
      setSubject('');
      setRecipient('');
      setCustomSubjectOverride(true);
      setCustomRecipientOverride(true);
    }
    setShowForm(true);
  }

  function openEdit(l: LetterRecord) {
    setFeedback(null);
    setEditingNo(l.no);
    setNo(l.no);
    setKind(l.kind);
    const resolvedCat = resolveLetterCategory(l);
    setCategory(resolvedCat);
    setSubject(l.subject);
    setRecipient(l.recipient);
    setDate(l.date || todayYmd());
    setFileUrl(l.fileUrl);
    setStatus(l.status);
    setDivisionId(l.divisionId);

    const draft = parseLetterDraftPayload(l.documentPayload);
    const tpl = getLetterTemplateById(draft?.templateId || l.templateId);
    if (tpl) {
      setComposerMode('template');
      setTemplateId(tpl.id);
      setTemplateFields({
        ...createInitialTemplateFields(tpl, l.date || todayYmd()),
        ...(draft?.fields ?? {}),
      });
      setHeaderAddress(draft?.headerAddress || RMC_COMPANY.ADDRESS);
      setHeaderContact(
        draft?.headerContact || `${RMC_COMPANY.EMAIL} | ${RMC_COMPANY.PHONE}`
      );
      setIncludeStamp(draft?.includeStamp ?? true);
      setCustomSubjectOverride(true);
      setCustomRecipientOverride(true);
    } else {
      setComposerMode('manual');
      setCustomSubjectOverride(true);
      setCustomRecipientOverride(true);
    }
    setShowForm(true);
  }

  function openSavedLetterPreview(l: LetterRecord) {
    const draft = parseLetterDraftPayload(l.documentPayload);
    const tplId = draft?.templateId || l.templateId;
    if (!tplId) return;
    const tpl = getLetterTemplateById(tplId);
    if (!tpl) return;
    const rendered = renderOfficialLetter({
      templateId: tpl.id,
      no: l.no,
      date: l.date,
      fields: {
        ...createInitialTemplateFields(tpl, l.date),
        ...(draft?.fields ?? {}),
      },
      headerAddress: draft?.headerAddress,
      headerContact: draft?.headerContact,
      includeStamp: draft?.includeStamp ?? true,
    });
    setPreviewLetter(rendered);
  }

  function handleSave(e: FormEvent) {
    e.preventDefault();
    const finalSubject = effectiveSubject.trim();
    const finalRecipient = effectiveRecipient.trim();
    if (!finalSubject || !finalRecipient) {
      setFeedback({
        type: 'error',
        text: 'Perihal dan tujuan/penerima surat wajib terisi sebelum menyimpan.',
      });
      return;
    }

    const docPayload =
      composerMode === 'template'
        ? serializeLetterDraftPayload({
            version: 1,
            templateId: activeTemplate.id,
            fields: templateFields,
            headerAddress: headerAddress.trim() || undefined,
            headerContact: headerContact.trim() || undefined,
            includeStamp,
          })
        : undefined;

    const missingCount =
      composerMode === 'template' ? liveRendered.missingFields.length : 0;

    onConfirm({
      title: editingNo
        ? `Perbarui Surat ${editingNo}`
        : `Simpan Surat ${category}`,
      description:
        missingCount > 0
          ? `Terdapat ${missingCount} bagian manual [ ... ] pada template ${activeTemplate.name} yang masih kosong. Tetap simpan "${finalSubject}" ke Google Sheets?`
          : `Surat ${category} (${kind}) "${finalSubject}" untuk ${finalRecipient} akan disimpan ke Google Sheets. Lanjutkan?`,
      confirmLabel: 'Simpan Dokumen',
      onConfirm: async () => {
        setSubmitting(true);
        try {
          const saved = await saveSqsLetter(
            spreadsheetId,
            accessToken,
            data.user,
            {
              originalNo: editingNo ?? undefined,
              no,
              kind,
              category,
              templateId: composerMode === 'template' ? activeTemplate.id : undefined,
              documentPayload: docPayload,
              subject: finalSubject,
              recipient: finalRecipient,
              date,
              fileUrl,
              status,
              divisionId,
            }
          );
          onPatchData?.((prev) => {
            const curr = prev.letters ?? [];
            const matchNo = editingNo ?? saved.no;
            const exists = curr.some(
              (item) => item.no === matchNo || item.no === saved.no
            );
            return {
              ...prev,
              letters: exists
                ? curr.map((item) =>
                    item.no === matchNo || item.no === saved.no ? saved : item
                  )
                : [saved, ...curr],
            };
          });
          await onRefresh();
          setShowForm(false);
          setFeedback({
            type: 'success',
            text: `Surat ${saved.category ?? category} ${saved.no} (${saved.kind}) berhasil disimpan.`,
          });
        } catch (err) {
          setFeedback({
            type: 'error',
            text: err instanceof Error ? err.message : 'Gagal menyimpan surat.',
          });
        } finally {
          setSubmitting(false);
        }
      },
    });
  }

  function handleDelete(l: LetterRecord) {
    onConfirm({
      title: `Hapus Surat ${l.no}?`,
      description: `Dokumen "${l.subject}" akan dihapus permanen dari Google Sheets.`,
      confirmLabel: 'Hapus',
      variant: 'danger',
      onConfirm: async () => {
        try {
          await deleteSqsLetter(spreadsheetId, accessToken, data.user, l.no);
          onPatchData?.((prev) => ({
            ...prev,
            letters: (prev.letters ?? []).filter((item) => item.no !== l.no),
          }));
          await onRefresh();
          setFeedback({
            type: 'success',
            text: `Dokumen ${l.no} berhasil dihapus.`,
          });
        } catch (err) {
          setFeedback({
            type: 'error',
            text: err instanceof Error ? err.message : 'Gagal menghapus surat.',
          });
        }
      },
    });
  }

  return (
    <div className="space-y-6">
      {previewLetter && (
        <LetterPreviewModal
          rendered={previewLetter}
          onClose={() => setPreviewLetter(null)}
        />
      )}

      {isAppsScriptSessionToken(accessToken) && appsScriptOutdated && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold text-amber-800">
                Pembaruan Apps Script v10 disarankan:
              </span>{' '}
              Agar kategori Internal/Eksternal dan isi template surat ikut
              tersimpan penuh di Google Sheets, perbarui kode Google Apps Script
              ke versi terbaru.
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(RMC_APPS_SCRIPT_CODE);
                  setCopiedCodeGs(true);
                  setTimeout(() => setCopiedCodeGs(false), 3000);
                } catch {
                  // ignore
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-[11px] font-semibold text-amber-800 hover:bg-amber-100 cursor-pointer"
            >
              {copiedCodeGs ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  Kode Disalin
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  Salin Kode Apps Script
                </>
              )}
            </button>
            {onOpenUsers && (
              <button
                type="button"
                onClick={onOpenUsers}
                className="inline-flex items-center gap-1 rounded-lg border border-[#dce0e6] bg-[#f2f4f7] px-3 py-1.5 text-[11px] font-medium text-[#262a32] hover:bg-[#e9ecf1] cursor-pointer"
              >
                Panduan Deploy
              </button>
            )}
          </div>
        </div>
      )}

      {feedback && (
        <div
          className={`rounded-xl border px-5 py-3.5 text-sm ${
            feedback.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-[#365314]'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-[#111214] font-display">
            Surat Menyurat &amp; Template Resmi RMC ({counts.all})
          </h2>
          <p className="text-xs text-[#6b7280] mt-0.5 tabular-nums">
            {counts.internal} Surat Internal · {counts.eksternal} Surat Eksternal
            · Terintegrasi 16 template resmi dengan TTD Ketua &amp; Sekretaris.
          </p>
        </div>

        {canEdit && (
          <div className="flex flex-wrap items-center gap-2">
            {showForm ? (
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="inline-flex items-center gap-2 rounded-lg border border-[#dce0e6] bg-[#f2f4f7] px-4 py-2 text-xs font-semibold text-[#262a32] hover:bg-[#e9ecf1] cursor-pointer whitespace-nowrap"
              >
                <X className="h-4 w-4" />
                Tutup Form
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => openNew('manual')}
                  className="inline-flex items-center gap-2 rounded-lg border border-[#dce0e6] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] px-3.5 py-2 text-xs font-semibold text-[#262a32] hover:border-[#111214] cursor-pointer whitespace-nowrap"
                >
                  <FileText className="h-4 w-4 text-[#4a505c]" />
                  Catat Surat Manual / Masuk
                </button>
                <button
                  type="button"
                  onClick={() => openNew('template')}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#111214] px-4 py-2 text-xs font-semibold text-white hover:bg-[#24272d] cursor-pointer whitespace-nowrap"
                >
                  <Plus className="h-4 w-4" />
                  Buat Surat dari Template
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {/* Category Filter Tabs + Search + Kind Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] border border-[#e6e8ec] rounded-xl">
          {(
            [
              {id: 'Semua', label: `Semua (${counts.all})`},
              {id: 'Internal', label: `Surat Internal (${counts.internal})`},
              {id: 'Eksternal', label: `Surat Eksternal (${counts.eksternal})`},
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setCategoryFilter(tab.id)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                categoryFilter === tab.id
                  ? 'bg-[#111214] text-white font-semibold'
                  : 'text-[#6b7280] hover:text-[#111214]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="h-4 w-4 text-[#6b7280] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nomor, perihal, mitra, template..."
              className="pl-10 pr-4 py-2 rounded-xl border border-[#dce0e6] bg-[#f6f7f9] text-xs text-[#181a1f] placeholder:text-[#868d9b] w-64 focus:border-[#111214] focus:outline-none"
            />
          </div>

          <select
            aria-label="Filter Jenis Surat"
            value={kindFilter}
            onChange={(e) => setKindFilter(e.target.value as 'Semua' | LetterKind)}
            className="rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#262a32] focus:border-[#111214] focus:outline-none"
          >
            <option value="Semua">Semua Jenis</option>
            <option value="Surat Keluar">Surat Keluar</option>
            <option value="Surat Masuk">Surat Masuk</option>
            <option value="MoU / Kerja Sama">MoU / Kerja Sama</option>
            <option value="SK / Surat Tugas">SK / Surat Tugas</option>
          </select>
        </div>
      </div>

      {/* Form & Official Template Builder */}
      {showForm && canEdit && (
        <section className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#e6e8ec]">
            <div>
              <h3 className="text-base font-bold text-[#111214] font-display">
                {editingNo
                  ? `Edit Surat · ${editingNo}`
                  : composerMode === 'template'
                    ? 'Buat Surat Resmi dari Template RMC'
                    : 'Catat Surat Masuk / Dokumen Manual'}
              </h3>
              <p className="text-xs text-[#6b7280] mt-0.5">
                {composerMode === 'template'
                  ? 'Pilih kategori & template, lalu isi seluruh bagian manual [ ... ]. Nama dan TTD Ketua & Sekretaris terpasang otomatis.'
                  : 'Catat surat masuk atau lampirkan tautan arsip dokumen eksternal.'}
              </p>
            </div>

            <div className="inline-flex items-center gap-1 p-1 bg-[#f6f7f9] border border-[#e6e8ec] rounded-xl">
              <button
                type="button"
                onClick={() => {
                  setComposerMode('template');
                  setCustomSubjectOverride(false);
                  setCustomRecipientOverride(false);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap ${
                  composerMode === 'template'
                    ? 'bg-[#111214] text-white font-semibold'
                    : 'text-[#6b7280] hover:text-[#111214]'
                }`}
              >
                Template Resmi (16)
              </button>
              <button
                type="button"
                onClick={() => {
                  setComposerMode('manual');
                  setCustomSubjectOverride(true);
                  setCustomRecipientOverride(true);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap ${
                  composerMode === 'manual'
                    ? 'bg-[#111214] text-white font-semibold'
                    : 'text-[#6b7280] hover:text-[#111214]'
                }`}
              >
                Catat Manual / Surat Masuk
              </button>
            </div>
          </div>

          {/* Category + Template Selector */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs font-medium text-[#4a505c] mb-1.5">
                  Kategori Surat *
                </div>
                <div className="inline-flex items-center gap-1 p-1 bg-[#f6f7f9] border border-[#e6e8ec] rounded-xl">
                  {(['Internal', 'Eksternal'] as const).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => handleCategorySwitch(cat)}
                      className={`px-4 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                        category === cat
                          ? 'bg-[#111214] text-white'
                          : 'text-[#6b7280] hover:text-[#111214]'
                      }`}
                    >
                      {cat === 'Internal'
                        ? 'Surat Internal (01–08)'
                        : 'Surat Eksternal (09–16)'}
                    </button>
                  ))}
                </div>
              </div>

              {composerMode === 'template' && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIncludeStamp((v) => !v)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer ${
                      includeStamp
                        ? 'border-emerald-300 bg-emerald-50 text-[#3f6212]'
                        : 'border-[#dce0e6] bg-[#f6f7f9] text-[#6b7280]'
                    }`}
                  >
                    <Stamp className="h-3.5 w-3.5" />
                    Stempel RMC: {includeStamp ? 'Aktif' : 'Nonaktif'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowKopConfig((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#dce0e6] bg-[#f6f7f9] px-3 py-1.5 text-xs font-medium text-[#4a505c] hover:text-[#111214] cursor-pointer"
                  >
                    {showKopConfig ? 'Tutup Kop Surat' : 'Ubah Alamat / Kontak Kop'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewLetter(liveRendered)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3.5 py-1.5 text-xs font-semibold text-[#365314] hover:bg-emerald-100 cursor-pointer"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    Pratinjau &amp; Cetak PDF
                  </button>
                </div>
              )}
            </div>

            {composerMode === 'template' && (
              <div>
                <div className="text-xs font-medium text-[#4a505c] mb-2">
                  Pilih Template Surat {category} ({templatesInSelectedCategory.length} Template)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5">
                  {templatesInSelectedCategory.map((tpl) => {
                    const active = tpl.id === activeTemplate.id;
                    const signerLabel =
                      tpl.signerMode === 'both'
                        ? 'TTD Ketua & Sekretaris'
                        : tpl.signerMode === 'sekretaris'
                          ? 'TTD Sekretaris'
                          : 'TTD Ketua';
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => applyTemplateSelection(tpl.id)}
                        className={`text-left rounded-xl border p-3 transition-colors cursor-pointer ${
                          active
                            ? 'border-[#111214] bg-[#f3fcca]'
                            : 'border-[#e6e8ec] bg-[#f6f7f9] hover:border-[#d4d8e0]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-[#3f6212]">
                          <span>
                            {tpl.category.toUpperCase()} {tpl.numberLabel}
                          </span>
                          <span className="text-[10px] text-[#6b7280] font-sans">
                            {signerLabel}
                          </span>
                        </div>
                        <div className="mt-1 text-xs font-bold text-[#111214] leading-snug">
                          {tpl.name}
                        </div>
                        <div className="mt-0.5 text-[11px] text-[#6b7280] line-clamp-2">
                          {tpl.description}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {composerMode === 'template' && showKopConfig && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 rounded-xl border border-[#e6e8ec] bg-[#f6f7f9] p-4">
                <div>
                  <label className="block text-xs font-medium text-[#4a505c] mb-1">
                    Alamat Sekretariat (Kop Surat)
                  </label>
                  <input
                    type="text"
                    value={headerAddress}
                    onChange={(e) => setHeaderAddress(e.target.value)}
                    placeholder="Masukkan alamat sekretariat resmi RMC"
                    className="w-full rounded-xl border border-[#dce0e6] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#4a505c] mb-1">
                    Email / No. Kontak Resmi (Kop Surat)
                  </label>
                  <input
                    type="text"
                    value={headerContact}
                    onChange={(e) => setHeaderContact(e.target.value)}
                    placeholder="email@domain.com | +62..."
                    className="w-full rounded-xl border border-[#dce0e6] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
                  />
                </div>
              </div>
            )}
          </div>

          <form onSubmit={handleSave} className="space-y-5">
            {composerMode === 'template' ? (
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
                {/* Left Column: Manual Fields & Metadata */}
                <div className="xl:col-span-6 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                    <div className="sm:col-span-6">
                      <label className="block text-xs font-medium text-[#4a505c] mb-1">
                        Nomor Surat (Kosong = Otomatis)
                      </label>
                      <input
                        type="text"
                        value={no}
                        onChange={(e) => setNo(e.target.value)}
                        placeholder={
                          category === 'Internal'
                            ? 'SRT/RMC-INT/001/2026'
                            : 'SRT/RMC-EKS/001/2026'
                        }
                        className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs font-mono text-[#181a1f] focus:border-[#111214] focus:outline-none"
                      />
                    </div>

                    <div className="sm:col-span-3">
                      <label className="block text-xs font-medium text-[#4a505c] mb-1">
                        Tanggal Surat *
                      </label>
                      <input
                        type="date"
                        required
                        value={date}
                        onChange={(e) => {
                          const nextDate = e.target.value;
                          const prevFormatted = formatDateIndo(date);
                          setDate(nextDate);
                          if (
                            activeTemplate.hasIssuanceLine &&
                            (!templateFields.tanggalPenetapan ||
                              templateFields.tanggalPenetapan === prevFormatted)
                          ) {
                            setTemplateFields((prev) => ({
                              ...prev,
                              tanggalPenetapan: formatDateIndo(nextDate),
                            }));
                          }
                        }}
                        className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
                      />
                    </div>

                    <div className="sm:col-span-3">
                      <label className="block text-xs font-medium text-[#4a505c] mb-1">
                        Status
                      </label>
                      <select
                        value={status}
                        onChange={(e) => setStatus(e.target.value as LetterStatus)}
                        className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
                      >
                        <option value="Draft">Draft</option>
                        <option value="Terkirim">Terkirim</option>
                        <option value="Disetujui">Disetujui</option>
                        <option value="Arsip">Arsip</option>
                      </select>
                    </div>
                  </div>

                  {/* Manual Template Fields */}
                  <div className="rounded-xl border border-[#e6e8ec] bg-[#f6f7f9] p-4 space-y-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#e6e8ec]">
                      <div>
                        <div className="text-xs font-bold text-[#111214]">
                          Pengisian Manual · {activeTemplate.name}
                        </div>
                        <div className="text-[11px] text-[#6b7280]">
                          Isi bagian yang bertanda [ ... ] pada surat di bawah ini.
                        </div>
                      </div>
                      <span
                        className={`text-[11px] font-medium tabular-nums ${
                          liveRendered.missingFields.length === 0
                            ? 'text-[#3f6212]'
                            : 'text-amber-700'
                        }`}
                      >
                        {liveRendered.missingFields.length === 0
                          ? 'Semua kolom wajib terisi'
                          : `${liveRendered.missingFields.length} kolom wajib belum diisi`}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {activeTemplate.fields.map((field) => {
                        const value = templateFields[field.key] ?? '';
                        const isFull = !field.halfWidth || field.multiline;
                        return (
                          <div
                            key={field.key}
                            className={isFull ? 'sm:col-span-2' : 'sm:col-span-1'}
                          >
                            <label className="block text-xs font-medium text-[#4a505c] mb-1">
                              {field.label}
                              {field.required && (
                                <span className="text-amber-700 ml-1">*</span>
                              )}
                            </label>
                            {field.multiline ? (
                              <textarea
                                rows={2}
                                value={value}
                                onChange={(e) =>
                                  setTemplateFields((prev) => ({
                                    ...prev,
                                    [field.key]: e.target.value,
                                  }))
                                }
                                placeholder={field.placeholder}
                                className="w-full rounded-xl border border-[#dce0e6] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] px-3 py-2 text-xs text-[#181a1f] placeholder:text-[#868d9b] focus:border-[#111214] focus:outline-none"
                              />
                            ) : (
                              <input
                                type="text"
                                value={value}
                                onChange={(e) =>
                                  setTemplateFields((prev) => ({
                                    ...prev,
                                    [field.key]: e.target.value,
                                  }))
                                }
                                placeholder={field.placeholder}
                                className="w-full rounded-xl border border-[#dce0e6] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] px-3 py-2 text-xs text-[#181a1f] placeholder:text-[#868d9b] focus:border-[#111214] focus:outline-none"
                              />
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Registry Metadata for Sheets */}
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                    <div className="sm:col-span-6">
                      <label className="block text-xs font-medium text-[#4a505c] mb-1">
                        Perihal di Register Surat *
                      </label>
                      <input
                        type="text"
                        required
                        value={effectiveSubject}
                        onChange={(e) => {
                          setCustomSubjectOverride(true);
                          setSubject(e.target.value);
                        }}
                        className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
                      />
                    </div>
                    <div className="sm:col-span-6">
                      <label className="block text-xs font-medium text-[#4a505c] mb-1">
                        Tujuan / Mitra di Register *
                      </label>
                      <input
                        type="text"
                        required
                        value={effectiveRecipient}
                        onChange={(e) => {
                          setCustomRecipientOverride(true);
                          setRecipient(e.target.value);
                        }}
                        className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
                      />
                    </div>
                    <div className="sm:col-span-4">
                      <label className="block text-xs font-medium text-[#4a505c] mb-1">
                        Jenis Register
                      </label>
                      <select
                        value={kind}
                        onChange={(e) => setKind(e.target.value as LetterKind)}
                        className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
                      >
                        <option value="Surat Keluar">Surat Keluar</option>
                        <option value="Surat Masuk">Surat Masuk</option>
                        <option value="MoU / Kerja Sama">MoU / Kerja Sama</option>
                        <option value="SK / Surat Tugas">SK / Surat Tugas</option>
                      </select>
                    </div>
                    <div className="sm:col-span-4">
                      <label className="block text-xs font-medium text-[#4a505c] mb-1">
                        Divisi Terkait (Opsional)
                      </label>
                      <select
                        value={divisionId}
                        onChange={(e) => setDivisionId(e.target.value)}
                        className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
                      >
                        <option value="">— Umum Organisasi —</option>
                        {RMC_DIVISIONS.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.id} · {d.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-4">
                      <label className="block text-xs font-medium text-[#4a505c] mb-1">
                        Link File Drive (Opsional)
                      </label>
                      <input
                        type="text"
                        value={fileUrl}
                        onChange={(e) => setFileUrl(e.target.value)}
                        placeholder="https://drive.google.com/..."
                        className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
                      />
                    </div>
                  </div>
                </div>

                {/* Right Column: Live Paper Preview with Signatures */}
                <div className="xl:col-span-6 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-semibold text-[#262a32]">
                      Pratinjau Langsung ({activeTemplate.code})
                    </div>
                    <button
                      type="button"
                      onClick={() => setPreviewLetter(liveRendered)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#3f6212] hover:text-[#365314] cursor-pointer"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      Perbesar &amp; Cetak PDF
                    </button>
                  </div>
                  <div className="rounded-xl border border-[#dce0e6] bg-white overflow-hidden shadow-lg max-h-[760px] overflow-y-auto">
                    <OfficialLetterPaper
                      rendered={liveRendered}
                      includeStamp={includeStamp}
                      highlightPlaceholders
                      showTemplateMeta
                      compact
                    />
                  </div>
                </div>
              </div>
            ) : (
              /* Manual Mode (Surat Masuk / Non-Template Record) */
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                <div className="md:col-span-3">
                  <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                    Nomor Surat (Kosong = Otomatis)
                  </label>
                  <input
                    type="text"
                    value={no}
                    onChange={(e) => setNo(e.target.value)}
                    placeholder={
                      category === 'Internal'
                        ? 'SRT/RMC-INT/001/2026'
                        : 'SRT/RMC-EKS/001/2026'
                    }
                    className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs font-mono text-[#181a1f] focus:border-[#111214] focus:outline-none"
                  />
                </div>

                <div className="md:col-span-3">
                  <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                    Jenis Dokumen
                  </label>
                  <select
                    value={kind}
                    onChange={(e) => setKind(e.target.value as LetterKind)}
                    className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
                  >
                    <option value="Surat Keluar">Surat Keluar</option>
                    <option value="Surat Masuk">Surat Masuk</option>
                    <option value="MoU / Kerja Sama">MoU / Kerja Sama</option>
                    <option value="SK / Surat Tugas">SK / Surat Tugas</option>
                  </select>
                </div>

                <div className="md:col-span-3">
                  <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                    Tanggal Dokumen *
                  </label>
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
                  />
                </div>

                <div className="md:col-span-3">
                  <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                    Status
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as LetterStatus)}
                    className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
                  >
                    <option value="Draft">Draft</option>
                    <option value="Terkirim">Terkirim</option>
                    <option value="Disetujui">Disetujui</option>
                    <option value="Arsip">Arsip</option>
                  </select>
                </div>

                <div className="md:col-span-6">
                  <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                    Perihal / Judul Surat *
                  </label>
                  <input
                    type="text"
                    required
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="Contoh: Undangan Kolaborasi Komunitas Muslim"
                    className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
                  />
                </div>

                <div className="md:col-span-6">
                  <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                    Tujuan / Pengirim / Mitra Kerja Sama *
                  </label>
                  <input
                    type="text"
                    required
                    value={recipient}
                    onChange={(e) => setRecipient(e.target.value)}
                    placeholder="Instansi / Komunitas / Penerima"
                    className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
                  />
                </div>

                <div className="md:col-span-6">
                  <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                    Tautan File / Arsip PDF (Google Drive / URL)
                  </label>
                  <input
                    type="text"
                    value={fileUrl}
                    onChange={(e) => setFileUrl(e.target.value)}
                    placeholder="https://drive.google.com/..."
                    className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
                  />
                </div>

                <div className="md:col-span-6">
                  <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                    Tautkan ke Divisi (Opsional, agar tampil di Arsip Divisi)
                  </label>
                  <select
                    value={divisionId}
                    onChange={(e) => setDivisionId(e.target.value)}
                    className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
                  >
                    <option value="">— Administrasi Umum Organisasi —</option>
                    {RMC_DIVISIONS.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.id} · {d.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-[#e6e8ec]">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="rounded-lg border border-[#dce0e6] bg-[#f2f4f7] px-4 py-2 text-xs font-medium text-[#262a32] hover:bg-[#e9ecf1] cursor-pointer"
              >
                Batal
              </button>
              {composerMode === 'template' && (
                <button
                  type="button"
                  onClick={() => setPreviewLetter(liveRendered)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50/80 px-4 py-2 text-xs font-semibold text-[#365314] hover:bg-emerald-100 cursor-pointer"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Pratinjau &amp; Cetak PDF
                </button>
              )}
              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-[#111214] px-5 py-2 text-xs font-semibold text-white hover:bg-[#24272d] disabled:opacity-60 cursor-pointer"
              >
                {submitting ? 'Menyimpan...' : 'Simpan Surat'}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Registered Letters Table */}
      <section className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-[#6b7280] space-y-3">
            <FileSignature className="h-6 w-6 text-[#3f6212] mx-auto" />
            <div>
              {categoryFilter === 'Semua'
                ? 'Belum ada catatan surat atau dokumen kerja sama.'
                : `Belum ada surat dalam kategori ${categoryFilter}.`}
            </div>
            {canEdit && !showForm && (
              <button
                type="button"
                onClick={() =>
                  openNew(
                    'template',
                    categoryFilter === 'Semua' ? 'Internal' : categoryFilter
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#111214] px-4 py-2 text-xs font-semibold text-white hover:bg-[#24272d] cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Buat Surat{' '}
                {categoryFilter === 'Semua' ? 'dari Template' : categoryFilter}
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#f2f4f7] text-[#6b7280] border-b border-[#e6e8ec]">
                <tr>
                  <th className="px-4 py-3 font-medium">No. Dokumen</th>
                  <th className="px-4 py-3 font-medium">Kategori</th>
                  <th className="px-4 py-3 font-medium">Jenis &amp; Template</th>
                  <th className="px-4 py-3 font-medium">Perihal</th>
                  <th className="px-4 py-3 font-medium">Mitra / Tujuan</th>
                  <th className="px-4 py-3 font-medium">Tanggal</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eff1f5]">
                {filtered.map((l) => {
                  const cat = resolveLetterCategory(l);
                  const draft = parseLetterDraftPayload(l.documentPayload);
                  const tpl = getLetterTemplateById(draft?.templateId || l.templateId);
                  return (
                    <tr key={l.no} className="hover:bg-[#f4f5f8]">
                      <td className="px-4 py-3 font-mono text-[#3f6212] whitespace-nowrap">
                        {l.no}
                      </td>
                      <td
                        className={`px-4 py-3 font-semibold whitespace-nowrap ${
                          cat === 'Internal' ? 'text-[#3f6212]' : 'text-amber-700'
                        }`}
                      >
                        {cat}
                      </td>
                      <td className="px-4 py-3 text-[#4a505c]">
                        <div>{l.kind}</div>
                        {tpl && (
                          <div className="text-[11px] text-[#6b7280]">
                            Template {tpl.numberLabel} · {tpl.name}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 font-semibold text-[#111214]">
                        {l.subject}
                        {l.divisionId && (
                          <span className="ml-2 text-[11px] font-mono text-[#3f6212]">
                            {l.divisionId}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-[#262a32]">{l.recipient}</td>
                      <td className="px-4 py-3 text-[#6b7280] whitespace-nowrap tabular-nums">
                        {formatDateIndo(l.date)}
                      </td>
                      <td className="px-4 py-3 font-medium text-[#3f6212] whitespace-nowrap">
                        {l.status}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {tpl && (
                            <button
                              type="button"
                              onClick={() => openSavedLetterPreview(l)}
                              className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-[#365314] hover:bg-emerald-100 cursor-pointer"
                            >
                              <Printer className="h-3 w-3" />
                              Cetak / PDF
                            </button>
                          )}
                          {l.fileUrl && isHttpUrl(l.fileUrl) && (
                            <a
                              href={l.fileUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50/80 px-2.5 py-1 text-xs font-medium text-amber-700 hover:bg-amber-100"
                            >
                              <ExternalLink className="h-3 w-3" />
                              Link
                            </a>
                          )}
                          {canEdit && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEdit(l)}
                                className="inline-flex items-center gap-1 rounded-lg border border-[#dce0e6] bg-[#f2f4f7] px-2.5 py-1 text-xs font-medium text-[#262a32] hover:bg-[#e9ecf1] cursor-pointer"
                              >
                                <Pencil className="h-3 w-3" />
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDelete(l)}
                                className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50/80 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100 cursor-pointer"
                              >
                                <Trash2 className="h-3 w-3" />
                                Hapus
                              </button>
                            </>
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

// =========================================================================
// 2. AGENDA, RAPAT, JADWAL KAJIAN & KEGIATAN (Management + Sekretaris)
// =========================================================================
function resolveAgendaKind(a: AgendaRecord): AgendaKind {
  if (a.kind === 'Jadwal Kajian' || a.kind === 'Agenda Kegiatan' || a.kind === 'Rapat') {
    return a.kind;
  }
  if (/^KJN-/i.test(a.id)) return 'Jadwal Kajian';
  if (/^KGT-/i.test(a.id)) return 'Agenda Kegiatan';
  return 'Rapat';
}

export function AgendasView({
  data,
  accessToken,
  spreadsheetId,
  appsScriptOutdated = false,
  onOpenUsers,
  onRefresh,
  onPatchData,
  onConfirm,
}: AgendasViewProps) {
  const canEdit = ROLE_PERMISSIONS.canManageAgendas(data.user);

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<AgendaRecord | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [kindFilter, setKindFilter] = useState<'Semua' | AgendaKind>('Semua');
  const [statusFilter, setStatusFilter] = useState<'Semua' | AgendaStatus>('Semua');
  const [search, setSearch] = useState('');

  const [kind, setKind] = useState<AgendaKind>('Jadwal Kajian');
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(todayYmd());
  const [timePlace, setTimePlace] = useState('19:30 WIB · Discord / Masjid RMC');
  const [speaker, setSpeaker] = useState('');
  const [participants, setParticipants] = useState('');
  const [topic, setTopic] = useState('');
  const [status, setStatus] = useState<AgendaStatus>('Terjadwal');
  const [minutes, setMinutes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [copiedCodeGs, setCopiedCodeGs] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const agendas = data.agendas ?? [];

  const counts = useMemo(() => {
    let rapat = 0;
    let kajian = 0;
    let kegiatan = 0;
    for (const a of agendas) {
      const k = resolveAgendaKind(a);
      if (k === 'Jadwal Kajian') kajian++;
      else if (k === 'Agenda Kegiatan') kegiatan++;
      else rapat++;
    }
    return {total: agendas.length, rapat, kajian, kegiatan};
  }, [agendas]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return agendas.filter((a) => {
      const k = resolveAgendaKind(a);
      if (kindFilter !== 'Semua' && k !== kindFilter) return false;
      if (statusFilter !== 'Semua' && a.status !== statusFilter) return false;
      if (!q) return true;
      return (
        a.id.toLowerCase().includes(q) ||
        a.title.toLowerCase().includes(q) ||
        a.timePlace.toLowerCase().includes(q) ||
        a.participants.toLowerCase().includes(q) ||
        (a.speaker ?? '').toLowerCase().includes(q) ||
        (a.topic ?? '').toLowerCase().includes(q) ||
        k.toLowerCase().includes(q)
      );
    });
  }, [agendas, kindFilter, statusFilter, search]);

  async function handleCopyLatestCodeGs() {
    try {
      await navigator.clipboard.writeText(RMC_APPS_SCRIPT_CODE);
      setCopiedCodeGs(true);
      setTimeout(() => setCopiedCodeGs(false), 2500);
    } catch {
      setFeedback({
        type: 'error',
        text: 'Gagal menyalin otomatis. Buka Manajemen Akun -> Lihat Code.gs lalu salin manual.',
      });
    }
  }

  function applyKindDefaults(nextKind: AgendaKind) {
    setKind(nextKind);
    if (!editing) {
      if (nextKind === 'Jadwal Kajian') {
        setTimePlace('19:30 WIB · Discord / Voice Kajian RMC');
        setParticipants('Seluruh Member RMC & Umum');
      } else if (nextKind === 'Agenda Kegiatan') {
        setTimePlace('16:00 WIB · Server Roblox / Offline');
        setParticipants('Anggota RMC & Komunitas');
      } else {
        setTimePlace('19:30 WIB · Discord / Online');
        setParticipants('Pengurus Inti & Ketua Divisi');
      }
    }
  }

  function openNew(defaultKind: AgendaKind = 'Jadwal Kajian') {
    setFeedback(null);
    setEditing(null);
    setKind(defaultKind);
    setTitle('');
    setDate(todayYmd());
    setTimePlace(
      defaultKind === 'Jadwal Kajian'
        ? '19:30 WIB · Discord / Voice Kajian RMC'
        : defaultKind === 'Agenda Kegiatan'
          ? '16:00 WIB · Server Roblox / Offline'
          : '19:30 WIB · Discord / Online'
    );
    setSpeaker('');
    setParticipants(
      defaultKind === 'Jadwal Kajian'
        ? 'Seluruh Member RMC & Umum'
        : defaultKind === 'Agenda Kegiatan'
          ? 'Anggota RMC & Komunitas'
          : ''
    );
    setTopic('');
    setStatus('Terjadwal');
    setMinutes('');
    setShowForm(true);
  }

  function openEdit(a: AgendaRecord) {
    setFeedback(null);
    setEditing(a);
    setKind(resolveAgendaKind(a));
    setTitle(a.title);
    setDate(a.date || todayYmd());
    setTimePlace(a.timePlace);
    setSpeaker(a.speaker ?? '');
    setParticipants(a.participants);
    setTopic(a.topic ?? '');
    setStatus(a.status);
    setMinutes(a.minutes);
    setShowForm(true);
  }

  function handleSave(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    if (
      appsScriptOutdated &&
      isAppsScriptSessionToken(accessToken) &&
      (kind !== 'Rapat' || Boolean(speaker.trim()) || Boolean(topic.trim()))
    ) {
      setFeedback({
        type: 'error',
        text: 'Code.gs di Google Sheet Anda masih versi lama sehingga kolom Jenis (Jadwal Kajian/Agenda Kegiatan), Pemateri/PIC, dan Tema belum ikut tersimpan. Klik "Salin Code.gs Terbaru" di banner kuning di atas, tempel ke Apps Script Google Sheet, lalu pilih Deploy -> Kelola deployment -> Edit -> Versi baru.',
      });
      return;
    }

    onConfirm({
      title: editing
        ? `Perbarui ${kind} · ${editing.id}`
        : `Simpan ${kind}`,
      description: `${kind} "${title.trim()}" (${formatDateIndo(date)}) akan disimpan ke Google Sheets. Lanjutkan?`,
      confirmLabel: 'Simpan Jadwal',
      onConfirm: async () => {
        setSubmitting(true);
        try {
          const saved = await saveSqsAgenda(spreadsheetId, accessToken, data.user, {
            id: editing?.id,
            kind,
            title,
            date,
            timePlace,
            speaker,
            participants,
            topic,
            status,
            minutes,
          });
          onPatchData?.((prev) => {
            const curr = prev.agendas ?? [];
            const exists = curr.some((item) => item.id === saved.id);
            return {
              ...prev,
              agendas: exists
                ? curr.map((item) => (item.id === saved.id ? saved : item))
                : [saved, ...curr],
            };
          });
          await onRefresh();
          setShowForm(false);
          setFeedback({
            type: 'success',
            text: `${kind} "${title}" berhasil disimpan.`,
          });
        } catch (err) {
          setFeedback({
            type: 'error',
            text:
              err instanceof Error ? err.message : 'Gagal menyimpan agenda.',
          });
        } finally {
          setSubmitting(false);
        }
      },
    });
  }

  function handleDelete(a: AgendaRecord) {
    const aKind = resolveAgendaKind(a);
    onConfirm({
      title: `Hapus ${aKind} ${a.id}?`,
      description: `${aKind} "${a.title}" beserta catatan/notulennya akan dihapus permanen dari Google Sheets.`,
      confirmLabel: 'Hapus',
      variant: 'danger',
      onConfirm: async () => {
        try {
          await deleteSqsAgenda(spreadsheetId, accessToken, data.user, a.id);
          onPatchData?.((prev) => ({
            ...prev,
            agendas: (prev.agendas ?? []).filter((item) => item.id !== a.id),
          }));
          await onRefresh();
          setFeedback({
            type: 'success',
            text: `${aKind} "${a.title}" berhasil dihapus.`,
          });
        } catch (err) {
          setFeedback({
            type: 'error',
            text:
              err instanceof Error ? err.message : 'Gagal menghapus agenda.',
          });
        }
      },
    });
  }

  const speakerLabel =
    kind === 'Jadwal Kajian'
      ? 'Pemateri / Ustadz'
      : kind === 'Agenda Kegiatan'
        ? 'PIC / Koordinator Kegiatan'
        : 'Pimpinan Rapat (Opsional)';

  const speakerPlaceholder =
    kind === 'Jadwal Kajian'
      ? 'Contoh: Ustadz Ahmad / Pemateri RMC'
      : kind === 'Agenda Kegiatan'
        ? 'Contoh: Divisi Program & Community'
        : 'Contoh: Ketua / Sekretaris RMC';

  const minutesLabel =
    kind === 'Jadwal Kajian'
      ? 'Ringkasan Materi Kajian & Poin Faedah'
      : kind === 'Agenda Kegiatan'
        ? 'Susunan Acara & Catatan Pelaksanaan Kegiatan'
        : 'Notulen Rapat & Poin Keputusan';

  return (
    <div className="space-y-6">
      {appsScriptOutdated && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-5 py-3.5 text-xs text-amber-900 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="leading-relaxed">
            <strong className="text-amber-700">
              Code.gs di Google Sheet perlu diperbarui:
            </strong>{' '}
            Versi Apps Script aktif belum mendukung kolom lengkap Jadwal Kajian &amp; Agenda Kegiatan (Jenis, Pemateri/PIC, Tema). Salin Code.gs terbaru lalu di Apps Script pilih{' '}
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
          className={`rounded-xl border px-5 py-3.5 text-sm ${
            feedback.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-[#365314]'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-[#111214] font-display">
            Agenda, Rapat &amp; Jadwal Kajian ({agendas.length})
          </h2>
          <p className="text-xs text-[#6b7280] mt-0.5">
            Kelola jadwal kajian keislaman, agenda kegiatan komunitas, jadwal
            rapat pengurus, beserta notulen dan ringkasan materi.
          </p>
        </div>

        {canEdit && (
          <div className="flex flex-wrap items-center gap-2">
            {!showForm && (
              <button
                type="button"
                onClick={() => openNew('Jadwal Kajian')}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#d4e38c] bg-[#f3fcca] hover:bg-[#e7f7a3] px-4 py-2 text-xs font-semibold text-[#3f6212] cursor-pointer whitespace-nowrap"
              >
                <BookOpen className="h-3.5 w-3.5" />
                + Jadwal Kajian
              </button>
            )}
            <button
              type="button"
              onClick={() => (showForm ? setShowForm(false) : openNew('Rapat'))}
              className="inline-flex items-center gap-2 rounded-full bg-[#111214] px-4 py-2 text-xs font-semibold text-white hover:bg-[#24272d] cursor-pointer whitespace-nowrap"
            >
              {showForm ? (
                <>
                  <X className="h-4 w-4" />
                  Tutup Form
                </>
              ) : (
                <>
                  <Plus className="h-4 w-4" />
                  Tambah Agenda / Kegiatan
                </>
              )}
            </button>
          </div>
        )}
      </div>

      {showForm && canEdit && (
        <section className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <h3 className="text-base font-bold text-[#111214] font-display">
              {editing
                ? `Edit ${resolveAgendaKind(editing)} · ${editing.id}`
                : 'Buat Jadwal Kajian / Agenda Rapat & Kegiatan'}
            </h3>

            <div className="flex items-center gap-1 p-1 rounded-full bg-[#f6f7f9] border border-[#e6e8ec]">
              {(['Jadwal Kajian', 'Agenda Kegiatan', 'Rapat'] as const).map(
                (k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => applyKindDefaults(k)}
                    className={`px-3 py-1 text-[11px] font-medium rounded-full cursor-pointer ${
                      kind === k
                        ? 'bg-[#111214] text-white font-semibold'
                        : 'text-[#6b7280] hover:text-[#111214]'
                    }`}
                  >
                    {k}
                  </button>
                )
              )}
            </div>
          </div>

          <form
            onSubmit={handleSave}
            className="grid grid-cols-1 md:grid-cols-12 gap-4"
          >
            <div className="md:col-span-5">
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                {kind === 'Jadwal Kajian'
                  ? 'Judul / Materi Kajian *'
                  : kind === 'Agenda Kegiatan'
                    ? 'Nama Kegiatan / Event *'
                    : 'Judul / Topik Rapat *'}
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={
                  kind === 'Jadwal Kajian'
                    ? 'Contoh: Kajian Rutin Adab Bermedia & Komunitas'
                    : kind === 'Agenda Kegiatan'
                      ? 'Contoh: Gathering & Mabar Edukatif Ramadhan'
                      : 'Contoh: Rapat Koordinasi Pengurus Q2'
                }
                className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                Tanggal *
              </label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
              />
            </div>

            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                Waktu &amp; Lokasi / Link
              </label>
              <input
                type="text"
                value={timePlace}
                onChange={(e) => setTimePlace(e.target.value)}
                placeholder="19:30 WIB · Discord / Masjid"
                className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as AgendaStatus)}
                className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
              >
                <option value="Terjadwal">Terjadwal</option>
                <option value="Berlangsung">Berlangsung</option>
                <option value="Selesai">Selesai</option>
                <option value="Dibatalkan">Dibatalkan</option>
              </select>
            </div>

            <div className="md:col-span-4">
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                {speakerLabel}
              </label>
              <input
                type="text"
                value={speaker}
                onChange={(e) => setSpeaker(e.target.value)}
                placeholder={speakerPlaceholder}
                className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
              />
            </div>

            <div className="md:col-span-4">
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                {kind === 'Rapat'
                  ? 'Peserta Rapat'
                  : 'Sasaran Peserta / Divisi'}
              </label>
              <input
                type="text"
                value={participants}
                onChange={(e) => setParticipants(e.target.value)}
                placeholder={
                  kind === 'Jadwal Kajian'
                    ? 'Seluruh Member RMC & Umum'
                    : kind === 'Agenda Kegiatan'
                      ? 'Anggota RMC / Divisi Program & Community'
                      : 'Management, Sekretaris, Bendahara, seluruh Ketua Divisi'
                }
                className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
              />
            </div>

            <div className="md:col-span-4">
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                {kind === 'Jadwal Kajian'
                  ? 'Tema / Link Live / Poster (Opsional)'
                  : 'Tautan Materi / Poster / Catatan Singkat (Opsional)'}
              </label>
              <input
                type="text"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="https://discord.gg/... atau Tema Singkat"
                className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
              />
            </div>

            <div className="md:col-span-12">
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                {minutesLabel}
              </label>
              <textarea
                rows={4}
                value={minutes}
                onChange={(e) => setMinutes(e.target.value)}
                placeholder={
                  kind === 'Jadwal Kajian'
                    ? 'Catat ringkasan kajian, dalil/pembahasan utama, tanya jawab, atau catatan persiapan...'
                    : kind === 'Agenda Kegiatan'
                      ? 'Catat rundown acara, kebutuhan perlengkapan, dan hasil evaluasi kegiatan...'
                      : 'Catat poin pembahasan, keputusan rapat, dan tindak lanjut...'
                }
                className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
              />
            </div>

            <div className="md:col-span-12 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="rounded-full border border-[#dce0e6] bg-[#f2f4f7] px-4 py-2 text-xs font-medium text-[#262a32] hover:bg-[#e9ecf1] cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-full bg-[#111214] px-5 py-2 text-xs font-semibold text-white hover:bg-[#24272d] disabled:opacity-60 cursor-pointer"
              >
                {submitting ? 'Menyimpan...' : `Simpan ${kind}`}
              </button>
            </div>
          </form>
        </section>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="h-4 w-4 text-[#6b7280] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari judul, pemateri, lokasi..."
              className="pl-10 pr-4 py-2 rounded-full border border-[#dce0e6] bg-[#f6f7f9] text-xs text-[#181a1f] placeholder:text-[#868d9b] w-64 focus:border-[#111214] focus:outline-none"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as 'Semua' | AgendaStatus)
            }
            className="rounded-full border border-[#dce0e6] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] px-3.5 py-2 text-xs text-[#262a32] focus:border-[#111214] focus:outline-none"
          >
            <option value="Semua">Semua Status</option>
            <option value="Terjadwal">Terjadwal</option>
            <option value="Berlangsung">Berlangsung</option>
            <option value="Selesai">Selesai</option>
            <option value="Dibatalkan">Dibatalkan</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] border border-[#e6e8ec] rounded-full">
          {(
            [
              {key: 'Semua', label: `Semua (${counts.total})`},
              {key: 'Jadwal Kajian', label: `Jadwal Kajian (${counts.kajian})`},
              {
                key: 'Agenda Kegiatan',
                label: `Agenda Kegiatan (${counts.kegiatan})`,
              },
              {key: 'Rapat', label: `Rapat (${counts.rapat})`},
            ] as const
          ).map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setKindFilter(item.key)}
              className={`px-3 py-1 text-[11px] font-medium rounded-full cursor-pointer ${
                kindFilter === item.key
                  ? 'bg-[#111214] text-white font-semibold'
                  : 'text-[#6b7280] hover:text-[#111214]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] p-10 text-center text-sm text-[#6b7280]">
          <CalendarClock className="h-6 w-6 text-[#3f6212] mx-auto mb-2" />
          {agendas.length === 0
            ? 'Belum ada jadwal kajian, agenda kegiatan, atau rapat tercatat.'
            : 'Tidak ada jadwal yang sesuai dengan filter saat ini.'}
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((a) => {
            const isOpen = expandedId === a.id;
            const aKind = resolveAgendaKind(a);
            const kindStyle =
              aKind === 'Jadwal Kajian'
                ? 'border-emerald-200 bg-emerald-50 text-[#3f6212]'
                : aKind === 'Agenda Kegiatan'
                  ? 'border-amber-200 bg-amber-50 text-amber-700'
                  : 'border-[#dce0e6] bg-[#f2f4f7] text-[#4a505c]';
            return (
              <article
                key={a.id}
                className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] p-5 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <span
                        className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-semibold ${kindStyle}`}
                      >
                        {aKind}
                      </span>
                      <span className="font-mono font-bold text-[#3f6212]">
                        {a.id}
                      </span>
                      <span className="text-[#6b7280]">
                        · {formatDateIndo(a.date)} · {a.timePlace}
                      </span>
                      <span className="font-semibold text-amber-700">
                        · {a.status}
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-[#111214] font-display mt-1.5">
                      {a.title}
                    </h3>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#6b7280] mt-1">
                      {a.speaker && (
                        <span>
                          {aKind === 'Jadwal Kajian'
                            ? 'Pemateri: '
                            : aKind === 'Agenda Kegiatan'
                              ? 'PIC: '
                              : 'Pimpinan: '}
                          <span className="text-[#262a32] font-medium">
                            {a.speaker}
                          </span>
                        </span>
                      )}
                      {a.participants && (
                        <span>
                          {aKind === 'Rapat' ? 'Peserta: ' : 'Sasaran: '}
                          {a.participants}
                        </span>
                      )}
                      {a.topic &&
                        (isHttpUrl(a.topic) ? (
                          <a
                            href={a.topic}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[#3f6212] hover:underline"
                          >
                            <ExternalLink className="h-3 w-3" />
                            Buka Tautan / Poster
                          </a>
                        ) : (
                          <span>Tema: {a.topic}</span>
                        ))}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setExpandedId(isOpen ? null : a.id)}
                      className="rounded-lg border border-[#dce0e6] bg-[#f2f4f7] px-3 py-1 text-xs font-medium text-[#3f6212] hover:bg-[#e9ecf1] cursor-pointer"
                    >
                      {isOpen
                        ? aKind === 'Jadwal Kajian'
                          ? 'Tutup Materi'
                          : aKind === 'Agenda Kegiatan'
                            ? 'Tutup Detail'
                            : 'Tutup Notulen'
                        : aKind === 'Jadwal Kajian'
                          ? 'Lihat Materi'
                          : aKind === 'Agenda Kegiatan'
                            ? 'Lihat Detail'
                            : 'Lihat Notulen'}
                    </button>
                    {canEdit && (
                      <>
                        <button
                          type="button"
                          onClick={() => openEdit(a)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#dce0e6] bg-[#f2f4f7] px-2.5 py-1 text-xs font-medium text-[#262a32] hover:bg-[#e9ecf1] cursor-pointer"
                        >
                          <Pencil className="h-3 w-3" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(a)}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50/80 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100 cursor-pointer"
                        >
                          <Trash2 className="h-3 w-3" />
                          Hapus
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {isOpen && (
                  <div className="rounded-xl border border-[#e6e8ec] bg-[#f6f7f9] p-4 text-xs text-[#262a32] whitespace-pre-line leading-relaxed">
                    {a.minutes ||
                      (aKind === 'Jadwal Kajian'
                        ? 'Ringkasan materi kajian belum diisi.'
                        : aKind === 'Agenda Kegiatan'
                          ? 'Detail susunan kegiatan belum diisi.'
                          : 'Notulen belum diisi.')}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

// =========================================================================
// 3. ROLE-TAILORED REPORTS (All 4 roles, scoped strictly)
// =========================================================================
export function ReportsView({data}: {data: AppDataPayload}) {
  const role = data.user.role;
  const mgmtSub = getEffectiveManagementSubRole(data.user);
  const roleLabel = getUserRoleDisplayLabel(data.user);
  const isHrd = mgmtSub === 'HRD';
  const isWakilKetua = mgmtSub === 'Wakil Ketua';
  const showFinancialReport =
    role === 'Bendahara' || mgmtSub === 'Management 3' || mgmtSub === 'Ketua';
  const divId = data.user.divisionId || '';
  const divName = data.user.divisionName || getDivisionNameById(divId);

  const reportTitle =
    role === 'Management'
      ? isHrd
        ? 'Laporan Organisasi · SDM, Presensi & Agenda'
        : isWakilKetua
          ? 'Laporan Organisasi · Operasional, Program & Divisi'
          : 'Laporan Konsolidasi Organisasi RMC'
      : role === 'Sekretaris'
        ? 'Laporan Administrasi & Kesekretariatan'
        : role === 'Bendahara'
          ? 'Laporan Keuangan & Realisasi Anggaran'
          : `Laporan Kegiatan Divisi · ${divName}`;

  const programs = data.programs ?? [];
  const tasks = data.tasks ?? [];
  const budgets = data.divisionBudgets ?? [];
  const letters = data.letters ?? [];
  const agendas = data.agendas ?? [];
  const pengurus = data.pengurus ?? [];
  const attendance = data.attendance ?? [];
  const avgProgress =
    programs.length > 0
      ? Math.round(
          programs.reduce((s, p) => s + p.progress, 0) / programs.length
        )
      : 0;
  const completedTasks = tasks.filter((t) => t.status === 'Selesai').length;
  const activePengurusCount = pengurus.filter((p) => p.status === 'Aktif').length;
  const hadirCount = attendance.filter((a) => a.status === 'Hadir').length;

  function handleExportCsv() {
    if (isHrd) {
      downloadCsv(
        `laporan-sdm-rmc-${todayYmd()}.csv`,
        ['ID', 'Nama', 'Divisi', 'Jabatan', 'Periode', 'Status'],
        pengurus.map((p) => [
          p.id,
          p.name,
          p.divisionId,
          p.position,
          p.period,
          p.status,
        ])
      );
      return;
    }
    if (isWakilKetua) {
      downloadCsv(
        `laporan-operasional-rmc-${todayYmd()}.csv`,
        ['ID Program', 'Divisi', 'Nama Program', 'PIC', 'Status', 'Progres %'],
        programs.map((p) => [
          p.id,
          p.divisionId,
          p.name,
          p.pic,
          p.status,
          p.progress,
        ])
      );
      return;
    }
    if (role === 'Sekretaris') {
      downloadCsv(
        `laporan-administrasi-rmc-${todayYmd()}.csv`,
        ['No Dokumen', 'Jenis', 'Perihal', 'Mitra', 'Tanggal', 'Status'],
        letters.map((l) => [
          l.no,
          l.kind,
          l.subject,
          l.recipient,
          l.date,
          l.status,
        ])
      );
      return;
    }
    if (role === 'Ketua Divisi') {
      downloadCsv(
        `laporan-kegiatan-${divId || 'divisi'}-${todayYmd()}.csv`,
        ['ID Program', 'Nama Program', 'PIC', 'Status', 'Progres %', 'Anggaran'],
        programs.map((p) => [
          p.id,
          p.name,
          p.pic,
          p.status,
          p.progress,
          p.budget,
        ])
      );
      return;
    }
    downloadCsv(
      `laporan-keuangan-rmc-${todayYmd()}.csv`,
      ['ID', 'Tanggal', 'Jenis', 'Kategori', 'Keterangan', 'Divisi', 'Nominal'],
      data.transactions.map((t) => [
        t.id,
        t.date,
        t.type,
        t.category,
        t.description,
        t.divisionId || 'Umum',
        t.amount,
      ])
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-[#111214] font-display">
            {reportTitle}
          </h2>
          <p className="text-xs text-[#6b7280] mt-0.5">
            Ringkasan laporan resmi sesuai kewenangan akun {data.user.name} (
            {roleLabel}).
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#dce0e6] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] hover:border-[#111214] px-4 py-2 text-xs font-semibold text-[#3f6212] cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            Unduh CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#111214] hover:bg-[#24272d] px-4 py-2 text-xs font-semibold text-white cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5" />
            Cetak Laporan
          </button>
        </div>
      </div>

      {/* Role-specific summary strip */}
      {isHrd && (
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
          <div className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] p-5">
            <div className="text-xs text-[#6b7280]">Pengurus Aktif</div>
            <div className="mt-1 text-xl font-bold font-mono text-[#111214]">
              {activePengurusCount} / {pengurus.length}
            </div>
          </div>
          <div className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] p-5">
            <div className="text-xs text-[#6b7280]">Catatan Hadir Presensi</div>
            <div className="mt-1 text-xl font-bold font-mono text-[#3f6212]">
              {hadirCount} / {attendance.length}
            </div>
          </div>
          <div className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] p-5">
            <div className="text-xs text-[#6b7280]">Task Selesai</div>
            <div className="mt-1 text-xl font-bold font-mono text-[#111214]">
              {completedTasks} / {tasks.length}
            </div>
          </div>
          <div className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] p-5">
            <div className="text-xs text-[#6b7280]">Agenda &amp; Dokumen SDM</div>
            <div className="mt-1 text-xl font-bold font-mono text-amber-700">
              {agendas.length} / {letters.length}
            </div>
          </div>
        </div>
      )}

      {isWakilKetua && (
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
          <div className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] p-5">
            <div className="text-xs text-[#6b7280]">Total Program Kerja</div>
            <div className="mt-1 text-xl font-bold font-mono text-[#111214]">
              {programs.length}
            </div>
          </div>
          <div className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] p-5">
            <div className="text-xs text-[#6b7280]">Rata-rata Progres</div>
            <div className="mt-1 text-xl font-bold font-mono text-[#3f6212]">
              {avgProgress}%
            </div>
          </div>
          <div className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] p-5">
            <div className="text-xs text-[#6b7280]">Task Selesai</div>
            <div className="mt-1 text-xl font-bold font-mono text-[#111214]">
              {completedTasks} / {tasks.length}
            </div>
          </div>
          <div className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] p-5">
            <div className="text-xs text-[#6b7280]">Pengajuan Dana</div>
            <div className="mt-1 text-xl font-bold font-mono text-amber-700">
              {(data.fundRequests ?? []).length}
            </div>
          </div>
        </div>
      )}

      {role === 'Sekretaris' && (
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
          <div className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] p-5">
            <div className="text-xs text-[#6b7280]">Total Klien / Mitra</div>
            <div className="mt-1 text-xl font-bold font-mono text-[#111214]">
              {data.mitra.length}
            </div>
          </div>
          <div className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] p-5">
            <div className="text-xs text-[#6b7280]">Quotation &amp; Invoice</div>
            <div className="mt-1 text-xl font-bold font-mono text-[#3f6212]">
              {data.quotations.length} / {data.invoices.length}
            </div>
          </div>
          <div className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] p-5">
            <div className="text-xs text-[#6b7280]">Surat &amp; MoU</div>
            <div className="mt-1 text-xl font-bold font-mono text-[#111214]">
              {letters.length}
            </div>
          </div>
          <div className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] p-5">
            <div className="text-xs text-[#6b7280]">Agenda &amp; Pengurus</div>
            <div className="mt-1 text-xl font-bold font-mono text-amber-700">
              {agendas.length} / {pengurus.length}
            </div>
          </div>
        </div>
      )}

      {showFinancialReport && (
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
          <div className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] p-5">
            <div className="text-xs text-[#6b7280]">Pemasukan Kas</div>
            <div className="mt-1 text-lg font-bold font-mono text-[#3f6212]">
              {formatRupiah(data.stats.income)}
            </div>
          </div>
          <div className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] p-5">
            <div className="text-xs text-[#6b7280]">Pengeluaran Kas</div>
            <div className="mt-1 text-lg font-bold font-mono text-rose-700">
              {formatRupiah(data.stats.expense)}
            </div>
          </div>
          <div className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] p-5">
            <div className="text-xs text-[#6b7280]">Saldo Bersih</div>
            <div className="mt-1 text-lg font-bold font-mono text-[#111214]">
              {formatRupiah(data.stats.balance)}
            </div>
          </div>
          <div className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] p-5">
            <div className="text-xs text-[#6b7280]">Piutang Invoice</div>
            <div className="mt-1 text-lg font-bold font-mono text-amber-700">
              {formatRupiah(data.stats.outstandingDue)}
            </div>
          </div>
        </div>
      )}

      {role === 'Ketua Divisi' && (
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
          <div className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] p-5">
            <div className="text-xs text-[#6b7280]">Program Divisi</div>
            <div className="mt-1 text-xl font-bold font-mono text-[#111214]">
              {programs.length}
            </div>
          </div>
          <div className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] p-5">
            <div className="text-xs text-[#6b7280]">Rata-rata Progres</div>
            <div className="mt-1 text-xl font-bold font-mono text-[#3f6212]">
              {avgProgress}%
            </div>
          </div>
          <div className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] p-5">
            <div className="text-xs text-[#6b7280]">Tugas Selesai</div>
            <div className="mt-1 text-xl font-bold font-mono text-[#111214]">
              {completedTasks} / {tasks.length}
            </div>
          </div>
          <div className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] p-5">
            <div className="text-xs text-[#6b7280]">Pengeluaran Divisi</div>
            <div className="mt-1 text-lg font-bold font-mono text-amber-700">
              {formatRupiah(data.stats.expense)}
            </div>
          </div>
        </div>
      )}

      {/* Breakdown Table */}
      <section className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] overflow-hidden">
        <div className="px-6 py-4 border-b border-[#e6e8ec]">
          <h3 className="text-sm font-semibold text-[#111214]">
            {isHrd
              ? 'Rekap Pengurus RMC'
              : isWakilKetua
                ? 'Rekap Program Kerja Seluruh Divisi'
                : role === 'Sekretaris'
                  ? 'Rekap Dokumen Surat, MoU & Agenda'
                  : role === 'Ketua Divisi'
                    ? `Rekap Program Kerja ${divId}`
                    : 'Realisasi Anggaran per Divisi RMC'}
          </h3>
        </div>
        <div className="overflow-x-auto">
          {isHrd ? (
            <table className="w-full text-left text-xs">
              <thead className="bg-[#f2f4f7] text-[#6b7280] border-b border-[#e6e8ec]">
                <tr>
                  <th className="px-4 py-3 font-medium">Nama</th>
                  <th className="px-4 py-3 font-medium">Divisi</th>
                  <th className="px-4 py-3 font-medium">Jabatan</th>
                  <th className="px-4 py-3 font-medium">Periode</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eff1f5]">
                {pengurus.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3 font-medium text-[#111214]">
                      {p.name}
                    </td>
                    <td className="px-4 py-3 font-mono text-[#3f6212]">
                      {p.divisionId}
                    </td>
                    <td className="px-4 py-3 text-[#4a505c]">{p.position}</td>
                    <td className="px-4 py-3 font-mono text-[#6b7280]">
                      {p.period || '-'}
                    </td>
                    <td className="px-4 py-3 text-[#3f6212]">{p.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : role === 'Sekretaris' ? (
            <table className="w-full text-left text-xs">
              <thead className="bg-[#f2f4f7] text-[#6b7280] border-b border-[#e6e8ec]">
                <tr>
                  <th className="px-4 py-3 font-medium">No. Dokumen</th>
                  <th className="px-4 py-3 font-medium">Jenis</th>
                  <th className="px-4 py-3 font-medium">Perihal</th>
                  <th className="px-4 py-3 font-medium">Mitra / Tujuan</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eff1f5]">
                {letters.map((l) => (
                  <tr key={l.no}>
                    <td className="px-4 py-3 font-mono text-[#3f6212]">
                      {l.no}
                    </td>
                    <td className="px-4 py-3 text-[#4a505c]">{l.kind}</td>
                    <td className="px-4 py-3 text-[#111214] font-medium">
                      {l.subject}
                    </td>
                    <td className="px-4 py-3 text-[#4a505c]">{l.recipient}</td>
                    <td className="px-4 py-3 text-[#3f6212]">{l.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : role === 'Ketua Divisi' || isWakilKetua ? (
            <table className="w-full text-left text-xs">
              <thead className="bg-[#f2f4f7] text-[#6b7280] border-b border-[#e6e8ec]">
                <tr>
                  <th className="px-4 py-3 font-medium">ID</th>
                  <th className="px-4 py-3 font-medium">Program</th>
                  <th className="px-4 py-3 font-medium">PIC</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium text-right">Progres</th>
                  <th className="px-4 py-3 font-medium text-right">Anggaran</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eff1f5]">
                {programs.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3 font-mono text-[#3f6212]">
                      {p.id}
                    </td>
                    <td className="px-4 py-3 text-[#111214] font-medium">
                      {p.name}
                    </td>
                    <td className="px-4 py-3 text-[#4a505c]">{p.pic}</td>
                    <td className="px-4 py-3 text-amber-700">{p.status}</td>
                    <td className="px-4 py-3 text-right font-mono text-[#3f6212]">
                      {p.progress}%
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-[#111214]">
                      {formatRupiah(p.budget)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="bg-[#f2f4f7] text-[#6b7280] border-b border-[#e6e8ec]">
                <tr>
                  <th className="px-4 py-3 font-medium">Divisi</th>
                  <th className="px-4 py-3 font-medium">Periode</th>
                  <th className="px-4 py-3 font-medium text-right">Pagu</th>
                  <th className="px-4 py-3 font-medium text-right">Terserap</th>
                  <th className="px-4 py-3 font-medium text-right">Sisa</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eff1f5]">
                {budgets.map((b) => (
                  <tr key={b.id}>
                    <td className="px-4 py-3 text-[#111214] font-medium">
                      <span className="font-mono text-[#3f6212] mr-2">
                        {b.divisionId}
                      </span>
                      {getDivisionNameById(b.divisionId)}
                    </td>
                    <td className="px-4 py-3 font-mono text-[#6b7280]">
                      {b.period}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-[#111214]">
                      {formatRupiah(b.allocated)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-amber-700">
                      {formatRupiah(b.spent)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-[#3f6212]">
                      {formatRupiah(b.allocated - b.spent)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
}

// =========================================================================
// 4. AUDIT LOG (Management only)
// =========================================================================
export function AuditLogView({
  data,
  accessToken,
  spreadsheetId,
}: {
  data: AppDataPayload;
  accessToken: string;
  spreadsheetId: string;
}) {
  const [search, setSearch] = useState('');
  const [userFilter, setUserFilter] = useState('Semua');
  const [liveLogs, setLiveLogs] = useState<AuditLogRecord[] | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    setLiveLogs(null);
  }, [data.auditLogs]);

  const logs = liveLogs ?? data.auditLogs ?? [];
  const uniqueUsers = useMemo(
    () => Array.from(new Set(logs.map((l) => l.userId).filter(Boolean))),
    [logs]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((l) => {
      if (userFilter !== 'Semua' && l.userId !== userFilter) return false;
      if (!q) return true;
      return (
        l.userId.toLowerCase().includes(q) ||
        l.action.toLowerCase().includes(q) ||
        l.target.toLowerCase().includes(q) ||
        l.detail.toLowerCase().includes(q)
      );
    });
  }, [logs, search, userFilter]);

  async function handleRefreshLogs() {
    setRefreshing(true);
    try {
      const next = await listSqsAuditLogs(spreadsheetId, accessToken, data.user);
      setLiveLogs(next);
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-[#111214] font-display flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[#3f6212]" />
            Audit Log Aktivitas Organisasi
          </h2>
          <p className="text-xs text-[#6b7280] mt-0.5">
            Rekaman aktivitas login, pengelolaan akun, keuangan, pengajuan dana,
            dan perubahan data penting.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleRefreshLogs()}
          disabled={refreshing}
          className="inline-flex items-center gap-2 rounded-full border border-[#dce0e6] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] hover:border-[#111214] px-4 py-2 text-xs font-semibold text-[#3f6212] cursor-pointer disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          Segarkan Log
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative">
          <Search className="h-4 w-4 text-[#6b7280] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari user, aksi, target, detail..."
            className="pl-10 pr-4 py-2 rounded-full border border-[#dce0e6] bg-[#f6f7f9] text-xs text-[#181a1f] placeholder:text-[#868d9b] w-64 focus:border-[#111214] focus:outline-none"
          />
        </div>

        <select
          value={userFilter}
          onChange={(e) => setUserFilter(e.target.value)}
          className="rounded-full border border-[#dce0e6] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] px-4 py-2 text-xs text-[#262a32] focus:border-[#111214] focus:outline-none"
        >
          <option value="Semua">Semua Pengguna</option>
          {uniqueUsers.map((u) => (
            <option key={u} value={u}>
              {u}
            </option>
          ))}
        </select>
      </div>

      <section className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-[#6b7280]">
            Belum ada catatan aktivitas yang tercatat.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#f2f4f7] text-[#6b7280] border-b border-[#e6e8ec]">
                <tr>
                  <th className="px-4 py-3 font-medium">Waktu</th>
                  <th className="px-4 py-3 font-medium">User ID</th>
                  <th className="px-4 py-3 font-medium">Role / Divisi</th>
                  <th className="px-4 py-3 font-medium">Aksi</th>
                  <th className="px-4 py-3 font-medium">Target</th>
                  <th className="px-4 py-3 font-medium">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eff1f5]">
                {filtered.map((log, idx) => (
                  <tr
                    key={`${log.timestamp}-${log.userId}-${log.action}-${idx}`}
                    className="hover:bg-[#f4f5f8]"
                  >
                    <td className="px-4 py-3 font-mono text-[#6b7280] whitespace-nowrap">
                      {log.timestamp}
                    </td>
                    <td className="px-4 py-3 font-mono font-semibold text-[#111214] whitespace-nowrap">
                      {log.userId}
                    </td>
                    <td className="px-4 py-3 text-[#4a505c] whitespace-nowrap">
                      {log.role}
                      {log.divisionId && log.divisionId !== '-' && (
                        <span className="ml-1.5 font-mono text-[11px] text-[#3f6212]">
                          ({log.divisionId})
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono font-semibold text-[#3f6212] whitespace-nowrap">
                      {log.action}
                    </td>
                    <td className="px-4 py-3 font-mono text-[#262a32] whitespace-nowrap">
                      {log.target}
                    </td>
                    <td className="px-4 py-3 text-[#4a505c]">{log.detail}</td>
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
