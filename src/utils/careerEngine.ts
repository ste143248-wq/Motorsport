import { createNewCareer } from '../data/initialDatabase';
import {
  CarPart,
  CarSetup,
  CareerState,
  Circuit,
  Driver,
  HQBuilding,
  NavSection,
  PartType,
  RaceCarTelemetry,
  RaceWeekendSetupState,
  SeriesTier,
  Team,
  WeatherCondition,
} from '../types/game';

const STORAGE_KEY = 'apex_principal_career_v1';
const CUSTOM_DB_KEY = 'apex_principal_custom_db_v1';

export const POINTS_TABLE = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];

export interface CustomDatabaseData {
  teams: Team[];
  drivers: Driver[];
}

export function saveCustomDatabase(data: CustomDatabaseData): void {
  try {
    localStorage.setItem(CUSTOM_DB_KEY, JSON.stringify(data));
  } catch {
    // ignore quota errors
  }
}

export function loadCustomDatabase(): CustomDatabaseData | null {
  try {
    const raw = localStorage.getItem(CUSTOM_DB_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CustomDatabaseData;
    if (!parsed || !Array.isArray(parsed.teams) || !Array.isArray(parsed.drivers)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function resetCustomDatabase(): void {
  localStorage.removeItem(CUSTOM_DB_KEY);
}

export function saveCareer(state: CareerState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore quota errors
  }
}

export function loadCareer(): CareerState | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CareerState;
    if (!parsed || !parsed.playerTeamId || !Array.isArray(parsed.teams)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function deleteCareer(): void {
  localStorage.removeItem(STORAGE_KEY);
}

export function formatMoney(amount: number): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';
  if (abs >= 1_000_000) {
    return `${sign}€${(abs / 1_000_000).toFixed(2)}M`;
  }
  return `${sign}€${Math.round(abs).toLocaleString('it-IT')}`;
}

export function formatLapTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '--:--.---';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const ms = Math.round((seconds - Math.floor(seconds)) * 1000);
  return `${mins}:${secs.toString().padStart(2, '0')}.${ms.toString().padStart(3, '0')}`;
}

export function getDriverOverall(d: Driver): number {
  const a = d.attributes;
  const sum =
    a.frenata +
    a.curva +
    a.rettilineo +
    a.sorpasso +
    a.difesa +
    a.costanza +
    a.adattabilita +
    a.formaFisica +
    a.feedback;
  return Number((sum / 9).toFixed(1));
}

export function getPlayerTeam(state: CareerState): Team {
  return state.teams.find((t) => t.id === state.playerTeamId) ?? state.teams[0];
}

export function getPlayerDrivers(state: CareerState): {
  starter1: Driver;
  starter2: Driver;
  reserve: Driver | null;
} {
  const teamDrivers = state.drivers.filter((d) => d.teamId === state.playerTeamId);
  const starter1 = teamDrivers.find((d) => d.role === 'STARTER_1') ?? teamDrivers[0];
  const starter2 = teamDrivers.find((d) => d.role === 'STARTER_2') ?? teamDrivers[1] ?? teamDrivers[0];
  const reserve = teamDrivers.find((d) => d.role === 'RESERVE') ?? null;
  return { starter1, starter2, reserve };
}

export function getBuildingLevel(state: CareerState, id: HQBuilding['id']): number {
  return state.buildings.find((b) => b.id === id)?.level ?? 1;
}

export function getMaxMechanicSlots(state: CareerState): number {
  return 2 + getBuildingLevel(state, 'fabbrica') * 2;
}

export function getUsedMechanicSlots(parts: CarPart[]): number {
  return parts.reduce((acc, p) => acc + p.assignedMechanics, 0);
}

export function getCarRatingForSlot(state: CareerState, slot: 1 | 2): number {
  const equipped = state.parts.filter((p) => p.equippedOn === slot);
  if (equipped.length === 0) return 50;
  const avg = equipped.reduce((sum, p) => sum + p.performance, 0) / equipped.length;
  return Math.round(avg / 10);
}

export function getNextRaceDay(state: CareerState): number {
  return (state.currentRoundIndex + 1) * 14;
}

export function getCurrentCircuit(state: CareerState): Circuit {
  const team = getPlayerTeam(state);
  const cal = state.calendars[team.tier];
  const cId = cal[state.currentRoundIndex % cal.length];
  return state.circuits.find((c) => c.id === cId) ?? state.circuits[0];
}

export function isRaceWeekReady(state: CareerState): boolean {
  return state.day >= getNextRaceDay(state);
}

export function getPartLabel(type: PartType): string {
  switch (type) {
    case PartType.MOTORE:
      return 'Motore';
    case PartType.CAMBIO:
      return 'Cambio';
    case PartType.FRENI:
      return 'Freni';
    case PartType.SOSPENSIONI:
      return 'Sospensioni';
    case PartType.ALETTONE_ANT:
      return 'Alettone Ant.';
    case PartType.ALETTONE_POST:
      return 'Alettone Post.';
  }
}

export function calculateWeeklyFinancePreview(state: CareerState) {
  const team = getPlayerTeam(state);
  const teamDrivers = state.drivers.filter((d) => d.teamId === team.id);
  const teamStaff = state.staff.filter((s) => s.teamId === team.id);

  const fixedSponsors = state.sponsors.reduce((sum, s) => sum + s.offer.fixedPerRace, 0);
  const tourBoxLevel = getBuildingLevel(state, 'tourBox');
  const tourIncome = tourBoxLevel * 140000;
  const basePrizeEst = team.tier === SeriesTier.WMC ? 850000 : team.tier === SeriesTier.APSC ? 460000 : 240000;

  const driverWages = teamDrivers.reduce((sum, d) => sum + d.salaryPerRace, 0);
  const staffWages = teamStaff.reduce((sum, s) => sum + s.salaryPerRace, 0);
  const hqUpkeep = state.buildings.reduce((sum, b) => sum + b.upkeepPerRace, 0);

  return {
    incomeEst: fixedSponsors + tourIncome + basePrizeEst,
    fixedSponsors,
    tourIncome,
    basePrizeEst,
    driverWages,
    staffWages,
    hqUpkeep,
    expensesEst: driverWages + staffWages + hqUpkeep,
    netEst: fixedSponsors + tourIncome + basePrizeEst - (driverWages + staffWages + hqUpkeep),
  };
}

export function advanceCareerDays(state: CareerState, daysToAdvance: number): CareerState {
  const targetDay = Math.min(getNextRaceDay(state), state.day + daysToAdvance);
  const elapsed = Math.max(0, targetDay - state.day);
  if (elapsed === 0) return state;

  const next = structuredClone(state) as CareerState;
  next.day = targetDay;
  const inboxAdds = [...next.inbox];

  // 1. Advance active Design Job
  if (next.activeDesignJob) {
    next.activeDesignJob.daysLeft -= elapsed;
    if (next.activeDesignJob.daysLeft <= 0) {
      const job = next.activeDesignJob;
      const newPart: CarPart = {
        id: `part_${Date.now()}_${Math.floor(Math.random() * 999)}`,
        type: job.type,
        name: `${getPartLabel(job.type)} Spec-Lv.${job.specLevel}`,
        specLevel: job.specLevel,
        performance: job.targetPerformance,
        maxPerformance: job.targetMaxPerformance,
        reliability: job.targetReliability,
        isIllegal: job.isIllegal,
        illegalRisk: job.illegalRisk,
        equippedOn: null,
        upgradeTarget: null,
        assignedMechanics: 0,
      };
      next.parts.unshift(newPart);
      next.activeDesignJob = null;

      inboxAdds.unshift({
        id: `mail_design_${Date.now()}`,
        from: next.staff.find((s) => s.teamId === next.playerTeamId && s.role === 'CHIEF_ENGINEER')?.name ?? 'Ingegnere Capo',
        role: 'Ingegnere Capo',
        category: 'INGEGNERIA',
        subject: `Progetto completato: ${newPart.name}`,
        body: `Il nuovo componente ${newPart.name} (${newPart.performance} prestazione, ${newPart.reliability}% affidabilità) è pronto in garage per essere montato o migliorato.`,
        day: next.day,
        read: false,
        actionLabel: 'Monta in Garage',
        actionSection: NavSection.CAR,
      });
    }
  }

  // 2. Advance Factory Upgrades on parts
  const factoryBonus = 1 + (getBuildingLevel(next, 'fabbrica') - 1) * 0.18;
  next.parts = next.parts.map((part) => {
    if (!part.upgradeTarget || part.assignedMechanics <= 0) return part;
    const gain = Math.round(elapsed * part.assignedMechanics * 0.75 * factoryBonus);
    if (part.upgradeTarget === 'PERFORMANCE') {
      const nextPerf = Math.min(part.maxPerformance, part.performance + gain);
      return {
        ...part,
        performance: nextPerf,
        upgradeTarget: nextPerf >= part.maxPerformance ? null : part.upgradeTarget,
        assignedMechanics: nextPerf >= part.maxPerformance ? 0 : part.assignedMechanics,
      };
    } else {
      const nextRel = Math.min(100, part.reliability + gain);
      return {
        ...part,
        reliability: nextRel,
        upgradeTarget: nextRel >= 100 ? null : part.upgradeTarget,
        assignedMechanics: nextRel >= 100 ? 0 : part.assignedMechanics,
      };
    }
  });

  // 3. Advance HQ Building upgrades
  next.buildings = next.buildings.map((b) => {
    if (b.upgradingDaysLeft <= 0) return b;
    const rem = b.upgradingDaysLeft - elapsed;
    if (rem <= 0) {
      const newLv = Math.min(b.maxLevel, b.level + 1);
      inboxAdds.unshift({
        id: `mail_hq_${b.id}_${Date.now()}`,
        from: 'Direzione Campus HQ',
        role: 'Infrastrutture',
        category: 'INGEGNERIA',
        subject: `${b.name} potenziata al Livello ${newLv}`,
        body: `I lavori di ampliamento su ${b.name} sono terminati. Tutti i bonus del Livello ${newLv} sono ora attivi per la squadra.`,
        day: next.day,
        read: false,
        actionLabel: 'Apri Sede HQ',
        actionSection: NavSection.HQ,
      });
      return {
        ...b,
        level: newLv,
        upgradingDaysLeft: 0,
        upkeepPerRace: Math.round(b.upkeepPerRace * 1.35),
      };
    }
    return { ...b, upgradingDaysLeft: rem };
  });

  // 4. Update Pit Crew training
  if (next.pitCrew.trainingFocus === 'VELOCITA') {
    next.pitCrew.speedRating = Math.min(99, next.pitCrew.speedRating + Math.round(elapsed * 0.25));
    next.pitCrew.stamina = Math.max(40, next.pitCrew.stamina - Math.round(elapsed * 0.35));
  } else if (next.pitCrew.trainingFocus === 'AFFIDABILITA') {
    next.pitCrew.consistencyRating = Math.min(99, next.pitCrew.consistencyRating + Math.round(elapsed * 0.25));
    next.pitCrew.stamina = Math.max(40, next.pitCrew.stamina - Math.round(elapsed * 0.35));
  } else {
    next.pitCrew.stamina = Math.min(100, next.pitCrew.stamina + Math.round(elapsed * 0.9));
  }

  // 5. Medical center boosts fitness slightly
  const medLevel = getBuildingLevel(next, 'centroMedico');
  next.drivers = next.drivers.map((d) => {
    if (d.teamId !== next.playerTeamId) return d;
    return {
      ...d,
      attributes: {
        ...d.attributes,
        formaFisica: Math.min(20, d.attributes.formaFisica + (medLevel >= 3 && elapsed >= 5 ? 1 : 0)),
      },
    };
  });

  // 6. Race week arrived notification
  if (next.day >= getNextRaceDay(next)) {
    const circuit = getCurrentCircuit(next);
    const alreadySent = inboxAdds.some(
      (m) => m.day === next.day && m.category === 'METEO' && m.subject.includes(circuit.name)
    );
    if (!alreadySent) {
      inboxAdds.unshift({
        id: `mail_raceweek_${next.currentRoundIndex}_${Date.now()}`,
        from: 'Direzione Gara',
        role: 'Weekend GP',
        category: 'METEO',
        subject: `Weekend di Gara pronto: ${circuit.name}`,
        body: `La squadra è arrivata nel paddock di ${circuit.name}. Avvia il Weekend GP per regolare l'assetto in Prove Libere, disputare le Qualifiche e gestire la Gara 3D dal muretto box.`,
        day: next.day,
        read: false,
      });
    }
  }

  next.inbox = inboxAdds.slice(0, 35);
  return next;
}

function generateIdealSetup(circuit: Circuit): CarSetup {
  const downforce = Math.max(15, Math.min(92, circuit.keyStats.aerodinamica * 17 + 5));
  const gearRatio = Math.max(18, Math.min(90, circuit.keyStats.motore * 16 + 8));
  const suspension = Math.max(20, Math.min(88, circuit.keyStats.freni * 14 + 18));
  return { downforce, gearRatio, suspension };
}

export function calculateSetupFeeling(setup: CarSetup, ideal: CarSetup, simBonus: number): number {
  const diff =
    Math.abs(setup.downforce - ideal.downforce) * 0.4 +
    Math.abs(setup.gearRatio - ideal.gearRatio) * 0.35 +
    Math.abs(setup.suspension - ideal.suspension) * 0.25;
  const raw = Math.max(52, Math.min(100, Math.round(100 - diff * 1.15 + simBonus)));
  return raw;
}

export function generateSetupFeedback(setup: CarSetup, ideal: CarSetup, feeling: number): string {
  if (feeling >= 95) return 'Assetto perfetto (95-100%): la monoposto morde ogni cordolo con fiducia totale!';
  const hints: string[] = [];
  if (setup.downforce < ideal.downforce - 7) hints.push('Serve più carico aerodinamico in curva');
  else if (setup.downforce > ideal.downforce + 7) hints.push('Troppo carico, siamo lenti in rettilineo');

  if (setup.gearRatio < ideal.gearRatio - 7) hints.push('Rapporti troppo corti a fine rettilineo');
  else if (setup.gearRatio > ideal.gearRatio + 7) hints.push('Rapporti lunghi, manca accelerazione');

  if (setup.suspension < ideal.suspension - 7) hints.push('Sospensioni troppo morbide nei cambi di direzione');
  else if (setup.suspension > ideal.suspension + 7) hints.push('Sospensioni troppo rigide sui cordoli');

  return hints.length > 0 ? hints.join(' · ') : 'Ottimo bilanciamento generale, piccole rifiniture per arrivare al 98%.';
}

export function createRaceWeekendSetup(state: CareerState): RaceWeekendSetupState {
  const circuit = getCurrentCircuit(state);
  const ideal1 = generateIdealSetup(circuit);
  const ideal2 = {
    downforce: Math.min(95, Math.max(10, ideal1.downforce + 3)),
    gearRatio: Math.min(95, Math.max(10, ideal1.gearRatio - 2)),
    suspension: Math.min(95, Math.max(10, ideal1.suspension + 2)),
  };

  const simBonus = (getBuildingLevel(state, 'simulatore') - 1) * 2;
  const initial1: CarSetup = { downforce: 50, gearRatio: 50, suspension: 50 };
  const initial2: CarSetup = { downforce: 52, gearRatio: 48, suspension: 52 };

  // Build 4-stage race weather forecast
  const forecast: WeatherCondition[] = [];
  for (let i = 0; i < 4; i++) {
    if (circuit.isNight) {
      forecast.push(Math.random() * 100 < circuit.rainChance * 0.4 ? WeatherCondition.LIGHT_RAIN : WeatherCondition.NIGHT_DRY);
    } else {
      const r = Math.random() * 100;
      if (r < circuit.rainChance * 0.45) forecast.push(WeatherCondition.HEAVY_RAIN);
      else if (r < circuit.rainChance) forecast.push(WeatherCondition.LIGHT_RAIN);
      else if (r < circuit.rainChance + 25) forecast.push(WeatherCondition.CLOUDY);
      else forecast.push(WeatherCondition.DRY);
    }
  }

  const team = getPlayerTeam(state);
  const tierDrivers = state.drivers.filter(
    (d) =>
      (d.role === 'STARTER_1' || d.role === 'STARTER_2') &&
      state.teams.find((t) => t.id === d.teamId)?.tier === team.tier
  );

  return {
    circuitId: circuit.id,
    forecast,
    practiceDone: false,
    qualifyingDone: false,
    driver1Setup: initial1,
    driver2Setup: initial2,
    driver1Ideal: ideal1,
    driver2Ideal: ideal2,
    driver1Knowledge: calculateSetupFeeling(initial1, ideal1, simBonus),
    driver2Knowledge: calculateSetupFeeling(initial2, ideal2, simBonus),
    driver1FeedbackText: generateSetupFeedback(initial1, ideal1, calculateSetupFeeling(initial1, ideal1, simBonus)),
    driver2FeedbackText: generateSetupFeedback(initial2, ideal2, calculateSetupFeeling(initial2, ideal2, simBonus)),
    gridOrder: tierDrivers.slice(0, 20).map((d) => d.id),
    qualifyingTimes: {},
  };
}

export function simulateQualifyingGrid(state: CareerState, weekend: RaceWeekendSetupState): RaceWeekendSetupState {
  const team = getPlayerTeam(state);
  const circuit = state.circuits.find((c) => c.id === weekend.circuitId) ?? state.circuits[0];
  const tierTeams = state.teams.filter((t) => t.tier === team.tier);
  const starters = state.drivers.filter(
    (d) => (d.role === 'STARTER_1' || d.role === 'STARTER_2') && tierTeams.some((t) => t.id === d.teamId)
  );

  const playerRating1 = getCarRatingForSlot(state, 1);
  const playerRating2 = getCarRatingForSlot(state, 2);
  const baseLap = 74 + circuit.lengthKm * 2.2;

  const times: Record<string, number> = {};
  starters.forEach((d) => {
    const drvTeam = tierTeams.find((t) => t.id === d.teamId)!;
    const isP = drvTeam.id === team.id;
    const slot = d.role === 'STARTER_1' ? 1 : 2;
    const carAvg = isP
      ? slot === 1
        ? playerRating1
        : playerRating2
      : Math.round(Object.values(drvTeam.carBaseStats).reduce((a, b) => a + b, 0) / 6);

    const drvPace = (d.attributes.frenata + d.attributes.curva + d.attributes.rettilineo) / 3;
    const setupBonus = isP
      ? ((slot === 1 ? weekend.driver1Knowledge : weekend.driver2Knowledge) - 75) * 0.045
      : 0.35;
    const traitBonus = d.traits.includes('Qualificatore Nato') ? 0.35 : 0;
    const rand = (Math.random() - 0.5) * 0.55;

    const lapSec = baseLap - carAvg * 0.08 - drvPace * 0.19 - setupBonus - traitBonus + rand;
    times[d.id] = Number(lapSec.toFixed(3));
  });

  const sortedIds = [...starters]
    .sort((a, b) => (times[a.id] ?? 999) - (times[b.id] ?? 999))
    .map((d) => d.id);

  return {
    ...weekend,
    qualifyingDone: true,
    gridOrder: sortedIds,
    qualifyingTimes: times,
  };
}

export function applyPostRaceResults(
  state: CareerState,
  finalResults: RaceCarTelemetry[]
): CareerState {
  const next = structuredClone(state) as CareerState;
  const playerTeam = getPlayerTeam(next);
  const circuit = getCurrentCircuit(next);

  // Scrutineering check for illegal parts on player car
  let illegalPenaltyApplied = false;
  const equippedIllegal = next.parts.filter((p) => p.equippedOn !== null && p.isIllegal);
  if (equippedIllegal.length > 0) {
    const maxRisk = Math.max(...equippedIllegal.map((p) => p.illegalRisk));
    if (Math.random() * 100 < maxRisk) {
      illegalPenaltyApplied = true;
      // Demote player cars by 5 places in official standings
      equippedIllegal.forEach((p) => {
        const idx = next.parts.findIndex((part) => part.id === p.id);
        if (idx >= 0) {
          next.parts[idx].isIllegal = false;
          next.parts[idx].illegalRisk = 0;
          next.parts[idx].performance = Math.max(25, next.parts[idx].performance - 22);
        }
      });
    }
  }

  const sortedResults = [...finalResults].sort((a, b) => {
    if (a.retired && !b.retired) return 1;
    if (!a.retired && b.retired) return -1;
    return a.position - b.position;
  });

  if (illegalPenaltyApplied) {
    // Swap player cars down 4 spots
    sortedResults.forEach((car, i) => {
      if (car.isPlayer && !car.retired) {
        car.position = Math.min(20, car.position + 4);
      } else {
        car.position = i + 1;
      }
    });
    sortedResults.sort((a, b) => a.position - b.position);
  }

  // Fastest lap bonus if GMA rule passed
  const fastestRule = next.gmaRules.find((r) => r.id === 'gma_1' && r.status === 'PASSED');
  let fastestDriverId: string | null = null;
  let bestLap = 9999;
  sortedResults.forEach((c) => {
    if (!c.retired && c.bestLapSec > 0 && c.bestLapSec < bestLap) {
      bestLap = c.bestLapSec;
      fastestDriverId = c.driverId;
    }
  });

  // Award points to Player Tier
  let p1Pos = 20;
  let p2Pos = 20;
  let p1Name = 'Pilota 1';
  let p2Name = 'Pilota 2';

  sortedResults.forEach((car, idx) => {
    const pos = idx + 1;
    const pts = (!car.retired && pos <= 10 ? POINTS_TABLE[pos - 1] : 0) +
      (fastestRule && car.driverId === fastestDriverId && pos <= 10 ? 1 : 0);

    const drv = next.drivers.find((d) => d.id === car.driverId);
    const tm = next.teams.find((t) => t.id === car.teamId);
    if (drv) {
      drv.seasonPoints += pts;
      if (pos === 1 && !car.retired) drv.careerWins += 1;
      if (pos <= 3 && !car.retired) drv.careerPodiums += 1;
      if (car.isPlayer) {
        const moraleDelta = pos <= 5 ? 6 : pos <= 10 ? 2 : -4;
        drv.morale = Math.max(15, Math.min(100, drv.morale + moraleDelta));
      }
    }
    if (tm) {
      tm.seasonPoints += pts;
    }
    if (car.isPlayer && car.playerSlot === 1) {
      p1Pos = pos;
      p1Name = car.driverName;
    } else if (car.isPlayer && car.playerSlot === 2) {
      p2Pos = pos;
      p2Name = car.driverName;
    }
  });

  // Simulate AI races for the OTHER 2 tiers so all 3 championships progress naturally
  const otherTiers = ([SeriesTier.WMC, SeriesTier.APSC, SeriesTier.ERS] as SeriesTier[]).filter(
    (t) => t !== playerTeam.tier
  );
  otherTiers.forEach((tier) => {
    const tierTeams = next.teams.filter((t) => t.tier === tier);
    const tierDrivers = next.drivers.filter(
      (d) => (d.role === 'STARTER_1' || d.role === 'STARTER_2') && tierTeams.some((t) => t.id === d.teamId)
    );
    const scored = tierDrivers
      .map((d) => {
        const tm = tierTeams.find((t) => t.id === d.teamId)!;
        const carScore = Object.values(tm.carBaseStats).reduce((a, b) => a + b, 0) / 6;
        const drvScore = getDriverOverall(d) * 3.5;
        return { driver: d, team: tm, score: carScore + drvScore + Math.random() * 14 };
      })
      .sort((a, b) => b.score - a.score);

    scored.forEach((entry, idx) => {
      const pts = idx < 10 ? POINTS_TABLE[idx] : 0;
      entry.driver.seasonPoints += pts;
      entry.team.seasonPoints += pts;
    });
  });

  // Finances settlement
  const bestPlayerPos = Math.min(p1Pos, p2Pos);
  let sponsorFixedIncome = 0;
  let sponsorBonusIncome = 0;

  next.sponsors = next.sponsors
    .map((sp) => {
      sponsorFixedIncome += sp.offer.fixedPerRace;
      if (sp.offer.kind === 'BONUS' && sp.offer.targetPosition !== null && bestPlayerPos <= sp.offer.targetPosition) {
        sponsorBonusIncome += sp.offer.bonusAmount;
      }
      return { ...sp, racesRemaining: sp.racesRemaining - 1 };
    })
    .filter((sp) => sp.racesRemaining > 0);

  const tourBoxIncome = getBuildingLevel(next, 'tourBox') * 140000;
  const tierPrizeBase = playerTeam.tier === SeriesTier.WMC ? 1500000 : playerTeam.tier === SeriesTier.APSC ? 850000 : 450000;
  const positionPrize = Math.max(150000, tierPrizeBase - (bestPlayerPos - 1) * (tierPrizeBase * 0.04));
  const totalIncome = Math.round(sponsorFixedIncome + sponsorBonusIncome + tourBoxIncome + positionPrize);

  const fin = calculateWeeklyFinancePreview(next);
  const totalExpenses = fin.expensesEst;

  const pTeamIdx = next.teams.findIndex((t) => t.id === next.playerTeamId);
  next.teams[pTeamIdx].budget += totalIncome - totalExpenses;

  // Chairman confidence update
  const confDelta = bestPlayerPos <= next.teams[pTeamIdx].seasonTargetPos ? 4 : -3;
  next.teams[pTeamIdx].chairmanConfidence = Math.max(
    10,
    Math.min(100, next.teams[pTeamIdx].chairmanConfidence + confDelta)
  );

  // Part wear and contract countdown
  next.parts = next.parts.map((p) => {
    if (p.equippedOn === null) return p;
    return { ...p, reliability: Math.max(20, p.reliability - (8 + Math.floor(Math.random() * 7))) };
  });

  next.drivers = next.drivers.map((d) => {
    if (d.teamId !== next.playerTeamId) return d;
    return { ...d, contractRacesLeft: Math.max(0, d.contractRacesLeft - 1) };
  });
  next.staff = next.staff.map((s) => {
    if (s.teamId !== next.playerTeamId) return s;
    return { ...s, contractRacesLeft: Math.max(0, s.contractRacesLeft - 1) };
  });

  const winnerName = sortedResults[0]?.driverName ?? 'Vincitore';
  next.lastRaceSummary = {
    circuitName: circuit.name,
    p1Name: `${p1Name} (P${p1Pos})`,
    p2Name: `${p2Name} (P${p2Pos})`,
    winnerName,
    totalIncome,
    totalExpenses,
  };

  if (illegalPenaltyApplied) {
    next.inbox.unshift({
      id: `mail_illegal_${Date.now()}`,
      from: 'Commissari FIA / GMA',
      role: 'Verifiche Tecniche',
      category: 'GMA',
      subject: 'Sanzione tecnica post-gara!',
      body: `Le verifiche tecniche a ${circuit.name} hanno rilevato componenti irregolari sulla monoposto. Penalità di 4 posizioni applicata e componente ricondizionato.`,
      day: next.day,
      read: false,
      actionLabel: 'Controlla Monoposto',
      actionSection: NavSection.CAR,
    });
  } else {
    next.inbox.unshift({
      id: `mail_postrace_${Date.now()}`,
      from: 'Direzione Sportiva',
      role: 'Resoconto GP',
      category: 'PRESIDENTE',
      subject: `Resoconto ${circuit.name}: ${p1Name} P${p1Pos}, ${p2Name} P${p2Pos}`,
      body: `Bilancio del weekend: +${formatMoney(totalIncome)} entrate vs -${formatMoney(totalExpenses)} spese. Vincitore del GP: ${winnerName}.`,
      day: next.day,
      read: false,
      actionLabel: 'Vedi Finanze',
      actionSection: NavSection.FINANCE,
    });
  }

  // Advance round or handle End-of-Season Promotion/Relegation!
  const seasonCalendarLen = next.calendars[playerTeam.tier].length;
  if (next.currentRoundIndex + 1 >= seasonCalendarLen) {
    // End of Season! Process Promotions & Relegations
    const wmcStandings = next.teams.filter((t) => t.tier === SeriesTier.WMC).sort((a, b) => b.seasonPoints - a.seasonPoints);
    const apscStandings = next.teams.filter((t) => t.tier === SeriesTier.APSC).sort((a, b) => b.seasonPoints - a.seasonPoints);
    const ersStandings = next.teams.filter((t) => t.tier === SeriesTier.ERS).sort((a, b) => b.seasonPoints - a.seasonPoints);

    const wmcLast = wmcStandings[wmcStandings.length - 1];
    const apscFirst = apscStandings[0];
    const apscLast = apscStandings[apscStandings.length - 1];
    const ersFirst = ersStandings[0];

    if (wmcLast && apscFirst) {
      wmcLast.tier = SeriesTier.APSC;
      apscFirst.tier = SeriesTier.WMC;
    }
    if (apscLast && ersFirst) {
      apscLast.tier = SeriesTier.ERS;
      ersFirst.tier = SeriesTier.APSC;
    }

    const seasonBonus = playerTeam.tier === SeriesTier.WMC ? 8500000 : playerTeam.tier === SeriesTier.APSC ? 4200000 : 2100000;
    next.teams[pTeamIdx].budget += seasonBonus;

    // Reset points for new season
    next.teams.forEach((t) => (t.seasonPoints = 0));
    next.drivers.forEach((d) => (d.seasonPoints = 0));
    next.season += 1;
    next.currentRoundIndex = 0;
    next.day = 1;
    next.pendingPreSeasonSetup = true;

    // Resolve open GMA proposals
    next.gmaRules = next.gmaRules.map((r) => {
      if (r.status !== 'PROPOSED') return r;
      const passed = r.votesFor > r.votesAgainst;
      return { ...r, status: passed ? 'PASSED' : 'REJECTED' };
    });

    next.inbox.unshift({
      id: `mail_newseason_${next.season}`,
      from: 'Presidente Scuderia',
      role: 'Fine Stagione',
      category: 'PRESIDENTE',
      subject: `Stagione ${next.season} al via! Serie attuale: ${next.teams[pTeamIdx].tier}`,
      body: `La stagione precedente si è conclusa con un premio costruttori di ${formatMoney(seasonBonus)}. Promozioni e retrocessioni tra WMC, APSC ed ERS sono state applicate.`,
      day: 1,
      read: false,
      actionLabel: 'Classifiche Campionati',
      actionSection: NavSection.CHAMPIONSHIP,
    });
  } else {
    next.currentRoundIndex += 1;
  }

  next.activeRaceWeekend = null;
  next.inbox = next.inbox.slice(0, 35);
  return next;
}

export { createNewCareer };
