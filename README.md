# Píchačka

Docházka pro malé firmy: pípneš telefonem na čip nebo QR kód, čas běží; pípneš znovu, čas je zapsaný. Funguje i bez signálu. Šéf vidí hodiny týmu ve správě, provozovatel služby nezná jména ani telefonní čísla (pseudonymy a koncové šifrování).

- Appka: https://pichacka.app/
- Správa týmu: https://pichacka.app/sprava/
- Přehled provozu: https://pichacka.app/provoz/ (jen provozovatel)
- O aplikaci: https://pichacka.app/o-aplikaci/ (prodejní stránka pro firmy)

## Struktura
| Cesta | Co to je |
|---|---|
| `index.html`, `sw.js`, `manifest.webmanifest`, ikony, `fonts/` | PWA (jeden soubor HTML/CSS/JS, service worker se scope `/`) |
| `config.js` | ID Firebase projektu a adresa funkce (jediné místo) |
| `sifra.js`, `qrcode.js` | koncové šifrování jmen (WebCrypto), generátor QR |
| `sprava/`, `provoz/` | stránka správce a přehled provozovatele |
| `o-aplikaci/` | prodejní stránka „O aplikaci“ (statická, bez skriptů) |
| `functions/` | Cloud Functions: `pichacky` (API) a `pichackyPripominky` (připomínky) |
| `firestore.rules`, `firestore.indexes.json`, `firebase.json`, `.firebaserc` | Firebase (klient do databáze nesmí) |
| `test/emulator/` | scénáře více uživatelů ve Firebase emulátoru |
| `test/e2e/` | klientské testy v Playwright |
| `tools/ikony.js` | generátor ikon |
| `docs/` | `PICHACKA.md` (technický popis), `NASAZENI.md` (první nasazení) |

## Testy
```
node --test functions/test/                       # server nad falešnou DB (bez závislostí)
bash test/emulator/run.sh                         # emulátor demo-pichacka (Java 21, firebase-tools 15)
NODE_PATH=$(npm root -g) node test/e2e/sifra.js   # Playwright (globálně nainstalovaný)
node .github/scripts/ci-check.js                  # statické kontroly
```

## Nasazení
Push do `main` nasadí stránky (GitHub Pages) a při změně `functions/**` i funkce (GitHub Actions). Pravidla Firestore jen ručně (workflow s potvrzením „ANO“). První nastavení projektu, tajemství a domény: `docs/NASAZENI.md`.

Písma Barlow a Barlow Condensed: SIL Open Font License (`fonts/OFL.txt`). Knihovna qrcode-generator: MIT (hlavička `qrcode.js`).
