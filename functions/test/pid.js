// Pomůcky testů Píchačky: testovací pepř, pseudonym čísla (nezávisle na serveru, stejný předpis) a falešný šifrový text.
'use strict';
const crypto = require('crypto');
const B32 = 'abcdefghijklmnopqrstuvwxyz234567';
// Pepř jen pro testy (v provozu je v Secret Manageru PICHACKA_PEPR); handler ho dostane přes deps.pepr
const TEST_PEPR = Buffer.alloc(32, 0x5a).toString('base64');
// 'p_' + prvních 130 bitů HMAC-SHA256(pepř, 'pichacky:' + číslo) v base32. První parametr (db) je jen kvůli starým voláním.
function pid(_db, cislo, pepr = TEST_PEPR) {
  const h = crypto.createHmac('sha256', Buffer.from(pepr, 'base64')).update('pichacky:' + cislo).digest('hex');
  let v = BigInt('0x' + h) >> 126n, s = '';
  for (let i = 0; i < 26; i++) { s = B32[Number(v & 31n)] + s; v >>= 5n; }
  return 'p_' + s;
}
// Šifrový text, jak ho posílá klient (base64url, 39–240 znaků); v testech čitelný přes zS
const S = (t) => Buffer.from('sifra|' + t + '|' + '.'.repeat(30)).toString('base64url');
const zS = (s) => typeof s === 'string' ? Buffer.from(s, 'base64url').toString().split('|')[1] : s;
module.exports = {pid, S, zS, TEST_PEPR};
