# Ay & Mars Enerji Atlası

**Canlı demo:** https://emirhansaral1903.github.io/enerji-sistemleri/

Ay ve Mars'ta güneş enerjisi santrali kurmak için en verimli bölgeleri gösteren 3D etkileşimli bir araç.
Gezegene tıkla, yakınlaş, bir bölge seç: yıllık güneş potansiyeli, gece süresi, gereken panel alanı,
depolama ve nükleer alternatifle kütle karşılaştırması hesaplanır. Güneş görmeyen bölgeler için
kablosuz enerji ışınlama (lazer / mikrodalga) senaryoları kurulabilir. Arayüz Türkçe ve İngilizcedir, telefonda da çalışır.

## Özellikler

- React Three Fiber ile 3D Ay ve Mars, tıklayınca yakınlaşma ve yüzeye kadar inebilen kamera
- Hazır bölgeler: connecting ridge, Shackleton, Apollo 11, Peary, Jezero, Gale, Olympus Mons, Hellas…
- Güneş modeli
  - **Ay:** atmosfersiz, 1361 W/m², 29,5 günlük gün, 1,54° eksen eğikliği
  - **Mars:** eliptik yörünge, mevsimler (Ls), MOLA rakımına göre ölçeklenen toz optik derinliği τ
  - **Mars toz iklimi:** τ enlem ve mevsime göre değişir (açık afel mevsimi, tozlu perihel mevsimi ve güney yarıküre,
    Ls ≈ 235 / 320 bölgesel fırtına dönemleri, kutuplarda kış örtüsü). İstenirse τ elle girilir (örneğin küresel fırtına).
- **Sıcaklık modeli:** panel sıcaklığı ışınım dengesinden (Mars'ta ince atmosferle taşınım dahil) hesaplanır ve verimi
  etkiler (−%0,25/K). Ay ekvatorunda yatay panel öğlen ~100 °C'ye çıkar ve yıllık elektriğin ~%12'sini kaybeder; Mars'ta
  soğuk paneller %10 civarı kazanç sağlar. Gece depolamayı 0 °C'de tutan ısıtıcı gücü boyutlandırmaya eklenir.
- **Ay kutuplarında gerçek ufuk profili**
  - LRO LOLA yükseklik haritasından her nokta için 720 yönde (0,5°) arazi ufku hesaplanır, gezegen eğriliği dahil
  - Güneşin hem yüksekliği hem yönü (azimut) simüle edilir; diskin kısmen görünmesi hesaba katılır
  - Panel / kule yüksekliği ayarlanabilir: örneğin connecting ridge'de 2 m'de %86 güneş ve 8 günlük en uzun
    gece, 30 m'lik kulede %96 güneş ve 40 saatlik en uzun gece
  - Ufuk silueti ve güneşin gökyüzündeki izini gösteren grafik
- Panel tipleri: sabit yatay, dikey takipli, iki eksenli takip (kutupta otomatik olarak dikey panel seçilir)
- İki boyutlu ısı haritası (Mars: enlem + rakım, Ay: enlem + kutup ölçümleri)
- Görev tasarımı: sürekli güç ihtiyacına göre panel alanı, Li-ion / rejeneratif yakıt hücresi kütlesi, 40 kWe fisyon karşılaştırması
- **En iyi yeri bul (Ay kutupları):** yük, kule yüksekliği, en fazla eğim ve mesafe gir; gücün kullanılacağı yeri
  (örneğin Shackleton tabanındaki buz) seç. Sistem LRO aydınlanma haritasındaki parlak noktalardan aday çıkarır, hedefi
  göremeyenleri eler, her biri için kule yüksekliğinde ufuk profili ve 3 yıllık güneş simülasyonu yapar, panel + yakıt
  hücresi kütlesine göre ilk 5'i sıralar. Sonuçtan analiz paneline ya da hazır ışınlama senaryosuna tek tıkla geçilir.
- **Paylaşılabilir bağlantı:** seçilen nokta, kule yüksekliği, panel tipi ve ışınlama noktaları adres satırında tutulur.
- **Enerji ışınlama modu:** güneş alan bir noktaya verici kule, gölgedeki bir noktaya alıcı yerleştir
  - Gezegen eğriliği dahil, NASA yükseklik verisiyle görüş hattı ve arazi profili. Mars'ta ışın yolunun geçtiği
    16 piksel/derece (~3,7 km) MOLA parçaları gerektikçe yüklenir (15° parça başına ~115 KB)
  - Lazer (1070 nm) ve mikrodalga (5,8 GHz) için verim zinciri: ışın genişlemesi, yönlendirme titreşimi, Mars tozu
  - **Kapsama haritası:** kulenin görebildiği tüm alan ve kalıcı gölgedeki bölgelerin ne kadarına ulaşılabildiği
  - Hazır senaryolar: Shackleton kenarı → krater tabanı, Gale krateri, Utopia düzlüğünde ufuk sınırı

## Doğrulama

Ufuk modeli, LRO'nun 18,6 yıllık ölçüme dayalı kutup aydınlanma haritasıyla (Mazarico vd. 2011) karşılaştırıldı.
100 rastgele kutup noktasında (|enlem| 85,5°–89,8°) hesaplanan güneş görme oranı ile ölçüm arasındaki ortalama
mutlak fark **2,3 puan**, sistematik sapma **+1,0 puan**. Bilinen zirvelerde:

| Nokta | Model (2 m) | LRO |
|---|---|---|
| Connecting ridge | %86 | %88 |
| Shackleton kenarı | %78 | %80 |
| Peary kenarı (kuzey) | %84 | %90 |

Kutupta güneş ufkun 1–2° üstünde döndüğü için sonuç gözlemci yüksekliğine çok duyarlıdır (birkaç metre, 10 puandan
fazla fark yaratabilir). Gözlemci yüksekliği olarak 240 m hücrenin ortalaması ile hücredeki en yüksek 40 m pikselin
ortası kullanılır.

Otomatik testler (`npm test`) bu doğrulamayı tekrarlanabilir 100 rastgele noktayla her push'ta yeniden yapar
(şu an ortalama fark 2,1 puan, sapma +1,2 puan; sınır 3,5 / 2 puan).

Mars toz iklimi rover ölçümlerinin tipik aralıklarıyla test edilir (Spirit, Opportunity, Curiosity, Pathfinder):
afel mevsiminde τ ≈ 0,3–0,5, perihel mevsiminde 0,7–1,3.

## Çalıştırma

```sh
npm install
npm run dev
npm test        # fizik modülleri, görüş hattı, LRO doğrulaması (~4 s)
```

Dil `?lang=en` / `?lang=tr` ya da sağ üstteki düğmeyle değişir.

Uygulamanın kullandığı hazırlanmış veri (`public/data`, `public/textures`, ~56 MB; bunun 33 MB'ı yalnızca gerektikçe
yüklenen Mars parçaları) depoda bulunur.
Ham veriden yeniden üretmek için:

```sh
npm run data:download   # ~374 MB, raw-data/ klasörüne
npm run data            # raw-data/ → public/data
```

## Yayınlama

`main` dalına her push'ta [GitHub Actions](.github/workflows/deploy.yml) testleri çalıştırır, geçerse projeyi derleyip
GitHub Pages'e yayınlar. three.js, React Three Fiber ve React ayrı dosyalara bölünür; uygulama kodu değiştiğinde
tarayıcı kütüphaneleri önbellekten kullanır.
Site `/enerji-sistemleri/` alt yolunda çalışır; bu yol [vite.config.ts](vite.config.ts) içindeki `base` ayarından gelir.

## Veri kaynakları (kamu malı)

| Veri | Kaynak |
|---|---|
| Ay renk haritası | [NASA SVS CGI Moon Kit](https://svs.gsfc.nasa.gov/4720), LRO LROC |
| Ay yükseklik (`ldem_4`) | NASA SVS CGI Moon Kit, LRO LOLA |
| Ay kutup yükseklik (40 m → 240 m) | [LRO LOLA LDEM_85S/85N_40M](https://pds-geosciences.wustl.edu/lro/lro-l-lola-3-rdr-v1/lrolol_1xxx/data/lola_gdr/polar/img/) |
| Ay kutup güneş görünürlüğü | [LRO LOLA AVGVISIB_85S/85N_060M](https://pds-geosciences.wustl.edu/lro/lro-l-lola-3-rdr-v1/lrolol_1xxx/extras/illumination/img/) (Mazarico vd. 2011) |
| Mars yükseklik (4 ve 16 piksel/derece) | [MGS MOLA MEGDR](https://pds-geosciences.wustl.edu/missions/mgs/megdr.html) |
| Mars renk haritası | [Viking MDIM2.1 renkli mozaik](https://astrogeology.usgs.gov/search/map/mars_viking_colorized_global_mosaic_232m) (NASA/JPL/USGS) |

## Proje yapısı

| Dosya | İçerik |
|---|---|
| `src/solar.ts` | Güneş modeli, Mars toz iklimi, sıcaklık modeli, simülasyon, görev boyutlandırma |
| `src/siteFinder.ts` | En iyi yeri bulma: aday seçimi, değerlendirme, sıralama |
| `src/horizon.ts` | Kutup ufuk profili ve kapsama (görüş alanı) hesabı |
| `src/beam.ts` | Görüş hattı ve lazer / mikrodalga verim zinciri |
| `src/data.ts` | NASA verisini yükleme, yükseklik ve aydınlanma örnekleme |
| `src/heatmap.ts` | Isı haritası |
| `src/i18n.ts` | Türkçe / İngilizce metinler ve sayı biçimleri |
| `tests/` | Vitest testleri (`public/data` verisini diskten okur) |
| `scripts/prepare-data.mjs` | Ham PDS/SVS dosyalarını web'e uygun ikili dosyalara çevirir |

## Bilinen sınırlar

- Gerçek ufuk profili yalnızca Ay kutuplarında (|enlem| ≥ 85°) kullanılır. Diğer bölgelerde arazi gölgesi
  hesaba katılmaz; bu enlemlerde güneş yüksekten geçtiği için etkisi küçüktür.
- Kutup yükseklik haritası kutuptan ~150 km uzağa kadar uzanır; bazı yönlerde daha uzaktaki arazi ufka dahil edilemez
  (panel bu oranı gösterir).
- Mars toz iklimi gerçek bir iklim veritabanı değil, rover ölçümlerine uydurulmuş analitik bir yaklaşımdır; küresel
  toz fırtınası yılları dahil değildir (bunun için τ elle girilebilir).
- Sıcaklık modeli kararlı durum kabul eder (zeminin ısıl ataleti yok); gece zemin sıcaklığı sabit bir tabandır.
- En iyi yeri bulma kule ve kablo kütlesini hesaba katmaz; ışınlamada lazer zinciri kısa mesafede ~%20 verimle sabittir.
- Işınlama modunda görüş hattı Ay kutuplarında 240 m, Mars'ta 3,7 km, Ay'ın geri kalanında ~7,6 km pikselli
  haritayla hesaplanır; Mars'ta ve Ay'ın kutup dışında birkaç km'lik tepe ve krater kenarları görünmez. Çok uzun
  Mars yollarında (40'tan fazla parça) küresel 15 km harita kullanılır. Kapsama haritası yalnızca Ay kutuplarında çalışır.
