import { Fragment } from 'react';

/**
 * Renders a message that marks its accent word with asterisks, "built like *architecture.*", as text with that word in the italic accent
 * (<em class="accent">, globals.css: Bodoni Moda italic in the one accent colour; Arabic keeps the colour and drops the italic). The split
 * happens on the server, so the HTML carries the final text. A message without asterisks is returned as it is.
 */
export function AccentText({ text }: { text: string }) {
  const parts = text.split(/\*([^*]+)\*/);
  if (parts.length === 1) return <>{text}</>;
  return (
    <>
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          <em key={i} className="accent">
            {part}
          </em>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        ),
      )}
    </>
  );
}
