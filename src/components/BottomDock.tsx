import {
  Building2,
  Calendar,
  CarFront,
  ChevronRight,
  Compass,
  Flag,
  Handshake,
  Home,
  Mail,
  Scale,
  Shield,
  Target,
  Trophy,
  UserCheck,
  Users,
  Wallet,
  Wrench,
} from 'lucide-react';
import { CareerState, NavSection } from '../types/game';
import {
  getFreeSponsorSlotsCount,
  getPendingActionMails,
  isRaceWeekReady,
} from '../utils/careerEngine';

interface BottomDockProps {
  career: CareerState;
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  onAdvanceWeek: () => void;
  onLaunchRaceWeekend: () => void;
  onOpenSeasonObjectiveModal?: () => void;
}

const DOCK_TABS: Array<{
  id: NavSection;
  label: string;
  icon: typeof Home;
}> = [
  { id: NavSection.HOME, label: 'Home', icon: Home },
  { id: NavSection.INBOX, label: 'Posta', icon: Mail },
  { id: NavSection.CAR, label: 'Auto', icon: CarFront },
  { id: NavSection.HQ, label: 'Sede HQ', icon: Building2 },
  { id: NavSection.TEAM, label: 'Team', icon: Shield },
  { id: NavSection.DRIVERS, label: 'Piloti', icon: Users },
  { id: NavSection.STAFF, label: 'Staff', icon: UserCheck },
  { id: NavSection.PITCREW, label: 'Pit Crew', icon: Wrench },
  { id: NavSection.SCOUTING, label: 'Scouting', icon: Compass },
  { id: NavSection.FINANCE, label: 'Finanze', icon: Wallet },
  { id: NavSection.SPONSORS, label: 'Sponsor', icon: Handshake },
  { id: NavSection.STANDINGS, label: 'Classifiche', icon: Trophy },
  { id: NavSection.CALENDAR, label: 'Calendario', icon: Calendar },
  { id: NavSection.GMA, label: 'GMA', icon: Scale },
];

export default function BottomDock({
  career,
  activeSection,
  onSelectSection,
  onAdvanceWeek,
  onLaunchRaceWeekend,
  onOpenSeasonObjectiveModal,
}: BottomDockProps) {
  const unreadCount = career.inbox.filter((m) => !m.read).length;
  const pendingActionCount = getPendingActionMails(career).length;
  const freeSponsorSlots = getFreeSponsorSlotsCount(career);
  const hasOpenGmaVote = career.gmaRules.some(
    (r) => r.status === 'PROPOSED' && r.playerVoted === null
  );
  const raceReady = isRaceWeekReady(career);
  const needsSeasonBudget = career.seasonBudgetClaimed === false;
  const injuredDriversCount = career.drivers.filter(
    (d) => d.teamId === career.playerTeamId && (d.injuredRacesLeft ?? 0) > 0
  ).length;

  return (
    <nav className="relative z-30 h-10 w-full bg-zinc-950/95 border-t border-white/10 flex items-stretch justify-between shrink-0 select-none">
      {/* Scrollable Horizontal MM PC Dock Tabs */}
      <div className="flex-1 min-w-0 flex items-stretch overflow-x-auto no-scrollbar">
        {DOCK_TABS.map((item) => {
          const Icon = item.icon;
          const isActive =
            activeSection === item.id ||
            (item.id === NavSection.STANDINGS && activeSection === NavSection.CHAMPIONSHIP);

          const showInboxBadge =
            item.id === NavSection.INBOX && (pendingActionCount > 0 || unreadCount > 0);
          const showSponsorBadge = item.id === NavSection.SPONSORS && freeSponsorSlots > 0;
          const showGmaBadge = item.id === NavSection.GMA && hasOpenGmaVote;
          const showDriversInjuryBadge =
            item.id === NavSection.DRIVERS && injuredDriversCount > 0;

          return (
            <button
              key={item.id}
              onClick={() => onSelectSection(item.id)}
              className={`relative px-2.5 lg:px-3.5 flex items-center gap-1.5 text-[11px] font-medium whitespace-nowrap shrink-0 border-r border-white/5 transition-colors cursor-pointer ${
                isActive
                  ? 'bg-zinc-900 text-white border-t-2 border-t-orange-500'
                  : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900/60 border-t-2 border-t-transparent'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-orange-400' : ''}`} />
              <span>{item.label}</span>
              {showInboxBadge && (
                <span
                  className={`ml-0.5 min-w-[16px] h-4 px-1 rounded-full text-white text-[10px] font-mono-tabular font-extrabold leading-none flex items-center justify-center ${
                    pendingActionCount > 0
                      ? 'bg-rose-600 ring-2 ring-rose-400/50 animate-pulse'
                      : 'bg-rose-600'
                  }`}
                >
                  {pendingActionCount > 0 ? pendingActionCount : unreadCount}
                </span>
              )}
              {showSponsorBadge && (
                <span
                  title={`${freeSponsorSlots} slot sponsor liberi`}
                  className="ml-0.5 min-w-[16px] h-4 px-1 rounded-full bg-amber-400 text-zinc-950 text-[10px] font-mono-tabular font-extrabold leading-none flex items-center justify-center shadow-sm"
                >
                  {freeSponsorSlots}
                </span>
              )}
              {showGmaBadge && (
                <span
                  title="Votazione GMA aperta"
                  className="ml-0.5 min-w-[16px] h-4 px-1 rounded-full bg-orange-500 text-zinc-950 text-[10px] font-mono-tabular font-extrabold leading-none flex items-center justify-center shadow-sm"
                >
                  1
                </span>
              )}
              {showDriversInjuryBadge && (
                <span
                  title={`${injuredDriversCount} pilota infortunato`}
                  className="ml-0.5 min-w-[16px] h-4 px-1 rounded-full bg-rose-600 text-white text-[10px] font-mono-tabular font-extrabold leading-none flex items-center justify-center ring-2 ring-rose-400/50 animate-pulse"
                >
                  !
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Pinned Prominent Primary CTA Button */}
      <div className="shrink-0 flex items-stretch border-l border-white/10">
        {needsSeasonBudget ? (
          <button
            onClick={() =>
              onOpenSeasonObjectiveModal
                ? onOpenSeasonObjectiveModal()
                : onSelectSection(NavSection.INBOX)
            }
            className="px-4 sm:px-5 bg-amber-400 hover:bg-amber-300 text-zinc-950 font-display text-xs sm:text-sm font-extrabold tracking-wide flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
          >
            <Target className="w-4 h-4 shrink-0" />
            <span>SCEGLI OBIETTIVO STAGIONALE</span>
          </button>
        ) : pendingActionCount > 0 ? (
          <button
            onClick={() => onSelectSection(NavSection.INBOX)}
            className="px-4 sm:px-5 bg-rose-600 hover:bg-rose-500 text-white font-display text-sm sm:text-base font-bold tracking-wide flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap"
          >
            <Mail className="w-4 h-4 shrink-0" />
            <span>RISPONDI ALLA POSTA</span>
          </button>
        ) : raceReady ? (
          <button
            onClick={onLaunchRaceWeekend}
            className="px-4 sm:px-6 bg-orange-500 hover:bg-orange-400 text-zinc-950 font-display text-sm sm:text-base font-bold tracking-wide flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
          >
            <Flag className="w-4 h-4 shrink-0" />
            <span>VAI AL GP</span>
            <ChevronRight className="w-4 h-4 shrink-0" />
          </button>
        ) : (
          <button
            onClick={onAdvanceWeek}
            className="px-4 sm:px-6 bg-orange-500 hover:bg-orange-400 text-zinc-950 font-display text-sm sm:text-base font-bold tracking-wide flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
          >
            <span>CONTINUA</span>
            <ChevronRight className="w-4 h-4 shrink-0" />
          </button>
        )}
      </div>
    </nav>
  );
}
