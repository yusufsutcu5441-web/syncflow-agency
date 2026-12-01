'use client';

import { useEffect, useLayoutEffect } from 'react';
import { holdLayoutBefore, releaseAfterScroll } from '@/lib/cv';

/**
 * Renders nothing. When the technical page is mounted by a client-side navigation that carries a section anchor (a link on a breakdown page:
 * "/teknik#how-we-built-it"), the long sections below the film are skipped placeholders (content-visibility: auto, docs/adr/0021 §1), and
 * Next.js scrolls to the anchor right after this commit. A layout effect runs before that scroll, so the sections above the anchor are made
 * real in time (lib/cv.ts). A hard load of a deep link needs none of this: the stylesheet lays the page out in full until it is ready.
 *
 * The landing of a fragment is then confirmed: a browser lands on it before everything above has its final size, and a mobile browser settles
 * its viewport after the first layout (sometimes without a resize event), either of which can leave the target a few pixels off. So, in the
 * seconds after the framework is up and after every fragment navigation (a timer, and the end of the scroll it started), the target is scrolled
 * into view again with the same scroll padding, but only while the page is within a few pixels of it: a visitor who has scrolled away is
 * never touched, a smooth scroll still on its way is left alone (it is not near yet), and a client-side navigation is left to Next.
 */
const NEAR_PX = 24;
const CONFIRM_AT_MS = [0, 700, 1800, 3600];
const WINDOW_MS = 4000;

function confirmLanding(): void {
  const id = decodeURIComponent(window.location.hash.slice(1));
  const target = id ? document.getElementById(id) : null;
  if (!target) return;
  const padding = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
  const margin = parseFloat(getComputedStyle(target).scrollMarginTop) || 0;
  const off = Math.round(target.getBoundingClientRect().top - padding - margin);
  if (off !== 0 && Math.abs(off) <= NEAR_PX) target.scrollIntoView({ block: 'start', behavior: 'instant' });
}

export function AnchorPrime() {
  useLayoutEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    const target = id ? document.getElementById(id) : null;
    if (!target) return;
    releaseAfterScroll(holdLayoutBefore(target), 2000);
  }, []);

  useEffect(() => {
    let timers: number[] = [];
    let since = performance.now();
    const schedule = () => {
      since = performance.now();
      timers.forEach((t) => window.clearTimeout(t));
      timers = CONFIRM_AT_MS.map((ms) => window.setTimeout(confirmLanding, ms));
    };
    // The end of the scroll a fragment navigation started: the moment the landing can be read, well before the next timer.
    const onScrollEnd = () => {
      if (performance.now() - since <= WINDOW_MS) confirmLanding();
    };
    schedule();
    window.addEventListener('hashchange', schedule);
    window.addEventListener('scrollend', onScrollEnd);
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      window.removeEventListener('hashchange', schedule);
      window.removeEventListener('scrollend', onScrollEnd);
    };
  }, []);

  return null;
}
