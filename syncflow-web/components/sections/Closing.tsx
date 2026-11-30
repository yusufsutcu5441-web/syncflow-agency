import { ArrowUpRight } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { MaskText } from '@/components/ui/MaskText';
import { auditHref, HAS_CONTACT } from '@/lib/contact';
import { SHOW_ENTERPRISE } from '@/lib/flags';
import { CONTACT_EMAIL, SECTION_IDS, SOCIAL } from '@/lib/site';
import { CopyEmail } from './CopyEmail';

/**
 * Blueprint section 6, closing: the manifesto, revealed line by line, and the direct-contact block. LinkedIn, Instagram
 * and WhatsApp appear only when an address has been configured (lib/site.ts SOCIAL): none are invented.
 */
export async function Closing() {
  const [t, contact] = await Promise.all([getTranslations('Closing'), getTranslations('Contact')]);
  // The one action of the page: WhatsApp when an address is configured (the fastest way for a buyer or an agent), otherwise the audit mail.
  const auditLink = SOCIAL.whatsapp || auditHref();

  const links = [
    ...(SOCIAL.linkedin ? [{ id: 'linkedin', label: t('linkedin'), href: SOCIAL.linkedin }] : []),
    ...(SOCIAL.instagram ? [{ id: 'instagram', label: t('instagram'), href: SOCIAL.instagram }] : []),
    ...(SOCIAL.whatsapp ? [{ id: 'whatsapp', label: t('whatsapp'), href: SOCIAL.whatsapp }] : []),
  ];

  return (
    <section id={SECTION_IDS.contact} className="section cv cv-closing pb-24 md:pb-32" data-lean={SHOW_ENTERPRISE ? undefined : ''} aria-labelledby="closing-title">
      <div className="container-x">
        <p id="closing-title" className="text-headline max-w-5xl" data-reveal="words">
          <MaskText>{`${t('manifesto1')} ${t('manifesto2')}`}</MaskText>
          <span className="dim mt-3 block">
            <MaskText>{t('manifesto3')}</MaskText>
          </span>
        </p>

        <div className="mt-24 border-t border-hairline pt-12 md:mt-32 md:pt-16">
          <h2 className="text-title" data-reveal="block">
            {t('contactTitle')}
          </h2>
          {auditLink ? (
            <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-3">
              <a href={auditLink} {...(SOCIAL.whatsapp ? { target: '_blank', rel: 'noopener noreferrer' } : {})} className="btn btn-primary">
                {contact('auditCta')}
                <ArrowUpRight size={16} strokeWidth={1.75} aria-hidden="true" className="icon-dir" />
              </a>
              <span className="text-sm text-faint">{t('auditNote')}</span>
            </div>
          ) : null}
          {HAS_CONTACT ? (
            <>
              <p className="label mt-8">{t('emailLabel')}</p>
              <div className="mt-3">
                <CopyEmail email={CONTACT_EMAIL} />
              </div>
            </>
          ) : null}
          {/* No empty list: with no social address configured there is nothing to link. */}
          {links.length > 0 ? (
            <ul className="mt-10 flex flex-wrap gap-x-8 gap-y-3">
              {links.map((link) => (
                <li key={link.id}>
                  <a href={link.href} target="_blank" rel="noopener noreferrer" className="footer-link inline-flex items-center gap-1.5">
                    {link.label}
                    <ArrowUpRight size={15} strokeWidth={1.75} aria-hidden="true" className="icon-dir" />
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
