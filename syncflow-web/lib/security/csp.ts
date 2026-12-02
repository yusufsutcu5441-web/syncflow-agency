/**
 * Content-Security-Policy builder (nonce based, "strict-dynamic").
 *
 * Why a nonce and not 'unsafe-inline': Next.js emits inline bootstrap/flight scripts. A nonce lets exactly
 * those run and nothing an attacker could inject. The cost is that pages render per request (no CDN-cached
 * HTML), see the README section "Security model".
 *
 * No third party: the one there was, Cloudflare Turnstile (the bot check of the briefing form), went with the form on 30.11.2026
 * (docs/adr/0039-root-cut.md). Scripts are our own nonce'd ones and what they load; nothing may be framed.
 *
 * Only Web APIs are used here (no Node built-ins) so this module also runs unchanged in the Edge runtime.
 */

/** Where browsers POST violation reports (app/api/csp-report/route.ts). */
export const CSP_REPORT_PATH = '/api/csp-report';

/**
 * How the policy is delivered. Enforcing since 17.10.2026 (docs/adr/0024-csp-enforced.md; it was report-only until then, docs/adr/0001): the
 * browser blocks what the policy does not allow and reports every violation to CSP_REPORT_PATH. Set CSP_MODE=report-only in the environment
 * to go back to reporting without blocking (the instant revert, no code change); anything else means enforce.
 */
export const CSP_MODE: 'report-only' | 'enforce' = process.env.CSP_MODE === 'report-only' ? 'report-only' : 'enforce';
export const CSP_HEADER = CSP_MODE === 'enforce' ? 'Content-Security-Policy' : 'Content-Security-Policy-Report-Only';

/** 128-bit random nonce, base64. */
export function createNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

type CspOptions = {
  nonce: string;
  isDev: boolean;
  /** Adds upgrade-insecure-requests. Skipped for plain-http local previews, where it would break asset loading. */
  isHttps: boolean;
};

export function buildCsp({ nonce, isDev, isHttps }: CspOptions): string {
  const directives: Record<string, string[]> = {
    'default-src': ["'self'"],
    // 'strict-dynamic' makes browsers trust scripts loaded by nonce'd scripts (Next chunks) and ignore host allow-lists.
    'script-src': ["'self'", `'nonce-${nonce}'`, "'strict-dynamic'", ...(isDev ? ["'unsafe-eval'"] : [])],
    // Dev injects <style> tags without a nonce (HMR), so dev needs 'unsafe-inline'. Production does not.
    'style-src': ["'self'", ...(isDev ? ["'unsafe-inline'"] : [`'nonce-${nonce}'`])],
    // React renders style="" attributes in server HTML. Inline style attributes cannot execute script, so they are
    // allowed separately from <style> elements.
    'style-src-attr': ["'unsafe-inline'"],
    'img-src': ["'self'", 'data:', 'blob:'],
    // data: for the one font the stylesheet carries itself (app/fonts-hero.css, the headline's own glyphs: see
    // scripts/build-hero-font.py for why it is not a request). A font cannot execute, and a <style> element that could
    // introduce one is already refused by style-src's nonce; every other font is still 'self' only.
    'font-src': ["'self'", 'data:'],
    'connect-src': ["'self'", ...(isDev ? ['ws://localhost:*', 'ws://127.0.0.1:*'] : [])],
    'frame-src': ["'none'"],
    'media-src': ["'self'"],
    'worker-src': ["'self'", 'blob:'],
    'manifest-src': ["'self'"],
    'object-src': ["'none'"],
    'base-uri': ["'self'"],
    'form-action': ["'self'"],
    'frame-ancestors': ["'self'"],
    'report-uri': [CSP_REPORT_PATH],
  };

  // Browsers ignore this directive in a report-only policy (and log a warning), so it is only sent when enforcing.
  // Until then the enforced Strict-Transport-Security header does the upgrading.
  if (isHttps && !isDev && CSP_MODE === 'enforce') directives['upgrade-insecure-requests'] = [];

  return Object.entries(directives)
    .map(([name, values]) => (values.length ? `${name} ${values.join(' ')}` : name))
    .join('; ');
}
