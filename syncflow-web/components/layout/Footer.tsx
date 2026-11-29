import { ArrowUp } from 'lucide-react';
import Link from 'next/link';
import { getLocale, getNow, getTranslations } from 'next-intl/server';
import { isDraftLocale, OPEN_LOCALES } from '@/i18n/launch';
import { LOCALE_LABELS, type AppLocale } from '@/i18n/routing';
import { auditHref } from '@/lib/contact';
import { isBreakdownSlug } from '@/lib/breakdown';
import { BRIEFING_ENABLED, SHOW_ENTERPRISE } from '@/lib/flags';
import { withLocale } from '@/lib/i18n-paths';
import { isPilotLocale, PILOT_PATH } from '@/lib/pilot';
import { Flag } from '@/components/ui/Flag';
import { Logo } from '@/components/ui/Logo';
import { CONTACT_EMAIL, SECTION_IDS } from '@/lib/site';

/**
 * Blueprint footer: four information columns (Studio, Showcase, Languages, Legal), a thin glass line with the legal row,
 * and the studio's drawn wordmark (brand/, B1/v2) set enormous at 6 % opacity across the page end. Languages lists only the languages that are
 * public (i18n/launch.ts), as plain crawlable links.
 */
export async function Footer() {
  const [t, a11y, contact, nav, locale, now] = await Promise.all([
    getTranslations('Footer'),
    getTranslations('A11y'),
    getTranslations('Contact'),
    getTranslations('Nav'),
    getLocale() as Promise<AppLocale>,
    getNow(),
  ]);
  const audit = auditHref();

  const linkClass = 'footer-link';
  const here = (id: string) => withLocale(`/#${id}`, locale);

  return (
    <footer className="cv cv-footer relative overflow-hidden pt-20 max-md:pb-20 md:pt-28" data-lean={SHOW_ENTERPRISE ? undefined : ''}>
      <div className="container-x">
        {/* Two columns from the smallest width (27.11.2026, docs/adr/0038 §23): one stacked column of 44 px touch rows made the
            phone footer ~1.5 screens tall; paired up it reads in one. */}
        <nav aria-label={a11y('footerNav')} className="grid grid-cols-2 gap-x-6 gap-y-10 sm:gap-12 lg:grid-cols-4">
          <div>
            <p className="label">{t('studio')}</p>
            <ul className="mt-5 grid gap-3 pointer-coarse:gap-0">
              <li>
                <Link href={here(SECTION_IDS.architecture)} prefetch={false} className={linkClass}>
                  {t('architecture')}
                </Link>
              </li>
              <li>
                <Link href={here(SECTION_IDS.architecture)} prefetch={false} className={linkClass}>
                  {t('performance')}
                </Link>
              </li>
              <li>
                <Link href={here('how-we-built-it')} prefetch={false} className={linkClass}>
                  {t('how')}
                </Link>
              </li>
              {/* The studio block's own anchor. The header carried it until the nav became the buyer's four words
                  (27.11.2026, docs/adr/0038 §24), so the page keeps the link here, under the label the nav used. */}
              <li>
                <Link href={here(SECTION_IDS.studio)} prefetch={false} className={linkClass}>
                  {nav('studio')}
                </Link>
              </li>
              {/* The page behind the cold e-mail's offer (docs/adr/0037-pilot-page.md); off unless SHOW_ENTERPRISE is on (docs/adr/0038). */}
              {SHOW_ENTERPRISE ? (
                <li>
                  <Link href={withLocale(PILOT_PATH, isPilotLocale(locale) ? locale : 'en')} prefetch={false} className={linkClass}>
                    {t('pilot')}
                  </Link>
                </li>
              ) : null}
              {BRIEFING_ENABLED ? (
                <li>
                  <Link href={here(SECTION_IDS.briefing)} prefetch={false} className={linkClass}>
                    {t('briefing')}
                  </Link>
                </li>
              ) : null}
              {audit ? (
                <>
                  <li>
                    <a href={audit} className={linkClass}>
                      {contact('auditCta')}
                    </a>
                  </li>
                  {/* The address as plain text under the mail link: a visitor whose browser opens no mail program can still copy it. */}
                  <li>
                    <bdi dir="ltr" className="select-all text-sm max-sm:text-xs text-faint">
                      {CONTACT_EMAIL}
                    </bdi>
                  </li>
                </>
              ) : null}
            </ul>
          </div>

          <div>
            <p className="label">{t('showcase')}</p>
            <ul className="mt-5 grid gap-3 pointer-coarse:gap-0">
              <li>
                <Link href={here('show-estate')} prefetch={false} className={linkClass}>
                  {t('realEstate')}
                </Link>
              </li>
              <li>
                <Link href={here('show-clinic')} prefetch={false} className={linkClass}>
                  {t('clinics')}
                </Link>
              </li>
              <li>
                <Link href={here('show-law')} prefetch={false} className={linkClass}>
                  {t('law')}
                </Link>
              </li>
              {/* The logistics card is part of the enterprise layer (docs/adr/0038 section 12): its link exists only while the card is drawn. */}
              {isBreakdownSlug('logistics') ? (
                <li>
                  <Link href={here('show-logistics')} prefetch={false} className={linkClass}>
                    {t('logistics')}
                  </Link>
                </li>
              ) : null}
            </ul>
          </div>

          <div>
            <p className="label">{t('languages')}</p>
            <ul className="mt-5 grid gap-3 pointer-coarse:gap-0">
              {OPEN_LOCALES.map((code) => (
                <li key={code}>
                  {/* Plain crawlable links to every public translation: good for visitors and for hreflang discovery. */}
                  <a
                    href={withLocale('/', code)}
                    lang={LOCALE_LABELS[code].hreflang}
                    hrefLang={LOCALE_LABELS[code].hreflang}
                    className={`${linkClass} inline-flex items-center gap-2.5`}
                    aria-current={code === locale ? 'true' : undefined}
                  >
                    <Flag code={LOCALE_LABELS[code].flag} />
                    {/* The direction belongs to the name only, so every row reads flag first, name second. */}
                    <span dir={LOCALE_LABELS[code].dir}>{LOCALE_LABELS[code].native}</span>
                  </a>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <p className="label">{t('legal')}</p>
            <ul className="mt-5 grid gap-3 pointer-coarse:gap-0">
              <li>
                <Link href={withLocale('/privacy', locale)} prefetch={false} className={linkClass}>
                  {t('privacy')}
                </Link>
              </li>
              <li>
                <Link href={withLocale('/imprint', locale)} prefetch={false} className={linkClass}>
                  {t('imprint')}
                </Link>
              </li>
            </ul>
          </div>
        </nav>

        {isDraftLocale(locale) ? <p className="chip mt-12 normal-case">{t('draft')}</p> : null}

        <div className="mt-16 flex flex-col gap-3 border-t border-hairline pt-6 pb-8 text-sm text-faint md:flex-row md:items-center md:justify-between">
          <p>
            {t('rights', { year: now.getFullYear() })}
            <span aria-hidden="true"> · </span>
            {t('measured')}
          </p>
          <a href="#top" className={`${linkClass} inline-flex items-center gap-2`}>
            <ArrowUp size={14} strokeWidth={1.75} aria-hidden="true" />
            {t('top')}
          </a>
        </div>
      </div>

      {/* Decorative: the official drawn wordmark (an SVG outline, so it is no text for a contrast audit to flag) at the
          Blueprint's 6 % opacity. It sits in the page column so the wordmark spans exactly the width of the content. */}
      <div aria-hidden="true" className="container-x pb-6 pt-8">
        <Logo part="wordmark" className="giant-wordmark" />
      </div>
    </footer>
  );
}
