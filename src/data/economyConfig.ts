import { FinancialLedger, SeriesTier, SponsorOffer } from '../types/game';

export interface CategoryPerfRange {
  minRating: number; // carBaseStats scale (0..100)
  maxRating: number; // carBaseStats scale (0..100)
  minPt: number; // parts.performance scale (0..1000)
  maxPt: number; // parts.performance scale (0..1000)
}

export const CATEGORY_PERF_RANGES: Record<SeriesTier, CategoryPerfRange> = {
  [SeriesTier.ERS]: { minRating: 26, maxRating: 44, minPt: 260, maxPt: 440 },
  [SeriesTier.APSC]: { minRating: 42, maxRating: 62, minPt: 420, maxPt: 620 },
  [SeriesTier.WMC]: { minRating: 60, maxRating: 85, minPt: 600, maxPt: 850 },
};

// Fixed HQ progression across all categories (1 construction site at a time -> 8-10 seasons to max)
export const HQ_UPGRADE_COSTS: [number, number, number, number] = [
  4_500_000, // Lv. 1 -> Lv. 2
  11_500_000, // Lv. 2 -> Lv. 3
  24_000_000, // Lv. 3 -> Lv. 4
  42_000_000, // Lv. 4 -> Lv. 5
];

export const HQ_UPGRADE_DAYS: [number, number, number, number] = [32, 48, 68, 90];

// Additional upkeep/GP added when finishing each level upgrade (Lv.2:+15k, Lv.3:+35k, Lv.4:+65k, Lv.5:+110k)
export const HQ_UPKEEP_STEP_ADD: [number, number, number, number] = [
  15_000,
  35_000,
  65_000,
  110_000,
];

export function getHqUpgradeDaysForLevel(currentLevel: number): number {
  const idx = Math.max(0, Math.min(3, currentLevel - 1));
  return HQ_UPGRADE_DAYS[idx];
}

export function getHqUpkeepStepAdd(targetLevel: number): number {
  const idx = Math.max(0, Math.min(3, targetLevel - 2));
  return HQ_UPKEEP_STEP_ADD[idx];
}

export interface PartGradeTargetSpec {
  cost: number;
  days: number;
  avgPerfGain: number;
  maxPerfBonus: number;
}

export const PART_GRADE_TARGETS: Record<1 | 2 | 3 | 4 | 5, PartGradeTargetSpec> = {
  1: { cost: 600_000, days: 11, avgPerfGain: 7, maxPerfBonus: 14 }, // NORMALE
  2: { cost: 1_300_000, days: 15, avgPerfGain: 14, maxPerfBonus: 20 }, // BUONO
  3: { cost: 2_500_000, days: 19, avgPerfGain: 24, maxPerfBonus: 26 }, // OTTIMO
  4: { cost: 4_400_000, days: 23, avgPerfGain: 38, maxPerfBonus: 32 }, // EPICO
  5: { cost: 7_000_000, days: 28, avgPerfGain: 55, maxPerfBonus: 40 }, // LEGGENDARIO
};

export interface TierEconomyConfig {
  tier: SeriesTier;
  revenueMult: number; // ERS = 1.0, APSC = 1.40 (+40%), WMC = 1.95 (+95%)
  chairmanBudgets: [number, number, number]; // Conservative, Balanced, Ambitious
  chassisModuleCosts: {
    ECONOMY: number;
    BALANCED: number;
    HIGHTECH: number;
  };
  partDesignMult: number;
  hqScaleMult: number;
  tourBoxPerLevel: number;
  raceTravelPerRace: number;
  pitCrewWagesPerRace: number;
  tvRightsPerRace: number;
  gpPrizeTop: number;
  gpPrizeFloor: number;
  seasonPrizeTop: number;
  seasonPrizeFloor: number;
  driverSalaryBase: number;
  driverSalaryStep: number;
  staffSalaryChiefMult: number;
  staffSalaryRaceMult: number;
  reserveSalary: number;
}

export const TIER_ECONOMY: Record<SeriesTier, TierEconomyConfig> = {
  [SeriesTier.ERS]: {
    tier: SeriesTier.ERS,
    revenueMult: 1.0,
    chairmanBudgets: [4_500_000, 6_000_000, 7_500_000],
    chassisModuleCosts: {
      ECONOMY: 600_000, // x4 = €2.4M
      BALANCED: 850_000, // x4 = €3.4M
      HIGHTECH: 1_150_000, // x4 = €4.6M
    },
    partDesignMult: 1.0,
    hqScaleMult: 1.0,
    tourBoxPerLevel: 120_000,
    raceTravelPerRace: 240_000,
    pitCrewWagesPerRace: 110_000,
    tvRightsPerRace: 180_000,
    gpPrizeTop: 340_000,
    gpPrizeFloor: 120_000,
    seasonPrizeTop: 5_000_000,
    seasonPrizeFloor: 2_200_000,
    driverSalaryBase: 45_000,
    driverSalaryStep: 9_500,
    staffSalaryChiefMult: 7_500,
    staffSalaryRaceMult: 5_600,
    reserveSalary: 35_000,
  },
  [SeriesTier.APSC]: {
    tier: SeriesTier.APSC,
    revenueMult: 1.4,
    chairmanBudgets: [6_300_000, 8_400_000, 10_500_000],
    chassisModuleCosts: {
      ECONOMY: 840_000, // x4 = €3.36M
      BALANCED: 1_190_000, // x4 = €4.76M
      HIGHTECH: 1_610_000, // x4 = €6.44M
    },
    partDesignMult: 1.0,
    hqScaleMult: 1.0,
    tourBoxPerLevel: 170_000,
    raceTravelPerRace: 290_000,
    pitCrewWagesPerRace: 135_000,
    tvRightsPerRace: 250_000,
    gpPrizeTop: 475_000,
    gpPrizeFloor: 170_000,
    seasonPrizeTop: 7_000_000,
    seasonPrizeFloor: 3_100_000,
    driverSalaryBase: 55_000,
    driverSalaryStep: 11_000,
    staffSalaryChiefMult: 9_000,
    staffSalaryRaceMult: 6_800,
    reserveSalary: 45_000,
  },
  [SeriesTier.WMC]: {
    tier: SeriesTier.WMC,
    revenueMult: 1.95,
    chairmanBudgets: [8_800_000, 11_700_000, 14_600_000],
    chassisModuleCosts: {
      ECONOMY: 1_170_000, // x4 = €4.68M
      BALANCED: 1_660_000, // x4 = €6.64M
      HIGHTECH: 2_240_000, // x4 = €8.96M
    },
    partDesignMult: 1.0,
    hqScaleMult: 1.0,
    tourBoxPerLevel: 235_000,
    raceTravelPerRace: 340_000,
    pitCrewWagesPerRace: 165_000,
    tvRightsPerRace: 350_000,
    gpPrizeTop: 665_000,
    gpPrizeFloor: 235_000,
    seasonPrizeTop: 9_750_000,
    seasonPrizeFloor: 4_300_000,
    driverSalaryBase: 68_000,
    driverSalaryStep: 13_000,
    staffSalaryChiefMult: 10_500,
    staffSalaryRaceMult: 8_000,
    reserveSalary: 55_000,
  },
};

export function getTierEconomyScale(tier: SeriesTier): TierEconomyConfig {
  return TIER_ECONOMY[tier];
}

export function createEmptyLedger(): FinancialLedger {
  return {
    income: {
      chairmanBudget: 0,
      sponsorUpfront: 0,
      sponsorFixed: 0,
      sponsorBonus: 0,
      tourBox: 0,
      prizesAndTv: 0,
    },
    expenses: {
      chassisCost: 0,
      driverWages: 0,
      staffAndCrewWages: 0,
      hqUpkeep: 0,
      raceTravel: 0,
      partDesign: 0,
      hqUpgrade: 0,
    },
  };
}

export function createSponsorPoolForTier(tier: SeriesTier): SponsorOffer[] {
  // ERS baseline fixed sponsor slots: €170k - €320k/GP per slot (~€1.15M-€1.55M/GP total revenue at full regime)
  // APSC: +40% (1.40x), WMC: +95% (1.95x)
  const mult = getTierEconomyScale(tier).revenueMult;
  const round5k = (v: number) => Math.round((v * mult) / 5000) * 5000;
  const prefix = tier.toLowerCase();

  return [
    // --- FIXED SPONSORS (Slots 1-3, 6-12 races, optional upfront bonus) ---
    {
      id: `${prefix}_f1`,
      name: 'Borealis Cloud',
      tierStars: 1,
      kind: 'FIXED',
      fixedPerRace: round5k(170_000), // ERS 170k | APSC 240k | WMC 330k
      upfrontBonus: 0,
      bonusAmount: 0,
      targetPosition: null,
      racesDuration: 8,
      minHospitalityLevel: 1,
      minMarketability: 0,
    },
    {
      id: `${prefix}_f1b`,
      name: 'Officine Nord',
      tierStars: 1,
      kind: 'FIXED',
      fixedPerRace: round5k(185_000), // ERS 185k | APSC 260k | WMC 360k
      upfrontBonus: round5k(120_000),
      bonusAmount: 0,
      targetPosition: null,
      racesDuration: 6,
      minHospitalityLevel: 1,
      minMarketability: 0,
    },
    {
      id: `${prefix}_f2`,
      name: 'Krono Lubricanti',
      tierStars: 2,
      kind: 'FIXED',
      fixedPerRace: round5k(205_000), // ERS 205k | APSC 285k | WMC 400k
      upfrontBonus: round5k(160_000),
      bonusAmount: 0,
      targetPosition: null,
      racesDuration: 10,
      minHospitalityLevel: 1,
      minMarketability: 25,
    },
    {
      id: `${prefix}_f2b`,
      name: 'Veloce Airlines',
      tierStars: 2,
      kind: 'FIXED',
      fixedPerRace: round5k(225_000), // ERS 225k | APSC 315k | WMC 440k
      upfrontBonus: 0,
      bonusAmount: 0,
      targetPosition: null,
      racesDuration: 9,
      minHospitalityLevel: 1,
      minMarketability: 35,
    },
    {
      id: `${prefix}_f3`,
      name: 'Alps Telecom',
      tierStars: 3,
      kind: 'FIXED',
      fixedPerRace: round5k(245_000), // ERS 245k | APSC 345k | WMC 480k
      upfrontBonus: round5k(240_000),
      bonusAmount: 0,
      targetPosition: null,
      racesDuration: 10,
      minHospitalityLevel: 2,
      minMarketability: 45,
    },
    {
      id: `${prefix}_f3b`,
      name: 'Helios Energy',
      tierStars: 3,
      kind: 'FIXED',
      fixedPerRace: round5k(265_000), // ERS 265k | APSC 370k | WMC 515k
      upfrontBonus: round5k(280_000),
      bonusAmount: 0,
      targetPosition: null,
      racesDuration: 12,
      minHospitalityLevel: 2,
      minMarketability: 52,
    },
    {
      id: `${prefix}_f4`,
      name: 'Nexus Cloud Enterprise',
      tierStars: 4,
      kind: 'FIXED',
      fixedPerRace: round5k(290_000), // ERS 290k | APSC 405k | WMC 565k
      upfrontBonus: round5k(360_000),
      bonusAmount: 0,
      targetPosition: null,
      racesDuration: 10,
      minHospitalityLevel: 3,
      minMarketability: 65,
    },
    {
      id: `${prefix}_f5`,
      name: 'Apex Finanza Globale',
      tierStars: 5,
      kind: 'FIXED',
      fixedPerRace: round5k(320_000), // ERS 320k | APSC 450k | WMC 625k
      upfrontBonus: round5k(480_000),
      bonusAmount: 0,
      targetPosition: null,
      racesDuration: 12,
      minHospitalityLevel: 4,
      minMarketability: 78,
    },

    // --- BONUS RACE-TARGET SPONSORS (Slots 4-6, short 3-5 GP, €0 if missed, high yield if met) ---
    {
      id: `${prefix}_b1`,
      name: 'Solarex Battery',
      tierStars: 1,
      kind: 'BONUS',
      fixedPerRace: 0,
      upfrontBonus: round5k(100_000),
      bonusAmount: round5k(280_000), // ERS 280k | APSC 390k | WMC 545k
      targetPosition: 12,
      objectiveType: 'RACE_POS',
      objectiveLabel: '12° o meglio in Gara',
      racesDuration: 4,
      minHospitalityLevel: 1,
      minMarketability: 0,
    },
    {
      id: `${prefix}_b1b`,
      name: 'Delta Express',
      tierStars: 1,
      kind: 'BONUS',
      fixedPerRace: 0,
      upfrontBonus: round5k(120_000),
      bonusAmount: round5k(320_000), // ERS 320k | APSC 450k | WMC 625k
      targetPosition: 10,
      objectiveType: 'RACE_POS',
      objectiveLabel: '10° o meglio in Gara',
      racesDuration: 3,
      minHospitalityLevel: 1,
      minMarketability: 0,
    },
    {
      id: `${prefix}_b2`,
      name: 'Strada Pneumatici',
      tierStars: 2,
      kind: 'BONUS',
      fixedPerRace: 0,
      upfrontBonus: round5k(150_000),
      bonusAmount: round5k(380_000), // ERS 380k | APSC 530k | WMC 740k
      targetPosition: 8,
      objectiveType: 'QUALI_POS',
      objectiveLabel: 'Qualifica Top 8',
      racesDuration: 4,
      minHospitalityLevel: 1,
      minMarketability: 25,
    },
    {
      id: `${prefix}_b2b`,
      name: 'Nordica Assurance',
      tierStars: 2,
      kind: 'BONUS',
      fixedPerRace: 0,
      upfrontBonus: round5k(180_000),
      bonusAmount: round5k(440_000), // ERS 440k | APSC 615k | WMC 860k
      targetPosition: 10,
      objectiveType: 'BOTH_POINTS',
      objectiveLabel: 'Entrambe le auto a punti',
      racesDuration: 5,
      minHospitalityLevel: 1,
      minMarketability: 35,
    },
    {
      id: `${prefix}_b3`,
      name: 'Vertex Semiconductors',
      tierStars: 3,
      kind: 'BONUS',
      fixedPerRace: 0,
      upfrontBonus: 0,
      bonusAmount: round5k(520_000), // ERS 520k | APSC 730k | WMC 1.02M
      targetPosition: 5,
      objectiveType: 'RACE_POS',
      objectiveLabel: '5° o meglio in Gara',
      racesDuration: 4,
      minHospitalityLevel: 2,
      minMarketability: 45,
    },
    {
      id: `${prefix}_b3b`,
      name: 'Mirage Bevande',
      tierStars: 3,
      kind: 'BONUS',
      fixedPerRace: 0,
      upfrontBonus: round5k(220_000),
      bonusAmount: round5k(580_000), // ERS 580k | APSC 810k | WMC 1.13M
      targetPosition: 4,
      objectiveType: 'QUALI_POS',
      objectiveLabel: 'Qualifica Top 4',
      racesDuration: 3,
      minHospitalityLevel: 2,
      minMarketability: 55,
    },
    {
      id: `${prefix}_b4`,
      name: 'Valhalla Luxury',
      tierStars: 4,
      kind: 'BONUS',
      fixedPerRace: 0,
      upfrontBonus: round5k(300_000),
      bonusAmount: round5k(660_000), // ERS 660k | APSC 925k | WMC 1.29M
      targetPosition: 3,
      objectiveType: 'RACE_POS',
      objectiveLabel: 'Podio Top 3',
      racesDuration: 4,
      minHospitalityLevel: 3,
      minMarketability: 65,
    },
    {
      id: `${prefix}_b5`,
      name: 'Imperial Sovereign',
      tierStars: 5,
      kind: 'BONUS',
      fixedPerRace: 0,
      upfrontBonus: 0,
      bonusAmount: round5k(750_000), // ERS 750k | APSC 1.05M | WMC 1.46M
      targetPosition: 1,
      objectiveType: 'RACE_POS',
      objectiveLabel: 'Vittoria (1° Posto)',
      racesDuration: 3,
      minHospitalityLevel: 4,
      minMarketability: 78,
    },
  ];
}

