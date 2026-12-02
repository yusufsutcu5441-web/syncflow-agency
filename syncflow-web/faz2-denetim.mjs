#!/usr/bin/env node
/**
 * SyncFlow denetimi. Faz 2: bağımlılıklar, tasarım tokenları (Blueprint, docs/adr/0006; palet ve marka 0007), next-intl iskeleti, CSP.
 * Faz 3: hareket ve kaydırma (Lenis ve Motion ilk yüke girmez, azaltılmış hareket, JS'siz görünürlük).
 * Faz 4: Blueprint ana sayfası, briefing (honeypot, Turnstile, origin, imzalı webhook), vitrin videoları, doğrulanmamış iddia yasağı.
 * Faz 5: 7 dil altyapısı (taslak diller uykuda, RTL, yayın listesi), hreflang/sitemap yalnızca yayındaki dillere.
 * 2B-4 (docs/adr/0011): hukuki sayfaların yapısı (KVKK m.10 / GDPR m.13), tarih, rıza bağlantısı; içerik yer tutuculu taslak kalır.
 * 2B-3 (docs/adr/0010): teslimde id + tek yeniden deneme (bütçe < 10 sn), hız sınırı uyarısı, security.txt süresi.
 * 16.10.2026 (docs/adr/0021): üretim performansı (content-visibility, CSS bayraklar, yerleşim kararlılığı, sağdan sola CLS) ve kurumsal kanıt (30.11.2026'da silindi, ADR 0039: docs/architecture, lib/arch, sözleşme testleri): bölüm 12.
 * 15.10.2026 (docs/adr/0020): vaka incelemeleri (sayfa + diyalog, yedi dil), Stüdyo bölümü, iki etkileşimli simülatör, SVG bayraklar, 1080p sektör klipleri: bölüm 11.
 * 14.10.2026 (docs/adr/0019): kurumsal katman: asgari tutar USD 50.000 (basamaklar 1×/2×/5×), vitrin dört sektör (lojistik eklendi), Mimari bölümünde iki kurumsal sütun (animasyonlu Border Beam sayısı yine en çok 3).
 * 14.10.2026 (docs/adr/0018): yedi sermaye merkezi = yedi dil (en tr ar de fr es zh) ve yedi pazar, Japonca uykuda. "Yedi dil iddiası yok" kuralı pazarlama metni içindir; seçici bir iddia değildir.
 * 2B-2 (docs/adr/0009): TR/EN odak, yedi dil iddiası yok, vitrin kilitli üç sektör (emlak, klinik, kurumsal hukuk), SaaS ve "Reach" bölümü yok.
 * 2B-1: tokenlar ve marka (docs/adr/0007; prototip D3 "Taş ve Işık" docs/adr/0040): lib/palette.ts tek kaynak (taş zemin, bakır vurgu, koyu levha), saf siyah-beyaz yok,
 * Kullanım (proje kökünden):   node faz2-denetim.mjs [--root yol] [--build] [--json]
 *   --build  `npm run build` çalıştırır (production build)    --json  faz2-denetim.json yazar
 * Hiçbir dosyayı değiştirmez; yalnızca okur ve raporlar. Çıkış kodu: FAIL varsa 1.
 */
/* eslint-disable @typescript-eslint/no-unused-expressions -- kompakt raporlama biçimi: sonuçlar üçlü ifade deyimleriyle eklenir */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { spawnSync } from "node:child_process";

const args = process.argv.slice(2);
const ROOT = path.resolve(args.includes("--root") ? args[args.indexOf("--root") + 1] : process.cwd());
const DO_BUILD = args.includes("--build"), DO_JSON = args.includes("--json");
const results = [];
const add = (group, level, msg, detail = "") => results.push({ group, level, msg, detail });
const abs = (p) => path.join(ROOT, p);
const exists = (p) => fs.existsSync(abs(p));
const read = (p) => fs.readFileSync(abs(p), "utf8");
const readJSON = (p) => JSON.parse(read(p));
const first = (list) => list.find(exists);
/** Yayındaki yedi dil (ADR 0018): her birinin mesaj dosyası eksiksiz olmalı. Japonca uykuda taslaktır. */
const PUBLIC_LOCALES = ["en", "tr", "ar", "de", "fr", "es", "zh"];
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
function walk(dir, exts, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (["node_modules", ".next", ".git", "out", "dist"].includes(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, exts, out);
    else if (exts.some((x) => e.name.endsWith(x))) out.push(p);
  }
  return out;
}
const rel = (p) => path.relative(ROOT, p).replaceAll("\\", "/");

/* ───────── 1) Ortam ve bağımlılıklar ───────── */
const G1 = "1. Bağımlılıklar";
const [nMaj, nMin] = process.versions.node.split(".").map(Number);
(nMaj > 20 || (nMaj === 20 && nMin >= 9)) ? add(G1, "PASS", `Node ${process.versions.node} (Next 16 için gerekli: >=20.9.0)`)
  : add(G1, "FAIL", `Node ${process.versions.node}: Next 16 için >=20.9.0 gerekir`);

let nextMajor = null;
if (!exists("package.json")) add(G1, "FAIL", "package.json bulunamadı", ROOT);
else {
  const pkg = readJSON("package.json"), all = { ...pkg.dependencies, ...pkg.devDependencies };
  const want = { next: 16, react: 19, "react-dom": 19, tailwindcss: 4, "@tailwindcss/postcss": 4, "next-intl": 4 };
  for (const [name, major] of Object.entries(want)) {
    if (!all[name]) { add(G1, "FAIL", `${name} package.json'da yok`); continue; }
    let inst = null; try { inst = readJSON(`node_modules/${name}/package.json`).version; } catch {}
    if (!inst) add(G1, "WARN", `${name} (${all[name]}) kurulu değil, npm install gerekebilir`);
    else if (parseInt(inst) !== major) add(G1, "FAIL", `${name} ${inst} kurulu, beklenen ${major}.x`);
    else add(G1, "PASS", `${name} ${inst}`);
    if (name === "next" && inst) nextMajor = parseInt(inst);
  }
  if (all["framer-motion"]) add(G1, "WARN", "framer-motion var; proje `motion` paketini (motion/react) kullanır");
  // Faz 2 kararı (docs/adr/0003): tarayıcıda Remotion çalışmaz. remotion yalnızca devDependencies'te, film render'ı için.
  const runtimeDeps = pkg.dependencies ?? {};
  for (const name of ["@remotion/player", "remotion"]) if (runtimeDeps[name]) add(G1, "FAIL", `${name} çalışma zamanı bağımlılığı: Faz 2'de çıkarıldı, yalnızca devDependencies olabilir (docs/adr/0003)`);
  if (!runtimeDeps["@remotion/player"] && !runtimeDeps.remotion) add(G1, "PASS", "tarayıcı paketine Remotion girmiyor (remotion yalnızca devDependencies)");
  for (const opt of ["motion", "lenis"]) add(G1, all[opt] ? "PASS" : "INFO", all[opt] ? `${opt} ${all[opt]}` : `${opt} henüz yok (Faz 3'te eklenecek)`);
  if (all.typescript) {
    let tv = null; try { tv = readJSON("node_modules/typescript/package.json").version; } catch {}
    add(G1, "INFO", `typescript ${tv || all.typescript}` + (tv && parseInt(tv) >= 7 ? " (7.x: eklenti/ESLint uyumunu doğrulayın)" : ""));
  }
}
if (first(["tailwind.config.ts", "tailwind.config.js", "tailwind.config.mjs"])) add(G1, "INFO", "tailwind.config.* var; Tailwind v4 CSS-first çalışır, yapılandırma globals.css içinde olmalı");
const pc = first(["postcss.config.mjs", "postcss.config.js", "postcss.config.cjs", "postcss.config.ts"]);
pc ? (read(pc).includes("@tailwindcss/postcss") ? add(G1, "PASS", `${pc} @tailwindcss/postcss kullanıyor`) : add(G1, "WARN", `${pc} içinde @tailwindcss/postcss görünmüyor`))
   : add(G1, "WARN", "postcss.config.* bulunamadı");

/* ───────── 2) Tasarım tokenları ───────── */
const G2 = "2. Tasarım tokenları (globals.css)";
// lib/palette.ts as a live module (scripts/build-palette.mjs compiles it): the same object the components, smoke and live-check read.
const palette = await import("./scripts/build-palette.mjs").then((m) => m.loadPalette());
const css = first(["src/app/globals.css", "app/globals.css"]);
if (!css) add(G2, "FAIL", "globals.css bulunamadı (src/app veya app altında)");
else {
  const raw = read(css), c = stripComments(raw), low = c.toLowerCase();
  add(G2, "INFO", `Dosya: ${css}` + (css.startsWith("src/") ? "" : " (src/ olmadan: kök app/ düzeni)"));
  /@import\s+["']tailwindcss["']/.test(c) ? add(G2, "PASS", '@import "tailwindcss" var') : add(G2, "FAIL", '@import "tailwindcss" yok');
  /@theme\b/.test(c) ? add(G2, "PASS", "@theme bloğu var") : add(G2, "WARN", "@theme bloğu yok; tokenlar Tailwind yardımcı sınıflarına dönüşmez");

  // Palet (docs/adr/0040, prototip D3): renkler lib/palette.ts'ten üretilen app/palette.css'te yaşar; globals.css yalnız token kullanır. Eski sıcak-antrasit
  // ailesi (#1c1915 zemin, #f4eee3 metin, #d4c5a9 şampanya, cam kenarlıklar #f4eee31a/#f4eee340) kodda kalmaz; filmlerin içine işlenmiş zemin (#1C1915)
  // yalnız lib/palette.ts'te `film` adıyla durur ve yalnız film sahnesi ile klip paspasları onu kullanır.
  /@import\s+["']\.\/palette\.css["']/.test(c) ? add(G2, "PASS", "globals.css renkleri app/palette.css'ten alır (lib/palette.ts'ten üretilir)") : add(G2, "FAIL", "globals.css ./palette.css'i içe aktarmıyor");
  const literalHex = [...new Set((c.match(/#[0-9a-f]{3,8}\b/gi) ?? []))];
  literalHex.length ? add(G2, "FAIL", `globals.css içinde ham renk kodu (tek kaynak lib/palette.ts): ${literalHex.slice(0, 5).join(", ")}`) : add(G2, "PASS", "globals.css'te ham renk kodu yok: her renk bir token ya da token karışımı (color-mix)");
  const oldFamily = /#(?:1c1915|23201c|2b2620|f4eee3|d4c5a9|d8c29d)\b|rgb\(\s*(?:28 25 21|244 238 227|43 38 32|212 197 169)\b/i;
  const oldHits = [abs(css), ...walk(abs("app"), [".tsx", ".ts", ".css"]), ...walk(abs("components"), [".tsx", ".ts"]), ...walk(abs("lib"), [".ts", ".tsx"])]
    .filter((f) => !rel(f).endsWith("lib/palette.ts") && !rel(f).endsWith("app/palette.css") && !rel(f).endsWith("lib/brand-paths.ts") && oldFamily.test(stripComments(fs.readFileSync(f, "utf8")))).map(rel);
  oldHits.length ? add(G2, "FAIL", `eski palet (grafit/platin/şampanya) kodda kaldı: ${oldHits.slice(0, 5).join(", ")}`) : add(G2, "PASS", "eski grafit/platin/şampanya kodları kodda yok (marka paketinin iki dolgusu lib/brand-paths.ts'te durur, sayfada currentColor; paylaşım kartı app/og da paletten çizer, 01.12.2026)");
  for (const role of ["ground", "surface", "line", "ink", "muted", "accent", "slab", "slab-ink", "slab-muted", "slab-accent", "film"]) /--color-/.test(c) && read("app/palette.css").includes(`--color-${role}:`) ? add(G2, "PASS", `token --color-${role} tanımlı`) : add(G2, "FAIL", `token --color-${role} app/palette.css'te yok`);
  // 02.12.2026 (ADR 0043): the bold cut is set tight (-0.015em). The old rule asked for -0.005em, which belonged to the hairline cut of ADR 0040 §3.2.
  /--tracking-display:\s*-0\.015em/.test(c) ? add(G2, "PASS", "display tracking -0.015em (ADR 0043: kalın Bodoni sıkı dizilir)") : add(G2, "FAIL", "--tracking-display -0.015em değil");
  /\[lang=['"]?ar['"]?\][^{]*\{[^}]*(?:--tracking|letter-spacing)/.test(c) || /:lang\(ar\)[^{]*\{[^}]*(?:--tracking|letter-spacing)/.test(c)
    ? add(G2, "PASS", "Arapçada harf aralığı sıfırlanıyor (bitişik yazı bozulmaz)") : add(G2, "FAIL", "Arapça için harf aralığı sıfırlaması yok (letter-spacing bitişik harfleri koparır)");
  // Yüklü yüzler değişken (Jost 100-900, Bodoni Moda 400-900, Syne 400-800); kurallarda yalnız 300/400/500 (ve Syne kuralında 700/800) kullanılır,
  // başka ağırlık sessizce komşusuna düşer. İtalik yalnız vurgu sözcüğü ve numaralar içindir (.accent, .numeral, .footer-claim): Bodoni Moda italik yüzü yüklüdür.
  const rules = c.replace(/@font-face\s*\{[^}]*\}/g, "");
  // 02.12.2026 (ADR 0043 §7): tracking is read out of the declarations that set it, over the whole range, instead of being searched
  // for as three literal strings anywhere in the file. A stylesheet carries negative em values that are not tracking - a clip-path
  // grown past its box (-0.08em) and the ink room the hero's lines take back out of the flow (-0.05em) both tripped the old search,
  // while tracking of -0.06em and tighter went unseen by it. One named exception: the headline's first letter, a W, is pulled in
  // optically (ADR 0040 §3.2 a), which is a single-glyph correction and not the tracking of a text.
  const tightTracking = [...rules.matchAll(/(letter-spacing|--tracking[a-z-]*)\s*:\s*(-0?\.\d+)em/g)]
    .map((m) => ({ decl: m[0].replace(/\s+/g, " "), value: Number(m[2]), before: rules.slice(Math.max(0, m.index - 300), m.index) }))
    .filter((d) => d.value <= -0.04)
    .filter((d) => !/\.hero-w[^}]*\{[^{}]*$/.test(d.before));
  tightTracking.length
    ? add(G2, "FAIL", `çok sıkı tracking (-0.04em ve altı): Bodoni başlıkta -0.015em, daha sıkısı inceliklerini yok eder: ${tightTracking.map((d) => d.decl).join(", ")}`)
    : add(G2, "PASS", "harf aralığı hiçbir yerde -0.04em'den sıkı değil (tek istisna .hero-w: başlığın ilk harfi W optik olarak çekilir, ADR 0040 §3.2 a)");
  const bad = [
    // Tracking: see the dedicated check under this list. It used to live here as a bare search for "-0.04em", "-0.045em" and
    // "-0.05em" anywhere in the stylesheet, which is not what the rule is about.
    [/font-weight\s*:\s*(?:100|200|600|900)\b/g, "hiçbir kuralda kullanılmayan ağırlık (sessizce en yakınına düşer)", "FAIL"],
    [/\b(?:turquoise|aqua|cyan|teal|navy)\b|#(?:00ffff|40e0d0|2dd4bf|14b8a6|06b6d4)\b/gi, "turkuaz/lacivert tonu (palet tek renklidir)", "FAIL"],
  ];
  let clean = true;
  for (const [re, msg, lvl] of bad) { const m = rules.match(re); if (m) { clean = false; add(G2, lvl, `${msg}: ${[...new Set(m)].slice(0, 4).join(", ")}`); } }
  const italicRules = [...rules.matchAll(/([^{}]+)\{[^{}]*font-style\s*:\s*italic/g)].map((m) => m[1].trim().split(/\s*,\s*/).pop());
  // .marquee-dash joins the list on 02.12.2026 (ADR 0043 §4): the em dash between the sectors is italic by design, like the accent word.
  const italicStray = italicRules.filter((sel) => !/^(?:\.accent|\.numeral|\.footer-claim|\.marquee-dash)$/.test(sel));
  if (italicStray.length) { clean = false; add(G2, "FAIL", `italik yalnız vurgu/numara/footer satırı içindir: ${italicStray.slice(0, 4).join(", ")}`); }
  if (clean) add(G2, "PASS", "yasaklı değer bulunmadı (ağırlıklar 300/400/500, italik yalnız .accent/.numeral/.footer-claim, sıkı tracking yok)");

  /* Okunabilirlik (sahibin 24.11.2026 tasarım incelemesi, madde D; prototip D3): metin taşıyan her token çifti lib/palette.ts'teki TEXT_PAIRS listesinde
     durur ve oranı orada hesaplanır (contrast); burada aynı nesne okunur, ikinci kopya yoktur. Fotoğraf üstü metin ise ekranda ölçülür (scripts/browser-flow.mjs "d3"). */
  {
    const worst = [];
    const say = [];
    for (const [fg, bg] of palette.TEXT_PAIRS) {
      const r = palette.contrast(palette.PALETTE[fg], palette.PALETTE[bg]);
      say.push(`${fg}/${bg} ${r.toFixed(1)}:1`);
      if (r < palette.CONTRAST_FLOOR) worst.push(`${fg} / ${bg}: ${r.toFixed(2)}:1`);
    }
    worst.length === 0
      ? add(G2, "PASS", `metin çiftlerinin hepsi WCAG AA üstünde (lib/palette.ts TEXT_PAIRS, eşik ${palette.CONTRAST_FLOOR}:1): ${say.join(" · ")}`)
      : add(G2, "FAIL", `WCAG AA altında kalan token çifti: ${worst.slice(0, 4).join(", ")}`);

    // Yazı boyutu: HTML metni için 11 px taban, mobilde 12 px. SVG içindeki `.dwg` yazıları user unit'tir (viewBox ile ölçeklenir), px değil: hariç.
    const small = [];
    for (const m of c.matchAll(/([.#][a-z0-9_-]+(?:\s*[,>+~]\s*[.#:a-z0-9_[\]='"-]+)*)[^{}]*\{[^{}]*font-size:\s*([0-9.]+)(rem|px)/gi)) {
      const [, selector, value, unit] = m;
      if (/\.dwg\b/.test(selector)) continue;
      const px = unit === "rem" ? Number(value) * 16 : Number(value);
      if (px < 11) small.push(`${selector.trim()}: ${px.toFixed(1)}px`);
    }
    // 02.12.2026 (ADR 0043 §3): the recipe is 12 px and is set on two more parts (the navigation link and the pointer ring's word), so the
    // one place that writes text-transform still writes it for all of them.
    const labelRecipe = /\.label,[\s\S]{0,300}\.lang-item \.code \{[^}]*font-size:\s*0\.8125rem/.test(c);
    const mobileBump = /@media \(max-width: 47\.99rem\) \{\s*\.label,[\s\S]{0,220}font-size:\s*0\.78125rem/.test(c);
    small.length === 0 && labelRecipe && mobileBump
      ? add(G2, "PASS", "hiçbir HTML metni 11 px'in altında değil ve mono mikro etiket reçetesi mobilde 12 px'e çıkıyor (madde D; SVG çizim yazıları user unit olduğu için hariç)")
      : add(G2, "FAIL", `11 px altı yazı ya da eksik mobil artış: ${small.slice(0, 4).join(", ") || `reçete ${labelRecipe}, mobil ${mobileBump}`}`);
  }

  // Saf siyah ve saf beyaz hiçbir yerde yok (CSS, bileşenler, OG kartı, Remotion sahneleri): koyular obsidian, açıklar platin.
  const PURE = /#(?:000|000000|fff|ffffff)\b|rgba?\(\s*(?:0\s*[ ,]\s*0\s*[ ,]\s*0|255\s*[ ,]\s*255\s*[ ,]\s*255)\b|(?<![-\w])(?:black|white)(?![-\w])/gi;
  const pureHits = [];
  for (const f of [abs(css), ...walk(abs("app"), [".tsx", ".ts"]), ...walk(abs("components"), [".tsx", ".ts"]), ...walk(abs("lib"), [".ts", ".tsx"]), ...walk(abs("remotion"), [".tsx", ".ts"])]) {
    if (rel(f).endsWith("brand-paths.ts")) continue;
    for (const m of stripComments(fs.readFileSync(f, "utf8")).match(PURE) ?? []) pureHits.push(`${rel(f)}: ${m}`);
  }
  pureHits.length ? add(G2, "FAIL", `saf siyah/beyaz kaldı (${pureHits.length}); sıcak antrasit #1C1915 ve sıcak platin #F4EEE3 kullanın: ${[...new Set(pureHits)].slice(0, 5).join(" | ")}`)
    : add(G2, "PASS", "saf siyah ve saf beyaz yok (CSS, bileşenler, OG kartı, Remotion sahneleri)");

  // Yazı tipi (docs/adr/0040 §3.2): Bodoni Moda (başlık, sayı, italik vurgu; opsz) + Jost (metin ve arayüz), fontsource paketlerinden kendi sunucumuzdan, latin + latin-ext,
  // her ağırlık için ölçülmüş yedek yüz (size-adjust + ascent/descent-override), font-display: swap. Inter Display hiçbir yerde kalmadı: paylaşım kartı da Bodoni Moda + Jost (assets/og-*.ttf, scripts/build-og-latin-fonts.py, 01.12.2026).
  /@font-face\s*\{[^}]*font-family:\s*['"]Bodoni Moda['"][^}]*font-weight:\s*400\s+900/.test(c) && /@font-face\s*\{[^}]*font-family:\s*['"]Bodoni Moda['"][^}]*font-style:\s*italic/.test(c)
    ? add(G2, "PASS", "@font-face 'Bodoni Moda' (400-900, dik ve italik) tanımlı") : add(G2, "FAIL", "@font-face 'Bodoni Moda' (font-weight 400 900, italik yüz) eksik");
  /@font-face\s*\{[^}]*font-family:\s*['"]Jost['"][^}]*font-weight:\s*100\s+900/.test(c) ? add(G2, "PASS", "@font-face 'Jost' (100-900) tanımlı") : add(G2, "FAIL", "@font-face 'Jost' font-weight 100 900 ile tanımlı değil");
  /--font-display:\s*['"]Bodoni Moda['"],\s*['"]Bodoni Moda Fallback['"]/.test(c) && /--font-sans:\s*['"]Jost['"],\s*['"]Jost Fallback['"]/.test(c) && /--font-ui:\s*var\(--font-sans\)/.test(c) && /--font-mono:\s*var\(--font-sans\)/.test(c)
    ? add(G2, "PASS", "--font-display Bodoni Moda, --font-sans/--font-ui Jost, --font-mono metin yüzüne bağlı (iki aile, üçüncüsü yok)") : add(G2, "FAIL", "yazı tipi tokenları Bodoni Moda / Jost'a bağlı değil");
  const fallbacks = c.match(/@font-face\s*\{[^}]*Fallback[^}]*\}/g) ?? [];
  const measured = fallbacks.filter((f) => /size-adjust/.test(f) && /ascent-override/.test(f) && /descent-override/.test(f));
  // 02.12.2026 (ADR 0043): the headlines are drawn at 800, so the fallback has two more measured faces (800 upright and 800 italic).
  fallbacks.filter((f) => /Bodoni Moda Fallback/.test(f)).length === 5 && fallbacks.filter((f) => /Jost Fallback/.test(f)).length === 3 && measured.length === fallbacks.length
    ? add(G2, "PASS", "yedek yüzler ağırlık başına ölçülü: Bodoni Moda Fallback (400, 500, italik 400, 800, italik 800) ve Jost Fallback (300, 400, 500) size-adjust + ascent/descent-override taşır") : add(G2, "FAIL", "yedek yüzler eksik ya da ölçüsüz (size-adjust/ascent-override/descent-override)");
  const faces = c.match(/@font-face\s*\{[^}]*src:\s*url\([^}]*\}/g) ?? [];
  // Latin faces swap (the page opens in the measured fallback and the swap moves nothing: browser-flow "d3"); the closed Arabic draft's faces are optional
  // (a swap in a right-to-left page moves every box whose width changes, and Arabic shaping defeats a single size-adjust: ADR 0040 §2).
  faces.every((f) => (/Amiri|IBM Plex Sans Arabic/.test(f) ? /font-display:\s*optional/.test(f) : /font-display:\s*swap/.test(f))) ? add(G2, "PASS", `${faces.length} yüklü yüz: Latin yüzler font-display: swap, Arapça taslağın yüzleri optional (RTL'de genişlik değişimi kutuyu oynatır)`) : add(G2, "FAIL", "swap olmayan Latin yüz ya da optional olmayan Arapça yüz var");
  // 02.12.2026 (ADR 0043): the shipped Bodoni files are the v2 ones, with the optical-size axis pinned at 11 (scripts/build-bodoni-fonts.py).
  const fontFiles = ["public/fonts/bodoni-moda-latin-v2.woff2", "public/fonts/bodoni-moda-latin-ext-v2.woff2", "public/fonts/bodoni-moda-latin-italic-v2.woff2", "public/fonts/bodoni-moda-latin-ext-italic-v2.woff2", "public/fonts/jost-latin-v1.woff2", "public/fonts/jost-latin-ext-v1.woff2", "public/fonts/jost-cyrillic-v1.woff2", "public/fonts/amiri-arabic-v1.woff2", "public/fonts/ibm-plex-sans-arabic-400-v1.woff2", "public/fonts/ibm-plex-sans-arabic-500-v1.woff2", "public/fonts/OFL-amiri.txt", "public/fonts/OFL-ibm-plex-sans-arabic.txt", "assets/og-bodoni-moda-400.ttf", "assets/og-bodoni-moda-400-italic.ttf", "assets/og-jost-400.ttf"];
  const lostFonts = fontFiles.filter((f) => !exists(f));
  lostFonts.length ? add(G2, "FAIL", `yazı tipi dosyası yok: ${lostFonts.join(", ")}`) : add(G2, "PASS", "Bodoni Moda (latin, latin-ext, italik) ve Jost (latin, latin-ext, kiril) dosyaları ile paylaşım kartının dosyası var");
  // Paylaşım kartları (docs/adr/0026): Çince kart istek anında Noto Sans SC alt kümesiyle, Arapça kart tarayıcıda bir kez çizilmiş PNG olarak sunulur;
  // üçü de işlevle birlikte paketlenmeli (outputFileTracingIncludes), yoksa Vercel'de /og?locale=ar ya da zh 500 verir ve yerelde görünmez.
  {
    const cardFiles = ["assets/og-noto-sans-sc-700.otf", "assets/og-ar.png", "assets/og-ar.json"];
    const lostCards = cardFiles.filter((f) => !exists(f));
    const cfg = exists("next.config.mjs") ? read("next.config.mjs") : "";
    const traced = ["og-bodoni-moda-400.ttf", "og-bodoni-moda-400-italic.ttf", "og-jost-400.ttf", "og-noto-sans-sc-700.otf", "og-s1.jpg", "og-ar.png"].filter((f) => !cfg.includes(f));
    lostCards.length === 0 && traced.length === 0
      ? add(G2, "PASS", "Arapça (PNG) ve Çince (Noto Sans SC alt kümesi) paylaşım kartı dosyaları var ve /og işleviyle paketleniyor (outputFileTracingIncludes)")
      : add(G2, "FAIL", `paylaşım kartı dosyası yok ya da işlevle paketlenmiyor: ${[...lostCards, ...traced.map((f) => `${f} (next.config.mjs)`)].join(", ")}`);
  }
  {
    const bytes = (f) => fs.statSync(abs(f)).size;
    // İlk ekranın ön yüklenen dosyaları: İngilizce iki (Bodoni latin + Jost latin), Türkçe üç (+ Jost latin-ext). Ölçülen 30.11.2026: 71,1 / 87,8 KB. Gerileme bekçisi: 80 / 100 KB
    // (eski tek yüz kuralı 28,5 KB idi; iki aile sahibin kararı, docs/adr/0040 §3.2).
    // The first load's font bytes (ADR 0043 §3: English <= 90 KB, Turkish <= 130 KB). English fetches Bodoni latin, its italic and Jost
    // latin; Turkish adds the two latin-ext files. Measured 02.12.2026: 81.4 / 112.0 KB with the opsz-pinned files (126 KB before them).
    const file = (f) => (exists(f) ? bytes(f) : 1e9);
    const en = file("public/fonts/bodoni-moda-latin-v2.woff2") + file("public/fonts/bodoni-moda-latin-italic-v2.woff2") + file("public/fonts/jost-latin-v1.woff2");
    const tr = en + file("public/fonts/bodoni-moda-latin-ext-v2.woff2") + file("public/fonts/jost-latin-ext-v1.woff2");
    en <= 90 * 1024 && tr <= 130 * 1024 ? add(G2, "PASS", `ilk yükte yazı tipi: İngilizce ${(en / 1024).toFixed(1)} KB, Türkçe ${(tr / 1024).toFixed(1)} KB (bütçe 90 / 130 KB, ADR 0043 §3)`) : add(G2, "FAIL", `ilk yükte yazı tipi bütçeyi aşıyor: İngilizce ${(en / 1024).toFixed(1)} KB, Türkçe ${(tr / 1024).toFixed(1)} KB`);
  }
  exists("public/fonts/OFL-bodoni-moda.txt") && /SIL OPEN FONT LICENSE/i.test(read("public/fonts/OFL-bodoni-moda.txt")) && exists("public/fonts/OFL-jost.txt") && /SIL OPEN FONT LICENSE/i.test(read("public/fonts/OFL-jost.txt"))
    ? add(G2, "PASS", "public/fonts/OFL-bodoni-moda.txt ve OFL-jost.txt (SIL OFL 1.1) depoda") : add(G2, "FAIL", "Bodoni Moda ya da Jost OFL metni public/fonts altında yok");
  exists("public/fonts/OFL-inter.txt") && /Inter Project Authors/.test(read("public/fonts/OFL-inter.txt"))
    ? add(G2, "PASS", "public/fonts/OFL-inter.txt Inter lisansı (paylaşım kartının statik yazı tipi için)") : add(G2, "FAIL", "public/fonts/OFL-inter.txt yok ya da Inter OFL metnini taşımıyor (paylaşım kartı onu kullanır)");
  {
    const oldFaces = [...walk(abs("app"), [".tsx", ".ts", ".css"]), ...walk(abs("components"), [".tsx", ".ts"]), ...walk(abs("lib"), [".ts", ".tsx"]), ...walk(abs("remotion"), [".tsx", ".ts"])]
      .filter((f) => !/^remotion\//.test(rel(f)) && /Instrument (?:Sans|Serif)|Cabinet Grotesk|Inter Display|instrument-s(?:ans|erif)|cabinet-grotesk|inter-display/.test(stripComments(fs.readFileSync(f, "utf8")))).map(rel)
      .concat(exists("public/fonts") ? fs.readdirSync(abs("public/fonts")).filter((n) => /^(?:instrument|cabinet)/i.test(n)).map((n) => `public/fonts/${n}`) : []);
    oldFaces.length ? add(G2, "FAIL", `eski yazı tipi izi (docs/adr/0040: Bodoni Moda + Jost; Inter yalnız Remotion sahnelerinde): ${oldFaces.slice(0, 4).join(", ")}`) : add(G2, "PASS", "Instrument Sans/Serif, Cabinet Grotesk ve Inter Display izi kalmadı (kod, CSS, paylaşım kartı; Remotion hariç)");
  }

  // Syne (docs/adr/0014): yalnızca film bölüm sözcükleri, büyük harf, 400-800.
  {
    const face = /@font-face\s*\{[^}]*font-family:\s*['"]Syne['"][^}]*\}/.exec(c)?.[0] ?? "";
    face && /font-weight:\s*400\s+800/.test(face) && exists("public/fonts/syne-latin-v1.woff2") ? add(G2, "PASS", "@font-face 'Syne' tanımlı ve dosyası (syne-latin-v1.woff2) var") : add(G2, "FAIL", "'Syne' için @font-face ya da syne-latin-v1.woff2 eksik");
  }
  exists("public/fonts/OFL-syne.txt") && /SIL OPEN FONT LICENSE/i.test(read("public/fonts/OFL-syne.txt"))
    ? add(G2, "PASS", "Syne OFL metni public/fonts altında") : add(G2, "FAIL", "OFL-syne.txt yok ya da OFL metni içermiyor");
  // Cabinet Grotesk (ITF FFL v2.0) artık kullanılmıyor: dosyası git'te izlenmemeli (lisans herkese açık depoyu yasaklar), indirme betiği ve derleme kancaları gitmiş olmalı.
  {
    const tracked = spawnSync("git", ["ls-files", "--", "public/fonts"], { cwd: ROOT, encoding: "utf8" });
    const trackedCabinet = tracked.status === 0 ? tracked.stdout.split("\n").filter((l) => /cabinet/i.test(l)) : [];
    const scripts = JSON.stringify(readJSON("package.json").scripts);
    trackedCabinet.length ? add(G2, "FAIL", `Cabinet Grotesk dosyası git'te izleniyor (ITF FFL §02 herkese açık depoyu yasaklar): ${trackedCabinet.join(", ")}`)
      : !exists("scripts/fetch-fonts.mjs") && !/fetch-fonts|fonts:fetch/.test(scripts) && /cabinet-grotesk/.test(read(".gitignore"))
        ? add(G2, "PASS", "Cabinet Grotesk yok: dosya git'te değil, indirme betiği ve prebuild/predev kancaları kalktı (derleme artık ağdan yazı tipi çekmez), .gitignore kuralı bir kaza koruması olarak duruyor")
        : add(G2, "FAIL", "Cabinet Grotesk kalıntısı: scripts/fetch-fonts.mjs, fonts:fetch/prebuild/predev kancası ya da .gitignore kuralı eksik");
  }
  // Ön yükleme: yalnızca metin yüzü (Latin; Türkçede Türkçe dosya da). Syne ön yüklenmez.
  {
    const layout = read("app/[locale]/layout.tsx");
    // 02.12.2026 (ADR 0043 §3): one preload on a page that answers, the file the headline is drawn in. Jost follows the stylesheet and
    // swaps from its measured fallback; the Turkish headline has no letter outside the Latin subset, so it needs no second file either.
    // The Arabic page is the one exception and it is counted separately: its two faces are declared font-display: optional, which is
    // right for a right-to-left page (a face swapped in late moves a box's left edge) but means a face that does not arrive inside the
    // block period is never used at all - so that page was laid out in its own faces on some loads and in the fallbacks on others, two
    // of its sections 28 and 35 px apart (measured 02.12.2026). Preloading is what completes optional. This rule therefore asks: exactly
    // one preload for every page that is not Arabic, and it is the Bodoni file; the Arabic ones are exactly its own three faces and sit
    // inside the branch that only an Arabic page takes; Syne is never preloaded.
    const preloads = (layout.match(/preload\('\/fonts\/[^']+'/g) ?? []).map((m) => m.slice(m.indexOf("/fonts/")).replace(/'$/, ""));
    const arabicFaces = ["/fonts/amiri-arabic-v1.woff2", "/fonts/ibm-plex-sans-arabic-400-v1.woff2", "/fonts/ibm-plex-sans-arabic-500-v1.woff2"];
    const others = preloads.filter((p) => !arabicFaces.includes(p));
    const arabic = preloads.filter((p) => arabicFaces.includes(p));
    const arabicGuarded = arabic.length === 0 || (arabicFaces.every((f) => arabic.includes(f)) && new RegExp("if \\(locale === 'ar'\\) \\{[^}]*amiri-arabic-v1[^}]*ibm-plex-sans-arabic-400-v1[^}]*ibm-plex-sans-arabic-500-v1[^}]*\\}").test(layout));
    others.length === 1 && others[0] === "/fonts/bodoni-moda-latin-v2.woff2" && !/preload\('\/fonts\/syn/.test(layout) && arabicGuarded
      ? add(G2, "PASS", `ilk görünümde tek ön yükleme: başlığın çizildiği Bodoni latin v2 (ADR 0043 §3); Jost ve Syne ön yüklenmez${arabic.length ? "; Arapça sayfa kendi üç yüzünü ön yükler (font-display: optional'ın diğer yarısı)" : ""}`)
      : add(G2, "FAIL", `layout.tsx ön yüklemeleri kurala uymuyor: ${JSON.stringify(preloads)}`);
  }
  // 02.12.2026 (ADR 0043 §3): 800 is the weight the display face is drawn at, so a rule may ask for it on the display family (or through
  // --display-weight) and on Syne. It may still not be asked of the text face, which has no 800 cut on the page and would be synthesised.
  {
    // A @font-face DECLARES a weight; it does not ask for one, so the faces are taken out before the rules are read.
    const blocks = c.replace(/@font-face\s*\{[^}]*\}/g, "").match(/\{[^{}]*font-weight:\s*(?:700|800)\b[^{}]*\}/g) ?? [];
    const strays = blocks.filter((b) => !/var\(--font-wide\)|var\(--font-display\)|--display-weight/.test(b));
    strays.length ? add(G2, "FAIL", `700/800 ağırlık başlık yüzü (--font-display) ya da Syne olmayan kuralda: ${strays.length}`) : add(G2, "PASS", `700/800 ağırlık yalnızca başlık yüzü ve Syne kurallarında (${blocks.length} kural)`);
  }

  // Taş düğmeler (docs/adr/0040 §3.2): tek tarif (.btn, köşe --radius-button, 56 px, büyük harf .16em), birincil düğme mürekkep dolgu ve levhada ters; hap yalnız dil tetikleyicisinde.
  /--radius-pill:\s*999px/.test(c) ? add(G2, "PASS", "--radius-pill 999px") : add(G2, "FAIL", "--radius-pill: 999px tanımlı değil");
  /\.btn\s*\{[^}]*border-radius:\s*var\(--radius-button\)/.test(c) && /\.lang-trigger\s*\{[^}]*border-radius:\s*var\(--radius-pill\)/.test(c) ? add(G2, "PASS", ".btn taş köşeli (--radius-button); hap yalnız .lang-trigger") : add(G2, "FAIL", ".btn --radius-button değil ya da dil tetikleyicisi hap değil");
  /\.btn-primary\s*\{[^}]*background:\s*var\(--color-ink\)/.test(c) && /\.slab \.btn-primary\s*\{[^}]*background:\s*var\(--color-slab-ink\)/.test(c) && /\.btn\s*\{[^}]*text-transform:\s*uppercase/.test(c) ? add(G2, "PASS", "birincil düğme mürekkep dolgu, levhada ters; büyük harf .16em (docs/adr/0040 §3.2)") : add(G2, "FAIL", ".btn-primary mürekkep dolgu / levhada ters / büyük harf değil");

  // Mono etiketler: tek tarif. Büyük harf ve etiket aralığı CSS'te yalnızca bir yerde yazılır.
  // Syne headlines in capitals (.chapter-word, --font-wide) are not labels: they are left out of the recipe count.
  // The base .chapter-word rule sets the system face until Syne is near, so it does not carry var(--font-wide) itself: it is removed by name.
  const cLabels = c.replace(/\{[^{}]*var\(--font-wide\)[^{}]*\}/g, "{}").replace(/\.chapter-word\s*\{[^{}]*\}/g, "{}");
  const upper = (cLabels.match(/text-transform:\s*uppercase/g) ?? []).length, track = (c.match(/letter-spacing:\s*var\(--tracking-label\)/g) ?? []).length;
  const recipe = c.match(/((?:\.[\w-]+(?: \.[\w-]+)?,?\s*)+)\{[^}]*text-transform:\s*uppercase[^}]*\}/)?.[1] ?? "";
  const members = [".label", ".chip", ".badge", ".lang-trigger", ".lang-item .code"].filter((m) => recipe.includes(m));
  // Two places set capitals: the label recipe and the button (docs/adr/0040 §3.2: capitals at .16em); the label tracking token belongs to the recipe alone.
  const buttonUpper = /\.btn\s*\{[^}]*text-transform:\s*uppercase/.test(c) ? 1 : 0;
  upper === 1 + buttonUpper && track === 1 && members.length === 5
    ? add(G2, "PASS", "büyük harfli Jost etiket tek tarifte (.label .eyebrow .chip .badge .lang-trigger .lang-item .code); büyük harf bir de düğmede (.btn, .16em)")
    : add(G2, "FAIL", `etiket tarifi dağınık: text-transform:uppercase ${upper}x (beklenen ${1 + buttonUpper}: tarif + düğme), letter-spacing:var(--tracking-label) ${track}x, tarifte ${members.length}/5 sınıf`);
  /\.label,[^{]*\{[^}]*font-family:\s*var\(--font-ui\)/.test(c) ? add(G2, "PASS", "etiket tarifi arayüz yüzü (--font-ui, Jost 500; docs/adr/0040)") : add(G2, "FAIL", "etiket tarifi --font-ui kullanmıyor");

  // Marka paketi B1/v2 (brand/README.md): tek renk, eğriye çevrilmiş SVG, koddaki yollar paketle aynı.
  const brandFiles = ["brand/README.md", "brand/favicon.svg", "brand/monogram-b1-platin.svg", "brand/monogram-b1-obsidian.svg", "brand/monogram-b1-small-platin.svg", "brand/lockup-horizontal-platin.svg", "brand/lockup-stacked-platin.svg", "brand/wordmark-platin.svg"];
  const lostBrand = brandFiles.filter((f) => !exists(f));
  lostBrand.length ? add(G2, "FAIL", `marka dosyası yok: ${lostBrand.join(", ")}`) : add(G2, "PASS", "brand/ paketi (B1 monogram, yatay ve yığılmış kilit, wordmark, favicon) depoda");
  const brandSvgs = fs.existsSync(abs("brand")) ? fs.readdirSync(abs("brand")).filter((n) => n.endsWith(".svg") && n !== "construction-b1.svg") : [];
  const offBrand = brandSvgs.filter((n) => { const t = read(`brand/${n}`); return /gradient|filter|shadow|<text|font-family/i.test(t) || [...t.matchAll(/fill="(#[0-9a-fA-F]{6})"/g)].some((m) => !["#F4EEE3", "#1C1915"].includes(m[1].toUpperCase())); });
  offBrand.length ? add(G2, "FAIL", `logo dosyası tek renk/eğri kuralını bozuyor: ${offBrand.join(", ")}`) : add(G2, "PASS", `${brandSvgs.length} logo dosyası tek renk (platin ya da obsidian), eğri, gradyansız, canlı yazı tipsiz`);
  const bb = spawnSync(process.execPath, ["scripts/build-brand.mjs", "--check"], { cwd: ROOT, encoding: "utf8" });
  bb.status === 0 ? add(G2, "PASS", "lib/brand-paths.ts, app/icon.svg, apple-icon.png ve logo-512.png marka paketiyle aynı") : add(G2, "FAIL", `marka çıktıları eski: ${(bb.stdout + bb.stderr).trim().split("\n")[0]} (npm run brand:build)`);
  const logo = exists("components/ui/Logo.tsx") ? read("components/ui/Logo.tsx") : "", head = exists("components/layout/Header.tsx") ? read("components/layout/Header.tsx") : "", foot = exists("components/layout/Footer.tsx") ? read("components/layout/Footer.tsx") : "";
  /brand-paths/.test(logo) && /currentColor/.test(logo) && /<Logo\b/.test(head) && /<Logo\s+part="wordmark"/.test(foot) && !/Wordmark\b/.test(head + foot)
    ? add(G2, "PASS", "header B1 yatay kilidi, footer çizili wordmark; metinle yazılmış wordmark kalmadı") : add(G2, "FAIL", "Logo bileşeni brand-paths/currentColor kullanmıyor ya da header/footer çizili logoyu kullanmıyor");
  exists("app/apple-icon.png") && exists("public/brand/logo-512.png") && /logo-512\.png/.test(read("lib/jsonld.ts")) ? add(G2, "PASS", "apple-icon ve JSON-LD logosu raster (B1)") : add(G2, "FAIL", "apple-icon.png / JSON-LD logo-512.png eksik");
}

/* ───────── 3) next-intl TR/EN iskeleti ───────── */
const G3 = "3. next-intl iskeleti";
const base = exists("src/app") ? "src" : ".";
const sub = (p) => (base === "." ? p : `${base}/${p}`);
for (const f of ["i18n/routing.ts", "i18n/request.ts"]) {
  const p = sub(f); exists(p) ? add(G3, "PASS", p) : add(G3, "FAIL", `${p} yok`);
}
// Dil önekli yollar: next-intl'in createNavigation'ı (i18n/navigation.ts) YA DA projenin kendi yardımcısı. Proje ikincisini
// bilerek seçti: lib/i18n-paths.ts (withLocale/stripLocale), next-intl'in istemci çalışma zamanını tarayıcı paketinden uzak tutar.
const navHelper = first([sub("i18n/navigation.ts"), "lib/i18n-paths.ts"]);
navHelper && /withLocale|createNavigation/.test(read(navHelper))
  ? add(G3, "PASS", `${navHelper}: dil önekli yollar`)
  : add(G3, "FAIL", "dil önekli yol yardımcısı yok (i18n/navigation.ts ya da lib/i18n-paths.ts withLocale)");
const proxy = first([sub("proxy.ts"), "proxy.ts", sub("proxy.js"), "proxy.js"]);
const mw = first([sub("middleware.ts"), "middleware.ts", sub("middleware.js"), "middleware.js"]);
if (proxy) { const t = read(proxy); /create\w*Middleware/.test(t) && /routing/.test(t) ? add(G3, "PASS", `${proxy} next-intl createMiddleware(routing) (createIntlMiddleware adı dahil)`) : add(G3, "WARN", `${proxy} içinde createMiddleware(routing) görünmüyor`);
  /matcher/.test(t) ? add(G3, "PASS", "proxy matcher tanımlı") : add(G3, "WARN", "proxy matcher yok (_next, api, statik dosyalar hariç tutulmalı)"); }
else if (mw) add(G3, nextMajor >= 16 ? "WARN" : "INFO", `${mw} bulundu; Next 16'da dosya adı proxy.ts olmalı`);
else add(G3, "FAIL", "proxy.ts (Next 16) / middleware.ts bulunamadı");
const nc = first(["next.config.ts", "next.config.mjs", "next.config.js"]);
nc ? (/createNextIntlPlugin/.test(read(nc)) ? add(G3, "PASS", `${nc} createNextIntlPlugin kullanıyor`) : add(G3, "FAIL", `${nc} createNextIntlPlugin ile sarılmamış`)) : add(G3, "FAIL", "next.config.* yok");
const rt = sub("i18n/routing.ts");
if (exists(rt)) {
  const t = stripComments(read(rt)), m = t.match(/locales\s*:\s*\[([^\]]*)\]/);
  const locs = m ? [...m[1].matchAll(/["']([^"']+)["']/g)].map((x) => x[1]) : [];
  if (!locs.length) add(G3, "WARN", "routing.ts içinde locales okunamadı");
  else { const want7 = [...PUBLIC_LOCALES, "ja", "ru"], miss = want7.filter((l) => !locs.includes(l));
    miss.length ? add(G3, "FAIL", `locales: ${locs.join(", ")} (altyapı yedi yayın dilini ve uykudaki Japoncayı taşımalı, eksik: ${miss.join(", ")})`) : add(G3, "PASS", `locales: ${locs.join(", ")} (yedi dil yayında, Japonca uykuda; yalnızca yayın listesindekiler açık)`); }
  /defaultLocale/.test(t) ? add(G3, "PASS", "defaultLocale tanımlı") : add(G3, "FAIL", "defaultLocale yok");
}
// Yayın listesi (docs/adr/0006): üretimde yalnızca NEXT_PUBLIC_LAUNCHED_LOCALES (varsayılan en,tr,ar,de,fr,es,zh: ADR 0018) yayında; hreflang/sitemap/seçici bundan türer.
if (exists("i18n/launch.ts")) {
  const t = read("i18n/launch.ts");
  /NEXT_PUBLIC_LAUNCHED_LOCALES/.test(t) && /['"]en,tr,ar,de,fr,es,zh['"]/.test(t) ? add(G3, "PASS", "i18n/launch.ts: varsayılan yayın listesi en,tr,ar,de,fr,es,zh (NEXT_PUBLIC_LAUNCHED_LOCALES ile daralır ya da genişler)") : add(G3, "FAIL", "i18n/launch.ts: NEXT_PUBLIC_LAUNCHED_LOCALES / varsayılan 'en,tr,ar,de,fr,es,zh' bulunamadı");
  // Uykudaki dil (Japonca) geliştirmede de açılmaz; yalnızca NEXT_PUBLIC_PREVIEW_LOCALES=1 ile okunur.
  const openAll = stripComments(t).match(/const\s+OPEN_ALL\s*=\s*([^;]+);/)?.[1] ?? "";
  /NEXT_PUBLIC_PREVIEW_LOCALES/.test(openAll) && !/NODE_ENV/.test(openAll) ? add(G3, "PASS", "uykudaki dil yalnızca NEXT_PUBLIC_PREVIEW_LOCALES=1 ile açılır; geliştirme sunucusu da yalnızca yayın listesini gösterir") : add(G3, "FAIL", "i18n/launch.ts: OPEN_ALL geliştirmede (NODE_ENV) uykudaki dili açıyor; yalnızca PREVIEW anahtarı açmalı");
  const users = ["app/sitemap.ts", "lib/jsonld.ts", "components/layout/LanguageSwitcher.tsx"].filter((f) => exists(f) && !/launch|OPEN_LOCALES/.test(read(f)));
  users.length ? add(G3, "FAIL", `yayın listesini kullanmayan dosya (kapalı dil sızar): ${users.join(", ")}`) : add(G3, "PASS", "sitemap, JSON-LD ve dil seçici yalnızca yayındaki dilleri listeliyor");
} else add(G3, "FAIL", "i18n/launch.ts yok (hangi dillerin yayında olduğu tek yerden gelmeli)");
const lay = first([sub("app/[locale]/layout.tsx"), "app/[locale]/layout.tsx"]);
if (!lay) add(G3, "FAIL", "app/[locale]/layout.tsx yok");
else { const t = read(lay);
  /generateStaticParams/.test(t) ? add(G3, "PASS", "generateStaticParams var") : add(G3, "WARN", "generateStaticParams yok (statik üretim için gerekli)");
  /hasLocale|notFound/.test(t) ? add(G3, "PASS", "geçersiz locale için koruma var") : add(G3, "WARN", "geçersiz locale koruması (hasLocale/notFound) yok");
  /<html[^>]*lang=\{/.test(t) ? add(G3, "PASS", "<html lang={locale}>") : add(G3, "FAIL", "<html lang> locale'e bağlı değil");
  /\bdir=\{/.test(t) ? add(G3, "PASS", "<html dir={...}> dile bağlı (Arapça RTL)") : add(G3, "FAIL", "<html dir> dile bağlı değil (sabit 'ltr' olamaz: Arapça rtl ister)"); }
if (!first([sub("app/[locale]/page.tsx"), "app/[locale]/page.tsx"])) add(G3, "FAIL", "app/[locale]/page.tsx yok");
// mesaj dosyaları
const flat = (o, p = "", out = {}) => { for (const [k, v] of Object.entries(o)) typeof v === "object" && v ? flat(v, p + k + ".", out) : (out[p + k] = v); return out; };
let tr = null, en = null;
try { tr = flat(readJSON("messages/tr.json")); } catch (e) { add(G3, "FAIL", "messages/tr.json okunamadı: " + e.message); }
try { en = flat(readJSON("messages/en.json")); } catch (e) { add(G3, "FAIL", "messages/en.json okunamadı: " + e.message); }
if (tr && en) {
  const kt = new Set(Object.keys(tr)), ke = new Set(Object.keys(en));
  const mEn = [...kt].filter((k) => !ke.has(k)), mTr = [...ke].filter((k) => !kt.has(k));
  const empty = [...Object.entries(tr), ...Object.entries(en)].filter(([, v]) => typeof v === "string" && !v.trim()).map(([k]) => k);
  add(G3, mEn.length || mTr.length ? "FAIL" : "PASS", `mesaj anahtarı eşleşmesi: tr ${kt.size} / en ${ke.size}` + (mEn.length ? ` | en'de eksik: ${mEn.slice(0, 5).join(", ")}` : "") + (mTr.length ? ` | tr'de eksik: ${mTr.slice(0, 5).join(", ")}` : ""));
  if (empty.length) add(G3, "WARN", `boş çeviri: ${empty.slice(0, 5).join(", ")}`);
  // Taslak diller (de fr es ar ja) uykuda ve yayında değil: İngilizceden geri kalabilirler (eksik anahtar İngilizceden tamamlanır), ama fazlalık anahtar olmamalı.
  for (const l of ["de", "fr", "es", "ar", "ja", "ru"]) {
    if (!exists(`messages/${l}.json`)) { add(G3, "FAIL", `messages/${l}.json yok`); continue; }
    let m; try { m = flat(readJSON(`messages/${l}.json`)); } catch (e) { add(G3, "FAIL", `messages/${l}.json okunamadı: ${e.message}`); continue; }
    const missing = [...ke].filter((k) => !k.startsWith("Legal.") && !(k in m)), extra = Object.keys(m).filter((k) => !ke.has(k));
    add(G3, extra.length ? "FAIL" : "PASS", `messages/${l}.json (uykuda taslak): ${Object.keys(m).length} anahtar` + (missing.length ? ` | İngilizceden ${missing.length} anahtar geride (yayında İngilizceye düşer)` : "") + (extra.length ? ` | fazla: ${extra.slice(0, 4).join(", ")}` : ""));
  }
}
// koda gömülü Türkçe metin ve yasaklı sınıf taraması
const srcFiles = walk(abs(base === "." ? "app" : "src"), [".tsx", ".ts"]).concat(walk(abs("components"), [".tsx"]));
const hard = [], banned = {};
const BAN = { "italik": /\bitalic\b/, "ağırlık (Inter Display 300-500; yalnız font-light, font-normal ve font-medium)": /\bfont-(?:extralight|thin|semibold|bold|extrabold|black)\b/,
  "saf siyah/beyaz sınıfı (obsidian ve ink kullanın)": /\b(?:bg|text|border|decoration|ring|fill|stroke|from|to|via|outline|divide)-(?:white|black)(?:\/\d+)?\b/,
  "gölge": /\bshadow-(?:md|lg|xl|2xl)\b/, "tracking-tighter": /\btracking-tighter\b/,
  "fiziksel yön (RTL'de bozulur; start/end kullanın)": /(?<![\w-])(?:ml|mr|pl|pr)-(?!auto\b)[\w.[\]]+|(?<![\w-])(?:left|right)-(?:\d|\[|px|full|1\/2)|\btext-(?:left|right)\b|\brounded-[lr]-|\bborder-[lr](?:-|\b)|\bfloat-(?:left|right)\b|\borigin-(?:left|right)\b/,
  "renkli Tailwind paleti": /\b(?:bg|text|border|from|to|via|ring)-(?:cyan|teal|sky|blue|indigo|violet|purple|fuchsia|pink|emerald|green|lime)-\d{2,3}\b/ };
for (const f of srcFiles) {
  const lines = fs.readFileSync(f, "utf8").split("\n");
  lines.forEach((ln, i) => {
    if (/>[^<>{}]*[çğıöşüÇĞİÖŞÜ][^<>{}]*</.test(ln) && !/^\s*(\/\/|\*)/.test(ln)) hard.push(`${rel(f)}:${i + 1}`);
    for (const [name, re] of Object.entries(BAN)) if (re.test(ln)) (banned[name] ||= []).push(`${rel(f)}:${i + 1}`);
  });
}
hard.length ? add(G3, "WARN", `koda gömülü Türkçe metin (${hard.length} satır): ${hard.slice(0, 4).join(", ")}`) : add(G3, "PASS", "JSX içinde gömülü Türkçe metin bulunmadı");
for (const [n, l] of Object.entries(banned)) add("2. Tasarım tokenları (globals.css)", n.startsWith("fiziksel yön") || n.startsWith("saf siyah") ? "FAIL" : "WARN", `bileşenlerde ${n}: ${l.slice(0, 3).join(", ")}${l.length > 3 ? ` (+${l.length - 3})` : ""}`);

/* ───────── 4) Güvenlik ve depo hijyeni ───────── */
const G4 = "4. Güvenlik ve depo hijyeni";
const adr = walk(abs("docs"), [".md"]).filter((f) => /csp/i.test(f) || /Content-Security-Policy/i.test(fs.readFileSync(f, "utf8")));
adr.length ? add(G4, "PASS", `CSP kararı belgelenmiş: ${rel(adr[0])}`) : add(G4, "WARN", "CSP ADR yok (docs/adr/): nonce mı hash mi statik mi kararı Faz 2 çıktısıdır");
nc && /headers\s*\(/.test(read(nc)) ? add(G4, "PASS", "next.config güvenlik başlıkları için headers() kullanıyor") : add(G4, "INFO", "güvenlik başlıkları henüz tanımlı değil (Faz 7)");
// 17.10.2026 kararı (docs/adr/0024; 0001'in "Faz 7'ye kadar report-only"sinin yerine geçer): CSP varsayılan olarak ENFORCE; CSP_MODE=report-only geri alma anahtarı.
const cspFile = first(["lib/security/csp.ts", "src/lib/security/csp.ts"]);
if (cspFile) { const t = read(cspFile);
  /process\.env\.CSP_MODE === 'report-only' \? 'report-only' : 'enforce'/.test(t) && /Content-Security-Policy-Report-Only/.test(t) && /report-uri/.test(t)
    ? add(G4, "PASS", `${cspFile}: CSP varsayılan olarak ENFORCE (Content-Security-Policy), ihlaller report-uri ile toplanıyor; CSP_MODE=report-only geri alma anahtarı (docs/adr/0024)`)
    : add(G4, "FAIL", `${cspFile}: CSP varsayılan olarak enforce değil ya da CSP_MODE/report-uri bulunamadı (docs/adr/0024)`);
}
exists("app/api/csp-report/route.ts") ? add(G4, "PASS", "CSP rapor alıcısı var (app/api/csp-report)") : add(G4, "FAIL", "app/api/csp-report/route.ts yok");
exists(".gitignore") ? (/fonts|woff/i.test(read(".gitignore")) ? add(G4, "PASS", ".gitignore font dosyalarını dışlıyor") : add(G4, "WARN", ".gitignore'da font dosyaları (fonts/woff2) dışlanmıyor; Satoshi lisansı herkese açık dağıtımı yasaklar")) : add(G4, "WARN", ".gitignore yok");
exists(".env") && exists(".gitignore") && !/^\.env/m.test(read(".gitignore")) ? add(G4, "FAIL", ".env var ama .gitignore'da dışlanmamış") : add(G4, "PASS", ".env commit riski yok");
exists("CLAUDE.md") ? add(G4, "PASS", "CLAUDE.md kökte") : add(G4, "WARN", "CLAUDE.md kökte yok");
// Karar 2 (docs/adr/0006): $2.500 teklifi ve Lemon Squeezy kalktı.
{
  const hits = [];
  for (const dir of ["app", "components", "lib", "messages"]) for (const f of walk(abs(dir), [".ts", ".tsx", ".json"])) if (/lemon\s*squeezy|lemonsqueezy|lemon\.js/i.test(fs.readFileSync(f, "utf8"))) hits.push(rel(f));
  hits.length ? add(G4, "FAIL", `Lemon Squeezy izi kaldı (karar: ödeme katmanı kalktı): ${hits.slice(0, 4).join(", ")}`) : add(G4, "PASS", "Lemon Squeezy / ödeme katmanı yok");
}
// Briefing: Strategic Briefing API'si, Turnstile ve webhook anahtarları 30.11.2026'da formla silindi (ADR 0039); kontrolleri koduyla gitti.
// 2B-4 (docs/adr/0011): uzun KVKK/GDPR taslağı (yalnızca form açıkken gösterilirdi) 30.11.2026'da formla silindi (ADR 0039); kısa bildirimlerin kontrolleri G13'te.
// 2B-3 (docs/adr/0010): hız sınırı uyarısı, security.txt (teslim sözleşmesi, SMTP, Telegram, kopyalama düğmesi ve bütçe kapsam bloğu 30.11.2026'da formla silindi, ADR 0039).
{
  {
    const csp = exists("lib/security/csp.ts") ? read("lib/security/csp.ts") : "";
    /CSP_MODE[^=]*=\s*process\.env\.CSP_MODE === 'report-only' \? 'report-only' : 'enforce'/.test(csp) ? add(G4, "PASS", "uygulanan Content-Security-Policy (lib/security/csp.ts), CSP_MODE ile anında rapor kipine dönülebilir") : add(G4, "FAIL", "lib/security/csp.ts CSP_MODE kuralı yok");
    !/TURNSTILE|cloudflare/.test(csp) && /'frame-src': \["'none'"\]/.test(csp) ? add(G4, "PASS", "CSP üçüncü taraf adı taşımaz ve hiçbir şeyi çerçevelemez (Turnstile formla silindi, ADR 0039)") : add(G4, "FAIL", "lib/security/csp.ts hâlâ Turnstile/üçüncü taraf kökeni taşıyor ya da frame-src 'none' değil");
    const lacking = PUBLIC_LOCALES.filter((l) => { const m = readJSON(`messages/${l}.json`); return !(m.Studio?.founding && m.Studio?.foundingLabel); });
    lacking.length === 0 ? add(G4, "PASS", "kurucu cümlesi yedi dilde var (docs/adr/0031)") : add(G4, "FAIL", `kurucu cümlesi eksik: ${lacking.join(", ")}`);
  }
  // docs/adr/0032: mimari Ar-Ge numunesi (studio-site; fail-safe-queue 30.11.2026'da kurumsal katmanla silindi, ADR 0039). Rakamları ölçülmüştür (lib/metrics.ts), metinlerde yazılı rakam yoktur;
  // sitenin hiçbir metninde ölçülmemiş bir kare bütçesi ("14 ms") ya da kanıtsız sertifika/SLA iddiası bulunmaz; yedi dilde bir sayfa, site haritasında.
  {
    const loader = exists("lib/server/specimen.ts") ? read("lib/server/specimen.ts") : "";
    const sitemap = exists("app/sitemap.ts") ? read("app/sitemap.ts") : "";
    const route = exists("app/[locale]/specimens/[slug]/page.tsx") ? read("app/[locale]/specimens/[slug]/page.tsx") : "";
    const slugsSrc = exists("lib/specimens.ts") ? read("lib/specimens.ts") : "";
    /METRICS\.frameMedian/.test(loader) && /METRICS\.lighthousePerformance/.test(loader) && !/\b16[.,]7\b|\b16[.,]9\b/.test(loader) ? add(G4, "PASS", "numune: rakamlar lib/metrics.ts'den ölçülmüş, yükleyicide yazılı kare süresi yok") : add(G4, "FAIL", "lib/server/specimen.ts: rakamlar lib/metrics.ts'ten gelmiyor ya da yükleyicide yazılı kare süresi var");
    /SPECIMEN_SLUGS/.test(sitemap) && /robots:\s*\{\s*index:\s*true/.test(route) && /canonical/.test(route) && /languages/.test(route) && /'studio-site'/.test(slugsSrc) && !/fail-safe-queue'/.test(slugsSrc) ? add(G4, "PASS", "numune: sayfa site haritasında, canonical + hreflang'lı, indekslenebilir; lib/specimens.ts yalnız studio-site'ı tanır") : add(G4, "FAIL", "numune sayfası site haritasında/canonical/hreflang eksik ya da lib/specimens.ts silinmiş fail-safe-queue'yu hâlâ tanıyor");
    const strings = (o, out = []) => { for (const v of Object.values(o ?? {})) typeof v === "string" ? out.push(v) : strings(v, out); return out; };
    const UNMEASURED = /\b14\s?ms\b|14\s?毫秒|14\s?مللي|14\s?milisegundos/i;
    const UNBACKED = /SOC ?2|ISO ?27001|GDPR[- ](?:compliant|certified)|compliant with (?:the )?GDPR|DSGVO[- ]konform|\b99[.,]9\d?\s?%|\bSLA\s*(?:of|:)\s*\d|\buptime\s*(?:of|:)\s*\d|\bour clients?\b.{0,40}\b(?:saw|achieved|reduced|increased|reported)\b/i;
    const frame = [], claims = [];
    for (const l of PUBLIC_LOCALES) {
      const m = readJSON(`messages/${l}.json`);
      for (const text of strings(m)) if (UNMEASURED.test(text)) frame.push(`${l}: ${text.slice(0, 50)}`);
      for (const text of strings(m.Specimen)) if (UNBACKED.test(text)) claims.push(`${l}: ${text.slice(0, 50)}`);
    }
    frame.length === 0 ? add(G4, "PASS", "hiçbir dilde hiçbir metinde ölçülmemiş kare bütçesi ('14 ms') yok: ölçülen kare süresi 16,7 ms (60 Hz)") : add(G4, "FAIL", `ölçülmemiş kare bütçesi yazılmış: ${frame.slice(0, 3).join(" | ")}`);
    claims.length === 0 ? add(G4, "PASS", "numune metinlerinde sertifika, SLA, çalışma süresi ya da müşteri sonucu iddiası yok (yedi dil)") : add(G4, "FAIL", `numune metinlerinde kanıtsız iddia: ${claims.slice(0, 3).join(" | ")}`);
  }
  const rl = exists("lib/security/rate-limit.ts") ? read("lib/security/rate-limit.ts") : "";
  /NODE_ENV\s*===\s*['"]production['"]/.test(rl) && /UPSTASH_REDIS_REST_URL/.test(rl) && /console\.warn\(/.test(rl) ? add(G4, "PASS", "hız sınırı: üretimde Upstash yoksa örnek başına sayıldığı bir kez uyarılır") : add(G4, "FAIL", "lib/security/rate-limit.ts: üretimde Upstash yoksa uyarı yok");
  if (!exists("public/.well-known/security.txt")) add(G4, "FAIL", "public/.well-known/security.txt yok (RFC 9116)");
  else {
    const t = read("public/.well-known/security.txt"), exp = t.match(/^Expires:\s*(\S+)/m)?.[1], days = exp ? (new Date(exp).getTime() - Date.now()) / 86_400_000 : NaN;
    /^Contact:\s*mailto:contact@syncflow\.agency\s*$/m.test(t) && /^Canonical:\s*https:\/\/syncflow\.agency\/\.well-known\/security\.txt\s*$/m.test(t)
      ? add(G4, "PASS", "security.txt: Contact ve Canonical doğru") : add(G4, "FAIL", "security.txt: Contact (mailto:contact@syncflow.agency) ya da Canonical eksik/yanlış");
    days > 0 && days <= 366 ? add(G4, "PASS", `security.txt Expires ${exp} (${Math.round(days)} gün sonra; süresi dolmadan yenilenmeli)`) : add(G4, "FAIL", `security.txt Expires geçmişte ya da bir yıldan uzakta: ${exp} (RFC 9116)`);
  }
}
// 2B-2 (docs/adr/0009): vitrin üç sektöre kilitli (emlak, klinik, kurumsal hukuk; lojistik 30.11.2026'da silindi, ADR 0039); SaaS ve dil/erişim bölümü yok; sitede yedi dil iddiası yok.
{
  const show = exists("components/sections/Showcase.tsx") ? read("components/sections/Showcase.tsx") : "";
  // Prototype D3 (docs/adr/0040): the cards are the CARDS table of Showcase.tsx ({ slug, photo, sector, name }); the strip's { key, id } entries are gone.
  const keys = [...show.matchAll(/\{\s*slug:\s*['"](\w+)['"],\s*photo:/g)].map((m) => m[1]);
  keys.length === 3 && ["estate", "clinic", "law"].every((k) => keys.includes(k))
    ? add(G4, "PASS", "vitrin tam üç sektör: estate, clinic, law (kilitli)") : add(G4, "FAIL", `vitrin kartları ${keys.join(", ") || "okunamadı"}; yalnızca estate, clinic, law olmalı (ADR 0009; lojistik silindi, ADR 0039)`);
  const saas = [];
  for (const f of [...walk(abs("app"), [".tsx", ".ts"]), ...walk(abs("components"), [".tsx", ".ts"]), ...walk(abs("lib"), [".ts", ".tsx"]), ...walk(abs("remotion"), [".tsx", ".ts"])]) if (/saas/i.test(fs.readFileSync(f, "utf8"))) saas.push(rel(f));
  for (const l of PUBLIC_LOCALES) if (/saas/i.test(JSON.stringify(readJSON(`messages/${l}.json`)))) saas.push(`messages/${l}.json`);
  if (exists("public/media/clips")) for (const n of fs.readdirSync(abs("public/media/clips"))) if (/saas/i.test(n)) saas.push(`public/media/clips/${n}`);
  saas.length ? add(G4, "FAIL", `SaaS izi kaldı (sektör kilidi: emlak, klinik, kurumsal hukuk): ${saas.slice(0, 4).join(", ")}`) : add(G4, "PASS", "SaaS izi yok (kod, mesajlar, sahneler, videolar)");
  const claim = /seven languages|7 languages|every language it deserves|all seven|yedi dil|7 dil|her dilde|hak ettiği her dil/i, hitsLang = [];
  for (const l of PUBLIC_LOCALES) for (const [k, v] of Object.entries(flat(readJSON(`messages/${l}.json`)))) if (typeof v === "string" && claim.test(v)) hitsLang.push(`${l}:${k}`);
  const reachLeft = ["components/sections/Reach.tsx", "components/sections/ReachInteractive.tsx", "lib/reach.ts"].filter(exists);
  hitsLang.length || reachLeft.length ? add(G4, "FAIL", `yedi dil/küresel erişim iddiası kaldı: ${[...hitsLang, ...reachLeft].slice(0, 4).join(", ")}`) : add(G4, "PASS", "sitede yedi dil ya da küresel erişim iddiası yok (Reach bölümü kalktı)");
  /areaServed/.test(exists("lib/jsonld.ts") ? read("lib/jsonld.ts") : "") ? add(G4, "FAIL", "JSON-LD'de areaServed (\"Worldwide\") iddiası var") : add(G4, "PASS", "JSON-LD'de bölge iddiası yok");
}
// Karar 8 (docs/adr/0006): ölçülmemiş performans iddiası yayınlanmaz. Metinlerde yasaklı ifadeler + metrik kaynağı.
// 30.11.2026 (docs/adr/0040): "before and after" yasağı bir SONUÇ iddiası içindir; yöntemi anlatan cümle ("measured before and after, in writing",
// "the same tool, before and after": sahibin metni) serbesttir, bu yüzden "measured " ve "tool, " önündeki kullanım taranmaz.
{
  const BANNED = /locked\s*60|60\s*fps\s*locked|kilitli\s*60|120\s?hz|LCP\s*[<≤]\s*1[.,]2|TBT\s*[<≤]\s*50|INP\s*[<≤]\s*100|\bAV1\b|adaptive\s*bitrate|adaptif\s*bitrate|[+−-]\s*(?:212|38|64)\s*%|%\s*(?:212|38|64)\b|(?<!measured |tool, )before[- ]and[- ]after|before-after|önce-sonra|kusursuz|flawless|%\s*100\s*(?:güvenli|uyumlu)|100%\s*(?:secure|compliant)|\bgaranti(?:li|yoruz|dir)?\b/i;
  const hits = [];
  if (exists("messages")) for (const f of fs.readdirSync(abs("messages")).filter((n) => n.endsWith(".json"))) for (const [k, v] of Object.entries(flat(readJSON(`messages/${f}`)))) if (typeof v === "string" && BANNED.test(v)) hits.push(`${f}:${k}`);
  hits.length ? add(G4, "FAIL", `doğrulanmamış/yasak iddia (${hits.length}): ${hits.slice(0, 4).join(", ")}`) : add(G4, "PASS", "metinlerde doğrulanmamış iddia yok (kilitli 60 FPS, 120 Hz, LCP/TBT/INP eşikleri, AV1, örnek yüzdeler, önce-sonra)");
  if (exists("lib/metrics.ts")) {
    const t = read("lib/metrics.ts"), n = (t.match(/measuredAt\s*:/g) ?? []).length, s = (t.match(/source\s*:/g) ?? []).length, p = (t.match(/profile\s*:/g) ?? []).length;
    n > 0 && n === s && n === p ? add(G4, "PASS", `lib/metrics.ts: ${n} metrik, her birinde tarih, profil ve kaynak var`) : add(G4, "FAIL", `lib/metrics.ts: metriklerin tarih/profil/kaynak sayıları tutmuyor (${n}/${p}/${s})`);
  } else add(G4, "FAIL", "lib/metrics.ts yok (yayındaki sayıların tek kaynağı)");
}

/* ───────── 5) Sahne videoları (önceden render edilmiş, docs/adr/0003 ve 0006) ───────── */
const G5 = "5. Sahne videoları (önceden render edilmiş)";
// Dosya adları (sahne adı değil): 01.12.2026'dan beri (ADR 0041: medyanın içinde metin yok) tek yayın filmi sahibin teslim ettiği three.js
// monolitidir (monolith-5, hiçbir karede sözcük yok). Üç konsept site kaydı ve dikey sürümleri kurgusal firmaların sözcüklerini piksel olarak
// taşıdığından dosyalarıyla silindi; /media bir hafta önbelleklendiği için her değişen film yeni ad taşır (lib/clips.ts).
const CLIPS = ["monolith-5"];
const PORTRAIT_CLIPS = [];
const clipMissing = [];
for (const name of [...CLIPS, ...PORTRAIT_CLIPS]) for (const ext of ["mp4", "webm", "webp"]) {
  const p = `public/media/clips/${name}.${ext}`;
  if (!exists(p) || fs.statSync(abs(p)).size === 0) clipMissing.push(p);
}
clipMissing.length
  ? add(G5, "FAIL", `video dosyası eksik ya da boş (${clipMissing.length}): ${clipMissing.slice(0, 3).join(", ")}${clipMissing.length > 3 ? " ..." : ""}`, "teslim dosyalarını geri koy (yalın render yayına girmez, ADR 0038 bölüm 23)")
  : add(G5, "PASS", `${CLIPS.length} sahne + ${PORTRAIT_CLIPS.length} dikey sürüm × (mp4, webm, webp) = ${(CLIPS.length + PORTRAIT_CLIPS.length) * 3} dosya var`);
// 01.12.2026 (ADR 0041): klasörde monolith-5 dışında dosya yok, lib/clips.ts yalnız monolith'i eşler, /media/clips'e SceneVideo ve lib/clips.ts dışında
// kimse başvurmaz, OCR denetimi (scripts/media-text-check.mjs + scripts/ocr-windows.ps1) kapının adımı. Metin kuralı betikte sabit (ADR 0041); burada yalnız kablolama sınanır.
{
  const extra = exists("public/media/clips") ? fs.readdirSync(abs("public/media/clips")).filter((n) => !/^monolith-5\.(mp4|webm|webp)$/.test(n)) : [];
  const walk = (d) => fs.readdirSync(abs(d), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${d}/${e.name}`) : /\.(tsx?|mjs|css)$/.test(e.name) ? [`${d}/${e.name}`] : []));
  const refs = ["components", "app", "lib"].flatMap(walk).filter((f) => !/^lib\/clips\.ts$|SceneVideo\.tsx$/.test(f) && /media\/clips/.test(stripComments(read(f))));
  const wired = /SCENE_NAMES = \['monolith'\] as const/.test(stripComments(read("lib/clips.ts"))) && exists("scripts/media-text-check.mjs") && exists("scripts/ocr-windows.ps1") && /media-text-check\.mjs/.test(read("scripts/release-verify.mjs"));
  extra.length === 0 && refs.length === 0 && wired
    ? add(G5, "PASS", "medyada metin yok (ADR 0041): klasörde yalnız monolith-5 (altı konsept site kaydı silindi), lib/clips.ts yalnız monolith'i eşler, /media/clips'e başka başvuru yok, OCR denetimi kapının adımı")
    : add(G5, "FAIL", `ADR 0041 kuralı: fazla klip ${extra.join(", ") || "-"}; başvuru ${refs.join(", ") || "-"}; kablolama ${wired}`);
}
exists("components/media/SceneVideo.tsx") && !exists("components/remotion") ? add(G5, "PASS", "oynatıcı <video> tabanlı (SceneVideo); tarayıcıda Remotion yok") : add(G5, "FAIL", "components/media/SceneVideo.tsx yok ya da components/remotion hâlâ var");
if (exists("components/media/SceneVideo.tsx")) {
  const t = read("components/media/SceneVideo.tsx");
  /preload=["']none["']/.test(t) && /IntersectionObserver/.test(t) && /muted/.test(t) && /playsInline/.test(t)
    ? add(G5, "PASS", "videolar preload=none, sessiz, playsInline ve ekran dışında IntersectionObserver ile duruyor") : add(G5, "FAIL", "SceneVideo: preload=\"none\" / muted / playsInline / IntersectionObserver eksik");
}

/* ───────── 6) Hareket ve kaydırma (Faz 3, docs/adr/0004) ───────── */
const G6 = "6. Hareket ve kaydırma (Faz 3)";
// Lenis ve Motion ilk yüke girmemeli: kaynakta yalnızca import() ile kullanılabilirler (import type serbest).
const staticImport = /^\s*import\s+(?!type\b)[^;]*?\bfrom\s+['"](lenis|motion|framer-motion)(?:\/[^'"]*)?['"]/m;
const sideEffectImport = /^\s*import\s+['"](lenis|motion|framer-motion)(?:\/[^'"]*)?['"]/m;
const staticHits = [];
for (const dir of ["app", "components", "lib"]) for (const f of walk(abs(dir), [".ts", ".tsx"])) {
  const text = fs.readFileSync(f, "utf8");
  if (staticImport.test(text) || sideEffectImport.test(text)) staticHits.push(rel(f));
}
staticHits.length
  ? add(G6, "FAIL", `lenis/motion statik import edilmiş (ilk yüke girer): ${staticHits.join(", ")}`, "yalnızca import('lenis') / import('motion/mini') kullanın")
  : add(G6, "PASS", "lenis ve motion yalnızca dinamik import() ile kullanılıyor (ilk yüke giremez)");
for (const [file, re, what] of [
  ["lib/enhance/smooth-scroll.ts", /\(hover: hover\) and \(pointer: fine\)/, "yalnızca (hover: hover) and (pointer: fine)"],
  ["lib/enhance/smooth-scroll.ts", /prefers-reduced-motion/, "azaltılmış hareket"],
  ["lib/enhance/reveal.ts", /prefers-reduced-motion/, "azaltılmış hareket"],
]) exists(file) && re.test(read(file)) ? add(G6, "PASS", `${file}: ${what} kontrolü var`) : add(G6, "FAIL", `${file}: ${what} kontrolü yok`);
const css6 = exists("app/globals.css") ? stripComments(read("app/globals.css")) : "";
// 02.12.2026 (ADR 0043 §7 E1): the scene settles and the copy fades in; the HEADLINE has no entrance, because with a full-bleed scene it is
// the largest-contentful-paint element and an entrance would postpone the measurement. Both are inside prefers-reduced-motion: no-preference.
/@media\s*\(prefers-reduced-motion:\s*no-preference\)\s*\{[^@]*\.hero-img\s*\{[^}]*animation:\s*hero-settle/.test(css6) && /@media\s*\(prefers-reduced-motion:\s*no-preference\)\s*\{[^@]*animation:\s*hero-fade/.test(css6) && !/\.hero-line\s*\{[^}]*animation:/.test(css6)
  ? add(G6, "PASS", "hero girişi (sahnenin yerleşmesi, kopyanın gelişi; E1) yalnızca prefers-reduced-motion: no-preference altında; başlıkta giriş yok (LCP öğesi)")
  : add(G6, "FAIL", "hero giriş animasyonu (hero-settle / hero-fade) prefers-reduced-motion ile sınırlı değil ya da başlığa giriş eklenmiş (LCP)");
// Blueprint ışığı (docs/adr/0006): imleç ışığı ve manyetik düğme yalnızca ince işaretçide ve azaltılmış hareket yokken; halkalar azaltılmış harekette dolu kalır.
for (const [file, what] of [["lib/enhance/spotlight.ts", "imleç ışığı"], ["lib/enhance/magnetic.ts", "manyetik düğme"], ["lib/enhance/rings.ts", "Lighthouse halkaları"]]) {
  const t = exists(file) ? read(file) : "";
  /prefers-reduced-motion/.test(t) && (file.endsWith("rings.ts") || /\(hover: hover\) and \(pointer: fine\)/.test(t))
    ? add(G6, "PASS", `${file}: ${what} ${file.endsWith("rings.ts") ? "azaltılmış harekette kapalı" : "yalnızca ince işaretçide ve azaltılmış hareket yokken"}`)
    : add(G6, "FAIL", `${file}: ${what} için ${file.endsWith("rings.ts") ? "prefers-reduced-motion" : "(hover: hover) and (pointer: fine) ve prefers-reduced-motion"} kontrolü yok`);
}
// Border Beam yalnızca `rotate` ile döner (bileşik, boyama yok), azaltılmış harekette gizlenir ve en çok 3 tane olur (Blueprint: 60 FPS bütçesi).
{
  const spin = css6.match(/@keyframes\s+beam-spin\s*\{([^}]*\{[^}]*\}[^}]*)\}/);
  spin && /rotate\s*:/.test(spin[1]) && !/(?:^|[;{\s])(?:background|opacity|width|height|top|left|filter|box-shadow)\s*:/.test(spin[1])
    ? add(G6, "PASS", "Border Beam yalnızca rotate ile dönüyor (bileşik, yeniden boyama yok)") : add(G6, "FAIL", "@keyframes beam-spin yalnızca rotate animasyonlamıyor");
  /prefers-reduced-motion:\s*reduce\)\s*\{\s*\.beam-card\s+\.beam\s*\{\s*display:\s*none/.test(css6)
    ? add(G6, "PASS", "Border Beam azaltılmış harekette gizleniyor") : add(G6, "FAIL", "Border Beam azaltılmış harekette gizlenmiyor");
  let beams = 0;
  // Sınır animasyonlu öğedir (<span className="beam">), kart kabuğu değil: kurumsal iki sütun (docs/adr/0019) aynı kabuğu ışınsız kullanır.
  for (const dir of ["app", "components"]) for (const f of walk(abs(dir), [".tsx"])) beams += (fs.readFileSync(f, "utf8").match(/className="beam"/g) ?? []).length;
  beams <= 3 ? add(G6, "PASS", `animasyonlu Border Beam sayısı ${beams} (üst sınır 3)`) : add(G6, "FAIL", `animasyonlu Border Beam sayısı ${beams}: aynı anda en çok 3 olmalı (60 FPS bütçesi)`);
}
// Sürekli (infinite) CSS animasyonları ekran dışında durmalı: öğe data-pause-offscreen taşır, betik bunu IntersectionObserver ile işler.
{
  const infinite = [...css6.matchAll(/\.([\w-]+)\s*\{[^}]*animation:[^;}]*\binfinite\b/g)].map((m) => m[1]);
  const pauseRule = /\[data-pause-offscreen\]\[data-offscreen=['"]true['"]\]\s*\{[^}]*animation-play-state:\s*paused/.test(css6);
  const uiState = exists("lib/enhance/ui-state.ts") ? read("lib/enhance/ui-state.ts") : "";
  const pauseScript = /data-pause-offscreen/.test(uiState) && /IntersectionObserver/.test(uiState);
  const unmarked = [];
  for (const dir of ["app", "components"]) for (const f of walk(abs(dir), [".tsx"])) {
    const text = fs.readFileSync(f, "utf8");
    for (const cls of infinite) for (const m of text.matchAll(new RegExp(`<[^>]*className="[^"]*(?<![\\w-])${cls}(?![\\w-])[^"]*"[^>]*>`, "g"))) {
      if (!/data-pause-offscreen/.test(m[0])) unmarked.push(`${rel(f)} (.${cls})`);
    }
  }
  !pauseRule || !pauseScript
    ? add(G6, "FAIL", "ekran dışı animasyon duraklatma eksik (globals.css kuralı ya da lib/enhance/ui-state.ts IntersectionObserver)")
    : unmarked.length
      ? add(G6, "FAIL", `sürekli animasyonlu öğe data-pause-offscreen taşımıyor: ${unmarked.join(", ")}`)
      : add(G6, "PASS", `sürekli animasyonlar (${infinite.length ? infinite.map((c) => "." + c).join(", ") : "yok"}) ekran dışında IntersectionObserver ile duruyor`);
}
/(^|\})\s*\.mi\s*\{[^}]*(transform|opacity|visibility)/.test(css6)
  ? add(G6, "FAIL", ".mi kuralı kelimeyi başlangıçta gizliyor: JS yokken metin görünmez kalırdı (gizleme yalnızca .is-armed ile, betikle)")
  : add(G6, "PASS", "kelimeler başlangıçta gizlenmiyor (gizleme yalnızca betiğin eklediği .is-armed ile)");
// Ölçülen parça listesi (yalnızca --build sonrası): ilk yükte lenis ve motion yok mu, lazy parçaları kaç KB?
function bundleGate() {
  const manifest = ".next/server/app/[locale]/page_client-reference-manifest.js";
  if (!exists(manifest)) return add(G6, "WARN", "ilk yük parça listesi okunamadı (manifest yok)");
  const entry = read(manifest).match(/"entryJSFiles":\s*(\{[\s\S]*?\})\s*[,}]/);
  const initial = new Set();
  try { for (const list of Object.values(JSON.parse(entry[1]))) for (const f of list) initial.add(f); }
  catch { return add(G6, "WARN", "entryJSFiles ayrıştırılamadı"); }
  // docs/adr/0023: derleme sonrası betik giriş listelerini boşaltıp tek bir yükleyiciye taşır; ilk yük, yükleyicinin ilk boyamadan sonra başlattığı betiklerdir.
  const deferred = exists(".next/sf-defer.json") ? JSON.parse(read(".next/sf-defer.json")) : null;
  if (deferred) for (const f of deferred.loaded) initial.add(f);
  const dir = abs(".next/static/chunks");
  const chunks = fs.readdirSync(dir).filter((f) => f.endsWith(".js")).map((f) => {
    const buf = fs.readFileSync(path.join(dir, f));
    return { file: `static/chunks/${f}`, text: buf.toString("utf8"), gz: zlib.gzipSync(buf, { level: 9 }).length };
  });
  const isLenis = (t) => /lenis-smooth|lenis-stopped|lenisVersion/.test(t);
  const isMotion = (t) => /commitStyles/.test(t) && /\.animate\(/.test(t);
  const isEngine = (t) => /#version 300 es/.test(t);
  const engineInInitial = chunks.filter((c) => initial.has(c.file) && isEngine(c.text));
  const lazyEngine = chunks.filter((c) => isEngine(c.text) && !initial.has(c.file));
  engineInInitial.length ? add("8. Sinema katmanı (WebGL, film, dil geçişi)", "FAIL", `WebGL motoru ilk yük parçasında: ${engineInInitial.map((c) => c.file).join(", ")}`)
    : lazyEngine.length ? add("8. Sinema katmanı (WebGL, film, dil geçişi)", "PASS", `WebGL motoru ilk yükte değil, ayrı lazy parça${lazyEngine.length > 1 ? "lar (worker ve ana iş parçacığı yedeği; bir yolda yalnızca biri iner)" : ""}: ${lazyEngine.map((c) => (c.gz / 1024).toFixed(1)).join(" ve ")} KB gzip (shader dahil)`)
      : add("8. Sinema katmanı (WebGL, film, dil geçişi)", "WARN", "WebGL motoru parçası bulunamadı (shader metni işaretçisi değişmiş olabilir)");
  const isDialog = (t) => /bd-dialog/.test(t) && /showModal/.test(t);
  const dialogInInitial = chunks.filter((c) => initial.has(c.file) && isDialog(c.text));
  dialogInInitial.length ? add("11. Vaka incelemeleri, Stüdyo, simülatörler ve bayraklar", "FAIL", `inceleme diyaloğu ilk yük parçasında: ${dialogInInitial.map((c) => c.file).join(", ")}`) : add("11. Vaka incelemeleri, Stüdyo, simülatörler ve bayraklar", "PASS", "inceleme diyaloğunun kodu ilk yük parçalarında değil (ilk üzerine gelişte ya da tıklamada iner)");
  const leaked = chunks.filter((c) => initial.has(c.file) && (isLenis(c.text) || isMotion(c.text)));
  const lazyLenis = chunks.filter((c) => isLenis(c.text) && !initial.has(c.file));
  const lazyMotion = chunks.filter((c) => isMotion(c.text) && !initial.has(c.file));
  const kb = (list) => (list.reduce((sum, c) => sum + c.gz, 0) / 1024).toFixed(1);
  leaked.length
    ? add(G6, "FAIL", `mobil ilk yükte lenis/motion var: ${leaked.map((c) => c.file).join(", ")}`)
    : add(G6, "PASS", `ilk yük parçalarında (${initial.size} dosya) lenis ve motion yok`);
  lazyLenis.length && lazyMotion.length
    ? add(G6, "INFO", `lazy parçalar: lenis ${kb(lazyLenis)} KB, motion ${kb(lazyMotion)} KB (gzip). Lenis yalnızca masaüstünde, motion ilk etkileşimde iner`)
    : add(G6, "WARN", "lenis/motion lazy parçaları işaretçiyle bulunamadı (paket sürümü değişmiş olabilir): ilk yük denetimi geçersiz sayılmalı");
}

/* ───────── 8) Sinema katmanı (docs/adr/0014): ham WebGL2, scroll ile oynayan film, dil geçişi ───────── */
const G8 = "8. Sinema katmanı (WebGL, film, dil geçişi)";
{
  const need = ["components/cinema/CinemaStage.tsx", "lib/cinema/engine.ts", "lib/cinema/core.ts", "lib/cinema/worker.ts", "lib/cinema/protocol.ts", "lib/cinema/shaders.ts", "lib/cinema/state.ts", "lib/enhance/film.ts", "components/sections/Film.tsx"];
  const lost = need.filter((f) => !exists(f));
  if (lost.length) add(G8, "FAIL", `sinema dosyası yok: ${lost.join(", ")}`);
  else {
    // ADR 0021 §2: sayfa tarafı (engine.ts), çekirdek (core.ts, WebGL burada) ve worker (worker.ts) ayrı dosyalar; çekirdek kontrolleri ikisini birlikte okur.
    const stage = read("components/cinema/CinemaStage.tsx"), pageSide = read("lib/cinema/engine.ts"), core = read("lib/cinema/core.ts"), shaders = read("lib/cinema/shaders.ts");
    const engine = `${pageSide}
${core}`;
    // Motor ve shader'lar yalnızca dinamik import ile (ilk yüke girmez); state ve film.ts küçüktür ve serbesttir.
    const staticUse = [...walk(abs("app"), [".tsx", ".ts"]), ...walk(abs("components"), [".tsx", ".ts"]), ...walk(abs("lib"), [".ts", ".tsx"])]
      .filter((f) => !rel(f).startsWith("lib/cinema/") && /from\s+['"]@\/lib\/cinema\/(?:engine|core|worker|shaders)['"]/.test(read(rel(f)))).map(rel);
    staticUse.length ? add(G8, "FAIL", `motor/shader statik içe aktarılmış (ilk yüke girer): ${staticUse.join(", ")}`)
      : /import\(\s*['"]@\/lib\/cinema\/engine['"]\s*\)/.test(stage) ? add(G8, "PASS", "WebGL motoru yalnızca dinamik import() ile yükleniyor") : add(G8, "FAIL", "CinemaStage motoru import() ile yüklemiyor");
    // The capability check lives in lib/cinema/capable.ts (shared with the film section); the stage must call it.
    const gate = exists("lib/cinema/capable.ts") ? read("lib/cinema/capable.ts") : "";
    /cinemaCapable\(\)/.test(stage) && /prefers-reduced-motion/.test(gate) && /hover: hover\) and \(pointer: fine/.test(gate) && /saveData/.test(gate)
      ? add(G8, "PASS", "motor yalnızca ince işaretçili masaüstünde, azaltılmış hareket ve veri tasarrufu yokken başlıyor (lib/cinema/capable.ts)") : add(G8, "FAIL", "CinemaStage cinemaCapable() çağırmıyor ya da lib/cinema/capable.ts kapısı eksik (reduced-motion, ince işaretçi, saveData)");
    /getContext\(\s*['"]webgl2['"]/.test(engine) && /if \(!context\) return null/.test(engine) && /webglcontextlost/.test(engine)
      ? add(G8, "PASS", "WebGL2 yoksa ya da bağlam kaybolursa motor sessizce çekiliyor (CSS yedeği kalır)") : add(G8, "FAIL", "motorda WebGL2 yokluğu/bağlam kaybı koruması eksik");
    // ADR 0021 §2: motor varsayılan olarak worker + OffscreenCanvas'ta çalışır (context, shader derlemesi ve çizim ana iş parçacığı dışında);
    // worker başlamazsa aynı çekirdek ana iş parçacığında çalışır, CSP worker'a izin verir, çekirdek sayfaya/DOM'a dokunmaz.
    const workerCode = read("lib/cinema/worker.ts"), cspCode = read("lib/security/csp.ts");
    /new Worker\(new URL\('\.\/worker\.ts', import\.meta\.url\)/.test(pageSide) && /transferControlToOffscreen/.test(pageSide) && /startOnMainThread/.test(pageSide) && /import\('\.\/core'\)/.test(pageSide)
      && /runEngine/.test(workerCode) && /type: 'failed'/.test(workerCode) && /'worker-src': \["'self'", 'blob:'\]/.test(cspCode) && !/\b(?:window|document)\b/.test(core.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, ""))
      ? add(G8, "PASS", "motor worker + OffscreenCanvas'ta çalışır (context ve shader derlemesi ana iş parçacığında değil), başlamazsa ana iş parçacığı yedeği var, çekirdek window/document kullanmaz, CSP worker-src izinli") : add(G8, "FAIL", "worker yolu eksik (new Worker, transferControlToOffscreen, ana iş parçacığı yedeği, CSP worker-src ya da çekirdek window/document kullanıyor)");
    /clamp\(col,\s*vec3\(0\.109\d*,\s*0\.098\d*,\s*0\.082\d*\),\s*vec3\(0\.956\d*,\s*0\.933\d*,\s*0\.890\d*\)\)/.test(shaders)
      ? add(G8, "PASS", "POST shader çıktısı paletin (#1C1915 ... #F4EEE3, bölüm 22) içine kıstırılıyor: saf siyah/beyaz üretemez") : add(G8, "FAIL", "POST shader paletin içine kıstırmıyor (saf siyah/beyaz çıkabilir)");
    /document\.hidden/.test(engine) && /destroy\(\)/.test(engine) && /MIN_SCENE_SCALE/.test(engine) ? add(G8, "PASS", "motor sekme gizliyken durur, yavaş karede çözünürlüğü düşürür, çok yavaşsa kendini kapatır") : add(G8, "FAIL", "motorda sekme duraklatma ya da uyarlamalı kalite yok");
    const deps = { ...readJSON("package.json").dependencies, ...readJSON("package.json").devDependencies };
    const heavy = ["three", "@react-three/fiber", "@react-three/drei", "@react-three/postprocessing"].filter((d) => deps[d]);
    heavy.length ? add(G8, "WARN", `${heavy.join(", ")} projede: ilk yükten uzak tutun ve paket boyutu etkisini raporlayın (ADR 0014 ham WebGL2 seçti)`) : add(G8, "PASS", "three.js / React Three Fiber yok: motor ham WebGL2 (ADR 0014)");
    const posters = [0, 1, 2, 3].flatMap((i) => [`public/film/scene-${i}.webp`, `public/film/scene-${i}-portrait.webp`]).filter((f) => !exists(f));
    posters.length ? add(G8, "FAIL", `film posteri yok (WebGL'siz cihazların görüntüsü): ${posters.join(", ")} (scripts/render-posters.mjs üretir)`) : add(G8, "PASS", "film yedeği: dört sahne için yatay ve dikey poster var");
    /cinema-fallback/.test(read("app/globals.css")) && /prefers-reduced-motion/.test(read("app/globals.css")) ? add(G8, "PASS", "CSS yedeği (ışık + 35 mm gren) ve azaltılmış hareket kuralları var") : add(G8, "FAIL", "globals.css'te sinema yedeği ya da azaltılmış hareket kuralı yok");
    const cssText = read("app/globals.css");
    const sw = read("components/layout/LanguageSwitcher.tsx");
    /beginStaging/.test(sw) && /prefers-reduced-motion/.test(sw) && /cinema:glitch/.test(sw) && /lang-veil\[data-phase/.test(cssText) && /\.lang-veil\[data-phase='out'\]\s*\{\s*animation-duration/.test(cssText)
      ? add(G8, "PASS", "dil geçişi: kararma + glitch, hareket azaltmada yalnızca solma; perde React ağacı dışında (dil değişiminde silinmez)") : add(G8, "FAIL", "dil geçişi eksik (beginStaging, reduced-motion, cinema:glitch ya da perde kuralları)");
    /document\.documentElement\.dataset\.(?:cinema|langSwitch)\s*=/.test(engine) ? add(G8, "FAIL", "motor <html> niteliği yazıyor: React dil değişiminde <html> niteliklerini sıfırlar (tuvale yazın)") : add(G8, "PASS", "kalıcı durum <html> üzerinde değil (React dil değişiminde onu sıfırlar)");
  }
}

/* ───────── 9) Kök adres, Hero ve kimlik (docs/adr/0015, 0038 §16): kapı yok, tarayıcı diline göre kök, platin amblem ───────── */
const G9 = "9. Kök adres, Hero ve kimlik";
{
  const need = ["proxy.ts", "lib/market.ts", "lib/crawlers.ts", "lib/enhance/hero.ts", "lib/enhance/mask-frame.ts"];
  const lost = need.filter((f) => !exists(f));
  if (lost.length) add(G9, "FAIL", `kök adres/hero dosyası yok: ${lost.join(", ")}`);
  else {
    const code = (f) => stripComments(read(f));
    const proxy = code("proxy.ts"), page = code("app/[locale]/page.tsx"), crawlers = code("lib/crawlers.ts");
    const css = stripComments(read("app/globals.css"));
    // 1) Seçim yalnızca adreste: çerez ve tarayıcı depolaması yok (CLAUDE.md "i18n ve pazar").
    const storage = ["proxy.ts", "lib/market.ts", "lib/crawlers.ts"].filter((f) => /document\.cookie|localStorage|sessionStorage|indexedDB/.test(code(f)));
    storage.length ? add(G9, "FAIL", `çerez/depolama kullanımı: ${storage.join(", ")} (seçim yalnızca adreste)`) : add(G9, "PASS", "kök adres ve pazar çerez ve tarayıcı depolaması kullanmıyor: seçim adreste");
    // 2) Dil kapısı kaldırıldı (ADR 0038 §16): bileşen, CSS, metin ve sayfa işaretlemesinde izi kalmamalı.
    const gateTraces = [
      exists("components/gate/EntryGate.tsx") ? "components/gate/EntryGate.tsx" : null,
      /\.gate\b|gate-market|gate-lang|gate-title/.test(css) ? "app/globals.css" : null,
      /EntryGate|parseMarket/.test(page) ? "app/[locale]/page.tsx" : null,
      JSON.parse(read("messages/en.json")).Gate ? "messages/en.json" : null,
      /'Gate'/.test(code("app/[locale]/layout.tsx")) ? "app/[locale]/layout.tsx" : null,
    ].filter(Boolean);
    gateTraces.length ? add(G9, "FAIL", `dil kapısından iz kalmış: ${gateTraces.join(", ")} (ADR 0038 §16)`) : add(G9, "PASS", "dil kapısı yok: bileşen, CSS kuralı, Gate metinleri ve sayfa işaretlemesi temiz (ADR 0038 §16)");
    // 3) Kök adres tarayıcının dilinde yanıtlar; her yanıt dile göre değiştiğini söyler.
    /pathname === '\/'/.test(proxy) && /accept-language/.test(proxy) && /OPEN_LOCALES\.find/.test(proxy) && /Vary/.test(proxy)
      ? add(G9, "PASS", "kök adres Accept-Language'e göre yayındaki bir dile yönleniyor ve yanıt Vary: Accept-Language taşıyor (proxy.ts)")
      : add(G9, "FAIL", "kök adreste dil müzakeresi ya da Vary başlığı yok (proxy.ts)");
    // 4) Müzakerenin üç istisnası: bot, site içi gezinme, adreste zaten pazar olması.
    /isCrawler\(request\.headers\.get\('user-agent'\)\)/.test(proxy) && /sec-fetch-site'\) === 'same-origin'/.test(proxy) && /searchParams\.has\(MARKET_PARAM\)/.test(proxy)
      ? add(G9, "PASS", "yönlendirme botu, site içi gezinmeyi ve pazar taşıyan adresi atlıyor: kanonik /, x-default ve dil seçici bozulmuyor")
      : add(G9, "FAIL", "yönlendirmenin bot / site içi / pazar istisnaları eksik (SEO ve dil seçici kırılır)");
    // 5) Dil JS'siz de değiştirilebilir: footer her yayındaki dile düz bağlantı veriyor.
    /OPEN_LOCALES\.map/.test(code("components/layout/Footer.tsx")) && /hrefLang=\{LOCALE_LABELS\[code\]\.hreflang\}/.test(code("components/layout/Footer.tsx"))
      ? add(G9, "PASS", "footer her yayındaki dile hreflang'li düz bağlantı veriyor (kapı gittikten sonra JS'siz dil değişimi)")
      : add(G9, "FAIL", "footer dil bağlantıları eksik: JS'siz ziyaretçi dilini değiştiremez");
    // 6) Pazar beyaz listeli, yalnızca yayındaki diller.
    /parseMarket\(/.test(code("components/layout/LanguageSwitcher.tsx")) ? add(G9, "PASS", "pazar beyaz listeli (parseMarket)") : add(G9, "FAIL", "pazar parametresi beyaz listeyle doğrulanmıyor");
    /googlebot/i.test(crawlers) && !/lighthouse|pagespeed/i.test(crawlers) ? add(G9, "PASS", "bot listesi arama motorlarını tanıyor; Lighthouse bilerek listede değil (ölçtüğü şeyi görür)") : add(G9, "FAIL", "bot listesi eksik ya da Lighthouse/PageSpeed bota sayılıyor");
    // 7) Logo saf platin: şampanya, parlama ya da gölge yok (brand/README.md).
    const logoRule = /\.(?:hero-monogram|hero-wordmark|logo)\b[^{}]*\{[^{}]*(?:champagne|212\s+197\s+169|#d4c5a9|box-shadow|drop-shadow|gradient)[^{}]*\}/i.test(css);
    const logoJsx = [...walk(abs("components"), [".tsx"]), ...walk(abs("app"), [".tsx"])].filter((f) => /<Logo\b[^>]*champagne/.test(fs.readFileSync(f, "utf8"))).map(rel);
    logoRule || logoJsx.length ? add(G9, "FAIL", `logoya şampanya/parlama/gölge/gradyan verilmiş: ${logoJsx.join(", ") || "globals.css"}`) : add(G9, "PASS", "amblem ve wordmark yalnızca platin: logoda şampanya, parlama, gölge, gradyan yok");
    // 8) Hero: sabit sahne yalnızca yetenekli masaüstünde; maske çerçevesi JS'siz açık.
    // 02.12.2026 (ADR 0043): the hero is the scene itself, the whole first screen (100svh between 640 and 1000 px), with the scrim over it;
    // the drawing sheet of ADR 0042 is gone, and the parallax of the picture still lives inside @supports.
    /\.hero\s*\{[^}]*min-height:\s*clamp\(640px,\s*100svh,\s*1000px\)/.test(css) && /\.hero-veil\s*\{[^}]*linear-gradient/.test(css) && !/\.sheet-wrap|\.hero-stage|\.plate-cell/.test(css) && /@supports\s*\(animation-timeline:\s*scroll\(\)\)\s*\{[^@]*\.hero-photo picture,[^@]*animation:\s*hero-parallax/.test(css) ? add(G9, "PASS", "hero tam ekran sahne (100svh, 640-1000 px) ve perdesi var (ADR 0043): pafta/sabit sahne yok, parallax yalnız @supports animation-timeline içinde") : add(G9, "FAIL", "hero kuralı sinema değil: .hero min-height clamp(640px, 100svh, 1000px), .hero-veil gradyanı ya da @supports içindeki parallax eksik, ya da pafta kalıntısı var (ADR 0043)");
    /var\(--mf,\s*1\)/.test(css) && /prefers-reduced-motion/.test(code("lib/enhance/mask-frame.ts")) ? add(G9, "PASS", "maske çerçeveleri JS'siz ve azaltılmış harekette açık (var(--mf, 1))") : add(G9, "FAIL", "maske çerçevesi JS'siz gizli kalabilir ya da azaltılmış hareketi saymıyor");
    // 9) The hero starts in the first frame: nothing holds it back (an element that pauses off screen is the motion module's business).
    //    02.12.2026 (ADR 0043 §7 E1): the keyframes are the scene's settle and the copy's fade; the headline carries none.
    /@keyframes hero-settle/.test(css) && /@keyframes hero-fade/.test(css) && !/(?:html|:root)[^{]*animation-play-state:\s*paused/.test(css)
      ? add(G9, "PASS", "hero girişi ilk karede başlıyor (hero-settle, hero-fade): önünde bekletilecek katman yok (ADR 0038 §16, 0043)")
      : add(G9, "FAIL", "hero girişi hâlâ bir katmanı bekliyor (animation-play-state: paused) ya da hero-settle / hero-fade keyframe'leri yok");
    // 10) Film yedeği: motor çekilirse posterler yüklenir (ADR 0014 boşluğu).
    /CINEMA_OFF_EVENT/.test(code("lib/enhance/film.ts")) && /reportCinemaOff\(\)/.test(code("lib/cinema/engine.ts")) && /reportCinemaOff\(\)/.test(code("components/cinema/CinemaStage.tsx")) ? add(G9, "PASS", "motor başlamaz ya da kendini kapatırsa film posterlerini yükler (cinema:off)") : add(G9, "FAIL", "motor çekilince film posterleri yüklenmiyor (cinema:off bağlantısı eksik)");
  }
}

/* ───────── 10) Pazarlar (docs/adr/0016, 0018; fiyat katmanı 30.11.2026'da silindi, ADR 0039) ───────── */
const G10 = "10. Pazarlar (fiyat katmanı silindi, ADR 0039)";
{
  const need = ["lib/market.ts"];
  const lost = need.filter((f) => !exists(f));
  if (lost.length) add(G10, "FAIL", `dosya yok: ${lost.join(", ")}`);
  else {
    const code = (f) => stripComments(read(f));
    const market = code("lib/market.ts");
    // 1) Yedi pazar (ADR 0018). Fiyat satırları, basamaklar ve bütçe kodları (lib/pricing.ts, lib/briefing.ts, form, şema) 30.11.2026'da silindi (ADR 0039).
    const markets = [...(/MARKETS\s*=\s*\[([^\]]*)\]/.exec(market)?.[1] ?? "").matchAll(/'([a-z]+)'/g)].map((m) => m[1]);
    JSON.stringify(markets) === JSON.stringify(["us", "tr", "me", "dach", "fr", "wealth", "asia"]) ? add(G10, "PASS", `yedi pazar: ${markets.join(", ")}`) : add(G10, "FAIL", `pazar listesi değişmiş: ${markets.join(", ") || "okunamadı"}`);
    const priceFiles = ["lib/pricing.ts", "lib/briefing.ts", "components/sections/Briefing.tsx", "components/sections/BriefingSection.tsx", "lib/schemas/briefing.ts", "app/api/briefing/route.ts"].filter((f) => exists(f));
    priceFiles.length ? add(G10, "FAIL", `fiyat/form katmanı dosyası geri gelmiş: ${priceFiles.join(", ")}`) : add(G10, "PASS", "fiyat tabanı ve başvuru formu depoda yok (ADR 0039); hiçbir bayrak geri getirmez");
    // 5) Para birimi ve tutarlar yalnızca lib/pricing.ts'ten: çeviri dosyalarında tutar yok ("fiyat listesi yayınlanmaz").
    const amount = /(?:[$€₺]\s?\d|\d[\d.,]*\s?(?:USD|EUR|AED|TRY|TL|\$|€|₺))|\bAED\s?\d/;
    const withAmounts = PUBLIC_LOCALES.flatMap((l) => Object.entries((function flat(o, p = "", out = {}) { for (const [k, v] of Object.entries(o)) typeof v === "object" && v ? flat(v, `${p}${k}.`, out) : (out[`${p}${k}`] = v); return out; })(readJSON(`messages/${l}.json`))).filter(([, v]) => typeof v === "string" && amount.test(v)).map(([k]) => `${l}:${k}`));
    withAmounts.length ? add(G10, "FAIL", `çeviride sabit tutar var (fiyat yayınlanmaz): ${withAmounts.slice(0, 4).join(", ")}`) : add(G10, "PASS", "çeviri dosyalarında sabit tutar yok: site fiyat yayınlamaz");
    // 6) Her pazarın önerdiği dil yayındaki yedi dilden biridir ve her dil tam bir pazarın dilidir (bire bir; ADR 0018).
    const dl = Object.fromEntries([...(/MARKET_DEFAULT_LOCALE[^=]*=\s*\{([^}]*)\}/.exec(market)?.[1] ?? "").matchAll(/(\w+):\s*'(\w+)'/g)].map((m) => [m[1], m[2]]));
    const dlValues = Object.values(dl);
    markets.every((m) => dl[m] && PUBLIC_LOCALES.includes(dl[m])) && new Set(dlValues).size === PUBLIC_LOCALES.length && PUBLIC_LOCALES.every((l) => dlValues.includes(l)) ? add(G10, "PASS", `pazarların önerdiği diller yayındaki yedi dildir, bire bir (${markets.map((m) => `${m}: ${dl[m]}`).join(", ")})`) : add(G10, "FAIL", "MARKET_DEFAULT_LOCALE yayında olmayan bir dile işaret ediyor, bir dil birden çok pazarda ya da bir pazar eksik");
    // 7) Eski ?m=int bağlantıları hâlâ geçerli (dolar pazarı).
    /LEGACY[^=]*=\s*\{\s*int:\s*'us',\s*eu:\s*'dach'\s*\}/.test(market) ? add(G10, "PASS", "eski ?m=int ve ?m=eu bağlantıları geçerli kalır (dolar ve Almanca/euro pazarı)") : add(G10, "FAIL", "lib/market.ts LEGACY eşlemesi (int -> us, eu -> dach) yok");
  }
}

/* ───────── 11) Vaka incelemeleri, Stüdyo, simülatörler ve bayraklar (docs/adr/0020) ───────── */
const G11 = "11. Vaka incelemeleri, Stüdyo, simülatörler ve bayraklar";
{
  const need = [
    "lib/breakdown.ts", "lib/server/breakdown.ts", "app/api/breakdown/route.ts", "app/[locale]/showcase/[slug]/page.tsx", "app/[locale]/showcase/page.tsx",
    "components/sections/BreakdownView.tsx", "components/sections/BreakdownDialog.tsx", "components/sections/BreakdownHost.tsx", "components/sections/Studio.tsx",
    "components/ui/Flag.tsx", "app/flags.css", "scripts/build-flags.mjs", "docs/adr/0020-case-study-layer.md",
  ];
  const lost = need.filter((f) => !exists(f));
  if (lost.length) add(G11, "FAIL", `ADR 0020 dosyası yok: ${lost.join(", ")}`);
  else {
    const code = (f) => stripComments(read(f));
    const flatten = (o, p = "", out = {}) => { for (const [k, v] of Object.entries(o)) typeof v === "object" && v ? flatten(v, `${p}${k}.`, out) : (out[`${p}${k}`] = v); return out; };
    const SLUGS = ["estate", "clinic", "law"];

    // 1) Vaka incelemesi dört sektörle sınırlıdır (kilitli dörtlü) ve her sektörde 14 anahtar, her dilde var.
    const slugs = [...(/BREAKDOWN_SLUGS\s*=\s*\[([^\]]*)\]/.exec(code("lib/breakdown.ts"))?.[1] ?? "").matchAll(/'(\w+)'/g)].map((m) => m[1]);
    const cards = [...code("components/sections/Showcase.tsx").matchAll(/slug:\s*'(\w+)',\s*photo:/g)].map((m) => m[1]);
    JSON.stringify(slugs) === JSON.stringify(SLUGS) && JSON.stringify(cards) === JSON.stringify(SLUGS) ? add(G11, "PASS", "vaka incelemeleri vitrinin kilitli üçlüsüyle birebir aynı: estate, clinic, law") : add(G11, "FAIL", `inceleme sektörleri (${slugs.join(",")}) vitrin kartlarıyla (${cards.join(",")}) ya da kilitli üçlüyle uyuşmuyor`);
    const KEYS = ["scenario", "c1", "c2", "c3", "s1", "s2", "s3", "i1", "i2", "i3", "m1", "m2", "m3", "note"];
    const COMMON = ["kicker", "specimen", "briefLabel", "navLabel", "challengeTitle", "challengeLead", "solutionTitle", "solutionLead", "integrationTitle", "integrationLead", "integrationNote", "impactTitle", "impactLead", "measuredTitle", "measuredLead", "tilePerformance", "tileLcp", "tileCls", "tileAudit", "metricCaption", "roiTitle", "roiText", "roi1Title", "roi1", "roi2Title", "roi2", "roi3Title", "roi3", "baselineLabel", "howTitle", "howText", "howLink", "back", "metaTitle", "metaDescription"];
    const missing = [];
    for (const l of PUBLIC_LOCALES) { const b = readJSON(`messages/${l}.json`).Breakdown ?? {}; for (const slug of SLUGS) for (const k of KEYS) if (!b[slug]?.[k]) missing.push(`${l}:${slug}.${k}`); for (const k of COMMON) if (!b[k]) missing.push(`${l}:${k}`); }
    missing.length ? add(G11, "FAIL", `inceleme metni eksik (${missing.length}): ${missing.slice(0, 4).join(", ")}`) : add(G11, "PASS", `üç sektör × ${KEYS.length} metin ve ${COMMON.length} ortak metin, yedi dilde de var`);

    // 2) Dört başlık sırasıyla: Challenge, Architectural solution, Integration & security, Measured impact (ve numune etiketi). Dördüncü başlık "Measured impact & ROI" idi; ROI ölçülmemiş bir getiri sözüydü, 22.10.2026'da (ADR 0035, düzeltme turu) kalktı.
    const en = readJSON("messages/en.json").Breakdown;
    [en.challengeTitle, en.solutionTitle, en.integrationTitle, en.impactTitle].join("|") === "Challenge|Architectural solution|Integration & security|Measured impact" && /not client work/.test(en.specimen) ? add(G11, "PASS", "dört başlık istenen adlarla ve sırayla (dördüncüsü ROI'siz); her inceleme 'client work değildir' diyor") : add(G11, "FAIL", "dört başlık ya da numune ibaresi istenenle uyuşmuyor");
    const view = code("components/sections/BreakdownView.tsx"), loader = code("lib/server/breakdown.ts");
    /id="bd-impact"/.test(view) && /\bparts\.map/.test(view) && /impact\.tiles\.map/.test(view) ? add(G11, "PASS", "inceleme görünümü üç bölümü ve etki panelini sırayla çiziyor (sayfa ve diyalog aynı bileşeni kullanır)") : add(G11, "FAIL", "BreakdownView dört bölümü sırayla çizmiyor");

    // 3) İnceleme sayılarının tek kaynağı lib/metrics.ts; sektör metinlerinde ve simülatör metinlerinde rakam ya da yüzde yok.
    /METRICS\.lighthousePerformance\b/.test(loader) && /METRICS\.lcpDesktop\b/.test(loader) && /METRICS\.cls\b/.test(loader) && !/\b(?:97|96|570|0\.57)\b/.test(loader) ? add(G11, "PASS", "etki panelinin sayıları lib/metrics.ts'ten okunur; yükleyicide sabit rakam yok") : add(G11, "FAIL", "lib/server/breakdown.ts sayıları METRICS'ten okumuyor ya da sabit rakam taşıyor");
    const digits = [];
    for (const l of PUBLIC_LOCALES) { const m = readJSON(`messages/${l}.json`); for (const [k, v] of Object.entries(flatten({ Breakdown: Object.fromEntries(SLUGS.map((s) => [s, m.Breakdown[s]])) }))) if (typeof v === "string" && /\d/.test(v.replace(/AES-256(?:-GCM)?|HMAC-SHA256/g, ""))) digits.push(`${l}:${k}`); }
    digits.length ? add(G11, "FAIL", `sektör incelemesi metninde rakam var (ölçülmemiş sayı yayınlanmaz): ${digits.slice(0, 4).join(", ")}`) : add(G11, "PASS", "sektör inceleme metinlerinde rakam ya da yüzde yok (yalnızca AES-256 ve HMAC-SHA256 adları); ROI sonucu değil, ölçüm yöntemi anlatılır");
    // 17.10.2026 (docs/adr/0025): the ban covers every public section, and the compliance claims a studio cannot back (a legal status, a certification, an
    // availability percentage) are named: they are statements about law and contracts, not about code, and a buyer may rely on them.
    const FORBIDDEN = /zero[- ]latency|sıfır gecikme|photo-?real|fotogerçek|SOC ?2|ISO ?27001|certified partner|sertifikalı ortak|\bSLA\s*(?:of|:)\s*\d|\buptime\s*(?:of|:)\s*\d|\d\s?%\s*(?:uptime|ROI|faster|daha hızlı)|GDPR[- ](?:compliant|certified)|compliant with (?:the )?GDPR|DSGVO[- ]konform|conforme (?:au |al |con el )?(?:RGPD|GDPR)|符合\s?GDPR|GDPR\s?合规|\b99[.,]9\d?\s?%/i;
    const claims = [];
    // 27.11.2026 (docs/adr/0038 bölüm 24): üç yeni ad alanı (Process, Speed, Technical) da taranır — sayfadaki hiçbir metin bu taramanın dışında kalmaz.
    for (const l of PUBLIC_LOCALES) for (const [k, v] of Object.entries(flatten(readJSON(`messages/${l}.json`)))) if (/^(Breakdown|Studio|Closing|Hero|Showcase|Architecture|Process|Speed|Technical|Meta)\./.test(k) && typeof v === "string" && FORBIDDEN.test(v)) claims.push(`${l}:${k}`);
    claims.length ? add(G11, "FAIL", `yasak iddia (zero latency, fotogerçekçi, SLA, sertifika, GDPR uyumlu, çalışma süresi, yüzde ROI): ${claims.slice(0, 4).join(", ")}`) : add(G11, "PASS", "herkese açık bölümlerin metinlerinde 'zero latency', 'photorealistic', SLA, SOC 2 / ISO 27001, 'GDPR compliant', %99,9 çalışma süresi ya da yüzde ROI iddiası yok (docs/adr/0025)");
    // 24.11.2026 (docs/adr/0038 bölüm 12): estate filmi fotoğraf tabanlıdır ve gösterdiği yer İstanbul ya da Boğaz değildir; kart "Boğaz üstünde" derdi, artık "denize bakan" der.
    //     Vitrin kartı ve estate incelemesi yedi dilde hiçbir şehir, boğaz ya da semt adı anmaz (Arapça, Çince ve Japonca yazımlar da listede).
    const PLACE_WORDS = /Bosph|Bospor|Boğaz|Bogaz|Bósforo|Bosforo|البوسفور|博斯普鲁斯|ボスポラス|Istanbul|İstanbul|Estambul|إسطنبول|伊斯坦布尔|イスタンブール/i;
    const places = [];
    for (const l of PUBLIC_LOCALES) { const m = readJSON(`messages/${l}.json`); for (const [k, v] of Object.entries(flatten({ Showcase: { estate: m.Showcase?.estate ?? {} }, Breakdown: { estate: m.Breakdown?.estate ?? {} } }))) if (typeof v === "string" && PLACE_WORDS.test(v)) places.push(`${l}:${k}`); }
    places.length ? add(G11, "FAIL", `estate metni filmde görünmeyen bir yer adı anıyor (Boğaz, İstanbul ya da semt): ${places.slice(0, 4).join(", ")}`) : add(G11, "PASS", "estate kartı ve incelemesi yedi dilde yer adı anmaz: Boğaz, İstanbul ya da semt yok, film bunları göstermez (docs/adr/0038 bölüm 12)");

    // 4) Sağlık ve hukuk incelemeleri meslek reklam kurallarını söyler (müşteri adına uygulama sorumluluğu müşteridir).
    const clinic = en.clinic.note + en.clinic.c3;
    /no prices, discounts/.test(clinic) && /responsibility/.test(en.clinic.note) && /every word is the clinic/.test(en.clinic.note) && /responsibility/.test(en.law.note) && /no client is solicited/.test(en.law.note) ? add(G11, "PASS", "klinik ve hukuk incelemeleri meslek reklam kurallarını anıyor, uygulama sorumluluğunu müşteriye bırakıyor; fiyat, indirim, galeri ve hasta yorumu yok") : add(G11, "FAIL", "klinik ya da hukuk incelemesi reklam kuralı notunu taşımıyor");
    /Salesforce|SAP|Oracle/.test(en.integrationNote) && /no partnership or certification is implied/.test(en.integrationNote) && PUBLIC_LOCALES.every((l) => (readJSON(`messages/${l}.json`).Breakdown.integrationNote ?? "").length > 40) ? add(G11, "PASS", "Salesforce, SAP ve Oracle örnek hedef olarak anılıyor, 'ortaklık ya da sertifika ima edilmez' notu yedi dilde de var") : add(G11, "FAIL", "entegrasyon notu (ortaklık ima edilmez) eksik");

    // 5) API: iki parametre de beyaz listeli, kapalı dil 404, çıktı yankılanmaz; sayfa: bilinmeyen sektör 404; site haritası incelemeleri listeler.
    const api = code("app/api/breakdown/route.ts"), page = code("app/[locale]/showcase/[slug]/page.tsx"), sitemap = code("app/sitemap.ts");
    /isBreakdownSlug\(slug\)/.test(api) && /isOpenLocale\(locale\)/.test(api) && /status:\s*404/.test(api) && /no-store/.test(api) && /default-src 'none'/.test(api) ? add(G11, "PASS", "/api/breakdown iki parametreyi de beyaz listeden geçirir (sektör ve yayındaki dil), 404 verir, önbelleğe girmez ve kilitli CSP gönderir") : add(G11, "FAIL", "/api/breakdown beyaz liste, 404, no-store ya da kilitli CSP eksik");
    /isOpenLocale\(locale\)\s*\|\|\s*!isBreakdownSlug\(slug\)|!isOpenLocale\(locale\)\s*\|\|\s*!isBreakdownSlug\(slug\)/.test(page) && /notFound\(\)/.test(page) && /hrefLang|languages/.test(page) && /canonical/.test(page) ? add(G11, "PASS", "inceleme sayfası: yayında olmayan dil ve bilinmeyen sektör 404, canonical ve hreflang var") : add(G11, "FAIL", "inceleme sayfası geçersiz dil/sektör için 404 vermiyor ya da canonical/hreflang yok");
    /BREAKDOWN_SLUGS/.test(sitemap) && /OPEN_LOCALES/.test(sitemap) ? add(G11, "PASS", "site haritası her yayındaki dil için üç incelemeyi de listeliyor (yalnızca yayındaki diller)") : add(G11, "FAIL", "site haritası incelemeleri listelemiyor");
    // 5b) Lojistik numunesi (ADR 0019; 24.11.2026'da kurumsal katmanla kapatıldı, ADR 0038 bölüm 12) 30.11.2026'da silindi (ADR 0039): kodda, klipte ve eşlemede
    //     adı kalmaz, /showcase/logistics sabit 301 ile vitrine gider ve başlık üç sektör sayar (Showcase.titleThree, yedi dilde).
    const cfgSrc = read("next.config.mjs"), showSrc = code("components/sections/Showcase.tsx");
    const logisticsGone = !/logistics/.test(code("lib/breakdown.ts")) && !/logistics/.test(code("lib/clips.ts")) && !/logistics/.test(showSrc) && !/logistics/.test(code("components/layout/Footer.tsx")) && !exists("public/media/clips/logistics-2.mp4") && !exists("remotion/scenes/Logistics.tsx") && /source: '\/showcase\/logistics', destination: '\/#showcase', statusCode: 301/.test(cfgSrc) && /t\('titleThree'\)/.test(showSrc) && PUBLIC_LOCALES.every((l) => readJSON(`messages/${l}.json`).Showcase?.titleThree);
    logisticsGone ? add(G11, "PASS", "lojistik numunesi silindi (ADR 0039): kod, klip, sahne ve eşlemede adı yok; /showcase/logistics sabit 301 → vitrin; üç sektörlü başlık yedi dilde") : add(G11, "FAIL", "lojistik izi kalmış ya da /showcase/logistics 301 kuralı / Showcase.titleThree eksik");

    // 6) Diyalog: yerel <dialog>, Esc/Geri/arka plan, odak geri döner, Lenis durur; tıklama yakalama aşamasında alınır; kart bağlantısı gerçek <a href>.
    const dialog = code("components/sections/BreakdownDialog.tsx"), host = code("components/sections/BreakdownHost.tsx"), smooth = code("lib/enhance/smooth-scroll.ts"), showcase = code("components/sections/Showcase.tsx");
    /showModal\(\)/.test(dialog) && /popstate/.test(dialog) && /history\.pushState/.test(dialog) && /history\.back\(\)/.test(dialog) && /focus\(/.test(dialog) && /scroll:lock/.test(dialog) && /data-lenis-prevent/.test(dialog) ? add(G11, "PASS", "diyalog yerel <dialog>/showModal; Geri düğmesi ve Esc kapatır, adres inceleme sayfasına döner ve geri gelir, odak açana döner, Lenis durur") : add(G11, "FAIL", "BreakdownDialog showModal/popstate/pushState/focus/scroll:lock/data-lenis-prevent eksik");
    /addEventListener\('click',\s*open,\s*true\)/.test(host) && /stopPropagation\(\)/.test(host) && /metaKey/.test(host) && /import\('\.\/BreakdownDialog'\)/.test(host) ? add(G11, "PASS", "tıklama yakalama aşamasında alınır (Next Link'ten önce), değiştirici tuşlar bağlantının kendi davranışını korur, diyalog kodu ayrı parça (ilk yüke girmez)") : add(G11, "FAIL", "BreakdownHost tıklamayı yakalama aşamasında almıyor ya da diyaloğu dinamik import etmiyor");
    // 14.11.2026 (docs/adr/0037): the whole-card overlay used to be a second <a> with no text, which a reader view prints as an empty link "[](...)". It is now a plain
    // <span data-card-hit> (never an anchor) and BreakdownHost treats a click on it as a click on the card's one visible link, so the rule below asks for exactly that.
    /data-breakdown-link/.test(showcase) && /<span className="card-hit" data-card-hit="" aria-hidden="true"/.test(showcase) && !/<Link[^>]*className="card-hit"/.test(showcase) && /data-card-hit/.test(host) && /breakdownFor/.test(showcase) ? add(G11, "PASS", "her kart gerçek bir bağlantı (JS'siz de açılır) ve tüm kartı kaplayan, ekran okuyucudan gizli bir isabet alanı taşıyor (metinsiz ikinci bir <a> değil, düz <span>; tıklamayı BreakdownHost görünür bağlantıya yönlendirir)") : add(G11, "FAIL", "vitrin kartında inceleme bağlantısı ya da isabet alanı eksik, ya da isabet alanı metinsiz bir bağlantı");
    /scroll:lock/.test(smooth) ? add(G11, "PASS", "Lenis diyalog açıkken durur (scroll:lock)") : add(G11, "FAIL", "smooth-scroll.ts scroll:lock olayını dinlemiyor");

    // 7) Simülatörler (ADR 0020-0021) 30.11.2026'da kurumsal katmanla silindi (ADR 0039); kontrolleri koduyla gitti.

    // 8) Stüdyo: sayfadaki "nasıl yaptık" toleransları koddaki sabitlerle tutuyor (sabit değişirse metin eskir).
    const engine = `${read("lib/cinema/engine.ts")}
${read("lib/cinema/core.ts")}`, tokens = read("lib/motion/tokens.ts"), css = read("app/globals.css"), capable = read("lib/cinema/capable.ts");
    const checks = [
      [/devicePixelRatio\s*\|\|\s*1,\s*1\.25\)/.test(engine), "piksel oranı üst sınırı 1,25"],
      [/let sceneScale\s*=\s*0\.5/.test(engine) && /MIN_SCENE_SCALE\s*=\s*0\.3/.test(engine), "sahne geçişi %50'den %30'a"],
      [/frameCount % 90 === 0/.test(engine) && /avg > 0\.024/.test(engine), "90 karelik ortalama 24 ms'yi aşarsa geri çekilme"],
      [/powerPreference:\s*'high-performance'/.test(engine), "yüksek performanslı GPU isteği"],
      [/LENIS\s*=\s*\{\s*duration:\s*1\.2\s*\}/.test(tokens) && /EASE_LUX\s*=\s*\[0\.16,\s*1,\s*0\.3,\s*1\]/.test(tokens), "Lenis süresi 1,2 sn ve cubic-bezier(0.16, 1, 0.3, 1)"],
      [/scroll-padding-top:\s*88px/.test(css), "başlık payı 88 px"],
      [/\(hover: hover\) and \(pointer: fine\)/.test(read("lib/enhance/smooth-scroll.ts")) && /prefers-reduced-motion/.test(read("lib/enhance/smooth-scroll.ts")), "Lenis yalnızca ince işaretçide ve azaltılmış hareket yokken"],
      [/saveData/.test(capable) && /innerWidth >= 900/.test(capable), "sinema katmanı kapısı"],
    ];
    const enS = readJSON("messages/en.json").Studio, tolText = [enS.n1Tolerances, enS.n1s4, enS.n2Tolerances, enS.n3Tolerances, enS.n3s2].join(" ");
    const said = ["1.25", "50 %", "30 %", "24 ms", "90", "16.7 ms", "1.2 s", "0.16, 1, 0.3, 1", "88 px"].filter((t) => !tolText.includes(t));
    const stale = checks.filter(([ok]) => !ok).map(([, name]) => name);
    stale.length || said.length ? add(G11, "FAIL", `Stüdyo toleransları kodla tutmuyor${stale.length ? ` (kodda değişmiş: ${stale.join("; ")})` : ""}${said.length ? ` (metinde yok: ${said.join(", ")})` : ""}`) : add(G11, "PASS", "Stüdyo'daki toleranslar koddaki sabitlerle tutuyor: piksel oranı 1,25, sahne 0,5→0,3, 24 ms/90 kare, Lenis 1,2 sn ve eğrisi, 88 px, ince işaretçi");
    /METRICS\.frameMedian/.test(code("components/sections/Studio.tsx")) && /METRICS\.frameP99/.test(code("components/sections/Studio.tsx")) ? add(G11, "PASS", "Stüdyo'daki tek ölçüm (kare süresi) lib/metrics.ts'ten okunur, tarihi ve profiliyle") : add(G11, "FAIL", "Stüdyo kare süresini lib/metrics.ts'ten okumuyor");
    const studio = Object.entries(flatten(readJSON("messages/en.json").Studio)).map(([, v]) => v).join(" ");
    /Zero defects, as a method/.test(enS.p1Title) && /never a promise/.test(enS.p1Text) && !/guarantee|%\s*100|100\s*%|flawless|perfect/i.test(studio) && !/\bNDA\b/.test(enS.p2Text) && !/within 24 hours/i.test(studio) ? add(G11, "PASS", "Stüdyo 'sıfır hata'yı yöntem olarak anlatıyor, söz vermiyor; NDA ve yanıt süresi sözü vermiyor (docs/adr/0035); garanti/%100/kusursuz yok") : add(G11, "FAIL", "Stüdyo metni sıfır hatayı garanti gibi sunuyor ya da bir NDA / yanıt süresi sözü veriyor (docs/adr/0035)");

    // 9) Bayraklar: SVG (Windows'ta bayrak emojisi çizilmez), emoji yok, her dilin bir bayrağı var, kapı ve seçici kullanır; palette kalır.
    const regional = /[\u{1F1E6}-\u{1F1FF}]/u;
    const emoji = [...walk(abs("app"), [".ts", ".tsx", ".css"]), ...walk(abs("components"), [".tsx"]), ...walk(abs("lib"), [".ts", ".tsx"]), ...walk(abs("messages"), [".json"]), ...walk(abs("i18n"), [".ts"])].filter((f) => regional.test(fs.readFileSync(f, "utf8"))).map(rel);
    emoji.length ? add(G11, "FAIL", `bayrak emojisi var (Windows'ta iki harf olarak görünür; SVG kullanın): ${emoji.join(", ")}`) : add(G11, "PASS", "bayrak emojisi yok: bayraklar SVG resimli CSS arka planı (Windows'ta da aynı görünür)");
    const routing = read("i18n/routing.ts"), flagSrc = code("components/ui/Flag.tsx"), flagCss = read("app/flags.css");
    const flags = [...routing.matchAll(/flag:\s*'(\w+)'/g)].map((m) => m[1]);
    flags.length === 9 && ["us", "tr", "ae", "de", "fr", "es", "cn", "jp", "ru"].every((f) => flags.includes(f)) && ["us", "tr", "ae", "de", "fr", "es", "cn", "jp", "ru"].every((f) => flagCss.includes(`.flag[data-flag='${f}']`)) ? add(G11, "PASS", "her dilin bir bayrağı var (en us, tr tr, ar ae, de de, fr fr, es es, zh cn) ve hepsi app/flags.css'te çizili") : add(G11, "FAIL", "LOCALE_LABELS bayrakları ya da app/flags.css çizimleri eksik");
    /Flag/.test(code("components/layout/LanguageSwitcher.tsx")) && !/Flag/.test(code("components/layout/Footer.tsx")) && /hrefLang=\{LOCALE_LABELS\[code\]\.hreflang\}/.test(code("components/layout/Footer.tsx")) ? add(G11, "PASS", "bayrak yalnız dil seçicide; footer dilleri düz metin bağlantı olarak listeler (docs/adr/0040)") : add(G11, "FAIL", "bayrak seçicide yok ya da footer hâlâ bayrak çiziyor");
    /#(?:fff(?:fff)?|000(?:000)?)\b|%23(?:fff(?:fff)?|000(?:000)?)\b|\b(?:white|black)\b/i.test(flagCss + code("scripts/build-flags.mjs")) ? add(G11, "FAIL", "bayraklar saf siyah ya da beyaz taşıyor (beyaz = platin, siyah = grafit)") : add(G11, "PASS", "bayraklar paletin içinde: beyaz yerine platin, siyah yerine grafit");
    // Bayrak bir CSS arka planıdır (ADR 0021 §3): bileşen tek, boş bir öğe çizer (satır içi SVG = bayrak başına 3-7 düğüm ve her yazı tipi değişiminde yeniden stil), üretici ile CSS aynıdır.
    /<svg|<path|<rect|<circle|<polygon/.test(flagSrc) || !/data-flag=\{code\}/.test(flagSrc) ? add(G11, "FAIL", "Flag.tsx tek bir boş öğe çizmeli (data-flag); satır içi SVG DOM'u şişirir") : add(G11, "PASS", "Flag.tsx tek bir boş öğe çizer, resim app/flags.css'te (satır içi SVG yok)");
    const flagsCheck = spawnSync(process.execPath, ["scripts/build-flags.mjs", "--check"], { cwd: ROOT, encoding: "utf8" });
    flagsCheck.status === 0 ? add(G11, "PASS", "app/flags.css üreticisiyle (scripts/build-flags.mjs) aynı") : add(G11, "FAIL", "app/flags.css üreticisinden sapmış: npm run flags:build", (flagsCheck.stderr || flagsCheck.stdout || "").trim());

    // 10) Sahne videoları: tek film monolith-5 1920 × 1080 (bölüm 23; ADR 0041'den beri sektör kayıtları yok), posteri tembel <img>; şampanya dışında yeni renk yok.
    const webp = (f) => { const b = fs.readFileSync(abs(f)); const t = b.toString("ascii", 12, 16); return t === "VP8 " ? [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff] : t === "VP8L" ? [1 + (((b[22] & 0x3f) << 8) | b[21]), 1 + (((b[24] & 0x0f) << 10) | (b[23] << 2) | ((b[22] & 0xc0) >> 6))] : t === "VP8X" ? [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)] : [0, 0]; };
    const mp4 = (f) => { const b = fs.readFileSync(abs(f)); const at = b.indexOf("tkhd"); if (at < 0) return [0, 0]; const v = b[at + 4]; const o = at + (v === 1 ? 92 : 80); return [b.readUInt32BE(o) / 65536, b.readUInt32BE(o + 4) / 65536]; };
    const wrong = [];
    // ADR 0041 (01.12.2026): yalnız monolith-5 kaldı; boyut kapısı ona uygulanır (1920×1080).
    const CLIP_DIMS = { "monolith-5": [1920, 1080] };
    for (const [name, want] of Object.entries(CLIP_DIMS)) {
      for (const [f, size] of [[`public/media/clips/${name}.webp`, webp(`public/media/clips/${name}.webp`)], [`public/media/clips/${name}.mp4`, mp4(`public/media/clips/${name}.mp4`)]]) if (size[0] !== want[0] || size[1] !== want[1]) wrong.push(`${f} ${size.join("x")} (beklenen ${want.join("x")})`);
    }
    wrong.length ? add(G11, "FAIL", `klip ya da poster çözünürlüğü tutmuyor: ${wrong.slice(0, 4).join("; ")}`) : add(G11, "PASS", "monolith-5 1920×1080 (MP4 ve WebP başlıklarından okundu; ADR 0038 bölüm 23; ADR 0041'den beri tek film)");
    /SCALE\s*=\s*\{[^}]*estate:\s*1\.5[^}]*clinic:\s*1\.5[^}]*law:\s*1\.5/.test(read("scripts/render-film.mjs")) ? add(G11, "PASS", "render betiği üç sektör sahnesini --scale=1.5 ile işliyor (sahne koordinatları değişmeden)") : add(G11, "FAIL", "scripts/render-film.mjs sektör sahneleri için ölçek 1,5 taşımıyor");
    const sv = code("components/media/SceneVideo.tsx");
    /loading="lazy"/.test(sv) && !/\bposter=/.test(sv) ? add(G11, "PASS", "klip görüntüsü tembel <img> (video poster'ı sayfa yüklenirken indirilirdi); video preload=none") : add(G11, "FAIL", "SceneVideo hâlâ poster= kullanıyor ya da tembel <img> yok");
    // 27.11.2026 (docs/adr/0038 bölüm 23): tek yayın filmi (monolith-5) sahibin teslim ettiği adı taşır (lib/clips.ts eşler; logistics-2 30.11.2026'da silindi, ADR 0039; estate/clinic/law kayıtları ve dikey sürümleri 01.12.2026'da silindi, ADR 0041);
    //     aşılmış her ad depoda yoktur (bir haftalık /media önbelleği eski filmi gösterirdi).
    const clipsSrc = code("lib/clips.ts");
    const deliveredClips = [["monolith", "monolith-5"]];
    const superseded = ["estate", "clinic", "law", "monolith", "logistics", "logistics-2", "monolith-2", "estate-2", "clinic-2", "law-2", "monolith-3", "estate-3", "clinic-3", "law-3", "monolith-4", "estate-4", "clinic-4", "law-4", "estate-5", "clinic-5", "law-5", "estate-m-5", "clinic-m-5", "law-m-5"];
    const mapped =
      deliveredClips.every(([scene, file]) => new RegExp(`${scene}:\\s*'${file}'`).test(clipsSrc) && ["mp4", "webm", "webp"].every((e) => exists(`public/media/clips/${file}.${e}`))) &&
      superseded.every((name) => ["mp4", "webm", "webp"].every((e) => !exists(`public/media/clips/${name}.${e}`)));
    mapped && /clipSrc\(name, 'webp'\)/.test(sv) && /clipSrc\(name, 'mp4'\)/.test(sv) && /clipSrc\(name, 'webm'\)/.test(sv) && !/media\/clips\/\$\{name\}/.test(sv) ? add(G11, "PASS", "tek film (monolith-5) sahibin teslim ettiği dosyadan oynar; altı konsept site kaydı silindi (ADR 0041) (lib/clips.ts eşlemesi, SceneVideo clipSrc); aşılmış on sekiz ad depoda yok (ADR 0038 bölüm 12, 14, 15, 19, 21, 22, 23)") : add(G11, "FAIL", "klip eşlemesi eksik: lib/clips.ts estate -> estate-5, clinic -> clinic-5, law -> law-5, monolith -> monolith-5 -> logistics-2, SceneVideo clipSrc, yeni dosyalar var ve aşılmış adlar yok olmalı");
    // Kaynak kaydı: yayındaki filmlerin ne olduğu, dikey sürümler ve kullanımdan kalkan fotoğrafların adresi/fotoğrafçısı depoda durur (brief 24-27.11.2026).
    const mediaSources = exists("docs/media-sources.md") ? read("docs/media-sources.md") : "";
    ["monolith-5", "0041"].every((f) => mediaSources.includes(f)) && /estate-5[\s\S]*?silindi/.test(mediaSources) && /unsplash\.com\/photos\//.test(mediaSources) ? add(G11, "PASS", "docs/media-sources.md kalan filmi, silinen kayıtları (ADR 0041) ve kullanımdan kalkan fotoğraf kaynaklarını (adres ve fotoğrafçı) kayıt altında tutuyor") : add(G11, "FAIL", "docs/media-sources.md yok, yayındaki klipleri (-5 adları ve dikey -m-5 sürümleri) saymıyor ya da fotoğraf adresi taşımıyor");
  }
}

/* ───────── 12) Üretim performansı ve kurumsal kanıt (docs/adr/0021) ───────── */
const G12 = "12. Üretim performansı (kurumsal kanıt 30.11.2026'da silindi, ADR 0039)";
{
  const need = [
    "docs/adr/0021-production-performance-and-enterprise-proof.md", "lib/cv.ts", "lib/enhance/content-visibility.ts", "components/sections/AnchorPrime.tsx",
    "scripts/browser-flow.mjs", "scripts/perf-gate.mjs", "scripts/perf-budget.json",
  ];
  const lost = need.filter((f) => !exists(f));
  if (lost.length) add(G12, "FAIL", `ADR 0021 dosyası yok: ${lost.join(", ")}`);
  else {
    const code = (f) => stripComments(read(f));
    const css = read("app/globals.css");

    // 1) content-visibility: altı blok yakına gelene kadar atlanır; hero ve film atlanmaz; ölçülmüş yer tutucu boyut hatırlanır
    const cvRule = (css.match(/\.cv\s*\{[^}]*\}/) ?? [""])[0];
    /content-visibility:\s*auto/.test(cvRule) && /contain-intrinsic-block-size:\s*auto\b/.test(cvRule) && /\.cv\[data-cv-prime\]/.test(css) && /:has\(:target\)/.test(css)
      ? add(G12, "PASS", "film altındaki bloklar yakına gelene kadar atlanır: content-visibility: auto, hatırlanan boyut (contain-intrinsic-block-size: auto), çapa ve derin bağlantı için çizim kilidi")
      : add(G12, "FAIL", ".cv kuralı content-visibility: auto, contain-intrinsic-block-size: auto, .cv[data-cv-prime] ya da :has(:target) eksik");
    // Prototip D3 (docs/adr/0040): ana sayfa kısadır ve hiçbir bölümü atlamaz; uzun iki blok (Architecture, Studio) /teknik'tedir ve cv taşır. Hero, film, vitrin, kapanış ve footer taşımaz.
    const owners = [["components/sections/Architecture.tsx", "architecture"], ["components/sections/Studio.tsx", "studio"]];
    const missing = owners.filter(([f, name]) => !new RegExp(`className="[^"]*\\bcv cv-${name}\\b`).test(read(f))).map(([, name]) => name);
    const stray = ["components/sections/Hero.tsx", "components/sections/Film.tsx", "components/sections/Showcase.tsx", "components/sections/Closing.tsx", "components/layout/Footer.tsx"].filter((f) => /className="[^"]*\bcv\b/.test(read(f)));
    missing.length === 0 && stray.length === 0
      ? add(G12, "PASS", "/teknik'in iki uzun bloğu (Architecture, Studio) cv sınıfını taşır; ana sayfanın bölümleri, hero ve film taşımaz (ana sayfa kısa, docs/adr/0040)")
      : add(G12, "FAIL", `cv sınıfı eksik: ${missing.join(", ") || "-"}; cv taşımaması gereken: ${stray.join(", ") || "-"}`);
    const users = ["lib/enhance/smooth-scroll.ts", "components/sections/BreakdownDialog.tsx", "lib/enhance/content-visibility.ts", "components/sections/AnchorPrime.tsx"].filter((f) => !/holdLayoutBefore/.test(code(f)));
    users.length === 0 ? add(G12, "PASS", "her kaydırma yolu (Lenis, yerel çapa, diyalog bağlantısı, yumuşak gezinti) hedefin üstündeki bölümleri önce gerçek hale getirir (lib/cv.ts)") : add(G12, "FAIL", `holdLayoutBefore kullanmayan kaydırma yolu: ${users.join(", ")}`);
    // Suspense bölümleri akıtır ve gizli bloğa koyar: JS'siz ve tarayıcı olmayan okuyucu için içerik görünmez olur (ADR 0021 §7)
    !/Suspense/.test(code("app/[locale]/page.tsx")) ? add(G12, "PASS", "ana sayfa bölümleri Suspense ile sarılmaz: sayfa ilk yanıtta eksiksizdir (Suspense bölümleri gizli bloğa akıtıyordu)") : add(G12, "FAIL", "ana sayfada Suspense var: bölümler script ile açılan gizli bloklara akar");

    // 2) ilk ekran: hero başlığı maskelerinden ilk karede yükselir (ADR 0038 §16: önünde kapı yok), eklentiler dört görevde başlar, halkalar gözlemciyle kurulur
    const hero = read("components/sections/Hero.tsx");
    // 02.12.2026 (ADR 0043 §7 E1): the headline is two block lines in the first response and carries NO entrance at all, so the largest
    // contentful paint is the first frame. A mask, a gate layer or an animation on the lines would each postpone it.
    (hero.match(/className="hero-line"/g) ?? []).length === 2 && !/data-mask/.test(hero) && !/@keyframes hero-rise/.test(css) && !/\.gate/.test(css)
      ? add(G12, "PASS", "hero başlığı ilk yanıtta iki blok satırdır ve hiç animasyon taşımaz (maske yok, betik yok, kapı yok): ölçülen LCP ilk karedir")
      : add(G12, "FAIL", "hero başlığı ilk karede gelmiyor: iki .hero-line yok, data-mask ya da hero-rise kalmış, ya da önünde bir kapı katmanı var");
    const idx = code("lib/enhance/index.ts");
    /GROUPS/.test(idx) && /yieldToMain/.test(idx) && /scheduler\??\.yield|scheduler/.test(idx) && /initContentVisibility/.test(idx)
      ? add(G12, "PASS", "eklentiler tek görevde değil dört yield'li görevde başlar (TBT bir görevi 50 ms üstünden sayar)")
      : add(G12, "FAIL", "lib/enhance/index.ts eklentileri yield'li gruplarda başlatmıyor");
    !/host\.getBoundingClientRect\(\)\.top\s*</.test(code("lib/enhance/rings.ts")) && /armObserver/.test(code("lib/enhance/rings.ts"))
      ? add(G12, "PASS", "halkalar yüklemede geometri okumaz (atlanan bloğu çizdirirdi): gözlemciyle kurulur")
      : add(G12, "FAIL", "rings.ts yüklemede hâlâ getBoundingClientRect okuyor");
    !exists("components/sections/ShowcaseStrip.tsx") && !/use client|IntersectionObserver|useEffect/.test(code("components/sections/Showcase.tsx"))
      ? add(G12, "PASS", "vitrin sunucu bileşenidir: şerit, gözlemci ve istemci ölçümü yok (docs/adr/0040; ShowcaseStrip silindi)")
      : add(G12, "FAIL", "ShowcaseStrip hâlâ depoda ya da Showcase.tsx istemci kodu (use client / IntersectionObserver / useEffect) taşıyor");
    /useMemo/.test(code("components/i18n/ClientI18n.tsx"))
      ? add(G12, "PASS", "i18n bağlamı useMemo ile sabit (briefing ve fiyat biçimleyicisi 30.11.2026'da silindi, ADR 0039)")
      : add(G12, "FAIL", "ClientI18n memoization eksik");
    /built\s*\?/.test(code("components/layout/LanguageSwitcher.tsx")) && /aria-controls=\{built/.test(read("components/layout/LanguageSwitcher.tsx"))
      ? add(G12, "PASS", "dil menüsü ilk ilgide kurulur (kapalıyken inert ve görünmez, her dilde yazı tipi araması isterdi); tetikleyici olmayan menüyü göstermez")
      : add(G12, "FAIL", "dil menüsü hâlâ yüklemede çiziliyor");

    // 3-4) yerleşim kararlılığı (sağdan sola): medya çerçevesi ve kartlar overflow: clip. Simülatör boyu kontrolleri simülatörlerle silindi (ADR 0039).
    const clip = ["frame", "beam-card", "work-frame"].filter((c) => !new RegExp(`\\.${c}\\s*\\{[^}]*overflow:\\s*clip`).test(css));
    clip.length === 0 ? add(G12, "PASS", "medya çerçevesi ve onu taşıyan kartlar overflow: clip kullanır (kaydırma kapsayıcısı sağdan sola sayfada resim yakınlaştırmasını yerleşim kayması saydırıyordu)") : add(G12, "FAIL", `overflow: clip eksik: ${clip.join(", ")}`);

    // 5) kurumsal kanıt (lib/arch, tests/arch, docs/architecture, Sim.integration) 30.11.2026'da silindi (ADR 0039); kontrolleri koduyla gitti.

    // 6) QA: betikler ve bütçe
    const pkg = readJSON("package.json");
    ["qa:browser", "qa:browser:quick", "perf:gate", "flags:check"].every((n) => pkg.scripts?.[n]) && pkg.devDependencies?.["puppeteer-core"] && !pkg.dependencies?.["puppeteer-core"]
      ? add(G12, "PASS", "qa:browser, perf:gate, flags:check betikleri var; puppeteer-core yalnızca devDependency (tarayıcı indirmez, üretim paketine girmez)")
      : add(G12, "FAIL", "package.json betikleri ya da puppeteer-core devDependency eksik");
    const budget = readJSON("scripts/perf-budget.json");
    ["mobile", "desktop"].every((p) => ["dom", "layoutMs", "taskMs", "cls", "fcpMs"].every((k) => typeof budget[p]?.[k] === "number"))
      ? add(G12, "PASS", "perf bütçesi (mobil ve masaüstü) DOM, yerleşim, görev süresi, CLS ve ilk boyama için sayı taşır; npm run perf:gate -- --baseline eski yapıyla A/B kıyaslar")
      : add(G12, "FAIL", "scripts/perf-budget.json eksik bütçe");
  }
}

// Çerçeve ilk boyamadan sonra başlar (docs/adr/0023): derleme sonrası betik ve derlemeye bağlantısı.
{
  const script = exists("scripts/defer-framework.mjs") ? read("scripts/defer-framework.mjs") : "";
  const adapter = exists("scripts/sf-adapter.mjs") ? read("scripts/sf-adapter.mjs") : "";
  const config = read("next.config.mjs");
  // Vercel paketi `next build` İÇİNDE (dosya özetleri, statik kopya) yapar: dönüşüm bundan önce, adaptör kancasından çalışmalı, derleme sonrası betikten değil.
  /adapterPath\s*:[^\n]*sf-adapter\.mjs/.test(config) && /get onBuildComplete\s*\(/.test(adapter) && /NEXT_ADAPTER_PATH/.test(adapter) && /deferFramework\(/.test(adapter) && /DEFER_FRAMEWORK/.test(adapter)
    ? add(G12, "PASS", "next.config.mjs adapterPath ile scripts/sf-adapter.mjs'i bağlar: dönüşüm `next build` içinde, Vercel'in kendi adaptörü dosya özetlerini çıkarmadan ÖNCE çalışır, sonra Vercel adaptörüne (NEXT_ADAPTER_PATH) devredilir (docs/adr/0023 §4)")
    : add(G12, "FAIL", "next.config.mjs adapterPath sf-adapter.mjs'i göstermiyor ya da adaptör onBuildComplete alıcısı/devri eksik: derleme sonrası betik Vercel'de etkisizdir");
  /first-contentful-paint/.test(script) && /\(\?:immutable\\?\/\)\?chunks/.test(script) && /traceHashes/.test(script) && /class LayoutError/.test(script) && /--check/.test(script)
    ? add(G12, "PASS", "scripts/defer-framework.mjs: ilk boyamadan sonra başlatan yükleyici, düz ve Vercel (static/immutable) yerleşimi, düzenlenen bildirimin eski dosya özeti temizlenir, bilinmeyen düzende hiçbir şey yazılmaz (LayoutError)")
    : add(G12, "FAIL", "defer-framework.mjs yükleyici, immutable yerleşim, iz özeti temizliği ya da LayoutError eksik");
}

/* ───────── 13) Satışa hazır sürüm (docs/adr/0035): bayraklar, kodda e-posta yok, sözler yok ───────── */
const G13 = "13. Satışa hazır sürüm (ADR 0035)";
{
  const need = ["lib/contact.ts", "lib/site.ts", "lib/server/cta.ts", "components/sections/LegalNotice.tsx", "app/[locale]/page.tsx"];
  const lost = need.filter((f) => !exists(f));
  if (lost.length) add(G13, "FAIL", `dosya yok: ${lost.join(", ")}`);
  else {
    const code = (f) => stripComments(read(f));
    // 1-2) Sürüm bayrakları (lib/flags.ts), form bölümü ve /api/briefing 30.11.2026'da silindi (ADR 0039): depoda yoklar ve hiçbir bayrak geri getirmez.
    !exists("lib/flags.ts") && !exists("app/api/briefing/route.ts") && !exists("components/sections/BriefingSection.tsx") && !/BriefingSection|BRIEFING_ENABLED|SHOW_ENTERPRISE/.test(code("app/[locale]/page.tsx"))
      ? add(G13, "PASS", "sürüm bayrağı dosyası, form bölümü ve /api/briefing depoda yok (ADR 0039)")
      : add(G13, "FAIL", "lib/flags.ts, form bölümü ya da /api/briefing geri gelmiş");
    // 3) Kodda e-posta adresi yok: yorumlar dışında app, components, lib, i18n ve proxy.ts'te adres kalıbı geçmez; adres NEXT_PUBLIC_CONTACT_EMAIL'dan gelir.
    const address = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/;
    const files = [...walk(abs("app"), [".ts", ".tsx"]), ...walk(abs("components"), [".tsx", ".ts"]), ...walk(abs("lib"), [".ts", ".tsx"]), ...walk(abs("i18n"), [".ts"]), abs("proxy.ts")].filter((f) => fs.existsSync(f));
    const hardcoded = files.filter((f) => address.test(stripComments(fs.readFileSync(f, "utf8")))).map(rel);
    hardcoded.length === 0 && /NEXT_PUBLIC_CONTACT_EMAIL/.test(code("lib/site.ts")) ? add(G13, "PASS", "kodda e-posta adresi yazılı değil: tek iletişim adresi NEXT_PUBLIC_CONTACT_EMAIL'dan gelir, bağlantıları lib/contact.ts kurar")
      : add(G13, "FAIL", `kodda yazılı e-posta adresi var ya da lib/site.ts NEXT_PUBLIC_CONTACT_EMAIL'ı okumuyor: ${hardcoded.join(", ")}`);
    // 4) Çağrı bağlantıları: denetim çağrısının konusu ve gövdesi istendiği gibi; tek kodlayıcı lib/mailto.ts (satır sonları %0D%0A, RFC 6068) ve birim testi var.
    const contact = code("lib/contact.ts"), mailto = code("lib/mailto.ts");
    /en: \{ subject: 'Free site analysis request', body: 'Website URL:\\n\\nWhat matters most \(speed \/ SEO \/ mobile \/ redesign\):\\n' \}/.test(mailto) && /tr: \{ subject: 'Ücretsiz site analizi talebi', body: 'Site adresi:\\n\\nEn önemli konu \(hız \/ SEO \/ mobil \/ yeniden tasarım\):\\n' \}/.test(mailto) && /return locale === 'tr' \? AUDIT_TEXT\.tr : AUDIT_TEXT\.en/.test(mailto) && /auditText\(locale\)/.test(contact) && /replace\(\/\\r\\n\|\\r\|\\n\/g, '\\r\\n'\)/.test(mailto) && /buildMailto\(CONTACT_EMAIL/.test(contact) && ["en", "tr"].every((l) => (readJSON(`messages/${l}.json`).Contact?.auditCta ?? "").length > 0)
      ? add(G13, "PASS", "ücretsiz site analizi çağrısı: EN konu 'Free site analysis request', gövde 'Website URL:' ve 'What matters most (speed / SEO / mobile / redesign):'; TR konu 'Ücretsiz site analizi talebi', gövde 'Site adresi:' ve 'En önemli konu (hız / SEO / mobil / yeniden tasarım):' (sahip, 01.12.2026); kapalı diller İngilizce; EN ve TR etiketi var; bağlantıyı tek kodlayıcı kurar ve gövdenin satır sonları %0D%0A olur")
      : add(G13, "FAIL", "analiz çağrısının konusu, gövdesi, CRLF kodlaması ya da EN/TR etiketi eksik");
    exists("tests/delivery/mailto.test.mjs") && /\['lib', 'mailto'\]/.test(read("scripts/delivery-verify.mjs"))
      ? add(G13, "PASS", "mailto kodlayıcısının birim testi var ve `npm run delivery:verify` onu koşar (tam href, %0D%0A, yedi özel karakter, adres kodlaması)")
      : add(G13, "FAIL", "tests/delivery/mailto.test.mjs yok ya da delivery-verify onu koşmuyor");
    // 5) Tutamayacağımız söz yok: varsayılan sürümde görünen ad alanlarında NDA ve yanıt süresi sözü, ve kısa bildirimlerde yer tutucu yok (en, tr).
    const flat = (o, p = "", out = {}) => { for (const [k, v] of Object.entries(o)) typeof v === "object" && v ? flat(v, `${p}${k}.`, out) : (out[`${p}${k}`] = v); return out; };
    // "NDA" is matched case-sensitively: with /i it hits Turkish words ("...ında", "...ında") because JavaScript's \b does not know ı, ş, ğ.
    const promise = { test: (v) => /\bNDA\b/.test(v) || /within 24 hours|\b24 hours\b|24 saat|\binvoiced\b|faturalı/i.test(v) };
    const bad = [];
    for (const l of ["en", "tr"]) {
      for (const [k, v] of Object.entries(flat(readJSON(`messages/${l}.json`)))) {
        if (typeof v !== "string") continue;
        if (promise.test(v)) bad.push(`${l}:${k}`);
        if (/^(Notice|Contact)\./.test(k) && /\[[^\]]*\]|\bDraft\b|\blawyer\b|\bTODO\b|lorem/i.test(v)) bad.push(`${l}:${k} (yer tutucu ya da taslak izi)`);
      }
    }
    bad.length === 0 ? add(G13, "PASS", "EN ve TR'de hiçbir metinde NDA, 24 saat ve faturalı sözü yok (formun çipleri ve uzun taslak 30.11.2026'da silindi, ADR 0039); kısa bildirimlerde yer tutucu yok")
      : add(G13, "FAIL", `tutamayacağımız söz ya da taslak izi: ${bad.slice(0, 5).join(", ")}`);
    // 5b) Getiri sözü yok: EN ve TR metinlerinde "High-ROI", ROI, "Return on investment", "yatırım getirisi", "yüksek getirili" geçmez (ölçülmemiş getiri sözü; ADR 0035 düzeltme turu).
    const returnPromise = /high-ROI|\bROI\b|return on investment|yatırım getirisi|yüksek getirili|conversion (?:rate|increase|lift|uplift)|dönüşüm (?:oranı|artışı)/i;
    const returns = [];
    for (const l of ["en", "tr"]) for (const [k, v] of Object.entries(flat(readJSON(`messages/${l}.json`)))) if (typeof v === "string" && returnPromise.test(v)) returns.push(`${l}:${k}`);
    returns.length === 0 ? add(G13, "PASS", "EN ve TR metinlerinde getiri sözü yok (High-ROI, ROI, yatırım getirisi): vaka sayfasının dördüncü bölümü 'Measured impact' ve etkinin nasıl belirleneceğini anlatır, bir sonuç vaat etmez")
      : add(G13, "FAIL", `ölçülmemiş getiri sözü: ${returns.slice(0, 5).join(", ")}`);
    // 5c) Numune 01 'Reference architecture' diye etiketlenir ve ikinci olgu bir form adlandırmaz (form silindi, ADR 0039).
    const studioSrc = code("components/sections/Studio.tsx"), specimenSrc = code("lib/server/specimen.ts");
    ["en", "tr"].every((l) => { const m = readJSON(`messages/${l}.json`); return m.Studio?.f2TextNoForm && m.Specimen?.studioSite?.tagReference; }) && /t\('f2TextNoForm'\)/.test(studioSrc) && /t\('studioSite\.tagReference'\)/.test(specimenSrc)
      ? add(G13, "PASS", "Numune 01 'Reference architecture' (TR 'Referans mimari') diye etiketlenir ve ikinci olgu bot denetimi olan bir form adlandırmaz")
      : add(G13, "FAIL", "Numune 01 etiketi ya da formsuz ikinci olgu eksik");
    // 5d) İletişim adresi, e-posta çağrısının yanında düz metin olarak da görünür (mailto açmayan tarayıcı için): hero (form kapalıyken), footer ve vaka çağrısı.
    /select-all/.test(code("components/sections/Hero.tsx")) && /select-all/.test(code("components/layout/Footer.tsx")) && /data\.cta\.email/.test(code("components/sections/BreakdownView.tsx")) && /email: HAS_CONTACT \? CONTACT_EMAIL : ''/.test(code("lib/server/cta.ts"))
      ? add(G13, "PASS", "adres, e-posta çağrılarının yanında düz metin olarak da görünür (hero, footer, vaka çağrısı; kapanış bölümünde zaten vardı)")
      : add(G13, "FAIL", "iletişim adresi hero, footer ya da vaka çağrısında düz metin olarak görünmüyor");
    // 6) Tutar yazan tek yer (başvuru formu) 30.11.2026'da silindi (ADR 0039); sayfada tutar olmadığı G10'da ve sürüm hijyeni taramasında (smoke) sınanır.
  }
}

/* ───────── 14) Prototip D3: fotoğraflar, hareket, yazı tipleri, teklifin adı (docs/adr/0040) ───────── */
const G14 = "14. Prototip D3: fotoğraflar, hareket, yazı tipleri (ADR 0040)";
{
  const run = (args) => spawnSync(process.execPath, args, { cwd: ROOT, encoding: "utf8" });
  const code = (f) => stripComments(read(f));
  const photos = run(["scripts/build-photos.mjs", "--check"]);
  photos.status === 0 ? add(G14, "PASS", "fotoğraflar: lib/photos.ts bildirimi, lib/photo-credits.ts defteri, docs/IMAGE-CREDITS.md ve bayt bütçeleri tutuyor (build-photos --check)") : add(G14, "FAIL", "fotoğraf hattı sapmış: node scripts/build-photos.mjs --check", (photos.stdout + photos.stderr).trim().split("\n").slice(-3).join(" | "));
  const manifest = exists("lib/photos.ts") ? read("lib/photos.ts") : "";
  const published = exists("public/photos") ? fs.readdirSync(abs("public/photos")).filter((n) => /\.(?:avif|webp)$/.test(n)) : [];
  const orphan = published.filter((n) => !manifest.includes(`/photos/${n}`));
  orphan.length ? add(G14, "FAIL", `lisans defterinde olmayan görsel (public/photos altında, bildirimde yok): ${orphan.slice(0, 4).join(", ")}`) : add(G14, "PASS", `public/photos altındaki ${published.length} dosyanın hepsi lib/photos.ts bildiriminde (dolayısıyla defterde)`);
  const slots = [...new Set([...manifest.matchAll(/"slot":\s*"(S\d)"/g)].map((m) => m[1]))];
  const credits = exists("lib/photo-credits.ts") ? read("lib/photo-credits.ts") : "";
  const uncredited = slots.filter((s) => !new RegExp(`slot:\\s*'${s}'`).test(credits));
  uncredited.length ? add(G14, "FAIL", `defterde kaydı olmayan yuva: ${uncredited.join(", ")}`) : add(G14, "PASS", `yayınlanan ${slots.length} yuvanın her birinin defterde fotoğrafçı, kaynak ve lisans kaydı var`);
  const pal = run(["scripts/build-palette.mjs", "--check"]);
  pal.status === 0 ? add(G14, "PASS", "app/palette.css lib/palette.ts ile aynı (renklerin tek kaynağı)") : add(G14, "FAIL", "app/palette.css lib/palette.ts'ten sapmış: npm run palette:build");
  const home = code("app/[locale]/page.tsx"), layout = code("app/[locale]/layout.tsx"), teknik = exists("app/[locale]/teknik/page.tsx") ? code("app/[locale]/teknik/page.tsx") : "";
  !/CinemaStage|Experience|StickyCta|<Film|<Architecture|<Studio|<Speed/.test(home + layout) ? add(G14, "PASS", "ana sayfa ve yerleşim sinema katmanını, eklenti parçasını (Lenis, ışık, manyetik, film) ve teknik bölümleri taşımaz (brief §5)") : add(G14, "FAIL", "ana sayfa ya da yerleşim hâlâ sinema/eklenti/teknik bölüm taşıyor");
  /CinemaStage/.test(teknik) && /Experience/.test(teknik) && /<Film/.test(teknik) && /<Architecture/.test(teknik) && /<Studio/.test(teknik) && /<Speed/.test(teknik) ? add(G14, "PASS", "/teknik filmi, mimari kartları, Lighthouse kaydını, stüdyoyu, sinema katmanını ve eklentileri taşır (brief §8)") : add(G14, "FAIL", "app/[locale]/teknik/page.tsx eksik ya da film/mimari/hız/stüdyo/sinema/eklentileri taşımıyor");
  const homeSections = ["Hero", "Difference", "Showcase", "TechnicalSummary", "Process", "Closing"].map((n) => `components/sections/${n}.tsx`);
  // 02.12.2026 (ADR 0043): the sections are still server components and still import no animation library statically. The two client parts of
  // the cinema direction are mounted beside them (components/CinemaMotion.tsx and components/sections/HeroMedia.tsx), and both import()
  // what they need after the page has loaded, which is what keeps the first load free of them.
  const clientHome = homeSections.filter((f) => !exists(f) || /use client|from 'lenis'|from "lenis"|@\/lib\/enhance|from 'motion|from "motion|gsap|framer/.test(read(f)));
  clientHome.length ? add(G14, "FAIL", `ana sayfa bölümü eksik ya da istemci betiği/kütüphane taşıyor: ${clientHome.join(", ")}`) : add(G14, "PASS", "ana sayfanın bölümleri sunucu bileşenidir ve hiçbir hareket kütüphanesini statik içe aktarmaz (ADR 0043: hareket modülü ve hero videosu ayrı istemci parçalarıdır, yükten sonra import() ile gelir)");
  const c14 = stripComments(read("app/globals.css"));
  // 02.12.2026 (ADR 0043): the catalogue E1-E12. Everything a stylesheet carries stays behind prefers-reduced-motion: no-preference and,
  // where it is driven by scrolling, inside @supports; the module that adds the pointer ring, the counter and Lenis is loaded after the page.
  /@media\s*\(prefers-reduced-motion:\s*no-preference\)\s*\{[^@]*\.hero-img\s*\{[^}]*animation:\s*hero-settle/.test(c14) && /@supports\s*\(animation-timeline:\s*scroll\(\)\)/.test(c14) && /@supports\s*\(animation-timeline:\s*view\(\)\)\s*\{[^@]*\[data-enter\]\s*\{[^}]*animation-timeline:\s*view\(\)/.test(c14) && /animation:\s*marquee-run/.test(c14) && /animation:\s*frame-open/.test(c14)
    ? add(G14, "PASS", "hareket CSS ile (ADR 0043 E1-E12): hero yerleşmesi, marquee, kare açılışı, parallax, header ve bölüm girişleri yalnız prefers-reduced-motion: no-preference altında, kaydırma zaman çizelgeleri @supports içinde")
    : add(G14, "FAIL", "sinema hareket kuralları (hero-settle, marquee-run, frame-open, @supports animation-timeline scroll()/view(), [data-enter]) kapılarının içinde değil");
  /@view-transition\s*\{\s*navigation:\s*auto/.test(c14) ? add(G14, "PASS", "belgeler arası görünüm geçişi (M1) tanımlı, 350 ms") : add(G14, "FAIL", "@view-transition yok (M1)");
  /@media print\s*\{[^}]*\[data-enter\]/.test(c14) ? add(G14, "PASS", "yazdırmada her bölüm tam görünür (kaydırmaya bağlı girişler kapalı)") : add(G14, "FAIL", "print kuralı eksik: kaydırmaya bağlı girişler yazdırmada gizli kalır");
  const py = spawnSync("python", ["scripts/check-fonts.py"], { cwd: ROOT, encoding: "utf8" });
  py.error ? add(G14, "WARN", "python yok: scripts/check-fonts.py (glif denetimi) bu makinede koşmadı") : py.status === 0 ? add(G14, "PASS", "yazı tipi dosyaları glif denetiminden geçti (scripts/check-fonts.py)") : add(G14, "FAIL", "glif denetimi başarısız (scripts/check-fonts.py)", (py.stdout + py.stderr).trim().split("\n").slice(-3).join(" | "));
  const offerWords = [];
  for (const l of ["en", "tr"]) for (const [k, v] of Object.entries(flat(readJSON(`messages/${l}.json`)))) if (typeof v === "string" && /site audit|free audit|audit request|site denetimi|ücretsiz denetim/i.test(v)) offerWords.push(`${l}:${k}`);
  /subject: 'Free site analysis request'/.test(code("lib/mailto.ts")) && /subject: 'Ücretsiz site analizi talebi'/.test(code("lib/mailto.ts")) && offerWords.length === 0 ? add(G14, "PASS", "teklifin adı her yerde 'analysis' (posta konusu dahil); EN/TR metinlerde 'site audit' yok (brief §7b/2)") : add(G14, "FAIL", `'audit' kalıntısı: ${offerWords.slice(0, 4).join(", ") || "lib/mailto.ts konusu"}`);
}

/* ───────── 7) Build (isteğe bağlı) ───────── */
if (DO_BUILD) {
  // strict: a build that could not move the framework scripts behind the loader fails here (on Vercel it only warns and ships them eagerly).
  const r = spawnSync("npm", ["run", "build"], { cwd: ROOT, shell: true, encoding: "utf8", maxBuffer: 1 << 26, env: { ...process.env, DEFER_FRAMEWORK: "strict" } });
  const tail = ((r.stdout || "") + (r.stderr || "")).trim().split("\n").slice(-12).join("\n");
  add("7. Build", r.status === 0 ? "PASS" : "FAIL", r.status === 0 ? "npm run build başarılı" : "npm run build başarısız", tail);
  if (r.status === 0) {
    bundleGate();
    const check = spawnSync("node", ["scripts/defer-framework.mjs", "--check"], { cwd: ROOT, encoding: "utf8" });
    add(G12, check.status === 0 ? "PASS" : "FAIL", check.status === 0 ? "derleme çıktısı dönüştürülmüş: belge tek yükleyici ister, rotalar istemci parçası önyüklemez" : "derleme çıktısı dönüştürülmemiş (defer-framework --check düştü)", (check.stdout + check.stderr).trim());
  }
} else add("7. Build", "INFO", "build çalıştırılmadı (--build ile)");

/* ───────── Rapor ───────── */
results.sort((a, b) => a.group.localeCompare(b.group));
const color = process.stdout.isTTY && !process.env.NO_COLOR;
const C = { PASS: "\x1b[32m", WARN: "\x1b[33m", FAIL: "\x1b[31m", INFO: "\x1b[90m", R: "\x1b[0m" };
const sym = { PASS: "✔", WARN: "!", FAIL: "✖", INFO: "i" };
let g = ""; const cnt = { PASS: 0, WARN: 0, FAIL: 0, INFO: 0 };
console.log(`\nSyncFlow denetimi (Faz 2–5, 2B-1, 2B-2, 2B-3 ve 2B-4 kapısı: tokenlar, marka, i18n, TR/EN odak ve sektör kilidi, güvenlik ve briefing, sahne videoları, hareket, doğrulanmamış iddia yasağı)\nKök: ${ROOT}`);
for (const r of results) {
  if (r.group !== g) { g = r.group; console.log(`\n${g}`); }
  cnt[r.level]++;
  console.log(`  ${color ? C[r.level] : ""}${sym[r.level]}${color ? C.R : ""} ${r.msg}`);
  if (r.detail) console.log("      " + r.detail.split("\n").join("\n      "));
}
console.log(`\nÖzet: ${cnt.PASS} geçti, ${cnt.WARN} uyarı, ${cnt.FAIL} hata, ${cnt.INFO} bilgi`);
if (DO_JSON) fs.writeFileSync(abs("faz2-denetim.json"), JSON.stringify({ tarih: new Date().toISOString(), ozet: cnt, sonuclar: results }, null, 2));
process.exit(cnt.FAIL ? 1 : 0);
