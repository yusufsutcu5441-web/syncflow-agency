# ADR 0045: Satır kırma — tek kelimelik son satır yok

Tarih: 02.12.2026. Durum: öneri, dal `sinema`. Sahibin cümlesi (23:46): "yazı fontları daha düzgün olabilir".

## Karar

`@layer base` içine iki kural: `h1–h4 { text-wrap: balance }` ve `p, li, dd, figcaption, blockquote { text-wrap: pretty }`. Katman içinde oldukları için kendi `text-wrap` değerini koyan bileşen kuralları (`.chapter-line`, `.bd-title` vb.) eskisi gibi kazanır.

## Ölçüm

Playwright, 1440 ve 390 px, /tr, /tr/teknik, /tr/showcase/estate: son satırı tek kelime olan blok sayısı **27 → 6**. Kalan 6 bilinçli: iki cümlelik başlıklarda zorunlu satır sonu ve "100 · 100 · 100" skor satırı.

## Kapsam

Yazı tipi, ağırlık, boyut, renk, hareket değişmedi. Yalnız satır kırma. Yazı boyu değişmediği için yer tutucu (`--cv`) ve gecikmeli yazı takası kapıları etkilenmez; yine de kapı bir kez koşmalı.
