/**
 * The drawing layer of the hero sheet (docs/adr/0042 §4, B-2): an inline SVG over the sheet, hidden from assistive technology, in the
 * sheet's own 1312 × 900 coordinates (the target canvas, strateji/site-yama/hedef/P1-Proje.dc.html). The outer frame at 28 %, the picture
 * frame at 90 %, the dimension line across the top (end ticks and extension lines), 12 px ticks at the zone edges, the zone letters A–F
 * along the foot and the rows 1–4 on both sides. The dimension label is HTML (it carries the real bytes of the hero file and changes with
 * the language, so it sizes itself); the letters and digits are not translated. Strokes keep 1 px at every sheet width
 * (vector-effect: non-scaling-stroke); the lines draw themselves once on load (CSS, app/globals.css; off under reduced motion and print).
 */
export function DrawingOverlay({ label }: { label: string }) {
  const letters = ['A', 'B', 'C', 'D', 'E', 'F'].map((letter, i) => ({ letter, x: 136 + i * 208 }));
  const rows = [141, 350, 559, 768];
  return (
    <div className="sheet-overlay" aria-hidden="true">
      <svg viewBox="0 0 1312 900" fill="none" stroke="currentColor" strokeWidth="1" focusable="false">
        <rect className="sheet-line sheet-line-outer" x="0.5" y="0.5" width="1311" height="899" strokeOpacity="0.28" pathLength="1" vectorEffect="non-scaling-stroke" />
        <rect className="sheet-line sheet-line-frame" x="32.5" y="32.5" width="1247" height="835" strokeOpacity="0.9" pathLength="1" vectorEffect="non-scaling-stroke" />
        {/* The dimension line: the bar, its two extension lines, the two oblique ticks. */}
        <path className="sheet-line sheet-line-dim" d="M32 16H1280" strokeOpacity="0.8" pathLength="1" vectorEffect="non-scaling-stroke" />
        <path className="sheet-marks-line" d="M32 8V30M1280 8V30M28 20L36 12M1276 20L1284 12" strokeOpacity="0.8" vectorEffect="non-scaling-stroke" />
        {/* The zone ticks: six along the foot of the picture, four on the right, three on the left. */}
        <path className="sheet-marks-line" d="M32 868V880M240 868V880M448 868V880M656 868V880M864 868V880M1072 868V880M1280 868V880" strokeOpacity="0.7" vectorEffect="non-scaling-stroke" />
        <path className="sheet-marks-line" d="M1280 241H1292M1280 450H1292M1280 659H1292M1280 32H1292M20 241H32M20 450H32M20 659H32" strokeOpacity="0.7" vectorEffect="non-scaling-stroke" />
        <g className="sheet-marks" stroke="none" textAnchor="middle">
          {letters.map(({ letter, x }) => (
            <text key={letter} x={x} y="893">
              {letter}
            </text>
          ))}
          {rows.map((y, i) => (
            <text key={`r${i}`} x="1296" y={y}>
              {i + 1}
            </text>
          ))}
          {rows.map((y, i) => (
            <text key={`l${i}`} x="16" y={y}>
              {i + 1}
            </text>
          ))}
        </g>
      </svg>
      <span className="label sheet-dim">{label}</span>
    </div>
  );
}
