import sharp from "sharp";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const resDir = join(process.cwd(), "android", "app", "src", "main", "res");

function launcherSvg({ size, shape = "rounded" }) {
  const rx = shape === "circle" ? size / 2 : shape === "square" ? 0 : Math.round(size * 0.22);
  const scale = (size / 512) * 6.5;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <defs>
    <radialGradient id="bg" cx="28%" cy="16%" r="105%">
      <stop offset="0%" stop-color="#17221C"/>
      <stop offset="52%" stop-color="#0C120F"/>
      <stop offset="100%" stop-color="#070A08"/>
    </radialGradient>
    <radialGradient id="lime" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#D6FF5C" stop-opacity="0.28"/>
      <stop offset="100%" stop-color="#D6FF5C" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="coral" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#FF805C" stop-opacity="0.26"/>
      <stop offset="100%" stop-color="#FF805C" stop-opacity="0"/>
    </radialGradient>
    <clipPath id="clip">
      <rect width="${size}" height="${size}" rx="${rx}" />
    </clipPath>
  </defs>
  <g clip-path="url(#clip)">
    <rect width="${size}" height="${size}" fill="url(#bg)"/>
    <circle cx="${size * 0.3}" cy="${size * 0.25}" r="${size * 0.42}" fill="url(#lime)"/>
    <circle cx="${size * 0.72}" cy="${size * 0.78}" r="${size * 0.44}" fill="url(#coral)"/>
    <g transform="translate(${size / 2} ${size / 2}) scale(${scale}) translate(-22 -22)">
      <circle cx="16" cy="22" r="10.5" fill="none" stroke="#D6FF5C" stroke-width="3.4"/>
      <circle cx="28" cy="22" r="10.5" fill="none" stroke="#FF805C" stroke-width="3.4"/>
      <path d="M22 14.3c2.3 1.1 4.2 3.2 4.2 7.7s-1.9 6.6-4.2 7.7c-2.3-1.1-4.2-3.2-4.2-7.7s1.9-6.6 4.2-7.7Z" fill="#F5F1E6"/>
      <circle cx="22" cy="22" r="1.9" fill="#0A0E0C"/>
    </g>
  </g>
</svg>`;
}

function foregroundSvg(size) {
  // Keep glyph cleanly inside Android's 66dp/108dp (~61%) adaptive safe zone.
  const scale = (size / 512) * 5.2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <g transform="translate(${size / 2} ${size / 2}) scale(${scale}) translate(-22 -22)">
    <circle cx="16" cy="22" r="10.5" fill="none" stroke="#D6FF5C" stroke-width="3.5"/>
    <circle cx="28" cy="22" r="10.5" fill="none" stroke="#FF805C" stroke-width="3.5"/>
    <path d="M22 14.3c2.3 1.1 4.2 3.2 4.2 7.7s-1.9 6.6-4.2 7.7c-2.3-1.1-4.2-3.2-4.2-7.7s1.9-6.6 4.2-7.7Z" fill="#F5F1E6"/>
    <circle cx="22" cy="22" r="1.9" fill="#080B0A"/>
  </g>
</svg>`;
}

function splashSvg(width, height) {
  const minSide = Math.min(width, height);
  const markSize = minSide * 0.24;
  const scale = markSize / 44;
  const cx = width / 2;
  const cy = height / 2;
  const glowR = minSide * 0.58;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <defs>
    <radialGradient id="limeGlow" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#D6FF5C" stop-opacity="0.16"/>
      <stop offset="100%" stop-color="#D6FF5C" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="coralGlow" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#FF805C" stop-opacity="0.14"/>
      <stop offset="100%" stop-color="#FF805C" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="${width}" height="${height}" fill="#080B0A"/>
  <circle cx="${width * 0.24}" cy="${height * 0.22}" r="${glowR}" fill="url(#limeGlow)"/>
  <circle cx="${width * 0.78}" cy="${height * 0.78}" r="${glowR}" fill="url(#coralGlow)"/>
  <g transform="translate(${cx} ${cy}) scale(${scale}) translate(-22 -22)">
    <circle cx="16" cy="22" r="10.5" fill="none" stroke="#D6FF5C" stroke-width="3.4"/>
    <circle cx="28" cy="22" r="10.5" fill="none" stroke="#FF805C" stroke-width="3.4"/>
    <path d="M22 14.3c2.3 1.1 4.2 3.2 4.2 7.7s-1.9 6.6-4.2 7.7c-2.3-1.1-4.2-3.2-4.2-7.7s1.9-6.6 4.2-7.7Z" fill="#F5F1E6"/>
    <circle cx="22" cy="22" r="1.9" fill="#080B0A"/>
  </g>
</svg>`;
}

const mipmaps = [
  ["mipmap-mdpi", 48, 108],
  ["mipmap-hdpi", 72, 162],
  ["mipmap-xhdpi", 96, 216],
  ["mipmap-xxhdpi", 144, 324],
  ["mipmap-xxxhdpi", 192, 432],
];

const splashes = [
  ["drawable", 480, 320],
  ["drawable-land-mdpi", 480, 320],
  ["drawable-land-hdpi", 800, 480],
  ["drawable-land-xhdpi", 1280, 720],
  ["drawable-land-xxhdpi", 1600, 960],
  ["drawable-land-xxxhdpi", 1920, 1280],
  ["drawable-port-mdpi", 320, 480],
  ["drawable-port-hdpi", 480, 800],
  ["drawable-port-xhdpi", 720, 1280],
  ["drawable-port-xxhdpi", 960, 1600],
  ["drawable-port-xxxhdpi", 1280, 1920],
];

const jobs = [];

for (const [folder, iconSize, fgSize] of mipmaps) {
  const dir = join(resDir, folder);
  mkdirSync(dir, { recursive: true });
  jobs.push(
    sharp(Buffer.from(launcherSvg({ size: iconSize, shape: "rounded" })))
      .png()
      .toFile(join(dir, "ic_launcher.png")),
    sharp(Buffer.from(launcherSvg({ size: iconSize, shape: "circle" })))
      .png()
      .toFile(join(dir, "ic_launcher_round.png")),
    sharp(Buffer.from(foregroundSvg(fgSize)))
      .png()
      .toFile(join(dir, "ic_launcher_foreground.png")),
  );
}

for (const [folder, w, h] of splashes) {
  const dir = join(resDir, folder);
  mkdirSync(dir, { recursive: true });
  jobs.push(
    sharp(Buffer.from(splashSvg(w, h)))
      .png()
      .toFile(join(dir, "splash.png")),
  );
}

await Promise.all(jobs);
console.log("Generated Android icons and splash screens in", resDir);
