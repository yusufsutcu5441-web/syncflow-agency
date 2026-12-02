# ADR 0043: "Sinema" yönü — kalın yazı, 4K sahneler, hero videosu ve hareket katmanı

- **Durum:** Uygulandı, 02.12.2026 (dal `sinema`, `proje-sahneler` ucundan; etiket `pre-sinema` = 94654ad; push yok, dağıtım yok).
- **Dayanak:** sahibin 02.12.2026 05:51 emri, bire bir: "berbat bir websitesi olmuş; daha BOLD bir font seç; geçiş animasyonları, 4K görseller,
  video animasyonlar, lüks popüler efektlere yönel." İkinci emri (02:22): önce site biter, gözetimsiz. Brief: `strateji/site-yama/CC-PROMPT-SINEMA.md`
  (v3); boyutların tek kaynağı `strateji/sinema/hedef/SINEMA-HEDEF.html`, hedef ekranlar `sinema_fold.png` ve `sinema_full.png`.
- **Neyi değiştirir:** ADR 0040 §5'in yasakları (Lenis, kaydırma efektleri, video) bu işte serbesttir, şartlarıyla; ADR 0042'nin B-1 (pafta çerçevesi),
  B-2 (`DrawingOverlay`) ve B-3 (`SpecPlate`) maddeleri KALKAR; "Sessiz tasarım" iddiası yanlışa düştüğü için yeniden yazıldı. Palet, aileler
  (Bodoni Moda + Jost), anayasa, kapı eşikleri, "Concept study" etiketi, "üretilmiş render" beyanı ve ADR 0041 (medyada metin yok) yürürlükte.

## Kararlar

### 1. Yazı: kalın, optik eksen sabit (C seçeneği)
- İnce görünümün ölçülebilir sebebi: Bodoni Moda iki eksenlidir (wght 400–900, opsz 6–96, varsayılan 11) ve `font-optical-sizing: auto` ekseni
  punto boyutundan kuruyordu; 112 px başlık opsz 96'da, yani kıl çizgili display kesiminde çiziliyordu. `scripts/build-bodoni-fonts.py` ekseni
  yayınlanan dosyalarda 11'e sabitler (fontTools, depodaki v1 dosyalarından; wght değişken kalır): dört Latin dosyası 45/52/24/27 KB'tan
  25/30/14/16 KB'a iner (%44 küçülme) ve her kural `font-optical-sizing: none` der.
- Ölçek: başlık ve rakamlar 800; H1 `clamp(44px, 7.8vw, 112px)`, satır .94, aralık -.015em, ilk "W" -.075em (ölçüldü: sonraki harfe boşluk 0 px,
  EN ve TR); H2 ≤ 80 px (statement 92); H3 ≤ 54; rakamlar ≤ 150/140; gövde Jost 400 18–21 px; etiket 12 px .2em.
- Yedek yüz: Georgia Bold ve Georgia Bold Italic ölçülerek eklendi (size-adjust %97,2 ve %92,5; ascent/descent sitenin kendi dizeleriyle
  02.12.2026'da ölçüldü), böylece geç gelen yazı tipi satır kutusunu kaydırmaz.
- Ön yükleme tek dosya: başlığın çizildiği `bodoni-moda-latin-v2.woff2`. İlk yük yazı baytı: **126 KB → 81 KB (EN)**, 112 KB (TR); bütçe 90 / 130.

### 2. Görseller: 4K merdiven
- Kaynak `strateji/sinema/masters` (5 × 3840×2400, depoya girmez). Hero ve kapanış 3840/2880'e, kartlar 2880'e, telefon kırpımı 1200'e çıkar;
  yukarı ölçekleme yok. Kalite 70; yalnız en grenli sahne (1046) kart dosyası bütçeyi aştığı için 60 (ölçüldü: 396 KB → 248 KB, bütçe 260).
- Baytlar (AVIF, 1440 px sayfanın yüklediği): hero 1440 **41 KB** (bütçe 160), 2160 86 (320), 2880 144 (520), 3840 268 (900); telefon 800 35 (70),
  1200 73 (130); kartlar 960 87/19/37 (110), 1920 248/70/164 (260); kapanış 1440 31 (140), 2880 118 (480). İlk ekran **41 KB** (250), sayfa (DPR 1)
  **183 KB** (900).
- Satırlar masaüstünde 2:1, telefonda 4:5 kırpımı gösterir: yatay bir kutuda dikey dosya en düz bandına kırpılıyordu (klinik sahnesi kart
  denetiminde 92 aralık okudu, geniş kırpımda 109; taban 100).

### 3. Hero: tam ekran sahne, perde ölçülür
- `min-height: clamp(640px, 100svh, 1000px)`, sahne tam taşar (`object-position: 74% 50%`), üstünde mürekkep jetonundan iki gradyan (brief'in
  `rgba(42,33,24,…)` değerleri bu jetonun şeffaflıkla karışımıdır) + header bandı için üçüncü gradyan. Pafta, çizim katmanı ve künye kalktı.
- Kontrast ölçülür (poster, videonun ilk ve son karesi, 1440 ve 390): ölçüm önce YANLIŞTI — Chrome `color-mix()` için `color(srgb 0–1)` döndürür,
  test onu 0–255 okuyordu (1,41:1 raporlanan yerde gerçek 6,6:1). Düzeltildikten sonra üç perde koyulaştırıldı (kural: perde koyulaşır, yazı rengi
  değişmez): kapanış perdesi, telefon perdesi ve telefonda header bandı. Ölçülen en düşük: masaüstü poster **5,10:1**, video ilk/son kare **5,13:1**,
  kapanış **5,54:1**, telefon **4,92:1**; H1 her yerde ≥ 6,0:1 (büyük yazı tabanı 3:1).

### 4. Yerleşim
Hero → Marquee → Statement → üç proje satırı → koyu geçit (ölçülen sayılar + süreç) → kapanış → footer. Tuvalde tek koyu blok var; sitede oraya
konacak iki bölüm var (Teknik özet ve Süreç) ve ikisi tek bir mürekkep alanı olarak okunuyor. Kapanış cümlesi tuvaldekinin dört katı uzunlukta
olduğu için 100 px yerine 72 px ve 560 yerine 640 px sütun. Telefon: tek sütun, hero 100svh (min 560), 4:5 kırpım, perde alttan.

### 5. Hareket (E1–E12) ve yükleme mimarisi
- Stil sayfası taşıyabildiğini taşır: giriş, parallax, marquee, kare açılışı, yanan rakamlar, ilerleme çubuğu, mikro etkileşimler. Bunlar JS
  istemez, bir betik düşse bile hiçbir şeyi gizli bırakmaz ve `animation-timeline` olmayan tarayıcıda her bölüm son halinde durur.
- `lib/motion/cinema.ts` yalnız stil sayfasının yapamadığını ekler: yumuşak kaydırma (sitenin kendi `lib/enhance/smooth-scroll.ts` modülü),
  imleç halkası + manyetik düğme, ölçülmüş sayıların sayacı ve sonsuz animasyonun ekran dışında durması. `load` + ilk boşluktan sonra, ayrı parça.
- **Seçilen okuma:** brief GSAP + ScrollTrigger adını verir; depoda zaten `lenis` ve `motion` var ve kapı ikisinin de statik içe aktarılmasını
  yasaklar. Aynı işi yapan üçüncü bir kütüphane eklenmedi; `package.json` değişmedi.
- Yükleme: satır içi tek satır (CSP nonce ile) hareket uygunsa `html.m` ekler ve modül 2,5 sn içinde hazır demezse sınıfı geri alır.
- Ölçülen (kare kare, `strateji/site-yama/sinema-ekran/hareket/`): E1 0 ms'de H1 opaklık 1 (giriş YOK: tam ekran sahne LCP adayı olmadığı için
  başlık LCP öğesidir), eyebrow/kopya/şerit 0 → 400 ms'de 1, sahne 1,06 → 1; E2 kare `inset(9.99% 5.99%)` → `inset(0)`, sahne 1,1199 → 1;
  E3 ±%6; E4 40 sn, 1,2 sn'de -79,7 → -130,5 px; E6 rakamlar sırayla kâğıt rengine yanar; E7 `html` "m lenis", End tuşu çalışır; E8 halka 14 → 56 px
  ("View"/"İncele"), düğme 5 px çekilir; E10 "27 / 100" → tam "100 / 100", "99 / 100", "388 ms", "0"; E12 scaleX 0,709.
- Azaltılmış harekette hiçbir öğe animasyonlu değil, hiçbiri gizli değil, halka ve çubuk yok; JS kapalıyken `html` sınıfsız, her başlık opaklık 1,
  kareler `inset(0%)`.

### 6. Metin ve adres
- "Silent by design / Sessiz tasarım" → **"Measured motion" / "Ölçülü hareket"**; metni: hareket yapının parçasıdır, azaltılmış harekette kapanır,
  hız pahasına eklenmez. Ayrıca iki cümle yanlışa düşmüştü ve düzeltildi: mimari notu yumuşak kaydırmayı yalnız teknik sayfaya atfediyordu;
  stüdyo notu "tarayıcıya hiçbir animasyon motoru gönderilmez" diyordu (sahneler için doğru; artık yüklenen tek hareket kütüphanesinin Lenis
  olduğunu söylüyor). Diğer "sessiz/quiet" satırları okundu ve bırakıldı: stüdyonun üslubu, markanın karakteri ya da "sakin makine" anlamında.
  Kapalı dillerin eski çevirileri duruyor.
- `gate@example.test`: kod hiçbir adres uydurmaz (`lib/site.ts` boş dize döndürür, çağıranlar öğeyi çıkarır); yer tutucu, önizlemenin kapının
  kendi posta kutusuyla başlatılmasından geliyordu. İki test eklendi: smoke "sayfadaki her adres yapılandırılan adrestir (yoksa hiç adres yok)",
  live-check "yayındaki site RFC 2606 ayrılmış alan adında adres taşımaz". Sahibin baktığı önizleme bu değişken olmadan derlenir.

### 7. Kapı: gevşetilmedi, yazılı kural listesi
| Kural | Eski | Yeni | Neden |
|---|---|---|---|
| faz2 G2 tracking | `-0.005em` | `-0.015em` | kalın kesim sıkı dizilir (ADR 0040 §3.2 ince kesim içindi) |
| faz2 G2 italik | `.accent/.numeral/.footer-claim` | + `.marquee-dash` | marquee ayracı tasarım gereği italik |
| faz2 G2 yedek yüz | 3 Bodoni yüzü | 5 (800 ve 800 italik eklendi) | başlıklar 800 çizilir |
| faz2 G2 dosya listesi | `-v1.woff2` | `-v2.woff2` | opsz sabitlenmiş dosyalar |
| faz2 G2 ön yükleme | 3 dosya (Bodoni + Jost + TR) | 1 dosya (Bodoni latin v2) | §1 |
| faz2 G2 yazı bütçesi | 80 / 100 KB (ön yüklenen) | 90 / 130 KB (ilk yükte gerçekten inen dosyalar) | brief §3; ölçülen 81 / 112 KB |
| faz2 G2 700/800 | yalnız Syne | + başlık yüzü; `@font-face` blokları sayılmaz | 800 artık başlık ağırlığı; bir yüz ağırlık **bildirir**, istemez |
| faz2 G2 etiket reçetesi | 11 px | 12 px, iki parça daha reçeteye bağlandı | brief §3; `text-transform` yine tek yerde |
| faz2 G6 / G9 hero girişi | `hero-settle` + `hero-rise` | `hero-settle` + `hero-fade`, başlıkta giriş YASAK | başlık LCP öğesi |
| faz2 G9 hero kuralı | pafta (1312×900) | tam ekran sahne + perde | ADR 0042 B-1/2/3 kalktı |
| faz2 G12 başlık | `hero-rise` keyframe'i şart | keyframe olmamalı | aynı |
| faz2 G14 hareket | D3 keyframe'leri | + `marquee-run`, `frame-open` | E1–E12 |
| faz2 G14 istemci parçası | ana sayfa bölümlerinde `use client` yasak | aynı; iki istemci parçası bölümlerin yanında (import() ile) | hero videosu ve hareket modülü |
| smoke pafta kontrolleri (2) | çizim katmanı + künye | hero sahnesi + şerit/başlık | pafta kalktı |
| smoke adres (yeni) | — | sayfadaki her adres yapılandırılan adrestir | §6 |
| smoke OG | v=6 | v=7 | kart görseli 4K kaynaktan |
| live-check adres (yeni) | — | ayrılmış alan adı yok | §6 |
| browser-flow yazı dosyaları | v1 listesi, 3 ön yükleme | v2 listesi, 1 ön yükleme | §1 |
| browser-flow kontrast | `color-mix` değerini 0–255 okuyordu | `color(srgb …)` 0–1 okunur | ölçüm hatasıydı (daha sıkı, gevşek değil) |
| browser-flow kontrast (2) | öğenin kutusu | metnin kendi satırları, öğenin içerik kutusuna kırpılmış | kutu artık sütun genişliğinde (§7 yazımı); Range dikeyde yazının **kendi** kutusu kadar yüksek olduğu için bir satır komşu satırın mürekkebini ölçüyordu |
| browser-flow gecikmeli yazı | aynı eşik (`cls < 0,00005`) | aynı eşik | **gevşetilmedi**; başlık alt kümesi girdiği için ölçüm 0,0000'a indi |
| media:check | `public/media/clips` | + `public/media` | hero döngüsü de okunur |

**Kapsam dışı ama aynı işin parçası: güvenlik başlığı.** `lib/security/csp.ts` içinde `font-src` artık `'self' data:`. Tek nedeni başlığın
stil sayfasında taşınan alt kümesidir (`app/fonts-hero.css`). Bir yazı dosyası kod çalıştırmaz; onu sayfaya sokabilecek `<style>` öğesi hâlâ
`style-src` nonce'u tarafından reddedilir ve diğer bütün yazı kaynakları yalnız `'self'`. `img-src` zaten `data:` kabul ediyordu; başka hiçbir
yönerge değişmedi.

## Ölçümler ve kalan

__S7_S8__

## Kalan (sahibin kararları)
- Font harfi D (Abril Fatface) isterse: §3'ün ikinci seçeneği; bu işte C uygulandı.
- `lib/metrics.ts` mührü ESKİ yapıya aittir: yeni yapı ölçüldü ama mühür YAZILMADI; canlıya çıkmadan önce sahibin onayıyla yenilenmeli, yoksa
  sitedeki Lighthouse iddiası yeni yapıyı doğru göstermez.
- Push ve önizleme cümlesi; "diller kes ya da kalsın"; fotogerçekçi görsel gerekirse `foto-komutlari.csv`; 8K ya da ek sahne turu.
