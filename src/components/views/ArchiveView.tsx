import {useMemo, useState} from 'react';
import {ExternalLink, FileText, FolderArchive, Search} from 'lucide-react';
import {formatDateIndo, formatRupiah} from '../../lib/format.ts';
import {getDivisionNameById, ROLE_PERMISSIONS} from '../../lib/rbac.ts';
import type {
  AppDataPayload,
  DocumentArchiveEntry,
  FundRequestRecord,
} from '../../types/sqs.ts';

interface ArchiveViewProps {
  data: AppDataPayload;
  onOpenArchiveDoc: (entry: DocumentArchiveEntry) => void;
  onOpenFundRequestLetter?: (req: FundRequestRecord) => void;
}

function isHttpUrl(raw: string): boolean {
  return /^https?:\/\//i.test(raw.trim());
}

export function ArchiveView({
  data,
  onOpenArchiveDoc,
  onOpenFundRequestLetter,
}: ArchiveViewProps) {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'Semua' | 'QUOTATION' | 'INVOICE'>(
    'Semua'
  );

  const isKetuaDivisi = data.user.role === 'Ketua Divisi';
  const isBendahara = data.user.role === 'Bendahara';

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.archive.filter((entry) => {
      if (typeFilter !== 'Semua' && entry.type !== typeFilter) return false;
      if (!q) return true;
      return (
        entry.number.toLowerCase().includes(q) ||
        entry.company.toLowerCase().includes(q) ||
        entry.createdBy.toLowerCase().includes(q)
      );
    });
  }, [data.archive, search, typeFilter]);

  const filteredFundRequests = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data.fundRequests ?? []).filter((r) => {
      if (!ROLE_PERMISSIONS.canDownloadFundRequestLetter(data.user, r.divisionId)) {
        return false;
      }
      if (!q) return true;
      const divName = getDivisionNameById(r.divisionId, data.divisions).toLowerCase();
      return (
        r.id.toLowerCase().includes(q) ||
        r.divisionId.toLowerCase().includes(q) ||
        divName.includes(q) ||
        r.title.toLowerCase().includes(q) ||
        r.requestedBy.toLowerCase().includes(q) ||
        r.status.toLowerCase().includes(q)
      );
    });
  }, [data.fundRequests, data.user, data.divisions, search]);

  if (isKetuaDivisi) {
    const divId = data.user.divisionId || '';
    const divName = data.user.divisionName || getDivisionNameById(divId);
    const q = search.trim().toLowerCase();

    const divLetters = (data.letters ?? []).filter(
      (l) =>
        !q ||
        l.no.toLowerCase().includes(q) ||
        l.subject.toLowerCase().includes(q) ||
        l.recipient.toLowerCase().includes(q)
    );
    const divProofs = data.transactions.filter(
      (t) =>
        Boolean(t.proofUrl) &&
        (!q ||
          t.id.toLowerCase().includes(q) ||
          t.description.toLowerCase().includes(q) ||
          (t.proofUrl ?? '').toLowerCase().includes(q))
    );
    const divPrograms = (data.programs ?? []).filter(
      (p) =>
        !q ||
        p.id.toLowerCase().includes(q) ||
        p.name.toLowerCase().includes(q)
    );
    const divFundRequests = filteredFundRequests;

    return (
      <div className="space-y-6">
        <div className="rounded-2xl border border-emerald-500/25 bg-emerald-950/30 px-5 py-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-white font-display">
              Arsip Divisi · {divId} — {divName}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Kumpulan dokumen surat/MoU divisi, bukti pengeluaran, dan arsip
              program kerja khusus divisi Anda.
            </p>
          </div>
          <div className="relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari arsip divisi..."
              className="pl-10 pr-4 py-2 rounded-full border border-white/15 bg-[#0d1511] text-xs text-slate-100 placeholder:text-slate-500 w-60 focus:border-[#009846] focus:outline-none"
            />
          </div>
        </div>

        {/* Division Budget Request PDF Letters */}
        <section className="rounded-2xl border border-white/10 bg-[#14201a] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between">
            <h3 className="text-xs font-semibold text-white uppercase tracking-wider">
              Arsip Surat Pengajuan Anggaran Divisi ({divFundRequests.length})
            </h3>
          </div>
          {divFundRequests.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              Belum ada surat pengajuan anggaran untuk divisi ini.
            </div>
          ) : (
            <div className="divide-y divide-white/[0.08]">
              {divFundRequests.map((r) => (
                <div
                  key={r.id}
                  className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <div className="font-semibold text-white">{r.title}</div>
                    <div className="text-[11px] text-slate-400 mt-0.5 font-mono">
                      {r.id} · {formatDateIndo(r.requestDate)} ·{' '}
                      {formatRupiah(r.amount)} · {r.status}
                    </div>
                  </div>
                  {onOpenFundRequestLetter && (
                    <button
                      type="button"
                      onClick={() => onOpenFundRequestLetter(r)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-300 hover:bg-[#00823b] hover:border-[#009846] hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      Unduh / Cetak PDF
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Division Expense Proofs */}
        <section className="rounded-2xl border border-white/10 bg-[#14201a] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between">
            <h3 className="text-xs font-semibold text-white uppercase tracking-wider">
              Arsip Bukti Pengeluaran Divisi ({divProofs.length})
            </h3>
          </div>
          {divProofs.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              Belum ada bukti pengeluaran yang diunggah oleh divisi ini.
            </div>
          ) : (
            <div className="divide-y divide-white/[0.08]">
              {divProofs.map((t) => (
                <div
                  key={t.id}
                  className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <div className="font-semibold text-white">
                      {t.description}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5 font-mono">
                      {t.id} · {formatDateIndo(t.date)} · {formatRupiah(t.amount)}
                    </div>
                  </div>
                  {t.proofUrl && isHttpUrl(t.proofUrl) ? (
                    <a
                      href={t.proofUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-emerald-300 hover:bg-[#00823b] hover:text-white"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Buka Lampiran
                    </a>
                  ) : (
                    <span className="font-mono text-[11px] text-slate-300">
                      {t.proofUrl}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Division Letters / MoU */}
        <section className="rounded-2xl border border-white/10 bg-[#14201a] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-white/10">
            <h3 className="text-xs font-semibold text-white uppercase tracking-wider">
              Surat &amp; MoU Terkait Divisi ({divLetters.length})
            </h3>
          </div>
          {divLetters.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              Belum ada surat atau dokumen kerja sama yang ditautkan ke divisi ini.
            </div>
          ) : (
            <div className="divide-y divide-white/[0.08]">
              {divLetters.map((l) => (
                <div
                  key={l.no}
                  className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <div className="font-semibold text-white">
                      {l.subject}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      <span className="font-mono text-emerald-300">{l.no}</span> ·{' '}
                      {l.kind} · {l.recipient} ({formatDateIndo(l.date)})
                    </div>
                  </div>
                  {l.fileUrl && isHttpUrl(l.fileUrl) ? (
                    <a
                      href={l.fileUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-emerald-300 hover:bg-[#00823b] hover:text-white"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Buka Dokumen
                    </a>
                  ) : (
                    <span className="text-[11px] text-slate-400">
                      {l.status}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Division Program Archive */}
        <section className="rounded-2xl border border-white/10 bg-[#14201a] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-white/10">
            <h3 className="text-xs font-semibold text-white uppercase tracking-wider">
              Rekap Program Kerja Divisi ({divPrograms.length})
            </h3>
          </div>
          {divPrograms.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              Belum ada program kerja tercatat untuk divisi ini.
            </div>
          ) : (
            <div className="divide-y divide-white/[0.08]">
              {divPrograms.map((p) => (
                <div
                  key={p.id}
                  className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div className="flex items-center gap-3">
                    <FolderArchive className="h-4 w-4 text-emerald-300 shrink-0" />
                    <div>
                      <div className="font-semibold text-white">{p.name}</div>
                      <div className="text-[11px] text-slate-400">
                        {p.id} · PIC {p.pic} · {p.status} ({p.progress}%)
                      </div>
                    </div>
                  </div>
                  <span className="font-mono text-slate-200">
                    {formatRupiah(p.budget)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {isBendahara && (
        <div className="rounded-2xl border border-white/10 bg-[#14201a] px-5 py-3.5 text-xs text-slate-300">
          <strong className="text-emerald-300">Akses Arsip Keuangan (Bendahara):</strong>{' '}
          Menampilkan arsip dokumen <strong>Invoice / Tagihan</strong> dan{' '}
          <strong>Surat Pengajuan Anggaran Divisi (PDF)</strong> untuk
          verifikasi pembayaran dan pembukuan.
        </div>
      )}

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nomor dokumen atau klien..."
              className="pl-10 pr-4 py-2 rounded-full border border-white/15 bg-[#0d1511] text-xs text-slate-100 placeholder:text-slate-500 w-64 focus:border-[#009846] focus:outline-none"
            />
          </div>

          {!isBendahara && (
            <div className="flex items-center gap-1 p-1 bg-[#14201a] border border-white/10 rounded-full">
              {(['Semua', 'QUOTATION', 'INVOICE'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTypeFilter(t)}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-full transition-colors cursor-pointer whitespace-nowrap ${
                    typeFilter === t
                      ? 'bg-[#00823b] text-white font-semibold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          )}
        </div>

        <span className="text-xs font-mono text-slate-400">
          {filtered.length} arsip PDF tersimpan
        </span>
      </div>

      {/* Table */}
      <section className="rounded-2xl border border-white/10 bg-[#14201a] overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-400">
            Belum ada dokumen PDF yang diarsipkan. Arsip terbentuk otomatis
            saat Quotation atau Invoice Tagihan diterbitkan.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#18271f] text-slate-400 border-b border-white/10">
                <tr>
                  <th className="px-4 py-3 font-medium">Waktu Arsip</th>
                  <th className="px-4 py-3 font-medium">Jenis</th>
                  <th className="px-4 py-3 font-medium">Nomor Dokumen</th>
                  <th className="px-4 py-3 font-medium">Versi</th>
                  <th className="px-4 py-3 font-medium">Nama Klien</th>
                  <th className="px-4 py-3 font-medium text-right">Nilai</th>
                  <th className="px-4 py-3 font-medium">Dibuat Oleh</th>
                  <th className="px-4 py-3 font-medium text-right">Dokumen</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.08]">
                {filtered.map((entry) => (
                  <tr key={entry.id} className="hover:bg-white/[0.03]">
                    <td className="px-4 py-3 font-mono text-slate-400 whitespace-nowrap">
                      {entry.date}
                    </td>
                    <td className="px-4 py-3 font-semibold text-emerald-300">
                      {entry.type}
                    </td>
                    <td className="px-4 py-3 font-mono text-white whitespace-nowrap">
                      {entry.number}
                    </td>
                    <td className="px-4 py-3 text-slate-300">
                      {entry.versionLabel}
                    </td>
                    <td className="px-4 py-3 font-medium text-white">
                      {entry.company}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-slate-100 whitespace-nowrap">
                      {formatRupiah(entry.snapshot.total)}
                    </td>
                    <td className="px-4 py-3 text-slate-400">
                      {entry.createdBy}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => onOpenArchiveDoc(entry)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-xs font-medium text-emerald-300 hover:bg-[#00823b] hover:border-[#009846] hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <FileText className="h-3.5 w-3.5" />
                        Buka / Cetak PDF
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Budget Request PDF Letters Archive (Management, Sekretaris, Bendahara) */}
      <section className="rounded-2xl border border-white/10 bg-[#14201a] overflow-hidden">
        <div className="px-6 py-4 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-white">
              Arsip Surat Pengajuan Anggaran Divisi ({filteredFundRequests.length})
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Setiap pengajuan anggaran dari seluruh divisi otomatis memiliki
              surat resmi berformat PDF yang dapat diunduh kapan saja.
            </p>
          </div>
        </div>
        {filteredFundRequests.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400">
            Belum ada surat pengajuan anggaran divisi yang tercatat.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#18271f] text-slate-400 border-b border-white/10">
                <tr>
                  <th className="px-4 py-3 font-medium">ID</th>
                  <th className="px-4 py-3 font-medium">Tanggal</th>
                  <th className="px-4 py-3 font-medium">Divisi</th>
                  <th className="px-4 py-3 font-medium">Kebutuhan Anggaran</th>
                  <th className="px-4 py-3 font-medium text-right">Nominal</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium text-right">Surat PDF</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.08]">
                {filteredFundRequests.map((r) => (
                  <tr key={r.id} className="hover:bg-white/[0.03]">
                    <td className="px-4 py-3 font-mono text-emerald-300 whitespace-nowrap">
                      {r.id}
                    </td>
                    <td className="px-4 py-3 text-slate-400 whitespace-nowrap">
                      {formatDateIndo(r.requestDate)}
                    </td>
                    <td className="px-4 py-3 text-slate-200 whitespace-nowrap">
                      <span className="font-mono text-emerald-300">{r.divisionId}</span>{' '}
                      <span className="text-slate-400">
                        · {getDivisionNameById(r.divisionId, data.divisions)}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-medium text-white">
                      {r.title}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-slate-100 whitespace-nowrap">
                      {formatRupiah(r.amount)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`font-semibold ${
                          r.status === 'Dicairkan' || r.status === 'Disetujui'
                            ? 'text-emerald-300'
                            : r.status === 'Ditolak'
                              ? 'text-rose-300'
                              : 'text-amber-300'
                        }`}
                      >
                        {r.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {onOpenFundRequestLetter && (
                        <button
                          type="button"
                          onClick={() => onOpenFundRequestLetter(r)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-300 hover:bg-[#00823b] hover:border-[#009846] hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <FileText className="h-3.5 w-3.5" />
                          Unduh / Cetak PDF
                        </button>
                      )}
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
