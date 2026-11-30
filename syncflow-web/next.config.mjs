import { fileURLToPath } from 'node:url';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./i18n/request.ts');

/**
 * Static security headers, applied to every response (pages, API, assets).
 *
 * The Content-Security-Policy is NOT set here on purpose. It carries a per-request nonce, so it is
 * generated in proxy.ts (see lib/security/csp.ts). Setting a second, nonce-less CSP here would be
 * intersected with it by the browser and block the nonce'd scripts.
 */
const securityHeaders = [
  // 2 years, all subdomains, preload-eligible. Browsers ignore this header over plain http (local dev).
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  { key: 'X-Permitted-Cross-Domain-Policies', value: 'none' },
  { key: 'X-DNS-Prefetch-Control', value: 'on' },
];

// The public mailbox is configuration, not code (lib/site.ts, docs/adr/0035-sales-ready-release.md): a build without it has no mail link, no
// contact line and no email in the structured data. Say so loudly instead of shipping that by surprise.
const contactEmail = process.env.NEXT_PUBLIC_CONTACT_EMAIL?.trim() ?? '';
if (process.argv.includes('build') && !/^[^\s@<>"',;:\\]+@[^\s@<>"',;:\\]+\.[^\s@<>"',;:\\]+$/.test(contactEmail)) {
  console.warn(`\n   WARNING: NEXT_PUBLIC_CONTACT_EMAIL is ${contactEmail ? 'not a valid address' : 'not set'}. This build has NO mail link and NO contact address on the page. Set it on the host and rebuild.\n`);
}

// The studio-only site (docs/adr/0038-studio-only-site.md): while NEXT_PUBLIC_SHOW_ENTERPRISE is off (the default; same rule as lib/flags.ts, only "true" or "1" turns it on) the pages of the
// enterprise layer that still exists answer a 301 to the home page of their own language: the fail-safe-queue specimen (and the logistics breakdown, below). `statusCode: 301` on purpose: `permanent: true`
// would send a 308. The studio-site specimen is NOT redirected: it is the Lighthouse evidence of the performance claim. The language list is the routed one (i18n/routing.ts); a redirect
// runs before the proxy, so it carries no CSP nonce and needs none. Browsers keep a 301 for a long time: turning the switch back on does not bring the pages back for a browser that has seen it.
// Since docs/adr/0038 section 12 (24.11.2026) the logistics breakdown is part of the same layer: off, /showcase/logistics goes to the showcase of its language (the home page's
// showcase section; there is no /showcase index page), and lib/breakdown.ts leaves the slug out of the cards, the API and the sitemap.
const showEnterprise = ['true', '1'].includes(process.env.NEXT_PUBLIC_SHOW_ENTERPRISE ?? '');
const otherLocales = 'tr|ar|de|fr|es|zh|ja';
// The pages of the old outbound identity are DELETED (docs/adr/0039-root-cut.md, 30.11.2026): /pilot and /outbound, in English and Turkish (the two languages they
// existed in), answer a fixed 301 to the home page of their language, bound to no switch, so a link in an old e-mail still lands somewhere. Other languages never had
// them and keep their 404.
const retiredRedirects = [
  { source: '/pilot', destination: '/', statusCode: 301 },
  { source: '/outbound', destination: '/', statusCode: 301 },
  { source: '/:locale(tr)/pilot', destination: '/:locale', statusCode: 301 },
  { source: '/:locale(tr)/outbound', destination: '/:locale', statusCode: 301 },
];
const enterpriseRedirects = showEnterprise
  ? []
  : [
      { source: '/specimens/fail-safe-queue', destination: '/', statusCode: 301 },
      { source: '/showcase/logistics', destination: '/#showcase', statusCode: 301 },
      { source: `/:locale(${otherLocales})/specimens/fail-safe-queue`, destination: '/:locale', statusCode: 301 },
      { source: `/:locale(${otherLocales})/showcase/logistics`, destination: '/:locale#showcase', statusCode: 301 },
    ];

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Since Next 16.3 `next dev` writes AGENTS.md / CLAUDE.md for AI coding agents, and when a CLAUDE.md already exists it
  // inserts its own rules block INTO it. CLAUDE.md is the project contract (written by hand), so keep it untouched.
  agentRules: false,
  // The OG image route reads this font with fs; tell the file tracer so serverless deployments ship it.
  outputFileTracingIncludes: { '/og': ['./assets/og-inter-display-600.ttf', './assets/og-noto-sans-sc-700.otf', './assets/og-ar.png'] },
  // `ANALYZE=1 npm run build` emits source maps so bundle contents can be inspected (npm run analyze).
  productionBrowserSourceMaps: process.env.ANALYZE === '1',
  // jsdom (used server-side by DOMPurify) must be loaded by Node, not bundled. Keep jsdom on 26.x: 27+ require() an ES-only
  // dependency chain, which Vercel's runtime refuses (ERR_REQUIRE_ESM), so /api/briefing answered 500 (docs/adr/0013).
  // faz2-denetim.mjs checks that jsdom loads with require(esm) disabled.
  serverExternalPackages: ['jsdom', 'nodemailer'],
  // Lets a browser on 127.0.0.1 use the dev server (HMR/websocket). No effect in production.
  allowedDevOrigins: ['127.0.0.1'],
  images: {
    formats: ['image/avif', 'image/webp'],
  },
  experimental: {
    optimizePackageImports: ['lucide-react'],
  },
  // React and Next start after the first paint (docs/adr/0023): the adapter moves their scripts behind one small loader INSIDE `next build`, before
  // Vercel's own adapter (NEXT_ADAPTER_PATH, which this one hands over to) hashes and packs the output. Next resolves the path, so it is absolute.
  adapterPath: fileURLToPath(new URL('./scripts/sf-adapter.mjs', import.meta.url)),
  // `www` joins the apex permanently (308, path and query kept). The domain itself is added in Vercel (Project -> Settings -> Domains) and
  // the DNS record is `CNAME www cname.vercel-dns.com` at the registrar (docs/vercel-next-site.md section 10): this rule is what happens
  // once a visitor arrives, so adding the domain in Vercel as a plain domain is enough, no redirect has to be set in the dashboard.
  async redirects() {
    return [{ source: '/:path*', has: [{ type: 'host', value: 'www.syncflow.agency' }], destination: 'https://syncflow.agency/:path*', permanent: true }, ...retiredRedirects, ...enterpriseRedirects];
  },
  async headers() {
    return [
      { source: '/:path*', headers: securityHeaders },
      // Font files are versioned by name (-v1): cache them for a year, never revalidate.
      { source: '/fonts/:file*', headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }] },
      // The scene videos keep their names when they are re-rendered (npm run film:render), so not "immutable":
      // one week from the cache, then revalidated in the background.
      { source: '/media/:file*', headers: [{ key: 'Cache-Control', value: 'public, max-age=604800, stale-while-revalidate=86400' }] },
    ];
  },
};

export default withNextIntl(nextConfig);
