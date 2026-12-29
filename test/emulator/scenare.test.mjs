// Scénáře více uživatelů proti skutečné funkci `pichacky` v emulátoru (HTTP) a emulátoru Firestore.
// Každý scénář začíná s prázdnou databází a končí kontrolou, že v ní není čitelné číslo, jméno, název ani PIN.
// Spuštění: bash test/emulator/run.sh (projekt demo-pichacka, bez ostrých dat)
import {test, before, beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {volej, pripraveno, vycisti, dej, celaDb, db, pid, Clovek, Telefon, lide, zalozTym, pripoj, prehled, provozovatel,
  nalezySoukromi, createPripominky, mesicPraha, Sifra, MIN, HOD} from './lib.mjs';

// Jména s diakritikou a znaky, které by v databázi šly snadno najít
const JMENA = ['Božena Dvořáková', 'Řehoř Čížek', 'Ludmila Ťuková', 'Žofie Šťastná', 'Ondřej Ěščřžý', 'Pavel Nováček', 'Jana Kubíčková',
  'Karel Malý-Úlehla', 'Věra Hůlková', 'Dušan Ďurovič'];
const SUB = (i, host = 'fcm.googleapis.com') => ({endpoint: `https://${host}/fcm/send/odber-${i}-xxxxxxxxxxxx`,
  keys: {p256dh: 'B' + 'A'.repeat(86), auth: 'A'.repeat(22)}});

// Konec každého scénáře: celá DB bez osobních údajů
async function bezUdaju(lidi, navic = []) {
  const {nalez, dokumentu} = await nalezySoukromi({cisla: lidi.map((c) => c.cislo), jmena: [...lidi.map((c) => c.jmeno), ...navic],
    piny: [...new Set(lidi.map((c) => c.pin))]});
  assert.ok(dokumentu > 0, 'databáze není prázdná');
  assert.deepEqual(nalez, [], 'čitelné osobní údaje v databázi');
}

before(pripraveno);
beforeEach(vycisti);

// ── 1. firma: šéf + 10 lidí ──
async function firma(nazev = 'Úklidová služba Šťastný & syn', zaklad = 602300100) {
  const sef = new Clovek(String(zaklad - 100), '482916', 'Jiří Šťastný'), lidi = lide(zaklad, JMENA);
  // registrace během schůzky: všichni naráz (souběžné transakce nad brzdou zakládání)
  const reg = await Promise.allSettled([sef, ...lidi].map((c) => c.zaloz()));
  assert.deepEqual(reg.filter((x) => x.status === 'rejected').map((x) => String(x.reason)), [], 'všech 11 profilů založeno');
  const tym = await zalozTym(sef, nazev);
  assert.match(tym.odkaz, /^https:\/\/pichacka\.app\/#tym-[A-HJKMNP-Z2-9]{8}\.[A-Za-z0-9_-]{43}$/);
  // připojení přes odkaz, taky souběžně
  const p = await Promise.all(lidi.map((c) => pripoj(c, tym.odkaz)));
  assert.deepEqual(p.map((x) => [x.krok, x.st]), lidi.map(() => ['pripoj', 200]));
  assert.ok(p.every((x) => x.nazev === nazev), 'náhled dešifruje název týmu');
  return {sef, lidi, tym, nazev};
}

test('1: firma – šéf + 10 lidí: registrace naráz, pozvánka, připojení, píchání, přehled', async () => {
  const {sef, lidi, tym, nazev} = await firma();
  // píchání: všichni začnou (souběžně), tři hned skončí
  const ted = Date.now();
  const zac = await Promise.all(lidi.map((c, i) => c.tel.pipni(ted - 3 * HOD + i * MIN)));
  assert.ok(zac.every((x) => x.r.st === 200 && !x.konec));
  const kon = await Promise.all(lidi.slice(0, 3).map((c) => c.tel.pipni(Date.now())));
  assert.ok(kon.every((x) => x.r.st === 200 && x.konec));
  // druhé načtení téhož konce (NFC čte dvakrát): beze změny, žádný nový řádek
  assert.equal((await lidi[0].tel.sync([...lidi[0].tel.radky.values()].map((x) => ({...x, z: x.u})))).st, 200);
  const pr = await prehled(tym.sprava, tym.klic);
  assert.equal(pr.st, 200);
  assert.equal(pr.j.nazevCist, nazev);
  assert.equal(pr.j.clenove.length, 11);
  assert.deepEqual(pr.j.clenove.map((m) => m.jmenoCist).sort(), [sef, ...lidi].map((c) => c.jmeno).sort(), 'správa přečte jména');
  assert.deepEqual(pr.j.clenove.map((m) => m.telCist).sort(), [sef, ...lidi].map((c) => c.cislo).sort(), 'i telefony do výkazu');
  const bezi = pr.j.clenove.filter((m) => m.radky.some((r) => r.end === null)).length;
  assert.equal(bezi, 7, '7 lidí je v práci');
  assert.deepEqual(pr.j.clenove.map((m) => m.poradi).sort((a, b) => a - b), [...Array(11)].map((_, i) => i + 1), 'stálé pořadí přidání');
  // pseudonymy v odpovědi sedí s nezávislým výpočtem (stejný pepř jako secret funkce)
  assert.deepEqual(pr.j.clenove.map((m) => m.id).sort(), [sef, ...lidi].map((c) => c.id).sort());
  // člen vidí svůj tým a jen sebe
  const t = await lidi[4].tel.volej('tym');
  assert.equal(t.st, 200);
  assert.equal(t.j.tym.spravce, false);
  assert.equal((await lidi[4].tel.volej('tym-prehled', {mesic: mesicPraha()})).st, 403, 'člen přehled týmu nevidí');
  await bezUdaju([sef, ...lidi], [nazev]);
});

// ── 2. dva telefony jednoho člověka ──
test('2: dva telefony jednoho člověka – vice, souběžné píchání, souběžné ukončení', async () => {
  const c = new Clovek('777300100', '5937', 'Martina Dvojitá');
  const a = await c.zaloz();
  assert.equal((await a.sync()).j.vice, false, 'jeden telefon');
  const b = await c.prihlas();
  assert.ok(b instanceof Telefon);
  assert.equal((await a.sync()).j.vice, true, 'telefon A pozná druhé zařízení');
  assert.equal((await b.sync()).j.vice, true);
  // oba pípnou naráz (různá id, jako dvě zařízení bez spojení se sebou)
  const t = Date.now() - 2 * HOD;
  const [ra, rb] = await Promise.all([a.pipni(t), b.pipni(t + 1)]);
  assert.equal(ra.r.st, 200);
  assert.equal(rb.r.st, 200);
  await a.sync(); await b.sync();
  const otevrene = (tel) => [...tel.radky.values()].filter((x) => !x.del && x.end === null);
  assert.equal(otevrene(a).length, 2, 'po synchronizaci vidí oba začátky (známé omezení: jeden se smaže ručně)');
  assert.equal((await dej(`pichacky/${c.id}`)).bezi, t + 1, 'bezi = nejnovější otevřené měření');
  // druhý smaže začátek navíc, pak oba souběžně ukončí totéž měření
  const navic = b.radky.get(rb.id);
  assert.equal((await b.sync([{...navic, del: true, u: navic.u + 1, z: navic.u}])).st, 200);
  await a.sync();
  const x = a.radky.get(ra.id), y = b.radky.get(ra.id), konec = Date.now();
  const [ka, kb] = await Promise.all([
    a.sync([{...x, end: konec, u: konec, z: x.u, kdy: konec}]),
    b.sync([{...y, end: konec + 500, u: konec + 500, z: y.u, kdy: konec + 500}])]);
  assert.equal(ka.st, 200);
  assert.equal(kb.st, 200);
  await a.sync(); await b.sync();
  assert.equal(a.radky.get(ra.id).end, konec + 500, 'novější u vyhrává');
  assert.deepEqual(a.radky.get(ra.id), b.radky.get(ra.id), 'oba telefony mají stejný stav');
  assert.equal((await dej(`pichacky/${c.id}`)).bezi, null, 'nic neběží');
  assert.equal((await dej(`pichacky/${c.id}/zaznamy/${rb.id}`)).del, true);
  await bezUdaju([c]);
});

// ── 3. dvě firmy vedle sebe ──
test('3: dvě firmy – izolace správců, provoz vidí obě jen v počtech', async () => {
  const sa = new Clovek('777400100', '618273', 'Adéla Prvá'), sb = new Clovek('777400200', '739184', 'Bohdan Druhý');
  const la = lide(602400100, ['Alena Áčková', 'Antonín Ánský']), lb = lide(602400200, ['Blanka Béčková', 'Bořek Bětík']);
  const prov = new Clovek('777400900', '918273', 'Provozovatel Služby');
  await Promise.all([sa, sb, ...la, ...lb, prov].map((c) => c.zaloz()));
  const ta = await zalozTym(sa, 'Firma Áčko s.r.o.'), tb = await zalozTym(sb, 'Firma Béčko a.s.');
  for (const c of la) assert.equal((await pripoj(c, ta.odkaz)).st, 200);
  for (const c of lb) assert.equal((await pripoj(c, tb.odkaz)).st, 200);
  await Promise.all([...la, lb[0]].map((c) => c.tel.pipni(Date.now() - HOD)));
  // správce A vidí jen svou firmu
  const pa = await prehled(ta.sprava, ta.klic), pb = await prehled(tb.sprava, tb.klic);
  assert.deepEqual(pa.j.clenove.map((m) => m.id).sort(), [sa, ...la].map((c) => c.id).sort());
  assert.deepEqual(pb.j.clenove.map((m) => m.id).sort(), [sb, ...lb].map((c) => c.id).sort());
  // cizí člen: oprava, historie, úprava člena = 404 (jako neexistující)
  const cizi = lb[0], radek = [...cizi.tel.radky.values()][0];
  assert.equal((await ta.sprava.volej('tym-uprav', {koho: cizi.id, id: radek.id, u: radek.u, del: true})).st, 404);
  assert.equal((await ta.sprava.volej('tym-uprav', {koho: cizi.id, id: null, del: false, start: Date.now() - 2 * HOD, end: Date.now() - HOD})).st, 404);
  assert.equal((await ta.sprava.volej('tym-historie', {koho: cizi.id, id: radek.id})).st, 404);
  assert.equal((await ta.sprava.volej('tym-clen', {koho: cizi.id, spravce: true})).st, 404);
  // klíč týmu B nedešifruje nic z A
  assert.equal(await Sifra.desifruj(tb.klic, pa.j.nazev, 'nazev', pa.j.tid), null);
  // člen A s kódem firmy B: „už jsi v jiném týmu“, nepřipojí se
  const n = await la[0].tel.volej('tym-nahled', {kod: tb.kod});
  assert.equal(n.st, 409);
  assert.equal(n.j.tid, ta.tid, 'vrací jen jeho vlastní tým');
  // provoz: obě firmy, jen počty a časy
  assert.equal((await (await prov.prihlas({sprava: true})).volej('provoz')).st, 403, 'bez zápisu v _provoz nic');
  const tp = await provozovatel(prov), pv = await tp.volej('provoz');
  assert.equal(pv.st, 200);
  assert.equal(pv.j.souhrn.tymu, 2);
  assert.equal(pv.j.souhrn.lidi, 6);
  assert.equal(pv.j.souhrn.vPraci, 3);
  assert.deepEqual(pv.j.tymy.map((t) => t.vPraci.length), [2, 1]);
  const ven = JSON.stringify(pv.j), tymy = [await dej(`pichacky/_tymy/seznam/${ta.tid}`), await dej(`pichacky/_tymy/seznam/${tb.tid}`)];
  for (const t of tymy) {
    for (const x of [t.nazev, t.kod, t.kontrola, ...Object.keys(t.clenove), ...Object.values(t.clenove).flatMap((m) => [m.jmeno, m.tel])]) {
      assert.ok(!ven.includes(x), 'provoz bez šifer, kódů a pseudonymů');
    }
  }
  for (const c of [sa, sb, ...la, ...lb]) assert.ok(!ven.includes(c.cislo) && !ven.includes(c.jmeno));
  // správa provozovatele bez týmu nemá k firmám přístup
  assert.equal((await tp.volej('tym-prehled', {mesic: mesicPraha()})).st, 403);
  await bezUdaju([sa, sb, ...la, ...lb, prov], ['Firma Áčko s.r.o.', 'Firma Béčko a.s.']);
});

// ── 4. oprava správcem vs. offline změna člena ──
test('4: oprava správce proti offline změně člena – sloučení podle z, projde jen chybějící konec', async () => {
  const sef = new Clovek('777500100', '583920', 'Šárka Správná'), c = new Clovek('602500100', '2846', 'Ota Offline');
  await sef.zaloz(); await c.zaloz();
  const tym = await zalozTym(sef, 'Údržba Opravář');
  assert.equal((await pripoj(c, tym.odkaz)).st, 200);
  const start = Date.now() - 5 * HOD, z = await c.tel.pipni(start);
  const verze = c.tel.radky.get(z.id);
  // správce opraví začátek (člověk zapomněl pípnout, přišel o půl hodiny dřív)
  const u = await tym.sprava.volej('tym-uprav', {koho: c.id, id: z.id, u: verze.u, del: false, start: start - 30 * MIN, end: null});
  assert.equal(u.st, 200);
  assert.equal(u.j.radek.up, 's');
  // telefon bez signálu opravu neviděl: ukončí měření se svým starým začátkem (z = verze před opravou)
  const konec = Date.now();
  const r = await c.tel.sync([{...verze, end: konec, u: konec, z: verze.u, kdy: konec}]);
  assert.equal(r.st, 200);
  const x = c.tel.radky.get(z.id);
  assert.deepEqual([x.start, x.end, x.up], [start - 30 * MIN, konec, 's'], 'začátek od správce zůstal, konec z telefonu doplněn');
  // starý telefon bez z (dřívější verze appky) s pozdějším začátkem opravu správce nepřepíše
  const u2 = await tym.sprava.volej('tym-uprav', {koho: c.id, id: z.id, u: x.u, del: false, start: start - 45 * MIN, end: konec});
  assert.equal(u2.st, 200);
  const stary = {id: z.id, start, end: konec + MIN, est: false, del: false, u: Date.now() + MIN};
  assert.equal((await c.tel.sync([stary])).st, 200);
  const po = await dej(`pichacky/${c.id}/zaznamy/${z.id}`);
  assert.deepEqual([po.start, po.end, po.up], [start - 45 * MIN, konec, 's'], 'bez z rozhoduje server ve prospěch správce');
  // historie: dvě opravy od správce, jméno opravujícího jen zašifrované
  const h = await tym.sprava.volej('tym-historie', {koho: c.id, id: z.id});
  assert.equal(h.st, 200);
  assert.equal(h.j.zmeny.filter((m) => m.kdoId === sef.id).length, 2);
  // překryv: správce nepřidá záznam přes existující
  const p = await tym.sprava.volej('tym-uprav', {koho: c.id, id: null, del: false, start: start, end: start + HOD});
  assert.equal(p.st, 422);
  // souběh dvou oprav téže verze: jedna projde, druhá 409 s aktuálním řádkem
  const ted = await dej(`pichacky/${c.id}/zaznamy/${z.id}`);
  const [o1, o2] = await Promise.all([1, 2].map((i) => tym.sprava.volej('tym-uprav', {koho: c.id, id: z.id, u: ted.u, del: false, start: ted.start + i * MIN, end: ted.end})));
  assert.deepEqual([o1.st, o2.st].sort(), [200, 409]);
  await bezUdaju([sef, c], ['Údržba Opravář']);
});

// ── 5. zapomenutý konec a připomínky ──
test('5: zapomenutý konec – odhad 8 h, připomínka „Pořád měříš?“ s falešným odesílačem, ranní shrnutí', async () => {
  const sef = new Clovek('777600100', '615243', 'Silvie Směnová'), a = new Clovek('602600100', '3958', 'Adam Zapomnětlivý'),
    b = new Clovek('602600101', '3958', 'Běla Dlouhá');
  await Promise.all([sef, a, b].map((c) => c.zaloz()));
  const tym = await zalozTym(sef, 'Ostraha Noční');
  for (const c of [a, b]) assert.equal((await pripoj(c, tym.odkaz)).st, 200);
  // odběry oznámení (klíč VAPID vygeneruje funkce), správce na telefonu taky
  assert.equal((await volej({a: 'push-klic'})).st, 200);
  for (const [i, c] of [a, b, sef].entries()) assert.equal((await c.tel.volej('push', {sub: SUB(i)})).st, 200);
  const sefTel = sef.tel;
  // a měří 11 h (připomínka), b 20 h (zapomenutý odchod přes 14 h)
  const ted = Date.now();
  await a.tel.pipni(ted - 11 * HOD);
  const zb = await b.tel.pipni(ted - 20 * HOD);
  const odeslane = [], mrtve = new Set([SUB(2).endpoint]);
  const posli = async (sub, zprava) => {
    if (mrtve.has(sub.endpoint)) throw Object.assign(new Error('push'), {statusCode: 410});
    odeslane.push({endpoint: sub.endpoint, zprava});
  };
  const ticho = async (fn) => { const l = console.log; console.log = () => {}; try { return await fn(); } finally { console.log = l; } };
  const r1 = await ticho(() => createPripominky(db, {now: () => ted, posli})());
  assert.equal(r1.pripominek, 2);
  assert.deepEqual(odeslane.map((x) => x.endpoint).sort(), [SUB(0).endpoint, SUB(1).endpoint].sort());
  for (const x of odeslane) {
    assert.equal(x.zprava.title, 'Pořád měříš?');
    assert.deepEqual([x.zprava.tag, x.zprava.url], ['pichacka-konec', '/#konec']);
  }
  assert.ok(!JSON.stringify(odeslane).match(/602600|Adam|Běla/), 'zpráva bez čísla a jména');
  // druhý běh: už připomenuto, nic
  odeslane.length = 0;
  assert.equal((await ticho(() => createPripominky(db, {now: () => ted + 15 * MIN, posli})())).pripominek, 0);
  // telefon b: další pípnutí uzavře zapomenuté měření odhadem 8 h a spustí nové (jako appka)
  const stare = b.tel.radky.get(zb.id), nyni = Date.now();
  const r = await b.tel.sync([{...stare, end: stare.start + 8 * HOD, est: true, u: nyni, z: stare.u, kdy: nyni},
    {id: nyni.toString(36), start: nyni, end: null, est: false, del: false, u: nyni, kdy: nyni}]);
  assert.equal(r.st, 200);
  assert.equal((await dej(`pichacky/${b.id}`)).bezi, nyni, 'běží nové měření');
  const pr = await prehled(tym.sprava, tym.klic);
  const rb = pr.j.clenove.find((m) => m.id === b.id).radky.find((x) => x.id === zb.id);
  assert.deepEqual([rb.est, rb.end - rb.start], [true, 8 * HOD], 'správa vidí odhad k ověření');
  // ranní shrnutí správcům (7:00–7:14 Praha): a pořád měří, teď už přes 14 h
  const sedm = ted + 4 * HOD, cas = new Intl.DateTimeFormat('en-GB', {timeZone: 'Europe/Prague', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'});
  let t7 = Math.ceil(sedm / MIN) * MIN; // nejbližší 7:05 Praha po ted + 4 h
  for (let i = 0; i < 25 * 60 && cas.format(new Date(t7)) !== '07:05'; i++) t7 += MIN;
  // a je v týmu od 1. dne měsíce: měření z minulého měsíce (test spuštěný 1. ráno) správce nevidí, shrnutí pak nevznikne
  const vObdobi = mesicPraha(ted - 11 * HOD) === mesicPraha(ted);
  odeslane.length = 0;
  const r7 = await ticho(() => createPripominky(db, {now: () => t7, posli})());
  if (vObdobi) {
    assert.equal(r7.tymu, 1);
    assert.equal(odeslane.filter((x) => x.zprava.tag === 'pichacka-sprava').length, 0, 'jediný odběr správce je mrtvý (410)');
    assert.equal(Object.keys((await dej(`pichacky/${sef.id}`)).push || {}).length, 0, 'mrtvý odběr se smazal');
    assert.equal((await dej(`pichacky/_tymy/seznam/${tym.tid}`)).shrnuto.length, 10, 'shrnuto = den');
    // nový odběr správce, druhé shrnutí ten den už ne
    assert.equal((await sefTel.volej('push', {sub: SUB(5)})).st, 200);
    assert.equal((await ticho(() => createPripominky(db, {now: () => t7 + MIN, posli})())).tymu, 0);
  }
  await bezUdaju([sef, a, b], ['Ostraha Noční']);
});

// ── 6. smazání profilu ──
test('6: smazání profilu člena a pokus posledního správce', async () => {
  const sef = new Clovek('777700100', '627384', 'Tereza Poslední'), [c1, c2] = lide(602700100, ['Mazaný Mazal', 'Zůstává Zůstal']);
  await Promise.all([sef, c1, c2].map((c) => c.zaloz()));
  const tym = await zalozTym(sef, 'Řemesla Mazání');
  for (const c of [c1, c2]) assert.equal((await pripoj(c, tym.odkaz)).st, 200);
  for (let i = 0; i < 3; i++) await c1.tel.pipni(Date.now() - (5 - i) * HOD);
  await tym.sprava.volej('tym-uprav', {koho: c1.id, id: [...c1.tel.radky.keys()][0], u: [...c1.tel.radky.values()][0].u, del: false,
    start: [...c1.tel.radky.values()][0].start - MIN, end: [...c1.tel.radky.values()][0].end});
  // klíč správy smazat nesmí, špatný PIN se počítá
  const spr = await c1.prihlas({sprava: true});
  assert.equal((await spr.volej('smaz', {pin: c1.pin})).st, 401);
  const spatne = await c1.tel.volej('smaz', {pin: '0000'});
  assert.deepEqual([spatne.st, spatne.j.zbyva], [403, 4]);
  assert.equal((await c1.tel.volej('smaz', {pin: c1.pin})).st, 200);
  const zbyle = (await celaDb()).filter((d) => d.cesta.includes(c1.id));
  assert.deepEqual(zbyle, [], 'profil, záznamy i historie oprav pryč');
  const t = await dej(`pichacky/_tymy/seznam/${tym.tid}`);
  assert.ok(!(c1.id in t.clenove), 'člen i se jménem z týmu pryč');
  assert.deepEqual((await volej({a: 'prihlas', cislo: c1.cislo, pin: c1.pin})).j, {novy: true}, 'číslo je volné');
  // nový majitel téhož čísla nevidí nic starého
  const nova = await new Clovek(c1.cislo, '9182', 'Nový Majitel').zaloz();
  assert.equal((await nova.sync()).j.radky.length, 0);
  // poslední správce s dalším členem: 409, nic se nesmaže
  const p = await sef.tel.volej('smaz', {pin: sef.pin});
  assert.deepEqual([p.st, p.j], [409, {posledni: true}]);
  assert.equal((await sef.tel.volej('tym-odejdi')).st, 409);
  // po odebrání posledního člena jde smazat i správce; tým i kód zmizí
  assert.equal((await tym.sprava.volej('tym-clen', {koho: c2.id, odeber: true})).st, 200);
  assert.equal((await sef.tel.volej('smaz', {pin: sef.pin})).st, 200);
  assert.equal(await dej(`pichacky/_tymy/seznam/${tym.tid}`), undefined);
  assert.equal(await dej(`pichacky/_kody/seznam/${tym.kod}`), undefined);
  assert.equal((await c2.tel.volej('tym')).j.tym, null, 'bývalý člen už v týmu není');
  await bezUdaju([sef, c1, c2], ['Řemesla Mazání']);
});

// ── 7. zámek PINu ──
test('7: zámek PINu po 5 chybách, i při souběžných pokusech', async () => {
  const c = new Clovek('777800100', '7391', 'Zdeněk Zamčený'), d = new Clovek('777800101', '7391', 'Dana Souběžná');
  await c.zaloz(); await d.zaloz();
  for (let i = 1; i <= 4; i++) {
    const r = await volej({a: 'prihlas', cislo: c.cislo, pin: '0000'});
    assert.deepEqual([r.st, r.j.zbyva], [403, 5 - i]);
  }
  const z = await volej({a: 'prihlas', cislo: c.cislo, pin: '0000'});
  assert.equal(z.st, 403);
  assert.equal(z.j.zbyva, 0);
  assert.ok(z.j.zamcenoDo > Date.now() + 14 * MIN && z.j.zamcenoDo <= Date.now() + 15 * MIN, 'zámek 15 min');
  const spravny = await volej({a: 'prihlas', cislo: c.cislo, pin: c.pin});
  assert.deepEqual([spravny.st, spravny.j.zamcenoDo], [423, z.j.zamcenoDo], 'ani správný PIN během zámku');
  // smazání s PINem během zámku taky ne
  assert.equal((await c.tel.volej('smaz', {pin: c.pin})).st, 423);
  // pět souběžných špatných pokusů (útok z víc zařízení): všechny se započítají, zamkne se
  const r = await Promise.all([...Array(5)].map(() => volej({a: 'prihlas', cislo: d.cislo, pin: '1111'})));
  assert.ok(r.every((x) => x.st === 403));
  assert.deepEqual(r.map((x) => x.j.zbyva).sort(), [0, 1, 2, 3, 4]);
  assert.equal((await volej({a: 'prihlas', cislo: d.cislo, pin: d.pin})).st, 423);
  // zámek nijak neprozradí, jestli číslo existuje: cizí číslo = 404 novy
  assert.deepEqual((await volej({a: 'prihlas', cislo: '777800199', pin: '0000'})).j, {novy: true});
  await bezUdaju([c, d]);
});

// ── 8. celá databáze po společném provozu ──
test('8: celá DB po firmě, dvou telefonech, opravě, připomínce a smazání – nic čitelného', async () => {
  const {sef, lidi, tym, nazev} = await firma('Stavby Čermák & Dvořák', 602900100);
  const druhy = await lidi[0].prihlas();
  await Promise.all(lidi.map((c, i) => c.tel.pipni(Date.now() - (12 - i % 3) * HOD)));
  await druhy.sync();
  const r = [...lidi[1].tel.radky.values()][0];
  assert.equal((await tym.sprava.volej('tym-uprav', {koho: lidi[1].id, id: r.id, u: r.u, del: false, start: r.start - 10 * MIN, end: Date.now() - HOD})).st, 200);
  assert.equal((await volej({a: 'push-klic'})).st, 200);
  await lidi[2].tel.volej('push', {sub: SUB(8)});
  for (let i = 0; i < 2; i++) await volej({a: 'prihlas', cislo: lidi[3].cislo, pin: '9999'});
  await tym.sprava.volej('tym-clen', {koho: lidi[4].id, jmeno: await Sifra.zasifruj(tym.klic, 'Přejmenovaná Jarmila', 'jmeno', lidi[4].id)});
  const l = console.log; console.log = () => {};
  try { await createPripominky(db, {now: Date.now, posli: async () => {}})(); } finally { console.log = l; }
  assert.equal((await lidi[9].tel.volej('smaz', {pin: lidi[9].pin})).st, 200);
  const prov = await provozovatel(sef);
  assert.equal((await prov.volej('provoz')).st, 200);
  await bezUdaju([sef, ...lidi], [nazev, 'Přejmenovaná Jarmila', 'Šťastný', 'Dvořáková', 'Stavby']);
  // a nikde žádné pole, které by se jmenovalo jako osobní údaj v čitelné podobě
  const pole = new Set();
  for (const {data} of await celaDb()) for (const k of Object.keys(data)) pole.add(k);
  for (const k of ['cislo', 'telefon', 'pinText', 'pepr', 'jmenoCist']) assert.ok(!pole.has(k), 'pole ' + k);
});
