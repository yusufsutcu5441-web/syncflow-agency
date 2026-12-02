// The picture pipeline of the "project" language (docs/adr/0042 §3; the photograph pipeline of docs/adr/0040 §4 before it): the generated
// scenes (1600×1000 renders, outside the repository) -> AVIF + WebP at the widths the page needs, no colour correction (the scenes were
// rendered in the D3 palette), no metadata, no upscaling, the dominant colour as the placeholder, a generated manifest the components read.
//   node scripts/build-photos.mjs            write public/photos/*, lib/photos.ts and docs/IMAGE-CREDITS.md
//   node scripts/build-photos.mjs --check    exit 1 when the manifest, the credits file or a budget is not what this script would produce
// Nothing is published that is not in the ledger (lib/photo-credits.ts): a slot without an entry is refused.
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import sharp from 'sharp';
import ts from 'typescript';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const originals = join(root, '..', 'strateji', 'sinema', 'masters');
const outDir = join(root, 'public', 'photos');
const manifestFile = join(root, 'lib', 'photos.ts');
const creditsDoc = join(root, 'docs', 'IMAGE-CREDITS.md');
const check = process.argv.includes('--check');

/** The renderer's frame: every original must be exactly this (no upscaling: anything wider than 3840 needs a new render, not a resample). */
const SOURCE = { width: 3840, height: 2400 };

/**
 * Each slot: its aspect ratio, the widths to write (a width above the crop is skipped, never upscaled), where the crop is anchored
 * horizontally (0 = left edge, 0.5 = centre, 1 = right edge; always centred vertically) and the AVIF quality. A second entry with `from`
 * is another crop of the same scene: the phone hero (4:5, anchored at 80 %: the loungers and the doorway stay in the frame) and the wide
 * 2:1 crops of the three project scenes for the breakdown pages and the dialog (docs/adr/0041).
 *
 * The ladders are the ones of docs/adr/0043 §5, from the 3840 x 2400 masters: the hero and the closing run the full width of the screen,
 * so they climb to 3840 for a large or high-density display, while the laboratory run (desktop at device pixel ratio 1, mobile at 412 px)
 * picks a small file and never pays for the 4K. Quality 70: measured on the renders' stone grain, and far inside every budget below.
 */
const SLOTS = {
  S1: { ratio: [16, 10], widths: [3840, 2880, 2160, 1440, 960], anchor: 0.5, quality: 70 },
  'S1-m': { from: 'S1', ratio: [4, 5], widths: [1200, 800, 640], anchor: 0.8, quality: 70 },
  // The estate colonnade is the grainiest of the five renders: at quality 70 its 1920 px card file reads 396 KB against the brief's 260 KB
  // budget, so this slot alone is written at 60 (measured: 248 KB). The budget is not moved and the crop is not changed (docs/adr/0043 §5).
  S2: { ratio: [4, 5], widths: [2880, 1920, 960, 640], anchor: 0.5, quality: 60 },
  S3: { ratio: [4, 5], widths: [2880, 1920, 960, 640], anchor: 0.5, quality: 70 },
  S4: { ratio: [4, 5], widths: [2880, 1920, 960, 640], anchor: 0.5, quality: 70 },
  S2w: { from: 'S2', ratio: [2, 1], widths: [2880, 1920, 1440, 960, 640], anchor: 0.5, quality: 70 },
  S3w: { from: 'S3', ratio: [2, 1], widths: [2880, 1920, 1440, 960, 640], anchor: 0.5, quality: 70 },
  S4w: { from: 'S4', ratio: [2, 1], widths: [2880, 1920, 1440, 960, 640], anchor: 0.5, quality: 70 },
  S5: { ratio: [16, 10], widths: [2880, 1440, 960], anchor: 0.5, quality: 70 },
};
/**
 * The file the 1440 px page loads for each slot at device pixel ratio 1 (the `sizes` of the components): the hero and the closing are the
 * full width, a project row's picture is two thirds of it. The budgets (docs/adr/0043 §5) are on the AVIF files and are not loosened: a file
 * over its budget means a lower quality, never a smaller crop or a bigger budget.
 */
export const HERO_WIDTH = 1440;
const BUDGET = {
  'S1@1440': 160_000, 'S1@2160': 320_000, 'S1@2880': 520_000, 'S1@3840': 900_000,
  'S1-m@800': 70_000, 'S1-m@1200': 130_000,
  'S5@1440': 140_000, 'S5@2880': 480_000,
  card960: 110_000, card1920: 260_000, card2880: 520_000,
  firstScreen: 250_000, pageTotal: 900_000,
};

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

const { PHOTO_CREDITS, SCENES_NOT_USED } = await loadCredits();
const creditOf = Object.fromEntries(PHOTO_CREDITS.map((c) => [c.slot, c]));
const manifest = {};
const problems = [];
if (!check) mkdirSync(outDir, { recursive: true });
const written = new Set();

for (const [name, spec] of Object.entries(SLOTS)) {
  const slot = spec.from ?? name;
  const credit = creditOf[slot];
  if (!credit) { problems.push(`${name}: no entry in lib/photo-credits.ts, not published`); continue; }
  const source = join(originals, credit.original);
  if (!existsSync(source)) { problems.push(`${name}: original missing (strateji/sinema/masters/${credit.original}); the slot stays a placeholder`); continue; }
  const meta = await sharp(source).metadata();
  if (meta.width !== SOURCE.width || meta.height !== SOURCE.height) problems.push(`${name}: original is ${meta.width}x${meta.height}, not the renderer's ${SOURCE.width}x${SOURCE.height}`);
  const [rw, rh] = spec.ratio;
  // the largest crop the original allows at this ratio, anchored horizontally where the slot says, centred vertically
  const cropW = Math.min(meta.width, Math.floor((meta.height * rw) / rh));
  const cropH = Math.min(meta.height, Math.floor((cropW * rh) / rw));
  const left = Math.round((meta.width - cropW) * spec.anchor);
  const top = Math.floor((meta.height - cropH) / 2);
  const base = sharp(source).extract({ left, top, width: cropW, height: cropH });
  const entry = { slot, scene: credit.scene, ratio: `${rw}/${rh}`, width: cropW, height: cropH, dominant: '', avif: [], webp: [] };
  const dominantRaw = await base.clone().resize(1, 1, { fit: 'cover' }).raw().toBuffer();
  entry.dominant = hex({ r: dominantRaw[0], g: dominantRaw[1], b: dominantRaw[2] });
  for (const w of spec.widths) {
    if (w > cropW) continue; // never upscaled
    const h = Math.round((w * rh) / rw);
    const q = spec.quality;
    for (const [format, opts] of [['avif', { quality: q, effort: 6, chromaSubsampling: '4:2:0' }], ['webp', { quality: Math.min(90, q + 16), effort: 5 }]]) {
      const file = `${name}-${w}.${format}`;
      const target = join(outDir, file);
      if (!check) {
        const img = base.clone().resize(w, h, { fit: 'cover' });
        await (format === 'avif' ? img.avif(opts) : img.webp(opts)).withMetadata({}).toFile(target);
      }
      if (!existsSync(target)) { problems.push(`${file}: missing`); continue; }
      const bytes = statSync(target).size;
      entry[format].push({ w, h, file: `/photos/${file}`, bytes });
      written.add(file);
      const budgetKey = `${name}@${w}`;
      if (BUDGET[budgetKey] && format === 'avif' && bytes > BUDGET[budgetKey]) problems.push(`${file}: ${bytes} B over the ${BUDGET[budgetKey]} B budget`);
      if (/^S[234]$/.test(name) && format === 'avif') {
        const cardBudget = { 960: BUDGET.card960, 1920: BUDGET.card1920, 2880: BUDGET.card2880 }[w];
        if (cardBudget && bytes > cardBudget) problems.push(`${file}: ${bytes} B over the ${cardBudget} B card budget`);
      }
    }
  }
  manifest[name] = entry;
}

// page budgets at device pixel ratio 1 (the 1440 px home page: the hero at 1440, the three project pictures at 960, the closing at 1440)
const pick = (name, w) => manifest[name]?.avif.find((f) => f.w === w)?.bytes ?? 0;
const firstScreen = pick('S1', HERO_WIDTH);
const pageTotal = firstScreen + pick('S2', 960) + pick('S3', 960) + pick('S4', 960) + pick('S5', 1440);
if (firstScreen > BUDGET.firstScreen) problems.push(`first-screen images ${firstScreen} B over ${BUDGET.firstScreen} B`);
if (pageTotal > BUDGET.pageTotal) problems.push(`home page images ${pageTotal} B over ${BUDGET.pageTotal} B`);

// stray files: everything in public/photos must come from this run (a write removes what an earlier ledger produced; a check reports it)
if (existsSync(outDir)) {
  for (const f of readdirSync(outDir)) {
    if (written.has(f)) continue;
    if (check) problems.push(`public/photos/${f} is not produced by this script (not in the ledger)`);
    else { unlinkSync(join(outDir, f)); console.log(`removed public/photos/${f} (no longer in the ledger)`); }
  }
}

const manifestSource = [
  '// GENERATED by scripts/build-photos.mjs from the 4K masters in strateji/sinema/masters and the ledger in lib/photo-credits.ts: do not edit.',
  '// Every published picture: its scene, crop, the AVIF and WebP files by width, their bytes, and the dominant colour that holds its place.',
  'export type PhotoFile = { w: number; h: number; file: string; bytes: number };',
  'export type PhotoEntry = { slot: string; scene: number; ratio: string; width: number; height: number; dominant: string; avif: PhotoFile[]; webp: PhotoFile[] };',
  `export const PHOTOS = ${JSON.stringify(manifest, null, 2)} as const satisfies Record<string, PhotoEntry>;`,
  'export type PhotoName = keyof typeof PHOTOS;',
  `/** The file the 1440 px page loads for the hero sheet (its ${HERO_WIDTH} px AVIF: the drawing overlay prints these bytes) and the page totals. */`,
  `export const PHOTO_BYTES = { heroWidth: ${HERO_WIDTH}, hero: ${firstScreen}, firstScreen: ${firstScreen}, homePage: ${pageTotal} } as const;`,
  '',
].join('\n');

const kb = (b) => `${(b / 1024).toFixed(0)} KB`;
const doc = [
  '# Image credits',
  '',
  'GENERATED by `scripts/build-photos.mjs` from `lib/photo-credits.ts` (the ledger; edit that file, not this one). Every picture on the site is a',
  '**generated render, our own work** (docs/adr/0042 and 0043; the constitution lifted the "real photograph" requirement in art. 44 v3.5):',
  'architectural scenes rendered by code in the D3 palette and delivered as 3840 × 2400 masters (`strateji/sinema/masters`, outside the',
  'repository; the originals are never copied in). No photographer and no licence apply. The published files are written by sharp without metadata,',
  'without colour correction and never upscaled; the dominant colour of each crop holds its place while it loads. The renders are art direction for',
  'concept studies: no client, measurement or promise is written over them, and no word is inside them (docs/adr/0041, `npm run media:check`).',
  '',
  '| Slot | Use | Scene | Kind | Source | Photographer | Licence | Delivered | Original | Published |',
  '|---|---|---|---|---|---|---|---|---|---|',
  ...PHOTO_CREDITS.map((c) => {
    const files = Object.values(manifest).filter((m) => m.slot === c.slot).flatMap((m) => [...m.avif, ...m.webp]).map((f) => `${f.file.split('/').pop()} (${kb(f.bytes)})`).join(', ');
    return `| ${c.slot} | ${c.use} | ${c.scene} | ${c.kind}, ${c.sector} (\`${c.original}\`) | ${c.source} | ${c.photographer} | ${c.license} | ${c.deliveredAt} | ${c.originalPx}, EXIF ${c.exifStripped ? 'none' : 'kept'} | ${files || 'placeholder'} |`;
  }),
  '',
  '## Alternates (the same set, not published): one line to switch',
  '',
  ...PHOTO_CREDITS.map((c) => `- ${c.slot}: scene ${c.alternates.join(', then ')} (edit \`scene\` and \`original\` in lib/photo-credits.ts and run the pipeline)`),
  '',
  '## Not used',
  '',
  ...SCENES_NOT_USED.map((e) => `- ${e.scene}: ${e.reason}`),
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
for (const [name, m] of Object.entries(manifest)) console.log(`${name} (scene ${m.scene}): ${m.width}x${m.height} ${m.dominant} avif ${m.avif.map((f) => `${f.w}:${kb(f.bytes)}`).join(' ')} | webp ${m.webp.map((f) => `${f.w}:${kb(f.bytes)}`).join(' ')}`);
console.log(`first screen ${kb(firstScreen)} (budget ${BUDGET.firstScreen / 1000} KB, the hero's ${HERO_WIDTH} px AVIF), home page ${kb(pageTotal)} (budget ${BUDGET.pageTotal / 1000} KB)`);
if (problems.length) {
  console.error(`${problems.length} problem(s):\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log(check ? 'photos: manifest, credits and budgets hold' : 'photos written');
