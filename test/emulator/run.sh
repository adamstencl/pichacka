#!/usr/bin/env bash
# Testy serveru Píchačky ve Firebase emulátoru: skutečná funkce `pichacky` přes HTTP + Firestore, víc uživatelů naráz.
# Projekt demo-pichacka = jen emulátor (prefix demo- odmítne cloud), bez přihlášení a bez ostrých dat. Potřebuje Javu 21 a Node 22+.
# Použití: bash test/emulator/run.sh [soubory scénářů]   (bez argumentů všechny; firebase-tools z PATH, z $FIREBASE_BIN, jinak přes npx firebase-tools@15)
# Nespouštět dva emulátory naráz (stejné porty i databáze).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"
[ -d functions/node_modules ] || (cd functions && npm ci --no-audit --no-fund)
FB="${FIREBASE_BIN:-$(command -v firebase || true)}"
[ -n "$FB" ] || FB="npx --yes firebase-tools@15"
# Pojistka: nikdy proti ostrému projektu
export GCLOUD_PROJECT=demo-pichacka
# Testovací pepř pro emulátor: z functions/.secret.local (gitignore), jinak nový náhodný (jen pro tenhle stroj).
# Emulátor funkcí ho dá funkci jako secret PICHACKA_PEPR, testy z něj počítají pseudonymy.
SECRET=functions/.secret.local
if [ ! -f "$SECRET" ]; then
  echo "PICHACKA_PEPR=$(node -e "process.stdout.write(require('crypto').randomBytes(32).toString('base64'))")" > "$SECRET"
fi
PICHACKA_PEPR="$(sed -n 's/^PICHACKA_PEPR=//p' "$SECRET" | head -n1)"
export PICHACKA_PEPR
$FB emulators:exec --project demo-pichacka --only firestore,functions \
  "node --test --test-concurrency=1 ${*:-test/emulator/scenare.test.mjs test/emulator/vice-hracu.test.mjs}"
