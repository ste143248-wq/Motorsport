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
  SeriesTier,
  SponsorOffer,
  StaffMember,
  Team,
} from '../types/game';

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
    splinePoints: [
      [-60, 0, 28],
      [45, 0, 28],
      [82, 0, 18],
      [78, 0, -12],
      [45, 0, -28],
      [5, 0, -22],
      [-28, 0, -34],
      [-74, 0, -24],
      [-86, 0, 4],
    ],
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
    splinePoints: [
      [-55, 0, 30],
      [42, 0, 30],
      [78, 0, 12],
      [62, 0, -16],
      [25, 0, -8],
      [-8, 0, -34],
      [-52, 0, -30],
      [-78, 0, -10],
      [-72, 0, 18],
    ],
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
    splinePoints: [
      [-52, 0, 26],
      [48, 0, 26],
      [76, 0, 10],
      [68, 0, -24],
      [28, 0, -32],
      [0, 0, -14],
      [-34, 0, -28],
      [-74, 0, -16],
      [-76, 0, 12],
    ],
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
    splinePoints: [
      [-54, 0, 28],
      [44, 0, 28],
      [82, 0, 14],
      [68, 0, -18],
      [22, 0, -32],
      [-14, 0, -12],
      [-48, 0, -30],
      [-84, 0, -8],
      [-72, 0, 18],
    ],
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
    splinePoints: [
      [-58, 0, 32],
      [48, 0, 32],
      [88, 0, 16],
      [74, 0, -24],
      [28, 0, -38],
      [-12, 0, -22],
      [-42, 0, -32],
      [-80, 0, -18],
      [-84, 0, 14],
    ],
  },
  {
    id: 'doha',
    name: 'Lusail Desert Ring',
    country: 'Qatar',
    laps: 16,
    lengthKm: 5.42,
    isNight: true,
    rainChance: 5,
    keyStats: { motore: 4, aerodinamica: 4, freni: 3, usuraGomme: 5 },
    splinePoints: [
      [-56, 0, 28],
      [52, 0, 28],
      [84, 0, 8],
      [66, 0, -22],
      [18, 0, -28],
      [-24, 0, -34],
      [-70, 0, -20],
      [-82, 0, 10],
    ],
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
    splinePoints: [
      [-54, 0, 26],
      [46, 0, 26],
      [78, 0, 8],
      [62, 0, -22],
      [16, 0, -26],
      [-22, 0, -16],
      [-58, 0, -28],
      [-78, 0, -2],
    ],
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
    splinePoints: [
      [-50, 0, 26],
      [46, 0, 26],
      [76, 0, 12],
      [58, 0, -20],
      [12, 0, -30],
      [-18, 0, -10],
      [-52, 0, -26],
      [-78, 0, -4],
    ],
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
    splinePoints: [
      [-56, 0, 28],
      [48, 0, 28],
      [80, 0, 14],
      [70, 0, -22],
      [28, 0, -26],
      [-12, 0, -34],
      [-58, 0, -24],
      [-80, 0, 6],
    ],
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
    splinePoints: [
      [-56, 0, 26],
      [52, 0, 26],
      [82, 0, 4],
      [64, 0, -26],
      [10, 0, -30],
      [-36, 0, -26],
      [-76, 0, -14],
      [-78, 0, 12],
    ],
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
    splinePoints: [
      [-52, 0, 26],
      [48, 0, 26],
      [78, 0, 10],
      [58, 0, -20],
      [20, 0, -28],
      [-26, 0, -22],
      [-68, 0, -22],
      [-78, 0, 6],
    ],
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
    splinePoints: [
      [-56, 0, 28],
      [52, 0, 28],
      [82, 0, 12],
      [68, 0, -22],
      [24, 0, -32],
      [-16, 0, -18],
      [-54, 0, -30],
      [-80, 0, -2],
    ],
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

const TEAM_SEEDS: TeamSeed[] = [
  // TIER 1: WMC (10 teams)
  { id: 'wmc_1', name: 'Scuderia Rossini Corsa', shortCode: 'ROS', tier: SeriesTier.WMC, primary: '#dc2626', secondary: '#18181b', accent: '#facc15', pattern: LiveryPattern.ARROW, budget: 32000000, baseRating: 90, targetPos: 1 },
  { id: 'wmc_2', name: 'Steinmann Motorsport', shortCode: 'STM', tier: SeriesTier.WMC, primary: '#e4e4e7', secondary: '#0ea5e9', accent: '#0284c7', pattern: LiveryPattern.DIAGONAL, budget: 34000000, baseRating: 92, targetPos: 1 },
  { id: 'wmc_3', name: 'Panther Racing Team', shortCode: 'PNT', tier: SeriesTier.WMC, primary: '#1e293b', secondary: '#f97316', accent: '#ffffff', pattern: LiveryPattern.STRIPES, budget: 25000000, baseRating: 85, targetPos: 3 },
  { id: 'wmc_4', name: 'Windsor Heritage GP', shortCode: 'WHG', tier: SeriesTier.WMC, primary: '#065f46', secondary: '#18181b', accent: '#fbbf24', pattern: LiveryPattern.CARBON_FADE, budget: 23000000, baseRating: 82, targetPos: 4 },
  { id: 'wmc_5', name: 'Kitano Sport Japan', shortCode: 'KTN', tier: SeriesTier.WMC, primary: '#fafafa', secondary: '#ef4444', accent: '#27272a', pattern: LiveryPattern.CHEVRON, budget: 20000000, baseRating: 79, targetPos: 5 },
  { id: 'wmc_6', name: 'Garuda Racing', shortCode: 'GRD', tier: SeriesTier.WMC, primary: '#0f172a', secondary: '#38bdf8', accent: '#e11d48', pattern: LiveryPattern.ARROW, budget: 18500000, baseRating: 76, targetPos: 6 },
  { id: 'wmc_7', name: 'Van Dort Racing', shortCode: 'VDR', tier: SeriesTier.WMC, primary: '#ea580c', secondary: '#18181b', accent: '#f4f4f5', pattern: LiveryPattern.DIAGONAL, budget: 16000000, baseRating: 74, targetPos: 7 },
  { id: 'wmc_8', name: 'Velox Engineering', shortCode: 'VLX', tier: SeriesTier.WMC, primary: '#312e81', secondary: '#22d3ee', accent: '#f8fafc', pattern: LiveryPattern.STRIPES, budget: 15000000, baseRating: 71, targetPos: 8 },
  { id: 'wmc_9', name: 'Nordic Apex GP', shortCode: 'NAP', tier: SeriesTier.WMC, primary: '#1d4ed8', secondary: '#facc15', accent: '#0f172a', pattern: LiveryPattern.CHEVRON, budget: 13500000, baseRating: 69, targetPos: 9 },
  { id: 'wmc_10', name: 'Corsa Valenti', shortCode: 'CVL', tier: SeriesTier.WMC, primary: '#7f1d1d', secondary: '#f4f4f5', accent: '#22c55e', pattern: LiveryPattern.CARBON_FADE, budget: 12000000, baseRating: 67, targetPos: 9 },

  // TIER 2: APSC (10 teams)
  { id: 'apsc_1', name: 'Eastwood Motorsport', shortCode: 'EWM', tier: SeriesTier.APSC, primary: '#15803d', secondary: '#f8fafc', accent: '#f59e0b', pattern: LiveryPattern.ARROW, budget: 11500000, baseRating: 66, targetPos: 1 },
  { id: 'apsc_2', name: 'Kowloon Speedsters', shortCode: 'KWL', tier: SeriesTier.APSC, primary: '#b91c1c', secondary: '#facc15', accent: '#18181b', pattern: LiveryPattern.DIAGONAL, budget: 10800000, baseRating: 64, targetPos: 2 },
  { id: 'apsc_3', name: 'Macau Dragon GP', shortCode: 'MCD', tier: SeriesTier.APSC, primary: '#0f766e', secondary: '#18181b', accent: '#fb923c', pattern: LiveryPattern.STRIPES, budget: 10000000, baseRating: 62, targetPos: 3 },
  { id: 'apsc_4', name: 'Southern Cross Racing', shortCode: 'SCR', tier: SeriesTier.APSC, primary: '#1e3a8a', secondary: '#facc15', accent: '#ffffff', pattern: LiveryPattern.CHEVRON, budget: 9500000, baseRating: 60, targetPos: 4 },
  { id: 'apsc_5', name: 'Seoul Dynamics', shortCode: 'SDL', tier: SeriesTier.APSC, primary: '#e2e8f0', secondary: '#2563eb', accent: '#ef4444', pattern: LiveryPattern.ARROW, budget: 9000000, baseRating: 58, targetPos: 5 },
  { id: 'apsc_6', name: 'Osaka Velocity', shortCode: 'OSV', tier: SeriesTier.APSC, primary: '#f43f5e', secondary: '#18181b', accent: '#f8fafc', pattern: LiveryPattern.CARBON_FADE, budget: 8600000, baseRating: 56, targetPos: 6 },
  { id: 'apsc_7', name: 'Bangkok Works', shortCode: 'BKW', tier: SeriesTier.APSC, primary: '#eab308', secondary: '#1e293b', accent: '#ef4444', pattern: LiveryPattern.DIAGONAL, budget: 8000000, baseRating: 54, targetPos: 7 },
  { id: 'apsc_8', name: 'Pacific Trident', shortCode: 'PTR', tier: SeriesTier.APSC, primary: '#0369a1', secondary: '#e2e8f0', accent: '#38bdf8', pattern: LiveryPattern.STRIPES, budget: 7600000, baseRating: 53, targetPos: 8 },
  { id: 'apsc_9', name: 'Manila Apex Team', shortCode: 'MAT', tier: SeriesTier.APSC, primary: '#be123c', secondary: '#1e1b4b', accent: '#facc15', pattern: LiveryPattern.CHEVRON, budget: 7200000, baseRating: 51, targetPos: 9 },
  { id: 'apsc_10', name: 'Tasman Corsa', shortCode: 'TSC', tier: SeriesTier.APSC, primary: '#334155', secondary: '#10b981', accent: '#f8fafc', pattern: LiveryPattern.CARBON_FADE, budget: 6800000, baseRating: 50, targetPos: 9 },

  // TIER 3: ERS (10 teams)
  { id: 'ers_1', name: 'Predator Racing Group', shortCode: 'PRG', tier: SeriesTier.ERS, primary: '#fbbf24', secondary: '#18181b', accent: '#ffffff', pattern: LiveryPattern.ARROW, budget: 6200000, baseRating: 48, targetPos: 1 },
  { id: 'ers_2', name: 'Archer Motorsport', shortCode: 'ARC', tier: SeriesTier.ERS, primary: '#0284c7', secondary: '#0f172a', accent: '#f43f5e', pattern: LiveryPattern.DIAGONAL, budget: 5800000, baseRating: 46, targetPos: 2 },
  { id: 'ers_3', name: 'Vexala Racing', shortCode: 'VXL', tier: SeriesTier.ERS, primary: '#7c3aed', secondary: '#18181b', accent: '#22d3ee', pattern: LiveryPattern.STRIPES, budget: 5500000, baseRating: 45, targetPos: 3 },
  { id: 'ers_4', name: 'Zampelli Corse', shortCode: 'ZMP', tier: SeriesTier.ERS, primary: '#dc2626', secondary: '#f8fafc', accent: '#16a34a', pattern: LiveryPattern.CHEVRON, budget: 5200000, baseRating: 44, targetPos: 4 },
  { id: 'ers_5', name: 'Ocelot Motorsport', shortCode: 'OCL', tier: SeriesTier.ERS, primary: '#f97316', secondary: '#27272a', accent: '#fde047', pattern: LiveryPattern.CARBON_FADE, budget: 4800000, baseRating: 42, targetPos: 5 },
  { id: 'ers_6', name: 'Bavaria Speed', shortCode: 'BAV', tier: SeriesTier.ERS, primary: '#f8fafc', secondary: '#1d4ed8', accent: '#ef4444', pattern: LiveryPattern.STRIPES, budget: 4500000, baseRating: 40, targetPos: 6 },
  { id: 'ers_7', name: 'Lyon Grand Prix', shortCode: 'LGP', tier: SeriesTier.ERS, primary: '#1e40af', secondary: '#ef4444', accent: '#ffffff', pattern: LiveryPattern.ARROW, budget: 4200000, baseRating: 39, targetPos: 7 },
  { id: 'ers_8', name: 'Iberia Racing Club', shortCode: 'IRC', tier: SeriesTier.ERS, primary: '#991b1b', secondary: '#eab308', accent: '#18181b', pattern: LiveryPattern.DIAGONAL, budget: 3900000, baseRating: 38, targetPos: 8 },
  { id: 'ers_9', name: 'Alpine Velocity', shortCode: 'ALV', tier: SeriesTier.ERS, primary: '#0f766e', secondary: '#e4e4e7', accent: '#f97316', pattern: LiveryPattern.CHEVRON, budget: 3600000, baseRating: 36, targetPos: 9 },
  { id: 'ers_10', name: 'Lombardia Racing', shortCode: 'LMB', tier: SeriesTier.ERS, primary: '#2563eb', secondary: '#18181b', accent: '#22c55e', pattern: LiveryPattern.CARBON_FADE, budget: 3400000, baseRating: 35, targetPos: 9 },
];

const DRIVER_NAMES_POOL: Array<[string, string, number]> = [
  ['Lorenzo Bellini', 'ITA', 26], ['Maximilian Kruger', 'GER', 28],
  ['Liam Vance', 'GBR', 25], ['Takumi Sato', 'JPN', 24],
  ['Rafael Mendoza', 'ESP', 27], ['Lucas Moreau', 'FRA', 23],
  ['Henrik Lindqvist', 'SWE', 29], ['Matteo Conti', 'ITA', 22],
  ['Callum Reid', 'AUS', 26], ['Diogo Silva', 'BRA', 25],
  ['Jenson Clarke', 'GBR', 27], ['Sebastien Laurent', 'BEL', 30],
  ['Kaito Takahashi', 'JPN', 23], ['Oliver Sterling', 'GBR', 21],
  ['Marco Ferretti', 'ITA', 29], ['Niklas Becker', 'GER', 24],
  ['Thiago Costa', 'BRA', 26], ['Sander Vermeulen', 'NED', 25],
  ['Carlos Navarro', 'ESP', 28], ['Daniel Novak', 'CZE', 27],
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
    gmaVotePoints: s.tier === SeriesTier.WMC ? 3 : s.tier === SeriesTier.APSC ? 2 : 1,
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

  TEAM_SEEDS.forEach((team, tIdx) => {
    const tierBase = team.tier === SeriesTier.WMC ? 15 : team.tier === SeriesTier.APSC ? 11 : 8;
    const teamOffset = Math.max(-2, Math.min(3, Math.round((5 - (tIdx % 10)) * 0.45)));

    for (let slot = 1; slot <= 2; slot++) {
      const [name, nat, age] = DRIVER_NAMES_POOL[idx];
      const slotMod = slot === 1 ? 1 : 0;
      const base = tierBase + teamOffset + slotMod;
      const variance = (offset: number) => clampAttr(base + ((idx * 7 + offset) % 5) - 2);

      drivers.push({
        id: `drv_${idx + 1}`,
        name,
        shortName: makeShortName(name),
        nationality: nat,
        age,
        teamId: team.id,
        role: slot === 1 ? 'STARTER_1' : 'STARTER_2',
        tierOrigin: team.tier,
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
        potential: clampAttr(base + (age < 24 ? 4 : 1)),
        morale: 75 + ((idx * 3) % 18),
        marketability: Math.min(98, Math.max(25, base * 4 + (idx % 12))),
        salaryPerRace: Math.round((base * 18000 + (team.tier === SeriesTier.WMC ? 120000 : 25000)) / 1000) * 1000,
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
      potential: clampAttr(base + 5),
      morale: 80,
      marketability: 58 + (i % 25),
      salaryPerRace: isPlayerReserve ? 65000 : Math.round((base * 12000) / 1000) * 1000,
      contractRacesLeft: isPlayerReserve ? 10 : 0,
      traits: [TRAITS_POOL[(idx + 2) % TRAITS_POOL.length]],
      seasonPoints: 0,
      careerWins: 0,
      careerPodiums: i % 3,
      scouted: isPlayerReserve || i % 2 === 0,
    });
    idx++;
  }

  return drivers;
}

export function createInitialStaff(playerTeamId: string): StaffMember[] {
  const list: StaffMember[] = [];
  const playerTeam = TEAM_SEEDS.find((t) => t.id === playerTeamId) ?? TEAM_SEEDS[0];
  const pBase = playerTeam.tier === SeriesTier.WMC ? 14 : playerTeam.tier === SeriesTier.APSC ? 11 : 8;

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
    salaryPerRace: pBase * 9500,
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
    salaryPerRace: pBase * 7000,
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
    salaryPerRace: pBase * 6800,
    contractRacesLeft: 10,
    trait: 'Gestione Gomme Morbide',
    scouted: true,
  });

  // 33 Additional Scoutable Staff across all 3 tiers
  for (let i = 3; i < STAFF_NAMES_POOL.length; i++) {
    const [name, nat] = STAFF_NAMES_POOL[i];
    const tierOrigin = i < 14 ? SeriesTier.WMC : i < 25 ? SeriesTier.APSC : SeriesTier.ERS;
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
      salaryPerRace: base * (role === 'CHIEF_ENGINEER' ? 9500 : 7200),
      contractRacesLeft: i % 4 === 0 ? 0 : 6 + (i % 8),
      trait: STAFF_TRAITS[i % STAFF_TRAITS.length],
      scouted: i % 2 === 0,
    });
  }

  return list;
}

export function createInitialParts(baseRating: number): CarPart[] {
  const partMeta: Array<{ type: PartType; label: string; offset: number }> = [
    { type: PartType.MOTORE, label: 'Motore', offset: 2 },
    { type: PartType.CAMBIO, label: 'Cambio', offset: 0 },
    { type: PartType.FRENI, label: 'Freni', offset: -1 },
    { type: PartType.SOSPENSIONI, label: 'Sospensioni', offset: 1 },
    { type: PartType.ALETTONE_ANT, label: 'Alettone Ant.', offset: 0 },
    { type: PartType.ALETTONE_POST, label: 'Alettone Post.', offset: -1 },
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
      reliability: 72,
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
      reliability: 76,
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
  return [
    {
      id: 'fabbrica',
      name: 'Fabbrica',
      level: startLv,
      maxLevel: 5,
      upgradingDaysLeft: 0,
      upkeepPerRace: 45000 * startLv,
      upgradeCosts: [1800000, 3200000, 5200000, 8000000],
      bonusSummary: '+2 slot meccanici e +15% velocità miglioramento pezzi per livello',
      mapCoords: { x: 67, y: 37 },
    },
    {
      id: 'centroDesign',
      name: 'Centro Design',
      level: startLv,
      maxLevel: 5,
      upgradingDaysLeft: 0,
      upkeepPerRace: 40000 * startLv,
      upgradeCosts: [2000000, 3500000, 5500000, 8500000],
      bonusSummary: 'Sblocca progetti avanzati (Lv.2-5) e riduce i giorni di sviluppo',
      mapCoords: { x: 34, y: 63 },
    },
    {
      id: 'galleriaVento',
      name: 'Galleria del Vento',
      level: 1,
      maxLevel: 5,
      upgradingDaysLeft: 0,
      upkeepPerRace: 55000,
      upgradeCosts: [2400000, 4200000, 6800000, 9800000],
      bonusSummary: '+12 prestazioni base su Alettone Ant. e Post. per livello',
      mapCoords: { x: 61, y: 53 },
    },
    {
      id: 'pistaTest',
      name: 'Pista Test',
      level: 1,
      maxLevel: 5,
      upgradingDaysLeft: 0,
      upkeepPerRace: 35000,
      upgradeCosts: [1600000, 2900000, 4600000, 7200000],
      bonusSummary: '+10 prestazioni su Freni e Sospensioni; cresce Forma Piloti',
      mapCoords: { x: 82, y: 69 },
    },
    {
      id: 'simulatore',
      name: 'Simulatore',
      level: 1,
      maxLevel: 5,
      upgradingDaysLeft: 0,
      upkeepPerRace: 30000,
      upgradeCosts: [1400000, 2600000, 4100000, 6400000],
      bonusSummary: '+6% Feeling iniziale assetto in Prove Libere e +1 Feedback',
      mapCoords: { x: 40, y: 31 },
    },
    {
      id: 'centroTelemetria',
      name: 'Centro Telemetria',
      level: 1,
      maxLevel: 5,
      upgradingDaysLeft: 0,
      upkeepPerRace: 32000,
      upgradeCosts: [1500000, 2700000, 4300000, 6700000],
      bonusSummary: '+12 prestazioni su Motore e Cambio e analisi usura gomme',
      mapCoords: { x: 28, y: 42 },
    },
    {
      id: 'centroMedico',
      name: 'Centro Medico',
      level: 1,
      maxLevel: 5,
      upgradingDaysLeft: 0,
      upkeepPerRace: 22000,
      upgradeCosts: [900000, 1700000, 2800000, 4500000],
      bonusSummary: 'Recupero fisico rapido tra i GP e +2 Forma Fisica piloti',
      mapCoords: { x: 50, y: 26 },
    },
    {
      id: 'ospitalita',
      name: 'Ospitalità',
      level: 1,
      maxLevel: 5,
      upgradingDaysLeft: 0,
      upkeepPerRace: 28000,
      upgradeCosts: [1300000, 2500000, 4200000, 6900000],
      bonusSummary: 'Sblocca offerte Sponsor a 4 e 5 stelle ad alto rendimento',
      mapCoords: { x: 23, y: 56 },
    },
    {
      id: 'tourBox',
      name: 'Tour dei Box',
      level: 1,
      maxLevel: 5,
      upgradingDaysLeft: 0,
      upkeepPerRace: 15000,
      upgradeCosts: [800000, 1500000, 2400000, 3800000],
      bonusSummary: 'Genera +€140.000 di ricavi extra garantiti ad ogni weekend di gara',
      mapCoords: { x: 76, y: 43 },
    },
  ];
}

export const SPONSOR_POOL: SponsorOffer[] = [
  // FIXED Sponsors (Slots 0-2)
  { id: 'sp_f1', name: 'Borealis Cloud', tierStars: 1, kind: 'FIXED', fixedPerRace: 160000, bonusAmount: 0, targetPosition: null, racesDuration: 10, minHospitalityLevel: 1 },
  { id: 'sp_f2', name: 'Krono Lubricanti', tierStars: 2, kind: 'FIXED', fixedPerRace: 240000, bonusAmount: 0, targetPosition: null, racesDuration: 10, minHospitalityLevel: 1 },
  { id: 'sp_f3', name: 'Veloce Airlines', tierStars: 2, kind: 'FIXED', fixedPerRace: 275000, bonusAmount: 0, targetPosition: null, racesDuration: 8, minHospitalityLevel: 1 },
  { id: 'sp_f4', name: 'Alps Telecom', tierStars: 3, kind: 'FIXED', fixedPerRace: 390000, bonusAmount: 0, targetPosition: null, racesDuration: 12, minHospitalityLevel: 2 },
  { id: 'sp_f5', name: 'Helios Energy', tierStars: 3, kind: 'FIXED', fixedPerRace: 430000, bonusAmount: 0, targetPosition: null, racesDuration: 10, minHospitalityLevel: 2 },
  { id: 'sp_f6', name: 'Aurelia Orologi', tierStars: 4, kind: 'FIXED', fixedPerRace: 610000, bonusAmount: 0, targetPosition: null, racesDuration: 12, minHospitalityLevel: 3 },
  { id: 'sp_f7', name: 'Apex Finanza Globale', tierStars: 5, kind: 'FIXED', fixedPerRace: 880000, bonusAmount: 0, targetPosition: null, racesDuration: 14, minHospitalityLevel: 4 },
  { id: 'sp_f8', name: 'Titan Carbon Tech', tierStars: 5, kind: 'FIXED', fixedPerRace: 950000, bonusAmount: 0, targetPosition: null, racesDuration: 12, minHospitalityLevel: 5 },

  // BONUS Sponsors (Slots 3-5)
  { id: 'sp_b1', name: 'Solarex Battery', tierStars: 1, kind: 'BONUS', fixedPerRace: 60000, bonusAmount: 240000, targetPosition: 12, racesDuration: 10, minHospitalityLevel: 1 },
  { id: 'sp_b2', name: 'Strada Pneumatici', tierStars: 2, kind: 'BONUS', fixedPerRace: 80000, bonusAmount: 360000, targetPosition: 10, racesDuration: 10, minHospitalityLevel: 1 },
  { id: 'sp_b3', name: 'Nordica Assurance', tierStars: 2, kind: 'BONUS', fixedPerRace: 70000, bonusAmount: 420000, targetPosition: 8, racesDuration: 8, minHospitalityLevel: 1 },
  { id: 'sp_b4', name: 'Vertex Semiconductors', tierStars: 3, kind: 'BONUS', fixedPerRace: 110000, bonusAmount: 650000, targetPosition: 6, racesDuration: 12, minHospitalityLevel: 2 },
  { id: 'sp_b5', name: 'Mirage Bevande', tierStars: 4, kind: 'BONUS', fixedPerRace: 140000, bonusAmount: 980000, targetPosition: 4, racesDuration: 10, minHospitalityLevel: 3 },
  { id: 'sp_b6', name: 'Valhalla Luxury', tierStars: 4, kind: 'BONUS', fixedPerRace: 160000, bonusAmount: 1250000, targetPosition: 3, racesDuration: 12, minHospitalityLevel: 3 },
  { id: 'sp_b7', name: 'Zenith Aerospace', tierStars: 5, kind: 'BONUS', fixedPerRace: 210000, bonusAmount: 1850000, targetPosition: 2, racesDuration: 14, minHospitalityLevel: 4 },
  { id: 'sp_b8', name: 'Imperial Sovereign', tierStars: 5, kind: 'BONUS', fixedPerRace: 250000, bonusAmount: 2400000, targetPosition: 1, racesDuration: 12, minHospitalityLevel: 5 },
];

export const INITIAL_GMA_RULES: GMARule[] = [
  {
    id: 'gma_1',
    title: 'Punto Bonus Giro Veloce',
    description: 'Assegna +1 punto mondiale al pilota che segna il giro più rapido in gara classificandosi nella Top 10.',
    category: 'SPORTIVO',
    status: 'PROPOSED',
    votesFor: 4,
    votesAgainst: 2,
    playerVoted: null,
    targetSeries: 'ALL',
  },
  {
    id: 'gma_2',
    title: 'Griglia Invertita Sprint Top 8',
    description: 'Inverte i primi 8 qualificati sulla griglia di partenza per aumentare i sorpassi nei primi giri.',
    category: 'SPORTIVO',
    status: 'PROPOSED',
    votesFor: 3,
    votesAgainst: 4,
    playerVoted: null,
    targetSeries: SeriesTier.APSC,
  },
  {
    id: 'gma_3',
    title: 'Tetto Costi Sviluppo Componenti (-15%)',
    description: 'Riduce il costo di progettazione di tutti i nuovi componenti in galleria del vento del 15%.',
    category: 'FINANZIARIO',
    status: 'PROPOSED',
    votesFor: 5,
    votesAgainst: 3,
    playerVoted: null,
    targetSeries: 'ALL',
  },
  {
    id: 'gma_4',
    title: 'Rifornimenti Obbligatori ai Box',
    description: 'Reintroduce il rabbocco carburante durante i pit-stop aumentando la varietà strategica.',
    category: 'TECNICO',
    status: 'PROPOSED',
    votesFor: 3,
    votesAgainst: 3,
    playerVoted: null,
    targetSeries: 'ALL',
  },
];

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

  const startingSponsors: ActiveSponsor[] = [
    { slotIndex: 0, offer: SPONSOR_POOL[0], racesRemaining: 6 },
    { slotIndex: 1, offer: SPONSOR_POOL[1], racesRemaining: 8 },
    { slotIndex: 3, offer: SPONSOR_POOL[8], racesRemaining: 7 },
    { slotIndex: 4, offer: SPONSOR_POOL[9], racesRemaining: 9 },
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
      subject: `Benvenuto in ${playerTeam.name}`,
      body: `Il consiglio ha riposto piena fiducia nella tua nomina a Team Principal. Il nostro obiettivo stagionale in ${playerTeam.tier} è chiudere almeno al ${playerTeam.seasonTargetPos}° posto costruttori. Gestisci il budget con lucidità e sviluppa una monoposto competitiva.`,
      day: 1,
      read: false,
      actionLabel: 'Obiettivi & Finanze',
      actionSection: NavSection.FINANCE,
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
      actionLabel: 'Vai a Monoposto',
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
      actionLabel: 'Vedi Calendario',
      actionSection: NavSection.CHAMPIONSHIP,
    },
    {
      id: 'mail_4',
      from: 'Segreteria GMA',
      role: 'Commissione Regolamenti',
      category: 'GMA',
      subject: 'Convocazione Voto GMA: 4 proposte aperte',
      body: `Hai a disposizione ${playerTeam.gmaVotePoints} punti voto GMA per questa stagione. Esprimi la tua preferenza sulle proposte regolamentari attive prima della chiusura delle votazioni.`,
      day: 1,
      read: false,
      actionLabel: 'Apri Votazioni GMA',
      actionSection: NavSection.CHAMPIONSHIP,
    },
  ];

  return {
    version: 1,
    managerName,
    season: 1,
    day: 1,
    currentRoundIndex: 0,
    pendingPreSeasonSetup: false,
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
    parts,
    activeDesignJob: null,
    buildings,
    sponsors: startingSponsors,
    availableSponsors: SPONSOR_POOL,
    inbox,
    gmaRules: INITIAL_GMA_RULES.map((r) => ({ ...r })),
    calendars,
    circuits: CIRCUITS,
    activeRaceWeekend: null,
    lastRaceSummary: null,
  };
}
