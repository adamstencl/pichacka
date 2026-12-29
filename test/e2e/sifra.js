// E2E soukromí: šéf založí tým → kód pro obnovu → pozvánka s klíčem → 2 členové → správa ukazuje jména
// → nová správa bez klíče ukazuje Člen 1/2/3 → zadání kódu (nejdřív s překlepem) → jména. Server = skutečný pichacky.js nad fake DB.
const {chromium}=require('playwright');const fs=require('fs');const path=require('path');
const {REPO,ORIGIN,TEST_PEPR,API}=require('./lib.js'), OUT=__dirname+'/shots';fs.mkdirSync(OUT,{recursive:true});
const {createHandler}=require(REPO+'/functions/pichacky.js');
const {FakeFirestore,DOC_ID}=require(REPO+'/functions/test/fake-firestore.js');
const MIME={html:'text/html',js:'text/javascript',woff2:'font/woff2',png:'image/png',webmanifest:'application/manifest+json'};
let fails=0;const ok=(n,c,i='')=>{if(!c)fails++;console.log((c?'PASS ':'FAIL ')+n+(i?' | '+i:''))};
const db=new FakeFirestore();const h=createHandler(db,{now:()=>Date.now(),docId:DOC_ID,pepr:TEST_PEPR,novyVapid:()=>({publicKey:'v',privateKey:'s'})});
const volej=async b=>{const o={};await h({method:'POST',body:b,headers:{'content-type':'application/json'}},{status(c){o.st=c;return this},json(j){o.j=j;return this}});return o};
const pozadavky=[];
async function ctx(b,{w=390,hh=844}={}){
  const c=await b.newContext({viewport:{width:w,height:hh},serviceWorkers:'block',locale:'cs-CZ',timezoneId:'Europe/Prague',acceptDownloads:true});c.errs=[];
  await c.route(ORIGIN+'/**',r=>{let p=new URL(r.request().url()).pathname;if(p.endsWith('/'))p+='index.html';const f=REPO+p;
    if(!fs.existsSync(f))return r.fulfill({status:404,body:''});r.fulfill({status:200,contentType:MIME[path.extname(f).slice(1)]||'application/octet-stream',body:fs.readFileSync(f)})});
  await c.route(API,async r=>{const body=r.request().postData()||'{}';pozadavky.push(body);
    const x=await volej(JSON.parse(body));r.fulfill({status:x.st,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify(x.j)})});
  c.on('page',pg=>{pg.on('pageerror',e=>c.errs.push(e.message));pg.on('console',m=>{if(m.type()==='error'&&!/status of 4\d\d|Failed to load/.test(m.text()))c.errs.push(m.text())})});
  return c}
const txt=(p,s)=>p.evaluate(s=>{const e=document.querySelector(s);return e?(e.hidden?'[hidden] ':'')+e.textContent.trim().replace(/\s+/g,' '):null},s);
const vidi=(p,s)=>p.evaluate(s=>{const e=document.querySelector(s);return!!e&&!e.closest('[hidden]')&&e.getClientRects().length>0},s);

(async()=>{const b=await chromium.launch();
 const SEF='777000111', B='777000222', C='777000333', D='777000444', NAZEV='Úklid Novák s.r.o.';
 // šéf má profil s PINem na 6 číslic (Píchačka), správu otevře v prohlížeči
 ok('profil šéfa',(await volej({a:'zaloz',cislo:SEF,pin:'123456'})).st===200);
 const cA=await ctx(b,{w:1280,hh:900}),a=await cA.newPage();await a.goto(ORIGIN+'/sprava/');await a.waitForTimeout(500);
 await a.fill('#num','+420 777 000 111');await a.fill('#pin','123456');await a.click('#regGo');await a.waitForTimeout(800);
 ok('správa: bez týmu ukáže založení',await vidi(a,'#zaloz'));
 await a.fill('#zNazev',NAZEV);await a.fill('#zJmeno','Šéf Novák');await a.click('#zGo');await a.waitForTimeout(1200);
 ok('po založení obrazovka Kód pro obnovu',await vidi(a,'#obnova'),await txt(a,'#obT'));
 const kod=(await txt(a,'#obKod'));ok('kód má 11 skupin po 5',/^([0-9A-Z]{5} ){10}[0-9A-Z]{5}$/.test(kod),kod);
 ok('text o šifrování',(await txt(a,'#obnova')).includes('My je přečíst nemůžeme.'));
 ok('Pokračovat zamčené bez potvrzení, Zpět skryté',await a.evaluate(()=>document.getElementById('obDal').disabled&&document.getElementById('zpet').hidden));
 const [dl]=await Promise.all([a.waitForEvent('download'),a.click('#obSt')]);const soubor=fs.readFileSync(await dl.path(),'utf8');
 ok('stažený .txt obsahuje kód',dl.suggestedFilename().endsWith('.txt')&&soubor.includes(kod.replace(/ /g,'-')),dl.suggestedFilename());
 await a.screenshot({path:OUT+'/1-obnova-1280.png'});
 await a.check('#obMam');await a.click('#obDal');await a.waitForTimeout(500);
 ok('po potvrzení pozvánka',await vidi(a,'#pozvanka'));
 const odkaz=await txt(a,'#link');ok('odkaz nese kód i klíč ve fragmentu',/^https:\/\/pichacka\.app\/#tym-[A-Z2-9]{8}\.[A-Za-z0-9_-]{43}$/.test(odkaz),odkaz);
 ok('QR viditelný',await vidi(a,'#qr'));
 const kodTymu=odkaz.split('#tym-')[1].split('.')[0];

 // dva členové přes odkaz (telefon), třetí jen s opsaným kódem
 const clen=async(cislo,jmeno,hash)=>{const c=await ctx(b),p=await c.newPage();await p.goto(ORIGIN+'/'+hash);await p.waitForTimeout(700);
   await p.fill('#num',cislo);await p.fill('#pin','1234');await p.click('#regGo');await p.waitForTimeout(600);
   await p.fill('#pin2','1234');await p.click('#regGo');await p.waitForTimeout(1500);return{c,p}};
 const m1=await clen(B,'Božena Dvořáková','#tym-'+odkaz.split('#tym-')[1]);
 ok('člen 1: náhled dešifruje název týmu',(await txt(m1.p,'#tT'))==='Připojit se k týmu '+NAZEV+'?',await txt(m1.p,'#tT'));
 ok('člen 1: náhled dešifruje jméno správce',(await txt(m1.p,'#tS')).startsWith('Správce Šéf Novák uvidí'),await txt(m1.p,'#tS'));
 await m1.p.screenshot({path:OUT+'/2-clen-nahled-390.png'});
 await m1.p.fill('#tJ','Božena Dvořáková');await m1.p.click('#tGo');await m1.p.waitForTimeout(800);
 ok('člen 1 připojen',(await txt(m1.p,'#msg'))?.includes('Jsi v týmu '+NAZEV),await txt(m1.p,'#msg'));
 await m1.p.click('#who');await m1.p.waitForTimeout(800);
 ok('člen 1: účet ukáže název týmu',(await txt(m1.p,'#tymP b'))===NAZEV,await txt(m1.p,'#tymP'));
 const m2=await clen(C,'Cyril Malý','#tym-'+odkaz.split('#tym-')[1]);
 await m2.p.fill('#tJ','Cyril Malý');await m2.p.click('#tGo');await m2.p.waitForTimeout(800);
 ok('člen 2 připojen',(await txt(m2.p,'#msg'))?.includes('Jsi v týmu'));
 const m3=await clen(D,'Dan','');
 await m3.p.click('#who');await m3.p.waitForTimeout(700);await m3.p.click('#kodem');await m3.p.fill('#kod',kodTymu);await m3.p.click('#kodGo');await m3.p.waitForTimeout(900);
 ok('opsaný kód bez klíče: srozumitelná hláška, nepřipojí',(await txt(m3.p,'#kodP')).startsWith('Samotný kód nestačí')&&!(await vidi(m3.p,'#tym')),await txt(m3.p,'#kodP'));
 await m3.p.fill('#kod',odkaz);await m3.p.click('#kodGo');await m3.p.waitForTimeout(900);
 ok('vložený celý odkaz do pole kódu: nabídne připojení',(await txt(m3.p,'#tT'))==='Připojit se k týmu '+NAZEV+'?',await txt(m3.p,'#tT'));
 await m3.p.fill('#tJ','Dan Tichý');await m3.p.click('#tGo');await m3.p.waitForTimeout(800);
 // starý odkaz s poškozeným klíčem
 const cX=await ctx(b),x=await cX.newPage();await x.goto(ORIGIN+'/#tym-'+kodTymu+'.'+'A'.repeat(43));await x.waitForTimeout(500);
 await x.fill('#num','777000555');await x.fill('#pin','1234');await x.click('#regGo');await x.waitForTimeout(600);await x.fill('#pin2','1234');await x.click('#regGo');await x.waitForTimeout(1500);
 ok('cizí/poškozený klíč v odkazu: kontrola nesedí → „Odkaz není celý“',(await txt(x,'#msg'))?.includes('není celý'),await txt(x,'#msg'));

 // správa A: jména
 await a.goto(ORIGIN+'/sprava/');await a.waitForTimeout(1200);
 const lidi=await txt(a,'#lidi');
 ok('správa s klíčem: jména členů',['Šéf Novák','Božena Dvořáková','Cyril Malý','Dan Tichý'].every(j=>lidi.includes(j)),lidi);
 ok('správa s klíčem: název týmu v hlavičce',(await txt(a,'#nazev'))===NAZEV);
 ok('banner zašifrovaných jmen skrytý',!(await vidi(a,'#zamceno')));
 await a.click('#who');await a.waitForTimeout(400);
 ok('účet: Zobrazit kód pro obnovu',await vidi(a,'#ukaKod')&&!(await vidi(a,'#zadKod')));
 await a.click('#ukaKod');await a.waitForTimeout(500);
 ok('Zobrazit kód: stejný kód, bez povinného potvrzení',(await txt(a,'#obKod'))===kod&&!(await vidi(a,'#obMamL'))&&await vidi(a,'#zpet'));

 // výkaz: sloupec Telefon místo čísla
 await a.goto(ORIGIN+'/sprava/');await a.waitForTimeout(900);
 const kB=(await volej({a:'prihlas',cislo:B,pin:'1234'})).j.klic,st=Date.now()-3*3600e3;
 await volej({a:'sync',cislo:B,klic:kB,od:null,zmeny:[{id:'vykaz1',start:st,end:st+2*3600e3,est:false,del:false,u:st+2*3600e3}]});
 await a.reload();await a.waitForTimeout(1000);await a.click('#vykaz');await a.waitForTimeout(300);
 const [dv]=await Promise.all([a.waitForEvent('download'),a.click('#csvSoucty')]);const csv=fs.readFileSync(await dv.path(),'utf8');
 ok('výkaz CSV: sloupec Telefon s dešifrovaným číslem',csv.includes('"Telefon"')&&csv.includes('"Božena Dvořáková";"'+B+'"'),csv.split('\r\n').slice(0,3).join(' / '));
 await a.keyboard.press('Escape');
 // databáze ani požadavky nemají jména ani čísla
 const vse=[...db._docs].map(([k,v])=>k+JSON.stringify(v.data)).join('\n');
 for(const s of [SEF,B,C,D,'Božena','Cyril','Dan Tichý','Šéf','Novák',NAZEV])ok('DB bez „'+s+'“',!vse.includes(s));
 const poslane=pozadavky.join('\n');
 for(const s of ['Božena','Cyril','Novák',NAZEV])ok('na server nešlo „'+s+'“ čitelně',!poslane.includes(s));
 ok('klíč týmu nešel na server',!poslane.includes(odkaz.split('.').pop()));

 // nové zařízení správy bez klíče
 const cN=await ctx(b,{w:390,hh:844}),n=await cN.newPage();await n.goto(ORIGIN+'/sprava/');await n.waitForTimeout(500);
 await n.fill('#num',SEF);await n.fill('#pin','123456');await n.click('#regGo');await n.waitForTimeout(1200);
 const lidiN=await txt(n,'#lidi');
 ok('bez klíče: Člen 1–4',['Člen 1','Člen 2','Člen 3','Člen 4'].every(j=>lidiN.includes(j))&&!lidiN.includes('Božena'),lidiN);
 ok('bez klíče: výrazný banner',await vidi(n,'#zamceno'),await txt(n,'#zamceno'));
 ok('bez klíče: hlavička bez názvu',(await txt(n,'#nazev'))==='Správa docházky');
 await n.screenshot({path:OUT+'/3-sprava-bez-klice-390.png',fullPage:true});
 // pořadí Člen N stálé (podle od, pak id): po obnově stejné
 await n.reload();await n.waitForTimeout(1200);ok('Člen N stabilní po obnovení',(await txt(n,'#lidi'))===lidiN);
 // pozvánka bez klíče jen odkáže na kód
 await n.click('#pridat');await n.waitForTimeout(400);ok('pozvánka bez klíče: místo odkazu výzva ke kódu',await vidi(n,'#pBez')&&!(await vidi(n,'#poslat'))&&!(await vidi(n,'#qr')));
 await n.click('#pBezKod');await n.waitForTimeout(400);
 ok('zadání kódu: obrazovka',await vidi(n,'#obnovF'));
 const s=kod.replace(/ /g,''),spatny=s.slice(0,10)+(s[10]==='A'?'B':'A')+s.slice(11);
 await n.fill('#koKod',spatny);await n.click('#koGo');await n.waitForTimeout(300);
 ok('překlep v kódu se pozná',(await txt(n,'#koErr')).includes('překlep'),await txt(n,'#koErr'));
 await n.fill('#koKod','ABC');await n.click('#koGo');await n.waitForTimeout(200);ok('krátký kód',(await txt(n,'#koErr')).includes('55 znaků'));
 await n.fill('#koKod',kod.toLowerCase());await n.click('#koGo');await n.waitForTimeout(1200);
 const lidiN2=await txt(n,'#lidi');
 ok('po zadání kódu jména',['Šéf Novák','Božena Dvořáková','Cyril Malý','Dan Tichý'].every(j=>lidiN2.includes(j))&&!(await vidi(n,'#zamceno')),lidiN2);
 ok('hláška Jména jsou odemčená',(await txt(n,'#msg'))==='Jména jsou odemčená.');
 // detail člověka a úprava jména (šifruje se)
 await n.click('#lidi a.kdo >> text=Božena Dvořáková');await n.waitForTimeout(400);
 await n.click('#upravClena');await n.waitForTimeout(300);
 ok('úprava člověka ukáže telefon',(await txt(n,'#cP')).startsWith('Telefon '+B),await txt(n,'#cP'));
 await n.fill('#cJmeno','Božena Dvořáková-Malá');await n.click('#cSave');await n.waitForTimeout(1000);
 const vse2=[...db._docs].map(([k,v])=>k+JSON.stringify(v.data)).join('\n');
 ok('přejmenování uložené jen šifrovaně',!vse2.includes('Malá'));
 await n.goto(ORIGIN+'/sprava/');await n.waitForTimeout(1000);ok('nové jméno vidět',(await txt(n,'#lidi')).includes('Božena Dvořáková-Malá'));
 // člen: účet u telefonu bez klíče (smazaný) ukáže „Tvůj tým“
 await m2.p.evaluate(()=>{for(const k of Object.keys(localStorage))if(k.startsWith('pichacka-tk-'))localStorage.removeItem(k)});
 await m2.p.reload();await m2.p.waitForTimeout(800);await m2.p.click('#who');await m2.p.waitForTimeout(800);
 ok('člen bez klíče: „Tvůj tým“',(await txt(m2.p,'#tymP b'))==='Tvůj tým',await txt(m2.p,'#tymP'));
 // provoz: bez jmen
 const id=(await volej({a:'moje-id',cislo:SEF,klic:(await volej({a:'prihlas',cislo:SEF,pin:'123456'})).j.klic})).j.id;
 const cP=await ctx(b,{w:390,hh:844}),pv=await cP.newPage();await pv.goto(ORIGIN+'/provoz/');await pv.waitForTimeout(500);
 await pv.fill('#num',SEF);await pv.fill('#pin','123456');await pv.click('#regGo');await pv.waitForTimeout(1200);
 ok('provoz bez _provoz: 403 a ukáže ID účtu',(await txt(pv,'#neId'))==='ID tohoto účtu pro dokument _provoz: '+id,await txt(pv,'#neId'));
 db.poloz('pichacky/_provoz',{cisla:[id]});
 await pv.click('#neJine');await pv.waitForTimeout(400);await pv.fill('#pin','123456');await pv.click('#regGo');await pv.waitForTimeout(1200);
 const prov=await txt(pv,'#data');
 ok('provoz: tým pod kódem, žádná jména',/Tým [A-Z0-9]{4}/.test(prov)&&!['Novák','Božena','Cyril','Úklid'].some(j=>prov.includes(j)),prov.slice(0,300));
 await pv.screenshot({path:OUT+'/4-provoz-390.png',fullPage:true});

 for(const [nm,c] of [['správa A',cA],['člen 1',m1.c],['člen 2',m2.c],['člen 3',m3.c],['správa N',cN],['provoz',cP]])ok(nm+' bez chyb JS',!c.errs.length,c.errs.join('|'));
 await b.close();console.log('FAILS',fails);process.exit(fails?1:0)})().catch(e=>{console.error(e);process.exit(1)});
