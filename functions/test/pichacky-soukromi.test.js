// Soukromí od návrhu v Píchačce: pseudonymy místo telefonních čísel, pepř (Secret Manager), šifrovaná jména (klient), provoz bez jmen.
// Šifruje se skutečnou klientskou knihovnou sifra.js (WebCrypto v node), server ji nevidí.
'use strict';
const {test, describe} = require('node:test');
const assert = require('node:assert/strict');
const {createHandler, createPripominky} = require('../pichacky');
const {FakeFirestore, DOC_ID} = require('./fake-firestore');
const {pid, TEST_PEPR} = require('./pid');
const Sifra = require('../../sifra.js');

const MIN = 60000, HOD = 60 * MIN;
const T0 = Date.UTC(2026, 11, 29, 7, 0); // po 29. 12. 2026 8:00 Praha

function prostredi(db = new FakeFirestore(), pepr = TEST_PEPR) {
  let t = T0;
  const handler = createHandler(db, {now: () => t, docId: DOC_ID, novyVapid: () => ({publicKey: 'verejny', privateKey: 'soukromy'}), pepr});
  const odpovedi = [];
  async function volej(body) {
    const out = {};
    await handler({method: 'POST', body, headers: {'content-type': 'application/json'}},
      {status(c) { out.status = c; return this; }, json(o) { out.body = o; return this; }});
    odpovedi.push(out.body);
    return out;
  }
  return {db, volej, odpovedi, ted: () => t, nastav: (x) => { t = x; }, posun: (ms) => { t += ms; }, id: (c) => pid(db, c)};
}
// Všechny cesty, klíče a hodnoty databáze jako jeden text (rekurzivně)
function celaDb(db) {
  const kusy = [];
  const projdi = (v) => {
    if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { kusy.push(k); projdi(x); }
    else kusy.push(String(v));
  };
  for (const [cesta, d] of db._docs) { kusy.push(cesta); projdi(d.data); }
  return kusy.join('\n');
}

describe('pepř a pseudonymy', () => {
  test('pepř se nikdy neuloží do databáze, neodejde v odpovědi ani v logu; dvě instance spočítají stejný pseudonym', async () => {
    const db = new FakeFirestore(), a = prostredi(db), b = prostredi(db);
    const logy = [], puv = [console.log, console.error, console.warn];
    console.log = console.error = console.warn = (...x) => logy.push(x.join(' '));
    try {
      for (let i = 0; i < 6; i++) assert.equal((await (i % 2 ? a : b).volej({a: 'zaloz', cislo: `77700010${i}`, pin: '123456'})).status, 200);
      // druhá instance spočítá stejný pseudonym: přihlášení přes ni najde profil založený první
      for (let i = 0; i < 6; i++) assert.equal((await (i % 2 ? b : a).volej({a: 'prihlas', cislo: `77700010${i}`, pin: '123456'})).status, 200);
    } finally { [console.log, console.error, console.warn] = puv; }
    assert.equal(Object.keys(db.dejVsechny('pichacky')).filter((k) => /^p_[a-z2-7]{26}$/.test(k)).length, 6);
    assert.equal(db.dej('pichacky/_pepr'), undefined, 'žádný dokument s pepřem');
    const vDb = celaDb(db), ven = JSON.stringify([...a.odpovedi, ...b.odpovedi]) + logy.join('\n');
    for (const tvar of ['base64', 'base64url', 'hex']) {
      const p = Buffer.from(TEST_PEPR, 'base64').toString(tvar);
      assert.ok(!vDb.includes(p) && !ven.includes(p), 'pepř (' + tvar + ') nesmí do DB, odpovědi ani logu');
    }
    assert.ok(!ven.includes('777000100') && !vDb.includes('777000100'), 'číslo nesmí do DB, odpovědi ani logu');
  });

  test('pepř jako text (base64 s koncem řádku, base64url, hex), Buffer i funkce dává stejný pseudonym; jiný pepř = čísla jako nová', async () => {
    const db = new FakeFirestore(), b = Buffer.from(TEST_PEPR, 'base64');
    await prostredi(db).volej({a: 'zaloz', cislo: '777123456', pin: '123456'});
    const id = pid(null, '777123456');
    assert.match(id, /^p_[a-z2-7]{26}$/);
    assert.notEqual(id, pid(null, '777123457'));
    assert.ok(db.dej(`pichacky/${id}`), 'profil je pod pseudonymem');
    assert.equal(db.dej('pichacky/777123456'), undefined, 'pod číslem nic');
    for (const p of [TEST_PEPR + '\n', b.toString('base64url'), b.toString('hex'), '  ' + b.toString('hex').toUpperCase() + '\n', b, () => TEST_PEPR]) {
      assert.equal((await prostredi(db, p).volej({a: 'prihlas', cislo: '777123456', pin: '123456'})).status, 200, String(p));
    }
    const jiny = Buffer.alloc(32, 1).toString('base64');
    assert.deepEqual((await prostredi(db, jiny).volej({a: 'prihlas', cislo: '777123456', pin: '123456'})).body, {novy: true});
  });

  test('chybějící, krátký nebo vadný pepř: akce s číslem vrací 500, nic se nezapíše a náhradní pepř nevznikne', async () => {
    const puv = console.error, logy = [];
    console.error = (...x) => logy.push(x.join(' '));
    try {
      for (const vadny of [null, '', '   ', 'kratky', Buffer.alloc(31).toString('base64'), Buffer.alloc(31).toString('hex'), '!'.repeat(44), 123, {}, Buffer.alloc(16), () => undefined, () => 'x'.repeat(10)]) {
        const db = new FakeFirestore(), env = prostredi(db, vadny);
        for (const a of ['zaloz', 'prihlas']) {
          const r = await env.volej({a, cislo: '777123456', pin: '123456'});
          assert.deepEqual([r.status, r.body], [500, {ok: false}], a + ' ' + String(vadny));
        }
        assert.equal(db._docs.size, 0, 'nic v databázi');
        // push-klic pepř nepotřebuje
        assert.equal((await env.volej({a: 'push-klic'})).status, 200);
      }
    } finally { console.error = puv; }
    assert.ok(logy.length && logy.every((x) => x === '[pichacka] pepr'), 'log jen kód chyby: ' + logy[0]);
  });

  test('moje-id vrátí pseudonym jen s platným klíčem; s ním v _provoz funguje přehled provozu', async () => {
    const env = prostredi();
    const k = (await env.volej({a: 'zaloz', cislo: '777999000', pin: '123456'})).body.klic;
    const r = await env.volej({a: 'moje-id', cislo: '777999000', klic: k});
    assert.deepEqual([r.status, r.body], [200, {id: env.id('777999000')}]);
    for (const [c, kl] of [['777999000', 'spatny'], ['777999001', k]]) {
      assert.deepEqual((await env.volej({a: 'moje-id', cislo: c, klic: kl})).status, 401);
    }
    assert.equal((await env.volej({a: 'provoz', cislo: '777999000', klic: k})).status, 403);
    env.db.poloz('pichacky/_provoz', {cisla: [r.body.id]});
    assert.equal((await env.volej({a: 'provoz', cislo: '777999000', klic: k})).status, 200);
    env.db.poloz('pichacky/_provoz', {cisla: ['777999000']}); // telefonní číslo už nestačí
    assert.equal((await env.volej({a: 'provoz', cislo: '777999000', klic: k})).status, 403);
  });

  test('stará data (profil pod číslem, tým bez v: 2) nový kód nevidí, nemaže a nemění', async () => {
    const env = prostredi();
    const staryProfil = {pin: {s: 'x', h: 'y'}, klice: {}, tym: 'staryTym', bezi: T0 - 11 * HOD, push: {}};
    const staryTym = {nazev: 'Starý', kod: 'ABCDEFGH', spravci: ['12'], clenove: {12: {jmeno: 'Adam', od: 0, do: null}}};
    env.db.poloz('pichacky/12', staryProfil);
    env.db.poloz('pichacky/_tymy/seznam/staryTym', staryTym);
    env.db.poloz('pichacky/_kody/seznam/ABCDEFGH', {tid: 'staryTym'});
    assert.deepEqual((await env.volej({a: 'prihlas', cislo: '12', pin: '1234'})).body, {novy: true});
    const k = (await env.volej({a: 'zaloz', cislo: '12', pin: '1234'})).body.klic;
    assert.deepEqual((await env.volej({a: 'tym', cislo: '12', klic: k})).body, {tym: null});
    assert.equal((await env.volej({a: 'tym-nahled', cislo: '12', klic: k, kod: 'ABCDEFGH'})).status, 404, 'kód starého týmu neplatí');
    const p = createPripominky(env.db, {now: () => T0, posli: async () => { throw new Error('nemá se posílat'); }});
    assert.equal((await p()).pripominek, 0);
    assert.deepEqual(env.db.dej('pichacky/12'), staryProfil);
    assert.deepEqual(env.db.dej('pichacky/_tymy/seznam/staryTym'), staryTym);
  });
});

describe('celý scénář bez čísel a jmen v databázi', () => {
  test('šéf + 10 lidí: tým, sync, opravy, historie, provoz, připomínky, moje-id; v DB ani v odpovědích nic čitelného', async () => {
    const env = prostredi();
    const sef = '777000000', lidi = [...Array(10)].map((_, i) => '7770000' + String(i + 1).padStart(2, '0'));
    const jmena = ['Šéf Novák', ...lidi.map((_, i) => `Kolegyně Dvořáková ${i + 1}`)], nazev = 'Úklid Novák s.r.o.';
    const logy = [], puv = [console.log, console.error, console.warn];
    let klicTymu = '';
    console.log = console.error = console.warn = (...x) => logy.push(x.join(' '));
    try {
      // šéf: profil a tým; klíč týmu vznikne v prohlížeči, server dostane jen šifry a kontrolu
      const ks = (await env.volej({a: 'zaloz', cislo: sef, pin: '123456'})).body.klic;
      // šifry jsou vázané na tid (název) a pseudonym (jméno, tel): správa si tid zvolí a pseudonym zjistí předem
      const klic = klicTymu = Sifra.novyKlic(), kontrola = await Sifra.kontrola(klic), tid = 'uklid0000000000a';
      const ja = (await env.volej({a: 'moje-id', cislo: sef, klic: ks})).body.id;
      const z = await env.volej({a: 'tym-zaloz', cislo: sef, klic: ks, kontrola, tid, nazev: await Sifra.zasifruj(klic, nazev, 'nazev', tid),
        jmeno: await Sifra.zasifruj(klic, jmena[0], 'jmeno', ja), tel: await Sifra.zasifruj(klic, sef, 'tel', ja)});
      assert.equal(z.status, 200);
      assert.equal(z.body.tid, tid);
      const odkaz = `https://pichacka.app/#tym-${z.body.kod}.${klic}`;
      // členové: klíč jen z fragmentu odkazu, serveru jde jen kód
      const kl = [];
      for (const [i, c] of lidi.entries()) {
        env.posun(30 * 1000);
        const k = (await env.volej({a: 'zaloz', cislo: c, pin: '1234'})).body.klic;
        kl.push(k);
        const [kod, klicZOdkazu] = odkaz.split('#tym-')[1].split('.');
        const n = await env.volej({a: 'tym-nahled', cislo: c, klic: k, kod});
        assert.equal(n.status, 200);
        assert.equal(await Sifra.kontrola(klicZOdkazu), n.body.kontrola, 'klíč z odkazu sedí');
        assert.equal(await Sifra.desifruj(klicZOdkazu, n.body.nazev, 'nazev', n.body.tid), nazev);
        assert.deepEqual(await Promise.all(n.body.spravci.map((x, j) => Sifra.desifruj(klicZOdkazu, x, 'jmeno', n.body.spravciId[j]))), [jmena[0]]);
        assert.equal(n.body.ja, env.id(c), 'člen zná svůj pseudonym před zašifrováním');
        const p = await env.volej({a: 'tym-pripoj', cislo: c, klic: k, kod, jmeno: await Sifra.zasifruj(klicZOdkazu, jmena[i + 1], 'jmeno', n.body.ja),
          tel: await Sifra.zasifruj(klicZOdkazu, c, 'tel', n.body.ja)});
        assert.equal(p.status, 200);
      }
      // docházka, oprava správce, historie
      env.posun(HOD);
      for (const [i, c] of lidi.entries()) {
        const s = env.ted() - 2 * HOD;
        assert.equal((await env.volej({a: 'sync', cislo: c, klic: kl[i], od: null, zmeny: [{id: `r${i}aaaa`, start: s, end: i < 3 ? null : s + HOD, est: false, del: false, u: s}]})).status, 200);
      }
      const pr = await env.volej({a: 'tym-prehled', cislo: sef, klic: ks, mesic: '2026-12'});
      assert.equal(pr.status, 200);
      assert.equal(pr.body.clenove.length, 11);
      // správa: jména a telefony dešifruje klíčem týmu
      const odhal = await Promise.all(pr.body.clenove.map(async (m) => [await Sifra.desifruj(klic, m.jmeno, 'jmeno', m.id), await Sifra.desifruj(klic, m.tel, 'tel', m.id)]));
      assert.deepEqual(odhal.map((x) => x[0]).sort(), [...jmena].sort());
      assert.deepEqual(odhal.map((x) => x[1]).sort(), [sef, ...lidi].sort());
      // stálé pořadí přidání: šéf 1, kolegové 2..11 v pořadí připojení
      assert.deepEqual(pr.body.clenove.map((m) => [m.id, m.poradi]).sort((x, y) => x[1] - y[1]), [sef, ...lidi].map((c, i) => [env.id(c), i + 1]));
      // prohozené šifry (server s útočníkem přesune jméno k jinému členovi, název do jména): nedešifruje se
      const [m1, m2] = pr.body.clenove;
      assert.equal(await Sifra.desifruj(klic, m1.jmeno, 'jmeno', m2.id), null, 'jméno jiného člena');
      assert.equal(await Sifra.desifruj(klic, m1.tel, 'tel', m2.id), null, 'telefon jiného člena');
      assert.equal(await Sifra.desifruj(klic, pr.body.nazev, 'nazev', 'jinytym00000000a'), null, 'název jiného týmu');
      assert.equal(await Sifra.desifruj(klic, pr.body.nazev, 'nazev', tid), nazev);
      const prvni = pr.body.clenove.find((m) => m.radky.some((r) => r.id === 'r3aaaa'));
      const u = await env.volej({a: 'tym-uprav', cislo: sef, klic: ks, koho: prvni.id, id: 'r3aaaa', u: prvni.radky[0].u, del: false,
        start: prvni.radky[0].start, end: prvni.radky[0].end + 30 * MIN});
      assert.equal(u.status, 200);
      const h = await env.volej({a: 'tym-historie', cislo: sef, klic: ks, koho: prvni.id, id: 'r3aaaa'});
      assert.equal(await Sifra.desifruj(klic, h.body.zmeny[0].kdo, 'jmeno', h.body.zmeny[0].kdoId), jmena[0]);
      const druhy = pr.body.clenove.find((m) => m.id !== pr.body.ja);
      assert.equal((await env.volej({a: 'tym-clen', cislo: sef, klic: ks, koho: druhy.id, jmeno: await Sifra.zasifruj(klic, 'Přejmenovaná Jana', 'jmeno', druhy.id)})).status, 200);
      // provozovatel = šéf (zjistí si svůj pseudonym), přehled jen s počty
      const id = (await env.volej({a: 'moje-id', cislo: sef, klic: ks})).body.id;
      env.db.poloz('pichacky/_provoz', {cisla: [id]});
      const pv = await env.volej({a: 'provoz', cislo: sef, klic: ks});
      assert.equal(pv.status, 200);
      assert.equal(pv.body.tymy[0].vPraci.length, 3);
      const tymDoc = env.db.dej(`pichacky/_tymy/seznam/${z.body.tid}`);
      for (const x of [tymDoc.nazev, ...Object.values(tymDoc.clenove).flatMap((m) => [m.jmeno, m.tel]), ...Object.keys(tymDoc.clenove)]) {
        assert.ok(!JSON.stringify(pv.body).includes(x), 'provoz bez šifer jmen a bez pseudonymů');
      }
      // připomínky: 3 lidé měří přes 10 h
      await env.volej({a: 'push-klic'});
      env.posun(9 * HOD);
      const pripominky = createPripominky(env.db, {now: env.ted, posli: async () => {}});
      await pripominky();
      // smazání jednoho profilu
      assert.equal((await env.volej({a: 'smaz', cislo: lidi[9], klic: kl[9], pin: '1234'})).status, 200);
    } finally { [console.log, console.error, console.warn] = puv; }

    const text = celaDb(env.db), ven = JSON.stringify(env.odpovedi) + '\n' + logy.join('\n');
    for (const c of [sef, ...lidi]) {
      assert.ok(!text.includes(c), `telefonní číslo ${c} v databázi`);
      assert.ok(!ven.includes(c), `telefonní číslo ${c} v odpovědi nebo logu`);
    }
    for (const j of [...jmena, nazev, 'Přejmenovaná Jana', 'Novák', 'Dvořáková', 'Kolegyně']) {
      assert.ok(!text.includes(j), `jméno „${j}“ v databázi`);
      assert.ok(!ven.includes(j), `jméno „${j}“ v odpovědi nebo logu`);
    }
    assert.ok(!text.includes(klicTymu) && !ven.includes(klicTymu), 'klíč týmu server nikdy nedostal');
  });
});
