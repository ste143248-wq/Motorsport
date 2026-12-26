import { useEffect, useState } from 'react';
import { RotateCw } from 'lucide-react';
import BottomDock from './components/BottomDock';
import MainMenu from './components/MainMenu';
import PreSeasonSetupScreen from './components/PreSeasonSetupScreen';
import SeasonObjectiveModal from './components/SeasonObjectiveModal';
import TopBar from './components/TopBar';
import RaceWeekendModal from './components/race/RaceWeekendModal';
import { GLB_TRACKS } from './data/glbTracks';
import {
  buildSingleWeekendSession,
  type SingleWeekendConfig,
  type SingleWeekendSession,
} from './utils/singleWeekend';
import CarSection, { CarSubTab, StartDesignPayload } from './components/sections/CarSection';
import ChampionshipSection from './components/sections/ChampionshipSection';
import DriversSection from './components/sections/DriversSection';
import FinanceSection from './components/sections/FinanceSection';
import HomeSection from './components/sections/HomeSection';
import HQSection from './components/sections/HQSection';
import InboxSection from './components/sections/InboxSection';
import PitCrewSection from './components/sections/PitCrewSection';
import ScoutingSection from './components/sections/ScoutingSection';
import StaffSection from './components/sections/StaffSection';
import TeamSection from './components/sections/TeamSection';
import { getHqUpgradeDaysForLevel } from './data/economyConfig';
import {
  CarPart,
  CareerState,
  ChassisProfile,
  Driver,
  HQBuildingId,
  LiveryConfig,
  NavSection,
  PitCrewConfig,
  PitCrewMember,
  PitRoleId,
  RaceCarTelemetry,
  SponsorOffer,
  Team,
} from './types/game';
import {
  advanceCareerDays,
  applyPostRaceResults,
  applyPreSeasonSetup,
  cancelScoutingMission,
  canSignSponsorOffer,
  confirmSeasonObjective,
  createNewCareer,
  getExpiredPersonnel,
  getMaxMechanicSlots,
  getPendingActionMails,
  getPitCrewMemberStars,
  getPitCrewRoster,
  getPlayerTeam,
  getSeasonLedger,
  getUsedMechanicSlots,
  isSpecPartActive,
  proposeGmaRule,
  resolveMailAction,
  startScoutingMission,
} from './utils/careerEngine';
import {
  createSlotId,
  deleteSlot,
  ensureSlotsReady,
  exportSlotsBackup,
  getLastPlayedSlot,
  listSlots,
  loadSlot,
  queueSaveSlot,
  saveSlot,
  type SlotMeta,
} from './utils/saveSlots';

export default function App() {
  // Salvataggi multi-slot (IndexedDB + gzip, vedi saveSlots.ts).
  // `career` è la carriera attiva in memoria; lo slot attivo è quello
  // che l'auto-save aggiorna in silenzio a ogni avanzamento.
  const [slots, setSlots] = useState<SlotMeta[]>([]);
  const [lastPlayedSlot, setLastPlayedSlot] = useState<SlotMeta | null>(null);
  const [activeSlotId, setActiveSlotId] = useState<number | null>(null);
  const [slotsReady, setSlotsReady] = useState(false);
  const [career, setCareer] = useState<CareerState | null>(null);

  const [activeSection, setActiveSection] = useState<NavSection>(NavSection.HOME);
  const [carSubTab, setCarSubTab] = useState<CarSubTab>('DESIGN');
  const [raceModalOpen, setRaceModalOpen] = useState(false);
  const [contractBlockNotice, setContractBlockNotice] = useState<string | null>(null);
  const [seasonObjectiveModalOpen, setSeasonObjectiveModalOpen] = useState(false);

  // WEEKEND SINGOLO: sessione solo in memoria. È uno stato separato da `career`:
  // l'auto-save qui sotto (queueSaveSlot) osserva solo `career`, quindi questa
  // sessione non viene mai scritta in alcuno slot e sparisce quando si torna al menu.
  const [singleWeekend, setSingleWeekend] = useState<SingleWeekendSession | null>(null);

  // All'avvio: migrazione legacy una-tantum (se presente) + elenco slot.
  useEffect(() => {
    let cancelled = false;
    ensureSlotsReady()
      .catch(() => undefined)
      .then(async () => {
        const [all, last] = await Promise.all([listSlots(), getLastPlayedSlot()]);
        if (!cancelled) {
          setSlots(all);
          setLastPlayedSlot(last);
          setSlotsReady(true);
        }
      })
      .catch(() => {
        if (!cancelled) setSlotsReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const refreshSlots = async () => {
    const [all, last] = await Promise.all([listSlots(), getLastPlayedSlot()]);
    setSlots(all);
    setLastPlayedSlot(last);
  };

  // Auto-save silenzioso: ogni avanzamento della carriera aggiorna lo
  // slot attivo su IndexedDB (gzip, debounce 500 ms, scritture in serie).
  // Niente più localStorage come percorso principale.
  useEffect(() => {
    if (!career || activeSlotId === null) return;
    queueSaveSlot(activeSlotId, career);
    setSlots((prev) =>
      prev.map((s) =>
        s.id === activeSlotId
          ? { ...s, season: career.season, round: career.currentRoundIndex + 1, updatedAt: Date.now() }
          : s,
      ),
    );
    setLastPlayedSlot((prev) =>
      prev && prev.id === activeSlotId
        ? { ...prev, season: career.season, round: career.currentRoundIndex + 1, updatedAt: Date.now() }
        : prev,
    );
  }, [career, activeSlotId]);

  // Automatically open Chairman Season Budget selector at the start of every season when unclaimed
  useEffect(() => {
    if (career && career.seasonBudgetClaimed === false && !career.pendingPreSeasonSetup) {
      setSeasonObjectiveModalOpen(true);
    }
  }, [career?.season, career?.seasonBudgetClaimed, career?.pendingPreSeasonSetup]);

  const handleStartNewCareer = async (
    payload: {
      teamId: string;
      managerName: string;
      livery: LiveryConfig;
      seasonTargetPos: number;
      chairmanBudgetGrant: number;
      chassisCost: number;
      chassisProfile: ChassisProfile;
      customTeams: Team[];
      customDrivers: Driver[];
    },
    targetSlotId?: number | null,
  ) => {
    const fresh = createNewCareer(
      payload.teamId,
      payload.managerName,
      payload.customTeams,
      payload.customDrivers
    );
    const initialized = applyPreSeasonSetup(fresh, {
      livery: payload.livery,
      seasonTargetPos: payload.seasonTargetPos,
      chairmanBudgetGrant: payload.chairmanBudgetGrant,
      chassisCost: payload.chassisCost,
      chassisProfile: payload.chassisProfile,
    });
    // La nuova carriera va in uno slot separato: quello scelto dall'utente,
    // oppure un nuovo slot libero. Non sovrascrive mai gli altri slot.
    // Se la prima scrittura fallisce, la carriera parte comunque in memoria
    // e l'auto-save riproverà a ogni avanzamento: meglio che perdere la
    // nuova carriera per un errore di storage.
    const slotId = targetSlotId ?? (await createSlotId());
    try {
      await saveSlot(slotId, initialized);
    } catch (e) {
      console.error('[saveSlots] prima scrittura slot fallita, riprovo con auto-save:', e);
    }
    setActiveSlotId(slotId);
    await refreshSlots().catch(() => undefined);
    setCareer(initialized);
    setActiveSection(NavSection.HOME);
  };

  const handleContinueCareer = async (slotId?: number) => {
    const id = slotId ?? lastPlayedSlot?.id ?? null;
    if (id === null) return;
    const loaded = await loadSlot(id);
    if (loaded) {
      setActiveSlotId(id);
      setCareer(loaded);
      setActiveSection(NavSection.HOME);
    }
  };

  const handleDeleteSlot = async (slotId: number) => {
    await deleteSlot(slotId);
    if (activeSlotId === slotId) setActiveSlotId(null);
    await refreshSlots();
  };

  const handleStartSingleWeekend = (config: SingleWeekendConfig) => {
    setSingleWeekend(buildSingleWeekendSession(config));
  };

  const handleExitSingleWeekend = () => {
    // Scarta la sessione transitoria senza toccare i salvataggi Carriera.
    setSingleWeekend(null);
  };

  const portraitOverlay = (
    <div className="portrait-lock-overlay fixed inset-0 z-[999] w-screen h-screen bg-zinc-950 text-zinc-100 flex-col items-center justify-center p-8 text-center gap-4">
      <div className="w-16 h-16 rounded-2xl bg-orange-500/20 border border-orange-500/50 flex items-center justify-center text-orange-400">
        <RotateCw className="w-8 h-8" />
      </div>
      <h2 className="font-display text-3xl font-bold text-white">
        Ruota il telefono in orizzontale per giocare
      </h2>
      <p className="text-sm text-zinc-400 max-w-xs">
        Apex Principal è progettato esclusivamente per la visualizzazione orizzontale (Landscape).
      </p>
    </div>
  );

  // Main Menu Screen
  // Weekend Singolo: il modal di gara riusa il flusso weekend esistente su una
  // CareerState transitoria. onCompleteRace / onAbortToHQ scartano tutto.
  if (singleWeekend) {
    return (
      <>
        {portraitOverlay}
        <RaceWeekendModal
          career={singleWeekend.career}
          singleWeekend={{
            initialPhase: singleWeekend.initialPhase,
            gridOrder: singleWeekend.gridOrder,
            forecast: singleWeekend.forecast,
          }}
          glbTrackOverride={
            singleWeekend.glbTrackKey === 'AUTO' ? null : GLB_TRACKS[singleWeekend.glbTrackKey]
          }
          onCompleteRace={handleExitSingleWeekend}
          onAbortToHQ={handleExitSingleWeekend}
        />
      </>
    );
  }

  if (!career) {
    return (
      <>
        {portraitOverlay}
        <MainMenu
          slots={slots}
          slotsReady={slotsReady}
          lastPlayedSlot={lastPlayedSlot}
          onContinueCareer={handleContinueCareer}
          onLoadSlot={handleContinueCareer}
          onDeleteSlot={handleDeleteSlot}
          onStartNewCareer={handleStartNewCareer}
          onStartSingleWeekend={handleStartSingleWeekend}
          onExportBackup={() => {
            exportSlotsBackup().catch(() => undefined);
          }}
        />
      </>
    );
  }

  // Automatic Pre-Season Objective, Chassis Builder & Livery Screen at start of every new season
  if (career.pendingPreSeasonSetup) {
    const playerTeam = getPlayerTeam(career);
    return (
      <>
        {portraitOverlay}
        <PreSeasonSetupScreen
          mode="NEW_SEASON"
          team={playerTeam}
          seasonNumber={career.season}
          initialManagerName={career.managerName || 'Team Principal'}
          lastSeasonSummary={career.lastSeasonSummary ?? null}
          onConfirm={(payload) => {
            setCareer((prev) => (prev ? applyPreSeasonSetup(prev, payload) : prev));
            setActiveSection(NavSection.HOME);
          }}
        />
      </>
    );
  }

  // Determine exact background .webp per section & Car sub-tab
  const getSectionBackground = (): string => {
    if (activeSection === NavSection.HQ) return '/images/hq-campus.webp';
    if (
      activeSection === NavSection.STANDINGS ||
      activeSection === NavSection.CALENDAR ||
      activeSection === NavSection.GMA ||
      activeSection === NavSection.CHAMPIONSHIP
    ) {
      return '/images/menu-bg.webp';
    }
    if (activeSection === NavSection.CAR) {
      return carSubTab === 'DESIGN' || carSubTab === 'FACTORY'
        ? '/images/factory-windtunnel.webp'
        : '/images/garage-hq.webp';
    }
    if (
      activeSection === NavSection.DRIVERS ||
      activeSection === NavSection.STAFF ||
      activeSection === NavSection.PITCREW ||
      activeSection === NavSection.TEAM
    ) {
      return '/images/garage-hq.webp';
    }
    return '/images/paddock-hospitality.webp';
  };

  // Career Mutation Handlers
  const handleMarkMailRead = (id: string) => {
    setCareer((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        inbox: prev.inbox.map((m) => (m.id === id ? { ...m, read: true } : m)),
      };
    });
  };

  const handleConfirmSeasonObjective = (mailId: string, targetPos: number) => {
    setCareer((prev) => (prev ? confirmSeasonObjective(prev, mailId, targetPos) : prev));
  };

  const handleResolveMailAction = (mailId: string, choiceLabel: string) => {
    setCareer((prev) => (prev ? resolveMailAction(prev, mailId, choiceLabel) : prev));
  };

  const handleUpdateLivery = (livery: LiveryConfig) => {
    setCareer((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        teams: prev.teams.map((t) => (t.id === prev.playerTeamId ? { ...t, livery } : t)),
      };
    });
  };

  const handleStartDesign = (payload: StartDesignPayload) => {
    setCareer((prev) => {
      if (!prev || prev.activeDesignJob) return prev;
      if (isSpecPartActive(prev, payload.type)) return prev;
      const pTeam = prev.teams.find((t) => t.id === prev.playerTeamId)!;
      if (pTeam.budget < payload.cost) return prev;

      const bestExisting = Math.max(
        ...prev.parts.filter((p) => p.type === payload.type).map((p) => p.performance),
        60
      );
      const targetPerformance = bestExisting + payload.perfGain;
      const targetMaxPerformance = targetPerformance + Math.max(12, payload.maxPerfBonus);
      const targetReliability = Math.max(30, Math.min(94, Math.round(64 + payload.relDelta)));
      const illegalRisk = payload.riskPoints > 0 ? Math.min(95, payload.riskPoints * 18) : 0;

      const prevLedger = getSeasonLedger(prev);
      return {
        ...prev,
        teams: prev.teams.map((t) =>
          t.id === prev.playerTeamId ? { ...t, budget: t.budget - payload.cost } : t
        ),
        seasonLedger: {
          ...prevLedger,
          expenses: {
            ...prevLedger.expenses,
            partDesign: prevLedger.expenses.partDesign + payload.cost,
          },
        },
        activeDesignJob: {
          id: `job_${Date.now()}`,
          type: payload.type,
          specLevel: payload.specLevel,
          grade: payload.grade,
          targetPerformance,
          targetMaxPerformance,
          targetReliability,
          isIllegal: payload.riskPoints > 0,
          illegalRisk,
          daysTotal: payload.days,
          daysLeft: payload.days,
          cost: payload.cost,
        },
      };
    });
  };

  const handleAssignMechanics = (
    partId: string,
    target: 'PERFORMANCE' | 'RELIABILITY' | 'BOTH',
    delta: number
  ) => {
    setCareer((prev) => {
      if (!prev) return prev;
      const maxSlots = getMaxMechanicSlots(prev);
      const usedSlots = getUsedMechanicSlots(prev.parts);

      return {
        ...prev,
        parts: prev.parts.map((p) => {
          if (p.id !== partId) return p;
          if (isSpecPartActive(prev, p.type)) return p;
          const perfDone = p.performance >= p.maxPerformance;
          const relDone = p.reliability >= 100;
          if (perfDone && relDone) return p;

          if (delta === 0) {
            if (target === 'BOTH') return p;
            if (target === 'PERFORMANCE' && perfDone) return p;
            if (target === 'RELIABILITY' && relDone) return p;

            if (p.assignedMechanics <= 0) {
              if (usedSlots >= maxSlots) return p;
              return { ...p, assignedMechanics: 1, upgradeTarget: target };
            }

            const current = p.upgradeTarget;
            if (current === null) {
              return { ...p, upgradeTarget: target };
            }
            if (current === 'BOTH') {
              return {
                ...p,
                upgradeTarget: target === 'PERFORMANCE' ? 'RELIABILITY' : 'PERFORMANCE',
              };
            }
            if (current === target) {
              // Keep at least one target active while assignedMechanics > 0
              return p;
            }
            return { ...p, upgradeTarget: 'BOTH' };
          }

          if (delta > 0 && usedSlots >= maxSlots) return p;
          const nextCount = Math.max(0, p.assignedMechanics + delta);
          if (nextCount === 0) {
            return { ...p, assignedMechanics: 0, upgradeTarget: null };
          }

          let nextTarget: CarPart['upgradeTarget'] = p.upgradeTarget ?? target;
          if (nextTarget === 'PERFORMANCE' && perfDone) nextTarget = relDone ? null : 'RELIABILITY';
          if (nextTarget === 'RELIABILITY' && relDone) nextTarget = perfDone ? null : 'PERFORMANCE';
          if (nextTarget === 'BOTH') {
            if (perfDone && relDone) nextTarget = null;
            else if (perfDone) nextTarget = 'RELIABILITY';
            else if (relDone) nextTarget = 'PERFORMANCE';
          }

          return {
            ...p,
            assignedMechanics: nextTarget === null ? 0 : nextCount,
            upgradeTarget: nextTarget,
          };
        }),
      };
    });
  };

  const handleSetFactoryPriority = (priority: 0 | 25 | 50 | 75 | 100) => {
    setCareer((prev) => (prev ? { ...prev, factoryReliabilityPriority: priority } : prev));
  };

  const handleEquipPart = (partId: string, slot: 1 | 2) => {
    setCareer((prev) => {
      if (!prev) return prev;
      const targetPart = prev.parts.find((p) => p.id === partId);
      if (!targetPart || targetPart.equippedOn === slot) return prev;

      const previousSlot = targetPart.equippedOn; // 1 | 2 | null

      const nextParts = prev.parts.map((p) => {
        if (p.id === partId) {
          return { ...p, equippedOn: slot };
        }
        if (p.type === targetPart.type && p.equippedOn === slot) {
          // If moving a part directly from the other car, swap the displaced part onto previousSlot so neither car is missing a component
          return { ...p, equippedOn: previousSlot };
        }
        return p;
      });

      const targetRole = slot === 1 ? 'STARTER_1' : 'STARTER_2';
      const otherRole = slot === 1 ? 'STARTER_2' : 'STARTER_1';
      const nextDrivers = prev.drivers.map((d) => {
        if (d.teamId !== prev.playerTeamId) return d;
        if (d.role === targetRole) return { ...d, morale: Math.min(100, d.morale + 2) };
        if (d.role === otherRole && targetPart.specLevel >= 3) {
          return { ...d, morale: Math.max(20, d.morale - 2) };
        }
        return d;
      });

      return { ...prev, parts: nextParts, drivers: nextDrivers };
    });
  };

  const handleSwapWithReserve = (starterSlot: 1 | 2) => {
    setCareer((prev) => {
      if (!prev) return prev;
      const targetRole = starterSlot === 1 ? 'STARTER_1' : 'STARTER_2';
      const starter = prev.drivers.find(
        (d) => d.teamId === prev.playerTeamId && d.role === targetRole
      );
      const reserve = prev.drivers.find(
        (d) => d.teamId === prev.playerTeamId && d.role === 'RESERVE'
      );
      if (!starter || !reserve) return prev;

      return {
        ...prev,
        drivers: prev.drivers.map((d) => {
          if (d.id === starter.id) return { ...d, role: 'RESERVE', morale: Math.max(20, d.morale - 12) };
          if (d.id === reserve.id) return { ...d, role: targetRole, morale: Math.min(100, d.morale + 15) };
          return d;
        }),
      };
    });
  };

  const handleRenewContract = (
    driverId: string,
    newSalary: number,
    newRaces: number,
    bonusCost: number
  ) => {
    setContractBlockNotice(null);
    setCareer((prev) => {
      if (!prev) return prev;
      const prevLedger = getSeasonLedger(prev);
      return {
        ...prev,
        teams: prev.teams.map((t) =>
          t.id === prev.playerTeamId ? { ...t, budget: t.budget - bonusCost } : t
        ),
        seasonLedger: {
          ...prevLedger,
          expenses: {
            ...prevLedger.expenses,
            driverWages: prevLedger.expenses.driverWages + bonusCost,
          },
        },
        drivers: prev.drivers.map((d) =>
          d.id === driverId
            ? {
                ...d,
                salaryPerRace: newSalary,
                contractRacesLeft: newRaces,
                morale: Math.min(100, d.morale + 12),
              }
            : d
        ),
      };
    });
  };

  const handleRenewStaffContract = (
    staffId: string,
    newSalary: number,
    newRaces: number,
    bonusCost: number
  ) => {
    setContractBlockNotice(null);
    setCareer((prev) => {
      if (!prev) return prev;
      const prevLedger = getSeasonLedger(prev);
      return {
        ...prev,
        teams: prev.teams.map((t) =>
          t.id === prev.playerTeamId ? { ...t, budget: t.budget - bonusCost } : t
        ),
        seasonLedger: {
          ...prevLedger,
          expenses: {
            ...prevLedger.expenses,
            staffAndCrewWages: prevLedger.expenses.staffAndCrewWages + bonusCost,
          },
        },
        staff: prev.staff.map((st) =>
          st.id === staffId
            ? { ...st, salaryPerRace: newSalary, contractRacesLeft: newRaces }
            : st
        ),
      };
    });
  };

  const handleUpdatePitCrew = (patch: Partial<PitCrewConfig>) => {
    setCareer((prev) => (prev ? { ...prev, pitCrew: { ...prev.pitCrew, ...patch } } : prev));
  };

  const handleSwapPitCrewMember = (memberAId: string, memberBId: string) => {
    setCareer((prev) => {
      if (!prev) return prev;
      const roster = getPitCrewRoster(prev);
      const a = roster.find((m) => m.id === memberAId);
      const b = roster.find((m) => m.id === memberBId);
      if (!a || !b) return prev;

      const updatedRoster = roster.map((m) => {
        if (m.id === a.id) return { ...m, role: b.role };
        if (m.id === b.id) return { ...m, role: a.role };
        return m;
      });

      const active = updatedRoster.filter((m) => m.role !== 'RESERVE');
      const avgSpd = active.reduce((s, m) => s + m.speed, 0) / Math.max(1, active.length);
      const avgCons = active.reduce((s, m) => s + m.consistency, 0) / Math.max(1, active.length);
      const avgStam = Math.round(
        active.reduce((s, m) => s + m.stamina, 0) / Math.max(1, active.length)
      );

      return {
        ...prev,
        pitCrewRoster: updatedRoster,
        pitCrew: {
          ...prev.pitCrew,
          speedRating: Math.min(99, Math.round(avgSpd * 4.7)),
          consistencyRating: Math.min(99, Math.round(avgCons * 4.7)),
          stamina: avgStam,
        },
      };
    });
  };

  const handleAutoAssignPitCrew = () => {
    setCareer((prev) => {
      if (!prev) return prev;
      const roster = getPitCrewRoster(prev);
      const roleSlots: Array<{ role: PitRoleId; specialty: PitCrewMember['specialty'] }> = [
        { role: 'TIRE_FL', specialty: 'Gomme' },
        { role: 'TIRE_FR', specialty: 'Gomme' },
        { role: 'TIRE_RL', specialty: 'Gomme' },
        { role: 'TIRE_RR', specialty: 'Gomme' },
        { role: 'JACK_FRONT', specialty: 'Cric Ant.' },
        { role: 'JACK_REAR', specialty: 'Cric Post.' },
        { role: 'REPAIR_1', specialty: 'Riparazioni' },
        { role: 'REPAIR_2', specialty: 'Riparazioni' },
      ];

      // Pick the 8 freshest & highest-rated mechanics (combining star rating + stamina + stats)
      const scoreMember = (m: PitCrewMember) =>
        m.stamina * 0.72 + getPitCrewMemberStars(m) * 18 + (m.speed + m.consistency) * 1.4;

      const sortedByHealth = [...roster].sort((a, b) => scoreMember(b) - scoreMember(a));
      const activePool = new Set(sortedByHealth.slice(0, 8).map((m) => m.id));
      const remainingIds = new Set(activePool);
      const assignedRoleById = new Map<string, PitRoleId | 'RESERVE'>();

      // First pass: match specialty strictly within activePool
      roleSlots.forEach(({ role, specialty }) => {
        const candidates = roster
          .filter((m) => remainingIds.has(m.id) && m.specialty === specialty)
          .sort((a, b) => scoreMember(b) - scoreMember(a));
        if (candidates.length > 0) {
          assignedRoleById.set(candidates[0].id, role);
          remainingIds.delete(candidates[0].id);
        }
      });

      // Second pass: fill any remaining open operational roles with best remaining active mechanics
      roleSlots.forEach(({ role }) => {
        const alreadyFilled = Array.from(assignedRoleById.values()).includes(role);
        if (alreadyFilled) return;
        const fallback = roster
          .filter((m) => remainingIds.has(m.id))
          .sort((a, b) => scoreMember(b) - scoreMember(a))[0];
        if (fallback) {
          assignedRoleById.set(fallback.id, role);
          remainingIds.delete(fallback.id);
        }
      });

      const updatedRoster: PitCrewMember[] = roster.map((m) => ({
        ...m,
        role: assignedRoleById.get(m.id) ?? 'RESERVE',
      }));

      const active = updatedRoster.filter((m) => m.role !== 'RESERVE');
      const avgSpd = active.reduce((s, m) => s + m.speed, 0) / Math.max(1, active.length);
      const avgCons = active.reduce((s, m) => s + m.consistency, 0) / Math.max(1, active.length);
      const avgStam = Math.round(
        active.reduce((s, m) => s + m.stamina, 0) / Math.max(1, active.length)
      );

      return {
        ...prev,
        pitCrewRoster: updatedRoster,
        pitCrew: {
          ...prev.pitCrew,
          speedRating: Math.min(99, Math.round(avgSpd * 4.7)),
          consistencyRating: Math.min(99, Math.round(avgCons * 4.7)),
          stamina: avgStam,
        },
      };
    });
  };

  const handleUpgradeBuilding = (id: HQBuildingId) => {
    setCareer((prev) => {
      if (!prev) return prev;
      // Single active construction site at a time
      if (prev.buildings.some((x) => x.upgradingDaysLeft > 0)) return prev;
      const b = prev.buildings.find((x) => x.id === id);
      if (!b || b.level >= b.maxLevel || b.upgradingDaysLeft > 0) return prev;
      const cost = b.upgradeCosts[b.level - 1];
      const pTeam = prev.teams.find((t) => t.id === prev.playerTeamId)!;
      if (pTeam.budget < cost) return prev;

      const prevLedger = getSeasonLedger(prev);
      return {
        ...prev,
        teams: prev.teams.map((t) =>
          t.id === prev.playerTeamId ? { ...t, budget: t.budget - cost } : t
        ),
        seasonLedger: {
          ...prevLedger,
          expenses: {
            ...prevLedger.expenses,
            hqUpgrade: prevLedger.expenses.hqUpgrade + cost,
          },
        },
        buildings: prev.buildings.map((x) =>
          x.id === id ? { ...x, upgradingDaysLeft: getHqUpgradeDaysForLevel(x.level) } : x
        ),
      };
    });
  };



  const handleSignSponsor = (slotIndex: number, offer: SponsorOffer) => {
    setCareer((prev) => {
      if (!prev) return prev;
      if (!canSignSponsorOffer(prev, offer).allowed) return prev;
      const upfront = offer.upfrontBonus ?? 0;
      const prevLedger = getSeasonLedger(prev);
      const filtered = prev.sponsors.filter((s) => s.slotIndex !== slotIndex);
      return {
        ...prev,
        teams:
          upfront > 0
            ? prev.teams.map((t) =>
                t.id === prev.playerTeamId ? { ...t, budget: t.budget + upfront } : t
              )
            : prev.teams,
        seasonLedger:
          upfront > 0
            ? {
                ...prevLedger,
                income: {
                  ...prevLedger.income,
                  sponsorUpfront: prevLedger.income.sponsorUpfront + upfront,
                },
              }
            : prevLedger,
        sponsors: [
          ...filtered,
          { slotIndex, offer, racesRemaining: offer.racesDuration },
        ],
      };
    });
  };

  const handleScoutDriver = (driverId: string) => {
    setCareer((prev) => (prev ? startScoutingMission(prev, 'DRIVER', driverId) : prev));
  };

  const handleScoutStaff = (staffId: string) => {
    setCareer((prev) => (prev ? startScoutingMission(prev, 'STAFF', staffId) : prev));
  };

  const handleCancelScout = (targetOrMissionId: string) => {
    setCareer((prev) => (prev ? cancelScoutingMission(prev, targetOrMissionId) : prev));
  };

  const handleHireDriver = (
    driverId: string,
    replaceSlot: 1 | 2 | 3,
    salary: number,
    races: number,
    buyoutCost: number
  ) => {
    setCareer((prev) => {
      if (!prev) return prev;
      const targetRole =
        replaceSlot === 1 ? 'STARTER_1' : replaceSlot === 2 ? 'STARTER_2' : 'RESERVE';
      const oldDriver = prev.drivers.find(
        (d) => d.teamId === prev.playerTeamId && d.role === targetRole
      );

      const prevLedger = getSeasonLedger(prev);
      return {
        ...prev,
        teams: prev.teams.map((t) =>
          t.id === prev.playerTeamId ? { ...t, budget: t.budget - buyoutCost } : t
        ),
        seasonLedger: {
          ...prevLedger,
          expenses: {
            ...prevLedger.expenses,
            driverWages: prevLedger.expenses.driverWages + buyoutCost,
          },
        },
        drivers: prev.drivers.map((d) => {
          if (oldDriver && d.id === oldDriver.id) {
            return { ...d, teamId: null, role: 'FREE_AGENT', contractRacesLeft: 0 };
          }
          if (d.id === driverId) {
            return {
              ...d,
              teamId: prev.playerTeamId,
              role: targetRole,
              salaryPerRace: salary,
              contractRacesLeft: races,
              scouted: true,
              morale: 85,
            };
          }
          return d;
        }),
      };
    });
  };

  const handleHireStaff = (
    staffId: string,
    replaceStaffId: string,
    salary: number,
    races: number,
    buyoutCost: number
  ) => {
    setCareer((prev) => {
      if (!prev) return prev;
      const oldStaff = prev.staff.find((s) => s.id === replaceStaffId);
      const prevLedger = getSeasonLedger(prev);
      return {
        ...prev,
        teams: prev.teams.map((t) =>
          t.id === prev.playerTeamId ? { ...t, budget: t.budget - buyoutCost } : t
        ),
        seasonLedger: {
          ...prevLedger,
          expenses: {
            ...prevLedger.expenses,
            staffAndCrewWages: prevLedger.expenses.staffAndCrewWages + buyoutCost,
          },
        },
        staff: prev.staff.map((s) => {
          if (s.id === replaceStaffId) {
            return { ...s, teamId: null, assignedDriverSlot: null, contractRacesLeft: 0 };
          }
          if (s.id === staffId) {
            return {
              ...s,
              teamId: prev.playerTeamId,
              assignedDriverSlot: oldStaff?.assignedDriverSlot ?? null,
              salaryPerRace: salary,
              contractRacesLeft: races,
              scouted: true,
            };
          }
          return s;
        }),
      };
    });
  };

  const handleVoteGma = (ruleId: string, vote: 'FOR' | 'AGAINST' | 'ABSTAIN') => {
    setCareer((prev) => {
      if (!prev) return prev;
      const pTeam = prev.teams.find((t) => t.id === prev.playerTeamId)!;
      const spent = vote === 'ABSTAIN' ? 0 : Math.min(1, pTeam.gmaVotePoints);
      if (vote !== 'ABSTAIN' && spent <= 0) return prev;

      return {
        ...prev,
        teams: prev.teams.map((t) =>
          t.id === prev.playerTeamId ? { ...t, gmaVotePoints: t.gmaVotePoints - spent } : t
        ),
        gmaRules: prev.gmaRules.map((r) => {
          if (r.id !== ruleId) return r;
          return {
            ...r,
            playerVoted: vote,
            votesFor: r.votesFor + (vote === 'FOR' ? 1 : 0),
            votesAgainst: r.votesAgainst + (vote === 'AGAINST' ? 1 : 0),
          };
        }),
        inbox: prev.inbox.map((m) =>
          m.actionKind === 'GMA_VOTE' && !m.actionTaken
            ? { ...m, read: true, actionTaken: true, resolvedChoiceLabel: 'Voto GMA registrato' }
            : m
        ),
      };
    });
  };

  const handleProposeGmaRule = (
    template: Parameters<typeof proposeGmaRule>[1],
    targetSeries?: Parameters<typeof proposeGmaRule>[2]
  ) => {
    setCareer((prev) => (prev ? proposeGmaRule(prev, template, targetSeries) : prev));
  };

  const openCarWithTab = (tab: CarSubTab) => {
    setCarSubTab(tab);
    setActiveSection(NavSection.CAR);
  };

  return (
    <div className="fixed inset-0 w-screen h-screen overflow-hidden bg-zinc-950 text-zinc-100 flex flex-col">
      {portraitOverlay}
      {/* Dynamic Section Background Image */}
      <img
        src={getSectionBackground()}
        alt="Sfondo sezione"
        className="absolute inset-0 w-full h-full object-cover pointer-events-none"
      />
      <div className="absolute inset-0 bg-zinc-950/60 pointer-events-none" />

      {/* Top Compact Bar + Bottom Dock visible EXCLUSIVELY on Home (Hub principale) */}
      {activeSection === NavSection.HOME && (
        <>
          <TopBar
            career={career}
            activeSection={activeSection}
            onSelectSection={setActiveSection}
            onReturnToMenu={() => setCareer(null)}
          />

          <main className="relative z-10 flex-1 min-h-0 w-full overflow-hidden">
            <HomeSection
              career={career}
              onNavigate={setActiveSection}
              onOpenCarTab={openCarWithTab}
            />
          </main>

          {contractBlockNotice && (
            <div className="relative z-20 mx-4 mt-2 px-4 py-2 rounded-xl bg-rose-950/95 border border-rose-500/60 text-rose-100 text-xs flex items-center justify-between gap-3 shrink-0">
              <span>{contractBlockNotice}</span>
              <button
                onClick={() => setContractBlockNotice(null)}
                className="px-2 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold cursor-pointer"
              >
                OK
              </button>
            </div>
          )}

          <BottomDock
            career={career}
            activeSection={activeSection}
            onSelectSection={setActiveSection}
            onOpenSeasonObjectiveModal={() => setSeasonObjectiveModalOpen(true)}
            onAdvanceWeek={() =>
              setCareer((prev) => {
                if (!prev) return prev;
                if (prev.seasonBudgetClaimed === false) {
                  setSeasonObjectiveModalOpen(true);
                  return prev;
                }
                if (getPendingActionMails(prev).length > 0) return prev;
                return advanceCareerDays(prev, 7);
              })
            }
            onLaunchRaceWeekend={() => {
              if (career.seasonBudgetClaimed === false) {
                setSeasonObjectiveModalOpen(true);
                return;
              }
              if (getPendingActionMails(career).length > 0) {
                setActiveSection(NavSection.INBOX);
                return;
              }
              const expired = getExpiredPersonnel(career);
              if (expired.drivers.length > 0) {
                setActiveSection(NavSection.DRIVERS);
                setContractBlockNotice(
                  `Impossibile avviare il GP: contratto scaduto per ${expired.drivers.map((d) => d.name).join(', ')}. Rinnova o promuovi il Terzo Pilota.`
                );
                return;
              }
              if (expired.staff.length > 0) {
                setActiveSection(NavSection.STAFF);
                setContractBlockNotice(
                  `Impossibile avviare il GP: contratto scaduto per ${expired.staff.map((s) => s.name).join(', ')}. Rinnova o ingaggia un sostituto.`
                );
                return;
              }
              setContractBlockNotice(null);
              setRaceModalOpen(true);
            }}
          />

          {seasonObjectiveModalOpen && career.seasonBudgetClaimed === false && (
            <SeasonObjectiveModal
              career={career}
              onConfirm={(targetPos) => {
                const mailId =
                  career.inbox.find((m) => m.actionKind === 'SEASON_OBJECTIVE')?.id ??
                  `mail_obj_s${career.season}`;
                setCareer((prev) =>
                  prev ? confirmSeasonObjective(prev, mailId, targetPos) : prev
                );
                setSeasonObjectiveModalOpen(false);
              }}
              onClose={() => setSeasonObjectiveModalOpen(false)}
            />
          )}
        </>
      )}

      {/* Full-Screen Dedicated Section Windows (fixed inset-0 z-50) */}
      {activeSection === NavSection.INBOX && (
        <InboxSection
          career={career}
          onMarkRead={handleMarkMailRead}
          onConfirmSeasonObjective={handleConfirmSeasonObjective}
          onResolveMailAction={handleResolveMailAction}
          onNavigate={setActiveSection}
          onClose={() => setActiveSection(NavSection.HOME)}
        />
      )}

      {activeSection === NavSection.CAR && (
        <CarSection
          career={career}
          activeTab={carSubTab}
          onChangeTab={setCarSubTab}
          onUpdateLivery={handleUpdateLivery}
          onStartDesign={handleStartDesign}
          onAssignMechanics={handleAssignMechanics}
          onSetFactoryPriority={handleSetFactoryPriority}
          onEquipPart={handleEquipPart}
          onClose={() => setActiveSection(NavSection.HOME)}
        />
      )}

      {activeSection === NavSection.HQ && (
        <HQSection
          career={career}
          onUpgradeBuilding={handleUpgradeBuilding}
          onClose={() => setActiveSection(NavSection.HOME)}
        />
      )}

      {activeSection === NavSection.TEAM && (
        <TeamSection
          career={career}
          onNavigate={setActiveSection}
          onOpenCarTab={openCarWithTab}
          onClose={() => setActiveSection(NavSection.HOME)}
        />
      )}

      {activeSection === NavSection.DRIVERS && (
        <DriversSection
          career={career}
          onSwapWithReserve={handleSwapWithReserve}
          onRenewContract={handleRenewContract}
          onClose={() => setActiveSection(NavSection.HOME)}
          notice={contractBlockNotice}
          onDismissNotice={() => setContractBlockNotice(null)}
        />
      )}

      {activeSection === NavSection.STAFF && (
        <StaffSection
          career={career}
          onNavigate={setActiveSection}
          onRenewStaff={handleRenewStaffContract}
          onClose={() => setActiveSection(NavSection.HOME)}
          notice={contractBlockNotice}
          onDismissNotice={() => setContractBlockNotice(null)}
        />
      )}

      {activeSection === NavSection.PITCREW && (
        <PitCrewSection
          career={career}
          onUpdatePitCrew={handleUpdatePitCrew}
          onSwapPitCrewMember={handleSwapPitCrewMember}
          onAutoAssignPitCrew={handleAutoAssignPitCrew}
          onClose={() => setActiveSection(NavSection.HOME)}
        />
      )}

      {activeSection === NavSection.SCOUTING && (
        <ScoutingSection
          career={career}
          onScoutDriver={handleScoutDriver}
          onScoutStaff={handleScoutStaff}
          onCancelScout={handleCancelScout}
          onHireDriver={handleHireDriver}
          onHireStaff={handleHireStaff}
          onClose={() => setActiveSection(NavSection.HOME)}
        />
      )}

      {(activeSection === NavSection.FINANCE || activeSection === NavSection.SPONSORS) && (
        <FinanceSection
          career={career}
          viewMode={activeSection === NavSection.SPONSORS ? 'SPONSORS' : 'FINANCE'}
          onSignSponsor={handleSignSponsor}
          onClose={() => setActiveSection(NavSection.HOME)}
        />
      )}

      {(activeSection === NavSection.STANDINGS ||
        activeSection === NavSection.CALENDAR ||
        activeSection === NavSection.GMA ||
        activeSection === NavSection.CHAMPIONSHIP) && (
        <ChampionshipSection
          career={career}
          initialTab={
            activeSection === NavSection.CALENDAR
              ? 'CALENDAR'
              : activeSection === NavSection.GMA
                ? 'GMA'
                : 'STANDINGS'
          }
          onChangeTab={(tab) => {
            setActiveSection(
              tab === 'CALENDAR'
                ? NavSection.CALENDAR
                : tab === 'GMA'
                  ? NavSection.GMA
                  : NavSection.STANDINGS
            );
          }}
          onVoteGma={handleVoteGma}
          onProposeGmaRule={handleProposeGmaRule}
          onClose={() => setActiveSection(NavSection.HOME)}
        />
      )}

      {/* Complete Race Weekend & 3D Broadcast Modal */}
      {raceModalOpen && (
        <RaceWeekendModal
          career={career}
          onCompleteRace={(
            results: RaceCarTelemetry[],
            practiceReserveDriverId?: string | null,
            meta?: { poleDriverId?: string | null; hadRain?: boolean }
          ) => {
            setCareer((prev) =>
              prev ? applyPostRaceResults(prev, results, practiceReserveDriverId, meta) : prev
            );
            setRaceModalOpen(false);
            setActiveSection(NavSection.HOME);
          }}
          onAbortToHQ={() => setRaceModalOpen(false)}
        />
      )}
    </div>
  );
}
