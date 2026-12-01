#!/usr/bin/env python3
"""
Builds the share card's Latin fonts (app/og/route.tsx; prototype D3, docs/adr/0040) from the site's own font files (needs: pip install fonttools brotli).

satori reads one static instance, not an axis, and one file per face. public/fonts holds the variable subsets the pages use (Bodoni Moda latin and
latin-ext, upright and italic; Jost latin and latin-ext; SIL OFL 1.1, public/fonts/OFL-bodoni-moda.txt and OFL-jost.txt). Each pair is instanced at
the card's weight (Bodoni Moda 400 at optical size 96, Jost 400), the latin and latin-ext halves are merged into one file, and the result is cut to the
characters the Latin cards draw: Hero.title1, Hero.title2 and Meta.ogSubtitle of en, tr, de, fr and es, digits, punctuation and the domain.

    python scripts/build-og-latin-fonts.py

Writes assets/og-bodoni-moda-400.ttf, assets/og-bodoni-moda-400-italic.ttf and assets/og-jost-400.ttf (assets/FONT-LICENSES.md lists them).
scripts/check-fonts.py fails when a card string needs a character these files do not have, so a copy change never prints an empty box unnoticed.
"""
import io
import json
import os
import sys
import tempfile

from fontTools import subset
from fontTools.merge import Merger
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

sys.stdout.reconfigure(encoding='utf-8')
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
FONTS = os.path.join(ROOT, 'public', 'fonts')
ASSETS = os.path.join(ROOT, 'assets')
LATIN_CARD_LOCALES = ('en', 'tr', 'de', 'fr', 'es')
EXTRA = "0123456789 .,:;!?-–—·()«»“”‘’\"'/&+%@syncflow.agency"


def card_text():
    chars = set(EXTRA)
    for locale in LATIN_CARD_LOCALES:
        with io.open(os.path.join(ROOT, 'messages', '%s.json' % locale), encoding='utf-8') as handle:
            data = json.load(handle)
        for text in (data['Hero']['title1'], data['Hero']['title2'], data['Meta']['ogSubtitle']):
            chars.update(text.replace('*', ''))
    return ''.join(sorted(chars))


def static_instance(path, axes):
    font = TTFont(path)  # a woff2 file is decompressed on load (brotli)
    if 'fvar' in font:
        font = instancer.instantiateVariableFont(font, axes, inplace=False, updateFontNames=False)
    font.flavor = None
    return font


def build(out_name, files, axes, text):
    with tempfile.TemporaryDirectory() as tmp:
        parts = []
        for i, name in enumerate(files):
            part = os.path.join(tmp, '%d.ttf' % i)
            instance = static_instance(os.path.join(FONTS, name), axes)
            instance.save(part)
            instance.close()
            parts.append(part)
        merged = Merger().merge(parts) if len(parts) > 1 else TTFont(parts[0])
        merged_path = os.path.join(tmp, 'merged.ttf')
        merged.save(merged_path)
        merged.close()  # Windows will not delete a file that is still open

        options = subset.Options()
        options.flavor = None
        options.name_IDs = ['*']
        options.name_legacy = True
        options.name_languages = ['*']
        options.layout_features = ['*']
        options.notdef_outline = True
        font = subset.load_font(merged_path, options)
        cutter = subset.Subsetter(options)
        cutter.populate(text=text)
        cutter.subset(font)
        out = os.path.join(ASSETS, out_name)
        font.save(out)
        cmap = set(font.getBestCmap())
        glyphs = len(font.getGlyphOrder())
        font.close()
        missing = sorted(ch for ch in text if not ch.isspace() and ord(ch) not in cmap)
        print('%s: %d bytes, %d glyphs%s' % (out_name, os.path.getsize(out), glyphs, (', MISSING %r' % missing) if missing else ''))
        return missing


if __name__ == '__main__':
    text = card_text()
    problems = []
    problems += build('og-bodoni-moda-400.ttf', ['bodoni-moda-latin-v1.woff2', 'bodoni-moda-latin-ext-v1.woff2'], {'wght': 400, 'opsz': 96}, text)
    problems += build('og-bodoni-moda-400-italic.ttf', ['bodoni-moda-latin-italic-v1.woff2', 'bodoni-moda-latin-ext-italic-v1.woff2'], {'wght': 400, 'opsz': 96}, text)
    problems += build('og-jost-400.ttf', ['jost-latin-v1.woff2', 'jost-latin-ext-v1.woff2'], {'wght': 400}, text)
    if problems:
        print('NOT COVERED: %r' % sorted(set(problems)))
        sys.exit(1)
    print('OK: every character of the Latin cards is in the three files.')
