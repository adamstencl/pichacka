# Klientské testy (Playwright)

Stránky se obsluhují přímo ze souborů repa přes `page.route` na `https://pichacka.app/**` (žádný lokální server), API funkce (`https://*.cloudfunctions.net/**`) obsluhuje skutečný `functions/pichacky.js` nad falešnou Firestore (`functions/test/fake-firestore.js`) s testovacím pepřem. Service worker je v testech vypnutý.

```
NODE_PATH=$(npm root -g) node test/e2e/sifra.js
```

Potřeba: Node 22+, Playwright s Chromiem (globálně, `npm i -g playwright && npx playwright install chromium`). Snímky obrazovky jdou do `test/e2e/shots/` (v `.gitignore`). Každý test vypíše řádky `PASS`/`FAIL`/`WARN` a na konci `FAILS n`; kód ukončení 1 = něco selhalo.

| Test | Co ověřuje | Doba |
|---|---|---|
| `sifra.js` | šéf založí tým → kód pro obnovu → pozvánka s klíčem → členové → správa bez klíče ukáže „Člen N“ → zadání kódu → jména; provoz | ~1 min |
| `firma.js` | firma o 10 lidech na různých zařízeních: registrace, pozvánka, opsaný kód, druhý telefon, offline píchání, výkaz CSV, provoz, smazání; celá DB a všechny požadavky bez čísel, jmen, klíče a PINu | ~3 min |
| `klient.js` | panel „Kdy jsi skončil?“, pípnutí po 14 h, víc zařízení, offline, odběr oznámení (push) | ~2 min |
| `konec.js` | zapomenutý konec: obvyklý čas, Opravit konec, #konec z připomínky | ~1 min |
| `presun.js` | přesun na pichacka.app: pozvánka a QR (dekódovaný), 404.html se stavem 404 (pozvánka a #pichnout přes neznámou cestu), žádné staré jméno ve viditelném textu, soubory ke stažení, manifest a ikony, service worker (FILES v cache, offline start, push url, ťuknutí na oznámení) | ~2 min |
| `vesta-main.js`, `vesta-sprava.js`, `vesta-provoz.js` | rozložení „reflexní vesta“ na 8 zařízeních ve světlém i tmavém režimu: přetečení, oříznutý text, překryvy, kontrast AA, dotykové plochy, safe-area | 10–15 min každý |

`lib.js` je společná knihovna (server nad falešnou DB, kontext prohlížeče, šifrování testovacích dat stejně jako `sifra.js`, audit rozložení). Všechny testy končí kódem 1, když je aspoň jeden FAIL. Známé výjimky jsou v testu vyjmenované s komentářem: lepivá časová osa správy (`#osa` přes `#lidi`, `vesta-sprava.js`, `OSA`). Kontrola výřezu bere jen viditelnou část prvku (scrollující seznam kroků v `#jakDlg` v landscape už nehlásí).

`presun.js` dekóduje QR přes `jsqr` a `pngjs` (devDependencies v `test/e2e/package.json`, jednou `cd test/e2e && npm install`); bez nich ty kontroly přeskočí s WARN. Oznámení (push) potřebují nový headless (`channel: 'chromium'`, výchozí v `presun.js`, jinak `CH=…`); ve starém headless shellu se přeskočí s WARN.
