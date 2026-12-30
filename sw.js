// Píchačka: nejdřív z telefonu (rychlý start i bez signálu), na pozadí se stáhne novější verze.
// Scope "/". Správa (/sprava/), provoz (/provoz/) a stránka O aplikaci (/o-aplikaci/) service worker nepoužívají: jejich stránky ani soubory, které načítají,
// se tu neobsluhují (jdou rovnou na síť), ať správce vidí vždy aktuální verzi. Při změně souborů appky zvednout CACHE.
const PRE='pichacka-', CACHE=PRE+'v2';
const FILES=["./", "config.js", "qrcode.js", "sifra.js", "manifest.webmanifest", "icon-192.png", "icon-512.png",
  ...["barlow-latin-400", "barlow-latin-ext-400", "barlow-latin-600", "barlow-latin-ext-600", "barlow-latin-700", "barlow-latin-ext-700",
    "barlow-condensed-latin-600", "barlow-condensed-latin-ext-600", "barlow-condensed-latin-700", "barlow-condensed-latin-ext-700"].map(f=>"fonts/"+f+"-normal.woff2")];
// stránky mimo appku: jejich navigace ani soubory načtené z nich (podle referreru) cache nepoužívají
const MIMO=/^\/(sprava|provoz|o-aplikaci)(\/|$)/;
const mimo=r=>{try{return MIMO.test(new URL(r.url).pathname)||!!r.referrer&&MIMO.test(new URL(r.referrer).pathname)}catch{return false}};
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES.map(u=>new Request(u,{cache:'no-cache'})))))});
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith(PRE)&&x!==CACHE).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
  const url=e.request.url.split(/[?#]/)[0], doma=self.registration.scope;
  if(e.request.method!=='GET'||!url.startsWith(doma)||mimo(e.request))return;
  // stránka má v cache jediný klíč i s parametry v adrese; ostatní soubory otevřené přímo ji nesmí přepsat
  const key=e.request.mode==='navigate'&&(url===doma||url===doma+'index.html')?doma:e.request;
  const net=fetch(e.request.url,{cache:'no-cache'}).then(async r=>{if(r.ok)await(await caches.open(CACHE)).put(key,r.clone());return r});
  e.waitUntil(net.catch(()=>{}));
  e.respondWith(caches.open(CACHE).then(c=>c.match(key)).then(hit=>hit||net));
});
// připomínka ze serveru (Web Push): {title, body, tag, url}; adresa jen appka (/) nebo správa (/sprava/), nikdy #pichnout (nesmí nic píchnout)
const CESTY=/^\/(sprava\/)?(index\.html)?$/;
self.addEventListener('push',e=>{
  let d={};try{d=e.data?e.data.json()||{}:{}}catch{}
  let u=null;try{u=typeof d.url==='string'?new URL(d.url,self.location.origin):null}catch{}
  u=u&&u.origin===self.location.origin&&CESTY.test(u.pathname)&&u.hash!=='#pichnout'?u.href:new URL('/',self.location.origin).href;
  e.waitUntil(self.registration.showNotification(typeof d.title==='string'&&d.title||'Píchačka',{body:typeof d.body==='string'?d.body:'',tag:typeof d.tag==='string'&&d.tag||'pichacka-push',
    data:{url:u},icon:'icon-192.png',badge:'icon-192.png',lang:'cs'}));
});
// ťuknutí na oznámení otevře appku (nebo data.url z připomínky) bez #pichnout, nic tedy nepíchne. Otevřené okno téže stránky
// (stejná cesta; začátek adresy nestačí, "/" je předponou i "/sprava/") se jen zaměří a o #konec se dozví zprávou
self.addEventListener('notificationclick',e=>{
  const doma=self.registration.scope,cil=e.notification.data&&e.notification.data.url||doma,koren=cil.split('#')[0],otevri=()=>self.clients.openWindow(cil);
  e.notification.close();
  e.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(a=>{
    const okno=a.find(c=>c.url.split(/[?#]/)[0]===koren);
    if(!okno)return otevri();
    if(cil!==koren)okno.postMessage({url:cil});
    return okno.focus().catch(otevri);
  }));
});
