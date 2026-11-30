/**
 * The architectural R&D specimen (docs/adr/0032-rd-specimens.md): the studio's own engineering, written up with its method, its figures and its
 * limits. It is NOT client work and describes no client. Specimen 01 is this site, held to measured budgets; it is the Lighthouse evidence of the
 * performance claim, linked from the Lighthouse card. Specimen 02, the reference fail-safe event queue of the enterprise layer, was deleted with that
 * layer on 30.11.2026 (docs/adr/0039-root-cut.md); its address answers a fixed 301 to the home page (next.config.mjs).
 *
 * It reuses the page of an architectural breakdown (components/sections/BreakdownView.tsx) with the four parts renamed for the subject:
 * constraint and tolerance, architecture, verification, measured result and limits. Plain module with types only, shared by the loader, the
 * page and the sitemap.
 */
export const SPECIMEN_SLUGS = ['studio-site'] as const;
export type SpecimenSlug = (typeof SPECIMEN_SLUGS)[number];

export const isSpecimenSlug = (value: string): value is SpecimenSlug => (SPECIMEN_SLUGS as readonly string[]).includes(value);

/** The address of a specimen page, before the locale prefix is added. */
export const specimenPath = (slug: SpecimenSlug): string => `/specimens/${slug}`;

/** The key of a specimen inside the "Specimen" namespace of the messages. */
export const SPECIMEN_KEY = { 'studio-site': 'studioSite' } as const satisfies Record<SpecimenSlug, string>;

/** "Specimen 01": the number it carries everywhere (the numbering is kept: 02 existed and was deleted). */
export const SPECIMEN_NUMBER = { 'studio-site': '01' } as const satisfies Record<SpecimenSlug, string>;
