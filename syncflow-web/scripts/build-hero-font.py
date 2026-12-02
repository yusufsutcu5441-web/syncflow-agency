#!/usr/bin/env python3
"""
Builds the hero headline's own font: the glyphs of that one sentence, in the one weight it is set in, small enough to travel inside the
stylesheet (docs/adr/0043 §3). Run it after scripts/build-bodoni-fonts.py, and whenever the headline's words change:

    python scripts/build-hero-font.py

Why a second font file at all. The headline is the largest text on the site (112 px) and the first thing painted. Every other piece of
text on the page can wait for its web font, because the fallback faces in app/globals.css are measured to match the real ones and a late
swap then moves nothing: a box is held by its line-height and its own padding, and an ink difference of a hundredth of an em is a
fraction of a pixel at 16 px. At 112 px the same hundredth is a pixel and a half. Measured on 02.12.2026, against the six bold serifs
installed on this machine, the closest of them (Cambria Bold) still puts the top of a 'b' 1.6 px and the foot of a 'y' 2.6 px away from
Bodoni's, and Georgia Bold - the one whose widths match - is 3 px out at the left of a 'W'. A browser scores a layout shift on the
painted area of the text, so those pixels are a shift: 0.0014, where the gate asks for a figure that prints as 0.0000 (and neither a
clip-path, nor paint containment, nor a box held still at both edges changes it - all three were tried and measured).

The only thing that removes it is for the headline never to be painted in a substitute. So the headline's own glyphs ship with the
stylesheet, as a data URI: no request, nothing to wait for, no swap, and the largest text on the page is drawn in the real face in the
first frame instead of the second. The price is about 8 KB of stylesheet, which is less than the 17 KB the opsz axis cost before it was
pinned, and it is paid once for every page rather than per font file.

The character set is read out of the message files, not written here, so a change to the headline is carried into the font by this
script and cannot be forgotten silently: a character the subset does not cover falls through to the full Bodoni Moda file, which is a
network request again, and the build prints what it covered so that a reviewer can see it.
"""
import base64
import io
import json
import os
import sys

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
FONTS = os.path.join(ROOT, 'public', 'fonts')
OUT_DIR = os.path.join(ROOT, 'assets', 'hero-subset')
OUT_CSS = os.path.join(ROOT, 'app', 'fonts-hero.css')

# The axis values the design draws the headline at: the sturdy optical cut (Bodoni Moda's own default) at the display weight.
OPSZ = 11
WGHT = 800

# The public languages. A draft language keeps the English headline, which these cover; the gate answers 404 for the drafts anyway.
LANGS = ('en', 'tr')
# The hero's two lines. The star marks the accented word, which is set in the italic of the same cut.
KEYS = ('title1', 'title2')


def headline_characters() -> set:
    chars = {' '}
    for lang in LANGS:
        path = os.path.join(ROOT, 'messages', f'{lang}.json')
        with io.open(path, encoding='utf-8') as handle:
            hero = json.load(handle).get('Hero', {})
        for key in KEYS:
            if key not in hero:
                sys.exit(f'{lang}.json: Hero.{key} is missing; the headline is what this font is for')
            chars |= set(hero[key].replace('*', ''))
    return chars


def build(src_name: str, out_name: str, chars: set) -> tuple[str, int]:
    src = os.path.join(FONTS, src_name)
    if not os.path.exists(src):
        sys.exit(f'missing source: {src} (run scripts/build-bodoni-fonts.py first)')
    font = TTFont(src)
    axes = {a.axisTag for a in font['fvar'].axes} if 'fvar' in font else set()
    pins = {'wght': WGHT}
    if 'opsz' in axes:
        pins['opsz'] = OPSZ
    static = instancer.instantiateVariableFont(font, pins, inplace=False, updateFontNames=False)
    options = subset.Options()
    options.layout_features = ['*']          # keep kerning and the standard shaping features of the cut
    options.name_IDs = ['*']                 # keep the name records, so the file still says what it is
    options.name_legacy = True
    options.notdef_outline = True
    options.recalc_bounds = True
    options.drop_tables += ['DSIG']
    subsetter = subset.Subsetter(options=options)
    subsetter.populate(text=''.join(sorted(chars)))
    subsetter.subset(static)
    # Every character of the headline has to be IN the file, or that character falls through to the full Bodoni Moda file at run time,
    # which is a request again and a swap again. The two shipped files are split by range (latin and latin-ext), so a headline that
    # one day takes a Turkish letter belongs in the other file: this says so instead of shipping a font that silently covers a space.
    covered = set()
    for table in static['cmap'].tables:
        covered |= set(chr(c) for c in table.cmap)
    missing = sorted(c for c in chars if c not in covered)
    if missing:
        sys.exit(
            f"{out_name}: {len(missing)} character(s) of the headline are not in {src_name}: "
            + ' '.join(f'{c!r} (U+{ord(c):04X})' for c in missing)
            + '. The shipped Bodoni files are split by range; take these from the other file (latin-ext) and declare a second face.'
        )
    static.flavor = 'woff2'
    os.makedirs(OUT_DIR, exist_ok=True)
    out = os.path.join(OUT_DIR, out_name)
    static.save(out)
    return out, os.path.getsize(out)


def main() -> None:
    chars = headline_characters()
    printable = ''.join(sorted(c for c in chars if c != ' '))
    # The latin file, not latin-ext: the split files carry different ranges, and both headlines are plain ASCII today (the Turkish
    # one included). The coverage check in build() is what holds that true if the words ever change.
    roman, roman_size = build('bodoni-moda-latin-v2.woff2', 'bodoni-hero-800.woff2', chars)
    italic, italic_size = build('bodoni-moda-latin-italic-v2.woff2', 'bodoni-hero-800-italic.woff2', chars)
    faces = []
    for path, style in ((roman, 'normal'), (italic, 'italic')):
        with io.open(path, 'rb') as handle:
            data64 = base64.b64encode(handle.read()).decode('ascii')
        faces.append(
            "@font-face {\n"
            "  font-family: 'Bodoni Hero';\n"
            f"  font-style: {style};\n"
            f"  font-weight: {WGHT};\n"
            "  font-display: block;\n"
            f"  src: url(data:font/woff2;base64,{data64}) format('woff2');\n"
            "}\n"
        )
    header = (
        "/* GENERATED by scripts/build-hero-font.py - do not edit by hand.\n"
        "\n"
        "   The hero headline's own glyphs, inside the stylesheet. Bodoni Moda (SIL OFL 1.1, licence in public/fonts/OFL-bodoni-moda.txt),\n"
        f"   instanced at opsz {OPSZ} and wght {WGHT} and subset to the {len(chars)} characters the headline uses in English and Turkish:\n"
        f"   {printable} and the space.\n"
        "\n"
        "   font-display: block, and it costs nothing: the bytes are already here when the rule is read, so the headline is painted in\n"
        "   the real face in the first frame and is never painted in a substitute. That is the whole reason this file exists - at 112 px\n"
        "   the difference between two typefaces' ink is 3 px, and a browser scores that as a layout shift (docs/adr/0043 §7, and the\n"
        "   long form in scripts/build-hero-font.py). Everything else on the page keeps the measured fallback faces and swaps as usual.\n"
        f"   Sizes: roman {roman_size} B, italic {italic_size} B; as text in this file, about {(roman_size + italic_size) * 4 // 3 // 1024} KB. */\n"
        "\n"
    )
    with io.open(OUT_CSS, 'w', encoding='utf-8', newline='\n') as handle:
        handle.write(header + '\n'.join(faces))
    print(f'characters ({len(chars)}): {printable} + space')
    print(f'roman  {os.path.relpath(roman, ROOT)}  {roman_size} B')
    print(f'italic {os.path.relpath(italic, ROOT)}  {italic_size} B')
    print(f'wrote  {os.path.relpath(OUT_CSS, ROOT)}  {os.path.getsize(OUT_CSS)} B')


if __name__ == '__main__':
    main()
