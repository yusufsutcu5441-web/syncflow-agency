/**
 * The one arrow of the site, drawn (prototype D3, docs/adr/0040 §3.2 c): neither Bodoni Moda nor Jost carries an arrow glyph, so an arrow is
 * never a text character. A 1.25 px stroke in the current colour; `.icon-dir` mirrors it in right-to-left (globals.css), and the primary
 * button slides it 4 px on hover (M6). Decorative: the link or button text names the action.
 */
export function Arrow({ size = 16, className }: { size?: number; className?: string }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" className={className ? `arrow icon-dir ${className}` : 'arrow icon-dir'}>
      <path d="M2 8h11M9 3.5 13.5 8 9 12.5" />
    </svg>
  );
}
