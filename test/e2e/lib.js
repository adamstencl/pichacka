// Společná knihovna klientských testů Píchačky (Playwright): stránky ze souborů repa přes page.route (žádný server),
// API = skutečný functions/pichacky.js nad fake-firestore (functions/test/fake-firestore.js), testovací pepř.
// Spuštění: node test/e2e/<test>.js (Playwright a Chromium nainstalované globálně: NODE_PATH=$(npm root -g)).
const {chromium,devices}=require('playwright');const fs=require('fs');const path=require('path');
const REPO=path.resolve(__dirname,'../..'), ORIGIN='https://pichacka.app', OUT=__dirname+'/shots';
fs.mkdirSync(OUT,{recursive:true});
const {createHandler,createPripominky}=require(REPO+'/functions/pichacky.js');
const {FakeFirestore,DOC_ID}=require(REPO+'/functions/test/fake-firestore.js');
const {pid,TEST_PEPR}=require(REPO+'/functions/test/pid.js');const nc=require('crypto');
// adresa funkce z config.js (projekt se doplní při nasazení); testy chytají jakýkoli projekt
const API='https://*.cloudfunctions.net/**';
// data ve formátu se pseudonymy a šifrovanými jmény (klíč týmu KLIC jako v prohlížeči)
const KLIC=Buffer.alloc(32,7).toString('base64url');
// stejný formát jako sifra.js: iv + AES-GCM, přidaná data 'pichacky:'+druh+':'+id (id = tid týmu nebo pseudonym člena)
const sif=(t,druh,id)=>{const iv=nc.randomBytes(12),c=nc.createCipheriv('aes-256-gcm',Buffer.from(KLIC,'base64url'),iv);c.setAAD(Buffer.from('pichacky:'+druh+':'+id));
  return Buffer.concat([iv,c.update(t,'utf8'),c.final(),c.getAuthTag()]).toString('base64url')};
const KONTROLA=nc.createHmac('sha256',Buffer.from(KLIC,'base64url')).update('kontrola').digest('base64url');
const MIME={html:'text/html',js:'text/javascript',woff2:'font/woff2',png:'image/png',webmanifest:'application/manifest+json',css:'text/css',svg:'image/svg+xml',ico:'image/x-icon',txt:'text/plain'};
const MIN=60e3,H=60*MIN,D=24*H;
const sod=t=>{const d=new Date(t);d.setHours(0,0,0,0);return +d};

function server(){const db=new FakeFirestore();let t=Date.now();
  const h=createHandler(db,{now:()=>t,docId:DOC_ID,pepr:TEST_PEPR,novyVapid:()=>({publicKey:'v',privateKey:'s'})});
  const volej=async b=>{const o={};await h({method:'POST',body:b,headers:{'content-type':'application/json'}},{status(c){o.st=c;return this},json(j){o.j=j;return this}});return o};
  return{db,volej,nastav:x=>{t=x},ted:()=>t,real:()=>{t=Date.now()}}}
// profil přes API (zaloz), záznamy přímo do DB
async function profil(srv,cislo,pin='123456'){const r=await srv.volej({a:'zaloz',cislo,pin});if(r.st!==200)throw Error('zaloz '+cislo+' '+r.st+JSON.stringify(r.j));return r.j.klic}
function zaznam(srv,cislo,id,start,end,est=false){srv.db.poloz(`pichacky/${pid(srv.db,cislo)}/zaznamy/${id}`,{start,end,est,del:false,u:end||start,s:end||start,up:null,zalozeno:start})}
function historie(srv,cislo,{dny=20,run=false,lost=null,split=[]}={}){const n=Date.now(),t=sod(n);
  for(let i=1;i<=dny;i++){const d=t-i*D,w=new Date(d).getDay();if(w===0||w===6)continue;
    if(i===lost){zaznam(srv,cislo,'l'+i,d+7*H,null);continue}
    if(split.includes(i)){zaznam(srv,cislo,'a'+i,d+7*H,d+9*H);zaznam(srv,cislo,'b'+i,d+9*H+30*MIN,d+11*H+45*MIN);zaznam(srv,cislo,'c'+i,d+12*H+15*MIN,d+15*H+40*MIN);continue}
    zaznam(srv,cislo,'h'+i,d+(6.5+(i%3)*.25)*H,d+(14.75+(i%4)*.3)*H,i===4)}
  if(run)zaznam(srv,cislo,'run',n-2*H-17*MIN,null)}
// tid musí odpovídat ID_RE v sifra.js (4–40 znaků a-z0-9_)
function tym(srv,tid,{nazev,kod,clenove,spravci}){const P=c=>pid(srv.db,c);
  const cl=Object.fromEntries(Object.entries(clenove).map(([c,m])=>[P(c),{...m,jmeno:sif(m.jmeno,'jmeno',P(c)),tel:sif(c,'tel',P(c))}]));
  srv.db.poloz(`pichacky/_tymy/seznam/${tid}`,{v:2,nazev:sif(nazev,'nazev',tid),kod,kontrola:KONTROLA,spravci:spravci.map(P),clenove:cl});srv.db.poloz(`pichacky/_kody/seznam/${kod}`,{tid});
  for(const c of Object.keys(clenove))if(srv.db.dej('pichacky/'+P(c)))srv.db.uprav('pichacky/'+P(c),{tym:tid})}
const mesic1=()=>{const d=new Date();d.setDate(1);d.setHours(0,0,0,0);d.setMonth(d.getMonth()-2);return +d};

// zařízení
const DEV={
  'se1-320x568':{viewport:{width:320,height:568},isMobile:true,hasTouch:true},
  'se2-375x667':{viewport:{width:375,height:667},isMobile:true,hasTouch:true},
  'iphone15':{...devices['iPhone 15'],defaultBrowserType:undefined},
  'pixel7':{...devices['Pixel 7'],defaultBrowserType:undefined},
  'android-360x640':{viewport:{width:360,height:640},isMobile:true,hasTouch:true},
  'landscape-844x390':{viewport:{width:844,height:390},isMobile:true,hasTouch:true},
  'tablet-768x1024':{viewport:{width:768,height:1024},isMobile:true,hasTouch:true},
  'desktop-1280x800':{viewport:{width:1280,height:800}},
};
for(const k in DEV)delete DEV[k].defaultBrowserType;
// výřez/notch: env(safe-area-inset-*) přepsané na pevné hodnoty při obsluze HTML (Chromium env() neemuluje)
const NOTCH={portrait:{top:59,bottom:34,left:0,right:0},landscape:{top:0,bottom:21,left:59,right:59}};

async function ctx(browser,dev,srv,{dark=false,dsf=+process.env.DSF||1,notch=null,offline=false}={}){
  const d={...DEV[dev]};const c=await browser.newContext({...d,deviceScaleFactor:dsf,serviceWorkers:'block',colorScheme:dark?'dark':'light',locale:'cs-CZ',timezoneId:'Europe/Prague',acceptDownloads:true});
  c.offline=offline;c.errs=[];c.fontReq=[];
  await c.route(ORIGIN+'/**',r=>{let p=new URL(r.request().url()).pathname;if(p.endsWith('/'))p+='index.html';const f=REPO+p;
    if(p.includes('/fonts/'))c.fontReq.push(p);
    if(!fs.existsSync(f))return r.fulfill({status:404,body:''});
    let body=fs.readFileSync(f);
    if(notch&&f.endsWith('.html'))body=body.toString().replace(/env\(safe-area-inset-(top|bottom|left|right)[^)]*\)/g,(_,s)=>notch[s]+'px');
    r.fulfill({status:200,contentType:MIME[path.extname(f).slice(1)]||'application/octet-stream',body})});
  await c.route(API,async r=>{
    if(c.offline)return r.abort('internetdisconnected');
    const b=JSON.parse(r.request().postData()||'{}');
    if(c.hook){const x=await c.hook(b);if(x)return r.fulfill({status:x.st,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify(x.j)})}
    srv.real();const x=await srv.volej(b);
    r.fulfill({status:x.st,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify(x.j)})});
  c.on('page',pg=>{pg.on('console',m=>{if(m.type()==='error'&&!/status of 4\d\d|Failed to load resource|navigator.vibrate/.test(m.text()))c.errs.push('console: '+m.text())});pg.on('pageerror',e=>c.errs.push('pageerror: '+e.message))});
  return c;
}
async function open(c,url,ls={},hash=''){const p=await c.newPage();
  await p.addInitScript(o=>{if(!sessionStorage.getItem('init')){sessionStorage.setItem('init','1');localStorage.clear();for(const[k,v]of Object.entries(o))localStorage.setItem(k,v)}},ls);
  await p.goto(ORIGIN+url+hash);await p.waitForTimeout(900);return p}

// zoom textu systému: každému prvku zdvojnásobí spočítanou velikost písma (jako Android „Velikost písma“ / iOS Dynamic Type v Safari)
async function textZoom(p,f=2){await p.evaluate(f=>{const all=[document.documentElement,...document.querySelectorAll('body, body *')];
  const fs=all.map(e=>parseFloat(getComputedStyle(e).fontSize));all.forEach((e,i)=>e.style.setProperty('font-size',fs[i]*f+'px','important'));
  const s=document.createElement('style');s.textContent='*::before,*::after{font-size:'+f+'em}';document.head.appendChild(s)},f);await p.waitForTimeout(150)}

// === automatické kontroly rozložení ===
async function audit(p,opt={}){return p.evaluate(opt=>{
  const out={hscroll:null,clip:[],overlap:[],small:[],contrast:[],offscreen:[],notch:[]};
  const de=document.documentElement;
  if(de.scrollWidth>innerWidth+0.5)out.hscroll=de.scrollWidth+'>'+innerWidth;
  const vis=e=>{if(!e.getClientRects().length)return false;const cs=getComputedStyle(e);if(cs.visibility==='hidden'||+cs.opacity===0)return false;
    if(e.closest('[hidden]')||e.closest('dialog:not([open])'))return false;for(let x=e;x;x=x.parentElement){const r=x.getBoundingClientRect();if(r.width<=1&&r.height<=1&&getComputedStyle(x).overflow!=='visible')return false}return true};
  const name=e=>{let s=e.tagName.toLowerCase();if(e.id)s+='#'+e.id;else if(e.className&&typeof e.className==='string')s+='.'+e.className.trim().split(/\s+/).join('.');
    const par=e.parentElement&&(e.parentElement.closest('[id]'));if(!e.id&&par)s=par.tagName.toLowerCase()+'#'+par.id+' '+s;return s};
  const txt=e=>(e.innerText||e.textContent||'').trim().replace(/\s+/g,' ').slice(0,40);
  const openDlg=[...document.querySelectorAll('dialog[open]')];const scope=openDlg.length&&openDlg.some(d=>d.matches(':modal'))?openDlg.filter(d=>d.matches(':modal')).pop():document.body;
  const els=[...scope.querySelectorAll('*')].filter(vis);
  // 1) oříznutý text: obsah širší než box a overflow ho schová (nebo text-overflow), nebo obsah přeteče rodiče s overflow:hidden
  for(const e of els){const cs=getComputedStyle(e);if(['svg','path','circle','rect','g','canvas','img','input','select','textarea'].includes(e.tagName.toLowerCase()))continue;
    const hasText=[...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim());
    const ox=cs.overflowX,oy=cs.overflowY;
    if(hasText&&(e.scrollWidth>e.clientWidth+1)&&(ox!=='visible'||cs.textOverflow==='ellipsis'))out.clip.push(name(e)+' "'+txt(e)+'" sw'+e.scrollWidth+'>cw'+e.clientWidth+' ('+ox+')');
    if(hasText&&(e.scrollHeight>e.clientHeight+2)&&oy==='hidden'&&e.clientHeight>0)out.clip.push(name(e)+' "'+txt(e)+'" sh'+e.scrollHeight+'>ch'+e.clientHeight+' (svisle)');
    if(hasText&&ox==='visible'&&e.scrollWidth>e.clientWidth+1&&cs.display!=='inline'&&e.clientWidth>0){ // text vyčuhuje z boxu (není oříznutý, ale přetéká)
      const r=document.createRange();r.selectNodeContents(e);const rr=r.getBoundingClientRect(),b=e.getBoundingClientRect();
      if(rr.right>b.right+2)out.clip.push(name(e)+' "'+txt(e)+'" text přetéká box o '+Math.round(rr.right-b.right)+'px')}
  }
  // 2) přesah mimo viewport (ne fixed)
  for(const e of els){const r=e.getBoundingClientRect();if(!r.width)continue;const cs=getComputedStyle(e);if(cs.position==='fixed')continue;
    if(e.closest('.tab'))continue;
    if(r.right>innerWidth+0.5||r.left<-0.5)out.offscreen.push(name(e)+' '+Math.round(r.left)+'..'+Math.round(r.right))}
  // 3) překryv sourozenců (karty, řádky, tlačítka)
  const blk=e=>{const cs=getComputedStyle(e);return cs.display!=='inline'&&cs.position!=='absolute'&&cs.position!=='fixed'&&!['svg','path','g','circle','rect','br','style','script'].includes(e.tagName.toLowerCase())};
  for(const par of [scope,...els]){const kids=[...par.children].filter(e=>vis(e)&&blk(e));
    for(let i=0;i<kids.length;i++)for(let j=i+1;j<kids.length;j++){const a=kids[i].getBoundingClientRect(),b=kids[j].getBoundingClientRect();
      const w=Math.min(a.right,b.right)-Math.max(a.left,b.left),h=Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top);
      if(w>1.5&&h>1.5)out.overlap.push(name(kids[i])+' ⟂ '+name(kids[j])+' '+Math.round(w)+'x'+Math.round(h))}}
  // 4) dotykové plochy
  for(const e of scope.querySelectorAll('button,a[href],input:not([type=hidden]),select,textarea,summary,[role=button]')){if(!vis(e))continue;
    const r=e.getBoundingClientRect();let w=r.width,h=r.height;const lab=e.closest('label');if(lab&&e.tagName==='INPUT'){const lr=lab.getBoundingClientRect();h=Math.max(h,lr.height);w=Math.max(w,lr.width)}
    const inl=e.tagName==='A'&&e.closest('p,li,small')&&getComputedStyle(e).display==='inline';
    if(w<44-0.5||h<44-0.5)out.small.push((inl?'[inline odkaz v textu] ':'')+name(e)+' "'+txt(e)+'" '+Math.round(w)+'x'+Math.round(h))}
  // 5) kontrast textu (z computed style, pozadí skládané přes předky; přeskočí prvky s background-image)
  const par=s=>{const m=s.match(/rgba?\(([^)]+)\)/);if(!m)return null;const v=m[1].split(/[ ,\/]+/).filter(Boolean).map(Number);return[v[0],v[1],v[2],v.length>3?v[3]:1]};
  const lum=([r,g,b])=>{const f=c=>{c/=255;return c<=.03928?c/12.92:Math.pow((c+.055)/1.055,2.4)};return .2126*f(r)+.7152*f(g)+.0722*f(b)};
  const mix=(top,bot)=>{const a=top[3];return[top[0]*a+bot[0]*(1-a),top[1]*a+bot[1]*(1-a),top[2]*a+bot[2]*(1-a),1]};
  const bgOf=e=>{const st=[];let x=e;while(x){const cs=getComputedStyle(x);if(cs.backgroundImage&&cs.backgroundImage!=='none'&&!/^url\(.data:image\/svg/.test(cs.backgroundImage))return null;
      const c=par(cs.backgroundColor);if(c&&c[3]>0){st.push(c);if(c[3]>=1)break}
      // box-shadow přes celou šířku jako pozadí (horní pás při měření) – spolehlivě nejde, necháme
      x=x.parentElement||(x.getRootNode&&x.getRootNode().host)}
    let col=[255,255,255,1];if(!st.length||st[st.length-1][3]<1){const r=par(getComputedStyle(document.documentElement).backgroundColor)||[255,255,255,1];col=r[3]?r:[255,255,255,1];
      if(matchMedia('(prefers-color-scheme:dark)').matches&&!(r[3]))col=[18,18,18,1]}
    for(let i=st.length-1;i>=0;i--)col=mix(st[i],col);return col};
  const seen=new Set();
  for(const e of els){const hasText=[...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim());if(!hasText)continue;
    const cs=getComputedStyle(e);const fg=par(cs.color);if(!fg)continue;const bg=bgOf(e);if(!bg)continue;
    let f=fg;if(fg[3]<1)f=mix(fg,bg);const op=[...(function*(){let x=e;while(x){yield +getComputedStyle(x).opacity;x=x.parentElement}})()].reduce((a,b)=>a*b,1);
    if(op<1)f=mix([f[0],f[1],f[2],op],bg);
    const L1=lum(f),L2=lum(bg),cr=(Math.max(L1,L2)+.05)/(Math.min(L1,L2)+.05);
    const fsz=parseFloat(cs.fontSize),bold=+cs.fontWeight>=700,big=fsz>=24||(bold&&fsz>=18.66);const need=big?3:4.5;
    const dis=e.closest('button:disabled,[aria-disabled=true]');
    if(cr<need&&!dis){const k=name(e)+cr.toFixed(2);if(seen.has(k))continue;seen.add(k);out.contrast.push(name(e)+' "'+txt(e)+'" '+cr.toFixed(2)+':1 (potřeba '+need+', '+fsz+'px '+cs.fontWeight+') fg '+cs.color+' bg rgb('+bg.slice(0,3).map(Math.round)+')')}}
  // 6) výřez: text pod notch/home indikátorem (jen když jsou hodnoty zadané)
  if(opt.notch){const n=opt.notch;for(const e of els){const hasText=[...e.childNodes].some(x=>x.nodeType===3&&x.textContent.trim())||['BUTTON','INPUT'].includes(e.tagName);if(!hasText)continue;
    // jen viditelná část: předek s overflow (scrollující seznam v dialogu) zbytek ořízne, ten pod výřezem není
    const r0=e.getBoundingClientRect(),cs=getComputedStyle(e);let r={top:r0.top,bottom:r0.bottom,left:r0.left,right:r0.right};
    for(let x=e.parentElement;x&&x!==document.body;x=x.parentElement){const xs=getComputedStyle(x),a=x.getBoundingClientRect();
      if(xs.overflowY!=='visible'){r.top=Math.max(r.top,a.top);r.bottom=Math.min(r.bottom,a.bottom)}
      if(xs.overflowX!=='visible'){r.left=Math.max(r.left,a.left);r.right=Math.min(r.right,a.right)}}
    r.width=r.right-r.left;r.height=r.bottom-r.top;if(!r0.width||!r0.height||r.width<=0||r.height<=0)continue;
    // jen to, co je na obrazovce teď
    if(r.bottom<0||r.top>innerHeight)continue;
    if((n.top&&r.top<n.top&&r.bottom>0&&scrollY===0)||(n.bottom&&r.bottom>innerHeight-n.bottom+1&&r.top<innerHeight&&(cs.position==='fixed'||(e.closest('dialog[open]')&&!(e.closest('dialog[open]').scrollHeight>e.closest('dialog[open]').clientHeight+1))))||(n.left&&r.left<n.left)||(n.right&&r.right>innerWidth-n.right))
      out.notch.push(name(e)+' "'+txt(e)+'" '+[r.left,r.top,r.right,r.bottom].map(Math.round).join(','))}}
  return out},opt)}

// otevřený dialog: vejde se, dá se zavřít (zavírací tlačítko dosažitelné po scrollu dialogu)
async function dialogFit(p,sel,closeSel,nb=0){return p.evaluate(([sel,closeSel,nb])=>{const d=document.querySelector(sel);if(!d||!d.open)return{open:false};
  const r=d.getBoundingClientRect();const fits=r.top>=-0.5&&r.left>=-0.5&&r.right<=innerWidth+0.5&&r.bottom<=innerHeight+0.5;
  const cs=getComputedStyle(d);const scroll=d.scrollHeight>d.clientHeight+1;const scrollable=scroll&&/(auto|scroll)/.test(cs.overflowY);
  let close=null,close0=null;if(closeSel){const b=d.querySelector(closeSel)||document.querySelector(closeSel);if(b){const br0=b.getBoundingClientRect();close0=br0.bottom<=innerHeight&&br0.top>=0;d.scrollTop=d.scrollHeight;const br=b.getBoundingClientRect();close={videtHned:close0,vis:br.top>=0&&br.bottom<=innerHeight-nb+1&&br.width>0,h:Math.round(br.height),w:Math.round(br.width)}}}
  return{open:true,fits,rect:[r.left,r.top,r.right,r.bottom].map(Math.round),scroll,scrollable,close}},[sel,closeSel,nb])}

// jednoduchý kontext 390×844: api(b) → {st,j} (bez api = prázdné odpovědi)
async function ctxApi(browser,{w=390,h=844,dark=false,api}={}){
  const c=await browser.newContext({viewport:{width:w,height:h},deviceScaleFactor:1,serviceWorkers:'block',colorScheme:dark?'dark':'light',locale:'cs-CZ',timezoneId:'Europe/Prague',hasTouch:false,acceptDownloads:true});
  await c.route(ORIGIN+'/**',r=>{let p=new URL(r.request().url()).pathname;if(p.endsWith('/'))p+='index.html';const f=REPO+p;
    if(!fs.existsSync(f))return r.fulfill({status:404,body:''});
    r.fulfill({status:200,contentType:MIME[path.extname(f).slice(1)]||'application/octet-stream',body:fs.readFileSync(f)})});
  await c.route(API,async r=>{
    const b=JSON.parse(r.request().postData()||'{}');let st=200,j={};
    if(api){const x=await api(b);if(x){st=x.st||200;j=x.j||{}}}
    else if(b.a==='sync')j={radky:[],odmitnuto:[],od:1,dalsi:false,vice:false};
    else if(b.a==='tym')j={tym:null};
    r.fulfill({status:st,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify(j)})});
  c.errs=[];
  c.on('page',pg=>{pg.on('console',m=>{if(m.type()==='error')c.errs.push('console: '+m.text())});pg.on('pageerror',e=>c.errs.push('pageerror: '+e.message))});
  return c;
}
// vodorovné přetečení a malé dotykové cíle (z dřívějších testů rozložení)
async function overflow(p){return p.evaluate(()=>({sw:document.documentElement.scrollWidth,iw:innerWidth,wide:[...document.querySelectorAll('body *')].filter(e=>{const r=e.getBoundingClientRect();return r.width&&(r.right>innerWidth+0.5||r.left<-0.5)&&getComputedStyle(e).position!=='fixed'}).slice(0,8).map(e=>(e.id||e.className||e.tagName)+':'+Math.round(e.getBoundingClientRect().left)+'..'+Math.round(e.getBoundingClientRect().right))}))}
async function targets(p,root='body'){return p.evaluate(root=>{const out=[];
  for(const e of document.querySelector(root).querySelectorAll('button,a[href],input,select,textarea,summary,[role=button],[tabindex]:not([tabindex="-1"])')){
    const r=e.getBoundingClientRect(),cs=getComputedStyle(e);if(!r.width||!r.height||cs.visibility==='hidden')continue;
    if(e.closest('dialog:not([open])')||e.closest('[hidden]'))continue;
    if(e.type==='hidden'||cs.display==='none')continue;
    let w=r.width,h=r.height;const lab=e.closest('label');if(lab&&e.tagName==='INPUT'){const lr=lab.getBoundingClientRect();h=Math.max(h,lr.height)}
    if(w<44||h<44)out.push(`${e.tagName.toLowerCase()}#${e.id||''}.${(e.className||'').toString().split(' ')[0]} "${(e.textContent||e.getAttribute('aria-label')||'').trim().slice(0,30)}" ${Math.round(r.width)}x${Math.round(r.height)}`)}
  return out},root)}

let fails=0,warns=0;const LOG=[];
function ok(n,c,i=''){if(!c)fails++;const s=(c?'PASS ':'FAIL ')+n+(i?' | '+i:'');LOG.push(s);console.log(s)}
function warn(n,i=''){warns++;const s='WARN '+n+(i?' | '+i:'');LOG.push(s);console.log(s)}
// vyhodnocení auditu: blokující = hscroll, offscreen, clip, overlap, kontrast, notch; plochy hlášené zvlášť
function judge(tag,a,{targets=true,skipClip=[],skipOverlap=[]}={}){
  ok(tag+' bez vodorovného scrollu',!a.hscroll,a.hscroll||'');
  ok(tag+' nic mimo viewport',!a.offscreen.length,a.offscreen.slice(0,6).join('; '));
  const clip=a.clip.filter(x=>!skipClip.some(r=>r.test(x)));ok(tag+' text neoříznutý/nepřetéká',!clip.length,clip.slice(0,6).join('; '));
  const ov=a.overlap.filter(x=>!skipOverlap.some(r=>r.test(x)));ok(tag+' karty/prvky se nepřekrývají',!ov.length,ov.slice(0,6).join('; '));
  ok(tag+' kontrast AA',!a.contrast.length,a.contrast.slice(0,6).join('; '));
  if(a.notch.length)ok(tag+' safe-area (nic pod výřezem)',false,a.notch.slice(0,5).join('; '));
  if(targets){const s=a.small.filter(x=>!x.startsWith('[inline'));ok(tag+' dotykové plochy ≥44',!s.length,s.slice(0,8).join('; '));const i=a.small.filter(x=>x.startsWith('[inline'));if(i.length)warn(tag+' inline odkazy <44 (WCAG výjimka)',i.join('; '))}
}
const shot=async(p,name,o={})=>{await p.waitForTimeout(o.wait??300);await p.screenshot({path:OUT+'/'+name+'.png',fullPage:!!o.full});return OUT+'/'+name+'.png'};
module.exports={KLIC,pid,TEST_PEPR,API,MIME,createHandler,createPripominky,FakeFirestore,DOC_ID,ctxApi,overflow,targets,path,chromium,devices,fs,REPO,ORIGIN,OUT,MIN,H,D,sod,server,profil,zaznam,historie,tym,mesic1,DEV,NOTCH,ctx,open,textZoom,audit,dialogFit,ok,warn,judge,shot,LOG,get fails(){return fails},get warns(){return warns}};
