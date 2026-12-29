// Píchačka: Cloud Functions (europe-west1). Logika, tvar dat a stavové kódy jsou v pichacky.js (testovatelné bez Firebase).
// pichacky = HTTP API appky, správy a provozu; pichackyPripominky = připomínka „Pořád měříš?“ a ranní shrnutí správcům.
'use strict';
const {onRequest} = require('firebase-functions/v2/https');
const {onSchedule} = require('firebase-functions/v2/scheduler');
const {defineSecret} = require('firebase-functions/params');
const {initializeApp} = require('firebase-admin/app');
const {getFirestore, FieldPath} = require('firebase-admin/firestore');
const {createHandler, createPripominky} = require('./pichacky');

initializeApp();
const db = getFirestore();

// Pepř pseudonymů (32+ bajtů, base64 nebo hex) v Secret Manageru; v emulátoru z functions/.secret.local nebo env.
// Chybí-li nebo je krátký, akce s číslem vrací 500 (náhradní se nikdy negeneruje). Postup v docs/NASAZENI.md.
const PEPR = defineSecret('PICHACKA_PEPR');
// Jen vlastní doména; localhost a 127.0.0.1 jen v emulátoru (testy), v cloudu ne
const ORIGINS = ['https://pichacka.app',
  ...(process.env.FUNCTIONS_EMULATOR === 'true' ? [/^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/] : [])];

// Klíče VAPID vygeneruje server sám při prvním push-klic (pichacky/_push); knihovna web-push se načte až při použití
exports.pichacky = onRequest({region: 'europe-west1', cors: ORIGINS, invoker: 'public', maxInstances: 5, timeoutSeconds: 30, secrets: [PEPR]},
  createHandler(db, {docId: FieldPath.documentId(), pepr: () => PEPR.value(), novyVapid: () => require('web-push').generateVAPIDKeys()}));

// Připomínky pracují jen s pseudonymy, pepř nepotřebují; loguje jen počty
const pripominky = createPripominky(db, {
  posli: (sub, zprava, {ttl, vapid}) => require('web-push').sendNotification(sub, JSON.stringify(zprava), {TTL: ttl, timeout: 10000,
    vapidDetails: {subject: 'https://pichacka.app/', publicKey: vapid.verejny, privateKey: vapid.soukromy}}),
});
exports.pichackyPripominky = onSchedule(
  {schedule: '*/15 * * * *', timeZone: 'Europe/Prague', region: 'europe-west1', maxInstances: 1, timeoutSeconds: 300},
  async () => { console.log('[pichacka] pripominky', JSON.stringify(await pripominky())); });
