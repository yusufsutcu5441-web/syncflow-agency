/**
 * The colours of the site: "Taş ve Işık" (stone and light), prototype D3 (owner's written decision, 30.11.2026 16:13; docs/adr/0040).
 * ONE source: app/palette.css is generated from this file (scripts/build-palette.mjs writes it and `--check` fails when it drifts), the
 * components use the Tailwind tokens that stylesheet declares, and the checks (faz2-denetim.mjs, scripts/smoke.mjs, scripts/live-check.mjs)
 * read this object. No second copy of a hex value exists in the code: a colour that is not here is not on the site.
 *
 * Warm stone ground, one copper accent, a dark slab for the technical section and the footer. Every pair that carries text is at or above
 * WCAG AA (4.5:1); the ratios are computed, not typed (see `contrast`), and the audit fails below the floor.
 */
export const PALETTE = {
  /** The page. */
  ground: '#EAE0CD',
  /** Cards, boxes, the header once the page has scrolled. */
  surface: '#DDD0B9',
  /** Dividers only: never text, never a border that carries meaning on its own. */
  line: '#C2B49B',
  /** The structural rule: hairlines under rows, the borders of cards, chips and outlined buttons. 2.7:1 on the ground (the line token is 1.6:1, a hairline
      nobody could see; docs/adr/0044). The line token stays for what is drawn in it as a colour, the large pale numerals. */
  rule: '#968770',
  /** Text. */
  ink: '#2A2118',
  /** Secondary text. */
  muted: '#51463A',
  /** THE accent: the italic word, numbers, the focus ring, a short rule. Never a fill behind text. */
  accent: '#7F501B',
  /** The dark slab (the Technical section, the footer, the frame of a dark clip). */
  slab: '#2A2118',
  slabInk: '#F3EBDB',
  slabMuted: '#BFB29A',
  slabAccent: '#E3BE86',
  /** The ground the films and the pre-rendered stills were produced on (docs/adr/0038 §22): not a colour of the page, the colour INSIDE
      the media. Only the film stage and the mats of the clip frames use it, so a film meets its own ground within encoder noise. */
  film: '#1C1915',
} as const;

export type PaletteRole = keyof typeof PALETTE;

/** The custom property each role is published as (app/palette.css); Tailwind turns them into bg-*, text-*, border-* utilities. */
export const PALETTE_VARS: Record<PaletteRole, string> = {
  ground: '--color-ground',
  surface: '--color-surface',
  line: '--color-line',
  rule: '--color-rule',
  ink: '--color-ink',
  muted: '--color-muted',
  accent: '--color-accent',
  slab: '--color-slab',
  slabInk: '--color-slab-ink',
  slabMuted: '--color-slab-muted',
  slabAccent: '--color-slab-accent',
  film: '--color-film',
};

/** The pairs that carry text, and the surface each is read on. Every one must reach CONTRAST_FLOOR. */
export const TEXT_PAIRS: readonly (readonly [PaletteRole, PaletteRole])[] = [
  ['ink', 'ground'],
  ['ink', 'surface'],
  ['muted', 'ground'],
  ['muted', 'surface'],
  ['accent', 'ground'],
  ['accent', 'surface'],
  ['slabInk', 'slab'],
  ['slabMuted', 'slab'],
  ['slabAccent', 'slab'],
  ['slabInk', 'ink'],
];

/** WCAG AA for ordinary text. */
export const CONTRAST_FLOOR = 4.5;

/** The ivory alternative (NOT published; kept as one switch for the owner, docs/adr/0040): swap it in here and rebuild. */
export const IVORY_ALTERNATIVE = { ground: '#F4F0E8', surface: '#EBE6DB', line: '#D6CEBF', ink: '#1A1917', muted: '#5E5A52', accent: '#7A5F31' } as const;

const hexToRgb = (hex: string): [number, number, number] => {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
};
const channel = (v: number) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
const luminance = (hex: string) => {
  const [r, g, b] = hexToRgb(hex).map((v) => channel(v / 255)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** WCAG 2.x contrast ratio of two hex colours (1 to 21). */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}
