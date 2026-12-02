# ADR 0042: "Proje" dili ve üretilmiş sahneler

- **Durum:** Uygulandı, 02.12.2026 (dal `proje-sahneler`, `prototip-d3` ucundan; etiket `pre-proje-sahneler` = 3f7135c; push yok, dağıtım yok).
- **Dayanak:** sahibin 01.12.2026 23:51 emri (D3 iyi; daha "proje gibi", mühendis ve tasarımcı gözüyle; yüzlerce sahne üretilecek, en uygunları
  sitede) ve 02.12.2026 02:22 emri (önce site biter, gözetimsiz); anayasa md. 44 (v3.5): "gerçek fotoğraf" şartı kalktı, kaynak kodla üretilmiş
  mimari render + sahibin kendi görsel üretici çıktıları. Brief: `strateji/site-yama/CC-PROMPT-PROJE-SAHNELER.md` (v2); hedef:
  `strateji/site-yama/hedef/P1-Proje.dc.html` (boyutların tek kaynağı) ve `p1_ref_fold.png`, `p1_ref_full.png`. ADR 0040'ın 4.1–4.3, 7.1 ve 7.3
  maddelerini değiştirir; palet, yazı, bütçe, hareket, kapı ve yasaklar yürürlükte. ADR 0041 (medyada metin yok) aynen geçerli.

## Kararlar

### 1. Görseller fotoğraf değil, kendi render'ımız
- Beş yuva (S1 hero 16:10 + telefon 4:5, S2–S4 kart 4:5 + 2:1 kırılım kırpımı, S5 kapanış 16:10) sahibin teslim ettiği 27 sahneden (1600×1000,
  `strateji/proje-sahneler`, depoda değil) doldurulur. Varsayılan seçim (sahibin numara listesi gelene kadar): S1 1008, S2 1046, S3 1093, S4 1123,
  S5 1166; yedekler ve kullanılmayan altı sahne defterde. Her yerde "üretilmiş render, kendi üretimimiz" diye anılır.
- Defter `lib/photo-credits.ts`: yuva, kullanım, sahne no, tür, sektör, orijinal yol, kaynak satırı ("generated render, our own work (Mitsuba 3 path
  tracing, seed = scene no × 7 + k)"), fotoğrafçı ve lisans "none (our own work)", teslim tarihi, 1600×1000, yedekler. `docs/IMAGE-CREDITS.md`
  üretilir. Defterde olmayan görsel yayına girmez (build-photos --check, faz2 G14).
- Hat `scripts/build-photos.mjs`: kaynak tam 1600×1000 şartı; **yukarı ölçekleme yok** (kırpımdan geniş boyut atlanır; 2x hero için yeni kaynak
  gerekir, raporlanır); **ton düzeltmesi yok** (sahneler D3 paletinde üretildi); yatay çapa (telefon hero %80); baskın renk build'de hesaplanıp
  sabit commit'lenir; eski dosyalar yazımda silinir; `PHOTO_BYTES.hero` 1440 px sayfanın yüklediği 1280 px AVIF'in baytı. Kalite: q50 taş dokusunu
  görünür biçimde yumuşatıyordu (1:1 karşılaştırma), hero/kapanış q72, kartlar q68; WebP yedek q+16.
- Baytlar (AVIF, 1440 px sayfanın yüklediği dosya; bütçe): hero 1280 px **41 KB** (160), telefon hero 800 px **40 KB** (70), kartlar 640 px
  **39 / 11 / 20 KB** (90), kırılım 1440 px 51 / 20 / 35 KB (160), kapanış 1600 px 60 KB; ilk ekran **41 KB** (250), sayfa görselleri
  **171 KB** (800). OCR (`npm run media:check`): 27 sahne ve yayınlanan 56 dosya, metin satırı 0.
- Alt metinler betimleyicidir (en brief'ten, tr çevirisi bu işte yazıldı): `Hero.photoAlt`, `Showcase.<slug>.photoAlt`, `Closing.photoAlt`.
  Kapalı dillerin dosyalarına dokunulmadı (eski fotoğrafları anlatan alt metinleri taşırlar; 404 yanıtlar).

### 2. Hero bir pafta (B-1, B-2, B-3)
- Kâğıt zeminde, 104 px header'ın altında 1312×900 pafta (`max-width: calc(100% - 128px)`); görsel alanı 32/32'de 1248×836, 1 px mürekkep
  çerçeve; dış çerçeve 1 px %28. Her uzunluk 1312'de tasarlanır ve paftanın genişliğiyle ölçeklenir (`--u = 100cqw / 1312`, kapsayıcı birimi;
  1440 px'ten itibaren tam 1 px). 64rem altında pafta akışta bir çerçevedir: görsel (48rem altında 4:5 kırpım), kopya, iki sütunlu künye.
- `components/sections/DrawingOverlay.tsx`: satır içi SVG, `aria-hidden`, viewBox 1312×900, çizgiler `vector-effect: non-scaling-stroke`;
  iki çerçeve, ölçü çizgisi (uç tikler + uzantılar), 12 px bölge tikleri, A–F ve 1–4. Ölçü etiketi HTML'dir ve `lib/photos.ts`'ten gerçek baytı
  basar ("Hero image · 16:10 · AVIF 41 KB"; bayt yoksa "Hero image · 16:10"), dile göre çevrilir; harfler ve sayılar çevrilmez.
- `components/sections/SpecPlate.tsx`: sağ alt köşede görsel çerçevesine yaslı künye (`<dl>`, 560 px, 4 sütun × 2 sıra): Çizim "SyncFlow — Home"
  (2 sütun), Pafta "01 / 06", Revizyon; LCP, CLS, Lighthouse, Durum "Concept". LCP, CLS, Lighthouse ve tarih **yalnız** `lib/metrics.ts`'ten
  (388 ms, 0, 100 · 99, 30.11.26); `null` ölçüm → hücre yok, yer tutucu sayı yok; pafta sayısı `app/[locale]/page.tsx`'teki bölüm listesinden
  türetilir (6). Hücreler 40 ms arayla opaklıkla girer.
- H1 brief'in cümlesi: "Websites built / like *architecture.*" Bodoni 88 px, satır .96, -.02em, "W" -.07em (W–e aralığı ölçüldü: 0 px).
  TR: "Web siteleri, / *mimari* gibi kurulur." Kopya 96/130'da, görselin sol %64'ünü örten kâğıt perdesi üstünde (%94 → %84 @%34 → 0 @%64);
  lead 430 px; düğme 60 px; eylemler tek satırda. Diğer metinler ADR 0040'ınki (brief: değişmedi).
- Ölçüldü (RELEASE, 1440×1100, en/tr): pafta [64,104,1312,900], görsel [96,136,1248,836], H1 88 px iki satır, künye [784,808,560,164] köşesi
  (1344,972) = çerçeve köşesi; **LCP öğesi hero görseli** (`IMG.hero-img`, S1-1280.avif, 948.022 px²); CLS 0.

### 3. Proje kartları (B-4), kapanış, kırılımlar, paylaşım kartı
- Üç kart küçük paftadır: kâğıt zemin, 1 px çizgi, 14 px iç boşluk, 520 px görsel (64rem altında 4:5); görselin ÜSTÜNE metin yok; altında
  "Project 01" + sektör (11 px, .2em), Bodoni 36 cümle (ADR 0040'ın `frameLine`'ı), çizgi, nötr ad · "Concept study" (`frameName`, ad biçiminde:
  Residences / The Clinic / The Practice; TR Rezidanslar / Klinik / Büro; KIYI/SEREN/ARAL karttan çıktı) ve tek gerçek bağlantı (kırılım). Üç
  kartın alt çizgisi tek hizada. Başlığın yanında: "Concept studies, not clients. Renders are generated by us." / "Konsept çalışmalardır, müşteri
  değildir. Görselleri biz ürettik." (`Showcase.rendersNote`); aynı anlamı taşıyan eski alt not sayfadan kalktı. Bölüm zemini yüzey.
- Kapanış tuvaldeki gibi: beşinci sahne tam genişlik 760 px, sola çapalı (`object-position: 0% 50%`), kâğıt perdesi %34 → %54, metin sağda
  640 px (Bodoni 71, lead 17 px mürekkep). 64rem altında kopya perdeli görsel üstünde panelde.
- Kırılım sayfaları ve diyalog kartla aynı sahnenin 2:1 kırpımını (S2w/S3w/S4w), numune sayfası S1'i gösterir (yeni yuva yok, ADR 0041 düzeni).
- Paylaşım kartı: `assets/og-s1.jpg` 1008 sahnesinin sağ parçası (720×630), sürüm `v=7`, Arapça PNG yeniden çizildi.
- Sayfa uzunluğu: bölüm ritmi 130 px (tuval; 1440'ta 9vw zaten 129,6); footer aynı içerikle (iddia, sayfa bağlantıları + analiz postası + adres,
  yayındaki diller, hukuki sayfalar, telif, yukarı) üç sütun yerine satırlarda (563 → 241 px). Ölçüldü: **1440: en 5.497 / tr 5.467** (hedef
  5.294, taban ≤ 5.500); **390: en 6.437 / tr 6.334** (≤ 6.500; telefonda H1 45 px, künye hücreleri sıkı, kapanış/footer daha az boşluk;
  ritim 88 px ve şerit kartlar aynı). Hedef PNG'lerle yan yana: `strateji/site-yama/proje-ekran/cmp-fold-en.png`, `cmp-full-en.png`.

### 4. Hareket (yalnız CSS) ve dil
- Çerçeveler ve ölçü çizgisi ilk yüklemede `stroke-dashoffset` ile çizilir (`pathLength="1"`, 700–900 ms, `cubic-bezier(.2,.7,.1,1)`), işaretler ve
  etiket ardından solarak gelir, künye hücreleri 40 ms arayla; yalnız stroke/opacity, düzen değişmez (CLS 0); görsel ve kopya ilk karede. M1–M6
  aynen; `prefers-reduced-motion: reduce`, JS kapalı ve baskı: her şey son halinde (`.sheet-line` offset 0).
- Yeni anahtarlar yalnız en ve tr: `Hero.sheet.*` (dimension, dimensionPlain, drawing, drawingValue, sheet, revision, lcp, cls, lighthouse,
  status, concept), `Showcase.project`, `Showcase.rendersNote`, alt metinler. Diğer diller İngilizceye düşer (`lib/merge-messages.ts`). Görselde
  metin olmadığı için dil geçişinde görsel aynı kalır; video yalnız `/teknik`'te (`monolith-5`).

### 5. Kapı: gevşetilmedi, yazılı değişiklik listesi
| Kural | Eski | Yeni | Neden |
|---|---|---|---|
| smoke: H1 (7 yer) | "Luxury websites," / `built like <em>` | "Websites built" (`hero-w`) / `like <em>architecture.</em>` | brief §4 H1 |
| smoke: pafta (yeni, 2 kontrol) | — | çizim katmanı ilk yanıtta (SVG aria-hidden 1312×900, A–F, etiket "16:10 … AVIF N KB"); künye değerleri `lib/metrics.ts`'ten okunup karşılaştırılır; pafta sayısı `<main>` içindeki `<section>` sayısı | B-2/B-3 |
| smoke: OG | v=6 | v=7 | kart görseli değişti |
| faz2 G9/8 | `.hero min-height clamp(780px,100svh,960px)` | `.sheet-wrap container-type` + `.sheet aspect-ratio 1312/900` + parallax `@supports` içinde | hero pafta oldu |
| browser-flow d3/C | hero/header/giriş/kart seçicileri | + pafta çizgileri, işaretler, etiket, künye hücreleri (animasyon yok, offset 0, opaklık 1) | pafta hareketi de kapanmalı |
| browser-flow d3/E | kart metinleri (fotoğraf üstündeydi) | hero kopyası (perde), ölçü etiketi, künye, kapanış | kart metinleri kâğıtta |
| (kural değil, yerleşim) taslak dillerin H1'i | 88 px (her dil) | de/fr/es 78 px, yalnız ≥ 64rem | o dosyalar ADR 0040'ın İngilizce başlığını taşıyor (brief: dokunma); 780 px sütunda üçüncü satıra taşıyordu. Çeviri gelince kural gereksiz |
| build-photos --check | ≥ 3200 px, Unsplash defteri, ton | tam 1600×1000, render defteri, ton yok, yukarı ölçekleme yok | kaynak render |

## Sınamalar ve ölçümler (B5–B6)

- **Kontrast (fotoğraf/perde üstü ve pafta metni, 5. yüzdelik, `scripts/browser-flow.mjs` d3/E):** 1440 px, 30 kutu, en düşük 5,21:1 (odak satırı),
  5,22 (ölçü etiketi), 5,31 (adres); 390 px, 25 kutu, en düşük 5,51:1 (kapanış lead'i). İlk ölçümde H1 satır kutuları sütun genişliğindeydi ve
  perdenin ötesindeki görseli kutuya alıyordu ("like architecture." 4,04:1): satırlar ve eyebrow metin genişliğinde (`width: fit-content`), kopya
  yakalama için görünüme kaydırılır (telefonda görselin altında). Perde ve renkler değişmedi.
- **Gecikmiş font CLS (her font dosyası 2 s tutulur):** 0,0000 (en/tr × masaüstü/telefon). **Azaltılmış hareket:** pafta çizgileri, işaretler,
  etiket, künye hücreleri, hero, header, girişler, kartlar: animasyon yok, hepsi tam (offset 0, opaklık 1). **JS kapalı:** her başlık tam
  opaklıkta, kartlar açık, kırılım bağlantıları düz `/showcase/<slug>`.
- **Kart görseli (poster grubu, "düz renk değil"):** estate 174 / clinic 107 / law 233 aralık (taban 100), yayılım 27 / 25 / 44 (taban 10), iki
  genişlikte. Brief'in klinik varsayılanı 1093 aralık 91 okuttuğu için ilk yedek 1097 alındı (eşik gevşetilmedi).
- **LCP öğesi:** Puppeteer `largest-contentful-paint` girdisi 1440'ta `IMG.hero-img` (S1-1280.avif, 948.022 px²), 390'da `IMG.hero-img`
  (S1-m-800.avif); Lighthouse masaüstü atfı `div.sheet > div.sheet-photo > picture > img.hero-img` (fetchpriority high, tembel değil, ilk belgede).
  CLS 0 (sayfa yüklemesi ve kaydırma, en/tr, iki genişlik).
- **Lighthouse (şarjda, bu makine, `scripts/lighthouse.mjs`, mühür YAZILMADI):** 02.12.2026, `/` sayfası, iki parti: ilk partide mobil 3 koşu Git Bash'in yol dönüşümüne gitti (`--paths=/` → `C:/Program Files/Git/`, bilinen tuzak) ve masaüstü 3 denemeden 1 geçerli; ikinci parti PowerShell'den (mobil 3 + masaüstü 2) 5/5 NO_NAVSTART. Geçerli tek masaüstü koşu: performans **100**, erişilebilirlik / en iyi uygulamalar / SEO 100, FCP 342 ms, **LCP 502 ms**, TBT 0 ms, **CLS 0**, SI 485 ms, TTFB 35 ms; benchmarkIndex 900–1.030 (makinenin sakin değeri ≈ 3.400: yüklü makine, sayılar yayın mührüyle karşılaştırılamaz). Mobil geçerli koşu yok: Lighthouse 13.5 + Chrome 158 bu makinede sayfadan bağımsız olarak iz kaydını düşürüyor (ADR 0040 notu; canlı site de aynı). Hedef (≥ 95 mobil) ölçülemedi; yayın sonrası başka makinede ölçülür.
- **Tam kapı (`npm run release:verify`, 12 adım):** 02.12.2026 04:52, **12/12 yeşil** (`exit 0`). CPU kuralı tuttu: 60 sn ortalaması %29 (ilk tur). Adımlar: check 44 s, faz2 --build (yedi dil) 222 geçti / 0 hata, delivery:verify 11, **media:check 69 dosya / 73 kare metinsiz**, FEATURE sunucu :3190, smoke 222/222, qa-csp 0 hata, **browser-flow 226/226** (541 s), RELEASE derlemesi, sunucu :3191, smoke **205/205**, RELEASE browser-flow **114/114** (268 s). İlk koşuda (04:27) 11/12 idi: FEATURE tarayıcı akışında de/fr/es başlığı 1440 px'te üç satıra taşıyordu (taslak dillerin dosyaları D3'ün İngilizce başlığını taşır, brief'e göre dokunulmadı) → yukarıdaki yerleşim kuralı; eşik gevşetilmedi.


## Kalan (sahibin kararları, brief §9)
- Sahne seçimi (numarayla), ek sahne turu; 2x hero için yeni kaynak (1600 px kaynak yukarı ölçeklenmez).
- "Diller kes ya da kalsın": kapalı dillerin eski H1 ve alt metinleri.
- Push ve önizleme cümlesi; `lib/metrics.ts` mührü (yayın sonrası ölçüm).
- 1093 (klinik) ve 1166 (kapanış) sahneleri diğerlerinden daha soğuk tonlu: düzeltme yapılmadı, sahibin bakması için not.
