import type { MetadataRoute } from 'next';
import { OPEN_LOCALES } from '@/i18n/launch';
import { LOCALE_LABELS, routing, type AppLocale } from '@/i18n/routing';
import { BREAKDOWN_SLUGS, type BreakdownSlug, breakdownPath } from '@/lib/breakdown';
import { withLocale } from '@/lib/i18n-paths';
import { SITE_URL } from '@/lib/site';
import { SPECIMEN_SLUGS, specimenPath } from '@/lib/specimens';

const urlFor = (locale: AppLocale) => (locale === routing.defaultLocale ? `${SITE_URL}/` : `${SITE_URL}/${locale}`);
const breakdownUrl = (slug: BreakdownSlug, locale: AppLocale) => `${SITE_URL}${withLocale(breakdownPath(slug), locale)}`;
const specimenUrl = (slug: (typeof SPECIMEN_SLUGS)[number], locale: AppLocale) => `${SITE_URL}${withLocale(specimenPath(slug), locale)}`;

/**
 * One entry per PUBLIC language (i18n/launch.ts), each listing all public translations (hreflang), plus x-default; and, since
 * docs/adr/0020-case-study-layer.md, one entry per architectural breakdown and public language, each with its own hreflang set.
 * Languages that are still drafts never appear. Legal pages are noindex and left out.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const languages = {
    ...Object.fromEntries(OPEN_LOCALES.map((locale) => [LOCALE_LABELS[locale].hreflang, urlFor(locale)])),
    'x-default': `${SITE_URL}/`,
  };

  const home = OPEN_LOCALES.map((locale) => ({
    url: urlFor(locale),
    changeFrequency: 'monthly' as const,
    priority: locale === routing.defaultLocale ? 1 : 0.8,
    alternates: { languages },
  }));

  // The three breakdowns (lib/breakdown.ts; the logistics one was deleted with the enterprise layer, docs/adr/0039: its addresses answer a fixed 301 to the showcase).
  const breakdowns = BREAKDOWN_SLUGS.flatMap((slug) => {
    const alternates = {
      languages: {
        ...Object.fromEntries(OPEN_LOCALES.map((locale) => [LOCALE_LABELS[locale].hreflang, breakdownUrl(slug, locale)])),
        'x-default': breakdownUrl(slug, routing.defaultLocale),
      },
    };
    return OPEN_LOCALES.map((locale) => ({
      url: breakdownUrl(slug, locale),
      changeFrequency: 'monthly' as const,
      priority: locale === routing.defaultLocale ? 0.7 : 0.6,
      alternates,
    }));
  });

  // Since docs/adr/0032: the architectural R&D specimen (studio-site, the Lighthouse evidence of the performance claim), one entry per public language with
  // its own hreflang set. The fail-safe-queue specimen was deleted with the enterprise layer (docs/adr/0039); its address answers a fixed 301 (next.config.mjs).
  const specimenSlugs = SPECIMEN_SLUGS;
  const specimens = specimenSlugs.flatMap((slug) => {
    const alternates = {
      languages: {
        ...Object.fromEntries(OPEN_LOCALES.map((locale) => [LOCALE_LABELS[locale].hreflang, specimenUrl(slug, locale)])),
        'x-default': specimenUrl(slug, routing.defaultLocale),
      },
    };
    return OPEN_LOCALES.map((locale) => ({
      url: specimenUrl(slug, locale),
      changeFrequency: 'monthly' as const,
      priority: locale === routing.defaultLocale ? 0.7 : 0.6,
      alternates,
    }));
  });

  // The technical page (docs/adr/0040 §8): the film, the architecture cards, the Lighthouse record and the studio notes moved there from the home page.
  const technicalUrl = (locale: AppLocale) => `${SITE_URL}${withLocale('/teknik', locale)}`;
  const technical = OPEN_LOCALES.map((locale) => ({
    url: technicalUrl(locale),
    changeFrequency: 'monthly' as const,
    priority: locale === routing.defaultLocale ? 0.7 : 0.6,
    alternates: {
      languages: {
        ...Object.fromEntries(OPEN_LOCALES.map((code) => [LOCALE_LABELS[code].hreflang, technicalUrl(code)])),
        'x-default': technicalUrl(routing.defaultLocale),
      },
    },
  }));

  return [...home, ...technical, ...breakdowns, ...specimens];
}
