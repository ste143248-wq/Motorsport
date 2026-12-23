import {
  Cloud,
  CloudRain,
  LogOut,
  Mail,
  Moon,
  Scale,
  Sun,
  Trophy,
} from 'lucide-react';
import { CareerState, NavSection } from '../types/game';
import {
  formatMoney,
  getCurrentCircuit,
  getNextRaceDay,
  getPlayerTeam,
  isRaceWeekReady,
} from '../utils/careerEngine';

interface TopBarProps {
  career: CareerState;
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  onReturnToMenu: () => void;
}

export default function TopBar({
  career,
  activeSection,
  onSelectSection,
  onReturnToMenu,
}: TopBarProps) {
  const team = getPlayerTeam(career);
  const circuit = getCurrentCircuit(career);
  const unreadCount = career.inbox.filter((m) => !m.read).length;
  const pendingActionCount = career.inbox.filter((m) => Boolean(m.requiresAction) && !m.actionTaken).length;
  const nextRaceDay = getNextRaceDay(career);
  const daysRemaining = Math.max(0, nextRaceDay - career.day);
  const raceReady = isRaceWeekReady(career);

  const tierTeams = [...career.teams]
    .filter((t) => t.tier === team.tier)
    .sort((a, b) => b.seasonPoints - a.seasonPoints);
  const teamPos = tierTeams.findIndex((t) => t.id === team.id) + 1;

  const totalRounds = career.calendars[team.tier].length;
  const currentRound = career.currentRoundIndex + 1;

  const WeatherIcon =
    circuit.rainChance >= 50
      ? CloudRain
      : circuit.isNight
        ? Moon
        : circuit.rainChance >= 25
          ? Cloud
          : Sun;

  return (
    <header className="relative z-30 h-9 max-h-[36px] w-full bg-zinc-950/95 border-b border-white/10 px-2.5 flex items-center justify-between gap-2 shrink-0 select-none">
      {/* Left: Team Badge + Team Name */}
      <div className="flex items-center gap-2 min-w-0">
        <div
          className="w-6 h-6 rounded-md border border-white/20 flex items-center justify-center font-display text-[10px] font-bold text-white shrink-0 shadow-inner"
          style={{
            background: `linear-gradient(135deg, ${team.livery.primaryColor} 55%, ${team.livery.secondaryColor} 55%)`,
          }}
        >
          {team.shortCode}
        </div>
        <div className="min-w-0 leading-none">
          <div className="text-xs font-bold text-white truncate max-w-[140px] sm:max-w-[200px]">
            {team.name}
          </div>
          <div className="text-[9.5px] text-zinc-400 truncate mt-0.5">
            {career.managerName} · St.{career.season}
          </div>
        </div>
      </div>

      {/* Center: Emerald Balance + Series */}
      <div className="flex items-center gap-2.5">
        <div className="flex items-center gap-1.5 bg-zinc-900/90 border border-white/10 rounded-lg px-2 py-0.5">
          <span className="text-[10px] text-zinc-400 uppercase tracking-wider hidden sm:inline">
            Saldo
          </span>
          <span
            className={`text-xs font-bold font-mono-tabular ${
              team.budget >= 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {formatMoney(team.budget)}
          </span>
        </div>

        <div className="hidden sm:flex items-center gap-1.5 text-[11px] font-mono-tabular">
          <span className="px-1.5 py-0.5 rounded bg-zinc-900 border border-white/10 text-zinc-200 font-semibold">
            {team.tier}
          </span>
          <span className="text-zinc-400">
            GP {currentRound}/{totalRounds}
          </span>
        </div>
      </div>

      {/* Right: Standings, Next GP Weather & Countdown, GMA, Inbox, Menu */}
      <div className="flex items-center gap-1 shrink-0">
        <button
          onClick={() => onSelectSection(NavSection.STANDINGS)}
          title="Classifica Costruttori"
          className={`px-2.5 py-1 rounded-lg border text-xs font-mono-tabular flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
            activeSection === NavSection.STANDINGS
              ? 'bg-zinc-800 border-amber-500/60 text-white'
              : 'bg-zinc-900/80 border-white/10 text-zinc-200 hover:bg-zinc-800'
          }`}
        >
          <Trophy className="w-3.5 h-3.5 text-amber-400" />
          <span>P{teamPos}</span>
          <span className="text-zinc-400 hidden sm:inline">({team.seasonPoints}pt)</span>
        </button>

        <button
          onClick={() => onSelectSection(NavSection.CALENDAR)}
          title={`Anteprima GP e Calendario: ${circuit.name}`}
          className={`px-2.5 py-1 rounded-lg border text-xs flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
            activeSection === NavSection.CALENDAR
              ? 'bg-zinc-800 border-amber-500/60 text-white'
              : raceReady
                ? 'bg-orange-500/20 border-orange-500/60 text-orange-300'
                : 'bg-zinc-900/80 border-white/10 text-zinc-200 hover:bg-zinc-800'
          }`}
        >
          <WeatherIcon className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          <span className="hidden lg:inline truncate max-w-[110px]">{circuit.country}</span>
          <span className="font-mono-tabular font-semibold">
            {raceReady ? 'GP Pronto' : `-${daysRemaining}g`}
          </span>
        </button>

        <button
          onClick={() => onSelectSection(NavSection.GMA)}
          title="Assemblea Regolamenti GMA"
          className={`px-2.5 py-1 rounded-lg border text-xs font-medium flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap ${
            activeSection === NavSection.GMA
              ? 'bg-zinc-800 border-amber-500/60 text-white'
              : 'bg-zinc-900/80 border-white/10 text-zinc-200 hover:bg-zinc-800'
          }`}
        >
          <Scale className="w-3.5 h-3.5 text-zinc-300" />
          <span>GMA</span>
          {team.gmaVotePoints > 0 && (
            <span className="text-[10px] font-mono-tabular text-amber-400 font-bold">
              {team.gmaVotePoints}
            </span>
          )}
        </button>

        <button
          onClick={() => onSelectSection(NavSection.INBOX)}
          title="Posta"
          className={`px-2.5 py-1 rounded-lg border text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
            activeSection === NavSection.INBOX
              ? 'bg-zinc-800 border-amber-500/60 text-white'
              : 'bg-zinc-900/80 border-white/10 text-zinc-200 hover:bg-zinc-800'
          }`}
        >
          <Mail className="w-3.5 h-3.5 text-zinc-300" />
          <span className="hidden sm:inline">Posta</span>
          {(pendingActionCount > 0 || unreadCount > 0) && (
            <span
              className={`px-1.5 py-0.2 rounded-full text-white text-[10px] font-mono-tabular font-extrabold ${
                pendingActionCount > 0 ? 'bg-rose-600 ring-2 ring-rose-400/50 animate-pulse' : 'bg-rose-600'
              }`}
            >
              {pendingActionCount > 0 ? pendingActionCount : unreadCount}
            </span>
          )}
        </button>

        <button
          onClick={onReturnToMenu}
          title="Torna al Menu Principale"
          className="p-1.5 rounded-lg bg-zinc-900/80 border border-white/10 text-zinc-400 hover:text-white hover:bg-zinc-800 cursor-pointer transition-colors shrink-0"
        >
          <LogOut className="w-3.5 h-3.5" />
        </button>
      </div>
    </header>
  );
}
