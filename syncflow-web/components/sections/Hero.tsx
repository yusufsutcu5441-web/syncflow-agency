import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import { AccentText } from '@/components/ui/AccentText';
import { Arrow } from '@/components/ui/Arrow';
import { Photo } from '@/components/ui/Photo';
import type { AppLocale } from '@/i18n/routing';
import { auditHref, writeHref } from '@/lib/contact';
import { withLocale } from '@/lib/i18n-paths';
import { CONTACT_EMAIL, SECTION_IDS } from '@/lib/site';

/**
 * The hero of prototype D3 (docs/adr/0040 §7.1): a full-width photograph (S1, the only eager image: it is the largest contentful paint),
 * a soft dark veil rising from the foot so the text reads on it (the contrast is measured, not assumed: scripts/browser-flow.mjs), and on the
 * left the eyebrow, the two-line headline with its italic accent word, the lead and the two actions. Everything is plain server markup; the
 * one-time settle of the photograph and the rise of the headline lines are CSS keyframes (M2) that reduced motion switches off. The photograph
 * says what it shows (Hero.photoAlt, owner's decision 01.12.2026); only the veil is hidden from assistive technology.
 */
export async function Hero() {
  const [t, locale] = await Promise.all([getTranslations('Hero'), getLocale() as Promise<AppLocale>]);
  const write = writeHref();
  const analysis = auditHref(locale) ?? write;

  return (
    <section id="top" className="hero" aria-labelledby="hero-title">
      <div className="hero-photo">
        <Photo name="S1" phone="S1-m" alt={t('photoAlt')} sizes="100vw" priority className="hero-img" />
        <div className="hero-veil" aria-hidden="true" />
      </div>

      <div className="container-x hero-copy">
        <p className="eyebrow">
          <span className="eyebrow-rule" aria-hidden="true" />
          {t('eyebrow')}
        </p>
        <h1 id="hero-title" className="text-hero hero-title">
          <span className="hero-line">{t('title1')}</span>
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
    </section>
  );
}
