import {
  CareerState,
  PartType,
  RaceCarTelemetry,
  RaceWeekendSetupState,
  TireCompound,
  WeatherCondition,
} from '../types/game';
import {
  calculatePitStopMetrics,
  getActiveRaceLineup,
  getCarRatingForSlot,
  getChassisProfile,
  getCurrentCircuit,
  getDriverOverall,
  getMaxFuelLapsForRule,
  getPartLabel,
  getPlayerTeam,
  getTierRaceDrivers,
  getTierRegulations,
  isDryCompound,
  isGmaRuleActive,
} from './careerEngine';

export type SafetyCarType = 'NONE' | 'VSC' | 'SC';

export interface RaceSimulationContext {
  scType: SafetyCarType;
  scLapsRemaining: number;
  scEventsCount: number;
  crashesCount: number;
  raceTimeSec: number;
  raceHadRain?: boolean;
  sessionCheckeredFlag?: boolean;
  playerKnowledge?: [number, number];
  lastEventMessage?: string | null;
  lastEventType?: 'WING_DAMAGE' | 'CRASH' | 'MECHANICAL_DNF' | 'CRITICAL_PART' | 'SC' | 'VSC' | null;
  lastEventAtRaceSec?: number;
}

export function computePracticeQualiLapTime(
  career: CareerState,
  driverId: string,
  compound: TireCompound,
  weather: WeatherCondition,
  setupFeelingPct?: number,
  paceMode: RaceCarTelemetry['paceMode'] = 'NEUTRO',
  engineMode: RaceCarTelemetry['engineMode'] = 'NORMALE'
): number {
  const team = getPlayerTeam(career);
  const circuit = getCurrentCircuit(career);
  const lineup = getActiveRaceLineup(career);
  const drv =
    career.drivers.find((d) => d.id === driverId) ??
    (lineup.slot1Driver.id === driverId
      ? lineup.slot1Driver
      : lineup.slot2Driver.id === driverId
        ? lineup.slot2Driver
        : undefined);
  const drvTeam = career.teams.find((t) => t.id === drv?.teamId) ?? team;
  const isP = drvTeam.id === team.id;
  const slot = isP
    ? driverId === (career.activeRaceWeekend?.slot1DriverId ?? lineup.slot1Driver.id)
      ? 1
      : 2
    : drv?.role === 'STARTER_1'
      ? 1
      : 2;
  const carAvg = isP
    ? getCarRatingForSlot(career, slot)
    : Math.round(Object.values(drvTeam.carBaseStats).reduce((a, b) => a + b, 0) / 6);

  const drvPace = drv
    ? (drv.attributes.frenata + drv.attributes.curva + drv.attributes.rettilineo) / 3
    : 12;
  const baseLap = 74 + circuit.lengthKm * 2.2;
  const isWetTrack =
    weather === WeatherCondition.LIGHT_RAIN || weather === WeatherCondition.HEAVY_RAIN;

  const setupBonus = isP
    ? ((setupFeelingPct ?? 75) - 75) * 0.048
    : 0.35;
  const traitBonus = drv?.traits.includes('Qualificatore Nato') ? 0.38 : 0;

  let compoundBonus = 0;
  if (!isWetTrack) {
    if (compound === TireCompound.SOFT) compoundBonus = 0.72;
    else if (compound === TireCompound.MEDIUM) compoundBonus = 0.24;
    else if (compound === TireCompound.HARD) compoundBonus = -0.25;
    else compoundBonus = -4.8;
  } else if (weather === WeatherCondition.LIGHT_RAIN) {
    if (compound === TireCompound.INTERMEDIATE) compoundBonus = 0.45;
    else if (compound === TireCompound.WET) compoundBonus = -0.35;
    else compoundBonus = -5.5;
  } else {
    if (compound === TireCompound.WET) compoundBonus = 0.55;
    else if (compound === TireCompound.INTERMEDIATE) compoundBonus = -0.65;
    else compoundBonus = -7.5;
  }

  const paceBonus =
    paceMode === 'ATTACCO'
      ? 0.28
      : paceMode === 'SPINGI'
        ? 0.14
        : paceMode === 'CONSERVATIVO'
          ? -0.26
          : 0;
  const engineBonus =
    engineMode === 'SORPASSO' ? 0.18 : engineMode === 'RISPARMIO' ? -0.18 : 0;

  const wetTrackPenalty = isWetTrack ? (weather === WeatherCondition.HEAVY_RAIN ? 4.4 : 2.3) : 0;
  const rand = (Math.random() - 0.5) * 0.52;

  const lapSec =
    baseLap +
    wetTrackPenalty -
    carAvg * 0.08 -
    drvPace * 0.19 -
    setupBonus -
    traitBonus -
    compoundBonus -
    paceBonus -
    engineBonus +
    rand;
  return Number(Math.max(52, lapSec).toFixed(3));
}

export function createInitialRaceCars(
  career: CareerState,
  weekend: RaceWeekendSetupState,
  qualiCompound: TireCompound
): RaceCarTelemetry[] {
  const circuit = getCurrentCircuit(career);
  const playerTeam = getPlayerTeam(career);
  const lineup = getActiveRaceLineup(career);
  const slot1Id = weekend.slot1DriverId ?? lineup.slot1Driver.id;
  const activeTierDrivers = getTierRaceDrivers(career, playerTeam.tier);
  const driverLookup = new Map(
    [...career.drivers, ...activeTierDrivers, lineup.slot1Driver, lineup.slot2Driver].map((d) => [
      d.id,
      d,
    ])
  );
  const tierRegs = getTierRegulations(career, playerTeam.tier);
  const refuelingAllowed = tierRegs.fuelRule !== 'BANNED';
  const maxFuelLaps = getMaxFuelLapsForRule(circuit.laps, tierRegs.fuelRule);
  const startWeather = weekend.forecast[0];
  const isDryStart =
    startWeather !== WeatherCondition.LIGHT_RAIN && startWeather !== WeatherCondition.HEAVY_RAIN;
  const startCompound =
    startWeather === WeatherCondition.HEAVY_RAIN
      ? TireCompound.WET
      : startWeather === WeatherCondition.LIGHT_RAIN
        ? TireCompound.INTERMEDIATE
        : qualiCompound;

  const gridDrivers = weekend.gridOrder
    .map((id) => driverLookup.get(id))
    .filter(Boolean);

  const partKeys = Object.values(PartType);
  const startFuel = refuelingAllowed
    ? Math.min(maxFuelLaps, Math.max(4, Math.ceil(maxFuelLaps * 0.9)))
    : circuit.laps;
  const defaultPitFuel = refuelingAllowed
    ? Math.max(2, Math.min(maxFuelLaps, Math.ceil(circuit.laps - startFuel + 1)))
    : 0;

  return gridDrivers.map((d, idx) => {
    const drv = d!;
    const tm = career.teams.find((t) => t.id === drv.teamId)!;
    const isP = tm.id === career.playerTeamId;
    const slot = isP ? (drv.id === slot1Id ? 1 : 2) : null;
    const pos = idx + 1;

    const qualiTireRaw = weekend.qualifyingTireByDriver?.[drv.id];
    const qualiDryLock =
      tierRegs.tireRule === 'TOP10_QUALI_TIRE' && isDryStart && pos <= 10
        ? qualiTireRaw && isDryCompound(qualiTireRaw)
          ? qualiTireRaw
          : TireCompound.SOFT
        : null;

    const comp = qualiDryLock
      ? qualiDryLock
      : isP
        ? startCompound
        : startWeather === WeatherCondition.HEAVY_RAIN
          ? TireCompound.WET
          : startWeather === WeatherCondition.LIGHT_RAIN
            ? TireCompound.INTERMEDIATE
            : idx % 3 === 0
              ? TireCompound.MEDIUM
              : TireCompound.SOFT;

    const partHealth = {} as Record<PartType, number>;
    if (isP && slot) {
      const equipped = career.parts.filter((p) => p.equippedOn === slot);
      partKeys.forEach((pt) => {
        partHealth[pt] = equipped.find((p) => p.type === pt)?.reliability ?? 72;
      });
    } else {
      const baseHealth = Math.max(68, Math.min(95, 72 + Math.round(tm.hqLevelAvg * 4.2)));
      partKeys.forEach((pt, pIdx) => {
        partHealth[pt] = Math.min(98, baseHealth + ((idx + pIdx) % 7) - 3);
      });
    }
    const avgCondition = Math.round(
      partKeys.reduce((sum, pt) => sum + partHealth[pt], 0) / partKeys.length
    );
    const minPart = Math.min(...Object.values(partHealth));

    return {
      driverId: drv.id,
      driverName: drv.name,
      shortName: drv.shortName,
      teamId: tm.id,
      teamName: tm.name,
      teamShortCode: tm.shortCode,
      livery: tm.livery,
      isPlayer: isP,
      playerSlot: slot,
      position: pos,
      lap: 1,
      trackProgress: -0.005 - idx * 0.0045,
      smoothLateral: idx % 2 === 0 ? -0.65 : 0.65,
      currentSpeed: 0,
      speedKmh: 0,
      totalTimeSec: 0,
      lastLapSec: 0,
      bestLapSec: 0,
      compound: comp,
      tireWear: 100,
      tireTemp: 76,
      fuelLaps: Number(startFuel.toFixed(2)),
      carCondition: avgCondition,
      paceMode: 'NEUTRO',
      engineMode: 'NORMALE',
      inPitLane: false,
      pitPhase: 'NONE',
      pitTimerSec: 0,
      pitRequested: false,
      nextCompound: comp,
      nextFuelLaps: defaultPitFuel,
      repairInPit: false,
      pitStopsCount: 0,
      retired: false,
      partHealth,
      initialPartHealth: { ...partHealth },
      frontWingDamaged: false,
      hasCriticalPart: minPart < 25,
      criticalPartWarning:
        minPart < 25 ? '⚠️ Componente critico: rientra ai box per riparare' : null,
      incidentReason: null,
      usedDryCompounds: isDryCompound(comp) ? [comp] : [],
      ersCharge: tierRegs.ersAllowed ? 100 : 0,
      ersBoostActive: false,
      outOfFuelLimp: false,
      penaltySec: 0,
      penaltyReason: null,
      qualifyingStartLockedCompound: qualiDryLock,
    };
  });
}

export const BASE_LAP_SECONDS = 45.0;
export const FUEL_LITERS_PER_LAP = 2.15;

export function getTireCompoundWearBase(
  compound: TireCompound,
  isWetTrack: boolean
): number {
  switch (compound) {
    case TireCompound.SOFT:
      return 1.48;
    case TireCompound.MEDIUM:
      return 0.95;
    case TireCompound.HARD:
      return 0.66;
    case TireCompound.INTERMEDIATE:
      return isWetTrack ? 0.92 : 1.65;
    case TireCompound.WET:
      return isWetTrack ? 0.78 : 2.1;
  }
}

export function getPaceWearMult(paceMode: RaceCarTelemetry['paceMode']): number {
  if (paceMode === 'ATTACCO') return 1.42;
  if (paceMode === 'SPINGI') return 1.2;
  if (paceMode === 'CONSERVATIVO') return 0.72;
  return 1.0;
}

export function getEngineFuelMult(engineMode: RaceCarTelemetry['engineMode']): number {
  if (engineMode === 'SORPASSO') return 1.22;
  if (engineMode === 'RISPARMIO') return 0.8;
  return 1.0;
}

export function estimateFuelTelemetry(
  car: RaceCarTelemetry,
  career: CareerState,
  totalRaceLaps: number
): {
  fuelLiters: number;
  estimatedLaps: number;
  lapsRemaining: number;
  deltaLaps: number;
  status: 'OK' | 'WARN' | 'CRITICAL';
  barPct: number;
} {
  const chassis = getChassisProfile(career);
  const chassisFuelMult = car.isPlayer
    ? Math.max(0.8, 1 - (chassis.fuelEfficiency - 3) * 0.07)
    : 1.0;
  const burnPerLap = getEngineFuelMult(car.engineMode) * chassisFuelMult;
  const fuelLiters = Math.max(0, car.fuelLaps * FUEL_LITERS_PER_LAP);
  const estimatedLaps = Math.max(0, car.fuelLaps / Math.max(0.1, burnPerLap));
  const lapsRemaining = Math.max(
    0,
    totalRaceLaps - (car.lap - 1) - Math.max(0, car.trackProgress)
  );
  const deltaLaps = estimatedLaps - lapsRemaining;
  const status: 'OK' | 'WARN' | 'CRITICAL' =
    deltaLaps < 0 ? 'CRITICAL' : deltaLaps < 1.0 ? 'WARN' : 'OK';
  const refCapacity = Math.max(1, Math.min(totalRaceLaps + 1.5, Math.max(lapsRemaining + 2, totalRaceLaps * 0.55)));
  const barPct = Math.max(0, Math.min(100, (estimatedLaps / refCapacity) * 100));
  return { fuelLiters, estimatedLaps, lapsRemaining, deltaLaps, status, barPct };
}

export function estimateTireLifeTelemetry(
  car: RaceCarTelemetry,
  career: CareerState,
  activeWeather: WeatherCondition
): {
  wearPct: number;
  avgRemainingLaps: number;
  minLaps: number;
  maxLaps: number;
  rangeLabel: string;
  status: 'OK' | 'WARN' | 'CRITICAL';
} {
  const circuit = getCurrentCircuit(career);
  const chassis = getChassisProfile(career);
  const isWetTrack =
    activeWeather === WeatherCondition.LIGHT_RAIN ||
    activeWeather === WeatherCondition.HEAVY_RAIN;
  const chassisWearMult = car.isPlayer
    ? Math.max(0.78, 1 - (chassis.tyreWear - 3) * 0.08)
    : 1.0;
  const tempWearMult = car.tireTemp > 102 ? 1.18 : car.tireTemp < 65 ? 1.08 : 1.0;
  const wearPerLap =
    6.5 *
    getTireCompoundWearBase(car.compound, isWetTrack) *
    getPaceWearMult(car.paceMode) *
    (circuit.keyStats.usuraGomme * 0.3) *
    chassisWearMult *
    tempWearMult;

  const wearPct = Math.max(0, Math.min(100, Math.round(car.tireWear)));
  const usablePct = Math.max(0, car.tireWear - 20);
  const avgRemainingLaps = usablePct / Math.max(0.5, wearPerLap);

  const rawMin = avgRemainingLaps * 0.88;
  const rawMax = avgRemainingLaps * 1.12;
  let minLaps: number;
  let maxLaps: number;
  let rangeLabel: string;

  if (car.tireWear <= 20 || avgRemainingLaps < 0.2) {
    minLaps = 0;
    maxLaps = 0;
    rangeLabel = '0 giri';
  } else if (avgRemainingLaps < 2.5) {
    minLaps = Math.max(0, Number(rawMin.toFixed(1)));
    maxLaps = Math.max(minLaps, Number(rawMax.toFixed(1)));
    rangeLabel = `~${minLaps.toFixed(1)}-${maxLaps.toFixed(1)}g`;
  } else {
    minLaps = Math.max(1, Math.floor(rawMin));
    maxLaps = Math.max(minLaps + 1, Math.ceil(rawMax));
    rangeLabel = `~${minLaps}-${maxLaps} giri`;
  }

  const status: 'OK' | 'WARN' | 'CRITICAL' =
    avgRemainingLaps < 1.5 ? 'CRITICAL' : avgRemainingLaps < 3.0 ? 'WARN' : 'OK';

  return { wearPct, avgRemainingLaps, minLaps, maxLaps, rangeLabel, status };
}

export function stepRaceSimulationTick(
  cars: RaceCarTelemetry[],
  career: CareerState,
  forecast: WeatherCondition[],
  simCtx: RaceSimulationContext,
  dt: number,
  nowMs: number,
  autoAiRefuel = true,
  getCornerBrakeFactor?: (trackProgress: number) => number,
  trackLengthMeters?: number,
  sessionMode: 'PRACTICE' | 'QUALIFYING' | 'RACE' = 'RACE'
): {
  sortedCars: RaceCarTelemetry[];
  activeWeather: WeatherCondition;
  leaderLap: number;
  leaderFinished: boolean;
} {
  const circuit = getCurrentCircuit(career);
  const playerTeam = getPlayerTeam(career);
  const baseLapDuration = BASE_LAP_SECONDS;
  const totalTrackLength = Math.max(500, trackLengthMeters ?? circuit.lengthKm * 1000);
  const baseRealLap = 74 + circuit.lengthKm * 2.2;
  const isRaceMode = sessionMode === 'RACE';

  simCtx.raceTimeSec += dt;

  const topCar = cars.find((c) => !c.retired) ?? cars[0];
  const progressRatio = topCar
    ? Math.max(0, Math.min(0.99, (topCar.lap - 1 + topCar.trackProgress) / circuit.laps))
    : 0;
  const forecastIdx = Math.min(3, Math.floor(progressRatio * 4));
  const activeWeather = forecast[forecastIdx] ?? forecast[0];
  const isWetTrack =
    activeWeather === WeatherCondition.LIGHT_RAIN ||
    activeWeather === WeatherCondition.HEAVY_RAIN;
  if (isWetTrack && isRaceMode) {
    simCtx.raceHadRain = true;
  }

  const tierRegs = getTierRegulations(career, playerTeam.tier);
  const refuelingAllowed = tierRegs.fuelRule !== 'BANNED';
  const maxFuelLaps = getMaxFuelLapsForRule(circuit.laps, tierRegs.fuelRule);
  const tyreWarmupBan = isGmaRuleActive(career, 'TYRE_WARMUP_BAN', playerTeam.tier);
  const pitMetrics = calculatePitStopMetrics(career);
  const chassis = getChassisProfile(career);
  const raceEngineers = career.staff.filter(
    (s) => s.teamId === career.playerTeamId && s.role === 'RACE_ENGINEER'
  );

  const p1Rating = getCarRatingForSlot(career, 1);
  const p2Rating = getCarRatingForSlot(career, 2);
  const partKeys = Object.values(PartType);

  let maxLap = 1;
  let leaderFinished = false;
  const safetyCarActive = simCtx.scLapsRemaining > 0;
  const leaderCar = topCar;
  const leaderProgTotal = leaderCar ? leaderCar.lap + leaderCar.trackProgress : 1;

  cars.forEach((car) => {
    if (car.retired) return;

    // 1. Handle Pit Stop States
    if (car.inPitLane) {
      car.totalTimeSec += dt * (baseRealLap / baseLapDuration);
      if (car.pitPhase === 'ENTERING') {
        const pitSpeedMs = (totalTrackLength / baseLapDuration) * 0.55;
        car.currentSpeed = pitSpeedMs;
        car.trackProgress += (pitSpeedMs * dt) / totalTrackLength;
        car.speedKmh = 80;
        if (car.trackProgress >= 0.995 || car.trackProgress < 0.05) {
          car.pitPhase = 'STOPPED';
          if (!isRaceMode) {
            car.pitRequested = false;
            car.onOutLap = false;
            car.stintLapsDone = 0;
            car.pitTimerSec =
              car.isPlayer || car.eliminatedInStage
                ? 0
                : sessionMode === 'QUALIFYING'
                  ? 14 + Math.random() * 14
                  : 8 + Math.random() * 10;
          } else {
            const activeCrew = career.pitCrewRoster?.filter((m) => m.role !== 'RESERVE') ?? [];
            const repairMechs = activeCrew.filter(
              (m) => m.specialty === 'Riparazioni' || m.role === 'REPAIR_1' || m.role === 'REPAIR_2'
            );
            const avgRepairSkill =
              repairMechs.length > 0
                ? repairMechs.reduce((sum, m) => sum + (m.speed + m.consistency) * 0.5, 0) /
                  repairMechs.length
                : 10;
            const repairRatio = Math.max(0, Math.min(1, (avgRepairSkill - 1) / 19));

            const baseStop = car.isPlayer ? Math.max(1.1, Number(pitMetrics.estStopTime)) : 2.1;
            const errorChance = car.isPlayer ? pitMetrics.estErrorPct : 5;
            const errorOccurred = Math.random() * 100 < errorChance;
            const errorPenaltySec = errorOccurred ? Number((2.5 + Math.random() * 1.5).toFixed(1)) : 0;
            const errorReasons = [
              'Errore pistola pneumatico',
              'Dado ruota incastrato',
              'Rilascio lento dal cric',
              'Ritardo cambio anteriore',
            ];
            const errorLabel = errorOccurred
              ? `${errorReasons[Math.floor(Math.random() * errorReasons.length)]} (+${errorPenaltySec.toFixed(1)}s)`
              : null;

            const allowedAddedLaps =
              refuelingAllowed && car.nextFuelLaps > 0
                ? Math.max(0, Math.min(car.nextFuelLaps, maxFuelLaps - car.fuelLaps))
                : 0;
            const fuelAddSec = Number((allowedAddedLaps * 0.06).toFixed(2));

            // Mechanics automatically repair critical (<25%) parts or damaged front wing (+3.5s .. +4.5s)
            const criticalPartsCount = car.partHealth
              ? partKeys.filter((pt) => car.partHealth![pt] < 25).length
              : 0;
            const damagedPartsCount = car.partHealth
              ? partKeys.filter((pt) => car.partHealth![pt] < 55).length
              : 0;
            const autoNeedsRepair = Boolean(car.frontWingDamaged) || criticalPartsCount > 0;
            if (autoNeedsRepair) {
              car.repairInPit = true;
            }
            const repairDuration = car.repairInPit
              ? Number(
                  (
                    3.5 +
                    (1 - repairRatio) * 0.7 +
                    Math.min(0.3, Math.max(0, Math.max(criticalPartsCount, damagedPartsCount) - 1) * 0.15)
                  ).toFixed(2)
                )
              : 0;

            const totalStopSec = Number((baseStop + errorPenaltySec + fuelAddSec + repairDuration).toFixed(2));
            car.pitTimerSec = totalStopSec;
            car.lastPitStopDurationSec = totalStopSec;
            car.lastPitStopError = errorLabel;
            car.lastPitStopAtRaceSec = simCtx.raceTimeSec;
          }
        }
      } else if (car.pitPhase === 'STOPPED') {
        car.currentSpeed = 0;
        car.speedKmh = 0;
        if (isRaceMode) {
          car.pitTimerSec -= dt;
        } else if (!car.isPlayer && !car.eliminatedInStage && !simCtx.sessionCheckeredFlag) {
          car.pitTimerSec -= dt;
          if (car.pitTimerSec <= 0) {
            const aiDryComp =
              sessionMode === 'QUALIFYING'
                ? TireCompound.SOFT
                : Math.random() < 0.65
                  ? TireCompound.SOFT
                  : TireCompound.MEDIUM;
            const aiComp =
              activeWeather === WeatherCondition.HEAVY_RAIN
                ? TireCompound.WET
                : activeWeather === WeatherCondition.LIGHT_RAIN
                  ? TireCompound.INTERMEDIATE
                  : aiDryComp;
            car.compound = aiComp;
            car.nextCompound = aiComp;
            car.tireWear = 100;
            car.tireTemp = tyreWarmupBan ? 60 : 76;
            car.pitRequested = false;
            car.onOutLap = true;
            car.stintLapsDone = 0;
            car.targetRunLaps = sessionMode === 'QUALIFYING' ? 1 : 2;
            car.finishedFlagLap = false;
            car.pitPhase = 'EXITING';
            car.trackProgress = 0.01;
            car.currentSpeed = 12;
            car.speedKmh = 80;
          }
        } else {
          // Player cars & eliminated drivers stay parked in BOX until sent out manually (or stage ends)
          car.pitTimerSec = Math.max(0, car.pitTimerSec);
        }
        if (isRaceMode && car.pitTimerSec <= 0) {
          car.compound = car.nextCompound;
          if (isDryCompound(car.compound)) {
            const used = new Set(car.usedDryCompounds ?? []);
            used.add(car.compound);
            car.usedDryCompounds = Array.from(used);
          }
          car.tireWear = 100;
          car.tireTemp = tyreWarmupBan ? 58 : 74;
          if (refuelingAllowed && car.nextFuelLaps > 0) {
            car.fuelLaps = Math.min(maxFuelLaps, Number((car.fuelLaps + car.nextFuelLaps).toFixed(2)));
            if (car.fuelLaps > 0.05) {
              car.outOfFuelLimp = false;
            }
          }
          const repairHeal = car.isPlayer ? 42 + (chassis.repairability - 3) * 5 : 42;
          if (car.repairInPit && car.partHealth) {
            partKeys.forEach((pt) => {
              const isWing = pt === PartType.ALETTONE_ANT && car.frontWingDamaged;
              if (car.partHealth![pt] < 75 || isWing) {
                car.partHealth![pt] = isWing
                  ? Math.min(100, Math.max(76, car.partHealth![pt] + repairHeal))
                  : Math.min(100, Math.max(66, car.partHealth![pt] + repairHeal));
              }
            });
            car.carCondition = Math.round(
              partKeys.reduce((sum, pt) => sum + car.partHealth![pt], 0) / partKeys.length
            );
          } else if (car.repairInPit) {
            car.carCondition = Math.min(100, car.carCondition + repairHeal);
          }
          if (car.repairInPit) {
            car.frontWingDamaged = false;
            car.hasCriticalPart = false;
            car.criticalPartWarning = null;
          }
          car.pitRequested = false;
          car.repairInPit = false;
          car.pitStopsCount += 1;
          car.pitPhase = 'EXITING';
        }
      } else if (car.pitPhase === 'EXITING') {
        const exitSpeedMs = (totalTrackLength / baseLapDuration) * 0.65;
        car.currentSpeed = exitSpeedMs;
        car.trackProgress += (exitSpeedMs * dt) / totalTrackLength;
        car.speedKmh = 80;
        if (!isRaceMode) {
          car.onOutLap = true;
        }
        if (car.trackProgress >= 0.08 && car.trackProgress < 0.5) {
          car.inPitLane = false;
          car.pitPhase = 'NONE';
        }
      }
      if (car.trackProgress >= 1) {
        car.trackProgress -= 1;
        car.lap += 1;
        if (car.position === 1 && simCtx.scLapsRemaining > 0) {
          simCtx.scLapsRemaining = Math.max(0, simCtx.scLapsRemaining - 1);
          if (simCtx.scLapsRemaining === 0) simCtx.scType = 'NONE';
        }
      }
      if (car.lap > maxLap) maxLap = car.lap;
      return;
    }

    // 2. Calculate pace & reliability modifiers
    const drv = career.drivers.find((d) => d.id === car.driverId);
    const drvOvr = drv ? getDriverOverall(drv) : 12;
    const tm = career.teams.find((t) => t.id === car.teamId)!;
    const carPerf = car.isPlayer
      ? car.playerSlot === 1
        ? p1Rating
        : p2Rating
      : Math.round(Object.values(tm.carBaseStats).reduce((a, b) => a + b, 0) / 6);

    const compoundGrip =
      car.compound === TireCompound.SOFT
        ? 1.012
        : car.compound === TireCompound.MEDIUM
          ? 1.004
          : car.compound === TireCompound.HARD
            ? 0.996
            : car.compound === TireCompound.INTERMEDIATE
              ? isWetTrack
                ? 1.012
                : 0.92
              : isWetTrack
                ? 1.015
                : 0.86;

    const wetPenalty =
      isWetTrack &&
      car.compound !== TireCompound.INTERMEDIATE &&
      car.compound !== TireCompound.WET
        ? 0.8
        : 1.0;

    // Scan closest ahead/behind cars once for AI racecraft modes, slipstream, and non-zeroing traffic damping
    let closestAheadGap = Infinity;
    let closestBehindGap = Infinity;
    let closestSameLaneGap = Infinity;
    let closestSameLaneAhead: RaceCarTelemetry | null = null;
    if (!car.inPitLane && !car.retired) {
      const myU = ((car.trackProgress % 1) + 1) % 1;
      const myLat = car.smoothLateral ?? 0;
      for (let oi = 0; oi < cars.length; oi++) {
        const other = cars[oi];
        if (other.driverId === car.driverId || other.retired || other.inPitLane) continue;
        const otherU = ((other.trackProgress % 1) + 1) % 1;
        let dU = otherU - myU;
        if (dU < 0) dU += 1;
        const gapMeters = dU * totalTrackLength;
        if (gapMeters > 0 && gapMeters <= 30) {
          if (gapMeters < closestAheadGap) {
            closestAheadGap = gapMeters;
          }
          const otherLat = other.smoothLateral ?? 0;
          if (Math.abs(otherLat - myLat) < 1.65 && gapMeters < closestSameLaneGap) {
            closestSameLaneGap = gapMeters;
            closestSameLaneAhead = other;
          }
        }
        const behindMeters = (1 - dU) * totalTrackLength;
        if (behindMeters > 0 && behindMeters < closestBehindGap && behindMeters <= 30) {
          closestBehindGap = behindMeters;
        }
      }
    }

    const drvConc = drv?.attributes.difesa ?? 12; // Concentrazione (1-20)
    const drvCost = drv?.attributes.costanza ?? 12; // Costanza (1-20)
    const drvSorp = drv?.attributes.sorpasso ?? 12;
    const drvPurePace = drv
      ? (drv.attributes.frenata + drv.attributes.curva + drv.attributes.rettilineo) / 3
      : drvOvr;

    // Deterministic half-lap hash per driver & race weekend so rhythm & AI calls hold steady across ticks within each half-lap
    const halfLapIdx = Math.floor(Math.max(0, car.lap - 1 + car.trackProgress) * 2);
    let drvHash = 2166136261;
    for (let hi = 0; hi < car.driverId.length; hi++) {
      drvHash ^= car.driverId.charCodeAt(hi);
      drvHash = Math.imul(drvHash, 16777619);
    }
    const raceSeed = Math.imul(career.day + 17, 374761393) ^ Math.imul(career.currentRoundIndex + 3, 668265263);
    const mixA = Math.imul(drvHash ^ raceSeed ^ Math.imul(halfLapIdx + 1, 2654435761), 2246822519) >>> 0;
    const mixB = Math.imul(mixA ^ Math.imul(halfLapIdx + 11, 3266489917), 668265263) >>> 0;
    const halfRandA = (mixA % 10000) / 10000; // 0..1
    const halfRandB = (mixB % 10000) / 10000; // 0..1
    const aiStrategyRoll = mixA % 100;

    // Dynamic AI mode variation (actively spread across ATTACCO, SPINGI, NEUTRO, CONSERVATIVO + SORPASSO)
    if (!car.isPlayer && isRaceMode) {
      if (
        safetyCarActive ||
        car.outOfFuelLimp ||
        car.hasCriticalPart ||
        car.tireWear < 30 ||
        car.fuelLaps < 2.2
      ) {
        car.paceMode = 'CONSERVATIVO';
        car.engineMode = 'RISPARMIO';
        car.ersBoostActive = false;
      } else if (car.lap <= 2) {
        // Opening 2 laps: natural spread between aggressive starters, pushers, and cautious tyre-savers
        if ((drvSorp >= 14 && aiStrategyRoll < 52) || aiStrategyRoll < 28) {
          car.paceMode = 'ATTACCO';
          car.engineMode = 'SORPASSO';
        } else if (aiStrategyRoll < 64) {
          car.paceMode = 'SPINGI';
          car.engineMode = car.lap === 1 || closestAheadGap < 18 ? 'SORPASSO' : 'NORMALE';
        } else if (aiStrategyRoll < 88) {
          car.paceMode = 'NEUTRO';
          car.engineMode = 'NORMALE';
        } else {
          car.paceMode = 'CONSERVATIVO';
          car.engineMode = 'NORMALE';
        }
        if (
          tierRegs.ersAllowed &&
          (car.ersCharge ?? 0) > 45 &&
          closestAheadGap < 16 &&
          (car.paceMode === 'ATTACCO' || car.paceMode === 'SPINGI')
        ) {
          car.ersBoostActive = true;
        } else {
          car.ersBoostActive = false;
        }
      } else {
        // Mid/late race: prevent whole pack locking into identical ATTACCO+SORPASSO trains
        const inAttackWindow = closestAheadGap < 13 && car.tireWear > 44 && car.fuelLaps > 2.6;
        const underPressure = closestBehindGap < 9 && car.tireWear > 40;
        const needsTyreMgmt =
          car.tireWear < 54 ||
          (car.compound === TireCompound.SOFT && car.tireWear < 68 && aiStrategyRoll >= 58);

        if (inAttackWindow && (drvSorp >= 13 || aiStrategyRoll < 46)) {
          car.paceMode = aiStrategyRoll < 34 || drvSorp >= 15 ? 'ATTACCO' : 'SPINGI';
          car.engineMode = 'SORPASSO';
          car.ersBoostActive =
            tierRegs.ersAllowed && (car.ersCharge ?? 0) > 38 && closestAheadGap < 12 && aiStrategyRoll < 60;
        } else if (underPressure && aiStrategyRoll < 52) {
          car.paceMode = 'SPINGI';
          car.engineMode = closestBehindGap < 6.5 && aiStrategyRoll < 32 ? 'SORPASSO' : 'NORMALE';
          car.ersBoostActive =
            tierRegs.ersAllowed && (car.ersCharge ?? 0) > 48 && closestBehindGap < 6 && aiStrategyRoll < 35;
        } else {
          car.ersBoostActive = false;
          if (needsTyreMgmt || (drvCost >= 14 && aiStrategyRoll >= 72) || aiStrategyRoll >= 76) {
            car.paceMode = 'CONSERVATIVO';
            car.engineMode = car.fuelLaps < 4.5 || aiStrategyRoll >= 86 ? 'RISPARMIO' : 'NORMALE';
          } else if (aiStrategyRoll < 18 && car.tireWear > 58 && car.fuelLaps > 3.2) {
            car.paceMode = 'ATTACCO';
            car.engineMode = aiStrategyRoll < 9 ? 'SORPASSO' : 'NORMALE';
          } else if (aiStrategyRoll < 46 && car.tireWear > 48) {
            car.paceMode = 'SPINGI';
            car.engineMode = 'NORMALE';
          } else {
            car.paceMode = 'NEUTRO';
            car.engineMode = car.fuelLaps < 3.5 && aiStrategyRoll >= 55 ? 'RISPARMIO' : 'NORMALE';
          }
        }
      }
    }

    // Balanced Pace + Engine delta: clear lap-time spread across ATTACCO+SORPASSO vs CONSERVATIVO+RISPARMIO
    const paceMult =
      car.paceMode === 'ATTACCO'
        ? 1.0065
        : car.paceMode === 'SPINGI'
          ? 1.0032
          : car.paceMode === 'CONSERVATIVO'
            ? 0.9935
            : 1.0;

    const engMult =
      car.engineMode === 'SORPASSO'
        ? 1.0052
        : car.engineMode === 'RISPARMIO'
          ? 0.9958
          : 1.0;

    const tireDegPenalty = car.tireWear < 22 ? 0.91 : car.tireWear < 40 ? 0.96 : 1.0;
    const coldTirePenalty = car.tireTemp < 62 ? 0.992 : 1.0;
    const minPartHealth = car.partHealth
      ? Math.min(...Object.values(car.partHealth))
      : car.carCondition;
    const critSecLoss =
      minPartHealth < 25 ? 0.6 + ((25 - Math.max(0, minPartHealth)) / 25) * 0.9 : 0;
    const wingSecLoss = car.frontWingDamaged ? 1.4 : 0;
    const totalDmgSecLoss = Math.min(2.8, critSecLoss + wingSecLoss);
    const partPerfPenalty =
      totalDmgSecLoss > 0
        ? Math.max(0.84, 1 - totalDmgSecLoss / Math.max(60, baseRealLap))
        : minPartHealth < 35
          ? Math.max(0.95, 1 - (35 - minPartHealth) * 0.002)
          : 1.0;

    car.hasCriticalPart = minPartHealth < 25 || Boolean(car.frontWingDamaged);
    car.criticalPartWarning = car.frontWingDamaged
      ? '⚠️ Alettone danneggiato: -1.4s/giro'
      : minPartHealth < 25
        ? '⚠️ Componente critico: rientra ai box per riparare'
        : null;

    let scCap = 1.0;
    if (safetyCarActive) {
      if (simCtx.scType === 'VSC') {
        scCap = 0.74;
      } else {
        const myProgTotal = car.lap + car.trackProgress;
        const gapBehindLeaderProg = Math.max(0, leaderProgTotal - myProgTotal);
        if (car.position === 1 || gapBehindLeaderProg <= 0.014) {
          scCap = 0.60;
        } else {
          // Compress pack behind Safety Car smoothly without overtaking
          const catchBoost = Math.min(0.18, gapBehindLeaderProg * 2.4);
          scCap = 0.60 + catchBoost;
        }
      }
    }

    // ERS hybrid boost & battery regeneration
    let ersMult = 1.0;
    if (!tierRegs.ersAllowed) {
      car.ersBoostActive = false;
      car.ersCharge = 0;
    } else if (isRaceMode) {
      const curCharge = car.ersCharge ?? 100;
      if (car.ersBoostActive && curCharge > 0) {
        ersMult = 1.0085;
        car.ersCharge = Math.max(0, curCharge - dt * 11.5);
        if (car.ersCharge <= 0) car.ersBoostActive = false;
      } else {
        car.ersBoostActive = false;
        const regenRate =
          car.engineMode === 'RISPARMIO' ? 6.2 : car.paceMode === 'CONSERVATIVO' ? 5.0 : 3.2;
        car.ersCharge = Math.min(100, curCharge + dt * regenRate);
      }
    }

    const limpMult = isRaceMode && car.outOfFuelLimp ? 0.38 : 1.0;

    // Half-lap dynamic pace micro-variation: Concentrazione-based small errors (+0.15s..+0.35s) & push bursts (-0.20s)
    let halfLapPaceMult = 1.0;
    if (isRaceMode && !safetyCarActive && !car.outOfFuelLimp) {
      const mistakeProb = Math.min(
        0.42,
        Math.max(
          0.07,
          0.34 - drvConc * 0.013 + (car.paceMode === 'ATTACCO' ? 0.05 : 0) + (isWetTrack ? 0.06 : 0)
        )
      );
      const pushProb = Math.min(
        0.38,
        0.14 + drvCost * 0.0065 + (car.paceMode === 'ATTACCO' || car.paceMode === 'SPINGI' ? 0.07 : 0)
      );
      if (halfRandA < mistakeProb) {
        // +0.15s .. +0.35s lost over the half-lap (scaled to 45s sim lap / 22.5s half-lap)
        const secLoss = 0.15 + ((20 - drvConc) / 19) * 0.10 + halfRandB * 0.10;
        halfLapPaceMult = Math.max(0.982, 1 - secLoss / (baseLapDuration * 0.5));
      } else if (halfRandA > 1 - pushProb) {
        // Crisp push sector: -0.10s .. -0.20s gained over the half-lap
        const secGain = 0.10 + (drvCost / 20) * 0.04 + halfRandB * 0.06;
        halfLapPaceMult = 1 + secGain / (baseLapDuration * 0.5);
      } else {
        // Subtle natural rhythm jitter (±0.10s/lap) inversely scaled by Costanza
        const jitterAmp = 0.0032 * (1.25 - drvCost * 0.025);
        halfLapPaceMult = 1 + (halfRandB - 0.5) * 2 * jitterAmp;
      }
    }

    // Stronger car performance & driver skill pace weight (~0.8-1.5s/lap gap between top teams and midfield)
    const baseCarDriverFactor =
      0.868 + carPerf * 0.00125 + drvOvr * 0.0022 + drvPurePace * 0.0011;

    const speedFactor =
      baseCarDriverFactor *
      compoundGrip *
      wetPenalty *
      paceMult *
      engMult *
      ersMult *
      tireDegPenalty *
      coldTirePenalty *
      partPerfPenalty *
      halfLapPaceMult *
      scCap *
      limpMult;

    const cornerMult = getCornerBrakeFactor
      ? Math.max(0.32, Math.min(1.25, getCornerBrakeFactor(car.trackProgress)))
      : 1.0;

    // Progressive standing-start acceleration ramp over the first 2.5 seconds after lights out (RACE only)
    const launchT = Math.max(0, Math.min(1, simCtx.raceTimeSec / 2.5));
    const launchBase =
      !isRaceMode || simCtx.raceTimeSec >= 2.5 ? 1.0 : launchT * (2 - launchT);
    const launchStartDelta =
      isRaceMode && simCtx.raceTimeSec < 4.0
        ? 0.96 + (drvOvr / 20) * 0.05 + (halfRandA - 0.5) * 0.03
        : 1.0;
    const launchRamp = launchBase * launchStartDelta;

    let targetSpeedMs =
      (totalTrackLength / baseLapDuration) * speedFactor * cornerMult * launchRamp;

    // Distance-graduated aerodynamic slipstream (8m..28m on fast sections) so packs don't glue into trains
    if (isRaceMode && cornerMult >= 0.90 && closestAheadGap >= 8.0 && closestAheadGap <= 28.0) {
      const slipT = 1 - (closestAheadGap - 8.0) / 20.0; // 1.0 at 8m -> 0.0 at 28m
      const slipGain = 0.007 + slipT * 0.011; // +0.7% .. +1.8%
      targetSpeedMs *= 1 + slipGain;
    }

    if (closestSameLaneAhead && closestSameLaneGap < 6.5) {
      const aheadSpeedMs = Math.max(
        0,
        closestSameLaneAhead.currentSpeed ?? closestSameLaneAhead.speedKmh / 3.6
      );
      if (aheadSpeedMs > 0 && aheadSpeedMs < targetSpeedMs) {
        const blockT = Math.max(0, Math.min(1, (6.5 - closestSameLaneGap) / 4.0));
        const smoothBlock = blockT * blockT * (3 - 2 * blockT);
        // Cap traffic speed blend at 0.50 so dirty air slows without zeroing out pace differences across the pack
        targetSpeedMs = targetSpeedMs + (aheadSpeedMs - targetSpeedMs) * (smoothBlock * 0.50);
      }
    }
    const prevSpeedMs = car.currentSpeed ?? 0;
    const accelRate = (targetSpeedMs < prevSpeedMs ? 4.2 : 2.3) * (car.accelCurve ?? 1.0);
    const speedSmoothAlpha = 1 - Math.exp(-accelRate * Math.min(0.1, dt));
    car.currentSpeed =
      !isRaceMode && prevSpeedMs === 0
        ? targetSpeedMs
        : prevSpeedMs + (targetSpeedMs - prevSpeedMs) * speedSmoothAlpha;
    const deltaProg = (car.currentSpeed * dt) / totalTrackLength;
    const prevProg = car.trackProgress;
    car.trackProgress += deltaProg;
    car.totalTimeSec += (dt / baseLapDuration) * (baseRealLap / Math.max(0.5, speedFactor));
    const baseSpeedRatio = Math.max(0, car.currentSpeed / Math.max(1, totalTrackLength / baseLapDuration));
    car.speedKmh = Math.round(Math.max(0, Math.min(342, 298 * baseSpeedRatio)));

    // Tire wear & temp & fuel burn
    const tempWearMult = car.tireTemp > 102 ? 1.18 : car.tireTemp < 65 ? 1.08 : 1.0;
    const wearRate =
      getTireCompoundWearBase(car.compound, isWetTrack) *
      getPaceWearMult(car.paceMode) *
      (circuit.keyStats.usuraGomme * 0.3) *
      tempWearMult;

    const chassisWearMult = car.isPlayer
      ? Math.max(0.78, 1 - (chassis.tyreWear - 3) * 0.08)
      : 1.0;
    const chassisFuelMult = car.isPlayer
      ? Math.max(0.8, 1 - (chassis.fuelEfficiency - 3) * 0.07)
      : 1.0;

    car.tireWear = Math.max(0, car.tireWear - deltaProg * 6.5 * wearRate * chassisWearMult);
    const minTempFloor = car.tireTemp < 66 ? 66 : 66;
    const targetTempDelta =
      car.tireTemp < 66
        ? 1.8
        : car.paceMode === 'ATTACCO'
          ? 4.0
          : car.paceMode === 'CONSERVATIVO'
            ? -1.8
            : 0.4;
    car.tireTemp = Math.min(118, Math.max(58, car.tireTemp + targetTempDelta * dt));
    if (car.tireTemp < minTempFloor && car.paceMode === 'CONSERVATIVO' && targetTempDelta < 0) {
      car.tireTemp = minTempFloor;
    }
    car.fuelLaps = Math.max(
      0,
      car.fuelLaps - deltaProg * getEngineFuelMult(car.engineMode) * chassisFuelMult
    );

    // Out-of-Fuel Limp-Home mode (visibly slows car down instead of silent disappearance)
    if (isRaceMode && car.fuelLaps <= 0.01) {
      car.fuelLaps = 0;
      car.outOfFuelLimp = true;
      if (!car.isPlayer && refuelingAllowed && !car.pitRequested && car.lap < circuit.laps) {
        car.pitRequested = true;
        car.nextFuelLaps = Math.max(2, Math.min(maxFuelLaps, circuit.laps - car.lap + 1));
      }
    } else if (car.fuelLaps > 0.05) {
      car.outOfFuelLimp = false;
    }
    if (!isRaceMode) {
      car.fuelLaps = Math.max(4, car.fuelLaps);
      car.tireWear = Math.max(35, car.tireWear);
      car.outOfFuelLimp = false;
    }

    // AI Pit Request logic (tires, wet mismatch, mandatory 2 dry compounds, or low fuel when refueling allowed)
    if (isRaceMode && !car.isPlayer && !car.pitRequested && car.lap < circuit.laps - 1) {
      const wrongWetTire =
        (activeWeather === WeatherCondition.HEAVY_RAIN && car.compound !== TireCompound.WET) ||
        (activeWeather === WeatherCondition.LIGHT_RAIN &&
          car.compound !== TireCompound.INTERMEDIATE &&
          car.compound !== TireCompound.WET) ||
        (!isWetTrack &&
          (car.compound === TireCompound.INTERMEDIATE || car.compound === TireCompound.WET));
      const lowFuelPit = refuelingAllowed && autoAiRefuel && car.fuelLaps < 2.2;
      const aiUsedDry = new Set((car.usedDryCompounds ?? []).filter(isDryCompound));
      const needsMandatoryDryStop =
        tierRegs.tireRule === 'MANDATORY_TWO_DRY' &&
        !isWetTrack &&
        !(simCtx.raceHadRain ?? false) &&
        aiUsedDry.size < 2 &&
        car.lap >= Math.max(3, Math.floor(circuit.laps * 0.65));

      if (car.tireWear < 28 || wrongWetTire || lowFuelPit || needsMandatoryDryStop) {
        car.pitRequested = true;
        if (activeWeather === WeatherCondition.HEAVY_RAIN) {
          car.nextCompound = TireCompound.WET;
        } else if (activeWeather === WeatherCondition.LIGHT_RAIN) {
          car.nextCompound = TireCompound.INTERMEDIATE;
        } else if (tierRegs.tireRule === 'MANDATORY_TWO_DRY') {
          const unusedDry = [TireCompound.MEDIUM, TireCompound.HARD, TireCompound.SOFT].filter(
            (c) => !aiUsedDry.has(c)
          );
          car.nextCompound = unusedDry[0] ?? TireCompound.MEDIUM;
        } else {
          car.nextCompound =
            car.compound === TireCompound.MEDIUM ? TireCompound.SOFT : TireCompound.MEDIUM;
        }
        if (refuelingAllowed) {
          const room = Math.max(0, maxFuelLaps - car.fuelLaps);
          car.nextFuelLaps = Math.max(
            0,
            Math.min(room, Math.max(2, circuit.laps - car.lap + 1))
          );
        }
      }
    }

    // Enter pit lane near end of lap
    if (car.pitRequested && !car.inPitLane && car.trackProgress >= 0.88 && car.trackProgress < 0.94) {
      car.inPitLane = true;
      car.pitPhase = 'ENTERING';
    }

    // 3. Lap Completed: record lap time, 6-part wear, mechanical failure check & incident check
    if (car.trackProgress >= 1) {
      car.trackProgress -= 1;
      car.lap += 1;

      if (!isRaceMode) {
        if (car.onOutLap) {
          // Out-lap completed: start flying lap now unless checkered flag already dropped
          car.onOutLap = false;
          if (simCtx.sessionCheckeredFlag) {
            car.pitRequested = true;
            car.finishedFlagLap = true;
          }
        } else {
          // Flying lap completed: record accurate lap time
          const playerFeel = car.isPlayer
            ? car.playerSlot === 1
              ? simCtx.playerKnowledge?.[0]
              : simCtx.playerKnowledge?.[1]
            : undefined;
          const lapTime = computePracticeQualiLapTime(
            career,
            car.driverId,
            car.compound,
            activeWeather,
            playerFeel,
            car.paceMode,
            car.engineMode
          );
          car.lastLapSec = lapTime;
          if (car.bestLapSec === 0 || lapTime < car.bestLapSec) {
            car.bestLapSec = lapTime;
          }
          if (sessionMode === 'QUALIFYING') {
            if (!car.qualifyingBestSec || lapTime < car.qualifyingBestSec) {
              car.qualifyingBestSec = lapTime;
            }
          }
          car.stintLapsDone = (car.stintLapsDone ?? 0) + 1;
          if (simCtx.sessionCheckeredFlag) {
            car.pitRequested = true;
            car.finishedFlagLap = true;
          } else if (!car.isPlayer && car.stintLapsDone >= (car.targetRunLaps ?? 1)) {
            car.pitRequested = true;
          }
        }
        if (car.lap > maxLap) maxLap = car.lap;
        return;
      }

      const lapTime = baseRealLap / Math.max(0.6, speedFactor) + (Math.random() - 0.5) * 0.35;
      car.lastLapSec = Number(lapTime.toFixed(3));
      if (car.bestLapSec === 0 || car.lastLapSec < car.bestLapSec) {
        car.bestLapSec = car.lastLapSec;
      }

      if (car.position === 1 && simCtx.scLapsRemaining > 0) {
        simCtx.scLapsRemaining = Math.max(0, simCtx.scLapsRemaining - 1);
        if (simCtx.scLapsRemaining === 0) simCtx.scType = 'NONE';
      }

      // 6-Component Wear: accelerated by SORPASSO/ATTACCO and low starting reliability (< 75%)
      const fragMult = (pt: PartType) => {
        const initRel = car.initialPartHealth?.[pt] ?? 80;
        return initRel < 75 ? 1 + (75 - initRel) * 0.024 : 1.0;
      };
      const engWearBase =
        (car.engineMode === 'SORPASSO' ? 2.15 : car.engineMode === 'RISPARMIO' ? 0.5 : 0.95) +
        (circuit.keyStats.motore - 3) * 0.14;
      const brakeWearBase =
        (car.paceMode === 'ATTACCO' ? 1.9 : car.paceMode === 'CONSERVATIVO' ? 0.48 : 0.85) +
        (circuit.keyStats.freni - 3) * 0.12;
      const aeroWearBase =
        (car.paceMode === 'ATTACCO' ? 1.65 : car.paceMode === 'CONSERVATIVO' ? 0.44 : 0.78) +
        (circuit.keyStats.aerodinamica - 3) * 0.1;

      if (car.partHealth) {
        const prevMin = Math.min(...partKeys.map((pt) => car.partHealth![pt]));
        car.partHealth[PartType.MOTORE] = Math.max(0, car.partHealth[PartType.MOTORE] - engWearBase * fragMult(PartType.MOTORE));
        car.partHealth[PartType.CAMBIO] = Math.max(0, car.partHealth[PartType.CAMBIO] - engWearBase * 0.92 * fragMult(PartType.CAMBIO));
        car.partHealth[PartType.FRENI] = Math.max(0, car.partHealth[PartType.FRENI] - brakeWearBase * fragMult(PartType.FRENI));
        car.partHealth[PartType.SOSPENSIONI] = Math.max(0, car.partHealth[PartType.SOSPENSIONI] - brakeWearBase * 0.9 * fragMult(PartType.SOSPENSIONI));
        car.partHealth[PartType.ALETTONE_ANT] = Math.max(0, car.partHealth[PartType.ALETTONE_ANT] - aeroWearBase * fragMult(PartType.ALETTONE_ANT));
        car.partHealth[PartType.ALETTONE_POST] = Math.max(0, car.partHealth[PartType.ALETTONE_POST] - aeroWearBase * 0.88 * fragMult(PartType.ALETTONE_POST));
        car.carCondition = Math.round(
          partKeys.reduce((sum, pt) => sum + car.partHealth![pt], 0) / partKeys.length
        );

        let worstPart: PartType = PartType.MOTORE;
        let worstVal = 100;
        partKeys.forEach((pt) => {
          if (car.partHealth![pt] < worstVal) {
            worstVal = car.partHealth![pt];
            worstPart = pt;
          }
        });

        if (worstVal < 25) {
          car.hasCriticalPart = true;
          car.criticalPartWarning = car.frontWingDamaged
            ? '⚠️ Alettone danneggiato: -1.4s/giro'
            : '⚠️ Componente critico: rientra ai box per riparare';
          if (car.isPlayer && prevMin >= 25) {
            simCtx.lastEventMessage = `⚠️ ${car.shortName}: ${getPartLabel(worstPart)} critico (<25%)! Rientra ai box per riparare.`;
            simCtx.lastEventType = 'CRITICAL_PART';
            simCtx.lastEventAtRaceSec = simCtx.raceTimeSec;
          }
          if (!car.isPlayer && !car.pitRequested && car.lap < circuit.laps - 1) {
            car.pitRequested = true;
            car.repairInPit = true;
          }
        }

        // Guaranteed Mechanical Failure DNF when reliability reaches 0%
        if (worstVal <= 0) {
          car.retired = true;
          car.retireReason = `DNF — Guasto ${getPartLabel(worstPart)}`;
          car.incidentReason = 'MECHANICAL';
          car.speedKmh = 0;
          car.currentSpeed = 0;
          simCtx.lastEventMessage = `${car.shortName} (${car.teamShortCode}): ${car.retireReason}`;
          simCtx.lastEventType = 'MECHANICAL_DNF';
          simCtx.lastEventAtRaceSec = simCtx.raceTimeSec;
          return;
        }
      }

      // Realistic Race Incidents: Low Grip / Rain + ATTACCO + Concentration/Consistency (~1-3 events per GP)
      if (!safetyCarActive && simCtx.crashesCount < 3 && car.lap <= circuit.laps) {
        const drvConc = drv?.attributes.difesa ?? 12;
        const drvCostanza = drv?.attributes.costanza ?? 12;
        const drvAdatt = drv?.attributes.adattabilita ?? 12;
        const avgFocus = isWetTrack ? (drvConc + drvCostanza + drvAdatt) / 3 : (drvConc + drvCostanza) / 2;

        const rainMult =
          activeWeather === WeatherCondition.HEAVY_RAIN
            ? 2.15
            : activeWeather === WeatherCondition.LIGHT_RAIN
              ? 1.5
              : 1.0;
        const mismatchMult = wetPenalty < 1 ? 1.55 : car.tireWear < 30 ? 1.25 : 1.0;
        const paceCrashMult =
          car.paceMode === 'ATTACCO'
            ? 1.78
            : car.paceMode === 'SPINGI'
              ? 1.22
              : car.paceMode === 'CONSERVATIVO'
                ? 0.45
                : 1.0;
        const skillFactor = Math.max(0.42, 1.46 - avgFocus * 0.048);
        const incidentProb = 0.0048 * rainMult * mismatchMult * paceCrashMult * skillFactor;

        if (Math.random() < incidentProb) {
          simCtx.crashesCount += 1;
          const isContactWingOnly = !car.frontWingDamaged && Math.random() < 0.56;

          if (isContactWingOnly) {
            car.frontWingDamaged = true;
            if (car.partHealth) {
              car.partHealth[PartType.ALETTONE_ANT] = Math.max(
                12,
                car.partHealth[PartType.ALETTONE_ANT] - 38
              );
              car.carCondition = Math.round(
                partKeys.reduce((sum, pt) => sum + car.partHealth![pt], 0) / partKeys.length
              );
            }
            car.hasCriticalPart = true;
            car.criticalPartWarning = '⚠️ Alettone danneggiato: -1.4s/giro';
            car.incidentReason = 'WING_DAMAGE';
            if (!car.isPlayer && car.lap < circuit.laps - 1) {
              car.pitRequested = true;
              car.repairInPit = true;
            }
            simCtx.lastEventMessage = `Contatto in pista per ${car.shortName} (${car.teamShortCode}): alettone anteriore danneggiato!`;
            simCtx.lastEventType = 'WING_DAMAGE';
            simCtx.lastEventAtRaceSec = simCtx.raceTimeSec;
          } else {
            car.retired = true;
            car.retireReason = 'DNF — Incidente';
            car.incidentReason = 'CRASH';
            car.speedKmh = 0;
            car.currentSpeed = 0;
            if (simCtx.scEventsCount < 2 && simCtx.scLapsRemaining === 0 && car.lap < circuit.laps) {
              const useVsc = tierRegs.safetyRule === 'SC_ONLY' ? false : Math.random() < 0.48;
              simCtx.scType = useVsc ? 'VSC' : 'SC';
              simCtx.scLapsRemaining = useVsc
                ? Math.random() < 0.55
                  ? 1
                  : 2
                : Math.random() < 0.55
                  ? 2
                  : 3;
              simCtx.scEventsCount += 1;
              simCtx.lastEventMessage = `${useVsc ? 'VIRTUAL SAFETY CAR' : 'SAFETY CAR'}: Incidente per ${car.shortName} (${car.teamShortCode})!`;
              simCtx.lastEventType = useVsc ? 'VSC' : 'SC';
            } else {
              simCtx.lastEventMessage = `DNF — Incidente per ${car.shortName} (${car.teamShortCode})!`;
              simCtx.lastEventType = 'CRASH';
            }
            simCtx.lastEventAtRaceSec = simCtx.raceTimeSec;
            return;
          }
        }
      }
    }

    if (isRaceMode && prevProg < 0.99 && car.lap > circuit.laps) {
      leaderFinished = true;
    }
    if (car.lap > maxLap) maxLap = car.lap;
  });

  // Heavy rain mid-race Safety Car / VSC trigger (lap-synchronized, max 2 events)
  if (
    isRaceMode &&
    simCtx.scLapsRemaining === 0 &&
    simCtx.scEventsCount < 2 &&
    activeWeather === WeatherCondition.HEAVY_RAIN &&
    maxLap === Math.floor(circuit.laps / 2)
  ) {
    simCtx.scType = 'SC';
    simCtx.scLapsRemaining = 2;
    simCtx.scEventsCount += 1;
    simCtx.lastEventMessage = 'SAFETY CAR: Pioggia intensa in pista!';
    simCtx.lastEventType = 'SC';
    simCtx.lastEventAtRaceSec = simCtx.raceTimeSec;
  }

  const sortedCars = [...cars].sort((a, b) => {
    if (a.retired && !b.retired) return 1;
    if (!a.retired && b.retired) return -1;
    return b.lap + b.trackProgress - (a.lap + a.trackProgress);
  });
  const leaderAfterSort = sortedCars.find((c) => !c.retired) ?? sortedCars[0];
  const leaderTotalProg = leaderAfterSort ? leaderAfterSort.lap + leaderAfterSort.trackProgress : 0;
  sortedCars.forEach((c, idx) => {
    c.position = idx + 1;
    if (c.retired || idx === 0) {
      c.gapSeconds = 0;
    } else {
      c.gapSeconds = Math.max(0, (leaderTotalProg - (c.lap + c.trackProgress)) * baseLapDuration);
    }
  });

  return {
    sortedCars,
    activeWeather,
    leaderLap: Math.min(circuit.laps, maxLap),
    leaderFinished,
  };
}
