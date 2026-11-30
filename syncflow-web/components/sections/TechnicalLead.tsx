import { getLocale, getTranslations } from 'next-intl/server';
import type { AppLocale } from '@/i18n/routing';
import { formatMeasuredAt, METRICS } from '@/lib/metrics';

/**
 * The opening of the technical page (/teknik, prototype D3, docs/adr/0040 §8): who the page is for, what follows, and one sentence that says
 * which measurement is from when, because the two records on the page (the Lighthouse seal and the frame-time sampler) were not taken on
 * the same day and the older one has not been repeated (brief §7b item 5). Both dates are read from lib/metrics.ts, never typed here.
 */
export async function TechnicalLead() {
  const [t, locale] = await Promise.all([getTranslations('Technical'), getLocale() as Promise<AppLocale>]);
  return (
    <div className="technical-lead">
      <div className="container-x">
        <p className="eyebrow">
          <span className="eyebrow-rule" aria-hidden="true" />
          {t('label')}
        </p>
        <h1 className="text-headline mt-6 max-w-[16em]">{t('pageTitle')}</h1>
        <p className="lead mt-6 max-w-[36em]">{t('pageLead')}</p>
        <p className="mt-4 max-w-[36em] text-micro text-muted">
          {t('dates', { lighthouse: formatMeasuredAt(METRICS.lighthousePerformance.measuredAt, locale), frames: formatMeasuredAt(METRICS.frameMedian.measuredAt, locale) })}
        </p>
      </div>
    </div>
  );
}
