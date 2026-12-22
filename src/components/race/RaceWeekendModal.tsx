import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  CloudRain,
  Droplets,
  Flag,
  Frown,
  Fuel,
  Gauge,
  Laugh,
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
  calculateSetupFeeling,
  createRaceWeekendSetup,
  formatLapTime,
  generateSetupFeedback,
  getBuildingLevel,
  getCurrentCircuit,
  getPartLabel,
  getPlayerDrivers,
  getPlayerTeam,
  isGmaRuleActive,
  POINTS_TABLE,
  simulateQualifyingGrid,
} from '../../utils/careerEngine';
import {
  BASE_LAP_SECONDS,
  createInitialRaceCars,
  estimateFuelTelemetry,
  estimateTireLifeTelemetry,
  RaceSimulationContext,
} from '../../utils/raceSimulation';
import { getTireCompoundColor } from '../../utils/liveryTexture';
import { getGlbTrackForCircuit } from '../../data/glbTracks';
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

interface RaceWeekendModalProps {
  career: CareerState;
  onCompleteRace: (results: RaceCarTelemetry[]) => void;
  onAbortToHQ: () => void;
}

type Phase = 'PRACTICE' | 'QUALIFYING' | 'RACE_3D' | 'PODIUM';
type DriverPanelTab = 'BOX' | 'CONDITION' | 'STRATEGY' | 'SETUP' | null;
type RaceSpeed = 0 | 1 | 2 | 4 | 12;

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
}: RaceWeekendModalProps) {
  const playerTeam = getPlayerTeam(career);
  const circuit = getCurrentCircuit(career);
  const { starter1, starter2 } = getPlayerDrivers(career);
  const simBonus = (getBuildingLevel(career, 'simulatore') - 1) * 2;
  const refuelingAllowed = isGmaRuleActive(career, 'REFUELING_ALLOWED');

  const [phase, setPhase] = useState<Phase>('PRACTICE');
  const [weekend, setWeekend] = useState<RaceWeekendSetupState>(() =>
    createRaceWeekendSetup(career)
  );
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
    // Spread cars smoothly around the circuit for immediate live Practice lapping
    carsRef.current = baseCars.map((c, idx) => ({
      ...c,
      trackProgress: (idx * 0.048) % 1,
      smoothLateral: 0,
      currentSpeed: 0,
      speedKmh: 220,
      lap: 1,
    }));
  }

  const safetyCarProgressRef = useRef<number>(0.15);
  const simCtxRef = useRef<RaceSimulationContext>({
    scLapsRemaining: 0,
    scEventsCount: 0,
    crashesCount: 0,
    raceTimeSec: 0,
  });
  const [hudTick, setHudTick] = useState(0);
  const [raceSpeed, setRaceSpeed] = useState<RaceSpeed>(1);
  const [cameraMode, setCameraMode] = useState<BroadcastCameraMode>('P1');
  const [activeFollowSlot, setActiveFollowSlot] = useState<1 | 2>(1);
  const [isCircuitReady, setIsCircuitReady] = useState(false);
  const [currentWeather, setCurrentWeather] = useState<WeatherCondition>(weekend.forecast[0]);
  const [safetyCarLaps, setSafetyCarLaps] = useState(0);
  const [leaderLap, setLeaderLap] = useState(1);
  const [raceTimeSec, setRaceTimeSec] = useState(0);
  const [finalResults, setFinalResults] = useState<RaceCarTelemetry[]>([]);
  const [p1Panel, setP1Panel] = useState<DriverPanelTab>(null);
  const [p2Panel, setP2Panel] = useState<DriverPanelTab>(null);
  const [startLights, setStartLights] = useState<{ lit: number; started: boolean }>({
    lit: 0,
    started: false,
  });

  // Real GLB track mapping, local Cache API download progress, and device RAM quality selector
  const glbTrack = useMemo(
    () =>
      getGlbTrackForCircuit(
        circuit,
        career.currentRoundIndex,
        career.season,
        playerTeam.tier
      ),
    [circuit, career.currentRoundIndex, career.season, playerTeam.tier]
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

  const runQualifying = () => {
    setWeekend((prev) => simulateQualifyingGrid(career, prev));
  };

  const resetCarsForTrackSession = (compound: TireCompound) => {
    const baseCars = createInitialRaceCars(career, weekend, compound);
    carsRef.current = baseCars.map((c, idx) => ({
      ...c,
      trackProgress: (idx * 0.048) % 1,
      smoothLateral: 0,
      currentSpeed: 0,
      speedKmh: 220,
      lap: 1,
    }));
    setHudTick((t) => t + 1);
  };

  const enterQualifying = () => {
    runPracticeStint();
    runQualifying();
    resetCarsForTrackSession(qualiCompound);
    setP1Panel(null);
    setP2Panel(null);
    setRaceSpeed(1);
    setPhase('QUALIFYING');
  };

  const enterPractice = () => {
    setP1Panel(null);
    setP2Panel(null);
    setRaceSpeed(1);
    setPhase('PRACTICE');
  };

  const startRace3D = () => {
    const startWeather = weekend.forecast[0];
    carsRef.current = createInitialRaceCars(career, weekend, qualiCompound);
    simCtxRef.current = {
      scLapsRemaining: 0,
      scEventsCount: 0,
      crashesCount: 0,
      raceTimeSec: 0,
    };
    setCurrentWeather(startWeather);
    setSafetyCarLaps(0);
    setLeaderLap(1);
    setRaceTimeSec(0);
    setRaceSpeed(1);
    setCameraMode('P1');
    setActiveFollowSlot(1);
    setP1Panel(null);
    setP2Panel(null);
    setStartLights({ lit: 0, started: false });
    setPhase('RACE_3D');
  };

  // React HUD snapshot callback invoked by RaceCircuit3D every 500ms (decoupled from 60 FPS WebGL loop)
  const handleHudSync = (snap: RaceHudSnapshot) => {
    if (phaseRef.current === 'RACE_3D') {
      setCurrentWeather(snap.activeWeather);
      setSafetyCarLaps(snap.scLapsRemaining);
      setLeaderLap(snap.leaderLap);
      setRaceTimeSec(snap.raceTimeSec);

      if (snap.leaderFinished) {
        setFinalResults(snap.sortedCars);
        setRaceSpeed(0);
        setPhase('PODIUM');
        return;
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
              <div className="text-xs text-amber-400 font-semibold">Bandiera a Scacchi · {circuit.name}</div>
              <h1 className="font-display text-3xl font-bold text-white leading-none">
                Classifica Finale & Podio
              </h1>
            </div>
            <button
              onClick={() => onCompleteRace(finalResults)}
              className="px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold flex items-center gap-2 cursor-pointer"
            >
              <Trophy className="w-4 h-4" />
              Conferma Risultati e Torna in HQ
            </button>
          </div>

          <div className="flex-1 min-h-0 bg-zinc-950/88 border border-white/10 rounded-2xl p-4 overflow-hidden flex flex-col">
            <div className="flex-1 min-h-0 panel-scroll overflow-y-auto grid grid-cols-2 gap-x-6 gap-y-1">
              {finalResults.map((car, idx) => {
                const pos = idx + 1;
                const pts = !car.retired && pos <= 10 ? POINTS_TABLE[pos - 1] : 0;
                return (
                  <div
                    key={car.driverId}
                    className={`px-3 py-2 rounded-lg border flex items-center justify-between text-xs ${
                      car.isPlayer
                        ? 'bg-rose-600/25 border-rose-500 text-white'
                        : 'bg-zinc-900/65 border-white/5 text-zinc-200'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-6 font-mono-tabular font-bold text-amber-400">
                        {car.retired ? 'OUT' : `P${pos}`}
                      </span>
                      <span
                        className="w-2 h-4 rounded-sm shrink-0"
                        style={{ backgroundColor: car.livery.primaryColor }}
                      />
                      <span className="font-semibold truncate">{car.driverName}</span>
                      <span className="text-[11px] text-zinc-400">{car.teamShortCode}</span>
                      {car.retired && car.retireReason && (
                        <span className="text-[10px] text-rose-400 truncate">· {car.retireReason}</span>
                      )}
                    </div>
                    <div className="flex items-center gap-3 font-mono-tabular">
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
    const slotIdeal = slot === 1 ? weekend.driver1Ideal : weekend.driver2Ideal;
    const slotFeeling = slot === 1 ? weekend.driver1Knowledge : weekend.driver2Knowledge;
    const slotFeedback = slot === 1 ? weekend.driver1FeedbackText : weekend.driver2FeedbackText;
    const slotSmiley = getSetupSmiley(slotFeeling);
    const aeroPct = getParamFeelingPct(slotSetup.downforce, slotIdeal.downforce);
    const suspPct = getParamFeelingPct(slotSetup.suspension, slotIdeal.suspension);
    const gearPct = getParamFeelingPct(slotSetup.gearRatio, slotIdeal.gearRatio);
    const aeroSmiley = getSetupSmiley(aeroPct);
    const suspSmiley = getSetupSmiley(suspPct);
    const gearSmiley = getSetupSmiley(gearPct);

    return (
      <div className="relative w-full max-w-[295px]">
        {/* Expandable Popup Panel anchored cleanly ABOVE card (zero overlap!) */}
        {openPanel && (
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
                    : openPanel === 'SETUP'
                      ? 'Assetto Prove Libere'
                      : 'Strategia Gara'}
              </span>
              <button
                onClick={() => setOpenPanel(null)}
                className="text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {openPanel === 'SETUP' && (
              <div className="space-y-2.5 text-[10px]">
                {/* Overall Feeling + Colored Smiley */}
                <div className={`rounded-lg border px-2.5 py-1.5 flex items-center justify-between ${slotSmiley.badgeClass}`}>
                  <div className="flex items-center gap-2">
                    <SmileyIcon icon={slotSmiley.icon} className="w-5 h-5 shrink-0" />
                    <div>
                      <div className="font-bold text-[11px] leading-tight">{slotSmiley.label}</div>
                      <div className="text-[9px] opacity-80 leading-tight">
                        {slot === 1 ? starter1.name : starter2.name}
                      </div>
                    </div>
                  </div>
                  <div className="font-display text-xl font-black font-mono-tabular leading-none">
                    {slotFeeling}%
                  </div>
                </div>

                {/* 3 Setup Sliders with Individual Colored Smileys */}
                {(
                  [
                    {
                      field: 'downforce' as const,
                      label: 'Aerodinamica',
                      left: 'Velocità',
                      right: 'Curva',
                      val: slotSetup.downforce,
                      pct: aeroPct,
                      sm: aeroSmiley,
                    },
                    {
                      field: 'suspension' as const,
                      label: 'Sospensioni',
                      left: 'Morbide',
                      right: 'Rigide',
                      val: slotSetup.suspension,
                      pct: suspPct,
                      sm: suspSmiley,
                    },
                    {
                      field: 'gearRatio' as const,
                      label: 'Rapporti Cambio',
                      left: 'Accel.',
                      right: 'Allungo',
                      val: slotSetup.gearRatio,
                      pct: gearPct,
                      sm: gearSmiley,
                    },
                  ] as const
                ).map((row) => (
                  <div key={row.field} className="space-y-0.5">
                    <div className="flex items-center justify-between text-zinc-200">
                      <span className="font-semibold flex items-center gap-1.5">
                        <SmileyIcon icon={row.sm.icon} className={`w-3.5 h-3.5 ${row.sm.textClass}`} />
                        {row.label}
                      </span>
                      <span className={`font-mono-tabular font-bold ${row.sm.textClass}`}>
                        {row.val}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={5}
                      max={95}
                      value={row.val}
                      onChange={(e) => updateSetupSlider(slot, row.field, Number(e.target.value))}
                      className="w-full accent-rose-500 h-1.5"
                    />
                    <div className="flex justify-between text-[8px] text-zinc-500">
                      <span>{row.left}</span>
                      <span>{row.right}</span>
                    </div>
                  </div>
                ))}

                {/* 6-Smiley Scale Legend */}
                <div className="flex items-center justify-between px-1 py-1 rounded bg-zinc-900/90 border border-white/5 text-[8px]">
                  <span className="flex items-center gap-0.5 text-pink-400">
                    <Frown className="w-2.5 h-2.5" /> &lt;45
                  </span>
                  <span className="flex items-center gap-0.5 text-amber-300">
                    <Meh className="w-2.5 h-2.5" /> 45-64
                  </span>
                  <span className="flex items-center gap-0.5 text-lime-300">
                    <Smile className="w-2.5 h-2.5" /> 65-79
                  </span>
                  <span className="flex items-center gap-0.5 text-emerald-400">
                    <Smile className="w-2.5 h-2.5" /> 80-92
                  </span>
                  <span className="flex items-center gap-0.5 text-violet-300 font-bold">
                    <Laugh className="w-2.5 h-2.5" /> 93+
                  </span>
                </div>

                {/* Pilot Feedback */}
                <div className="bg-zinc-900/85 border border-white/10 rounded-lg px-2 py-1.5 text-[9px] text-zinc-300 leading-snug">
                  <span className="text-zinc-400 font-semibold">Pilota: </span>
                  {slotFeedback}
                </div>

                {/* Pit Call / Release Controls */}
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() =>
                      updatePlayerCar(slot, (c) => ({
                        ...c,
                        inPitLane: !c.inPitLane,
                        pitPhase: !c.inPitLane ? 'STOPPED' : 'NONE',
                        currentSpeed: !c.inPitLane ? 0 : c.currentSpeed,
                        speedKmh: !c.inPitLane ? 0 : 180,
                      }))
                    }
                    className={`flex-1 py-1.5 rounded-lg font-bold border cursor-pointer ${
                      car.inPitLane
                        ? 'bg-zinc-800 border-amber-500/60 text-amber-300'
                        : 'bg-zinc-900 border-white/15 text-zinc-200 hover:bg-zinc-800'
                    }`}
                  >
                    {car.inPitLane ? 'Nei Box' : 'Chiama ai BOX'}
                  </button>
                  <button
                    onClick={() => {
                      runPracticeStint();
                      updatePlayerCar(slot, (c) => ({
                        ...c,
                        inPitLane: false,
                        pitPhase: 'NONE',
                        speedKmh: Math.max(160, c.speedKmh),
                      }));
                    }}
                    className="flex-1 py-1.5 rounded-lg font-bold bg-rose-600 hover:bg-rose-500 text-white cursor-pointer"
                  >
                    {car.inPitLane ? 'Manda in Pista' : 'Testa Assetto'}
                  </button>
                </div>
              </div>
            )}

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
                      car.repairInPit
                        ? 'bg-amber-600/30 border-amber-500 text-amber-200'
                        : 'bg-zinc-900 border-white/10 text-zinc-400'
                    }`}
                  >
                    {car.repairInPit ? 'Riparazioni: SÌ' : 'Riparazioni: NO'}
                  </button>

                  {refuelingAllowed ? (
                    <div className="flex items-center gap-1.5 bg-zinc-900 border border-white/10 rounded-lg px-2 py-1 font-mono-tabular">
                      <span className="text-zinc-400">Benz:</span>
                      <button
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
                      <span className="text-amber-300 font-bold">+{car.nextFuelLaps}g</span>
                      <button
                        onClick={() =>
                          updatePlayerCar(slot, (c) => ({
                            ...c,
                            nextFuelLaps: Math.min(circuit.laps, c.nextFuelLaps + 1),
                          }))
                        }
                        className="px-1 text-zinc-200 hover:text-white cursor-pointer font-bold"
                      >
                        +
                      </button>
                    </div>
                  ) : (
                    <span className="px-2 py-1.5 rounded-lg bg-zinc-900 border border-white/5 text-zinc-500">
                      Benzina: Off
                    </span>
                  )}
                </div>

                <button
                  disabled={car.retired || car.inPitLane}
                  onClick={() =>
                    updatePlayerCar(slot, (c) => ({ ...c, pitRequested: !c.pitRequested }))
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
                    'RITIRATO'
                  ) : car.pitRequested ? (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      RIENTRO CONFERMATO (ANNULLA)
                    </>
                  ) : (
                    'CHIAMA AI BOX'
                  )}
                </button>
              </div>
            )}

            {openPanel === 'CONDITION' && (
              <div className="space-y-2 text-[10px]">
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
                    const barColor =
                      val < 40 ? 'bg-rose-500' : val < 65 ? 'bg-amber-400' : 'bg-emerald-400';
                    return (
                      <div key={pt} className="flex items-center gap-2">
                        <span className="w-24 text-zinc-300 truncate">{getPartLabel(pt)}</span>
                        <div className="flex-1 h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                          <div className={`h-full ${barColor}`} style={{ width: `${val}%` }} />
                        </div>
                        <span
                          className={`w-8 text-right font-mono-tabular font-bold ${
                            val < 40 ? 'text-rose-400' : 'text-zinc-200'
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
                  <div className="text-zinc-400 mb-1">Ritmo Gomme:</div>
                  <div className="grid grid-cols-4 gap-1">
                    {(['CONSERVATIVO', 'NEUTRO', 'SPINGI', 'ATTACCO'] as const).map((m) => (
                      <button
                        key={m}
                        onClick={() => updatePlayerCar(slot, (c) => ({ ...c, paceMode: m }))}
                        className={`py-1.5 px-1 rounded-lg font-bold cursor-pointer truncate ${
                          car.paceMode === m
                            ? 'bg-rose-600 text-white'
                            : 'bg-zinc-900 border border-white/10 text-zinc-400 hover:text-white'
                        }`}
                      >
                        {m === 'CONSERVATIVO'
                          ? 'Cons.'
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
                  <div className="text-zinc-400 mb-1">Mappatura Motore:</div>
                  <div className="grid grid-cols-3 gap-1">
                    {(['RISPARMIO', 'NORMALE', 'SORPASSO'] as const).map((e) => (
                      <button
                        key={e}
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

                {/* Tire Condition % + Estimated Remaining Laps (MM style) */}
                <div
                  className={`px-1.5 py-1 rounded-lg border text-[10px] font-mono-tabular font-bold shrink-0 flex items-center gap-1 ${tireBadgeClass}`}
                >
                  <span
                    className="w-3.5 h-3.5 rounded-full text-[8px] font-black flex items-center justify-center text-zinc-950 shrink-0"
                    style={{ backgroundColor: getTireCompoundColor(car.compound) }}
                  >
                    {compoundShort(car.compound)}
                  </span>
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
                </div>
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

          {/* 3 Compact MM PC Expand Buttons (Setup in Practice, or Box/Condizione/Strategia in Race/Quali) */}
          <div className="flex items-center gap-1">
            {phase === 'PRACTICE' ? (
              <>
                <button
                  onClick={() => toggle('SETUP')}
                  className={`flex-1 min-w-0 px-1.5 py-1 rounded-md text-[10px] font-bold cursor-pointer border whitespace-nowrap flex items-center justify-center gap-1 ${
                    openPanel === 'SETUP'
                      ? 'bg-violet-600 border-violet-400 text-white'
                      : slotSmiley.badgeClass
                  }`}
                >
                  <SmileyIcon icon={slotSmiley.icon} className="w-3 h-3 shrink-0" />
                  <span>Assetto {slotFeeling}%</span>
                </button>
                <button
                  onClick={() =>
                    updatePlayerCar(slot, (c) => ({
                      ...c,
                      inPitLane: !c.inPitLane,
                      pitPhase: !c.inPitLane ? 'STOPPED' : 'NONE',
                      currentSpeed: !c.inPitLane ? 0 : c.currentSpeed,
                      speedKmh: !c.inPitLane ? 0 : 180,
                    }))
                  }
                  className={`px-2.5 py-1 rounded-md text-[10px] font-bold cursor-pointer border whitespace-nowrap ${
                    car.inPitLane
                      ? 'bg-amber-600/35 border-amber-500 text-amber-200'
                      : 'bg-zinc-900 border-white/10 text-zinc-200 hover:bg-zinc-800'
                  }`}
                >
                  {car.inPitLane ? 'Esci Box' : 'BOX'}
                </button>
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
                      : car.carCondition < 40
                        ? 'bg-rose-950/60 border-rose-500/70 text-rose-300'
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
          raceSpeed={raceSpeed}
          carsRef={carsRef}
          simCtxRef={simCtxRef}
          cameraMode={cameraMode}
          activeFollowSlot={activeFollowSlot}
          sessionMode={sessionMode}
          weather={currentWeather}
          safetyCarActive={phase === 'RACE_3D' && safetyCarLaps > 0}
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

      {/* Compact F1 5-Light Starting Gantry Overlay (RACE only, after Intro TV fades out) */}
      {phase === 'RACE_3D' && isCircuitReady && !startLights.started && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-30 pointer-events-none">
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

      {/* TOP-LEFT HEADER (adapts compactly to Practice, Qualifying, and Race) */}
      <div className="absolute top-2.5 left-2.5 right-48 z-20 flex flex-wrap items-center gap-2 pointer-events-auto">
        <div className="bg-[#0c0f14]/92 border border-white/15 rounded-xl px-3 py-1.5 flex items-center gap-3 text-xs">
          <div>
            <div className="font-display text-base font-bold text-white leading-none">
              {phase === 'PRACTICE'
                ? `1. Prove Libere · ${circuit.name}`
                : phase === 'QUALIFYING'
                  ? `2. Qualifiche · ${circuit.name}`
                  : circuit.name}
            </div>
            <div className="text-[10px] font-mono-tabular text-rose-400 mt-0.5">
              {phase === 'RACE_3D'
                ? `GIRO ${leaderLap}/${circuit.laps} · ${Math.floor(raceTimeSec)}s`
                : `${circuit.country} · ${circuit.laps} Giri`}
            </div>
          </div>

          {phase === 'RACE_3D' && safetyCarLaps > 0 && (
            <div className="px-2 py-0.5 rounded bg-amber-500 text-zinc-950 font-black text-[10px] flex items-center gap-1">
              <AlertTriangle className="w-3 h-3" />
              SC {safetyCarLaps}g
            </div>
          )}
        </div>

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
            <button
              onClick={simulatePractice}
              className="px-2.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-[10px] font-bold cursor-pointer flex items-center gap-1 whitespace-nowrap"
            >
              <Sparkles className="w-3 h-3" />
              Simula Sessione
            </button>
            <button
              onClick={enterQualifying}
              className="px-2.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-[10px] font-bold cursor-pointer whitespace-nowrap"
            >
              Qualifiche →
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
        {phase === 'QUALIFYING' && (
          <div className="flex flex-wrap items-center gap-1.5">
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
                  onClick={() => setQualiCompound(tc)}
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
            <button
              onClick={runQualifying}
              className="px-2.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-[10px] font-bold cursor-pointer flex items-center gap-1 whitespace-nowrap"
            >
              <Sparkles className="w-3 h-3" />
              Simula Sessione
            </button>
            <button
              onClick={enterPractice}
              className="px-2 py-1.5 rounded-xl bg-zinc-900/95 hover:bg-zinc-800 border border-white/10 text-[10px] text-zinc-200 cursor-pointer whitespace-nowrap"
            >
              ← Libere
            </button>
            <button
              onClick={startRace3D}
              className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-[10px] font-black cursor-pointer flex items-center gap-1 whitespace-nowrap"
            >
              <Flag className="w-3 h-3" />
              Avvia Gara 3D →
            </button>
          </div>
        )}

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

      {/* TOP-RIGHT VECTOR MINIMAP + WATER/GRIP/WEATHER (NO backdrop-blur) */}
      <div className="absolute top-2.5 right-2.5 z-20 w-44 bg-[#0c0f14]/92 border border-white/15 rounded-xl p-2 pointer-events-auto">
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
          <span className="font-mono-tabular text-zinc-400">Live</span>
        </div>

        <svg
          viewBox={`0 0 ${minimapData.size} ${minimapData.size}`}
          className="w-full h-28 rounded-lg bg-zinc-950/90 border border-white/5"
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

        <div className="mt-1.5 space-y-1 text-[10px]">
          <div className="flex items-center justify-between font-mono-tabular">
            <span className="text-zinc-400 flex items-center gap-1">
              <Droplets className="w-3 h-3 text-sky-400" />
              Acqua
            </span>
            <span className={waterPct > 20 ? 'text-sky-300 font-bold' : 'text-zinc-200'}>
              {waterPct}%
            </span>
          </div>
          <div className="flex items-center justify-between font-mono-tabular">
            <span className="text-zinc-400">Grip Asfalto</span>
            <span className="text-emerald-300 font-bold">{gripPct}%</span>
          </div>
          <div className="flex items-center justify-between gap-1 pt-1 border-t border-white/10">
            {weekend.forecast.map((w, i) => (
              <span
                key={i}
                title={`Fase ${i + 1}: ${weatherLabel(w)}`}
                className="flex-1 py-0.5 rounded bg-zinc-900 flex items-center justify-center"
              >
                {w === WeatherCondition.LIGHT_RAIN || w === WeatherCondition.HEAVY_RAIN ? (
                  <CloudRain className="w-3 h-3 text-sky-400" />
                ) : w === WeatherCondition.NIGHT_DRY ? (
                  <Moon className="w-3 h-3 text-indigo-300" />
                ) : (
                  <Sun className="w-3 h-3 text-amber-400" />
                )}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* LEFT LIVE TIMING TOWER (Qualifying order + lap times in QUALIFYING, live race order in PRACTICE/RACE) */}
      <div className="absolute top-16 left-2.5 bottom-24 w-44 z-20 bg-[#0c0f14]/92 border border-white/15 rounded-xl p-1.5 flex flex-col overflow-hidden pointer-events-auto">
        <div className="text-[9px] font-bold text-zinc-400 px-1 pb-1 border-b border-white/10 shrink-0 flex justify-between uppercase tracking-wide">
          <span>{phase === 'QUALIFYING' ? 'Griglia' : 'Pos · Pilota'}</span>
          <span>{phase === 'QUALIFYING' ? 'Tempo' : 'Gap · S'}</span>
        </div>
        <div className="flex-1 min-h-0 panel-scroll overflow-y-auto pt-1 space-y-0.5">
          {phase === 'QUALIFYING'
            ? weekend.gridOrder.map((drvId, idx) => {
                const drv = career.drivers.find((d) => d.id === drvId);
                const tm = career.teams.find((t) => t.id === drv?.teamId);
                const isP1 = drvId === starter1.id;
                const isP2 = drvId === starter2.id;
                const time = weekend.qualifyingTimes[drvId] ?? 85;
                return (
                  <div
                    key={drvId}
                    onClick={() => {
                      if (isP1) {
                        setActiveFollowSlot(1);
                        setCameraMode('P1');
                      } else if (isP2) {
                        setActiveFollowSlot(2);
                        setCameraMode('P2');
                      }
                    }}
                    className={`px-1 py-0.5 rounded flex items-center justify-between text-[10px] ${
                      isP1
                        ? 'bg-orange-500/25 border border-orange-500/70 text-white font-bold cursor-pointer'
                        : isP2
                          ? 'bg-sky-500/25 border border-sky-500/70 text-white font-bold cursor-pointer'
                          : 'text-zinc-200 border border-transparent'
                    }`}
                  >
                    <div className="flex items-center gap-1 min-w-0">
                      <span className="w-4 font-mono-tabular text-zinc-400 text-right">{idx + 1}</span>
                      <span
                        className="w-1 h-3 rounded-xs shrink-0"
                        style={{ backgroundColor: tm?.livery.primaryColor ?? '#fff' }}
                      />
                      <span className="truncate">{drv?.shortName ?? drv?.name}</span>
                    </div>
                    <span className="font-mono-tabular text-[9px] text-emerald-300 shrink-0">
                      {formatLapTime(time)}
                    </span>
                  </div>
                );
              })
            : liveCars.map((car, idx) => {
                const prog = car.lap + car.trackProgress;
                const gapSec = Math.max(0, (leaderProgress - prog) * BASE_LAP_SECONDS);
                const gapLabel = car.retired
                  ? 'OUT'
                  : car.inPitLane
                    ? 'PIT'
                    : idx === 0
                      ? 'LEAD'
                      : `+${gapSec.toFixed(1)}s`;
                const isP1 = car.isPlayer && car.playerSlot === 1;
                const isP2 = car.isPlayer && car.playerSlot === 2;

                return (
                  <div
                    key={car.driverId}
                    onClick={() => {
                      if (isP1) {
                        setActiveFollowSlot(1);
                        setCameraMode('P1');
                      } else if (isP2) {
                        setActiveFollowSlot(2);
                        setCameraMode('P2');
                      }
                    }}
                    className={`px-1 py-0.5 rounded flex items-center justify-between text-[10px] ${
                      isP1
                        ? 'bg-orange-500/25 border border-orange-500/70 text-white font-bold cursor-pointer'
                        : isP2
                          ? 'bg-sky-500/25 border border-sky-500/70 text-white font-bold cursor-pointer'
                          : 'text-zinc-200 border border-transparent'
                    }`}
                  >
                    <div className="flex items-center gap-1 min-w-0">
                      <span className="w-4 font-mono-tabular text-zinc-400 text-right">{car.position}</span>
                      <span
                        className="w-1 h-3 rounded-xs shrink-0"
                        style={{ backgroundColor: car.livery.primaryColor }}
                      />
                      <span className="truncate">{car.shortName}</span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0 font-mono-tabular">
                      <span
                        className={`text-[9px] ${
                          car.retired
                            ? 'text-rose-400 font-bold'
                            : car.inPitLane
                              ? 'text-amber-400 font-bold'
                              : idx === 0
                                ? 'text-emerald-400'
                                : 'text-zinc-400'
                        }`}
                      >
                        {gapLabel}
                      </span>
                      <span className="text-[8px] text-zinc-500 w-2.5 text-center">
                        {car.pitStopsCount}
                      </span>
                      <span
                        className="w-3.5 h-3.5 rounded-full text-[8px] font-black flex items-center justify-center text-zinc-950"
                        style={{ backgroundColor: getTireCompoundColor(car.compound) }}
                      >
                        {compoundShort(car.compound)}
                      </span>
                    </div>
                  </div>
                );
              })}
        </div>
      </div>

      {/* BOTTOM PIT WALL: DRIVER 1 (LEFT) | SPEED & CAMERA (CENTER) | DRIVER 2 (RIGHT) */}
      <div className="absolute bottom-2.5 left-2.5 right-2.5 z-20 flex items-end justify-between gap-2 pointer-events-none">
        <div className="pointer-events-auto flex-1 min-w-0 max-w-[295px]">
          {renderDriverCard(1, p1Car, p1Panel, setP1Panel, false)}
        </div>

        {/* Center Playback Speed & Broadcast Camera Controls */}
        <div className="pointer-events-auto flex flex-col items-center gap-1 pb-0.5 shrink-0">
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
            ).map((cam) => (
              <button
                key={cam.id}
                onClick={() => {
                  if (cam.id === 'P1') setActiveFollowSlot(1);
                  else if (cam.id === 'P2') setActiveFollowSlot(2);
                  setCameraMode(cam.id);
                }}
                className={`px-1.5 py-1 rounded-lg text-[10px] font-semibold cursor-pointer whitespace-nowrap ${
                  cameraMode === cam.id
                    ? 'bg-rose-600 text-white'
                    : 'text-zinc-300 hover:text-white'
                }`}
              >
                {cam.label}
              </button>
            ))}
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
    </div>
  );
}
