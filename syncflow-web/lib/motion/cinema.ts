/**
 * The motion module of the cinema direction (docs/adr/0043 §7). It is loaded as its own chunk, after `load` and the first idle moment
 * (components/CinemaMotion.tsx), so it adds nothing to the first load and never competes with the page's own paint.
 *
 * The stylesheet carries every effect it can (the entrances, the parallax, the marquee, the numbers that light, the progress bar, the
 * micro-interactions): those cost no script, hide nothing when a script fails, and stand in their finished state where a browser has no
 * scroll-driven timelines. This module adds only what a stylesheet cannot do:
 *
 *   E7  smooth scrolling (Lenis), on a fine pointer that can hover, never on touch and never under reduced motion;
 *   E8  the ring that follows the pointer, which grows over a picture or a link and names what it would do, and the primary button that
 *       leans up to 10 px towards the pointer inside 80 px;
 *   E10 the counter: the four measured numbers count up to the value that is already in the HTML, once, when they come into view;
 *       and it pauses the one element that animates for ever (the marquee) while it is off screen.
 *
 * Every part fails open: when a dynamic import does not arrive the page keeps working, and `html.m` (the class that arms the CSS initial
 * states) is removed by the inline flag's own timer if this module never reports ready. Nothing here hides content, changes the scroll
 * position or the scroll speed, or takes the real cursor away; the keyboard, in-page search and focus are untouched.
 */
const FINE_POINTER = '(hover: hover) and (pointer: fine)';
const REDUCED = '(prefers-reduced-motion: reduce)';
const WIDE = '(min-width: 900px)';

type Teardown = () => void;

const noop: Teardown = () => {};

/**
 * E7: smooth scrolling on a desktop pointer. It is the site's own module (lib/enhance/smooth-scroll.ts), not a second Lenis of our own:
 * that module already loads the library in its own chunk, watches the pointer and the reduced-motion setting, lands an anchor where the
 * page's scroll-padding says (the fixed header), makes the sections above a target real before it measures, stops for a dialog and leaves
 * focus where a native jump would. The technical page starts the same module through its enhancement layer, so this one steps aside there:
 * two instances would fight over the scroll position, and an anchor would land 119 px low (measured, 02.12.2026).
 */
async function smoothScroll(): Promise<Teardown> {
  if (!window.matchMedia(FINE_POINTER).matches) return noop;
  if (document.querySelector('main[data-technical]')) return noop;
  try {
    const { initSmoothScroll } = await import('@/lib/enhance/smooth-scroll');
    return initSmoothScroll();
  } catch {
    return noop;
  }
}

/** E8: the ring and the magnetic button. Both are decorative and are drawn outside the document's text. */
function cursor(label: string): Teardown {
  if (!window.matchMedia(FINE_POINTER).matches || !window.matchMedia(WIDE).matches) return noop;

  const ring = document.createElement('div');
  ring.className = 'cursor-ring';
  ring.setAttribute('aria-hidden', 'true');
  const word = document.createElement('span');
  word.className = 'cursor-word';
  word.textContent = label;
  ring.append(word);
  document.body.append(ring);

  let x = 0;
  let y = 0;
  let frame = 0;
  const BIG = 'a[href], button, [data-card-hit], .work-frame';
  const draw = () => {
    frame = 0;
    ring.style.transform = `translate3d(${x}px, ${y}px, 0)`;
  };
  const onMove = (event: PointerEvent) => {
    x = event.clientX;
    y = event.clientY;
    ring.setAttribute('data-on', '');
    if (!frame) frame = requestAnimationFrame(draw);
    const over = (event.target as Element | null)?.closest?.(BIG);
    if (over) ring.setAttribute('data-big', '');
    else ring.removeAttribute('data-big');
  };
  const onLeave = () => ring.removeAttribute('data-on');
  window.addEventListener('pointermove', onMove, { passive: true });
  document.addEventListener('pointerleave', onLeave);

  // The primary buttons lean towards the pointer, at most 10 px, inside 80 px of their box.
  const buttons = Array.from(document.querySelectorAll<HTMLElement>('.btn-primary'));
  const onMagnet = (event: PointerEvent) => {
    for (const button of buttons) {
      const box = button.getBoundingClientRect();
      const dx = event.clientX - (box.left + box.width / 2);
      const dy = event.clientY - (box.top + box.height / 2);
      const near = Math.hypot(Math.max(0, Math.abs(dx) - box.width / 2), Math.max(0, Math.abs(dy) - box.height / 2)) < 80;
      const pull = near ? 10 / Math.max(80, Math.hypot(dx, dy)) : 0;
      button.style.translate = near ? `${dx * pull}px ${dy * pull}px` : '';
    }
  };
  if (buttons.length) window.addEventListener('pointermove', onMagnet, { passive: true });

  return () => {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointermove', onMagnet);
    document.removeEventListener('pointerleave', onLeave);
    if (frame) cancelAnimationFrame(frame);
    for (const button of buttons) button.style.translate = '';
    ring.remove();
  };
}

/**
 * E10: the counter. The number in the HTML is the measured value (lib/metrics.ts) and stays the accessible name; the count is a decoration
 * over it and ends on exactly that text. A cell without a measurement has no number to count, so nothing is invented.
 */
function counters(): Teardown {
  const cells = Array.from(document.querySelectorAll<HTMLElement>('[data-count]'));
  if (!cells.length || typeof IntersectionObserver === 'undefined') return noop;

  const run = (cell: HTMLElement) => {
    const final = cell.textContent ?? '';
    const digits = final.match(/^\s*([\d.,]+)/)?.[1];
    if (!digits) return;
    const target = Number(digits.replace(/[^\d.]/g, ''));
    if (!Number.isFinite(target) || target <= 0) return;
    // The box keeps the width of the number the server rendered, before the first smaller value is written into it. Counting from 27
    // to 100 otherwise widens this element by a character and moves the unit beside it, which is a layout shift and was measured as
    // one: 0.0064 and 0.0072 on the scroll-through of the technical page, where the gate asks for less than 0.005 (02.12.2026). The
    // effect itself is untouched - what moved has been taken out of it. The reserved width is exactly the final width, so nothing
    // about the design changes, and every value on the way there is shorter than the one it ends on.
    const reserved = cell.getBoundingClientRect().width;
    if (reserved > 0) {
      cell.style.display = 'inline-block';
      cell.style.minWidth = `${Math.ceil(reserved * 100) / 100}px`;
      cell.style.textAlign = 'start';
    }
    const decimals = (digits.split(/[.,]/)[1] ?? '').length;
    const separator = digits.includes(',') ? ',' : '.';
    const started = performance.now();
    const DURATION = 900;
    // The element the counter writes into holds the number and nothing else (a unit or a separator is its own element beside it), and the
    // text it ends on is the text the server rendered, character for character.
    const step = (now: number) => {
      const t = Math.min(1, (now - started) / DURATION);
      // ease-out: fast at the start, settling on the value
      const value = target * (1 - (1 - t) ** 3);
      cell.textContent = t < 1 ? final.replace(digits, value.toFixed(decimals).replace('.', separator)) : final;
      if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };

  const seen = new WeakSet<HTMLElement>();
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const cell = entry.target as HTMLElement;
        if (!entry.isIntersecting || seen.has(cell)) continue;
        seen.add(cell);
        observer.unobserve(cell);
        run(cell);
      }
    },
    { rootMargin: '0px 0px -20% 0px' },
  );
  for (const cell of cells) observer.observe(cell);
  return () => observer.disconnect();
}

/**
 * An element that animates for ever (the marquee) is paused while it is off screen: a loop nobody can see still costs a frame's work on
 * every tick. The elements say so themselves with data-pause-offscreen, which is the same contract the technical page uses.
 */
function pauseOffscreen(): Teardown {
  const targets = Array.from(document.querySelectorAll<HTMLElement>('[data-pause-offscreen]'));
  if (!targets.length || typeof IntersectionObserver === 'undefined') return noop;
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) (entry.target as HTMLElement).style.animationPlayState = entry.isIntersecting ? '' : 'paused';
    },
    { rootMargin: '100px' },
  );
  for (const target of targets) observer.observe(target);
  return () => {
    observer.disconnect();
    for (const target of targets) target.style.animationPlayState = '';
  };
}

/** Starts the parts and returns one teardown. The caller marks the document ready, so the inline flag's timer stands down. */
export async function initCinemaMotion(label: string): Promise<Teardown> {
  if (window.matchMedia(REDUCED).matches) return noop;
  const teardowns: Teardown[] = [cursor(label), counters(), pauseOffscreen()];
  teardowns.push(await smoothScroll());
  return () => {
    for (const teardown of teardowns) teardown();
  };
}
