# ADR 0039 — Kök kesme: kapalı katmanın kodu, metni ve testi silindi (30.11.2026)

**Durum:** `kok-kesme` dalında, kapı yeşil; **push edilmedi, dağıtılmadı** (sahibin 29.11 23:12 ve 30.11 05:45 talimatı: "kok-kesme dalı, push yok"). Yayın sahibin sözüyle olur.
**Geri dönüş noktası:** `git tag pre-kok-kesme` = `357dedd` (canlıdaki `main`, Aşama 2 + hover düzeltmesi + 30.11 mührü).
**Geri alma:** bir dosya ya da klasör için `git checkout pre-kok-kesme -- <yol>`; tümü için `git checkout pre-kok-kesme`.

## 1. Bağlam ve karar

Sahibin 28.11.2026 tarihli talimatı (`strateji/site-yama/CC-PROMPT-KOK-KESME.md`): syncflow.agency görünür olarak zaten stüdyo sitesi; outbound pilotu, kurumsal katman, briefing ve fiyat tabanı ADR 0035/0038'in bayrakları (`SHOW_ENTERPRISE`, `BRIEFING_ENABLED`, `SHOW_PRICING`) arkasında kapalı ve `/pilot`, `/outbound`, `/specimens/fail-safe-queue`, `/showcase/logistics` 301 veriyordu. Ama kod, metin ve testler depoda duruyordu: bir bayrak yanlışlıkla açılsa eski teklif (30 gün pilot, 50.000 $ taban) geri gelirdi. Karar: o kökü kesmek — kapalı katmanı kod, metin ve testiyle silmek, görünen siteyi **değiştirmemek**.

Önkoşul 30.11.2026 07:0x'te doğruydu: Aşama 2 raporu verilmiş (ADR 0038 §24), kapı 7 **12/12**, `357dedd` canlıda (`npm run live` 140/140, canlıda metrics tarihi 30.11), çalışma ağacı temiz (yalnız kökteki `strateji/` .gitignore satırı, sahibin).

**Yapılan okumalar (gözetimsiz iş; sahibin "en makul okumayı seç ve yaz" kuralı):**
- Talimatın §5'i "kapı yeşilse main'e merge, push, Vercel, live" diyordu; sahibin daha sonraki iki yazılı talimatı (29.11 23:12, 30.11 05:45) "kok-kesme dalında, PUSH ETME" dedi — **sonraki talimat geçerli**: dal bırakıldı, push ve merge yok.
- Fail-safe-queue numunesi (`lib/server/specimen.ts`) `lib/arch`'ı içe aktarıyor: bağımlılık sırası gereği **2. grupla** (sim + arch) silindi, 4. grup yalnız lojistik oldu.
- `tests/arch` ve `scripts/arch-verify.mjs` koduyla gidince kapının "mimari sözleşme testleri" adımı da gitti: kapı **12 → 11 adım**. Başka hiçbir adım, kontrol ya da eşik silinmedi, atlanmadı, düşürülmedi; silinen kontroller yalnız silinen kodun kontrolleridir (aşağıda).
- `docs/architecture/` (referans mimarinin yazısı ve testlerin kodla eşit tuttuğu örnek JSON'lar) silinen kodun belgesidir: silindi. ADR'lere (0010–0037) dokunulmadı: tarih.
- Lojistik filminin Remotion sahnesi (`remotion/scenes/Logistics.tsx`) yalnız silinen filmi üretiyordu: silindi.
- Turnstile'ın CSP'deki kökeni formla gitti: CSP artık **hiçbir üçüncü taraf** adı taşımaz, `frame-src 'none'` (sıkılaştırma; görünen sayfa değişmez).
- `jsdom`, `dompurify`, `nodemailer`, `zod` ve tipleri yalnız silinen yığının bağımlılığıydı: `package.json`'dan çıkarıldı, kilit dosyası `npm install` ile yenilendi (41 paket düştü). Yeni bağımlılık eklenmedi.
- Mesaj anahtarları: yalnız silinen bileşenlerin okuduğu anahtarlar; mevcut çeviriler (ör. `Showcase.titleThree` "Three industries.", `Studio.f2TextNoForm`, `Specimen.studioSite.tagReference`) **aynen korundu**. `Legal.privacyTitle` / `Legal.imprintTitle` kaldı: yasal sayfaların `<title>`'ı onlardan gelir, uzun taslağın geri kalanı gitti.

## 2. Ne silindi (altı grup, altı commit + bir CSS düzeltmesi)

| Grup / commit | Silinen | Düzenlenen |
|---|---|---|
| 1 · `2e47512` pilot + outbound | `lib/pilot.ts`, `lib/outbound.ts`, `app/[locale]/pilot/`, `app/[locale]/outbound/`, `components/outbound/`, `tests/delivery/pilot.test.mjs` (8 test), `outbound.test.mjs` (7 test) | Hero pilot bandı, Footer pilot bağlantısı, sitemap girişleri; `next.config.mjs`: `/pilot`, `/outbound`, `/tr/pilot`, `/tr/outbound` **sabit** 301; smoke/live-check pilot kontrolleri; `delivery-verify` 3 modül |
| 2 · `217e4ec` sim + arch + fail-safe-queue | `components/sim/` (9 dosya), `lib/arch/` (8), `tests/arch/` (7; **65 test**), `scripts/arch-verify.mjs`, `docs/architecture/` (14), `components/sections/BriefingDrawing.tsx`, `Specimen.failSafeQueue` kodu | Mimari kart IV–VI, Stüdyo numune kartları, Çizim 01, beşinci manifesto satırı, HMAC/AES olgusu; `lib/specimens.ts` tek numune; `/specimens/fail-safe-queue` sabit 301 (7 dil); simülatör/entegrasyon/numune kartı/çizim CSS'i; `package.json` `arch:verify`, `arch:examples`; kapı adımı |
| 3 · `be707f6` briefing + fiyat + API + teslim + iki bayrak | `components/sections/Briefing.tsx`, `BriefingSection.tsx`, `app/api/briefing/`, `lib/briefing.ts`, `lib/pricing.ts`, `lib/schemas/`, `lib/server/{deliver,smtp,telegram,turnstile,delivery-status,sanitize}.ts`, `tests/delivery/{smtp,telegram}.test.mjs` (16 test), `scripts/{delivery-e2e,telegram-check,dev-inbox,n8n-test}.mjs` | Header/Footer/Hero/Closing/Showcase/StickyCta'daki `BRIEFING_ENABLED` dalları; `LegalPage` = kısa bildirimler; `lib/server/cta.ts` yalnız posta; `lib/site.ts` `SECTION_IDS.briefing`; CSP Turnstile'sız; `next.config.mjs` `serverExternalPackages`; bağımlılıklar; `lib/market.ts` briefing yardımcıları; form/panel/çip/kapsam CSS'i |
| 4 · `52a155b` lojistik | `public/media/clips/logistics-2.{mp4,webm,webp}`, `remotion/scenes/Logistics.tsx` | `lib/breakdown.ts` üç sektör, bayraksız; Showcase üç kart + `titleThree`; Footer bağlantısı; `lib/clips.ts`, `remotion/`, `scripts/render-film.mjs`; `/showcase/logistics` sabit 301 → vitrin (7 dil); smoke/browser-flow/live-check/faz2 "üç sektör" |
| 5 · `8784994` mesajlar | 7 dilde **689 → 379 anahtar** (−310), ja 158 → 113: `Briefing` (100), `Sim` (69), `Header`, `Legal` (34/36), `Specimen.failSafeQueue` (40), `Breakdown.logistics` (14), `Showcase.logistics`/`title`/`cta`, Hero pilot + `ctaPrimary`, Footer pilot/briefing/logistics, `Nav.briefing`, `Closing.briefing`, `Architecture.intro` + c4–c6, Stüdyo m5/f1/f2Text/çizim/numune metinleri | `check-messages.mjs` (uzun taslağın yer tutucu sayacı), faz2 iddia/söz taramaları, `lib/mailto.ts` + `lib/contact.ts` (pilot/review konuları) |
| 6 · `0f29859` bayrak + yer tutucu + docs | `lib/flags.ts` | beş bölümden `data-lean`; `globals.css` tek `--cv` kümesi (ölçülmüş yalın değerler); `release-verify.mjs` iki derleme yalnız dil farkıyla; `.env.example` (7 blok); `docs/deployment.md`, `README.md`, `docs/media-sources.md`, `CLAUDE.md` notu |
| `3aa183c` | — | 2. grubun erken kapattığı CSS bölüm yorumu (derleme hatası) |

**Toplam (`pre-kok-kesme..HEAD`, ADR dahil):** 128 dosya, **+614 / −13.809 satır**, 72 dosya silindi; 11 commit.

**Korunan:** Hero, Film, Showcase (estate, clinic, law), üç kırılım sayfası, `specimens/studio-site` (Lighthouse kanıtı), Mimari kart I–III, Stüdyo'nun geri kalanı, Process, Speed, Technical, Closing, privacy ve imprint (kısa bildirimler), `lib/metrics.ts` (değerlere dokunulmadı), i18n ve 7 dil, `lib/market.ts` (pazar adres parametresi), `lib/mailto.ts`/`lib/contact.ts` (ücretsiz analiz postası), `lib/security/{csp,rate-limit}.ts`, `NEXT_PUBLIC_LAUNCHED_LOCALES` (dokunulmadı), `strateji/` ve kök `.gitignore` satırı (push'a girmez).

## 3. Eski adresler (kalıcı 301, bayrağa bağlı değil)

`next.config.mjs` `retiredRedirects`: `/pilot`, `/outbound` → `/`; `/tr/pilot`, `/tr/outbound` → `/tr` (sayfalar yalnız bu iki dilde vardı; diğer diller eskisi gibi 404); `/specimens/fail-safe-queue` ve 7 dil → o dilin ana sayfası; `/showcase/logistics` ve 7 dil → o dilin vitrini (`/#showcase`). `statusCode: 301` (308 değil). `/specimens/studio-site` yönlendirilmez. `/api/briefing` artık yok: her yöntem 404, `no-store`.

## 4. Testler: ne gitti, ne kaldı, ne sıkılaştı

Kural: bir kontrol yalnız kodu silindiği için çıkar. Silinen kontroller: pilot/outbound sayfa kontrolleri, simülatör boyu/davranışı (`sims`, `integration` grupları), fail-safe-queue numune sayfası, Çizim 01, briefing formu akışı (`briefing`, `drawing`, `cta`, `scope` grupları), `/api/briefing` savunmaları/Turnstile/teslim/hız sınırı, SMTP/Telegram sözleşmeleri, fiyat satırları/basamaklar/bütçe kodları, `jsdom require(esm)` sondası, lojistik klip ve kart kontrolleri, uzun yasal taslağın yapısı. Kaldı ve **her derlemede koşuyor** (eskiden yalnız bayrak kapalıyken koşardı): "simülatör yok", "form yok", "fiyat yok", "pilot bandı yok", "üçüncü taraf yok", "üç sektör", "Lighthouse kartı kanıt sayfasına bağlanır", 301'ler, `studioonly` grubu. Sıkılaşan: CSP "hiç üçüncü taraf yok" + `frame-src 'none'`; hero kelime listesi her derlemede katı; sürüm hijyeni taraması (tutar, yer tutucu, taslak, briefing çağrısı) koşulsuz; aşılmış klip adları listesine `logistics-2` eklendi (18 ad 404).

## 5. Kapı (`npm run release:verify`, 11 adım) ve sayılar

Önce (kapı 7, `357dedd`, 12 adım): check 0 hata/1 uyarı; denetim **257 geçti / 1 uyarı / 0 hata / 4 bilgi**; teslim **41**; mimari **65**; smoke FEATURE **229/229**; qa-csp 12 ziyaret 0 hata; FEATURE tarayıcı **406/406**; RELEASE derleme; smoke RELEASE **196/196**; RELEASE tarayıcı **97/97**.

Sonra (kök kesme, `3b9c2dd`; üçüncü koşu, 30.11.2026 ~16:20–16:38, prizde, 60 sn CPU ortalaması %27,4): check 0 hata/1 uyarı; denetim **198 geçti / 1 uyarı / 0 hata / 3 bilgi**
(−59 kontrol: yalnız silinen kodun kontrolleri); teslim **10** (mailto kodlayıcısı; önce 41: SMTP 16 + Telegram 8 + pilot 8 + outbound 7 testi silinen modüllerle gitti);
mimari adımı yok (65 test `lib/arch` ile gitti); smoke FEATURE **209/209** (önce 229: form, API, fiyat, pilot ve lojistik kontrolleri gitti; eskiden yalnız bayrak kapalıyken
koşan kontroller her derlemeye girdi); qa-csp 12 ziyaret 0 hata; FEATURE tarayıcı **207/207** (önce 406: `sims`, `integration`, `briefing`, `drawing`, `cta`, `scope` grupları
ve fail-safe numune sayfası gitti; `studioonly` artık FEATURE derlemesinde de koşuyor); RELEASE derleme; smoke RELEASE **197/197** (önce 196); RELEASE tarayıcı **97/97** (aynı).

Üç koşu gerekti: 1) 9/11 — iki smoke adımı, `smoke.mjs`'in kendi iki kusuru (API bölümü silinirken birlikte alınan `mediaTypes` tanımı; silinen sahte alıcıya kalan
`mock?.close()`), düzeltildi (`3678207`, `6bb5564`); 2) 10/11 — FEATURE smoke 208/209: sürüm hijyeni taraması yedi dilde ilk kez koşunca İspanyolca "todo" kelimesini
`/\bTODO\b/i` ile TODO işareti saydı; kök neden taramanın verisiydi, İngilizce TODO işareti artık yalnız büyük harfle aranıyor, kalan kalıp ve eşik aynı (`3b9c2dd`);
3) **11/11**. Birinci ve ikinci koşu pildeydi (sahibin pil kısıtı Lighthouse içindir; kapı koşuldu, durum burada yazılı); üçüncüsü prizde.

Düşüşlerin tek sebebi silinen kodun testleridir (§4). Derleme boyutu (gönderilen en+tr derlemesi, `.next/`): `static` 867.465 → **786.313 B** (−%9,4), `server` 14.997.851 → **11.193.877 B** (−%25,4).

## 6. Açık kalanlar / sahibe

- Vercel'de tanımlı duran `TURNSTILE_SECRET_KEY`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` kod tarafından okunmuyor; silinebilir (deponun işi değil, dashboard).
- `docs/n8n-briefing.md`, `docs/go-live-checklist.md`, `docs/legal-facts-intake.md` ve ADR 0010–0037 tarih olarak kaldı; `CLAUDE.md`'deki briefing/fiyat/Turnstile/simülatör/pilot anlatımları 30.11.2026'dan itibaren tarihseldir (dosyanın başına not düşüldü; tam yeniden yazım bu işin dışında).
- `README.md`'nin eski kapı tabloları (65/65, 181/181 vb.) tarihsel kayıttır, dokunulmadı.
- Yayın: sahip "yayınla" derse `main`'e fast-forward merge, push, Vercel, `npm run live` (ADR 0038 kuralları; prizde Lighthouse gerekmez, sayfa görünür olarak değişmedi; `lib/metrics.ts` dokunulmadı).
