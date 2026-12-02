# Third-party code in the browser

Every library the site can send to a visitor, why it is there, what it costs and under which licence. The brief of the cinema direction
(docs/adr/0043 §7) asks for this list; the rule it records is older than the list: nothing here may be imported statically by a page, so
none of it is part of a first load, and `faz2-denetim.mjs` fails the build when a home-page section imports one of them directly.

| Package | Version (exact, `package.json`) | Licence | Where it runs | How it arrives |
|---|---|---|---|---|
| [`lenis`](https://github.com/darkroomengineering/lenis) | 1.3.26 | MIT | Smooth scrolling on a desktop pointer: the home page (through `lib/motion/cinema.ts`) and the technical page (through `lib/enhance/`). Never on touch, never under reduced motion. | `import('lenis')` inside `lib/enhance/smooth-scroll.ts`, so it is its own chunk and is requested only once the conditions hold |
| [`motion`](https://motion.dev) | 14.0.0 | MIT | The masked entrance of the text below the fold on the technical page (`lib/enhance/reveal.ts`), through its small WAAPI build `motion/mini`. | `import('motion/mini')` on the visitor's first scroll, pointer, touch or key press |

Not used, and deliberately: **GSAP** and **ScrollTrigger**. The brief names them for the scroll-linked effects; the two packages above were
already in the repository and cover the same ground, and everything else in the catalogue is carried by the stylesheet (scroll-driven CSS
animations), which costs no script at all. Adding a third animation library would have cost bytes for effects that already exist, so none
was added and `package.json` did not change (docs/adr/0043 §7).

The fonts are self-hosted and are not third-party code: their licences are in `public/fonts/OFL-*.txt` and `assets/FONT-LICENSES.md`.
Nothing on the site is fetched from a third-party origin at run time (`scripts/browser-flow.mjs`, group "privacy", measures that claim).
