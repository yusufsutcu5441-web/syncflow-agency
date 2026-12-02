# ADR 0044: "Zarif ama ince durmasın" — ağırlık ayarı

Tarih: 02.12.2026. Durum: kabul, dal `sinema`, yayınlanmadı. Sahibin cümlesi (16:13): "lüks zarif ama çok incede durmasın ayarla". Brief: `strateji/site-yama/CC-PROMPT-SINEMA-SON.md`. ADR 0043'ün font, düzen, hareket ve bütçe kararları aynen geçerli; burada yalnız ağırlık ve çizgi görünürlüğü değişti.

## Kararlar

1. **Yapısal çizgi için yeni jeton** `--color-rule: #968770` (`lib/palette.ts`, üretilen `app/palette.css`). Satır ayracı, kart/çip/çerçeveli düğme kenarı artık bu renkte ve `1.5px`. `--color-line: #C2B49B` yalnız süs ve büyük soluk rakamlar için kaldı: zeminde **1,56:1**, yüzeyde 1,34:1 — kimsenin görmediği bir kıl çizgi, "silik" hissinin ana kaynağı.
2. **İkincil metin** `--color-muted: #5F5342 → #51463A`: zeminde 5,72 → **7,01:1**, yüzeyde 4,92 → **6,03:1**. Brief'in A4 ölçütü (≥ 6:1) karşılandı.
3. **Gövde ağırlığı** Jost 400 → **470** (değişken eksen, açık zeminde). Koyu mürekkep alanında 400 kalır: açık yazı koyu zeminde optik olarak zaten kalın görünür.
4. **Küçük etiket** 0.75rem → **0.8125rem** (13 px), harf aralığı 0,16em → 0,13em, telefonda 0.78125rem; düğme 0.875rem. **Ağırlık 500'de kaldı** (A2'nin 500-600 aralığının altı değil, alt sınırı): eşlenmiş yedek yüz ailesi 300/400/500 kapsar, 550 ya da 600 isteği de yedekte 500 ile çizilir, yani fazla ağırlık yalnız gerçek dosya gelince doğar — ölçülen oynama tam buydu. 550 denendi ve geri alındı: gezinme, başlık sağ grubu ve hero adresi takas anında 5-8 px kaydı (ortalanmış/aralıklı satırlar).
5. **Amblem** `.logo path` aynı renkte `stroke-width: 0.8px` alır: yanındaki başlığın ağırlığına denk düşsün. Renk, parlama, gölge, gradyan yok; metne `-webkit-text-stroke` uygulanmadı.
6. **İçerik görünürlüğü yer tutucuları** yeniden ölçüldü (`--cv`, 412/820/1440: 3047/5819, 2531/4614, 2481/3836). Etiket bir boy, gövde bir ağırlık büyüdüğü için `/teknik` bölümleri 33-156 px uzamıştı ve `#architecture` bağlantısı 88 px yerine **189 px**'e iniyordu; kapı bunu yakaladı.

## Açık kalan (sahibin kararı)

**A5 ölçütü karşılanmadı:** `--color-rule` zeminde **2,68:1**, yüzeyde 2,30:1; brief ≥ 3:1 istiyor ve kendi önerisi `#7F705A` (3,67 / 3,16). Uygulanan değer daha açık — çizgi görünür ama ölçütün altında. Hiçbir kapı kuralı bu jetonun kontrastını kapsamıyor, yani sessizce yeşil geçen bir şey yok; ölçüm bu satırdır.

**Kapıda tek kırmızı kaldı:** gecikmeli yazı takasında TR telefon 0,0000581 (eşik 0,00005). Her ölçümde tek kaynak aynı: hero'daki ikincil bağlantı yedek yüzde %4,6 dar, yanındaki adres kutusunu 4-5 px kaydırıyor. Adres yalnız `NEXT_PUBLIC_CONTACT_EMAIL` tanımlıyken vardır; kapının kendi yer tutucusu (`gate@example.test`) olmadan o kutu sayfada yoktur. Brief'in üç deneme sınırı dolduğu için burada durduruldu.

## Ölçüm ve kapsam

Brief'in `scripts/weight-audit.mjs` aracı (isteğe bağlı bakım aracı, kapıya girmez) **yazılmadı**: değişiklikler kapının kendi denetimleriyle, jeton kontrastları hesapla, genişlikler sayfanın kendi ölçümüyle doğrulandı (canvas ölçümü harf aralığını uygulamadığı için yanılttı, kayda değer). Kapalı dillerin metnine dokunulmadı; `lib/metrics.ts` mührü **eski yapıya aittir**, yenilenmedi. Kapı (`npm run release:verify`, 02.12.2026, yüklü makine): 12 adımın 11'i yeşil; tek gerçek kırmızı 6. karardaki yer tutucuydu, düzeltildi ve o adım yeniden koştu (yukarıdaki tek kırmızı dışında yeşil).
