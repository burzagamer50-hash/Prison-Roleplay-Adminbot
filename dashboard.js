/* dashboard.js - كامل الوظائف */
// ---- rank mapping (عدل الأسماء إن شئت) ----
(async () => {
    await DataStore.init();
    const user = DataStore.getLoggedUser();

    if (!user) {
        window.location.href = "index.html";
        return;
    }

    document.getElementById("username").innerText = user.username;
    document.getElementById("user-rank").innerText = user.rank;
})();
const rankValue = {
  "Player": 0,
  "CO": 1, "SCO": 2, "Sergeant": 3, "Lieutenant": 4, "Major": 5,
  "Captain": 6, "Superintendent": 7, "Staff Manager": 8, "Training Officer": 9,
  "Prison Administration": 10, "Game Administration": 11, "Senior Prison Administration": 12,
  "Chief Of Staff": 13, "Chief Executive Officer (CEO)": 14, "Assistant Warden": 15,
  "Warden": 16
};
function getRankValue(name){ return rankValue[name] !== undefined ? rankValue[name] : 0; }

function escapeHtml(s){ if(!s) return ""; return String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#039;"); }
function capitalize(s){ if(!s) return s; return s.charAt(0).toUpperCase()+s.slice(1); }

/* ===== Storage helpers ===== */
function getStaffList(){ return JSON.parse(localStorage.getItem('staffList') || '[]'); }
function saveStaffList(a){ localStorage.setItem('staffList', JSON.stringify(a)); }

function getLogs(){ return JSON.parse(localStorage.getItem('logs') || '[]'); }
function saveLogs(a){ localStorage.setItem('logs', JSON.stringify(a)); }

function getStaffPasswords(){ return JSON.parse(localStorage.getItem('staffPasswords') || '[]'); }
function saveStaffPasswords(a){ localStorage.setItem('staffPasswords', JSON.stringify(a)); }

function getRankPermissions(){ return JSON.parse(localStorage.getItem('rankPermissions') || '{}'); }
function saveRankPermissions(o){ localStorage.setItem('rankPermissions', JSON.stringify(o)); }

function getPageVisibility(){ return JSON.parse(localStorage.getItem('pageVisibility') || '{}'); }
function savePageVisibility(o){ localStorage.setItem('pageVisibility', JSON.stringify(o)); }

/* ===== Owner detection - first entry of staffList or dev fallback ===== */
function getOwnerUsername(){
  const s = getStaffList();
  if(s && s.length>0) return s[0].username;
  return 'whjwjqkqk1k';
}

/* ===== sendToRoblox stub - replace body to connect to your server/RemoteEvent =====
   action: string like 'PROMOTE', payload: object
   returns a Promise resolving to {success:true, ...}
*/
function sendToRoblox(action, payload){
  // For now: log locally and simulate success
  const by = (JSON.parse(localStorage.getItem('loggedUser')) || {}).username || 'Unknown';
  const entry = { id: Date.now(), type: String(action).toUpperCase(), payload, by, time: new Date().toISOString() };
  const lg = getLogs(); lg.unshift(entry); saveLogs(lg);
  // Refresh logs view if open
  const pageTitle = document.getElementById('pageTitle');
  if(pageTitle && pageTitle.textContent.toLowerCase().includes('logs')) renderLogs();
  return Promise.resolve({ success: true, entry });
}

/* ===== Permission logic =====
   - Owner (first staff) can do everything.
   - If rankPermissions has an explicit array for a rank, use it.
   - Else: if getRankValue(rank) >= getRankValue('Staff Manager') => default full perms
   - Action can be: 'ban','pban','blacklist','promote','demote','kick','rank_editor' (edit perms), 'staff-password'
*/
const ALL_PERMS = ['ban','pban','blacklist','promote','demote','kick','rank_editor','staff-password'];

function hasPermissionRank(rankName, permission){
  const rp = getRankPermissions();
  if(rp[rankName] && Array.isArray(rp[rankName])) {
    return rp[rankName].includes(permission);
  }
  // default grant for Staff Manager and above
  if(getRankValue(rankName) >= getRankValue('Staff Manager')) return true;
  return false;
}

function canActOn(actor, targetUsername, permissionName){
  if(!actor) return { allowed:false, reason:'Not logged in' };
  const owner = getOwnerUsername();
  if(actor.username === owner) return { allowed:true };
  if(!permissionName) return { allowed:false, reason:'No permission specified' };

  // permission check on actor's rank
  if(!hasPermissionRank(actor.rank, permissionName)) return { allowed:false, reason:'You lack permission: '+permissionName };

  // if target not specified (some actions operate on players), allow
  if(!targetUsername) return { allowed:true };

  // find target rank (if in staff list)
  const target = findStaff(targetUsername);
  const targetRankVal = target ? getRankValue(target.rank) : 0;
  const actorRankVal = getRankValue(actor.rank);

  // actor must have strictly higher rank value than target to act on them
  if(actorRankVal <= targetRankVal) return { allowed:false, reason:'Your rank is not higher than the target' };

  return { allowed:true };
}

/* ===== Staff helpers ===== */
function findStaff(username){
  if(!username) return null;
  const s = getStaffList();
  return s.find(x => String(x.username).toLowerCase() === String(username).toLowerCase()) || null;
}

function updateStaffRank(username, newRank){
  const s = getStaffList();
  const idx = s.findIndex(x => String(x.username).toLowerCase() === String(username).toLowerCase());
  if(idx === -1) return false;
  s[idx].rank = newRank;
  saveStaffList(s);
  return true;
}

/* ===== UI: Sidebar initialization and visibility rules ===== */
function initSidebar(){
  const stored = DataStore.getLoggedUser ? DataStore.getLoggedUser() : JSON.parse(localStorage.getItem('loggedUser') || 'null');
  if(!stored){ window.location.href = 'index.html'; return; }

  // تأكد أن فيه rank افتراضي لو مفقود
  const user = { username: stored.username, rank: stored.rank || 'Player' };

  // عرض الاسم والرتبة في الشريط الجانبي (عدل الـ ids لو عندك أسماء مختلفة)
  const unEl = document.getElementById("sidebarUsername");
  const rkEl = document.getElementById("sidebarRank");
  if(unEl) unEl.textContent = user.username;
  if(rkEl) rkEl.textContent = user.rank;

  const userRankVal = getRankValue(user.rank);
  const pageVis = getPageVisibility(); // { rankName: [pageKeys...] }

  // افتراضياً نخفي كل العناصر، ونكشفها فقط لما تتطابق الشروط
  document.querySelectorAll('#mainMenu .menu-item, #mainMenu .sub-item').forEach(btn=>{
    btn.style.display = 'none'; // نخفي أولاً
  });

  // نمر على العناصر ونكشفها إذا متوافقة مع الشروط
  document.querySelectorAll('#mainMenu .menu-item, #mainMenu .sub-item').forEach(btn=>{
    const min = Number(btn.getAttribute('data-min-rank') || 1);
    // شرط الأول: القيمة الرقمية لرتبة المستخدم >= data-min-rank
    if (userRankVal < min) return;

    // شرط الثاني: لو في pageVisibility مهيأ، نتحقق
    const onclick = btn.getAttribute('onclick') || '';
    const m = onclick.match(/showPage\(['"](.+?)['"]\)/);
    const pageKey = m ? m[1] : null;

    if (pageKey && Object.keys(pageVis).length > 0){
      // نسمح بالعرض فقط لو في rankName داخل pageVis حيث rankName <= user.rank
      let allowed = false;
      for(const [rankName, pages] of Object.entries(pageVis)){
        if(Array.isArray(pages) && pages.includes(pageKey)){
          if(getRankValue(user.rank) >= getRankValue(rankName)){
            allowed = true; break;
          }
        }
      }
      if(!allowed) return; // لا نكشف العنصر
    }

    // إذا وصلنا هنا، نكشف العنصر
    btn.style.display = 'flex';
  });

  // accessibility: ضع التركيز على أول عنصر ظاهر إن أردت
  const firstVisible = document.querySelector('#mainMenu .menu-item:not([style*="display: none"])');
  if(firstVisible){ document.querySelectorAll('#mainMenu .menu-item').forEach(el=>el.classList.remove('active')); firstVisible.classList.add('active'); }
}

  // menu visibility by data-min-rank and pageVisibility config
  const pageVis = getPageVisibility();
  document.querySelectorAll('#mainMenu .menu-item').forEach(btn => {
    const min = Number(btn.getAttribute('data-min-rank') || 1);
    const on = btn.getAttribute('onclick') || '';
    const m = on.match(/showPage\(['"](.+?)['"]\)/);
    const pageKey = m ? m[1] : null;

    // hide if below min rank
    if(getRankValue(user.rank) < min){ btn.style.display = 'none'; return; }

    // if there's pageVisibility config, check whether this rank (or higher) allowed
    if(pageKey && Object.keys(pageVis).length > 0){
      // pageVis structure: { "Chief Of Staff": ["ban","promote"], ... }
      // logic: a rank appears with pages means that rank and above may see these pages
      // we check if any configured rank <= user.rank has the page listed
      let allowed = false;
      for(const [rankName,pages] of Object.entries(pageVis)){
        if(Array.isArray(pages) && pages.includes(pageKey) && getRankValue(user.rank) >= getRankValue(rankName)){
          allowed = true; break;
        }
      }
      if(!allowed){ btn.style.display = 'none'; return; }
    }
    btn.style.display = 'flex';
  });

/* ===== Page rendering system ===== */
const pagesConfig = {}; // will fill below

function showPage(key){
  // set active menu
  document.querySelectorAll('#mainMenu .menu-item').forEach(el => el.classList.remove('active'));
  const btn = Array.from(document.querySelectorAll('#mainMenu .menu-item')).find(b => {
    const o = b.getAttribute('onclick')||'';
    return o.includes(`showPage('${key}')`);
  });
  if(btn) btn.classList.add('active');

  // set title
  const title = document.getElementById('pageTitle');
  const pageTitle = pagesConfig[key] && pagesConfig[key].title ? pagesConfig[key].title : capitalize(key.replace('-', ' '));
  title.textContent = pageTitle;

  renderForm(key);
}

/* generic form renderer */
function renderForm(pageKey){
  const area = document.getElementById('pageArea');
  if(!area) return;

  // logs pages mapping
  if(pageKey.endsWith('-logs')){ openLogPage(pageKey.replace('-logs',''), `${capitalize(pageKey.replace('-logs',''))} Logs`); return; }

  // custom pages handled explicitly
  if(pageKey === 'page-visibility'){
    renderPageVisibilityEditor(area); return;
  }
  if(pageKey === 'rank-editor'){
    area.innerHTML = `<div class="page-center" style="padding:18px;"><h2 style="margin-bottom:12px">Rank Editor</h2><div style="display:flex; gap:12px;"><button class="button" onclick="showPage('rank-permission-add')">Rank Permission Add</button><button class="button" style="background:#ef4444" onclick="showPage('rank-permission-remove')">Rank Permission Remove</button></div><div style="margin-top:12px;" id="rankPermList"></div></div>`;
    renderAllRankPermissionsList();
    return;
  }
  if(pageKey === 'staff-password'){
    renderStaffPasswordPanel(area); return;
  }

  // pages from pagesConfig
  const conf = pagesConfig[pageKey];
  if(!conf){ area.innerHTML = `<div class="page-center"><p>Page not found.</p></div>`; return; }

  let html = `<div class="page-center"><form id="form_${pageKey}" onsubmit="return false;" style="width:100%;">`;
  for(const f of (conf.fields || [])){
    html += `<div class="form-field"><label class="field-label" for="${f.id}">${escapeHtml(f.label)}</label>`;
    if(f.type === 'textarea') html += `<textarea id="${f.id}" class="field-input" placeholder="${escapeHtml(f.placeholder||'')}"></textarea>`;
    else html += `<input id="${f.id}" class="field-input" type="text" placeholder="${escapeHtml(f.placeholder||'')}" />`;
    html += `</div>`;
  }
  html += `<div id="pageResult" style="margin-top:10px;"></div>`;
  if(conf.submitLabel) html += `<div class="form-actions" style="margin-top:10px;"><button class="button" id="submitBtn_${pageKey}">${escapeHtml(conf.submitLabel)}</button></div>`;
  html += `</form></div>`;
  area.innerHTML = html;

  if(conf.submitLabel && conf.onSubmit){
    document.getElementById(`submitBtn_${pageKey}`).addEventListener('click', ()=>{
      const values = {};
      for(const f of (conf.fields||[])){
        const el = document.getElementById(f.id);
        values[f.id] = el ? el.value.trim() : '';
      }
      // validate required
      for(const f of (conf.fields||[])){
        if(f.required && (!values[f.id] || values[f.id].length === 0)){
          document.getElementById('pageResult').innerHTML = `<div class="form-result" style="color:#f87171">Please fill ${escapeHtml(f.label)}</div>`;
          return;
        }
      }
      conf.onSubmit(values);
    });
  }

  // special post-render hooks
  if(pageKey === 'rank-permission-add' || pageKey === 'rank-permission-remove'){
    document.getElementById('rpaRank')?.addEventListener('input', ()=> renderRankPermissionsPreview(document.getElementById('rpaRank').value, 'rankPermPreview'));
    document.getElementById('rprRank')?.addEventListener('input', ()=> renderRankPermissionsPreview(document.getElementById('rprRank').value, 'rankPermPreview'));
    renderRankPermissionsPreview('', 'rankPermPreview');
  }
  if(pageKey === 'staff-password-add') renderStaffAddList();
  if(pageKey === 'staff-password-remove') renderStaffRemoveList();
}

/* ===== Page: Page Visibility editor (CEO+) ===== */
function renderPageVisibilityEditor(area){
  area.innerHTML = `<div class="page-center" style="padding:18px;">
    <h2 style="margin-bottom:12px">Page Visibility (CEO+)</h2>
    <div style="margin-bottom:12px;color:#94a3b8">Select a rank, then tick which pages should be visible to that rank (and above).</div>
    <div style="display:flex;gap:12px;">
      <div style="flex:1;">
        <label class="field-label">Rank</label>
        <select id="pvRank" class="field-input">${Object.keys(rankValue).map(r=>`<option value="${escapeHtml(r)}">${escapeHtml(r)}</option>`).join('')}</select>
      </div>
      <div style="flex:2;">
        <label class="field-label">Pages</label>
        <div id="pvPagesList" style="margin-top:8px; display:flex;flex-direction:column; gap:6px;"></div>
      </div>
    </div>
    <div style="margin-top:12px;"><button class="button" id="savePvBtn">Save</button></div>
    <div id="pvResult" style="margin-top:10px;"></div>
  </div>`;

  // build pages list from menu buttons
  const pages = Array.from(document.querySelectorAll('#mainMenu .menu-item')).map(b => {
    const on = b.getAttribute('onclick')||'';
    const m = on.match(/showPage\(['"](.+?)['"]\)/);
    return m ? m[1] : null;
  }).filter(Boolean);
  const unique = Array.from(new Set(pages));
  const container = document.getElementById('pvPagesList');
  container.innerHTML = unique.map(p=>`<label style="display:flex;align-items:center;gap:8px"><input type="checkbox" data-page="${escapeHtml(p)}"> ${escapeHtml(p)}</label>`).join('');

  const pv = getPageVisibility();
  const sel = document.getElementById('pvRank');
  function loadForRank(){
    const r = sel.value;
    const allowed = pv[r] || [];
    container.querySelectorAll('input[type="checkbox"]').forEach(cb => cb.checked = allowed.includes(cb.getAttribute('data-page')));
  }
  sel.addEventListener('change', loadForRank);
  loadForRank();

  document.getElementById('savePvBtn').addEventListener('click', ()=>{
    const r = sel.value;
    const checked = Array.from(container.querySelectorAll('input[type="checkbox"]')).filter(c=>c.checked).map(c=>c.getAttribute('data-page'));
    const newPv = getPageVisibility(); newPv[r] = checked; savePageVisibility(newPv); initSidebar();
    document.getElementById('pvResult').innerHTML = `<div class="form-result">Saved visibility for ${escapeHtml(r)}</div>`;
  });
}

/* ===== Staff password panel ===== */
function renderStaffPasswordPanel(area){
  area.innerHTML = `<div class="page-center" style="padding:18px;">
    <h2 style="margin-bottom:12px">Staff Passwords</h2>
    <div style="display:flex;gap:12px;">
      <div style="flex:1;">
        <label class="field-label">Staff Username</label>
        <input id="spaUser" class="field-input" />
      </div>
      <div style="flex:1;">
        <label class="field-label">Password</label>
        <input id="spaPass" class="field-input" />
      </div>
      <div style="flex:1;">
        <label class="field-label">Reason (optional)</label>
        <input id="spaReason" class="field-input" />
      </div>
    </div>
    <div style="margin-top:12px;"><button class="button" id="spaAddBtn">Add Staff Password</button></div>
    <div id="spaResult" style="margin-top:8px;"></div>

    <div style="margin-top:18px;">
      <h3>Active Staff Passwords</h3>
      <div id="staffPassAddList" class="staff-pass-list"></div>
    </div>

    <div style="margin-top:18px;">
      <h3>Removed / Disabled Passwords</h3>
      <div id="staffPassRemoveList" class="staff-pass-list"></div>
    </div>
  </div>`;

  document.getElementById('spaAddBtn').addEventListener('click', ()=>{
    const user = document.getElementById('spaUser').value.trim();
    const pass = document.getElementById('spaPass').value.trim();
    const reason = document.getElementById('spaReason').value.trim();
    if(!user || !pass){ document.getElementById('spaResult').innerHTML = `<div class="form-result" style="color:#f87171">Please provide username and password.</div>`; return; }
    const by = (JSON.parse(localStorage.getItem('loggedUser'))||{}).username || 'Unknown';
    const arr = getStaffPasswords();
    arr.unshift({ id: Date.now(), staff: user, password: pass, addedBy: by, reason, time: new Date().toISOString(), removed:false });
    saveStaffPasswords(arr);
    document.getElementById('spaResult').innerHTML = `<div class="form-result">Staff password added.</div>`;
    renderStaffAddList(); renderStaffRemoveList();
    // log + sendToRoblox stub
    sendToRoblox('STAFF-PASSWORD-ADD', { staff:user, password:pass, reason });
  });

  renderStaffAddList(); renderStaffRemoveList();
}

function renderStaffAddList(){
  const el = document.getElementById('staffPassAddList');
  if(!el) return;
  const arr = getStaffPasswords().filter(x => !x.removed);
  if(arr.length === 0){ el.innerHTML = `<div style="color:#94a3b8">No active staff passwords.</div>`; return; }
  el.innerHTML = arr.map(x => `<div class="log-item"><div><strong>${escapeHtml(x.staff)}</strong> — ${escapeHtml(x.password)}<div style="color:#94a3b8;font-size:12px">Added by ${escapeHtml(x.addedBy)} • ${new Date(x.time).toLocaleString()}</div></div><div style="margin-top:6px;"><button class="button small" onclick="removeStaffPassword(${x.id})">Remove</button></div></div>`).join('');
}

function renderStaffRemoveList(){
  const el = document.getElementById('staffPassRemoveList');
  if(!el) return;
  const arr = getStaffPasswords().filter(x => x.removed);
  if(arr.length === 0){ el.innerHTML = `<div style="color:#94a3b8">No removed passwords.</div>`; return; }
  el.innerHTML = arr.map(x => `<div class="log-item"><div><strong>${escapeHtml(x.staff)}</strong> — ${escapeHtml(x.password)}<div style="color:#94a3b8;font-size:12px">Added by ${escapeHtml(x.addedBy)} • ${new Date(x.time).toLocaleString()}</div></div></div>`).join('');
}

function removeStaffPassword(id){
  const arr = getStaffPasswords();
  const idx = arr.findIndex(x => x.id === id && !x.removed);
  if(idx === -1){ alert('Not found'); return; }
  const by = (JSON.parse(localStorage.getItem('loggedUser'))||{}).username || 'Unknown';
  arr[idx].removed = true; arr[idx].removedBy = by; arr[idx].removedTime = new Date().toISOString();
  saveStaffPasswords(arr);
  renderStaffAddList(); renderStaffRemoveList();
  sendToRoblox('STAFF-PASSWORD-REMOVE', { staff: arr[idx].staff, removedBy: by });
}

/* ===== Rank Permissions editor helpers ===== */
function renderRankPermissionsPreview(rankName, targetId){
  const el = document.getElementById(targetId);
  if(!el) return;
  if(!rankName){ el.innerHTML = `<div style="color:#94a3b8">Type a rank name to preview its permissions.</div>`; return; }
  const rp = getRankPermissions();
  const perms = rp[rankName] || (getRankValue(rankName) >= getRankValue('Staff Manager') ? ALL_PERMS : []);
  el.innerHTML = `<div style="padding:8px;border-radius:8px;background:#0f172a;color:#e2e8f0">${escapeHtml(rankName)}: ${perms.length>0 ? escapeHtml(perms.join(', ')) : '<span style="color:#94a3b8">No permissions</span>'}</div>`;
}

function renderAllRankPermissionsList(){
  const container = document.getElementById('rankPermList');
  if(!container) return;
  const rp = getRankPermissions();
  const rows = Object.keys(rankValue).map(r => {
    const perms = rp[r] || (getRankValue(r) >= getRankValue('Staff Manager') ? ALL_PERMS : []);
    return `<div style="margin-top:8px;padding:8px;border-radius:8px;background:#0b1220;color:#e6eef8"><strong>${escapeHtml(r)}</strong> — ${perms.length>0 ? escapeHtml(perms.join(', ')) : '<span style="color:#94a3b8">No perms</span>'}</div>`;
  });
  container.innerHTML = rows.join('');
}

/* ===== Logs rendering & export ===== */
function renderLogs(){
  const area = document.getElementById('pageArea');
  if(!area) return;
  const logs = getLogs();
  let html = `<div style="padding:16px;"><div style="display:flex;gap:8px;align-items:center;"><input id="logSearchInput" class="field-input" placeholder="Search logs (username/type/page)"/><button class="button" id="exportLogsBtn">Export JSON</button></div><div id="logsList" style="margin-top:12px"></div></div>`;
  area.innerHTML = html;
  document.getElementById('logSearchInput').addEventListener('input', ()=> renderLogsList(document.getElementById('logSearchInput').value));
  document.getElementById('exportLogsBtn').addEventListener('click', ()=> {
    const data = getLogs();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = 'logs.json'; document.body.appendChild(a); a.click(); a.remove();
    URL.revokeObjectURL(url);
  });
  renderLogsList('');
}

function renderLogsList(filter){
  const list = document.getElementById('logsList');
  if(!list) return;
  const logs = getLogs();
  const q = (filter||'').toLowerCase();
  const filtered = logs.filter(l => {
    if(!q) return true;
    return JSON.stringify(l).toLowerCase().includes(q);
  });
  if(filtered.length === 0) { list.innerHTML = `<div style="color:#94a3b8">No logs found.</div>`; return; }
  list.innerHTML = filtered.map(l => `<div class="log-item"><div><strong>${escapeHtml(l.type)}</strong> • ${escapeHtml(l.by)} • ${new Date(l.time).toLocaleString()}<div style="color:#94a3b8;margin-top:6px">${escapeHtml(JSON.stringify(l.payload))}</div></div></div>`).join('');
}

/* open specific log type page */
function openLogPage(typeKey, customTitle){
  const area = document.getElementById('pageArea');
  if(!area) return;
  document.getElementById('pageTitle').textContent = customTitle || `${capitalize(typeKey)} Logs`;
  const logs = getLogs().filter(l => String(l.type).toLowerCase() === String(typeKey).toLowerCase());
  area.innerHTML = `<div style="padding:16px;"><div id="logsSpecificList"></div></div>`;
  const list = document.getElementById('logsSpecificList');
  if(logs.length === 0) list.innerHTML = `<div style="color:#94a3b8">No ${escapeHtml(typeKey)} logs.</div>`;
  else list.innerHTML = logs.map(l => `<div class="log-item"><div><strong>${escapeHtml(l.type)}</strong> • ${escapeHtml(l.by)} • ${new Date(l.time).toLocaleString()}<div style="color:#94a3b8;margin-top:6px">${escapeHtml(JSON.stringify(l.payload))}</div></div></div>`).join('');
}

/* ===== pages definitions (forms + handlers) ===== */
pagesConfig['search'] = {
  title: 'Search',
  fields: [{ id:'q', label:'Username Or User ID', type:'text', placeholder:'Write username or numeric ID', required:true }],
  submitLabel: 'Search',
  onSubmit: (v) => {
    const out = document.getElementById('pageResult');
    out.innerHTML = `<div class="user-card" onclick="openProfile('${escapeHtml(v.q)}')" style="padding:12px;border-radius:8px;background:#071029;color:#e6eef8"><strong>${escapeHtml(v.q)}</strong><div style="color:#94a3b8">Click to open profile</div></div>`;
  }
};

pagesConfig['ban'] = {
  title: 'Ban',
  fields:[
    { id:'banUser', label:'Target Username', type:'text', placeholder:'Username Or ID', required:true },
    { id:'banReason', label:'Reason', type:'text', placeholder:'Short reason', required:true },
    { id:'banDuration', label:'Duration', type:'text', placeholder:'1h/1d/7d (optional)', required:false }
  ],
  submitLabel: 'Submit Ban',
  onSubmit: (v) => {
    const actor = JSON.parse(localStorage.getItem('loggedUser')||'null');
    const check = canActOn(actor, v.banUser, 'ban');
    if(!check.allowed){ document.getElementById('pageResult').innerHTML = `<div class="form-result" style="color:#f87171">${escapeHtml(check.reason)}</div>`; return; }
    sendToRoblox('BAN',{ target: v.banUser, reason: v.banReason, duration: v.banDuration }).then(()=> {
      submitAction('BAN', { target:v.banUser, reason:v.banReason, duration:v.banDuration }, 'Ban queued.');
    });
  }
};

pagesConfig['pban'] = {
  title: 'P-Ban',
  fields:[
    { id:'pbanUser', label:'Target Username', type:'text', placeholder:'Username Or ID', required:true },
    { id:'pbanReason', label:'Reason', type:'text', placeholder:'Reason', required:true }
  ],
  submitLabel: 'Submit P-Ban',
  onSubmit: (v) => {
    const actor = JSON.parse(localStorage.getItem('loggedUser')||'null');
    const check = canActOn(actor, v.pbanUser, 'pban');
    if(!check.allowed){ document.getElementById('pageResult').innerHTML = `<div class="form-result" style="color:#f87171">${escapeHtml(check.reason)}</div>`; return; }
    sendToRoblox('P-BAN', { target:v.pbanUser, reason:v.pbanReason }).then(()=> submitAction('P-BAN', { target:v.pbanUser, reason:v.pbanReason }, 'P-Ban queued.'));
  }
};

pagesConfig['blacklist'] = {
  title: 'Blacklist',
  fields:[
    { id:'blUser', label:'Target Username', type:'text', placeholder:'Username Or ID', required:true },
    { id:'blReason', label:'Reason', type:'text', placeholder:'Reason', required:true }
  ],
  submitLabel: 'Add To Blacklist',
  onSubmit: (v) => {
    const actor = JSON.parse(localStorage.getItem('loggedUser')||'null');
    const check = canActOn(actor, v.blUser, 'blacklist');
    if(!check.allowed){ document.getElementById('pageResult').innerHTML = `<div class="form-result" style="color:#f87171">${escapeHtml(check.reason)}</div>`; return; }
    sendToRoblox('BLACKLIST', { target:v.blUser, reason:v.blReason }).then(()=> submitAction('BLACKLIST', { target:v.blUser, reason:v.blReason }, 'Added to blacklist.'));
  }
};

pagesConfig['promote'] = {
  title: 'Promote',
  fields:[
    { id:'promUser', label:'Target Username', type:'text', placeholder:'Username Or ID', required:true },
    { id:'promRank', label:'New Rank', type:'text', placeholder:'Exact Rank Name', required:true },
    { id:'promReason', label:'Reason', type:'text', placeholder:'Reason (optional)', required:false }
  ],
  submitLabel: 'Promote',
  onSubmit: (v) => {
    const actor = JSON.parse(localStorage.getItem('loggedUser')||'null');
    const check = canActOn(actor, v.promUser, 'promote');
    if(!check.allowed){ document.getElementById('pageResult').innerHTML = `<div class="form-result" style="color:#f87171">${escapeHtml(check.reason)}</div>`; return; }

    // apply promotion locally to staff list if present; also if target is loggedUser, update loggedUser rank immediately
    const target = findStaff(v.promUser);
    if(target) updateStaffRank(v.promUser, v.promRank);
    const logged = JSON.parse(localStorage.getItem('loggedUser')||'null');
    if(logged && String(logged.username).toLowerCase() === String(v.promUser).toLowerCase()){
      logged.rank = v.promRank; localStorage.setItem('loggedUser', JSON.stringify(logged));
    }

    sendToRoblox('PROMOTE', { target:v.promUser, newRank:v.promRank, reason:v.promReason }).then(()=> {
      submitAction('PROMOTE', { target:v.promUser, newRank:v.promRank, reason:v.promReason }, 'Promotion processed.');
      // refresh UI: sidebar and page visibility
      initSidebar();
    });
  }
};

pagesConfig['demote'] = {
  title: 'Demote',
  fields:[
    { id:'demUser', label:'Target Username', type:'text', placeholder:'Username Or ID', required:true },
    { id:'demRank', label:'New Rank', type:'text', placeholder:'Rank To Demote To', required:true },
    { id:'demReason', label:'Reason', type:'text', placeholder:'Reason (optional)', required:false }
  ],
  submitLabel: 'Demote',
  onSubmit: (v) => {
    const actor = JSON.parse(localStorage.getItem('loggedUser')||'null');
    const check = canActOn(actor, v.demUser, 'demote');
    if(!check.allowed){ document.getElementById('pageResult').innerHTML = `<div class="form-result" style="color:#f87171">${escapeHtml(check.reason)}</div>`; return; }

    const target = findStaff(v.demUser);
    if(target) updateStaffRank(v.demUser, v.demRank);
    const logged = JSON.parse(localStorage.getItem('loggedUser')||'null');
    if(logged && String(logged.username).toLowerCase() === String(v.demUser).toLowerCase()){
      logged.rank = v.demRank; localStorage.setItem('loggedUser', JSON.stringify(logged));
    }

    sendToRoblox('DEMOTE', { target:v.demUser, newRank:v.demRank, reason:v.demReason }).then(()=> {
      submitAction('DEMOTE', { target:v.demUser, newRank:v.demRank, reason:v.demReason }, 'Demotion processed.');
      initSidebar();
    });
  }
};

pagesConfig['kick'] = {
  title: 'Kick',
  fields:[
    { id:'kickUser', label:'Target Username', type:'text', placeholder:'Username Or ID', required:true },
    { id:'kickReason', label:'Reason', type:'text', placeholder:'Reason', required:true }
  ],
  submitLabel: 'Kick',
  onSubmit: (v) => {
    const actor = JSON.parse(localStorage.getItem('loggedUser')||'null');
    const check = canActOn(actor, v.kickUser, 'kick');
    if(!check.allowed){ document.getElementById('pageResult').innerHTML = `<div class="form-result" style="color:#f87171">${escapeHtml(check.reason)}</div>`; return; }
    sendToRoblox('KICK', { target:v.kickUser, reason:v.kickReason }).then(()=> submitAction('KICK', { target:v.kickUser, reason:v.kickReason }, 'Kick processed.'));
  }
};

/* Rank permission add/remove pages */
pagesConfig['rank-permission-add'] = {
  title: 'Rank Permission Add',
  fields:[
    { id:'rpaRank', label:'Rank Name', type:'text', placeholder:'Exact Rank Name', required:true },
    { id:'rpaPerms', label:'Permissions (comma)', type:'text', placeholder:'e.g. ban,kick,promote', required:true },
    { id:'rpaReason', label:'Reason', type:'text', placeholder:'Optional reason', required:false }
  ],
  submitLabel: 'Add Permissions',
  onSubmit: (v) => {
    const actor = JSON.parse(localStorage.getItem('loggedUser')||'null');
    const check = canActOn(actor, null, 'rank_editor');
    if(!check.allowed){ document.getElementById('pageResult').innerHTML = `<div class="form-result" style="color:#f87171">${escapeHtml(check.reason)}</div>`; return; }
    const rank = v.rpaRank.trim();
    const perms = v.rpaPerms.split(',').map(x=>x.trim()).filter(Boolean);
    const rp = getRankPermissions(); rp[rank] = Array.from(new Set([...(rp[rank]||[]), ...perms])); saveRankPermissions(rp);
    renderRankPermissionsPreview(rank, 'rankPermPreview'); renderAllRankPermissionsList();
    submitAction('RANK-PERM-ADD', { rank, perms, reason:v.rpaReason }, 'Rank permissions added.');
  }
};

pagesConfig['rank-permission-remove'] = {
  title: 'Rank Permission Remove',
  fields:[
    { id:'rprRank', label:'Rank Name', type:'text', placeholder:'Exact Rank Name', required:true },
    { id:'rprPerms', label:'Permissions To Remove (comma)', type:'text', placeholder:'e.g. ban,kick', required:true },
    { id:'rprReason', label:'Reason', type:'text', placeholder:'Optional', required:false }
  ],
  submitLabel: 'Remove Permissions',
  onSubmit: (v) => {
    const actor = JSON.parse(localStorage.getItem('loggedUser')||'null');
    const check = canActOn(actor, null, 'rank_editor');
    if(!check.allowed){ document.getElementById('pageResult').innerHTML = `<div class="form-result" style="color:#f87171">${escapeHtml(check.reason)}</div>`; return; }
    const rank = v.rprRank.trim();
    const perms = v.rprPerms.split(',').map(x=>x.trim()).filter(Boolean);
    const rp = getRankPermissions(); rp[rank] = (rp[rank]||[]).filter(p=>!perms.includes(p)); saveRankPermissions(rp);
    renderRankPermissionsPreview(rank, 'rankPermPreview'); renderAllRankPermissionsList();
    submitAction('RANK-PERM-REMOVE', { rank, perms, reason:v.rprReason }, 'Rank permissions removed.');
  }
};

/* ===== submitAction (creates a log entry & refreshes log pages) ===== */
function submitAction(type, payload, message){
  const by = (JSON.parse(localStorage.getItem('loggedUser'))||{}).username || 'Unknown';
  const entry = { id: Date.now(), type, payload, by, time: new Date().toISOString() };
  const logs = getLogs(); logs.unshift(entry); saveLogs(logs);
  const out = document.getElementById('pageResult');
  if(out) out.innerHTML = `<div class="form-result">${escapeHtml(message)}</div>`;

  // refresh if logs page is visible
  const title = document.getElementById('pageTitle');
  if(title && title.textContent.toLowerCase().includes('logs')) renderLogs();
}

/* ===== Utility: openProfile (quick actions) ===== */
function openProfile(name){
  const area = document.getElementById('pageArea');
  if(!area) return;
  document.getElementById('pageTitle').textContent = 'Profile';
  area.innerHTML = `<div class="page-center"><div style="padding:12px;border-radius:8px;background:#071029;color:#e6eef8"><strong>${escapeHtml(name)}</strong><div style="color:#94a3b8;margin-top:6px">Open quick actions</div></div>
  <div style="margin-top:12px;display:flex;gap:8px;"><button class="button" onclick="quickKick('${escapeHtml(name)}')">Kick</button><button class="button" onclick="quickBan('${escapeHtml(name)}')">Ban</button><button class="button" onclick="quickPromote('${escapeHtml(name)}')">Promote To Warden</button></div></div>`;
}
