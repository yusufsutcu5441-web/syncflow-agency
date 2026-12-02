import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import { AccentText } from '@/components/ui/AccentText';
import { Arrow } from '@/components/ui/Arrow';
import { Photo } from '@/components/ui/Photo';
import type { AppLocale } from '@/i18n/routing';
import { auditHref, writeHref } from '@/lib/contact';
import { withLocale } from '@/lib/i18n-paths';
import { PHOTO_BYTES } from '@/lib/photos';
import { CONTACT_EMAIL, SECTION_IDS } from '@/lib/site';
import { DrawingOverlay } from './DrawingOverlay';
import { SpecPlate } from './SpecPlate';

/**
 * The hero of the "project" language (docs/adr/0042 §4; it replaces the full-width photograph of docs/adr/0040 §7.1): a drawing sheet on
 * the paper ground, 1312 × 900 under the header, with the generated scene (S1, the only eager picture: it is the largest contentful paint)
 * in a framed picture area, the drawing layer over it (DrawingOverlay: frames, the dimension line with the hero file's real bytes, zone
 * letters), the copy on a paper veil over the picture's left part (the contrast is measured, not assumed: scripts/browser-flow.mjs "d3"),
 * and the title block in the corner (SpecPlate: the figures of lib/metrics.ts). Everything is plain server markup; the settle of the
 * picture, the rise of the headline lines, the drawing of the lines and the entrance of the plate cells are CSS keyframes that reduced
 * motion switches off. The picture says what it shows (Hero.photoAlt); only the veil and the drawing layer are hidden from assistive
 * technology. `sheets` is the number of sections of the page (the plate prints "01 / 06"), derived by the page, never typed here.
 */
export async function Hero({ sheets }: { sheets: number }) {
  const [t, locale] = await Promise.all([getTranslations('Hero'), getLocale() as Promise<AppLocale>]);
  const write = writeHref();
  const analysis = auditHref(locale) ?? write;
  // The dimension label prints the bytes of the AVIF the 1440 px page loads (lib/photos.ts, written by the pipeline); without a figure it names the format alone.
  const kb = Math.round(PHOTO_BYTES.hero / 1024);
  const dimension = kb > 0 ? t('sheet.dimension', { kb }) : t('sheet.dimensionPlain');
  // The headline's first letter: a "W" at 88 px in Bodoni Moda opens too wide a gap before "e" (docs/adr/0040 §3.2 a), so it is set 0.07 em tighter.
  const title1 = t('title1');
  const w = title1.startsWith('W') ? ['W', title1.slice(1)] : ['', title1];

  return (
    <section id="top" className="hero" aria-labelledby="hero-title">
      <div className="sheet-wrap">
        <div className="sheet">
          <div className="sheet-photo hero-photo">
            <Photo name="S1" phone="S1-m" alt={t('photoAlt')} sizes="(min-width: 64rem) min(1248px, 100vw - 192px), 100vw" priority className="hero-img" />
            <div className="hero-veil" aria-hidden="true" />
          </div>
          <DrawingOverlay label={dimension} />

          <div className="hero-copy">
            <p className="eyebrow">
              <span className="eyebrow-rule" aria-hidden="true" />
              {t('eyebrow')}
            </p>
            <h1 id="hero-title" className="hero-title">
              <span className="hero-line">
                {w[0] ? <span className="hero-w">{w[0]}</span> : null}
                {w[1]}
              </span>
              <span className="hero-line">
                <AccentText text={t('title2')} />
              </span>
            </h1>
            <div className="hero-foot">
              <div>
                <p className="lead hero-lead">{t('subtitle')}</p>
                <p className="hero-focus">{t('focus')}</p>
              </div>
              <div className="hero-actions">
                {analysis ? (
                  <a href={analysis} className="btn btn-primary">
                    {t('primaryCta')}
                    <Arrow />
                  </a>
                ) : null}
                <div className="hero-actions-row">
                  <Link href={withLocale(`/#${SECTION_IDS.showcase}`, locale)} prefetch={false} className="link-quiet">
                    {t('ctaSecondary')}
                  </Link>
                  {/* The address as plain text beside the mail action: a visitor whose browser opens no mail program can still copy it. */}
                  {write ? (
                    <bdi dir="ltr" className="hero-address select-all">
                      {CONTACT_EMAIL}
                    </bdi>
                  ) : null}
                </div>
              </div>
            </div>
          </div>

          <SpecPlate sheet={1} of={sheets} />
        </div>
      </div>
    </section>
  );
}
