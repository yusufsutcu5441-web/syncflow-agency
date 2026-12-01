import Link from 'next/link';
import { getLocale, getNow, getTranslations } from 'next-intl/server';
import { Logo } from '@/components/ui/Logo';
import { isDraftLocale, OPEN_LOCALES } from '@/i18n/launch';
import { LOCALE_LABELS, type AppLocale } from '@/i18n/routing';
import { auditHref } from '@/lib/contact';
import { withLocale } from '@/lib/i18n-paths';
import { CONTACT_EMAIL, SECTION_IDS } from '@/lib/site';

/**
 * The footer of prototype D3 (docs/adr/0040 §7.7): a dark slab. The drawn wordmark and the studio's one claim ("Measured, not promised."),
 * then three short columns: the pages (the work, the process, the technical page, the analysis mail with the address as text), the public
 * languages (i18n/launch.ts, plain crawlable links, no flags: the names are enough) and the two legal pages. No title, award or client is
 * named: nothing unverified. The languages list only what is public, so a closed language cannot leak here.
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
  const analysis = auditHref(locale);
  const here = (id: string) => withLocale(`/#${id}`, locale);

  return (
    <footer className="site-footer slab">
      <div className="container-x">
        <div className="footer-head">
          <Link href={withLocale('/', locale)} prefetch={false} aria-label={a11y('home')} className="site-logo">
            <Logo part="wordmark" height={14} />
          </Link>
          <p className="footer-claim">{t('measured')}</p>
        </div>

        <nav aria-label={a11y('footerNav')} className="footer-grid">
          <div>
            <p className="label">{t('studio')}</p>
            <ul className="footer-list">
              <li>
                <Link href={here(SECTION_IDS.showcase)} prefetch={false} className="footer-link">
                  {nav('showcase')}
                </Link>
              </li>
              <li>
                <Link href={here(SECTION_IDS.process)} prefetch={false} className="footer-link">
                  {nav('process')}
                </Link>
              </li>
              <li>
                <Link href={withLocale('/teknik', locale)} prefetch={false} className="footer-link">
                  {nav('technical')}
                </Link>
              </li>
              {analysis ? (
                <>
                  <li>
                    <a href={analysis} className="footer-link">
                      {contact('auditCta')}
                    </a>
                  </li>
                  {/* The address as plain text under the mail link: a visitor whose browser opens no mail program can still copy it. */}
                  <li>
                    <bdi dir="ltr" className="footer-address select-all">
                      {CONTACT_EMAIL}
                    </bdi>
                  </li>
                </>
              ) : null}
            </ul>
          </div>

          <div>
            <p className="label">{t('languages')}</p>
            <ul className="footer-list">
              {OPEN_LOCALES.map((code) => (
                <li key={code}>
                  <a
                    href={withLocale('/', code)}
                    lang={LOCALE_LABELS[code].hreflang}
                    hrefLang={LOCALE_LABELS[code].hreflang}
                    dir={LOCALE_LABELS[code].dir}
                    className="footer-link"
                    aria-current={code === locale ? 'true' : undefined}
                  >
                    {LOCALE_LABELS[code].native}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <p className="label">{t('legal')}</p>
            <ul className="footer-list">
              <li>
                <Link href={withLocale('/privacy', locale)} prefetch={false} className="footer-link">
                  {t('privacy')}
                </Link>
              </li>
              <li>
                <Link href={withLocale('/imprint', locale)} prefetch={false} className="footer-link">
                  {t('imprint')}
                </Link>
              </li>
            </ul>
          </div>
        </nav>

        {isDraftLocale(locale) ? <p className="chip mt-10 normal-case">{t('draft')}</p> : null}

        <div className="footer-base">
          <p>{t('rights', { year: now.getFullYear() })}</p>
          <a href="#top" className="footer-link">
            {t('top')}
          </a>
        </div>
      </div>
    </footer>
  );
}
