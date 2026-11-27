import { getTranslations } from 'next-intl/server';
import { SectionHead } from '@/components/ui/SectionHead';

/**
 * "Process": three steps and no promise of a time or a price (CLAUDE.md: nothing the studio cannot keep). All text comes from the
 * `Process` messages, so it follows the page language.
 */
export async function Process() {
  const t = await getTranslations('Process');
  const steps = [
    { n: '01', title: t('s1Title'), text: t('s1Text') },
    { n: '02', title: t('s2Title'), text: t('s2Text') },
    { n: '03', title: t('s3Title'), text: t('s3Text') },
  ] as const;

  return (
    <section id="process" className="section" aria-labelledby="process-title">
      <div className="container-x">
        <SectionHead id="process-title" label={t('label')} title={t('title')} subtitle={t('subtitle')} />
        <ol className="mt-14 grid gap-px overflow-hidden rounded-2xl border border-hairline bg-[var(--color-hairline)] md:mt-20 md:grid-cols-3">
          {steps.map((s) => (
            <li key={s.n} className="bg-[var(--color-obsidian)] p-7 md:p-10">
              <span className="label">{s.n}</span>
              <h3 className="text-title mt-6">{s.title}</h3>
              <p className="body-muted mt-4">{s.text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
