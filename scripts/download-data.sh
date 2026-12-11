#!/usr/bin/env sh
# Ham NASA/USGS verisini raw-data/ klasörüne indirir (~374 MB).
# Ardından: npm run data
set -e
mkdir -p raw-data
cd raw-data
UA="enerji-atlasi/0.1"
get() { curl -sSfL -A "$UA" -o "$1" "$2"; echo "indirildi: $1"; }

SVS=https://svs.gsfc.nasa.gov/vis/a000000/a004700/a004720
get lroc_color_2k.jpg "$SVS/lroc_color_2k.jpg"
get ldem_4.tif        "$SVS/ldem_4.tif"

MOLA=https://pds-geosciences.wustl.edu/mgs/mgs-m-mola-5-megdr-l3-v1/mgsl_300x/meg004
get megt90n000cb.img "$MOLA/megt90n000cb.img"
get megt90n000cb.lbl "$MOLA/megt90n000cb.lbl"
# Işınlama görüş hattı için 16 piksel/derece (~3,7 km), 33 MB
MOLA16=https://pds-geosciences.wustl.edu/mgs/mgs-m-mola-5-megdr-l3-v1/mgsl_300x/meg016
get megt90n000eb.img "$MOLA16/megt90n000eb.img"
get megt90n000eb.lbl "$MOLA16/megt90n000eb.lbl"

get mars_viking_3840.jpg "https://upload.wikimedia.org/wikipedia/commons/thumb/1/1f/Mars_Viking_MDIM21_ClrMosaic_1km.jpg/3840px-Mars_Viking_MDIM21_ClrMosaic_1km.jpg"

ILL=https://pds-geosciences.wustl.edu/lro/lro-l-lola-3-rdr-v1/lrolol_1xxx/extras/illumination/img
for p in 85s 85n; do
  get "avgvisib_${p}_060m_201608.img" "$ILL/avgvisib_${p}_060m_201608.img"
  get "avgvisib_${p}_060m_201608.lbl" "$ILL/avgvisib_${p}_060m_201608.lbl"
done

DEM=https://pds-geosciences.wustl.edu/lro/lro-l-lola-3-rdr-v1/lrolol_1xxx/data/lola_gdr/polar/img
for p in 85s 85n; do
  get "ldem_${p}_40m.img" "$DEM/ldem_${p}_40m.img"
  get "ldem_${p}_40m.lbl" "$DEM/ldem_${p}_40m.lbl"
done

# NASA SWIM 2.0 Mars buz tutarlılığı (Morgan vd. 2021), 0–1 m ve 1–5 m GeoTIFF, ~9 MB zip
SWIM='https://swim.psi.edu/SWIM2Products.php?files%5B%5D='
for k in 0_1 1_5; do
  if [ ! -f "SWIM2_c${k}.tif" ]; then
    curl -fL -o "swim_${k}.zip" "${SWIM}C_i_${k}m:GeoTIFF" && unzip -oq "swim_${k}.zip" && rm "swim_${k}.zip"
  fi
done
