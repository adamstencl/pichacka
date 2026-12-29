// Pomocná knihovna scénářů v emulátoru: lidé, telefony, týmy, pípnutí a kontrola celé databáze.
// Funkce `pichacky` běží v emulátoru funkcí a volá se přes HTTP jako z prohlížeče; databáze se čte Admin SDK
// z functions/node_modules (emulátor Firestore). Jména a názvy šifruje skutečná klientská knihovna sifra.js.
// Projekt demo-pichacka, žádná ostrá data. Spouští se přes test/emulator/run.sh.
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';

export const PROJEKT = 'demo-pichacka';
const FS_HOST = process.env.FIRESTORE_EMULATOR_HOST;
if (!FS_HOST) throw new Error('Chybí FIRESTORE_EMULATOR_HOST – spusť přes test/emulator/run.sh (emulators:exec)');
if (!process.env.PICHACKA_PEPR) throw new Error('Chybí PICHACKA_PEPR – spusť přes test/emulator/run.sh');
process.env.GCLOUD_PROJECT = PROJEKT;
const FN_HOST = process.env.FUNCTIONS_EMULATOR_HOST || '127.0.0.1:5001';
export const URL_FN = `http://${FN_HOST}/${PROJEKT}/europe-west1/pichacky`;

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const req = createRequire(ROOT + 'functions/index.js');
const {initializeApp, getApps} = req('firebase-admin/app');
const {getFirestore} = req('firebase-admin/firestore');
if (!getApps().length) initializeApp({projectId: PROJEKT});
export const db = getFirestore();
export const Sifra = createRequire(ROOT + 'sifra.js')(ROOT + 'sifra.js');
export const {createPripominky} = req('./pichacky.js');

export const MIN = 60000, HOD = 60 * MIN, DEN = 24 * HOD;

// ── HTTP ──
// Odpověď {st, j}; content-type jako z prohlížeče
export async function volej(body) {
  const r = await fetch(URL_FN, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body),
    signal: AbortSignal.timeout(60000)});
  let j = null;
  try { j = await r.json(); } catch { /* prázdná odpověď */ }
  return {st: r.status, j};
}
// Funkce se v emulátoru načítá při prvním požadavku; počkat, až odpovídá
export async function pripraveno() {
  for (let i = 0; i < 60; i++) {
    try { if ((await volej({a: 'push-klic'})).st === 200) return; } catch { /* ještě neběží */ }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error('Funkce pichacky v emulátoru neodpovídá: ' + URL_FN);
}

// ── databáze ──
// Smaže celou databázi emulátoru; klíče VAPID (_push) vrátí zpátky, protože je funkce drží v paměti instance
export async function vycisti() {
  const push = (await db.doc('pichacky/_push').get()).data();
  const r = await fetch(`http://${FS_HOST}/emulator/v1/projects/${PROJEKT}/databases/(default)/documents`, {method: 'DELETE'});
  if (!r.ok) throw new Error('vyčištění emulátoru ' + r.status);
  if (push) await db.doc('pichacky/_push').set(push);
}
// Všechny dokumenty včetně podkolekcí: [{cesta, data}]
export async function celaDb() {
  const ven = [];
  const kolekce = async (col) => {
    for (const ref of await col.listDocuments()) {
      const s = await ref.get();
      if (s.exists) ven.push({cesta: ref.path, data: s.data()});
      for (const c of await ref.listCollections()) await kolekce(c);
    }
  };
  for (const c of await db.listCollections()) await kolekce(c);
  return ven;
}
export const dej = async (cesta) => (await db.doc(cesta).get()).data();

// Pseudonym čísla stejně jako server (pepř z env, ten samý dostane funkce jako secret)
const B32 = 'abcdefghijklmnopqrstuvwxyz234567';
export function pid(cislo) {
  const t = process.env.PICHACKA_PEPR.trim(), pepr = /^(?:[0-9a-f]{2})+$/i.test(t) ? Buffer.from(t, 'hex') : Buffer.from(t, 'base64');
  const h = crypto.createHmac('sha256', pepr).update('pichacky:' + cislo).digest('hex');
  let v = BigInt('0x' + h) >> 126n, s = '';
  for (let i = 0; i < 26; i++) { s = B32[Number(v & 31n)] + s; v >>= 5n; }
  return 'p_' + s;
}

// ── lidé a telefony ──
// Jeden telefon (nebo stránka správy) jednoho člověka: vlastní klíč zařízení, kurzor synchronizace a lokální záznamy
export class Telefon {
  constructor(clovek, klic) { this.clovek = clovek; this.klic = klic; this.od = null; this.radky = new Map(); this.vice = false;
    this.offline = false; this.fronta = []; }
  get cislo() { return this.clovek.cislo; }
  volej(a, o = {}) { return volej({a, cislo: this.cislo, klic: this.klic, ...o}); }
  // Odešle změny a stáhne vše od kurzoru (všechny stránky); vrací poslední odpověď.
  // Bez signálu (offline = true) se změny jen zapíšou do telefonu a čekají ve frontě, odpověď {st: 0, offline: true};
  // první sync se signálem pošle frontu (jako appka) a po 200 ji vyprázdní.
  async sync(zmeny = []) {
    if (this.offline) {
      for (const z of zmeny) { this.fronta.push(z); this.radky.set(z.id, {...z, up: (this.radky.get(z.id) || {}).up ?? null}); }
      return {st: 0, offline: true, j: null};
    }
    const vse = [...this.fronta, ...zmeny];
    let r;
    for (let i = 0; i < 20; i++) {
      r = await this.volej('sync', {zmeny: i ? [] : vse, od: this.od});
      if (r.st !== 200) return r;
      if (!i) this.fronta = [];
      for (const x of r.j.radky) this.radky.set(x.id, x);
      this.od = r.j.od; this.vice = r.j.vice;
      if (!r.j.dalsi) break;
    }
    return r;
  }
  // Pípnutí jako v telefonu: běží-li měření, ukončí ho, jinak spustí nové (id = čas v base36)
  async pipni(at = Date.now()) {
    const bezi = [...this.radky.values()].find((x) => !x.del && x.end === null && at - x.start <= 14 * HOD);
    const z = bezi ? {...bezi, end: Math.max(at, bezi.start), u: Math.max(at, bezi.u + 1), z: bezi.u, kdy: at}
      : {id: at.toString(36), start: at, end: null, est: false, del: false, u: at, kdy: at};
    delete z.up;
    const r = await this.sync([z]);
    return {r, id: z.id, konec: !!bezi};
  }
}
export class Clovek {
  constructor(cislo, pin, jmeno) { this.cislo = cislo; this.pin = pin; this.jmeno = jmeno; this.telefony = []; }
  get id() { return pid(this.cislo); }
  get tel() { return this.telefony[0]; }
  // Založí profil (první telefon); 200 nebo vyhodí
  async zaloz() {
    const r = await volej({a: 'zaloz', cislo: this.cislo, pin: this.pin});
    if (r.st !== 200) throw new Error(`zaloz ${this.jmeno}: ${r.st} ${JSON.stringify(r.j)}`);
    const t = new Telefon(this, r.j.klic);
    this.telefony.push(t);
    return t;
  }
  // Přihlášení dalšího zařízení (sprava: true = stránka správy); vrací telefon, nebo odpověď při chybě
  async prihlas({sprava, pin = this.pin} = {}) {
    const r = await volej({a: 'prihlas', cislo: this.cislo, pin, ...(sprava === undefined ? {} : {sprava})});
    if (r.st !== 200) return r;
    const t = new Telefon(this, r.j.klic);
    if (!sprava) this.telefony.push(t);
    return t;
  }
}
// Změna řádku jako z telefonu: o = co se mění, z = verze ze serveru, ze které vychází (r.u), kdy = čas akce
export const zmena = (r, o = {}, kdy = Date.now()) => ({id: r.id, start: r.start, end: r.end, est: r.est, del: r.del, u: kdy, z: r.u, kdy, ...o});
// Odchod z týmu z telefonu člověka; {st, j}
export const odejdi = (clovek) => clovek.tel.volej('tym-odejdi');
// Lidé s čísly od `zaklad` (9 číslic), PIN šéfa 6 číslic, ostatních 4
export const lide = (zaklad, jmena, pin = '4826') => jmena.map((j, i) => new Clovek(String(zaklad + i), pin, j));

// ── tým ──
// Šéf založí tým jako správa v prohlížeči: klíč a tid vzniknou u něj, server dostane jen šifry a kontrolu.
// Vrací {tid, kod, klic, odkaz, sprava (telefon = klíč správy)}
export async function zalozTym(sef, nazev) {
  const sprava = await sef.prihlas({sprava: true});
  if (!(sprava instanceof Telefon)) throw new Error('správa šéfa: ' + JSON.stringify(sprava));
  const klic = Sifra.novyKlic(), tid = crypto.randomBytes(16).toString('hex').slice(0, 16);
  const ja = (await sprava.volej('moje-id')).j.id;
  const r = await sprava.volej('tym-zaloz', {tid, kontrola: await Sifra.kontrola(klic), nazev: await Sifra.zasifruj(klic, nazev, 'nazev', tid),
    jmeno: await Sifra.zasifruj(klic, sef.jmeno, 'jmeno', ja), tel: await Sifra.zasifruj(klic, sef.cislo, 'tel', ja)});
  if (r.st !== 200) throw new Error(`tym-zaloz: ${r.st} ${JSON.stringify(r.j)}`);
  return {tid, kod: r.j.kod, klic, odkaz: `https://pichacka.app/#tym-${r.j.kod}.${klic}`, sprava, nazev};
}
// Člen otevře odkaz pozvánky: náhled (ověří klíč kontrolou, dešifruje název), pak se připojí se zašifrovaným jménem a telefonem
export async function pripoj(clovek, odkaz) {
  const [kod, klic] = odkaz.split('#tym-')[1].split('.');
  const t = clovek.tel, n = await t.volej('tym-nahled', {kod});
  if (n.st !== 200) return {krok: 'nahled', ...n};
  if (await Sifra.kontrola(klic) !== n.j.kontrola) return {krok: 'kontrola', st: 0};
  const nazev = await Sifra.desifruj(klic, n.j.nazev, 'nazev', n.j.tid);
  const p = await t.volej('tym-pripoj', {kod, jmeno: await Sifra.zasifruj(klic, clovek.jmeno, 'jmeno', n.j.ja),
    tel: await Sifra.zasifruj(klic, clovek.cislo, 'tel', n.j.ja)});
  return {krok: 'pripoj', ...p, nazev};
}
// Povýšení člena na správce (šéfova správa) a přihlášení jeho stránky správy; vrací telefon správy, jinak vyhodí
export async function udelejSpravce(tym, clovek) {
  const r = await tym.sprava.volej('tym-clen', {koho: clovek.id, spravce: true});
  if (r.st !== 200) throw new Error(`povýšení ${clovek.jmeno}: ${r.st} ${JSON.stringify(r.j)}`);
  const s = await clovek.prihlas({sprava: true});
  if (!(s instanceof Telefon)) throw new Error(`správa ${clovek.jmeno}: ${JSON.stringify(s)}`);
  return s;
}
// Oprava správce (tym-uprav): radek = řádek ze serveru ({id, u, start, end}) nebo null pro nový ruční záznam,
// o = {start, end} nebo {del: true}; {st, j}
export function uprav(sprava, koho, radek, o = {}) {
  const del = !!o.del;
  return sprava.volej('tym-uprav', {koho: koho.id, id: radek ? radek.id : null, ...(radek ? {u: radek.u} : {}), del,
    ...(del ? {} : {start: o.start ?? radek.start, end: o.end !== undefined ? o.end : radek.end})});
}
// Záznamy člověka přímo z databáze emulátoru, seřazené podle začátku: [{id, ...data}] (bez = jen nesmazané)
export async function zaznamy(clovek, {bez = false} = {}) {
  const {docs} = await db.collection(`pichacky/${clovek.id}/zaznamy`).get();
  return docs.map((d) => ({id: d.id, ...d.data()})).filter((x) => !bez || !x.del).sort((a, b) => a.start - b.start || (a.id < b.id ? -1 : 1));
}
// Řádky člena v odpovědi přehledu (prehled / tym-prehled); [] když tam není
export const radkyClena = (pr, clovek) => ((pr.j && pr.j.clenove || []).find((m) => m.id === clovek.id) || {radky: []}).radky;
// Úlohy (funkce vracející Promise) nejvýš po n naráz; výsledky v pořadí úloh
export async function soubezne(n, ulohy) {
  const ven = new Array(ulohy.length);
  let i = 0;
  await Promise.all(Array.from({length: Math.min(n, ulohy.length)}, async () => {
    while (i < ulohy.length) { const j = i++; ven[j] = await ulohy[j](); }
  }));
  return ven;
}

// Přehled týmu za měsíc 'RRRR-MM' (Praha) s dešifrovanými jmény a telefony
export async function prehled(sprava, klic, mesic = mesicPraha()) {
  const r = await sprava.volej('tym-prehled', {mesic});
  if (r.st !== 200) return r;
  const clenove = await Promise.all(r.j.clenove.map(async (m) => ({...m, jmenoCist: await Sifra.desifruj(klic, m.jmeno, 'jmeno', m.id),
    telCist: await Sifra.desifruj(klic, m.tel, 'tel', m.id)})));
  return {...r, j: {...r.j, clenove, nazevCist: await Sifra.desifruj(klic, r.j.nazev, 'nazev', r.j.tid)}};
}
export function mesicPraha(t = Date.now()) {
  const p = {};
  for (const x of new Intl.DateTimeFormat('en-GB', {timeZone: 'Europe/Prague', year: 'numeric', month: '2-digit'}).formatToParts(new Date(t))) p[x.type] = x.value;
  return p.year + '-' + p.month;
}
// Provozovatel služby: zapíše pseudonym do pichacky/_provoz (jako Adam v konzoli) a vrátí telefon stránky provozu
export async function provozovatel(clovek) {
  const t = await clovek.prihlas({sprava: true});
  const id = (await t.volej('moje-id')).j.id;
  const z = (await dej('pichacky/_provoz')) || {cisla: []};
  await db.doc('pichacky/_provoz').set({cisla: [...new Set([...z.cisla, id])]});
  return t;
}

// ── soukromí ──
// Projde celou databázi a vrátí nálezy čitelných osobních údajů:
//   jmena (jména, názvy) se hledají jako podřetězec všude; cisla a piny (číslice) jako celá hodnota (text i číslo)
//   a v textech, které nejsou náhodný token (base64url, tam se krátká čísla objeví náhodou), jako samostatné číslo
//   (ne uprostřed delšího čísla, např. časového razítka); kontrolují se i klíče map a části cest. Pepř nesmí být nikde.
export async function nalezySoukromi({cisla = [], jmena = [], piny = []}) {
  const dump = await celaDb(), nalez = [];
  const pepr = process.env.PICHACKA_PEPR.trim(), peprB = Buffer.from(pepr, 'base64');
  const tajne = [pepr, peprB.toString('base64url'), peprB.toString('hex')];
  const token = (s) => /^[A-Za-z0-9_-]{16,}$/.test(s);
  const samo = (s, c) => new RegExp('(^|\\D)' + c + '(\\D|$)').test(s);
  const kontroluj = (cesta, s) => {
    for (const x of tajne) if (s.includes(x)) nalez.push(`${cesta}: pepř`);
    for (const j of jmena) if (s.includes(j)) nalez.push(`${cesta}: jméno „${j}“`);
    for (const c of [...cisla, ...piny]) if (s === c || (!token(s) && samo(s, c))) nalez.push(`${cesta}: číslo/PIN ${c}`);
  };
  const projdi = (cesta, v) => {
    if (typeof v === 'string') kontroluj(cesta, v);
    else if (typeof v === 'number') { for (const c of [...cisla, ...piny]) if (String(v) === c) nalez.push(`${cesta}: číslo/PIN ${c} jako číslo`); }
    else if (v && typeof v === 'object' && typeof v.toDate !== 'function') {
      for (const [k, x] of Object.entries(v)) { kontroluj(cesta + ' (klíč)', k); projdi(cesta + '.' + k, x); }
    }
  };
  for (const {cesta, data} of dump) { for (const c of cesta.split('/')) kontroluj(cesta + ' (cesta)', c); projdi(cesta, data); }
  return {nalez, dokumentu: dump.length};
}
// Konec scénáře: celá DB bez čitelných čísel, jmen (i navic = názvy týmů), PINů a pepře
export async function bezUdaju(lidi, navic = []) {
  const {nalez, dokumentu} = await nalezySoukromi({cisla: lidi.map((c) => c.cislo), jmena: [...lidi.map((c) => c.jmeno), ...navic],
    piny: [...new Set(lidi.map((c) => c.pin))]});
  assert.ok(dokumentu > 0, 'databáze není prázdná');
  assert.deepEqual(nalez, [], 'čitelné osobní údaje v databázi');
}
