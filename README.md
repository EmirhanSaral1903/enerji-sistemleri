# Ay & Mars Enerji Atlası

**Türkçe** · [English](README.en.md)

**Canlı demo:** https://emirhansaral1903.github.io/enerji-sistemleri/

Ay ve Mars'ta güneş enerjisi santrali kurmak için en verimli bölgeleri gösteren 3D etkileşimli bir araç.
Gezegene tıkla, yakınlaş, bir bölge seç: yıllık güneş potansiyeli, gece süresi, gereken panel alanı,
depolama ve nükleer alternatifle kütle karşılaştırması hesaplanır. Güneş görmeyen bölgeler için
kablosuz enerji ışınlama (lazer / mikrodalga) senaryoları kurulabilir. Arayüz Türkçe ve İngilizcedir.

![Tanıtım](docs/demo.gif)

Yöntem ve doğrulamanın özeti (İngilizce): [docs/METHOD.md](docs/METHOD.md). Sıcaklık modelinin NASA ölçümleriyle nasıl
düzeltildiğini anlatan yazı: [docs/YAZI.md](docs/YAZI.md).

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
- **Saatlik sıcaklık ve gece ısıtması:** görev takviminde yüzey sıcaklığı regolitte ~1 m derinliğe kadar ısı iletimiyle
  saat saat hesaplanır (Ay için LRO Diviner'a uyan Hayne vd. 2017 modeli: ekvatorda öğle ~110 °C, gece sonu ~−180 °C,
  kalıcı gölgede ~−250 °C; Mars'ta ısıl eylemsizlik 250, atmosfer kızılötesi, CO₂ buzu 148 K). Panel verimi o anki
  sıcaklığa göre değişir; batarya kutusunu 0 °C'de tutan ısıtıcı bataryadan beslenir. "Sıcaklık ve ısıtıcı" grafiği
  günlük sıcaklık aralığını ve ısıtıcı gücünü gösterir. Analiz panelindeki yıllık boyutlandırma da aynı regolit
  modelini kullanır: karanlıktaki ortalama zemin sıcaklığı, yıllık sıcaklık aralığı ve ısıtıcı gücü (karanlıkta
  depodan, aydınlıkta panelden) görev takvimiyle uyuşur (connecting ridge'de ikisi de ~101 W). Model örtük (geri
  Euler) sonlu farklarla saatlik adım atar; 3 yıllık kutup simülasyonu ~30 ms sürer (açık şemada ~160 ms).
- **Zamanlı gezinti:** gezgin rotası gerçek tarihte kat edilir. Kuleler güneşle çalışır; her kulenin kendi arazi ufkuna
  göre karanlıkta kaldığı saatlerde ışın kesilir (isteğe bağlı gece deposu). Gezgin bataryayla sürer, kör parçaya girmeden
  önce yetecek kadar şarj eder, ışın yoksa bekler. Sonuç: varış zamanı, sürüş / şarj / bekleme süreleri, en düşük
  batarya, mahsur kalınan yer. Arazi eğimi hesaba katılır: yokuşta tekerlek kayması hızı düşürür (25°'de %70), 500 kg'lık
  gezgin tırmanış için ek güç çeker.
- **Eğime ve ışına göre rota planlama (A\*):** çizilen rotanın ara noktaları korunur, aralarındaki yol 240 m LOLA
  yükseklik ızgarasında seçilen eğim sınırını (10–25°) aşmayacak ve kulelerin ışınının ulaştığı yerlerden geçecek
  şekilde yeniden çizilir. Örnek: Shackleton tabanındaki rotada en dik yer 24,6° → 12°, ışın kapsaması %72 → %99;
  düz rotada mahsur kalan gezgin planlanan rotada bataryası hiç düşmeden varır.
- **Artemis III aday bölgeleri:** NASA'nın Ekim 2024'te açıkladığı dokuz bölge haritada ve 3D Ay'da gösterilir. Her biri
  için LRO verisiyle en aydınlık düz nokta (eğim ≤ 10°), 15 km içindeki kalıcı gölge alanı ve 50 m kuleden ışınla
  ulaşılabilen en yakın gölge hesaplanır; tek tıkla analiz ya da ışınlama senaryosu açılır. Noktalar resmi değil, açık
  kaynaklı bir sayısallaştırmadan alınan yaklaşık temsilî noktalardır. Bölgeler bileşik puana göre sıralanır:
  %40 güneş oranı, %30 Dünya'nın görünme oranı (10 m direkle, 2027'den itibaren 2 yıl), %30 ışınla ulaşılabilen
  su buzuna yakınlık (ilk 10 cm'de kararlı buz, LRO Diviner; 15 km'de sıfır). Şu an Mons Mouton ve Nobile Kenarı 1
  76 puanla önde; Malapert Dünya'yı hep görse de ışınla ulaşılan sığ buzu olmadığı için 62'de kalır.
- **Dünya görünürlüğü ve iletişim:** Ay'da seçilen noktadan Dünya'nın arazi ufkunun üstünde kaldığı zaman oranı, en uzun
  iletişim kesintisi ve tarihi gösterilir. Librasyon sayesinde kutuplarda Dünya ufukta salınır; ufuk grafiğinde
  Dünya'nın izi mavi noktalarla çizilir. Görev takvimi ve zamanlı gezinti Ay tutulmalarını (Dünya gölgesi) içerir.
- **2018 Mars toz fırtınası:** Opportunity'nin iniş yeri (Meridiani Planum) hazır konum olarak eklendi; görev
  takviminde 2018 küresel fırtınası Opportunity'nin ölçtüğü τ değerleriyle (zirvede 10,8) oynatılır ve üretimin
  fırtına öncesine göre ne kadar düştüğü gösterilir (model %5,7; gerçek 645 → 22 Wh/sol, %3,4).
- **Rehberli tur:** ilk ziyarette önerilen, üst çubuktaki ❓ Tur düğmesiyle her zaman açılabilen 9 adımlık tanıtım
  (sırt noktası, canlı güneş, görev takvimi, ışınlama, Artemis, Mars fırtınası, Mars buzu ve iniş, karşılaştırma).
- **Su buzu ve yerinde üretim (ISRU):** kutup haritasında LRO Diviner Kutup Kaynak Ürünü'nden (Paige vd. 2010) su
  buzunun kararlı olduğu derinlik katmanı açılır. Seçilen noktada yıllık en yüksek sıcaklık, 15 km içindeki buzlu alan,
  en yakın buz ve buraya kurulan 50 m kuleden ışınla ulaşılan en yakın buz gösterilir. 1 kg su çıkarmanın enerjisi
  (kazı, 373 K'e ısıtma, süblimleşme) ve elektrolizle roket yakıtına çevirme hesaplanır; ışınla gelen güçle yılda kaç ton
  su üretilebileceği verilir. Örnek: connecting ridge'deki 50 m kuleden 2,9 km ötedeki buza (5 cm derinde) 10 kW'lık
  lazerle 2 kW ulaşır; 1 kg su ~3,3 kWh tuttuğundan yılda ~5 ton su çıkar.
- **Su üretim istasyonu:** seçilen noktaya 50 m kule kurulur; lazer, ışınla ulaşılan en yakın buzdaki fabrikayı
  besler, gezgin suyu eğime ve ışına göre planlanan (A\*) rotadan üsse taşır. 2027 boyunca saat saat kulenin gerçek
  güneş durumuyla çalıştırılır: yıllık su ve roket yakıtı, ışının açık olduğu zaman oranı, sefer sayısı, gereken
  gezgin sayısı ve kuledeki panel alanı. Lazer gücü (10 / 50 / 100 kW) ve kulede gece deposu seçilebilir; sonuç tek
  tıkla ışınlama modunda rota ve zamanlı gezintiyle açılır. Örnek: connecting ridge'de 10 kW'lık lazerle yılda
  ~4,8 t su (1,7 t yakıt), 4,4 km'lik rotada 48 sefer, tek gezgin; 100 kW ve depoyla ~51 t, iki gezgin.
- **Başa baş: getirmek mi, yerinde üretmek mi?** İstasyonun Dünya'dan taşınacak kütlesi (kule, panel, lazer,
  alıcı, fabrika, gezgin) yıllık su ve yakıt üretimiyle karşılaştırılır. Yalnızca taşıma maliyeti sayıldığı için başa
  baş süresi fiyattan bağımsızdır (kütle ÷ yıllık üretim); 10 yıllık ömürde yerinde 1 kg suyun taşıma eşdeğeri
  maliyeti de verilir. Örnek: connecting ridge'de ~2,5 t'luk istasyon su olarak 6 ayda, yakıt olarak 1,5 yılda kendini
  çıkarır; yerinde su ~63 bin $/kg, Dünya'dan getirmek 1,2 milyon $/kg. Artemis listesinde her bölgenin 10 kW'lık
  istasyonu (Mons Mouton ve Nobile Kenarı 1'de ~7 ay), Mars iniş listesinde buz üstüne kurulan 10 kW'lık güneş
  enerjili fabrika gösterilir.
- **Kürede su buzu katmanı:** üst çubuktaki ❄ Su buzu düğmesi Ay'da LRO Diviner buz derinliğini (kutup bölgeleri),
  Mars'ta SWIM buz tutarlılığını (0–1 m ya da 1–5 m) kürenin üstüne serer.
- **Mars su buzu (NASA SWIM):** Mars analiz panelinde SWIM 2.0 buz tutarlılığı haritası (Morgan vd. 2021; nötron,
  ısıl, jeomorfoloji ve radar verisinin birleşimi) 0–1 m ve 1–5 m derinlik için gösterilir: noktadaki tutarlılık,
  100 km içinde güçlü tutarlı alan, kazıyla ve sondajla ulaşılan en yakın buz ve 1 kg su çıkarmanın enerjisi
  (varsayılan ağırlıkça %50 su, 200 K zemin). Haritaya tıklayınca nokta değişir.
- **İnsanlı Mars iniş adayları:** NASA'nın 2015 insanlı iniş çalıştayı keşif bölgeleri ve SWIM'in öne çıkardığı orta
  enlem buz ovaları (Arcadia, Erebus, Phlegra, Deuteronilus, Protonilus, Utopia, Hellas kenarı) ile karşılaştırma için
  Jezero ve Gale. Bileşik puan: %45 su buzu (uzaklık ve tutarlılık; 1–5 m sondaj buzu %75 sayılır), %35 güneş (toz
  iklimiyle yatay panele yıllık ortalama), %20 toz. Şu an Phlegra 75, Arcadia ve Deuteronilus 73 puanla önde;
  ekvatordaki gezgin bölgeleri güneşte önde olsa da yakınlarında buz olmadığı için ~50'de kalır.
- **Çevrimdışı çalışma (PWA):** site uygulama olarak kurulabilir. İlk açılıştan sonra kod ve veri service worker
  önbelleğinden gelir; internet olmadan da açılır. Yükseklik haritaları fark kodlaması + gzip ile yaklaşık yarıya
  sıkıştırılır (ilk açılış ~20 MB → ~10 MB) ve kutup haritaları küre göründükten sonra yüklenir.
- **Arka planda hesaplama:** en iyi yeri bulma, kule önerisi, Artemis analizi, zamanlı gezinti ve görev düzeltme
  önerisi bir Web Worker'da çalışır; arayüz donmaz (en iyi yeri bulmada en uzun ana iş parçacığı görevi ~50 ms).
- **Yan yana karşılaştırma:** analiz panelinden en fazla 6 yer (Ay ve Mars karışık) eklenir; güneş oranı, en uzun
  karanlık, panel alanı, depolama, kütle ve taşıma maliyeti tek tabloda, en iyi değerler işaretli. Tablo CSV ya da
  paylaşılabilir PNG olarak indirilir; liste tarayıcıda saklanır.
- **Görev raporu:** analiz panelindeki "📄 Görev raporu" düğmesi seçili yerin tek sayfalık (A4) özetini çıkarır:
  aylık / mevsimsel güneş grafiği, kutup ya da SWIM haritası, güneş ve sıcaklık değerleri, seçilen yük için güç
  sistemi (panel, depo, kütle, taşıma maliyeti, fisyon alternatifi), gerçek takvimle görev simülasyonu, Dünya ile
  iletişim (Ay) ve su buzu / yerinde üretim ile başa baş süresi. Rapor tarayıcıda çizilir, PNG ya da PDF olarak
  indirilir (sunucu ve ek kütüphane gerekmez). Rapor Türkçe ya da İngilizce çıkar; birimler metriktir (°C, kW, kWh, t),
  takvim UTC'dir.
- **Telefon görünümü:** analiz panelleri alttan açılır; üstteki tutamaç sürüklenerek ya da dokunularak küçültülür,
  yarım ya da tam açılır. Gezegen dar ekrana sığacak uzaklıktan gösterilir.
- **Ölçümle doğrulanmış zemin sıcaklığı:** Ay kutuplarında saatlik regolit modeli artık zeminin eğimini (LOLA
  arazisinden, ~480 m ölçekte) ve çevredeki güneşli krater duvarlarının ışınımını hesaba katar. Model, iki kutupta
  rastgele seçilen 119 noktada LRO Diviner'ın ölçtüğü yıllık ortalama ve en yüksek sıcaklıkla karşılaştırıldı; analiz
  panelindeki "Model doğrulaması" grafiği eski ve yeni modeli ölçüme karşı gösterir ve seçili noktayı işaretler:

  | Model | Yıllık ortalama: ort. mutlak fark / sistematik fark | Yıllık en yüksek: ort. mutlak fark / sistematik fark |
  | --- | --- | --- |
  | Yatay zemin (eski) | 29 K / −20 K | 43 K / −23 K |
  | + eğim | 25 K / −2 K | 33 K / +10 K |
  | + çevre arazi ışınımı (yeni) | **23 K / +8 K** | **31 K / +13 K** |

  Kalıcı gölgedeki 60 ayrı noktada yıllık ortalama hatası 52 K'den 28 K'ye iner: her duvarın katkısı, LRO'nun orada
  ölçtüğü güneş görme oranıyla ağırlıklandırılır. Arazi ışınımının tek katsayısı başka 140 noktada seçildi; bu
  sonuçlardaki noktalar onu hiç görmedi. Görev takvimi de aynı zemin modelini kullanır.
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

Saatlik sıcaklık modeli Ay ekvatorunda Diviner aralığıyla (öğle 370–400 K, gece sonu 85–110 K), Jezero'da Perseverance
MEDA aralığıyla (~170–290 K), Mars kutup kışında CO₂ donma noktasıyla test edilir. A\* rotası eğim sınırına uymalı,
uç noktaları korumalı ve Shackleton örneğinde kapsamayı en az 15 puan artırmalıdır; dik düz rotada gezgin mahsur kalıp
planlanan rotada varmalıdır. Veri sıkıştırma kayıpsız geri dönüşle test edilir. Diviner buz haritasında
Shackleton tabanı soğuk tuzak (yıllık en yüksek < 110 K), kenar sırtı sıcak çıkmalı; kenar kulesinden ışınla buza
ulaşılmalıdır. Su üretim istasyonu kenar kulesinden yılda 1 tondan fazla su üretmeli, gece deposu üretimi
düşürmemeli, güç arttıkça gezgin sayısı azalmamalıdır. Yıllık boyutlandırmanın ısıtıcı enerjisi görev takviminin
saatlik hesabıyla %25 içinde uyuşmalıdır. SWIM haritasında Arcadia sığ buzla güçlü tutarlı, Jezero tutarsız
çıkmalı; buz ovaları iniş puanında gezgin bölgelerini geçmelidir.

Örtük regolit çözücüsü eski açık şemayla saat saat karşılaştırılır (Ay ve Mars'ta 3 K içinde); gün doğumunda ani
güneşte yüzey sıcaklığı sıçramamalıdır. Başa baş süresi taşıma fiyatından bağımsız olmalı, ışınla buza ulaşılan
Artemis bölgelerinde istasyon 10 yıldan kısa sürede kendini çıkarmalıdır. Sıcaklık doğrulamasında eğim ve arazi
ışınımlı model, bağımsız kutup noktalarında yatay modelden daha az hata vermelidir; uygulamadaki doğrulama grafiğinin
verisi `WRITE_VALIDATION=1 npx vitest run tests/validation.test.ts` ile yeniden üretilir. Görev raporunun PDF'inde
xref tablosunun her ofseti doğru nesneyi göstermelidir.

Uçtan uca arayüz testleri ([Playwright](https://playwright.dev), `e2e/`) yayın derlemesini gerçek bir tarayıcıda
açar: tanıtım turunun tüm adımları, hazır ışınlama senaryosu ve paylaşılan bağlantı, örnek rotanın eğime göre
yeniden planlanıp geri alınması, su üretim istasyonu ve başa baş hesabı, Mars iniş adayları, kürede buz katmanı,
Artemis listesinde başa baş süresi, görev raporunun açılıp PDF olarak indirilmesi ve service worker kurulduktan sonra
bağlantı kesilince sitenin NASA verisiyle açılması. Testler, arka plan hesabının bittiğini `<html data-busy>`
işaretinden anlar; zaman sınırları yerelde 2,5 kat geniştir (yavaş makinede `E2E_SLOW=4 npm run e2e`).

## Çalıştırma

```sh
npm install
npm run dev
npm test        # fizik modülleri, görüş hattı, LRO doğrulaması (~4 s)
npm run build && npm run e2e   # uçtan uca arayüz testleri (ilk kez: npx playwright install chromium)
```

Dil `?lang=en` / `?lang=tr` ya da sağ üstteki düğmeyle değişir.
README görselleri (`docs/img`, `docs/demo.gif`) yayın derlemesinden `node scripts/capture-demo.mjs` ile yeniden üretilir.

Uygulamanın kullandığı hazırlanmış veri (`public/data`, `public/textures`, ~58 MB; bunun 33 MB'ı yalnızca gerektikçe
yüklenen Mars parçaları) depoda bulunur.
Ham veriden yeniden üretmek için:

```sh
npm run data:download   # ~374 MB, raw-data/ klasörüne
npm run data            # raw-data/ → public/data
npm run data:diviner    # LRO Diviner buz haritası, PDS'den akış halinde (~1,2 GB indirilir, diske yazılmaz)
npm run data:swim       # NASA SWIM Mars buz haritası (raw-data/ içindeki iki GeoTIFF → 0,25° ızgara)
```

## Yayınlama

`main` dalına her push'ta [GitHub Actions](.github/workflows/deploy.yml) birim testlerini çalıştırır, projeyi derler,
uçtan uca arayüz testlerini yayın derlemesi üzerinde koşar; hepsi geçerse GitHub Pages'e yayınlar. three.js, React Three Fiber ve React ayrı dosyalara bölünür; uygulama kodu değiştiğinde
tarayıcı kütüphaneleri önbellekten kullanır. Derleme sonunda her `.bin` için sıkıştırılmış `.bin.dz` ve service worker'ın önbellek listesi
(`precache.json`) üretilir; `sw.js` sürümü bu listenin özetidir, yeni yayında eski önbellek silinir.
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
| Ay kutup su buzu ve yüzey sıcaklığı | [LRO Diviner Polar Resource Product](https://pds-geosciences.wustl.edu/lro/urn-nasa-pds-lro_diviner_derived1/data_derived_prp/) (Paige vd. 2010, *Science* 330, 479), 480 m ızgaraya işlendi |
| Mars su buzu | [NASA SWIM 2.0](https://swim.psi.edu/) buz tutarlılığı, 0–1 m ve 1–5 m (Morgan vd. 2021, *Nature Astronomy* 5, 230; Planetary Science Institute), 0,25° ızgaraya ortalandı |
| İnsanlı Mars iniş bölgeleri | NASA First Landing Site / Exploration Zone Workshop for Human Missions to Mars (2015); Zhurong, Perseverance, Curiosity iniş yerleri |
| Regolit ısıl özellikleri | Hayne vd. 2017, *JGR Planets* 122, 2371 (Diviner küresel regolit modeli) |
| 2018 toz fırtınası | [NASA JPL](https://www.jpl.nasa.gov/news/opportunity-hunkers-down-during-dust-storm/), [Timeline of Opportunity](https://en.wikipedia.org/wiki/Timeline_of_Opportunity) (τ 10,8; 645 → 22 Wh/sol) |
| Artemis III aday bölgeleri | [NASA, 28 Ekim 2024](https://www.nasa.gov/news-release/nasa-provides-update-on-artemis-iii-moon-landing-regions/) duyurusu; yaklaşık noktalar [lunar-lookout](https://github.com/manitkalr1/lunar-lookout) / Team AFUQ sayısallaştırması (MIT) |

## Proje yapısı

| Dosya | İçerik |
|---|---|
| `src/solar.ts` | Güneş modeli, Mars toz iklimi, sıcaklık modeli, simülasyon, görev boyutlandırma |
| `src/siteFinder.ts` | En iyi yeri bulma: aday seçimi, değerlendirme, sıralama |
| `src/horizon.ts` | Kutup ufuk profili ve kapsama (görüş alanı) hesabı |
| `src/ground.ts` | Eğimli zemine gelen güneş ve çevre arazi ışınımı (analiz ve görev takvimi ortak kullanır) |
| `src/MobileSheet.tsx` | Telefonda alt panelin sürüklenen tutamacı |
| `src/beam.ts` | Görüş hattı ve lazer / mikrodalga verim zinciri |
| `src/route.ts` | Gezgin rotası kapsaması ve ek kule önerisi |
| `src/ephemeris.ts` | Gerçek tarihte güneş altı nokta, güneş yüksekliği / yönü, Mars yerel saati |
| `src/cost.ts` | Yüzeye taşıma maliyeti varsayımları |
| `src/mission.ts` | Gerçek takvimle görev simülasyonu (batarya doluluğu) |
| `src/traverse.ts` | Zamanlı gezinti: kule güneşi, gezgin bataryası, şarj / bekleme |
| `src/artemis.ts` | Artemis III aday bölgeleri ve bölge analizi |
| `src/compare.ts` | Karşılaştırma tablosu, CSV ve PNG dışa aktarma |
| `src/report.ts`, `src/ReportModal.tsx` | Tek sayfalık görev raporu: içerik, tuvale çizim, PNG ve PDF çıktısı |
| `src/earth.ts` | Ay'dan Dünya görünürlüğü ve iletişim kesintileri |
| `src/dust2018.ts` | 2018 küresel toz fırtınası (Opportunity τ ölçümleri) |
| `src/Tour.tsx` | Rehberli tur |
| `src/worker.ts`, `src/workerClient.ts` | Ağır hesaplar için Web Worker ve yedekli çağrı |
| `src/thermal.ts` | Regolit ısı iletimi (saatlik yüzey sıcaklığı) ve ısıtıcı gücü |
| `src/validation.ts`, `src/ValidationBlock.tsx` | Zemin sıcaklığı modelinin Diviner ölçümleriyle karşılaştırılması ve grafiği |
| `src/pathfind.ts` | Eğime ve ışın kapsamasına duyarlı A\* rota planlama, rota yükseklik profili |
| `src/isru.ts` | Diviner buz araması ve su çıkarma / elektroliz enerjisi |
| `src/station.ts` | Su üretim istasyonu: kule, lazer, fabrika ve gezginle taşıma, yıllık saatlik simülasyon |
| `src/economics.ts`, `src/PaybackBlock.tsx` | İstasyon kütlesi varsayımları, başa baş süresi ve ömür boyu birim maliyet |
| `src/iceLayer.ts` | Kürenin üstüne serilen Diviner / SWIM buz dokusu |
| `src/marsIce.ts` | SWIM Mars buz örnekleme ve tarama, Mars su enerjisi, insanlı iniş adayları ve puanlama |
| `e2e/` | Playwright uçtan uca arayüz testleri ([playwright.config.ts](playwright.config.ts)) |
| `src/packbin.ts` | Veri sıkıştırma ön işlemi (fark + bayt ayrıştırma) |
| `public/sw.js` | Çevrimdışı çalışma için service worker |
| `src/data.ts` | NASA verisini yükleme (iki aşamalı), yükseklik, aydınlanma ve buz örnekleme |
| `src/heatmap.ts` | Isı haritası |
| `src/i18n.ts` | Türkçe / İngilizce metinler ve sayı biçimleri |
| `tests/` | Vitest testleri (`public/data` verisini diskten okur) |
| `scripts/prepare-data.mjs` | Ham PDS/SVS dosyalarını web'e uygun ikili dosyalara çevirir |
| `scripts/prepare-diviner.mjs` | Diviner ürününü (kutup başına 605 MB) PDS'den akış halinde okuyup 480 m ızgaraya işler |
| `scripts/prepare-swim.mjs` | SWIM GeoTIFF'lerini (7200 × 2400, karolu float32) bağımlılıksız okuyup 0,25° ızgaraya indirger |
| `scripts/make-icons.mjs` | PWA simgelerini bağımlılıksız üretir |

## Bilinen sınırlar

- Gerçek ufuk profili yalnızca Ay kutuplarında (|enlem| ≥ 85°) kullanılır. Diğer bölgelerde arazi gölgesi
  hesaba katılmaz; bu enlemlerde güneş yüksekten geçtiği için etkisi küçüktür.
- Kutup yükseklik haritası kutuptan ~150 km uzağa kadar uzanır; bazı yönlerde daha uzaktaki arazi ufka dahil edilemez
  (panel bu oranı gösterir).
- Mars toz iklimi gerçek bir iklim veritabanı değil, rover ölçümlerine uydurulmuş analitik bir yaklaşımdır; küresel
  toz fırtınası yılları dahil değildir (bunun için τ elle girilebilir).
- Isı haritası ve en iyi yeri bulma hızlı olsun diye kararlı durum sıcaklık modelini kullanır; analiz paneli ve görev
  takvimi ısıl ataletli saatlik regolit modelini kullanır. Eğim ve çevre arazi ışınımı yalnızca Ay kutuplarında
  (arazi modeli olan yerlerde) hesaba katılır. Kalıcı gölgelerde hata hâlâ büyüktür (yıllık ortalamada ~28 K, en yüksek
  sıcaklıkta ~87 K): 240 m arazi modeli küçük ölçekli gölgeleri çözemez, arazi ışınımı tek katsayılı bir yaklaşımdır.
- Diviner buz haritası suyun nerede kararlı kalabileceğini gösterir, ne kadar buz olduğunu değil; su oranı varsayımdır
  (LCROSS %5,6). Su çıkarma enerjisi kaba bir fırın modelidir (ısı geri kazanımı yok, %50 verim).
- Başa baş hesabı yalnızca taşıma kütlesine bakar; kütleler kavram çalışmalarının mertebesinde kaba varsayımlardır
  (kule 30 kg/m, lazer 8 kg/kW, fabrika 300 kg + 40 kg/kW, gezgin 500 kg), donanım üretimi ve işletme yoktur.
- Su üretim istasyonunda fabrika kesintisiz çalışır ve ışınla gelen her kWh suya gider; gezgin şarjı fabrikanın
  enerjisinden düşülür, bakım ve arıza yoktur.
- SWIM tutarlılığı buz miktarı ya da olasılığı değildir; 3 km'lik hücreler 0,25°'ye (~15 km) ortalanır, küçük buzul
  ve yamaçlar kaybolur. Harita 60° K – 60° G arasını kapsar. Mars su enerjisinde Ay regolitinin ısı sığası kullanılır;
  iniş adaylarının noktaları resmi değil, temsilîdir.
- Rota planlama 240 m ızgarada çalışır; daha küçük kaya ve kraterler görünmez, eğim 240 m'lik ortalamadır.
- En iyi yeri bulma kule ve kablo kütlesini hesaba katmaz; ışınlamada lazer zinciri kısa mesafede ~%20 verimle sabittir.
- Işınlama modunda görüş hattı Ay kutuplarında 240 m, Mars'ta 3,7 km, Ay'ın geri kalanında ~7,6 km pikselli
  haritayla hesaplanır; Mars'ta ve Ay'ın kutup dışında birkaç km'lik tepe ve krater kenarları görünmez. Çok uzun
  Mars yollarında (40'tan fazla parça) küresel 15 km harita kullanılır. Kapsama haritası yalnızca Ay kutuplarında çalışır.
- Ay efemerisi Meeus'un ana terimleriyle hesaplanır; güneş ve Dünya altı nokta ~0,1° doğrudur. Tutulmada Dünya
  gölgesi atmosfer için %2 büyütülmüş basit bir disk örtüşmesidir. Mars24 algoritması dakikalar düzeyinde doğrudur. Canlı güneş görseldir;
  yıllık enerji hesapları zamandan bağımsız istatistik simülasyonla yapılır.
- Gezginin eğimdeki yavaşlaması ve tırmanış gücü basit bir kayma modelidir (gerçek tekerlek–regolit etkileşimi yok).
- Artemis bölgelerinden Cabeus B yakınındaki zirve ve Nobile Kenarı 2, 240 m'lik kutup haritasının dışında kaldığı için
  yalnızca küresel modelle incelenebilir; Mons Mouton Platosu haritanın köşesinde olduğundan oradaki görüş hattı
  küresel yükseklik haritasıyla hesaplanır.
- Rota ve çoklu kule yalnızca Ay kutuplarında çalışır; kule menzili 40 km ile sınırlıdır. Maliyet yalnızca taşımayı
  kapsar, donanım üretimi ve operasyon dahil değildir.

## Lisans

Kod [MIT](LICENSE) lisansıyla dağıtılır. Üçüncü taraf veri, görsel ve kütüphaneler kendi lisanslarına tabidir.
