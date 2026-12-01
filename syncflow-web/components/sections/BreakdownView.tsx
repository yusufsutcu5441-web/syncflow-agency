import { ArrowLeft, ArrowUpRight } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Photo } from '@/components/ui/Photo';
import type { BreakdownData } from '@/lib/breakdown';

/**
 * One architectural breakdown (docs/adr/0020-case-study-layer.md): the sector's brief, then the four parts every breakdown has, in this
 * order: Challenge, Architectural solution, Integration & security, Measured impact. A pure function of its data, so the same markup
 * is the page (server) and the dialog (browser). No client result appears in it: the sector is a studio specimen, the scenario a design
 * brief, and the figures are the ones measured on this site (lib/metrics.ts).
 *
 * variant "page": a document of its own (h1, an in-page navigation, real links). variant "dialog": inside the dialog over the home page
 * (h2 as the title; the links that lead back to the home page's own sections call `onAnchor` instead of navigating, so the dialog can close
 * first and the page behind it scrolls there). The head opens with the sector's photograph (docs/adr/0041: no word inside any medium; the
 * concept-site recording that stood here carried the fictional firm's words): a CSS reveal and settle, off under reduced motion.
 */
export function BreakdownView({ data, variant, onAnchor }: { data: BreakdownData; variant: 'page' | 'dialog'; onAnchor?: (hash: string) => void }) {
  const Title = variant === 'page' ? 'h1' : 'h2';
  const Heading = variant === 'page' ? 'h2' : 'h3';
  const hashOf = (href: string) => href.slice(href.indexOf('#') + 1);

  // In the dialog a link to a section of the HOME page ("/#showcase", "/tr#showcase") closes the dialog and lets the page scroll there; a link to another
  // page (the technical page's notes since docs/adr/0040, a legal page) and a link on the breakdown's own page stay plain links.
  // A mail link (the closing action while the briefing form is not offered, lib/server/cta.ts) is a plain anchor in both.
  const anchor = (href: string, className: string, children: ReactNode) =>
    href.startsWith('mailto:') ? (
      <a href={href} className={className}>
        {children}
      </a>
    ) : variant === 'dialog' && onAnchor && /^\/(?:[a-z]{2})?#/.test(href) ? (
      <a
        href={`#${hashOf(href)}`}
        className={className}
        onClick={(event) => {
          event.preventDefault();
          onAnchor(hashOf(href));
        }}
      >
        {children}
      </a>
    ) : (
      <Link href={href} prefetch={false} className={className}>
        {children}
      </Link>
    );

  const { impact } = data;
  const nav = [...data.parts.map((part) => ({ id: part.id, index: part.index, label: part.heading })), { id: impact.id, index: impact.index, label: impact.heading }];

  return (
    <article className="bd" data-variant={variant} data-breakdown={data.slug}>
      <header className="bd-head">
        <div className="bd-photo">
          <Photo name={data.photo} alt={data.photoAlt} sizes="(min-width: 64rem) 56rem, 100vw" className="bd-img" />
        </div>
        <p className="label">
          {data.kicker} — {data.tag}
        </p>
        <Title id="bd-title" className="bd-title">
          {data.title}
        </Title>
        <p className="chip bd-specimen normal-case">{data.specimen}</p>
        <div className="bd-brief">
          <p className="label">{data.briefLabel}</p>
          <p className="lead mt-3">{data.scenario}</p>
          <p className="bd-note mt-5">{data.note}</p>
        </div>
        {variant === 'page' ? (
          <nav className="bd-nav" aria-label={data.navLabel}>
            {nav.map((item) => (
              <a key={item.id} href={`#bd-${item.id}`} className="chip normal-case">
                <span aria-hidden="true">{item.index}</span>
                {item.label}
              </a>
            ))}
          </nav>
        ) : null}
      </header>

      {data.parts.map((part) => (
        <section key={part.id} id={`bd-${part.id}`} className="bd-section" aria-labelledby={`bd-${part.id}-h`}>
          <div className="bd-section-head">
            <p className="label">{part.index}</p>
            <Heading id={`bd-${part.id}-h`} className="bd-h">
              {part.heading}
            </Heading>
            <p className="body-muted bd-lead">{part.lead}</p>
          </div>
          <div>
            <ol className="bd-points">
              {part.points.map((text, i) => (
                <li key={text}>
                  <span className="label" aria-hidden="true">
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  <p>{text}</p>
                </li>
              ))}
            </ol>
            {part.note ? <p className="bd-note mt-5">{part.note}</p> : null}
          </div>
        </section>
      ))}

      <section id="bd-impact" className="bd-section" aria-labelledby="bd-impact-h">
        <div className="bd-section-head">
          <p className="label">{impact.index}</p>
          <Heading id="bd-impact-h" className="bd-h">
            {impact.heading}
          </Heading>
          <p className="body-muted bd-lead">{impact.lead}</p>
        </div>

        <div className="bd-impact">
          <div>
            <p className="label">{impact.measuredTitle}</p>
            <p className="body-muted mt-3 text-sm">{impact.measuredLead}</p>
            <dl className="bd-tiles">
              {impact.tiles.map((tile) => (
                <div key={tile.label} className="bd-tile">
                  <dt className="label">{tile.label}</dt>
                  <dd className="bd-tile-value" dir="ltr">
                    {tile.value}
                  </dd>
                  {tile.detail ? <dd className="bd-tile-detail">{tile.detail}</dd> : null}
                </div>
              ))}
            </dl>
            <p className="mt-3 text-xs text-muted">{impact.caption}</p>
          </div>

          <div>
            <p className="label">{impact.roiTitle}</p>
            <p className="body-muted mt-3 text-sm">{impact.roiText}</p>
            <ol className="bd-steps">
              {impact.roiSteps.map((step, i) => (
                <li key={step.title}>
                  <span className="label" aria-hidden="true">
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  <div>
                    <p className="bd-step-title">{step.title}</p>
                    <p className="body-muted mt-1 text-sm">{step.text}</p>
                  </div>
                </li>
              ))}
            </ol>
            <p className="label mt-7">{impact.baselineLabel}</p>
            <ul className="bd-baseline">
              {impact.baseline.map((item) => (
                <li key={item} className="chip normal-case">
                  {item}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <aside className="bd-how">
        <p className="label">{data.how.title}</p>
        <p className="body-muted mt-3 max-w-xl">{data.how.text}</p>
        {anchor(
          data.how.href,
          'footer-link mt-5 inline-flex items-center gap-1.5 text-sm',
          <>
            {data.how.link}
            <ArrowUpRight size={15} strokeWidth={1.75} aria-hidden="true" className="icon-dir" />
          </>,
        )}
      </aside>

      <footer className="bd-cta">
        {/* No action when none is configured (no briefing form and no contact address): only the way back is left. */}
        {data.cta.href ? (
          <>
            <Heading className="bd-h">{data.cta.title}</Heading>
            <p className="body-muted mt-3 max-w-xl">{data.cta.text}</p>
          </>
        ) : null}
        <div className="mt-7 flex flex-wrap items-center gap-3">
          {data.cta.href
            ? anchor(
                data.cta.href,
                'btn btn-primary',
                <>
                  <span>{data.cta.label}</span>
                  <ArrowUpRight size={18} strokeWidth={1.75} aria-hidden="true" className="icon-dir" />
                </>,
              )
            : null}
          {anchor(
            data.cta.backHref,
            'btn btn-ghost',
            <>
              <ArrowLeft size={18} strokeWidth={1.75} aria-hidden="true" className="icon-dir" />
              <span>{data.cta.back}</span>
            </>,
          )}
        </div>
        {/* The address as plain text under a mail button: a visitor whose browser opens no mail program can still copy it (one click selects all of it). */}
        {data.cta.email ? (
          <p className="mt-4 text-sm text-muted">
            <bdi dir="ltr" className="select-all text-muted">
              {data.cta.email}
            </bdi>
          </p>
        ) : null}
      </footer>
    </article>
  );
}
