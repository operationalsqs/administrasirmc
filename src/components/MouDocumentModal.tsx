import {Printer, X} from 'lucide-react';
import {formatDateIndo, formatRupiah} from '../lib/format.ts';
import {SQS_COMPANY, type MouRecord} from '../types/sqs.ts';
import {DirectorSignature, SqsLogo} from './BrandMark.tsx';

interface MouDocumentModalProps {
  mou: MouRecord;
  onClose: () => void;
}

const DEFAULT_SCOPE_CLAUSES = [
  'Asesmen kondisi bisnis, organisasi, sumber daya manusia, proses operasional, pemasaran, penjualan, keagenan, dan kesiapan digital PIHAK KEDUA.',
  'Penyusunan atau penyempurnaan arah pengembangan bisnis, struktur organisasi, pembagian fungsi, indikator kinerja, budaya kerja, dan pengembangan kepemimpinan.',
  'Penyusunan, penyelarasan, atau pendampingan penerapan prosedur operasional sesuai ruang lingkup paket yang dipilih.',
  'Pendampingan pemasaran, penjualan, jaringan mitra/agen, komunikasi, public speaking, dan peningkatan kemampuan tim sesuai paket.',
  'Pendampingan kesiapan digital, pemetaan kebutuhan teknologi, dan penguatan proses kerja digital PIHAK KEDUA.',
  'Pemantauan, evaluasi, dan rekomendasi tindak lanjut berdasarkan Rencana Implementasi.',
  'Rincian layanan yang mengikat adalah rincian pada paket yang dipilih dan ditandatangani/disetujui PARA PIHAK. Layanan di luar paket memerlukan persetujuan tertulis dan dapat dikenakan biaya tambahan.',
];

function formatMouOpeningDate(ymd: string): string {
  const m = String(ymd || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return formatDateIndo(ymd);
  const dt = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (Number.isNaN(dt.getTime())) return formatDateIndo(ymd);
  const weekday = new Intl.DateTimeFormat('id-ID', {weekday: 'long'}).format(
    dt
  );
  const month = new Intl.DateTimeFormat('id-ID', {month: 'long'}).format(dt);
  return `${weekday}, tanggal ${m[3]} bulan ${month} tahun ${m[1]}`;
}

function durationYearsLabel(start: string, end: string): string {
  const ms = start.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const me = end.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!ms || !me) return '2 (dua) tahun';
  const yDiff = Number(me[1]) - Number(ms[1]);
  if (yDiff === 1) return '1 (satu) tahun';
  if (yDiff === 2) return '2 (dua) tahun';
  if (yDiff === 3) return '3 (tiga) tahun';
  if (yDiff > 0) return `${yDiff} tahun`;
  return `periode ${formatDateIndo(start)} s.d. ${formatDateIndo(end)}`;
}

export function MouDocumentModal({mou, onClose}: MouDocumentModalProps) {
  const legalEntity = mou.legalName.trim() || mou.clientName.trim();
  const secondDirector = mou.directorName.trim() || mou.pic.trim() || '-';
  const scopeList =
    mou.scope.length > 0 ? mou.scope : DEFAULT_SCOPE_CLAUSES;
  const domicile = mou.cityDomicile.trim() || 'Jakarta';
  const breakdownList =
    mou.investmentBreakdown.length > 0
      ? mou.investmentBreakdown
      : [
          {
            description: mou.packageName,
            amount: mou.investmentAmount,
          },
        ];
  const totalInvestment =
    mou.investmentAmount > 0
      ? mou.investmentAmount
      : breakdownList.reduce((s, x) => s + x.amount, 0);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-[1px] overflow-y-auto p-4 sm:p-8 flex justify-center items-start"
      role="dialog"
      aria-modal="true"
      aria-label={`Pratinjau MoU ${mou.no}`}
    >
      <div className="w-full max-w-[840px] bg-white rounded-xl border border-slate-200 shadow-2xl overflow-hidden print-only-sheet">
        {/* Action Header (hidden when printing) */}
        <div className="no-print flex flex-wrap items-center justify-between gap-4 px-6 py-4 bg-slate-50 border-b border-slate-200">
          <div>
            <div className="text-sm font-semibold text-slate-900">
              MEMORANDUM OF UNDERSTANDING (MOU) · {mou.no}
            </div>
            <div className="text-xs text-slate-500">
              {legalEntity} · Status: {mou.status}
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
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

        {/* Printable Document Body */}
        <div className="p-8 sm:p-12 text-[#1e293b] text-[12.5px] leading-[1.6] bg-white space-y-5">
          {/* Official Letterhead matching SQS MoU PDF */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-5 pb-4 border-b-[3px] border-[#17324d]">
            <SqsLogo className="h-14 sm:h-16 w-auto max-w-[210px] shrink-0" />
            <div className="min-w-0">
              <div className="text-base font-extrabold text-[#17324d] tracking-tight uppercase">
                {SQS_COMPANY.COMPANY}
              </div>
              <div className="inline-block bg-[#166534] text-white text-[10px] font-bold tracking-wider px-2 py-0.5 rounded-xs mt-0.5 uppercase">
                SAUDAGAR QUANTUM SYSTEM
              </div>
              <div className="text-[11px] text-slate-700 mt-1">
                Ruko Ruby Commercial, Summarecon Bekasi, Blok TC 09, RT.003/RW.005,
                Marga Mulya, Kec. Bekasi Utara, Kota Bks, Jawa Barat 17142
              </div>
              <div className="text-[11px] text-slate-700">
                Telp : +62 831-8631-7788, +62 877-4164-6848 · Email :{' '}
                {SQS_COMPANY.EMAIL}
              </div>
            </div>
          </div>

          {/* Document Title */}
          <div className="text-center space-y-1 pt-1">
            <div className="text-xl font-extrabold text-[#334155] tracking-tight uppercase">
              MEMORANDUM OF UNDERSTANDING
            </div>
            <div className="text-lg font-extrabold text-[#334155] uppercase">
              (MOU KERJA SAMA)
            </div>
            <div className="text-xs font-bold text-slate-800 uppercase pt-1">
              PROGRAM TRANSFORMASI BISNIS TRAVEL UMRAH DAN HAJI
            </div>
            <div className="text-xs italic text-slate-700">
              Nomor: <span className="font-mono not-italic font-semibold">{mou.no}</span>
            </div>
          </div>

          <p className="text-justify">
            Pada hari ini, {formatMouOpeningDate(mou.date)}, bertempat di{' '}
            {domicile}, PARA PIHAK yang bertanda tangan di bawah ini sepakat
            mengadakan kerja sama pendampingan transformasi bisnis travel Umrah
            dan Haji dengan ketentuan sebagai berikut:
          </p>

          {/* Identity Table */}
          <table className="w-full border-collapse text-xs">
            <tbody>
              <tr className="bg-[#17324d] text-white font-bold">
                <td className="border border-slate-700 px-3 py-2 w-40">
                  PIHAK PERTAMA
                </td>
                <td className="border border-slate-700 px-3 py-2">
                  {SQS_COMPANY.COMPANY}
                </td>
              </tr>
              <tr>
                <td className="border border-slate-400 px-3 py-2 font-semibold align-top">
                  Identitas
                </td>
                <td className="border border-slate-400 px-3 py-2 text-justify">
                  Berkedudukan di Ruko Ruby Commercial, Summarecon Bekasi, Blok
                  TC 09, RT.003/RW.005, Marga Mulya, Kecamatan Bekasi Utara,
                  Bekasi, Jawa Barat, dalam hal ini diwakili oleh{' '}
                  <b>{SQS_COMPANY.DIRECTOR}</b> selaku{' '}
                  {SQS_COMPANY.DIRECTOR_TITLE}, bertindak sah untuk dan atas
                  nama perseroan. Pelaksanaan program dilakukan melalui divisi
                  Saudagar Quantum System (SQS).
                </td>
              </tr>
              <tr className="bg-[#17324d] text-white font-bold">
                <td className="border border-slate-700 px-3 py-2">
                  PIHAK KEDUA
                </td>
                <td className="border border-slate-700 px-3 py-2 uppercase">
                  {legalEntity}
                  {mou.clientName &&
                  mou.legalName &&
                  mou.clientName.trim().toLowerCase() !==
                    mou.legalName.trim().toLowerCase()
                    ? ` (${mou.clientName})`
                    : ''}
                </td>
              </tr>
              <tr>
                <td className="border border-slate-400 px-3 py-2 font-semibold align-top">
                  Identitas
                </td>
                <td className="border border-slate-400 px-3 py-2 text-justify">
                  Berkedudukan di {mou.address || '-'},{' '}
                  {mou.licenseNo
                    ? `pemegang izin ${mou.licenseNo}, `
                    : ''}
                  dalam hal ini diwakili oleh <b>{secondDirector}</b> selaku
                  Direktur Utama / Pimpinan, bertindak sah untuk dan atas nama
                  badan usaha.
                </td>
              </tr>
            </tbody>
          </table>

          <p className="text-justify">
            PIHAK PERTAMA dan PIHAK KEDUA selanjutnya secara bersama-sama disebut
            PARA PIHAK. PIHAK PERTAMA berfokus pada pendampingan strategis
            transformasi bisnis, sedangkan PIHAK KEDUA menjalankan usaha
            penyelenggaraan perjalanan ibadah berdasarkan izin yang dimilikinya.
          </p>

          {/* PASAL 1 */}
          <section className="space-y-1.5">
            <div className="text-center font-bold text-[#17324d]">
              PASAL 1
              <br />
              DEFINISI
            </div>
            <ol className="list-decimal pl-5 space-y-1 text-justify">
              <li>
                SQS adalah Saudagar Quantum System, divisi pengembangan bisnis
                pada PT Saudagar Sukses Travelindo yang menjalankan fungsi
                sebagai strategic transformation partner bagi perusahaan travel
                Umrah dan Haji.
              </li>
              <li>
                Program adalah paket layanan transformasi bisnis yang dipilih
                PIHAK KEDUA sebagaimana dicantumkan dalam Lampiran Paket
                dan/atau Formulir Pemilihan Paket.
              </li>
              <li>
                Rencana Implementasi adalah dokumen kerja yang memuat kegiatan,
                keluaran, penanggung jawab, jadwal, indikator, kebutuhan data,
                dan ketentuan teknis pelaksanaan yang disepakati PARA PIHAK.
              </li>
              <li>
                Informasi Rahasia adalah setiap informasi bisnis, operasional,
                keuangan, teknis, data pengguna/jamaah, strategi, dokumen, atau
                informasi lain yang dinyatakan rahasia atau secara wajar harus
                dipahami sebagai informasi rahasia.
              </li>
              <li>
                Hari Kerja adalah hari selain Sabtu, Minggu, dan hari libur
                nasional di Indonesia.
              </li>
            </ol>
          </section>

          {/* PASAL 2 */}
          <section className="space-y-1.5">
            <div className="text-center font-bold text-[#17324d]">
              PASAL 2
              <br />
              MAKSUD DAN TUJUAN
            </div>
            <ol className="list-decimal pl-5 space-y-1 text-justify">
              <li>
                MOU ini menjadi kerangka kerja sama untuk meningkatkan kesiapan
                organisasi, kualitas pengelolaan, proses bisnis, kemampuan
                pemasaran, pengembangan sumber daya manusia, dan penerapan
                teknologi pada usaha PIHAK KEDUA.
              </li>
              <li>
                Program diarahkan untuk membangun proses bisnis yang profesional,
                terukur, dan dapat diterapkan oleh tim PIHAK KEDUA sesuai
                kebutuhan, kapasitas, izin, dan ketentuan peraturan
                perundang-undangan.
              </li>
              <li>
                MOU ini tidak mengalihkan tanggung jawab PIHAK KEDUA sebagai
                penyelenggara perjalanan ibadah kepada PIHAK PERTAMA.
              </li>
            </ol>
          </section>

          {/* PASAL 3 */}
          <section className="space-y-1.5">
            <div className="text-center font-bold text-[#17324d]">
              PASAL 3
              <br />
              RUANG LINGKUP KERJA SAMA
            </div>
            <ol className="list-decimal pl-5 space-y-1 text-justify">
              {scopeList.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ol>
          </section>

          {/* PASAL 4 */}
          <section className="space-y-1.5">
            <div className="text-center font-bold text-[#17324d]">
              PASAL 4
              <br />
              HAK DAN KEWAJIBAN PIHAK PERTAMA
            </div>
            <ol className="list-decimal pl-5 space-y-1 text-justify">
              <li>
                PIHAK PERTAMA berhak memperoleh data dan informasi yang relevan,
                benar, dan memadai untuk melaksanakan asesmen dan pendampingan.
              </li>
              <li>
                PIHAK PERTAMA berhak menetapkan metode pendampingan serta
                menyesuaikan jadwal bersama PIHAK KEDUA berdasarkan kebutuhan
                pelaksanaan.
              </li>
              <li>
                PIHAK PERTAMA wajib menyediakan tenaga pendamping yang kompeten
                sesuai ruang lingkup Program.
              </li>
              <li>
                PIHAK PERTAMA wajib melaksanakan kegiatan sesuai paket terpilih
                dan Rencana Implementasi serta memberikan catatan kemajuan atau
                rekomendasi pada tahap yang disepakati.
              </li>
              <li>
                PIHAK PERTAMA wajib menjaga Informasi Rahasia dan Data Pribadi
                yang diperoleh dalam pelaksanaan Program.
              </li>
              <li>
                PIHAK PERTAMA wajib menjelaskan batas ruang lingkup, asumsi,
                kebutuhan data, dan tanggung jawab pelaksanaan rekomendasi
                kepada PIHAK KEDUA.
              </li>
            </ol>
          </section>

          {/* PASAL 5 */}
          <section className="space-y-1.5">
            <div className="text-center font-bold text-[#17324d]">
              PASAL 5
              <br />
              HAK DAN KEWAJIBAN PIHAK KEDUA
            </div>
            <ol className="list-decimal pl-5 space-y-1 text-justify">
              <li>
                PIHAK KEDUA berhak memperoleh pendampingan sesuai paket
                terpilih, ruang lingkup, dan jadwal yang disepakati.
              </li>
              <li>
                PIHAK KEDUA berhak memperoleh penjelasan mengenai rekomendasi,
                kemajuan, dan kendala pelaksanaan Program.
              </li>
              <li>
                PIHAK KEDUA wajib mempertahankan izin PPIU dan/atau PIHK serta
                memenuhi seluruh kewajiban sebagai penyelenggara perjalanan
                ibadah sesuai peraturan perundang-undangan.
              </li>
              <li>
                PIHAK KEDUA wajib menunjuk penanggung jawab, menyediakan waktu
                tim, dan memberikan data yang benar serta akses kerja yang wajar
                untuk pelaksanaan Program.
              </li>
              <li>
                PIHAK KEDUA bertanggung jawab atas keputusan usaha, operasional
                keberangkatan, hubungan dengan jamaah, pengelolaan dana jamaah,
                vendor, dokumen perjalanan, dan kepatuhan kegiatan usahanya.
              </li>
              <li>
                PIHAK KEDUA wajib menindaklanjuti rekomendasi yang telah
                disetujui dan menyampaikan kendala pelaksanaan secara tepat
                waktu.
              </li>
            </ol>
          </section>

          {/* PASAL 6 */}
          <section className="space-y-1.5">
            <div className="text-center font-bold text-[#17324d]">
              PASAL 6
              <br />
              RENCANA IMPLEMENTASI, TARGET BERSAMA, DAN EVALUASI
            </div>
            <ol className="list-decimal pl-5 space-y-1 text-justify">
              <li>
                PARA PIHAK menyusun Rencana Implementasi awal paling lambat 7
                (tujuh) Hari Kerja setelah tanggal mulai Program, kecuali
                disepakati lain secara tertulis.
              </li>
              <li>
                Rencana Implementasi sekurang-kurangnya memuat tujuan, keluaran,
                penanggung jawab, jadwal, kebutuhan data, metode pelaksanaan,
                dan kriteria penyelesaian.
              </li>
              <li>
                Evaluasi dilaksanakan setiap bulan atau pada waktu lain yang
                disepakati secara tertulis
                {mou.nextEvalDate
                  ? ` (jadwal evaluasi terdekat: ${formatDateIndo(mou.nextEvalDate)})`
                  : ''}
                .
              </li>
              <li>
                Rekomendasi SQS merupakan masukan profesional berdasarkan
                informasi yang tersedia. Keputusan pelaksanaan tetap berada pada
                PIHAK KEDUA, kecuali PARA PIHAK menetapkan kewenangan lain
                secara tertulis.
              </li>
              <li>
                PIHAK PERTAMA dan PIHAK KEDUA sepakat untuk menetapkan target
                bersama yang disusun berdasarkan hasil kesepakatan, kemampuan,
                serta kondisi masing-masing pihak. Kedua belah pihak
                berkomitmen untuk berkolaborasi dan melakukan upaya terbaik
                dalam mencapai target yang telah ditetapkan, dengan mekanisme
                pelaksanaan, evaluasi, dan tindak lanjut yang disepakati
                bersama.
                {mou.sharedTargets.trim() && (
                  <div className="mt-1.5 rounded border border-slate-300 bg-slate-50 px-3 py-2 text-xs not-italic whitespace-pre-line">
                    <b>Target Bersama yang Disepakati:</b>
                    {'\n'}
                    {mou.sharedTargets}
                  </div>
                )}
              </li>
              <li>
                Tanggal mulai Program adalah{' '}
                <b>{formatDateIndo(mou.startDate)}</b> dan masa berlaku kerangka
                kerja sama berakhir pada <b>{formatDateIndo(mou.endDate)}</b>.
              </li>
            </ol>
          </section>

          {/* PASAL 7 */}
          <section className="space-y-1.5">
            <div className="text-center font-bold text-[#17324d]">
              PASAL 7
              <br />
              KETENTUAN KOMERSIAL DAN PEMBAYARAN
            </div>
            <ol className="list-decimal pl-5 space-y-1 text-justify">
              <li>
                Nilai investasi ditentukan berdasarkan paket{' '}
                <b>{mou.packageName}</b> yang dipilih PIHAK KEDUA sebesar{' '}
                <b>{formatRupiah(totalInvestment)}</b> sebagaimana dirinci pada
                Lampiran I. Hanya satu paket utama yang berlaku pada satu waktu,
                kecuali PARA PIHAK menyepakati perubahan secara tertulis.
              </li>
              <li>
                Invoice diterbitkan oleh PIHAK PERTAMA sesuai nilai paket
                terpilih. Pembayaran dilakukan ke rekening resmi yang tercantum
                pada invoice ({SQS_COMPANY.BANK_ACCOUNT} {SQS_COMPANY.BANK_NAME}{' '}
                a.n. {SQS_COMPANY.BANK_HOLDER}).
              </li>
              <li>
                Tahapan pembayaran yang disepakati PARA PIHAK adalah sebagai
                berikut:
                {mou.paymentStages.length > 0 ? (
                  <ul className="list-disc pl-5 mt-1 space-y-0.5">
                    {mou.paymentStages.map((st, idx) => (
                      <li key={idx}>
                        <b>{st.label}</b>: {formatRupiah(st.amount)}
                        {st.dueInfo ? ` — ${st.dueInfo}` : ''}
                      </li>
                    ))}
                  </ul>
                ) : (
                  ' mengikuti invoice dan kesepakatan tertulis PARA PIHAK.'
                )}
              </li>
              <li>
                Kewajiban pajak mengikuti ketentuan peraturan perundang-undangan.
                Perlakuan pajak dan biaya lain yang belum termasuk dalam nilai
                paket harus dinyatakan secara jelas pada invoice atau dokumen
                komersial yang disetujui PARA PIHAK.
              </li>
              <li>
                Kegiatan, layanan, atau biaya di luar ruang lingkup paket hanya
                dapat dilaksanakan setelah memperoleh persetujuan tertulis PARA
                PIHAK, termasuk persetujuan atas biaya tambahannya.
              </li>
              <li>
                Pembayaran yang telah jatuh tempo tetap wajib diselesaikan.
                Apabila terjadi keterlambatan pembayaran, PARA PIHAK terlebih
                dahulu melakukan pemberitahuan dan penyelesaian secara
                musyawarah; penjadwalan ulang atau penangguhan layanan hanya
                dilakukan berdasarkan pemberitahuan tertulis dan kesepakatan
                PARA PIHAK.
              </li>
            </ol>
          </section>

          {/* PASAL 8 - 14 Standard Clauses */}
          <section className="space-y-1.5">
            <div className="text-center font-bold text-[#17324d]">
              PASAL 8
              <br />
              KERAHASIAAN
            </div>
            <ol className="list-decimal pl-5 space-y-1 text-justify">
              <li>
                Setiap Pihak wajib menggunakan Informasi Rahasia hanya untuk
                pelaksanaan MOU ini dan membatasi akses kepada personel atau
                mitra kerja yang memerlukannya serta terikat kewajiban
                kerahasiaan.
              </li>
              <li>
                Kewajiban kerahasiaan tidak berlaku terhadap informasi yang
                telah tersedia untuk umum tanpa pelanggaran, telah dimiliki
                secara sah, diperoleh secara sah dari pihak lain, dikembangkan
                secara mandiri, atau wajib diungkap berdasarkan perintah
                pejabat yang berwenang.
              </li>
              <li>
                Pihak yang wajib mengungkap Informasi Rahasia berdasarkan hukum
                harus, sejauh diperbolehkan, memberi pemberitahuan tertulis
                kepada Pihak lainnya sebelum pengungkapan.
              </li>
              <li>
                Kewajiban kerahasiaan berlaku selama MOU berlangsung dan 5
                (lima) tahun setelah MOU berakhir.
              </li>
            </ol>
          </section>

          <section className="space-y-1.5">
            <div className="text-center font-bold text-[#17324d]">
              PASAL 9
              <br />
              PELINDUNGAN DATA PRIBADI
            </div>
            <ol className="list-decimal pl-5 space-y-1 text-justify">
              <li>
                PARA PIHAK wajib memproses Data Pribadi secara sah, terbatas,
                transparan, dan sesuai tujuan pelaksanaan Program serta
                ketentuan peraturan perundang-undangan mengenai pelindungan data
                pribadi.
              </li>
              <li>
                Masing-masing Pihak bertanggung jawab atas dasar pemrosesan,
                pemberitahuan, persetujuan apabila diperlukan, pembatasan akses,
                pengamanan, penyimpanan, pemusnahan, dan pemenuhan hak subjek
                data dalam lingkup kendalinya.
              </li>
              <li>
                Data jamaah tidak boleh diserahkan kepada PIHAK PERTAMA kecuali
                benar-benar diperlukan, telah memiliki dasar pemrosesan yang
                sah, dan dilindungi dengan pengamanan yang memadai.
              </li>
              <li>
                Pihak yang mengetahui dugaan kebocoran, akses tidak sah,
                kehilangan, atau gangguan terhadap Data Pribadi yang berkaitan
                dengan Program wajib segera memberitahukan Pihak lainnya dan
                melakukan langkah penanganan sesuai kewenangannya.
              </li>
            </ol>
          </section>

          <section className="space-y-1.5">
            <div className="text-center font-bold text-[#17324d]">
              PASAL 10
              <br />
              HAK KEKAYAAN INTELEKTUAL DAN PENGGUNAAN MEREK
            </div>
            <ol className="list-decimal pl-5 space-y-1 text-justify">
              <li>
                Hak kekayaan intelektual yang telah dimiliki masing-masing
                Pihak sebelum MOU tetap menjadi milik Pihak tersebut.
              </li>
              <li>
                Metode, modul, materi, kurikulum, kerangka kerja, format
                asesmen, template, dan perangkat pendampingan milik SQS tetap
                menjadi milik PIHAK PERTAMA. PIHAK KEDUA memperoleh hak
                penggunaan terbatas untuk kebutuhan internal selama dan sesuai
                tujuan Program.
              </li>
              <li>
                PIHAK KEDUA dilarang menjual, menyewakan, mendistribusikan
                kepada pihak luar, memperbanyak untuk kepentingan komersial,
                mengubah untuk dipasarkan, atau mengalihkan materi SQS tanpa
                persetujuan tertulis PIHAK PERTAMA.
              </li>
              <li>
                Penggunaan nama, logo, merek, testimoni, dokumentasi kegiatan,
                atau pernyataan kemitraan untuk publikasi harus memperoleh
                persetujuan tertulis dari pemiliknya sebelum diterbitkan.
              </li>
            </ol>
          </section>

          <section className="space-y-1.5">
            <div className="text-center font-bold text-[#17324d]">
              PASAL 11
              <br />
              KEPATUHAN DAN BATAS TANGGUNG JAWAB
            </div>
            <ol className="list-decimal pl-5 space-y-1 text-justify">
              <li>
                PARA PIHAK wajib menjalankan kerja sama dengan itikad baik dan
                mematuhi peraturan perundang-undangan yang berlaku.
              </li>
              <li>
                PIHAK PERTAMA tidak bertindak sebagai PPIU, PIHK, penyelenggara
                keberangkatan, penerima dana jamaah, agen perjalanan PIHAK
                KEDUA, atau penjamin kewajiban PIHAK KEDUA kepada jamaah dan
                pihak ketiga berdasarkan MOU ini.
              </li>
              <li>
                Masing-masing Pihak bertanggung jawab atas tindakan, kelalaian,
                personel, dokumen, pernyataan, serta kewajiban hukum dan
                perpajakan dalam lingkup kendalinya.
              </li>
              <li>
                Pihak yang melanggar kewajiban berdasarkan MOU ini wajib
                melakukan perbaikan dan bertanggung jawab atas kerugian langsung
                yang dapat dibuktikan serta timbul dari pelanggaran tersebut,
                dengan tetap memperhatikan batas yang diperbolehkan hukum.
              </li>
            </ol>
          </section>

          <section className="space-y-1.5">
            <div className="text-center font-bold text-[#17324d]">
              PASAL 12
              <br />
              JANGKA WAKTU
            </div>
            <ol className="list-decimal pl-5 space-y-1 text-justify">
              <li>
                MOU ini berlaku selama {durationYearsLabel(mou.startDate, mou.endDate)}{' '}
                terhitung sejak {formatDateIndo(mou.startDate)} sampai dengan{' '}
                {formatDateIndo(mou.endDate)}.
              </li>
              <li>
                Perpanjangan dilakukan berdasarkan evaluasi PARA PIHAK dan dapat
                diperpanjang otomatis untuk jangka waktu yang sama, kecuali
                salah satu Pihak menyampaikan pemberitahuan tertulis untuk tidak
                memperpanjang paling lambat 30 (tiga puluh) hari kalender
                sebelum masa berlaku berakhir.
              </li>
              <li>
                Masa layanan setiap paket mengikuti durasi paket terpilih dan
                tanggal mulai Program, sehingga dapat berbeda dari masa berlaku
                kerangka MOU.
              </li>
              <li>
                Berakhirnya MOU tidak menghapus kewajiban yang telah timbul,
                termasuk pembayaran, kerahasiaan, pelindungan data pribadi, hak
                kekayaan intelektual, dan penyelesaian perselisihan.
              </li>
            </ol>
          </section>

          <section className="space-y-1.5">
            <div className="text-center font-bold text-[#17324d]">
              PASAL 13
              <br />
              PENGAKHIRAN
            </div>
            <ol className="list-decimal pl-5 space-y-1 text-justify">
              <li>
                Salah satu Pihak dapat mengakhiri MOU dengan pemberitahuan
                tertulis paling lambat 30 (tiga puluh) hari kalender sebelum
                tanggal pengakhiran yang dimaksud.
              </li>
              <li>
                Apabila terjadi pelanggaran, Pihak yang dirugikan memberikan
                pemberitahuan tertulis dan waktu perbaikan selama 30 (tiga puluh)
                hari kalender. Jika pelanggaran tidak diperbaiki, Pihak yang
                dirugikan dapat mengakhiri MOU.
              </li>
              <li>
                Pengakhiran dapat dilakukan segera apabila izin usaha PIHAK
                KEDUA dicabut atau dibekukan sehingga Program tidak dapat
                dilanjutkan, terdapat tindakan melawan hukum yang material,
                kepailitan, atau keadaan lain yang secara nyata merusak tujuan
                dan kepercayaan kerja sama.
              </li>
              <li>
                Pada saat pengakhiran, PARA PIHAK wajib melakukan rekonsiliasi
                atas layanan yang telah diberikan, pembayaran yang telah
                diterima, tagihan yang telah jatuh tempo, serta kewajiban yang
                masih harus diselesaikan.
              </li>
              <li>
                Pengakhiran tidak menghapus kewajiban pembayaran yang telah
                jatuh tempo maupun ketentuan yang berdasarkan sifatnya tetap
                berlaku setelah MOU berakhir.
              </li>
            </ol>
          </section>

          <section className="space-y-1.5">
            <div className="text-center font-bold text-[#17324d]">
              PASAL 14
              <br />
              KEADAAN KAHAR
            </div>
            <ol className="list-decimal pl-5 space-y-1 text-justify">
              <li>
                Keadaan Kahar adalah peristiwa di luar kendali wajar Pihak yang
                terdampak, termasuk bencana alam, wabah, perang, kerusuhan,
                kebijakan pemerintah, gangguan infrastruktur luas, atau
                peristiwa lain yang secara langsung menghambat pelaksanaan
                kewajiban.
              </li>
              <li>
                Pihak yang terdampak wajib memberi pemberitahuan tertulis paling
                lambat 3 (tiga) hari kalender sejak mengetahui Keadaan Kahar,
                disertai penjelasan dampak dan rencana penanganan.
              </li>
              <li>
                PARA PIHAK akan menyesuaikan jadwal atau kewajiban yang
                terdampak. Kewajiban pembayaran yang telah jatuh tempo sebelum
                Keadaan Kahar tetap harus diselesaikan.
              </li>
            </ol>
          </section>

          {/* PASAL 15 */}
          <section className="space-y-2">
            <div className="text-center font-bold text-[#17324d]">
              PASAL 15
              <br />
              PEMBERITAHUAN DAN PENANGGUNG JAWAB
            </div>
            <ol className="list-decimal pl-5 space-y-1 text-justify">
              <li>
                Pemberitahuan resmi disampaikan melalui surat, surat elektronik,
                atau kanal tertulis lain yang disepakati dan dapat dibuktikan
                penerimaannya.
              </li>
              <li>
                Penanggung jawab dan kontak resmi PARA PIHAK dicantumkan sebagai
                berikut dan dapat diperbarui melalui pemberitahuan tertulis.
              </li>
            </ol>

            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="bg-[#17324d] text-white">
                  <th className="border border-slate-700 px-3 py-2 text-left">
                    Keterangan
                  </th>
                  <th className="border border-slate-700 px-3 py-2 text-left">
                    PIHAK PERTAMA
                  </th>
                  <th className="border border-slate-700 px-3 py-2 text-left">
                    PIHAK KEDUA
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="border border-slate-400 px-3 py-2 font-semibold">
                    Nama / Jabatan
                  </td>
                  <td className="border border-slate-400 px-3 py-2">
                    Rohendi Rahim / Direktur Utama
                  </td>
                  <td className="border border-slate-400 px-3 py-2">
                    {secondDirector} / Direktur Utama
                    {mou.pic &&
                    mou.pic.trim().toLowerCase() !==
                      secondDirector.trim().toLowerCase()
                      ? ` (PIC: ${mou.pic})`
                      : ''}
                  </td>
                </tr>
                <tr>
                  <td className="border border-slate-400 px-3 py-2 font-semibold">
                    Email / Telepon
                  </td>
                  <td className="border border-slate-400 px-3 py-2">
                    {SQS_COMPANY.EMAIL} / 083186317788
                  </td>
                  <td className="border border-slate-400 px-3 py-2">
                    {[mou.email, mou.phone].filter(Boolean).join(' / ') || '-'}
                  </td>
                </tr>
              </tbody>
            </table>
          </section>

          {/* PASAL 16 - 19 */}
          <section className="space-y-1.5">
            <div className="text-center font-bold text-[#17324d]">
              PASAL 16
              <br />
              PENYELESAIAN PERSELISIHAN
            </div>
            <ol className="list-decimal pl-5 space-y-1 text-justify">
              <li>
                Perselisihan yang timbul dari MOU ini terlebih dahulu
                diselesaikan melalui musyawarah untuk mufakat dalam waktu paling
                lama 30 (tiga puluh) hari kalender sejak salah satu Pihak
                menyampaikan pemberitahuan tertulis mengenai perselisihan.
              </li>
              <li>
                Jika musyawarah tidak mencapai kesepakatan, PARA PIHAK sepakat
                memilih domisili hukum yang tetap dan umum di Pengadilan Negeri{' '}
                {domicile}.
              </li>
              <li>
                MOU ini ditafsirkan dan dilaksanakan berdasarkan hukum Republik
                Indonesia.
              </li>
            </ol>
          </section>

          <section className="space-y-1.5">
            <div className="text-center font-bold text-[#17324d]">
              PASAL 17
              <br />
              SIFAT MOU DAN DOKUMEN PELAKSANAAN
            </div>
            <ol className="list-decimal pl-5 space-y-1 text-justify">
              <li>
                MOU ini mengikat PARA PIHAK untuk menjalankan kewajiban yang
                dinyatakan secara tegas di dalamnya.
              </li>
              <li>
                Paket yang dipilih, Rencana Implementasi, berita acara kick-off,
                invoice, dan addendum menjadi dokumen pelaksanaan/komersial
                sepanjang disetujui PARA PIHAK.
              </li>
              <li>
                Apabila terdapat pertentangan, urutan keberlakuan adalah: (a)
                addendum terbaru; (b) MOU; (c) Lampiran Paket yang
                ditandatangani; dan (d) Rencana Implementasi.
              </li>
              <li>
                MOU ini tidak membentuk usaha patungan, hubungan kerja,
                keagenan, persekutuan, atau kewenangan salah satu Pihak untuk
                mengikat Pihak lainnya, kecuali dinyatakan tegas secara
                tertulis.
              </li>
            </ol>
          </section>

          <section className="space-y-1.5">
            <div className="text-center font-bold text-[#17324d]">
              PASAL 18
              <br />
              KETENTUAN LAIN
            </div>
            <ol className="list-decimal pl-5 space-y-1 text-justify">
              <li>
                Perubahan atau penambahan terhadap MOU hanya sah apabila dibuat
                tertulis dan ditandatangani oleh wakil yang berwenang dari PARA
                PIHAK.
              </li>
              <li>
                Pengalihan hak atau kewajiban kepada pihak lain memerlukan
                persetujuan tertulis dari Pihak lainnya, kecuali pengikutsertaan
                tenaga ahli atau mitra pelaksana untuk Program yang tetap berada
                dalam tanggung jawab Pihak yang menunjuknya.
              </li>
              <li>
                Apabila suatu ketentuan dinyatakan tidak berlaku atau tidak dapat
                dilaksanakan, ketentuan lainnya tetap berlaku.
              </li>
              <li>
                Lampiran Paket yang dipilih, Rencana Implementasi, dan addendum
                yang ditandatangani/disetujui secara sah merupakan bagian yang
                tidak terpisahkan dari MOU ini.
              </li>
            </ol>
          </section>

          <section className="space-y-1.5">
            <div className="text-center font-bold text-[#17324d]">
              PASAL 19
              <br />
              PENUTUP
            </div>
            <ol className="list-decimal pl-5 space-y-1 text-justify">
              <li>
                MOU ini dibuat dalam 2 (dua) rangkap asli, masing-masing
                mempunyai kekuatan hukum yang sama setelah ditandatangani PARA
                PIHAK.
              </li>
              <li>
                PARA PIHAK menyatakan telah membaca, memahami, dan menyetujui
                seluruh ketentuan dalam MOU ini tanpa tekanan dari pihak mana
                pun.
              </li>
            </ol>
          </section>

          {/* Signature Page */}
          <div className="pt-4 space-y-3 border-t border-slate-200">
            <div className="font-bold text-[#17324d] uppercase">
              HALAMAN TANDA TANGAN
            </div>
            <p>
              Ditandatangani oleh PARA PIHAK pada tanggal sebagaimana disebutkan
              pada bagian awal MOU ini.
            </p>
            <div className="grid grid-cols-2 gap-8 pt-2 text-center text-xs">
              <div>
                <div className="font-bold text-[#17324d]">PIHAK PERTAMA</div>
                <div className="font-bold uppercase">
                  {SQS_COMPANY.COMPANY}
                </div>
                <div className="h-24 flex items-center justify-center my-2">
                  {mou.includeFirstPartySign && (
                    <DirectorSignature className="h-20 w-auto max-w-[200px]" />
                  )}
                </div>
                <div className="font-bold underline">
                  {SQS_COMPANY.DIRECTOR}
                </div>
                <div>Direktur Utama</div>
              </div>

              <div>
                <div className="font-bold text-[#17324d]">PIHAK KEDUA</div>
                <div className="font-bold uppercase">{legalEntity}</div>
                <div className="h-24 flex items-center justify-center my-2" />
                <div className="font-bold underline uppercase">
                  {secondDirector}
                </div>
                <div>Direktur Utama / Pimpinan</div>
              </div>
            </div>
          </div>

          {/* LAMPIRAN I */}
          <div className="pt-8 border-t-2 border-[#c59a45] space-y-4">
            <div className="text-center">
              <div className="text-base font-extrabold text-[#17324d] uppercase">
                LAMPIRAN I
              </div>
              <div className="text-sm font-extrabold text-[#17324d] uppercase">
                PILIHAN PAKET PROGRAM SQS
              </div>
            </div>

            <p className="text-justify">
              PARA PIHAK memilih satu paket utama dengan memberi tanda pada
              paket yang disepakati. Paket yang tidak dipilih tidak menjadi
              kewajiban layanan PIHAK PERTAMA.
            </p>

            <div className="space-y-3 text-xs">
              <div
                className={`rounded-lg border p-3 ${
                  mou.packageName === 'Program Reguler'
                    ? 'border-[#17324d] bg-slate-50'
                    : 'border-slate-200'
                }`}
              >
                <div className="font-bold text-[#17324d]">
                  {mou.packageName === 'Program Reguler' ? '[✓] ' : '[ ] '}
                  A. PROGRAM REGULER | Rp15.000.000 | Durasi layanan: 3 (tiga)
                  bulan
                </div>
                <ol className="list-decimal pl-5 mt-1 space-y-0.5 text-slate-700">
                  <li>Konseling Dasar</li>
                  <li>SetUp sistem MuslimPergi</li>
                  <li>Training implementasi sistem</li>
                  <li>Titian Baitullah</li>
                  <li>Literasi Program Tabungan</li>
                  <li>Live Time Assistance</li>
                </ol>
              </div>

              <div
                className={`rounded-lg border p-3 ${
                  mou.packageName === 'Program Profesional'
                    ? 'border-[#17324d] bg-slate-50'
                    : 'border-slate-200'
                }`}
              >
                <div className="font-bold text-[#17324d]">
                  {mou.packageName === 'Program Profesional' ? '[✓] ' : '[ ] '}
                  B. PROGRAM PROFESIONAL | Rp35.000.000 | Durasi layanan: 6
                  (enam) bulan
                </div>
                <ol className="list-decimal pl-5 mt-1 space-y-0.5 text-slate-700">
                  <li>Seluruh layanan Program Reguler</li>
                  <li>Mastering Public Speaking</li>
                  <li>Workshop GoPro 90 Hari Menjadi Koordinator</li>
                  <li>Leadership Driven Business</li>
                </ol>
              </div>

              <div
                className={`rounded-lg border p-3 ${
                  mou.packageName === 'Program Priority'
                    ? 'border-[#17324d] bg-slate-50'
                    : 'border-slate-200'
                }`}
              >
                <div className="font-bold text-[#17324d]">
                  {mou.packageName === 'Program Priority' ? '[✓] ' : '[ ] '}
                  C. PROGRAM PRIORITY | Rp80.000.000 | Durasi layanan: 6 bulan +
                  6 bulan
                </div>
                <ol className="list-decimal pl-5 mt-1 space-y-0.5 text-slate-700">
                  <li>Seluruh layanan Program Profesional</li>
                  <li>5 (lima) Mitra Utama</li>
                  <li>
                    Training Tim Intensive selama 1 (satu) tahun dengan seluruh
                    modul SQS
                  </li>
                </ol>
              </div>
            </div>

            {/* Rincian Investasi Table */}
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="bg-[#17324d] text-white">
                  <th className="border border-slate-700 px-3 py-2 text-left">
                    Rincian Investasi ({mou.packageName})
                  </th>
                  <th className="border border-slate-700 px-3 py-2 text-right w-44">
                    Nilai
                  </th>
                </tr>
              </thead>
              <tbody>
                {breakdownList.map((item, idx) => (
                  <tr key={idx}>
                    <td className="border border-slate-400 px-3 py-2">
                      {item.description}
                    </td>
                    <td className="border border-slate-400 px-3 py-2 text-right font-mono">
                      {formatRupiah(item.amount)}
                    </td>
                  </tr>
                ))}
                <tr className="bg-slate-50 font-bold">
                  <td className="border border-slate-400 px-3 py-2">TOTAL</td>
                  <td className="border border-slate-400 px-3 py-2 text-right font-mono">
                    {formatRupiah(totalInvestment)}
                  </td>
                </tr>
              </tbody>
            </table>

            {/* Summary Meta */}
            <div className="grid grid-cols-2 gap-3 text-xs pt-1">
              <div>
                <span className="font-semibold">Tanggal mulai Program:</span>{' '}
                {formatDateIndo(mou.startDate)}
              </div>
              <div>
                <span className="font-semibold">Berlaku sampai:</span>{' '}
                {formatDateIndo(mou.endDate)}
              </div>
              <div>
                <span className="font-semibold">Program yang dipilih:</span>{' '}
                {mou.packageName}
              </div>
              <div>
                <span className="font-semibold">Nomor invoice:</span>{' '}
                <span className="font-mono">{mou.invoiceNo || '-'}</span>
              </div>
            </div>

            <div className="text-[11px] text-slate-600 italic">
              Lampiran ini merupakan bagian yang tidak terpisahkan dari MOU dan
              ditandatangani/disetujui PARA PIHAK.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
