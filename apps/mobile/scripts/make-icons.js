// Vẽ icon app Chấm Công: icon.png (1024), adaptive-icon.png (nền trong, vùng an toàn), splash-icon.png, favicon.png
const sharp = require('sharp');
const path = require('path');
const OUT = process.argv[2];
const glyph = (s = 1) => `
  <g transform="translate(512 512) scale(${s}) translate(-512 -512)">
    <circle cx="512" cy="540" r="250" fill="none" stroke="#fff" stroke-width="64"/>
    <path d="M512 400v150l95 62" fill="none" stroke="#fff" stroke-width="64" stroke-linecap="round" stroke-linejoin="round"/>
    <rect x="452" y="210" width="120" height="70" rx="22" fill="#fff"/>
    <circle cx="720" cy="330" r="92" fill="#f59e0b" stroke="#fff" stroke-width="26"/>
    <path d="M676 330l32 32 58-62" fill="none" stroke="#fff" stroke-width="30" stroke-linecap="round" stroke-linejoin="round"/>
  </g>`;
const bg = `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0f766e"/><stop offset="1" stop-color="#14b8a6"/></linearGradient></defs>`;
const full = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024">${bg}<rect width="1024" height="1024" fill="url(#g)"/>${glyph(1)}</svg>`;
const fg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024">${glyph(0.62)}</svg>`;
(async () => {
  await sharp(Buffer.from(full)).png().toFile(path.join(OUT, 'icon.png'));
  await sharp(Buffer.from(fg)).png().toFile(path.join(OUT, 'adaptive-icon.png'));
  await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024">${glyph(0.8)}</svg>`)).png().toFile(path.join(OUT, 'splash-icon.png'));
  await sharp(Buffer.from(full)).resize(48, 48).png().toFile(path.join(OUT, 'favicon.png'));
  console.log('ok');
})();
