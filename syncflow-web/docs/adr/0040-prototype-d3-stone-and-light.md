# ADR 0040: Prototip D3 "Taş ve Işık" (gerçek fotoğraf, Bodoni Moda + Jost, CSS ile sakin hareket)

Tarih: 30.11.2026 · Dal: `prototip-d3` (push yok, dağıtım yok: sahip `localhost:3100` ve ekran görüntülerine bakar) · Önceki: ADR 0039 (kök kesme).

## Bağlam

Sahibin 30.11.2026 16:13 yazılı kararı: üçüncü iş artık `strateji/site-yama/CC-PROMPT-PROTOTIP-D3.md` ile tanımlanır; o dosya
`CC-PROMPT-YENIDEN-TASARIM`'ın tasarım dilini geçersiz kılar, gerisini (üç sektör, "analysis" sözü, diller kapalı, Ek A metinleri) korur.
Brief'in özü: gerçek, lisanslı fotoğraf; tek kaynaktan bir palet; yapay zekâ klişesi olmayan iki yazı ailesi; ölçülmüş yedek yüzler;
yalnız CSS ile sakin hareket; ana sayfada betik yok; teknik okuma ayrı sayfada; kapı gevşetilmeden yeni testler.

## Kararlar

### 1. Renk: tek kaynak `lib/palette.ts`

- `PALETTE` (ground `#EAE0CD`, surface `#DDD0B9`, line `#C2B49B`, ink `#2A2118`, muted `#5F5342`, accent `#7F501B`, slab `#2A2118`,
  slabInk `#F3EBDB`, slabMuted `#BFB29A`, slabAccent `#E3BE86`) ve `film` (`#1C1915`: filmlerin ve posterlerin içine işlenmiş zemin, sayfanın
  rengi değil; yalnız film sahnesi ve klip paspasları).
- `scripts/build-palette.mjs` bu nesneden `app/palette.css` (Tailwind `@theme` token'ları) üretir; `--check` sapmada kapıyı düşürür. Denetimler
  (`faz2-denetim.mjs`) aynı nesneyi `loadPalette()` ile okur: ikinci kopya yok. `globals.css`'te ham renk kodu kalmadı; perde ve parıltı
  `color-mix(in srgb, <token> %, transparent)`.
- Metin çiftleri `TEXT_PAIRS`: hepsi hesaplanır, hepsi ≥ 4,5:1 (ink/ground 12,1; muted/surface 4,9; accent/surface 4,5; slabInk/slab 13,3).
  Fotoğraf üstü metin hesaplanmaz, ekranda ölçülür (karar 6).
- Fildişi alternatifi `IVORY_ALTERNATIVE` dosyada bir anahtar olarak durur, yayında değil.

### 2. Yazı: Bodoni Moda (başlık, sayı, italik vurgu) + Jost (metin, arayüz)

- fontsource değişken paketlerinden (`@fontsource-variable/bodoni-moda`, `@fontsource-variable/jost` 5.3.0) woff2 dosyaları `public/fonts`'a
  kopyalandı, OFL metinleriyle (`OFL-bodoni-moda.txt`, `OFL-jost.txt`). Alt kümeler latin + latin-ext; Bodoni dik + italik; Jost'a bir de kiril
  (Rusça taslağı için). Çalışma anında dış istek yok; CSP değişmedi.
- Ön yükleme en çok üç dosya: Bodoni latin + Jost latin, Türkçe sayfada + Jost latin-ext (`app/[locale]/layout.tsx`). Syne yalnız `/teknik`'teki
  filmin bölüm sözcükleri için kalır ve ön yüklenmez.
- Yedek yüzler ağırlık başına, Chromium'da ilk ekranın kendi dizgileriyle ölçülmüş: Bodoni Moda Fallback (Georgia) 400 → 102,9 %, 500 → 104,5 %,
  italik → 95,5 %; Jost Fallback (Arial) 300 → 92,5 %, 400 → 93,6 %, 500 → 96,6 %; `ascent/descent-override` gerçek metriklerin size-adjust'a
  bölümü. Hero'nun aksiyonları sola hizalı tek sütundur: uçta hizalı bir metin, yedek yüzle gerçek yüz arasındaki birkaç pikseli komşusuna
  taşımaz. Testi: her font dosyası 2 sn geciktirilince CLS 0,0000 (en/tr × masaüstü/telefon).
- Oklar hiçbir fontta yok: `components/ui/Arrow.tsx` (SVG). Birim `ch` değil `em`.
- Ölçek brief'teki gibi: h1 112 / 52 px, h2 68 / 40, h3 36 / 30 (28 px altında 500 ağırlık), teknik rakamlar 140 / 88, gövde 17 / 16, küçük 15,
  etiket 11 (telefonda 12). Düğme: mürekkep dolgu, slab mürekkebi yazı, 56 px, büyük harf .16em; levhada ve hero'nun perdesinde ters.
- Kapsam: Bodoni'de Kiril ve Arapça yok. Arapça taslak Amiri (başlık) + IBM Plex Sans Arabic (metin) ile kendi sunucumuzdan, ölçülü yedek
  yüzleriyle, `font-display: optional` (RTL'de bir genişlik değişimi kutunun sol kenarını oynatır ve Arapça biçimleme tek size-adjust'a sığmaz: ölçülen
  geçiş kayması 0,0109; ilk ziyaret ölçülü sistem yedeğinde, sonrakiler ilk kareden Amiri/Plex) ve yalnız Arapça SAYFADA (`html:lang(ar)`; başka
  sayfadaki Arapça sözcük sistem yığınında kalır, dosya indirmez); Rusça taslak Jost
  kiril + başlıkta sistemin Kiril serif'i (Georgia) — ikisi de KAPALI (`NEXT_PUBLIC_LAUNCHED_LOCALES=en,tr` dokunulmadı).

### 3. Fotoğraf: yalnız gerçek, lisanslı; defterde olmayan yayına girmez

> **02.12.2026 (ADR 0042):** bu bölüm ve §4'ün hero ile kart maddeleri değişti: anayasa md. 44 (v3.5) "gerçek fotoğraf" şartını kaldırdı, beş yuva
> sahibin üretilmiş mimari render'larıyla (kendi üretimimiz, `strateji/proje-sahneler`) dolduruldu, Unsplash fotoğrafları siteden çıktı; hero bir
> pafta, kartlar proje kartı oldu. Defter, hat ve bütçe kuralları ADR 0042'de.

- Beş yuva (S1 hero 16:9 + telefon 4:5, S2–S4 kart 4:5, S5 kapanış 21:9), hepsi Unsplash Lisansı altında, her sayfa 30.11.2026'da okunarak
  doğrulandı; Unsplash+, yapay zekâ, yüz, marka, tanınan yapı yok. Defter `lib/photo-credits.ts` → `docs/IMAGE-CREDITS.md` üretilir;
  `scripts/build-photos.mjs` (sharp) AVIF + WebP boyutları, baskın renk ve `lib/photos.ts` bildirimini yazar, `--check` bütçeleri tutar
  (hero ≤ 160 KB, telefon kırpımı ≤ 70 KB, kart ≤ 90 KB @640, ilk ekran ≤ 250 KB, sayfa ≤ 800 KB). Orijinaller (≥ 3200 px) depoda değil
  (`strateji/fotograf-orijinal`).
- `components/ui/Photo.tsx`: düz `<picture>`, açık `sizes`, `width/height`, baskın renk arka plan; yalnız hero `priority`. Boş yuva
  `data-placeholder` düz yüzey olur: sahte fotoğraf yok.
- Fotoğrafın üstüne müşteri, ölçü ya da vaat yazılmaz; kart metinleri konsept firmanın (KIYI, SEREN, ARAL) kendi sözleridir.

### 4. Ana sayfa (sıra brief §7): Hero, Fark, Çalışmalar, Teknik özet, Süreç, Kapanış, Footer

- Hero: S1, alttan yükselen perde (telefonda daha yüksek), eyebrow + iki satır Bodoni başlık (vurgu sözcüğü `components/ui/AccentText.tsx` ile
  `*…*` işaretinden italik), lead, "Request a free analysis" + "See the work" + adres.
- Çalışmalar: üç 4:5 fotoğraf kartı, üstte konsept adı + iki sözcük, altta cümle ve "… by appointment · WhatsApp", kartın altında numara +
  sektör, "Concept study" ve tek gerçek bağlantı (kırılım). `data-breakdown-card` ile kart üstü tıklama diyaloğu açar (BreakdownHost). Kart canlı sitenin `id="show-<slug>"` kimliğini korur (derin bağlantı hedefi; smoke ve live-check sınar).
- Teknik özet: koyu levha, CSS ışık huzmesi, dört Bodoni rakam ve tarih YALNIZ `lib/metrics.ts`'ten; sayma animasyonu yok; "Method and detail" → `/teknik`.
- Süreç: üç yüzey kutusu, büyük italik 01 02 03; süre ve gün sözü yok. Kapanış: S5 üstünde açık yüzey paneli; WhatsApp varsa birincil, analiz
  postası yoksa; adres + kopyala. Footer: koyu levha, wordmark, "Measured, not promised.", sayfalar, diller düz bağlantı, hukuk.
- Ana sayfa ve kırılımlar sinema katmanını, Lenis'i ve eklenti parçasını yüklemez (`app/[locale]/layout.tsx` artık `CinemaStage`/`Experience`
  taşımaz; `StickyCta`, `ShowcaseStrip`, `TechnicalIntro` silindi).

### 5. Hareket: yalnız CSS (brief §5)

- M1 `@view-transition { navigation: auto }` 350 ms (bilen tarayıcılarda). M2 hero: fotoğraf 1,035 → 1 (1,4 s, `scale`), satırlar opacity + 14 px
  (0,7 s). M3 parallax `animation-timeline: scroll(root)`, −6 %, `@supports` içinde. M4 `[data-enter]` girişleri ve kart `clip-path` açılışı
  `view()` ile (`entry 0% → 35%`). M5 header: taban durumu %92 yüzey + çizgi; hero üstünde saydamlığı yapan kaydırma animasyonudur; destek yoksa
  ilk pikselden yüzey. M6: alt çizgi soldan sağa 300 ms, okun 4 px kayması, kart fotoğrafı 1,03 / 900 ms (yalnız hover), odak halkası 2 px vurgu.
- `prefers-reduced-motion: reduce` altında hiçbiri çalışmaz; `@supports not` durumunda içerik statik ve tam; `@media print` tam. JS eklenmedi.
- Lenis, scroll-jacking, WebGL, video arka planı, animasyon kütüphanesi ana sayfada ve kırılımlarda yok; `/teknik`'te film, sahne ve Lenis
  AYNEN, tembel yüklü.

### 6. Teknik sayfa `/teknik` ve metinlerin doğruluğu

- Film, mimari kartlar (01), Lighthouse kaydı (02), stüdyo (03) `/teknik`'e taşındı; sinema katmanı ve eklentiler yalnız orada mount edilir;
  film dışındaki her bölüm zemini kendi boyar, sabit sinema katmanı yalnız filmin sahnesinden görünür. `TechnicalLead` her ölçümün tarihini
  söyler (kare süresi kaydı 08.10.2026, tekrarlanmadı; Lighthouse 30.11.2026).
- Brief §7b: numaralama 01/02/03 yalnız `/teknik`'te; "audit" → "analysis" her yerde (posta konusu `Free site analysis request` dahil); kart
  düğme metinleri yok (tek eylem kırılım); gizlilik cümleleri gerçeğe göre; hukuk notu küçük altyazı (`bd-note`); header düğmesi WhatsApp-ya
  da-posta; stüdyo notlarının numarası başlığa yapışmaz. `/teknik` ve numune sayfasında kalan yanlış cümleler yeniden yazıldı (bot denetimi,
  teslim hattı, güvenlik simülatörü, axe taraması, giriş kapısı, "Lenis bu sitede" → "bu sayfada").
- Kırılım diyaloğu yalnız ana sayfanın bir çapasını (`/#…`) kapanıp kaydırarak açar; `/teknik#…` ve hukuk sayfaları düz bağlantıdır.
- `AnchorPrime` (yalnız `/teknik`): bir parça inişini framework açılınca, parça gezintisinden sonraki saniyelerde ve kaydırma bitiminde doğrular
  (hedefin 24 px yakınındaysa `scrollIntoView`; uzaklaşmış ziyaretçiye dokunmaz). Kapının tarayıcı akışı inişi görsel viewport'a göre ölçer.

### 7. Kapı: gevşetilmedi, yazılı değişiklik listesiyle güncellendi, yeni testler eklendi

- Yeni: `browser-flow` grubu `d3` (yüzler yüklü ve yalnız onlar; ≤ 3 ön yükleme; 2 sn gecikmiş font CLS 0,0000 × 4; azaltılmış harekette
  animasyon yok ve her bölüm görünür; JS kapalıyken her başlık ve kart görünür; fotoğraf üstü 28 metin kutusunun 5. yüzdeliği ≥ 4,5:1, 1440 ve
  390 px), `faz2` grubu 14 (fotoğraf hattı ve defter, palet tek kaynak, ana sayfada betik yok, hareket kapıları, glif denetimi, "analysis").
- Değişen kurallar (kural, eski, yeni, neden): `strateji/site-yama/PROTOTIP-NOTLARI.md` §"Test değişiklikleri". Hiçbir test yalnız kodu silindi
  diye çıkmadı: eski ana sayfa bölümlerini okuyan her denetim `/teknik`'i okur.
- Lighthouse mührü (`lib/metrics.ts`) bu aşamada yazılmadı; laboratuvar sayıları raporda. 01.12.2026: üç koşu protokolü bu makinede
  tamamlanamadı (Lighthouse 13.6 + Chrome 158 koşuların ~3/4'ünde `NO_NAVSTART`, canlı sitede de; sayfa nedeni elendi); sahibin kararıyla
  bu makinede tekrar koşulmadı, mühür canlıda ayrı ölçümle. LCP öğesi hero paragrafı olarak kalır (sahibin kararı).

## Sonuçlar ve açık kalanlar

- Chrome, görünümü bütünüyle kaplayan bir fotoğrafı LCP adayı saymaz: ölçülen LCP öğesi hero'nun lead paragrafıdır (fotoğraf aynı karede
  çizilir, LCP bütçesi tutar). Brief'in "LCP öğesi hero fotoğrafı" kuralı bu haliyle Chrome'un sezgisiyle çelişir; karar sahibin.
- Telefon sayfa yüksekliği: ≤ 6.500 px hedefi korundu (sahibin kararı, 01.12.2026), en uzun iki bölüm kısaltıldı. Kartlar telefonda yana
  kayan, yapışan bir şerit (`.work-grid` 47.99rem altı: flex, `scroll-snap-type: x mandatory`, kart %82; 4:5 ve her sözcük korunur, bir kart
  ve sonrakinin kenarı görünür, başlığın altında "yana kaydırın" ipucu; en yakın kaydırıcı şerit olduğundan kartın kaydırmalı girişi etkisiz
  kalır, kart düz durur) ve süreç kutusunda rakam başlığın yanında (`.process-box` 24/20 px dolgu). 390 px'te tr 6.134 / en 6.278 px
  (önce 7.456 / 7.706). Dar kartta üst etiket fotoğrafın en parlak yerine geldi (ölçüldü 4,44:1): kartın üst perdesi %86 → %94, en düşük
  kutu 390 px'te 5,62:1.
- Paylaşım kartı (`app/og`, `v=6`, 01.12.2026): taş zemin, sağda hero fotoğrafı (`assets/og-s1.jpg`, S1'in sağ parçası), başlık Bodoni Moda
  400 (vurgu sözcüğü italik, vurgu rengi), alt başlık ve alan adı Jost 400. Latin yüzler `scripts/build-og-latin-fonts.py` ile sitenin kendi
  woff2 dosyalarından statik kesilir (15 / 18 / 10 KB), Çince başlık Noto Sans SC alt kümesiyle aynı zeminde, Arapça PNG Amiri + IBM Plex
  Sans Arabic ile yeniden çizildi (`scripts/render-og-card-ar.mjs`). Inter Display statik dosyası silindi; faz2'nin app/og muafiyetleri
  kalktı (palet ve yüz kuralları kartı da kapsar), check-fonts Latin kart kapsamasını sınar. Kart PNG'si fotoğraflı olduğundan ~840 KB.
- Analiz postası (sahibin kararı, 01.12.2026): Türkçe sayfada konu "Ücretsiz site analizi talebi", gövde "Site adresi:" ve "En önemli konu
  (hız / SEO / mobil / yeniden tasarım):" (`lib/mailto.ts` `AUDIT_TEXT` + `auditText(locale)`, `auditHref(locale)`); kapalı diller İngilizce.
  ADR 0035 §5'e ek not; birim test, smoke, live-check ve faz2 G13/G14 iki çifti de sınar.
- Fotoğraf alt metinleri (sahibin kararı, 01.12.2026): hero, üç kart ve kapanış fotoğrafı ne gösterdiğini söyler (`Hero.photoAlt`,
  `Showcase.<slug>.photoAlt`, `Closing.photoAlt`; tr Türkçe, kapalı diller İngilizce); perde `aria-hidden`, sarmalayıcı değil. /teknik
  posterleri `alt=""` kalır.
- Remotion sahneleri ve `scripts/build-fonts.py` Inter'e göre durur (filmler işlenmiş; bu aşamada dokunulmadı).
- Bodoni italik latin dosyası (53 KB) tek vurgu sözcüğü için iner; daha küçük bir italik alt kümesi S1'de değerlendirilir.
- Sonraki aşamalar (brief §12): S1 fotoğraf cilası, S2 hero video döngüsü, S3 mobil ince ayar, S4 /teknik giydirmesi, S5 ar/ru açılışı, S6
  vitrin sayfaları, S7 yayın ve mühür.
