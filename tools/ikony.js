// Vygeneruje ikony Píchačky z loga „reflexní vesta“ (černý zaoblený čtverec se žlutým #E4F222 čtvercem uvnitř,
// stejné jako token --logo v index.html). Kreslí Chromium z Playwrightu (node nemá canvas).
// Spuštění z kořene repa: node tools/ikony.js   (Playwright: npm i -g playwright, nebo NODE_PATH na globální node_modules)
// Výstup: icon-192.png, icon-512.png (any, průhledné rohy), icon-maskable-512.png (celoplošné, logo v bezpečné zóně 80 %),
// apple-touch-icon.png 180 (celoplošné, iOS si rohy zaoblí sám), favicon.svg, favicon.ico (16, 32, 48 jako PNG uvnitř ICO).
'use strict';
const fs = require('fs'), path = require('path');
const {chromium} = require('playwright');
const ROOT = path.join(__dirname, '..');
const INK = '#111111', VESTA = '#E4F222';

// logo ve viewBoxu 32 × 32 (jako --logo): rx 8, žlutý čtverec 12 × 12 na 10, rx 3
const LOGO = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="${INK}"/><rect x="10" y="10" width="12" height="12" rx="3" fill="${VESTA}"/></svg>`;
// celoplošná varianta: černé pozadí bez zaoblení, žlutý čtverec o straně `podil` z celku uprostřed
function plna(podil) {
  const s = 100 * podil, o = (100 - s) / 2, r = s / 4;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="${INK}"/><rect x="${o}" y="${o}" width="${s}" height="${s}" rx="${r}" fill="${VESTA}"/></svg>`;
}
// maskable: bezpečná zóna je kruh o průměru 80 % (Android ořízne až na něj); čtverec 30 % má rohy hluboko uvnitř
const MASKABLE = plna(0.30), APPLE = plna(0.34);

const VYSTUP = [
  ['icon-192.png', LOGO, 192], ['icon-512.png', LOGO, 512], ['icon-maskable-512.png', MASKABLE, 512], ['apple-touch-icon.png', APPLE, 180],
];

// ICO s PNG uvnitř (podporují všechny současné prohlížeče): hlavička 6 B, 16 B na obrázek, pak data
function ico(pngy) {
  const hlava = Buffer.alloc(6 + 16 * pngy.length);
  hlava.writeUInt16LE(0, 0); hlava.writeUInt16LE(1, 2); hlava.writeUInt16LE(pngy.length, 4);
  let posun = hlava.length;
  pngy.forEach(([n, data], i) => {
    const o = 6 + 16 * i;
    hlava.writeUInt8(n >= 256 ? 0 : n, o); hlava.writeUInt8(n >= 256 ? 0 : n, o + 1);
    hlava.writeUInt16LE(1, o + 4); hlava.writeUInt16LE(32, o + 6);
    hlava.writeUInt32LE(data.length, o + 8); hlava.writeUInt32LE(posun, o + 12);
    posun += data.length;
  });
  return Buffer.concat([hlava, ...pngy.map(x => x[1])]);
}

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage();
  const vykresli = async (svg, n) => {
    await p.setViewportSize({width: n, height: n});
    await p.setContent(`<!doctype html><style>html,body{margin:0;background:transparent}svg{display:block;width:${n}px;height:${n}px}</style>${svg}`);
    return p.screenshot({omitBackground: true, clip: {x: 0, y: 0, width: n, height: n}});
  };
  for (const [soubor, svg, n] of VYSTUP) {
    fs.writeFileSync(path.join(ROOT, soubor), await vykresli(svg, n));
    console.log(soubor, n + ' × ' + n);
  }
  fs.writeFileSync(path.join(ROOT, 'favicon.svg'), LOGO + '\n');
  const male = [];
  for (const n of [16, 32, 48]) male.push([n, await vykresli(LOGO, n)]);
  fs.writeFileSync(path.join(ROOT, 'favicon.ico'), ico(male));
  console.log('favicon.svg, favicon.ico (16, 32, 48)');
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
