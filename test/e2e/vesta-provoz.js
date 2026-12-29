// Přehled provozu: přihlášení, 403/412, 0/1/30 lidí v práci, 50 firem, dlouhé názvy; tabulka → karty pod 640 px
const L=require('./lib.js');const {ok,warn,H,D,MIN}=L;
const args=process.argv.slice(2);const devs=(args.find(a=>!a.startsWith('--'))||'se1-320x568,iphone15,pixel7,android-360x640,landscape-844x390,tablet-768x1024,desktop-1280x800').split(',');
const ZOOM=args.includes('--zoom'),ONLY=process.env.ONLY;
const FIRMY=['Úklidová a údržbářská společnost Novák & Dvořáková s.r.o.','Čisto Brno','Instalatéři Bureš – havarijní služba nonstop Olomoucký kraj','Domovník','Klempířství a pokrývačství Hora a synové, v.o.s.'];
const JMENA=['Přemysl Šťastný-Žluťoučký','Jaroslava Nováková-Dvořáková','Dobroslav Kazimír Vondráček-Přibyslavský','Iva Malá','Ondřej Řehoř','Božena Ďurišová'];
async function srvProvoz({firem=5,vPraci=0,dlouho=0,slabyPin=false,mimo=false}){const s=L.server();let t=Date.now()-90*D;const step=()=>{t+=H;s.nastav(t)};step();
  await L.profil(s,'777000111',slabyPin?'1234':'123456');
  s.db.poloz('pichacky/_provoz',{cisla:mimo?['999']:[L.pid(s.db,'777000111')]});
  let cislo=100,running=0;
  for(let f=0;f<firem;f++){const cl={},n=f<5?[11,8,6,3,2][f]:2+(f%4);const sp=[];
    for(let i=0;i<n;i++){const c=String(cislo++);if((cislo%9)===0)step();cl[c]={jmeno:JMENA[(f+i)%JMENA.length]+(f>=5?' '+f:''),od:L.mesic1(),do:null};if(i===0&&f!==3)sp.push(c)}
    const nazev=f<5?FIRMY[f]:(f%7===0?'Firma s hodně dlouhým názvem pro test zalamování číslo '+f:'Firma '+f+' s.r.o.');
    L.tym(s,'tym'+String(f).padStart(2,'0'),{nazev:nazev.slice(0,60),kod:'KOD'+String(f).padStart(5,'0'),spravci:sp,clenove:cl});
    for(const c of Object.keys(cl)){const last=f===4?Date.now()-9*D:Date.now()-((f*7)%50)*MIN-3*H;L.zaznam(s,c,'x1',last-8*H,last);
      if(running<vPraci){running++;L.zaznam(s,c,'run',running<=dlouho?Date.now()-15*H:Date.now()-(running%9+1)*29*MIN,null)}}}
  s.real();return s}
const login=async p=>{await p.fill('#num','777000111');await p.fill('#pin',p._pin||'123456');await p.click('#regGo');await p.waitForTimeout(1500)};
const STATES=[
 ['prihlaseni',{},async p=>{}],
 ['403',{mimo:true},async p=>{await login(p)}],
 ['412',{slabyPin:true},async p=>{p._pin='1234';await login(p)}],
 ['0-v-praci',{firem:5,vPraci:0},async p=>{await login(p)}],
 ['1-v-praci',{firem:5,vPraci:1},async p=>{await login(p)}],
 ['30-v-praci',{firem:5,vPraci:30,dlouho:3},async p=>{await login(p)}],
 ['50-firem',{firem:50,vPraci:30,dlouho:2},async p=>{await login(p)}],
 ['50-firem-tabulka',{firem:50,vPraci:30,dlouho:2},async p=>{await login(p);await p.evaluate(()=>document.getElementById('firmyS').scrollIntoView())}],
];
(async()=>{const b=await L.chromium.launch();
 for(const dev of devs)for(const dark of[false,true])for(const [st,o,fn] of STATES){
  if(ONLY&&!st.startsWith(ONLY))continue;if(ZOOM&&dark)continue;
  const land=dev.startsWith('landscape');const notch=dev==='iphone15'?L.NOTCH.portrait:land?L.NOTCH.landscape:null;
  const tag=`[provoz ${dev}${dark?' tmavý':''}${ZOOM?' zoom200':''}] ${st}`;
  const s=await srvProvoz(o);const c=await L.ctx(b,dev,s,{dark,notch});
  try{const p=await L.open(c,'/provoz/');
    if(ZOOM)await L.textZoom(p,2);
    await fn(p);
    const info=await p.evaluate(()=>({v:document.getElementById('vPraci')?.textContent,data:!document.getElementById('data').hidden,ne:document.getElementById('neP')?.textContent,regP:document.getElementById('regP').textContent,
      rows:document.querySelectorAll('#firmy tr').length,lidi:document.querySelectorAll('#lidi .firma').length,
      karty:(()=>{const tr=document.querySelector('#firmy tr');return tr?getComputedStyle(tr).display:null})(),thead:(()=>{const t=document.querySelector('thead');return t?getComputedStyle(t).display+'/'+t.getBoundingClientRect().height:null})()}));
    if(st==='403')ok(tag+' 403 hláška',/nemá přístup/.test(info.ne||''),JSON.stringify(info));
    if(st==='412')ok(tag+' 412 hláška',/6 číslic/.test((info.ne||'')+info.regP),JSON.stringify(info));
    if(/v-praci|firem/.test(st)){ok(tag+' data se ukázala',info.data,JSON.stringify(info));
      const w=(await p.evaluate(()=>innerWidth));
      if(w<=640)ok(tag+' tabulka firem jako karty (≤640 px)',info.karty&&info.karty!=='table-row'&&!/^table-header-group\/[1-9]/.test(info.thead||''),JSON.stringify(info));
      else ok(tag+' tabulka firem jako tabulka (>640 px)',info.karty==='table-row',JSON.stringify(info));
      if(st==='50-firem')ok(tag+' 50 řádků firem',info.rows===50,'rows='+info.rows)}
    const a=await L.audit(p,{notch});L.judge(tag,a,{targets:dev!=='desktop-1280x800'});
    const nm=`p-${dev}${dark?'-tmavy':''}${ZOOM?'-zoom':''}-${st}`;await L.shot(p,nm,{wait:100});
    if(['30-v-praci','50-firem','1-v-praci'].includes(st)&&!dark)await L.shot(p,nm+'-full',{full:true,wait:50});
    ok(tag+' bez chyb JS',!c.errs.length,c.errs.join('|'));
  }catch(e){ok(tag+' běh',false,e.message.split('\n')[0])}
  await c.close()}
 await b.close();console.log('FAILS',L.fails,'WARNS',L.warns);process.exit(L.fails?1:0)})().catch(e=>{console.error(e);process.exit(1)});
