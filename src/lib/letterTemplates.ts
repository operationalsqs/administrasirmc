import {formatDateIndo} from './format.ts';
import {
  RMC_COMPANY,
  type LetterCategory,
  type LetterKind,
  type LetterRecord,
} from '../types/sqs.ts';

export type LetterSignerMode = 'ketua' | 'sekretaris' | 'both';

export const RMC_KETUA_NAME = 'Muhammad Alfi Maulana';
export const RMC_KETUA_TITLE = 'Ketua';
export const RMC_SEKRETARIS_NAME = 'Intan Akmala Beauty';
export const RMC_SEKRETARIS_TITLE = 'Sekretaris';

export interface LetterFieldDef {
  key: string;
  label: string;
  placeholder: string;
  helper?: string;
  required?: boolean;
  multiline?: boolean;
  halfWidth?: boolean;
  defaultValue?: string;
}

export interface LetterTemplateDef {
  id: string;
  code: string;
  numberLabel: string;
  category: LetterCategory;
  name: string;
  docTitle: string;
  description: string;
  defaultKind: LetterKind;
  signerMode: LetterSignerMode;
  hasIssuanceLine: boolean;
  issuanceVerb?: string;
  cautionNote: string;
  fields: LetterFieldDef[];
}

export interface LetterDraftPayload {
  version: 1;
  templateId: string;
  fields: Record<string, string>;
  headerAddress?: string;
  headerContact?: string;
  includeStamp?: boolean;
}

export type LetterRichRun = {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  isPlaceholder?: boolean;
};

export type LetterBlock =
  | {type: 'paragraph'; runs: LetterRichRun[]; indent?: boolean; spaceAfter?: boolean}
  | {type: 'centerHeading'; text: string; bold?: boolean; underline?: boolean}
  | {type: 'keyValue'; rows: Array<{label: string; runs: LetterRichRun[]}>}
  | {type: 'numberedList'; items: Array<{numberLabel: string; runs: LetterRichRun[]}>}
  | {
      type: 'skDecisionBlock';
      label: string;
      rows: Array<{prefix: string; runs: LetterRichRun[]}>;
    }
  | {
      type: 'skArticle';
      label: string;
      runs: LetterRichRun[];
    };

export interface RenderedOfficialLetter {
  template: LetterTemplateDef;
  no: string;
  date: string;
  headerAddress: string;
  headerContact: string;
  includeStamp: boolean;
  metaRows: Array<{label: string; runs: LetterRichRun[]}>;
  title: string;
  subtitleLines: string[];
  blocks: LetterBlock[];
  issuancePlace: string;
  issuanceDate: string;
  signerMode: LetterSignerMode;
  computedSubject: string;
  computedRecipient: string;
  missingFields: Array<{key: string; label: string}>;
  plainText: string;
}

export const LETTER_TEMPLATES: LetterTemplateDef[] = [
  // =========================================================================
  // KATEGORI 1: SURAT INTERNAL (01 - 08)
  // =========================================================================
  {
    id: 'INT-01',
    code: 'TEMPLATE INTERNAL — 01',
    numberLabel: '01',
    category: 'Internal',
    name: 'Surat Undangan Internal',
    docTitle: 'SURAT UNDANGAN',
    description: 'Undangan rapat atau kegiatan resmi untuk pengurus/divisi RMC.',
    defaultKind: 'Surat Keluar',
    signerMode: 'both',
    hasIssuanceLine: false,
    cautionNote:
      'Ganti seluruh teks dalam tanda kurung siku [ ... ] sesuai kebutuhan. Hapus bagian yang tidak relevan sebelum surat diterbitkan.',
    fields: [
      {
        key: 'lampiran',
        label: 'Lampiran',
        placeholder: 'Jika ada / -',
        defaultValue: '-',
        halfWidth: true,
      },
      {
        key: 'kepada',
        label: 'Kepada (Yth. ... di tempat)',
        placeholder: 'Contoh: Seluruh Pengurus Divisi PAC / Koordinator Divisi',
        required: true,
        halfWidth: true,
      },
      {
        key: 'namaRapatKegiatan',
        label: 'Nama Rapat / Kegiatan',
        placeholder: 'Contoh: Rapat Koordinasi Persiapan Ramadhan RMC',
        required: true,
      },
      {
        key: 'tujuanLatarBelakang',
        label: 'Tujuan atau Latar Belakang Kegiatan',
        placeholder: 'Contoh: menyelaraskan program kerja triwulan dan pembagian tugas panitia',
        required: true,
        multiline: true,
      },
      {
        key: 'hariTanggal',
        label: 'Hari / Tanggal Pelaksanaan',
        placeholder: 'Contoh: Sabtu, 20 Maret 2026',
        required: true,
        halfWidth: true,
      },
      {
        key: 'waktu',
        label: 'Waktu (Pukul)',
        placeholder: 'Contoh: 19.30 WIB - selesai',
        required: true,
        halfWidth: true,
      },
      {
        key: 'tempatMedia',
        label: 'Tempat / Media',
        placeholder: 'Contoh: Voice Channel Rapat Utama Discord RMC',
        required: true,
        halfWidth: true,
      },
      {
        key: 'picKonfirmasi',
        label: 'PIC / Kontak Konfirmasi',
        placeholder: 'Contoh: Intan Akmala (08xx-xxxx-xxxx / @intan)',
        required: true,
        halfWidth: true,
      },
      {
        key: 'agenda',
        label: 'Agenda Kegiatan',
        placeholder: 'Contoh: Evaluasi divisi, penetapan jadwal kajian, dan teknis acara',
        required: true,
        multiline: true,
      },
    ],
  },
  {
    id: 'INT-02',
    code: 'TEMPLATE INTERNAL — 02',
    numberLabel: '02',
    category: 'Internal',
    name: 'Surat Pemberitahuan',
    docTitle: 'SURAT PEMBERITAHUAN',
    description: 'Pemberitahuan resmi dari Sekretaris kepada pengurus, anggota, atau divisi RMC.',
    defaultKind: 'Surat Keluar',
    signerMode: 'sekretaris',
    hasIssuanceLine: true,
    issuanceVerb: 'Ditetapkan/diterbitkan di:',
    cautionNote:
      'Ganti seluruh teks dalam tanda kurung siku [ ... ] sesuai kebutuhan. Hapus bagian yang tidak relevan sebelum surat diterbitkan.',
    fields: [
      {
        key: 'lampiran',
        label: 'Lampiran',
        placeholder: 'Jika ada / -',
        defaultValue: '-',
        halfWidth: true,
      },
      {
        key: 'sasaran',
        label: 'Kepada (Yth. Seluruh ... RMC)',
        placeholder: 'Contoh: Pengurus / Anggota / Divisi Media & Publikasi',
        required: true,
        halfWidth: true,
      },
      {
        key: 'topik',
        label: 'Topik Pemberitahuan',
        placeholder: 'Contoh: Perubahan Jadwal Kajian Rutin & Piket Administrasi',
        required: true,
      },
      {
        key: 'pokokInformasi',
        label: 'Pokok Informasi Pemberitahuan',
        placeholder: 'Contoh: penyesuaian mekanisme pelaporan program kerja divisi periode 2026',
        required: true,
        multiline: true,
      },
      {
        key: 'poin1',
        label: '1. Informasi / Poin Pertama',
        placeholder: 'Tuliskan informasi atau ketentuan pertama',
        required: true,
      },
      {
        key: 'poin2',
        label: '2. Informasi / Poin Kedua',
        placeholder: 'Tuliskan informasi atau ketentuan kedua',
        required: true,
      },
      {
        key: 'poin3',
        label: '3. Tanggal Mulai Berlaku / Tindak Lanjut',
        placeholder: 'Contoh: Berlaku efektif mulai 1 April 2026',
        required: true,
      },
      {
        key: 'tempatPenetapan',
        label: 'Tempat Diterbitkan',
        placeholder: 'Contoh: Jakarta / Sekretariat RMC',
        required: true,
        halfWidth: true,
      },
      {
        key: 'tanggalPenetapan',
        label: 'Tanggal Diterbitkan',
        placeholder: 'Contoh: 15 Maret 2026',
        required: true,
        halfWidth: true,
      },
    ],
  },
  {
    id: 'INT-03',
    code: 'TEMPLATE INTERNAL — 03',
    numberLabel: '03',
    category: 'Internal',
    name: 'Surat Edaran',
    docTitle: 'SURAT EDARAN',
    description: 'Edaran kebijakan atau instruksi Ketua untuk seluruh pengurus dan anggota RMC.',
    defaultKind: 'Surat Keluar',
    signerMode: 'ketua',
    hasIssuanceLine: true,
    issuanceVerb: 'Ditetapkan/diterbitkan di:',
    cautionNote:
      'Ganti seluruh teks dalam tanda kurung siku [ ... ] sesuai kebutuhan. Hapus bagian yang tidak relevan sebelum surat diterbitkan.',
    fields: [
      {
        key: 'lampiran',
        label: 'Lampiran',
        placeholder: 'Jika ada / -',
        defaultValue: '-',
        halfWidth: true,
      },
      {
        key: 'kepada',
        label: 'Kepada',
        placeholder: 'Seluruh Pengurus dan Anggota RMC',
        defaultValue: 'Seluruh Pengurus dan Anggota RMC',
        required: true,
        halfWidth: true,
      },
      {
        key: 'topikKebijakan',
        label: 'Topik / Kebijakan Edaran',
        placeholder: 'Contoh: Tata Tertib Komunikasi & Branding Resmi RMC',
        required: true,
      },
      {
        key: 'latarBelakangTujuan',
        label: 'Latar Belakang / Tujuan',
        placeholder: 'Contoh: menjaga profesionalitas dan keseragaman identitas komunitas',
        required: true,
        multiline: true,
      },
      {
        key: 'ketentuan1',
        label: '1. Instruksi / Ketentuan Pertama',
        placeholder: 'Tuliskan instruksi/ketentuan pertama',
        required: true,
      },
      {
        key: 'ketentuan2',
        label: '2. Instruksi / Ketentuan Kedua',
        placeholder: 'Tuliskan instruksi/ketentuan kedua',
        required: true,
      },
      {
        key: 'pihakBertanggungJawab',
        label: '3. Pihak yang Bertanggung Jawab',
        placeholder: 'Contoh: Seluruh Ketua Divisi dan Sekretaris RMC',
        required: true,
      },
      {
        key: 'waktuMulaiBerlaku',
        label: '4. Waktu Mulai Berlaku',
        placeholder: 'Contoh: Sejak tanggal ditetapkan hingga pemberitahuan selanjutnya',
        required: true,
      },
      {
        key: 'tempatPenetapan',
        label: 'Tempat Diterbitkan',
        placeholder: 'Contoh: Jakarta',
        required: true,
        halfWidth: true,
      },
      {
        key: 'tanggalPenetapan',
        label: 'Tanggal Diterbitkan',
        placeholder: 'Contoh: 15 Maret 2026',
        required: true,
        halfWidth: true,
      },
    ],
  },
  {
    id: 'INT-04',
    code: 'TEMPLATE INTERNAL — 04',
    numberLabel: '04',
    category: 'Internal',
    name: 'Surat Teguran',
    docTitle: 'SURAT TEGURAN',
    description: 'Teguran pembinaan dan penertiban internal dari Ketua RMC.',
    defaultKind: 'Surat Keluar',
    signerMode: 'ketua',
    hasIssuanceLine: true,
    issuanceVerb: 'Ditetapkan/diterbitkan di:',
    cautionNote:
      'Gunakan uraian faktual, proporsional, dan tidak menghakimi. Sesuaikan tingkat teguran dan prosedur klarifikasi dengan aturan internal RMC.',
    fields: [
      {
        key: 'tingkatTeguran',
        label: 'Tingkat Teguran (Perihal: Teguran ...)',
        placeholder: 'Pertama / Kedua / Tertulis',
        required: true,
        halfWidth: true,
      },
      {
        key: 'lampiran',
        label: 'Lampiran',
        placeholder: 'Bukti/dokumen pendukung jika ada (atau -)',
        defaultValue: '-',
        halfWidth: true,
      },
      {
        key: 'namaPenerima',
        label: 'Nama Penerima',
        placeholder: 'Contoh: Nama Lengkap Pengurus/Anggota',
        required: true,
        halfWidth: true,
      },
      {
        key: 'jabatanDivisi',
        label: 'Jabatan / Divisi Penerima',
        placeholder: 'Contoh: Anggota Divisi Studio & Tech Development',
        required: true,
        halfWidth: true,
      },
      {
        key: 'uraianTindakan',
        label: 'Uraian Tindakan / Kelalaian (Faktual & Spesifik)',
        placeholder: 'Contoh: ketidakhadiran dalam koordinasi tanpa konfirmasi sebanyak 3 kali berturut-turut',
        required: true,
        multiline: true,
      },
      {
        key: 'waktuKejadian',
        label: 'Waktu / Periode Kejadian',
        placeholder: 'Contoh: periode 1–20 Februari 2026',
        required: true,
        halfWidth: true,
      },
      {
        key: 'dampakKetentuan',
        label: 'Dampak / Ketentuan yang Tidak Dipenuhi',
        placeholder: 'Contoh: menghambat penyelesaian target rilis program kerja divisi',
        required: true,
        multiline: true,
      },
      {
        key: 'tindakanPerbaikan',
        label: '1. Tindakan Perbaikan yang Diminta',
        placeholder: 'Contoh: Melakukan koordinasi aktif dan menyelesaikan tunggakan tugas divisi',
        required: true,
      },
      {
        key: 'batasWaktuPenyelesaian',
        label: '2. Batas Waktu Penyelesaian',
        placeholder: 'Contoh: Maksimal 7 hari kerja setelah surat ini diterima',
        required: true,
      },
      {
        key: 'caraKlarifikasi',
        label: '3. Cara Menyampaikan Klarifikasi / Tindak Lanjut',
        placeholder: 'Contoh: Mengirimkan laporan tertulis melalui pesan resmi kepada Sekretaris',
        required: true,
      },
      {
        key: 'picKlarifikasi',
        label: 'Pihak / PIC Penerima Klarifikasi',
        placeholder: 'Contoh: Ketua RMC / Sekretaris RMC',
        required: true,
        halfWidth: true,
      },
      {
        key: 'batasTanggalKlarifikasi',
        label: 'Batas Tanggal Klarifikasi',
        placeholder: 'Contoh: 28 Maret 2026',
        required: true,
        halfWidth: true,
      },
      {
        key: 'tempatPenetapan',
        label: 'Tempat Diterbitkan',
        placeholder: 'Contoh: Jakarta',
        required: true,
        halfWidth: true,
      },
      {
        key: 'tanggalPenetapan',
        label: 'Tanggal Diterbitkan',
        placeholder: 'Contoh: 21 Maret 2026',
        required: true,
        halfWidth: true,
      },
    ],
  },
  {
    id: 'INT-05',
    code: 'TEMPLATE INTERNAL — 05',
    numberLabel: '05',
    category: 'Internal',
    name: 'Surat Keputusan (SK)',
    docTitle: 'SURAT KEPUTUSAN',
    description: 'Keputusan resmi Ketua RMC lengkap dengan konsiderans Menimbang, Mengingat, dan Diktum.',
    defaultKind: 'SK / Surat Tugas',
    signerMode: 'both',
    hasIssuanceLine: true,
    issuanceVerb: 'Ditetapkan di:',
    cautionNote:
      'Isi bagian Menimbang dan Mengingat dengan dasar yang benar-benar berlaku. Jangan mencantumkan dasar hukum atau keputusan yang belum ditetapkan.',
    fields: [
      {
        key: 'judulKeputusan',
        label: 'Tentang / Judul Keputusan',
        placeholder: 'Contoh: Penetapan Susunan Kepengurusan Periode 2026–2027',
        required: true,
      },
      {
        key: 'menimbangA',
        label: 'Menimbang (a): Alasan / Pertimbangan Pertama',
        placeholder: 'Contoh: kebutuhan penguatan struktur organisasi dan efektivitas program kerja RMC',
        required: true,
        multiline: true,
      },
      {
        key: 'menimbangB',
        label: 'Menimbang (b): Alasan / Pertimbangan Kedua',
        placeholder: 'Contoh: hasil rapat pleno pimpinan dan evaluasi kinerja pengurus sebelumnya',
        required: true,
        multiline: true,
      },
      {
        key: 'pokokKeputusan',
        label: 'Menimbang (c): Pokok Keputusan yang Ditetapkan',
        placeholder: 'Contoh: penetapan susunan pengurus resmi Roblox Muslim Community periode 2026–2027',
        required: true,
      },
      {
        key: 'mengingat1',
        label: 'Mengingat (1): Dasar / Ketentuan Internal RMC',
        placeholder: 'Contoh: Anggaran Dasar dan Ketentuan Tata Kelola Organisasi Roblox Muslim Community',
        required: true,
      },
      {
        key: 'mengingat2',
        label: 'Mengingat (2): Keputusan / Dokumen Terkait (Opsional)',
        placeholder: 'Contoh: Hasil Rapat Pimpinan RMC tanggal 10 Maret 2026',
      },
      {
        key: 'kesatu',
        label: 'KESATU: Isi Keputusan Pertama',
        placeholder: 'Contoh: Menetapkan nama-nama yang tercantum dalam lampiran sebagai Pengurus RMC periode 2026–2027.',
        required: true,
        multiline: true,
      },
      {
        key: 'kedua',
        label: 'KEDUA: Penanggung Jawab / Pihak yang Ditetapkan',
        placeholder: 'Contoh: Segala pelaksanaan keputusan ini berada di bawah koordinasi Ketua dan Sekretaris RMC.',
        required: true,
        multiline: true,
      },
      {
        key: 'ketiga',
        label: 'KETIGA: Masa Berlaku / Ketentuan Pelaksanaan',
        placeholder: 'Contoh: Keputusan ini berlaku selama periode kepengurusan 2026–2027.',
        required: true,
        multiline: true,
      },
      {
        key: 'sasaranArsip',
        label: 'Pihak / Sasaran SK (untuk Catatan Register Surat)',
        placeholder: 'Contoh: Seluruh Pengurus RMC / Divisi Terkait',
        defaultValue: 'Seluruh Pengurus RMC',
        required: true,
      },
      {
        key: 'tempatPenetapan',
        label: 'Tempat Ditetapkan',
        placeholder: 'Contoh: Jakarta',
        required: true,
        halfWidth: true,
      },
      {
        key: 'tanggalPenetapan',
        label: 'Tanggal Ditetapkan',
        placeholder: 'Contoh: 15 Maret 2026',
        required: true,
        halfWidth: true,
      },
    ],
  },
  {
    id: 'INT-06',
    code: 'TEMPLATE INTERNAL — 06',
    numberLabel: '06',
    category: 'Internal',
    name: 'Surat Mandat',
    docTitle: 'SURAT MANDAT',
    description: 'Pemberian mandat kewenangan resmi dari Ketua RMC kepada pengurus tertentu.',
    defaultKind: 'SK / Surat Tugas',
    signerMode: 'ketua',
    hasIssuanceLine: true,
    issuanceVerb: 'Ditetapkan/diterbitkan di:',
    cautionNote:
      'Ganti seluruh teks dalam tanda kurung siku [ ... ] sesuai kebutuhan. Hapus bagian yang tidak relevan sebelum surat diterbitkan.',
    fields: [
      {
        key: 'namaPenerima',
        label: 'Nama Penerima Mandat',
        placeholder: 'Contoh: Akbar Hasan Ibrahim',
        required: true,
        halfWidth: true,
      },
      {
        key: 'jabatanDivisi',
        label: 'Jabatan / Divisi Penerima Mandat',
        placeholder: 'Contoh: Wakil Ketua Umum / Ketua Divisi BWE',
        required: true,
        halfWidth: true,
      },
      {
        key: 'uraianKegiatan',
        label: 'Uraian Kegiatan atau Kewenangan yang Dimandatkan',
        placeholder: 'Contoh: menghadiri forum kerja sama antar komunitas serta melakukan penjajakan awal kemitraan',
        required: true,
        multiline: true,
      },
      {
        key: 'ruangLingkup1',
        label: '1. Ruang Lingkup Kewenangan Pertama',
        placeholder: 'Tuliskan kewenangan pertama',
        required: true,
      },
      {
        key: 'ruangLingkup2',
        label: '2. Ruang Lingkup Kewenangan Kedua',
        placeholder: 'Tuliskan kewenangan kedua',
        required: true,
      },
      {
        key: 'batasanKewenangan',
        label: '3. Batasan Kewenangan (Jika Ada)',
        placeholder: 'Contoh: Keputusan finansial final tetap memerlukan persetujuan Ketua RMC',
      },
      {
        key: 'tanggalMulai',
        label: 'Tanggal Mulai Berlaku',
        placeholder: 'Contoh: 1 April 2026',
        required: true,
        halfWidth: true,
      },
      {
        key: 'tanggalBerakhir',
        label: 'Tanggal Berakhir / Selesainya Tugas',
        placeholder: 'Contoh: 15 April 2026',
        required: true,
        halfWidth: true,
      },
      {
        key: 'tempatPenetapan',
        label: 'Tempat Diterbitkan',
        placeholder: 'Contoh: Jakarta',
        required: true,
        halfWidth: true,
      },
      {
        key: 'tanggalPenetapan',
        label: 'Tanggal Diterbitkan',
        placeholder: 'Contoh: 28 Maret 2026',
        required: true,
        halfWidth: true,
      },
    ],
  },
  {
    id: 'INT-07',
    code: 'TEMPLATE INTERNAL — 07',
    numberLabel: '07',
    category: 'Internal',
    name: 'Surat Tugas',
    docTitle: 'SURAT TUGAS',
    description: 'Penugasan resmi Ketua RMC kepada pengurus untuk pelaksanaan kegiatan/pekerjaan.',
    defaultKind: 'SK / Surat Tugas',
    signerMode: 'ketua',
    hasIssuanceLine: true,
    issuanceVerb: 'Ditetapkan/diterbitkan di:',
    cautionNote:
      'Ganti seluruh teks dalam tanda kurung siku [ ... ] sesuai kebutuhan. Hapus bagian yang tidak relevan sebelum surat diterbitkan.',
    fields: [
      {
        key: 'lampiran',
        label: 'Lampiran',
        placeholder: 'Jika ada / -',
        defaultValue: '-',
        halfWidth: true,
      },
      {
        key: 'idInternal',
        label: 'ID / Identitas Internal (Jika Diperlukan)',
        placeholder: 'Contoh: PGR-005 / -',
        defaultValue: '-',
        halfWidth: true,
      },
      {
        key: 'namaDitugaskan',
        label: 'Nama yang Ditugaskan',
        placeholder: 'Contoh: Nama Lengkap Pengurus',
        required: true,
        halfWidth: true,
      },
      {
        key: 'jabatanDivisi',
        label: 'Jabatan / Divisi',
        placeholder: 'Contoh: Kepala Divisi Media & Publikasi',
        required: true,
        halfWidth: true,
      },
      {
        key: 'namaKegiatan',
        label: '1. Nama Kegiatan / Pekerjaan',
        placeholder: 'Contoh: Dokumentasi & Publikasi Event Tabligh Akbar RMC',
        required: true,
      },
      {
        key: 'tujuanPenugasan',
        label: '2. Tujuan Penugasan',
        placeholder: 'Contoh: Memastikan dokumentasi visual dan rilis media berjalan tepat waktu',
        required: true,
      },
      {
        key: 'waktuPelaksanaan',
        label: '3. Waktu Pelaksanaan',
        placeholder: 'Contoh: 5–7 April 2026',
        required: true,
        halfWidth: true,
      },
      {
        key: 'tempatMedia',
        label: '4. Tempat / Media',
        placeholder: 'Contoh: Server Event RMC & Channel Live YouTube',
        required: true,
        halfWidth: true,
      },
      {
        key: 'uraianTugas',
        label: '5. Uraian Tugas & Hasil yang Diharapkan',
        placeholder: 'Contoh: Mengoordinasikan tim dokumentasi dan menyerahkan rekap foto/video kegiatan',
        required: true,
        multiline: true,
      },
      {
        key: 'atasanPicLaporan',
        label: 'Atasan / PIC Penerima Laporan',
        placeholder: 'Contoh: Ketua RMC / Sekretaris RMC',
        required: true,
        halfWidth: true,
      },
      {
        key: 'batasTanggalLaporan',
        label: 'Batas Tanggal Laporan',
        placeholder: 'Contoh: 10 April 2026',
        required: true,
        halfWidth: true,
      },
      {
        key: 'tempatPenetapan',
        label: 'Tempat Diterbitkan',
        placeholder: 'Contoh: Jakarta',
        required: true,
        halfWidth: true,
      },
      {
        key: 'tanggalPenetapan',
        label: 'Tanggal Diterbitkan',
        placeholder: 'Contoh: 1 April 2026',
        required: true,
        halfWidth: true,
      },
    ],
  },
  {
    id: 'INT-08',
    code: 'TEMPLATE INTERNAL — 08',
    numberLabel: '08',
    category: 'Internal',
    name: 'Surat Keterangan',
    docTitle: 'SURAT KETERANGAN',
    description: 'Keterangan resmi status keanggotaan, jabatan, atau penugasan pengurus RMC.',
    defaultKind: 'Surat Keluar',
    signerMode: 'both',
    hasIssuanceLine: false,
    cautionNote:
      'Ganti seluruh teks dalam tanda kurung siku [ ... ] sesuai kebutuhan. Hapus bagian yang tidak relevan sebelum surat diterbitkan.',
    fields: [
      {
        key: 'namaLengkap',
        label: 'Nama Lengkap',
        placeholder: 'Contoh: Nama Lengkap Pengurus/Anggota',
        required: true,
        halfWidth: true,
      },
      {
        key: 'jabatanStatus',
        label: 'Jabatan / Status',
        placeholder: 'Contoh: Pengurus Aktif / Kepala Divisi',
        required: true,
        halfWidth: true,
      },
      {
        key: 'divisi',
        label: 'Divisi (Jika Ada)',
        placeholder: 'Contoh: Program & Community (PAC)',
        halfWidth: true,
      },
      {
        key: 'periode',
        label: 'Periode Keanggotaan / Penugasan (Jika Relevan)',
        placeholder: 'Contoh: 2026–2027',
        halfWidth: true,
      },
      {
        key: 'uraianKeterangan',
        label: 'Uraian Keterangan Spesifik',
        placeholder: 'Contoh: merupakan pengurus aktif Roblox Muslim Community yang menjalankan tugas dengan baik dan bertanggung jawab',
        required: true,
        multiline: true,
      },
    ],
  },

  // =========================================================================
  // KATEGORI 2: SURAT EKSTERNAL (09 - 16)
  // =========================================================================
  {
    id: 'EKS-09',
    code: 'TEMPLATE EKSTERNAL — 09',
    numberLabel: '09',
    category: 'Eksternal',
    name: 'Permohonan Kerja Sama',
    docTitle: 'PERMOHONAN KERJA SAMA',
    description: 'Pengajuan kolaborasi atau MoU program kepada mitra/instansi eksternal.',
    defaultKind: 'MoU / Kerja Sama',
    signerMode: 'both',
    hasIssuanceLine: false,
    cautionNote:
      'Ganti seluruh teks dalam tanda kurung siku [ ... ] sesuai kebutuhan. Hapus bagian yang tidak relevan sebelum surat diterbitkan.',
    fields: [
      {
        key: 'lampiran',
        label: 'Lampiran',
        placeholder: 'Proposal/dokumen pendukung / -',
        defaultValue: 'Proposal Kerja Sama',
        halfWidth: true,
      },
      {
        key: 'namaJabatanPenerima',
        label: 'Nama / Jabatan Penerima',
        placeholder: 'Contoh: Pimpinan / Manajer Kemitraan',
        required: true,
        halfWidth: true,
      },
      {
        key: 'namaInstansi',
        label: 'Nama Instansi / Perusahaan',
        placeholder: 'Contoh: PT Mitra Digital Nusantara',
        required: true,
        halfWidth: true,
      },
      {
        key: 'namaPihak',
        label: 'Sebutan Nama Pihak di Paragraf Isi',
        placeholder: 'Contoh: PT Mitra Digital Nusantara',
        required: true,
        halfWidth: true,
      },
      {
        key: 'fokusKomunitas',
        label: 'Deskripsi Singkat Kegiatan / Fokus RMC',
        placeholder: 'Contoh: pengembangan komunitas muslim digital, edukasi kreatif, kajian keislaman, dan kegiatan sosial pemuda di platform Roblox',
        required: true,
        multiline: true,
      },
      {
        key: 'latarBelakangKolaborasi',
        label: 'Latar Belakang / Peluang Kolaborasi',
        placeholder: 'Contoh: rencana penyelenggaraan rangkaian kegiatan edukasi dan dakwah digital pemuda tahun 2026',
        required: true,
        multiline: true,
      },
      {
        key: 'bentukKerjaSama',
        label: 'Bentuk Kerja Sama yang Diusulkan',
        placeholder: 'Contoh: kemitraan penyelenggaraan acara dan dukungan publikasi bersama',
        required: true,
      },
      {
        key: 'tujuan',
        label: '1. Tujuan Kerja Sama',
        placeholder: 'Contoh: Memperluas jangkauan manfaat kegiatan edukatif bagi komunitas',
        required: true,
      },
      {
        key: 'bentukKegiatan',
        label: '2. Bentuk Kegiatan / Program',
        placeholder: 'Contoh: Kajian interaktif, workshop kreatif, dan kampanye sosial',
        required: true,
      },
      {
        key: 'pembagianPeran',
        label: '3. Peran Masing-masing Pihak',
        placeholder: 'Contoh: RMC sebagai pelaksana teknis & komunitas; Mitra sebagai pendukung program & narasumber',
        required: true,
      },
      {
        key: 'rencanaWaktu',
        label: '4. Rencana Waktu / Periode',
        placeholder: 'Contoh: Mei – Juli 2026',
        required: true,
        halfWidth: true,
      },
      {
        key: 'namaDokumenLampiran',
        label: 'Nama Dokumen Lampiran Pertimbangan (Opsional)',
        placeholder: 'Contoh: Proposal Kerja Sama dan Profil Komunitas RMC',
        halfWidth: true,
      },
    ],
  },
  {
    id: 'EKS-10',
    code: 'TEMPLATE EKSTERNAL — 10',
    numberLabel: '10',
    category: 'Eksternal',
    name: 'Penawaran Kerja Sama',
    docTitle: 'PENAWARAN KERJA SAMA',
    description: 'Penawaran paket kolaborasi resmi RMC kepada instansi/perusahaan mitra.',
    defaultKind: 'MoU / Kerja Sama',
    signerMode: 'ketua',
    hasIssuanceLine: true,
    issuanceVerb: 'Ditetapkan/diterbitkan di:',
    cautionNote:
      'Ganti seluruh teks dalam tanda kurung siku [ ... ] sesuai kebutuhan. Hapus bagian yang tidak relevan sebelum surat diterbitkan.',
    fields: [
      {
        key: 'lampiran',
        label: 'Lampiran',
        placeholder: 'Proposal/portofolio / -',
        defaultValue: 'Proposal & Portofolio RMC',
        halfWidth: true,
      },
      {
        key: 'namaJabatanPenerima',
        label: 'Nama / Jabatan Penerima',
        placeholder: 'Contoh: Kepala Divisi Partnership',
        required: true,
        halfWidth: true,
      },
      {
        key: 'namaInstansi',
        label: 'Nama Instansi / Perusahaan',
        placeholder: 'Contoh: Yayasan Dakwah Kreatif Indonesia',
        required: true,
      },
      {
        key: 'namaProgramKegiatan',
        label: 'Nama Program / Kegiatan',
        placeholder: 'Contoh: Festival Komunitas Muslim Digital 2026',
        required: true,
      },
      {
        key: 'kebutuhanTujuanMitra',
        label: 'Kebutuhan / Tujuan Pihak yang Dituju',
        placeholder: 'Contoh: upaya perluasan edukasi generasi muda secara interaktif',
        required: true,
        halfWidth: true,
      },
      {
        key: 'kapasitasProgramRmc',
        label: 'Kapasitas / Program RMC',
        placeholder: 'Contoh: ekosistem komunitas aktif dan infrastruktur acara digital RMC',
        required: true,
        halfWidth: true,
      },
      {
        key: 'ringkasanProgram',
        label: '1. Program / Kegiatan (Nama & Ringkasan)',
        placeholder: 'Tuliskan nama dan ringkasan program',
        required: true,
      },
      {
        key: 'bentukKolaborasi',
        label: '2. Bentuk Kolaborasi (Dukungan / Partisipasi)',
        placeholder: 'Contoh: Co-branding, pengisi sesi kajian, atau dukungan fasilitas acara',
        required: true,
      },
      {
        key: 'manfaatMitra',
        label: '3. Manfaat Bagi Pihak Mitra',
        placeholder: 'Contoh: Eksposur media RMC, laporan dampak peserta, dan kolaborasi jangka panjang',
        required: true,
      },
      {
        key: 'periodePelaksanaan',
        label: '4. Periode Pelaksanaan',
        placeholder: 'Contoh: Juni 2026',
        required: true,
        halfWidth: true,
      },
      {
        key: 'mekanismeTindakLanjut',
        label: '5. Mekanisme Tindak Lanjut',
        placeholder: 'Contoh: Pertemuan koordinasi daring atau korespondensi via email resmi RMC',
        required: true,
        halfWidth: true,
      },
      {
        key: 'tempatPenetapan',
        label: 'Tempat Diterbitkan',
        placeholder: 'Contoh: Jakarta',
        required: true,
        halfWidth: true,
      },
      {
        key: 'tanggalPenetapan',
        label: 'Tanggal Diterbitkan',
        placeholder: 'Contoh: 20 Maret 2026',
        required: true,
        halfWidth: true,
      },
    ],
  },
  {
    id: 'EKS-11',
    code: 'TEMPLATE EKSTERNAL — 11',
    numberLabel: '11',
    category: 'Eksternal',
    name: 'Permohonan Audiensi',
    docTitle: 'PERMOHONAN AUDIENSI',
    description: 'Permohonan pertemuan/audiensi resmi dengan pejabat, tokoh, atau instansi eksternal.',
    defaultKind: 'Surat Keluar',
    signerMode: 'both',
    hasIssuanceLine: false,
    cautionNote:
      'Ganti seluruh teks dalam tanda kurung siku [ ... ] sesuai kebutuhan. Hapus bagian yang tidak relevan sebelum surat diterbitkan.',
    fields: [
      {
        key: 'lampiran',
        label: 'Lampiran',
        placeholder: 'Profil/proposal / -',
        defaultValue: 'Profil Komunitas RMC',
        halfWidth: true,
      },
      {
        key: 'namaJabatanPenerima',
        label: 'Nama / Jabatan Penerima',
        placeholder: 'Contoh: Direktur Operasional / Ketua Lembaga',
        required: true,
        halfWidth: true,
      },
      {
        key: 'namaInstansi',
        label: 'Nama Instansi',
        placeholder: 'Contoh: Lembaga Pengembangan Pemuda Nusantara',
        required: true,
        halfWidth: true,
      },
      {
        key: 'namaPejabatInstansi',
        label: 'Sebutan Pejabat / Instansi pada Isi Surat',
        placeholder: 'Contoh: jajaran pimpinan Lembaga Pengembangan Pemuda Nusantara',
        required: true,
        halfWidth: true,
      },
      {
        key: 'tujuanAudiensi',
        label: 'Tujuan Audiensi',
        placeholder: 'Contoh: silaturahmi kelembagaan dan pemaparan program pembinaan generasi muda',
        required: true,
        multiline: true,
      },
      {
        key: 'pokokBahasan1',
        label: '1. Pokok Pembahasan Pertama',
        placeholder: 'Contoh: Pengenalan profil dan capaian program Roblox Muslim Community',
        required: true,
      },
      {
        key: 'pokokBahasan2',
        label: '2. Pokok Pembahasan Kedua',
        placeholder: 'Contoh: Peluang sinergi kegiatan edukasi dan dakwah kreatif',
        required: true,
      },
      {
        key: 'harapanTindakLanjut',
        label: '3. Harapan atau Tindak Lanjut',
        placeholder: 'Contoh: Masukan strategis serta dukungan kelembagaan',
        required: true,
      },
      {
        key: 'usulanTanggalWaktu',
        label: 'Usulan Tanggal / Waktu Audiensi',
        placeholder: 'Contoh: Kamis, 2 April 2026 pukul 10.00 WIB',
        required: true,
      },
      {
        key: 'namaPic',
        label: 'Nama PIC',
        placeholder: 'Contoh: Intan Akmala Beauty',
        required: true,
        halfWidth: true,
      },
      {
        key: 'kontakResmi',
        label: 'Kontak Resmi PIC',
        placeholder: 'Contoh: 08xx-xxxx-xxxx / email resmi',
        required: true,
        halfWidth: true,
      },
    ],
  },
  {
    id: 'EKS-12',
    code: 'TEMPLATE EKSTERNAL — 12',
    numberLabel: '12',
    category: 'Eksternal',
    name: 'Undangan Resmi Eksternal',
    docTitle: 'UNDANGAN RESMI',
    description: 'Undangan eksternal untuk tamu undangan, narasumber, perwakilan, atau mitra.',
    defaultKind: 'Surat Keluar',
    signerMode: 'both',
    hasIssuanceLine: false,
    cautionNote:
      'Ganti seluruh teks dalam tanda kurung siku [ ... ] sesuai kebutuhan. Hapus bagian yang tidak relevan sebelum surat diterbitkan.',
    fields: [
      {
        key: 'lampiran',
        label: 'Lampiran',
        placeholder: 'Rundown/informasi kegiatan / -',
        defaultValue: 'Rundown Kegiatan',
        halfWidth: true,
      },
      {
        key: 'namaKegiatan',
        label: 'Nama Kegiatan (digunakan pada Perihal & Isi)',
        placeholder: 'Contoh: Kajian Akbar Pemuda & Launching Program RMC',
        required: true,
        halfWidth: true,
      },
      {
        key: 'namaJabatanPenerima',
        label: 'Nama / Jabatan Penerima',
        placeholder: 'Contoh: Ustadz Ahmad Fauzi / Ketua Komunitas Mitra',
        required: true,
        halfWidth: true,
      },
      {
        key: 'namaInstansi',
        label: 'Nama Instansi / Organisasi',
        placeholder: 'Contoh: Majelis Pemuda Digital Indonesia',
        required: true,
        halfWidth: true,
      },
      {
        key: 'kapasitasKehadiran',
        label: 'Hadir Sebagai',
        placeholder: 'tamu undangan / narasumber / perwakilan / mitra',
        required: true,
        halfWidth: true,
      },
      {
        key: 'peranDetail',
        label: 'Peran Undangan Detail (Opsional)',
        placeholder: 'Contoh: Pemateri sesi utama / Tamu kehormatan',
        halfWidth: true,
      },
      {
        key: 'hariTanggal',
        label: 'Hari / Tanggal',
        placeholder: 'Contoh: Minggu, 12 April 2026',
        required: true,
        halfWidth: true,
      },
      {
        key: 'waktu',
        label: 'Waktu (Pukul)',
        placeholder: 'Contoh: 19.30 – 21.00 WIB',
        required: true,
        halfWidth: true,
      },
      {
        key: 'tempatMedia',
        label: 'Tempat / Media',
        placeholder: 'Contoh: Auditorium Server RMC & Zoom Meeting',
        required: true,
        halfWidth: true,
      },
      {
        key: 'agendaSingkat',
        label: 'Agenda Singkat',
        placeholder: 'Contoh: Pembukaan, penyampaian materi, dan sesi diskusi interaktif',
        required: true,
        halfWidth: true,
      },
      {
        key: 'namaPic',
        label: 'Nama PIC Konfirmasi',
        placeholder: 'Contoh: Intan Akmala Beauty',
        required: true,
        halfWidth: true,
      },
      {
        key: 'kontak',
        label: 'Kontak Konfirmasi',
        placeholder: 'Contoh: 08xx-xxxx-xxxx',
        required: true,
        halfWidth: true,
      },
    ],
  },
  {
    id: 'EKS-13',
    code: 'TEMPLATE EKSTERNAL — 13',
    numberLabel: '13',
    category: 'Eksternal',
    name: 'Permohonan Sponsorship',
    docTitle: 'PERMOHONAN SPONSORSHIP',
    description: 'Pengajuan dukungan dana, barang, atau fasilitas kepada perusahaan/sponsor.',
    defaultKind: 'MoU / Kerja Sama',
    signerMode: 'ketua',
    hasIssuanceLine: true,
    issuanceVerb: 'Ditetapkan/diterbitkan di:',
    cautionNote:
      'Ganti seluruh teks dalam tanda kurung siku [ ... ] sesuai kebutuhan. Hapus bagian yang tidak relevan sebelum surat diterbitkan.',
    fields: [
      {
        key: 'lampiran',
        label: 'Lampiran',
        placeholder: 'Proposal sponsorship',
        defaultValue: 'Proposal sponsorship',
        required: true,
        halfWidth: true,
      },
      {
        key: 'namaKegiatan',
        label: 'Nama Kegiatan',
        placeholder: 'Contoh: RMC Ramadhan Fest & Islamic Creator Challenge 2026',
        required: true,
        halfWidth: true,
      },
      {
        key: 'namaJabatanPenerima',
        label: 'Nama / Jabatan Penerima',
        placeholder: 'Contoh: Manajer Brand & Sponsorship',
        required: true,
        halfWidth: true,
      },
      {
        key: 'namaInstansi',
        label: 'Nama Perusahaan / Instansi',
        placeholder: 'Contoh: PT Berkah Karya Indonesia',
        required: true,
        halfWidth: true,
      },
      {
        key: 'tanggalPeriode',
        label: 'Tanggal / Periode Pelaksanaan',
        placeholder: 'Contoh: 1–15 April 2026',
        required: true,
        halfWidth: true,
      },
      {
        key: 'bentukDukungan',
        label: 'Bentuk Dukungan yang Dibuka',
        placeholder: 'Contoh: dana, produk/hadiah kegiatan, fasilitas publikasi, atau layanan',
        required: true,
        halfWidth: true,
      },
      {
        key: 'tujuanSasaran',
        label: 'Tujuan dan Sasaran Kegiatan',
        placeholder: 'Contoh: mewadahi kreativitas positif pelajar dan pemuda muslim melalui kompetisi kreatif',
        required: true,
        multiline: true,
      },
      {
        key: 'namaPic',
        label: 'Nama PIC Pembahasan',
        placeholder: 'Contoh: Muhammad Alfi Maulana / PIC BWE RMC',
        required: true,
        halfWidth: true,
      },
      {
        key: 'kontakResmi',
        label: 'Kontak Resmi PIC',
        placeholder: 'Contoh: 08xx-xxxx-xxxx / email resmi',
        required: true,
        halfWidth: true,
      },
      {
        key: 'tempatPenetapan',
        label: 'Tempat Diterbitkan',
        placeholder: 'Contoh: Jakarta',
        required: true,
        halfWidth: true,
      },
      {
        key: 'tanggalPenetapan',
        label: 'Tanggal Diterbitkan',
        placeholder: 'Contoh: 15 Maret 2026',
        required: true,
        halfWidth: true,
      },
    ],
  },
  {
    id: 'EKS-14',
    code: 'TEMPLATE EKSTERNAL — 14',
    numberLabel: '14',
    category: 'Eksternal',
    name: 'Ucapan Terima Kasih',
    docTitle: 'UCAPAN TERIMA KASIH',
    description: 'Surat apresiasi resmi RMC kepada mitra, sponsor, narasumber, atau instansi.',
    defaultKind: 'Surat Keluar',
    signerMode: 'ketua',
    hasIssuanceLine: true,
    issuanceVerb: 'Ditetapkan/diterbitkan di:',
    cautionNote:
      'Ganti seluruh teks dalam tanda kurung siku [ ... ] sesuai kebutuhan. Hapus bagian yang tidak relevan sebelum surat diterbitkan.',
    fields: [
      {
        key: 'namaJabatanPenerima',
        label: 'Nama / Jabatan Penerima',
        placeholder: 'Contoh: Pimpinan / Manajer Kemitraan',
        required: true,
        halfWidth: true,
      },
      {
        key: 'namaInstansi',
        label: 'Nama Instansi / Perusahaan',
        placeholder: 'Contoh: PT Sahabat Digital Kreatif',
        required: true,
        halfWidth: true,
      },
      {
        key: 'namaPihak',
        label: 'Kepada (Nama Pihak di Isi Surat)',
        placeholder: 'Contoh: PT Sahabat Digital Kreatif / Ustadz Ahmad',
        required: true,
        halfWidth: true,
      },
      {
        key: 'bentukDukungan',
        label: 'Bentuk Dukungan / Partisipasi / Kontribusi',
        placeholder: 'Contoh: dukungan sponsorship dan partisipasi aktif',
        required: true,
        halfWidth: true,
      },
      {
        key: 'namaKegiatanProgram',
        label: 'Nama Kegiatan / Program',
        placeholder: 'Contoh: RMC Youth Dakwah Expo 2026',
        required: true,
        halfWidth: true,
      },
      {
        key: 'tanggalPeriode',
        label: 'Tanggal / Periode Pelaksanaan',
        placeholder: 'Contoh: 10–12 April 2026',
        required: true,
        halfWidth: true,
      },
      {
        key: 'dampakManfaat',
        label: 'Dampak atau Manfaat yang Relevan',
        placeholder: 'Contoh: kelancaran acara serta terselenggaranya edukasi bagi lebih dari 500 peserta',
        required: true,
        multiline: true,
      },
      {
        key: 'tempatPenetapan',
        label: 'Tempat Diterbitkan',
        placeholder: 'Contoh: Jakarta',
        required: true,
        halfWidth: true,
      },
      {
        key: 'tanggalPenetapan',
        label: 'Tanggal Diterbitkan',
        placeholder: 'Contoh: 15 April 2026',
        required: true,
        halfWidth: true,
      },
    ],
  },
  {
    id: 'EKS-15',
    code: 'TEMPLATE EKSTERNAL — 15',
    numberLabel: '15',
    category: 'Eksternal',
    name: 'Surat Balasan',
    docTitle: 'SURAT BALASAN',
    description: 'Tanggapan atau jawaban resmi RMC atas surat masuk dari instansi/mitra.',
    defaultKind: 'Surat Keluar',
    signerMode: 'both',
    hasIssuanceLine: false,
    cautionNote:
      'Ganti seluruh teks dalam tanda kurung siku [ ... ] sesuai kebutuhan. Hapus bagian yang tidak relevan sebelum surat diterbitkan.',
    fields: [
      {
        key: 'lampiran',
        label: 'Lampiran',
        placeholder: 'Jika ada / -',
        defaultValue: '-',
        halfWidth: true,
      },
      {
        key: 'perihalSuratMasuk',
        label: 'Perihal Surat Masuk yang Dibalas',
        placeholder: 'Contoh: Undangan Kolaborasi Event Pemuda',
        required: true,
        halfWidth: true,
      },
      {
        key: 'namaJabatanPenerima',
        label: 'Nama / Jabatan Penerima',
        placeholder: 'Contoh: Ketua Panitia / Sekretaris Jenderal',
        required: true,
        halfWidth: true,
      },
      {
        key: 'namaInstansi',
        label: 'Nama Instansi / Organisasi Penerima',
        placeholder: 'Contoh: Forum Kreatif Pemuda Nusantara',
        required: true,
        halfWidth: true,
      },
      {
        key: 'namaInstansiPengirim',
        label: 'Nama Instansi / Pengirim Surat Masuk',
        placeholder: 'Contoh: Forum Kreatif Pemuda Nusantara',
        required: true,
        halfWidth: true,
      },
      {
        key: 'nomorSuratMasuk',
        label: 'Nomor Surat Masuk',
        placeholder: 'Contoh: 045/FKPN/III/2026',
        required: true,
        halfWidth: true,
      },
      {
        key: 'tanggalSuratMasuk',
        label: 'Tanggal Surat Masuk',
        placeholder: 'Contoh: 10 Maret 2026',
        required: true,
        halfWidth: true,
      },
      {
        key: 'isiJawabanTanggapan',
        label: 'Isi Jawaban / Persetujuan / Penolakan / Klarifikasi',
        placeholder: 'Tuliskan jawaban, persetujuan/penolakan, klarifikasi, atau informasi yang diminta secara jelas dan berurutan.',
        required: true,
        multiline: true,
      },
      {
        key: 'syaratTindakLanjut',
        label: 'Syarat, Dokumen Pendukung, Jadwal, atau Tindak Lanjut (Opsional)',
        placeholder: 'Jika diperlukan, cantumkan syarat, jadwal koordinasi, atau langkah tindak lanjut.',
        multiline: true,
      },
    ],
  },
  {
    id: 'EKS-16',
    code: 'TEMPLATE EKSTERNAL — 16',
    numberLabel: '16',
    category: 'Eksternal',
    name: 'Surat Pengantar',
    docTitle: 'SURAT PENGANTAR',
    description: 'Pengantar pengiriman dokumen, proposal, laporan, atau berkas resmi RMC ke eksternal.',
    defaultKind: 'Surat Keluar',
    signerMode: 'both',
    hasIssuanceLine: false,
    cautionNote:
      'Ganti seluruh teks dalam tanda kurung siku [ ... ] sesuai kebutuhan. Hapus bagian yang tidak relevan sebelum surat diterbitkan.',
    fields: [
      {
        key: 'lampiran',
        label: 'Lampiran (Jumlah / Jenis Dokumen)',
        placeholder: 'Contoh: 2 (dua) berkas dokumen / 1 bundel proposal',
        required: true,
        halfWidth: true,
      },
      {
        key: 'namaDokumenKegiatan',
        label: 'Nama Dokumen / Kegiatan (Perihal)',
        placeholder: 'Contoh: Proposal & Berkas Administrasi Kemitraan',
        required: true,
        halfWidth: true,
      },
      {
        key: 'namaJabatanPenerima',
        label: 'Nama / Jabatan Penerima',
        placeholder: 'Contoh: Kepala Bagian Administrasi',
        required: true,
        halfWidth: true,
      },
      {
        key: 'namaInstansi',
        label: 'Nama Instansi / Organisasi',
        placeholder: 'Contoh: Yayasan Bina Muda Indonesia',
        required: true,
        halfWidth: true,
      },
      {
        key: 'namaDokumenBarang',
        label: 'Nama Dokumen / Barang / Berkas yang Diantarkan',
        placeholder: 'Contoh: berkas final perjanjian kerja sama dan laporan kegiatan',
        required: true,
        halfWidth: true,
      },
      {
        key: 'namaPihakInstansi',
        label: 'Nama Pihak / Instansi Tujuan',
        placeholder: 'Contoh: Yayasan Bina Muda Indonesia',
        required: true,
        halfWidth: true,
      },
      {
        key: 'tujuanPenyampaian',
        label: 'Keperluan / Tujuan Penyampaian',
        placeholder: 'Contoh: proses verifikasi administrasi dan penandatanganan kerja sama',
        required: true,
      },
      {
        key: 'item1',
        label: '1. Dokumen / Barang Pertama (Nama — Jumlah/Keterangan)',
        placeholder: 'Contoh: Dokumen MoU Resmi — 2 rangkap asli',
        required: true,
      },
      {
        key: 'item2',
        label: '2. Dokumen / Barang Kedua (Opsional)',
        placeholder: 'Contoh: Profil Komunitas RMC — 1 bundel',
      },
      {
        key: 'item3',
        label: '3. Dokumen Tambahan (Opsional)',
        placeholder: 'Contoh: Lampiran Rundown Kegiatan — 1 lembar',
      },
      {
        key: 'namaPic',
        label: 'Nama PIC Konfirmasi',
        placeholder: 'Contoh: Intan Akmala Beauty',
        required: true,
        halfWidth: true,
      },
      {
        key: 'kontak',
        label: 'Kontak PIC',
        placeholder: 'Contoh: 08xx-xxxx-xxxx',
        required: true,
        halfWidth: true,
      },
    ],
  },
];

export function getLetterTemplateById(id?: string): LetterTemplateDef | undefined {
  if (!id) return undefined;
  return LETTER_TEMPLATES.find((t) => t.id === id);
}

export function getTemplatesByCategory(category: LetterCategory): LetterTemplateDef[] {
  return LETTER_TEMPLATES.filter((t) => t.category === category);
}

export function resolveLetterCategory(letter: Pick<LetterRecord, 'category' | 'templateId' | 'kind' | 'no'>): LetterCategory {
  if (letter.category === 'Internal' || letter.category === 'Eksternal') {
    return letter.category;
  }
  if (letter.templateId) {
    const tpl = getLetterTemplateById(letter.templateId);
    if (tpl) return tpl.category;
    if (/^INT-/i.test(letter.templateId)) return 'Internal';
    if (/^EKS-/i.test(letter.templateId)) return 'Eksternal';
  }
  if (letter.kind === 'SK / Surat Tugas') return 'Internal';
  if (/\/INT\//i.test(letter.no)) return 'Internal';
  return 'Eksternal';
}

export function createInitialTemplateFields(
  template: LetterTemplateDef,
  dateYmd?: string
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of template.fields) {
    out[f.key] = f.defaultValue ?? '';
  }
  if (template.hasIssuanceLine) {
    if (!out.tempatPenetapan) out.tempatPenetapan = 'Jakarta';
    if (!out.tanggalPenetapan && dateYmd) {
      out.tanggalPenetapan = formatDateIndo(dateYmd);
    }
  }
  return out;
}

export function serializeLetterDraftPayload(payload: LetterDraftPayload): string {
  return JSON.stringify(payload);
}

export function parseLetterDraftPayload(raw?: string): LetterDraftPayload | null {
  if (!raw || !raw.trim()) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<LetterDraftPayload>;
    if (!parsed || typeof parsed.templateId !== 'string' || !parsed.fields) {
      return null;
    }
    return {
      version: 1,
      templateId: parsed.templateId,
      fields: typeof parsed.fields === 'object' && parsed.fields !== null ? parsed.fields : {},
      headerAddress: typeof parsed.headerAddress === 'string' ? parsed.headerAddress : undefined,
      headerContact: typeof parsed.headerContact === 'string' ? parsed.headerContact : undefined,
      includeStamp: typeof parsed.includeStamp === 'boolean' ? parsed.includeStamp : true,
    };
  } catch {
    return null;
  }
}

export function renderOfficialLetter(params: {
  templateId: string;
  no: string;
  date: string;
  fields: Record<string, string>;
  headerAddress?: string;
  headerContact?: string;
  includeStamp?: boolean;
}): RenderedOfficialLetter {
  const template =
    getLetterTemplateById(params.templateId) ?? LETTER_TEMPLATES[0];
  const f = params.fields;
  const val = (key: string) => String(f[key] ?? '').trim();
  const displayNo = params.no.trim();
  const formattedDate = formatDateIndo(params.date);
  const headerAddress = (params.headerAddress ?? '').trim() || RMC_COMPANY.ADDRESS;
  const headerContact =
    (params.headerContact ?? '').trim() ||
    `${RMC_COMPANY.EMAIL} | ${RMC_COMPANY.PHONE}`;
  const includeStamp = params.includeStamp ?? true;

  const missingFields: Array<{key: string; label: string}> = [];
  for (const def of template.fields) {
    if (def.required && !val(def.key)) {
      missingFields.push({key: def.key, label: def.label});
    }
  }

  const run = (text: string, opts?: Omit<LetterRichRun, 'text'>): LetterRichRun => ({
    text,
    ...opts,
  });

  const ph = (
    key: string,
    fallbackBracket: string,
    opts?: {transform?: (v: string) => string; bold?: boolean}
  ): LetterRichRun => {
    const raw = val(key);
    if (!raw) {
      return {
        text: `[${fallbackBracket}]`,
        isPlaceholder: true,
        bold: opts?.bold,
      };
    }
    return {
      text: opts?.transform ? opts.transform(raw) : raw,
      isPlaceholder: false,
      bold: opts?.bold,
    };
  };

  const noRun: LetterRichRun = displayNo
    ? run(displayNo)
    : run('[Nomor Surat / Otomatis saat simpan]', {isPlaceholder: true});

  const issuancePlace = val('tempatPenetapan') || '[Tempat]';
  const issuanceDate = val('tanggalPenetapan') || formattedDate || '[Tanggal Bulan Tahun]';

  let metaRows: Array<{label: string; runs: LetterRichRun[]}> = [];
  let subtitleLines: string[] = [];
  let blocks: LetterBlock[] = [];
  let computedSubject = '';
  let computedRecipient = '';

  const lampiranText = val('lampiran') || '-';

  switch (template.id) {
    case 'INT-01': {
      computedSubject = val('namaRapatKegiatan')
        ? `Undangan ${val('namaRapatKegiatan')}`
        : 'Undangan Kegiatan Internal';
      computedRecipient = val('kepada') || 'Pengurus RMC';
      metaRows = [
        {label: 'Nomor', runs: [noRun]},
        {label: 'Lampiran', runs: [run(lampiranText)]},
        {
          label: 'Perihal',
          runs: [run('Undangan '), ph('namaRapatKegiatan', 'Nama Rapat/Kegiatan')],
        },
        {
          label: 'Kepada',
          runs: [
            run('Yth. '),
            ph('kepada', 'Nama/Jabatan/Divisi'),
            run(' di tempat'),
          ],
        },
      ];
      blocks = [
        {type: 'paragraph', runs: [run('Assalamu’alaikum warahmatullahi wabarakatuh.')]},
        {type: 'paragraph', runs: [run('Dengan hormat,')]},
        {
          type: 'paragraph',
          runs: [
            run('Dalam rangka '),
            ph('tujuanLatarBelakang', 'tujuan atau latar belakang kegiatan'),
            run(', kami mengundang Saudara/i untuk menghadiri '),
            ph('namaRapatKegiatan', 'nama rapat/kegiatan'),
            run(' yang akan dilaksanakan pada:'),
          ],
        },
        {
          type: 'keyValue',
          rows: [
            {label: 'Hari/Tanggal', runs: [ph('hariTanggal', 'Hari, tanggal bulan tahun')]},
            {label: 'Waktu', runs: [ph('waktu', 'Pukul')]},
            {label: 'Tempat/Media', runs: [ph('tempatMedia', 'Lokasi atau tautan')]},
            {label: 'Agenda', runs: [ph('agenda', 'Agenda kegiatan')]},
          ],
        },
        {
          type: 'paragraph',
          runs: [
            run('Mengingat pentingnya agenda tersebut, kami mengharapkan kehadiran Saudara/i tepat waktu. Apabila terdapat halangan, mohon menyampaikan konfirmasi kepada '),
            ph('picKonfirmasi', 'PIC/kontak'),
            run('.'),
          ],
        },
        {
          type: 'paragraph',
          runs: [
            run('Demikian undangan ini kami sampaikan. Atas perhatian dan kehadirannya, kami ucapkan terima kasih.'),
          ],
        },
        {type: 'paragraph', runs: [run('Wassalamu’alaikum warahmatullahi wabarakatuh.')]},
      ];
      break;
    }

    case 'INT-02': {
      computedSubject = val('topik')
        ? `Pemberitahuan ${val('topik')}`
        : 'Surat Pemberitahuan Internal';
      computedRecipient = val('sasaran')
        ? `Seluruh ${val('sasaran')} RMC`
        : 'Seluruh Pengurus & Anggota RMC';
      metaRows = [
        {label: 'Nomor', runs: [noRun]},
        {label: 'Lampiran', runs: [run(lampiranText)]},
        {label: 'Perihal', runs: [run('Pemberitahuan '), ph('topik', 'Topik')]},
        {
          label: 'Kepada',
          runs: [
            run('Yth. Seluruh '),
            ph('sasaran', 'Pengurus/Anggota/Divisi'),
            run(' RMC'),
          ],
        },
      ];
      blocks = [
        {type: 'paragraph', runs: [run('Assalamu’alaikum warahmatullahi wabarakatuh.')]},
        {type: 'paragraph', runs: [run('Dengan hormat,')]},
        {
          type: 'paragraph',
          runs: [
            run('Melalui surat ini, kami menyampaikan pemberitahuan mengenai '),
            ph('pokokInformasi', 'pokok informasi'),
            run('. Sehubungan dengan hal tersebut, berikut informasi yang perlu diperhatikan:'),
          ],
        },
        {
          type: 'numberedList',
          items: [
            {numberLabel: '1.', runs: [ph('poin1', 'Informasi/poin pertama')]},
            {numberLabel: '2.', runs: [ph('poin2', 'Informasi/poin kedua')]},
            {
              numberLabel: '3.',
              runs: [ph('poin3', 'Tanggal mulai berlaku atau tindak lanjut')],
            },
          ],
        },
        {
          type: 'paragraph',
          runs: [
            run('Kami mengharapkan seluruh pihak terkait dapat memperhatikan dan menindaklanjuti informasi tersebut sesuai tanggung jawab masing-masing.'),
          ],
        },
        {
          type: 'paragraph',
          runs: [
            run('Demikian pemberitahuan ini disampaikan. Atas perhatian dan kerja samanya, kami ucapkan terima kasih.'),
          ],
        },
        {type: 'paragraph', runs: [run('Wassalamu’alaikum warahmatullahi wabarakatuh.')]},
      ];
      break;
    }

    case 'INT-03': {
      computedSubject = val('topikKebijakan')
        ? `Edaran ${val('topikKebijakan')}`
        : 'Surat Edaran Internal';
      computedRecipient = val('kepada') || 'Seluruh Pengurus dan Anggota RMC';
      metaRows = [
        {label: 'Nomor', runs: [noRun]},
        {label: 'Lampiran', runs: [run(lampiranText)]},
        {
          label: 'Perihal',
          runs: [run('Edaran '), ph('topikKebijakan', 'Topik/Kebijakan')],
        },
        {
          label: 'Kepada',
          runs: [run('Yth. '), ph('kepada', 'Seluruh Pengurus dan Anggota RMC')],
        },
      ];
      blocks = [
        {type: 'paragraph', runs: [run('Assalamu’alaikum warahmatullahi wabarakatuh.')]},
        {
          type: 'paragraph',
          runs: [
            run('Dalam rangka '),
            ph('latarBelakangTujuan', 'latar belakang/tujuan'),
            run(', serta untuk menjaga ketertiban dan kelancaran pelaksanaan kegiatan komunitas, dengan ini disampaikan edaran sebagai berikut:'),
          ],
        },
        {
          type: 'numberedList',
          items: [
            {numberLabel: '1.', runs: [ph('ketentuan1', 'Instruksi/ketentuan pertama')]},
            {numberLabel: '2.', runs: [ph('ketentuan2', 'Instruksi/ketentuan kedua')]},
            {
              numberLabel: '3.',
              runs: [ph('pihakBertanggungJawab', 'Pihak yang bertanggung jawab')],
            },
            {numberLabel: '4.', runs: [ph('waktuMulaiBerlaku', 'Waktu mulai berlaku')]},
          ],
        },
        {
          type: 'paragraph',
          runs: [
            run('Seluruh pengurus dan anggota diminta untuk memperhatikan serta melaksanakan ketentuan tersebut dengan penuh tanggung jawab. Hal-hal yang belum diatur dalam edaran ini akan disampaikan kemudian apabila diperlukan.'),
          ],
        },
        {
          type: 'paragraph',
          runs: [
            run('Demikian edaran ini diterbitkan untuk menjadi perhatian dan dilaksanakan sebagaimana mestinya.'),
          ],
        },
        {type: 'paragraph', runs: [run('Wassalamu’alaikum warahmatullahi wabarakatuh.')]},
      ];
      break;
    }

    case 'INT-04': {
      computedSubject = val('tingkatTeguran')
        ? `Teguran ${val('tingkatTeguran')} — ${val('namaPenerima') || 'Internal'}`
        : 'Surat Teguran Internal';
      computedRecipient = [val('namaPenerima'), val('jabatanDivisi')]
        .filter(Boolean)
        .join(' · ') || 'Penerima Teguran';
      metaRows = [
        {label: 'Nomor', runs: [noRun]},
        {
          label: 'Lampiran',
          runs: [run(val('lampiran') || '-')],
        },
        {
          label: 'Perihal',
          runs: [run('Teguran '), ph('tingkatTeguran', 'Pertama/Kedua/Tertulis')],
        },
        {
          label: 'Kepada',
          runs: [
            run('Yth. '),
            ph('namaPenerima', 'Nama Penerima'),
            run('\n'),
            ph('jabatanDivisi', 'Jabatan/Divisi'),
          ],
        },
      ];
      blocks = [
        {type: 'paragraph', runs: [run('Assalamu’alaikum warahmatullahi wabarakatuh.')]},
        {type: 'paragraph', runs: [run('Dengan hormat,')]},
        {
          type: 'paragraph',
          runs: [
            run('Berdasarkan evaluasi dan/atau laporan mengenai pelaksanaan tugas, kami menemukan adanya hal yang perlu menjadi perhatian, yaitu '),
            ph(
              'uraianTindakan',
              'uraikan tindakan, kelalaian, atau pelanggaran secara faktual dan spesifik'
            ),
            run(' pada '),
            ph('waktuKejadian', 'waktu/periode kejadian'),
            run('.'),
          ],
        },
        {
          type: 'paragraph',
          runs: [
            run('Hal tersebut perlu diperbaiki karena '),
            ph(
              'dampakKetentuan',
              'jelaskan dampak atau ketentuan/tanggung jawab yang tidak dipenuhi'
            ),
            run('. Melalui surat ini, kami menyampaikan teguran agar Saudara/i:'),
          ],
        },
        {
          type: 'numberedList',
          items: [
            {
              numberLabel: '1.',
              runs: [ph('tindakanPerbaikan', 'Tindakan perbaikan yang diminta')],
            },
            {
              numberLabel: '2.',
              runs: [ph('batasWaktuPenyelesaian', 'Batas waktu penyelesaian')],
            },
            {
              numberLabel: '3.',
              runs: [
                ph(
                  'caraKlarifikasi',
                  'Cara menyampaikan klarifikasi atau laporan tindak lanjut'
                ),
              ],
            },
          ],
        },
        {
          type: 'paragraph',
          runs: [
            run('Surat teguran ini dimaksudkan sebagai langkah pembinaan dan penertiban internal. Saudara/i dapat menyampaikan klarifikasi secara tertulis kepada '),
            ph('picKlarifikasi', 'pihak/PIC'),
            run(' paling lambat '),
            ph('batasTanggalKlarifikasi', 'tanggal'),
            run('.'),
          ],
        },
        {
          type: 'paragraph',
          runs: [
            run('Demikian disampaikan untuk menjadi perhatian dan dilaksanakan dengan penuh tanggung jawab.'),
          ],
        },
        {type: 'paragraph', runs: [run('Wassalamu’alaikum warahmatullahi wabarakatuh.')]},
      ];
      break;
    }

    case 'INT-05': {
      computedSubject = val('judulKeputusan') || 'Surat Keputusan Ketua RMC';
      computedRecipient = val('sasaranArsip') || 'Seluruh Pengurus RMC';
      metaRows = [
        {
          label: 'Nomor',
          runs: [
            displayNo
              ? run(displayNo)
              : run('[Nomor SK]', {isPlaceholder: true}),
          ],
        },
        {label: 'Tentang', runs: [ph('judulKeputusan', 'Judul keputusan')]},
      ];
      subtitleLines = [
        'BISMILLAHIRRAHMANIRRAHIM',
        'KETUA ROBLOX MUSLIM COMMUNITY,',
      ];
      const mengingatItems: Array<{prefix: string; runs: LetterRichRun[]}> = [
        {prefix: '1.', runs: [ph('mengingat1', 'Dasar/ketentuan internal RMC')]},
      ];
      if (val('mengingat2')) {
        mengingatItems.push({prefix: '2.', runs: [run(val('mengingat2'))]});
      } else {
        mengingatItems.push({
          prefix: '2.',
          runs: [run('[Keputusan atau dokumen terkait, jika ada].', {isPlaceholder: true})],
        });
      }
      blocks = [
        {
          type: 'skDecisionBlock',
          label: 'Menimbang:',
          rows: [
            {
              prefix: 'a.',
              runs: [
                run('bahwa '),
                ph('menimbangA', 'alasan/pertimbangan pertama'),
                run(';'),
              ],
            },
            {
              prefix: 'b.',
              runs: [
                run('bahwa '),
                ph('menimbangB', 'alasan/pertimbangan kedua'),
                run(';'),
              ],
            },
            {
              prefix: 'c.',
              runs: [
                run('bahwa berdasarkan pertimbangan tersebut, perlu menetapkan keputusan tentang '),
                ph('pokokKeputusan', 'pokok keputusan'),
                run('.'),
              ],
            },
          ],
        },
        {
          type: 'skDecisionBlock',
          label: 'Mengingat:',
          rows: mengingatItems,
        },
        {
          type: 'centerHeading',
          text: 'MEMUTUSKAN:',
          bold: true,
        },
        {
          type: 'skArticle',
          label: 'Menetapkan:',
          runs: [
            run('KEPUTUSAN KETUA ROBLOX MUSLIM COMMUNITY TENTANG '),
            ph('judulKeputusan', 'JUDUL KEPUTUSAN', {
              transform: (v) => v.toUpperCase(),
              bold: true,
            }),
            run('.'),
          ],
        },
        {
          type: 'skArticle',
          label: 'KESATU:',
          runs: [ph('kesatu', 'Isi keputusan pertama secara jelas')],
        },
        {
          type: 'skArticle',
          label: 'KEDUA:',
          runs: [ph('kedua', 'Penanggung jawab/pihak yang ditetapkan')],
        },
        {
          type: 'skArticle',
          label: 'KETIGA:',
          runs: [ph('ketiga', 'Masa berlaku atau ketentuan pelaksanaan')],
        },
        {
          type: 'skArticle',
          label: 'KEEMPAT:',
          runs: [
            run('Keputusan ini mulai berlaku pada tanggal ditetapkan. Apabila di kemudian hari terdapat kekeliruan, akan dilakukan perbaikan sebagaimana mestinya.'),
          ],
        },
      ];
      break;
    }

    case 'INT-06': {
      computedSubject = val('uraianKegiatan')
        ? `Surat Mandat — ${val('uraianKegiatan').slice(0, 60)}`
        : 'Pemberian Mandat';
      computedRecipient = [val('namaPenerima'), val('jabatanDivisi')]
        .filter(Boolean)
        .join(' · ') || 'Penerima Mandat';
      metaRows = [
        {label: 'Nomor', runs: [noRun]},
        {label: 'Perihal', runs: [run('Pemberian Mandat')]},
      ];
      const mandatScope: Array<{numberLabel: string; runs: LetterRichRun[]}> = [
        {numberLabel: '1.', runs: [ph('ruangLingkup1', 'Ruang lingkup kewenangan pertama')]},
        {numberLabel: '2.', runs: [ph('ruangLingkup2', 'Ruang lingkup kewenangan kedua')]},
      ];
      if (val('batasanKewenangan')) {
        mandatScope.push({numberLabel: '3.', runs: [run(val('batasanKewenangan'))]});
      }
      blocks = [
        {type: 'paragraph', runs: [run('Yang bertanda tangan di bawah ini:')]},
        {
          type: 'keyValue',
          rows: [
            {label: 'Nama', runs: [run(RMC_KETUA_NAME)]},
            {label: 'Jabatan', runs: [run('Ketua Roblox Muslim Community')]},
          ],
        },
        {type: 'paragraph', runs: [run('Dengan ini memberikan mandat kepada:')]},
        {
          type: 'keyValue',
          rows: [
            {label: 'Nama', runs: [ph('namaPenerima', 'Nama penerima mandat')]},
            {label: 'Jabatan/Divisi', runs: [ph('jabatanDivisi', 'Jabatan/Divisi')]},
          ],
        },
        {
          type: 'paragraph',
          runs: [
            run('Untuk mewakili Roblox Muslim Community dalam/untuk '),
            ph('uraianKegiatan', 'uraian kegiatan atau kewenangan yang dimandatkan'),
            run(', dengan ruang lingkup sebagai berikut:'),
          ],
        },
        {type: 'numberedList', items: mandatScope},
        {
          type: 'paragraph',
          runs: [
            run('Mandat ini berlaku sejak '),
            ph('tanggalMulai', 'tanggal mulai'),
            run(' sampai dengan '),
            ph('tanggalBerakhir', 'tanggal berakhir/selesainya tugas'),
            run(' dan tidak dapat dialihkan kepada pihak lain tanpa persetujuan tertulis Ketua RMC.'),
          ],
        },
        {
          type: 'paragraph',
          runs: [
            run('Demikian surat mandat ini dibuat untuk dilaksanakan dengan penuh tanggung jawab.'),
          ],
        },
      ];
      break;
    }

    case 'INT-07': {
      computedSubject = val('namaKegiatan')
        ? `Surat Tugas — ${val('namaKegiatan')}`
        : 'Surat Tugas';
      computedRecipient = [val('namaDitugaskan'), val('jabatanDivisi')]
        .filter(Boolean)
        .join(' · ') || 'Penerima Tugas';
      metaRows = [
        {label: 'Nomor', runs: [noRun]},
        {label: 'Lampiran', runs: [run(lampiranText)]},
        {label: 'Perihal', runs: [run('Surat Tugas')]},
      ];
      blocks = [
        {
          type: 'paragraph',
          runs: [
            run('Yang bertanda tangan di bawah ini, Ketua Roblox Muslim Community, memberikan tugas kepada:'),
          ],
        },
        {
          type: 'keyValue',
          rows: [
            {label: 'Nama', runs: [ph('namaDitugaskan', 'Nama yang ditugaskan')]},
            {label: 'Jabatan/Divisi', runs: [ph('jabatanDivisi', 'Jabatan/Divisi')]},
            {
              label: 'ID/Identitas internal',
              runs: [run(val('idInternal') || '-')],
            },
          ],
        },
        {
          type: 'paragraph',
          runs: [run('Untuk melaksanakan tugas sebagai berikut:')],
        },
        {
          type: 'numberedList',
          items: [
            {
              numberLabel: '1.',
              runs: [run('Nama kegiatan/pekerjaan : '), ph('namaKegiatan', 'Nama')],
            },
            {
              numberLabel: '2.',
              runs: [run('Tujuan : '), ph('tujuanPenugasan', 'Tujuan penugasan')],
            },
            {
              numberLabel: '3.',
              runs: [
                run('Waktu pelaksanaan : '),
                ph('waktuPelaksanaan', 'Tanggal/periode'),
              ],
            },
            {
              numberLabel: '4.',
              runs: [run('Tempat/media : '), ph('tempatMedia', 'Lokasi/media')],
            },
            {
              numberLabel: '5.',
              runs: [
                run('Uraian tugas : '),
                ph('uraianTugas', 'Rincian tugas dan hasil yang diharapkan'),
              ],
            },
          ],
        },
        {
          type: 'paragraph',
          runs: [
            run('Penerima tugas wajib melaksanakan penugasan dengan penuh tanggung jawab serta menyampaikan laporan hasil pelaksanaan kepada '),
            ph('atasanPicLaporan', 'atasan/PIC'),
            run(' paling lambat '),
            ph('batasTanggalLaporan', 'tanggal'),
            run('.'),
          ],
        },
        {
          type: 'paragraph',
          runs: [
            run('Demikian surat tugas ini diterbitkan untuk dilaksanakan sebagaimana mestinya.'),
          ],
        },
      ];
      break;
    }

    case 'INT-08': {
      computedSubject = val('namaLengkap')
        ? `Surat Keterangan — ${val('namaLengkap')}`
        : 'Surat Keterangan';
      computedRecipient = val('namaLengkap') || 'Penerima Keterangan';
      metaRows = [
        {label: 'Nomor', runs: [noRun]},
        {label: 'Perihal', runs: [run('Surat Keterangan')]},
      ];
      blocks = [
        {type: 'paragraph', runs: [run('Yang bertanda tangan di bawah ini:')]},
        {
          type: 'keyValue',
          rows: [
            {label: 'Nama', runs: [run(RMC_KETUA_NAME)]},
            {label: 'Jabatan', runs: [run('Ketua Roblox Muslim Community')]},
          ],
        },
        {type: 'paragraph', runs: [run('Dengan ini menerangkan bahwa:')]},
        {
          type: 'keyValue',
          rows: [
            {label: 'Nama', runs: [ph('namaLengkap', 'Nama lengkap')]},
            {
              label: 'Jabatan/Status',
              runs: [ph('jabatanStatus', 'Jabatan/anggota/pengurus')],
            },
            {label: 'Divisi', runs: [run(val('divisi') || '-')]},
            {label: 'Periode', runs: [run(val('periode') || '-')]},
          ],
        },
        {
          type: 'paragraph',
          runs: [
            run('Benar yang bersangkutan '),
            ph('uraianKeterangan', 'uraian keterangan yang diterangkan secara spesifik'),
            run('. Surat keterangan ini dibuat berdasarkan data administrasi komunitas dan diberikan kepada yang bersangkutan untuk dipergunakan sebagaimana mestinya.'),
          ],
        },
        {
          type: 'paragraph',
          runs: [run('Demikian surat keterangan ini dibuat dengan sebenarnya.')],
        },
      ];
      break;
    }

    // =========================================================================
    // KATEGORI 2: SURAT EKSTERNAL (09 - 16)
    // =========================================================================
    case 'EKS-09': {
      computedSubject = val('bentukKerjaSama')
        ? `Permohonan Kerja Sama — ${val('namaInstansi') || val('bentukKerjaSama')}`
        : 'Permohonan Kerja Sama';
      computedRecipient = [val('namaInstansi'), val('namaJabatanPenerima')]
        .filter(Boolean)
        .join(' · ') || 'Mitra Kerja Sama';
      metaRows = [
        {label: 'Nomor', runs: [noRun]},
        {label: 'Lampiran', runs: [run(lampiranText)]},
        {label: 'Perihal', runs: [run('Permohonan Kerja Sama')]},
        {
          label: 'Kepada',
          runs: [
            run('Yth. '),
            ph('namaJabatanPenerima', 'Nama/Jabatan'),
            run('\n'),
            ph('namaInstansi', 'Nama Instansi/Perusahaan'),
            run('\ndi tempat'),
          ],
        },
      ];
      const lampiranClosing: LetterRichRun[] = val('namaDokumenLampiran')
        ? [
            run(' Sebagai bahan pertimbangan, bersama surat ini kami lampirkan '),
            run(val('namaDokumenLampiran')),
            run('.'),
          ]
        : [];
      blocks = [
        {type: 'paragraph', runs: [run('Assalamu’alaikum warahmatullahi wabarakatuh.')]},
        {type: 'paragraph', runs: [run('Dengan hormat,')]},
        {
          type: 'paragraph',
          runs: [
            run('Perkenalkan, kami dari Roblox Muslim Community (RMC), sebuah komunitas yang berfokus pada '),
            ph('fokusKomunitas', 'deskripsi singkat kegiatan/fokus komunitas sesuai profil resmi'),
            run('.'),
          ],
        },
        {
          type: 'paragraph',
          runs: [
            run('Sehubungan dengan '),
            ph('latarBelakangKolaborasi', 'latar belakang atau peluang kolaborasi'),
            run(', kami bermaksud mengajukan kerja sama dengan '),
            ph('namaPihak', 'nama pihak'),
            run(' dalam bentuk '),
            ph('bentukKerjaSama', 'bentuk kerja sama yang diusulkan'),
            run('. Adapun gambaran awal kolaborasi tersebut meliputi:'),
          ],
        },
        {
          type: 'numberedList',
          items: [
            {numberLabel: '1.', runs: [run('Tujuan kerja sama: '), ph('tujuan', 'Tujuan')]},
            {
              numberLabel: '2.',
              runs: [run('Bentuk kegiatan/program: '), ph('bentukKegiatan', 'Bentuk')],
            },
            {
              numberLabel: '3.',
              runs: [
                run('Peran masing-masing pihak: '),
                ph('pembagianPeran', 'Pembagian peran'),
              ],
            },
            {
              numberLabel: '4.',
              runs: [run('Rencana waktu: '), ph('rencanaWaktu', 'Waktu/periode')],
            },
          ],
        },
        {
          type: 'paragraph',
          runs: [
            run('Kami berharap dapat mendiskusikan usulan ini lebih lanjut agar bentuk kerja sama dapat disesuaikan dengan kebutuhan dan kesepakatan kedua belah pihak.'),
            ...lampiranClosing,
          ],
        },
        {
          type: 'paragraph',
          runs: [
            run('Demikian permohonan ini kami sampaikan. Atas perhatian dan kesempatan yang diberikan, kami ucapkan terima kasih.'),
          ],
        },
        {type: 'paragraph', runs: [run('Wassalamu’alaikum warahmatullahi wabarakatuh.')]},
      ];
      break;
    }

    case 'EKS-10': {
      computedSubject = val('namaProgramKegiatan')
        ? `Penawaran Kerja Sama — ${val('namaProgramKegiatan')}`
        : 'Penawaran Kerja Sama';
      computedRecipient = [val('namaInstansi'), val('namaJabatanPenerima')]
        .filter(Boolean)
        .join(' · ') || 'Calon Mitra';
      metaRows = [
        {label: 'Nomor', runs: [noRun]},
        {label: 'Lampiran', runs: [run(lampiranText)]},
        {label: 'Perihal', runs: [run('Penawaran Kerja Sama')]},
        {
          label: 'Kepada',
          runs: [
            run('Yth. '),
            ph('namaJabatanPenerima', 'Nama/Jabatan'),
            run('\n'),
            ph('namaInstansi', 'Nama Instansi/Perusahaan'),
            run('\ndi tempat'),
          ],
        },
      ];
      blocks = [
        {type: 'paragraph', runs: [run('Assalamu’alaikum warahmatullahi wabarakatuh.')]},
        {type: 'paragraph', runs: [run('Dengan hormat,')]},
        {
          type: 'paragraph',
          runs: [
            run('Melalui surat ini, Roblox Muslim Community (RMC) bermaksud menawarkan peluang kerja sama kepada '),
            ph('namaInstansi', 'nama instansi/perusahaan'),
            run(' dalam pelaksanaan '),
            ph('namaProgramKegiatan', 'nama program/kegiatan'),
            run('.'),
          ],
        },
        {
          type: 'paragraph',
          runs: [
            run('Kami melihat adanya kesesuaian antara '),
            ph('kebutuhanTujuanMitra', 'kebutuhan/tujuan pihak yang dituju'),
            run(' dengan '),
            ph('kapasitasProgramRmc', 'kapasitas/program RMC'),
            run('. Bentuk penawaran kerja sama yang kami ajukan adalah sebagai berikut:'),
          ],
        },
        {
          type: 'numberedList',
          items: [
            {
              numberLabel: '1.',
              runs: [run('Program/kegiatan: '), ph('ringkasanProgram', 'Nama dan ringkasan')],
            },
            {
              numberLabel: '2.',
              runs: [
                run('Bentuk kolaborasi: '),
                ph('bentukKolaborasi', 'Bentuk dukungan/partisipasi'),
              ],
            },
            {
              numberLabel: '3.',
              runs: [run('Manfaat bagi pihak mitra: '), ph('manfaatMitra', 'Manfaat')],
            },
            {
              numberLabel: '4.',
              runs: [run('Periode pelaksanaan: '), ph('periodePelaksanaan', 'Periode')],
            },
            {
              numberLabel: '5.',
              runs: [
                run('Mekanisme tindak lanjut: '),
                ph('mekanismeTindakLanjut', 'Kontak/pertemuan/pembahasan'),
              ],
            },
          ],
        },
        {
          type: 'paragraph',
          runs: [
            run('Rincian lebih lanjut dapat dibahas bersama dan dituangkan dalam dokumen kesepakatan apabila penawaran ini memperoleh tanggapan positif. Kami terbuka untuk menyesuaikan konsep sesuai kebutuhan kedua belah pihak.'),
          ],
        },
        {
          type: 'paragraph',
          runs: [
            run('Demikian penawaran ini kami sampaikan. Atas perhatian dan kesempatan untuk menjalin kolaborasi, kami ucapkan terima kasih.'),
          ],
        },
        {type: 'paragraph', runs: [run('Wassalamu’alaikum warahmatullahi wabarakatuh.')]},
      ];
      break;
    }

    case 'EKS-11': {
      computedSubject = val('namaInstansi')
        ? `Permohonan Audiensi — ${val('namaInstansi')}`
        : 'Permohonan Audiensi';
      computedRecipient = [val('namaInstansi'), val('namaJabatanPenerima')]
        .filter(Boolean)
        .join(' · ') || 'Instansi Tujuan';
      metaRows = [
        {label: 'Nomor', runs: [noRun]},
        {label: 'Lampiran', runs: [run(lampiranText)]},
        {label: 'Perihal', runs: [run('Permohonan Audiensi')]},
        {
          label: 'Kepada',
          runs: [
            run('Yth. '),
            ph('namaJabatanPenerima', 'Nama/Jabatan'),
            run('\n'),
            ph('namaInstansi', 'Nama Instansi'),
            run('\ndi tempat'),
          ],
        },
      ];
      blocks = [
        {type: 'paragraph', runs: [run('Assalamu’alaikum warahmatullahi wabarakatuh.')]},
        {type: 'paragraph', runs: [run('Dengan hormat,')]},
        {
          type: 'paragraph',
          runs: [
            run('Dalam rangka '),
            ph('tujuanAudiensi', 'tujuan audiensi'),
            run(', kami dari Roblox Muslim Community (RMC) bermaksud mengajukan permohonan audiensi dengan '),
            ph('namaPejabatInstansi', 'nama pejabat/instansi'),
            run('.'),
          ],
        },
        {
          type: 'paragraph',
          runs: [
            run('Adapun maksud dan pokok pembahasan yang kami harapkan dalam audiensi tersebut meliputi:'),
          ],
        },
        {
          type: 'numberedList',
          items: [
            {numberLabel: '1.', runs: [ph('pokokBahasan1', 'Pokok pembahasan pertama')]},
            {numberLabel: '2.', runs: [ph('pokokBahasan2', 'Pokok pembahasan kedua')]},
            {numberLabel: '3.', runs: [ph('harapanTindakLanjut', 'Harapan atau tindak lanjut')]},
          ],
        },
        {
          type: 'paragraph',
          runs: [
            run('Kami mengharapkan kesediaan Bapak/Ibu untuk memberikan waktu audiensi pada '),
            ph('usulanTanggalWaktu', 'usulan tanggal/waktu'),
            run(', atau pada waktu lain sesuai ketersediaan pihak Bapak/Ibu. Untuk koordinasi lebih lanjut, dapat menghubungi '),
            ph('namaPic', 'nama PIC'),
            run(' melalui '),
            ph('kontakResmi', 'kontak resmi'),
            run('.'),
          ],
        },
        {
          type: 'paragraph',
          runs: [
            run('Demikian permohonan ini kami sampaikan. Atas perhatian dan kesediaannya, kami ucapkan terima kasih.'),
          ],
        },
        {type: 'paragraph', runs: [run('Wassalamu’alaikum warahmatullahi wabarakatuh.')]},
      ];
      break;
    }

    case 'EKS-12': {
      computedSubject = val('namaKegiatan')
        ? `Undangan ${val('namaKegiatan')}`
        : 'Undangan Resmi Eksternal';
      computedRecipient = [val('namaInstansi'), val('namaJabatanPenerima')]
        .filter(Boolean)
        .join(' · ') || 'Tamu Undangan Eksternal';
      metaRows = [
        {label: 'Nomor', runs: [noRun]},
        {label: 'Lampiran', runs: [run(lampiranText)]},
        {label: 'Perihal', runs: [run('Undangan '), ph('namaKegiatan', 'Nama Kegiatan')]},
        {
          label: 'Kepada',
          runs: [
            run('Yth. '),
            ph('namaJabatanPenerima', 'Nama/Jabatan'),
            run('\n'),
            ph('namaInstansi', 'Nama Instansi/Organisasi'),
            run('\ndi tempat'),
          ],
        },
      ];
      const kvRows: Array<{label: string; runs: LetterRichRun[]}> = [
        {label: 'Hari/Tanggal', runs: [ph('hariTanggal', 'Hari, tanggal bulan tahun')]},
        {label: 'Waktu', runs: [ph('waktu', 'Pukul')]},
        {label: 'Tempat/Media', runs: [ph('tempatMedia', 'Lokasi/tautan')]},
        {label: 'Agenda', runs: [ph('agendaSingkat', 'Agenda singkat')]},
      ];
      if (val('peranDetail')) {
        kvRows.push({label: 'Peran undangan', runs: [run(val('peranDetail'))]});
      }
      blocks = [
        {type: 'paragraph', runs: [run('Assalamu’alaikum warahmatullahi wabarakatuh.')]},
        {type: 'paragraph', runs: [run('Dengan hormat,')]},
        {
          type: 'paragraph',
          runs: [
            run('Dalam rangka penyelenggaraan '),
            ph('namaKegiatan', 'nama kegiatan'),
            run(' yang diselenggarakan oleh Roblox Muslim Community (RMC), kami bermaksud mengundang Bapak/Ibu untuk hadir sebagai '),
            ph('kapasitasKehadiran', 'tamu undangan/narasumber/perwakilan/mitra'),
            run('.'),
          ],
        },
        {type: 'paragraph', runs: [run('Kegiatan tersebut direncanakan berlangsung pada:')]},
        {type: 'keyValue', rows: kvRows},
        {
          type: 'paragraph',
          runs: [
            run('Merupakan suatu kehormatan bagi kami apabila Bapak/Ibu berkenan hadir dan berpartisipasi dalam kegiatan tersebut. Konfirmasi kehadiran dapat disampaikan kepada '),
            ph('namaPic', 'nama PIC'),
            run(' melalui '),
            ph('kontak', 'kontak'),
            run('.'),
          ],
        },
        {
          type: 'paragraph',
          runs: [
            run('Demikian undangan ini kami sampaikan. Atas perhatian dan kesediaannya, kami ucapkan terima kasih.'),
          ],
        },
        {type: 'paragraph', runs: [run('Wassalamu’alaikum warahmatullahi wabarakatuh.')]},
      ];
      break;
    }

    case 'EKS-13': {
      computedSubject = val('namaKegiatan')
        ? `Permohonan Sponsorship ${val('namaKegiatan')}`
        : 'Permohonan Sponsorship';
      computedRecipient = [val('namaInstansi'), val('namaJabatanPenerima')]
        .filter(Boolean)
        .join(' · ') || 'Perusahaan / Sponsor';
      metaRows = [
        {label: 'Nomor', runs: [noRun]},
        {label: 'Lampiran', runs: [run(lampiranText)]},
        {
          label: 'Perihal',
          runs: [run('Permohonan Sponsorship '), ph('namaKegiatan', 'Nama Kegiatan')],
        },
        {
          label: 'Kepada',
          runs: [
            run('Yth. '),
            ph('namaJabatanPenerima', 'Nama/Jabatan'),
            run('\n'),
            ph('namaInstansi', 'Nama Perusahaan/Instansi'),
            run('\ndi tempat'),
          ],
        },
      ];
      blocks = [
        {type: 'paragraph', runs: [run('Assalamu’alaikum warahmatullahi wabarakatuh.')]},
        {type: 'paragraph', runs: [run('Dengan hormat,')]},
        {
          type: 'paragraph',
          runs: [
            run('Sehubungan dengan rencana penyelenggaraan '),
            ph('namaKegiatan', 'nama kegiatan'),
            run(' oleh Roblox Muslim Community (RMC), yang akan dilaksanakan pada '),
            ph('tanggalPeriode', 'tanggal/periode'),
            run(', kami bermaksud mengajukan permohonan dukungan sponsorship kepada '),
            ph('namaInstansi', 'nama perusahaan/instansi'),
            run('.'),
          ],
        },
        {
          type: 'paragraph',
          runs: [
            run('Kegiatan ini bertujuan untuk '),
            ph('tujuanSasaran', 'tujuan dan sasaran kegiatan'),
            run('. Untuk mendukung kelancaran pelaksanaannya, kami membuka peluang dukungan dalam bentuk '),
            ph('bentukDukungan', 'dana/barang/fasilitas/layanan atau bentuk lain'),
            run('.'),
          ],
        },
        {
          type: 'paragraph',
          runs: [
            run('Sebagai bahan pertimbangan, bersama surat ini kami lampirkan proposal yang memuat profil kegiatan, rencana pelaksanaan, kebutuhan dukungan, serta bentuk apresiasi/benefit sponsor yang ditawarkan.'),
          ],
        },
        {
          type: 'paragraph',
          runs: [
            run('Untuk pembahasan lebih lanjut, pihak Bapak/Ibu dapat menghubungi '),
            ph('namaPic', 'nama PIC'),
            run(' melalui '),
            ph('kontakResmi', 'kontak resmi'),
            run('. Besar harapan kami agar '),
            ph('namaInstansi', 'nama perusahaan/instansi'),
            run(' berkenan menjadi bagian dari kegiatan ini.'),
          ],
        },
        {
          type: 'paragraph',
          runs: [
            run('Demikian permohonan sponsorship ini kami sampaikan. Atas perhatian dan dukungannya, kami ucapkan terima kasih.'),
          ],
        },
        {type: 'paragraph', runs: [run('Wassalamu’alaikum warahmatullahi wabarakatuh.')]},
      ];
      break;
    }

    case 'EKS-14': {
      computedSubject = val('namaKegiatanProgram')
        ? `Ucapan Terima Kasih — ${val('namaKegiatanProgram')}`
        : 'Ucapan Terima Kasih';
      computedRecipient = [val('namaInstansi'), val('namaJabatanPenerima')]
        .filter(Boolean)
        .join(' · ') || val('namaPihak') || 'Mitra / Penerima';
      metaRows = [
        {label: 'Nomor', runs: [noRun]},
        {label: 'Perihal', runs: [run('Ucapan Terima Kasih')]},
        {
          label: 'Kepada',
          runs: [
            run('Yth. '),
            ph('namaJabatanPenerima', 'Nama/Jabatan'),
            run('\n'),
            ph('namaInstansi', 'Nama Instansi/Perusahaan'),
            run('\ndi tempat'),
          ],
        },
      ];
      blocks = [
        {type: 'paragraph', runs: [run('Assalamu’alaikum warahmatullahi wabarakatuh.')]},
        {type: 'paragraph', runs: [run('Dengan hormat,')]},
        {
          type: 'paragraph',
          runs: [
            run('Atas nama Roblox Muslim Community (RMC), kami menyampaikan terima kasih dan apresiasi yang sebesar-besarnya kepada '),
            ph('namaPihak', 'nama pihak'),
            run(' atas '),
            ph('bentukDukungan', 'dukungan/partisipasi/kontribusi'),
            run(' dalam '),
            ph('namaKegiatanProgram', 'nama kegiatan/program'),
            run(' yang telah dilaksanakan pada '),
            ph('tanggalPeriode', 'tanggal/periode'),
            run('.'),
          ],
        },
        {
          type: 'paragraph',
          runs: [
            run('Dukungan tersebut telah memberikan kontribusi berarti terhadap '),
            ph('dampakManfaat', 'dampak atau manfaat yang relevan'),
            run('. Kami menghargai kepercayaan, waktu, tenaga, maupun sumber daya yang telah diberikan.'),
          ],
        },
        {
          type: 'paragraph',
          runs: [
            run('Semoga hubungan baik dan kolaborasi ini dapat terus terjalin serta memberikan manfaat yang lebih luas di masa mendatang.'),
          ],
        },
        {
          type: 'paragraph',
          runs: [
            run('Demikian ucapan terima kasih ini kami sampaikan. Semoga Allah SWT membalas segala kebaikan dengan sebaik-baik balasan.'),
          ],
        },
        {type: 'paragraph', runs: [run('Wassalamu’alaikum warahmatullahi wabarakatuh.')]},
      ];
      break;
    }

    case 'EKS-15': {
      computedSubject = val('perihalSuratMasuk')
        ? `Balasan atas ${val('perihalSuratMasuk')}`
        : 'Surat Balasan';
      computedRecipient = [val('namaInstansi'), val('namaJabatanPenerima')]
        .filter(Boolean)
        .join(' · ') || 'Pengirim Surat Masuk';
      metaRows = [
        {label: 'Nomor', runs: [noRun]},
        {label: 'Lampiran', runs: [run(lampiranText)]},
        {
          label: 'Perihal',
          runs: [run('Balasan atas '), ph('perihalSuratMasuk', 'Perihal Surat Masuk')],
        },
        {
          label: 'Kepada',
          runs: [
            run('Yth. '),
            ph('namaJabatanPenerima', 'Nama/Jabatan'),
            run('\n'),
            ph('namaInstansi', 'Nama Instansi/Organisasi'),
            run('\ndi tempat'),
          ],
        },
      ];
      const balasanBlocks: LetterBlock[] = [
        {type: 'paragraph', runs: [run('Assalamu’alaikum warahmatullahi wabarakatuh.')]},
        {type: 'paragraph', runs: [run('Dengan hormat,')]},
        {
          type: 'paragraph',
          runs: [
            run('Menindaklanjuti surat dari '),
            ph('namaInstansiPengirim', 'nama instansi/pengirim'),
            run(' Nomor '),
            ph('nomorSuratMasuk', 'nomor surat masuk'),
            run(' tanggal '),
            ph('tanggalSuratMasuk', 'tanggal surat'),
            run(' perihal '),
            ph('perihalSuratMasuk', 'perihal surat'),
            run(', bersama ini kami menyampaikan tanggapan sebagai berikut:'),
          ],
        },
        {
          type: 'paragraph',
          runs: [
            ph(
              'isiJawabanTanggapan',
              'Tuliskan jawaban, persetujuan/penolakan, klarifikasi, atau informasi yang diminta secara jelas dan berurutan.'
            ),
          ],
        },
      ];
      if (val('syaratTindakLanjut')) {
        balasanBlocks.push({
          type: 'paragraph',
          runs: [run(val('syaratTindakLanjut'))],
        });
      }
      balasanBlocks.push(
        {
          type: 'paragraph',
          runs: [
            run('Demikian surat balasan ini kami sampaikan. Atas perhatian dan kerja sama yang baik, kami ucapkan terima kasih.'),
          ],
        },
        {type: 'paragraph', runs: [run('Wassalamu’alaikum warahmatullahi wabarakatuh.')]}
      );
      blocks = balasanBlocks;
      break;
    }

    case 'EKS-16': {
      computedSubject = val('namaDokumenKegiatan')
        ? `Surat Pengantar ${val('namaDokumenKegiatan')}`
        : 'Surat Pengantar';
      computedRecipient = [val('namaInstansi'), val('namaJabatanPenerima')]
        .filter(Boolean)
        .join(' · ') || 'Instansi Penerima';
      metaRows = [
        {label: 'Nomor', runs: [noRun]},
        {
          label: 'Lampiran',
          runs: [
            val('lampiran')
              ? run(val('lampiran'))
              : run('[Jumlah/jenis dokumen yang disertakan]', {isPlaceholder: true}),
          ],
        },
        {
          label: 'Perihal',
          runs: [
            run('Surat Pengantar '),
            ph('namaDokumenKegiatan', 'Nama Dokumen/Kegiatan'),
          ],
        },
        {
          label: 'Kepada',
          runs: [
            run('Yth. '),
            ph('namaJabatanPenerima', 'Nama/Jabatan'),
            run('\n'),
            ph('namaInstansi', 'Nama Instansi/Organisasi'),
            run('\ndi tempat'),
          ],
        },
      ];
      const itemList: Array<{numberLabel: string; runs: LetterRichRun[]}> = [
        {
          numberLabel: '1.',
          runs: [ph('item1', 'Nama dokumen/barang — Jumlah/keterangan')],
        },
      ];
      if (val('item2')) {
        itemList.push({numberLabel: '2.', runs: [run(val('item2'))]});
      }
      if (val('item3')) {
        itemList.push({
          numberLabel: itemList.length === 1 ? '2.' : '3.',
          runs: [run(val('item3'))],
        });
      }
      blocks = [
        {type: 'paragraph', runs: [run('Assalamu’alaikum warahmatullahi wabarakatuh.')]},
        {type: 'paragraph', runs: [run('Dengan hormat,')]},
        {
          type: 'paragraph',
          runs: [
            run('Bersama surat ini, Roblox Muslim Community (RMC) menyampaikan/mengantarkan '),
            ph('namaDokumenBarang', 'nama dokumen/barang/berkas'),
            run(' kepada '),
            ph('namaPihakInstansi', 'nama pihak/instansi'),
            run(' untuk keperluan '),
            ph('tujuanPenyampaian', 'tujuan penyampaian'),
            run('.'),
          ],
        },
        {type: 'paragraph', runs: [run('Adapun dokumen/barang yang disampaikan adalah:')]},
        {type: 'numberedList', items: itemList},
        {
          type: 'paragraph',
          runs: [
            run('Mohon kiranya dokumen/barang tersebut dapat diterima dan ditindaklanjuti sesuai kebutuhan. Untuk konfirmasi atau informasi lebih lanjut, dapat menghubungi '),
            ph('namaPic', 'nama PIC'),
            run(' melalui '),
            ph('kontak', 'kontak'),
            run('.'),
          ],
        },
        {
          type: 'paragraph',
          runs: [
            run('Demikian surat pengantar ini kami sampaikan. Atas perhatian dan kerja samanya, kami ucapkan terima kasih.'),
          ],
        },
        {type: 'paragraph', runs: [run('Wassalamu’alaikum warahmatullahi wabarakatuh.')]},
      ];
      break;
    }
  }

  // Generate clean plain text for Clipboard sharing
  const runsToText = (runs: LetterRichRun[]) => runs.map((r) => r.text).join('');
  const textLines: string[] = [
    'ROBLOX MUSLIM COMMUNITY (RMC)',
    `${headerAddress} | ${headerContact}`,
    '========================================',
    ...metaRows.map((m) => `${m.label.padEnd(10, ' ')}: ${runsToText(m.runs)}`),
    '',
    template.docTitle,
    ...subtitleLines,
    '',
  ];
  for (const b of blocks) {
    if (b.type === 'paragraph') {
      textLines.push(runsToText(b.runs), '');
    } else if (b.type === 'centerHeading') {
      textLines.push(b.text, '');
    } else if (b.type === 'keyValue') {
      for (const row of b.rows) {
        textLines.push(`${row.label} : ${runsToText(row.runs)}`);
      }
      textLines.push('');
    } else if (b.type === 'numberedList') {
      for (const it of b.items) {
        textLines.push(`${it.numberLabel} ${runsToText(it.runs)}`);
      }
      textLines.push('');
    } else if (b.type === 'skDecisionBlock') {
      textLines.push(b.label);
      for (const r of b.rows) {
        textLines.push(`  ${r.prefix} ${runsToText(r.runs)}`);
      }
      textLines.push('');
    } else if (b.type === 'skArticle') {
      textLines.push(`${b.label} ${runsToText(b.runs)}`, '');
    }
  }
  if (template.hasIssuanceLine) {
    textLines.push(`${template.issuanceVerb ?? 'Ditetapkan di:'} ${issuancePlace}`);
    textLines.push(`Pada tanggal: ${issuanceDate}`, '');
  }
  if (template.signerMode === 'both') {
    textLines.push(
      `Ketua: ${RMC_KETUA_NAME}`,
      `Sekretaris: ${RMC_SEKRETARIS_NAME}`
    );
  } else if (template.signerMode === 'ketua') {
    textLines.push(`Ketua ROBLOX MUSLIM COMMUNITY: ${RMC_KETUA_NAME}`);
  } else {
    textLines.push(`Sekretaris ROBLOX MUSLIM COMMUNITY: ${RMC_SEKRETARIS_NAME}`);
  }

  return {
    template,
    no: displayNo,
    date: params.date,
    headerAddress,
    headerContact,
    includeStamp,
    metaRows,
    title: template.docTitle,
    subtitleLines,
    blocks,
    issuancePlace,
    issuanceDate,
    signerMode: template.signerMode,
    computedSubject,
    computedRecipient,
    missingFields,
    plainText: textLines.join('\n'),
  };
}
