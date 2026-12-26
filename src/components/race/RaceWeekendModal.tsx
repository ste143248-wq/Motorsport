import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CloudRain,
  Droplets,
  Flag,
  Frown,
  Fuel,
  Gauge,
  Laugh,
  Lock,
  Meh,
  Moon,
  Pause,
  Play,
  SlidersHorizontal,
  Smile,
  Sparkles,
  Sun,
  Trophy,
  Wrench,
  X,
} from 'lucide-react';
import {
  CareerState,
  PartType,
  RaceCarTelemetry,
  RaceWeekendSetupState,
  TireCompound,
  WeatherCondition,
} from '../../types/game';
import {
  calculateRacePointsBreakdown,
  calculateSetupFeeling,
  computeChampionshipReverseGrid,
  createRaceWeekendSetup,
  formatLapTime,
  generateSetupFeedback,
  getActiveRaceLineup,
  getBuildingLevel,
  getCurrentCircuit,
  getGridFormatLabel,
  getMaxFuelLapsForRule,
  getPartLabel,
  getPlayerTeam,
  getTierRegulations,
  isDryCompound,
  isGmaRuleActive,
} from '../../utils/careerEngine';
import {
  BASE_LAP_SECONDS,
  computePracticeQualiLapTime,
  createInitialRaceCars,
  estimateFuelTelemetry,
  estimateTireLifeTelemetry,
  getTireCompoundWearBase,
  RaceSimulationContext,
  SafetyCarType,
} from '../../utils/raceSimulation';
import { getTireCompoundColor } from '../../utils/liveryTexture';
import { getGlbTrackForCircuit, type GlbTrackDefinition } from '../../data/glbTracks';
import {
  detectDefaultGraphicsQuality,
  getDeviceMemoryGB,
  GlbLoadStatus,
  GraphicsQuality,
} from '../../utils/glbTrackLoader';
import RaceCircuit3D, {
  BroadcastCameraMode,
  RaceHudSnapshot,
  RaceSessionMode,
} from '../three/RaceCircuit3D';

export interface SingleWeekendStart {
  initialPhase: 'PRACTICE' | 'QUALIFYING' | 'RACE_3D';
  gridOrder: string[] | null;
  forecast: WeatherCondition[];
}

interface RaceWeekendModalProps {
  career: CareerState;
  onCompleteRace: (
    results: RaceCarTelemetry[],
    practiceReserveDriverId?: string | null,
    meta?: { poleDriverId?: string | null; hadRain?: boolean }
  ) => void;
  onAbortToHQ: () => void;
  // WEEKEND SINGOLO (opzionale): se presente, il modal parte dalla fase indicata
  // su una CareerState transitoria e non deve mai salvare nulla.
  singleWeekend?: SingleWeekendStart | null;
  glbTrackOverride?: GlbTrackDefinition | null;
}

type Phase = 'PRACTICE' | 'QUALIFYING' | 'RACE_3D' | 'PODIUM';
type QualiStage = 'Q1' | 'Q2' | 'Q3' | 'FINISHED';
type DriverPanelTab = 'BOX' | 'CONDITION' | 'STRATEGY' | 'SETUP' | null;
type RaceSpeed = 0 | 1 | 2 | 4 | 12;

interface PreRaceDriverStrategy {
  compound: TireCompound;
  fuelLaps: number;
  paceMode: RaceCarTelemetry['paceMode'];
  engineMode: RaceCarTelemetry['engineMode'];
}

const BASE_WEEKEND_TIRE_SETS: Record<TireCompound, number> = {
  [TireCompound.SOFT]: 5,
  [TireCompound.MEDIUM]: 3,
  [TireCompound.HARD]: 2,
  [TireCompound.INTERMEDIATE]: 3,
  [TireCompound.WET]: 2,
};

function createEmptyTireUsage(): Record<TireCompound, number> {
  return {
    [TireCompound.SOFT]: 0,
    [TireCompound.MEDIUM]: 0,
    [TireCompound.HARD]: 0,
    [TireCompound.INTERMEDIATE]: 0,
    [TireCompound.WET]: 0,
  };
}

const PRACTICE_DURATION_SEC = 30 * 60; // 30:00
const QUALI_STAGE_DURATIONS: Record<'Q1' | 'Q2' | 'Q3', number> = {
  Q1: 18 * 60, // 18:00
  Q2: 15 * 60, // 15:00
  Q3: 12 * 60, // 12:00
};

function formatCountdownMMSS(secondsLeft: number): string {
  const clamped = Math.max(0, Math.ceil(secondsLeft));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

const PART_LIST: PartType[] = [
  PartType.MOTORE,
  PartType.CAMBIO,
  PartType.FRENI,
  PartType.SOSPENSIONI,
  PartType.ALETTONE_ANT,
  PartType.ALETTONE_POST,
];

function weatherLabel(w: WeatherCondition): string {
  switch (w) {
    case WeatherCondition.DRY:
      return 'Sereno';
    case WeatherCondition.CLOUDY:
      return 'Nuvoloso';
    case WeatherCondition.LIGHT_RAIN:
      return 'Pioggia';
    case WeatherCondition.HEAVY_RAIN:
      return 'Temporale';
    case WeatherCondition.NIGHT_DRY:
      return 'Notturna';
  }
}

function compoundShort(c: TireCompound): string {
  switch (c) {
    case TireCompound.SOFT:
      return 'S';
    case TireCompound.MEDIUM:
      return 'M';
    case TireCompound.HARD:
      return 'H';
    case TireCompound.INTERMEDIATE:
      return 'I';
    case TireCompound.WET:
      return 'W';
  }
}

function compoundLabel(c: TireCompound): string {
  switch (c) {
    case TireCompound.SOFT:
      return 'Soft';
    case TireCompound.MEDIUM:
      return 'Med';
    case TireCompound.HARD:
      return 'Hard';
    case TireCompound.INTERMEDIATE:
      return 'Inter';
    case TireCompound.WET:
      return 'Wet';
  }
}

function weatherWaterPct(w: WeatherCondition): number {
  switch (w) {
    case WeatherCondition.HEAVY_RAIN:
      return 86;
    case WeatherCondition.LIGHT_RAIN:
      return 42;
    case WeatherCondition.CLOUDY:
      return 4;
    default:
      return 0;
  }
}

function weatherGripPct(w: WeatherCondition, leaderLap: number, totalLaps: number): number {
  const rubber = Math.min(18, Math.round((leaderLap / Math.max(1, totalLaps)) * 22));
  if (w === WeatherCondition.HEAVY_RAIN) return Math.max(38, 44 + Math.round(rubber * 0.2));
  if (w === WeatherCondition.LIGHT_RAIN) return Math.max(58, 62 + Math.round(rubber * 0.35));
  return Math.min(100, 76 + rubber);
}

function estimateLapWaterPct(
  targetLap: number,
  totalLaps: number,
  forecast: WeatherCondition[]
): number {
  const ratio = Math.max(0, Math.min(1, (targetLap - 1) / Math.max(1, totalLaps)));
  const scaled = ratio * 4;
  const idx = Math.min(3, Math.floor(scaled));
  const localFrac = scaled - idx;
  const curW = weatherWaterPct(forecast[idx] ?? forecast[0]);
  const nextW = weatherWaterPct(forecast[Math.min(3, idx + 1)] ?? forecast[idx] ?? forecast[0]);
  // Smooth pre-transition ramp in the last 35% of each race quarter
  const blend = localFrac > 0.65 && idx < 3 ? (localFrac - 0.65) / 0.35 : 0;
  return Math.round(curW + (nextW - curW) * blend);
}

type SmileyTier = {
  label: string;
  textClass: string;
  badgeClass: string;
  icon: 'FROWN' | 'MEH' | 'SMILE' | 'LAUGH';
};

function getSetupSmiley(pct: number): SmileyTier {
  if (pct >= 93) {
    return {
      label: 'Assetto Perfetto',
      textClass: 'text-violet-300',
      badgeClass: 'bg-violet-950/85 border-violet-400/70 text-violet-300',
      icon: 'LAUGH',
    };
  }
  if (pct >= 80) {
    return {
      label: 'Ottima',
      textClass: 'text-emerald-400',
      badgeClass: 'bg-emerald-950/80 border-emerald-500/60 text-emerald-400',
      icon: 'SMILE',
    };
  }
  if (pct >= 65) {
    return {
      label: 'Buona',
      textClass: 'text-lime-300',
      badgeClass: 'bg-lime-950/80 border-lime-500/60 text-lime-300',
      icon: 'SMILE',
    };
  }
  if (pct >= 45) {
    return {
      label: 'Discreta',
      textClass: 'text-amber-300',
      badgeClass: 'bg-amber-950/80 border-amber-500/60 text-amber-300',
      icon: 'MEH',
    };
  }
  return {
    label: 'Scarsa',
    textClass: 'text-pink-400',
    badgeClass: 'bg-pink-950/80 border-pink-500/60 text-pink-400',
    icon: 'FROWN',
  };
}

function getParamFeelingPct(val: number, ideal: number): number {
  return Math.round(Math.max(0, Math.min(100, 100 - Math.abs(val - ideal) * 2.2)));
}

function SmileyIcon({ icon, className }: { icon: SmileyTier['icon']; className?: string }) {
  if (icon === 'LAUGH') return <Laugh className={className} />;
  if (icon === 'SMILE') return <Smile className={className} />;
  if (icon === 'MEH') return <Meh className={className} />;
  return <Frown className={className} />;
}

export default function RaceWeekendModal({
  career,
  onCompleteRace,
  onAbortToHQ,
  singleWeekend,
  glbTrackOverride,
}: RaceWeekendModalProps) {
  const playerTeam = getPlayerTeam(career);
  const circuit = getCurrentCircuit(career);
  const lineup = getActiveRaceLineup(career);
  const starter1 = lineup.slot1Driver;
  const starter2 = lineup.slot2Driver;
  const simBonus = (getBuildingLevel(career, 'simulatore') - 1) * 2;
  const tierRegs = getTierRegulations(career, playerTeam.tier);
  const refuelingAllowed = tierRegs.fuelRule !== 'BANNED';
  const maxFuelLaps = getMaxFuelLapsForRule(circuit.laps, tierRegs.fuelRule);
  const ersAllowed = tierRegs.ersAllowed;
  const tyreWarmupBan = isGmaRuleActive(career, 'TYRE_WARMUP_BAN', playerTeam.tier);
  const isReverseGridFormat = tierRegs.gridFormat !== 'CLASSIC_QUALI';
  const isSeasonFinale =
    career.currentRoundIndex + 1 >= career.calendars[playerTeam.tier].length;
  const quickFuelOptions = Array.from(
    new Set(
      [
        Math.min(4, maxFuelLaps),
        Math.max(Math.min(4, maxFuelLaps), Math.floor(maxFuelLaps * 0.5)),
        Math.max(Math.min(4, maxFuelLaps), Math.floor(maxFuelLaps * 0.8)),
        maxFuelLaps,
      ].filter((v) => v >= Math.min(4, maxFuelLaps) && v <= maxFuelLaps)
    )
  ).sort((a, b) => a - b);

  const [phase, setPhase] = useState<Phase>(singleWeekend?.initialPhase ?? 'PRACTICE');
  const [weekend, setWeekend] = useState<RaceWeekendSetupState>(() => {
    const base = createRaceWeekendSetup(career);
    if (!singleWeekend) return base;
    // WEEKEND SINGOLO: meteo scelto dall'utente e, per "Solo Gara", griglia
    // casuale con qualifiche già segnate come fatte (niente simulazione quali).
    return {
      ...base,
      forecast: singleWeekend.forecast,
      ...(singleWeekend.gridOrder
        ? {
            gridOrder: singleWeekend.gridOrder,
            qualifyingDone: true,
            poleDriverId: singleWeekend.gridOrder[0] ?? null,
          }
        : {}),
    };
  });
  const [qualiCompound, setQualiCompound] = useState<TireCompound>(
    weekend.forecast[0] === WeatherCondition.HEAVY_RAIN
      ? TireCompound.WET
      : weekend.forecast[0] === WeatherCondition.LIGHT_RAIN
        ? TireCompound.INTERMEDIATE
        : TireCompound.SOFT
  );

  // Live Race / Practice / Qualifying 3D State (single mounted RaceCircuit3D across all 3 phases)
  const phaseRef = useRef<Phase>(phase);
  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  const carsRef = useRef<RaceCarTelemetry[]>([]);
  const carsInitializedRef = useRef(false);
  if (!carsInitializedRef.current) {
    carsInitializedRef.current = true;
    const baseCars = createInitialRaceCars(career, weekend, qualiCompound);
    // Start Practice 3D & Qualifying 3D with cars parked inside the real pit stalls
    let aiStagger = 0;
    carsRef.current = baseCars.map((c) => {
      const staggerSec = c.isPlayer ? 0 : 1.5 + aiStagger++ * 1.1;
      return {
        ...c,
        inPitLane: true,
        pitPhase: 'STOPPED',
        pitTimerSec: staggerSec,
        trackProgress: 0,
        smoothLateral: 0,
        currentSpeed: 0,
        speedKmh: 0,
        lap: 1,
        bestLapSec: 0,
        lastLapSec: 0,
        qualifyingBestSec: 0,
        eliminatedInStage: null,
        onOutLap: false,
        stintLapsDone: 0,
        targetRunLaps: 2,
        finishedFlagLap: false,
      };
    });
  }

  const safetyCarProgressRef = useRef<number>(0.15);
  const simCtxRef = useRef<RaceSimulationContext>({
    scType: 'NONE',
    scLapsRemaining: 0,
    scEventsCount: 0,
    crashesCount: 0,
    raceTimeSec: 0,
    sessionCheckeredFlag: false,
    playerKnowledge: [weekend.driver1Knowledge, weekend.driver2Knowledge],
    lastEventMessage: null,
    lastEventType: null,
    lastEventAtRaceSec: -999,
  });
  useEffect(() => {
    simCtxRef.current.playerKnowledge = [weekend.driver1Knowledge, weekend.driver2Knowledge];
  }, [weekend.driver1Knowledge, weekend.driver2Knowledge]);

  const [hudTick, setHudTick] = useState(0);
  const [raceSpeed, setRaceSpeed] = useState<RaceSpeed>(0);
  const [cameraMode, setCameraMode] = useState<BroadcastCameraMode>('MEDIA');
  const [activeFollowSlot, setActiveFollowSlot] = useState<1 | 2>(1);
  const [followDriverId, setFollowDriverId] = useState<string | null>(null);
  const [isCircuitReady, setIsCircuitReady] = useState(false);
  const [sessionChoice, setSessionChoice] = useState<'PRACTICE' | 'QUALIFYING' | null>('PRACTICE');
  const [setupModalSlot, setSetupModalSlot] = useState<1 | 2 | null>(null);
  const [currentWeather, setCurrentWeather] = useState<WeatherCondition>(weekend.forecast[0]);
  const [safetyCarType, setSafetyCarType] = useState<SafetyCarType>('NONE');
  const [safetyCarLaps, setSafetyCarLaps] = useState(0);
  const [liveEventBanner, setLiveEventBanner] = useState<{
    message: string;
    type: RaceSimulationContext['lastEventType'];
    atRaceSec: number;
  } | null>(null);
  const [leaderLap, setLeaderLap] = useState(1);
  const [raceTimeSec, setRaceTimeSec] = useState(0);
  const [finalResults, setFinalResults] = useState<RaceCarTelemetry[]>([]);
  const [p1Panel, setP1Panel] = useState<DriverPanelTab>(null);
  const [p2Panel, setP2Panel] = useState<DriverPanelTab>(null);
  const [timingCollapsed, setTimingCollapsed] = useState(false);
  const [weatherCollapsed, setWeatherCollapsed] = useState(false);
  const [startLights, setStartLights] = useState<{ lit: number; started: boolean }>({
    lit: 0,
    started: false,
  });
  const [raceBriefingOpen, setRaceBriefingOpen] = useState(false);
  const [preRaceStrat1, setPreRaceStrat1] = useState<PreRaceDriverStrategy>(() => ({
    compound: TireCompound.SOFT,
    fuelLaps: Math.min(18, Math.max(10, circuit.laps + 1)),
    paceMode: 'SPINGI',
    engineMode: 'NORMALE',
  }));
  const [preRaceStrat2, setPreRaceStrat2] = useState<PreRaceDriverStrategy>(() => ({
    compound: TireCompound.MEDIUM,
    fuelLaps: Math.min(18, Math.max(10, circuit.laps + 1)),
    paceMode: 'NEUTRO',
    engineMode: 'NORMALE',
  }));
  const qualiSetsUsedRef = useRef<{
    1: Record<TireCompound, number>;
    2: Record<TireCompound, number>;
  }>({
    1: createEmptyTireUsage(),
    2: createEmptyTireUsage(),
  });
  const racePitSetsCountedRef = useRef<{ 1: number; 2: number }>({ 1: 0, 2: 0 });
  const q1TiresRef = useRef<Record<string, TireCompound>>({});
  const q2TiresRef = useRef<Record<string, TireCompound>>({});
  const q3TiresRef = useRef<Record<string, TireCompound>>({});

  // Session Countdown Timer & 3-Stage F1 Qualifying State (Q1 -> Q2 -> Q3)
  const [qualiStage, setQualiStage] = useState<QualiStage>('Q1');
  const [sessionElapsedSec, setSessionElapsedSec] = useState(0);
  const [checkeredFlag, setCheckeredFlag] = useState(false);
  const [q1Times, setQ1Times] = useState<Record<string, number>>({});
  const [q2Times, setQ2Times] = useState<Record<string, number>>({});
  const [q3Times, setQ3Times] = useState<Record<string, number>>({});
  const [eliminatedQ1, setEliminatedQ1] = useState<string[]>([]);
  const [eliminatedQ2, setEliminatedQ2] = useState<string[]>([]);
  const [finalGridOrder, setFinalGridOrder] = useState<string[]>([]);

  const qualiStageRef = useRef<QualiStage>(qualiStage);
  const q1TimesRef = useRef<Record<string, number>>(q1Times);
  const q2TimesRef = useRef<Record<string, number>>(q2Times);
  const q3TimesRef = useRef<Record<string, number>>(q3Times);
  const eliminatedQ1Ref = useRef<string[]>(eliminatedQ1);
  const eliminatedQ2Ref = useRef<string[]>(eliminatedQ2);
  const finalGridOrderRef = useRef<string[]>(finalGridOrder);
  const currentWeatherRef = useRef<WeatherCondition>(currentWeather);
  const qualiCompoundRef = useRef<TireCompound>(qualiCompound);
  const weekendRef = useRef<RaceWeekendSetupState>(weekend);

  qualiStageRef.current = qualiStage;
  q1TimesRef.current = q1Times;
  q2TimesRef.current = q2Times;
  q3TimesRef.current = q3Times;
  eliminatedQ1Ref.current = eliminatedQ1;
  eliminatedQ2Ref.current = eliminatedQ2;
  finalGridOrderRef.current = finalGridOrder;
  currentWeatherRef.current = currentWeather;
  qualiCompoundRef.current = qualiCompound;
  weekendRef.current = weekend;

  // Real GLB track mapping, local Cache API download progress, and device RAM quality selector
  const glbTrack = useMemo(
    () =>
      glbTrackOverride ??
      getGlbTrackForCircuit(
        circuit,
        career.currentRoundIndex,
        career.season,
        playerTeam.tier
      ),
    [glbTrackOverride, circuit, career.currentRoundIndex, career.season, playerTeam.tier]
  );
  const [graphicsQuality, setGraphicsQuality] = useState<GraphicsQuality>(() => {
    try {
      const saved = localStorage.getItem('mm_graphics_quality_v2');
      if (saved === 'HIGH' || saved === 'MEDIUM' || saved === 'LOW') return saved;
    } catch {
      // ignore storage errors
    }
    return detectDefaultGraphicsQuality();
  });
  const [glbStatus, setGlbStatus] = useState<GlbLoadStatus>({
    phase: 'IDLE',
    trackLabel: glbTrack.label,
    progress: 0,
    loadedMB: 0,
    totalMB: glbTrack.approxSizeMB,
    fromCache: false,
  });
  const [glbSplinePoints, setGlbSplinePoints] = useState<[number, number, number][] | null>(null);
  const deviceMemoryGB = useMemo(() => getDeviceMemoryGB(), []);

  const handleSelectQuality = (q: GraphicsQuality) => {
    setGraphicsQuality(q);
    try {
      localStorage.setItem('mm_graphics_quality_v2', q);
    } catch {
      // ignore storage errors
    }
  };

  const activeSplinePoints = glbSplinePoints ?? circuit.splinePoints;

  // Precompute SVG minimap projection straight from active spline (real GLB once loaded, procedural fallback before)
  const minimapData = useMemo(() => {
    const pts = activeSplinePoints;
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const p of pts) {
      if (p[0] < minX) minX = p[0];
      if (p[0] > maxX) maxX = p[0];
      if (p[2] < minZ) minZ = p[2];
      if (p[2] > maxZ) maxZ = p[2];
    }
    const spanX = Math.max(10, maxX - minX);
    const spanZ = Math.max(10, maxZ - minZ);
    const pad = 12;
    const size = 140;
    const scale = (size - pad * 2) / Math.max(spanX, spanZ);
    const ox = (size - spanX * scale) / 2;
    const oz = (size - spanZ * scale) / 2;

    const project = (x: number, z: number) => ({
      x: ox + (x - minX) * scale,
      y: oz + (z - minZ) * scale,
    });

    const pathD =
      pts
        .map((p, i) => {
          const sp = project(p[0], p[2]);
          return `${i === 0 ? 'M' : 'L'}${sp.x.toFixed(1)},${sp.y.toFixed(1)}`;
        })
        .join(' ') + ' Z';

    const sfPt = project(pts[0][0], pts[0][2]);
    return { size, pathD, project, sfPt };
  }, [activeSplinePoints]);

  // Helper to estimate a car's world (x, z) along the active spline for the vector minimap
  const getCarMinimapCoords = (trackProgress: number) => {
    const pts = activeSplinePoints;
    const n = pts.length;
    const t = ((trackProgress % 1) + 1) % 1;
    const f = t * n;
    const idx = Math.floor(f) % n;
    const nextIdx = (idx + 1) % n;
    const alpha = f - Math.floor(f);
    const x = pts[idx][0] + (pts[nextIdx][0] - pts[idx][0]) * alpha;
    const z = pts[idx][2] + (pts[nextIdx][2] - pts[idx][2]) * alpha;
    return minimapData.project(x, z);
  };

  // Practice Setup Handlers
  const updateSetupSlider = (
    slot: 1 | 2,
    field: 'downforce' | 'gearRatio' | 'suspension',
    value: number
  ) => {
    setWeekend((prev) => {
      if (slot === 1) {
        return { ...prev, driver1Setup: { ...prev.driver1Setup, [field]: value } };
      }
      return { ...prev, driver2Setup: { ...prev.driver2Setup, [field]: value } };
    });
  };

  const runPracticeStint = () => {
    setWeekend((prev) => {
      const f1 = calculateSetupFeeling(prev.driver1Setup, prev.driver1Ideal, simBonus);
      const f2 = calculateSetupFeeling(prev.driver2Setup, prev.driver2Ideal, simBonus);
      return {
        ...prev,
        practiceDone: true,
        driver1Knowledge: f1,
        driver2Knowledge: f2,
        driver1FeedbackText: generateSetupFeedback(prev.driver1Setup, prev.driver1Ideal, f1),
        driver2FeedbackText: generateSetupFeedback(prev.driver2Setup, prev.driver2Ideal, f2),
      };
    });
  };

  const simulatePractice = () => {
    setWeekend((prev) => {
      const jitter = () => Math.round((Math.random() - 0.5) * 4);
      const clamp = (v: number) => Math.max(5, Math.min(95, v));
      const s1 = {
        downforce: clamp(prev.driver1Ideal.downforce + jitter()),
        gearRatio: clamp(prev.driver1Ideal.gearRatio + jitter()),
        suspension: clamp(prev.driver1Ideal.suspension + jitter()),
      };
      const s2 = {
        downforce: clamp(prev.driver2Ideal.downforce + jitter()),
        gearRatio: clamp(prev.driver2Ideal.gearRatio + jitter()),
        suspension: clamp(prev.driver2Ideal.suspension + jitter()),
      };
      const f1 = Math.max(95, calculateSetupFeeling(s1, prev.driver1Ideal, simBonus));
      const f2 = Math.max(95, calculateSetupFeeling(s2, prev.driver2Ideal, simBonus));
      return {
        ...prev,
        practiceDone: true,
        driver1Setup: s1,
        driver2Setup: s2,
        driver1Knowledge: f1,
        driver2Knowledge: f2,
        driver1FeedbackText: generateSetupFeedback(s1, prev.driver1Ideal, f1),
        driver2FeedbackText: generateSetupFeedback(s2, prev.driver2Ideal, f2),
      };
    });
  };

  const sortDriversByTimes = (
    driverIds: string[],
    timesMap: Record<string, number>,
    fallbackOrder: string[]
  ): string[] => {
    return [...driverIds].sort((a, b) => {
      const ta = timesMap[a];
      const tb = timesMap[b];
      const hasA = typeof ta === 'number' && ta > 0;
      const hasB = typeof tb === 'number' && tb > 0;
      if (hasA && hasB) return ta - tb;
      if (hasA) return -1;
      if (hasB) return 1;
      return fallbackOrder.indexOf(a) - fallbackOrder.indexOf(b);
    });
  };

  const resetCarsForTrackSession = (
    compound: TireCompound,
    mode: 'PRACTICE' | 'QUALIFYING',
    elimQ1Ids: string[] = [],
    elimQ2Ids: string[] = []
  ) => {
    const elim1Set = new Set(elimQ1Ids);
    const elim2Set = new Set(elimQ2Ids);
    const baseCars = createInitialRaceCars(career, weekendRef.current, compound);
    let aiStagger = 0;
    carsRef.current = baseCars.map((c) => {
      const elimStage: 'Q1' | 'Q2' | null = elim1Set.has(c.driverId)
        ? 'Q1'
        : elim2Set.has(c.driverId)
          ? 'Q2'
          : null;
      const staggerSec = c.isPlayer || elimStage ? 0 : 1.4 + aiStagger++ * 1.05;
      return {
        ...c,
        inPitLane: true,
        pitPhase: 'STOPPED',
        pitTimerSec: elimStage ? 9999 : staggerSec,
        pitRequested: false,
        trackProgress: 0,
        smoothLateral: 0,
        currentSpeed: 0,
        speedKmh: 0,
        lap: 1,
        bestLapSec: 0,
        lastLapSec: 0,
        qualifyingBestSec: 0,
        qualifyingBestCompound: undefined,
        eliminatedInStage: elimStage,
        onOutLap: false,
        stintLapsDone: 0,
        targetRunLaps: mode === 'QUALIFYING' ? 1 : 2,
        finishedFlagLap: false,
      };
    });
    simCtxRef.current = {
      ...simCtxRef.current,
      raceTimeSec: 0,
      sessionCheckeredFlag: false,
      playerKnowledge: [weekendRef.current.driver1Knowledge, weekendRef.current.driver2Knowledge],
    };
    setSessionElapsedSec(0);
    setCheckeredFlag(false);
    setHudTick((t) => t + 1);
  };

  const resetQualifyingToQ1 = (openChoiceModal: boolean) => {
    qualiStageRef.current = 'Q1';
    q1TimesRef.current = {};
    q2TimesRef.current = {};
    q3TimesRef.current = {};
    q1TiresRef.current = {};
    q2TiresRef.current = {};
    q3TiresRef.current = {};
    eliminatedQ1Ref.current = [];
    eliminatedQ2Ref.current = [];
    finalGridOrderRef.current = [];
    qualiSetsUsedRef.current = {
      1: createEmptyTireUsage(),
      2: createEmptyTireUsage(),
    };
    setQualiStage('Q1');
    setQ1Times({});
    setQ2Times({});
    setQ3Times({});
    setEliminatedQ1([]);
    setEliminatedQ2([]);
    setFinalGridOrder([]);
    resetCarsForTrackSession(qualiCompoundRef.current, 'QUALIFYING', [], []);
    setRaceSpeed(openChoiceModal ? 0 : 1);
  };

  const collectStageTimesFromCars = (
    baseTimes: Record<string, number>,
    baseTires: Record<string, TireCompound>
  ): { times: Record<string, number>; tires: Record<string, TireCompound> } => {
    const times = { ...baseTimes };
    const tires = { ...baseTires };
    carsRef.current.forEach((c) => {
      if (c.qualifyingBestSec && c.qualifyingBestSec > 0) {
        const prev = times[c.driverId];
        if (!prev || c.qualifyingBestSec < prev) {
          times[c.driverId] = c.qualifyingBestSec;
          tires[c.driverId] = c.qualifyingBestCompound ?? c.compound;
        }
      }
    });
    return { times, tires };
  };

  const fillMissingTimes = (
    driverIds: string[],
    stageData: { times: Record<string, number>; tires: Record<string, TireCompound> },
    includePlayers: boolean
  ): { times: Record<string, number>; tires: Record<string, TireCompound> } => {
    const times = { ...stageData.times };
    const tires = { ...stageData.tires };
    const wCond = currentWeatherRef.current;
    const comp = qualiCompoundRef.current;
    const wk = weekendRef.current;
    driverIds.forEach((id) => {
      if (times[id] && times[id] > 0) return;
      const car = carsRef.current.find((c) => c.driverId === id);
      if (car?.isPlayer && !includePlayers) return;
      const slotFeel = car?.isPlayer
        ? car.playerSlot === 1
          ? wk.driver1Knowledge
          : wk.driver2Knowledge
        : undefined;
      const dryOrWetComp = car?.isPlayer
        ? comp
        : wCond === WeatherCondition.HEAVY_RAIN
          ? TireCompound.WET
          : wCond === WeatherCondition.LIGHT_RAIN
            ? TireCompound.INTERMEDIATE
            : TireCompound.SOFT;
      if (car?.isPlayer && car.playerSlot) {
        const slotKey: 1 | 2 = car.playerSlot === 2 ? 2 : 1;
        qualiSetsUsedRef.current[slotKey][comp] =
          (qualiSetsUsedRef.current[slotKey][comp] ?? 0) + 1;
      }
      times[id] = computePracticeQualiLapTime(
        career,
        id,
        dryOrWetComp,
        wCond,
        slotFeel,
        'ATTACCO',
        'SORPASSO'
      );
      tires[id] = dryOrWetComp;
    });
    return { times, tires };
  };

  const advanceQualifyingStage = (simulateUnsetPlayers = false) => {
    const stage = qualiStageRef.current;
    const fallbackOrder = weekendRef.current.gridOrder;
    const allIds = carsRef.current.map((c) => c.driverId);

    if (stage === 'Q1') {
      const mergedQ1 = fillMissingTimes(
        allIds,
        collectStageTimesFromCars(q1TimesRef.current, q1TiresRef.current),
        simulateUnsetPlayers
      );
      const sorted20 = sortDriversByTimes(allIds, mergedQ1.times, fallbackOrder);
      const elim1 = sorted20.slice(15, 20);
      q1TimesRef.current = mergedQ1.times;
      q1TiresRef.current = mergedQ1.tires;
      eliminatedQ1Ref.current = elim1;
      qualiStageRef.current = 'Q2';
      q2TimesRef.current = {};
      q2TiresRef.current = {};
      setQ1Times(mergedQ1.times);
      setEliminatedQ1(elim1);
      setQ2Times({});
      setQualiStage('Q2');
      setWeekend((prev) => ({
        ...prev,
        gridOrder: sorted20,
        qualifyingTimes: { ...mergedQ1.times },
      }));
      resetCarsForTrackSession(qualiCompoundRef.current, 'QUALIFYING', elim1, []);
      return;
    }

    if (stage === 'Q2') {
      const elim1 = eliminatedQ1Ref.current;
      const q2Pool = allIds.filter((id) => !elim1.includes(id));
      const mergedQ2 = fillMissingTimes(
        q2Pool,
        collectStageTimesFromCars(q2TimesRef.current, q2TiresRef.current),
        simulateUnsetPlayers
      );
      const sorted15 = sortDriversByTimes(q2Pool, mergedQ2.times, fallbackOrder);
      const elim2 = sorted15.slice(10, 15);
      q2TimesRef.current = mergedQ2.times;
      q2TiresRef.current = mergedQ2.tires;
      eliminatedQ2Ref.current = elim2;
      qualiStageRef.current = 'Q3';
      q3TimesRef.current = {};
      q3TiresRef.current = {};
      setQ2Times(mergedQ2.times);
      setEliminatedQ2(elim2);
      setQ3Times({});
      setQualiStage('Q3');
      setWeekend((prev) => ({
        ...prev,
        gridOrder: [...sorted15, ...elim1],
        qualifyingTimes: { ...q1TimesRef.current, ...mergedQ2.times },
      }));
      resetCarsForTrackSession(qualiCompoundRef.current, 'QUALIFYING', elim1, elim2);
      return;
    }

    if (stage === 'Q3') {
      const elim1 = eliminatedQ1Ref.current;
      const elim2 = eliminatedQ2Ref.current;
      const q3Pool = allIds.filter((id) => !elim1.includes(id) && !elim2.includes(id));
      const mergedQ3 = fillMissingTimes(
        q3Pool,
        collectStageTimesFromCars(q3TimesRef.current, q3TiresRef.current),
        simulateUnsetPlayers
      );
      const sorted10 = sortDriversByTimes(q3Pool, mergedQ3.times, fallbackOrder);
      const officialGrid = [...sorted10, ...elim2, ...elim1];
      const finalTimes: Record<string, number> = {};
      elim1.forEach((id) => {
        if (q1TimesRef.current[id]) finalTimes[id] = q1TimesRef.current[id];
      });
      elim2.forEach((id) => {
        if (q2TimesRef.current[id]) finalTimes[id] = q2TimesRef.current[id];
      });
      sorted10.forEach((id) => {
        if (mergedQ3.times[id]) finalTimes[id] = mergedQ3.times[id];
      });

      const poleDriverId = sorted10[0] ?? null;
      const qualiTires: Record<string, TireCompound> = {};
      carsRef.current.forEach((c) => {
        const comp = elim1.includes(c.driverId)
          ? q1TiresRef.current[c.driverId]
          : elim2.includes(c.driverId)
            ? q2TiresRef.current[c.driverId] ?? q1TiresRef.current[c.driverId]
            : mergedQ3.tires[c.driverId] ?? q2TiresRef.current[c.driverId] ?? q1TiresRef.current[c.driverId];
        qualiTires[c.driverId] = comp ?? c.qualifyingBestCompound ?? c.compound;
      });
      q3TimesRef.current = mergedQ3.times;
      q3TiresRef.current = mergedQ3.tires;
      finalGridOrderRef.current = officialGrid;
      qualiStageRef.current = 'FINISHED';
      setQ3Times(mergedQ3.times);
      setFinalGridOrder(officialGrid);
      setQualiStage('FINISHED');
      setCheckeredFlag(false);
      setRaceSpeed(0);
      setWeekend((prev) => ({
        ...prev,
        qualifyingDone: true,
        gridOrder: officialGrid,
        qualifyingTimes: finalTimes,
        qualifyingTireByDriver: qualiTires,
        poleDriverId,
      }));
      carsRef.current = carsRef.current.map((c) => ({
        ...c,
        inPitLane: true,
        pitPhase: 'STOPPED',
        pitRequested: false,
        currentSpeed: 0,
        speedKmh: 0,
        eliminatedInStage: elim1.includes(c.driverId)
          ? 'Q1'
          : elim2.includes(c.driverId)
            ? 'Q2'
            : null,
      }));
      setHudTick((t) => t + 1);
    }
  };

  const simulateFullQualifying = (): RaceWeekendSetupState => {
    const fallbackOrder = weekendRef.current.gridOrder;
    const allIds = carsRef.current.map((c) => c.driverId);
    const stage = qualiStageRef.current;

    let resQ1 = { times: { ...q1TimesRef.current }, tires: { ...q1TiresRef.current } };
    let elim1 = [...eliminatedQ1Ref.current];
    if (stage === 'Q1') {
      resQ1 = fillMissingTimes(
        allIds,
        collectStageTimesFromCars(resQ1.times, resQ1.tires),
        true
      );
      const sorted20 = sortDriversByTimes(allIds, resQ1.times, fallbackOrder);
      elim1 = sorted20.slice(15, 20);
    }

    const q2Pool = allIds.filter((id) => !elim1.includes(id));
    let resQ2 = { times: { ...q2TimesRef.current }, tires: { ...q2TiresRef.current } };
    let elim2 = [...eliminatedQ2Ref.current];
    if (stage === 'Q1' || stage === 'Q2') {
      const liveQ2 =
        stage === 'Q2'
          ? collectStageTimesFromCars(resQ2.times, resQ2.tires)
          : resQ2;
      resQ2 = fillMissingTimes(q2Pool, liveQ2, true);
      const sorted15 = sortDriversByTimes(q2Pool, resQ2.times, fallbackOrder);
      elim2 = sorted15.slice(10, 15);
    }

    const q3Pool = allIds.filter((id) => !elim1.includes(id) && !elim2.includes(id));
    let resQ3 = { times: { ...q3TimesRef.current }, tires: { ...q3TiresRef.current } };
    const liveQ3 =
      stage === 'Q3'
        ? collectStageTimesFromCars(resQ3.times, resQ3.tires)
        : resQ3;
    resQ3 = fillMissingTimes(q3Pool, liveQ3, true);
    const sorted10 = sortDriversByTimes(q3Pool, resQ3.times, fallbackOrder);

    const officialGrid =
      stage === 'FINISHED' && finalGridOrderRef.current.length === allIds.length
        ? finalGridOrderRef.current
        : [...sorted10, ...elim2, ...elim1];

    const finalTimes: Record<string, number> = {};
    elim1.forEach((id) => {
      if (resQ1.times[id]) finalTimes[id] = resQ1.times[id];
    });
    elim2.forEach((id) => {
      if (resQ2.times[id]) finalTimes[id] = resQ2.times[id];
    });
    sorted10.forEach((id) => {
      if (resQ3.times[id]) finalTimes[id] = resQ3.times[id];
    });

    q1TimesRef.current = resQ1.times;
    q2TimesRef.current = resQ2.times;
    q3TimesRef.current = resQ3.times;
    q1TiresRef.current = resQ1.tires;
    q2TiresRef.current = resQ2.tires;
    q3TiresRef.current = resQ3.tires;
    eliminatedQ1Ref.current = elim1;
    eliminatedQ2Ref.current = elim2;
    finalGridOrderRef.current = officialGrid;
    qualiStageRef.current = 'FINISHED';

    setQ1Times(resQ1.times);
    setQ2Times(resQ2.times);
    setQ3Times(resQ3.times);
    setEliminatedQ1(elim1);
    setEliminatedQ2(elim2);
    setFinalGridOrder(officialGrid);
    setQualiStage('FINISHED');
    setCheckeredFlag(false);
    setRaceSpeed(0);

    const poleDriverId = sorted10[0] ?? null;
    const qualiTires: Record<string, TireCompound> = {
      ...(weekendRef.current.qualifyingTireByDriver ?? {}),
    };
    carsRef.current.forEach((c) => {
      const comp = elim1.includes(c.driverId)
        ? resQ1.tires[c.driverId]
        : elim2.includes(c.driverId)
          ? resQ2.tires[c.driverId] ?? resQ1.tires[c.driverId]
          : resQ3.tires[c.driverId] ?? resQ2.tires[c.driverId] ?? resQ1.tires[c.driverId];
      qualiTires[c.driverId] = comp ?? qualiTires[c.driverId] ?? c.qualifyingBestCompound ?? c.compound;
    });

    const updatedWeekend: RaceWeekendSetupState = {
      ...weekendRef.current,
      qualifyingDone: true,
      gridOrder: officialGrid,
      qualifyingTimes: finalTimes,
      qualifyingTireByDriver: qualiTires,
      poleDriverId,
    };
    setWeekend(updatedWeekend);

    carsRef.current = carsRef.current.map((c) => ({
      ...c,
      inPitLane: true,
      pitPhase: 'STOPPED',
      pitRequested: false,
      currentSpeed: 0,
      speedKmh: 0,
      eliminatedInStage: elim1.includes(c.driverId)
        ? 'Q1'
        : elim2.includes(c.driverId)
          ? 'Q2'
          : null,
    }));
    setHudTick((t) => t + 1);
    return updatedWeekend;
  };

  const enterQualifying = () => {
    runPracticeStint();
    setP1Panel(null);
    setP2Panel(null);
    setSetupModalSlot(null);
    setFollowDriverId(null);
    if (isReverseGridFormat) {
      // Skip qualifying directly to Briefing Griglia with reverse championship grid!
      startRace3D();
      return;
    }
    resetQualifyingToQ1(true);
    setPhase('QUALIFYING');
    setSessionChoice('QUALIFYING');
  };

  const enterPractice = () => {
    resetCarsForTrackSession(qualiCompoundRef.current, 'PRACTICE');
    setP1Panel(null);
    setP2Panel(null);
    setSetupModalSlot(null);
    setFollowDriverId(null);
    setRaceSpeed(1);
    setPhase('PRACTICE');
    setSessionChoice(null);
  };

  const sendCarOutFromBox = (slot: 1 | 2) => {
    if (phaseRef.current === 'QUALIFYING') {
      const target = carsRef.current.find((c) => c.isPlayer && c.playerSlot === slot);
      if (target && !target.eliminatedInStage && qualiStageRef.current !== 'FINISHED') {
        qualiSetsUsedRef.current[slot][target.nextCompound] =
          (qualiSetsUsedRef.current[slot][target.nextCompound] ?? 0) + 1;
      }
    }
    updatePlayerCar(slot, (c) => {
      if (c.eliminatedInStage || (phaseRef.current === 'QUALIFYING' && qualiStageRef.current === 'FINISHED')) {
        return c;
      }
      return {
        ...c,
        compound: c.nextCompound,
        tireWear: 100,
        tireTemp: tyreWarmupBan ? 58 : 74,
        inPitLane: true,
        pitPhase: 'EXITING',
        pitRequested: false,
        onOutLap: true,
        stintLapsDone: 0,
        targetRunLaps: phaseRef.current === 'QUALIFYING' ? 1 : 2,
        finishedFlagLap: false,
        trackProgress: 0.01,
        currentSpeed: 12,
        speedKmh: 80,
      };
    });
  };

  const callCarToBoxImmediate = (slot: 1 | 2) => {
    updatePlayerCar(slot, (c) => ({
      ...c,
      compound: c.nextCompound,
      tireWear: 100,
      tireTemp: tyreWarmupBan ? 58 : 74,
      inPitLane: true,
      pitPhase: 'STOPPED',
      pitRequested: false,
      onOutLap: false,
      trackProgress: 0,
      currentSpeed: 0,
      speedKmh: 0,
    }));
  };

  const getRemainingTireSets = (slot: 1 | 2, compound: TireCompound): number => {
    const used = qualiSetsUsedRef.current[slot]?.[compound] ?? 0;
    return Math.max(0, (BASE_WEEKEND_TIRE_SETS[compound] ?? 2) - used);
  };

  const estimateCompoundStintRange = (
    compound: TireCompound,
    weather: WeatherCondition
  ): { min: number; max: number } => {
    const isWet =
      weather === WeatherCondition.LIGHT_RAIN || weather === WeatherCondition.HEAVY_RAIN;
    const baseWearPerLap = Math.max(
      2.2,
      6.5 * getTireCompoundWearBase(compound, isWet) * (circuit.keyStats.usuraGomme * 0.3)
    );
    const estCenter = Math.round(78 / baseWearPerLap);
    return {
      min: Math.max(4, estCenter - 1),
      max: Math.max(6, estCenter + 1),
    };
  };

  const startRace3D = () => {
    let weekendForRace: RaceWeekendSetupState;
    if (isReverseGridFormat) {
      const baseIds = weekendRef.current.gridOrder;
      const reversedGrid = computeChampionshipReverseGrid(
        career,
        playerTeam.tier,
        baseIds,
        tierRegs.gridFormat
      );
      weekendForRace = {
        ...weekendRef.current,
        qualifyingDone: true,
        gridOrder: reversedGrid,
        poleDriverId: null,
      };
      finalGridOrderRef.current = reversedGrid;
      qualiStageRef.current = 'FINISHED';
      setFinalGridOrder(reversedGrid);
      setWeekend(weekendForRace);
    } else {
      weekendForRace =
        qualiStageRef.current === 'FINISHED' && weekendRef.current.qualifyingDone
          ? weekendRef.current
          : simulateFullQualifying();
    }

    const startWeather = weekendForRace.forecast[0];
    const isDryStart =
      startWeather !== WeatherCondition.LIGHT_RAIN &&
      startWeather !== WeatherCondition.HEAVY_RAIN;
    const defaultStartFuel = refuelingAllowed
      ? Math.min(maxFuelLaps, Math.max(Math.min(4, maxFuelLaps), Math.ceil(maxFuelLaps * 0.9)))
      : maxFuelLaps;
    const rawDefaultComp1 =
      startWeather === WeatherCondition.HEAVY_RAIN
        ? TireCompound.WET
        : startWeather === WeatherCondition.LIGHT_RAIN
          ? TireCompound.INTERMEDIATE
          : getRemainingTireSets(1, TireCompound.SOFT) > 0
            ? TireCompound.SOFT
            : TireCompound.MEDIUM;
    const rawDefaultComp2 =
      startWeather === WeatherCondition.HEAVY_RAIN
        ? TireCompound.WET
        : startWeather === WeatherCondition.LIGHT_RAIN
          ? TireCompound.INTERMEDIATE
          : getRemainingTireSets(2, TireCompound.MEDIUM) > 0
            ? TireCompound.MEDIUM
            : TireCompound.SOFT;

    const initialCars = createInitialRaceCars(career, weekendForRace, rawDefaultComp1);
    const p1Init = initialCars.find((c) => c.isPlayer && c.playerSlot === 1);
    const p2Init = initialCars.find((c) => c.isPlayer && c.playerSlot === 2);
    const allowTop10TireLock =
      tierRegs.gridFormat === 'CLASSIC_QUALI' && tierRegs.tireRule === 'TOP10_QUALI_TIRE';
    const defaultComp1 =
      allowTop10TireLock && isDryStart && p1Init?.qualifyingStartLockedCompound
        ? p1Init.qualifyingStartLockedCompound
        : rawDefaultComp1;
    const defaultComp2 =
      allowTop10TireLock && isDryStart && p2Init?.qualifyingStartLockedCompound
        ? p2Init.qualifyingStartLockedCompound
        : rawDefaultComp2;

    setPreRaceStrat1({
      compound: defaultComp1,
      fuelLaps: defaultStartFuel,
      paceMode: 'SPINGI',
      engineMode: 'NORMALE',
    });
    setPreRaceStrat2({
      compound: defaultComp2,
      fuelLaps: defaultStartFuel,
      paceMode: 'NEUTRO',
      engineMode: 'NORMALE',
    });

    carsRef.current = initialCars;
    simCtxRef.current = {
      scType: 'NONE',
      scLapsRemaining: 0,
      scEventsCount: 0,
      crashesCount: 0,
      raceTimeSec: 0,
      raceHadRain: !isDryStart,
      sessionCheckeredFlag: false,
      playerKnowledge: [weekendForRace.driver1Knowledge, weekendForRace.driver2Knowledge],
      lastEventMessage: null,
      lastEventType: null,
      lastEventAtRaceSec: -999,
    };
    setCurrentWeather(startWeather);
    setSafetyCarType('NONE');
    setSafetyCarLaps(0);
    setLiveEventBanner(null);
    setLeaderLap(1);
    setRaceTimeSec(0);
    setSessionElapsedSec(0);
    setCheckeredFlag(false);
    setRaceSpeed(0);
    setRaceBriefingOpen(true);
    setCameraMode('MEDIA');
    setActiveFollowSlot(1);
    setFollowDriverId(null);
    setP1Panel(null);
    setP2Panel(null);
    setSetupModalSlot(null);
    setSessionChoice(null);
    setStartLights({ lit: 0, started: false });
    setPhase('RACE_3D');
  };

  // WEEKEND SINGOLO: salta le fasi precedenti alla partenza scelta (solo avvio,
  // una volta sola, mai salvataggi). Per "Solo Gara" la griglia casuale è già
  // in weekend.gridOrder con qualifyingDone=true, quindi startRace3D() la usa.
  const singleWeekendStartedRef = useRef(false);
  useEffect(() => {
    if (!singleWeekend || singleWeekendStartedRef.current) return;
    singleWeekendStartedRef.current = true;
    if (singleWeekend.initialPhase === 'QUALIFYING') {
      enterQualifying();
    } else if (singleWeekend.initialPhase === 'RACE_3D') {
      qualiStageRef.current = 'FINISHED';
      setQualiStage('FINISHED');
      const grid = singleWeekend.gridOrder ?? weekendRef.current.gridOrder;
      finalGridOrderRef.current = grid;
      setFinalGridOrder(grid);
      startRace3D();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const confirmPreRaceStrategy = () => {
    racePitSetsCountedRef.current = { 1: 0, 2: 0 };
    const allowTop10Lock =
      tierRegs.gridFormat === 'CLASSIC_QUALI' && tierRegs.tireRule === 'TOP10_QUALI_TIRE';
    carsRef.current = carsRef.current.map((c) => {
      if (!c.isPlayer || !c.playerSlot) return c;
      const slotKey: 1 | 2 = c.playerSlot === 2 ? 2 : 1;
      const strat = slotKey === 1 ? preRaceStrat1 : preRaceStrat2;
      const lockedComp = allowTop10Lock ? c.qualifyingStartLockedCompound : undefined;
      const finalComp = lockedComp ?? strat.compound;
      qualiSetsUsedRef.current[slotKey][finalComp] =
        (qualiSetsUsedRef.current[slotKey][finalComp] ?? 0) + 1;
      const clampedFuel = !refuelingAllowed
        ? maxFuelLaps
        : Math.min(maxFuelLaps, Math.max(1, strat.fuelLaps));
      return {
        ...c,
        compound: finalComp,
        nextCompound: finalComp,
        usedDryCompounds: isDryCompound(finalComp) ? [finalComp] : [],
        fuelLaps: clampedFuel,
        nextFuelLaps: refuelingAllowed
          ? Math.max(0, Math.min(maxFuelLaps, Math.ceil(circuit.laps - clampedFuel + 1)))
          : 0,
        paceMode: strat.paceMode,
        engineMode: strat.engineMode,
      };
    });
    setRaceBriefingOpen(false);
    setHudTick((t) => (t + 1) % 10000);
    setRaceSpeed(1);
  };

  // React HUD snapshot callback invoked by RaceCircuit3D every 500ms (decoupled from 60 FPS WebGL loop)
  const handleHudSync = (snap: RaceHudSnapshot) => {
    const baseRealLap = 74 + circuit.lengthKm * 2.2;
    const timerScale = baseRealLap / BASE_LAP_SECONDS;

    if (phaseRef.current === 'RACE_3D') {
      for (const car of snap.sortedCars) {
        if (!car.isPlayer || !car.playerSlot) continue;
        const slotKey: 1 | 2 = car.playerSlot === 2 ? 2 : 1;
        const hist = car.pitCompoundsHistory ?? [];
        const already = racePitSetsCountedRef.current[slotKey];
        if (hist.length > already) {
          for (let idx = already; idx < hist.length; idx++) {
            const fitted = hist[idx];
            qualiSetsUsedRef.current[slotKey][fitted] =
              (qualiSetsUsedRef.current[slotKey][fitted] ?? 0) + 1;
          }
          racePitSetsCountedRef.current[slotKey] = hist.length;
        }
      }
      setCurrentWeather(snap.activeWeather);
      setSafetyCarType(snap.scType ?? 'NONE');
      setSafetyCarLaps(snap.scLapsRemaining);
      if (snap.lastEventMessage && snap.lastEventAtRaceSec != null) {
        setLiveEventBanner({
          message: snap.lastEventMessage,
          type: snap.lastEventType ?? null,
          atRaceSec: snap.lastEventAtRaceSec,
        });
      }
      setLeaderLap(snap.leaderLap);
      setRaceTimeSec(snap.raceTimeSec);

      if (snap.leaderFinished) {
        setFinalResults(snap.sortedCars);
        setRaceSpeed(0);
        setPhase('PODIUM');
        return;
      }
    } else if (phaseRef.current === 'PRACTICE') {
      const elapsed = snap.raceTimeSec * timerScale;
      setCurrentWeather(snap.activeWeather);
      setSessionElapsedSec(elapsed);
      if (elapsed >= PRACTICE_DURATION_SEC && !simCtxRef.current.sessionCheckeredFlag) {
        simCtxRef.current.sessionCheckeredFlag = true;
        setCheckeredFlag(true);
      }
    } else if (phaseRef.current === 'QUALIFYING') {
      const stage = qualiStageRef.current;
      if (stage !== 'FINISHED') {
        const duration = QUALI_STAGE_DURATIONS[stage];
        const elapsed = snap.raceTimeSec * timerScale;
        setCurrentWeather(snap.activeWeather);
        setSessionElapsedSec(elapsed);

        if (stage === 'Q1') {
          const updated = collectStageTimesFromCars(q1TimesRef.current, q1TiresRef.current);
          q1TimesRef.current = updated.times;
          q1TiresRef.current = updated.tires;
          setQ1Times(updated.times);
        } else if (stage === 'Q2') {
          const updated = collectStageTimesFromCars(q2TimesRef.current, q2TiresRef.current);
          q2TimesRef.current = updated.times;
          q2TiresRef.current = updated.tires;
          setQ2Times(updated.times);
        } else if (stage === 'Q3') {
          const updated = collectStageTimesFromCars(q3TimesRef.current, q3TiresRef.current);
          q3TimesRef.current = updated.times;
          q3TiresRef.current = updated.tires;
          setQ3Times(updated.times);
        }

        if (elapsed >= duration) {
          if (!simCtxRef.current.sessionCheckeredFlag) {
            simCtxRef.current.sessionCheckeredFlag = true;
            setCheckeredFlag(true);
          }
          const allActiveFinished = carsRef.current.every(
            (c) =>
              c.retired ||
              Boolean(c.eliminatedInStage) ||
              c.inPitLane ||
              Boolean(c.finishedFlagLap)
          );
          if (allActiveFinished || elapsed >= duration + 160) {
            advanceQualifyingStage(false);
            return;
          }
        }
      }
    }

    setHudTick((t) => (t + 1) % 10000);
  };

  const updatePlayerCar = (
    slot: 1 | 2,
    updater: (c: RaceCarTelemetry) => RaceCarTelemetry
  ) => {
    carsRef.current = carsRef.current.map((c) =>
      c.isPlayer && c.playerSlot === slot ? updater(c) : c
    );
    setHudTick((t) => t + 1);
  };

  const p1Car = carsRef.current.find((c) => c.isPlayer && c.playerSlot === 1);
  const p2Car = carsRef.current.find((c) => c.isPlayer && c.playerSlot === 2);

  // Single persistent 3D session mode for PRACTICE, QUALIFYING, and RACE_3D
  const sessionMode: RaceSessionMode =
    phase === 'PRACTICE'
      ? 'PRACTICE'
      : phase === 'QUALIFYING'
        ? 'QUALIFYING'
        : 'RACE';

  // ==============================================================
  // PHASE 4: PODIUM & DEBRIEF
  // ==============================================================
  if (phase === 'PODIUM') {
    const raceHadRain = Boolean(simCtxRef.current.raceHadRain);
    const poleId = weekend.poleDriverId ?? (tierRegs.gridFormat === 'CLASSIC_QUALI' ? weekend.gridOrder[0] : null);
    const podiumCalc = calculateRacePointsBreakdown(
      finalResults,
      tierRegs,
      isSeasonFinale,
      poleId,
      raceHadRain
    );

    return (
      <div className="fixed inset-0 z-50 w-screen h-screen overflow-hidden bg-zinc-950 text-zinc-100">
        <img
          src="/images/menu-bg.webp"
          alt="Podio"
          className="absolute inset-0 w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-zinc-950/85" />

        <div className="relative z-10 w-full h-full flex flex-col gap-3 p-4 lg:p-6">
          <div className="flex items-center justify-between bg-zinc-950/90 border border-white/10 rounded-2xl px-5 py-3 shrink-0">
            <div>
              <div className="text-xs text-amber-400 font-semibold">
                Bandiera a Scacchi · {circuit.name}
                {podiumCalc.multiplier > 1 ? ' · Doppi Punti Finale' : ''}
              </div>
              <h1 className="font-display text-3xl font-bold text-white leading-none">
                Classifica Finale & Podio
              </h1>
            </div>
            <button
              onClick={() =>
                onCompleteRace(podiumCalc.ordered, weekend.practiceReserveDriverId ?? null, {
                  poleDriverId: poleId,
                  hadRain: raceHadRain,
                })
              }
              className="px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold flex items-center gap-2 cursor-pointer"
            >
              <Trophy className="w-4 h-4" />
              {singleWeekend ? 'Torna al Menu Principale' : 'Conferma Risultati e Torna in HQ'}
            </button>
          </div>

          <div className="flex-1 min-h-0 bg-zinc-950/88 border border-white/10 rounded-2xl p-4 overflow-hidden flex flex-col">
            <div className="flex-1 min-h-0 panel-scroll overflow-y-auto grid grid-cols-2 gap-x-6 gap-y-1">
              {podiumCalc.ordered.map((car, idx) => {
                const pos = idx + 1;
                const entry = podiumCalc.breakdownByDriver[car.driverId];
                const pts = entry?.totalPts ?? 0;
                return (
                  <div
                    key={car.driverId}
                    className={`px-3 py-2 rounded-lg border flex items-center justify-between text-xs ${
                      car.isPlayer
                        ? 'bg-rose-600/25 border-rose-500 text-white'
                        : 'bg-zinc-900/65 border-white/5 text-zinc-200'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-6 font-mono-tabular font-bold text-amber-400">
                        {car.retired ? 'OUT' : `P${pos}`}
                      </span>
                      <span
                        className="w-2 h-4 rounded-sm shrink-0"
                        style={{ backgroundColor: car.livery.primaryColor }}
                      />
                      <span className="font-semibold truncate">{car.driverName}</span>
                      <span className="text-[11px] text-zinc-400">{car.teamShortCode}</span>
                      {entry?.poleBonus ? (
                        <span className="text-[9px] font-bold px-1 rounded bg-sky-500/25 text-sky-300 border border-sky-400/40 shrink-0">
                          POLE +2
                        </span>
                      ) : null}
                      {entry?.flBonus ? (
                        <span className="text-[9px] font-bold px-1 rounded bg-fuchsia-500/25 text-fuchsia-300 border border-fuchsia-400/40 shrink-0">
                          GV +1
                        </span>
                      ) : null}
                      {entry?.penaltySec ? (
                        <span className="text-[9px] font-bold px-1 rounded bg-amber-500/25 text-amber-300 border border-amber-400/40 shrink-0">
                          +{entry.penaltySec}s
                        </span>
                      ) : null}
                      {car.retired && car.retireReason && (
                        <span className="text-[10px] text-rose-400 truncate">· {car.retireReason}</span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 font-mono-tabular shrink-0">
                      <span className="text-zinc-400">Pit: {car.pitStopsCount}</span>
                      <span className="font-bold text-emerald-400">+{pts} pt</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ==============================================================
  // PHASE 3: LIVE 3D RACE BROADCAST & 1:1 MM PC PIT WALL HUD
  // ==============================================================
  void hudTick;
  const liveCars = carsRef.current;
  const leaderProgress = liveCars[0]
    ? liveCars[0].lap + liveCars[0].trackProgress
    : 1;
  const waterPct = weatherWaterPct(currentWeather);
  const gripPct = weatherGripPct(currentWeather, leaderLap, circuit.laps);
  const weatherCenterLevel =
    career.buildings.find((b) => b.name.toLowerCase().includes('meteo'))?.level ??
    getBuildingLevel(career, 'centroTelemetria');
  const visibleForecastHorizon =
    weatherCenterLevel <= 1
      ? 3
      : weatherCenterLevel === 2
        ? 6
        : weatherCenterLevel === 3
          ? 10
          : circuit.laps;
  const currentForecastLap = phase === 'RACE_3D' ? Math.max(1, Math.min(circuit.laps, leaderLap)) : 1;
  const remainingForecastLaps = Math.max(1, circuit.laps - currentForecastLap + 1);
  const totalChartLaps =
    weatherCenterLevel >= 4
      ? remainingForecastLaps
      : Math.min(remainingForecastLaps, Math.max(visibleForecastHorizon + 6, 12));
  const unlockedChartBars =
    weatherCenterLevel >= 4 ? totalChartLaps : Math.min(totalChartLaps, visibleForecastHorizon + 1);

  const renderDriverCard = (
    slot: 1 | 2,
    car: RaceCarTelemetry | undefined,
    openPanel: DriverPanelTab,
    setOpenPanel: (tab: DriverPanelTab) => void,
    alignRight: boolean
  ) => {
    if (!car) return <div className="w-[240px] sm:w-[270px]" />;
    const accentBg = slot === 1 ? 'bg-orange-500' : 'bg-sky-500';
    const accentBorder = slot === 1 ? 'border-orange-500/70' : 'border-sky-500/70';
    const toggle = (tab: Exclude<DriverPanelTab, null>) =>
      setOpenPanel(openPanel === tab ? null : tab);
    const slotSetup = slot === 1 ? weekend.driver1Setup : weekend.driver2Setup;
    const slotFeeling = slot === 1 ? weekend.driver1Knowledge : weekend.driver2Knowledge;
    const slotSmiley = getSetupSmiley(slotFeeling);
    void slotSetup;

    return (
      <div className="relative w-full max-w-[295px]">
        {/* Expandable Popup Panel anchored cleanly ABOVE card (zero overlap!) */}
        {openPanel && openPanel !== 'SETUP' && (
          <div
            className={`absolute bottom-full mb-1.5 ${
              alignRight ? 'right-0' : 'left-0'
            } w-[320px] bg-[#0d1117]/95 border border-white/20 rounded-xl p-2.5 shadow-2xl z-30`}
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-1.5 mb-2">
              <span className="text-[11px] font-bold text-white flex items-center gap-1.5">
                <span className={`w-2 h-2 rounded-full ${accentBg}`} />
                {car.shortName} ·{' '}
                {openPanel === 'BOX'
                  ? 'Box / Pit Stop'
                  : openPanel === 'CONDITION'
                    ? 'Condizione Monoposto'
                    : 'Strategia & Pit Stop'}
              </span>
              <button
                onClick={() => setOpenPanel(null)}
                className="text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {openPanel === 'BOX' && (
              <div className="space-y-2.5">
                <div>
                  <div className="text-[10px] text-zinc-400 mb-1">Mescola da montare:</div>
                  <div className="grid grid-cols-5 gap-1">
                    {([
                      TireCompound.SOFT,
                      TireCompound.MEDIUM,
                      TireCompound.HARD,
                      TireCompound.INTERMEDIATE,
                      TireCompound.WET,
                    ] as TireCompound[]).map((tc) => (
                      <button
                        key={tc}
                        onClick={() => updatePlayerCar(slot, (c) => ({ ...c, nextCompound: tc }))}
                        className={`py-1.5 rounded-lg text-[10px] font-bold border cursor-pointer flex flex-col items-center gap-0.5 ${
                          car.nextCompound === tc
                            ? 'bg-zinc-800 border-white text-white'
                            : 'bg-zinc-900 border-white/10 text-zinc-400'
                        }`}
                      >
                        <span
                          className="w-3.5 h-3.5 rounded-full text-[8px] font-black flex items-center justify-center text-zinc-950"
                          style={{ backgroundColor: getTireCompoundColor(tc) }}
                        >
                          {compoundShort(tc)}
                        </span>
                        {compoundLabel(tc)}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 text-[10px]">
                  <button
                    onClick={() => updatePlayerCar(slot, (c) => ({ ...c, repairInPit: !c.repairInPit }))}
                    className={`flex-1 py-1.5 px-2 rounded-lg font-semibold border cursor-pointer ${
                      car.repairInPit || car.hasCriticalPart || car.frontWingDamaged
                        ? 'bg-amber-600/30 border-amber-500 text-amber-200'
                        : 'bg-zinc-900 border-white/10 text-zinc-400'
                    }`}
                  >
                    {car.hasCriticalPart || car.frontWingDamaged
                      ? 'Riparazione Auto (+3.5–4.5s)'
                      : car.repairInPit
                        ? 'Riparazioni: SÌ (+3.5–4.5s)'
                        : 'Riparazioni: NO'}
                  </button>

                  {refuelingAllowed ? (
                    <div className="flex items-center gap-1 bg-zinc-900 border border-amber-500/40 rounded-lg px-1.5 py-1 font-mono-tabular">
                      <span className="text-zinc-400 text-[9px]">+Carb:</span>
                      <button
                        type="button"
                        onClick={() =>
                          updatePlayerCar(slot, (c) => ({
                            ...c,
                            nextFuelLaps: Math.max(0, c.nextFuelLaps - 1),
                          }))
                        }
                        className="px-1 text-zinc-200 hover:text-white cursor-pointer font-bold"
                      >
                        -
                      </button>
                      <span className="text-amber-300 font-bold text-[10px]">
                        +{car.nextFuelLaps}g
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          updatePlayerCar(slot, (c) => ({
                            ...c,
                            nextFuelLaps: Math.min(
                              Math.max(0, Math.ceil(maxFuelLaps - c.fuelLaps)),
                              c.nextFuelLaps + 1
                            ),
                          }))
                        }
                        className="px-1 text-zinc-200 hover:text-white cursor-pointer font-bold"
                      >
                        +
                      </button>
                      <span className="text-[8.5px] text-zinc-400">
                        (+{(car.nextFuelLaps * 0.06).toFixed(2)}s)
                      </span>
                    </div>
                  ) : (
                    <span className="px-2 py-1.5 rounded-lg bg-zinc-900 border border-white/5 text-zinc-500 text-[9px]">
                      Rifornim.: Vietato GMA
                    </span>
                  )}
                </div>

                <button
                  disabled={car.retired || car.inPitLane}
                  onClick={() =>
                    updatePlayerCar(slot, (c) => {
                      const nextReq = !c.pitRequested;
                      const autoRepair =
                        nextReq && (Boolean(c.frontWingDamaged) || Boolean(c.hasCriticalPart));
                      return {
                        ...c,
                        pitRequested: nextReq,
                        repairInPit: autoRepair ? true : c.repairInPit,
                      };
                    })
                  }
                  className={`w-full py-2 rounded-lg text-xs font-black tracking-wide cursor-pointer disabled:opacity-45 flex items-center justify-center gap-1.5 ${
                    car.retired
                      ? 'bg-zinc-800 text-rose-400'
                      : car.pitRequested
                        ? 'bg-emerald-600 text-white'
                        : 'bg-rose-600 hover:bg-rose-500 text-white'
                  }`}
                >
                  {car.retired ? (
                    car.retireReason ?? 'RITIRATO'
                  ) : car.pitRequested ? (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      RIENTRO CONFERMATO (ANNULLA)
                    </>
                  ) : car.hasCriticalPart || car.frontWingDamaged ? (
                    'CHIAMA AI BOX E RIPARA (+3.5–4.5s)'
                  ) : (
                    'CHIAMA AI BOX'
                  )}
                </button>
              </div>
            )}

            {openPanel === 'CONDITION' && (
              <div className="space-y-2 text-[10px]">
                {(car.frontWingDamaged || car.hasCriticalPart) && !car.retired && (
                  <div className="rounded-lg bg-rose-950/90 border border-rose-500/70 px-2 py-1.5 text-rose-200 font-bold flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                    <span>{car.criticalPartWarning ?? '⚠️ Componente critico: rientra ai box per riparare'}</span>
                  </div>
                )}
                <div className="grid grid-cols-3 gap-1.5 font-mono-tabular">
                  <div className="bg-zinc-900 rounded-lg px-2 py-1.5 text-center border border-white/5">
                    <div className="text-zinc-400">Gomme</div>
                    <div className="text-sm font-bold text-white">{Math.round(car.tireWear)}%</div>
                  </div>
                  <div className="bg-zinc-900 rounded-lg px-2 py-1.5 text-center border border-white/5">
                    <div className="text-zinc-400">Temp</div>
                    <div className="text-sm font-bold text-rose-300">{Math.round(car.tireTemp)}°C</div>
                  </div>
                  <div className="bg-zinc-900 rounded-lg px-2 py-1.5 text-center border border-white/5">
                    <div className="text-zinc-400">Media Auto</div>
                    <div className="text-sm font-bold text-sky-300">{Math.round(car.carCondition)}%</div>
                  </div>
                </div>

                <div className="space-y-1">
                  {PART_LIST.map((pt) => {
                    const val = Math.round(car.partHealth?.[pt] ?? car.carCondition);
                    const isWingAlert = pt === PartType.ALETTONE_ANT && car.frontWingDamaged;
                    const barColor =
                      val < 25 || isWingAlert
                        ? 'bg-rose-500 animate-pulse'
                        : val < 40
                          ? 'bg-rose-500'
                          : val < 65
                            ? 'bg-amber-400'
                            : 'bg-emerald-400';
                    return (
                      <div key={pt} className="flex items-center gap-2">
                        <span className="w-24 text-zinc-300 truncate">{getPartLabel(pt)}</span>
                        <div className="flex-1 h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                          <div className={`h-full ${barColor}`} style={{ width: `${val}%` }} />
                        </div>
                        <span
                          className={`w-8 text-right font-mono-tabular font-bold ${
                            val < 25 || isWingAlert
                              ? 'text-rose-400'
                              : val < 40
                                ? 'text-amber-300'
                                : 'text-zinc-200'
                          }`}
                        >
                          {val}%
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {openPanel === 'STRATEGY' && (
              <div className="space-y-2.5 text-[10px]">
                <div>
                  <div className="flex items-center justify-between text-zinc-400 mb-1">
                    <span>Mescola prossima sosta / uscita box:</span>
                    <span className="font-bold text-white">{compoundLabel(car.nextCompound)}</span>
                  </div>
                  <div className="grid grid-cols-5 gap-1">
                    {([
                      TireCompound.SOFT,
                      TireCompound.MEDIUM,
                      TireCompound.HARD,
                      TireCompound.INTERMEDIATE,
                      TireCompound.WET,
                    ] as TireCompound[]).map((tc) => (
                      <button
                        key={tc}
                        type="button"
                        onClick={() =>
                          updatePlayerCar(slot, (c) => ({
                            ...c,
                            nextCompound: tc,
                            ...(c.inPitLane && c.pitPhase === 'STOPPED' && phase !== 'RACE_3D'
                              ? { compound: tc, tireWear: 100 }
                              : {}),
                          }))
                        }
                        className={`py-1 rounded-lg text-[10px] font-bold border cursor-pointer flex flex-col items-center gap-0.5 ${
                          car.nextCompound === tc
                            ? 'bg-zinc-800 border-white text-white shadow-sm'
                            : 'bg-zinc-900 border-white/10 text-zinc-400 hover:text-white'
                        }`}
                      >
                        <span
                          className="w-3.5 h-3.5 rounded-full text-[8px] font-black flex items-center justify-center text-zinc-950"
                          style={{ backgroundColor: getTireCompoundColor(tc) }}
                        >
                          {compoundShort(tc)}
                        </span>
                        {compoundLabel(tc)}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-zinc-400 mb-1">Stile di guida gomme:</div>
                  <div className="grid grid-cols-4 gap-1">
                    {(['CONSERVATIVO', 'NEUTRO', 'SPINGI', 'ATTACCO'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => updatePlayerCar(slot, (c) => ({ ...c, paceMode: m }))}
                        className={`py-1.5 px-1 rounded-lg font-bold cursor-pointer truncate ${
                          car.paceMode === m
                            ? 'bg-rose-600 text-white'
                            : 'bg-zinc-900 border border-white/10 text-zinc-400 hover:text-white'
                        }`}
                      >
                        {m === 'CONSERVATIVO'
                          ? 'Conservativo'
                          : m === 'NEUTRO'
                            ? 'Neutro'
                            : m === 'SPINGI'
                              ? 'Spingi'
                              : 'Attacco'}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-zinc-400 mb-1">Mappatura motore:</div>
                  <div className="grid grid-cols-3 gap-1">
                    {(['RISPARMIO', 'NORMALE', 'SORPASSO'] as const).map((e) => (
                      <button
                        key={e}
                        type="button"
                        onClick={() => updatePlayerCar(slot, (c) => ({ ...c, engineMode: e }))}
                        className={`py-1.5 rounded-lg font-bold cursor-pointer ${
                          car.engineMode === e
                            ? 'bg-sky-600 text-white'
                            : 'bg-zinc-900 border border-white/10 text-zinc-400 hover:text-white'
                        }`}
                      >
                        {e === 'RISPARMIO'
                          ? 'Risparmio'
                          : e === 'NORMALE'
                            ? 'Normale'
                            : 'Sorpasso'}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Compact MM PC Driver Bar */}
        {(() => {
          const fuelInfo = estimateFuelTelemetry(car, career, circuit.laps);
          const tireInfo = estimateTireLifeTelemetry(car, career, currentWeather);
          const fuelBarClass =
            fuelInfo.status === 'CRITICAL'
              ? 'bg-rose-500 animate-pulse'
              : fuelInfo.status === 'WARN'
                ? 'bg-amber-400'
                : 'bg-cyan-400';
          const fuelTextClass =
            fuelInfo.status === 'CRITICAL'
              ? 'text-rose-400 font-bold'
              : fuelInfo.status === 'WARN'
                ? 'text-amber-300 font-semibold'
                : 'text-emerald-300';
          const tireBadgeClass =
            tireInfo.status === 'CRITICAL'
              ? 'text-rose-300 border-rose-500/80 bg-rose-950/80'
              : tireInfo.status === 'WARN'
                ? 'text-amber-200 border-amber-500/70 bg-amber-950/70'
                : 'text-zinc-200 border-white/10 bg-zinc-900/90';
          const deltaStr = `${fuelInfo.deltaLaps >= 0 ? '+' : ''}${fuelInfo.deltaLaps.toFixed(1)}`;

          return (
            <div
              className={`bg-[#0c0f14]/94 border ${accentBorder} rounded-xl px-2.5 py-2 flex flex-col gap-1.5 shadow-xl`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div
                    className={`w-7 h-7 rounded-lg ${accentBg} text-white font-display font-black text-sm flex items-center justify-center shrink-0`}
                  >
                    {car.retired ? '—' : car.position}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white truncate leading-tight">
                      {car.shortName}
                      {car.pitRequested && !car.inPitLane && (
                        <span className="ml-1.5 text-[9px] text-emerald-400 font-semibold">BOX</span>
                      )}
                      {car.inPitLane && (
                        <span className="ml-1.5 text-[9px] text-amber-400 font-semibold">PIT</span>
                      )}
                      {!car.retired && !car.inPitLane && tireInfo.status === 'CRITICAL' && (
                        <span className="ml-1.5 px-1 py-0.5 rounded bg-rose-600/90 text-[8px] font-black text-white tracking-tight animate-pulse">
                          BOX CONSIGLIATO
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 text-[10px] font-mono-tabular text-zinc-400 leading-tight mt-0.5">
                      <span className="flex items-center gap-0.5">
                        <Gauge className="w-2.5 h-2.5 text-rose-400" />
                        {Math.round(car.tireTemp)}°C
                      </span>
                      <span
                        className={`flex items-center gap-0.5 ${
                          car.carCondition < 40 ? 'text-rose-400 font-bold' : ''
                        }`}
                      >
                        <Wrench className="w-2.5 h-2.5 text-sky-400" />
                        {Math.round(car.carCondition)}%
                      </span>
                    </div>
                  </div>
                </div>

                {/* Clickable Tire Compound + Condition % + Estimated Remaining Laps */}
                <button
                  type="button"
                  onClick={() => toggle('STRATEGY')}
                  title="Cambia gomme, stile guida e mappatura motore"
                  className={`px-1.5 py-1 rounded-lg border text-[10px] font-mono-tabular font-bold shrink-0 flex items-center gap-1 cursor-pointer transition-colors hover:border-white/50 ${tireBadgeClass}`}
                >
                  <span
                    className="w-3.5 h-3.5 rounded-full text-[8px] font-black flex items-center justify-center text-zinc-950 shrink-0"
                    style={{ backgroundColor: getTireCompoundColor(car.compound) }}
                  >
                    {compoundShort(car.compound)}
                  </span>
                  {car.nextCompound !== car.compound && (
                    <span className="text-[9px] text-amber-300 font-black">
                      →{compoundShort(car.nextCompound)}
                    </span>
                  )}
                  <span className="whitespace-nowrap">
                    {tireInfo.wearPct}% <span className="opacity-60">•</span>{' '}
                    <span
                      className={
                        tireInfo.status === 'CRITICAL'
                          ? 'text-rose-400 font-black'
                          : tireInfo.status === 'WARN'
                            ? 'text-amber-300'
                            : 'text-emerald-300'
                      }
                    >
                      {tireInfo.rangeLabel}
                    </span>
                  </span>
                </button>
              </div>

              {/* Fuel Liters + Estimated Laps + Delta vs Race End + Visual Bar */}
              <div className="space-y-0.5">
                <div className="flex items-center justify-between gap-1 text-[9px] font-mono-tabular leading-none">
                  <span className="flex items-center gap-1 text-zinc-300">
                    <Fuel className="w-2.5 h-2.5 text-amber-400 shrink-0" />
                    {fuelInfo.fuelLiters.toFixed(1)} L <span className="text-zinc-500">•</span>{' '}
                    {fuelInfo.estimatedLaps.toFixed(1)} giri
                  </span>
                  <span className={fuelTextClass}>({deltaStr})</span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-zinc-800/90 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${fuelBarClass}`}
                    style={{ width: `${Math.max(2, fuelInfo.barPct)}%` }}
                  />
                </div>
              </div>

              {/* GMA Live Telemetry Strip: ERS Boost / Dry Compound Counter / Out-of-fuel warning */}
              {phase === 'RACE_3D' && !car.retired && (
                <div className="flex items-center gap-1 text-[8.5px] font-bold">
                  {ersAllowed ? (
                    <button
                      type="button"
                      onClick={() =>
                        updatePlayerCar(slot, (c) => ({
                          ...c,
                          ersBoostActive: (c.ersCharge ?? 0) > 2 ? !c.ersBoostActive : false,
                        }))
                      }
                      className={`flex-1 py-0.5 px-1.5 rounded border flex items-center justify-between gap-1 cursor-pointer transition-colors ${
                        car.ersBoostActive
                          ? 'bg-cyan-500 border-cyan-200 text-zinc-950 animate-pulse'
                          : 'bg-zinc-900/90 border-cyan-500/35 text-cyan-300 hover:bg-cyan-950/60'
                      }`}
                    >
                      <span>{car.ersBoostActive ? 'ERS ON' : 'Boost ERS'}</span>
                      <span className="font-mono-tabular">{Math.round(car.ersCharge ?? 0)}%</span>
                    </button>
                  ) : (
                    <span className="flex-1 py-0.5 px-1.5 rounded border border-white/10 bg-zinc-900/70 text-zinc-500 text-center">
                      ERS Vietato GMA
                    </span>
                  )}

                  {tierRegs.tireRule === 'MANDATORY_TWO_DRY' && !(simCtxRef.current.raceHadRain ?? false) && (
                    <span
                      className={`px-1.5 py-0.5 rounded border font-mono-tabular shrink-0 ${
                        (car.usedDryCompounds?.length ?? 0) >= 2
                          ? 'bg-emerald-950/80 border-emerald-500/50 text-emerald-300'
                          : 'bg-amber-950/80 border-amber-500/60 text-amber-300'
                      }`}
                    >
                      Dry {car.usedDryCompounds?.length ?? 0}/2
                    </span>
                  )}
                </div>
              )}

              {phase === 'RACE_3D' && !car.retired && car.outOfFuelLimp && (
                <div className="rounded-md px-2 py-0.5 text-[9px] font-black bg-amber-950/95 border border-amber-400 text-amber-200 flex items-center justify-between gap-1 animate-pulse">
                  <span>⚠️ A Secco! Velocità ridotta</span>
                  {refuelingAllowed && (
                    <button
                      type="button"
                      onClick={() =>
                        updatePlayerCar(slot, (c) => ({
                          ...c,
                          pitRequested: true,
                          nextFuelLaps: Math.max(2, Math.min(maxFuelLaps, circuit.laps - c.lap + 1)),
                        }))
                      }
                      className="px-1.5 py-0.2 rounded bg-amber-500 text-zinc-950 text-[8px] font-black cursor-pointer"
                    >
                      BOX
                    </button>
                  )}
                </div>
              )}

              {/* Reserve replacement / Critical component / Wing Damage / DNF Banner */}
              {(slot === 1 ? lineup.slot1ReplacedFor : lineup.slot2ReplacedFor) && (
                <div className="rounded-md px-2 py-0.5 text-[9px] font-bold bg-amber-950/75 border border-amber-500/50 text-amber-200 truncate">
                  Riserva in pista (sost. {(slot === 1 ? lineup.slot1ReplacedFor : lineup.slot2ReplacedFor)?.shortName})
                </div>
              )}

              {phase === 'RACE_3D' && car.retired && (
                <div className="rounded-md px-2 py-1 text-[9.5px] font-black bg-rose-950/90 border border-rose-500/80 text-rose-200 flex items-center gap-1.5">
                  <AlertTriangle className="w-3 h-3 text-rose-400 shrink-0" />
                  <span className="truncate">{car.retireReason ?? 'DNF — Ritirato'}</span>
                </div>
              )}

              {phase === 'RACE_3D' && !car.retired && car.criticalPartWarning && (
                <button
                  type="button"
                  onClick={() =>
                    updatePlayerCar(slot, (c) => ({
                      ...c,
                      pitRequested: true,
                      repairInPit: true,
                    }))
                  }
                  title="Clicca per richiamare subito ai box e riparare (+3.5–4.5s)"
                  className="w-full rounded-md px-2 py-1 text-[9.5px] font-bold bg-rose-950/95 hover:bg-rose-900 border border-rose-500 text-rose-100 flex items-center justify-between gap-1 cursor-pointer animate-pulse"
                >
                  <span className="truncate">{car.criticalPartWarning}</span>
                  <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[8px] font-black shrink-0">
                    {car.pitRequested ? 'BOX OK' : 'BOX'}
                  </span>
                </button>
              )}

              {/* Pit Stop Live Countdown / Error Alert / Completed Duration Banner */}
              {phase === 'RACE_3D' &&
                ((car.inPitLane && car.pitPhase === 'STOPPED') ||
                  (car.lastPitStopDurationSec != null &&
                    (car.inPitLane ||
                      raceTimeSec - (car.lastPitStopAtRaceSec ?? -999) < 12))) && (
                  <div
                    className={`rounded-md px-2 py-1 text-[9.5px] font-mono-tabular font-bold border flex items-center justify-between gap-1.5 ${
                      car.lastPitStopError
                        ? 'bg-amber-950/90 border-amber-500/70 text-amber-200'
                        : 'bg-emerald-950/85 border-emerald-500/60 text-emerald-200'
                    }`}
                  >
                    <span className="truncate flex items-center gap-1">
                      {car.lastPitStopError ? (
                        <>
                          <AlertTriangle className="w-3 h-3 text-amber-400 shrink-0" />
                          <span>{car.lastPitStopError}</span>
                        </>
                      ) : car.inPitLane && car.pitPhase === 'STOPPED' ? (
                        <span>
                          PIT STOP: {Math.max(0, car.pitTimerSec).toFixed(1)}s
                        </span>
                      ) : (
                        <span>
                          PIT STOP: {(car.lastPitStopDurationSec ?? 0).toFixed(1)}s
                        </span>
                      )}
                    </span>
                    {car.lastPitStopError && car.lastPitStopDurationSec != null && (
                      <span className="text-[9px] text-amber-300 shrink-0">
                        {car.lastPitStopDurationSec.toFixed(1)}s
                      </span>
                    )}
                  </div>
                )}

          {/* 3 Compact MM PC Expand Buttons (Setup in Practice, or Box/Condizione/Strategia in Race/Quali) */}
          <div className="flex items-center gap-1">
            {phase === 'PRACTICE' || phase === 'QUALIFYING' ? (
              <>
                <button
                  onClick={() => {
                    setActiveFollowSlot(slot);
                    setOpenPanel(null);
                    setSetupModalSlot(slot);
                  }}
                  className={`flex-1 min-w-0 px-1.5 py-1 rounded-md text-[10px] font-bold cursor-pointer border whitespace-nowrap flex items-center justify-center gap-1 ${
                    setupModalSlot === slot
                      ? 'bg-violet-600 border-violet-400 text-white'
                      : slotSmiley.badgeClass
                  }`}
                >
                  <SmileyIcon icon={slotSmiley.icon} className="w-3 h-3 shrink-0" />
                  <span>Assetto {slotFeeling}%</span>
                </button>
                <button
                  type="button"
                  onClick={() => toggle('STRATEGY')}
                  className={`px-2 py-1 rounded-md text-[10px] font-bold cursor-pointer border whitespace-nowrap flex items-center justify-center gap-1 ${
                    openPanel === 'STRATEGY'
                      ? 'bg-amber-600 border-amber-400 text-white'
                      : 'bg-zinc-900 border-white/10 text-zinc-200 hover:bg-zinc-800'
                  }`}
                >
                  <SlidersHorizontal className="w-2.5 h-2.5 shrink-0" />
                  <span>Strategia</span>
                </button>
                {(() => {
                  const playerElimStage =
                    phase === 'QUALIFYING'
                      ? car.eliminatedInStage ??
                        (eliminatedQ1.includes(car.driverId)
                          ? 'Q1'
                          : eliminatedQ2.includes(car.driverId)
                            ? 'Q2'
                            : null)
                      : null;
                  const qualiFinished = phase === 'QUALIFYING' && qualiStage === 'FINISHED';
                  if (playerElimStage) {
                    return (
                      <span className="px-2 py-1 rounded-md text-[10px] font-black border border-rose-500/60 bg-rose-950/85 text-rose-300 whitespace-nowrap">
                        OUT {playerElimStage}
                      </span>
                    );
                  }
                  if (qualiFinished) {
                    return (
                      <span className="px-2 py-1 rounded-md text-[10px] font-bold border border-white/10 bg-zinc-900 text-zinc-400 whitespace-nowrap">
                        GRIGLIA
                      </span>
                    );
                  }
                  return (
                    <button
                      onClick={() => {
                        if (car.inPitLane && car.pitPhase === 'STOPPED') {
                          sendCarOutFromBox(slot);
                        } else {
                          callCarToBoxImmediate(slot);
                        }
                      }}
                      className={`px-2 py-1 rounded-md text-[10px] font-bold cursor-pointer border whitespace-nowrap ${
                        car.inPitLane && car.pitPhase === 'STOPPED'
                          ? 'bg-emerald-600/35 border-emerald-500 text-emerald-200'
                          : 'bg-zinc-900 border-white/10 text-zinc-200 hover:bg-zinc-800'
                      }`}
                    >
                      {car.inPitLane && car.pitPhase === 'STOPPED' ? 'Esci Box' : 'BOX'}
                    </button>
                  );
                })()}
              </>
            ) : (
              <>
                <button
                  onClick={() => toggle('BOX')}
                  className={`flex-1 min-w-0 px-1.5 py-1 rounded-md text-[10px] font-bold cursor-pointer border whitespace-nowrap ${
                    openPanel === 'BOX'
                      ? 'bg-rose-600 border-rose-400 text-white'
                      : car.pitRequested
                        ? 'bg-emerald-600/30 border-emerald-500 text-emerald-300'
                        : 'bg-zinc-900 border-white/10 text-zinc-200 hover:bg-zinc-800'
                  }`}
                >
                  Box (Pit)
                </button>
                <button
                  onClick={() => toggle('CONDITION')}
                  className={`flex-1 min-w-0 px-1.5 py-1 rounded-md text-[10px] font-bold cursor-pointer border whitespace-nowrap ${
                    openPanel === 'CONDITION'
                      ? 'bg-sky-600 border-sky-400 text-white'
                      : car.hasCriticalPart || car.frontWingDamaged || car.carCondition < 40
                        ? 'bg-rose-950/75 border-rose-500/80 text-rose-300 animate-pulse'
                        : 'bg-zinc-900 border-white/10 text-zinc-200 hover:bg-zinc-800'
                  }`}
                >
                  Condizione
                </button>
                <button
                  onClick={() => toggle('STRATEGY')}
                  className={`flex-1 min-w-0 px-1.5 py-1 rounded-md text-[10px] font-bold cursor-pointer border whitespace-nowrap flex items-center justify-center gap-1 ${
                    openPanel === 'STRATEGY'
                      ? 'bg-amber-600 border-amber-400 text-white'
                      : 'bg-zinc-900 border-white/10 text-zinc-200 hover:bg-zinc-800'
                  }`}
                >
                  <SlidersHorizontal className="w-2.5 h-2.5 shrink-0" />
                  <span>Strategia</span>
                </button>
              </>
            )}
          </div>
        </div>
          );
        })()}
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-50 w-screen h-screen overflow-hidden bg-zinc-950 text-zinc-100">
      {/* Unobstructed Fullscreen 3D Broadcast Viewport (persistent across Practice, Qualifying & Race) */}
      <div className="absolute inset-0">
        <RaceCircuit3D
          circuit={circuit}
          career={career}
          forecast={weekend.forecast}
          raceSpeed={raceSpeed === 1 ? 0.82 : raceSpeed}
          carsRef={carsRef}
          simCtxRef={simCtxRef}
          cameraMode={cameraMode}
          activeFollowSlot={activeFollowSlot}
          followDriverId={followDriverId}
          sessionMode={sessionMode}
          weather={currentWeather}
          safetyCarActive={phase === 'RACE_3D' && safetyCarLaps > 0 && safetyCarType === 'SC'}
          safetyCarProgressRef={safetyCarProgressRef}
          onHudSync={handleHudSync}
          glbTrack={glbTrack}
          graphicsQuality={graphicsQuality}
          onGlbStatusChange={setGlbStatus}
          onTrackSplineReady={setGlbSplinePoints}
          onStartLightsChange={(lit, started) => setStartLights({ lit, started })}
          onCircuitReadyChange={setIsCircuitReady}
        />
      </div>

      {/* Broadcast Intro TV Overlay (blocks canvas & start lights until .glb is 100% ready, fades out smoothly) */}
      <div
        className={`fixed inset-0 z-40 flex flex-col items-center justify-center bg-[#07090d] transition-opacity duration-500 ${
          isCircuitReady ? 'opacity-0 pointer-events-none' : 'opacity-100'
        }`}
      >
        <div className="w-full max-w-md px-6 py-7 rounded-2xl bg-[#0d1118] border border-white/15 shadow-2xl flex flex-col items-center text-center gap-4">
          <div className="text-[11px] font-bold tracking-[0.22em] text-rose-400 uppercase">
            Live Broadcast · {playerTeam.tier}
          </div>

          <div>
            <h1 className="font-display text-3xl font-black text-white leading-tight">
              {circuit.name}
            </h1>
            <div className="text-xs text-zinc-400 mt-1 flex items-center justify-center gap-2">
              <span>{circuit.country}</span>
              <span>·</span>
              <span>{circuit.laps} Giri</span>
              <span>·</span>
              <span className="flex items-center gap-1 text-zinc-200">
                {currentWeather === WeatherCondition.LIGHT_RAIN ||
                currentWeather === WeatherCondition.HEAVY_RAIN ? (
                  <CloudRain className="w-3.5 h-3.5 text-sky-400" />
                ) : currentWeather === WeatherCondition.NIGHT_DRY ? (
                  <Moon className="w-3.5 h-3.5 text-indigo-300" />
                ) : (
                  <Sun className="w-3.5 h-3.5 text-amber-400" />
                )}
                {weatherLabel(currentWeather)}
              </span>
            </div>
          </div>

          <svg
            viewBox={`0 0 ${minimapData.size} ${minimapData.size}`}
            className="w-40 h-32 rounded-xl bg-zinc-950/90 border border-white/10 p-2"
          >
            <path
              d={minimapData.pathD}
              fill="none"
              stroke="#3f3f46"
              strokeWidth={6}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            <path
              d={minimapData.pathD}
              fill="none"
              stroke="#f43f5e"
              strokeWidth={2.2}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            <circle cx={minimapData.sfPt.x} cy={minimapData.sfPt.y} r={3.5} fill="#ffffff" />
          </svg>

          <div className="w-full space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-semibold">
              <span className="text-zinc-200 truncate pr-2">
                {glbStatus.phase === 'PARSING'
                  ? 'Preparazione asfalto e spline 3D...'
                  : glbStatus.fromCache
                    ? 'Apertura circuito dalla cache locale...'
                    : `Caricamento tracciato 3D (${glbStatus.trackLabel})`}
              </span>
              <span className="font-mono-tabular text-rose-400 shrink-0">
                {glbStatus.progress}%
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-zinc-800 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-rose-600 to-amber-400 transition-all duration-200"
                style={{ width: `${Math.max(4, glbStatus.progress)}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[10px] font-mono-tabular text-zinc-400">
              <span>
                {glbStatus.loadedMB.toFixed(1)} / {glbStatus.totalMB.toFixed(1)} MB
              </span>
              <span>{glbStatus.fromCache ? 'Cache istantanea' : 'Download 1 sola volta'}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Compact F1 5-Light Starting Gantry Overlay (RACE only, after Briefing is confirmed) */}
      {phase === 'RACE_3D' && isCircuitReady && !startLights.started && !raceBriefingOpen && (
        <div className="absolute top-14 left-1/2 -translate-x-1/2 z-30 pointer-events-none">
          <div className="bg-[#090b10]/94 border border-white/15 rounded-2xl px-4 py-2 shadow-2xl flex flex-col items-center gap-1.5">
            <div className="flex items-center gap-2.5">
              {[0, 1, 2, 3, 4].map((idx) => {
                const isLit = idx < startLights.lit;
                return (
                  <div
                    key={idx}
                    className={`w-6 h-6 rounded-full border-2 flex items-center justify-center transition-all duration-100 ${
                      isLit
                        ? 'bg-red-500 border-red-300 shadow-[0_0_16px_rgba(239,68,68,0.95)]'
                        : 'bg-zinc-900 border-zinc-700'
                    }`}
                  >
                    <div
                      className={`w-2.5 h-2.5 rounded-full ${
                        isLit ? 'bg-red-200' : 'bg-zinc-800'
                      }`}
                    />
                  </div>
                );
              })}
            </div>
            <div className="text-[9px] font-mono-tabular font-bold uppercase tracking-widest text-zinc-400">
              {startLights.lit === 5 ? 'Pronti...' : 'Partenza'}
            </div>
          </div>
        </div>
      )}

      {/* TOP-LEFT COMPACT SESSION TITLE (aligned with compact w-[156px] timing tower) */}
      <div className="absolute top-1.5 left-2.5 z-20 w-[156px] pointer-events-auto">
        <div className="bg-[#0c0f14]/92 border border-white/15 rounded-lg px-2.5 py-1 flex items-center justify-between gap-1.5 text-[10px]">
          <div className="min-w-0">
            <div className="font-display text-[10.5px] font-bold text-white leading-none truncate">
              {phase === 'PRACTICE'
                ? `Libere · ${circuit.name}`
                : phase === 'QUALIFYING'
                  ? `${qualiStage === 'FINISHED' ? 'Griglia' : qualiStage} · ${circuit.name}`
                  : circuit.name}
            </div>
            <div className="text-[9px] font-mono-tabular text-rose-400 leading-none mt-0.5 truncate">
              {phase === 'RACE_3D'
                ? `GIRO ${leaderLap}/${circuit.laps} · ${Math.floor(raceTimeSec)}s`
                : phase === 'QUALIFYING'
                  ? qualiStage === 'Q1'
                    ? 'Q1 · Top 15 avanzano'
                    : qualiStage === 'Q2'
                      ? 'Q2 · Top 10 avanzano'
                      : qualiStage === 'Q3'
                        ? 'Q3 · Lotta Pole P1–P10'
                        : 'Griglia Ufficiale P1–P20'
                  : `${circuit.country} · ${circuit.laps}g`}
            </div>
          </div>

          {phase === 'RACE_3D' && safetyCarLaps > 0 && (
            <div className="px-1 py-0.5 rounded bg-amber-400 text-zinc-950 font-black text-[8.5px] leading-none flex items-center gap-0.5 shrink-0 animate-pulse">
              <AlertTriangle className="w-2.5 h-2.5" />
              {safetyCarType === 'VSC' ? 'VSC' : 'SC'} {safetyCarLaps}G
            </div>
          )}
        </div>
      </div>

      {/* PROMINENT TOP SAFETY CAR / VSC YELLOW BANNER & INCIDENT TICKER (RACE ONLY) */}
      {phase === 'RACE_3D' &&
        startLights.started &&
        (safetyCarLaps > 0 ||
          (liveEventBanner && raceTimeSec - liveEventBanner.atRaceSec < 10)) && (
          <div className="absolute top-12 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center gap-1.5 pointer-events-none max-w-[92vw]">
            {safetyCarLaps > 0 && (
              <div className="bg-amber-400 text-zinc-950 border-2 border-amber-200 rounded-xl px-4 py-1.5 shadow-[0_0_24px_rgba(251,191,36,0.6)] flex items-center gap-2.5">
                <AlertTriangle className="w-4 h-4 shrink-0 animate-pulse" />
                <span className="font-display font-black text-xs sm:text-sm tracking-wider uppercase whitespace-nowrap">
                  {safetyCarType === 'VSC'
                    ? `VIRTUAL SAFETY CAR DEPLOYED · ${safetyCarLaps} GIR${safetyCarLaps === 1 ? 'O' : 'I'}`
                    : `SAFETY CAR IN PISTA · ${safetyCarLaps} GIR${safetyCarLaps === 1 ? 'O' : 'I'}`}
                </span>
                <span className="text-[10px] font-bold bg-zinc-950 text-amber-300 px-1.5 py-0.5 rounded uppercase">
                  {safetyCarType === 'VSC' ? 'Ritmo -26%' : 'Gruppo Compatto'}
                </span>
              </div>
            )}
            {liveEventBanner && raceTimeSec - liveEventBanner.atRaceSec < 10 && (
              <div className="bg-[#0c0f14]/94 border border-amber-400/60 text-amber-100 rounded-lg px-3 py-1 text-[11px] font-bold shadow-lg flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span className="truncate">{liveEventBanner.message}</span>
              </div>
            )}
          </div>
        )}

      {/* TOP-CENTER SESSION TIMER, STAGE INDICATOR, CONTROLS & QUALITY BAR */}
      <div className="absolute top-2.5 left-[194px] right-[194px] z-30 flex flex-wrap items-center justify-center gap-1.5 pointer-events-auto">
        {/* Session Countdown Timer & Progress Bar (Practice & Qualifying Q1/Q2/Q3) */}
        {(phase === 'PRACTICE' || phase === 'QUALIFYING') &&
          (() => {
            const totalDur =
              phase === 'PRACTICE'
                ? PRACTICE_DURATION_SEC
                : qualiStage === 'FINISHED'
                  ? 1
                  : QUALI_STAGE_DURATIONS[qualiStage];
            const remSec =
              qualiStage === 'FINISHED' ? 0 : Math.max(0, totalDur - sessionElapsedSec);
            const pctLeft =
              qualiStage === 'FINISHED'
                ? 0
                : Math.max(0, Math.min(100, (remSec / totalDur) * 100));
            const isUnder1Min = remSec > 0 && remSec <= 60;
            const isUnder3Min = remSec > 60 && remSec <= 180;
            const barColor =
              remSec <= 0
                ? 'bg-zinc-600'
                : isUnder1Min
                  ? 'bg-rose-500 animate-pulse'
                  : isUnder3Min
                    ? 'bg-amber-400'
                    : 'bg-emerald-500';
            const timeTextColor =
              remSec <= 0
                ? 'text-zinc-300'
                : isUnder1Min
                  ? 'text-rose-400 animate-pulse'
                  : isUnder3Min
                    ? 'text-amber-300'
                    : 'text-emerald-300';
            const stageTag =
              phase === 'PRACTICE'
                ? 'FP'
                : qualiStage === 'FINISHED'
                  ? 'FINE Q3'
                  : qualiStage;

            return (
              <div className="bg-[#0c0f14]/94 border border-white/15 rounded-xl px-2.5 py-1 flex items-center gap-2 shadow-lg">
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-black tracking-wide whitespace-nowrap ${
                    phase === 'PRACTICE'
                      ? 'bg-sky-600/30 border border-sky-500/60 text-sky-300'
                      : qualiStage === 'Q3'
                        ? 'bg-violet-600/35 border border-violet-400/70 text-violet-200'
                        : qualiStage === 'FINISHED'
                          ? 'bg-emerald-600/35 border border-emerald-500/60 text-emerald-300'
                          : 'bg-rose-600/30 border border-rose-500/60 text-rose-300'
                  }`}
                >
                  {stageTag}
                </span>

                <div className="flex flex-col gap-0.5 min-w-[92px]">
                  <div className="flex items-center justify-between gap-2 leading-none">
                    <span className={`font-mono-tabular text-xs font-black ${timeTextColor}`}>
                      {qualiStage === 'FINISHED' ? '00:00' : formatCountdownMMSS(remSec)}
                    </span>
                    <span className="text-[9px] text-zinc-400 font-semibold whitespace-nowrap">
                      {phase === 'PRACTICE'
                        ? 'Prove'
                        : qualiStage === 'FINISHED'
                          ? 'Griglia'
                          : 'Tempo'}
                    </span>
                  </div>
                  <div className="w-24 sm:w-28 h-1.5 rounded-full bg-zinc-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                      style={{ width: `${pctLeft}%` }}
                    />
                  </div>
                </div>

                {(checkeredFlag || (remSec <= 0 && qualiStage !== 'FINISHED')) && (
                  <span className="px-1.5 py-0.5 rounded-md bg-zinc-100 text-zinc-950 text-[9px] font-black tracking-wide flex items-center gap-1 whitespace-nowrap">
                    <Flag className="w-2.5 h-2.5" />
                    BANDIERA A SCACCHI
                  </span>
                )}
              </div>
            );
          })()}

        {/* Compact 3D Quality Selector (defaults to Alta on > 4GB RAM) */}
        <div
          className="bg-[#0c0f14]/92 border border-white/15 rounded-xl p-1 flex items-center gap-0.5 text-[10px]"
          title={
            deviceMemoryGB !== null
              ? `Qualità 3D (RAM rilevata: ${deviceMemoryGB} GB)`
              : 'Qualità 3D'
          }
        >
          {(
            [
              { id: 'HIGH', label: 'Alta' },
              { id: 'MEDIUM', label: 'Media' },
              { id: 'LOW', label: 'Leggera' },
            ] as const
          ).map((q) => (
            <button
              key={q.id}
              onClick={() => handleSelectQuality(q.id)}
              className={`px-1.5 py-0.5 rounded-md font-semibold cursor-pointer whitespace-nowrap ${
                graphicsQuality === q.id
                  ? 'bg-sky-600 text-white'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              {q.label}
            </button>
          ))}
        </div>

        {/* Practice Session Actions */}
        {phase === 'PRACTICE' && (
          <div className="flex items-center gap-1.5">
            {lineup.reserve &&
              (lineup.reserve.injuredRacesLeft ?? 0) <= 0 &&
              lineup.slot1Driver.id !== lineup.reserve.id &&
              lineup.slot2Driver.id !== lineup.reserve.id && (
                <button
                  type="button"
                  title="Schiera il Terzo Pilota nelle Prove Libere per farlo crescere rapidamente verso il suo potenziale"
                  onClick={() =>
                    setWeekend((prev) => ({
                      ...prev,
                      practiceReserveDriverId:
                        prev.practiceReserveDriverId === lineup.reserve!.id
                          ? null
                          : lineup.reserve!.id,
                    }))
                  }
                  className={`px-2.5 py-1.5 rounded-xl text-[10px] font-bold cursor-pointer flex items-center gap-1 whitespace-nowrap border shadow-md ${
                    weekend.practiceReserveDriverId === lineup.reserve.id
                      ? 'bg-emerald-600 border-emerald-400 text-white'
                      : 'bg-zinc-900/95 hover:bg-zinc-800 border-white/15 text-zinc-200'
                  }`}
                >
                  FP1: {lineup.reserve.shortName}
                  {weekend.practiceReserveDriverId === lineup.reserve.id ? ' ✓' : ''}
                </button>
              )}
            <button
              onClick={simulatePractice}
              className="px-2.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-[10px] font-bold cursor-pointer flex items-center gap-1 whitespace-nowrap shadow-md"
            >
              <Sparkles className="w-3 h-3" />
              Simula Sessione
            </button>
            <button
              onClick={enterQualifying}
              className="px-2.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-[10px] font-bold cursor-pointer whitespace-nowrap shadow-md"
            >
              {isReverseGridFormat ? 'Griglia Invertita →' : 'Qualifiche →'}
            </button>
            <button
              onClick={onAbortToHQ}
              className="px-2 py-1.5 rounded-xl bg-zinc-900/95 hover:bg-zinc-800 border border-white/10 text-[10px] text-zinc-300 cursor-pointer whitespace-nowrap"
            >
              Sede
            </button>
          </div>
        )}

        {/* Qualifying Session Actions */}
        {phase === 'QUALIFYING' &&
          (() => {
            const playerCarsInBoxWithTime = [p1Car, p2Car]
              .filter((c) => c && !c.eliminatedInStage)
              .every(
                (c) =>
                  Boolean(c?.inPitLane && c.pitPhase === 'STOPPED') &&
                  Boolean(c?.qualifyingBestSec && c.qualifyingBestSec > 0)
              );

            return (
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                {qualiStage !== 'FINISHED' && (
                  <div className="bg-[#0c0f14]/92 border border-white/15 rounded-xl p-1 flex items-center gap-0.5">
                    {(
                      [
                        TireCompound.SOFT,
                        TireCompound.MEDIUM,
                        TireCompound.HARD,
                        TireCompound.INTERMEDIATE,
                        TireCompound.WET,
                      ] as TireCompound[]
                    ).map((tc) => (
                      <button
                        key={tc}
                        onClick={() => {
                          setQualiCompound(tc);
                          carsRef.current = carsRef.current.map((c) =>
                            c.isPlayer && !c.eliminatedInStage
                              ? {
                                  ...c,
                                  nextCompound: tc,
                                  ...(c.inPitLane && c.pitPhase === 'STOPPED'
                                    ? { compound: tc, tireWear: 100 }
                                    : {}),
                                }
                              : c
                          );
                          setHudTick((t) => (t + 1) % 10000);
                        }}
                        title={`Mescola partenza: ${compoundLabel(tc)}`}
                        className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold border cursor-pointer flex items-center gap-1 ${
                          qualiCompound === tc
                            ? 'bg-zinc-800 border-white text-white'
                            : 'border-transparent text-zinc-400 hover:text-white'
                        }`}
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full"
                          style={{ backgroundColor: getTireCompoundColor(tc) }}
                        />
                        {compoundShort(tc)}
                      </button>
                    ))}
                  </div>
                )}

                {qualiStage !== 'FINISHED' && (
                  <button
                    onClick={() => advanceQualifyingStage(false)}
                    className={`px-2.5 py-1.5 rounded-xl text-white text-[10px] font-black cursor-pointer whitespace-nowrap shadow-md ${
                      playerCarsInBoxWithTime
                        ? 'bg-emerald-600 hover:bg-emerald-500 ring-1 ring-emerald-300/60'
                        : 'bg-sky-600 hover:bg-sky-500'
                    }`}
                  >
                    {qualiStage === 'Q1'
                      ? 'Passa a Q2 →'
                      : qualiStage === 'Q2'
                        ? 'Passa a Q3 →'
                        : 'Concludi Q3 →'}
                  </button>
                )}

                {qualiStage !== 'FINISHED' && (
                  <button
                    onClick={() => simulateFullQualifying()}
                    className="px-2.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-[10px] font-bold cursor-pointer flex items-center gap-1 whitespace-nowrap shadow-md"
                  >
                    <Sparkles className="w-3 h-3" />
                    Simula Sessione
                  </button>
                )}

                <button
                  onClick={enterPractice}
                  className="px-2 py-1.5 rounded-xl bg-zinc-900/95 hover:bg-zinc-800 border border-white/10 text-[10px] text-zinc-200 cursor-pointer whitespace-nowrap"
                >
                  ← Libere
                </button>
                <button
                  onClick={startRace3D}
                  className={`px-3 py-1.5 rounded-xl text-white text-[10px] font-black cursor-pointer flex items-center gap-1 whitespace-nowrap shadow-md ${
                    qualiStage === 'FINISHED'
                      ? 'bg-emerald-600 hover:bg-emerald-500 ring-1 ring-emerald-300/60'
                      : 'bg-rose-600 hover:bg-rose-500'
                  }`}
                >
                  <Flag className="w-3 h-3" />
                  Avvia Gara 3D →
                </button>
                <button
                  onClick={onAbortToHQ}
                  className="px-2 py-1.5 rounded-xl bg-zinc-900/95 hover:bg-zinc-800 border border-white/10 text-[10px] text-zinc-300 cursor-pointer whitespace-nowrap"
                >
                  Sede
                </button>
              </div>
            );
          })()}

        {/* Compact GLB Track Status Badge (Race) */}
        {phase === 'RACE_3D' && (
          <div
            title={
              glbStatus.phase === 'READY'
                ? `${glbStatus.trackLabel}${glbStatus.fromCache ? ' (da cache locale)' : ''}`
                : glbStatus.errorMessage ?? glbStatus.trackLabel
            }
            className={`px-2 py-1 rounded-xl border text-[10px] font-semibold whitespace-nowrap ${
              glbStatus.phase === 'READY'
                ? 'bg-emerald-950/90 border-emerald-500/50 text-emerald-300'
                : glbStatus.phase === 'FALLBACK'
                  ? 'bg-amber-950/90 border-amber-500/50 text-amber-300'
                  : 'bg-[#0c0f14]/92 border-white/15 text-sky-300'
            }`}
          >
            {glbStatus.phase === 'READY'
              ? 'Circuito 3D: Reale'
              : glbStatus.phase === 'FALLBACK'
                ? 'Fallback'
                : `Caricamento... ${glbStatus.progress}%`}
          </div>
        )}
      </div>

      {/* TOP-RIGHT COLLAPSIBLE VECTOR MINIMAP + WEATHER FORECAST GRAPH (NO backdrop-blur) */}
      {weatherCollapsed ? (
        <button
          type="button"
          onClick={() => setWeatherCollapsed(false)}
          title="Espandi Meteo e Minimappa"
          className="absolute top-2.5 right-2.5 z-20 bg-[#0c0f14]/92 hover:bg-zinc-900 border border-white/15 rounded-xl px-2.5 py-1.5 flex items-center gap-2 text-[10px] font-mono-tabular text-zinc-200 pointer-events-auto cursor-pointer transition-colors"
        >
          {currentWeather === WeatherCondition.LIGHT_RAIN ||
          currentWeather === WeatherCondition.HEAVY_RAIN ? (
            <CloudRain className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          ) : currentWeather === WeatherCondition.NIGHT_DRY ? (
            <Moon className="w-3.5 h-3.5 text-indigo-300 shrink-0" />
          ) : (
            <Sun className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          )}
          <span className="font-sans font-semibold text-zinc-100">Meteo</span>
          <span className="text-zinc-500">·</span>
          <span className={waterPct > 20 ? 'text-sky-300 font-bold' : 'text-zinc-200 font-semibold'}>
            Acqua {waterPct}%
          </span>
          <span className="text-zinc-500">·</span>
          <span className="text-emerald-300 font-bold">Grip {gripPct}%</span>
          <ChevronDown className="w-3.5 h-3.5 text-zinc-400 ml-0.5 shrink-0" />
        </button>
      ) : (
        <div className="absolute top-2.5 right-2.5 z-20 w-52 bg-[#0c0f14]/92 border border-white/15 rounded-xl p-1.5 pointer-events-auto">
          <div className="flex items-center justify-between text-[10px] mb-1">
            <span className="flex items-center gap-1 font-semibold text-zinc-200">
              {currentWeather === WeatherCondition.LIGHT_RAIN ||
              currentWeather === WeatherCondition.HEAVY_RAIN ? (
                <CloudRain className="w-3.5 h-3.5 text-sky-400" />
              ) : currentWeather === WeatherCondition.NIGHT_DRY ? (
                <Moon className="w-3.5 h-3.5 text-indigo-300" />
              ) : (
                <Sun className="w-3.5 h-3.5 text-amber-400" />
              )}
              {weatherLabel(currentWeather)}
            </span>
            <div className="flex items-center gap-1.5">
              <span className="font-mono-tabular text-zinc-400">Live</span>
              <button
                type="button"
                onClick={() => setWeatherCollapsed(true)}
                title="Comprimi Meteo e Minimappa"
                className="p-0.5 rounded hover:bg-white/10 text-zinc-400 hover:text-white cursor-pointer transition-colors"
              >
                <ChevronUp className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <svg
            viewBox={`0 0 ${minimapData.size} ${minimapData.size}`}
            className="w-full h-24 rounded-lg bg-zinc-950/90 border border-white/5"
          >
            <path
              d={minimapData.pathD}
              fill="none"
              stroke="#3f3f46"
              strokeWidth={5.5}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            <path
              d={minimapData.pathD}
              fill="none"
              stroke="#a1a1aa"
              strokeWidth={1.6}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            <circle cx={minimapData.sfPt.x} cy={minimapData.sfPt.y} r={3} fill="#ffffff" />

            {liveCars.map((car) => {
              if (car.retired) return null;
              const pt = getCarMinimapCoords(car.trackProgress);
              const r = car.isPlayer ? 4.4 : 2.6;
              const fill = car.isPlayer
                ? car.playerSlot === 1
                  ? '#f97316'
                  : '#0ea5e9'
                : car.livery.primaryColor;
              return (
                <circle
                  key={car.driverId}
                  cx={pt.x}
                  cy={pt.y}
                  r={r}
                  fill={fill}
                  stroke={car.isPlayer ? '#ffffff' : '#09090b'}
                  strokeWidth={car.isPlayer ? 1.4 : 0.7}
                />
              );
            })}
          </svg>

          <div className="mt-1 space-y-1 text-[10px]">
            <div className="flex items-center justify-between gap-2 font-mono-tabular">
              <span className="text-zinc-300 flex items-center gap-0.5 whitespace-nowrap">
                <Droplets className="w-2.5 h-2.5 text-sky-400 shrink-0" />
                <span className="text-zinc-400">Acqua</span>{' '}
                <span className={waterPct > 20 ? 'text-sky-300 font-bold' : 'text-zinc-200 font-semibold'}>
                  {waterPct}%
                </span>
              </span>
              <span className="text-zinc-300 whitespace-nowrap">
                <span className="text-zinc-400">Grip</span>{' '}
                <span className="text-emerald-300 font-bold">{gripPct}%</span>
              </span>
            </div>

            {/* Lap-by-lap rain forecast bar chart scaled by HQ Weather/Telemetry Center level */}
            <div className="pt-1 border-t border-white/10">
              <div className="flex items-center justify-between text-[8.5px] mb-1">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-zinc-400 font-semibold uppercase tracking-wide">
                    Pioggia/Giro
                  </span>
                  <span className="px-1 py-0 rounded bg-cyan-500/20 border border-cyan-400/50 text-cyan-200 font-mono-tabular font-bold text-[7.5px] leading-tight whitespace-nowrap">
                    ORA · G.{currentForecastLap}
                  </span>
                </div>
                <span className="font-mono-tabular text-sky-300 font-semibold shrink-0">
                  {weatherCenterLevel >= 4
                    ? `Lv.${weatherCenterLevel} · Fine`
                    : `Lv.${weatherCenterLevel} · +${Math.min(visibleForecastHorizon, Math.max(0, remainingForecastLaps - 1))}G`}
                </span>
              </div>

              <div className="relative h-16 rounded-lg bg-zinc-950/90 border border-white/10 px-1.5 pt-3.5 pb-1 overflow-hidden">
                {/* Wet & Inter threshold dashed lines */}
                <div
                  className="absolute inset-x-1 border-t border-dashed border-blue-400/50 pointer-events-none"
                  style={{ bottom: '58%' }}
                >
                  <span className="absolute right-0 -top-2.5 text-[7px] font-bold text-blue-300/90 bg-zinc-950/85 px-0.5 rounded">
                    Wet
                  </span>
                </div>
                <div
                  className="absolute inset-x-1 border-t border-dashed border-sky-400/50 pointer-events-none"
                  style={{ bottom: '24%' }}
                >
                  <span className="absolute right-0 -top-2.5 text-[7px] font-bold text-sky-300/90 bg-zinc-950/85 px-0.5 rounded">
                    Inter
                  </span>
                </div>

                {/* Vertical forecast bars (first column = live current lap ORA) */}
                <div className="relative z-10 h-full flex items-end gap-[2px]">
                  {Array.from({ length: totalChartLaps }, (_, idx) => {
                    const isCurrentBar = idx === 0;
                    const targetLap = Math.min(circuit.laps, currentForecastLap + idx);
                    const locked = idx > visibleForecastHorizon && weatherCenterLevel < 4;
                    const pct =
                      isCurrentBar && phase === 'RACE_3D'
                        ? waterPct
                        : estimateLapWaterPct(targetLap, circuit.laps, weekend.forecast);
                    const barHeightPct = locked
                      ? Math.max(18, Math.min(82, 22 + ((idx * 17) % 45)))
                      : Math.max(10, pct);
                    const barColor = locked
                      ? 'bg-zinc-700/45'
                      : pct >= 65
                        ? 'bg-blue-500'
                        : pct >= 25
                          ? 'bg-sky-400'
                          : pct > 0
                            ? 'bg-sky-300/60'
                            : 'bg-zinc-600/75';
                    return (
                      <div
                        key={targetLap}
                        title={
                          isCurrentBar
                            ? `ORA (Giro ${targetLap}): ${pct}% acqua`
                            : locked
                              ? `Giro ${targetLap}: Potenzia Centro Meteo`
                              : `Giro ${targetLap}: ${pct}% acqua`
                        }
                        className={`relative flex-1 h-full flex items-end ${locked ? 'opacity-35' : ''}`}
                      >
                        {isCurrentBar && (
                          <>
                            <div
                              className="absolute left-0 -top-3 z-30 flex items-center gap-0.5 px-1 py-0 rounded bg-cyan-500/35 border border-cyan-300/90 text-[6.5px] font-black leading-tight text-white shadow-[0_0_8px_rgba(34,211,238,0.85)] whitespace-nowrap pointer-events-none"
                            >
                              <span className="w-1 h-1 rounded-full bg-cyan-300 animate-pulse" />
                              LIVE
                            </div>
                            <div className="absolute left-1/2 -translate-x-1/2 top-0 bottom-0 w-[2px] bg-gradient-to-b from-white via-cyan-300 to-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.95)] z-20 pointer-events-none" />
                          </>
                        )}
                        <div
                          className={`w-full rounded-t-[2px] transition-all duration-300 ${barColor} ${
                            isCurrentBar ? 'ring-1 ring-cyan-300/90' : ''
                          }`}
                          style={{ height: `${barHeightPct}%` }}
                        />
                      </div>
                    );
                  })}
                </div>

                {/* Locked horizon overlay when level < 4 and more laps remain */}
                {totalChartLaps > unlockedChartBars && (
                  <div
                    className="absolute inset-y-0 right-0 z-20 bg-zinc-950/70 border-l border-amber-400/35 flex flex-col items-center justify-center px-1 text-center pointer-events-none"
                    style={{
                      left: `${Math.round((unlockedChartBars / totalChartLaps) * 100)}%`,
                    }}
                  >
                    <Lock className="w-3 h-3 text-amber-400 mb-0.5 shrink-0" />
                    <span className="text-[7.5px] leading-tight font-semibold text-amber-200/95">
                      Potenzia Centro Meteo
                    </span>
                  </div>
                )}
              </div>

              {/* Real lap number axis ticks */}
              <div className="flex items-center justify-between text-[8px] font-mono-tabular text-zinc-400 mt-0.5 px-0.5">
                <span className="text-cyan-300 font-bold">ORA (G.{currentForecastLap})</span>
                {totalChartLaps >= 4 && (
                  <span>
                    G.{Math.min(circuit.laps, currentForecastLap + Math.floor((totalChartLaps - 1) / 2))}
                  </span>
                )}
                {totalChartLaps >= 2 && (
                  <span>G.{Math.min(circuit.laps, currentForecastLap + totalChartLaps - 1)}</span>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* LEFT COMPACT LIVE TIMING TOWER (1..20 visible simultaneously without scroll, zero overlap with Driver 1) */}
      <div
        className={`absolute top-[37px] left-2.5 w-[156px] z-20 bg-[#0c0f14]/92 border border-white/15 rounded-xl p-1 flex flex-col overflow-hidden pointer-events-auto ${
          timingCollapsed ? '' : 'max-h-[calc(100vh-175px)]'
        }`}
      >
        <button
          type="button"
          onClick={() => setTimingCollapsed((v) => !v)}
          title={timingCollapsed ? 'Espandi classifica' : 'Comprimi classifica'}
          className={`w-full h-[15px] text-[8px] font-bold text-zinc-300 px-1 flex items-center justify-between uppercase tracking-wide cursor-pointer hover:text-white shrink-0 ${
            timingCollapsed ? '' : 'border-b border-white/10'
          }`}
        >
          <span>
            {phase === 'QUALIFYING'
              ? qualiStage === 'FINISHED'
                ? 'Griglia'
                : `${qualiStage} · Pil`
              : 'Pos · Pil'}
          </span>
          <span className="flex items-center gap-1">
            <span>{phase === 'QUALIFYING' ? 'Tempo' : 'Gap'}</span>
            {timingCollapsed ? (
              <ChevronDown className="w-2.5 h-2.5 text-zinc-400" />
            ) : (
              <ChevronUp className="w-2.5 h-2.5 text-zinc-400" />
            )}
          </span>
        </button>
        {!timingCollapsed && (
          <div className="flex-1 min-h-0 flex flex-col pt-0.5 gap-[1px] overflow-y-auto panel-scroll">
            {phase === 'QUALIFYING'
              ? (() => {
                  const allIds = liveCars.map((c) => c.driverId);
                  const fallbackOrder = weekend.gridOrder;
                  let orderedRows: Array<{
                    driverId: string;
                    timeSec: number | null;
                    elimTag: 'Q1' | 'Q2' | null;
                    inDropZone: boolean;
                  }> = [];

                  if (qualiStage === 'Q1') {
                    const sorted = sortDriversByTimes(allIds, q1Times, fallbackOrder);
                    orderedRows = sorted.map((id, i) => ({
                      driverId: id,
                      timeSec: q1Times[id] && q1Times[id] > 0 ? q1Times[id] : null,
                      elimTag: null,
                      inDropZone: i >= 15,
                    }));
                  } else if (qualiStage === 'Q2') {
                    const active15 = allIds.filter((id) => !eliminatedQ1.includes(id));
                    const sorted15 = sortDriversByTimes(active15, q2Times, fallbackOrder);
                    orderedRows = [
                      ...sorted15.map((id, i) => ({
                        driverId: id,
                        timeSec: q2Times[id] && q2Times[id] > 0 ? q2Times[id] : null,
                        elimTag: null as 'Q1' | 'Q2' | null,
                        inDropZone: i >= 10,
                      })),
                      ...eliminatedQ1.map((id) => ({
                        driverId: id,
                        timeSec: q1Times[id] ?? null,
                        elimTag: 'Q1' as const,
                        inDropZone: false,
                      })),
                    ];
                  } else if (qualiStage === 'Q3') {
                    const active10 = allIds.filter(
                      (id) => !eliminatedQ1.includes(id) && !eliminatedQ2.includes(id)
                    );
                    const sorted10 = sortDriversByTimes(active10, q3Times, fallbackOrder);
                    orderedRows = [
                      ...sorted10.map((id) => ({
                        driverId: id,
                        timeSec: q3Times[id] && q3Times[id] > 0 ? q3Times[id] : null,
                        elimTag: null as 'Q1' | 'Q2' | null,
                        inDropZone: false,
                      })),
                      ...eliminatedQ2.map((id) => ({
                        driverId: id,
                        timeSec: q2Times[id] ?? null,
                        elimTag: 'Q2' as const,
                        inDropZone: false,
                      })),
                      ...eliminatedQ1.map((id) => ({
                        driverId: id,
                        timeSec: q1Times[id] ?? null,
                        elimTag: 'Q1' as const,
                        inDropZone: false,
                      })),
                    ];
                  } else {
                    const finalList =
                      finalGridOrder.length === allIds.length ? finalGridOrder : fallbackOrder;
                    orderedRows = finalList.map((id) => {
                      const e1 = eliminatedQ1.includes(id);
                      const e2 = eliminatedQ2.includes(id);
                      return {
                        driverId: id,
                        timeSec: e1
                          ? q1Times[id] ?? null
                          : e2
                            ? q2Times[id] ?? null
                            : q3Times[id] ?? weekend.qualifyingTimes[id] ?? null,
                        elimTag: e1 ? 'Q1' : e2 ? 'Q2' : null,
                        inDropZone: false,
                      };
                    });
                  }

                  const cutoffIdx = qualiStage === 'Q1' ? 15 : qualiStage === 'Q2' ? 10 : -1;

                  const handleSelectDriver = (drvId: string, isP1: boolean, isP2: boolean) => {
                    if (isP1) {
                      setFollowDriverId(null);
                      setActiveFollowSlot(1);
                      setCameraMode('P1');
                    } else if (isP2) {
                      setFollowDriverId(null);
                      setActiveFollowSlot(2);
                      setCameraMode('P2');
                    } else {
                      setFollowDriverId(drvId);
                      setCameraMode('MEDIA');
                    }
                  };

                  return orderedRows.map((row, idx) => {
                    const drv = career.drivers.find((d) => d.id === row.driverId);
                    const tm = career.teams.find((t) => t.id === drv?.teamId);
                    const liveCar = liveCars.find((c) => c.driverId === row.driverId);
                    const isP1 = row.driverId === starter1.id;
                    const isP2 = row.driverId === starter2.id;
                    const isFollowedOpponent = !isP1 && !isP2 && followDriverId === row.driverId;
                    const onTrack = Boolean(liveCar && !liveCar.inPitLane && !row.elimTag);

                    return (
                      <div key={row.driverId}>
                        {idx === cutoffIdx && (
                          <div className="my-0.5 flex items-center gap-1 px-0.5">
                            <div className="h-[1px] flex-1 bg-rose-500" />
                            <span className="text-[7px] font-black tracking-wider text-rose-400 uppercase whitespace-nowrap">
                              ELIM
                            </span>
                            <div className="h-[1px] flex-1 bg-rose-500" />
                          </div>
                        )}
                        <div
                          onClick={() => handleSelectDriver(row.driverId, isP1, isP2)}
                          title={`Inquadra ${drv?.shortName ?? liveCar?.shortName ?? ''}`}
                          className={`h-[14px] py-0.5 px-1 rounded flex items-center justify-between text-[9.5px] leading-none cursor-pointer transition-colors shrink-0 ${
                            row.elimTag ? 'opacity-45' : ''
                          } ${
                            isFollowedOpponent
                              ? 'bg-amber-500/25 border border-amber-400/80 text-white font-bold'
                              : isP1
                                ? 'bg-orange-500/25 border border-orange-500/70 text-white font-bold'
                                : isP2
                                  ? 'bg-sky-500/25 border border-sky-500/70 text-white font-bold'
                                  : row.inDropZone
                                    ? 'bg-rose-950/35 text-rose-100 border border-transparent hover:bg-white/10'
                                    : 'text-zinc-200 border border-transparent hover:bg-white/10'
                          }`}
                        >
                          <div className="flex items-center gap-1 min-w-0">
                            <span className="w-3.5 font-mono-tabular text-zinc-400 text-right text-[9px]">
                              {idx + 1}
                            </span>
                            <span
                              className="w-1 h-2 rounded-xs shrink-0"
                              style={{ backgroundColor: tm?.livery.primaryColor ?? '#fff' }}
                            />
                            <span className="truncate font-semibold">
                              {drv?.shortName ?? liveCar?.shortName ?? '---'}
                            </span>
                          </div>
                          <div className="flex items-center gap-1 shrink-0 font-mono-tabular">
                            {row.elimTag ? (
                              <span className="text-[8px] font-black text-rose-400">
                                OUT {row.elimTag}
                              </span>
                            ) : (
                              <>
                                {onTrack && (
                                  <span className="w-1.5 h-1.5 rounded-full bg-sky-400 shrink-0" />
                                )}
                                <span
                                  className={`text-[9px] ${
                                    row.timeSec === null
                                      ? 'text-zinc-500'
                                      : row.inDropZone
                                        ? 'text-rose-300'
                                        : idx === 0 && qualiStage === 'FINISHED'
                                          ? 'text-violet-300 font-black'
                                          : 'text-emerald-300'
                                  }`}
                                >
                                  {row.timeSec !== null ? formatLapTime(row.timeSec) : '--:--.---'}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  });
                })()
              : liveCars.map((car, idx) => {
                  const prog = car.lap + car.trackProgress;
                  const gapSec =
                    typeof car.gapSeconds === 'number'
                      ? car.gapSeconds
                      : Math.max(0, (leaderProgress - prog) * BASE_LAP_SECONDS);
                  const gapLabel = car.retired
                    ? 'OUT'
                    : car.inPitLane
                      ? 'PIT'
                      : idx === 0
                        ? 'LEAD'
                        : `+${gapSec.toFixed(1)}`;
                  const isP1 = car.isPlayer && car.playerSlot === 1;
                  const isP2 = car.isPlayer && car.playerSlot === 2;
                  const isFollowedOpponent = !isP1 && !isP2 && followDriverId === car.driverId;

                  return (
                    <div
                      key={car.driverId}
                      onClick={() => {
                        if (isP1) {
                          setFollowDriverId(null);
                          setActiveFollowSlot(1);
                          setCameraMode('P1');
                        } else if (isP2) {
                          setFollowDriverId(null);
                          setActiveFollowSlot(2);
                          setCameraMode('P2');
                        } else {
                          setFollowDriverId(car.driverId);
                          setCameraMode('MEDIA');
                        }
                      }}
                      title={`Clicca per inquadrare ${car.shortName} (${car.driverName})`}
                      className={`h-[14px] py-0.5 px-1 rounded flex items-center justify-between text-[9.5px] leading-none cursor-pointer transition-colors shrink-0 ${
                        isFollowedOpponent
                          ? 'bg-amber-500/25 border border-amber-400/80 text-white font-bold'
                          : isP1
                            ? 'bg-orange-500/25 border border-orange-500/70 text-white font-bold'
                            : isP2
                              ? 'bg-sky-500/25 border border-sky-500/70 text-white font-bold'
                              : 'text-zinc-200 border border-transparent hover:bg-white/10'
                      }`}
                    >
                      <div className="flex items-center gap-1 min-w-0">
                        <span className="w-3.5 font-mono-tabular text-zinc-400 text-right text-[9px]">
                          {car.position}
                        </span>
                        <span
                          className="w-1 h-2 rounded-xs shrink-0"
                          style={{ backgroundColor: car.livery.primaryColor }}
                        />
                        <span className="truncate font-semibold">{car.shortName}</span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0 font-mono-tabular">
                        <span
                          className={`text-[8.5px] ${
                            car.retired
                              ? 'text-rose-400 font-bold'
                              : car.inPitLane
                                ? 'text-amber-400 font-bold'
                                : idx === 0
                                  ? 'text-emerald-400 font-semibold'
                                  : 'text-zinc-400'
                          }`}
                        >
                          {gapLabel}
                        </span>
                        <span
                          className="w-2.5 h-2.5 rounded-full text-[7px] font-black flex items-center justify-center text-zinc-950 shrink-0"
                          style={{ backgroundColor: getTireCompoundColor(car.compound) }}
                        >
                          {compoundShort(car.compound)}
                        </span>
                      </div>
                    </div>
                  );
                })}
          </div>
        )}
      </div>

      {/* BOTTOM PIT WALL: DRIVER 1 (LEFT) | SPEED & CAMERA (CENTER) | DRIVER 2 (RIGHT) */}
      <div className="absolute bottom-2.5 left-2.5 right-2.5 z-20 flex items-end justify-between gap-2 pointer-events-none">
        <div className="pointer-events-auto flex-1 min-w-0 max-w-[295px]">
          {renderDriverCard(1, p1Car, p1Panel, setP1Panel, false)}
        </div>

        {/* Center Playback Speed & Broadcast Camera Controls */}
        <div className="pointer-events-auto flex flex-col items-center gap-1 pb-0.5 shrink-0">
          {(() => {
            const customTarget = followDriverId
              ? liveCars.find((c) => c.driverId === followDriverId) ?? null
              : null;
            const currentFollowedCar =
              cameraMode === 'OVERVIEW' || cameraMode === 'PIT_ZOOM'
                ? null
                : customTarget ??
                  (cameraMode === 'P1'
                    ? p1Car
                    : cameraMode === 'P2'
                      ? p2Car
                      : activeFollowSlot === 2
                        ? p2Car
                        : p1Car);
            return currentFollowedCar ? (
              <div className="bg-[#0c0f14]/94 border border-white/15 rounded-lg px-2.5 py-0.5 flex items-center gap-1.5 text-[10px] shadow-md">
                <span
                  className="w-1.5 h-2.5 rounded-xs shrink-0"
                  style={{ backgroundColor: currentFollowedCar.livery.primaryColor }}
                />
                <span className="text-zinc-400">Inquadrato:</span>
                <span className="font-bold text-white">{currentFollowedCar.shortName}</span>
                <span className="font-mono-tabular text-amber-300 font-semibold">
                  P{currentFollowedCar.position}
                </span>
                {customTarget && (
                  <button
                    type="button"
                    onClick={() => setFollowDriverId(null)}
                    title="Torna alle nostre monoposto"
                    className="ml-0.5 text-zinc-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            ) : null;
          })()}

          <div className="bg-[#0c0f14]/94 border border-white/15 rounded-xl p-1 flex items-center gap-0.5 shadow-xl">
            <Camera className="w-3 h-3 text-zinc-400 ml-1 mr-0.5 shrink-0" />
            {(
              [
                { id: 'P1', label: 'P1' },
                { id: 'P2', label: 'P2' },
                { id: 'MEDIA', label: 'Media' },
                { id: 'OVERVIEW', label: 'Panoramica' },
                { id: 'PIT_ZOOM', label: 'Box' },
              ] as const
            ).map((cam) => {
              const isBtnActive =
                cameraMode === cam.id &&
                !(followDriverId && (cam.id === 'P1' || cam.id === 'P2'));
              return (
                <button
                  key={cam.id}
                  onClick={() => {
                    setFollowDriverId(null);
                    if (cam.id === 'P1') setActiveFollowSlot(1);
                    else if (cam.id === 'P2') setActiveFollowSlot(2);
                    setCameraMode(cam.id);
                  }}
                  className={`px-1.5 py-1 rounded-lg text-[10px] font-semibold cursor-pointer whitespace-nowrap ${
                    isBtnActive
                      ? 'bg-rose-600 text-white'
                      : 'text-zinc-300 hover:text-white'
                  }`}
                >
                  {cam.label}
                </button>
              );
            })}
          </div>

          <div className="bg-[#0c0f14]/94 border border-white/15 rounded-xl p-1 flex items-center gap-0.5 shadow-xl">
            {([0, 1, 2, 4, 12] as RaceSpeed[]).map((sp) => (
              <button
                key={sp}
                onClick={() => setRaceSpeed(sp)}
                className={`px-2 py-1 rounded-lg text-[10px] font-mono-tabular font-black cursor-pointer ${
                  raceSpeed === sp
                    ? 'bg-emerald-600 text-white'
                    : 'text-zinc-300 hover:text-white'
                }`}
              >
                {sp === 0 ? (
                  <Pause className="w-3.5 h-3.5" />
                ) : sp === 1 ? (
                  <span className="flex items-center gap-0.5">
                    <Play className="w-2.5 h-2.5" />×1
                  </span>
                ) : (
                  `×${sp}`
                )}
              </button>
            ))}
          </div>
        </div>

        <div className="pointer-events-auto flex-1 min-w-0 max-w-[295px] flex justify-end">
          {renderDriverCard(2, p2Car, p2Panel, setP2Panel, true)}
        </div>
      </div>

      {/* PRE-SESSION CHOICE MODAL (Practice & Qualifying: ENTRA IN PISTA 3D vs SIMULA SESSIONE) */}
      {sessionChoice && (
        <div className="fixed inset-0 z-50 bg-slate-950/92 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl bg-[#0d1118] border border-white/15 shadow-2xl p-6 flex flex-col gap-5 text-center">
            <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-[0.2em] text-rose-400">
              <span>{sessionChoice === 'PRACTICE' ? '1. Prove Libere' : '2. Qualifiche Ufficiali'}</span>
              <button
                onClick={onAbortToHQ}
                className="text-zinc-400 hover:text-white tracking-normal normal-case font-semibold cursor-pointer"
              >
                Torna in Sede
              </button>
            </div>

            <div>
              <h2 className="font-display text-3xl font-black text-white leading-tight">
                {circuit.name}
              </h2>
              <div className="text-xs text-zinc-400 mt-1 flex items-center justify-center gap-2">
                <span>{circuit.country}</span>
                <span>·</span>
                <span>{circuit.laps} Giri</span>
                <span>·</span>
                <span>{weatherLabel(currentWeather)}</span>
              </div>
            </div>

            <svg
              viewBox={`0 0 ${minimapData.size} ${minimapData.size}`}
              className="w-36 h-28 mx-auto rounded-xl bg-zinc-950/90 border border-white/10 p-2"
            >
              <path
                d={minimapData.pathD}
                fill="none"
                stroke="#3f3f46"
                strokeWidth={6}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              <path
                d={minimapData.pathD}
                fill="none"
                stroke="#f43f5e"
                strokeWidth={2.2}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              <circle cx={minimapData.sfPt.x} cy={minimapData.sfPt.y} r={3.5} fill="#ffffff" />
            </svg>

            <div className="text-xs text-zinc-300">
              {sessionChoice === 'PRACTICE'
                ? 'Scegli se entrare subito ai box in 3D per regolare gli assetti (30:00) oppure simulare le Prove Libere.'
                : 'Scegli se disputare in 3D le 3 manche ufficiali (Q1 18:00 · Q2 15:00 · Q3 12:00) oppure simulare subito la griglia.'}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                onClick={() => {
                  if (sessionChoice === 'PRACTICE') {
                    resetCarsForTrackSession(qualiCompound, 'PRACTICE');
                  } else {
                    resetQualifyingToQ1(false);
                  }
                  setRaceSpeed(1);
                  setCameraMode('MEDIA');
                  setActiveFollowSlot(1);
                  setSessionChoice(null);
                }}
                className="py-3.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-display font-black text-sm tracking-wide cursor-pointer flex items-center justify-center gap-2 shadow-lg"
              >
                <Play className="w-4 h-4 fill-current" />
                ENTRA IN PISTA (3D)
              </button>
              <button
                onClick={() => {
                  if (sessionChoice === 'PRACTICE') {
                    simulatePractice();
                    if (isReverseGridFormat) {
                      startRace3D();
                      return;
                    }
                    resetQualifyingToQ1(true);
                    setPhase('QUALIFYING');
                    setSessionChoice('QUALIFYING');
                  } else {
                    simulateFullQualifying();
                    setSessionChoice(null);
                  }
                }}
                className="py-3.5 px-4 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-display font-black text-sm tracking-wide cursor-pointer flex items-center justify-center gap-2 shadow-lg"
              >
                <Sparkles className="w-4 h-4" />
                {sessionChoice === 'PRACTICE' && isReverseGridFormat
                  ? 'SIMULA LIBERE → GRIGLIA'
                  : 'SIMULA SESSIONE'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PRE-RACE GRID STRATEGY BRIEFING (Mobile Landscape 3-Column Zero-Scroll Layout) */}
      {phase === 'RACE_3D' && raceBriefingOpen && (
        <div className="fixed inset-0 z-50 bg-[#0a0e15] flex flex-col p-1.5 overflow-hidden">
          {(() => {
            const startWeather = weekend.forecast[0];
            const startWaterPct = weatherWaterPct(startWeather);
            const startGripPct = weatherGripPct(startWeather, 1, circuit.laps);
            const recComp =
              startWeather === WeatherCondition.HEAVY_RAIN
                ? TireCompound.WET
                : startWeather === WeatherCondition.LIGHT_RAIN
                  ? TireCompound.INTERMEDIATE
                  : TireCompound.SOFT;

            const renderDriverBriefingCard = (
              slot: 1 | 2,
              driver: typeof starter1,
              car: RaceCarTelemetry | undefined,
              strat: PreRaceDriverStrategy,
              setStrat: React.Dispatch<React.SetStateAction<PreRaceDriverStrategy>>,
              knowledgePct: number
            ) => {
              const gridPos = car?.position ?? (slot === 1 ? 10 : 12);
              const effectiveFuelLaps = !refuelingAllowed
                ? maxFuelLaps
                : Math.min(strat.fuelLaps, maxFuelLaps);
              const fuelDelta = (effectiveFuelLaps - 18) * 0.0225;
              const isRainStart =
                startWeather === WeatherCondition.LIGHT_RAIN ||
                startWeather === WeatherCondition.HEAVY_RAIN;
              const compMismatch =
                (isRainStart &&
                  strat.compound !== TireCompound.INTERMEDIATE &&
                  strat.compound !== TireCompound.WET) ||
                (!isRainStart &&
                  (strat.compound === TireCompound.INTERMEDIATE ||
                    strat.compound === TireCompound.WET));

              return (
                <div
                  className={`col-span-5 rounded-xl bg-[#0e131b] border p-1.5 flex flex-col justify-between gap-1.5 min-h-0 overflow-y-auto panel-scroll ${
                    slot === 1 ? 'border-orange-500/40' : 'border-sky-500/40'
                  }`}
                >
                  {/* Driver Header */}
                  <div className="flex items-center justify-between gap-1.5 pb-1 border-b border-white/10 shrink-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className={`px-1.5 py-0.5 rounded text-[9px] font-black tracking-wider ${
                          slot === 1
                            ? 'bg-orange-500 text-zinc-950'
                            : 'bg-sky-500 text-zinc-950'
                        }`}
                      >
                        P{slot} · {driver.shortName}
                      </span>
                      <div className="min-w-0">
                        <div className="text-[10.5px] font-bold text-white truncate leading-tight">
                          {driver.name}
                        </div>
                        <div className="text-[9px] text-zinc-400 leading-none mt-0.5">
                          Gr. <span className="text-white font-bold">P{gridPos}</span> · Ass.{' '}
                          <span className="text-emerald-400 font-bold">{knowledgePct}%</span>
                        </div>
                      </div>
                    </div>
                    <span
                      className="w-1.5 h-5 rounded-xs shrink-0"
                      style={{ backgroundColor: playerTeam.livery.primaryColor }}
                    />
                  </div>

                  {/* 1. Mescola Gomme di Partenza */}
                  <div className="space-y-1 shrink-0">
                    <div className="flex items-center justify-between text-[9px]">
                      <span className="font-bold uppercase tracking-wider text-zinc-300 flex items-center gap-1">
                        Mescola Gomme di Partenza
                        {car?.qualifyingStartLockedCompound && (
                          <span className="px-1 py-0 rounded bg-amber-500/20 border border-amber-400/50 text-amber-300 text-[7.5px] font-bold">
                            Blocco Top 10 Q
                          </span>
                        )}
                      </span>
                      {compMismatch && (
                        <span className="text-[8.5px] font-semibold text-amber-400 flex items-center gap-0.5">
                          <AlertTriangle className="w-2.5 h-2.5" />
                          Meteo
                        </span>
                      )}
                    </div>
                    {tierRegs.tireRule === 'MANDATORY_TWO_DRY' && !isRainStart && (
                      <div className="text-[7.5px] text-sky-300 bg-sky-950/60 border border-sky-500/35 rounded px-1.5 py-0.5">
                        GMA: Obbligo 2 mescole dry diverse (+20s penalità)
                      </div>
                    )}
                    <div className="grid grid-cols-5 gap-1">
                      {(
                        [
                          TireCompound.SOFT,
                          TireCompound.MEDIUM,
                          TireCompound.HARD,
                          TireCompound.INTERMEDIATE,
                          TireCompound.WET,
                        ] as TireCompound[]
                      ).map((comp) => {
                        const remSets = getRemainingTireSets(slot, comp);
                        const est = estimateCompoundStintRange(comp, startWeather);
                        const lockedByRule =
                          Boolean(car?.qualifyingStartLockedCompound) &&
                          comp !== car?.qualifyingStartLockedCompound;
                        const selected = (car?.qualifyingStartLockedCompound ?? strat.compound) === comp;
                        const depleted = remSets <= 0;
                        return (
                          <button
                            key={comp}
                            type="button"
                            disabled={lockedByRule}
                            onClick={() => setStrat((prev) => ({ ...prev, compound: comp }))}
                            className={`rounded-lg border px-1 py-1 flex flex-col items-center gap-0.5 transition-all ${
                              lockedByRule
                                ? 'opacity-30 cursor-not-allowed bg-zinc-950 border-white/5 text-zinc-600'
                                : selected
                                  ? 'bg-white/15 border-rose-500 ring-1 ring-rose-500 text-white cursor-pointer'
                                  : depleted
                                    ? 'bg-zinc-900/50 border-white/5 text-zinc-500 hover:border-white/20 cursor-pointer'
                                    : 'bg-zinc-900/90 border-white/10 text-zinc-200 hover:border-white/30 cursor-pointer'
                            }`}
                          >
                            <span
                              className="w-3.5 h-3.5 rounded-full text-[8px] font-black flex items-center justify-center text-zinc-950"
                              style={{ backgroundColor: getTireCompoundColor(comp) }}
                            >
                              {compoundShort(comp)}
                            </span>
                            <span className="text-[9px] font-bold leading-none">
                              {compoundLabel(comp)}
                            </span>
                            <span
                              className={`text-[8px] font-mono-tabular leading-none ${
                                remSets > 0 ? 'text-emerald-400' : 'text-amber-400'
                              }`}
                            >
                              {remSets > 0 ? `${remSets}t` : 'Usato'}
                            </span>
                            <span className="text-[7.5px] font-mono-tabular text-zinc-400 leading-none">
                              ~{est.min}-{est.max}g
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* 2. Carburante Imbarcato alla Partenza (regolato GMA: 100% / 80% / 50%) */}
                  <div className="rounded-lg bg-zinc-900/80 border border-white/10 p-1.5 space-y-1 shrink-0">
                    <div className="flex items-center justify-between text-[9px]">
                      <span className="font-bold text-zinc-200 flex items-center gap-1">
                        <Fuel className="w-3 h-3 text-amber-400" />
                        Carburante · Max {maxFuelLaps}g
                      </span>
                      <div className="flex items-center gap-1.5 font-mono-tabular text-[9px]">
                        <span className="font-bold text-white">{effectiveFuelLaps}g</span>
                        <span
                          className={`px-1 py-0 rounded font-bold ${
                            fuelDelta < -0.05
                              ? 'bg-emerald-950/90 text-emerald-300 border border-emerald-500/40'
                              : 'bg-zinc-800 text-zinc-300 border border-white/10'
                          }`}
                        >
                          {fuelDelta === 0 ? '0.00s' : `${fuelDelta.toFixed(2)}s`}
                        </span>
                      </div>
                    </div>

                    <input
                      type="range"
                      min={Math.min(4, maxFuelLaps)}
                      max={maxFuelLaps}
                      step={1}
                      disabled={!refuelingAllowed}
                      value={effectiveFuelLaps}
                      onChange={(e) => {
                        if (!refuelingAllowed) return;
                        setStrat((prev) => ({
                          ...prev,
                          fuelLaps: Math.min(maxFuelLaps, Number(e.target.value)),
                        }));
                      }}
                      className="w-full accent-amber-400 h-1.5 cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed"
                    />

                    <div className="flex items-center justify-between gap-1">
                      <div className="flex items-center gap-1">
                        {quickFuelOptions.map((val) => {
                          const lockedFuelBtn = !refuelingAllowed && val !== maxFuelLaps;
                          return (
                            <button
                              key={val}
                              type="button"
                              disabled={lockedFuelBtn}
                              onClick={() => {
                                if (!refuelingAllowed) return;
                                setStrat((prev) => ({ ...prev, fuelLaps: val }));
                              }}
                              className={`px-1.5 py-0.5 rounded text-[8.5px] font-mono-tabular font-bold border ${
                                lockedFuelBtn
                                  ? 'opacity-35 cursor-not-allowed bg-zinc-950 border-white/5 text-zinc-600'
                                  : effectiveFuelLaps === val
                                    ? 'bg-amber-500 border-amber-300 text-zinc-950 cursor-pointer'
                                    : 'bg-zinc-950 border-white/10 text-zinc-300 hover:bg-zinc-800 cursor-pointer'
                              }`}
                            >
                              {val}g
                            </button>
                          );
                        })}
                      </div>
                      <span className="text-[8px] text-zinc-400 truncate">
                        {tierRegs.fuelRule === 'TANK_50'
                          ? 'GMA 50% · Box ON'
                          : tierRegs.fuelRule === 'TANK_80'
                            ? 'GMA 80% · Box ON'
                            : 'Vietato · 100% Bloccato'}
                      </span>
                    </div>
                  </div>

                  {/* 3. Stile di Guida & Mappatura Motore di Partenza */}
                  <div className="grid grid-cols-2 gap-1.5 shrink-0">
                    <div className="space-y-0.5">
                      <div className="text-[8.5px] font-bold uppercase tracking-wider text-zinc-400">
                        Stile Guida al Via
                      </div>
                      <div className="grid grid-cols-2 gap-1">
                        {(
                          [
                            { id: 'ATTACCO', label: 'Attacco', active: 'bg-rose-600 border-rose-400 text-white' },
                            { id: 'SPINGI', label: 'Spingi', active: 'bg-orange-600 border-orange-400 text-white' },
                            { id: 'NEUTRO', label: 'Neutro', active: 'bg-amber-600 border-amber-400 text-white' },
                            { id: 'CONSERVATIVO', label: 'Conserv.', active: 'bg-sky-600 border-sky-400 text-white' },
                          ] as const
                        ).map((pm) => (
                          <button
                            key={pm.id}
                            type="button"
                            onClick={() => setStrat((prev) => ({ ...prev, paceMode: pm.id }))}
                            className={`py-1 px-1 rounded text-[9px] font-bold border cursor-pointer ${
                              strat.paceMode === pm.id
                                ? pm.active
                                : 'bg-zinc-900 border-white/10 text-zinc-300 hover:bg-zinc-800'
                            }`}
                          >
                            {pm.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-0.5">
                      <div className="text-[8.5px] font-bold uppercase tracking-wider text-zinc-400 flex items-center gap-0.5">
                        <Gauge className="w-2.5 h-2.5 text-zinc-400" />
                        Mappatura Motore
                      </div>
                      <div className="grid grid-cols-3 gap-1">
                        {(
                          [
                            { id: 'SORPASSO', label: 'Sorp.', active: 'bg-rose-600 border-rose-400 text-white' },
                            { id: 'NORMALE', label: 'Norm.', active: 'bg-emerald-600 border-emerald-400 text-white' },
                            { id: 'RISPARMIO', label: 'Rispar.', active: 'bg-sky-600 border-sky-400 text-white' },
                          ] as const
                        ).map((em) => (
                          <button
                            key={em.id}
                            type="button"
                            onClick={() => setStrat((prev) => ({ ...prev, engineMode: em.id }))}
                            className={`py-1 px-0.5 rounded text-[9px] font-bold border text-center cursor-pointer ${
                              strat.engineMode === em.id
                                ? em.active
                                : 'bg-zinc-900 border-white/10 text-zinc-300 hover:bg-zinc-800'
                            }`}
                          >
                            {em.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              );
            };

            return (
              <div className="w-full h-full flex flex-col justify-between gap-1.5 overflow-hidden">
                {/* Header Top Bar (h-8 px-2.5 py-0.5 text-[10px]) */}
                <header className="h-8 max-h-[32px] px-2.5 py-0.5 bg-zinc-950/95 border border-white/15 rounded-xl flex items-center justify-between gap-2 shrink-0 select-none">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-[9.5px] font-bold uppercase tracking-wider text-rose-400 shrink-0">
                      Briefing Griglia
                    </span>
                    <span className="text-zinc-600">·</span>
                    <h1 className="font-display text-xs font-bold text-white truncate">
                      GP {circuit.name} ({circuit.laps}g)
                    </h1>
                    {isReverseGridFormat && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/50 text-amber-300 text-[8.5px] font-bold shrink-0">
                        {getGridFormatLabel(tierRegs.gridFormat)}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={onAbortToHQ}
                      className="px-2 py-0.5 rounded bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-[9px] font-semibold text-zinc-300 cursor-pointer"
                    >
                      Sede
                    </button>
                    <button
                      type="button"
                      onClick={confirmPreRaceStrategy}
                      className="px-3 py-1 rounded bg-gradient-to-r from-emerald-600 to-amber-600 hover:from-emerald-500 hover:to-amber-500 text-zinc-950 font-display font-black text-[10px] tracking-wide cursor-pointer flex items-center gap-1 shadow-sm"
                    >
                      <Flag className="w-3 h-3" />
                      🏁 VAI IN GRIGLIA
                    </button>
                  </div>
                </header>

                {/* Main 3-Column Strategy Grid (grid-cols-12 fixed, zero scroll) */}
                <div className="flex-1 min-h-0 grid grid-cols-12 gap-1.5 overflow-hidden">
                  {renderDriverBriefingCard(
                    1,
                    starter1,
                    p1Car,
                    preRaceStrat1,
                    setPreRaceStrat1,
                    weekend.driver1Knowledge
                  )}

                  {/* Center Weather & Asphalt Grip Panel (col-span-2) */}
                  <div className="col-span-2 rounded-xl bg-[#0e131b] border border-white/10 p-1.5 flex flex-col justify-between gap-1.5 min-h-0 overflow-y-auto panel-scroll">
                    <div className="space-y-1.5">
                      <div className="text-[9px] font-bold uppercase tracking-wider text-sky-400 flex items-center gap-1">
                        <Droplets className="w-3 h-3" />
                        Meteo & Grip
                      </div>

                      {/* Start Grip & Water */}
                      <div className="rounded-lg bg-zinc-900/90 border border-white/10 p-1.5 space-y-1">
                        <div className="flex items-center justify-between text-[9px]">
                          <span className="text-zinc-300 font-semibold truncate">
                            {startWeather === WeatherCondition.LIGHT_RAIN ||
                            startWeather === WeatherCondition.HEAVY_RAIN ? (
                              <CloudRain className="w-3 h-3 text-sky-400 inline mr-1" />
                            ) : (
                              <Sun className="w-3 h-3 text-amber-400 inline mr-1" />
                            )}
                            {weatherLabel(startWeather)}
                          </span>
                        </div>

                        <div className="space-y-0.5">
                          <div className="flex justify-between text-[8px] font-mono-tabular">
                            <span className="text-zinc-400">Grip</span>
                            <span className="text-emerald-400 font-bold">{startGripPct}%</span>
                          </div>
                          <div className="h-1 rounded-full bg-zinc-800 overflow-hidden">
                            <div
                              className="h-full bg-emerald-500"
                              style={{ width: `${startGripPct}%` }}
                            />
                          </div>
                        </div>

                        <div className="space-y-0.5">
                          <div className="flex justify-between text-[8px] font-mono-tabular">
                            <span className="text-zinc-400">Acqua</span>
                            <span className="text-sky-400 font-bold">{startWaterPct}%</span>
                          </div>
                          <div className="h-1 rounded-full bg-zinc-800 overflow-hidden">
                            <div
                              className="h-full bg-sky-500"
                              style={{ width: `${startWaterPct}%` }}
                            />
                          </div>
                        </div>
                      </div>

                      {/* 4-Phase Forecast */}
                      <div className="space-y-1">
                        <div className="text-[8.5px] font-bold uppercase tracking-wider text-zinc-400">
                          Previsioni
                        </div>
                        <div className="space-y-1">
                          {weekend.forecast.map((w, idx) => {
                            const lapMark =
                              idx === 0
                                ? 'G1'
                                : idx === 3
                                  ? `G${circuit.laps}`
                                  : `G${Math.max(2, Math.round((circuit.laps * idx) / 3))}`;
                            return (
                              <div
                                key={idx}
                                className="rounded bg-zinc-900/75 border border-white/10 px-1.5 py-1 flex items-center justify-between gap-1 text-[8.5px]"
                              >
                                <span className="font-mono-tabular text-zinc-400 shrink-0">
                                  {lapMark}
                                </span>
                                <span className="font-semibold text-zinc-100 truncate">
                                  {weatherLabel(w)}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    {/* Circuit Key Stats */}
                    <div className="rounded-lg bg-zinc-900/70 border border-white/10 p-1.5 grid grid-cols-2 gap-1 text-[8px] font-mono-tabular">
                      <div className="flex justify-between">
                        <span className="text-zinc-400">Usura</span>
                        <span className="font-bold text-zinc-200">{circuit.keyStats.usuraGomme}/5</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-zinc-400">Mot</span>
                        <span className="font-bold text-zinc-200">{circuit.keyStats.motore}/5</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-zinc-400">Aero</span>
                        <span className="font-bold text-zinc-200">{circuit.keyStats.aerodinamica}/5</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-zinc-400">Freni</span>
                        <span className="font-bold text-zinc-200">{circuit.keyStats.freni}/5</span>
                      </div>
                    </div>

                    {/* Central Green/Orange Action Button */}
                    <button
                      type="button"
                      onClick={confirmPreRaceStrategy}
                      className="w-full py-1.5 px-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-display font-black text-[10px] tracking-wide cursor-pointer flex items-center justify-center gap-1 shadow-sm shrink-0"
                    >
                      <Flag className="w-3 h-3" />
                      🏁 AVVIA GARA
                    </button>
                  </div>

                  {renderDriverBriefingCard(
                    2,
                    starter2,
                    p2Car,
                    preRaceStrat2,
                    setPreRaceStrat2,
                    weekend.driver2Knowledge
                  )}
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* FULLSCREEN ASSETTO MODAL (fixed inset-0 z-50 bg-slate-950/95 backdrop-blur-md) */}
      {setupModalSlot !== null &&
        (() => {
          const activeSlot = setupModalSlot;
          const activeDriver = activeSlot === 1 ? starter1 : starter2;
          const activeCar = activeSlot === 1 ? p1Car : p2Car;
          const setup = activeSlot === 1 ? weekend.driver1Setup : weekend.driver2Setup;
          const ideal = activeSlot === 1 ? weekend.driver1Ideal : weekend.driver2Ideal;
          const feeling = activeSlot === 1 ? weekend.driver1Knowledge : weekend.driver2Knowledge;
          const feedback = activeSlot === 1 ? weekend.driver1FeedbackText : weekend.driver2FeedbackText;
          const overallSmiley = getSetupSmiley(feeling);
          const aeroPct = getParamFeelingPct(setup.downforce, ideal.downforce);
          const suspPct = getParamFeelingPct(setup.suspension, ideal.suspension);
          const gearPct = getParamFeelingPct(setup.gearRatio, ideal.gearRatio);
          const aeroSm = getSetupSmiley(aeroPct);
          const suspSm = getSetupSmiley(suspPct);
          const gearSm = getSetupSmiley(gearPct);
          const inBoxNow = Boolean(activeCar?.inPitLane && activeCar.pitPhase === 'STOPPED');

          return (
            <div className="fixed inset-0 z-50 bg-slate-950/95 backdrop-blur-md flex flex-col p-4 sm:p-6 overflow-y-auto">
              <div className="w-full max-w-3xl mx-auto flex-1 flex flex-col justify-between gap-4">
                {/* Header: Title + Pilota 1 / Pilota 2 Quick Selector + Red Close Button */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-widest text-rose-400">
                      Box & Telemetria Assetto · {circuit.name}
                    </div>
                    <h2 className="font-display text-2xl font-black text-white leading-tight">
                      {activeDriver.name}
                    </h2>
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="bg-zinc-900 border border-white/15 rounded-xl p-1 flex items-center gap-1">
                      <button
                        onClick={() => {
                          setSetupModalSlot(1);
                          setActiveFollowSlot(1);
                        }}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                          activeSlot === 1
                            ? 'bg-orange-500 text-zinc-950'
                            : 'text-zinc-300 hover:text-white'
                        }`}
                      >
                        Pilota 1 · {starter1.shortName}
                      </button>
                      <button
                        onClick={() => {
                          setSetupModalSlot(2);
                          setActiveFollowSlot(2);
                        }}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                          activeSlot === 2
                            ? 'bg-sky-500 text-zinc-950'
                            : 'text-zinc-300 hover:text-white'
                        }`}
                      >
                        Pilota 2 · {starter2.shortName}
                      </button>
                    </div>

                    <button
                      onClick={() => setSetupModalSlot(null)}
                      aria-label="Chiudi pannello assetto"
                      className="w-10 h-10 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-black text-lg flex items-center justify-center cursor-pointer shadow-lg shrink-0"
                    >
                      ✕
                    </button>
                  </div>
                </div>

                {/* Overall Feeling Card */}
                <div
                  className={`rounded-2xl border px-5 py-3.5 flex items-center justify-between gap-4 ${overallSmiley.badgeClass}`}
                >
                  <div className="flex items-center gap-3">
                    <SmileyIcon icon={overallSmiley.icon} className="w-10 h-10 shrink-0" />
                    <div>
                      <div className="font-display text-xl font-black leading-tight">
                        {overallSmiley.label}
                      </div>
                      <div className="text-xs opacity-85">
                        Feeling complessivo monoposto · Target ottimale 93–100%
                      </div>
                    </div>
                  </div>
                  <div className="font-display text-4xl font-black font-mono-tabular leading-none">
                    {feeling}%
                  </div>
                </div>

                {/* 3 Full-Width Sliders (Zero Clipping) */}
                <div className="space-y-4 bg-zinc-900/75 border border-white/10 rounded-2xl p-4 sm:p-5">
                  {(
                    [
                      {
                        field: 'downforce' as const,
                        label: 'Aerodinamica',
                        left: 'Velocità massima',
                        right: 'Carico in curva',
                        val: setup.downforce,
                        sm: aeroSm,
                      },
                      {
                        field: 'suspension' as const,
                        label: 'Sospensioni',
                        left: 'Morbide (cordoli)',
                        right: 'Rigide (reattive)',
                        val: setup.suspension,
                        sm: suspSm,
                      },
                      {
                        field: 'gearRatio' as const,
                        label: 'Rapporti Cambio',
                        left: 'Accelerazione',
                        right: 'Allungo massimo',
                        val: setup.gearRatio,
                        sm: gearSm,
                      },
                    ] as const
                  ).map((row) => (
                    <div key={row.field} className="space-y-1.5">
                      <div className="flex items-center justify-between text-sm">
                        <span className="font-bold text-white flex items-center gap-2">
                          <SmileyIcon icon={row.sm.icon} className={`w-5 h-5 ${row.sm.textClass}`} />
                          <span>{row.label}</span>
                          <span className={`text-[11px] font-semibold ${row.sm.textClass}`}>
                            ({row.sm.label})
                          </span>
                        </span>
                        <span className={`font-mono-tabular font-black text-base ${row.sm.textClass}`}>
                          {row.val}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={5}
                        max={95}
                        value={row.val}
                        onChange={(e) => updateSetupSlider(activeSlot, row.field, Number(e.target.value))}
                        className="w-full accent-rose-500 h-2.5 cursor-pointer"
                      />
                      <div className="flex justify-between text-[11px] text-zinc-400">
                        <span>{row.left}</span>
                        <span>{row.right}</span>
                      </div>
                    </div>
                  ))}
                </div>

                {/* 5-Smiley Color Legend */}
                <div className="grid grid-cols-5 gap-2 text-center text-[11px]">
                  <div className="rounded-xl bg-pink-950/60 border border-pink-500/40 text-pink-300 py-2 px-1 flex flex-col items-center gap-0.5">
                    <Frown className="w-4 h-4" />
                    <span className="font-bold">&lt;45%</span>
                    <span className="text-[10px] opacity-85">Rosa</span>
                  </div>
                  <div className="rounded-xl bg-amber-950/60 border border-amber-500/40 text-amber-300 py-2 px-1 flex flex-col items-center gap-0.5">
                    <Meh className="w-4 h-4" />
                    <span className="font-bold">45-64%</span>
                    <span className="text-[10px] opacity-85">Gialla</span>
                  </div>
                  <div className="rounded-xl bg-lime-950/60 border border-lime-500/40 text-lime-300 py-2 px-1 flex flex-col items-center gap-0.5">
                    <Smile className="w-4 h-4" />
                    <span className="font-bold">65-79%</span>
                    <span className="text-[10px] opacity-85">Verde Chiara</span>
                  </div>
                  <div className="rounded-xl bg-emerald-950/60 border border-emerald-500/40 text-emerald-300 py-2 px-1 flex flex-col items-center gap-0.5">
                    <Smile className="w-4 h-4" />
                    <span className="font-bold">80-92%</span>
                    <span className="text-[10px] opacity-85">Verde Scura</span>
                  </div>
                  <div className="rounded-xl bg-violet-950/75 border border-violet-400/60 text-violet-200 py-2 px-1 flex flex-col items-center gap-0.5">
                    <Laugh className="w-4 h-4" />
                    <span className="font-bold">93+%</span>
                    <span className="text-[10px] opacity-90">Viola</span>
                  </div>
                </div>

                {/* Pilot Textual Feedback */}
                <div className="bg-zinc-900/90 border border-white/10 rounded-2xl px-4 py-3 text-sm text-zinc-200">
                  <span className="text-zinc-400 font-bold">Feedback Pilota: </span>
                  {feedback}
                </div>

                {/* Footer Actions */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/10">
                  <button
                    disabled={Boolean(activeCar?.eliminatedInStage)}
                    onClick={() => {
                      if (inBoxNow) {
                        sendCarOutFromBox(activeSlot);
                      } else {
                        callCarToBoxImmediate(activeSlot);
                      }
                    }}
                    className={`px-4 py-2.5 rounded-xl text-xs font-bold border cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                      inBoxNow
                        ? 'bg-zinc-800 border-amber-500/60 text-amber-300'
                        : 'bg-zinc-900 border-white/15 text-zinc-200 hover:bg-zinc-800'
                    }`}
                  >
                    {activeCar?.eliminatedInStage
                      ? `Eliminato in ${activeCar.eliminatedInStage}`
                      : inBoxNow
                        ? 'Stato: Fermo ai Box'
                        : 'Richiama ai Box'}
                  </button>

                  <div className="flex items-center gap-2.5">
                    <button
                      onClick={() => runPracticeStint()}
                      className="px-4 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-white/15 text-white text-xs font-bold cursor-pointer"
                    >
                      Aggiorna Feedback
                    </button>
                    <button
                      disabled={
                        Boolean(activeCar?.eliminatedInStage) ||
                        (phase === 'QUALIFYING' && qualiStage === 'FINISHED')
                      }
                      onClick={() => {
                        runPracticeStint();
                        sendCarOutFromBox(activeSlot);
                        setActiveFollowSlot(activeSlot);
                        setCameraMode(activeSlot === 1 ? 'P1' : 'P2');
                        setSetupModalSlot(null);
                      }}
                      className="px-6 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:bg-zinc-700 disabled:text-zinc-400 disabled:cursor-not-allowed text-white font-display font-black text-sm tracking-wide cursor-pointer flex items-center gap-2 shadow-lg"
                    >
                      <Play className="w-4 h-4 fill-current" />
                      {activeCar?.eliminatedInStage
                        ? `OUT ${activeCar.eliminatedInStage}`
                        : 'MANDA IN PISTA'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          );
        })()}
    </div>
  );
}
