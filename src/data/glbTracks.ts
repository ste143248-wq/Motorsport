import { Circuit, SeriesTier } from '../types/game';

export type GlbTrackKey =
  | 'albert_park'
  | 'imola'
  | 'barcelona'
  | 'silverstone'
  | 'hungaroring'
  | 'spa'
  | 'zolder'
  | 'nurburgring'
  | 'motegi'
  | 'monza'
  | 'marina_bay'
  | 'yas_marina'
  | 'bahrain'
  | 'shanghai'
  | 'suzuka';

export interface GlbTrackDefinition {
  key: GlbTrackKey;
  label: string;
  country: string;
  fileName: string;
  localUrl: string;
  directUrl: string;
  proxyUrl: string;
  approxSizeMB: number;
  lengthKm: number;
  /** True when GLB material names clearly identify road/asphalt meshes; false when Sketchfab merged material names */
  hasNamedAsphaltMaterials: boolean;
  /** Extra material/mesh regex overrides if needed */
  preferredRoadMaterialPattern: RegExp;
  excludedRoadMaterialPattern: RegExp;
  /** Default real-world approximate closed centerline [x, z] normalized to [-1, 1] used only as fallback guide when merged materials hide road names */
  guideOutlineXZ: [number, number][];
}

export const GITHUB_RELEASE_API_URL =
  'https://api.github.com/repos/ste143248-wq/Motorsport/releases/tags/v1.0-tracks';

const RELEASE_BASE =
  'https://github.com/ste143248-wq/Motorsport/releases/download/v1.0-tracks/';

export const GLB_TRACKS: Record<GlbTrackKey, GlbTrackDefinition> = {
  albert_park: {
    key: 'albert_park',
    label: 'Albert Park Melbourne',
    country: 'Australia',
    fileName: 'albert_park_circuit_melbourne_2018_layout.glb',
    localUrl: './models/albert_park.glb',
    directUrl: `${RELEASE_BASE}albert_park_circuit_melbourne_2018_layout.glb`,
    proxyUrl: '/api/tracks/albert_park',
    approxSizeMB: 6.02,
    lengthKm: 5.3,
    hasNamedAsphaltMaterials: false,
    preferredRoadMaterialPattern: /(asphalt|asph|road|track|tarmac|pista|spline|surface)/i,
    excludedRoadMaterialPattern: /(pit|oval|paddock|bmx|garage|concrete|rail|grass|wall|tree|fence|bridge|ext|grv|roof|stand|building|water|lake|sign|board|light|kerb|curb)/i,
    guideOutlineXZ: [
      [-0.25, -0.78], [0.22, -0.82], [0.55, -0.62], [0.76, -0.35],
      [0.86, 0.05], [0.74, 0.48], [0.52, 0.72], [0.18, 0.86],
      [-0.22, 0.80], [-0.46, 0.56], [-0.52, 0.25], [-0.74, 0.02],
      [-0.82, -0.32], [-0.60, -0.64],
    ],
  },
  imola: {
    key: 'imola',
    label: 'Autodromo di Imola',
    country: 'Italia',
    fileName: 'imola_circuit_2024_layout.glb',
    localUrl: './models/imola.glb',
    directUrl: `${RELEASE_BASE}imola_circuit_2024_layout.glb`,
    proxyUrl: '/api/tracks/imola',
    approxSizeMB: 7.63,
    lengthKm: 4.91,
    hasNamedAsphaltMaterials: true,
    preferredRoadMaterialPattern: /(^asphalt\.|^asph_old\.|asphalt|tarmac|road|track)/i,
    excludedRoadMaterialPattern: /(pit|bridge|dark|curb|kerb|line|start|grid|wall|grass|tree|fence|prop|sign|board|panel|structure|display|conc)/i,
    guideOutlineXZ: [
      [-0.78, -0.22], [-0.30, -0.38], [0.12, -0.26], [0.50, -0.45],
      [0.84, -0.36], [0.88, -0.05], [0.62, 0.22], [0.28, 0.36],
      [-0.08, 0.28], [-0.42, 0.48], [-0.76, 0.36], [-0.90, 0.08],
    ],
  },
  barcelona: {
    key: 'barcelona',
    label: 'Barcelona-Catalunya',
    country: 'Spagna',
    fileName: 'barcelona-catalunya_grand_prix_2023_layout.glb',
    localUrl: './models/barcelona.glb',
    directUrl: `${RELEASE_BASE}barcelona-catalunya_grand_prix_2023_layout.glb`,
    proxyUrl: '/api/tracks/barcelona',
    approxSizeMB: 8.93,
    lengthKm: 4.66,
    hasNamedAsphaltMaterials: false,
    preferredRoadMaterialPattern: /(asphalt|asph|road|track|tarmac|pista|spline|surface)/i,
    excludedRoadMaterialPattern: /(pit|oval|paddock|bmx|garage|concrete|rail|grass|wall|tree|fence|bridge|ext|grv|roof|stand|building|sign|board|light|kerb|curb)/i,
    guideOutlineXZ: [
      [-0.70, 0.32], [-0.15, 0.34], [0.45, 0.32], [0.82, 0.10],
      [0.86, -0.28], [0.54, -0.58], [0.10, -0.48], [-0.28, -0.68],
      [-0.76, -0.54], [-0.88, -0.18], [-0.52, -0.06], [-0.82, 0.18],
    ],
  },
  silverstone: {
    key: 'silverstone',
    label: 'Silverstone Circuit',
    country: 'Regno Unito',
    fileName: 'silverstone_circuit_2024_layout.glb',
    localUrl: './models/silverstone.glb',
    directUrl: `${RELEASE_BASE}silverstone_circuit_2024_layout.glb`,
    proxyUrl: '/api/tracks/silverstone',
    approxSizeMB: 8.94,
    lengthKm: 5.89,
    hasNamedAsphaltMaterials: true,
    preferredRoadMaterialPattern: /(^asphalt\.|asphalt|tarmac|road|track)/i,
    excludedRoadMaterialPattern: /(pit|curb|kerb|line|wall|grass|tree|fence|building|stand|roof|bridge)/i,
    guideOutlineXZ: [
      [-0.25, 0.72], [0.22, 0.78], [0.56, 0.44], [0.68, -0.12],
      [0.52, -0.68], [0.16, -0.82], [-0.18, -0.58], [-0.46, -0.78],
      [-0.72, -0.42], [-0.58, 0.08], [-0.36, 0.28], [-0.62, 0.56],
    ],
  },
  hungaroring: {
    key: 'hungaroring',
    label: 'Hungaroring Budapest',
    country: 'Ungheria',
    fileName: 'hungaroring_2020_layout.glb',
    localUrl: './models/hungaroring.glb',
    directUrl: `${RELEASE_BASE}hungaroring_2020_layout.glb`,
    proxyUrl: '/api/tracks/hungaroring',
    approxSizeMB: 5.57,
    lengthKm: 4.38,
    hasNamedAsphaltMaterials: false,
    preferredRoadMaterialPattern: /(asphalt|asph|road|track|tarmac|pista|spline|surface)/i,
    excludedRoadMaterialPattern: /(pit|oval|paddock|bmx|garage|concrete|rail|grass|wall|tree|fence|bridge|ext|grv|roof|stand|building|sign|board|light|kerb|curb)/i,
    guideOutlineXZ: [
      [-0.18, 0.80], [0.36, 0.84], [0.68, 0.54], [0.54, 0.12],
      [0.24, -0.08], [0.46, -0.42], [0.32, -0.78], [-0.08, -0.84],
      [-0.42, -0.56], [-0.68, -0.18], [-0.52, 0.28], [-0.36, 0.62],
    ],
  },
  spa: {
    key: 'spa',
    label: 'Spa-Francorchamps',
    country: 'Belgio',
    fileName: 'circuit_de_spa-francorchamps_2022_layout.glb',
    localUrl: './models/spa.glb',
    directUrl: `${RELEASE_BASE}circuit_de_spa-francorchamps_2022_layout.glb`,
    proxyUrl: '/api/tracks/spa',
    approxSizeMB: 7.2,
    lengthKm: 7.0,
    hasNamedAsphaltMaterials: true,
    preferredRoadMaterialPattern: /(asph_new|asph_patch|asphalt|tarmac|road)/i,
    excludedRoadMaterialPattern: /(pit|ext|grv|kerb|curb|line|tree|gstand|light|emissive|wall|fence|grass|bridge)/i,
    guideOutlineXZ: [
      [-0.36, -0.68], [-0.48, -0.22], [-0.18, 0.12], [-0.06, 0.56],
      [0.24, 0.84], [0.58, 0.72], [0.48, 0.24], [0.22, -0.08],
      [0.52, -0.34], [0.42, -0.78], [0.06, -0.88], [-0.18, -0.72],
    ],
  },
  zolder: {
    key: 'zolder',
    label: 'Circuit Zolder',
    country: 'Belgio',
    fileName: 'circuit_zolder.glb',
    localUrl: './models/zolder.glb',
    directUrl: `${RELEASE_BASE}circuit_zolder.glb`,
    proxyUrl: '/api/tracks/zolder',
    approxSizeMB: 13.21,
    lengthKm: 4.01,
    hasNamedAsphaltMaterials: true,
    preferredRoadMaterialPattern: /(^asphalt\.|asphalt_patch|asphalt|tarmac|road)/i,
    excludedRoadMaterialPattern: /(pit|bmx|paddock|kerb|curb|line|fence|light|glow|hospitality|strecha|wall|grass|tree)/i,
    guideOutlineXZ: [
      [-0.74, 0.22], [-0.28, 0.24], [0.26, 0.12], [0.70, 0.26],
      [0.86, -0.06], [0.62, -0.36], [0.20, -0.28], [-0.18, -0.46],
      [-0.64, -0.48], [-0.88, -0.18],
    ],
  },
  nurburgring: {
    key: 'nurburgring',
    label: 'Nürburgring GP',
    country: 'Germania',
    fileName: 'nurburgring_gp_2022_layout.glb',
    localUrl: './models/nurburgring.glb',
    directUrl: `${RELEASE_BASE}nurburgring_gp_2022_layout.glb`,
    proxyUrl: '/api/tracks/nurburgring',
    approxSizeMB: 9.03,
    lengthKm: 5.15,
    hasNamedAsphaltMaterials: true,
    preferredRoadMaterialPattern: /(asph\.003|asph_new|asph_mid|asphalt|tarmac|road)/i,
    excludedRoadMaterialPattern: /(pit|curb|kerb|line|wall|grass|tree|fence|bridge|building|stand)/i,
    guideOutlineXZ: [
      [-0.64, 0.56], [-0.14, 0.68], [0.36, 0.64], [0.68, 0.34],
      [0.64, -0.18], [0.34, -0.62], [-0.18, -0.78], [-0.58, -0.46],
      [-0.36, -0.08], [-0.72, 0.14],
    ],
  },
  motegi: {
    key: 'motegi',
    label: 'Mobility Resort Motegi',
    country: 'Giappone',
    fileName: 'mobility_resort_motegi_twin_ring.glb',
    localUrl: './models/motegi.glb',
    directUrl: `${RELEASE_BASE}mobility_resort_motegi_twin_ring.glb`,
    proxyUrl: '/api/tracks/motegi',
    approxSizeMB: 1.79,
    lengthKm: 4.8,
    hasNamedAsphaltMaterials: true,
    preferredRoadMaterialPattern: /(^road\.|^road2\.)/i,
    excludedRoadMaterialPattern: /(oval|pit|paddock|garage|po1|po2|grid|sfline|grs|rail|concrete)/i,
    guideOutlineXZ: [
      [-0.68, 0.44], [-0.14, 0.56], [0.46, 0.48], [0.78, 0.12],
      [0.64, -0.34], [0.22, -0.62], [-0.28, -0.52], [-0.72, -0.26],
      [-0.82, 0.12],
    ],
  },
  monza: {
    key: 'monza',
    label: 'Autodromo Nazionale Monza',
    country: 'Italia',
    fileName: 'autodromo_nazionale_monza_circuit_2020_layout.glb',
    localUrl: './models/monza.glb',
    directUrl: `${RELEASE_BASE}autodromo_nazionale_monza_circuit_2020_layout.glb`,
    proxyUrl: '/api/tracks/monza',
    approxSizeMB: 6.97,
    lengthKm: 5.79,
    hasNamedAsphaltMaterials: true,
    // Note: author spelled asphalt as "apsh-shader-norm.005" / "apsh-shader-scuro.005" / "apsh-shader2.005"
    preferredRoadMaterialPattern: /(apsh-shader|asphalt|asph|road|track)/i,
    excludedRoadMaterialPattern: /(pit|curb|kerb|line|grass|sand|tree|wall|fence|bridge|gstand|box|shadow|groove|paddk)/i,
    guideOutlineXZ: [
      [-0.75, 0.25], [-0.15, 0.26], [0.48, 0.24], [0.80, 0.08],
      [0.72, -0.26], [0.35, -0.34], [-0.08, -0.18], [-0.46, -0.28],
      [-0.82, -0.12], [-0.88, 0.10],
    ],
  },
  marina_bay: {
    key: 'marina_bay',
    label: 'Marina Bay Street Circuit',
    country: 'Singapore',
    fileName: 'marina_bay_street_circuit.glb',
    localUrl: './models/marina_bay.glb',
    directUrl: `${RELEASE_BASE}marina_bay_street_circuit.glb`,
    proxyUrl: '/api/tracks/marina_bay',
    approxSizeMB: 4.66,
    lengthKm: 4.94,
    hasNamedAsphaltMaterials: false,
    preferredRoadMaterialPattern: /(asphalt|asph|road|track|tarmac|pista|spline|surface)/i,
    excludedRoadMaterialPattern: /(pit|paddock|garage|concrete|rail|grass|wall|tree|fence|bridge|roof|stand|building|water|light|kerb|curb)/i,
    guideOutlineXZ: [
      [-0.72, 0.18], [-0.36, 0.28], [-0.06, 0.12], [0.24, 0.42],
      [0.62, 0.34], [0.82, -0.02], [0.64, -0.38], [0.22, -0.26],
      [-0.12, -0.52], [-0.56, -0.44], [-0.82, -0.14],
    ],
  },
  yas_marina: {
    key: 'yas_marina',
    label: 'Yas Marina Circuit',
    country: 'EAU',
    fileName: 'yas_marina_circuit_abu_dhabi_2021_layout.glb',
    localUrl: './models/yas_marina.glb',
    directUrl: `${RELEASE_BASE}yas_marina_circuit_abu_dhabi_2021_layout.glb`,
    proxyUrl: '/api/tracks/yas_marina',
    approxSizeMB: 5.36,
    lengthKm: 5.28,
    hasNamedAsphaltMaterials: false,
    preferredRoadMaterialPattern: /(asphalt|asph|road|track|tarmac|pista|spline|surface)/i,
    excludedRoadMaterialPattern: /(pit|paddock|garage|tent|rail|grass|wall|tree|fence|bridge|roof|stand|building|water|light|kerb|curb)/i,
    guideOutlineXZ: [
      [-0.72, 0.32], [-0.28, 0.42], [0.34, 0.38], [0.76, 0.16],
      [0.84, -0.22], [0.46, -0.56], [0.02, -0.42], [-0.34, -0.62],
      [-0.76, -0.38], [-0.86, -0.02],
    ],
  },
  bahrain: {
    key: 'bahrain',
    label: 'Bahrain International Circuit',
    country: 'Bahrain',
    fileName: 'bahrain_international_circuit.glb',
    localUrl: './models/bahrain.glb',
    directUrl: `${RELEASE_BASE}bahrain_international_circuit.glb`,
    proxyUrl: '/api/tracks/bahrain',
    approxSizeMB: 5.06,
    lengthKm: 5.41,
    hasNamedAsphaltMaterials: false,
    preferredRoadMaterialPattern: /(asphalt|asph|road|track|tarmac|pista|spline|surface)/i,
    excludedRoadMaterialPattern: /(pit|paddock|garage|rail|grass|sand|wall|tree|fence|bridge|roof|stand|building|light|kerb|curb)/i,
    guideOutlineXZ: [
      [-0.68, 0.46], [-0.10, 0.50], [0.54, 0.46], [0.80, 0.18],
      [0.48, -0.10], [0.68, -0.42], [0.24, -0.64], [-0.22, -0.44],
      [-0.58, -0.58], [-0.82, -0.22], [-0.42, 0.08], [-0.74, 0.24],
    ],
  },
  shanghai: {
    key: 'shanghai',
    label: 'Shanghai International Circuit',
    country: 'Cina',
    fileName: 'shanghai_international_circuit_2018_layout.glb',
    localUrl: './models/shanghai.glb',
    directUrl: `${RELEASE_BASE}shanghai_international_circuit_2018_layout.glb`,
    proxyUrl: '/api/tracks/shanghai',
    approxSizeMB: 5.2,
    lengthKm: 5.45,
    hasNamedAsphaltMaterials: false,
    preferredRoadMaterialPattern: /(asphalt|asph|road|track|tarmac|pista|spline|surface)/i,
    excludedRoadMaterialPattern: /(pit|paddock|garage|advert|rail|grass|wall|tree|fence|bridge|roof|stand|building|light|kerb|curb)/i,
    guideOutlineXZ: [
      [-0.78, 0.28], [-0.24, 0.30], [0.42, 0.28], [0.82, 0.14],
      [0.86, -0.20], [0.58, -0.48], [0.28, -0.26], [-0.08, -0.56],
      [-0.46, -0.34], [-0.72, -0.52], [-0.88, -0.14], [-0.62, 0.06],
    ],
  },
  suzuka: {
    key: 'suzuka',
    label: 'Suzuka International Circuit',
    country: 'Giappone',
    fileName: 'suzuka_circuit_2001_layout.glb',
    localUrl: './models/suzuka.glb',
    directUrl: `${RELEASE_BASE}suzuka_circuit_2001_layout.glb`,
    proxyUrl: '/api/tracks/suzuka',
    approxSizeMB: 3.3,
    lengthKm: 5.81,
    hasNamedAsphaltMaterials: false,
    preferredRoadMaterialPattern: /(asphalt|asph|road|track|tarmac|pista|spline|surface)/i,
    excludedRoadMaterialPattern: /(pit|paddock|garage|rail|grass|wall|tree|fence|bridge|roof|stand|building|light|kerb|curb)/i,
    guideOutlineXZ: [
      [-0.64, 0.48], [-0.10, 0.56], [0.36, 0.42], [0.56, 0.12],
      [0.78, -0.24], [0.52, -0.58], [0.12, -0.36], [-0.12, 0.04],
      [-0.42, -0.48], [-0.78, -0.28], [-0.84, 0.18],
    ],
  },
};

export const GLB_TRACK_ORDER: GlbTrackKey[] = [
  'albert_park',
  'imola',
  'barcelona',
  'silverstone',
  'hungaroring',
  'spa',
  'zolder',
  'nurburgring',
  'motegi',
  'monza',
  'marina_bay',
  'yas_marina',
  'bahrain',
  'shanghai',
  'suzuka',
];

// Tailored 1:1 mappings per tier so ALL 15 official .glb tracks appear naturally across WMC, APSC, and ERS in Season 1!
const WMC_CIRCUIT_MAP: Record<string, GlbTrackKey> = {
  monza: 'monza',
  silverstone: 'silverstone',
  barcelona: 'barcelona',
  spa: 'spa',
  singapore: 'marina_bay',
  suzuka: 'suzuka',
  interlagos: 'shanghai',
  mugello: 'imola',
  doha: 'bahrain',
  vancouver: 'hungaroring',
  blacksea: 'albert_park',
  dubai: 'yas_marina',
};

const APSC_CIRCUIT_MAP: Record<string, GlbTrackKey> = {
  suzuka: 'motegi',
  singapore: 'marina_bay',
  doha: 'bahrain',
  vancouver: 'zolder',
  dubai: 'yas_marina',
  barcelona: 'barcelona',
  interlagos: 'shanghai',
  mugello: 'nurburgring',
  monza: 'imola',
  silverstone: 'silverstone',
};

const ERS_CIRCUIT_MAP: Record<string, GlbTrackKey> = {
  monza: 'imola',
  barcelona: 'barcelona',
  silverstone: 'silverstone',
  spa: 'spa',
  mugello: 'nurburgring',
  interlagos: 'hungaroring',
  blacksea: 'zolder',
  vancouver: 'albert_park',
};

/**
 * Maps every GP across ERS, APSC, and WMC calendars to one of the 15 official real .glb circuits.
 * On season > 1, extra variety rotates smoothly across all 15 tracks.
 */
export function getGlbTrackForCircuit(
  circuit: Circuit,
  roundIndex = 0,
  season = 1,
  tier?: SeriesTier
): GlbTrackDefinition {
  const tierMap =
    tier === SeriesTier.ERS
      ? ERS_CIRCUIT_MAP
      : tier === SeriesTier.APSC
        ? APSC_CIRCUIT_MAP
        : WMC_CIRCUIT_MAP;

  const mapped = tierMap[circuit.id] ?? WMC_CIRCUIT_MAP[circuit.id];
  if (mapped && season <= 1) {
    return GLB_TRACKS[mapped];
  }
  if (mapped) {
    // Keep iconic home circuits locked even in later seasons while gently rotating secondary slots
    const lockedIcons: GlbTrackKey[] = ['monza', 'silverstone', 'spa', 'suzuka', 'marina_bay', 'yas_marina', 'bahrain'];
    if (lockedIcons.includes(mapped)) {
      return GLB_TRACKS[mapped];
    }
  }
  const rotatedIdx = Math.abs(roundIndex + (season - 1) * 3) % GLB_TRACK_ORDER.length;
  return GLB_TRACKS[GLB_TRACK_ORDER[rotatedIdx]];
}
