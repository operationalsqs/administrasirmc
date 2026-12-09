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
    'ID Transaksi', 'Tanggal', 'Jenis', 'Kategori', 'Keterangan', 'Mitra', 'Nominal', 'Metode', 'No Referensi'
  ],
  'Users': ['User ID', 'Password Hash', 'Salt', 'Role', 'Status', 'Dibuat Pada', 'Nama'],
  'Document Archive': ['Tanggal', 'Jenis Dokumen', 'Nomor Dokumen', 'Nama Mitra', 'Drive File ID', 'URL PDF', 'Dibuat Oleh'],
  'Approval Log': ['Waktu', 'Jenis Dokumen', 'Nomor Dokumen', 'Aksi', 'Oleh', 'Catatan']
};

var RMC_SCRIPT_VERSION = '2026-12-09-v4';
var ROLES = ['Management', 'Ketua Divisi', 'Sekretaris', 'Bendahara'];
var ADMIN_WRITE_ROLES = ['Management', 'Sekretaris', 'Bendahara'];
var FINANCE_WRITE_ROLES = ['Management', 'Bendahara'];

function doGet(e) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    ensureSchema_(ss);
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
    ensureSchema_(ss);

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
      case 'updateTransaction':
        updateTransaction_(ss, actor, String(body.id || ''), body.payload || {});
        return jsonOut_({ ok: true });
      case 'deleteTransaction':
        deleteTransaction_(ss, actor, String(body.id || ''));
        return jsonOut_({ ok: true });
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
}

function getRows_(ss, sheetName) {
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet || sheet.getLastRow() < 2) return [];
  var lastCol = Math.max(sheet.getLastColumn(), TABLES[sheetName] ? TABLES[sheetName].length : 1);
  return sheet.getRange(2, 1, sheet.getLastRow() - 1, lastCol).getValues();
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

function normalizeRole_(raw) {
  var t = String(raw || '').trim();
  if (ROLES.indexOf(t) >= 0) return t;
  if (t === 'Admin Utama' || t === 'Admin') return 'Management';
  if (t === 'Direktur') return 'Ketua Divisi';
  if (t === 'Finance') return 'Bendahara';
  return 'Bendahara';
}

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
  var props = PropertiesService.getScriptProperties();
  var secret = props.getProperty('RMC_HMAC_SECRET');
  if (!secret) {
    secret = Utilities.getUuid() + '-' + Utilities.getUuid();
    props.setProperty('RMC_HMAC_SECRET', secret);
  }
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
  return {
    userId: String(row[0] || claims.userId).trim(),
    role: normalizeRole_(row[3]),
    name: String(row[6] || row[0] || claims.name).trim()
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
  ss.getSheetByName('Users').appendRow([userId, hash, salt, 'Management', 'Aktif', nowDateTime_(), name]);
}

function login_(ss, body) {
  var cleanId = String(body.userId || '').trim();
  var password = String(body.password || '');
  var rows = getRows_(ss, 'Users');
  var row = null;
  for (var i = 0; i < rows.length; i++) {
    if (
      String(rows[i][0] || '').trim().toLowerCase() === cleanId.toLowerCase() &&
      String(rows[i][4] || '').trim().toLowerCase() === 'aktif'
    ) {
      row = rows[i];
      break;
    }
  }
  if (!row) throw new Error('User ID atau password salah.');
  var salt = String(row[2] || '').trim();
  var expectedHash = String(row[1] || '').trim();
  if (sha256Hex_(salt + password) !== expectedHash) {
    throw new Error('User ID atau password salah.');
  }
  var user = {
    userId: String(row[0] || cleanId).trim(),
    role: normalizeRole_(row[3]),
    name: String(row[6] || row[0] || cleanId).trim()
  };
  var token = signToken_({
    userId: user.userId,
    role: user.role,
    name: user.name,
    iat: Date.now()
  });
  return { ok: true, token: token, user: user };
}

function listUsers_(ss, actor) {
  if (actor.role !== 'Management') throw new Error('Akses ditolak.');
  return getRows_(ss, 'Users').map(function(r) {
    return {
      userId: cellStr_(r[0]),
      role: normalizeRole_(r[3]),
      status: String(r[4] || 'Aktif').trim() === 'Nonaktif' ? 'Nonaktif' : 'Aktif',
      created: cellDateTimeStr_(r[5]),
      name: cellStr_(r[6])
    };
  });
}

function createUser_(ss, actor, payload) {
  if (actor.role !== 'Management') throw new Error('Akses ditolak. Hanya Management yang dapat membuat akun.');
  var id = String(payload.userId || '').trim();
  var password = String(payload.password || '');
  var role = String(payload.role || 'Sekretaris');
  var name = String(payload.name || '').trim() || id;
  if (!/^[a-zA-Z0-9._-]{4,30}$/.test(id)) throw new Error('User ID 4-30 karakter, gunakan huruf/angka/titik/strip.');
  if (password.length < 10) throw new Error('Password minimal 10 karakter.');
  if (ROLES.indexOf(role) < 0) throw new Error('Role tidak valid.');
  var rows = getRows_(ss, 'Users');
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i][0] || '').trim().toLowerCase() === id.toLowerCase()) {
      throw new Error('User ID sudah digunakan.');
    }
  }
  var salt = Utilities.getUuid();
  var hash = sha256Hex_(salt + password);
  ss.getSheetByName('Users').appendRow([id, hash, salt, role, 'Aktif', nowDateTime_(), name]);
}

function setUserStatus_(ss, actor, targetUserId, status) {
  if (actor.role !== 'Management') throw new Error('Akses ditolak.');
  if (targetUserId === actor.userId && status !== 'Aktif') {
    throw new Error('Akun Management yang sedang login tidak dapat menonaktifkan akunnya sendiri.');
  }
  var rows = getRows_(ss, 'Users');
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i][0] || '').trim() === targetUserId) {
      ss.getSheetByName('Users').getRange(i + 2, 5).setValue(status);
      return;
    }
  }
  throw new Error('Akun tidak ditemukan.');
}

function buildAppData_(ss, user) {
  var mitraRows = getRows_(ss, 'Database Mitra').filter(function(r) { return String(r[0] || '').trim(); });
  var serviceRows = getRows_(ss, 'Database Layanan').filter(function(r) { return String(r[0] || '').trim(); });
  var qtnRows = getRows_(ss, 'Quotation Register').filter(function(r) { return String(r[0] || '').trim(); });
  var qtnLineRows = getRows_(ss, 'Quotation Lines').filter(function(r) { return String(r[0] || '').trim(); });
  var invRows = getRows_(ss, 'Invoice Register').filter(function(r) { return String(r[0] || '').trim(); });
  var invLineRows = getRows_(ss, 'Invoice Lines').filter(function(r) { return String(r[0] || '').trim(); });
  var trxRows = getRows_(ss, 'Transaksi Keuangan').filter(function(r) { return String(r[0] || '').trim(); });
  var archiveRows = getRows_(ss, 'Document Archive').filter(function(r) { return String(r[2] || '').trim(); });

  var validCoop = ['Prospek', 'Negosiasi', 'Aktif', 'Nonaktif'];
  var mitra = mitraRows.map(function(r) {
    var st = String(r[9] || '').trim();
    return {
      id: cellStr_(r[0]),
      name: cellStr_(r[1]),
      address: cellStr_(r[2]),
      pic: cellStr_(r[3]),
      email: cellStr_(r[4]),
      phone: cellStr_(r[5]),
      legalName: cellStr_(r[6]),
      directorName: cellStr_(r[7]),
      commHistory: cellStr_(r[8]),
      cooperationStatus: validCoop.indexOf(st) >= 0 ? st : 'Aktif'
    };
  });

  var services = serviceRows.map(function(r) {
    return {
      code: cellStr_(r[0]),
      name: cellStr_(r[1]),
      unit: cellStr_(r[2]),
      price: money_(r[3]),
      note: cellStr_(r[4])
    };
  });

  var qtnLinesMap = {};
  qtnLineRows.forEach(function(r) {
    var no = cellStr_(r[0]);
    if (!qtnLinesMap[no]) qtnLinesMap[no] = [];
    qtnLinesMap[no].push({
      code: cellStr_(r[1]),
      description: cellStr_(r[2]),
      qty: Number(r[3]) || 1,
      price: money_(r[4]),
      discountType: String(r[5] || 'nominal') === 'persen' ? 'persen' : 'nominal',
      discountValue: Number(r[6]) || 0,
      total: money_(r[7]),
      order: Number(r[8]) || 0
    });
  });

  var invLinesMap = {};
  invLineRows.forEach(function(r) {
    var no = cellStr_(r[0]);
    if (!invLinesMap[no]) invLinesMap[no] = [];
    invLinesMap[no].push({
      code: cellStr_(r[1]),
      description: cellStr_(r[2]),
      qty: Number(r[3]) || 1,
      price: money_(r[4]),
      discountType: String(r[5] || 'nominal') === 'persen' ? 'persen' : 'nominal',
      discountValue: Number(r[6]) || 0,
      total: money_(r[7]),
      order: Number(r[8]) || 0
    });
  });

  var quotations = qtnRows.map(function(r) {
    return {
      no: cellStr_(r[0]),
      company: cellStr_(r[1]),
      pic: cellStr_(r[2]),
      address: cellStr_(r[3]),
      email: cellStr_(r[4]),
      date: cellStr_(r[5]),
      validUntil: cellStr_(r[6]),
      subtotal: money_(r[7]),
      discountType: String(r[8] || 'nominal') === 'persen' ? 'persen' : 'nominal',
      discountValue: Number(r[9]) || 0,
      discount: money_(r[10]),
      taxLabel: cellStr_(r[17]).trim() || undefined,
      taxRate: Number(r[18]) || 0,
      taxAmount: money_(r[19]),
      total: money_(r[11]),
      status: cellStr_(r[12] || 'Terbit'),
      notes: cellStr_(r[13])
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
      no: cellStr_(r[0]),
      qtnNo: qtnNo,
      company: company,
      pic: cellStr_(r[3]),
      address: cellStr_(r[4]),
      email: (partner && partner.email) || (linkedQtn && linkedQtn.email) || '',
      phone: (partner && partner.phone) || '',
      date: cellStr_(r[5]),
      dueDate: cellStr_(r[6]),
      subtotal: money_(r[7]),
      discount: money_(r[10]),
      taxLabel: rawTaxLabel || (linkedQtn && linkedQtn.taxLabel) || undefined,
      taxRate: hasTaxRate ? (Number(r[20]) || 0) : ((linkedQtn && linkedQtn.taxRate) || 0),
      taxAmount: hasTaxAmt ? money_(r[21]) : ((linkedQtn && linkedQtn.taxAmount) || 0),
      total: total,
      paid: paid,
      due: due,
      status: status,
      notes: (linkedQtn && linkedQtn.notes) || ''
    };
  }).reverse();

  var transactions = trxRows.map(function(r) {
    return {
      id: cellStr_(r[0]),
      date: cellStr_(r[1]),
      type: String(r[2] || '') === 'Pengeluaran' ? 'Pengeluaran' : 'Pemasukan',
      category: cellStr_(r[3] || 'Umum'),
      description: cellStr_(r[4]),
      partner: cellStr_(r[5]),
      amount: money_(r[6]),
      method: cellStr_(r[7]),
      reference: cellStr_(r[8])
    };
  }).reverse();

  var invMap = {};
  invoices.forEach(function(i) { invMap[i.no] = i; });
  var archive = [];

  archiveRows.forEach(function(r, idx) {
    var type = String(r[1] || '').toUpperCase() === 'INVOICE' ? 'INVOICE' : 'QUOTATION';
    var num = cellStr_(r[2]);
    if (type === 'QUOTATION' && qtnMap[num]) {
      var q = qtnMap[num];
      archive.push({
        id: 'ARC-' + idx + '-' + num,
        date: cellDateTimeStr_(r[0]),
        type: 'QUOTATION',
        number: num,
        company: q.company,
        createdBy: cellStr_(r[6] || 'RMC'),
        versionLabel: 'FINAL',
        snapshot: {
          type: 'QUOTATION', no: q.no, company: q.company, pic: q.pic,
          address: q.address, email: q.email, date: q.date, validUntil: q.validUntil,
          subtotal: q.subtotal, discount: q.discount,
          taxLabel: q.taxLabel, taxRate: q.taxRate, taxAmount: q.taxAmount,
          total: q.total, notes: q.notes,
          items: (qtnLinesMap[num] || []).sort(function(a, b) { return a.order - b.order; })
        }
      });
    } else if (type === 'INVOICE' && invMap[num]) {
      var inv = invMap[num];
      archive.push({
        id: 'ARC-' + idx + '-' + num,
        date: cellDateTimeStr_(r[0]),
        type: 'INVOICE',
        number: num,
        company: inv.company,
        createdBy: cellStr_(r[6] || 'RMC'),
        versionLabel: inv.status.toUpperCase(),
        snapshot: {
          type: 'INVOICE', no: inv.no, qtnNo: inv.qtnNo, company: inv.company, pic: inv.pic,
          address: inv.address, email: inv.email, phone: inv.phone, date: inv.date, dueDate: inv.dueDate,
          subtotal: inv.subtotal, discount: inv.discount,
          taxLabel: inv.taxLabel, taxRate: inv.taxRate, taxAmount: inv.taxAmount,
          total: inv.total,
          paid: inv.paid, due: inv.due, paymentStatus: inv.status, notes: inv.notes,
          items: (invLinesMap[num] || []).sort(function(a, b) { return a.order - b.order; })
        }
      });
    }
  });

  var seenArc = {};
  archive.forEach(function(a) { seenArc[a.type + ':' + a.number] = true; });
  quotations.forEach(function(q, i) {
    if (!seenArc['QUOTATION:' + q.no]) {
      archive.push({
        id: 'QTN-ARC-' + i, date: q.date, type: 'QUOTATION', number: q.no,
        company: q.company, createdBy: 'RMC', versionLabel: 'FINAL',
        snapshot: {
          type: 'QUOTATION', no: q.no, company: q.company, pic: q.pic,
          address: q.address, email: q.email, date: q.date, validUntil: q.validUntil,
          subtotal: q.subtotal, discount: q.discount,
          taxLabel: q.taxLabel, taxRate: q.taxRate, taxAmount: q.taxAmount,
          total: q.total, notes: q.notes,
          items: (qtnLinesMap[q.no] || []).sort(function(a, b) { return a.order - b.order; })
        }
      });
    }
  });
  invoices.forEach(function(inv, i) {
    if (!seenArc['INVOICE:' + inv.no]) {
      archive.push({
        id: 'INV-ARC-' + i, date: inv.date, type: 'INVOICE', number: inv.no,
        company: inv.company, createdBy: 'RMC', versionLabel: inv.status.toUpperCase(),
        snapshot: {
          type: 'INVOICE', no: inv.no, qtnNo: inv.qtnNo, company: inv.company, pic: inv.pic,
          address: inv.address, email: inv.email, phone: inv.phone, date: inv.date, dueDate: inv.dueDate,
          subtotal: inv.subtotal, discount: inv.discount,
          taxLabel: inv.taxLabel, taxRate: inv.taxRate, taxAmount: inv.taxAmount,
          total: inv.total,
          paid: inv.paid, due: inv.due, paymentStatus: inv.status, notes: inv.notes,
          items: (invLinesMap[inv.no] || []).sort(function(a, b) { return a.order - b.order; })
        }
      });
    }
  });

  archive.reverse();

  var income = transactions.filter(function(t) { return t.type === 'Pemasukan'; })
    .reduce(function(s, t) { return s + t.amount; }, 0);
  var expense = transactions.filter(function(t) { return t.type === 'Pengeluaran'; })
    .reduce(function(s, t) { return s + t.amount; }, 0);

  return {
    ok: true,
    user: user,
    mitra: mitra,
    services: services,
    quotations: quotations,
    invoices: invoices,
    transactions: transactions,
    archive: archive,
    stats: {
      quotationCount: quotations.length,
      invoiceCount: invoices.length,
      quotationValue: quotations.reduce(function(s, q) { return s + q.total; }, 0),
      invoiceValue: invoices.reduce(function(s, i) { return s + i.total; }, 0),
      unpaidInvoiceCount: invoices.filter(function(i) { return i.due > 0; }).length,
      outstandingDue: invoices.reduce(function(s, i) { return s + i.due; }, 0),
      income: income,
      expense: expense,
      balance: income - expense
    }
  };
}

function createMitra_(ss, actor, payload) {
  if (ADMIN_WRITE_ROLES.indexOf(actor.role) < 0) throw new Error('Akses ditolak untuk menambah data klien.');
  var rows = getRows_(ss, 'Database Mitra');
  var maxNum = rows.reduce(function(m, r) {
    var match = String(r[0] || '').match(/(?:MTR|KLN)-(\\d+)/i);
    var num = match ? Number(match[1]) : 0;
    return isFinite(num) && num > m ? num : m;
  }, rows.length);
  var id = 'KLN-' + ('000' + (maxNum + 1)).slice(-3);
  var item = {
    id: id,
    name: String(payload.name || '').trim(),
    legalName: String(payload.legalName || '').trim(),
    address: String(payload.address || '').trim(),
    directorName: String(payload.directorName || '').trim(),
    pic: String(payload.pic || '').trim(),
    email: String(payload.email || '').trim(),
    phone: String(payload.phone || '').trim(),
    commHistory: String(payload.commHistory || '').trim(),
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
  if (ADMIN_WRITE_ROLES.indexOf(actor.role) < 0) throw new Error('Akses ditolak.');
  var sheet = ss.getSheetByName('Database Mitra');
  var rows = getRows_(ss, 'Database Mitra');
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i][0] || '') === id) {
      sheet.getRange(i + 2, 1, 1, 10).setValues([[
        id,
        String(payload.name || '').trim(),
        String(payload.address || '').trim(),
        String(payload.pic || '').trim(),
        String(payload.email || '').trim(),
        String(payload.phone || '').trim(),
        String(payload.legalName || '').trim(),
        String(payload.directorName || '').trim(),
        String(payload.commHistory || '').trim(),
        String(payload.cooperationStatus || 'Prospek')
      ]]);
      return;
    }
  }
  throw new Error('Data klien tidak ditemukan.');
}

function createService_(ss, actor, payload) {
  if (ADMIN_WRITE_ROLES.indexOf(actor.role) < 0) throw new Error('Akses ditolak untuk menambah layanan.');
  var code = String(payload.code || '').trim().toUpperCase();
  var name = String(payload.name || '').trim();
  var unit = String(payload.unit || '').trim() || 'Per Paket';
  var price = Math.max(0, money_(payload.price));
  if (!code) throw new Error('Kode layanan wajib diisi.');
  if (!name) throw new Error('Nama layanan wajib diisi.');
  var rows = getRows_(ss, 'Database Layanan');
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i][0] || '').trim().toUpperCase() === code) {
      throw new Error('Kode layanan sudah terdaftar.');
    }
  }
  ss.getSheetByName('Database Layanan').appendRow([code, name, unit, price, String(payload.note || '').trim()]);
}

function updateService_(ss, actor, code, payload) {
  if (ADMIN_WRITE_ROLES.indexOf(actor.role) < 0) throw new Error('Akses ditolak.');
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
  if (ADMIN_WRITE_ROLES.indexOf(actor.role) < 0) throw new Error('Akses ditolak.');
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
  if (ADMIN_WRITE_ROLES.indexOf(actor.role) < 0) throw new Error('Akses ditolak untuk membuat quotation.');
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

  ss.getSheetByName('Quotation Register').appendRow([
    no, cellStr_(partner[1]), cellStr_(partner[3]), cellStr_(partner[2]), cellStr_(partner[4]),
    String(payload.date || todayYmd_()), String(payload.validUntil || todayYmd_()),
    subtotal, String(payload.discountType || 'nominal'), Number(payload.discountValue) || 0,
    totalDiscount, total, 'Terbit', String(payload.notes || '').trim(), '', '', '',
    taxLabel, safeTaxRate, taxAmount
  ]);

  var lineSheet = ss.getSheetByName('Quotation Lines');
  lineSheet.getRange(lineSheet.getLastRow() + 1, 1, lineRows.length, 9).setValues(lineRows);
  ss.getSheetByName('Document Archive').appendRow([nowDateTime_(), 'QUOTATION', no, cellStr_(partner[1]), 'SHEETS-SNAPSHOT', '', actor.userId]);
  return { ok: true, no: no, subtotal: subtotal, discount: totalDiscount, tax: taxAmount, total: total };
}

function updateQuotation_(ss, actor, originalNo, payload) {
  if (ADMIN_WRITE_ROLES.indexOf(actor.role) < 0) throw new Error('Akses ditolak untuk mengubah quotation.');
  var origTrim = String(originalNo || '').trim();
  if (!origTrim) throw new Error('Nomor quotation asal tidak valid.');

  var mitraRows = getRows_(ss, 'Database Mitra');
  var qtnSheet = ss.getSheetByName('Quotation Register');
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
  var lineSheet = ss.getSheetByName('Quotation Lines');
  lineSheet.getRange(lineSheet.getLastRow() + 1, 1, lineRows.length, 9).setValues(lineRows);

  var arcSheet = ss.getSheetByName('Document Archive');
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
    var invSheet = ss.getSheetByName('Invoice Register');
    var invRows = getRows_(ss, 'Invoice Register');
    for (var ii = 0; ii < invRows.length; ii++) {
      if (String(invRows[ii][1] || '').trim() === origTrim) {
        invSheet.getRange(ii + 2, 2).setValue(newNo);
      }
    }
  }

  return { ok: true, no: newNo, subtotal: subtotal, discount: totalDiscount, tax: taxAmount, total: total };
}

function saveInvoice_(ss, actor, payload) {
  if (ADMIN_WRITE_ROLES.indexOf(actor.role) < 0) throw new Error('Akses ditolak untuk membuat invoice.');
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

  ss.getSheetByName('Invoice Register').appendRow([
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
    var invLineSheet = ss.getSheetByName('Invoice Lines');
    invLineSheet.getRange(invLineSheet.getLastRow() + 1, 1, lines.length, 9).setValues(lines);
  }
  ss.getSheetByName('Document Archive').appendRow([nowDateTime_(), 'INVOICE', no, cellStr_(q[1]), 'SHEETS-SNAPSHOT', '', actor.userId]);
  return { ok: true, no: no, total: total, paid: paid, due: due, status: paymentStatus };
}

function updateInvoicePayment_(ss, actor, no, paid, dueDate) {
  if (ADMIN_WRITE_ROLES.indexOf(actor.role) < 0) throw new Error('Akses ditolak untuk memperbarui pembayaran.');
  var sheet = ss.getSheetByName('Invoice Register');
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
      return { ok: true, due: due, status: status };
    }
  }
  throw new Error('Invoice tidak ditemukan.');
}

function recordTransaction_(ss, actor, payload) {
  if (FINANCE_WRITE_ROLES.indexOf(actor.role) < 0) throw new Error('Akses ditolak untuk mencatat transaksi keuangan.');
  var amt = money_(payload.amount);
  var desc = String(payload.description || '').trim();
  if (!desc || amt <= 0) throw new Error('Lengkapi keterangan dan nominal.');
  var id = 'TRX-' + Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyyMMdd-HHmmss');
  ss.getSheetByName('Transaksi Keuangan').appendRow([
    id, String(payload.date || todayYmd_()), String(payload.type || 'Pemasukan'),
    String(payload.category || '').trim() || 'Umum', desc,
    String(payload.partner || '').trim(), amt,
    String(payload.method || '').trim(), String(payload.reference || '').trim()
  ]);
  return { ok: true, id: id };
}

function updateTransaction_(ss, actor, id, payload) {
  if (FINANCE_WRITE_ROLES.indexOf(actor.role) < 0) throw new Error('Akses ditolak.');
  var amt = money_(payload.amount);
  var desc = String(payload.description || '').trim();
  if (!desc || amt <= 0) throw new Error('Lengkapi keterangan dan nominal.');
  var sheet = ss.getSheetByName('Transaksi Keuangan');
  var rows = getRows_(ss, 'Transaksi Keuangan');
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i][0] || '').trim() === id) {
      sheet.getRange(i + 2, 1, 1, 9).setValues([[
        id, String(payload.date || todayYmd_()), String(payload.type || 'Pemasukan'),
        String(payload.category || '').trim() || 'Umum', desc,
        String(payload.partner || '').trim(), amt,
        String(payload.method || '').trim(), String(payload.reference || '').trim()
      ]]);
      return;
    }
  }
  throw new Error('Transaksi ' + id + ' tidak ditemukan.');
}

function deleteTransaction_(ss, actor, id) {
  if (FINANCE_WRITE_ROLES.indexOf(actor.role) < 0) throw new Error('Akses ditolak.');
  var sheet = ss.getSheetByName('Transaksi Keuangan');
  var rows = getRows_(ss, 'Transaksi Keuangan');
  var deleted = 0;
  for (var i = rows.length - 1; i >= 0; i--) {
    if (String(rows[i][0] || '').trim() === id) {
      sheet.deleteRow(i + 2);
      deleted++;
    }
  }
  if (!deleted) throw new Error('Transaksi ' + id + ' tidak ditemukan.');
}

function deleteByColMatch_(ss, sheetName, colIdx, matchVal, extraColIdx, extraMatchVal) {
  var sheet = ss.getSheetByName(sheetName);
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
  if (ADMIN_WRITE_ROLES.indexOf(actor.role) < 0) throw new Error('Akses ditolak.');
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
  if (ADMIN_WRITE_ROLES.indexOf(actor.role) < 0) throw new Error('Akses ditolak.');
  var removed = deleteByColMatch_(ss, 'Invoice Register', 0, invNo);
  if (!removed) throw new Error('Invoice ' + invNo + ' tidak ditemukan.');
  deleteByColMatch_(ss, 'Invoice Lines', 0, invNo);
  deleteByColMatch_(ss, 'Document Archive', 2, invNo, 1, 'INVOICE');
}
`;
