import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CarFront,
  Check,
  Hammer,
  Lock,
  Palette,
  Play,
  Settings2,
  ShieldAlert,
  Sparkles,
  Wrench,
} from 'lucide-react';
import FullscreenSectionShell from '../FullscreenSectionShell';
import {
  CATEGORY_PERF_RANGES,
  getTierEconomyScale,
  PART_GRADE_TARGETS,
} from '../../data/economyConfig';
import {
  CarPart,
  CareerState,
  LiveryConfig,
  LiveryPattern,
  PartGrade,
  PartType,
  TireCompound,
} from '../../types/game';
import {
  CarRadarStats,
  estimateFactoryPartDays,
  estimateTotalFactoryDays,
  formatMoney,
  getBuildingLevel,
  getCarRadarStats,
  getCarRatingForSlot,
  getMaxMechanicSlots,
  getPartLabel,
  getPlayerDrivers,
  getPlayerTeam,
  getUsedMechanicSlots,
  isGmaRuleActive,
} from '../../utils/careerEngine';
import CarShowroom3D from '../three/CarShowroom3D';

export type CarSubTab = 'DESIGN' | 'FIT' | 'FACTORY' | 'GRID_COMPARE' | 'SHOWROOM';

export interface StartDesignPayload {
  type: PartType;
  specLevel: 1 | 2 | 3 | 4 | 5;
  grade: PartGrade;
  cost: number;
  days: number;
  perfGain: number;
  maxPerfBonus: number;
  relDelta: number;
  riskPoints: number;
}

interface CarSectionProps {
  career: CareerState;
  activeTab: CarSubTab;
  onChangeTab: (tab: CarSubTab) => void;
  onUpdateLivery: (livery: LiveryConfig) => void;
  onStartDesign: (payload: StartDesignPayload) => void;
  onAssignMechanics: (partId: string, target: 'PERFORMANCE' | 'RELIABILITY' | 'BOTH', delta: number) => void;
  onSetFactoryPriority: (priority: 0 | 25 | 50 | 75 | 100) => void;
  onEquipPart: (partId: string, slot: 1 | 2) => void;
  onClose: () => void;
}

interface DesignElementOption {
  id: string;
  tier: 1 | 2 | 3 | 4 | 5;
  label: string;
  isEngineer: boolean;
  perfBonus: number;
  maxPerfBonus: number;
  relDelta: number;
  daysDelta: number;
  riskPoints: number;
  cost: number;
}

interface TierBandMeta {
  tier: 1 | 2 | 3 | 4 | 5;
  grade: PartGrade;
  colorText: string;
  colorBg: string;
  colorBorder: string;
  colorBar: string;
  badgeClass: string;
}

const TIER_BANDS: TierBandMeta[] = [
  {
    tier: 1,
    grade: 'NORMALE',
    colorText: 'text-emerald-400',
    colorBg: 'bg-emerald-500/15',
    colorBorder: 'border-emerald-500/60',
    colorBar: 'bg-emerald-500',
    badgeClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50',
  },
  {
    tier: 2,
    grade: 'BUONO',
    colorText: 'text-cyan-400',
    colorBg: 'bg-cyan-500/15',
    colorBorder: 'border-cyan-500/60',
    colorBar: 'bg-cyan-500',
    badgeClass: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/50',
  },
  {
    tier: 3,
    grade: 'OTTIMO',
    colorText: 'text-blue-400',
    colorBg: 'bg-blue-500/15',
    colorBorder: 'border-blue-500/60',
    colorBar: 'bg-blue-500',
    badgeClass: 'bg-blue-500/20 text-blue-300 border-blue-500/50',
  },
  {
    tier: 4,
    grade: 'EPICO',
    colorText: 'text-violet-400',
    colorBg: 'bg-violet-500/15',
    colorBorder: 'border-violet-500/60',
    colorBar: 'bg-violet-500',
    badgeClass: 'bg-violet-500/20 text-violet-300 border-violet-500/50',
  },
  {
    tier: 5,
    grade: 'LEGGENDARIO',
    colorText: 'text-amber-400',
    colorBg: 'bg-amber-500/15',
    colorBorder: 'border-amber-500/60',
    colorBar: 'bg-amber-500',
    badgeClass: 'bg-amber-500/20 text-amber-300 border-amber-500/50',
  },
];

const GRADE_DISPLAY_LABELS: Record<1 | 2 | 3 | 4 | 5, string> = {
  1: 'Normale',
  2: 'Buono',
  3: 'Ottimo',
  4: 'Epico',
  5: 'Leggendario',
};

const PATTERNS: Array<{ id: LiveryPattern; label: string }> = [
  { id: LiveryPattern.STRIPES, label: 'Strisce Racing' },
  { id: LiveryPattern.DIAGONAL, label: 'Bicolore Diagonale' },
  { id: LiveryPattern.ARROW, label: 'Freccia Laterale' },
  { id: LiveryPattern.CHEVRON, label: 'Scacchiera Aero' },
  { id: LiveryPattern.CARBON_FADE, label: 'Gradiente Carbonio' },
];

const PRIORITY_NOTCHES: Array<{ value: 0 | 25 | 50 | 75 | 100; label: string; shortLabel: string }> = [
  { value: 0, label: '100% Prest. / 0% Affid.', shortLabel: '100/0' },
  { value: 25, label: '75% Prest. / 25% Affid.', shortLabel: '75/25' },
  { value: 50, label: '50% Prest. / 50% Affid.', shortLabel: '50/50' },
  { value: 75, label: '25% Prest. / 75% Affid.', shortLabel: '25/75' },
  { value: 100, label: '0% Prest. / 100% Affid.', shortLabel: '0/100' },
];

interface TierTemplateItem {
  label: string;
  isEngineer?: boolean;
  perfBonus: number;
  maxPerfBonus: number;
  relDelta: number;
  daysDelta: number;
  riskPoints: number;
  costMult: number;
}

interface PartDesignSpec {
  baseCost: number;
  baseDays: number;
  statBonusLabel: string;
  tiers: Record<1 | 2 | 3 | 4 | 5, [TierTemplateItem, TierTemplateItem, TierTemplateItem, TierTemplateItem]>;
}

const PART_DESIGN_SPECS: Record<PartType, PartDesignSpec> = {
  [PartType.MOTORE]: {
    baseCost: 360000,
    baseDays: 6,
    statBonusLabel: 'Velocità Massima',
    tiers: {
      1: [
        { label: 'Pistoni Forgiati', perfBonus: 18, maxPerfBonus: 12, relDelta: 8, daysDelta: 0, riskPoints: 0, costMult: 1.0 },
        { label: 'Camera Combustione', perfBonus: 24, maxPerfBonus: 16, relDelta: 2, daysDelta: 1, riskPoints: 0, costMult: 1.12 },
        { label: 'Albero Motore Leggero', perfBonus: 29, maxPerfBonus: 14, relDelta: -5, daysDelta: 0, riskPoints: 0, costMult: 1.18 },
        { label: 'Taratura Erogazione', isEngineer: true, perfBonus: 22, maxPerfBonus: 18, relDelta: 5, daysDelta: 0, riskPoints: 0, costMult: 1.08 },
      ],
      2: [
        { label: 'Iniezione Diretta', perfBonus: 26, maxPerfBonus: 18, relDelta: 4, daysDelta: 1, riskPoints: 0, costMult: 1.25 },
        { label: 'Collettori Variabili', perfBonus: 34, maxPerfBonus: 22, relDelta: -5, daysDelta: 1, riskPoints: 0, costMult: 1.36 },
        { label: 'Mappatura Turbo', perfBonus: 42, maxPerfBonus: 20, relDelta: -10, daysDelta: 1, riskPoints: 1, costMult: 1.32 },
        { label: 'Recupero Calore', isEngineer: true, perfBonus: 32, maxPerfBonus: 22, relDelta: -2, daysDelta: 1, riskPoints: 0, costMult: 1.4 },
      ],
      3: [
        { label: 'Valvole Pneumatiche', perfBonus: 36, maxPerfBonus: 26, relDelta: 0, daysDelta: 2, riskPoints: 0, costMult: 1.65 },
        { label: 'Turbina Bassa Inerzia', perfBonus: 41, maxPerfBonus: 32, relDelta: -6, daysDelta: 2, riskPoints: 0, costMult: 1.75 },
        { label: 'Overboost Qualifica', perfBonus: 49, maxPerfBonus: 28, relDelta: -13, daysDelta: 2, riskPoints: 1, costMult: 1.82 },
        { label: 'Telemetria Banco', isEngineer: true, perfBonus: 43, maxPerfBonus: 30, relDelta: -4, daysDelta: 2, riskPoints: 0, costMult: 1.88 },
      ],
      4: [
        { label: 'Basamento Magnesio', perfBonus: 48, maxPerfBonus: 32, relDelta: -5, daysDelta: 2, riskPoints: 0, costMult: 2.1 },
        { label: 'Pre-Camera Accensione', perfBonus: 54, maxPerfBonus: 36, relDelta: -8, daysDelta: 3, riskPoints: 0, costMult: 2.2 },
        { label: 'Olio Attrito Zero', perfBonus: 65, maxPerfBonus: 30, relDelta: -16, daysDelta: 3, riskPoints: 2, costMult: 2.3 },
        { label: 'Ciclo Ibrido', isEngineer: true, perfBonus: 55, maxPerfBonus: 35, relDelta: -6, daysDelta: 2, riskPoints: 0, costMult: 2.35 },
      ],
      5: [
        { label: 'Power Unit Spec Q', perfBonus: 66, maxPerfBonus: 42, relDelta: -8, daysDelta: 3, riskPoints: 0, costMult: 2.7 },
        { label: 'Tolleranza Zero Pistoni', perfBonus: 72, maxPerfBonus: 46, relDelta: -11, daysDelta: 3, riskPoints: 1, costMult: 2.82 },
        { label: 'Bypass Flusso Carbur.', perfBonus: 82, maxPerfBonus: 40, relDelta: -18, daysDelta: 3, riskPoints: 2, costMult: 2.9 },
        { label: 'Capolavoro PU', isEngineer: true, perfBonus: 70, maxPerfBonus: 46, relDelta: -5, daysDelta: 3, riskPoints: 0, costMult: 2.98 },
      ],
    },
  },
  [PartType.CAMBIO]: {
    baseCost: 290000,
    baseDays: 5,
    statBonusLabel: 'Accelerazione',
    tiers: {
      1: [
        { label: 'Ingranaggi Titanio', perfBonus: 16, maxPerfBonus: 11, relDelta: 8, daysDelta: 0, riskPoints: 0, costMult: 1.0 },
        { label: 'Scatola Cuscinetti', perfBonus: 21, maxPerfBonus: 14, relDelta: 3, daysDelta: 1, riskPoints: 0, costMult: 1.12 },
        { label: 'Rapporti Ravvicinati', perfBonus: 26, maxPerfBonus: 13, relDelta: -4, daysDelta: 0, riskPoints: 0, costMult: 1.17 },
        { label: 'Innesto Rapido', isEngineer: true, perfBonus: 20, maxPerfBonus: 16, relDelta: 5, daysDelta: 0, riskPoints: 0, costMult: 1.09 },
      ],
      2: [
        { label: 'Frizione Carbonio', perfBonus: 24, maxPerfBonus: 16, relDelta: 4, daysDelta: 1, riskPoints: 0, costMult: 1.24 },
        { label: 'Lubrificazione Forzata', perfBonus: 31, maxPerfBonus: 20, relDelta: -5, daysDelta: 1, riskPoints: 0, costMult: 1.34 },
        { label: 'Differenziale Attivo', perfBonus: 39, maxPerfBonus: 18, relDelta: -9, daysDelta: 1, riskPoints: 1, costMult: 1.38 },
        { label: 'Mappa Cambiata', isEngineer: true, perfBonus: 30, maxPerfBonus: 20, relDelta: -2, daysDelta: 1, riskPoints: 0, costMult: 1.42 },
      ],
      3: [
        { label: 'Scatola Carbonio', perfBonus: 34, maxPerfBonus: 24, relDelta: 0, daysDelta: 1, riskPoints: 0, costMult: 1.65 },
        { label: 'Albero Primario Cavo', perfBonus: 39, maxPerfBonus: 30, relDelta: -6, daysDelta: 2, riskPoints: 0, costMult: 1.74 },
        { label: 'Taglio Zero-Delay', perfBonus: 46, maxPerfBonus: 26, relDelta: -12, daysDelta: 2, riskPoints: 1, costMult: 1.8 },
        { label: 'Telemetria Innesto', isEngineer: true, perfBonus: 40, maxPerfBonus: 28, relDelta: -4, daysDelta: 2, riskPoints: 0, costMult: 1.86 },
      ],
      4: [
        { label: 'Seamless Shift', perfBonus: 45, maxPerfBonus: 30, relDelta: -5, daysDelta: 2, riskPoints: 0, costMult: 2.08 },
        { label: 'Micro-Attuatori Cambio', perfBonus: 51, maxPerfBonus: 34, relDelta: -8, daysDelta: 3, riskPoints: 0, costMult: 2.18 },
        { label: 'Diff. Elettronico FIA', perfBonus: 61, maxPerfBonus: 28, relDelta: -15, daysDelta: 3, riskPoints: 2, costMult: 2.28 },
        { label: 'Taratura Rapporti', isEngineer: true, perfBonus: 52, maxPerfBonus: 34, relDelta: -6, daysDelta: 2, riskPoints: 0, costMult: 2.34 },
      ],
      5: [
        { label: 'Trasmissione Compatta', perfBonus: 63, maxPerfBonus: 40, relDelta: -8, daysDelta: 2, riskPoints: 0, costMult: 2.68 },
        { label: 'Tolleranza Zero Denti', perfBonus: 69, maxPerfBonus: 44, relDelta: -10, daysDelta: 3, riskPoints: 1, costMult: 2.8 },
        { label: 'Pre-Carico Segreto', perfBonus: 79, maxPerfBonus: 38, relDelta: -17, daysDelta: 3, riskPoints: 2, costMult: 2.88 },
        { label: 'Capolavoro Cambio', isEngineer: true, perfBonus: 67, maxPerfBonus: 45, relDelta: -5, daysDelta: 3, riskPoints: 0, costMult: 2.95 },
      ],
    },
  },
  [PartType.ALETTONE_POST]: {
    baseCost: 250000,
    baseDays: 4,
    statBonusLabel: 'Curve Veloci',
    tiers: {
      1: [
        { label: 'Profilo a Cucchiaio', perfBonus: 16, maxPerfBonus: 10, relDelta: 8, daysDelta: 0, riskPoints: 0, costMult: 1.0 },
        { label: 'Flap Gurney', perfBonus: 21, maxPerfBonus: 14, relDelta: 3, daysDelta: 1, riskPoints: 0, costMult: 1.12 },
        { label: 'Feritoie Endplate', perfBonus: 26, maxPerfBonus: 12, relDelta: -4, daysDelta: 0, riskPoints: 0, costMult: 1.16 },
        { label: 'Incidenza Flap', isEngineer: true, perfBonus: 19, maxPerfBonus: 15, relDelta: 5, daysDelta: 0, riskPoints: 0, costMult: 1.08 },
      ],
      2: [
        { label: 'Beam Wing Inferiore', perfBonus: 24, maxPerfBonus: 16, relDelta: 4, daysDelta: 1, riskPoints: 0, costMult: 1.24 },
        { label: 'Piloni Collo d’Oca', perfBonus: 31, maxPerfBonus: 20, relDelta: -5, daysDelta: 1, riskPoints: 0, costMult: 1.34 },
        { label: 'Attuatore DRS Doppio', perfBonus: 38, maxPerfBonus: 18, relDelta: -9, daysDelta: 1, riskPoints: 1, costMult: 1.38 },
        { label: 'Flusso Diffusore', isEngineer: true, perfBonus: 29, maxPerfBonus: 20, relDelta: -2, daysDelta: 1, riskPoints: 0, costMult: 1.42 },
      ],
      3: [
        { label: 'Endplate Soffiati', perfBonus: 33, maxPerfBonus: 23, relDelta: 0, daysDelta: 1, riskPoints: 0, costMult: 1.62 },
        { label: 'Profilo Basso Drag', perfBonus: 38, maxPerfBonus: 29, relDelta: -6, daysDelta: 2, riskPoints: 0, costMult: 1.72 },
        { label: 'Ala Flessibile Alta Vel.', perfBonus: 45, maxPerfBonus: 25, relDelta: -12, daysDelta: 2, riskPoints: 1, costMult: 1.78 },
        { label: 'Galleria Vortici', isEngineer: true, perfBonus: 39, maxPerfBonus: 27, relDelta: -4, daysDelta: 2, riskPoints: 0, costMult: 1.84 },
      ],
      4: [
        { label: 'Carbonio Direzionale', perfBonus: 44, maxPerfBonus: 29, relDelta: -5, daysDelta: 2, riskPoints: 0, costMult: 2.04 },
        { label: 'DRS Chiusura Rapida', perfBonus: 50, maxPerfBonus: 34, relDelta: -8, daysDelta: 2, riskPoints: 0, costMult: 2.14 },
        { label: 'Flessione Limite FIA', perfBonus: 60, maxPerfBonus: 27, relDelta: -15, daysDelta: 3, riskPoints: 2, costMult: 2.24 },
        { label: 'Carico Posteriore', isEngineer: true, perfBonus: 51, maxPerfBonus: 33, relDelta: -6, daysDelta: 2, riskPoints: 0, costMult: 2.3 },
      ],
      5: [
        { label: 'Specifica Aero Pura', perfBonus: 62, maxPerfBonus: 39, relDelta: -8, daysDelta: 2, riskPoints: 0, costMult: 2.64 },
        { label: 'Profilo Stallo Attivo', perfBonus: 68, maxPerfBonus: 43, relDelta: -10, daysDelta: 3, riskPoints: 1, costMult: 2.74 },
        { label: 'Bi-Piano Segreto', perfBonus: 78, maxPerfBonus: 37, relDelta: -17, daysDelta: 3, riskPoints: 2, costMult: 2.84 },
        { label: 'Ala Capolavoro', isEngineer: true, perfBonus: 66, maxPerfBonus: 44, relDelta: -5, daysDelta: 3, riskPoints: 0, costMult: 2.92 },
      ],
    },
  },
  [PartType.SOSPENSIONI]: {
    baseCost: 230000,
    baseDays: 4,
    statBonusLabel: 'Curve Medie',
    tiers: {
      1: [
        { label: 'Braccetti Carbonio', perfBonus: 15, maxPerfBonus: 10, relDelta: 8, daysDelta: 0, riskPoints: 0, costMult: 1.0 },
        { label: 'Barra Antirollio', perfBonus: 20, maxPerfBonus: 14, relDelta: 3, daysDelta: 1, riskPoints: 0, costMult: 1.12 },
        { label: 'Torsione Regolabile', perfBonus: 25, maxPerfBonus: 12, relDelta: -4, daysDelta: 0, riskPoints: 0, costMult: 1.16 },
        { label: 'Campanatura Base', isEngineer: true, perfBonus: 19, maxPerfBonus: 15, relDelta: 5, daysDelta: 0, riskPoints: 0, costMult: 1.08 },
      ],
      2: [
        { label: 'Ammortizzatori Idraulici', perfBonus: 23, maxPerfBonus: 16, relDelta: 4, daysDelta: 1, riskPoints: 0, costMult: 1.24 },
        { label: 'Geometria Pull-Rod', perfBonus: 30, maxPerfBonus: 20, relDelta: -5, daysDelta: 1, riskPoints: 0, costMult: 1.34 },
        { label: 'Terzo Elemento Morbido', perfBonus: 37, maxPerfBonus: 18, relDelta: -9, daysDelta: 1, riskPoints: 1, costMult: 1.38 },
        { label: 'Bilanciamento Pesi', isEngineer: true, perfBonus: 29, maxPerfBonus: 19, relDelta: -2, daysDelta: 1, riskPoints: 0, costMult: 1.42 },
      ],
      3: [
        { label: 'Triangoli Carena Aero', perfBonus: 33, maxPerfBonus: 22, relDelta: 0, daysDelta: 1, riskPoints: 0, costMult: 1.62 },
        { label: 'Inerter Meccanico', perfBonus: 37, maxPerfBonus: 28, relDelta: -6, daysDelta: 2, riskPoints: 0, costMult: 1.72 },
        { label: 'Altezza Variabile Curva', perfBonus: 44, maxPerfBonus: 24, relDelta: -12, daysDelta: 2, riskPoints: 1, costMult: 1.78 },
        { label: 'Cinematica Grip', isEngineer: true, perfBonus: 38, maxPerfBonus: 26, relDelta: -4, daysDelta: 2, riskPoints: 0, costMult: 1.84 },
      ],
      4: [
        { label: 'Push-Rod Ultra-Rigido', perfBonus: 43, maxPerfBonus: 28, relDelta: -5, daysDelta: 2, riskPoints: 0, costMult: 2.04 },
        { label: 'Smorzamento Collegato', perfBonus: 49, maxPerfBonus: 33, relDelta: -8, daysDelta: 2, riskPoints: 0, costMult: 2.14 },
        { label: 'Sospensione FRIC FIA', perfBonus: 59, maxPerfBonus: 26, relDelta: -15, daysDelta: 3, riskPoints: 2, costMult: 2.24 },
        { label: 'Assetto Dinamico', isEngineer: true, perfBonus: 50, maxPerfBonus: 32, relDelta: -6, daysDelta: 2, riskPoints: 0, costMult: 2.3 },
      ],
      5: [
        { label: 'Geometria Anti-Squat', perfBonus: 60, maxPerfBonus: 38, relDelta: -8, daysDelta: 2, riskPoints: 0, costMult: 2.62 },
        { label: 'Tolleranza Zero Giunti', perfBonus: 67, maxPerfBonus: 42, relDelta: -10, daysDelta: 3, riskPoints: 1, costMult: 2.74 },
        { label: 'Beccheggio Segreto', perfBonus: 77, maxPerfBonus: 36, relDelta: -17, daysDelta: 3, riskPoints: 2, costMult: 2.84 },
        { label: 'Assetto Capolavoro', isEngineer: true, perfBonus: 65, maxPerfBonus: 43, relDelta: -5, daysDelta: 3, riskPoints: 0, costMult: 2.92 },
      ],
    },
  },
  [PartType.ALETTONE_ANT]: {
    baseCost: 210000,
    baseDays: 4,
    statBonusLabel: 'Curve Lente',
    tiers: {
      1: [
        { label: 'Flap Multi-Profilo', perfBonus: 15, maxPerfBonus: 10, relDelta: 8, daysDelta: 0, riskPoints: 0, costMult: 1.0 },
        { label: 'Paratie Outwash', perfBonus: 20, maxPerfBonus: 13, relDelta: 3, daysDelta: 1, riskPoints: 0, costMult: 1.12 },
        { label: 'Piloni Naso Corto', perfBonus: 25, maxPerfBonus: 12, relDelta: -4, daysDelta: 0, riskPoints: 0, costMult: 1.16 },
        { label: 'Vortice Y250', isEngineer: true, perfBonus: 19, maxPerfBonus: 14, relDelta: 5, daysDelta: 0, riskPoints: 0, costMult: 1.08 },
      ],
      2: [
        { label: 'Canali Venturi', perfBonus: 23, maxPerfBonus: 15, relDelta: 4, daysDelta: 1, riskPoints: 0, costMult: 1.24 },
        { label: 'Sotto-Muso Svasato', perfBonus: 30, maxPerfBonus: 19, relDelta: -5, daysDelta: 1, riskPoints: 0, costMult: 1.34 },
        { label: 'Bordo Flessibile', perfBonus: 37, maxPerfBonus: 17, relDelta: -9, daysDelta: 1, riskPoints: 1, costMult: 1.38 },
        { label: 'Carico Avantreno', isEngineer: true, perfBonus: 28, maxPerfBonus: 19, relDelta: -2, daysDelta: 1, riskPoints: 0, costMult: 1.42 },
      ],
      3: [
        { label: 'Cascata Quadrupla', perfBonus: 32, maxPerfBonus: 22, relDelta: 0, daysDelta: 1, riskPoints: 0, costMult: 1.62 },
        { label: 'Endplate a Riccio', perfBonus: 37, maxPerfBonus: 27, relDelta: -6, daysDelta: 2, riskPoints: 0, costMult: 1.72 },
        { label: 'Flap Deformabili', perfBonus: 44, maxPerfBonus: 24, relDelta: -12, daysDelta: 2, riskPoints: 1, costMult: 1.78 },
        { label: 'Galleria Flussi', isEngineer: true, perfBonus: 38, maxPerfBonus: 26, relDelta: -4, daysDelta: 2, riskPoints: 0, costMult: 1.84 },
      ],
      4: [
        { label: 'Carbonio Sottile', perfBonus: 43, maxPerfBonus: 28, relDelta: -5, daysDelta: 2, riskPoints: 0, costMult: 2.04 },
        { label: 'Micro-Deviatori', perfBonus: 49, maxPerfBonus: 32, relDelta: -8, daysDelta: 2, riskPoints: 0, costMult: 2.14 },
        { label: 'Flessione Carico FIA', perfBonus: 58, maxPerfBonus: 26, relDelta: -15, daysDelta: 3, riskPoints: 2, costMult: 2.24 },
        { label: 'Bilanciamento Aero', isEngineer: true, perfBonus: 50, maxPerfBonus: 31, relDelta: -6, daysDelta: 2, riskPoints: 0, costMult: 2.3 },
      ],
      5: [
        { label: 'Specifica Alto Carico', perfBonus: 60, maxPerfBonus: 37, relDelta: -8, daysDelta: 2, riskPoints: 0, costMult: 2.62 },
        { label: 'Venturi Estremo', perfBonus: 66, maxPerfBonus: 41, relDelta: -10, daysDelta: 3, riskPoints: 1, costMult: 2.74 },
        { label: 'Mappa Flessione Segreta', perfBonus: 76, maxPerfBonus: 35, relDelta: -17, daysDelta: 3, riskPoints: 2, costMult: 2.84 },
        { label: 'Musetto Capolavoro', isEngineer: true, perfBonus: 64, maxPerfBonus: 42, relDelta: -5, daysDelta: 3, riskPoints: 0, costMult: 2.92 },
      ],
    },
  },
  [PartType.FRENI]: {
    baseCost: 180000,
    baseDays: 3,
    statBonusLabel: 'Frenata',
    tiers: {
      1: [
        { label: 'Dischi Carbonio-Ceramica', perfBonus: 14, maxPerfBonus: 9, relDelta: 9, daysDelta: 0, riskPoints: 0, costMult: 1.0 },
        { label: 'Prese Aria Raffredd.', perfBonus: 19, maxPerfBonus: 12, relDelta: 4, daysDelta: 1, riskPoints: 0, costMult: 1.12 },
        { label: 'Pastiglie Alta Attrito', perfBonus: 24, maxPerfBonus: 11, relDelta: -4, daysDelta: 0, riskPoints: 0, costMult: 1.16 },
        { label: 'Bilanciamento Freni', isEngineer: true, perfBonus: 18, maxPerfBonus: 14, relDelta: 6, daysDelta: 0, riskPoints: 0, costMult: 1.08 },
      ],
      2: [
        { label: 'Pinze 6 Pistoncini', perfBonus: 22, maxPerfBonus: 15, relDelta: 4, daysDelta: 1, riskPoints: 0, costMult: 1.24 },
        { label: 'Cestelli Soffiati', perfBonus: 28, maxPerfBonus: 18, relDelta: -5, daysDelta: 1, riskPoints: 0, costMult: 1.34 },
        { label: 'Ripartitore Elettronico', perfBonus: 35, maxPerfBonus: 16, relDelta: -8, daysDelta: 1, riskPoints: 1, costMult: 1.38 },
        { label: 'Raffreddamento Dischi', isEngineer: true, perfBonus: 27, maxPerfBonus: 18, relDelta: -1, daysDelta: 1, riskPoints: 0, costMult: 1.42 },
      ],
      3: [
        { label: 'Foratura 1200 Fori', perfBonus: 31, maxPerfBonus: 21, relDelta: 0, daysDelta: 1, riskPoints: 0, costMult: 1.62 },
        { label: 'Pinze Monoblocco Al-Li', perfBonus: 35, maxPerfBonus: 26, relDelta: -5, daysDelta: 2, riskPoints: 0, costMult: 1.72 },
        { label: 'Brake-by-Wire Estremo', perfBonus: 42, maxPerfBonus: 23, relDelta: -11, daysDelta: 2, riskPoints: 1, costMult: 1.78 },
        { label: 'Telemetria Staccata', isEngineer: true, perfBonus: 36, maxPerfBonus: 25, relDelta: -3, daysDelta: 2, riskPoints: 0, costMult: 1.84 },
      ],
      4: [
        { label: 'Carbonio-Carbonio F1', perfBonus: 41, maxPerfBonus: 27, relDelta: -5, daysDelta: 2, riskPoints: 0, costMult: 2.04 },
        { label: 'Recupero Cinetico', perfBonus: 47, maxPerfBonus: 31, relDelta: -7, daysDelta: 2, riskPoints: 0, costMult: 2.14 },
        { label: 'Anti-Bloccaggio FIA', perfBonus: 56, maxPerfBonus: 25, relDelta: -14, daysDelta: 2, riskPoints: 2, costMult: 2.24 },
        { label: 'Modulazione Pedale', isEngineer: true, perfBonus: 48, maxPerfBonus: 30, relDelta: -5, daysDelta: 2, riskPoints: 0, costMult: 2.3 },
      ],
      5: [
        { label: 'Impianto Staccata Pro', perfBonus: 58, maxPerfBonus: 36, relDelta: -7, daysDelta: 2, riskPoints: 0, costMult: 2.6 },
        { label: 'Tolleranza Zero Pinze', perfBonus: 64, maxPerfBonus: 40, relDelta: -9, daysDelta: 3, riskPoints: 1, costMult: 2.72 },
        { label: 'Ripartizione Segreta', perfBonus: 74, maxPerfBonus: 34, relDelta: -16, daysDelta: 3, riskPoints: 2, costMult: 2.82 },
        { label: 'Frenata Capolavoro', isEngineer: true, perfBonus: 62, maxPerfBonus: 40, relDelta: -4, daysDelta: 2, riskPoints: 0, costMult: 2.9 },
      ],
    },
  },
};

// Per-slot multipliers inside each grade tier so average cost/gain matches exact PART_GRADE_TARGETS
const SLOT_PERF_MULT = [0.86, 1.0, 1.15, 1.0] as const;
const SLOT_COST_MULT = [0.95, 1.0, 1.05, 1.0] as const;

function buildTierElements(
  partType: PartType,
  chiefLastName: string,
  chiefDesign: number,
  chiefReliability: number,
  tierCostMult: number
): Record<1 | 2 | 3 | 4 | 5, DesignElementOption[]> {
  const spec = PART_DESIGN_SPECS[partType];
  const skillBoost = Math.max(0, Math.round((chiefDesign - 10) * 0.5));
  const relBoost = Math.max(0, Math.round((chiefReliability - 10) * 0.5));

  const mapTier = (tier: 1 | 2 | 3 | 4 | 5): DesignElementOption[] => {
    const target = PART_GRADE_TARGETS[tier];
    return spec.tiers[tier].map((item, idx) => {
      const isEng = Boolean(item.isEngineer);
      const basePerf = Math.max(1, Math.round(target.avgPerfGain * SLOT_PERF_MULT[idx]));
      const engBonus = isEng ? Math.max(0, Math.round(skillBoost * (tier >= 4 ? 1 : 0.5))) : 0;
      const roundedCost =
        Math.round((target.cost * tierCostMult * SLOT_COST_MULT[idx]) / 5000) * 5000;
      return {
        id: isEng ? `t${tier}_eng` : `t${tier}_${idx}`,
        tier,
        label: isEng ? `${chiefLastName}: ${item.label}` : item.label,
        isEngineer: isEng,
        perfBonus: basePerf + engBonus,
        maxPerfBonus: target.maxPerfBonus,
        relDelta: isEng ? item.relDelta + relBoost : item.relDelta,
        daysDelta: idx === 2 ? 1 : 0,
        riskPoints: item.riskPoints,
        cost: roundedCost,
      };
    });
  };

  return {
    1: mapTier(1),
    2: mapTier(2),
    3: mapTier(3),
    4: mapTier(4),
    5: mapTier(5),
  };
}

function PartTechnicalSvg({ type, active }: { type: PartType; active: boolean }) {
  const stroke = active ? '#fb923c' : '#a1a1aa';
  const accent = active ? '#f97316' : '#52525b';
  switch (type) {
    case PartType.MOTORE:
      return (
        <svg viewBox="0 0 64 42" className="w-11 h-7 shrink-0">
          <rect x="14" y="10" width="36" height="22" rx="4" fill="#18181b" stroke={stroke} strokeWidth="2" />
          <path d="M18 10 L22 4 L42 4 L46 10" fill="none" stroke={accent} strokeWidth="2" />
          <circle cx="24" cy="21" r="4" fill="none" stroke={stroke} strokeWidth="1.8" />
          <circle cx="34" cy="21" r="4" fill="none" stroke={stroke} strokeWidth="1.8" />
          <path d="M44 16 L54 12 M44 26 L54 30" stroke={accent} strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case PartType.CAMBIO:
      return (
        <svg viewBox="0 0 64 42" className="w-11 h-7 shrink-0">
          <circle cx="23" cy="21" r="10" fill="#18181b" stroke={stroke} strokeWidth="2" />
          <circle cx="42" cy="21" r="7" fill="#18181b" stroke={accent} strokeWidth="2" />
          <circle cx="23" cy="21" r="3" fill={accent} />
          <circle cx="42" cy="21" r="2.5" fill={stroke} />
          <path d="M11 21 L13 21 M33 21 L35 21 M49 21 L54 21" stroke={stroke} strokeWidth="2" />
        </svg>
      );
    case PartType.FRENI:
      return (
        <svg viewBox="0 0 64 42" className="w-11 h-7 shrink-0">
          <circle cx="32" cy="21" r="14" fill="#18181b" stroke={stroke} strokeWidth="2.2" />
          <circle cx="32" cy="21" r="7" fill="none" stroke="#52525b" strokeWidth="1.5" strokeDasharray="3 2" />
          <path d="M40 9 A14 14 0 0 1 46 25 L39 23 A7 7 0 0 0 36 15 Z" fill={accent} />
        </svg>
      );
    case PartType.SOSPENSIONI:
      return (
        <svg viewBox="0 0 64 42" className="w-11 h-7 shrink-0">
          <path d="M12 10 L32 21 L12 32" fill="none" stroke={stroke} strokeWidth="2.2" strokeLinejoin="round" />
          <path d="M52 10 L32 21 L52 32" fill="none" stroke={stroke} strokeWidth="2.2" strokeLinejoin="round" />
          <line x1="25" y1="8" x2="39" y2="34" stroke={accent} strokeWidth="3" strokeLinecap="round" />
        </svg>
      );
    case PartType.ALETTONE_ANT:
      return (
        <svg viewBox="0 0 64 42" className="w-11 h-7 shrink-0">
          <path d="M8 14 L56 14 L52 24 L12 24 Z" fill="#18181b" stroke={stroke} strokeWidth="2" />
          <path d="M14 27 L50 27 L47 33 L17 33 Z" fill="none" stroke={accent} strokeWidth="2" />
          <line x1="8" y1="10" x2="8" y2="32" stroke={accent} strokeWidth="2.5" />
          <line x1="56" y1="10" x2="56" y2="32" stroke={accent} strokeWidth="2.5" />
        </svg>
      );
    case PartType.ALETTONE_POST:
      return (
        <svg viewBox="0 0 64 42" className="w-11 h-7 shrink-0">
          <rect x="12" y="8" width="40" height="8" rx="2" fill={accent} />
          <rect x="12" y="18" width="40" height="7" rx="2" fill="#18181b" stroke={stroke} strokeWidth="1.8" />
          <line x1="12" y1="7" x2="12" y2="35" stroke={stroke} strokeWidth="2.2" />
          <line x1="52" y1="7" x2="52" y2="35" stroke={stroke} strokeWidth="2.2" />
          <line x1="26" y1="25" x2="26" y2="35" stroke={stroke} strokeWidth="2" />
          <line x1="38" y1="25" x2="38" y2="35" stroke={stroke} strokeWidth="2" />
        </svg>
      );
  }
}

function HexRadarSvg({
  stats1,
  stats2,
  color1,
  color2,
  label1,
  label2,
}: {
  stats1: CarRadarStats;
  stats2: CarRadarStats;
  color1: string;
  color2: string;
  label1: string;
  label2: string;
}) {
  const axes: Array<{ key: keyof CarRadarStats; label: string; angleDeg: number }> = [
    { key: 'velMax', label: 'Vel. Max', angleDeg: -90 },
    { key: 'accelerazione', label: 'Accel.', angleDeg: -30 },
    { key: 'frenata', label: 'Frenata', angleDeg: 30 },
    { key: 'curveLente', label: 'C. Lente', angleDeg: 90 },
    { key: 'curveMedie', label: 'C. Medie', angleDeg: 150 },
    { key: 'curveVeloci', label: 'C. Veloci', angleDeg: 210 },
  ];

  const cx = 120;
  const cy = 105;
  const maxR = 68;

  const toPt = (angleDeg: number, normVal: number) => {
    const rad = (angleDeg * Math.PI) / 180;
    const r = (normVal / 100) * maxR;
    return `${(cx + Math.cos(rad) * r).toFixed(1)},${(cy + Math.sin(rad) * r).toFixed(1)}`;
  };

  const polyPoints = (stats: CarRadarStats) =>
    axes.map((ax) => toPt(ax.angleDeg, stats[ax.key])).join(' ');

  return (
    <div className="flex flex-col items-center">
      <svg viewBox="0 0 240 212" className="w-full max-w-[235px] h-auto">
        {[35, 65, 100].map((ring) => (
          <polygon
            key={ring}
            points={axes.map((ax) => toPt(ax.angleDeg, ring)).join(' ')}
            fill="none"
            stroke="#ffffff1a"
            strokeWidth="1"
          />
        ))}
        {axes.map((ax) => {
          const end = toPt(ax.angleDeg, 100);
          const [ex, ey] = end.split(',').map(Number);
          const rad = (ax.angleDeg * Math.PI) / 180;
          const lx = cx + Math.cos(rad) * (maxR + 20);
          const ly = cy + Math.sin(rad) * (maxR + 15);
          return (
            <g key={ax.key}>
              <line x1={cx} y1={cy} x2={ex} y2={ey} stroke="#ffffff1c" strokeWidth="1" />
              <text
                x={lx}
                y={ly}
                textAnchor="middle"
                dominantBaseline="middle"
                fill="#a1a1aa"
                fontSize="8.5"
                fontWeight="600"
              >
                {ax.label}
              </text>
            </g>
          );
        })}

        <polygon
          points={polyPoints(stats2)}
          fill={`${color2}28`}
          stroke={color2}
          strokeWidth="1.6"
        />
        <polygon
          points={polyPoints(stats1)}
          fill={`${color1}3a`}
          stroke={color1}
          strokeWidth="2"
        />
      </svg>
      <div className="flex items-center gap-4 text-[10px] text-zinc-300 -mt-1">
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: color1 }} />
          Auto 1 ({label1})
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: color2 }} />
          Auto 2 ({label2})
        </span>
      </div>
    </div>
  );
}

export default function CarSection({
  career,
  activeTab,
  onChangeTab,
  onUpdateLivery,
  onStartDesign,
  onAssignMechanics,
  onSetFactoryPriority,
  onEquipPart,
  onClose,
}: CarSectionProps) {
  const team = getPlayerTeam(career);
  const { starter1, starter2 } = getPlayerDrivers(career);
  const [camPreset, setCamPreset] = useState<'THREE_QUARTER' | 'FRONT' | 'SIDE' | 'TOP'>('THREE_QUARTER');
  const [previewCompound, setPreviewCompound] = useState<TireCompound>(TireCompound.SOFT);

  const [designPartType, setDesignPartType] = useState<PartType>(PartType.MOTORE);
  const [designScreenOpen, setDesignScreenOpen] = useState<boolean>(false);
  const [selectedSlots, setSelectedSlots] = useState<Partial<Record<1 | 2 | 3 | 4 | 5, string>>>({
    1: 't1_1',
  });
  const [fitTypeFilter, setFitTypeFilter] = useState<PartType>(PartType.MOTORE);
  const [fitTargetSlot, setFitTargetSlot] = useState<1 | 2>(1);

  const getPartGradeBadge = (part: CarPart): { label: string; badgeClass: string } => {
    if (!part.grade) {
      return {
        label: 'Base',
        badgeClass: 'bg-zinc-800/90 text-zinc-300 border-zinc-600/60',
      };
    }
    const band = TIER_BANDS.find((b) => b.grade === part.grade);
    const label = band ? GRADE_DISPLAY_LABELS[band.tier] : part.grade;
    return {
      label,
      badgeClass: band?.badgeClass ?? 'bg-zinc-800 text-zinc-200 border-white/15',
    };
  };

  const designCenterLv = getBuildingLevel(career, 'centroDesign');
  const factoryLv = getBuildingLevel(career, 'fabbrica');
  const windTunnelLv = getBuildingLevel(career, 'galleriaVento');
  const telemetryLv = getBuildingLevel(career, 'centroTelemetria');
  const testTrackLv = getBuildingLevel(career, 'pistaTest');
  const maxMechs = getMaxMechanicSlots(career);
  const usedMechs = getUsedMechanicSlots(career.parts);

  const tierDesignMult = getTierEconomyScale(team.tier).partDesignMult;
  const gmaCostDiscount = isGmaRuleActive(career, 'DESIGN_COST_CAP') ? 0.85 : 1;
  const chiefEng = career.staff.find(
    (s) => s.teamId === career.playerTeamId && s.role === 'CHIEF_ENGINEER'
  );
  const chiefLastName = chiefEng ? chiefEng.name.split(' ').slice(-1)[0] : 'Ingegnere';
  const chiefSkill = chiefEng?.skillDesign ?? 10;
  const chiefRel = chiefEng?.skillReliability ?? 10;
  const chiefDaysBonus = chiefEng && chiefSkill >= 12 ? Math.floor((chiefSkill - 10) / 3) : 0;

  const currentPartSpec = PART_DESIGN_SPECS[designPartType];
  const tierElementsMap = useMemo(
    () => buildTierElements(designPartType, chiefLastName, chiefSkill, chiefRel, tierDesignMult),
    [designPartType, chiefLastName, chiefSkill, chiefRel, tierDesignMult]
  );

  // Determine which HQ building matches any component category
  const getPartBuildingInfo = (pt: PartType) => {
    if (pt === PartType.ALETTONE_ANT || pt === PartType.ALETTONE_POST) {
      return { name: 'Galleria del Vento', lv: windTunnelLv, bonus: (windTunnelLv - 1) * 4 };
    }
    if (pt === PartType.MOTORE || pt === PartType.CAMBIO) {
      return { name: 'Centro Telemetria', lv: telemetryLv, bonus: (telemetryLv - 1) * 4 };
    }
    return { name: 'Pista Test', lv: testTrackLv, bonus: (testTrackLv - 1) * 4 };
  };

  const partBuildingInfo = useMemo(
    () => getPartBuildingInfo(designPartType),
    [designPartType, windTunnelLv, telemetryLv, testTrackLv]
  );

  // Checks whether at least 1 component of the required grade (or higher) was ACTUALLY DESIGNED & COMPLETED
  // in this category (starting baseline chassis parts have grade === undefined and do NOT count as built).
  const hasBuiltGradeForPart = (pt: PartType, reqTier: 1 | 2 | 3 | 4 | 5): boolean => {
    const reqGrade = TIER_BANDS.find((b) => b.tier === reqTier)?.grade;
    return career.parts.some(
      (p) => p.type === pt && Boolean(p.grade) && (p.grade === reqGrade || p.specLevel >= reqTier)
    );
  };

  // Real HQ + Chief Engineer + strict sequential progression rules per tier & category (NORMALE -> BUONO -> OTTIMO -> EPICO -> LEGGENDARIO)
  const getTierUnlockStatusForPart = (
    pt: PartType,
    tier: 1 | 2 | 3 | 4 | 5
  ): { unlocked: boolean; reason: string; lockKind?: 'HQ' | 'SEQUENCE' } => {
    if (tier === 1) return { unlocked: true, reason: 'Slot attivo' };

    const prevTier = (tier - 1) as 1 | 2 | 3 | 4;
    const prevGrade = TIER_BANDS.find((b) => b.tier === prevTier)?.grade ?? 'NORMALE';
    const hasPrevBuilt = hasBuiltGradeForPart(pt, prevTier);

    if (tier === 2) {
      if (!hasPrevBuilt) {
        return {
          unlocked: false,
          reason: `Richiede prima la costruzione di un componente ${prevGrade}`,
          lockKind: 'SEQUENCE',
        };
      }
      return { unlocked: true, reason: 'Slot attivo' };
    }

    const bInfo = getPartBuildingInfo(pt);
    let hqUnlocked = true;
    let hqShort = '';
    let hqReason = '';
    if (tier === 3) {
      hqUnlocked = designCenterLv >= 2 || bInfo.lv >= 2;
      hqShort = `Centro Design Lv.2 o ${bInfo.name} Lv.2`;
      hqReason = `Richiede Centro Design Lv.2 o ${bInfo.name} Lv.2`;
    } else if (tier === 4) {
      hqUnlocked = designCenterLv >= 3 || bInfo.lv >= 3;
      hqShort = `Centro Design Lv.3 o ${bInfo.name} Lv.3`;
      hqReason = `Richiede Centro Design Lv.3 o ${bInfo.name} Lv.3`;
    } else {
      hqUnlocked = designCenterLv >= 4 || bInfo.lv >= 4;
      hqShort = `Centro Design Lv.4 o ${bInfo.name} Lv.4`;
      hqReason = `Richiede Centro Design Lv.4 o ${bInfo.name} Lv.4`;
    }

    if (!hasPrevBuilt && !hqUnlocked) {
      return {
        unlocked: false,
        reason: `Richiede prima un componente ${prevGrade} + ${hqShort}`,
        lockKind: 'SEQUENCE',
      };
    }

    if (!hasPrevBuilt) {
      return {
        unlocked: false,
        reason: `Richiede prima la costruzione di un componente ${prevGrade}`,
        lockKind: 'SEQUENCE',
      };
    }

    if (!hqUnlocked) {
      return { unlocked: false, reason: hqReason, lockKind: 'HQ' };
    }

    return { unlocked: true, reason: 'Sbloccato' };
  };

  const getHqMaxTierForPart = (pt: PartType): 1 | 2 | 3 | 4 | 5 => {
    const bInfo = getPartBuildingInfo(pt);
    if (designCenterLv >= 4 || bInfo.lv >= 4) return 5;
    if (designCenterLv >= 3 || bInfo.lv >= 3) return 4;
    if (designCenterLv >= 2 || bInfo.lv >= 2) return 3;
    return 2;
  };

  const getTierUnlockStatus = (tier: 1 | 2 | 3 | 4 | 5) =>
    getTierUnlockStatusForPart(designPartType, tier);

  // Compute aggregated stats for selected elements in the 5-Tier Part Design Screen
  const chosenElements = useMemo(() => {
    const list: DesignElementOption[] = [];
    ([1, 2, 3, 4, 5] as const).forEach((tier) => {
      const id = selectedSlots[tier];
      if (!id) return;
      if (!getTierUnlockStatusForPart(designPartType, tier).unlocked) return;
      const found = tierElementsMap[tier].find((el) => el.id === id);
      if (found) list.push(found);
    });
    return list;
  }, [
    selectedSlots,
    tierElementsMap,
    designPartType,
    career.parts,
    designCenterLv,
    factoryLv,
    windTunnelLv,
    telemetryLv,
    testTrackLv,
    chiefSkill,
  ]);

  const bestExistingForDesign = Math.max(
    ...career.parts.filter((p) => p.type === designPartType).map((p) => p.performance),
    260
  );

  const designAggregates = useMemo(() => {
    const elemPerf = chosenElements.reduce((s, el) => s + el.perfBonus, 0);
    const maxPerfBonus = chosenElements.reduce((s, el) => s + el.maxPerfBonus, 0);
    const relDelta = chosenElements.reduce((s, el) => s + el.relDelta, 0);
    const elemDays = chosenElements.reduce((s, el) => s + el.daysDelta, 0);
    const riskPoints = chosenElements.reduce((s, el) => s + el.riskPoints, 0);
    const rawCost = chosenElements.reduce((s, el) => s + el.cost, 0);

    const highestTier = chosenElements.reduce<1 | 2 | 3 | 4 | 5>(
      (mx, el) => (el.tier > mx ? el.tier : mx),
      1
    );
    const gradeDays = PART_GRADE_TARGETS[highestTier].days;

    const perfGain = elemPerf + (chosenElements.length > 0 ? partBuildingInfo.bonus : 0);
    const totalCost = Math.round(rawCost * gmaCostDiscount);
    const totalDays =
      chosenElements.length === 0
        ? 0
        : Math.max(5, gradeDays + elemDays - Math.max(0, designCenterLv - 1) - chiefDaysBonus);
    const attainedGrade = TIER_BANDS.find((b) => b.tier === highestTier)?.grade ?? 'NORMALE';
    const projReliability = Math.max(30, Math.min(94, Math.round(64 + relDelta)));

    return {
      perfGain,
      maxPerfBonus,
      relDelta,
      projReliability,
      riskPoints,
      totalCost,
      totalDays,
      highestTier,
      attainedGrade,
    };
  }, [chosenElements, partBuildingInfo.bonus, gmaCostDiscount, designCenterLv, chiefDaysBonus]);

  const partTypes = Object.values(PartType);
  const tierTeams = career.teams.filter((t) => t.tier === team.tier);

  const getPartBenchmark = (pt: PartType) => {
    const partsOfType = career.parts.filter((p) => p.type === pt);
    const minCatPt = CATEGORY_PERF_RANGES[team.tier].minPt;
    const playerBest =
      partsOfType.length > 0
        ? Math.max(...partsOfType.map((p) => p.performance))
        : minCatPt;
    const allEntries = tierTeams.map((t) => ({
      teamId: t.id,
      shortCode: t.shortCode,
      teamName: t.name,
      isPlayer: t.id === team.id,
      score: t.id === team.id ? playerBest : Math.round((t.carBaseStats[pt] ?? 40) * 10),
    }));
    allEntries.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.isPlayer ? -1 : b.isPlayer ? 1 : 0;
    });
    const rank = Math.max(1, allEntries.findIndex((e) => e.isPlayer) + 1);
    const totalTeams = allEntries.length;
    const leader = allEntries[0];
    const second = allEntries[1];
    const tierMax = leader?.score ?? playerBest;
    const tierMin = allEntries[allEntries.length - 1]?.score ?? minCatPt;
    const tierAvg = Math.round(
      allEntries.reduce((s, v) => s + v.score, 0) / Math.max(1, allEntries.length)
    );
    const gapToLeader = playerBest - tierMax; // <= 0 unless leader
    const leadOverSecond = rank === 1 && second ? playerBest - second.score : 0;

    return {
      playerBest,
      tierAvg,
      tierMax,
      tierMin,
      rank,
      totalTeams,
      leaderName: leader?.shortCode ?? '---',
      leaderFullName: leader?.teamName ?? '',
      gapToLeader,
      leadOverSecond,
    };
  };

  const getRankBadgeStyle = (rank: number) => {
    if (rank === 1) {
      return {
        hex: '#f59e0b',
        badge: 'bg-amber-500/20 text-amber-300 border-amber-400/70',
        border: 'border-amber-500/55 hover:border-amber-400',
        bar: 'bg-amber-500',
      };
    }
    if (rank <= 3) {
      return {
        hex: '#10b981',
        badge: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/70',
        border: 'border-emerald-500/45 hover:border-emerald-400',
        bar: 'bg-emerald-500',
      };
    }
    if (rank <= 7) {
      return {
        hex: '#38bdf8',
        badge: 'bg-sky-500/20 text-sky-200 border-sky-400/65',
        border: 'border-sky-400/35 hover:border-sky-300',
        bar: 'bg-sky-400',
      };
    }
    return {
      hex: '#ef4444',
      badge: 'bg-rose-500/20 text-rose-300 border-rose-500/70',
      border: 'border-rose-500/45 hover:border-rose-400',
      bar: 'bg-rose-500',
    };
  };

  const gridCompareData = useMemo(() => {
    const byPart = {} as Record<PartType, ReturnType<typeof getPartBenchmark>>;
    partTypes.forEach((pt) => {
      byPart[pt] = getPartBenchmark(pt);
    });
    const overallScores = tierTeams
      .map((t) => {
        const avgPt =
          t.id === team.id
            ? Math.round(
                partTypes.reduce((sum, pt) => sum + byPart[pt].playerBest, 0) / partTypes.length
              )
            : Math.round(
                (partTypes.reduce((sum, pt) => sum + (t.carBaseStats[pt] ?? 40), 0) /
                  partTypes.length) *
                  10
              );
        return { teamId: t.id, isPlayer: t.id === team.id, avgPt };
      })
      .sort((a, b) => (b.avgPt !== a.avgPt ? b.avgPt - a.avgPt : a.isPlayer ? -1 : 1));
    const overallRank = Math.max(1, overallScores.findIndex((s) => s.isPlayer) + 1);
    const playerOverallPt = overallScores.find((s) => s.isPlayer)?.avgPt ?? 260;
    const leaderOverallPt = overallScores[0]?.avgPt ?? playerOverallPt;
    return {
      byPart,
      overallRank,
      totalTeams: overallScores.length,
      playerOverallPt,
      leaderOverallPt,
    };
  }, [career.parts, career.teams, team.id, team.tier]);

  const handleOpenPartDesign = (pt: PartType) => {
    setDesignPartType(pt);
    setSelectedSlots({ 1: 't1_1' });
    setDesignScreenOpen(true);
  };

  const handleToggleElement = (tier: 1 | 2 | 3 | 4 | 5, elementId: string) => {
    if (!getTierUnlockStatusForPart(designPartType, tier).unlocked) return;
    setSelectedSlots((prev) => (prev[tier] === elementId ? {} : { [tier]: elementId }));
  };

  const factoryPriority = career.factoryReliabilityPriority ?? 50;
  const totalFactoryEtaDays = estimateTotalFactoryDays(career);

  const radar1 = getCarRadarStats(career, 1);
  const radar2 = getCarRadarStats(career, 2);

  const sectionTitle =
    activeTab === 'DESIGN' && designScreenOpen
      ? `Progetta ${getPartLabel(designPartType)}`
      : 'Auto';

  return (
    <FullscreenSectionShell
      title={sectionTitle}
      icon={CarFront}
      budget={team.budget}
      backgroundImage={
        activeTab === 'DESIGN' || activeTab === 'FACTORY'
          ? '/images/factory-windtunnel.webp'
          : '/images/garage-hq.webp'
      }
      onBack={
        activeTab === 'DESIGN' && designScreenOpen
          ? () => setDesignScreenOpen(false)
          : undefined
      }
      onClose={onClose}
      headerLeftExtra={
        <div className="flex items-center gap-0.5 bg-zinc-900/90 border border-white/10 rounded-lg p-0.5 shrink-0">
          {[
            { id: 'DESIGN' as const, label: 'Progetta', icon: Sparkles },
            { id: 'FIT' as const, label: 'Monta', icon: Settings2 },
            { id: 'FACTORY' as const, label: 'Migliora', icon: Hammer },
            { id: 'GRID_COMPARE' as const, label: 'Confronto Griglia', icon: BarChart3 },
            { id: 'SHOWROOM' as const, label: 'Livrea 3D', icon: Palette },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => {
                  if (tab.id !== 'DESIGN') setDesignScreenOpen(false);
                  onChangeTab(tab.id);
                }}
                className={`px-2 py-0.5 rounded text-xs font-medium flex items-center gap-1 whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
                  active
                    ? 'bg-orange-500 text-zinc-950 font-semibold'
                    : 'text-zinc-300 hover:text-white'
                }`}
              >
                <Icon className="w-3 h-3 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      }
      headerRightExtra={
        <span className="text-[11px] text-zinc-300 font-mono-tabular whitespace-nowrap">
          Auto 1: <strong className="text-white">{getCarRatingForSlot(career, 1)}</strong> · Auto 2:{' '}
          <strong className="text-white">{getCarRatingForSlot(career, 2)}</strong> · Mecc.{' '}
          <strong className="text-orange-400">{usedMechs}/{maxMechs}</strong>
        </span>
      }
    >
      {/* TAB 1: PROGETTA COMPONENTI (Overview -> Dedicated 2-Area 5-Tier Part Design Screen) */}
      {activeTab === 'DESIGN' && !designScreenOpen && (
        <div className="flex-1 min-h-0 overflow-y-auto panel-scroll p-3 flex flex-col gap-3">
          {/* Active Design Job Status Banner (if in progress) */}
          {career.activeDesignJob && (
            <div className="bg-zinc-950/90 border border-orange-500/50 rounded-2xl p-3 flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <PartTechnicalSvg type={career.activeDesignJob.type} active />
                <div>
                  <div className="text-[11px] font-semibold text-orange-400">
                    Progetto Attivo in Corso ({career.activeDesignJob.grade ?? `Spec-Lv.${career.activeDesignJob.specLevel}`})
                  </div>
                  <div className="text-sm font-bold text-white">
                    {getPartLabel(career.activeDesignJob.type)} · Target Prest.{' '}
                    <span className="font-mono-tabular text-emerald-400">
                      {career.activeDesignJob.targetPerformance}
                    </span>{' '}
                    · Affid.{' '}
                    <span className="font-mono-tabular text-zinc-200">
                      {career.activeDesignJob.targetReliability}%
                    </span>
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <div className="w-36">
                  <div className="flex justify-between text-[11px] font-mono-tabular text-zinc-300 mb-1">
                    <span>Avanzamento</span>
                    <span className="text-orange-300 font-bold">
                      -{career.activeDesignJob.daysLeft}g / {career.activeDesignJob.daysTotal}g
                    </span>
                  </div>
                  <div className="w-full h-2 bg-zinc-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-orange-500 rounded-full"
                      style={{
                        width: `${Math.round(
                          ((career.activeDesignJob.daysTotal - career.activeDesignJob.daysLeft) /
                            career.activeDesignJob.daysTotal) *
                            100
                        )}%`,
                      }}
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Top Comparative Performance Chart vs Grid */}
          <div className="bg-zinc-950/88 border border-white/10 rounded-2xl p-3.5 shrink-0">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-zinc-200">
                Confronto Prestazioni vs Griglia {team.tier}
              </span>
              <span className="text-[11px] text-zinc-400">
                Linea bianca = Media Griglia · Barra Arancio = Tua Migliore Specifica
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
              {partTypes.map((pt) => {
                const { playerBest, tierAvg, tierMax } = getPartBenchmark(pt);
                const pct = Math.min(100, Math.round((playerBest / Math.max(1000, tierMax + 40)) * 100));
                const avgPct = Math.min(100, Math.round((tierAvg / Math.max(1000, tierMax + 40)) * 100));
                return (
                  <div key={pt} className="bg-zinc-900/70 border border-white/10 rounded-xl p-2">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="text-zinc-300 truncate">{getPartLabel(pt)}</span>
                      <span className="font-mono-tabular font-bold text-white">{playerBest}</span>
                    </div>
                    <div className="relative w-full h-2 bg-zinc-800 rounded-full mt-1.5 overflow-hidden">
                      <div className="h-full bg-orange-500 rounded-full" style={{ width: `${pct}%` }} />
                      <div
                        className="absolute top-0 bottom-0 w-0.5 bg-white/85"
                        style={{ left: `${avgPct}%` }}
                      />
                    </div>
                    <div className="text-[9px] text-zinc-500 font-mono-tabular mt-1">
                      Media {tierAvg} · Top {tierMax}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 6 Clickable Component Selector Cards opening Dedicated Part Design Screen */}
          <div className="grid grid-cols-2 md:grid-cols-3 gap-2.5 flex-1 min-h-[210px]">
            {partTypes.map((pt) => {
              const bestPart = [...career.parts]
                .filter((p) => p.type === pt)
                .sort((a, b) => b.performance - a.performance)[0];
              const { tierAvg, tierMax } = getPartBenchmark(pt);
              const spec = PART_DESIGN_SPECS[pt];
              const highestUnlockedTier = ([5, 4, 3, 2, 1] as const).find(
                (t) => getTierUnlockStatusForPart(pt, t).unlocked
              ) ?? 1;
              const hqMaxTier = getHqMaxTierForPart(pt);
              const nextSequenceLock = ([2, 3, 4, 5] as const)
                .map((t) => ({ tier: t, status: getTierUnlockStatusForPart(pt, t) }))
                .find((entry) => !entry.status.unlocked && entry.status.lockKind === 'SEQUENCE');
              const highestUnlockedBand = TIER_BANDS.find((b) => b.tier === highestUnlockedTier);
              const hqMaxBand = TIER_BANDS.find((b) => b.tier === hqMaxTier);
              return (
                <button
                  key={pt}
                  onClick={() => handleOpenPartDesign(pt)}
                  className="bg-zinc-950/88 hover:bg-zinc-900/95 border border-white/10 hover:border-orange-500/70 rounded-2xl p-3.5 text-left transition-colors flex flex-col justify-between gap-2 cursor-pointer group"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <PartTechnicalSvg type={pt} active={false} />
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-white group-hover:text-orange-300 transition-colors truncate">
                          {getPartLabel(pt)}
                        </div>
                        <div className="text-[11px] text-zinc-400 font-mono-tabular">
                          Migliore: <span className="text-emerald-400 font-semibold">{bestPart?.performance ?? 260}</span>{' '}
                          <span className="text-zinc-500">/ Max {bestPart?.maxPerformance ?? 290}</span>
                        </div>
                        <div className="text-[10px] text-orange-300/90 font-medium truncate">
                          Focus: {spec.statBonusLabel} · Base{' '}
                          {formatMoney(
                            Math.round((PART_GRADE_TARGETS[1].cost * tierDesignMult * gmaCostDiscount) / 5000) * 5000
                          )}{' '}
                          / {PART_GRADE_TARGETS[1].days}g
                        </div>
                      </div>
                    </div>
                    <span className="px-2 py-1 rounded-lg bg-orange-500/15 border border-orange-500/40 text-orange-300 text-[11px] font-bold shrink-0 group-hover:bg-orange-500 group-hover:text-zinc-950 transition-colors">
                      Progetta ▶
                    </span>
                  </div>

                  <div className="flex flex-col gap-1.5 pt-2 border-t border-white/10">
                    <div className="flex items-center justify-between gap-2 text-[10px]">
                      <span className="text-zinc-400 truncate">
                        Attivo:{' '}
                        <strong className={highestUnlockedBand?.colorText ?? 'text-emerald-400'}>
                          {GRADE_DISPLAY_LABELS[highestUnlockedTier]}
                        </strong>
                        <span className="text-zinc-600 mx-1">·</span>
                        <span>Tetto HQ: </span>
                        <strong className={hqMaxBand?.colorText ?? 'text-cyan-400'}>
                          {GRADE_DISPLAY_LABELS[hqMaxTier]}
                        </strong>
                      </span>
                      <span className="font-mono-tabular text-zinc-400 shrink-0">
                        Media {tierAvg} · Top {tierMax}
                      </span>
                    </div>
                    {nextSequenceLock && (
                      <div className="flex items-center gap-1.5 px-2 py-1 rounded bg-zinc-900/90 border border-white/10 text-[10px] text-amber-300/95 leading-tight">
                        <Lock className="w-3 h-3 shrink-0" />
                        <span className="truncate">
                          {GRADE_DISPLAY_LABELS[nextSequenceLock.tier]}: {nextSequenceLock.status.reason}
                        </span>
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* DEDICATED 2-AREA PART DESIGN SCREEN (1:1 Motorsport Manager PC — Fixed 2 Columns) */}
      {activeTab === 'DESIGN' && designScreenOpen && (
        <div className="flex-1 min-h-0 grid grid-cols-12 overflow-hidden">
          {/* LEFT AREA (col-span-8): 5-Tier Matrix & Chief Engineer Elements */}
          <div className="col-span-8 h-full min-h-0 overflow-y-auto panel-scroll p-2.5 pr-2 space-y-1.5">
            <div className="flex items-center justify-between gap-2 bg-zinc-950/90 border border-white/10 rounded-lg px-2.5 py-1.5">
              <div className="flex items-center gap-2 min-w-0">
                <PartTechnicalSvg type={designPartType} active />
                <div className="text-[11px] text-zinc-300 truncate">
                  <strong className="text-orange-300">{currentPartSpec.statBonusLabel}</strong> ·{' '}
                  {partBuildingInfo.name} Lv.{partBuildingInfo.lv}:{' '}
                  <span className="text-emerald-400 font-mono-tabular font-bold">+{partBuildingInfo.bonus} Prest.</span>
                </div>
              </div>
              <div className="flex items-center gap-1 overflow-x-auto no-scrollbar shrink-0">
                {partTypes.map((pt) => (
                  <button
                    key={pt}
                    onClick={() => {
                      setDesignPartType(pt);
                      setSelectedSlots({ 1: 't1_1' });
                    }}
                    className={`px-2 py-0.5 rounded text-[10px] font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                      designPartType === pt
                        ? 'bg-orange-500 text-zinc-950'
                        : 'bg-zinc-900 text-zinc-400 hover:text-white'
                    }`}
                  >
                    {getPartLabel(pt)}
                  </button>
                ))}
              </div>
            </div>

            {TIER_BANDS.map((band) => {
              const unlock = getTierUnlockStatus(band.tier);
              const elements = tierElementsMap[band.tier];
              const selectedInTier = selectedSlots[band.tier];

              return (
                <div
                  key={band.tier}
                  className={`rounded-lg border py-1.5 px-2 transition-colors flex items-stretch gap-2 ${
                    unlock.unlocked
                      ? 'bg-zinc-950/90 border-white/10'
                      : 'bg-zinc-950/55 border-white/5 opacity-75'
                  }`}
                >
                  {/* Colored Grade Label on the Left */}
                  <div className="w-24 sm:w-28 shrink-0 flex items-center gap-1.5 pr-1 border-r border-white/10">
                    <span className={`w-1.5 self-stretch rounded-full ${band.colorBar}`} />
                    <div className="min-w-0">
                      <div className={`text-[11px] font-display font-extrabold tracking-wide leading-tight truncate ${band.colorText}`}>
                        {band.grade}
                      </div>
                      <div className="text-[9px] text-zinc-500 font-mono-tabular leading-tight">
                        {unlock.unlocked ? (selectedInTier ? 'Slot attivo' : `Slot ${band.tier}`) : 'Bloccato'}
                      </div>
                    </div>
                  </div>

                  {/* Right side of band: 3 Elements + 1 Engineer Element in 4 columns */}
                  {unlock.unlocked ? (
                    <div className="flex-1 min-w-0 grid grid-cols-4 gap-1.5">
                      {elements.map((el) => {
                        const isSelected = selectedInTier === el.id;
                        return (
                          <button
                            key={el.id}
                            onClick={() => handleToggleElement(band.tier, el.id)}
                            className={`px-2 py-1 rounded border text-left transition-colors cursor-pointer flex flex-col justify-between gap-0.5 min-w-0 ${
                              isSelected
                                ? `${band.colorBg} ${band.colorBorder} text-white`
                                : el.isEngineer
                                  ? 'bg-zinc-900/90 border-amber-500/25 hover:border-amber-400/60 text-zinc-200'
                                  : 'bg-zinc-900/75 border-white/10 hover:border-white/25 text-zinc-200'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1 min-w-0">
                              <span className="text-[11px] font-bold leading-tight truncate">
                                {el.label}
                              </span>
                              {el.isEngineer && (
                                <span className="text-[8px] font-bold px-1 rounded bg-amber-500/20 text-amber-300 shrink-0">
                                  ING
                                </span>
                              )}
                            </div>

                            <div className="flex items-center justify-between gap-1 text-[10px] font-mono-tabular leading-tight">
                              <span className="text-violet-300 font-semibold">
                                +{el.perfBonus}P
                              </span>
                              <span className={el.relDelta >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                                {el.relDelta >= 0 ? `+${el.relDelta}%` : `${el.relDelta}%`}
                              </span>
                              <span className="text-zinc-400">
                                {PART_GRADE_TARGETS[band.tier].days + el.daysDelta}g
                              </span>
                            </div>

                            <div className="flex items-center justify-between gap-1 pt-0.5 border-t border-white/10 text-[10px] font-mono-tabular leading-tight">
                              <span className="text-amber-300 font-semibold truncate">
                                {formatMoney(Math.round(el.cost * gmaCostDiscount))}
                              </span>
                              {el.riskPoints > 0 ? (
                                <span className="text-rose-400 font-bold flex items-center gap-0.5 shrink-0">
                                  <ShieldAlert className="w-2.5 h-2.5" />+{el.riskPoints}
                                </span>
                              ) : (
                                <span className="text-zinc-500 text-[9px] shrink-0">+{el.maxPerfBonus}M</span>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="flex-1 min-w-0 flex items-center gap-2 px-3 py-2 rounded-lg bg-zinc-900/95 border border-white/10 text-[11px] font-medium leading-snug text-zinc-300 select-none">
                      <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span>{unlock.reason}</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* RIGHT AREA (col-span-4): Compact 5 Slots, Grade, Perf/Rel Bars, Risk & Fixed Bottom Actions */}
          <div className="col-span-4 h-full min-h-0 flex flex-col justify-between bg-[#14181f] border-l border-white/10 p-2.5 gap-2">
            {/* Top: 5 Slots (S1..S5) in one compact row */}
            <div className="space-y-1.5 shrink-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-zinc-300">
                  Slot Attivi ({chosenElements.length}/5)
                </span>
                <span className="text-[10px] font-mono-tabular text-zinc-400">
                  {getPartLabel(designPartType)}
                </span>
              </div>
              <div className="grid grid-cols-5 gap-1">
                {TIER_BANDS.map((band) => {
                  const activeId = selectedSlots[band.tier];
                  const unlocked = getTierUnlockStatus(band.tier).unlocked;
                  return (
                    <div
                      key={band.tier}
                      className={`h-7 rounded border flex items-center justify-center text-[10px] font-mono-tabular font-bold ${
                        !unlocked
                          ? 'bg-zinc-950/80 border-white/5 text-zinc-600'
                          : activeId
                            ? `${band.colorBg} ${band.colorBorder} ${band.colorText}`
                            : 'bg-zinc-900/70 border-white/10 text-zinc-500'
                      }`}
                    >
                      {unlocked ? `S${band.tier}` : <Lock className="w-3 h-3" />}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Center: Attained Grade Badge, Performance & Reliability Bars, Infringement Risk */}
            <div className="flex-1 min-h-0 flex flex-col justify-center gap-2 overflow-y-auto panel-scroll pr-0.5">
              {/* Grade Badge */}
              <div className="flex items-center justify-between bg-zinc-900/70 border border-white/10 rounded-lg px-2.5 py-1.5 shrink-0">
                <span className="text-[11px] text-zinc-400 font-medium">Grado Progetto</span>
                <span
                  className={`px-2 py-0.5 rounded border text-[10px] font-display font-extrabold tracking-wider ${
                    TIER_BANDS.find((b) => b.grade === designAggregates.attainedGrade)?.badgeClass
                  }`}
                >
                  {designAggregates.attainedGrade}
                </span>
              </div>

              {/* Performance Preview Bar */}
              <div className="bg-zinc-900/75 border border-white/10 rounded-lg p-2 space-y-1 shrink-0">
                <div className="flex items-center justify-between text-[11px] font-mono-tabular">
                  <span className="text-zinc-300 font-semibold">Prestazione</span>
                  <div>
                    <span className="text-violet-300 font-bold">
                      {bestExistingForDesign + designAggregates.perfGain}
                    </span>{' '}
                    <span className="text-emerald-400">(+{designAggregates.perfGain})</span>{' '}
                    <span className="text-zinc-500 text-[10px]">
                      Max +{Math.max(12, designAggregates.maxPerfBonus)}
                    </span>
                  </div>
                </div>
                <div className="relative w-full h-2 bg-zinc-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-zinc-600 rounded-l-full"
                    style={{
                      width: `${Math.min(100, (bestExistingForDesign / 1000) * 100)}%`,
                    }}
                  />
                  <div
                    className="absolute top-0 bottom-0 bg-violet-500"
                    style={{
                      left: `${Math.min(100, (bestExistingForDesign / 1000) * 100)}%`,
                      width: `${Math.min(
                        100 - Math.min(100, (bestExistingForDesign / 1000) * 100),
                        (designAggregates.perfGain / 1000) * 100
                      )}%`,
                    }}
                  />
                </div>
              </div>

              {/* Reliability Bar */}
              <div className="bg-zinc-900/75 border border-white/10 rounded-lg p-2 space-y-1 shrink-0">
                <div className="flex items-center justify-between text-[11px] font-mono-tabular">
                  <span className="text-zinc-300 font-semibold">Affidabilità</span>
                  <span
                    className={`font-bold ${
                      designAggregates.projReliability < 40
                        ? 'text-rose-400'
                        : designAggregates.projReliability < 60
                          ? 'text-amber-400'
                          : 'text-emerald-400'
                    }`}
                  >
                    {designAggregates.projReliability}% ({designAggregates.relDelta >= 0 ? `+${designAggregates.relDelta}%` : `${designAggregates.relDelta}%`})
                  </span>
                </div>
                <div className="relative w-full h-2 bg-zinc-800 rounded-full overflow-hidden">
                  <div className="absolute inset-y-0 left-0 w-[40%] bg-rose-950/80 border-r border-rose-500/60" />
                  <div
                    className={`relative z-10 h-full rounded-full ${
                      designAggregates.projReliability < 40
                        ? 'bg-rose-500'
                        : designAggregates.projReliability < 60
                          ? 'bg-amber-500'
                          : 'bg-emerald-500'
                    }`}
                    style={{ width: `${designAggregates.projReliability}%` }}
                  />
                </div>
              </div>

              {/* Infringement Risk Badge */}
              <div
                className={`rounded-lg px-2.5 py-1.5 border flex items-center justify-between gap-2 text-[11px] shrink-0 ${
                  designAggregates.riskPoints > 0
                    ? 'bg-rose-950/50 border-rose-500/50 text-rose-200'
                    : 'bg-zinc-900/75 border-white/10 text-zinc-300'
                }`}
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  {designAggregates.riskPoints > 0 ? (
                    <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                  ) : (
                    <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  )}
                  <span className="font-semibold truncate">Rischio di Infrazione</span>
                </div>
                <span className="font-mono-tabular font-bold shrink-0">
                  {designAggregates.riskPoints > 0
                    ? `+${designAggregates.riskPoints} (${Math.min(95, designAggregates.riskPoints * 18)}%)`
                    : '0 (Legale)'}
                </span>
              </div>
            </div>

            {/* Bottom Fixed: Build Days, Total Cost & Side-by-Side Annulla / Costruisci componente ▶ */}
            <div className="space-y-2 pt-2 border-t border-white/10 shrink-0">
              <div className="bg-zinc-900/80 border border-white/10 rounded-lg px-2.5 py-1.5 space-y-0.5 text-[11px] font-mono-tabular">
                <div className="flex justify-between">
                  <span className="text-zinc-400">Giorni di costruzione</span>
                  <span className="text-white font-bold">{designAggregates.totalDays} giorni</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-400">
                    Costo totale {gmaCostDiscount < 1 ? '(-15% GMA)' : ''}
                  </span>
                  <span
                    className={`font-bold ${
                      team.budget < designAggregates.totalCost ? 'text-rose-400' : 'text-amber-300'
                    }`}
                  >
                    {formatMoney(designAggregates.totalCost)}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => setDesignScreenOpen(false)}
                  className="px-3 py-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-zinc-200 text-xs font-semibold cursor-pointer shrink-0 transition-colors"
                >
                  Annulla
                </button>
                <button
                  disabled={
                    Boolean(career.activeDesignJob) ||
                    chosenElements.length === 0 ||
                    team.budget < designAggregates.totalCost ||
                    !getTierUnlockStatus(designAggregates.highestTier).unlocked
                  }
                  onClick={() => {
                    if (!getTierUnlockStatus(designAggregates.highestTier).unlocked) return;
                    onStartDesign({
                      type: designPartType,
                      specLevel: designAggregates.highestTier,
                      grade: designAggregates.attainedGrade,
                      cost: designAggregates.totalCost,
                      days: designAggregates.totalDays,
                      perfGain: designAggregates.perfGain,
                      maxPerfBonus: designAggregates.maxPerfBonus,
                      relDelta: designAggregates.relDelta,
                      riskPoints: designAggregates.riskPoints,
                    });
                    setDesignScreenOpen(false);
                  }}
                  className="flex-1 py-2 px-2.5 rounded-lg bg-orange-500 hover:bg-orange-400 disabled:bg-zinc-800 disabled:text-zinc-500 text-zinc-950 font-display font-bold text-[11px] tracking-wide uppercase flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
                >
                  {career.activeDesignJob ? (
                    'Progetto Già Attivo'
                  ) : !getTierUnlockStatus(designAggregates.highestTier).unlocked ? (
                    'Livello Bloccato'
                  ) : team.budget < designAggregates.totalCost ? (
                    'Budget Insufficiente'
                  ) : (
                    <>
                      <span>Costruisci componente</span>
                      <Play className="w-3 h-3 fill-current" />
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: MONTA COMPONENTI (Top-down 2-Car Schematics + Hexagonal Radar + Inventory) */}
      {activeTab === 'FIT' && (
        <div className="flex-1 min-h-0 p-3 grid grid-cols-12 gap-3 overflow-hidden">
          {/* Left: Auto 1 & Auto 2 Top-Down Schematics with Flanking Part Slots */}
          <div className="col-span-12 lg:col-span-7 grid grid-cols-1 md:grid-cols-2 gap-3 min-h-0 overflow-y-auto panel-scroll pr-1">
            {[
              { slot: 1 as const, drv: starter1 },
              { slot: 2 as const, drv: starter2 },
            ].map(({ slot, drv }) => {
              const equippedParts = career.parts.filter((p) => p.equippedOn === slot);
              const avgPerf = equippedParts.length
                ? Math.round(
                    equippedParts.reduce((s, p) => s + p.performance, 0) / equippedParts.length
                  )
                : 500;
              const avgRel = equippedParts.length
                ? Math.round(
                    equippedParts.reduce((s, p) => s + p.reliability, 0) / equippedParts.length
                  )
                : 70;
              const isSelectedCar = fitTargetSlot === slot;

              return (
                <div
                  key={slot}
                  className={`bg-zinc-950/88 rounded-2xl p-3.5 flex flex-col gap-2.5 border transition-colors ${
                    isSelectedCar
                      ? slot === 1
                        ? 'border-orange-500/60 shadow-[0_0_20px_rgba(249,115,22,0.12)]'
                        : 'border-sky-500/60 shadow-[0_0_20px_rgba(56,189,248,0.12)]'
                      : 'border-white/10'
                  }`}
                >
                  <div className="flex items-center justify-between border-b border-white/10 pb-2">
                    <div>
                      <div className={`text-[10px] font-semibold ${slot === 1 ? 'text-orange-400' : 'text-sky-400'}`}>
                        Monoposto {slot} · Morale {drv.morale}%
                      </div>
                      <div className="text-sm font-bold text-white">{drv.name}</div>
                    </div>
                    <div className="text-right font-mono-tabular">
                      <div className="text-base font-bold text-white">
                        {getCarRatingForSlot(career, slot)}
                      </div>
                      <div className="text-[10px] text-zinc-400">Rating</div>
                    </div>
                  </div>

                  {/* Performance & Reliability Bars */}
                  <div className="grid grid-cols-2 gap-2 text-[10px] font-mono-tabular">
                    <div>
                      <div className="flex justify-between text-zinc-300">
                        <span>Prestazioni</span>
                        <span>{avgPerf}</span>
                      </div>
                      <div className="w-full h-1.5 bg-zinc-800 rounded-full mt-0.5 overflow-hidden">
                        <div
                          className="h-full bg-violet-500 rounded-full"
                          style={{ width: `${Math.min(100, (avgPerf / 1000) * 100)}%` }}
                        />
                      </div>
                    </div>
                    <div>
                      <div className="flex justify-between text-zinc-300">
                        <span>Affidabilità</span>
                        <span className={avgRel < 60 ? 'text-amber-400' : 'text-emerald-400'}>
                          {avgRel}%
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-zinc-800 rounded-full mt-0.5 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${avgRel < 60 ? 'bg-amber-500' : 'bg-emerald-500'}`}
                          style={{ width: `${avgRel}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Central Top-Down Car Silhouette + 6 Flanking Slots */}
                  <div className="grid grid-cols-12 gap-1.5 items-center py-1">
                    {/* Left 3 slots */}
                    <div className="col-span-4 flex flex-col gap-1.5">
                      {[PartType.ALETTONE_ANT, PartType.SOSPENSIONI, PartType.MOTORE].map((pt) => {
                        const eq = equippedParts.find((p) => p.type === pt);
                        const activeExact = fitTypeFilter === pt && fitTargetSlot === slot;
                        const activeOther = fitTypeFilter === pt && fitTargetSlot !== slot;
                        return (
                          <button
                            key={pt}
                            onClick={() => {
                              setFitTypeFilter(pt);
                              setFitTargetSlot(slot);
                            }}
                            className={`p-1.5 rounded-lg border text-left transition-colors cursor-pointer ${
                              activeExact
                                ? slot === 1
                                  ? 'bg-orange-500/25 border-orange-500 text-white'
                                  : 'bg-sky-500/25 border-sky-400 text-white'
                                : activeOther
                                  ? 'bg-zinc-800/90 border-white/30 text-white'
                                  : 'bg-zinc-900/80 border-white/10 text-zinc-300 hover:border-white/25'
                            }`}
                          >
                            <div className="text-[9px] text-zinc-400 truncate">
                              {getPartLabel(pt)}
                            </div>
                            <div className="text-[11px] font-bold font-mono-tabular text-white">
                              {eq ? `${eq.performance}` : '--'}{' '}
                              <span className="text-emerald-400 text-[9px]">
                                {eq ? `${eq.reliability}%` : ''}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {/* Top-Down Car SVG scaled proportionally */}
                    <div className="col-span-4 flex items-center justify-center">
                      <svg viewBox="0 0 90 180" className="w-24 h-48">
                        <path
                          d="M12 12 L78 12 L74 24 L16 24 Z"
                          fill={team.livery.secondaryColor}
                          stroke="#ffffff33"
                        />
                        <rect x="14" y="30" width="12" height="24" rx="3" fill="#18181b" stroke="#52525b" />
                        <rect x="64" y="30" width="12" height="24" rx="3" fill="#18181b" stroke="#52525b" />
                        <path
                          d="M39 18 L51 18 L55 56 L66 72 L64 134 L54 156 L36 156 L26 134 L24 72 L35 56 Z"
                          fill={team.livery.primaryColor}
                          stroke="#ffffff40"
                        />
                        <ellipse cx="45" cy="82" rx="6" ry="12" fill="#09090b" />
                        <circle cx="45" cy="85" r="4.5" fill={team.livery.accentColor} />
                        <rect x="12" y="128" width="14" height="28" rx="3" fill="#18181b" stroke="#52525b" />
                        <rect x="64" y="128" width="14" height="28" rx="3" fill="#18181b" stroke="#52525b" />
                        <rect
                          x="18"
                          y="160"
                          width="54"
                          height="12"
                          rx="2"
                          fill={team.livery.secondaryColor}
                          stroke="#ffffff33"
                        />
                      </svg>
                    </div>

                    {/* Right 3 slots */}
                    <div className="col-span-4 flex flex-col gap-1.5">
                      {[PartType.FRENI, PartType.CAMBIO, PartType.ALETTONE_POST].map((pt) => {
                        const eq = equippedParts.find((p) => p.type === pt);
                        const activeExact = fitTypeFilter === pt && fitTargetSlot === slot;
                        const activeOther = fitTypeFilter === pt && fitTargetSlot !== slot;
                        return (
                          <button
                            key={pt}
                            onClick={() => {
                              setFitTypeFilter(pt);
                              setFitTargetSlot(slot);
                            }}
                            className={`p-1.5 rounded-lg border text-left transition-colors cursor-pointer ${
                              activeExact
                                ? slot === 1
                                  ? 'bg-orange-500/25 border-orange-500 text-white'
                                  : 'bg-sky-500/25 border-sky-400 text-white'
                                : activeOther
                                  ? 'bg-zinc-800/90 border-white/30 text-white'
                                  : 'bg-zinc-900/80 border-white/10 text-zinc-300 hover:border-white/25'
                            }`}
                          >
                            <div className="text-[9px] text-zinc-400 truncate">
                              {getPartLabel(pt)}
                            </div>
                            <div className="text-[11px] font-bold font-mono-tabular text-white">
                              {eq ? `${eq.performance}` : '--'}{' '}
                              <span className="text-emerald-400 text-[9px]">
                                {eq ? `${eq.reliability}%` : ''}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Right: Hexagonal Radar Chart + Component Swap Inventory */}
          <div className="col-span-12 lg:col-span-5 flex flex-col gap-3 min-h-0">
            <div className="bg-zinc-950/88 border border-white/10 rounded-2xl p-3.5 shrink-0">
              <div className="text-xs font-semibold text-zinc-300 mb-1">
                Radar Dinamica Veicolo (Auto 1 vs Auto 2)
              </div>
              <HexRadarSvg
                stats1={radar1}
                stats2={radar2}
                color1="#f97316"
                color2="#38bdf8"
                label1={starter1.shortName}
                label2={starter2.shortName}
              />
            </div>

            <div className="flex-1 min-h-[220px] bg-zinc-950/88 border border-white/10 rounded-2xl p-3.5 flex flex-col">
              <div className="flex flex-col gap-1.5 pb-2 border-b border-white/10 shrink-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-white truncate">
                    {getPartLabel(fitTypeFilter)} · <span className={fitTargetSlot === 1 ? 'text-orange-400' : 'text-sky-400'}>Auto {fitTargetSlot} ({fitTargetSlot === 1 ? starter1.shortName : starter2.shortName})</span>
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      onClick={() => setFitTargetSlot(1)}
                      className={`px-2 py-0.5 rounded text-[10px] font-bold border cursor-pointer transition-colors ${
                        fitTargetSlot === 1
                          ? 'bg-orange-500 border-orange-400 text-zinc-950'
                          : 'bg-zinc-900 border-white/10 text-zinc-400 hover:text-white'
                      }`}
                    >
                      Auto 1
                    </button>
                    <button
                      onClick={() => setFitTargetSlot(2)}
                      className={`px-2 py-0.5 rounded text-[10px] font-bold border cursor-pointer transition-colors ${
                        fitTargetSlot === 2
                          ? 'bg-sky-500 border-sky-400 text-zinc-950'
                          : 'bg-zinc-900 border-white/10 text-zinc-400 hover:text-white'
                      }`}
                    >
                      Auto 2
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
                  {partTypes.map((pt) => (
                    <button
                      key={pt}
                      onClick={() => setFitTypeFilter(pt)}
                      className={`px-2 py-0.5 rounded text-[10px] font-medium whitespace-nowrap cursor-pointer ${
                        fitTypeFilter === pt
                          ? 'bg-orange-500 text-zinc-950 font-semibold'
                          : 'bg-zinc-900 text-zinc-400 hover:text-white'
                      }`}
                    >
                      {getPartLabel(pt)}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex-1 min-h-0 panel-scroll overflow-y-auto pt-2 space-y-2 pr-1">
                {career.parts
                  .filter((p) => p.type === fitTypeFilter)
                  .sort((a, b) => b.performance - a.performance)
                  .map((part) => {
                    const gradeInfo = getPartGradeBadge(part);
                    const mountedOnOther = part.equippedOn !== null && part.equippedOn !== fitTargetSlot;
                    const mountedLabel =
                      part.equippedOn === 1
                        ? `Montato su Auto 1 (${starter1.shortName})`
                        : part.equippedOn === 2
                          ? `Montato su Auto 2 (${starter2.shortName})`
                          : null;

                    return (
                      <div
                        key={part.id}
                        className={`rounded-xl p-2.5 border flex flex-col gap-2 transition-colors ${
                          part.equippedOn === fitTargetSlot
                            ? fitTargetSlot === 1
                              ? 'bg-orange-500/10 border-orange-500/45'
                              : 'bg-sky-500/10 border-sky-500/45'
                            : 'bg-zinc-900/75 border-white/10'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-xs font-bold text-white truncate">{part.name}</span>
                              <span className="px-1.5 py-0.5 rounded text-[9px] font-mono-tabular font-semibold bg-zinc-800 text-zinc-300 border border-white/10">
                                Spec {part.specLevel}
                              </span>
                              <span className={`px-1.5 py-0.5 rounded text-[9px] font-semibold border ${gradeInfo.badgeClass}`}>
                                {gradeInfo.label}
                              </span>
                              {part.isIllegal && (
                                <span className="text-[9px] text-amber-400 font-semibold">
                                  Rischio {part.illegalRisk}%
                                </span>
                              )}
                            </div>

                            <div className="mt-1 flex items-center flex-wrap gap-x-2.5 gap-y-0.5 text-[11px] font-mono-tabular">
                              <span className="text-violet-300 font-semibold">
                                Prest. <strong className="text-white">{part.performance} pt</strong>/{part.maxPerformance}
                              </span>
                              <span className={part.reliability < 60 ? 'text-amber-400 font-semibold' : 'text-emerald-400 font-semibold'}>
                                Affid. {part.reliability}%
                              </span>
                              {mountedLabel && (
                                <span
                                  className={`text-[10px] font-sans font-semibold ${
                                    mountedOnOther ? 'text-amber-300' : 'text-zinc-300'
                                  }`}
                                >
                                  · {mountedLabel}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            onClick={() => {
                              setFitTargetSlot(1);
                              onEquipPart(part.id, 1);
                            }}
                            disabled={part.equippedOn === 1}
                            className={`flex-1 px-2.5 py-1 rounded-lg text-[10px] font-bold tracking-wide border transition-colors ${
                              part.equippedOn === 1
                                ? 'bg-orange-500 border-orange-400 text-zinc-950 cursor-default'
                                : fitTargetSlot === 1
                                  ? 'bg-orange-500/20 border-orange-500/70 text-orange-200 hover:bg-orange-500 hover:text-zinc-950 cursor-pointer'
                                  : 'bg-zinc-800 border-white/10 text-zinc-200 hover:bg-zinc-700 cursor-pointer'
                            }`}
                          >
                            {part.equippedOn === 1 ? `SU AUTO 1 (${starter1.shortName}) ✓` : 'MONTA SU AUTO 1'}
                          </button>
                          <button
                            onClick={() => {
                              setFitTargetSlot(2);
                              onEquipPart(part.id, 2);
                            }}
                            disabled={part.equippedOn === 2}
                            className={`flex-1 px-2.5 py-1 rounded-lg text-[10px] font-bold tracking-wide border transition-colors ${
                              part.equippedOn === 2
                                ? 'bg-sky-500 border-sky-400 text-zinc-950 cursor-default'
                                : fitTargetSlot === 2
                                  ? 'bg-sky-500/20 border-sky-400/70 text-sky-200 hover:bg-sky-500 hover:text-zinc-950 cursor-pointer'
                                  : 'bg-zinc-800 border-white/10 text-zinc-200 hover:bg-zinc-700 cursor-pointer'
                            }`}
                          >
                            {part.equippedOn === 2 ? `SU AUTO 2 (${starter2.shortName}) ✓` : 'MONTA SU AUTO 2'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: MIGLIORA COMPONENTI (6-7 visible rows, Dual Toggles + Interactive Priority Footer) */}
      {activeTab === 'FACTORY' && (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          {/* Ultra-Compact Single-Line Info Bar */}
          <div className="h-8 px-4 border-b border-white/10 bg-zinc-950/75 flex items-center justify-between gap-2 text-xs shrink-0">
            <div className="flex items-center gap-2 min-w-0 truncate">
              <Wrench className="w-3.5 h-3.5 text-orange-400 shrink-0" />
              <span className="font-semibold text-white">Assegnazione Meccanici Fabbrica</span>
              <span className="text-zinc-400 font-mono-tabular">
                · Meccanici liberi: <strong className="text-white">{maxMechs - usedMechs}</strong>/{maxMechs}
              </span>
            </div>
            <span className="text-[11px] font-mono-tabular text-zinc-300 bg-zinc-900 px-2 py-0.5 rounded border border-white/10 shrink-0">
              Fabbrica Lv.{factoryLv}
            </span>
          </div>

          {/* Scrollable Dense List: 6-7 component rows clearly visible */}
          <div className="flex-1 min-h-0 panel-scroll overflow-y-auto px-3 py-2 space-y-1.5">
            {career.parts.map((part: CarPart) => {
              const partEta = estimateFactoryPartDays(career, part);
              const isPerfActive =
                (part.upgradeTarget === 'PERFORMANCE' || part.upgradeTarget === 'BOTH') &&
                part.assignedMechanics > 0;
              const isRelActive =
                (part.upgradeTarget === 'RELIABILITY' || part.upgradeTarget === 'BOTH') &&
                part.assignedMechanics > 0;
              const perfDone = part.performance >= part.maxPerformance;
              const relDone = part.reliability >= 100;
              const bothMaxed = perfDone && relDone;
              const perfBlockedOff = isPerfActive && !isRelActive && part.assignedMechanics > 0;
              const relBlockedOff = isRelActive && !isPerfActive && part.assignedMechanics > 0;

              return (
                <div
                  key={part.id}
                  className="bg-zinc-900/78 border border-white/10 rounded-xl px-3 py-2 flex flex-wrap md:flex-nowrap items-center justify-between gap-2.5"
                >
                  {/* Component Name & Slot + Real-Time ETA */}
                  <div className="w-full md:w-48 shrink-0 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-bold text-white truncate">{part.name}</span>
                      {part.isIllegal && (
                        <ShieldAlert className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 text-[10px] font-mono-tabular text-zinc-400">
                      <span className={part.equippedOn ? 'text-orange-300 font-semibold' : ''}>
                        {part.equippedOn ? `Montato Auto ${part.equippedOn}` : 'In Scorta'}
                      </span>
                      <span>·</span>
                      {bothMaxed ? (
                        <span className="text-zinc-500 font-bold" title="Prestazioni e Affidabilità al massimo">
                          —
                        </span>
                      ) : partEta !== null ? (
                        <span className="text-orange-300 font-semibold">{partEta}g stim.</span>
                      ) : (
                        <span className="text-zinc-500">—</span>
                      )}
                    </div>
                  </div>

                  {/* Purple Performance Bar & Green Reliability Bar */}
                  <div className="flex-1 min-w-[220px] grid grid-cols-2 gap-3 text-[11px] font-mono-tabular">
                    <div>
                      <div className="flex justify-between text-zinc-300 mb-0.5">
                        <span className="text-violet-300 font-medium">Prestazioni</span>
                        <span className="text-white font-semibold">
                          {part.performance}/{part.maxPerformance}
                        </span>
                      </div>
                      <div className="w-full h-2 bg-zinc-800 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-violet-500 rounded-full transition-all"
                          style={{
                            width: `${Math.min(100, (part.performance / part.maxPerformance) * 100)}%`,
                          }}
                        />
                      </div>
                    </div>

                    <div>
                      <div className="flex justify-between text-zinc-300 mb-0.5">
                        <span className={part.reliability < 40 ? 'text-rose-300 font-medium' : 'text-emerald-300 font-medium'}>
                          Affidabilità
                        </span>
                        <span
                          className={
                            part.reliability < 40
                              ? 'text-rose-400 font-semibold'
                              : part.reliability < 60
                                ? 'text-amber-400 font-semibold'
                                : 'text-emerald-400 font-semibold'
                          }
                        >
                          {part.reliability}%
                        </span>
                      </div>
                      <div className="relative w-full h-2 bg-zinc-800 rounded-full overflow-hidden">
                        <div className="absolute inset-y-0 left-0 w-[40%] bg-rose-950/75 border-r border-rose-500/60" />
                        <div
                          className={`relative z-10 h-full rounded-full transition-all ${
                            part.reliability < 40
                              ? 'bg-rose-500'
                              : part.reliability < 60
                                ? 'bg-amber-500'
                                : 'bg-emerald-500'
                          }`}
                          style={{ width: `${part.reliability}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Independent Stackable Toggle Buttons (Viola Prestazioni / Verde Affidabilità) + Mechanic Counter */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      onClick={() => onAssignMechanics(part.id, 'PERFORMANCE', 0)}
                      disabled={perfDone || (!isPerfActive && part.assignedMechanics === 0 && usedMechs >= maxMechs)}
                      title={
                        perfDone
                          ? 'Prestazioni già al massimo'
                          : perfBlockedOff
                            ? "Almeno un obiettivo attivo con meccanici > 0 (usa '-' per rimuovere)"
                            : 'Attiva/disattiva miglioramento Prestazioni'
                      }
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                        isPerfActive
                          ? 'bg-violet-600 border-violet-400 text-white shadow-sm'
                          : 'bg-zinc-800 border-white/10 text-zinc-300 hover:border-violet-400/60 hover:text-violet-200'
                      }`}
                    >
                      Prestazioni
                    </button>
                    <button
                      onClick={() => onAssignMechanics(part.id, 'RELIABILITY', 0)}
                      disabled={relDone || (!isRelActive && part.assignedMechanics === 0 && usedMechs >= maxMechs)}
                      title={
                        relDone
                          ? 'Affidabilità già al 100%'
                          : relBlockedOff
                            ? "Almeno un obiettivo attivo con meccanici > 0 (usa '-' per rimuovere)"
                            : 'Attiva/disattiva miglioramento Affidabilità'
                      }
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                        isRelActive
                          ? 'bg-emerald-600 border-emerald-400 text-white shadow-sm'
                          : 'bg-zinc-800 border-white/10 text-zinc-300 hover:border-emerald-400/60 hover:text-emerald-200'
                      }`}
                    >
                      Affidabilità
                    </button>

                    <div className="flex items-center bg-zinc-950 border border-white/10 rounded-lg overflow-hidden text-[11px] font-mono-tabular ml-0.5">
                      <button
                        onClick={() =>
                          onAssignMechanics(part.id, part.upgradeTarget ?? 'RELIABILITY', -1)
                        }
                        disabled={part.assignedMechanics <= 0}
                        className="px-2 py-1 text-zinc-300 hover:bg-zinc-800 disabled:opacity-30 cursor-pointer"
                      >
                        -
                      </button>
                      <span className="px-2 py-1 text-white font-bold min-w-[26px] text-center">
                        {part.assignedMechanics}
                      </span>
                      <button
                        onClick={() =>
                          onAssignMechanics(
                            part.id,
                            part.upgradeTarget ?? (relDone ? 'PERFORMANCE' : 'RELIABILITY'),
                            1
                          )
                        }
                        disabled={
                          usedMechs >= maxMechs ||
                          bothMaxed ||
                          (part.upgradeTarget === 'PERFORMANCE' && perfDone) ||
                          (part.upgradeTarget === 'RELIABILITY' && relDone)
                        }
                        className="px-2 py-1 text-zinc-300 hover:bg-zinc-800 disabled:opacity-30 cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Interactive Bottom Bar: Priorità Meccanici Fabbrica (5 Clickable Notches & Presets + Live ETA) */}
          <div className="min-h-12 px-4 py-1.5 border-t border-white/10 bg-zinc-950/95 flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3 flex-1 min-w-[280px]">
              <span className="text-xs font-bold text-white whitespace-nowrap">
                Priorità Meccanici Fabbrica
              </span>

              <div className="flex items-center gap-2 flex-1 max-w-md">
                <button
                  onClick={() => onSetFactoryPriority(0)}
                  className={`text-[10px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                    factoryPriority === 0 ? 'text-violet-300 underline' : 'text-violet-400/80 hover:text-violet-300'
                  }`}
                >
                  100% Prest.
                </button>

                <div className="relative flex-1 flex items-center justify-between px-1 py-1">
                  <div className="absolute left-2 right-2 h-1.5 rounded-full bg-gradient-to-r from-violet-600 via-zinc-500 to-emerald-500 pointer-events-none" />
                  {PRIORITY_NOTCHES.map((notch) => {
                    const active = factoryPriority === notch.value;
                    const activeColor =
                      notch.value < 50
                        ? 'bg-violet-500 border-white ring-2 ring-violet-400/50 scale-125'
                        : notch.value > 50
                          ? 'bg-emerald-500 border-white ring-2 ring-emerald-400/50 scale-125'
                          : 'bg-zinc-100 border-zinc-950 ring-2 ring-white/40 scale-125';
                    return (
                      <button
                        key={notch.value}
                        title={notch.label}
                        onClick={() => onSetFactoryPriority(notch.value)}
                        className={`relative z-10 w-4 h-4 rounded-full border-2 transition-all cursor-pointer ${
                          active
                            ? activeColor
                            : 'bg-zinc-900 border-zinc-400 hover:border-white hover:scale-110'
                        }`}
                      />
                    );
                  })}
                </div>

                <button
                  onClick={() => onSetFactoryPriority(100)}
                  className={`text-[10px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                    factoryPriority === 100 ? 'text-emerald-300 underline' : 'text-emerald-400/80 hover:text-emerald-300'
                  }`}
                >
                  100% Affid.
                </button>
              </div>

              {/* Quick clickable ratio pills matching the 5 notches */}
              <div className="hidden xl:flex items-center gap-1">
                {PRIORITY_NOTCHES.map((notch) => {
                  const active = factoryPriority === notch.value;
                  return (
                    <button
                      key={notch.value}
                      onClick={() => onSetFactoryPriority(notch.value)}
                      title={notch.label}
                      className={`px-1.5 py-0.5 rounded text-[10px] font-mono-tabular font-semibold border cursor-pointer transition-colors ${
                        active
                          ? notch.value < 50
                            ? 'bg-violet-500/25 border-violet-400 text-violet-200'
                            : notch.value > 50
                              ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
                              : 'bg-zinc-200/15 border-zinc-300 text-white'
                          : 'bg-zinc-900 border-white/10 text-zinc-400 hover:text-white'
                      }`}
                    >
                      {notch.shortLabel}
                    </button>
                  );
                })}
              </div>

              <span className="hidden md:inline text-[11px] font-semibold text-zinc-200 bg-zinc-900 px-2 py-0.5 rounded border border-white/10 whitespace-nowrap">
                {PRIORITY_NOTCHES.find((n) => n.value === factoryPriority)?.label ?? '50% Prest. / 50% Affid.'}
              </span>
            </div>

            <div className="flex items-center gap-3 text-xs font-mono-tabular shrink-0">
              <span className="text-zinc-400">
                Assegnati: <strong className="text-white">{usedMechs}/{maxMechs}</strong>
              </span>
              <span className="px-2.5 py-0.5 rounded bg-zinc-900 border border-white/10 text-zinc-200">
                {totalFactoryEtaDays > 0 ? (
                  <>
                    Giorni mancanti: <strong className="text-orange-400">{totalFactoryEtaDays}g</strong>
                  </>
                ) : (
                  <>
                    Giorni mancanti: <strong className="text-zinc-400">—</strong>
                  </>
                )}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3B: CONFRONTO GRIGLIA (Schema Vettura Motorsport Manager con Ranking 1°-10° per Componente) */}
      {activeTab === 'GRID_COMPARE' && (
        <div className="flex-1 min-h-0 p-2.5 flex flex-col gap-2 overflow-hidden">
          {/* Compact Top Summary & Legend Strip */}
          <div className="bg-zinc-950/90 border border-white/10 rounded-xl px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2.5 text-xs">
              <span className="font-bold text-white">
                Ranking Componenti · Griglia {team.tier}
              </span>
              <span className="text-zinc-500">·</span>
              <span
                className={`px-2 py-0.5 rounded border text-[11px] font-mono-tabular font-bold ${
                  getRankBadgeStyle(gridCompareData.overallRank).badge
                }`}
              >
                Vettura {gridCompareData.overallRank}° / {gridCompareData.totalTeams}
              </span>
              <span className="text-[11px] font-mono-tabular text-zinc-300">
                Media: <strong className="text-white">{gridCompareData.playerOverallPt} pt</strong>
                {gridCompareData.overallRank > 1 && (
                  <span className="text-zinc-400">
                    {' '}
                    ({gridCompareData.playerOverallPt - gridCompareData.leaderOverallPt} pt dal 1°)
                  </span>
                )}
              </span>
            </div>

            <div className="flex items-center gap-2.5 text-[10px] font-semibold">
              <span className="flex items-center gap-1 text-amber-300">
                <span className="w-2 h-2 rounded-full bg-amber-500" />
                1°
              </span>
              <span className="flex items-center gap-1 text-emerald-300">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                2°–3°
              </span>
              <span className="flex items-center gap-1 text-sky-300">
                <span className="w-2 h-2 rounded-full bg-sky-400" />
                4°–7°
              </span>
              <span className="flex items-center gap-1 text-rose-300">
                <span className="w-2 h-2 rounded-full bg-rose-500" />
                8°–10°
              </span>
            </div>
          </div>

          {/* 3-Column Motorsport Manager Car Schematic (Left 3 Cards | Center Car + Leader Lines | Right 3 Cards) */}
          <div className="flex-1 min-h-0 grid grid-cols-12 gap-2 overflow-hidden">
            {/* LEFT COLUMN: Front Wing (Nose), Brakes (Front Axle), Suspension (Mid-Body) */}
            <div className="col-span-4 h-full min-h-0 grid grid-rows-3 gap-2">
              {(
                [
                  { pt: PartType.ALETTONE_ANT, zone: 'Punta Anteriore' },
                  { pt: PartType.FRENI, zone: 'Asse Anteriore' },
                  { pt: PartType.SOSPENSIONI, zone: 'Corpo Centrale' },
                ] as const
              ).map(({ pt, zone }) => {
                const info = gridCompareData.byPart[pt];
                const style = getRankBadgeStyle(info.rank);
                const range = CATEGORY_PERF_RANGES[team.tier];
                const barFloor = Math.min(range.minPt, info.tierMin) - 10;
                const barCeil = Math.max(range.maxPt, info.tierMax) + 5;
                const span = Math.max(1, barCeil - barFloor);
                const playerPct = Math.max(6, Math.min(100, Math.round(((info.playerBest - barFloor) / span) * 100)));
                const leaderPct = Math.max(8, Math.min(100, Math.round(((info.tierMax - barFloor) / span) * 100)));

                return (
                  <button
                    key={pt}
                    onClick={() => {
                      onChangeTab('DESIGN');
                      handleOpenPartDesign(pt);
                    }}
                    className={`bg-zinc-950/90 border rounded-xl p-2.5 text-left transition-colors flex flex-col justify-between gap-1 cursor-pointer group ${style.border}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs sm:text-sm font-bold text-white group-hover:text-orange-300 transition-colors truncate leading-tight">
                          {getPartLabel(pt)}
                        </div>
                        <div className="text-[10px] text-zinc-400 truncate">{zone}</div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-md border font-mono-tabular text-xs font-extrabold shrink-0 ${style.badge}`}
                      >
                        {info.rank}° / {info.totalTeams}
                      </span>
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-baseline justify-between gap-1 font-mono-tabular">
                        <span className="text-sm font-extrabold text-white">
                          {info.playerBest} pt
                        </span>
                        <span className="text-[10px] text-zinc-300 truncate">
                          {info.rank === 1
                            ? `+${info.leadOverSecond} pt sul 2°`
                            : `${info.gapToLeader} pt dal 1° (${info.leaderName})`}
                        </span>
                      </div>

                      <div className="relative w-full h-2 bg-zinc-800 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${style.bar}`}
                          style={{ width: `${playerPct}%` }}
                        />
                        <div
                          title={`Leader ${info.leaderName}: ${info.tierMax} pt`}
                          className="absolute top-0 bottom-0 w-0.5 bg-amber-300"
                          style={{ left: `${leaderPct}%` }}
                        />
                      </div>

                      <div className="flex items-center justify-between text-[9px] font-mono-tabular text-zinc-500">
                        <span>Media: {info.tierAvg} pt</span>
                        <span>Top: {info.tierMax} pt</span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* CENTER COLUMN: Top-Down Team-Colored F1 Schematic + Dynamic Color-Coded Connector Lines */}
            <div className="col-span-4 h-full min-h-0 bg-zinc-950/70 border border-white/10 rounded-xl relative flex items-center justify-center overflow-hidden">
              <div className="text-[9px] uppercase tracking-widest text-zinc-500 font-bold absolute top-2 left-1/2 -translate-x-1/2 whitespace-nowrap">
                {team.name}
              </div>

              <svg viewBox="0 0 300 420" className="w-full h-full max-h-full">
                <defs>
                  <radialGradient id="gridCompareGlow" cx="50%" cy="50%" r="50%">
                    <stop offset="0%" stopColor={team.livery.primaryColor} stopOpacity="0.22" />
                    <stop offset="100%" stopColor="#09090b" stopOpacity="0" />
                  </radialGradient>
                </defs>
                <ellipse cx="150" cy="212" rx="92" ry="165" fill="url(#gridCompareGlow)" />

                {/* 6 Color-Coded Leader Lines from Car Anatomy to the 6 Surrounding Cards */}
                {(() => {
                  const cFrontWing = getRankBadgeStyle(gridCompareData.byPart[PartType.ALETTONE_ANT].rank).hex;
                  const cBrakes = getRankBadgeStyle(gridCompareData.byPart[PartType.FRENI].rank).hex;
                  const cSusp = getRankBadgeStyle(gridCompareData.byPart[PartType.SOSPENSIONI].rank).hex;
                  const cEngine = getRankBadgeStyle(gridCompareData.byPart[PartType.MOTORE].rank).hex;
                  const cGearbox = getRankBadgeStyle(gridCompareData.byPart[PartType.CAMBIO].rank).hex;
                  const cRearWing = getRankBadgeStyle(gridCompareData.byPart[PartType.ALETTONE_POST].rank).hex;

                  const lines = [
                    // Left column anchors (row centers ~70, 210, 350)
                    { pts: '124,48 56,48 2,70', cx: 124, cy: 48, color: cFrontWing },
                    { pts: '110,124 54,124 2,210', cx: 110, cy: 124, color: cBrakes },
                    { pts: '118,196 58,196 2,350', cx: 118, cy: 196, color: cSusp },
                    // Right column anchors (row centers ~70, 210, 350)
                    { pts: '172,224 238,224 298,70', cx: 172, cy: 224, color: cEngine },
                    { pts: '170,302 246,302 298,210', cx: 170, cy: 302, color: cGearbox },
                    { pts: '182,374 252,374 298,350', cx: 182, cy: 374, color: cRearWing },
                  ];

                  return lines.map((l, idx) => (
                    <g key={idx}>
                      <polyline
                        points={l.pts}
                        fill="none"
                        stroke={l.color}
                        strokeWidth="2"
                        strokeOpacity="0.85"
                        strokeLinejoin="round"
                      />
                      <circle cx={l.cx} cy={l.cy} r="4.5" fill={l.color} stroke="#09090b" strokeWidth="1.5" />
                    </g>
                  ));
                })()}

                {/* Detailed Top-Down F1 Chassis Silhouette in Player Livery */}
                {/* Front Wing */}
                <path
                  d="M96 34 L204 34 L198 56 L102 56 Z"
                  fill={team.livery.secondaryColor}
                  stroke="#ffffff40"
                  strokeWidth="1.2"
                />
                <path d="M104 43 L196 43" stroke={team.livery.accentColor} strokeWidth="2" />

                {/* Nose Cone */}
                <path
                  d="M140 30 L160 30 L166 116 L134 116 Z"
                  fill={team.livery.primaryColor}
                  stroke="#ffffff35"
                  strokeWidth="1.2"
                />

                {/* Front Suspension Wishbones */}
                <line x1="112" y1="118" x2="136" y2="112" stroke="#a1a1aa" strokeWidth="2.4" />
                <line x1="112" y1="130" x2="135" y2="136" stroke="#71717a" strokeWidth="2" />
                <line x1="188" y1="118" x2="164" y2="112" stroke="#a1a1aa" strokeWidth="2.4" />
                <line x1="188" y1="130" x2="165" y2="136" stroke="#71717a" strokeWidth="2" />

                {/* Front Tires + Brake Ducts */}
                <rect x="94" y="102" width="20" height="44" rx="5" fill="#18181b" stroke="#52525b" strokeWidth="1.5" />
                <rect x="186" y="102" width="20" height="44" rx="5" fill="#18181b" stroke="#52525b" strokeWidth="1.5" />

                {/* Floor / Sidepods / Monocoque */}
                <path
                  d="M132 116 L168 116 L186 176 L182 288 L164 334 L136 334 L118 288 L114 176 Z"
                  fill={team.livery.primaryColor}
                  stroke="#ffffff45"
                  strokeWidth="1.3"
                />
                {/* Floor Plank Edges */}
                <path d="M116 184 L110 296 L124 316" fill="none" stroke="#3f3f46" strokeWidth="3" />
                <path d="M184 184 L190 296 L176 316" fill="none" stroke="#3f3f46" strokeWidth="3" />

                {/* Cockpit & Driver Helmet */}
                <ellipse cx="150" cy="176" rx="11" ry="20" fill="#09090b" stroke="#3f3f46" strokeWidth="1.2" />
                <circle cx="150" cy="180" r="8" fill={team.livery.accentColor} />
                {/* Halo */}
                <path
                  d="M138 172 Q150 156 162 172"
                  fill="none"
                  stroke="#e4e4e7"
                  strokeWidth="2.5"
                />
                <line x1="150" y1="158" x2="150" y2="174" stroke="#e4e4e7" strokeWidth="2.5" />

                {/* Engine Cover & Airbox Fin */}
                <path
                  d="M142 204 L158 204 L164 294 L136 294 Z"
                  fill={team.livery.secondaryColor}
                  stroke="#ffffff30"
                  strokeWidth="1"
                />
                <line x1="150" y1="202" x2="150" y2="302" stroke={team.livery.accentColor} strokeWidth="2.5" />

                {/* Rear Suspension & Gearbox Housing */}
                <rect x="140" y="294" width="20" height="36" rx="4" fill="#27272a" stroke="#71717a" strokeWidth="1.2" />
                <line x1="114" y1="308" x2="140" y2="304" stroke="#a1a1aa" strokeWidth="2.5" />
                <line x1="186" y1="308" x2="160" y2="304" stroke="#a1a1aa" strokeWidth="2.5" />

                {/* Rear Tires */}
                <rect x="92" y="286" width="24" height="50" rx="6" fill="#18181b" stroke="#52525b" strokeWidth="1.5" />
                <rect x="184" y="286" width="24" height="50" rx="6" fill="#18181b" stroke="#52525b" strokeWidth="1.5" />

                {/* Rear Wing */}
                <rect
                  x="104"
                  y="358"
                  width="92"
                  height="26"
                  rx="3"
                  fill={team.livery.secondaryColor}
                  stroke="#ffffff45"
                  strokeWidth="1.3"
                />
                <line x1="108" y1="368" x2="192" y2="368" stroke={team.livery.accentColor} strokeWidth="2.5" />
              </svg>

              <div className="text-[9px] text-zinc-400 absolute bottom-1.5 left-1/2 -translate-x-1/2 whitespace-nowrap">
                Tocca un riquadro per progettare
              </div>
            </div>

            {/* RIGHT COLUMN: Engine (Engine Cover), Gearbox (Rear Axle), Rear Wing (Tail) */}
            <div className="col-span-4 h-full min-h-0 grid grid-rows-3 gap-2">
              {(
                [
                  { pt: PartType.MOTORE, zone: 'Cofano Motore' },
                  { pt: PartType.CAMBIO, zone: 'Retrotreno' },
                  { pt: PartType.ALETTONE_POST, zone: 'Coda / Ala Post.' },
                ] as const
              ).map(({ pt, zone }) => {
                const info = gridCompareData.byPart[pt];
                const style = getRankBadgeStyle(info.rank);
                const range = CATEGORY_PERF_RANGES[team.tier];
                const barFloor = Math.min(range.minPt, info.tierMin) - 10;
                const barCeil = Math.max(range.maxPt, info.tierMax) + 5;
                const span = Math.max(1, barCeil - barFloor);
                const playerPct = Math.max(6, Math.min(100, Math.round(((info.playerBest - barFloor) / span) * 100)));
                const leaderPct = Math.max(8, Math.min(100, Math.round(((info.tierMax - barFloor) / span) * 100)));

                return (
                  <button
                    key={pt}
                    onClick={() => {
                      onChangeTab('DESIGN');
                      handleOpenPartDesign(pt);
                    }}
                    className={`bg-zinc-950/90 border rounded-xl p-2.5 text-left transition-colors flex flex-col justify-between gap-1 cursor-pointer group ${style.border}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs sm:text-sm font-bold text-white group-hover:text-orange-300 transition-colors truncate leading-tight">
                          {getPartLabel(pt)}
                        </div>
                        <div className="text-[10px] text-zinc-400 truncate">{zone}</div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-md border font-mono-tabular text-xs font-extrabold shrink-0 ${style.badge}`}
                      >
                        {info.rank}° / {info.totalTeams}
                      </span>
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-baseline justify-between gap-1 font-mono-tabular">
                        <span className="text-sm font-extrabold text-white">
                          {info.playerBest} pt
                        </span>
                        <span className="text-[10px] text-zinc-300 truncate">
                          {info.rank === 1
                            ? `+${info.leadOverSecond} pt sul 2°`
                            : `${info.gapToLeader} pt dal 1° (${info.leaderName})`}
                        </span>
                      </div>

                      <div className="relative w-full h-2 bg-zinc-800 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${style.bar}`}
                          style={{ width: `${playerPct}%` }}
                        />
                        <div
                          title={`Leader ${info.leaderName}: ${info.tierMax} pt`}
                          className="absolute top-0 bottom-0 w-0.5 bg-amber-300"
                          style={{ left: `${leaderPct}%` }}
                        />
                      </div>

                      <div className="flex items-center justify-between text-[9px] font-mono-tabular text-zinc-500">
                        <span>Media: {info.tierAvg} pt</span>
                        <span>Top: {info.tierMax} pt</span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: EDITOR LIVREA 3D */}
      {activeTab === 'SHOWROOM' && (
        <div className="flex-1 min-h-0 p-3 grid grid-cols-12 gap-3 overflow-hidden">
          <div className="col-span-12 lg:col-span-8 bg-zinc-950/85 border border-white/10 rounded-2xl relative overflow-hidden flex flex-col min-h-[280px]">
            <div className="flex-1 min-h-0">
              <CarShowroom3D
                livery={team.livery}
                teamShortCode={team.shortCode}
                cameraPreset={camPreset}
                compound={previewCompound}
              />
            </div>

            <div className="px-3.5 py-2.5 bg-zinc-950/92 border-t border-white/10 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-1">
                {(
                  [
                    { id: 'THREE_QUARTER', label: '3/4 Garage' },
                    { id: 'FRONT', label: 'Muso' },
                    { id: 'SIDE', label: 'Profilo' },
                    { id: 'TOP', label: 'Dall’Alto' },
                  ] as const
                ).map((c) => (
                  <button
                    key={c.id}
                    onClick={() => setCamPreset(c.id)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                      camPreset === c.id ? 'bg-orange-500 text-zinc-950 font-semibold' : 'bg-zinc-800 text-zinc-300 hover:text-white'
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5 text-[11px]">
                <span className="text-zinc-400">Gomme:</span>
                {(
                  [
                    { id: TireCompound.SOFT, label: 'S', dot: '#ef4444' },
                    { id: TireCompound.MEDIUM, label: 'M', dot: '#eab308' },
                    { id: TireCompound.HARD, label: 'H', dot: '#f4f4f5' },
                    { id: TireCompound.INTERMEDIATE, label: 'I', dot: '#22c55e' },
                    { id: TireCompound.WET, label: 'W', dot: '#3b82f6' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    onClick={() => setPreviewCompound(t.id)}
                    className={`w-6 h-6 rounded-md font-mono-tabular font-bold border transition-colors cursor-pointer ${
                      previewCompound === t.id
                        ? 'border-white bg-zinc-800 text-white'
                        : 'border-white/10 bg-zinc-900 text-zinc-400'
                    }`}
                    style={{ color: t.dot }}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="col-span-12 lg:col-span-4 bg-zinc-950/88 border border-white/10 rounded-2xl p-4 flex flex-col justify-between min-h-0 overflow-y-auto panel-scroll">
            <div className="space-y-4">
              <div>
                <h2 className="text-sm font-bold text-white">Editor Livrea 3D</h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Le modifiche si applicano subito in garage e su entrambe le monoposto in pista.
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-zinc-300">Pattern Carrozzeria</label>
                <div className="grid grid-cols-1 gap-1.5">
                  {PATTERNS.map((p) => (
                    <button
                      key={p.id}
                      onClick={() => onUpdateLivery({ ...team.livery, pattern: p.id })}
                      className={`px-3 py-2 rounded-lg text-xs font-medium flex items-center justify-between border transition-colors cursor-pointer ${
                        team.livery.pattern === p.id
                          ? 'bg-orange-500/20 border-orange-500 text-white'
                          : 'bg-zinc-900/70 border-white/10 text-zinc-300 hover:bg-zinc-800'
                      }`}
                    >
                      <span>{p.label}</span>
                      {team.livery.pattern === p.id && <Check className="w-3.5 h-3.5 text-orange-400" />}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2.5">
                <label className="text-xs font-medium text-zinc-300">Colori Ufficiali (3 Canali)</label>
                {[
                  { key: 'primaryColor' as const, label: 'Primario (Telaio)' },
                  { key: 'secondaryColor' as const, label: 'Secondario (Cofano & Ali)' },
                  { key: 'accentColor' as const, label: 'Accento (Fregi & Casco)' },
                ].map((c) => (
                  <div key={c.key} className="flex items-center justify-between bg-zinc-900/70 border border-white/10 rounded-lg px-3 py-2">
                    <span className="text-xs text-zinc-200">{c.label}</span>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-mono-tabular text-zinc-400 uppercase">
                        {team.livery[c.key]}
                      </span>
                      <input
                        type="color"
                        value={team.livery[c.key]}
                        onChange={(e) => onUpdateLivery({ ...team.livery, [c.key]: e.target.value })}
                        className="w-7 h-7 rounded cursor-pointer bg-transparent border-0"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-3 border-t border-white/10 text-[11px] text-zinc-400">
              Trascina sulla vista 3D per ruotare attorno alla monoposto.
            </div>
          </div>
        </div>
      )}
    </FullscreenSectionShell>
  );
}
