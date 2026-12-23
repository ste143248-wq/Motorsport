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
  getCarRatingForSlot,
  getChassisProfile,
  getCurrentCircuit,
  getDriverOverall,
  getPartLabel,
  getPlayerDrivers,
  getPlayerTeam,
  isGmaRuleActive,
} from './careerEngine';

export interface RaceSimulationContext {
  scLapsRemaining: number;
  scEventsCount: number;
  crashesCount: number;
  raceTimeSec: number;
  sessionCheckeredFlag?: boolean;
  playerKnowledge?: [number, number];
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
  const drv = career.drivers.find((d) => d.id === driverId);
  const drvTeam = career.teams.find((t) => t.id === drv?.teamId) ?? team;
  const isP = drvTeam.id === team.id;
  const slot = drv?.role === 'STARTER_1' ? 1 : 2;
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
  const { starter1 } = getPlayerDrivers(career);
  const refuelingAllowed = isGmaRuleActive(career, 'REFUELING_ALLOWED');
  const startWeather = weekend.forecast[0];
  const startCompound =
    startWeather === WeatherCondition.HEAVY_RAIN
      ? TireCompound.WET
      : startWeather === WeatherCondition.LIGHT_RAIN
        ? TireCompound.INTERMEDIATE
        : qualiCompound;

  const gridDrivers = weekend.gridOrder
    .map((id) => career.drivers.find((d) => d.id === id))
    .filter(Boolean);

  const partKeys = Object.values(PartType);
  const startFuel = refuelingAllowed
    ? Math.min(circuit.laps + 1, Math.max(6, Math.ceil(circuit.laps * 0.64)))
    : circuit.laps + 1.2;
  const defaultPitFuel = refuelingAllowed ? Math.max(4, Math.ceil(circuit.laps * 0.48)) : 0;

  return gridDrivers.map((d, idx) => {
    const drv = d!;
    const tm = career.teams.find((t) => t.id === drv.teamId)!;
    const isP = tm.id === career.playerTeamId;
    const slot = isP ? (drv.id === starter1.id ? 1 : 2) : null;
    const pos = idx + 1;
    const comp = isP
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
      const baseHealth = Math.max(70, Math.min(96, 74 + Math.round(tm.hqLevelAvg * 4.2)));
      partKeys.forEach((pt, pIdx) => {
        partHealth[pt] = Math.min(98, baseHealth + ((idx + pIdx) % 7) - 3);
      });
    }
    const avgCondition = Math.round(
      partKeys.reduce((sum, pt) => sum + partHealth[pt], 0) / partKeys.length
    );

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

  const refuelingAllowed = isGmaRuleActive(career, 'REFUELING_ALLOWED', playerTeam.tier);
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
            const repairPerPartSec = 4.0 - repairRatio * 1.5;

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

            const litersAdded =
              refuelingAllowed && car.nextFuelLaps > 0 ? car.nextFuelLaps * FUEL_LITERS_PER_LAP : 0;
            const fuelAddSec = litersAdded * 0.06;

            const criticalPartsCount = car.repairInPit
              ? Math.max(
                  1,
                  car.partHealth ? partKeys.filter((pt) => car.partHealth![pt] < 75).length : 1
                )
              : 0;
            const repairDuration = criticalPartsCount * repairPerPartSec;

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
          car.tireWear = 100;
          car.tireTemp = tyreWarmupBan ? 58 : 74;
          if (refuelingAllowed && car.nextFuelLaps > 0) {
            car.fuelLaps = Math.min(circuit.laps + 1.5, car.fuelLaps + car.nextFuelLaps);
          }
          const repairHeal = car.isPlayer ? 32 + (chassis.repairability - 3) * 5 : 32;
          if (car.repairInPit && car.partHealth) {
            partKeys.forEach((pt) => {
              if (car.partHealth![pt] < 75) {
                car.partHealth![pt] = Math.min(100, car.partHealth![pt] + repairHeal);
              }
            });
            car.carCondition = Math.round(
              partKeys.reduce((sum, pt) => sum + car.partHealth![pt], 0) / partKeys.length
            );
          } else if (car.repairInPit) {
            car.carCondition = Math.min(100, car.carCondition + repairHeal);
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

    // Balanced Pace + Engine delta: ~0.6s - 0.9s per lap spread between ATTACCO+SORPASSO and CONSERVATIVO+RISPARMIO
    const paceMult =
      car.paceMode === 'ATTACCO'
        ? 1.0025
        : car.paceMode === 'SPINGI'
          ? 1.0012
          : car.paceMode === 'CONSERVATIVO'
            ? 0.9975
            : 1.0;

    const engMult =
      car.engineMode === 'SORPASSO'
        ? 1.0016
        : car.engineMode === 'RISPARMIO'
          ? 0.9984
          : 1.0;

    const tireDegPenalty = car.tireWear < 22 ? 0.91 : car.tireWear < 40 ? 0.96 : 1.0;
    const coldTirePenalty = car.tireTemp < 62 ? 0.992 : 1.0;
    const minPartHealth = car.partHealth
      ? Math.min(...Object.values(car.partHealth))
      : car.carCondition;
    const partPerfPenalty =
      minPartHealth < 35 ? Math.max(0.88, 1 - (35 - minPartHealth) * 0.0045) : 1.0;
    const scCap = safetyCarActive ? 0.68 : 1.0;

    const speedFactor =
      (0.9 + carPerf * 0.00095 + drvOvr * 0.0028) *
      compoundGrip *
      wetPenalty *
      paceMult *
      engMult *
      tireDegPenalty *
      coldTirePenalty *
      partPerfPenalty *
      scCap;

    const cornerMult = getCornerBrakeFactor
      ? Math.max(0.45, Math.min(1.12, getCornerBrakeFactor(car.trackProgress)))
      : 1.0;
    // Progressive standing-start acceleration ramp over the first 2.5 seconds after lights out (RACE only)
    const launchT = Math.max(0, Math.min(1, simCtx.raceTimeSec / 2.5));
    const launchRamp =
      !isRaceMode || simCtx.raceTimeSec >= 2.5 ? 1.0 : launchT * (2 - launchT);
    const targetSpeedMs =
      (totalTrackLength / baseLapDuration) * speedFactor * cornerMult * launchRamp;
    const prevSpeedMs = car.currentSpeed ?? 0;
    const speedSmoothAlpha = 1 - Math.exp(-2.5 * Math.min(0.1, dt));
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

    // Immediate Out-of-Fuel DNF (only during RACE)
    if (isRaceMode && car.fuelLaps <= 0) {
      car.retired = true;
      car.retireReason = 'Ritirato (Senza Carburante)';
      car.speedKmh = 0;
      car.currentSpeed = 0;
      return;
    }
    if (!isRaceMode) {
      car.fuelLaps = Math.max(4, car.fuelLaps);
      car.tireWear = Math.max(35, car.tireWear);
    }

    // AI Pit Request logic (tires, wet mismatch, or low fuel when refueling allowed)
    if (isRaceMode && !car.isPlayer && !car.pitRequested && car.lap < circuit.laps - 1) {
      const wrongWetTire =
        (activeWeather === WeatherCondition.HEAVY_RAIN && car.compound !== TireCompound.WET) ||
        (activeWeather === WeatherCondition.LIGHT_RAIN &&
          car.compound !== TireCompound.INTERMEDIATE &&
          car.compound !== TireCompound.WET) ||
        (!isWetTrack &&
          (car.compound === TireCompound.INTERMEDIATE || car.compound === TireCompound.WET));
      const lowFuelPit = refuelingAllowed && autoAiRefuel && car.fuelLaps < 2.2;

      if (car.tireWear < 28 || wrongWetTire || lowFuelPit) {
        car.pitRequested = true;
        car.nextCompound =
          activeWeather === WeatherCondition.HEAVY_RAIN
            ? TireCompound.WET
            : activeWeather === WeatherCondition.LIGHT_RAIN
              ? TireCompound.INTERMEDIATE
              : TireCompound.MEDIUM;
        if (refuelingAllowed) {
          car.nextFuelLaps = Math.max(2, circuit.laps - car.lap + 1);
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
      }

      // 6-Component Wear (calibrated for MM PC 40%-55% starting reliability)
      const engWear =
        (car.engineMode === 'SORPASSO' ? 1.55 : car.engineMode === 'RISPARMIO' ? 0.55 : 0.92) +
        (circuit.keyStats.motore - 3) * 0.14;
      const brakeWear =
        (car.paceMode === 'ATTACCO' ? 1.35 : car.paceMode === 'CONSERVATIVO' ? 0.52 : 0.85) +
        (circuit.keyStats.freni - 3) * 0.12;
      const aeroWear =
        (car.paceMode === 'ATTACCO' ? 1.15 : car.paceMode === 'CONSERVATIVO' ? 0.48 : 0.78) +
        (circuit.keyStats.aerodinamica - 3) * 0.1;

      if (car.partHealth) {
        car.partHealth[PartType.MOTORE] = Math.max(5, car.partHealth[PartType.MOTORE] - engWear);
        car.partHealth[PartType.CAMBIO] = Math.max(5, car.partHealth[PartType.CAMBIO] - engWear * 0.92);
        car.partHealth[PartType.FRENI] = Math.max(5, car.partHealth[PartType.FRENI] - brakeWear);
        car.partHealth[PartType.SOSPENSIONI] = Math.max(5, car.partHealth[PartType.SOSPENSIONI] - brakeWear * 0.9);
        car.partHealth[PartType.ALETTONE_ANT] = Math.max(5, car.partHealth[PartType.ALETTONE_ANT] - aeroWear);
        car.partHealth[PartType.ALETTONE_POST] = Math.max(5, car.partHealth[PartType.ALETTONE_POST] - aeroWear * 0.88);
        car.carCondition = Math.round(
          partKeys.reduce((sum, pt) => sum + car.partHealth![pt], 0) / partKeys.length
        );

        // Mechanical failure guaranteed under 10%, probabilistic in red danger zone (< 25%)
        let worstPart: PartType = PartType.MOTORE;
        let worstVal = 100;
        partKeys.forEach((pt) => {
          if (car.partHealth![pt] < worstVal) {
            worstVal = car.partHealth![pt];
            worstPart = pt;
          }
        });
        if (worstVal < 10 || (worstVal < 25 && Math.random() < (25 - worstVal) * 0.022)) {
          car.retired = true;
          car.retireReason = `Ritirato: Guasto ${getPartLabel(worstPart)}`;
          car.speedKmh = 0;
          car.currentSpeed = 0;
          return;
        }
      }

      // Realistic Driver Incidents / Crashes (target ~1-2 per race across 20 cars)
      if (!safetyCarActive && simCtx.crashesCount < 3 && car.lap <= circuit.laps) {
        const drvCostanza = drv?.attributes.costanza ?? 12;
        const drvFrenata = drv?.attributes.frenata ?? 12;
        const rainMult =
          activeWeather === WeatherCondition.HEAVY_RAIN
            ? 2.2
            : activeWeather === WeatherCondition.LIGHT_RAIN
              ? 1.55
              : 1.0;
        const paceCrashMult =
          car.paceMode === 'ATTACCO'
            ? 1.85
            : car.paceMode === 'SPINGI'
              ? 1.25
              : car.paceMode === 'CONSERVATIVO'
                ? 0.45
                : 1.0;
        const skillFactor = Math.max(0.45, 1.4 - ((drvCostanza + drvFrenata) / 2) * 0.045);
        const crashProb = 0.0042 * rainMult * paceCrashMult * skillFactor;
        if (Math.random() < crashProb) {
          car.retired = true;
          car.retireReason = 'Incidente di Gara';
          car.speedKmh = 0;
          car.currentSpeed = 0;
          simCtx.crashesCount += 1;
          if (simCtx.scEventsCount < 2 && simCtx.scLapsRemaining === 0) {
            simCtx.scLapsRemaining = 2;
            simCtx.scEventsCount += 1;
          }
          return;
        }
      }
    }

    if (isRaceMode && prevProg < 0.99 && car.lap > circuit.laps) {
      leaderFinished = true;
    }
    if (car.lap > maxLap) maxLap = car.lap;
  });

  // Heavy rain mid-race Safety Car trigger (lap-synchronized, max 2 SC events)
  if (
    isRaceMode &&
    simCtx.scLapsRemaining === 0 &&
    simCtx.scEventsCount < 2 &&
    activeWeather === WeatherCondition.HEAVY_RAIN &&
    maxLap === Math.floor(circuit.laps / 2)
  ) {
    simCtx.scLapsRemaining = 2;
    simCtx.scEventsCount += 1;
  }

  const sortedCars = [...cars].sort((a, b) => {
    if (a.retired && !b.retired) return 1;
    if (!a.retired && b.retired) return -1;
    return b.lap + b.trackProgress - (a.lap + a.trackProgress);
  });
  sortedCars.forEach((c, idx) => {
    c.position = idx + 1;
  });

  return {
    sortedCars,
    activeWeather,
    leaderLap: Math.min(circuit.laps, maxLap),
    leaderFinished,
  };
}
