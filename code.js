const DEFAULT_GAS_URL = '';

const STORAGE_KEYS = {
  URL: 'staffdaily_gas_url_v1',
  CACHE: 'staffdaily_workspace_cache_v2'
};

const DEFAULT_QUOTES = [
  { quote: 'Quality is never an accident; every formulation and every day on the floor carries a patient’s trust.', author: 'Pharmaceutical Excellence' },
  { quote: 'Precision in process, care in people, and consistency in action build medicines the world relies on.', author: 'Emmchak Quality Culture' },
  { quote: 'Behind every safe batch is a disciplined team showing up with integrity.', author: 'GMP Daily Reminder' },
  { quote: 'Healthcare begins long before the pharmacy shelf—it starts with dedicated hands and clear standards.', author: 'Pharma Leadership' },
  { quote: 'Small daily improvements in documentation and teamwork create lasting reliability.', author: 'Continuous Improvement' }
];

const DEFAULT_STAFF = [
  { id: 'EMP2601', name: 'DHARMENDRA', dept: 'Administration', active: true, updatedAt: '' },
  { id: 'EMP2602', name: 'AARON', dept: 'Accounts', active: true, updatedAt: '' },
  { id: 'EMP2604', name: 'TAMIZH', dept: 'Quality', active: true, updatedAt: '' },
  { id: 'EMP2605', name: 'ARAVINDH', dept: 'Sales', active: true, updatedAt: '' },
  { id: 'EMP2606', name: 'PAVITHRA', dept: 'HR', active: true, updatedAt: '' },
  { id: 'EMP2608', name: 'PRAVEEN', dept: 'Administration', active: true, updatedAt: '' }
];

let state = {
  staff: [],
  records: {},
  quotes: [],
  notes: [],
  tasks: [],
  deletedNoteIds: [],
  deletedTaskIds: [],
  revision: 0,
  lastSavedAt: '',
  pendingSync: false,
  unlockedDate: null,
  dirtyAttendance: false
};

let calYear = new Date().getFullYear();
let calMonth = new Date().getMonth();
let selectedCalDate = localDateKey(new Date());
let pollCount = 0;
let syncInFlight = false;

function localDateKey(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function localMonthKey(d = new Date()) {
  return localDateKey(d).slice(0, 7);
}

function esc(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function initials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'ST';
  return parts.slice(0, 2).map(p => p[0].toUpperCase()).join('');
}

function formatReadableDate(dateStr) {
  if (!dateStr) return '';
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' });
}

function toast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove('show'), 3200);
}

function getGasUrl() {
  const saved = (localStorage.getItem(STORAGE_KEYS.URL) || '').trim();
  return saved || DEFAULT_GAS_URL.trim();
}

function setGasUrl(url) {
  const clean = String(url || '').trim();
  if (clean) localStorage.setItem(STORAGE_KEYS.URL, clean);
  else localStorage.removeItem(STORAGE_KEYS.URL);
}

function absorbShareUrlParam() {
  try {
    const params = new URLSearchParams(window.location.search);
    const paramUrl = (params.get('sheetUrl') || params.get('apiUrl') || '').trim();
    if (paramUrl && /^https:\/\/script\.google\.com\//i.test(paramUrl)) {
      setGasUrl(paramUrl);
      params.delete('sheetUrl');
      params.delete('apiUrl');
      const nextSearch = params.toString();
      const nextUrl = window.location.pathname + (nextSearch ? '?' + nextSearch : '') + window.location.hash;
      window.history.replaceState({}, '', nextUrl);
      toast('Connected to shared Google Sheet URL.');
    }
  } catch (e) {
    console.warn('URL param parse skipped', e);
  }
}

function loadLocalCache() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.CACHE);
    if (!raw) {
      state.staff = DEFAULT_STAFF.map(s => ({ ...s }));
      return;
    }
    const parsed = JSON.parse(raw);
    state.staff = Array.isArray(parsed.staff) && parsed.staff.length ? parsed.staff : DEFAULT_STAFF.map(s => ({ ...s }));
    state.records = parsed.records || {};
    state.quotes = Array.isArray(parsed.quotes) ? parsed.quotes : [];
    state.notes = Array.isArray(parsed.notes) ? parsed.notes : [];
    state.tasks = Array.isArray(parsed.tasks) ? parsed.tasks : [];
    state.deletedNoteIds = Array.isArray(parsed.deletedNoteIds) ? parsed.deletedNoteIds : [];
    state.deletedTaskIds = Array.isArray(parsed.deletedTaskIds) ? parsed.deletedTaskIds : [];
    state.revision = Number(parsed.revision || 0);
    state.lastSavedAt = parsed.lastSavedAt || '';
    state.pendingSync = !!parsed.pendingSync;
  } catch (e) {
    state.staff = DEFAULT_STAFF.map(s => ({ ...s }));
  }
}

function saveLocalCache() {
  try {
    localStorage.setItem(STORAGE_KEYS.CACHE, JSON.stringify({
      staff: state.staff,
      records: state.records,
      quotes: state.quotes,
      notes: state.notes,
      tasks: state.tasks,
      deletedNoteIds: state.deletedNoteIds,
      deletedTaskIds: state.deletedTaskIds,
      revision: state.revision,
      lastSavedAt: state.lastSavedAt,
      pendingSync: state.pendingSync
    }));
  } catch (e) {
    console.warn('Local cache save failed', e);
  }
}

function setSyncStatus(mode, msg) {
  const badge = document.getElementById('syncBadge');
  const msgEl = document.getElementById('syncMessage');
  const infoEl = document.getElementById('lastSyncInfo');
  if (badge) {
    badge.className = 'pill ' + (
      mode === 'ok' ? 'p-present' :
      mode === 'syncing' ? 'p-pending' :
      mode === 'pending' ? 'p-half' : 'p-absent'
    );
    badge.textContent =
      mode === 'ok' ? 'Connected · Synced' :
      mode === 'syncing' ? 'Syncing…' :
      mode === 'pending' ? 'Pending sync' :
      mode === 'unconfigured' ? 'Not connected' : 'Sync error';
  }
  if (msgEl && msg) msgEl.textContent = msg;
  if (infoEl) {
    infoEl.textContent = state.lastSavedAt
      ? `Server Rev #${state.revision} · Last saved ${new Date(state.lastSavedAt).toLocaleString('en-IN')}`
      : 'Not synced with server yet.';
  }
}

function jsonpRequest(url) {
  return new Promise((resolve, reject) => {
    const cb = '__staffdaily_cb_' + Date.now() + '_' + Math.floor(Math.random() * 10000);
    const script = document.createElement('script');
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error('Server request timed out. Check Web App access ("Anyone").'));
    }, 15000);

    function cleanup() {
      clearTimeout(timer);
      delete window[cb];
      if (script.parentNode) script.parentNode.removeChild(script);
    }

    window[cb] = data => {
      cleanup();
      resolve(data);
    };
    script.onerror = () => {
      cleanup();
      reject(new Error('Unable to reach Google Apps Script. Verify URL and "Anyone" access.'));
    };
    const sep = url.includes('?') ? '&' : '?';
    script.src = `${url}${sep}callback=${cb}&_=${Date.now()}`;
    document.head.appendChild(script);
  });
}

async function apiGet(params) {
  const base = getGasUrl();
  if (!base) throw new Error('No Google Apps Script Web App URL configured.');
  const qs = new URLSearchParams({ ...params, _: String(Date.now()) }).toString();
  const fullUrl = `${base}${base.includes('?') ? '&' : '?'}${qs}`;

  try {
    const res = await fetch(fullUrl, { method: 'GET', cache: 'no-store', redirect: 'follow' });
    const text = await res.text();
    if (text.trim().startsWith('<')) {
      throw new Error('Apps Script returned a Google login page. Redeploy Code.gs Web App with "Who has access: Anyone".');
    }
    return JSON.parse(text);
  } catch (err) {
    if (err && String(err.message || '').includes('login page')) throw err;
    return await jsonpRequest(fullUrl);
  }
}

async function apiPost(payload) {
  const base = getGasUrl();
  if (!base) throw new Error('No Google Apps Script Web App URL configured.');
  const res = await fetch(base, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(payload),
    redirect: 'follow'
  });
  const text = await res.text();
  if (text.trim().startsWith('<')) {
    throw new Error('Apps Script returned HTML/login page. Redeploy Code.gs Web App with "Who has access: Anyone".');
  }
  const data = JSON.parse(text);
  if (!data || data.ok === false) {
    throw new Error((data && data.error) || 'Server rejected save.');
  }
  return data;
}

function applyServerWorkspace(data) {
  if (!data || data.ok === false) return;
  if (Array.isArray(data.staff) && data.staff.length) state.staff = data.staff;
  state.records = data.records || {};
  state.quotes = Array.isArray(data.quotes) ? data.quotes : [];
  state.notes = Array.isArray(data.notes) ? data.notes : [];
  state.tasks = Array.isArray(data.tasks) ? data.tasks : [];
  state.deletedNoteIds = [];
  state.deletedTaskIds = [];
  state.revision = Number((data.meta && data.meta.revision) || data.revision || state.revision || 1);
  state.lastSavedAt = (data.meta && data.meta.lastSavedAt) || data.savedAt || new Date().toISOString();
  state.pendingSync = false;
  saveLocalCache();
}

async function pushWorkspace(toastMsg) {
  state.pendingSync = true;
  saveLocalCache();

  const url = getGasUrl();
  if (!url) {
    setSyncStatus('unconfigured', 'Saved locally only. Configure Web App URL in Settings to sync across systems.');
    return false;
  }

  setSyncStatus('syncing', 'Saving changes to Google Sheets…');
  try {
    const res = await apiPost({
      staff: state.staff,
      records: state.records,
      quotes: state.quotes,
      notes: state.notes,
      tasks: state.tasks,
      deletedNoteIds: state.deletedNoteIds,
      deletedTaskIds: state.deletedTaskIds
    });

    if (res.workspace) {
      applyServerWorkspace(res.workspace);
    } else {
      state.revision = Number(res.revision || state.revision + 1);
      state.lastSavedAt = res.savedAt || new Date().toISOString();
      state.deletedNoteIds = [];
      state.deletedTaskIds = [];
      state.pendingSync = false;
      saveLocalCache();
    }

    setSyncStatus('ok', `Synced to Google Sheets (Rev #${state.revision}).`);
    renderAllActive();
    if (toastMsg) toast(toastMsg);
    return true;
  } catch (err) {
    console.error('Push failed:', err);
    setSyncStatus('pending', 'Saved locally; server sync pending: ' + err.message);
    toast('Saved on this device; server sync pending.');
    return false;
  }
}

async function syncSheets(opts = {}) {
  const silent = !!opts.silent;
  const url = getGasUrl();
  if (!url) {
    setSyncStatus('unconfigured', 'Enter your Apps Script Web App URL to connect.');
    if (!silent) toast('Configure Google Apps Script URL in Settings first.');
    return;
  }
  if (syncInFlight) return;
  syncInFlight = true;

  try {
    if (state.pendingSync) {
      await pushWorkspace(silent ? '' : 'Local pending edits synced with server.');
      return;
    }

    if (!silent) setSyncStatus('syncing', 'Fetching latest server data…');
    const data = await apiGet({ api: '1' });
    if (!data || data.ok === false) {
      throw new Error((data && data.error) || 'Failed to read workspace data.');
    }

    const incomingRev = Number((data.meta && data.meta.revision) || 0);
    const changed = incomingRev !== state.revision || (data.meta && data.meta.lastSavedAt) !== state.lastSavedAt;

    if (state.dirtyAttendance) {
      if (changed) toast('Another system updated the sheet. Save or lock attendance to refresh.');
      setSyncStatus('ok', `Connected (Rev #${incomingRev}) · Draft edit open`);
      return;
    }

    applyServerWorkspace(data);
    setSyncStatus('ok', `Synced with Google Sheets (Rev #${state.revision}).`);
    renderAllActive();
    if (!silent) toast('Data refreshed from server.');
    else if (changed) toast('Updated from server.');
  } catch (err) {
    console.error('Sync error:', err);
    setSyncStatus('error', err.message || 'Unable to sync with server.');
    if (!silent) toast(err.message || 'Server sync failed.');
  } finally {
    syncInFlight = false;
  }
}

async function pollServer() {
  const url = getGasUrl();
  if (!url || !navigator.onLine || document.visibilityState !== 'visible' || syncInFlight) return;
  if (state.pendingSync) {
    await syncSheets({ silent: true });
    return;
  }
  pollCount += 1;
  if (pollCount % 3 === 0 || !state.revision) {
    await syncSheets({ silent: true });
    return;
  }
  try {
    const check = await apiGet({ api: '1', check: '1' });
    if (check && check.ok) {
      const serverRev = Number(check.revision || 0);
      if (serverRev !== state.revision || (check.lastSavedAt && check.lastSavedAt !== state.lastSavedAt)) {
        await syncSheets({ silent: true });
      }
    }
  } catch (e) {}
}

function go(page) {
  document.querySelectorAll('.page').forEach(p => p.classList.toggle('active', p.id === page));
  document.querySelectorAll('.nav button[data-page]').forEach(b => b.classList.toggle('active', b.dataset.page === page));
  const titles = {
    dashboard: 'Dashboard',
    attendance: 'Update Attendance',
    monthly: 'Monthly View',
    staff: 'Staff Directory',
    reports: 'Reports & Print',
    settings: 'Settings & Sync'
  };
  const crumb = document.getElementById('crumb');
  if (crumb) crumb.textContent = titles[page] || page;

  if (page === 'dashboard') renderDashboard();
  if (page === 'attendance') renderAttendance();
  if (page === 'monthly') renderMonthly();
  if (page === 'staff') renderStaff();
  if (page === 'settings') renderSettings();
}

function updateClock() {
  const now = new Date();
  const s = now.getSeconds();
  const m = now.getMinutes();
  const h = now.getHours() % 12;
  const sDeg = s * 6;
  const mDeg = m * 6 + s * 0.1;
  const hDeg = h * 30 + m * 0.5;

  const hh = document.getElementById('hourHand');
  const mh = document.getElementById('minuteHand');
  const sh = document.getElementById('secondHand');
  if (hh) hh.style.transform = `rotate(${hDeg}deg)`;
  if (mh) mh.style.transform = `rotate(${mDeg}deg)`;
  if (sh) sh.style.transform = `rotate(${sDeg}deg)`;

  const clockEl = document.getElementById('clock');
  const dateEl = document.getElementById('todayline');
  if (clockEl) clockEl.textContent = now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  if (dateEl) dateEl.textContent = now.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

function renderQuote() {
  const today = localDateKey(new Date());
  const list = state.quotes.length ? state.quotes : DEFAULT_QUOTES;
  const exact = state.quotes.find(q => q.date === today);
  const dayIndex = Math.floor(Date.now() / 86400000) % list.length;
  const picked = exact || list[dayIndex] || DEFAULT_QUOTES[0];
  const qEl = document.getElementById('dailyQuote');
  const aEl = document.getElementById('quoteAuthor');
  if (qEl) qEl.textContent = `“${picked.quote}”`;
  if (aEl) aEl.textContent = picked.author || 'Daily pharmaceutical quote';
}

function shiftCalendar(delta) {
  calMonth += delta;
  if (calMonth < 0) { calMonth = 11; calYear -= 1; }
  if (calMonth > 11) { calMonth = 0; calYear += 1; }
  renderCalendar();
}

function selectCalendarDate(dateKey) {
  selectedCalDate = dateKey;
  renderCalendar();
  renderNotes();
}

function renderCalendar() {
  const label = document.getElementById('calendarLabel');
  const grid = document.getElementById('calendarGrid');
  const selText = document.getElementById('calendarSelected');
  if (!grid || !label) return;

  const first = new Date(calYear, calMonth, 1);
  label.textContent = first.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });

  const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
  const startDow = first.getDay();
  const todayKey = localDateKey(new Date());
  const noteDates = new Set(state.notes.map(n => n.date));

  let html = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => `<span>${d}</span>`).join('');
  for (let i = 0; i < startDow; i++) html += '<span></span>';
  for (let d = 1; d <= daysInMonth; d++) {
    const key = `${calYear}-${String(calMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const cls = [
      key === todayKey ? 'today' : '',
      key === selectedCalDate ? 'selected' : '',
      noteDates.has(key) ? 'has-note' : ''
    ].filter(Boolean).join(' ');
    html += `<button type="button" class="${cls}" onclick="selectCalendarDate('${key}')">${d}</button>`;
  }
  grid.innerHTML = html;
  if (selText) selText.textContent = `Selected: ${formatReadableDate(selectedCalDate)}`;
}

function renderNotes() {
  const listEl = document.getElementById('noteList');
  const lbl = document.getElementById('noteDateLabel');
  if (!listEl) return;
  const todayKey = localDateKey(new Date());
  if (lbl) lbl.textContent = selectedCalDate === todayKey ? 'Today' : formatReadableDate(selectedCalDate);

  const items = state.notes.filter(n => n.date === selectedCalDate);
  if (!items.length) {
    listEl.innerHTML = '<div style="color:var(--muted);font-size:11px;padding:8px 0">No notes for this date.</div>';
    return;
  }
  listEl.innerHTML = items.map(n => `
    <div class="note-item">
      <span>${esc(n.text)}<small>${esc(n.createdBy || 'HR')}</small></span>
      <button type="button" title="Delete note" onclick="deleteNote('${esc(n.id)}')">✕</button>
    </div>
  `).join('');
}

async function addNote() {
  const input = document.getElementById('noteInput');
  const text = (input && input.value || '').trim();
  if (!text) return;
  const now = new Date().toISOString();
  state.notes.push({
    id: 'NOTE_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
    date: selectedCalDate,
    text,
    createdBy: 'HR',
    updatedAt: now
  });
  input.value = '';
  renderCalendar();
  renderNotes();
  await pushWorkspace('Note added & synced.');
}

async function deleteNote(id) {
  state.notes = state.notes.filter(n => n.id !== id);
  if (!state.deletedNoteIds.includes(id)) state.deletedNoteIds.push(id);
  renderCalendar();
  renderNotes();
  await pushWorkspace('Note deleted & synced.');
}

function renderTasks() {
  const listEl = document.getElementById('taskList');
  const countEl = document.getElementById('taskCount');
  if (!listEl) return;

  const doneCount = state.tasks.filter(t => t.status === 'Done').length;
  if (countEl) countEl.textContent = `${doneCount}/${state.tasks.length} done`;

  if (!state.tasks.length) {
    listEl.innerHTML = '<div style="color:var(--muted);font-size:11px;padding:8px 0">No work activities added yet.</div>';
    return;
  }
  listEl.innerHTML = state.tasks.map(t => {
    const isDone = t.status === 'Done';
    return `
      <div class="task-item ${isDone ? 'done' : ''}">
        <input type="checkbox" ${isDone ? 'checked' : ''} onchange="toggleTask('${esc(t.id)}')">
        <span>${esc(t.title)}<small>${esc(t.dueDate || '')}</small></span>
        <button type="button" title="Delete task" onclick="deleteTask('${esc(t.id)}')">✕</button>
      </div>
    `;
  }).join('');
}

async function addTask() {
  const input = document.getElementById('taskInput');
  const title = (input && input.value || '').trim();
  if (!title) return;
  const now = new Date().toISOString();
  state.tasks.push({
    id: 'TASK_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
    title,
    dueDate: selectedCalDate,
    status: 'Pending',
    assignedTo: 'HR',
    createdAt: now,
    updatedAt: now
  });
  input.value = '';
  renderTasks();
  await pushWorkspace('Task added & synced.');
}

async function toggleTask(id) {
  const t = state.tasks.find(x => x.id === id);
  if (!t) return;
  t.status = t.status === 'Done' ? 'Pending' : 'Done';
  t.updatedAt = new Date().toISOString();
  renderTasks();
  await pushWorkspace('Task updated & synced.');
}

async function deleteTask(id) {
  state.tasks = state.tasks.filter(x => x.id !== id);
  if (!state.deletedTaskIds.includes(id)) state.deletedTaskIds.push(id);
  renderTasks();
  await pushWorkspace('Task deleted & synced.');
}

function getActiveStaff() {
  return state.staff.filter(s => s.active !== false);
}

function getAllMonthKeys() {
  const set = new Set([localMonthKey(new Date())]);
  Object.keys(state.records || {}).forEach(d => {
    if (/^\d{4}-\d{2}/.test(d)) set.add(d.slice(0, 7));
  });
  return Array.from(set).sort().reverse();
}

function calcStaffMonthPct(empId, monthKey) {
  let present = 0, absent = 0, half = 0, holiday = 0;
  Object.keys(state.records || {}).forEach(date => {
    if (!date.startsWith(monthKey)) return;
    const rec = state.records[date] && state.records[date][empId];
    if (!rec) return;
    if (rec.status === 'Present') present++;
    else if (rec.status === 'Absent') absent++;
    else if (rec.status === 'Half-day') half++;
    else if (rec.status === 'Holiday') holiday++;
  });
  const working = present + absent + half;
  const pct = working > 0 ? Math.round(((present + half * 0.5) / working) * 100) : 0;
  return { present, absent, half, holiday, working, pct };
}

function renderDashboard() {
  renderQuote();
  renderCalendar();
  renderNotes();
  renderTasks();

  const today = localDateKey(new Date());
  const dayRecs = state.records[today] || {};
  const active = getActiveStaff();

  let present = 0, absent = 0, half = 0, holiday = 0;
  const presentList = [];

  const staffIds = new Set(active.map(s => s.id));
  Object.keys(dayRecs).forEach(id => staffIds.add(id));

  staffIds.forEach(id => {
    const r = dayRecs[id];
    if (!r || !r.status) return;
    if (r.status === 'Present') {
      present++;
      const st = state.staff.find(s => s.id === id);
      presentList.push({
        id,
        name: (st && st.name) || r.name || id,
        dept: (st && st.dept) || '—',
        by: r.by || 'HR'
      });
    } else if (r.status === 'Absent') absent++;
    else if (r.status === 'Half-day') half++;
    else if (r.status === 'Holiday') holiday++;
  });

  const setTxt = (id, val) => { const e = document.getElementById(id); if (e) e.textContent = String(val); };
  setTxt('sPresent', present);
  setTxt('sAbsent', absent);
  setTxt('sHalf', half);
  setTxt('sHoliday', holiday);
  setTxt('legendPresent', present);
  setTxt('legendAbsent', absent);
  setTxt('legendHalf', half);
  setTxt('legendHoliday', holiday);
  setTxt('dashDate', formatReadableDate(today));

  const totalMarked = present + absent + half + holiday;
  const workingTotal = present + absent + half;
  const rate = workingTotal > 0 ? Math.round(((present + half * 0.5) / workingTotal) * 100) : 0;
  setTxt('attendanceRate', `${rate}%`);

  const donut = document.querySelector('.donut');
  if (donut) {
    if (totalMarked === 0) {
      donut.style.background = '#e5ebf0';
    } else {
      const p1 = (present / totalMarked) * 100;
      const p2 = p1 + (absent / totalMarked) * 100;
      const p3 = p2 + (half / totalMarked) * 100;
      donut.style.background = `conic-gradient(#16845b 0 ${p1}%, #c94b53 ${p1}% ${p2}%, #e3a53a ${p2}% ${p3}%, #aab8c5 ${p3}% 100%)`;
    }
  }

  const monthSel = document.getElementById('dashMonth');
  if (monthSel) {
    const curVal = monthSel.value;
    const months = getAllMonthKeys();
    monthSel.innerHTML = months.map(m => {
      const [y, mo] = m.split('-').map(Number);
      const lbl = new Date(y, mo - 1, 1).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
      return `<option value="${m}">${lbl}</option>`;
    }).join('');
    monthSel.value = months.includes(curVal) ? curVal : months[0];
  }

  const chosenMonth = (monthSel && monthSel.value) || localMonthKey(new Date());
  const barsEl = document.getElementById('staffBars');
  if (barsEl) {
    barsEl.innerHTML = active.length
      ? active.map(s => {
          const stats = calcStaffMonthPct(s.id, chosenMonth);
          return `
            <div class="baritem">
              <span title="${esc(s.name)}" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(s.name)}</span>
              <div class="bartrack"><span style="width:${stats.pct}%"></span></div>
              <b style="text-align:right;color:var(--navy)">${stats.pct}%</b>
            </div>
          `;
        }).join('')
      : '<div style="color:var(--muted);font-size:11px">No active staff.</div>';
  }

  const recentEl = document.getElementById('recentRows');
  if (recentEl) {
    recentEl.innerHTML = presentList.length
      ? presentList.map(p => `
          <tr>
            <td><div class="staff"><div class="initial">${esc(initials(p.name))}</div><div><b>${esc(p.name)}</b></div></div></td>
            <td>${esc(p.id)}</td>
            <td>${esc(p.dept)}</td>
            <td><span class="pill p-present">${esc(p.by)}</span></td>
          </tr>
        `).join('')
      : '<tr><td colspan="4" class="empty">No staff marked Present for today yet.</td></tr>';
  }
}

function isUnlockedFor(dateKey) {
  return state.unlockedDate === dateKey;
}

function unlock() {
  const dateKey = document.getElementById('attDate').value || localDateKey(new Date());
  if (state.unlockedDate === dateKey) {
    state.unlockedDate = null;
    state.dirtyAttendance = false;
  } else {
    state.unlockedDate = dateKey;
  }
  renderAttendance();
}

function setStatus(empId, status) {
  const dateKey = document.getElementById('attDate').value;
  if (!isUnlockedFor(dateKey)) {
    toast('Select "Edit attendance" first.');
    return;
  }
  state.records[dateKey] = state.records[dateKey] || {};
  const existing = state.records[dateKey][empId] || {};
  const st = state.staff.find(s => s.id === empId);
  state.records[dateKey][empId] = {
    ...existing,
    status,
    by: existing.by || 'HR',
    approved: false,
    updatedAt: new Date().toISOString(),
    name: (st && st.name) || existing.name || ''
  };
  state.dirtyAttendance = true;
  renderAttendance();
}

function setRemark(empId, remark) {
  const dateKey = document.getElementById('attDate').value;
  if (!isUnlockedFor(dateKey)) return;
  state.records[dateKey] = state.records[dateKey] || {};
  const existing = state.records[dateKey][empId] || {};
  const st = state.staff.find(s => s.id === empId);
  state.records[dateKey][empId] = {
    ...existing,
    remark,
    by: existing.by || 'HR',
    approved: false,
    updatedAt: new Date().toISOString(),
    name: (st && st.name) || existing.name || ''
  };
  state.dirtyAttendance = true;
}

function markAll(status) {
  const dateKey = document.getElementById('attDate').value;
  if (!isUnlockedFor(dateKey)) {
    toast('Click "Edit attendance" first to unlock.');
    return;
  }
  state.records[dateKey] = state.records[dateKey] || {};
  const now = new Date().toISOString();
  getActiveStaff().forEach(s => {
    const existing = state.records[dateKey][s.id] || {};
    state.records[dateKey][s.id] = {
      ...existing,
      status,
      by: 'HR',
      approved: false,
      updatedAt: now,
      name: s.name
    };
  });
  state.dirtyAttendance = true;
  renderAttendance();
}

async function saveAttendance() {
  const dateKey = document.getElementById('attDate').value;
  state.unlockedDate = null;
  state.dirtyAttendance = false;
  renderAttendance();
  await pushWorkspace(`Attendance saved & synced for ${formatReadableDate(dateKey)}.`);
}

async function approveAttendance() {
  const dateKey = document.getElementById('attDate').value;
  const day = state.records[dateKey] || {};
  const now = new Date().toISOString();
  let count = 0;
  Object.keys(day).forEach(id => {
    if (day[id] && (day[id].status || day[id].remark)) {
      day[id].approved = true;
      day[id].updatedAt = now;
      count++;
    }
  });
  if (!count) {
    toast('No attendance records saved for this date.');
    return;
  }
  renderAttendance();
  await pushWorkspace(`Attendance approved & synced for ${formatReadableDate(dateKey)}.`);
}

function renderAttendance() {
  const dateEl = document.getElementById('attDate');
  if (!dateEl) return;
  if (!dateEl.value) dateEl.value = localDateKey(new Date());
  const dateKey = dateEl.value;
  const unlocked = isUnlockedFor(dateKey);

  const lockBadge = document.getElementById('lockStatus');
  const unlockBtn = document.getElementById('unlockBtn');
  const saveBtn = document.getElementById('saveBtn');
  if (lockBadge) {
    lockBadge.textContent = unlocked ? 'Unlocked' : 'Locked';
    lockBadge.className = 'pill ' + (unlocked ? 'p-present' : 'p-pending');
  }
  if (unlockBtn) unlockBtn.textContent = unlocked ? '🔒 Lock editing' : '✎ Edit attendance';
  if (saveBtn) saveBtn.disabled = !unlocked;

  const q = (document.getElementById('attSearch')?.value || '').trim().toLowerCase();
  const dept = document.getElementById('attFilter')?.value || '';
  const dayRecs = state.records[dateKey] || {};

  const list = state.staff.filter(s => s.active !== false || dayRecs[s.id]);
  const filtered = list.filter(s => {
    const matchQ = !q || s.name.toLowerCase().includes(q) || s.id.toLowerCase().includes(q) || s.dept.toLowerCase().includes(q);
    const matchD = !dept || s.dept === dept;
    return matchQ && matchD;
  });

  const tbody = document.getElementById('attendanceRows');
  if (tbody) {
    const statuses = [
      { label: 'Present', cls: 'present' },
      { label: 'Absent', cls: 'absent' },
      { label: 'Holiday', cls: 'holiday' },
      { label: 'Half-day', cls: 'halfday' }
    ];
    tbody.innerHTML = filtered.length ? filtered.map(s => {
      const rec = dayRecs[s.id] || {};
      const st = rec.status || '';
      const buttons = statuses.map(o => `
        <button type="button"
          class="status-3d ${o.cls} ${st === o.label ? 'selected' : ''}"
          ${unlocked ? '' : 'disabled'}
          onclick="setStatus('${esc(s.id)}','${o.label}')">${o.label}</button>
      `).join('');
      return `
        <tr>
          <td><div class="staff"><div class="initial">${esc(initials(s.name))}</div><div><b>${esc(s.name)}</b><small>${esc(s.id)}${s.active === false ? ' · Inactive' : ''}</small></div></div></td>
          <td>${esc(s.dept)}</td>
          <td><div class="status-buttons">${buttons}</div></td>
          <td><input class="remark" placeholder="Remark…" value="${esc(rec.remark || '')}" ${unlocked ? '' : 'disabled'} oninput="setRemark('${esc(s.id)}', this.value)"></td>
          <td>${esc(rec.by || '—')}</td>
        </tr>
      `;
    }).join('') : '<tr><td colspan="5" class="empty">No matching staff found.</td></tr>';
  }

  const foot = document.getElementById('attendanceFoot');
  if (foot) foot.textContent = `${filtered.length} staff shown`;

  const entries = Object.values(dayRecs).filter(r => r && (r.status || r.remark));
  const allApproved = entries.length > 0 && entries.every(r => r.approved === true);
  const appBadge = document.getElementById('approvalBadge');
  const appText = document.getElementById('approvalText');
  const appBtn = document.getElementById('approveBtn');

  if (allApproved) {
    if (appBadge) { appBadge.textContent = 'Approved'; appBadge.className = 'pill p-present'; }
    if (appText) appText.textContent = `Attendance approved for ${formatReadableDate(dateKey)} (${entries.length} entries).`;
    if (appBtn) appBtn.disabled = true;
  } else if (entries.length > 0) {
    if (appBadge) { appBadge.textContent = 'Pending approval'; appBadge.className = 'pill p-pending'; }
    if (appText) appText.textContent = `${entries.length} saved entries awaiting HR approval.`;
    if (appBtn) appBtn.disabled = unlocked;
  } else {
    if (appBadge) { appBadge.textContent = 'Awaiting submission'; appBadge.className = 'pill p-pending'; }
    if (appText) appText.textContent = 'No attendance submitted for this date.';
    if (appBtn) appBtn.disabled = true;
  }
}

function shortCode(status) {
  if (status === 'Present') return { code: 'P', cls: 'p-present' };
  if (status === 'Absent') return { code: 'A', cls: 'p-absent' };
  if (status === 'Half-day') return { code: 'HD', cls: 'p-half' };
  if (status === 'Holiday') return { code: 'H', cls: 'p-holiday' };
  return { code: '–', cls: '' };
}

function renderMonthly() {
  const pick = document.getElementById('monthPick');
  if (!pick) return;
  if (!pick.value) pick.value = localMonthKey(new Date());
  const monthKey = pick.value;
  const [y, m] = monthKey.split('-').map(Number);
  const days = new Date(y, m, 0).getDate();

  const staffList = state.staff.filter(s => {
    if (s.active !== false) return true;
    return Object.keys(state.records).some(d => d.startsWith(monthKey) && state.records[d]?.[s.id]);
  });

  const tbl = document.getElementById('monthlyTable');
  if (tbl) {
    let thead = '<thead><tr><th>Staff member</th><th>Dept</th>';
    for (let d = 1; d <= days; d++) {
      const isSun = new Date(y, m - 1, d).getDay() === 0;
      thead += `<th style="text-align:center;${isSun ? 'color:#c94b53;background:#fff4f4' : ''}">${d}</th>`;
    }
    thead += '<th>P</th><th>A</th><th>H</th><th>HD</th><th>%</th></tr></thead>';

    let tbody = '<tbody>';
    staffList.forEach(s => {
      let p = 0, a = 0, h = 0, hd = 0;
      tbody += `<tr><td><b>${esc(s.name)}</b></td><td>${esc(s.dept)}</td>`;
      for (let d = 1; d <= days; d++) {
        const dk = `${monthKey}-${String(d).padStart(2, '0')}`;
        const rec = state.records[dk]?.[s.id];
        const st = rec ? rec.status : '';
        if (st === 'Present') p++;
        else if (st === 'Absent') a++;
        else if (st === 'Holiday') h++;
        else if (st === 'Half-day') hd++;
        const sc = shortCode(st);
        tbody += `<td style="text-align:center">${sc.cls ? `<span class="pill ${sc.cls}">${sc.code}</span>` : '–'}</td>`;
      }
      const working = p + a + hd;
      const pct = working > 0 ? Math.round(((p + hd * 0.5) / working) * 100) : 0;
      tbody += `<td><b>${p}</b></td><td>${a}</td><td>${h}</td><td>${hd}</td><td><b>${pct}%</b></td></tr>`;
    });
    tbody += '</tbody>';
    tbl.innerHTML = thead + tbody;
  }

  const sumEl = document.getElementById('monthlySummary');
  if (sumEl) {
    sumEl.innerHTML = staffList.length ? staffList.map(s => {
      const st = calcStaffMonthPct(s.id, monthKey);
      const remarks = [];
      Object.keys(state.records).sort().forEach(dk => {
        if (dk.startsWith(monthKey) && state.records[dk]?.[s.id]?.remark) {
          remarks.push(`${dk.slice(8)}: ${state.records[dk][s.id].remark}`);
        }
      });
      return `
        <tr>
          <td><b>${esc(s.name)}</b></td>
          <td>${st.present}</td>
          <td>${st.absent}</td>
          <td>${st.holiday}</td>
          <td>${st.half}</td>
          <td><div style="display:flex;align-items:center;gap:8px"><div class="progress"><span style="width:${st.pct}%"></span></div><b>${st.pct}%</b></div></td>
          <td>${esc(remarks.slice(0, 3).join('; ') || '—')}</td>
        </tr>
      `;
    }).join('') : '<tr><td colspan="7" class="empty">No staff records for this month.</td></tr>';
  }
}

async function markSundaysHoliday() {
  const pick = document.getElementById('monthPick');
  const monthKey = (pick && pick.value) || localMonthKey(new Date());
  const [y, m] = monthKey.split('-').map(Number);
  const days = new Date(y, m, 0).getDate();
  const active = getActiveStaff();
  const now = new Date().toISOString();
  let updated = 0;

  for (let d = 1; d <= days; d++) {
    if (new Date(y, m - 1, d).getDay() !== 0) continue;
    const dk = `${monthKey}-${String(d).padStart(2, '0')}`;
    state.records[dk] = state.records[dk] || {};
    active.forEach(s => {
      if (!state.records[dk][s.id] || !state.records[dk][s.id].status) {
        state.records[dk][s.id] = {
          status: 'Holiday',
          remark: 'Sunday',
          by: 'HR',
          approved: false,
          updatedAt: now,
          name: s.name
        };
        updated++;
      }
    });
  }
  renderMonthly();
  if (updated > 0) {
    await pushWorkspace(`Marked ${updated} Sunday entries as Holiday & synced.`);
  } else {
    toast('All Sundays in this month are already marked.');
  }
}

function printMonthly() {
  const pick = document.getElementById('monthPick');
  const monthKey = (pick && pick.value) || localMonthKey(new Date());
  go('reports');
  document.getElementById('reportType').value = 'month';
  reportTypeChange();
  document.getElementById('reportDate').value = `${monthKey}-01`;
  generateReport();
  setTimeout(() => window.print(), 250);
}

function renderStaff() {
  const q = (document.getElementById('staffSearch')?.value || '').trim().toLowerCase();
  const curMonth = localMonthKey(new Date());
  const filtered = state.staff.filter(s =>
    !q || s.name.toLowerCase().includes(q) || s.dept.toLowerCase().includes(q) || s.id.toLowerCase().includes(q)
  );
  const tbody = document.getElementById('staffRows');
  if (!tbody) return;

  tbody.innerHTML = filtered.length ? filtered.map(s => {
    const st = calcStaffMonthPct(s.id, curMonth);
    const active = s.active !== false;
    return `
      <tr>
        <td><div class="staff"><div class="initial">${esc(initials(s.name))}</div><div><b>${esc(s.name)}</b><small>${esc(s.id)}</small></div></div></td>
        <td>${esc(s.dept)}</td>
        <td><div style="display:flex;align-items:center;gap:8px"><div class="progress"><span style="width:${st.pct}%"></span></div><b>${st.pct}%</b></div></td>
        <td><span class="pill ${active ? 'p-present' : 'p-holiday'}">${active ? 'Active' : 'Removed (History kept)'}</span></td>
        <td>
          <button class="btn soft" onclick="openStaffModal('${esc(s.id)}')">Edit</button>
          ${active
            ? `<button class="btn danger" onclick="toggleStaffActive('${esc(s.id)}', false)">Remove</button>`
            : `<button class="btn outline" onclick="toggleStaffActive('${esc(s.id)}', true)">Restore</button>`
          }
        </td>
      </tr>
    `;
  }).join('') : '<tr><td colspan="5" class="empty">No matching staff members.</td></tr>';
}

function openStaffModal(id = '') {
  const modal = document.getElementById('staffModal');
  const title = document.getElementById('staffModalTitle');
  const nameIn = document.getElementById('newName');
  const deptIn = document.getElementById('newDept');
  const idIn = document.getElementById('editStaffId');
  if (!modal) return;

  if (id) {
    const st = state.staff.find(s => s.id === id);
    if (!st) return;
    title.textContent = 'Edit staff member';
    nameIn.value = st.name;
    deptIn.value = st.dept;
    idIn.value = st.id;
  } else {
    title.textContent = 'Add staff member';
    nameIn.value = '';
    deptIn.value = 'Administration';
    idIn.value = '';
  }
  modal.classList.add('show');
}

function closeStaffModal() {
  const modal = document.getElementById('staffModal');
  if (modal) modal.classList.remove('show');
}

async function saveStaff() {
  const name = (document.getElementById('newName')?.value || '').trim().toUpperCase();
  const dept = document.getElementById('newDept')?.value || 'Administration';
  const editId = document.getElementById('editStaffId')?.value || '';
  if (!name) {
    toast('Enter staff name.');
    return;
  }
  const now = new Date().toISOString();
  if (editId) {
    const st = state.staff.find(s => s.id === editId);
    if (st) {
      st.name = name;
      st.dept = dept;
      st.updatedAt = now;
    }
  } else {
    const nums = state.staff.map(s => Number(String(s.id).replace(/\D/g, '')) || 2600);
    const nextNum = (nums.length ? Math.max(...nums) : 2600) + 1;
    state.staff.push({ id: 'EMP' + nextNum, name, dept, active: true, updatedAt: now });
  }
  closeStaffModal();
  renderStaff();
  await pushWorkspace('Staff directory updated & synced.');
}

async function toggleStaffActive(id, active) {
  const st = state.staff.find(s => s.id === id);
  if (!st) return;
  st.active = active;
  st.updatedAt = new Date().toISOString();
  renderStaff();
  await pushWorkspace(active ? 'Staff restored & synced.' : 'Staff removed (historical records preserved) & synced.');
}

function reportTypeChange() {
  const type = document.getElementById('reportType')?.value;
  const endWrap = document.getElementById('reportEndWrap');
  const startEl = document.getElementById('reportDate');
  const endEl = document.getElementById('reportEnd');
  if (endWrap) endWrap.style.display = type === 'week' ? 'grid' : 'none';
  if (type === 'week' && startEl && endEl && startEl.value && !endEl.value) {
    const [y, m, d] = startEl.value.split('-').map(Number);
    const end = new Date(y, m - 1, d + 6);
    endEl.value = localDateKey(end);
  }
}

function generateReport() {
  const type = document.getElementById('reportType')?.value || 'day';
  const startStr = document.getElementById('reportDate')?.value || localDateKey(new Date());
  const endStr = document.getElementById('reportEnd')?.value || startStr;
  const out = document.getElementById('reportOutput');
  if (!out) return;

  const dates = [];
  if (type === 'day') {
    dates.push(startStr);
  } else if (type === 'week') {
    const [sy, sm, sd] = startStr.split('-').map(Number);
    const [ey, em, ed] = endStr.split('-').map(Number);
    let cur = new Date(sy, sm - 1, sd);
    const end = new Date(ey, em - 1, ed);
    if (end < cur) { toast('End date must be after start date.'); return; }
    for (let i = 0; i < 31 && cur <= end; i++) {
      dates.push(localDateKey(cur));
      cur.setDate(cur.getDate() + 1);
    }
  } else {
    const monthKey = startStr.slice(0, 7);
    const [y, m] = monthKey.split('-').map(Number);
    const days = new Date(y, m, 0).getDate();
    for (let d = 1; d <= days; d++) {
      dates.push(`${monthKey}-${String(d).padStart(2, '0')}`);
    }
  }

  const staffList = state.staff.filter(s =>
    s.active !== false || dates.some(dk => state.records[dk]?.[s.id])
  );

  let totalP = 0, totalA = 0, totalHD = 0, totalH = 0;
  const rowsHtml = staffList.map(s => {
    let p = 0, a = 0, hd = 0, h = 0;
    const cells = dates.map(dk => {
      const rec = state.records[dk]?.[s.id];
      const st = rec ? rec.status : '';
      if (st === 'Present') p++;
      else if (st === 'Absent') a++;
      else if (st === 'Half-day') hd++;
      else if (st === 'Holiday') h++;
      return `<td>${shortCode(st).code}</td>`;
    }).join('');
    totalP += p; totalA += a; totalHD += hd; totalH += h;
    const working = p + a + hd;
    const pct = working > 0 ? Math.round(((p + hd * 0.5) / working) * 100) : 0;
    return `<tr><td><b>${esc(s.name)}</b></td><td>${esc(s.dept)}</td>${cells}<td><b>${p}</b></td><td>${a}</td><td>${hd}</td><td>${h}</td><td><b>${pct}%</b></td></tr>`;
  }).join('');

  const workingAll = totalP + totalA + totalHD;
  const avgPct = workingAll > 0 ? Math.round(((totalP + totalHD * 0.5) / workingAll) * 100) : 0;
  const dateHeaders = dates.map(dk => `<th>${dk.slice(8)}</th>`).join('');
  const subtitle = type === 'day'
    ? `Daily Attendance Report · ${formatReadableDate(dates[0])}`
    : type === 'week'
      ? `Weekly Attendance Report · ${formatReadableDate(dates[0])} to ${formatReadableDate(dates[dates.length - 1])}`
      : `Monthly Attendance Report · ${new Date(Number(dates[0].slice(0, 4)), Number(dates[0].slice(5, 7)) - 1, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}`;

  out.innerHTML = `
    <div class="reporttitle">
      <h2>EMMCHAK FORMULATION PVT. LTD.</h2>
      <p>${esc(subtitle)}</p>
    </div>
    <div class="reportsummary">
      <div><b>${staffList.length}</b><small>Staff Listed</small></div>
      <div><b>${totalP}</b><small>Present Entries</small></div>
      <div><b>${totalHD}</b><small>Half-Day Entries</small></div>
      <div><b>${avgPct}%</b><small>Overall Attendance</small></div>
    </div>
    <div class="report-table-scroll">
      <table class="attendance-report-table">
        <thead>
          <tr><th>Staff</th><th>Dept</th>${dateHeaders}<th>P</th><th>A</th><th>HD</th><th>H</th><th>Rate</th></tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    </div>
    <div class="reportmeta">
      <span>Legend: P = Present, A = Absent, HD = Half-day, H = Holiday</span>
      <span>Generated: ${new Date().toLocaleString('en-IN')}</span>
    </div>
  `;
}

function renderSettings() {
  const input = document.getElementById('gasWebAppUrl');
  if (input) input.value = getGasUrl();
  if (getGasUrl()) {
    setSyncStatus(state.pendingSync ? 'pending' : 'ok',
      state.pendingSync ? 'Pending local edits waiting to sync.' : `Connected (Rev #${state.revision}). Auto-sync active every 15s.`);
  } else {
    setSyncStatus('unconfigured', 'Enter your Apps Script Web App URL to connect.');
  }
}

async function saveSheetUrl() {
  const input = document.getElementById('gasWebAppUrl');
  const url = (input && input.value || '').trim();
  if (!url || !/^https:\/\/script\.google\.com\/macros\/s\/.+\/exec$/i.test(url)) {
    toast('Please paste a valid Google Apps Script /exec URL.');
    return;
  }
  setGasUrl(url);
  await syncSheets({ silent: false });
}

async function copyShareUrl() {
  const url = getGasUrl();
  if (!url) {
    toast('Save your Google Apps Script URL first.');
    return;
  }
  const shareLink = `${window.location.origin}${window.location.pathname}?sheetUrl=${encodeURIComponent(url)}`;
  try {
    await navigator.clipboard.writeText(shareLink);
    toast('Team Setup Link copied! Open it on any PC or mobile to connect.');
  } catch (e) {
    prompt('Copy this Team Setup Link and open on other devices:', shareLink);
  }
}

function renderAllActive() {
  const activePage = document.querySelector('.page.active')?.id || 'dashboard';
  renderDashboard();
  if (activePage === 'attendance') renderAttendance();
  if (activePage === 'monthly') renderMonthly();
  if (activePage === 'staff') renderStaff();
  if (activePage === 'settings') renderSettings();
}

document.addEventListener('DOMContentLoaded', () => {
  absorbShareUrlParam();
  loadLocalCache();

  const today = localDateKey(new Date());
  const attDate = document.getElementById('attDate');
  const monthPick = document.getElementById('monthPick');
  const reportDate = document.getElementById('reportDate');
  if (attDate) {
    attDate.value = today;
    attDate.addEventListener('change', () => {
      state.unlockedDate = null;
      state.dirtyAttendance = false;
      renderAttendance();
    });
  }
  if (monthPick) monthPick.value = today.slice(0, 7);
  if (reportDate) reportDate.value = today;

  document.querySelectorAll('.nav button[data-page]').forEach(btn => {
    btn.addEventListener('click', () => go(btn.dataset.page));
  });

  document.getElementById('noteInput')?.addEventListener('keydown', e => { if (e.key === 'Enter') addNote(); });
  document.getElementById('taskInput')?.addEventListener('keydown', e => { if (e.key === 'Enter') addTask(); });
  document.getElementById('staffModal')?.addEventListener('click', e => {
    if (e.target.id === 'staffModal') closeStaffModal();
  });

  updateClock();
  setInterval(updateClock, 1000);

  renderAllActive();
  renderSettings();

  if (getGasUrl()) syncSheets({ silent: true });

  setInterval(pollServer, 15000);
  window.addEventListener('focus', () => pollServer());
  window.addEventListener('online', () => syncSheets({ silent: true }));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') pollServer();
  });
});
```

---

#### File 4: `sw.js`
```javascript
const CACHE_NAME = 'staffdaily-shell-v3';
const SHELL_ASSETS = [
  './',
  './index.html',
  './code.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

self.addEventListener('install', event => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(SHELL_ASSETS)).catch(() => {})
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.hostname.includes('script.google')) {
    return;
  }

  event.respondWith(
    fetch(req)
      .then(res => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then(c => c.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(req))
  );
});
