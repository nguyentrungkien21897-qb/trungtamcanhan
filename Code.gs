/**
 * TRUNG TÂM CÁ NHÂN - backend (Google Apps Script)
 * Dữ liệu lưu trong Google Sheet nằm ở thư mục "Trung tâm cá nhân" trên Drive.
 * Giao diện: Index.html. Mọi lời gọi từ giao diện đi qua hàm rpc().
 */

var APP = {
  FOLDER_NAME: 'Trung tâm cá nhân',
  SS_NAME: 'Trung tâm cá nhân - Dữ liệu',
  BACKUP_FOLDER: 'Sao lưu',
  TZ: 'Asia/Ho_Chi_Minh'
};

var SCHEMA = {
  Projects:   ['id', 'name', 'color', 'status', 'created', 'order', 'icon'],
  Tasks:      ['id', 'project_id', 'title', 'notes', 'status', 'priority', 'due', 'due_time', 'recur', 'remind', 'main_date', 'created', 'done_at', 'cal_id', 'order', 'images', 'files', 'links'],
  Journal:    ['id', 'date', 'time', 'type', 'project_id', 'title', 'content', 'tags', 'created', 'updated', 'images', 'place', 'contact', 'issue', 'status', 'resolution', 'resolved_at', 'files', 'links'],
  Knowledge:  ['id', 'title', 'topic', 'project_id', 'content', 'tags', 'created', 'updated', 'images'],
  Blocks:     ['id', 'date', 'start', 'end', 'category', 'title', 'project_id', 'note', 'remind', 'done', 'cal_id', 'images', 'files', 'links'],
  Templates:  ['id', 'dow', 'start', 'end', 'category', 'title', 'project_id'],
  Categories: ['id', 'name', 'color', 'order'],
  Inbox:      ['id', 'text', 'created', 'done', 'images', 'files', 'links', 'pinned'],
  Settings:   ['key', 'value'],
  Images:     ['id', 'file_id', 'name', 'created', 'w', 'h', 'bytes', 'thumb'],
  Files:      ['id', 'file_id', 'name', 'mime', 'bytes', 'created'],
  /* ---- Đợt 3: Thùng rác ---- */
  Trash:      ['id', 'tbl', 'rid', 'data', 'label', 'deleted_at'],
  /* ---- Đợt 3: Chi tiêu ---- */
  Wallets:    ['id', 'name', 'type', 'color', 'icon', 'opening', 'limit', 'stmt_day', 'due_day', 'order', 'archived', 'note'],
  FinCats:    ['id', 'name', 'kind', 'parent_id', 'color', 'icon', 'order'],
  Txns:       ['id', 'date', 'time', 'type', 'amount', 'wallet_id', 'to_wallet_id', 'cat_id', 'note', 'tags', 'ref_type', 'ref_id', 'created'],
  Budgets:    ['id', 'month', 'cat_id', 'amount'],
  FinClose:   ['id', 'month', 'moves', 'note', 'closed_at'],
  FinMoves:   ['id', 'date', 'month', 'kind', 'from', 'to', 'amount', 'saving_id', 'txn_id', 'close_id', 'note'],
  Debts:      ['id', 'kind', 'person', 'principal', 'date', 'due', 'note', 'status'],
  DebtLogs:   ['id', 'debt_id', 'date', 'kind', 'amount', 'note', 'created'],
  Savings:    ['id', 'name', 'target', 'deadline', 'color', 'icon', 'note', 'rate', 'opening', 'status'],
  Recurring:  ['id', 'name', 'type', 'amount', 'wallet_id', 'cat_id', 'day', 'note', 'active', 'last_month']
};
var SCHEMA_VER = '4';
var TRASH_DAYS = 30;

var SHEET_TITLES = {
  Projects: 'Dự án', Tasks: 'Đầu việc', Journal: 'Nhật ký', Knowledge: 'Tri thức',
  Blocks: 'Khối giờ', Templates: 'Mẫu tuần', Categories: 'Loại khối giờ', Inbox: 'Ghi chú nhanh', Settings: 'Cài đặt', Files: 'Tệp đính kèm',
  Trash: 'Thùng rác', Wallets: 'Ví', FinCats: 'Danh mục thu chi', Txns: 'Giao dịch', Budgets: 'Ngân sách hũ', FinClose: 'Tổng kết tháng',
  FinMoves: 'Chuyển hũ & quỹ', Debts: 'Nợ vay', DebtLogs: 'Lịch sử nợ', Savings: 'Tiết kiệm', Recurring: 'Định kỳ'
};

var DEFAULT_SETTINGS = {
  cal_sync: '1',          // đồng bộ khối giờ/việc có bật nhắc sang Google Calendar
  remind_min: '10',       // nhắc trước bao nhiêu phút
  task_default_time: '08:30', // giờ nhắc cho việc chỉ có ngày hạn
  day_start: '5',
  day_end: '23'
};

/* ============ WEB APP ============ */

/** Khóa truy cập: chỉ ai có khóa này mới đọc/ghi được dữ liệu. Đừng gửi cho người khác. */
var API_KEY = '__KEY__';

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

/** Giao diện gọi dữ liệu qua đây (POST, nội dung là JSON: {k: khóa, a: hành động, p: dữ liệu}). */
function doPost(e) {
  var out;
  try {
    var r = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (!r.k || r.k !== API_KEY) out = { ok: false, error: 'Sai khóa truy cập' };
    else out = { ok: true, data: rpc(r.a, r.p || {}) };
  } catch (err) {
    out = { ok: false, error: String((err && err.message) || err) };
  }
  return json_(out);
}

function doGet() {
  return ContentService.createTextOutput('Trung tâm cá nhân - cổng dữ liệu. Vui lòng mở bằng ứng dụng.');
}

/** Điểm vào duy nhất cho giao diện. */
function rpc(action, p) {
  p = p || {};
  switch (action) {
    case 'bootstrap': return bootstrap_();
    case 'save': return save_(p);
    case 'saveMany': return saveMany_(p);
    case 'remove': return remove_(p);
    case 'applyTemplate': return applyTemplate_(p);
    case 'weeklyReview': return weeklyReview_(p.weekStart, true);
    case 'backup': return backup_();
    case 'triggers': return triggers_(p.mode);
    case 'syncAll': return syncAll_();
    case 'imgUp': return imgUp_(p);
    case 'imgThumbs': return imgThumbs_(p.ids);
    case 'imgFull': return imgFull_(p.id);
    case 'fileUp': return fileUp_(p);
    case 'filesInfo': return filesInfo_(p.ids);
    case 'projectDelete': return projectDelete_(p);
    case 'projectReorder': return projectReorder_(p.ids);
    case 'pinCheck': return pinCheck_(p);
    default: throw new Error('Hành động không hợp lệ: ' + action);
  }
}

/* ============ KHỞI TẠO KHO DỮ LIỆU ============ */

var _ss = null;

function getDb_() {
  if (_ss) return _ss;
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('SS_ID');
  if (id) {
    try { _ss = SpreadsheetApp.openById(id); ensureSchema_(_ss); return _ss; } catch (e) { if (/Lỗi cấu trúc/.test(String(e.message))) throw e; /* mở lại bên dưới */ }
  }
  // Khoá để 2 yêu cầu đầu tiên chạy song song không tạo ra 2 file dữ liệu
  var lock = LockService.getScriptLock();
  var had = lock.hasLock();
  if (!had) lock.waitLock(60000);
  try {
    id = props.getProperty('SS_ID');
    if (id) {
      try { _ss = SpreadsheetApp.openById(id); ensureSchema_(_ss); return _ss; } catch (e2) { if (/Lỗi cấu trúc/.test(String(e2.message))) throw e2; /* tạo mới */ }
    }
    var folder = getFolder_(APP.FOLDER_NAME, null);
    var created = SpreadsheetApp.create(APP.SS_NAME);
    var file = DriveApp.getFileById(created.getId());
    folder.addFile(file);
    try { DriveApp.getRootFolder().removeFile(file); } catch (e3) {}
    initSheets_(created);
    props.setProperty('SS_ID', created.getId());
    props.setProperty('FOLDER_ID', folder.getId());
    props.setProperty('SCHEMA_V', SCHEMA_VER);
    _ss = created;
    return _ss;
  } finally {
    if (!had) lock.releaseLock();
  }
}

function getFolder_(name, parent) {
  var it = parent ? parent.getFoldersByName(name) : DriveApp.getFoldersByName(name);
  while (it.hasNext()) {
    var f = it.next();
    if (!f.isTrashed()) return f;
  }
  return parent ? parent.createFolder(name) : DriveApp.createFolder(name);
}

function initSheets_(ss) {
  var names = Object.keys(SCHEMA);
  var first = true;
  names.forEach(function (name) {
    var sh = first ? ss.getSheets()[0] : ss.insertSheet();
    first = false;
    sh.setName(name);
    var cols = SCHEMA[name];
    sh.getRange(1, 1, sh.getMaxRows(), cols.length).setNumberFormat('@');
    sh.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold').setBackground('#0A2472').setFontColor('#FFFFFF');
    sh.setFrozenRows(1);
  });
  seed_(ss);
}

function seed_(ss) {
  var now = nowStr_();
  var projects = [
    ['p_generali', 'Generali', '#0A2472', 'active', now, '1'],
    ['p_avox', 'Avox.vn', '#FF8A1F', 'active', now, '2'],
    ['p_zalo', 'Zalo OA', '#1D9A8A', 'active', now, '3']
  ];
  appendRows_(ss.getSheetByName('Projects'), projects);

  var cats = [
    ['c_deep', 'Làm việc sâu', '#1831D6', '1'],
    ['c_meet', 'Họp & trao đổi', '#FF8A1F', '2'],
    ['c_learn', 'Học tập', '#7B2CBF', '3'],
    ['c_move', 'Vận động', '#E5484D', '4'],
    ['c_home', 'Việc nhà', '#E5B800', '5'],
    ['c_think', 'Suy nghĩ & nghỉ', '#1D9A8A', '6']
  ];
  appendRows_(ss.getSheetByName('Categories'), cats);

  // Mẫu tuần ví dụ - sửa trong tab "Cài đặt" của giao diện
  var tpl = [
    ['t1', '1,2,3,4,5,6,7', '06:00', '07:00', 'c_move', 'Vận động', ''],
    ['t2', '1,2,3,4,5', '08:00', '11:30', 'c_deep', 'Làm việc sâu', ''],
    ['t3', '1,2,3,4,5', '13:30', '17:00', 'c_meet', 'Họp & xử lý trao đổi', ''],
    ['t4', '1,2,3,4,5', '20:00', '21:00', 'c_learn', 'Học tiếng Anh', ''],
    ['t5', '1,2,3,4,5', '21:00', '21:15', 'c_think', 'Ghi nhật ký cuối ngày', ''],
    ['t6', '6', '08:00', '10:00', 'c_think', 'Review tuần', '']
  ];
  appendRows_(ss.getSheetByName('Templates'), tpl);

  var set = Object.keys(DEFAULT_SETTINGS).map(function (k) { return [k, DEFAULT_SETTINGS[k]]; });
  appendRows_(ss.getSheetByName('Settings'), set);
}

function appendRows_(sh, rows) {
  if (!rows.length) return;
  var n = rows[0].length;
  var start = Math.max(sh.getLastRow(), 1) + 1;
  var need = start + rows.length - 1;
  if (need > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), Math.max(500, need - sh.getMaxRows()));
  var rg = sh.getRange(start, 1, rows.length, n);
  rg.setNumberFormat('@');
  rg.setValues(rows);
}

function sheet_(table) {
  if (!SCHEMA[table]) throw new Error('Bảng không tồn tại: ' + table);
  var sh = getDb_().getSheetByName(table);
  if (!sh) throw new Error('Thiếu tab ' + table + ' trong Sheet');
  return sh;
}

/* ============ ĐỌC / GHI BẢNG ============ */

function readTable_(table) {
  var sh = sheet_(table);
  var cols = SCHEMA[table];
  var last = sh.getLastRow();
  if (last < 2) return [];
  var vals = sh.getRange(2, 1, last - 1, cols.length).getDisplayValues();
  var out = [];
  for (var i = 0; i < vals.length; i++) {
    if (!vals[i][0]) continue;
    var o = {};
    for (var c = 0; c < cols.length; c++) o[cols[c]] = vals[i][c];
    out.push(o);
  }
  return out;
}

function findRow_(sh, id) {
  var last = sh.getLastRow();
  if (last < 2) return null;
  var ids = sh.getRange(2, 1, last - 1, 1).getDisplayValues();
  for (var i = 0; i < ids.length; i++) {
    if (ids[i][0] === id) return { index: i + 2 };
  }
  return null;
}

function getRowObj_(sh, table, index) {
  var cols = SCHEMA[table];
  var v = sh.getRange(index, 1, 1, cols.length).getDisplayValues()[0];
  var o = {};
  for (var c = 0; c < cols.length; c++) o[cols[c]] = v[c];
  return o;
}

function writeRow_(sh, table, obj, found) {
  var cols = SCHEMA[table];
  var vals = cols.map(function (c) { return obj[c] === undefined || obj[c] === null ? '' : String(obj[c]); });
  if (found) {
    var rg = sh.getRange(found.index, 1, 1, cols.length);
    rg.setNumberFormat('@');
    rg.setValues([vals]);
  } else {
    appendRows_(sh, [vals]);
  }
}

function cleanRow_(table, row) {
  var cols = SCHEMA[table];
  var o = {};
  cols.forEach(function (c) { o[c] = row[c] === undefined || row[c] === null ? '' : String(row[c]); });
  return o;
}

function makeId_() {
  return Utilities.getUuid().replace(/-/g, '').substring(0, 12);
}

function nowStr_() {
  return Utilities.formatDate(new Date(), APP.TZ, "yyyy-MM-dd'T'HH:mm:ss");
}

function todayStr_() {
  return Utilities.formatDate(new Date(), APP.TZ, 'yyyy-MM-dd');
}

function getSettings_() {
  var s = {};
  Object.keys(DEFAULT_SETTINGS).forEach(function (k) { s[k] = DEFAULT_SETTINGS[k]; });
  readTable_('Settings').forEach(function (r) { s[r.key] = r.value; });
  return s;
}

function bootstrap_() {
  var ss = getDb_();
  var tables = {};
  Object.keys(SCHEMA).forEach(function (t) {
    if (t !== 'Settings' && t !== 'Images' && t !== 'Files') tables[t] = readTable_(t);
  });
  var email = '';
  try { email = Session.getActiveUser().getEmail(); } catch (e) {}
  var triggers = [];
  try { triggers = ScriptApp.getProjectTriggers().map(function (t) { return t.getHandlerFunction(); }); } catch (e) {}
  var folderId = PropertiesService.getScriptProperties().getProperty('FOLDER_ID') || '';
  var appUrl = '';
  try { appUrl = ScriptApp.getService().getUrl(); } catch (e) {}
  return {
    appUrl: appUrl,
    tables: tables,
    settings: (function () { var st = getSettings_(); delete st.fin_pin; return st; })(),
    sheetUrl: ss.getUrl(),
    folderUrl: folderId ? 'https://drive.google.com/drive/folders/' + folderId : '',
    email: email,
    today: todayStr_(),
    triggers: triggers
  };
}

function save_(p) {
  var table = p.table;
  if (!SCHEMA[table]) throw new Error('Bảng không hợp lệ');
  var lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    var sh = sheet_(table);
    var row = cleanRow_(table, p.row || {});
    var key = table === 'Settings' ? 'key' : 'id';
    if (!row[key]) {
      if (table === 'Settings') throw new Error('Thiếu key');
      row.id = makeId_();
    }
    var found = findRowByKey_(sh, table, row[key]);
    var old = found ? getRowObj_(sh, table, found.index) : null;
    var extra = [];
    var warn = '';

    if (table === 'Tasks') taskHook_(row, old, extra);
    if (table === 'Journal' || table === 'Knowledge') {
      row.updated = nowStr_();
      if (!row.created) row.created = (old && old.created) || row.updated;
    }
    if (table === 'Projects' && !row.created) row.created = nowStr_();
    if (table === 'Inbox' && !row.created) row.created = nowStr_();
    if (table === 'Tasks' && !row.created) row.created = nowStr_();

    if (table === 'Blocks' || table === 'Tasks') {
      row.cal_id = old ? old.cal_id : '';
      try { row.cal_id = syncCalendar_(table, row); }
      catch (e) { warn = 'Chưa đồng bộ được Lịch: ' + e.message; }
    }
    writeRow_(sh, table, row, found);

    extra.forEach(function (x) {
      var sh2 = sheet_(x.table);
      if (!x.row.id) x.row.id = makeId_();
      x.row = cleanRow_(x.table, x.row);
      try { x.row.cal_id = syncCalendar_(x.table, x.row); } catch (e) {}
      writeRow_(sh2, x.table, x.row, null);
    });
    return { row: row, extra: extra, warn: warn };
  } finally {
    lock.releaseLock();
  }
}

function findRowByKey_(sh, table, keyVal) {
  var last = sh.getLastRow();
  if (last < 2) return null;
  var ids = sh.getRange(2, 1, last - 1, 1).getDisplayValues();
  for (var i = 0; i < ids.length; i++) if (ids[i][0] === keyVal) return { index: i + 2 };
  return null;
}

function saveMany_(p) {
  var table = p.table;
  if (!SCHEMA[table]) throw new Error('Bảng không hợp lệ');
  if (table === 'Tasks' || table === 'Blocks') { var out0 = []; (p.rows || []).forEach(function (r) { out0.push(save_({ table: table, row: r }).row); }); return { rows: out0 }; }
  var lock = LockService.getScriptLock(); lock.waitLock(25000);
  try {
    var sh = sheet_(table), have = {}, add = [], out = [];
    var last = sh.getLastRow();
    if (last >= 2) sh.getRange(2, 1, last - 1, 1).getDisplayValues().forEach(function (r, i) { have[r[0]] = i + 2; });
    (p.rows || []).forEach(function (r) {
      var row = cleanRow_(table, r); if (!row.id) row.id = makeId_(); out.push(row);
      if (have[row.id]) writeRow_(sh, table, row, { index: have[row.id] }); else add.push(SCHEMA[table].map(function (c) { return row[c]; }));
    });
    if (add.length) appendRows_(sh, add);
    return { rows: out };
  } finally { lock.releaseLock(); }
}

function remove_(p) {
  var table = p.table;
  if (!SCHEMA[table]) throw new Error('Bảng không hợp lệ');
  var lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    var sh = sheet_(table);
    var found = findRowByKey_(sh, table, p.id);
    if (!found) return { ok: true };
    if (table === 'Blocks' || table === 'Tasks') {
      var old = getRowObj_(sh, table, found.index);
      deleteEvent_(old.cal_id);
    }
    sh.deleteRow(found.index);
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

/* ============ VIỆC LẶP LẠI ============ */

function addDays_(dateStr, n) {
  var d = parseDate_(dateStr);
  d.setDate(d.getDate() + n);
  return fmtDate_(d);
}

function addMonths_(dateStr, n) {
  var d = parseDate_(dateStr);
  var day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + n);
  var max = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, max));
  return fmtDate_(d);
}

function parseDate_(s) {
  var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || '');
  if (!m) return new Date();
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 0, 0, 0);
}

function fmtDate_(d) {
  var mm = ('0' + (d.getMonth() + 1)).slice(-2);
  var dd = ('0' + d.getDate()).slice(-2);
  return d.getFullYear() + '-' + mm + '-' + dd;
}

function taskHook_(row, old, extra) {
  var wasDone = old && old.status === 'done';
  if (row.status === 'done' && !wasDone) {
    row.done_at = nowStr_();
    row.main_date = row.main_date; // giữ nguyên để còn thống kê
    if (row.recur && row.recur !== 'none') {
      var base = row.due || todayStr_();
      var next = row.recur === 'daily' ? addDays_(base, 1)
        : row.recur === 'weekly' ? addDays_(base, 7)
        : row.recur === 'monthly' ? addMonths_(base, 1) : '';
      if (next) {
        var nr = cleanRow_('Tasks', row);
        nr.id = makeId_();
        nr.status = 'todo';
        nr.due = next;
        nr.done_at = '';
        nr.main_date = '';
        nr.cal_id = '';
        nr.created = nowStr_();
        extra.push({ table: 'Tasks', row: nr });
      }
    }
  } else if (row.status !== 'done') {
    row.done_at = '';
  }
}

/* ============ GOOGLE CALENDAR ============ */

function makeDateTime_(dateStr, timeStr) {
  var d = parseDate_(dateStr);
  var m = /^(\d{1,2}):(\d{2})/.exec(timeStr || '');
  if (m) { d.setHours(Number(m[1]), Number(m[2]), 0, 0); }
  return d;
}

function deleteEvent_(calId) {
  if (!calId) return;
  try {
    var ev = CalendarApp.getDefaultCalendar().getEventById(calId);
    if (ev) ev.deleteEvent();
  } catch (e) {}
}

/** Trả về cal_id mới (rỗng nếu không còn đồng bộ). */
function syncCalendar_(table, row) {
  var st = getSettings_();
  var want = st.cal_sync === '1' && row.remind === '1';
  if (table === 'Tasks') want = want && row.status !== 'done' && !!row.due;
  if (table === 'Blocks') want = want && !!row.date && !!row.start;
  var calId = row.cal_id || '';
  if (!want) { deleteEvent_(calId); return ''; }

  var cal = CalendarApp.getDefaultCalendar();
  var title, start, end, desc;
  var rm = Number(st.remind_min || 10);
  if (table === 'Blocks') {
    title = row.title || 'Khối giờ';
    start = makeDateTime_(row.date, row.start);
    end = makeDateTime_(row.date, row.end || row.start);
    if (end <= start) end = new Date(start.getTime() + 30 * 60000);
    desc = row.note || '';
  } else {
    title = '☐ ' + row.title;
    start = makeDateTime_(row.due, row.due_time || st.task_default_time || '08:30');
    end = new Date(start.getTime() + 15 * 60000);
    desc = row.notes || '';
    rm = row.due_time ? rm : 0;
  }
  var ev = calId ? cal.getEventById(calId) : null;
  if (ev) {
    ev.setTitle(title);
    ev.setTime(start, end);
    ev.setDescription(desc);
  } else {
    ev = cal.createEvent(title, start, end, { description: desc });
  }
  ev.removeAllReminders();
  ev.addPopupReminder(rm);
  return ev.getId();
}

function syncAll_() {
  var n = 0;
  ['Blocks', 'Tasks'].forEach(function (t) {
    var sh = sheet_(t);
    readTable_(t).forEach(function (r) {
      if (r.remind === '1' || r.cal_id) {
        var found = findRowByKey_(sh, t, r.id);
        try {
          r.cal_id = syncCalendar_(t, r);
          writeRow_(sh, t, r, found);
          n++;
        } catch (e) {}
      }
    });
  });
  return { synced: n };
}

/* ============ MẪU TUẦN ============ */

function dowOf_(dateStr) {
  var d = parseDate_(dateStr).getDay(); // 0 = CN
  return d === 0 ? 7 : d;
}

function applyTemplate_(p) {
  var dates = p.dates || [];
  var tpls = readTable_('Templates');
  var existing = readTable_('Blocks');
  var seen = {};
  existing.forEach(function (b) { seen[b.date + '|' + b.start + '|' + b.end + '|' + b.title] = true; });
  var rows = [];
  dates.forEach(function (ds) {
    var dow = dowOf_(ds);
    tpls.forEach(function (t) {
      var days = String(t.dow || '').split(',').map(function (x) { return x.trim(); });
      if (days.indexOf('*') < 0 && days.indexOf(String(dow)) < 0) return;
      var key = ds + '|' + t.start + '|' + t.end + '|' + t.title;
      if (seen[key]) return;
      seen[key] = true;
      rows.push({ id: makeId_(), date: ds, start: t.start, end: t.end, category: t.category, title: t.title, project_id: t.project_id, note: '', remind: '', done: '', cal_id: '' });
    });
  });
  if (rows.length) {
    var lock = LockService.getScriptLock();
    lock.waitLock(25000);
    try {
      var cols = SCHEMA.Blocks;
      appendRows_(sheet_('Blocks'), rows.map(function (r) { return cols.map(function (c) { return r[c] || ''; }); }));
    } finally {
      lock.releaseLock();
    }
  }
  return { rows: rows };
}

/* ============ TỔNG KẾT TUẦN ============ */

function mondayOf_(dateStr) {
  var dow = dowOf_(dateStr);
  return addDays_(dateStr, -(dow - 1));
}

function hoursOf_(b) {
  var s = /^(\d{1,2}):(\d{2})/.exec(b.start || '');
  var e = /^(\d{1,2}):(\d{2})/.exec(b.end || '');
  if (!s || !e) return 0;
  var h = (Number(e[1]) * 60 + Number(e[2]) - Number(s[1]) * 60 - Number(s[2])) / 60;
  return h > 0 ? h : 0;
}

function dm_(ds) { return ds.substring(8, 10) + '/' + ds.substring(5, 7); }

function weeklyReview_(weekStart, manual) {
  var from = mondayOf_(weekStart || todayStr_());
  var to = addDays_(from, 6);
  var projects = {};
  readTable_('Projects').forEach(function (p) { projects[p.id] = p.name; });
  var inRange = function (d) { return d >= from && d <= to; };

  var tasks = readTable_('Tasks').filter(function (t) { return t.status === 'done' && inRange((t.done_at || '').substring(0, 10)); });
  var blocks = readTable_('Blocks').filter(function (b) { return inRange(b.date); });
  var journal = readTable_('Journal').filter(function (j) { return inRange(j.date) && j.type !== 'Tổng kết'; });

  var plan = 0, done = 0, byProj = {};
  blocks.forEach(function (b) {
    var h = hoursOf_(b);
    plan += h;
    if (b.done === '1') {
      done += h;
      var pn = projects[b.project_id] || 'Không gắn dự án';
      byProj[pn] = (byProj[pn] || 0) + h;
    }
  });

  var L = [];
  L.push('## Tuần ' + dm_(from) + ' - ' + dm_(to));
  L.push('');
  L.push('**Con số:** ' + tasks.length + ' việc hoàn thành · ' + round1_(done) + 'h khối giờ đã làm / ' + round1_(plan) + 'h kế hoạch · ' + journal.length + ' ghi chép nhật ký.');
  L.push('');
  if (Object.keys(byProj).length) {
    L.push('### Giờ làm theo dự án');
    Object.keys(byProj).forEach(function (k) { L.push('- ' + k + ': ' + round1_(byProj[k]) + 'h'); });
    L.push('');
  }
  L.push('### Việc đã xong');
  if (tasks.length) tasks.forEach(function (t) { L.push('- ' + t.title + (t.project_id && projects[t.project_id] ? ' (' + projects[t.project_id] + ')' : '')); });
  else L.push('- (chưa có việc nào đánh dấu xong)');
  L.push('');
  ['Bài học', 'Quyết định', 'Ý tưởng', 'Vướng mắc'].forEach(function (type) {
    var items = journal.filter(function (j) { return j.type === type; });
    if (!items.length) return;
    L.push('### ' + type);
    items.forEach(function (j) { L.push('- ' + (j.title || firstLine_(j.content))); });
    L.push('');
  });
  var open = journal.filter(function (j) { return j.status === 'open'; });
  if (open.length) {
    L.push('### Vướng mắc chưa xử lý');
    open.forEach(function (j) { L.push('- ' + (j.issue ? firstLine_(j.issue) : (j.title || firstLine_(j.content))) + (j.place ? ' (' + j.place + ')' : '')); });
    L.push('');
  }
  L.push('### Ngẫm lại (tự trả lời)');
  L.push('1. Điều đáng tự hào nhất tuần này là gì?');
  L.push('2. Điều gì tốn thời gian nhất mà không đáng? Tuần sau bỏ hoặc giảm nó thế nào?');
  L.push('3. Ba việc quan trọng nhất của tuần tới là gì?');

  var title = 'Tổng kết tuần ' + dm_(from) + ' - ' + dm_(to);
  var existing = readTable_('Journal').filter(function (j) { return j.type === 'Tổng kết' && j.title === title; })[0];
  var row = existing || { id: makeId_(), date: todayStr_(), time: Utilities.formatDate(new Date(), APP.TZ, 'HH:mm'), type: 'Tổng kết', project_id: '', title: title, tags: 'tổng-kết-tuần' };
  row.content = L.join('\n');
  var res = save_({ table: 'Journal', row: row });
  return { row: res.row };
}

function round1_(n) { return Math.round(n * 10) / 10; }
function firstLine_(s) { return String(s || '').split('\n')[0].substring(0, 80); }

/* ============ SAO LƯU + TỰ ĐỘNG ============ */

function backup_() {
  var ss = getDb_();
  var folder = getFolder_(APP.FOLDER_NAME, null);
  var bf = getFolder_(APP.BACKUP_FOLDER, folder);
  var name = 'Sao lưu ' + todayStr_();
  var it = bf.getFilesByName(name);
  while (it.hasNext()) { var f = it.next(); try { f.setTrashed(true); } catch (e) {} }
  DriveApp.getFileById(ss.getId()).makeCopy(name, bf);
  // chỉ giữ 1 bản gần nhất (đợt 3)
  var files = [];
  var all = bf.getFiles();
  while (all.hasNext()) { var x = all.next(); files.push({ f: x, t: x.getDateCreated().getTime() }); }
  files.sort(function (a, b) { return b.t - a.t; });
  files.slice(1).forEach(function (o) { try { o.f.setTrashed(true); } catch (e) {} });
  return { ok: true, name: name };
}

function weeklyJob() {
  weeklyReview_(todayStr_(), false);
}

/** Sao lưu hằng tuần: 01:00 sáng thứ Hai (giờ Việt Nam), chỉ giữ bản mới nhất trong thư mục "Sao lưu". */
function weeklyBackup() {
  backup_();
}

/** Mã PIN tab Chi tiêu: ô giá trị của dòng key = fin_pin trong tab "Cài đặt". So sánh trên máy chủ, không gửi PIN về trình duyệt. */
function pinCheck_(p) {
  var sh = sheet_('Settings');
  var row = findRowByKey_(sh, 'Settings', 'fin_pin');
  if (!row) { appendRows_(sh, [['fin_pin', '']]); return { ok: true, unset: true }; }
  var v = String(sh.getRange(row.index, 2).getDisplayValue() || '').trim();
  if (!v) return { ok: true, unset: true };
  var ok = String(p.pin || '') === (v.length < 4 ? ('0000' + v).slice(-4) : v);
  if (!ok) Utilities.sleep(300);
  return { ok: ok };
}

/** Xoá vĩnh viễn các mục nằm trong Thùng rác quá 30 ngày. Chạy bằng trigger hằng ngày. */
function trashPurge() {
  var lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    var sh = sheet_('Trash');
    var last = sh.getLastRow();
    if (last < 2) return { removed: 0 };
    var cols = SCHEMA.Trash, iAt = cols.indexOf('deleted_at');
    var vals = sh.getRange(2, 1, last - 1, cols.length).getDisplayValues();
    var limit = Date.now() - TRASH_DAYS * 864e5, n = 0;
    for (var i = vals.length - 1; i >= 0; i--) {
      var m = String(vals[i][iAt]).match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/);
      if (!m) continue;
      var t = new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0)).getTime();
      if (t < limit) { sh.deleteRow(i + 2); n++; }
    }
    return { removed: n };
  } finally { lock.releaseLock(); }
}

function triggers_(mode) {
  var all = ScriptApp.getProjectTriggers();
  if (mode === 'on') {
    var has = function (h) { return all.some(function (t) { return t.getHandlerFunction() === h; }); };
    if (!has('weeklyJob')) ScriptApp.newTrigger('weeklyJob').timeBased().onWeekDay(ScriptApp.WeekDay.SUNDAY).atHour(20).create();
    if (!has('weeklyBackup')) ScriptApp.newTrigger('weeklyBackup').timeBased().onWeekDay(ScriptApp.WeekDay.MONDAY).atHour(1).nearMinute(0).inTimezone(APP.TZ).create();
    if (!has('trashPurge')) ScriptApp.newTrigger('trashPurge').timeBased().everyDays(1).atHour(3).inTimezone(APP.TZ).create();
  } else if (mode === 'off') {
    all.forEach(function (t) { var h = t.getHandlerFunction(); if (h === 'weeklyJob' || h === 'weeklyBackup' || h === 'trashPurge') ScriptApp.deleteTrigger(t); });
  }
  return { triggers: ScriptApp.getProjectTriggers().map(function (t) { return t.getHandlerFunction(); }) };
}


/* ============ CẤU TRÚC (nâng cấp Sheet cũ) ============ */

function ensureSchema_(ss) {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('SCHEMA_V') === SCHEMA_VER) return;
  try {
    Object.keys(SCHEMA).forEach(function (name) {
      var cols = SCHEMA[name];
      var sh = ss.getSheetByName(name);
      if (!sh) {
        sh = ss.insertSheet(name);
        sh.getRange(1, 1, sh.getMaxRows(), cols.length).setNumberFormat('@');
        sh.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold').setBackground('#0A2472').setFontColor('#FFFFFF');
        sh.setFrozenRows(1);
        return;
      }
      if (sh.getMaxColumns() < cols.length) sh.insertColumnsAfter(sh.getMaxColumns(), cols.length - sh.getMaxColumns());
      var have = sh.getRange(1, 1, 1, cols.length).getValues()[0];
      var from = 0;
      while (from < cols.length && have[from] !== '') from++;
      if (from < cols.length) {
        var add = cols.slice(from);
        sh.getRange(1, from + 1, sh.getMaxRows(), add.length).setNumberFormat('@');
        sh.getRange(1, from + 1, 1, add.length).setValues([add]).setFontWeight('bold').setBackground('#0A2472').setFontColor('#FFFFFF');
      }
    });
    props.setProperty('SCHEMA_V', SCHEMA_VER);
  } catch (e) {
    throw new Error('Lỗi cấu trúc Sheet: ' + e.message);
  }
}

/* ============ ẢNH ============ */

function photoFolder_() {
  var props = PropertiesService.getScriptProperties();
  var fid = props.getProperty('FOLDER_ID');
  var root = null;
  if (fid) { try { root = DriveApp.getFolderById(fid); } catch (e) { root = null; } }
  if (!root) root = getFolder_(APP.FOLDER_NAME, null);
  var photos = getFolder_('Ảnh', root);
  return getFolder_(Utilities.formatDate(new Date(), APP.TZ, 'yyyy-MM'), photos);
}

/** Nhận ảnh gốc từ trình duyệt: lưu nguyên bản vào Drive, bản xem trước nhỏ vào tab Images. */
function imgUp_(p) {
  if (!p || !p.full || !p.thumb) throw new Error('Thiếu dữ liệu ảnh');
  if (String(p.thumb).length > 45000) throw new Error('Ảnh xem trước quá lớn');
  if (String(p.full).length > 36000000) throw new Error('Ảnh quá lớn (tối đa khoảng 25MB)');
  getDb_();
  var folder = photoFolder_();
  var stamp = Utilities.formatDate(new Date(), APP.TZ, 'yyyyMMdd-HHmmss');
  var base = String(p.name || 'anh').replace(/\.[^.]+$/, '').replace(/[^0-9A-Za-z\u00C0-\u1EF9_\- ]+/g, '').trim().slice(0, 40) || 'anh';
  var mime = /^image\/(jpeg|png|gif|webp|heic|heif)$/.test(String(p.mime)) ? String(p.mime) : 'image/jpeg';
  var ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp', 'image/heic': 'heic', 'image/heif': 'heif' }[mime];
  var blob = Utilities.newBlob(Utilities.base64Decode(p.full), mime, stamp + '_' + base + '.' + ext);
  var file = folder.createFile(blob);
  var lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    var id = makeId_();
    writeRow_(sheet_('Images'), 'Images', cleanRow_('Images', {
      id: id, file_id: file.getId(), name: file.getName(), created: nowStr_(),
      w: p.w || '', h: p.h || '', bytes: blob.getBytes().length, thumb: p.thumb
    }), null);
    return { id: id, file_id: file.getId(), name: file.getName() };
  } finally {
    lock.releaseLock();
  }
}

/** Lấy ảnh xem trước (data URL) + mã file Drive cho danh sách mã ảnh. */
function imgThumbs_(ids) {
  ids = (ids || []).filter(Boolean).slice(0, 60);
  var out = {};
  if (!ids.length) return out;
  var cache = CacheService.getScriptCache();
  var hit = cache.getAll(ids.map(function (i) { return 'im_' + i; }));
  var miss = [];
  ids.forEach(function (i) {
    var c = hit['im_' + i];
    if (c) { try { out[i] = JSON.parse(c); return; } catch (e) {} }
    miss.push(i);
  });
  if (miss.length) {
    var sh = sheet_('Images');
    var last = sh.getLastRow();
    if (last >= 2) {
      var idc = sh.getRange(2, 1, last - 1, 1).getDisplayValues();
      var put = {};
      for (var r = 0; r < idc.length; r++) {
        if (miss.indexOf(idc[r][0]) >= 0) {
          var v = sh.getRange(r + 2, 1, 1, 8).getDisplayValues()[0];
          var o = { t: v[7], f: v[1], n: v[2] };
          out[v[0]] = o;
          put['im_' + v[0]] = JSON.stringify(o);
        }
      }
      try { cache.putAll(put, 21600); } catch (e) {}
    }
  }
  return out;
}

/** Ảnh lớn (data URL) để xem phóng to. */
function imgFull_(id) {
  var sh = sheet_('Images');
  var found = findRowByKey_(sh, 'Images', id);
  if (!found) throw new Error('Không thấy ảnh');
  var fileId = sh.getRange(found.index, 2, 1, 1).getDisplayValues()[0][0];
  var blob = DriveApp.getFileById(fileId).getBlob();
  return { url: 'data:' + (blob.getContentType() || 'image/jpeg') + ';base64,' + Utilities.base64Encode(blob.getBytes()), f: fileId };
}


/* ============ TỆP ĐÍNH KÈM + DỰ ÁN (v3) ============ */

function fileFolder_() {
  var props = PropertiesService.getScriptProperties();
  var fid = props.getProperty('FOLDER_ID');
  var root = null;
  if (fid) { try { root = DriveApp.getFolderById(fid); } catch (e) { root = null; } }
  if (!root) root = getFolder_(APP.FOLDER_NAME, null);
  var base = getFolder_('Tệp đính kèm', root);
  return getFolder_(Utilities.formatDate(new Date(), APP.TZ, 'yyyy-MM'), base);
}

/** Nhận tệp bất kỳ (base64) từ giao diện, lưu vào Drive, ghi 1 dòng vào bảng Files. */
function fileUp_(p) {
  if (!p || !p.b64) throw new Error('Thiếu dữ liệu tệp');
  if (String(p.b64).length > 36000000) throw new Error('Tệp quá lớn (tối đa khoảng 25MB)');
  getDb_();
  var folder = fileFolder_();
  var stamp = Utilities.formatDate(new Date(), APP.TZ, 'yyyyMMdd-HHmmss');
  var clean = String(p.name || 'tep').replace(/[^0-9A-Za-z\u00C0-\u1EF9_\-. ]+/g, '').replace(/^[. ]+/, '').trim();
  if (clean.length > 80) {
    var m = /\.[0-9A-Za-z]{1,8}$/.exec(clean);
    var ext = m ? m[0] : '';
    clean = clean.slice(0, 80 - ext.length) + ext;
  }
  if (!clean) clean = 'tep';
  var mime = /^[\w.+-]+\/[\w.+-]+$/.test(String(p.mime || '')) ? String(p.mime) : 'application/octet-stream';
  var blob = Utilities.newBlob(Utilities.base64Decode(p.b64), mime, stamp + '_' + clean);
  var file = folder.createFile(blob);
  var bytes = blob.getBytes().length;
  var lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    var id = makeId_();
    writeRow_(sheet_('Files'), 'Files', cleanRow_('Files', {
      id: id, file_id: file.getId(), name: clean, mime: mime, bytes: bytes, created: nowStr_()
    }), null);
    return { id: id, file_id: file.getId(), name: clean, mime: mime, bytes: bytes, url: 'https://drive.google.com/file/d/' + file.getId() + '/view' };
  } finally {
    lock.releaseLock();
  }
}

/** Tra thông tin tệp theo danh sách mã: {id: {n: tên, m: mime, b: bytes, u: link}}. */
function filesInfo_(ids) {
  ids = (ids || []).filter(Boolean).slice(0, 60);
  var out = {};
  if (!ids.length) return out;
  var want = {};
  ids.forEach(function (i) { want[i] = true; });
  readTable_('Files').forEach(function (r) {
    if (want[r.id]) out[r.id] = { n: r.name, m: r.mime, b: Number(r.bytes) || 0, u: 'https://drive.google.com/file/d/' + r.file_id + '/view' };
  });
  return out;
}

/** Xóa dự án; việc/nhật ký/khối giờ thuộc dự án chỉ bị gỡ gắn (project_id = ''), không bị xóa. */
function projectDelete_(p) {
  var id = p && p.id;
  if (!id) throw new Error('Thiếu mã dự án');
  var lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    var moved = 0;
    ['Tasks', 'Journal', 'Knowledge', 'Blocks'].forEach(function (t) {
      var sh = sheet_(t);
      var last = sh.getLastRow();
      if (last < 2) return;
      var ci = SCHEMA[t].indexOf('project_id') + 1;
      var rg = sh.getRange(2, ci, last - 1, 1);
      var vals = rg.getDisplayValues();
      var hit = 0;
      for (var i = 0; i < vals.length; i++) {
        if (vals[i][0] === id) { vals[i][0] = ''; hit++; }
      }
      if (hit) { rg.setValues(vals); moved += hit; }
    });
    var sp = sheet_('Projects');
    var found = findRowByKey_(sp, 'Projects', id);
    if (found) sp.deleteRow(found.index);
    return { ok: true, moved: moved };
  } finally {
    lock.releaseLock();
  }
}

/** Đặt lại thứ tự dự án theo danh sách mã (order = 1..n). */
function projectReorder_(ids) {
  ids = (ids || []).filter(Boolean);
  var lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    var sh = sheet_('Projects');
    var last = sh.getLastRow();
    if (last < 2) return { ok: true, n: 0 };
    var ci = SCHEMA.Projects.indexOf('order') + 1;
    var idv = sh.getRange(2, 1, last - 1, 1).getDisplayValues();
    var rg = sh.getRange(2, ci, last - 1, 1);
    var ov = rg.getDisplayValues();
    var n = 0;
    for (var i = 0; i < idv.length; i++) {
      var pos = ids.indexOf(idv[i][0]);
      if (pos >= 0) { ov[i][0] = String(pos + 1); n++; }
    }
    rg.setNumberFormat('@');
    rg.setValues(ov);
    return { ok: true, n: n };
  } finally {
    lock.releaseLock();
  }
}
