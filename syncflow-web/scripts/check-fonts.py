#!/usr/bin/env python3
"""
Font coverage guard (needs: pip install fonttools brotli).

The site ships two self-hosted faces (public/fonts, from the fontsource packages, docs/adr/0040 §3.2): Bodoni Moda for every headline, number and
the italic accent word (latin + latin-ext, upright and italic) and Jost for every word of text and interface (latin + latin-ext; a cyrillic file for
a future Russian page), plus Syne (the film's chapter words in capitals, on /teknik, fetched when the film is near).

This script fails when any character used in the Latin-script messages (en tr de fr es) is missing from Jost (latin + latin-ext) or from Bodoni
Moda (latin + latin-ext), because any string may be set in either face and a missing glyph would silently render in the fallback; and when a
chapter word is not covered by Syne once capitalised. Run it whenever you add a language or change copy:
    python scripts/check-fonts.py
"""
import glob
import json
import os
import re
import sys

# The console of a Turkish Windows is cp1254: the report prints characters outside it (the missing ones), so write UTF-8.
sys.stdout.reconfigure(encoding='utf-8')

from fontTools.ttLib import TTFont

root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')


def cmap(*names):
    out = set()
    for name in names:
        out |= set(TTFont(os.path.join(root, 'public', 'fonts', name)).getBestCmap())
    return out


jost_latin = cmap('jost-latin-v1.woff2')
jost = jost_latin | cmap('jost-latin-ext-v1.woff2')
bodoni = cmap('bodoni-moda-latin-v1.woff2', 'bodoni-moda-latin-ext-v1.woff2')
bodoni_italic = cmap('bodoni-moda-latin-italic-v1.woff2', 'bodoni-moda-latin-ext-italic-v1.woff2')
# A character counts as covered only when BOTH families (and the italic) have it: any string may be set in any of them.
covered = jost & bodoni & bodoni_italic
turkish_only = jost - jost_latin
syne = cmap('syne-latin-v1.woff2', 'syne-latin-ext-v1.woff2')

# Arabic, Chinese and Japanese are set in system font stacks on purpose (app/globals.css :lang rules), so the two faces are not
# expected to cover them. These symbols are drawn by the system symbol font if a face lacked them; listing them keeps that a
# decision instead of a silent fallback.
SYSTEM_FONT_LOCALES = {'ar', 'zh', 'ja', 'ru'}  # ru: the text is Jost's cyrillic file, the headlines a system serif (Bodoni Moda has no Cyrillic)
SYMBOL_FALLBACK = {'⌘', '≤'}  # keyboard hint and the less-or-equal sign (a tolerance in the studio notes): neither face has them; the system symbol font draws them

missing = {}
turkish_use = {}


def strings(node):
    if isinstance(node, dict):
        for value in node.values():
            yield from strings(value)
    else:
        yield node


for path in sorted(glob.glob(os.path.join(root, 'messages', '*.json'))):
    locale = os.path.basename(path)[:-5]
    if locale in SYSTEM_FONT_LOCALES:
        continue
    with open(path, encoding='utf-8') as handle:
        data = json.load(handle)
    for text in strings(data):
        text = re.sub(r'<[^>]+>', '', text)  # rich-text tags
        text = re.sub(r'\{[^}]+\}', '', text)  # ICU placeholders
        for ch in text:
            if ch.isspace() or ch in SYMBOL_FALLBACK:
                continue
            if ord(ch) not in covered:
                missing.setdefault(ch, set()).add(locale)
            if ord(ch) in turkish_only:
                turkish_use.setdefault(locale, set()).add(ch)

if missing:
    for ch, locales in sorted(missing.items()):
        print('NOT COVERED: %r U+%04X in %s' % (ch, ord(ch), ', '.join(sorted(locales))))
    sys.exit(1)

print('OK: every character in the Latin-script messages (en tr de fr es) is in Jost and in Bodoni Moda (latin + latin-ext, italic included).')
for locale, chars in sorted(turkish_use.items()):
    print('  %s uses glyphs from the latin-ext files: %s' % (locale, ''.join(sorted(chars))))

# ── Syne (docs/adr/0014) only sets the film's chapter words, in capitals, so it is checked against exactly those. ──
gaps = {}
for path in sorted(glob.glob(os.path.join(root, 'messages', '*.json'))):
    locale = os.path.basename(path)[:-5]
    if locale in SYSTEM_FONT_LOCALES:
        continue
    with open(path, encoding='utf-8') as handle:
        film = json.load(handle).get('Film', {})
    for n in range(1, 5):
        word = film.get('c%dWord' % n)
        if word is None:
            continue
        # text-transform: uppercase, with Turkish dotted/dotless i rules under lang="tr"
        word = word.replace('i', 'İ').upper() if locale == 'tr' else word.upper()
        for ch in word:
            if not ch.isspace() and ord(ch) not in syne:
                gaps.setdefault(ch, set()).add(locale)

if gaps:
    for ch, locales in sorted(gaps.items()):
        print('NOT COVERED by Syne: %r U+%04X in %s' % (ch, ord(ch), ', '.join(sorted(locales))))
    sys.exit(1)
print('OK: the film chapter words in capitals (Syne) are covered in en tr de fr es.')

# ── Share cards (docs/adr/0026-share-cards-in-arabic-and-chinese.md) ──
# app/og/route.tsx draws the Chinese card on request with a subset of Noto Sans SC that holds only the card's characters, and serves the Arabic card
# as a PNG rendered once from messages/ar.json. A copy change must not print empty boxes or leave a card that says something the page no longer does.
import hashlib


def card_strings(locale):
    with open(os.path.join(root, 'messages', '%s.json' % locale), encoding='utf-8') as handle:
        data = json.load(handle)
    return [data['Hero']['title1'], data['Hero']['title2'], data['Meta']['ogSubtitle']]


zh_font = set(TTFont(os.path.join(root, 'assets', 'og-noto-sans-sc-700.otf')).getBestCmap())
zh_gaps = sorted({ch for text in card_strings('zh') for ch in text if not ch.isspace() and ord(ch) not in zh_font})
if zh_gaps:
    for ch in zh_gaps:
        print('NOT COVERED by the Chinese card font: %r U+%04X (rebuild: python scripts/build-og-fonts.py <NotoSansArabic-SemiBold.ttf> <NotoSansSC-Bold.otf>)' % (ch, ord(ch)))
    sys.exit(1)
print('OK: the Chinese share card font covers the card text.')

# The Latin cards (en tr de fr es): Bodoni Moda 400 upright and italic for the headline, Jost 400 for the subtitle and the domain, cut by
# scripts/build-og-latin-fonts.py from the site's own files; every character of the three strings must be in all three.
latin_fonts = {name: set(TTFont(os.path.join(root, 'assets', name)).getBestCmap()) for name in ('og-bodoni-moda-400.ttf', 'og-bodoni-moda-400-italic.ttf', 'og-jost-400.ttf')}
latin_gaps = sorted({(name, ch, locale) for locale in ('en', 'tr', 'de', 'fr', 'es') for text in card_strings(locale) + ['syncflow.agency'] for ch in text if not ch.isspace() and ch != '*' for name, cmap in latin_fonts.items() if ord(ch) not in cmap})
if latin_gaps:
    for name, ch, locale in latin_gaps:
        print('NOT COVERED by %s: %r U+%04X (%s; rebuild: python scripts/build-og-latin-fonts.py)' % (name, ch, ord(ch), locale))
    sys.exit(1)
print('OK: the Latin share card fonts (Bodoni Moda 400 upright and italic, Jost 400) cover the card text of en tr de fr es.')

with open(os.path.join(root, 'assets', 'og-ar.json'), encoding='utf-8') as handle:
    recorded = json.load(handle)['sha256']
current = hashlib.sha256('\n'.join(card_strings('ar')).encode('utf-8')).hexdigest()
if recorded != current:
    print('STALE: assets/og-ar.png was rendered from different Arabic text than messages/ar.json has now (run: node scripts/render-og-card-ar.mjs)')
    sys.exit(1)
print('OK: the Arabic share card (assets/og-ar.png) matches the current Arabic copy.')
