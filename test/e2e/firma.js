// Tester: nezávislé scénáře „firma o 10 lidech“ nad soukromím od návrhu.
// Stránky ze souborů repa (page.route), API = skutečný functions/pichacky.js nad fake-firestore (lib.js z vesta).
const L=require('./lib.js');
const {chromium,fs,REPO,ORIGIN,ok,warn,shot,audit,judge}=L;
const {createPripominky}=require(REPO+'/functions/pichacky.js');
const Sifra=require(REPO+'/sifra.js');
const OUT=__dirname+'/shots';fs.mkdirSync(OUT,{recursive:true});
const snap=async(p,n,o={})=>{await p.waitForTimeout(o.wait??300);const f=OUT+'/'+n+'.png';await p.screenshot({path:f,fullPage:!!o.full});return f};
const txt=(p,s)=>p.evaluate(s=>{const e=document.querySelector(s);return e?e.textContent.trim().replace(/\s+/g,' '):null},s);
const vidi=(p,s)=>p.evaluate(s=>{const e=document.querySelector(s);return!!e&&!e.closest('[hidden]')&&e.getClientRects().length>0},s);
const W=ms=>new Promise(r=>setTimeout(r,ms));
const INFO=(...a)=>console.log('INFO',...a);

const srv=L.server();
const REQ=[];          // všechny požadavky ze všech kontextů
const CTX=[];
async function ctx(b,dev,o={}){const c=await L.ctx(b,dev,srv,o);CTX.push([o.name||dev,c]);
  c.on('request',r=>REQ.push({ctx:o.name||dev,url:r.url(),method:r.method(),post:r.postData()||'',headers:r.headers()}));
  await c.grantPermissions(['clipboard-read','clipboard-write'],{origin:ORIGIN}).catch(()=>{});
  return c}
async function goto(c,url){const p=await c.newPage();await p.goto(ORIGIN+url);await p.waitForTimeout(900);return p}
// registrace v Píchačce (stránka už otevřená)
async function registruj(p,cislo,pin){await p.fill('#num',cislo);await p.fill('#pin',pin);await p.click('#regGo');await p.waitForTimeout(700);
  if(await vidi(p,'#pin2')){await p.fill('#pin2',pin);await p.click('#regGo');await p.waitForTimeout(1500)}}

const SEF='777100200',SEF_PIN='1234',SEF_PIN6='482916',NAZEV='Úklidová služba Šťastný & syn';
const LIDI=[ // 10 lidí
  ['602111001','Božena Dvořáková'],['602111002','Řehoř Čížek'],['602111003','Ludmila Ťuková-Ňůrková'],
  ['602111004','Žofie 👩‍🔧 Přemyslovna Šťastná 🧹 Úklidová'],['602111005','<script>alert(1)</script>'],
  ['602111006','=HYPERLINK("x")'],['602111007','Pavel Novák'],['602111008','Jana Nováková'],['602111009','Ondřej Ěščřžýáíé'],['602111010','Karel Malý']];
const PIN_CLEN='5739';

(async()=>{const b=await chromium.launch();
try{
 // ========== 1. šéf na telefonu ==========
 const cS=await ctx(b,'iphone15',{name:'sef-telefon'});const s=await goto(cS,'/');
 await registruj(s,'+420 777 100 200',SEF_PIN);
 ok('šéf: profil v Píchačce',!!srv.db.dej('pichacky/'+L.pid(srv.db,SEF)));
 await s.goto(ORIGIN+'/sprava/');await s.waitForTimeout(1200);
 INFO('šéf správa po otevření: zaloz=',await vidi(s,'#zaloz'),'reg=',await vidi(s,'#reg'));
 if(await vidi(s,'#reg')){await s.fill('#num',SEF);await s.fill('#pin',SEF_PIN);await s.click('#regGo');await s.waitForTimeout(1200)}
 ok('šéf: správa nabídne založení týmu',await vidi(s,'#zaloz'));
 await s.fill('#zNazev',NAZEV);await s.fill('#zJmeno','Jiří Šťastný');await s.click('#zGo');await s.waitForTimeout(1200);
 ok('šéf: slabý PIN → obrazovka Delší PIN',await vidi(s,'#pinF'));
 await s.click('#pinKratsi');await s.fill('#pinStary',SEF_PIN);await s.fill('#pin1',SEF_PIN6);await s.fill('#pin2',SEF_PIN6);await s.click('#pinGo');await s.waitForTimeout(2000);
 ok('šéf: po změně PINu rovnou kód pro obnovu',await vidi(s,'#obnova'),await txt(s,'h2:not([hidden])'));
 const kod=await txt(s,'#obKod');ok('kód pro obnovu 11×5',/^([0-9A-Z]{5} ){10}[0-9A-Z]{5}$/.test(kod),kod);
 ok('Pokračovat zamčené, Zpět skryté',await s.evaluate(()=>document.getElementById('obDal').disabled)&&!(await vidi(s,'#zpet')));
 await snap(s,'01-sef-obnova-iphone15');await snap(s,'01b-sef-obnova-iphone15-full',{full:true});
 await s.click('#obKop');await s.waitForTimeout(300);
 const schranka=await s.evaluate(()=>navigator.clipboard.readText()).catch(e=>'ERR '+e.message);
 ok('Kopírovat: ve schránce kód',schranka.replace(/[- ]/g,'')===kod.replace(/ /g,''),schranka+' | msg: '+await txt(s,'#msg'));
 const [dl]=await Promise.all([s.waitForEvent('download'),s.click('#obSt')]);const sb=fs.readFileSync(await dl.path(),'utf8');
 ok('Stáhnout: .txt s kódem, názvem a návodem',sb.includes(kod.replace(/ /g,'-'))&&sb.includes(NAZEV)&&sb.includes('Zadat kód pro obnovu'),dl.suggestedFilename());
 INFO('soubor:',dl.suggestedFilename(),JSON.stringify(sb.slice(0,120)));
 // zkusit odejít bez potvrzení: zpět v prohlížeči
 await s.goBack().catch(()=>{});await s.waitForTimeout(600);
 INFO('po Zpět v prohlížeči bez potvrzení: obnova=',await vidi(s,'#obnova'),'prehled lidi=',await vidi(s,'#lidi'),'hash=',await s.evaluate(()=>location.hash));
 /* obrazovka kódu nahrazuje záznam historie: Zpět odejde ze správy, při návratu (bez potvrzení) je kód zpátky */
 if(!(await vidi(s,'#obnova'))){await s.goto(ORIGIN+'/sprava/');await s.waitForTimeout(1200);
   ok('Zpět neobejde kód pro obnovu: po návratu do správy je zpátky',await vidi(s,'#obnova')&&await vidi(s,'#obMamL'),'hash '+await s.evaluate(()=>location.hash))}
 // reload na obrazovce obnovy
 await s.reload();await s.waitForTimeout(1200);INFO('po obnovení stránky: obnova=',await vidi(s,'#obnova'),'checkbox vidět=',await vidi(s,'#obMamL'),'hash=',await s.evaluate(()=>location.hash));
 if(await vidi(s,'#obnova')&&await vidi(s,'#obMamL')){await s.check('#obMam');await s.click('#obDal');await s.waitForTimeout(800)}
 else {await s.goto(ORIGIN+'/sprava/#pridat');await s.waitForTimeout(1200)}
 ok('šéf: pozvánka s odkazem a QR',await vidi(s,'#link')&&await vidi(s,'#qr'));
 const odkaz=await txt(s,'#link');ok('odkaz #tym-KOD.KLIC',/^https:\/\/pichacka\.app\/#tym-[A-Z2-9]{8}\.[A-Za-z0-9_-]{43}$/.test(odkaz),odkaz);
 const KLIC=odkaz.split('.').pop(),KOD=odkaz.split('#tym-')[1].split('.')[0];
 ok('kód pro obnovu = klíč z odkazu',(await Sifra.zKodu(kod)).klic===KLIC);
 await snap(s,'02-sef-pozvanka-iphone15',{full:true});

 // ========== 2. 10 lidí přes odkaz (nejdřív odkaz, pak profil) ==========
 const cleni=[];
 for(let i=0;i<LIDI.length;i++){const [cislo,jmeno]=LIDI[i];
   const c=await ctx(b,i%2?'pixel7':'iphone15',{name:'clen'+(i+1)}),p=await c.newPage();
   await p.goto(odkaz);await p.waitForTimeout(800);
   if(i===0)ok('pozvánka před profilem: hláška o uložené pozvánce',(await txt(p,'#regP'))?.includes('Pozvánka do týmu je uložená'),await txt(p,'#regP'));
   if(i===1){ // zavře appku před registrací, otevře znovu bez odkazu
     ok('adresa po otevření odkazu bez klíče (replace)',!(await p.evaluate(()=>location.href)).includes(KLIC),await p.evaluate(()=>location.href));
     await p.goto(ORIGIN+'/');await p.waitForTimeout(800);
     INFO('člen 2 po znovuotevření bez odkazu, regP=',await txt(p,'#regP'));
   }
   await registruj(p,cislo,PIN_CLEN);
   const tT=await txt(p,'#tT');
   ok('člen '+(i+1)+': náhled s názvem týmu',tT==='Připojit se k týmu '+NAZEV+'?',tT);
   if(i===0){ok('náhled: jméno správce',(await txt(p,'#tS')).startsWith('Správce Jiří Šťastný uvidí'),await txt(p,'#tS'));await snap(p,'03-clen-nahled-iphone15')}
   await p.fill('#tJ',jmeno);await p.click('#tGo');await p.waitForTimeout(1000);
   const m=await txt(p,'#msg');ok('člen '+(i+1)+' připojen',m?.startsWith('Jsi v týmu '+NAZEV),m);
   cleni.push({c,p,cislo,jmeno});
 }
 const k4=await Sifra.zKodu(kod);
 // jméno 40 znaků s emoji: co se uložilo
 { const t=srv.db.dej('pichacky/_tymy/seznam/'+srv.db.dej('pichacky/'+L.pid(srv.db,LIDI[3][0])).tym);
   const j=await Sifra.desifruj(KLIC,t.clenove[L.pid(srv.db,LIDI[3][0])].jmeno,'jmeno',L.pid(srv.db,LIDI[3][0])); /* AAD: pseudonym člena */
   INFO('dlouhé jméno uložené jako:',JSON.stringify(j),[...j].length,'znaků',Buffer.byteLength(j),'B; zadané',[...LIDI[3][1]].length,'znaků');
   ok('dlouhé jméno s emoji: přijato (oříznuto nebo celé)',!!j);
 }

 // člověk jen s opsaným kódem
 { const c=await ctx(b,'pixel7',{name:'opsany-kod'}),p=await goto(c,'/');await registruj(p,'602111099',PIN_CLEN);
   await p.click('#who');await p.waitForTimeout(700);await p.click('#kodem');await p.fill('#kod',KOD.toLowerCase().replace(/(.{4})/,'$1 '));await p.click('#kodGo');await p.waitForTimeout(900);
   ok('opsaný kód (malá písmena, mezera): nestačí, hláška',(await txt(p,'#kodP'))?.startsWith('Samotný kód nestačí'),await txt(p,'#kodP'));
   await snap(p,'04-opsany-kod-pixel7');
   // vložený useknutý odkaz
   await p.fill('#kod',odkaz.slice(0,-5));await p.click('#kodGo');await p.waitForTimeout(700);
   ok('useknutý odkaz: „není celý“',(await txt(p,'#kodP'))?.includes('není celý'),await txt(p,'#kodP'));
 }

 // ========== 3. člen na druhém telefonu (stejné číslo) ==========
 { const [cislo,jmeno]=LIDI[0];const c=await ctx(b,'pixel7',{name:'clen1-druhy'}),p=await goto(c,'/');
   await registruj(p,cislo,PIN_CLEN);await p.click('#who');await p.waitForTimeout(900);
   const tp=await txt(p,'#tymP');ok('druhý telefon bez klíče: „Tvůj tým“, bez jmen',tp.startsWith('Tvůj tým')&&!tp.includes('Šťastný'),tp);
   await snap(p,'05-druhy-telefon-bez-klice-pixel7');
   // otevře pozvánku znovu → získá klíč?
   await p.goto(odkaz);await p.waitForTimeout(1200);INFO('druhý telefon po otevření odkazu: msg=',await txt(p,'#msg'));
   await p.click('#who').catch(()=>{});await p.waitForTimeout(900);const tp2=await txt(p,'#tymP');
   if(tp2.startsWith('Tvůj tým'))warn('druhý telefon: ani znovu otevřená pozvánka s klíčem nedoplní název týmu a jména správců (klíč z odkazu se při „už jsi v týmu“ zahodí)',tp2);
   else ok('druhý telefon: po odkazu název týmu',tp2.startsWith(NAZEV),tp2);
 }

 const D0=Date.now()-26*3600e3;
 for(let i=0;i<LIDI.length;i++){const [cislo]=LIDI[i];const k=(await srv.volej({a:'prihlas',cislo,pin:PIN_CLEN})).j.klic;const st=D0+i*60e3;
   await srv.volej({a:'sync',cislo,klic:k,od:null,zmeny:[{id:'rx'+i+'abcd',start:st,end:st+(7+i/10)*3600e3,est:false,del:false,u:st+8*3600e3}]})}
 // ========== 4. šéf na PC bez klíče ==========
 const cP=await ctx(b,'desktop-1280x800',{name:'sef-pc'});const pc=await goto(cP,'/sprava/');
 await pc.fill('#num',SEF);await pc.fill('#pin',SEF_PIN6);await pc.click('#regGo');await pc.waitForTimeout(1500);
 const lid0=await txt(pc,'#lidi');
 ok('PC bez klíče: Člen 1..11, žádné jméno',lid0.includes('Člen 1')&&lid0.includes('Člen 11')&&!lid0.includes('Člen 12')&&!LIDI.some(([,j])=>lid0.includes(j.slice(0,6))),lid0.slice(0,200));
 ok('PC bez klíče: banner',await vidi(pc,'#zamceno'));
 await snap(pc,'06-pc-bez-klice-1280',{full:true});
 // výkaz bez klíče
 await pc.click('#vykaz');await pc.waitForTimeout(300);
 { const [d]=await Promise.all([pc.waitForEvent('download'),pc.click('#csvSoucty')]);const csv=fs.readFileSync(await d.path(),'utf8');
   ok('výkaz bez klíče: Člen N, prázdný telefon, žádné číslo',csv.includes('"Člen 1"')&&!LIDI.some(([c])=>csv.includes(c)),csv.split('\r\n').slice(0,3).join(' / '));
   INFO('název souboru výkazu bez klíče:',d.suggestedFilename()) }
 await pc.keyboard.press('Escape');await pc.waitForTimeout(200);
 await pc.click('#zamceno');await pc.waitForTimeout(500);ok('banner → Zadat kód',await vidi(pc,'#obnovF'));
 const holy=kod.replace(/ /g,'');
 const zkus=async(v)=>{await pc.fill('#koKod',v);await pc.click('#koGo');await pc.waitForTimeout(500);return txt(pc,'#koErr')};
 // překlep (změna jednoho znaku)
 const prekl=holy.slice(0,20)+(holy[20]==='Z'?'Y':'Z')+holy.slice(21);
 ok('překlep v kódu pozná',(await zkus(prekl)).includes('překlep'),await txt(pc,'#koErr'));
 // prohozené dva sousední znaky
 const proh=holy.slice(0,7)+holy[8]+holy[7]+holy.slice(9);
 if(holy[7]!==holy[8])ok('prohozené sousední znaky pozná',(await zkus(proh)).includes('překlep'),await txt(pc,'#koErr'));
 ok('chybějící znak',(await zkus(holy.slice(1))).includes('55 znaků'));
 ok('znak navíc „U“ (není v abecedě)',(await zkus(holy.slice(0,54)+'U')).length>0,await txt(pc,'#koErr'));
 const cizi=await Sifra.kodObnovy(Sifra.novyKlic());
 ok('kód jiného týmu',(await zkus(cizi)).includes('jinému týmu'),await txt(pc,'#koErr'));
 await snap(pc,'07-pc-zadat-kod-chyba-1280');
 // malá písmena, mezery po skupinách, O místo 0, l místo 1
 const varianta=kod.toLowerCase().replace(/0/g,'o').replace(/1/g,'l');
 await zkus('  '+varianta+'  ');await pc.waitForTimeout(1200);
 const lid1=await txt(pc,'#lidi');
 ok('kód malými písmeny, s mezerami, o/l: jména odemčená',LIDI.every(([,j])=>lid1.includes(j.slice(0,8)))&&!(await vidi(pc,'#zamceno')),lid1.slice(0,300));
 ok('jméno <script> zobrazené jako text (bez XSS)',lid1.includes('<script>alert(1)</script>')&&!(await pc.evaluate(()=>window.__xss)));
 await snap(pc,'08-pc-odemceno-1280',{full:true});

 // ========== 5. rotace kódu pozvánky ==========
 await pc.goto(ORIGIN+'/sprava/#pridat');await pc.waitForTimeout(1000);
 await pc.click('#novyKod');await pc.waitForTimeout(300);
 const kAno=await pc.evaluate(()=>{const d=document.getElementById('dKod');return [...d.querySelectorAll('button')].map(x=>x.id+':'+x.textContent.trim())});INFO('dialog nového kódu:',kAno.join(', '));
 const btn=kAno.find(x=>!x.startsWith('kNe'))?.split(':')[0];await pc.click('#'+btn);await pc.waitForTimeout(1200);
 const odkaz2=await txt(pc,'#link');
 ok('rotace: nový odkaz má nový kód a stejný klíč',odkaz2!==odkaz&&odkaz2.endsWith('.'+KLIC),odkaz2);
 { const c=await ctx(b,'iphone15',{name:'po-rotaci-stary'}),p=await c.newPage();await p.goto(odkaz);await p.waitForTimeout(700);await registruj(p,'602111098',PIN_CLEN);
   ok('starý odkaz po rotaci: neplatí',(await txt(p,'#msg'))?.includes('už neplatí'),await txt(p,'#msg'));
   await p.goto(odkaz2);await p.waitForTimeout(1300);ok('nový odkaz: náhled s názvem',(await txt(p,'#tT'))==='Připojit se k týmu '+NAZEV+'?',await txt(p,'#tT'));
   await p.click('#tNe');await p.waitForTimeout(300);
 }

 // ========== 6. odchod a návrat člena ==========
 { const m=cleni[9];await m.p.click('#who');await m.p.waitForTimeout(800);await m.p.click('#opustit');await m.p.waitForTimeout(300);await m.p.click('#opravdu');await m.p.waitForTimeout(1000);
   ok('člen 10 odešel',(await txt(m.p,'#msg'))?.includes('Už nejsi v týmu '+NAZEV),await txt(m.p,'#msg'));
   await m.p.goto(odkaz2);await m.p.waitForTimeout(1300);
   ok('návrat: náhled s názvem',(await txt(m.p,'#tT'))==='Připojit se k týmu '+NAZEV+'?',await txt(m.p,'#tT'));
   await m.p.fill('#tJ','Karel Malý ml.');await m.p.click('#tGo');await m.p.waitForTimeout(1000);
   ok('návrat: připojen',(await txt(m.p,'#msg'))?.startsWith('Jsi v týmu'),await txt(m.p,'#msg'));
   await pc.goto(ORIGIN+'/sprava/');await pc.waitForTimeout(1300);
   ok('správa: vrácený člen s novým jménem',(await txt(pc,'#lidi')).includes('Karel Malý ml.'));
 }

 // ========== 7. offline píchání + sync ==========
 { const m=cleni[6];m.c.offline=true;await m.c.setOffline(true);await m.p.reload().catch(()=>{});await m.p.waitForTimeout(800);
   // bez sítě: stránka z cache nejde (serviceWorkers blokované) → simulujeme výpadek až po načtení
   await m.c.setOffline(false);m.c.offline=false;await m.p.goto(ORIGIN+'/');await m.p.waitForTimeout(1000);
   const pid7=L.pid(srv.db,m.cislo),pocet=()=>[...srv.db._docs.keys()].filter(k=>k.startsWith('pichacky/'+pid7+'/zaznamy/')).length,zaklad=pocet(); // už má jeden záznam z kroku 6
   m.c.offline=true;await m.c.setOffline(true);
   await m.p.click('#go');await m.p.waitForTimeout(1500);INFO('offline start: stav=',await txt(m.p,'#state'),'| cloud=',await txt(m.p,'#cloud'));
   const pred=pocet()-zaklad;
   ok('offline: na server nic nedošlo',pred===0,String(pred));
   await snap(m.p,'09-offline-pixel7');
   m.c.offline=false;await m.c.setOffline(false);await m.p.evaluate(()=>dispatchEvent(new Event('online')));await m.p.waitForTimeout(2500);
   const po=pocet()-zaklad;
   ok('po návratu sítě: záznam na serveru',po===1,String(po));
 }

 // ========== 8. záznamy, výkaz CSV ==========
 await pc.reload();await pc.waitForTimeout(1500);await pc.click('#vykaz');await pc.waitForTimeout(300);
 let csvS,csvD;
 { const [d]=await Promise.all([pc.waitForEvent('download'),pc.click('#csvSoucty')]);csvS=fs.readFileSync(await d.path(),'utf8');INFO('soubor:',d.suggestedFilename());
   const [d2]=await Promise.all([pc.waitForEvent('download'),pc.click('#csvDny')]);csvD=fs.readFileSync(await d2.path(),'utf8');}
 fs.writeFileSync(OUT+'/vykaz-soucty.csv',csvS);fs.writeFileSync(OUT+'/vykaz-dny.csv',csvD);
 for(const [cislo,jmeno] of LIDI.slice(0,9)){const radek=csvS.split('\r\n').find(r=>r.includes(cislo));
   ok('CSV součty: '+jmeno.slice(0,20)+' + telefon',!!radek&&(radek.includes(jmeno.replace(/"/g,'""'))||radek.includes("'"+jmeno.replace(/"/g,'""'))),radek)}
 ok('CSV: vzorec =HYPERLINK neutečený (apostrof)',csvS.includes('"\'=HYPERLINK(""x"")"'));
 ok('CSV: BOM pro Excel a diakritika',csvS.startsWith('\ufeff')&&csvS.includes('Řehoř Čížek'));
 ok('CSV po dnech: telefony',LIDI.slice(0,9).every(([c])=>csvD.includes('"'+c+'"')));
 await pc.keyboard.press('Escape');

 // ========== 9. poškozený a prohozený šifrový text ==========
 const tid=srv.db.dej('pichacky/'+L.pid(srv.db,SEF)).tym,tref='pichacky/_tymy/seznam/'+tid;
 const T=JSON.parse(JSON.stringify(srv.db.dej(tref)));
 const pa=L.pid(srv.db,LIDI[6][0]),pb=L.pid(srv.db,LIDI[7][0]),pc8=L.pid(srv.db,LIDI[8][0]);
 { const t2=JSON.parse(JSON.stringify(T));
   t2.clenove[pc8].jmeno=t2.clenove[pc8].jmeno.slice(0,-3)+(t2.clenove[pc8].jmeno.endsWith('AAA')?'BBB':'AAA'); // poškozený tag
   [t2.clenove[pa].jmeno,t2.clenove[pb].jmeno]=[t2.clenove[pb].jmeno,t2.clenove[pa].jmeno];        // prohozená jména
   [t2.clenove[pa].tel,t2.clenove[pb].tel]=[t2.clenove[pb].tel,t2.clenove[pa].tel];
   srv.db.poloz(tref,t2) }
 await pc.reload();await pc.waitForTimeout(1500);const lid2=await txt(pc,'#lidi');
 ok('poškozený šifrový text: stránka nespadla, ukáže Člen N',/Člen \d+/.test(lid2)&&!lid2.includes('Ondřej'),lid2.slice(0,400));
 const swapped=lid2.includes('Pavel Novák')&&lid2.includes('Jana Nováková');
 // u koho je „Pavel Novák“? podívej se na detail – hodiny Pavla jsou 7.6 h (i=6), Jany 7.7 h (i=7)
 const detail=await pc.evaluate(()=>[...document.querySelectorAll('#lidi a.kdo')].map(a=>a.textContent.replace(/\s+/g,' ').trim()));
 INFO('řádky přehledu po prohození:',detail.filter(x=>/Novák/.test(x)).join(' | '));
 /* AAD = druh + pseudonym člena: prohozený text se nedešifruje, místo jména Člen N */
 ok('prohozený šifrový text mezi dvěma členy se nedešifruje (Člen N, ne cizí jméno)',!lid2.includes('Pavel Novák')&&!lid2.includes('Jana Nováková'),detail.filter(x=>/Novák|Člen/.test(x)).join(' | '));
 await snap(pc,'10-pc-poskozene-prohozene-1280',{full:true});
 ok('poškozený text: bez chyb JS',!cP.errs.length,cP.errs.join('|'));
 srv.db.poloz(tref,T);

 // ========== 10. připomínka a ranní shrnutí ==========
 { const [cislo]=LIDI[1];const k=(await srv.volej({a:'prihlas',cislo,pin:PIN_CLEN})).j.klic;
   const SUB={endpoint:'https://fcm.googleapis.com/fcm/send/tester-xxxxxxxx',keys:{p256dh:'B'+'A'.repeat(86),auth:'A'.repeat(22)}};
   await srv.volej({a:'push-klic',cislo});const rp=await srv.volej({a:'push',cislo,klic:k,sub:SUB});INFO('push odběr:',rp.st);
   const kS=(await srv.volej({a:'prihlas',cislo:SEF,pin:SEF_PIN6})).j.klic;await srv.volej({a:'push',cislo:SEF,klic:kS,sub:{...SUB,endpoint:SUB.endpoint+'sef'}});
   const st=Date.now()-11*3600e3;await srv.volej({a:'sync',cislo,klic:k,od:null,zmeny:[{id:'dlouhe01',start:st,end:null,est:false,del:false,u:st}]});
   const posl=[];const pr=createPripominky(srv.db,{now:()=>Date.now(),posli:async(sub,zprava)=>{posl.push(zprava)}});
   const v=await pr();INFO('připomínky:',JSON.stringify(v),posl.map(x=>typeof x==='string'?x:JSON.stringify(x)).join(' || '));
   ok('připomínka po 11 h odešla',posl.length>=1);
   // ranní shrnutí: 7:05 Praha druhý den, měření bez konce > 14 h
   const zitra=new Date(Date.now()+86400e3);const t705=Date.parse(new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Prague',year:'numeric',month:'2-digit',day:'2-digit'}).format(zitra)+'T07:05:00+01:00');
   const posl2=[];const pr2=createPripominky(srv.db,{now:()=>t705,posli:async(sub,zprava)=>{posl2.push(zprava)}});const v2=await pr2();
   INFO('shrnutí:',JSON.stringify(v2),posl2.map(x=>typeof x==='string'?x:JSON.stringify(x)).join(' || '));
   ok('ranní shrnutí odešlo správci',posl2.length>=1);
   const vse=JSON.stringify([posl,posl2]);
   ok('připomínka/shrnutí bez jmen, čísel a názvu',![SEF,...LIDI.map(x=>x[0]),'Řehoř','Šťastný',NAZEV,'Čížek'].some(x=>vse.includes(x)),vse.slice(0,300));
 }

 // ========== 11. provoz ==========
 { const c=await ctx(b,'iphone15',{name:'provoz'}),p=await goto(c,'/provoz/');
   await p.fill('#num',SEF);await p.fill('#pin',SEF_PIN6);await p.click('#regGo');await p.waitForTimeout(1500);
   const id=await txt(p,'#neId');ok('provoz 403: ukáže ID účtu',/^ID tohoto účtu pro dokument _provoz: p_[a-z2-7]{26}$/.test(id||''),id);
   await snap(p,'11-provoz-403-iphone15');
   srv.db.poloz('pichacky/_provoz',{cisla:[id.split(': ')[1]]});
   await p.click('#neJine');await p.waitForTimeout(400);await p.fill('#num',SEF);await p.fill('#pin',SEF_PIN6);await p.click('#regGo');await p.waitForTimeout(1500);
   const d=await p.evaluate(()=>document.getElementById('data')?.innerText||'');
   ok('provoz s _provoz: data, Tým XXXX, žádná jména',/Tým [A-Z0-9]{4}/.test(d)&&![NAZEV,'Šťastný','Dvořáková','Řehoř',SEF].some(x=>d.includes(x)),d.slice(0,250).replace(/\n/g,' / '));
   const zkr=await p.evaluate(()=>{const e=[...document.querySelectorAll('#data *')].find(x=>/zkrácený/.test(x.textContent)&&!x.children.length);return e?{t:e.textContent,vid:!e.closest('[hidden]')&&e.getClientRects().length>0}:null});
   ok('provoz: hláška „zkrácený“ při 12 lidech skrytá',!zkr||!zkr.vid,JSON.stringify(zkr));
   await snap(p,'12-provoz-iphone15',{full:true});
   // telefonní číslo v _provoz už nefunguje
   srv.db.poloz('pichacky/_provoz',{cisla:[SEF]});const kS=(await srv.volej({a:'prihlas',cislo:SEF,pin:SEF_PIN6})).j.klic;
   ok('provoz: číslo místo ID v _provoz = 403',(await srv.volej({a:'provoz',cislo:SEF,klic:kS})).st===403);
   srv.db.poloz('pichacky/_provoz',{cisla:[L.pid(srv.db,SEF)]}); // zpátky pseudonym (číslo by jinak našla kontrola DB na konci)
 }

 // ========== 12. smazání profilu člena a šéfa ==========
 { const m=cleni[4];await m.p.goto(ORIGIN+'/');await m.p.waitForTimeout(800);await m.p.click('#who');await m.p.waitForTimeout(800);await m.p.click('#smazat');await m.p.waitForTimeout(300);
   await m.p.fill('#smPin',PIN_CLEN);await m.p.click('#smGo');await m.p.waitForTimeout(1500);
   ok('člen 5 smazal profil',(await txt(m.p,'#regP'))?.includes('je smazaný'),await txt(m.p,'#regP'));
   const pidx=L.pid(srv.db,m.cislo);ok('profil člena 5 v DB pryč',!srv.db.dej('pichacky/'+pidx)&&![...srv.db._docs.keys()].some(k=>k.startsWith('pichacky/'+pidx+'/')));
   const ls=await m.p.evaluate(()=>Object.keys(localStorage));INFO('localStorage po smazání profilu:',ls.join(','));
   if(ls.some(k=>k.startsWith('pichacka-tk-')))warn('po smazání profilu zůstává v telefonu klíč týmu pichacka-tk-<tid>',ls.join(','));
   const t=srv.db.dej(tref).clenove[pidx];INFO('člen 5 v týmu po smazání:',JSON.stringify(t&&{do:t.do,jmeno:!!t.jmeno,tel:!!t.tel}));
   if(t&&t.jmeno)warn('smazaný profil: zašifrované jméno a telefon zůstávají v týmu (bývalý člen)','do='+t.do);
   // šéf jako poslední správce
   await s.goto(ORIGIN+'/');await s.waitForTimeout(800);
   if(await vidi(s,'#reg')){await registruj(s,SEF,SEF_PIN6)}
   await s.click('#who');await s.waitForTimeout(800);await s.click('#smazat');await s.waitForTimeout(300);await s.fill('#smPin',SEF_PIN6);await s.click('#smGo');await s.waitForTimeout(1500);
   ok('šéf (poslední správce) nesmaže profil, hláška',(await txt(s,'#smP'))?.includes('poslední správce'),await txt(s,'#smP')+' | regP '+await txt(s,'#regP'));
   await snap(s,'13-sef-smazani-posledni-iphone15',{full:true});
 }

 // ========== 13. bezpečnost: DB a požadavky ==========
 const tajne=[[SEF,'tel šéfa'],[NAZEV,'název'],['Šťastný','jméno šéfa'],[KLIC,'klíč týmu'],[holy,'kód obnovy'],[kod.split(' ')[3],'skupina kódu obnovy'],[SEF_PIN6,'PIN šéfa'],
   ...LIDI.flatMap(([c,j])=>[[c,'tel '+c],[j.slice(0,8),'jméno '+j.slice(0,8)]])];
 const dbDump=[...srv.db._docs].map(([k,v])=>k+' '+JSON.stringify(v.data)).join('\n');fs.writeFileSync(OUT+'/db-dump.txt',dbDump);
 const vDB=tajne.filter(([x])=>dbDump.includes(x));ok('celá DB bez tel./jmen/názvu/klíče/kódu/PINu',!vDB.length,vDB.map(x=>x[1]).join(', '));
 ok('DB: PIN „'+PIN_CLEN+'“ jako hodnota nikde',!dbDump.includes('"'+PIN_CLEN+'"'));
 const api=REQ.filter(r=>r.url.includes('cloudfunctions.net'));
 const mimo=[...new Set(REQ.filter(r=>!r.url.startsWith(ORIGIN)&&!r.url.includes('cloudfunctions.net')&&!r.url.startsWith('data:')&&!r.url.startsWith('blob:')).map(r=>r.url))];
 ok('žádné požadavky mimo pichacka.app a funkci',!mimo.length,mimo.join(' '));
 const unik=[];
 for(const r of api){let j;try{j=JSON.parse(r.post)}catch{j={}};const bez={...j};delete bez.cislo;delete bez.pin;delete bez.stary;const s2=JSON.stringify(bez)+r.url;
   for(const [x,n] of tajne)if(s2.includes(x))unik.push(n+' v '+j.a);
   if(r.headers.referer&&r.headers.referer.includes('#'))unik.push('fragment v Referer '+r.headers.referer)}
 ok('požadavky na server: kromě cislo/pin nic čitelného, klíč ani kód nikde',!unik.length,[...new Set(unik)].join('; '));
 const ref=[...new Set(api.map(r=>r.headers.referer||'(žádný)'))];INFO('Referer na funkci:',ref.join(' '));
 const vUrl=REQ.filter(r=>r.url.includes(KLIC)&&!r.url.startsWith(ORIGIN+'/#'));ok('klíč v žádné URL požadavku',!vUrl.length,vUrl.map(r=>r.url).join(' '));
 // čísla v požadavcích jen v poli cislo
 const akceS=[...new Set(api.map(r=>{try{return JSON.parse(r.post).a}catch{return'?'}}))];INFO('akce volané klienty:',akceS.join(','));

 for(const [n,c] of CTX)ok(n+' bez chyb JS',!c.errs.length,c.errs.join(' | '));
}catch(e){console.error('VÝJIMKA',e);ok('scénář doběhl',false,e.message)}
 await b.close();console.log('FAILS',L.fails,'WARNS',L.warns);process.exit(L.fails?1:0)})();
