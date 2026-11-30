/**
 * The licence ledger of every photograph on the site (prototype D3, docs/adr/0040 §4.2). A photograph that is not in this ledger is not
 * published: scripts/build-photos.mjs refuses a slot without a credit, faz2-denetim.mjs checks that every file under public/photos belongs
 * to a slot listed here, and docs/IMAGE-CREDITS.md is generated from this object (never edited by hand).
 *
 * Every entry is a real photograph under the Unsplash License (https://unsplash.com/license: free for commercial and non-commercial use,
 * no permission and no attribution required, cannot be sold unaltered; Unsplash+ images are NOT under this licence and none is used).
 * Verified on 30.11.2026 by reading each photo page: the licence line "Free to use under the Unsplash License" and the tags (no named
 * place, brand, person or monument; the two candidates that carried heritage / "airbnb" / "joshua tree" tags were excluded, see `excluded`).
 * The originals (>= 3200 px, no EXIF: Unsplash strips it, and sharp writes none) live outside the repository in strateji/fotograf-orijinal.
 * The photographs are the studio's own art direction for concept studies: no client, no measurement and no promise is written over them.
 */
export type PhotoSlot = 'S1' | 'S2' | 'S3' | 'S4' | 'S5';

export type PhotoCredit = {
  slot: PhotoSlot;
  /** What the slot is for (the scene brief of docs/adr/0040 §4.3). */
  use: string;
  /** The Unsplash photo id and the file name of the original in strateji/fotograf-orijinal. */
  id: string;
  original: string;
  photographer: string;
  photographerUrl: string;
  pageUrl: string;
  source: 'Unsplash';
  license: 'Unsplash License';
  licenseUrl: 'https://unsplash.com/license';
  downloadedAt: string;
  /** Width x height of the original, in pixels. */
  originalPx: string;
  /** The original carries no EXIF or GPS block (Unsplash strips it); the published files are written without metadata. */
  exifStripped: true;
  /** The licence line as shown on the photo page the day it was read. */
  licenseLine: 'Free to use under the Unsplash License';
};

export const PHOTO_CREDITS: readonly PhotoCredit[] = [
  {
    slot: 'S1',
    use: 'Hero: a warm stone wall with a soft patch of daylight; the headline sits on its calm left half.',
    id: 'KDBZxNVNMK8',
    original: 'S1-pawel-czerwinski-KDBZxNVNMK8.jpg',
    photographer: 'Pawel Czerwinski',
    photographerUrl: 'https://unsplash.com/@pawel_czerwinski',
    pageUrl: 'https://unsplash.com/photos/beige-stone-wall-with-light-KDBZxNVNMK8',
    source: 'Unsplash',
    license: 'Unsplash License',
    licenseUrl: 'https://unsplash.com/license',
    downloadedAt: '2026-11-30',
    originalPx: '3860×5790',
    exifStripped: true,
    licenseLine: 'Free to use under the Unsplash License',
  },
  {
    slot: 'S2',
    use: 'Real-estate card: a modern house among trees in daylight; no sign, no recognisable property.',
    id: '_tEBCVrEnyo',
    original: 'S2alt-tim-schmidbauer-_tEBCVrEnyo.jpg',
    photographer: 'Tim Schmidbauer',
    photographerUrl: 'https://unsplash.com/@timschmidbauer',
    pageUrl: 'https://unsplash.com/photos/a-modern-luxurious-house-sits-among-palm-trees-_tEBCVrEnyo',
    source: 'Unsplash',
    license: 'Unsplash License',
    licenseUrl: 'https://unsplash.com/license',
    downloadedAt: '2026-11-30',
    originalPx: '6048×4032',
    exifStripped: true,
    licenseLine: 'Free to use under the Unsplash License',
  },
  {
    slot: 'S3',
    use: 'Clinic card: linen and ceramics on an oak table in window light; no patient, no medical object.',
    id: 'IIXtlWowNpQ',
    original: 'S3-eric-human-IIXtlWowNpQ.jpg',
    photographer: 'Eric Human',
    photographerUrl: 'https://unsplash.com/@erichuman',
    pageUrl: 'https://unsplash.com/photos/stack-of-linen-napkins-and-ceramic-cups-on-table-IIXtlWowNpQ',
    source: 'Unsplash',
    license: 'Unsplash License',
    licenseUrl: 'https://unsplash.com/license',
    downloadedAt: '2026-11-30',
    originalPx: '4096×4096',
    exifStripped: true,
    licenseLine: 'Free to use under the Unsplash License',
  },
  {
    slot: 'S4',
    use: 'Law card: a library with a wooden desk in warm light; no gavel, scales or handshake.',
    id: 'O_DUcg4cDlc',
    original: 'S4-peter-herrmann-O_DUcg4cDlc.jpg',
    photographer: 'Peter Herrmann',
    photographerUrl: 'https://unsplash.com/@tama66',
    pageUrl: 'https://unsplash.com/photos/a-room-with-a-lot-of-books-in-it-O_DUcg4cDlc',
    source: 'Unsplash',
    license: 'Unsplash License',
    licenseUrl: 'https://unsplash.com/license',
    downloadedAt: '2026-11-30',
    originalPx: '5420×3896',
    exifStripped: true,
    licenseLine: 'Free to use under the Unsplash License',
  },
  {
    slot: 'S5',
    use: 'Closing: two patches of sunlight on a plain beige wall, under a light veil that carries the manifesto.',
    id: 'lB6wctlre1w',
    original: 'S5-de-an-sun-lB6wctlre1w.jpg',
    photographer: 'De An Sun',
    photographerUrl: 'https://unsplash.com/@andyadcon',
    pageUrl: 'https://unsplash.com/photos/sunlight-patches-on-beige-wall-lB6wctlre1w',
    source: 'Unsplash',
    license: 'Unsplash License',
    licenseUrl: 'https://unsplash.com/license',
    downloadedAt: '2026-11-30',
    originalPx: '4368×2912',
    exifStripped: true,
    licenseLine: 'Free to use under the Unsplash License',
  },
];

/** Two alternatives per slot for the owner's taste (free, same licence; not downloaded, not published), and what was excluded and why. */
export const PHOTO_ALTERNATIVES: Record<PhotoSlot, readonly { id: string; photographer: string; pageUrl: string; note?: string }[]> = {
  S1: [
    { id: 'GES3XxdSWEg', photographer: 'Pawel Czerwinski', pageUrl: 'https://unsplash.com/photos/leaf-shadows-on-beige-wall-GES3XxdSWEg', note: 'leaf shadows on beige plaster' },
    { id: 'CLQdnZI4En4', photographer: 'Rafael Peier', pageUrl: 'https://unsplash.com/photos/clay-vessel-in-arched-wall-niche-CLQdnZI4En4', note: 'clay vessel in an arched niche' },
  ],
  S2: [
    { id: 'mcSZ1pNmUNU', photographer: 'juan verdaguer aguerrebehere', pageUrl: 'https://unsplash.com/photos/a-house-on-a-hill-surrounded-by-trees-and-rocks-mcSZ1pNmUNU', note: 'wood and concrete house on a hill; original 2500 px, under the 3200 px floor' },
    { id: 'ylyn5r4vxcA', photographer: 'Alejandra Cifre González', pageUrl: 'https://unsplash.com/photos/white-and-brown-house-near-swimming-pool-ylyn5r4vxcA', note: 'white villa with a pool, daylight' },
  ],
  S3: [
    { id: 'Os53eXcWy2I', photographer: 'Caroline Badran', pageUrl: 'https://unsplash.com/photos/a-neutral-toned-sofa-with-a-textured-vase-Os53eXcWy2I', note: 'neutral sofa and a textured vase' },
    { id: 'djO5sA6hGrU', photographer: 'Seyed Amir Mohammad Tabatabaee', pageUrl: 'https://unsplash.com/photos/sunlight-illuminates-a-white-vase-on-a-tiled-surface-djO5sA6hGrU', note: 'a white vase in sunlight' },
  ],
  S4: [
    { id: 'VUA2-9HUiNI', photographer: 'Maria Pozniak', pageUrl: 'https://unsplash.com/photos/books-on-shelves-with-warm-lighting-VUA2-9HUiNI', note: 'shelves with warm backlighting' },
    { id: 'fgRfcOw7OKk', photographer: 'Christophe Eyquem', pageUrl: 'https://unsplash.com/photos/stone-corridor-with-arched-ceilings-fgRfcOw7OKk', note: 'stone arcade at night; tagged historic building, so possibly a recognisable site' },
  ],
  S5: [
    { id: 'KlQXHZHVKWo', photographer: 'sunny', pageUrl: 'https://unsplash.com/photos/light-casting-shadow-on-textured-wall-and-surface-KlQXHZHVKWo', note: 'warm plaster with a patch of light' },
    { id: 'u3esR7u_sHg', photographer: 'Asse Slotendijk', pageUrl: 'https://unsplash.com/photos/a-square-of-light-on-a-textured-wall-u3esR7u_sHg', note: 'a square of light on a textured wall' },
  ],
};

export const PHOTO_EXCLUDED: readonly { id: string; reason: string }[] = [
  { id: 'so3wgJLwDxo', reason: 'tagged "airbnb" and "joshua tree": a recognisable rental property (docs/adr/0040 §4.2 excludes recognisable private property)' },
  { id: 'uRrCJEK6nMo', reason: 'tagged "heritage", "historical site", "sacred space": likely a recognisable monument' },
  { id: '4vioYQ9Nn9Y', reason: 'looks like an architectural render, not a photograph' },
  { id: 'QSXDXnYE8WQ', reason: 'a render with a parked car and a visible fascia' },
];
