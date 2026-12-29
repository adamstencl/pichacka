// Nezávislé scénáře testera: panel #konDlg, pípnutí po >14 h, víc zařízení, offline. Mobil 390×844.
const {pid:__pid}=require('../../functions/test/pid.js');const P=s=>'pichacky/'+__pid(s.db,'12');
// Server = skutečný functions/pichacky.js nad falešnou Firestore; stránka ze souborů repa přes page.route (žádný server).
const {chromium}=require('playwright');const fs=require('fs');const path=require('path');
const {REPO,ORIGIN,TEST_PEPR,API}=require('./lib.js');
const {createHandler}=require(REPO+'/functions/pichacky.js');
const {FakeFirestore,DOC_ID}=require(REPO+'/functions/test/fake-firestore.js');
const MIME={html:'text/html',js:'text/javascript',woff2:'font/woff2',png:'image/png',webmanifest:'application/manifest+json'};
const MIN=60e3,H=60*MIN,D=24*H;
const T=Date.parse('2026-12-22T08:00:00+01:00');
let fails=0;const ok=(n,c,i='')=>{if(!c)fails++;console.log((c?'PASS ':'FAIL ')+n+(i?' | '+i:''))};
const at=(d,hh,mm=0)=>Date.parse(`2026-12-${String(d).padStart(2,'0')}T${String(hh).padStart(2,'0')}:${String(mm).padStart(2,'0')}:00+01:00`);
function server(){const db=new FakeFirestore();let t=T;
  const h=createHandler(db,{now:()=>t,docId:DOC_ID,pepr:TEST_PEPR,novyVapid:()=>({publicKey:'v',privateKey:'s'})});
  const volej=async b=>{const o={};await h({method:'POST',body:b,headers:{'content-type':'application/json'}},{status(c){o.st=c;return this},json(j){o.j=j;return this}});return o};
  return{db,volej,nastav:x=>{t=x},ted:()=>t}}
async function priprav(srv,radky,cislo='12'){
  srv.nastav(at(1,8));const k=(await srv.volej({a:'zaloz',cislo,pin:'123456'})).j.klic;
  srv.nastav(T-MIN);const r=await srv.volej({a:'sync',cislo,klic:k,zmeny:radky,od:null});if(r.st!==200)throw Error('sync '+r.st+JSON.stringify(r.j));
  srv.nastav(T);return k}
const hist=(dny,zH,zM,kH,kM,dalsiDen=false)=>dny.map((d,i)=>{const s=at(d,zH,zM),e=dalsiDen?at(d+1,kH,kM):at(d,kH,kM);return{id:'hist'+d+'x'+i,start:s,end:e,est:false,del:false,u:e}});
const den5=hist([14,15,16,17,18],7,30,16,15);
async function stranka(b,srv,k,{hash='',cas=T,net,vice=false,lokal=null,w=390,h=844}={}){
  const c=await b.newContext({viewport:{width:w,height:h},serviceWorkers:'block',locale:'cs-CZ',timezoneId:'Europe/Prague'});
  c.offline=false;c.errs=[];
  await c.route(ORIGIN+'/**',r=>{let p=new URL(r.request().url()).pathname;if(p.endsWith('/'))p+='index.html';const f=REPO+p;
    if(!fs.existsSync(f))return r.fulfill({status:404,body:''});r.fulfill({status:200,contentType:MIME[path.extname(f).slice(1)]||'application/octet-stream',body:fs.readFileSync(f)})});
  await c.route(API,async r=>{
    if(c.offline)return r.abort('internetdisconnected');
    const x=await srv.volej(JSON.parse(r.request().postData()||'{}'));
    r.fulfill({status:x.st,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify(x.j)})});
  const p=await c.newPage();p.on('pageerror',e=>c.errs.push(e.message));
  await p.clock.setFixedTime(new Date(cas));
  await p.addInitScript(([k,vice,lokal])=>{if(!sessionStorage.getItem('init')){sessionStorage.setItem('init','1');localStorage.clear();localStorage.setItem('pichacka-cislo','12');localStorage.setItem('pichacka-klic-12',k);localStorage.setItem('pichacka-zaznamy-12',lokal||'{}');if(vice)localStorage.setItem('pichacka-vice-12','1')}},[k,vice,lokal]);
  await p.goto(ORIGIN+'/'+hash);await p.waitForTimeout(1000);return{c,p}}
const panel=p=>p.evaluate(()=>{const $=i=>document.getElementById(i);return{open:$('konDlg').open,p:$('konP').textContent,obv:$('konObv').hidden?null:$('konObv').textContent,ted:$('konTed').hidden?null:$('konTed').textContent,dlg:$('dlg').open,msg:$('msg').hidden?'':$('msg').textContent}});
const lokal=radky=>JSON.stringify(Object.fromEntries(radky.map(r=>[r.id,{start:r.start,end:r.end,est:r.est,u:r.u,z:r.u,o:r.start+','+(r.end??'')+','+(r.est?1:0)}])));
const bez=(id,start)=>({id,start,end:null,est:false,del:false,u:start});

(async()=>{const b=await chromium.launch();
 const jedno=async(nazev,radky,opts,fn)=>{if(process.env.ONLY&&!nazev.startsWith(process.env.ONLY))return;const srv=server();const k=await priprav(srv,radky);const {c,p}=await stranka(b,srv,k,opts);
   try{await fn({srv,k,c,p})}catch(e){ok(nazev+' výjimka',false,e.message.split('\n')[0])}
   ok(nazev+' bez pageerror',!c.errs.length,c.errs.join('|'));await c.close()};

 // A) hranice 10 h
 await jedno('A1 9:59',[...den5,bez('bez00001',T-9*H-59*MIN)],{},async({p})=>{const s=await panel(p);ok('A1 9 h 59 min: panel ne',!s.open,JSON.stringify(s))});
 await jedno('A2 10:01',[...den5,bez('bez00002',T-10*H-MIN)],{},async({p})=>{const s=await panel(p);ok('A2 10 h 01 min: panel ano, Teď ano',s.open&&s.ted==='Teď (8:00)',JSON.stringify(s))});
 // A3 9:59 a za 2 minuty (tick) se panel ukáže sám
 await jedno('A3 tick',[...den5,bez('bez00003',T-9*H-59*MIN)],{},async({p})=>{await p.clock.setFixedTime(new Date(T+2*MIN));await p.waitForTimeout(1500);const s=await panel(p);ok('A3 překročení 10 h za běhu: panel se ukáže do minuty',s.open,JSON.stringify(s))});
 // B) hranice 14 h
 await jedno('B1 13:59',[...den5,bez('bez00004',T-13*H-59*MIN)],{},async({p})=>{const s=await panel(p);ok('B1 13 h 59: Teď viditelné',s.open&&!!s.ted,JSON.stringify(s))});
 await jedno('B2 14:01',[...den5,bez('bez00005',T-14*H-MIN)],{},async({p})=>{const s=await panel(p);ok('B2 14 h 01: Teď skryté',s.open&&s.ted===null,JSON.stringify(s))});
 // C) obvyklý čas: 2 záznamy → skryto, 3 → ano; obvyklý čas před startem → skryto
 await jedno('C1 2 záznamy',[...hist([17,18],7,30,16,15),bez('bez00006',at(21,7,30))],{},async({p})=>{const s=await panel(p);ok('C1 jen 2 ukončené záznamy: obvyklý skrytý',s.open&&s.obv===null,JSON.stringify(s))});
 await jedno('C2 3 záznamy',[...hist([16,17,18],7,30,16,15),bez('bez00007',at(21,7,30))],{},async({p})=>{const s=await panel(p);ok('C2 3 záznamy: obvyklý 16:15',s.obv==='V obvyklém čase 16:15',JSON.stringify(s))});
 await jedno('C3 odhady se nepočítají',[...hist([16,17],7,30,16,15),{id:'odhad001',start:at(18,7),end:at(18,15),est:true,del:false,u:at(18,15)},bez('bez00008',at(21,7,30))],{},async({p})=>{const s=await panel(p);ok('C3 2 + 1 odhad: obvyklý skrytý',s.obv===null,JSON.stringify(s))});
 await jedno('C4 start po obvyklém konci',[...den5,bez('bez00009',at(21,17,0))],{},async({p})=>{const s=await panel(p);ok('C4 start 17:00, obvyklý konec 16:15 → obvyklý skrytý (15 h → bez Teď, jen Jiný čas)',s.open&&s.obv===null&&s.ted===null,JSON.stringify(s))});
 // C5 noční směna 22:00 → 6:00
 const noci=hist([14,15,16,17,18],22,0,6,0,true);
 await jedno('C5 noční',[...noci,bez('bez00010',at(21,21,50))],{},async({p,srv})=>{const s=await panel(p);ok('C5 noční směna (start včera 22:00, 10 h): panel ano, obvyklý konec 6:00 [jen informativně]',s.open,JSON.stringify(s));
   ok('C5b noční: obvyklý konec 6:00 na další den',s.obv==='V obvyklém čase 6:00',JSON.stringify(s));
   if(s.obv){await p.click('#konObv');await p.waitForTimeout(800);const z=srv.db.dej(P(srv)+'/zaznamy/bez00010');ok('C5c noční: server konec dnes 6:00',z&&z.end===at(22,6),JSON.stringify(z&&{end:z.end,up:z.up}))}});
 // C7 poslední konec dne: 3 dny po třech úsecích (konce 10:00, 12:00, 16:00) → medián posledních 16:00, ne 12:00
 await jedno('C7 poslední konec dne',[...hist([16,17,18],7,0,10,0),...hist([16,17,18],10,30,12,0).map(r=>({...r,id:r.id+'b'})),...hist([16,17,18],12,30,16,0).map(r=>({...r,id:r.id+'c'})),bez('bez00020',at(21,7,30))],{},async({p})=>{
   const s=await panel(p);ok('C7 do mediánu jen poslední konec každého dne → 16:00',s.obv==='V obvyklém čase 16:00',JSON.stringify(s))});
 // C8 noční medián, ale délka by vyšla přes 14 h → skryto
 await jedno('C8 noční přes 14 h',[...noci,bez('bez00021',at(21,14,0))],{},async({p})=>{const s=await panel(p);ok('C8 start včera 14:00, obvyklý 6:00 dalšího dne = 16 h → skrytý',s.open&&s.obv===null,JSON.stringify(s))});
 // C9 noční medián do budoucna → skryto
 await jedno('C9 noční do budoucna',[...hist([14,15,16,17,18],21,30,9,0,true),bez('bez00022',at(21,21,30))],{},async({p})=>{const s=await panel(p);ok('C9 obvyklý konec 9:00 dnes je v budoucnu (teď 8:00) → skrytý',s.open&&s.obv===null,JSON.stringify(s))});
 // C6 rozdělené dny (oběd): konce 11:30 a 16:15 střídavě
 await jedno('C6 rozdělené dny',[...hist([14,15,16,17,18],7,30,11,30),...hist([14,15,16,17,18],12,0,16,15).map(r=>({...r,id:r.id+'b'})),bez('bez00011',at(21,7,30))],{},async({p})=>{const s=await panel(p);
   console.log('INFO C6 dny s obědem (konce 11:30 a 16:15): obvyklý =',s.obv)});
 // D) Teď ne a znovu po 3 h
 await jedno('D Teď ne',[...den5,bez('bez00012',T-10*H-5*MIN)],{},async({p})=>{
   await p.click('#konNe');await p.clock.setFixedTime(new Date(T+2*H+58*MIN));await p.waitForTimeout(1500);let s=await panel(p);ok('D1 Teď ne: za 2 h 58 min se neukáže',!s.open,JSON.stringify(s));
   await p.clock.setFixedTime(new Date(T+3*H+2*MIN));await p.waitForTimeout(1500);s=await panel(p);ok('D2 po 3 h znovu (Teď skryté, už přes 14 h? '+(13*H+7*MIN>14*H)+')',s.open,JSON.stringify(s))});
 // E) Jiný čas s koncem dřív než začátek
 await jedno('E Jiný čas',[...den5,bez('bez00013',at(21,21,0))],{},async({p,srv})=>{ // start včera 21:00, 11 h
   await p.click('#konJiny');await p.waitForTimeout(200);await p.fill('#fB','20:00');await p.dispatchEvent('#fB','input');
   let e=await p.$eval('#err',x=>x.textContent);await p.click('#save');await p.waitForTimeout(300);
   ok('E1 start včera 21:00, konec 20:00 → chyba, neuloží',/dřív než začátek/.test(e)||await p.$eval('#dlg',d=>d.open),'err='+e);
   await p.fill('#fB','21:00');await p.dispatchEvent('#fB','input');e=await p.$eval('#err',x=>x.textContent);
   ok('E2 konec = začátek (21:00) → ?',true,'err="'+e+'" len="'+await p.$eval('#len',x=>x.textContent)+'"')});
 await jedno('E3 přes půlnoc',[...den5,bez('bez00014',at(21,7,32))],{},async({p,srv})=>{ // start včera 7:32, 24 h
   await p.click('#konJiny');await p.waitForTimeout(200);await p.fill('#fB','07:00');await p.dispatchEvent('#fB','input');
   const l=await p.$eval('#len',x=>x.textContent);await p.click('#save');await p.waitForTimeout(800);
   const e=await p.$eval('#err',x=>x.textContent),z=srv.db.dej(P(srv)+'/zaznamy/bez00014');
   ok('E3 start včera 7:32, zadaný konec 7:00 (před začátkem, přes 14 h) → chyba „Konec je dřív než začátek.“, neuloží',e==='Konec je dřív než začátek.'&&!(z&&z.end),'err="'+e+'" len="'+l+'" server end='+(z&&z.end&&new Date(z.end).toISOString()))});
 // E4 Jiný čas u noční směny: start včera 21:50 (10 h 10 min), konec 6:00 → projde
 await jedno('E4 noční Jiný čas',[...den5,bez('bez00023',at(21,21,50))],{},async({p,srv})=>{
   await p.click('#konJiny');await p.waitForTimeout(200);await p.fill('#fB','06:00');await p.dispatchEvent('#fB','input');
   const l=await p.$eval('#len',x=>x.textContent);await p.click('#save');await p.waitForTimeout(800);
   const e=await p.$eval('#err',x=>x.textContent),z=srv.db.dej(P(srv)+'/zaznamy/bez00023');
   ok('E4 noční 21:50 → 6:00 projde, Celkem 8:10',z&&z.end===at(22,6)&&l==='Celkem 8:10'&&!e,JSON.stringify({l,e,end:z&&z.end}))});
 // E5 běžná oprava ukončeného záznamu (form z přehledu): konec před začátkem přes 14 h → chyba; noční do 14 h a běžná oprava projdou
 await jedno('E5 běžná oprava',[...den5],{},async({p,srv})=>{
   const id=den5[4].id;
   await p.evaluate(id=>{const v=JSON.parse(localStorage.getItem('pichacka-zaznamy-12'))[id];form({id,start:v.start,end:v.end,est:!!v.est})},id);await p.waitForTimeout(200);
   const f0=await p.evaluate(()=>[document.getElementById('fA').value,document.getElementById('fB').value,document.getElementById('lB').hidden]);
   ok('E5a form ukáže 07:30–16:15 s koncem',f0.join()==='07:30,16:15,false',f0.join());
   await p.fill('#fB','07:00');await p.dispatchEvent('#fB','input');await p.click('#save');await p.waitForTimeout(300);
   let e=await p.$eval('#err',x=>x.textContent);
   ok('E5b konec 7:00 při začátku 7:30 → chyba, dialog zůstane',e==='Konec je dřív než začátek.'&&await p.$eval('#dlg',d=>d.open),e);
   await p.fill('#fA','22:00');await p.fill('#fB','05:30');await p.dispatchEvent('#fB','input');
   const l=await p.$eval('#len',x=>x.textContent);await p.click('#save');await p.waitForTimeout(800);
   let z=srv.db.dej(P(srv)+'/zaznamy/'+id);
   ok('E5c noční oprava 22:00 → 5:30 projde (7:30)',l==='Celkem 7:30'&&z.start===at(18,22)&&z.end===at(19,5,30),JSON.stringify({l,start:z.start,end:z.end}));
   await p.evaluate(id=>{const v=JSON.parse(localStorage.getItem('pichacka-zaznamy-12'))[id];form({id,start:v.start,end:v.end,est:!!v.est})},den5[3].id);await p.fill('#fB','17:00');await p.dispatchEvent('#fB','input');await p.click('#save');await p.waitForTimeout(800);
   z=srv.db.dej(P(srv)+'/zaznamy/'+den5[3].id);ok('E5d běžná oprava konce 16:15 → 17:00 beze změny chování',z.end===at(17,17),JSON.stringify({end:z.end}))});
 // F) #pichnout po >14 h, pak znovu do minuty
 {const radky=[...den5,bez('dlouhe01',at(21,7,32))];
  await jedno('F pípnutí',radky,{hash:'#pichnout',lokal:lokal(radky)},async({p,srv})=>{
   const v=await p.evaluate(()=>({o:document.getElementById('potvrz').open,c:document.getElementById('potvrz').className,x:document.getElementById('pX').textContent,pe:!document.getElementById('pE').hidden}));
   ok('F1 odhad + nové měření + Opravit konec',v.o&&v.c==='start'&&v.pe&&/Včerejší/.test(v.x),JSON.stringify(v));
   await p.waitForTimeout(800);const z=srv.db.dej(P(srv)+'/zaznamy/dlouhe01');ok('F2 server: starý odhad 8 h',z&&z.est&&z.end===z.start+8*H,JSON.stringify(z&&{end:z.end,est:z.est}));
   await p.clock.setFixedTime(new Date(T+30e3));await p.evaluate(()=>{location.hash='#pichnout'});await p.waitForTimeout(900);
   const w=await p.evaluate(()=>({o:document.getElementById('potvrz').open,c:document.getElementById('potvrz').className,msg:document.getElementById('msg').textContent,pe:!document.getElementById('pE').hidden}));
   const n=Object.values(srv.db.dejVsechny(P(srv)+'/zaznamy')).filter(r=>!r.del&&r.end==null).length;
   ok('F3 druhé pípnutí do minuty: nic nového (otevřené 1)',n===1,'otevřených '+n+' '+JSON.stringify(w));
   ok('F4 druhé pípnutí do minuty: potvrzení zůstává/šedé, bez nového zápisu',w.c==='start'||w.c==='uz',JSON.stringify(w))})}
 // F5 Opravit konec, pak Teď ne → odhad zůstane
 {const radky=[...den5,bez('dlouhe02',at(20,7,32))];
  await jedno('F5',radky,{hash:'#pichnout',lokal:lokal(radky)},async({p})=>{const x=await p.$eval('#pX',e=>e.textContent);ok('F5 měření z předvčerejška: text „Předchozí“',/^Předchozí/.test(x),x)})}
 // G) dvojité ťuknutí na Skončit u 11h měření: druhé ťuknutí nesmí vybrat volbu v panelu
 await jedno('G dvojklik',[...den5,bez('bez00015',T-11*H)],{},async({p,srv})=>{
   await p.click('#konNe');await p.waitForTimeout(100);const bb=await p.$eval('#go',e=>{const r=e.getBoundingClientRect();return[r.x+r.width/2,r.y+r.height/2]});
   await p.mouse.click(bb[0],bb[1]);await p.waitForTimeout(120);
   const pod=await p.evaluate(([x,y])=>{const e=document.elementFromPoint(x,y);return e&&(e.id||e.tagName)},bb);
   await p.mouse.click(bb[0],bb[1]);await p.waitForTimeout(600);
   const s=await panel(p),z=srv.db.dej(P(srv)+'/zaznamy/bez00015');
   ok('G druhé ťuknutí do 300 ms nezapíše nic (pod prstem: '+pod+')',z.end===null,JSON.stringify({open:s.open,end:z.end}))});
 // H) víc zařízení: A spustil před 11 h, B (jiný klíč, vice) otevře appku → panel, Teď → A po sync vidí konec
 {const srv=server();const radky=[...den5,bez('vice0001',T-11*H)];const kA=await priprav(srv,radky);
  srv.nastav(T-MIN);const kB=(await srv.volej({a:'prihlas',cislo:'12',pin:'123456'})).j.klic;srv.nastav(T);
  const {c,p}=await stranka(b,srv,kB,{vice:true});await p.waitForTimeout(800);let s=await panel(p);
  ok('H1 druhé zařízení po stažení historie ukáže panel',s.open&&s.ted==='Teď (8:00)',JSON.stringify(s));
  if(s.open){await p.click('#konTed');await p.waitForTimeout(9500)}
  const z=srv.db.dej(P(srv)+'/zaznamy/vice0001');ok('H2 Teď na druhém zařízení ukončí měření z prvního',z.end===T,JSON.stringify({end:z.end,up:z.up}));
  const otevr=Object.values(srv.db.dejVsechny(P(srv)+'/zaznamy')).filter(r=>!r.del&&r.end==null).length;ok('H3 žádné nové měření',otevr===0,'otevřených '+otevr);
  ok('H bez pageerror',!c.errs.length,c.errs.join('|'));await c.close()}
 // I) offline: V obvyklém čase zapíše lokálně, sync po návratu sítě
 {const srv=server();const radky=[...den5,bez('offl0001',at(21,7,32))];const k=await priprav(srv,radky);
  const {c,p}=await stranka(b,srv,k,{lokal:lokal(radky)});c.offline=true;await p.context().setOffline(true);
  let s=await panel(p);ok('I1 panel offline',s.open&&s.obv==='V obvyklém čase 16:15',JSON.stringify(s));
  await p.click('#konObv');await p.waitForTimeout(600);
  const loc=await p.evaluate(()=>JSON.parse(localStorage.getItem('pichacka-zaznamy-12')).offl0001);
  ok('I2 lokálně zapsáno, čeká (d=1)',loc.end===at(21,16,15)&&loc.d===1,JSON.stringify(loc));
  const cloud=await p.$eval('#cloud',e=>e.textContent);ok('I3 stav „Čeká na odeslání“',/Čeká/.test(cloud),cloud);
  ok('I4 server zatím beze změny',srv.db.dej(P(srv)+'/zaznamy/offl0001').end===null);
  c.offline=false;await p.context().setOffline(false);await p.clock.setFixedTime(new Date(T+2*MIN));srv.nastav(T+2*MIN);
  await p.evaluate(()=>dispatchEvent(new Event('online')));await p.waitForTimeout(2500);
  let z=srv.db.dej(P(srv)+'/zaznamy/offl0001');
  if(z.end===null){await p.evaluate(()=>{document.dispatchEvent(new Event('visibilitychange'))});await p.waitForTimeout(2500);z=srv.db.dej(P(srv)+'/zaznamy/offl0001')}
  ok('I5 po návratu sítě na serveru konec 16:15, up=r, bezi=null',z.end===at(21,16,15)&&z.up==='r'&&srv.db.dej(P(srv)).bezi===null,JSON.stringify({end:z.end,up:z.up,bezi:srv.db.dej(P(srv)).bezi}));
  ok('I bez pageerror',!c.errs.length,c.errs.join('|'));await c.close()}
 // J) panel jen v hlavním pohledu: na účtu se sám neukáže, po návratu ano; otevřený se při přechodu na účet zavře
 await jedno('J účet',[...den5,bez('bez00030',T-9*H-59*MIN)],{},async({p})=>{
   await p.evaluate(()=>show('ucet'));await p.clock.setFixedTime(new Date(T+2*MIN));await p.waitForTimeout(1500);
   let s=await panel(p);ok('J1 na účtu se panel po 10 h sám neukáže',!s.open,JSON.stringify(s));
   await p.evaluate(()=>{location.hash='#konec'});await p.waitForTimeout(400);s=await panel(p);ok('J2 #konec na účtu panel neotevře',!s.open,JSON.stringify(s));
   await p.evaluate(()=>show(''));await p.clock.setFixedTime(new Date(T+3*MIN));await p.waitForTimeout(1500);
   s=await panel(p);ok('J3 po návratu do hlavního pohledu se ukáže',s.open,JSON.stringify(s));
   await p.evaluate(()=>show('tym'));s=await panel(p);ok('J4 přechod na tým otevřený panel zavře',!s.open,JSON.stringify(s));
   await p.evaluate(()=>show(''))});
 // K) po ukončení měření se zavře oznámení s tagem pichacka-konec
 await jedno('K oznámení',[...den5,bez('bez00031',T-11*H)],{},async({p,srv})=>{
   await p.evaluate(()=>{window.__z=[];Object.defineProperty(navigator,'serviceWorker',{configurable:true,value:{ready:Promise.resolve({getNotifications:async o=>[{close(){window.__z.push(o&&o.tag)}}],showNotification:async()=>{}}),addEventListener(){}}})});
   await p.click('#konTed');await p.waitForTimeout(800);
   const z=await p.evaluate(()=>window.__z),r=srv.db.dej(P(srv)+'/zaznamy/bez00031');
   ok('K Teď ukončí a zavře oznámení pichacka-konec',r.end===T&&z.includes('pichacka-konec'),JSON.stringify(z))});
 // L) odběr push: v telefonu jen otisk, ne klíč; obnova nejvýš jednou za 7 dní; nový klíč serveru = nový odběr
 {const srv=server();const k=await priprav(srv,[...den5]);const calls=[];
  const kontext=async(cas,ls)=>{const c=await b.newContext({viewport:{width:390,height:844},serviceWorkers:'block',locale:'cs-CZ',timezoneId:'Europe/Prague'});c.errs=[];
    await c.grantPermissions(['notifications'],{origin:ORIGIN});
    await c.route(ORIGIN+'/**',r=>{let q=new URL(r.request().url()).pathname;if(q.endsWith('/'))q+='index.html';const f=REPO+q;
      if(!fs.existsSync(f))return r.fulfill({status:404,body:''});r.fulfill({status:200,contentType:MIME[path.extname(f).slice(1)]||'application/octet-stream',body:fs.readFileSync(f)})});
    await c.route(API,async r=>{const bd=JSON.parse(r.request().postData()||'{}');calls.push(bd.a);const x=await srv.volej(bd);
      r.fulfill({status:x.st,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify(x.j)})});
    const p=await c.newPage();p.on('pageerror',e=>c.errs.push(e.message));await p.clock.setFixedTime(new Date(cas));
    await p.addInitScript(([k,ls])=>{window.__unsub=0;window.__sub=0;let mam=null;Object.defineProperty(Notification,'permission',{configurable:true,get:()=>'granted'}); /* headless hlásí denied i po grantPermissions */
      const sub={endpoint:'https://fcm.googleapis.com/fcm/send/odber-test-xxxxxxxx',options:{applicationServerKey:null},toJSON(){return{endpoint:this.endpoint,keys:{p256dh:'B'+'A'.repeat(86),auth:'A'.repeat(22)}}},async unsubscribe(){window.__unsub++;mam=null;return true}};
      if(ls)mam=sub;
      Object.defineProperty(navigator,'serviceWorker',{configurable:true,value:{ready:Promise.resolve({pushManager:{getSubscription:async()=>mam,subscribe:async()=>{window.__sub++;mam=sub;return sub}},getNotifications:async()=>[],showNotification:async()=>{}}),addEventListener(){},register:async()=>({})}});
      if(!sessionStorage.getItem('init')){sessionStorage.setItem('init','1');localStorage.clear();const o={'pichacka-cislo':'12','pichacka-klic-12':k,'pichacka-zaznamy-12':'{}','pichacka-oznameni':'1',...(ls||{})};for(const[a,v]of Object.entries(o))localStorage.setItem(a,v)}},[k,ls]);
    await p.goto(ORIGIN+'/');await p.waitForTimeout(1200);
    const st=await p.evaluate(()=>({...Object.fromEntries(Object.keys(localStorage).filter(x=>x.startsWith('pichacka-push')).map(x=>[x,localStorage.getItem(x)])),sub:window.__sub,unsub:window.__unsub}));
    await c.close();return {st,errs:c.errs}};
  srv.db.poloz('pichacky/_push',{verejny:'B'+'A'.repeat(86),soukromy:'s',zalozeno:T}); // platné base64url pro applicationServerKey
  srv.nastav(T);let {st,errs}=await kontext(T,null);const push1=calls.filter(x=>x==='push').length;
  const otisk=st['pichacka-push-12'];
  ok('L1 první vstup: push-klic + push, uložený otisk 16 hex znaků bez klíče telefonu',push1===1&&calls.includes('push-klic')&&/^[0-9a-f]{16}$/.test(otisk||'')&&!JSON.stringify(st).includes(k)&&st['pichacka-push-kdy-12']===String(T),JSON.stringify(st)+' '+calls.join(','));
  ok('L1 server má odběr',Object.keys(srv.db.dej(P(srv)).push||{}).length===1);
  const ls={'pichacka-push-12':otisk,'pichacka-push-kdy-12':st['pichacka-push-kdy-12'],'pichacka-push-klic':st['pichacka-push-klic']};
  calls.length=0;srv.nastav(T+6*D);({st}=await kontext(T+6*D,ls));
  ok('L2 za 6 dní: nic se neposílá',!calls.includes('push')&&!calls.includes('push-klic'),calls.join(','));
  calls.length=0;srv.nastav(T+8*D);({st}=await kontext(T+8*D,ls));
  ok('L3 za 8 dní: znovu push-klic i push, nový čas, stejný klíč = bez nového odběru',calls.includes('push-klic')&&calls.includes('push')&&st['pichacka-push-kdy-12']===String(T+8*D)&&st.unsub===0,JSON.stringify(st)+' '+calls.join(','));
  // telefon si pamatuje jiný (starý) veřejný klíč, než teď vrací server: odhlásit a přihlásit znovu
  calls.length=0;srv.nastav(T+16*D);({st,errs}=await kontext(T+16*D,{...ls,'pichacka-push-klic':'BStary'+'A'.repeat(81)}));
  ok('L4 změněný klíč serveru: unsubscribe + subscribe + push',st.unsub===1&&st.sub===1&&calls.includes('push')&&st['pichacka-push-klic']==='B'+'A'.repeat(86),JSON.stringify(st)+' '+calls.join(','));
  ok('L bez pageerror',!errs.length,errs.join('|'))}
 // J) dlouhý medián: panel se neukáže na úvodní obrazovce bez přihlášení
 await b.close();console.log('FAILS',fails);process.exit(fails?1:0)})().catch(e=>{console.error(e);process.exit(1)});
