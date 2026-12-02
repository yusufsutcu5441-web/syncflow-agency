import { getFormatter, getLocale, getTranslations } from 'next-intl/server';
import { SectionHead } from '@/components/ui/SectionHead';
import { formatMeasuredAt, LIVE_RUNS, LIVE_TOOL, METRICS } from '@/lib/metrics';

/**
 * "Proof of speed": only numbers that lib/metrics.ts holds, with their date and tool in the note under them. The run counts in that
 * note come from LIVE_RUNS for the same reason, so a re-measurement cannot leave a stale "5 runs" behind in seven languages.
 * Text follows the page language; the numbers are formatted for it (Arabic keeps Latin digits, i18n/routing.ts).
 */
export async function Speed() {
  const [t, locale, format] = await Promise.all([getTranslations('Speed'), getLocale(), getFormatter()]);
  const tiles = [
    { value: format.number(METRICS.lighthousePerformance.value), unit: '/ 100', label: t('perfDesktop') },
    { value: format.number(METRICS.lighthousePerformanceMobile.value), unit: '/ 100', label: t('perfMobile') },
    { value: format.number(METRICS.lcpDesktop.value), unit: 'ms', label: t('lcp') },
    { value: format.number(METRICS.cls.value), unit: '', label: t('cls') },
  ] as const;

  return (
    <section id="speed" className="section" aria-labelledby="speed-title">
      <div className="container-x">
        <SectionHead id="speed-title" label={t('label')} title={t('title')} subtitle={t('subtitle')} />
        <dl className="mt-14 grid grid-cols-2 gap-px overflow-hidden rounded-[var(--radius-panel)] border border-rule bg-[var(--color-rule)] md:mt-20 md:grid-cols-4">
          {tiles.map((tile) => (
            <div key={tile.label} className="bg-[var(--color-ground)] p-5 md:p-9">
              <dd className="display summary-number flex flex-wrap items-baseline gap-x-2 text-[clamp(2.25rem,5vw,4.5rem)] leading-none" dir="ltr">
                {tile.value}
                {tile.unit ? <span className="whitespace-nowrap text-base text-muted">{tile.unit}</span> : null}
              </dd>
              <dt className="label mt-5">{tile.label}</dt>
            </div>
          ))}
        </dl>
        <p className="mt-6 max-w-3xl text-sm text-muted">
          {t('note', {
            tool: LIVE_TOOL,
            date: formatMeasuredAt(METRICS.lighthousePerformance.measuredAt, locale),
            desktop: LIVE_RUNS.desktop,
            mobile: LIVE_RUNS.mobile,
          })}
        </p>
      </div>
    </section>
  );
}
