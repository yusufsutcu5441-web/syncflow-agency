import { getTranslations } from 'next-intl/server';
import { SECTION_IDS } from '@/lib/site';

/**
 * "Process" (prototype D3, docs/adr/0040 §7.5): three surface boxes, each opened by a large italic numeral in the accent colour, a title
 * and two sentences. No duration and no day is promised anywhere in them (CLAUDE.md: nothing the studio cannot keep). The numerals are
 * the same two-digit form as the captions of the concept studies, so the page counts one way.
 */
export async function Process() {
  const t = await getTranslations('Process');
  const steps = ([1, 2, 3] as const).map((n) => ({ n: `0${n}`, title: t(`s${n}Title`), text: t(`s${n}Text`) }));

  return (
    <section id={SECTION_IDS.process} className="section process" aria-labelledby="process-title">
      <div className="container-x">
        <p className="eyebrow" data-enter="">
          <span className="eyebrow-rule" aria-hidden="true" />
          {t('label')}
        </p>
        <h2 id="process-title" className="text-headline mt-6 max-w-[16em]" data-enter="">
          {t('title')}
        </h2>
        <p className="lead mt-6 max-w-[34em]" data-enter="">
          {t('subtitle')}
        </p>

        <ol className="process-grid">
          {steps.map((step) => (
            <li key={step.n} className="process-box" data-enter="">
              <span className="numeral" aria-hidden="true">
                {step.n}
              </span>
              <h3 className="text-title">{step.title}</h3>
              <p className="body-muted mt-4">{step.text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
