// Genera los iconos de la PWA a partir del símbolo (SVG) con sharp. Uso: node scripts/make-icons.mjs
import sharp from "sharp";
import { mkdirSync } from "node:fs";

const mark = (pad) => `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">
  <rect width="48" height="48" ${pad ? "" : 'rx="10"'} fill="#101C32"/>
  <g transform="${pad ? "translate(7.2 7.2) scale(0.7)" : ""}">
    <path d="M24 11.5a12.5 12.5 0 1 1-11.74 8.2" fill="none" stroke="#2563EB" stroke-width="4" stroke-linecap="round"/>
    <path d="M17.5 24.5l4.5 4.5 8.5-9" fill="none" stroke="#FFFFFF" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="13.6" cy="15.6" r="2.6" fill="#FFFFFF"/>
  </g>
</svg>`;

mkdirSync("public/icons", { recursive: true });
const jobs = [
  ["icon-192.png", 192, false],
  ["icon-512.png", 512, false],
  ["maskable-512.png", 512, true],
  ["apple-touch-icon.png", 180, true],
  ["badge-96.png", 96, false],
];
for (const [name, size, pad] of jobs) {
  await sharp(Buffer.from(mark(pad)), { density: 600 }).resize(size, size).png().toFile(`public/icons/${name}`);
  console.log("ok", name);
}
