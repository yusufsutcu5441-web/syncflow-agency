import Link from 'next/link';
import { getFormatter, getLocale, getTranslations } from 'next-intl/server';
import { Arrow } from '@/components/ui/Arrow';
import type { AppLocale } from '@/i18n/routing';
import { withLocale } from '@/lib/i18n-paths';
import { formatMeasuredAt, METRICS } from '@/lib/metrics';
import { SECTION_IDS } from '@/lib/site';

/**
 * "Technical" on the home page (prototype D3, docs/adr/0040 §7.4): a dark slab with one beam of light drawn in CSS and four numbers set in
 * Bodoni Moda. Every number and the date come from lib/metrics.ts and nowhere else. Since docs/adr/0043 §7 (E10) a measured number counts
 * up to its value once, when it comes into view: the decoration ends on exactly the text that is already in the HTML, which is what a
 * screen reader reads and what a visitor without the motion module sees from the first frame. A cell without a measurement has no number.
 * The footnote names the site and the day, and the one link leads to /teknik, where the method, the runs and the dates of every
 * measurement are written out. The numbers are formatted for the page language (Arabic keeps Latin digits, i18n/routing.ts).
 */
export async function TechnicalSummary() {
  const [t, locale, format] = await Promise.all([getTranslations('Speed'), getLocale() as Promise<AppLocale>, getFormatter()]);
  const tiles = [
    { id: 'desktop', value: format.number(METRICS.lighthousePerformance.value), unit: '/ 100', label: t('nDesktop') },
    { id: 'mobile', value: format.number(METRICS.lighthousePerformanceMobile.value), unit: '/ 100', label: t('nMobile') },
    { id: 'lcp', value: format.number(METRICS.lcpDesktop.value), unit: 'ms', label: t('nLcp') },
    { id: 'cls', value: format.number(METRICS.cls.value), unit: '', label: t('nCls') },
  ] as const;
  const date = formatMeasuredAt(METRICS.lighthousePerformance.measuredAt, locale);

  return (
    <section id={SECTION_IDS.technical} className="section summary slab" aria-labelledby="summary-title">
      <div className="summary-beam" aria-hidden="true" />
      <div className="container-x summary-copy">
        <p className="eyebrow" data-enter="">
          <span className="eyebrow-rule" aria-hidden="true" />
          {t('summaryLabel')}
        </p>
        <h2 id="summary-title" className="text-headline mt-6 max-w-[16em]" data-enter="">
          {t('summaryTitle')}
        </h2>

        <dl className="summary-grid">
          {tiles.map((tile) => (
            <div key={tile.id} className="summary-item" data-enter="">
              <dt className="label summary-label">{tile.label}</dt>
              <dd className="summary-number" dir="ltr">
                {/* The counter writes into this span alone (docs/adr/0043 §7 E10): it may never touch the unit beside it, and the box it
                    is in is the one the server rendered, so counting changes no layout (CLS 0). */}
                <span data-count="">{tile.value}</span>
                {tile.unit ? <span className="summary-unit">{tile.unit}</span> : null}
              </dd>
            </div>
          ))}
        </dl>

        <div className="summary-foot">
          <p>{t('footnote', { date })}</p>
          <Link href={withLocale('/teknik', locale)} prefetch={false} className="link-quiet">
            {t('method')}
            <Arrow size={14} />
          </Link>
        </div>
      </div>
    </section>
  );
}
