import { getFormatter, getTranslations } from 'next-intl/server';
import { METRICS } from '@/lib/metrics';

/**
 * The title block of the hero sheet (docs/adr/0042 §4, B-3): a plate in the sheet's bottom-right corner, flush with the picture frame,
 * on the paper, with an ink rule on its top and left and hairlines between its cells. Four columns, two rows: the drawing's name (two
 * columns), the sheet number, the revision; then LCP, CLS, Lighthouse and the status. Every figure and the date are read from
 * lib/metrics.ts and nowhere else (the canvas's 388 ms / 0 / 100 · 99 / 02.12.26 were placeholders): a metric that has not been measured
 * (null) leaves no cell behind, never a placeholder figure. The sheet number is derived from the number of sections of the page that
 * renders it (app/[locale]/page.tsx). A definition list: each label names its value. The cells enter 40 ms apart (CSS, opacity only;
 * off under reduced motion and print). The labels change with the language; the figures are the page's own (lining digits, Bodoni Moda).
 */
const pad = (n: number) => String(n).padStart(2, '0');
/** "2026-11-30" -> "30.11.26": the revision stamp of a drawing, the same in every language. */
const stamp = (iso: string) => {
  const [, year, month, day] = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso) ?? [];
  return year && month && day ? `${day}.${month}.${year.slice(2)}` : '';
};

export async function SpecPlate({ sheet, of }: { sheet: number; of: number }) {
  const [t, format] = await Promise.all([getTranslations('Hero'), getFormatter()]);
  const performance = METRICS.lighthousePerformance;
  const mobile = METRICS.lighthousePerformanceMobile;
  const lcp = METRICS.lcpDesktop;
  const cls = METRICS.cls;
  const revision = performance.value === null ? '' : stamp(performance.measuredAt);

  const cells: Array<{ id: string; label: string; value: string; span?: 2 } | null> = [
    { id: 'drawing', label: t('sheet.drawing'), value: t('sheet.drawingValue'), span: 2 },
    { id: 'sheet', label: t('sheet.sheet'), value: `${pad(sheet)} / ${pad(of)}` },
    revision ? { id: 'revision', label: t('sheet.revision'), value: revision } : null,
    lcp.value === null ? null : { id: 'lcp', label: t('sheet.lcp'), value: `${format.number(lcp.value)} ms` },
    cls.value === null ? null : { id: 'cls', label: t('sheet.cls'), value: format.number(cls.value) },
    performance.value === null || mobile.value === null ? null : { id: 'lighthouse', label: t('sheet.lighthouse'), value: `${format.number(performance.value)} · ${format.number(mobile.value)}` },
    { id: 'status', label: t('sheet.status'), value: t('sheet.concept') },
  ];

  return (
    <dl className="plate" data-plate="">
      {cells
        .filter((cell): cell is NonNullable<typeof cell> => cell !== null)
        .map((cell, i) => (
          <div key={cell.id} className="plate-cell" data-cell={cell.id} data-span={cell.span} style={{ '--i': i } as React.CSSProperties}>
            <dt className="label plate-label">{cell.label}</dt>
            <dd className="plate-value" dir="ltr">
              {cell.value}
            </dd>
          </div>
        ))}
    </dl>
  );
}
