import { Compass, FileSignature, UserCheck, Wrench } from 'lucide-react';
import { CareerState, NavSection } from '../../types/game';
import { calculatePitStopMetrics, formatMoney, getPlayerDrivers, getPlayerTeam } from '../../utils/careerEngine';
import DriverAvatar from '../DriverAvatar';
import FullscreenSectionShell from '../FullscreenSectionShell';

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

      <div className="flex-1 min-h-0 overflow-y-auto panel-scroll p-3 space-y-3">
        {chief && (
          <div className="bg-zinc-950/88 border border-white/10 rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <DriverAvatar
                  variant="STAFF"
                  name={chief.name}
                  badgeNumber="CE"
                  nationality={chief.nationality}
                  primaryColor={team.livery.primaryColor}
                  secondaryColor={team.livery.secondaryColor}
                  accentColor={team.livery.accentColor}
                  size="lg"
                />
                <div>
                  <div className="text-xs text-orange-400 font-semibold">
                    Ingegnere Capo · {chief.nationality} · Età {chief.age}
                  </div>
                  <div className="text-xl font-bold text-white">{chief.name}</div>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <div className="text-right text-xs font-mono-tabular">
                  <div className="text-white font-semibold">{formatMoney(chief.salaryPerRace)}/gara</div>
                  <div className={chief.contractRacesLeft <= 0 ? 'text-rose-400 font-bold' : chief.contractRacesLeft <= 3 ? 'text-amber-400' : 'text-zinc-400'}>
                    {chief.contractRacesLeft <= 0 ? 'SCADUTO (0 GP)' : `${chief.contractRacesLeft} GP rimasti`}
                  </div>
                </div>
                {onRenewStaff && (
                  <button
                    onClick={() =>
                      onRenewStaff(
                        chief.id,
                        Math.round(chief.salaryPerRace * 1.05),
                        10,
                        Math.round(chief.salaryPerRace * 0.5)
                      )
                    }
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer ${
                      chief.contractRacesLeft <= 0
                        ? 'bg-rose-600 hover:bg-rose-500 text-white'
                        : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-white/10'
                    }`}
                  >
                    <FileSignature className="w-3.5 h-3.5" />
                    Rinnova +10 GP
                  </button>
                )}
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
              {[
                { label: 'Progettazione', val: chief.skillDesign },
                { label: 'Affidabilità', val: chief.skillReliability },
                { label: 'Strategia', val: chief.skillStrategy },
                { label: 'Assetto', val: chief.skillSetup },
              ].map((s) => (
                <div key={s.label} className="bg-zinc-900/75 rounded-xl p-2.5 border border-white/5">
                  <div className="text-zinc-400 text-[11px]">{s.label}</div>
                  <div className="text-base font-bold text-white font-mono-tabular mt-0.5">
                    {s.val}/20
                  </div>
                  <div className="w-full h-1.5 bg-zinc-800 rounded-full mt-1.5 overflow-hidden">
                    <div
                      className="h-full bg-orange-500 rounded-full"
                      style={{ width: `${(s.val / 20) * 100}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
            <div className="text-xs text-zinc-300 flex items-center gap-1.5">
              <UserCheck className="w-3.5 h-3.5 text-emerald-400" />
              Specializzazione: {chief.trait}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {raceEngineers.map((eng, idx) => {
            const assignedDriver = idx === 0 ? starter1 : starter2;
            return (
              <div key={eng.id} className="bg-zinc-950/88 border border-white/10 rounded-2xl p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <DriverAvatar
                      variant="STAFF"
                      name={eng.name}
                      badgeNumber={`RE${idx + 1}`}
                      nationality={eng.nationality}
                      primaryColor={team.livery.primaryColor}
                      secondaryColor={team.livery.secondaryColor}
                      accentColor={team.livery.accentColor}
                      size="md"
                    />
                    <div className="min-w-0">
                      <div className="text-[11px] text-sky-400 font-semibold truncate">
                        Ingegnere di Pista · Auto {idx + 1} ({assignedDriver?.shortName ?? `Pilota ${idx + 1}`})
                      </div>
                      <div className="text-lg font-bold text-white mt-0.5 truncate">{eng.name}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <div className="text-right text-[11px] font-mono-tabular">
                      <div className="text-white font-semibold">{formatMoney(eng.salaryPerRace)}/gara</div>
                      <div className={eng.contractRacesLeft <= 0 ? 'text-rose-400 font-bold' : eng.contractRacesLeft <= 3 ? 'text-amber-400' : 'text-zinc-400'}>
                        {eng.contractRacesLeft <= 0 ? 'SCADUTO' : `${eng.contractRacesLeft} GP`}
                      </div>
                    </div>
                    {onRenewStaff && (
                      <button
                        onClick={() =>
                          onRenewStaff(
                            eng.id,
                            Math.round(eng.salaryPerRace * 1.05),
                            10,
                            Math.round(eng.salaryPerRace * 0.5)
                          )
                        }
                        className={`px-2 py-1 rounded-lg text-[10px] font-bold flex items-center gap-1 cursor-pointer ${
                          eng.contractRacesLeft <= 0
                            ? 'bg-rose-600 hover:bg-rose-500 text-white'
                            : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-white/10'
                        }`}
                      >
                        <FileSignature className="w-3 h-3" />
                        Rinnova
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono-tabular">
                  {[
                    { label: 'Progettaz.', val: eng.skillDesign },
                    { label: 'Affidabilità', val: eng.skillReliability },
                    { label: 'Strategia', val: eng.skillStrategy },
                    { label: 'Assetto', val: eng.skillSetup },
                  ].map((st) => (
                    <div key={st.label} className="bg-zinc-900/75 p-2 rounded-lg border border-white/5">
                      <span className="text-zinc-400 text-[10px] block">{st.label}</span>
                      <span className="font-bold text-white text-sm">{st.val}/20</span>
                    </div>
                  ))}
                </div>

                <div className="text-xs text-zinc-300 flex items-center gap-1.5">
                  <UserCheck className="w-3.5 h-3.5 text-emerald-400" />
                  Bonus Pista: {eng.trait}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </FullscreenSectionShell>
  );
}
