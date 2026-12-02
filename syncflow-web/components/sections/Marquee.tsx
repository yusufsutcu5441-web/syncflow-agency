import { getTranslations } from 'next-intl/server';

/**
 * The marquee under the hero (docs/adr/0043 §4, E4): the three sectors the studio works in and the studio itself, set in the display face at
 * 84 px, separated by an italic em dash in the accent colour, running slowly from right to left. The words are the ones the site already
 * uses for its sectors (Showcase.sectorEstate / sectorClinic / sectorLaw and Nav.studio), so nothing new is claimed and the row reads in
 * the page's language.
 *
 * The row is written twice: the first is the content, the second is its copy and is hidden from assistive technology, so the loop has no
 * seam. The animation is CSS (app/globals.css); under reduced motion the track stands still and the copy is not shown. The track carries
 * data-pause-offscreen, so the motion module stops it while it is off screen instead of paying for it in every frame. The whole strip is
 * decorative to a screen reader beyond its first row, which names the sectors, and it carries no link.
 */
export async function Marquee() {
  const [show, nav] = await Promise.all([getTranslations('Showcase'), getTranslations('Nav')]);
  const words = [show('sectorEstate'), show('sectorClinic'), show('sectorLaw'), nav('studio')];

  const row = (hidden: boolean) => (
    <span className="marquee-row" aria-hidden={hidden ? 'true' : undefined}>
      {words.map((word) => (
        <span key={word} className="marquee-word">
          {word}
          <span className="marquee-dash accent" aria-hidden="true">
            —
          </span>
        </span>
      ))}
    </span>
  );

  return (
    <div className="marquee" data-marquee="">
      <div className="marquee-track" data-pause-offscreen="">
        {row(false)}
        {row(true)}
      </div>
    </div>
  );
}
