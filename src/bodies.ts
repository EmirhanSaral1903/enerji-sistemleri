export type BodyId = 'moon' | 'mars'

export interface Preset {
  name: string
  lat: number
  lon: number
  heightM: number
  note: string
}

export interface BodyDef {
  id: BodyId
  name: string
  radiusKm: number
  /** Sahnedeki yarıçap (ölçek gerçek oranlara yakın tutuldu: Mars ≈ 1.95 × Ay) */
  sceneRadius: number
  position: [number, number, number]
  heightLabel: string
  heightMin: number
  heightMax: number
  heightHelp: string
  presets: Preset[]
}

export const BODIES: Record<BodyId, BodyDef> = {
  moon: {
    id: 'moon',
    name: 'Ay',
    radiusKm: 1737.4,
    sceneRadius: 0.75,
    position: [-2.6, 0, 0],
    heightLabel: 'Çevreye göre yükseklik',
    heightMin: 0,
    heightMax: 3000,
    heightHelp:
      'Zirve ne kadar yüksekse ufuk o kadar aşağıda kalır ve Güneş daha uzun süre görünür. Kutup bölgelerindeki "sonsuz ışık zirveleri" bu etkiden kaynaklanır.',
    presets: [
      { name: 'Connecting ridge (Shackleton kenarı, Güney Kutbu)', lat: -89.47, lon: -138.04, heightM: 0, note: 'LRO verisine göre güney kutbunun en aydınlık noktası. Artemis için aday bölge.' },
      { name: 'Shackleton krateri içi (kalıcı gölge)', lat: -89.67, lon: 129.78, heightM: 0, note: 'Milyarlarca yıldır güneş görmeyen soğuk bir tuzak. Su buzu var ama güneş enerjisi yok: enerji ışınlamanın tam hedefi.' },
      { name: 'Apollo 11 iniş bölgesi', lat: 0.67, lon: 23.47, heightM: 0, note: 'Ekvator: güneş güçlü ama gece yaklaşık 14,7 gün sürer.' },
      { name: 'Peary krateri kenarı (Kuzey Kutbu)', lat: 89.36, lon: 127.94, heightM: 0, note: 'LRO verisine göre kuzey kutbunun en aydınlık noktası.' },
      { name: 'Mare Imbrium', lat: 32.8, lon: -15.6, heightM: 0, note: 'Orta enlemde, geniş ve düz bir ova.' },
    ],
  },
  mars: {
    id: 'mars',
    name: 'Mars',
    radiusKm: 3389.5,
    sceneRadius: 1.45,
    position: [2.6, 0, 0],
    heightLabel: 'Rakım (MOLA referansı)',
    heightMin: -8000,
    heightMax: 22000,
    heightHelp:
      'Yüksek rakımda atmosfer daha ince olduğu için üstteki toz kolonu da azalır ve panele daha çok ışık ulaşır (ölçek yüksekliği yaklaşık 11 km).',
    presets: [
      { name: 'Jezero krateri (Perseverance)', lat: 18.44, lon: 77.45, heightM: -2600, note: 'Antik bir göl yatağı, Perseverance gezgininin bölgesi.' },
      { name: 'Gale krateri (Curiosity)', lat: -5.4, lon: 137.8, heightM: -4500, note: 'Ekvatora yakın ve alçak bir bölge.' },
      { name: 'Olympus Mons zirvesi', lat: 18.65, lon: -133.8, heightM: 21000, note: 'Toz kolonu çok ince. Güneş açısından en iyi yerlerden biri.' },
      { name: 'Hellas Planitia', lat: -42.4, lon: 70.5, heightM: -7000, note: 'Mars\'ın en derin havzası. Kalın atmosfer, toz fırtınalarının çıkış bölgesi.' },
      { name: 'Utopia Planitia (yer altı buzu)', lat: 46.7, lon: 117.5, heightM: -4000, note: 'Yer altında su buzu var ama kışın güneş zayıflıyor.' },
    ],
  },
}
