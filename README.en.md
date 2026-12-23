# Moon & Mars Energy Atlas

[Türkçe](README.md) · **English**

**Live demo:** https://emirhansaral1903.github.io/enerji-sistemleri/?lang=en

An interactive 3D tool for siting solar power on the Moon and Mars, built entirely on public NASA data. Pick a spot
on the globe and it works out how much sunlight the spot gets over a year, how long the nights last, and what a power
system would need: panel area, storage, mass and delivery cost, compared with a fission reactor. Where the Sun never
shines, you can beam power in by laser or microwave, plan a rover route and size a water-mining station. Every number
comes from a physical model run hour by hour on real terrain, and the ground temperature model is checked against
LRO Diviner measurements.

![Demo](docs/demo.gif)

## What it does

**Sunlight on real terrain**
- Moon: for every polar point, a 720-direction horizon is traced on the LRO LOLA elevation model, including planet
  curvature. The Sun's elevation *and* azimuth are simulated, with a partly visible solar disc counted correctly. Sun
  fractions match LRO's measured illumination maps.
- Mars: elliptical orbit and seasons (Ls), a dust climate fitted to rover measurements (latitude, season, elevation),
  and the 2018 global dust storm replayed with Opportunity's measured optical depths.
- Mast height matters: at the Shackleton "connecting ridge" a 2 m panel sees the Sun 86% of the time, a 30 m tower 96%.

**Power system and mission timeline**
- Sizing for a continuous load: panel area, Li-ion or regenerative fuel-cell storage, mass, delivery cost, and a 40 kWe
  fission reactor as the alternative.
- A real-calendar simulation runs the panel and battery hour by hour from a chosen date; it finds the outages that
  annual averages hide and searches for the lightest outage-free system.
- Hourly regolith heat conduction (Hayne et al. 2017) drives ground temperature, panel efficiency and the heater that
  keeps storage at 0 °C.

**Power beaming, routes and water**
- Line of sight with terrain profile, laser (1070 nm) and microwave (5.8 GHz) efficiency chains, coverage maps of what
  a tower can reach inside permanently shadowed craters.
- Rover routes planned with A\* on the 240 m terrain grid, respecting a slope limit and staying in the beam; timed
  traverses with battery, charging and waiting.
- Water ice from LRO Diviner (Moon) and NASA SWIM (Mars). A water-production station (tower, laser, plant, rover) is
  simulated for a year and its break-even time versus shipping water from Earth is computed. Example: at the
  connecting ridge, a 2.5 t station pays for itself as water in about 6 months.

**Planning tools**
- Find the best site near a target (e.g. ice in a shadowed crater), Artemis III candidate regions ranked by sunlight,
  Earth visibility and reachable ice, human Mars landing candidates scored on ice, sunlight and terrain.
- Earth visibility and communication blackouts from the lunar poles, lunar eclipses included.
- Side-by-side comparison (CSV / PNG), a one-page **mission report** (PNG / PDF, drawn in the browser), shareable links,
  a guided tour, works offline (PWA) and on phones. Turkish and English.

| | |
|---|---|
| ![Site analysis](docs/img/02-site-analysis.png) | ![Power beaming](docs/img/05-power-beaming.png) |
| ![Mission report](docs/img/04-mission-report.png) | ![Mars landing candidates and ice](docs/img/06-mars-landing-ice.png) |

## Validation

The models are tested against measurements, not just against themselves (87 unit tests, 10 browser tests on every
push). Highlights:

- **Sunlight:** modelled sun fractions at the lunar poles agree with LRO's 18.6-year illumination maps (100 random
  points: mean absolute difference 2.3 percentage points, bias +1.0). Connecting ridge: model 86%, LRO 88%.
- **Ground temperature:** compared with LRO Diviner's measured annual mean and peak temperature at 119 random polar
  points that played no part in tuning:

  | Model | Annual mean: MAE / bias | Annual peak: MAE / bias |
  |---|---|---|
  | Flat ground (old) | 29 K / −20 K | 43 K / −23 K |
  | + slope | 25 K / −2 K | 33 K / +10 K |
  | + radiation from surrounding terrain (current) | **23 K / +8 K** | **31 K / +13 K** |

  In 60 separate permanently shadowed points the annual-mean error drops from 52 K (flat ground) to 28 K.

  ![Validation chart](docs/img/03-validation.png)
- **Mars:** the 2018 storm cuts modelled output to 5.7% of pre-storm (Opportunity measured 3.4%); hourly temperatures
  fall in the range Perseverance's MEDA recorded at Jezero.

Details, equations and limits: [docs/METHOD.md](docs/METHOD.md). The story of how the temperature model was checked
and fixed: [docs/WRITEUP.md](docs/WRITEUP.md).

## Run it

```sh
npm install
npm run dev
npm test                       # unit tests: physics, line of sight, validation against LRO data
npm run build && npm run e2e   # browser tests (first time: npx playwright install chromium)
```

Processed data (`public/data`, `public/textures`, ~58 MB) is in the repository. To rebuild it from raw NASA files see
the scripts in `package.json` (`data:download`, `data`, `data:diviner`, `data:swim`). README images are regenerated
with `npm run build && node scripts/capture-demo.mjs`.

Stack: React 19, React Three Fiber / three.js, TypeScript, Vite, Vitest, Playwright. Heavy computations run in a Web
Worker. Deployed to GitHub Pages by GitHub Actions after all tests pass.

## Data sources (public domain)

| Data | Source |
|---|---|
| Moon colour and global elevation | NASA SVS CGI Moon Kit (LRO LROC, LOLA) |
| Lunar polar elevation (40 m → 240 m) | LRO LOLA LDEM_85S/85N_40M |
| Lunar polar sun visibility | LRO LOLA AVGVISIB_85S/85N_060M (Mazarico et al. 2011) |
| Lunar polar ice stability and surface temperature | LRO Diviner Polar Resource Product (Paige et al. 2010, *Science* 330, 479) |
| Mars elevation (4 and 16 px/°) | MGS MOLA MEGDR |
| Mars colour | Viking MDIM2.1 colour mosaic (NASA/JPL/USGS) |
| Mars water ice | NASA SWIM 2.0 ice consistency, 0–1 m and 1–5 m (Morgan et al. 2021, *Nature Astronomy* 5, 230) |
| Regolith thermal properties | Hayne et al. 2017, *JGR Planets* 122, 2371 |
| Human Mars landing sites | NASA First Landing Site / Exploration Zone Workshop (2015) |
| Artemis III regions | NASA, 28 Oct 2024; approximate points from the open lunar-lookout digitisation (MIT) |

Full links are in the [Turkish README](README.md#veri-kaynakları-kamu-malı).

## Known limits

- Masses and costs are rough, concept-study-level assumptions; only delivery to the surface is counted.
- Ice maps show where ice can be stable, not how much there is.
- In permanently shadowed craters the temperature error is still large (~28 K on the annual mean, ~87 K on the peak):
  the 240 m terrain model cannot resolve small-scale shadows.
- The Mars dust climate is an analytic fit, not a climate database.

## License

Code: [MIT](LICENSE). Third-party data, images and libraries keep their own licences.
