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
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/80 px-5 py-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-[#111214] font-display">
              Arsip Divisi · {divId} — {divName}
            </h2>
            <p className="text-xs text-[#6b7280] mt-0.5">
              Kumpulan dokumen surat/MoU divisi, bukti pengeluaran, dan arsip
              program kerja khusus divisi Anda.
            </p>
          </div>
          <div className="relative">
            <Search className="h-4 w-4 text-[#6b7280] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari arsip divisi..."
              className="pl-10 pr-4 py-2 rounded-full border border-[#dce0e6] bg-[#f6f7f9] text-xs text-[#181a1f] placeholder:text-[#868d9b] w-60 focus:border-[#111214] focus:outline-none"
            />
          </div>
        </div>

        {/* Division Budget Request PDF Letters */}
        <section className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#e6e8ec] flex items-center justify-between">
            <h3 className="text-xs font-semibold text-[#111214] uppercase tracking-wider">
              Arsip Surat Pengajuan Anggaran Divisi ({divFundRequests.length})
            </h3>
          </div>
          {divFundRequests.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#6b7280]">
              Belum ada surat pengajuan anggaran untuk divisi ini.
            </div>
          ) : (
            <div className="divide-y divide-[#eff1f5]">
              {divFundRequests.map((r) => (
                <div
                  key={r.id}
                  className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <div className="font-semibold text-[#111214]">{r.title}</div>
                    <div className="text-[11px] text-[#6b7280] mt-0.5 font-mono">
                      {r.id} · {formatDateIndo(r.requestDate)} ·{' '}
                      {formatRupiah(r.amount)} · {r.status}
                    </div>
                  </div>
                  {onOpenFundRequestLetter && (
                    <button
                      type="button"
                      onClick={() => onOpenFundRequestLetter(r)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50/80 px-3 py-1.5 text-xs font-medium text-[#3f6212] hover:bg-[#111214] hover:border-[#111214] hover:text-[#111214] transition-colors cursor-pointer whitespace-nowrap"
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
        <section className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#e6e8ec] flex items-center justify-between">
            <h3 className="text-xs font-semibold text-[#111214] uppercase tracking-wider">
              Arsip Bukti Pengeluaran Divisi ({divProofs.length})
            </h3>
          </div>
          {divProofs.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#6b7280]">
              Belum ada bukti pengeluaran yang diunggah oleh divisi ini.
            </div>
          ) : (
            <div className="divide-y divide-[#eff1f5]">
              {divProofs.map((t) => (
                <div
                  key={t.id}
                  className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <div className="font-semibold text-[#111214]">
                      {t.description}
                    </div>
                    <div className="text-[11px] text-[#6b7280] mt-0.5 font-mono">
                      {t.id} · {formatDateIndo(t.date)} · {formatRupiah(t.amount)}
                    </div>
                  </div>
                  {t.proofUrl && isHttpUrl(t.proofUrl) ? (
                    <a
                      href={t.proofUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#dce0e6] bg-[#f2f4f7] px-3 py-1.5 text-xs font-medium text-[#3f6212] hover:bg-[#111214] hover:text-[#111214]"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Buka Lampiran
                    </a>
                  ) : (
                    <span className="font-mono text-[11px] text-[#4a505c]">
                      {t.proofUrl}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Division Letters / MoU */}
        <section className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#e6e8ec]">
            <h3 className="text-xs font-semibold text-[#111214] uppercase tracking-wider">
              Surat &amp; MoU Terkait Divisi ({divLetters.length})
            </h3>
          </div>
          {divLetters.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#6b7280]">
              Belum ada surat atau dokumen kerja sama yang ditautkan ke divisi ini.
            </div>
          ) : (
            <div className="divide-y divide-[#eff1f5]">
              {divLetters.map((l) => (
                <div
                  key={l.no}
                  className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <div className="font-semibold text-[#111214]">
                      {l.subject}
                    </div>
                    <div className="text-[11px] text-[#6b7280] mt-0.5">
                      <span className="font-mono text-[#3f6212]">{l.no}</span> ·{' '}
                      {l.kind} · {l.recipient} ({formatDateIndo(l.date)})
                    </div>
                  </div>
                  {l.fileUrl && isHttpUrl(l.fileUrl) ? (
                    <a
                      href={l.fileUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#dce0e6] bg-[#f2f4f7] px-3 py-1.5 text-xs font-medium text-[#3f6212] hover:bg-[#111214] hover:text-[#111214]"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Buka Dokumen
                    </a>
                  ) : (
                    <span className="text-[11px] text-[#6b7280]">
                      {l.status}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Division Program Archive */}
        <section className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#e6e8ec]">
            <h3 className="text-xs font-semibold text-[#111214] uppercase tracking-wider">
              Rekap Program Kerja Divisi ({divPrograms.length})
            </h3>
          </div>
          {divPrograms.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#6b7280]">
              Belum ada program kerja tercatat untuk divisi ini.
            </div>
          ) : (
            <div className="divide-y divide-[#eff1f5]">
              {divPrograms.map((p) => (
                <div
                  key={p.id}
                  className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div className="flex items-center gap-3">
                    <FolderArchive className="h-4 w-4 text-[#3f6212] shrink-0" />
                    <div>
                      <div className="font-semibold text-[#111214]">{p.name}</div>
                      <div className="text-[11px] text-[#6b7280]">
                        {p.id} · PIC {p.pic} · {p.status} ({p.progress}%)
                      </div>
                    </div>
                  </div>
                  <span className="font-mono text-[#262a32]">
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
        <div className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] px-5 py-3.5 text-xs text-[#4a505c]">
          <strong className="text-[#3f6212]">Akses Arsip Keuangan (Bendahara):</strong>{' '}
          Menampilkan arsip dokumen <strong>Invoice / Tagihan</strong> dan{' '}
          <strong>Surat Pengajuan Anggaran Divisi (PDF)</strong> untuk
          verifikasi pembayaran dan pembukuan.
        </div>
      )}

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="h-4 w-4 text-[#6b7280] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nomor dokumen atau klien..."
              className="pl-10 pr-4 py-2 rounded-full border border-[#dce0e6] bg-[#f6f7f9] text-xs text-[#181a1f] placeholder:text-[#868d9b] w-64 focus:border-[#111214] focus:outline-none"
            />
          </div>

          {!isBendahara && (
            <div className="flex items-center gap-1 p-1 bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] border border-[#e6e8ec] rounded-full">
              {(['Semua', 'QUOTATION', 'INVOICE'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTypeFilter(t)}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-full transition-colors cursor-pointer whitespace-nowrap ${
                    typeFilter === t
                      ? 'bg-[#111214] text-white font-semibold'
                      : 'text-[#6b7280] hover:text-[#111214]'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          )}
        </div>

        <span className="text-xs font-mono text-[#6b7280]">
          {filtered.length} arsip PDF tersimpan
        </span>
      </div>

      {/* Table */}
      <section className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-[#6b7280]">
            Belum ada dokumen PDF yang diarsipkan. Arsip terbentuk otomatis
            saat Quotation atau Invoice Tagihan diterbitkan.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#f2f4f7] text-[#6b7280] border-b border-[#e6e8ec]">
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
              <tbody className="divide-y divide-[#eff1f5]">
                {filtered.map((entry) => (
                  <tr key={entry.id} className="hover:bg-[#f4f5f8]">
                    <td className="px-4 py-3 font-mono text-[#6b7280] whitespace-nowrap">
                      {entry.date}
                    </td>
                    <td className="px-4 py-3 font-semibold text-[#3f6212]">
                      {entry.type}
                    </td>
                    <td className="px-4 py-3 font-mono text-[#111214] whitespace-nowrap">
                      {entry.number}
                    </td>
                    <td className="px-4 py-3 text-[#4a505c]">
                      {entry.versionLabel}
                    </td>
                    <td className="px-4 py-3 font-medium text-[#111214]">
                      {entry.company}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-[#181a1f] whitespace-nowrap">
                      {formatRupiah(entry.snapshot.total)}
                    </td>
                    <td className="px-4 py-3 text-[#6b7280]">
                      {entry.createdBy}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => onOpenArchiveDoc(entry)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#dce0e6] bg-[#f2f4f7] px-2.5 py-1 text-xs font-medium text-[#3f6212] hover:bg-[#111214] hover:border-[#111214] hover:text-[#111214] transition-colors cursor-pointer whitespace-nowrap"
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
      <section className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] overflow-hidden">
        <div className="px-6 py-4 border-b border-[#e6e8ec] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[#111214]">
              Arsip Surat Pengajuan Anggaran Divisi ({filteredFundRequests.length})
            </h3>
            <p className="text-[11px] text-[#6b7280] mt-0.5">
              Setiap pengajuan anggaran dari seluruh divisi otomatis memiliki
              surat resmi berformat PDF yang dapat diunduh kapan saja.
            </p>
          </div>
        </div>
        {filteredFundRequests.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#6b7280]">
            Belum ada surat pengajuan anggaran divisi yang tercatat.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#f2f4f7] text-[#6b7280] border-b border-[#e6e8ec]">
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
              <tbody className="divide-y divide-[#eff1f5]">
                {filteredFundRequests.map((r) => (
                  <tr key={r.id} className="hover:bg-[#f4f5f8]">
                    <td className="px-4 py-3 font-mono text-[#3f6212] whitespace-nowrap">
                      {r.id}
                    </td>
                    <td className="px-4 py-3 text-[#6b7280] whitespace-nowrap">
                      {formatDateIndo(r.requestDate)}
                    </td>
                    <td className="px-4 py-3 text-[#262a32] whitespace-nowrap">
                      <span className="font-mono text-[#3f6212]">{r.divisionId}</span>{' '}
                      <span className="text-[#6b7280]">
                        · {getDivisionNameById(r.divisionId, data.divisions)}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-medium text-[#111214]">
                      {r.title}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-[#181a1f] whitespace-nowrap">
                      {formatRupiah(r.amount)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`font-semibold ${
                          r.status === 'Dicairkan' || r.status === 'Disetujui'
                            ? 'text-[#3f6212]'
                            : r.status === 'Ditolak'
                              ? 'text-rose-700'
                              : 'text-amber-700'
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
                          className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50/80 px-2.5 py-1 text-xs font-medium text-[#3f6212] hover:bg-[#111214] hover:border-[#111214] hover:text-[#111214] transition-colors cursor-pointer whitespace-nowrap"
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
