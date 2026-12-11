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
- **Paylaşılabilir bağlantı:** seçilen nokta, kule yüksekliği, panel tipi, ışınlama noktaları, rota, ek kuleler ve
  güneş zamanı adres satırında tutulur.
- **Enerji ışınlama modu:** güneş alan bir noktaya verici kule, gölgedeki bir noktaya alıcı yerleştir
  - Gezegen eğriliği dahil, NASA yükseklik verisiyle görüş hattı ve arazi profili. Mars'ta ışın yolunun geçtiği
    16 piksel/derece (~3,7 km) MOLA parçaları gerektikçe yüklenir (15° parça başına ~115 KB)
  - Lazer (1070 nm) ve mikrodalga (5,8 GHz) için verim zinciri: ışın genişlemesi, yönlendirme titreşimi, Mars tozu
  - **Kapsama haritası:** kulenin görebildiği tüm alan ve kalıcı gölgedeki bölgelerin ne kadarına ulaşılabildiği
  - Hazır senaryolar: Shackleton kenarı → krater tabanı, Gale krateri, Utopia düzlüğünde ufuk sınırı
  - **Gezgin rotası ve çoklu kule (Ay kutupları):** gezegene tıklayarak rota çiz; rota 100 m aralıkla örneklenir ve
    kulelerin rotanın yüzde kaçını gördüğü, en uzun kör parça hesaplanır. "En iyi ek kuleyi öner", LRO'ya göre
    zamanın en az yarısında güneş alan hücreler arasından kapsamayı en çok artıran yeri bulur. Örnek: Shackleton
    tabanındaki 7,3 km'lik rotayı kenar kulesi %72 görür, önerilen ikinci kuleyle %100 olur.
- **Görev takvimi (gerçek tarihlerle):** analiz panelindeki panel ve batarya, seçilen tarihten itibaren 30 gün – 1 Mars
  yılı boyunca güneşin gerçek konumuyla saat saat çalıştırılır. Grafik batarya doluluğunu, panel gücünü ve yükün
  karşılanamadığı saatleri gösterir; ilk karanlığa kalan süre ve en uzun karanlık tarihleriyle verilir. "Kesintisiz en
  hafif sistemi bul" panel ve batarya çarpanlarını tarayıp o dönemde hiç kesinti yaşamayan en hafif bileşimi önerir.
  Örnek: connecting ridge'de yıllık ortalamayla boyutlanan 10 kW'lık sistem Aralık 2026'dan itibaren güney kışında
  ~32 gün kesinti yaşar; panel × 2 ve batarya × 1,5 ile kesinti kalmaz. Grafiğe tıklayınca güneş zamanı o ana gider.
- **Zamanlı gezinti:** gezgin rotası gerçek tarihte kat edilir. Kuleler güneşle çalışır; her kulenin kendi arazi ufkuna
  göre karanlıkta kaldığı saatlerde ışın kesilir (isteğe bağlı gece deposu). Gezgin bataryayla sürer, kör parçaya girmeden
  önce yetecek kadar şarj eder, ışın yoksa bekler. Sonuç: varış zamanı, sürüş / şarj / bekleme süreleri, en düşük
  batarya, mahsur kalınan yer.
- **Artemis III aday bölgeleri:** NASA'nın Ekim 2024'te açıkladığı dokuz bölge haritada ve 3D Ay'da gösterilir. Her biri
  için LRO verisiyle en aydınlık düz nokta (eğim ≤ 10°), 15 km içindeki kalıcı gölge alanı ve 50 m kuleden ışınla
  ulaşılabilen en yakın gölge hesaplanır; tek tıkla analiz ya da ışınlama senaryosu açılır. Noktalar resmi değil, açık
  kaynaklı bir sayısallaştırmadan alınan yaklaşık temsilî noktalardır. Bölgeler bileşik puana göre sıralanır:
  %40 güneş oranı, %30 Dünya'nın görünme oranı (10 m direkle, 2027'den itibaren 2 yıl), %30 ışınla ulaşılabilen
  gölgeye yakınlık (15 km'de sıfır).
- **Dünya görünürlüğü ve iletişim:** Ay'da seçilen noktadan Dünya'nın arazi ufkunun üstünde kaldığı zaman oranı, en uzun
  iletişim kesintisi ve tarihi gösterilir. Librasyon sayesinde kutuplarda Dünya ufukta salınır; ufuk grafiğinde
  Dünya'nın izi mavi noktalarla çizilir. Görev takvimi ve zamanlı gezinti Ay tutulmalarını (Dünya gölgesi) içerir.
- **2018 Mars toz fırtınası:** Opportunity'nin iniş yeri (Meridiani Planum) hazır konum olarak eklendi; görev
  takviminde 2018 küresel fırtınası Opportunity'nin ölçtüğü τ değerleriyle (zirvede 10,8) oynatılır ve üretimin
  fırtına öncesine göre ne kadar düştüğü gösterilir (model %5,7; gerçek 645 → 22 Wh/sol, %3,4).
- **Rehberli tur:** ilk ziyarette önerilen, üst çubuktaki ❓ Tur düğmesiyle her zaman açılabilen 8 adımlık tanıtım
  (sırt noktası, canlı güneş, görev takvimi, ışınlama, Artemis, Mars fırtınası, karşılaştırma).
- **Arka planda hesaplama:** en iyi yeri bulma, kule önerisi, Artemis analizi, zamanlı gezinti ve görev düzeltme
  önerisi bir Web Worker'da çalışır; arayüz donmaz (en iyi yeri bulmada en uzun ana iş parçacığı görevi ~50 ms).
- **Yan yana karşılaştırma:** analiz panelinden en fazla 6 yer (Ay ve Mars karışık) eklenir; güneş oranı, en uzun
  karanlık, panel alanı, depolama, kütle ve taşıma maliyeti tek tabloda, en iyi değerler işaretli. Tablo CSV ya da
  paylaşılabilir PNG olarak indirilir; liste tarayıcıda saklanır.
- **Canlı güneş ve zaman çubuğu:** gerçek tarih için güneşin altındaki nokta hesaplanır ve gezegen o anki gibi
  aydınlatılır. Oynat / hızlandır (1 saat – 1 hafta / saniye), tarih seç, "şimdi"ye dön. Seçili noktada güneşin yüksekliği
  ve yönü, Ay kutuplarında ise o an arazi ufkunun arkasında kalıp kalmadığı gösterilir (ufuk grafiğinde nokta olarak).
  Ay için Meeus (bölüm 47 Ay konumu, bölüm 53 optik librasyon; ~0,1°), Mars için NASA Mars24 algoritması (Ls, yerel ortalama ve gerçek güneş saati)
  kullanılır.
- **Fırlatma maliyeti:** görev tasarımında güneş sistemi, fisyon reaktörü ve Li-ion seçeneğinin yüzeye taşıma
  maliyeti. Varsayılan Ay için ~1,2 M$/kg (NASA CLPS, IM-1), Mars için ~2,6 M$/kg (Mars 2020); kaydırıcı yeniden
  kullanılabilir ağır roket senaryolarına (50 bin $/kg) kadar iner. En iyi yer sonuçlarında da kütleyle birlikte görünür.
- **Paylaşım önizlemesi:** bağlantı paylaşıldığında Open Graph / Twitter kartı ([public/og.jpg](public/og.jpg)) çıkar.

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

Görev takvimi Ay ekvatorunda ~14,8 günlük geceyi ve yılda 12–13 karanlık dönemi, Mars'ta her sol bir geceyi verdiği
için test edilir; zamanlı gezintide kule karanlıktayken bekleme, gece deposuyla beklemenin kalkması ve kör parçada
mahsur kalma senaryoları denenir.

Güneş konumu gerçek olaylarla test edilir: Curiosity (2012-08-06) ve Perseverance (2021-02-18) iniş anlarında Ls ve
yerel saat görev kayıtlarıyla, Ay'da 2024-04-23 dolunayı ve 2024-04-08 güneş tutulması anındaki evre ve güneş altı nokta.
Ay librasyonu Meeus örnek 53.a ile (Dünya altı nokta 0,1° içinde), tutulmalar gerçek tarihlerle test edilir:
2025-03-14, 2025-09-07 ve 2026-03-03 tam Ay tutulmalarında güneş görünmez, 2023-10-28 parçalı tutulmada kısmen görünür.
Dünya görünürlüğü yakın yüzde 1, uzak yüzde 0, Shackleton kenarında arada çıkar. 2018 fırtınasında zirve üretimi
fırtına öncesinin %2–10'u aralığında kalmalıdır.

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
| 2018 toz fırtınası | [NASA JPL](https://www.jpl.nasa.gov/news/opportunity-hunkers-down-during-dust-storm/), [Timeline of Opportunity](https://en.wikipedia.org/wiki/Timeline_of_Opportunity) (τ 10,8; 645 → 22 Wh/sol) |
| Artemis III aday bölgeleri | [NASA, 28 Ekim 2024](https://www.nasa.gov/news-release/nasa-provides-update-on-artemis-iii-moon-landing-regions/) duyurusu; yaklaşık noktalar [lunar-lookout](https://github.com/manitkalr1/lunar-lookout) / Team AFUQ sayısallaştırması (MIT) |

## Proje yapısı

| Dosya | İçerik |
|---|---|
| `src/solar.ts` | Güneş modeli, Mars toz iklimi, sıcaklık modeli, simülasyon, görev boyutlandırma |
| `src/siteFinder.ts` | En iyi yeri bulma: aday seçimi, değerlendirme, sıralama |
| `src/horizon.ts` | Kutup ufuk profili ve kapsama (görüş alanı) hesabı |
| `src/beam.ts` | Görüş hattı ve lazer / mikrodalga verim zinciri |
| `src/route.ts` | Gezgin rotası kapsaması ve ek kule önerisi |
| `src/ephemeris.ts` | Gerçek tarihte güneş altı nokta, güneş yüksekliği / yönü, Mars yerel saati |
| `src/cost.ts` | Yüzeye taşıma maliyeti varsayımları |
| `src/mission.ts` | Gerçek takvimle görev simülasyonu (batarya doluluğu) |
| `src/traverse.ts` | Zamanlı gezinti: kule güneşi, gezgin bataryası, şarj / bekleme |
| `src/artemis.ts` | Artemis III aday bölgeleri ve bölge analizi |
| `src/compare.ts` | Karşılaştırma tablosu, CSV ve PNG dışa aktarma |
| `src/earth.ts` | Ay'dan Dünya görünürlüğü ve iletişim kesintileri |
| `src/dust2018.ts` | 2018 küresel toz fırtınası (Opportunity τ ölçümleri) |
| `src/Tour.tsx` | Rehberli tur |
| `src/worker.ts`, `src/workerClient.ts` | Ağır hesaplar için Web Worker ve yedekli çağrı |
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
- Ay efemerisi Meeus'un ana terimleriyle hesaplanır; güneş ve Dünya altı nokta ~0,1° doğrudur. Tutulmada Dünya
  gölgesi atmosfer için %2 büyütülmüş basit bir disk örtüşmesidir. Mars24 algoritması dakikalar düzeyinde doğrudur. Canlı güneş görseldir;
  yıllık enerji hesapları zamandan bağımsız istatistik simülasyonla yapılır.
- Görev takviminde sıcaklık etkisi yıllık ortalama bir
  çarpanla uygulanır. Gezgin her zaman sabit hızla sürer; eğim ve arazi zorluğu hesaba katılmaz.
- Artemis bölgelerinden Cabeus B yakınındaki zirve ve Nobile Kenarı 2, 240 m'lik kutup haritasının dışında kaldığı için
  yalnızca küresel modelle incelenebilir; Mons Mouton Platosu haritanın köşesinde olduğundan oradaki görüş hattı
  küresel yükseklik haritasıyla hesaplanır.
- Rota ve çoklu kule yalnızca Ay kutuplarında çalışır; kule menzili 40 km ile sınırlıdır. Maliyet yalnızca taşımayı
  kapsar, donanım üretimi ve operasyon dahil değildir.
