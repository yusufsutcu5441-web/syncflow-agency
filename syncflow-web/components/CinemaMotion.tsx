'use client';

import { useEffect } from 'react';

/**
 * Mounts the motion module of the cinema direction (docs/adr/0043 §7) after the page has loaded and the browser is idle, as its own chunk:
 * the first load carries none of it. The module is optional by construction — if the import never arrives, the inline flag's own timer
 * removes `html.m` and the page stands in its finished state.
 *
 * `label` is the word the pointer ring shows over a picture or a link ("View" / "İncele"), passed in from the server so it is translated.
 */
export function CinemaMotion({ label }: { label: string }) {
  useEffect(() => {
    let cancelled = false;
    let teardown: (() => void) | undefined;
    let idle = 0;
    let timer = 0;

    const start = () => {
      import('@/lib/motion/cinema')
        .then(async (module) => {
          if (cancelled) return;
          teardown = await module.initCinemaMotion(label);
          document.documentElement.setAttribute('data-motion-ready', '');
        })
        .catch(() => {
          /* motion is an enhancement: the page is complete without it */
        });
    };

    const begin = () => {
      if (cancelled) return;
      // requestIdleCallback where the browser has it (Safari does not), a short timer otherwise.
      const idleCallback = (window as Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number }).requestIdleCallback;
      if (typeof idleCallback === 'function') idle = idleCallback(start, { timeout: 1500 });
      else timer = window.setTimeout(start, 200);
    };

    if (document.readyState === 'complete') begin();
    else window.addEventListener('load', begin, { once: true });

    return () => {
      cancelled = true;
      window.removeEventListener('load', begin);
      window.clearTimeout(timer);
      const cancelIdle = (window as Window & { cancelIdleCallback?: (handle: number) => void }).cancelIdleCallback;
      if (idle && typeof cancelIdle === 'function') cancelIdle(idle);
      teardown?.();
    };
  }, [label]);

  return null;
}
