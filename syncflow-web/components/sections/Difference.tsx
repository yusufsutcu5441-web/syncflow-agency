import { getLocale, getTranslations } from 'next-intl/server';
import type { AppLocale } from '@/i18n/routing';

/**
 * "The difference" (prototype D3, docs/adr/0040 §7.2): one large sentence and three columns under a rule, each opened by a small italic
 * numeral in the accent colour. The numerals are i. ii. iii. in Latin, and the Arabic-Indic digits ١ ٢ ٣ on the Arabic page (the one place
 * the design asks for them). Plain server markup; the entrance is a scroll-driven CSS animation (M4) that reduced motion switches off.
 */
export async function Difference() {
  const [t, locale] = await Promise.all([getTranslations('Difference'), getLocale() as Promise<AppLocale>]);
  const numerals = locale === 'ar' ? ['١', '٢', '٣'] : ['i.', 'ii.', 'iii.'];
  const items = ([1, 2, 3] as const).map((n, i) => ({ numeral: numerals[i], title: t(`i${n}Title`), text: t(`i${n}Text`) }));

  return (
    <section id="difference" className="section difference" aria-labelledby="difference-title">
      <div className="container-x">
        <p className="eyebrow" data-enter="">
          <span className="eyebrow-rule" aria-hidden="true" />
          {t('label')}
        </p>
        <h2 id="difference-title" className="text-headline mt-6 max-w-[22em]" data-enter="">
          {t('title')}
        </h2>
        <ol className="difference-grid" data-enter="">
          {items.map((item) => (
            <li key={item.title} className="difference-item">
              <span className="numeral" aria-hidden="true">
                {item.numeral}
              </span>
              <h3 className="text-title">{item.title}</h3>
              <p className="body-muted mt-4">{item.text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
