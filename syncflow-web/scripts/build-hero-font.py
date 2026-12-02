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

# The languages whose pages answer, and the ones that only the design audit's seven-language build opens. Both belong here: the audit
# loads the draft pages too, and a character the subset misses is a request and a swap on that page (measured 02.12.2026: the French
# draft keeps the longer English headline of ADR 0040, whose L, x and y were outside an 18-character subset, and its headline moved
# 0.0094 while the English and Turkish ones moved nothing).
PUBLIC_LANGS = ('en', 'tr')
# The hero's two lines. The star marks the accented word, which is set in the italic of the same cut.
KEYS = ('title1', 'title2')


def headline_characters() -> dict:
    """Every message file's headline characters, by language."""
    out = {}
    for name in sorted(os.listdir(os.path.join(ROOT, 'messages'))):
        if not name.endswith('.json'):
            continue
        lang = name[:-5]
        with io.open(os.path.join(ROOT, 'messages', name), encoding='utf-8') as handle:
            hero = json.load(handle).get('Hero', {})
        chars = set()
        for key in KEYS:
            if key not in hero:
                if lang in PUBLIC_LANGS:
                    sys.exit(f'{name}: Hero.{key} is missing; the headline is what this font is for')
                continue
            chars |= set(hero[key].replace('*', ''))
        out[lang] = chars
    for lang in PUBLIC_LANGS:
        if lang not in out:
            sys.exit(f'messages/{lang}.json is missing')
    return out


def source_coverage(src_name: str) -> set:
    """The characters the shipped Bodoni file has at all."""
    font = TTFont(os.path.join(FONTS, src_name))
    covered = set()
    for table in font['cmap'].tables:
        covered |= set(chr(c) for c in table.cmap)
    return covered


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
    per_lang = headline_characters()
    source = 'bodoni-moda-latin-v2.woff2'
    covered = source_coverage(source)
    # What this face can draw at all. The Arabic, Russian and Chinese headlines are not set in Bodoni on their own pages (Amiri,
    # Jost's Cyrillic and the system's own CJK face draw them), so their characters are reported here and left out, not failed on.
    wanted = set(' ').union(*per_lang.values())
    chars = {c for c in wanted if c in covered}
    outside = sorted(wanted - chars)
    missing_public = sorted(c for lang in PUBLIC_LANGS for c in per_lang[lang] if c not in chars)
    if missing_public:
        sys.exit('the public headline uses characters this face does not have: ' + ' '.join(f'{c!r}' for c in missing_public))
    if outside:
        langs = sorted(lang for lang, cs in per_lang.items() if cs - chars)
        print(f'outside this face ({len(outside)} characters, from {", ".join(langs)}): drawn by another family on those pages')
    printable = ''.join(sorted(c for c in chars if c != ' '))
    # The latin file, not latin-ext: the split files carry different ranges, and every headline this face draws is plain ASCII today
    # (the Turkish one included). The coverage check in build() is what holds that true if the words ever change.
    roman, roman_size = build(source, 'bodoni-hero-800.woff2', chars)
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
        f"   instanced at opsz {OPSZ} and wght {WGHT} and subset to the {len(chars)} characters every headline this face draws uses:\n"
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
    print(f'characters ({len(chars)}) from {len(per_lang)} message files: {printable} + space')
    print(f'roman  {os.path.relpath(roman, ROOT)}  {roman_size} B')
    print(f'italic {os.path.relpath(italic, ROOT)}  {italic_size} B')
    print(f'wrote  {os.path.relpath(OUT_CSS, ROOT)}  {os.path.getsize(OUT_CSS)} B')


if __name__ == '__main__':
    main()
