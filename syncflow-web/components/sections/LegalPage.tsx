import { LegalNotice } from './LegalNotice';

/**
 * The privacy page and the legal notice: the short, finished notices of LegalNotice.tsx. They state only what the code and the hosting
 * setup show, and no placeholder, draft banner or legal conclusion appears in them (docs/adr/0035-sales-ready-release.md).
 * The long KVKK / GDPR draft that described the briefing form (its answers, the bot check, the delivery processors) was deleted with the
 * form on 30.11.2026 (docs/adr/0039-root-cut.md); it is in the repository's history (tag pre-kok-kesme) should a form return.
 */
export function LegalPage({ kind }: { kind: 'privacy' | 'imprint' }) {
  return <LegalNotice kind={kind} />;
}
