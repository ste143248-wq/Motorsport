import {
  CATEGORY_PERF_RANGES,
  createEmptyLedger,
  createSponsorPoolForTier,
  getHqUpkeepStepAdd,
  getTierEconomyScale,
  HQ_UPGRADE_COSTS,
} from '../data/economyConfig';
import {
  createCentroScoutingBuilding,
  createDefaultTierRegulations,
  createExtraScoutDrivers,
  createInitialPitCrewRoster,
  createInitialRegulationsByTier,
  createNewCareer,
  generateSeasonalRookieDrivers,
  pickDriverRaceNumber,
  REAL_F1_PRESETS,
  SEASONAL_GMA_TEMPLATES,
} from '../data/initialDatabase';
import {
  CarPart,
  CarSetup,
  CareerState,
  ChassisProfile,
  Circuit,
  Driver,
  FinancialLedger,
  FuelRule,
  GmaAiVoteEntry,
  GMARule,
  GridFormat,
  HQBuilding,
  LiveryConfig,
  MailMessage,
  NavSection,
  PartType,
  PitCrewMember,
  PointsSystem,
  RaceCarTelemetry,
  RaceWeekendSetupState,
  RegulationPatchKey,
  ScoutingMission,
  SeriesTier,
  SpecPartType,
  SponsorOffer,
  StaffMember,
  Team,
  TierRegulations,
  TireCompound,
  WeatherCondition,
} from '../types/game';

// Chiave del vecchio salvataggio unico. Esportata SOLO per la migrazione
// una-tantum in saveSlots.ts: il percorso principale ora è IndexedDB
// (multi-slot). saveCareer/loadCareer restano per compatibilità, ma App
// non li usa più come percorso principale.
export const STORAGE_KEY = 'apex_principal_career_v1';
const CUSTOM_DB_KEY = 'apex_principal_custom_db_v2';

export const POINTS_TABLE = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
export const POINTS_TABLE_TOP8 = [10, 8, 6, 5, 4, 3, 2, 1];
export const POINTS_TABLE_ALL20 = [25, 22, 20, 18, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1];

export interface CustomDatabaseData {
  teams: Team[];
  drivers: Driver[];
}

export function migrateCustomDatabaseToRealF1(data: CustomDatabaseData): CustomDatabaseData {
  const realNames = new Set(REAL_F1_PRESETS.map((p) => p.name));
  const wmcTeams = data.teams.filter((t) => t.tier === SeriesTier.WMC || t.id.startsWith('wmc_'));
  let changed = false;

  const teamPresetByTeamId = new Map<string, (typeof REAL_F1_PRESETS)[number]>();
  const nextTeams = data.teams.map((t) => {
    const idLower = t.id.toLowerCase();
    const nameLower = t.name.toLowerCase();
    let preset = REAL_F1_PRESETS.find(
      (p) => p.id === t.id || p.legacyKeywords.some((kw) => idLower.includes(kw) || nameLower.includes(kw))
    );
    if (!preset && t.tier === SeriesTier.WMC) {
      const idx = wmcTeams.findIndex((wt) => wt.id === t.id);
      if (idx >= 0 && idx < REAL_F1_PRESETS.length) preset = REAL_F1_PRESETS[idx];
    }
    if (!preset) return t;
    teamPresetByTeamId.set(t.id, preset);
    if (realNames.has(t.name)) return t;
    changed = true;
    return {
      ...t,
      name: preset.name,
      shortCode: preset.shortCode,
      livery: {
        pattern: preset.pattern,
        primaryColor: preset.primary,
        secondaryColor: preset.secondary,
        accentColor: preset.accent,
      },
    };
  });

  const realDriverNames = new Set(
    REAL_F1_PRESETS.flatMap((p) => [p.driver1.name, p.driver2.name])
  );

  const nextDrivers = data.drivers.map((d) => {
    if (!d.teamId) return d;
    const preset = teamPresetByTeamId.get(d.teamId);
    if (!preset) return d;
    if (realDriverNames.has(d.name)) return d;
    const target = d.role === 'STARTER_1' ? preset.driver1 : d.role === 'STARTER_2' ? preset.driver2 : null;
    if (!target) return d;
    changed = true;
    return {
      ...d,
      name: target.name,
      shortName: target.shortName,
      nationality: target.nationality,
      age: target.age,
    };
  });

  return changed ? { teams: nextTeams, drivers: nextDrivers } : data;
}

export function migrateCareerToRealF1(state: CareerState): CareerState {
  if ((state.version ?? 1) >= 4 && state.pitCrewRoster && state.pitCrewRoster.length >= 8 && state.seasonLedger) {
    return state;
  }

  const realTeamNames = new Set(REAL_F1_PRESETS.map((p) => p.name));
  const realDriverNames = new Set(
    REAL_F1_PRESETS.flatMap((p) => [p.driver1.name, p.driver2.name])
  );

  const wmcTeams = state.teams.filter((t) => t.tier === SeriesTier.WMC || t.id.startsWith('wmc_'));
  const teamPresetByTeamId = new Map<string, (typeof REAL_F1_PRESETS)[number]>();

  const teams = state.teams.map((t) => {
    const idLower = t.id.toLowerCase();
    const nameLower = t.name.toLowerCase();
    let preset = REAL_F1_PRESETS.find(
      (p) => p.id === t.id || p.legacyKeywords.some((kw) => idLower.includes(kw) || nameLower.includes(kw))
    );
    if (!preset && t.tier === SeriesTier.WMC) {
      const idx = wmcTeams.findIndex((wt) => wt.id === t.id);
      if (idx >= 0 && idx < REAL_F1_PRESETS.length) preset = REAL_F1_PRESETS[idx];
    }
    if (!preset) return t;
    teamPresetByTeamId.set(t.id, preset);
    if (realTeamNames.has(t.name)) return t;

    const isPlayer = t.id === state.playerTeamId;
    return {
      ...t,
      name: preset.name,
      shortCode: preset.shortCode,
      livery: isPlayer
        ? t.livery
        : {
            pattern: preset.pattern,
            primaryColor: preset.primary,
            secondaryColor: preset.secondary,
            accentColor: preset.accent,
          },
    };
  });

  const drivers = state.drivers.map((d) => {
    if (!d.teamId) return d;
    const preset = teamPresetByTeamId.get(d.teamId);
    if (!preset) return d;
    if (realDriverNames.has(d.name)) return d;
    const target = d.role === 'STARTER_1' ? preset.driver1 : d.role === 'STARTER_2' ? preset.driver2 : null;
    if (!target) return d;
    return {
      ...d,
      name: target.name,
      shortName: target.shortName,
      nationality: target.nationality,
      age: target.age,
    };
  });

  const playerTeam = teams.find((t) => t.id === state.playerTeamId) ?? teams[0];
  const pitCrewRoster =
    state.pitCrewRoster && state.pitCrewRoster.length >= 8
      ? state.pitCrewRoster
      : createInitialPitCrewRoster(playerTeam.tier);

  const tierPrefix = `${playerTeam.tier.toLowerCase()}_`;
  const hasTierSponsors = state.availableSponsors?.some((s) => s.id.startsWith(tierPrefix));

  return {
    ...state,
    version: 4,
    teams,
    drivers,
    pitCrewRoster,
    availableSponsors: hasTierSponsors ? state.availableSponsors : createSponsorPoolForTier(playerTeam.tier),
    seasonLedger: state.seasonLedger ?? createEmptyLedger(),
    lastRaceLedger: state.lastRaceLedger ?? null,
  };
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
    return migrateCustomDatabaseToRealF1(parsed);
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
    let migrated = migrateCareerToRealF1(parsed);
    if (migrated.seasonObjectiveConfirmed === undefined) {
      const hasStarted = migrated.currentRoundIndex > 0 || migrated.day > 1;
      if (hasStarted) {
        migrated = {
          ...migrated,
          seasonObjectiveConfirmed: true,
          seasonBudgetClaimed: migrated.seasonBudgetClaimed ?? true,
        };
      } else {
        const hasObjectiveMail = migrated.inbox.some((m) => m.actionKind === 'SEASON_OBJECTIVE');
        const playerTeam = getPlayerTeam(migrated);
        const nextInbox = hasObjectiveMail
          ? migrated.inbox
          : [
              {
                id: `mail_obj_s${migrated.season}`,
                from: 'Presidente Scuderia',
                role: 'Proprietà',
                category: 'PRESIDENTE' as const,
                subject: `Obiettivo Stagionale & Mandato · ${playerTeam.name}`,
                body: `Il consiglio ti chiede di confermare l'obiettivo costruttori per la Stagione ${migrated.season} in ${playerTeam.tier}. Una volta confermato, riceverai subito il relativo Budget Stagionale Presidente sul saldo della scuderia.`,
                day: migrated.day,
                read: false,
                requiresAction: true,
                actionTaken: false,
                actionKind: 'SEASON_OBJECTIVE' as const,
              },
              ...migrated.inbox.filter((m) => m.id !== 'mail_1'),
            ];
        migrated = {
          ...migrated,
          seasonObjectiveConfirmed: false,
          seasonBudgetClaimed: false,
          inbox: nextInbox,
        };
      }
    } else if (migrated.seasonBudgetClaimed === undefined) {
      migrated = {
        ...migrated,
        seasonBudgetClaimed: Boolean(migrated.seasonObjectiveConfirmed),
      };
    }
    // Backfill explicit upfrontBonus & objectiveType/objectiveLabel on existing saved sponsors
    const playerTier = getPlayerTeam(migrated).tier;
    const freshPool = createSponsorPoolForTier(playerTier);
    const poolById = new Map(freshPool.map((o) => [o.id, o]));
    let sponsorPatched = false;
    const nextAvailSponsors = migrated.availableSponsors.map((o) => {
      const ref = poolById.get(o.id);
      if (ref && (o.objectiveLabel === undefined || o.upfrontBonus === undefined)) {
        sponsorPatched = true;
        return {
          ...o,
          upfrontBonus: o.upfrontBonus ?? ref.upfrontBonus ?? 0,
          objectiveType: o.objectiveType ?? ref.objectiveType,
          objectiveLabel: o.objectiveLabel ?? ref.objectiveLabel,
        };
      }
      return o;
    });
    const nextActiveSponsors = migrated.sponsors.map((sp) => {
      const ref = poolById.get(sp.offer.id);
      if (ref && (sp.offer.objectiveLabel === undefined || sp.offer.upfrontBonus === undefined)) {
        sponsorPatched = true;
        return {
          ...sp,
          offer: {
            ...sp.offer,
            upfrontBonus: sp.offer.upfrontBonus ?? ref.upfrontBonus ?? 0,
            objectiveType: sp.offer.objectiveType ?? ref.objectiveType,
            objectiveLabel: sp.offer.objectiveLabel ?? ref.objectiveLabel,
          },
        };
      }
      return sp;
    });
    if (sponsorPatched) {
      migrated = {
        ...migrated,
        availableSponsors: nextAvailSponsors,
        sponsors: nextActiveSponsors,
      };
    }
    const existingIds = new Set(migrated.drivers.map((d) => d.id));
    const missingScouts = createExtraScoutDrivers().filter((d) => !existingIds.has(d.id));
    if (missingScouts.length > 0) {
      migrated = {
        ...migrated,
        drivers: [...migrated.drivers, ...missingScouts],
      };
    }

    // Ensure all existing drivers carry a persistent race number
    if (migrated.drivers.some((d) => d.raceNumber == null)) {
      migrated = {
        ...migrated,
        drivers: migrated.drivers.map((d, idx) =>
          d.raceNumber != null ? d : { ...d, raceNumber: pickDriverRaceNumber(d.name, idx) }
        ),
      };
    }

    // Ensure Centro Scouting building and scoutingQueue exist on older saves
    if (!migrated.buildings.some((b) => b.id === 'centroScouting')) {
      migrated = {
        ...migrated,
        buildings: [...migrated.buildings, createCentroScoutingBuilding()],
      };
    }
    if (migrated.scoutingQueue === undefined) {
      migrated = {
        ...migrated,
        scoutingQueue: [],
      };
    }

    // Migrate GMA rules to single-proposal-at-a-time + ensure initial vote points >= 1
    const proposedRules = migrated.gmaRules.filter((r) => r.status === 'PROPOSED');
    if (proposedRules.length > 1) {
      const keepProposal = proposedRules.find((r) => r.playerVoted !== null) ?? proposedRules[0];
      const passedOrRejected = migrated.gmaRules.filter((r) => r.status !== 'PROPOSED');
      migrated = {
        ...migrated,
        gmaRules: [...passedOrRejected, keepProposal],
        inbox: migrated.inbox.map((m) =>
          m.id === 'mail_4' && m.subject.includes('4 proposte')
            ? {
                ...m,
                subject: 'Convocazione Assemblea GMA: 1 proposta al voto',
                body: `È aperta la votazione GMA sulla proposta "${keepProposal.title}". Apri l'Assemblea GMA per votare A Favore, Contro o Astenerti prima della prossima gara.`,
                requiresAction: true,
                actionTaken: keepProposal.playerVoted !== null,
                actionKind: 'GMA_VOTE' as const,
                actionLabel: 'Vota / Apri Assemblea GMA',
                actionSection: NavSection.GMA,
              }
            : m
        ),
      };
    }

    const activeUnvoted = migrated.gmaRules.find(
      (r) => r.status === 'PROPOSED' && r.playerVoted === null
    );
    const pTeamMigrated = getPlayerTeam(migrated);
    if (
      (activeUnvoted && pTeamMigrated.gmaVotePoints <= 0) ||
      (migrated.day === 1 && migrated.currentRoundIndex === 0 && pTeamMigrated.gmaVotePoints !== 1 && activeUnvoted)
    ) {
      migrated = {
        ...migrated,
        teams: migrated.teams.map((t) =>
          t.id === migrated.playerTeamId ? { ...t, gmaVotePoints: 1 } : t
        ),
      };
    }

    // Backfill regulationsByTier (syncing any legacy passed GMA rules) & AI votes on active proposals
    if (!migrated.regulationsByTier) {
      const regMap = createInitialRegulationsByTier();
      ([SeriesTier.WMC, SeriesTier.APSC, SeriesTier.ERS] as SeriesTier[]).forEach((tier) => {
        const passed = migrated.gmaRules.filter(
          (r) => r.status === 'PASSED' && (r.targetSeries === 'ALL' || r.targetSeries === tier)
        );
        passed.forEach((r) => {
          if (r.ruleKey === 'FASTEST_LAP' || r.id === 'gma_1') regMap[tier].fastestLapBonus = true;
          if (r.ruleKey === 'DOUBLE_POINTS_FINALE') regMap[tier].doublePointsFinale = true;
          if (r.ruleKey === 'REFUELING_ALLOWED' || r.id === 'gma_4') regMap[tier].fuelRule = 'TANK_50';
          if (r.ruleKey === 'REVERSE_GRID_TOP_8' || r.id === 'gma_2') regMap[tier].gridFormat = 'REVERSE_TOP10';
        });
      });
      migrated = { ...migrated, regulationsByTier: regMap };
    }
    const rulesMissingAiVotes = migrated.gmaRules.some(
      (r) => r.status === 'PROPOSED' && (!r.aiVotes || r.aiVotes.length === 0)
    );
    if (rulesMissingAiVotes) {
      migrated = {
        ...migrated,
        gmaRules: migrated.gmaRules.map((r) => {
          if (r.status !== 'PROPOSED' || (r.aiVotes && r.aiVotes.length > 0)) return r;
          const targetTier = r.targetSeries === 'ALL' ? getPlayerTeam(migrated).tier : r.targetSeries;
          const action =
            r.regulationAction ??
            (r.ruleKey === 'FASTEST_LAP'
              ? 'MOD_FASTEST_LAP_ON'
              : r.ruleKey === 'REFUELING_ALLOWED'
                ? 'FUEL_50'
                : r.ruleKey === 'DOUBLE_POINTS_FINALE'
                  ? 'MOD_DOUBLE_FINALE_ON'
                  : r.ruleKey === 'REVERSE_GRID_TOP_8'
                    ? 'GRID_REVERSE_TOP10'
                    : undefined);
          const aiVotes = buildAiVotesForRule(migrated, targetTier, action);
          return {
            ...r,
            regulationAction: action,
            aiVotes,
            votesFor:
              aiVotes.filter((v) => v.leaning === 'FOR').length + (r.playerVoted === 'FOR' ? 1 : 0),
            votesAgainst:
              aiVotes.filter((v) => v.leaning === 'AGAINST').length +
              (r.playerVoted === 'AGAINST' ? 1 : 0),
          };
        }),
      };
    }

    // Sync calibrated HQ upgrade costs across existing saves without resetting levels
    let hqPatched = false;
    const syncedBuildings = migrated.buildings.map((b) => {
      const needsSync =
        !b.upgradeCosts ||
        b.upgradeCosts.length !== 4 ||
        b.upgradeCosts.some((c, i) => c !== HQ_UPGRADE_COSTS[i]);
      if (needsSync) {
        hqPatched = true;
        return {
          ...b,
          upgradeCosts: [...HQ_UPGRADE_COSTS] as [number, number, number, number],
        };
      }
      return b;
    });
    if (hqPatched) {
      migrated = {
        ...migrated,
        buildings: syncedBuildings,
      };
    }

    if (migrated !== parsed) {
      saveCareer(migrated);
    }
    return migrated;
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

export function score20ToStars(score20: number): number {
  return Math.max(0.5, Math.min(5.0, Math.round((score20 / 4) * 2) / 2));
}

export function getDriverStars(d: Driver): number {
  return score20ToStars(getDriverOverall(d));
}

export function getDriverPotentialStars(d: Driver): number {
  return Math.max(getDriverStars(d), score20ToStars(d.potential));
}

export function getStaffOverall(s: StaffMember): number {
  return Number(
    ((s.skillDesign + s.skillReliability + s.skillStrategy + s.skillSetup) / 4).toFixed(1)
  );
}

export function getStaffStars(s: StaffMember): number {
  return score20ToStars(getStaffOverall(s));
}

export function getPitCrewMemberStars(m: PitCrewMember): number {
  return score20ToStars((m.speed + m.consistency) / 2);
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

export interface ActiveRaceLineup {
  slot1Driver: Driver;
  slot2Driver: Driver;
  slot1ReplacedFor: Driver | null;
  slot2ReplacedFor: Driver | null;
  reserve: Driver | null;
}

const EMERGENCY_SUB_PROFILES = [
  { name: 'Matteo Conti', shortName: 'CON', nationality: 'ITA' },
  { name: 'Lucas Moreau', shortName: 'MOR', nationality: 'FRA' },
];

export function createEmergencySubstituteDriver(team: Team, slot: 1 | 2): Driver {
  const prof = EMERGENCY_SUB_PROFILES[(slot - 1) % EMERGENCY_SUB_PROFILES.length];
  return {
    id: `sub_${team.id}_slot${slot}`,
    name: prof.name,
    shortName: prof.shortName,
    nationality: prof.nationality,
    age: 23,
    teamId: team.id,
    role: slot === 1 ? 'STARTER_1' : 'STARTER_2',
    tierOrigin: team.tier,
    attributes: {
      frenata: 10,
      curva: 10,
      rettilineo: 10,
      sorpasso: 10,
      difesa: 11,
      costanza: 11,
      adattabilita: 10,
      formaFisica: 12,
      feedback: 9,
    },
    potential: 13,
    morale: 74,
    marketability: 32,
    salaryPerRace: 0,
    contractRacesLeft: 1,
    traits: ['Sostituto Temporaneo'],
    seasonPoints: 0,
    careerWins: 0,
    careerPodiums: 0,
    scouted: true,
    emergencySubstitute: true,
  };
}

export function getActiveRaceLineup(state: CareerState): ActiveRaceLineup {
  const playerTeam = getPlayerTeam(state);
  const { starter1, starter2, reserve } = getPlayerDrivers(state);
  let reserveAssigned = false;

  const isHealthy = (d: Driver | null | undefined): d is Driver =>
    Boolean(d) && (d!.injuredRacesLeft ?? 0) <= 0;

  let slot1Driver = starter1;
  let slot1ReplacedFor: Driver | null = null;
  if (!isHealthy(starter1)) {
    slot1ReplacedFor = starter1;
    if (isHealthy(reserve) && !reserveAssigned) {
      slot1Driver = reserve;
      reserveAssigned = true;
    } else {
      slot1Driver = createEmergencySubstituteDriver(playerTeam, 1);
    }
  }

  let slot2Driver = starter2;
  let slot2ReplacedFor: Driver | null = null;
  if (!isHealthy(starter2)) {
    slot2ReplacedFor = starter2;
    if (isHealthy(reserve) && !reserveAssigned) {
      slot2Driver = reserve;
      reserveAssigned = true;
    } else {
      slot2Driver = createEmergencySubstituteDriver(playerTeam, 2);
    }
  }

  return {
    slot1Driver,
    slot2Driver,
    slot1ReplacedFor,
    slot2ReplacedFor,
    reserve,
  };
}

export function getTierRaceDrivers(state: CareerState, tier: SeriesTier): Driver[] {
  const tierTeams = state.teams.filter((t) => t.tier === tier);
  const lineup = getActiveRaceLineup(state);
  const result: Driver[] = [];

  tierTeams.forEach((tm) => {
    if (tm.id === state.playerTeamId) {
      result.push(lineup.slot1Driver, lineup.slot2Driver);
      return;
    }
    const starters = state.drivers.filter(
      (d) => d.teamId === tm.id && (d.role === 'STARTER_1' || d.role === 'STARTER_2')
    );
    const reserve = state.drivers.find(
      (d) => d.teamId === tm.id && d.role === 'RESERVE' && (d.injuredRacesLeft ?? 0) <= 0
    );
    let aiReserveUsed = false;
    starters.slice(0, 2).forEach((d, idx) => {
      if ((d.injuredRacesLeft ?? 0) > 0) {
        if (reserve && !aiReserveUsed) {
          aiReserveUsed = true;
          result.push(reserve);
        } else {
          result.push(createEmergencySubstituteDriver(tm, idx === 0 ? 1 : 2));
        }
      } else {
        result.push(d);
      }
    });
  });

  return result.slice(0, 20);
}

export function getBuildingLevel(state: CareerState, id: HQBuilding['id']): number {
  return state.buildings.find((b) => b.id === id)?.level ?? 1;
}

export function getScoutingDurationDays(state: CareerState): number {
  const lv = getBuildingLevel(state, 'centroScouting');
  return Math.max(4, 9 - lv); // Lv.1: 8g, Lv.2: 7g, Lv.3: 6g, Lv.4: 5g, Lv.5: 4g
}

export function getScoutingActiveSlots(state: CareerState): number {
  const lv = getBuildingLevel(state, 'centroScouting');
  return lv >= 5 ? 4 : lv >= 3 ? 3 : 2; // Lv.1-2: 2 slot, Lv.3-4: 3 slot, Lv.5: 4 slot
}

export function startScoutingMission(
  state: CareerState,
  targetKind: 'DRIVER' | 'STAFF',
  targetId: string
): CareerState {
  const existingQueue = state.scoutingQueue ?? [];
  if (existingQueue.some((m) => m.targetKind === targetKind && m.targetId === targetId)) {
    return state;
  }
  if (targetKind === 'DRIVER') {
    const drv = state.drivers.find((d) => d.id === targetId);
    if (!drv || drv.scouted) return state;
  } else {
    const st = state.staff.find((s) => s.id === targetId);
    if (!st || st.scouted) return state;
  }
  const daysTotal = getScoutingDurationDays(state);
  const mission: ScoutingMission = {
    id: `scout_${targetKind.toLowerCase()}_${targetId}_${Date.now()}`,
    targetKind,
    targetId,
    daysTotal,
    daysLeft: daysTotal,
    queuedAtDay: state.day,
  };
  return {
    ...state,
    scoutingQueue: [...existingQueue, mission],
  };
}

export function cancelScoutingMission(
  state: CareerState,
  targetOrMissionId: string
): CareerState {
  const existingQueue = state.scoutingQueue ?? [];
  const filtered = existingQueue.filter(
    (m) => m.id !== targetOrMissionId && m.targetId !== targetOrMissionId
  );
  if (filtered.length === existingQueue.length) return state;
  return {
    ...state,
    scoutingQueue: filtered,
  };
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

export function getTierRegulations(state: CareerState, tier?: SeriesTier): TierRegulations {
  const targetTier = tier ?? getPlayerTeam(state).tier;
  const raw = state.regulationsByTier?.[targetTier];
  if (!raw) return createDefaultTierRegulations();
  return {
    ...createDefaultTierRegulations(),
    ...raw,
    specParts: Array.isArray(raw.specParts) ? raw.specParts : [],
    specPartValues: raw.specPartValues ?? {},
  };
}

export function getMaxFuelLapsForRule(totalLaps: number, fuelRule: FuelRule): number {
  if (fuelRule === 'TANK_50') return Math.max(4, Math.floor(totalLaps * 0.5));
  if (fuelRule === 'TANK_80') return Math.max(6, Math.floor(totalLaps * 0.8));
  return totalLaps;
}

export function getPointsTableForSystem(pointsSystem: PointsSystem): number[] {
  switch (pointsSystem) {
    case 'TOP8_CLASSIC':
      return POINTS_TABLE_TOP8;
    case 'ALL_20':
      return POINTS_TABLE_ALL20;
    case 'TOP10_STD':
    default:
      return POINTS_TABLE;
  }
}

export function isDryCompound(compound: TireCompound): boolean {
  return (
    compound === TireCompound.SOFT ||
    compound === TireCompound.MEDIUM ||
    compound === TireCompound.HARD
  );
}

export function isSpecPartActive(
  state: CareerState,
  partType: PartType,
  tier?: SeriesTier
): boolean {
  const regs = getTierRegulations(state, tier);
  return regs.specParts.includes(partType as SpecPartType);
}

export function getFuelRuleLabel(rule: FuelRule): string {
  switch (rule) {
    case 'TANK_50':
      return 'Serbatoio 50% (Refuel ON)';
    case 'TANK_80':
      return 'Serbatoio 80% (Refuel ON)';
    case 'BANNED':
    default:
      return 'Vietato (100% Gara)';
  }
}

export function getPointsSystemLabel(sys: PointsSystem): string {
  switch (sys) {
    case 'TOP8_CLASSIC':
      return 'Top 8 (10-8-6-5-4-3-2-1)';
    case 'ALL_20':
      return 'Tutti 1°–20° (25→1 pt)';
    case 'TOP10_STD':
    default:
      return 'Top 10 (25-18-15-12-10-8-6-4-2-1)';
  }
}

export function getGridFormatLabel(fmt: GridFormat): string {
  switch (fmt) {
    case 'REVERSE_TOP10':
      return 'Griglia Invertita Top 10';
    case 'REVERSE_FULL':
      return 'Griglia Invertita Completa';
    case 'CLASSIC_QUALI':
    default:
      return 'Qualifica Classica';
  }
}

export function getTireRuleLabel(rule: TierRegulations['tireRule']): string {
  switch (rule) {
    case 'MANDATORY_TWO_DRY':
      return 'Obbligo 2 Mescole Dry (+20s)';
    case 'TOP10_QUALI_TIRE':
      return 'Top 10 con Gomme Qualifica';
    case 'FREE':
    default:
      return 'Scelta Libera';
  }
}

export function getUpcomingGmaSchedule(state: CareerState): number[] {
  const tier = getPlayerTeam(state).tier;
  const totalRounds = state.calendars[tier].length;
  const vote2 = Math.max(2, Math.floor(totalRounds / 3));
  const vote3 = Math.max(vote2 + 2, Math.floor((totalRounds * 2) / 3));
  const list = [1, vote2 + 1, vote3 + 1, totalRounds];
  return Array.from(new Set(list)).filter((r) => r >= state.currentRoundIndex + 1 && r <= totalRounds);
}

export function buildAiVotesForRule(
  state: CareerState,
  tier: SeriesTier,
  action?: RegulationPatchKey
): GmaAiVoteEntry[] {
  const aiTeams = state.teams
    .filter((t) => t.tier === tier && t.id !== state.playerTeamId)
    .slice(0, 9);
  const seed = (action ? action.length * 7 : 13) + state.season * 11 + state.currentRoundIndex * 5;
  const sortedByPower = [...aiTeams].sort((a, b) => {
    const avgA = Object.values(a.carBaseStats).reduce((s, v) => s + v, 0) / 6;
    const avgB = Object.values(b.carBaseStats).reduce((s, v) => s + v, 0) / 6;
    return avgB - avgA;
  });
  const topIds = new Set(sortedByPower.slice(0, 4).map((t) => t.id));

  return aiTeams.map((tm, idx) => {
    const isTop = topIds.has(tm.id);
    let leaning: 'FOR' | 'AGAINST';
    if (
      action === 'GRID_REVERSE_TOP10' ||
      action === 'GRID_REVERSE_FULL' ||
      action === 'SPEC_FRENI_ON' ||
      action === 'SPEC_SOSPENSIONI_ON' ||
      action === 'SPEC_CAMBIO_ON' ||
      action === 'POINTS_ALL_20'
    ) {
      // Midfield/backmarkers tend to favor equalizers & reverse grids; top teams oppose
      leaning = isTop ? ((idx + seed) % 4 === 0 ? 'FOR' : 'AGAINST') : (idx + seed) % 5 === 0 ? 'AGAINST' : 'FOR';
    } else if (action === 'MOD_POLE_BONUS_ON' || action === 'ERS_ALLOWED' || action === 'POINTS_TOP8_CLASSIC') {
      leaning = isTop ? 'FOR' : (idx + seed) % 3 === 0 ? 'FOR' : 'AGAINST';
    } else {
      leaning = (idx * 3 + seed) % 2 === 0 ? 'FOR' : 'AGAINST';
    }
    return {
      teamId: tm.id,
      shortCode: tm.shortCode,
      teamName: tm.name,
      leaning,
    };
  });
}

export function applySpecPartsToTier(state: CareerState, tier: SeriesTier): void {
  const regs = getTierRegulations(state, tier);
  if (regs.specParts.length === 0) return;
  const range = CATEGORY_PERF_RANGES[tier];
  const tierTeams = state.teams.filter((t) => t.tier === tier);
  if (tierTeams.length === 0) return;

  const nextSpecValues: Partial<Record<SpecPartType, number>> = { ...(regs.specPartValues ?? {}) };

  regs.specParts.forEach((pt) => {
    let canonical = nextSpecValues[pt];
    if (typeof canonical !== 'number' || !Number.isFinite(canonical)) {
      const avg =
        tierTeams.reduce((s, t) => s + (t.carBaseStats[pt] ?? range.minRating), 0) /
        tierTeams.length;
      canonical = Number(Math.max(range.minRating, Math.min(range.maxRating, avg)).toFixed(1));
      nextSpecValues[pt] = canonical;
    }

    // Equalize all 10 teams in the tier
    state.teams.forEach((tm) => {
      if (tm.tier === tier) {
        tm.carBaseStats[pt] = canonical!;
      }
    });

    // If player is in this tier, equalize their CarPart inventory & cancel conflicting design job
    const playerTeam = state.teams.find((t) => t.id === state.playerTeamId);
    if (playerTeam && playerTeam.tier === tier) {
      const specPerf = Math.round(canonical * 10);
      state.parts = state.parts.map((p) =>
        p.type === pt
          ? {
              ...p,
              performance: specPerf,
              maxPerformance: specPerf,
              isIllegal: false,
              illegalRisk: 0,
              upgradeTarget: null,
              assignedMechanics: 0,
            }
          : p
      );
      if (state.activeDesignJob && state.activeDesignJob.type === pt) {
        state.activeDesignJob = null;
      }
    }
  });

  state.regulationsByTier = {
    ...(state.regulationsByTier ?? createInitialRegulationsByTier()),
    [tier]: {
      ...regs,
      specPartValues: nextSpecValues,
    },
  };
}

export function applyRegulationPatchToTier(
  state: CareerState,
  target: SeriesTier | 'ALL',
  action: RegulationPatchKey
): void {
  const tiers: SeriesTier[] =
    target === 'ALL' ? [SeriesTier.WMC, SeriesTier.APSC, SeriesTier.ERS] : [target];
  if (!state.regulationsByTier) {
    state.regulationsByTier = createInitialRegulationsByTier();
  }

  tiers.forEach((tier) => {
    const regs = getTierRegulations(state, tier);
    const prevSpecParts = new Set<SpecPartType>(regs.specParts);
    const nextSpecParts = new Set<SpecPartType>(regs.specParts);
    const nextSpecValues: Partial<Record<SpecPartType, number>> = { ...(regs.specPartValues ?? {}) };

    switch (action) {
      case 'FUEL_BANNED':
        regs.fuelRule = 'BANNED';
        break;
      case 'FUEL_80':
        regs.fuelRule = 'TANK_80';
        break;
      case 'FUEL_50':
        regs.fuelRule = 'TANK_50';
        break;
      case 'POINTS_TOP10_STD':
        regs.pointsSystem = 'TOP10_STD';
        break;
      case 'POINTS_TOP8_CLASSIC':
        regs.pointsSystem = 'TOP8_CLASSIC';
        break;
      case 'POINTS_ALL_20':
        regs.pointsSystem = 'ALL_20';
        break;
      case 'MOD_DOUBLE_FINALE_ON':
        regs.doublePointsFinale = true;
        break;
      case 'MOD_DOUBLE_FINALE_OFF':
        regs.doublePointsFinale = false;
        break;
      case 'MOD_POLE_BONUS_ON':
        regs.polePositionBonus = true;
        break;
      case 'MOD_POLE_BONUS_OFF':
        regs.polePositionBonus = false;
        break;
      case 'MOD_FASTEST_LAP_ON':
        regs.fastestLapBonus = true;
        break;
      case 'MOD_FASTEST_LAP_OFF':
        regs.fastestLapBonus = false;
        break;
      case 'GRID_CLASSIC':
        regs.gridFormat = 'CLASSIC_QUALI';
        break;
      case 'GRID_REVERSE_TOP10':
        regs.gridFormat = 'REVERSE_TOP10';
        break;
      case 'GRID_REVERSE_FULL':
        regs.gridFormat = 'REVERSE_FULL';
        break;
      case 'TIRE_FREE':
        regs.tireRule = 'FREE';
        break;
      case 'TIRE_TWO_DRY':
        regs.tireRule = 'MANDATORY_TWO_DRY';
        break;
      case 'TIRE_TOP10_QUALI':
        regs.tireRule = 'TOP10_QUALI_TIRE';
        break;
      case 'SPEC_FRENI_ON':
        nextSpecParts.add(PartType.FRENI);
        delete nextSpecValues[PartType.FRENI];
        break;
      case 'SPEC_FRENI_OFF':
        nextSpecParts.delete(PartType.FRENI);
        delete nextSpecValues[PartType.FRENI];
        break;
      case 'SPEC_SOSPENSIONI_ON':
        nextSpecParts.add(PartType.SOSPENSIONI);
        delete nextSpecValues[PartType.SOSPENSIONI];
        break;
      case 'SPEC_SOSPENSIONI_OFF':
        nextSpecParts.delete(PartType.SOSPENSIONI);
        delete nextSpecValues[PartType.SOSPENSIONI];
        break;
      case 'SPEC_CAMBIO_ON':
        nextSpecParts.add(PartType.CAMBIO);
        delete nextSpecValues[PartType.CAMBIO];
        break;
      case 'SPEC_CAMBIO_OFF':
        nextSpecParts.delete(PartType.CAMBIO);
        delete nextSpecValues[PartType.CAMBIO];
        break;
      case 'SAFETY_VSC_SC':
        regs.safetyRule = 'VSC_AND_SC';
        break;
      case 'SAFETY_SC_ONLY':
        regs.safetyRule = 'SC_ONLY';
        break;
      case 'ERS_ALLOWED':
        regs.ersAllowed = true;
        break;
      case 'ERS_BANNED':
        regs.ersAllowed = false;
        break;
    }

    const unlockedSpecTypes = Array.from(prevSpecParts).filter((pt) => !nextSpecParts.has(pt));
    regs.specParts = Array.from(nextSpecParts);
    regs.specPartValues = nextSpecValues;
    state.regulationsByTier![tier] = regs;

    if (regs.specParts.length > 0) {
      applySpecPartsToTier(state, tier);
    }

    // Restore upgrade headroom (maxPerformance) on player's inventory parts when a SPEC_*_OFF rule passes
    if (unlockedSpecTypes.length > 0) {
      const playerTeam = state.teams.find((t) => t.id === state.playerTeamId);
      if (playerTeam && playerTeam.tier === tier) {
        const upgradeHeadroom = 30 + Math.max(0, (state.chassis?.improvability ?? 3) - 3) * 12;
        state.parts = state.parts.map((p) =>
          unlockedSpecTypes.includes(p.type as SpecPartType)
            ? {
                ...p,
                maxPerformance: Math.max(p.maxPerformance, p.performance + upgradeHeadroom),
              }
            : p
        );
      }
    }
  });
}

export function describeRegulationActionEffect(action?: RegulationPatchKey): string {
  switch (action) {
    case 'FUEL_BANNED':
      return 'Slider carburante al 100% e rifornimento ai box disabilitato.';
    case 'FUEL_80':
      return 'Serbatoio massimo tagliato all’80% dei giri GP e rifornimento ai box attivo (+0.06s/giro).';
    case 'FUEL_50':
      return 'Serbatoio massimo dimezzato al 50% dei giri GP e rifornimento ai box attivo (+0.06s/giro).';
    case 'POINTS_TOP10_STD':
      return 'Nuova scala punti: Top 10 (25-18-15-12-10-8-6-4-2-1).';
    case 'POINTS_TOP8_CLASSIC':
      return 'Nuova scala punti: Top 8 Classico (10-8-6-5-4-3-2-1).';
    case 'POINTS_ALL_20':
      return 'Nuova scala punti: Tutti a Punti (dal 1° al 20°, da 25 pt a 1 pt).';
    case 'MOD_DOUBLE_FINALE_ON':
      return 'I punti base dell’ultima gara di stagione sono ora raddoppiati.';
    case 'MOD_DOUBLE_FINALE_OFF':
      return 'Ultima gara di stagione riportata a punteggio standard.';
    case 'MOD_POLE_BONUS_ON':
      return 'Bonus +2 pt attivo per il pilota in Pole Position.';
    case 'MOD_POLE_BONUS_OFF':
      return 'Bonus +2 pt Pole Position rimosso.';
    case 'MOD_FASTEST_LAP_ON':
      return 'Bonus +1 pt attivo per il giro più veloce (in Top 10).';
    case 'MOD_FASTEST_LAP_OFF':
      return 'Bonus +1 pt Giro Veloce rimosso.';
    case 'GRID_CLASSIC':
      return 'Schieramento determinato da qualifica classica Q1/Q2/Q3.';
    case 'GRID_REVERSE_TOP10':
      return 'Qualifica saltata: i primi 10 della classifica campionato partono invertiti.';
    case 'GRID_REVERSE_FULL':
      return 'Qualifica saltata: tutti e 20 i piloti schierati in ordine inverso rispetto alla classifica.';
    case 'TIRE_FREE':
      return 'Nessun vincolo regolamentare sulle mescole di gara.';
    case 'TIRE_TWO_DRY':
      return 'In gara asciutta obbligo di almeno 2 mescole dry diverse (+20s penalità se violato).';
    case 'TIRE_TOP10_QUALI':
      return 'I Top 10 partono obbligatoriamente con la mescola usata in qualifica.';
    case 'SPEC_FRENI_ON':
      return 'Freni resi monomarca: tutte le 10 scuderie livellate e progettazione Freni bloccata.';
    case 'SPEC_FRENI_OFF':
      return 'Sviluppo e progettazione Freni nuovamente liberi.';
    case 'SPEC_SOSPENSIONI_ON':
      return 'Sospensioni rese monomarca: tutte le 10 scuderie livellate e sviluppo bloccato.';
    case 'SPEC_SOSPENSIONI_OFF':
      return 'Sviluppo e progettazione Sospensioni nuovamente liberi.';
    case 'SPEC_CAMBIO_ON':
      return 'Cambio reso monomarca: tutte le 10 scuderie livellate e sviluppo bloccato.';
    case 'SPEC_CAMBIO_OFF':
      return 'Sviluppo e progettazione Cambio nuovamente liberi.';
    case 'SAFETY_VSC_SC':
      return 'Virtual Safety Car e Safety Car reale entrambe abilitate.';
    case 'SAFETY_SC_ONLY':
      return 'Virtual Safety Car disattivata: ammessa solo la Safety Car reale.';
    case 'ERS_ALLOWED':
      return 'Boost Elettrico ERS abilitato per tutti i piloti in gara.';
    case 'ERS_BANNED':
      return 'Sistema ibrido ERS vietato: pulsante Boost disabilitato in gara.';
    default:
      return 'Regola applicata al campionato.';
  }
}

export function computeChampionshipReverseGrid(
  state: CareerState,
  tier: SeriesTier,
  driverIds: string[],
  format: GridFormat
): string[] {
  if (format === 'CLASSIC_QUALI') return driverIds;
  const drvMap = new Map(state.drivers.map((d) => [d.id, d]));
  const standings = [...driverIds].sort((a, b) => {
    const da = drvMap.get(a);
    const db = drvMap.get(b);
    const ptsDiff = (db?.seasonPoints ?? 0) - (da?.seasonPoints ?? 0);
    if (ptsDiff !== 0) return ptsDiff;
    const winsDiff = (db?.careerWins ?? 0) - (da?.careerWins ?? 0);
    if (winsDiff !== 0) return winsDiff;
    return (db ? getDriverOverall(db) : 0) - (da ? getDriverOverall(da) : 0);
  });

  if (format === 'REVERSE_TOP10') {
    const k = Math.min(10, standings.length);
    return [...standings.slice(0, k).reverse(), ...standings.slice(k)];
  }
  if (format === 'REVERSE_FULL') {
    return [...standings].reverse();
  }
  void tier;
  return standings;
}

export interface RacePointsBreakdownEntry {
  driverId: string;
  finalPos: number;
  basePts: number;
  multiplier: number;
  poleBonus: number;
  flBonus: number;
  totalPts: number;
  penaltySec: number;
  penaltyReason: string | null;
  isFastestLap: boolean;
  isPole: boolean;
  usedDryCount: number;
}

function buildRacePointsBreakdownForOrdered(
  ordered: RaceCarTelemetry[],
  regs: TierRegulations,
  isSeasonFinale: boolean,
  poleDriverId?: string | null
): {
  ordered: RaceCarTelemetry[];
  breakdownByDriver: Record<string, RacePointsBreakdownEntry>;
  fastestDriverId: string | null;
  pointsTable: number[];
  multiplier: number;
} {
  let fastestDriverId: string | null = null;
  let bestLap = 99999;
  ordered.forEach((c) => {
    if (!c.retired && c.bestLapSec > 0 && c.bestLapSec < bestLap) {
      bestLap = c.bestLapSec;
      fastestDriverId = c.driverId;
    }
  });

  const pointsTable = getPointsTableForSystem(regs.pointsSystem);
  const multiplier = isSeasonFinale && regs.doublePointsFinale ? 2 : 1;
  const breakdownByDriver: Record<string, RacePointsBreakdownEntry> = {};

  ordered.forEach((car, idx) => {
    const finalPos = idx + 1;
    const dryCount = new Set(
      (car.usedDryCompounds ?? (isDryCompound(car.compound) ? [car.compound] : [])).filter(
        isDryCompound
      )
    ).size;
    const basePts = !car.retired && finalPos <= pointsTable.length ? pointsTable[finalPos - 1] : 0;
    const isPole = Boolean(poleDriverId && car.driverId === poleDriverId && regs.gridFormat === 'CLASSIC_QUALI');
    const poleBonus = regs.polePositionBonus && isPole ? 2 : 0;
    const isFastestLap = Boolean(fastestDriverId && car.driverId === fastestDriverId);
    const flBonus =
      regs.fastestLapBonus && isFastestLap && !car.retired && finalPos <= 10 ? 1 : 0;
    const totalPts = basePts * multiplier + poleBonus + flBonus;

    breakdownByDriver[car.driverId] = {
      driverId: car.driverId,
      finalPos,
      basePts,
      multiplier,
      poleBonus,
      flBonus,
      totalPts,
      penaltySec: car.penaltySec ?? 0,
      penaltyReason: car.penaltyReason ?? null,
      isFastestLap,
      isPole,
      usedDryCount: dryCount,
    };
  });

  return { ordered, breakdownByDriver, fastestDriverId, pointsTable, multiplier };
}

export function calculateRacePointsBreakdown(
  results: RaceCarTelemetry[],
  regs: TierRegulations,
  isSeasonFinale: boolean,
  poleDriverId?: string | null,
  hadRain?: boolean
): {
  ordered: RaceCarTelemetry[];
  breakdownByDriver: Record<string, RacePointsBreakdownEntry>;
  fastestDriverId: string | null;
  pointsTable: number[];
  multiplier: number;
} {
  const dryRace = !hadRain;
  const withPenalties = results.map((rawCar) => {
    const car = { ...rawCar };
    const dryUsed = new Set(
      (car.usedDryCompounds ?? (isDryCompound(car.compound) ? [car.compound] : [])).filter(
        isDryCompound
      )
    );
    let penaltySec = car.penaltySec ?? 0;
    let penaltyReason = car.penaltyReason ?? null;

    if (
      regs.tireRule === 'MANDATORY_TWO_DRY' &&
      dryRace &&
      !car.retired &&
      dryUsed.size < 2
    ) {
      if (!penaltyReason || !penaltyReason.includes('2 mescole')) {
        penaltySec += 20;
        penaltyReason = 'Penalità +20s (meno di 2 mescole dry)';
      }
    }

    car.penaltySec = penaltySec;
    car.penaltyReason = penaltyReason;
    return car;
  });

  // Sort finished cars by total race time including penalties; keep original position as tie-breaker
  withPenalties.sort((a, b) => {
    if (a.retired && !b.retired) return 1;
    if (!a.retired && b.retired) return -1;
    if (a.retired && b.retired) return a.position - b.position;
    if (a.lap !== b.lap) return b.lap - a.lap;
    const tA = (a.totalTimeSec || 0) + (a.penaltySec || 0);
    const tB = (b.totalTimeSec || 0) + (b.penaltySec || 0);
    if (Math.abs(tA - tB) > 0.001) return tA - tB;
    return a.position - b.position;
  });

  const ordered = withPenalties.map((car, idx) => ({
    ...car,
    position: idx + 1,
  }));

  return buildRacePointsBreakdownForOrdered(ordered, regs, isSeasonFinale, poleDriverId);
}

export function isGmaRuleActive(
  state: CareerState,
  ruleKey: NonNullable<GMARule['ruleKey']>,
  tier?: SeriesTier
): boolean {
  const targetTier = tier ?? getPlayerTeam(state).tier;
  const regs = getTierRegulations(state, targetTier);
  if (ruleKey === 'FASTEST_LAP') return regs.fastestLapBonus;
  if (ruleKey === 'DOUBLE_POINTS_FINALE') return regs.doublePointsFinale;
  if (ruleKey === 'REFUELING_ALLOWED') return regs.fuelRule !== 'BANNED';
  if (ruleKey === 'REVERSE_GRID_TOP_8') return regs.gridFormat !== 'CLASSIC_QUALI';
  return state.gmaRules.some(
    (r) =>
      r.status === 'PASSED' &&
      (r.targetSeries === 'ALL' || r.targetSeries === targetTier) &&
      (r.ruleKey === ruleKey ||
        (ruleKey === 'DESIGN_COST_CAP' && r.id === 'gma_3'))
  );
}

export function getExpiredPersonnel(state: CareerState): {
  drivers: Driver[];
  staff: StaffMember[];
} {
  const drivers = state.drivers.filter(
    (d) =>
      d.teamId === state.playerTeamId &&
      (d.role === 'STARTER_1' || d.role === 'STARTER_2') &&
      d.contractRacesLeft <= 0
  );
  const staff = state.staff.filter(
    (s) => s.teamId === state.playerTeamId && s.contractRacesLeft <= 0
  );
  return { drivers, staff };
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

export function getSeasonLedger(state: CareerState): FinancialLedger {
  return state.seasonLedger ?? createEmptyLedger();
}

export function getTeamCommercialAppeal(state: CareerState): {
  hospLevel: number;
  driverMarketability: number;
  commercialScore: number;
  unlockedStars: number;
} {
  const team = getPlayerTeam(state);
  const { starter1, starter2 } = getPlayerDrivers(state);
  const hospLevel = getBuildingLevel(state, 'ospitalita');
  const driverMarketability = Math.round(
    ((starter1?.marketability ?? 50) + (starter2?.marketability ?? 50)) / 2
  );
  const commercialScore = Math.max(
    15,
    Math.min(
      100,
      Math.round(driverMarketability * 0.55 + team.chairmanConfidence * 0.2 + (hospLevel - 1) * 12)
    )
  );
  let unlockedStars = 1;
  if (hospLevel >= 1 && commercialScore >= 25) unlockedStars = 2;
  if (hospLevel >= 2 && commercialScore >= 45) unlockedStars = 3;
  if (hospLevel >= 3 && commercialScore >= 65) unlockedStars = 4;
  if (hospLevel >= 4 && commercialScore >= 78) unlockedStars = 5;

  return { hospLevel, driverMarketability, commercialScore, unlockedStars };
}

export function canSignSponsorOffer(
  state: CareerState,
  offer: SponsorOffer
): { allowed: boolean; reason?: string } {
  const appeal = getTeamCommercialAppeal(state);
  const minMarket = offer.minMarketability ?? 0;
  if (appeal.hospLevel < offer.minHospitalityLevel && appeal.commercialScore < minMarket) {
    return {
      allowed: false,
      reason: `Ospitalità Lv.${offer.minHospitalityLevel} e Attrattività ${minMarket}%`,
    };
  }
  if (appeal.hospLevel < offer.minHospitalityLevel) {
    return { allowed: false, reason: `Richiede Ospitalità Lv.${offer.minHospitalityLevel}` };
  }
  if (appeal.commercialScore < minMarket) {
    return { allowed: false, reason: `Richiede Attrattività ${minMarket}%` };
  }
  return { allowed: true };
}

export function calculateWeeklyFinancePreview(state: CareerState) {
  const team = getPlayerTeam(state);
  const econ = getTierEconomyScale(team.tier);
  const teamDrivers = state.drivers.filter((d) => d.teamId === team.id);
  const teamStaff = state.staff.filter((s) => s.teamId === team.id);

  const fixedSponsors = state.sponsors.reduce((sum, s) => sum + s.offer.fixedPerRace, 0);
  const potentialBonusSponsors = state.sponsors.reduce(
    (sum, s) => sum + (s.offer.kind === 'BONUS' ? s.offer.bonusAmount : 0),
    0
  );
  const tourBoxLevel = getBuildingLevel(state, 'tourBox');
  const tourIncome = tourBoxLevel * econ.tourBoxPerLevel;
  const positionPrizeEst = Math.round((econ.gpPrizeTop + econ.gpPrizeFloor) * 0.45);
  const tvRightsEst = econ.tvRightsPerRace;
  const prizesAndTvEst = positionPrizeEst + tvRightsEst;

  const driverWages = teamDrivers.reduce((sum, d) => sum + d.salaryPerRace, 0);
  const staffWages = teamStaff.reduce((sum, s) => sum + s.salaryPerRace, 0);
  const pitCrewWages = econ.pitCrewWagesPerRace;
  const staffAndCrewWages = staffWages + pitCrewWages;
  const hqUpkeep = state.buildings.reduce((sum, b) => sum + b.upkeepPerRace, 0);
  const raceTravel = econ.raceTravelPerRace;

  const incomeEst = fixedSponsors + tourIncome + prizesAndTvEst;
  const expensesEst = driverWages + staffAndCrewWages + hqUpkeep + raceTravel;

  return {
    incomeEst,
    fixedSponsors,
    potentialBonusSponsors,
    tourIncome,
    positionPrizeEst,
    tvRightsEst,
    prizesAndTvEst,
    basePrizeEst: prizesAndTvEst,
    driverWages,
    staffWages,
    pitCrewWages,
    staffAndCrewWages,
    hqUpkeep,
    raceTravel,
    expensesEst,
    netEst: incomeEst - expensesEst,
  };
}

export function getFactoryPriorityMultipliers(priority: 0 | 25 | 50 | 75 | 100 = 50): {
  perfMult: number;
  relMult: number;
  perfPct: number;
  relPct: number;
} {
  const perfPct = Math.max(0, Math.min(100, 100 - priority));
  const relPct = Math.max(0, Math.min(100, priority));
  // 50/50 -> 1.0x each; 100/0 -> 2.0x Perf / 0x (Paused) Rel; 75/25 -> 1.5x / 0.5x
  return {
    perfMult: perfPct / 50,
    relMult: relPct / 50,
    perfPct,
    relPct,
  };
}

export function getFactoryMechanicScale(assignedMechanics: number): number {
  if (assignedMechanics <= 0) return 0;
  return 1 + (assignedMechanics - 1) * 0.62;
}

export type FactoryAxisEta =
  | { kind: 'DAYS'; days: number }
  | { kind: 'MAX' }
  | { kind: 'PAUSED' }
  | { kind: 'IDLE' };

export interface FactoryPartSplitEta {
  perf: FactoryAxisEta;
  rel: FactoryAxisEta;
  perfDays: number | null;
  relDays: number | null;
}

function getFactoryRates(state: CareerState, assignedMechanics: number) {
  const chief = state.staff.find((s) => s.teamId === state.playerTeamId && s.role === 'CHIEF_ENGINEER');
  const chassis = getChassisProfile(state);
  const factoryBaseBonus =
    1 +
    (getBuildingLevel(state, 'fabbrica') - 1) * 0.22 +
    (getBuildingLevel(state, 'centroDesign') - 1) * 0.1;
  const chiefPerfFactor = Math.max(
    0.85,
    (chief ? 1 + (chief.skillDesign - 10) * 0.02 : 1) * (1 + (chassis.improvability - 3) * 0.08)
  );
  const chiefRelFactor = Math.max(
    0.85,
    (chief ? 1 + (chief.skillReliability - 10) * 0.025 : 1) * (1 + (chassis.repairability - 3) * 0.08)
  );
  const { perfMult, relMult, perfPct, relPct } = getFactoryPriorityMultipliers(
    state.factoryReliabilityPriority ?? 50
  );
  const mechScale = getFactoryMechanicScale(assignedMechanics);

  return {
    perfPct,
    relPct,
    perfRate: mechScale * 2.45 * factoryBaseBonus * chiefPerfFactor * perfMult,
    relRate: mechScale * 2.45 * factoryBaseBonus * chiefRelFactor * relMult,
  };
}

export function estimateFactoryPartSplitDays(
  state: CareerState,
  part: CarPart
): FactoryPartSplitEta {
  const perfRem = Math.max(0, part.maxPerformance - part.performance);
  const relRem = Math.max(0, 100 - part.reliability);

  const isPerfSelected =
    part.assignedMechanics > 0 &&
    (part.upgradeTarget === 'PERFORMANCE' || part.upgradeTarget === 'BOTH');
  const isRelSelected =
    part.assignedMechanics > 0 &&
    (part.upgradeTarget === 'RELIABILITY' || part.upgradeTarget === 'BOTH');

  const { perfPct, relPct, perfRate, relRate } = getFactoryRates(state, part.assignedMechanics);

  let perf: FactoryAxisEta;
  let perfDays: number | null = null;
  if (perfRem <= 0) {
    perf = { kind: 'MAX' };
  } else if (!isPerfSelected) {
    perf = { kind: 'IDLE' };
  } else if (perfPct <= 0 || perfRate <= 0) {
    perf = { kind: 'PAUSED' };
  } else {
    perfDays = Math.max(1, Math.ceil(perfRem / Math.max(0.2, perfRate)));
    perf = { kind: 'DAYS', days: perfDays };
  }

  let rel: FactoryAxisEta;
  let relDays: number | null = null;
  if (relRem <= 0) {
    rel = { kind: 'MAX' };
  } else if (!isRelSelected) {
    rel = { kind: 'IDLE' };
  } else if (relPct <= 0 || relRate <= 0) {
    rel = { kind: 'PAUSED' };
  } else {
    relDays = Math.max(1, Math.ceil(relRem / Math.max(0.2, relRate)));
    rel = { kind: 'DAYS', days: relDays };
  }

  return { perf, rel, perfDays, relDays };
}

export function estimateTotalFactorySplitDays(state: CareerState): {
  perf: FactoryAxisEta;
  rel: FactoryAxisEta;
} {
  let maxPerfDays = 0;
  let hasPerfDays = false;
  let hasPerfPaused = false;
  let hasPerfMaxOnly = false;

  let maxRelDays = 0;
  let hasRelDays = false;
  let hasRelPaused = false;
  let hasRelMaxOnly = false;

  for (const part of state.parts) {
    if (part.assignedMechanics <= 0 || !part.upgradeTarget) continue;
    const split = estimateFactoryPartSplitDays(state, part);

    if (part.upgradeTarget === 'PERFORMANCE' || part.upgradeTarget === 'BOTH') {
      if (split.perf.kind === 'DAYS') {
        hasPerfDays = true;
        if (split.perf.days > maxPerfDays) maxPerfDays = split.perf.days;
      } else if (split.perf.kind === 'PAUSED') {
        hasPerfPaused = true;
      } else if (split.perf.kind === 'MAX') {
        hasPerfMaxOnly = true;
      }
    }

    if (part.upgradeTarget === 'RELIABILITY' || part.upgradeTarget === 'BOTH') {
      if (split.rel.kind === 'DAYS') {
        hasRelDays = true;
        if (split.rel.days > maxRelDays) maxRelDays = split.rel.days;
      } else if (split.rel.kind === 'PAUSED') {
        hasRelPaused = true;
      } else if (split.rel.kind === 'MAX') {
        hasRelMaxOnly = true;
      }
    }
  }

  const perf: FactoryAxisEta = hasPerfDays
    ? { kind: 'DAYS', days: maxPerfDays }
    : hasPerfPaused
      ? { kind: 'PAUSED' }
      : hasPerfMaxOnly
        ? { kind: 'MAX' }
        : { kind: 'IDLE' };

  const rel: FactoryAxisEta = hasRelDays
    ? { kind: 'DAYS', days: maxRelDays }
    : hasRelPaused
      ? { kind: 'PAUSED' }
      : hasRelMaxOnly
        ? { kind: 'MAX' }
        : { kind: 'IDLE' };

  return { perf, rel };
}

export function estimateFactoryPartDays(state: CareerState, part: CarPart): number | null {
  const split = estimateFactoryPartSplitDays(state, part);
  const vals = [split.perfDays, split.relDays].filter((v): v is number => v !== null);
  return vals.length ? Math.max(...vals) : null;
}

export function estimateTotalFactoryDays(state: CareerState): number {
  const split = estimateTotalFactorySplitDays(state);
  const vals = [
    split.perf.kind === 'DAYS' ? split.perf.days : 0,
    split.rel.kind === 'DAYS' ? split.rel.days : 0,
  ];
  return Math.max(...vals);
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
      const gradeTag = job.grade ? ` ${job.grade}` : ` Spec-Lv.${job.specLevel}`;
      const newPart: CarPart = {
        id: `part_${Date.now()}_${Math.floor(Math.random() * 999)}`,
        type: job.type,
        name: `${getPartLabel(job.type)}${gradeTag}`,
        specLevel: job.specLevel,
        grade: job.grade,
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

  // 2. Advance Factory Upgrades on parts (Fabbrica + Centro Design + Chief Engineer + Chassis stats + Priority Slider)
  next.parts = next.parts.map((part) => {
    if (!part.upgradeTarget || part.assignedMechanics <= 0) return part;

    const isBoth = part.upgradeTarget === 'BOTH';
    const { perfRate, relRate } = getFactoryRates(next, part.assignedMechanics);

    let nextPerf = part.performance;
    let nextRel = part.reliability;

    if ((part.upgradeTarget === 'PERFORMANCE' || isBoth) && perfRate > 0) {
      if (part.performance < part.maxPerformance) {
        const gainPerf = Math.max(1, Math.round(elapsed * perfRate));
        nextPerf = Math.min(part.maxPerformance, part.performance + gainPerf);
      }
    }

    if ((part.upgradeTarget === 'RELIABILITY' || isBoth) && relRate > 0) {
      if (part.reliability < 100) {
        const gainRel = Math.max(1, Math.round(elapsed * relRate));
        nextRel = Math.min(100, part.reliability + gainRel);
      }
    }

    const perfDone = nextPerf >= part.maxPerformance;
    const relDone = nextRel >= 100;

    let nextTarget: CarPart['upgradeTarget'] = part.upgradeTarget;
    if (nextTarget === 'BOTH') {
      if (perfDone && relDone) nextTarget = null;
      else if (perfDone) nextTarget = 'RELIABILITY';
      else if (relDone) nextTarget = 'PERFORMANCE';
    } else if (nextTarget === 'PERFORMANCE' && perfDone) {
      nextTarget = null;
    } else if (nextTarget === 'RELIABILITY' && relDone) {
      nextTarget = null;
    }

    return {
      ...part,
      performance: nextPerf,
      reliability: nextRel,
      upgradeTarget: nextTarget,
      assignedMechanics: nextTarget === null ? 0 : part.assignedMechanics,
    };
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
        upkeepPerRace: b.upkeepPerRace + getHqUpkeepStepAdd(newLv),
      };
    }
    return { ...b, upgradingDaysLeft: rem };
  });

  // 4. Update Pit Crew training AND synchronize individual pitCrewRoster mechanics
  const roster = getPitCrewRoster(next);
  const trainGain = elapsed >= 5 ? 1 : 0;
  const updatedRoster = roster.map((m) => {
    if (m.role === 'RESERVE') {
      return { ...m, stamina: Math.min(100, m.stamina + Math.round(elapsed * 1.3)) };
    }
    if (next.pitCrew.trainingFocus === 'VELOCITA') {
      return {
        ...m,
        speed: Math.min(20, m.speed + trainGain),
        stamina: Math.max(35, m.stamina - Math.round(elapsed * 0.4)),
      };
    }
    if (next.pitCrew.trainingFocus === 'AFFIDABILITA') {
      return {
        ...m,
        consistency: Math.min(20, m.consistency + trainGain),
        stamina: Math.max(35, m.stamina - Math.round(elapsed * 0.4)),
      };
    }
    return { ...m, stamina: Math.min(100, m.stamina + Math.round(elapsed * 1.4)) };
  });
  next.pitCrewRoster = updatedRoster;

  const activeCrew = updatedRoster.filter((m) => m.role !== 'RESERVE');
  if (activeCrew.length > 0) {
    const avgSpd = activeCrew.reduce((sum, m) => sum + m.speed, 0) / activeCrew.length;
    const avgCons = activeCrew.reduce((sum, m) => sum + m.consistency, 0) / activeCrew.length;
    const avgStam = Math.round(activeCrew.reduce((sum, m) => sum + m.stamina, 0) / activeCrew.length);
    next.pitCrew.speedRating = Math.min(99, Math.max(20, Math.round(avgSpd * 4.7)));
    next.pitCrew.consistencyRating = Math.min(99, Math.max(20, Math.round(avgCons * 4.7)));
    next.pitCrew.stamina = avgStam;
  }

  // 5. Medical center boosts fitness slightly + rare random training/off-track injury event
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

  const playerStarters = next.drivers.filter(
    (d) =>
      d.teamId === next.playerTeamId &&
      (d.role === 'STARTER_1' || d.role === 'STARTER_2')
  );
  const anyStarterInjured = playerStarters.some((d) => (d.injuredRacesLeft ?? 0) > 0);
  if (
    elapsed >= 4 &&
    next.currentRoundIndex > 0 &&
    !anyStarterInjured &&
    playerStarters.length > 0 &&
    Math.random() < (medLevel >= 3 ? 0.015 : 0.028)
  ) {
    const victim = playerStarters[Math.floor(Math.random() * playerStarters.length)];
    const offTrackReasons = [
      'Affaticamento cervicale in allenamento',
      'Contusione al polso in sessione kart',
      'Contrattura lombare al simulatore',
    ];
    const injReason = offTrackReasons[Math.floor(Math.random() * offTrackReasons.length)];
    const injRaces = Math.random() < 0.65 ? 1 : 2;
    const reserveDrv = next.drivers.find(
      (d) => d.teamId === next.playerTeamId && d.role === 'RESERVE' && (d.injuredRacesLeft ?? 0) <= 0
    );
    next.drivers = next.drivers.map((d) =>
      d.id === victim.id ? { ...d, injuredRacesLeft: injRaces, injuryReason: injReason } : d
    );
    inboxAdds.unshift({
      id: `mail_injury_offtrack_${Date.now()}`,
      from: 'Staff Medico Scuderia',
      role: 'Bollettino Medico',
      category: 'PILOTI',
      subject: `Infortunio ${victim.name}: stop per ${injRaces} GP`,
      body: `Brutta notizia dal centro medico: ${victim.name} ha riportato "${injReason}" e dovrà saltare i prossimi ${injRaces} Gran Premi. ${
        reserveDrv
          ? `Il Terzo Pilota ${reserveDrv.name} è pronto a sostituirlo in pista.`
          : 'Non hai un Terzo Pilota sano a contratto: verrà impiegato un sostituto temporaneo.'
      }`,
      day: next.day,
      read: false,
      actionLabel: 'Gestisci Piloti',
      actionSection: NavSection.DRIVERS,
    });
  }

  // 5b. Advance Progressive Scouting Queue day-by-day (unlimited queue, 2-4 active parallel slots based on Centro Scouting)
  let scoutingQueue = [...(next.scoutingQueue ?? [])];
  if (scoutingQueue.length > 0) {
    for (let dayStep = 0; dayStep < elapsed && scoutingQueue.length > 0; dayStep++) {
      const activeSlots = getScoutingActiveSlots(next);
      const nextQueue: ScoutingMission[] = [];
      for (let i = 0; i < scoutingQueue.length; i++) {
        const mission = scoutingQueue[i];
        if (i < activeSlots) {
          const remDays = mission.daysLeft - 1;
          if (remDays <= 0) {
            if (mission.targetKind === 'DRIVER') {
              const drvIdx = next.drivers.findIndex((d) => d.id === mission.targetId);
              if (drvIdx >= 0) {
                const revealed = { ...next.drivers[drvIdx], scouted: true };
                next.drivers[drvIdx] = revealed;
                const ovr = getDriverOverall(revealed);
                const curStars = getDriverStars(revealed);
                const potStars = getDriverPotentialStars(revealed);
                const tm = next.teams.find((t) => t.id === revealed.teamId);
                const prodigyTag =
                  potStars >= 4.5 && revealed.age <= 22 ? ' · PRODIGIO GENERAZIONALE!' : '';
                inboxAdds.unshift({
                  id: `mail_scout_drv_${revealed.id}_${next.day}_${dayStep}`,
                  from: 'Capo Osservatore',
                  role: 'Centro Scouting',
                  category: 'PILOTI',
                  subject: `Report Osservazione: ${revealed.name} (${curStars.toFixed(1)}★ · Pot. ${potStars.toFixed(1)}★${prodigyTag})`,
                  body: `Analisi completata su ${revealed.name} (#${revealed.raceNumber ?? '-'}, ${revealed.age} anni, ${revealed.nationality}, ${tm?.name ?? 'Svincolato'}). Media tecnica: ${ovr}/20 · Valore attuale: ${curStars.toFixed(1)}★ · Potenziale massimo: ${potStars.toFixed(1)}★ · Richiesta d'ingaggio: ${formatMoney(revealed.salaryPerRace)}/GP · Tratti: ${revealed.traits.join(', ')}.`,
                  day: next.day,
                  read: false,
                  actionLabel: 'Apri Scouting',
                  actionSection: NavSection.SCOUTING,
                });
              }
            } else {
              const stIdx = next.staff.findIndex((s) => s.id === mission.targetId);
              if (stIdx >= 0) {
                const revealed = { ...next.staff[stIdx], scouted: true };
                next.staff[stIdx] = revealed;
                const stars = getStaffStars(revealed);
                const tm = next.teams.find((t) => t.id === revealed.teamId);
                inboxAdds.unshift({
                  id: `mail_scout_staff_${revealed.id}_${next.day}_${dayStep}`,
                  from: 'Capo Osservatore',
                  role: 'Centro Scouting',
                  category: 'INGEGNERIA',
                  subject: `Report Tecnico: ${revealed.name} (${stars.toFixed(1)}★)`,
                  body: `Dossier sbloccato per ${revealed.name} (${revealed.role === 'CHIEF_ENGINEER' ? 'Ingegnere Capo' : 'Ingegnere di Pista'}, ${tm?.name ?? 'Svincolato'}): Valutazione ${stars.toFixed(1)}★ · Prog. ${revealed.skillDesign}/20, Affid. ${revealed.skillReliability}/20, Strat. ${revealed.skillStrategy}/20, Assetto ${revealed.skillSetup}/20 · Ingaggio: ${formatMoney(revealed.salaryPerRace)}/GP.`,
                  day: next.day,
                  read: false,
                  actionLabel: 'Apri Scouting',
                  actionSection: NavSection.SCOUTING,
                });
              }
            }
            continue;
          }
          nextQueue.push({ ...mission, daysLeft: remDays });
        } else {
          nextQueue.push(mission);
        }
      }
      scoutingQueue = nextQueue;
    }
    next.scoutingQueue = scoutingQueue;
  }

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

  next.inbox = inboxAdds.slice(0, 60);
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
  const raceEngineers = state.staff.filter((s) => s.teamId === state.playerTeamId && s.role === 'RACE_ENGINEER');
  const re1SetupBonus = raceEngineers[0] ? Math.max(-2, Math.round((raceEngineers[0].skillSetup - 8) * 0.6)) : 0;
  const re2SetupBonus = raceEngineers[1] ? Math.max(-2, Math.round((raceEngineers[1].skillSetup - 8) * 0.6)) : 0;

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
  const lineup = getActiveRaceLineup(state);
  const tierDrivers = getTierRaceDrivers(state, team.tier);

  const feel1 = calculateSetupFeeling(initial1, ideal1, simBonus + re1SetupBonus);
  const feel2 = calculateSetupFeeling(initial2, ideal2, simBonus + re2SetupBonus);

  return {
    circuitId: circuit.id,
    forecast,
    practiceDone: false,
    qualifyingDone: false,
    driver1Setup: initial1,
    driver2Setup: initial2,
    driver1Ideal: ideal1,
    driver2Ideal: ideal2,
    driver1Knowledge: feel1,
    driver2Knowledge: feel2,
    driver1FeedbackText: generateSetupFeedback(initial1, ideal1, feel1),
    driver2FeedbackText: generateSetupFeedback(initial2, ideal2, feel2),
    gridOrder: tierDrivers.slice(0, 20).map((d) => d.id),
    qualifyingTimes: {},
    slot1DriverId: lineup.slot1Driver.id,
    slot2DriverId: lineup.slot2Driver.id,
  };
}

export function simulateQualifyingGrid(state: CareerState, weekend: RaceWeekendSetupState): RaceWeekendSetupState {
  const team = getPlayerTeam(state);
  const circuit = state.circuits.find((c) => c.id === weekend.circuitId) ?? state.circuits[0];
  const tierTeams = state.teams.filter((t) => t.tier === team.tier);
  const lineup = getActiveRaceLineup(state);
  const starters = getTierRaceDrivers(state, team.tier);

  const playerRating1 = getCarRatingForSlot(state, 1);
  const playerRating2 = getCarRatingForSlot(state, 2);
  const baseLap = 74 + circuit.lengthKm * 2.2;

  const times: Record<string, number> = {};
  starters.forEach((d) => {
    const drvTeam = tierTeams.find((t) => t.id === d.teamId) ?? team;
    const isP = drvTeam.id === team.id;
    const slot = isP
      ? d.id === (weekend.slot1DriverId ?? lineup.slot1Driver.id)
        ? 1
        : 2
      : d.role === 'STARTER_1'
        ? 1
        : 2;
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

  let sortedIds = [...starters]
    .sort((a, b) => (times[a.id] ?? 999) - (times[b.id] ?? 999))
    .map((d) => d.id);

  const tierRegs = getTierRegulations(state, team.tier);
  const poleDriverId = sortedIds[0] ?? null;

  // Apply GMA Starting Grid Format from current championship standings
  if (tierRegs.gridFormat === 'REVERSE_TOP10' || tierRegs.gridFormat === 'REVERSE_FULL') {
    sortedIds = computeChampionshipReverseGrid(state, team.tier, sortedIds, tierRegs.gridFormat);
  }

  return {
    ...weekend,
    qualifyingDone: true,
    gridOrder: sortedIds,
    qualifyingTimes: times,
    poleDriverId: tierRegs.gridFormat === 'CLASSIC_QUALI' ? poleDriverId : null,
  };
}

const GROWABLE_ATTR_KEYS: Array<keyof Driver['attributes']> = [
  'curva',
  'frenata',
  'rettilineo',
  'sorpasso',
  'costanza',
  'adattabilita',
  'difesa',
  'feedback',
  'formaFisica',
];

function growDriverTowardPotential(driver: Driver, steps: number): number {
  const cap = Math.min(20, Math.max(10, driver.potential));
  let gained = 0;
  for (let i = 0; i < steps; i++) {
    const candidates = GROWABLE_ATTR_KEYS.filter((k) => driver.attributes[k] < cap).sort(
      (a, b) => driver.attributes[a] - driver.attributes[b]
    );
    if (candidates.length === 0) break;
    const pool = candidates.slice(0, Math.min(4, candidates.length));
    const chosen = pool[Math.floor(Math.random() * pool.length)];
    driver.attributes[chosen] = Math.min(20, driver.attributes[chosen] + 1);
    gained += 1;
  }
  return gained;
}

export function applyPostRaceResults(
  state: CareerState,
  finalResults: RaceCarTelemetry[],
  practiceReserveDriverId?: string | null,
  meta?: { poleDriverId?: string | null; hadRain?: boolean }
): CareerState {
  const next = structuredClone(state) as CareerState;
  const playerTeam = getPlayerTeam(next);
  const circuit = getCurrentCircuit(next);
  const playerTierRegs = getTierRegulations(next, playerTeam.tier);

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

  const hadRain = Boolean(meta?.hadRain);
  const poleDriverId =
    meta?.poleDriverId !== undefined
      ? meta.poleDriverId
      : next.activeRaceWeekend?.poleDriverId ??
        (playerTierRegs.gridFormat === 'CLASSIC_QUALI'
          ? next.activeRaceWeekend?.gridOrder[0] ?? null
          : null);

  const seasonCalendarLen = next.calendars[playerTeam.tier].length;
  const isSeasonFinale = next.currentRoundIndex + 1 >= seasonCalendarLen;

  // Apply real GMA points formula, modifiers & mandatory 2-dry-compound +20s penalty
  const initialBreakdown = calculateRacePointsBreakdown(
    finalResults,
    playerTierRegs,
    isSeasonFinale,
    poleDriverId,
    hadRain
  );
  const sortedResults = initialBreakdown.ordered.map((c) => ({ ...c }));

  // Apply +4 positions penalty for illegal part AFTER time-based sorting so it is not overwritten
  if (illegalPenaltyApplied) {
    let lastActiveIdx = -1;
    for (let i = sortedResults.length - 1; i >= 0; i--) {
      if (!sortedResults[i].retired) {
        lastActiveIdx = i;
        break;
      }
    }
    if (lastActiveIdx > 0) {
      for (let i = lastActiveIdx; i >= 0; i--) {
        if (sortedResults[i].isPlayer && !sortedResults[i].retired) {
          const targetIdx = Math.min(lastActiveIdx, i + 4);
          const [penalized] = sortedResults.splice(i, 1);
          penalized.penaltyReason = penalized.penaltyReason
            ? `${penalized.penaltyReason} · +4 pos. componente illegale`
            : 'Penalità +4 posizioni (componente illegale)';
          sortedResults.splice(targetIdx, 0, penalized);
        }
      }
      sortedResults.forEach((car, idx) => {
        car.position = idx + 1;
      });
    }
  }

  const finalBreakdown = buildRacePointsBreakdownForOrdered(
    sortedResults,
    playerTierRegs,
    isSeasonFinale,
    poleDriverId
  );
  const penalizedTireDrivers = finalBreakdown.ordered.filter(
    (c) => (c.penaltyReason ?? '').includes('2 mescole')
  );

  // Award points to Player Tier
  let p1Pos = 20;
  let p2Pos = 20;
  let p1DriverId = '';
  let p2DriverId = '';
  let p1Retired = false;
  let p2Retired = false;
  let p1Name = 'Pilota 1';
  let p2Name = 'Pilota 2';

  finalBreakdown.ordered.forEach((car, idx) => {
    const pos = idx + 1;
    const entry = finalBreakdown.breakdownByDriver[car.driverId];
    const pts = entry ? entry.totalPts : 0;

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
      p1DriverId = car.driverId;
      p1Retired = Boolean(car.retired);
      p1Name = car.driverName;
    } else if (car.isPlayer && car.playerSlot === 2) {
      p2Pos = pos;
      p2DriverId = car.driverId;
      p2Retired = Boolean(car.retired);
      p2Name = car.driverName;
    }
  });

  // Simulate AI races for the OTHER 2 tiers using each tier's active GMA points regulations
  const otherTiers = ([SeriesTier.WMC, SeriesTier.APSC, SeriesTier.ERS] as SeriesTier[]).filter(
    (t) => t !== playerTeam.tier
  );
  otherTiers.forEach((tier) => {
    const tierRegs = getTierRegulations(next, tier);
    const tierTeams = next.teams.filter((t) => t.tier === tier);
    const tierDrivers = next.drivers.filter(
      (d) => (d.role === 'STARTER_1' || d.role === 'STARTER_2') && tierTeams.some((t) => t.id === d.teamId)
    );
    const tierPointsTable = getPointsTableForSystem(tierRegs.pointsSystem);
    const otherFinaleMult =
      next.currentRoundIndex + 1 >= next.calendars[tier].length && tierRegs.doublePointsFinale
        ? 2
        : 1;
    const scored = tierDrivers
      .map((d) => {
        const tm = tierTeams.find((t) => t.id === d.teamId)!;
        const carScore = Object.values(tm.carBaseStats).reduce((a, b) => a + b, 0) / 6;
        const drvScore = getDriverOverall(d) * 3.5;
        return { driver: d, team: tm, score: carScore + drvScore + Math.random() * 14 };
      })
      .sort((a, b) => b.score - a.score);

    const poleIdx =
      tierRegs.polePositionBonus && tierRegs.gridFormat === 'CLASSIC_QUALI' && scored.length > 0
        ? Math.floor(Math.random() * Math.min(4, scored.length))
        : -1;
    const flIdx =
      tierRegs.fastestLapBonus && scored.length > 0
        ? Math.floor(Math.random() * Math.min(10, scored.length))
        : -1;

    scored.forEach((entry, idx) => {
      const base = idx < tierPointsTable.length ? tierPointsTable[idx] : 0;
      const poleBonus = idx === poleIdx ? 2 : 0;
      const flBonus = idx === flIdx ? 1 : 0;
      const pts = base * otherFinaleMult + poleBonus + flBonus;
      entry.driver.seasonPoints += pts;
      entry.team.seasonPoints += pts;
    });
  });

  // AI Team Active In-Season Development: 4 upgrade waves per season (~every 3-4 GP on 15 GP calendar)
  // Mid/backmarker AI: +45/+65 pt/season (+4.5..+6.5 rating); top teams near cap: +25/+40 pt/season diminishing returns
  const partKeys = Object.values(PartType);
  const prevWave = Math.floor((next.currentRoundIndex * 4) / Math.max(1, seasonCalendarLen));
  const nextWave = Math.floor(((next.currentRoundIndex + 1) * 4) / Math.max(1, seasonCalendarLen));
  const triggerAiDevWave = nextWave > prevWave;

  next.teams = next.teams.map((tm) => {
    if (tm.id === next.playerTeamId) return tm;
    const econ = getTierEconomyScale(tm.tier);
    const tierNet = Math.round(220_000 * econ.revenueMult);
    const nextBudget = tm.budget + tierNet;

    if (!triggerAiDevWave) {
      return { ...tm, budget: Math.max(800_000, nextBudget) };
    }

    const range = CATEGORY_PERF_RANGES[tm.tier];
    const span = Math.max(1, range.maxRating - range.minRating);
    const avgRating =
      partKeys.reduce((sum, pt) => sum + (tm.carBaseStats[pt] ?? range.minRating), 0) /
      partKeys.length;
    const progress = Math.max(0, Math.min(1, (avgRating - range.minRating) / span));

    // Interpolate seasonal gain target: low/midfield (~45..65 pt), top near cap (~25..40 pt)
    const minSeasonRatingGain = progress <= 0.65 ? 4.5 : 4.5 - ((progress - 0.65) / 0.35) * 2.0; // 4.5 -> 2.5
    const maxSeasonRatingGain = progress <= 0.65 ? 6.5 : 6.5 - ((progress - 0.65) / 0.35) * 2.5; // 6.5 -> 4.0
    const waveMin = minSeasonRatingGain / 4;
    const waveMax = maxSeasonRatingGain / 4;
    const waveBaseGain = waveMin + Math.random() * (waveMax - waveMin);

    // Extra damping as car approaches exact technological ceiling
    const headroom = Math.max(0, range.maxRating - avgRating);
    const capDamping = headroom < 3 ? Math.max(0.25, headroom / 3) : 1.0;

    const upgradedStats = { ...tm.carBaseStats };
    const tmRegs = getTierRegulations(next, tm.tier);
    partKeys.forEach((pt) => {
      if (tmRegs.specParts.includes(pt as SpecPartType)) {
        const specVal = tmRegs.specPartValues?.[pt as SpecPartType];
        if (typeof specVal === 'number') {
          upgradedStats[pt] = specVal;
        }
        return;
      }
      const partVar = 0.8 + Math.random() * 0.4;
      const curVal = upgradedStats[pt] ?? range.minRating;
      const gain = waveBaseGain * capDamping * partVar;
      upgradedStats[pt] = Number(Math.min(range.maxRating, curVal + gain).toFixed(1));
    });

    const nextHqAvg =
      nextBudget > 6_000_000 && Math.random() < 0.2
        ? Math.min(5, Number((tm.hqLevelAvg + 0.1).toFixed(2)))
        : tm.hqLevelAvg;
    return {
      ...tm,
      budget: Math.max(800_000, nextBudget - Math.round(180_000 * econ.revenueMult)),
      carBaseStats: upgradedStats,
      hqLevelAvg: nextHqAvg,
    };
  });

  // Finances settlement (1:1 scaled per category: Fixed Sponsors, Bonus Target Sponsors, Tour Box, GP Prize + GMA TV Rights)
  const playerEcon = getTierEconomyScale(playerTeam.tier);
  const bestPlayerPos = Math.min(p1Pos, p2Pos);
  const gridOrder = next.activeRaceWeekend?.gridOrder ?? [];
  const p1QualiPos = p1DriverId ? gridOrder.indexOf(p1DriverId) + 1 : 20;
  const p2QualiPos = p2DriverId ? gridOrder.indexOf(p2DriverId) + 1 : 20;
  const validQualis = [p1QualiPos, p2QualiPos].filter((p) => p > 0);
  const bestQualiPos = validQualis.length > 0 ? Math.min(...validQualis) : bestPlayerPos;
  const bothInPoints = !p1Retired && !p2Retired && p1Pos <= 10 && p2Pos <= 10;

  let sponsorFixedIncome = 0;
  let sponsorBonusIncome = 0;

  next.sponsors = next.sponsors
    .map((sp) => {
      sponsorFixedIncome += sp.offer.fixedPerRace;
      if (sp.offer.kind === 'BONUS') {
        const objType = sp.offer.objectiveType ?? 'RACE_POS';
        const targetPos = sp.offer.targetPosition ?? 10;
        const met =
          objType === 'BOTH_POINTS'
            ? bothInPoints
            : objType === 'QUALI_POS'
              ? bestQualiPos <= targetPos
              : bestPlayerPos <= targetPos;
        if (met) {
          sponsorBonusIncome += sp.offer.bonusAmount;
        }
      }
      return { ...sp, racesRemaining: sp.racesRemaining - 1 };
    })
    .filter((sp) => sp.racesRemaining > 0);

  const tourBoxIncome = getBuildingLevel(next, 'tourBox') * playerEcon.tourBoxPerLevel;
  const positionPrize = Math.max(
    playerEcon.gpPrizeFloor,
    Math.round(
      playerEcon.gpPrizeTop -
        ((bestPlayerPos - 1) / 19) * (playerEcon.gpPrizeTop - playerEcon.gpPrizeFloor)
    )
  );
  const prizesAndTv = positionPrize + playerEcon.tvRightsPerRace;
  const totalIncome = Math.round(sponsorFixedIncome + sponsorBonusIncome + tourBoxIncome + prizesAndTv);

  const fin = calculateWeeklyFinancePreview(next);
  const totalExpenses = fin.expensesEst;

  const pTeamIdx = next.teams.findIndex((t) => t.id === next.playerTeamId);
  next.teams[pTeamIdx].budget += totalIncome - totalExpenses;

  const raceLedger: FinancialLedger = {
    income: {
      chairmanBudget: 0,
      sponsorUpfront: 0,
      sponsorFixed: Math.round(sponsorFixedIncome),
      sponsorBonus: Math.round(sponsorBonusIncome),
      tourBox: Math.round(tourBoxIncome),
      prizesAndTv: Math.round(prizesAndTv),
    },
    expenses: {
      chassisCost: 0,
      driverWages: Math.round(fin.driverWages),
      staffAndCrewWages: Math.round(fin.staffAndCrewWages),
      hqUpkeep: Math.round(fin.hqUpkeep),
      raceTravel: Math.round(fin.raceTravel),
      partDesign: 0,
      hqUpgrade: 0,
    },
  };
  next.lastRaceLedger = raceLedger;

  const seasonLedger = next.seasonLedger ? structuredClone(next.seasonLedger) : createEmptyLedger();
  seasonLedger.income.sponsorFixed += raceLedger.income.sponsorFixed;
  seasonLedger.income.sponsorBonus += raceLedger.income.sponsorBonus;
  seasonLedger.income.tourBox += raceLedger.income.tourBox;
  seasonLedger.income.prizesAndTv += raceLedger.income.prizesAndTv;
  seasonLedger.expenses.driverWages += raceLedger.expenses.driverWages;
  seasonLedger.expenses.staffAndCrewWages += raceLedger.expenses.staffAndCrewWages;
  seasonLedger.expenses.hqUpkeep += raceLedger.expenses.hqUpkeep;
  seasonLedger.expenses.raceTravel += raceLedger.expenses.raceTravel;
  next.seasonLedger = seasonLedger;

  // Chairman confidence update
  const confDelta = bestPlayerPos <= next.teams[pTeamIdx].seasonTargetPos ? 4 : -3;
  next.teams[pTeamIdx].chairmanConfidence = Math.max(
    10,
    Math.min(100, next.teams[pTeamIdx].chairmanConfidence + confDelta)
  );

  // Sync part wear from real race telemetry (or standard wear fallback) & drain Pit Crew stamina
  next.parts = next.parts.map((p) => {
    if (p.equippedOn === null) return p;
    const raceCar = sortedResults.find((c) => c.isPlayer && c.playerSlot === p.equippedOn);
    const endHealth = raceCar?.partHealth?.[p.type];
    if (typeof endHealth === 'number' && Number.isFinite(endHealth)) {
      return { ...p, reliability: Math.max(22, Math.min(100, Math.round(endHealth))) };
    }
    return { ...p, reliability: Math.max(22, p.reliability - (8 + Math.floor(Math.random() * 7))) };
  });

  if (next.pitCrewRoster && next.pitCrewRoster.length > 0) {
    next.pitCrewRoster = next.pitCrewRoster.map((m) =>
      m.role === 'RESERVE'
        ? { ...m, stamina: Math.min(100, m.stamina + 4) }
        : { ...m, stamina: Math.max(35, m.stamina - 7) }
    );
    const activeCrew = next.pitCrewRoster.filter((m) => m.role !== 'RESERVE');
    if (activeCrew.length > 0) {
      next.pitCrew.stamina = Math.round(activeCrew.reduce((sum, m) => sum + m.stamina, 0) / activeCrew.length);
    }
  } else {
    next.pitCrew.stamina = Math.max(35, next.pitCrew.stamina - 7);
  }

  // 1. Decrement existing injuries from drivers who just sat out this race
  next.drivers = next.drivers.map((d) => {
    const prevInj = d.injuredRacesLeft ?? 0;
    let updated = d;
    if (d.teamId === next.playerTeamId) {
      updated = { ...updated, contractRacesLeft: Math.max(0, d.contractRacesLeft - 1) };
    }
    if (prevInj > 0) {
      const rem = Math.max(0, prevInj - 1);
      if (rem === 0 && d.teamId === next.playerTeamId) {
        next.inbox.unshift({
          id: `mail_healed_${d.id}_${Date.now()}`,
          from: 'Staff Medico Scuderia',
          role: 'Idoneità Medica',
          category: 'PILOTI',
          subject: `${d.name} è guarito e torna titolare!`,
          body: `${d.name} ha completato il recupero ed è nuovamente abile per scendere in pista dal prossimo Gran Premio.`,
          day: next.day,
          read: false,
          actionLabel: 'Vedi Piloti',
          actionSection: NavSection.DRIVERS,
        });
      }
      updated = {
        ...updated,
        injuredRacesLeft: rem,
        injuryReason: rem > 0 ? d.injuryReason : undefined,
      };
    }
    return updated;
  });

  // 2. Roll temporary crash injuries from serious race crashes (DNF — Incidente)
  const crashInjuries = [
    'Contusione al polso',
    'Affaticamento cervicale',
    'Distorsione alla caviglia',
    'Lieve trauma da impatto',
  ];
  sortedResults.forEach((car) => {
    const isSeriousCrash =
      car.retired &&
      (car.incidentReason === 'CRASH' ||
        (car.retireReason ?? '').toLowerCase().includes('incidente'));
    if (!isSeriousCrash) return;
    const drvIdx = next.drivers.findIndex((d) => d.id === car.driverId);
    if (drvIdx < 0) return;
    const drv = next.drivers[drvIdx];
    const injChance = car.isPlayer ? 0.55 : 0.14;
    if (Math.random() < injChance) {
      const injGps = 1 + Math.floor(Math.random() * 3); // 1–3 GP
      const injReason = crashInjuries[Math.floor(Math.random() * crashInjuries.length)];
      next.drivers[drvIdx] = {
        ...drv,
        injuredRacesLeft: injGps,
        injuryReason: injReason,
      };
      if (car.isPlayer) {
        const reserveDrv = next.drivers.find(
          (d) =>
            d.teamId === next.playerTeamId &&
            d.role === 'RESERVE' &&
            d.id !== drv.id &&
            (d.injuredRacesLeft ?? 0) <= 0
        );
        next.inbox.unshift({
          id: `mail_crash_inj_${drv.id}_${Date.now()}`,
          from: 'Staff Medico Scuderia',
          role: 'Bollettino Medico Post-Gara',
          category: 'PILOTI',
          subject: `Infortunio ${drv.name} dopo l'incidente (${injGps} GP)`,
          body: `A seguito dell'incidente a ${circuit.name}, ${drv.name} ha riportato "${injReason}" e dovrà restare fermo per ${injGps} Gran Prem${injGps === 1 ? 'io' : 'i'}. ${
            reserveDrv
              ? `Il Terzo Pilota ${reserveDrv.name} guiderà al suo posto fino al rientro.`
              : 'Sarà schierato un pilota sostituto temporaneo fino al completo recupero.'
          }`,
          day: next.day,
          read: false,
          actionLabel: 'Apri Piloti',
          actionSection: NavSection.DRIVERS,
        });
      }
    }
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

  if (penalizedTireDrivers.length > 0) {
    next.inbox.unshift({
      id: `mail_tirepen_${Date.now()}`,
      from: 'Commissari FIA / GMA',
      role: 'Regolamento Gomme',
      category: 'GMA',
      subject: `Penalità Gomme +20s a ${circuit.name} (${penalizedTireDrivers.length} pilot${penalizedTireDrivers.length === 1 ? 'a' : 'i'})`,
      body: `La regola "Obbligo 2 Mescole Dry" ha comportato +20s di penalità post-gara per: ${penalizedTireDrivers
        .map((d) => `${d.driverName} (${d.teamShortCode})`)
        .join(', ')}.`,
      day: next.day,
      read: false,
      actionLabel: 'Apri Classifiche',
      actionSection: NavSection.STANDINGS,
    });
  }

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

  // Advance round or handle End-of-Season Promotion/Relegation & Chassis Compression!
  if (isSeasonFinale) {
    const wmcStandings = next.teams.filter((t) => t.tier === SeriesTier.WMC).sort((a, b) => b.seasonPoints - a.seasonPoints);
    const apscStandings = next.teams.filter((t) => t.tier === SeriesTier.APSC).sort((a, b) => b.seasonPoints - a.seasonPoints);
    const ersStandings = next.teams.filter((t) => t.tier === SeriesTier.ERS).sort((a, b) => b.seasonPoints - a.seasonPoints);

    const playerStandingsList =
      playerTeam.tier === SeriesTier.WMC
        ? wmcStandings
        : playerTeam.tier === SeriesTier.APSC
          ? apscStandings
          : ersStandings;
    const playerStandingPos = Math.max(1, playerStandingsList.findIndex((t) => t.id === next.playerTeamId) + 1);

    const wmcLast = wmcStandings[wmcStandings.length - 1];
    const apscFirst = apscStandings[0];
    const apscLast = apscStandings[apscStandings.length - 1];
    const ersFirst = ersStandings[0];

    const promotedIds = new Set<string>();
    const relegatedIds = new Set<string>();

    if (wmcLast && apscFirst) {
      wmcLast.tier = SeriesTier.APSC;
      apscFirst.tier = SeriesTier.WMC;
      relegatedIds.add(wmcLast.id);
      promotedIds.add(apscFirst.id);
    }
    if (apscLast && ersFirst) {
      apscLast.tier = SeriesTier.ERS;
      ersFirst.tier = SeriesTier.APSC;
      relegatedIds.add(apscLast.id);
      promotedIds.add(ersFirst.id);
    }

    // End-of-season Constructor Prize scaled by tier & finishing position
    const seasonBonus = Math.max(
      playerEcon.seasonPrizeFloor,
      Math.round(
        playerEcon.seasonPrizeTop -
          (playerStandingPos - 1) * ((playerEcon.seasonPrizeTop - playerEcon.seasonPrizeFloor) / 9)
      )
    );
    next.teams[pTeamIdx].budget += seasonBonus;
    if (next.seasonLedger) {
      next.seasonLedger.income.prizesAndTv += seasonBonus;
    }

    // Season Rollover & New Regulations:
    // - AI teams realigned proportionally inside their category range (leaving headroom for next season's +25/+40 pt growth)
    // - Player keeps best developed component per slot as next season's base with reliability reset to 60%
    next.teams.forEach((tm) => {
      const range = CATEGORY_PERF_RANGES[tm.tier];
      const minR = range.minRating;
      const maxR = range.maxRating;
      const span = Math.max(1, maxR - minR);

      if (tm.id !== next.playerTeamId) {
        partKeys.forEach((pt) => {
          const oldVal = tm.carBaseStats[pt] ?? minR;
          let realigned: number;
          if (promotedIds.has(tm.id)) {
            realigned = minR + Math.random() * 2.0;
          } else if (relegatedIds.has(tm.id)) {
            realigned = maxR - 4.0 + Math.random() * 2.0;
          } else {
            const norm = Math.max(0, Math.min(1, (oldVal - minR) / span));
            // Top teams pull back to ~84% of range (e.g. ERS 411, APSC 588, WMC 810) for fresh season dev
            const resetNorm = Math.min(0.84, norm * 0.82 + 0.04);
            realigned = minR + resetNorm * span;
          }
          tm.carBaseStats[pt] = Number(Math.max(minR, Math.min(maxR, realigned)).toFixed(1));
        });
      }

      if (promotedIds.has(tm.id)) tm.seasonTargetPos = 9;
      else if (relegatedIds.has(tm.id)) tm.seasonTargetPos = 2;
      tm.gmaVotePoints = 1;
    });

    // Refresh tier sponsor pool on promotion/relegation (HQ costs & upkeep remain fixed universal progression)
    const newPlayerTier = next.teams[pTeamIdx].tier;
    if (newPlayerTier !== playerTeam.tier) {
      next.availableSponsors = createSponsorPoolForTier(newPlayerTier);
    }

    const newRange = CATEGORY_PERF_RANGES[newPlayerTier];
    const pMinPt = newRange.minPt;
    const pMaxPt = newRange.maxPt;

    const newSeasonParts: CarPart[] = [];
    partKeys.forEach((pt) => {
      const existingOfType = next.parts
        .filter((p) => p.type === pt)
        .sort((a, b) => b.performance - a.performance);
      const prevBest = existingOfType[0]?.performance ?? pMinPt;
      const prevSecondBest = existingOfType[1]?.performance ?? Math.max(pMinPt, prevBest - 12);

      // Keep player's best developed components as base (allow slight headroom on promotion/domination)
      let basePerf1 = Math.round(prevBest);
      if (promotedIds.has(next.playerTeamId)) {
        basePerf1 = Math.max(pMinPt, basePerf1);
      }
      basePerf1 = Math.max(pMinPt, Math.min(pMaxPt + 15, basePerf1));
      const basePerf2 = Math.max(pMinPt, Math.min(basePerf1, Math.round(prevSecondBest)));
      const label = getPartLabel(pt);

      // Update player team's summary carBaseStats so UI/standings match kept parts
      next.teams[pTeamIdx].carBaseStats[pt] = Number((basePerf1 / 10).toFixed(1));

      newSeasonParts.push({
        id: `part_s${next.season + 1}_${pt}_1`,
        type: pt,
        name: `${label} Telaio S${next.season + 1} A`,
        specLevel: 1,
        performance: basePerf1,
        maxPerformance: basePerf1 + 30,
        reliability: 60,
        isIllegal: false,
        illegalRisk: 0,
        equippedOn: 1,
        upgradeTarget: null,
        assignedMechanics: 0,
      });
      newSeasonParts.push({
        id: `part_s${next.season + 1}_${pt}_2`,
        type: pt,
        name: `${label} Telaio S${next.season + 1} B`,
        specLevel: 1,
        performance: basePerf2,
        maxPerformance: basePerf2 + 30,
        reliability: 60,
        isIllegal: false,
        illegalRisk: 0,
        equippedOn: 2,
        upgradeTarget: null,
        assignedMechanics: 0,
      });
    });
    next.parts = newSeasonParts;
    next.activeDesignJob = null;

    // Re-enforce any active GMA monomarca/spec parts after season rollover
    ([SeriesTier.WMC, SeriesTier.APSC, SeriesTier.ERS] as SeriesTier[]).forEach((tier) => {
      applySpecPartsToTier(next, tier);
    });

    // Fast Young Talent Development after each GP (Races + Free Practice Reserve + AI youth)
    next.drivers.forEach((d) => {
      if (d.emergencySubstitute) return;
      const didPlayerRace = d.id === p1DriverId || d.id === p2DriverId;
      if (didPlayerRace) {
        const steps = d.age <= 22 && d.potential >= 16 ? 2 : d.age <= 25 ? 1 : 0;
        if (steps > 0) growDriverTowardPotential(d, steps);
      } else if (
        practiceReserveDriverId &&
        d.id === practiceReserveDriverId &&
        d.teamId === next.playerTeamId &&
        (d.injuredRacesLeft ?? 0) <= 0
      ) {
        const steps = d.age <= 22 && d.potential >= 16 ? 2 : 1;
        growDriverTowardPotential(d, steps);
      } else if (d.age <= 22 && getDriverOverall(d) < d.potential && Math.random() < 0.3) {
        growDriverTowardPotential(d, 1);
      }
    });

    // Driver attribute natural multi-season evolution, aging & off-season injury recovery
    next.drivers.forEach((d) => {
      if (d.age <= 23) {
        growDriverTowardPotential(d, d.potential >= 18 ? 3 : 2);
      } else if (d.age <= 26) {
        growDriverTowardPotential(d, 1);
      } else if (d.age >= 35) {
        d.attributes.formaFisica = Math.max(6, d.attributes.formaFisica - 1);
      }
      d.age += 1;
      d.seasonPoints = 0;
      d.injuredRacesLeft = 0;
      d.injuryReason = undefined;
    });

    // Annual Generational Turnover: Retire drivers aged 38+, fill vacated seats & add 12-15 new 16-20yo rookies
    const retiredDrivers = next.drivers.filter((d) => d.age >= 38 && !d.emergencySubstitute);
    const retiredIds = new Set(retiredDrivers.map((d) => d.id));
    let activeDrivers = next.drivers.filter((d) => !retiredIds.has(d.id));
    if (retiredIds.size > 0 && next.scoutingQueue) {
      next.scoutingQueue = next.scoutingQueue.filter(
        (m) => !(m.targetKind === 'DRIVER' && retiredIds.has(m.targetId))
      );
    }

    const retiredStarters = retiredDrivers.filter(
      (d) => d.teamId && (d.role === 'STARTER_1' || d.role === 'STARTER_2')
    );
    const playerReplacements: string[] = [];

    retiredStarters.forEach((ret) => {
      const tm = next.teams.find((t) => t.id === ret.teamId);
      if (!tm) return;
      if (tm.id === next.playerTeamId) {
        const reserveIdx = activeDrivers.findIndex(
          (d) => d.teamId === next.playerTeamId && d.role === 'RESERVE'
        );
        if (reserveIdx >= 0) {
          activeDrivers[reserveIdx] = {
            ...activeDrivers[reserveIdx],
            role: ret.role,
            contractRacesLeft: Math.max(6, activeDrivers[reserveIdx].contractRacesLeft),
          };
          playerReplacements.push(
            `${ret.name} (ritiro a ${ret.age} anni) → promosso ${activeDrivers[reserveIdx].name}`
          );
          return;
        }
      }

      const faPool = activeDrivers
        .filter((d) => d.teamId === null && d.role === 'FREE_AGENT')
        .sort((a, b) => {
          const aMatch = a.tierOrigin === tm.tier ? 2 : 0;
          const bMatch = b.tierOrigin === tm.tier ? 2 : 0;
          return getDriverOverall(b) + bMatch - (getDriverOverall(a) + aMatch);
        });
      const signee = faPool[0];
      if (signee) {
        const sIdx = activeDrivers.findIndex((d) => d.id === signee.id);
        activeDrivers[sIdx] = {
          ...signee,
          teamId: tm.id,
          role: ret.role,
          contractRacesLeft: 12 + Math.floor(Math.random() * 5),
          scouted: tm.id === next.playerTeamId ? true : signee.scouted,
        };
        if (tm.id === next.playerTeamId) {
          playerReplacements.push(
            `${ret.name} (ritiro a ${ret.age} anni) → ingaggiato ${signee.name}`
          );
        }
      }
    });

    const rookieCount = 12 + Math.floor(Math.random() * 4); // 12–15 new young drivers (16–20y)
    const rookies = generateSeasonalRookieDrivers(next.season + 1, activeDrivers, rookieCount);
    next.drivers = [...activeDrivers, ...rookies];

    const finishedSeason = next.season;
    const finishedSeasonPts =
      playerStandingsList.find((t) => t.id === next.playerTeamId)?.seasonPoints ?? 0;

    // Reset team season points & advance calendar
    next.teams.forEach((t) => (t.seasonPoints = 0));
    next.season += 1;
    next.currentRoundIndex = 0;
    next.day = 1;
    next.pendingPreSeasonSetup = true;
    next.lastSeasonSummary = {
      finishedSeason,
      previousTier: playerTeam.tier,
      newTier: next.teams[pTeamIdx].tier,
      standingPos: playerStandingPos,
      points: finishedSeasonPts,
      seasonBonus,
      promoted: promotedIds.has(next.playerTeamId),
      relegated: relegatedIds.has(next.playerTeamId),
    };

    // Resolve any open GMA proposal, apply real regulation changes & generate 1 new seasonal proposal
    const openEndProposals = next.gmaRules.filter((r) => r.status === 'PROPOSED');
    const resolvedRules = next.gmaRules.map((r) => {
      if (r.status !== 'PROPOSED') return r;
      const passed = r.votesFor > r.votesAgainst;
      if (passed && r.regulationAction) {
        applyRegulationPatchToTier(next, r.targetSeries, r.regulationAction);
      }
      return { ...r, status: passed ? ('PASSED' as const) : ('REJECTED' as const) };
    });

    openEndProposals.forEach((op) => {
      const passed = op.votesFor > op.votesAgainst;
      const aiSummary = (op.aiVotes ?? [])
        .map((v) => `${v.shortCode}: ${v.leaning === 'FOR' ? 'Sì' : 'No'}`)
        .join(' · ');
      const playerVoteLabel =
        op.playerVoted === 'FOR'
          ? 'A Favore'
          : op.playerVoted === 'AGAINST'
            ? 'Contro'
            : 'Astenuto';
      next.inbox.unshift({
        id: `mail_gma_res_${op.id}_${Date.now()}`,
        from: 'Segreteria GMA',
        role: 'Esito Assemblea',
        category: 'GMA',
        subject: `Esito Voto GMA (${op.targetSeries}): ${op.title} — ${passed ? 'APPROVATA' : 'RESPINTA'}`,
        body: `Scrutinio concluso (${op.votesFor} Sì / ${op.votesAgainst} No · Tuo voto: ${playerVoteLabel}).${
          aiSummary ? `\nVoti scuderie AI: ${aiSummary}.` : ''
        }\nEsito: ${
          passed
            ? describeRegulationActionEffect(op.regulationAction)
            : 'Regola respinta, rimane invariato il regolamento vigente.'
        }`,
        day: 1,
        read: false,
        actionLabel: 'Apri Regolamenti GMA',
        actionSection: NavSection.GMA,
      });
    });

    const targetTierForSeason = next.teams[pTeamIdx].tier;
    const pool = SEASONAL_GMA_TEMPLATES;
    const pickedTmpl = pool[next.season % pool.length];
    const aiVotes = buildAiVotesForRule(next, targetTierForSeason, pickedTmpl.regulationAction);
    const freshProposal: GMARule = {
      id: `gma_s${next.season}_1`,
      ...pickedTmpl,
      targetSeries: targetTierForSeason,
      status: 'PROPOSED',
      aiVotes,
      votesFor: aiVotes.filter((v) => v.leaning === 'FOR').length,
      votesAgainst: aiVotes.filter((v) => v.leaning === 'AGAINST').length,
      playerVoted: null,
      effectiveTiming: 'IMMEDIATE',
      scheduledRound: 1,
    };
    const historyRules = resolvedRules.filter((r) => r.status !== 'PROPOSED').slice(-18);
    next.gmaRules = [...historyRules, freshProposal];

    next.inbox.unshift({
      id: `mail_gma_s${next.season}_1`,
      from: 'Segreteria GMA',
      role: 'Commissione Regolamenti',
      category: 'GMA',
      subject: `Assemblea GMA Stagione ${next.season}: ${freshProposal.title}`,
      body: `È aperta la votazione GMA per ${targetTierForSeason} su "${freshProposal.title}". Hai ${next.teams[pTeamIdx].gmaVotePoints} punto influenza/voto disponibile: esprimi la tua scelta nell'Assemblea GMA prima della prima gara.`,
      day: 1,
      read: false,
      requiresAction: true,
      actionTaken: false,
      actionKind: 'GMA_VOTE',
      actionLabel: 'Vota / Apri Assemblea GMA',
      actionSection: NavSection.GMA,
    });

    const retiredSummaryText =
      retiredDrivers.length > 0
        ? `Ritiri ufficiali a 38+ anni (${retiredDrivers.length}): ${retiredDrivers
            .slice(0, 6)
            .map((r) => `${r.name} (${r.age}a)`)
            .join(', ')}${retiredDrivers.length > 6 ? '…' : ''}. `
        : '';
    const playerRepText =
      playerReplacements.length > 0 ? `Movimenti squadra: ${playerReplacements.join('; ')}. ` : '';

    next.inbox.unshift({
      id: `mail_turnover_s${next.season}`,
      from: 'Centro Scouting',
      role: 'Ricambio Generazionale',
      category: 'PILOTI',
      subject: `Ricambio Generazionale Stagione ${next.season}: ${rookieCount} nuovi rookie (16–20a)`,
      body: `${retiredSummaryText}${playerRepText}Sono entrati nel database ${rookieCount} nuovi giovani piloti internazionali tra i 16 e i 20 anni (alcuni con potenziale fino a 5.0★). Inviali in osservazione nel mercato!`,
      day: 1,
      read: false,
      actionLabel: 'Apri Scouting',
      actionSection: NavSection.SCOUTING,
    });

    next.inbox.unshift({
      id: `mail_newseason_${next.season}`,
      from: 'Presidente Scuderia',
      role: 'Fine Stagione',
      category: 'PRESIDENTE',
      subject: `Stagione ${next.season} al via! Serie attuale: ${next.teams[pTeamIdx].tier}`,
      body: `La stagione si è chiusa al ${playerStandingPos}° posto con un premio costruttori di ${formatMoney(seasonBonus)}. Nuovo telaio compresso in base a HQ e Ingegnere Capo.`,
      day: 1,
      read: false,
      actionLabel: 'Apri Classifiche',
      actionSection: NavSection.STANDINGS,
    });
  } else {
    // Fast Young Talent Development after mid-season GP (Races + Free Practice Reserve + AI youth)
    next.drivers.forEach((d) => {
      if (d.emergencySubstitute) return;
      const didPlayerRace = d.id === p1DriverId || d.id === p2DriverId;
      if (didPlayerRace) {
        const steps = d.age <= 22 && d.potential >= 16 ? 2 : d.age <= 25 ? 1 : 0;
        if (steps > 0) growDriverTowardPotential(d, steps);
      } else if (
        practiceReserveDriverId &&
        d.id === practiceReserveDriverId &&
        d.teamId === next.playerTeamId &&
        (d.injuredRacesLeft ?? 0) <= 0
      ) {
        const steps = d.age <= 22 && d.potential >= 16 ? 2 : 1;
        growDriverTowardPotential(d, steps);
      } else if (d.age <= 22 && getDriverOverall(d) < d.potential && Math.random() < 0.3) {
        growDriverTowardPotential(d, 1);
      }
    });

    // Mid-season: resolve any active GMA vote after the race weekend & apply real rule effect
    const openProposal = next.gmaRules.find((r) => r.status === 'PROPOSED');
    if (openProposal) {
      const passed = openProposal.votesFor > openProposal.votesAgainst;
      if (passed && openProposal.regulationAction) {
        applyRegulationPatchToTier(next, openProposal.targetSeries, openProposal.regulationAction);
      }
      next.gmaRules = next.gmaRules.map((r) =>
        r.id === openProposal.id
          ? { ...r, status: passed ? ('PASSED' as const) : ('REJECTED' as const) }
          : r
      );
      const aiSummary = (openProposal.aiVotes ?? [])
        .map((v) => `${v.shortCode}: ${v.leaning === 'FOR' ? 'Sì' : 'No'}`)
        .join(' · ');
      const playerVoteLabel =
        openProposal.playerVoted === 'FOR'
          ? 'A Favore'
          : openProposal.playerVoted === 'AGAINST'
            ? 'Contro'
            : 'Astenuto';
      next.inbox.unshift({
        id: `mail_gma_res_${openProposal.id}_${Date.now()}`,
        from: 'Segreteria GMA',
        role: 'Esito Assemblea',
        category: 'GMA',
        subject: `Esito Voto GMA (${openProposal.targetSeries}): ${openProposal.title} — ${passed ? 'APPROVATA' : 'RESPINTA'}`,
        body: `L'Assemblea GMA ha scrutinato i voti (${openProposal.votesFor} Sì / ${openProposal.votesAgainst} No · Tuo voto: ${playerVoteLabel}).${
          aiSummary ? `\nOrientamento AI: ${aiSummary}.` : ''
        }\nEffetto: ${
          passed
            ? describeRegulationActionEffect(openProposal.regulationAction)
            : 'La proposta è stata respinta: il regolamento resta invariato.'
        }`,
        day: next.day,
        read: false,
        actionLabel: 'Apri Regolamenti GMA',
        actionSection: NavSection.GMA,
      });
    }

    next.currentRoundIndex += 1;

    // Schedule 2 additional single-proposal GMA assemblies during the season (total ~3 per season)
    const vote2Round = Math.max(2, Math.floor(seasonCalendarLen / 3));
    const vote3Round = Math.max(vote2Round + 2, Math.floor((seasonCalendarLen * 2) / 3));
    const hasOpenVote = next.gmaRules.some((r) => r.status === 'PROPOSED');
    if (!hasOpenVote && (next.currentRoundIndex === vote2Round || next.currentRoundIndex === vote3Round)) {
      const targetTier = next.teams[pTeamIdx].tier;
      const alreadyProposedActions = new Set(
        next.gmaRules.map((r) => r.regulationAction).filter(Boolean)
      );
      const candidates = SEASONAL_GMA_TEMPLATES.filter(
        (tmpl) => !tmpl.regulationAction || !alreadyProposedActions.has(tmpl.regulationAction)
      );
      const pool = candidates.length > 0 ? candidates : SEASONAL_GMA_TEMPLATES;
      const tmpl = pool[(next.season + next.currentRoundIndex) % pool.length];
      const aiVotes = buildAiVotesForRule(next, targetTier, tmpl.regulationAction);
      const newProposal: GMARule = {
        id: `gma_s${next.season}_r${next.currentRoundIndex + 1}_${Date.now()}`,
        ...tmpl,
        targetSeries: targetTier,
        status: 'PROPOSED',
        aiVotes,
        votesFor: aiVotes.filter((v) => v.leaning === 'FOR').length,
        votesAgainst: aiVotes.filter((v) => v.leaning === 'AGAINST').length,
        playerVoted: null,
        effectiveTiming: 'IMMEDIATE',
        scheduledRound: next.currentRoundIndex + 1,
      };
      next.gmaRules = [...next.gmaRules, newProposal];
      next.teams[pTeamIdx].gmaVotePoints = Math.max(1, next.teams[pTeamIdx].gmaVotePoints + 1);

      next.inbox.unshift({
        id: `mail_gma_call_s${next.season}_r${next.currentRoundIndex + 1}`,
        from: 'Segreteria GMA',
        role: 'Commissione Regolamenti',
        category: 'GMA',
        subject: `Convocazione GMA (${targetTier}): ${newProposal.title}`,
        body: `La Commissione Regolamenti ha aperto una nuova votazione su "${newProposal.title}". Hai ${next.teams[pTeamIdx].gmaVotePoints} punti influenza/voto disponibili: esprimi la tua scelta nell'Assemblea GMA.`,
        day: next.day,
        read: false,
        requiresAction: true,
        actionTaken: false,
        actionKind: 'GMA_VOTE',
        actionLabel: 'Vota / Apri Assemblea GMA',
        actionSection: NavSection.GMA,
      });
    }
  }

  next.activeRaceWeekend = null;
  next.inbox = next.inbox.slice(0, 60);
  return next;
}

export function getPitCrewRoster(state: CareerState): PitCrewMember[] {
  if (state.pitCrewRoster && state.pitCrewRoster.length >= 8) {
    return state.pitCrewRoster;
  }
  const team = getPlayerTeam(state);
  return createInitialPitCrewRoster(team.tier);
}

export function calculatePitStopMetrics(state: CareerState) {
  const roster = getPitCrewRoster(state);
  const active = roster.filter((m) => m.role !== 'RESERVE');
  const rosterSpeed =
    active.length > 0 ? active.reduce((s, m) => s + m.speed, 0) / active.length : 12;
  const rosterCons =
    active.length > 0 ? active.reduce((s, m) => s + m.consistency, 0) / active.length : 12;
  const avgStamina =
    active.length > 0
      ? Math.round(active.reduce((s, m) => s + m.stamina, 0) / active.length)
      : state.pitCrew.stamina;

  const raceEngineers = state.staff.filter(
    (s) => s.teamId === state.playerTeamId && s.role === 'RACE_ENGINEER'
  );
  const avgReStrategy =
    raceEngineers.length > 0
      ? raceEngineers.reduce((sum, s) => sum + s.skillStrategy, 0) / raceEngineers.length
      : 10;
  const strategySkillBonus = (avgReStrategy - 10) * 0.025;
  const strategyErrorBonus = (avgReStrategy - 10) * 0.35;

  const speedCombined = Math.round(state.pitCrew.speedRating * 0.55 + rosterSpeed * 2.25);
  const consCombined = Math.round(state.pitCrew.consistencyRating * 0.55 + rosterCons * 2.25);

  const speedRatio = Math.max(0, Math.min(1, (rosterSpeed - 1) / 19));
  const baseTireChangeSec = 2.2 - speedRatio * 0.8;
  const strategySpeedMod =
    state.pitCrew.strategyMode === 'AGGRESSIVO'
      ? -0.3
      : state.pitCrew.strategyMode === 'PRUDENTE'
        ? 0.4
        : 0;
  const estStopTime = Math.max(1.1, baseTireChangeSec + strategySpeedMod);

  const approachRisk =
    state.pitCrew.strategyMode === 'AGGRESSIVO'
      ? 15
      : state.pitCrew.strategyMode === 'PRUDENTE'
        ? 2
        : 6;
  const consRiskMod = (12 - rosterCons) * 0.55;
  const fatigueRiskMod =
    avgStamina < 40
      ? 4 + (40 - avgStamina) * 0.35
      : avgStamina < 60
        ? (60 - avgStamina) * 0.1
        : 0;
  const estErrorPct = Math.max(
    1,
    Math.min(45, Math.round(approachRisk + consRiskMod + fatigueRiskMod - strategyErrorBonus * 0.5))
  );

  return {
    estStopTime: estStopTime.toFixed(2),
    estErrorPct,
    speedCombined: Math.min(100, speedCombined),
    consCombined: Math.min(100, consCombined),
    avgStamina,
  };
}

export interface CarRadarStats {
  velMax: number;
  accelerazione: number;
  frenata: number;
  curveLente: number;
  curveMedie: number;
  curveVeloci: number;
}

export function getCarRadarStats(state: CareerState, slot: 1 | 2): CarRadarStats {
  const byType = (t: PartType) =>
    state.parts.find((p) => p.type === t && p.equippedOn === slot)?.performance ?? 500;
  const norm = (val: number) => Math.max(25, Math.min(100, Math.round(val / 10.5)));

  const motore = byType(PartType.MOTORE);
  const cambio = byType(PartType.CAMBIO);
  const freni = byType(PartType.FRENI);
  const sosp = byType(PartType.SOSPENSIONI);
  const alaAnt = byType(PartType.ALETTONE_ANT);
  const alaPost = byType(PartType.ALETTONE_POST);

  return {
    velMax: norm(motore * 0.72 + alaPost * 0.28),
    accelerazione: norm(cambio * 0.65 + motore * 0.35),
    frenata: norm(freni * 0.75 + sosp * 0.25),
    curveLente: norm(alaAnt * 0.55 + sosp * 0.45),
    curveMedie: norm(sosp * 0.4 + alaAnt * 0.3 + alaPost * 0.3),
    curveVeloci: norm(alaPost * 0.55 + alaAnt * 0.25 + motore * 0.2),
  };
}

export function getChassisProfile(state: CareerState): ChassisProfile {
  return (
    state.chassis ?? {
      tyreWear: 3,
      fuelEfficiency: 3,
      improvability: 3,
      repairability: 3,
    }
  );
}

export function applyPreSeasonSetup(
  state: CareerState,
  payload: {
    livery: LiveryConfig;
    seasonTargetPos: number;
    chairmanBudgetGrant?: number;
    chassisCost?: number;
    chassisProfile?: ChassisProfile;
  }
): CareerState {
  const next = structuredClone(state) as CareerState;
  const grant = Math.max(0, payload.chairmanBudgetGrant ?? 0);
  const cost = Math.max(0, payload.chassisCost ?? 0);
  const profile: ChassisProfile = payload.chassisProfile ?? getChassisProfile(next);
  const imprDelta = (profile.improvability - 3) * 18;
  const relDelta = (profile.repairability - 3) * 5;

  const playerTeam = getPlayerTeam(next);
  const freshLedger = createEmptyLedger();
  freshLedger.income.chairmanBudget = grant;
  freshLedger.expenses.chassisCost = cost;

  next.pendingPreSeasonSetup = false;
  next.seasonObjectiveConfirmed = false;
  next.seasonBudgetClaimed = false;
  next.chassis = profile;
  next.seasonLedger = freshLedger;
  next.lastRaceLedger = null;
  next.availableSponsors = createSponsorPoolForTier(playerTeam.tier);
  next.teams = next.teams.map((t) =>
    t.id === next.playerTeamId
      ? {
          ...t,
          livery: payload.livery,
          seasonTargetPos: payload.seasonTargetPos,
          budget: Math.max(0, t.budget + grant - cost),
        }
      : t
  );

  const objectiveMailId = `mail_obj_s${next.season}`;
  next.inbox = [
    {
      id: objectiveMailId,
      from: 'Presidente Scuderia',
      role: 'Proprietà',
      category: 'PRESIDENTE' as const,
      subject: `Obiettivo Stagionale & Mandato · Stagione ${next.season}`,
      body: `Benvenuto alla Stagione ${next.season} in ${playerTeam.tier}. Prima di scendere in pista, scegli e conferma l'obiettivo costruttori del consiglio: riceverai subito il relativo bonus di inizio stagione sul budget della scuderia.`,
      day: next.day,
      read: false,
      requiresAction: true,
      actionTaken: false,
      actionKind: 'SEASON_OBJECTIVE' as const,
    },
    ...next.inbox.filter((m) => m.id !== 'mail_1' && m.id !== objectiveMailId),
  ].slice(0, 35);

  if (imprDelta !== 0 || relDelta !== 0) {
    next.parts = next.parts.map((p) => ({
      ...p,
      maxPerformance: Math.max(p.performance + 15, p.maxPerformance + imprDelta),
      reliability: Math.max(38, Math.min(92, p.reliability + relDelta)),
    }));
  }

  return next;
}

export interface SeasonObjectiveOption {
  targetPos: number;
  label: string;
  shortLabel: string;
  description: string;
  bonusGrant: number;
}

export function getSponsorObjectiveText(offer: SponsorOffer): string {
  if (offer.kind === 'FIXED') return 'Garantito ogni GP';
  if (offer.objectiveLabel) return offer.objectiveLabel;
  if (offer.objectiveType === 'BOTH_POINTS') return 'Entrambe le auto a punti';
  if (offer.objectiveType === 'QUALI_POS') return `Qualifica Top ${offer.targetPosition ?? 10}`;
  const pos = offer.targetPosition ?? 10;
  if (pos === 1) return 'Vittoria (1° Posto)';
  if (pos === 3) return 'Podio Top 3';
  return `${pos}° o meglio in Gara`;
}

export function getSeasonObjectiveOptions(tier: SeriesTier): SeasonObjectiveOption[] {
  const mult = getTierEconomyScale(tier).revenueMult;
  const r50k = (v: number) => Math.round((v * mult) / 50_000) * 50_000;
  return [
    {
      targetPos: 9,
      label: 'Salvezza (9° Costruttori o meglio)',
      shortLabel: 'Top 9',
      description: 'Obiettivo prudente per proteggere la categoria e consolidare le finanze.',
      bonusGrant: r50k(2_800_000),
    },
    {
      targetPos: 6,
      label: 'Metà Classifica (6° Costruttori o meglio)',
      shortLabel: 'Top 6',
      description: 'Traguardo equilibrato con un solido stanziamento iniziale dal Presidente.',
      bonusGrant: r50k(4_200_000),
    },
    {
      targetPos: 3,
      label: 'Podio Costruttori (3° o meglio)',
      shortLabel: 'Top 3',
      description: 'Ambizione da vertice con forte anticipo di cassa per lo sviluppo.',
      bonusGrant: r50k(5_800_000),
    },
    {
      targetPos: 1,
      label: 'Titolo Mondiale (1° Costruttori)',
      shortLabel: '1° Posto',
      description: 'Massima fiducia della proprietà per puntare direttamente al titolo.',
      bonusGrant: r50k(7_500_000),
    },
  ];
}

export function getPendingActionMails(state: CareerState) {
  return state.inbox.filter((m) => Boolean(m.requiresAction) && !m.actionTaken);
}

export function getFreeSponsorSlotsCount(state: CareerState): number {
  return Math.max(0, 6 - state.sponsors.length);
}

export function confirmSeasonObjective(
  state: CareerState,
  mailId: string,
  targetPos: number
): CareerState {
  if (state.seasonBudgetClaimed || state.seasonObjectiveConfirmed) return state;
  const playerTeam = getPlayerTeam(state);
  const options = getSeasonObjectiveOptions(playerTeam.tier);
  const chosen = options.find((o) => o.targetPos === targetPos) ?? options[1];

  const prevLedger = getSeasonLedger(state);
  return {
    ...state,
    seasonObjectiveConfirmed: true,
    seasonBudgetClaimed: true,
    teams: state.teams.map((t) =>
      t.id === state.playerTeamId
        ? {
            ...t,
            seasonTargetPos: chosen.targetPos,
            budget: t.budget + chosen.bonusGrant,
          }
        : t
    ),
    seasonLedger: {
      ...prevLedger,
      income: {
        ...prevLedger.income,
        chairmanBudget: prevLedger.income.chairmanBudget + chosen.bonusGrant,
      },
    },
    inbox: state.inbox.map((m) =>
      m.id === mailId || m.actionKind === 'SEASON_OBJECTIVE'
        ? {
            ...m,
            read: true,
            actionTaken: true,
            resolvedChoiceLabel: `${chosen.label} · +${formatMoney(chosen.bonusGrant)}`,
            body: `${m.body}\n\nObiettivo confermato: ${chosen.label}. Il Presidente ha accreditato immediatamente +${formatMoney(chosen.bonusGrant)} sul saldo della scuderia (Budget Stagionale Presidente).`,
          }
        : m
    ),
  };
}

export function resolveMailAction(
  state: CareerState,
  mailId: string,
  choiceLabel: string
): CareerState {
  return {
    ...state,
    inbox: state.inbox.map((m) =>
      m.id === mailId
        ? {
            ...m,
            read: true,
            actionTaken: true,
            resolvedChoiceLabel: choiceLabel,
          }
        : m
    ),
  };
}

export const GMA_PROPOSAL_COST = 1; // 1 punto influenza/voto GMA (nessun esborso di cassa)

export function proposeGmaRule(
  state: CareerState,
  template: Omit<GMARule, 'id' | 'status' | 'votesFor' | 'votesAgainst' | 'playerVoted'>,
  overrideTargetSeries?: SeriesTier
): CareerState {
  if (state.gmaRules.some((r) => r.status === 'PROPOSED')) return state;
  const playerTeam = getPlayerTeam(state);
  if (playerTeam.gmaVotePoints < GMA_PROPOSAL_COST) return state;

  const targetTier: SeriesTier =
    overrideTargetSeries ?? (template.targetSeries === 'ALL' ? playerTeam.tier : template.targetSeries);
  const aiVotes = buildAiVotesForRule(state, targetTier, template.regulationAction);

  const newRule: GMARule = {
    id: `gma_custom_s${state.season}_${Date.now()}`,
    ...template,
    targetSeries: targetTier,
    status: 'PROPOSED',
    aiVotes,
    votesFor: aiVotes.filter((v) => v.leaning === 'FOR').length,
    votesAgainst: aiVotes.filter((v) => v.leaning === 'AGAINST').length,
    playerVoted: null,
    proposedByPlayer: true,
    effectiveTiming: template.effectiveTiming ?? 'IMMEDIATE',
    scheduledRound: state.currentRoundIndex + 1,
  };

  return {
    ...state,
    teams: state.teams.map((t) =>
      t.id === state.playerTeamId
        ? {
            ...t,
            gmaVotePoints: Math.max(0, t.gmaVotePoints - GMA_PROPOSAL_COST),
          }
        : t
    ),
    gmaRules: [...state.gmaRules, newRule],
    inbox: [
      {
        id: `mail_gma_prop_${Date.now()}`,
        from: 'Segreteria GMA',
        role: 'Proposta Registrata',
        category: 'GMA' as const,
        subject: `Proposta iscritta all'ordine del giorno (${targetTier}): ${newRule.title}`,
        body: `Hai utilizzato 1 punto influenza GMA per mettere ai voti "${newRule.title}". Verrà scrutinata al termine del prossimo Gran Premio.\nOrientamento iniziale AI: ${newRule.votesFor} Sì / ${newRule.votesAgainst} No.`,
        day: state.day,
        read: false,
        requiresAction: true,
        actionTaken: false,
        actionKind: 'GMA_VOTE' as const,
        actionLabel: 'Apri Assemblea GMA',
        actionSection: NavSection.GMA,
      },
      ...state.inbox,
    ].slice(0, 60),
  };
}

export function getCircuitPreviewInfo(circuit: Circuit): {
  weatherLabel: string;
  recommendedCompounds: string;
} {
  const weatherLabel =
    circuit.rainChance >= 45
      ? `Rischio Pioggia (${circuit.rainChance}%)`
      : circuit.rainChance >= 25
        ? `Variabile (${circuit.rainChance}% pioggia)`
        : circuit.isNight
          ? `Notturna Asciutta (${circuit.rainChance}%)`
          : `Sereno (${circuit.rainChance}% pioggia)`;

  const dryCompounds =
    circuit.keyStats.usuraGomme >= 4
      ? 'Medium / Hard'
      : circuit.keyStats.usuraGomme === 3
        ? 'Soft / Medium'
        : 'Soft / Medium';
  const recommendedCompounds =
    circuit.rainChance >= 35 ? `${dryCompounds} + Intermedie` : dryCompounds;

  return { weatherLabel, recommendedCompounds };
}

export { createNewCareer };
