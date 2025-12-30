/* script.js
   ملف موحَّد يشمل:
   - Simple DataStore (localStorage)
   - تحميل staff.json
   - تسجيل دخول (login)
   - ضبط رتبتك تلقائياً إلى "Warden" بعد الدخول
   - Sidebar + Page Visibility + Permission checks
   - Pages basic handlers (Ban/Promote/Demote/Kick/Staff Password/Rank Editor/Page Visibility)
   - sendToRoblox stub (مكان الربط مع Roblox)
*/

/* ============================
   Utility & DataStore
   ============================ */
const App = (function(){
  const KEYS = {
    staffList: 'pc_staffList',
    loggedUser: 'pc_loggedUser',
    logs: 'pc_logs',
    rankPermissions: 'pc_rankPermissions',
    staffPasswords: 'pc_staffPasswords',
    pageVisibility: 'pc_pageVisibility',
    meta: 'pc_meta'
  };

  function safeParse(s, fallback){ try { return JSON.parse(s); } catch(e){ return fallback; } }
  function saveRaw(k, v){ try{ localStorage.setItem(k, JSON.stringify(v)); } catch(e){ console.error('save failed',k,e); } }
  function loadRaw(k, fallback){ try{ const r = localStorage.getItem(k); return r ? safeParse(r, fallback) : fallback; } catch(e){ return fallback; } }

  // init: try load staff.json into staffList if missing
  async function init(options = {}) {
    options = Object.assign({ autoLoadStaffJson: true, staffJsonPath: 'staff.json' }, options);
    if (!loadRaw(KEYS.staffList, null)) {
      if (options.autoLoadStaffJson) {
        try {
          const r = await fetch(options.staffJsonPath, {cache:'no-store'});
          if (r.ok) {
            const d = await r.json();
            if (Array.isArray(d.staff)) saveRaw(KEYS.staffList, d.staff);
            else if (Array.isArray(d)) saveRaw(KEYS.staffList, d);
            else saveRaw(KEYS.staffList, []);
          } else {
            saveRaw(KEYS.staffList, []);
          }
        } catch(e){
          saveRaw(KEYS.staffList, []);
        }
      } else {
        saveRaw(KEYS.staffList, []);
      }
    }
    // ensure other keys exist
    if (!loadRaw(KEYS.logs, null)) saveRaw(KEYS.logs, []);
    if (!loadRaw(KEYS.rankPermissions, null)) saveRaw(KEYS.rankPermissions, {});
    if (!loadRaw(KEYS.staffPasswords, null)) saveRaw(KEYS.staffPasswords, []);
    if (!loadRaw(KEYS.pageVisibility, null)) saveRaw(KEYS.pageVisibility, {});
    // storage sync listener
    window.addEventListener('storage', (e) => {
      // optional: you can refresh UI on change events by checking e.key
      // For simplicity, we'll just console.log
      // console.log('storage event', e.key);
    });
  }

  return {
    init,
    // staff
    getStaffList(){ return loadRaw(KEYS.staffList, []); },
    saveStaffList(arr){ saveRaw(KEYS.staffList, Array.isArray(arr)?arr:[]); },

    // logged user
    getLoggedUser(){ return loadRaw(KEYS.loggedUser, null); },
    setLoggedUser(obj){ saveRaw(KEYS.loggedUser, obj); },

    // logs
    getLogs(){ return loadRaw(KEYS.logs, []); },
    saveLogs(arr){ saveRaw(KEYS.logs, Array.isArray(arr)?arr:[]); },

    // rank permissions
    getRankPermissions(){ return loadRaw(KEYS.rankPermissions, {}); },
    saveRankPermissions(obj){ saveRaw(KEYS.rankPermissions, typeof obj === 'object' && obj !== null ? obj : {}); },

    // staff passwords
    getStaffPasswords(){ return loadRaw(KEYS.staffPasswords, []); },
    saveStaffPasswords(arr){ saveRaw(KEYS.staffPasswords, Array.isArray(arr)?arr:[]); },

    // page visibility
    getPageVisibility(){ return loadRaw(KEYS.pageVisibility, {}); },
    savePageVisibility(obj){ saveRaw(KEYS.pageVisibility, typeof obj === 'object' && obj !== null ? obj : {}); },

    // export/import
    exportAll(){ return JSON.stringify({
      staffList: this.getStaffList(),
      loggedUser: this.getLoggedUser(),
      logs: this.getLogs(),
      rankPermissions: this.getRankPermissions(),
      staffPasswords: this.getStaffPasswords(),
      pageVisibility: this.getPageVisibility()
    }, null, 2); },
    importAll(jsonString){ try { const o = typeof jsonString === 'string' ? JSON.parse(jsonString) : jsonString; if(o.staffList) this.saveStaffList(o.staffList); if(o.loggedUser) this.setLoggedUser(o.loggedUser); if(o.logs) this.saveLogs(o.logs); if(o.rankPermissions) this.saveRankPermissions(o.rankPermissions); if(o.staffPasswords) this.saveStaffPasswords(o.staffPasswords); if(o.pageVisibility) this.savePageVisibility(o.pageVisibility); return true; } catch(e){ return false; } }
  };
})();

/* ============================
   Ranks mapping & helpers
   ============================ */
const Ranks = {
  "Player": 0,
  "CO": 1, "SCO": 2, "Sergeant": 3, "Lieutenant": 4, "Major": 5,
  "Captain": 6, "Superintendent": 7, "Staff Manager": 8, "Training Officer": 9,
  "Prison Administration": 10, "Game Administration": 11, "Senior Prison Administration": 12,
  "Chief Of Staff": 13, "Chief Executive Officer (CEO)": 14, "Assistant Warden": 15,
  "Warden": 16
};
function getRankValue(name){ return Ranks[name] !== undefined ? Ranks[name] : 0; }
function escapeHtml(s){ if(!s) return ''; return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }

/* ============================
   sendToRoblox (stub)
   ============================ */
function sendToRoblox(action, payload){
  // مكان الربط مع روبلوكس لاحقاً. الآن نسجل في السجلات المحلية
  const by = (App.getLoggedUser()||{}).username || 'Unknown';
  const logs = App.getLogs();
  logs.unshift({ id: Date.now(), type: action.toUpperCase(), payload, by, time: new Date().toISOString() });
  App.saveLogs(logs);
  // إذا تريد: هنا ترسل fetch إلى endpoint خارجي أو تخلق RemoteEvent في لعبتك
  return Promise.resolve({ success:true });
}

/* ============================
   Login logic (main)
   - after success: set rank = "Warden" for current user
   ============================ */
async function loginHandler(){
  const errEl = document.getElementById('error');
  function show(msg){
    if(errEl){ errEl.textContent = msg; errEl.style.color = '#f87171'; }
    else alert(msg);
  }
  const uEl = document.getElementById('username');
  const pEl = document.getElementById('password');
  const username = uEl ? uEl.value.trim() : '';
  const password = pEl ? pEl.value : '';

  if(!username || !password){ show('Please enter your username and password.'); return; }

  await App.init({ autoLoadStaffJson: true });

  const staff = App.getStaffList();
  const passes = App.getStaffPasswords();

  // find staff record (case-insensitive)
  const srec = staff.find(s => String(s.username).toLowerCase() === username.toLowerCase());

  // check password against staff record first (if field exists)
  if(srec && srec.password && srec.password === password){
    // set logged user and FORCE rank to Warden as you requested
    const newLogged = { username: srec.username, rank: 'Warden' };
    App.setLoggedUser(newLogged);
    // update staff list so stored staff rank becomes Warden too
    const idx = staff.findIndex(x => String(x.username).toLowerCase() === String(srec.username).toLowerCase());
    if(idx !== -1){ staff[idx].rank = 'Warden'; App.saveStaffList(staff); }
    window.location.href = 'dashboard.html';
    return;
  }

  // else check staffPasswords entries
  const pmatch = passes.find(p => p && !p.removed && String(p.staff).toLowerCase() === username.toLowerCase() && p.password === password);
  if(pmatch){
    // find staff rank (if present), but we force Warden regardless for the logged-in user
    const finalRank = 'Warden';
    App.setLoggedUser({ username: srec ? srec.username : username, rank: finalRank });
    // if staff record exists, update saved staffList to reflect Warden
    if(srec){
      const idx = staff.findIndex(x => String(x.username).toLowerCase() === String(srec.username).toLowerCase());
      if(idx !== -1){ staff[idx].rank = 'Warden'; App.saveStaffList(staff); }
    }
    window.location.href = 'dashboard.html';
    return;
  }

  // developer fallback (unchanged)
  if(username === 'whjwjqkqk1k' && password === 'wegotblacklist'){
    await App.init();
    // set loggedUser as Warden (force)
    App.setLoggedUser({ username: 'whjwjqkqk1k', rank: 'Warden' });
    // update staffList if needed
    const staffList = App.getStaffList();
    const idx = staffList.findIndex(s => s.username === 'whjwjqkqk1k');
    if(idx !== -1){ staffList[idx].rank = 'Warden'; App.saveStaffList(staffList); }
    window.location.href = 'dashboard.html';
    return;
  }

  show('Incorrect username or password');
}

/* ============================
   Sidebar & Page Visibility
   - hide menu items not allowed
   - show username/rank
   ============================ */
function initSidebarAndUI(){
  const logged = App.getLoggedUser();
  if(!logged){ window.location.href = 'index.html'; return; }
  const user = { username: logged.username, rank: logged.rank || 'Player' };

  // update profile area (IDs in your HTML must match)
  const userEl = document.getElementById('sidebarUsername') || document.getElementById('usernameDisplay');
  const rankEl = document.getElementById('sidebarRank') || document.getElementById('userRankDisplay');
  if(userEl) userEl.textContent = user.username;
  if(rankEl) rankEl.textContent = user.rank;

  // hide all menu items first
  document.querySelectorAll('#mainMenu .menu-item, #mainMenu .sub-item').forEach(el => el.style.display = 'none');

  const pageVis = App.getPageVisibility(); // { RankName: [pageKey,...], ... }

  // reveal when allowed: two conditions
  // 1) data-min-rank numeric threshold (if present)
  // 2) pageVisibility config allows this page for some rank <= user's rank
  document.querySelectorAll('#mainMenu .menu-item, #mainMenu .sub-item').forEach(btn => {
    const min = Number(btn.getAttribute('data-min-rank') || 1);
    if(getRankValue(user.rank) < min) return; // hide due to min rank

    // get page key from onclick=showPage('xxx')
    const on = btn.getAttribute('onclick') || '';
    const m = on.match(/showPage\(['"](.+?)['"]\)/);
    const pageKey = m ? m[1] : null;

    if(pageKey && Object.keys(pageVis).length > 0){
      let allowed = false;
      for(const [rankName, pages] of Object.entries(pageVis)){
        if(Array.isArray(pages) && pages.includes(pageKey)){
          if(getRankValue(user.rank) >= getRankValue(rankName)){ allowed = true; break; }
        }
      }
      if(!allowed) return;
    }

    // if reached here: reveal
    btn.style.display = 'flex';
  });

  // focus first visible item (optional)
  const first = document.querySelector('#mainMenu .menu-item:not([style*="display: none"])');
  if(first){ document.querySelectorAll('#mainMenu .menu-item').forEach(el=>el.classList.remove('active')); first.classList.add('active'); }
}

/* ============================
   Guarded showPage (prevents direct access)
   ============================ */
function showPage(page){
  const logged = App.getLoggedUser();
  if(!logged){ window.location.href = 'index.html'; return; }
  const user = { username: logged.username, rank: logged.rank || 'Player' };

  const pageVis = App.getPageVisibility();
  if(Object.keys(pageVis).length > 0){
    let allowed = false;
    for(const [rankName,pages] of Object.entries(pageVis)){
      if(Array.isArray(pages) && pages.includes(page) && getRankValue(user.rank) >= getRankValue(rankName)){ allowed = true; break; }
    }
    if(!allowed){
      alert('You do not have permission to view this page.');
      return;
    }
  }

  // update active menu item
  document.querySelectorAll('#mainMenu .menu-item').forEach(el=>el.classList.remove('active'));
  const btn = Array.from(document.querySelectorAll('#mainMenu .menu-item')).find(b => (b.getAttribute('onclick')||'').includes(`showPage('${page}')`));
  if(btn) btn.classList.add('active');

  // set title and render page content
  const titleEl = document.getElementById('pageTitle');
  if(titleEl) titleEl.textContent = pageToTitle(page);
  renderForm(page);
}

/* helper page title */
function pageToTitle(k){ const map = { 'search':'Search','ban':'Ban','pban':'P-Ban','blacklist':'Blacklist','promote':'Promote','demote':'Demote','kick':'Kick','staff-password':'Staff Password','rank-editor':'Rank Editor','page-visibility':'Page Visibility' }; return map[k] || (k.charAt(0).toUpperCase()+k.slice(1)); }

/* ============================
   Pages rendering & handlers
   - minimal but fully functional
   ============================ */
const pagesConfig = {
  search: {
    title:'Search',
    fields:[{id:'q',label:'Username or ID',placeholder:'Write username or numeric ID',required:true}],
    onSubmit(values){ const out = document.getElementById('pageResult'); if(out) out.innerHTML = `<div class="user-card"><strong>${escapeHtml(values.q)}</strong><div style="color:#94a3b8">Click to open profile</div></div>`; }
  },
  ban: {
    title:'Ban',
    fields:[{id:'banUser',label:'Target',required:true},{id:'banReason',label:'Reason',required:true}],
    onSubmit(values){
      const actor = App.getLoggedUser();
      const check = canActOn(actor, values.banUser, 'ban');
      if(!check.allowed){ document.getElementById('pageResult').innerHTML = `<div style="color:#f87171">${escapeHtml(check.reason)}</div>`; return; }
      sendToRoblox('BAN',{target:values.banUser,reason:values.banReason}).then(()=> { submitAction('BAN',{target:values.banUser,reason:values.banReason},'Ban queued.'); });
    }
  },
  pban: {
    title:'P-Ban',
    fields:[{id:'pbanUser',label:'Target',required:true},{id:'pbanReason',label:'Reason',required:true}],
    onSubmit(values){ const actor = App.getLoggedUser(); const check = canActOn(actor, values.pbanUser, 'pban'); if(!check.allowed){ document.getElementById('pageResult').innerHTML = `<div style="color:#f87171">${escapeHtml(check.reason)}</div>`; return; } sendToRoblox('P-BAN',{target:values.pbanUser,reason:values.pbanReason}).then(()=> submitAction('P-BAN',{target:values.pbanUser,reason:values.pbanReason},'P-Ban queued.')); }
  },
  blacklist: {
    title:'Blacklist',
    fields:[{id:'blUser',label:'Target',required:true},{id:'blReason',label:'Reason',required:true}],
    onSubmit(values){ const actor = App.getLoggedUser(); const check = canActOn(actor, values.blUser, 'blacklist'); if(!check.allowed){ document.getElementById('pageResult').innerHTML = `<div style="color:#f87171">${escapeHtml(check.reason)}</div>`; return; } sendToRoblox('BLACKLIST',{target:values.blUser,reason:values.blReason}).then(()=> submitAction('BLACKLIST',{target:values.blUser,reason:values.blReason},'Blacklisted.')); }
  },
  promote: {
    title:'Promote',
    fields:[{id:'promUser',label:'Target',required:true},{id:'promRank',label:'New Rank',required:true},{id:'promReason',label:'Reason',required:false}],
    onSubmit(values){
      const actor = App.getLoggedUser();
      const check = canActOn(actor, values.promUser, 'promote');
      if(!check.allowed){ document.getElementById('pageResult').innerHTML = `<div style="color:#f87171">${escapeHtml(check.reason)}</div>`; return; }
      // update staffList + loggedUser if needed
      const staff = App.getStaffList();
      const idx = staff.findIndex(s => String(s.username).toLowerCase() === String(values.promUser).toLowerCase());
      if(idx !== -1){ staff[idx].rank = values.promRank; App.saveStaffList(staff); }
      const logged = App.getLoggedUser();
      if(logged && String(logged.username).toLowerCase() === String(values.promUser).toLowerCase()){ logged.rank = values.promRank; App.setLoggedUser(logged); initSidebarAndUI(); }
      sendToRoblox('PROMOTE',{target:values.promUser,newRank:values.promRank,reason:values.promReason}).then(()=> submitAction('PROMOTE',{target:values.promUser,newRank:values.promRank,reason:values.promReason},'Promoted.')); 
    }
  },
  demote: {
    title:'Demote',
    fields:[{id:'demUser',label:'Target',required:true},{id:'demRank',label:'New Rank',required:true},{id:'demReason',label:'Reason',required:false}],
    onSubmit(values){
      const actor = App.getLoggedUser();
      const check = canActOn(actor, values.demUser, 'demote');
      if(!check.allowed){ document.getElementById('pageResult').innerHTML = `<div style="color:#f87171">${escapeHtml(check.reason)}</div>`; return; }
      const staff = App.getStaffList();
      const idx = staff.findIndex(s => String(s.username).toLowerCase() === String(values.demUser).toLowerCase());
      if(idx !== -1){ staff[idx].rank = values.demRank; App.saveStaffList(staff); }
      const logged = App.getLoggedUser();
      if(logged && String(logged.username).toLowerCase() === String(values.demUser).toLowerCase()){ logged.rank = values.demRank; App.setLoggedUser(logged); initSidebarAndUI(); }
      sendToRoblox('DEMOTE',{target:values.demUser,newRank:values.demRank,reason:values.demReason}).then(()=> submitAction('DEMOTE',{target:values.demUser,newRank:values.demRank,reason:values.demReason},'Demoted.'));
    }
  },
  kick: {
    title:'Kick',
    fields:[{id:'kickUser',label:'Target',required:true},{id:'kickReason',label:'Reason',required:true}],
    onSubmit(values){ const actor = App.getLoggedUser(); const check = canActOn(actor, values.kickUser, 'kick'); if(!check.allowed){ document.getElementById('pageResult').innerHTML = `<div style="color:#f87171">${escapeHtml(check.reason)}</div>`; return; } sendToRoblox('KICK',{target:values.kickUser,reason:values.kickReason}).then(()=> submitAction('KICK',{target:values.kickUser,reason:values.kickReason},'Kicked.')); }
  },
  'rank-editor': { title:'Rank Editor', fields:[], onSubmit(){ } },
  'page-visibility': { title:'Page Visibility', fields:[], onSubmit(){ } },
  'staff-password': { title:'Staff Password', fields:[], onSubmit(){ } }
};

/* renderForm: generic renderer for pagesConfig */
function renderForm(pageKey){
  const area = document.getElementById('pageArea');
  if(!area) return;
  if(pageKey.endsWith('-logs')){ openLogPage(pageKey.replace('-logs',''), pageToTitle(pageKey.replace('-logs','')) + ' Logs'); return; }

  // special pages handled manually
  if(pageKey === 'rank-editor'){ renderRankEditor(area); return; }
  if(pageKey === 'page-visibility'){ renderPageVisibility(area); return; }
  if(pageKey === 'staff-password'){ renderStaffPasswords(area); return; }

  const conf = pagesConfig[pageKey];
  if(!conf){ area.innerHTML = `<div class="page-center"><p>Page not found</p></div>`; return; }

  let html = `<div class="page-center"><form id="form_${pageKey}" onsubmit="return false;" style="width:100%">`;
  for(const f of (conf.fields||[])){
    html += `<div class="form-field"><label class="field-label">${escapeHtml(f.label)}</label><input id="${f.id}" class="field-input" placeholder="${escapeHtml(f.placeholder||'')}" /></div>`;
  }
  html += `<div id="pageResult" style="margin-top:10px"></div>`;
  if(conf.onSubmit) html += `<div style="margin-top:10px"><button class="button" id="submit_${pageKey}">Submit</button></div>`;
  html += `</form></div>`;
  area.innerHTML = html;

  if(conf.onSubmit){
    document.getElementById(`submit_${pageKey}`).addEventListener('click', ()=>{
      const values = {};
      for(const f of (conf.fields||[])){
        values[f.id] = (document.getElementById(f.id)?.value || '').trim();
      }
      conf.onSubmit(values);
    });
  }
}

/* ======= Rank Editor UI (replace existing renderRankEditor & renderRankPermList) ======= */

const PERMISSIONS = [
  { key: 'ban', label: 'Ban' },
  { key: 'pban', label: 'P-Ban' },
  { key: 'blacklist', label: 'Blacklist' },
  { key: 'promote', label: 'Promote' },
  { key: 'demote', label: 'Demote' },
  { key: 'kick', label: 'Kick' },
  { key: 'rank_editor', label: 'Rank Editor' },
  { key: 'staff-password', label: 'Staff Password' }
];

function renderRankEditor(area){
  // area: DOM element or string id - if called from renderForm we pass the element
  const container = (typeof area === 'string') ? document.getElementById(area) : area;
  if(!container) {
    // fallback: find pageArea
    const pg = document.getElementById('pageArea');
    if(!pg) return;
    container = pg;
  }

  container.innerHTML = `
    <div style="padding:16px;">
      <h2 style="margin-bottom:12px">Rank Editor — Toggle Permissions</h2>
      <div style="color:#94a3b8;margin-bottom:12px">Tap on each permission to enable or disable it for each rank. Green is enabled, red is disabled.</div>
      <div id="rankEditorTableContainer" style="overflow:auto;border-radius:8px;padding:8px;background:#071029;"></div>
    </div>
  `;

  // ensure default structure: if not present create empty lists; make Warden have all perms by default
  const rp = App.getRankPermissions() || {};
  let changed = false;
  Object.keys(Ranks).forEach(rn => {
    if(!rp[rn]){ rp[rn] = []; changed = true; }
  });
  // ensure Warden has all PERMISSIONS (on first time only)
  if((rp['Warden'] || []).length === 0){
    rp['Warden'] = PERMISSIONS.map(p => p.key);
    changed = true;
  }
  if(changed) App.saveRankPermissions(rp);

  // render table
  renderRankPermList();
}

function renderRankPermList(){
  const wrap = document.getElementById('rankEditorTableContainer');
  if(!wrap) return;
  const rp = App.getRankPermissions() || {};

  // header row
  let html = `<table style="width:100%;border-collapse:collapse;color:#e6eef8"><thead><tr><th style="text-align:left;padding:8px;border-bottom:1px solid rgba(255,255,255,0.04)">Rank</th>`;
  PERMISSIONS.forEach(p => { html += `<th style="padding:8px;border-bottom:1px solid rgba(255,255,255,0.04);text-align:center">${escapeHtml(p.label)}</th>`; });
  html += `</tr></thead><tbody>`;

  Object.keys(Ranks).forEach(rankName => {
    html += `<tr><td style="padding:8px;border-bottom:1px solid rgba(255,255,255,0.03);vertical-align:middle"><strong>${escapeHtml(rankName)}</strong></td>`;
    PERMISSIONS.forEach(p => {
      const isOn = Array.isArray(rp[rankName]) && rp[rankName].includes(p.key);
      const color = isOn ? '#16a34a' : '#ef4444'; // green : red
      const title = isOn ? 'مفعلة — اضغط لإيقاف' : 'معطلة — اضغط للتفعيل';
      html += `<td style="padding:6px;border-bottom:1px solid rgba(255,255,255,0.03);text-align:center">
        <button class="perm-toggle-btn" data-rank="${escapeHtml(rankName)}" data-perm="${escapeHtml(p.key)}" title="${escapeHtml(title)}"
          style="cursor:pointer;border:none;padding:6px 10px;border-radius:8px;background:${color};color:#fff;font-weight:600;">
          ${isOn ? '✔' : '✖'}
        </button>
      </td>`;
    });
    html += `</tr>`;
  });

  html += `</tbody></table>`;
  wrap.innerHTML = html;

  // wire up buttons
  wrap.querySelectorAll('.perm-toggle-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const rank = btn.getAttribute('data-rank');
      const perm = btn.getAttribute('data-perm');
      togglePermissionForRank(rank, perm);
    });
  });
}

function togglePermissionForRank(rankName, permKey){
  const rp = App.getRankPermissions() || {};
  if(!rp[rankName]) rp[rankName] = [];
  const idx = rp[rankName].indexOf(permKey);
  if(idx === -1){
    // enable
    rp[rankName].push(permKey);
  } else {
    // disable (remove)
    rp[rankName].splice(idx,1);
  }
  App.saveRankPermissions(rp);
  // re-render table and update sidebar (in case user toggled their own permission)
  renderRankPermList();
  try { initSidebarAndUI(); } catch(e){/* ignore if not on dashboard */ }
}

/* simple prompt helper */
function showSimplePrompt(msg, cb){
  const res = prompt(msg);
  if(res === null) return;
  cb(res);
}

/* render page-visibility editor */
function renderPageVisibility(area){
  area.innerHTML = `<div class="page-center" style="padding:12px"><h2>Page Visibility</h2><div style="margin-bottom:8px;color:#94a3b8">Select a rank then check pages allowed.</div>
    <div style="display:flex;gap:12px"><div style="flex:1"><label>Rank</label><select id="pvRank" class="field-input">${Object.keys(Ranks).map(r=>`<option value="${r}">${r}</option>`).join('')}</select></div>
    <div style="flex:2"><label>Pages</label><div id="pvPages" style="display:flex;flex-direction:column;gap:6px;margin-top:6px"></div></div></div>
    <div style="margin-top:12px"><button class="button" id="savePv">Save</button></div><div id="pvResult" style="margin-top:10px"></div></div>`;

  const pageKeys = Array.from(new Set(Array.from(document.querySelectorAll('#mainMenu .menu-item')).map(b => {
    const on = b.getAttribute('onclick')||''; const m = on.match(/showPage\(['"](.+?)['"]\)/); return m?m[1]:null;
  }).filter(Boolean)));

  const container = document.getElementById('pvPages');
  container.innerHTML = pageKeys.map(p => `<label style="display:flex;align-items:center;gap:8px"><input type="checkbox" data-page="${escapeHtml(p)}"> ${escapeHtml(p)}</label>`).join('');
  const sel = document.getElementById('pvRank');
  const pv = App.getPageVisibility();
  function load(){ const rank = sel.value; const allowed = pv[rank]||[]; container.querySelectorAll('input[type="checkbox"]').forEach(cb => cb.checked = allowed.includes(cb.getAttribute('data-page'))); }
  sel.addEventListener('change', load); load();
  document.getElementById('savePv').addEventListener('click', ()=> {
    const rank = sel.value;
    const checked = Array.from(container.querySelectorAll('input[type="checkbox"]')).filter(c=>c.checked).map(c=>c.getAttribute('data-page'));
    const pv2 = App.getPageVisibility(); pv2[rank] = checked; App.savePageVisibility(pv2); initSidebarAndUI(); document.getElementById('pvResult').innerHTML = `<div class="form-result">Saved visibility for ${escapeHtml(rank)}</div>`;
  });
}

/* render staff-password page */
function renderStaffPasswords(area){
  area.innerHTML = `<div class="page-center" style="padding:12px"><h2>Staff Passwords</h2>
  <div style="display:flex;gap:8px;margin-bottom:8px"><input id="spaUser" class="field-input" placeholder="Username"><input id="spaPass" class="field-input" placeholder="Password"><button class="button" id="spaAdd">Add</button></div>
  <div id="spaResult"></div><div style="margin-top:12px"><h3>Active</h3><div id="spaList"></div></div></div>`;
  document.getElementById('spaAdd').addEventListener('click', ()=> {
    const user = (document.getElementById('spaUser').value||'').trim();
    const pass = (document.getElementById('spaPass').value||'').trim();
    if(!user || !pass) { document.getElementById('spaResult').innerText = 'Please fill both'; return; }
    const arr = App.getStaffPasswords(); arr.unshift({ id:Date.now(), staff:user, password:pass, addedBy:(App.getLoggedUser()||{}).username||'Unknown', time:new Date().toISOString(), removed:false }); App.saveStaffPasswords(arr); renderStaffPasswords(area);
  });
  renderStaffPasswordsList();
}
function renderStaffPasswordsList(){
  const el = document.getElementById('spaList'); if(!el) return;
  const arr = App.getStaffPasswords().filter(x=>!x.removed);
  if(arr.length===0) { el.innerHTML = `<div style="color:#94a3b8">No active</div>`; return; }
  el.innerHTML = arr.map(x => `<div style="padding:8px;border-radius:8px;background:#071029;color:#e6eef8;margin-bottom:8px"><strong>${escapeHtml(x.staff)}</strong> — ${escapeHtml(x.password)} <div style="color:#94a3b8;font-size:12px">Added ${new Date(x.time).toLocaleString()}</div></div>`).join('');
}

/* ============================
   Logs handling
   ============================ */
function submitAction(type, payload, message){
  const by = (App.getLoggedUser()||{}).username || 'Unknown';
  const logs = App.getLogs(); logs.unshift({ id:Date.now(), type, payload, by, time:new Date().toISOString() }); App.saveLogs(logs);
  if(document.getElementById('pageResult')) document.getElementById('pageResult').innerHTML = `<div class="form-result">${escapeHtml(message)}</div>`;
  // refresh logs view if necessary
  const pt = document.getElementById('pageTitle'); if(pt && pt.textContent.toLowerCase().includes('logs')) renderLogs();
}

/* renderLogs */
function renderLogs(){
  const area = document.getElementById('pageArea'); if(!area) return;
  const logs = App.getLogs();
  area.innerHTML = `<div style="padding:12px"><div style="display:flex;gap:8px"><input id="logSearch" class="field-input" placeholder="Search logs"><button class="button" id="exportLogs">Export</button></div><div id="logsList" style="margin-top:12px"></div></div>`;
  document.getElementById('logSearch').addEventListener('input', ()=> renderLogsList(document.getElementById('logSearch').value));
  document.getElementById('exportLogs').addEventListener('click', ()=> {
    const blob = new Blob([JSON.stringify(logs, null, 2)], {type:'application/json'}); const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = 'logs.json'; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
  });
  renderLogsList('');
}
function renderLogsList(filter){
  const list = document.getElementById('logsList'); if(!list) return;
  const q = (filter||'').toLowerCase();
  const logs = App.getLogs().filter(l => !q || JSON.stringify(l).toLowerCase().includes(q));
  if(logs.length===0) { list.innerHTML = `<div style="color:#94a3b8">No logs</div>`; return; }
  list.innerHTML = logs.map(l => `<div style="padding:10px;border-radius:8px;background:#071029;color:#e6eef8;margin-bottom:8px"><strong>${escapeHtml(l.type)}</strong> • ${escapeHtml(l.by)} • ${new Date(l.time).toLocaleString()}<div style="color:#94a3b8;margin-top:6px">${escapeHtml(JSON.stringify(l.payload))}</div></div>`).join('');
}

/* ============================
   Permission checks
   ============================ */
function hasPermissionFor(rankName, permission){
  const rp = App.getRankPermissions();
  if(rp[rankName] && Array.isArray(rp[rankName])) return rp[rankName].includes(permission);
  // default: Staff Manager (8) and above have all
  if(getRankValue(rankName) >= getRankValue('Staff Manager')) return true;
  return false;
}
function canActOn(actor, targetUsername, permissionName){
  if(!actor) return { allowed:false, reason:'Not logged in' };
  const owner = (App.getStaffList()[0]||{}).username || null;
  if(actor.username === owner) return { allowed:true };
  if(!hasPermissionFor(actor.rank, permissionName)) return { allowed:false, reason:'No permission: '+permissionName };
  if(!targetUsername) return { allowed:true };
  const target = App.getStaffList().find(s => String(s.username).toLowerCase() === String(targetUsername).toLowerCase());
  const targetRankVal = target ? getRankValue(target.rank) : 0;
  const actorRankVal = getRankValue(actor.rank);
  if(actorRankVal <= targetRankVal) return { allowed:false, reason:'Your rank is not higher than target' };
  return { allowed:true };
}

/* ============================
   Small helpers
   ============================ */
function findStaff(username){ return App.getStaffList().find(s => String(s.username).toLowerCase() === String(username).toLowerCase()) || null; }

/* ============================
   Bootstrapping per page
   - if index.html -> hook login button
   - if dashboard.html -> init UI + show default page
   ============================ */
async function boot(){
  await App.init({ autoLoadStaffJson: true });

  // determine page by presence of DOM elements
  if(document.getElementById('login-title') || document.getElementById('username') && document.getElementById('password')){
    // login page
    const btn = document.getElementById('loginBtn') || document.querySelector('button[onclick="login()"]') || document.querySelector('button[type="button"]');
    if(btn) btn.addEventListener('click', (e)=>{ e.preventDefault(); loginHandler(); });
    // optional: make Enter submit
    [document.getElementById('username'), document.getElementById('password')].forEach(inp => {
      if(inp) inp.addEventListener('keydown', (ev)=>{ if(ev.key === 'Enter') loginHandler(); });
    });
    return;
  }

  // else assume dashboard page
  const logged = App.getLoggedUser();
  if(!logged){ window.location.href = 'index.html'; return; }
  initSidebarAndUI();
  // default show 'search' page
  showPage('search');
}
document.addEventListener('DOMContentLoaded', boot);

/* ============================
   Expose some functions for HTML inline handlers (if your HTML uses showPage('x') directly)
   ============================ */
window.showPage = showPage;
window.sendToRoblox = sendToRoblox;
window.App = App;
window.pageToTitle = pageToTitle;
