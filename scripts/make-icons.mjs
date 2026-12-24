// Draws the Fynero app icons in the Arc 2 look: a white card on the blue header-band gradient, with the same soft rings as the app.
// Run: node scripts/make-icons.mjs   (needs the "sharp" dev dependency)
import sharp from 'sharp';
import fs from 'node:fs';
const OUT = new URL('../public', import.meta.url).pathname;

const defs = `<defs>
  <clipPath id="cl"><rect x="0" y="0" width="300" height="192" rx="30"/></clipPath>
  <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3D59FF"/><stop offset=".6" stop-color="#1D2FB4"/><stop offset="1" stop-color="#131E80"/></linearGradient>
  <linearGradient id="cardf" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#D9DFFF"/></linearGradient>
  <linearGradient id="chip" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#F6E3AE"/><stop offset=".55" stop-color="#E0B85C"/><stop offset="1" stop-color="#B98A2E"/></linearGradient>
  <filter id="sh" x="-30%" y="-30%" width="160%" height="170%"><feDropShadow dx="0" dy="16" stdDeviation="14" flood-color="#070C45" flood-opacity=".5"/></filter>
</defs>`;

// soft rings in the top-right corner, the same decoration as the header band
const rings = `<g fill="none" stroke="#FFFFFF" stroke-opacity=".10" stroke-width="2">
  <circle cx="470" cy="30" r="110"/><circle cx="470" cy="30" r="170"/><circle cx="470" cy="30" r="230"/><circle cx="470" cy="30" r="290"/>
</g><circle cx="470" cy="30" r="105" fill="#FFFFFF" fill-opacity=".10"/>`;

const card = (s = 1, y = 262) => `
  <g transform="translate(256 ${y}) rotate(-8) scale(${s}) translate(-150 -96)" filter="url(#sh)">
    <rect width="300" height="192" rx="30" fill="url(#cardf)"/>
    <g clip-path="url(#cl)" fill="none" stroke="#2F4BF2" stroke-opacity=".16" stroke-width="2.4">
      <circle cx="262" cy="30" r="40"/><circle cx="262" cy="30" r="66"/><circle cx="262" cy="30" r="92"/><circle cx="262" cy="30" r="118"/>
    </g>
    <rect x="30" y="38" width="58" height="44" rx="9" fill="url(#chip)"/>
    <path d="M30 60h58M59 38v44" stroke="#8A6420" stroke-width="2.2" stroke-opacity=".55"/>
    <rect x="30" y="128" width="132" height="13" rx="6.5" fill="#2037D6"/>
    <rect x="30" y="152" width="74" height="9" rx="4.5" fill="#2037D6" fill-opacity=".38"/>
  </g>`;

const svg = (round, s) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${defs}<rect width="512" height="512" rx="${round ? 112 : 0}" fill="url(#bg)"/>${rings}${card(s)}</svg>`;
const badge = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><g transform="translate(48 48) rotate(-8)"><rect x="-34" y="-22" width="68" height="44" rx="8" fill="#fff"/><rect x="-26" y="-12" width="14" height="11" rx="2.5" fill="#000"/><rect x="-26" y="8" width="28" height="4" rx="2" fill="#000"/></g></svg>`;

(async () => {
  fs.writeFileSync(`${OUT}/favicon.svg`, svg(true, 1.12));
  const any = Buffer.from(svg(true, 1.1)), mask = Buffer.from(svg(false, 0.84));
  await sharp(any).resize(512, 512).png().toFile(`${OUT}/icons/icon-512.png`);
  await sharp(any).resize(192, 192).png().toFile(`${OUT}/icons/icon-192.png`);
  await sharp(mask).resize(512, 512).png().toFile(`${OUT}/icons/maskable-512.png`);
  // iPhone rounds the corners itself, so the home-screen icon is a full square
  await sharp(Buffer.from(svg(false, 1.02))).resize(180, 180).png().toFile(`${OUT}/icons/apple-touch-icon.png`);
  await sharp(Buffer.from(badge)).resize(96, 96).png().toFile(`${OUT}/icons/badge-96.png`);
  console.log('icons written');
})();
