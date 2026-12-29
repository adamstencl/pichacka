// Přesun na pichacka.app (od testera, 29. 12. 2026): pozvánka a QR, 404.html se stavem 404 jako GitHub Pages (pozvánka
// i #pichnout přes neznámou cestu), staré jméno nikde ve viditelném textu, soubory ke stažení, manifest a ikony,
// service worker (FILES v cache, offline start, push url). Stránky ze souborů repa přes route, API = skutečný
// functions/pichacky.js nad fake-firestore (lib.js).
// Spuštění: (cd test/e2e && npm install) jednou kvůli dekódování QR (jsqr, pngjs), pak NODE_PATH=$(npm root -g) node test/e2e/presun.js
// Bez jsqr/pngjs test proběhne, jen dekódování QR a rozměry PNG přeskočí s WARN.
const L=require('./lib.js');
const {chromium:_ch,devices,fs,path,REPO,ORIGIN,MIME,ok,warn,server,profil,historie,OUT}=L;
let jsQR=null,PNG=null;
try{jsQR=require('jsqr');({PNG}=require('pngjs'))}catch{warn('jsqr/pngjs chybí (cd test/e2e && npm install): QR a PNG se nekontrolují')}
fs.mkdirSync(OUT,{recursive:true});
const shot=async(p,n,full=false)=>{await p.waitForTimeout(250);await p.screenshot({path:OUT+'/'+n+'.png',fullPage:full});return OUT+'/'+n+'.png'};
// bez knihoven vrací undefined (kontroly s ním se hlásí jako WARN, ne FAIL)
const dekoduj=buf=>{if(!jsQR)return undefined;const png=PNG.sync.read(buf);const r=jsQR(new Uint8ClampedArray(png.data),png.width,png.height);return r&&r.data};
const okQR=(n,v,c,i)=>v===undefined?warn(n+' (přeskočeno, chybí jsqr)'):ok(n,c,i);
// „z Píchačky“ / „provozovatele Píchačky“ = 2. pád jednotného čísla, správně; zakázané jsou množné tvary staré značky a LifePocket
const ZAKAZ=/(?<!z |provozovatele )Píchačky\b|Píchačk(ám|ách|ami)\b|Píchaček|LifePocket|lifepocket|pichacky\.app|lifepocket\.app/;

// kontext: route ze souborů, chybějící soubor = 404.html (404), cizí domény zaznamená a zablokuje, API nad fake DB
async function kontext(b,srv,o={}){
  const c=await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:1,serviceWorkers:o.sw?'allow':'block',colorScheme:o.dark?'dark':'light',
    locale:'cs-CZ',timezoneId:'Europe/Prague',acceptDownloads:true,...(o.dev||{})});
  c.offline=false;c.errs=[];c.chybi=[];c.cizi=[];c.api=[];c.sw=[];
  await c.route('**/*',async r=>{const u=new URL(r.request().url());
    if(/\.cloudfunctions\.net$/.test(u.hostname)){
      if(c.offline)return r.abort('internetdisconnected');
      const body=r.request().postData()||'{}';c.api.push(body);const x=await srv.volej(JSON.parse(body));
      return r.fulfill({status:x.st,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify(x.j)})}
    if(u.origin!==ORIGIN){c.cizi.push(u.href);return r.abort()}
    if(c.offline)return r.abort('internetdisconnected');
    if(r.request().serviceWorker())c.sw.push(u.pathname);
    let p=u.pathname;if(p.endsWith('/'))p+='index.html';const f=REPO+decodeURIComponent(p);
    if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){
      if(!/^\/(neexistuje|pichacky|stara)/.test(u.pathname))c.chybi.push(u.pathname);
      return r.fulfill({status:404,contentType:'text/html',body:fs.readFileSync(REPO+'/404.html')})}
    r.fulfill({status:200,contentType:MIME[path.extname(f).slice(1)]||'application/octet-stream',body:fs.readFileSync(f)})});
  c.on('page',pg=>{pg.on('pageerror',e=>c.errs.push(e.message));pg.on('console',m=>{if(m.type()==='error'&&!/status of 4\d\d|Failed to load resource|vibrate/.test(m.text()))c.errs.push(m.text())})});
  return c}
const viditelne=p=>p.evaluate(()=>{const a=[document.title,document.body.innerText];
  for(const e of document.querySelectorAll('[aria-label],[placeholder],[title],meta[name=description],img[alt]'))a.push(e.getAttribute('aria-label')||e.getAttribute('placeholder')||e.getAttribute('title')||e.getAttribute('content')||e.getAttribute('alt')||'');
  for(const e of document.querySelectorAll('dialog,[hidden],template'))a.push(e.textContent);
  return a.join('\n')});
const vidi=(p,s)=>p.evaluate(s=>{const e=document.querySelector(s);return!!e&&!e.closest('[hidden]')&&e.getClientRects().length>0},s);
const txt=(p,s)=>p.evaluate(s=>{const e=document.querySelector(s);return e?e.textContent.trim().replace(/\s+/g,' '):null},s);

// oznámení (grantPermissions) fungují jen v novém headless (channel chromium); bez něj starý headless shell a push se přeskočí
const chromium=_ch;(async()=>{const b=await chromium.launch({channel:process.env.CH||'chromium'}).catch(()=>chromium.launch());const srv=server();
 const SEF='777555111',CL='777555222',NAZEV='Úklid Žluťoučký kůň s.r.o.';
 await profil(srv,SEF,'482916');

 // ── 1. správa: založení týmu, pozvánka, QR, zpráva ──
 const cS=await kontext(b,srv,{dev:{viewport:{width:1280,height:900}}});const s=await cS.newPage();
 await s.addInitScript(()=>{window.__share=[];navigator.share=async d=>{window.__share.push(d)}});
 await s.goto(ORIGIN+'/sprava/');await s.waitForTimeout(600);
 ok('správa: titulek',await s.title()==='Správa docházky',await s.title());
 await s.fill('#num',SEF);await s.fill('#pin','482916');await s.click('#regGo');await s.waitForTimeout(900);
 await s.fill('#zNazev',NAZEV);await s.fill('#zJmeno','Šéf Žluťák');await s.click('#zGo');await s.waitForTimeout(1300);
 const obnovaTxt=await txt(s,'#obnova');ok('správa: obrazovka kódu pro obnovu',await vidi(s,'#obnova'));
 const [dl]=await Promise.all([s.waitForEvent('download'),s.click('#obSt')]);const kodTxt=fs.readFileSync(await dl.path(),'utf8');
 ok('kód pro obnovu .txt: nový název a adresa',/pichacka\.app\/sprava\//.test(kodTxt)&&!ZAKAZ.test(kodTxt),dl.suggestedFilename()+' | '+kodTxt.split(/\r?\n/).filter(x=>/ichač|pichac/.test(x)).join(' / '));
 await shot(s,'sprava-obnova-1280');
 await s.check('#obMam');await s.click('#obDal');await s.waitForTimeout(600);
 const odkaz=await txt(s,'#link');
 ok('pozvánka: https://pichacka.app/#tym-KOD.KLIC',/^https:\/\/pichacka\.app\/#tym-[A-HJKMNP-Z2-9]{8}\.[A-Za-z0-9_-]{43}$/.test(odkaz),odkaz);
 const qrS=dekoduj(await s.locator('#qr').screenshot());
 okQR('QR pozvánky dekódovaný = odkaz',qrS,qrS===odkaz,String(qrS));
 await s.click('#poslat');await s.waitForTimeout(300);const sh=await s.evaluate(()=>window.__share);
 ok('Poslat pozvánku: zpráva s odkazem a „v Píchačce“',sh.length===1&&sh[0].text.includes(odkaz)&&sh[0].text.includes('v Píchačce')&&!ZAKAZ.test(sh[0].text),sh[0]&&sh[0].text);
 await shot(s,'sprava-pozvanka-1280',true);
 const vS=await viditelne(s);ok('správa: žádné staré jméno ve viditelném textu',!ZAKAZ.test(vS),(vS.match(new RegExp('.{0,40}('+ZAKAZ.source+').{0,40}','g'))||[]).join(' | '));

 // ── 2. člen: pozvánka přes neznámou cestu (404.html) a staré cesty ──
 const cC=await kontext(b,srv);const m=await cC.newPage();
 const nav=[];m.on('framenavigated',f=>{if(f===m.mainFrame())nav.push(f.url())});
 await m.goto(ORIGIN+'/neexistuje/#tym-'+odkaz.split('#tym-')[1]);await m.waitForTimeout(1200);
 ok('404.html → / s #tym-… zachovaným',nav.includes(ORIGIN+'/#tym-'+odkaz.split('#tym-')[1]),nav.join(' → '));
 await m.fill('#num',CL);await m.fill('#pin','2846');await m.click('#regGo');await m.waitForTimeout(600);await m.fill('#pin2','2846');await m.click('#regGo');await m.waitForTimeout(1500);
 ok('člen: náhled týmu s dešifrovaným názvem',(await txt(m,'#tT'))==='Připojit se k týmu '+NAZEV+'?',await txt(m,'#tT'));
 await shot(m,'clen-nahled-390');
 await m.fill('#tJ','Člen Šťastný');await m.click('#tGo');await m.waitForTimeout(900);
 ok('člen připojen',((await txt(m,'#msg'))||'').includes('Jsi v týmu '+NAZEV),await txt(m,'#msg'));
 // #pichnout přes 404.html (čip s adresou na neexistující cestu)
 nav.length=0;await m.goto(ORIGIN+'/stara-cesta/#pichnout');await m.waitForTimeout(1500);
 ok('404.html → /#pichnout spustí měření',nav.includes(ORIGIN+'/#pichnout')&&await vidi(m,'#potvrz'),nav.join(' → ')+' | '+await txt(m,'#potvrz'));
 await shot(m,'clen-pichnuto-390');
 await m.waitForTimeout(5500);
 const vM=await viditelne(m);ok('appka: žádné staré jméno ve viditelném textu',!ZAKAZ.test(vM),(vM.match(new RegExp('.{0,40}('+ZAKAZ.source+').{0,40}','g'))||[]).join(' | '));
 // QR k čipu a nálepka
 await m.evaluate(()=>{const d=document.getElementById('more');if(d)d.open=true;document.getElementById('nalepka')?.scrollIntoView()});
 const viz=await m.evaluate(()=>{const s=document.getElementById('nalepka');return s&&!s.closest('[hidden]')});
 if(!viz){await m.click('#who').catch(()=>{});await m.waitForTimeout(500);await m.evaluate(()=>{const d=document.getElementById('more');if(d)d.open=true})}
 const qrA=dekoduj(await m.locator('#qr').screenshot());okQR('QR čipu v appce = https://pichacka.app/#pichnout',qrA,qrA==='https://pichacka.app/#pichnout',String(qrA));
 const [dq]=await Promise.all([m.waitForEvent('download'),m.click('#png')]);const qrPng=fs.readFileSync(await dq.path());
 fs.writeFileSync(OUT+'/stazeny-'+dq.suggestedFilename(),qrPng);
 ok('Stáhnout QR k tisku: pichacka-qr.png',dq.suggestedFilename()==='pichacka-qr.png',dq.suggestedFilename());
 okQR('stažený QR vede na pichacka.app',dekoduj(qrPng),dekoduj(qrPng)==='https://pichacka.app/#pichnout',String(dekoduj(qrPng)));
 const [dn]=await Promise.all([m.waitForEvent('download'),m.click('#pngNfc')]);const nal=fs.readFileSync(await dn.path());fs.writeFileSync(OUT+'/stazena-'+dn.suggestedFilename(),nal);
 ok('nálepka: pichacka-nalepka-cip.png',dn.suggestedFilename()==='pichacka-nalepka-cip.png',dn.suggestedFilename());
 if(PNG){const np=PNG.sync.read(nal);ok('nálepka: 60×80 mm @300 dpi (709×945)',Math.abs(np.width-709)<=2&&Math.abs(np.height-945)<=2,np.width+'×'+np.height)}else warn('nálepka: rozměr nekontrolován (chybí pngjs)');
 await shot(m,'clen-nalepka-sekce-390',true);

 // ── 3. všechny stránky × zařízení × režim: chyby, chybějící soubory, cizí domény, staré jméno ──
 const DEVS={'se1-320x568':{viewport:{width:320,height:568},isMobile:true,hasTouch:true},'iphone15':(({defaultBrowserType,...d})=>d)(devices['iPhone 15'])};
 historie(srv,CL,{dny:12,run:true});
 for(const [dev,d] of Object.entries(DEVS))for(const dark of [false,true]){
   const c=await kontext(b,srv,{dev:d,dark});const ls=await m.evaluate(()=>({...localStorage}));
   for(const [nazev,url] of [['app','/'],['sprava','/sprava/'],['provoz','/provoz/'],['404','/404.html']]){
     const p=await c.newPage();if(nazev==='app')await p.addInitScript(o=>{if(!localStorage.length)for(const[k,v]of Object.entries(o))localStorage.setItem(k,v)},ls);
     await p.goto(ORIGIN+url);await p.waitForTimeout(1200);
     const tag=`${nazev} ${dev} ${dark?'tmavý':'světlý'}`;
     const sw=await p.evaluate(()=>({sw:document.documentElement.scrollWidth,iw:innerWidth}));
     ok(tag+': bez vodorovného přetečení',sw.sw<=sw.iw,sw.sw+'>'+sw.iw);
     const v=await viditelne(p);ok(tag+': text bez starého jména',!ZAKAZ.test(v),(v.match(new RegExp('.{0,30}('+ZAKAZ.source+').{0,30}','g'))||[]).join(' | '));
     await shot(p,`${nazev}-${dev}-${dark?'tmavy':'svetly'}`,true);await p.close()}
   ok(`${dev} ${dark?'tmavý':'světlý'}: bez chyb JS`,!c.errs.length,c.errs.slice(0,4).join(' | '));
   ok(`${dev} ${dark?'tmavý':'světlý'}: všechny odkazované soubory existují`,!c.chybi.length,[...new Set(c.chybi)].join(', '));
   ok(`${dev} ${dark?'tmavý':'světlý'}: žádné požadavky na cizí domény`,!c.cizi.length,[...new Set(c.cizi)].join(', '));
   await c.close()}

 // ── 4. manifest a ikony ──
 const cI=await kontext(b,srv);const pi=await cI.newPage();await pi.goto(ORIGIN+'/');await pi.waitForTimeout(500);
 const man=await pi.evaluate(async()=>{const href=document.querySelector('link[rel=manifest]').href,j=await(await fetch(href)).json();
   const nacti=src=>new Promise(r=>{const i=new Image();i.onload=()=>r([i.naturalWidth,i.naturalHeight]);i.onerror=()=>r(null);i.src=new URL(src,href).href});
   const ik=[];for(const x of j.icons)ik.push({...x,real:await nacti(x.src)});
   const dalsi={};for(const s of ['/apple-touch-icon.png','/favicon.svg','/icon-192.png'])dalsi[s]=await nacti(s);
   const f=await fetch('/favicon.ico?neobejit-route');dalsi.ico={st:f.status,typ:f.headers.get('content-type'),bm:await createImageBitmap(await f.blob()).then(x=>[x.width,x.height]).catch(e=>String(e))};
   return{href,j,ik,dalsi}});
 ok('manifest: jméno Píchačka, id/scope/start_url /',man.j.name==='Píchačka'&&man.j.short_name==='Píchačka'&&man.j.id==='/'&&man.j.scope==='/'&&man.j.start_url==='/');
 for(const x of man.ik)ok(`ikona ${x.src} ${x.purpose}: načtená a ${x.sizes}`,x.real&&x.real.join('x')===x.sizes,JSON.stringify(x.real));
 ok('maskable ikona v manifestu',man.ik.some(x=>x.purpose==='maskable'));
 ok('favicon.ico: 200 a dekódovatelné',man.dalsi.ico.st===200&&Array.isArray(man.dalsi.ico.bm),JSON.stringify(man.dalsi.ico));delete man.dalsi.ico;
 for(const [s,r] of Object.entries(man.dalsi))ok('ikona '+s+' se načte',!!r,JSON.stringify(r));
 ok('apple-touch-icon 180×180',man.dalsi['/apple-touch-icon.png']&&man.dalsi['/apple-touch-icon.png'].join('x')==='180x180',JSON.stringify(man.dalsi['/apple-touch-icon.png']));
 // maskable: vše nepozaďové v bezpečné zóně (kruh 40 % od středu), pozadí plné (bez průhlednosti)
 if(PNG){const png=PNG.sync.read(fs.readFileSync(REPO+'/icon-maskable-512.png')),W=png.width,px=(x,y)=>png.data.slice((y*W+x)*4,(y*W+x)*4+4);
  const bg=px(2,2);let mimo=0,pruhl=0;
  for(let y=0;y<W;y+=2)for(let x=0;x<W;x+=2){const p=px(x,y);if(p[3]<255)pruhl++;const lisi=Math.abs(p[0]-bg[0])+Math.abs(p[1]-bg[1])+Math.abs(p[2]-bg[2])>40;
    if(lisi&&Math.hypot(x-W/2,y-W/2)>0.4*W)mimo++}
  ok('maskable: plné pozadí bez průhlednosti',pruhl===0,'průhledných '+pruhl);ok('maskable: logo v bezpečné zóně (r ≤ 40 %)',mimo===0,'pixelů mimo '+mimo);}
 if(PNG){const png=PNG.sync.read(fs.readFileSync(REPO+'/icon-512.png'));ok('icon-512 purpose any: rohy průhledné nebo plné (info)',true,'roh alfa '+png.data[3]);}
 await cI.close();

 // ── 5. service worker: instalace, FILES, offline start, push url ──
 const FILES=eval(fs.readFileSync(REPO+'/sw.js','utf8').match(/const FILES=(\[[\s\S]*?\]);\n/)[1].replace(/\]\.map\(f=>"fonts\/"\+f\+"-normal\.woff2"\)/,'].map(f=>"fonts/"+f+"-normal.woff2")'));
 ok('sw.js FILES: všechny soubory existují v repu',FILES.every(f=>fs.existsSync(REPO+'/'+(f==='./'?'index.html':f))),FILES.filter(f=>!fs.existsSync(REPO+'/'+(f==='./'?'index.html':f))).join(', '));
 const cW=await kontext(b,srv,{sw:true});await cW.grantPermissions(['notifications'],{origin:ORIGIN});
 const ls=await m.evaluate(()=>({...localStorage}));
 const w=await cW.newPage();await w.addInitScript(o=>{if(!localStorage.length)for(const[k,v]of Object.entries(o))localStorage.setItem(k,v)},ls);
 await w.goto(ORIGIN+'/');await w.evaluate(()=>navigator.serviceWorker.ready);await w.waitForTimeout(1500);
 const cache=await w.evaluate(async()=>{const k=await caches.keys(),c=await caches.open(k.find(x=>x.startsWith('pichacka-'))),r=await c.keys();return{k,urly:r.map(x=>new URL(x.url).pathname)}});
 ok('SW: cache pichacka-v*',cache.k.some(x=>/^pichacka-v\d+$/.test(x)),cache.k.join(','));
 const chybiC=FILES.map(f=>'/'+(f==='./'?'':f)).filter(f=>!cache.urly.includes(f));
 ok('SW: všechny FILES v cache',!chybiC.length,chybiC.join(', '));
 await w.reload();await w.waitForTimeout(1200);
 ok('SW: stránka pod kontrolou SW',await w.evaluate(()=>!!navigator.serviceWorker.controller));
 cW.offline=true;await w.reload();await w.waitForTimeout(1500);
 ok('offline: appka nastartuje z cache',await vidi(w,'#hero')&&(await txt(w,'h1'))==='Píchačka',await txt(w,'h1'));
 const stav=()=>w.evaluate(()=>{const d=Object.entries(localStorage).filter(([k])=>k.startsWith('pichacka-zaznamy-')).map(([,v])=>Object.values(JSON.parse(v)))[0]||[];return{n:d.length,bezi:d.filter(x=>x.end==null&&!x.del).length}});
 const pred=await stav();await w.waitForTimeout(2200);const tl=await txt(w,'#go');await w.click('#go');await w.waitForTimeout(1200);const po=await stav();
 ok('offline: velké tlačítko ('+tl+') se zapíše do telefonu',pred.bezi===1&&po.bezi===0,JSON.stringify([pred,po]));
 await w.waitForTimeout(2200);await w.click('#go');await w.waitForTimeout(1200);const po2=await stav();
 ok('offline: nové měření spuštěné bez signálu',po2.bezi===1&&po2.n===po.n+1,JSON.stringify(po2));
 await shot(w,'offline-pichnuto-390');
 const sp=await cW.newPage();let spOk=true;await sp.goto(ORIGIN+'/sprava/').catch(()=>{spOk=false});
 ok('offline: /sprava/ SW neobsluhuje (záměr)',!spOk||!(await sp.evaluate(()=>!!document.getElementById('num')).catch(()=>false)));await sp.close();
 cW.offline=false;
 // push → oznámení: url /#konec zůstane, #pichnout a cizí doména → /
 const [sw]=cW.serviceWorkers();
 if(await w.evaluate(()=>Notification.permission)!=='granted')warn('oznámení nepovolená (starý headless shell, spusť s CH=chromium): push se přeskočí');else{
 const push=async d=>sw.evaluate(async d=>{for(const n of await self.registration.getNotifications())n.close();
   const ev=new PushEvent('push',{data:JSON.stringify(d)});let p;ev.waitUntil=x=>{p=x};self.dispatchEvent(ev);await p;
   const n=(await self.registration.getNotifications())[0];return n&&{title:n.title,body:n.body,tag:n.tag,url:n.data&&n.data.url}},d);
 const n1=await push({title:'Pořád měříš?',body:'Od 7:32, už 10 h.',tag:'pichacka-konec',url:'/#konec'});
 ok('push: url /#konec → https://pichacka.app/#konec, tag pichacka-konec',n1&&n1.url==='https://pichacka.app/#konec'&&n1.tag==='pichacka-konec',JSON.stringify(n1));
 const n2=await push({title:'X',url:'/#pichnout'});ok('push: #pichnout se nepustí',n2&&n2.url==='https://pichacka.app/',JSON.stringify(n2));
 const n3=await push({title:'X',url:'https://lifepocket.app/pichacky/#konec'});ok('push: cizí doména → /',n3&&n3.url==='https://pichacka.app/',JSON.stringify(n3));
 const n4=await push({});ok('push bez dat: titulek Píchačka',n4&&n4.title==='Píchačka',JSON.stringify(n4));
 const n5=await push({title:'S',url:'/sprava/'});ok('push: /sprava/ zůstane',n5&&n5.url==='https://pichacka.app/sprava/',JSON.stringify(n5));
 // ťuknutí na oznámení s otevřenou appkou: zpráva {url:#konec} → panel Kdy jsi skončil?
 await w.goto(ORIGIN+'/');await w.waitForTimeout(1500);
 await w.evaluate(()=>document.querySelector('dialog[open]')?.close());
 await push({title:'Pořád měříš?',tag:'pichacka-konec',url:'/#konec'});
 await sw.evaluate(async()=>{const n=(await self.registration.getNotifications())[0];const ev=new NotificationEvent('notificationclick',{notification:n});let p;ev.waitUntil=x=>{p=x};self.dispatchEvent(ev);await p.catch(()=>{})});
 await w.waitForTimeout(1200);
 ok('ťuknutí na oznámení: otevřená appka ukáže „Kdy jsi skončil?“',await w.evaluate(()=>document.getElementById('konDlg')?.open),await txt(w,'#konP'));
 await shot(w,'konec-z-oznameni-390');}
 ok('SW kontext: bez chyb JS',!cW.errs.length,cW.errs.slice(0,3).join(' | '));
 await cW.close();
 ok('správa/člen: bez chyb JS',!cS.errs.length&&!cC.errs.length,[...cS.errs,...cC.errs].slice(0,4).join(' | '));
 ok('správa/člen: všechny soubory existují',!cS.chybi.length&&!cC.chybi.length,[...cS.chybi,...cC.chybi].join(', '));
 ok('správa/člen: žádné cizí domény',!cS.cizi.length&&!cC.cizi.length,[...cS.cizi,...cC.cizi].join(', '));
 await b.close();console.log('FAILS',L.fails,'WARNS',L.warns,'SHOTS',OUT);process.exit(L.fails?1:0)})().catch(e=>{console.error(e);process.exit(2)});
