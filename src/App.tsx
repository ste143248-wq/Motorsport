import { useEffect, useState } from 'react';
import { RotateCw } from 'lucide-react';
import MainMenu from './components/MainMenu';
import PreSeasonSetupScreen from './components/PreSeasonSetupScreen';
import Sidebar from './components/Sidebar';
import RaceWeekendModal from './components/race/RaceWeekendModal';
import CarSection, { CarSubTab } from './components/sections/CarSection';
import ChampionshipSection from './components/sections/ChampionshipSection';
import DriversSection from './components/sections/DriversSection';
import FinanceSection from './components/sections/FinanceSection';
import HQSection from './components/sections/HQSection';
import InboxSection from './components/sections/InboxSection';
import ScoutingSection from './components/sections/ScoutingSection';
import StaffSection from './components/sections/StaffSection';
import {
  CareerState,
  Driver,
  HQBuildingId,
  LiveryConfig,
  NavSection,
  PartType,
  PitCrewConfig,
  RaceCarTelemetry,
  SponsorOffer,
  Team,
} from './types/game';
import {
  advanceCareerDays,
  applyPostRaceResults,
  createNewCareer,
  deleteCareer,
  getMaxMechanicSlots,
  getPlayerTeam,
  getUsedMechanicSlots,
  loadCareer,
  saveCareer,
} from './utils/careerEngine';

export default function App() {
  const [savedCareer, setSavedCareer] = useState<CareerState | null>(() => loadCareer());
  const [career, setCareer] = useState<CareerState | null>(null);

  const [activeSection, setActiveSection] = useState<NavSection>(NavSection.INBOX);
  const [carSubTab, setCarSubTab] = useState<CarSubTab>('SHOWROOM');
  const [raceModalOpen, setRaceModalOpen] = useState(false);

  // Auto-save active career to localStorage
  useEffect(() => {
    if (career) {
      saveCareer(career);
      setSavedCareer(career);
    }
  }, [career]);

  const handleStartNewCareer = (payload: {
    teamId: string;
    managerName: string;
    livery: LiveryConfig;
    seasonTargetPos: number;
    customTeams: Team[];
    customDrivers: Driver[];
  }) => {
    const fresh = createNewCareer(
      payload.teamId,
      payload.managerName,
      payload.customTeams,
      payload.customDrivers
    );
    fresh.teams = fresh.teams.map((t) =>
      t.id === fresh.playerTeamId
        ? { ...t, livery: payload.livery, seasonTargetPos: payload.seasonTargetPos }
        : t
    );
    setCareer(fresh);
    setActiveSection(NavSection.INBOX);
  };

  const handleContinueCareer = () => {
    const loaded = loadCareer();
    if (loaded) {
      setCareer(loaded);
      setActiveSection(NavSection.INBOX);
    }
  };

  const handleDeleteSave = () => {
    deleteCareer();
    setSavedCareer(null);
  };

  const portraitOverlay = (
    <div className="portrait-lock-overlay fixed inset-0 z-[999] w-screen h-screen bg-zinc-950 text-zinc-100 flex-col items-center justify-center p-8 text-center gap-4">
      <div className="w-16 h-16 rounded-2xl bg-rose-600/20 border border-rose-500/50 flex items-center justify-center text-rose-400">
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
  if (!career) {
    return (
      <>
        {portraitOverlay}
        <MainMenu
          savedCareer={savedCareer}
          onContinueCareer={handleContinueCareer}
          onStartNewCareer={handleStartNewCareer}
          onDeleteSave={handleDeleteSave}
        />
      </>
    );
  }

  // Automatic Pre-Season Livery & Target Screen at start of every new season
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
          onConfirm={({ livery, seasonTargetPos }) => {
            setCareer((prev) => {
              if (!prev) return prev;
              return {
                ...prev,
                pendingPreSeasonSetup: false,
                teams: prev.teams.map((t) =>
                  t.id === prev.playerTeamId
                    ? { ...t, livery, seasonTargetPos }
                    : t
                ),
              };
            });
          }}
        />
      </>
    );
  }

  // Determine exact background .webp per section & Car sub-tab
  const getSectionBackground = (): string => {
    if (activeSection === NavSection.HQ) return '/images/hq-campus.webp';
    if (activeSection === NavSection.CHAMPIONSHIP) return '/images/menu-bg.webp';
    if (activeSection === NavSection.CAR) {
      return carSubTab === 'DESIGN' || carSubTab === 'FACTORY'
        ? '/images/factory-windtunnel.webp'
        : '/images/garage-hq.webp';
    }
    if (activeSection === NavSection.DRIVERS || activeSection === NavSection.STAFF) {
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

  const handleUpdateLivery = (livery: LiveryConfig) => {
    setCareer((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        teams: prev.teams.map((t) => (t.id === prev.playerTeamId ? { ...t, livery } : t)),
      };
    });
  };

  const handleStartDesign = (
    type: PartType,
    specLevel: 1 | 2 | 3 | 4 | 5,
    cost: number,
    days: number,
    perfGain: number,
    relPenalty: number,
    isIllegal: boolean
  ) => {
    setCareer((prev) => {
      if (!prev || prev.activeDesignJob) return prev;
      const pTeam = prev.teams.find((t) => t.id === prev.playerTeamId)!;
      if (pTeam.budget < cost) return prev;

      const bestExisting = Math.max(
        ...prev.parts.filter((p) => p.type === type).map((p) => p.performance),
        60
      );
      const targetPerformance = bestExisting + perfGain;

      return {
        ...prev,
        teams: prev.teams.map((t) =>
          t.id === prev.playerTeamId ? { ...t, budget: t.budget - cost } : t
        ),
        activeDesignJob: {
          id: `job_${Date.now()}`,
          type,
          specLevel,
          targetPerformance,
          targetMaxPerformance: targetPerformance + 40,
          targetReliability: Math.max(38, Math.min(95, 74 + relPenalty)),
          isIllegal,
          illegalRisk: isIllegal ? 38 : 0,
          daysTotal: days,
          daysLeft: days,
          cost,
        },
      };
    });
  };

  const handleAssignMechanics = (
    partId: string,
    target: 'PERFORMANCE' | 'RELIABILITY',
    delta: number
  ) => {
    setCareer((prev) => {
      if (!prev) return prev;
      const maxSlots = getMaxMechanicSlots(prev);
      const usedSlots = getUsedMechanicSlots(prev.parts);
      if (delta > 0 && usedSlots >= maxSlots) return prev;

      return {
        ...prev,
        parts: prev.parts.map((p) => {
          if (p.id !== partId) return p;
          const nextCount = Math.max(0, p.assignedMechanics + delta);
          return {
            ...p,
            assignedMechanics: nextCount,
            upgradeTarget: nextCount === 0 ? null : target,
          };
        }),
      };
    });
  };

  const handleEquipPart = (partId: string, slot: 1 | 2) => {
    setCareer((prev) => {
      if (!prev) return prev;
      const targetPart = prev.parts.find((p) => p.id === partId);
      if (!targetPart) return prev;

      const nextParts = prev.parts.map((p) => {
        if (p.id === partId) {
          return { ...p, equippedOn: slot };
        }
        if (p.type === targetPart.type && p.equippedOn === slot) {
          return { ...p, equippedOn: null };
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
    setCareer((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        teams: prev.teams.map((t) =>
          t.id === prev.playerTeamId ? { ...t, budget: t.budget - bonusCost } : t
        ),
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

  const handleUpdatePitCrew = (patch: Partial<PitCrewConfig>) => {
    setCareer((prev) => (prev ? { ...prev, pitCrew: { ...prev.pitCrew, ...patch } } : prev));
  };

  const handleUpgradeBuilding = (id: HQBuildingId) => {
    setCareer((prev) => {
      if (!prev) return prev;
      const b = prev.buildings.find((x) => x.id === id);
      if (!b || b.level >= b.maxLevel || b.upgradingDaysLeft > 0) return prev;
      const cost = b.upgradeCosts[b.level - 1];
      const pTeam = prev.teams.find((t) => t.id === prev.playerTeamId)!;
      if (pTeam.budget < cost) return prev;

      return {
        ...prev,
        teams: prev.teams.map((t) =>
          t.id === prev.playerTeamId ? { ...t, budget: t.budget - cost } : t
        ),
        buildings: prev.buildings.map((x) =>
          x.id === id ? { ...x, upgradingDaysLeft: 10 + x.level * 4 } : x
        ),
      };
    });
  };

  const handleSelectTargetPos = (pos: number) => {
    setCareer((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        teams: prev.teams.map((t) =>
          t.id === prev.playerTeamId ? { ...t, seasonTargetPos: pos } : t
        ),
      };
    });
  };

  const handleSignSponsor = (slotIndex: number, offer: SponsorOffer) => {
    setCareer((prev) => {
      if (!prev) return prev;
      const filtered = prev.sponsors.filter((s) => s.slotIndex !== slotIndex);
      return {
        ...prev,
        sponsors: [
          ...filtered,
          { slotIndex, offer, racesRemaining: offer.racesDuration },
        ],
      };
    });
  };

  const handleScoutDriver = (driverId: string) => {
    setCareer((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        drivers: prev.drivers.map((d) => (d.id === driverId ? { ...d, scouted: true } : d)),
      };
    });
  };

  const handleScoutStaff = (staffId: string) => {
    setCareer((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        staff: prev.staff.map((s) => (s.id === staffId ? { ...s, scouted: true } : s)),
      };
    });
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

      return {
        ...prev,
        teams: prev.teams.map((t) =>
          t.id === prev.playerTeamId ? { ...t, budget: t.budget - buyoutCost } : t
        ),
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
      return {
        ...prev,
        teams: prev.teams.map((t) =>
          t.id === prev.playerTeamId ? { ...t, budget: t.budget - buyoutCost } : t
        ),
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
      };
    });
  };

  return (
    <div className="fixed inset-0 w-screen h-screen overflow-hidden bg-zinc-950 text-zinc-100 flex">
      {portraitOverlay}
      {/* Dynamic Section Background Image */}
      <img
        src={getSectionBackground()}
        alt="Sfondo sezione"
        className="absolute inset-0 w-full h-full object-cover pointer-events-none"
      />
      <div className="absolute inset-0 bg-zinc-950/55 pointer-events-none" />

      {/* Left Sidebar Rail */}
      <Sidebar
        career={career}
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        onAdvanceWeek={() => setCareer((prev) => (prev ? advanceCareerDays(prev, 7) : prev))}
        onLaunchRaceWeekend={() => setRaceModalOpen(true)}
        onReturnToMenu={() => setCareer(null)}
      />

      {/* Main Content Viewport */}
      <main className="relative z-10 flex-1 min-w-0 h-full overflow-hidden">
        {activeSection === NavSection.INBOX && (
          <InboxSection
            career={career}
            onMarkRead={handleMarkMailRead}
            onNavigate={setActiveSection}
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
            onEquipPart={handleEquipPart}
          />
        )}

        {activeSection === NavSection.DRIVERS && (
          <DriversSection
            career={career}
            onSwapWithReserve={handleSwapWithReserve}
            onRenewContract={handleRenewContract}
          />
        )}

        {activeSection === NavSection.STAFF && (
          <StaffSection career={career} onUpdatePitCrew={handleUpdatePitCrew} />
        )}

        {activeSection === NavSection.HQ && (
          <HQSection career={career} onUpgradeBuilding={handleUpgradeBuilding} />
        )}

        {activeSection === NavSection.FINANCE && (
          <FinanceSection
            career={career}
            onSelectTargetPos={handleSelectTargetPos}
            onSignSponsor={handleSignSponsor}
          />
        )}

        {activeSection === NavSection.SCOUTING && (
          <ScoutingSection
            career={career}
            onScoutDriver={handleScoutDriver}
            onScoutStaff={handleScoutStaff}
            onHireDriver={handleHireDriver}
            onHireStaff={handleHireStaff}
          />
        )}

        {activeSection === NavSection.CHAMPIONSHIP && (
          <ChampionshipSection career={career} onVoteGma={handleVoteGma} />
        )}
      </main>

      {/* Complete Race Weekend & 3D Broadcast Modal */}
      {raceModalOpen && (
        <RaceWeekendModal
          career={career}
          onCompleteRace={(results: RaceCarTelemetry[]) => {
            setCareer((prev) => (prev ? applyPostRaceResults(prev, results) : prev));
            setRaceModalOpen(false);
            setActiveSection(NavSection.INBOX);
          }}
          onAbortToHQ={() => setRaceModalOpen(false)}
        />
      )}
    </div>
  );
}
