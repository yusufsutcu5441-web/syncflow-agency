#!/usr/bin/env node
/**
 * No word inside any medium (docs/adr/0041, the owner's rule of 01.12.2026): every photograph, still, poster, film frame and picture the site ships
 * must contain no readable text; words live in HTML and change with the page's language. This check reads the pixels, not a list: every image
 * under public/photos, public/film, public/media (the hero loop of docs/adr/0043), public/media/clips, public/brand and assets is decoded to
 * PNG (ffmpeg), every video gives three frames (10 %,
 * 50 % and 90 % of its length), and Windows OCR (Windows.Media.Ocr, English and Turkish; scripts/ocr-windows.ps1) reads each one. A single
 * line of text fails the check. SVG files must carry no <text> element.
 *
 * What counts as text (fixed here, not a setting): an OCR line with a word of four or more letters in the shape of a word (all lower case, all
 * capitals, or capitalised), or with two tokens of two or more letters. Calibration, 01.12.2026, both languages: every frame and poster of the
 * six deleted concept-site recordings reads 7–31 such lines (headlines, menus, the domain); the photographs, the film stills, the monolith
 * frames and the logo read none. What the rule leaves out is the engine's noise on textures: lone tokens of one to three characters ("Dui",
 * "lif", "1/1/1/31") and case-jumbled runs ("üiLİ") that the book spines of the library photograph and a stone wall produce, which no reader
 * can read. A real word in a picture is never that short, that jumbled and alone.
 *
 * The one declared exception: the share card drawn per language (assets/og-ar.png; the Latin and Chinese cards are drawn on request and are not
 * files). It carries the page's headline on purpose (the owner's decision of 01.12.2026, docs/adr/0040), so it is listed in the output and not scanned.
 *
 *   node scripts/media-text-check.mjs                     exit 1 on any text, on a missing tool, on an unreadable file or on an SVG with text
 *   node scripts/media-text-check.mjs --files a.png b.mp4  the same rule over the given files (calibration, a candidate before it is added)
 *
 * Needs ffmpeg and ffprobe (on PATH or the winget install) and Windows OCR with the en-US and tr language packs. Without them the check FAILS
 * loudly; it never skips.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(fileURLToPath(import.meta.url), '..', '..');
const DIRS = ['public/photos', 'public/film', 'public/media', 'public/media/clips', 'public/brand', 'assets'];
const SVG_ROOTS = ['public', 'app', 'components'];
const IMAGE = /\.(avif|webp|png|jpe?g|gif)$/i;
const VIDEO = /\.(mp4|webm)$/i;
const LANGS = ['en-US', 'tr'];
/** Declared exceptions, never scanned: the share card drawn per language (docs/adr/0040, 01.12.2026). */
const EXCEPTIONS = new Map([['assets/og-ar.png', 'the Arabic share card: the headline drawn per language on purpose (docs/adr/0040)']]);

const problems = [];
const say = (line) => console.log(line);

// ── tools ──
function tool(name) {
  if (spawnSync(name, ['-version'], { stdio: 'ignore' }).status === 0) return name;
  const local = process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Packages') : '';
  if (local && existsSync(local)) {
    for (const pkg of readdirSync(local)) {
      if (!/ffmpeg/i.test(pkg)) continue;
      const dir = join(local, pkg);
      for (const sub of readdirSync(dir)) {
        const exe = join(dir, sub, 'bin', `${name}.exe`);
        if (existsSync(exe)) return exe;
      }
    }
  }
  return null;
}
const ffmpeg = tool('ffmpeg');
const ffprobe = tool('ffprobe');
if (!ffmpeg || !ffprobe) {
  console.error('media text check: ffmpeg and ffprobe are required (PATH or winget); the check does not skip');
  process.exit(1);
}
const ocrScript = join(root, 'scripts', 'ocr-windows.ps1');
if (process.platform !== 'win32' || !existsSync(ocrScript)) {
  console.error('media text check: Windows OCR (scripts/ocr-windows.ps1) is required; the check does not skip');
  process.exit(1);
}

// ── the files ──
const argv = process.argv.slice(2);
const given = argv.indexOf('--files') >= 0 ? argv.slice(argv.indexOf('--files') + 1) : null;
const files = given
  ? given
  : DIRS.flatMap((dir) => (existsSync(join(root, dir)) ? readdirSync(join(root, dir), { withFileTypes: true }).filter((e) => e.isFile()).map((e) => `${dir}/${e.name}`) : []))
      .filter((f) => IMAGE.test(f) || VIDEO.test(f))
      .sort();
const pathOf = (file) => (given ? file : join(root, file));

/**
 * The rule: a line is text when it holds a word of four or more letters in the shape of a word (all lower case, all capitals, or a capital
 * followed by lower case: "TEDAVILER", "Tedaviler", "seren"), or two tokens of two or more letters. Lone tokens of one to three characters and
 * case-jumbled runs ("üiLİ") are the engine's noise on texture (book spines, stone), which no reader can read.
 */
const WORD_SHAPE = /^(?:\p{Ll}+|\p{Lu}+|\p{Lu}\p{Ll}+)$/u;
function textLines(text) {
  const hits = [];
  for (const line of (text ?? '').split(' | ')) {
    const tokens = line.split(/\s+/).filter(Boolean);
    const letterRuns = tokens.map((t) => (t.match(/\p{L}/gu) ?? []).join(''));
    const word = letterRuns.some((run) => run.length >= 4 && WORD_SHAPE.test(run));
    const pair = letterRuns.filter((run) => run.length >= 2).length >= 2;
    if (word || pair) hits.push(line.trim());
  }
  return hits;
}
const tmp = mkdtempSync(join(tmpdir(), 'media-text-'));
const frames = []; // { png, source, at }
let index = 0;
const run = (cmd, args) => spawnSync(cmd, args, { encoding: 'utf8' });
for (const file of files) {
  if (EXCEPTIONS.has(file)) continue;
  const abs = pathOf(file);
  if (VIDEO.test(file)) {
    const probe = run(ffprobe, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', abs]);
    const duration = Number(probe.stdout.trim());
    if (!(probe.status === 0 && duration > 0)) { problems.push(`${file}: ffprobe could not read the duration`); continue; }
    for (const q of [0.1, 0.5, 0.9]) {
      const png = join(tmp, `${index++}-${basename(file)}-${Math.round(q * 100)}.png`);
      const r = run(ffmpeg, ['-y', '-loglevel', 'error', '-ss', String((duration * q).toFixed(3)), '-i', abs, '-frames:v', '1', png]);
      if (r.status !== 0 || !existsSync(png)) problems.push(`${file}: ffmpeg could not extract the frame at ${Math.round(q * 100)} %`);
      else frames.push({ png, source: file, at: `${Math.round(q * 100)} %` });
    }
  } else {
    const png = join(tmp, `${index++}-${basename(file)}.png`);
    const r = run(ffmpeg, ['-y', '-loglevel', 'error', '-i', abs, '-frames:v', '1', png]);
    if (r.status !== 0 || !existsSync(png)) problems.push(`${file}: ffmpeg could not decode it`);
    else frames.push({ png, source: file, at: '' });
  }
}

// ── OCR, both languages, in batches ──
const read = new Map(frames.map((f) => [basename(f.png), { lines: 0, tokens: 0, text: '' }]));
for (const lang of LANGS) {
  for (let i = 0; i < frames.length; i += 25) {
    const batch = frames.slice(i, i + 25);
    const r = run('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ocrScript, lang, ...batch.map((f) => f.png)]);
    if (r.status !== 0) { problems.push(`OCR (${lang}) failed on a batch: ${(r.stderr || r.stdout || '').trim().slice(0, 300)}`); continue; }
    const seen = new Set();
    for (const line of r.stdout.split(/\r?\n/)) {
      const [name, , count, text] = line.split('\t');
      if (!name || !read.has(name)) continue;
      seen.add(name);
      const entry = read.get(name);
      const hits = textLines(text);
      entry.tokens = Math.max(entry.tokens, Number(count) || 0);
      if (hits.length > entry.lines) { entry.lines = hits.length; entry.text = `${lang}: ${hits.slice(0, 3).join(' | ').slice(0, 140)}`; }
    }
    for (const f of batch) if (!seen.has(basename(f.png))) problems.push(`${f.source}${f.at ? ` @ ${f.at}` : ''}: no OCR answer (${lang})`);
  }
}
rmSync(tmp, { recursive: true, force: true });

// ── the verdict per source: the worst frame ──
const bySource = new Map();
for (const f of frames) {
  const w = read.get(basename(f.png));
  const cur = bySource.get(f.source);
  if (!cur || w.lines > cur.lines) bySource.set(f.source, { lines: w.lines, tokens: Math.max(w.tokens, cur?.tokens ?? 0), where: `${f.at ? `${f.at} ` : ''}${w.text}` });
  else cur.tokens = Math.max(cur.tokens, w.tokens);
}
for (const file of files) {
  if (EXCEPTIONS.has(file)) { say(`  exception       ${file}  (${EXCEPTIONS.get(file)})`); continue; }
  const v = bySource.get(file);
  if (!v) continue;
  say(`  ${String(v.lines).padStart(3)} text lines  ${file}  (${v.tokens} raw tokens)${v.lines ? `  <- ${v.where}` : ''}`);
  if (v.lines > 0) problems.push(`${file}: ${v.lines} line(s) of text read in its pixels (${v.where})`);
}

// ── SVG: no <text> ──
const svgs = [];
const walk = (dir) => {
  for (const e of readdirSync(join(root, dir), { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
    if (e.isDirectory()) walk(`${dir}/${e.name}`);
    else if (/\.svg$/i.test(e.name)) svgs.push(`${dir}/${e.name}`);
  }
};
for (const dir of SVG_ROOTS) if (existsSync(join(root, dir))) walk(dir);
for (const svg of svgs) {
  const hasText = /<text[\s>]/i.test(readFileSync(join(root, svg), 'utf8'));
  say(`  ${hasText ? 'TEXT' : ' ok '}       ${svg}`);
  if (hasText) problems.push(`${svg}: an SVG with a <text> element`);
}

const scanned = files.filter((f) => !EXCEPTIONS.has(f)).length;
if (problems.length) {
  console.log(`\nmedia text check: FAIL — ${problems.length} problem(s) over ${scanned} files, ${frames.length} frames, ${svgs.length} SVGs`);
  for (const p of problems) console.log(`  - ${p}`);
  process.exit(1);
}
console.log(`\nmedia text check: PASS — no line of text in ${scanned} files (${frames.length} frames, ${LANGS.join(' + ')}), ${svgs.length} SVGs without <text>, ${given ? 0 : EXCEPTIONS.size} declared exception`);
