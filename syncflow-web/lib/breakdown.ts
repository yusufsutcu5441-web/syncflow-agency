import type { AppLocale } from '@/i18n/routing';
import type { SpecimenSlug } from '@/lib/specimens';

/**
 * The architectural breakdown of each showcase specimen (docs/adr/0020-case-study-layer.md): the same content as a page of its own
 * (/showcase/<slug>, indexable, works without JavaScript) and as a dialog over the home page (components/sections/BreakdownDialog.tsx),
 * which fetches it from /api/breakdown. Plain module with types only, shared by the server loader, the page, the API route and the
 * browser. Nothing in a breakdown is a client result: the sectors are studio specimens, the scenarios are design briefs, and the only
 * figures are the ones measured on syncflow.agency itself (lib/metrics.ts).
 */
export const BREAKDOWN_SLUGS = ['estate', 'clinic', 'law'] as const;
export type BreakdownSlug = (typeof BREAKDOWN_SLUGS)[number];

/**
 * The logistics specimen (the fourth sector since docs/adr/0019, switched off with the enterprise layer on 24.11.2026, docs/adr/0038 section 12) was deleted
 * on 30.11.2026 (docs/adr/0039-root-cut.md): its card, page, API answer, sitemap entries, texts and film are gone, and /showcase/logistics answers a fixed 301
 * to the showcase of its language (next.config.mjs). The three sectors above are the whole list in every build.
 */

/** True for a specimen of the showcase: the page, the API, the dialog and the sitemap all ask this one question. */
export const isBreakdownSlug = (value: string): value is BreakdownSlug => (BREAKDOWN_SLUGS as readonly string[]).includes(value);

/** The address of a breakdown page, before the locale prefix is added. */
export const breakdownPath = (slug: BreakdownSlug): string => `/showcase/${slug}`;

/** The four parts every breakdown has, in this order, with their roman index. */
export const BREAKDOWN_PARTS = ['challenge', 'solution', 'integration', 'impact'] as const;
export type BreakdownPart = (typeof BREAKDOWN_PARTS)[number];

export type BreakdownData = {
  /** A sector specimen of the showcase, or an architectural R&D specimen (lib/specimens.ts), which is drawn by the same page component. */
  slug: BreakdownSlug | SpecimenSlug;
  locale: AppLocale;
  dir: 'ltr' | 'rtl';
  lang: string;
  kicker: string;
  /** The sector, as on its showcase card. */
  tag: string;
  title: string;
  /** The photograph at the breakdown's head (the wide crop of the sector's picture; the hero's for the studio-site specimen; docs/adr/0041) and what it shows. */
  photo: 'S1' | 'S2w' | 'S3w' | 'S4w';
  photoAlt: string;
  /** "Architectural specimen: ... not client work." */
  specimen: string;
  briefLabel: string;
  scenario: string;
  navLabel: string;
  /** Challenge, solution and integration: a heading, a lead and three points each. */
  parts: Array<{ id: Exclude<BreakdownPart, 'impact'>; index: string; heading: string; lead: string; points: string[]; note?: string }>;
  impact: {
    id: 'impact';
    index: string;
    heading: string;
    lead: string;
    measuredTitle: string;
    measuredLead: string;
    tiles: Array<{ label: string; value: string; detail?: string }>;
    caption: string;
    roiTitle: string;
    roiText: string;
    roiSteps: Array<{ title: string; text: string }>;
    baselineLabel: string;
    baseline: string[];
  };
  note: string;
  how: { title: string; text: string; link: string; href: string };
  /** The closing action. `href` is empty when there is none to offer; `email` is the address as plain text under a mail button (lib/server/cta.ts). */
  cta: { title: string; text: string; label: string; href: string; email: string; back: string; backHref: string };
};
