import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';
import { getTranslations } from 'next-intl/server';
import { isOpenLocale } from '@/i18n/launch';
import { routing, type AppLocale } from '@/i18n/routing';
import { BRAND } from '@/lib/brand-paths';
import { PALETTE } from '@/lib/palette';
import { SITE_URL } from '@/lib/site';

/**
 * Social share card (1200x630): GET /og?locale=tr
 * Headline and subtitle for og:image / twitter:image (LinkedIn, Slack, X, iMessage, WhatsApp previews). Referenced from
 * generateMetadata with an explicit URL, so there is no redirect. The locale is whitelisted (public languages only); anything else falls back
 * to English. Prototype D3 (docs/adr/0040, owner's decision 01.12.2026): the card is the page's own look, the stone ground (lib/palette.ts),
 * the hero scene on the right (assets/og-s1.jpg, the right part of the generated S1 render, docs/adr/0042), the headline in Bodoni Moda with its accent word italic in the
 * accent colour, the subtitle and the domain in Jost. Three ways to draw it, by script (docs/adr/0026-share-cards-in-arabic-and-chinese.md):
 *  - English, Turkish, German, French, Spanish: satori on request, with the static Bodoni Moda 400 (upright and italic) and Jost 400 that
 *    scripts/build-og-latin-fonts.py cuts from the site's own font files.
 *  - Chinese: satori on request, the headline in a subset of Noto Sans SC (SIL OFL, scripts/build-og-fonts.py) that holds exactly the characters
 *    of the card's three strings; scripts/check-fonts.py fails if the copy needs one more.
 *  - Arabic: a PNG (assets/og-ar.png) rendered once by a browser (scripts/render-og-card-ar.mjs), because satori joins Arabic letters but does
 *    not reorder a right-to-left line, so a headline would come out mirrored. scripts/check-fonts.py fails if messages/ar.json changed since.
 *  - Japanese and Russian are not public and use the English card.
 * The response is cacheable for a year at the edge (the "v" query value is bumped when a card changes: v=4 since the Arabic and Chinese cards,
 * v=5 since the 22.11.2026 headline, v=6 since the D3 card of 01.12.2026, v=7 since the generated hero scene of 02.12.2026), and /og is rate limited in proxy.ts because rendering an image
 * costs real CPU. Fonts, the photograph and the Arabic PNG are read with fs; next.config.mjs lists them in outputFileTracingIncludes so
 * deployments ship them.
 */
export const runtime = 'nodejs';

const WIDTH = 1200;
const HEIGHT = 630;
const PHOTO_WIDTH = 720;
const LOGO_HEIGHT = 40;
const CACHE = 'public, max-age=86400, s-maxage=31536000, stale-while-revalidate=86400';

const asset = (name: string) => readFile(join(process.cwd(), 'assets', name));
let bodoni: Promise<Buffer> | undefined;
let bodoniItalic: Promise<Buffer> | undefined;
let jost: Promise<Buffer> | undefined;
let chinese: Promise<Buffer> | undefined;
let photo: Promise<Buffer> | undefined;
let arabicCard: Promise<Buffer> | undefined;

/** A palette colour with an alpha, for the gradients satori draws (it reads rgba(), not an eight-digit hex). */
function rgba(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

/**
 * The hero marks its accent words with asterisks (components/ui/AccentText.tsx). A line becomes its words, each told whether it is accented, so
 * the card can set them one by one: satori wraps a single text node but not a row of spans, so the words are the items of a wrapping row.
 * A Chinese line has no spaces and is kept in its marked and unmarked runs.
 */
function words(line: string, zh: boolean): { text: string; accent: boolean }[] {
  const out: { text: string; accent: boolean }[] = [];
  let accent = false;
  for (const part of line.split('*')) {
    const pieces = zh ? [part] : part.split(/\s+/);
    for (const text of pieces) if (text) out.push({ text, accent });
    accent = !accent;
  }
  return out;
}

export async function GET(request: Request) {
  const requested = new URL(request.url).searchParams.get('locale') ?? '';
  const locale: AppLocale = isOpenLocale(requested) ? requested : routing.defaultLocale;

  if (locale === 'ar') {
    arabicCard ??= asset('og-ar.png');
    return new Response(new Uint8Array(await arabicCard), { headers: { 'Content-Type': 'image/png', 'Cache-Control': CACHE } });
  }

  const zh = locale === 'zh';
  // Japanese and Russian (drafts, not public) and any other locale use the English card.
  const textLocale: AppLocale = ['en', 'tr', 'de', 'fr', 'es', 'zh'].includes(locale) ? locale : 'en';

  bodoni ??= asset('og-bodoni-moda-400.ttf');
  bodoniItalic ??= asset('og-bodoni-moda-400-italic.ttf');
  jost ??= asset('og-jost-400.ttf');
  photo ??= asset('og-s1.jpg');
  if (zh) chinese ??= asset('og-noto-sans-sc-700.otf');
  const [meta, hero, bodoniData, bodoniItalicData, jostData, photoData, chineseData] = await Promise.all([
    getTranslations({ locale: textLocale, namespace: 'Meta' }),
    getTranslations({ locale: textLocale, namespace: 'Hero' }),
    bodoni,
    bodoniItalic,
    jost,
    photo,
    zh ? chinese : undefined,
  ]);

  const lockup = BRAND.lockupHorizontal;
  // The headline: Bodoni Moda at 96 px, tight; Han characters sit on a square grid and want more leading and no tracking.
  const headlineSize = 96;
  const leading = zh ? 1.18 : 1.02;
  const tracking = zh ? 0 : -1;
  const wordGap = zh ? 0 : Math.round(headlineSize * 0.26);
  const headline = (text: string, key: string) => {
    const items = words(text, zh);
    return (
      <div key={key} style={{ display: 'flex', flexWrap: 'wrap', fontSize: headlineSize, lineHeight: leading, letterSpacing: tracking }}>
        {items.map((word, i) => (
          <span
            key={i}
            style={{
              marginRight: i < items.length - 1 ? wordGap : 0,
              fontStyle: word.accent && !zh ? 'italic' : 'normal',
              color: word.accent ? PALETTE.accent : PALETTE.ink,
            }}
          >
            {word.text}
          </span>
        ))}
      </div>
    );
  };

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          position: 'relative',
          display: 'flex',
          background: PALETTE.ground,
          color: PALETTE.ink,
          fontFamily: zh ? 'Noto Sans SC' : 'Bodoni Moda',
        }}
      >
        {/* The photograph on the right, fading into the stone ground where the headline runs over it. (satori draws this JSX into a PNG:
            a plain <img> is the element it knows; next/image has no place here, and the picture is decorative in the card.) */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          alt=""
          src={`data:image/jpeg;base64,${photoData.toString('base64')}`}
          width={PHOTO_WIDTH}
          height={HEIGHT}
          style={{ position: 'absolute', top: 0, right: 0, width: PHOTO_WIDTH, height: HEIGHT, objectFit: 'cover' }}
        />
        <div
          style={{
            position: 'absolute',
            top: 0,
            right: 0,
            width: PHOTO_WIDTH,
            height: HEIGHT,
            background: `linear-gradient(90deg, ${rgba(PALETTE.ground, 1)} 0%, ${rgba(PALETTE.ground, 0.96)} 22%, ${rgba(PALETTE.ground, 0.55)} 50%, ${rgba(PALETTE.ground, 0)} 82%)`,
          }}
        />
        <div
          style={{
            position: 'absolute',
            top: 0,
            right: 0,
            width: PHOTO_WIDTH,
            height: HEIGHT,
            background: `linear-gradient(180deg, ${rgba(PALETTE.ground, 0)} 55%, ${rgba(PALETTE.ground, 0.7)} 100%)`,
          }}
        />

        <div style={{ position: 'absolute', top: 0, left: 0, width: WIDTH, height: HEIGHT, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: '64px 84px 56px' }}>
          <svg width={Math.round((LOGO_HEIGHT * lockup.w) / lockup.h)} height={LOGO_HEIGHT} viewBox={lockup.viewBox}>
            <path d={lockup.d} fill={PALETTE.ink} fillRule="evenodd" />
          </svg>

          <div style={{ display: 'flex', flexDirection: 'column', maxWidth: 1000 }}>
            {headline(hero('title1'), 'line1')}
            {headline(hero('title2'), 'line2')}
            <div style={{ display: 'flex', marginTop: 30, maxWidth: 760, fontFamily: zh ? 'Noto Sans SC' : 'Jost', fontSize: 28, lineHeight: zh ? 1.5 : 1.4, color: PALETTE.muted }}>{meta('ogSubtitle')}</div>
          </div>

          <div style={{ display: 'flex', fontFamily: 'Jost', fontSize: 22, letterSpacing: 1, color: PALETTE.muted }}>{SITE_URL.replace(/^https?:\/\//, '')}</div>
        </div>
      </div>
    ),
    {
      width: WIDTH,
      height: HEIGHT,
      fonts: [
        ...(chineseData ? [{ name: 'Noto Sans SC', data: chineseData, weight: 700 as const, style: 'normal' as const }] : []),
        { name: 'Bodoni Moda', data: bodoniData, weight: 400 as const, style: 'normal' as const },
        { name: 'Bodoni Moda', data: bodoniItalicData, weight: 400 as const, style: 'italic' as const },
        { name: 'Jost', data: jostData, weight: 400 as const, style: 'normal' as const },
      ],
      headers: { 'Cache-Control': CACHE },
    },
  );
}
