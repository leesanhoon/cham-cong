/* Màn hình: Tổng quan, Nhân viên, Phòng ban & chi nhánh, Ca & xếp ca */
(function(){
const{esc,$,$$,toast,avatar,openDrawer,closeDrawer,dialog,daySummary,CODE_LABEL,fmtDate,WD}=UI;

/* ---------- Tổng quan ---------- */
V.dash=function(el){
  const emps=A.emps();const t=A.today;let st={ok:0,late:0,notyet:0,working:0,pending:0,off:0};
  const rows=emps.map(e=>{const s=daySummary(A.S,A.tid,e,t,t);
    if(s.code==='off')st.off++;else if(s.code==='notyet')st.notyet++;else if(s.code==='pending')st.pending++;else if(s.late)st.late++;else st.working++;return{e,s}});
  const sched=emps.length-st.off;
  const days=[];for(let i=6;i>=0;i--){const d=new Date();d.setDate(d.getDate()-i);days.push(CC.ymd(d))}
  const bars=days.map(d=>{let on=0,tot=0;emps.forEach(e=>{const s=daySummary(A.S,A.tid,e,d,t);if(['off','future'].includes(s.code))return;tot++;if(s.inR)on++});return{d,on,tot}});
  const latest=A.D.records.filter(r=>r.date===t&&emps.some(e=>e.id===r.emp)).sort((a,b)=>b.time.localeCompare(a.time)).slice(0,8);
  el.innerHTML=`
  ${A.isAdmin?'':`<div class="iso" style="margin-bottom:14px">Bạn đăng nhập với vai trò <b>Quản lý</b>: chỉ thấy nhân viên phòng <b>${esc(A.dept(A.me.dept).name)}</b> (và phòng con). Các mục Nhập Excel, Nhật ký chỉ admin công ty mới có.</div>`}
  <div class="row between wrap" style="margin-bottom:12px"><div><h3 style="margin:0">Hôm nay · ${WD[new Date().getDay()]} ${fmtDate(t)}</h3><span class="muted small">${sched} người có ca hôm nay / ${emps.length} nhân viên đang làm</span></div></div>
  <div class="stats">
   <div class="card stat"><span class="muted small">Có ca hôm nay</span><b>${sched}</b></div>
   <div class="card stat"><span class="muted small">Đã chấm đúng giờ</span><b style="color:var(--ok)">${st.working}</b></div>
   <div class="card stat"><span class="muted small">Đi trễ</span><b style="color:var(--warn)">${st.late}</b></div>
   <div class="card stat"><span class="muted small">Chưa chấm công</span><b style="color:var(--bad)">${st.notyet}</b></div>
   <div class="card stat" style="cursor:pointer" onclick="A.go('appr')"><span class="muted small">Chờ duyệt (ngoài vùng)</span><b style="color:var(--info)">${A.pendingCount()}</b></div>
  </div>
  <div class="grid-2" style="margin-top:16px">
   <div class="card pad"><div class="row between"><h3 style="margin:0">Chưa chấm công hôm nay</h3><span class="badge bad">${st.notyet}</span></div>
     <table class="table" style="margin-top:8px"><tbody>${rows.filter(x=>x.s.code==='notyet').slice(0,8).map(({e,s})=>`<tr><td><div class="row">${avatar(e,28)}<div><b>${esc(e.name)}</b><div class="small muted">${esc(A.dept(e.dept).name)}</div></div></div></td><td class="small">${esc(s.shift.name)} · ${s.shift.start}</td><td class="right"><button class="btn sm" onclick="UI.toast('Đã gửi nhắc qua app cho ${esc(e.name)}','ok')">Nhắc</button></td></tr>`).join('')||`<tr><td class="empty">Mọi người đã chấm công 🎉</td></tr>`}</tbody></table></div>
   <div class="card pad"><h3>Tỉ lệ có chấm công 7 ngày</h3>
     <div class="bars">${bars.map(b=>{const p=b.tot?Math.round(b.on/b.tot*100):0;return`<div><span>${b.tot?p+'%':'—'}</span><i style="height:${Math.max(p,3)}px"></i><span>${WD[new Date(b.d+'T00:00').getDay()]} ${b.d.slice(8)}</span></div>`}).join('')}</div>
     <h3 style="margin-top:16px">Vừa chấm công</h3>
     ${latest.map(r=>{const e=A.emp(r.emp);return`<div class="row" style="padding:6px 0;border-bottom:1px solid var(--line2)">${avatar(e,26)}<span class="grow"><b>${esc(e.name)}</b> <span class="muted small">${r.type==='in'?'vào ca':'ra ca'}</span></span><span class="badge ${r.status==='pending'?'info':'ok'}">${r.status==='pending'?'chờ duyệt':r.dist+' m'}</span><b>${r.time}</b></div>`}).join('')||'<div class="muted">Chưa có ai chấm hôm nay.</div>'}
   </div>
  </div>
  <div class="soon" style="margin-top:16px"><b>Sắp có (sau bản đầu):</b><ul style="margin:6px 0 0"><li>Đơn xin nghỉ / đi trễ / tăng ca có duyệt</li><li>Tính lương, BHXH, thuế TNCN từ bảng công</li><li>Kéo dữ liệu máy chấm công vân tay / khuôn mặt</li><li>Tự nhận diện khuôn mặt trên ảnh selfie</li></ul></div>`;
};

/* ---------- Nhân viên ---------- */
let empF={q:'',dept:'',branch:'',status:'active'};
V.emp=function(el){
  const draw=()=>{
    const q=empF.q.toLowerCase();
    const list=A.emps(true).filter(e=>(!empF.status||e.status===empF.status)&&(!empF.dept||e.dept===empF.dept)&&(!empF.branch||e.branch===empF.branch)&&(!q||(e.name+' '+e.code+' '+e.phone).toLowerCase().includes(q)));
    $('#emp-count').textContent=list.length+' người';
    $('#emp-body').innerHTML=list.map(e=>`<tr data-id="${e.id}" style="cursor:pointer">
      <td><div class="row">${avatar(e)}<div><b>${esc(e.name)}</b><div class="small muted">${esc(e.code)}</div></div></div></td>
      <td>${esc(e.title)}<div class="small muted">${esc(A.dept(e.dept).name)}</div></td><td class="small">${esc(A.branch(e.branch).name)}</td>
      <td class="nowrap">${esc(e.phone)}</td>
      <td>${e.role==='admin'?'<span class="badge brand">Admin</span>':e.role==='manager'?'<span class="badge info">Quản lý</span>':'<span class="badge">Nhân viên</span>'}</td>
      <td>${e.status==='active'?(e.appActive?'<span class="badge ok">Đã cài app</span>':'<span class="badge warn">Chưa kích hoạt</span>'):'<span class="badge">Đã nghỉ việc</span>'}</td></tr>`).join('')||`<tr><td colspan="6" class="empty">Không có nhân viên phù hợp bộ lọc.</td></tr>`;
    $$('#emp-body tr[data-id]').forEach(tr=>tr.onclick=()=>empDrawer(A.emp(tr.dataset.id)));
  };
  el.innerHTML=`<div class="toolbar"><input class="input" id="f-q" placeholder="Tìm tên, mã NV, SĐT…" value="${esc(empF.q)}" style="min-width:240px">
    <select class="input" id="f-dept">${A.deptOptions(empF.dept,true)}</select><select class="input" id="f-branch">${A.branchOptions(empF.branch,true)}</select>
    <select class="input" id="f-st"><option value="active">Đang làm</option><option value="off">Đã nghỉ việc</option><option value="">Tất cả</option></select>
    <span class="muted small" id="emp-count"></span><div class="grow"></div>
    ${A.isAdmin?`<a class="btn" href="#import">📥 Nhập từ Excel</a><button class="btn" id="exp">⬇ Xuất Excel</button><button class="btn primary" id="add">+ Thêm nhân viên</button>`:''}</div>
   <div class="card tbl-wrap"><table class="table"><thead><tr><th>Nhân viên</th><th>Chức vụ / phòng ban</th><th>Chi nhánh</th><th>SĐT</th><th>Vai trò</th><th>Trạng thái</th></tr></thead><tbody id="emp-body"></tbody></table></div>`;
  $('#f-st').value=empF.status;
  $('#f-q').oninput=e=>{empF.q=e.target.value;draw()};$('#f-dept').onchange=e=>{empF.dept=e.target.value;draw()};$('#f-branch').onchange=e=>{empF.branch=e.target.value;draw()};$('#f-st').onchange=e=>{empF.status=e.target.value;draw()};
  if($('#add'))$('#add').onclick=()=>empDrawer(null);
  if($('#exp'))$('#exp').onclick=()=>{const ws=XLSX.utils.json_to_sheet(A.emps(true).map(e=>({'Mã NV':e.code,'Họ tên':e.name,'Giới tính':e.gender,'Ngày sinh':e.dob,'SĐT':e.phone,'Email':e.email,'Phòng ban':A.dept(e.dept).name,'Chức vụ':e.title,'Chi nhánh':A.branch(e.branch).name,'Ngày vào làm':e.joined,'Trạng thái':e.status==='active'?'Đang làm':'Nghỉ việc'})));
    const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,'Nhân viên');XLSX.writeFile(wb,'nhan-vien-'+A.T.code+'.xlsx');toast('Đã xuất file Excel','ok')};
  draw();
};
function empDrawer(e){
  const isNew=!e;const ro=!A.isAdmin;e=e||{name:'',code:A.T.code.slice(0,2)+String(A.D.employees.length+1).padStart(4,'0'),gender:'Nam',phone:'',email:'',dob:'1995-01-01',dept:A.D.depts[1]?.id||A.D.depts[0].id,branch:A.D.branches[0].id,title:'',joined:A.today,status:'active',role:'staff'};
  const recs=isNew?[]:A.D.records.filter(r=>r.emp===e.id).sort((a,b)=>(b.date+b.time).localeCompare(a.date+a.time)).slice(0,6);
  const dis=ro?'disabled':'';
  const body=`${isNew?'':`<div class="row" style="margin-bottom:14px">${avatar(e,52)}<div><h3 style="margin:0">${esc(e.name)}</h3><span class="muted">${esc(e.code)} · ${esc(e.title)}</span></div></div>`}
   <div class="tabs"><button class="on" data-tab="info">Hồ sơ</button>${isNew?'':'<button data-tab="hist">Chấm công gần đây</button>'}</div>
   <div data-pane="info" class="stack">
    <div class="grid2"><div class="field"><label>Mã nhân viên *</label><input class="input" id="e-code" value="${esc(e.code)}" ${dis}></div><div class="field"><label>Họ tên *</label><input class="input" id="e-name" value="${esc(e.name)}" ${dis}></div></div>
    <div class="grid2"><div class="field"><label>Số điện thoại * (dùng để đăng nhập app)</label><input class="input" id="e-phone" value="${esc(e.phone)}" ${dis}></div><div class="field"><label>Email</label><input class="input" id="e-email" value="${esc(e.email)}" ${dis}></div></div>
    <div class="grid2"><div class="field"><label>Giới tính</label><select class="input" id="e-gender" ${dis}><option ${e.gender==='Nam'?'selected':''}>Nam</option><option ${e.gender==='Nữ'?'selected':''}>Nữ</option></select></div><div class="field"><label>Ngày sinh</label><input type="date" class="input" id="e-dob" value="${e.dob}" ${dis}></div></div>
    <div class="grid2"><div class="field"><label>Phòng ban *</label><select class="input" id="e-dept" ${dis}>${A.deptOptions(e.dept)}</select></div><div class="field"><label>Chức vụ</label><input class="input" id="e-title" value="${esc(e.title)}" ${dis}></div></div>
    <div class="grid2"><div class="field"><label>Chi nhánh chấm công *</label><select class="input" id="e-branch" ${dis}>${A.branchOptions(e.branch)}</select></div><div class="field"><label>Ngày vào làm</label><input type="date" class="input" id="e-joined" value="${e.joined}" ${dis}></div></div>
    <div class="grid2"><div class="field"><label>Vai trò trong phần mềm</label><select class="input" id="e-role" ${dis}><option value="staff">Nhân viên</option><option value="manager">Quản lý (duyệt công phòng mình)</option><option value="admin">Admin công ty</option></select></div>
     <div class="field"><label>Trạng thái</label><select class="input" id="e-status" ${dis}><option value="active">Đang làm</option><option value="off">Đã nghỉ việc (khoá app)</option></select></div></div>
    ${isNew?'':`<div class="iso">Mã kích hoạt app: <b style="letter-spacing:2px">${String(Math.abs([...e.id].reduce((a,c)=>a*31+c.charCodeAt(0),7))%900000+100000)}</b> · nhân viên mở app, nhập mã công ty <b>${esc(A.T.code)}</b> + SĐT + mã này.</div>`}
   </div>
   <div data-pane="hist" style="display:none">${recs.map(r=>`<div class="rec"><img src="${UI.photoOf(e,r)}" alt=""><div class="grow"><b>${r.type==='in'?'Vào ca':'Ra ca'} ${r.time}</b> · ${fmtDate(r.date)}<div class="small muted">${esc(A.branch(r.branch).name)} · cách ${r.dist} m · wifi: ${esc(r.wifi||'không')}</div>${r.status==='pending'?'<span class="badge info">Chờ duyệt</span>':r.status==='rejected'?'<span class="badge bad">Từ chối</span>':'<span class="badge ok">Hợp lệ</span>'}</div></div>`).join('')||'<div class="empty">Chưa có dữ liệu.</div>'}</div>`;
  const d=openDrawer(isNew?'Thêm nhân viên':'Hồ sơ nhân viên',body,ro?`<button class="btn" data-c>Đóng</button>`:`${isNew?'':`<button class="btn danger" id="e-del" style="margin-right:auto">${e.status==='active'?'Cho nghỉ việc':'Xoá hồ sơ'}</button>`}<button class="btn" data-c>Huỷ</button><button class="btn primary" id="e-save">Lưu</button>`);
  $('#e-role',d).value=e.role;$('#e-status',d).value=e.status;
  $$('[data-c]',d).forEach(b=>b.onclick=closeDrawer);
  $$('.tabs button',d).forEach(b=>b.onclick=()=>{$$('.tabs button',d).forEach(x=>x.classList.toggle('on',x===b));$$('[data-pane]',d).forEach(p=>p.style.display=p.dataset.pane===b.dataset.tab?'':'none')});
  if(ro)return;
  $('#e-save',d).onclick=()=>{
    const v=id=>$('#'+id,d).value.trim();const code=v('e-code'),name=v('e-name'),phone=v('e-phone');
    if(!code||!name){toast('Cần nhập mã và họ tên','bad');return}
    if(!/^0\d{9}$/.test(phone)){toast('SĐT phải có 10 số, bắt đầu bằng 0','bad');return}
    if(A.D.employees.some(x=>x.id!==e.id&&x.code===code)){toast('Mã nhân viên '+code+' đã tồn tại','bad');return}
    if(A.D.employees.some(x=>x.id!==e.id&&x.phone===phone)){toast('SĐT này đã thuộc nhân viên khác','bad');return}
    const upd={code,name,phone,email:v('e-email'),gender:v('e-gender'),dob:v('e-dob'),dept:v('e-dept'),title:v('e-title')||'Nhân viên',branch:v('e-branch'),joined:v('e-joined'),role:v('e-role'),status:v('e-status')};
    if(isNew){const ne={id:A.tid+'-e'+Date.now(),color:CC.COLORS[A.D.employees.length%10],appActive:false,rot:0,...upd};A.D.employees.push(ne);A.log('Thêm nhân viên '+name+' ('+code+')')}
    else{const ch=Object.keys(upd).filter(k=>String(upd[k])!==String(e[k]));Object.assign(e,upd);if(ch.length)A.log('Sửa hồ sơ '+name+': '+ch.join(', '))}
    A.save();closeDrawer();toast('Đã lưu','ok');A.render()};
  const del=$('#e-del',d);if(del)del.onclick=()=>dialog({title:e.status==='active'?'Cho nghỉ việc?':'Xoá hồ sơ?',danger:true,ok:'Xác nhận',
    html:e.status==='active'?`<p><b>${esc(e.name)}</b> sẽ không đăng nhập app được nữa. Lịch sử chấm công vẫn được giữ.</p>`:`<p>Xoá hẳn hồ sơ <b>${esc(e.name)}</b>. Lịch sử chấm công vẫn giữ để đối chiếu.</p>`,
    onOk(){if(e.status==='active'){e.status='off';A.log('Cho nghỉ việc '+e.name)}else{A.D.employees=A.D.employees.filter(x=>x!==e);A.log('Xoá hồ sơ '+e.name)}A.save();closeDrawer();toast('Đã cập nhật','ok');A.render()}});
}

/* ---------- Phòng ban & chi nhánh ---------- */
V.org=function(el){
  const ro=!A.isAdmin;const cnt=id=>A.D.employees.filter(e=>e.dept===id&&e.status==='active').length;
  const node=d=>{const head=d.head&&A.emp(d.head);const kids=A.D.depts.filter(x=>x.parent===d.id);
    return `<li><div class="node"><span>🏷️</span><b>${esc(d.name)}</b><span class="badge">${cnt(d.id)} người</span>${head?`<span class="small muted">Trưởng: ${esc(head.name)}</span>`:''}
      ${ro?'':`<span class="acts"><button class="btn sm ghost" data-add="${d.id}">+ Phòng con</button><button class="btn sm ghost" data-ren="${d.id}">Đổi tên</button>${d.parent?`<button class="btn sm ghost" data-del="${d.id}">Xoá</button>`:''}</span>`}</div>
      ${kids.length?`<ul>${kids.map(node).join('')}</ul>`:''}</li>`};
  el.innerHTML=`<div class="grid-2"><div class="card pad"><div class="row between"><h3 style="margin:0">Cây phòng ban</h3><span class="small muted">Rê chuột vào phòng để sửa</span></div>
     <ul class="tree" style="padding:0;margin-top:10px">${A.D.depts.filter(d=>!d.parent).map(node).join('')}</ul></div>
    <div class="stack"><div class="row between"><h3 style="margin:0">Chi nhánh / địa điểm chấm công</h3>${ro?'':'<button class="btn primary sm" id="br-add">+ Thêm chi nhánh</button>'}</div>
     ${A.D.branches.map(b=>`<div class="card pad"><div class="row between"><div><b>${esc(b.name)}</b><div class="small muted">${esc(b.address)}</div></div>${ro?'':`<button class="btn sm" data-br="${b.id}">Sửa</button>`}</div>
       <div style="margin-top:10px">${UI.miniMap(b,0,420,150)}</div>
       <div class="row wrap small" style="margin-top:8px"><span class="badge brand">Bán kính ${b.radius} m</span><span class="badge">GPS ${b.lat.toFixed(5)}, ${b.lng.toFixed(5)}</span>${b.wifi.map(w=>`<span class="badge info">📶 ${esc(w.ssid)}</span>`).join('')}<span class="badge">${A.D.employees.filter(e=>e.branch===b.id&&e.status==='active').length} người</span></div></div>`).join('')}
     <div class="iso">Nhân viên chấm công được nếu <b>ở trong bán kính</b> <i>hoặc</i> <b>đang bắt wifi công ty</b>. Ngoài cả hai → vẫn cho chấm nhưng chuyển <b>chờ quản lý duyệt</b>.</div></div></div>`;
  if(ro)return;
  $$('[data-add]').forEach(b=>b.onclick=()=>dialog({title:'Thêm phòng con của “'+A.dept(b.dataset.add).name+'”',html:`<div class="field"><label>Tên phòng</label><input class="input" id="dn"></div>`,ok:'Thêm',
    onOk(d){const n=$('#dn',d).value.trim();if(!n){toast('Nhập tên phòng','bad');return false}A.D.depts.push({id:'d'+Date.now(),name:n,parent:b.dataset.add,head:null});A.log('Thêm phòng ban '+n);A.render();toast('Đã thêm','ok')}}));
  $$('[data-ren]').forEach(b=>b.onclick=()=>{const dp=A.dept(b.dataset.ren);dialog({title:'Đổi tên phòng',html:`<div class="field"><label>Tên mới</label><input class="input" id="dn" value="${esc(dp.name)}"></div>`,ok:'Lưu',
    onOk(d){const n=$('#dn',d).value.trim();if(!n)return false;A.log('Đổi tên phòng '+dp.name+' → '+n);dp.name=n;A.save();A.render();toast('Đã đổi tên','ok')}})});
  $$('[data-del]').forEach(b=>b.onclick=()=>{const dp=A.dept(b.dataset.del);const c=cnt(dp.id)+A.D.depts.filter(x=>x.parent===dp.id).length;
    if(c){dialog({title:'Chưa xoá được',html:`<p>Phòng <b>${esc(dp.name)}</b> còn nhân viên hoặc phòng con. Chuyển họ sang phòng khác trước.</p>`,ok:'Đã hiểu',cancel:null});return}
    dialog({title:'Xoá phòng “'+dp.name+'”?',danger:true,ok:'Xoá',onOk(){A.D.depts=A.D.depts.filter(x=>x!==dp);A.log('Xoá phòng '+dp.name);A.render();toast('Đã xoá','ok')}})});
  const brForm=b=>{const isNew=!b;b=b||{name:'',address:'',lat:10.7769,lng:106.7009,radius:100,wifi:[]};
    const d=openDrawer(isNew?'Thêm chi nhánh':'Sửa chi nhánh',`<div class="stack">
      <div class="field"><label>Tên chi nhánh</label><input class="input" id="b-n" value="${esc(b.name)}"></div>
      <div class="field"><label>Địa chỉ</label><input class="input" id="b-a" value="${esc(b.address)}"></div>
      <div class="grid2"><div class="field"><label>Vĩ độ</label><input class="input" id="b-lat" value="${b.lat}"></div><div class="field"><label>Kinh độ</label><input class="input" id="b-lng" value="${b.lng}"></div></div>
      <button class="btn sm" id="b-here" style="align-self:flex-start">📍 Lấy vị trí hiện tại của tôi</button>
      <div class="field"><label>Bán kính cho phép: <b id="b-rv">${b.radius}</b> m</label><input type="range" min="30" max="500" step="10" id="b-r" value="${b.radius}"></div>
      <div id="b-map">${UI.miniMap(b,0,440,170)}</div>
      <div class="field"><label>Wifi công ty (mỗi dòng: tên wifi | địa chỉ MAC của bộ phát)</label><textarea class="input" id="b-w" rows="3">${b.wifi.map(w=>w.ssid+' | '+w.bssid).join('\n')}</textarea>
       <span class="small muted">Kiểm cả địa chỉ MAC để tránh nhân viên đặt wifi ở nhà trùng tên.</span></div></div>`,
      `<button class="btn" data-c>Huỷ</button><button class="btn primary" id="b-s">Lưu</button>`);
    $('[data-c]',d).onclick=closeDrawer;
    $('#b-r',d).oninput=e=>{$('#b-rv',d).textContent=e.target.value;$('#b-map',d).innerHTML=UI.miniMap({...b,radius:+e.target.value},0,440,170)};
    $('#b-here',d).onclick=()=>{if(!navigator.geolocation){toast('Trình duyệt không hỗ trợ GPS','bad');return}navigator.geolocation.getCurrentPosition(p=>{$('#b-lat',d).value=p.coords.latitude.toFixed(5);$('#b-lng',d).value=p.coords.longitude.toFixed(5);toast('Đã lấy vị trí','ok')},()=>toast('Không lấy được vị trí (chưa cho phép?)','bad'))};
    $('#b-s',d).onclick=()=>{const n=$('#b-n',d).value.trim();if(!n){toast('Nhập tên chi nhánh','bad');return}
      const upd={name:n,address:$('#b-a',d).value.trim(),lat:+$('#b-lat',d).value,lng:+$('#b-lng',d).value,radius:+$('#b-r',d).value,
        wifi:$('#b-w',d).value.split('\n').map(l=>l.split('|').map(x=>x.trim())).filter(x=>x[0]).map(([ssid,bssid])=>({ssid,bssid:bssid||''}))};
      if(isNew){A.D.branches.push({id:'b'+Date.now(),...upd});A.log('Thêm chi nhánh '+n)}else{Object.assign(b,upd);A.log('Sửa chi nhánh '+n+' (bán kính '+upd.radius+' m)')}
      A.save();closeDrawer();A.render();toast('Đã lưu chi nhánh','ok')}};
  $('#br-add').onclick=()=>brForm(null);$$('[data-br]').forEach(x=>x.onclick=()=>brForm(A.branch(x.dataset.br)));
};

/* ---------- Ca & xếp ca ---------- */
let wkOff=0,schDept='';
V.shift=function(el){
  const ro=false;
  const mon=new Date();mon.setDate(mon.getDate()-((mon.getDay()+6)%7)+wkOff*7);
  const days=[...Array(7)].map((_,i)=>{const d=new Date(mon);d.setDate(d.getDate()+i);return CC.ymd(d)});
  const emps=A.emps().filter(e=>!schDept||e.dept===schDept);
  const chip=(e,d)=>{const k=e.id+'|'+d;const ovr=k in A.D.sched;const sid=CC.shiftOf(A.S,A.tid,e,d);const s=sid&&A.shift(sid);
    return s?`<span class="chip ${ovr?'ovr':''}" style="background:${s.color}">${esc(s.code)}</span>`:`<span class="chip off ${ovr?'ovr':''}">Nghỉ</span>`};
  el.innerHTML=`<div class="card pad" style="margin-bottom:16px"><div class="row between"><h3 style="margin:0">Danh sách ca</h3>${A.isAdmin?'<button class="btn primary sm" id="sh-add">+ Thêm ca</button>':''}</div>
    <div class="tbl-wrap"><table class="table" style="margin-top:8px"><thead><tr><th>Mã</th><th>Tên ca</th><th>Giờ</th><th>Nghỉ giữa ca</th><th>Cho phép trễ/sớm</th><th>Ghi chú</th><th></th></tr></thead><tbody>
    ${A.D.shifts.map(s=>`<tr><td><span class="chip" style="background:${s.color}">${esc(s.code)}</span></td><td><b>${esc(s.name)}</b></td><td>${s.start} → ${s.end}</td><td>${s.breakMin} phút</td><td>${s.grace} phút</td><td>${s.overnight?'<span class="badge info">Qua đêm</span>':''}</td><td class="right">${A.isAdmin?`<button class="btn sm" data-sh="${s.id}">Sửa</button>`:''}</td></tr>`).join('')}</tbody></table></div></div>
   <div class="card pad"><div class="row wrap between" style="margin-bottom:10px"><h3 style="margin:0">Xếp ca tuần ${CC.pad(mon.getDate())}/${CC.pad(mon.getMonth()+1)} – ${days[6].slice(8)}/${days[6].slice(5,7)}</h3>
     <div class="row wrap"><select class="input" id="sc-dept" style="width:auto">${A.deptOptions(schDept,true)}</select><button class="btn sm" id="w-prev">← Tuần trước</button><button class="btn sm" id="w-now">Tuần này</button><button class="btn sm" id="w-next">Tuần sau →</button><button class="btn sm" id="w-copy">Chép lịch tuần trước</button></div></div>
    <div class="small muted" style="margin-bottom:8px">Bấm vào ô để đổi ca. Ô có viền vàng = đã sửa tay (khác lịch mặc định).</div>
    <div class="tbl-wrap" style="max-height:560px"><table class="ts sched"><thead><tr><th class="name">Nhân viên</th>${days.map(d=>{const w=new Date(d+'T00:00').getDay();return`<th class="${w===0?'we':''}" style="min-width:74px">${WD[w]}<br>${d.slice(8)}/${d.slice(5,7)}${d===A.today?' •':''}</th>`}).join('')}</tr></thead>
    <tbody>${emps.map(e=>`<tr><td class="name"><b>${esc(e.name)}</b><div class="small muted">${esc(A.dept(e.dept).name)}</div></td>${days.map(d=>`<td class="cell" data-e="${e.id}" data-d="${d}">${chip(e,d)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div>`;
  $('#sc-dept').onchange=e=>{schDept=e.target.value;V.shift(el)};
  $('#w-prev').onclick=()=>{wkOff--;V.shift(el)};$('#w-next').onclick=()=>{wkOff++;V.shift(el)};$('#w-now').onclick=()=>{wkOff=0;V.shift(el)};
  $('#w-copy').onclick=()=>{let n=0;emps.forEach(e=>days.forEach(d=>{const p=new Date(d+'T00:00');p.setDate(p.getDate()-7);A.D.sched[e.id+'|'+d]=CC.shiftOf(A.S,A.tid,e,CC.ymd(p));n++}));A.log('Chép lịch tuần trước cho '+emps.length+' người');V.shift(el);toast('Đã chép '+n+' ô từ tuần trước','ok')};
  $$('td.cell').forEach(td=>td.onclick=()=>{const e=A.emp(td.dataset.e),d=td.dataset.d;const cur=CC.shiftOf(A.S,A.tid,e,d);
    dialog({title:e.name+' · '+WD[new Date(d+'T00:00').getDay()]+' '+UI.fmtDate(d),ok:'Lưu',
      html:`<div class="field"><label>Ca làm</label><select class="input" id="pick"><option value="">Nghỉ</option>${A.D.shifts.map(s=>`<option value="${s.id}" ${s.id===cur?'selected':''}>${esc(s.code)} · ${esc(s.name)} (${s.start}–${s.end})</option>`).join('')}</select></div>
        <label class="row small" style="margin-top:10px"><input type="checkbox" id="pick-all"> Áp dụng cho cả tuần này</label>`,
      onOk(dl){const v=$('#pick',dl).value||null;const all=$('#pick-all',dl).checked;(all?days:[d]).forEach(x=>A.D.sched[e.id+'|'+x]=v);
        A.log('Xếp ca '+e.name+' '+(all?'cả tuần':UI.fmtDate(d))+': '+(v?A.shift(v).code:'Nghỉ'));V.shift(el)}})});
  const shForm=s=>{const isNew=!s;s=s||{code:'',name:'',start:'08:00',end:'17:00',breakMin:60,grace:5,overnight:false,color:'#0891b2'};
    const d=openDrawer(isNew?'Thêm ca':'Sửa ca '+s.name,`<div class="stack"><div class="grid2"><div class="field"><label>Mã ca (ngắn)</label><input class="input" id="s-c" value="${esc(s.code)}" maxlength="4"></div><div class="field"><label>Tên ca</label><input class="input" id="s-n" value="${esc(s.name)}"></div></div>
      <div class="grid2"><div class="field"><label>Giờ vào</label><input type="time" class="input" id="s-st" value="${s.start}"></div><div class="field"><label>Giờ ra</label><input type="time" class="input" id="s-en" value="${s.end}"></div></div>
      <div class="grid2"><div class="field"><label>Nghỉ giữa ca (phút)</label><input type="number" class="input" id="s-b" value="${s.breakMin}"></div><div class="field"><label>Cho phép trễ / về sớm (phút)</label><input type="number" class="input" id="s-g" value="${s.grace}"></div></div>
      <div class="field"><label>Màu</label><input type="color" id="s-col" value="${s.color}"></div><div class="small muted" id="s-on"></div></div>`,`<button class="btn" data-c>Huỷ</button><button class="btn primary" id="s-s">Lưu</button>`);
    const upOn=()=>{const on=$('#s-en',d).value<=$('#s-st',d).value;$('#s-on',d).innerHTML=on?'🌙 Giờ ra nhỏ hơn giờ vào → tự hiểu là <b>ca qua đêm</b> (ra ca vào sáng hôm sau).':''};$('#s-st',d).oninput=$('#s-en',d).oninput=upOn;upOn();
    $('[data-c]',d).onclick=closeDrawer;
    $('#s-s',d).onclick=()=>{const v=id=>$('#'+id,d).value.trim();if(!v('s-c')||!v('s-n')){toast('Nhập mã và tên ca','bad');return}
      const upd={code:v('s-c').toUpperCase(),name:v('s-n'),start:v('s-st'),end:v('s-en'),breakMin:+v('s-b'),grace:+v('s-g'),color:v('s-col'),overnight:v('s-en')<=v('s-st')};
      if(isNew){A.D.shifts.push({id:'s'+Date.now(),...upd});A.log('Thêm ca '+upd.name)}else{Object.assign(s,upd);A.log('Sửa ca '+upd.name+' ('+upd.start+'–'+upd.end+')')}
      A.save();closeDrawer();A.render();toast('Đã lưu ca','ok')}};
  if($('#sh-add'))$('#sh-add').onclick=()=>shForm(null);$$('[data-sh]').forEach(b=>b.onclick=()=>shForm(A.shift(b.dataset.sh)));
};
})();
