import { getLocale, getTranslations } from 'next-intl/server';
import { AccentText } from '@/components/ui/AccentText';
import type { AppLocale } from '@/i18n/routing';

/**
 * "The difference" in the cinema direction (docs/adr/0043 §4): the statement. A short label on the left, 200 px wide, and the sentence on
 * the right in the bold display face, with its accent word in the accent colour. Under it the three columns the section always had
 * (i. ii. iii. and their texts), which are the studio's own words and stay as they are. Plain server markup; the entrances belong to the
 * motion layer (E5) and reduced motion switches them off.
 */
export async function Difference() {
  const [t, locale] = await Promise.all([getTranslations('Difference'), getLocale() as Promise<AppLocale>]);
  const numerals = locale === 'ar' ? ['١', '٢', '٣'] : ['i.', 'ii.', 'iii.'];
  const items = ([1, 2, 3] as const).map((n, i) => ({ numeral: numerals[i], title: t(`i${n}Title`), text: t(`i${n}Text`) }));

  return (
    <section id="difference" className="section statement" aria-labelledby="difference-title">
      <div className="container-x">
        <div className="statement-head">
          <p className="label statement-label" data-enter="">
            {t('label')}
          </p>
          <h2 id="difference-title" className="statement-title" data-enter="">
            <AccentText text={t('title')} />
          </h2>
        </div>
        <ol className="difference-grid">
          {items.map((item) => (
            <li key={item.title} className="difference-item" data-enter="">
              <span className="numeral" aria-hidden="true">
                {item.numeral}
              </span>
              <h3 className="text-title difference-item-title">{item.title}</h3>
              <p className="body-muted mt-4">{item.text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
