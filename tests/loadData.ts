import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { divinerFromBuffers, nasaDataFromBuffers, type Meta, type NasaData } from '../src/data'

const DIR = join(__dirname, '..', 'public', 'data')
const buf = (f: string) => {
  const b = readFileSync(join(DIR, f))
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer
}

let cached: NasaData | null = null
/** public/data altındaki hazır NASA verisini diskten yükler */
export function loadTestData(): NasaData {
  if (cached) return cached
  const meta = JSON.parse(readFileSync(join(DIR, 'meta.json'), 'utf8')) as Meta
  cached = nasaDataFromBuffers(
    meta,
    { moon: buf('moon_elev.bin'), mars: buf('mars_elev.bin'), s: buf('moon_illum_s.bin'), n: buf('moon_illum_n.bin') },
    { s: new Int16Array(buf('moon_dem_s.bin')), n: new Int16Array(buf('moon_dem_n.bin')) },
    { s: new Int16Array(buf('moon_demmax_s.bin')), n: new Int16Array(buf('moon_demmax_n.bin')) },
  )
  if (meta.marsIce) cached.marsIce = { c01: new Int8Array(buf('mars_ice_0_1.bin')), c15: new Int8Array(buf('mars_ice_1_5.bin')) }
  if (meta.moonDiviner) cached.diviner = divinerFromBuffers(['ice_s', 'ice_n', 'tmax_s', 'tmax_n', 'tavg_s', 'tavg_n'].map((k) => buf(`moon_${k}.bin`)))
  return cached
}

/** Mars 16 piksel/derece parçalarını diskten okur */
export const diskTileFetcher = async (key: string): Promise<ArrayBuffer> => buf(join('mars16', `${key}.bin`))
