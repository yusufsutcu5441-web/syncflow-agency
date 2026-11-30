/**
 * Release switch (docs/adr/0038-studio-only-site.md). A NEXT_PUBLIC_ variable, so it is inlined at build time: change it on the host and redeploy.
 * Default OFF; only the exact values "true" and "1" turn it on.
 *
 *   NEXT_PUBLIC_SHOW_ENTERPRISE     what is left of the enterprise layer: the logistics breakdown (its card, page, API answer and sitemap entries) and the
 *                                   lean placeholder heights (data-lean) of the studio-only page. Off, /showcase/logistics answers a 301 to the showcase.
 *
 * NEXT_PUBLIC_SHOW_PRICING and NEXT_PUBLIC_BRIEFING_ENABLED (the investment bands and the Strategic Briefing form, docs/adr/0035) were deleted with the form
 * and the price base on 30.11.2026 (docs/adr/0039-root-cut.md): no switch brings them back.
 */
const on = (value: string | undefined): boolean => value === 'true' || value === '1';

export const SHOW_ENTERPRISE = on(process.env.NEXT_PUBLIC_SHOW_ENTERPRISE);
