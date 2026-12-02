#!/usr/bin/env node
/**
 * Browser checks against a RUNNING production server (docs/adr/0021-production-performance-and-enterprise-proof.md §6). `npm run smoke` reads
 * the pages over HTTP; this drives a real Chrome (puppeteer-core, a dev dependency that downloads no browser) through what a visitor does and
 * measures what only a browser can show: where an anchor lands, whether anything shifts while scrolling, whether the right-to-left page
 * behaves, whether skipped sections look the same as drawn ones.
 *
 *   npm run build && npm start                       (or: npx next start -p 3100)
 *   npm run qa:browser                               the default set, about four minutes
 *   npm run qa:browser -- http://localhost:3100      another server
 *   npm run qa:browser -- --quick                    the fast set (anchors, shift), about ninety seconds
 *   npm run qa:browser -- --only=anchors,cls         named groups: language, anchors, deeplink, cls, type, casestudy, specimens, studioonly, poster, chapters, coverage, accname, privacy, framework, cinema, parity
 *   npm run qa:browser -- --parity                   also compare every page with and without content-visibility, pixel by pixel
 *   npm run qa:browser -- --throttle=4               every page runs its CPU 4x slower (QA_CPU_THROTTLE=4 does the same): a loaded machine, to show which checks depend on timing
 *
 * Read-only: it only reads pages and clicks controls. Chrome: CHROME_PATH or a common install path.
 * Exit code 1 when any check fails.
 *
 * It drives the FEATURE build: the seven capital-centre languages (docs/adr/0035-sales-ready-release.md). Build it with
 *   NEXT_PUBLIC_LAUNCHED_LOCALES=en,tr,ar,de,fr,es,zh NEXT_PUBLIC_CONTACT_EMAIL=<any address> npm run build
 * (npm run release:verify does that). Run it with the same NEXT_PUBLIC_CONTACT_EMAIL in the environment: the mail links name that address, and no address is
 * written in this file. The briefing form, Drawing 01 and the budget scope block the earlier groups drove were deleted on 30.11.2026 (docs/adr/0039-root-cut.md).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';

const argv = process.argv.slice(2);
const flag = (name) => argv.includes(`--${name}`);
const option = (name) => argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const BASE = (argv.find((a) => /^https?:/.test(a)) ?? process.env.BASE_URL ?? 'http://localhost:3000').replace(/\/$/, '');
const QUICK = flag('quick');
const OUT = option('out') ?? join(process.cwd(), 'perf-out', 'browser-flow');
const ONLY = option('only')?.split(',');
const THROTTLE = Number(option('throttle') ?? process.env.QA_CPU_THROTTLE ?? 1);
const want = (group) => (ONLY ? ONLY.includes(group) : group === 'parity' ? flag('parity') : true);

const chrome =
  process.env.CHROME_PATH ??
  [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ].find((candidate) => existsSync(candidate));
if (!chrome) {
  console.error('Chrome not found. Set CHROME_PATH to the browser executable.');
  process.exit(1);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const failures = [];
const retried = []; // measurements that settled only on a later page load: they pass, and the summary says so
const check = (name, ok, detail = '') => {
  results.push(ok);
  if (!ok) failures.push(detail ? `${name} (${String(detail).slice(0, 240)})` : name);
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && detail ? `\n          ${detail}` : ''}`);
};
const group = (title) => console.log(`\n${title}`);

// The mailbox the server under test was built with (NEXT_PUBLIC_CONTACT_EMAIL, lib/site.ts): the form's draft link and its copy button name it. Written nowhere in the code.
const CONTACT = (process.env.NEXT_PUBLIC_CONTACT_EMAIL ?? '').trim();
if (!CONTACT) {
  console.error('Set NEXT_PUBLIC_CONTACT_EMAIL to the address the server under test was built with (the mail links name it); see the note at the top of this file.');
  process.exit(2);
}
// No build switch exists since docs/adr/0039 (30.11.2026); the two builds of release:verify differ in their public languages only.
// The public languages of the server under test. Default: the seven capital-centre languages of the FEATURE build (what every group below was written for); the shipped RELEASE build has English and
// Turkish only, and release:verify runs the groups that suit it with EXPECT_LOCALES=en,tr (docs/adr/0038). A language list in a group is cut to the public ones; a closed language answers 404 by design.
const PUBLIC_LANGS = (process.env.EXPECT_LOCALES ?? 'en,tr,ar,de,fr,es,zh').split(',').map((s) => s.trim()).filter(Boolean);
const publicLangs = (list) => list.filter((l) => PUBLIC_LANGS.includes(l));

const DESKTOP = { width: 1440, height: 900, deviceScaleFactor: 1 };
const PHONE = { width: 412, height: 823, deviceScaleFactor: 1.75, isMobile: true, hasTouch: true };
const MARKET = { en: 'us', tr: 'tr', ar: 'me', de: 'dach', fr: 'fr', es: 'wealth', zh: 'asia' };
const url = (lang, path = '') => `${BASE}${lang === 'en' ? '' : `/${lang}`}${path || '/'}${path.includes('?') ? '&' : '?'}m=${MARKET[lang]}`.replace('//?', '/?');

const browser = await puppeteer.launch({ executablePath: chrome, headless: true, args: ['--no-sandbox'] });

/** A page for one check; with --throttle=N its CPU runs N times slower, which is how a loaded machine looks to the page. */
async function newPage() {
  const page = await browser.newPage();
  // Since 24.11.2026 the root address answers in the browser's own language (proxy.ts, docs/adr/0038 §16). Every group below asks for a
  // language by its path, so the browser's own preference is pinned to English here: otherwise a Chrome installed in another language
  // would send "/" to its own translation and every check that reads English text would be measuring the wrong page. The negotiation
  // itself is proven where it belongs, with explicit headers (scripts/smoke.mjs, scripts/live-check.mjs).
  await page.setExtraHTTPHeaders({ 'accept-language': 'en-US,en;q=0.9' });
  if (THROTTLE > 1) await (await page.createCDPSession()).send('Emulation.setCPUThrottlingRate', { rate: THROTTLE });
  return page;
}

/** Opens a page with a layout-shift recorder; `noCv` switches content-visibility off for the reference run. */
async function open(path, { viewport = DESKTOP, noCv = false, reduced = false } = {}) {
  const page = await newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && !/CSP|Content Security|csp-report|Failed to load resource.*(404|429)/.test(m.text()) && errors.push(`console: ${m.text()}`));
  if (reduced) await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await page.setViewport(viewport);
  await page.evaluateOnNewDocument(() => {
    window.__cls = 0;
    // What moved, kept for the failure message: the value, when, and the elements that shifted.
    window.__shiftLog = [];
    const name = (n) => (n ? `${n.nodeName.toLowerCase()}${n.id ? '#' + n.id : ''}${typeof n.className === 'string' && n.className ? '.' + n.className.trim().split(/\s+/).slice(0, 2).join('.') : ''}` : '?');
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        if (e.hadRecentInput) continue;
        window.__cls += e.value;
        window.__shiftLog.push(`${Math.round(e.startTime)}ms ${e.value.toFixed(4)} ${e.sources.map((x) => name(x.node?.nodeType === 3 ? x.node.parentElement : x.node)).join(' | ')}`);
      }
    }).observe({ type: 'layout-shift', buffered: true });
  });
  if (noCv) {
    // The policy is enforced (docs/adr/0024): an inline <style> without the page's nonce is blocked, which silently made the reference run identical to
    // the normal one (the cls and parity comparisons passed without comparing anything). Only the injection is exempted; qa:csp checks the policy itself.
    await page.setBypassCSP(true);
    await page.evaluateOnNewDocument(() => {
      document.addEventListener('DOMContentLoaded', () => {
        const style = document.createElement('style');
        style.textContent = '.cv{content-visibility:visible !important}';
        document.head.appendChild(style);
      });
    });
  }
  await page.goto(path.startsWith('http') ? path : BASE + path, { waitUntil: 'networkidle2', timeout: 60000 });
  // Headless Chrome's mobile emulation reports innerHeight 823 -> 831 -> 823 around `load`; a fragment scroll or a click in that window lands
  // 8 px off (measured 30.11.2026, not a page behaviour). Every check waits for the emulated viewport to settle at the height it was given.
  if (viewport.isMobile) await page.waitForFunction((h) => innerHeight === h, { timeout: 8000 }, viewport.height).catch(() => undefined);
  await sleep(1500);
  return { page, errors };
}

// Scrolling has settled when scrollY has not moved for three consecutive samples (about 360 ms): one equal pair is not enough, the easing of a long
// smooth scroll has plateaus (its first and last frames barely move), and under load a single pair declared "arrived" while the page was still on its way.
const settle = async (page) => {
  await sleep(300);
  let still = 0;
  let last = await page.evaluate(() => scrollY);
  for (let i = 0; i < 80 && still < 3; i++) {
    await sleep(120);
    const now = await page.evaluate(() => scrollY);
    still = now === last ? still + 1 : 0;
    last = now;
  }
  await sleep(250);
};
// Where an element sits for the visitor: its rectangle against the VISUAL viewport. Headless Chrome's mobile emulation can hold the visual viewport
// a few pixels below the layout viewport around load (innerHeight 823 -> 831 -> 823); a fragment scroll aligns to the visual one, so the layout
// rectangle alone reads 8-16 px low while the target is exactly under the header. Measured 30.11.2026; not a page behaviour.
const topOf = (page, selector) => page.evaluate((s) => Math.round(document.querySelector(s).getBoundingClientRect().top - (window.visualViewport?.offsetTop ?? 0)), selector);
const SCROLL_PADDING = 88; // html { scroll-padding-top } in app/globals.css

// ── no language gate, the flags and the language menu (docs/adr/0038 §16) ───────────────────────────────────────────────────────
// 24.11.2026: the full-screen layer that asked for a language and a market is gone. The first screen is the hero, the language lives
// in the address, and the one control that changes it is the pill in the header (with plain links in the footer for a visitor
// without JavaScript). These checks hold exactly that in a real browser.
if (want('language')) {
  group('No language gate in front of the page; the flags and the header language menu (docs/adr/0038 §16)');
  const { page, errors } = await open('/');
  const first = await page.evaluate(() => {
    const hero = document.querySelector('#hero-title');
    const box = hero?.getBoundingClientRect();
    return {
      gate: document.querySelectorAll('.gate, [class*="gate-market"], [class*="gate-lang"], #gate-title').length,
      modal: document.querySelectorAll('[role="dialog"][aria-modal="true"]').length,
      inert: document.querySelectorAll('#main[inert], #site-root > [inert]').length,
      heroOnScreen: Boolean(box && box.top < window.innerHeight && box.bottom > 0 && box.width > 0),
      heroText: (hero?.innerText ?? '').replace(/\s+/g, ' ').trim().slice(0, 40),
      scrollLocked: getComputedStyle(document.documentElement).overflow === 'hidden',
      flagsAreSvg: document.querySelectorAll('svg[data-flag]').length,
      emoji: /[\u{1F1E6}-\u{1F1FF}]/u.test(document.body.innerText),
    };
  });
  check('nothing stands in front of the page: no gate layer, no modal dialog, nothing inert, the page scrolls', first.gate === 0 && first.modal === 0 && first.inert === 0 && !first.scrollLocked, JSON.stringify(first));
  check('the first screen is the hero itself, with its headline on it', first.heroOnScreen && first.heroText.length > 3, JSON.stringify({ on: first.heroOnScreen, text: first.heroText }));
  check('no flag is an inline SVG or an emoji anywhere on the page', first.flagsAreSvg === 0 && !first.emoji, JSON.stringify({ svg: first.flagsAreSvg, emoji: first.emoji }));
  // A visitor without JavaScript must still be able to change language: the footer carries one plain link per public language.
  const footer = await page.evaluate((langs) => {
    const hrefs = [...document.querySelectorAll('footer a[hreflang]')].map((a) => `${new URL(a.href).pathname}|${a.getAttribute('hreflang')}`);
    return { hrefs, missing: langs.filter((code) => !hrefs.some((h) => h.startsWith(`${code === 'en' ? '/' : `/${code}`}|`))) };
  }, PUBLIC_LANGS);
  check(`the footer links every public language as a plain link (${PUBLIC_LANGS.length}: no script needed to change language)`, footer.missing.length === 0 && footer.hrefs.length === PUBLIC_LANGS.length, JSON.stringify(footer).slice(0, 220));
  const before = await page.evaluate(() => document.querySelectorAll('.lang-menu').length);
  await page.hover('.lang-trigger');
  await sleep(300);
  const built = await page.evaluate(() => document.querySelectorAll('.lang-menu .lang-item .flag[data-flag]').length);
  check(`the header language menu is not in the page until the visitor shows interest, then it lists ${PUBLIC_LANGS.length} flags`, before === 0 && built === PUBLIC_LANGS.length, `before ${before}, after ${built}`);
  await page.click('.lang-trigger');
  await sleep(500);
  const open_ = await page.evaluate(() => ({ expanded: document.querySelector('.lang-trigger')?.getAttribute('aria-expanded'), controls: document.querySelector('.lang-trigger')?.getAttribute('aria-controls') === document.querySelector('.lang-menu')?.id, current: document.querySelector('.lang-trigger .flag')?.dataset.flag }));
  check('it opens, names its menu for assistive technology, and the trigger shows the current flag', open_.expanded === 'true' && open_.controls && open_.current === 'us', JSON.stringify(open_));
  check('no page or console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await page.close();
}

// ── anchors with content-visibility ──────────────────────────────────────────────────────────────────────────────────────────────
if (want('anchors')) {
  group('Links to a section land on it: the home page\u2019s three (showcase, process, contact), and on /teknik the two skipped blocks, which are drawn first (docs/adr/0021 §1, 0040)');
  const profiles = QUICK ? [['desktop', DESKTOP]] : [['desktop', DESKTOP], ['phone', PHONE]];
  // [page, target]: the home page's sections are the header's words (and the phone's contact link); the technical page's are reached from the Studio's
  // own principle links ("See the measurements" -> #architecture, "How we built it" -> #how-we-built-it).
  const TARGETS = QUICK ? [['/?m=us', 'showcase'], ['/?m=us', 'contact'], ['/teknik', 'architecture']] : [['/?m=us', 'showcase'], ['/?m=us', 'process'], ['/?m=us', 'contact'], ['/teknik', 'architecture'], ['/teknik', 'how-we-built-it']];
  for (const [label, viewport] of profiles) {
    for (const [path, target] of TARGETS) {
      const { page } = await open(path, { viewport });
      // Any link to the section, wherever it is (the header on a desktop, the footer or a principle card on a phone): it is scrolled to first, which
      // draws a skipped section, then clicked in the page (a click event, which is what the handlers listen for).
      const found = await page.evaluate((t) => {
        const links = [...document.querySelectorAll(`a[href$="#${t}"]`)];
        const pick = links.find((a) => a.closest('header') && a.getClientRects().length > 0) ?? links.find((a) => a.closest('main') && a.getClientRects().length > 0) ?? links.find((a) => a.closest('footer')) ?? links[0];
        if (!pick) return false;
        pick.setAttribute('data-qa-link', '');
        pick.scrollIntoView({ block: 'center', behavior: 'instant' });
        return true;
      }, target);
      if (!found) {
        check(`${label}: a link to #${target} exists on ${path}`, false);
        await page.close();
        continue;
      }
      await sleep(500);
      await page.evaluate(() => document.querySelector('[data-qa-link]').click());
      // A link from /?m=us to /#section is a soft navigation (a round trip for the page's RSC payload) and only then the scroll: on a remote server that
      // is a few hundred ms in which scrollY does not move, which `settle` would take for "arrived". Wait for the address to change first.
      await page.waitForFunction((t) => location.hash === `#${t}`, { timeout: 10000 }, target).catch(() => undefined);
      await settle(page);
      const top = await topOf(page, `#${target}`);
      // A target may carry its own scroll-margin-top (the "how we built it" block keeps 112 px of air above its heading): the landing point is the padding plus that margin.
      const margin = await page.evaluate((s) => parseFloat(getComputedStyle(document.querySelector(s)).scrollMarginTop) || 0, `#${target}`);
      const held = await page.evaluate(() => document.querySelectorAll('.cv[data-cv-prime]').length);
      check(`${label}: the link to #${target} on ${path} lands at the top of the section (scroll-padding ${SCROLL_PADDING} px${margin ? ` + its own scroll-margin ${margin} px` : ''}), and lets go of the sections it held`, Math.abs(top - SCROLL_PADDING - margin) <= 3 && held === 0, `top ${top}px, still held ${held}`);
      await page.close();
    }
  }
}

if (want('deeplink')) {
  group('A page opened on an address with a section (a deep link), and a soft navigation to one');
  for (const [label, viewport] of QUICK ? [['desktop', DESKTOP]] : [['desktop', DESKTOP], ['phone', PHONE]]) {
    // The home page skips nothing (no content-visibility, no enhancement script: docs/adr/0040), so it lands by the stylesheet alone; the technical page
    // draws the skipped blocks above the target first and then marks itself ready (lib/cv.ts).
    for (const [path, target, needsReady] of [['/?m=us', 'showcase', false], ['/?m=us', 'contact', false], ['/teknik', 'studio', true]]) {
      const { page } = await open(`${path}#${target}`, { viewport });
      // The technical page confirms a hard-load landing once its framework is up (components/sections/AnchorPrime.tsx): measure after that.
      if (needsReady) await page.waitForFunction(() => document.documentElement.hasAttribute('data-cv-ready'), { timeout: 10000 }).catch(() => undefined);
      await settle(page);
      const top = await topOf(page, `#${target}`);
      const ready = await page.evaluate(() => document.documentElement.hasAttribute('data-cv-ready'));
      check(`${label}: opening ${path}#${target} lands on the section${needsReady ? ' and the page then marks itself ready' : ''}`, Math.abs(top - SCROLL_PADDING) <= 3 && (!needsReady || ready), `top ${top}px, ready ${ready}`);
      await page.close();
    }
  }
  const { page } = await open('/privacy?m=us');
  const has = await page.evaluate(() => {
    const link = [...document.querySelectorAll('footer a')].find((a) => (a.getAttribute('href') ?? '').endsWith('#showcase'));
    link?.setAttribute('data-qa-link', '');
    link?.scrollIntoView({ block: 'center', behavior: 'instant' });
    return !!link;
  });
  if (has) {
    await sleep(400);
    await page.evaluate(() => document.querySelector('[data-qa-link]').click());
    await sleep(2500);
    await settle(page);
    const top = await page.evaluate(() => (document.querySelector('#showcase') ? Math.round(document.querySelector('#showcase').getBoundingClientRect().top) : null));
    check('a footer link on the privacy page (a soft navigation) lands on the concept studies of the home page', top !== null && Math.abs(top - SCROLL_PADDING) <= 3, `top ${top}px`);
  } else check('the privacy page has a footer link to #showcase', false);
  await page.close();
}

// ── layout shift while scrolling ─────────────────────────────────────────────────────────────────────────────────────────────────
if (want('cls')) {
  group('Nothing shifts while the page is scrolled top to bottom and back (including right to left)');
  const runs = QUICK
    ? PUBLIC_LANGS.includes('ar') ? [['ar', 'phone', PHONE]] : [['en', 'phone', PHONE], ['tr', 'phone', PHONE]]
    : [['en', 'desktop', DESKTOP], ['en', 'phone', PHONE], ['ar', 'desktop', DESKTOP], ['ar', 'phone', PHONE], ['de', 'phone', PHONE]].filter(([lang]) => PUBLIC_LANGS.includes(lang));
  for (const [lang, label, viewport] of runs) {
    const scrollThrough = async (noCv) => {
      const { page } = await open(url(lang), { viewport, noCv });
      const before = await page.evaluate(() => document.documentElement.scrollHeight);
      for (let y = 0; y < before + 2500; y += viewport.isMobile ? 360 : 500) {
        await page.evaluate((v) => window.scrollTo({ top: v, behavior: 'instant' }), y);
        await sleep(110);
      }
      await sleep(700);
      const after = await page.evaluate(() => document.documentElement.scrollHeight);
      for (let y = after; y > 0; y -= viewport.isMobile ? 700 : 900) {
        await page.evaluate((v) => window.scrollTo({ top: v, behavior: 'instant' }), y);
        await sleep(90);
      }
      await sleep(500);
      const cls = await page.evaluate(() => window.__cls);
      const log = await page.evaluate(() => window.__shiftLog.slice(0, 6));
      const finalHeight = await page.evaluate(() => document.documentElement.scrollHeight);
      await page.close();
      return { cls, before, finalHeight, log };
    };
    const on = await scrollThrough(false);
    const off = await scrollThrough(true);
    check(`${lang} ${label}: layout shift while scrolling is 0.00`, on.cls < 0.005, `CLS ${on.cls.toFixed(4)} (without content-visibility ${off.cls.toFixed(4)})${on.log.length ? `
          shifts: ${on.log.join(' ;; ')}` : ''}`);
    check(`${lang} ${label}: after the scroll the page is as long as the fully drawn page, and the placeholders were within 15 %`, Math.abs(on.finalHeight - off.finalHeight) <= 4 && Math.abs(on.before - off.finalHeight) / off.finalHeight < 0.15, `before ${on.before}px, after ${on.finalHeight}px, fully drawn ${off.finalHeight}px`);
  }
}

// ── skipped sections look the same as drawn ones ─────────────────────────────────────────────────────────────────────────────────
if (want('parity')) {
  group('Pages look the same with and without content-visibility (every viewport step, one CSS pixel of tolerance)');
  mkdirSync(OUT, { recursive: true });
  const diffPage = await newPage();
  const configs = [['en', DESKTOP], ['en', PHONE], ['ar', DESKTOP], ['de', { width: 820, height: 1180, deviceScaleFactor: 1 }], ['zh', PHONE]];
  for (const [lang, viewport] of configs) {
    const walk = async (noCv) => {
      const { page } = await open(url(lang), { viewport, noCv, reduced: true });
      const total = await page.evaluate(() => document.documentElement.scrollHeight);
      for (let y = 0; y < total; y += Math.round(viewport.height * 0.8)) {
        await page.evaluate((v) => window.scrollTo({ top: v, behavior: 'instant' }), y);
        await sleep(150);
      }
      const max = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
      const shots = [];
      for (let y = 0; y <= max + viewport.height; y += viewport.height) {
        const at = Math.min(y, max);
        await page.evaluate((v) => window.scrollTo({ top: v, behavior: 'instant' }), at);
        await sleep(450);
        shots.push({ y: at, png: await page.screenshot({ type: 'png' }) });
        if (at === max) break;
      }
      await page.close();
      return shots;
    };
    const on = await walk(false);
    const off = await walk(true);
    let bad = 0;
    let worst = 0;
    for (let i = 0; i < Math.min(on.length, off.length); i++) {
      const pct = await diffPage.evaluate(
        async (a, b, radius) => {
          const load = (src) => new Promise((resolve) => { const img = new Image(); img.onload = () => resolve(img); img.src = `data:image/png;base64,${src}`; });
          const [ia, ib] = await Promise.all([load(a), load(b)]);
          const w = Math.min(ia.width, ib.width);
          const h = Math.min(ia.height, ib.height);
          const grab = (img) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const ctx = c.getContext('2d', { willReadFrequently: true }); ctx.drawImage(img, 0, 0); return ctx.getImageData(0, 0, w, h).data; };
          const da = grab(ia);
          const db = grab(ib);
          let diff = 0;
          for (let y = 1; y < h - 1; y++) {
            for (let x = 1; x < w - 1; x++) {
              const k = (y * w + x) * 4;
              let best = 1e9;
              for (let dy = -radius; dy <= radius && best > 60; dy++) for (let dx = -radius; dx <= radius; dx++) { const m = ((y + dy) * w + x + dx) * 4; const d = Math.abs(da[k] - db[m]) + Math.abs(da[k + 1] - db[m + 1]) + Math.abs(da[k + 2] - db[m + 2]); if (d < best) best = d; }
              if (best > 60) diff++;
            }
          }
          return (diff / (w * h)) * 100;
        },
        on[i].png.toString('base64'),
        off[i].png.toString('base64'),
        // One CSS pixel of rounding is Math.ceil(device pixel ratio) device pixels: a phone at 1.75x snaps a text line by up to two.
        Math.ceil(viewport.deviceScaleFactor),
      );
      worst = Math.max(worst, pct);
      // A missing, clipped or moved block is several percent of a screen; text lines that snap to another device pixel are a few tenths at most:
      // with Inter Display's fractional line heights the German 820 px page sits one device pixel lower below one section (0.327 %, checked by eye:
      // identical layout, text edges anti-aliased at another sub-pixel offset), so the line is 0.5 %, still about ten times below the smallest real defect.
      if (pct > 0.5) {
        bad++;
        writeFileSync(join(OUT, `${lang}-${viewport.width}-${on[i].y}-on.png`), on[i].png);
        writeFileSync(join(OUT, `${lang}-${viewport.width}-${on[i].y}-off.png`), off[i].png);
      }
    }
    check(`${lang} ${viewport.width}px: ${on.length} viewport steps, none differs beyond rounding (the largest difference is ${worst.toFixed(3)} % of a screen)${bad ? `; ${bad} differ, saved in ${OUT}` : ''}`, bad === 0 && on.length === off.length);
  }
  await diffPage.close();
}

// ── typography: one face, nothing runs off the screen, the hero stays on two lines, only the fonts the page needs are fetched ─────────
if (want('type')) {
  group('Typography: Bodoni Moda for headlines, Jost for text (docs/adr/0040), headlines on their lines in every language, nothing wider than the screen');
  const widths = [412, 820, 1440];
  /** Runs in the page: what is wider than the screen, how many lines the hero takes, the layout shift so far and what shifted, which fonts were fetched. */
  const measureType = () => {
    const vw = innerWidth;
    // The hero headline carries its own recipe since docs/adr/0042 (.hero-title, scaled with the sheet); the utility class stayed on no element.
    const hero = document.querySelector('h1#hero-title, .text-hero');
    const lh = hero ? parseFloat(getComputedStyle(hero).lineHeight) : 0;
    const wide = [...document.querySelectorAll('h1,h2,.text-hero,.text-headline,.chapter-line,.how-title,.bd-title')].filter((el) => {
      const b = el.getBoundingClientRect();
      return b.width > 0 && (b.right > vw + 1 || b.left < -1 || el.scrollWidth > el.clientWidth + 1);
    }).map((el) => (el.textContent || '').trim().slice(0, 30));
    const resources = performance.getEntriesByType('resource').filter((e) => /\.woff2/.test(e.name)).map((e) => ({ file: e.name.split('/').pop(), kb: Math.round(e.transferSize / 1024) }));
    return {
      sideways: document.documentElement.scrollWidth > vw,
      heroLines: hero && lh ? Math.round(hero.getBoundingClientRect().height / lh) : 0,
      wide,
      cls: window.__cls,
      shifts: (window.__shiftLog ?? []).slice(0, 4),
      resources,
      loaded: [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/"/g, '')),
      family: getComputedStyle(hero ?? document.body).fontFamily.split(',')[0].replace(/"/g, ''),
    };
  };
  for (const lang of publicLangs(['en', 'tr', 'de', 'fr', 'es', 'ar', 'zh'])) {
    const latin = !['ar', 'zh'].includes(lang);
    const problems = [];
    let fonts = null;
    for (const width of widths) {
      const viewport = width < 700 ? PHONE : { width, height: 900, deviceScaleFactor: 1 };
      // The layout-shift part of this check measures a page that is still settling (font swap, hydration after the first paint). On a loaded machine one
      // load can shift where a quiet one does not (a stressed run showed 0.013 to 0.046 on single loads of /de and /es). A page that shifts on all three
      // loads fails; one that settles on a later load passes AND is reported in the summary, so the instability stays visible.
      let r;
      let loads = 0;
      do {
        loads++;
        const { page } = await open(url(lang), { viewport: width < 700 ? { ...PHONE, width } : viewport });
        r = await page.evaluate(measureType);
        await page.close();
      } while (r.cls >= 0.005 && !r.sideways && r.wide.length === 0 && !(width >= 820 && r.heroLines > 2) && loads < 3);
      if (loads > 1 && r.cls < 0.005) retried.push(`${lang} ${width}px (load ${loads})`);
      fonts = r;
      if (r.sideways) problems.push(`${width}px scrolls sideways`);
      if (r.wide.length) problems.push(`${width}px: ${r.wide.slice(0, 2).join(' | ')} runs past the screen`);
      if (width >= 820 && r.heroLines > 2) problems.push(`${width}px: the hero takes ${r.heroLines} lines`);
      if (r.cls >= 0.005) problems.push(`${width}px: layout shift ${r.cls.toFixed(4)} on ${loads} load${loads > 1 ? 's' : ''} (${r.shifts.join(' ; ')})`);
    }
    check(`${lang}: no headline runs past the screen at 412, 820 and 1440 px, the hero is two lines from 820 px up, no layout shift`, problems.length === 0, problems.join(' ; '));
    if (latin) {
      // The files the page may fetch (its own, from /fonts): the Bodoni and Jost subsets. The latin files are always there; latin-ext joins when the
      // copy carries ğ ş İ (Turkish), the italic file for the accent word. Nothing else, and never a second family.
      // The Bodoni files are the v2 ones since docs/adr/0043 §3 (the optical-size axis pinned at 11; scripts/build-bodoni-fonts.py).
      const allowed = ['bodoni-moda-latin-v2.woff2', 'bodoni-moda-latin-italic-v2.woff2', 'bodoni-moda-latin-ext-v2.woff2', 'bodoni-moda-latin-ext-italic-v2.woff2', 'jost-latin-v1.woff2', 'jost-latin-ext-v1.woff2'];
      const must = ['bodoni-moda-latin-v2.woff2', 'jost-latin-v1.woff2'];
      // Syne (the film's chapter words) is fetched later, when the film is near: not text, not on the critical path.
      const got = fonts.resources.map((x) => x.file).filter((f) => !f.startsWith('syne-')).sort();
      check(`${lang}: only the site's Bodoni Moda and Jost files are fetched (${got.join(' + ')}), the headline is set in Bodoni Moda and the text in Jost`, got.every((f) => allowed.includes(f)) && must.every((f) => got.includes(f)) && fonts.family === 'Bodoni Moda' && fonts.loaded.includes('Bodoni Moda') && fonts.loaded.includes('Jost'), JSON.stringify({ got, family: fonts.family, loaded: fonts.loaded }));
    } else {
      if (lang === 'ar') {
        // The Arabic draft's own faces (docs/adr/0040 §3.2): Amiri for the headline, IBM Plex Sans Arabic for the text; nothing else.
        const arGot = fonts.resources.map((x) => x.file).sort();
        check(`${lang}: the Arabic page fetches Amiri and IBM Plex Sans Arabic from /fonts (${arGot.join(' + ')}) and nothing else; the headline is set in Amiri`, arGot.length > 0 && arGot.every((f) => /^(amiri|ibm-plex-sans-arabic)-/.test(f)) && arGot.includes('amiri-arabic-v1.woff2') && fonts.family === 'Amiri', JSON.stringify({ got: arGot, family: fonts.family, loaded: fonts.loaded }));
      } else {
        check(`${lang}: system font stack, no web font is fetched`, fonts.resources.length === 0 && fonts.family !== 'Bodoni Moda' && fonts.family !== 'Jost', JSON.stringify({ resources: fonts.resources, family: fonts.family }));
      }
    }
  }
}

// ── prototype D3: the fonts are real and shift nothing, the motion is CSS alone, the text over the photographs reads (docs/adr/0040) ───────
// The home page of the "Taş ve Işık" prototype carries two self-hosted faces (Bodoni Moda for headlines and numbers, Jost for text and
// interface) with fallbacks whose metrics were measured per weight, and a motion layer that is CSS only (scroll-driven timelines inside
// @supports, keyframes for the hero, nothing from a script). These checks hold the brief's test list (§3.2, §4.4, §5, §9) in a real browser:
// the faces are loaded (document.fonts.check) and only they are fetched, with at most three preloads; a 2 s delay on every font file shifts
// nothing (CLS 0.0000, the swap lands on the measured fallbacks); under reduced motion nothing animates and every section is visible without
// scrolling; with JavaScript off every heading and card is visible once scrolled to, and the breakdown links are plain links; and every text
// that sits over a photograph reads at 4.5:1 or better against the pixels actually behind it (its box, text hidden, 5th percentile).
if (want('d3')) {
  group('Prototype D3 and the project language: Bodoni Moda + Jost loaded and preloaded only, delayed fonts shift nothing, reduced motion and no-JS show every section and the sheet complete, the copy on the veil and the sheet reads (docs/adr/0040, 0042)');
  const FONT_CHECKS = { bodoni: '400 32px "Bodoni Moda"', bodoniItalic: 'italic 400 32px "Bodoni Moda"', jost300: '300 16px Jost', jost500: '500 16px Jost' };

  // A. The faces: loaded, self-hosted, nothing else fetched, at most three preloads and exactly the first screen's files.
  for (const lang of publicLangs(['en', 'tr'])) {
    const { page, errors } = await open(url(lang));
    const r = await page.evaluate((checks) => {
      const fonts = Object.fromEntries(Object.entries(checks).map(([k, v]) => [k, document.fonts.check(v)]));
      const fetched = performance.getEntriesByType('resource').filter((e) => /\.woff2/.test(e.name));
      const files = fetched.map((e) => e.name.split('/').pop()).sort();
      const foreign = fetched.filter((e) => !e.name.startsWith(`${location.origin}/fonts/`)).map((e) => e.name);
      const preloads = [...document.querySelectorAll('link[rel="preload"][as="font"]')].map((l) => (l.getAttribute('href') || '').split('/').pop()).sort();
      const family = (el) => (el ? getComputedStyle(el).fontFamily.split(',')[0].replace(/"/g, '') : null);
      const accent = document.querySelector('h1 .accent');
      const js = Math.round(performance.getEntriesByType('resource').filter((e) => /\.js(\?|$)/.test(e.name)).reduce((t, e) => t + (e.transferSize || 0), 0) / 1024);
      return { fonts, files, foreign, preloads, h1: family(document.querySelector('h1')), body: family(document.body), number: family(document.querySelector('.summary-number')), accentStyle: accent ? getComputedStyle(accent).fontStyle : null, js };
    }, FONT_CHECKS);
    const stray = r.files.filter((f) => !/^(bodoni-moda|jost)-/.test(f));
    check(
      `${lang}: Bodoni Moda (400 and italic) and Jost (300 and 500) are loaded (document.fonts.check), the headline and the numbers are Bodoni Moda with the italic accent word, the text is Jost, and no other face is fetched (all from /fonts)`,
      Object.values(r.fonts).every(Boolean) && stray.length === 0 && r.foreign.length === 0 && r.h1 === 'Bodoni Moda' && r.number === 'Bodoni Moda' && r.body === 'Jost' && r.accentStyle === 'italic',
      JSON.stringify(r),
    );
    // One preload in both languages since docs/adr/0043 §3: the file the headline is drawn in. Everything else swaps from its measured fallback.
    const wantPreloads = ['bodoni-moda-latin-v2.woff2'];
    check(`${lang}: one font preload, the file the headline is drawn in (${wantPreloads.join(' + ')})`, JSON.stringify(r.preloads) === JSON.stringify(wantPreloads), JSON.stringify(r.preloads));
    check(`${lang}: no error on the page`, errors.length === 0, errors.join(' | '));
    console.log(`          (${lang}: JavaScript transferred on the home page ${r.js} KB)`);
    await page.close();
  }

  // B. Every font file held back two seconds: the page is first set in the measured fallbacks, the swap must move nothing.
  const delayedFonts = async (lang, viewport) => {
    const page = await newPage();
    await page.setViewport(viewport);
    await page.evaluateOnNewDocument(() => {
      window.__cls = 0;
      window.__shiftLog = [];
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) {
          if (e.hadRecentInput) continue;
          window.__cls += e.value;
          window.__shiftLog.push(`${Math.round(e.startTime)}ms ${e.value.toFixed(4)}`);
        }
      }).observe({ type: 'layout-shift', buffered: true });
    });
    await page.setRequestInterception(true);
    page.on('request', (req) => {
      if (/\/fonts\/[^/]+\.woff2/.test(req.url())) setTimeout(() => req.continue().catch(() => {}), 2000);
      else req.continue().catch(() => {});
    });
    await page.goto(url(lang), { waitUntil: 'networkidle2', timeout: 60000 });
    await sleep(3500);
    const r = await page.evaluate(() => ({ cls: window.__cls, shifts: window.__shiftLog.slice(0, 4), swapped: document.fonts.check('400 32px "Bodoni Moda"') && document.fonts.check('300 16px Jost') }));
    await page.close();
    return r;
  };
  for (const [lang, label, viewport] of QUICK ? [['en', 'desktop', DESKTOP]] : [['en', 'desktop', DESKTOP], ['en', 'phone', PHONE], ['tr', 'desktop', DESKTOP], ['tr', 'phone', PHONE]]) {
    if (!PUBLIC_LANGS.includes(lang)) continue;
    const r = await delayedFonts(lang, viewport);
    // The brief states the figure to four decimals (0,0000): a shift below 0.00005 is a sub-pixel settle of one box and prints as 0.0000.
    check(`${lang} ${label}: with every font file held back 2 s, the swap from the measured fallbacks shifts nothing (CLS ${r.cls.toFixed(4)}) and the real faces are in place afterwards`, r.cls < 0.00005 && r.swapped, JSON.stringify(r));
  }

  // C. Reduced motion: nothing animates, every section is complete without scrolling, the header is a surface from the first pixel.
  for (const [label, viewport] of QUICK ? [['desktop', DESKTOP]] : [['desktop', DESKTOP], ['phone', PHONE]]) {
    const { page, errors } = await open('/', { viewport, reduced: true });
    const r = await page.evaluate(() => {
      const animated = [];
      for (const s of ['.hero-img', '.hero-photo picture', '.hero-line', '.sheet-line', '.sheet-marks', '.sheet-marks-line', '.sheet-dim', '.plate-cell', '[data-enter]', '.work-frame', '.work-img', '.site-header', '.summary-number']) {
        for (const el of document.querySelectorAll(s)) {
          const cs = getComputedStyle(el);
          if (cs.animationName !== 'none') animated.push(`${s}: ${cs.animationName}`);
        }
      }
      const hidden = [...document.querySelectorAll('[data-enter], .work-frame, main h1, main h2, .plate-cell, .sheet-dim, .sheet-marks')]
        .filter((el) => {
          const cs = getComputedStyle(el);
          return Number(cs.opacity) < 1 || cs.visibility !== 'visible' || /100%/.test(cs.clipPath);
        })
        .concat([...document.querySelectorAll('.sheet-line')].filter((el) => Number(getComputedStyle(el).strokeDashoffset.replace('px', '')) !== 0))
        .map((el) => `${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} opacity ${getComputedStyle(el).opacity} clip ${getComputedStyle(el).clipPath}`);
      return { animated, hidden, header: getComputedStyle(document.querySelector('.site-header')).backgroundColor };
    });
    check(`${label}, reduced motion: no animation on the hero, the sheet's lines and plate, the header, the entrances or the cards; every section is complete without scrolling; the header is a surface from the start`, r.animated.length === 0 && r.hidden.length === 0 && r.header !== 'rgba(0, 0, 0, 0)', JSON.stringify(r).slice(0, 400));
    check(`${label}, reduced motion: no error on the page`, errors.length === 0, errors.join(' | '));
    await page.close();
  }

  // D. JavaScript off: the entrances are scroll-driven CSS, so every heading and card is complete once scrolled to; the breakdown links are plain links.
  //    (With script execution disabled the page's own timers never fire, so every pause is taken here, between evaluate calls.)
  {
    const page = await newPage();
    await page.setJavaScriptEnabled(false);
    await page.setViewport(DESKTOP);
    await page.goto(url('en'), { waitUntil: 'networkidle2', timeout: 60000 });
    await sleep(800);
    const headings = await page.evaluate(() => document.querySelectorAll('main h1, main h2').length);
    const seen = [];
    for (let i = 0; i < headings; i++) {
      await page.evaluate((k) => document.querySelectorAll('main h1, main h2')[k].scrollIntoView({ block: 'center', behavior: 'instant' }), i);
      await sleep(300);
      seen.push(await page.evaluate((k) => {
        const h = document.querySelectorAll('main h1, main h2')[k];
        const box = h.getBoundingClientRect();
        return { text: (h.textContent || '').trim().slice(0, 24), opacity: Number(getComputedStyle(h).opacity), onScreen: box.top >= -1 && box.bottom <= innerHeight + 1 };
      }, i));
    }
    const frames = await page.evaluate(() => document.querySelectorAll('.work-frame').length);
    const cards = [];
    for (let i = 0; i < frames; i++) {
      await page.evaluate((k) => document.querySelectorAll('.work-frame')[k].scrollIntoView({ block: 'center', behavior: 'instant' }), i);
      await sleep(300);
      cards.push(await page.evaluate((k) => getComputedStyle(document.querySelectorAll('.work-frame')[k]).clipPath, i));
    }
    const r = await page.evaluate(() => ({
      links: [...document.querySelectorAll('a[data-breakdown-link]')].map((a) => a.getAttribute('href')),
      languages: [...document.querySelectorAll('footer a[hreflang]')].map((a) => a.getAttribute('hreflang')),
      sections: [...document.querySelectorAll('main > section')].map((s) => s.id),
    }));
    check(
      'JavaScript off: every heading reads at full opacity once scrolled to, the three cards are unveiled, the breakdown links are plain links to /showcase/<slug>, the footer lists the public languages as plain links',
      seen.length >= 6 && seen.every((s) => s.opacity === 1 && s.onScreen) && cards.length === 3 && cards.every((c) => !/100%/.test(c)) && r.links.length === 3 && r.links.every((h) => /\/showcase\/(estate|clinic|law)$/.test(h)) && r.languages.length === PUBLIC_LANGS.length,
      JSON.stringify({ seen, cards, ...r }).slice(0, 500),
    );
    await page.close();
  }

  // E. Text over a photograph: the element's box is captured with its text hidden, and the contrast of its colour against every pixel behind it is
  //    computed (WCAG 2.x); the 5th percentile must reach 4.5:1 (95 % of the box), at 1440 and at 390 px (brief §4.4).
  const contrastOf = async (page, targets) => {
    const out = [];
    for (const [selector, where] of targets) {
      const count = await page.evaluate((s) => document.querySelectorAll(s).length, selector);
      for (let i = 0; i < count; i++) {
        // A box that is not rendered at this width (the phone's contact link on a desktop) has nothing behind it to read.
        if (!(await page.evaluate(({ s, i }) => document.querySelectorAll(s)[i].getClientRects().length > 0, { s: selector, i }))) continue;
        await page.evaluate(({ s, i, where }) => {
          const el = document.querySelectorAll(s)[i];
          if (where === 'top') window.scrollTo({ top: 0, behavior: 'instant' });
          else el.scrollIntoView({ block: 'center', behavior: 'instant' });
        }, { s: selector, i, where });
        await sleep(450);
        await page.evaluate(({ s, i }) => { document.querySelectorAll(s)[i].style.visibility = 'hidden'; }, { s: selector, i });
        await sleep(150);
        await page.bringToFront();
        const shot = await page.screenshot({ encoding: 'base64' });
        const r = await page.evaluate(async ({ base64, s, i }) => {
          const el = document.querySelectorAll(s)[i];
          el.style.visibility = '';
          const color = getComputedStyle(el).color;
          // Chrome answers a color-mix() with "color(srgb 0.91 0.88 0.8)", whose channels run 0-1, and a plain colour with "rgb(234, 224, 205)",
          // whose channels run 0-255. Reading the first form as the second made a pale text look nearly black and its contrast about a third
          // of the truth (measured 02.12.2026: 1.41:1 reported where the real ratio is 4.9:1).
          const channels = (color.match(/[\d.]+/g) || []).map(Number).slice(0, 3);
          const [fr, fg, fb] = /^color\(/.test(color) ? channels.map((n) => n * 255) : channels;
          const image = new Image();
          image.src = `data:image/png;base64,${base64}`;
          await image.decode();
          const scale = image.width / innerWidth;
          const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
          const lum = (r, g, b) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
          const lf = lum(fr, fg, fb);
          // The pixels behind the TEXT, one line at a time, and not behind the element's box. A box is as wide as the element, which
          // for a headline is the whole column, and reading the column would take the bright side of the scene into a measurement of
          // what is behind a word. Shaping the box to the text instead (width: fit-content) is what made the hero the one place where
          // a late font swap counted as a layout shift, because the far edge of such a box follows the text (app/globals.css,
          // .hero-line). A Range gives the text's own runs, which is tighter horizontally than either.
          // Vertically it is LOOSER, and that has to be cut back: a Range rect is as tall as the font's own box (1.525 em for this
          // face, 171 px at 112 px) while a line of this headline is 105 px, so the rect of one line reaches into the glyphs of the
          // line above and below it. Those glyphs are the copy colour, so a headline would be measured against its own ink and read
          // 1:1 (measured 02.12.2026: 273 of 669 pixels in the first row of the second line's rect were the copy colour, and the
          // line reported 2.86:1 where the pixels behind it are 8:1 and better). So every rect is clipped to the element's own
          // content box, which is the line box: for every other box on the list the clip changes nothing, because their text is
          // inside their padding.
          const cs2 = getComputedStyle(el);
          const bb = el.getBoundingClientRect();
          const pad = (name) => parseFloat(cs2.getPropertyValue(name)) || 0;
          const clip = { left: bb.left + pad('padding-left'), top: bb.top + pad('padding-top'), right: bb.right - pad('padding-right'), bottom: bb.bottom - pad('padding-bottom') };
          const range = document.createRange();
          range.selectNodeContents(el);
          const lines = Array.from(range.getClientRects())
            .map((r) => {
              const left = Math.max(r.left, clip.left);
              const top = Math.max(r.top, clip.top);
              const right = Math.min(r.right, clip.right);
              const bottom = Math.min(r.bottom, clip.bottom);
              return { x: left, y: top, width: right - left, height: bottom - top };
            })
            .filter((r) => r.width >= 2 && r.height >= 2);
          const boxes = lines.length ? lines : [el.getBoundingClientRect()];
          const canvas = document.createElement('canvas');
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          const ratios = [];
          for (const box of boxes) {
            const sx = Math.max(0, box.x * scale);
            const sy = Math.max(0, box.y * scale);
            const sw = Math.min(image.width - sx, box.width * scale);
            const sh = Math.min(image.height - sy, box.height * scale);
            if (!(sw >= 2 && sh >= 2)) continue;
            canvas.width = Math.max(1, Math.min(200, Math.round(sw)));
            canvas.height = Math.max(1, Math.min(80, Math.round(sh)));
            ctx.drawImage(image, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
            const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
            for (let k = 0; k < data.length; k += 4) {
              const lb = lum(data[k], data[k + 1], data[k + 2]);
              ratios.push(lf > lb ? (lf + 0.05) / (lb + 0.05) : (lb + 0.05) / (lf + 0.05));
            }
          }
          if (!ratios.length) {
            const box = el.getBoundingClientRect();
            return { text: (el.textContent || '').trim().slice(0, 24), error: 'the text is not inside the captured viewport', box: [Math.round(box.x), Math.round(box.y), Math.round(box.width), Math.round(box.height)] };
          }
          ratios.sort((a, b) => a - b);
          const at = (q) => ratios[Math.min(ratios.length - 1, Math.floor(q * ratios.length))];
          return { text: (el.textContent || '').trim().slice(0, 24), color, p5: Number(at(0.05).toFixed(2)), min: Number(ratios[0].toFixed(2)), median: Number(at(0.5).toFixed(2)) };
        }, { base64: shot, s: selector, i });
        out.push({ at: `${selector}[${i}]`, ...r });
      }
    }
    return out;
  };
  const OVER_PHOTO = [
    ['.site-header .nav-link', 'top'],
    ['.site-header .btn-outline', 'top'],
    ['.site-header .lang-trigger', 'top'],
    // The sheet's copy and plate are scrolled into view: on a phone they sit under the 4:5 picture, past the first screen (reduced motion: no parallax).
    ['.hero .eyebrow', 'center'],
    ['.hero-line', 'center'],
    ['.hero-lead', 'center'],
    ['.hero-focus', 'center'],
    ['.hero-actions .link-quiet', 'center'],
    ['.hero-address', 'center'],
    ['.sheet-dim', 'top'],
    ['.plate-label', 'center'],
    ['.plate-value', 'center'],
    ['.closing-panel h2', 'center'],
    ['.closing-panel .lead', 'center'],
    ['.closing-note', 'center'],
  ];
  for (const [label, viewport] of QUICK ? [['1440', DESKTOP]] : [['1440', DESKTOP], ['390', { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }]]) {
    // Reduced motion here: the entrances and the header's scroll animation would otherwise be mid-way at the moment of a capture.
    const { page } = await open('/', { viewport, reduced: true });
    const results = await contrastOf(page, OVER_PHOTO);
    const low = results.filter((r) => r.error || r.p5 < 4.5);
    const worst = results.filter((r) => !r.error).sort((a, b) => a.p5 - b.p5).slice(0, 3).map((r) => `${r.at} "${r.text}" ${r.p5}:1`);
    check(`${label} px: every text over a picture or on the sheet (${results.length} boxes: header, the hero's copy on the veil, the dimension label, the plate, closing) reads at 4.5:1 or better against the pixels behind it (5th percentile; the lowest: ${worst.join(', ')})`, low.length === 0, low.map((r) => `${r.at} "${r.text}" ${r.error ?? `${r.p5}:1 (min ${r.min}, median ${r.median})`}`).join(' ; '));
    await page.close();
  }
}

// ── the case studies: reachable from the showcase cards, in a dialog and as pages, in the languages that read differently ─────────────
if (want('casestudy')) {
  group('The case studies open from the showcase cards (dialog), stand alone as pages, and keep their four headings (docs/adr/0020)');
  for (const lang of publicLangs(['en', 'tr', 'ar'])) {
    const { page, errors } = await open(url(lang));
    await page.evaluate(() => document.querySelector('#showcase')?.scrollIntoView({ block: 'start', behavior: 'instant' }));
    await sleep(1200);
    const home = new URL(page.url()).pathname;
    const slugs = await page.$$eval('a[data-breakdown-link]', (links) => links.map((a) => a.dataset.slug));
    // Three cards since the logistics one was deleted with the enterprise layer (docs/adr/0038 section 12, docs/adr/0039).
    check(`${lang}: 3 showcase cards, each with a breakdown link, none of them logistics (deleted, docs/adr/0039)`, slugs.length === 3 && new Set(slugs).size === 3 && !slugs.includes('logistics'), JSON.stringify(slugs));
    // A visitor's click focuses the link first; a scripted click() does not, and the dialog returns focus to what had it.
    await page.evaluate(() => {
      const link = document.querySelector('a[data-breakdown-link]');
      link?.focus();
      link?.click();
    });
    // The content arrives from /api/breakdown after the dialog opens (it shows "Loading..." with the same title id until then).
    const opened = await page.waitForFunction(() => document.querySelectorAll('dialog[open] .bd-h').length >= 4, { timeout: 15000 }).then(() => true, () => false);
    const dialog = await page.evaluate(() => ({
      title: document.querySelector('dialog[open] #bd-title')?.textContent?.trim() ?? '',
      headings: document.querySelectorAll('dialog[open] .bd-h').length,
      path: location.pathname,
      overflow: document.documentElement.scrollWidth > innerWidth,
    }));
    check(`${lang}: a click opens the breakdown in a dialog over the page, with a title, four headings and its own address`, opened && dialog.title.length > 4 && dialog.headings >= 4 && /\/showcase\/[a-z]+$/.test(dialog.path) && !dialog.overflow, JSON.stringify(dialog));
    await page.keyboard.press('Escape');
    const closed = await page.waitForFunction(() => !document.querySelector('dialog[open]'), { timeout: 5000 }).then(() => true, () => false);
    // The address returns through the history, which is a navigation and not a repaint: on a loaded machine it takes longer than the
    // 400 ms this used to wait, and the check then read the old address and failed with the dialog closed and the focus already back
    // (it did so on two of four gate runs on 02.12.2026 and passed on the other two, on the same code). Waiting for the address itself
    // asserts exactly the same thing without the race: if it never returns, the check below still fails.
    await page.waitForFunction((h) => location.pathname === h, { timeout: 5000 }, home).catch(() => undefined);
    await sleep(150);
    const back = await page.evaluate(() => ({ path: location.pathname, focus: document.activeElement?.matches?.('a[data-breakdown-link]') ?? false }));
    check(`${lang}: Escape closes it, the address returns to the page and focus goes back to the card's link`, closed && back.path === home && back.focus, JSON.stringify({ closed, home, ...back }));
    check(`${lang}: no page or console errors on the home page`, errors.length === 0, errors.slice(0, 3).join(' | '));
    await page.close();
  }
  for (const [lang, slug] of [['en', 'estate'], ['tr', 'clinic'], ['de', 'law'], ['ar', 'estate']].filter(([l]) => PUBLIC_LANGS.includes(l))) {
    const { page, errors } = await open(url(lang, `/showcase/${slug}`));
    const view = await page.evaluate(() => ({
      title: document.querySelector('#bd-title')?.textContent?.trim() ?? '',
      headings: document.querySelectorAll('.bd-h').length,
      overflow: document.documentElement.scrollWidth > innerWidth,
      cls: window.__cls,
    }));
    check(`${lang} /showcase/${slug}: the page stands alone with a title and four headings, no sideways scroll, no layout shift`, view.title.length > 4 && view.headings >= 4 && !view.overflow && view.cls < 0.005, JSON.stringify(view));
    check(`${lang} /showcase/${slug}: no page or console errors`, errors.length === 0, errors.slice(0, 3).join(' | '));
    await page.close();
  }
}

// ── the architectural R&D specimen (docs/adr/0032): one page in every language (the fail-safe-queue one was deleted, docs/adr/0039) ─────────────
if (want('specimens')) {
  group('The architectural R&D specimen (studio-site): layout shift 0, the right direction, nothing clipped, the in-page navigation lands');
  const profiles = QUICK ? [['desktop', DESKTOP, ['en', 'ar']]] : [['desktop', DESKTOP, ['en', 'tr', 'ar', 'de', 'fr', 'es', 'zh']], ['phone', PHONE, ['en', 'ar', 'de', 'zh']]];
  for (const [label, viewport, langs] of profiles) {
    for (const lang of publicLangs(langs)) {
      const messages = JSON.parse(readFileSync(new URL(`../messages/${lang}.json`, import.meta.url), 'utf8'));
      for (const [slug, key] of [['studio-site', 'studioSite']]) {
        const { page, errors } = await open(`${lang === 'en' ? '' : `/${lang}`}/specimens/${slug}`, { viewport });
        const tag = `${label} ${lang} ${slug}`;
        // Read the whole page the way a visitor does, then count what moved.
        const height = await page.evaluate(() => document.documentElement.scrollHeight);
        for (let y = 0; y < height; y += Math.round(viewport.height * 0.8)) {
          await page.evaluate((top) => window.scrollTo({ top, behavior: 'instant' }), y);
          await sleep(100);
        }
        await sleep(400);
        const info = await page.evaluate(() => {
          const tiles = [...document.querySelectorAll('.bd-tile-value')];
          return {
            cls: window.__cls,
            h1: document.querySelectorAll('h1').length,
            title: document.querySelector('h1')?.textContent?.trim() ?? '',
            dir: document.documentElement.dir,
            sections: ['challenge', 'solution', 'integration', 'impact'].filter((id) => document.getElementById(`bd-${id}`)).length,
            tiles: tiles.map((el) => el.textContent.trim()),
            clippedTiles: tiles.filter((el) => el.scrollWidth > el.clientWidth + 1).length,
            overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
            robots: document.querySelector('meta[name="robots"]')?.content ?? '',
          };
        });
        check(`${tag}: one h1 with the translated title, four parts, ${info.dir}, indexable`, info.h1 === 1 && info.title === messages.Specimen[key].title && info.sections === 4 && info.dir === (lang === 'ar' ? 'rtl' : 'ltr') && !/noindex/.test(info.robots), JSON.stringify({ h1: info.h1, title: info.title.slice(0, 30), sections: info.sections, dir: info.dir, robots: info.robots }));
        check(`${tag}: four measured or computed tiles, none clipped, no sideways scroll`, info.tiles.length === 4 && info.tiles.every((t) => t.length > 0) && info.clippedTiles === 0 && info.overflowX <= 0, JSON.stringify({ tiles: info.tiles, clipped: info.clippedTiles, overflowX: info.overflowX }));
        check(`${tag}: layout-shift score 0 and no page or console errors`, info.cls < 0.0001 && errors.length === 0, `${info.cls} ${errors.slice(0, 2).join(' | ')}`);
        if (lang === 'en' || lang === 'ar') {
          // The in-page navigation: a chip leads to its part, which lands under the header.
          await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
          await sleep(300);
          await page.evaluate(() => document.querySelector('.bd-nav a[href="#bd-integration"]')?.click());
          await settle(page);
          const landed = await page.evaluate(() => ({ hash: location.hash, top: Math.round(document.getElementById('bd-integration')?.getBoundingClientRect().top ?? 9999) }));
          check(`${tag}: the in-page link to part III lands on it, below the header (hash and position)`, landed.hash === '#bd-integration' && landed.top >= 72 && landed.top <= 220, JSON.stringify(landed));
        }
        await page.close();
      }
    }
  }
}

// ── the studio-only site (docs/adr/0038): what replaced the enterprise parts must work in a real browser ───────────────────────────
// Since docs/adr/0039 every build is the studio-only site, so this runs in every build.
if (want('studioonly')) {
  group('Studio-only site, on /teknik since docs/adr/0040: two facts fill their row, the Lighthouse card leads to the evidence page and back, nothing of the enterprise layer is left (docs/adr/0038)');
  for (const [label, viewport] of QUICK ? [['desktop', DESKTOP]] : [['desktop', DESKTOP], ['phone', PHONE]]) {
    const { page, errors } = await open('/teknik', { viewport });
    const layout = await page.evaluate(() => {
      const facts = document.querySelector('.facts');
      const items = [...document.querySelectorAll('.facts .fact')];
      const box = facts?.getBoundingClientRect();
      const last = items.at(-1)?.getBoundingClientRect();
      return {
        count: items.length,
        tracks: facts ? getComputedStyle(facts).gridTemplateColumns.split(' ').length : 0,
        gap: box && last ? Math.round(box.right - last.right) : null,
        sims: document.querySelectorAll('.sim').length,
        specimens: document.querySelectorAll('#specimens, .spec-card, figure.drawing').length,
        pilot: document.querySelectorAll('[data-pilot-note], a[href*="/pilot"], a[href*="/outbound"]').length,
      };
    });
    check(`${label}: two facts, ${viewport.width >= 1024 ? 'two even columns with no empty third column' : 'stacked'}`, layout.count === 2 && layout.tracks === (viewport.width >= 1024 ? 2 : 1) && (viewport.width < 1024 || (layout.gap !== null && layout.gap <= 2)), JSON.stringify(layout));
    check(`${label}: no simulator, no Drawing 01, no specimen card, no pilot band or link in the DOM`, layout.sims === 0 && layout.specimens === 0 && layout.pilot === 0, JSON.stringify(layout));
    // The Lighthouse card's link: below the four rings, one click opens the evidence page, and its way back lands on the Architecture section.
    const link = await page.evaluate(() => {
      const a = document.querySelector('#architecture a[data-lighthouse-evidence]');
      const rings = document.querySelector('#architecture [data-rings]');
      return a ? { href: a.getAttribute('href'), belowRings: Boolean(rings && rings.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_FOLLOWING) } : null;
    });
    check(`${label}: the Lighthouse card carries one link to /specimens/studio-site, below its rings`, link?.href === '/specimens/studio-site' && link.belowRings === true, JSON.stringify(link));
    await page.evaluate(() => document.querySelector('a[data-lighthouse-evidence]')?.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await sleep(500);
    await page.evaluate(() => document.querySelector('a[data-lighthouse-evidence]')?.click());
    await page.waitForFunction(() => location.pathname === '/specimens/studio-site' && document.querySelector('[data-breakdown="studio-site"]'), { timeout: 30000 }).catch(() => undefined);
    check(`${label}: a click on it opens the studio-site specimen`, page.url().includes('/specimens/studio-site') && (await page.evaluate(() => document.querySelector('[data-breakdown="studio-site"]') !== null)), page.url());
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await sleep(300);
    const back = await page.evaluate(() => document.querySelector('main a.footer-link[href="/teknik#architecture"]')?.getAttribute('href') ?? null);
    check(`${label}: the specimen's way back points at the Architecture section of /teknik, not at a Studio block that is gone`, back === '/teknik#architecture', String(back));
    await page.evaluate(() => document.querySelector('main a.footer-link[href="/teknik#architecture"]')?.click());
    await page.waitForFunction(() => location.pathname === '/teknik' && location.hash === '#architecture', { timeout: 30000 }).catch(() => undefined);
    await settle(page);
    const landed = await page.evaluate(() => ({ path: location.pathname, hash: location.hash, top: Math.round(document.getElementById('architecture')?.getBoundingClientRect().top ?? 9999) }));
    check(`${label}: the way back lands on the Architecture section of /teknik, under the header`, landed.path === '/teknik' && landed.hash === '#architecture' && landed.top >= 0 && landed.top <= 240, JSON.stringify(landed));
    check(`${label}: no page or console errors on the way`, errors.length === 0, errors.slice(0, 2).join(' | '));
    await page.close();
  }
}

// ── every showcase card shows its still, never a black frame (owner's design review, 24.11.2026, item F) ──────────────────────────
// The still under each card's film is a lazy <img> (docs/adr/0020: four 1920 x 1080 pictures must not weigh on the first load). The strip
// scrolls sideways, and a lazy image inside a horizontal scroller is not fetched until it is scrolled in, so the cards further along used
// to show the frame's dark background until their fetch finished; components/sections/ShowcaseStrip.tsx now wakes the whole row when the
// strip comes near. This group holds that, at both widths, with the browser's own reduced-motion and instant scrolling: for every card the
// still must be loaded and visible, the film must not be playing, and the card's frame, cropped out of a real screenshot, must carry a
// picture rather than one flat colour.
// How the frame is judged, and why it is judged this way (docs/adr/0038 section 21). Until 25.11.2026 the shipped stills were photographs and a
// floor on the crop's MEAN luma (20, against measured 162.2 / 128.6 / 73.4) separated a real still from a black square. The sector films are now
// recordings of near-black concept websites, and that floor stopped describing them: measured through this same crop the three stills give mean
// 28.3 / 21.2 / 16.7 at 1440x900 and 29.6 / 23.7 / 18.3 at 375x812 — while the SAME frame with its still hidden, which is exactly what an unloaded
// poster leaves on screen, measures mean 13.5-16.3 with a spread of 4.4-12.4 and a range of 82-150, because the card's own caption stays inside the
// frame. So the mean floor would now fail a good card (16.7) at a margin of 0.4 from a bad one (16.3), and at phone width the spread floor alone
// would have PASSED a missing poster. The mean floor is therefore not re-tuned but replaced by a measurement that does not depend on how dark the
// art is: the still is hidden, the same crop is measured again, and the two are compared pixel by pixel. A still that is really painting the frame
// moves it (measured mean |difference| 5.7-17.7 over 12.4-45.7 per cent of the crop); a still that never loaded moves nothing at all, so the floors
// sit at roughly half of the weakest measurement. The spread floor is unchanged and a range floor is added on top.
// 25.11.2026, warm-anthracite regrade (docs/adr/0038 section 22): remeasured through the same crop against the -4 stills on the #1c1915 page —
// spread 15.5-23.2, range 145-190, hiding the still moves 15.5-53.4 per cent with mean change 6.9-17.7. Every margin grew or held, so no floor
// moved; an unloaded still is still caught by construction (it moves 0 per cent of the crop).
if (want('poster')) {
  group('Every concept-study card shows its photograph (loaded, visible) and its frame is a picture, not one flat colour (prototype D3: three photographs, no film on the home page)');
  const SD_FLOOR = 10;
  const RANGE_FLOOR = 100;
  const MAD_FLOOR = 3;
  const MOVED_FLOOR = 6;
  // One crop of a card's frame, out of a fresh capture of the whole VIEWPORT, cut out inside the page, where the element's own rectangle and the
  // image share one coordinate space. A clip passed to the screenshot call cannot be used: Puppeteer reads it in document coordinates, and on a
  // long page whose sections are laid out as they are reached, the page offset read a moment earlier no longer matches, which returns an empty
  // region — four identical "black cards" that were never there (24.11.2026, the first version of this check). The tab is also brought to the
  // front first: a background target in headless Chrome paints nothing, and the whole group failed that way inside the full browser run while
  // passing on its own. It returns the 64x36 luma field as well, so two captures of the same frame can be compared pixel by pixel.
  const cropFrame = async (page, cardId) => {
    await page.bringToFront();
    const shot = await page.screenshot({ encoding: 'base64' });
    return page.evaluate(async ({ base64, id }) => {
      const image = new Image();
      image.src = `data:image/png;base64,${base64}`;
      await image.decode();
      const box = document.querySelector(`.work-frame[data-card="${id}"]`).getBoundingClientRect();
      // The screenshot is the viewport at the device pixel ratio; the rectangle is in CSS pixels.
      const scale = image.width / window.innerWidth;
      const [sx, sy, sw, sh] = [box.x * scale, box.y * scale, box.width * scale, box.height * scale];
      if (sw < 40 || sh < 40 || sx < 0 || sy < 0 || sx + sw > image.width + 1 || sy + sh > image.height + 1) {
        return { error: 'the frame is not inside the captured viewport', box: { x: box.x, y: box.y, w: box.width, h: box.height }, image: { w: image.width, h: image.height } };
      }
      const canvas = document.createElement('canvas');
      canvas.width = 64;
      canvas.height = 36;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(image, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
      const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const values = [];
      for (let i = 0; i < data.length; i += 4) values.push(0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]);
      const mean = values.reduce((t, v) => t + v, 0) / values.length;
      const sd = Math.sqrt(values.reduce((t, v) => t + (v - mean) ** 2, 0) / values.length);
      const sorted = [...values].sort((a, b) => a - b);
      return {
        values,
        mean: Number(mean.toFixed(1)),
        sd: Number(sd.toFixed(1)),
        min: Math.round(sorted[0]),
        max: Math.round(sorted[sorted.length - 1]),
        range: Math.round(sorted[sorted.length - 1] - sorted[0]),
      };
    }, { base64: shot, id: cardId });
  };
  /** Hides one card's still, re-measures the same crop and puts it back: what the still itself contributes to the screen. */
  const withoutStill = async (page, cardId) => {
    await page.evaluate((id) => { document.querySelector(`.work-frame[data-card="${id}"] .work-img`).style.visibility = 'hidden'; }, cardId);
    await sleep(300);
    const blank = await cropFrame(page, cardId);
    await page.evaluate((id) => { document.querySelector(`.work-frame[data-card="${id}"] .work-img`).style.visibility = ''; }, cardId);
    await sleep(200);
    return blank;
  };
  for (const [label, viewport] of QUICK ? [['desktop', DESKTOP]] : [['desktop', DESKTOP], ['phone', { width: 375, height: 812, deviceScaleFactor: 2, isMobile: true, hasTouch: true }]]) {
    // Reduced motion: no smooth scrolling anywhere (Lenis never starts, the strip's buttons jump), so nothing is measured mid-animation.
    const { page, errors } = await open('/', { viewport, reduced: true });
    await page.evaluate(() => document.querySelector('#showcase')?.scrollIntoView({ block: 'start', behavior: 'instant' }));
    await settle(page);
    await sleep(1800);
    const cards = await page.evaluate(() => [...document.querySelectorAll('.work-frame')].map((card) => card.dataset.card));
    check(`${label}: the showcase has its cards`, cards.length >= 3, cards.join(','));
    for (const id of cards) {
      // Each card is brought into the strip's view first: that is what a visitor does with the arrows, a swipe or the keyboard. Then its
      // frame is centred on the screen, so the crop below is of a frame that is fully visible (a clip that reaches past the viewport
      // comes back blank, which would read as a black card).
      await page.evaluate((cardId) => {
        document.querySelector(`.work-frame[data-card="${cardId}"]`)?.scrollIntoView({ block: 'center', behavior: 'instant' });
      }, id);
      await sleep(900);
      const state = await page.evaluate((cardId) => {
        const card = document.querySelector(`.work-frame[data-card="${cardId}"]`);
        const img = card.querySelector('.work-img');
        const video = null;
        const box = card.getBoundingClientRect();
        const style = getComputedStyle(img);
        return {
          complete: img.complete,
          naturalWidth: img.naturalWidth,
          opacity: Number(style.opacity),
          display: style.display,
          visibility: style.visibility,
          playing: Boolean(video) && !video.paused && !video.ended && video.readyState > 2,
          file: (img.currentSrc || img.src).split('/').pop(),
          // Puppeteer clips a screenshot in DOCUMENT coordinates, so the page offset belongs in the box; getBoundingClientRect alone
          // would crop a region near the top of the page and call the hero's dark background a black card.
          box: { x: Math.round(box.x + window.scrollX), y: Math.round(box.y + window.scrollY), width: Math.round(box.width), height: Math.round(box.height) },
          onScreen: box.top >= 0 && box.bottom <= window.innerHeight && box.left >= 0 && box.right <= window.innerWidth,
        };
      }, id);
      check(
        `${label} ${id}: its photograph (${state.file}) is loaded and visible`,
        state.complete && state.naturalWidth > 0 && state.opacity > 0 && state.display !== 'none' && state.visibility !== 'hidden' && !state.playing,
        JSON.stringify(state),
      );
      if (!state.onScreen || state.box.width < 40 || state.box.height < 40) {
        check(`${label} ${id}: its frame is fully on the screen to be measured`, false, JSON.stringify({ box: state.box, onScreen: state.onScreen }));
        continue;
      }
      const luma = await cropFrame(page, id);
      const shown = ({ values, ...rest }) => rest; // the luma field itself is never printed
      check(
        `${label} ${id}: the frame on screen is a picture, not one flat colour (spread ${luma.sd ?? '-'} >= ${SD_FLOOR}, range ${luma.range ?? '-'} >= ${RANGE_FLOOR})`,
        !luma.error && luma.sd >= SD_FLOOR && luma.range >= RANGE_FLOOR,
        JSON.stringify(shown(luma)),
      );
      if (luma.error) continue;
      // And the picture is the still itself: hidden, the same crop has to change. Without this, a frame could pass on the card's own caption
      // alone — with the still hidden the phone-width crop still measures a spread of 10.4 to 12.4 and a range of 113 to 150.
      const blank = await withoutStill(page, id);
      const mad = blank.error ? 0 : Number((luma.values.reduce((total, v, i) => total + Math.abs(v - blank.values[i]), 0) / luma.values.length).toFixed(1));
      const moved = blank.error ? 0 : Number(((luma.values.filter((v, i) => Math.abs(v - blank.values[i]) >= 8).length / luma.values.length) * 100).toFixed(1));
      check(
        `${label} ${id}: the still is what paints that frame (hiding it moves ${moved}% of the crop >= ${MOVED_FLOOR}%, mean change ${mad} >= ${MAD_FLOOR})`,
        !blank.error && mad >= MAD_FLOOR && moved >= MOVED_FLOOR,
        JSON.stringify({ mad, moved, with: shown(luma), without: shown(blank) }),
      );
    }
    check(`${label}: no page or console errors while the cards were walked`, errors.length === 0, errors.slice(0, 3).join(' | '));
    await page.close();
  }
}

// ── film chapters: one voice at a time through the whole timeline (docs/adr/0038 §23) ─────────────────────────────────────────────
// The old shared cross-fade left BOTH chapter titles at 0.5 opacity at every boundary, so two giant words overlapped mid-screen.
// The sweep drives --p exactly as lib/enhance/film.ts writes it (CSSOM on the section; no <style> tag, the enforced CSP would block
// one) and reads the computed opacity of every .chapter at each hundredth: never more than one readable chapter, and at each
// chapter's own centre that chapter is fully present (so an all-dark film cannot pass). Reduced motion: the opacity curve is the
// same, only the little translate is off — nothing is measured mid-animation.
if (want('chapters')) {
  group('Film chapters: a --p sweep 0 to 1 never shows more than one readable chapter, and every centre shows its own');
  const profiles = QUICK ? [['en', 'desktop', DESKTOP]] : [['en', 'desktop', DESKTOP], ['en', 'phone', { width: 375, height: 812, deviceScaleFactor: 2, isMobile: true, hasTouch: true }], ['ar', 'desktop', DESKTOP]];
  for (const [lang, label, viewport] of profiles.filter(([l]) => PUBLIC_LANGS.includes(l))) {
    const { page, errors } = await open(url(lang, '/teknik'), { viewport, reduced: true });
    await page.evaluate(() => document.querySelector('[data-film]')?.scrollIntoView({ block: 'start', behavior: 'instant' }));
    await settle(page);
    await page.bringToFront(); // rAF below only ticks in the foreground target
    const sweep = await page.evaluate(async () => {
      const film = document.querySelector('[data-film]');
      if (!film) return null;
      const chapters = [...film.querySelectorAll('.chapter')];
      // A frame boundary between the write and the read: a synchronous getComputedStyle after an ancestor custom-property
      // write returned STALE opacities under emulated reduced motion (measured 27.11.2026, §23 — the CDP reader and the real
      // scroll path saw the fresh values all along). Pacing each step with requestAnimationFrame reads what a visitor sees.
      const frame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));
      const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
      // 29.11.2026 (§24): on a loaded machine (host CPU 40-70 %, on battery) the Arabic desktop pass read 0 at all four centres,
      // which no value of --p can produce (every p is within 0.47 of some centre): the two-frame pacing was not enough there.
      // So: (1) a readiness probe before the sweep - the stage must answer a --p write with the expected opacity, polled for up
      // to 5 s; (2) a centre that reads below the bar is read once more after a longer wait. Same assertion, fresher reading.
      const read = (el) => Number(getComputedStyle(el).opacity);
      const ready = async () => {
        for (let t = 0; t < 50; t++) {
          film.style.setProperty('--p', '0.1250');
          await frame();
          await frame();
          if (read(chapters[0]) >= 0.9) return true;
          await pause(100);
        }
        return false;
      };
      const armed = await ready();
      const offenders = [];
      const centres = [];
      for (let i = 0; i <= 100; i++) {
        film.style.setProperty('--p', (i / 100).toFixed(4)); // the same property film.ts itself writes on scroll
        await frame();
        await frame();
        const readable = chapters.map((el, n) => [n, Number(getComputedStyle(el).opacity)]).filter(([, o]) => o > 0.1);
        if (readable.length > 1) offenders.push(`p=${(i / 100).toFixed(2)} ${readable.map(([n, o]) => `c${n}@${o.toFixed(2)}`).join('+')}`);
      }
      for (let n = 0; n < chapters.length; n++) {
        film.style.setProperty('--p', ((n + 0.5) / chapters.length).toFixed(4));
        await frame();
        await frame();
        let o = read(chapters[n]);
        if (o < 0.9) {
          await pause(250);
          await frame();
          o = read(chapters[n]);
        }
        centres.push(o);
      }
      film.style.removeProperty('--p'); // hand the variable back to the scroll driver
      return { count: chapters.length, offenders, centres, armed };
    });
    check(
      `${lang} ${label}: at every --p (0.01 steps) at most one chapter is readable (opacity > 0.10), and each of the ${sweep?.count ?? 0} centres draws its own chapter fully`,
      sweep !== null && sweep.count === 4 && sweep.offenders.length === 0 && sweep.centres.every((o) => o >= 0.9),
      sweep === null ? 'no [data-film] on this page' : `${sweep.offenders.length} overlapping steps: ${sweep.offenders.slice(0, 4).join(' | ')}; centres ${sweep.centres.join(', ')}${sweep.armed ? '' : '; the stage never answered the readiness probe'}`,
    );
    check(`${lang} ${label}: no page or console errors during the sweep`, errors.length === 0, errors.slice(0, 2).join(' | '));
    await page.close();
  }
}

// ── scroll coverage: no empty screens on the way down (docs/adr/0038 §23) ─────────────────────────────────────────────────────────
// The owner's review found scroll ~400-1150 px showing only the emblem over bare ground. The walk steps the page 100 px at a time
// and asks for at least one readable piece of text or control inside the viewport: visible, meaningfully inside the edges, and with
// an EFFECTIVE opacity above 0.3 (the product up the ancestor chain — the fade sits on .hero-copy and .chapter, not on their
// children). Fixed chrome does not count: the header and the phone call bar float over every step and would make the walk
// vacuous. The film's chapter boundaries may breathe (both neighbours out) for at most 150 px each — that window is the deliberate
// breath of the steep chapter curve. Motion is left ON: the dead zone lives in the pinned-hero world (the reduced-motion hero is a
// plain block with no fade), Lenis never intercepts programmatic scrolls, and a failing step is re-read after a longer wait so an
// entrance animation that is still running cannot report a gap that is not there.
if (want('coverage')) {
  group('Scroll coverage: every 100 px of the page shows readable text, gaps only at film chapter boundaries');
  const profiles = QUICK ? [['en', 'desktop', DESKTOP]] : [['en', 'desktop', DESKTOP], ['en', 'phone', { width: 375, height: 812, deviceScaleFactor: 2, isMobile: true, hasTouch: true }], ['ar', 'desktop', DESKTOP]];
  const readableNow = () => {
    const effective = (el) => {
      let o = 1;
      for (let n = el; n instanceof Element; n = n.parentElement) {
        const s = getComputedStyle(n);
        if (s.position === 'fixed') return 0; // floating chrome (header, call bar, cinema canvas) must not carry the step
        o *= Number(s.opacity);
      }
      return o;
    };
    return [...document.querySelectorAll('h1,h2,h3,p,a,button')].some((el) => {
      if (!el.textContent?.trim()) return false;
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1 || r.bottom < 24 || r.top > innerHeight - 24) return false;
      const s = getComputedStyle(el);
      return s.visibility !== 'hidden' && s.display !== 'none' && effective(el) > 0.3;
    });
  };
  for (const [lang, label, viewport] of profiles.filter(([l]) => PUBLIC_LANGS.includes(l))) {
    const { page, errors } = await open(url(lang), { viewport });
    // Lay the lazy sections out once, top to bottom, so heights and the film's track are final before positions are judged.
    const total = await page.evaluate(() => document.documentElement.scrollHeight);
    for (let y = 0; y < total; y += Math.round(viewport.height * 0.8)) {
      await page.evaluate((v) => window.scrollTo({ top: v, behavior: 'instant' }), y);
      await sleep(120);
    }
    const boundaries = await page.evaluate(() => {
      const film = document.querySelector('[data-film]');
      if (!film) return [];
      const rect = film.getBoundingClientRect();
      const top = rect.top + scrollY;
      const track = Math.max(1, rect.height - innerHeight);
      return [1, 2, 3].map((k) => Math.round(top + (k / 4) * track)); // the scroll positions where --p = 1/4, 2/4, 3/4
    });
    const gaps = [];
    const max = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
    for (let y = 0; y <= max; y += 100) {
      await page.evaluate((v) => window.scrollTo({ top: v, behavior: 'instant' }), y);
      await sleep(90);
      let visible = await page.evaluate(readableNow);
      if (!visible) {
        await sleep(600); // let any entrance animation finish before calling it a gap
        visible = await page.evaluate(readableNow);
      }
      if (!visible) gaps.push(y);
    }
    const runs = [];
    for (const y of gaps) {
      const last = runs.at(-1);
      if (last && y - last.end === 100) last.end = y;
      else runs.push({ start: y, end: y });
    }
    const offending = runs.filter((r) => r.end - r.start > 150 || !boundaries.some((b) => r.start >= b - 150 && r.end <= b + 150));
    check(
      `${lang} ${label}: readable text at every 100 px step (${Math.floor(max / 100) + 1} steps), gaps only within 150 px of a film chapter boundary`,
      offending.length === 0,
      JSON.stringify({ boundaries, offending: offending.slice(0, 4) }),
    );
    check(`${lang} ${label}: no page or console errors during the walk`, errors.length === 0, errors.slice(0, 2).join(' | '));
    await page.close();
  }
}

// ── the framework starts after the first paint (docs/adr/0023) ────────────────────────────────────────────────────────────────────
if (want('framework')) {
  group('React and Next start after the first contentful paint, at the first touch or key, or after 3.5 s, and the page still comes alive');
  const chunkScripts = () =>
    performance
      .getEntriesByType('resource')
      .filter((e) => e.initiatorType === 'script' || e.initiatorType === 'other' || /\/_next\/static\/(?:immutable\/)?chunks\/.+\.js/.test(e.name))
      .filter((e) => /\/_next\/static\/(?:immutable\/)?chunks\/[^/]+\.js/.test(e.name) && !/sf-boot\./.test(e.name))
      .map((e) => ({ name: e.name.split('/').pop(), start: e.startTime }));
  const fresh = async (neuterPaint) => {
    const page = await newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    await page.setViewport(DESKTOP);
    if (neuterPaint) {
      // The first-paint path is switched off, so only the early-interaction and the timeout paths can start the framework.
      await page.evaluateOnNewDocument(() => {
        const Original = window.PerformanceObserver;
        window.PerformanceObserver = class extends Original {
          observe(options) {
            if (options && options.type === 'paint') return undefined;
            return super.observe(options);
          }
        };
      });
    }
    return { page, errors };
  };

  // 1. The normal path: nothing before the first contentful paint, everything right after, and the page wakes up. The proof of waking
  // is the header's language menu: it is NOT in the server HTML (it is built the first time a visitor shows interest), so it can only
  // appear once the client components are running.
  {
    const { page, errors } = await fresh(false);
    await page.goto(`${BASE}/`, { waitUntil: 'load', timeout: 60000 });
    await page.hover('.lang-trigger').catch(() => undefined);
    const awake = await page.waitForSelector('.lang-menu .lang-item', { timeout: 15000 }).then(() => true, () => false);
    const timing = await page.evaluate(() => {
      const fcp = performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? -1;
      const scripts = performance
        .getEntriesByType('resource')
        .filter((e) => /\/_next\/static\/(?:immutable\/)?chunks\/[^/]+\.js/.test(e.name) && !/sf-boot\./.test(e.name))
        .map((e) => e.startTime);
      return { fcp, count: scripts.length, earliest: scripts.length ? Math.min(...scripts) : -1 };
    });
    check(`no framework script is requested before the first contentful paint (paint at ${timing.fcp.toFixed(0)} ms, first request at ${timing.earliest.toFixed(0)} ms)`, timing.fcp > 0 && timing.count >= 8 && timing.earliest >= timing.fcp - 1, JSON.stringify(timing));
    check('and the page wakes up: the header language menu (a client component) builds itself on the first hover', awake);
    check('no page errors', errors.length === 0, errors.slice(0, 2).join(' | '));
    await page.close();
  }

  // 2. The first touch or key press starts it at once, even if the paint path never fires.
  {
    const { page } = await fresh(true);
    await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await sleep(900);
    const before = await page.evaluate(chunkScripts);
    await page.keyboard.press('Tab');
    await sleep(1500);
    const after = await page.evaluate(chunkScripts);
    check('before any input (and with the paint path off) no framework script is requested; one key press starts all of them', before.length === 0 && after.length >= 8, JSON.stringify({ before: before.length, after: after.length }));
    await page.close();
  }

  // 3. With no input and no paint path, the 3.5 s timer starts it.
  {
    const { page } = await fresh(true);
    await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await sleep(2500);
    const early = await page.evaluate(chunkScripts);
    await sleep(2500);
    const late = await page.evaluate(chunkScripts);
    check('with no input at all the framework still starts, on the 3.5 s timer (nothing at 2.5 s, everything by 5 s)', early.length === 0 && late.length >= 8, JSON.stringify({ at25: early.length, at5: late.length }));
    await page.close();
  }
}

// ── the cinema layer: off the main thread, same picture, a fallback that works ──────────────────────────────────────────────────
if (want('cinema')) {
  group('The cinema layer runs in a worker (WebGL stays off the main thread), draws the same picture, and falls back to the main thread');
  const still = async (query, { blockWorker = false } = {}) => {
    const page = await newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => m.type() === 'error' && !/CSP|Content Security|csp-report|Failed to load resource.*(404|429)/.test(m.text()) && errors.push(`console: ${m.text()}`));
    await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });
    await page.evaluateOnNewDocument((block) => {
      // A browser whose workers cannot start: constructing one throws, the engine must carry on on the main thread.
      if (block) window.Worker = class { constructor() { throw new Error('workers are not available'); } };
      // How often the page's own thread asked for a WebGL context: with the worker this must stay at zero.
      window.__webglOnMain = 0;
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
        if (type === 'webgl2' || type === 'webgl') window.__webglOnMain++;
        return original.call(this, type, ...rest);
      };
    }, blockWorker);
    await page.goto(`${BASE}/teknik?cinema-force&cinema-debug${query}`, { waitUntil: 'load', timeout: 60000 });
    const live = await page.waitForSelector('.cinema-canvas[data-live]', { timeout: 30000 }).then(() => true, () => false);
    // The canvas fades in over 1.4 s: wait it out so no frame is captured mid-fade.
    await sleep(1800);
    let png = null;
    let stats = null;
    if (live) {
      // Through the CSSOM, not a <style> tag: an enforcing CSP blocks injected style elements, and this must work against either mode.
      await page.evaluate(() => {
        for (const el of document.querySelectorAll('#site-root,.skip-link,.cinema-fallback')) el.style.setProperty('visibility', 'hidden', 'important');
        document.body.style.setProperty('background', 'transparent', 'important');
      });
      await page.evaluate(() => {
        window.__cinema.set({ scene: 2, amb: 0, local: 0.5, gain: 1, heroGain: 0, time: 2.5, grain: 0, freeze: false });
        window.__cinema.snap();
      });
      await sleep(700);
      await page.evaluate(() => window.__cinema.set({ freeze: true }));
      await sleep(900);
      png = await page.screenshot({ type: 'png' });
      stats = await page.evaluate(() => window.__cinema.stats());
    }
    const facts = await page.evaluate(() => ({ worker: !!window.__cinemaWorker, webglOnMain: window.__webglOnMain }));
    await page.close();
    return { live, png, stats, errors, ...facts };
  };
  const viaWorker = await still('');
  const viaMain = await still('&cinema-worker=off');
  const noWorker = await still('', { blockWorker: true });
  check('default: the canvas goes live, drawn by the worker, and the page thread never created a WebGL context', viaWorker.live && viaWorker.worker && viaWorker.webglOnMain === 0, JSON.stringify({ live: viaWorker.live, worker: viaWorker.worker, webglOnMain: viaWorker.webglOnMain }));
  check('the worker reports frames and a scene scale from its side', !!viaWorker.stats && viaWorker.stats.frames > 0 && viaWorker.stats.sceneScale > 0 && viaWorker.stats.width > 2, JSON.stringify(viaWorker.stats));
  check('?cinema-worker=off: the same engine runs on the main thread and goes live', viaMain.live && !viaMain.worker && viaMain.webglOnMain === 1, JSON.stringify({ live: viaMain.live, worker: viaMain.worker, webglOnMain: viaMain.webglOnMain }));
  check('workers unavailable (constructing one throws): the engine still goes live, on the main thread, without errors', noWorker.live && !noWorker.worker && noWorker.webglOnMain === 1 && noWorker.errors.length === 0, JSON.stringify({ live: noWorker.live, worker: noWorker.worker, webglOnMain: noWorker.webglOnMain, errors: noWorker.errors.slice(0, 2) }));
  if (viaWorker.png && viaMain.png) {
    const diffPage = await newPage();
    const result = await diffPage.evaluate(
      async (a, b) => {
        const load = (src) => new Promise((resolve) => { const img = new Image(); img.onload = () => resolve(img); img.src = `data:image/png;base64,${src}`; });
        const [ia, ib] = await Promise.all([load(a), load(b)]);
        const w = Math.min(ia.width, ib.width);
        const h = Math.min(ia.height, ib.height);
        const grab = (img) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const ctx = c.getContext('2d', { willReadFrequently: true }); ctx.drawImage(img, 0, 0); return ctx.getImageData(0, 0, w, h).data; };
        const da = grab(ia);
        const db = grab(ib);
        let diff = 0;
        let light = 0;
        for (let i = 0; i < da.length; i += 4) {
          if (Math.abs(da[i] - db[i]) + Math.abs(da[i + 1] - db[i + 1]) + Math.abs(da[i + 2] - db[i + 2]) > 6) diff++;
          light += da[i] + da[i + 1] + da[i + 2];
        }
        return { pct: (diff / (w * h)) * 100, brightness: light / (w * h * 3) };
      },
      viaWorker.png.toString('base64'),
      viaMain.png.toString('base64'),
    );
    await diffPage.close();
    check(`a fixed monolith frame from the worker and from the main thread differ in ${result.pct.toFixed(3)} % of pixels (limit 0.05 %) and are not blank (mean brightness ${result.brightness.toFixed(1)} / 255)`, result.pct <= 0.05 && result.brightness > 8, JSON.stringify({ ...result, sceneScale: [viaWorker.stats?.sceneScale, viaMain.stats?.sceneScale] }));
  } else check('both modes produced a frame to compare', false, JSON.stringify({ worker: !!viaWorker.png, main: !!viaMain.png }));
  check('no page or console errors in either mode', viaWorker.errors.length === 0 && viaMain.errors.length === 0, [...viaWorker.errors, ...viaMain.errors].slice(0, 3).join(' | '));
}

// ── accessible names: what a screen reader reads where two blocks meet ──────────────────────────────────────────────────────────
// 24.11.2026 (docs/adr/0038 §13, the owner's claim audit): the headline is two block lines, the closing manifesto's last sentence is a
// block of its own, and each "how we built it" note starts with a Roman numeral in its own grid cell. Read as one string those junctions
// could glue two words together ("kurulmuşlüks", "unutulmayan.Gerisi", "IDonanımla"). Measured on the live site they do not: Chrome puts a
// space at a block boundary both in innerText and in the accessible name. These checks hold that, in every public language of the build, and
// they are written without any language's words: the accessible name must be exactly the visible text with its line breaks turned into spaces.
if (want('accname')) {
  group('Accessible names: the headline and the closing on the home page, the three notes on /teknik, read with a space where their blocks meet, nothing glued, nothing lost (docs/adr/0038 §13, 0040)');
  // Chrome builds the full accessibility tree only for a browser that asks for it; the shared browser above does not, and turning it on there
  // would measure every other check with accessibility instrumentation running. This group gets a browser of its own.
  const axBrowser = await puppeteer.launch({ executablePath: chrome, headless: true, args: ['--no-sandbox', '--force-renderer-accessibility=complete'] });
  const norm = (s) => (s ?? '').replace(/\s+/g, ' ').trim();
  // Spacing inside a line is not what is asked: the name may hold whitespace the visible text does not. French writes a no-break space before a
  // colon, and a Chinese run is split into word boxes (MaskText), which Chrome joins with spaces. What must hold is that the name carries the same
  // characters in the same order AND at least one space where two blocks meet, so none of the owner's glued readings ("IDonanımla",
  // "kurulmuşlüks", "unutulmayan.Gerisi") can occur. This builds exactly that pattern out of the visible text, in any language.
  const sameWithBreaks = (text) => {
    const lines = (text ?? '').split('\n').map((line) => line.trim()).filter(Boolean);
    const loose = (line) => [...line.replace(/\s+/g, '')].map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s*');
    return new RegExp(`^\\s*${lines.map(loose).join('\\s+')}\\s*$`);
  };
  for (const lang of publicLangs(['en', 'tr', 'de', 'fr', 'es', 'ar', 'zh'])) {
    const page = await axBrowser.newPage();
    await page.setViewport(DESKTOP);
    await page.setExtraHTTPHeaders({ 'accept-language': 'en-US,en;q=0.9' });
    await page.goto(url(lang), { waitUntil: 'networkidle2', timeout: 60000 });
    await sleep(900);
    const client = await page.createCDPSession();
    await client.send('Accessibility.enable');
    await client.send('DOM.enable');
    /** The name Chrome computes for one element, after the element has been drawn (content-visibility: auto skips what is far away). */
    const read = async (selector) => {
      const there = await page.$eval(selector, (el) => { el.scrollIntoView({ block: 'center', behavior: 'instant' }); return true; }).catch(() => false);
      if (!there) return { text: null, name: null };
      await sleep(900);
      const text = await page.$eval(selector, (el) => el.innerText);
      const { root } = await client.send('DOM.getDocument', { depth: -1 });
      const { nodeId } = await client.send('DOM.querySelector', { nodeId: root.nodeId, selector });
      const { nodes } = nodeId ? await client.send('Accessibility.getPartialAXTree', { nodeId, fetchRelatives: false }) : { nodes: [] };
      return { text, name: nodes[0]?.name?.value ?? null, role: nodes[0]?.role?.value ?? null };
    };
    // The headline and the closing are on the home page; the three notes are on the technical page since docs/adr/0040.
    const places = [
      ['the headline', 'h1#hero-title'],
      ['the closing manifesto', 'section[aria-labelledby="closing-title"]', '#closing-title'],
      ['note I', '#how-we-built-it details.note:nth-of-type(1) summary', undefined, '/teknik'],
      ['note II', '#how-we-built-it details.note:nth-of-type(2) summary', undefined, '/teknik'],
      ['note III', '#how-we-built-it details.note:nth-of-type(3) summary', undefined, '/teknik'],
    ];
    let onPath = '/';
    for (const [what, selector, textSelector, path = '/'] of places) {
      if (path !== onPath) {
        await page.goto(url(lang, path), { waitUntil: 'networkidle2', timeout: 60000 });
        await sleep(900);
        onPath = path;
      }
      const node = await read(selector);
      // A region takes its name from the element that labels it, so the text to compare is that element's.
      const visible = textSelector ? (await read(textSelector)).text : node.text;
      const ok = Boolean(node.name) && Boolean(visible) && sameWithBreaks(visible).test(node.name);
      check(`${lang}: ${what} is read with a space where its blocks meet, and with none of its text lost`, ok, `name=${JSON.stringify(norm(node.name).slice(0, 110))} text=${JSON.stringify(norm(visible).slice(0, 110))}`);
    }
    // The numerals are part of what is read, so they must be separated from the title; nothing here hides them.
    const first = await read('#how-we-built-it details.note:nth-of-type(1) summary');
    check(`${lang}: the note's numeral is read as its own word (never glued to the title)`, /^(I|II|III)\s\S/.test(norm(first.name)), JSON.stringify(norm(first.name).slice(0, 60)));
    await page.close();
  }
  await axBrowser.close();
}

// ── no cookie, no storage, no third party ───────────────────────────────────────────────────────────────────────────────────────
// 24.11.2026 (docs/adr/0038 §13): the site claims it sets no cookie, runs no analytics, stores nothing on the device and loads nothing from a
// third party (Studio.p2Text, Studio.f2TextNoForm, Privacy.cookies, Specimen.studioSite.c2). Those are claims a browser can settle, so it does.
if (want('privacy')) {
  group('No cookie, no analytics, nothing stored on the device, nothing from a third party: the privacy claims, measured (docs/adr/0038 §13)');
  const page = await newPage();
  const host = new URL(BASE).host;
  const foreign = [];
  const setCookies = [];
  page.on('request', (r) => {
    const target = r.url();
    if (/^(?:data|blob):/.test(target)) return; // an inline SVG or an object URL is this document, not another host
    try { if (new URL(target).host !== host) foreign.push(`${r.resourceType()} ${target.slice(0, 120)}`); } catch { /* not an absolute URL */ }
  });
  page.on('response', (r) => { const raw = r.headers()['set-cookie']; if (raw) setCookies.push(`${r.url().slice(0, 80)} -> ${raw.replace(/\s+/g, ' ').slice(0, 80)}`); });
  await page.goto(`${BASE}/?m=us`, { waitUntil: 'networkidle2', timeout: 60000 });
  // A visitor's whole page: the films, the rings, the smooth scroll and every lazy chunk get their chance to store something.
  const height = await page.evaluate(() => document.body.scrollHeight);
  for (let y = 0; y < height; y += 800) { await page.evaluate((top) => window.scrollTo(0, top), y); await sleep(150); }
  await sleep(1500);
  const stored = await page.evaluate(async () => {
    const safe = (fn) => { try { return fn(); } catch { return 'blocked'; } };
    let dbs = [];
    try { dbs = (await indexedDB.databases()).map((d) => d.name); } catch { dbs = ['unreadable']; }
    let workers = 0;
    try { workers = (await navigator.serviceWorker.getRegistrations()).length; } catch { workers = 0; }
    return { cookie: safe(() => document.cookie), local: safe(() => Object.keys(localStorage)), session: safe(() => Object.keys(sessionStorage)), dbs, workers };
  });
  const empty = stored.cookie === '' && Array.isArray(stored.local) && stored.local.length === 0 && Array.isArray(stored.session) && stored.session.length === 0 && stored.dbs.length === 0 && stored.workers === 0;
  check('the page stores nothing on the device: no cookie, no localStorage, no sessionStorage, no database, no service worker', empty, JSON.stringify(stored));
  // No third party may load at all: the one exception there was (the briefing form's bot check) went with the form (docs/adr/0039).
  const unexpected = foreign;
  check('nothing loads from a third party', unexpected.length === 0, unexpected.slice(0, 3).join(' | '));
  check('no response sets a cookie', setCookies.length === 0, setCookies.slice(0, 2).join(' | '));
  await page.close();
}

await browser.close();
// The names come before the summary line: a caller that shows only the tail of the output (scripts/release-verify.mjs) still shows what failed.
if (failures.length) console.log(`\nFailed checks (${failures.length}):\n${failures.map((f) => `  - ${f}`).join('\n')}`);
console.log(`\n${results.filter(Boolean).length}/${results.length} browser checks passed${results.every(Boolean) ? '' : `, ${results.filter((r) => !r).length} FAILED`}${retried.length ? ` (${retried.length} measurement${retried.length > 1 ? 's' : ''} settled only on a later page load: ${retried.join(', ')})` : ''}`);
process.exit(results.every(Boolean) ? 0 : 1);
