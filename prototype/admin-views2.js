/* Màn hình: Duyệt chấm công, Bảng công tháng, Nhập Excel, Nhật ký */
(function(){
const{esc,$,$$,toast,avatar,openDrawer,closeDrawer,dialog,daySummary,CODE_LABEL,fmtDate,WD}=UI;

/* ---------- Duyệt chấm công ngoài vùng ---------- */
let apprTab='pending';
V.appr=function(el){
  const ids=new Set(A.emps(true).map(e=>e.id));
  const all=A.D.records.filter(r=>ids.has(r.emp)&&(r.status!=='ok'));
  const list=all.filter(r=>apprTab==='pending'?r.status==='pending':r.status!=='pending').sort((a,b)=>(b.date+b.time).localeCompare(a.date+a.time)).slice(0,60);
  el.innerHTML=`<div class="iso" style="margin-bottom:14px">Các lần chấm công <b>ngoài bán kính và không bắt wifi công ty</b> sẽ vào đây. Quản lý xem ảnh + vị trí rồi duyệt hoặc từ chối. Bị từ chối thì lần chấm đó không tính công.</div>
   <div class="tabs"><button data-t="pending" class="${apprTab==='pending'?'on':''}">Chờ duyệt (${all.filter(r=>r.status==='pending').length})</button><button data-t="done" class="${apprTab==='done'?'on':''}">Đã xử lý</button></div>
   ${apprTab==='pending'&&list.length?`<div class="row" style="margin-bottom:10px"><button class="btn ok sm" id="ap-all">✓ Duyệt tất cả ${list.length} lần</button></div>`:''}
   <div class="card">${list.map(r=>{const e=A.emp(r.emp),b=A.branch(r.branch);return`<div class="appr" data-r="${r.id}">
     <img src="${UI.photoOf(e,r)}" alt="ảnh chấm công">
     <div><div class="row">${avatar(e,28)}<b>${esc(e.name)}</b><span class="muted small">${esc(e.code)} · ${esc(A.dept(e.dept).name)}</span></div>
      <div style="margin-top:8px"><b>${r.type==='in'?'Vào ca':'Ra ca'} lúc ${r.time}</b> · ${WD[new Date(r.date+'T00:00').getDay()]} ${fmtDate(r.date)} · ${esc(A.shift(r.shift)?.name||'Ngoài lịch')}</div>
      <div class="small muted" style="margin-top:4px">📍 Cách ${esc(b.name)} <b style="color:var(--bad)">${r.dist.toLocaleString('vi')} m</b> (cho phép ${b.radius} m) · 📶 ${esc(r.wifi||'không có wifi')}${r.offline?' · <span class="badge warn">gửi chậm do mất mạng</span>':''}</div>
      ${r.note?`<div style="margin-top:8px;padding:8px 10px;background:#f6f8fb;border-radius:8px">💬 “${esc(r.note)}”</div>`:''}
      <div class="row" style="margin-top:10px">${r.status==='pending'?`<button class="btn ok sm" data-ok="${r.id}">✓ Duyệt</button><button class="btn danger sm" data-no="${r.id}">✕ Từ chối</button>`:r.status==='approved'?'<span class="badge ok">Đã duyệt</span>':`<span class="badge bad">Đã từ chối</span>${r.reason?`<span class="small muted">Lý do: ${esc(r.reason)}</span>`:''}`}</div></div>
     <div class="mapc">${UI.miniMap(b,r.dist,300,180)}</div></div>`}).join('')||`<div class="empty">${apprTab==='pending'?'Không có lần chấm nào cần duyệt 🎉':'Chưa có.'}</div>`}</div>`;
  $$('.tabs button',el).forEach(b=>b.onclick=()=>{apprTab=b.dataset.t;V.appr(el)});
  const rec=id=>A.D.records.find(r=>r.id===id);
  const done=()=>{A.save();A.render()};
  $$('[data-ok]',el).forEach(b=>b.onclick=()=>{const r=rec(b.dataset.ok);r.status='approved';A.log('Duyệt chấm công ngoài vùng: '+A.emp(r.emp).name+' '+fmtDate(r.date)+' '+r.time);toast('Đã duyệt','ok');done()});
  $$('[data-no]',el).forEach(b=>b.onclick=()=>{const r=rec(b.dataset.no);dialog({title:'Từ chối lần chấm công này?',danger:true,ok:'Từ chối',html:`<p>Lần chấm này sẽ không được tính công. Nhân viên nhận thông báo kèm lý do.</p><div class="field"><label>Lý do</label><input class="input" id="rs" placeholder="VD: Không ở công ty, không báo trước"></div>`,
    onOk(d){r.status='rejected';r.reason=$('#rs',d).value.trim();A.log('Từ chối chấm công: '+A.emp(r.emp).name+' '+fmtDate(r.date)+' '+r.time);toast('Đã từ chối');done()}})});
  if($('#ap-all'))$('#ap-all').onclick=()=>dialog({title:'Duyệt tất cả '+list.length+' lần chấm?',ok:'Duyệt tất cả',onOk(){list.forEach(r=>r.status='approved');A.log('Duyệt hàng loạt '+list.length+' lần chấm công');toast('Đã duyệt '+list.length+' lần','ok');done()}});
};

/* ---------- Bảng công tháng ---------- */
let tsMonth=A.today.slice(0,7),tsDept='';
function monthDays(m){const[y,mm]=m.split('-').map(Number);const n=new Date(y,mm,0).getDate();return[...Array(n)].map((_,i)=>m+'-'+CC.pad(i+1))}
function calc(e,days){let work=0,late=0,lateN=0,early=0,absent=0,miss=0;const cells=days.map(d=>{const s=daySummary(A.S,A.tid,e,d,A.today);work+=s.work;if(s.late){late+=s.late;lateN++}early+=s.early;if(s.code==='absent')absent++;if(['noout','noin'].includes(s.code))miss++;return s});return{cells,work,late,lateN,early,absent,miss}}
const cellTxt=s=>{switch(s.code){case'ok':return['✓','c-ok'];case'late':return['T','c-late'];case'absent':return['V','c-absent'];case'noout':case'noin':return['½','c-half'];case'pending':return['?','c-pending'];case'working':return['•','c-ok'];case'notyet':return['–','c-absent'];case'off':return['','c-off'];case'extra':return['+','c-pending'];default:return['','']}};
V.ts=function(el){
  const days=monthDays(tsMonth);const emps=A.emps().filter(e=>!tsDept||e.dept===tsDept);
  const rows=emps.map(e=>({e,...calc(e,days)}));
  const months=[];{const d=new Date();for(let i=0;i<4;i++){months.push(CC.ymd(new Date(d.getFullYear(),d.getMonth()-i,1)).slice(0,7))}}
  el.innerHTML=`<div class="toolbar"><select class="input" id="ts-m">${months.map(m=>`<option value="${m}" ${m===tsMonth?'selected':''}>Tháng ${m.slice(5)}/${m.slice(0,4)}</option>`).join('')}</select>
    <select class="input" id="ts-d">${A.deptOptions(tsDept,true)}</select><div class="grow"></div><button class="btn primary" id="ts-x">⬇ Xuất Excel bảng công</button></div>
   <div class="legend" style="margin-bottom:10px"><span><b class="c-ok">✓</b>Đủ công</span><span><b class="c-late">T</b>Trễ / về sớm</span><span><b class="c-half">½</b>Thiếu 1 lần chấm (nửa công)</span><span><b class="c-absent">V</b>Vắng</span><span><b class="c-pending">?</b>Chờ duyệt</span><span><b class="c-ok">•</b>Đang trong ca</span><span>Ô trống = không có ca</span><span class="muted">· Bấm vào ô để xem chi tiết, ảnh và vị trí</span></div>
   <div class="card tbl-wrap" style="max-height:620px"><table class="ts"><thead><tr><th class="name">Nhân viên</th>${days.map(d=>{const w=new Date(d+'T00:00').getDay();return`<th class="${w===0?'we':''}">${d.slice(8)}<br><span style="font-weight:400">${WD[w]}</span></th>`}).join('')}
     <th style="min-width:60px">Ngày công</th><th style="min-width:70px">Đi trễ</th><th style="min-width:66px">Về sớm</th><th>Vắng</th><th style="min-width:60px">Thiếu chấm</th></tr></thead>
    <tbody>${rows.map(r=>`<tr><td class="name"><b>${esc(r.e.name)}</b><div class="small muted">${esc(r.e.code)}</div></td>${r.cells.map((s,i)=>{const[t,c]=cellTxt(s);const w=new Date(days[i]+'T00:00').getDay();return`<td class="${t?'c ':''}${c} ${w===0&&!t?'we':''}" ${t?`data-e="${r.e.id}" data-d="${days[i]}"`:''} title="${s.shift?esc(s.shift.name):''}">${t}</td>`}).join('')}
      <td><b>${r.work}</b></td><td class="small">${r.lateN?`${r.lateN} lần<br>${r.late}′`:'–'}</td><td class="small">${r.early?r.early+'′':'–'}</td><td>${r.absent||'–'}</td><td>${r.miss||'–'}</td></tr>`).join('')}</tbody></table></div>`;
  $('#ts-m').onchange=e=>{tsMonth=e.target.value;V.ts(el)};$('#ts-d').onchange=e=>{tsDept=e.target.value;V.ts(el)};
  $$('td.c',el).forEach(td=>td.onclick=()=>dayDrawer(A.emp(td.dataset.e),td.dataset.d));
  $('#ts-x').onclick=()=>{
    const head=['Mã NV','Họ tên','Phòng ban',...days.map(d=>d.slice(8)),'Ngày công','Số lần trễ','Phút trễ','Phút về sớm','Vắng','Thiếu chấm'];
    const aoa=[['BẢNG CHẤM CÔNG THÁNG '+tsMonth.slice(5)+'/'+tsMonth.slice(0,4)+' — '+A.T.name],[],head,...rows.map(r=>[r.e.code,r.e.name,A.dept(r.e.dept).name,...r.cells.map(s=>cellTxt(s)[0]==='✓'?'X':cellTxt(s)[0]),r.work,r.lateN,r.late,r.early,r.absent,r.miss])];
    const ws=XLSX.utils.aoa_to_sheet(aoa);ws['!cols']=[{wch:9},{wch:24},{wch:20},...days.map(()=>({wch:3.5})),{wch:9},{wch:9},{wch:9},{wch:10},{wch:6},{wch:9}];
    const det=[['Mã NV','Họ tên','Ngày','Loại','Giờ','Ca','Chi nhánh','Khoảng cách (m)','Wifi','Trạng thái']];
    A.D.records.filter(r=>r.date.startsWith(tsMonth)&&emps.some(e=>e.id===r.emp)).sort((a,b)=>(a.emp+a.date+a.time).localeCompare(b.emp+b.date+b.time)).forEach(r=>{const e=A.emp(r.emp);det.push([e.code,e.name,fmtDate(r.date),r.type==='in'?'Vào':'Ra',r.time,A.shift(r.shift)?.code||'',A.branch(r.branch).name,r.dist,r.wifi||'',{ok:'Hợp lệ',pending:'Chờ duyệt',approved:'Đã duyệt',rejected:'Từ chối'}[r.status]])});
    const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,'Bảng công');XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(det),'Chi tiết chấm');
    XLSX.writeFile(wb,'bang-cong-'+A.T.code+'-'+tsMonth+'.xlsx');toast('Đã xuất bảng công (2 sheet)','ok')};
};
function dayDrawer(e,d){const s=daySummary(A.S,A.tid,e,d,A.today);const recs=A.D.records.filter(r=>r.emp===e.id&&r.date===d).sort((a,b)=>a.time.localeCompare(b.time));const[lbl,k]=CODE_LABEL[s.code]||['',''];
  openDrawer(e.name+' · '+WD[new Date(d+'T00:00').getDay()]+' '+fmtDate(d),`<div class="row wrap" style="margin-bottom:12px"><span class="badge ${k}">${lbl}</span>${s.shift?`<span class="badge">${esc(s.shift.name)} · ${s.shift.start}–${s.shift.end}</span>`:''}${s.late?`<span class="badge warn">Trễ ${s.late} phút</span>`:''}${s.early?`<span class="badge warn">Về sớm ${s.early} phút</span>`:''}<span class="badge brand">${s.work} công</span></div>
   ${recs.map(r=>{const b=A.branch(r.branch);return`<div class="card pad" style="margin-bottom:12px"><div class="row" style="align-items:flex-start"><img src="${UI.photoOf(e,r)}" style="width:96px;height:120px;border-radius:10px;object-fit:cover">
    <div class="grow"><h3 style="margin:0">${r.type==='in'?'Vào ca':'Ra ca'} ${r.time}</h3><div class="small muted">Giờ máy chủ ghi nhận${r.offline?' · gửi chậm do mất mạng':''}</div>
     <div class="small" style="margin-top:6px">📍 ${esc(b.name)} · cách <b>${r.dist} m</b><br>📶 ${esc(r.wifi||'không có wifi')}</div>
     <div style="margin-top:6px">${{ok:'<span class="badge ok">Hợp lệ</span>',pending:'<span class="badge info">Chờ duyệt</span>',approved:'<span class="badge ok">Đã duyệt (ngoài vùng)</span>',rejected:'<span class="badge bad">Đã từ chối</span>'}[r.status]}</div></div></div>
    <div style="margin-top:10px">${UI.miniMap(b,r.dist,440,160)}</div></div>`}).join('')||'<div class="empty">Không có lần chấm công nào trong ngày.</div>'}
   <div class="soon small">Bản thật: admin có thể <b>bổ sung công</b> cho ngày quên chấm (ghi lý do, lưu nhật ký) — sẽ làm cùng phần đơn từ.</div>`)}

/* ---------- Nhập từ Excel ---------- */
let imp=null;
const COLS=['Mã NV','Họ tên','Giới tính','Ngày sinh','SĐT','Email','Phòng ban','Chức vụ','Chi nhánh','Ngày vào làm'];
function parseDate(v){if(v==null||v==='')return'';if(typeof v==='number'){const d=XLSX.SSF.parse_date_code(v);return d.y+'-'+CC.pad(d.m)+'-'+CC.pad(d.d)}
  const s=String(v).trim();let y,mo,d,m=s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})$/);if(m){[,d,mo,y]=m}else{m=s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);if(!m)return null;[,y,mo,d]=m}
  const dt=new Date(+y,+mo-1,+d);if(dt.getFullYear()!=+y||dt.getMonth()!=+mo-1||dt.getDate()!=+d)return null;return y+'-'+CC.pad(+mo)+'-'+CC.pad(+d)}
const norm=s=>String(s||'').normalize('NFC').trim().toLowerCase();
function validate(rows){const codes=new Map(),phones=new Map();
  return rows.map((r,i)=>{const err=[];const o={row:i+2,raw:r};
    o.code=String(r['Mã NV']??'').trim();o.name=String(r['Họ tên']??'').trim();o.phone=String(r['SĐT']??'').replace(/\D/g,'');if(o.phone.length===9)o.phone='0'+o.phone;
    o.gender=/nữ|nu|f/i.test(r['Giới tính']||'')?'Nữ':'Nam';o.email=String(r['Email']||'').trim();o.title=String(r['Chức vụ']||'Nhân viên').trim();
    if(!o.code)err.push('Thiếu mã NV');if(!o.name)err.push('Thiếu họ tên');
    if(!/^0\d{9}$/.test(o.phone))err.push('SĐT không hợp lệ');
    const dp=A.D.depts.find(d=>norm(d.name)===norm(r['Phòng ban']));if(!dp)err.push('Không có phòng “'+(r['Phòng ban']||'')+'”');else o.dept=dp.id;
    const br=r['Chi nhánh']?A.D.branches.find(b=>norm(b.name)===norm(r['Chi nhánh'])):A.D.branches[0];if(!br)err.push('Không có chi nhánh “'+r['Chi nhánh']+'”');else o.branch=br.id;
    o.dob=parseDate(r['Ngày sinh']);if(o.dob===null){err.push('Ngày sinh sai định dạng');o.dob=''}
    o.joined=parseDate(r['Ngày vào làm']);if(o.joined===null){err.push('Ngày vào làm sai định dạng');o.joined=''}
    if(o.email&&!/^\S+@\S+\.\S+$/.test(o.email))err.push('Email sai');
    const ex=A.D.employees.find(e=>e.code===o.code);o.update=!!ex;
    if(A.D.employees.some(e=>e.phone===o.phone&&e.code!==o.code))err.push('SĐT trùng nhân viên khác');
    if(o.code){if(codes.has(o.code))err.push('Trùng mã với dòng '+codes.get(o.code));else codes.set(o.code,o.row)}
    if(o.phone){if(phones.has(o.phone))err.push('Trùng SĐT với dòng '+phones.get(o.phone));else phones.set(o.phone,o.row)}
    o.err=err;return o})}
V.import=function(el){
  const step=!imp?1:imp.done?3:2;
  el.innerHTML=`<div class="steps"><div class="${step===1?'on':'done'}">1. Tải file mẫu & chọn file</div><div class="${step===2?'on':step>2?'done':''}">2. Xem trước, kiểm lỗi</div><div class="${step===3?'on':''}">3. Lưu</div></div><div id="imp-body"></div>`;
  const body=$('#imp-body');
  if(step===1){body.innerHTML=`<div class="grid-2"><div class="card pad"><h3>Chọn file Excel nhân viên</h3>
    <div class="drop" id="drop"><div style="font-size:34px">📄</div><p><b>Kéo file .xlsx vào đây</b> hoặc</p><label class="btn primary">Chọn file<input type="file" id="file" accept=".xlsx,.xls,.csv" hidden></label>
     <p class="small muted" style="margin-top:12px">Hoặc <a href="#" id="try">dùng file thử có sẵn lỗi</a> để xem cách báo lỗi.</p></div></div>
   <div class="card pad"><h3>File mẫu</h3><p class="muted">Các cột cần có (đúng tên tiêu đề):</p><div class="row wrap">${COLS.map(c=>`<span class="badge ${['Mã NV','Họ tên','SĐT','Phòng ban'].includes(c)?'brand':''}">${c}</span>`).join('')}</div>
    <p class="small muted">Cột xanh là bắt buộc. Phòng ban, chi nhánh phải trùng tên đã tạo. Ngày dạng 25/12/1995. Mã NV đã có → cập nhật hồ sơ.</p><button class="btn" id="tpl">⬇ Tải file mẫu</button></div></div>`;
    $('#tpl').onclick=()=>{const ex=A.D.employees.slice(1,3).map(e=>[e.code.replace(/\d+$/,m=>String(+m+900)),e.name.replace(/\S+$/,'Mẫu'),e.gender,fmtDate(e.dob),'09'+String(e.phone).slice(2,10),'',A.dept(e.dept).name,e.title,A.branch(e.branch).name,fmtDate(A.today)]);
      const ws=XLSX.utils.aoa_to_sheet([COLS,...ex]);ws['!cols']=COLS.map(()=>({wch:16}));const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,'Nhân viên');XLSX.writeFile(wb,'mau-nhap-nhan-vien.xlsx')};
    const handle=f=>{const rd=new FileReader();rd.onload=ev=>{try{const wb=XLSX.read(ev.target.result,{type:'array'});const rows=XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{defval:''});
      if(!rows.length){toast('File không có dữ liệu','bad');return}const miss=['Mã NV','Họ tên','SĐT','Phòng ban'].filter(c=>!(c in rows[0]));if(miss.length){toast('Thiếu cột: '+miss.join(', '),'bad');return}
      imp={file:f.name,rows:validate(rows)};V.import(el)}catch(err){toast('Không đọc được file: '+err.message,'bad')}};rd.readAsArrayBuffer(f)};
    $('#file').onchange=e=>e.target.files[0]&&handle(e.target.files[0]);
    const dr=$('#drop');dr.ondragover=e=>{e.preventDefault();dr.style.borderColor='var(--brand)'};dr.ondragleave=()=>dr.style.borderColor='';dr.ondrop=e=>{e.preventDefault();dr.style.borderColor='';e.dataTransfer.files[0]&&handle(e.dataTransfer.files[0])};
    $('#try').onclick=ev=>{ev.preventDefault();const d1=A.D.depts[1].name,d2=A.D.depts[A.D.depts.length-1].name,b=A.D.branches[0].name,ex=A.D.employees[3];
      const rows=[{'Mã NV':'NV9001','Họ tên':'Trịnh Minh Khôi','Giới tính':'Nam','Ngày sinh':'14/03/1998','SĐT':'0912345671','Email':'khoi.trinh@gmail.com','Phòng ban':d1,'Chức vụ':'Nhân viên','Chi nhánh':b,'Ngày vào làm':'01/12/2026'},
        {'Mã NV':'NV9002','Họ tên':'Lâm Thị Bích','Giới tính':'Nữ','Ngày sinh':'02/07/2000','SĐT':'983456712','Email':'','Phòng ban':d2,'Chức vụ':'','Chi nhánh':'','Ngày vào làm':'05/12/2026'},
        {'Mã NV':'NV9003','Họ tên':'Châu Văn Lộc','Giới tính':'Nam','Ngày sinh':'31/02/1995','SĐT':'0912','Email':'loc@','Phòng ban':'Phòng Marketing','Chức vụ':'Nhân viên','Chi nhánh':b,'Ngày vào làm':'01/12/2026'},
        {'Mã NV':'NV9001','Họ tên':'Trịnh Minh Khôi (dòng lặp)','Giới tính':'Nam','Ngày sinh':'14/03/1998','SĐT':'0912345671','Email':'','Phòng ban':d1,'Chức vụ':'','Chi nhánh':b,'Ngày vào làm':''},
        {'Mã NV':ex.code,'Họ tên':ex.name,'Giới tính':ex.gender,'Ngày sinh':fmtDate(ex.dob),'SĐT':ex.phone,'Email':ex.email,'Phòng ban':A.dept(ex.dept).name,'Chức vụ':'Trưởng nhóm','Chi nhánh':A.branch(ex.branch).name,'Ngày vào làm':fmtDate(ex.joined)},
        {'Mã NV':'NV9004','Họ tên':'Quách Ngọc Hân','Giới tính':'Nữ','Ngày sinh':'1999-11-20','SĐT':'0389 112 233','Email':'han.qn@yahoo.com','Phòng ban':d1.toUpperCase(),'Chức vụ':'Nhân viên','Chi nhánh':b,'Ngày vào làm':'08/12/2026'}];
      imp={file:'file-thu-co-loi.xlsx',rows:validate(rows)};V.import(el)};
    return}
  if(step===2){const ok=imp.rows.filter(r=>!r.err.length),bad=imp.rows.filter(r=>r.err.length);
    body.innerHTML=`<div class="card pad"><div class="row wrap between"><div><h3 style="margin:0">${esc(imp.file)}</h3><span class="muted">${imp.rows.length} dòng · <b style="color:var(--ok)">${ok.length} hợp lệ</b> (${ok.filter(r=>r.update).length} cập nhật, ${ok.filter(r=>!r.update).length} thêm mới) · <b style="color:var(--bad)">${bad.length} lỗi</b></span></div>
      <div class="row"><button class="btn" id="i-back">← Chọn file khác</button>${bad.length?'<button class="btn" id="i-err">⬇ Tải danh sách lỗi</button>':''}<button class="btn primary" id="i-go" ${ok.length?'':'disabled'}>Lưu ${ok.length} dòng hợp lệ</button></div></div>
      <div class="tbl-wrap" style="margin-top:12px;max-height:520px"><table class="table"><thead><tr><th>Dòng</th><th>Mã NV</th><th>Họ tên</th><th>SĐT</th><th>Phòng ban</th><th>Kết quả kiểm tra</th></tr></thead><tbody>
      ${imp.rows.map(r=>`<tr class="${r.err.length?'err-row':''}"><td>${r.row}</td><td>${esc(r.code)}</td><td>${esc(r.name)}</td><td>${esc(r.phone)}</td><td>${esc(r.raw['Phòng ban'])}</td><td>${r.err.length?r.err.map(x=>`<span class="badge bad" style="margin:2px">${esc(x)}</span>`).join(''):r.update?'<span class="badge info">Cập nhật hồ sơ có sẵn</span>':'<span class="badge ok">Thêm mới</span>'}</td></tr>`).join('')}</tbody></table></div></div>`;
    $('#i-back').onclick=()=>{imp=null;V.import(el)};
    if($('#i-err'))$('#i-err').onclick=()=>{const ws=XLSX.utils.json_to_sheet(bad.map(r=>({...r.raw,'Lỗi':r.err.join('; ')})));const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,'Dòng lỗi');XLSX.writeFile(wb,'dong-loi.xlsx')};
    $('#i-go').onclick=()=>{let add=0,upd=0;ok.forEach(r=>{const f={code:r.code,name:r.name,phone:r.phone,gender:r.gender,email:r.email,dept:r.dept,branch:r.branch,title:r.title||'Nhân viên',...(r.dob?{dob:r.dob}:{}),...(r.joined?{joined:r.joined}:{})};
      const ex=A.D.employees.find(e=>e.code===r.code);if(ex){Object.assign(ex,f);upd++}else{A.D.employees.push({id:A.tid+'-e'+Date.now()+add,color:CC.COLORS[(A.D.employees.length)%10],appActive:false,rot:0,status:'active',role:'staff',dob:'',joined:A.today,...f});add++}});
      A.log('Nhập Excel “'+imp.file+'”: thêm '+add+', cập nhật '+upd+', bỏ qua '+bad.length+' dòng lỗi');imp={...imp,done:true,add,upd,skip:bad.length};V.import(el)};
    return}
  body.innerHTML=`<div class="card pad center"><div style="font-size:40px">✅</div><h2>Đã lưu xong</h2><p>Thêm mới <b>${imp.add}</b> · cập nhật <b>${imp.upd}</b> · bỏ qua <b>${imp.skip}</b> dòng lỗi.</p><div class="row" style="justify-content:center"><a class="btn primary" href="#emp">Xem danh sách nhân viên</a><button class="btn" id="i-new">Nhập file khác</button></div></div>`;
  $('#i-new').onclick=()=>{imp=null;V.import(el)};
};

/* ---------- Nhật ký ---------- */
V.audit=function(el){el.innerHTML=`<div class="card"><table class="table"><thead><tr><th style="width:150px">Thời gian</th><th style="width:200px">Người làm</th><th>Thay đổi</th></tr></thead><tbody>
  ${A.D.audit.slice(0,200).map(a=>`<tr><td class="nowrap small">${esc(a.at.slice(8,10)+'/'+a.at.slice(5,7)+'/'+a.at.slice(0,4)+a.at.slice(10))}</td><td>${esc(a.who)}</td><td>${esc(a.what)}</td></tr>`).join('')}</tbody></table></div>
  <p class="small muted">Bản thật lưu thêm giá trị cũ → mới cho từng trường, không ai sửa/xoá được nhật ký.</p>`};
})();
