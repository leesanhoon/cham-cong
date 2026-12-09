/* Tiện ích giao diện dùng chung */
(function(){
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const $=(s,r=document)=>r.querySelector(s);const $$=(s,r=document)=>[...r.querySelectorAll(s)];
function toast(msg,kind=''){let w=$('.toast-wrap');if(!w){w=document.createElement('div');w.className='toast-wrap';document.body.appendChild(w)}
  const t=document.createElement('div');t.className='toast '+kind;t.textContent=msg;w.appendChild(t);setTimeout(()=>t.remove(),2600)}
function ensureOverlay(){let o=$('#ui-overlay');if(!o){o=document.createElement('div');o.id='ui-overlay';o.className='overlay';document.body.appendChild(o);o.onclick=()=>{closeDrawer();closeDialog()}}return o}
function openDrawer(title,bodyHtml,footHtml){ensureOverlay().classList.add('show');let d=$('#ui-drawer');if(!d){d=document.createElement('aside');d.id='ui-drawer';d.className='drawer';document.body.appendChild(d)}
  d.innerHTML=`<header><h3 style="margin:0">${esc(title)}</h3><button class="btn ghost sm" data-close>✕</button></header><div class="body">${bodyHtml}</div>${footHtml?`<footer>${footHtml}</footer>`:''}`;
  $('[data-close]',d).onclick=closeDrawer;requestAnimationFrame(()=>d.classList.add('show'));return d}
function closeDrawer(){const d=$('#ui-drawer');if(d)d.classList.remove('show');if(!$('#ui-dialog.show'))ensureOverlay().classList.remove('show')}
function closeDialog(){const d=$('#ui-dialog');if(d)d.classList.remove('show');if(!$('#ui-drawer.show'))ensureOverlay().classList.remove('show')}
function dialog({title,html,ok='Đồng ý',cancel='Huỷ',danger=false,onOk}){ensureOverlay().classList.add('show');let d=$('#ui-dialog');if(!d){d=document.createElement('div');d.id='ui-dialog';d.className='dialog';document.body.appendChild(d)}
  d.innerHTML=`<h3>${esc(title)}</h3><div>${html||''}</div><div class="actions">${cancel?`<button class="btn" data-x>${esc(cancel)}</button>`:''}<button class="btn ${danger?'danger':'primary'}" data-ok>${esc(ok)}</button></div>`;
  d.classList.add('show');if($('[data-x]',d))$('[data-x]',d).onclick=closeDialog;
  $('[data-ok]',d).onclick=()=>{if(onOk&&onOk(d)===false)return;closeDialog()};const f=$('input,select,textarea',d);if(f)f.focus();return d}
const initials=n=>{const p=n.trim().split(/\s+/);return (p[p.length-2]?.[0]||'')+(p[p.length-1]?.[0]||'')};
const avatar=(e,size=34)=>`<span class="avatar" style="background:${e.color};width:${size}px;height:${size}px;font-size:${Math.round(size*.38)}px">${esc(initials(e.name))}</span>`;
// ảnh selfie giả: hình người cách điệu theo màu nhân viên + độ lệch theo seed
function fakePhoto(e,seed){const r=CC.rng(e.id+seed);const bg=['#dbe7f3','#e8e2d6','#dfe9df','#ece0e6','#e4e4ee'][Math.floor(r()*5)];
  const skin=['#f1c7a5','#e0ac85','#c98e6b','#f3d2b8'][Math.floor(r()*4)];const hair=['#2b1d16','#3b2a20','#1a1a1a','#5a3a22'][Math.floor(r()*4)];
  const dx=Math.round((r()-.5)*16);const nu=e.gender==='Nữ';
  const svg=`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 120 150'><rect width='120' height='150' fill='${bg}'/><rect x='0' y='0' width='120' height='38' fill='#fff' opacity='.35'/>
  <path d='M${18+dx} 150 Q${60+dx} 92 ${102+dx} 150Z' fill='${e.color}'/>
  ${nu?`<path d='M${33+dx} 78 Q${30+dx} 36 ${60+dx} 34 Q${90+dx} 36 ${87+dx} 78 L${87+dx} 104 L${33+dx} 104Z' fill='${hair}'/>`:''}
  <rect x='${52+dx}' y='86' width='16' height='18' fill='${skin}'/><ellipse cx='${60+dx}' cy='68' rx='22' ry='26' fill='${skin}'/>
  <path d='M${38+dx} 62 Q${40+dx} 38 ${60+dx} 40 Q${82+dx} 38 ${82+dx} 62 Q${74+dx} 50 ${60+dx} 50 Q${46+dx} 50 ${38+dx} 62Z' fill='${hair}'/>
  <circle cx='${52+dx}' cy='68' r='2.4' fill='#222'/><circle cx='${68+dx}' cy='68' r='2.4' fill='#222'/><path d='M${53+dx} 80 Q${60+dx} 85 ${67+dx} 80' stroke='#8a4a3a' stroke-width='2' fill='none'/></svg>`;
  return 'data:image/svg+xml;utf8,'+encodeURIComponent(svg)}
// bản đồ cách điệu: vòng tròn bán kính chi nhánh + vị trí chấm
function miniMap(branch,dist,w=320,h=200){if(!branch)return'';const cx=w/2,cy=h/2;const maxShow=Math.max(branch.radius*2.2,dist*1.25,50);const scale=(Math.min(w,h)/2-14)/maxShow;
  const rr=branch.radius*scale;const ang=((dist*37)%360)*Math.PI/180;const px=cx+Math.cos(ang)*dist*scale,py=cy+Math.sin(ang)*dist*scale;const inside=dist<=branch.radius;
  let roads='';for(let i=0;i<5;i++){roads+=`<path d='M0 ${30+i*42} L${w} ${10+i*48}' stroke='#fff' stroke-width='${i%2?6:10}'/>`;}
  return `<svg viewBox='0 0 ${w} ${h}' width='100%' style='border-radius:10px;display:block;background:#e9efe6'>
   <rect width='${w}' height='${h}' fill='#eef2ea'/>${roads}<path d='M${w*.62} 0 L${w*.5} ${h}' stroke='#fff' stroke-width='9'/>
   <rect x='${w*.08}' y='${h*.62}' width='60' height='40' rx='4' fill='#dce6d4'/><rect x='${w*.72}' y='${h*.12}' width='70' height='46' rx='4' fill='#d6e2ee'/>
   <circle cx='${cx}' cy='${cy}' r='${rr}' fill='rgba(15,118,110,.14)' stroke='#0f766e' stroke-width='2' stroke-dasharray='5 4'/>
   <rect x='${cx-7}' y='${cy-7}' width='14' height='14' rx='3' fill='#0f766e'/><text x='${cx}' y='${cy+22}' text-anchor='middle' font-size='10' font-weight='700' fill='#0f766e'>Công ty</text>
   <line x1='${cx}' y1='${cy}' x2='${px}' y2='${py}' stroke='${inside?'#16a34a':'#dc2626'}' stroke-width='1.5' stroke-dasharray='3 3'/>
   <circle cx='${px}' cy='${py}' r='9' fill='${inside?'#16a34a':'#dc2626'}' stroke='#fff' stroke-width='3'/>
   <text x='8' y='${h-8}' font-size='10.5' fill='#475467'>Bán kính cho phép ${branch.radius} m · cách ${dist} m</text></svg>`}
// tính công 1 ngày
function daySummary(state,tid,e,date,today){
  const D=state.data[tid];const sid=CC.shiftOf(state,tid,e,date);const s=sid?D.shifts.find(x=>x.id===sid):null;
  const recs=D.records.filter(r=>r.emp===e.id&&r.date===date&&r.status!=='rejected');
  const ins=recs.filter(r=>r.type==='in').sort((a,b)=>a.time.localeCompare(b.time));const outs=recs.filter(r=>r.type==='out').sort((a,b)=>b.time.localeCompare(a.time));
  const inR=ins[0],outR=outs[0];const res={shift:s,inR,outR,late:0,early:0,work:0,code:'off',pending:recs.some(r=>r.status==='pending')};
  if(!s){if(inR){res.code='extra';res.work=0}return res}
  if(date>today){res.code='future';return res}
  if(!inR&&!outR){res.code=date===today?'notyet':'absent';return res}
  const st=CC.toMin(s.start);let en=CC.toMin(s.end);if(s.overnight)en+=1440;
  if(inR){const m=CC.toMin(inR.time);const l=m-st;if(l>s.grace)res.late=l}
  if(outR){let m=CC.toMin(outR.time);if(s.overnight&&m<st)m+=1440;const x=en-m;if(x>s.grace)res.early=x}
  const half=(en-st-s.breakMin)<=300;const full=half?0.5:1;
  if(inR&&outR){res.work=full;res.code=res.late||res.early?'late':'ok'}
  else if(inR){res.code=date===today?'working':'noout';res.work=date===today?0:full/2}
  else{res.code='noin';res.work=full/2}
  if(res.pending)res.code='pending';
  return res}
const CODE_LABEL={ok:['Đủ công','ok'],late:['Trễ/sớm','warn'],absent:['Vắng','bad'],noout:['Quên chấm ra','warn'],noin:['Thiếu chấm vào','warn'],working:['Đang làm','info'],notyet:['Chưa chấm','bad'],pending:['Chờ duyệt','info'],off:['Nghỉ','' ],future:['—',''],extra:['Ngoài lịch','info']};
const fmtDate=d=>{const[y,m,dd]=d.split('-');return dd+'/'+m+'/'+y};
const WD=['CN','T2','T3','T4','T5','T6','T7'];
const photoOf=(e,r)=>r.photo||fakePhoto(e,r.id);
window.UI={photoOf,esc,$,$$,toast,openDrawer,closeDrawer,dialog,closeDialog,avatar,initials,fakePhoto,miniMap,daySummary,CODE_LABEL,fmtDate,WD};
})();
