/**
 * WEEKEND SINGOLO — sessione di gara standalone, solo in memoria.
 *
 * ISOLAMENTO DAI SALVATAGGI CARRIERA (da non rompere mai):
 * - Questa unità NON importa e NON chiama loadCareer / saveCareer / deleteCareer
 *   e non tocca mai le chiavi STORAGE_KEY ('apex_principal_career_v1') né
 *   CUSTOM_DB_KEY ('apex_principal_custom_db_v2') di careerEngine.ts.
 * - La sessione nasce da createNewCareer() (costruttore puro in
 *   initialDatabase.ts: structuredClone + costruttori, zero localStorage) e
 *   vive solo nello stato React di App.tsx (`singleWeekend`, separato da
 *   `career`: l'auto-save di App osserva solo `career`). Al ritorno al menu
 *   lo stato viene azzerato e la sessione sparisce.
 * - Uniche letture di localStorage nel flusso weekend: quelle già presenti
 *   nel codice esistente e NON legate alla Carriera (qualità grafica
 *   'mm_graphics_quality_v2' in RaceWeekendModal, punti pit personalizzati
 *   'apex_custom_pit_points' in RaceCircuit3D, cache spline
 *   'apex_track_spline_v4_<key>' in glbTrackLoader).
 */

import { CIRCUITS, createNewCareer } from '../data/initialDatabase';
import type { GlbTrackKey } from '../data/glbTracks';
import { CareerState, Circuit, SeriesTier, WeatherCondition } from '../types/game';
import { getPlayerTeam, getTierRaceDrivers } from '../utils/careerEngine';

export type SingleWeekendFormat = 'FULL' | 'QUALI_RACE' | 'RACE_ONLY';
export type SingleWeekendRaceLength = 'TEST_3' | 'SPRINT_10' | 'PCT_25' | 'PCT_50' | 'PCT_100';
export type SingleWeekendWeather = 'DRY' | 'VARIABLE' | 'RAIN';
export type SingleWeekendTimeOfDay = 'DAY' | 'SUNSET';

export interface SingleWeekendConfig {
  format: SingleWeekendFormat;
  circuitId: string;
  raceLength: SingleWeekendRaceLength;
  weather: SingleWeekendWeather;
  timeOfDay: SingleWeekendTimeOfDay;
  teamId: string;
  /** Pilota seguito: diventa lo slot 1 del team (solo nella copia transitoria). */
  driverId: string;
  /** 'AUTO' = modello 3D scelto dalla mappatura esistente; altrimenti override diretto. */
  glbTrackKey: GlbTrackKey | 'AUTO';
}

export interface SingleWeekendSession {
  /** CareerState transitoria: MAI passata a saveCareer / applyPostRaceResults. */
  career: CareerState;
  initialPhase: 'PRACTICE' | 'QUALIFYING' | 'RACE_3D';
  /** Griglia casuale per "Solo Gara", null negli altri formati. */
  gridOrder: string[] | null;
  forecast: WeatherCondition[];
  glbTrackKey: GlbTrackKey | 'AUTO';
}

export function getSingleWeekendCircuit(config: SingleWeekendConfig): Circuit {
  return CIRCUITS.find((c) => c.id === config.circuitId) ?? CIRCUITS[0];
}

export function computeSingleWeekendLaps(
  officialLaps: number,
  length: SingleWeekendRaceLength
): number {
  switch (length) {
    case 'TEST_3':
      return 3;
    case 'SPRINT_10':
      return 10;
    case 'PCT_25':
      return Math.max(1, Math.round(officialLaps * 0.25));
    case 'PCT_50':
      return Math.max(1, Math.round(officialLaps * 0.5));
    case 'PCT_100':
      return officialLaps;
  }
  return officialLaps;
}

export function buildSingleWeekendForecast(weather: SingleWeekendWeather): WeatherCondition[] {
  switch (weather) {
    case 'DRY':
      return [
        WeatherCondition.DRY,
        WeatherCondition.DRY,
        WeatherCondition.DRY,
        WeatherCondition.DRY,
      ];
    case 'VARIABLE':
      return [
        WeatherCondition.DRY,
        WeatherCondition.CLOUDY,
        WeatherCondition.LIGHT_RAIN,
        WeatherCondition.DRY,
      ];
    case 'RAIN':
      return [
        WeatherCondition.LIGHT_RAIN,
        WeatherCondition.LIGHT_RAIN,
        WeatherCondition.HEAVY_RAIN,
        WeatherCondition.LIGHT_RAIN,
      ];
  }
  return [WeatherCondition.DRY, WeatherCondition.DRY, WeatherCondition.DRY, WeatherCondition.DRY];
}

export function buildSingleWeekendGridOrder(career: CareerState): string[] {
  const playerTeam = getPlayerTeam(career);
  const ids = getTierRaceDrivers(career, playerTeam.tier)
    .slice(0, 20)
    .map((d) => d.id);
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = ids[i];
    ids[i] = ids[j];
    ids[j] = tmp;
  }
  return ids;
}

export function buildSingleWeekendSession(config: SingleWeekendConfig): SingleWeekendSession {
  const baseCircuit = getSingleWeekendCircuit(config);
  const raceLaps = computeSingleWeekendLaps(baseCircuit.laps, config.raceLength);

  // createNewCareer() è puro (niente localStorage): la sessione nasce in memoria.
  const career = createNewCareer(config.teamId, 'Team Principal');
  const playerTeam = getPlayerTeam(career);
  const tier: SeriesTier = playerTeam.tier;

  // Calendario transitorio di 2 round sullo stesso circuito: getCurrentCircuit()
  // resta sul circuito scelto e isSeasonFinale resta false (niente doppi punti).
  career.calendars = { ...career.calendars, [tier]: [baseCircuit.id, baseCircuit.id] };
  career.currentRoundIndex = 0;

  // Giri e luce: si tocca solo la copia transitoria (map crea un nuovo array,
  // CIRCUITS resta intatto). Tramonto = nuovo biome 'SUNSET'; Giorno su un
  // circuito notturno torna al biome diurno 'PARK'.
  career.circuits = career.circuits.map((c) =>
    c.id === baseCircuit.id
      ? {
          ...c,
          laps: raceLaps,
          isNight: config.timeOfDay === 'SUNSET' ? false : c.isNight,
          mapTheme:
            config.timeOfDay === 'SUNSET'
              ? 'SUNSET'
              : config.timeOfDay === 'DAY' && c.mapTheme === 'NIGHT'
                ? 'PARK'
                : c.mapTheme,
        }
      : c
  );

  // Pilota seguito in slot 1: scambio ruoli solo nella copia transitoria.
  const teamDrivers = career.drivers.filter((d) => d.teamId === career.playerTeamId);
  const chosen = teamDrivers.find((d) => d.id === config.driverId);
  if (chosen && chosen.role !== 'STARTER_1') {
    const currentStarter1 = teamDrivers.find((d) => d.role === 'STARTER_1');
    if (currentStarter1) {
      currentStarter1.role = 'STARTER_2';
      chosen.role = 'STARTER_1';
    }
  }

  const initialPhase: SingleWeekendSession['initialPhase'] =
    config.format === 'RACE_ONLY'
      ? 'RACE_3D'
      : config.format === 'QUALI_RACE'
        ? 'QUALIFYING'
        : 'PRACTICE';

  return {
    career,
    initialPhase,
    gridOrder: config.format === 'RACE_ONLY' ? buildSingleWeekendGridOrder(career) : null,
    forecast: buildSingleWeekendForecast(config.weather),
    glbTrackKey: config.glbTrackKey,
  };
}
