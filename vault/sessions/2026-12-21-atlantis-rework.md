# 2026-12-21 — Atlantis yeniden tasarımı

## Yapılan
- Eski `buildAtlantisProps()` (mesh başına yosun/mercan/balık grupları + CPU ile güncellenen kabarcıklar, ~200 draw) silindi.
- `GAMEPLAY_LAYOUTS.atlantis` ("drowned-colonnade"): merkezi çevreleyen 4 tam siper sütun, kanatlarda uzun sütunlar, file kanadı + arka şeritlerde mercan resifi (bel hizası, üstüne çıkılabilir), her doğuşun önünde kırık sütun; iki eksende ayna, orta şerit (|x|<6) açık. Görseller `_buildLandmarkProp` instanced parça aileleri (`sea-column`, `sea-column-broken`, `coral-reef`).
- `js/map-art/rework-atlantis.js`: iki uç çizginin arkasında kubbeli tapınak (landmark), saha dışında GPU ile sallanan yosun, GPU ile dönen iki balık sürüsü, tapınaklardan yükselen kabarcıklar (GPU), mozaik zemin dekali. Low: 5, Medium/High: 7 draw.
- `MAP_LIGHTING.atlantis`, `ambientParticles: 'crystal'`, `MAP_ART_IDENTITY` + `IDENTITY_BUILDERS` kaydı.
- Test: `tests/map-rework-atlantis.test.mjs`; `tests/map-layouts.test.mjs` artık atlantis'i de denetliyor.

## Ölçüm (swiftshader, iPhone 13 yatay, Low)
- Arena + art draw: 242 -> 55. Kare çağrısı: doğuş 345 -> ~176, orta 235 -> ~80.
- 60 s solo bot maçı: bot hareket ediyor, saptırıyor, takılmıyor; konsol hatası yok.

## Kalan
- Masaüstü 1280x720 ekran görüntüsü paylaşılan bellek sınırı (diğer ajanların tarayıcıları) yüzünden alınamadıysa tekrar dene.

## Playtest turu
- Telefon Low, 1v1 ve 3v2 bot maçları (90 sn): top takılmadı, kimse saha dışına çıkmadı, botlar hareket ediyor, konsol hatası yok. Her telefon koşusunda arena + art 55 draw.
- Düzeltildi: balıklar klasik topla aynı turuncu/sarı tondaydı (0xff8844); iki sürü de artık soğuk renklerde, bir test bunu koruyor.
- Masaüstü 1280x720 headless sekmesi burada hâlâ çöküyor (jade_garden da aynı şekilde çöküyor), masaüstü ekran görüntüsü yok.
