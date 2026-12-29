// Píchačka: konfigurace na jednom místě. PROJEKT = ID Firebase projektu (stejné jako "default" v .firebaserc, hlídá CI).
// Na localhost a 127.0.0.1 jde API na /api/pichacky (testy a vývoj), jinak na Cloud Function v europe-west1.
// Načítá ho appka (/), správa (/sprava/) i provoz (/provoz/); service worker ho má v cache (FILES v sw.js).
self.PICHACKA = (() => {
  const PROJEKT = 'pichacka-78508';
  const mistni = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  return Object.freeze({
    projekt: PROJEKT,
    api: mistni ? '/api/pichacky' : 'https://europe-west1-' + PROJEKT + '.cloudfunctions.net/pichacky',
    web: 'https://pichacka.app', // odkazy v pozvánkách a čipech
  });
})();
