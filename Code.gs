/**
 * EMMCHAK FORMULATION PVT. LTD. — Google Sheets API for the GitHub Pages portal.
 * Bind this Apps Script to the target Google Sheet and run setupSpreadsheet() once.
 * Deploy as Web app: Execute as Me; grant access appropriate for your staff.
 */
const TAB_HEADERS = {
  Staff: ['ID', 'Name', 'Department', 'Active'],
  Attendance: ['Date', 'EmployeeID', 'EmployeeName', 'Status', 'Remarks', 'EnteredBy', 'Approved', 'UpdatedAt'],
  PharmaQuotes: ['Date', 'Quote', 'Author'],
  DailyNotes: ['ID', 'Date', 'Note', 'CreatedBy'],
  WorkTasks: ['ID', 'Title', 'DueDate', 'Status', 'AssignedTo', 'CreatedAt']
};

function setupSpreadsheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('Open this Apps Script from the target Google Sheet using Extensions > Apps Script.');
  PropertiesService.getScriptProperties().setProperty('SPREADSHEET_ID', ss.getId());
  ensureTabs_(ss);
  return 'Connected to spreadsheet: ' + ss.getName();
}

function getSpreadsheet_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('SPREADSHEET_ID');
  if (id) return SpreadsheetApp.openById(id);
  const active = SpreadsheetApp.getActiveSpreadsheet();
  if (!active) throw new Error('Spreadsheet not configured. Open Apps Script from your Google Sheet and run setupSpreadsheet() once.');
  props.setProperty('SPREADSHEET_ID', active.getId());
  return active;
}

function doGet(e) {
  if (e && e.parameter && e.parameter.api === '1') {
    try { return jsonResponse_(getWorkspaceData_(), e.parameter.callback); }
    catch (err) { return jsonResponse_({ ok: false, error: String(err && err.message ? err.message : err) }, e.parameter.callback); }
  }
  return ContentService.createTextOutput('Emmchak StaffDaily Sheets API is running. Use ?api=1 for a data connection test.')
    .setMimeType(ContentService.MimeType.TEXT);
}

function getWorkspaceData_() {
  const ss = getSpreadsheet_();
  ensureTabs_(ss);
  const staff = readObjects_(ss.getSheetByName('Staff')).map(r => ({
    id: String(r.ID || ''), name: String(r.Name || ''),
    dept: String(r.Department || ''), active: String(r.Active).toLowerCase() !== 'false'
  })).filter(s => s.id);
  const records = {};
  readObjects_(ss.getSheetByName('Attendance')).forEach(r => {
    const date = dateKey_(r.Date);
    if (!date || !r.EmployeeID) return;
    records[date] = records[date] || {};
    records[date][String(r.EmployeeID)] = {
      status: String(r.Status || ''), remark: String(r.Remarks || ''),
      by: String(r.EnteredBy || ''), approved: String(r.Approved).toLowerCase() === 'true',
      updatedAt: String(r.UpdatedAt || '')
    };
  });
  const quotes = readObjects_(ss.getSheetByName('PharmaQuotes')).map(r => ({
    date: dateKey_(r.Date), quote: String(r.Quote || ''), author: String(r.Author || '')
  })).filter(r => r.quote);
  const notes = readObjects_(ss.getSheetByName('DailyNotes')).map(r => ({
    id: String(r.ID || ''), date: dateKey_(r.Date), text: String(r.Note || ''), createdBy: String(r.CreatedBy || '')
  }));
  const tasks = readObjects_(ss.getSheetByName('WorkTasks')).map(r => ({
    id: String(r.ID || ''), title: String(r.Title || ''), dueDate: dateKey_(r.DueDate),
    status: String(r.Status || 'Pending'), assignedTo: String(r.AssignedTo || ''), createdAt: String(r.CreatedAt || '')
  }));
  const props = PropertiesService.getScriptProperties();
  const attendanceCount = Object.keys(records).reduce((n, date) => n + Object.keys(records[date] || {}).length, 0);
  return { staff, records, quotes, notes, tasks, meta: { lastSavedAt: props.getProperty('LAST_SAVED_AT') || '', counts: { staff: staff.length, attendance: attendanceCount, quotes: quotes.length, notes: notes.length, tasks: tasks.length } } };
}

function doGetData_() { return getWorkspaceData_(); }

/** Called by the browser through google.script.run. */
function getWorkspaceData() {
  return getWorkspaceData_();
}

/** Save all dashboard data to the bound Google spreadsheet. */
function saveWorkspace(payload) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { ok: false, error: 'Another save is in progress. Please try again.' };
  try {
    if (!payload || typeof payload !== 'object') throw new Error('Invalid attendance data.');
    const ss = getSpreadsheet_();
    ensureTabs_(ss);
    const staff = Array.isArray(payload.staff) ? payload.staff : [];
    const staffById = {};
    staff.forEach(s => { staffById[String(s.id)] = String(s.name || ''); });
    writeRows_(ss.getSheetByName('Staff'), staff.map(s => [s.id || '', s.name || '', s.dept || '', s.active !== false]));
    const attendanceRows = [];
    Object.keys(payload.records || {}).sort().forEach(date => {
      const day = payload.records[date] || {};
      Object.keys(day).forEach(id => {
        const r = day[id] || {};
        if (!r.status && !r.remark) return;
        attendanceRows.push([date, id, staffById[id] || '', r.status || '', r.remark || '', r.by || '', !!r.approved, r.updatedAt || new Date().toISOString()]);
      });
    });
    writeRows_(ss.getSheetByName('Attendance'), attendanceRows);
    writeRows_(ss.getSheetByName('PharmaQuotes'), (payload.quotes || []).map(q => [q.date || '', q.quote || '', q.author || '']));
    writeRows_(ss.getSheetByName('DailyNotes'), (payload.notes || []).map(n => [n.id || '', n.date || '', n.text || '', n.createdBy || '']));
    writeRows_(ss.getSheetByName('WorkTasks'), (payload.tasks || []).map(t => [t.id || '', t.title || '', t.dueDate || '', t.status || 'Pending', t.assignedTo || '', t.createdAt || '']));
    const savedAt = new Date().toISOString();
    PropertiesService.getScriptProperties().setProperty('LAST_SAVED_AT', savedAt);
    SpreadsheetApp.flush();
    return { ok: true, savedAt: savedAt, counts: { staff: staff.length, attendance: attendanceRows.length, quotes: (payload.quotes || []).length, notes: (payload.notes || []).length, tasks: (payload.tasks || []).length } };
  } catch (err) {
    return { ok: false, error: String(err && err.message ? err.message : err) };
  } finally {
    lock.releaseLock();
  }
}

/** Optional compatibility endpoint for external clients. */
function doPost(e) {
  try {
    const payload = JSON.parse(e && e.postData && e.postData.contents ? e.postData.contents : '{}');
    return json_(saveWorkspace(payload));
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

function ensureTabs_(ss) {
  Object.keys(TAB_HEADERS).forEach(name => {
    let sh = ss.getSheetByName(name);
    if (!sh) sh = ss.insertSheet(name);
    if (sh.getLastRow() === 0) {
      sh.appendRow(TAB_HEADERS[name]);
    }
    // A Staff tab may already contain its header row but no employee records.
    // Seed the initial roster in that case as well; never overwrite existing staff.
    if (name === 'Staff' && sh.getLastRow() <= 1) {
      sh.getRange(2, 1, 6, 4).setValues([
        ['EMP2601', 'DHARMENDRA', 'Administration', true],
        ['EMP2602', 'AARON', 'Accounts', true],
        ['EMP2604', 'TAMIZH', 'Quality', true],
        ['EMP2605', 'ARAVINDH', 'Sales', true],
        ['EMP2606', 'PAVITHRA', 'HR', true],
        ['EMP2608', 'PRAVEEN', 'Administration', true]
      ]);
    }
  });
}

function readObjects_(sheet) {
  const values = sheet.getDataRange().getValues();
  if (values.length < 2) return [];
  const headers = values[0].map(String);
  return values.slice(1).filter(row => row.some(v => v !== '')).map(row => {
    const obj = {}; headers.forEach((h, i) => obj[h] = row[i]); return obj;
  });
}

function writeRows_(sheet, rows) {
  const headers = TAB_HEADERS[sheet.getName()];
  sheet.clearContents();
  sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold').setBackground('#dce8f5');
  sheet.setFrozenRows(1);
  if (rows.length) sheet.getRange(2, 1, rows.length, headers.length).setValues(rows);
  sheet.autoResizeColumns(1, headers.length);
}

function dateKey_(value) {
  if (!value) return '';
  if (Object.prototype.toString.call(value) === '[object Date]') {
    return Utilities.formatDate(value, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  }
  const s = String(value);
  return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : s;
}

function jsonResponse_(obj, callback) {
  const json = JSON.stringify(obj);
  // GitHub Pages reads data through JSONP because Apps Script ContentService
  // responses are redirected and do not provide dependable browser CORS headers.
  if (callback && /^[A-Za-z_$][0-9A-Za-z_$]*$/.test(callback)) {
    return ContentService.createTextOutput(callback + '(' + json + ');')
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return ContentService.createTextOutput(json).setMimeType(ContentService.MimeType.JSON);
}

function json_(obj) {
  return jsonResponse_(obj, '');
}
