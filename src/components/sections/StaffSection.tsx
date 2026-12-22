import { Compass, FileSignature, UserCheck, Wrench } from 'lucide-react';
import { CareerState, NavSection, StaffMember } from '../../types/game';
import {
  calculatePitStopMetrics,
  formatMoney,
  getPlayerDrivers,
  getPlayerTeam,
  getStaffOverall,
  getStaffStars,
} from '../../utils/careerEngine';
import DriverAvatar from '../DriverAvatar';
import FullscreenSectionShell from '../FullscreenSectionShell';
import StarRating from '../StarRating';

interface StaffSectionProps {
  career: CareerState;
  onNavigate: (section: NavSection) => void;
  onRenewStaff?: (staffId: string, newSalary: number, newRaces: number, bonusCost: number) => void;
  onClose: () => void;
  notice?: string | null;
  onDismissNotice?: () => void;
}

export default function StaffSection({
  career,
  onNavigate,
  onRenewStaff,
  onClose,
  notice,
  onDismissNotice,
}: StaffSectionProps) {
  const team = getPlayerTeam(career);
  const { starter1, starter2 } = getPlayerDrivers(career);
  const teamStaff = career.staff.filter((s) => s.teamId === career.playerTeamId);
  const chief = teamStaff.find((s) => s.role === 'CHIEF_ENGINEER');
  const raceEngineers = teamStaff.filter((s) => s.role === 'RACE_ENGINEER');
  const pitMetrics = calculatePitStopMetrics(career);

  const cards: Array<{
    member: StaffMember;
    roleTitle: string;
    roleAccent: string;
    badge: string;
    traitLabel: string;
  }> = [];

  if (chief) {
    cards.push({
      member: chief,
      roleTitle: 'Ingegnere Capo',
      roleAccent: 'text-orange-400',
      badge: 'CE',
      traitLabel: 'Specializzazione',
    });
  }
  raceEngineers.forEach((eng, idx) => {
    const assignedDriver = idx === 0 ? starter1 : starter2;
    cards.push({
      member: eng,
      roleTitle: `Ingegnere di Pista · Auto ${idx + 1} (${assignedDriver?.shortName ?? `P${idx + 1}`})`,
      roleAccent: 'text-sky-400',
      badge: `RE${idx + 1}`,
      traitLabel: 'Bonus Pista',
    });
  });

  const statColor = (val: number) =>
    val >= 16 ? 'bg-emerald-500' : val >= 11 ? 'bg-orange-500' : 'bg-amber-500';

  return (
    <FullscreenSectionShell
      title="Staff Tecnico & Ingegneri"
      icon={UserCheck}
      budget={team.budget}
      backgroundImage="/images/garage-hq.webp"
      onClose={onClose}
      headerLeftExtra={
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => onNavigate(NavSection.PITCREW)}
            className="px-2.5 py-1 rounded bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-[11px] font-medium text-zinc-200 flex items-center gap-1 cursor-pointer"
          >
            <Wrench className="w-3 h-3 text-orange-400" />
            Pit Crew ({pitMetrics.estStopTime}s)
          </button>
          <button
            onClick={() => onNavigate(NavSection.SCOUTING)}
            className="px-2.5 py-1 rounded bg-orange-500 hover:bg-orange-400 text-zinc-950 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
          >
            <Compass className="w-3 h-3" />
            Mercato Tecnici
          </button>
        </div>
      }
    >
      {notice && (
        <div className="mx-3 mt-2 px-3 py-1.5 rounded-lg bg-rose-950/90 border border-rose-500/60 text-rose-100 text-xs flex items-center justify-between gap-2 shrink-0">
          <span>{notice}</span>
          {onDismissNotice && (
            <button
              onClick={onDismissNotice}
              className="px-2 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold cursor-pointer"
            >
              OK
            </button>
          )}
        </div>
      )}

      {/* 3-Column Simultaneous Horizontal Grid (Zero Bottom Clipping) */}
      <div className="flex-1 min-h-0 p-3 grid grid-cols-3 gap-3 overflow-hidden">
        {cards.slice(0, 3).map(({ member, roleTitle, roleAccent, badge, traitLabel }) => {
          const stars = getStaffStars(member);
          const avg = getStaffOverall(member);
          const stats = [
            { label: 'Progettazione', val: member.skillDesign },
            { label: 'Affidabilità', val: member.skillReliability },
            { label: 'Strategia', val: member.skillStrategy },
            { label: 'Assetto', val: member.skillSetup },
          ];

          return (
            <div
              key={member.id}
              className="h-full min-h-0 bg-zinc-950/90 border border-white/12 rounded-2xl p-3.5 flex flex-col justify-between gap-2.5 overflow-hidden"
            >
              {/* Header: Avatar + Name + Role + 5.0★ Half-Star Rating */}
              <div className="space-y-2 border-b border-white/10 pb-2.5 shrink-0">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <DriverAvatar
                      variant="STAFF"
                      name={member.name}
                      badgeNumber={badge}
                      nationality={member.nationality}
                      primaryColor={team.livery.primaryColor}
                      secondaryColor={team.livery.secondaryColor}
                      accentColor={team.livery.accentColor}
                      size="md"
                    />
                    <div className="min-w-0">
                      <div className={`text-[10px] font-semibold truncate ${roleAccent}`}>
                        {roleTitle}
                      </div>
                      <div className="text-sm sm:text-base font-bold text-white truncate">
                        {member.name}
                      </div>
                      <div className="text-[10px] text-zinc-400">
                        {member.nationality} · Età {member.age}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between bg-zinc-900/75 border border-white/5 rounded-lg px-2.5 py-1.5">
                  <StarRating rating={stars} size="sm" showValue />
                  <span className="text-[11px] font-mono-tabular font-bold text-zinc-200">
                    Media {avg}/20
                  </span>
                </div>
              </div>

              {/* 4 Stats with Colored Progress Bars (ALL 3 cards identical & unclipped) */}
              <div className="flex-1 min-h-0 flex flex-col justify-center gap-2">
                {stats.map((st) => (
                  <div
                    key={st.label}
                    className="bg-zinc-900/75 border border-white/5 rounded-lg px-2.5 py-1.5"
                  >
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-zinc-300 font-medium">{st.label}</span>
                      <span className="font-mono-tabular font-bold text-white">{st.val}/20</span>
                    </div>
                    <div className="w-full h-1.5 bg-zinc-800 rounded-full mt-1 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${statColor(st.val)}`}
                        style={{ width: `${(st.val / 20) * 100}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              {/* Specialization + Contract & Renew Button */}
              <div className="space-y-2 pt-2 border-t border-white/10 shrink-0">
                <div className="text-[11px] text-zinc-300 flex items-center gap-1.5 min-w-0">
                  <UserCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span className="truncate">
                    <strong className="text-zinc-400 font-medium">{traitLabel}:</strong>{' '}
                    {member.trait}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 bg-zinc-900/80 border border-white/10 rounded-xl px-2.5 py-2">
                  <div className="text-[11px] font-mono-tabular leading-tight">
                    <div className="text-white font-bold">
                      {formatMoney(member.salaryPerRace)}/gara
                    </div>
                    <div
                      className={
                        member.contractRacesLeft <= 0
                          ? 'text-rose-400 font-bold text-[10px]'
                          : member.contractRacesLeft <= 3
                            ? 'text-amber-400 font-semibold text-[10px]'
                            : 'text-zinc-400 text-[10px]'
                      }
                    >
                      {member.contractRacesLeft <= 0
                        ? 'SCADUTO (0 GP)'
                        : `${member.contractRacesLeft} GP rimasti`}
                    </div>
                  </div>

                  {onRenewStaff && (
                    <button
                      onClick={() =>
                        onRenewStaff(
                          member.id,
                          Math.round(member.salaryPerRace * 1.05),
                          10,
                          Math.round(member.salaryPerRace * 0.5)
                        )
                      }
                      className={`px-3 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer shrink-0 transition-colors ${
                        member.contractRacesLeft <= 0
                          ? 'bg-rose-600 hover:bg-rose-500 text-white'
                          : 'bg-orange-500 hover:bg-orange-400 text-zinc-950'
                      }`}
                    >
                      <FileSignature className="w-3.5 h-3.5" />
                      Rinnova
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </FullscreenSectionShell>
  );
}
