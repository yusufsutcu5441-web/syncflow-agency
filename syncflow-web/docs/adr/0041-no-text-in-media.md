# ADR 0041: Medyanın içinde metin yok

- **Durum:** Uygulandı, 01.12.2026 (dal `prototip-d3`, yayında değil).
- **Karar (sahibin S1 talimatı, 01.12.2026):** sitenin sunduğu hiçbir medyanın — video, poster, fotoğraf, film karesi, görsel — piksellerinde
  okunabilir sözcük olmaz. Metin HTML'de durur ve sayfanın diliyle değişir; en ↔ tr geçişinde medya aynı kalır, yalnız metin değişir.
  Bilinçli tek istisna, dile göre ayrı çizilen paylaşım kartı (`/og`, docs/adr/0040'ın 01.12.2026 kararı): başlığı taşır, dille değişir.

## Denetim (önce)

Envanter, FEATURE derlemesinin işlenmiş HTML'inden sayfa ve dil başına (`<video>`, `poster`, `<img>`/`<source>`, `og:image`) ve depodaki
dosyalardan çıkarıldı; her dosya Windows OCR ile (en-US ve tr; videolar kare başına) okundu:

| Medya | Nerede | Metin |
|---|---|---|
| `public/media/clips/estate-5`, `clinic-5`, `law-5` (.mp4/.webm/.webp) ve dikey `estate-m-5`, `clinic-m-5`, `law-m-5` | hiçbir sayfada değil (D3 kartlar fotoğraf oldu; kırılım sayfalarında medya yoktu); yalnız depoda ve sunucuda | **VAR**: her karede kurgusal firmanın başlıkları, menüleri, alan adı, "ÖRNEK TASARIM" damgası (20–80 sözcük/kare) |
| `public/media/clips/monolith-5` (.mp4/.webm/.webp) | `/teknik` Mimari (SceneVideo) | yok (0 sözcük, üç kare) |
| `public/film/scene-0..3(-portrait).webp` | `/teknik` Film (WebGL yedeği) | yok |
| `public/photos/S1–S5` (AVIF + WebP, tüm genişlikler) | ana sayfa hero, üç kart, kapanış | yok |
| `public/brand/logo-512.png`, `app/icon.svg` | manifest, simge | yok (çizim "S", `<text>` yok) |
| `assets/og-s1.jpg` | paylaşım kartının fotoğrafı | yok |
| `assets/og-ar.png`, `/og?locale=…` | `og:image` (dile göre) | başlık, bilinçli istisna |

## Düzeltme (sonra)

1. Altı konsept site kaydı (18 dosya, ≈ 10,9 MB) depodan silindi; adları `/media` bir hafta önbelleklendiği için 404 kilidinde (smoke, live-check).
   `lib/clips.ts` yalnız `monolith`'i eşler; `SceneVideo` tek filmi oynatır. Metinsiz, sessiz bir hero döngüsü sonraki aşamaya bırakıldı.
2. Yerine D3 fotoğrafları ve CSS hareketi: ana sayfa kartları zaten S2–S4 fotoğraflarıyla (M6 yavaş ölçek, `card-unveil` clip-path açılışı);
   kırılım sayfaları ve ana sayfadaki kırılım diyaloğu artık sektörün fotoğrafının geniş kırpımını (`S2w`, `S3w`, `S4w`, 2:1,
   `scripts/build-photos.mjs`) başlığın üstünde gösterir: `clip-path` ile alttan açılır (1 s), 1,035'ten 1'e yerleşir (1,4 s); azaltılmış
   harekette ve baskıda kapalı; kutu önceden ayrılmış (CLS 0). Alt metin kartın `photoAlt`'ı.
3. Test: `scripts/media-text-check.mjs` (+ `scripts/ocr-windows.ps1`) kapının dördüncü adımı — her görseli ve her videonun üç karesini
   Windows OCR ile (en-US + tr) okur, **tek metin satırı** kırmızı; araç yoksa atlamaz, düşer. SVG'lerde `<text>` yasak. Metin tanımı betikte
   sabittir, ayar değildir: sözcük biçiminde (tümü küçük, tümü büyük ya da baş harfi büyük) ≥ 4 harfli bir simge taşıyan ya da ≥ 2 harfli iki
   simge taşıyan bir satır. Kalibrasyon (01.12.2026): silinen altı kaydın her karesi ve posteri 7–31 böyle satır okutuyor; fotoğraflar, film
   sahneleri, monolith kareleri ve logo sıfır. Tanımın dışarıda bıraktığı, motorun dokulardan ürettiği 1–3 karakterlik tek simgeler ("Dui",
   "lif", "1/1/1/31") ve karışık harfli diziler ("üiLİ": kütüphane fotoğrafının kitap sırtları); bunları hiçbir okur okuyamaz, gerçek bir sözcük
   de hiçbir zaman o kadar kısa, karışık ve yalnız değildir. `--files` ile aday bir dosya depoya eklenmeden sınanır.
   faz2 G5: klasörde yalnız `monolith-5`, `lib/clips.ts` yalnız monolith, `/media/clips`'e başka başvuru yok, denetim betiği kapıda.
   smoke/live-check: kırılım sayfası fotoğrafı ve videosuzluğu; silinen altı ad 404.
4. Dil geçişi kanıtı: `strateji/site-yama/prototip-d3-ekran/dil-gecisi/` — aynı sayfa en ve tr yan yana (ana sayfa, kartlar, kırılım,
   /teknik) ve sayfa başına medya adreslerinin kümesi (aynı).

## Kalan

- Paylaşım kartı başlık taşır (istisna, yukarıda). Logo bir çizimdir (`S`), harf değil.
- `remotion/` sahneleri ve `scripts/render-film.mjs` depoda durur (eski üretim hattı; artık hiçbir sahne işlenmez).
