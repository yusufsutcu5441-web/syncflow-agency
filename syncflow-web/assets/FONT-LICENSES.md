# Fonts in this folder (share cards, app/og/route.tsx)

| File | Font | License |
|---|---|---|
| `og-bodoni-moda-400.ttf` | Bodoni Moda, a static Regular (weight 400, optical size 96) cut by `scripts/build-og-latin-fonts.py` from the site's own variable subsets (`public/fonts/bodoni-moda-latin-v1.woff2` + `-latin-ext-v1.woff2`), holding only the Latin share cards' characters | SIL Open Font License 1.1, Copyright 2019 The Bodoni Moda Project Authors (`public/fonts/OFL-bodoni-moda.txt`) |
| `og-bodoni-moda-400-italic.ttf` | Bodoni Moda Italic, the same cut of the italic subsets, for the headline's accent word | SIL Open Font License 1.1, as above |
| `og-jost-400.ttf` | Jost, a static Regular (weight 400) cut the same way from `public/fonts/jost-latin-v1.woff2` + `-latin-ext-v1.woff2`, for the subtitle and the domain | SIL Open Font License 1.1, Copyright 2020 The Jost Project Authors (`public/fonts/OFL-jost.txt`) |
| `og-noto-sans-sc-700.otf` | Noto Sans SC Bold, a subset holding only the Chinese share card's characters (`scripts/build-og-fonts.py`) | SIL Open Font License 1.1, Copyright The Noto Project Authors |
| `og-noto-sans-arabic-600.ttf` | Noto Sans Arabic SemiBold, a subset of the Arabic share card's characters; no longer drawn (the Arabic card is set in the site's Amiri and IBM Plex Sans Arabic files since 01.12.2026), kept with `scripts/build-og-fonts.py` | SIL Open Font License 1.1, Copyright The Noto Project Authors |

The subsets are modified versions of the original fonts (glyphs removed, a static instance taken from a variable font), kept under the same license;
the license text and URL stay in each file's `name` table. Full text: https://openfontlicense.org/open-font-license-official-text/. The fonts are not
sold on their own.

`og-s1.jpg` is the right part of the hero photograph S1 (Unsplash License, Pawel Czerwinski; `lib/photo-credits.ts`, `docs/IMAGE-CREDITS.md`).
`og-ar.png` is a picture of text set in Amiri and IBM Plex Sans Arabic over the same photograph; `og-ar.json` records the strings it was rendered from
(`scripts/check-fonts.py` compares it with `messages/ar.json`).
