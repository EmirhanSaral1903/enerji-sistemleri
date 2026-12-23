# Ay sıcaklık modelimi NASA'nın ölçümleriyle karşılaştırdım: nerede yanıldığını gösteriyorum

*[English](WRITEUP.md)*

[Ay & Mars Enerji Atlası](https://emirhansaral1903.github.io/enerji-sistemleri/), Ay ve Mars'ta güneş enerjisi
santralinin nereye kurulacağını gösteren 3D etkileşimli bir araç. Bir noktaya tıklıyorsunuz; güneş, NASA'nın gerçek
arazi verisi üzerinde bir yıl boyunca saat saat dolaştırılıyor. Sonuçta şunları görüyorsunuz: o nokta ne kadar güneş
alıyor, geceler ne kadar sürüyor, panel ve batarya ne büyüklükte olmalı. Gölgedeki bir kratere lazerle enerji
ışınlayıp buz çıkarmanın mümkün olup olmadığı da hesaplanıyor.

![Tanıtım](demo.gif)

Böyle bir araç kendinden emin görünen bir sürü sayı üretiyor. Bu sayılara ne kadar güvenilebileceğini bilmek
istedim, bu yüzden zemin sıcaklığı modelini gerçek ölçümlerle karşılaştırdım.

## Sıcaklık neden önemli

Ay kutuplarında sıcaklık şaşırtıcı derecede çok şeyi belirliyor: bataryaların donmaması için gereken ısıtıcıyı,
panel verimini ve su buzunun regolitte kalıp kalamayacağını. Modelim regolitteki tek boyutlu ısı iletimini saat saat
çözüyor; ısıl özellikler NASA Diviner ekibinin yayımladığı değerlerden (Hayne vd. 2017) geliyor. Ekvatorda doğru
aralığa düşüyor: öğlen ~390 K, gün doğumundan önce ~95 K.

Ama kutuplar ekvator değil.

## Test

LRO'nun Diviner radyometresi on yılı aşkın süredir kutup yüzey sıcaklıklarını ölçüyor. Diviner Kutup Kaynak Ürünü
(Paige vd. 2010) her ~480 m'lik hücre için yıllık ortalama ve yıllık en yüksek sıcaklığı veriyor. Bu veriyi buz
haritaları için zaten kullanıyordum; karşılaştırma için yeni veri indirmem gerekmedi.

Yöntem:
- İki kutupta 85° ile 89,7° enlemleri arasında rastgele noktalar seçtim.
- Her noktada LOLA yükseklik modelinden ufku hesapladım ve modeli iki yıl boyunca saat saat çalıştırdım.
- Sonucu Diviner'ın yıllık ortalamasıyla ve en yüksek değeriyle karşılaştırdım.

## Sonuç 1: model fazla soğuk çıkıyordu

119 rastgele noktada ilk model yıllık ortalamada **ortalama 20 K**, en yüksek sıcaklıkta **23 K** soğuk kaldı.
Ortalama mutlak hata 29 K ve 43 K'ydi.

Bakınca sebebi basitti: model zemini **yatay** kabul ediyordu, oysa Diviner gerçek, eğimli zemini ölçüyor. Kutupta
güneş ufkun yalnızca 1–2° üstünde; yatay zemine ışık neredeyse yandan geliyor. Güneşe dönük 10°'lik bir yamaç ise
yatay zeminden çok daha fazla enerji alıyor.

**Düzeltme 1: eğim.** Eğimi ve yamacın baktığı yönü, bir Diviner hücresiyle aynı ~480 m ölçekte yükseklik
modelinden hesapladım ve güneşi eğimli yüzeye düşürdüm. En yüksek sıcaklıktaki sistematik fark −23 K'den +10 K'ye
döndü, ortalama mutlak hata 43 K'den 33 K'ye indi.

## Sonuç 2: kalıcı gölgeler fazla soğuktu

Kalıcı gölgedeki kraterlerde model ~23 K'e düşüyordu; bu yalnızca Ay'ın iç ısısının belirlediği taban. Diviner
orada 40–80 K ölçüyor. Eksik enerji, çevredeki **güneşli krater duvarlarından** gelen ışık ve kızılötesi.

**Düzeltme 2: arazi ışınımı.** Ufkun her yönü gökyüzünün bir kısmını kaplıyor (görüş faktörü `sin²h`). Güneşe dönük
bir duvar güneş ışığını yutuyor ve neredeyse hemen geri yayıyor; parlaklığı yaklaşık `S·cos i`. Yalnızca güneşe
dönük duvarlar katkı veriyor ve güneş kutbun çevresinde döndükçe bu duvarlar değişiyor.

İlk, tamamen fiziksel sürüm kalıcı gölgeleri fazla ısıttı (yıllık ortalamada +60 K): duvarların tamamının
aydınlandığını varsayıyordu, oysa kutupta yalnızca üst kısımları aydınlanıyor. Bunun için tek bir katsayı ekledim;
fiziksel değerin yaklaşık üçte biri çıktı.

**Düzeltme 3: hangi duvar gerçekten güneş alıyor.** Bu katsayı bütün duvarları aynı sayıyordu, bu yüzden en soğuk
kraterler fazla sıcak çıkıyordu. LRO kutuplarda her noktanın güneşi ne sıklıkta gördüğünü ölçtü; artık her duvarı kendi
ölçülmüş güneşiyle ağırlıklandırıyorum. Kalıcı gölgede ortalama hata 34 K'den 28 K'ye indi (yatay zeminde 52 K). Bedeli
çok küçük: sıradan noktalarda yıllık ortalama hatası 22,4 K'den 22,6 K'ye çıktı.

## Kendimi kandırmamak için

Ayarlanabilir tek bir katsayı bile aşırı uydurmaya yeter. Bu yüzden veriyi ikiye ayırdım:
- Katsayıyı **140 noktada** seçtim: 80'i rastgele, 60'ı kalıcı gölgede.
- Sonuçları, bu katsayıyı hiç görmemiş **179 farklı noktada** raporladım: 119'u rastgele, 60'ı kalıcı gölgede.
- Diviner en yüksek sıcaklığı 255 K'de kırpılmış saklıyor; karşılaştırmadan önce modeli de aynı şekilde kırptım.

| Model | Yıllık ortalama: ort. mutlak hata / sistematik fark | Yıllık en yüksek: ort. mutlak hata / sistematik fark |
|---|---|---|
| Yatay zemin | 29 K / −20 K | 43 K / −23 K |
| + eğim | 25 K / −2 K | 33 K / +10 K |
| + arazi ışınımı | **23 K / +8 K** | **31 K / +13 K** |

Tablo 119 rastgele noktayı kapsıyor.

![Model ve Diviner](img/03-validation.png)

## Hâlâ nerede yanlış

- **Kalıcı gölge.** Hâlâ zayıf nokta: yıllık ortalamada ~28 K, en yüksek sıcaklıkta ~87 K hata. 240 m'lik yükseklik
  modeli küçük ölçekli gölgeleri çözemiyor; gerçek duvarlar için tek bir katsayı hâlâ kaba bir yaklaşım.
- **Güneşli sırtlar sıcak çıkabiliyor.** Shackleton krateri yakınındaki ünlü "connecting ridge"de model 115 K,
  Diviner 92 K diyor. En iyi tahminim: 480 m'lik Diviner hücresi aydınlık tepeyi gölgedeki yamaçlarla ortalıyor,
  model ise tek bir noktaya bakıyor. Ufku zeminden değil 10 m'lik direğin tepesinden almanın suçlu olup olmadığını da
  test ettim; farkın yalnızca 2 K'ini açıkladı.

## Çıkardığım dersler

1. **Ölçümle erken karşılaştırın.** Yatay zemin varsayımı zararsız görünüyordu ama ortalama 20 K saptırıyordu.
   Modeli yalnızca kendisiyle test ederek bunu hiç bulamazdım.
2. **Uydurulan her parametreye ayrılmış bir test gerekir.** Tek katsayıyla güzel bir sayı elde etmek kolay. Benim
   güvendiğim sayı, katsayıyı hiç görmemiş noktalardaki sayı.
3. **Hataları üründe gösterin.** Uygulamada bir "Model doğrulaması" grafiği var: eski modeli, yeni modeli ve
   seçtiğiniz noktayı Diviner'a karşı gösteriyor. Bu, kullanıcının diğer sayılara güvenini azaltmıyor, artırıyor.

Proje açık kaynak (MIT) ve tamamen tarayıcıda, NASA'nın kamuya açık verisiyle çalışıyor: LRO LOLA, LRO Diviner,
MGS MOLA ve NASA SWIM. Yöntem ve tüm doğrulama testleri [docs/METHOD.md](METHOD.md) dosyasında anlatılıyor.

- Canlı: https://emirhansaral1903.github.io/enerji-sistemleri/
- Kod: https://github.com/EmirhanSaral1903/enerji-sistemleri

---

## Paylaşım için kısa sürüm (LinkedIn)

> Ay ve Mars'ta güneş enerjisi santralinin nereye kurulacağını gösteren 3D etkileşimli bir atlas geliştirdim;
> tamamen tarayıcıda, NASA'nın kamuya açık verisiyle çalışıyor.
>
> En gurur duyduğum kısım bir özellik değil, bir test. Ay zemin sıcaklığı modelimi 119 rastgele kutup noktasında
> LRO Diviner ölçümleriyle karşılaştırdım. İlk model zemini yatay kabul ediyordu ve 20 K soğuk kalıyordu. Eğimi ve
> güneşli krater duvarlarından gelen ışınımı ekleyince ortalama hata 29 K'den 23 K'ye indi; bu sonuç, uydurduğum tek
> katsayıyı hiç görmemiş noktalarda. Kalıcı gölgeli kraterlerde hâlâ zayıf (~28 K) ve uygulama bunu açıkça söylüyor.
>
> Canlı demo ve yazı: https://emirhansaral1903.github.io/enerji-sistemleri/
> #uzay #NASA #Ay #veribilimi #react #threejs
