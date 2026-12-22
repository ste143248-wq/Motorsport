import { FinancialLedger, SeriesTier, SponsorOffer } from '../types/game';

export interface TierEconomyConfig {
  tier: SeriesTier;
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
    chairmanBudgets: [4_500_000, 6_200_000, 8_000_000],
    chassisModuleCosts: {
      ECONOMY: 800_000, // x4 = €3.2M
      BALANCED: 1_150_000, // x4 = €4.6M
      HIGHTECH: 1_625_000, // x4 = €6.5M
    },
    partDesignMult: 1.0,
    hqScaleMult: 1.0,
    tourBoxPerLevel: 75_000,
    raceTravelPerRace: 110_000,
    pitCrewWagesPerRace: 55_000,
    tvRightsPerRace: 115_000,
    gpPrizeTop: 280_000,
    gpPrizeFloor: 85_000,
    seasonPrizeTop: 2_600_000,
    seasonPrizeFloor: 1_100_000,
    driverSalaryBase: 45_000,
    driverSalaryStep: 9_500,
    staffSalaryChiefMult: 7_500,
    staffSalaryRaceMult: 5_600,
    reserveSalary: 35_000,
  },
  [SeriesTier.APSC]: {
    tier: SeriesTier.APSC,
    chairmanBudgets: [9_000_000, 12_500_000, 16_000_000],
    chassisModuleCosts: {
      ECONOMY: 1_625_000, // x4 = €6.5M
      BALANCED: 2_350_000, // x4 = €9.4M
      HIGHTECH: 3_250_000, // x4 = €13.0M
    },
    partDesignMult: 2.1,
    hqScaleMult: 2.1,
    tourBoxPerLevel: 160_000,
    raceTravelPerRace: 260_000,
    pitCrewWagesPerRace: 125_000,
    tvRightsPerRace: 260_000,
    gpPrizeTop: 620_000,
    gpPrizeFloor: 190_000,
    seasonPrizeTop: 5_500_000,
    seasonPrizeFloor: 2_300_000,
    driverSalaryBase: 95_000,
    driverSalaryStep: 17_000,
    staffSalaryChiefMult: 12_000,
    staffSalaryRaceMult: 8_800,
    reserveSalary: 75_000,
  },
  [SeriesTier.WMC]: {
    tier: SeriesTier.WMC,
    chairmanBudgets: [18_000_000, 25_000_000, 32_000_000],
    chassisModuleCosts: {
      ECONOMY: 3_250_000, // x4 = €13.0M
      BALANCED: 4_750_000, // x4 = €19.0M
      HIGHTECH: 6_500_000, // x4 = €26.0M
    },
    partDesignMult: 4.5,
    hqScaleMult: 4.4,
    tourBoxPerLevel: 340_000,
    raceTravelPerRace: 580_000,
    pitCrewWagesPerRace: 280_000,
    tvRightsPerRace: 620_000,
    gpPrizeTop: 1_450_000,
    gpPrizeFloor: 450_000,
    seasonPrizeTop: 12_000_000,
    seasonPrizeFloor: 5_000_000,
    driverSalaryBase: 220_000,
    driverSalaryStep: 28_000,
    staffSalaryChiefMult: 19_500,
    staffSalaryRaceMult: 14_500,
    reserveSalary: 160_000,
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
  // Fixed Slots 1-3 (6-12 GP): ~75% of fixed expenses across 3 slots
  // Bonus Slots 4-6 (3-5 GP): €0 if missed, very high payout if target position met
  const fixedScale =
    tier === SeriesTier.WMC ? 1_000_000 : tier === SeriesTier.APSC ? 430_000 : 200_000;
  const bonusScale =
    tier === SeriesTier.WMC ? 1_000_000 : tier === SeriesTier.APSC ? 440_000 : 210_000;

  const round5k = (v: number) => Math.round(v / 5000) * 5000;
  const prefix = tier.toLowerCase();

  return [
    // --- FIXED SPONSORS (Slots 1-3, 6-12 races, optional upfront bonus) ---
    {
      id: `${prefix}_f1`,
      name: 'Borealis Cloud',
      tierStars: 1,
      kind: 'FIXED',
      fixedPerRace: round5k(fixedScale * 0.55), // ERS 110k | APSC 235k | WMC 550k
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
      fixedPerRace: round5k(fixedScale * 0.62), // ERS 125k | APSC 265k | WMC 620k
      upfrontBonus: round5k(fixedScale * 0.6),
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
      fixedPerRace: round5k(fixedScale * 0.72), // ERS 145k | APSC 310k | WMC 720k
      upfrontBonus: round5k(fixedScale * 0.8),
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
      fixedPerRace: round5k(fixedScale * 0.8), // ERS 160k | APSC 345k | WMC 800k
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
      fixedPerRace: round5k(fixedScale * 0.9), // ERS 180k | APSC 385k | WMC 900k
      upfrontBonus: round5k(fixedScale * 1.2),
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
      fixedPerRace: round5k(fixedScale * 0.96), // ERS 190k | APSC 415k | WMC 960k
      upfrontBonus: round5k(fixedScale * 1.4),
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
      fixedPerRace: round5k(fixedScale * 1.05), // ERS 210k | APSC 450k | WMC 1.05M
      upfrontBonus: round5k(fixedScale * 1.8),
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
      fixedPerRace: round5k(fixedScale * 1.12), // ERS 225k | APSC 480k | WMC 1.12M
      upfrontBonus: round5k(fixedScale * 2.4),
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
      upfrontBonus: 150_000,
      bonusAmount: round5k(bonusScale * 1.85), // ERS 390k | APSC 815k | WMC 1.85M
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
      upfrontBonus: 180_000,
      bonusAmount: round5k(bonusScale * 2.1), // ERS 440k | APSC 925k | WMC 2.10M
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
      upfrontBonus: 220_000,
      bonusAmount: round5k(bonusScale * 2.6), // ERS 545k | APSC 1.14M | WMC 2.60M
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
      upfrontBonus: 250_000,
      bonusAmount: round5k(bonusScale * 3.0), // ERS 630k | APSC 1.32M | WMC 3.00M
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
      bonusAmount: round5k(bonusScale * 3.5), // ERS 735k | APSC 1.54M | WMC 3.50M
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
      upfrontBonus: 320_000,
      bonusAmount: round5k(bonusScale * 3.9), // ERS 820k | APSC 1.72M | WMC 3.90M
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
      upfrontBonus: 450_000,
      bonusAmount: round5k(bonusScale * 4.5), // ERS 945k | APSC 1.98M | WMC 4.50M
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
      bonusAmount: round5k(bonusScale * 5.2), // ERS 1.09M | APSC 2.29M | WMC 5.20M
      targetPosition: 1,
      objectiveType: 'RACE_POS',
      objectiveLabel: 'Vittoria (1° Posto)',
      racesDuration: 3,
      minHospitalityLevel: 4,
      minMarketability: 78,
    },
  ];
}
