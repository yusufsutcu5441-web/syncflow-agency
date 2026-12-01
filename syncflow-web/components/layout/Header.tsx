import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import { Logo } from '@/components/ui/Logo';
import type { AppLocale } from '@/i18n/routing';
import { auditHref } from '@/lib/contact';
import { withLocale } from '@/lib/i18n-paths';
import { SECTION_IDS, SOCIAL } from '@/lib/site';
import { LanguageSwitcher } from './LanguageSwitcher';

/**
 * The header of prototype D3 (docs/adr/0040 §7.1, M5): the drawn wordmark, three words (Work, Process, Technical: the first two are sections
 * of the home page, the third is its own page, /teknik), the language pill and the framed "Free analysis" button. Transparent over the hero
 * photograph, a surface once the page has scrolled past it: a scroll-driven CSS animation (globals.css .site-header), no script. On a phone
 * only the wordmark and "Contact" (the closing section). The button's slot takes WhatsApp when NEXT_PUBLIC_WHATSAPP_URL is set and the
 * analysis mail otherwise (7b item 7).
 */
export async function Header() {
  const [nav, a11y, locale] = await Promise.all([getTranslations('Nav'), getTranslations('A11y'), getLocale() as Promise<AppLocale>]);
  const analysis = SOCIAL.whatsapp || auditHref(locale);
  const links = [
    { id: 'showcase', href: withLocale(`/#${SECTION_IDS.showcase}`, locale), label: nav('showcase') },
    { id: 'process', href: withLocale(`/#${SECTION_IDS.process}`, locale), label: nav('process') },
    { id: 'technical', href: withLocale('/teknik', locale), label: nav('technical') },
  ];

  return (
    <header className="site-header" data-site-header="">
      <div className="container-x flex h-full items-center justify-between gap-6">
        {/* prefetch={false}: these point at the page the visitor is already on; prefetching would only cost bytes and CPU. */}
        <Link href={withLocale('/', locale)} prefetch={false} aria-label={a11y('home')} className="site-logo">
          <Logo part="wordmark" height={13} />
        </Link>

        <nav aria-label={a11y('mainNav')} className="hidden items-center gap-10 lg:flex">
          {links.map((link) => (
            <Link key={link.id} href={link.href} prefetch={false} className="nav-link">
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-3">
          <div className="hidden lg:block">
            <LanguageSwitcher />
          </div>
          {analysis ? (
            <a href={analysis} {...(SOCIAL.whatsapp ? { target: '_blank', rel: 'noopener noreferrer' } : {})} className="btn btn-outline btn-sm hidden sm:inline-flex">
              {nav('analysis')}
            </a>
          ) : null}
          <Link href={withLocale(`/#${SECTION_IDS.contact}`, locale)} prefetch={false} className="nav-link sm:hidden">
            {nav('contact')}
          </Link>
        </div>
      </div>
    </header>
  );
}
