/* Web quản trị công ty — khung, đăng nhập, điều hướng */
(function(){
const{esc,$,$$,toast,avatar}=UI;
let S=CC.Store.load();
const today=CC.ymd(new Date());
const A=window.A={
  get S(){return S},today,
  get tid(){return S.session.adminTenant},
  get T(){return S.tenants.find(t=>t.id===A.tid)},
  get D(){return S.data[A.tid]},
  get me(){return A.D.employees.find(e=>e.id===S.session.adminUser)},
  get isAdmin(){return A.me&&A.me.role==='admin'},
  // Quản lý chỉ thấy phòng mình + phòng con — bản thật: backend lọc, không phải giao diện
  scopeDepts(){if(A.isAdmin)return null;const ids=new Set([A.me.dept]);let grow=true;while(grow){grow=false;for(const d of A.D.depts)if(d.parent&&ids.has(d.parent)&&!ids.has(d.id)){ids.add(d.id);grow=true}}return ids},
  emps(all=false){const sc=A.scopeDepts();return A.D.employees.filter(e=>(all||e.status==='active')&&(!sc||sc.has(e.dept)))},
  save(){CC.Store.save(S)},
  log(what){const n=new Date();A.D.audit.unshift({at:today+' '+CC.pad(n.getHours())+':'+CC.pad(n.getMinutes()),who:A.me.name,what});A.save()},
  dept:id=>A.D.depts.find(d=>d.id===id),branch:id=>A.D.branches.find(b=>b.id===id),shift:id=>A.D.shifts.find(s=>s.id===id),emp:id=>A.D.employees.find(e=>e.id===id),
  pendingCount(){const ids=new Set(A.emps(true).map(e=>e.id));return A.D.records.filter(r=>r.status==='pending'&&ids.has(r.emp)).length},
  deptOptions(sel,withAll){const sc=A.scopeDepts();let h=withAll?`<option value="">Tất cả phòng ban</option>`:'';
    const walk=(p,lvl)=>A.D.depts.filter(d=>d.parent===p).forEach(d=>{if(!sc||sc.has(d.id))h+=`<option value="${d.id}" ${d.id===sel?'selected':''}>${'— '.repeat(lvl)}${esc(d.name)}</option>`;walk(d.id,lvl+1)});walk(null,0);return h},
  branchOptions(sel,withAll){return (withAll?`<option value="">Tất cả chi nhánh</option>`:'')+A.D.branches.map(b=>`<option value="${b.id}" ${b.id===sel?'selected':''}>${esc(b.name)}</option>`).join('')},
  render, go(v){location.hash='#'+v},
};
const NAV=[['dash','📊','Tổng quan'],['emp','👥','Nhân viên'],['org','🏢','Phòng ban & chi nhánh'],['shift','🕘','Ca & xếp ca'],['appr','✅','Duyệt chấm công'],['ts','📅','Bảng công tháng'],['import','📥','Nhập từ Excel',true],['audit','📝','Nhật ký thay đổi',true]];
window.V={};

function loginView(){
  const params=new URLSearchParams(location.search);const pre=params.get('cty')||'ANPHAT';
  $('#root').innerHTML=`<div class="login"><div class="card">
   <div class="row" style="margin-bottom:14px"><div class="logo" style="width:40px;height:40px;border-radius:10px;background:linear-gradient(135deg,#14b8a6,#0f766e);display:grid;place-items:center;color:#fff;font-weight:800">CC</div>
   <div><h2 style="margin:0">Đăng nhập quản trị</h2><span class="proto-badge">Bản mẫu · dữ liệu giả</span></div></div>
   <div class="stack">
    <div class="field"><label>Mã công ty</label><input class="input" id="lg-code" value="${esc(pre)}" style="text-transform:uppercase"><span class="small muted">Mỗi công ty khách có một mã riêng. Thử: ANPHAT, MOCLAN, HOABINH, SAOVIET (đang bị khoá).</span></div>
    <div class="field"><label>Chọn tài khoản để xem thử</label><div class="demo-acc" id="lg-acc"></div></div>
   </div></div></div>`;
  const fill=()=>{const code=$('#lg-code').value.trim().toUpperCase();const t=S.tenants.find(x=>x.code===code);const box=$('#lg-acc');
    if(!t){box.innerHTML=`<div class="badge bad">Không tìm thấy công ty “${esc(code)}”</div>`;return}
    if(t.status==='locked'){box.innerHTML=`<div class="iso" style="border-color:var(--bad);background:var(--bad-soft)">Công ty <b>${esc(t.name)}</b> đang bị khoá bởi chủ hệ thống (ví dụ: hết hạn gói). Nhân viên và quản trị không đăng nhập được, dữ liệu vẫn giữ nguyên.</div>`;return}
    const D=S.data[t.id];const admin=D.employees.find(e=>e.role==='admin');const mgr=D.employees.find(e=>e.role==='manager'&&e.status==='active'&&e.dept!==D.depts[0].id);
    box.innerHTML=[admin&&[admin,'Admin công ty — toàn quyền'],mgr&&[mgr,'Quản lý — chỉ thấy phòng '+(D.depts.find(d=>d.id===mgr.dept)||{}).name]].filter(Boolean).map(([e,desc])=>
      `<button data-u="${e.id}" data-t="${t.id}">${avatar(e)}<span><b>${esc(e.name)}</b><br><span class="small muted">${esc(e.title)} · ${esc(desc)}</span></span></button>`).join('');
    $$('#lg-acc button').forEach(b=>b.onclick=()=>{S.session.adminTenant=b.dataset.t;S.session.adminUser=b.dataset.u;A.save();location.hash='#dash';render()})};
  $('#lg-code').oninput=fill;fill();
}

function render(){
  S=CC.Store.load();
  if(!A.tid||!A.T||A.T.status==='locked'||!A.me){loginView();return}
  let view=(location.hash.slice(1)||'dash').split('?')[0];
  const item=NAV.find(n=>n[0]===view);if(!item||(item[3]&&!A.isAdmin))view='dash';
  const pc=A.pendingCount();
  $('#root').innerHTML=`<div class="app"><aside class="side">
    <div class="brandline"><div class="logo">CC</div><div><b style="color:#fff">${esc(A.T.short)}</b><div class="small" style="opacity:.7">Mã: ${esc(A.T.code)} · ${esc(A.T.plan)}</div></div></div>
    <nav>${NAV.filter(n=>!n[3]||A.isAdmin).map(n=>`<a href="#${n[0]}" class="${n[0]===view?'on':''}"><span>${n[1]}</span>${n[2]}${n[0]==='appr'&&pc?`<span class="cnt">${pc}</span>`:''}</a>`).join('')}</nav>
    <div class="foot">Dữ liệu chỉ của <b>${esc(A.T.short)}</b>.<br>Công ty khác không xem được.</div></aside>
   <div class="main"><div class="top"><h2 style="margin:0;font-size:18px" id="vtitle">${item?item[2]:''}</h2><span class="proto-badge">Bản mẫu · dữ liệu giả</span><div class="grow"></div>
     <span class="badge ${A.isAdmin?'brand':'info'}">${A.isAdmin?'Admin công ty':'Quản lý · '+esc(A.dept(A.me.dept).name)}</span>
     <div class="row">${avatar(A.me,30)}<span class="small"><b>${esc(A.me.name)}</b></span></div>
     <button class="btn sm" id="logout">Đổi tài khoản</button><a class="btn sm ghost" href="index.html">← Trang đầu</a></div>
    <div class="content" id="view"></div></div></div>`;
  $('#logout').onclick=()=>{S.session.adminUser=null;A.save();history.replaceState(null,'','admin.html?cty='+A.T.code);render()};
  (V[view]||V.dash)($('#view'));
}
window.addEventListener('hashchange',render);
window.addEventListener('storage',e=>{if(e.key==='cc-proto-v1')render()});
document.addEventListener('DOMContentLoaded',render);
})();
