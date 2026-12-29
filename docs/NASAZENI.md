# Nasazení Píchačky (pro Adama, krok za krokem)

Jednorázové nastavení nového Firebase projektu, tajemství, GitHub Actions a domény **pichacka.app**. Hesla, klíče a platby zadáváš jen ty; nikam je nevkládej do chatu ani do repa.

Projekt: ID `pichacka-78508`, číslo `63159566572`.

Pořadí: 1 projekt → 2 pepř → 3 ID projektu do repa (hotovo) → 4 servisní účet a GitHub → 5 funkce a pravidla → 6 GitHub Pages a DNS → 7 přístup do provozu → 8 kontrola.

## 1) Firebase projekt (asi 10 min)

1. Otevři https://console.firebase.google.com/ → **Přidat projekt** (Add project).
2. Název `pichacka`, Google Analytics vypni. Projekt už existuje: ID **`pichacka-78508`**, číslo projektu **`63159566572`** (obojí je doplněné níž i v repu).
3. Vlevo dole **Upgrade** → tarif **Blaze** (platba podle využití; bez něj Cloud Functions nefungují). Doporučení: v Google Cloud → Billing → Budgets nastav rozpočet třeba 100 Kč měsíčně s upozorněním e-mailem.
4. Vlevo **Build → Firestore Database → Vytvořit databázi** (Create database): edice Standard, režim **Native**, umístění **europe-west1 (Belgie)**, režim pravidel **produkční** (production mode). Umístění nejde později změnit.
5. Authentication, Hosting ani Storage nezapínej, Píchačka je nepoužívá.

## 2) Pepř v Secret Manageru (asi 5 min)

Pepř je tajný klíč, ze kterého server dělá pseudonymy telefonních čísel. Vytvoří se jednou a **už nikdy se nemění ani nemaže** (jinak se všechna čísla tváří jako nová a lidé přijdou o profily).

1. Otevři https://console.cloud.google.com/ a nahoře vyber projekt `pichacka-78508`.
2. Vpravo nahoře ikona **Cloud Shell** (terminál `>_`), počkej, až naběhne. Pro jistotu nastav projekt: `gcloud config set project pichacka-78508`
3. Zapni potřebná API (jeden příkaz, trvá asi minutu):
   ```
   gcloud services enable compute.googleapis.com secretmanager.googleapis.com cloudfunctions.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com run.googleapis.com cloudscheduler.googleapis.com eventarc.googleapis.com pubsub.googleapis.com firestore.googleapis.com cloudbilling.googleapis.com firebaserules.googleapis.com
   ```
4. Vytvoř pepř (32 náhodných bajtů, nikde se nezobrazí):
   ```
   openssl rand -base64 32 | tr -d '\n' | gcloud secrets create PICHACKA_PEPR --replication-policy=automatic --data-file=-
   ```
5. Povol funkcím pepř číst (runtime účet funkcí je výchozí účet Compute Engine `63159566572-compute@…`, vzniká se zapnutím `compute.googleapis.com` v bodě 3):
   ```
   gcloud secrets add-iam-policy-binding PICHACKA_PEPR --member="serviceAccount:63159566572-compute@developer.gserviceaccount.com" --role=roles/secretmanager.secretAccessor
   ```
6. Kontrola: `gcloud secrets versions list PICHACKA_PEPR` ukáže jednu verzi `enabled`. Hodnotu nevypisuj.

Zálohu pepře si neukládej do počítače. Kdyby někdy bylo nutné ho obnovit, bez původní hodnoty to nejde; proto tajemství nemaž.

## 3) ID projektu do repa (hotovo)

ID `pichacka-78508` je doplněné na obou místech:
- `.firebaserc` → `"default": "pichacka-78508"`
- `config.js` → `const PROJEKT = 'pichacka-78508';`

CI hlídá, že se obě hodnoty shodují (workflow nasazení odmítne zástupné ID s `TODO` nebo `demo-`). Při pozdější změně `config.js` zvednout `CACHE` v `sw.js`.

## 4) Servisní účet pro GitHub Actions (asi 10 min)

### A) Účet a role
1. Google Cloud → menu ☰ → **IAM a správa → Servisní účty** → **+ Vytvořit servisní účet**.
2. Název `github-deploy` → **Vytvořit a pokračovat**.
3. Přidej role (Vybrat roli → hledat název; další přes **+ Přidat další roli**):
   - **Firebase Admin** (`roles/firebase.admin`) – projekt a pravidla Firestore
   - **Cloud Functions Admin** (`roles/cloudfunctions.admin`) – vytvoření a aktualizace funkcí
   - **Cloud Run Admin** (`roles/run.admin`) – funkce 2. generace běží na Cloud Run
   - **Cloud Scheduler Admin** (`roles/cloudscheduler.admin`) – plánovaná funkce `pichackyPripominky`
   - **Service Account User** (`roles/iam.serviceAccountUser`) – nasazení pod runtime účtem funkcí
   - **Artifact Registry Administrator** (`roles/artifactregistry.admin`) – obrazy funkcí a cleanup policy
   - **Cloud Build Editor** (`roles/cloudbuild.builds.editor`) – sestavení funkcí
   - **Service Usage Consumer** (`roles/serviceusage.serviceUsageConsumer`) – CLI ověřuje zapnutá API
   - **Secret Manager Viewer** (`roles/secretmanager.viewer`) – CLI při nasazení ověřuje, že tajemství `PICHACKA_PEPR` existuje (hodnotu číst nemusí)
4. **Pokračovat** → **Hotovo**.

Záloha: kdyby nasazení selhalo na `secretmanager.versions.access`, přidej účtu ještě **Secret Manager Secret Accessor** (`roles/secretmanager.secretAccessor`) a dej **Re-run failed jobs**. Bez potřeby ho nepřidávej: bez něj účet nasazení hodnotu pepře přečíst nemůže, a to je cíl.

Kdyby první nasazení selhalo na jiném oprávnění, log v GitHubu (Actions → červený běh → červený krok) píše přesné oprávnění, např. `secretmanager.secrets.setIamPolicy denied`; doplň odpovídající roli (u tajemství pak **Secret Manager Admin**, `roles/secretmanager.admin`) a dej **Re-run failed jobs**. Role nešlo z tohoto prostředí ověřit živě. Kdyby CLI chtělo zapínat API, zkontroluj krok 2.3.

### B) JSON klíč
1. Klikni na účet `github-deploy@pichacka-78508.iam.gserviceaccount.com` → záložka **Klíče** → **Přidat klíč → Vytvořit nový klíč → JSON**.
2. Stáhne se soubor `.json`. Nikam ho neposílej, nevkládej do složky projektu ani do chatu.

### C) Klíč do GitHubu
1. GitHub → repo **pichacka** → **Settings → Secrets and variables → Actions → New repository secret**.
2. Name přesně `FIREBASE_SERVICE_ACCOUNT`, Secret = celý obsah souboru `.json` (Ctrl+A, Ctrl+C, Ctrl+V) → **Add secret**.
3. Stažený soubor smaž a vyprázdni Koš.

## 5) Funkce a pravidla

1. **Funkce:** po pushi kroku 3 do `main` se nasadí samy (workflow **Deploy functions**), nebo ručně: Actions → Deploy functions → **Run workflow**. Zelená fajfka za 3–5 min. Hláška „could not set up cleanup policy“ je jen varování.
2. **Pravidla Firestore** (zakazují klientům vše, data čte jen funkce): Actions → **Deploy Firestore rules** → Run workflow → do pole `confirm` napiš přesně `ANO`.
3. Kontrola funkce: v prohlížeči otevři `https://europe-west1-pichacka-78508.cloudfunctions.net/pichacky` – odpověď `{"ok":false}` (chyba 405) je v pořádku: funkce běží, jen čeká POST.
4. Plánovaná funkce: Google Cloud → **Cloud Scheduler** ukáže úlohu `firebase-schedule-pichackyPripominky-europe-west1` každých 15 min.

## 6) GitHub Pages a doména pichacka.app (Forpsi)

### A) Ověření domény u GitHubu (doporučené, brání převzetí domény)
1. GitHub → vpravo nahoře tvůj profil → **Settings → Pages** (v sekci Code, planning, and automation) → **Add a domain** → `pichacka.app` → **Add domain**.
2. GitHub ukáže TXT záznam: jméno `_github-pages-challenge-adamstencl` a hodnotu.
3. V administraci Forpsi → domény → `pichacka.app` → **DNS záznamy** → přidej **TXT** se jménem `_github-pages-challenge-adamstencl` a tou hodnotou.
4. Po pár minutách v GitHubu **Verify**.

### B) DNS záznamy u Forpsi
Smaž výchozí A/AAAA záznamy domény (parkovací stránka Forpsi) a přidej:

| Typ | Jméno | Hodnota |
|---|---|---|
| A | `@` (prázdné) | `185.199.108.153` |
| A | `@` | `185.199.109.153` |
| A | `@` | `185.199.110.153` |
| A | `@` | `185.199.111.153` |
| AAAA | `@` | `2606:50c0:8000::153` |
| AAAA | `@` | `2606:50c0:8001::153` |
| AAAA | `@` | `2606:50c0:8002::153` |
| AAAA | `@` | `2606:50c0:8003::153` |
| CNAME | `www` | `adamstencl.github.io.` |

Doména `.app` funguje jen přes HTTPS (HSTS), dokud GitHub nevydá certifikát, stránka se neotevře. To je normální.

### C) Pages v repu
1. Repo **pichacka → Settings → Pages**.
2. **Source: Deploy from a branch**, Branch **main**, složka **/ (root)** → Save.
3. **Custom domain:** `pichacka.app` → Save (soubor `CNAME` už v repu je). Počkej na zelené „DNS check successful“.
4. Až to půjde, zaškrtni **Enforce HTTPS** (certifikát se vydává 15 min až pár hodin).
5. Kontrola: https://pichacka.app/ , https://pichacka.app/sprava/ , https://www.pichacka.app/ (přesměruje).

## 7) Přístup do přehledu provozu (`/provoz/`)

1. V appce (https://pichacka.app/) si založ profil svým číslem a PINem **aspoň 6 číslic**.
2. Otevři https://pichacka.app/provoz/ a přihlas se. Stránka odpoví „Bez přístupu“ a ukáže „ID tohoto účtu pro dokument _provoz: p_…“. ID si zkopíruj.
3. Konzole Firebase → Firestore Database → **Začít kolekci / + Přidat dokument** v kolekci `pichacky` → ID dokumentu `_provoz` → pole `cisla`, typ **array**, v něm položka typu **string** = zkopírované ID → Uložit.
4. Obnov stránku provozu, ukáže přehled. Telefonní číslo do `_provoz` nepiš, nefunguje.

## 8) Kontrola na telefonu
- Android (Chrome): otevři https://pichacka.app/ → menu → **Nainstalovat aplikaci**; jméno „Píchačka“, žlutočerná ikona.
- iPhone (Safari): Sdílet → **Přidat na plochu** (oznámení jen takhle, iOS 16.4+).
- Pípnutí: QR nebo NFC čip s adresou `https://pichacka.app/#pichnout` (vygeneruješ v appce v účtu „QR kód a nálepka k čipu“).

## Co kde je
| Co | Kde |
|---|---|
| ID projektu | `.firebaserc`, `config.js` |
| Pepř | Secret Manager `PICHACKA_PEPR` (jen Google Cloud) |
| Klíče VAPID (oznámení) | Firestore `pichacky/_push`, vygeneruje je server sám |
| Klíč nasazení | GitHub secret `FIREBASE_SERVICE_ACCOUNT` |
| Přístup do provozu | Firestore `pichacky/_provoz.cisla` |

Bezpečnost: klíč servisního účtu rotuj jednou ročně nebo při podezření na únik (Servisní účty → github-deploy → Klíče → smazat starý, vytvořit nový, vložit do secretu).
