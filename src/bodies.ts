import { tt } from './i18n'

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
    name: tt('Ay', 'Moon'),
    radiusKm: 1737.4,
    sceneRadius: 0.75,
    position: [-2.6, 0, 0],
    heightLabel: tt('Çevreye göre yükseklik', 'Height above surroundings'),
    heightMin: 0,
    heightMax: 3000,
    heightHelp:
      tt(
        'Zirve ne kadar yüksekse ufuk o kadar aşağıda kalır ve Güneş daha uzun süre görünür. Kutup bölgelerindeki "sonsuz ışık zirveleri" bu etkiden kaynaklanır.',
        'The higher the peak, the lower the horizon and the longer the Sun stays visible. This is what creates the "peaks of eternal light" near the poles.',
      ),
    presets: [
      { name: tt('Connecting ridge (Shackleton kenarı, Güney Kutbu)', 'Connecting ridge (Shackleton rim, South Pole)'), lat: -89.47, lon: -138.04, heightM: 0, note: tt('LRO verisine göre güney kutbunun en aydınlık noktası. Artemis için aday bölge.', 'The best-lit spot at the south pole according to LRO data. An Artemis candidate region.') },
      { name: tt('Shackleton krateri içi (kalıcı gölge)', 'Inside Shackleton crater (permanent shadow)'), lat: -89.67, lon: 129.78, heightM: 0, note: tt('Milyarlarca yıldır güneş görmeyen soğuk bir tuzak. Su buzu var ama güneş enerjisi yok: enerji ışınlamanın tam hedefi.', 'A cold trap that has not seen the Sun for billions of years. Water ice but no solar power: the ideal target for power beaming.') },
      { name: tt('Apollo 11 iniş bölgesi', 'Apollo 11 landing site'), lat: 0.67, lon: 23.47, heightM: 0, note: tt('Ekvator: güneş güçlü ama gece yaklaşık 14,7 gün sürer.', 'Equator: strong sunlight, but the night lasts about 14.7 days.') },
      { name: tt('Peary krateri kenarı (Kuzey Kutbu)', 'Peary crater rim (North Pole)'), lat: 89.36, lon: 127.94, heightM: 0, note: tt('LRO verisine göre kuzey kutbunun en aydınlık noktası.', 'The best-lit spot at the north pole according to LRO data.') },
      { name: 'Mare Imbrium', lat: 32.8, lon: -15.6, heightM: 0, note: tt('Orta enlemde, geniş ve düz bir ova.', 'A wide, flat plain at mid latitude.') },
    ],
  },
  mars: {
    id: 'mars',
    name: 'Mars',
    radiusKm: 3389.5,
    sceneRadius: 1.45,
    position: [2.6, 0, 0],
    heightLabel: tt('Rakım (MOLA referansı)', 'Elevation (MOLA datum)'),
    heightMin: -8000,
    heightMax: 22000,
    heightHelp:
      tt(
        'Yüksek rakımda atmosfer daha ince olduğu için üstteki toz kolonu da azalır ve panele daha çok ışık ulaşır (ölçek yüksekliği yaklaşık 11 km).',
        'At high elevation the atmosphere is thinner, so there is less dust overhead and more light reaches the panel (scale height about 11 km).',
      ),
    presets: [
      { name: tt('Jezero krateri (Perseverance)', 'Jezero crater (Perseverance)'), lat: 18.44, lon: 77.45, heightM: -2600, note: tt('Antik bir göl yatağı, Perseverance gezgininin bölgesi.', 'An ancient lake bed, home of the Perseverance rover.') },
      { name: tt('Meridiani Planum (Opportunity)', 'Meridiani Planum (Opportunity)'), lat: -2.28, lon: -5.47, heightM: -1400, note: tt('Opportunity 15 yıl burada çalıştı; Haziran 2018 küresel toz fırtınası panellerini karartınca sustu. Görev takviminde "2018 toz fırtınası"nı oynat.', 'Opportunity worked here for 15 years and fell silent when the June 2018 global dust storm darkened its panels. Replay the "2018 dust storm" in the mission timeline.') },
      { name: tt('Gale krateri (Curiosity)', 'Gale crater (Curiosity)'), lat: -5.4, lon: 137.8, heightM: -4500, note: tt('Ekvatora yakın ve alçak bir bölge.', 'A low-lying region near the equator.') },
      { name: tt('Olympus Mons zirvesi', 'Olympus Mons summit'), lat: 17.34, lon: -133.03, heightM: 21170, note: tt('Toz kolonu çok ince. Güneş açısından en iyi yerlerden biri.', 'Very little dust overhead. One of the best places for sunlight.') },
      { name: 'Hellas Planitia', lat: -42.4, lon: 70.5, heightM: -7000, note: tt('Mars\'ın en derin havzası. Kalın atmosfer, toz fırtınalarının çıkış bölgesi.', 'The deepest basin on Mars. Thick atmosphere and a source region of dust storms.') },
      { name: tt('Utopia Planitia (yer altı buzu)', 'Utopia Planitia (subsurface ice)'), lat: 46.7, lon: 117.5, heightM: -4000, note: tt('Yer altında su buzu var ama kışın güneş zayıflıyor.', 'Water ice below the surface, but sunlight weakens in winter.') },
    ],
  },
}
