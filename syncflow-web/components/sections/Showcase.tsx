import { ArrowUpRight } from 'lucide-react';
import Link from 'next/link';
import type { CSSProperties } from 'react';
import { getLocale, getTranslations } from 'next-intl/server';
import { SceneVideo } from '@/components/media/SceneVideo';
import { SectionHead } from '@/components/ui/SectionHead';
import type { AppLocale } from '@/i18n/routing';
import { breakdownPath, isBreakdownSlug } from '@/lib/breakdown';
import { writeHref } from '@/lib/contact';
import { BRIEFING_ENABLED, SHOW_ENTERPRISE } from '@/lib/flags';
import { withLocale } from '@/lib/i18n-paths';
import { SECTION_IDS } from '@/lib/site';
import { BreakdownHost } from './BreakdownHost';
import { ShowcaseStrip } from './ShowcaseStrip';

const CARDS = [
  { key: 'estate', id: 'show-estate', overlay: 'start-4 top-4' },
  { key: 'clinic', id: 'show-clinic', overlay: 'start-4 bottom-4' },
  { key: 'law', id: 'show-law', overlay: 'start-4 bottom-4' },
  { key: 'logistics', id: 'show-logistics', overlay: 'start-4 bottom-4' },
] as const;

/**
 * Blueprint section 3, "Sectoral showcase": wide cards (real estate, clinics, corporate law, and, since docs/adr/0019, logistics) in a native scroll-snap strip. Since
 * docs/adr/0038 section 12 the logistics card belongs to the enterprise layer: lib/breakdown.ts draws it only while SHOW_ENTERPRISE is on, and the headline counts the
 * cards that are drawn (four, or three on the shipped site). A cursor-following light
 * appears inside the card under the pointer and its video plays; leaving pauses it. The videos are concept films: three rendered ahead of time
 * by npm run film:render, the estate one a camera move over licensed photographs (lib/clips.ts, docs/adr/0038 section 12); the cards say
 * "concept study" and no client results are claimed. Since docs/adr/0020 every card
 * leads to its architectural breakdown: a plain link to /showcase/<slug> (the whole card is the hit area, through an aria-hidden overlay element,
 * and the visible pill is the one accessible link), which BreakdownHost upgrades into a dialog over this page.
 */
export async function Showcase() {
  const [t, closing, locale] = await Promise.all([getTranslations('Showcase'), getTranslations('Closing'), getLocale() as Promise<AppLocale>]);
  // The second action of a card: the briefing while the form is offered, otherwise a plain mail to the studio (lib/contact.ts).
  const mail = writeHref();
  // The cards of this build (docs/adr/0038 section 12): the logistics card only while the enterprise switch is on. The headline counts what is drawn.
  const cards = CARDS.filter(({ key }) => isBreakdownSlug(key));

  return (
    <section id={SECTION_IDS.showcase} className="section cv cv-showcase" data-lean={SHOW_ENTERPRISE ? undefined : ''} aria-labelledby="showcase-title">
      <div className="container-x">
        <SectionHead id="showcase-title" label={t('label')} title={cards.length === CARDS.length ? t('title') : t('titleThree')} subtitle={t('subtitle')} />
      </div>

      <ShowcaseStrip>
        {cards.map(({ key, id, overlay }) => (
          <article key={key} id={id} className="show-card" data-video-host="" data-spotlight="" style={{ '--spot-size': '420px', '--spot-alpha': 0.07 } as CSSProperties}>
            <div className="spot" aria-hidden="true" />
            <div className="frame" data-maskframe="">
              <SceneVideo name={key} mode="hover" label={t(`${key}.videoLabel`)} />
              <span className="badge">{t('concept')}</span>
              <span className={`overlay-chip ${overlay}`} aria-hidden="true">
                {t(`${key}.overlay`)}
              </span>
            </div>
            <div className="p-6 md:p-8">
              <h3 className="text-title">{t(`${key}.title`)}</h3>
              <p className="body-muted mt-4 max-w-2xl">{t(`${key}.text`)}</p>
              <div className="mt-7 flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-t border-hairline pt-5">
                <span className="label">{t(`${key}.tag`)}</span>
                <div className="card-actions">
                  <Link
                    href={withLocale(breakdownPath(key), locale)}
                    prefetch={false}
                    data-breakdown-link=""
                    data-slug={key}
                    className="btn btn-ghost btn-sm"
                    aria-label={t('breakdownFor', { sector: t(`${key}.tag`) })}
                  >
                    <span>{t('breakdown')}</span>
                    <ArrowUpRight size={15} strokeWidth={1.75} aria-hidden="true" className="icon-dir" />
                  </Link>
                  {BRIEFING_ENABLED ? (
                    <Link href={withLocale(`/#${SECTION_IDS.briefing}`, locale)} prefetch={false} className="footer-link inline-flex items-center gap-1.5 text-sm">
                      {t('cta')}
                      <ArrowUpRight size={15} strokeWidth={1.75} aria-hidden="true" className="icon-dir" />
                    </Link>
                  ) : mail ? (
                    <a href={mail} className="footer-link inline-flex items-center gap-1.5 text-sm">
                      {closing('emailLabel')}
                      <ArrowUpRight size={15} strokeWidth={1.75} aria-hidden="true" className="icon-dir" />
                    </a>
                  ) : null}
                </div>
              </div>
            </div>
            {/* The whole card is a hit area for the breakdown. Not a link: it used to be an anchor with no text, which a reader view or a crawler prints as an empty link "[](...)".
                It is a plain element that BreakdownHost treats as a click on the card's one real link, the visible pill above. */}
            <span className="card-hit" data-card-hit="" aria-hidden="true" />
          </article>
        ))}
      </ShowcaseStrip>

      <BreakdownHost />

      <p className="container-x mt-6 text-sm text-faint">{t('conceptNote')}</p>
    </section>
  );
}
