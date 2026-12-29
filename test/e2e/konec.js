// Zapomenutý konec: panel „Kdy jsi skončil?“, volba V obvyklém čase (server ji označí ručně), pípnutí po 15 h s Opravit konec.
const {pid:__pid}=require('../../functions/test/pid.js');const P=s=>'pichacky/'+__pid(s.db,'12');
// API Píchačky obsluhuje skutečný functions/pichacky.js nad falešnou Firestore, čas stránky i serveru je pevný.
const L=require('./lib.js');const {ok,TEST_PEPR}=L;
const {createHandler}=require('../../functions/pichacky.js');
const {FakeFirestore,DOC_ID}=require('../../functions/test/fake-firestore.js');
const MIN=60e3,H=60*MIN,D=24*H;
const T=Date.parse('2026-12-22T08:00:00+01:00'); // út 22. 12. 8:00 Praha
function server(){
  const db=new FakeFirestore();let t=T;
  const h=createHandler(db,{now:()=>t,docId:DOC_ID,pepr:TEST_PEPR,novyVapid:()=>({publicKey:'v',privateKey:'s'})});
  const volej=async b=>{const o={};await h({method:'POST',body:b,headers:{'content-type':'application/json'}},{status(c){o.st=c;return this},json(j){o.j=j;return this}});return o};
  return{db,volej,nastav:x=>{t=x}};
}
// historie: 5 pracovních dnů, konce 15:50–16:40 (medián 16:15), plus jeden odhad (nepočítá se)
const den=(d,hh,mm)=>Date.parse(`2026-12-${String(d).padStart(2,'0')}T${String(hh).padStart(2,'0')}:${String(mm).padStart(2,'0')}:00+01:00`);
const historie=[[14,15,50],[15,16,10],[16,16,15],[17,16,40],[18,16,20]].map(([d,hh,mm],i)=>({id:'hist'+i,start:den(d,7,30),end:den(d,hh,mm),est:false,del:false,u:den(d,hh,mm)}))
  .concat([{id:'odhad1',start:den(11,6,0),end:den(11,14,0),est:true,del:false,u:den(11,14,0)}]);
async function priprav(srv,radky){
  srv.nastav(den(1,8,0));
  const k=(await srv.volej({a:'zaloz',cislo:'12',pin:'123456'})).j.klic;
  srv.nastav(T-MIN);
  const r=await srv.volej({a:'sync',cislo:'12',klic:k,zmeny:radky,od:null});
  if(r.st!==200)throw Error('sync '+r.st);
  srv.nastav(T);return k;
}
// záznamy v telefonu tak, jak je appka uloží po synchronizaci (o = otisk, z = verze ze serveru)
const lokal=radky=>JSON.stringify(Object.fromEntries(radky.map(r=>[r.id,{start:r.start,end:r.end,est:r.est,u:r.u,z:r.u,o:r.start+','+(r.end??'')+','+(r.est?1:0)}])));
async function stranka(b,srv,k,hash='',zaz='{}'){
  const c=await L.ctxApi(b,{api:async x=>{const r=await srv.volej(x);return{st:r.st,j:r.j}}});
  const p=await c.newPage();
  await p.clock.setFixedTime(new Date(T));
  await p.addInitScript(([k,zaz])=>{if(!sessionStorage.getItem('init')){sessionStorage.setItem('init','1');localStorage.clear();localStorage.setItem('pichacka-cislo','12');localStorage.setItem('pichacka-klic-12',k);localStorage.setItem('pichacka-zaznamy-12',zaz)}},[k,zaz]);
  await p.goto(L.ORIGIN+'/'+hash);await p.waitForTimeout(900);
  return{c,p};
}
const panel=p=>p.evaluate(()=>{const $=i=>document.getElementById(i);return{open:$('konDlg').open,p:$('konP').textContent,obv:$('konObv').hidden?null:$('konObv').textContent,ted:$('konTed').hidden?null:$('konTed').textContent,jiny:!$('konJiny').hidden,hash:location.hash}});

(async()=>{const b=await L.chromium.launch();
 // 1) měření od včera 7:32 bez konce → při otevření panel → V obvyklém čase 16:15
 {const srv=server(),start=den(21,7,32);
  const k=await priprav(srv,[...historie,{id:'vcera1',start,end:null,est:false,del:false,u:start}]);
  const {c,p}=await stranka(b,srv,k);
  let s=await panel(p);
  ok('1 panel po otevření',s.open&&s.p==='Měříš od včera 7:32 (24 h 28 min).',JSON.stringify(s));
  ok('1 volby: obvyklý čas 16:15, bez Teď (přes 14 h), Jiný čas',s.obv==='V obvyklém čase 16:15'&&s.ted===null&&s.jiny,JSON.stringify(s));
  await p.screenshot({path:L.OUT+'/t8-panel-zapomenuty.png'});
  await p.click('#konObv');await p.waitForTimeout(800);
  const z=srv.db.dej(P(srv)+'/zaznamy/vcera1');
  ok('1 server: konec 16:15, ne odhad, up = r (ruční doplnění)',z&&z.end===den(21,16,15)&&z.est===false&&z.up==='r',JSON.stringify(z));
  ok('1 server: bezi = null',srv.db.dej(P(srv)).bezi===null,String(srv.db.dej(P(srv)).bezi));
  const msg=await p.$eval('#msg',e=>e.hidden?'':e.textContent);ok('1 hláška Konec zapsaný + Vrátit',/Konec zapsaný 21\. 12\. v 16:15/.test(msg)&&/Vrátit/.test(msg),msg);
  s=await panel(p);ok('1 panel zavřený a znovu se neotevře',!s.open,JSON.stringify(s));
  ok('1 bez chyb v konzoli',!c.errs.length,c.errs.join(' | '));
  await c.close()}

 // 2) pípnutí #pichnout po 15 h → uzavřeno odhadem, potvrzení s Opravit konec → panel nad odhadem
 {const srv=server(),start=den(21,7,32); // přes 14 h
  const radky=[...historie,{id:'dlouhe1',start,end:null,est:false,del:false,u:start}];
  const k=await priprav(srv,radky);
  const {c,p}=await stranka(b,srv,k,'#pichnout',lokal(radky));
  const v=await p.evaluate(()=>{const $=i=>document.getElementById(i);return{open:$('potvrz').open,cls:$('potvrz').className,x:$('pX').textContent,pe:!$('pE').hidden,kon:$('konDlg').open}});
  ok('2 potvrzení start s řádkem o odhadu a Opravit konec',v.open&&v.cls==='start'&&v.x==='Včerejší měření bylo bez konce, uzavřeli jsme ho odhadem.'&&v.pe&&!v.kon,JSON.stringify(v));
  await p.screenshot({path:L.OUT+'/t8-potvrzeni-opravit.png'});
  await p.click('#pE');await p.waitForTimeout(600);
  const s=await panel(p);
  ok('2 Opravit konec otevře panel bez Teď, s obvyklým časem',s.open&&s.ted===null&&s.obv==='V obvyklém čase 16:15'&&/bylo bez konce, započítali jsme 8 hodin/.test(s.p),JSON.stringify(s));
  await p.click('#konJiny');await p.waitForTimeout(300);
  const f=await p.evaluate(()=>({open:document.getElementById('dlg').open,b:document.getElementById('fB').value,lb:document.getElementById('lB').hidden}));
  ok('2 Jiný čas otevře opravu s předvyplněným koncem 16:15',f.open&&f.b==='16:15'&&!f.lb,JSON.stringify(f));
  await p.fill('#fB','16:45');await p.click('#save');await p.waitForTimeout(800);
  const z=srv.db.dej(P(srv)+'/zaznamy/dlouhe1');
  ok('2 server: konec 16:45 ručně, ne odhad',z&&z.end===den(21,16,45)&&z.est===false&&z.up==='r',JSON.stringify(z));
  ok('2 server: bezi = nové měření',srv.db.dej(P(srv)).bezi===T,String(srv.db.dej(P(srv)).bezi));
  ok('2 bez chyb v konzoli',!c.errs.filter(e=>!/vibrate/.test(e)).length,c.errs.join(' | '));
  await c.close()}

 // 3) Skončit u měření 11 h: panel s Teď; Teď = běžné ukončení
 {const srv=server(),start=T-11*H;
  const k=await priprav(srv,[...historie,{id:'jedenact',start,end:null,est:false,del:false,u:start}]);
  const {c,p}=await stranka(b,srv,k);
  let s=await panel(p);ok('3 panel i sám po otevření (přes 10 h)',s.open,JSON.stringify(s));
  await p.click('#konNe');await p.waitForTimeout(200);
  await p.waitForTimeout(100);s=await panel(p);ok('3 Teď ne zavře',!s.open);
  await p.click('#go');await p.waitForTimeout(300);s=await panel(p);
  ok('3 Skončit otevře panel s Teď (8:00)',s.open&&s.ted==='Teď (8:00)',JSON.stringify(s));
  await p.click('#konTed');await p.waitForTimeout(800);
  const z=srv.db.dej(P(srv)+'/zaznamy/jedenact');
  ok('3 Teď ukončí běžně (konec teď, ne ručně)',z&&z.end===T&&z.up===null,JSON.stringify(z));
  ok('3 bez chyb v konzoli',!c.errs.length,c.errs.join(' | '));
  await c.close()}

 // 4) #konec z připomínky: panel, adresa přepsaná; 9 h = pod hranicí bez #konec nic
 {const srv=server(),start=T-9*H;
  const k=await priprav(srv,[...historie,{id:'devet01',start,end:null,est:false,del:false,u:start}]);
  let {c,p}=await stranka(b,srv,k);
  let s=await panel(p);ok('4 9 h bez #konec: panel ne',!s.open,JSON.stringify(s));
  await p.evaluate(()=>{location.hash='#konec'});await p.waitForTimeout(400);s=await panel(p);
  ok('4 hashchange #konec otevře panel, adresa #prehled',s.open&&s.ted==='Teď (8:00)'&&s.hash==='#prehled',JSON.stringify(s));
  await c.close();
  ({c,p}=await stranka(b,srv,k,'#konec'));s=await panel(p);
  ok('4 otevření s #konec: panel',s.open&&s.hash==='#prehled',JSON.stringify(s));
  await p.setViewportSize({width:320,height:568});await p.screenshot({path:L.OUT+'/t8-panel-320.png'});
  const ov=await L.overflow(p);ok('4 320 px bez přetečení',ov.sw<=ov.iw,JSON.stringify(ov));
  const tg=await L.targets(p,'#konDlg');ok('4 dotykové cíle panelu ≥ 44 px',!tg.length,tg.join(','));
  ok('4 bez chyb v konzoli',!c.errs.length,c.errs.join(' | '));
  await c.close()}
 await b.close();console.log('FAILS',L.fails);process.exit(L.fails?1:0)})().catch(e=>{console.error(e);process.exit(1)});
