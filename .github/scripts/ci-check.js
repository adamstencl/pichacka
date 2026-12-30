#!/usr/bin/env node
// Statické kontroly Píchačky (CI i lokálně: node .github/scripts/ci-check.js)
// Bez závislostí, bez sítě, nečte žádná tajemství.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const errors = [];
let okCount = 0;

const p = f => path.join(ROOT, f);
const read = f => fs.readFileSync(p(f), 'utf8');
function ok(msg) { okCount++; console.log('  OK    ' + msg); }
function fail(msg) { errors.push(msg); console.log('  CHYBA ' + msg); }
function info(msg) { console.log('  INFO  ' + msg); }

const STRANKY = ['index.html', 'sprava/index.html', 'provoz/index.html', 'o-aplikaci/index.html', '404.html'];
const KLIENT_JS = ['sw.js', 'config.js', 'sifra.js', 'qrcode.js'];

// Všechny .js a .mjs v repu mimo node_modules a výstupy testů
function vsechnyJs(dir = '') {
  const ven = [];
  for (const e of fs.readdirSync(p(dir), { withFileTypes: true })) {
    if (['node_modules', '.git', 'shots', '.firebase'].includes(e.name)) continue;
    const rel = path.join(dir, e.name);
    if (e.isDirectory()) ven.push(...vsechnyJs(rel));
    else if (/\.(c|m)?js$/.test(e.name)) ven.push(rel);
  }
  return ven;
}
function syntaxe(file, kod) {
  let cil = p(file), tmp = null;
  try {
    if (kod !== undefined) {
      tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pichacka-ci-'));
      cil = path.join(tmp, 'skript.js');
      fs.writeFileSync(cil, kod);
    }
    execFileSync(process.execPath, ['--check', cil], { stdio: 'pipe' });
    return true;
  } catch (e) {
    fail('syntaxe ' + file + ': ' + String(e.stderr || e.message).split('\n').slice(0, 6).join(' | '));
    return false;
  } finally {
    if (tmp) fs.rmSync(tmp, { recursive: true, force: true });
  }
}
// Vložené skripty stránky (bez src); type=module se kontroluje jako modul
function vlozene(html) {
  return [...html.matchAll(/<script(?![^>]*\bsrc=)([^>]*)>([\s\S]*?)<\/script>/g)]
    .filter(m => !/type=["']application\/(ld\+)?json/.test(m[1]))
    .map(m => ({ modul: /type=["']module/.test(m[1]), kod: m[2] }));
}

console.log('Syntaxe');
{
  const js = vsechnyJs();
  const bad = js.filter(f => !syntaxe(f)).length;
  if (!bad) ok('syntaxe ' + js.length + ' souborů .js/.mjs');
  for (const s of STRANKY) {
    if (!fs.existsSync(p(s))) { fail('chybí stránka ' + s); continue; }
    const sk = vlozene(read(s));
    let dobre = 0;
    sk.forEach((x, i) => {
      const kod = x.kod;
      if (x.modul) { // modul: dočasný .mjs
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pichacka-ci-'));
        const f = path.join(tmp, 's.mjs');
        fs.writeFileSync(f, kod);
        try { execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' }); dobre++; }
        catch (e) { fail('syntaxe ' + s + ' skript ' + (i + 1) + ': ' + String(e.stderr || e.message).split('\n').slice(0, 6).join(' | ')); }
        finally { fs.rmSync(tmp, { recursive: true, force: true }); }
      } else if (syntaxe(s + ' skript ' + (i + 1), kod)) dobre++;
    });
    if (dobre === sk.length) ok('syntaxe vložených skriptů ' + s + ' (' + sk.length + ')');
  }
}

console.log('JSON');
for (const f of ['manifest.webmanifest', 'firebase.json', '.firebaserc', 'functions/package.json', 'firestore.indexes.json', 'test/emulator/package.json']) {
  try { JSON.parse(read(f)); ok('platné JSON ' + f); } catch (e) { fail('neplatné JSON ' + f + ': ' + e.message); }
}

console.log('Offline cache (sw.js)');
let FILES = [];
try {
  const sw = read('sw.js');
  const m = sw.match(/const\s+FILES\s*=\s*\[([\s\S]*?)\]\.map\(f=>"fonts\/"\+f\+"-normal\.woff2"\)\]/);
  if (!m) throw new Error('FILES nenalezeno (očekávaný tvar [..., ...[písma].map(...)])');
  const [hlavni, pisma] = m[1].split('...[');
  const lit = s => [...s.matchAll(/"([^"]*)"|'([^']*)'/g)].map(x => x[1] ?? x[2]);
  FILES = [...lit(hlavni), ...lit(pisma || '').map(f => 'fonts/' + f + '-normal.woff2')];
  const chybi = FILES.map(u => u === './' ? 'index.html' : u).filter(u => !fs.existsSync(p(u)) || !fs.statSync(p(u)).isFile());
  if (chybi.length) chybi.forEach(u => fail('sw.js FILES: chybí soubor ' + u));
  else ok('všech ' + FILES.length + ' souborů z FILES existuje');
  if (!/CACHE\s*=\s*PRE\s*\+\s*['"]v\d+['"]/.test(sw)) fail('sw.js: chybí CACHE=PRE+\'vN\'');
  // soubory načtené z hlavní stránky musí být v cache, jinak appka offline nenaběhne
  const nacitane = [...read('index.html').matchAll(/<script[^>]*\bsrc=["']\/?([^"'?#]+)/g)].map(x => x[1]);
  const mimo = nacitane.filter(f => !FILES.includes(f));
  if (mimo.length) fail('index.html načítá ' + mimo.join(', ') + ', ale není v FILES (offline nenaběhne)');
  else ok('skripty index.html jsou v FILES (' + nacitane.join(', ') + ')');
} catch (e) { fail('sw.js: ' + e.message); }

console.log('CACHE v sw.js vs. změněné soubory');
(function checkCacheBump() {
  const WATCHED = [...new Set(['index.html', 'sw.js', ...FILES.filter(f => f !== './')])];
  const git = args => execFileSync('git', args, { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  const tryGit = args => { try { return git(args); } catch (e) { return null; } };
  if (tryGit(['rev-parse', '--is-inside-work-tree']) !== 'true') { info('git není k dispozici, kontrola přeskočena'); return; }
  const head = tryGit(['rev-parse', 'HEAD']);
  const resolve = ref => ref ? tryGit(['rev-parse', '--verify', '--quiet', ref + '^{commit}']) : null;
  const changedSince = base => {
    const out = tryGit(['diff', '--name-only', base, '--', ...WATCHED]);
    return out === null ? null : out.split('\n').filter(Boolean);
  };
  // Základ: CI_BASE_SHA (z workflow) → merge-base s origin/main → HEAD~1; jinak přeskočit
  let base = null, label = '';
  const envBase = resolve(process.env.CI_BASE_SHA && !/^0+$/.test(process.env.CI_BASE_SHA) ? process.env.CI_BASE_SHA : null);
  if (envBase) { base = envBase; label = 'CI_BASE_SHA'; }
  if (!base && resolve('origin/main')) {
    const mb = tryGit(['merge-base', 'HEAD', 'origin/main']);
    if (mb && !(mb === head && (changedSince(mb) || []).length === 0)) { base = mb; label = 'origin/main'; }
  }
  if (!base && resolve('HEAD~1')) { base = resolve('HEAD~1'); label = 'HEAD~1'; }
  if (!base && head && (changedSince(head) || []).length) { base = head; label = 'HEAD'; }
  if (!base) { info('základ pro diff není k dispozici (první commit nebo mělký checkout), kontrola přeskočena'); return; }
  const changed = changedSince(base);
  if (changed === null) { info('git diff selhal, kontrola přeskočena'); return; }
  if (!changed.length) { ok('žádná změna souborů appky proti ' + label); return; }
  const cacheRe = /CACHE\s*=\s*PRE\s*\+\s*['"]([^'"]+)['"]/;
  const oldSw = tryGit(['show', base + ':sw.js']);
  const oldCache = oldSw && (oldSw.match(cacheRe) || [])[1];
  const newCache = (read('sw.js').match(cacheRe) || [])[1];
  if (!oldCache) { info('CACHE v základu (' + label + ') nenalezen, kontrola přeskočena'); return; }
  if (oldCache !== newCache) ok('CACHE změněn (' + oldCache + ' → ' + newCache + '), změněno: ' + changed.join(', '));
  else fail('změněno ' + changed.join(', ') + ' proti ' + label + ', ale CACHE v sw.js zůstal ' + oldCache);
})();

console.log('Projekt, doména, manifest');
try {
  const projekt = JSON.parse(read('.firebaserc')).projects.default;
  const cfg = (read('config.js').match(/const\s+PROJEKT\s*=\s*['"]([^'"]+)['"]/) || [])[1];
  if (cfg === projekt) ok('config.js PROJEKT = .firebaserc default (' + projekt + ')');
  else fail('config.js PROJEKT „' + cfg + '“ ≠ .firebaserc default „' + projekt + '“');
  if (/TODO/.test(projekt)) info('projekt Firebase ještě není doplněný (' + projekt + '), viz docs/NASAZENI.md');
  if (read('CNAME').trim() === 'pichacka.app') ok('CNAME pichacka.app'); else fail('CNAME není pichacka.app');
  const man = JSON.parse(read('manifest.webmanifest'));
  if (man.id === '/' && man.scope === '/' && man.start_url === '/') ok('manifest: id, scope a start_url "/"');
  else fail('manifest: id/scope/start_url musí být "/" (změna = nová instalace PWA na telefonech)');
  const chybi = (man.icons || []).map(i => i.src.replace(/^\//, '')).filter(f => !fs.existsSync(p(f)));
  if (chybi.length || !(man.icons || []).some(i => /maskable/.test(i.purpose || ''))) fail('manifest: chybí ikony ' + chybi.join(', ') + ' nebo maskable');
  else ok('manifest: ' + man.icons.length + ' ikon včetně maskable');
  const fns = read('functions/index.js');
  if (/'https:\/\/pichacka\.app'/.test(fns) && !/lifepocket/i.test(fns)) ok('CORS funkce: pichacka.app, bez cizích domén');
  else fail('functions/index.js: CORS musí povolit https://pichacka.app a nic z lifepocket');
  if (/defineSecret\(\s*'PICHACKA_PEPR'\s*\)/.test(fns) && /secrets:\s*\[\s*PEPR\s*\]/.test(fns)) ok('pepř ze Secret Manageru (PICHACKA_PEPR)');
  else fail('functions/index.js: pepř musí být defineSecret(\'PICHACKA_PEPR\') v secrets funkce');
} catch (e) { fail('projekt/manifest: ' + e.message); }

console.log('Klientský kód');
{
  const zdroje = [...KLIENT_JS.map(f => [f, read(f)]), ...STRANKY.map(f => [f, read(f)])];
  // Lookbehind (?<= / (?<! v regexu zastaví načtení skriptu na iOS Safari < 16.4
  const lb = zdroje.filter(([, s]) => /\(\?<[=!]/.test(s)).map(([f]) => f);
  if (lb.length) fail('lookbehind v regexu (starší Safari skript nenačte): ' + lb.join(', ')); else ok('bez lookbehind v regexech');
  // Zbytky po přesunu z LifePocketu a staré cesty
  const zbytky = zdroje.filter(([, s]) => /lifepocket|\/pichacky(-sprava|-provoz)?\/|'pichacky-/i.test(s)).map(([f]) => f);
  if (zbytky.length) fail('staré cesty/domény (lifepocket, /pichacky/, pichacky-…): ' + zbytky.join(', ')); else ok('bez starých cest a domén');
  // Uživatelský text do inline handlerů jen přes data-aN, nikdy interpolací
  const inl = STRANKY.filter(f => /\son[a-z]+=\\?["'][^"']*\$\{/.test(read(f)));
  if (inl.length) fail("interpolace '${…}' v inline handleru (použij data-aN): " + inl.join(', ')); else ok('bez interpolace v inline handlerech');
  // Žádné externí skripty, písma ani služby třetích stran (soukromí)
  const ext = zdroje.filter(([, s]) => /<(script|link)[^>]+(src|href)=["']https?:\/\//i.test(s)).map(([f]) => f);
  if (ext.length) fail('načítání z cizích domén: ' + ext.join(', ')); else ok('bez skriptů a písem z cizích domén');
}

console.log('Tajemství');
{
  const git = args => { try { return execFileSync('git', args, { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'] }).toString(); } catch { return null; } };
  const sledovane = (git(['ls-files']) || '').split('\n').filter(Boolean);
  const zle = sledovane.filter(f => /firebase-adminsdk.*\.json$|\.secret\.local$|(^|\/)\.env$|\.local$/.test(f));
  if (zle.length) fail('v gitu jsou soubory s tajemstvím: ' + zle.join(', ')); else ok('žádné klíče ani .secret.local v gitu');
  // Obsah: soukromý klíč (PEM, JSON servisního účtu) v souborech, které jsou nebo můžou být v gitu (sledované + neignorované nové).
  // Vzory jsou poskládané, ať tenhle soubor nehlásí sám sebe; binární a velké soubory se přeskočí. Nalezený text se nevypisuje.
  const vzory = [new RegExp('BEGIN [A-Z ]*' + 'PRIVATE KEY'), new RegExp('"private' + '_key"\\s*:')];
  const kandidati = (git(['ls-files', '--cached', '--others', '--exclude-standard']) || '').split('\n').filter(Boolean);
  const sObsahem = [...new Set(kandidati)].filter(f => {
    let b;
    try { const st = fs.statSync(p(f)); if (!st.isFile() || st.size > 2e6) return false; b = fs.readFileSync(p(f)); } catch { return false; }
    if (b.includes(0)) return false;
    const t = b.toString('utf8');
    return vzory.some(re => re.test(t));
  });
  if (sObsahem.length) fail('soubor obsahuje soukromý klíč: ' + sObsahem.join(', ')); else ok('žádný soukromý klíč v obsahu souborů');
}

console.log('');
if (errors.length) {
  console.log('SELHALO: ' + errors.length + ' chyb(a), ' + okCount + ' kontrol v pořádku.');
  process.exit(1);
}
console.log('Vše v pořádku (' + okCount + ' kontrol).');
