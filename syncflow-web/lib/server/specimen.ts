import 'server-only';
import { getFormatter, getTranslations } from 'next-intl/server';
import { LOCALE_LABELS, type AppLocale } from '@/i18n/routing';
import type { BreakdownData } from '@/lib/breakdown';
import { withLocale } from '@/lib/i18n-paths';
import { formatMeasuredAt, LIVE_RUNS, METRICS } from '@/lib/metrics';
import { SPECIMEN_KEY, SPECIMEN_NUMBER, type SpecimenSlug } from '@/lib/specimens';
import { closingCta } from './cta';

const ROMAN = ['I', 'II', 'III', 'IV'] as const;

/**
 * Everything the specimen page shows, resolved for one language, in the shape of a breakdown (components/sections/BreakdownView.tsx): the four
 * parts are constraint and tolerance, architecture, verification, and the measured result with its limits. The figures are measured (the live
 * site, lib/metrics.ts, with date and profile); the texts carry no client, no client result and no
 * figure of their own.
 */
export async function loadSpecimen(slug: SpecimenSlug, locale: AppLocale): Promise<BreakdownData> {
  const key = SPECIMEN_KEY[slug];
  const [t, b, tm, hero, format] = await Promise.all([
    getTranslations({ locale, namespace: 'Specimen' }),
    getTranslations({ locale, namespace: 'Breakdown' }),
    getTranslations({ locale, namespace: 'Metrics' }),
    getTranslations({ locale, namespace: 'Hero' }),
    getFormatter({ locale }),
  ]);
  const number = (n: number, digits = 0) => format.number(n, { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const labels = LOCALE_LABELS[locale];
  /**
   * The frame figures named in the constraint text of specimen 01, with the date they were measured (ignored by the texts that do not carry the
   * placeholders). The date travels with the figures since 24.11.2026 (docs/adr/0038 §13): the sampler has not been re-run since 08.10.2026 and
   * there is no script in the repository to re-run it, so every sentence that quotes it says when it was measured.
   */
  const frame = { median: number(METRICS.frameMedian.value, 1), p99: number(METRICS.frameP99.value, 1), date: formatMeasuredAt(METRICS.frameMedian.measuredAt, locale) };

  const tiles = [
    { label: b('tilePerformance'), value: `${number(METRICS.lighthousePerformance.value)} · ${number(METRICS.lighthousePerformanceMobile.value)}`, detail: `${b('desktop')} · ${b('mobile')}` },
    { label: b('tileLcp'), value: `${number(METRICS.lcpDesktop.value)} ms`, detail: b('desktop') },
    { label: b('tileCls'), value: number(METRICS.cls.value, 2), detail: b('desktop') },
    { label: t(`${key}.t4Label`), value: `${number(METRICS.frameMedian.value, 1)} · ${number(METRICS.frameP99.value, 1)}`, detail: `ms · ${t(`${key}.t4Detail`)}` },
  ];

  const caption = t(`${key}.caption`, {
    tool: 'Lighthouse',
    // The page language's own template of the desktop profile (ADR 0038 section 23); lib/metrics.ts keeps the canonical English record.
    profile: tm('profileDesktop', { runs: LIVE_RUNS.desktop }),
    date: formatMeasuredAt(METRICS.lighthousePerformance.measuredAt, locale),
    frameDate: formatMeasuredAt(METRICS.frameMedian.measuredAt, locale),
  });

  return {
    slug,
    locale,
    dir: labels.dir,
    lang: labels.hreflang,
    kicker: `${t('kicker')} ${SPECIMEN_NUMBER[slug]}`,
    // Specimen 01 described the pipeline of the briefing form, which was deleted (docs/adr/0039): it is labelled a reference architecture (docs/adr/0035).
    tag: t('studioSite.tagReference'),
    title: t(`${key}.title`),
    // The studio's own site: its hero photograph opens the specimen (docs/adr/0041).
    photo: 'S1',
    photoAlt: hero('photoAlt'),
    specimen: t('note'),
    briefLabel: t('briefLabel'),
    scenario: t(`${key}.scenario`),
    navLabel: b('navLabel'),
    parts: [
      { id: 'challenge', index: ROMAN[0], heading: t('p1Title'), lead: t(`${key}.p1Lead`), points: [t(`${key}.c1`), t(`${key}.c2`), t(`${key}.c3`, frame)] },
      { id: 'solution', index: ROMAN[1], heading: t('p2Title'), lead: t(`${key}.p2Lead`), points: [t(`${key}.s1`), t(`${key}.s2`), t(`${key}.s3`)] },
      { id: 'integration', index: ROMAN[2], heading: t('p3Title'), lead: t(`${key}.p3Lead`), points: [t(`${key}.v1`), t(`${key}.v2`), t(`${key}.v3`)], note: t(`${key}.p3Note`) },
    ],
    impact: {
      id: 'impact',
      index: ROMAN[3],
      heading: t('impactTitle'),
      lead: t(`${key}.impactLead`),
      measuredTitle: t('measuredTitle'),
      measuredLead: t(`${key}.measuredLead`),
      tiles,
      caption,
      roiTitle: t('tradeoffsTitle'),
      roiText: t(`${key}.tradeoffsText`),
      roiSteps: [
        { title: t(`${key}.r1Title`), text: t(`${key}.r1`) },
        { title: t(`${key}.r2Title`), text: t(`${key}.r2`) },
        { title: t(`${key}.r3Title`), text: t(`${key}.r3`) },
      ],
      baselineLabel: t('baselineLabel'),
      baseline: [t(`${key}.m1`), t(`${key}.m2`), t(`${key}.m3`)],
    },
    note: t(`${key}.note`),
    how: { title: b('howTitle'), text: b('howText'), link: b('howLink'), href: withLocale('/teknik#how-we-built-it', locale) },
    cta: {
      ...(await closingCta(locale)),
      back: b('back'),
      // The way back is the Lighthouse card of the Architecture section, where the specimen is linked from (the Studio's specimen cards are gone: docs/adr/0038, 0039).
      backHref: withLocale('/teknik#architecture', locale),
    },
  };
}

/** The title and description of a specimen page, in the page's language. */
export async function specimenMetadata(slug: SpecimenSlug, locale: AppLocale): Promise<{ title: string; description: string }> {
  const key = SPECIMEN_KEY[slug];
  const t = await getTranslations({ locale, namespace: 'Specimen' });
  return { title: t('metaTitle', { title: t(`${key}.title`) }), description: t(`${key}.metaDescription`) };
}
