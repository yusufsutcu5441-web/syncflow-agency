'use client';

import { useEffect, useRef, useState } from 'react';
import { PHOTOS } from '@/lib/photos';

/**
 * The silent loop of the hero scene (docs/adr/0043 §6): the same camera move over the same render as the poster, so its first frame is the
 * poster's frame and the swap is a fade, never a jump.
 *
 * It is an enhancement and is allowed to be absent: the poster <img> is in the server HTML, carries the alt text and is the largest
 * contentful paint. This component renders nothing until every condition holds — a wide screen with a fine pointer that can hover, no
 * reduced-motion preference, no Save-Data, no 2g/3g connection — and even then only after `load` and the first idle moment, so the video
 * competes with nothing the page needs first. The element is decorative (aria-hidden, not focusable); it pauses when the tab is hidden.
 */
const QUERY = '(min-width: 900px) and (hover: hover) and (pointer: fine)';

export function HeroMedia() {
  const [show, setShow] = useState(false);
  const video = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    if (!window.matchMedia(QUERY).matches) return undefined;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    if (connection?.saveData) return undefined;
    if (connection?.effectiveType && /^(slow-)?2g$|^3g$/.test(connection.effectiveType)) return undefined;

    let cancelled = false;
    const idle = (fn: () => void) => (typeof requestIdleCallback === 'function' ? requestIdleCallback(fn, { timeout: 2000 }) : setTimeout(fn, 600));
    const start = () => idle(() => { if (!cancelled) setShow(true); });
    if (document.readyState === 'complete') start();
    else window.addEventListener('load', start, { once: true });
    return () => {
      cancelled = true;
      window.removeEventListener('load', start);
    };
  }, []);

  useEffect(() => {
    if (!show) return undefined;
    const onVisibility = () => {
      const element = video.current;
      if (!element) return;
      if (document.hidden) element.pause();
      else void element.play().catch(() => {});
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [show]);

  if (!show) return null;
  // The poster of the element is the file the page already painted at this width, so nothing new is fetched for the first frame.
  const files: readonly { w: number; file: string }[] = PHOTOS.S1.avif;
  const poster = [...files].sort((a, b) => Math.abs(a.w - 1440) - Math.abs(b.w - 1440))[0]?.file;

  return (
    <video
      ref={video}
      className="hero-video"
      poster={poster}
      muted
      loop
      playsInline
      autoPlay
      preload="metadata"
      aria-hidden="true"
      tabIndex={-1}
      onCanPlay={(event) => event.currentTarget.setAttribute('data-ready', '')}
    >
      <source src="/media/hero-loop.webm" type="video/webm" />
      <source src="/media/hero-loop.mp4" type="video/mp4" />
    </video>
  );
}
