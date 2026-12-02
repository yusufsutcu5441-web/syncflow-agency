import { getLocale, getTranslations } from 'next-intl/server';
import { AccentText } from '@/components/ui/AccentText';
import { Arrow } from '@/components/ui/Arrow';
import { Photo } from '@/components/ui/Photo';
import { auditHref, HAS_CONTACT } from '@/lib/contact';
import { CONTACT_EMAIL, SECTION_IDS, SOCIAL } from '@/lib/site';
import { CopyEmail } from './CopyEmail';

/**
 * The closing (the project language, docs/adr/0042 §4, on the structure of docs/adr/0040 §7.6): the manifesto in two parts over the fifth
 * generated scene (S5), on the right of a paper veil on a desktop and on a light panel below 64rem, so the text never competes with the picture
 * (the contrast over it is measured, scripts/browser-flow.mjs). The one primary action keeps
 * the rule the page always had: WhatsApp when an address is configured (NEXT_PUBLIC_WHATSAPP_URL), the analysis mail otherwise; whichever
 * is not primary becomes the quiet second action. The address is printed as text with a copy button, and LinkedIn or Instagram appear
 * only when configured (lib/site.ts SOCIAL): nothing is invented. The photograph says what it shows (Closing.photoAlt, owner's decision
 * 01.12.2026); only the veil is hidden from assistive technology.
 */
export async function Closing() {
  const [t, contact, locale] = await Promise.all([getTranslations('Closing'), getTranslations('Contact'), getLocale()]);
  const analysis = auditHref(locale);
  const whatsapp = SOCIAL.whatsapp;
  const primary = whatsapp
    ? { href: whatsapp, label: t('whatsappCta'), external: true }
    : analysis
      ? { href: analysis, label: contact('auditCta'), external: false }
      : null;
  const secondary = whatsapp && analysis ? { href: analysis, label: contact('auditCta') } : null;
  const links = [
    ...(SOCIAL.linkedin ? [{ id: 'linkedin', label: t('linkedin'), href: SOCIAL.linkedin }] : []),
    ...(SOCIAL.instagram ? [{ id: 'instagram', label: t('instagram'), href: SOCIAL.instagram }] : []),
  ];

  return (
    <section id={SECTION_IDS.contact} className="section closing" aria-labelledby="closing-title">
      <div className="closing-photo">
        <Photo name="S5" alt={t('photoAlt')} sizes="100vw" className="closing-img" />
        <div className="closing-veil" aria-hidden="true" />
      </div>

      <div className="container-x closing-copy">
        <div className="closing-panel" data-enter="">
          <h2 id="closing-title" className="closing-title">
            <AccentText text={t('title')} />
          </h2>
          <p className="lead closing-lead max-w-[34em]">{t('sub')}</p>

          {primary ? (
            <div className="closing-actions">
              <a href={primary.href} {...(primary.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})} className="btn btn-primary">
                {primary.label}
                <Arrow />
              </a>
              {secondary ? (
                <a href={secondary.href} className="link-quiet">
                  {secondary.label}
                </a>
              ) : null}
            </div>
          ) : null}
          {analysis ? <p className="closing-note">{t('auditNote')}</p> : null}

          {HAS_CONTACT ? (
            <>
              <p className="label mt-10">{t('emailLabel')}</p>
              <div className="mt-3">
                <CopyEmail email={CONTACT_EMAIL} />
              </div>
            </>
          ) : null}

          {links.length > 0 ? (
            <ul className="closing-links">
              {links.map((link) => (
                <li key={link.id}>
                  <a href={link.href} target="_blank" rel="noopener noreferrer" className="link-quiet">
                    {link.label}
                    <Arrow size={14} />
                  </a>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>
    </section>
  );
}
