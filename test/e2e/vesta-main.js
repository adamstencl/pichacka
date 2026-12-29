// Píchačka (telefon): rozložení a karty na mobilech, světlý/tmavý, výřez, zoom textu 200 %
// node main.js [zařízení,...] [--zoom] [--dsf2 jen vybrané]
const L=require('./lib.js');const {ok,warn,H,D,MIN}=L;
const args=process.argv.slice(2);const devs=(args.find(a=>!a.startsWith('--'))||'se1-320x568,se2-375x667,iphone15,pixel7,android-360x640,landscape-844x390,tablet-768x1024').split(',');
const ZOOM=args.includes('--zoom'),ONLY=process.env.ONLY;
const DLOUHY='Úklidová a údržbářská společnost Novák & Dvořáková s.r.o. – pobočka Brno-Královo Pole';
async function srvPro({run=false,kon=false,lost=null,team=true,ext=false}={}){const s=L.server();s.nastav(Date.now()-60*D);const k=await L.profil(s,'12');
  if(team){await L.profil(s,'31');L.tym(s,'tym1',{nazev:DLOUHY,kod:'ABCDEFGH',spravci:['31'],clenove:{'31':{jmeno:'Jaroslava Nováková-Dvořáková',od:L.mesic1(),do:null},'12':{jmeno:'Přemysl Šťastný-Žluťoučký',od:L.mesic1(),do:null}}})}
  else{await L.profil(s,'31');L.tym(s,'tym2',{nazev:DLOUHY,kod:'ABCDEFGH',spravci:['31'],clenove:{'31':{jmeno:'Jaroslava Nováková-Dvořáková',od:L.mesic1(),do:null}}})}
  L.historie(s,'12',{dny:25,run,lost,split:[2,3,5,8]});
  if(kon)L.zaznam(s,'12','kon',Date.now()-11*H,null);
  s.real();return{s,k}}
const lsFor=(k,s)=>{const z=s.db.dejVsechny('pichacky/'+L.pid(s.db,'12')+'/zaznamy');const loc={};for(const [pth,r] of Object.entries(z)){const id=pth.split('/').pop();loc[id]={start:r.start,end:r.end,est:r.est,u:r.u,z:r.u,o:r.start+','+(r.end??'')+','+(r.est?1:0)}}
  return{'pichacka-tk-tym1':L.KLIC,'pichacka-cislo':'12','pichacka-klic-12':k,'pichacka-jak':'1','pichacka-zaznamy-12':JSON.stringify(loc)}};
const STATES=[
 ['nemeri',{},async p=>{}],
 ['nemeri-dole',{},async p=>{await p.evaluate(()=>scrollTo(0,document.body.scrollHeight))}],
 ['meri',{run:true},async p=>{}],
 ['potvrzeni-start',{hash:'#pichnout'},async p=>{await p.waitForTimeout(300)},'#potvrz','#hotovo'],
 ['potvrzeni-konec',{run:true,hash:'#pichnout'},async p=>{await p.waitForTimeout(300)},'#potvrz','#hotovo'],
 ['potvrzeni-uz',{hash:'#pichnout'},async p=>{await p.waitForTimeout(400);await p.evaluate(()=>{location.hash='';});await p.waitForTimeout(100);await p.evaluate(()=>{location.hash='#pichnout'});await p.waitForTimeout(700)},'#potvrz','#hotovo'],
 ['potvrzeni-odhad',{lost:1,hash:'#pichnout'},async p=>{await p.waitForTimeout(300)},'#potvrz','#pE'],
 ['chyba-zapisu',{},async p=>{await p.evaluate(()=>{const o=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k.startsWith('pichacka-zaznamy'))throw Error('x');return o.call(this,k,v)}});await p.click('#go');await p.waitForTimeout(500)}],
 ['offline-ceka',{offline:true},async(p,c)=>{await p.click('#go');await p.waitForTimeout(2500)}],
 ['oprava',{},async p=>{await p.click('#days .st');await p.waitForTimeout(400)},'#dlg','#cancel'],
 ['kondlg',{kon:true},async p=>{await p.waitForTimeout(600)},'#konDlg','#konNe'],
 ['jak',{},async p=>{await p.click('#jak');await p.waitForTimeout(400)},'#jakDlg','#jakOk'],
 ['ucet',{},async p=>{await p.click('#who');await p.waitForTimeout(700)}],
 ['ucet-smazani',{},async p=>{await p.click('#who');await p.waitForTimeout(600);await p.click('#smazat');await p.waitForTimeout(300);await p.evaluate(()=>scrollTo(0,document.body.scrollHeight))}],
 ['tym-pozvanka',{team:false,hash:'#tym-ABCDEFGH.'+L.KLIC},async p=>{await p.waitForTimeout(800)}],
 ['pin-prihlaseni',{nols:true},async p=>{}],
 ['qr-nalepka',{},async p=>{await p.click('#more summary');await p.waitForTimeout(300);await p.evaluate(()=>document.getElementById('more').scrollIntoView())}],
];
(async()=>{const b=await L.chromium.launch();
 for(const dev of devs)for(const dark of[false,true])for(const [st,o,fn,dlg,close] of STATES){
  if(ONLY&&!st.startsWith(ONLY))continue;
  if(ZOOM&&dark)continue;
  const land=dev.startsWith('landscape');const notch=dev==='iphone15'?L.NOTCH.portrait:land?L.NOTCH.landscape:null;
  const tag=`[${dev}${dark?' tmavý':''}${ZOOM?' zoom200':''}] ${st}`;
  const {s,k}=await srvPro(o);const c=await L.ctx(b,dev,s,{dark,notch});
  try{const p=await L.open(c,'/',o.nols?{}:lsFor(k,s),o.hash||'');
    if(o.offline){c.offline=true}
    if(ZOOM)await L.textZoom(p,2);
    await fn(p,c);
    const a=await L.audit(p,{notch});L.judge(tag,a,{skipClip:[/#now /,/qr/],skipOverlap:[/#days li.* ⟂ /]});
    if(dlg){const f=await L.dialogFit(p,dlg,close,notch?notch.bottom:0);ok(tag+' dialog '+dlg+' otevřený, vejde se/dá se scrollovat a zavřít',f.open&&(f.fits||f.scrollable)&&(!f.close||f.close.vis),JSON.stringify(f))}
    if(['nemeri','meri'].includes(st)){const g=await p.evaluate(()=>{scrollTo(0,0);const r=document.getElementById('go').getBoundingClientRect();return{top:Math.round(r.top),bottom:Math.round(r.bottom),h:Math.round(r.height),ih:innerHeight}});
      ok(tag+' hlavní tlačítko '+(st==='meri'?'Skončit':'Začít')+' celé vidět bez scrollu',g.top>=0&&g.bottom<=g.ih,JSON.stringify(g))}
    if(st==='nemeri'&&!ZOOM){const f=await p.evaluate(async()=>{await document.fonts.ready;const fam=[...document.fonts].filter(f=>f.status==='loaded').map(f=>f.family.replace(/"/g,'')+' '+f.weight);
      return{c600:document.fonts.check('600 16px "Barlow Condensed"'),c700:document.fonts.check('700 16px "Barlow Condensed"'),b400:document.fonts.check('400 16px Barlow'),b700:document.fonts.check('700 16px Barlow'),loaded:[...new Set(fam)],
        goFont:getComputedStyle(document.getElementById('go')).fontFamily,nowFont:getComputedStyle(document.getElementById('now')).fontFamily}});
      ok(tag+' písma načtená (Barlow + Condensed)',f.c600&&f.b400&&f.loaded.some(x=>/Condensed/.test(x))&&f.loaded.some(x=>/^Barlow \d/.test(x)),JSON.stringify(f));
      if(dev==='se1-320x568'&&!dark)ok('požadavky na písma jdou na /fonts/ a nic 404',c.fontReq.length>0&&c.fontReq.every(x=>L.fs.existsSync(L.REPO+x)),c.fontReq.join(','))}
    if(st==='kondlg'){const g=await p.evaluate(()=>{const d=document.getElementById('konDlg'),r=d.getBoundingClientRect();return{bottom:Math.round(r.bottom),ih:innerHeight,pb:getComputedStyle(d).paddingBottom}});ok(tag+' #konDlg přilepený dole, padding pro home indikátor',g.bottom<=g.ih,JSON.stringify(g))}
    const nm=`m-${dev}${dark?'-tmavy':''}${ZOOM?'-zoom':''}-${st}`;await L.shot(p,nm,{wait:100});
    if(['nemeri','meri','ucet','pin-prihlaseni'].includes(st)&&!dark)await L.shot(p,nm+'-full',{full:true,wait:50});
    ok(tag+' bez chyb JS',!c.errs.length,c.errs.join('|'));
  }catch(e){ok(tag+' běh',false,e.message.split('\n')[0])}
  await c.close()}
 await b.close();console.log('FAILS',L.fails,'WARNS',L.warns);process.exit(L.fails?1:0)})().catch(e=>{console.error(e);process.exit(1)});
