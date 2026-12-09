/* App nhân viên (mô phỏng) */
(function(){
const{esc,$,$$,toast,avatar,daySummary,CODE_LABEL,fmtDate,WD}=UI;
let S=CC.Store.load();
const today=CC.ymd(new Date());
const SCEN=[
 {id:'office',title:'Ở văn phòng, bắt wifi công ty',desc:'Trong bán kính + đúng wifi → hợp lệ ngay',dist:b=>Math.round(b.radius*0.25),wifi:b=>b.wifi[0]},
 {id:'wifi',title:'Trong toà nhà, GPS yếu (lệch 140 m)',desc:'Ngoài bán kính nhưng bắt wifi công ty → vẫn hợp lệ',dist:b=>b.radius+40,wifi:b=>b.wifi[0]},
 {id:'outside',title:'Quán cà phê cách 1,2 km',desc:'Ngoài vùng, wifi lạ → chấm được nhưng chờ duyệt',dist:()=>1200,wifi:()=>({ssid:'Highlands_Free',bssid:'aa:bb:cc:00:11:22'})},
 {id:'fake',title:'Dùng app giả vị trí (Fake GPS)',desc:'Phát hiện vị trí giả → chặn, không cho chấm',dist:b=>5,wifi:()=>null,mock:true}];
const st={tab:'home',scen:'office',online:true,overlay:null};
const save=()=>CC.Store.save(S);
const T=()=>S.tenants.find(t=>t.id===S.session.appTenant);
const D=()=>S.data[S.session.appTenant];
const me=()=>D()&&D().employees.find(e=>e.id===S.session.appUser);
const shiftById=id=>D().shifts.find(s=>s.id===id);
const branchOf=e=>D().branches.find(b=>b.id===e.branch);
const now=()=>{const n=new Date();return CC.pad(n.getHours())+':'+CC.pad(n.getMinutes())};
const queue=()=>S.session.appQueue||(S.session.appQueue=[]);

function tick(){$('#sb-time').textContent=now();const c=$('#clock');if(c){const n=new Date();c.textContent=now()+':'+CC.pad(n.getSeconds())}}
setInterval(tick,1000);

/* ---- bảng điều khiển giả lập ---- */
function drawCtrl(){$('#scen').innerHTML=SCEN.map(s=>`<label class="opt"><input type="radio" name="sc" value="${s.id}" ${st.scen===s.id?'checked':''}><span><b>${s.title}</b><br><span class="small muted">${s.desc}</span></span></label>`).join('');
  $$('#scen input').forEach(i=>i.onchange=()=>{st.scen=i.value;toast('Giả lập: '+SCEN.find(s=>s.id===i.value).title)})}
$('#net').onchange=e=>{st.online=!e.target.checked;$('#sb-ic').textContent=st.online?'📶 🔋':'✈️ 🔋';
  $('#offbar').innerHTML=st.online?'':'<div class="offline-bar">Không có mạng · lần chấm sẽ được lưu tạm trên máy</div>';
  if(st.online&&queue().length){const n=queue().length;queue().forEach(r=>D().records.push(r));S.session.appQueue=[];save();toast('Có mạng lại · đã gửi '+n+' lần chấm lưu tạm','ok');render()}};

/* ---- đăng nhập ---- */
function pickDemoUser(t){const d=S.data[t.id];const list=d.employees.filter(e=>e.status==='active'&&e.role!=='admin');
  return list.find(e=>CC.shiftOf(S,t.id,e,today)&&!d.records.some(r=>r.emp===e.id&&r.date===today))||list.find(e=>CC.shiftOf(S,t.id,e,today))||list[0]}
function loginView(){
  $('#tabbar').style.display='none';
  const t=S.tenants.find(x=>x.code==='ANPHAT');const e=pickDemoUser(t);
  $('#scr').innerHTML=`<div style="padding:30px 24px">
   <div style="width:64px;height:64px;border-radius:18px;background:linear-gradient(135deg,#14b8a6,#0f766e);display:grid;place-items:center;color:#fff;font-weight:800;font-size:24px">CC</div>
   <h2 style="margin-top:16px">Chấm công</h2><p class="muted">Kích hoạt lần đầu bằng mã công ty, SĐT và mã kích hoạt do HR gửi.</p>
   <div class="stack" style="margin-top:18px">
    <div class="field"><label>Mã công ty</label><input class="input" id="l-c" value="ANPHAT" style="text-transform:uppercase"></div>
    <div class="field"><label>Số điện thoại</label><input class="input" id="l-p" value="${esc(e.phone)}" inputmode="tel"></div>
    <div class="field"><label>Mã kích hoạt</label><input class="input" id="l-k" value="${String(Math.abs([...e.id].reduce((a,c)=>a*31+c.charCodeAt(0),7))%900000+100000)}" inputmode="numeric"></div>
    <button class="btn primary" id="l-go" style="height:46px">Kích hoạt & đăng nhập</button>
    <p class="small muted center">Đã điền sẵn tài khoản thử: <b>${esc(e.name)}</b>.<br>Lần sau mở app sẽ dùng vân tay/Face ID.</p></div></div>`;
  $('#l-go').onclick=()=>{const c=$('#l-c').value.trim().toUpperCase();const p=$('#l-p').value.replace(/\D/g,'');const t=S.tenants.find(x=>x.code===c);
    if(!t){toast('Sai mã công ty','bad');return}if(t.status==='locked'){toast('Công ty đang tạm khoá, liên hệ HR','bad');return}
    const u=S.data[t.id].employees.find(x=>x.phone===p);if(!u){toast('SĐT không có trong công ty '+c,'bad');return}if(u.status!=='active'){toast('Tài khoản đã nghỉ việc','bad');return}
    S.session.appTenant=t.id;S.session.appUser=u.id;u.appActive=true;save();st.tab='home';render()};
}

/* ---- trang chủ ---- */
function todayState(e){const recs=D().records.concat(queue()).filter(r=>r.emp===e.id&&r.date===today);const ins=recs.filter(r=>r.type==='in'&&r.status!=='rejected'),outs=recs.filter(r=>r.type==='out'&&r.status!=='rejected');
  return{recs,inR:ins[0],outR:outs[outs.length-1],next:!ins.length?'in':'out'}}
function home(){
  const e=me(),t=T();const sid=CC.shiftOf(S,t.id,e,today);const s=sid&&shiftById(sid);const ts=todayState(e);
  const n=new Date();const lateNow=s&&!ts.inR?CC.toMin(now())-CC.toMin(s.start):0;
  const notices=[];const pend=D().records.filter(r=>r.emp===e.id&&r.status==='pending').length;const rej=D().records.filter(r=>r.emp===e.id&&r.status==='rejected'&&r.date>=CC.ymd(new Date(Date.now()-7*864e5)));
  if(pend)notices.push(`<div class="notice"><span style="font-size:20px">⏳</span><span class="small"><b>${pend} lần chấm đang chờ quản lý duyệt</b><br>do chấm ngoài vùng công ty</span></div>`);
  rej.forEach(r=>notices.push(`<div class="notice" style="border-color:#f3c4c4"><span style="font-size:20px">⛔</span><span class="small"><b>Lần chấm ${r.time} ngày ${fmtDate(r.date)} bị từ chối</b>${r.reason?'<br>Lý do: '+esc(r.reason):''}</span></div>`));
  if(queue().length)notices.push(`<div class="notice"><span style="font-size:20px">📤</span><span class="small"><b>${queue().length} lần chấm đang lưu tạm</b><br>sẽ tự gửi khi có mạng</span></div>`);
  $('#scr').innerHTML=`<div class="hero"><div class="row between"><div class="row">${avatar(e,38)}<div><b>${esc(e.name)}</b><div class="small" style="opacity:.85">${esc(t.short)} · ${esc(e.title)}</div></div></div><span style="font-size:20px">🔔</span></div>
   <div class="clock" id="clock">${now()}</div><div style="opacity:.9">${['Chủ nhật','Thứ hai','Thứ ba','Thứ tư','Thứ năm','Thứ sáu','Thứ bảy'][n.getDay()]}, ${fmtDate(today)}</div></div>
   <div class="card sh-card"><div class="row between"><div><span class="small muted">Ca hôm nay</span><div><b style="font-size:16px">${s?esc(s.name):'Không có ca'}</b></div></div>${s?`<span class="chip" style="background:${s.color};color:#fff;padding:4px 10px;border-radius:8px;font-weight:700">${s.start} – ${s.end}</span>`:''}</div>
    <div class="small muted" style="margin-top:4px">📍 ${esc(branchOf(e).name)}</div>
    ${ts.outR?`<button class="big done"><span style="font-size:30px">✓</span>Đã xong ca<small>${ts.inR.time} → ${ts.outR.time}</small></button>`:
     `<button class="big ${ts.next==='out'?'out':''}" id="go"><span style="font-size:30px">${ts.next==='in'?'👆':'👋'}</span>${ts.next==='in'?'VÀO CA':'RA CA'}<small>${s?(ts.next==='in'?(lateNow>s.grace?'Đang trễ '+lateNow+' phút':'Bấm để chấm công'):'Hết ca lúc '+s.end):'Chấm công ngoài lịch'}</small></button>`}
    <div class="row" style="justify-content:space-around;margin-top:10px;text-align:center">
     <div><div class="small muted">Giờ vào</div><b>${ts.inR?ts.inR.time:'--:--'}</b></div><div><div class="small muted">Giờ ra</div><b>${ts.outR?ts.outR.time:'--:--'}</b></div>
     <div><div class="small muted">Trạng thái</div><b>${(()=>{if(!s)return'—';const x=daySummary({...S,data:{...S.data,[t.id]:{...D(),records:D().records.concat(queue())}}},t.id,e,today,today);return x.late?'<span style="color:var(--warn)">Trễ '+x.late+'′</span>':(CODE_LABEL[x.code]||[''])[0]})()}</b></div></div></div>
   ${notices.join('')}
   <div class="pad16"><h3>Hoạt động hôm nay</h3>${ts.recs.length?ts.recs.slice().reverse().map(r=>`<div class="tl"><img src="${UI.photoOf(e,r)}" style="width:44px;height:54px;border-radius:8px;object-fit:cover"><div class="grow"><b>${r.type==='in'?'Vào ca':'Ra ca'} · ${r.time}</b><div class="small muted">cách ${r.dist} m · ${esc(r.wifi||'không wifi')}</div></div>${r.queued?'<span class="badge warn">Lưu tạm</span>':r.status==='pending'?'<span class="badge info">Chờ duyệt</span>':r.status==='rejected'?'<span class="badge bad">Từ chối</span>':'<span class="badge ok">Hợp lệ</span>'}</div>`).join(''):'<p class="muted small">Chưa chấm công hôm nay.</p>'}</div>`;
  const go=$('#go');if(go)go.onclick=()=>checkFlow(ts.next,s);
}

/* ---- luồng chấm công ---- */
function full(title,html){const el=document.createElement('div');el.className='full';el.innerHTML=`<div class="hd"><button class="btn ghost sm" data-x>✕</button><b>${title}</b></div><div class="bd">${html}</div>`;$('#screen').appendChild(el);$('[data-x]',el).onclick=()=>{stopCam();el.remove()};return el}
let stream=null;function stopCam(){if(stream){stream.getTracks().forEach(t=>t.stop());stream=null}}
function checkFlow(type,s){
  const e=me(),b=branchOf(e),sc=SCEN.find(x=>x.id===st.scen);const dist=sc.dist(b),wifi=sc.wifi(b);
  const el=full(type==='in'?'Chấm công vào ca':'Chấm công ra ca',`<div id="chk"></div><div id="nxt"></div>`);
  const steps=[['Đồng bộ giờ máy chủ',()=>[true,st.online?'Dùng giờ máy chủ: '+now():'Mất mạng · dùng giờ máy, máy chủ đối chiếu khi gửi']],
   ['Kiểm tra vị trí giả',()=>sc.mock?[false,'Phát hiện app giả vị trí đang bật']:[true,'Không phát hiện giả lập']],
   ['Lấy vị trí GPS',()=>[dist<=b.radius,`Cách ${esc(b.name)} ${dist.toLocaleString('vi')} m (cho phép ${b.radius} m)`]],
   ['Kiểm tra wifi',()=>{const ok=wifi&&b.wifi.some(w=>w.bssid===wifi.bssid);return[ok,wifi?`Đang bắt “${esc(wifi.ssid)}”${ok?' — wifi công ty':' — không phải wifi công ty'}`:'Không kết nối wifi']}]];
  const res=[];let i=0;
  const draw=()=>{$('#chk',el).innerHTML=steps.map((x,k)=>{const r=res[k];return`<div class="check">${k<res.length?`<span class="ic" style="background:${r[0]?'var(--ok)':(k===2||k===3)?'var(--warn)':'var(--bad)'}">${r[0]?'✓':'!'}</span>`:k===res.length?'<span class="spin"></span>':'<span class="ic" style="background:#e2e8f0"></span>'}<div><b>${x[0]}</b>${r?`<div class="small muted">${r[1]}</div>`:''}</div></div>`}).join('')};
  draw();
  const step=()=>{if(i>=steps.length){decide();return}res.push(steps[i][1]());i++;draw();if(sc.mock&&i===2){decide();return}setTimeout(step,450)};setTimeout(step,400);
  function decide(){
    if(sc.mock){$('#nxt',el).innerHTML=`<div class="card pad center" style="border-color:#f3c4c4"><div style="font-size:34px">⛔</div><b>Không thể chấm công</b><p class="small muted">Tắt ứng dụng giả vị trí rồi thử lại. Lần thử này đã được ghi lại cho quản lý.</p><button class="btn" data-x2>Đóng</button></div>`;$('[data-x2]',el).onclick=()=>el.remove();
      D().audit.unshift({at:today+' '+now(),who:e.name,what:'⚠ App phát hiện giả lập vị trí khi chấm công — đã chặn'});save();return}
    const inZone=res[2][0]||res[3][0];
    $('#nxt',el).innerHTML=`<div class="card pad" style="margin-top:4px;${inZone?'':'border-color:#f6dc9a;background:#fffbeb'}">${inZone?`<b style="color:var(--ok)">✓ Bạn đang ở công ty</b><div class="small muted">${res[2][0]?'Trong bán kính cho phép':'Xác nhận qua wifi công ty'}</div>`:
      `<b style="color:var(--warn)">Bạn đang ở ngoài công ty</b><div class="small muted">Vẫn chấm được, nhưng cần quản lý duyệt.</div><div class="field" style="margin-top:8px"><label>Lý do (bắt buộc)</label><input class="input" id="why" placeholder="VD: Đi gặp khách ở Q.1"></div>`}</div>
      <button class="btn primary" id="to-cam" style="width:100%;height:46px;margin-top:12px">📷 Tiếp tục · chụp ảnh xác nhận</button>`;
    $('#to-cam',el).onclick=()=>{const why=$('#why',el)?$('#why',el).value.trim():'';if(!inZone&&!why){toast('Nhập lý do chấm ngoài công ty','bad');return}camera(el,{type,s,dist,wifi,inZone,why})}}
}
function camera(el,ctx){
  const e=me();const bd=$('.bd',el);
  bd.innerHTML=`<div class="cam" id="cam"><img src="${UI.fakePhoto(e,'live'+Date.now())}" id="fake"><div class="oval"></div><div class="stamp">${esc(T().short)} · ${now()} ${fmtDate(today)}<br>Camera trước · không chọn được ảnh có sẵn</div></div>
   <p class="small muted center" style="margin:8px 0 0" id="camhint">Đưa khuôn mặt vào khung tròn</p><button class="shutter" id="snap" aria-label="Chụp"></button>`;
  if(navigator.mediaDevices&&navigator.mediaDevices.getUserMedia){navigator.mediaDevices.getUserMedia({video:{facingMode:'user',width:480,height:640},audio:false}).then(sm=>{if(!el.isConnected){sm.getTracks().forEach(t=>t.stop());return}stream=sm;const v=document.createElement('video');v.autoplay=true;v.playsInline=true;v.muted=true;v.srcObject=sm;v.id='vid';$('#fake',el).replaceWith(v)}).catch(()=>{$('#camhint',el).textContent='Không mở được camera (máy tính không có / chưa cho phép) → dùng ảnh minh hoạ'})}
  $('#snap',el).onclick=()=>{let photo=null;const v=$('#vid',el);
    if(v&&v.videoWidth){const c=document.createElement('canvas');c.width=240;c.height=300;const g=c.getContext('2d');const sw=v.videoWidth,sh=v.videoHeight,ratio=240/300;let w=sw,h=sw/ratio;if(h>sh){h=sh;w=sh*ratio}
      g.translate(240,0);g.scale(-1,1);g.drawImage(v,(sw-w)/2,(sh-h)/2,w,h,0,0,240,300);photo=c.toDataURL('image/jpeg',0.6)}
    stopCam();submit(el,ctx,photo)};
}
function submit(el,ctx,photo){
  const e=me();const rec={id:S.session.appTenant+'-r'+Date.now(),emp:e.id,date:today,type:ctx.type,time:now(),shift:ctx.s?ctx.s.id:null,branch:e.branch,dist:ctx.dist,wifi:ctx.wifi?ctx.wifi.ssid:null,status:ctx.inZone&&ctx.s?'ok':'pending',offline:!st.online,note:ctx.why||(ctx.s?'':'Chấm công ngoài lịch'),...(photo?{photo}:{})};
  if(st.online)D().records.push(rec);else queue().push({...rec,queued:true});save();
  const s=ctx.s;let msg='';if(s&&ctx.type==='in'){const l=CC.toMin(rec.time)-CC.toMin(s.start);msg=l>s.grace?`Bạn trễ ${l} phút so với ca ${s.start}`:l<-60?`Sớm hơn giờ vào ca (${s.start}) ${Math.floor(-l/60)} giờ ${-l%60} phút`:'Đúng giờ 👍'}
  if(s&&ctx.type==='out'){const x=CC.toMin(s.end)-CC.toMin(rec.time);msg=!s.overnight&&x>s.grace?`Về sớm ${x} phút so với ca ${s.end}`:'Hết ca, nghỉ ngơi nhé!'}
  $('.bd',el).innerHTML=`<div class="center" style="padding-top:30px"><div style="width:90px;height:90px;border-radius:50%;margin:0 auto;display:grid;place-items:center;font-size:44px;color:#fff;background:${!st.online?'#d97706':rec.status==='ok'?'var(--ok)':'var(--info)'}">${!st.online?'📤':rec.status==='ok'?'✓':'⏳'}</div>
    <h2 style="margin-top:16px">${!st.online?'Đã lưu tạm trên máy':rec.status==='ok'?(ctx.type==='in'?'Đã vào ca':'Đã ra ca'):'Đã gửi, chờ duyệt'}</h2><div style="font-size:34px;font-weight:700">${rec.time}</div><p class="muted">${msg}</p>
    <img src="${UI.photoOf(e,rec)}" style="width:120px;height:150px;border-radius:12px;object-fit:cover;border:1px solid var(--line)">
    ${!st.online?'<p class="small muted">Tắt chế độ “Mất mạng” ở bảng bên phải để thấy app tự gửi.</p>':rec.status==='pending'?'<p class="small muted">Quản lý sẽ thấy ảnh, vị trí và lý do của bạn.</p>':''}
    <button class="btn primary" id="ok" style="width:100%;height:46px;margin-top:14px">Xong</button></div>`;
  $('#ok',el).onclick=()=>{el.remove();render()};
}

/* ---- lịch ca ---- */
function sched(){const e=me();const mon=new Date();mon.setDate(mon.getDate()-((mon.getDay()+6)%7));
  const wk=[0,1].map(w=>[...Array(7)].map((_,i)=>{const d=new Date(mon);d.setDate(d.getDate()+w*7+i);return CC.ymd(d)}));
  $('#scr').innerHTML=`<div class="pad16"><h2>Lịch ca của tôi</h2>${wk.map((days,w)=>`<h3 style="margin-top:14px">${w?'Tuần sau':'Tuần này'}</h3><div class="card">${days.map(d=>{const sid=CC.shiftOf(S,S.session.appTenant,e,d);const s=sid&&shiftById(sid);const wd=new Date(d+'T00:00').getDay();
    return`<div class="tl" style="padding:10px 14px;${d===today?'background:var(--brand-soft)':''}"><div style="width:46px;text-align:center"><div class="small muted">${WD[wd]}</div><b>${d.slice(8)}/${d.slice(5,7)}</b></div><div class="grow">${s?`<b>${esc(s.name)}</b><div class="small muted">${s.start} – ${s.end}${s.overnight?' (qua đêm)':''}</div>`:'<span class="muted">Nghỉ</span>'}</div>${s?`<span style="width:10px;height:10px;border-radius:50%;background:${s.color}"></span>`:''}</div>`}).join('')}</div>`).join('')}
    <p class="small muted">Lịch do quản lý xếp trên web. Có thay đổi app sẽ báo.</p></div>`}

/* ---- lịch sử ---- */
function hist(){const e=me();const m=today.slice(0,7);const[y,mm]=m.split('-').map(Number);const n=new Date(y,mm,0).getDate();const first=(new Date(y,mm-1,1).getDay()+6)%7;
  let work=0,late=0,lateN=0,absent=0;const cells=[];for(let i=1;i<=n;i++){const d=m+'-'+CC.pad(i);const s=daySummary(S,S.session.appTenant,e,d,today);work+=s.work;if(s.late){late+=s.late;lateN++}if(s.code==='absent')absent++;cells.push([d,s])}
  const col={ok:'#16a34a',late:'#d97706',absent:'#dc2626',noout:'#d97706',noin:'#d97706',pending:'#2563eb',working:'#16a34a',notyet:'#dc2626',extra:'#2563eb'};
  const recs=D().records.filter(r=>r.emp===e.id&&r.date.startsWith(m)).sort((a,b)=>(b.date+b.time).localeCompare(a.date+a.time)).slice(0,14);
  $('#scr').innerHTML=`<div class="pad16"><h2>Công tháng ${mm}/${y}</h2>
   <div class="row" style="gap:8px"><div class="card pad grow center"><div class="small muted">Ngày công</div><b style="font-size:22px">${work}</b></div><div class="card pad grow center"><div class="small muted">Đi trễ</div><b style="font-size:22px;color:var(--warn)">${lateN}</b><div class="small muted">${late} phút</div></div><div class="card pad grow center"><div class="small muted">Vắng</div><b style="font-size:22px;color:var(--bad)">${absent}</b></div></div>
   <div class="card pad" style="margin-top:12px"><div class="cal">${WD.slice(1).concat('CN').map(w=>`<div class="h">${w}</div>`).join('')}${'<div></div>'.repeat(first)}${cells.map(([d,s])=>`<div style="${d===today?'background:var(--brand-soft);font-weight:700':''}">${+d.slice(8)}${col[s.code]?`<i class="dot" style="background:${col[s.code]}"></i>`:'<i class="dot"></i>'}</div>`).join('')}</div>
    <div class="legend" style="margin-top:8px;font-size:11px"><span><b style="color:#16a34a">●</b>Đủ</span><span><b style="color:#d97706">●</b>Trễ/thiếu</span><span><b style="color:#dc2626">●</b>Vắng</span><span><b style="color:#2563eb">●</b>Chờ duyệt</span></div></div>
   <h3 style="margin-top:14px">Các lần chấm gần đây</h3><div class="card" style="padding:0 14px">${recs.map(r=>`<div class="tl"><div class="grow"><b>${r.type==='in'?'Vào':'Ra'} ${r.time}</b> <span class="small muted">${WD[new Date(r.date+'T00:00').getDay()]} ${fmtDate(r.date)}</span><div class="small muted">cách ${r.dist} m</div></div>${r.status==='pending'?'<span class="badge info">Chờ duyệt</span>':r.status==='rejected'?'<span class="badge bad">Từ chối</span>':r.status==='approved'?'<span class="badge ok">Đã duyệt</span>':'<span class="badge ok">Hợp lệ</span>'}</div>`).join('')||'<p class="muted">Chưa có.</p>'}</div>
   <div class="soon small" style="margin-top:12px">Sắp có: gửi đơn xin nghỉ / giải trình quên chấm ngay trong app.</div></div>`}

/* ---- cá nhân ---- */
function prof(){const e=me(),t=T();const dept=D().depts.find(d=>d.id===e.dept);
  $('#scr').innerHTML=`<div class="pad16 center">${avatar(e,76)}<h2 style="margin-top:10px">${esc(e.name)}</h2><div class="muted">${esc(e.code)} · ${esc(e.title)}</div></div>
   <div class="card" style="margin:0 16px;padding:0 14px">${[['Công ty',t.name],['Phòng ban',dept.name],['Chi nhánh',branchOf(e).name],['SĐT',e.phone],['Email',e.email],['Ngày vào làm',fmtDate(e.joined)]].map(([k,v])=>`<div class="tl"><span class="muted grow">${k}</span><b class="right" style="max-width:60%">${esc(v)}</b></div>`).join('')}</div>
   <div class="pad16 stack"><div class="card pad row between"><span>Mở app bằng vân tay / Face ID</span><span class="switch"><input type="checkbox" checked><span></span></span></div>
    <div class="card pad row between"><span>Nhắc chấm công trước ca 10 phút</span><span class="switch"><input type="checkbox" checked><span></span></span></div>
    <button class="btn danger" id="lo" style="width:100%">Đăng xuất</button>
    <p class="small muted center">Đổi người thử: đăng xuất rồi sửa SĐT bằng SĐT nhân viên khác trên web quản trị.</p></div>`;
  $('#lo').onclick=()=>{S.session.appUser=null;save();render()}}

function render(){
  S=CC.Store.load();drawCtrl();
  if(!me()||T().status==='locked'||me().status!=='active'){loginView();return}
  const tb=$('#tabbar');tb.style.display='';const tabs=[['home','🏠','Chấm công'],['sched','🗓️','Lịch ca'],['hist','📊','Công tháng'],['prof','👤','Cá nhân']];
  tb.innerHTML=tabs.map(t=>`<button data-t="${t[0]}" class="${st.tab===t[0]?'on':''}"><span>${t[1]}</span>${t[2]}</button>`).join('');
  $$('button',tb).forEach(b=>b.onclick=()=>{st.tab=b.dataset.t;render()});
  ({home,sched,hist,prof})[st.tab]();$('#scr').scrollTop=0;tick();
}
window.addEventListener('storage',e=>{if(e.key==='cc-proto-v1'&&!document.querySelector('.full'))render()});
render();
})();
