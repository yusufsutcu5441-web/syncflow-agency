import { ArrowUpRight } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { auditHref } from '@/lib/contact';

/**
 * Thumb-zone call to action for phones. Hidden while the hero button is on screen (so it never
 * duplicates or covers a primary action) and shown the rest of the time. Visibility is toggled by
 * lib/enhance/ui-state.ts; while hidden it is visibility:hidden, so it cannot be tabbed to.
 * It carries the free site audit request
 * as a mail (lib/contact.ts); with no address configured there is nothing to show.
 */
export async function StickyCta() {
  const contact = await getTranslations('Contact');
  const audit = auditHref();
  if (!audit) return null;

  return (
    <div className="sticky-cta md:hidden" data-sticky-cta="" data-visible="false">
      <a href={audit} className="btn btn-primary w-full">
        <span>{contact('auditCta')}</span>
        <ArrowUpRight size={18} strokeWidth={1.75} aria-hidden="true" className="icon-dir" />
      </a>
    </div>
  );
}
