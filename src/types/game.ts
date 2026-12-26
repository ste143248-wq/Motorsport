export enum SeriesTier {
  WMC = 'WMC',
  APSC = 'APSC',
  ERS = 'ERS',
}

export enum NavSection {
  HOME = 'HOME',
  INBOX = 'INBOX',
  CAR = 'CAR',
  HQ = 'HQ',
  TEAM = 'TEAM',
  DRIVERS = 'DRIVERS',
  STAFF = 'STAFF',
  PITCREW = 'PITCREW',
  SCOUTING = 'SCOUTING',
  FINANCE = 'FINANCE',
  SPONSORS = 'SPONSORS',
  STANDINGS = 'STANDINGS',
  CALENDAR = 'CALENDAR',
  GMA = 'GMA',
  CHAMPIONSHIP = 'CHAMPIONSHIP',
  EDITOR = 'EDITOR',
}

export enum PartType {
  MOTORE = 'motore',
  CAMBIO = 'cambio',
  FRENI = 'freni',
  SOSPENSIONI = 'sospensioni',
  ALETTONE_ANT = 'alettoneAnt',
  ALETTONE_POST = 'alettonePost',
}

export enum TireCompound {
  SOFT = 'SOFT',
  MEDIUM = 'MEDIUM',
  HARD = 'HARD',
  INTERMEDIATE = 'INTERMEDIATE',
  WET = 'WET',
}

export enum LiveryPattern {
  STRIPES = 'STRIPES',
  DIAGONAL = 'DIAGONAL',
  ARROW = 'ARROW',
  CHEVRON = 'CHEVRON',
  CARBON_FADE = 'CARBON_FADE',
}

export enum WeatherCondition {
  DRY = 'DRY',
  CLOUDY = 'CLOUDY',
  LIGHT_RAIN = 'LIGHT_RAIN',
  HEAVY_RAIN = 'HEAVY_RAIN',
  NIGHT_DRY = 'NIGHT_DRY',
}

export interface DriverAttributes {
  frenata: number;
  curva: number;
  rettilineo: number;
  sorpasso: number;
  difesa: number;
  costanza: number;
  adattabilita: number;
  formaFisica: number;
  feedback: number;
}

export interface Driver {
  id: string;
  name: string;
  shortName: string;
  nationality: string;
  age: number;
  teamId: string | null;
  role: 'STARTER_1' | 'STARTER_2' | 'RESERVE' | 'FREE_AGENT';
  tierOrigin: SeriesTier;
  attributes: DriverAttributes;
  potential: number;
  morale: number;
  marketability: number;
  salaryPerRace: number;
  contractRacesLeft: number;
  traits: string[];
  seasonPoints: number;
  careerWins: number;
  careerPodiums: number;
  scouted: boolean;
  raceNumber?: number;
  injuredRacesLeft?: number;
  injuryReason?: string;
  emergencySubstitute?: boolean;
}

export interface ScoutingMission {
  id: string;
  targetKind: 'DRIVER' | 'STAFF';
  targetId: string;
  daysTotal: number;
  daysLeft: number;
  queuedAtDay: number;
}

export type StaffRole = 'CHIEF_ENGINEER' | 'RACE_ENGINEER';

export interface StaffMember {
  id: string;
  name: string;
  nationality: string;
  age: number;
  role: StaffRole;
  teamId: string | null;
  assignedDriverSlot: 1 | 2 | null;
  tierOrigin: SeriesTier;
  skillDesign: number; // 1-20
  skillReliability: number; // 1-20
  skillStrategy: number; // 1-20
  skillSetup: number; // 1-20
  salaryPerRace: number;
  contractRacesLeft: number;
  trait: string;
  scouted: boolean;
}

export type PitRoleId =
  | 'TIRE_FL'
  | 'TIRE_FR'
  | 'TIRE_RL'
  | 'TIRE_RR'
  | 'JACK_FRONT'
  | 'JACK_REAR'
  | 'REPAIR_1'
  | 'REPAIR_2';

export interface PitCrewMember {
  id: string;
  name: string;
  role: PitRoleId | 'RESERVE';
  speed: number; // 1-20
  consistency: number; // 1-20
  stamina: number; // 0-100
  specialty: 'Gomme' | 'Cric Ant.' | 'Cric Post.' | 'Riparazioni';
}

export interface PitCrewConfig {
  speedRating: number; // 1-100
  consistencyRating: number; // 1-100
  strategyMode: 'PRUDENTE' | 'BILANCIATO' | 'AGGRESSIVO';
  stamina: number; // 0-100
  trainingFocus: 'VELOCITA' | 'AFFIDABILITA' | 'RIPOSO';
}

export type PartGrade = 'NORMALE' | 'BUONO' | 'OTTIMO' | 'EPICO' | 'LEGGENDARIO';

export interface CarPart {
  id: string;
  type: PartType;
  name: string;
  specLevel: 1 | 2 | 3 | 4 | 5;
  grade?: PartGrade;
  performance: number; // current
  maxPerformance: number; // upgrade cap
  reliability: number; // 0-100
  isIllegal: boolean;
  illegalRisk: number; // 0-100 chance of caught if equipped
  equippedOn: 1 | 2 | null; // driver 1 or driver 2
  upgradeTarget: 'PERFORMANCE' | 'RELIABILITY' | 'BOTH' | null;
  assignedMechanics: number;
}

export interface PartDesignJob {
  id: string;
  type: PartType;
  specLevel: 1 | 2 | 3 | 4 | 5;
  grade?: PartGrade;
  targetPerformance: number;
  targetMaxPerformance: number;
  targetReliability: number;
  isIllegal: boolean;
  illegalRisk: number;
  daysTotal: number;
  daysLeft: number;
  cost: number;
}

export type HQBuildingId =
  | 'fabbrica'
  | 'centroDesign'
  | 'galleriaVento'
  | 'pistaTest'
  | 'simulatore'
  | 'centroTelemetria'
  | 'centroMedico'
  | 'ospitalita'
  | 'tourBox'
  | 'centroScouting';

export interface HQBuilding {
  id: HQBuildingId;
  name: string;
  level: number; // 1-5
  maxLevel: 5;
  upgradingDaysLeft: number;
  upkeepPerRace: number;
  upgradeCosts: [number, number, number, number]; // cost to Lv 2, 3, 4, 5
  bonusSummary: string;
  mapCoords: { x: number; y: number }; // % on hq-campus.webp
}

export interface SponsorOffer {
  id: string;
  name: string;
  tierStars: 1 | 2 | 3 | 4 | 5;
  kind: 'FIXED' | 'BONUS';
  fixedPerRace: number;
  upfrontBonus?: number;
  bonusAmount: number;
  targetPosition: number | null; // e.g., <= 10, <= 5, <= 3, 1
  objectiveType?: 'RACE_POS' | 'QUALI_POS' | 'BOTH_POINTS';
  objectiveLabel?: string;
  racesDuration: number;
  minHospitalityLevel: number;
  minMarketability?: number;
}

export interface ActiveSponsor {
  slotIndex: number; // 0-2 FIXED, 3-5 BONUS
  offer: SponsorOffer;
  racesRemaining: number;
}

export interface LiveryConfig {
  pattern: LiveryPattern;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
}

export interface Team {
  id: string;
  name: string;
  shortCode: string;
  tier: SeriesTier;
  livery: LiveryConfig;
  budget: number;
  chairmanConfidence: number; // 0-100
  seasonTargetPos: number; // e.g., 1, 3, 6
  gmaVotePoints: number;
  carBaseStats: Record<PartType, number>; // for AI teams or quick rating
  seasonPoints: number;
  hqLevelAvg: number;
}

export interface Circuit {
  id: string;
  name: string;
  country: string;
  laps: number;
  lengthKm: number;
  isNight: boolean;
  rainChance: number; // 0-100
  keyStats: {
    motore: number; // 1-5
    aerodinamica: number; // 1-5
    freni: number; // 1-5
    usuraGomme: number; // 1-5
  };
  splinePoints: [number, number, number][]; // 3D closed track control points
  pitSplinePoints?: [number, number, number][]; // 3D pit lane polyline matching painted pit road
  mapTexture?: string; // /images/circuit-*.webp
  mapTheme?: 'HARBOUR' | 'PARK' | 'NIGHT' | 'DESERT' | 'SUNSET';
  carScale?: number;
}

export interface MailMessage {
  id: string;
  from: string;
  role: string;
  category: 'INGEGNERIA' | 'PILOTI' | 'SPONSOR' | 'PRESIDENTE' | 'GMA' | 'METEO';
  subject: string;
  body: string;
  day: number;
  read: boolean;
  actionLabel?: string;
  actionSection?: NavSection;
  requiresAction?: boolean;
  actionTaken?: boolean;
  actionKind?: 'SEASON_OBJECTIVE' | 'GMA_VOTE' | 'DILEMMA';
  decisionChoices?: Array<{
    id: string;
    label: string;
    description?: string;
  }>;
  resolvedChoiceLabel?: string;
}

export type FuelRule = 'BANNED' | 'TANK_80' | 'TANK_50';
export type PointsSystem = 'TOP10_STD' | 'TOP8_CLASSIC' | 'ALL_20';
export type GridFormat = 'CLASSIC_QUALI' | 'REVERSE_TOP10' | 'REVERSE_FULL';
export type TireRule = 'FREE' | 'MANDATORY_TWO_DRY' | 'TOP10_QUALI_TIRE';
export type SafetyRule = 'VSC_AND_SC' | 'SC_ONLY';
export type SpecPartType = PartType.FRENI | PartType.SOSPENSIONI | PartType.CAMBIO;

export interface TierRegulations {
  fuelRule: FuelRule;
  pointsSystem: PointsSystem;
  doublePointsFinale: boolean;
  polePositionBonus: boolean;
  fastestLapBonus: boolean;
  gridFormat: GridFormat;
  tireRule: TireRule;
  specParts: SpecPartType[];
  specPartValues?: Partial<Record<SpecPartType, number>>; // canonical rating 0-100 scale
  safetyRule: SafetyRule;
  ersAllowed: boolean;
}

export type RegulationPatchKey =
  | 'FUEL_BANNED'
  | 'FUEL_80'
  | 'FUEL_50'
  | 'POINTS_TOP10_STD'
  | 'POINTS_TOP8_CLASSIC'
  | 'POINTS_ALL_20'
  | 'MOD_DOUBLE_FINALE_ON'
  | 'MOD_DOUBLE_FINALE_OFF'
  | 'MOD_POLE_BONUS_ON'
  | 'MOD_POLE_BONUS_OFF'
  | 'MOD_FASTEST_LAP_ON'
  | 'MOD_FASTEST_LAP_OFF'
  | 'GRID_CLASSIC'
  | 'GRID_REVERSE_TOP10'
  | 'GRID_REVERSE_FULL'
  | 'TIRE_FREE'
  | 'TIRE_TWO_DRY'
  | 'TIRE_TOP10_QUALI'
  | 'SPEC_FRENI_ON'
  | 'SPEC_FRENI_OFF'
  | 'SPEC_SOSPENSIONI_ON'
  | 'SPEC_SOSPENSIONI_OFF'
  | 'SPEC_CAMBIO_ON'
  | 'SPEC_CAMBIO_OFF'
  | 'SAFETY_VSC_SC'
  | 'SAFETY_SC_ONLY'
  | 'ERS_ALLOWED'
  | 'ERS_BANNED';

export interface GmaAiVoteEntry {
  teamId: string;
  shortCode: string;
  teamName: string;
  leaning: 'FOR' | 'AGAINST';
}

export interface GMARule {
  id: string;
  title: string;
  description: string;
  category: 'SPORTIVO' | 'TECNICO' | 'FINANZIARIO';
  status: 'PROPOSED' | 'PASSED' | 'REJECTED';
  votesFor: number;
  votesAgainst: number;
  playerVoted: 'FOR' | 'AGAINST' | 'ABSTAIN' | null;
  targetSeries: SeriesTier | 'ALL';
  ruleKey?:
    | 'FASTEST_LAP'
    | 'REVERSE_GRID_TOP_8'
    | 'DESIGN_COST_CAP'
    | 'REFUELING_ALLOWED'
    | 'DOUBLE_POINTS_FINALE'
    | 'TYRE_WARMUP_BAN';
  regulationAction?: RegulationPatchKey;
  aiVotes?: GmaAiVoteEntry[];
  proposedByPlayer?: boolean;
  effectiveTiming?: 'IMMEDIATE' | 'NEXT_SEASON';
  scheduledRound?: number;
}

export interface CarSetup {
  downforce: number; // 0-100
  gearRatio: number; // 0-100
  suspension: number; // 0-100
}

export interface RaceWeekendSetupState {
  circuitId: string;
  forecast: WeatherCondition[];
  practiceDone: boolean;
  qualifyingDone: boolean;
  driver1Setup: CarSetup;
  driver2Setup: CarSetup;
  driver1Ideal: CarSetup;
  driver2Ideal: CarSetup;
  driver1Knowledge: number; // 0-100% feeling
  driver2Knowledge: number; // 0-100% feeling
  driver1FeedbackText: string;
  driver2FeedbackText: string;
  gridOrder: string[]; // array of driver IDs (20 drivers)
  qualifyingTimes: Record<string, number>;
  qualifyingTireByDriver?: Record<string, TireCompound>;
  poleDriverId?: string | null;
  slot1DriverId?: string;
  slot2DriverId?: string;
  practiceReserveDriverId?: string | null;
}

export interface RaceCarTelemetry {
  driverId: string;
  driverName: string;
  shortName: string;
  teamId: string;
  teamName: string;
  teamShortCode: string;
  livery: LiveryConfig;
  isPlayer: boolean;
  playerSlot: 1 | 2 | null;
  position: number;
  lap: number;
  trackProgress: number; // 0..1 around spline
  smoothLateral?: number; // smoothly interpolated lateral offset in meters
  currentSpeed?: number; // smoothly interpolated continuous speed in m/s
  brakePoint?: number; // personal braking trigger threshold in curvature rad
  accelCurve?: number; // personal acceleration responsiveness multiplier
  gapSeconds?: number; // real on-track time gap to leader in seconds
  speedKmh: number;
  totalTimeSec: number;
  lastLapSec: number;
  bestLapSec: number;
  compound: TireCompound;
  tireWear: number; // 100 = fresh, 0 = destroyed
  tireTemp: number; // C
  fuelLaps: number;
  carCondition: number; // 0-100%
  paceMode: 'CONSERVATIVO' | 'NEUTRO' | 'SPINGI' | 'ATTACCO';
  engineMode: 'RISPARMIO' | 'NORMALE' | 'SORPASSO';
  inPitLane: boolean;
  pitPhase: 'NONE' | 'ENTERING' | 'STOPPED' | 'EXITING';
  pitTimerSec: number;
  pitRequested: boolean;
  nextCompound: TireCompound;
  nextFuelLaps: number;
  repairInPit: boolean;
  pitStopsCount: number;
  lastPitStopDurationSec?: number;
  lastPitStopError?: string | null;
  lastPitStopAtRaceSec?: number;
  retired: boolean;
  retireReason?: string;
  partHealth?: Record<PartType, number>;
  initialPartHealth?: Record<PartType, number>;
  frontWingDamaged?: boolean;
  hasCriticalPart?: boolean;
  criticalPartWarning?: string | null;
  incidentReason?: 'WING_DAMAGE' | 'CRASH' | 'MECHANICAL' | null;
  qualifyingBestSec?: number;
  eliminatedInStage?: 'Q1' | 'Q2' | null;
  onOutLap?: boolean;
  stintLapsDone?: number;
  targetRunLaps?: number;
  finishedFlagLap?: boolean;
  usedDryCompounds?: TireCompound[];
  ersCharge?: number; // 0-100%
  ersBoostActive?: boolean;
  outOfFuelLimp?: boolean;
  penaltySec?: number;
  penaltyReason?: string | null;
  qualifyingStartLockedCompound?: TireCompound | null;
  launchReactionDelaySec?: number;
  qualifyingBestCompound?: TireCompound;
  pitCompoundsHistory?: TireCompound[];
}

export interface ChassisProfile {
  tyreWear: number; // 1-5 stars
  fuelEfficiency: number; // 1-5 stars
  improvability: number; // 1-5 stars
  repairability: number; // 1-5 stars
}

export interface LastSeasonSummary {
  finishedSeason: number;
  previousTier: SeriesTier;
  newTier: SeriesTier;
  standingPos: number;
  points: number;
  seasonBonus: number;
  promoted: boolean;
  relegated: boolean;
}

export interface FinancialLedger {
  income: {
    chairmanBudget: number;
    sponsorUpfront: number;
    sponsorFixed: number;
    sponsorBonus: number;
    tourBox: number;
    prizesAndTv: number;
  };
  expenses: {
    chassisCost: number;
    driverWages: number;
    staffAndCrewWages: number;
    hqUpkeep: number;
    raceTravel: number;
    partDesign: number;
    hqUpgrade: number;
  };
}

export interface CareerState {
  version: number;
  managerName: string;
  season: number;
  day: number;
  currentRoundIndex: number; // index into current tier's calendar
  pendingPreSeasonSetup?: boolean;
  seasonObjectiveConfirmed?: boolean;
  seasonBudgetClaimed?: boolean;
  playerTeamId: string;
  teams: Team[];
  drivers: Driver[];
  staff: StaffMember[];
  pitCrew: PitCrewConfig;
  pitCrewRoster?: PitCrewMember[];
  parts: CarPart[];
  activeDesignJob: PartDesignJob | null;
  buildings: HQBuilding[];
  sponsors: ActiveSponsor[];
  availableSponsors: SponsorOffer[];
  inbox: MailMessage[];
  gmaRules: GMARule[];
  regulationsByTier?: Record<SeriesTier, TierRegulations>;
  calendars: Record<SeriesTier, string[]>; // circuit IDs
  circuits: Circuit[];
  activeRaceWeekend: RaceWeekendSetupState | null;
  scoutingQueue?: ScoutingMission[];
  chassis?: ChassisProfile;
  factoryReliabilityPriority?: 0 | 25 | 50 | 75 | 100;
  lastSeasonSummary?: LastSeasonSummary | null;
  seasonLedger?: FinancialLedger;
  lastRaceLedger?: FinancialLedger | null;
  lastRaceSummary: {
    circuitName: string;
    p1Name: string;
    p2Name: string;
    winnerName: string;
    totalIncome: number;
    totalExpenses: number;
  } | null;
}
