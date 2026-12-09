/* Dữ liệu giả cho bản mẫu — seed cố định, lưu localStorage để web quản trị và app thấy chung */
(function(){
const KEY='cc-proto-v1';
function rng(seed){let s=0;for(const c of String(seed))s=(s*31+c.charCodeAt(0))>>>0;s=s||1;return()=>{s^=s<<13;s>>>=0;s^=s>>17;s^=s<<5;s>>>=0;return s/4294967296}}
const pad=n=>String(n).padStart(2,'0');
const ymd=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const toMin=t=>{const[h,m]=t.split(':').map(Number);return h*60+m};
const fromMin=m=>{m=((m%1440)+1440)%1440;return pad(Math.floor(m/60))+':'+pad(m%60)};
const HO=['Nguyễn','Trần','Lê','Phạm','Hoàng','Huỳnh','Phan','Vũ','Võ','Đặng','Bùi','Đỗ','Hồ','Ngô','Dương','Lý'];
const DEM_NAM=['Văn','Minh','Quốc','Đức','Hữu','Thanh','Gia','Công'];
const DEM_NU=['Thị','Ngọc','Thu','Mỹ','Thanh','Kim','Phương','Bảo'];
const TEN_NAM=['Hùng','Dũng','Tuấn','Khoa','Phúc','Long','Nam','Huy','Thắng','Sơn','Tài','Vinh','Khánh','Bình','Trung','Đạt','Quân','Hiếu'];
const TEN_NU=['Lan','Hương','Trang','Linh','Ngân','Thảo','Vy','Hằng','Mai','Yến','Hà','Nhung','Thủy','Trâm','Như','Hạnh','Uyên','Giang'];
const COLORS=['#0f766e','#2563eb','#7c3aed','#db2777','#ea580c','#0891b2','#65a30d','#b45309','#4f46e5','#be123c'];
const PREFIX=['090','091','093','094','097','098','086','088','070','079','077','035','038'];

const TENANTS=[
 {id:'t1',code:'ANPHAT',name:'Công ty TNHH Thương mại An Phát',short:'An Phát',plan:'Doanh nghiệp',status:'active',createdAt:'2026-11-02',contact:'Phòng HCNS',phone:'0283 822 4417',n:46,
  branches:[{id:'b1',name:'Văn phòng Quận 3',address:'214 Nam Kỳ Khởi Nghĩa, P. Võ Thị Sáu, Q.3, TP.HCM',lat:10.78421,lng:106.68988,radius:100,wifi:[{ssid:'ANPHAT-Office',bssid:'a4:2b:b0:1c:3e:10'},{ssid:'ANPHAT-Guest',bssid:'a4:2b:b0:1c:3e:11'}]},
            {id:'b2',name:'Kho Thủ Đức',address:'Lô C12 KCN Bình Chiểu, TP. Thủ Đức',lat:10.88355,lng:106.72744,radius:200,wifi:[{ssid:'ANPHAT-Kho',bssid:'c0:25:e9:88:41:02'}]}],
  depts:[{id:'d1',name:'Ban Giám đốc',parent:null},{id:'d2',name:'Hành chính – Nhân sự',parent:'d1'},{id:'d3',name:'Kế toán',parent:'d1'},{id:'d4',name:'Kinh doanh',parent:'d1'},{id:'d5',name:'Kinh doanh miền Nam',parent:'d4'},{id:'d6',name:'Chăm sóc khách hàng',parent:'d4'},{id:'d7',name:'Kho vận',parent:'d1'}],
  shifts:[{id:'s1',code:'HC',name:'Hành chính',start:'08:00',end:'17:00',breakMin:60,grace:5,overnight:false,color:'#0f766e'},
          {id:'s2',code:'T7',name:'Sáng thứ 7',start:'08:00',end:'12:00',breakMin:0,grace:5,overnight:false,color:'#2563eb'},
          {id:'s3',code:'SA',name:'Ca sáng kho',start:'06:00',end:'14:00',breakMin:30,grace:10,overnight:false,color:'#d97706'},
          {id:'s4',code:'CH',name:'Ca chiều kho',start:'14:00',end:'22:00',breakMin:30,grace:10,overnight:false,color:'#7c3aed'},
          {id:'s5',code:'DEM',name:'Ca đêm kho',start:'22:00',end:'06:00',breakMin:30,grace:10,overnight:true,color:'#334155'}],
  titles:{d1:['Giám đốc','Phó Giám đốc'],d2:['Trưởng phòng HCNS','Chuyên viên nhân sự','Lễ tân'],d3:['Kế toán trưởng','Kế toán viên','Thủ quỹ'],d4:['Trưởng phòng Kinh doanh'],d5:['Nhân viên kinh doanh','Trưởng nhóm KD'],d6:['Nhân viên CSKH'],d7:['Quản lý kho','Thủ kho','Nhân viên kho','Tài xế giao hàng']}},
 {id:'t2',code:'MOCLAN',name:'Chuỗi cà phê Mộc Lan',short:'Mộc Lan',plan:'Tiêu chuẩn',status:'active',createdAt:'2026-11-18',contact:'Chị Quản lý chuỗi',phone:'0906 512 388',n:24,
  branches:[{id:'b1',name:'Mộc Lan Phú Nhuận',address:'88 Phan Xích Long, Phú Nhuận',lat:10.79926,lng:106.68655,radius:60,wifi:[{ssid:'MocLan_PXL',bssid:'18:e8:29:5d:aa:01'}]},
            {id:'b2',name:'Mộc Lan Bình Thạnh',address:'12 D2, P.25, Bình Thạnh',lat:10.80586,lng:106.71493,radius:60,wifi:[{ssid:'MocLan_D2',bssid:'18:e8:29:5d:bb:02'}]},
            {id:'b3',name:'Mộc Lan Quận 7',address:'45 Nguyễn Thị Thập, Q.7',lat:10.73862,lng:106.70432,radius:60,wifi:[{ssid:'MocLan_Q7',bssid:'18:e8:29:5d:cc:03'}]}],
  depts:[{id:'d1',name:'Quản lý chuỗi',parent:null},{id:'d2',name:'Pha chế',parent:'d1'},{id:'d3',name:'Phục vụ',parent:'d1'},{id:'d4',name:'Thu ngân',parent:'d1'}],
  shifts:[{id:'s1',code:'S',name:'Ca sáng',start:'06:30',end:'14:30',breakMin:30,grace:5,overnight:false,color:'#d97706'},
          {id:'s2',code:'C',name:'Ca chiều',start:'14:30',end:'22:30',breakMin:30,grace:5,overnight:false,color:'#7c3aed'},
          {id:'s3',code:'HC',name:'Hành chính',start:'09:00',end:'18:00',breakMin:60,grace:10,overnight:false,color:'#0f766e'}],
  titles:{d1:['Quản lý chuỗi','Quản lý cửa hàng'],d2:['Barista','Barista trưởng'],d3:['Phục vụ'],d4:['Thu ngân']}},
 {id:'t3',code:'HOABINH',name:'Xưởng in bao bì Hoà Bình',short:'Hoà Bình',plan:'Dùng thử',status:'trial',createdAt:'2026-12-05',contact:'Anh Chủ xưởng',phone:'0974 230 615',n:15,
  branches:[{id:'b1',name:'Xưởng Bình Tân',address:'Lô 7 đường số 3, KCN Tân Tạo, Bình Tân',lat:10.75235,lng:106.59312,radius:150,wifi:[{ssid:'HoaBinh-Xuong',bssid:'50:c7:bf:02:19:7a'}]}],
  depts:[{id:'d1',name:'Văn phòng xưởng',parent:null},{id:'d2',name:'Tổ in',parent:'d1'},{id:'d3',name:'Tổ thành phẩm',parent:'d1'}],
  shifts:[{id:'s1',code:'X1',name:'Ca 1',start:'07:00',end:'15:00',breakMin:30,grace:5,overnight:false,color:'#0f766e'},
          {id:'s2',code:'X2',name:'Ca 2',start:'15:00',end:'23:00',breakMin:30,grace:5,overnight:false,color:'#7c3aed'}],
  titles:{d1:['Chủ xưởng','Kế toán'],d2:['Thợ in','Tổ trưởng in'],d3:['Công nhân thành phẩm']}},
 {id:'t4',code:'SAOVIET',name:'Phòng khám Nha khoa Sao Việt',short:'Sao Việt',plan:'Tiêu chuẩn',status:'locked',createdAt:'2026-10-21',contact:'Lễ tân',phone:'0287 300 9912',n:0,branches:[],depts:[],shifts:[],titles:{}}
];

function makeEmployees(t){
  const r=rng('emp-'+t.id);const used=new Set();const out=[];
  const deptIds=t.depts.map(d=>d.id);
  for(let i=0;i<t.n;i++){
    const nu=r()<0.48;let name;
    do{name=HO[Math.floor(r()*HO.length)]+' '+(nu?DEM_NU:DEM_NAM)[Math.floor(r()*8)]+' '+(nu?TEN_NU:TEN_NAM)[Math.floor(r()*18)]}while(used.has(name));
    used.add(name);
    let dept= i===0?deptIds[0]: deptIds[1+Math.floor(r()*(deptIds.length-1))];
    if(t.id==='t1'&&i>2&&r()<0.35)dept='d7';
    const titles=t.titles[dept]||['Nhân viên'];
    const title=i===0?titles[0]:titles[Math.min(titles.length-1,Math.floor(r()*titles.length*1.3))]||titles[titles.length-1];
    let branch='b1';
    if(t.id==='t1')branch=dept==='d7'?'b2':'b1';
    else if(t.id==='t2')branch=i===0?'b1':['b1','b2','b3'][i%3];
    const y=1975+Math.floor(r()*28),jy=2015+Math.floor(r()*11);
    out.push({id:t.id+'-e'+(i+1),code:t.code.slice(0,2)+String(i+1).padStart(4,'0'),name,gender:nu?'Nữ':'Nam',
      phone:PREFIX[Math.floor(r()*PREFIX.length)]+String(Math.floor(r()*1e7)).padStart(7,'0'),
      email:'',dob:y+'-'+pad(1+Math.floor(r()*12))+'-'+pad(1+Math.floor(r()*28)),
      dept,branch,title,joined:jy+'-'+pad(1+Math.floor(r()*12))+'-'+pad(1+Math.floor(r()*28)),
      status:(i>5&&r()<0.05)?'off':'active',color:COLORS[Math.floor(r()*COLORS.length)],
      role:i===0?'admin':(/Trưởng|Quản lý|Tổ trưởng|trưởng/.test(title)?'manager':'staff'),
      appActive:r()<0.9,rot:Math.floor(r()*3)});
  }
  // email không dấu
  out.forEach(e=>{const s=e.name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d').replace(/Đ/g,'D').toLowerCase().split(' ');e.email=s[s.length-1]+'.'+s[0]+e.code.slice(-3)+'@'+t.code.toLowerCase()+'.vn'});
  // trưởng phòng
  t.depts.forEach(d=>{const m=out.find(e=>e.dept===d.id&&e.role!=='staff');d.head=m?m.id:null});
  return out;
}

// Ca mặc định theo luật (đỡ phải lưu từng ngày); xếp tay sẽ ghi đè trong sched
function defaultShift(t,e,date){
  const d=new Date(date+'T00:00:00');const wd=d.getDay();
  const week=Math.floor((d-new Date('2026-01-05'))/(7*864e5));
  if(t.id==='t1'){
    if(e.branch==='b2'){if(wd===0)return null;return ['s3','s4','s5'][(week+e.rot)%3]}
    if(wd===0)return null;if(wd===6)return 's2';return 's1';
  }
  if(t.id==='t2'){
    if(e.dept==='d1')return wd===0?null:'s3';
    const off=(e.rot+Number(e.id.split('-e')[1]))%7;if(wd===off)return null;
    return (week+e.rot)%2?'s1':'s2';
  }
  if(t.id==='t3'){if(wd===0)return null;return (week+e.rot)%2?'s1':'s2'}
  return null;
}

function distanceM(a,b,c,d){const R=6371000,toR=x=>x*Math.PI/180;const dl=toR(c-a),dn=toR(d-b);const h=Math.sin(dl/2)**2+Math.cos(toR(a))*Math.cos(toR(c))*Math.sin(dn/2)**2;return Math.round(2*R*Math.asin(Math.sqrt(h)))}

function makeRecords(t,emps,today){
  const recs=[];const r=rng('rec-'+t.id+'-'+today);
  const now=new Date();const nowMin=now.getHours()*60+now.getMinutes();
  const d0=new Date(today+'T00:00:00');const start=new Date(d0.getFullYear(),d0.getMonth(),1);start.setDate(start.getDate()-7);
  let id=1;
  for(const e of emps){
    if(e.status!=='active')continue;
    for(let d=new Date(start);d<=d0;d.setDate(d.getDate()+1)){
      const date=ymd(d);const sid=defaultShift(t,e,date);if(!sid)continue;
      const s=t.shifts.find(x=>x.id===sid);const st=toMin(s.start),en=toMin(s.end);
      const isToday=date===today;
      const x=r();
      if(x<0.03)continue; // vắng không chấm
      const br=t.branches.find(b=>b.id===e.branch);
      let late=x<0.16?Math.floor(6+r()*35):0;
      let inMin=late?st+late:st-Math.floor(2+r()*22);
      if(isToday&&inMin>nowMin)continue;
      const out1=r()<0.12;
      const offsite=r()<0.04;
      const dist=offsite?Math.floor(350+r()*2400):Math.floor(r()*br.radius*0.7);
      const wifiOk=!offsite&&r()<0.85;
      const status=offsite?(isToday||r()<0.4?'pending':(r()<0.8?'approved':'rejected')):'ok';
      recs.push({id:t.id+'-r'+(id++),emp:e.id,date,type:'in',time:fromMin(inMin),shift:sid,branch:br.id,dist,wifi:wifiOk?br.wifi[0].ssid:(offsite?'VNPT_Home_5G':null),status,offline:r()<0.03,note:offsite?['Đi gặp khách hàng ở Q.1','Kẹt xe, chấm trước cổng','Giao hàng cho khách','Họp ở chi nhánh khác'][Math.floor(r()*4)]:''});
      let outMin=en+(s.overnight?1440:0);
      const early=r()<0.07?Math.floor(8+r()*40):0;
      outMin=early?outMin-early:outMin+Math.floor(r()*35);
      const outEnd=s.overnight?outMin:outMin;
      if(isToday&&(s.overnight||outEnd>nowMin))continue;
      if(out1)continue; // quên chấm ra
      recs.push({id:t.id+'-r'+(id++),emp:e.id,date,type:'out',time:fromMin(outMin),shift:sid,branch:br.id,dist:Math.floor(r()*br.radius*0.7),wifi:br.wifi[0].ssid,status:'ok',offline:false,note:''});
    }
  }
  return recs;
}

function seed(){
  const today=ymd(new Date());
  const state={version:1,seededFor:today,tenants:[],data:{},session:{}};
  for(const t of TENANTS){
    const{branches,depts,shifts,titles,n,...info}=t;
    const emps=makeEmployees(t);
    info.employees=emps.length;
    state.tenants.push(info);
    state.data[t.id]={branches:JSON.parse(JSON.stringify(branches)),depts:JSON.parse(JSON.stringify(depts)),shifts:JSON.parse(JSON.stringify(shifts)),employees:emps,sched:{},records:t.status==='locked'?[]:makeRecords(t,emps,today),
      audit:[{at:t.createdAt+' 09:12',who:'Hệ thống',what:'Tạo công ty '+t.name},{at:t.createdAt+' 10:40',who:emps[0]?emps[0].name:'—',what:'Nhập '+emps.length+' nhân viên từ Excel'}]};
  }
  return state;
}

const Store={
  load(){try{const s=JSON.parse(localStorage.getItem(KEY));if(s&&s.version===1)return s}catch(e){}const s=seed();localStorage.setItem(KEY,JSON.stringify(s));return s},
  save(s){localStorage.setItem(KEY,JSON.stringify(s))},
  reset(){localStorage.removeItem(KEY);return this.load()},
};
window.CC={Store,rng,ymd,pad,toMin,fromMin,distanceM,defaultShift:(tid,e,date)=>defaultShift({id:tid},e,date),
  shiftOf(state,tid,e,date){const k=e.id+'|'+date;const d=state.data[tid].sched;if(k in d)return d[k];return defaultShift({id:tid},e,date)},
  COLORS};
})();
