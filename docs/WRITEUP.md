# I checked my lunar temperature model against NASA's measurements. Here's where it was wrong.

*[Türkçe](YAZI.md)*

I built [Moon & Mars Energy Atlas](https://emirhansaral1903.github.io/enerji-sistemleri/?lang=en), an interactive
3D tool for siting solar power on the Moon and Mars. You click a spot, and it runs the Sun across real NASA terrain
hour by hour for a year: how often the spot is lit, how long the nights are, how big the panels and batteries need
to be, and whether a laser could beam power into a shadowed crater to mine ice.

![Demo](demo.gif)

A tool like this produces a lot of confident-looking numbers. I wanted to know how much they could be trusted, so I
compared the ground temperature model with real measurements.

## Why temperature matters

At the lunar poles, temperature drives a surprising amount: the heater that keeps batteries from freezing, panel
efficiency, and whether water ice can survive in the regolith. My model solves 1-D heat conduction through the
regolith, hour by hour, with the thermal properties NASA's Diviner team published (Hayne et al. 2017). On the equator
it lands in the right range: noon ~390 K, pre-dawn ~95 K.

But the poles are not the equator.

## The test

LRO's Diviner radiometer has mapped polar surface temperatures for over a decade. The Diviner Polar Resource Product
(Paige et al. 2010) gives the annual mean and annual peak temperature for every ~480 m cell. I already used it for
the ice maps, so the comparison needed no new data.

The setup:
- I picked random points between 85° and 89.7° latitude at both poles.
- At each point, I traced the horizon from the LOLA elevation model and ran the model for two years, hour by hour.
- I compared the result with Diviner's annual mean and peak.

## Result 1: the model ran cold

On 119 random points, the original model was **20 K too cold on average** for the annual mean and **23 K too cold**
for the peak. The mean absolute error was 29 K and 43 K.

The reason was simple once I looked: the model treated the ground as **flat**, but Diviner measures real ground, which
slopes. A 10° slope facing the Sun at the pole gets far more energy than flat ground, because the Sun is only
1–2° above the horizon. On flat ground that light comes in almost sideways.

**Fix 1: slope.** I computed slope and aspect from the elevation model at the same ~480 m scale as a Diviner cell and
used the tilted surface for insolation. Bias on the peak went from −23 K to +10 K, and the mean absolute error
from 43 K to 33 K.

## Result 2: permanent shadows were far too cold

In permanently shadowed craters the model fell to ~23 K, a floor set only by the Moon's internal heat. Diviner
measures 40–80 K there. The missing energy is light and infrared from the **sunlit crater walls** around them.

**Fix 2: terrain radiation.** Each direction of the horizon takes up part of the sky (a view factor of `sin²h`). A
wall that faces the Sun absorbs sunlight and re-emits it almost at once, so it glows at about `S·cos i`. Only walls
facing the Sun contribute, and that set changes as the Sun circles the pole.

My first, purely physical version made shadowed craters far too warm (+60 K on the annual mean): it assumed whole
walls are lit, while at the pole only their upper parts are. I added a single coefficient for that, which came out
at about a third of the physical value.

**Fix 3: which walls are really lit.** That coefficient treated every wall alike, so the coldest craters came out too
warm. LRO has measured how often each spot on the poles sees the Sun, so I now weight each wall by its own measured
sunlight. Mean error in permanent shadow fell from 34 K to 28 K, and it's 52 K on flat ground. The price was tiny: on
ordinary points the annual-mean error went from 22.4 K to 22.6 K.

## Not fooling myself

One adjustable coefficient is enough to overfit, so I split the data:
- I chose the coefficient on **140 points**: 80 random ones and 60 in permanent shadow.
- I reported results on **179 different points** that never saw it: 119 random and 60 in permanent shadow.
- Diviner stores the peak clipped at 255 K, so I clipped the model the same way before comparing.

| Model | Annual mean: MAE / bias | Annual peak: MAE / bias |
|---|---|---|
| Flat ground | 29 K / −20 K | 43 K / −23 K |
| + slope | 25 K / −2 K | 33 K / +10 K |
| + terrain radiation | **23 K / +8 K** | **31 K / +13 K** |

The table covers the 119 random points.

![Model vs Diviner](img/03-validation.png)

## Where it's still wrong

- **Permanent shadow.** It's still the weak spot: about 28 K error on the annual mean and 87 K on the peak. The 240 m
  elevation model can't resolve small-scale shadows, and one coefficient is still a crude stand-in for real walls.
- **Sunlit ridges can run warm.** At the famous "connecting ridge" near Shackleton crater, the model says 115 K and
  Diviner 92 K. My best guess is that a 480 m Diviner cell averages the lit crest with shaded slopes, while the model
  sees one point. I also tested whether using the horizon from the top of a 10 m mast instead of the ground was to
  blame; it explained only 2 K of the gap.

## What I took away

1. **Compare with measurements early.** The flat-ground assumption looked harmless and was off by 20 K on average.
   I'd never have found it by checking the model against itself.
2. **Every fitted parameter needs a held-out test.** With one coefficient it's easy to get a pretty number. The untouched
   points are the number I trust.
3. **Show the errors in the product.** The app has a "Model validation" chart showing the old model, the new model
   and the spot you picked against Diviner. That makes users trust the other numbers more, not less.

The project is open source (MIT) and runs entirely in the browser on public NASA data: LRO LOLA, LRO Diviner, MGS
MOLA and NASA SWIM. The method and all the validation tests are documented in
[docs/METHOD.md](METHOD.md).

- Live: https://emirhansaral1903.github.io/enerji-sistemleri/?lang=en
- Code: https://github.com/EmirhanSaral1903/enerji-sistemleri

---

## Short versions for sharing

**Reddit (r/space, r/Moon, r/dataisbeautiful), title:**
> I built a 3D tool for siting solar power on the Moon and checked its temperature model against NASA's Diviner
> measurements: error went from 29 K to 23 K, and here's where it's still wrong [OC]

**Hacker News:**
> Show HN: Moon & Mars Energy Atlas – solar siting on real NASA terrain, validated against LRO Diviner

**LinkedIn:**
> I built an interactive 3D atlas for siting solar power on the Moon and Mars, running entirely in the browser on
> public NASA data.
>
> The part I'm proudest of isn't a feature, it's a test. I compared my lunar ground temperature model with LRO
> Diviner measurements at 119 random polar points. The original model assumed flat ground and ran 20 K cold. Adding
> slope and radiation from sunlit crater walls cut the mean error from 29 K to 23 K, on points held out from the one
> coefficient I fitted. It's still weak in permanently shadowed craters (~28 K), and the app says so.
>
> Live demo and write-up: https://emirhansaral1903.github.io/enerji-sistemleri/?lang=en
> #space #NASA #moon #dataviz #react #threejs
