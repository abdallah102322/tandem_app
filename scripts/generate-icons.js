import sharp from "sharp";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const outDir = join(process.cwd(), "public", "icons");
mkdirSync(outDir, { recursive: true });

function iconSvg({ scale = 6.7, radius = 0 } = {}) {
  const ring = 3.4;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <defs>
    <radialGradient id="bg" cx="28%" cy="16%" r="105%">
      <stop offset="0%" stop-color="#17221C"/>
      <stop offset="52%" stop-color="#0C120F"/>
      <stop offset="100%" stop-color="#070A08"/>
    </radialGradient>
    <radialGradient id="lime" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#D6FF5C" stop-opacity="0.26"/>
      <stop offset="100%" stop-color="#D6FF5C" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="coral" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#FF805C" stop-opacity="0.24"/>
      <stop offset="100%" stop-color="#FF805C" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="sheen" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.10"/>
      <stop offset="100%" stop-color="#FFFFFF" stop-opacity="0"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512" rx="${radius}" fill="url(#bg)"/>
  <circle cx="160" cy="130" r="210" fill="url(#lime)"/>
  <circle cx="365" cy="395" r="220" fill="url(#coral)"/>
  <rect x="14" y="14" width="484" height="484" rx="${Math.max(0, radius - 14)}" fill="none" stroke="url(#sheen)" stroke-width="2"/>
  <g transform="translate(256 256) scale(${scale}) translate(-22 -22)">
    <circle cx="16" cy="22" r="10.5" fill="none" stroke="#D6FF5C" stroke-width="${ring}"/>
    <circle cx="28" cy="22" r="10.5" fill="none" stroke="#FF805C" stroke-width="${ring}"/>
    <path d="M22 14.3c2.3 1.1 4.2 3.2 4.2 7.7s-1.9 6.6-4.2 7.7c-2.3-1.1-4.2-3.2-4.2-7.7s1.9-6.6 4.2-7.7Z" fill="#F5F1E6"/>
    <circle cx="22" cy="22" r="1.9" fill="#0A0E0C"/>
  </g>
  <circle cx="256" cy="256" r="4" fill="#D6FF5C" opacity="0"/>
</svg>`;
}

const anyIcon = Buffer.from(iconSvg({ scale: 6.5, radius: 116 }));
const maskable = Buffer.from(iconSvg({ scale: 5.35, radius: 0 }));

await Promise.all([
  sharp(anyIcon).resize(192, 192).png().toFile(join(outDir, "icon-192.png")),
  sharp(anyIcon).resize(512, 512).png().toFile(join(outDir, "icon-512.png")),
  sharp(maskable).resize(512, 512).png().toFile(join(outDir, "maskable-512.png")),
  sharp(anyIcon).resize(180, 180).png().flatten({ background: "#0A0E0C" }).toFile(join(outDir, "apple-touch-icon.png")),
]);

console.log("Generated icons in", outDir);
