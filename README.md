# Ay & Mars Enerji Atlası

Ay ve Mars'ta güneş enerjisi santrali kurmak için en verimli bölgeleri gösteren 3D etkileşimli bir araç.
Gezegene tıkla, yakınlaş, bir bölge seç: yıllık güneş potansiyeli, gece süresi, gereken panel alanı,
depolama ve nükleer alternatifle kütle karşılaştırması hesaplanır.

## Özellikler

- React Three Fiber ile 3D Ay ve Mars, tıklayınca yakınlaşma ve yüzeyde nokta seçimi
- Hazır bölgeler: Shackleton / connecting ridge, Apollo 11, Peary, Jezero, Gale, Olympus Mons, Hellas…
- Güneş modeli
  - **Ay:** atmosfersiz, 1361 W/m², 29,5 günlük gün; kutuplarda LRO'nun ölçtüğü güneş görünürlüğüne kalibre edilir
  - **Mars:** eliptik yörünge, mevsimler (Ls), toz optik derinliği τ; τ, MOLA rakımına göre ölçeklenir
- Panel tipleri: sabit yatay, dikey takipli, iki eksenli takip
- İki boyutlu ısı haritası (Mars: enlem + rakım, Ay: enlem + kutup ölçümleri)
- Ay kutupları için tıklanabilir LRO aydınlanma haritası
- Görev tasarımı: sürekli güç ihtiyacına göre panel alanı, Li-ion / rejeneratif yakıt hücresi kütlesi, 40 kWe fisyon karşılaştırması

## Çalıştırma

```sh
npm install
npm run dev
```

Uygulamanın kullandığı hazırlanmış veri (`public/data`, `public/textures`) depoda bulunur.
Ham veriden yeniden üretmek için:

```sh
npm run data:download   # ~111 MB, raw-data/ klasörüne
npm run data            # raw-data/ → public/data
```

## Veri kaynakları (kamu malı)

| Veri | Kaynak |
|---|---|
| Ay renk haritası | [NASA SVS CGI Moon Kit](https://svs.gsfc.nasa.gov/4720), LRO LROC |
| Ay yükseklik (`ldem_4`) | NASA SVS CGI Moon Kit, LRO LOLA |
| Ay kutup güneş görünürlüğü | [LRO LOLA AVGVISIB_85S/85N_060M](https://pds-geosciences.wustl.edu/lro/lro-l-lola-3-rdr-v1/lrolol_1xxx/extras/illumination/img/) (Mazarico vd. 2011) |
| Mars yükseklik | [MGS MOLA MEGDR](https://pds-geosciences.wustl.edu/missions/mgs/megdr.html) |
| Mars renk haritası | [Viking MDIM2.1 renkli mozaik](https://astrogeology.usgs.gov/search/map/mars_viking_colorized_global_mosaic_232m) (NASA/JPL/USGS) |

## Bilinen sınırlar

- Ay kutuplarında ufuk tüm yönlerde aynı açıda kabul edilir. Ortalama enerji doğrudur, ancak "en uzun karanlık"
  ve depolama ihtiyacı üst sınır olarak çıkar.
- Mars'ta toz optik derinliği şimdilik kullanıcı tarafından ayarlanır (bölgesel iklim verisi yok).
- Kutuplar dışında arazi gölgesi hesaba katılmaz.
