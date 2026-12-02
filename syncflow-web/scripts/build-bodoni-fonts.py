#!/usr/bin/env python3
"""
Pins the optical-size axis of the self-hosted Bodoni Moda files (docs/adr/0043, the "cinema" direction of 02.12.2026).

Why: Bodoni Moda ships two axes, wght (400-900) and opsz (6-96, default 11). With `font-optical-sizing: auto` a browser sets opsz from the
font size, so a headline at 88-112 px was drawn at opsz 96 - the display cut, whose hairlines are a few hundredths of an em wide. On a
photograph, at 800 weight, that cut reads as thin and fragile, which is what the owner rejected. The design now asks for the sturdy cut at
every size, so the axis is removed from the shipped files at its default value (11) instead of being fought with CSS alone, and the files
lose the deltas of an axis nothing uses: the four Latin files fall from 45/52/24/27 KB to about 26/30/14/16 KB.

    python scripts/build-bodoni-fonts.py

Reads the v1 files in public/fonts (the two-axis originals copied from @fontsource-variable/bodoni-moda, SIL OFL 1.1, licence in
public/fonts/OFL-bodoni-moda.txt) and writes the v2 files beside them, keeping wght variable:

    bodoni-moda-latin-v1.woff2            ->  bodoni-moda-latin-v2.woff2
    bodoni-moda-latin-italic-v1.woff2     ->  bodoni-moda-latin-italic-v2.woff2
    bodoni-moda-latin-ext-v1.woff2        ->  bodoni-moda-latin-ext-v2.woff2
    bodoni-moda-latin-ext-italic-v1.woff2 ->  bodoni-moda-latin-ext-italic-v2.woff2

The character sets, the name records and the licence records are the ones of the v1 files: nothing is added or dropped, only the axis is
pinned. app/globals.css loads the v2 files with `font-optical-sizing: none` (the two belong together: the file has no axis left to set, and
the declaration says so to a browser that reads an older cached file). scripts/check-fonts.py checks the glyph coverage of what is shipped.
"""
import os
import sys

from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
FONTS = os.path.join(ROOT, 'public', 'fonts')

# The optical size the design draws at: Bodoni Moda's own default, the sturdy text cut.
OPSZ = 11

FILES = [
    'bodoni-moda-latin-v1.woff2',
    'bodoni-moda-latin-italic-v1.woff2',
    'bodoni-moda-latin-ext-v1.woff2',
    'bodoni-moda-latin-ext-italic-v1.woff2',
]


def build(name: str) -> tuple[str, int, int]:
    src = os.path.join(FONTS, name)
    if not os.path.exists(src):
        sys.exit(f'missing source: {src}')
    out_name = name.replace('-v1.woff2', '-v2.woff2')
    out = os.path.join(FONTS, out_name)
    font = TTFont(src)
    try:
        axes = {a.axisTag: (a.minValue, a.defaultValue, a.maxValue) for a in font['fvar'].axes}
        if 'opsz' not in axes:
            sys.exit(f'{name}: no opsz axis; nothing to pin (is this already a v2 file?)')
        # Pin opsz at its default and keep wght as it is: a partial instance, so the file stays variable in weight.
        pinned = instancer.instantiateVariableFont(font, {'opsz': OPSZ}, inplace=False, updateFontNames=False)
        pinned.flavor = 'woff2'
        pinned.save(out)
        left = [a.axisTag for a in pinned['fvar'].axes] if 'fvar' in pinned else []
        pinned.close()
        if left != ['wght']:
            sys.exit(f'{out_name}: axes after pinning are {left}, expected only wght')
        return out_name, os.path.getsize(src), os.path.getsize(out)
    finally:
        font.close()


def main() -> None:
    total_before = total_after = 0
    for name in FILES:
        out_name, before, after = build(name)
        total_before += before
        total_after += after
        print(f'{out_name}: {after / 1024:.1f} KB (was {before / 1024:.1f} KB, opsz pinned at {OPSZ}, wght kept)')
    print(f'four Latin files: {total_after / 1024:.1f} KB, {(1 - total_after / total_before) * 100:.0f} % smaller')


if __name__ == '__main__':
    main()
