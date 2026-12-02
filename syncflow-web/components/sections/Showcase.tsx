import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import { Arrow } from '@/components/ui/Arrow';
import { Photo } from '@/components/ui/Photo';
import type { AppLocale } from '@/i18n/routing';
import { BREAKDOWN_SLUGS, breakdownPath, type BreakdownSlug } from '@/lib/breakdown';
import { withLocale } from '@/lib/i18n-paths';
import { SECTION_IDS } from '@/lib/site';
import type { PhotoName } from '@/lib/photos';
import { BreakdownHost } from './BreakdownHost';

/**
 * The three concept studies as project rows (docs/adr/0043 §4): a twelve-column grid, the scene over eight columns and 560 px tall, the
 * text over four, the sides alternating down the page. Nothing is written over a picture: the number (150 px in the line colour), the
 * title, the sentence, a rule and the foot line sit beside it. The one real link is the architectural breakdown of that sector
 * (/showcase/<slug>), which components/sections/BreakdownHost.tsx upgrades into a dialog over this page; the picture is its hit area, a
 * plain element, so a reader view prints no empty link. The names are the site's own neutral ones (Showcase.<slug>.frameName): no client.
 */
/**
 * Each row shows the wide 2:1 crop of its scene on a desktop and the 4:5 crop on a phone (the `phone` file of components/ui/Photo.tsx):
 * a row is a landscape box, and a portrait file in it would be cropped to its flattest band — the clinic colonnade measured a luma range
 * of 92 that way against the 100 the card check asks for, and 109 through the wide crop, which is also the better composition.
 */
const CARDS: readonly { slug: BreakdownSlug; photo: PhotoName; phone: PhotoName; sector: 'sectorEstate' | 'sectorClinic' | 'sectorLaw' }[] = [
  { slug: 'estate', photo: 'S2w', phone: 'S2', sector: 'sectorEstate' },
  { slug: 'clinic', photo: 'S3w', phone: 'S3', sector: 'sectorClinic' },
  { slug: 'law', photo: 'S4w', phone: 'S4', sector: 'sectorLaw' },
];

/** "THE CLINIC" -> "The Clinic", "REZİDANSLAR" -> "Rezidanslar": the frame names are written in capitals; the row's title sets them as names. */
const titleCase = (text: string, locale: string) =>
  text
    .toLocaleLowerCase(locale)
    .split(' ')
    .map((word) => word.charAt(0).toLocaleUpperCase(locale) + word.slice(1))
    .join(' ');

export async function Showcase() {
  const [t, locale] = await Promise.all([getTranslations('Showcase'), getLocale() as Promise<AppLocale>]);
  const cards = CARDS.filter((card) => (BREAKDOWN_SLUGS as readonly string[]).includes(card.slug));

  return (
    <section id={SECTION_IDS.showcase} className="section work" aria-labelledby="showcase-title">
      <div className="container-x">
        <div className="work-head">
          <div>
            <p className="eyebrow" data-enter="">
              <span className="eyebrow-rule" aria-hidden="true" />
              {t('label')}
            </p>
            <h2 id="showcase-title" className="text-headline mt-6 max-w-[16em] whitespace-pre-line" data-enter="">
              {t('titleThree')}
            </h2>
          </div>
          <p className="work-note text-micro text-muted" data-enter="">
            {t('rendersNote')}
          </p>
        </div>

        <ol className="work-rows">
          {cards.map((card, index) => {
            const n = String(index + 1).padStart(2, '0');
            const href = withLocale(breakdownPath(card.slug), locale);
            // The row keeps the live site's id (show-estate, show-clinic, show-law): the deep-link target the pages and the tests address.
            return (
              <li key={card.slug} id={`show-${card.slug}`} className="work-row" data-breakdown-card="" data-row={index % 2 === 0 ? 'left' : 'right'}>
                <div className="work-frame" data-card={card.slug} data-enter="">
                  <div className="work-photo">
                    <Photo name={card.photo} phone={card.phone} alt={t(`${card.slug}.photoAlt`)} sizes="(min-width: 64rem) 66vw, 100vw" className="work-img" />
                  </div>
                  {/* The whole picture leads to the breakdown: a plain element, not a second link. */}
                  <span className="card-hit" data-card-hit="" aria-hidden="true" />
                </div>
                <div className="work-text">
                  <p className="numeral work-number" aria-hidden="true" data-enter="">
                    {n}
                  </p>
                  <h3 className="text-title work-title" data-enter="">
                    {titleCase(t(`${card.slug}.frameName`), locale)}
                  </h3>
                  <p className="body-muted work-line" data-enter="">
                    {t(`${card.slug}.frameLine`)}
                  </p>
                  <div className="work-foot" data-enter="">
                    <span className="label">{t(card.sector)}</span>
                    <span className="label">{t('concept')}</span>
                  </div>
                  <Link href={href} prefetch={false} className="link-quiet work-link" data-breakdown-link="" data-slug={card.slug} aria-label={t('breakdownFor', { sector: t(`${card.slug}.tag`) })}>
                    {t('breakdown')}
                    <Arrow size={14} />
                  </Link>
                </div>
              </li>
            );
          })}
        </ol>
        <BreakdownHost />
      </div>
    </section>
  );
}
