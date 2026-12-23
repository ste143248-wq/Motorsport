import {
  ActiveSponsor,
  CarPart,
  CareerState,
  Circuit,
  Driver,
  GMARule,
  HQBuilding,
  LiveryPattern,
  MailMessage,
  NavSection,
  PartType,
  PitCrewMember,
  PitRoleId,
  RegulationPatchKey,
  SeriesTier,
  SponsorOffer,
  StaffMember,
  Team,
  TierRegulations,
} from '../types/game';
import {
  createEmptyLedger,
  createSponsorPoolForTier,
  getTierEconomyScale,
  HQ_UPGRADE_COSTS,
  HQ_UPKEEP_STEP_ADD,
} from './economyConfig';

// Authentic 3.5x Grand Prix F1 spline loops (~2,200 - 2,500m circumference, wide long main straights)
const S = 3.5;

const PARK_SPLINE: [number, number, number][] = [
  [28 * S, 0, 42 * S],
  [82 * S, 0, 42 * S],
  [112 * S, 0, 32 * S], // Heavy braking T1
  [114 * S, 0, 12 * S],
  [92 * S, 0, -4 * S], // Fast sweeping right
  [104 * S, 0, -26 * S], // Technical chicane
  [76 * S, 0, -36 * S],
  [46 * S, 0, -22 * S], // Fast S-curves
  [18 * S, 0, -44 * S],
  [-22 * S, 0, -54 * S], // Back straight
  [-72 * S, 0, -48 * S],
  [-108 * S, 0, -26 * S], // Hairpin braking zone
  [-98 * S, 0, 2 * S],
  [-110 * S, 0, 28 * S], // Parabolica entry
  [-76 * S, 0, 42 * S],
  [-22 * S, 0, 42 * S],
];

const HARBOUR_SPLINE: [number, number, number][] = [
  [26 * S, 0, 40 * S],
  [78 * S, 0, 40 * S],
  [104 * S, 0, 26 * S], // Marina T1
  [100 * S, 0, 2 * S],
  [74 * S, 0, -10 * S], // Harbour chicane
  [66 * S, 0, -34 * S],
  [36 * S, 0, -54 * S], // Tight hairpin
  [4 * S, 0, -46 * S],
  [-22 * S, 0, -24 * S], // Waterfront esses
  [-58 * S, 0, -46 * S],
  [-98 * S, 0, -32 * S],
  [-108 * S, 0, 6 * S],
  [-82 * S, 0, 40 * S],
  [-26 * S, 0, 40 * S],
];

const NIGHT_SPLINE: [number, number, number][] = [
  [28 * S, 0, 44 * S],
  [84 * S, 0, 44 * S],
  [108 * S, 0, 28 * S], // Floodlit T1
  [102 * S, 0, -10 * S],
  [72 * S, 0, -28 * S], // Stadium chicane
  [40 * S, 0, -12 * S],
  [16 * S, 0, -46 * S],
  [-28 * S, 0, -54 * S],
  [-64 * S, 0, -26 * S], // 90-degree street section
  [-102 * S, 0, -18 * S],
  [-108 * S, 0, 20 * S],
  [-78 * S, 0, 44 * S],
  [-24 * S, 0, 44 * S],
];

const DESERT_SPLINE: [number, number, number][] = [
  [30 * S, 0, 42 * S],
  [88 * S, 0, 42 * S],
  [118 * S, 0, 24 * S], // Long braking zone
  [108 * S, 0, -14 * S],
  [74 * S, 0, -44 * S], // High-speed sweeper
  [32 * S, 0, -32 * S],
  [0 * S, 0, -54 * S], // Fast desert esses
  [-48 * S, 0, -50 * S],
  [-92 * S, 0, -34 * S],
  [-116 * S, 0, -8 * S], // Hairpin
  [-106 * S, 0, 22 * S],
  [-78 * S, 0, 42 * S],
  [-24 * S, 0, 42 * S],
];

const MAP_PRESETS = {
  HARBOUR: {
    mapTheme: 'HARBOUR' as const,
    carScale: 1.15,
    splinePoints: HARBOUR_SPLINE,
  },
  PARK: {
    mapTheme: 'PARK' as const,
    carScale: 1.15,
    splinePoints: PARK_SPLINE,
  },
  NIGHT: {
    mapTheme: 'NIGHT' as const,
    carScale: 1.15,
    splinePoints: NIGHT_SPLINE,
  },
  DESERT: {
    mapTheme: 'DESERT' as const,
    carScale: 1.15,
    splinePoints: DESERT_SPLINE,
  },
};

export const CIRCUITS: Circuit[] = [
  {
    id: 'monza',
    name: 'Autodromo Brianteo',
    country: 'Italia',
    laps: 16,
    lengthKm: 5.79,
    isNight: false,
    rainChance: 22,
    keyStats: { motore: 5, aerodinamica: 2, freni: 5, usuraGomme: 3 },
    ...MAP_PRESETS.PARK,
  },
  {
    id: 'silverstone',
    name: 'Silverstone Park',
    country: 'Regno Unito',
    laps: 15,
    lengthKm: 5.89,
    isNight: false,
    rainChance: 48,
    keyStats: { motore: 4, aerodinamica: 5, freni: 3, usuraGomme: 5 },
    ...MAP_PRESETS.PARK,
  },
  {
    id: 'singapore',
    name: 'Marina Bay Harbour',
    country: 'Singapore',
    laps: 16,
    lengthKm: 4.94,
    isNight: true,
    rainChance: 35,
    keyStats: { motore: 2, aerodinamica: 5, freni: 5, usuraGomme: 4 },
    ...MAP_PRESETS.NIGHT,
  },
  {
    id: 'suzuka',
    name: 'Suzuka West',
    country: 'Giappone',
    laps: 15,
    lengthKm: 5.81,
    isNight: false,
    rainChance: 38,
    keyStats: { motore: 4, aerodinamica: 5, freni: 3, usuraGomme: 4 },
    ...MAP_PRESETS.PARK,
  },
  {
    id: 'spa',
    name: 'Ardennes Classic',
    country: 'Belgio',
    laps: 14,
    lengthKm: 7.0,
    isNight: false,
    rainChance: 55,
    keyStats: { motore: 5, aerodinamica: 4, freni: 4, usuraGomme: 4 },
    ...MAP_PRESETS.PARK,
  },
  {
    id: 'doha',
    name: 'Lusail Desert Ring',
    country: 'Qatar',
    laps: 16,
    lengthKm: 5.42,
    isNight: false,
    rainChance: 5,
    keyStats: { motore: 4, aerodinamica: 4, freni: 3, usuraGomme: 5 },
    ...MAP_PRESETS.DESERT,
  },
  {
    id: 'barcelona',
    name: 'Catalunya Montmelò',
    country: 'Spagna',
    laps: 15,
    lengthKm: 4.65,
    isNight: false,
    rainChance: 15,
    keyStats: { motore: 3, aerodinamica: 5, freni: 3, usuraGomme: 5 },
    ...MAP_PRESETS.HARBOUR,
  },
  {
    id: 'interlagos',
    name: 'São Paulo Bowl',
    country: 'Brasile',
    laps: 17,
    lengthKm: 4.31,
    isNight: false,
    rainChance: 45,
    keyStats: { motore: 4, aerodinamica: 4, freni: 4, usuraGomme: 3 },
    ...MAP_PRESETS.PARK,
  },
  {
    id: 'mugello',
    name: 'Toscana Hills',
    country: 'Italia',
    laps: 15,
    lengthKm: 5.24,
    isNight: false,
    rainChance: 20,
    keyStats: { motore: 4, aerodinamica: 5, freni: 3, usuraGomme: 4 },
    ...MAP_PRESETS.PARK,
  },
  {
    id: 'blacksea',
    name: 'Sochi Olympic Park',
    country: 'Georgia',
    laps: 15,
    lengthKm: 5.84,
    isNight: false,
    rainChance: 25,
    keyStats: { motore: 4, aerodinamica: 3, freni: 4, usuraGomme: 2 },
    ...MAP_PRESETS.HARBOUR,
  },
  {
    id: 'vancouver',
    name: 'Pacific Waterfront',
    country: 'Canada',
    laps: 16,
    lengthKm: 4.36,
    isNight: false,
    rainChance: 32,
    keyStats: { motore: 4, aerodinamica: 3, freni: 5, usuraGomme: 3 },
    ...MAP_PRESETS.HARBOUR,
  },
  {
    id: 'dubai',
    name: 'Emirates Twilight',
    country: 'EAU',
    laps: 15,
    lengthKm: 5.39,
    isNight: true,
    rainChance: 2,
    keyStats: { motore: 4, aerodinamica: 4, freni: 4, usuraGomme: 4 },
    ...MAP_PRESETS.NIGHT,
  },
];

interface TeamSeed {
  id: string;
  name: string;
  shortCode: string;
  tier: SeriesTier;
  primary: string;
  secondary: string;
  accent: string;
  pattern: LiveryPattern;
  budget: number;
  baseRating: number;
  targetPos: number;
}

export interface RealF1Preset {
  id: string;
  legacyKeywords: string[];
  name: string;
  shortCode: string;
  primary: string;
  secondary: string;
  accent: string;
  pattern: LiveryPattern;
  driver1: { name: string; shortName: string; nationality: string; age: number };
  driver2: { name: string; shortName: string; nationality: string; age: number };
}

export const REAL_F1_PRESETS: RealF1Preset[] = [
  {
    id: 'wmc_1',
    legacyKeywords: ['rossini', 'scuderia rossini', 'ferrari'],
    name: 'Scuderia Ferrari',
    shortCode: 'FER',
    primary: '#dc0000',
    secondary: '#141418',
    accent: '#facc15',
    pattern: LiveryPattern.ARROW,
    driver1: { name: 'Charles Leclerc', shortName: 'LEC', nationality: 'MON', age: 27 },
    driver2: { name: 'Lewis Hamilton', shortName: 'HAM', nationality: 'GBR', age: 40 },
  },
  {
    id: 'wmc_2',
    legacyKeywords: ['steinmann', 'steinmann motorsport', 'red bull'],
    name: 'Oracle Red Bull Racing',
    shortCode: 'RBR',
    primary: '#0f172a',
    secondary: '#dc2626',
    accent: '#facc15',
    pattern: LiveryPattern.DIAGONAL,
    driver1: { name: 'Max Verstappen', shortName: 'VER', nationality: 'NED', age: 27 },
    driver2: { name: 'Liam Lawson', shortName: 'LAW', nationality: 'NZL', age: 23 },
  },
  {
    id: 'wmc_3',
    legacyKeywords: ['windsor', 'kitano', 'mercedes'],
    name: 'Mercedes-AMG Petronas F1',
    shortCode: 'MER',
    primary: '#111827',
    secondary: '#d4d4d8',
    accent: '#00d2be',
    pattern: LiveryPattern.STRIPES,
    driver1: { name: 'George Russell', shortName: 'RUS', nationality: 'GBR', age: 27 },
    driver2: { name: 'Kimi Antonelli', shortName: 'ANT', nationality: 'ITA', age: 18 },
  },
  {
    id: 'wmc_4',
    legacyKeywords: ['panther', 'mclaren'],
    name: 'McLaren Formula 1 Team',
    shortCode: 'MCL',
    primary: '#ff8000',
    secondary: '#1c1917',
    accent: '#38bdf8',
    pattern: LiveryPattern.CARBON_FADE,
    driver1: { name: 'Lando Norris', shortName: 'NOR', nationality: 'GBR', age: 25 },
    driver2: { name: 'Oscar Piastri', shortName: 'PIA', nationality: 'AUS', age: 23 },
  },
  {
    id: 'wmc_5',
    legacyKeywords: ['veloce', 'aston martin'],
    name: 'Aston Martin Aramco F1',
    shortCode: 'AMR',
    primary: '#00594f',
    secondary: '#091c18',
    accent: '#84cc16',
    pattern: LiveryPattern.ARROW,
    driver1: { name: 'Fernando Alonso', shortName: 'ALO', nationality: 'ESP', age: 43 },
    driver2: { name: 'Lance Stroll', shortName: 'STR', nationality: 'CAN', age: 26 },
  },
  {
    id: 'wmc_6',
    legacyKeywords: ['garuda', 'alpine'],
    name: 'BWT Alpine F1 Team',
    shortCode: 'ALP',
    primary: '#1d4ed8',
    secondary: '#111827',
    accent: '#ec4899',
    pattern: LiveryPattern.DIAGONAL,
    driver1: { name: 'Pierre Gasly', shortName: 'GAS', nationality: 'FRA', age: 29 },
    driver2: { name: 'Jack Doohan', shortName: 'DOO', nationality: 'AUS', age: 22 },
  },
  {
    id: 'wmc_7',
    legacyKeywords: ['nordic', 'williams'],
    name: 'Atlassian Williams Racing',
    shortCode: 'WIL',
    primary: '#005aff',
    secondary: '#0f172a',
    accent: '#38bdf8',
    pattern: LiveryPattern.STRIPES,
    driver1: { name: 'Carlos Sainz', shortName: 'SAI', nationality: 'ESP', age: 30 },
    driver2: { name: 'Alexander Albon', shortName: 'ALB', nationality: 'THA', age: 28 },
  },
  {
    id: 'wmc_8',
    legacyKeywords: ['kodiak', 'racing bulls', 'rb'],
    name: 'Visa Cash App Racing Bulls',
    shortCode: 'VCB',
    primary: '#f8fafc',
    secondary: '#1d4ed8',
    accent: '#ef4444',
    pattern: LiveryPattern.CHEVRON,
    driver1: { name: 'Yuki Tsunoda', shortName: 'TSU', nationality: 'JPN', age: 24 },
    driver2: { name: 'Isack Hadjar', shortName: 'HAD', nationality: 'FRA', age: 20 },
  },
  {
    id: 'wmc_9',
    legacyKeywords: ['valkyrie', 'haas'],
    name: 'MoneyGram Haas F1 Team',
    shortCode: 'HAA',
    primary: '#f4f4f5',
    secondary: '#18181b',
    accent: '#e6002b',
    pattern: LiveryPattern.STRIPES,
    driver1: { name: 'Esteban Ocon', shortName: 'OCO', nationality: 'FRA', age: 28 },
    driver2: { name: 'Oliver Bearman', shortName: 'BEA', nationality: 'GBR', age: 19 },
  },
  {
    id: 'wmc_10',
    legacyKeywords: ['rebellion', 'audi', 'sauber'],
    name: 'Audi F1 Team',
    shortCode: 'AUD',
    primary: '#52525b',
    secondary: '#18181b',
    accent: '#ef4444',
    pattern: LiveryPattern.CARBON_FADE,
    driver1: { name: 'Nico Hülkenberg', shortName: 'HUL', nationality: 'GER', age: 37 },
    driver2: { name: 'Gabriel Bortoleto', shortName: 'BOR', nationality: 'BRA', age: 20 },
  },
];

const TEAM_SEEDS: TeamSeed[] = [
  // TIER 1: WMC — REAL FORMULA 1 GRID (10 teams, range 600..850 pt)
  { id: 'wmc_1', name: 'Scuderia Ferrari', shortCode: 'FER', tier: SeriesTier.WMC, primary: '#dc0000', secondary: '#141418', accent: '#facc15', pattern: LiveryPattern.ARROW, budget: 8500000, baseRating: 80, targetPos: 1 },
  { id: 'wmc_2', name: 'Oracle Red Bull Racing', shortCode: 'RBR', tier: SeriesTier.WMC, primary: '#0f172a', secondary: '#dc2626', accent: '#facc15', pattern: LiveryPattern.DIAGONAL, budget: 8800000, baseRating: 81, targetPos: 1 },
  { id: 'wmc_3', name: 'Mercedes-AMG Petronas F1', shortCode: 'MER', tier: SeriesTier.WMC, primary: '#111827', secondary: '#d4d4d8', accent: '#00d2be', pattern: LiveryPattern.STRIPES, budget: 7800000, baseRating: 78, targetPos: 2 },
  { id: 'wmc_4', name: 'McLaren Formula 1 Team', shortCode: 'MCL', tier: SeriesTier.WMC, primary: '#ff8000', secondary: '#1c1917', accent: '#38bdf8', pattern: LiveryPattern.CARBON_FADE, budget: 8000000, baseRating: 82, targetPos: 1 },
  { id: 'wmc_5', name: 'Aston Martin Aramco F1', shortCode: 'AMR', tier: SeriesTier.WMC, primary: '#00594f', secondary: '#091c18', accent: '#84cc16', pattern: LiveryPattern.ARROW, budget: 6400000, baseRating: 74, targetPos: 4 },
  { id: 'wmc_6', name: 'BWT Alpine F1 Team', shortCode: 'ALP', tier: SeriesTier.WMC, primary: '#1d4ed8', secondary: '#111827', accent: '#ec4899', pattern: LiveryPattern.DIAGONAL, budget: 5400000, baseRating: 70, targetPos: 5 },
  { id: 'wmc_7', name: 'Atlassian Williams Racing', shortCode: 'WIL', tier: SeriesTier.WMC, primary: '#005aff', secondary: '#0f172a', accent: '#38bdf8', pattern: LiveryPattern.STRIPES, budget: 5000000, baseRating: 68, targetPos: 6 },
  { id: 'wmc_8', name: 'Visa Cash App Racing Bulls', shortCode: 'VCB', tier: SeriesTier.WMC, primary: '#f8fafc', secondary: '#1d4ed8', accent: '#ef4444', pattern: LiveryPattern.CHEVRON, budget: 4600000, baseRating: 65, targetPos: 7 },
  { id: 'wmc_9', name: 'MoneyGram Haas F1 Team', shortCode: 'HAA', tier: SeriesTier.WMC, primary: '#f4f4f5', secondary: '#18181b', accent: '#e6002b', pattern: LiveryPattern.STRIPES, budget: 4200000, baseRating: 62, targetPos: 8 },
  { id: 'wmc_10', name: 'Audi F1 Team', shortCode: 'AUD', tier: SeriesTier.WMC, primary: '#52525b', secondary: '#18181b', accent: '#ef4444', pattern: LiveryPattern.CARBON_FADE, budget: 5600000, baseRating: 60, targetPos: 8 },

  // TIER 2: APSC (10 teams, range 420..620 pt)
  { id: 'apsc_1', name: 'Eastwood Motorsport', shortCode: 'EWM', tier: SeriesTier.APSC, primary: '#15803d', secondary: '#f8fafc', accent: '#f59e0b', pattern: LiveryPattern.ARROW, budget: 4200000, baseRating: 58, targetPos: 1 },
  { id: 'apsc_2', name: 'Kowloon Speedsters', shortCode: 'KWL', tier: SeriesTier.APSC, primary: '#b91c1c', secondary: '#facc15', accent: '#18181b', pattern: LiveryPattern.DIAGONAL, budget: 3900000, baseRating: 56, targetPos: 2 },
  { id: 'apsc_3', name: 'Macau Dragon GP', shortCode: 'MCD', tier: SeriesTier.APSC, primary: '#0f766e', secondary: '#18181b', accent: '#fb923c', pattern: LiveryPattern.STRIPES, budget: 3600000, baseRating: 54, targetPos: 3 },
  { id: 'apsc_4', name: 'Southern Cross Racing', shortCode: 'SCR', tier: SeriesTier.APSC, primary: '#1e3a8a', secondary: '#facc15', accent: '#ffffff', pattern: LiveryPattern.CHEVRON, budget: 3400000, baseRating: 52, targetPos: 4 },
  { id: 'apsc_5', name: 'Seoul Dynamics', shortCode: 'SDL', tier: SeriesTier.APSC, primary: '#e2e8f0', secondary: '#2563eb', accent: '#ef4444', pattern: LiveryPattern.ARROW, budget: 3100000, baseRating: 50, targetPos: 5 },
  { id: 'apsc_6', name: 'Osaka Velocity', shortCode: 'OSV', tier: SeriesTier.APSC, primary: '#f43f5e', secondary: '#18181b', accent: '#f8fafc', pattern: LiveryPattern.CARBON_FADE, budget: 2900000, baseRating: 48, targetPos: 6 },
  { id: 'apsc_7', name: 'Bangkok Works', shortCode: 'BKW', tier: SeriesTier.APSC, primary: '#eab308', secondary: '#1e293b', accent: '#ef4444', pattern: LiveryPattern.DIAGONAL, budget: 2700000, baseRating: 46, targetPos: 7 },
  { id: 'apsc_8', name: 'Pacific Trident', shortCode: 'PTR', tier: SeriesTier.APSC, primary: '#0369a1', secondary: '#e2e8f0', accent: '#38bdf8', pattern: LiveryPattern.STRIPES, budget: 2500000, baseRating: 45, targetPos: 8 },
  { id: 'apsc_9', name: 'Manila Apex Team', shortCode: 'MAT', tier: SeriesTier.APSC, primary: '#be123c', secondary: '#1e1b4b', accent: '#facc15', pattern: LiveryPattern.CHEVRON, budget: 2300000, baseRating: 43, targetPos: 9 },
  { id: 'apsc_10', name: 'Tasman Corsa', shortCode: 'TSC', tier: SeriesTier.APSC, primary: '#334155', secondary: '#10b981', accent: '#f8fafc', pattern: LiveryPattern.CARBON_FADE, budget: 2100000, baseRating: 42, targetPos: 9 },

  // TIER 3: ERS (10 teams, range 260..440 pt)
  { id: 'ers_1', name: 'Predator Racing Group', shortCode: 'PRG', tier: SeriesTier.ERS, primary: '#fbbf24', secondary: '#18181b', accent: '#ffffff', pattern: LiveryPattern.ARROW, budget: 2200000, baseRating: 40, targetPos: 1 },
  { id: 'ers_2', name: 'Archer Motorsport', shortCode: 'ARC', tier: SeriesTier.ERS, primary: '#0284c7', secondary: '#0f172a', accent: '#f43f5e', pattern: LiveryPattern.DIAGONAL, budget: 2000000, baseRating: 38, targetPos: 2 },
  { id: 'ers_3', name: 'Vexala Racing', shortCode: 'VXL', tier: SeriesTier.ERS, primary: '#7c3aed', secondary: '#18181b', accent: '#22d3ee', pattern: LiveryPattern.STRIPES, budget: 1850000, baseRating: 37, targetPos: 3 },
  { id: 'ers_4', name: 'Zampelli Corse', shortCode: 'ZMP', tier: SeriesTier.ERS, primary: '#dc2626', secondary: '#f8fafc', accent: '#16a34a', pattern: LiveryPattern.CHEVRON, budget: 1700000, baseRating: 35, targetPos: 4 },
  { id: 'ers_5', name: 'Ocelot Motorsport', shortCode: 'OCL', tier: SeriesTier.ERS, primary: '#f97316', secondary: '#27272a', accent: '#fde047', pattern: LiveryPattern.CARBON_FADE, budget: 1550000, baseRating: 33, targetPos: 5 },
  { id: 'ers_6', name: 'Bavaria Speed', shortCode: 'BAV', tier: SeriesTier.ERS, primary: '#f8fafc', secondary: '#1d4ed8', accent: '#ef4444', pattern: LiveryPattern.STRIPES, budget: 1450000, baseRating: 32, targetPos: 6 },
  { id: 'ers_7', name: 'Lyon Grand Prix', shortCode: 'LGP', tier: SeriesTier.ERS, primary: '#1e40af', secondary: '#ef4444', accent: '#ffffff', pattern: LiveryPattern.ARROW, budget: 1350000, baseRating: 30, targetPos: 7 },
  { id: 'ers_8', name: 'Iberia Racing Club', shortCode: 'IRC', tier: SeriesTier.ERS, primary: '#991b1b', secondary: '#eab308', accent: '#18181b', pattern: LiveryPattern.DIAGONAL, budget: 1250000, baseRating: 29, targetPos: 8 },
  { id: 'ers_9', name: 'Alpine Velocity', shortCode: 'ALV', tier: SeriesTier.ERS, primary: '#0f766e', secondary: '#e4e4e7', accent: '#f97316', pattern: LiveryPattern.CHEVRON, budget: 1150000, baseRating: 27, targetPos: 9 },
  { id: 'ers_10', name: 'Lombardia Racing', shortCode: 'LMB', tier: SeriesTier.ERS, primary: '#2563eb', secondary: '#18181b', accent: '#22c55e', pattern: LiveryPattern.CARBON_FADE, budget: 1050000, baseRating: 26, targetPos: 9 },
];

const DRIVER_NAMES_POOL: Array<[string, string, number]> = [
  // TIER 1 WMC — REAL FORMULA 1 DRIVERS (20 starters)
  ['Charles Leclerc', 'MON', 27], ['Lewis Hamilton', 'GBR', 40],
  ['Max Verstappen', 'NED', 27], ['Liam Lawson', 'NZL', 23],
  ['George Russell', 'GBR', 27], ['Kimi Antonelli', 'ITA', 18],
  ['Lando Norris', 'GBR', 25], ['Oscar Piastri', 'AUS', 23],
  ['Fernando Alonso', 'ESP', 43], ['Lance Stroll', 'CAN', 26],
  ['Pierre Gasly', 'FRA', 29], ['Jack Doohan', 'AUS', 22],
  ['Carlos Sainz', 'ESP', 30], ['Alexander Albon', 'THA', 28],
  ['Yuki Tsunoda', 'JPN', 24], ['Isack Hadjar', 'FRA', 20],
  ['Esteban Ocon', 'FRA', 28], ['Oliver Bearman', 'GBR', 19],
  ['Nico Hülkenberg', 'GER', 37], ['Gabriel Bortoleto', 'BRA', 20],
  // TIER 2 APSC (20 starters)
  ['Ethan Gallagher', 'USA', 24], ['Aiden Brooks', 'CAN', 22],
  ['Hector Alvarez', 'MEX', 26], ['Min-Jun Park', 'KOR', 23],
  ['Wei-Chen Lin', 'TWN', 25], ['Ryuji Nakamura', 'JPN', 28],
  ['Liam O’Connor', 'IRL', 24], ['Jonas Bergstrom', 'NOR', 27],
  ['Viktor Petrov', 'EST', 25], ['Alexei Morozov', 'FIN', 29],
  ['Samuele Rinaldi', 'ITA', 20], ['Federico Moretti', 'ITA', 23],
  ['Gilles Marchand', 'FRA', 26], ['Bruno Teixeira', 'POR', 24],
  ['Fabian Gruber', 'AUT', 22], ['Noah Zimmerman', 'SUI', 25],
  ['Oscar Lindholm', 'DEN', 27], ['Tomasz Kowalski', 'POL', 26],
  ['Arjun Mehta', 'IND', 23], ['Zayn Al-Mansoor', 'UAE', 24],
  ['Caleb Foster', 'NZL', 25], ['Dylan Murphy', 'AUS', 21],
  ['Hugo Chevalier', 'FRA', 22], ['Emil Holm', 'FIN', 23],
  ['Giacomo Greco', 'ITA', 24], ['Enzo De Luca', 'ITA', 19],
  ['Adrian Flores', 'ESP', 23], ['Julian Weber', 'GER', 22],
  ['Kieran Hayes', 'GBR', 25], ['Nolan Scott', 'USA', 26],
  ['Darius Reed', 'GBR', 28], ['Sora Watanabe', 'JPN', 21],
  ['Haruto Suzuki', 'JPN', 24], ['Bastian Richter', 'GER', 27],
  ['Pierre Garnier', 'FRA', 25], ['Jan Van Dijk', 'NED', 22],
  ['Felipe Rocha', 'BRA', 23], ['Mateo Herrera', 'ARG', 24],
  ['Elias Vestergaard', 'DEN', 26], ['Lukas Lindner', 'AUT', 21],
  // Reserves & Free Agents (12 more -> 72 total drivers!)
  ['Chiara Fontana', 'ITA', 20], ['Elena Vasquez', 'ESP', 22],
  ['Yuki Tanaka', 'JPN', 19], ['Toby Mercer', 'GBR', 21],
  ['Romain Girard', 'FRA', 23], ['Kevin Haas', 'GER', 31],
  ['Andrea Russo', 'ITA', 28], ['Diego Santoro', 'ARG', 27],
  ['Mikael Virtanen', 'FIN', 30], ['Connor McAllister', 'GBR', 24],
  ['Jin-Woo Kang', 'KOR', 22], ['Leo Fernandez', 'ESP', 20],
];

const TRAITS_POOL = [
  'Mago della Pioggia',
  'Partenza Fulminea',
  'Gentile sulle Gomme',
  'Staccatore Estremo',
  'Qualificatore Nato',
  'Freddezza nei Duelli',
  'Feedback Chirurgico',
  'Gestione Carburante',
];

const STAFF_NAMES_POOL: Array<[string, string]> = [
  ['Aldo Bellati', 'ITA'], ['Hans Weber', 'GER'], ['Claire Bennett', 'GBR'],
  ['Kenji Mori', 'JPN'], ['Jean-Luc Girard', 'FRA'], ['Pedro Salgado', 'ESP'],
  ['Pietro Vitale', 'ITA'], ['Martin Hoffmann', 'AUT'], ['Rachel Foster', 'GBR'],
  ['Satoshi Ito', 'JPN'], ['Lars Lindgren', 'SWE'], ['Daniele Marchetti', 'ITA'],
  ['Tommaso Neri', 'ITA'], ['Erik Jansen', 'NED'], ['Sophie Moreau', 'FRA'],
  ['Gareth Evans', 'GBR'], ['Stefan Richter', 'GER'], ['Takashi Aoki', 'JPN'],
  ['Marco Lombardi', 'ITA'], ['David Palmer', 'AUS'], ['Olivier Blanc', 'FRA'],
  ['Paolo Basso', 'ITA'], ['Andreas Koch', 'SUI'], ['Simon Ward', 'GBR'],
  ['Hiroshi Sato', 'JPN'], ['Carlos Mendez', 'ESP'], ['Nicola Testa', 'ITA'],
  ['Chris Thornton', 'USA'], ['Benoit Mercier', 'BEL'], ['Fabio Sartori', 'ITA'],
  ['Helena Berg', 'SWE'], ['Matteo Serra', 'ITA'], ['Owen Hughes', 'GBR'],
  ['Yuji Kobayashi', 'JPN'], ['Lucas Mendes', 'BRA'], ['Ralf Braun', 'GER'],
];

const STAFF_TRAITS = [
  'Esperto Aerodinamica',
  'Specialista Pit-Stop',
  'Maestro Affidabilità',
  'Stratega Meteo Variabile',
  'Ottimizzazione Assetto Rapida',
  'Gestione Gomme Morbide',
];

const REAL_F1_RACE_NUMBERS: Record<string, number> = {
  'Charles Leclerc': 16,
  'Lewis Hamilton': 44,
  'Max Verstappen': 1,
  'Liam Lawson': 30,
  'George Russell': 63,
  'Kimi Antonelli': 12,
  'Lando Norris': 4,
  'Oscar Piastri': 81,
  'Fernando Alonso': 14,
  'Lance Stroll': 18,
  'Pierre Gasly': 10,
  'Jack Doohan': 7,
  'Carlos Sainz': 55,
  'Alexander Albon': 23,
  'Yuki Tsunoda': 22,
  'Isack Hadjar': 6,
  'Esteban Ocon': 31,
  'Oliver Bearman': 87,
  'Nico Hülkenberg': 27,
  'Gabriel Bortoleto': 5,
};

export function pickDriverRaceNumber(name: string, index: number): number {
  if (REAL_F1_RACE_NUMBERS[name] !== undefined) return REAL_F1_RACE_NUMBERS[name];
  const candidate = 2 + ((index * 13 + 7) % 97);
  return candidate === 1 ? 99 : candidate;
}

function clampAttr(v: number): number {
  return Math.max(1, Math.min(20, Math.round(v)));
}

function makeShortName(fullName: string): string {
  const parts = fullName.split(' ');
  const last = parts[parts.length - 1] || fullName;
  return last.replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase();
}

export function createInitialTeams(): Team[] {
  return TEAM_SEEDS.map((s) => ({
    id: s.id,
    name: s.name,
    shortCode: s.shortCode,
    tier: s.tier,
    livery: {
      pattern: s.pattern,
      primaryColor: s.primary,
      secondaryColor: s.secondary,
      accentColor: s.accent,
    },
    budget: s.budget,
    chairmanConfidence: 76,
    seasonTargetPos: s.targetPos,
    gmaVotePoints: 1,
    carBaseStats: {
      [PartType.MOTORE]: s.baseRating + 2,
      [PartType.CAMBIO]: s.baseRating,
      [PartType.FRENI]: s.baseRating - 1,
      [PartType.SOSPENSIONI]: s.baseRating + 1,
      [PartType.ALETTONE_ANT]: s.baseRating,
      [PartType.ALETTONE_POST]: s.baseRating - 2,
    },
    seasonPoints: 0,
    hqLevelAvg: s.tier === SeriesTier.WMC ? 3.4 : s.tier === SeriesTier.APSC ? 2.2 : 1.3,
  }));
}

export function createInitialDrivers(playerTeamId: string): Driver[] {
  const drivers: Driver[] = [];
  let idx = 0;

  const playerTeamSeed = TEAM_SEEDS.find((t) => t.id === playerTeamId) ?? TEAM_SEEDS[0];
  const playerTierEcon = getTierEconomyScale(playerTeamSeed.tier);

  TEAM_SEEDS.forEach((team, tIdx) => {
    const tierBase = team.tier === SeriesTier.WMC ? 15 : team.tier === SeriesTier.APSC ? 11 : 8;
    const teamOffset = Math.max(-2, Math.min(3, Math.round((5 - (tIdx % 10)) * 0.45)));
    const tierEcon = getTierEconomyScale(team.tier);

    for (let slot = 1; slot <= 2; slot++) {
      const [name, nat, age] = DRIVER_NAMES_POOL[idx];
      const slotMod = slot === 1 ? 1 : 0;
      const base = tierBase + teamOffset + slotMod;
      const isTopWmc = team.tier === SeriesTier.WMC && (tIdx < 4) && (slot === 1 || name === 'Lewis Hamilton' || name === 'Oscar Piastri');
      const finalBase = isTopWmc ? Math.max(base, 18) : base;
      const variance = (offset: number) => clampAttr(finalBase + ((idx * 7 + offset) % 5) - 2);
      const potVal = isTopWmc
        ? 19 + (idx % 2) // 19-20 -> 5.0★ potential for top WMC stars
        : clampAttr(finalBase + (age <= 21 ? 5 : age < 25 ? 4 : 1));

      drivers.push({
        id: `drv_${idx + 1}`,
        name,
        shortName: makeShortName(name),
        nationality: nat,
        age,
        teamId: team.id,
        role: slot === 1 ? 'STARTER_1' : 'STARTER_2',
        tierOrigin: team.tier,
        raceNumber: pickDriverRaceNumber(name, idx),
        attributes: {
          frenata: variance(1),
          curva: variance(2),
          rettilineo: variance(3),
          sorpasso: variance(4),
          difesa: variance(5),
          costanza: variance(6),
          adattabilita: variance(7),
          formaFisica: variance(8),
          feedback: variance(9),
        },
        potential: potVal,
        morale: 75 + ((idx * 3) % 18),
        marketability: Math.min(98, Math.max(25, finalBase * 4 + (idx % 12))),
        salaryPerRace: Math.round((tierEcon.driverSalaryBase + finalBase * tierEcon.driverSalaryStep) / 1000) * 1000,
        contractRacesLeft: 8 + (idx % 12),
        traits: [TRAITS_POOL[idx % TRAITS_POOL.length]],
        seasonPoints: 0,
        careerWins: team.tier === SeriesTier.WMC ? (idx % 8) : (idx % 3),
        careerPodiums: team.tier === SeriesTier.WMC ? (idx % 16) + 2 : (idx % 6),
        scouted: team.id === playerTeamId || idx % 3 === 0,
      });
      idx++;
    }
  });

  // Add 12 Reserve / Free Agent drivers (first one assigned as Player Reserve!)
  for (let i = 0; i < 12; i++) {
    const [name, nat, age] = DRIVER_NAMES_POOL[idx];
    const isPlayerReserve = i === 0;
    const tierOrigin = i < 4 ? SeriesTier.WMC : i < 8 ? SeriesTier.APSC : SeriesTier.ERS;
    const tierEcon = getTierEconomyScale(tierOrigin);
    const base = tierOrigin === SeriesTier.WMC ? 13 : tierOrigin === SeriesTier.APSC ? 10 : 8;
    const variance = (offset: number) => clampAttr(base + ((idx * 5 + offset) % 5) - 2);

    drivers.push({
      id: `drv_${idx + 1}`,
      name,
      shortName: makeShortName(name),
      nationality: nat,
      age,
      teamId: isPlayerReserve ? playerTeamId : null,
      role: isPlayerReserve ? 'RESERVE' : 'FREE_AGENT',
      tierOrigin,
      raceNumber: pickDriverRaceNumber(name, idx),
      attributes: {
        frenata: variance(1),
        curva: variance(2),
        rettilineo: variance(3),
        sorpasso: variance(4),
        difesa: variance(5),
        costanza: variance(6),
        adattabilita: variance(7),
        formaFisica: variance(8),
        feedback: variance(9),
      },
      potential: clampAttr(base + (age <= 21 ? 7 : 5)),
      morale: 80,
      marketability: 58 + (i % 25),
      salaryPerRace: isPlayerReserve
        ? playerTierEcon.reserveSalary
        : Math.round((tierEcon.driverSalaryBase + base * tierEcon.driverSalaryStep * 0.85) / 1000) * 1000,
      contractRacesLeft: isPlayerReserve ? 10 : 0,
      traits: [TRAITS_POOL[(idx + 2) % TRAITS_POOL.length]],
      seasonPoints: 0,
      careerWins: 0,
      careerPodiums: i % 3,
      scouted: isPlayerReserve || i % 2 === 0,
    });
    idx++;
  }

  // Append 96 extra scoutable international talents, free agents & generational prodigies (total 168 drivers!)
  const extraDrivers = createExtraScoutDrivers();
  drivers.push(...extraDrivers);

  return drivers;
}

const EXTRA_SCOUT_DRIVER_SEEDS: Array<[string, string, number, SeriesTier, number, number]> = [
  // [Name, Nationality, Age, TierOrigin, BaseAttr (1-20), Potential (1-20)]
  // Original 28 prospects & free agents
  ['Andrea Kimi Valenti', 'ITA', 18, SeriesTier.APSC, 11, 20],
  ['Oliver Bearman-Kerr', 'GBR', 19, SeriesTier.WMC, 14, 19],
  ['Gabriele Minì-Costa', 'ITA', 19, SeriesTier.APSC, 12, 19],
  ['Zane Maloney-Reid', 'BRB', 21, SeriesTier.APSC, 12, 16],
  ['Kush Maini-Patel', 'IND', 23, SeriesTier.APSC, 13, 16],
  ['Victor Martins-Loir', 'FRA', 22, SeriesTier.WMC, 14, 17],
  ['Isack Hadjar-Nour', 'FRA', 19, SeriesTier.APSC, 12, 19],
  ['Paul Aron-Tamm', 'EST', 20, SeriesTier.APSC, 12, 18],
  ['Dennis Hauger-Sol', 'NOR', 21, SeriesTier.APSC, 12, 16],
  ['Jak Crawford-Lane', 'USA', 19, SeriesTier.APSC, 11, 17],
  ['Enzo Fittipaldi-Rios', 'BRA', 22, SeriesTier.APSC, 12, 15],
  ['Jehan Daruvala-Shah', 'IND', 25, SeriesTier.WMC, 14, 15],
  ['Théo Pourchaire-Malo', 'FRA', 20, SeriesTier.WMC, 15, 19],
  ['Felipe Drugovich-Neri', 'BRA', 23, SeriesTier.WMC, 15, 17],
  ['Liam Lawson-Blake', 'NZL', 22, SeriesTier.WMC, 15, 18],
  ['Ayumu Iwasa-Kato', 'JPN', 22, SeriesTier.APSC, 13, 17],
  ['Frederik Vesti-Holm', 'DEN', 22, SeriesTier.APSC, 13, 16],
  ['Jack Doohan-Grant', 'AUS', 21, SeriesTier.WMC, 14, 17],
  ['Leonardo Fornaroli', 'ITA', 19, SeriesTier.ERS, 10, 19],
  ['Luke Browning-Hart', 'GBR', 21, SeriesTier.ERS, 10, 16],
  ['Dino Beganovic-Lind', 'SWE', 20, SeriesTier.ERS, 10, 18],
  ['Sami Meguetounif', 'FRA', 19, SeriesTier.ERS, 9, 16],
  ['Arvid Lindblad-Ford', 'GBR', 17, SeriesTier.ERS, 10, 20],
  ['Rafael Câmara-Mota', 'BRA', 19, SeriesTier.ERS, 10, 19],
  ['Tuukka Taponen-Mäki', 'FIN', 18, SeriesTier.ERS, 9, 19],
  ['Sebastian Montoya-Vega', 'COL', 19, SeriesTier.ERS, 10, 16],
  ['Ugo Ugochukwu-Ndi', 'USA', 17, SeriesTier.ERS, 9, 19],
  ['Martinius Stenshorne', 'NOR', 18, SeriesTier.ERS, 9, 17],
  // 68 Additional International Free Agents & Generational Prodigies (16..34 yo)
  ['Matteo De Angelis', 'ITA', 17, SeriesTier.ERS, 9, 20],
  ['Freddie Slater-Cole', 'GBR', 16, SeriesTier.ERS, 8, 20],
  ['Kean Nakamura-Berta', 'JPN', 17, SeriesTier.ERS, 9, 19],
  ['Alex Dunne-Byrne', 'IRL', 18, SeriesTier.APSC, 11, 19],
  ['Nikola Tsolov-Vanev', 'BUL', 18, SeriesTier.ERS, 10, 18],
  ['Noah Strømsted', 'DEN', 17, SeriesTier.ERS, 9, 18],
  ['Brando Badoer-Sartori', 'ITA', 18, SeriesTier.ERS, 10, 17],
  ['Rashid Al Dhaheri', 'UAE', 16, SeriesTier.ERS, 8, 19],
  ['Enzo Deligny-Morel', 'FRA', 17, SeriesTier.ERS, 9, 18],
  ['Akshay Bohra-Rao', 'IND', 17, SeriesTier.ERS, 8, 17],
  ['Maciej Gładysz', 'POL', 16, SeriesTier.ERS, 8, 18],
  ['Mattia Colnaghi', 'ITA', 17, SeriesTier.ERS, 9, 19],
  ['Théophile Naël-Perrin', 'FRA', 17, SeriesTier.ERS, 9, 17],
  ['James Wharton-Bell', 'AUS', 18, SeriesTier.ERS, 10, 17],
  ['Tymek Kucharczyk', 'POL', 18, SeriesTier.APSC, 11, 17],
  ['Christian Ho-Tan', 'SGP', 18, SeriesTier.ERS, 10, 18],
  ['Mari Boya-Navarro', 'ESP', 20, SeriesTier.APSC, 12, 16],
  ['Noel León-Salazar', 'MEX', 20, SeriesTier.APSC, 12, 17],
  ['Laurens Van Hoepen', 'NED', 19, SeriesTier.ERS, 10, 17],
  ['Callum Voisin-Clarke', 'GBR', 18, SeriesTier.ERS, 10, 16],
  ['Pepe Martí-Soler', 'ESP', 19, SeriesTier.APSC, 12, 18],
  ['Taylor Barnard-Kent', 'GBR', 20, SeriesTier.APSC, 13, 18],
  ['Franco Colapinto-Paz', 'ARG', 21, SeriesTier.WMC, 15, 19],
  ['Richard Verschoor-Bos', 'NED', 24, SeriesTier.APSC, 13, 15],
  ['Ritomo Miyata-Arai', 'JPN', 25, SeriesTier.APSC, 14, 16],
  ['Valtteri Mäkelä-Virt', 'FIN', 33, SeriesTier.WMC, 16, 16],
  ['Kevin Magnussen-Dahl', 'DEN', 32, SeriesTier.WMC, 15, 16],
  ['Daniel Ricciardo-Bell', 'AUS', 34, SeriesTier.WMC, 15, 16],
  ['Sergio Pérez-Ibarra', 'MEX', 34, SeriesTier.WMC, 16, 16],
  ['Mick Schumacher-Kern', 'GER', 25, SeriesTier.WMC, 14, 16],
  ['Guanyu Zhou-Cheng', 'CHN', 25, SeriesTier.WMC, 14, 15],
  ['Logan Sargeant-Price', 'USA', 24, SeriesTier.APSC, 13, 15],
  ['Nyck De Vries-Kroon', 'NED', 29, SeriesTier.WMC, 14, 15],
  ['Stoffel Vandoorne-Vos', 'BEL', 32, SeriesTier.WMC, 15, 16],
  ['Antonio Giovinazzi-Re', 'ITA', 30, SeriesTier.WMC, 15, 16],
  ['Pato O’Ward-Cruz', 'MEX', 25, SeriesTier.WMC, 16, 18],
  ['Alex Palou-Vidal', 'ESP', 27, SeriesTier.WMC, 17, 19],
  ['Colton Herta-Brooks', 'USA', 24, SeriesTier.WMC, 15, 18],
  ['Scott McLaughlin-Rae', 'NZL', 31, SeriesTier.WMC, 15, 16],
  ['Kyle Kirkwood-Vance', 'USA', 26, SeriesTier.APSC, 14, 16],
  ['Christian Lundgaard', 'DEN', 23, SeriesTier.WMC, 14, 17],
  ['Marcus Armstrong-Lee', 'NZL', 24, SeriesTier.APSC, 13, 16],
  ['Callum Ilott-Marsh', 'GBR', 26, SeriesTier.APSC, 14, 16],
  ['Robert Shwartzman-Levy', 'ISR', 25, SeriesTier.WMC, 15, 17],
  ['Sho Tsuboi-Tanaka', 'JPN', 29, SeriesTier.APSC, 14, 15],
  ['Tadasuke Makino-Ota', 'JPN', 27, SeriesTier.APSC, 13, 15],
  ['Tomoki Nojiri-Sato', 'JPN', 34, SeriesTier.APSC, 15, 15],
  ['Sacha Fenestraz-Luc', 'FRA', 25, SeriesTier.APSC, 13, 16],
  ['Jake Dennis-Ward', 'GBR', 29, SeriesTier.WMC, 15, 16],
  ['Nick Cassidy-Shaw', 'NZL', 30, SeriesTier.WMC, 16, 17],
  ['Mitch Evans-Turner', 'NZL', 30, SeriesTier.WMC, 16, 17],
  ['Pascal Wehrlein-Beck', 'GER', 30, SeriesTier.WMC, 15, 16],
  ['António Félix Da Costa', 'POR', 33, SeriesTier.WMC, 15, 15],
  ['Sébastien Buemi-Roch', 'SUI', 34, SeriesTier.WMC, 15, 15],
  ['Robin Frijns-Bakker', 'NED', 33, SeriesTier.APSC, 14, 15],
  ['Maximilian Günther', 'GER', 27, SeriesTier.APSC, 14, 16],
  ['Dan Ticktum-Hayes', 'GBR', 25, SeriesTier.APSC, 13, 15],
  ['Norman Nato-Dupont', 'FRA', 32, SeriesTier.APSC, 13, 14],
  ['Lorenzo Colombo-Galli', 'ITA', 24, SeriesTier.APSC, 12, 15],
  ['Alessio Rovera-Nardi', 'ITA', 29, SeriesTier.APSC, 14, 15],
  ['Nico Müller-Keller', 'SUI', 32, SeriesTier.WMC, 14, 15],
  ['Roman Staněk-Novák', 'CZE', 20, SeriesTier.APSC, 11, 16],
  ['Amaury Cordeel-De Smet', 'BEL', 22, SeriesTier.ERS, 10, 14],
  ['Rafael Villagómez', 'MEX', 23, SeriesTier.ERS, 10, 14],
  ['Jüri Vips-Kask', 'EST', 24, SeriesTier.APSC, 14, 16],
  ['David Beckmann-Krug', 'GER', 24, SeriesTier.ERS, 11, 14],
  ['Niko Kari-Laine', 'FIN', 25, SeriesTier.ERS, 11, 14],
  ['Sheldon Van Der Linde', 'RSA', 25, SeriesTier.APSC, 14, 16],
];

export function createExtraScoutDrivers(): Driver[] {
  return EXTRA_SCOUT_DRIVER_SEEDS.map(([name, nat, age, tierOrigin, base, pot], i) => {
    const tierEcon = getTierEconomyScale(tierOrigin);
    // Keep all 9 attributes coherent with target base/star rating (e.g. 2.0★..4.5★)
    const spread = (offset: number) =>
      clampAttr(base + (((i * 7 + offset * 3) % 4) - 1));
    const secondaryTrait = i % 3 === 0 ? TRAITS_POOL[(i * 5 + 3) % TRAITS_POOL.length] : null;
    const primaryTrait = TRAITS_POOL[(i * 3 + 1) % TRAITS_POOL.length];
    const traits =
      secondaryTrait && secondaryTrait !== primaryTrait
        ? [primaryTrait, secondaryTrait]
        : [primaryTrait];

    return {
      id: `drv_scout_${i + 1}`,
      name,
      shortName: makeShortName(name),
      nationality: nat,
      age,
      teamId: null,
      role: 'FREE_AGENT',
      tierOrigin,
      raceNumber: pickDriverRaceNumber(name, 80 + i),
      attributes: {
        frenata: spread(1),
        curva: spread(2),
        rettilineo: spread(3),
        sorpasso: spread(4),
        difesa: spread(5),
        costanza: spread(6),
        adattabilita: spread(7),
        formaFisica: clampAttr(Math.max(spread(8), age <= 21 ? base + 1 : base)),
        feedback: spread(9),
      },
      potential: clampAttr(pot),
      morale: 80 + (i % 15),
      marketability: 42 + (i % 45),
      salaryPerRace:
        Math.round((tierEcon.driverSalaryBase + base * tierEcon.driverSalaryStep * 0.72) / 1000) *
        1000,
      contractRacesLeft: 0,
      traits,
      seasonPoints: 0,
      careerWins: base >= 15 ? 1 + (i % 4) : i < 6 ? 1 : 0,
      careerPodiums: base >= 15 ? 3 + (i % 7) : i % 4,
      scouted: i % 8 === 0, // Most start unscouted so player actively uses Scouting
    };
  });
}

const ROOKIE_FIRST_NAMES: Record<string, string[]> = {
  ITA: ['Lorenzo', 'Filippo', 'Edoardo', 'Niccolò', 'Tommaso', 'Alessandro', 'Federico', 'Matteo'],
  GBR: ['Callum', 'archie', 'Theo', 'Seb', 'Harvey', 'Alfie', 'Jenson', 'Maximus'],
  FRA: ['Léo', 'Arthur', 'Clément', 'Théo', 'Raphaël', 'Bastien', 'Enzo', 'Gabriel'],
  ESP: ['Adrián', 'Hugo', 'Álex', 'Marcos', 'Pablo', 'Iván', 'Bruno', 'Óscar'],
  GER: ['Jonas', 'Lukas', 'Niklas', 'Moritz', 'Tim', 'Tobias', 'Felix', 'Leon'],
  NED: ['Tijmen', 'Sven', 'Bram', 'Koen', 'Daan', 'Stijn', 'Jesse', 'Thijs'],
  BRA: ['Lucas', 'Pedro', 'Matheus', 'Gabriel', 'Caio', 'João', 'Vinícius', 'Henrique'],
  JPN: ['Ren', 'Haruto', 'Sora', 'Kaito', 'Yuto', 'Riku', 'Hayato', 'Shun'],
  FIN: ['Kalle', 'Onni', 'Eemil', 'Aaro', 'Mikko', 'Juho', 'Lenni', 'Aleksi'],
  USA: ['Carter', 'Mason', 'Logan', 'Hunter', 'Blake', 'Wyatt', 'Dylan', 'Owen'],
  AUS: ['Lachlan', 'Cooper', 'Flynn', 'Brodie', 'Liam', 'Jett', 'Xavier', 'Noah'],
  SWE: ['Oskar', 'Albin', 'Viktor', 'Elias', 'Hugo', 'Emil', 'Filip', 'Isak'],
};

const ROOKIE_LAST_NAMES: Record<string, string[]> = {
  ITA: ['Ferraro', 'Lombardo', 'Conti', 'Barone', 'Pellegrini', 'Ruggiero', 'Catania', 'Marino'],
  GBR: ['Fletcher', 'Dawson', 'harper', 'Thornton', 'Barker', 'Bennett', 'Hughes', 'Sterling'],
  FRA: ['Lacroix', 'Chevalier', 'Mercier', 'Fontaine', 'Rousseau', 'Gauthier', 'Fournier', 'Masson'],
  ESP: ['Serrano', 'Molina', 'Delgado', 'Herrera', 'Domínguez', 'Cano', 'Blanco', 'Vega'],
  GER: ['Hartmann', 'Bauer', 'Krämer', 'Vogt', 'Schäfer', 'Werner', 'Zimmer', 'Albrecht'],
  NED: ['De Groot', 'Van Dam', 'Koster', 'Vermeer', 'Meijer', 'Hendriks', 'Smit', 'Visser'],
  BRA: ['Oliveira', 'Cardoso', 'Pereira', 'Carvalho', 'Barbosa', 'Nascimento', 'Costa', 'Teixeira'],
  JPN: ['Takahashi', 'Watanabe', 'Yamamoto', 'Kobayashi', 'Saito', 'Matsumoto', 'Inoue', 'Shimizu'],
  FIN: ['Korhonen', 'Nieminen', 'Heikkinen', 'Koskinen', 'Järvinen', 'Hämäläinen', 'Rantanen', 'Toivonen'],
  USA: ['Mercer', 'Walker', 'Callahan', 'Parker', 'griffin', 'Prescott', 'Bennett', 'Monroe'],
  AUS: ['Mitchell', 'thompson', 'Campbell', 'murray', 'Kelly', 'Henderson', 'Patterson', 'Reid'],
  SWE: ['Lindqvist', 'Söderberg', 'Ekström', 'Nyström', 'Engström', 'Holmgren', 'Lundqvist', 'Forsberg'],
};

export function generateSeasonalRookieDrivers(
  season: number,
  existingDrivers: Driver[],
  count: number
): Driver[] {
  const existingNames = new Set(existingDrivers.map((d) => d.name.toLowerCase()));
  const usedNums = new Set(existingDrivers.map((d) => d.raceNumber).filter((n): n is number => typeof n === 'number'));
  const nats = Object.keys(ROOKIE_FIRST_NAMES);
  const rookies: Driver[] = [];

  for (let i = 0; i < count; i++) {
    const nat = nats[(season * 5 + i * 3) % nats.length];
    const fPool = ROOKIE_FIRST_NAMES[nat];
    const lPool = ROOKIE_LAST_NAMES[nat];

    let fullName = '';
    for (let attempt = 0; attempt < 24; attempt++) {
      const f = fPool[(i + attempt + season * 2) % fPool.length];
      const l = lPool[(i * 3 + attempt + season) % lPool.length];
      const cleanF = f.charAt(0).toUpperCase() + f.slice(1);
      const cleanL = l.charAt(0).toUpperCase() + l.slice(1);
      const candidate = `${cleanF} ${cleanL}`;
      if (!existingNames.has(candidate.toLowerCase())) {
        fullName = candidate;
        existingNames.add(candidate.toLowerCase());
        break;
      }
    }
    if (!fullName) {
      fullName = `Marco Rossi-${season}${i}`;
    }

    const age = 16 + ((i * 2 + season) % 5); // 16..20 years old
    const tierOrigin = i % 3 === 0 ? SeriesTier.APSC : SeriesTier.ERS;
    const tierEcon = getTierEconomyScale(tierOrigin);
    // Guarantee 2–3 generational 4.5★–5.0★ potential prodigies per annual rookie class
    const isProdigy = i < 3;
    const base = isProdigy ? 9 + (i % 3) : 7 + (i % 4); // 2.0★..3.0★ current
    const pot = isProdigy ? 19 + (i % 2) : clampAttr(base + 5 + (i % 4));

    let raceNumber = 2 + ((season * 17 + i * 11) % 97);
    for (let k = 0; k < 98; k++) {
      const probe = 2 + ((raceNumber + k) % 98);
      if (!usedNums.has(probe)) {
        raceNumber = probe;
        usedNums.add(probe);
        break;
      }
    }

    const spread = (offset: number) =>
      clampAttr(base + (((i * 5 + offset * 3 + season) % 4) - 1));

    const traitA = TRAITS_POOL[(i * 2 + season) % TRAITS_POOL.length];
    const traitB = isProdigy ? TRAITS_POOL[(i * 3 + season + 2) % TRAITS_POOL.length] : null;
    const traits = traitB && traitB !== traitA ? [traitA, traitB] : [traitA];

    rookies.push({
      id: `drv_rookie_s${season}_${i + 1}_${Date.now().toString().slice(-4)}`,
      name: fullName,
      shortName: makeShortName(fullName),
      nationality: nat,
      age,
      teamId: null,
      role: 'FREE_AGENT',
      tierOrigin,
      raceNumber,
      attributes: {
        frenata: spread(1),
        curva: spread(2),
        rettilineo: spread(3),
        sorpasso: spread(4),
        difesa: spread(5),
        costanza: spread(6),
        adattabilita: spread(7),
        formaFisica: clampAttr(base + 2),
        feedback: spread(9),
      },
      potential: pot,
      morale: 85,
      marketability: isProdigy ? 56 + (i * 5) : 34 + (i % 28),
      salaryPerRace:
        Math.round((tierEcon.driverSalaryBase + base * tierEcon.driverSalaryStep * 0.65) / 1000) * 1000,
      contractRacesLeft: 0,
      traits,
      seasonPoints: 0,
      careerWins: 0,
      careerPodiums: 0,
      scouted: false,
    });
  }

  return rookies;
}

export function createInitialStaff(playerTeamId: string): StaffMember[] {
  const list: StaffMember[] = [];
  const playerTeam = TEAM_SEEDS.find((t) => t.id === playerTeamId) ?? TEAM_SEEDS[0];
  const pBase = playerTeam.tier === SeriesTier.WMC ? 14 : playerTeam.tier === SeriesTier.APSC ? 11 : 8;
  const pEcon = getTierEconomyScale(playerTeam.tier);

  // Player's 3 staff (1 Chief Engineer + 2 Race Engineers)
  list.push({
    id: 'stf_player_chief',
    name: STAFF_NAMES_POOL[0][0],
    nationality: STAFF_NAMES_POOL[0][1],
    age: 44,
    role: 'CHIEF_ENGINEER',
    teamId: playerTeamId,
    assignedDriverSlot: null,
    tierOrigin: playerTeam.tier,
    skillDesign: clampAttr(pBase + 1),
    skillReliability: clampAttr(pBase),
    skillStrategy: clampAttr(pBase),
    skillSetup: clampAttr(pBase + 1),
    salaryPerRace: Math.round((pBase * pEcon.staffSalaryChiefMult) / 1000) * 1000,
    contractRacesLeft: 12,
    trait: 'Esperto Aerodinamica',
    scouted: true,
  });

  list.push({
    id: 'stf_player_re1',
    name: STAFF_NAMES_POOL[1][0],
    nationality: STAFF_NAMES_POOL[1][1],
    age: 36,
    role: 'RACE_ENGINEER',
    teamId: playerTeamId,
    assignedDriverSlot: 1,
    tierOrigin: playerTeam.tier,
    skillDesign: clampAttr(pBase - 1),
    skillReliability: clampAttr(pBase),
    skillStrategy: clampAttr(pBase + 2),
    skillSetup: clampAttr(pBase + 1),
    salaryPerRace: Math.round((pBase * pEcon.staffSalaryRaceMult) / 1000) * 1000,
    contractRacesLeft: 10,
    trait: 'Ottimizzazione Assetto Rapida',
    scouted: true,
  });

  list.push({
    id: 'stf_player_re2',
    name: STAFF_NAMES_POOL[2][0],
    nationality: STAFF_NAMES_POOL[2][1],
    age: 34,
    role: 'RACE_ENGINEER',
    teamId: playerTeamId,
    assignedDriverSlot: 2,
    tierOrigin: playerTeam.tier,
    skillDesign: clampAttr(pBase - 1),
    skillReliability: clampAttr(pBase + 1),
    skillStrategy: clampAttr(pBase + 1),
    skillSetup: clampAttr(pBase),
    salaryPerRace: Math.round((pBase * pEcon.staffSalaryRaceMult) / 1000) * 1000,
    contractRacesLeft: 10,
    trait: 'Gestione Gomme Morbide',
    scouted: true,
  });

  // 33 Additional Scoutable Staff across all 3 tiers
  for (let i = 3; i < STAFF_NAMES_POOL.length; i++) {
    const [name, nat] = STAFF_NAMES_POOL[i];
    const tierOrigin = i < 14 ? SeriesTier.WMC : i < 25 ? SeriesTier.APSC : SeriesTier.ERS;
    const tEcon = getTierEconomyScale(tierOrigin);
    const base = tierOrigin === SeriesTier.WMC ? 15 : tierOrigin === SeriesTier.APSC ? 11 : 8;
    const role = i % 3 === 0 ? 'CHIEF_ENGINEER' : 'RACE_ENGINEER';
    const otherTeam = TEAM_SEEDS.filter((t) => t.tier === tierOrigin && t.id !== playerTeamId)[i % 8];

    list.push({
      id: `stf_${i + 1}`,
      name,
      nationality: nat,
      age: 31 + ((i * 3) % 22),
      role,
      teamId: i % 4 === 0 ? null : otherTeam?.id ?? null,
      assignedDriverSlot: null,
      tierOrigin,
      skillDesign: clampAttr(base + ((i * 2) % 5) - 2),
      skillReliability: clampAttr(base + ((i * 3) % 5) - 2),
      skillStrategy: clampAttr(base + ((i * 4) % 5) - 2),
      skillSetup: clampAttr(base + ((i * 5) % 5) - 2),
      salaryPerRace:
        Math.round(
          (base * (role === 'CHIEF_ENGINEER' ? tEcon.staffSalaryChiefMult : tEcon.staffSalaryRaceMult)) / 1000
        ) * 1000,
      contractRacesLeft: i % 4 === 0 ? 0 : 6 + (i % 8),
      trait: STAFF_TRAITS[i % STAFF_TRAITS.length],
      scouted: i % 2 === 0,
    });
  }

  return list;
}

export function createInitialParts(baseRating: number): CarPart[] {
  const partMeta: Array<{ type: PartType; label: string; offset: number; rel: number }> = [
    { type: PartType.MOTORE, label: 'Motore', offset: 2, rel: 44 },
    { type: PartType.CAMBIO, label: 'Cambio', offset: 0, rel: 46 },
    { type: PartType.FRENI, label: 'Freni', offset: -1, rel: 42 },
    { type: PartType.SOSPENSIONI, label: 'Sospensioni', offset: 1, rel: 48 },
    { type: PartType.ALETTONE_ANT, label: 'Alettone Ant.', offset: 0, rel: 50 },
    { type: PartType.ALETTONE_POST, label: 'Alettone Post.', offset: -1, rel: 47 },
  ];

  const parts: CarPart[] = [];
  partMeta.forEach((m) => {
    const perf1 = Math.max(25, baseRating * 10 + m.offset * 12);
    const perf2 = Math.max(20, perf1 - 15);
    parts.push({
      id: `part_${m.type}_1`,
      type: m.type,
      name: `${m.label} Spec-A`,
      specLevel: 1,
      performance: perf1,
      maxPerformance: perf1 + 45,
      reliability: m.rel,
      isIllegal: false,
      illegalRisk: 0,
      equippedOn: 1,
      upgradeTarget: null,
      assignedMechanics: 0,
    });
    parts.push({
      id: `part_${m.type}_2`,
      type: m.type,
      name: `${m.label} Base-B`,
      specLevel: 1,
      performance: perf2,
      maxPerformance: perf2 + 40,
      reliability: Math.min(55, m.rel + 4),
      isIllegal: false,
      illegalRisk: 0,
      equippedOn: 2,
      upgradeTarget: null,
      assignedMechanics: 0,
    });
  });

  return parts;
}

export function createInitialBuildings(tier: SeriesTier): HQBuilding[] {
  const startLv = tier === SeriesTier.WMC ? 2 : 1;
  const lv2Extra = startLv >= 2 ? HQ_UPKEEP_STEP_ADD[0] : 0;
  const stdCosts = (): [number, number, number, number] => [...HQ_UPGRADE_COSTS] as [
    number,
    number,
    number,
    number,
  ];

  // Sum Lv.1 upkeep across all 9 buildings = €210k/GP (+€15k/GP per Lv.2 building)
  return [
    {
      id: 'fabbrica',
      name: 'Fabbrica',
      level: startLv,
      maxLevel: 5,
      upgradingDaysLeft: 0,
      upkeepPerRace: 28_000 + lv2Extra,
      upgradeCosts: stdCosts(),
      bonusSummary: '+2 slot meccanici e +15% velocità miglioramento pezzi per livello',
      mapCoords: { x: 67, y: 37 },
    },
    {
      id: 'centroDesign',
      name: 'Centro Design',
      level: startLv,
      maxLevel: 5,
      upgradingDaysLeft: 0,
      upkeepPerRace: 27_000 + lv2Extra,
      upgradeCosts: stdCosts(),
      bonusSummary: 'Sblocca progetti Ottimo/Epico/Leggendario e riduce i giorni di sviluppo',
      mapCoords: { x: 34, y: 63 },
    },
    {
      id: 'galleriaVento',
      name: 'Galleria del Vento',
      level: 1,
      maxLevel: 5,
      upgradingDaysLeft: 0,
      upkeepPerRace: 32_000,
      upgradeCosts: stdCosts(),
      bonusSummary: '+4 prestazioni base su Alettone Ant. e Post. per livello',
      mapCoords: { x: 61, y: 53 },
    },
    {
      id: 'pistaTest',
      name: 'Pista Test',
      level: 1,
      maxLevel: 5,
      upgradingDaysLeft: 0,
      upkeepPerRace: 24_000,
      upgradeCosts: stdCosts(),
      bonusSummary: '+4 prestazioni su Freni e Sospensioni; cresce Forma Piloti',
      mapCoords: { x: 82, y: 69 },
    },
    {
      id: 'simulatore',
      name: 'Simulatore',
      level: 1,
      maxLevel: 5,
      upgradingDaysLeft: 0,
      upkeepPerRace: 22_000,
      upgradeCosts: stdCosts(),
      bonusSummary: '+6% Feeling iniziale assetto in Prove Libere e +1 Feedback',
      mapCoords: { x: 40, y: 31 },
    },
    {
      id: 'centroTelemetria',
      name: 'Centro Telemetria',
      level: 1,
      maxLevel: 5,
      upgradingDaysLeft: 0,
      upkeepPerRace: 23_000,
      upgradeCosts: stdCosts(),
      bonusSummary: '+4 prestazioni su Motore e Cambio e analisi usura gomme',
      mapCoords: { x: 28, y: 42 },
    },
    {
      id: 'centroMedico',
      name: 'Centro Medico',
      level: 1,
      maxLevel: 5,
      upgradingDaysLeft: 0,
      upkeepPerRace: 18_000,
      upgradeCosts: stdCosts(),
      bonusSummary: 'Recupero fisico rapido tra i GP e +2 Forma Fisica piloti',
      mapCoords: { x: 50, y: 26 },
    },
    {
      id: 'ospitalita',
      name: 'Ospitalità',
      level: 1,
      maxLevel: 5,
      upgradingDaysLeft: 0,
      upkeepPerRace: 21_000,
      upgradeCosts: stdCosts(),
      bonusSummary: 'Sblocca offerte Sponsor a 3, 4 e 5 stelle ad alto rendimento',
      mapCoords: { x: 23, y: 56 },
    },
    {
      id: 'tourBox',
      name: 'Tour dei Box',
      level: 1,
      maxLevel: 5,
      upgradingDaysLeft: 0,
      upkeepPerRace: 15_000,
      upgradeCosts: stdCosts(),
      bonusSummary: `Genera ricavi extra garantiti ad ogni GP (scala per categoria)`,
      mapCoords: { x: 76, y: 43 },
    },
    createCentroScoutingBuilding(),
  ];
}

export function createCentroScoutingBuilding(): HQBuilding {
  return {
    id: 'centroScouting',
    name: 'Centro Scouting',
    level: 1,
    maxLevel: 5,
    upgradingDaysLeft: 0,
    upkeepPerRace: 0,
    upgradeCosts: [...HQ_UPGRADE_COSTS] as [number, number, number, number],
    bonusSummary: 'Riduce durata osservazione piloti (8g → 4g) e aumenta slot attivi simultanei',
    mapCoords: { x: 52, y: 76 },
  };
}

export const SPONSOR_POOL: SponsorOffer[] = createSponsorPoolForTier(SeriesTier.ERS);

export function createDefaultTierRegulations(): TierRegulations {
  return {
    fuelRule: 'BANNED',
    pointsSystem: 'TOP10_STD',
    doublePointsFinale: false,
    polePositionBonus: false,
    fastestLapBonus: false,
    gridFormat: 'CLASSIC_QUALI',
    tireRule: 'FREE',
    specParts: [],
    specPartValues: {},
    safetyRule: 'VSC_AND_SC',
    ersAllowed: true,
  };
}

export function createInitialRegulationsByTier(): Record<SeriesTier, TierRegulations> {
  return {
    [SeriesTier.WMC]: createDefaultTierRegulations(),
    [SeriesTier.APSC]: createDefaultTierRegulations(),
    [SeriesTier.ERS]: createDefaultTierRegulations(),
  };
}

export interface GmaProposalOption {
  action: RegulationPatchKey;
  group: 'CARBURANTE' | 'PUNTEGGIO' | 'GRIGLIA' | 'GOMME' | 'STANDARD' | 'SICUREZZA_ERS';
  title: string;
  shortLabel: string;
  description: string;
  category: 'SPORTIVO' | 'TECNICO' | 'FINANZIARIO';
  ruleKey?: GMARule['ruleKey'];
}

export const GMA_PROPOSAL_CATALOG: GmaProposalOption[] = [
  // 1. Rifornimento Carburante
  {
    action: 'FUEL_BANNED',
    group: 'CARBURANTE',
    title: 'Rifornimento Vietato (Serbatoio 100%)',
    shortLabel: 'Vietato · 100%',
    description: 'Serbatoio pieno fino al 100% dei giri GP. Rifornimento ai box disabilitato.',
    category: 'TECNICO',
  },
  {
    action: 'FUEL_80',
    group: 'CARBURANTE',
    title: 'Serbatoio Ridotto 80% + Rifornimento Box',
    shortLabel: 'Serbatoio 80%',
    description: 'Capienza massima ridotta all’80% dei giri GP. Rifornimento consentito ai box (+0.06s/giro).',
    category: 'TECNICO',
    ruleKey: 'REFUELING_ALLOWED',
  },
  {
    action: 'FUEL_50',
    group: 'CARBURANTE',
    title: 'Serbatoio Ridotto 50% + Rifornimento Box',
    shortLabel: 'Serbatoio 50%',
    description: 'Capienza massima dimezzata (50% giri GP). Pit-stop rifornimento obbligatorio (+0.06s/giro).',
    category: 'TECNICO',
    ruleKey: 'REFUELING_ALLOWED',
  },

  // 2. Sistema di Punteggio & Modificatori
  {
    action: 'POINTS_TOP10_STD',
    group: 'PUNTEGGIO',
    title: 'Punteggio Top 10 Standard',
    shortLabel: 'Top 10 (25-1)',
    description: 'Assegna punti ai primi 10: 25-18-15-12-10-8-6-4-2-1.',
    category: 'SPORTIVO',
  },
  {
    action: 'POINTS_TOP8_CLASSIC',
    group: 'PUNTEGGIO',
    title: 'Punteggio Top 8 Classico',
    shortLabel: 'Top 8 (10-1)',
    description: 'Sistema classico ai primi 8 classificati: 10-8-6-5-4-3-2-1.',
    category: 'SPORTIVO',
  },
  {
    action: 'POINTS_ALL_20',
    group: 'PUNTEGGIO',
    title: 'Tutti a Punti (1°–20°)',
    shortLabel: 'Tutti (25→1)',
    description: 'Premia tutti i 20 classificati dal 1° (25 pt) al 20° (1 pt).',
    category: 'SPORTIVO',
  },
  {
    action: 'MOD_DOUBLE_FINALE_ON',
    group: 'PUNTEGGIO',
    title: 'Attiva Doppi Punti Ultima Gara',
    shortLabel: 'Doppi Finale ON',
    description: 'Raddoppia i punti gara base nell’ultimo appuntamento della stagione.',
    category: 'SPORTIVO',
    ruleKey: 'DOUBLE_POINTS_FINALE',
  },
  {
    action: 'MOD_DOUBLE_FINALE_OFF',
    group: 'PUNTEGGIO',
    title: 'Disattiva Doppi Punti Ultima Gara',
    shortLabel: 'Doppi Finale OFF',
    description: 'L’ultimo Gran Premio assegna punteggio standard.',
    category: 'SPORTIVO',
  },
  {
    action: 'MOD_POLE_BONUS_ON',
    group: 'PUNTEGGIO',
    title: 'Attiva Bonus Pole Position (+2 pt)',
    shortLabel: 'Pole +2 pt ON',
    description: 'Assegna +2 punti al pilota autore della Pole Position (solo griglia da qualifica).',
    category: 'SPORTIVO',
  },
  {
    action: 'MOD_POLE_BONUS_OFF',
    group: 'PUNTEGGIO',
    title: 'Rimuovi Bonus Pole Position',
    shortLabel: 'Pole +2 pt OFF',
    description: 'Elimina il bonus mondiale di +2 punti per la Pole Position.',
    category: 'SPORTIVO',
  },
  {
    action: 'MOD_FASTEST_LAP_ON',
    group: 'PUNTEGGIO',
    title: 'Attiva Bonus Giro Veloce (+1 pt)',
    shortLabel: 'Giro Veloce +1 ON',
    description: 'Assegna +1 punto al giro più rapido in gara (se classificato in Top 10).',
    category: 'SPORTIVO',
    ruleKey: 'FASTEST_LAP',
  },
  {
    action: 'MOD_FASTEST_LAP_OFF',
    group: 'PUNTEGGIO',
    title: 'Rimuovi Bonus Giro Veloce',
    shortLabel: 'Giro Veloce OFF',
    description: 'Elimina il punto bonus per il giro più veloce in gara.',
    category: 'SPORTIVO',
  },

  // 3. Format Griglia di Partenza
  {
    action: 'GRID_CLASSIC',
    group: 'GRIGLIA',
    title: 'Griglia: Qualifica Classica',
    shortLabel: 'Qualifica Classica',
    description: 'Schieramento determinato dai tempi sul giro in Q1/Q2/Q3.',
    category: 'SPORTIVO',
  },
  {
    action: 'GRID_REVERSE_TOP10',
    group: 'GRIGLIA',
    title: 'Griglia Invertita Top 10',
    shortLabel: 'Invertita Top 10',
    description: 'Salta la qualifica: inverte i primi 10 della classifica campionato vigente.',
    category: 'SPORTIVO',
    ruleKey: 'REVERSE_GRID_TOP_8',
  },
  {
    action: 'GRID_REVERSE_FULL',
    group: 'GRIGLIA',
    title: 'Griglia Invertita Completa (20→1)',
    shortLabel: 'Invertita Totale',
    description: 'Salta la qualifica: il leader campionato parte 20° e l’ultimo in classifica in Pole.',
    category: 'SPORTIVO',
    ruleKey: 'REVERSE_GRID_TOP_8',
  },

  // 4. Regolamento Gomme
  {
    action: 'TIRE_FREE',
    group: 'GOMME',
    title: 'Gomme: Scelta Libera',
    shortLabel: 'Scelta Libera',
    description: 'Nessun vincolo di mescola al via né obbligo di cambio mescola in gara.',
    category: 'SPORTIVO',
  },
  {
    action: 'TIRE_TWO_DRY',
    group: 'GOMME',
    title: 'Obbligo 2 Mescole Asciutto Diverse',
    shortLabel: 'Obbligo 2 Mescole',
    description: 'In gara asciutta occorre usare almeno 2 mescole dry diverse, pena +20s a fine GP.',
    category: 'SPORTIVO',
  },
  {
    action: 'TIRE_TOP10_QUALI',
    group: 'GOMME',
    title: 'Partenza Top 10 con Gomme Qualifica',
    shortLabel: 'Top 10 Gomma Q',
    description: 'I primi 10 in griglia partono obbligatoriamente con la mescola usata in qualifica.',
    category: 'SPORTIVO',
  },

  // 5. Componenti Standard / Monomarca
  {
    action: 'SPEC_FRENI_ON',
    group: 'STANDARD',
    title: 'Freni Standard Monomarca GMA',
    shortLabel: 'Freni Spec ON',
    description: 'Blocca progettazione/sviluppo Freni e livella tutte le 10 scuderie allo stesso valore.',
    category: 'TECNICO',
  },
  {
    action: 'SPEC_FRENI_OFF',
    group: 'STANDARD',
    title: 'Libero Sviluppo Freni',
    shortLabel: 'Freni Spec OFF',
    description: 'Sblocca nuovamente progettazione e potenziamento dei Freni.',
    category: 'TECNICO',
  },
  {
    action: 'SPEC_SOSPENSIONI_ON',
    group: 'STANDARD',
    title: 'Sospensioni Standard Monomarca GMA',
    shortLabel: 'Sospensioni Spec ON',
    description: 'Blocca progettazione/sviluppo Sospensioni e uguaglia tutte le 10 scuderie.',
    category: 'TECNICO',
  },
  {
    action: 'SPEC_SOSPENSIONI_OFF',
    group: 'STANDARD',
    title: 'Libero Sviluppo Sospensioni',
    shortLabel: 'Sospensioni Spec OFF',
    description: 'Sblocca nuovamente progettazione e potenziamento delle Sospensioni.',
    category: 'TECNICO',
  },
  {
    action: 'SPEC_CAMBIO_ON',
    group: 'STANDARD',
    title: 'Cambio Standard Monomarca GMA',
    shortLabel: 'Cambio Spec ON',
    description: 'Blocca progettazione/sviluppo Cambio e uguaglia tutte le 10 scuderie.',
    category: 'TECNICO',
  },
  {
    action: 'SPEC_CAMBIO_OFF',
    group: 'STANDARD',
    title: 'Libero Sviluppo Cambio',
    shortLabel: 'Cambio Spec OFF',
    description: 'Sblocca nuovamente progettazione e potenziamento del Cambio.',
    category: 'TECNICO',
  },

  // 6. Sicurezza & Sistema Ibrido ERS
  {
    action: 'SAFETY_VSC_SC',
    group: 'SICUREZZA_ERS',
    title: 'Sicurezza: VSC + Safety Car Reale',
    shortLabel: 'VSC + SC Reale',
    description: 'Consente l’ingresso sia della Virtual Safety Car sia della Safety Car fisica.',
    category: 'SPORTIVO',
  },
  {
    action: 'SAFETY_SC_ONLY',
    group: 'SICUREZZA_ERS',
    title: 'Sicurezza: Solo Safety Car Reale',
    shortLabel: 'Solo SC Reale',
    description: 'Disattiva completamente la Virtual Safety Car: solo Safety Car fisica in pista.',
    category: 'SPORTIVO',
  },
  {
    action: 'ERS_ALLOWED',
    group: 'SICUREZZA_ERS',
    title: 'Sistema Ibrido ERS Permesso',
    shortLabel: 'ERS Boost ON',
    description: 'Abilita il pulsante Boost Elettrico ERS con batteria ricaricabile durante il GP.',
    category: 'TECNICO',
  },
  {
    action: 'ERS_BANNED',
    group: 'SICUREZZA_ERS',
    title: 'Sistema Ibrido ERS Vietato',
    shortLabel: 'ERS Boost OFF',
    description: 'Disattiva il sistema ibrido e il Boost Elettrico ERS su tutte le monoposto.',
    category: 'TECNICO',
  },
];

export const INITIAL_GMA_RULES: GMARule[] = [
  {
    id: 'gma_1',
    ruleKey: 'FASTEST_LAP',
    regulationAction: 'MOD_FASTEST_LAP_ON',
    title: 'Attiva Bonus Giro Veloce (+1 pt)',
    description: 'Assegna +1 punto mondiale al pilota che segna il giro più rapido in gara classificandosi nella Top 10.',
    category: 'SPORTIVO',
    status: 'PROPOSED',
    votesFor: 5,
    votesAgainst: 4,
    playerVoted: null,
    targetSeries: 'ALL',
    effectiveTiming: 'IMMEDIATE',
  },
];

export const SEASONAL_GMA_TEMPLATES: Array<Omit<GMARule, 'id' | 'status' | 'votesFor' | 'votesAgainst' | 'playerVoted'>> = [
  {
    ruleKey: 'REFUELING_ALLOWED',
    regulationAction: 'FUEL_50',
    title: 'Serbatoio Ridotto 50% + Rifornimento Box',
    description: 'Capienza dimezzata (50% dei giri GP). Rifornimento ai box abilitato (+0.06s per giro aggiunto).',
    category: 'TECNICO',
    targetSeries: 'ALL',
    effectiveTiming: 'IMMEDIATE',
  },
  {
    ruleKey: 'REVERSE_GRID_TOP_8',
    regulationAction: 'GRID_REVERSE_TOP10',
    title: 'Griglia Invertita Top 10',
    description: 'Inverte i primi 10 della classifica campionato sullo schieramento di partenza senza qualifica.',
    category: 'SPORTIVO',
    targetSeries: 'ALL',
    effectiveTiming: 'IMMEDIATE',
  },
  {
    regulationAction: 'TIRE_TWO_DRY',
    title: 'Obbligo 2 Mescole Asciutto Diverse',
    description: 'Su pista asciutta obbliga ogni pilota ad usare almeno 2 mescole dry diverse (+20s penalità).',
    category: 'SPORTIVO',
    targetSeries: 'ALL',
    effectiveTiming: 'IMMEDIATE',
  },
  {
    regulationAction: 'MOD_POLE_BONUS_ON',
    title: 'Attiva Bonus Pole Position (+2 pt)',
    description: 'Assegna +2 punti mondiali extra al pilota in Pole Position.',
    category: 'SPORTIVO',
    targetSeries: 'ALL',
    effectiveTiming: 'IMMEDIATE',
  },
  {
    regulationAction: 'SPEC_FRENI_ON',
    title: 'Freni Standard Monomarca GMA',
    description: 'Impianto frenante identico per tutte le 10 scuderie e stop sviluppo freni in officina.',
    category: 'TECNICO',
    targetSeries: 'ALL',
    effectiveTiming: 'IMMEDIATE',
  },
  {
    ruleKey: 'DOUBLE_POINTS_FINALE',
    regulationAction: 'MOD_DOUBLE_FINALE_ON',
    title: 'Attiva Doppi Punti Ultima Gara',
    description: 'Raddoppia tutti i punti base assegnati nell’ultimo round stagionale.',
    category: 'SPORTIVO',
    targetSeries: 'ALL',
    effectiveTiming: 'IMMEDIATE',
  },
  {
    regulationAction: 'POINTS_ALL_20',
    title: 'Tutti a Punti (1°–20°)',
    description: 'Premia tutte le 20 posizioni al traguardo da 25 pt a 1 pt.',
    category: 'SPORTIVO',
    targetSeries: 'ALL',
    effectiveTiming: 'IMMEDIATE',
  },
  {
    regulationAction: 'SAFETY_SC_ONLY',
    title: 'Sicurezza: Solo Safety Car Reale',
    description: 'Disattiva la Virtual Safety Car lasciando solo la Safety Car fisica in pista.',
    category: 'SPORTIVO',
    targetSeries: 'ALL',
    effectiveTiming: 'IMMEDIATE',
  },
  {
    regulationAction: 'ERS_BANNED',
    title: 'Sistema Ibrido ERS Vietato',
    description: 'Elimina il Boost Elettrico ERS da tutte le monoposto della categoria.',
    category: 'TECNICO',
    targetSeries: 'ALL',
    effectiveTiming: 'IMMEDIATE',
  },
  {
    regulationAction: 'FUEL_80',
    title: 'Serbatoio Ridotto 80% + Rifornimento Box',
    description: 'Limita il serbatoio all’80% dei giri GP abilitando il rifornimento ai box (+0.06s/giro).',
    category: 'TECNICO',
    targetSeries: 'ALL',
    effectiveTiming: 'IMMEDIATE',
  },
  {
    regulationAction: 'SPEC_CAMBIO_ON',
    title: 'Cambio Standard Monomarca GMA',
    description: 'Cambio unico identico per tutte le scuderie e stop progettazione in galleria.',
    category: 'TECNICO',
    targetSeries: 'ALL',
    effectiveTiming: 'IMMEDIATE',
  },
  {
    regulationAction: 'TIRE_TOP10_QUALI',
    title: 'Partenza Top 10 con Gomme Qualifica',
    description: 'Vincola i Top 10 alla mescola utilizzata in qualifica sulla griglia di partenza.',
    category: 'SPORTIVO',
    targetSeries: 'ALL',
    effectiveTiming: 'IMMEDIATE',
  },
];

export function createInitialPitCrewRoster(tier: SeriesTier): PitCrewMember[] {
  const base = tier === SeriesTier.WMC ? 15 : tier === SeriesTier.APSC ? 12 : 9;
  const roles: Array<{ role: PitRoleId | 'RESERVE'; name: string; spec: PitCrewMember['specialty']; spd: number; con: number; sta: number }> = [
    { role: 'TIRE_FL', name: 'Matteo Bellini', spec: 'Gomme', spd: base + 1, con: base, sta: 94 },
    { role: 'TIRE_FR', name: 'Luca Bianchi', spec: 'Gomme', spd: base + 2, con: base - 1, sta: 92 },
    { role: 'TIRE_RL', name: 'Davide Conti', spec: 'Gomme', spd: base, con: base + 1, sta: 95 },
    { role: 'TIRE_RR', name: 'Simone Galli', spec: 'Gomme', spd: base + 1, con: base + 1, sta: 90 },
    { role: 'JACK_FRONT', name: 'Andrea Moretti', spec: 'Cric Ant.', spd: base + 2, con: base, sta: 93 },
    { role: 'JACK_REAR', name: 'Filippo Rinaldi', spec: 'Cric Post.', spd: base, con: base + 2, sta: 91 },
    { role: 'REPAIR_1', name: 'Gabriele Neri', spec: 'Riparazioni', spd: base - 1, con: base + 2, sta: 96 },
    { role: 'REPAIR_2', name: 'Emanuele Testa', spec: 'Riparazioni', spd: base, con: base + 1, sta: 92 },
    { role: 'RESERVE', name: 'Samuele Grassi', spec: 'Gomme', spd: base + 2, con: base + 1, sta: 100 },
    { role: 'RESERVE', name: 'Tommaso Fabbri', spec: 'Riparazioni', spd: base + 1, con: base + 2, sta: 100 },
  ];
  return roles.map((r, i) => ({
    id: `pitm_${i + 1}`,
    name: r.name,
    role: r.role,
    speed: clampAttr(r.spd),
    consistency: clampAttr(r.con),
    stamina: r.sta,
    specialty: r.spec,
  }));
}

export function createNewCareer(
  playerTeamId: string,
  managerName = 'Team Principal',
  customTeams?: Team[],
  customDrivers?: Driver[]
): CareerState {
  const teams = customTeams ? structuredClone(customTeams) : createInitialTeams();
  const playerTeam = teams.find((t) => t.id === playerTeamId) ?? teams[0];
  const drivers = customDrivers
    ? structuredClone(customDrivers).map((d) => ({
        ...d,
        scouted: d.teamId === playerTeam.id ? true : d.scouted,
      }))
    : createInitialDrivers(playerTeam.id);
  const staff = createInitialStaff(playerTeam.id);
  const avgBase = Math.round(
    Object.values(playerTeam.carBaseStats).reduce((a, b) => a + b, 0) / 6
  );
  const parts = createInitialParts(avgBase);
  const buildings = createInitialBuildings(playerTeam.tier);
  const pitCrewRoster = createInitialPitCrewRoster(playerTeam.tier);

  const tierSponsors = createSponsorPoolForTier(playerTeam.tier);
  const fixedOffers = tierSponsors.filter((s) => s.kind === 'FIXED');
  const bonusOffers = tierSponsors.filter((s) => s.kind === 'BONUS');

  const startingSponsors: ActiveSponsor[] = [
    { slotIndex: 0, offer: fixedOffers[0], racesRemaining: fixedOffers[0].racesDuration },
    { slotIndex: 1, offer: fixedOffers[2], racesRemaining: fixedOffers[2].racesDuration },
    { slotIndex: 3, offer: bonusOffers[0], racesRemaining: bonusOffers[0].racesDuration },
    { slotIndex: 4, offer: bonusOffers[2], racesRemaining: bonusOffers[2].racesDuration },
  ];

  const calendars: Record<SeriesTier, string[]> = {
    [SeriesTier.WMC]: ['monza', 'silverstone', 'barcelona', 'spa', 'singapore', 'suzuka', 'interlagos', 'mugello', 'doha', 'vancouver', 'blacksea', 'dubai'],
    [SeriesTier.APSC]: ['suzuka', 'singapore', 'doha', 'vancouver', 'dubai', 'barcelona', 'interlagos', 'mugello', 'monza', 'silverstone'],
    [SeriesTier.ERS]: ['monza', 'barcelona', 'silverstone', 'spa', 'mugello', 'interlagos', 'blacksea', 'vancouver'],
  };

  const firstCircuitId = calendars[playerTeam.tier][0];
  const firstCircuit = CIRCUITS.find((c) => c.id === firstCircuitId) ?? CIRCUITS[0];

  const inbox: MailMessage[] = [
    {
      id: 'mail_1',
      from: 'Presidente Scuderia',
      role: 'Proprietà',
      category: 'PRESIDENTE',
      subject: `Obiettivo Stagionale & Mandato · ${playerTeam.name}`,
      body: `Il consiglio ha riposto piena fiducia nella tua nomina a Team Principal in ${playerTeam.tier}. Prima di scendere in pista, scegli e conferma l'obiettivo costruttori per questa stagione: riceverai subito il relativo bonus di inizio campionato sul budget della scuderia.`,
      day: 1,
      read: false,
      requiresAction: true,
      actionTaken: false,
      actionKind: 'SEASON_OBJECTIVE',
    },
    {
      id: 'mail_2',
      from: staff[0].name,
      role: 'Ingegnere Capo',
      category: 'INGEGNERIA',
      subject: 'Analisi telaio e primi miglioramenti in Fabbrica',
      body: `Abbiamo completato i test al banco sui primi sei componenti. Ti consiglio di avviare subito un progetto per il Motore o l'Alettone Anteriore e di assegnare i meccanici ai pezzi più fragili per alzarne l'affidabilità sopra l'85%.`,
      day: 1,
      read: false,
      actionLabel: 'Vai ad Auto',
      actionSection: NavSection.CAR,
    },
    {
      id: 'mail_3',
      from: 'Centro Meteo Paddock',
      role: 'Previsioni Gara',
      category: 'METEO',
      subject: `Anteprima GP: ${firstCircuit.name} (${firstCircuit.country})`,
      body: `Il primo appuntamento stagionale si corre su ${firstCircuit.name} (${firstCircuit.laps} giri). Caratteristiche chiave: Motore ${firstCircuit.keyStats.motore}/5, Aerodinamica ${firstCircuit.keyStats.aerodinamica}/5. Probabilità pioggia stimata al ${firstCircuit.rainChance}%.`,
      day: 1,
      read: false,
      actionLabel: 'Anteprima GP · Calendario',
      actionSection: NavSection.CALENDAR,
    },
    {
      id: 'mail_4',
      from: 'Segreteria GMA',
      role: 'Commissione Regolamenti',
      category: 'GMA',
      subject: 'Convocazione Assemblea GMA: 1 proposta al voto',
      body: `È aperta la votazione GMA sulla proposta "${INITIAL_GMA_RULES[0].title}". Hai ${playerTeam.gmaVotePoints} punto voto disponibile: apri l'Assemblea GMA per votare A Favore, Contro o Astenerti prima della prossima gara.`,
      day: 1,
      read: false,
      requiresAction: true,
      actionTaken: false,
      actionKind: 'GMA_VOTE',
      actionLabel: 'Vota / Apri Assemblea GMA',
      actionSection: NavSection.GMA,
    },
  ];

  return {
    version: 4,
    managerName,
    season: 1,
    day: 1,
    currentRoundIndex: 0,
    pendingPreSeasonSetup: false,
    seasonObjectiveConfirmed: false,
    seasonBudgetClaimed: false,
    playerTeamId: playerTeam.id,
    teams,
    drivers,
    staff,
    pitCrew: {
      speedRating: playerTeam.tier === SeriesTier.WMC ? 72 : playerTeam.tier === SeriesTier.APSC ? 58 : 46,
      consistencyRating: playerTeam.tier === SeriesTier.WMC ? 74 : playerTeam.tier === SeriesTier.APSC ? 60 : 48,
      strategyMode: 'BILANCIATO',
      stamina: 92,
      trainingFocus: 'VELOCITA',
    },
    pitCrewRoster,
    parts,
    activeDesignJob: null,
    buildings,
    sponsors: startingSponsors,
    availableSponsors: tierSponsors,
    inbox,
    gmaRules: INITIAL_GMA_RULES.map((r) => {
      const aiTeams = teams
        .filter((t) => t.tier === playerTeam.tier && t.id !== playerTeam.id)
        .slice(0, 9);
      const aiVotes = aiTeams.map((t, i) => ({
        teamId: t.id,
        shortCode: t.shortCode,
        teamName: t.name,
        leaning: (i % 2 === 0 ? 'FOR' : 'AGAINST') as 'FOR' | 'AGAINST',
      }));
      const votesFor = aiVotes.filter((v) => v.leaning === 'FOR').length;
      const votesAgainst = aiVotes.filter((v) => v.leaning === 'AGAINST').length;
      return {
        ...r,
        targetSeries: playerTeam.tier,
        aiVotes,
        votesFor,
        votesAgainst,
        scheduledRound: 1,
      };
    }),
    regulationsByTier: createInitialRegulationsByTier(),
    calendars,
    circuits: CIRCUITS,
    activeRaceWeekend: null,
    scoutingQueue: [],
    seasonLedger: createEmptyLedger(),
    lastRaceLedger: null,
    lastRaceSummary: null,
  };
}
