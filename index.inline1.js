(function(){const $ = s => document.querySelector(s);
const app = $('#app');
const LS = k => { try { return localStorage.getItem(k); } catch(e){ return null; } };
const LSset = (k,v) => { try { localStorage.setItem(k,v); } catch(e){} };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = n => { const r = Math.round(n*100)/100; return (Number.isInteger(r) ? r : r.toFixed(2)); };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2,7);
const DAYS = ['ראשון','שני','שלישי','רביעי','חמישי','שישי','שבת'];
const BRICK = '<svg class="brick" viewBox="0 0 24 24" aria-hidden="true"><rect x="4.5" y="4" width="5.5" height="4" rx="1.2" fill="#E0443A" stroke="#9E211B" stroke-width="1.2"/><rect x="14" y="4" width="5.5" height="4" rx="1.2" fill="#E0443A" stroke="#9E211B" stroke-width="1.2"/><rect x="2" y="7.5" width="20" height="12.5" rx="2" fill="#D8322B" stroke="#9E211B" stroke-width="1.2"/><rect x="4.5" y="10" width="15" height="1.6" rx=".8" fill="#fff" opacity=".35"/></svg>';
const CATS = [['🍬','ממתקים'],[BRICK,'לגו'],['🎮','משחקים'],['👕','בגדים'],['🎁','מתנה למישהו'],['🍕','אוכל'],['🎟️','בילוי'],['📚','ספרים/ציוד'],['✨','אחר']];


let role = null;
let S = { settings:null, tx:[], req:[], loaded:{settings:false,tx:false}, online:true, canWrite:true, session:null, authChecked:false, me:null };
let lastBal = null;

/* ---------- Supabase ---------- */
const CFG = window.PM_CONFIG || {};
const configured = CFG.url && CFG.anonKey && !CFG.url.includes('YOUR-');
// error returned from Google sign-in (e.g. #error_description=...)
(function(){ try{
  const q = new URLSearchParams((location.hash||'').replace(/^#/,'') + '&' + (location.search||'').replace(/^\?/,''));
  const d = q.get('error_description'); if(d) setTimeout(()=>toast('הכניסה עם Google לא הצליחה: ' + d), 800);
}catch(e){} })();
// simple in-page lock instead of the browser's cross-tab lock, which can get stuck in some browsers (e.g. Samsung Internet)
let _lockChain = Promise.resolve();
const pageLock = (name, timeout, fn) => { const r = _lockChain.then(()=>fn()); _lockChain = r.catch(()=>{}); return r; };
const sb = configured && window.supabase ? window.supabase.createClient(CFG.url, CFG.anonKey, { auth:{ lock: pageLock, storageKey: 'hakupa-auth' } }) : null;
let channel = null, pollT = null;

function toEmail(u){
  const n = u.trim().toLowerCase();
  const local = /^[a-z0-9._-]+$/.test(n) ? n : 'u' + [...new TextEncoder().encode(n)].map(b=>b.toString(16).padStart(2,'0')).join('');
  return local + '@hakupa.app';
}
function checkUser(u){ u=u.trim(); if(u.length<2) return 'שם המשתמש קצר מדי'; if(u.length>20) return 'שם המשתמש ארוך מדי (עד 20 תווים)'; if(/[\s@]/.test(u)) return 'בלי רווחים ובלי @'; return ''; }
const GICON = '<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>';
const appUrl = () => location.origin + location.pathname;
const isGoogleUser = u => !!(u && ((u.app_metadata||{}).provider === 'google' || (u.identities||[]).some(i=>i.provider==='google')));
const googleEmail = u => { const i = (u && u.identities || []).find(x=>x.provider==='google'); return (i && i.identity_data && i.identity_data.email) || (u && !String(u.email||'').endsWith('@hakupa.app') ? u.email : ''); };
const displayName = u => { const m = (u && u.user_metadata) || {}; return m.username || m.full_name || m.name || googleEmail(u) || ''; };
function googleErr(e){
  const m = (e && e.message || '').toLowerCase();
  if(m.includes('provider is not enabled') || m.includes('unsupported provider')) return 'הכניסה עם Google עוד לא הופעלה בשרת (ראו הוראות ההגדרה)';
  if(m.includes('manual linking')) return 'צריך להפעיל "Allow manual linking" ב-Supabase (ראו הוראות ההגדרה)';
  if(m.includes('already linked') || m.includes('already exists')) return 'חשבון ה-Google הזה כבר משויך למשתמש אחר';
  return 'הכניסה עם Google לא הצליחה: ' + (e && e.message || '');
}
async function googleLogin(){
  const { error } = await sb.auth.signInWithOAuth({ provider:'google', options:{ redirectTo: appUrl(), queryParams:{ prompt:'select_account' } } });
  if(error) toast(googleErr(error));
}
function openLinkGoogle(){
  const uname = (S.me && S.me.username) || '';
  openSheet(`<h3>חיבור חשבון Google</h3>
    <div class="infobox">
      <p><span class="ib">1</span>בוחרים את חשבון ה-Google שלך.</p>
      <p><span class="ib">2</span>מזינים פעם אחת את שם המשתמש והסיסמה של הקופה, כדי לאשר שזה את/ה.</p>
      <p><span class="ib">3</span>מאז אפשר להיכנס עם Google, בלי סיסמה.</p>
    </div>
    <button class="gbtn" id="go2" style="margin-top:16px">${GICON}<span>המשך ל-Google</span></button>
    <button class="ghost" data-close>ביטול</button>`, ()=>{
    $('#go2').onclick = async ()=>{
      try{ localStorage.setItem('pm-linkuser', uname); }catch(e){}
      stopSync(); await sb.auth.signOut({ scope:'local' }).catch(()=>{});
      googleLogin();
    };
  });
}
async function unlinkGoogle(){
  if(!confirm('לנתק את חשבון ה-Google מהקופה? אפשר יהיה להיכנס שוב עם שם המשתמש והסיסמה.')) return;
  if(await safe(()=>rpc('kupa_unlink_me'), 'חשבון ה-Google נותק')) logout();
}
function authMsg(e){
  const m = (e && e.message || '').toLowerCase();
  if(m.includes('invalid login')) return 'שם משתמש או סיסמה לא נכונים';
  if(m.includes('already registered') || m.includes('already exists')) return 'שם המשתמש הזה כבר תפוס';
  if(m.includes('not confirmed')) return 'צריך לכבות את "Confirm email" ב-Supabase (ראו הוראות)';
  if(m.includes('password')) return 'הסיסמה צריכה להיות לפחות 6 תווים';
  if(m.includes('rate')) return 'יותר מדי ניסיונות, נסו שוב בעוד כמה דקות';
  return 'משהו השתבש: ' + (e && e.message || '');
}

async function rpc(fn, args){ const { data, error } = await sb.rpc(fn, args||{}); if(error) throw error; return data; }
async function refresh(){
  if(!S.me || !S.me.family) return;
  try{
    const d = await rpc('kupa_get');
    S.settings = d.settings; S.tx = d.tx||[]; S.req = d.requests||[];
    S.loaded = {settings:true,tx:true}; S.online = true;
  }catch(e){ S.online = false; S.loaded = {settings:true,tx:true}; }
  render();
  setTimeout(maybePrompts, 400);
}
function ping(){ if(channel) channel.send({type:'broadcast', event:'changed', payload:{}}); }
async function write(fn, args){ await rpc(fn, args); ping(); await refresh(); }
const store = {
  async updateSettings(obj){ await write('kupa_update_settings', {p_patch: obj}); },
  async addTx(t){ await write('kupa_add_tx', {p_tx: {id:uid(), ...t}}); },
  async delTx(id){ await write('kupa_del_tx', {p_id:id}); },
  async addReq(r){ await write('kupa_add_req', {p_req: {id:uid(), ...r}}); },
  async updReq(id,o){ await write('kupa_set_req_status', {p_id:id, p_status:o.status}); },
  async delReq(id){ await write('kupa_del_req', {p_id:id}); }
};

async function loadMe(){
  S.meError = null;
  try { S.me = await rpc('kupa_me'); }
  catch(e){ console.error(e); S.me = null; S.meError = (e && e.message) || 'error'; render(); return; }
  if(!S.me || typeof S.me !== 'object'){ S.me = null; S.meError = 'empty'; render(); return; }
  role = S.me && S.me.role;
  if(S.me && S.me.family) startSync(); else render();
}
function startSync(){
  stopSync();
  refresh();
  channel = sb.channel('kupa-'+S.me.family, {config:{broadcast:{self:false}}}).on('broadcast',{event:'changed'},refresh).subscribe();
  pollT = setInterval(()=>{ if(!document.hidden) refresh(); }, 30000);
}
function stopSync(){ if(channel){ sb.removeChannel(channel); channel=null; } clearInterval(pollT); }
document.addEventListener('visibilitychange', ()=>{ if(!document.hidden && S.me && S.me.family) refresh(); });

async function logout(){
  closeSheet(); stopSync(); await sb.auth.signOut({ scope: 'local' });
  S = { settings:null, tx:[], req:[], loaded:{settings:false,tx:false}, online:true, canWrite:true, session:null, authChecked:true, me:null };
  role = null; lastBal = null; render();
}

async function safe(fn, okMsg){
  try { await fn(); if(okMsg) toast(okMsg); return true; }
  catch(e){ console.error(e); toast(!navigator.onLine ? 'אין חיבור לאינטרנט' : (e && e.message && e.message.includes('not allowed')) ? 'אין הרשאה לפעולה הזאת' : 'השמירה לא הצליחה, נסו שוב'); return false; }
}
/* ---------- helpers ---------- */
// two pots: bonuses go to the bonus pot until the parent moves them to the main pot (a 'transfer' tx)
const inBonusPot = t => t.pot === 'bonus';
const transfers = () => S.tx.filter(t=>t.type==='transfer').reduce((a,t)=>a+(+t.amount||0),0);
const balance = () => S.tx.reduce((a,t)=>a+(t.type==='transfer'||inBonusPot(t)?0:(+t.amount||0)),0) + transfers();
const bonusBalance = () => Math.round((S.tx.reduce((a,t)=>a+(inBonusPot(t)?(+t.amount||0):0),0) - transfers())*100)/100;
function weekKey(date, payday){
  // start of the "allowance week" that contains date
  const d = new Date(date); d.setHours(0,0,0,0);
  const diff = (d.getDay() - payday + 7) % 7; d.setDate(d.getDate()-diff);
  return d.toISOString().slice(0,10);
}
function sched(st){
  st = st || {};
  return { period: st.period==='month'?'month':'week', every: Math.max(1,Math.min(12,Math.round(+st.every||1))),
    payday: +st.payday||0, monthDay: Math.max(1,Math.min(28,+st.monthDay||1)), anchor: +st.anchor || +st.created || 0 };
}
function weekStartOf(ts, payday){ const d=new Date(ts); d.setHours(0,0,0,0); d.setDate(d.getDate()-((d.getDay()-payday+7)%7)); return d; }
function monthIdxOf(ts, md){ const d=new Date(ts); let i=d.getFullYear()*12+d.getMonth(); if(d.getDate()<md) i--; return i; }
// key of the allowance period that contains ts (null = schedule hasn't started yet)
function periodKey(st, ts){
  const s = sched(st), anc = s.anchor || ts;
  if(s.period==='week'){
    const a = weekStartOf(anc, s.payday), c = weekStartOf(ts, s.payday);
    const w = Math.round((c-a)/(7*864e5)); if(w<0) return null;
    const b = new Date(a); b.setDate(b.getDate()+Math.floor(w/s.every)*s.every*7);
    return 'w:'+b.getFullYear()+'-'+(b.getMonth()+1)+'-'+b.getDate();
  }
  const a = monthIdxOf(anc, s.monthDay), c = monthIdxOf(ts, s.monthDay);
  if(c<a) return null;
  return 'm:'+(a+Math.floor((c-a)/s.every)*s.every);
}
// first payment date of a new schedule: the next payday, today included
function nextAnchor(r, ts){
  const t0 = new Date(ts); t0.setHours(0,0,0,0);
  if(r.period==='week'){ const d = weekStartOf(ts, r.payday); if(d < t0) d.setDate(d.getDate()+7); return d.getTime(); }
  let d = new Date(t0.getFullYear(), t0.getMonth(), r.monthDay);
  if(d < t0) d = new Date(t0.getFullYear(), t0.getMonth()+1, r.monthDay);
  return d.getTime();
}
function allowanceDue(){
  const st = S.settings; if(!st || !(+st.weekly>0)) return false;
  const now = Date.now(), k = periodKey(st, now), s = sched(st);
  if(!k || st.lastPaidKey === k) return false;
  if(!st.lastPaidKey && s.period==='week' && s.every===1 && st.lastPaidWeek === weekKey(now, s.payday)) return false; // older versions
  return true;
}
function scheduleText(st){
  const s = sched(st);
  if(s.period==='week') return (s.every===1?'כל שבוע':s.every===2?'כל שבועיים':`כל ${s.every} שבועות`)+' ביום '+DAYS[s.payday];
  return (s.every===1?'כל חודש':s.every===2?'כל חודשיים':`כל ${s.every} חודשים`)+' ב-'+s.monthDay+' לחודש';
}
function schedFields(st){
  const s = sched(st), amt = st ? (+st.weekly||0) : 20;
  return `<div class="field"><label for="wk">סכום דמי הכיס (₪)</label><input id="wk" type="number" inputmode="decimal" min="0" value="${amt}"></div>
    <div class="row2">
      <div class="field" style="flex:1"><label for="ev">כל כמה</label><input id="ev" type="number" inputmode="numeric" min="1" max="12" value="${s.every}"></div>
      <div class="field" style="flex:1.4"><label for="pr">שבועות או חודשים</label><select id="pr">
        <option value="week" ${s.period==='week'?'selected':''}>שבועות</option><option value="month" ${s.period==='month'?'selected':''}>חודשים</option></select></div>
    </div>
    <div class="field" id="fw"><label for="pd">באיזה יום בשבוע</label><select id="pd">${DAYS.map((d,i)=>`<option value="${i}" ${i===(st?s.payday:5)?'selected':''}>${d}</option>`).join('')}</select></div>
    <div class="field" id="fm"><label for="md">באיזה יום בחודש</label><select id="md">${Array.from({length:28},(_,i)=>`<option value="${i+1}" ${i+1===s.monthDay?'selected':''}>${i+1}</option>`).join('')}</select></div>
    <div class="hint" id="sh"></div>`;
}
function readSched(){
  return { weekly: Math.max(0,+$('#wk').value||0), period: $('#pr').value, every: Math.max(1,Math.min(12,Math.round(+$('#ev').value||1))),
    payday: +$('#pd').value, monthDay: +$('#md').value };
}
function bindSched(showFirst){
  const upd = ()=>{ const r = readSched(); $('#fw').style.display = r.period==='week'?'':'none'; $('#fm').style.display = r.period==='month'?'':'none';
    const first = showFirst && showFirst(r) ? ' · התשלום הראשון: ' + new Date(nextAnchor(r, Date.now())).toLocaleDateString('he-IL',{weekday:'long',day:'numeric',month:'numeric'}) : '';
    $('#sh').textContent = (r.weekly>0 ? '₪'+fmt(r.weekly)+' ' : '') + scheduleText(r) + first; };
  ['#wk','#ev','#pr','#pd','#md'].forEach(q=>{ $(q).addEventListener('input',upd); $(q).addEventListener('change',upd); });
  upd();
}
const names = () => ({ parent: (S.settings && S.settings.parentLabel) || 'אבא', child: (S.settings && S.settings.childName) || 'הבת' });
function when(ts){
  const d = new Date(ts), now = new Date();
  const day = 864e5, t0 = new Date(now.getFullYear(),now.getMonth(),now.getDate()).getTime();
  const hm = d.toLocaleTimeString('he-IL',{hour:'2-digit',minute:'2-digit'});
  if(ts >= t0) return 'היום, '+hm;
  if(ts >= t0-day) return 'אתמול, '+hm;
  return d.toLocaleDateString('he-IL',{day:'numeric',month:'numeric'});
}
function toast(m){ const t=$('#toast'); t.textContent=m; t.classList.add('on'); clearTimeout(toast._t); toast._t=setTimeout(()=>t.classList.remove('on'),2200); }

/* ---------- views ---------- */
function show(name, html, bind, sticky){
  if(sticky && app.dataset.view === name) return;
  app.dataset.view = name; app.innerHTML = html; bind && bind();
}
function render(){
  if(!sb) return show('nocfg', `<div class="pick"><h1>כמעט מוכן</h1><p>צריך להדביק את כתובת ה-Supabase והמפתח בקובץ config.js.</p></div>`);
  if(!S.authChecked && S.authSlow) return show('authslow', `<div class="pick"><h1>השרת לא עונה</h1>
    <p>הנתונים שמורים, אבל כרגע אין חיבור לשרת של הקופה. בדקו את האינטרנט ונסו שוב בעוד כמה דקות.</p>
    <button class="primary" id="rt">לנסות שוב</button></div>`, ()=>{ $('#rt').onclick = ()=>location.reload(); });
  if(!S.authChecked) return show('load', '<div class="pick"><p>רגע…</p></div>');
  if(!S.session) return renderLogin();
  if(!S.me && S.meError) return show('meerr', `<div class="pick"><h1>לא הצלחנו להגיע לקופה</h1>
    <p>הנתונים שמורים, רק החיבור לא הצליח הפעם. בדקו את האינטרנט ונסו שוב.</p>
    <button class="primary" id="rt">לנסות שוב</button><button class="ghost" id="lo">יציאה מהחשבון</button></div>`,
    ()=>{ $('#rt').onclick = ()=>{ S.meError = null; render(); loadMe(); }; $('#lo').onclick = logout; });
  if(!S.me) return show('load', '<div class="pick"><p>פותחים את הקופה…</p></div>');
  if(!S.me.family) return renderSetup();
  if(!S.loaded.tx) return show('load', '<div class="pick"><p>פותחים את הקופה…</p></div>');
  renderMain();
}

let loginTab = 'in';
function renderLogin(){
  const up = loginTab === 'up';
  show('login-'+loginTab, `<div class="pick" style="text-align:right">
    <h1 style="text-align:center">הקופה שלנו</h1>
    <p style="text-align:center">${up ? 'הרשמה להורה. את המשתמש של הבת יוצרים מתוך האפליקציה.' : 'דמי כיס משותפים להורה ולילדה'}</p>
    <div class="chips" style="justify-content:center;margin-bottom:18px">
      <button class="chip ${up?'':'on'}" data-t="in">כניסה</button><button class="chip ${up?'on':''}" data-t="up">הרשמה (הורה)</button></div>
    <div class="field"><label for="un">שם משתמש</label><input id="un" autocomplete="username" autocapitalize="none" spellcheck="false"></div>
    <div class="field"><label for="pw">סיסמה</label><input id="pw" type="password" autocomplete="${up?'new-password':'current-password'}"></div>
    ${up?'<div class="field"><label for="pw2">שוב את הסיסמה</label><input id="pw2" type="password" autocomplete="new-password"></div>':''}
    <div class="err" id="er"></div>
    <button class="primary" id="go">${up?'יצירת חשבון':'כניסה'}</button>
    ${up ? '' : `<div class="or"><span>או</span></div>
    <button class="gbtn" id="gg">${GICON}<span>כניסה עם Google</span></button>
    <p class="hint" style="text-align:center;margin-top:10px">כניסה עם Google עובדת אחרי שמחברים את חשבון ה-Google למשתמש מתוך האפליקציה.</p>`}
  </div>`, ()=>{
    const gg = $('#gg'); if(gg) gg.onclick = googleLogin;
    app.querySelectorAll('[data-t]').forEach(b=>b.onclick=()=>{ loginTab=b.dataset.t; render(); });
    const go = async()=>{
      const u=$('#un').value, p=$('#pw').value, er=$('#er'); er.textContent='';
      const bad = checkUser(u); if(bad){ er.textContent=bad; return; }
      if(p.length<6){ er.textContent='הסיסמה צריכה להיות לפחות 6 תווים'; return; }
      $('#go').disabled = true;
      try{
        if(up){
          if(p !== $('#pw2').value){ er.textContent='הסיסמאות לא זהות'; return; }
          const { data, error } = await sb.auth.signUp({ email: toEmail(u), password: p, options:{ data:{ username: u.trim() } } });
          if(error) throw error;
          if(!data.session){ er.textContent='החשבון נוצר אבל דורש אישור מייל. צריך לכבות את "Confirm email" ב-Supabase.'; return; }
        } else {
          const { error } = await sb.auth.signInWithPassword({ email: toEmail(u), password: p });
          if(error) throw error;
        }
      }catch(e){ er.textContent = authMsg(e); }
      finally{ const g=$('#go'); if(g) g.disabled=false; }
    };
    $('#go').onclick = go;
    app.querySelectorAll('input').forEach(i=>i.addEventListener('keydown',e=>{ if(e.key==='Enter') go(); }));
  }, true);
}

function renderSetup(){
  show('setup', `<div class="pick" style="text-align:right">
    <h1 style="text-align:center">פותחים קופה</h1>
    <p style="text-align:center">כמה פרטים, ואפשר להתחיל. (אם את הילדה, בקשי מההורה ליצור לך משתמש.)</p>
    ${isGoogleUser(S.session.user)
      ? `<div class="linkbox">
          <b>נכנסת עם Google (${esc(googleEmail(S.session.user))})</b>
          <p>כבר יש לך קופה? הזינו פעם אחת את שם המשתמש והסיסמה שלה, ומעכשיו אפשר להיכנס עם Google.</p>
          <div class="field"><label for="lu">שם משתמש בקופה</label><input id="lu" autocomplete="username" autocapitalize="none" spellcheck="false" value="${esc(lsGet('linkuser')||'')}"></div>
          <div class="field"><label for="lp">סיסמה</label><input id="lp" type="password" autocomplete="current-password"></div>
          <div class="err" id="ler"></div>
          <button class="primary" id="lk">חיבור לקופה</button>
        </div>
        <div class="or"><span>או קופה חדשה</span></div>`
      : `<p class="hint" style="text-align:center">מחובר כ-<b>${esc(displayName(S.session.user))}</b>. אם כבר יש לך קופה, צא מהחשבון והתחבר עם המשתמש הנכון.</p>`}
    <div class="field"><label for="cn">שם הבת</label><input id="cn" placeholder="למשל: נועה" autocomplete="off"></div>
    <div class="field"><label for="pl">איך היא קוראת לך?</label><input id="pl" value="אבא" autocomplete="off"></div>
    ${schedFields(null)}
    <div class="field"><label for="sb">כמה כסף יש לה כבר עכשיו? (₪)</label><input id="sb" type="number" inputmode="decimal" min="0" value="0"></div>
    <div class="err" id="er"></div>
    <button class="primary" id="go">פתיחת הקופה</button>
    <button class="ghost" id="lo">יציאה מהחשבון</button>
  </div>`, ()=>{
    bindSched(()=>true);
    const lk = $('#lk'); if(lk) lk.onclick = async ()=>{
      const u = $('#lu').value.trim(), pw = $('#lp').value, er = $('#ler'); er.textContent = '';
      if(!u || !pw){ er.textContent = 'צריך שם משתמש וסיסמה'; return; }
      lk.disabled = true;
      try{
        await rpc('kupa_link_by_password', { p_username: u, p_password: pw });
        try{ localStorage.removeItem('pm-linkuser'); }catch(e){}
        toast('חשבון Google חובר לקופה ✓'); S.me = null; app.dataset.view = ''; await loadMe();
      }catch(e){
        const m = (e && e.message || '');
        er.textContent = m.includes('bad credentials') ? 'שם המשתמש או הסיסמה לא נכונים' : m.includes('could not find') || m.includes('does not exist') ? 'צריך להריץ את google-link.sql ב-Supabase' : 'החיבור לא הצליח: ' + m;
        lk.disabled = false;
      }
    };
    $('#lo').onclick = logout;
    $('#go').onclick = async () => {
      const cn = $('#cn').value.trim(); if(!cn){ $('#er').textContent='צריך שם כדי להמשיך'; return; }
      const st = { childName:cn, parentLabel:$('#pl').value.trim()||'אבא', ...readSched(), anchor:nextAnchor(readSched(), Date.now()), lastPaidKey:'', goal:null, created:Date.now() };
      const start = +$('#sb').value||0;
      $('#go').disabled = true;
      try{
        await rpc('kupa_create_family', { p_settings: st, p_username: displayName(S.session.user) });
        S.me = null; await loadMe();
        if(start>0) await safe(()=>store.addTx({amount:start,type:'start',note:'יתרת פתיחה',by:'parent',ts:Date.now()}));
      }catch(e){ $('#er').textContent='לא הצלחנו לפתוח את הקופה, נסו שוב'; const g=$('#go'); if(g) g.disabled=false; }
    };
  }, true);
}

function jarSVG(fill){
  const h = 150*Math.max(0,Math.min(1,fill)), y = 222-h;
  return `<svg viewBox="0 0 230 250" aria-hidden="true">
    <defs><clipPath id="jc"><path d="M50 62 Q40 70 40 92 L40 200 Q40 228 70 228 L160 228 Q190 228 190 200 L190 92 Q190 70 180 62 Z"/></clipPath></defs>
    <rect x="62" y="30" width="106" height="26" rx="8" fill="var(--gold)" stroke="var(--ink)" stroke-width="3"/>
    <rect x="98" y="38" width="34" height="6" rx="3" fill="var(--ink)"/>
    <g clip-path="url(#jc)"><rect x="30" y="${y}" width="170" height="${h+10}" fill="var(--gold)" opacity=".38"/>
      ${h>6?`<path d="M30 ${y} q20 -7 40 0 t40 0 t40 0 t40 0 t40 0" fill="none" stroke="var(--gold-deep)" stroke-width="2" opacity=".6"/>`:''}</g>
    <path d="M50 62 Q40 70 40 92 L40 200 Q40 228 70 228 L160 228 Q190 228 190 200 L190 92 Q190 70 180 62 Z" fill="var(--jar)" stroke="var(--ink)" stroke-width="3"/>
    <path d="M56 96 L56 180" stroke="var(--paper)" stroke-width="6" stroke-linecap="round" opacity=".7"/>
  </svg>`;
}

function txRow(t, N, isP, ro){
  const cat = t.cat ? CATS.find(c=>c[1]===t.cat) : null;
  const ic = t.type==='transfer'?'↪':t.streak?'🔥':t.walk?'🚶':t.type==='allowance'?'🪙':t.type==='bonus'?'⭐':t.type==='gift'?'🎁':t.type==='request'?'🙋':t.type==='start'?'🏦':t.type==='take'?'↩':(cat?cat[0]:'🛍️');
  const title = t.note || (t.type==='allowance'?'דמי כיס':t.type==='spend'?(t.cat||'הוצאה'):'');
  const by = t.by==='parent'?N.parent:N.child;
  const canDel = !ro && (isP || t.by==='child');
  return `<div class="row"><div class="ic">${ic}</div>
    <div class="tx"><div class="t">${esc(title)}</div><div class="s">${when(t.ts)} · ${esc(by)}${inBonusPot(t)?' · 🎁 קופת הבונוסים':''}</div></div>
    <div class="amt ${t.amount>=0?'p':'m'}">${t.amount>=0?'+':'−'}₪${fmt(Math.abs(t.amount))}</div>
    ${canDel?`<button class="del" data-del="${t.id}" aria-label="מחיקה">×</button>`:''}</div>`;
}

/* ---------- details tab ---------- */
let tab = 'home';
const det = { range:'month', filter:'all' };
const RANGES = [['month','החודש'],['prev','חודש שעבר'],['3m','3 חודשים'],['all','הכול']];
const IN_TYPES = { allowance:['🪙','דמי כיס'], bonus:['⭐','בונוסים'], gift:['🎁','מתנות'], request:['🙋','בקשות שאושרו'] };
function rangeBounds(r){
  const now = new Date(), m0 = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  if(r==='month') return [m0, Infinity];
  if(r==='prev') return [new Date(now.getFullYear(), now.getMonth()-1, 1).getTime(), m0];
  if(r==='3m') return [new Date(now.getFullYear(), now.getMonth()-2, 1).getTime(), Infinity];
  return [0, Infinity];
}
function barsHTML(groups, total, color){
  const rows = Object.values(groups).sort((a,b)=>b.sum-a.sum);
  if(!rows.length) return `<div class="bars"><div class="empty" style="padding:14px 0">אין כאן כלום בתקופה הזאת</div></div>`;
  return `<div class="bars">${rows.map(g=>`<div class="brow"><div class="bl"><span>${g.ic} ${esc(g.label)} <span style="color:var(--muted);font-size:14px">(${g.n})</span></span><span class="amt">₪${fmt(g.sum)}</span></div>
    <div class="bar"><i style="width:${total?Math.max(3,g.sum/total*100):0}%;background:${color}"></i></div></div>`).join('')}</div>`;
}
/* ---------- monthly summary ---------- */
let sumMonth = 0; // 0 = this month, -1 = last month...
function monthSummaryHTML(){
  const now = new Date(), m0 = new Date(now.getFullYear(), now.getMonth()+sumMonth, 1), m1 = new Date(m0.getFullYear(), m0.getMonth()+1, 1);
  const a = m0.getTime(), b = m1.getTime(), inMonth = t => t.ts>=a && t.ts<b;
  const c = walkCfg(S.settings), today = ymd(now);
  // school days so far (or the whole month, once it's over), without "no school" days
  let school = 0, walked = 0;
  for(const d = new Date(m0); d < m1; d.setDate(d.getDate()+1)){
    const k = ymd(d); if(k > today) break;
    if(!c.days.includes(d.getDay())) continue;
    if(c.walks.has(k)) walked++;
    else if(!c.off.has(k)) school++;
  }
  school += walked;
  let allow = 0, walkB = 0, walkN = 0, otherB = 0, otherN = 0, req = 0, takes = 0;
  S.tx.filter(inMonth).forEach(t=>{
    const v = +t.amount||0;
    if(t.type==='allowance') allow += v;
    else if(t.type==='bonus' && t.walk){ walkB += v; walkN++; }
    else if(t.type==='bonus'){ otherB += v; otherN++; }
    else if(t.type==='request') req += v;
    else if(t.type==='take') takes += v;
  });
  const bonus = walkB + otherB, total = allow + bonus + req + takes;
  const parts = [];
  if(allow) parts.push(`דמי כיס ₪${fmt(allow)}`);
  if(walkB) parts.push(`בונוסי הליכה ₪${fmt(walkB)}`);
  if(otherB) parts.push(`בונוסים אחרים ₪${fmt(otherB)}`);
  if(req) parts.push(`בקשות ₪${fmt(req)}`);
  let line = parts.join(' + ');
  if(takes) line += `${line?' ':''}− משיכות ₪${fmt(Math.abs(takes))}`;
  const name = m0.toLocaleDateString('he-IL', { month:'long', year:'numeric' });
  const arrow = d => `<svg width="12" height="12" viewBox="0 0 14 14" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  return `<div class="msum">
    <div class="msum-h"><b>📅 סיכום חודשי</b>
      <div class="nav"><button data-sm="-1" ${sumMonth<=-12?'disabled':''} aria-label="חודש קודם">${arrow('M5 2l5 5-5 5')}</button><span>${esc(name)}</span><button data-sm="1" ${sumMonth>=0?'disabled':''} aria-label="חודש הבא">${arrow('M9 2L4 7l5 5')}</button></div></div>
    <div class="msum-t">
      <div><span class="ic" aria-hidden="true">🚶</span><b>${walked}${c.on && school ? `<small>/${school}</small>` : ''}</b><span class="k">ימי הליכה</span></div>
      <div><span class="ic" aria-hidden="true">🎁</span><b>₪${fmt(bonus)}</b><span class="k">${walkN+otherN===1?'בונוס אחד':(walkN+otherN)+' בונוסים'}</span></div>
      <div class="tot"><span class="ic" aria-hidden="true">🪙</span><b>₪${fmt(total)}</b><span class="k">דמי כיס סה"כ</span></div>
    </div>
    ${line ? `<div class="msum-l">${line}${sumMonth===0?' · החודש עוד לא נגמר':''}</div>` : `<div class="msum-l">אין עדיין דמי כיס או בונוסים בחודש הזה</div>`}
  </div>`;
}

function detailsHTML(N, isP, ro){
  const [a,b] = rangeBounds(det.range);
  const inRange = S.tx.filter(t=>t.ts>=a && t.ts<b);
  const inc = {}, out = {}; let tin = 0, tout = 0;
  inRange.forEach(t=>{
    if(t.type==='start' || t.type==='transfer') return;
    if(t.amount > 0){
      const [ic,label] = t.walk ? ['🚶','בונוס הליכה לבית הספר'] : (IN_TYPES[t.type] || ['➕','אחר']);
      const g = inc[label] || (inc[label] = {ic,label,sum:0,n:0}); g.sum += t.amount; g.n++; tin += t.amount;
    } else if(t.amount < 0){
      let ic, label;
      if(t.type==='take'){ ic='↩'; label='משיכות ותיקונים'; }
      else { const c = t.cat ? CATS.find(x=>x[1]===t.cat) : null; ic = c ? c[0] : '🛍️'; label = c ? c[1] : 'בלי קטגוריה'; }
      const g = out[label] || (out[label] = {ic,label,sum:0,n:0}); g.sum += -t.amount; g.n++; tout += -t.amount;
    }
  });
  const list = inRange.filter(t => det.filter==='in' ? t.amount>0 : det.filter==='out' ? t.amount<0 : true);
  const net = tin - tout;
  return `
    ${monthSummaryHTML()}
    <div class="seg">${RANGES.map(([k,l])=>`<button class="chip ${det.range===k?'on':''}" data-range="${k}">${l}</button>`).join('')}</div>
    <div class="stats" style="margin-top:12px">
      <div class="stat"><div class="v" style="color:var(--mint)">+₪${fmt(tin)}</div><div class="k">נכנס</div></div>
      <div class="stat"><div class="v" style="color:var(--coral)">−₪${fmt(tout)}</div><div class="k">יצא</div></div>
      <div class="stat"><div class="v">${net<0?'−':''}₪${fmt(Math.abs(net))}</div><div class="k">${net>=0?'נחסך':'יותר הוצאות'}</div></div>
    </div>
    <div class="total"><h2>מאיפה הגיע הכסף</h2><span class="amt p">₪${fmt(tin)}</span></div>
    ${barsHTML(inc, tin, 'var(--mint)')}
    <div class="total"><h2>על מה הוצא</h2><span class="amt m">₪${fmt(tout)}</span></div>
    ${barsHTML(out, tout, 'var(--coral)')}
    <div class="total"><h2>כל התנועות</h2></div>
    <div class="seg" style="margin-top:0">${[['all','הכול'],['in','נכנס'],['out','יצא']].map(([k,l])=>`<button class="chip ${det.filter===k?'on':''}" data-flt="${k}">${l}</button>`).join('')}</div>
    <div class="list" style="margin-top:10px">${list.slice(0,200).map(t=>txRow(t,N,isP,ro)).join('') || '<div class="empty">אין תנועות בתקופה הזאת</div>'}</div>`;
}

/* ---------- school walk bonus ---------- */
const DSHORT = ['א','ב','ג','ד','ה','ו','ש'];
const WALK_NAME = 'בונוס הליכה לבית הספר';
let walkWeek = 0; // 0 = this week, -1 = last week...
function ymd(d){ return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); }
function walkCfg(st){
  st = st || {};
  const days = Array.isArray(st.walkDays) && st.walkDays.length ? st.walkDays.map(Number).sort() : [0,1,2,3,4];
  return { on: st.walkOn !== false, days,
    bonus: st.walkBonus == null ? 5 : +st.walkBonus,
    streakBonus: st.walkStreakBonus == null ? 5 : +st.walkStreakBonus,
    walks: new Set(Array.isArray(st.walks) ? st.walks : []), off: new Set(Array.isArray(st.noSchool) ? st.noSchool : []),
    from: /^\d{4}-\d{2}-\d{2}$/.test(st.walkRuleFrom||'') ? st.walkRuleFrom : null,
    resets: new Set(Array.isArray(st.walkResets) ? st.walkResets : []),
    sresets: new Set(Array.isArray(st.walkStreakResets) ? st.walkStreakResets : []) };
}
// same rule as the server: every 5 school days walked in a row = bonus, every 20 = streak bonus.
// "no school" days are skipped; today (not marked yet) doesn't break the run; a past school day without a walk does.
function runInfo(c){
  const today = ymd(new Date());
  const d = c.from ? new Date(c.from+'T00:00:00') : (()=>{ const x = new Date(); x.setHours(0,0,0,0); x.setDate(x.getDate()-63); return x; })();
  let run = 0, srun = 0, sopen = 0, sdays = 0, wrap = false, last = null; const m5 = [], m20 = [], at = {}, sat = {}, early = [], sEarly = [];
  for(let i=0; i<800; i++){
    const k = ymd(d); if(k > today) break;
    if(c.days.includes(d.getDay())){
      if(c.walks.has(k)){
        if(wrap){ sdays = 0; wrap = false; }
        run++; srun++; sdays++; at[k] = run; sat[k] = srun; last = k; if(run%5===0) m5.push(k);
        if(srun>=20){ m20.push(k); srun = 0; sdays = 0; }
        sopen = srun;
        // a bonus the parent gave early: the count toward the next 5 starts again (the 20-day streak goes on)
        if(c.resets.has(k)){ early.push(k); const dl = Math.ceil(run/5)*5 - run; run += dl; sopen = srun + dl; srun = sopen % 20; if(sopen >= 20) wrap = true; }
        // a streak bonus the parent gave early (e.g. at the end of a month): the count toward 20 starts again
        if(c.sresets.has(k)){ sEarly.push(k); srun = 0; sopen = 0; sdays = 0; wrap = false; }
      }
      else if(!(c.off.has(k) || k === today)){ run = 0; srun = 0; sopen = 0; sdays = 0; wrap = false; }
    }
    d.setDate(d.getDate()+1);
  }
  return { run, srun, sopen, sdays, m5, m20, at, sat, early, sEarly, last: run ? last : null };
}
function weekSun(offset){ const d = new Date(); d.setHours(0,0,0,0); d.setDate(d.getDate()-d.getDay()+7*offset); return d; }
function sunOf(k){ const d = new Date(k+'T00:00:00'); d.setDate(d.getDate()-d.getDay()); return d; }
// a week counts when every school day was walked or marked "no school", with at least one walk
function weekDone(c, sun){
  let walked = 0;
  const all = c.days.every(i=>{ const d=new Date(sun); d.setDate(d.getDate()+i); const k=ymd(d);
    if(c.walks.has(k)){ walked++; return true; } return c.off.has(k); });
  return all && walked > 0;
}
function runEndingAt(c, sun){ let n = 0; const k = new Date(sun); while(n < 60 && weekDone(c, k)){ n++; k.setDate(k.getDate()-7); } return n; }
function walkStreak(c){ const s0 = weekSun(0); if(weekDone(c, s0)) return runEndingAt(c, s0); return runEndingAt(c, weekSun(-1)); }
function isSchoolDayToday(c){ return c.days.includes(new Date().getDay()); }

function walkHTML(st, ro, isP){
  const c = walkCfg(st); if(!c.on) return '';
  const sun = weekSun(walkWeek), today = ymd(new Date()), afterHour = new Date().getHours() >= 8;
  const n = c.days.length;
  let done = 0, offN = 0;
  // each battery segment is also the day's button
  const segs = c.days.map((i, idx)=>{
    const d = new Date(sun); d.setDate(d.getDate()+i); const k = ymd(d);
    const on = c.walks.has(k), off = !on && c.off.has(k), fut = k > today, isToday = k === today;
    if(on) done++; if(off) offN++;
    const dis = ro || (isP ? false : (fut || off));
    const pct = n > 1 ? Math.round(idx/(n-1)*100) : 100;
    const shade = on ? `style="background:var(--mint);background:color-mix(in oklab, #A7E3BD, #11603E ${pct}%);color:${pct>45?'#fff':'#0E3B2A'}"` : '';
    const nudge = isToday && !on && !off && afterHour ? 'today' : '';
    const state = on ? 'הלכה' : off ? 'אין לימודים' : 'לא סומן';
    return `<button class="bseg ${on?'on':''} ${off?'off':''} ${fut&&!off?'future':''} ${nudge}" ${shade} data-walk="${k}" ${dis?'disabled':''} aria-label="${DAYS[i]} ${d.getDate()}.${d.getMonth()+1}: ${state}">${DSHORT[i]}</button>`;
  }).join('');
  const total = n - offN, left = total - done, full = weekDone(c, sun);
  const label = walkWeek===0 ? 'השבוע' : walkWeek===-1 ? 'שבוע שעבר' : walkWeek===1 ? 'שבוע הבא' : walkWeek===-2 ? 'לפני שבועיים' : walkWeek===2 ? 'בעוד שבועיים' : walkWeek<0 ? `לפני ${-walkWeek} שבועות` : `בעוד ${walkWeek} שבועות`;
  const R = runInfo(c), run = R.run, need = 5 - run % 5;
  const status = walkWeek !== 0 ? `${done}/${total} השבוע`
    : run > 0 && run % 5 === 0 && R.m5[R.m5.length-1] === today ? `<b>⚡ ${run} ימים ברצף! +₪${fmt(c.bonus)}</b>`
    : `רצף: ${run===1?'יום אחד':run+' ימים'} · עוד ${need===1?'יום':need+' ימים'} ל-₪${fmt(c.bonus)}`;
  let flames = '';
  if(c.streakBonus > 0 && walkWeek === 0){
    const sr = R.sopen, justHit = R.last && R.m20[R.m20.length-1] === R.last && !sr;
    const filled = justHit ? 4 : Math.min(4, Math.floor(sr / 5));
    flames = `<span class="flames" title="${justHit?20:Math.min(20,sr)} מתוך 20 ימים ברצף (בונוס רצף ₪${fmt(c.streakBonus)})" aria-label="רצף: ${filled} מתוך 4 חמישיות">🔥${[0,1,2,3].map(j=>`<i class="${j<filled?'on':''}"></i>`).join('')}</span>`;
  }
  const arrow = d => `<svg width="12" height="12" viewBox="0 0 14 14" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  return `<div class="walk">
    <div class="wh"><span class="wt"><b>🚶 ${WALK_NAME}</b><button class="info" data-a="walkinfo" aria-label="הסבר על ${WALK_NAME}">i</button></span>
      <div class="nav"><button data-wk="-1" ${walkWeek<=-8?'disabled':''} aria-label="שבוע קודם">${arrow('M5 2l5 5-5 5')}</button><span>${label}</span><button data-wk="1" ${walkWeek>=(isP?4:0)?'disabled':''} aria-label="שבוע הבא">${arrow('M9 2L4 7l5 5')}</button></div></div>
    <div class="batt ${full?'full':''}"><div class="cell">${segs}</div><span class="nub"></span></div>
    <div class="ws"><span>${status}</span>${flames}</div>
    ${isP && !ro && walkWeek === 0 && R.last && (run % 5 > 0 || (c.streakBonus > 0 && R.sopen >= 5 && !R.sEarly.includes(R.last))) ? `<div class="wearly">${run % 5 > 0 ? `<button class="linkbtn" data-a="walkearly">🎁 לתת את הבונוס כבר עכשיו</button>` : ''}${c.streakBonus > 0 && R.sopen >= 5 && !R.sEarly.includes(R.last) ? `<button class="linkbtn" data-a="streakearly">🏆 לסגור את הרצף ולתת בונוס רצף</button>` : ''}</div>` : ''}
  </div>`;
}

function openWalkInfo(){
  const st = S.settings || {}, c = walkCfg(st), isP = role==='parent', sc = sched(st);
  const allowance = +st.weekly || 0;
  // a month's pocket money + 4 full weeks + the streak bonus
  const perMonth = sc.period==='month' ? (sc.every===1 ? allowance : 0) : allowance * (sc.every===1 ? 4 : sc.every===2 ? 2 : 1);
  const top = perMonth + 4*c.bonus + c.streakBonus;
  const fullTxt = `הלכת 5 ימים ברצף לבית הספר? קיבלת בונוס של ₪${fmt(c.bonus)}.`;
  const streakTxt = c.streakBonus > 0 ? `הלכת 20 ימים ברצף? תקבלי בונוס נוסף של ₪${fmt(c.streakBonus)}${perMonth>0?` ותוכלי להגיע ל-₪${fmt(top)} דמי כיס בחודש הבא`:''}.` : '';
  openSheet(`<h3>🚶 ${WALK_NAME}</h3>
    <div class="infobox">
      <p><span class="ib">🔋</span>${fullTxt}</p>
      ${streakTxt ? `<p><span class="ib">🔥</span>${streakTxt}</p>` : ''}
    </div>
    ${isP ? `<p class="hint" style="margin:12px 0 0">הרצף נמשך גם משבוע לשבוע. ימים בלי לימודים לא נספרים ולא שוברים את הרצף; יום לימודים שעבר בלי הליכה מתחיל אותו מחדש.<br>לחיצה על יום בסוללה: הלכה ← אין לימודים ← ריק. ימים בלי לימודים אפשר לסמן גם מראש.<br>אפשר לתת את הבונוס גם לפני 5 ימים (למשל בסוף חודש) בכפתור "לתת את הבונוס כבר עכשיו", שמופיע רק אצלך. אחרי זה הספירה לבונוס הבא מתחילה מחדש, והרצף ל-20 יום נשמר.<br>אחרי 5 ימים ברצף לפחות אפשר גם לסגור את הרצף ולתת את בונוס הרצף לפני 20 יום, בכפתור "לסגור את הרצף ולתת בונוס רצף". הספירה ל-20 מתחילה מחדש, והבונוס של כל 5 ימים ממשיך כרגיל.</p>`
          : `<p class="hint" style="margin:12px 0 0">בכל יום שהלכת לבית הספר, תסמני ותראי כמה התקדמת</p>`}
    <button class="primary" data-close style="margin-top:16px">הבנתי</button>`);
}

function openWalkEarly(){
  const c = walkCfg(S.settings), R = runInfo(c), N = names();
  const part = R.run % 5;
  if(!part || !R.last) return;
  openSheet(`<h3>🎁 בונוס הליכה מוקדם</h3>
    <p class="hint" style="margin:0 0 14px">${esc(N.child)} הלכה ${part===1?'יום אחד':part+' ימים'} ברצף מתוך 5. אפשר לתת לה את הבונוס כבר עכשיו. הספירה לבונוס הבא תתחיל מחדש, והרצף ל-20 יום נשמר.</p>
    <div class="field big"><label for="eam">סכום הבונוס (₪)</label><input id="eam" type="number" inputmode="decimal" min="0" step="0.5" value="${c.bonus}"></div>
    <div class="err" id="eer"></div>
    <button class="primary" id="ego" style="background:var(--mint)">מתן הבונוס</button>
    <button class="ghost" data-close>ביטול</button>`, ()=>{
    $('#ego').onclick = async ()=>{
      const v = Math.round((+$('#eam').value||0)*100)/100;
      if(!(v>0)){ $('#eer').textContent = 'צריך סכום גדול מאפס'; return; }
      seen('cel5-'+R.last);
      if(await safe(()=>write('kupa_walk_early', { p_date: R.last, p_amount: v }), `₪${fmt(v)} נוספו לקופת הבונוסים של ${N.child} 🎉`)) closeSheet();
    };
  });
}

function openStreakEarly(){
  const c = walkCfg(S.settings), R = runInfo(c), N = names();
  if(!R.last || R.sopen < 5) return;
  const fives = Math.min(4, Math.floor(R.sopen/5));
  openSheet(`<h3>🏆 בונוס רצף עכשיו</h3>
    <p class="hint" style="margin:0 0 14px">${esc(N.child)} הלכה ${R.sdays} ימים ברצף (${fives===1?'חמישייה אחת':fives+' חמישיות'} מתוך 4). אפשר לסגור את הרצף עכשיו, למשל בסוף חודש, ולתת לה את בונוס הרצף. הספירה ל-20 תתחיל מחדש. הספירה לבונוס של 5 ימים ממשיכה כרגיל.</p>
    <div class="field big"><label for="sam">סכום בונוס הרצף (₪)</label><input id="sam" type="number" inputmode="decimal" min="0" step="0.5" value="${c.streakBonus}"></div>
    <div class="err" id="ser"></div>
    <button class="primary" id="sgo" style="background:var(--mint)">מתן בונוס הרצף</button>
    <button class="ghost" data-close>ביטול</button>`, ()=>{
    $('#sgo').onclick = async ()=>{
      const v = Math.round((+$('#sam').value||0)*100)/100;
      if(!(v>0)){ $('#ser').textContent = 'צריך סכום גדול מאפס'; return; }
      seen('cel5-'+R.last); seen('cels-'+R.last);
      if(await safe(()=>write('kupa_walk_streak_early', { p_date: R.last, p_amount: v }), `🏆 ₪${fmt(v)} נוספו לקופת הבונוסים של ${N.child}`)) closeSheet();
    };
  });
}

async function tapWalk(k){
  const c = walkCfg(S.settings), isP = role==='parent';
  const cur = c.walks.has(k) ? 'walk' : c.off.has(k) ? 'off' : 'none';
  const today = ymd(new Date());
  let next;
  if(isP){
    next = cur==='none' ? (k > today ? 'off' : 'walk') : cur==='walk' ? 'off' : 'none';
  } else {
    if(cur==='off') return;
    next = cur==='walk' ? 'none' : 'walk';
  }
  return setWalk(k, next);
}
async function setWalk(k, next){
  const c = walkCfg(S.settings);
  const before = runInfo(c);
  const w = new Set(c.walks), o = new Set(c.off);
  w.delete(k); o.delete(k); if(next==='walk') w.add(k); if(next==='off') o.add(k);
  S.settings = {...S.settings, walks:[...w], noSchool:[...o]}; render();
  const ok = await safe(()=>write('kupa_set_walk_day', {p_date:k, p_state:next}));
  if(ok){
    const after = runInfo(walkCfg(S.settings));
    const fresh = after.m5.filter(x=>!before.m5.includes(x));
    if(fresh.length){ const last = fresh[fresh.length-1]; fresh.forEach(x=>seen('cel5-'+x)); celebrate(last); }
    else if(before.m5.some(x=>!after.m5.includes(x))) toast('הבונוס הוסר, כי הרצף השתנה');
    else if(next==='walk') toast('סומן ✓');
  } else refresh();
}

/* ---------- encouragement + reminders ---------- */
const lsGet = k => { try { return localStorage.getItem('pm-'+k); } catch(e){ return null; } };
function seen(k){ try { localStorage.setItem('pm-'+k, '1'); } catch(e){} }
function pick(a){ return a[Math.floor(Math.random()*a.length)]; }
function celebrate(k){
  const c = walkCfg(S.settings), N = names(), isP = role==='parent', R = runInfo(c);
  const run = R.at[k] || 5;
  const sTx = S.tx.find(t=>String(t.id||'').startsWith('walkstreak-') && String(t.id).endsWith(k));
  const sAmt = sTx ? (+sTx.amount||0) : c.streakBonus;
  const streakHit = (c.streakBonus > 0 && R.m20.includes(k)) || !!sTx;
  const earlyTx = S.tx.find(t=>String(t.id||'').startsWith('walkearly-') && String(t.id).endsWith(k));
  const got = (R.m5.includes(k) ? (c.bonus||0) : 0) + (earlyTx ? (+earlyTx.amount||0) : 0) + (streakHit ? sAmt : 0);
  const title = isP ? `${esc(N.child)} הלכה ${run} ימים ברצף!`
    : pick([`כל הכבוד, ${esc(N.child)}!`, `איזה יופי, ${esc(N.child)}!`, `את אלופה, ${esc(N.child)}!`, `וואו, ${esc(N.child)}!`]);
  let body = isP ? `${run} ימי לימודים ברצף של הליכה לבית הספר.` : pick([`הלכת לבית הספר ${run} ימים ברצף. זה ממש לא מובן מאליו!`, `${run} ימים ברצף, יום אחרי יום. זה דורש התמדה, והצלחת!`, `${run} ימים של הליכה לבית הספר ברצף. את יכולה להיות גאה בעצמך!`]);
  if(got > 0) body += `<br><b class="bigplus">+₪${fmt(got)}</b> ${isP?'נוספו לקופת הבונוסים שלה':'נוספו לקופת הבונוסים שלך'}`;
  if(streakHit) body += sTx && !R.m20.includes(k) ? `<br>🏆 ${isP?'היא קיבלה':'קיבלת'} בונוס רצף של ₪${fmt(sAmt)} על ההתמדה!` : `<br>🔥 ${run} ימים ברצף! ${isP?'היא קיבלה':'קיבלת'} גם בונוס רצף של ₪${fmt(sAmt)}.`;
  else if(c.streakBonus > 0){
    const need = 20 - (R.sat[k] || run) % 20;
    body += `<br>🔥 עוד ${need} ימים ברצף לבונוס רצף של ₪${fmt(c.streakBonus)}${isP?'.':' — ממשיכים ככה!'}`;
  }
  openSheet(`<div class="cele"><div class="cele-ic">${streakHit?'🏆':'🎉'}</div><h3>${title}</h3><p>${body}</p>
    <button class="primary" data-close>${isP?'מעולה':'יש! 🙌'}</button></div>`);
}
function maybePrompts(){
  if(!S.settings || !S.me || !S.me.family || $('#scrim').classList.contains('on') || app.dataset.view !== 'main') return;
  const c = walkCfg(S.settings); if(!c.on) return;
  // 1) a 5-day bonus from the last two weeks that this device hasn't celebrated yet
  const R = runInfo(c), cut = (()=>{ const x = new Date(); x.setDate(x.getDate()-14); return ymd(x); })();
  const todo = [...new Set([...R.m5, ...R.early, ...R.sEarly])].sort().filter(k=>k >= cut && (R.sEarly.includes(k) ? !lsGet('cels-'+k) : !lsGet('cel5-'+k)));
  if(todo.length){ todo.forEach(k=>{ seen('cel5-'+k); seen('cels-'+k); }); celebrate(todo[todo.length-1]); return; }
  // 2) daily reminder on opening the app (her account): school day, after 8:00, today not marked yet
  if(role !== 'child' || S.canWrite === false) return;
  const now = new Date(), today = ymd(now);
  if(!isSchoolDayToday(c) || now.getHours() < 8 || c.walks.has(today) || c.off.has(today) || lsGet('rem-'+today)) return;
  seen('rem-'+today);
  const sun = weekSun(0);
  const missed = c.days.filter(i=>{ const d=new Date(sun); d.setDate(d.getDate()+i); const k=ymd(d); return k < today && !c.walks.has(k) && !c.off.has(k); }).length;
  openSheet(`<div class="cele"><div class="cele-ic">🎒</div><h3>${now.getHours()<12?'בוקר טוב':now.getHours()<17?'צהריים טובים':'ערב טוב'}, ${esc(names().child)}!</h3>
    <p>הלכת היום ברגל לבית הספר?${missed?`<br><small>יש עוד ${missed===1?'יום אחד':missed+' ימים'} השבוע שלא סימנת. אפשר לסמן אותם בכרטיס למעלה.</small>`:''}</p>
    <button class="primary" id="yes" style="background:var(--mint)">כן, הלכתי ✓</button>
    <button class="ghost" data-close>עוד לא</button></div>`, ()=>{
    $('#yes').onclick = ()=>{ closeSheet(); setWalk(today, 'walk'); };
  });
}

/* daily phone reminder: a repeating calendar event, Sun–Thu */
function nextSchoolDate(c){ const d = new Date(); d.setHours(0,0,0,0); for(let i=0;i<8;i++){ if(c.days.includes(d.getDay())) return d; d.setDate(d.getDate()+1); } return d; }
function icsDays(c){ return c.days.map(i=>['SU','MO','TU','WE','TH','FR','SA'][i]).join(','); }
function openRemind(){
  const c = walkCfg(S.settings);
  let time = lsGet('remtime') || '08:15';
  const daysTxt = c.days.map(i=>DSHORT[i]+"'").join(' ');
  openSheet(`<h3>⏰ תזכורת יומית בטלפון</h3>
    <p class="hint" style="margin:0 0 14px">אירוע חוזר ביומן של הטלפון, בימים ${daysTxt}, שמזכיר לסמן הליכה בקופה. ההתראה קופצת כמו כל אירוע ביומן.</p>
    <div class="field"><label for="rt">באיזו שעה?</label><input id="rt" type="time" value="${time}" style="direction:ltr;text-align:center"></div>
    <button class="primary" id="gcal">הוספה ל-Google Calendar</button>
    <button class="primary" id="ics" style="background:var(--lilac);margin-top:10px">הורדת קובץ יומן (סמסונג / אייפון)</button>
    <p class="hint" style="margin:12px 0 0">ב-Google Calendar ההתראה נקבעת לפי ברירת המחדל של היומן. כדאי לשנות אותה ל"בזמן האירוע".</p>
    <button class="ghost" data-close>סגירה</button>`, ()=>{
    const read = ()=>{ time = $('#rt').value || '08:15'; try{ localStorage.setItem('pm-remtime', time); }catch(e){} const [h,m] = time.split(':').map(Number); return {h, m}; };
    const url = location.origin + location.pathname;
    const title = '🚶 לסמן הליכה לבית הספר';
    const desc = 'לפתוח את הקופה ולסמן שהלכת היום: ' + url;
    const pad = x => String(x).padStart(2,'0');
    const stamp = (d,h,m) => d.getFullYear()+pad(d.getMonth()+1)+pad(d.getDate())+'T'+pad(h)+pad(m)+'00';
    $('#gcal').onclick = ()=>{
      const {h,m} = read(), d = nextSchoolDate(c), e = new Date(d); const em = m+5;
      const q = new URLSearchParams({ action:'TEMPLATE', text:title, details:desc, ctz:'Asia/Jerusalem',
        dates: stamp(d,h,m)+'/'+stamp(e, h + Math.floor(em/60), em%60), recur:'RRULE:FREQ=WEEKLY;BYDAY='+icsDays(c) });
      window.open('https://calendar.google.com/calendar/render?'+q.toString(), '_blank');
    };
    $('#ics').onclick = ()=>{
      const {h,m} = read(), d = nextSchoolDate(c);
      const now = new Date(), z = now.getUTCFullYear()+pad(now.getUTCMonth()+1)+pad(now.getUTCDate())+'T'+pad(now.getUTCHours())+pad(now.getUTCMinutes())+'00Z';
      const L = ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//hakupa//he','CALSCALE:GREGORIAN','METHOD:PUBLISH',
        'BEGIN:VTIMEZONE','TZID:Asia/Jerusalem',
        'BEGIN:DAYLIGHT','TZOFFSETFROM:+0200','TZOFFSETTO:+0300','TZNAME:IDT','DTSTART:19700327T020000','RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=FR;BYMONTHDAY=23,24,25,26,27,28,29','END:DAYLIGHT',
        'BEGIN:STANDARD','TZOFFSETFROM:+0300','TZOFFSETTO:+0200','TZNAME:IST','DTSTART:19701025T020000','RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU','END:STANDARD',
        'END:VTIMEZONE',
        'BEGIN:VEVENT','UID:hakupa-walk-'+Date.now()+'@hakupa','DTSTAMP:'+z,
        'DTSTART;TZID=Asia/Jerusalem:'+stamp(d,h,m),'DURATION:PT5M','RRULE:FREQ=WEEKLY;BYDAY='+icsDays(c),
        'SUMMARY:'+title,'DESCRIPTION:'+desc,'URL:'+url,
        'BEGIN:VALARM','ACTION:DISPLAY','DESCRIPTION:'+title,'TRIGGER:PT0M','END:VALARM',
        'END:VEVENT','END:VCALENDAR'];
      const blob = new Blob([L.join('\r\n')+'\r\n'], {type:'text/calendar;charset=utf-8'});
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'tizkoret-halicha.ics';
      document.body.appendChild(a); a.click(); setTimeout(()=>{ URL.revokeObjectURL(a.href); a.remove(); }, 1000);
      toast('הקובץ ירד. פותחים אותו כדי להוסיף ליומן');
    };
  });
}

function bonusPotHTML(isP, ro, N){
  const b = bonusBalance();
  if(b === 0 && !S.tx.some(t=>inBonusPot(t))) return '';
  return `<div class="bpot">
    <div class="bpot-ic" aria-hidden="true">🎁</div>
    <div class="bpot-t"><b>קופת הבונוסים: ${b<0?'−':''}₪${fmt(Math.abs(b))}</b>
      <small>${b>0 ? (isP ? 'מחכה להעברה לקופה הראשית' : 'אפשר להעביר לקופה שלך מתי שתרצי') : 'כל הבונוסים כבר עברו לקופה'}</small></div>
    ${!ro && b>0 ? `<button class="bpot-btn" data-a="transfer">העברה לקופה</button>` : ''}
  </div>`;
}
function openTransfer(){
  const b = bonusBalance(), N = names(), isP = role==='parent';
  openSheet(`<h3>🎁 העברה לקופה הראשית</h3>
    <p class="hint" style="margin:0 0 14px">בקופת הבונוסים יש ₪${fmt(b)}. ${isP ? `הסכום שתעביר יתווסף לקופה של ${esc(N.child)}.` : 'הסכום שתעבירי יתווסף לקופה שלך.'}</p>
    <div class="field big"><label for="tam">כמה להעביר? (₪)</label><input id="tam" type="number" inputmode="decimal" min="0" step="0.5" value="${b}"></div>
    <div class="err" id="ter"></div>
    <button class="primary" id="tgo" style="background:var(--mint)">העברה לקופה</button>
    <button class="ghost" data-close>ביטול</button>`, ()=>{
    $('#tgo').onclick = async ()=>{
      const v = Math.round((+$('#tam').value||0)*100)/100;
      if(!(v>0)){ $('#ter').textContent = 'צריך סכום גדול מאפס'; return; }
      if(v > b + 0.001){ $('#ter').textContent = `אפשר להעביר עד ₪${fmt(b)}`; return; }
      if(await safe(()=>store.addTx({amount:v, type:'transfer', note:'העברה מקופת הבונוסים', by:isP?'parent':'child', ts:Date.now()}), isP ? `₪${fmt(v)} עברו לקופה של ${N.child} 🎉` : `₪${fmt(v)} עברו לקופה שלך 🎉`)) closeSheet();
    };
    $('#tam').addEventListener('keydown',e=>{ if(e.key==='Enter') $('#tgo').click(); });
  });
}

function renderMain(){
  app.dataset.view = 'main';
  const N = names(), st = S.settings, bal = balance();
  const goal = st.goal && +st.goal.amount > 0 ? st.goal : null;
  const fill = goal ? bal/goal.amount : Math.min(1, bal/Math.max(50,(+st.weekly||20)*6));
  const grew = lastBal !== null && bal > lastBal; lastBal = bal;
  const isP = role === 'parent', ro = !S.canWrite;
  const pending = S.req.filter(r=>r.status==='pending');
  const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0,0,0,0);
  const mIn = S.tx.filter(t=>t.ts>=monthStart && t.amount>0 && t.type!=='start' && t.type!=='transfer').reduce((a,t)=>a+t.amount,0);
  const mOut = S.tx.filter(t=>t.ts>=monthStart && t.amount<0).reduce((a,t)=>a-t.amount,0);

  let goalLine = '';
  if(goal){
    const left = goal.amount - bal;
    goalLine = left > 0 ? `חוסכת ל<b>${esc(goal.name)}</b> · נשארו ₪${fmt(left)}` : `יש מספיק ל<b>${esc(goal.name)}</b>! 🎉`;
    goalLine += ro ? '' : ` <button data-a="goal">שינוי</button>`;
  } else if(!ro) goalLine = `<button data-a="goal">להציב מטרת חיסכון</button>`;

  let actions = '';
  if(!ro){
    actions = isP ? `
      <button class="act plus" data-a="allow"><span>＋</span>דמי כיס ₪${fmt(+st.weekly||0)}</button>
      <button class="act plus" data-a="bonus" style="background:var(--lilac)"><span>★</span>בונוס / סכום אחר</button>
      <button class="act minus" data-a="spend"><span>−</span>הוצאה</button>
      <button class="act soft" data-a="take"><span>↩</span>משיכה / תיקון</button>
      <button class="act soft wide" data-a="gift"><span>🎁</span>מתנה ממישהו אחר</button>` : `
      <button class="act minus" data-a="spend"><span>−</span>הוצאתי</button>
      <button class="act plus" data-a="gift"><span>＋</span>קיבלתי כסף</button>
      <button class="act soft wide" data-a="ask">🙋 בקשה מ${esc(N.parent)}</button>`;
  }

  const reqRows = S.req.slice(0,8).filter(r => isP ? r.status==='pending' : true).map(r=>`
    <div class="row req"><div class="ic">🙋</div>
      <div class="tx"><div class="t">${esc(r.note)||'בקשה'}</div><div class="s">${when(r.ts)} · ₪${fmt(r.amount)}</div></div>
      ${isP && !ro ? `<div class="btns"><button class="ok" data-ok="${r.id}">לאשר</button><button class="no" data-no="${r.id}">לא הפעם</button></div>`
        : `<span class="tag ${r.status==='approved'?'yes':r.status==='declined'?'nope':''}">${r.status==='approved'?'אושר':r.status==='declined'?'לא אושר':'ממתין'}</span>
           ${!isP && !ro && r.status!=='pending' ? `<button class="del" data-dr="${r.id}" aria-label="הסרה">×</button>`:''}`}
    </div>`).join('');

  const txRows = S.tx.slice(0,60).map(t=>txRow(t,N,isP,ro)).join('');

  app.innerHTML = `
    <div class="top"><div><h1>הקופה של ${esc(N.child)}</h1>
      <div class="sync">${S.online?'מסונכרן בין המכשירים':'אין חיבור, מציג נתונים אחרונים'}</div></div>
      <button class="who" id="sw" aria-label="החשבון שלי">${esc((S.me&&S.me.username)||(isP?N.parent:N.child))}</button></div>
    <nav class="tabs" role="tablist" aria-label="מסכים"><button role="tab" data-tab="home" aria-selected="${tab==='home'}"><span aria-hidden="true">🫙</span> הקופה</button><button role="tab" data-tab="details" aria-selected="${tab==='details'}"><span aria-hidden="true">📊</span> פירוט</button></nav>
    ${tab==='details' ? detailsHTML(N,isP,ro) : `
    ${walkHTML(st, ro, isP)}
    <div class="hero ${grew?'coin':''}">${jarSVG(fill)}
      <div class="bal"><div class="n" dir="ltr">${bal<0?'−':''}<small>₪</small>${fmt(Math.abs(bal))}</div><div class="l">${isP?'יש לה בקופה':'יש לי בקופה'}</div></div></div>
    <div class="goal">${goalLine}</div>
    ${bonusPotHTML(isP, ro, N)}
    ${isP && !ro && allowanceDue() ? `<div class="banner"><span>הגיע הזמן לדמי הכיס<br><small style="font-weight:400">${scheduleText(st)}</small></span><button data-a="allow">להוסיף ₪${fmt(+st.weekly)}</button></div>`:''}
    <div class="actions">${actions}</div>
    ${(isP ? pending.length : S.req.length) ? `<h2>${isP?'בקשות שמחכות לך':'הבקשות שלי'}</h2><div class="list">${reqRows}</div>`:''}
    <h2>החודש <button class="chip" data-tab="details" style="font-size:13px;padding:3px 10px;margin-inline-start:6px">לפירוט</button></h2>
    <div class="stats"><div class="stat"><div class="v" style="color:var(--mint)">+₪${fmt(mIn)}</div><div class="k">נכנס</div></div>
      <div class="stat"><div class="v" style="color:var(--coral)">−₪${fmt(mOut)}</div><div class="k">יצא</div></div></div>
    <h2>מה קרה בקופה</h2>
    <div class="list">${txRows || `<div class="empty">עוד אין תנועות. ${isP?'אפשר להתחיל מדמי הכיס הראשונים.':'כשתוציאי או תקבלי כסף, רשמי את זה כאן.'}</div>`}</div>
    `}
    <div class="foot">${isP && !ro ? '<button id="set">הגדרות</button>':''}</div>`;

  $('#sw').onclick = openAccount;
  app.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{ tab=b.dataset.tab; render(); window.scrollTo(0,0); });
  app.querySelectorAll('[data-sm]').forEach(b=>b.onclick=()=>{ sumMonth=Math.min(0,Math.max(-12,sumMonth+ +b.dataset.sm)); render(); });
  app.querySelectorAll('[data-range]').forEach(b=>b.onclick=()=>{ det.range=b.dataset.range; render(); });
  app.querySelectorAll('[data-walk]').forEach(b=>b.onclick=()=>tapWalk(b.dataset.walk));
  app.querySelectorAll('[data-wk]').forEach(b=>b.onclick=()=>{ walkWeek=Math.min(role==='parent'?4:0,Math.max(-8,walkWeek+ +b.dataset.wk)); render(); });
  app.querySelectorAll('[data-flt]').forEach(b=>b.onclick=()=>{ det.filter=b.dataset.flt; render(); });
  app.querySelectorAll('[data-a]').forEach(b=>b.onclick=()=>openAction(b.dataset.a));
  app.querySelectorAll('[data-del]').forEach(b=>b.onclick=()=>{ if(!confirm('למחוק את התנועה הזאת?')) return;
    const id = b.dataset.del;
    // an early walk bonus is undone on the server, which also restores the count toward the next bonus
    if(id.startsWith('walkearly-')) safe(()=>write('kupa_walk_early_undo', { p_id: id }), 'הבונוס בוטל');
    else if(id.startsWith('walkstreak-')) safe(()=>write('kupa_walk_streak_early_undo', { p_id: id }), 'בונוס הרצף בוטל');
    else safe(()=>store.delTx(id),'נמחק'); });
  app.querySelectorAll('[data-ok]').forEach(b=>b.onclick=()=>approve(b.dataset.ok,true));
  app.querySelectorAll('[data-no]').forEach(b=>b.onclick=()=>approve(b.dataset.no,false));
  app.querySelectorAll('[data-dr]').forEach(b=>b.onclick=()=>safe(()=>store.delReq(b.dataset.dr)));
  const s = $('#set'); if(s) s.onclick = openSettings;
}

function openAccount(){
  const me = S.me || {};
  openSheet(`<h3>${esc(me.username || 'החשבון שלי')}</h3>
    <p style="color:var(--muted);margin:0 0 16px">${role==='parent'?'חשבון הורה':'חשבון של '+esc(names().child)}</p>
    ${walkCfg(S.settings).on ? '<button class="primary" id="rem" style="background:var(--lilac);margin-bottom:10px">⏰ תזכורת יומית לסמן הליכה</button>' : ''}
    ${(()=>{ const u = S.session && S.session.user;
      return S.me && S.me.linked
        ? `<div class="gok">${GICON}<span>מחובר עם Google: <b>${esc(googleEmail(u))}</b></span></div><button class="linkbtn" id="ul" style="display:block;margin:-6px auto 14px">ניתוק Google</button>`
        : `<button class="gbtn" id="lg" style="margin-bottom:6px">${GICON}<span>חיבור חשבון Google</span></button>
           <p class="hint" style="margin:0 0 12px;text-align:center">אחרי החיבור אפשר להיכנס גם עם Google, בלי סיסמה.</p>`; })()}
    <button class="primary" id="lo">יציאה מהחשבון</button>
    <button class="ghost" data-close>סגירה</button>`, ()=>{ $('#lo').onclick = logout; const r=$('#rem'); if(r) r.onclick = openRemind; const lg=$('#lg'); if(lg) lg.onclick = openLinkGoogle; const ul=$('#ul'); if(ul) ul.onclick = unlinkGoogle; });
}
async function approve(id, yes){
  const r = S.req.find(x=>x.id===id); if(!r) return;
  if(yes){
    if(await safe(()=>store.updReq(id,{status:'approved',decidedAt:Date.now()})))
      await safe(()=>store.addTx({amount:+r.amount,type:'request',note:r.note||'בקשה שאושרה',by:'parent',ts:Date.now()}),'אושר והועבר לקופה');
  } else safe(()=>store.updReq(id,{status:'declined',decidedAt:Date.now()}),'הבקשה נדחתה');
}

/* ---------- sheets ---------- */
function openSheet(html, onOpen){
  $('#sheet').innerHTML = html; $('#scrim').classList.add('on');
  const f = $('#sheet').querySelector('input'); if(f) setTimeout(()=>f.focus(),60);
  const c = $('#sheet').querySelector('[data-close]'); if(c) c.onclick = closeSheet;
  onOpen && onOpen();
}
function closeSheet(){ $('#scrim').classList.remove('on'); }
$('#scrim').addEventListener('click', e=>{ if(e.target.id==='scrim') closeSheet(); });
document.addEventListener('keydown', e=>{ if(e.key==='Escape') closeSheet(); });

function openAction(a){
  if(a==='remind') return openRemind();
  if(a==='transfer') return openTransfer();
  if(a==='walkearly') return openWalkEarly();
  if(a==='streakearly') return openStreakEarly();
  if(a==='walkinfo') return openWalkInfo();
  const N = names(), st = S.settings, isP = role==='parent', by = isP?'parent':'child';
  if(a==='allow'){
    const k = periodKey(st, Date.now());
    safe(async()=>{ await store.addTx({amount:+st.weekly,type:'allowance',note:'דמי כיס',by:'parent',ts:Date.now()}); if(k) await store.updateSettings({lastPaidKey:k}); },'נוסף לקופה 🪙');
    return;
  }
  if(a==='goal'){
    const g = st.goal||{};
    openSheet(`<h3>מטרת חיסכון</h3>
      <div class="field"><label for="gn">בשביל מה חוסכים?</label><input id="gn" value="${esc(g.name||'')}" placeholder="למשל: אוזניות"></div>
      <div class="field big"><label for="ga">כמה זה עולה? (₪)</label><input id="ga" type="number" inputmode="decimal" min="1" value="${g.amount||''}"></div>
      <div class="err" id="er"></div>
      <button class="primary" id="sv">שמירת המטרה</button>
      ${st.goal?'<button class="ghost" id="rm">להסיר את המטרה</button>':'<button class="ghost" data-close>ביטול</button>'}`, ()=>{
      $('#sv').onclick = async()=>{ const n=$('#gn').value.trim(), v=+$('#ga').value; if(!n||!(v>0)){ $('#er').textContent='צריך שם וסכום'; return; }
        if(await safe(()=>store.updateSettings({goal:{name:n,amount:v}}),'המטרה נשמרה')) closeSheet(); };
      const rm=$('#rm'); if(rm) rm.onclick = async()=>{ if(await safe(()=>store.updateSettings({goal:null}),'המטרה הוסרה')) closeSheet(); };
    });
    return;
  }
  const cfg = {
    spend:{t: isP?'הוצאה מהקופה':'הוצאתי', btn:'רישום ההוצאה', sign:-1, type:'spend', cats:true, ph:'על מה?'},
    gift:{t: isP?'מתנה ממישהו אחר':'קיבלתי כסף', btn:'הוספה לקופה', sign:1, type:'gift', ph:'ממי? (למשל: סבתא)', hint: isP?'לא נספר בתקציב, כי זה לא כסף שנתת.':''},
    bonus:{t:'בונוס / סכום אחר', btn:'הוספה לקופת הבונוסים', sign:1, type:'bonus', ph:'על מה? (למשל: עזרה בבית)', hint:'הבונוס נכנס לקופת הבונוסים, ועובר לקופה הראשית כשתחליט.'},
    take:{t:'משיכה / תיקון', btn:'הורדה מהקופה', sign:-1, type:'take', ph:'סיבה'},
    ask:{t:'בקשה מ'+N.parent, btn:'שליחת הבקשה', sign:1, type:'ask', ph:'בשביל מה?'}
  }[a];
  let cat = null;
  openSheet(`<h3>${esc(cfg.t)}</h3>
    <div class="field big"><label for="am">סכום (₪)</label><input id="am" type="number" inputmode="decimal" min="0" step="0.5" placeholder="0"></div>
    ${cfg.hint?`<p class="hint" style="margin:-6px 0 12px">${cfg.hint}</p>`:''}
    ${cfg.cats?`<div class="field"><label>קטגוריה</label><div class="chips">${CATS.map(c=>`<button class="chip" data-c="${c[1]}">${c[0]} ${c[1]}</button>`).join('')}</div></div>`:''}
    <div class="field"><label for="nt">${cfg.cats?'פירוט (לא חובה)':'הערה'}</label><input id="nt" placeholder="${esc(cfg.ph)}" autocomplete="off"></div>
    <div class="err" id="er"></div>
    <button class="primary" id="sv">${esc(cfg.btn)}</button>
    <button class="ghost" data-close>ביטול</button>`, ()=>{
    $('#sheet').querySelectorAll('[data-c]').forEach(b=>b.onclick=()=>{ cat = cat===b.dataset.c?null:b.dataset.c; $('#sheet').querySelectorAll('[data-c]').forEach(x=>x.classList.toggle('on',x.dataset.c===cat)); });
    $('#sv').onclick = async()=>{
      const v = Math.round((+$('#am').value||0)*100)/100; const note = $('#nt').value.trim();
      if(!(v>0)){ $('#er').textContent='כמה כסף? צריך סכום גדול מאפס'; return; }
      if(cfg.sign<0 && v>balance() && !isP){ if(!confirm('זה יותר ממה שיש בקופה. לרשום בכל זאת?')) return; }
      let ok;
      if(cfg.type==='ask') ok = await safe(()=>store.addReq({amount:v,note,status:'pending',ts:Date.now()}),'הבקשה נשלחה ל'+N.parent);
      else ok = await safe(()=>store.addTx({amount:cfg.sign*v,type:cfg.type,note:note||(cfg.cats?(cat||''):''),cat:cat||null,by,ts:Date.now(),...(cfg.type==='bonus'?{pot:'bonus'}:{})}), cfg.type==='bonus'?'נוסף לקופת הבונוסים':cfg.sign>0?'נוסף לקופה':'נרשם');
      if(ok) closeSheet();
    };
    $('#am').addEventListener('keydown',e=>{ if(e.key==='Enter') $('#sv').click(); });
  });
}

/* ---------- link to the budget app ---------- */
async function sha256hex(t){ const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)); return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join(''); }
async function makeBudgetCode(){
  if(S.settings.budgetKeyHash && !confirm('ליצור קוד חדש? הקוד הקודם יפסיק לעבוד, וצריך יהיה להדביק את החדש באפליקציית התקציב.')) return;
  const a = new Uint8Array(24); crypto.getRandomValues(a);
  const secret = [...a].map(x=>x.toString(16).padStart(2,'0')).join('');
  const hash = await sha256hex(secret);
  if(!(await safe(()=>store.updateSettings({ budgetKeyHash: hash })))) return;
  const code = 'KUPA1:' + btoa(unescape(encodeURIComponent(JSON.stringify({ u: CFG.url, k: CFG.anonKey, s: secret, n: names().child }))));
  // the budget app runs on the same site, so in this browser it can pick the code up by itself
  try{ localStorage.setItem('kupaBudgetLink', code); }catch(e){}
  $('#bkOut').innerHTML = `<p class="hint" style="margin:8px 0 6px">באפליקציית התקציב: הגדרות ← "הקופה (דמי כיס)" ← הדבקת הקוד. בדפדפן הזה הקוד יזוהה לבד.</p>
    <textarea id="bkCode" readonly rows="3" style="width:100%;direction:ltr;font-size:12px;border-radius:10px;border:1.5px solid var(--line);background:var(--bg);color:var(--ink);padding:8px">${esc(code)}</textarea>
    <button class="primary" id="bkCopy" style="background:var(--lilac);margin-top:6px">העתקת הקוד</button>`;
  $('#bkCopy').onclick = async ()=>{ try{ await navigator.clipboard.writeText(code); toast('הקוד הועתק'); }catch(e){ $('#bkCode').select(); toast('סמנו והעתיקו את הקוד'); } };
  toast('קוד החיבור נוצר');
}

function openSettings(){
  const st = S.settings, kids = (S.me.members||[]).filter(m=>m.role==='child');
  openSheet(`<h3>הגדרות</h3>
    <div class="field"><label for="cn">שם הבת</label><input id="cn" value="${esc(st.childName)}"></div>
    <div class="field"><label for="pl">איך היא קוראת לך?</label><input id="pl" value="${esc(st.parentLabel||'אבא')}"></div>
    <h2>דמי כיס</h2>
    ${schedFields(st)}
    <h2>בונוס הליכה לבית הספר</h2>
    <label style="display:flex;align-items:center;gap:8px;margin-bottom:12px"><input type="checkbox" id="won" ${walkCfg(st).on?'checked':''} style="width:20px;height:20px"> פעיל</label>
    <div class="row2">
      <div class="field" style="flex:1"><label for="wb">על שבוע מלא (₪)</label><input id="wb" type="number" inputmode="decimal" min="0" value="${walkCfg(st).bonus}"></div>
      <div class="field" style="flex:1"><label for="wsb">על 4 שבועות ברצף (₪)</label><input id="wsb" type="number" inputmode="decimal" min="0" value="${walkCfg(st).streakBonus}"></div>
    </div>
    <div class="field"><label>ימי לימודים</label><div class="chips">${DAYS.map((d,i)=>`<button class="chip ${walkCfg(st).days.includes(i)?'on':''}" data-wd="${i}">${d}</button>`).join('')}</div></div>
    <button class="linkbtn" id="rem2" style="margin:0 0 14px">⏰ תזכורת יומית בטלפון</button>
    <button class="primary" id="sv">שמירה</button>
    <h2>המשתמש של ${esc(st.childName)}</h2>
    ${kids.length ? `
      <div class="stat" style="margin-bottom:10px"><div class="k">שם המשתמש שלה</div><div style="font-weight:600;font-size:19px">${esc(kids[0].username)}</div></div>
      <div class="field"><label for="np">סיסמה חדשה בשבילה (אם שכחה)</label><input id="np" type="text" autocomplete="off" style="direction:ltr"></div>
      <div class="err" id="er"></div>
      <button class="primary" id="rp" style="background:var(--lilac)">החלפת הסיסמה שלה</button>` : `
      <div class="field"><label for="cu">שם משתמש בשבילה</label><input id="cu" autocomplete="off" autocapitalize="none" spellcheck="false"></div>
      <div class="field"><label for="cp">סיסמה בשבילה (לפחות 6 תווים)</label><input id="cp" type="text" autocomplete="off" style="direction:ltr"></div>
      <div class="err" id="er"></div>
      <button class="primary" id="mk" style="background:var(--lilac)">יצירת המשתמש שלה</button>`}
    <h2>חיבור לאפליקציית התקציב</h2>
    <p class="hint" style="margin:0 0 10px">${st.budgetKeyHash ? '✓ מחובר. התקציב מקבל כל חודש את הסכום שנתת: דמי כיס, בונוסים ובקשות שאישרת, פחות משיכות.' : 'אפליקציית "מנהל התקציב שלי" תקבל כל חודש את הסכום שנתת בפועל: דמי כיס, בונוסים ובקשות שאישרת, פחות משיכות.'}</p>
    <button class="linkbtn" id="bk" style="margin:0 0 6px">${st.budgetKeyHash ? 'יצירת קוד חדש (הקוד הקודם יפסיק לעבוד)' : '🔗 יצירת קוד חיבור'}</button>
    <div id="bkOut"></div>
    <button class="ghost" data-close>סגירה</button>`, ()=>{
    $('#bk').onclick = makeBudgetCode;
    const old = sched(st);
    const changed = r => r.period!==old.period || r.every!==old.every || (r.period==='week' ? r.payday!==old.payday : r.monthDay!==old.monthDay);
    bindSched(changed);
    $('#sheet').querySelectorAll('[data-wd]').forEach(b=>b.onclick=()=>b.classList.toggle('on'));
    $('#rem2').onclick = openRemind;
    $('#sv').onclick = async()=>{
      const r = readSched();
      const wd = [...$('#sheet').querySelectorAll('[data-wd].on')].map(b=>+b.dataset.wd);
      if(!wd.length){ toast('צריך לבחור לפחות יום לימודים אחד'); return; }
      r.walkOn = $('#won').checked; r.walkBonus = Math.max(0,+$('#wb').value||0); r.walkStreakBonus = Math.max(0,+$('#wsb').value||0); r.walkDays = wd;
      const o = { childName:$('#cn').value.trim()||st.childName, parentLabel:$('#pl').value.trim()||'אבא', ...r };
      // a new schedule starts from the next payment date
      if(changed(r)){ o.anchor = nextAnchor(r, Date.now()); o.lastPaidKey = ''; }
      if(await safe(()=>store.updateSettings(o),'נשמר')) closeSheet();
    };
    const mk = $('#mk'); if(mk) mk.onclick = async()=>{
      const u=$('#cu').value, p=$('#cp').value, er=$('#er'); er.textContent='';
      const bad = checkUser(u); if(bad){ er.textContent=bad; return; }
      if(p.length<6){ er.textContent='הסיסמה צריכה להיות לפחות 6 תווים'; return; }
      mk.disabled = true;
      try{
        // separate client, so creating her account doesn't log you out
        const tmp = window.supabase.createClient(CFG.url, CFG.anonKey, { auth:{ persistSession:false, autoRefreshToken:false, storageKey:'kupa-tmp' } });
        const { data, error } = await tmp.auth.signUp({ email: toEmail(u), password: p, options:{ data:{ username: u.trim() } } });
        if(error) throw error;
        if(!data.user || !data.session){ throw new Error('not confirmed'); }
        await rpc('kupa_add_child', { p_user_id: data.user.id, p_username: u.trim() });
        S.me = await rpc('kupa_me'); closeSheet();
        toast('נוצר! שם משתמש: '+u.trim());
      }catch(e){ er.textContent = authMsg(e); mk.disabled = false; }
    };
    const rp = $('#rp'); if(rp) rp.onclick = async()=>{
      const p=$('#np').value, er=$('#er'); if(p.length<6){ er.textContent='לפחות 6 תווים'; return; }
      if(await safe(()=>rpc('kupa_reset_child_password', { p_user_id: kids[0].user_id, p_password: p }), 'הסיסמה שלה הוחלפה')) closeSheet();
    };
  });
}

/* ---------- start ---------- */
if(sb){
  // don't wait forever if the server doesn't answer
  const authTimer = setTimeout(()=>{ if(!S.authChecked){ S.authSlow = true; render(); } }, 10000);
  sb.auth.getSession().then(({data})=>{ clearTimeout(authTimer); S.authSlow = false; S.session = data.session && !data.session.user.is_anonymous ? data.session : null; S.authChecked = true; if(S.session) loadMe(); else render(); })
    .catch(e=>{ clearTimeout(authTimer); console.error(e); S.authSlow = true; render(); });
  sb.auth.onAuthStateChange((ev, session)=>{
    if(session && session.user.is_anonymous) session = null;
    const was = S.session && S.session.user.id;
    S.session = session; S.authChecked = true;
    if(session && session.user.id !== was){ S.me = null; render(); loadMe(); }
    else if(!session && was){ stopSync(); S.me=null; role=null; render(); }
  });
}
render();
})();
