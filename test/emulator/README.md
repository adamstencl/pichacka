# Testy v emulátoru (více uživatelů)

Skutečná funkce `pichacky` běží v emulátoru Cloud Functions a volá se přes HTTP jako z prohlížeče, data jsou v emulátoru Firestore. Projekt **`demo-pichacka`** (prefix `demo-` = jen emulátor, bez přihlášení, cloud ho odmítne), žádná ostrá data.

```
bash test/emulator/run.sh                                   # všechny scénáře
bash test/emulator/run.sh test/emulator/vice-hracu.test.mjs # jen jeden soubor
```

**Pozor:** nikdy dva běhy naráz (dva emulátory = stejné porty 8080/5001 a jedna databáze, scénáře si ji navzájem mažou). Soubory scénářů běží po sobě (`--test-concurrency=1`).

Potřeba: Java 21+, Node 22+, firebase-tools 15 (z PATH, z `$FIREBASE_BIN`, jinak přes `npx firebase-tools@15`). `run.sh` doinstaluje `functions/node_modules`, pokud chybí.

**Pepř:** emulátor funkcí dá funkci tajemství `PICHACKA_PEPR` ze souboru `functions/.secret.local` (v `.gitignore`). Když soubor chybí, `run.sh` ho vytvoří s náhodným pepřem. Stejnou hodnotu dostanou testy v proměnné prostředí a počítají z ní pseudonymy nezávisle na serveru.

## Soubory
- `run.sh` – spustí `firebase emulators:exec --only firestore,functions` a v něm `node --test` nad `scenare.test.mjs` a `vice-hracu.test.mjs` (nebo nad soubory z argumentů).
- `lib.mjs` – pomůcky: `volej` (HTTP), `vycisti` (smaže celou DB emulátoru, vrátí klíče VAPID), `Clovek` a `Telefon` (profil, přihlášení dalšího zařízení, `sync`, `pipni` jako appka), `zalozTym` / `pripoj` / `prehled` (se skutečným `sifra.js`: klíč týmu jen v testu, server dostane šifry), `provozovatel` (zápis do `_provoz`), `nalezySoukromi` (projde celou DB včetně podkolekcí a hledá čitelná čísla, jména, názvy, PINy a pepř), `createPripominky` (plánovaná funkce se v emulátoru sama nespustí, volá se přímo s falešným odesílačem a časem).
  Dál: `udelejSpravce(tym, clovek)` (povýšení + stránka správy), `odejdi(clovek)`, `uprav(sprava, koho, radek|null, {start, end} | {del: true})` (tym-uprav),
  `zmena(radek, o, kdy)` (změna jako z telefonu s `z` = verze ze serveru), `zaznamy(clovek, {bez})` (výpis záznamů z DB podle začátku),
  `radkyClena(prehled, clovek)`, `soubezne(n, ulohy)` (nejvýš n požadavků naráz), `bezUdaju(lidi, nazvy)` (konec scénáře: kontrola soukromí),
  `telefon.offline = true` (změny čekají ve `telefon.fronta`, první `sync()` se signálem je pošle).
- `scenare.test.mjs` – scénáře; každý začíná prázdnou DB (stropy zakládání jsou za hodinu) a končí kontrolou soukromí celé DB.
- `vice-hracu.test.mjs` – scénáře od testera: (a) 3 firmy × 8 lidí pípají 7:00–7:05 se souběhem 8 (dvojité čtení čipu, ztracené odpovědi), přehledy a provoz; (b) přechod z firmy A do B (A vidí jen do odchodu, B jen po něm, ani oprava, smazání, historie); (c) oprava správce proti 3 offline změnám člena; (d) dva správci nad stejným záznamem (409, smazání proti opravě, dva ruční záznamy do stejného času, odebrání správcovství během opravy).

**Každý soubor scénářů musí mít `before(pripraveno)` a `beforeEach(vycisti)`**, i podtesty (`t.test`) si DB čistí samy, jinak zdědí data předchozího scénáře a narazí na stropy zakládání (za hodinu) nebo obsazená čísla.

## Scénáře
1. Firma: šéf + 10 lidí se registrují naráz, pozvánka, souběžné připojení, píchání, přehled (jména a telefony dešifruje jen správce), člen přehled nevidí.
2. Dva telefony jednoho člověka: `vice`, souběžné spuštění i ukončení, novější `u` vyhrává, oba telefony mají stejný stav.
3. Dvě firmy vedle sebe: správce A nevidí ani neopraví nic z B (404), klíč B nedešifruje A, člen A s kódem B dostane 409; provoz vidí obě firmy jen v počtech, bez šifer, kódů a pseudonymů.
4. Oprava správce proti offline telefonu: sloučení podle `z` (projde jen chybějící konec), starý klient bez `z` správce nepřepíše, historie oprav, překryv 422, souběh dvou oprav 409.
5. Zapomenutý konec: připomínka „Pořád měříš?“ (tag `pichacka-konec`, url `/#konec`), znovu ne, uzavření odhadem 8 h, ranní shrnutí v 7:05 Praha, mrtvý odběr (410) se smaže.
6. Smazání profilu: klíč správy 401, špatný PIN, smaže profil, záznamy i historii, číslo je volné a nový majitel nic nevidí; poslední správce 409, po odebrání členů projde a tým i kód zmizí.
7. Zámek PINu po 5 chybách (15 min, i správný PIN 423), souběžné pokusy se všechny započítají, cizí číslo nic neprozradí.
8. Celá DB po kombinaci všeho výše: žádné čitelné číslo, jméno, název, PIN ani pepř.

Nový scénář: `test('…', async () => { … await bezUdaju(lidi, [nazvy]); })` v `scenare.test.mjs`. Adresu funkce jde přepsat `FUNCTIONS_EMULATOR_HOST` (výchozí `127.0.0.1:5001`).
