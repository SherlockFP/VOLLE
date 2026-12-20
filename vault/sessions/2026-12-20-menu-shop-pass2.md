# 2026-12-20 — Ana menü + market ikinci tasarım geçişi

Sahip isteği: "market tasarımını ve genel ana menüyü geliştir". Brief: `docs/MENU_DESIGN.md` (Layout, Live board, Shop bölümleri güncellendi).

## Ana menü
- **Canlı pano** (`#menu-featured` → `.ow-live`, `_renderMenuFeatured` / `_menuLiveSlides` in `js/main.js`): tek kart, 3 slayt — marketin en iyi sahip olunmayan günlük fırsatı (3D thumbnail, fiyat, geri sayım), sezon bileti (kademe, sıradaki ödül, bar), günün modu. 7 sn'de döner; hover/odakta durur, menü dışında boşta, azaltılmış harekette dönmez. Kartlar gerçek nav butonlarına tıklar (kilitler aynen).
- Arka plan resmi soluk (+ ince imleçte 3px bulanık), karakterin arkasında aksan ışığı; karakter panodan solda ortalanmış ve küçültülmüş.
- Sekmeler: aktif sekme dolu aksan hap; Oyna | Koleksiyon | Profil ayraçları; Shop altın.
- Sol panel: günlük görev + battle pass + seri tek "ilerleme modülü"; kesik yükleme çipleri kaldırıldı.
- Alt link satırı → ikonlu dock (telefonda sadece ikon).

## Market
- Featured hero 3 slaytlık carousel (`pickStorefrontHeroes`), solda metin, sağda büyük 3D render + nadirlik ışınları.
- Raflar kenardan kenara (az ürün esner, çok ürün kayar), Daily deals başlığında geri sayım; kart/giyilebilir kartlarında 3D thumbnail.
- Alt bar kaldırıldı: geri (ikon), sekmeler ve cüzdan (Watch & Earn çipi, kredi, gem) tek üst satırda (`display: contents`, id/handler değişmedi).

## Doğrulama
- Test/check/build: rapor bölümünde. Ekran görüntüleri swiftshader ile 1280×720, 1600×900, iPhone 13 yatay.
- Gerçek telefon GPU'su, gerçek hesapla satın alma onayı (misafir kapısı açılıyor) bu turda denenmedi.
