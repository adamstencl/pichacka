// Správa docházky: přehled lidí (karty), banner bez konce, detail, dialogy; mobil až desktop, světlý/tmavý, zoom
const L=require('./lib.js');const {ok,warn,H,D,MIN}=L;
const args=process.argv.slice(2);const devs=(args.find(a=>!a.startsWith('--'))||'se1-320x568,iphone15,pixel7,android-360x640,landscape-844x390,tablet-768x1024,desktop-1280x800').split(',');
const ZOOM=args.includes('--zoom'),ONLY=process.env.ONLY;
const JM=['Adam Štencl','Jaroslava Nováková-Dvořáková','Přemysl Šťastný-Žluťoučký Nejdelšíjménovtýmu','Petr Svoboda','Ludmila Křížová','Ondřej Řehoř','Zdeněk Černý','Božena Ďurišová','Václav Hříbal','Eliška Úlehlová','Dobroslav Kazimír Vondráček-Přibyslavský','Iva Malá'];
async function srvSprava(){const s=L.server();s.nastav(Date.now()-60*D);const cl={};
  for(let i=0;i<JM.length;i++){const c=String(12+i*7);s.nastav(Date.now()-60*D+i*H);await L.profil(s,c);cl[c]={jmeno:JM[i],od:L.mesic1(),do:null}}
  const cs=Object.keys(cl);
  L.tym(s,'tym1',{nazev:'Úklidová a údržbářská společnost Novák & Dvořáková s.r.o. – Brno',kod:'ABCDEFGH',spravci:[cs[0],cs[1]],clenove:cl});
  cs.forEach((c,i)=>L.historie(s,c,{dny:22,run:i%3===0,lost:i===1?1:i===5?4:null,split:i===2?[1,2,3,5,6,7,8,9]:[]}));
  s.real();return{s,cs:cs.map(c=>L.pid(s.db,c))}}
const login=async p=>{await p.fill('#num','12');await p.fill('#pin','123456');await p.click('#regGo');await p.waitForTimeout(1200)};
const STATES=[
 ['prihlaseni',async p=>{}],
 ['prehled',async p=>{await login(p)}],
 ['prehled-dole',async p=>{await login(p);await p.evaluate(()=>scrollTo(0,document.body.scrollHeight))}],
 ['banner-klik',async p=>{await login(p);await p.click('#bezKonce');await p.waitForTimeout(700)}],
 ['detail',async (p,cs)=>{await login(p);await p.click(`#lidi a[data-c="${cs[2]}"]`);await p.waitForTimeout(900)}],
 ['detail-bezkonce',async (p,cs)=>{await login(p);await p.click(`#lidi a[data-c="${cs[1]}"]`);await p.waitForTimeout(900)}],
 ['dlg-oprava',async (p,cs)=>{await login(p);await p.click(`#lidi a[data-c="${cs[2]}"]`);await p.waitForTimeout(900);await p.click('#dny button.st');await p.waitForTimeout(500)},'#dlg','#cancel'],
 ['dlg-novy',async (p,cs)=>{await login(p);await p.click(`#lidi a[data-c="${cs[2]}"]`);await p.waitForTimeout(900);await p.click('#novy');await p.waitForTimeout(500)},'#dlg','#cancel'],
 ['dlg-clen',async (p,cs)=>{await login(p);await p.click(`#lidi a[data-c="${cs[2]}"]`);await p.waitForTimeout(900);await p.click('#upravClena');await p.waitForTimeout(500)},'#dClen','button[type=button]'],
 ['dlg-vykaz',async p=>{await login(p);await p.click('#vykaz');await p.waitForTimeout(500)},'#dVykaz','#vZav'],
 ['pozvanka',async p=>{await login(p);await p.click('#pridat');await p.waitForTimeout(800)}],
 ['dlg-kod',async p=>{await login(p);await p.click('#pridat');await p.waitForTimeout(800);await p.click('#novyKod');await p.waitForTimeout(400)},'#dKod','#kNe'],
 ['ucet',async p=>{await login(p);await p.click('#who');await p.waitForTimeout(500)}],
 ['obnova',async p=>{await login(p);await p.click('#who');await p.waitForTimeout(500);await p.click('#ukaKod');await p.waitForTimeout(600)}],
 ['bezklice-prehled',async p=>{await p.evaluate(()=>localStorage.removeItem('pichacka-tk-tym1'));await login(p)}],
 ['bezklice-zadat',async p=>{await p.evaluate(()=>localStorage.removeItem('pichacka-tk-tym1'));await login(p);await p.click('#zamceno');await p.waitForTimeout(500);await p.fill('#koKod','abc');await p.click('#koGo');await p.waitForTimeout(300)}],
 ['bezklice-pozvanka',async p=>{await p.evaluate(()=>localStorage.removeItem('pichacka-tk-tym1'));await login(p);await p.click('#pridat');await p.waitForTimeout(600)}],
];
// Známá výjimka: lepivá časová osa (#osa, position:sticky) po odscrollování leží přes seznam lidí záměrně, není to chyba rozložení
const OSA=[/div#osa ⟂ ul#lidi /];
(async()=>{const b=await L.chromium.launch();
 for(const dev of devs)for(const dark of[false,true])for(const [st,fn,dlg,close] of STATES){
  if(ONLY&&!st.startsWith(ONLY))continue;if(ZOOM&&dark)continue;
  const land=dev.startsWith('landscape');const notch=dev==='iphone15'?L.NOTCH.portrait:land?L.NOTCH.landscape:null;
  const tag=`[správa ${dev}${dark?' tmavý':''}${ZOOM?' zoom200':''}] ${st}`;
  const {s,cs}=await srvSprava();const c=await L.ctx(b,dev,s,{dark,notch});
  try{const p=await L.open(c,'/sprava/',{'pichacka-tk-tym1':L.KLIC});
    if(ZOOM)await L.textZoom(p,2);
    await fn(p,cs);
    if(st==='prehled'){const n=await p.$$eval('#lidi li',x=>x.length);ok(tag+' 12 lidí v přehledu',n===12,'li='+n);
      ok(tag+' banner bez konce vidět',await p.$eval('#bezKonce',e=>!e.hidden&&e.getClientRects().length>0&&e.textContent),'');}
    const a=await L.audit(p,{notch});L.judge(tag,a,{targets:dev!=='desktop-1280x800',skipOverlap:OSA});
    if(dlg){const f=await L.dialogFit(p,dlg,close,notch?notch.bottom:0);ok(tag+' dialog '+dlg+' vejde se/scroll a zavřít',f.open&&(f.fits||f.scrollable)&&(!f.close||f.close.vis),JSON.stringify(f))}
    const nm=`s-${dev}${dark?'-tmavy':''}${ZOOM?'-zoom':''}-${st}`;await L.shot(p,nm,{wait:100});
    if(['prehled','detail'].includes(st)&&!dark)await L.shot(p,nm+'-full',{full:true,wait:50});
    ok(tag+' bez chyb JS',!c.errs.length,c.errs.join('|'));
  }catch(e){ok(tag+' běh',false,e.message.split('\n')[0])}
  await c.close()}
 await b.close();console.log('FAILS',L.fails,'WARNS',L.warns);process.exit(L.fails?1:0)})().catch(e=>{console.error(e);process.exit(1)});
