#!/usr/bin/env node
/**
 * HTTP smoke + security test against a RUNNING server (npm run build && npm start, then in another terminal:
 * npm run smoke). No browser needed, Node 20+ only.
 *
 *   node scripts/smoke.mjs [baseUrl]            default http://localhost:3000
 *
 * Optional environment:
 *   MOCK_WEBHOOK_PORT   start a mock receiver on this port to verify delivery. Start the app with
 *                       CONTACT_WEBHOOK_URL=http://127.0.0.1:<port>/hook (and optionally CONTACT_WEBHOOK_SECRET).
 *   WEBHOOK_SECRET      the same secret, to verify the HMAC signature.
 *   TURNSTILE_MODE      how the server under test is configured (default "pass"):
 *                         pass   TURNSTILE_SECRET_KEY=1x0000000000000000000000000000000AA (Cloudflare's always-pass test
 *                                secret): a missing token is refused, any token passes. Needs internet access.
 *                         off    no TURNSTILE_SECRET_KEY in development: the check is skipped.
 *                         unset  no TURNSTILE_SECRET_KEY in production: the form must answer 503.
 *   EXPECT_LOCALES      languages that must be public (default "en,tr", in every environment: docs/adr/0035; the seven capital centres of
 *                       docs/adr/0018 are "en,tr,ar,de,fr,es,zh", "...,ja" only with NEXT_PUBLIC_PREVIEW_LOCALES=1). Every other language must answer 404.
 *   EXPECT_CSP_MODE     "report-only" to expect the report-only CSP header instead of the enforcing one (default: enforce, docs/adr/0024).
 *   STRESS=1            also fire 250 page requests from one address to prove the page-level limiter.
 *
 * Release switches (lib/flags.ts, docs/adr/0035-sales-ready-release.md). The server under test was BUILT with some values of these; run the smoke with
 * the same ones (NEXT_PUBLIC_ values are inlined at build time), or the checks below describe a different site:
 *   NEXT_PUBLIC_CONTACT_EMAIL, NEXT_PUBLIC_SHOW_PRICING, NEXT_PUBLIC_BRIEFING_ENABLED, NEXT_PUBLIC_SHOW_ENTERPRISE (docs/adr/0038-studio-only-site.md)
 * Default (all unset): no price, no briefing form, /api/briefing answers 404, every call to action is a mail link to the configured address, and the site is the
 * studio only: no enterprise cards, no "Outbound pilot" band, /pilot, /outbound and the fail-safe-queue specimen answer a 301 to the home page.
 * Both switches "true": the form, the bands, the long privacy notice and the API checks of the earlier releases (the full set, including the mock webhook).
 */
import { createHmac } from 'node:crypto';
import { createServer, request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';

const BASE = (process.argv[2] ?? process.env.BASE_URL ?? 'http://localhost:3000').replace(/\/$/, '');
const ORIGIN = new URL(BASE).origin;
const ALL_LOCALES = ['en', 'tr', 'ar', 'de', 'fr', 'es', 'zh', 'ja'];
const OPEN = (process.env.EXPECT_LOCALES ?? 'en,tr').split(',').map((s) => s.trim()).filter(Boolean);
const CLOSED = ALL_LOCALES.filter((l) => !OPEN.includes(l));
// The release switches the server was built with (lib/flags.ts). The briefing's first step is the price question, so the form needs both.
const flagOn = (value) => value === 'true' || value === '1';
const PRICING_ON = flagOn(process.env.NEXT_PUBLIC_SHOW_PRICING);
const BRIEFING_ON = flagOn(process.env.NEXT_PUBLIC_BRIEFING_ENABLED) && PRICING_ON;
// The enterprise layer (docs/adr/0038): ON (the FEATURE build) every earlier check below runs unchanged; OFF (the shipped site) the same places check the opposite.
const ENTERPRISE_ON = flagOn(process.env.NEXT_PUBLIC_SHOW_ENTERPRISE);
const CONTACT = (process.env.NEXT_PUBLIC_CONTACT_EMAIL ?? '').trim();
// The capital centre (market) each language suggests (lib/market.ts).
const MARKET_OF = { en: 'us', tr: 'tr', ar: 'me', de: 'dach', fr: 'fr', es: 'wealth', zh: 'asia' };
// <html lang>, hreflang and JSON-LD carry the BCP 47 tag of the language (Simplified Chinese is zh-Hans).
const HTML_LANG = { zh: 'zh-Hans' };
const TAGS = OPEN.map((l) => HTML_LANG[l] ?? l);
const TURNSTILE_MODE = process.env.TURNSTILE_MODE ?? 'pass';
const results = [];

function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? '  PASS' : '  FAIL'}  ${name}${!ok && detail ? `\n          ${detail}` : ''}`);
}
const section = (title) => console.log(`\n${title}`);
// A keep-alive socket that the server closes at its idle timeout can be picked up by the client in the same instant; the request then dies with
// "fetch failed" / ECONNRESET before the server ever sees it (22.11.2026: twice in the RELEASE run, at the six parallel /api/briefing calls, while
// the same calls pass on their own). Exactly that error is retried once on a fresh socket; any other failure, or a second reset, still throws.
const isResetSocket = (err) => err instanceof TypeError && /fetch failed/.test(String(err.message)) && /ECONNRESET|UND_ERR_SOCKET|other side closed|socket hang up/i.test(`${err.cause?.code ?? ''} ${err.cause?.message ?? ''}`);
const fetchOnce = async (url, init) => {
  try {
    return await fetch(url, init);
  } catch (err) {
    if (!isResetSocket(err)) throw err;
    return fetch(url, init);
  }
};
const get = (path, init = {}) => fetchOnce(BASE + path, { redirect: 'manual', ...init });
// Documentation addresses (RFC 5737), randomised per run: the limiter remembers an address for 10 minutes, so
// reusing the same fake addresses on a second run would (correctly) be rate limited from the start.
const runSalt = Math.floor(Math.random() * 250) + 1;
const uniqueIp = (() => {
  let n = 0;
  return () => `198.51.${runSalt}.${(++n % 250) + 1}`;
})();

const post = (body, { ip = uniqueIp(), headers = {}, raw = false } = {}) =>
  fetchOnce(`${BASE}/api/briefing`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: ORIGIN, 'x-forwarded-for': ip, ...headers },
    body: raw ? body : JSON.stringify(body),
  });

const valid = (over = {}) => ({
  projectType: 'showcase',
  budget: 't1',
  timeline: 'w6',
  name: 'Jane Doe',
  company: 'Acme Holding, Chief Marketing Officer',
  email: 'jane@example.com',
  message: 'A cinematic site for our flagship residences.',
  role: 'decider',
  consent: true,
  locale: 'en',
  website: '',
  turnstileToken: TURNSTILE_MODE === 'pass' ? 'XXXX.DUMMY.TOKEN.XXXX' : undefined,
  elapsedMs: 9000,
  ...over,
});

/* ── mock webhook receiver ───────────────────────────────────────────────────────────────────── */
const received = [];
let mock;
if (process.env.MOCK_WEBHOOK_PORT) {
  mock = createServer((req, res) => {
    let data = '';
    req.on('data', (c) => (data += c));
    req.on('end', () => {
      received.push({ headers: req.headers, body: data });
      // Test hooks for the retry rule (lib/server/deliver.ts): a company named FAILONCE answers 503 to the first try of a delivery
      // and 200 to the second; ALWAYSFAIL answers 503 to everything.
      let status = 200;
      try {
        const lead = JSON.parse(data);
        const tries = received.filter((r) => r.headers['idempotency-key'] === req.headers['idempotency-key']).length;
        if (/ALWAYSFAIL/.test(lead.company ?? '')) status = 503;
        else if (/FAILONCE/.test(lead.company ?? '') && tries === 1) status = 503;
      } catch {
        // not JSON: answer 200 like before
      }
      res.writeHead(status).end(status === 200 ? 'ok' : 'unavailable');
    });
  });
  await new Promise((r) => mock.listen(Number(process.env.MOCK_WEBHOOK_PORT), '127.0.0.1', r));
}

/* ── 1. Home page, headers, CSP ──────────────────────────────────────────────────────────────── */
section('Home page, security headers, CSP nonce');
const home = await get('/');
const html = await home.text();
// docs/adr/0024-csp-enforced.md: the policy is enforced (Content-Security-Policy); a server started with CSP_MODE=report-only is checked with EXPECT_CSP_MODE=report-only.
const expectEnforce = process.env.EXPECT_CSP_MODE !== 'report-only';
const cspHeader = expectEnforce ? 'content-security-policy' : 'content-security-policy-report-only';
const otherCspHeader = expectEnforce ? 'content-security-policy-report-only' : 'content-security-policy';
const csp = home.headers.get(cspHeader) ?? '';
const nonce = /'nonce-([^']+)'/.exec(csp)?.[1];

check('GET / returns 200 HTML', home.status === 200 && (home.headers.get('content-type') ?? '').includes('text/html'), `status ${home.status}`);
// docs/adr/0023: the document asks for ONE small loader and no framework script; React and Next start after the first contentful paint.
{
  const tags = [...html.matchAll(/<script\b[^>]*\bsrc="(\/_next\/static\/chunks\/[^"]+)"[^>]*>/g)].map((m) => ({ src: m[1], tag: m[0] }));
  const eager = tags.filter((t) => !/noModule/i.test(t.tag));
  const boot = eager.filter((t) => /\/sf-boot\.[0-9a-f]{12}\.js$/.test(t.src));
  check('the document asks for ONE script, the framework loader, and no React or Next chunk (docs/adr/0023)', boot.length === 1 && eager.length === 1, `${JSON.stringify(eager.map((t) => t.src))} (${tags.length} chunk tags, ${(html.match(/<script/g) ?? []).length} script tags, ${html.length} bytes)`);
  if (boot[0]) {
    const loader = await get(boot[0].src);
    const text = await loader.text();
    const named = [...new Set(text.match(/static\/chunks\/[\w.-]+\.js/g) ?? [])];
    check('the loader is immutable JavaScript, waits for the first contentful paint and names the scripts it starts', loader.status === 200 && /javascript/.test(loader.headers.get('content-type') ?? '') && /immutable/.test(loader.headers.get('cache-control') ?? '') && /first-contentful-paint/.test(text) && named.length >= 6, `${loader.status} ${named.length} scripts`);
    const missing = [];
    for (const name of named) if ((await get(`/_next/${name}`)).status !== 200) missing.push(name);
    check('every script the loader starts exists', missing.length === 0, missing.join(', '));
  }
}
check('Strict-Transport-Security (2 years, subdomains, preload)', home.headers.get('strict-transport-security') === 'max-age=63072000; includeSubDomains; preload', home.headers.get('strict-transport-security'));
check('X-Frame-Options SAMEORIGIN', home.headers.get('x-frame-options') === 'SAMEORIGIN');
check('X-Content-Type-Options nosniff', home.headers.get('x-content-type-options') === 'nosniff');
check('Referrer-Policy strict-origin-when-cross-origin', home.headers.get('referrer-policy') === 'strict-origin-when-cross-origin');
const pp = home.headers.get('permissions-policy') ?? '';
check('Permissions-Policy disables camera, microphone, geolocation', ['camera=()', 'microphone=()', 'geolocation=()'].every((p) => pp.includes(p)), pp);
check('X-Powered-By is not sent', home.headers.get('x-powered-by') === null);
check(`CSP is delivered as ${cspHeader}, and not as ${otherCspHeader}`, csp !== '' && home.headers.get(otherCspHeader) === null, `${cspHeader}: ${csp ? 'present' : 'missing'}, ${otherCspHeader}: ${home.headers.get(otherCspHeader) ? 'present' : 'absent'}`);
check('CSP reports violations to /api/csp-report', csp.includes('report-uri /api/csp-report'));
check('upgrade-insecure-requests is only sent when enforcing (browsers ignore it in report-only)', expectEnforce || !csp.includes('upgrade-insecure-requests'));
check('CSP has a per-request nonce + strict-dynamic', Boolean(nonce) && csp.includes("'strict-dynamic'"));
const scriptSrc = /script-src ([^;]+)/.exec(csp)?.[1] ?? '';
// A development server needs 'unsafe-eval' for hot reloading; the production policy must not have it.
const devServer = scriptSrc.includes('unsafe-eval');
check("CSP script-src has no 'unsafe-inline' (and no 'unsafe-eval' in production)", !scriptSrc.includes('unsafe-inline') && (devServer || !scriptSrc.includes('unsafe-eval')), scriptSrc);
check('CSP object-src none, base-uri self, frame-ancestors self', csp.includes("object-src 'none'") && csp.includes("base-uri 'self'") && csp.includes("frame-ancestors 'self'"));
const origins = [...csp.matchAll(/https:\/\/[^\s;']+/g)].map((m) => m[0]);
check('CSP names no third party except challenges.cloudflare.com (Turnstile)', origins.length > 0 && origins.every((o) => o === 'https://challenges.cloudflare.com'), origins.join(' '));
check('CSP allows no inline <style> hash (Lemon Squeezy is gone)', (csp.match(/'sha256-[^']+'/g) ?? []).length === 0, csp.match(/'sha256-[^']+'/g)?.join(' '));
check('CSP allows the Turnstile script and challenge frame', scriptSrc.includes('https://challenges.cloudflare.com') && /frame-src [^;]*https:\/\/challenges\.cloudflare\.com/.test(csp));

const scriptTags = [...html.matchAll(/<script\b([^>]*)>/gi)].map((m) => m[1]).filter((attrs) => !/type="application\/ld\+json"/i.test(attrs));
const unnonced = scriptTags.filter((attrs) => !attrs.includes(`nonce="${nonce}"`));
check(`every executable <script> carries the nonce (${scriptTags.length} scripts)`, scriptTags.length > 0 && unnonced.length === 0, unnonced.slice(0, 2).join(' | '));

const second = await (await get('/')).headers.get(cspHeader);
check('nonce changes on every request', Boolean(second) && second !== csp);

check('<html lang="en" dir="ltr">', /<html[^>]*\blang="en"/.test(html) && /<html[^>]*\bdir="ltr"/.test(html));
check('title is the studio title (no price)', /<title>syncflow\.agency \| Digital architecture studio<\/title>/.test(html));
check('one <h1> with the two hero lines (the 22.11.2026 headline)', (html.match(/<h1\b/g) ?? []).length === 1 && html.includes('Luxury websites,') && html.includes('engineered for speed.'));
check('the sections are there (architecture, showcase, studio) and the language section is gone', ['architecture', 'showcase', 'studio'].every((id) => new RegExp(`<section[^>]*id="${id}"`).test(html)) && !/<section[^>]*id="reach"/.test(html));
check(BRIEFING_ON ? 'the briefing section is there (the form is switched on)' : 'there is no briefing section and nothing links to #briefing (the form is switched off)', /<section[^>]*id="briefing"/.test(html) === BRIEFING_ON && (BRIEFING_ON || !/#briefing/.test(html)));
// Since docs/adr/0038 section 12 the logistics card belongs to the enterprise layer: it, its footer link and the "Four industries." headline exist only while the switch is on.
const CARD_IDS = ['show-estate', 'show-clinic', 'show-law', ...(ENTERPRISE_ON ? ['show-logistics'] : [])];
check(ENTERPRISE_ON ? 'the showcase has exactly the four sectors (real estate, clinics, corporate law, logistics) and no SaaS' : 'the showcase has exactly the three studio sectors (real estate, clinics, corporate law): no logistics card (docs/adr/0038 section 12) and no SaaS', CARD_IDS.every((id) => html.includes(`id="${id}"`)) && (ENTERPRISE_ON || !html.includes('id="show-logistics"')) && !/show-saas|SaaS/.test(html));
// The words of a heading may sit in separate masked spans, so phrases are compared against the page's text with the tags removed.
const pageText = html.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#x27;/g, "'").replace(/\s+/g, ' ');
check(ENTERPRISE_ON ? 'the showcase headline counts four industries and the footer links the logistics card' : 'the showcase headline counts three industries and the footer has no logistics link (docs/adr/0038 section 12)', ENTERPRISE_ON ? pageText.includes('Four industries.') && html.includes('href="/#show-logistics"') : pageText.includes('Three industries.') && !pageText.includes('Four industries.') && !html.includes('href="/#show-logistics"'));
const enterpriseCards = pageText.includes('Fail-Safe Enterprise Automation') && pageText.includes('Deep Enterprise Integrations') && pageText.includes('Salesforce') && pageText.includes('SAP') && pageText.includes('HubSpot') && pageText.includes('Oracle') && pageText.includes('no partnership, certification or conformance is implied');
check(ENTERPRISE_ON ? 'the architecture section carries the two enterprise columns (fail-safe automation, deep integrations) and the note that implies no partnership' : 'the architecture section is the front end only: no enterprise column, no queue / integration / zero-trust simulator, and none of their names on the home page (docs/adr/0038)', ENTERPRISE_ON ? enterpriseCards : !/Fail-Safe Enterprise Automation|Deep Enterprise Integrations|Zero-Trust Security Flow|Salesforce|HubSpot|Oracle|\bSAP\b/.test(pageText) && !/q-parcel/.test(html));
// "High-ROI digital ecosystems" was a return promise nobody had measured; it is gone (docs/adr/0035, correction round), and no ROI wording replaces it.
// 22.11.2026 (docs/adr/0038 §10): the hero names the studio's three sectors instead of "enterprise scale / secure workflow automation"; with the enterprise switch off those two
// phrases may appear nowhere on the home page (with it on, "enterprise scale" is still in Architecture card IV).
check(ENTERPRISE_ON ? 'the hero carries the owner\u2019s phrases (luxury, high-performance websites; cannot afford to look ordinary) and promises no return (no "high-ROI", no ROI)' : 'the hero carries the owner\u2019s phrases (luxury, high-performance websites; cannot afford to look ordinary), the retired "enterprise scale" and "workflow automation" are gone, and the page promises no return (no "high-ROI", no ROI)', /luxury, high-performance websites/i.test(pageText) && /cannot afford to look ordinary/i.test(pageText) && (ENTERPRISE_ON || !/enterprise scale|workflow automation/i.test(pageText)) && !/high-ROI|\bROI\b|return on investment/i.test(pageText));
// The owner's word list for the hero (22.11.2026): enterprise, workflow automation, audit, pilot may not appear in the hero section. With the enterprise switch on the pilot band is part of the hero by design.
const heroMarkup = /<section[^>]*id="top"[\s\S]*?<\/section>/.exec(html)?.[0] ?? '';
const heroText = heroMarkup.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/\s+/g, ' ');
check(ENTERPRISE_ON ? 'the hero names no audit and no workflow automation (the pilot band is part of it while the enterprise switch is on)' : 'the hero carries none of the retired words: enterprise, workflow automation, audit, pilot', ENTERPRISE_ON ? !/workflow automation|\baudit\b/i.test(heroText) : !/enterprise|workflow automation|\baudit\b|\bpilot\b/i.test(heroText), heroText.match(/enterprise|workflow automation|\baudit\b|\bpilot\b/i)?.[0] ?? '');
// 24.11.2026 (docs/adr/0038 section 12): the estate film is a camera move over photographs of a bright living room and a harbour at golden hour, and the place it shows is
// neither Istanbul nor the Bosphorus. The card used to open with "A residence above the Bosphorus"; it now says "above the water", and no city, strait or district name
// may appear anywhere in the page (seven languages, so the Arabic, Chinese and Japanese spellings are in the list too).
const PLACE_WORDS = /Bosph|Bospor|Boğaz|Bogaz|Bósforo|Bosforo|البوسفور|博斯普鲁斯|ボスポラス|Istanbul|İstanbul|Estambul|إسطنبول|伊斯坦布尔|イスタンブール/i;
check('the estate card claims no location: no Bosphorus, Istanbul or district name anywhere in the page (docs/adr/0038 section 12)', !PLACE_WORDS.test(pageText), pageText.match(PLACE_WORDS)?.[0] ?? '');
check('no invented enterprise credential in the page (no SLA, SOC 2, ISO 27001, uptime percentage or partner badge)', !/\bSLA\b|SOC ?2|ISO ?27001|99\.9+ ?%|uptime|certified partner/i.test(pageText));
check('the page makes no multi-language claim', !/seven languages|7 languages|every language|yedi dil|her dilde/i.test(html));
check('no Lemon Squeezy and no old offer anywhere in the page', !/lemonsqueezy|lemon\.js|\$2,500|\$2\.500|Start Project/i.test(html));
check(BRIEFING_ON ? 'the briefing panel is there and opts out of smooth scrolling (data-lenis-prevent)' : 'no form of any kind is on the page', BRIEFING_ON ? /<form[^>]*data-lenis-prevent/.test(html) : !/<form\b/.test(html));
// Every mail link is built from NEXT_PUBLIC_CONTACT_EMAIL (lib/contact.ts); the address is written nowhere in the code.
const mailLinks = (markup) =>
  [...markup.matchAll(/href="(mailto:[^"]+)"/g)].map((m) => {
    const raw = m[1].replace(/&amp;/g, '&');
    const url = new URL(raw);
    return { raw, to: decodeURIComponent(url.pathname), subject: url.searchParams.get('subject'), body: url.searchParams.get('body') };
  });
const AUDIT = { subject: 'Free site audit request', body: 'Website URL:\n\nWhat matters most (speed / SEO / mobile / redesign):\n' };
// The body travels with CRLF line breaks (RFC 6068, %0D%0A): compare it with the text's own LF.
const isAudit = (link) => link.to === CONTACT && link.subject === AUDIT.subject && link.body?.replace(/\r\n/g, '\n') === AUDIT.body;
// The exact tail of the audit link: subject and body percent-encoded, every line break %0D%0A (tests/delivery/mailto.test.mjs proves the encoder; this proves the page uses it).
const AUDIT_QUERY = '?subject=Free%20site%20audit%20request&body=Website%20URL%3A%0D%0A%0D%0AWhat%20matters%20most%20%28speed%20%2F%20SEO%20%2F%20mobile%20%2F%20redesign%29%3A%0D%0A';
if (CONTACT) {
  check(`the contact address comes from NEXT_PUBLIC_CONTACT_EMAIL and is published (mailto ${CONTACT})`, mailLinks(html).some((link) => link.to === CONTACT));
  const hero = /<section[^>]*id="top"[\s\S]*?<\/section>/.exec(html)?.[0] ?? '';
  const footer = /<footer[\s\S]*?<\/footer>/.exec(html)?.[0] ?? '';
  // While the form is on, the hero's primary action is the briefing (components/sections/Hero.tsx); the audit request is then in the footer. While it is off
  // (22.11.2026, docs/adr/0038 §10), the hero's primary action scrolls to the showcase and its mail link is the plain address; the audit request stays in the footer and the phone bar.
  check(
    BRIEFING_ON ? 'the footer carries the free site audit request (the hero keeps the briefing as its primary action while the form is on)' : 'the hero carries a plain mail link to the address (its quiet second action) and the footer carries the free site audit request: a mail with the subject "Free site audit request" and the two prompts in the body',
    (BRIEFING_ON || mailLinks(hero).some((link) => link.to === CONTACT)) && mailLinks(footer).some(isAudit),
    `hero ${mailLinks(hero).length} mail link(s), footer ${mailLinks(footer).length}`,
  );
  check('the audit link is percent-encoded to the letter and its line breaks are %0D%0A (a bare %0A never appears)', mailLinks(footer).filter(isAudit).every((link) => link.raw === `mailto:${CONTACT}${AUDIT_QUERY}`) && mailLinks(footer).some(isAudit), mailLinks(footer).find(isAudit)?.raw ?? 'no audit link in the footer');
  // The address is also plain text beside the main mail calls to action, for a visitor whose browser opens no mail program (hero while the form is off, footer always).
  const flat = (markup) => markup.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  check('the address is also plain text next to the call to action: in the hero (form off) and in the footer', (BRIEFING_ON || flat(hero).includes(CONTACT)) && flat(footer).includes(CONTACT), `hero ${flat(hero).includes(CONTACT)}, footer ${flat(footer).includes(CONTACT)}`);
  check('every mail link on the page goes to the configured address (no other address is written in the page)', mailLinks(html).every((link) => link.to === CONTACT), [...new Set(mailLinks(html).map((link) => link.to))].join(', '));
} else {
  check('NEXT_PUBLIC_CONTACT_EMAIL is not set: the page has no mail link at all (nothing is invented)', !/mailto:/.test(html));
}
check('no unverified claim in the HTML (locked 60 FPS, 120Hz, LCP < 1.2s, AV1, example percentages)', !/locked 60|60 FPS|120\s?Hz|LCP\s*&lt;|LCP\s*<|\bAV1\b|\+212|adaptive bitrate/i.test(html));

const alternates = [...html.matchAll(/<link[^>]+rel="alternate"[^>]*>/g)].map((m) => m[0]);
const hreflangs = alternates.map((a) => /hrefLang="([^"]+)"/i.exec(a)?.[1]).filter(Boolean);
check(`hreflang alternates: ${TAGS.join(' ')} + x-default, and no language that is not public`, [...TAGS, 'x-default'].every((l) => hreflangs.includes(l)) && !CLOSED.some((l) => hreflangs.includes(HTML_LANG[l] ?? l)), hreflangs.join(','));
check('canonical link present', /<link[^>]+rel="canonical"/.test(html));
check('Open Graph + Twitter card tags', /property="og:title"/.test(html) && /property="og:locale"/.test(html) && /name="twitter:card"/.test(html));

const ld = /<script type="application\/ld\+json">(.*?)<\/script>/s.exec(html)?.[1];
let graph = [];
try {
  graph = JSON.parse(ld ?? '{}')['@graph'] ?? [];
} catch {}
const types = graph.map((n) => n['@type']);
check('JSON-LD parses: Organization, WebSite, ProfessionalService', ['Organization', 'WebSite', 'ProfessionalService'].every((t) => types.includes(t)), types.join(','));
check('JSON-LD has no offer, price, ratings, reviews or address', !/makesOffer|"price"|aggregateRating|review|streetAddress|telephone/.test(ld ?? ''));
const siteLangs = graph.find((n) => n['@type'] === 'WebSite')?.inLanguage ?? [];
check('JSON-LD lists only the public languages', JSON.stringify([...siteLangs].sort()) === JSON.stringify([...TAGS].sort()), siteLangs.join(','));

/* ── 1b. No language gate: the root address, the browser's language, the market and crawlers (docs/adr/0038 §16) ───────────────── */
section('No language gate, the root address and the browser\'s language, the market, crawlers (docs/adr/0038 §16)');
const UA = {
  googlebot: 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
  bingbot: 'Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)',
  facebook: 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
  // What Lighthouse and PageSpeed Insights send: they must get exactly what a visitor gets, because they measure it.
  lighthouse: 'Mozilla/5.0 (Linux; Android 11; moto g power (2022)) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/154.0.0.0 Mobile Safari/537.36 Chrome-Lighthouse',
  browser: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/154.0.0.0 Safari/537.36',
};
// Nothing of the removed gate may be left in any page: its layer, its market cards, its language chips, its heading.
const GATE_TRACES = [/class="gate"/, /gate-market/, /gate-lang/, /gate-title/, /gate-skip/, /role="dialog"[^>]*aria-modal/, /Choose your language/i, /Dilinizi se/i];
const gateTrace = (page) => GATE_TRACES.filter((re) => re.test(page)).map(String).join(' ');
const pageAs = async (path, ua, headers = {}) => {
  const res = await get(path, { headers: { ...(ua ? { 'user-agent': ua } : {}), ...headers } });
  return { res, page: await res.text() };
};
// Text a visitor can read: no scripts (Next.js serialises its own data there), no styles, no tags.
const visibleText = (markup) => markup.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ');

const rootPage = await pageAs('/');
check('GET / is the page itself: no language gate in front of it, the headline is the first thing in the main content', rootPage.res.status === 200 && !gateTrace(rootPage.page) && rootPage.page.includes('Luxury websites,'), gateTrace(rootPage.page));
check('/ sets no cookie', rootPage.res.headers.get('set-cookie') === null, String(rootPage.res.headers.get('set-cookie')));
// No shared cache may keep "/" and hand one browser's language to another. Two separate things must hold, each checked strictly: the page
// itself must be unstorable (Next overwrites Vary on an app-router response with its own router list, from the middleware and from
// next.config alike, measured 24.11.2026), and the redirect further down must carry Vary: Accept-Language.
check('no shared cache may keep "/" (it is served no-store, so one browser’s language cannot be handed to another)', /no-store/i.test(rootPage.res.headers.get('cache-control') ?? ''), `cache-control "${rootPage.res.headers.get('cache-control')}"`);
// The language is reachable without JavaScript: the footer carries a plain link to every public translation (the header's menu is built on interest).
// React keeps the attribute as it is written in JSX (hrefLang), and HTML attribute names are case-insensitive, so the match must be too.
const footerLangs = OPEN.filter((code) => new RegExp(`href="${code === 'en' ? '/' : `/${code}`}"[^>]*hreflang="${HTML_LANG[code] ?? code}"`, 'i').test(rootPage.page));
check(`the ${OPEN.length} public languages are plain links on the page (no script needed to change language)`, footerLangs.length === OPEN.length, `found ${footerLangs.join(',') || 'none'}`);
for (const locale of OPEN) {
  const other = await pageAs(locale === 'en' ? '/' : `/${locale}`);
  check(`/${locale === 'en' ? '' : locale}: no trace of the gate here either`, !gateTrace(other.page), gateTrace(other.page));
}

// The browser's language decides on "/" and nowhere else (proxy.ts). Every answer says it varies by language.
const AL_TR = 'tr-TR,tr;q=0.9,en;q=0.8';
const negotiated = await pageAs('/', UA.browser, { 'accept-language': AL_TR });
check('GET / from a Turkish browser is sent to /tr (307), and the answer says it varies by language', negotiated.res.status === 307 && negotiated.res.headers.get('location')?.endsWith('/tr') && /accept-language/i.test(negotiated.res.headers.get('vary') ?? ''), `${negotiated.res.status} ${negotiated.res.headers.get('location')} vary ${negotiated.res.headers.get('vary')}`);
const english = await pageAs('/', UA.browser, { 'accept-language': 'en-US,en;q=0.9' });
check('GET / from an English browser is not redirected: "/" is the English page', english.res.status === 200 && english.page.includes('Luxury websites,'), `status ${english.res.status}`);
const stranger = await pageAs('/', UA.browser, { 'accept-language': 'is-IS,is;q=0.9' });
const strangerTarget = OPEN.includes('tr') ? '/tr' : null;
check('GET / from a browser whose languages this site does not speak falls back to Turkish' + (strangerTarget ? '' : ' (Turkish is closed in this build: it stays)'), strangerTarget ? stranger.res.status === 307 && stranger.res.headers.get('location')?.endsWith(strangerTarget) : stranger.res.status === 200, `${stranger.res.status} ${stranger.res.headers.get('location')}`);
const anything = await pageAs('/', UA.browser, { 'accept-language': '*' });
check('GET / from a browser with no preference ("*") is not redirected', anything.res.status === 200, `status ${anything.res.status}`);
const inside = await pageAs('/', UA.browser, { 'accept-language': AL_TR, 'sec-fetch-site': 'same-origin' });
check('a click from inside the site is never redirected: the language switcher can send a Turkish browser to the English page', inside.res.status === 200 && inside.page.includes('Luxury websites,'), `status ${inside.res.status}`);
const withMarket = await pageAs('/?m=us', UA.browser, { 'accept-language': AL_TR });
check('an address that already carries a market ("/?m=us") is the visitor\'s own word: no redirect', withMarket.res.status === 200, `status ${withMarket.res.status}`);
const keepsQuery = await pageAs('/?utm_source=smoke', UA.browser, { 'accept-language': AL_TR });
check('the redirect keeps the rest of the address', keepsQuery.res.status === 307 && keepsQuery.res.headers.get('location')?.endsWith('/tr?utm_source=smoke'), `${keepsQuery.res.status} ${keepsQuery.res.headers.get('location')}`);
const deeper = await pageAs('/privacy', UA.browser, { 'accept-language': AL_TR });
check('only "/" negotiates: every deeper address answers in the language of its own path', deeper.res.status === 200, `status ${deeper.res.status}`);
if (OPEN.includes('tr')) {
  const trFromEnglish = await pageAs('/tr', UA.browser, { 'accept-language': 'en-US,en;q=0.9' });
  check('/tr from an English browser stays Turkish (the path wins)', trFromEnglish.res.status === 200 && /<html[^>]*\blang="tr"/.test(trFromEnglish.page), `status ${trFromEnglish.res.status}`);
}
for (const [name, ua] of [['Googlebot', UA.googlebot], ['Bingbot', UA.bingbot], ['facebookexternalhit', UA.facebook]]) {
  const bot = await pageAs('/', ua, { 'accept-language': AL_TR });
  check(`${name} is never redirected by its language: "/" stays the English page for the index and x-default`, bot.res.status === 200 && bot.page.includes('Luxury websites,') && /<html[^>]*\blang="en"/.test(bot.page), `status ${bot.res.status} -> ${bot.res.headers.get('location') ?? ''}`);
}
for (const [name, ua] of [['Lighthouse / PageSpeed', UA.lighthouse], ['an ordinary browser', UA.browser]]) {
  const visitor = await pageAs('/', ua);
  check(`${name} gets the same page as everyone else (no gate, no cloaking)`, visitor.res.status === 200 && !gateTrace(visitor.page) && visitor.page.includes('Luxury websites,'), gateTrace(visitor.page));
}

// The market still lives in the address for the parts that price something (lib/market.ts); it no longer opens or closes anything.
for (const path of ['/?m=us', '/tr?m=tr', '/ar?m=me', '/de?m=dach', '/fr?m=fr', '/es?m=wealth', '/zh?m=asia', '/?m=int', '/?m=eu', '/de?m=fr']) {
  const prefix = path.startsWith('/?') ? 'en' : path.slice(1).split('?')[0];
  const passed = await pageAs(path);
  if (OPEN.includes(prefix)) check(`${path}: a market in the address is read and the page is the page`, passed.res.status === 200 && !gateTrace(passed.page), `status ${passed.res.status} ${gateTrace(passed.page)}`);
  else check(`${path}: the language is not public, so the address is a 404 whatever the market says`, passed.res.status === 404, `status ${passed.res.status}`);
}
const unknown = await pageAs('/?m=ZZtopmarket');
// Next.js serialises the request URL (query included) into its own router payload, JSON-escaped, inside <script> elements: that is not
// markup. What must hold: the page is served, the value never reaches the document markup, and an HTML injection attempt is not reflected.
const markup = unknown.page.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, '');
const injected = await pageAs('/?m=%3Cimg%20src%3Dx%20onerror%3Dalert(1)%3E');
check('an unknown market is ignored and never reaches the document markup', unknown.res.status === 200 && !markup.includes('ZZtopmarket') && !injected.page.includes('<img src=x onerror'));
if (PRICING_ON) {
  check('the home page names the currency of the market in the address (USD on /?m=us)', (await pageAs('/?m=us')).page.includes('USD') || /\$\d/.test(visibleText((await pageAs('/?m=us')).page)));
} else {
  const shown = visibleText(rootPage.page);
  check('no price is shown: no currency sign or code next to a number in the text a visitor reads, and no budget option', !/[$€₺£]\s?\d|\d\s?[$€₺£]|\b\d[\d.,]*\s?(?:USD|EUR|AED|TRY)\b/.test(shown) && !/name="budget"/.test(rootPage.page) && !/₺/.test(rootPage.page), shown.match(/.{20}[$€₺£]\s?\d.{10}/)?.[0] ?? '');
}
if (BRIEFING_ON) {
  check('the first step of the briefing names the minimum in dollars and offers the three bands above it (server-rendered, US default)', rootPage.page.includes('$50,000 – $100,000') && rootPage.page.includes('$100,000 – $250,000') && rootPage.page.includes('$250,000 +'));
  check('the old $25,000 floor is gone: no $25,000 option and no $25,000 – $50,000 band anywhere in the page', !/\$25,000/.test(rootPage.page));
  check('the three bands carry the enterprise descriptions (core architecture, enterprise infrastructure, custom ecosystems)', rootPage.page.includes('Core Architecture &amp; Workflow Automation') && rootPage.page.includes('Enterprise Infrastructure &amp; Multi-Region Ecosystem') && rootPage.page.includes('Custom Global Ecosystems'));
  check('the first step has exactly three options, all at or above the minimum: there is no "below" choice', (rootPage.page.match(/name="budget"/g) ?? []).length === 3 && !/Below \$|below the minimum/i.test(rootPage.page), `${(rootPage.page.match(/name="budget"/g) ?? []).length} budget options`);
  check('no old budget band (under $20k) is offered any more', !/\$5k|\$10k|\$20k|Let’s talk first|Let&#x27;s talk first/i.test(rootPage.page));
}

/* ── 1c. Seven capital centres (docs/adr/0018-seven-capital-centres.md) ───────────────────────── */
section('Seven capital centres: each page speaks its language, names its currency (docs/adr/0018)');
const normalise = (text) => text.replace(/[\s\u00a0\u202f]+/g, ' ');
const CENTRES = [
  // [language, path, the first line of that language's headline, the briefing's floor as that page formats it, a word of the briefing in that language]
  // 24.11.2026 (docs/adr/0038 §16): the gate that used to carry the per-language heading is gone, so each page is recognised by its own headline.
  ['en', '/', 'Luxury websites,', '$50,000', 'Investment'],
  ['tr', '/tr', 'Hızı mühendislikle kurulmuş', '₺2.475.000', 'Yatırım'],
  ['ar', '/ar', 'مواقع فاخرة،', '184,000', 'الاستثمار'],
  ['de', '/de', 'Luxuriöse Websites,', '45.000 €', 'Investition'],
  ['fr', '/fr', 'Des sites web de luxe,', '45 000 €', 'Investissement'],
  ['es', '/es', 'Sitios web de lujo,', '$50,000', 'Inversión'],
  ['zh', '/zh', '奢华网站，', '$50,000', '投资'],
];
for (const [code, path, headline, floor, word] of CENTRES) {
  if (!OPEN.includes(code)) continue;
  const centre = await pageAs(path);
  const text = normalise(centre.page);
  check(
    BRIEFING_ON ? `${path}: the page speaks ${code}, and the briefing opens at ${floor} in the page's own number format` : `${path}: the page speaks ${code}, and the minimum (${floor}) is not shown anywhere (prices are hidden)`,
    centre.res.status === 200 && centre.page.includes(headline) && (BRIEFING_ON ? text.includes(floor) && centre.page.includes(word) : !text.includes(floor)),
    `status ${centre.res.status}`,
  );
}
if (OPEN.includes('ar')) {
  const ar = await pageAs('/ar');
  check('/ar is right-to-left' + (BRIEFING_ON ? ' and names the dirham figure (184,000 AED)' : ''), /<html[^>]*\bdir="rtl"/.test(ar.page) && (!BRIEFING_ON || normalise(ar.page).includes('184,000 AED')));
}
if (OPEN.includes('zh')) {
  const zh = await pageAs('/zh');
  check('/zh is Simplified Chinese (lang zh-Hans) and the page names no web font it does not ship', /<html[^>]*\blang="zh-Hans"/.test(zh.page) && !/inter-display-latin/.test(zh.page.replace(/<script[\s\S]*?<\/script>/g, '')) );
}
if (OPEN.includes('de')) {
  const crossed = await pageAs('/de?m=wealth');
  check('the market and the language are independent: /de?m=wealth is German', crossed.res.status === 200 && /<html[^>]*\blang="de"/.test(crossed.page));
} else {
  const crossed = await pageAs('/tr?m=us');
  check('the market and the language are independent: /tr?m=us is Turkish', crossed.res.status === 200 && /<html[^>]*\blang="tr"/.test(crossed.page));
}
const trHome = await pageAs('/tr');
if (BRIEFING_ON) check('/tr: the briefing names the minimum in lira and offers the lira bands', trHome.page.includes('₺2.475.000') && trHome.page.includes('₺4.950.000') && trHome.page.includes('₺12.375.000 +'));
else check('/tr: prices are hidden, so there is no lira amount anywhere in the page', !trHome.page.includes('₺') && !/\d\s?TRY\b/.test(visibleText(trHome.page)));


/* ── 2. Locales ──────────────────────────────────────────────────────────────────────────────── */
section('Locales');
const MARKERS = {
  // The second marker is the header's call to action: the briefing while the form is switched on, otherwise "write to us" (a mail link, so only with an address).
  // 22.11.2026 (docs/adr/0038 §10): the hero headline is the owner's "Luxury websites, engineered for speed." in the two public languages and, as a draft translation, in the five dormant ones.
  tr: ['Hızı mühendislikle kurulmuş', ...(BRIEFING_ON ? ['Briefing Başlat'] : CONTACT ? ['Bize yazın'] : [])],
  ar: ['مواقع فاخرة،', 'مهندَسة للسرعة.'],
  de: ['Luxuriöse Websites,', 'gebaut für Geschwindigkeit.'],
  fr: ['Des sites web de luxe,', 'conçus pour la vitesse.'],
  es: ['Sitios web de lujo,', 'hechos para la velocidad.'],
  zh: ['奢华网站，', '为速度而造。'],
  ja: ['闇の中で築く。', '液体のように動く。'],
};
for (const code of OPEN.filter((l) => l !== 'en')) {
  const res = await get(`/${code}`);
  const body = await res.text();
  const dir = code === 'ar' ? 'rtl' : 'ltr';
  const htmlLang = HTML_LANG[code] ?? code;
  check(`/${code} renders in ${code} (lang attr, dir="${dir}", translated hero)`, res.status === 200 && new RegExp(`<html[^>]*\\blang="${htmlLang}"`).test(body) && new RegExp(`<html[^>]*\\bdir="${dir}"`).test(body) && (MARKERS[code] ?? []).every((w) => body.includes(w)), `status ${res.status}`);
}
// The proof line (owner's brief 22.11.2026, docs/adr/0038 §10; moved out of the hero by the design review of 24.11.2026, §17): one small
// sentence in the Studio section that names BOTH measured Lighthouse performance scores, each labelled, with the figures resolved from
// lib/metrics.ts — never the "to be measured" fallback, and never one number standing for both profiles.
const PROOF = { en: /^Lighthouse performance: mobile \d+ · desktop \d+\.$/, tr: /^Lighthouse performansı: mobil \d+ · masaüstü \d+\.$/ };
for (const [code, want] of Object.entries(PROOF)) {
  if (!OPEN.includes(code)) continue;
  const body = await (await get(code === 'en' ? '/' : `/${code}`)).text();
  const line = /<p[^>]*data-proof-line=""[^>]*>([^<]*)<\/p>/.exec(body)?.[1] ?? '';
  check(`${code === 'en' ? '/' : `/${code}`}: the proof line names the mobile and the desktop score separately, both resolved from lib/metrics.ts`, want.test(line), line || 'no data-proof-line paragraph');
  // And it is NOT on the first screen any more: the hero carries no metric strip and no proof sentence (docs/adr/0038 §17).
  check(`${code === 'en' ? '/' : `/${code}`}: the first screen carries no measurements (no metric strip, no hero proof line)`, !/class="hero-strip"/.test(body) && !/data-hero-proof/.test(body));
}
// The URL decides the language on every address except "/", where the browser's own Accept-Language does (proxy.ts, docs/adr/0038 §16).
for (const code of [...CLOSED, 'it', 'pt']) {
  const res = await get(`/${code}`);
  check(`/${code} is not public: 404`, res.status === 404, `status ${res.status}`);
}
// A stale NEXT_LOCALE cookie from an older release must change nothing: the language comes from the path, and on "/" from the browser's
// header (docs/adr/0038 §16). Both are measured with the cookie present: an English browser still gets the English page, and a Turkish
// browser is sent to /tr by its own header, exactly as it is without the cookie.
const cookieEnglish = await get('/', { headers: { 'accept-language': 'en-US,en;q=0.9', cookie: 'NEXT_LOCALE=tr' } });
const cookieTurkish = await get('/', { headers: { 'accept-language': 'tr-TR,tr;q=0.9', cookie: 'NEXT_LOCALE=tr' } });
check(
  'an old NEXT_LOCALE cookie is ignored: it cannot force a language, and it cannot stop the header from choosing one',
  cookieEnglish.status === 200 && /<html[^>]*\blang="en"/.test(await cookieEnglish.text()) && cookieTurkish.status === 307 && (cookieTurkish.headers.get('location') ?? '').endsWith('/tr'),
  `english ${cookieEnglish.status}, turkish ${cookieTurkish.status} ${cookieTurkish.headers.get('location') ?? ''}`,
);
const trVisit = await get('/tr');
check('visiting /tr (or /) sets no cookie at all', !trVisit.headers.get('set-cookie') && !home.headers.get('set-cookie'), `${trVisit.headers.get('set-cookie')} | ${home.headers.get('set-cookie')}`);
check('no Link: rel="alternate" header advertises a language that is not public', !CLOSED.some((l) => (home.headers.get('link') ?? '').includes(`hreflang="${l}"`)), home.headers.get('link') ?? '');
for (const [code, heading] of [['de', 'Datenschutzhinweis'], ['fr', 'Notice de confidentialité'], ['es', 'Aviso de privacidad'], ['ar', 'إشعار الخصوصية'], ['zh', '隐私声明']]) {
  if (!OPEN.includes(code)) continue;
  const legal = await get(`/${code}/privacy`);
  const body = await legal.text();
  if (BRIEFING_ON) check(`/${code}/privacy carries the draft legal text in its own language (no English fallback marker)`, legal.status === 200 && body.includes(heading) && !/class="chip mt-3 normal-case" lang="en"/.test(body), `status ${legal.status}`);
  // The short notices exist in English and Turkish only (components/sections/LegalNotice.tsx): any other language shows the English text, marked lang="en".
  else check(`/${code}/privacy shows the English notice, marked lang="en" (no translation of the short notice exists)`, legal.status === 200 && /lang="en"/.test(body) && body.includes('Privacy notice'), `status ${legal.status}`);
}
if (OPEN.includes('ja')) {
  const legal = await get('/ja/privacy');
  const body = await legal.text();
  check('the dormant Japanese draft shows the legal text in English, marked as such', legal.status === 200 && /lang="en"/.test(body) && /Who is responsible/.test(body), `status ${legal.status}`);
}

section('security.txt (RFC 9116)');
{
  const res = await get('/.well-known/security.txt');
  const text = await res.text();
  const expires = /^Expires:\s*(\S+)/m.exec(text)?.[1];
  const days = expires ? (new Date(expires).getTime() - Date.now()) / 86_400_000 : NaN;
  check('/.well-known/security.txt is plain text with Contact, Expires and Canonical', res.status === 200 && (res.headers.get('content-type') ?? '').startsWith('text/plain') && /^Contact:\s*mailto:contact@syncflow\.agency$/m.test(text) && /^Canonical:\s*https:\/\/syncflow\.agency\/\.well-known\/security\.txt$/m.test(text), `status ${res.status}`);
  check('security.txt expires in the future, within a year (RFC 9116: renew before it lapses)', days > 0 && days <= 366, `${expires} (${Math.round(days)} days)`);
}

section('Metadata routes and error pages');
// `www` joins the apex permanently once the domain is added in Vercel and the DNS record exists (next.config.mjs redirects). The Host header is
// sent by hand, so this holds on any server, whatever its own name.
{
  // fetch() ignores a Host header; node:http does not.
  const www = await new Promise((resolve, reject) => {
    const target = new URL('/tr/showcase?m=tr&x=1', BASE);
    const send = target.protocol === 'https:' ? httpsRequest : httpRequest;
    send(target, { headers: { host: 'www.syncflow.agency' } }, (response) => {
      response.resume();
      resolve({ status: response.statusCode, location: response.headers.location });
    }).on('error', reject).end();
  });
  check('www.syncflow.agency answers 308 to the apex with path and query kept', www.status === 308 && www.location === 'https://syncflow.agency/tr/showcase?m=tr&x=1', `${www.status} ${www.location}`);
}
const sitemap = await (await get('/sitemap.xml')).text();
// The breakdowns of this build: since docs/adr/0038 section 12 the logistics one exists only while the enterprise switch is on (lib/breakdown.ts).
const SLUGS = ENTERPRISE_ON ? ['estate', 'clinic', 'law', 'logistics'] : ['estate', 'clinic', 'law'];
const breakdownPath = (locale, slug) => (locale === 'en' ? `/showcase/${slug}` : `/${locale}/showcase/${slug}`);
// The architectural R&D specimens (docs/adr/0032): two pages per language, each in the sitemap with its own alternates.
const SPEC_SLUGS = ['studio-site', 'fail-safe-queue'];
const specimenPath = (locale, slug) => (locale === 'en' ? `/specimens/${slug}` : `/${locale}/specimens/${slug}`);
// Plus one: the English-only /outbound page (docs/adr/0036), a single entry with no alternates.
// Plus the pilot page (docs/adr/0037): one entry per public pilot language (English and Turkish only), each carrying the hreflang pair.
const PILOT_OPEN = OPEN.filter((l) => l === 'en' || l === 'tr');
const pilotPath = (locale) => (locale === 'en' ? '/pilot' : `/${locale}/pilot`);
// Since docs/adr/0038 the enterprise layer is a release switch: ON the sitemap lists both specimens, /outbound and /pilot as before; OFF it lists only the studio-site specimen (the Lighthouse evidence).
const SPEC_LISTED = ENTERPRISE_ON ? SPEC_SLUGS : ['studio-site'];
const EXTRA_LISTED = ENTERPRISE_ON ? 1 + PILOT_OPEN.length : 0;
check(`sitemap lists ${OPEN.length} locale URLs, ${OPEN.length * SLUGS.length} breakdown URLs, ${OPEN.length * SPEC_LISTED.length} R&D specimen URLs with alternates (and no closed language)${ENTERPRISE_ON ? `, the one /outbound URL and ${PILOT_OPEN.length} /pilot URL(s)` : ', and neither /outbound nor /pilot'}`, (sitemap.match(/<loc>/g) ?? []).length === OPEN.length * (1 + SLUGS.length + SPEC_LISTED.length) + EXTRA_LISTED && /hreflang="x-default"/.test(sitemap) && !CLOSED.some((l) => new RegExp(`hreflang="${l}"`).test(sitemap)), `${(sitemap.match(/<loc>/g) ?? []).length} entries`);
if (ENTERPRISE_ON) {
  check('every public pilot language has its /pilot URL in the sitemap', PILOT_OPEN.every((l) => sitemap.includes(`${pilotPath(l)}</loc>`)));
  check('/outbound is in the sitemap exactly once, with no other language of it', (sitemap.match(/\/outbound<\/loc>/g) ?? []).length === 1 && !/\/[a-z]{2}\/outbound/.test(sitemap));
} else {
  check('the sitemap lists neither /pilot, /outbound nor the fail-safe-queue specimen', !/\/pilot<\/loc>|\/outbound<\/loc>|fail-safe-queue<\/loc>/.test(sitemap));
  check('the studio-site specimen stays in the sitemap in every public language (the Lighthouse evidence is not redirected)', OPEN.every((l) => sitemap.includes(`${specimenPath(l, 'studio-site')}</loc>`)));
}
// The old outbound identity is not deleted: while the switch is off its pages answer a 301 (not the 308 of `permanent: true`) to the home page of their own language, query string dropped by the destination.
if (!ENTERPRISE_ON) {
  const moved = [['/pilot', '/'], ['/outbound', '/'], ['/specimens/fail-safe-queue', '/'], ['/showcase/logistics', '/#showcase'], ...(OPEN.includes('tr') ? [['/tr/pilot', '/tr'], ['/tr/outbound', '/tr'], ['/tr/specimens/fail-safe-queue', '/tr'], ['/tr/showcase/logistics', '/tr#showcase']] : [])];
  const answers = await Promise.all(moved.map(async ([from, to]) => {
    const res = await get(from);
    const location = (res.headers.get('location') ?? '').replace(ORIGIN, '');
    return { from, to, status: res.status, location, ok: res.status === 301 && location === to };
  }));
  check('docs/adr/0038: /pilot, /outbound, /specimens/fail-safe-queue and (section 12) /showcase/logistics, with the Turkish ones, answer 301 to the home page, or its showcase, of their language', answers.every((a) => a.ok), answers.filter((a) => !a.ok).map((a) => `${a.from} -> ${a.status} ${a.location} (wanted ${a.to})`).join(' | '));
  const kept = await get('/specimens/studio-site');
  check('docs/adr/0038: /specimens/studio-site is NOT redirected: it answers 200 (the Lighthouse evidence of the performance claim)', kept.status === 200);
  const noMoreHtml = await Promise.all(['/pilot', '/outbound'].map(async (p) => (await (await get(p)).text()).includes('data-bare-page')));
  check('the redirected pages serve no page of their own (no bare outbound / pilot page behind the 301)', noMoreHtml.every((x) => !x));
  for (const l of CLOSED) check(`/${l}/pilot is still not public (404, never redirected)`, (await get(`/${l}/pilot`)).status === 404);
  check('the home page has no "Outbound pilot" band, no data-pilot-note and no link to /pilot or /outbound (hero, footer, anywhere)', !/data-pilot-note/.test(html) && !/href="\/(pilot|outbound)\b/.test(html) && !/Outbound pilot/i.test(pageText));
  check('docs/adr/0038 section 12: the logistics breakdown is not served while the switch is off: /api/breakdown?slug=logistics is 404 and the sitemap has no /showcase/logistics', (await get('/api/breakdown?slug=logistics&locale=en')).status === 404 && !/\/showcase\/logistics<\/loc>/.test(sitemap));
}
// The pilot page (docs/adr/0037): the offer of the cold e-mail, in the e-mail's own terms, with no invented proof; linked from the home page and the footer.
if (ENTERPRISE_ON) {
  const pilot = await get('/pilot');
  const pilotHtml = await pilot.text();
  check('/pilot answers 200 and states the offer of the e-mail: 30 days, nothing upfront, 3 qualified conversations, the setup fee and the monthly fee', pilot.status === 200 && /30-day outbound pilot/.test(pilotHtml) && /nothing to pay upfront/i.test(pilotHtml) && /3 qualified conversations/.test(pilotHtml) && /\$2,500/.test(pilotHtml) && /\$500/.test(pilotHtml));
  check('/pilot carries no invented proof: no testimonial, "trusted by", guarantee or risk-free wording, and it says there are no client results yet', !/testimonial|trusted by|guarantee|risk[- ]free/i.test(pilotHtml) && /no client results to show yet/.test(pilotHtml));
  check('/pilot hides the studio header, footer and cinema layer and has its own mail link and the address as text', /data-bare-page/.test(pilotHtml) && /href="mailto:[^"]+subject=pilot/.test(pilotHtml));
  if (OPEN.includes('tr')) {
    const tr = await get('/tr/pilot');
    const trHtml = await tr.text();
    check('/tr/pilot answers 200 in Turkish and links to the English page', tr.status === 200 && /outbound pilotu/.test(trHtml) && /href="\/pilot"/.test(trHtml));
  }
  for (const l of CLOSED) check(`/${l}/pilot is not public (404)`, (await get(`/${l}/pilot`)).status === 404);
  check('the home page links to /pilot from the hero and from the footer', (html.match(/href="\/pilot"/g) ?? []).length >= 2);
  check('docs/adr/0038 section 12: while the switch is on the logistics breakdown is public: /showcase/logistics answers 200, /api/breakdown?slug=logistics answers JSON and the sitemap lists it', (await get('/showcase/logistics')).status === 200 && (await get('/api/breakdown?slug=logistics&locale=en')).status === 200 && /\/showcase\/logistics<\/loc>/.test(sitemap));
}
// Two small honesty checks on the home page (docs/adr/0037): no placeholder timecode in the markup, and no link without any text or name (a reader view prints those as "[](...)").
check('the film timecode is not in the HTML: it is a live scroll readout that the script fills', !/00:00:00:00/.test(html));
check('no link on the home page is empty (every anchor has text, an image or an accessible name)', !/<a\b[^>]*>\s*<\/a>/.test(html), (html.match(/<a\b[^>]*>\s*<\/a>/g) ?? []).slice(0, 2).join(' '));
check('every public language and every specimen has its breakdown URL in the sitemap', OPEN.every((l) => SLUGS.every((slug) => sitemap.includes(`${breakdownPath(l, slug)}</loc>`))));
check(ENTERPRISE_ON ? 'every public language has both R&D specimen URLs in the sitemap' : 'every public language has the studio-site specimen URL in the sitemap (and not the fail-safe-queue one, which is redirected)', OPEN.every((l) => SPEC_LISTED.every((slug) => sitemap.includes(`${specimenPath(l, slug)}</loc>`))) && (ENTERPRISE_ON || !sitemap.includes('fail-safe-queue')));
const robots = await (await get('/robots.txt')).text();
check('robots.txt disallows /api/ and links the sitemap', /Disallow: \/api\//.test(robots) && /Sitemap:/.test(robots));
check('manifest + icon served', (await get('/manifest.webmanifest')).status === 200 && (await get('/icon.svg')).status === 200);
const ogUrls = [...html.matchAll(/<meta[^>]+(?:property="og:image"|name="twitter:image")[^>]*content="([^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, '&'));
// v=5 since 22.11.2026: the card draws the headline (Hero.title1/title2), which changed; the edge caches a card for a year, so the version moves with it (docs/adr/0026).
check('og:image and twitter:image use the explicit, redirect-free /og?locale= URL (card version 5)', ogUrls.length >= 2 && ogUrls.every((u) => /\/og\?locale=en&v=5$/.test(u)), ogUrls.join(' '));
check('og:image:alt is localized (the 22.11.2026 headline)', /property="og:image:alt"[^>]*content="syncflow\.agency: Luxury websites, engineered for speed\./.test(html));
{
  // The share preview (LinkedIn, X, Slack, WhatsApp) in every language: its own description line, the title, the card type, and the card's size.
  const fs = await import('node:fs');
  const unescape = (text) => text.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
  const meta = (markup, attr, key) => {
    const found = markup.match(new RegExp(`<meta[^>]+${attr}="${key}"[^>]*content="([^"]*)"`));
    return found ? unescape(found[1]) : null;
  };
  const problems = [];
  for (const locale of OPEN) {
    const m = JSON.parse(fs.readFileSync(new URL(`../messages/${locale}.json`, import.meta.url), 'utf8')).Meta;
    const page = await (await get(locale === 'en' ? '/' : `/${locale}`)).text();
    const expected = [
      ['og:description', meta(page, 'property', 'og:description'), m.ogDescription],
      ['twitter:description', meta(page, 'name', 'twitter:description'), m.ogDescription],
      ['og:title', meta(page, 'property', 'og:title'), m.ogTitle],
      ['twitter:title', meta(page, 'name', 'twitter:title'), m.ogTitle],
      ['description', meta(page, 'name', 'description'), m.description],
      ['twitter:card', meta(page, 'name', 'twitter:card'), 'summary_large_image'],
      ['og:type', meta(page, 'property', 'og:type'), 'website'],
      ['og:image:width', meta(page, 'property', 'og:image:width'), '1200'],
      ['og:image:height', meta(page, 'property', 'og:image:height'), '630'],
    ];
    for (const [name, got, want] of expected) if (got !== want) problems.push(`${locale} ${name}: ${JSON.stringify(got)?.slice(0, 60)} != ${JSON.stringify(want).slice(0, 60)}`);
  }
  check(`the share preview tags (og:/twitter: description, title, card, image size) are right in all ${OPEN.length} languages, with the preview's own description line`, problems.length === 0, problems.slice(0, 3).join(' | '));
}
const cards = new Map();
for (const loc of OPEN) {
  const r = await get(`/og?locale=${loc}&v=5`);
  const bytes = Buffer.from(await r.arrayBuffer());
  cards.set(loc, bytes);
  check(`/og?locale=${loc}: 200 image/png, 1200x630, > 10 KB`, r.status === 200 && r.headers.get('content-type') === 'image/png' && bytes.length > 10_000 && bytes.readUInt32BE(16) === 1200 && bytes.readUInt32BE(20) === 630, `${r.status} ${r.headers.get('content-type')} ${bytes.length}`);
}
// docs/adr/0026: the Arabic and Chinese cards carry their own language (they used to be the English card): every card differs from every other.
const distinct = new Set([...cards.values()].map((bytes) => bytes.toString('base64'))).size;
check(`each of the ${OPEN.length} share cards is its own picture (Arabic and Chinese are no longer the English card)`, distinct === OPEN.length, `${distinct} distinct of ${OPEN.length}`);
const ogHeaders = (await get('/og?locale=tr')).headers;
check('/og is cacheable at the edge (s-maxage) and rate-limit headers present', /s-maxage=\d+/.test(ogHeaders.get('cache-control') ?? '') && ogHeaders.get('ratelimit-limit') === '30', `${ogHeaders.get('cache-control')} | ${ogHeaders.get('ratelimit-limit')}`);
check('/og with an unknown locale falls back to English instead of failing', (await get('/og?locale=xx')).status === 200);
const nf = await get('/definitely-not-here');
const nfBody = await nf.text();
check('unknown URL: 404 with the localized page and the same security headers', nf.status === 404 && nfBody.includes('doesn’t exist') && Boolean(nf.headers.get(cspHeader)) && nf.headers.get('x-content-type-options') === 'nosniff', `status ${nf.status}`);
for (const p of ['/privacy', '/imprint']) {
  const res = await get(p);
  const body = await res.text();
  check(`${p} renders and is noindex`, res.status === 200 && /name="robots"[^>]*content="noindex/.test(body), `status ${res.status}`);
}
check('the old contact endpoint is gone (404)', (await get('/api/contact')).status === 404);
if (BRIEFING_ON) {
  // The form is offered: the long KVKK / GDPR draft that describes it (components/sections/LegalPage.tsx), still with its placeholders and its draft notice.
  for (const [path, edited, sections] of [['/privacy', /Last edited:/, 9], ['/tr/privacy', /Son düzenleme:/, 9], ['/imprint', /Last edited:/, 5], ['/tr/imprint', /Son düzenleme:/, 5]]) {
    const res = await get(path);
    const body = await res.text();
    const ids = [...body.matchAll(/<section[^>]*id="privacy-(p\d)"/g)].map((m) => m[1]);
    const count = path.endsWith('privacy') ? ids.length : (body.match(/<h2\b/g) ?? []).length;
    check(`${path}: ${sections} sections${path.endsWith('privacy') ? ' with ids' : ''}, a "last edited" line and the draft notice`, res.status === 200 && count === sections && edited.test(body) && /Draft:|Taslak:/.test(body), `status ${res.status}, ${count} sections`);
  }
  const privacyHtml = await (await get('/privacy')).text();
  check('privacy sections follow the notice order: responsible, briefing, collection, priority class, ...', JSON.stringify([...privacyHtml.matchAll(/<section[^>]*id="privacy-(p\d)"/g)].map((m) => m[1])) === JSON.stringify(['p1', 'p2', 'p8', 'p9', 'p3', 'p4', 'p5', 'p6', 'p7']));
  // The contact step is drawn in the browser, so the link is not a tag in the server HTML; its address travels in the component data.
  check('the briefing consent link is handed the section it consents to (/privacy#privacy-p2)', /\/privacy#privacy-p2/.test(html));
} else {
  // No form: the short, finished notices (components/sections/LegalNotice.tsx, docs/adr/0035). No placeholder, no draft banner, no mention of a lawyer.
  const DRAFT_TRACE = /\[|\bDraft\b|\bTaslak\b|lawyer|avukat|TODO|lorem/i;
  for (const [path, lead, must] of [
    ['/privacy', 'What this website does with data', ['Vercel', 'sets no cookies and runs no analytics', 'Last updated:']],
    ['/tr/privacy', 'Bu web sitesinin veriyle ne yaptığı', ['Vercel', 'çerez bırakmaz ve analitik çalıştırmaz', 'Son güncelleme:']],
    ['/imprint', 'SyncFlow is an independent digital engineering studio in its founding stage.', ['Registration details will be published once complete.', 'Last updated:']],
    ['/tr/imprint', 'SyncFlow, kuruluş aşamasında bağımsız bir dijital mühendislik stüdyosudur.', ['Kayıt bilgileri tamamlandığında yayımlanacaktır.', 'Son güncelleme:']],
  ]) {
    if (!OPEN.includes(path.startsWith('/tr') ? 'tr' : 'en')) continue;
    const res = await get(path);
    const body = await res.text();
    const shown = visibleText(body);
    const headings = (body.match(/<h2\b/g) ?? []).length;
    const wanted = (path.endsWith('privacy') ? 4 : 0) + (CONTACT ? 1 : 0);
    const trace = shown.match(DRAFT_TRACE)?.[0];
    check(
      `${path}: the short notice (${wanted} sections), finished: no placeholder, draft banner or lawyer note, and no brace left unfilled`,
      res.status === 200 && body.includes(lead) && must.every((piece) => body.includes(piece)) && headings === wanted && !trace && !/\{email\}/.test(body) && (!CONTACT || mailLinks(body).some((link) => link.to === CONTACT)),
      `status ${res.status}, ${headings} sections, trace ${JSON.stringify(trace)}`,
    );
  }
}

/* ── 3. Briefing API hardening ───────────────────────────────────────────────────────────────── */
section('Briefing API: validation, abuse defences');
if (!BRIEFING_ON) {
  // The form is switched off (lib/flags.ts, docs/adr/0035): the route does not exist for any method, and no check of it can be reached.
  const methods = await Promise.all(['GET', 'HEAD', 'OPTIONS', 'PUT', 'PATCH', 'DELETE'].map(async (method) => [method, (await get('/api/briefing', { method })).status]));
  check('the briefing API does not exist while the form is switched off: GET, HEAD, OPTIONS, PUT, PATCH and DELETE answer 404', methods.every(([, status]) => status === 404), methods.map(([m, s]) => `${m} ${s}`).join(', '));
  check('POST /api/briefing answers 404 even from the same origin with a valid body (nothing is validated, verified or delivered)', (await post(valid())).status === 404);
  check('a malformed body, a foreign origin and a wrong content type are 404 too, not 400, 403 or 415', (await post('{"name":', { raw: true })).status === 404 && (await post(valid(), { headers: { origin: 'https://evil.example' } })).status === 404 && (await post('x=1', { raw: true, headers: { 'content-type': 'text/plain' } })).status === 404);
  check('the 404 is never cached and carries no body', (await get('/api/briefing')).headers.get('cache-control') === 'no-store');
} else {
  check('GET /api/briefing is rejected (405)', (await get('/api/briefing')).status === 405);
  check('POST without Origin is rejected (403)', (await fetch(`${BASE}/api/briefing`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status === 403);
  check('POST from a foreign Origin is rejected (403)', (await post(valid(), { headers: { origin: 'https://evil.example' } })).status === 403);
  check('Sec-Fetch-Site: cross-site is rejected (403)', (await post(valid(), { headers: { 'sec-fetch-site': 'cross-site' } })).status === 403);
  check('non-JSON content type is rejected (415)', (await post('x=1', { raw: true, headers: { 'content-type': 'text/plain' } })).status === 415);
  check('malformed JSON is rejected (400)', (await post('{"name":', { raw: true })).status === 400);
  check('oversized body is rejected (413)', (await post(valid({ message: 'a'.repeat(9000) }))).status === 413);
  const bad = await post(valid({ name: 'x', company: '', email: 'nope', role: undefined, consent: false }));
  const badJson = await bad.json();
  check('invalid fields: 422 with machine-readable codes', bad.status === 422 && badJson.code === 'validation' && badJson.fields?.email === 'email' && badJson.fields?.consent === 'consent' && badJson.fields?.company === 'required' && badJson.fields?.role === 'required', JSON.stringify(badJson));
  check('an unknown answer option is rejected (422)', (await post(valid({ budget: 'free' }))).status === 422);
  check('unknown fields are rejected (strict schema)', (await post({ ...valid(), isAdmin: true })).status === 422);
  check('unsupported locale is rejected', (await post(valid({ locale: 'xx' }))).status === 422);
  check('a message over 300 characters is rejected (422)', (await post(valid({ message: 'a'.repeat(301) }))).status === 422);
  const bot = await post(valid({ website: 'http://spam.example' }));
  check('honeypot answers 200 (bots learn nothing)', bot.status === 200 && (await bot.json()).ok === true);
  const fast = await post(valid({ elapsedMs: 120 }));
  check('instant submit answers 200 (silently discarded)', fast.status === 200);
  const apiHeaders = bad.headers;
  check('API responses are no-store with a locked-down CSP', apiHeaders.get('cache-control') === 'no-store' && (apiHeaders.get('content-security-policy') ?? '').includes("default-src 'none'"));

  section(`Turnstile (mode: ${TURNSTILE_MODE})`);
  if (TURNSTILE_MODE === 'pass') {
    const noToken = await post(valid({ turnstileToken: undefined }));
    const noTokenJson = await noToken.json();
    check('a briefing without a Turnstile token is refused (403 verification)', noToken.status === 403 && noTokenJson.code === 'verification', JSON.stringify(noTokenJson));
  } else if (TURNSTILE_MODE === 'unset') {
    const res = await post(valid());
    check('production without TURNSTILE_SECRET_KEY refuses the form (503)', res.status === 503, `status ${res.status}`);
  } else {
    check('development without TURNSTILE_SECRET_KEY skips the check (no token needed)', (await post(valid({ elapsedMs: 120 }))).status === 200);
  }
}
if (BRIEFING_ON && mock && TURNSTILE_MODE !== 'unset') {
  section('Delivery, sanitisation, classification, signature (mock webhook)');
  received.length = 0;

  // 1) Markup is refused explicitly (422), never delivered, never silently altered.
  const attacks = [
    ['<img> with onerror in the name', valid({ name: '<img src=x onerror=alert(1)>Jane' }), 'name'],
    ['<script> in the one-sentence description', valid({ message: '<script>alert(document.cookie)</script>Hello' }), 'message'],
    ['unterminated <svg onload> (would swallow the rest of the text)', valid({ message: 'Hello there. <svg onload=alert(1)>\nSecond line' }), 'message'],
    ['HTML comment / doctype', valid({ message: 'Hello there <!-- hidden --> we need a site.' }), 'message'],
    ['markup in the company', valid({ company: 'ACME<iframe src=//evil.example>' }), 'company'],
  ];
  for (const [label, body, field] of attacks) {
    const res = await post(body);
    const json = await res.json().catch(() => ({}));
    check(`markup refused: ${label}`, res.status === 422 && json.fields?.[field] === 'invalid', `${res.status} ${JSON.stringify(json)}`);
  }
  check('none of the refused submissions reached the webhook', received.length === 0, `received ${received.length}`);

  // 2) Real-world text with harmless angle brackets and invisible characters is cleaned, not refused.
  const benign = valid({
    name: 'Jane',
    company: `ACME${String.fromCharCode(0x202e)}gnp.exe${String.fromCharCode(0x200b)}, CMO`,
    message: 'Reach me at <jane@example.com> or see <https://example.com/brief> & "quotes"',
  });
  const ok = await post(benign);
  check('valid submission answers 200', ok.status === 200, `status ${ok.status}`);
  const hit = received[0];
  const payload = hit ? JSON.parse(hit.body) : {};
  check('webhook received exactly one briefing', received.length === 1, `received ${received.length}`);
  const text = `${payload.name}${payload.company}${payload.message}`;
  check('no angle brackets survive sanitisation', hit && !/[<>]/.test(text), text);
  check('invisible / bidi-override characters stripped', hit && ![0x202e, 0x200b].some((c) => text.includes(String.fromCharCode(c))));
  check('plain-text content kept: name, email in brackets, URL', payload.name === 'Jane' && /jane@example\.com/.test(payload.message ?? '') && /https:\/\/example\.com\/brief/.test(payload.message ?? ''), JSON.stringify(payload));
  const keys = ['budget', 'company', 'email', 'id', 'locale', 'message', 'name', 'projectType', 'receivedAt', 'role', 'subject', 'tier', 'timeline', 'type'];
  check('payload is exactly the known fields', hit && JSON.stringify(Object.keys(payload).sort()) === JSON.stringify(keys), Object.keys(payload).join(','));
  check('payload carries a random delivery id (UUID v4), repeated as the Idempotency-Key header', /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(payload.id ?? '') && hit.headers['idempotency-key'] === payload.id, `${payload.id} / ${hit?.headers['idempotency-key']}`);
  check('payload type is syncflow.briefing and the subject is "[Briefing][tier] company, name"', payload.type === 'syncflow.briefing' && payload.subject === `[Briefing][${payload.tier}] ${payload.company}, ${payload.name}`, payload.subject);
  if (process.env.WEBHOOK_SECRET && hit) {
    const expected = `sha256=${createHmac('sha256', process.env.WEBHOOK_SECRET).update(hit.body).digest('hex')}`;
    check('HMAC-SHA256 signature header verifies', hit.headers['x-syncflow-signature'] === expected, hit.headers['x-syncflow-signature']);
  }

  // 3) The priority class is computed on the server, from the answers, never from anything the browser claims.
  const tiers = [
    ['top band with a decision maker -> high', { budget: 't3', role: 'decider' }, 'high'],
    ['top band with the decision team -> high', { budget: 't3', role: 'team' }, 'high'],
    ['top band but only exploring -> medium', { budget: 't3', role: 'exploring' }, 'medium'],
    ['second band with a decision maker -> high', { budget: 't2', role: 'decider' }, 'high'],
    ['second band but only exploring -> medium', { budget: 't2', role: 'exploring' }, 'medium'],
    ['entry band (at the minimum) -> medium', { budget: 't1', role: 'decider' }, 'medium'],
  ];
  for (const [label, over, want] of tiers) {
    received.length = 0;
    const res = await post(valid(over));
    const got = received[0] ? JSON.parse(received[0].body).tier : undefined;
    check(`tier: ${label}`, res.status === 200 && got === want, `status ${res.status}, tier ${got}`);
  }
  check('a tier sent by the browser is rejected (strict schema)', (await post({ ...valid(), tier: 'high' })).status === 422);

  // The qualification (docs/adr/0016): nothing under the minimum is accepted. The old bands, "let us talk first" and any made-up code are refused and never delivered.
  received.length = 0;
  for (const budget of ['b5', 'b10', 'b20', 'talk', 'under', 'free', '']) {
    const res = await post(valid({ budget }));
    check(`budget "${budget}" is refused (422), it is not a band above the minimum`, res.status === 422, `status ${res.status}`);
  }
  check('none of the refused budgets reached the webhook', received.length === 0, `received ${received.length}`);

  received.length = 0;
  await post(valid({ website: 'filled' }));
  check('honeypot submission is NOT delivered', received.length === 0);

  // 4) Delivery retry (lib/server/deliver.ts): one more try after a transient failure, with the SAME delivery id, inside 10 s.
  received.length = 0;
  const once = await post(valid({ company: 'FAILONCE Ltd, Partner' }));
  const ids = received.map((r) => r.headers['idempotency-key']);
  check('a transient 503 from the receiver is retried once and the briefing is delivered (200)', once.status === 200 && received.length === 2, `status ${once.status}, receiver saw ${received.length} request(s)`);
  check('both attempts carry the same delivery id, so the receiver can drop the duplicate', ids.length === 2 && ids[0] === ids[1] && /^[0-9a-f-]{36}$/.test(ids[0] ?? ''), ids.join(' | '));
  received.length = 0;
  const t0 = Date.now();
  const never = await post(valid({ company: 'ALWAYSFAIL Ltd, Partner' }));
  const took = Date.now() - t0;
  check('a receiver that keeps failing: two attempts, the form hears 502, inside the 10 s budget', never.status === 502 && received.length === 2 && took < 10_000, `status ${never.status}, ${received.length} attempts, ${took} ms`);

  // 5) The market the address carries (lib/market.ts, "?m=") is an optional tag: whitelisted, delivered when present, absent otherwise.
  received.length = 0;
  const tagged = await post(valid({ market: 'tr' }));
  const taggedPayload = received[0] ? JSON.parse(received[0].body) : {};
  check('a briefing with a market tag is delivered with market "tr"', tagged.status === 200 && taggedPayload.market === 'tr', `status ${tagged.status}, market ${taggedPayload.market}`);
  for (const market of ['us', 'me', 'dach', 'fr', 'wealth', 'asia']) {
    received.length = 0;
    const res = await post(valid({ market }));
    check(`market "${market}" is accepted and delivered as a tag`, res.status === 200 && received[0] && JSON.parse(received[0].body).market === market, `status ${res.status}`);
  }
  received.length = 0;
  check('the retired markets "int" and "eu" are not API values (the browser maps them to "us" and "dach")', (await post(valid({ market: 'int' }))).status === 422 && (await post(valid({ market: 'eu' }))).status === 422 && received.length === 0);
  received.length = 0;
  check('every public language is accepted by the API as the page language', (await Promise.all(OPEN.map((locale) => post(valid({ locale }))))).every((res) => res.status === 200));
  received.length = 0;
  const moon = await post(valid({ market: 'moon' }));
  check('an unknown market is rejected (strict enum) and never delivered', moon.status === 422 && received.length === 0, `status ${moon.status}, received ${received.length}`);
}

section('Scene videos (docs/adr/0003, 0006)');
const mediaTypes = { mp4: 'video/mp4', webm: 'video/webm', webp: 'image/webp' };
let mediaOk = true;
let mediaDetail = '';
// File names, not scene names: since docs/adr/0038 section 23 the five referenced films are the owner-delivered -5 versions (three
// concept-site recordings, a three.js monolith, both produced on the page's #1c1915 ground) plus the section-22 logistics regrade, and
// the repo also ships three PORTRAIT 1080x1350 recordings (-m-5) that are staged for the phone showcase — served, but referenced by
// nothing yet. New names on every replacement because /media is cached for a week.
const CLIP_FILES = ['monolith-5', 'estate-5', 'clinic-5', 'law-5', 'logistics-2', 'estate-m-5', 'clinic-m-5', 'law-m-5'];
for (const name of CLIP_FILES) {
  for (const [ext, type] of Object.entries(mediaTypes)) {
    const res = await get(`/media/clips/${name}.${ext}`, { headers: { range: 'bytes=0-0' } });
    const good = [200, 206].includes(res.status) && (res.headers.get('content-type') ?? '').startsWith(type);
    if (!good) {
      mediaOk = false;
      mediaDetail += `${name}.${ext}: ${res.status} ${res.headers.get('content-type')}; `;
    }
    await res.arrayBuffer();
  }
}
check('all 24 clip files are served with the right content type (5 scenes + 3 portrait versions, x mp4/webm/webp)', mediaOk, mediaDetail);
// Every film that was replaced must be gone under its old name, or a browser with a week-old cache would keep the old one. Seventeen superseded
// names by now: the five scene names and the -2, -3 and -4 generations of the sector films and the monolith (docs/adr/0038 sections 12, 14, 15, 19, 21, 22, 23).
const oldNames = await Promise.all(['estate', 'clinic', 'law', 'monolith', 'logistics', 'monolith-2', 'estate-2', 'clinic-2', 'law-2', 'monolith-3', 'estate-3', 'clinic-3', 'law-3', 'monolith-4', 'estate-4', 'clinic-4', 'law-4'].flatMap((name) => ['mp4', 'webm', 'webp'].map(async (ext) => `${name}.${ext}:${(await get(`/media/clips/${name}.${ext}`)).status}`)));
check('docs/adr/0038 sections 12, 14, 15, 19, 21, 22 and 23: every replaced clip is gone under its old name (404), all seventeen superseded names', oldNames.every((r) => r.endsWith(':404')), oldNames.filter((r) => !r.endsWith(':404')).join(' '));
const ranged = await get('/media/clips/estate-5.mp4', { headers: { range: 'bytes=0-99' } });
check('the mp4 answers byte-range requests (preload="none" needs it)', ranged.status === 206 && /^bytes 0-99\//.test(ranged.headers.get('content-range') ?? '') && ranged.headers.get('accept-ranges') === 'bytes', `${ranged.status} ${ranged.headers.get('content-range')} ${ranged.headers.get('accept-ranges')}`);
await ranged.arrayBuffer();
const cached = (await get('/media/clips/estate-5.webp')).headers.get('cache-control') ?? '';
check('scene files are cacheable for a week with background revalidation', /max-age=604800/.test(cached) && /stale-while-revalidate/.test(cached), cached);
check('the old architecture film is gone (404)', (await get('/media/showcase/architecture-en-wide.mp4')).status === 404);

/* ── Architectural breakdowns, Studio, simulators, flags (docs/adr/0020) ───────────────────────────────────────────────────── */
section('Case studies, Studio, simulators and flags (docs/adr/0020)');
const metricsSource = (await import('node:fs')).readFileSync(new URL('../lib/metrics.ts', import.meta.url), 'utf8');
const metric = (name) => Number(new RegExp(`${name}: \\{ value: ([0-9.]+)`).exec(metricsSource)?.[1]);
const perfDesktop = metric('lighthousePerformance');
const perfMobile = metric('lighthousePerformanceMobile');
const lcpSeconds = (metric('lcpDesktop') / 1000).toFixed(1);
const stripTags = (markup) => markup.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ');
const FORBIDDEN_IN_BREAKDOWN = /zero[- ]latency|sıfır gecikme|photo-?real|fotogerçek|SOC ?2|ISO ?27001|certified partner|sertifikalı ortak|\b99\.\d+ ?%|\b(?:uptime|SLA)\s*(?:of|:)\s*\d/i;
let breakdownFailures = [];
// The estate breakdown pages, like the card, name no place (docs/adr/0038 section 12); hits are collected here and judged after the loop.
const placeHits = [];
for (const locale of OPEN) {
  for (const slug of SLUGS) {
    const res = await get(breakdownPath(locale, slug));
    const body = await res.text();
    const text = normalise(stripTags(body));
    const ids = ['challenge', 'solution', 'integration', 'impact'].map((id) => body.includes(`id="bd-${id}"`));
    const canonical = new RegExp(`<link rel="canonical" href="[^"]*${breakdownPath(locale, slug).replace(/\//g, '\\/')}"`).test(body);
    const hreflangs = (body.match(/<link rel="alternate" hrefLang="/g) ?? body.match(/<link rel="alternate" hreflang="/g) ?? []).length;
    // Structured data: a WebPage that names its own address and a two-step BreadcrumbList (lib/jsonld.ts buildBreakdownJsonLd).
    let graph = [];
    try {
      graph = JSON.parse(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/.exec(body)?.[1] ?? '{}')['@graph'] ?? [];
    } catch {
      graph = [];
    }
    const page = graph.find((node) => node['@type'] === 'WebPage');
    const crumbs = graph.find((node) => node['@type'] === 'BreadcrumbList');
    const ld = Boolean(page) && page.url.endsWith(breakdownPath(locale, slug)) && crumbs?.itemListElement?.length === 2 && crumbs.itemListElement[1].item === page.url;
    const ok = res.status === 200 && /<h1\b/.test(body) && ids.every(Boolean) && canonical && ld && hreflangs >= OPEN.length + 1 && /noindex/.test(body) === false && !FORBIDDEN_IN_BREAKDOWN.test(text) && text.includes(`${perfDesktop} · ${perfMobile}`) && new RegExp(`${lcpSeconds.replace('.', '[.,]')}\\s?s\\b`).test(text) && /0[.,]00/.test(text);
    if (!ok) breakdownFailures.push(`${locale}/${slug}: status ${res.status}, parts ${ids.join('')}, canonical ${canonical}, structured data ${ld}, hreflang ${hreflangs}`);
    if (slug === 'estate' && PLACE_WORDS.test(text)) placeHits.push(`${locale}/estate: ${text.match(PLACE_WORDS)[0]}`);
  }
}
check(`all ${OPEN.length * SLUGS.length} breakdown pages (${SLUGS.length} specimens x ${OPEN.length} languages): 200, one h1, the four parts, canonical, structured data, hreflang, indexable, the published numbers and none of the forbidden claims`, breakdownFailures.length === 0, breakdownFailures.slice(0, 3).join(' | '));
/* ── The architectural R&D specimens (docs/adr/0032-rd-specimens.md): two pages in every language ─────────────────────────────────── */
{
  const fs = await import('node:fs');
  // What the reference queue does on its scenarios is read from the file the contract tests keep equal to the code (docs/architecture/examples/scenarios.json).
  const scenarios = JSON.parse(fs.readFileSync(new URL('../docs/architecture/examples/scenarios.json', import.meta.url), 'utf8'));
  const sum = (key) => scenarios.reduce((n, r) => n + r[key], 0);
  const queue = { n: scenarios.length, accepted: sum('accepted'), lost: sum('lost'), dead: sum('deadLettered'), dropped: sum('duplicatesDroppedAtReceiver') + sum('duplicatesDroppedAtQueue'), twice: scenarios.reduce((n, r) => n + (r.appliedAtReceiver - r.appliedDistinct), 0) };
  // No frame-budget figure the site has not measured: the measured cadence is 16.7 ms (60 Hz); "14 ms" would be a number nobody measured.
  const UNMEASURED = /\b14\s?ms\b|14\s?毫秒|14\s?مللي|14\s?milisegundos/i;
  const decode = (text) => text.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
  // A legal status, a certification or an availability percentage is a statement about law and contracts, not about code (mirrors the home-page check below).
  const UNBACKED_ON_PAGES = /SOC ?2|ISO ?27001|GDPR[- ](?:compliant|certified)|compliant with (?:the )?GDPR|DSGVO[- ]konform|conforme (?:au |al |con el )?(?:RGPD|GDPR)|符合\s?GDPR|GDPR\s?合规|\b99[.,]9\d?\s?%|\bSLA\s*(?:of|:)\s*\d|\buptime\s*(?:of|:)\s*\d/i;
  const problems = [];
  for (const locale of OPEN) {
    const m = JSON.parse(fs.readFileSync(new URL(`../messages/${locale}.json`, import.meta.url), 'utf8')).Specimen;
    // Off (docs/adr/0038) the fail-safe-queue specimen is a 301 (checked above); the studio-site one stays a full page.
    for (const [slug, key] of [['studio-site', 'studioSite'], ['fail-safe-queue', 'failSafeQueue']].filter(([s]) => SPEC_LISTED.includes(s))) {
      const path = specimenPath(locale, slug);
      const res = await get(path);
      const body = await res.text();
      const text = normalise(decode(stripTags(body)));
      const ids = ['challenge', 'solution', 'integration', 'impact'].map((id) => body.includes(`id="bd-${id}"`));
      const canonical = new RegExp(`<link rel="canonical" href="[^"]*${path.replace(/\//g, '\\/')}"`).test(body);
      const hreflangs = (body.match(/<link rel="alternate" hrefLang="/g) ?? body.match(/<link rel="alternate" hreflang="/g) ?? []).length;
      let graph = [];
      try {
        graph = JSON.parse(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/.exec(body)?.[1] ?? '{}')['@graph'] ?? [];
      } catch {
        graph = [];
      }
      const page = graph.find((node) => node['@type'] === 'WebPage');
      const ld = Boolean(page) && page.url.endsWith(path);
      const words = [m.note, m[key].title, m[key].scenario, m[key].r1Title, m.p1Title, m.p2Title, m.p3Title, m.impactTitle].map((s) => normalise(s));
      const missing = words.filter((w) => !text.includes(w));
      const numbers =
        slug === 'studio-site'
          ? text.includes(`${perfDesktop} · ${perfMobile}`) && /16[.,]7 · 16[.,]9/.test(text) && /0[.,]00/.test(text)
          : new RegExp(`${queue.accepted}`).test(text) && text.includes(String(queue.n)) && new RegExp(`${queue.dropped}`).test(text) && new RegExp(`${queue.dead}\\s`).test(text);
      // While the briefing form is off, Specimen 01 (the pipeline of that form) is labelled a reference architecture, not a form a visitor can use (docs/adr/0035);
      // a language without the key shows the English label (lib/merge-messages.ts).
      const enSpecimen = JSON.parse(fs.readFileSync(new URL('../messages/en.json', import.meta.url), 'utf8')).Specimen;
      const labelled = BRIEFING_ON || slug !== 'studio-site' || text.includes(normalise(m.studioSite.tagReference ?? enSpecimen.studioSite.tagReference));
      const ok = res.status === 200 && /<h1\b/.test(body) && ids.every(Boolean) && canonical && ld && hreflangs >= OPEN.length + 1 && !/noindex/.test(body) && missing.length === 0 && labelled && numbers && !FORBIDDEN_IN_BREAKDOWN.test(text) && !UNMEASURED.test(text) && !UNBACKED_ON_PAGES.test(text);
      if (!ok) problems.push(`${locale}/${slug}: status ${res.status}, parts ${ids.join('')}, canonical ${canonical}, ld ${ld}, hreflang ${hreflangs}, missing ${missing.map((w) => w.slice(0, 20)).join('|')}, reference label ${labelled}, numbers ${numbers}`);
    }
  }
  check(`all ${OPEN.length * SPEC_LISTED.length} R&D specimen pages (${SPEC_LISTED.length} specimen${SPEC_LISTED.length === 1 ? '' : 's'} x ${OPEN.length} languages): 200, one h1, the four parts, canonical, structured data, hreflang, indexable, their translated texts, the measured or computed figures, and no unmeasured frame budget, certification or SLA claim`, problems.length === 0, problems.slice(0, 3).join(' | '));
  const home = await (await get('/?m=us')).text();
  const cards = [...home.matchAll(/data-specimen="([a-z-]+)"/g)].map((x) => x[1]);
  if (ENTERPRISE_ON) check('the home page (Studio) links to both R&D specimens', SPEC_SLUGS.every((slug) => cards.includes(slug)) && SPEC_SLUGS.every((slug) => home.includes(`href="/specimens/${slug}"`)), cards.join(','));
  else {
    // Owner decision on D2 (docs/adr/0038): the Studio cards are gone, but the studio-site page, the Lighthouse evidence, must not be an orphan: the Lighthouse card links to it.
    const evidence = [...home.matchAll(/<a\b[^>]*data-lighthouse-evidence[^>]*>/g)].map((m) => m[0]);
    check('the home page has no R&D specimen card, and the Lighthouse card links to the studio-site specimen (its only link on the page)', cards.length === 0 && !home.includes('id="specimens"') && !home.includes('/specimens/fail-safe-queue') && evidence.length === 1 && /href="\/specimens\/studio-site"/.test(evidence[0]) && (home.match(/href="\/specimens\/studio-site"/g) ?? []).length === 1, `${cards.join(',')} ${evidence.join(' ')}`);
    const archSection = /<section[^>]*id="architecture"[\s\S]*?<\/section>/.exec(home)?.[0] ?? '';
    check('that link sits inside the Architecture (Lighthouse) section, after the four Lighthouse rings', archSection.includes('data-lighthouse-evidence') && archSection.indexOf('data-rings') !== -1 && archSection.indexOf('data-rings') < archSection.indexOf('data-lighthouse-evidence'));
    const evidencePage = await (await get('/specimens/studio-site')).text();
    check('the studio-site specimen leads back to the Lighthouse card (#architecture), not to a Studio block that no longer exists', evidencePage.includes('href="/#architecture"') && !evidencePage.includes('href="/#specimens"'));
  }
  check('an unknown specimen and a dormant language are 404', (await get('/specimens/nope')).status === 404 && (await get('/ja/specimens/studio-site')).status === 404);
}
const enBreakdown = await (await get('/showcase/law')).text();
// The fourth heading was "Measured impact & ROI"; ROI promised a return nobody had measured, so the heading and its sub-heading no longer name one (docs/adr/0035, correction round).
check('the English law breakdown names its four headings in the required order, and names no ROI', /Challenge[\s\S]*Architectural solution[\s\S]*Integration &amp; security[\s\S]*Measured impact/.test(enBreakdown) && !/\bROI\b|Return on investment/.test(enBreakdown.replace(/<script[\s\S]*?<\/script>/g, ' ')));
if (CONTACT && !BRIEFING_ON) {
  // The closing action of a case page is a mail button; the address is also plain text under it (lib/server/cta.ts, components/sections/BreakdownView.tsx).
  const closingBlock = /<footer class="bd-cta">[\s\S]*?<\/footer>/.exec(enBreakdown)?.[0] ?? '';
  check('a case page ends with a mail button to the configured address and the address as plain text under it', mailLinks(closingBlock).some((link) => link.to === CONTACT) && closingBlock.replace(/<[^>]+>/g, ' ').includes(CONTACT), closingBlock.slice(0, 120));
}

/* ── Trust signals that are true, and no claim the studio cannot back (docs/adr/0025-honest-trust-signals.md) ───────────────────── */
{
  const fs = await import('node:fs');
  const decode = (text) => text.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
  // A legal status, a certification or an availability percentage is a statement about law and contracts, not about code (mirrors faz2-denetim.mjs).
  const UNBACKED = /SOC ?2|ISO ?27001|GDPR[- ](?:compliant|certified)|compliant with (?:the )?GDPR|DSGVO[- ]konform|conforme (?:au |al |con el )?(?:RGPD|GDPR)|符合\s?GDPR|GDPR\s?合规|\b99[.,]9\d?\s?%|\bSLA\s*(?:of|:)\s*\d|\buptime\s*(?:of|:)\s*\d/i;
  const missing = [];
  const claims = [];
  const drawing = [];
  const gone = [];
  const RATE_DRAWN = '5 req / 10 min';
  const BUDGET_DRAWN = '2 attempts, < 9.5 s';
  // A language without a key shows the English text (lib/merge-messages.ts).
  const enStudio = JSON.parse(fs.readFileSync(new URL('../messages/en.json', import.meta.url), 'utf8')).Studio;
  for (const locale of OPEN) {
    const messages = JSON.parse(fs.readFileSync(new URL(`../messages/${locale}.json`, import.meta.url), 'utf8'));
    const page = await get(locale === 'en' ? '/' : `/${locale}`);
    const raw = await page.text();
    const text = normalise(decode(stripTags(raw)));
    // With the form off, Drawing 01 (its path) is a reference architecture and says so; with the form on it is the form's own path and carries no such label (docs/adr/0035).
    // The second fact names the bot check of the form only while the form exists.
    const reference = text.includes(normalise(`${messages.Studio.referenceLabel ?? enStudio.referenceLabel} — ${messages.Studio.drawingLabel}`));
    if (ENTERPRISE_ON && reference === BRIEFING_ON) drawing.push(`${locale}: the "reference architecture" label is ${reference ? 'shown' : 'missing'} while the form is ${BRIEFING_ON ? 'on' : 'off'}`);
    if (!text.includes(normalise(BRIEFING_ON ? messages.Studio.f2Text : (messages.Studio.f2TextNoForm ?? enStudio.f2TextNoForm)))) missing.push(`${locale}: the second fact (${BRIEFING_ON ? 'with' : 'without'} the form)`);
    if (!BRIEFING_ON && text.includes(normalise(messages.Studio.f2Text))) claims.push(`${locale}: the second fact still names the bot check of a form that is off`);
    // The founding statement (docs/adr/0031) and what each budget level typically includes (the form draws all of it, a level shown on a choice).
    // With the form off none of the form's strings is on the page. The chips about a mutual NDA and a 24-hour answer are never shown (docs/adr/0035).
    const scope = BRIEFING_ON ? ['scopeTitle', 'scopeNote', 't1s1', 't1s2', 't1s3', 't2s1', 't2s2', 't2s3', 't3s1', 't3s2', 't3s3'].map((key) => messages.Briefing.budget[key]) : [];
    // Studio-only site (docs/adr/0038): the manifesto has four lines (no m5, "Four lines" title) and the facts are two (no f1, the HMAC / AES one); with the switch on it is the earlier five lines and three facts.
    const studioKeys = ENTERPRISE_ON ? ['manifestoTitle', 'm1Title', 'm3Title', 'm5Title', 'f1Name', 'f2Name', 'f3Name', 'foundingLabel', 'founding'] : ['manifestoTitleFour', 'm1Title', 'm2Title', 'm3Title', 'm4Title', 'f2Name', 'f3Name', 'foundingLabel', 'founding'];
    const wanted = [...studioKeys.map((key) => messages.Studio[key] ?? enStudio[key]), ...(BRIEFING_ON ? [messages.Briefing.chipPrivacy] : []), ...scope];
    for (const line of wanted) if (!text.includes(normalise(line))) missing.push(`${locale}: ${line.slice(0, 30)}`);
    for (const key of ['chipNda', 'chipPerson']) if (text.includes(normalise(messages.Briefing[key]))) claims.push(`${locale}: ${key}`);
    if (UNBACKED.test(text)) claims.push(locale);
    if (ENTERPRISE_ON) {
      // Drawing 01 (docs/adr/0028): its translated frame, both layouts named for assistive technology, and the annotations the sheet is made of.
      for (const key of ['drawingLabel', 'drawingTitle', 'drawingLead', 'drawingLegend']) if (!text.includes(normalise(messages.Studio[key]))) drawing.push(`${locale}: ${key}`);
      const named = decode(raw).split(`aria-label="${messages.Studio.drawingAlt}"`).length - 1;
      if (named !== 2) drawing.push(`${locale}: ${named} svg(s) carry the translated description (want 2: wide and narrow)`);
      for (const piece of ['ONE ROUTE · /api/briefing', 'FAILS CLOSED', RATE_DRAWN, BUDGET_DRAWN]) if (!text.includes(piece)) drawing.push(`${locale}: "${piece}" missing from the sheet`);
    } else {
      // The same pieces, checked the other way round: none of Drawing 01, the HMAC / AES fact, the fifth line, the five-lines title or the specimens block is on the page.
      for (const key of ['drawingTitle', 'drawingLegend', 'f1Name', 'm5Title', 'manifestoTitle', 'specimensTitle']) if (text.includes(normalise(messages.Studio[key] ?? enStudio[key]))) gone.push(`${locale}: ${key} is still on the page`);
      for (const piece of ['ONE ROUTE · /api/briefing', 'FAILS CLOSED']) if (text.includes(piece)) gone.push(`${locale}: "${piece}" (Drawing 01) is still on the page`);
      if (raw.includes('data-specimen=') || raw.includes('id="specimens"')) gone.push(`${locale}: the specimens block is still on the page`);
      if ((raw.match(/<li class="fact"/g) ?? []).length !== 2 || !/class="facts mt-5" data-count="2"/.test(raw)) gone.push(`${locale}: the facts are not two (data-count="2")`);
      if (reference) gone.push(`${locale}: the "reference architecture" label is on a Drawing 01 that is not drawn`);
    }
  }
  check(ENTERPRISE_ON ? `the manifesto and the three checkable facts${BRIEFING_ON ? ', the briefing chip and its budget scope' : ''} are on the home page in all ${OPEN.length} languages` : `the four-line manifesto and the two checkable facts${BRIEFING_ON ? ', the briefing chip and its budget scope' : ''} are on the home page in all ${OPEN.length} languages (docs/adr/0038)`, missing.length === 0, missing.slice(0, 3).join(' | '));
  if (!ENTERPRISE_ON) check(`the enterprise parts of the Studio are gone in all ${OPEN.length} languages: no Drawing 01, no HMAC / AES fact, no fifth manifesto line, no "five lines" title, no specimen cards, two facts in two columns`, gone.length === 0, gone.slice(0, 3).join(' | '));
  check('no home page carries a SOC 2, ISO 27001, GDPR-compliant, 99.9 % or SLA claim, a mutual NDA or a 24-hour answer (a studio cannot back them from code)', claims.length === 0, claims.join(', '));
  if (ENTERPRISE_ON) check(`Drawing 01 (the briefing path) is on the home page in all ${OPEN.length} languages: translated heading, legend and description on both layouts, English sheet annotations`, drawing.length === 0, drawing.slice(0, 3).join(' | '));
}
check(`the estate breakdown names no location in any of the ${OPEN.length} public languages (docs/adr/0038 section 12: the film shows neither Istanbul nor the Bosphorus)`, placeHits.length === 0, placeHits.slice(0, 3).join(', '));
check('every breakdown says it is a specimen, not client work', (await Promise.all(SLUGS.map(async (slug) => (await (await get(breakdownPath('en', slug))).text()).includes('not client work')))).every(Boolean));
const clinicEn = normalise(stripTags(await (await get('/showcase/clinic')).text()));
check('the clinic breakdown keeps to the health-advertising rules (no price, no testimonial, no results gallery offered; it says so)', /no prices, discounts, galleries of results or patient testimonials/.test(clinicEn) && !/(?:from|only|starting at) [$€£]\s?\d/.test(clinicEn));
const lawEn = normalise(stripTags(await (await get('/showcase/law')).text()));
check('the law breakdown keeps to the advertising rules (it says no client is solicited; nothing is published without partner approval)', /no client is solicited/.test(lawEn) && /until a partner has approved/.test(lawEn));
check('the integration part names Salesforce, SAP and Oracle as examples, with the no-partnership note', /Salesforce[\s\S]*SAP[\s\S]*Oracle/.test(lawEn) && /no partnership or certification is implied/.test(lawEn));

const showcaseRedirect = await get('/showcase');
check('/showcase has no page of its own: it leads to the section (307 to /#showcase)', showcaseRedirect.status === 307 && /\/#showcase$/.test(showcaseRedirect.headers.get('location') ?? ''), `${showcaseRedirect.status} ${showcaseRedirect.headers.get('location')}`);
check('an unknown specimen is a 404', (await get('/showcase/saas')).status === 404);
for (const closed of CLOSED) check(`${closed}: a breakdown in a closed language is a 404`, (await get(`/${closed}/showcase/estate`)).status === 404);

const getFresh = (path) => get(path, { headers: { 'x-forwarded-for': uniqueIp() } });
let apiFailures = [];
for (const locale of OPEN) {
  for (const slug of SLUGS) {
    const res = await getFresh(`/api/breakdown?slug=${slug}&locale=${locale}`);
    const json = await res.json().catch(() => null);
    const good = res.status === 200 && json?.ok === true && json.data?.slug === slug && json.data?.locale === locale && json.data?.parts?.length === 3 && json.data?.impact?.tiles?.length === 4 && res.headers.get('cache-control') === 'no-store';
    if (!good) apiFailures.push(`${locale}/${slug}: ${res.status}`);
  }
}
check(`/api/breakdown answers JSON for all ${OPEN.length * SLUGS.length} specimens and languages (3 parts, 4 measured tiles, no-store)`, apiFailures.length === 0, apiFailures.slice(0, 3).join(' | '));
check('/api/breakdown whitelists both parameters (unknown slug, unknown or closed language, nothing: 404; nothing is echoed)', (await getFresh('/api/breakdown?slug=saas&locale=en')).status === 404 && (await getFresh('/api/breakdown?slug=law&locale=xx')).status === 404 && (await getFresh('/api/breakdown?slug=law&locale=ja')).status === 404 && (await getFresh('/api/breakdown')).status === 404 && !(await (await getFresh('/api/breakdown?slug=<script>&locale=en')).text()).includes('<script>'));
check('the breakdown API carries a locked-down CSP (default-src none)', (await getFresh('/api/breakdown?slug=law&locale=en')).headers.get('content-security-policy')?.includes("default-src 'none'") === true);

let homeFailures = [];
for (const locale of OPEN) {
  const page = (await pageAs(locale === 'en' ? '/?m=us' : `/${locale}?m=${{ tr: 'tr', ar: 'me', de: 'dach', fr: 'fr', es: 'wealth', zh: 'asia' }[locale]}`)).page.replace(/<script[\s\S]*?<\/script>/g, '');
  const nav = (page.match(/<nav[^>]*class="[^"]*lg:flex[^"]*"[\s\S]*?<\/nav>/) ?? [''])[0];
  const ok =
    page.includes('id="studio"') && page.includes('id="how-we-built-it"') && (page.match(/<details class="note"/g) ?? []).length === 3 &&
    (ENTERPRISE_ON ? page.includes('data-sim="queue"') && page.includes('data-sim="security"') : !page.includes('data-sim=')) && (page.match(/data-breakdown-link/g) ?? []).length === SLUGS.length && (page.match(/data-card-hit/g) ?? []).length === SLUGS.length &&
    // The header's four words are now the buyer's (27.11.2026, docs/adr/0038 §24): the technical reading is reached through
    // #technical, and #studio keeps its own anchor and its footer link. Both are asserted, so this is stricter than the old line.
    nav.includes('#technical') && nav.includes('#process') && nav.includes('#contact') && /href="[^"]*#studio"/.test(page) &&
    (page.match(/data-flag=/g) ?? []).length >= OPEN.length + 1 && !/[\u{1F1E6}-\u{1F1FF}]/u.test(page) &&
    // Lazy stills: one per sector card of this build plus the architecture monolith (docs/adr/0038 section 12: four cards with the switch on, three on the shipped site).
    !/\sposter="/.test(page) && (page.match(/<img[^>]+media\/clips[^>]+loading="lazy"/g) ?? []).length >= SLUGS.length + 1 &&
    !FORBIDDEN_IN_BREAKDOWN.test(normalise(stripTags(page)));
  if (!ok) homeFailures.push(locale);
}
check(`the home page, in every language: Studio with its three notes, ${ENTERPRISE_ON ? 'both simulators drawn idle' : 'no simulator at all (docs/adr/0038)'}, ${SLUGS.length} breakdown pills (the only links) + ${SLUGS.length} card hit areas (plain elements, no empty link), SVG flags (no emoji), the four buyer nav links (work, process, contact, technical) with #studio still linked on the page, lazy stills and no video poster attribute`, homeFailures.length === 0, `failing: ${homeFailures.join(', ')}`);
const enHome = normalise(stripTags((await pageAs('/?m=us')).page));
check('the Studio text states zero defects as a method, never as a guarantee, and promises no NDA and no answer time (docs/adr/0035)', /Zero defects, as a method/.test(enHome) && /never a promise we could sign/.test(enHome) && !/\bNDA\b/.test(enHome) && !/within 24 hours/i.test(enHome) && !/guarantee/i.test(enHome.slice(enHome.indexOf('Exact by habit'), enHome.indexOf('Exact by habit') + 6000)));
check('the Studio engineering notes state the real tolerances (pixel ratio 1.25, 24 ms, 1.2 s, 88 px, 16.7 ms)', ['1.25', '24 ms', '1.2 s', '88 px', '16.7 ms'].every((t) => enHome.includes(t)));
check(ENTERPRISE_ON ? 'the old still failover schematic is gone: the card holds the live simulator instead' : 'the old still failover schematic is gone, and no simulator card says "a model of the pattern" (the enterprise cards are not drawn)', !enHome.includes('A schematic of the pattern, not a measurement') && enHome.includes('A model of the pattern, not a measurement of a real system') === ENTERPRISE_ON);
check(ENTERPRISE_ON ? 'the security simulator says it uses throwaway keys, names no certification and no partnership' : 'no security simulator text on the page: no throwaway keys, no partnership disclaimer of a product list', ENTERPRISE_ON ? /throwaway keys/.test(enHome) && /no partnership with the products named is implied/.test(enHome) : !/throwaway keys/.test(enHome) && !/no partnership with the products named is implied/.test(enHome));

section('Production performance and enterprise proof (docs/adr/0021)');
{
  const MARKET_OF = { en: 'us', tr: 'tr', ar: 'me', de: 'dach', fr: 'fr', es: 'wealth', zh: 'asia' };
  const INTEGRATION_TITLE = { en: 'One event, four systems', tr: 'Tek olay, dört sistem', ar: 'حدث واحد، أربعة أنظمة', de: 'Ein Ereignis, vier Systeme', fr: 'Un événement, quatre systèmes', es: 'Un evento, cuatro sistemas', zh: '一个事件，四个系统' };
  const SECTIONS = ['architecture', 'showcase', 'studio', ...(BRIEFING_ON ? ['briefing'] : []), 'closing', 'footer'];
  const bad = { skipped: [], complete: [], flags: [], integration: [], menu: [], ghosts: [] };
  for (const locale of OPEN) {
    const raw = (await pageAs(locale === 'en' ? '/?m=us' : `/${locale}?m=${MARKET_OF[locale]}`)).page;
    const cv = raw.match(/class="[^"]*\bcv\b[^"]*"/g) ?? [];
    // The six blocks below the film are skipped until near; the hero and the film are not (they are measured by script).
    if (!(cv.length === SECTIONS.length && SECTIONS.every((name) => raw.includes(`cv-${name}`)) && !/id="(top|film)"[^>]*\bcv\b/.test(raw))) bad.skipped.push(locale);
    // Nothing needs script to be visible: no section is streamed into a hidden block that a script reveals later.
    if (/<template id="B:|<div hidden id="S:|\$RC\(/.test(raw)) bad.complete.push(locale);
    // Flags: one empty element each, never an inline SVG.
    // One flag per public language in the footer, plus the one on the header's language trigger.
    if (!((raw.match(/<span class="flag" data-flag="/g) ?? []).length >= OPEN.length + 1 && !/<svg[^>]*data-flag/.test(raw))) bad.flags.push(locale);
    // The integration model: drawn for the first system on the server, in the page's language, with the first event id in its payload.
    if (ENTERPRISE_ON ? !(raw.includes('data-sim="integration"') && raw.includes(INTEGRATION_TITLE[locale]) && raw.includes('SyncflowEventId__c') && raw.includes('3f2a9c1e-7b4d-4e0a-9d51-6c8b2a7e1f40') && (locale === 'en' || !raw.includes('One event, four systems'))) : raw.includes('data-sim=') || raw.includes('SyncflowEventId__c') || raw.includes(INTEGRATION_TITLE[locale])) bad.integration.push(locale);
    // The language menu is built on first interest, so it is not in the server's page, and the trigger names no menu that does not exist yet.
    if (raw.includes('class="lang-menu"') || /class="lang-trigger"[^>]*aria-controls/.test(raw)) bad.menu.push(locale);
    // Every simulator line that changes keeps the room of its longest alternative: the invisible alternatives are out of the accessibility tree.
    const ghosts = raw.match(/<span class="reserve-ghost"[^>]*>/g) ?? [];
    // Off (docs/adr/0038) there is no simulator, so the "at least 30" count is an ON-only assertion; what stays for every build is that no reserved alternative is ever read out.
    if (!((!ENTERPRISE_ON || ghosts.length >= 30) && ghosts.every((g) => g.includes('aria-hidden="true"')))) bad.ghosts.push(locale);
  }
  const all = (list) => (list.length === 0 ? '' : `failed in: ${list.join(', ')}`);
  check(`every language: the hero and the film are drawn at once, the ${SECTIONS.length} blocks below them (${SECTIONS.join(', ')}) are skipped until near`, bad.skipped.length === 0, all(bad.skipped));
  check('every language: the page is complete in the first response (no section streamed into a hidden block that a script reveals)', bad.complete.length === 0, all(bad.complete));
  check('every language: flags are one empty element each with a data-flag, none is an inline SVG', bad.flags.length === 0, all(bad.flags));
  check(ENTERPRISE_ON ? 'every language: the integration model is drawn on the server for the first system, in that language, carrying the event id' : 'every language: no integration model and no simulator is in the server page (docs/adr/0038)', bad.integration.length === 0, all(bad.integration));
  check('every language: the header language menu is not in the server page (built on first interest) and its trigger points at nothing yet', bad.menu.length === 0, all(bad.menu));
  check('every language: the simulators reserve the room of their longest line with invisible alternatives hidden from assistive technology', bad.ghosts.length === 0, all(bad.ghosts));

  // 24.11.2026 (docs/adr/0038 §16): with the gate gone the hero's own headline is the largest text of the first screen, and it is
  // in the first response, rising through its masks in CSS alone from the first paint (no script, no fade-in, nothing to wait for).
  const first = (await pageAs('/')).page;
  check('the headline is the largest text of the first screen and rises from the first paint (CSS masks, no script)', /id="hero-title"[^>]*data-mask="load"/.test(first) && /class="lead mt-9/.test(first) && !/data-mask="load"[^>]*style="[^"]*animation-delay/.test(first));

  const home = (await pageAs('/?m=us')).page;
  const href = (home.match(/<link rel="stylesheet" href="([^"]+\.css)"/) ?? [])[1];
  const css = href ? await (await get(href)).text() : '';
  check('the stylesheet skips below-fold blocks (content-visibility: auto with a remembered size), lets anchors and deep links draw what they pass, and carries the eight flags', /content-visibility:auto/.test(css) && /contain-intrinsic-block-size:auto/.test(css) && /\.cv\[data-cv-prime\]/.test(css) && /:has\(:target\)/.test(css) && (css.match(/\.flag\[data-flag=/g) ?? []).length === 8, `stylesheet ${href}`);
  check('the media frame and the cards that hold it clip with overflow: clip (a scroll container counted its zoom as layout shift on right-to-left pages)', /\.frame\{[^}]*overflow:clip/.test(css) && /\.beam-card\{[^}]*overflow:clip/.test(css));
  const enHomeText = normalise(stripTags(home));
  if (ENTERPRISE_ON) {
    check('the integration model says what it is: illustrative shapes, not generated from or validated against a vendor system, no partnership, certification or conformance', /Illustrative shapes/.test(enHomeText) && /not generated from, or validated against, a vendor system/.test(enHomeText) && /no partnership, certification or conformance is implied/.test(enHomeText));
    check('the integration model draws the first system: Salesforce lead, id carried in SyncflowEventId__c, the other three systems named in its tabs', /Salesforce/.test(enHomeText) && /HubSpot/.test(enHomeText) && /Receivables invoice/.test(enHomeText) && /Fields mapped: 10/.test(enHomeText));
  } else {
    check('the home page carries no integration model text at all (docs/adr/0038): no illustrative shapes, no field mapping, no vendor tab', !/Illustrative shapes/.test(enHomeText) && !/Fields mapped/.test(enHomeText) && !/Receivables invoice/.test(enHomeText) && !/SyncflowEventId__c/.test(home));
  }
}

/* ── Release hygiene (docs/adr/0035-sales-ready-release.md): what a visitor reads, in every public language ─────────────────────────── */
section('Release hygiene: no placeholder, no draft banner, no price, no promise the studio cannot keep, no call to action that leads nowhere');
{
  // The raw HTML always carries "$" and "[" (React's flight data, JavaScript arrays); what counts is the text a visitor reads, so scripts and styles are removed first.
  const PLACEHOLDER = /\[[A-ZÇĞİÖŞÜ][A-ZÇĞİÖŞÜ ,.:/&'’-]{2,}\]/;
  const DRAFT_BANNER = /Draft:|Taslak:|have a lawyer review|avukata inceletin|\bTODO\b|lorem ipsum/i;
  const AMOUNT = /[$€₺£]\s?\d|\d\s?[$€₺£]|\b\d[\d.,]*\s?(?:USD|EUR|AED|TRY)\b/;
  const PROMISE = /within 24 hours|24 saat içinde|mutual NDA|karşılıklı (?:bir )?NDA|\binvoiced\b|faturalı|seven languages|7 languages|yedi dil/i;
  const DEAD_CTA = /Start a [Bb]riefing|Strategic Briefing|Briefing Başlat|Stratejik Briefing|Start with a briefing|Send the briefing/;
  // A return nobody has measured is a promise the studio cannot keep (docs/adr/0035, correction round). English and Turkish carry no ROI wording; the five dormant
  // languages keep their old files untouched, so they are outside this check.
  const RETURN_PROMISE = /high-ROI|\bROI\b|return on investment|yatırım getirisi|yüksek getirili|conversion (?:rate|increase|lift|uplift)|dönüşüm (?:oranı|artışı)/i;
  const pages = [];
  for (const locale of OPEN) {
    const prefix = locale === 'en' ? '' : `/${locale}`;
    for (const path of [`${prefix || '/'}?m=${MARKET_OF[locale]}`, `${prefix}/privacy`, `${prefix}/imprint`, `${prefix}/showcase/law`, `${prefix}/specimens/${ENTERPRISE_ON ? 'fail-safe-queue' : 'studio-site'}`]) pages.push({ path, locale });
  }
  const problems = [];
  for (const { path, locale } of pages) {
    const res = await get(path);
    const body = await res.text();
    const shown = visibleText(body);
    const found = [
      res.status !== 200 && `status ${res.status}`,
      (locale === 'en' || locale === 'tr') && RETURN_PROMISE.test(shown) && `return promise ${shown.match(RETURN_PROMISE)?.[0]}`,
      !BRIEFING_ON && PLACEHOLDER.test(shown) && `placeholder ${shown.match(PLACEHOLDER)?.[0]}`,
      !BRIEFING_ON && DRAFT_BANNER.test(shown) && `draft notice ${shown.match(DRAFT_BANNER)?.[0]}`,
      !PRICING_ON && AMOUNT.test(shown) && `amount ${shown.match(AMOUNT)?.[0]}`,
      PROMISE.test(shown) && `promise ${shown.match(PROMISE)?.[0]}`,
      !BRIEFING_ON && DEAD_CTA.test(shown) && `briefing call to action ${shown.match(DEAD_CTA)?.[0]}`,
      !BRIEFING_ON && /#briefing/.test(body) && 'a link to #briefing',
    ].filter(Boolean);
    if (found.length) problems.push(`${path}: ${found.join('; ')}`);
  }
  check(`${pages.length} pages (home, privacy, imprint, a breakdown and a specimen in ${OPEN.join(', ')}): the text carries none of them`, problems.length === 0, problems.slice(0, 4).join(' | '));
}

section('CSP report endpoint');
const violation = {
  'csp-report': {
    'document-uri': 'https://example.test/page?token=SECRET#frag',
    'violated-directive': 'script-src-elem',
    'effective-directive': 'script-src-elem',
    'blocked-uri': 'https://evil.example/x.js?k=1',
    disposition: 'report',
  },
};
const sendReport = (body, { type = 'application/csp-report', raw = false } = {}) =>
  fetch(`${BASE}/api/csp-report`, { method: 'POST', headers: { 'content-type': type, 'x-forwarded-for': uniqueIp() }, body: raw ? body : JSON.stringify(body) });
const accepted = await sendReport(violation);
check('a violation report is accepted: 204 and no body', accepted.status === 204 && (await accepted.text()) === '', `status ${accepted.status}`);
check('a report with a foreign content type is rejected (415)', (await sendReport('x', { type: 'text/plain', raw: true })).status === 415);
check('malformed report JSON is rejected (400)', (await sendReport('{"csp-report":', { raw: true })).status === 400);
check('an oversized report is rejected (413)', (await sendReport({ pad: 'a'.repeat(9000) })).status === 413);
check('GET /api/csp-report is rejected (405)', (await get('/api/csp-report')).status === 405);

section('Rate limiting');
if (BRIEFING_ON) {
  const ip = uniqueIp();
  const statuses = [];
  for (let i = 0; i < 7; i++) statuses.push((await post(valid({ elapsedMs: 120 }), { ip })).status);
  const limited = await post(valid({ elapsedMs: 120 }), { ip });
  check(`briefing route: first 5 pass, then 429 (statuses ${statuses.join(',')})`, statuses.slice(0, 5).every((s) => s !== 429) && statuses[5] === 429 && limited.status === 429);
  check('429 carries Retry-After', Number(limited.headers.get('retry-after')) > 0, limited.headers.get('retry-after'));
  check('a different address is not affected', (await post(valid({ elapsedMs: 120 }), { ip: uniqueIp() })).status === 200);
}

if (process.env.STRESS) {
  const floodIp = uniqueIp();
  let blocked = 0;
  for (let i = 0; i < 250; i++) {
    const r = await get('/tr', { headers: { 'x-forwarded-for': floodIp } });
    await r.arrayBuffer();
    if (r.status === 429) blocked++;
  }
  check(`page flood from one address gets 429 (${blocked} blocked of 250)`, blocked > 0);
}

mock?.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed${failed.length ? `, ${failed.length} FAILED` : ''}`);
process.exit(failed.length ? 1 : 0);
