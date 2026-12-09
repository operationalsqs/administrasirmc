import {useMemo, useState} from 'react';
import {FileText, Search} from 'lucide-react';
import {formatRupiah} from '../../lib/format.ts';
import type {AppDataPayload, DocumentArchiveEntry} from '../../types/sqs.ts';

interface ArchiveViewProps {
  data: AppDataPayload;
  onOpenArchiveDoc: (entry: DocumentArchiveEntry) => void;
}

export function ArchiveView({data, onOpenArchiveDoc}: ArchiveViewProps) {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'Semua' | 'QUOTATION' | 'INVOICE'>(
    'Semua'
  );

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

  return (
    <div className="space-y-6">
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
    </div>
  );
}
