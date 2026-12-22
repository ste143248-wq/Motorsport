import { Clock, ShieldAlert, UserCheck, Wrench } from 'lucide-react';
import { CareerState, PitCrewConfig } from '../../types/game';
import { formatMoney, getPlayerDrivers } from '../../utils/careerEngine';

interface StaffSectionProps {
  career: CareerState;
  onUpdatePitCrew: (patch: Partial<PitCrewConfig>) => void;
}

export default function StaffSection({ career, onUpdatePitCrew }: StaffSectionProps) {
  const { starter1, starter2 } = getPlayerDrivers(career);
  const teamStaff = career.staff.filter((s) => s.teamId === career.playerTeamId);
  const chief = teamStaff.find((s) => s.role === 'CHIEF_ENGINEER');
  const raceEngineers = teamStaff.filter((s) => s.role === 'RACE_ENGINEER');

  const baseStopSec = 3.9 - (career.pitCrew.speedRating / 100) * 1.45;
  const strategySpeedMod =
    career.pitCrew.strategyMode === 'AGGRESSIVO'
      ? -0.28
      : career.pitCrew.strategyMode === 'PRUDENTE'
        ? 0.32
        : 0;
  const estStopTime = Math.max(1.95, baseStopSec + strategySpeedMod).toFixed(2);

  const baseErrorPct = Math.max(1, Math.round((100 - career.pitCrew.consistencyRating) * 0.22));
  const strategyRiskMod =
    career.pitCrew.strategyMode === 'AGGRESSIVO' ? 6 : career.pitCrew.strategyMode === 'PRUDENTE' ? -3 : 0;
  const estErrorPct = Math.max(1, baseErrorPct + strategyRiskMod);

  return (
    <div className="w-full h-full flex flex-col gap-3 p-4 lg:p-5 overflow-hidden">
      <div className="flex items-center justify-between shrink-0">
        <div>
          <h1 className="font-display text-2xl lg:text-3xl font-bold text-white leading-none">
            Staff Tecnico & Squadra Meccanici Pit-Stop
          </h1>
          <p className="text-xs text-zinc-300 mt-1">
            Ingegnere Capo, Ingegneri di Pista e preparazione cambio gomme
          </p>
        </div>
      </div>

      <div className="flex-1 min-h-0 grid grid-cols-12 gap-3">
        {/* Left: Chief Engineer + 2 Race Engineers */}
        <div className="col-span-7 flex flex-col gap-2.5 min-h-0 overflow-y-auto panel-scroll pr-1">
          {chief && (
            <div className="bg-zinc-950/85 border border-white/10 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-xs text-rose-400 font-semibold">Ingegnere Capo · {chief.nationality}</div>
                  <div className="text-lg font-bold text-white">{chief.name}</div>
                </div>
                <div className="text-right text-xs font-mono-tabular">
                  <div className="text-white font-semibold">{formatMoney(chief.salaryPerRace)}/gara</div>
                  <div className="text-zinc-400">{chief.contractRacesLeft} GP rimasti</div>
                </div>
              </div>
              <div className="grid grid-cols-4 gap-2 text-xs">
                {[
                  { label: 'Progettazione', val: chief.skillDesign },
                  { label: 'Affidabilità', val: chief.skillReliability },
                  { label: 'Strategia', val: chief.skillStrategy },
                  { label: 'Assetto', val: chief.skillSetup },
                ].map((s) => (
                  <div key={s.label} className="bg-zinc-900/75 rounded-lg p-2 border border-white/5">
                    <div className="text-zinc-400 text-[11px]">{s.label}</div>
                    <div className="text-sm font-bold text-white font-mono-tabular">{s.val}/20</div>
                  </div>
                ))}
              </div>
              <div className="text-xs text-zinc-300 flex items-center gap-1.5">
                <UserCheck className="w-3.5 h-3.5 text-emerald-400" />
                Specializzazione: {chief.trait}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
            {raceEngineers.map((eng, idx) => {
              const assignedDriver = idx === 0 ? starter1 : starter2;
              return (
                <div key={eng.id} className="bg-zinc-950/85 border border-white/10 rounded-2xl p-4 space-y-2.5">
                  <div>
                    <div className="text-[11px] text-sky-400 font-semibold">
                      Ingegnere di Pista · {assignedDriver?.shortName ?? `Pilota ${idx + 1}`}
                    </div>
                    <div className="text-base font-bold text-white">{eng.name}</div>
                    <div className="text-[11px] text-zinc-400 font-mono-tabular">
                      {formatMoney(eng.salaryPerRace)}/gara · {eng.contractRacesLeft} GP
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 text-xs font-mono-tabular">
                    <div className="bg-zinc-900/75 p-2 rounded-lg border border-white/5">
                      <span className="text-zinc-400 text-[11px] block">Strategia</span>
                      <span className="font-bold text-white">{eng.skillStrategy}/20</span>
                    </div>
                    <div className="bg-zinc-900/75 p-2 rounded-lg border border-white/5">
                      <span className="text-zinc-400 text-[11px] block">Assetto</span>
                      <span className="font-bold text-white">{eng.skillSetup}/20</span>
                    </div>
                  </div>
                  <div className="text-[11px] text-zinc-300">Bonus: {eng.trait}</div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right: Pit Stop Crew Strategy & Training */}
        <div className="col-span-5 bg-zinc-950/85 border border-white/10 rounded-2xl p-4 flex flex-col justify-between min-h-0">
          <div className="space-y-4">
            <div>
              <h2 className="text-sm font-bold text-white flex items-center gap-2">
                <Wrench className="w-4 h-4 text-rose-400" />
                Squadra Meccanici Pit-Stop
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Bilancia la velocità del cambio gomme con il rischio di errore ai box.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="bg-zinc-900/75 border border-white/10 rounded-xl p-3">
                <div className="text-[11px] text-zinc-400 flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-sky-400" />
                  Tempo Medio Sosta
                </div>
                <div className="font-display text-3xl font-bold text-white font-mono-tabular mt-1">
                  {estStopTime}s
                </div>
              </div>
              <div className="bg-zinc-900/75 border border-white/10 rounded-xl p-3">
                <div className="text-[11px] text-zinc-400 flex items-center gap-1">
                  <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
                  Rischio Errore Box
                </div>
                <div
                  className={`font-display text-3xl font-bold font-mono-tabular mt-1 ${
                    estErrorPct >= 10 ? 'text-rose-400' : 'text-emerald-400'
                  }`}
                >
                  {estErrorPct}%
                </div>
              </div>
            </div>

            {/* Ratings */}
            <div className="space-y-2 text-xs font-mono-tabular">
              <div>
                <div className="flex justify-between text-zinc-300 mb-1">
                  <span>Velocità Cambio Gomme</span>
                  <span>{career.pitCrew.speedRating}/100</span>
                </div>
                <div className="w-full h-2 bg-zinc-800 rounded-full overflow-hidden">
                  <div className="h-full bg-sky-500 rounded-full" style={{ width: `${career.pitCrew.speedRating}%` }} />
                </div>
              </div>
              <div>
                <div className="flex justify-between text-zinc-300 mb-1">
                  <span>Precisione Pistole & Cric</span>
                  <span>{career.pitCrew.consistencyRating}/100</span>
                </div>
                <div className="w-full h-2 bg-zinc-800 rounded-full overflow-hidden">
                  <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${career.pitCrew.consistencyRating}%` }} />
                </div>
              </div>
              <div>
                <div className="flex justify-between text-zinc-300 mb-1">
                  <span>Energia Squadra</span>
                  <span>{career.pitCrew.stamina}%</span>
                </div>
                <div className="w-full h-2 bg-zinc-800 rounded-full overflow-hidden">
                  <div className="h-full bg-amber-500 rounded-full" style={{ width: `${career.pitCrew.stamina}%` }} />
                </div>
              </div>
            </div>

            {/* Pit Risk Mode */}
            <div className="space-y-1.5">
              <div className="text-xs font-medium text-zinc-300">Approccio in Gara</div>
              <div className="grid grid-cols-3 gap-1.5">
                {(['PRUDENTE', 'BILANCIATO', 'AGGRESSIVO'] as const).map((mode) => (
                  <button
                    key={mode}
                    onClick={() => onUpdatePitCrew({ strategyMode: mode })}
                    className={`py-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                      career.pitCrew.strategyMode === mode
                        ? 'bg-rose-600 border-rose-500 text-white'
                        : 'bg-zinc-900 border-white/10 text-zinc-300 hover:bg-zinc-800'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
            </div>

            {/* Weekly Training Focus */}
            <div className="space-y-1.5">
              <div className="text-xs font-medium text-zinc-300">Allenamento Settimanale</div>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'VELOCITA', label: 'Velocità' },
                    { id: 'AFFIDABILITA', label: 'Precisione' },
                    { id: 'RIPOSO', label: 'Recupero' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    onClick={() => onUpdatePitCrew({ trainingFocus: f.id })}
                    className={`py-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                      career.pitCrew.trainingFocus === f.id
                        ? 'bg-emerald-600 border-emerald-500 text-white'
                        : 'bg-zinc-900 border-white/10 text-zinc-300 hover:bg-zinc-800'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
