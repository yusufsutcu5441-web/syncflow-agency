#!/usr/bin/env node
/**
 * Renders the Arabic share card (assets/og-ar.png) with a real browser (docs/adr/0026-share-cards-in-arabic-and-chinese.md).
 *
 * The other cards are drawn on request by satori (app/og/route.tsx). Satori joins Arabic letters with the font's own tables but does not reorder a
 * right-to-left line, so an Arabic headline comes out mirrored. A browser does both correctly, so the card is rendered here once, from the same
 * strings the page uses (messages/ar.json: Hero.title1, Hero.title2, Meta.ogSubtitle), and the route serves the PNG. assets/og-ar.json records a hash
 * of those strings; `python scripts/check-fonts.py` fails when the copy has changed since the card was rendered, so a stale card is never shipped.
 *
 *   node scripts/render-og-card-ar.mjs
 *
 * Needs Node >= 22.18 (it imports lib/brand-paths.ts with built-in type stripping), puppeteer-core (a dev dependency) and Chrome (CHROME_PATH or a
 * common install path). The faces are the site's own Arabic files (public/fonts: Amiri for the headline, IBM Plex Sans Arabic for the subtitle;
 * SIL OFL), the ground and the inks are lib/palette.ts, the photograph is assets/og-s1.jpg (prototype D3, docs/adr/0040, 01.12.2026).
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { BRAND } from '../lib/brand-paths.ts';
import { PALETTE } from '../lib/palette.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const chrome =
  process.env.CHROME_PATH ??
  ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find((candidate) => existsSync(candidate));
if (!chrome) {
  console.error('Chrome not found. Set CHROME_PATH to the browser executable.');
  process.exit(1);
}

const messages = JSON.parse(readFileSync(join(root, 'messages', 'ar.json'), 'utf8'));
const strings = [messages.Hero.title1, messages.Hero.title2, messages.Meta.ogSubtitle];
// The hero marks its accent word with asterisks (components/ui/AccentText.tsx); the card draws the words plain. The hash below stays over the raw strings.
const plain = (s) => s.replace(/\*/g, '');
const amiri = readFileSync(join(root, 'public', 'fonts', 'amiri-arabic-v1.woff2')).toString('base64');
const plex = readFileSync(join(root, 'public', 'fonts', 'ibm-plex-sans-arabic-400-v1.woff2')).toString('base64');
const photo = readFileSync(join(root, 'assets', 'og-s1.jpg')).toString('base64');
const lockup = BRAND.lockupHorizontal;
const logoHeight = 40;
const logoWidth = Math.round((logoHeight * lockup.w) / lockup.h);
const rgba = (hex, alpha) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
};
// The accent run of the headline (between the asterisks) in the accent colour, as the page sets it (components/ui/AccentText.tsx).
const accented = (text) => text.replace(/\*([^*]+)\*/g, '<span class="accent">$1</span>').replace(/\*/g, '');

const html = `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<style>
  @font-face { font-family: 'Amiri Card'; src: url(data:font/woff2;base64,${amiri}) format('woff2'); font-weight: 400; }
  @font-face { font-family: 'Plex Arabic Card'; src: url(data:font/woff2;base64,${plex}) format('woff2'); font-weight: 400; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: 1200px; height: 630px; background: ${PALETTE.ground}; }
  .card { position: relative; width: 1200px; height: 630px; background: ${PALETTE.ground}; color: ${PALETTE.ink}; overflow: hidden; }
  .photo { position: absolute; top: 0; left: 0; width: 720px; height: 630px; object-fit: cover; }
  .veil { position: absolute; top: 0; left: 0; width: 720px; height: 630px; }
  .veil.side { background: linear-gradient(270deg, ${rgba(PALETTE.ground, 1)} 0%, ${rgba(PALETTE.ground, 0.96)} 22%, ${rgba(PALETTE.ground, 0.55)} 50%, ${rgba(PALETTE.ground, 0)} 82%); }
  .veil.foot { background: linear-gradient(180deg, ${rgba(PALETTE.ground, 0)} 55%, ${rgba(PALETTE.ground, 0.7)} 100%); }
  .copy { position: absolute; inset: 0; padding: 64px 84px 56px; display: flex; flex-direction: column; justify-content: space-between; }
  .headline { max-width: 1000px; font-family: 'Amiri Card', serif; font-weight: 400; font-size: 96px; line-height: 1.3; }
  .headline .accent { color: ${PALETTE.accent}; }
  .subtitle { margin-top: 26px; max-width: 760px; font-family: 'Plex Arabic Card', sans-serif; font-weight: 400; font-size: 28px; line-height: 1.55; color: ${PALETTE.muted}; }
  .domain { font-family: 'Plex Arabic Card', system-ui, sans-serif; font-weight: 400; font-size: 22px; letter-spacing: 1px; direction: ltr; text-align: end; color: ${PALETTE.muted}; }
</style>
</head>
<body>
  <div class="card">
    <img class="photo" src="data:image/jpeg;base64,${photo}" width="720" height="630" alt="">
    <div class="veil side"></div>
    <div class="veil foot"></div>
    <div class="copy">
      <svg width="${logoWidth}" height="${logoHeight}" viewBox="${lockup.viewBox}"><path d="${lockup.d}" fill="${PALETTE.ink}" fill-rule="evenodd"/></svg>
      <div>
        <div class="headline">${accented(strings[0])}<br>${accented(strings[1])}</div>
        <div class="subtitle">${plain(strings[2])}</div>
      </div>
      <div class="domain">syncflow.agency</div>
    </div>
  </div>
</body>
</html>`;

const browser = await puppeteer.launch({ executablePath: chrome, headless: true, args: ['--no-sandbox'] });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1200, height: 630, deviceScaleFactor: 1 });
  await page.setContent(html, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  // Chrome 157 (new headless) answers a screenshot taken right after fonts.ready with an unpainted, all-obsidian frame (22.11.2026: 3.7 KB instead
  // of 80 KB). Two animation frames later the card is drawn, so the capture waits for them and refuses a frame that is still blank.
  let png;
  for (let attempt = 0; attempt < 5; attempt++) {
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    png = await page.screenshot({ type: 'png' });
    if (png.length > 10_000) break;
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  if (!png || png.length <= 10_000) throw new Error(`the card came out blank (${png?.length ?? 0} bytes) five times: the page did not paint`);
  writeFileSync(join(root, 'assets', 'og-ar.png'), png);
  const sha256 = createHash('sha256').update(strings.join('\n')).digest('hex');
  writeFileSync(join(root, 'assets', 'og-ar.json'), `${JSON.stringify({ sha256, strings }, null, 2)}\n`);
  console.log(`assets/og-ar.png: ${(png.length / 1024).toFixed(1)} KB; assets/og-ar.json: ${sha256.slice(0, 12)}…`);
} finally {
  await browser.close();
}
