import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { CinemaStage } from '@/components/cinema/CinemaStage';
import { Experience } from '@/components/Experience';
import { AnchorPrime } from '@/components/sections/AnchorPrime';
import { Architecture } from '@/components/sections/Architecture';
import { Film } from '@/components/sections/Film';
import { Speed } from '@/components/sections/Speed';
import { Studio } from '@/components/sections/Studio';
import { TechnicalLead } from '@/components/sections/TechnicalLead';
import { isOpenLocale, OPEN_LOCALES } from '@/i18n/launch';
import { LOCALE_LABELS, routing, type AppLocale } from '@/i18n/routing';
import { withLocale } from '@/lib/i18n-paths';

type Props = { params: Promise<{ locale: string }> };

const PATH = '/teknik';

/**
 * The technical page (prototype D3, docs/adr/0040 §8): everything the home page used to carry for engineers, word for word, so every claim
 * the texts make stays true of the page they are on: the film (the scroll-driven showreel over the WebGL cinema layer, with its pre-rendered
 * stills where the layer does not run), the three architecture cards (01), the Lighthouse record (02), the studio's principles, manifesto,
 * checkable facts and engineering notes (03). The cinema layer, Lenis and the other enhancement scripts are mounted HERE and only here: the
 * home page and the breakdowns run none of them (brief §5). The sections other than the film paint the page ground themselves, so the
 * fixed cinema layer shows through the film's stage alone (app/globals.css, main[data-technical]).
 */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isOpenLocale(locale)) return {};
  const [t, meta] = await Promise.all([getTranslations({ locale, namespace: 'Technical' }), getTranslations({ locale, namespace: 'Meta' })]);
  const path = (code: AppLocale) => withLocale(PATH, code);
  const image = `/og?locale=${locale}&v=6`;
  return {
    title: `${t('pageTitle')} | ${meta('siteName')}`,
    description: t('pageLead'),
    alternates: {
      canonical: path(locale),
      languages: { ...Object.fromEntries(OPEN_LOCALES.map((code) => [LOCALE_LABELS[code].hreflang, path(code)])), 'x-default': path(routing.defaultLocale) },
    },
    openGraph: {
      type: 'website',
      url: path(locale),
      siteName: meta('siteName'),
      title: t('pageTitle'),
      description: t('pageLead'),
      locale: LOCALE_LABELS[locale].ogLocale,
      alternateLocale: OPEN_LOCALES.filter((code) => code !== locale).map((code) => LOCALE_LABELS[code].ogLocale),
      images: [{ url: image, width: 1200, height: 630, alt: meta('ogAlt') }],
    },
    twitter: { card: 'summary_large_image', title: t('pageTitle'), description: t('pageLead'), images: [{ url: image, alt: meta('ogAlt') }] },
    robots: { index: true, follow: true },
  };
}

export default async function TechnicalPage({ params }: Props) {
  const { locale } = await params;
  if (!isOpenLocale(locale)) notFound();
  setRequestLocale(locale);

  return (
    <>
      <AnchorPrime />
      {/* The cinema layer: its CSS fallback here, the WebGL canvas (desktop only) on <body> behind #site-root; visible through the film's stage. */}
      <CinemaStage />

      <main id="main" data-technical="">
        <TechnicalLead />
        <Film />
        <Architecture />
        <Speed />
        <Studio />
      </main>

      <Experience />
    </>
  );
}
