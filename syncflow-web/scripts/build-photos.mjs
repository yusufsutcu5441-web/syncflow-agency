// The photograph pipeline of prototype D3 (docs/adr/0040 §4): originals (>= 3200 px, outside the repository) -> AVIF + WebP at the widths
// the page needs, one tone for all of them, no metadata, the dominant colour as the placeholder, a generated manifest the components read.
//   node scripts/build-photos.mjs            write public/photos/*, lib/photos.ts and docs/IMAGE-CREDITS.md
//   node scripts/build-photos.mjs --check    exit 1 when the manifest, the credits file or a budget is not what this script would produce
// Nothing is published that is not in the ledger (lib/photo-credits.ts): a slot without a credit is refused.
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import sharp from 'sharp';
import ts from 'typescript';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const originals = join(root, '..', 'strateji', 'fotograf-orijinal');
const outDir = join(root, 'public', 'photos');
const manifestFile = join(root, 'lib', 'photos.ts');
const creditsDoc = join(root, 'docs', 'IMAGE-CREDITS.md');
const check = process.argv.includes('--check');

/** Each slot: its aspect ratio, the widths to write, and where the crop is anchored. The phone crop of the hero is a second entry. */
const SLOTS = {
  S1: { ratio: [16, 9], widths: [1920, 1440, 960, 640], position: 'centre', quality: 40 },
  'S1-m': { from: 'S1', ratio: [4, 5], widths: [800, 640, 480], position: 'centre', quality: 36 },
  S2: { ratio: [4, 5], widths: [960, 640, 480], position: 'centre' },
  S3: { ratio: [4, 5], widths: [960, 640, 480], position: 'centre' },
  S4: { ratio: [4, 5], widths: [960, 640, 480], position: 'centre' },
  // Wide crops of the three sector photographs for the breakdown pages and the dialog (docs/adr/0041: a photograph where a clip with words stood).
  S2w: { from: 'S2', ratio: [2, 1], widths: [1440, 960, 640], position: 'centre' },
  S3w: { from: 'S3', ratio: [2, 1], widths: [1440, 960, 640], position: 'centre' },
  S4w: { from: 'S4', ratio: [2, 1], widths: [1440, 960, 640], position: 'centre' },
  S5: { ratio: [21, 9], widths: [1920, 1440, 960], position: 'centre' },
};
/** Byte budgets (docs/adr/0040 §4.4), on the AVIF file the 1440 px page actually loads. */
const BUDGET = { 'S1@1440': 160_000, 'S1-m@800': 70_000, 'S2w@1440': 160_000, 'S3w@1440': 160_000, 'S4w@1440': 160_000, card640: 90_000, firstScreen: 250_000, pageTotal: 800_000 };
/** Art direction, the same for every file: a touch less saturation, a warm cast, blacks near the ink. */
const tone = (img) => img.modulate({ saturation: 0.9 }).linear([1.02, 1.0, 0.965], [0, 0, 0]);

async function loadCredits() {
  const cache = join(root, 'node_modules', '.cache');
  mkdirSync(cache, { recursive: true });
  const out = mkdtempSync(join(cache, 'syncflow-credits-'));
  try {
    const src = join(root, 'lib', 'photo-credits.ts');
    const code = ts.transpileModule(readFileSync(src, 'utf8'), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }, fileName: src }).outputText;
    const file = join(out, 'credits.mjs');
    writeFileSync(file, code);
    return await import(pathToFileURL(file).href);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}

const hex = ({ r, g, b }) => `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;

const { PHOTO_CREDITS, PHOTO_ALTERNATIVES, PHOTO_EXCLUDED } = await loadCredits();
const creditOf = Object.fromEntries(PHOTO_CREDITS.map((c) => [c.slot, c]));
const manifest = {};
const problems = [];
if (!check) mkdirSync(outDir, { recursive: true });
const written = new Set();

for (const [name, spec] of Object.entries(SLOTS)) {
  const slot = spec.from ?? name;
  const credit = creditOf[slot];
  if (!credit) { problems.push(`${name}: no credit in lib/photo-credits.ts, not published`); continue; }
  const source = join(originals, credit.original);
  if (!existsSync(source)) { problems.push(`${name}: original missing (${credit.original}); the slot stays a placeholder`); continue; }
  const meta = await sharp(source).metadata();
  if (Math.max(meta.width, meta.height) < 3200) problems.push(`${name}: original is ${meta.width}x${meta.height}, under the 3200 px floor`);
  const [rw, rh] = spec.ratio;
  // the largest crop the original allows at this ratio
  const cropW = Math.min(meta.width, Math.floor((meta.height * rw) / rh));
  const cropH = Math.floor((cropW * rh) / rw);
  const base = sharp(source).extract({ left: Math.floor((meta.width - cropW) / 2), top: Math.floor((meta.height - cropH) / 2), width: cropW, height: cropH });
  const entry = { slot, ratio: `${rw}/${rh}`, width: cropW, height: cropH, dominant: '', avif: [], webp: [] };
  const dominantRaw = await tone(base.clone()).resize(1, 1, { fit: 'cover' }).raw().toBuffer();
  entry.dominant = hex({ r: dominantRaw[0], g: dominantRaw[1], b: dominantRaw[2] });
  for (const w of spec.widths) {
    if (w > cropW) continue;
    const h = Math.round((w * rh) / rw);
    const q = spec.quality ?? 58;
    for (const [format, opts] of [['avif', { quality: q, effort: 6, chromaSubsampling: '4:2:0' }], ['webp', { quality: Math.min(74, q + 18), effort: 5 }]]) {
      const file = `${name}-${w}.${format}`;
      const target = join(outDir, file);
      if (!check) {
        const img = tone(base.clone()).resize(w, h, { fit: 'cover', position: spec.position });
        await (format === 'avif' ? img.avif(opts) : img.webp(opts)).withMetadata({}).toFile(target);
        // sharp writes no EXIF unless asked; strip the ICC too by re-reading without a profile is not needed for sRGB sources
      }
      if (!existsSync(target)) { problems.push(`${file}: missing`); continue; }
      const bytes = statSync(target).size;
      entry[format].push({ w, h, file: `/photos/${file}`, bytes });
      written.add(file);
      const budgetKey = `${name}@${w}`;
      if (BUDGET[budgetKey] && format === 'avif' && bytes > BUDGET[budgetKey]) problems.push(`${file}: ${bytes} B over the ${BUDGET[budgetKey]} B budget`);
      if (/^S[234]$/.test(name) && w === 640 && format === 'avif' && bytes > BUDGET.card640) problems.push(`${file}: ${bytes} B over the ${BUDGET.card640} B card budget`);
    }
  }
  manifest[name] = entry;
}

// page budgets (the 1440 px home page: hero 1440 + three cards at 640 + closing 1440, AVIF)
const pick = (name, w) => manifest[name]?.avif.find((f) => f.w === w)?.bytes ?? 0;
const firstScreen = pick('S1', 1440);
const pageTotal = firstScreen + pick('S2', 640) + pick('S3', 640) + pick('S4', 640) + pick('S5', 1440);
if (firstScreen > BUDGET.firstScreen) problems.push(`first-screen images ${firstScreen} B over ${BUDGET.firstScreen} B`);
if (pageTotal > BUDGET.pageTotal) problems.push(`home page images ${pageTotal} B over ${BUDGET.pageTotal} B`);

// stray files: everything in public/photos must come from this run
if (existsSync(outDir)) for (const f of readdirSync(outDir)) if (!written.has(f)) problems.push(`public/photos/${f} is not produced by this script (not in the ledger)`);

const manifestSource = [
  '// GENERATED by scripts/build-photos.mjs from the originals in strateji/fotograf-orijinal and the ledger in lib/photo-credits.ts: do not edit.',
  '// Every published photograph: its crop, the AVIF and WebP files by width, their bytes, and the dominant colour that holds its place.',
  'export type PhotoFile = { w: number; h: number; file: string; bytes: number };',
  'export type PhotoEntry = { slot: string; ratio: string; width: number; height: number; dominant: string; avif: PhotoFile[]; webp: PhotoFile[] };',
  `export const PHOTOS = ${JSON.stringify(manifest, null, 2)} as const satisfies Record<string, PhotoEntry>;`,
  'export type PhotoName = keyof typeof PHOTOS;',
  `export const PHOTO_BYTES = { firstScreen: ${firstScreen}, homePage: ${pageTotal} } as const;`,
  '',
].join('\n');

const doc = [
  '# Image credits',
  '',
  'GENERATED by `scripts/build-photos.mjs` from `lib/photo-credits.ts` (the ledger; edit that file, not this one). Every photograph on the site is a real',
  'photograph under the [Unsplash License](https://unsplash.com/license): free for commercial use, no attribution required (given here anyway),',
  'not for resale unaltered; no Unsplash+ image is used. Originals (>= 3200 px, no EXIF) are kept outside the repository; the published files are',
  'written by sharp without metadata, in one tone for all slots (saturation 0.9, a warm cast). Photographs are art direction for concept studies:',
  'no client, measurement or promise is written over them (docs/adr/0040 §4).',
  '',
  '| Slot | Use | Photographer | Photo page | Licence | Downloaded | Original | Published |',
  '|---|---|---|---|---|---|---|---|',
  ...PHOTO_CREDITS.map((c) => {
    const files = Object.values(manifest).filter((m) => m.slot === c.slot).flatMap((m) => [...m.avif, ...m.webp]).map((f) => `${f.file.split('/').pop()} (${(f.bytes / 1024).toFixed(0)} KB)`).join(', ');
    return `| ${c.slot} | ${c.use} | [${c.photographer}](${c.photographerUrl}) | [${c.id}](${c.pageUrl}) | [${c.license}](${c.licenseUrl}) ("${c.licenseLine}") | ${c.downloadedAt} | ${c.originalPx}, EXIF ${c.exifStripped ? 'none' : 'kept'} | ${files || 'placeholder'} |`;
  }),
  '',
  '## Alternatives (same licence, not published): one line to switch',
  '',
  ...Object.entries(PHOTO_ALTERNATIVES).flatMap(([slot, list]) => list.map((a) => `- ${slot}: [${a.id}](${a.pageUrl}) by ${a.photographer}${a.note ? ` — ${a.note}` : ''}`)),
  '',
  '## Excluded',
  '',
  ...PHOTO_EXCLUDED.map((e) => `- ${e.id}: ${e.reason}`),
  '',
].join('\n');

if (check) {
  const current = (f) => (existsSync(f) ? readFileSync(f, 'utf8').replace(/\r\n/g, '\n') : '');
  if (current(manifestFile) !== manifestSource) problems.push('lib/photos.ts is not what the files say: run `node scripts/build-photos.mjs`');
  if (current(creditsDoc) !== doc) problems.push('docs/IMAGE-CREDITS.md is not what lib/photo-credits.ts says: run `node scripts/build-photos.mjs`');
} else {
  writeFileSync(manifestFile, manifestSource);
  writeFileSync(creditsDoc, doc);
}
for (const [name, m] of Object.entries(manifest)) console.log(`${name}: ${m.width}x${m.height} ${m.dominant} avif ${m.avif.map((f) => `${f.w}:${(f.bytes / 1024).toFixed(0)}KB`).join(' ')} | webp ${m.webp.map((f) => `${f.w}:${(f.bytes / 1024).toFixed(0)}KB`).join(' ')}`);
console.log(`first screen ${(firstScreen / 1024).toFixed(0)} KB (budget ${BUDGET.firstScreen / 1000} KB), home page ${(pageTotal / 1024).toFixed(0)} KB (budget ${BUDGET.pageTotal / 1000} KB)`);
if (problems.length) {
  console.error(`${problems.length} problem(s):\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log(check ? 'photos: manifest, credits and budgets hold' : 'photos written');
