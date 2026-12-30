import type {
  AvatarId,
  CarId,
  CarUpgrades,
  CarVisualConfig,
  FinishType,
  PlayerProfile,
  RimStyle,
  SpoilerStyle,
  TrackId,
  UpgradeKey,
  WeatherId,
} from './types';

export interface TrackSpec {
  id: TrackId;
  name: string;
  subtitle: string;
  lengthLabel: string;
  difficulty: 'Oson' | "O'rta" | 'Qiyin';
  image: string;
  rewardBase: number;
  width: number;
  defaultWeather: WeatherId;
  elevationScale: number;
  theme: 'city' | 'desert' | 'mountain' | 'coast';
  points: [number, number, number][]; // [x, y, z] closed loop waypoints
}

export interface WeatherSpec {
  id: WeatherId;
  name: string;
  grip: number;
  visibility: string;
  fogDensity: number;
  skyTop: string;
  skyHorizon: string;
  sunColor: string;
  sunIntensity: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  roadWetness: number;
  exposure: number;
}

export type CarSilhouette =
  | 'coupe'
  | 'sedan'
  | 'wagon'
  | 'suv_box'
  | 'suv_coupe'
  | 'cybertruck'
  | 'muscle'
  | 'porsche911'
  | 'supercar'
  | 'hypercar'
  | 'speed_car';

export interface CarSpec {
  id: CarId;
  brand: string;
  name: string;
  category: string;
  price: number;
  baseSpeed: number; // max km/h scaled
  baseAccel: number;
  baseHandling: number;
  baseBraking: number;
  baseNitro: number;
  defaultColor: string;
  defaultFinish?: FinishType;
  defaultRimStyle?: RimStyle;
  defaultRimColor?: string;
  defaultSpoiler?: SpoilerStyle;
  defaultCaliper?: string;
  length: number;
  width: number;
  height: number;
  wheelRadius: number;
  wheelWidth: number;
  groundClearance: number;
  isEV?: boolean;
  bodyStyle: CarSilhouette;
}

export interface GiftItemSpec {
  id: string;
  name: string;
  cost: number;
  description: string;
  color: string;
}

export interface DailyQuestSpec {
  id: string;
  title: string;
  description: string;
  target: number;
  rewardCoins: number;
  unit: string;
}

export const TRACKS: TrackSpec[] = [
  {
    id: 'toshkent',
    name: 'Toshkent Tungi Magistral',
    subtitle: 'Yorqin shahar shoh ko‘chasi va keng burilishlar',
    lengthLabel: '3.4 km',
    difficulty: 'Oson',
    image: '/src/assets/images/track_toshkent_night_1798528918013.jpg',
    rewardBase: 1400,
    width: 19,
    defaultWeather: 'night',
    elevationScale: 1,
    theme: 'city',
    points: [
      [0, 0, 0],
      [0, 0, -110],
      [28, 0, -190],
      [110, 0, -210],
      [195, 0, -175],
      [230, 0, -90],
      [190, 0, -10],
      [155, 0, 65],
      [185, 0, 145],
      [115, 0, 195],
      [35, 0, 175],
      [-10, 0, 95],
    ],
  },
  {
    id: 'registon',
    name: 'Registon Qumli Trassasi',
    subtitle: 'Tarixiy gumbazlar va oltin qum tepaliklari orasida',
    lengthLabel: '3.9 km',
    difficulty: "O'rta",
    image: '/src/assets/images/track_registon_desert_1798528917730.jpg',
    rewardBase: 1900,
    width: 18,
    defaultWeather: 'sunny',
    elevationScale: 1,
    theme: 'desert',
    points: [
      [0, 0, 0],
      [0, 0, -125],
      [48, 2, -210],
      [140, 3, -230],
      [235, 1, -180],
      [245, 0, -85],
      [175, 2, -25],
      [215, 4, 70],
      [170, 2, 165],
      [75, 0, 200],
      [-25, 0, 145],
      [-18, 0, 70],
    ],
  },
  {
    id: 'chimyon',
    name: "Chimyon Tog' Yo'li",
    subtitle: 'Qorli cho‘qqilar, qarag‘ayzor va tik burilishlar',
    lengthLabel: '4.3 km',
    difficulty: 'Qiyin',
    image: '/src/assets/images/track_chimyon_mountain_1798528917942.jpg',
    rewardBase: 2600,
    width: 16.5,
    defaultWeather: 'snow',
    elevationScale: 1,
    theme: 'mountain',
    points: [
      [0, 0, 0],
      [0, 2, -105],
      [40, 8, -190],
      [130, 13, -225],
      [220, 10, -190],
      [250, 4, -100],
      [185, 7, -30],
      [155, 12, 45],
      [225, 9, 135],
      [140, 4, 210],
      [35, 2, 185],
      [-30, 0, 95],
    ],
  },
  {
    id: 'orol',
    name: 'Orol Sohili',
    subtitle: 'Suv yuzasi ko‘zgusi bo‘ylab tezkor to‘g‘ri yo‘l',
    lengthLabel: '4.1 km',
    difficulty: "O'rta",
    image: '/src/assets/images/track_orol_coast_1798528918240.jpg',
    rewardBase: 2200,
    width: 20,
    defaultWeather: 'rain',
    elevationScale: 1,
    theme: 'coast',
    points: [
      [0, 0, 0],
      [0, 0, -145],
      [25, 0, -245],
      [105, 0, -280],
      [195, 0, -240],
      [220, 0, -140],
      [165, 0, -45],
      [190, 0, 65],
      [155, 0, 175],
      [65, 0, 215],
      [-20, 0, 155],
      [-12, 0, 75],
    ],
  },
];

export const WEATHERS: WeatherSpec[] = [
  {
    id: 'sunny',
    name: 'Quyoshli',
    grip: 1.0,
    visibility: 'Yuqori',
    fogDensity: 0.0014,
    skyTop: '#245ea8',
    skyHorizon: '#f6d2a4',
    sunColor: '#fff1d1',
    sunIntensity: 3.1,
    hemiSky: '#a8d1ff',
    hemiGround: '#59422f',
    hemiIntensity: 1.15,
    roadWetness: 0.08,
    exposure: 1.08,
  },
  {
    id: 'rain',
    name: "Yomg'irli",
    grip: 0.84,
    visibility: "O'rta",
    fogDensity: 0.0031,
    skyTop: '#1b2638',
    skyHorizon: '#596b80',
    sunColor: '#b7cee8',
    sunIntensity: 1.6,
    hemiSky: '#7189a8',
    hemiGround: '#242933',
    hemiIntensity: 1.0,
    roadWetness: 0.92,
    exposure: 1.1,
  },
  {
    id: 'fog',
    name: 'Tumanli',
    grip: 0.92,
    visibility: 'Past',
    fogDensity: 0.0062,
    skyTop: '#566473',
    skyHorizon: '#bfc8cf',
    sunColor: '#eef2f5',
    sunIntensity: 1.5,
    hemiSky: '#cbd5e1',
    hemiGround: '#3d454d',
    hemiIntensity: 1.2,
    roadWetness: 0.35,
    exposure: 1.04,
  },
  {
    id: 'night',
    name: 'Tungi',
    grip: 0.95,
    visibility: 'Faralar',
    fogDensity: 0.0024,
    skyTop: '#050914',
    skyHorizon: '#162540',
    sunColor: '#8eb6ff',
    sunIntensity: 1.25,
    hemiSky: '#2e4a7d',
    hemiGround: '#10141f',
    hemiIntensity: 0.85,
    roadWetness: 0.45,
    exposure: 1.18,
  },
  {
    id: 'snow',
    name: 'Qorli',
    grip: 0.78,
    visibility: "O'rta",
    fogDensity: 0.0036,
    skyTop: '#4c6587',
    skyHorizon: '#dce6f2',
    sunColor: '#f5f9ff',
    sunIntensity: 2.2,
    hemiSky: '#d9e6f5',
    hemiGround: '#6c798a',
    hemiIntensity: 1.25,
    roadWetness: 0.5,
    exposure: 1.06,
  },
];

export const UZ_REGIONS: Array<{ code: string; name: string }> = [
  { code: '01', name: '01 — Toshkent' },
  { code: '10', name: '10 — Toshkent vil.' },
  { code: '20', name: '20 — Sirdaryo' },
  { code: '25', name: '25 — Jizzax' },
  { code: '30', name: '30 — Samarqand' },
  { code: '40', name: '40 — Farg‘ona' },
  { code: '50', name: '50 — Namangan' },
  { code: '60', name: '60 — Andijon' },
  { code: '70', name: '70 — Qashqadaryo' },
  { code: '75', name: '75 — Surxondaryo' },
  { code: '80', name: '80 — Buxoro' },
  { code: '85', name: '85 — Navoiy' },
  { code: '90', name: '90 — Xorazm' },
  { code: '95', name: '95 — Qoraqalpog‘iston' },
];

export function sanitizePlateNumber(raw: string | undefined | null): string {
  const cleaned = String(raw ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 12);
  return cleaned || '01 A 777 AA';
}

export function generateRandomPlate(regionCode?: string): string {
  const reg = regionCode && /^\d{2}$/.test(regionCode)
    ? regionCode
    : UZ_REGIONS[Math.floor(Math.random() * UZ_REGIONS.length)].code;
  const letters = 'ABEKMHOPCTYXZ';
  const l1 = letters[Math.floor(Math.random() * letters.length)];
  const l2 = letters[Math.floor(Math.random() * letters.length)];
  const l3 = letters[Math.floor(Math.random() * letters.length)];
  const presets = ['001', '777', '555', '888', '007', '100', '999', '111', '333', '700'];
  const num = Math.random() < 0.65
    ? presets[Math.floor(Math.random() * presets.length)]
    : String(Math.floor(100 + Math.random() * 899));
  return `${reg} ${l1} ${num} ${l2}${l3}`;
}

export const CARS: CarSpec[] = [
  // === CUSTOM UPLOADED SPEED CAR (DEFAULT) ===
  {
    id: 'speed_car_x',
    brand: 'Speed Car',
    name: 'Speed Car X',
    category: 'Maxsus 3D',
    price: 0,
    baseSpeed: 315,
    baseAccel: 92,
    baseHandling: 90,
    baseBraking: 89,
    baseNitro: 95,
    defaultColor: '#e8edf2',
    defaultFinish: 'metallic',
    defaultRimStyle: 'aero',
    defaultRimColor: '#cbd5e1',
    defaultSpoiler: 'carbon',
    defaultCaliper: '#f97316',
    length: 4.92,
    width: 2.18,
    height: 1.36,
    wheelRadius: 0.43,
    wheelWidth: 0.35,
    groundClearance: 0.2,
    bodyStyle: 'speed_car',
  },
  // === BMW (4) ===
  {
    id: 'bmw_m3_e46',
    brand: 'BMW',
    name: 'BMW M3 E46',
    category: 'Sport Kupe',
    price: 0,
    baseSpeed: 245,
    baseAccel: 73,
    baseHandling: 79,
    baseBraking: 76,
    baseNitro: 72,
    defaultColor: '#0284c7',
    defaultFinish: 'metallic',
    defaultRimStyle: 'mesh',
    defaultRimColor: '#cbd5e1',
    defaultSpoiler: 'lip',
    defaultCaliper: '#2563eb',
    length: 4.52,
    width: 1.92,
    height: 1.32,
    wheelRadius: 0.35,
    wheelWidth: 0.27,
    groundClearance: 0.16,
    bodyStyle: 'coupe',
  },
  {
    id: 'bmw_m4_g82',
    brand: 'BMW',
    name: 'BMW M4 Competition',
    category: 'Sport Kupe',
    price: 14000,
    baseSpeed: 278,
    baseAccel: 84,
    baseHandling: 86,
    baseBraking: 84,
    baseNitro: 80,
    defaultColor: '#047857',
    defaultFinish: 'metallic',
    defaultRimStyle: 'mesh',
    defaultRimColor: '#1e2430',
    defaultSpoiler: 'lip',
    defaultCaliper: '#dc2626',
    length: 4.72,
    width: 1.98,
    height: 1.31,
    wheelRadius: 0.365,
    wheelWidth: 0.29,
    groundClearance: 0.15,
    bodyStyle: 'coupe',
  },
  {
    id: 'bmw_m5_f90',
    brand: 'BMW',
    name: 'BMW M5 CS',
    category: 'Sport Sedan',
    price: 24000,
    baseSpeed: 298,
    baseAccel: 89,
    baseHandling: 84,
    baseBraking: 87,
    baseNitro: 84,
    defaultColor: '#14532d',
    defaultFinish: 'matte',
    defaultRimStyle: 'gold',
    defaultRimColor: '#c49a45',
    defaultSpoiler: 'lip',
    defaultCaliper: '#dc2626',
    length: 4.92,
    width: 2.02,
    height: 1.38,
    wheelRadius: 0.37,
    wheelWidth: 0.29,
    groundClearance: 0.16,
    bodyStyle: 'sedan',
  },
  {
    id: 'bmw_m8_comp',
    brand: 'BMW',
    name: 'BMW M8 Gran Coupe',
    category: 'GT Kupe',
    price: 34000,
    baseSpeed: 306,
    baseAccel: 90,
    baseHandling: 87,
    baseBraking: 88,
    baseNitro: 86,
    defaultColor: '#1d4ed8',
    defaultFinish: 'metallic',
    defaultRimStyle: 'sport',
    defaultRimColor: '#cbd5e1',
    defaultSpoiler: 'lip',
    defaultCaliper: '#eab308',
    length: 4.96,
    width: 2.04,
    height: 1.32,
    wheelRadius: 0.37,
    wheelWidth: 0.3,
    groundClearance: 0.15,
    bodyStyle: 'coupe',
  },

  // === Mercedes-AMG (4) ===
  {
    id: 'merc_c63_amg',
    brand: 'Mercedes',
    name: 'Mercedes-AMG C63 S',
    category: 'Sport Sedan',
    price: 16500,
    baseSpeed: 282,
    baseAccel: 85,
    baseHandling: 82,
    baseBraking: 84,
    baseNitro: 81,
    defaultColor: '#171c26',
    defaultFinish: 'gloss',
    defaultRimStyle: 'mesh',
    defaultRimColor: '#cbd5e1',
    defaultSpoiler: 'lip',
    defaultCaliper: '#dc2626',
    length: 4.74,
    width: 1.96,
    height: 1.36,
    wheelRadius: 0.36,
    wheelWidth: 0.28,
    groundClearance: 0.15,
    bodyStyle: 'sedan',
  },
  {
    id: 'merc_e63_amg',
    brand: 'Mercedes',
    name: 'Mercedes-AMG E63 S',
    category: 'Biznes Sedan',
    price: 26000,
    baseSpeed: 296,
    baseAccel: 88,
    baseHandling: 83,
    baseBraking: 86,
    baseNitro: 83,
    defaultColor: '#475569',
    defaultFinish: 'matte',
    defaultRimStyle: 'sport',
    defaultRimColor: '#1e2430',
    defaultSpoiler: 'lip',
    defaultCaliper: '#eab308',
    length: 4.94,
    width: 2.0,
    height: 1.39,
    wheelRadius: 0.37,
    wheelWidth: 0.29,
    groundClearance: 0.16,
    bodyStyle: 'sedan',
  },
  {
    id: 'merc_amg_gt',
    brand: 'Mercedes',
    name: 'Mercedes-AMG GT R',
    category: 'Superkar',
    price: 44000,
    baseSpeed: 316,
    baseAccel: 92,
    baseHandling: 94,
    baseBraking: 92,
    baseNitro: 88,
    defaultColor: '#15803d',
    defaultFinish: 'matte',
    defaultRimStyle: 'mesh',
    defaultRimColor: '#1e2430',
    defaultSpoiler: 'gt',
    defaultCaliper: '#eab308',
    length: 4.6,
    width: 2.08,
    height: 1.2,
    wheelRadius: 0.37,
    wheelWidth: 0.32,
    groundClearance: 0.13,
    bodyStyle: 'supercar',
  },
  {
    id: 'merc_g63_amg',
    brand: 'Mercedes',
    name: 'Mercedes-AMG G63',
    category: 'SUV / Gelik',
    price: 38000,
    baseSpeed: 256,
    baseAccel: 82,
    baseHandling: 72,
    baseBraking: 78,
    baseNitro: 82,
    defaultColor: '#18181b',
    defaultFinish: 'matte',
    defaultRimStyle: 'mesh',
    defaultRimColor: '#1e2430',
    defaultSpoiler: 'none',
    defaultCaliper: '#dc2626',
    length: 4.78,
    width: 2.1,
    height: 1.88,
    wheelRadius: 0.44,
    wheelWidth: 0.33,
    groundClearance: 0.28,
    bodyStyle: 'suv_box',
  },

  // === Tesla (3) ===
  {
    id: 'tesla_model_3',
    brand: 'Tesla',
    name: 'Tesla Model 3 Perf',
    category: 'Elektro Sedan',
    price: 9500,
    baseSpeed: 262,
    baseAccel: 88,
    baseHandling: 83,
    baseBraking: 82,
    baseNitro: 84,
    defaultColor: '#e2e8f0',
    defaultFinish: 'pearl',
    defaultRimStyle: 'aero',
    defaultRimColor: '#334155',
    defaultSpoiler: 'lip',
    defaultCaliper: '#dc2626',
    length: 4.68,
    width: 1.94,
    height: 1.36,
    wheelRadius: 0.355,
    wheelWidth: 0.27,
    groundClearance: 0.16,
    isEV: true,
    bodyStyle: 'sedan',
  },
  {
    id: 'tesla_model_s',
    brand: 'Tesla',
    name: 'Tesla Model S Plaid',
    category: 'Elektro Giper',
    price: 32000,
    baseSpeed: 322,
    baseAccel: 98,
    baseHandling: 86,
    baseBraking: 88,
    baseNitro: 95,
    defaultColor: '#b91c1c',
    defaultFinish: 'metallic',
    defaultRimStyle: 'aero',
    defaultRimColor: '#1e2430',
    defaultSpoiler: 'lip',
    defaultCaliper: '#dc2626',
    length: 4.96,
    width: 2.02,
    height: 1.33,
    wheelRadius: 0.37,
    wheelWidth: 0.3,
    groundClearance: 0.15,
    isEV: true,
    bodyStyle: 'sedan',
  },
  {
    id: 'tesla_cybertruck',
    brand: 'Tesla',
    name: 'Tesla Cybertruck',
    category: 'Elektro Pikap',
    price: 42000,
    baseSpeed: 252,
    baseAccel: 91,
    baseHandling: 71,
    baseBraking: 76,
    baseNitro: 88,
    defaultColor: '#94a3b8',
    defaultFinish: 'metallic',
    defaultRimStyle: 'aero',
    defaultRimColor: '#0f172a',
    defaultSpoiler: 'none',
    defaultCaliper: '#0ea5e9',
    length: 5.24,
    width: 2.16,
    height: 1.78,
    wheelRadius: 0.45,
    wheelWidth: 0.35,
    groundClearance: 0.3,
    isEV: true,
    bodyStyle: 'cybertruck',
  },

  // === Porsche (2) ===
  {
    id: 'porsche_911_gt3rs',
    brand: 'Porsche',
    name: 'Porsche 911 GT3 RS',
    category: 'Trek Superkar',
    price: 48000,
    baseSpeed: 312,
    baseAccel: 93,
    baseHandling: 97,
    baseBraking: 96,
    baseNitro: 88,
    defaultColor: '#0ea5e9',
    defaultFinish: 'gloss',
    defaultRimStyle: 'gold',
    defaultRimColor: '#d4af37',
    defaultSpoiler: 'carbon',
    defaultCaliper: '#eab308',
    length: 4.56,
    width: 2.06,
    height: 1.24,
    wheelRadius: 0.365,
    wheelWidth: 0.32,
    groundClearance: 0.13,
    bodyStyle: 'porsche911',
  },
  {
    id: 'porsche_taycan',
    brand: 'Porsche',
    name: 'Porsche Taycan Turbo S',
    category: 'Elektro Sport',
    price: 29000,
    baseSpeed: 288,
    baseAccel: 94,
    baseHandling: 89,
    baseBraking: 91,
    baseNitro: 90,
    defaultColor: '#38bdf8',
    defaultFinish: 'metallic',
    defaultRimStyle: 'aero',
    defaultRimColor: '#cbd5e1',
    defaultSpoiler: 'none',
    defaultCaliper: '#eab308',
    length: 4.9,
    width: 2.04,
    height: 1.32,
    wheelRadius: 0.37,
    wheelWidth: 0.3,
    groundClearance: 0.15,
    isEV: true,
    bodyStyle: 'coupe',
  },

  // === Audi (2) ===
  {
    id: 'audi_rs6',
    brand: 'Audi',
    name: 'Audi RS6 Avant',
    category: 'Sport Universal',
    price: 25000,
    baseSpeed: 294,
    baseAccel: 88,
    baseHandling: 84,
    baseBraking: 86,
    baseNitro: 83,
    defaultColor: '#64748b',
    defaultFinish: 'gloss',
    defaultRimStyle: 'sport',
    defaultRimColor: '#1e2430',
    defaultSpoiler: 'lip',
    defaultCaliper: '#dc2626',
    length: 4.94,
    width: 2.04,
    height: 1.44,
    wheelRadius: 0.38,
    wheelWidth: 0.3,
    groundClearance: 0.17,
    bodyStyle: 'wagon',
  },
  {
    id: 'audi_r8_v10',
    brand: 'Audi',
    name: 'Audi R8 V10 Plus',
    category: 'Superkar',
    price: 46000,
    baseSpeed: 320,
    baseAccel: 93,
    baseHandling: 93,
    baseBraking: 92,
    baseNitro: 89,
    defaultColor: '#eab308',
    defaultFinish: 'metallic',
    defaultRimStyle: 'sport',
    defaultRimColor: '#1e2430',
    defaultSpoiler: 'gt',
    defaultCaliper: '#dc2626',
    length: 4.46,
    width: 2.06,
    height: 1.18,
    wheelRadius: 0.36,
    wheelWidth: 0.32,
    groundClearance: 0.13,
    bodyStyle: 'supercar',
  },

  // === JDM / Japanese (3) ===
  {
    id: 'nissan_gtr_r35',
    brand: 'Nissan',
    name: 'Nissan GT-R R35 Nismo',
    category: 'JDM Superkar',
    price: 27500,
    baseSpeed: 308,
    baseAccel: 92,
    baseHandling: 89,
    baseBraking: 88,
    baseNitro: 86,
    defaultColor: '#e2e8f0',
    defaultFinish: 'pearl',
    defaultRimStyle: 'sport',
    defaultRimColor: '#1e2430',
    defaultSpoiler: 'gt',
    defaultCaliper: '#dc2626',
    length: 4.72,
    width: 2.02,
    height: 1.32,
    wheelRadius: 0.37,
    wheelWidth: 0.31,
    groundClearance: 0.15,
    bodyStyle: 'coupe',
  },
  {
    id: 'toyota_supra_mk5',
    brand: 'Toyota',
    name: 'Toyota GR Supra MK5',
    category: 'JDM Kupe',
    price: 15500,
    baseSpeed: 276,
    baseAccel: 83,
    baseHandling: 87,
    baseBraking: 84,
    baseNitro: 81,
    defaultColor: '#dc2626',
    defaultFinish: 'gloss',
    defaultRimStyle: 'sport',
    defaultRimColor: '#1e2430',
    defaultSpoiler: 'lip',
    defaultCaliper: '#dc2626',
    length: 4.42,
    width: 1.98,
    height: 1.24,
    wheelRadius: 0.355,
    wheelWidth: 0.29,
    groundClearance: 0.14,
    bodyStyle: 'coupe',
  },
  {
    id: 'toyota_lc300',
    brand: 'Toyota',
    name: 'Toyota Land Cruiser 300',
    category: "SUV / Yo'ltanlamas",
    price: 22000,
    baseSpeed: 238,
    baseAccel: 76,
    baseHandling: 70,
    baseBraking: 76,
    baseNitro: 78,
    defaultColor: '#e5e7eb',
    defaultFinish: 'pearl',
    defaultRimStyle: 'sport',
    defaultRimColor: '#cbd5e1',
    defaultSpoiler: 'none',
    defaultCaliper: '#64748b',
    length: 4.96,
    width: 2.08,
    height: 1.84,
    wheelRadius: 0.44,
    wheelWidth: 0.32,
    groundClearance: 0.28,
    bodyStyle: 'suv_box',
  },

  // === American Muscle (2) ===
  {
    id: 'ford_mustang_gt',
    brand: 'Ford',
    name: 'Ford Mustang GT500',
    category: 'Muscle Kar',
    price: 18500,
    baseSpeed: 290,
    baseAccel: 86,
    baseHandling: 79,
    baseBraking: 82,
    baseNitro: 85,
    defaultColor: '#2563eb',
    defaultFinish: 'gloss',
    defaultRimStyle: 'sport',
    defaultRimColor: '#1e2430',
    defaultSpoiler: 'gt',
    defaultCaliper: '#dc2626',
    length: 4.82,
    width: 2.02,
    height: 1.32,
    wheelRadius: 0.37,
    wheelWidth: 0.3,
    groundClearance: 0.16,
    bodyStyle: 'muscle',
  },
  {
    id: 'dodge_challenger',
    brand: 'Dodge',
    name: 'Dodge Challenger Hellcat',
    category: 'Muscle Kar',
    price: 21000,
    baseSpeed: 296,
    baseAccel: 89,
    baseHandling: 74,
    baseBraking: 80,
    baseNitro: 90,
    defaultColor: '#b91c1c',
    defaultFinish: 'metallic',
    defaultRimStyle: 'mesh',
    defaultRimColor: '#1e2430',
    defaultSpoiler: 'lip',
    defaultCaliper: '#dc2626',
    length: 4.98,
    width: 2.06,
    height: 1.38,
    wheelRadius: 0.375,
    wheelWidth: 0.31,
    groundClearance: 0.17,
    bodyStyle: 'muscle',
  },

  // === Italian Exotics (3) ===
  {
    id: 'lamborghini_aventador',
    brand: 'Lamborghini',
    name: 'Lamborghini Aventador SVJ',
    category: 'Superkar',
    price: 62000,
    baseSpeed: 336,
    baseAccel: 95,
    baseHandling: 94,
    baseBraking: 94,
    baseNitro: 92,
    defaultColor: '#65a30d',
    defaultFinish: 'pearl',
    defaultRimStyle: 'mesh',
    defaultRimColor: '#d4af37',
    defaultSpoiler: 'carbon',
    defaultCaliper: '#65a30d',
    length: 4.82,
    width: 2.16,
    height: 1.1,
    wheelRadius: 0.37,
    wheelWidth: 0.34,
    groundClearance: 0.12,
    bodyStyle: 'supercar',
  },
  {
    id: 'ferrari_sf90',
    brand: 'Ferrari',
    name: 'Ferrari SF90 Stradale',
    category: 'Giperkar',
    price: 68000,
    baseSpeed: 340,
    baseAccel: 97,
    baseHandling: 96,
    baseBraking: 96,
    baseNitro: 93,
    defaultColor: '#dc2626',
    defaultFinish: 'gloss',
    defaultRimStyle: 'sport',
    defaultRimColor: '#cbd5e1',
    defaultSpoiler: 'lip',
    defaultCaliper: '#eab308',
    length: 4.74,
    width: 2.12,
    height: 1.12,
    wheelRadius: 0.37,
    wheelWidth: 0.33,
    groundClearance: 0.12,
    bodyStyle: 'supercar',
  },
  {
    id: 'lamborghini_urus',
    brand: 'Lamborghini',
    name: 'Lamborghini Urus',
    category: 'Super SUV',
    price: 40000,
    baseSpeed: 302,
    baseAccel: 89,
    baseHandling: 82,
    baseBraking: 86,
    baseNitro: 85,
    defaultColor: '#facc15',
    defaultFinish: 'gloss',
    defaultRimStyle: 'sport',
    defaultRimColor: '#1e2430',
    defaultSpoiler: 'lip',
    defaultCaliper: '#facc15',
    length: 5.04,
    width: 2.12,
    height: 1.62,
    wheelRadius: 0.43,
    wheelWidth: 0.34,
    groundClearance: 0.24,
    bodyStyle: 'suv_coupe',
  },

  // === Ultra-Luxury & Hyper (2) ===
  {
    id: 'rolls_royce_cullinan',
    brand: 'Rolls-Royce',
    name: 'Rolls-Royce Cullinan',
    category: 'Lyuks SUV',
    price: 54000,
    baseSpeed: 258,
    baseAccel: 79,
    baseHandling: 74,
    baseBraking: 82,
    baseNitro: 76,
    defaultColor: '#1e293b',
    defaultFinish: 'metallic',
    defaultRimStyle: 'mesh',
    defaultRimColor: '#cbd5e1',
    defaultSpoiler: 'none',
    defaultCaliper: '#94a3b8',
    length: 5.2,
    width: 2.14,
    height: 1.82,
    wheelRadius: 0.44,
    wheelWidth: 0.32,
    groundClearance: 0.26,
    bodyStyle: 'suv_box',
  },
  {
    id: 'bugatti_chiron',
    brand: 'Bugatti',
    name: 'Bugatti Chiron Super',
    category: 'Giperkar',
    price: 88000,
    baseSpeed: 365,
    baseAccel: 99,
    baseHandling: 96,
    baseBraking: 98,
    baseNitro: 98,
    defaultColor: '#0284c7',
    defaultFinish: 'pearl',
    defaultRimStyle: 'aero',
    defaultRimColor: '#cbd5e1',
    defaultSpoiler: 'lip',
    defaultCaliper: '#0284c7',
    length: 4.78,
    width: 2.18,
    height: 1.14,
    wheelRadius: 0.38,
    wheelWidth: 0.35,
    groundClearance: 0.12,
    bodyStyle: 'hypercar',
  },
];

export const PAINT_SWATCHES = [
  { name: 'Olovli Mis', hex: '#d9480f' },
  { name: 'Poyga Qizil', hex: '#dc2626' },
  { name: 'Oltin Qahrabo', hex: '#d97706' },
  { name: 'Quyosh Sariq', hex: '#eab308' },
  { name: 'Zumrad Yashil', hex: '#059669' },
  { name: 'Moviy Osmon', hex: '#0284c7' },
  { name: 'Tun Ko‘k', hex: '#1e3a8a' },
  { name: 'Marvarid Oq', hex: '#e2e8f0' },
  { name: 'Titan Kulrang', hex: '#64748b' },
  { name: 'Obsidian Qora', hex: '#171c26' },
];

export const UNDERGLOW_SWATCHES = [
  { name: "O'chiq", hex: 'none' },
  { name: 'Qahrabo', hex: '#f59e0b' },
  { name: 'Qizil', hex: '#ef4444' },
  { name: 'Moviy', hex: '#0ea5e9' },
  { name: 'Zumrad', hex: '#10b981' },
  { name: 'Oq', hex: '#f8fafc' },
];

export const RIM_COLORS = [
  { name: 'Kumush', hex: '#cbd5e1' },
  { name: 'Qora', hex: '#1e2430' },
  { name: 'Oltin', hex: '#d4af37' },
  { name: 'Bronza', hex: '#b45309' },
  { name: 'Qizil', hex: '#b91c1c' },
];

export const FINISH_LABELS: Record<FinishType, string> = {
  gloss: 'Yaltiroq',
  metallic: 'Metallik',
  matte: 'Xira (Matte)',
  pearl: 'Marvarid',
};

export const RIM_LABELS: Record<RimStyle, string> = {
  sport: 'Sport',
  mesh: 'To‘rsimon',
  aero: 'Aero',
  gold: 'Oltin Yulduz',
};

export const SPOILER_LABELS: Record<SpoilerStyle, string> = {
  none: 'Yo‘q',
  lip: 'Ixcham',
  gt: 'GT Qanot',
  carbon: 'Karbon Pro',
};

export const UPGRADE_INFO: Record<
  UpgradeKey,
  { name: string; desc: string; baseCost: number }
> = {
  engine: {
    name: 'Dvigatel',
    desc: 'Maksimal tezlikni oshiradi',
    baseCost: 1600,
  },
  turbo: {
    name: 'Turbo',
    desc: 'Tezlanish quvvatini oshiradi',
    baseCost: 1900,
  },
  handling: {
    name: 'Boshqaruv',
    desc: 'Burilishlardagi barqarorlik',
    baseCost: 1400,
  },
  brakes: {
    name: 'Tormoz',
    desc: 'Tez va aniq to‘xtash',
    baseCost: 1200,
  },
  nitro: {
    name: 'Nitro',
    desc: 'Boost kuchi va davomiyligi',
    baseCost: 1700,
  },
};

export const STATUS_PRESETS = [
  'Tayyor',
  'Poygada',
  'Garajda',
  "Do'st qidirmoqda",
  'Turnirda',
  'Dam olmoqda',
];

export const AVATAR_OPTIONS: { id: AvatarId; label: string; bg: string; fg: string }[] = [
  { id: 'falcon', label: 'Burgut', bg: '#7c2d12', fg: '#fbbf24' },
  { id: 'wolf', label: 'Bo‘ri', bg: '#1e293b', fg: '#e2e8f0' },
  { id: 'lightning', label: 'Chaqmoq', bg: '#78350f', fg: '#fde047' },
  { id: 'crown', label: 'Toj', bg: '#713f12', fg: '#facc15' },
  { id: 'wheel', label: 'Rul', bg: '#0f172a', fg: '#38bdf8' },
  { id: 'flame', label: 'Olov', bg: '#7f1d1d', fg: '#fb923c' },
  { id: 'shield', label: 'Qalqon', bg: '#064e3b', fg: '#34d399' },
  { id: 'star', label: 'Yulduz', bg: '#1e3a8a', fg: '#93c5fd' },
];

export const GIFT_CATALOG: GiftItemSpec[] = [
  {
    id: 'coins_500',
    name: 'Kichik Pul Sovg‘a',
    cost: 500,
    description: "Do'stingizga 500 so'm yuboradi",
    color: '#f59e0b',
  },
  {
    id: 'coins_2000',
    name: 'Katta Pul Sovg‘a',
    cost: 2000,
    description: "Do'stingizga 2 000 so'm yuboradi",
    color: '#eab308',
  },
  {
    id: 'nitro_pack',
    name: 'Nitro Paketi',
    cost: 1200,
    description: "1 200 so'm qiymatidagi bonus",
    color: '#ef4444',
  },
  {
    id: 'gold_cup',
    name: 'Oltin Kubok',
    cost: 3500,
    description: "3 500 so'm va faxriy kubok belgisi",
    color: '#d97706',
  },
  {
    id: 'vip_wheel',
    name: 'Sport G‘ildirak',
    cost: 1800,
    description: "1 800 so'm va garaj sovg‘asi",
    color: '#38bdf8',
  },
];

export const DAILY_QUESTS: DailyQuestSpec[] = [
  {
    id: 'finish_races',
    title: '3 ta poygani yakunlang',
    description: 'Istalgan trassada poygani finishgacha yetkazing',
    target: 3,
    rewardCoins: 1800,
    unit: 'poyga',
  },
  {
    id: 'win_race',
    title: "1 marta g'olib bo'ling",
    description: 'Poygada 1-o‘rinni egallang',
    target: 1,
    rewardCoins: 2400,
    unit: "g'alaba",
  },
  {
    id: 'upgrade_car',
    title: 'Mashinani yangilang',
    description: 'Garajda kamida 1 ta qismni kuchaytiring',
    target: 1,
    rewardCoins: 1200,
    unit: 'yangilash',
  },
  {
    id: 'send_social',
    title: 'Sovg‘a yoki xabar yuboring',
    description: "Do'stlarga chatda yozing yoki sovg'a yuboring",
    target: 1,
    rewardCoins: 900,
    unit: 'harakat',
  },
];

export const DAILY_BONUS_TABLE = [800, 1200, 1600, 2200, 2800, 3500, 5000];

export function getUpgradeCost(key: UpgradeKey, currentLevel: number): number {
  const base = UPGRADE_INFO[key].baseCost;
  return Math.round(base * Math.pow(1.65, currentLevel - 1));
}

export function getCarEffectiveStats(carId: CarId, upgrades: CarUpgrades) {
  const car = CARS.find((c) => c.id === carId) ?? CARS[0];
  return {
    topSpeedKmh: Math.round(car.baseSpeed + (upgrades.engine - 1) * 16 + (upgrades.turbo - 1) * 5),
    accel: Math.min(100, Math.round(car.baseAccel + (upgrades.turbo - 1) * 4.5 + (upgrades.engine - 1) * 2)),
    handling: Math.min(100, Math.round(car.baseHandling + (upgrades.handling - 1) * 4.5)),
    braking: Math.min(100, Math.round(car.baseBraking + (upgrades.brakes - 1) * 5)),
    nitro: Math.min(100, Math.round(car.baseNitro + (upgrades.nitro - 1) * 5)),
  };
}

const LEGACY_CAR_MAP: Record<string, CarId> = {
  burgut: 'bmw_m3_e46',
  qoplon: 'bmw_m4_g82',
  tulpor: 'porsche_911_gt3rs',
  shunqor: 'bugatti_chiron',
};

export function migrateCarId(id: string | undefined | null): CarId {
  if (!id) return 'bmw_m3_e46';
  if (CARS.some((c) => c.id === id)) return id as CarId;
  return LEGACY_CAR_MAP[id] ?? 'bmw_m3_e46';
}

export function defaultCarConfig(carId: CarId): CarVisualConfig {
  const car = CARS.find((c) => c.id === carId) ?? CARS[0];
  return {
    paintColor: car.defaultColor,
    finish: car.defaultFinish ?? 'metallic',
    rimStyle: car.defaultRimStyle ?? 'sport',
    rimColor: car.defaultRimColor ?? '#cbd5e1',
    spoiler: car.defaultSpoiler ?? 'lip',
    underglow: car.id === 'speed_car_x' ? '#f97316' : 'none',
    windowTint: car.id === 'speed_car_x' ? 0.42 : car.bodyStyle === 'suv_box' || car.bodyStyle === 'suv_coupe' ? 0.72 : 0.62,
    caliperColor: car.defaultCaliper ?? '#ef4444',
    plateNumber: car.id === 'speed_car_x' ? '01 S 777 XX' : '01 A 777 AA',
  };
}

export function defaultUpgrades(): CarUpgrades {
  return {
    engine: 1,
    turbo: 1,
    handling: 1,
    brakes: 1,
    nitro: 1,
  };
}

export function buildAllCarConfigs(): Record<CarId, CarVisualConfig> {
  const out = {} as Record<CarId, CarVisualConfig>;
  for (const car of CARS) {
    out[car.id] = defaultCarConfig(car.id);
  }
  return out;
}

export function buildAllCarUpgrades(): Record<CarId, CarUpgrades> {
  const out = {} as Record<CarId, CarUpgrades>;
  for (const car of CARS) {
    out[car.id] = defaultUpgrades();
  }
  return out;
}

export function ensureProfileCars(profile: PlayerProfile): PlayerProfile {
  if (!profile.carConfigs || typeof profile.carConfigs !== 'object') {
    profile.carConfigs = buildAllCarConfigs();
  }
  if (!profile.carUpgrades || typeof profile.carUpgrades !== 'object') {
    profile.carUpgrades = buildAllCarUpgrades();
  }
  for (const car of CARS) {
    if (!profile.carConfigs[car.id]) {
      profile.carConfigs[car.id] = defaultCarConfig(car.id);
    } else if (!profile.carConfigs[car.id].plateNumber) {
      profile.carConfigs[car.id].plateNumber = defaultCarConfig(car.id).plateNumber;
    }
    if (!profile.carUpgrades[car.id]) {
      profile.carUpgrades[car.id] = defaultUpgrades();
    }
  }
  const migratedUnlocked = Array.from(
    new Set((Array.isArray(profile.unlockedCars) ? profile.unlockedCars : ['speed_car_x', 'bmw_m3_e46']).map((id) => migrateCarId(id))),
  );
  const needsAutoSelectSpeedCar = !migratedUnlocked.includes('speed_car_x');
  if (!migratedUnlocked.includes('bmw_m3_e46')) {
    migratedUnlocked.unshift('bmw_m3_e46');
  }
  if (needsAutoSelectSpeedCar) {
    migratedUnlocked.unshift('speed_car_x');
  }
  profile.unlockedCars = migratedUnlocked;
  profile.selectedCar = needsAutoSelectSpeedCar ? 'speed_car_x' : migrateCarId(profile.selectedCar);
  if (!profile.unlockedCars.includes(profile.selectedCar)) {
    profile.selectedCar = profile.unlockedCars[0] ?? 'speed_car_x';
  }
  return profile;
}

export function createDefaultProfile(id: string, name = 'Poygachi'): PlayerProfile {
  const today = new Date().toISOString().slice(0, 10);
  return {
    id,
    name,
    avatar: 'falcon',
    status: 'Tayyor',
    customNote: 'Poygaga tayyorman!',
    coins: 5500,
    rating: 1000,
    wins: 0,
    races: 0,
    bestLapMs: null,
    totalEarned: 0,
    giftsReceived: 0,
    giftsSent: 0,
    unlockedCars: ['speed_car_x', 'bmw_m3_e46'],
    selectedCar: 'speed_car_x',
    carConfigs: buildAllCarConfigs(),
    carUpgrades: buildAllCarUpgrades(),
    streakDays: 0,
    lastDailyClaim: null,
    dailyDate: today,
    questProgress: {},
    questClaimed: [],
    updatedAt: Date.now(),
  };
}

export function formatMoney(amount: number): string {
  return `${Math.round(amount).toLocaleString('uz-UZ').replace(/,/g, ' ')} so'm`;
}

export function formatTimeMs(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms) || ms <= 0) return '--:--.--';
  const totalSec = ms / 1000;
  const mins = Math.floor(totalSec / 60);
  const secs = Math.floor(totalSec % 60);
  const hundredths = Math.floor((ms % 1000) / 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}
