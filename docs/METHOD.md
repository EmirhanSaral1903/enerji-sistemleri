# Method and validation

A one-page summary of how the Moon & Mars Energy Atlas computes its numbers and how far they can be trusted.
Code references point to `src/`. [Back to README](../README.en.md) · [Türkçe README](../README.md)

## 1. Sunlight

**Sun position.** The Moon is modelled with a 29.53-day synodic day and a 1.54° axial tilt; real dates use Meeus
(ch. 47 lunar position, ch. 53 optical libration, ≈0.1°). Mars uses the NASA Mars24 algorithm (Ls, local mean and true
solar time) on an elliptical orbit. (`ephemeris.ts`, `solar.ts`)

**Horizon.** At the lunar poles the Sun skims 1–2° above the horizon, so terrain decides everything. For each point a
horizon is traced in 720 directions (0.5°) across the LOLA polar elevation model (240 m, from 40 m) out to ~170 km,
with planet curvature (drop = d²/2R). The visible fraction of the 0.53° solar disc is linear in the Sun's height above
the horizon at its azimuth. (`horizon.ts`)

**Flux.** Moon: 1361 W/m² scaled by the Sun's distance, no atmosphere. Mars: direct beam attenuated by dust,
`exp(−τ·airmass)`, plus diffuse light `(1 − att)·0.6·exp(−0.25τ)`. τ comes from a dust climate fitted to Spirit,
Opportunity, Curiosity and Pathfinder (latitude, season, elevation scaled by `exp(−z/11 km)`), or is set by hand.
Panels: fixed horizontal, vertical azimuth-tracking, or two-axis tracking.

## 2. Ground and panel temperature

**Regolith.** One-dimensional heat conduction down to ~1 m, solved implicitly (backward Euler, ≤1 h substeps,
tridiagonal solve) with a radiative surface `(1 − A)·G + L + k·∂T/∂z = εσT⁴`, Newton-linearised. Moon: Hayne et al.
(2017) Diviner model — density 1100 → 1800 kg/m³ with H = 6 cm, conductivity 0.74 → 3.4 mW/m·K, radiative term
χ = 2.7, temperature-dependent heat capacity, 18 mW/m² geothermal flux, albedo 0.12, ε = 0.95. Mars: thermal inertia
250 SI, albedo 0.25, atmospheric IR, surface held at or above the CO₂ frost point (~148 K). (`thermal.ts`)

**Slope and surrounding terrain (lunar poles).** Diviner measures real, sloping ground, so the model uses:

- *Slope and aspect* from central differences on the elevation model (±240 m, the same ~480 m scale as a Diviner
  cell). Insolation is `S·cos i` on the tilted surface, not `S·sin(elevation)` on flat ground.
- *Radiation from sunlit crater walls.* The terrain a point sees is split into 36 azimuth sectors, each with its view
  factor (`sin²h`) weighted by how often LRO measured that terrain to be sunlit. A wall there
  faces the point, is tilted β = 25°, and re-emits what it absorbs almost at once (low thermal inertia), so its
  exitance is ≈ `S·cos i_wall`. Only walls facing the Sun contribute. The sum is scaled by a single coefficient (2.5).
  It is above 1 because LRO's fraction averages over all Sun directions, while a wall is lit only when the Sun faces it.
  The annual model and the real-calendar mission timeline share this code. (`ground.ts`)
- *Ground-level horizon.* Ground temperature uses the horizon seen from the ground; panel sunlight uses the horizon
  from the top of the mast.

**Panel.** Radiative balance on both faces (plus convection in Martian air), absorptance 0.9, ε = 0.85; efficiency
falls 0.25%/K above 28 °C. Storage is kept at 0 °C by a heater fed from the batteries in the dark.

## 3. Power system

Panel area covers the load plus the energy to recharge storage through the longest dark period (round-trip 85%,
depth of discharge 80%), plus the heater. Storage mass: Li-ion 150 Wh/kg or regenerative fuel cells 600 Wh/kg.
Alternative: 40 kWe fission units (Kilopower class). The real-calendar simulation (`mission.ts`) runs panel, battery
and heater hour by hour from a chosen date and searches multipliers for the lightest outage-free system.

## 4. Power beaming, routes and water

- **Laser** (1070 nm, M² = 1.3, 30 cm aperture, 2 µrad jitter): Gaussian beam growth, captured fraction
  `1 − exp(−2a²/w²)`, 40% wall-plug, 50% laser-PV. **Microwave** (5.8 GHz): main-lobe capture, 80% DC→RF and 80%
  rectenna. Line of sight uses the same terrain and curvature as the horizon. (`beam.ts`)
- **Routes:** A\* on the 240 m grid with a slope limit (10–25°) and a cost for leaving the beam; wheel slip slows the
  rover on slopes (70% at 25°). (`pathfind.ts`, `traverse.ts`)
- **Water:** heating regolith from its Diviner mean temperature to 373 K, sublimation and excavation, 50% oven
  efficiency, 5.6 wt% water (LCROSS); electrolysis for propellant. The station is simulated hour by hour for a year;
  break-even = delivered mass ÷ annual production, independent of launch price. (`isru.ts`, `station.ts`, `economics.ts`)

## 5. Validation

| What | Against | Result |
|---|---|---|
| Polar sun fraction | LRO LOLA 18.6-year illumination maps, 100 random points | MAE 2.3 points, bias +1.0 |
| Ground temperature, annual mean | LRO Diviner Polar Resource Product, 119 random points | MAE 23 K, bias +8 K (flat model: 29 K, −20 K) |
| Ground temperature, annual peak | same, both clipped at 255 K as Diviner's product is | MAE 31 K, bias +13 K (flat: 43 K, −23 K) |
| Same, permanent shadow | 60 random points where LRO measured no sunlight | annual mean: MAE 28 K, bias −20 K (flat: 52 K, −49 K); peak: MAE 87 K, bias −76 K (flat: 123 K, −115 K) |
| Equatorial temperatures | Diviner range | noon 370–400 K, pre-dawn 85–110 K |
| Mars temperatures | Perseverance MEDA at Jezero | ~170–290 K |
| 2018 global dust storm | Opportunity: 645 → 22 Wh/sol (3.4%) | model 5.7% of pre-storm |
| Sun position | Curiosity and Perseverance landing times, Meeus example 53.a, real eclipse dates | within ~0.1° |

The terrain-radiation coefficient was chosen on 80 random points (seed 7) and 60 permanently shadowed points (seed 101), then
tested on 119 and 60 different points (seeds 12345 and 2024). An earlier version used one coefficient (0.3) without the
LRO weighting: 22 K on the general points and 34 K in permanent shadow.
The temperature data behind the in-app chart is regenerated with
`WRITE_VALIDATION=1 npx vitest run tests/validation.test.ts`.

![Model vs Diviner](img/03-validation.png)

## 6. Limits

- **Permanent shadow.** Temperature errors stay large there (~28 K on the annual mean, ~87 K on the peak). The 240 m
  terrain cannot resolve small shadows, and wall radiation is a one-coefficient approximation.
- **Sunlit ridges can run warm.** Example: at the connecting ridge the model gives 115 K for the annual mean and Diviner
  92 K. A ~480 m Diviner cell probably mixes the lit crest with shaded slopes.
- **Slope and terrain radiation need the elevation model**, so they apply only at the lunar poles (|latitude| ≥ 85°).
- **Mars dust** is an analytic climate fit, not a climate database. The **Martian heat capacity** used for water
  extraction is the lunar regolith's.
- **Masses and costs** are concept-study-level assumptions; only delivery to the surface is counted. **Ice maps**
  show where ice can be stable, not how much there is.
