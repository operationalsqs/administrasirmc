export const RMC_APPS_SCRIPT_CODE = `/**
 * Administrasi RMC - Google Apps Script Web App Bridge
 * Pasang kode ini di Google Sheet RMC: Ekstensi -> Apps Script
 * Deploy -> Deployment baru -> Jenis: Aplikasi web
 * Jalankan sebagai: Saya | Yang memiliki akses: Semua orang (Anyone)
 */

var TABLES = {
  'Database Mitra': [
    'ID Mitra', 'Nama Perusahaan', 'Alamat', 'Nama PIC', 'Email', 'Telepon',
    'Nama Badan Hukum', 'Nama Direktur/Pimpinan', 'Riwayat Komunikasi', 'Status Hubungan Kerja Sama'
  ],
  'Database Layanan': ['Kode Layanan', 'Nama Layanan', 'Satuan', 'Harga (Rp)', 'Catatan'],
  'Quotation Register': [
    'No Quotation', 'Nama Perusahaan', 'PIC', 'Alamat', 'Email', 'Tanggal', 'Valid Until',
    'Subtotal', 'Diskon Tipe', 'Diskon Nilai', 'Total Diskon', 'Total', 'Status',
    'Catatan', 'Disetujui Oleh', 'Waktu Persetujuan', 'Catatan Persetujuan',
    'Pajak Label', 'Pajak (%)', 'Total Pajak'
  ],
  'Quotation Lines': [
    'No Quotation', 'Kode Layanan', 'Deskripsi', 'Qty', 'Harga Satuan',
    'Diskon Tipe', 'Diskon Nilai', 'Total Baris', 'Urutan'
  ],
  'Invoice Register': [
    'No Invoice', 'No Quotation', 'Nama Perusahaan', 'PIC', 'Alamat', 'Tanggal', 'Due Date',
    'Subtotal', 'Diskon Tipe', 'Diskon Nilai', 'Total Diskon', 'Total', 'Status',
    'Paid', 'Total Due', 'Status Persetujuan', 'Disetujui Oleh', 'Waktu Persetujuan', 'Catatan Persetujuan',
    'Pajak Label', 'Pajak (%)', 'Total Pajak'
  ],
  'Invoice Lines': [
    'No Invoice', 'Kode Layanan', 'Deskripsi', 'Qty', 'Harga Satuan',
    'Diskon Tipe', 'Diskon Nilai', 'Total Baris', 'Urutan'
  ],
  'Transaksi Keuangan': [
    'ID Transaksi', 'Tanggal', 'Jenis', 'Kategori', 'Keterangan', 'Mitra', 'Nominal', 'Metode', 'No Referensi',
    'Division ID', 'Bukti URL / Catatan', 'Dicatat Oleh'
  ],
  'Users': ['User ID', 'Password Hash', 'Salt', 'Role', 'Status', 'Dibuat Pada', 'Nama', 'Division ID', 'Login Terakhir', 'Member Division IDs', 'Sub-Role Management'],
  'Document Archive': ['Tanggal', 'Jenis Dokumen', 'Nomor Dokumen', 'Nama Mitra', 'Drive File ID', 'URL PDF', 'Dibuat Oleh'],
  'Approval Log': ['Waktu', 'Jenis Dokumen', 'Nomor Dokumen', 'Aksi', 'Oleh', 'Catatan'],
  'Divisions': ['Division ID', 'Nama Divisi', 'Kode', 'Deskripsi', 'Status', 'Ketua Divisi'],
  'Pengurus': ['ID Pengurus', 'Nama', 'Jabatan', 'Division ID', 'Email / Kontak', 'Periode', 'Status', 'Catatan', 'Divisi Rangkap', 'Detail Penempatan'],
  'Program Kegiatan': ['ID Program', 'Division ID', 'Nama Program', 'Penanggung Jawab', 'Tanggal Mulai', 'Tanggal Selesai', 'Status', 'Anggaran', 'Capaian (%)', 'Deskripsi'],
  'Pengajuan Dana': ['ID Pengajuan', 'Division ID', 'ID Program', 'Judul Pengajuan', 'Nominal', 'Tanggal Ajuan', 'Diajukan Oleh', 'Status', 'Diproses Oleh', 'Waktu Proses', 'Catatan', 'Bukti Pencairan'],
  'Anggaran Divisi': ['ID Anggaran', 'Division ID', 'Periode', 'Pagu Anggaran', 'Terpakai', 'Catatan'],
  'Surat Menyurat': ['No Surat', 'Jenis', 'Perihal', 'Tujuan / Mitra', 'Tanggal', 'File / Link', 'Status', 'Dibuat Oleh', 'Division ID', 'Kategori', 'Template ID', 'Data Surat'],
  'Agenda Rapat': ['ID Agenda', 'Judul Rapat', 'Tanggal', 'Waktu / Tempat', 'Peserta / Divisi', 'Status', 'Notulen / Hasil', 'Dibuat Oleh', 'Jenis', 'Pemateri / PIC', 'Tema / Deskripsi'],
  'Division Tasks': ['ID Task', 'Division ID', 'ID Program', 'Judul Tugas', 'Assignee', 'Deadline', 'Prioritas', 'Status', 'Catatan'],
  'Presensi Pengurus': ['ID Presensi', 'Tanggal', 'Division ID', 'ID Pengurus', 'Nama Pengurus', 'Status', 'Keterangan', 'Dicatat Oleh', 'Diperbarui Pada', 'Acara', 'Kehadiran Di'],
  'Audit Log': ['Waktu', 'User ID', 'Role', 'Division ID', 'Aksi', 'Target', 'Detail']
};

var RMC_DIVISIONS = [
  { id: 'DIV-01', code: 'SPI', name: 'Strategic Program & Innovation', description: 'Perumusan strategi program unggulan, riset inisiatif, dan inovasi komunitas.' },
  { id: 'DIV-02', code: 'PAC', name: 'Program & Community', description: 'Penyelenggaraan event komunitas, kajian rutin, dan pembinaan anggota RMC.' },
  { id: 'DIV-03', code: 'MDP', name: 'Media & Publikasi', description: 'Produksi konten kreatif, dokumentasi acara, branding, dan manajemen media sosial.' },
  { id: 'DIV-04', code: 'BWE', name: 'Business & Wealth Empowerment', description: 'Pengembangan kemitraan komersial, sponsor, dan pemberdayaan ekonomi komunitas.' },
  { id: 'DIV-05', code: 'STD', name: 'Studio & Tech Development', description: 'Pengembangan game Roblox, aset 3D, scripting, sistem teknis, dan infrastruktur digital.' },
  { id: 'DIV-06', code: 'SNH', name: 'Social & Humanity', description: 'Aksi sosial, program kemanusiaan, penggalangan donasi, dan dakwah kemasyarakatan.' }
];

var RMC_SCRIPT_VERSION = '2026-12-30-v14';
var ROLES = ['Management', 'Ketua Divisi', 'Sekretaris', 'Bendahara'];
var _schemaCheckedKey = '';
var _cachedHmacSecret = '';

function doGet(e) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    ensureSchemaFast_(ss, false);
    var users = getRows_(ss, 'Users');
    var activeCount = users.filter(function(r) {
      return String(r[4] || '').trim().toLowerCase() === 'aktif';
    }).length;
    return jsonOut_({
      ok: true,
      serverMode: true,
      scriptVersion: RMC_SCRIPT_VERSION,
      spreadsheetId: ss.getId(),
      spreadsheetTitle: ss.getName(),
      needsSetup: activeCount === 0
    });
  } catch (err) {
    return jsonOut_({ ok: false, error: err && err.message ? err.message : String(err) });
  }
}

function doPost(e) {
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) ? e.postData.contents : '{}');
    var action = String(body.action || '').trim();
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    ensureSchemaFast_(ss, action === 'status' || action === 'setupAdmin');

    if (action === 'status') {
      var uRows = getRows_(ss, 'Users');
      var active = uRows.filter(function(r) {
        return String(r[4] || '').trim().toLowerCase() === 'aktif';
      }).length;
      return jsonOut_({
        ok: true,
        serverMode: true,
        scriptVersion: RMC_SCRIPT_VERSION,
        spreadsheetId: ss.getId(),
        spreadsheetTitle: ss.getName(),
        needsSetup: active === 0
      });
    }

    if (action === 'setupAdmin') {
      setupAdmin_(ss, body);
      return jsonOut_({ ok: true });
    }

    if (action === 'login') {
      return jsonOut_(login_(ss, body));
    }

    var actor = verifySession_(ss, String(body.token || ''));

    switch (action) {
      case 'appData':
        return jsonOut_(buildAppData_(ss, actor));
      case 'listUsers':
        return jsonOut_({ users: listUsers_(ss, actor) });
      case 'createUser':
        createUser_(ss, actor, body.payload || {});
        return jsonOut_({ ok: true });
      case 'updateUser':
        updateUser_(ss, actor, String(body.targetUserId || ''), body.payload || {});
        return jsonOut_({ ok: true });
      case 'resetUserPassword':
        resetUserPassword_(ss, actor, String(body.targetUserId || ''), String(body.newPassword || ''));
        return jsonOut_({ ok: true });
      case 'setUserStatus':
        setUserStatus_(ss, actor, String(body.targetUserId || ''), String(body.status || 'Aktif'));
        return jsonOut_({ ok: true });
      case 'createMitra':
        return jsonOut_(createMitra_(ss, actor, body.payload || {}));
      case 'updateMitra':
        updateMitra_(ss, actor, String(body.id || ''), body.payload || {});
        return jsonOut_({ ok: true });
      case 'createService':
        createService_(ss, actor, body.payload || {});
        return jsonOut_({ ok: true });
      case 'updateService':
        updateService_(ss, actor, String(body.code || ''), body.payload || {});
        return jsonOut_({ ok: true });
      case 'deleteService':
        deleteService_(ss, actor, String(body.code || ''));
        return jsonOut_({ ok: true });
      case 'saveQuotation':
        return jsonOut_(saveQuotation_(ss, actor, body.payload || {}));
      case 'updateQuotation':
        return jsonOut_(updateQuotation_(ss, actor, String(body.originalNo || ''), body.payload || {}));
      case 'deleteQuotation':
        deleteQuotation_(ss, actor, String(body.qtnNo || ''));
        return jsonOut_({ ok: true });
      case 'saveInvoice':
        return jsonOut_(saveInvoice_(ss, actor, body.payload || {}));
      case 'deleteInvoice':
        deleteInvoice_(ss, actor, String(body.invNo || ''));
        return jsonOut_({ ok: true });
      case 'updateInvoicePayment':
        return jsonOut_(updateInvoicePayment_(ss, actor, String(body.no || ''), body.paid, body.dueDate));
      case 'recordTransaction':
        return jsonOut_(recordTransaction_(ss, actor, body.payload || {}));
      case 'submitDivisionExpenseProof':
        return jsonOut_(submitDivisionExpenseProof_(ss, actor, body.payload || {}));
      case 'updateTransaction':
        updateTransaction_(ss, actor, String(body.id || ''), body.payload || {});
        return jsonOut_({ ok: true });
      case 'deleteTransaction':
        deleteTransaction_(ss, actor, String(body.id || ''));
        return jsonOut_({ ok: true });
      case 'saveDivision':
        saveDivision_(ss, actor, body.payload || {});
        return jsonOut_({ ok: true });
      case 'savePengurus':
        return jsonOut_(savePengurus_(ss, actor, body.payload || {}));
      case 'deletePengurus':
        deletePengurus_(ss, actor, String(body.id || ''));
        return jsonOut_({ ok: true });
      case 'saveProgram':
        return jsonOut_(saveProgram_(ss, actor, body.payload || {}));
      case 'deleteProgram':
        deleteProgram_(ss, actor, String(body.id || ''));
        return jsonOut_({ ok: true });
      case 'saveDivisionBudget':
        return jsonOut_(saveDivisionBudget_(ss, actor, body.payload || {}));
      case 'submitFundRequest':
        return jsonOut_(submitFundRequest_(ss, actor, body.payload || {}));
      case 'processFundRequest':
        processFundRequest_(ss, actor, String(body.id || ''), String(body.status || ''), body.notes, body.disbursementProof);
        return jsonOut_({ ok: true });
      case 'saveLetter':
        return jsonOut_(saveLetter_(ss, actor, body.payload || {}));
      case 'deleteLetter':
        deleteLetter_(ss, actor, String(body.no || ''));
        return jsonOut_({ ok: true });
      case 'saveAgenda':
        return jsonOut_(saveAgenda_(ss, actor, body.payload || {}));
      case 'deleteAgenda':
        deleteAgenda_(ss, actor, String(body.id || ''));
        return jsonOut_({ ok: true });
      case 'saveDivisionTask':
        return jsonOut_(saveDivisionTask_(ss, actor, body.payload || {}));
      case 'deleteDivisionTask':
        deleteDivisionTask_(ss, actor, String(body.id || ''));
        return jsonOut_({ ok: true });
      case 'saveAttendanceBatch':
        return jsonOut_({ ok: true, records: saveAttendanceBatch_(ss, actor, body.payload || {}) });
      case 'listAuditLogs':
        return jsonOut_({ ok: true, logs: listAuditLogs_(ss, actor, body.filterUserId) });
      default:
        return jsonOut_({ ok: false, error: 'Aksi tidak dikenal: ' + action });
    }
  } catch (err) {
    return jsonOut_({ ok: false, error: err && err.message ? err.message : String(err) });
  }
}

function jsonOut_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function ensureSchemaFast_(ss, forceRefresh) {
  var key = 'rmc_schema_' + RMC_SCRIPT_VERSION + '_' + ss.getId();
  if (!forceRefresh && _schemaCheckedKey === key) return;
  if (!forceRefresh) {
    try {
      var cache = CacheService.getScriptCache();
      if (cache && cache.get(key) === '1') {
        _schemaCheckedKey = key;
        return;
      }
    } catch (e) {}
  }
  ensureSchema_(ss);
  _schemaCheckedKey = key;
  try {
    var sc = CacheService.getScriptCache();
    if (sc) sc.put(key, '1', 21600);
  } catch (e) {}
}

function getSheetSafe_(ss, sheetName) {
  var sheet = ss.getSheetByName(sheetName);
  if (sheet) return sheet;
  _schemaCheckedKey = '';
  try {
    var sc = CacheService.getScriptCache();
    if (sc) sc.remove('rmc_schema_' + RMC_SCRIPT_VERSION + '_' + ss.getId());
  } catch (e) {}
  ensureSchemaFast_(ss, true);
  return ss.getSheetByName(sheetName);
}

function ensureSchema_(ss) {
  var names = Object.keys(TABLES);
  for (var i = 0; i < names.length; i++) {
    var name = names[i];
    var headers = TABLES[name];
    var sheet = ss.getSheetByName(name);
    if (!sheet) {
      sheet = ss.insertSheet(name);
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
      sheet.setFrozenRows(1);
    } else if (sheet.getLastRow() === 0) {
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
      sheet.setFrozenRows(1);
    } else if (sheet.getLastColumn() < headers.length) {
      var existingCols = Math.max(sheet.getLastColumn(), 1);
      var currentHeader = sheet.getRange(1, 1, 1, existingCols).getValues()[0].map(String);
      var missingHeaders = [];
      for (var h = 0; h < headers.length; h++) {
        if (currentHeader.indexOf(headers[h]) < 0) missingHeaders.push(headers[h]);
      }
      if (missingHeaders.length > 0) {
        sheet.getRange(1, existingCols + 1, 1, missingHeaders.length).setValues([missingHeaders]);
      }
    }
  }
  var divRows = getRows_(ss, 'Divisions').filter(function(r) { return String(r[0] || '').trim(); });
  if (divRows.length === 0) {
    var divSheet = ss.getSheetByName('Divisions');
    var seedValues = RMC_DIVISIONS.map(function(d) {
      return [d.id, d.name, d.code, d.description, 'Aktif', ''];
    });
    divSheet.getRange(2, 1, seedValues.length, 6).setValues(seedValues);
  }
}

function getRows_(ss, sheetName) {
  var sheet = getSheetSafe_(ss, sheetName);
  if (!sheet) return [];
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  var expectedCols = TABLES[sheetName] ? TABLES[sheetName].length : 1;
  var lastCol = Math.max(sheet.getLastColumn(), expectedCols);
  return sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();
}

function getDivName_(divId) {
  var clean = String(divId || '').trim();
  if (!clean) return undefined;
  for (var i = 0; i < RMC_DIVISIONS.length; i++) {
    if (RMC_DIVISIONS[i].id === clean) return RMC_DIVISIONS[i].name;
  }
  return clean;
}

function parseDivIds_(raw, excludeId) {
  var validMap = {};
  for (var i = 0; i < RMC_DIVISIONS.length; i++) validMap[RMC_DIVISIONS[i].id] = true;
  var arr = Array.isArray(raw) ? raw : String(raw || '').split(/[,;|]+/);
  var out = [];
  var excl = String(excludeId || '').trim().toUpperCase();
  for (var j = 0; j < arr.length; j++) {
    var clean = String(arr[j] || '').trim().toUpperCase();
    if (clean && validMap[clean] && clean !== excl && out.indexOf(clean) < 0) {
      out.push(clean);
    }
  }
  return out;
}

function isValidPengurusDiv_(divId) {
  var clean = String(divId || '').trim().toUpperCase();
  if (clean === 'UMUM') return true;
  for (var i = 0; i < RMC_DIVISIONS.length; i++) {
    if (RMC_DIVISIONS[i].id === clean) return true;
  }
  return false;
}

function parsePlacements_(rawPlacements, fallbackDiv, fallbackPos, rawExtraDivs) {
  var out = [];
  var seen = {};
  var defaultPos = String(fallbackPos || '').trim() || 'Anggota';
  function addItem(divRaw, posRaw) {
    var d = String(divRaw || '').trim().toUpperCase();
    if (!d || !isValidPengurusDiv_(d) || seen[d]) return;
    seen[d] = true;
    out.push({ divisionId: d, position: String(posRaw || '').trim() || defaultPos });
  }
  if (Array.isArray(rawPlacements)) {
    for (var i = 0; i < rawPlacements.length; i++) {
      var item = rawPlacements[i];
      if (item && typeof item === 'object') addItem(item.divisionId || item.d, item.position || item.p);
    }
  } else {
    var txt = String(rawPlacements || '').trim();
    if (txt) {
      if (txt.charAt(0) === '[') {
        try {
          var parsed = JSON.parse(txt);
          if (Array.isArray(parsed)) {
            for (var pi = 0; pi < parsed.length; pi++) {
              var pItem = parsed[pi];
              if (pItem && typeof pItem === 'object') addItem(pItem.divisionId || pItem.d, pItem.position || pItem.p);
            }
          }
        } catch (e) {}
      } else {
        var parts = txt.split(/[|;\\n]+/);
        for (var si = 0; si < parts.length; si++) {
          var idx = parts[si].indexOf(':');
          if (idx > 0) addItem(parts[si].slice(0, idx), parts[si].slice(idx + 1));
        }
      }
    }
  }
  if (out.length === 0) {
    var pDiv = String(fallbackDiv || '').trim().toUpperCase();
    if (pDiv) addItem(isValidPengurusDiv_(pDiv) ? pDiv : 'UMUM', defaultPos);
  }
  var extras = parseDivIds_(rawExtraDivs);
  for (var ei = 0; ei < extras.length; ei++) addItem(extras[ei], defaultPos);
  return out;
}

function serializePlacements_(placements) {
  if (!placements || !placements.length) return '';
  return JSON.stringify(placements.map(function(pl) {
    return { d: pl.divisionId, p: String(pl.position || '').trim() };
  }));
}

function getViewableDivs_(user) {
  var out = [];
  var primary = String((user && user.divisionId) || '').trim().toUpperCase();
  if (primary) {
    for (var i = 0; i < RMC_DIVISIONS.length; i++) {
      if (RMC_DIVISIONS[i].id === primary) { out.push(primary); break; }
    }
  }
  var extra = parseDivIds_(user && user.memberDivisionIds);
  for (var k = 0; k < extra.length; k++) {
    if (out.indexOf(extra[k]) < 0) out.push(extra[k]);
  }
  return out;
}

function appendAudit_(ss, actor, action, target, detail) {
  try {
    var auditSheet = getSheetSafe_(ss, 'Audit Log');
    if (!auditSheet) return;
    auditSheet.appendRow([
      nowDateTime_(),
      actor.userId || '-',
      getActorRoleLabel_(actor) || '-',
      actor.divisionId || '-',
      action,
      target,
      detail || ''
    ]);
  } catch (e) {}
}

function cellStr_(v) {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) {
    return Utilities.formatDate(v, 'Asia/Jakarta', 'yyyy-MM-dd');
  }
  return String(v);
}

function cellDateTimeStr_(v) {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) {
    return Utilities.formatDate(v, 'Asia/Jakarta', 'dd/MM/yyyy HH:mm');
  }
  return String(v);
}

function nowDateTime_() {
  return Utilities.formatDate(new Date(), 'Asia/Jakarta', 'dd/MM/yyyy HH:mm');
}

function todayYmd_() {
  return Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd');
}

function money_(v) {
  if (typeof v === 'number' && isFinite(v)) return Math.round(v);
  var cleaned = String(v || '').replace(/[^\\d-]/g, '');
  var n = Number(cleaned);
  return isFinite(n) ? Math.round(n) : 0;
}

function calcDiscount_(amount, type, value) {
  var safeVal = Math.max(0, Number(value) || 0);
  if (type === 'persen') {
    return Math.min(amount, Math.round((amount * Math.min(safeVal, 100)) / 100));
  }
  return Math.min(amount, money_(safeVal));
}

function normalizeMgmtSubRole_(raw) {
  var s = String(raw || '').trim().toLowerCase();
  if (!s) return undefined;
  if (s === 'management 3' || s === 'management3' || s === 'm3' || s.indexOf('management 3') === 0 || s.indexOf('event & partnership') >= 0 || s.indexOf('event and partnership') >= 0) {
    return 'Management 3';
  }
  if (s === 'wakil ketua' || s === 'wakil ketua rmc' || s === 'waketua' || s === 'waka') {
    return 'Wakil Ketua';
  }
  if (s === 'ketua' || s === 'ketua rmc' || s === 'ketua umum') {
    return 'Ketua';
  }
  if (s === 'hrd' || s === 'hrd rmc' || s === 'sdm') {
    return 'HRD';
  }
  return undefined;
}

function resolveRoleAndSubRole_(rawRole, rawSubRole) {
  var t = String(rawRole || '').trim();
  var subFromRole = normalizeMgmtSubRole_(t);
  if (subFromRole) return { role: 'Management', managementSubRole: subFromRole };
  if (t === 'Management' || t === 'Admin Utama' || t === 'Admin') {
    return { role: 'Management', managementSubRole: normalizeMgmtSubRole_(rawSubRole) || 'Management 3' };
  }
  if (t === 'Sekretaris') return { role: 'Sekretaris', managementSubRole: undefined };
  if (t === 'Bendahara' || t === 'Finance') return { role: 'Bendahara', managementSubRole: undefined };
  if (t === 'Ketua Divisi' || t === 'Direktur') return { role: 'Ketua Divisi', managementSubRole: undefined };
  return { role: 'Bendahara', managementSubRole: undefined };
}

function getMgmtSubRole_(actor) {
  if (!actor || actor.role !== 'Management') return null;
  return normalizeMgmtSubRole_(actor.managementSubRole) || 'Management 3';
}

function isFullMgmt_(actor) {
  return getMgmtSubRole_(actor) === 'Management 3';
}

function getActorRoleLabel_(actor) {
  if (!actor) return '';
  if (actor.role === 'Management') return getMgmtSubRole_(actor) || 'Management 3';
  return actor.role || '';
}

function canEditMitra_(actor) { return isFullMgmt_(actor) || actor.role === 'Sekretaris'; }
function canEditServices_(actor) { return isFullMgmt_(actor) || actor.role === 'Sekretaris'; }
function canManageQuotations_(actor) { return isFullMgmt_(actor) || actor.role === 'Sekretaris'; }
function canCreateInvoiceDraft_(actor) { return isFullMgmt_(actor) || actor.role === 'Sekretaris' || actor.role === 'Bendahara'; }
function canVerifyInvoicePayment_(actor) { return isFullMgmt_(actor) || actor.role === 'Bendahara'; }
function canDeleteInvoice_(actor) { return isFullMgmt_(actor) || actor.role === 'Sekretaris' || actor.role === 'Bendahara'; }
function canMutateFinanceLedger_(actor) { return isFullMgmt_(actor) || actor.role === 'Bendahara'; }
function canManageDivisions_(actor) { var s = getMgmtSubRole_(actor); return s === 'Management 3' || s === 'Wakil Ketua'; }
function canManageDivisionMembers_(actor) { var s = getMgmtSubRole_(actor); return s === 'Management 3' || s === 'HRD' || actor.role === 'Sekretaris' || actor.role === 'Ketua Divisi'; }
function canManagePrograms_(actor) { var s = getMgmtSubRole_(actor); return s === 'Management 3' || s === 'Wakil Ketua' || actor.role === 'Ketua Divisi'; }
function canApprovePrograms_(actor) { var s = getMgmtSubRole_(actor); return s === 'Management 3' || s === 'Ketua'; }
function canManageAllDivisionTasks_(actor) { var s = getMgmtSubRole_(actor); return s === 'Management 3' || s === 'Wakil Ketua' || s === 'HRD'; }
function canManageTasks_(actor) {
  if (actor.role === 'Management') return canManageAllDivisionTasks_(actor);
  return actor.role === 'Ketua Divisi' || (actor.memberDivisionIds && actor.memberDivisionIds.length > 0);
}
function canEditDivisionBudget_(actor) { return isFullMgmt_(actor) || actor.role === 'Bendahara'; }
function canSubmitFundRequest_(actor) { return isFullMgmt_(actor) || actor.role === 'Ketua Divisi'; }
function canApproveFundRequest_(actor) { var s = getMgmtSubRole_(actor); return s === 'Management 3' || s === 'Ketua' || actor.role === 'Bendahara'; }
function canDisburseFundRequest_(actor) { return isFullMgmt_(actor) || actor.role === 'Bendahara'; }
function canReviewFundRequest_(actor) { var s = getMgmtSubRole_(actor); return s === 'Management 3' || s === 'Wakil Ketua'; }
function canManageLetters_(actor) { return isFullMgmt_(actor) || actor.role === 'Sekretaris'; }
function canManageSdmArchive_(actor) { var s = getMgmtSubRole_(actor); return s === 'Management 3' || s === 'HRD'; }
function canManageAgendas_(actor) { var s = getMgmtSubRole_(actor); return s === 'Management 3' || s === 'HRD' || actor.role === 'Sekretaris'; }
function canFillAttendance_(actor) { var s = getMgmtSubRole_(actor); return s === 'Management 3' || s === 'HRD' || actor.role === 'Ketua Divisi'; }
function canFillAllDivisionsAttendance_(actor) { var s = getMgmtSubRole_(actor); return s === 'Management 3' || s === 'HRD'; }
function canManageUsers_(actor) { return isFullMgmt_(actor); }
function canViewAuditLog_(actor) { var s = getMgmtSubRole_(actor); return s === 'Management 3' || s === 'Ketua'; }

function sha256Hex_(text) {
  var raw = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8);
  var hex = '';
  for (var i = 0; i < raw.length; i++) {
    var b = raw[i] < 0 ? raw[i] + 256 : raw[i];
    hex += ('0' + b.toString(16)).slice(-2);
  }
  return hex;
}

function getSecret_() {
  if (_cachedHmacSecret) return _cachedHmacSecret;
  try {
    var cache = CacheService.getScriptCache();
    var cached = cache ? cache.get('rmc_hmac_secret') : null;
    if (cached) {
      _cachedHmacSecret = cached;
      return cached;
    }
  } catch (e) {}
  var props = PropertiesService.getScriptProperties();
  var secret = props.getProperty('RMC_HMAC_SECRET');
  if (!secret) {
    secret = Utilities.getUuid() + '-' + Utilities.getUuid();
    props.setProperty('RMC_HMAC_SECRET', secret);
  }
  _cachedHmacSecret = secret;
  try {
    var sc = CacheService.getScriptCache();
    if (sc) sc.put('rmc_hmac_secret', secret, 21600);
  } catch (e) {}
  return secret;
}

function b64UrlBytes_(bytes) {
  return Utilities.base64EncodeWebSafe(bytes).replace(/=+$/g, '');
}

function signToken_(claims) {
  var payload = b64UrlBytes_(Utilities.newBlob(JSON.stringify(claims)).getBytes());
  var sigBytes = Utilities.computeHmacSha256Signature(payload, getSecret_());
  var sig = b64UrlBytes_(sigBytes);
  return 'rmc_gs.' + payload + '.' + sig;
}

function verifySession_(ss, token) {
  if (!token || token.indexOf('rmc_gs.') !== 0) {
    throw new Error('Sesi login tidak valid. Silakan masuk ulang.');
  }
  var parts = token.split('.');
  if (parts.length !== 3) throw new Error('Format token tidak valid.');
  var payload = parts[1];
  var sig = parts[2];
  var expectedSig = b64UrlBytes_(Utilities.computeHmacSha256Signature(payload, getSecret_()));
  if (sig !== expectedSig) {
    throw new Error('Token sesi tidak sah. Silakan masuk ulang.');
  }
  var jsonStr = Utilities.newBlob(Utilities.base64DecodeWebSafe(payload)).getDataAsString('UTF-8');
  var claims = JSON.parse(jsonStr);
  if (!claims.userId) {
    throw new Error('Data sesi tidak lengkap. Silakan masuk ulang.');
  }
  var rows = getRows_(ss, 'Users');
  var row = null;
  for (var i = 0; i < rows.length; i++) {
    if (
      String(rows[i][0] || '').trim().toLowerCase() === String(claims.userId || '').trim().toLowerCase() &&
      String(rows[i][4] || '').trim().toLowerCase() === 'aktif'
    ) {
      row = rows[i];
      break;
    }
  }
  if (!row) {
    throw new Error('Akun sudah dinonaktifkan atau tidak ditemukan.');
  }
  var divId = String(row[7] || '').trim() || undefined;
  var memberDivs = parseDivIds_(row[9], divId);
  var resolved = resolveRoleAndSubRole_(row[3], row[10]);
  return {
    userId: String(row[0] || claims.userId).trim(),
    role: resolved.role,
    managementSubRole: resolved.managementSubRole,
    name: String(row[6] || row[0] || claims.name).trim(),
    divisionId: divId,
    divisionName: divId ? getDivName_(divId) : undefined,
    memberDivisionIds: memberDivs.length > 0 ? memberDivs : undefined
  };
}

function setupAdmin_(ss, body) {
  var rows = getRows_(ss, 'Users');
  if (rows.length > 0) throw new Error('Akun sudah dibuat di spreadsheet ini. Silakan login.');
  var userId = String(body.userId || '').trim();
  var password = String(body.password || '');
  var name = String(body.name || '').trim() || 'Management RMC';
  if (!/^[a-zA-Z0-9._-]{4,30}$/.test(userId)) {
    throw new Error('User ID minimal 4 karakter (maksimal 30, huruf/angka/titik/garis bawah/strip).');
  }
  if (password.length < 10) {
    throw new Error('Password minimal 10 karakter.');
  }
  var salt = Utilities.getUuid();
  var hash = sha256Hex_(salt + password);
  var nowStr = nowDateTime_();
  ss.getSheetByName('Users').appendRow([userId, hash, salt, 'Management', 'Aktif', nowStr, name, '', nowStr, '', 'Management 3']);
}

function login_(ss, body) {
  var cleanId = String(body.userId || '').trim();
  var password = String(body.password || '');
  var rows = getRows_(ss, 'Users');
  var row = null;
  var rowIdx = -1;
  for (var i = 0; i < rows.length; i++) {
    if (
      String(rows[i][0] || '').trim().toLowerCase() === cleanId.toLowerCase() &&
      String(rows[i][4] || '').trim().toLowerCase() === 'aktif'
    ) {
      row = rows[i];
      rowIdx = i;
      break;
    }
  }
  if (!row) throw new Error('User ID atau password salah.');
  var salt = String(row[2] || '').trim();
  var expectedHash = String(row[1] || '').trim();
  if (sha256Hex_(salt + password) !== expectedHash) {
    throw new Error('User ID atau password salah.');
  }
  var divId = String(row[7] || '').trim() || undefined;
  var memberDivs = parseDivIds_(row[9], divId);
  var resolved = resolveRoleAndSubRole_(row[3], row[10]);
  var user = {
    userId: String(row[0] || cleanId).trim(),
    role: resolved.role,
    managementSubRole: resolved.managementSubRole,
    name: String(row[6] || row[0] || cleanId).trim(),
    divisionId: divId,
    divisionName: divId ? getDivName_(divId) : undefined,
    memberDivisionIds: memberDivs.length > 0 ? memberDivs : undefined
  };
  ss.getSheetByName('Users').getRange(rowIdx + 2, 9).setValue(nowDateTime_());
  appendAudit_(ss, user, 'LOGIN', user.userId, 'Login berhasil (' + getActorRoleLabel_(user) + (divId ? ' · ' + divId : '') + (memberDivs.length > 0 ? ' · Anggota: ' + memberDivs.join(',') : '') + ')');
  var token = signToken_({
    userId: user.userId,
    role: user.role,
    managementSubRole: user.managementSubRole,
    name: user.name,
    divisionId: user.divisionId,
    memberDivisionIds: user.memberDivisionIds,
    iat: Date.now()
  });
  return { ok: true, token: token, user: user };
}

function listUsers_(ss, actor) {
  if (!canManageUsers_(actor)) throw new Error('Akses ditolak. Hanya Management 3 yang dapat mengakses manajemen akun.');
  return getRows_(ss, 'Users').filter(function(r) { return String(r[0] || '').trim(); }).map(function(r) {
    var divId = String(r[7] || '').trim() || undefined;
    var memberDivs = parseDivIds_(r[9], divId);
    var resolved = resolveRoleAndSubRole_(r[3], r[10]);
    return {
      userId: cellStr_(r[0]),
      role: resolved.role,
      managementSubRole: resolved.managementSubRole,
      status: String(r[4] || 'Aktif').trim() === 'Nonaktif' ? 'Nonaktif' : 'Aktif',
      created: cellDateTimeStr_(r[5]),
      name: cellStr_(r[6]),
      divisionId: divId,
      divisionName: divId ? getDivName_(divId) : undefined,
      memberDivisionIds: memberDivs.length > 0 ? memberDivs : undefined,
      lastLogin: cellDateTimeStr_(r[8]) || undefined
    };
  });
}

function createUser_(ss, actor, payload) {
  if (!canManageUsers_(actor)) throw new Error('Akses ditolak. Hanya Management 3 yang dapat membuat akun.');
  var id = String(payload.userId || '').trim();
  var password = String(payload.password || '');
  var role = String(payload.role || 'Sekretaris');
  var name = String(payload.name || '').trim() || id;
  var divId = String(payload.divisionId || '').trim();
  if (!/^[a-zA-Z0-9._-]{4,30}$/.test(id)) throw new Error('User ID 4-30 karakter, gunakan huruf/angka/titik/strip.');
  if (password.length < 10) throw new Error('Password minimal 10 karakter.');
  if (ROLES.indexOf(role) < 0) throw new Error('Role tidak valid.');
  var storedSubRole = role === 'Management' ? (normalizeMgmtSubRole_(payload.managementSubRole) || 'Management 3') : '';
  if (role === 'Ketua Divisi' && !divId) throw new Error('Pilih salah satu dari 6 divisi RMC untuk akun Ketua Divisi.');
  var storedDivId = role === 'Ketua Divisi' ? divId : divId;
  var memberDivs = parseDivIds_(payload.memberDivisionIds, storedDivId);
  var rows = getRows_(ss, 'Users');
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i][0] || '').trim().toLowerCase() === id.toLowerCase()) {
      throw new Error('User ID sudah digunakan.');
    }
  }
  var salt = Utilities.getUuid();
  var hash = sha256Hex_(salt + password);
  ss.getSheetByName('Users').appendRow([id, hash, salt, role, 'Aktif', nowDateTime_(), name, storedDivId, '', memberDivs.join(','), storedSubRole]);

  if (payload.syncPengurus) {
    try {
      var pSheet = ss.getSheetByName('Pengurus');
      var pRows = getRows_(ss, 'Pengurus');
      var marker = '[akun:' + id + ']';
      var pIdx = -1;
      for (var pi = 0; pi < pRows.length; pi++) {
        if (String(pRows[pi][7] || '').indexOf(marker) >= 0) { pIdx = pi; break; }
      }
      var primaryPgrDiv = storedDivId || (memberDivs[0] || 'UMUM');
      var extraPgrDivs = memberDivs.filter(function(d) { return d !== primaryPgrDiv; });
      var pengurusPos = storedSubRole || role;
      var syncPlacements = [{ divisionId: primaryPgrDiv, position: pengurusPos }];
      for (var spi = 0; spi < extraPgrDivs.length; spi++) {
        syncPlacements.push({ divisionId: extraPgrDivs[spi], position: 'Anggota' });
      }
      var serPlacements = serializePlacements_(syncPlacements);
      if (pIdx >= 0) {
        pSheet.getRange(pIdx + 2, 2, 1, 3).setValues([[name, pengurusPos, primaryPgrDiv]]);
        pSheet.getRange(pIdx + 2, 9, 1, 2).setValues([[extraPgrDivs.join(','), serPlacements]]);
      } else {
        var maxP = pRows.reduce(function(m, r) {
          var match = String(r[0] || '').match(/PGR-(\\d+)/i);
          var num = match ? Number(match[1]) : 0;
          return isFinite(num) && num > m ? num : m;
        }, pRows.length);
        var pgrId = 'PGR-' + ('000' + (maxP + 1)).slice(-3);
        pSheet.appendRow([pgrId, name, pengurusPos, primaryPgrDiv, '', todayYmd_().slice(0, 4), 'Aktif', 'Akun sistem (' + id + ') ' + marker, extraPgrDivs.join(','), serPlacements]);
      }
    } catch (e) {}
  }

  appendAudit_(ss, actor, 'CREATE_USER', id, 'Role: ' + (storedSubRole || role) + (storedDivId ? ' · Divisi: ' + storedDivId : '') + (memberDivs.length > 0 ? ' · Rangkap Anggota: ' + memberDivs.join(', ') : ''));
}

function updateUser_(ss, actor, targetUserId, payload) {
  if (!canManageUsers_(actor)) throw new Error('Akses ditolak. Hanya Management 3 yang dapat mengubah akun.');
  var role = String(payload.role || '');
  if (ROLES.indexOf(role) < 0) throw new Error('Role tidak valid.');
  var storedSubRole = role === 'Management' ? (normalizeMgmtSubRole_(payload.managementSubRole) || 'Management 3') : '';
  if (targetUserId === actor.userId && (role !== 'Management' || storedSubRole !== 'Management 3')) {
    throw new Error('Tidak dapat menurunkan role akun Management 3 Anda sendiri.');
  }
  var divId = String(payload.divisionId || '').trim();
  if (role === 'Ketua Divisi' && !divId) throw new Error('Pilih divisi RMC untuk akun Ketua Divisi.');
  var memberDivs = parseDivIds_(payload.memberDivisionIds, divId);
  var sheet = ss.getSheetByName('Users');
  var rows = getRows_(ss, 'Users');
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i][0] || '').trim() === targetUserId) {
      var cleanName = String(payload.name || '').trim() || String(rows[i][6] || targetUserId);
      sheet.getRange(i + 2, 4).setValue(role);
      sheet.getRange(i + 2, 7, 1, 2).setValues([[cleanName, divId]]);
      sheet.getRange(i + 2, 11).setValue(storedSubRole);
      if (payload.memberDivisionIds !== undefined) {
        sheet.getRange(i + 2, 10).setValue(memberDivs.join(','));
      }
      appendAudit_(ss, actor, 'UPDATE_USER', targetUserId, 'Nama: ' + cleanName + ' · Role: ' + (storedSubRole || role) + (divId ? ' · ' + divId : '') + (payload.memberDivisionIds !== undefined ? ' · Rangkap: ' + (memberDivs.join(', ') || '-') : ''));
      return;
    }
  }
  throw new Error('Akun tidak ditemukan.');
}

function resetUserPassword_(ss, actor, targetUserId, newPassword) {
  if (!canManageUsers_(actor)) throw new Error('Akses ditolak. Hanya Management 3 yang dapat mereset password.');
  if (String(newPassword || '').length < 10) throw new Error('Password baru minimal 10 karakter.');
  var sheet = ss.getSheetByName('Users');
  var rows = getRows_(ss, 'Users');
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i][0] || '').trim() === targetUserId) {
      var salt = Utilities.getUuid();
      var hash = sha256Hex_(salt + newPassword);
      sheet.getRange(i + 2, 2, 1, 2).setValues([[hash, salt]]);
      appendAudit_(ss, actor, 'RESET_PASSWORD', targetUserId, 'Password direset oleh Management 3');
      return;
    }
  }
  throw new Error('Akun tidak ditemukan.');
}

function setUserStatus_(ss, actor, targetUserId, status) {
  if (!canManageUsers_(actor)) throw new Error('Akses ditolak. Hanya Management 3 yang dapat mengubah status akun.');
  if (targetUserId === actor.userId && status !== 'Aktif') {
    throw new Error('Akun Management 3 yang sedang login tidak dapat menonaktifkan akunnya sendiri.');
  }
  var rows = getRows_(ss, 'Users');
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i][0] || '').trim() === targetUserId) {
      ss.getSheetByName('Users').getRange(i + 2, 5).setValue(status);
      appendAudit_(ss, actor, 'SET_USER_STATUS', targetUserId, 'Status -> ' + status);
      return;
    }
  }
  throw new Error('Akun tidak ditemukan.');
}

function buildAppData_(ss, user) {
  var role = user.role;
  var mgmtSub = getMgmtSubRole_(user);
  var needMitra = role === 'Management' || role === 'Sekretaris' || role === 'Bendahara';
  var needServices = mgmtSub === 'Management 3' || role === 'Sekretaris';
  var needQtn = mgmtSub === 'Management 3' || role === 'Sekretaris';
  var needQtnLines = mgmtSub === 'Management 3' || role === 'Sekretaris';
  var needInv = mgmtSub === 'Management 3' || mgmtSub === 'Ketua' || role === 'Sekretaris' || role === 'Bendahara';
  var needTrx = mgmtSub === 'Management 3' || mgmtSub === 'Ketua' || role === 'Bendahara' || role === 'Ketua Divisi';
  var needArchive = mgmtSub === 'Management 3' || mgmtSub === 'Ketua' || role === 'Sekretaris' || role === 'Bendahara';
  var needFunds = mgmtSub === 'Management 3' || mgmtSub === 'Ketua' || mgmtSub === 'Wakil Ketua' || role === 'Sekretaris' || role === 'Bendahara' || role === 'Ketua Divisi';
  var needLetters = role === 'Management' || role === 'Sekretaris' || role === 'Ketua Divisi';
  var needAttendance = role === 'Management' || role === 'Sekretaris' || role === 'Ketua Divisi';
  var needAgendas = role === 'Management' || role === 'Sekretaris';
  var needAudit = mgmtSub === 'Management 3' || mgmtSub === 'Ketua';

  var mitraRows = needMitra ? getRows_(ss, 'Database Mitra').filter(function(r) { return String(r[0] || '').trim(); }) : [];
  var serviceRows = needServices ? getRows_(ss, 'Database Layanan').filter(function(r) { return String(r[0] || '').trim(); }) : [];
  var qtnRows = needQtn ? getRows_(ss, 'Quotation Register').filter(function(r) { return String(r[0] || '').trim(); }) : [];
  var qtnLineRows = needQtnLines ? getRows_(ss, 'Quotation Lines').filter(function(r) { return String(r[0] || '').trim(); }) : [];
  var invRows = needInv ? getRows_(ss, 'Invoice Register').filter(function(r) { return String(r[0] || '').trim(); }) : [];
  var invLineRows = needInv ? getRows_(ss, 'Invoice Lines').filter(function(r) { return String(r[0] || '').trim(); }) : [];
  var trxRows = needTrx ? getRows_(ss, 'Transaksi Keuangan').filter(function(r) { return String(r[0] || '').trim(); }) : [];
  var archiveRows = needArchive ? getRows_(ss, 'Document Archive').filter(function(r) { return String(r[2] || '').trim(); }) : [];
  var divRows = getRows_(ss, 'Divisions').filter(function(r) { return String(r[0] || '').trim(); });
  var pengurusRows = getRows_(ss, 'Pengurus').filter(function(r) { return String(r[0] || '').trim(); });
  var programRows = getRows_(ss, 'Program Kegiatan').filter(function(r) { return String(r[0] || '').trim(); });
  var reqRows = needFunds ? getRows_(ss, 'Pengajuan Dana').filter(function(r) { return String(r[0] || '').trim(); }) : [];
  var budgetRows = needFunds ? getRows_(ss, 'Anggaran Divisi').filter(function(r) { return String(r[0] || '').trim(); }) : [];
  var letterRows = needLetters ? getRows_(ss, 'Surat Menyurat').filter(function(r) { return String(r[0] || '').trim(); }) : [];
  var agendaRows = needAgendas ? getRows_(ss, 'Agenda Rapat').filter(function(r) { return String(r[0] || '').trim(); }) : [];
  var taskRows = getRows_(ss, 'Division Tasks').filter(function(r) { return String(r[0] || '').trim(); });
  var attendanceRows = needAttendance ? getRows_(ss, 'Presensi Pengurus').filter(function(r) { return String(r[0] || '').trim(); }) : [];
  var auditRows = needAudit ? getRows_(ss, 'Audit Log').filter(function(r) { return String(r[0] || '').trim(); }) : [];

  var validCoop = ['Prospek', 'Negosiasi', 'Aktif', 'Nonaktif'];
  var mitra = mitraRows.map(function(r) {
    var st = String(r[9] || '').trim();
    return {
      id: cellStr_(r[0]), name: cellStr_(r[1]), address: cellStr_(r[2]), pic: cellStr_(r[3]),
      email: cellStr_(r[4]), phone: cellStr_(r[5]), legalName: cellStr_(r[6]), directorName: cellStr_(r[7]),
      commHistory: cellStr_(r[8]), cooperationStatus: validCoop.indexOf(st) >= 0 ? st : 'Aktif'
    };
  });

  var services = serviceRows.map(function(r) {
    return { code: cellStr_(r[0]), name: cellStr_(r[1]), unit: cellStr_(r[2]), price: money_(r[3]), note: cellStr_(r[4]) };
  });

  var qtnLinesMap = {};
  qtnLineRows.forEach(function(r) {
    var no = cellStr_(r[0]);
    if (!qtnLinesMap[no]) qtnLinesMap[no] = [];
    qtnLinesMap[no].push({
      code: cellStr_(r[1]), description: cellStr_(r[2]), qty: Number(r[3]) || 1,
      price: money_(r[4]), discountType: String(r[5] || 'nominal') === 'persen' ? 'persen' : 'nominal',
      discountValue: Number(r[6]) || 0, total: money_(r[7]), order: Number(r[8]) || 0
    });
  });

  var invLinesMap = {};
  invLineRows.forEach(function(r) {
    var no = cellStr_(r[0]);
    if (!invLinesMap[no]) invLinesMap[no] = [];
    invLinesMap[no].push({
      code: cellStr_(r[1]), description: cellStr_(r[2]), qty: Number(r[3]) || 1,
      price: money_(r[4]), discountType: String(r[5] || 'nominal') === 'persen' ? 'persen' : 'nominal',
      discountValue: Number(r[6]) || 0, total: money_(r[7]), order: Number(r[8]) || 0
    });
  });

  var quotations = qtnRows.map(function(r) {
    return {
      no: cellStr_(r[0]), company: cellStr_(r[1]), pic: cellStr_(r[2]), address: cellStr_(r[3]), email: cellStr_(r[4]),
      date: cellStr_(r[5]), validUntil: cellStr_(r[6]), subtotal: money_(r[7]),
      discountType: String(r[8] || 'nominal') === 'persen' ? 'persen' : 'nominal',
      discountValue: Number(r[9]) || 0, discount: money_(r[10]),
      taxLabel: cellStr_(r[17]).trim() || undefined, taxRate: Number(r[18]) || 0, taxAmount: money_(r[19]),
      total: money_(r[11]), status: cellStr_(r[12] || 'Terbit'), notes: cellStr_(r[13])
    };
  }).reverse();

  var mitraMap = {};
  mitra.forEach(function(m) { mitraMap[m.name] = m; });
  var qtnMap = {};
  quotations.forEach(function(q) { qtnMap[q.no] = q; });

  var invoices = invRows.map(function(r) {
    var total = money_(r[11]);
    var paid = money_(r[13]);
    var due = Math.max(0, total - paid);
    var status = due === 0 ? 'Lunas' : paid > 0 ? 'Dibayar Sebagian' : 'Belum Dibayar';
    var qtnNo = cellStr_(r[1]);
    var company = cellStr_(r[2]);
    var partner = mitraMap[company];
    var linkedQtn = qtnMap[qtnNo];
    var rawTaxLabel = cellStr_(r[19]).trim();
    var hasTaxRate = r[20] !== undefined && r[20] !== '';
    var hasTaxAmt = r[21] !== undefined && r[21] !== '';
    return {
      no: cellStr_(r[0]), qtnNo: qtnNo, company: company, pic: cellStr_(r[3]), address: cellStr_(r[4]),
      email: (partner && partner.email) || (linkedQtn && linkedQtn.email) || '', phone: (partner && partner.phone) || '',
      date: cellStr_(r[5]), dueDate: cellStr_(r[6]), subtotal: money_(r[7]), discount: money_(r[10]),
      taxLabel: rawTaxLabel || (linkedQtn && linkedQtn.taxLabel) || undefined,
      taxRate: hasTaxRate ? (Number(r[20]) || 0) : ((linkedQtn && linkedQtn.taxRate) || 0),
      taxAmount: hasTaxAmt ? money_(r[21]) : ((linkedQtn && linkedQtn.taxAmount) || 0),
      total: total, paid: paid, due: due, status: status, notes: (linkedQtn && linkedQtn.notes) || ''
    };
  }).reverse();

  var allTransactions = trxRows.map(function(r) {
    return {
      id: cellStr_(r[0]), date: cellStr_(r[1]),
      type: String(r[2] || '') === 'Pengeluaran' ? 'Pengeluaran' : 'Pemasukan',
      category: cellStr_(r[3] || 'Umum'), description: cellStr_(r[4]), partner: cellStr_(r[5]),
      amount: money_(r[6]), method: cellStr_(r[7]), reference: cellStr_(r[8]),
      divisionId: cellStr_(r[9]).trim() || undefined,
      proofUrl: cellStr_(r[10]).trim() || undefined,
      recordedBy: cellStr_(r[11]).trim() || undefined
    };
  }).reverse();

  var invMap = {};
  invoices.forEach(function(i) { invMap[i.no] = i; });
  var allArchive = [];

  archiveRows.forEach(function(r, idx) {
    var type = String(r[1] || '').toUpperCase() === 'INVOICE' ? 'INVOICE' : 'QUOTATION';
    var num = cellStr_(r[2]);
    if (type === 'QUOTATION' && qtnMap[num]) {
      var q = qtnMap[num];
      allArchive.push({
        id: 'ARC-' + idx + '-' + num, date: cellDateTimeStr_(r[0]), type: 'QUOTATION', number: num,
        company: q.company, createdBy: cellStr_(r[6] || 'RMC'), versionLabel: 'FINAL',
        snapshot: {
          type: 'QUOTATION', no: q.no, company: q.company, pic: q.pic,
          address: q.address, email: q.email, date: q.date, validUntil: q.validUntil,
          subtotal: q.subtotal, discount: q.discount, taxLabel: q.taxLabel, taxRate: q.taxRate, taxAmount: q.taxAmount,
          total: q.total, notes: q.notes,
          items: (qtnLinesMap[num] || []).sort(function(a, b) { return a.order - b.order; })
        }
      });
    } else if (type === 'INVOICE' && invMap[num]) {
      var inv = invMap[num];
      allArchive.push({
        id: 'ARC-' + idx + '-' + num, date: cellDateTimeStr_(r[0]), type: 'INVOICE', number: num,
        company: inv.company, createdBy: cellStr_(r[6] || 'RMC'), versionLabel: inv.status.toUpperCase(),
        snapshot: {
          type: 'INVOICE', no: inv.no, qtnNo: inv.qtnNo, company: inv.company, pic: inv.pic,
          address: inv.address, email: inv.email, phone: inv.phone, date: inv.date, dueDate: inv.dueDate,
          subtotal: inv.subtotal, discount: inv.discount, taxLabel: inv.taxLabel, taxRate: inv.taxRate, taxAmount: inv.taxAmount,
          total: inv.total, paid: inv.paid, due: inv.due, paymentStatus: inv.status, notes: inv.notes,
          items: (invLinesMap[num] || []).sort(function(a, b) { return a.order - b.order; })
        }
      });
    }
  });

  var seenArc = {};
  allArchive.forEach(function(a) { seenArc[a.type + ':' + a.number] = true; });
  quotations.forEach(function(q, i) {
    if (!seenArc['QUOTATION:' + q.no]) {
      allArchive.push({
        id: 'QTN-ARC-' + i, date: q.date, type: 'QUOTATION', number: q.no,
        company: q.company, createdBy: 'RMC', versionLabel: 'FINAL',
        snapshot: {
          type: 'QUOTATION', no: q.no, company: q.company, pic: q.pic,
          address: q.address, email: q.email, date: q.date, validUntil: q.validUntil,
          subtotal: q.subtotal, discount: q.discount, taxLabel: q.taxLabel, taxRate: q.taxRate, taxAmount: q.taxAmount,
          total: q.total, notes: q.notes,
          items: (qtnLinesMap[q.no] || []).sort(function(a, b) { return a.order - b.order; })
        }
      });
    }
  });
  invoices.forEach(function(inv, i) {
    if (!seenArc['INVOICE:' + inv.no]) {
      allArchive.push({
        id: 'INV-ARC-' + i, date: inv.date, type: 'INVOICE', number: inv.no,
        company: inv.company, createdBy: 'RMC', versionLabel: inv.status.toUpperCase(),
        snapshot: {
          type: 'INVOICE', no: inv.no, qtnNo: inv.qtnNo, company: inv.company, pic: inv.pic,
          address: inv.address, email: inv.email, phone: inv.phone, date: inv.date, dueDate: inv.dueDate,
          subtotal: inv.subtotal, discount: inv.discount, taxLabel: inv.taxLabel, taxRate: inv.taxRate, taxAmount: inv.taxAmount,
          total: inv.total, paid: inv.paid, due: inv.due, paymentStatus: inv.status, notes: inv.notes,
          items: (invLinesMap[inv.no] || []).sort(function(a, b) { return a.order - b.order; })
        }
      });
    }
  });
  allArchive.reverse();

  var divisions = divRows.map(function(r) {
    return {
      id: cellStr_(r[0]).trim(), name: cellStr_(r[1]).trim(), code: cellStr_(r[2]).trim(),
      description: cellStr_(r[3]).trim(),
      status: String(r[4] || 'Aktif').trim() === 'Nonaktif' ? 'Nonaktif' : 'Aktif',
      headUserId: cellStr_(r[5]).trim()
    };
  });

  var allPengurus = pengurusRows.map(function(r) {
    var rawPrimaryDiv = cellStr_(r[3]).trim();
    var rawPrimaryPos = cellStr_(r[2]).trim();
    var placements = parsePlacements_(r[9], rawPrimaryDiv, rawPrimaryPos, r[8]);
    var primaryDiv = placements.length > 0 ? placements[0].divisionId : rawPrimaryDiv;
    var primaryPos = placements.length > 0 ? placements[0].position : rawPrimaryPos;
    var extraMap = {};
    var extraDivs = [];
    for (var pli = 1; pli < placements.length; pli++) {
      var dCode = placements[pli].divisionId;
      if (dCode !== primaryDiv && !extraMap[dCode]) { extraMap[dCode] = true; extraDivs.push(dCode); }
    }
    var legacyExtra = parseDivIds_(r[8], primaryDiv);
    for (var lxi = 0; lxi < legacyExtra.length; lxi++) {
      if (!extraMap[legacyExtra[lxi]]) { extraMap[legacyExtra[lxi]] = true; extraDivs.push(legacyExtra[lxi]); }
    }
    return {
      id: cellStr_(r[0]).trim(), name: cellStr_(r[1]).trim(), position: primaryPos,
      divisionId: primaryDiv,
      extraDivisionIds: extraDivs.length > 0 ? extraDivs : undefined,
      placements: placements.length > 0 ? placements : undefined,
      contact: cellStr_(r[4]).trim(), period: cellStr_(r[5]).trim(),
      status: String(r[6] || 'Aktif').trim() === 'Nonaktif' ? 'Nonaktif' : 'Aktif',
      notes: cellStr_(r[7]).trim()
    };
  }).reverse();

  var allPrograms = programRows.map(function(r) {
    return {
      id: cellStr_(r[0]).trim(), divisionId: cellStr_(r[1]).trim(), name: cellStr_(r[2]).trim(),
      pic: cellStr_(r[3]).trim(), startDate: cellStr_(r[4]), endDate: cellStr_(r[5]),
      status: cellStr_(r[6] || 'Direncanakan'), budget: money_(r[7]),
      progress: Math.max(0, Math.min(100, Number(r[8]) || 0)), description: cellStr_(r[9]).trim()
    };
  }).reverse();

  var allFundRequests = reqRows.map(function(r) {
    return {
      id: cellStr_(r[0]).trim(), divisionId: cellStr_(r[1]).trim(), programId: cellStr_(r[2]).trim(),
      title: cellStr_(r[3]).trim(), amount: money_(r[4]), requestDate: cellStr_(r[5]),
      requestedBy: cellStr_(r[6]).trim(), status: cellStr_(r[7] || 'Menunggu'),
      processedBy: cellStr_(r[8]).trim(), processedAt: cellDateTimeStr_(r[9]),
      notes: cellStr_(r[10]).trim(), disbursementProof: cellStr_(r[11]).trim()
    };
  }).reverse();

  var allBudgets = budgetRows.map(function(r) {
    return {
      id: cellStr_(r[0]).trim(), divisionId: cellStr_(r[1]).trim(), period: cellStr_(r[2]).trim(),
      allocated: money_(r[3]), spent: money_(r[4]), notes: cellStr_(r[5]).trim()
    };
  });

  var allLetters = letterRows.map(function(r) {
    var lNo = cellStr_(r[0]).trim();
    var lKind = cellStr_(r[1] || 'Surat Keluar');
    var rawCat = cellStr_(r[9]).trim();
    var tplId = cellStr_(r[10]).trim() || undefined;
    var docPayload = cellStr_(r[11]).trim() || undefined;
    var cat = (rawCat === 'Internal' || rawCat === 'Eksternal')
      ? rawCat
      : (tplId ? (/^INT-/i.test(tplId) ? 'Internal' : 'Eksternal') : ((lKind === 'SK / Surat Tugas' || /\\/INT\\b|RMC-INT/i.test(lNo)) ? 'Internal' : 'Eksternal'));
    return {
      no: lNo, kind: lKind, category: cat, templateId: tplId, documentPayload: docPayload,
      subject: cellStr_(r[2]).trim(), recipient: cellStr_(r[3]).trim(), date: cellStr_(r[4]),
      fileUrl: cellStr_(r[5]).trim(), status: cellStr_(r[6] || 'Draft'),
      createdBy: cellStr_(r[7]).trim(), divisionId: cellStr_(r[8]).trim()
    };
  }).reverse();

  var allAgendas = agendaRows.map(function(r) {
    var aId = cellStr_(r[0]).trim();
    var rawKind = cellStr_(r[8]).trim();
    var kind = (rawKind === 'Jadwal Kajian' || (!rawKind && /^KJN-/i.test(aId)))
      ? 'Jadwal Kajian'
      : (rawKind === 'Agenda Kegiatan' || (!rawKind && /^KGT-/i.test(aId)))
        ? 'Agenda Kegiatan'
        : 'Rapat';
    var speaker = cellStr_(r[9]).trim();
    var topic = cellStr_(r[10]).trim();
    return {
      id: aId, kind: kind, title: cellStr_(r[1]).trim(), date: cellStr_(r[2]),
      timePlace: cellStr_(r[3]).trim(), participants: cellStr_(r[4]).trim(),
      speaker: speaker || undefined, topic: topic || undefined,
      status: cellStr_(r[5] || 'Terjadwal'), minutes: cellStr_(r[6]).trim(), createdBy: cellStr_(r[7]).trim()
    };
  }).reverse();

  var allTasks = taskRows.map(function(r) {
    return {
      id: cellStr_(r[0]).trim(), divisionId: cellStr_(r[1]).trim(), programId: cellStr_(r[2]).trim(),
      title: cellStr_(r[3]).trim(), assignee: cellStr_(r[4]).trim(), deadline: cellStr_(r[5]),
      priority: cellStr_(r[6] || 'Sedang'), status: cellStr_(r[7] || 'Todo'), notes: cellStr_(r[8]).trim()
    };
  }).reverse();

  var validAttStatuses = ['Hadir', 'Alfa', 'Izin', 'Sakit', 'Libur'];
  var validAttPlatforms = ['Discord Only', 'Maps Only', 'Discord dan Maps'];
  var allAttendance = attendanceRows.map(function(r) {
    var rawSt = cellStr_(r[5]).trim();
    var st = validAttStatuses.indexOf(rawSt) >= 0 ? rawSt : 'Hadir';
    var rawPlat = cellStr_(r[10]).trim();
    var plat = (st === 'Hadir' && validAttPlatforms.indexOf(rawPlat) >= 0) ? rawPlat : '';
    return {
      id: cellStr_(r[0]).trim(),
      date: cellStr_(r[1]),
      divisionId: cellStr_(r[2]).trim(),
      pengurusId: cellStr_(r[3]).trim(),
      pengurusName: cellStr_(r[4]).trim(),
      status: st,
      note: cellStr_(r[6]).trim(),
      recordedBy: cellStr_(r[7]).trim(),
      updatedAt: cellDateTimeStr_(r[8]),
      eventType: cellStr_(r[9]).trim(),
      platform: plat
    };
  }).reverse();

  var allAuditLogs = auditRows.map(function(r) {
    return {
      timestamp: cellDateTimeStr_(r[0]), userId: cellStr_(r[1]).trim(), role: cellStr_(r[2]).trim(),
      divisionId: cellStr_(r[3]).trim(), action: cellStr_(r[4]).trim(), target: cellStr_(r[5]).trim(), detail: cellStr_(r[6]).trim()
    };
  }).reverse().slice(0, 300);

  var viewableDivs = getViewableDivs_(user);
  var memberOnlyDivs = parseDivIds_(user.memberDivisionIds, user.divisionId);
  var hasInList = function(arr, val) { return arr.indexOf(val) >= 0; };
  var matchesAnyInList = function(arr, vals) {
    if (!vals || !vals.length) return false;
    for (var vi = 0; vi < vals.length; vi++) { if (arr.indexOf(vals[vi]) >= 0) return true; }
    return false;
  };

  if (user.role === 'Ketua Divisi') {
    var divId = String(user.divisionId || '').trim() || '__UNASSIGNED__';
    var kdScope = viewableDivs.length > 0 ? viewableDivs : [divId];
    var divTrx = allTransactions.filter(function(t) { return (t.divisionId || '').trim() === divId; }).slice(0, 100);
    var divInc = divTrx.filter(function(t) { return t.type === 'Pemasukan'; }).reduce(function(s, t) { return s + t.amount; }, 0);
    var divExp = divTrx.filter(function(t) { return t.type === 'Pengeluaran'; }).reduce(function(s, t) { return s + t.amount; }, 0);
    return {
      ok: true, scriptVersion: RMC_SCRIPT_VERSION, user: user, mitra: [], services: [], quotations: [], invoices: [],
      transactions: divTrx, archive: [],
      divisions: divisions.filter(function(d) { return hasInList(kdScope, d.id); }),
      pengurus: allPengurus.filter(function(p) { return hasInList(kdScope, p.divisionId) || matchesAnyInList(kdScope, p.extraDivisionIds); }),
      programs: allPrograms.filter(function(p) { return hasInList(kdScope, p.divisionId); }),
      fundRequests: allFundRequests.filter(function(f) { return f.divisionId === divId; }),
      divisionBudgets: allBudgets.filter(function(b) { return b.divisionId === divId; }),
      letters: allLetters.filter(function(l) { return l.divisionId === divId; }),
      agendas: [],
      tasks: allTasks.filter(function(t) { return hasInList(kdScope, t.divisionId); }),
      attendance: allAttendance.filter(function(a) { return a.divisionId === divId; }),
      auditLogs: [],
      stats: {
        quotationCount: 0, invoiceCount: 0, quotationValue: 0, invoiceValue: 0,
        unpaidInvoiceCount: 0, outstandingDue: 0, income: divInc, expense: divExp, balance: divInc - divExp
      }
    };
  }

  if (user.role === 'Sekretaris') {
    return {
      ok: true, scriptVersion: RMC_SCRIPT_VERSION, user: user, mitra: mitra, services: services, quotations: quotations, invoices: invoices,
      transactions: [], archive: allArchive, divisions: divisions, pengurus: allPengurus,
      programs: memberOnlyDivs.length > 0 ? allPrograms.filter(function(p) { return hasInList(memberOnlyDivs, p.divisionId); }) : [],
      fundRequests: allFundRequests, divisionBudgets: allBudgets, letters: allLetters, agendas: allAgendas,
      tasks: memberOnlyDivs.length > 0 ? allTasks.filter(function(t) { return hasInList(memberOnlyDivs, t.divisionId); }) : [],
      attendance: allAttendance,
      auditLogs: [],
      stats: {
        quotationCount: quotations.length, invoiceCount: invoices.length,
        quotationValue: quotations.reduce(function(s, q) { return s + q.total; }, 0),
        invoiceValue: invoices.reduce(function(s, i) { return s + i.total; }, 0),
        unpaidInvoiceCount: invoices.filter(function(i) { return i.due > 0; }).length,
        outstandingDue: invoices.reduce(function(s, i) { return s + i.due; }, 0),
        income: 0, expense: 0, balance: 0
      }
    };
  }

  if (user.role === 'Bendahara') {
    var bIncome = allTransactions.filter(function(t) { return t.type === 'Pemasukan'; }).reduce(function(s, t) { return s + t.amount; }, 0);
    var bExpense = allTransactions.filter(function(t) { return t.type === 'Pengeluaran'; }).reduce(function(s, t) { return s + t.amount; }, 0);
    return {
      ok: true, scriptVersion: RMC_SCRIPT_VERSION, user: user, mitra: mitra, services: [], quotations: [], invoices: invoices,
      transactions: allTransactions.slice(0, 100),
      archive: allArchive.filter(function(a) { return a.type === 'INVOICE'; }),
      divisions: divisions,
      pengurus: memberOnlyDivs.length > 0 ? allPengurus.filter(function(p) { return hasInList(memberOnlyDivs, p.divisionId) || matchesAnyInList(memberOnlyDivs, p.extraDivisionIds); }) : [],
      programs: allPrograms,
      fundRequests: allFundRequests, divisionBudgets: allBudgets, letters: [], agendas: [],
      tasks: memberOnlyDivs.length > 0 ? allTasks.filter(function(t) { return hasInList(memberOnlyDivs, t.divisionId); }) : [],
      attendance: [],
      auditLogs: [],
      stats: {
        quotationCount: 0, invoiceCount: invoices.length, quotationValue: 0,
        invoiceValue: invoices.reduce(function(s, i) { return s + i.total; }, 0),
        unpaidInvoiceCount: invoices.filter(function(i) { return i.due > 0; }).length,
        outstandingDue: invoices.reduce(function(s, i) { return s + i.due; }, 0),
        income: bIncome, expense: bExpense, balance: bIncome - bExpense
      }
    };
  }

  if (mgmtSub === 'HRD') {
    return {
      ok: true, scriptVersion: RMC_SCRIPT_VERSION, user: user, mitra: mitra, services: [], quotations: [], invoices: [],
      transactions: [], archive: [],
      divisions: divisions, pengurus: allPengurus, programs: [],
      fundRequests: [], divisionBudgets: [],
      letters: allLetters.filter(function(l) { return String(l.divisionId || '').trim().toUpperCase() === 'SDM'; }),
      agendas: allAgendas, tasks: allTasks, attendance: allAttendance, auditLogs: [],
      stats: {
        quotationCount: 0, invoiceCount: 0, quotationValue: 0, invoiceValue: 0,
        unpaidInvoiceCount: 0, outstandingDue: 0, income: 0, expense: 0, balance: 0
      }
    };
  }

  if (mgmtSub === 'Wakil Ketua') {
    return {
      ok: true, scriptVersion: RMC_SCRIPT_VERSION, user: user, mitra: mitra, services: [], quotations: [], invoices: [],
      transactions: [], archive: [],
      divisions: divisions, pengurus: allPengurus, programs: allPrograms,
      fundRequests: allFundRequests, divisionBudgets: allBudgets,
      letters: allLetters, agendas: allAgendas, tasks: allTasks, attendance: allAttendance, auditLogs: [],
      stats: {
        quotationCount: 0, invoiceCount: 0, quotationValue: 0, invoiceValue: 0,
        unpaidInvoiceCount: 0, outstandingDue: 0, income: 0, expense: 0, balance: 0
      }
    };
  }

  var income = allTransactions.filter(function(t) { return t.type === 'Pemasukan'; }).reduce(function(s, t) { return s + t.amount; }, 0);
  var expense = allTransactions.filter(function(t) { return t.type === 'Pengeluaran'; }).reduce(function(s, t) { return s + t.amount; }, 0);

  if (mgmtSub === 'Ketua') {
    return {
      ok: true, scriptVersion: RMC_SCRIPT_VERSION, user: user, mitra: mitra, services: [], quotations: [], invoices: invoices,
      transactions: allTransactions.slice(0, 100),
      archive: allArchive.filter(function(a) { return a.type === 'INVOICE'; }),
      divisions: divisions, pengurus: allPengurus, programs: allPrograms,
      fundRequests: allFundRequests, divisionBudgets: allBudgets,
      letters: allLetters, agendas: allAgendas, tasks: allTasks, attendance: allAttendance, auditLogs: allAuditLogs,
      stats: {
        quotationCount: 0, invoiceCount: invoices.length, quotationValue: 0,
        invoiceValue: invoices.reduce(function(s, i) { return s + i.total; }, 0),
        unpaidInvoiceCount: invoices.filter(function(i) { return i.due > 0; }).length,
        outstandingDue: invoices.reduce(function(s, i) { return s + i.due; }, 0),
        income: income, expense: expense, balance: income - expense
      }
    };
  }

  return {
    ok: true, scriptVersion: RMC_SCRIPT_VERSION, user: user, mitra: mitra, services: services, quotations: quotations, invoices: invoices,
    transactions: allTransactions.slice(0, 100), archive: allArchive,
    divisions: divisions, pengurus: allPengurus, programs: allPrograms,
    fundRequests: allFundRequests, divisionBudgets: allBudgets,
    letters: allLetters, agendas: allAgendas, tasks: allTasks, attendance: allAttendance, auditLogs: allAuditLogs,
    stats: {
      quotationCount: quotations.length, invoiceCount: invoices.length,
      quotationValue: quotations.reduce(function(s, q) { return s + q.total; }, 0),
      invoiceValue: invoices.reduce(function(s, i) { return s + i.total; }, 0),
      unpaidInvoiceCount: invoices.filter(function(i) { return i.due > 0; }).length,
      outstandingDue: invoices.reduce(function(s, i) { return s + i.due; }, 0),
      income: income, expense: expense, balance: income - expense
    }
  };
}

function createMitra_(ss, actor, payload) {
  if (!canEditMitra_(actor)) throw new Error('Akses ditolak untuk menambah data klien.');
  var rows = getRows_(ss, 'Database Mitra');
  var maxNum = rows.reduce(function(m, r) {
    var match = String(r[0] || '').match(/(?:MTR|KLN)-(\\d+)/i);
    var num = match ? Number(match[1]) : 0;
    return isFinite(num) && num > m ? num : m;
  }, rows.length);
  var id = 'KLN-' + ('000' + (maxNum + 1)).slice(-3);
  var item = {
    id: id, name: String(payload.name || '').trim(), legalName: String(payload.legalName || '').trim(),
    address: String(payload.address || '').trim(), directorName: String(payload.directorName || '').trim(),
    pic: String(payload.pic || '').trim(), email: String(payload.email || '').trim(),
    phone: String(payload.phone || '').trim(), commHistory: String(payload.commHistory || '').trim(),
    cooperationStatus: String(payload.cooperationStatus || 'Prospek')
  };
  ss.getSheetByName('Database Mitra').appendRow([
    item.id, item.name, item.address, item.pic, item.email,
    item.phone, item.legalName, item.directorName, item.commHistory, item.cooperationStatus
  ]);
  item.ok = true;
  return item;
}

function updateMitra_(ss, actor, id, payload) {
  if (!canEditMitra_(actor)) throw new Error('Akses ditolak untuk mengubah data klien.');
  var sheet = ss.getSheetByName('Database Mitra');
  var rows = getRows_(ss, 'Database Mitra');
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i][0] || '') === id) {
      sheet.getRange(i + 2, 1, 1, 10).setValues([[
        id, String(payload.name || '').trim(), String(payload.address || '').trim(),
        String(payload.pic || '').trim(), String(payload.email || '').trim(), String(payload.phone || '').trim(),
        String(payload.legalName || '').trim(), String(payload.directorName || '').trim(),
        String(payload.commHistory || '').trim(), String(payload.cooperationStatus || 'Prospek')
      ]]);
      return;
    }
  }
  throw new Error('Data klien tidak ditemukan.');
}

function createService_(ss, actor, payload) {
  if (!canEditServices_(actor)) throw new Error('Akses ditolak untuk menambah layanan.');
  var code = String(payload.code || '').trim().toUpperCase();
  var name = String(payload.name || '').trim();
  var unit = String(payload.unit || '').trim() || 'Per Paket';
  var price = Math.max(0, money_(payload.price));
  if (!code) throw new Error('Kode layanan wajib diisi.');
  if (!name) throw new Error('Nama layanan wajib diisi.');
  var rows = getRows_(ss, 'Database Layanan');
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i][0] || '').trim().toUpperCase() === code) throw new Error('Kode layanan sudah terdaftar.');
  }
  ss.getSheetByName('Database Layanan').appendRow([code, name, unit, price, String(payload.note || '').trim()]);
}

function updateService_(ss, actor, code, payload) {
  if (!canEditServices_(actor)) throw new Error('Akses ditolak.');
  var normalized = code.trim().toUpperCase();
  var name = String(payload.name || '').trim();
  var unit = String(payload.unit || '').trim() || 'Per Paket';
  var price = Math.max(0, money_(payload.price));
  if (!name) throw new Error('Nama layanan wajib diisi.');
  var sheet = ss.getSheetByName('Database Layanan');
  var rows = getRows_(ss, 'Database Layanan');
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i][0] || '').trim().toUpperCase() === normalized) {
      sheet.getRange(i + 2, 1, 1, 5).setValues([[normalized, name, unit, price, String(payload.note || '').trim()]]);
      return;
    }
  }
  throw new Error('Layanan tidak ditemukan.');
}

function deleteService_(ss, actor, code) {
  if (!canEditServices_(actor)) throw new Error('Akses ditolak.');
  var normalized = code.trim().toUpperCase();
  var sheet = ss.getSheetByName('Database Layanan');
  var rows = getRows_(ss, 'Database Layanan');
  var deleted = 0;
  for (var i = rows.length - 1; i >= 0; i--) {
    if (String(rows[i][0] || '').trim().toUpperCase() === normalized) {
      sheet.deleteRow(i + 2);
      deleted++;
    }
  }
  if (!deleted) throw new Error('Layanan tidak ditemukan.');
}

function generateDocNumber_(prefix, existingNumbers) {
  var year = todayYmd_().slice(0, 4);
  var maxSeq = existingNumbers
    .filter(function(n) { return n.indexOf('/' + year) >= 0; })
    .reduce(function(max, n) {
      var m = n.match(/\\/(\\d+)\\/\\d{4}$/);
      var num = m ? Number(m[1]) : 0;
      return isFinite(num) && num > max ? num : max;
    }, 0);
  return prefix + '/RMC/' + ('000' + (maxSeq + 1)).slice(-3) + '/' + year;
}

function saveQuotation_(ss, actor, payload) {
  if (!canManageQuotations_(actor)) throw new Error('Akses ditolak untuk membuat quotation.');
  var mitraRows = getRows_(ss, 'Database Mitra');
  var qtnRows = getRows_(ss, 'Quotation Register');
  var partner = null;
  for (var i = 0; i < mitraRows.length; i++) {
    if (String(mitraRows[i][0] || '') === String(payload.partnerId || '')) { partner = mitraRows[i]; break; }
  }
  if (!partner) throw new Error('Data klien tidak ditemukan.');
  var items = payload.items || [];
  if (!items.length) throw new Error('Isi minimal satu layanan.');

  var customNo = String(payload.no || '').trim();
  if (customNo) {
    for (var qIdx = 0; qIdx < qtnRows.length; qIdx++) {
      if (String(qtnRows[qIdx][0] || '').trim().toLowerCase() === customNo.toLowerCase()) {
        throw new Error('Nomor Quotation "' + customNo + '" sudah terdaftar.');
      }
    }
  }
  var no = customNo || generateDocNumber_('QTN', qtnRows.map(function(r) { return String(r[0] || ''); }));
  var subtotal = 0;
  var itemDiscount = 0;
  var lineRows = [];

  for (var j = 0; j < items.length; j++) {
    var it = items[j];
    var qty = Number(it.qty);
    var price = money_(it.price);
    if (!String(it.description || '').trim() || qty <= 0) throw new Error('Periksa nama layanan dan jumlah.');
    var gross = Math.round(qty * price);
    var cut = calcDiscount_(gross, it.discountType, it.discountValue);
    subtotal += gross;
    itemDiscount += cut;
    lineRows.push([
      no, String(it.code || 'CUSTOM'), String(it.description || '').trim(),
      qty, price, String(it.discountType || 'nominal'), Number(it.discountValue) || 0, gross - cut, j + 1
    ]);
  }

  var remaining = subtotal - itemDiscount;
  var docCut = calcDiscount_(remaining, payload.discountType, payload.discountValue);
  var totalDiscount = itemDiscount + docCut;
  var afterDiscount = Math.max(0, subtotal - totalDiscount);
  var safeTaxRate = Math.max(0, Math.min(100, Number(payload.taxRate || 0) || 0));
  var rawTaxAmount = Math.round((afterDiscount * safeTaxRate) / 100);
  var taxMode = String(payload.taxMode || '') === 'deduct' ? 'deduct' : 'add';
  var taxAmount = rawTaxAmount === 0 ? 0 : (taxMode === 'deduct' ? -rawTaxAmount : rawTaxAmount);
  var taxLabel = safeTaxRate > 0 ? (String(payload.taxLabel || '').trim() || ('Pajak (' + safeTaxRate + '%)')) : '';
  var total = Math.max(0, afterDiscount + taxAmount);

  getSheetSafe_(ss, 'Quotation Register').appendRow([
    no, cellStr_(partner[1]), cellStr_(partner[3]), cellStr_(partner[2]), cellStr_(partner[4]),
    String(payload.date || todayYmd_()), String(payload.validUntil || todayYmd_()),
    subtotal, String(payload.discountType || 'nominal'), Number(payload.discountValue) || 0,
    totalDiscount, total, 'Terbit', String(payload.notes || '').trim(), '', '', '',
    taxLabel, safeTaxRate, taxAmount
  ]);

  var lineSheet = getSheetSafe_(ss, 'Quotation Lines');
  lineSheet.getRange(lineSheet.getLastRow() + 1, 1, lineRows.length, 9).setValues(lineRows);
  getSheetSafe_(ss, 'Document Archive').appendRow([nowDateTime_(), 'QUOTATION', no, cellStr_(partner[1]), 'SHEETS-SNAPSHOT', '', actor.userId]);
  appendAudit_(ss, actor, 'CREATE_QUOTATION', no, cellStr_(partner[1]) + ' · Rp ' + total);
  return { ok: true, no: no, subtotal: subtotal, discount: totalDiscount, tax: taxAmount, total: total };
}

function updateQuotation_(ss, actor, originalNo, payload) {
  if (!canManageQuotations_(actor)) throw new Error('Akses ditolak untuk mengubah quotation.');
  var origTrim = String(originalNo || '').trim();
  if (!origTrim) throw new Error('Nomor quotation asal tidak valid.');
  var mitraRows = getRows_(ss, 'Database Mitra');
  var qtnSheet = getSheetSafe_(ss, 'Quotation Register');
  var qtnRows = getRows_(ss, 'Quotation Register');

  var qtnIdx = -1;
  for (var qi = 0; qi < qtnRows.length; qi++) {
    if (String(qtnRows[qi][0] || '').trim() === origTrim) { qtnIdx = qi; break; }
  }
  if (qtnIdx < 0) throw new Error('Quotation ' + origTrim + ' tidak ditemukan.');
  var partner = null;
  for (var pi = 0; pi < mitraRows.length; pi++) {
    if (String(mitraRows[pi][0] || '') === String(payload.partnerId || '')) { partner = mitraRows[pi]; break; }
  }
  if (!partner) throw new Error('Data klien tidak ditemukan.');
  var items = payload.items || [];
  if (!items.length) throw new Error('Isi minimal satu layanan.');

  var customNo = String(payload.no || '').trim();
  var newNo = customNo || origTrim;
  if (newNo.toLowerCase() !== origTrim.toLowerCase()) {
    for (var chk = 0; chk < qtnRows.length; chk++) {
      if (chk !== qtnIdx && String(qtnRows[chk][0] || '').trim().toLowerCase() === newNo.toLowerCase()) {
        throw new Error('Nomor Quotation "' + newNo + '" sudah terdaftar.');
      }
    }
  }

  var subtotal = 0;
  var itemDiscount = 0;
  var lineRows = [];
  for (var j = 0; j < items.length; j++) {
    var it = items[j];
    var qty = Number(it.qty);
    var price = money_(it.price);
    if (!String(it.description || '').trim() || qty <= 0) throw new Error('Periksa nama layanan dan jumlah.');
    var gross = Math.round(qty * price);
    var cut = calcDiscount_(gross, it.discountType, it.discountValue);
    subtotal += gross;
    itemDiscount += cut;
    lineRows.push([
      newNo, String(it.code || 'CUSTOM'), String(it.description || '').trim(),
      qty, price, String(it.discountType || 'nominal'), Number(it.discountValue) || 0, gross - cut, j + 1
    ]);
  }

  var remaining = subtotal - itemDiscount;
  var docCut = calcDiscount_(remaining, payload.discountType, payload.discountValue);
  var totalDiscount = itemDiscount + docCut;
  var afterDiscount = Math.max(0, subtotal - totalDiscount);
  var safeTaxRate = Math.max(0, Math.min(100, Number(payload.taxRate || 0) || 0));
  var rawTaxAmount = Math.round((afterDiscount * safeTaxRate) / 100);
  var taxMode = String(payload.taxMode || '') === 'deduct' ? 'deduct' : 'add';
  var taxAmount = rawTaxAmount === 0 ? 0 : (taxMode === 'deduct' ? -rawTaxAmount : rawTaxAmount);
  var taxLabel = safeTaxRate > 0 ? (String(payload.taxLabel || '').trim() || ('Pajak (' + safeTaxRate + '%)')) : '';
  var total = Math.max(0, afterDiscount + taxAmount);

  var existingRow = qtnRows[qtnIdx];
  qtnSheet.getRange(qtnIdx + 2, 1, 1, 20).setValues([[
    newNo, cellStr_(partner[1]), cellStr_(partner[3]), cellStr_(partner[2]), cellStr_(partner[4]),
    String(payload.date || todayYmd_()), String(payload.validUntil || todayYmd_()),
    subtotal, String(payload.discountType || 'nominal'), Number(payload.discountValue) || 0,
    totalDiscount, total, cellStr_(existingRow[12] || 'Terbit'), String(payload.notes || '').trim(),
    cellStr_(existingRow[14]), cellStr_(existingRow[15]), cellStr_(existingRow[16]),
    taxLabel, safeTaxRate, taxAmount
  ]]);

  deleteByColMatch_(ss, 'Quotation Lines', 0, origTrim);
  var lineSheet = getSheetSafe_(ss, 'Quotation Lines');
  lineSheet.getRange(lineSheet.getLastRow() + 1, 1, lineRows.length, 9).setValues(lineRows);

  var arcSheet = getSheetSafe_(ss, 'Document Archive');
  var arcRows = getRows_(ss, 'Document Archive');
  var updatedArc = false;
  for (var ai = 0; ai < arcRows.length; ai++) {
    if (String(arcRows[ai][1] || '').trim().toUpperCase() === 'QUOTATION' && String(arcRows[ai][2] || '').trim() === origTrim) {
      arcSheet.getRange(ai + 2, 3, 1, 2).setValues([[newNo, cellStr_(partner[1])]]);
      updatedArc = true;
    }
  }
  if (!updatedArc) {
    arcSheet.appendRow([nowDateTime_(), 'QUOTATION', newNo, cellStr_(partner[1]), 'SHEETS-SNAPSHOT', '', actor.userId]);
  }
  if (newNo !== origTrim) {
    var invSheet = getSheetSafe_(ss, 'Invoice Register');
    var invRows = getRows_(ss, 'Invoice Register');
    for (var ii = 0; ii < invRows.length; ii++) {
      if (String(invRows[ii][1] || '').trim() === origTrim) invSheet.getRange(ii + 2, 2).setValue(newNo);
    }
  }
  return { ok: true, no: newNo, subtotal: subtotal, discount: totalDiscount, tax: taxAmount, total: total };
}

function saveInvoice_(ss, actor, payload) {
  if (!canCreateInvoiceDraft_(actor)) throw new Error('Akses ditolak untuk membuat invoice.');
  if (actor.role === 'Sekretaris' && money_(payload.paid || 0) > 0) {
    throw new Error('Akses ditolak: Sekretaris hanya membuat draft invoice tanpa mengonfirmasi pembayaran.');
  }
  var qtnRows = getRows_(ss, 'Quotation Register');
  var qtnLineRows = getRows_(ss, 'Quotation Lines');
  var invRows = getRows_(ss, 'Invoice Register');
  var qtnNo = String(payload.qtnNo || '');
  var q = null;
  for (var i = 0; i < qtnRows.length; i++) {
    if (String(qtnRows[i][0] || '') === qtnNo) { q = qtnRows[i]; break; }
  }
  if (!q) throw new Error('Quotation tidak ditemukan.');
  for (var k = 0; k < invRows.length; k++) {
    if (String(invRows[k][1] || '') === qtnNo) throw new Error('Quotation ini sudah memiliki Invoice Tagihan.');
  }

  var no = generateDocNumber_('INV', invRows.map(function(r) { return String(r[0] || ''); }));
  var total = money_(q[11]);
  var paid = Math.max(0, Math.min(total, money_(payload.paid || 0)));
  var due = Math.max(0, total - paid);
  var paymentStatus = due === 0 ? 'Lunas' : paid > 0 ? 'Dibayar Sebagian' : 'Belum Dibayar';
  var taxLabel = cellStr_(q[17]).trim();
  var taxRate = Number(q[18]) || 0;
  var taxAmount = money_(q[19]);

  getSheetSafe_(ss, 'Invoice Register').appendRow([
    no, cellStr_(q[0]), cellStr_(q[1]), cellStr_(q[2]), cellStr_(q[3]),
    String(payload.date || todayYmd_()), String(payload.dueDate || todayYmd_()),
    money_(q[7]), String(q[8] || 'nominal'), Number(q[9]) || 0, money_(q[10]),
    total, paymentStatus, paid, due, 'Terbit', '', '', '',
    taxLabel, taxRate, taxAmount
  ]);

  var lines = qtnLineRows
    .filter(function(r) { return String(r[0] || '') === qtnNo; })
    .map(function(r, idx) {
      return [no, cellStr_(r[1]), cellStr_(r[2]), Number(r[3]) || 1, money_(r[4]), String(r[5] || 'nominal'), Number(r[6]) || 0, money_(r[7]), idx + 1];
    });
  if (lines.length > 0) {
    var invLineSheet = getSheetSafe_(ss, 'Invoice Lines');
    invLineSheet.getRange(invLineSheet.getLastRow() + 1, 1, lines.length, 9).setValues(lines);
  }
  getSheetSafe_(ss, 'Document Archive').appendRow([nowDateTime_(), 'INVOICE', no, cellStr_(q[1]), 'SHEETS-SNAPSHOT', '', actor.userId]);
  return { ok: true, no: no, total: total, paid: paid, due: due, status: paymentStatus };
}

function updateInvoicePayment_(ss, actor, no, paid, dueDate) {
  if (!canVerifyInvoicePayment_(actor)) {
    throw new Error('Akses ditolak: Hanya Bendahara atau Management 3 yang dapat memverifikasi pembayaran.');
  }
  var sheet = getSheetSafe_(ss, 'Invoice Register');
  var rows = getRows_(ss, 'Invoice Register');
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i][0] || '') === no) {
      var total = money_(rows[i][11]);
      var newPaid = money_(paid);
      if (newPaid < 0 || newPaid > total) throw new Error('Nominal pembayaran tidak valid.');
      var due = total - newPaid;
      var status = due === 0 ? 'Lunas' : newPaid > 0 ? 'Dibayar Sebagian' : 'Belum Dibayar';
      sheet.getRange(i + 2, 13, 1, 3).setValues([[status, newPaid, due]]);
      if (typeof dueDate === 'string' && dueDate.trim()) {
        sheet.getRange(i + 2, 7).setValue(dueDate.trim());
      }
      appendAudit_(ss, actor, 'UPDATE_INVOICE_PAYMENT', no, 'Dibayar Rp ' + newPaid + ' · ' + status);
      return { ok: true, due: due, status: status };
    }
  }
  throw new Error('Invoice tidak ditemukan.');
}

function recordTransaction_(ss, actor, payload) {
  if (!canMutateFinanceLedger_(actor)) throw new Error('Akses ditolak untuk mencatat transaksi keuangan.');
  var amt = money_(payload.amount);
  var desc = String(payload.description || '').trim();
  if (!desc || amt <= 0) throw new Error('Lengkapi keterangan dan nominal.');
  var id = 'TRX-' + Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyyMMdd-HHmmss');
  getSheetSafe_(ss, 'Transaksi Keuangan').appendRow([
    id, String(payload.date || todayYmd_()), String(payload.type || 'Pemasukan'),
    String(payload.category || '').trim() || 'Umum', desc,
    String(payload.partner || '').trim(), amt,
    String(payload.method || '').trim(), String(payload.reference || '').trim(),
    String(payload.divisionId || '').trim(), String(payload.proofUrl || '').trim(), actor.userId
  ]);
  appendAudit_(ss, actor, 'CREATE_TRANSACTION', id, String(payload.type || 'Pemasukan') + ' Rp ' + amt);
  return { ok: true, id: id };
}

function submitDivisionExpenseProof_(ss, actor, payload) {
  if (actor.role !== 'Ketua Divisi' && !isFullMgmt_(actor)) {
    throw new Error('Akses ditolak untuk mengunggah bukti pengeluaran divisi.');
  }
  var divId = String(actor.divisionId || '').trim();
  if (actor.role === 'Ketua Divisi' && !divId) throw new Error('Akun Ketua Divisi belum terhubung ke divisi RMC.');
  var amt = money_(payload.amount);
  var desc = String(payload.description || '').trim();
  var proof = String(payload.proofUrl || '').trim();
  if (!desc || amt <= 0 || !proof) throw new Error('Lengkapi keterangan, nominal, dan link/referensi bukti pengeluaran.');
  var id = 'BKT-' + Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyyMMdd-HHmmss');
  getSheetSafe_(ss, 'Transaksi Keuangan').appendRow([
    id, String(payload.date || todayYmd_()), 'Pengeluaran',
    String(payload.category || '').trim() || 'Pengeluaran Divisi', desc,
    divId || 'RMC', amt, 'Bukti Divisi', String(payload.reference || '').trim(),
    divId, proof, actor.userId
  ]);
  appendAudit_(ss, actor, 'UPLOAD_EXPENSE_PROOF', id, divId + ' · Rp ' + amt + ' · ' + desc);
  return { ok: true, id: id };
}

function updateTransaction_(ss, actor, id, payload) {
  if (!canMutateFinanceLedger_(actor)) throw new Error('Akses ditolak.');
  var amt = money_(payload.amount);
  var desc = String(payload.description || '').trim();
  if (!desc || amt <= 0) throw new Error('Lengkapi keterangan dan nominal.');
  var sheet = getSheetSafe_(ss, 'Transaksi Keuangan');
  var rows = getRows_(ss, 'Transaksi Keuangan');
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i][0] || '').trim() === id) {
      sheet.getRange(i + 2, 1, 1, 12).setValues([[
        id, String(payload.date || todayYmd_()), String(payload.type || 'Pemasukan'),
        String(payload.category || '').trim() || 'Umum', desc,
        String(payload.partner || '').trim(), amt,
        String(payload.method || '').trim(), String(payload.reference || '').trim(),
        payload.divisionId !== undefined ? String(payload.divisionId).trim() : String(rows[i][9] || ''),
        payload.proofUrl !== undefined ? String(payload.proofUrl).trim() : String(rows[i][10] || ''),
        String(rows[i][11] || '') || actor.userId
      ]]);
      appendAudit_(ss, actor, 'UPDATE_TRANSACTION', id, String(payload.type || '') + ' Rp ' + amt);
      return;
    }
  }
  throw new Error('Transaksi ' + id + ' tidak ditemukan.');
}

function deleteTransaction_(ss, actor, id) {
  if (!canMutateFinanceLedger_(actor)) throw new Error('Akses ditolak.');
  var sheet = getSheetSafe_(ss, 'Transaksi Keuangan');
  var rows = getRows_(ss, 'Transaksi Keuangan');
  var deleted = 0;
  for (var i = rows.length - 1; i >= 0; i--) {
    if (String(rows[i][0] || '').trim() === id) {
      sheet.deleteRow(i + 2);
      deleted++;
    }
  }
  if (!deleted) throw new Error('Transaksi ' + id + ' tidak ditemukan.');
  appendAudit_(ss, actor, 'DELETE_TRANSACTION', id, 'Transaksi dihapus');
}

function deleteByColMatch_(ss, sheetName, colIdx, matchVal, extraColIdx, extraMatchVal) {
  var sheet = getSheetSafe_(ss, sheetName);
  var rows = getRows_(ss, sheetName);
  var count = 0;
  for (var i = rows.length - 1; i >= 0; i--) {
    var ok = String(rows[i][colIdx] || '').trim() === matchVal;
    if (ok && extraColIdx !== undefined) {
      ok = String(rows[i][extraColIdx] || '').trim().toUpperCase() === extraMatchVal;
    }
    if (ok) {
      sheet.deleteRow(i + 2);
      count++;
    }
  }
  return count;
}

function deleteQuotation_(ss, actor, qtnNo) {
  if (!canManageQuotations_(actor)) throw new Error('Akses ditolak.');
  var invRows = getRows_(ss, 'Invoice Register');
  for (var i = 0; i < invRows.length; i++) {
    if (String(invRows[i][1] || '').trim() === qtnNo) {
      throw new Error('Quotation ' + qtnNo + ' sudah terhubung ke Invoice ' + String(invRows[i][0] || '') + '. Hapus Invoice terlebih dahulu.');
    }
  }
  var removed = deleteByColMatch_(ss, 'Quotation Register', 0, qtnNo);
  if (!removed) throw new Error('Quotation ' + qtnNo + ' tidak ditemukan.');
  deleteByColMatch_(ss, 'Quotation Lines', 0, qtnNo);
  deleteByColMatch_(ss, 'Document Archive', 2, qtnNo, 1, 'QUOTATION');
}

function deleteInvoice_(ss, actor, invNo) {
  if (!canDeleteInvoice_(actor)) throw new Error('Akses ditolak.');
  var removed = deleteByColMatch_(ss, 'Invoice Register', 0, invNo);
  if (!removed) throw new Error('Invoice ' + invNo + ' tidak ditemukan.');
  deleteByColMatch_(ss, 'Invoice Lines', 0, invNo);
  deleteByColMatch_(ss, 'Document Archive', 2, invNo, 1, 'INVOICE');
}

function resolveScopeDiv_(actor, reqDivId) {
  if (actor.role === 'Ketua Divisi') {
    var d = String(actor.divisionId || '').trim();
    if (!d) throw new Error('Akun Ketua Divisi belum dihubungkan ke divisi RMC.');
    if (reqDivId && String(reqDivId).trim() !== d) throw new Error('Akses ditolak: Data milik divisi lain.');
    return d;
  }
  var clean = String(reqDivId || '').trim();
  if (!clean) throw new Error('Pilih divisi RMC terlebih dahulu.');
  return clean;
}

function saveDivision_(ss, actor, payload) {
  if (!canManageDivisions_(actor)) throw new Error('Akses ditolak. Hanya Management 3 atau Wakil Ketua yang dapat mengubah data divisi.');
  var id = String(payload.id || '').trim().toUpperCase();
  var name = String(payload.name || '').trim();
  if (!id || !name) throw new Error('ID dan nama divisi wajib diisi.');
  var sheet = ss.getSheetByName('Divisions');
  var rows = getRows_(ss, 'Divisions');
  var vals = [id, name, String(payload.code || id).trim().toUpperCase(), String(payload.description || '').trim(), String(payload.status || 'Aktif') === 'Nonaktif' ? 'Nonaktif' : 'Aktif', String(payload.headUserId || '').trim()];
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i][0] || '').trim().toUpperCase() === id) {
      sheet.getRange(i + 2, 1, 1, 6).setValues([vals]);
      appendAudit_(ss, actor, 'UPDATE_DIVISION', id, name);
      return;
    }
  }
  sheet.appendRow(vals);
  appendAudit_(ss, actor, 'CREATE_DIVISION', id, name);
}

function savePengurus_(ss, actor, payload) {
  if (!canManageDivisionMembers_(actor)) throw new Error('Akses ditolak.');
  var name = String(payload.name || '').trim();
  if (!name) throw new Error('Nama pengurus wajib diisi.');
  var sheet = ss.getSheetByName('Pengurus');
  var rows = getRows_(ss, 'Pengurus');
  var existingId = String(payload.id || '').trim();
  var idx = -1;
  for (var i = 0; i < rows.length; i++) {
    if (existingId && String(rows[i][0] || '').trim() === existingId) { idx = i; break; }
  }
  if (idx >= 0 && actor.role === 'Ketua Divisi' && String(rows[idx][3] || '').trim() !== actor.divisionId) {
    throw new Error('Akses ditolak: Anggota divisi lain.');
  }
  var placements = [];
  if (actor.role === 'Ketua Divisi') {
    var scopedDiv = resolveScopeDiv_(actor, payload.divisionId);
    var matchPos = '';
    if (Array.isArray(payload.placements)) {
      for (var mi = 0; mi < payload.placements.length; mi++) {
        if (String(payload.placements[mi].divisionId || '').trim().toUpperCase() === scopedDiv.toUpperCase()) {
          matchPos = String(payload.placements[mi].position || '').trim();
          break;
        }
      }
    }
    var cleanPos = matchPos || String(payload.position || '').trim();
    if (!cleanPos) throw new Error('Jabatan anggota wajib diisi.');
    if (idx >= 0) {
      var existingPls = parsePlacements_(rows[idx][9], rows[idx][3], rows[idx][2], rows[idx][8]);
      var found = false;
      for (var epi = 0; epi < existingPls.length; epi++) {
        if (existingPls[epi].divisionId === scopedDiv) {
          existingPls[epi].position = cleanPos;
          found = true;
        }
      }
      if (!found) existingPls.unshift({ divisionId: scopedDiv, position: cleanPos });
      placements = existingPls;
    } else {
      placements = [{ divisionId: scopedDiv, position: cleanPos }];
    }
  } else {
    if (Array.isArray(payload.placements) && payload.placements.length > 0) {
      for (var rpi = 0; rpi < payload.placements.length; rpi++) {
        if (!String(payload.placements[rpi].position || '').trim()) {
          throw new Error('Jabatan wajib diisi untuk setiap divisi yang dipilih.');
        }
      }
      placements = parsePlacements_(payload.placements);
    } else {
      var fbDiv = String(payload.divisionId || '').trim() || 'UMUM';
      var fbPos = String(payload.position || '').trim();
      if (!fbPos) throw new Error('Nama dan jabatan wajib diisi.');
      placements = parsePlacements_(null, fbDiv, fbPos, payload.extraDivisionIds);
    }
    if (placements.length === 0) throw new Error('Pilih minimal satu divisi penempatan dan isi jabatannya.');
  }
  var divId = placements[0].divisionId;
  var position = placements[0].position;
  var extraDivs = [];
  for (var xdi = 1; xdi < placements.length; xdi++) {
    if (placements[xdi].divisionId !== divId && extraDivs.indexOf(placements[xdi].divisionId) < 0) {
      extraDivs.push(placements[xdi].divisionId);
    }
  }
  var serPlacements = serializePlacements_(placements);
  var maxNum = rows.reduce(function(m, r) {
    var match = String(r[0] || '').match(/PGR-(\\d+)/i);
    var num = match ? Number(match[1]) : 0;
    return isFinite(num) && num > m ? num : m;
  }, rows.length);
  var id = existingId || ('PGR-' + ('000' + (maxNum + 1)).slice(-3));
  var status = String(payload.status || 'Aktif') === 'Nonaktif' ? 'Nonaktif' : 'Aktif';
  var vals = [id, name, position, divId, String(payload.contact || '').trim(), String(payload.period || '2026').trim(), status, String(payload.notes || '').trim(), extraDivs.join(','), serPlacements];
  if (idx >= 0) sheet.getRange(idx + 2, 1, 1, 10).setValues([vals]);
  else sheet.appendRow(vals);
  appendAudit_(ss, actor, idx >= 0 ? 'UPDATE_PENGURUS' : 'CREATE_PENGURUS', id, name + ' · ' + placements.map(function(pl) { return pl.divisionId + ' (' + pl.position + ')'; }).join(', '));
  return { ok: true, id: id, name: name, position: position, divisionId: divId, extraDivisionIds: extraDivs.length > 0 ? extraDivs : undefined, placements: placements, contact: vals[4], period: vals[5], status: status, notes: vals[7] };
}

function deletePengurus_(ss, actor, id) {
  if (!canManageDivisionMembers_(actor)) throw new Error('Akses ditolak.');
  var rows = getRows_(ss, 'Pengurus');
  var sheet = ss.getSheetByName('Pengurus');
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i][0] || '').trim() === id) {
      if (actor.role === 'Ketua Divisi' && String(rows[i][3] || '').trim() !== actor.divisionId) throw new Error('Akses ditolak.');
      sheet.deleteRow(i + 2);
      appendAudit_(ss, actor, 'DELETE_PENGURUS', id, String(rows[i][1] || ''));
      return;
    }
  }
  throw new Error('Data pengurus tidak ditemukan.');
}

function saveProgram_(ss, actor, payload) {
  var canManage = canManagePrograms_(actor);
  var canApproveOnly = !canManage && canApprovePrograms_(actor);
  if (!canManage && !canApproveOnly) throw new Error('Akses ditolak.');
  var sheet = ss.getSheetByName('Program Kegiatan');
  var rows = getRows_(ss, 'Program Kegiatan');
  var existingId = String(payload.id || '').trim();
  var idx = -1;
  for (var i = 0; i < rows.length; i++) {
    if (existingId && String(rows[i][0] || '').trim() === existingId) { idx = i; break; }
  }
  var validStatuses = ['Direncanakan', 'Berjalan', 'Selesai', 'Ditunda'];
  if (canApproveOnly) {
    if (!existingId || idx < 0) throw new Error('Akses ditolak: Ketua hanya dapat menyetujui program yang sudah ada.');
    var exRow = rows[idx];
    var reqSt = String(payload.status || '').trim();
    var nextSt = validStatuses.indexOf(reqSt) >= 0 ? reqSt : cellStr_(exRow[6] || 'Direncanakan');
    var exDesc = cellStr_(exRow[9]).trim();
    var subNote = String(payload.description || '').trim();
    var nextDesc = (subNote && subNote !== exDesc)
      ? (exDesc ? (exDesc + '\\n[Persetujuan Ketua - ' + actor.name + ' (' + nowDateTime_() + ')]: ' + subNote) : ('[Persetujuan Ketua - ' + actor.name + ' (' + nowDateTime_() + ')]: ' + subNote))
      : exDesc;
    var pVals = [
      cellStr_(exRow[0]).trim() || existingId, cellStr_(exRow[1]).trim(), cellStr_(exRow[2]).trim(),
      cellStr_(exRow[3]).trim(), cellStr_(exRow[4]), cellStr_(exRow[5]),
      nextSt, money_(exRow[7]), Math.max(0, Math.min(100, Number(exRow[8]) || 0)), nextDesc
    ];
    sheet.getRange(idx + 2, 1, 1, 10).setValues([pVals]);
    appendAudit_(ss, actor, 'APPROVE_PROGRAM', existingId, pVals[2] + ' -> ' + nextSt);
    return { ok: true, id: pVals[0], divisionId: pVals[1], name: pVals[2], pic: pVals[3], startDate: pVals[4], endDate: pVals[5], status: nextSt, budget: pVals[7], progress: pVals[8], description: nextDesc };
  }
  var divId = resolveScopeDiv_(actor, payload.divisionId);
  var name = String(payload.name || '').trim();
  if (!name) throw new Error('Nama program wajib diisi.');
  if (idx >= 0 && actor.role === 'Ketua Divisi' && String(rows[idx][1] || '').trim() !== actor.divisionId) {
    throw new Error('Akses ditolak: Program divisi lain.');
  }
  var maxNum = rows.reduce(function(m, r) {
    var match = String(r[0] || '').match(/PRG-(\\d+)/i);
    var num = match ? Number(match[1]) : 0;
    return isFinite(num) && num > m ? num : m;
  }, rows.length);
  var id = existingId || ('PRG-' + ('000' + (maxNum + 1)).slice(-3));
  var budget = Math.max(0, money_(payload.budget));
  var progress = Math.max(0, Math.min(100, Math.round(Number(payload.progress) || 0)));
  var status = validStatuses.indexOf(String(payload.status || '')) >= 0 ? String(payload.status) : 'Direncanakan';
  var vals = [id, divId, name, String(payload.pic || '').trim() || actor.name, String(payload.startDate || todayYmd_()), String(payload.endDate || todayYmd_()), status, budget, progress, String(payload.description || '').trim()];
  if (idx >= 0) sheet.getRange(idx + 2, 1, 1, 10).setValues([vals]);
  else sheet.appendRow(vals);
  appendAudit_(ss, actor, idx >= 0 ? 'UPDATE_PROGRAM' : 'CREATE_PROGRAM', id, name + ' (' + divId + ')');
  return { ok: true, id: id, divisionId: divId, name: name, pic: vals[3], startDate: vals[4], endDate: vals[5], status: status, budget: budget, progress: progress, description: vals[9] };
}

function deleteProgram_(ss, actor, id) {
  if (!canManagePrograms_(actor)) throw new Error('Akses ditolak.');
  var rows = getRows_(ss, 'Program Kegiatan');
  var sheet = ss.getSheetByName('Program Kegiatan');
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i][0] || '').trim() === id) {
      if (actor.role === 'Ketua Divisi' && String(rows[i][1] || '').trim() !== actor.divisionId) throw new Error('Akses ditolak.');
      sheet.deleteRow(i + 2);
      appendAudit_(ss, actor, 'DELETE_PROGRAM', id, String(rows[i][2] || ''));
      return;
    }
  }
  throw new Error('Program tidak ditemukan.');
}

function saveDivisionBudget_(ss, actor, payload) {
  if (!canEditDivisionBudget_(actor)) throw new Error('Akses ditolak.');
  var divId = String(payload.divisionId || '').trim();
  var period = String(payload.period || todayYmd_().slice(0, 4)).trim();
  if (!divId) throw new Error('Pilih divisi RMC.');
  var sheet = ss.getSheetByName('Anggaran Divisi');
  var rows = getRows_(ss, 'Anggaran Divisi');
  var idx = -1;
  for (var i = 0; i < rows.length; i++) {
    if ((payload.id && String(rows[i][0] || '').trim() === payload.id) || (String(rows[i][1] || '').trim() === divId && String(rows[i][2] || '').trim() === period)) {
      idx = i; break;
    }
  }
  var maxNum = rows.reduce(function(m, r) {
    var match = String(r[0] || '').match(/ANG-(\\d+)/i);
    var num = match ? Number(match[1]) : 0;
    return isFinite(num) && num > m ? num : m;
  }, rows.length);
  var id = idx >= 0 ? String(rows[idx][0] || '') : (String(payload.id || '').trim() || ('ANG-' + ('000' + (maxNum + 1)).slice(-3)));
  var allocated = Math.max(0, money_(payload.allocated));
  var spent = payload.spent !== undefined ? Math.max(0, money_(payload.spent)) : (idx >= 0 ? money_(rows[idx][4]) : 0);
  var vals = [id, divId, period, allocated, spent, String(payload.notes || '').trim()];
  if (idx >= 0) sheet.getRange(idx + 2, 1, 1, 6).setValues([vals]);
  else sheet.appendRow(vals);
  appendAudit_(ss, actor, idx >= 0 ? 'UPDATE_BUDGET' : 'CREATE_BUDGET', divId + ' (' + period + ')', 'Pagu Rp ' + allocated);
  return { ok: true, id: id, divisionId: divId, period: period, allocated: allocated, spent: spent, notes: vals[5] };
}

function submitFundRequest_(ss, actor, payload) {
  if (!canSubmitFundRequest_(actor)) throw new Error('Akses ditolak.');
  var divId = resolveScopeDiv_(actor, payload.divisionId);
  var title = String(payload.title || '').trim();
  var amt = money_(payload.amount);
  if (!title || amt <= 0) throw new Error('Isi judul pengajuan dan nominal dana yang valid.');
  var rows = getRows_(ss, 'Pengajuan Dana');
  var maxNum = rows.reduce(function(m, r) {
    var match = String(r[0] || '').match(/REQ-(\\d+)/i);
    var num = match ? Number(match[1]) : 0;
    return isFinite(num) && num > m ? num : m;
  }, rows.length);
  var id = 'REQ-' + ('000' + (maxNum + 1)).slice(-3);
  var reqDate = todayYmd_();
  ss.getSheetByName('Pengajuan Dana').appendRow([id, divId, String(payload.programId || '').trim(), title, amt, reqDate, actor.userId, 'Menunggu', '', '', String(payload.notes || '').trim(), '']);
  appendAudit_(ss, actor, 'SUBMIT_FUND_REQUEST', id, title + ' (' + divId + ') · Rp ' + amt);
  return { ok: true, id: id, divisionId: divId, programId: String(payload.programId || '').trim(), title: title, amount: amt, requestDate: reqDate, requestedBy: actor.userId, status: 'Menunggu', processedBy: '', processedAt: '', notes: String(payload.notes || '').trim(), disbursementProof: '' };
}

function processFundRequest_(ss, actor, id, status, notes, disbursementProof) {
  var canApprove = canApproveFundRequest_(actor);
  var canDisburse = canDisburseFundRequest_(actor);
  var canReviewOnly = !canApprove && canReviewFundRequest_(actor);
  if (!canApprove && !canReviewOnly) {
    throw new Error('Akses ditolak: Anda tidak memiliki izin untuk memproses atau mereview pengajuan dana.');
  }
  if (canReviewOnly && status !== 'Menunggu') {
    throw new Error('Akses ditolak: Wakil Ketua hanya berwenang memberikan catatan review pada pengajuan Menunggu.');
  }
  if (status === 'Dicairkan' && !canDisburse) {
    throw new Error('Akses ditolak: Pencairan dana hanya dilakukan oleh Bendahara atau Management 3.');
  }
  var sheet = ss.getSheetByName('Pengajuan Dana');
  var rows = getRows_(ss, 'Pengajuan Dana');
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i][0] || '').trim() === id) {
      var prevStatus = String(rows[i][7] || 'Menunggu');
      if (canReviewOnly) {
        if (prevStatus !== 'Menunggu') throw new Error('Review Wakil Ketua hanya untuk pengajuan berstatus Menunggu.');
        var reviewNote = String(notes || '').trim();
        if (!reviewNote) throw new Error('Isi catatan review terlebih dahulu.');
        var exNotes = String(rows[i][10] || '').trim();
        var stamped = '[Review Wakil Ketua - ' + actor.name + ' (' + nowDateTime_() + ')]: ' + reviewNote;
        var merged = exNotes ? (exNotes + '\\n' + stamped) : stamped;
        sheet.getRange(i + 2, 11).setValue(merged);
        appendAudit_(ss, actor, 'FUND_REQUEST_REVIEWED', id, String(rows[i][3] || '') + ' · Review');
        return;
      }
      var requestedBy = String(rows[i][6] || '').trim();
      if (requestedBy.toLowerCase() === actor.userId.toLowerCase() && !isFullMgmt_(actor)) {
        throw new Error('Akses ditolak: Anda tidak dapat menyetujui pengajuan dana sendiri.');
      }
      var nowStr = nowDateTime_();
      var nextNotes = (typeof notes === 'string' && notes.trim()) ? notes.trim() : String(rows[i][10] || '');
      var nextProof = typeof disbursementProof === 'string' ? disbursementProof.trim() : String(rows[i][11] || '');
      sheet.getRange(i + 2, 8, 1, 5).setValues([[status, actor.userId, nowStr, nextNotes, nextProof]]);
      if (status === 'Dicairkan' && prevStatus !== 'Dicairkan') {
        var divId = String(rows[i][1] || '').trim();
        var title = String(rows[i][3] || '').trim();
        var amt = money_(rows[i][4]);
        ss.getSheetByName('Transaksi Keuangan').appendRow([
          'TRX-REQ-' + id, todayYmd_(), 'Pengeluaran', 'Pencairan Dana Divisi', title + ' (' + id + ')',
          divId, amt, 'Transfer Bank', id, divId, nextProof, actor.userId
        ]);
        var bSheet = ss.getSheetByName('Anggaran Divisi');
        var bRows = getRows_(ss, 'Anggaran Divisi');
        var yr = todayYmd_().slice(0, 4);
        for (var bi = 0; bi < bRows.length; bi++) {
          if (String(bRows[bi][1] || '').trim() === divId && String(bRows[bi][2] || '').trim() === yr) {
            bSheet.getRange(bi + 2, 5).setValue(money_(bRows[bi][4]) + amt);
            break;
          }
        }
      }
      appendAudit_(ss, actor, 'FUND_REQUEST_' + status.toUpperCase(), id, String(rows[i][3] || '') + ' -> ' + status);
      return;
    }
  }
  throw new Error('Pengajuan tidak ditemukan.');
}

function saveLetter_(ss, actor, payload) {
  var canManageAll = canManageLetters_(actor);
  var canManageSdmOnly = !canManageAll && canManageSdmArchive_(actor);
  if (!canManageAll && !canManageSdmOnly) throw new Error('Akses ditolak.');
  var reqDiv = String(payload.divisionId || '').trim();
  if (canManageSdmOnly && reqDiv && reqDiv.toUpperCase() !== 'SDM') {
    throw new Error('Akses ditolak: HRD hanya dapat mengelola Arsip Dokumen SDM.');
  }
  var subject = String(payload.subject || '').trim();
  var recipient = String(payload.recipient || '').trim();
  if (!subject || !recipient) throw new Error('Perihal dan tujuan/pihak terkait wajib diisi.');
  var sheet = ss.getSheetByName('Surat Menyurat');
  var rows = getRows_(ss, 'Surat Menyurat');
  var date = String(payload.date || todayYmd_());
  var year = date.slice(0, 4);
  var origNo = String(payload.originalNo || '').trim();
  var idx = -1;
  for (var i = 0; i < rows.length; i++) {
    if (origNo && String(rows[i][0] || '').trim() === origNo) { idx = i; break; }
  }
  if (canManageSdmOnly && idx >= 0 && String(rows[idx][8] || '').trim().toUpperCase() !== 'SDM') {
    throw new Error('Akses ditolak: HRD hanya dapat mengubah dokumen milik Arsip SDM.');
  }
  var maxNum = rows.reduce(function(m, r) {
    var match = String(r[0] || '').match(/\\/(\\d+)\\/\\d{4}$/);
    var num = match ? Number(match[1]) : 0;
    return isFinite(num) && num > m ? num : m;
  }, rows.length);
  var finalDiv = canManageSdmOnly ? 'SDM' : reqDiv;
  var kind = String(payload.kind || 'Surat Keluar');
  var templateId = String(payload.templateId || '').trim();
  var category = canManageSdmOnly
    ? 'Internal'
    : ((payload.category === 'Internal' || payload.category === 'Eksternal')
        ? payload.category
        : (templateId && /^INT-/i.test(templateId) ? 'Internal' : (kind === 'SK / Surat Tugas' ? 'Internal' : 'Eksternal')));
  var noPrefix = finalDiv.toUpperCase() === 'SDM' ? 'SDM/RMC' : (category === 'Internal' ? 'SRT/RMC-INT' : 'SRT/RMC-EKS');
  var no = String(payload.no || '').trim() || origNo || (noPrefix + '/' + ('000' + (maxNum + 1)).slice(-3) + '/' + year);
  var documentPayload = String(payload.documentPayload || '').trim();
  var vals = [no, kind, subject, recipient, date, String(payload.fileUrl || '').trim(), String(payload.status || 'Draft'), actor.userId, finalDiv, category, templateId, documentPayload];
  if (idx >= 0) sheet.getRange(idx + 2, 1, 1, 12).setValues([vals]);
  else sheet.appendRow(vals);
  appendAudit_(ss, actor, idx >= 0 ? 'UPDATE_LETTER' : 'CREATE_LETTER', no, (finalDiv === 'SDM' ? 'SDM' : category) + ' · ' + subject);
  return {
    ok: true, no: no, kind: vals[1], category: category,
    templateId: templateId || undefined, documentPayload: documentPayload || undefined,
    subject: subject, recipient: recipient, date: date, fileUrl: vals[5], status: vals[6],
    createdBy: actor.userId, divisionId: vals[8]
  };
}

function deleteLetter_(ss, actor, no) {
  var canManageAll = canManageLetters_(actor);
  var canManageSdmOnly = !canManageAll && canManageSdmArchive_(actor);
  if (!canManageAll && !canManageSdmOnly) throw new Error('Akses ditolak.');
  var rows = getRows_(ss, 'Surat Menyurat');
  var sheet = ss.getSheetByName('Surat Menyurat');
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i][0] || '').trim() === no) {
      if (canManageSdmOnly && String(rows[i][8] || '').trim().toUpperCase() !== 'SDM') {
        throw new Error('Akses ditolak: HRD hanya dapat menghapus dokumen milik Arsip SDM.');
      }
      sheet.deleteRow(i + 2);
      appendAudit_(ss, actor, 'DELETE_LETTER', no, String(rows[i][2] || 'Surat dihapus'));
      return;
    }
  }
  throw new Error('Surat/dokumen tidak ditemukan.');
}

function saveAgenda_(ss, actor, payload) {
  if (!canManageAgendas_(actor)) throw new Error('Akses ditolak. Hanya Management 3, HRD, atau Sekretaris yang dapat mengelola agenda.');
  var title = String(payload.title || '').trim();
  if (!title) throw new Error('Judul agenda / kajian wajib diisi.');
  var kind = payload.kind === 'Jadwal Kajian' ? 'Jadwal Kajian' : (payload.kind === 'Agenda Kegiatan' ? 'Agenda Kegiatan' : 'Rapat');
  var prefix = kind === 'Jadwal Kajian' ? 'KJN' : (kind === 'Agenda Kegiatan' ? 'KGT' : 'AGD');
  var sheet = ss.getSheetByName('Agenda Rapat');
  var rows = getRows_(ss, 'Agenda Rapat');
  var existingId = String(payload.id || '').trim();
  var idx = -1;
  for (var i = 0; i < rows.length; i++) {
    if (existingId && String(rows[i][0] || '').trim() === existingId) { idx = i; break; }
  }
  var prefixRe = new RegExp('^' + prefix + '-(\\\\d+)$', 'i');
  var matchCount = 0;
  var maxNum = rows.reduce(function(m, r) {
    var match = String(r[0] || '').trim().match(prefixRe);
    if (match) matchCount++;
    var num = match ? Number(match[1]) : 0;
    return isFinite(num) && num > m ? num : m;
  }, 0);
  if (matchCount > maxNum) maxNum = matchCount;
  var id = existingId || (prefix + '-' + ('000' + (maxNum + 1)).slice(-3));
  var speaker = String(payload.speaker || '').trim();
  var topic = String(payload.topic || '').trim();
  var vals = [
    id, title, String(payload.date || todayYmd_()), String(payload.timePlace || '').trim(),
    String(payload.participants || '').trim(), String(payload.status || 'Terjadwal'),
    String(payload.minutes || '').trim(), actor.userId, kind, speaker, topic
  ];
  if (idx >= 0) sheet.getRange(idx + 2, 1, 1, 11).setValues([vals]);
  else sheet.appendRow(vals);
  appendAudit_(ss, actor, idx >= 0 ? 'UPDATE_AGENDA' : 'CREATE_AGENDA', id, '[' + kind + '] ' + title);
  return {
    ok: true, id: id, kind: kind, title: title, date: vals[2], timePlace: vals[3],
    participants: vals[4], speaker: speaker || undefined, topic: topic || undefined,
    status: vals[5], minutes: vals[6], createdBy: actor.userId
  };
}

function deleteAgenda_(ss, actor, id) {
  if (!canManageAgendas_(actor)) throw new Error('Akses ditolak.');
  if (!deleteByColMatch_(ss, 'Agenda Rapat', 0, id)) throw new Error('Agenda tidak ditemukan.');
  appendAudit_(ss, actor, 'DELETE_AGENDA', id, 'Agenda dihapus');
}

function resolveTaskDiv_(actor, reqDivId) {
  if (canManageAllDivisionTasks_(actor)) {
    var clean = String(reqDivId || '').trim();
    if (!clean) throw new Error('Pilih divisi RMC terlebih dahulu.');
    return clean;
  }
  var viewable = getViewableDivs_(actor);
  if (viewable.length === 0) throw new Error('Akun belum dihubungkan ke divisi RMC.');
  var req = String(reqDivId || '').trim();
  if (req) {
    if (viewable.indexOf(req) < 0) throw new Error('Akses ditolak: Tugas milik divisi lain.');
    return req;
  }
  return (actor.role === 'Ketua Divisi' && actor.divisionId) ? actor.divisionId : viewable[0];
}

function saveDivisionTask_(ss, actor, payload) {
  if (!canManageTasks_(actor)) throw new Error('Akses ditolak.');
  var divId = resolveTaskDiv_(actor, payload.divisionId);
  var title = String(payload.title || '').trim();
  if (!title) throw new Error('Judul tugas wajib diisi.');
  var sheet = ss.getSheetByName('Division Tasks');
  var rows = getRows_(ss, 'Division Tasks');
  var existingId = String(payload.id || '').trim();
  var idx = -1;
  for (var i = 0; i < rows.length; i++) {
    if (existingId && String(rows[i][0] || '').trim() === existingId) { idx = i; break; }
  }
  if (idx >= 0 && !canManageAllDivisionTasks_(actor)) {
    var viewable = getViewableDivs_(actor);
    if (viewable.indexOf(String(rows[idx][1] || '').trim()) < 0) {
      throw new Error('Akses ditolak: Tugas divisi lain.');
    }
  }
  var maxNum = rows.reduce(function(m, r) {
    var match = String(r[0] || '').match(/TSK-(\\d+)/i);
    var num = match ? Number(match[1]) : 0;
    return isFinite(num) && num > m ? num : m;
  }, rows.length);
  var id = existingId || ('TSK-' + ('000' + (maxNum + 1)).slice(-3));
  var vals = [id, divId, String(payload.programId || '').trim(), title, String(payload.assignee || '').trim() || '-', String(payload.deadline || todayYmd_()), String(payload.priority || 'Sedang'), String(payload.status || 'Todo'), String(payload.notes || '').trim()];
  if (idx >= 0) sheet.getRange(idx + 2, 1, 1, 9).setValues([vals]);
  else sheet.appendRow(vals);
  appendAudit_(ss, actor, idx >= 0 ? 'UPDATE_TASK' : 'CREATE_TASK', id, title);
  return { ok: true, id: id, divisionId: divId, programId: vals[2], title: title, assignee: vals[4], deadline: vals[5], priority: vals[6], status: vals[7], notes: vals[8] };
}

function deleteDivisionTask_(ss, actor, id) {
  if (!canManageAllDivisionTasks_(actor) && actor.role !== 'Ketua Divisi') throw new Error('Akses ditolak.');
  var rows = getRows_(ss, 'Division Tasks');
  var sheet = ss.getSheetByName('Division Tasks');
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i][0] || '').trim() === id) {
      if (actor.role === 'Ketua Divisi' && String(rows[i][1] || '').trim() !== actor.divisionId) throw new Error('Akses ditolak.');
      sheet.deleteRow(i + 2);
      appendAudit_(ss, actor, 'DELETE_TASK', id, String(rows[i][3] || ''));
      return;
    }
  }
  throw new Error('Tugas tidak ditemukan.');
}

function saveAttendanceBatch_(ss, actor, payload) {
  if (!canFillAttendance_(actor)) {
    throw new Error('Akses ditolak. Hanya Management 3, HRD, atau Ketua Divisi yang dapat mengisi atau mengubah presensi pengurus.');
  }
  var targetDivId = '';
  if (canFillAllDivisionsAttendance_(actor)) {
    var reqAllDiv = String(payload.divisionId || '').trim().toUpperCase();
    if (!reqAllDiv || !isValidPengurusDiv_(reqAllDiv)) {
      throw new Error('Pilih divisi RMC yang valid untuk mengisi presensi.');
    }
    targetDivId = reqAllDiv;
  } else {
    var actorDivId = String(actor.divisionId || '').trim();
    var reqDivId = String(payload.divisionId || '').trim() || actorDivId;
    if (!actorDivId || reqDivId !== actorDivId) {
      throw new Error('Akses ditolak. Ketua Divisi hanya dapat mengisi presensi untuk divisinya sendiri.');
    }
    targetDivId = actorDivId;
  }
  var cleanDate = String(payload.date || '').trim();
  if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(cleanDate)) {
    throw new Error('Format tanggal presensi tidak valid (gunakan YYYY-MM-DD).');
  }
  var cleanEventType = String(payload.eventType || '').trim().slice(0, 80) || 'Rapat Divisi';
  var normEventKey = cleanEventType.toLowerCase();
  var eventSlug = cleanEventType.toUpperCase().replace(/[^A-Z0-9]+/g, '').slice(0, 10) || 'ACARA';
  var entries = Array.isArray(payload.entries) ? payload.entries : [];
  if (entries.length === 0) {
    throw new Error('Daftar pengurus untuk presensi tidak boleh kosong.');
  }
  if (entries.length > 200) {
    throw new Error('Jumlah entri presensi melebihi batas maksimum.');
  }
  var validStatuses = ['Hadir', 'Alfa', 'Izin', 'Sakit', 'Libur'];
  var validPlatforms = ['Discord Only', 'Maps Only', 'Discord dan Maps'];
  var sheet = getSheetSafe_(ss, 'Presensi Pengurus');
  var existingRows = getRows_(ss, 'Presensi Pengurus');
  var existingMap = {};
  for (var i = 0; i < existingRows.length; i++) {
    var rDate = cellStr_(existingRows[i][1]).slice(0, 10);
    var rDiv = cellStr_(existingRows[i][2]).trim();
    var rPengId = cellStr_(existingRows[i][3]).trim();
    var rEventKey = cellStr_(existingRows[i][9]).trim().toLowerCase();
    if (rDate && rDiv && rPengId) {
      existingMap[rDate + '|' + rDiv + '|' + rEventKey + '|' + rPengId] = {
        idx: i,
        id: cellStr_(existingRows[i][0]).trim()
      };
    }
  }
  var nowIso = new Date().toISOString();
  var recordedBy = actor.name || actor.userId;
  var saved = [];
  var toAppend = [];
  for (var j = 0; j < entries.length; j++) {
    var item = entries[j] || {};
    var pId = String(item.pengurusId || '').trim().slice(0, 40);
    var pName = String(item.pengurusName || '').trim().slice(0, 120);
    if (!pId || !pName) continue;
    var rawSt = String(item.status || '').trim();
    var st = validStatuses.indexOf(rawSt) >= 0 ? rawSt : 'Hadir';
    var rawPlat = String(item.platform || '').trim();
    var plat = st === 'Hadir'
      ? (validPlatforms.indexOf(rawPlat) >= 0 ? rawPlat : 'Discord dan Maps')
      : '';
    var note = String(item.note !== undefined ? item.note : (item.notes || '')).trim().slice(0, 300);
    var key = cleanDate + '|' + targetDivId + '|' + normEventKey + '|' + pId;
    var ex = existingMap[key];
    var recId = (ex && ex.id) ? ex.id : ('PRS-' + cleanDate.replace(/-/g, '') + '-' + targetDivId + '-' + eventSlug + '-' + pId);
    var vals = [recId, cleanDate, targetDivId, pId, pName, st, note, recordedBy, nowIso, cleanEventType, plat];
    if (ex) {
      sheet.getRange(ex.idx + 2, 1, 1, 11).setValues([vals]);
    } else {
      toAppend.push(vals);
    }
    saved.push({
      id: recId, date: cleanDate, divisionId: targetDivId, pengurusId: pId,
      pengurusName: pName, status: st, note: note, recordedBy: recordedBy, updatedAt: nowIso,
      eventType: cleanEventType, platform: plat
    });
  }
  if (saved.length === 0) {
    throw new Error('Tidak ada data pengurus valid untuk disimpan.');
  }
  if (toAppend.length > 0) {
    var startRow = sheet.getLastRow() + 1;
    sheet.getRange(startRow, 1, toAppend.length, 11).setValues(toAppend);
  }
  var hadirCount = saved.filter(function(r) { return r.status === 'Hadir'; }).length;
  appendAudit_(ss, actor, 'SAVE_ATTENDANCE', targetDivId + ' · ' + cleanDate + ' · ' + cleanEventType, saved.length + ' pengurus dicatat (Hadir: ' + hadirCount + ')');
  return saved;
}

function listAuditLogs_(ss, actor, filterUserId) {
  if (!canViewAuditLog_(actor)) throw new Error('Akses ditolak. Hanya Management 3 dan Ketua yang dapat melihat Audit Log.');
  var all = getRows_(ss, 'Audit Log').filter(function(r) { return String(r[0] || '').trim(); }).map(function(r) {
    return {
      timestamp: cellDateTimeStr_(r[0]), userId: cellStr_(r[1]).trim(), role: cellStr_(r[2]).trim(),
      divisionId: cellStr_(r[3]).trim(), action: cellStr_(r[4]).trim(), target: cellStr_(r[5]).trim(), detail: cellStr_(r[6]).trim()
    };
  }).reverse();
  if (filterUserId && String(filterUserId).trim()) {
    var q = String(filterUserId).trim().toLowerCase();
    return all.filter(function(l) { return l.userId.toLowerCase() === q; });
  }
  return all.slice(0, 300);
}
`;
