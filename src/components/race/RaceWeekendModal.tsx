import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  CloudRain,
  Flag,
  Fuel,
  Gauge,
  Moon,
  Pause,
  Play,
  Sun,
  Trophy,
  Wrench,
} from 'lucide-react';
import {
  CareerState,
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
  getPlayerDrivers,
  getPlayerTeam,
  isGmaRuleActive,
  POINTS_TABLE,
  simulateQualifyingGrid,
} from '../../utils/careerEngine';
import {
  createInitialRaceCars,
  RaceSimulationContext,
  stepRaceSimulationTick,
} from '../../utils/raceSimulation';
import { getTireCompoundColor } from '../../utils/liveryTexture';
import RaceCircuit3D, { BroadcastCameraMode } from '../three/RaceCircuit3D';

interface RaceWeekendModalProps {
  career: CareerState;
  onCompleteRace: (results: RaceCarTelemetry[]) => void;
  onAbortToHQ: () => void;
}

type Phase = 'PRACTICE' | 'QUALIFYING' | 'RACE_3D' | 'PODIUM';

function weatherLabel(w: WeatherCondition): string {
  switch (w) {
    case WeatherCondition.DRY:
      return 'Sereno';
    case WeatherCondition.CLOUDY:
      return 'Nuvoloso';
    case WeatherCondition.LIGHT_RAIN:
      return 'Pioggia Leggera';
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

  // Live Race State
  const carsRef = useRef<RaceCarTelemetry[]>([]);
  const safetyCarProgressRef = useRef<number>(0.15);
  const simCtxRef = useRef<RaceSimulationContext>({
    scLapsRemaining: 0,
    scEventsCount: 0,
    crashesCount: 0,
    raceTimeSec: 0,
  });
  const [hudTick, setHudTick] = useState(0);
  const [raceSpeed, setRaceSpeed] = useState<0 | 1 | 2 | 4>(1);
  const [cameraMode, setCameraMode] = useState<BroadcastCameraMode>('OVERVIEW');
  const [currentWeather, setCurrentWeather] = useState<WeatherCondition>(weekend.forecast[0]);
  const [safetyCarLaps, setSafetyCarLaps] = useState(0);
  const [leaderLap, setLeaderLap] = useState(1);
  const [raceTimeSec, setRaceTimeSec] = useState(0);
  const [finalResults, setFinalResults] = useState<RaceCarTelemetry[]>([]);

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

  const runQualifying = () => {
    setWeekend((prev) => simulateQualifyingGrid(career, prev));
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
    setPhase('RACE_3D');
  };

  // Race Physics Loop when in RACE_3D (uses shared raceSimulation.ts)
  useEffect(() => {
    if (phase !== 'RACE_3D') return;

    let last = performance.now();
    let timerId = 0;

    const step = () => {
      const now = performance.now();
      const rawDt = Math.min(0.08, (now - last) / 1000);
      last = now;

      if (raceSpeed > 0) {
        const dt = rawDt * raceSpeed;
        const simCtx = simCtxRef.current;

        if (simCtx.scLapsRemaining > 0) {
          safetyCarProgressRef.current = (safetyCarProgressRef.current + (dt / 14.5) * 0.68) % 1;
        }

        const tickOut = stepRaceSimulationTick(
          carsRef.current,
          career,
          weekend.forecast,
          simCtx,
          dt,
          now,
          true
        );

        carsRef.current = tickOut.sortedCars;
        setCurrentWeather(tickOut.activeWeather);
        setSafetyCarLaps(simCtx.scLapsRemaining);
        setLeaderLap(tickOut.leaderLap);
        setRaceTimeSec(simCtx.raceTimeSec);

        if (tickOut.leaderFinished) {
          setFinalResults(tickOut.sortedCars);
          setRaceSpeed(0);
          setPhase('PODIUM');
          return;
        }

        setHudTick((t) => (t + 1) % 10000);
      }

      timerId = window.setTimeout(step, 50);
    };

    timerId = window.setTimeout(step, 50);
    return () => clearTimeout(timerId);
  }, [phase, raceSpeed, circuit, weekend.forecast, career]);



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

  // ==============================================================
  // PHASE 1: PROVE LIBERE (PRACTICE) & BRIEFING
  // ==============================================================
  if (phase === 'PRACTICE') {
    return (
      <div className="fixed inset-0 z-50 w-screen h-screen overflow-hidden bg-zinc-950 text-zinc-100">
        <img
          src="/images/paddock-hospitality.webp"
          alt="Paddock Briefing"
          className="absolute inset-0 w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-zinc-950/80" />

        <div className="relative z-10 w-full h-full flex flex-col gap-3 p-4 lg:p-6">
          {/* Header */}
          <div className="flex items-center justify-between shrink-0 bg-zinc-950/85 border border-white/10 rounded-2xl px-4 py-3">
            <div>
              <div className="text-xs text-rose-400 font-semibold">
                Weekend GP · {playerTeam.tier} · Prove Libere & Assetto
              </div>
              <h1 className="font-display text-2xl lg:text-3xl font-bold text-white leading-none">
                {circuit.name} ({circuit.country}) · {circuit.laps} Giri
              </h1>
            </div>

            <div className="flex items-center gap-3">
              {/* 4-stage Forecast */}
              <div className="hidden md:flex items-center gap-2 bg-zinc-900 border border-white/10 rounded-xl px-3 py-1.5 text-xs">
                <span className="text-zinc-400">Meteo Gara:</span>
                {weekend.forecast.map((w, i) => (
                  <span key={i} className="flex items-center gap-1 text-zinc-200">
                    {w === WeatherCondition.LIGHT_RAIN || w === WeatherCondition.HEAVY_RAIN ? (
                      <CloudRain className="w-3.5 h-3.5 text-sky-400" />
                    ) : w === WeatherCondition.NIGHT_DRY ? (
                      <Moon className="w-3.5 h-3.5 text-indigo-300" />
                    ) : (
                      <Sun className="w-3.5 h-3.5 text-amber-400" />
                    )}
                    {weatherLabel(w)}
                    {i < 3 && <span className="text-zinc-600 mx-0.5">→</span>}
                  </span>
                ))}
              </div>

              <button
                onClick={onAbortToHQ}
                className="px-3 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs text-zinc-300 cursor-pointer"
              >
                Torna in Sede
              </button>
            </div>
          </div>

          {/* Setup Tuning Cards for Driver 1 & Driver 2 */}
          <div className="flex-1 min-h-0 grid grid-cols-2 gap-4">
            {[
              {
                slot: 1 as const,
                drv: starter1,
                setup: weekend.driver1Setup,
                feeling: weekend.driver1Knowledge,
                feedback: weekend.driver1FeedbackText,
              },
              {
                slot: 2 as const,
                drv: starter2,
                setup: weekend.driver2Setup,
                feeling: weekend.driver2Knowledge,
                feedback: weekend.driver2FeedbackText,
              },
            ].map((item) => (
              <div
                key={item.slot}
                className="bg-zinc-950/88 border border-white/15 rounded-2xl p-4 lg:p-5 flex flex-col justify-between min-h-0"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
                    <div>
                      <div className="text-xs text-rose-400 font-semibold">Auto {item.slot}</div>
                      <div className="text-lg font-bold text-white">{item.drv.name}</div>
                    </div>
                    <div className="text-right">
                      <div
                        className={`font-display text-3xl font-bold font-mono-tabular leading-none ${
                          item.feeling >= 95
                            ? 'text-emerald-400'
                            : item.feeling >= 85
                              ? 'text-amber-300'
                              : 'text-rose-400'
                        }`}
                      >
                        {item.feeling}%
                      </div>
                      <div className="text-[11px] text-zinc-400">Feeling Assetto (Target 95-100%)</div>
                    </div>
                  </div>

                  {/* 3 Setup Sliders */}
                  <div className="space-y-3 text-xs">
                    <div>
                      <div className="flex justify-between text-zinc-300 mb-1">
                        <span>Carico Aerodinamico (Ali)</span>
                        <span className="font-mono-tabular font-bold text-white">{item.setup.downforce}%</span>
                      </div>
                      <input
                        type="range"
                        min={5}
                        max={95}
                        value={item.setup.downforce}
                        onChange={(e) => updateSetupSlider(item.slot, 'downforce', Number(e.target.value))}
                        className="w-full accent-rose-500"
                      />
                      <div className="flex justify-between text-[10px] text-zinc-500">
                        <span>Velocità Rettilineo</span>
                        <span>Carico in Curva</span>
                      </div>
                    </div>

                    <div>
                      <div className="flex justify-between text-zinc-300 mb-1">
                        <span>Rapporti Cambio</span>
                        <span className="font-mono-tabular font-bold text-white">{item.setup.gearRatio}%</span>
                      </div>
                      <input
                        type="range"
                        min={5}
                        max={95}
                        value={item.setup.gearRatio}
                        onChange={(e) => updateSetupSlider(item.slot, 'gearRatio', Number(e.target.value))}
                        className="w-full accent-rose-500"
                      />
                      <div className="flex justify-between text-[10px] text-zinc-500">
                        <span>Accelerazione</span>
                        <span>Allungo Massimo</span>
                      </div>
                    </div>

                    <div>
                      <div className="flex justify-between text-zinc-300 mb-1">
                        <span>Sospensioni & Altezza</span>
                        <span className="font-mono-tabular font-bold text-white">{item.setup.suspension}%</span>
                      </div>
                      <input
                        type="range"
                        min={5}
                        max={95}
                        value={item.setup.suspension}
                        onChange={(e) => updateSetupSlider(item.slot, 'suspension', Number(e.target.value))}
                        className="w-full accent-rose-500"
                      />
                      <div className="flex justify-between text-[10px] text-zinc-500">
                        <span>Morbide (Cordoli)</span>
                        <span>Rigide (Reattive)</span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="bg-zinc-900/80 border border-white/10 rounded-xl p-3 text-xs text-zinc-200 mt-3">
                  <span className="text-zinc-400 font-semibold">Feedback Pilota: </span>
                  {item.feedback}
                </div>
              </div>
            ))}
          </div>

          {/* Practice Bottom Action Bar */}
          <div className="shrink-0 bg-zinc-950/90 border border-white/10 rounded-2xl px-4 py-3 flex items-center justify-between">
            <div className="text-xs text-zinc-300">
              Caratteristiche Pista: Motore {circuit.keyStats.motore}/5 · Aerodinamica {circuit.keyStats.aerodinamica}/5 · Freni {circuit.keyStats.freni}/5
            </div>
            <div className="flex items-center gap-3">
              <button
                onClick={runPracticeStint}
                className="px-4 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-white/15 text-white text-xs font-semibold cursor-pointer"
              >
                Testa Assetto in Pista
              </button>
              <button
                onClick={() => {
                  runPracticeStint();
                  runQualifying();
                  setPhase('QUALIFYING');
                }}
                className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer"
              >
                Avvia Qualifiche →
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ==============================================================
  // PHASE 2: QUALIFICHE (QUALIFYING)
  // ==============================================================
  if (phase === 'QUALIFYING') {
    return (
      <div className="fixed inset-0 z-50 w-screen h-screen overflow-hidden bg-zinc-950 text-zinc-100">
        <img
          src="/images/paddock-hospitality.webp"
          alt="Qualifiche"
          className="absolute inset-0 w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-zinc-950/82" />

        <div className="relative z-10 w-full h-full flex flex-col gap-3 p-4 lg:p-6">
          <div className="flex items-center justify-between bg-zinc-950/88 border border-white/10 rounded-2xl px-4 py-3 shrink-0">
            <div>
              <div className="text-xs text-rose-400 font-semibold">Qualifiche Ufficiali · {circuit.name}</div>
              <h1 className="font-display text-2xl lg:text-3xl font-bold text-white leading-none">
                Griglia di Partenza & Mescola Gara
              </h1>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs text-zinc-300">Gomme Partenza:</span>
              {([
                { id: TireCompound.SOFT, label: 'Morbide' },
                { id: TireCompound.MEDIUM, label: 'Medie' },
                { id: TireCompound.HARD, label: 'Dure' },
                { id: TireCompound.INTERMEDIATE, label: 'Intermedie' },
                { id: TireCompound.WET, label: 'Pioggia' },
              ] as const).map((t) => (
                <button
                  key={t.id}
                  onClick={() => setQualiCompound(t.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer flex items-center gap-1.5 ${
                    qualiCompound === t.id
                      ? 'bg-zinc-800 border-white text-white'
                      : 'bg-zinc-900 border-white/10 text-zinc-400'
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full"
                    style={{ backgroundColor: getTireCompoundColor(t.id) }}
                  />
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 min-h-0 bg-zinc-950/88 border border-white/10 rounded-2xl p-4 flex flex-col overflow-hidden">
            <div className="flex-1 min-h-0 panel-scroll overflow-y-auto grid grid-cols-2 gap-x-6 gap-y-1">
              {weekend.gridOrder.map((drvId, idx) => {
                const drv = career.drivers.find((d) => d.id === drvId);
                const tm = career.teams.find((t) => t.id === drv?.teamId);
                const isP = tm?.id === career.playerTeamId;
                const time = weekend.qualifyingTimes[drvId] ?? 85;
                return (
                  <div
                    key={drvId}
                    className={`px-3 py-2 rounded-lg border flex items-center justify-between text-xs ${
                      isP
                        ? 'bg-rose-600/20 border-rose-500 text-white'
                        : 'bg-zinc-900/60 border-white/5 text-zinc-200'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-6 font-mono-tabular font-bold text-zinc-400">P{idx + 1}</span>
                      <span
                        className="w-2 h-4 rounded-sm shrink-0"
                        style={{ backgroundColor: tm?.livery.primaryColor ?? '#fff' }}
                      />
                      <span className="font-semibold truncate">{drv?.name}</span>
                      <span className="text-[11px] text-zinc-400">{tm?.shortCode}</span>
                    </div>
                    <span className="font-mono-tabular font-semibold">
                      {formatLapTime(time)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="shrink-0 flex items-center justify-between bg-zinc-950/90 border border-white/10 rounded-2xl px-4 py-3">
            <button
              onClick={runQualifying}
              className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold text-white cursor-pointer"
            >
              Ripeti Giro Lanciato
            </button>
            <button
              onClick={startRace3D}
              className="px-6 py-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-sm font-bold flex items-center gap-2 cursor-pointer"
            >
              <Flag className="w-4 h-4" />
              Avvia Gara 3D Regia TV
            </button>
          </div>
        </div>
      </div>
    );
  }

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
  // PHASE 3: LIVE 3D RACE BROADCAST & PIT WALL
  // ==============================================================
  // Use hudTick so HUD reads latest carsRef smoothly
  void hudTick;
  const liveCars = carsRef.current;

  return (
    <div className="fixed inset-0 z-50 w-screen h-screen overflow-hidden bg-zinc-950 text-zinc-100">
      {/* 100% Unobstructed 3D Race Viewport */}
      <div className="absolute inset-0">
        <RaceCircuit3D
          circuit={circuit}
          carsRef={carsRef}
          cameraMode={cameraMode}
          weather={currentWeather}
          safetyCarActive={safetyCarLaps > 0}
          safetyCarProgressRef={safetyCarProgressRef}
        />
      </div>

      {/* TOP BROADCAST BAR (solid dark translucent, no backdrop-blur over WebGL) */}
      <div className="absolute top-2.5 left-3 right-3 z-20 flex items-center justify-between gap-2 pointer-events-none">
        <div className="pointer-events-auto bg-zinc-950/90 border border-white/15 rounded-xl px-3.5 py-2 flex items-center gap-4 text-xs">
          <div>
            <div className="font-display text-lg font-bold text-white leading-none">{circuit.name}</div>
            <div className="text-[11px] font-mono-tabular text-rose-400 mt-0.5">
              GIRO {leaderLap} / {circuit.laps} · {Math.floor(raceTimeSec)}s
            </div>
          </div>

          <div className="h-7 w-px bg-white/10" />

          <div className="flex items-center gap-1.5">
            {currentWeather === WeatherCondition.LIGHT_RAIN ||
            currentWeather === WeatherCondition.HEAVY_RAIN ? (
              <CloudRain className="w-4 h-4 text-sky-400" />
            ) : currentWeather === WeatherCondition.NIGHT_DRY ? (
              <Moon className="w-4 h-4 text-indigo-300" />
            ) : (
              <Sun className="w-4 h-4 text-amber-400" />
            )}
            <span className="font-medium text-zinc-200">{weatherLabel(currentWeather)}</span>
          </div>

          {safetyCarLaps > 0 && (
            <div className="px-2.5 py-1 rounded-lg bg-amber-500 text-zinc-950 font-bold text-[11px] flex items-center gap-1">
              <AlertTriangle className="w-3.5 h-3.5" />
              SAFETY CAR ({safetyCarLaps}g)
            </div>
          )}
        </div>

        {/* Camera Modes & Time Controls */}
        <div className="pointer-events-auto flex items-center gap-2">
          <div className="bg-zinc-950/90 border border-white/15 rounded-xl p-1 flex items-center gap-1">
            <Camera className="w-3.5 h-3.5 text-zinc-400 ml-1.5 mr-1" />
            {(
              [
                { id: 'OVERVIEW', label: 'Panoramica' },
                { id: 'P1', label: `Segui ${starter1.shortName}` },
                { id: 'P2', label: `Segui ${starter2.shortName}` },
                { id: 'PIT_ZOOM', label: 'Zoom Box' },
              ] as const
            ).map((cam) => (
              <button
                key={cam.id}
                onClick={() => setCameraMode(cam.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer ${
                  cameraMode === cam.id ? 'bg-rose-600 text-white' : 'text-zinc-300 hover:text-white'
                }`}
              >
                {cam.label}
              </button>
            ))}
          </div>

          <div className="bg-zinc-950/90 border border-white/15 rounded-xl p-1 flex items-center gap-1">
            {([0, 1, 2, 4] as const).map((sp) => (
              <button
                key={sp}
                onClick={() => setRaceSpeed(sp)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-mono-tabular font-bold cursor-pointer ${
                  raceSpeed === sp ? 'bg-emerald-600 text-white' : 'text-zinc-300 hover:text-white'
                }`}
              >
                {sp === 0 ? <Pause className="w-3.5 h-3.5" /> : sp === 1 ? <span className="flex items-center gap-0.5"><Play className="w-3 h-3" />×1</span> : `×${sp}`}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* LEFT TIMING TOWER (P1-P20) */}
      <div className="absolute top-16 left-3 bottom-32 w-48 lg:w-54 z-20 bg-zinc-950/88 border border-white/12 rounded-xl p-2 flex flex-col overflow-hidden">
        <div className="text-[10px] font-semibold text-zinc-400 px-1.5 pb-1 border-b border-white/10 shrink-0 flex justify-between">
          <span>CLASSIFICA LIVE</span>
          <span>GOMMA</span>
        </div>
        <div className="flex-1 min-h-0 panel-scroll overflow-y-auto pt-1 space-y-0.5">
          {liveCars.map((car) => (
            <div
              key={car.driverId}
              className={`px-1.5 py-1 rounded flex items-center justify-between text-[11px] ${
                car.isPlayer ? 'bg-rose-600/30 border border-rose-500/60 text-white font-semibold' : 'text-zinc-200'
              }`}
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="w-4 font-mono-tabular text-zinc-400">{car.position}</span>
                <span
                  className="w-1.5 h-3 rounded-sm shrink-0"
                  style={{ backgroundColor: car.livery.primaryColor }}
                />
                <span className="truncate">{car.shortName}</span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0 font-mono-tabular">
                {car.retired ? (
                  <span className="text-[10px] text-rose-400">OUT</span>
                ) : car.inPitLane ? (
                  <span className="text-[10px] text-amber-400">PIT</span>
                ) : (
                  <span className="text-[10px] text-zinc-400">{car.speedKmh}</span>
                )}
                <span
                  className="w-4 h-4 rounded-full text-[9px] font-bold flex items-center justify-center text-zinc-950"
                  style={{ backgroundColor: getTireCompoundColor(car.compound) }}
                >
                  {compoundShort(car.compound)}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* BOTTOM LIVE PIT WALL FOR DRIVER 1 & DRIVER 2 */}
      <div className="absolute bottom-2.5 left-3 right-3 z-20 grid grid-cols-2 gap-3">
        {[
          { slot: 1 as const, car: p1Car },
          { slot: 2 as const, car: p2Car },
        ].map(({ slot, car }) => {
          if (!car) return null;
          return (
            <div
              key={slot}
              className="bg-zinc-950/92 border border-white/15 rounded-xl px-3 py-2 flex items-center justify-between gap-2.5"
            >
              {/* Driver Status & Wear */}
              <div className="min-w-[140px] space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-white">
                    P{car.position} · {car.shortName}
                  </span>
                  <span
                    className="px-1.5 py-0.5 rounded text-[10px] font-mono-tabular font-bold text-zinc-950"
                    style={{ backgroundColor: getTireCompoundColor(car.compound) }}
                  >
                    {compoundShort(car.compound)} {Math.round(car.tireWear)}%
                  </span>
                </div>
                <div className="flex items-center gap-2 text-[10px] font-mono-tabular text-zinc-400">
                  <span className="flex items-center gap-0.5">
                    <Fuel className="w-3 h-3 text-amber-400" />
                    {car.fuelLaps.toFixed(1)}g
                  </span>
                  <span className="flex items-center gap-0.5">
                    <Wrench className="w-3 h-3 text-sky-400" />
                    {Math.round(car.carCondition)}%
                  </span>
                  <span className="flex items-center gap-0.5">
                    <Gauge className="w-3 h-3 text-rose-400" />
                    {Math.round(car.tireTemp)}°C
                  </span>
                </div>
              </div>

              {/* Pace & Engine Controls */}
              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-0.5">
                  {(['CONSERVATIVO', 'NEUTRO', 'SPINGI', 'ATTACCO'] as const).map((m) => (
                    <button
                      key={m}
                      onClick={() => updatePlayerCar(slot, (c) => ({ ...c, paceMode: m }))}
                      className={`px-1.5 py-0.5 rounded text-[9px] font-semibold cursor-pointer ${
                        car.paceMode === m ? 'bg-rose-600 text-white' : 'bg-zinc-800 text-zinc-400'
                      }`}
                    >
                      {m.slice(0, 4)}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-0.5">
                  {(['RISPARMIO', 'NORMALE', 'SORPASSO'] as const).map((e) => (
                    <button
                      key={e}
                      onClick={() => updatePlayerCar(slot, (c) => ({ ...c, engineMode: e }))}
                      className={`px-2 py-0.5 rounded text-[9px] font-semibold cursor-pointer ${
                        car.engineMode === e ? 'bg-sky-600 text-white' : 'bg-zinc-800 text-zinc-400'
                      }`}
                    >
                      {e.slice(0, 5)}
                    </button>
                  ))}
                </div>
              </div>

              {/* Pit Stop Window & Call to Pit */}
              <div className="flex items-center gap-1.5">
                <div className="flex flex-col gap-1">
                  <div className="flex items-center gap-0.5">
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
                        className={`w-5 h-5 rounded text-[10px] font-mono-tabular font-bold border cursor-pointer ${
                          car.nextCompound === tc ? 'border-white scale-105' : 'border-transparent opacity-60'
                        }`}
                        style={{ backgroundColor: getTireCompoundColor(tc), color: '#09090b' }}
                      >
                        {compoundShort(tc)}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => updatePlayerCar(slot, (c) => ({ ...c, repairInPit: !c.repairInPit }))}
                      className={`px-1.5 py-0.5 rounded text-[9px] font-medium border cursor-pointer ${
                        car.repairInPit
                          ? 'bg-amber-600/30 border-amber-500 text-amber-300'
                          : 'bg-zinc-900 border-white/10 text-zinc-400'
                      }`}
                    >
                      {car.repairInPit ? 'Ripara: SÌ' : 'Ripara: NO'}
                    </button>

                    {refuelingAllowed ? (
                      <div className="flex items-center gap-0.5 bg-zinc-900 border border-white/10 rounded px-1 py-0.5 text-[9px] font-mono-tabular">
                        <button
                          onClick={() =>
                            updatePlayerCar(slot, (c) => ({
                              ...c,
                              nextFuelLaps: Math.max(0, c.nextFuelLaps - 1),
                            }))
                          }
                          className="px-1 text-zinc-300 hover:text-white cursor-pointer"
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
                          className="px-1 text-zinc-300 hover:text-white cursor-pointer"
                        >
                          +
                        </button>
                      </div>
                    ) : (
                      <span
                        title="Rifornimenti bloccati dal regolamento GMA"
                        className="px-1.5 py-0.5 rounded text-[9px] font-medium bg-zinc-900/70 border border-white/5 text-zinc-500"
                      >
                        Carb: GMA Off
                      </span>
                    )}
                  </div>
                </div>

                <button
                  disabled={car.retired || car.inPitLane}
                  onClick={() =>
                    updatePlayerCar(slot, (c) => ({ ...c, pitRequested: !c.pitRequested }))
                  }
                  className={`px-3 py-2.5 rounded-lg text-[11px] font-bold whitespace-nowrap cursor-pointer disabled:opacity-45 flex items-center gap-1 ${
                    car.retired
                      ? 'bg-zinc-800 text-rose-400'
                      : car.pitRequested
                        ? 'bg-emerald-600 text-white'
                        : 'bg-rose-600 hover:bg-rose-500 text-white'
                  }`}
                >
                  {car.retired ? (
                    car.retireReason?.includes('Carburante')
                      ? 'NO FUEL'
                      : car.retireReason?.includes('Incidente')
                        ? 'CRASH'
                        : 'GUASTO'
                  ) : car.pitRequested ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      BOX OK
                    </>
                  ) : (
                    'CHIAMA AI BOX'
                  )}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
