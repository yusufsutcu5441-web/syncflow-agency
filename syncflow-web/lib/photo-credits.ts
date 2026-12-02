/**
 * The ledger of every picture on the site (docs/adr/0042: the "project" language and the generated scenes, 02.12.2026; the shape of the
 * photograph ledger of docs/adr/0040 §4.2). A picture that is not in this ledger is not published: scripts/build-photos.mjs refuses a slot
 * without an entry, faz2-denetim.mjs checks that every file under public/photos belongs to a slot listed here, and docs/IMAGE-CREDITS.md is
 * generated from this object (never edited by hand).
 *
 * Every entry is a GENERATED RENDER, the studio's own work: the constitution (art. 44, v3.5) lifted the "real photograph" requirement on
 * 02.12.2026, and the Unsplash photographs of docs/adr/0040 left the site with that decision. The scenes are architectural renders produced
 * by code (Mitsuba 3 path tracing, seed = scene no × 7 + k) in the D3 palette, 1600×1000 each, delivered by the owner as a set of 27
 * (strateji/proje-sahneler: oneri-13 and diger-14, outside the repository). No photographer and no licence apply. The renders are art
 * direction for concept studies: no client, no measurement and no promise is written over them, and no word is inside them (docs/adr/0041,
 * checked by scripts/media-text-check.mjs on every file this ledger publishes).
 */
export type PhotoSlot = 'S1' | 'S2' | 'S3' | 'S4' | 'S5';
export type SceneKind = 'terrace' | 'colonnade' | 'pavilion' | 'courtyard' | 'obsidian';
export type SceneSector = 'estate' | 'clinic' | 'law' | 'studio';

/** The one source line of every picture, as the brief of 02.12.2026 words it. */
export const RENDER_SOURCE = 'generated render, our own work (Mitsuba 3 path tracing, seed = scene no × 7 + k)';
/** The hero's silent loop: the same scene, the same renderer, a camera move of 72 frames (docs/adr/0043 §2, §6). */
export const VIDEO_CREDIT = {
  files: ['public/media/hero-loop.webm', 'public/media/hero-loop.mp4'],
  scene: 1008,
  use: 'Hero loop: a generated camera animation over the hero scene (1008), 72 frames, ping-ponged, our own work.',
  source: RENDER_SOURCE,
  photographer: 'none (our own work)',
  license: 'none (our own work)',
  deliveredAt: '2026-12-02',
} as const;
/** The photographer and licence columns of a picture that is our own. */
export const RENDER_NONE = 'none (our own work)';

export type PhotoCredit = {
  slot: PhotoSlot;
  /** What the slot is for and what the picture shows (the slot map of docs/adr/0042 §2). */
  use: string;
  /** The scene number; the original is `<scene>_<kind>_<sector>.jpg` under strateji/proje-sahneler/<set>/. */
  scene: number;
  kind: SceneKind;
  sector: SceneSector;
  /** The original's path under strateji/proje-sahneler (never copied into the repository). */
  original: string;
  source: typeof RENDER_SOURCE;
  photographer: typeof RENDER_NONE;
  license: typeof RENDER_NONE;
  /** The day the scene set was delivered and the slot filled. */
  deliveredAt: string;
  /** Width x height of the original, in pixels: the renderer's output, published without upscaling. */
  originalPx: '3840×2400';
  /** The renderer writes no EXIF or GPS block; the published files are written without metadata. */
  exifStripped: true;
  /** The scenes to switch to with one line, in the brief's order (the first is the preferred stand-in). */
  alternates: readonly number[];
};

const own = { source: RENDER_SOURCE, photographer: RENDER_NONE, license: RENDER_NONE, deliveredAt: '2026-12-02', originalPx: '3840×2400', exifStripped: true } as const;

export const PHOTO_CREDITS: readonly PhotoCredit[] = [
  {
    slot: 'S1',
    use: 'Hero sheet (16:10; a 4:5 crop on a phone): a pale plaster pavilion with a stone canopy, loungers and a still pool at golden hour; the headline reads on the paper veil over its left part.',
    scene: 1008,
    kind: 'terrace',
    sector: 'estate',
    original: '1008_terrace_estate_3840.jpg',
    alternates: [1014, 1009],
    ...own,
  },
  {
    slot: 'S2',
    use: 'Project 01, real estate (card 4:5, breakdown 2:1): a sunlit stone colonnade with long shadows across a pale floor.',
    scene: 1046,
    kind: 'colonnade',
    sector: 'estate',
    original: '1046_colonnade_estate_3840.jpg',
    alternates: [1014, 1009],
    ...own,
  },
  {
    slot: 'S3',
    use: 'Project 02, clinics (card 4:5, breakdown 2:1): a pale colonnade framing a calm concrete court under a soft sky.',
    scene: 1093,
    kind: 'colonnade',
    sector: 'clinic',
    original: '1093_colonnade_clinic_3840.jpg',
    alternates: [1097, 1073],
    ...own,
  },
  {
    slot: 'S4',
    use: 'Project 03, law (card 4:5, breakdown 2:1): warm stone piers lining a long hall that ends at a bronze wall and a lit doorway.',
    scene: 1123,
    kind: 'colonnade',
    sector: 'law',
    original: '1123_colonnade_law_3840.jpg',
    alternates: [1124, 1117],
    ...own,
  },
  {
    slot: 'S5',
    use: 'Closing (16:10, anchored at its left edge): dark stone piers leading to a lit doorway at the end of a long hall, under the paper veil that carries the manifesto.',
    scene: 1166,
    kind: 'colonnade',
    sector: 'studio',
    original: '1166_colonnade_studio_3840.jpg',
    alternates: [1165, 1163],
    ...own,
  },
];

/** The scenes of the set the brief rules out (tone or composition did not hold); the rest of "diger-14" are reserves and stay outside the repository. */
export const SCENES_NOT_USED: readonly { scene: number; reason: string }[] = [
  { scene: 1022, reason: 'courtyard, estate: tone or composition did not hold (the brief of 02.12.2026)' },
  { scene: 1085, reason: 'courtyard, clinic: tone or composition did not hold' },
  { scene: 1142, reason: 'courtyard, law: tone or composition did not hold' },
  { scene: 1153, reason: 'obsidian, studio: tone or composition did not hold' },
  { scene: 1155, reason: 'obsidian, studio: tone or composition did not hold' },
  { scene: 1068, reason: 'pavilion, estate: tone or composition did not hold' },
];
