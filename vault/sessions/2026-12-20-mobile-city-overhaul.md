# 2026-12-20 — Mobil + şehir + performans + market + harita büyük geçişi

Sahip isteği: oyun mobilde oynanacak; optimizasyon, harita tasarımı, ana şehir, uzun soluklu ilerleme, daha çok skin/harita, daha iyi market/menü. Koordinatör paralel ajanlarla çalıştı, her dalı inceleyip birleştirdi. `main` = `11cd765`.

## Birleşenler
- **Mobil** (`css/mobile.css`, touch): telefonda PLAY görünmüyordu → yatay düzen; dokunmatik ultimate (basılı tut) hatası; SKILL halkası; tam ekran/yatay kilit.
- **VOLLE City** (`js/social-lobby.js`): semtler, kiosklar, hedef galerisi, çatı parkuru, günlük küre avı (coin yok, sadece rekor); misafir girişi + solo şehir yedeği; telefonda 89→27 draw call. Asfalt plakası zeminle z-fight ediyordu (DPR1'de koyu zemin) → düzeltildi.
- **Performans** (`js/perf-governor.js`): `autoQuality` artık gerçekten çalışıyor; telefon profili (DPR 1.25, 1024 gölge, bloom yok); gölge kamerayı takip ediyor (`setShadowFocus`); top izi instanced; ETag/304, GLB brotli, müzik ilk dokunuşta.
- **Market/menü**: Featured vitrin, nadirlik çerçeveleri, satın alma onayı + "Unlocked!", telefon düzeni (market/locker/BP/arcade/profil).
- **İlerleme**: Level Road (2–55 kozmetik), haftalık görev + sandık (sunucu otoriter), harita ustalığı; kaybolan coin, solo 4. maç asılması, günlük görev bitmemesi düzeldi. Ayrıntı `docs/PROGRESSION_AUDIT.md`.
- **Haritalar**: collider broadphase, `playArea` boyut ayarı, tasarlanmış siper artık %100 (önce %30), statik parça birleştirme (36 harita 5411→2272 mesh), 8 klasik haritaya gerçek layout. `docs/MAP_REVIEW.md`.
- **Map packs** (`js/map-packs/`, `js/map-dynamics.js`): tek dosyalık harita + maç saatine bağlı deterministik dinamikler; 10 taslak harita. `docs/MAP_PACKS.md`.
- **Sunucu sağlamlaştırma** (Codex incelemesinden): bozuk JSON artık sessizce boş başlamıyor (.corrupt + .bak), istek düzeyi 500 sınırı, kayıt başarısızsa bellek geri alınıyor, match/daily/live-market tekrar düzeltmeleri. `docs/SERVER_RELIABILITY.md`.

## Codex
- Kullanıcının izniyle kişisel `volle` ortamı (OpenAI hostları), Codex CLI cihaz koduyla giriş. Okuma modunda iki denetim: oynanış/ağ (23 bulgu, `playerHit` paket şeması kritik — doğrulandı) ve sunucu güvenilirliği (12 bulgu).

## Doğrulama
- `npm test` 2622/2622, check + build temiz; telefon akışında sayfa hatası yok.
- Gerçek telefon/GPU, gerçek iki oyunculu P2P, gerçek hesapla satın alma/haftalık sandık test edilmedi.

## Devam eden (bu not yazılırken)
- 10 yeni haritanın gerçek hali (build→playtest), oyun içi dinamikler, 40+ yeni skin (workflow).
- Codex oynanış bulgularının düzeltmesi (ajan).

## Açık
- Hesaplı oyuncu öldürme/deflect coin bonusu 0 (sunucu doğrulanabilir istatistik istiyor).
- Bot (~50 call) + vuruş partikülleri telefonda draw call yükü; Space/Ice/Jungle/Crystal/Atlantis harita iyileştirmesi; "Minecraft" haritası başka oyunun adı/görünümü — yeniden adlandırılmalı.
- Kullanılmayan büyük asset'ler (low-poly-city-social-hub.glb 7.7 MB, iki logo PNG), stadium-light.glb dokuları.
