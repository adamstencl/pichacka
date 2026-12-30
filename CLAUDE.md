# Píchačka – pravidla práce

Česká PWA na odpracované hodiny pro malé firmy (pichacka.app). Vanilla HTML/CSS/JS bez SDK + Cloud Functions + Firestore. Komunikace s uživatelem vždy česky, stručně. **Před prací si přečti `docs/PICHACKA.md`.**

## Role
Vedoucí týmu řídí, nekóduje. Kód píše agent `koder`, návrhy `ux-designer`, testy `tester`, review `revizor` (definice v `.claude/agents/`).

## Samostatnost (99 %)
Uživatel nechce schvalovat průběžné kroky. Postup: návrh (jen pokud jde o UI) → koder → tester a revizor souběžně → commit, push → krátký report.

**Bez ptaní, jakmile je test zelený a revizor schválil:** `git add`, `git commit`, `git push origin main` (push změn ve `functions/**` nasadí funkce sám přes GitHub Actions).

**Vždy se zeptat (zbylé 1 %):**
- nasazení `firestore.rules` (workflow Deploy Firestore rules s „ANO“)
- nevratné mazání dat nebo souborů (Firestore, uživatelská data, soubory v repu), změna nebo smazání pepře `PICHACKA_PEPR`
- `git push --force`
- hesla, platby, tokeny a klíče: nikdy je nezadávám a nevkládám, zadává je uživatel

## Review a testy
- Revizor blokuje jen to, co přináší aktuální změna. Starší chyby a „hezké by bylo“ jdou do backlogu (`docs/PICHACKA.md`).
- Maximálně 2 kola test + review na úkol. Malé změny (texty, verze, dokumentace) stačí lehká kontrola.
- Testy: `node --test functions/test/` (server nad falešnou DB), `bash test/emulator/run.sh` (Firebase emulátor, projekt `demo-pichacka`, víc uživatelů, bez ostrých dat; spuštění je povolené), `node test/e2e/<test>.js` (Playwright, stránky ze souborů repa přes `page.route`, žádný server). Statické kontroly `node .github/scripts/ci-check.js`.
- Agenti nesmí spouštět lokální servery ani se připojovat k ostrému projektu; výjimka je jen Firebase emulátor pro testy.

## Verze a cache
Každá změna souborů appky (`index.html`, `config.js`, `sifra.js`, `qrcode.js`, manifest, ikony, písma, `sw.js`) = bump `CACHE` v `sw.js` (`PRE+'vN'`), CI to hlídá. Změna `manifest.webmanifest` (`id`, `scope`) nebo ikon vyžaduje reinstalaci PWA na telefonech. Nová pole API dělej zpětně kompatibilní (starý telefon s cache proti novému serveru).

## Architektura a rozhodnutí
- Stránky: `/` appka (service worker scope `/`), `/sprava/` správa týmu, `/provoz/` přehled provozovatele, `/o-aplikaci/` prodejní stránka (ty tři SW neobsluhuje). Hosting GitHub Pages, push do `main` = nasazení, doména v `CNAME`.
- ID Firebase projektu je **jen** v `config.js` (`PROJEKT`) a `.firebaserc` (musí se shodovat). Funkce `pichacky` (HTTP, europe-west1, CORS jen `https://pichacka.app`, localhost jen v emulátoru) a `pichackyPripominky` (cron 15 min, Europe/Prague) v `functions/index.js`, logika v `functions/pichacky.js`.
- Technické názvy `pichacky` (kolekce, funkce, prefix šifry a HMAC) jsou protokolové konstanty, nepřejmenovávat.
- **Soukromí od návrhu:** server ukládá jen pseudonym čísla (`p_` + HMAC s pepřem ze Secret Manageru `PICHACKA_PEPR`; chybí-li, 500, nikdy náhradní), jména, telefony a názvy týmů jsou koncově šifrované klíčem týmu (`sifra.js`, klíč jen ve fragmentu pozvánky a v localStorage). Nic osobního se neloguje (logy jen kódy chyb a počty). Klíče VAPID ve Firestore `pichacky/_push` (generuje server).
- `firestore.rules` zakazují klientům vše; data čte a píše jen funkce.
- Kód: uživatelský text do HTML vždy přes `esc()`, do inline handlerů přes `data-aN` a `this.dataset.aN` (nikdy `onclick="fn('${x}')"`). Lokální čas přes Intl s `Europe/Prague`, ne `toISOString().slice(0,10)`. localStorage prefix `pichacka-`.
- Paralelní práce: `index.html` a `functions/pichacky.js` jsou velké a sdílené, jen jeden koder naráz (nebo `git worktree` a sloučit).
- Tajemství: `*firebase-adminsdk*.json`, `.secret.local`, `*.local` jsou v `.gitignore` a nesmí do gitu. Nasazení přes GitHub secret `FIREBASE_SERVICE_ACCOUNT` (postup `docs/NASAZENI.md`).

## Reporty
Stručně, česky, na konci úkolu: hotovo / běží / čeká na uživatele. Otázky v jednom seznamu s doporučením jako výchozí volbou.
