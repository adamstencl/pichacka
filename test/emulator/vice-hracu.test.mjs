// Vícehráčské scénáře v emulátoru (od testera, 29. 12. 2026): ranní souběh tří firem, přechod mezi firmami,
// oprava správce proti offline změnám člena, dva správci nad stejným záznamem. Projekt demo-pichacka, bez ostrých dat.
// Spuštění: bash test/emulator/run.sh (spolu se scenare.test.mjs). Každý podtest začíná prázdnou DB (beforeEach vycisti).
import {test, before, beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {pripraveno, vycisti, dej, Clovek, Telefon, lide, zalozTym, pripoj, prehled, provozovatel, mesicPraha, udelejSpravce,
  odejdi, uprav, zmena, zaznamy, radkyClena, soubezne, bezUdaju, MIN, HOD, DEN} from './lib.mjs';

const CAS = new Intl.DateTimeFormat('en-GB', {timeZone: 'Europe/Prague', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'});
// Poslední 7:00 Praha (dnes, nebo včera, když ještě nebylo)
function dnesV7() {
  let t = Math.floor(Date.now() / MIN) * MIN;
  for (let i = 0; i < 25 * 60 && CAS.format(new Date(t)) !== '07:00'; i++) t -= MIN;
  return t;
}
const SOUBEH = 8; // požadavků naráz (schůzka, ranní příchod); víc emulátor zvládne taky, ale pomaleji

before(pripraveno);
beforeEach(vycisti);

// ── (a) 3 firmy × 8 lidí pípají ráno 7:00–7:05 ──
test('a: 3 firmy × 8 lidí pípají 7:00–7:05 (souběh 8) – žádná ztráta ani duplicita, počty v provozu sedí', async () => {
  const prov = new Clovek('777110900', '918273', 'Provozovatel Ranní');
  const firmy = [0, 1, 2].map((f) => {
    const sef = new Clovek(String(777110100 + f), '61827' + f, `Šéf Ranní ${f}`);
    const lidi = lide(602110100 + f * 100, [...Array(7)].map((_, i) => `Člověk ${f}-${i} Žluťoučký`));
    return {sef, lidi, vsichni: [sef, ...lidi], nazev: `Firma Ranní č. ${f} s.r.o.`};
  });
  const vsichni = firmy.flatMap((f) => f.vsichni);
  await soubezne(SOUBEH, [...vsichni, prov].map((c) => () => c.zaloz()));
  for (const f of firmy) {
    f.tym = await zalozTym(f.sef, f.nazev);
    const p = await soubezne(SOUBEH, f.lidi.map((c) => () => pripoj(c, f.tym.odkaz)));
    assert.deepEqual(p.map((x) => x.st), f.lidi.map(() => 200));
  }
  const tp = await provozovatel(prov);
  // každý pípne v jiné vteřině; čtvrtině čte čip dvakrát (stejná změna dvakrát), třetině se ztratí odpověď a telefon
  // změnu pošle znovu. Mezitím správci obnovují přehled a provozovatel provoz.
  const t7 = dnesV7(), mesic = mesicPraha(t7);
  const pipnuti = vsichni.map((c, i) => ({c, at: t7 + Math.floor((i * 5 * MIN) / vsichni.length) + (i % 7) * 1000}));
  const zmenaStart = (at) => ({id: at.toString(36), start: at, end: null, est: false, del: false, u: at, kdy: at});
  const ulohy = [], tag = (nazev, f) => () => f().then((r) => ({...r, nazev}));
  for (const [i, {c, at}] of pipnuti.entries()) {
    const z = zmenaStart(at);
    ulohy.push(tag('sync ' + i, () => c.tel.sync([z])));
    if (i % 4 === 0) ulohy.push(tag('dvojité čtení ' + i, () => new Telefon(c, c.tel.klic).sync([z])));
    if (i % 3 === 0) ulohy.push(tag('opakování ' + i, () => new Telefon(c, c.tel.klic).sync([z])));
    if (i % 8 === 7) ulohy.push(tag('přehled ' + i, () => firmy[Math.floor(i / 8)].tym.sprava.volej('tym-prehled', {mesic})));
  }
  ulohy.push(tag('provoz', () => tp.volej('provoz')));
  const vysl = await soubezne(SOUBEH, ulohy);
  const chyby = vysl.filter((r) => r.st !== 200).map((r) => r.nazev + ': ' + r.st);
  assert.deepEqual(chyby, [], 'všechny souběžné požadavky 200');
  for (const {c, at} of pipnuti) {
    const z = await zaznamy(c);
    assert.equal(z.length, 1, `${c.jmeno}: přesně jeden záznam`);
    assert.deepEqual([z[0].start, z[0].end, z[0].del], [at, null, false]);
    assert.equal((await dej(`pichacky/${c.id}`)).bezi, at, `${c.jmeno}: bezi`);
  }
  for (const f of firmy) {
    const pr = await prehled(f.tym.sprava, f.tym.klic, mesic);
    assert.equal(pr.st, 200);
    assert.deepEqual(pr.j.clenove.map((m) => m.id).sort(), f.vsichni.map((c) => c.id).sort());
    assert.equal(pr.j.clenove.filter((m) => m.radky.length === 1 && m.radky[0].end === null).length, 8, f.nazev + ': 8 v práci');
  }
  const pv = await tp.volej('provoz');
  assert.equal(pv.st, 200);
  assert.deepEqual([pv.j.souhrn.tymu, pv.j.souhrn.lidi, pv.j.souhrn.vPraci], [3, 24, 24], 'souhrn provozu');
  assert.deepEqual(pv.j.tymy.map((t) => [t.aktivnich, t.vPraci.length]), [[8, 8], [8, 8], [8, 8]]);
  // konec směny v 15:00 pro firmu 0 (jen když už bylo), provoz pak 16 v práci
  const t15 = t7 + 8 * HOD;
  if (t15 < Date.now()) {
    const k = await soubezne(SOUBEH, firmy[0].vsichni.map((c) => () => c.tel.pipni(t15)));
    assert.ok(k.every((x) => x.r.st === 200 && x.konec));
    assert.equal((await tp.volej('provoz')).j.souhrn.vPraci, 16);
  }
  await bezUdaju([...vsichni, prov], firmy.map((f) => f.nazev));
});

// ── (b) přechod z firmy A do B ve stejném měsíci ──
test('b: přechod z firmy A do B – A vidí jen období do odchodu, B jen po něm (ani oprava, smazání, historie)', async (t) => {
  const ted = Date.now();
  if (mesicPraha(ted - 6 * DEN) !== mesicPraha(ted)) { t.skip('začátek měsíce: staré dny by byly v minulém měsíci'); return; }
  const sa = new Clovek('777120100', '628391', 'Alžběta Áčková'), sb = new Clovek('777120200', '739182', 'Bořivoj Béčko');
  const x = new Clovek('602120100', '4826', 'Xaver Přeběhlík'), ya = new Clovek('602120101', '4826', 'Yvona Zůstává');
  await Promise.all([sa, sb, x, ya].map((c) => c.zaloz()));
  const A = await zalozTym(sa, 'Áčko Úklid'), B = await zalozTym(sb, 'Béčko Řemesla');
  for (const c of [x, ya]) assert.equal((await pripoj(c, A.odkaz)).st, 200);
  // v A odpracuje 3 dny (před 5, 4, 3 dny), správce A jeden opraví (historie oprav A)
  const stare = [];
  for (const d of [5, 4, 3]) { await x.tel.pipni(ted - d * DEN); stare.push((await x.tel.pipni(ted - d * DEN + 8 * HOD)).id); }
  const r0 = x.tel.radky.get(stare[0]);
  assert.equal((await uprav(A.sprava, x, r0, {start: r0.start - 15 * MIN})).st, 200);
  // odejde z A a připojí se do B
  assert.equal((await odejdi(x)).st, 200);
  const odchod = Date.now();
  const n = await x.tel.volej('tym-nahled', {kod: B.kod});
  assert.equal(n.st, 200, 'po odchodu jde do jiného týmu');
  assert.ok(n.j.od > odchod - 60000 && n.j.od <= odchod + 1, 'náhled: B uvidí až od odchodu');
  assert.equal((await pripoj(x, B.odkaz)).st, 200);
  await new Promise((r) => setTimeout(r, 20));
  const nove = (await x.tel.pipni(Date.now())).id;
  await x.tel.sync();
  assert.equal((await x.tel.volej('tym')).j.tym.tid, B.tid, 'telefon: tým = B');

  // A: bývalý člen s do, vidí jen 3 staré záznamy, nový nevidí a opravovat nesmí
  const ma = (await prehled(A.sprava, A.klic)).j.clenove.find((m) => m.id === x.id);
  assert.ok(ma && ma.do !== null && ma.do <= odchod, 'A: bývalý člen s do');
  assert.deepEqual(ma.radky.map((r) => r.id).sort(), [...stare].sort(), 'A vidí jen 3 staré záznamy');
  const rn = x.tel.radky.get(nove);
  assert.equal((await uprav(A.sprava, x, rn, {del: true})).st, 409, 'A nesmí sahat na bývalého člena');
  assert.equal((await A.sprava.volej('tym-historie', {koho: x.id, id: nove})).st, 404, 'A nevidí historii nového záznamu');

  // B: jen nové období; staré řádky nevidí, neopraví, nesmaže a jejich historii (opravy správce A) nečte
  const mb = (await prehled(B.sprava, B.klic)).j.clenove.find((m) => m.id === x.id);
  assert.ok(mb.od > ma.do, 'B: od po odchodu z A');
  assert.deepEqual(mb.radky.map((r) => r.id), [nove], 'B vidí jen nové měření');
  for (const id of stare) {
    const r = await dej(`pichacky/${x.id}/zaznamy/${id}`);
    assert.equal((await uprav(B.sprava, x, {id, ...r}, {del: true})).st, 404, 'B nesmaže záznam z doby v A');
    assert.equal((await uprav(B.sprava, x, {id, ...r}, {start: ted - HOD, end: ted - 30 * MIN})).st, 404, 'B nepřesune záznam z A k sobě');
    assert.equal((await B.sprava.volej('tym-historie', {koho: x.id, id})).st, 404, 'B nečte historii z doby v A');
  }
  assert.equal((await uprav(B.sprava, x, null, {start: ted - 2 * DEN, end: ted - 2 * DEN + HOD})).st, 400, 'B nepřidá záznam do doby v A');
  assert.deepEqual(radkyClena(await prehled(A.sprava, A.klic), x).map((r) => r.id).sort(), [...stare].sort(), 'A pořád vidí své 3');
  await bezUdaju([sa, sb, x, ya], ['Áčko Úklid', 'Béčko Řemesla']);
});

// ── (c) oprava správce vs. 3 offline změny člena ──
test('c: správce opraví, člen má offline 3 změny a pak synchronizuje – pravidla sloučení', async () => {
  const sef = new Clovek('777130100', '583921', 'Šimon Správce'), c = new Clovek('602130100', '2846', 'Olga Offline');
  await sef.zaloz(); await c.zaloz();
  const tym = await zalozTym(sef, 'Údržba Bez Signálu');
  assert.equal((await pripoj(c, tym.odkaz)).st, 200);
  const ted = Date.now();
  // R1 hotový (−6 h … −5 h), R2 běží od −4 h
  const r1id = (await c.tel.pipni(ted - 6 * HOD)).id; await c.tel.pipni(ted - 5 * HOD);
  const r2id = (await c.tel.pipni(ted - 4 * HOD)).id;
  await c.tel.sync();
  const r1 = {...c.tel.radky.get(r1id)}, r2 = {...c.tel.radky.get(r2id)};   // verze, které telefon zná (pak bez signálu)
  // správce: R1 konec −5 h → −4,5 h; R2 začátek −4 h → −4 h 15 min
  const u1 = await tym.sprava.volej('tym-uprav', {koho: c.id, id: r1id, u: r1.u, del: false, start: r1.start, end: ted - 4.5 * HOD});
  const u2 = await tym.sprava.volej('tym-uprav', {koho: c.id, id: r2id, u: r2.u, del: false, start: ted - 4 * HOD - 15 * MIN, end: null});
  assert.deepEqual([u1.st, u2.st], [200, 200]);
  // telefon bez signálu: (1) sám si opraví konec R1 na −5 h + 10 min, (2) ukončí R2 skenem v −20 min, (3) spustí R3 v −10 min
  const k1 = ted - 50 * MIN, k2 = ted - 20 * MIN, k3 = ted - 10 * MIN;
  const offline = [zmena(r1, {end: ted - 5 * HOD + 10 * MIN}, k1), zmena(r2, {end: k2}, k2),
    {id: k3.toString(36), start: k3, end: null, est: false, del: false, u: k3, kdy: k3}];
  c.tel.offline = true;
  for (const z of offline) assert.equal((await c.tel.sync([z])).st, 0, 'bez signálu se nic neodešle');
  assert.equal(c.tel.fronta.length, 3);
  c.tel.offline = false;
  const s = await c.tel.sync();
  assert.equal(s.st, 200);
  assert.equal(c.tel.fronta.length, 0, 'fronta odeslaná');
  assert.deepEqual(s.j.odmitnuto, []);
  const db1 = await dej(`pichacky/${c.id}/zaznamy/${r1id}`), db2 = await dej(`pichacky/${c.id}/zaznamy/${r2id}`), db3 = await dej(`pichacky/${c.id}/zaznamy/${k3.toString(36)}`);
  assert.deepEqual([db1.start, db1.end, db1.up], [r1.start, ted - 4.5 * HOD, 's'], 'R1: oprava správce vyhrává nad vlastní opravou bez signálu');
  assert.deepEqual([db2.start, db2.end, db2.up], [ted - 4 * HOD - 15 * MIN, k2, 's'], 'R2: začátek od správce, konec z telefonu');
  assert.deepEqual([db3.start, db3.end, db3.del], [k3, null, false], 'R3: nové měření zapsané');
  assert.equal((await dej(`pichacky/${c.id}`)).bezi, k3, 'bezi = R3');
  // telefon má po synchronizaci stejný stav jako server (dostal i verzi správce u R1)
  await c.tel.sync();
  for (const id of [r1id, r2id, k3.toString(36)]) {
    const d = await dej(`pichacky/${c.id}/zaznamy/${id}`), x = c.tel.radky.get(id);
    assert.deepEqual([x.start, x.end, x.u, x.up], [d.start, d.end, d.u, d.up ?? null], 'telefon = server: ' + id);
  }
  // druhý telefon téhož člověka se přihlásí a stáhne totéž
  const druhy = await c.prihlas(); await druhy.sync();
  assert.deepEqual([...druhy.radky.keys()].sort(), [...c.tel.radky.keys()].sort());
  // přehled správce: R1 a R2 s up 's', R3 běží; historie R1 = jen oprava správce (odmítnutá změna telefonu se nezapsala)
  const pr = await prehled(tym.sprava, tym.klic);
  const rr = radkyClena(pr, c);
  assert.equal(rr.length, 3);
  assert.equal(rr.filter((x) => x.end === null).length, 1);
  const h1 = await tym.sprava.volej('tym-historie', {koho: c.id, id: r1id});
  assert.equal(h1.j.zmeny.length, 1, 'R1: jen oprava správce ' + JSON.stringify(h1.j.zmeny));
  const h2 = await tym.sprava.volej('tym-historie', {koho: c.id, id: r2id});
  assert.ok(h2.j.zmeny.some((z) => z.kdoId === sef.id), 'R2: oprava správce v historii');
  // opakované odeslání stejné dávky (ztracená odpověď) nic nezmění
  assert.equal((await c.tel.sync(offline)).st, 200);
  assert.deepEqual((await dej(`pichacky/${c.id}/zaznamy/${r1id}`)).end, ted - 4.5 * HOD);
  assert.deepEqual((await dej(`pichacky/${c.id}/zaznamy/${r2id}`)).end, k2);
  assert.equal((await zaznamy(c)).length, 3);
  await bezUdaju([sef, c], ['Údržba Bez Signálu']);
});

// ── (d) dva správci jednoho týmu opravují stejný záznam ──
test('d: dva správci současně opravují stejný záznam – jeden vyhraje, druhý 409 a znovu', async () => {
  const s1 = new Clovek('777140100', '583922', 'Prvá Správkyně'), s2 = new Clovek('777140101', '694813', 'Druhý Správce');
  const c = new Clovek('602140100', '2846', 'Opravovaný Člen');
  await Promise.all([s1, s2, c].map((x) => x.zaloz()));
  const tym = await zalozTym(s1, 'Dvojí Správa');
  for (const x of [s2, c]) assert.equal((await pripoj(x, tym.odkaz)).st, 200);
  const sp2 = await udelejSpravce(tym, s2), sp1 = tym.sprava;
  const ted = Date.now();
  const rid = (await c.tel.pipni(ted - 5 * HOD)).id; await c.tel.pipni(ted - HOD);
  const v = await dej(`pichacky/${c.id}/zaznamy/${rid}`);
  // 1) oba naráz z téže verze, různé hodnoty
  const [o1, o2] = await Promise.all([
    sp1.volej('tym-uprav', {koho: c.id, id: rid, u: v.u, del: false, start: v.start - 10 * MIN, end: v.end}),
    sp2.volej('tym-uprav', {koho: c.id, id: rid, u: v.u, del: false, start: v.start, end: v.end + 20 * MIN})]);
  assert.deepEqual([o1.st, o2.st].sort(), [200, 409], 'jedna oprava projde, druhá 409');
  const vyhral = o1.st === 200 ? o1 : o2, prohral = o1.st === 200 ? o2 : o1;
  assert.deepEqual(prohral.j.radek, vyhral.j.radek, '409 nese aktuální řádek');
  // poražený zopakuje svou změnu nad aktuální verzí
  const kdo2 = o1.st === 200 ? sp2 : sp1, akt = prohral.j.radek;
  const znovu = await kdo2.volej('tym-uprav', {koho: c.id, id: rid, u: akt.u, del: false, start: akt.start, end: akt.end + 20 * MIN});
  assert.equal(znovu.st, 200);
  const h = await sp1.volej('tym-historie', {koho: c.id, id: rid});
  assert.deepEqual(h.j.zmeny.map((z) => z.kdoId).sort(), [s1.id, s2.id].sort(), 'historie: oba správci');
  // 2) jeden maže, druhý opravuje naráz
  const v2 = await dej(`pichacky/${c.id}/zaznamy/${rid}`);
  const [m1, m2] = await Promise.all([sp1.volej('tym-uprav', {koho: c.id, id: rid, u: v2.u, del: true}),
    sp2.volej('tym-uprav', {koho: c.id, id: rid, u: v2.u, del: false, start: v2.start + MIN, end: v2.end})]);
  assert.deepEqual([m1.st, m2.st].sort(), [200, 409]);
  // 3) oba naráz přidají ručně záznam do stejného volného času (zapomenutý den): smí vzniknout jen jeden
  const den = ted - 2 * DEN;
  const [n1, n2] = await Promise.all([sp1, sp2].map((s, i) => s.volej('tym-uprav', {koho: c.id, id: null, del: false, start: den + i * MIN, end: den + 8 * HOD})));
  const nove = (await zaznamy(c, {bez: true})).filter((d) => d.start >= den - MIN && d.start <= den + MIN);
  assert.equal(nove.length, 1, `jen jeden ruční záznam, ne dva překrývající se (stavy ${n1.st}/${n2.st})`);
  assert.deepEqual([n1.st, n2.st].sort(), [200, 422]);
  // 4) S1 odebere správcovství S2 a S2 současně opravuje: buď oprava proběhla před odebráním, nebo 403/404
  const zivy = (await zaznamy(c, {bez: true}))[0], zid = zivy.id;
  const [d1, d2] = await Promise.all([sp1.volej('tym-clen', {koho: s2.id, spravce: false}),
    sp2.volej('tym-uprav', {koho: c.id, id: zid, u: zivy.u, del: false, start: zivy.start - MIN, end: zivy.end})]);
  assert.equal(d1.st, 200);
  assert.ok([200, 403].includes(d2.st), 'oprava odebraného správce: ' + d2.st);
  assert.equal((await sp2.volej('tym-prehled', {mesic: mesicPraha()})).st, 403, 'po odebrání S2 přehled nevidí');
  // telefon člena po tom všem: stejný stav jako server
  await c.tel.sync();
  for (const d of await zaznamy(c)) {
    const x = c.tel.radky.get(d.id);
    assert.deepEqual([x.start, x.end, x.del, x.u], [d.start, d.end, d.del, d.u]);
  }
  await bezUdaju([s1, s2, c], ['Dvojí Správa']);
});
