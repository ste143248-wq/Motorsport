import { useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowRight,
  Building2,
  Calendar,
  CarFront,
  CloudRain,
  Mail,
  Moon,
  Sun,
  Target,
  Trophy,
  Wrench,
} from 'lucide-react';
import { getGlbTrackForCircuit } from '../../data/glbTracks';
import { CareerState, NavSection } from '../../types/game';
import TrackPitEditorModal from '../editor/TrackPitEditorModal';
import {
  calculatePitStopMetrics,
  formatMoney,
  getCarRatingForSlot,
  getCurrentCircuit,
  getDriverOverall,
  getNextRaceDay,
  getPlayerDrivers,
  getPlayerTeam,
  isRaceWeekReady,
} from '../../utils/careerEngine';
import { CarSubTab } from './CarSection';

interface HomeSectionProps {
  career: CareerState;
  onNavigate: (section: NavSection) => void;
  onOpenCarTab: (tab: CarSubTab) => void;
}

export default function HomeSection({
  career,
  onNavigate,
  onOpenCarTab,
}: HomeSectionProps) {
  const [isPitEditorOpen, setIsPitEditorOpen] = useState(false);
  const team = getPlayerTeam(career);
  const { starter1, starter2 } = getPlayerDrivers(career);
  const circuit = getCurrentCircuit(career);
  const daysLeft = Math.max(0, getNextRaceDay(career) - career.day);
  const raceReady = isRaceWeekReady(career);
  const pitMetrics = calculatePitStopMetrics(career);
  const currentGlbTrackKey = getGlbTrackForCircuit(
    circuit,
    career.currentRoundIndex,
    career.season,
    team.tier
  ).key;

  const tierTeams = [...career.teams]
    .filter((t) => t.tier === team.tier)
    .sort((a, b) => b.seasonPoints - a.seasonPoints);
  const teamPos = tierTeams.findIndex((t) => t.id === team.id) + 1;

  const recentMails = career.inbox.slice(0, 4);
  const activeConstruction = career.buildings.filter((b) => b.upgradingDaysLeft > 0);

  return (
    <div className="w-full h-full flex flex-col gap-3 p-3.5 lg:p-5 overflow-hidden">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div>
          <h1 className="font-display text-2xl lg:text-3xl font-bold text-white leading-none">
            Centro Operativo Scuderia
          </h1>
          <p className="text-xs text-zinc-300 mt-1">
            {team.name} · Serie {team.tier} · Posizione Costruttori #{teamPos} ({team.seasonPoints} pt)
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => onOpenCarTab('DESIGN')}
            className="px-3 py-1.5 rounded-lg bg-zinc-900/90 hover:bg-zinc-800 border border-white/10 text-xs font-medium text-zinc-200 flex items-center gap-1.5 cursor-pointer"
          >
            <CarFront className="w-3.5 h-3.5 text-orange-400" />
            Progetta Componenti
          </button>
          <button
            onClick={() => onNavigate(NavSection.PITCREW)}
            className="px-3 py-1.5 rounded-lg bg-zinc-900/90 hover:bg-zinc-800 border border-white/10 text-xs font-medium text-zinc-200 flex items-center gap-1.5 cursor-pointer"
          >
            <Wrench className="w-3.5 h-3.5 text-sky-400" />
            Pit Crew ({pitMetrics.estStopTime}s)
          </button>
          <button
            onClick={() => setIsPitEditorOpen(true)}
            title="Apri Editor Visuale 3D Corsia Box"
            className="px-3.5 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-500 border border-orange-400/70 text-xs font-bold text-white flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
          >
            🛠️ Editor Box 3D
          </button>
        </div>
      </div>

      {/* Main Dashboard Grid */}
      <div className="flex-1 min-h-0 overflow-y-auto panel-scroll pr-1 grid grid-cols-12 gap-3">
        {/* Next Grand Prix Banner Card */}
        <div className="col-span-12 lg:col-span-7 bg-zinc-950/88 border border-white/10 rounded-2xl p-4 flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-[11px] font-semibold text-orange-400 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5" />
                Prossimo Gran Premio · Round {career.currentRoundIndex + 1} /{' '}
                {career.calendars[team.tier].length}
              </div>
              <h2 className="font-display text-2xl font-bold text-white mt-0.5">
                {circuit.name} ({circuit.country})
              </h2>
              <div className="text-xs text-zinc-400 font-mono-tabular mt-0.5">
                {circuit.laps} giri · {circuit.lengthKm} km ·{' '}
                {circuit.isNight ? 'Gara Notturna' : 'Gara Diurna'}
              </div>
            </div>

            <div className="flex items-start gap-2 shrink-0">
              <button
                onClick={() => onNavigate(NavSection.CALENDAR)}
                className="px-2.5 py-1.5 rounded-xl bg-zinc-900/90 hover:bg-zinc-800 border border-orange-500/40 text-[11px] font-semibold text-orange-300 hover:text-orange-200 flex items-center gap-1 cursor-pointer transition-colors"
              >
                Anteprima GP
                <ArrowRight className="w-3 h-3" />
              </button>
              <div className="bg-zinc-900/90 border border-white/10 rounded-xl px-3 py-2 text-right">
                <div className="text-[10px] text-zinc-400">Countdown</div>
                <div
                  className={`font-display text-2xl font-bold leading-none mt-0.5 ${
                    raceReady ? 'text-orange-400' : 'text-white'
                  }`}
                >
                  {raceReady ? 'PRONTO' : `${daysLeft} gg`}
                </div>
              </div>
            </div>
          </div>

          {/* Circuit Key Stats + Weather */}
          <div className="grid grid-cols-5 gap-2 text-xs">
            {[
              { label: 'Motore', val: `${circuit.keyStats.motore}/5` },
              { label: 'Aerodinamica', val: `${circuit.keyStats.aerodinamica}/5` },
              { label: 'Freni', val: `${circuit.keyStats.freni}/5` },
              { label: 'Usura Gomme', val: `${circuit.keyStats.usuraGomme}/5` },
            ].map((st) => (
              <div
                key={st.label}
                className="bg-zinc-900/75 border border-white/10 rounded-xl px-2.5 py-2"
              >
                <div className="text-[10px] text-zinc-400 truncate">{st.label}</div>
                <div className="text-sm font-bold text-white font-mono-tabular mt-0.5">
                  {st.val}
                </div>
              </div>
            ))}
            <div className="bg-zinc-900/75 border border-white/10 rounded-xl px-2.5 py-2 flex items-center justify-between">
              <div>
                <div className="text-[10px] text-zinc-400">Pioggia</div>
                <div className="text-sm font-bold text-sky-400 font-mono-tabular mt-0.5">
                  {circuit.rainChance}%
                </div>
              </div>
              {circuit.rainChance >= 35 ? (
                <CloudRain className="w-4 h-4 text-sky-400" />
              ) : circuit.isNight ? (
                <Moon className="w-4 h-4 text-indigo-300" />
              ) : (
                <Sun className="w-4 h-4 text-amber-400" />
              )}
            </div>
          </div>

          {/* Drivers Quick Summary */}
          <div className="grid grid-cols-2 gap-2.5 pt-1">
            {[
              { slot: 1 as const, drv: starter1 },
              { slot: 2 as const, drv: starter2 },
            ].map(({ slot, drv }) => (
              <div
                key={drv.id}
                onClick={() => onNavigate(NavSection.DRIVERS)}
                className="bg-zinc-900/70 hover:bg-zinc-900 border border-white/10 rounded-xl p-3 flex items-center justify-between cursor-pointer transition-colors"
              >
                <div className="min-w-0">
                  <div className="text-[10px] text-zinc-400">
                    Auto {slot} · Rating {getCarRatingForSlot(career, slot)}
                  </div>
                  <div className="text-sm font-bold text-white truncate">{drv.name}</div>
                  <div className="text-[11px] font-mono-tabular text-zinc-400">
                    {drv.seasonPoints} pt · Morale {drv.morale}%
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="font-display text-2xl font-bold text-white font-mono-tabular">
                    {getDriverOverall(drv)}
                  </div>
                  <div className="text-[10px] text-zinc-400">/20</div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Right Top: Chairman, Active Work, Budget */}
        <div className="col-span-12 lg:col-span-5 flex flex-col gap-3">
          <div className="bg-zinc-950/88 border border-white/10 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-zinc-300 flex items-center gap-1.5">
                <Target className="w-3.5 h-3.5 text-orange-400" />
                Obiettivo Presidente & Finanze
              </h3>
              <button
                onClick={() => onNavigate(NavSection.TEAM)}
                className="text-[11px] text-orange-400 hover:text-orange-300 flex items-center gap-1 cursor-pointer"
              >
                Dettagli Team <ArrowRight className="w-3 h-3" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2 text-xs font-mono-tabular">
              <div className="bg-zinc-900/75 border border-white/10 rounded-xl p-2.5">
                <div className="text-[10px] text-zinc-400">Target Stagione</div>
                <div className="text-sm font-bold text-white mt-0.5">
                  Top {team.seasonTargetPos}
                </div>
              </div>
              <div className="bg-zinc-900/75 border border-white/10 rounded-xl p-2.5">
                <div className="text-[10px] text-zinc-400">Fiducia Pres.</div>
                <div
                  className={`text-sm font-bold mt-0.5 ${
                    team.chairmanConfidence >= 65
                      ? 'text-emerald-400'
                      : team.chairmanConfidence >= 40
                        ? 'text-amber-400'
                        : 'text-rose-400'
                  }`}
                >
                  {team.chairmanConfidence}%
                </div>
              </div>
              <div className="bg-zinc-900/75 border border-white/10 rounded-xl p-2.5">
                <div className="text-[10px] text-zinc-400">Budget</div>
                <div className="text-sm font-bold text-emerald-400 mt-0.5 truncate">
                  {formatMoney(team.budget)}
                </div>
              </div>
            </div>

            {/* Active Design / Construction */}
            <div className="bg-zinc-900/65 border border-white/10 rounded-xl p-3 space-y-2">
              <div className="text-[11px] font-semibold text-zinc-300 flex items-center justify-between">
                <span>Sviluppo & Lavori HQ</span>
                <button
                  onClick={() => onNavigate(NavSection.HQ)}
                  className="text-zinc-400 hover:text-white flex items-center gap-1 cursor-pointer"
                >
                  <Building2 className="w-3 h-3" /> Sede
                </button>
              </div>
              {career.activeDesignJob ? (
                <div className="text-xs text-zinc-200 flex items-center justify-between">
                  <span>Progetto: {career.activeDesignJob.type} Lv.{career.activeDesignJob.specLevel}</span>
                  <span className="font-mono-tabular text-orange-400">
                    -{career.activeDesignJob.daysLeft}g
                  </span>
                </div>
              ) : (
                <div className="text-xs text-zinc-500">Nessun nuovo componente in progettazione.</div>
              )}
              {activeConstruction.length > 0 ? (
                activeConstruction.map((b) => (
                  <div key={b.id} className="text-xs text-zinc-200 flex items-center justify-between">
                    <span>Ampliamento {b.name} → Lv.{b.level + 1}</span>
                    <span className="font-mono-tabular text-sky-400">-{b.upgradingDaysLeft}g</span>
                  </div>
                ))
              ) : (
                <div className="text-xs text-zinc-500">Nessun edificio in costruzione.</div>
              )}
            </div>
          </div>

          {/* Last Race Summary if available */}
          {career.lastRaceSummary && (
            <div className="bg-zinc-950/88 border border-white/10 rounded-2xl p-3.5 text-xs space-y-1">
              <div className="text-[11px] font-semibold text-zinc-400">
                Ultimo GP: {career.lastRaceSummary.circuitName}
              </div>
              <div className="flex items-center justify-between text-white font-semibold">
                <span>{career.lastRaceSummary.p1Name}</span>
                <span>{career.lastRaceSummary.p2Name}</span>
              </div>
              <div className="text-[11px] text-zinc-400">
                Vincitore: {career.lastRaceSummary.winnerName} · Bilancio:{' '}
                <span className="text-emerald-400 font-mono-tabular">
                  +{formatMoney(career.lastRaceSummary.totalIncome - career.lastRaceSummary.totalExpenses)}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Bottom Left: Recent Inbox */}
        <div className="col-span-12 lg:col-span-7 bg-zinc-950/88 border border-white/10 rounded-2xl p-4 flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-zinc-300 flex items-center gap-1.5">
              <Mail className="w-3.5 h-3.5 text-rose-400" />
              Ultime Comunicazioni Paddock
            </h3>
            <button
              onClick={() => onNavigate(NavSection.INBOX)}
              className="text-[11px] text-orange-400 hover:text-orange-300 cursor-pointer"
            >
              Apri Posta ({career.inbox.filter((m) => !m.read).length} non lette)
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {recentMails.map((m) => (
              <button
                key={m.id}
                onClick={() => onNavigate(NavSection.INBOX)}
                className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                  m.read
                    ? 'bg-zinc-900/55 border-white/5 text-zinc-300'
                    : 'bg-zinc-900/90 border-orange-500/40 text-white'
                }`}
              >
                <div className="flex items-center justify-between text-[10px]">
                  <span className="text-orange-400 font-semibold">{m.category}</span>
                  <span className="text-zinc-500 font-mono-tabular">Giorno {m.day}</span>
                </div>
                <div className="text-xs font-semibold truncate mt-0.5">{m.subject}</div>
                <div className="text-[11px] text-zinc-400 truncate">{m.from}</div>
              </button>
            ))}
          </div>
        </div>

        {/* Bottom Right: Top 5 Constructors */}
        <div className="col-span-12 lg:col-span-5 bg-zinc-950/88 border border-white/10 rounded-2xl p-4 flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-zinc-300 flex items-center gap-1.5">
              <Trophy className="w-3.5 h-3.5 text-amber-400" />
              Classifica Costruttori ({team.tier})
            </h3>
            <button
              onClick={() => onNavigate(NavSection.STANDINGS)}
              className="text-[11px] text-orange-400 hover:text-orange-300 cursor-pointer"
            >
              Classifica Completa
            </button>
          </div>
          <div className="space-y-1.5">
            {tierTeams.slice(0, 5).map((tm, idx) => {
              const isP = tm.id === team.id;
              return (
                <div
                  key={tm.id}
                  className={`px-2.5 py-1.5 rounded-lg flex items-center justify-between text-xs ${
                    isP ? 'bg-orange-500/15 border border-orange-500/40' : 'bg-zinc-900/60'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono-tabular text-zinc-400 w-4">{idx + 1}.</span>
                    <span
                      className="w-2.5 h-3.5 rounded-xs shrink-0"
                      style={{ backgroundColor: tm.livery.primaryColor }}
                    />
                    <span className="font-semibold text-white truncate">{tm.name}</span>
                  </div>
                  <span className="font-mono-tabular font-bold text-white shrink-0">
                    {tm.seasonPoints} pt
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {isPitEditorOpen &&
        createPortal(
          <div className="fixed inset-0 z-50">
            <TrackPitEditorModal
              initialTrackKey={currentGlbTrackKey}
              onClose={() => setIsPitEditorOpen(false)}
            />
          </div>,
          document.body
        )}
    </div>
  );
}
