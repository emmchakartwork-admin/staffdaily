``javascript
/**
 * EMMCHAK FORMULATION PVT. LTD. — Google Sheets API for GitHub Pages & PWA.
 * Bind this Apps Script to the target Google Sheet and run setupSpreadsheet() once.
 * Deploy as Web app:
 *   Execute as: Me
 *   Who has access: Anyone
 */
const TAB_HEADERS = {
  Staff: ['ID', 'Name', 'Department', 'Active', 'UpdatedAt'],
  Attendance: ['Date', 'EmployeeID', 'EmployeeName', 'Status', 'Remarks', 'EnteredBy', 'Approved', 'UpdatedAt'],
  PharmaQuotes: ['Date', 'Quote', 'Author'],
  DailyNotes: ['ID', 'Date', 'Note', 'CreatedBy', 'UpdatedAt'],
  WorkTasks: ['ID', 'Title', 'DueDate', 'Status', 'AssignedTo', 'CreatedAt', 'UpdatedAt']
};

function setupSpreadsheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('Open this Apps Script from the target Google Sheet using Extensions > Apps Script.');
  const props = PropertiesService.getScriptProperties();
  props.setProperty('SPREADSHEET_ID', ss.getId());
  if (!props.getProperty('REVISION')) props.setProperty('REVISION', '1');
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
  const params = (e && e.parameter) || {};
  if (params.api === '1') {
    try {
      if (params.check === '1') {
        const props = PropertiesService.getScriptProperties();
        return jsonResponse_({
          ok: true,
          revision: Number(props.getProperty('REVISION') || 1),
          lastSavedAt: props.getProperty('LAST_SAVED_AT') || ''
        }, params.callback);
      }
      return jsonResponse_(getWorkspaceData_(), params.callback);
    } catch (err) {
      return jsonResponse_({ ok: false, error: String(err && err.message ? err.message : err) }, params.callback);
    }
  }
  return ContentService.createTextOutput('Emmchak StaffDaily Sheets API is running. Use ?api=1 for data.')
    .setMimeType(ContentService.MimeType.TEXT);
}

function getWorkspaceData_() {
  const ss = getSpreadsheet_();
  const tz = ss.getSpreadsheetTimeZone();
  ensureTabs_(ss);

  const staff = readObjects_(ss.getSheetByName('Staff')).map(r => ({
    id: String(r.ID || '').trim(),
    name: String(r.Name || '').trim(),
    dept: String(r.Department || '').trim(),
    active: String(r.Active).toLowerCase() !== 'false',
    updatedAt: String(r.UpdatedAt || '')
  })).filter(s => s.id);

  const records = {};
  readObjects_(ss.getSheetByName('Attendance')).forEach(r => {
    const date = dateKey_(r.Date, tz);
    const empId = String(r.EmployeeID || '').trim();
    if (!date || !empId) return;
    records[date] = records[date] || {};
    records[date][empId] = {
      status: String(r.Status || ''),
      remark: String(r.Remarks || ''),
      by: String(r.EnteredBy || ''),
      approved: String(r.Approved).toLowerCase() === 'true',
      updatedAt: String(r.UpdatedAt || ''),
      name: String(r.EmployeeName || '')
    };
  });

  const quotes = readObjects_(ss.getSheetByName('PharmaQuotes')).map(r => ({
    date: dateKey_(r.Date, tz),
    quote: String(r.Quote || ''),
    author: String(r.Author || '')
  })).filter(r => r.quote);

  const notes = readObjects_(ss.getSheetByName('DailyNotes')).map(r => ({
    id: String(r.ID || ''),
    date: dateKey_(r.Date, tz),
    text: String(r.Note || ''),
    createdBy: String(r.CreatedBy || ''),
    updatedAt: String(r.UpdatedAt || '')
  })).filter(n => n.id || n.text);

  const tasks = readObjects_(ss.getSheetByName('WorkTasks')).map(r => ({
    id: String(r.ID || ''),
    title: String(r.Title || ''),
    dueDate: dateKey_(r.DueDate, tz),
    status: String(r.Status || 'Pending'),
    assignedTo: String(r.AssignedTo || ''),
    createdAt: String(r.CreatedAt || ''),
    updatedAt: String(r.UpdatedAt || r.CreatedAt || '')
  })).filter(t => t.id || t.title);

  const props = PropertiesService.getScriptProperties();
  const attendanceCount = Object.keys(records).reduce((n, d) => n + Object.keys(records[d] || {}).length, 0);

  return {
    ok: true,
    staff,
    records,
    quotes,
    notes,
    tasks,
    meta: {
      revision: Number(props.getProperty('REVISION') || 1),
      lastSavedAt: props.getProperty('LAST_SAVED_AT') || '',
      counts: {
        staff: staff.length,
        attendance: attendanceCount,
        quotes: quotes.length,
        notes: notes.length,
        tasks: tasks.length
      }
    }
  };
}

function getWorkspaceData() {
  return getWorkspaceData_();
}

function saveWorkspace(payload) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) {
    return { ok: false, error: 'Another save is in progress. Please try again.' };
  }
  try {
    if (!payload || typeof payload !== 'object') throw new Error('Invalid attendance payload.');
    const ss = getSpreadsheet_();
    ensureTabs_(ss);
    const props = PropertiesService.getScriptProperties();
    const nowIso = new Date().toISOString();

    const current = getWorkspaceData_();

    const staffMap = {};
    (current.staff || []).forEach(s => { if (s.id) staffMap[String(s.id)] = s; });
    (Array.isArray(payload.staff) ? payload.staff : []).forEach(s => {
      const id = String(s.id || '').trim();
      if (!id) return;
      const existing = staffMap[id];
      const incTs = String(s.updatedAt || '');
      const curTs = String((existing && existing.updatedAt) || '');
      if (!existing || !curTs || (incTs && incTs >= curTs)) {
        staffMap[id] = {
          id: id,
          name: String(s.name || ''),
          dept: String(s.dept || ''),
          active: s.active !== false,
          updatedAt: incTs || nowIso
        };
      }
    });
    const mergedStaff = Object.keys(staffMap).map(id => staffMap[id]);
    const staffById = {};
    mergedStaff.forEach(s => { staffById[s.id] = s.name; });

    writeRows_(
      ss.getSheetByName('Staff'),
      mergedStaff.map(s => [s.id, s.name, s.dept, s.active !== false, s.updatedAt || nowIso])
    );

    const mergedRecords = {};
    Object.keys(current.records || {}).forEach(date => {
      mergedRecords[date] = Object.assign({}, current.records[date]);
    });
    const incRecords = payload.records || {};
    Object.keys(incRecords).forEach(date => {
      mergedRecords[date] = mergedRecords[date] || {};
      const day = incRecords[date] || {};
      Object.keys(day).forEach(empId => {
        const inc = day[empId] || {};
        if (!inc.status && !inc.remark && !inc.updatedAt) return;
        const cur = mergedRecords[date][empId];
        const incTs = String(inc.updatedAt || '');
        const curTs = String((cur && cur.updatedAt) || '');
        if (!cur || !curTs || (incTs && incTs >= curTs)) {
          mergedRecords[date][empId] = {
            status: String(inc.status || ''),
            remark: String(inc.remark || ''),
            by: String(inc.by || 'HR'),
            approved: !!inc.approved,
            updatedAt: incTs || nowIso,
            name: staffById[empId] || String(inc.name || (cur && cur.name) || '')
          };
        }
      });
    });

    const attendanceRows = [];
    Object.keys(mergedRecords).sort().forEach(date => {
      const day = mergedRecords[date] || {};
      Object.keys(day).sort().forEach(empId => {
        const r = day[empId] || {};
        if (!r.status && !r.remark) return;
        const empName = staffById[empId] || r.name || '';
        attendanceRows.push([date, empId, empName, r.status || '', r.remark || '', r.by || '', !!r.approved, r.updatedAt || nowIso]);
      });
    });
    writeRows_(ss.getSheetByName('Attendance'), attendanceRows);

    const deletedNoteIds = mergeTombstones_(props, 'DELETED_NOTE_IDS', payload.deletedNoteIds);
    const noteMap = {};
    (current.notes || []).forEach(n => {
      if (n.id && !deletedNoteIds[n.id]) noteMap[n.id] = n;
    });
    (Array.isArray(payload.notes) ? payload.notes : []).forEach(n => {
      const id = String(n.id || '');
      if (!id || deletedNoteIds[id]) return;
      const cur = noteMap[id];
      const incTs = String(n.updatedAt || '');
      const curTs = String((cur && cur.updatedAt) || '');
      if (!cur || !curTs || (incTs && incTs >= curTs)) {
        noteMap[id] = {
          id: id,
          date: String(n.date || ''),
          text: String(n.text || ''),
          createdBy: String(n.createdBy || 'HR'),
          updatedAt: incTs || nowIso
        };
      }
    });
    const mergedNotes = Object.keys(noteMap).map(id => noteMap[id]);
    writeRows_(
      ss.getSheetByName('DailyNotes'),
      mergedNotes.map(n => [n.id, n.date, n.text, n.createdBy || '', n.updatedAt || nowIso])
    );

    const deletedTaskIds = mergeTombstones_(props, 'DELETED_TASK_IDS', payload.deletedTaskIds);
    const taskMap = {};
    (current.tasks || []).forEach(t => {
      if (t.id && !deletedTaskIds[t.id]) taskMap[t.id] = t;
    });
    (Array.isArray(payload.tasks) ? payload.tasks : []).forEach(t => {
      const id = String(t.id || '');
      if (!id || deletedTaskIds[id]) return;
      const cur = taskMap[id];
      const incTs = String(t.updatedAt || t.createdAt || '');
      const curTs = String((cur && (cur.updatedAt || cur.createdAt)) || '');
      if (!cur || !curTs || (incTs && incTs >= curTs)) {
        taskMap[id] = {
          id: id,
          title: String(t.title || ''),
          dueDate: String(t.dueDate || ''),
          status: String(t.status || 'Pending'),
          assignedTo: String(t.assignedTo || ''),
          createdAt: String(t.createdAt || nowIso),
          updatedAt: incTs || nowIso
        };
      }
    });
    const mergedTasks = Object.keys(taskMap).map(id => taskMap[id]);
    writeRows_(
      ss.getSheetByName('WorkTasks'),
      mergedTasks.map(t => [t.id, t.title, t.dueDate, t.status, t.assignedTo, t.createdAt, t.updatedAt])
    );

    const mergedQuotes = (current.quotes && current.quotes.length) ? current.quotes : (Array.isArray(payload.quotes) ? payload.quotes : []);
    if (mergedQuotes.length) {
      writeRows_(
        ss.getSheetByName('PharmaQuotes'),
        mergedQuotes.map(q => [q.date || '', q.quote || '', q.author || ''])
      );
    }

    const nextRev = Number(props.getProperty('REVISION') || 1) + 1;
    props.setProperty('REVISION', String(nextRev));
    props.setProperty('LAST_SAVED_AT', nowIso);
    SpreadsheetApp.flush();

    const freshWorkspace = getWorkspaceData_();
    return {
      ok: true,
      savedAt: nowIso,
      revision: nextRev,
      counts: freshWorkspace.meta.counts,
      workspace: freshWorkspace
    };
  } catch (err) {
    return { ok: false, error: String(err && err.message ? err.message : err) };
  } finally {
    lock.releaseLock();
  }
}

function mergeTombstones_(props, key, incomingIds) {
  let stored = [];
  try { stored = JSON.parse(props.getProperty(key) || '[]'); } catch (e) { stored = []; }
  if (!Array.isArray(stored)) stored = [];
  const incoming = Array.isArray(incomingIds) ? incomingIds.map(String) : [];
  const set = {};
  stored.concat(incoming).forEach(id => { if (id) set[id] = true; });
  const list = Object.keys(set).slice(-250);
  props.setProperty(key, JSON.stringify(list));
  const map = {};
  list.forEach(id => { map[id] = true; });
  return map;
}

function doPost(e) {
  try {
    const raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    const payload = JSON.parse(raw);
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
    if (name === 'Staff' && sh.getLastRow() <= 1) {
      const now = new Date().toISOString();
      sh.getRange(2, 1, 6, 5).setValues([
        ['EMP2601', 'DHARMENDRA', 'Administration', true, now],
        ['EMP2602', 'AARON', 'Accounts', true, now],
        ['EMP2604', 'TAMIZH', 'Quality', true, now],
        ['EMP2605', 'ARAVINDH', 'Sales', true, now],
        ['EMP2606', 'PAVITHRA', 'HR', true, now],
        ['EMP2608', 'PRAVEEN', 'Administration', true, now]
      ]);
    }
  });
}

function readObjects_(sheet) {
  const values = sheet.getDataRange().getValues();
  if (values.length < 2) return [];
  const headers = values[0].map(String);
  return values.slice(1).filter(row => row.some(v => v !== '')).map(row => {
    const obj = {};
    headers.forEach((h, i) => { obj[h] = row[i]; });
    return obj;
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

function dateKey_(value, tz) {
  if (!value) return '';
  if (Object.prototype.toString.call(value) === '[object Date]') {
    return Utilities.formatDate(value, tz || Session.getScriptTimeZone(), 'yyyy-MM-dd');
  }
  const s = String(value);
  return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : s;
}

function jsonResponse_(obj, callback) {
  const json = JSON.stringify(obj);
  if (callback && /^[A-Za-z_$][0-9A-Za-z_$]*$/.test(callback)) {
    return ContentService.createTextOutput(callback + '(' + json + ');')
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return ContentService.createTextOutput(json).setMimeType(ContentService.MimeType.JSON);
}

function json_(obj) {
  return jsonResponse_(obj, '');
}
```
