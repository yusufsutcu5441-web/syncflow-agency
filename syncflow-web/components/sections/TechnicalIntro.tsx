import { getTranslations } from 'next-intl/server';
import { SECTION_IDS } from '@/lib/site';

/**
 * One line in front of the technical reading (the owner's brief, 27.11.2026, docs/adr/0038 §24): it says who the rest of the page is
 * written for and gives the header's fourth link its target. The two sections after it keep every word they had, and this adds no
 * section of its own: a plain block between the closing and Architecture, with no content-visibility placeholder to measure.
 */
export async function TechnicalIntro() {
  const t = await getTranslations('Technical');

  return (
    <div id={SECTION_IDS.technical} className="container-x pt-20 md:pt-28">
      <p className="label">{t('label')}</p>
      <p className="lead mt-5 max-w-2xl">{t('lead')}</p>
    </div>
  );
}
