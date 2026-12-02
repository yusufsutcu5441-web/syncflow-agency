import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import { AccentText } from '@/components/ui/AccentText';
import { Photo } from '@/components/ui/Photo';
import type { AppLocale } from '@/i18n/routing';
import { auditHref, writeHref } from '@/lib/contact';
import { withLocale } from '@/lib/i18n-paths';
import { CONTACT_EMAIL, SECTION_IDS } from '@/lib/site';
import { HeroMedia } from './HeroMedia';

/**
 * The hero of the cinema direction (docs/adr/0043 §4): the whole first screen is the generated scene, with the headline over its dark left
 * side. The drawing sheet of docs/adr/0042 is gone — no frame, no drawing layer, no title block. The scene is one eager picture (it is the
 * largest contentful paint: the poster is an <img> in the server HTML, never the video) under a scrim of the ink token, and on it the
 * eyebrow, the two-line headline with its italic accent word, the lead, the focus line and the two actions; at the foot a strip that says
 * "Scroll" and what the picture is. The contrast of every one of those boxes is measured against the pixels behind it, on the poster and on
 * the first and last frame of the video (scripts/browser-flow.mjs).
 *
 * `HeroMedia` is the only client part: it adds the silent loop of the same scene on a wide pointer-driven screen, after the page has loaded,
 * and never on a phone, under reduced motion or on a saving connection (docs/adr/0043 §6). Everything here is server markup: with no script
 * at all the hero is the poster and the copy, complete.
 */
export async function Hero() {
  const [t, locale] = await Promise.all([getTranslations('Hero'), getLocale() as Promise<AppLocale>]);
  const write = writeHref();
  const analysis = auditHref(locale) ?? write;
  // The headline's first letter: a "W" at 112 px opens too wide a gap before the next letter, in English ("Websites") and Turkish ("Web") alike.
  const title1 = t('title1');
  const w = title1.startsWith('W') ? ['W', title1.slice(1)] : ['', title1];

  return (
    <section id="top" className="hero" aria-labelledby="hero-title">
      <div className="hero-photo">
        <Photo name="S1" phone="S1-m" alt={t('photoAlt')} sizes="100vw" priority className="hero-img" />
        <HeroMedia />
        <div className="hero-veil" aria-hidden="true" />
      </div>

      <div className="container-x hero-copy">
        <p className="eyebrow">
          <span className="eyebrow-rule" aria-hidden="true" />
          {t('eyebrow')}
        </p>
        <h1 id="hero-title" className="text-hero hero-title">
          <span className="hero-line">
            {w[0] ? <span className="hero-w">{w[0]}</span> : null}
            {w[1]}
          </span>
          <span className="hero-line">
            <AccentText text={t('title2')} />
          </span>
        </h1>
        <div className="hero-foot">
          <p className="lead hero-lead">{t('subtitle')}</p>
          <p className="hero-focus">{t('focus')}</p>
          <div className="hero-actions">
            {analysis ? (
              <a href={analysis} className="btn btn-primary">
                {t('primaryCta')}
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

      <p className="container-x hero-strip label" aria-hidden="true">
        <span>{t('scroll')}</span>
        <span>{t('renderNote')}</span>
      </p>
    </section>
  );
}
