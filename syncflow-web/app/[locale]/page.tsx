import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Closing } from '@/components/sections/Closing';
import { Difference } from '@/components/sections/Difference';
import { Hero } from '@/components/sections/Hero';
import { Marquee } from '@/components/sections/Marquee';
import { Process } from '@/components/sections/Process';
import { Showcase } from '@/components/sections/Showcase';
import { TechnicalSummary } from '@/components/sections/TechnicalSummary';
import { isOpenLocale } from '@/i18n/launch';
import { buildJsonLd, jsonLdString } from '@/lib/jsonld';

/** The sections after the hero, in the order of docs/adr/0043 §4: the statement, the three project rows, the measured numbers, the process and the closing. */
const AFTER_HERO = [Marquee, Difference, Showcase, TechnicalSummary, Process, Closing] as const;

type Props = {
  params: Promise<{ locale: string }>;
};

export default async function HomePage({ params }: Props) {
  const { locale } = await params;
  if (!isOpenLocale(locale)) notFound();
  setRequestLocale(locale);

  // Nothing stands in front of this page (the language gate left on 24.11.2026, docs/adr/0038 section 16): the first screen is the hero for every
  // visitor and every crawler alike. The language comes from the address (and, on "/" alone, from the browser's Accept-Language: proxy.ts).
  const meta = await getTranslations({ locale, namespace: 'Meta' });
  const jsonLd = buildJsonLd({ locale, siteName: meta('siteName'), description: meta('organizationDescription') });

  return (
    <>
      <main id="main">
        {/* The order of prototype D3 (docs/adr/0040 §7): the photograph and the promise, what makes the work different, the three concept
            studies, the measured numbers, how a project runs, the closing. The film, the architecture cards and the studio notes are the
            technical page now (/teknik); the home page carries no script of its own beyond the breakdown dialog and the language switch. */}
        <Hero />
        {AFTER_HERO.map((Section, i) => (
          <Section key={i} />
        ))}
      </main>

      {/* Structured data (Organization, WebSite, ProfessionalService). "<" is escaped inside the JSON. */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdString(jsonLd) }} />
    </>
  );
}
