import { useState } from 'react';
import {
  ArrowLeftRight,
  Clock,
  ShieldAlert,
  Users,
  Wrench,
  Zap,
} from 'lucide-react';
import {
  CareerState,
  PitCrewConfig,
  PitCrewMember,
  PitRoleId,
} from '../../types/game';
import {
  calculatePitStopMetrics,
  getPitCrewRoster,
  getPlayerTeam,
} from '../../utils/careerEngine';
import DriverAvatar from '../DriverAvatar';

interface PitCrewSectionProps {
  career: CareerState;
  onUpdatePitCrew: (patch: Partial<PitCrewConfig>) => void;
  onSwapPitCrewMember: (memberAId: string, memberBId: string) => void;
}

const PIT_POSITIONS: Array<{
  role: PitRoleId;
  label: string;
  short: string;
  xPct: number;
  yPct: number;
}> = [
  { role: 'JACK_FRONT', label: 'Cric Anteriore', short: 'Cric Ant.', xPct: 50, yPct: 10 },
  { role: 'TIRE_FL', label: 'Gomma Ant. Sx', short: 'Ant. Sx', xPct: 16, yPct: 28 },
  { role: 'TIRE_FR', label: 'Gomma Ant. Dx', short: 'Ant. Dx', xPct: 84, yPct: 28 },
  { role: 'REPAIR_1', label: 'Riparazioni Sx', short: 'Ripar. Sx', xPct: 16, yPct: 50 },
  { role: 'REPAIR_2', label: 'Riparazioni Dx', short: 'Ripar. Dx', xPct: 84, yPct: 50 },
  { role: 'TIRE_RL', label: 'Gomma Post. Sx', short: 'Post. Sx', xPct: 16, yPct: 72 },
  { role: 'TIRE_RR', label: 'Gomma Post. Dx', short: 'Post. Dx', xPct: 84, yPct: 72 },
  { role: 'JACK_REAR', label: 'Cric Posteriore', short: 'Cric Post.', xPct: 50, yPct: 90 },
];

export default function PitCrewSection({
  career,
  onUpdatePitCrew,
  onSwapPitCrewMember,
}: PitCrewSectionProps) {
  const team = getPlayerTeam(career);
  const roster = getPitCrewRoster(career);
  const metrics = calculatePitStopMetrics(career);
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);

  const selectedMember = roster.find((m) => m.id === selectedMemberId) ?? null;

  const handleMemberClick = (clicked: PitCrewMember) => {
    if (!selectedMemberId) {
      setSelectedMemberId(clicked.id);
      return;
    }
    if (selectedMemberId === clicked.id) {
      setSelectedMemberId(null);
      return;
    }
    onSwapPitCrewMember(selectedMemberId, clicked.id);
    setSelectedMemberId(null);
  };

  return (
    <div className="w-full h-full flex flex-col gap-3 p-3.5 lg:p-5 overflow-hidden">
      {/* Header + Summary Metrics */}
      <div className="flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div>
          <h1 className="font-display text-2xl lg:text-3xl font-bold text-white leading-none">
            Squadra Meccanici Pit Crew
          </h1>
          <p className="text-xs text-zinc-300 mt-1">
            Assegna gli 8 ruoli attorno alla piazzola box, gestisci la fatica e riduci i tempi di sosta.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="bg-zinc-950/90 border border-white/10 rounded-xl px-3.5 py-1.5 flex items-center gap-2">
            <Clock className="w-4 h-4 text-sky-400" />
            <div>
              <div className="text-[10px] text-zinc-400 leading-none">Sosta Stimata</div>
              <div className="font-display text-xl font-bold text-white font-mono-tabular leading-tight">
                {metrics.estStopTime}s
              </div>
            </div>
          </div>
          <div className="bg-zinc-950/90 border border-white/10 rounded-xl px-3.5 py-1.5 flex items-center gap-2">
            <ShieldAlert
              className={`w-4 h-4 ${
                metrics.estErrorPct >= 10 ? 'text-rose-400' : 'text-emerald-400'
              }`}
            />
            <div>
              <div className="text-[10px] text-zinc-400 leading-none">Rischio Errore</div>
              <div
                className={`font-display text-xl font-bold font-mono-tabular leading-tight ${
                  metrics.estErrorPct >= 10 ? 'text-rose-400' : 'text-emerald-400'
                }`}
              >
                {metrics.estErrorPct}%
              </div>
            </div>
          </div>
          <div className="bg-zinc-950/90 border border-white/10 rounded-xl px-3.5 py-1.5 flex items-center gap-2">
            <Zap className="w-4 h-4 text-amber-400" />
            <div>
              <div className="text-[10px] text-zinc-400 leading-none">Stamina Media</div>
              <div className="font-display text-xl font-bold text-amber-400 font-mono-tabular leading-tight">
                {metrics.avgStamina}%
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Main Split View */}
      <div className="flex-1 min-h-0 grid grid-cols-12 gap-3">
        {/* Left/Center: Top-Down SVG Pit Box Schematic + Controls */}
        <div className="col-span-12 lg:col-span-7 flex flex-col gap-3 min-h-0 overflow-y-auto panel-scroll pr-1">
          <div className="bg-zinc-950/88 border border-white/10 rounded-2xl p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <div className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
                <Wrench className="w-3.5 h-3.5 text-orange-400" />
                Piazzola Box · 8 Postazioni Operative
              </div>
              <div className="text-[11px] text-zinc-400">
                {selectedMember
                  ? `Selezionato: ${selectedMember.name} — clicca un altro meccanico per scambiare`
                  : 'Clicca un ruolo o una riserva per sostituire'}
              </div>
            </div>

            {/* Interactive Top-Down Pit Box Schematic */}
            <div className="relative w-full h-[300px] sm:h-[320px] bg-zinc-900/80 border border-white/10 rounded-xl overflow-hidden">
              {/* Asphalt pit lane lines */}
              <svg
                viewBox="0 0 600 320"
                className="absolute inset-0 w-full h-full pointer-events-none"
                preserveAspectRatio="xMidYMid meet"
              >
                {/* Pit box boundary */}
                <rect
                  x="195"
                  y="32"
                  width="210"
                  height="256"
                  rx="12"
                  fill="none"
                  stroke="#f97316"
                  strokeWidth="2"
                  strokeDasharray="10 6"
                  opacity="0.45"
                />
                {/* Top-down Formula Car Silhouette */}
                <g transform="translate(300, 160)">
                  {/* Front Wing */}
                  <path
                    d="M -42 -96 L 42 -96 L 38 -82 L -38 -82 Z"
                    fill={team.livery.secondaryColor}
                    stroke="#ffffff33"
                    strokeWidth="1"
                  />
                  {/* Front Tires */}
                  <rect x="-40" y="-74" width="16" height="30" rx="4" fill="#18181b" stroke="#52525b" />
                  <rect x="24" y="-74" width="16" height="30" rx="4" fill="#18181b" stroke="#52525b" />
                  {/* Suspension arms */}
                  <line x1="-24" y1="-60" x2="-8" y2="-56" stroke="#71717a" strokeWidth="2.5" />
                  <line x1="24" y1="-60" x2="8" y2="-56" stroke="#71717a" strokeWidth="2.5" />
                  {/* Nose + Monocoque + Sidepods */}
                  <path
                    d="M -9 -90 L 9 -90 L 14 -45 L 28 -25 L 26 48 L 14 78 L -14 78 L -26 48 L -28 -25 L -14 -45 Z"
                    fill={team.livery.primaryColor}
                    stroke="#ffffff40"
                    strokeWidth="1.2"
                  />
                  {/* Cockpit & Halo */}
                  <ellipse cx="0" cy="-14" rx="8" ry="16" fill="#09090b" />
                  <circle cx="0" cy="-10" r="6" fill={team.livery.accentColor} />
                  {/* Rear Tires */}
                  <rect x="-42" y="42" width="18" height="34" rx="4" fill="#18181b" stroke="#52525b" />
                  <rect x="24" y="42" width="18" height="34" rx="4" fill="#18181b" stroke="#52525b" />
                  {/* Rear Wing */}
                  <rect
                    x="-34"
                    y="82"
                    width="68"
                    height="15"
                    rx="3"
                    fill={team.livery.secondaryColor}
                    stroke="#ffffff33"
                    strokeWidth="1"
                  />
                </g>
              </svg>

              {/* 8 Clickable Pit Crew Nodes */}
              {PIT_POSITIONS.map((pos) => {
                const member = roster.find((m) => m.role === pos.role);
                const isSelected = Boolean(member && member.id === selectedMemberId);

                return (
                  <button
                    key={pos.role}
                    onClick={() => member && handleMemberClick(member)}
                    style={{
                      left: `${pos.xPct}%`,
                      top: `${pos.yPct}%`,
                      transform: 'translate(-50%, -50%)',
                    }}
                    className={`absolute w-[142px] sm:w-[156px] px-2 py-1.5 rounded-xl border text-left transition-colors cursor-pointer flex items-center gap-2 ${
                      isSelected
                        ? 'bg-orange-500/25 border-orange-400 text-white'
                        : 'bg-zinc-950/92 border-white/15 hover:border-orange-400/70 text-zinc-100'
                    }`}
                  >
                    {member && (
                      <DriverAvatar
                        variant="MECHANIC"
                        name={member.name}
                        primaryColor={team.livery.primaryColor}
                        secondaryColor={team.livery.secondaryColor}
                        accentColor={team.livery.accentColor}
                        size="xs"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between text-[9px]">
                        <span className="text-orange-400 font-semibold truncate">{pos.short}</span>
                        {member && (
                          <span className="font-mono-tabular text-zinc-300">
                            V{member.speed}·P{member.consistency}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] font-bold truncate">
                        {member?.name ?? 'Vuoto'}
                      </div>
                      {member && (
                        <div className="w-full h-1 bg-zinc-800 rounded-full mt-1 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              member.stamina >= 65
                                ? 'bg-emerald-500'
                                : member.stamina >= 45
                                  ? 'bg-amber-500'
                                  : 'bg-rose-500'
                            }`}
                            style={{ width: `${member.stamina}%` }}
                          />
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Strategy & Weekly Training Controls */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="bg-zinc-950/88 border border-white/10 rounded-2xl p-3.5 space-y-2">
              <div className="text-xs font-semibold text-zinc-200">Approccio in Gara</div>
              <div className="grid grid-cols-3 gap-1.5">
                {(['PRUDENTE', 'BILANCIATO', 'AGGRESSIVO'] as const).map((mode) => (
                  <button
                    key={mode}
                    onClick={() => onUpdatePitCrew({ strategyMode: mode })}
                    className={`py-2 px-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                      career.pitCrew.strategyMode === mode
                        ? 'bg-orange-500 border-orange-400 text-zinc-950'
                        : 'bg-zinc-900 border-white/10 text-zinc-300 hover:bg-zinc-800'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
            </div>

            <div className="bg-zinc-950/88 border border-white/10 rounded-2xl p-3.5 space-y-2">
              <div className="text-xs font-semibold text-zinc-200">Allenamento Settimanale</div>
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
                    className={`py-2 px-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                      career.pitCrew.trainingFocus === f.id
                        ? 'bg-emerald-500 border-emerald-400 text-zinc-950'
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

        {/* Right: Interchangeable Mechanics Roster + Reserves */}
        <div className="col-span-12 lg:col-span-5 bg-zinc-950/88 border border-white/10 rounded-2xl p-4 flex flex-col min-h-0">
          <div className="flex items-center justify-between pb-2.5 border-b border-white/10 shrink-0">
            <div>
              <h2 className="text-sm font-bold text-white flex items-center gap-1.5">
                <Users className="w-4 h-4 text-orange-400" />
                Meccanici & Riserve ({roster.length})
              </h2>
              <p className="text-[11px] text-zinc-400">
                Seleziona un meccanico e poi un secondo ruolo per scambiarli istantaneamente.
              </p>
            </div>
            {selectedMember && (
              <button
                onClick={() => setSelectedMemberId(null)}
                className="text-[11px] text-orange-400 hover:text-orange-300 cursor-pointer shrink-0"
              >
                Annulla
              </button>
            )}
          </div>

          <div className="flex-1 min-h-0 panel-scroll overflow-y-auto pt-2.5 space-y-2 pr-1">
            {roster.map((m) => {
              const isSelected = m.id === selectedMemberId;
              const isReserve = m.role === 'RESERVE';
              const rolePos = PIT_POSITIONS.find((p) => p.role === m.role);

              return (
                <button
                  key={m.id}
                  onClick={() => handleMemberClick(m)}
                  className={`w-full p-3 rounded-xl border text-left transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                    isSelected
                      ? 'bg-orange-500/20 border-orange-400 text-white'
                      : isReserve
                        ? 'bg-zinc-900/50 border-white/10 hover:border-white/25 text-zinc-200'
                        : 'bg-zinc-900/85 border-white/10 hover:border-orange-400/50 text-white'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <DriverAvatar
                      variant="MECHANIC"
                      name={m.name}
                      primaryColor={team.livery.primaryColor}
                      secondaryColor={team.livery.secondaryColor}
                      accentColor={team.livery.accentColor}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold truncate">{m.name}</span>
                        <span
                          className={`text-[10px] font-semibold ${
                            isReserve ? 'text-sky-400' : 'text-orange-400'
                          }`}
                        >
                          {isReserve ? 'Riserva' : rolePos?.short ?? m.specialty}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono-tabular text-zinc-400 mt-0.5">
                        Specialità: {m.specialty} · Stamina{' '}
                        <span
                          className={
                            m.stamina >= 65
                              ? 'text-emerald-400'
                              : m.stamina >= 45
                                ? 'text-amber-400'
                                : 'text-rose-400'
                          }
                        >
                          {m.stamina}%
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0 font-mono-tabular text-xs">
                    <div className="text-right">
                      <div className="text-[10px] text-zinc-400">Vel / Prec</div>
                      <div className="font-bold text-white">
                        {m.speed} / {m.consistency}
                      </div>
                    </div>
                    <ArrowLeftRight
                      className={`w-4 h-4 ${isSelected ? 'text-orange-400' : 'text-zinc-500'}`}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
