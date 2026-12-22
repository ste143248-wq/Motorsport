import {
  Building2,
  Car,
  ChevronRight,
  Flag,
  Inbox,
  Search,
  Trophy,
  Users,
  Wallet,
  Wrench,
} from 'lucide-react';
import { CareerState, NavSection } from '../types/game';
import {
  formatMoney,
  getCurrentCircuit,
  getNextRaceDay,
  getPlayerTeam,
  isRaceWeekReady,
} from '../utils/careerEngine';

interface SidebarProps {
  career: CareerState;
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  onAdvanceWeek: () => void;
  onLaunchRaceWeekend: () => void;
  onReturnToMenu: () => void;
}

export default function Sidebar({
  career,
  activeSection,
  onSelectSection,
  onAdvanceWeek,
  onLaunchRaceWeekend,
  onReturnToMenu,
}: SidebarProps) {
  const team = getPlayerTeam(career);
  const unreadCount = career.inbox.filter((m) => !m.read).length;
  const raceReady = isRaceWeekReady(career);
  const daysLeft = Math.max(0, getNextRaceDay(career) - career.day);
  const circuit = getCurrentCircuit(career);

  const navItems: Array<{
    id: NavSection;
    label: string;
    icon: typeof Inbox;
    badge?: number;
  }> = [
    { id: NavSection.INBOX, label: 'Home / Posta', icon: Inbox, badge: unreadCount },
    { id: NavSection.CAR, label: 'Monoposto', icon: Car },
    { id: NavSection.DRIVERS, label: 'Piloti', icon: Users },
    { id: NavSection.STAFF, label: 'Staff', icon: Wrench },
    { id: NavSection.HQ, label: 'Sede HQ', icon: Building2 },
    { id: NavSection.FINANCE, label: 'Finanze & Sponsor', icon: Wallet },
    { id: NavSection.SCOUTING, label: 'Scouting', icon: Search },
    { id: NavSection.CHAMPIONSHIP, label: 'Campionati & GMA', icon: Trophy },
  ];

  return (
    <aside className="w-48 lg:w-56 h-full shrink-0 bg-zinc-950/90 border-r border-white/10 flex flex-col justify-between p-2.5 lg:p-3 z-20">
      {/* Top Team Header */}
      <div className="space-y-2.5">
        <button
          onClick={onReturnToMenu}
          title="Torna al Menu Principale"
          className="w-full text-left p-2.5 rounded-xl bg-zinc-900/80 border border-white/10 hover:border-white/25 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2">
            <div className="w-2.5 h-8 rounded-sm overflow-hidden flex flex-col shrink-0">
              <span className="flex-1" style={{ backgroundColor: team.livery.primaryColor }} />
              <span className="flex-1" style={{ backgroundColor: team.livery.secondaryColor }} />
              <span className="flex-1" style={{ backgroundColor: team.livery.accentColor }} />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-white truncate">{team.name}</div>
              <div className="text-[10px] text-zinc-300 truncate">{career.managerName}</div>
              <div className="text-[10px] text-zinc-400 font-mono-tabular">
                {team.tier} · Stag. {career.season} · GP {career.currentRoundIndex + 1}
              </div>
            </div>
          </div>
          <div className="mt-2 pt-2 border-t border-white/10 flex items-center justify-between text-xs">
            <span className="text-zinc-400">Saldo</span>
            <span
              className={`font-semibold font-mono-tabular ${
                team.budget >= 0 ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {formatMoney(team.budget)}
            </span>
          </div>
        </button>

        {/* 9 Navigation Items */}
        <nav className="flex flex-col gap-0.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onSelectSection(item.id)}
                className={`w-full px-2.5 py-1.5 lg:py-2 rounded-lg text-xs font-medium flex items-center justify-between transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-rose-600 text-white'
                    : 'text-zinc-300 hover:bg-white/8 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.badge && item.badge > 0 ? (
                  <span
                    className={`text-[10px] font-mono-tabular px-1.5 py-0.5 rounded ${
                      active ? 'bg-white/20 text-white' : 'bg-rose-500/20 text-rose-300'
                    }`}
                  >
                    {item.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bottom Advance / Go to GP Action */}
      <div className="pt-2 border-t border-white/10 space-y-1.5">
        <div className="px-1 text-[11px] text-zinc-400 flex items-center justify-between">
          <span className="truncate">{circuit.name}</span>
          <span className="font-mono-tabular shrink-0">
            {raceReady ? 'Pronto' : `-${daysLeft}g`}
          </span>
        </div>

        {raceReady ? (
          <button
            onClick={onLaunchRaceWeekend}
            className="w-full py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Flag className="w-4 h-4" />
            Vai al GP
          </button>
        ) : (
          <button
            onClick={onAdvanceWeek}
            className="w-full py-2.5 px-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
          >
            Avanza (+7 Giorni)
            <ChevronRight className="w-4 h-4" />
          </button>
        )}
      </div>
    </aside>
  );
}
