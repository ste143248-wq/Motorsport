import {
  ArrowRight,
  Building2,
  CarFront,
  Shield,
  Star,
  Target,
  UserCheck,
  Users,
} from 'lucide-react';
import { CareerState, NavSection } from '../../types/game';
import {
  calculatePitStopMetrics,
  getCarRatingForSlot,
  getDriverOverall,
  getPlayerDrivers,
  getPlayerTeam,
} from '../../utils/careerEngine';
import DriverAvatar from '../DriverAvatar';
import FullscreenSectionShell from '../FullscreenSectionShell';
import { CarSubTab } from './CarSection';

interface TeamSectionProps {
  career: CareerState;
  onNavigate: (section: NavSection) => void;
  onOpenCarTab: (tab: CarSubTab) => void;
  onClose: () => void;
}

function renderStars(scoreOutOf5: number) {
  const full = Math.round(scoreOutOf5 * 2) / 2;
  return (
    <div className="flex items-center gap-0.5">
      {[1, 2, 3, 4, 5].map((i) => (
        <Star
          key={i}
          className={`w-3.5 h-3.5 ${
            i <= Math.floor(full)
              ? 'text-amber-400 fill-amber-400'
              : i - 0.5 <= full
                ? 'text-amber-400 fill-amber-400/50'
                : 'text-zinc-700'
          }`}
        />
      ))}
    </div>
  );
}

export default function TeamSection({
  career,
  onNavigate,
  onOpenCarTab,
  onClose,
}: TeamSectionProps) {
  const team = getPlayerTeam(career);
  const { starter1, starter2, reserve } = getPlayerDrivers(career);
  const teamStaff = career.staff.filter((s) => s.teamId === team.id);
  const chief = teamStaff.find((s) => s.role === 'CHIEF_ENGINEER');
  const raceEngs = teamStaff.filter((s) => s.role === 'RACE_ENGINEER');

  const car1Rating = getCarRatingForSlot(career, 1);
  const car2Rating = getCarRatingForSlot(career, 2);
  const carAvgScore = Math.round((car1Rating + car2Rating) / 2);

  const tierTeams = [...career.teams]
    .filter((t) => t.tier === team.tier)
    .sort((a, b) => b.seasonPoints - a.seasonPoints);
  const currentPos = tierTeams.findIndex((t) => t.id === team.id) + 1;

  // Comparison benchmarks across current tier
  const allTierCarScores = tierTeams.map((t) => {
    if (t.id === team.id) return carAvgScore;
    const vals = Object.values(t.carBaseStats);
    return Math.round(vals.reduce((a, b) => a + b, 0) / vals.length / 10);
  });
  const bestCarScore = Math.max(...allTierCarScores, 85);
  const avgCarScore = Math.round(
    allTierCarScores.reduce((a, b) => a + b, 0) / Math.max(1, allTierCarScores.length)
  );

  const driverAvg = Number(
    ((getDriverOverall(starter1) + getDriverOverall(starter2)) / 2).toFixed(1)
  );
  const tierDrivers = career.drivers.filter(
    (d) =>
      (d.role === 'STARTER_1' || d.role === 'STARTER_2') &&
      tierTeams.some((t) => t.id === d.teamId)
  );
  const bestDriverScore = Math.max(...tierDrivers.map(getDriverOverall), 18);
  const avgDriverScore = Number(
    (
      tierDrivers.reduce((s, d) => s + getDriverOverall(d), 0) /
      Math.max(1, tierDrivers.length)
    ).toFixed(1)
  );

  const staffAvg = Number(
    (
      teamStaff.reduce(
        (s, st) => s + (st.skillDesign + st.skillReliability + st.skillStrategy + st.skillSetup) / 4,
        0
      ) / Math.max(1, teamStaff.length)
    ).toFixed(1)
  );

  const pitMetrics = calculatePitStopMetrics(career);
  const hqAvgLevel = (
    career.buildings.reduce((s, b) => s + b.level, 0) / career.buildings.length
  ).toFixed(1);

  return (
    <FullscreenSectionShell
      title={`Team · ${team.name}`}
      icon={Shield}
      budget={team.budget}
      backgroundImage="/images/garage-hq.webp"
      onClose={onClose}
      headerRightExtra={
        <div className="flex items-center gap-2.5 text-[11px] font-mono-tabular text-zinc-300">
          {career.seasonObjectiveConfirmed && (
            <span className="px-2 py-0.5 rounded bg-zinc-900 border border-white/10 text-zinc-200 font-semibold font-sans flex items-center gap-1">
              <Target className="w-3 h-3 text-orange-400" />
              Obiettivo: {team.seasonTargetPos === 1 ? '1° Posto' : `Top ${team.seasonTargetPos}`}
            </span>
          )}
          <span>
            Serie {team.tier} · Posizione <strong className="text-white">#{currentPos}</strong> ({team.seasonPoints} pt)
          </span>
        </div>
      }
    >
      {/* 3-Column MM PC Team Hub */}
      <div className="flex-1 min-h-0 p-3 grid grid-cols-12 gap-3 overflow-hidden">
        {/* LEFT COLUMN: Team Identity, Car Stars & Livery */}
        <div className="col-span-12 lg:col-span-4 min-h-0 overflow-y-auto panel-scroll pr-1 flex flex-col gap-3">
          <div className="bg-zinc-950/88 border border-white/10 rounded-2xl p-4 space-y-4">
            <div className="flex items-center gap-3">
              <div
                className="w-12 h-12 rounded-xl border border-white/20 flex items-center justify-center font-display text-lg font-bold text-white shrink-0"
                style={{
                  background: `linear-gradient(135deg, ${team.livery.primaryColor} 52%, ${team.livery.secondaryColor} 52%)`,
                }}
              >
                {team.shortCode}
              </div>
              <div className="min-w-0">
                <div className="text-xs text-orange-400 font-semibold flex items-center gap-1">
                  <Shield className="w-3.5 h-3.5" /> Scuderia {team.tier}
                </div>
                <div className="text-lg font-bold text-white truncate">{team.name}</div>
                <div className="text-[11px] text-zinc-400">
                  Posizione Attuale: #{currentPos} ({team.seasonPoints} pt)
                </div>
              </div>
            </div>

            {/* Livery Swatch + Car Silhouette */}
            <div className="bg-zinc-900/75 border border-white/10 rounded-xl p-3 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-zinc-300 font-medium">Livrea Stagione {career.season}</span>
                <button
                  onClick={() => onOpenCarTab('SHOWROOM')}
                  className="text-orange-400 hover:text-orange-300 text-[11px] flex items-center gap-1 cursor-pointer"
                >
                  Apri Showroom 3D <ArrowRight className="w-3 h-3" />
                </button>
              </div>
              <div className="h-3 w-full rounded-full overflow-hidden flex border border-white/10">
                <div className="flex-1" style={{ backgroundColor: team.livery.primaryColor }} />
                <div className="w-1/4" style={{ backgroundColor: team.livery.secondaryColor }} />
                <div className="w-6" style={{ backgroundColor: team.livery.accentColor }} />
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <div className="bg-zinc-950/75 border border-white/5 rounded-lg p-2.5">
                  <div className="text-[10px] text-zinc-400">Monoposto 1</div>
                  <div className="text-sm font-bold text-white font-mono-tabular mt-0.5">
                    {car1Rating} / 100
                  </div>
                  <div className="mt-1">{renderStars((car1Rating / 100) * 5)}</div>
                </div>
                <div className="bg-zinc-950/75 border border-white/5 rounded-lg p-2.5">
                  <div className="text-[10px] text-zinc-400">Monoposto 2</div>
                  <div className="text-sm font-bold text-white font-mono-tabular mt-0.5">
                    {car2Rating} / 100
                  </div>
                  <div className="mt-1">{renderStars((car2Rating / 100) * 5)}</div>
                </div>
              </div>
            </div>

            <button
              onClick={() => onOpenCarTab('FIT')}
              className="w-full py-2.5 px-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-xs font-semibold text-white flex items-center justify-between cursor-pointer transition-colors"
            >
              <span className="flex items-center gap-2">
                <CarFront className="w-4 h-4 text-orange-400" />
                Gestisci Assetto & Componenti
              </span>
              <ArrowRight className="w-3.5 h-3.5 text-zinc-400" />
            </button>
          </div>
        </div>

        {/* CENTER COLUMN: Staff Chiave */}
        <div className="col-span-12 lg:col-span-4 bg-zinc-950/88 border border-white/10 rounded-2xl p-4 flex flex-col gap-3 min-h-0 overflow-y-auto panel-scroll">
          <div className="flex items-center justify-between border-b border-white/10 pb-2">
            <h2 className="text-sm font-bold text-white flex items-center gap-1.5">
              <UserCheck className="w-4 h-4 text-orange-400" />
              Staff Chiave & Piloti
            </h2>
            <button
              onClick={() => onNavigate(NavSection.STAFF)}
              className="text-[11px] text-orange-400 hover:text-orange-300 cursor-pointer"
            >
              Dettagli Staff
            </button>
          </div>

          <div className="space-y-2">
            <div className="bg-zinc-900/75 border border-white/10 rounded-xl p-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <DriverAvatar
                  variant="STAFF"
                  name={career.managerName}
                  badgeNumber="TP"
                  primaryColor={team.livery.primaryColor}
                  secondaryColor={team.livery.secondaryColor}
                  accentColor={team.livery.accentColor}
                  size="sm"
                />
                <div className="min-w-0">
                  <div className="text-[10px] text-orange-400 font-semibold">Team Principal</div>
                  <div className="text-xs font-bold text-white truncate">{career.managerName}</div>
                </div>
              </div>
              <span className="text-[11px] font-mono-tabular text-emerald-400 shrink-0">In Carica</span>
            </div>

            {[
              { label: 'Pilota Titolare 1', drv: starter1 },
              { label: 'Pilota Titolare 2', drv: starter2 },
              ...(reserve ? [{ label: 'Terzo Pilota', drv: reserve }] : []),
            ].map(({ label, drv }) => (
              <div
                key={drv.id}
                onClick={() => onNavigate(NavSection.DRIVERS)}
                className="bg-zinc-900/75 hover:bg-zinc-900 border border-white/10 rounded-xl p-2.5 flex items-center justify-between gap-2 cursor-pointer transition-colors"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <DriverAvatar
                    variant="DRIVER"
                    name={drv.name}
                    shortCode={drv.shortName}
                    nationality={drv.nationality}
                    primaryColor={team.livery.primaryColor}
                    secondaryColor={team.livery.secondaryColor}
                    accentColor={team.livery.accentColor}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <div className="text-[10px] text-zinc-400">{label}</div>
                    <div className="text-xs font-bold text-white truncate">{drv.name}</div>
                  </div>
                </div>
                <div className="text-right shrink-0 font-mono-tabular">
                  <div className="text-xs font-bold text-white">{getDriverOverall(drv)}/20</div>
                  <div className="text-[10px] text-zinc-400">{drv.contractRacesLeft} GP</div>
                </div>
              </div>
            ))}

            {chief && (
              <div
                onClick={() => onNavigate(NavSection.STAFF)}
                className="bg-zinc-900/75 hover:bg-zinc-900 border border-white/10 rounded-xl p-2.5 flex items-center justify-between gap-2 cursor-pointer transition-colors"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <DriverAvatar
                    variant="STAFF"
                    name={chief.name}
                    badgeNumber="CE"
                    nationality={chief.nationality}
                    primaryColor={team.livery.primaryColor}
                    secondaryColor={team.livery.secondaryColor}
                    accentColor={team.livery.accentColor}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <div className="text-[10px] text-rose-400 font-semibold">Ingegnere Capo</div>
                    <div className="text-xs font-bold text-white truncate">{chief.name}</div>
                  </div>
                </div>
                <div className="text-right shrink-0 font-mono-tabular">
                  <div className="text-xs font-bold text-white">
                    Prog. {chief.skillDesign}/20
                  </div>
                  <div className="text-[10px] text-zinc-400">{chief.contractRacesLeft} GP</div>
                </div>
              </div>
            )}

            {raceEngs.map((eng, idx) => (
              <div
                key={eng.id}
                onClick={() => onNavigate(NavSection.STAFF)}
                className="bg-zinc-900/75 hover:bg-zinc-900 border border-white/10 rounded-xl p-2.5 flex items-center justify-between gap-2 cursor-pointer transition-colors"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <DriverAvatar
                    variant="STAFF"
                    name={eng.name}
                    badgeNumber={`RE${idx + 1}`}
                    nationality={eng.nationality}
                    primaryColor={team.livery.primaryColor}
                    secondaryColor={team.livery.secondaryColor}
                    accentColor={team.livery.accentColor}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <div className="text-[10px] text-sky-400 font-semibold truncate">
                      Ingegnere di Pista ({idx === 0 ? starter1.shortName : starter2.shortName})
                    </div>
                    <div className="text-xs font-bold text-white truncate">{eng.name}</div>
                  </div>
                </div>
                <div className="text-right shrink-0 font-mono-tabular">
                  <div className="text-xs font-bold text-white">Strat. {eng.skillStrategy}/20</div>
                  <div className="text-[10px] text-zinc-400">{eng.contractRacesLeft} GP</div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* RIGHT COLUMN: Chairman Happiness, Team Comparison Bars & HQ Card */}
        <div className="col-span-12 lg:col-span-4 min-h-0 overflow-y-auto panel-scroll pr-1 flex flex-col gap-3">
          {/* Chairman Happiness */}
          <div className="bg-zinc-950/88 border border-white/10 rounded-2xl p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-zinc-300 flex items-center gap-1.5">
                <Target className="w-3.5 h-3.5 text-orange-400" />
                Felicità Presidente
              </h3>
              <span className="text-sm font-bold font-mono-tabular text-white">
                {team.chairmanConfidence}%
              </span>
            </div>
            <div className="w-full h-2.5 bg-zinc-800 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full ${
                  team.chairmanConfidence >= 65
                    ? 'bg-emerald-500'
                    : team.chairmanConfidence >= 40
                      ? 'bg-amber-500'
                      : 'bg-rose-500'
                }`}
                style={{ width: `${team.chairmanConfidence}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] text-zinc-400">
              <span>Obiettivo: Top {team.seasonTargetPos}</span>
              <span>
                Attuale: {currentPos}° posto
              </span>
            </div>
          </div>

          {/* Team Comparison Bars */}
          <div className="bg-zinc-950/88 border border-white/10 rounded-2xl p-4 space-y-3">
            <h3 className="text-xs font-semibold text-zinc-300 flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-sky-400" />
              Comparazione Squadra vs Griglia {team.tier}
            </h3>

            {[
              {
                label: 'Prestazione Monoposto',
                val: carAvgScore,
                avg: avgCarScore,
                max: bestCarScore,
                color: 'bg-orange-500',
              },
              {
                label: 'Livello Piloti',
                val: Math.round((driverAvg / 20) * 100),
                avg: Math.round((avgDriverScore / 20) * 100),
                max: Math.round((bestDriverScore / 20) * 100),
                color: 'bg-sky-500',
              },
              {
                label: 'Staff Tecnico',
                val: Math.round((staffAvg / 20) * 100),
                avg: 65,
                max: 95,
                color: 'bg-emerald-500',
              },
              {
                label: 'Efficienza Pit Crew',
                val: pitMetrics.speedCombined,
                avg: 68,
                max: 98,
                color: 'bg-amber-400',
              },
            ].map((bar) => (
              <div key={bar.label} className="space-y-1 text-[11px]">
                <div className="flex justify-between">
                  <span className="text-zinc-300">{bar.label}</span>
                  <span className="font-mono-tabular text-white font-semibold">
                    {bar.val} <span className="text-zinc-500">(Media {bar.avg})</span>
                  </span>
                </div>
                <div className="relative w-full h-2 bg-zinc-800 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full ${bar.color}`}
                    style={{ width: `${Math.min(100, bar.val)}%` }}
                  />
                  {/* Tier average marker */}
                  <div
                    className="absolute top-0 bottom-0 w-0.5 bg-white/80"
                    style={{ left: `${Math.min(99, bar.avg)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>

          {/* Clickable HQ Campus Preview */}
          <button
            onClick={() => onNavigate(NavSection.HQ)}
            className="relative flex-1 min-h-[120px] rounded-2xl overflow-hidden border border-white/15 group cursor-pointer text-left"
          >
            <img
              src="/images/hq-campus.webp"
              alt="Sede Campus HQ"
              className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-zinc-950 via-zinc-950/60 to-transparent" />
            <div className="relative z-10 h-full p-4 flex flex-col justify-end">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-[10px] text-orange-400 font-semibold flex items-center gap-1">
                    <Building2 className="w-3.5 h-3.5" /> Sede Principale
                  </div>
                  <div className="text-sm font-bold text-white">
                    Campus HQ · Media Lv.{hqAvgLevel} / 5
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-lg bg-zinc-900/90 border border-white/15 text-[11px] font-semibold text-white">
                  Espandi
                </span>
              </div>
            </div>
          </button>
        </div>
      </div>
    </FullscreenSectionShell>
  );
}
