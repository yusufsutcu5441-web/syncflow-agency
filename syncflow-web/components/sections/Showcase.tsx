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
 * "Concept studies" (prototype D3, docs/adr/0040 §7.3): three photograph cards, 4:5, one per sector. Each card is drawn like a small page of
 * the fictional firm of that concept site (KIYI, Seren, ARAL: docs/media-sources.md): a name and two short words at the top, a sentence and a
 * foot line at the bottom, over the photograph (S2, S3, S4). Under the card its number and sector, the "concept study" tag, and the one real
 * link, the architectural breakdown of that sector (/showcase/<slug>), which components/sections/BreakdownHost.tsx upgrades into a dialog over
 * this page (it finds the card's link from the overlay through data-breakdown-card). No client, no measurement and no promise is written over a
 * photograph: the frame words are the concept's own. Each photograph says what it shows (Showcase.<slug>.photoAlt, owner's decision 01.12.2026).
 */
const CARDS: readonly { slug: BreakdownSlug; photo: PhotoName; sector: 'sectorEstate' | 'sectorClinic' | 'sectorLaw'; name: string }[] = [
  { slug: 'estate', photo: 'S2', sector: 'sectorEstate', name: 'KIYI' },
  { slug: 'clinic', photo: 'S3', sector: 'sectorClinic', name: 'SEREN' },
  { slug: 'law', photo: 'S4', sector: 'sectorLaw', name: 'ARAL' },
];

export async function Showcase() {
  const [t, locale] = await Promise.all([getTranslations('Showcase'), getLocale() as Promise<AppLocale>]);
  const cards = CARDS.filter((card) => (BREAKDOWN_SLUGS as readonly string[]).includes(card.slug));

  return (
    <section id={SECTION_IDS.showcase} className="section work" aria-labelledby="showcase-title">
      <div className="container-x">
        <p className="eyebrow" data-enter="">
          <span className="eyebrow-rule" aria-hidden="true" />
          {t('label')}
        </p>
        <h2 id="showcase-title" className="text-headline mt-6 max-w-[16em] whitespace-pre-line" data-enter="">
          {t('titleThree')}
        </h2>
        <p className="lead mt-6 max-w-[34em]" data-enter="">
          {t('subtitle')}
        </p>
        {/* On a phone the cards are a sideways strip (app/globals.css): the hint is shown there only. */}
        <p className="work-strip-hint text-micro text-muted">{t('stripLabel')}</p>

        <ol className="work-grid">
          {cards.map((card, index) => {
            const n = String(index + 1).padStart(2, '0');
            const href = withLocale(breakdownPath(card.slug), locale);
            // The card keeps the live site's id (show-estate, show-clinic, show-law): the deep-link target the pages and the tests address.
            return (
              <li key={card.slug} id={`show-${card.slug}`} className="work-card" data-breakdown-card="" data-enter="">
                <article className="work-frame" data-card={card.slug}>
                  <div className="work-photo">
                    <Photo name={card.photo} alt={t(`${card.slug}.photoAlt`)} sizes="(min-width: 64rem) 30vw, (min-width: 48rem) 45vw, 100vw" className="work-img" />
                  </div>
                  <div className="work-top label" aria-hidden="true">
                    <span className="work-name">{card.name}</span>
                    <span className="work-links">{t(`${card.slug}.frameLinks`)}</span>
                  </div>
                  <div className="work-bottom" aria-hidden="true">
                    <p className="work-line">{t(`${card.slug}.frameLine`)}</p>
                    <p className="work-foot">
                      {t(`${card.slug}.frameFoot`)} <span className="work-dot">·</span> <span className="work-wa">WhatsApp</span>
                    </p>
                  </div>
                  {/* The whole card leads to the breakdown: a plain element, not a second link (a reader view would print an empty link). */}
                  <span className="card-hit" data-card-hit="" aria-hidden="true" />
                </article>
                <div className="work-caption">
                  <p className="work-sector">{t('caption', { n, sector: t(card.sector) })}</p>
                  <div className="work-actions">
                    <span className="chip">{t('concept')}</span>
                    <Link href={href} prefetch={false} className="link-quiet" data-breakdown-link="" data-slug={card.slug} aria-label={t('breakdownFor', { sector: t(`${card.slug}.tag`) })}>
                      {t('breakdown')}
                      <Arrow size={14} />
                    </Link>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
        <BreakdownHost />
        <p className="mt-8 text-micro text-muted">{t('conceptNote')}</p>
      </div>
    </section>
  );
}
