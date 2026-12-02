import type { Metadata, Viewport } from 'next';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { getMessages, getTranslations, setRequestLocale } from 'next-intl/server';
import { preload } from 'react-dom';
import type { ReactNode } from 'react';
import { CinemaMotion } from '@/components/CinemaMotion';
import { ClientI18nProvider } from '@/components/i18n/ClientI18n';
import { Footer } from '@/components/layout/Footer';
import { Header } from '@/components/layout/Header';
import { isOpenLocale, OPEN_LOCALES } from '@/i18n/launch';
import { LOCALE_LABELS, routing, type AppLocale } from '@/i18n/routing';
import { pick } from '@/lib/pick';
import { PALETTE } from '@/lib/palette';
import { SITE_URL } from '@/lib/site';
import '../globals.css';

type Props = {
  children: ReactNode;
  params: Promise<{ locale: string }>;
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: PALETTE.ground,
  colorScheme: 'light',
};

const pathFor = (locale: AppLocale) => (locale === routing.defaultLocale ? '/' : `/${locale}`);

export async function generateMetadata({ params }: Pick<Props, 'params'>): Promise<Metadata> {
  const { locale } = await params;
  if (!isOpenLocale(locale)) return {};

  const t = await getTranslations({ locale, namespace: 'Meta' });
  const ogLocale = LOCALE_LABELS[locale];
  // Explicit, redirect-free URL of the share card (app/og/route.tsx). Bump v when the card changes (v=6: the D3 card of 01.12.2026; v=7: the generated scene of 02.12.2026).
  const shareImage = `/og?locale=${locale}&v=7`;

  return {
    metadataBase: new URL(SITE_URL),
    title: t('title'),
    description: t('description'),
    applicationName: t('siteName'),
    // hreflang lists only the languages that are public (i18n/launch.ts), plus x-default.
    alternates: {
      canonical: pathFor(locale),
      languages: {
        ...Object.fromEntries(OPEN_LOCALES.map((code) => [LOCALE_LABELS[code].hreflang, pathFor(code)])),
        'x-default': '/',
      },
    },
    openGraph: {
      type: 'website',
      url: pathFor(locale),
      siteName: t('siteName'),
      title: t('ogTitle'),
      // The share preview has its own line (LinkedIn, X, Slack and WhatsApp show it under the title); the search description above is longer.
      description: t('ogDescription'),
      locale: ogLocale.ogLocale,
      alternateLocale: OPEN_LOCALES.filter((code) => code !== locale).map((code) => LOCALE_LABELS[code].ogLocale),
      images: [{ url: shareImage, width: 1200, height: 630, alt: t('ogAlt') }],
    },
    twitter: {
      card: 'summary_large_image',
      title: t('ogTitle'),
      description: t('ogDescription'),
      images: [{ url: shareImage, alt: t('ogAlt') }],
    },
    robots: { index: true, follow: true },
    formatDetection: { telephone: false, email: false, address: false },
  };
}

export default async function LocaleLayout({ children, params }: Props) {
  const { locale } = await params;
  // A language that is not public answers 404 (i18n/launch.ts), exactly like an unknown one.
  if (!isOpenLocale(locale)) notFound();
  setRequestLocale(locale);

  // One preload: the file the headline is drawn in (docs/adr/0043 §3 — Bodoni Moda 800, the opsz-pinned Latin subset). Every other face
  // follows the stylesheet and swaps from its metric-matched fallback without moving a line box; the hero's own picture, not a word, is the
  // largest contentful paint. Turkish needs no second preload: its headline has no letter outside the Latin subset. Fonts are always fetched
  // in CORS mode, hence crossOrigin. Chinese and Japanese are set in system stacks (app/globals.css :lang rules): nothing to preload.
  //
  // Arabic is not a system stack, and this said it was until 02.12.2026. That page self-hosts Amiri and IBM Plex Sans Arabic
  // (app/globals.css, html:lang(ar)), and both are declared font-display: optional, which is the right choice for a right-to-left page:
  // a face that arrives late must not be swapped in, because a width change there moves a box's left edge. But optional has a second
  // half, and it was missing: a face it cannot have in time is never used AT ALL for that page view. So the Arabic page was a coin
  // flip between its own faces and the measured fallbacks, and two of its sections are 28 and 35 px taller in one than in the other
  // (measured 02.12.2026 at 412 px: 6081 px against 6017 px, which is the gate's own reading of the same page twice). Preloading is
  // what makes optional deterministic: the faces are in the first round of requests, inside the block period, so the page is laid out
  // in them every time. Three files, on a page that is a closed draft and answers 404 in the release build.
  const systemFonts = locale === 'zh' || locale === 'ja';
  const font = { as: 'font', type: 'font/woff2', crossOrigin: 'anonymous' } as const;
  if (locale === 'ar') {
    preload('/fonts/amiri-arabic-v1.woff2', font);
    preload('/fonts/ibm-plex-sans-arabic-400-v1.woff2', font);
    preload('/fonts/ibm-plex-sans-arabic-500-v1.woff2', font);
  } else if (!systemFonts) preload('/fonts/bodoni-moda-latin-v2.woff2', font);

  const [messages, a11y, motion, nonce] = await Promise.all([getMessages(), getTranslations('A11y'), getTranslations('Motion'), headers().then((h) => h.get('x-nonce') ?? undefined)]);

  /**
   * The motion flag (docs/adr/0043 §7): one line, before the first paint, so a stylesheet rule that arms an initial state is never applied
   * to a visitor who asked for no motion — and so nothing of the page depends on a script arriving. Its own timer removes the class again
   * when the motion module has not reported ready within 2.5 s, which is why no section can be left hidden by a failed import.
   */
  const motionFlag =
    "try{var d=document.documentElement;if(!matchMedia('(prefers-reduced-motion: reduce)').matches){d.classList.add('m');" +
    "setTimeout(function(){if(!d.hasAttribute('data-motion-ready'))d.classList.remove('m')},2500)}}catch(e){}";

  return (
    <html lang={LOCALE_LABELS[locale].hreflang} dir={LOCALE_LABELS[locale].dir}>
      <body>
        <a href="#main" className="skip-link">
          {a11y('skip')}
        </a>

        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: motionFlag }} />
        <div className="progress-bar" aria-hidden="true" />

        <div id="site-root">
          {/* Only the plain strings the interactive widgets read are sent to the browser (no next-intl client runtime). */}
          <ClientI18nProvider locale={locale} messages={pick(messages, ['Switcher', 'Showcase', 'Closing', 'ErrorPage'])}>
            <Header />
            {children}
            <Footer />
          </ClientI18nProvider>
        </div>
        <CinemaMotion label={motion('view')} />
      </body>
    </html>
  );
}
