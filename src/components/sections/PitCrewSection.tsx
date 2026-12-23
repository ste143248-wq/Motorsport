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
  getPitCrewMemberStars,
  getPitCrewRoster,
  getPlayerTeam,
} from '../../utils/careerEngine';
import DriverAvatar from '../DriverAvatar';
import FullscreenSectionShell from '../FullscreenSectionShell';
import StarRating from '../StarRating';

interface PitCrewSectionProps {
  career: CareerState;
  onUpdatePitCrew: (patch: Partial<PitCrewConfig>) => void;
  onSwapPitCrewMember: (memberAId: string, memberBId: string) => void;
  onAutoAssignPitCrew: () => void;
  onClose: () => void;
}

const ROLE_META: Record<PitRoleId, { label: string; short: string }> = {
  JACK_FRONT: { label: 'Cric Anteriore', short: 'Cric Ant.' },
  TIRE_FL: { label: 'Gomma Ant. Sx', short: 'Ant. Sx' },
  TIRE_FR: { label: 'Gomma Ant. Dx', short: 'Ant. Dx' },
  REPAIR_1: { label: 'Riparazioni Sx', short: 'Ripar. Sx' },
  REPAIR_2: { label: 'Riparazioni Dx', short: 'Ripar. Dx' },
  TIRE_RL: { label: 'Gomma Post. Sx', short: 'Post. Sx' },
  TIRE_RR: { label: 'Gomma Post. Dx', short: 'Post. Dx' },
  JACK_REAR: { label: 'Cric Posteriore', short: 'Cric Post.' },
};

export default function PitCrewSection({
  career,
  onUpdatePitCrew,
  onSwapPitCrewMember,
  onAutoAssignPitCrew,
  onClose,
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

  const renderStationCard = (role: PitRoleId) => {
    const member = roster.find((m) => m.role === role);
    const meta = ROLE_META[role];
    const isSelected = Boolean(member && member.id === selectedMemberId);

    return (
      <button
        key={role}
        onClick={() => member && handleMemberClick(member)}
        className={`w-full px-2.5 py-2 rounded-xl border text-left transition-colors cursor-pointer flex items-center gap-2 min-w-0 ${
          isSelected
            ? 'bg-orange-500/25 border-orange-400 text-white'
            : 'bg-zinc-950/90 border-white/15 hover:border-orange-400/70 text-zinc-100'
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
          <div className="flex items-center justify-between gap-1 text-[10px]">
            <span className="text-orange-400 font-bold truncate">{meta.short}</span>
            {member && (
              <span className="font-mono-tabular text-zinc-300 shrink-0">
                {member.speed} / {member.consistency}
              </span>
            )}
          </div>
          <div className="flex items-center justify-between gap-1 mt-0.5">
            <div className="text-[11px] font-bold truncate">{member?.name ?? 'Vuoto'}</div>
            {member && (
              <StarRating rating={getPitCrewMemberStars(member)} size="xs" />
            )}
          </div>
          {member && (
            <div className="flex items-center gap-1.5 mt-1">
              <div className="flex-1 h-1.5 bg-zinc-800 rounded-full overflow-hidden">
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
              <span className="text-[9px] font-mono-tabular text-zinc-400 shrink-0">
                {member.stamina}%
              </span>
            </div>
          )}
        </div>
      </button>
    );
  };

  return (
    <FullscreenSectionShell
      title="Squadra Meccanici Pit Crew"
      icon={Wrench}
      budget={team.budget}
      backgroundImage="/images/garage-hq.webp"
      onClose={onClose}
      headerRightExtra={
        <div className="flex items-center gap-3 font-mono-tabular text-[11px]">
          <span className="flex items-center gap-1 text-sky-300">
            <Clock className="w-3.5 h-3.5" />
            Sosta <strong className="text-white">{metrics.estStopTime}s</strong>
          </span>
          <span
            className={`flex items-center gap-1 ${
              metrics.estErrorPct >= 10 ? 'text-rose-400' : 'text-emerald-400'
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            Errore <strong>{metrics.estErrorPct}%</strong>
          </span>
          <span className="flex items-center gap-1 text-amber-400">
            <Zap className="w-3.5 h-3.5" />
            Stamina <strong>{metrics.avgStamina}%</strong>
          </span>
        </div>
      }
    >
      {/* Strict 2-Column Non-Overlapping Grid */}
      <div className="flex-1 min-h-0 grid grid-cols-12 gap-2 p-2 overflow-hidden">
        {/* LEFT COLUMN (col-span-7): Pit Box Top + Controls Bottom */}
        <div className="col-span-7 flex flex-col gap-2 h-full min-h-0 overflow-hidden">
          {/* Upper Card: Top-Down Car Silhouette with 8 Grid-Spaced Stations (Zero absolute overlap) */}
          <div className="flex-1 min-h-0 bg-zinc-950/90 border border-white/10 rounded-xl p-2 flex flex-col gap-1.5 overflow-hidden">
            <div className="flex items-center justify-between gap-2 shrink-0">
              <div className="text-xs font-bold text-zinc-100 flex items-center gap-1.5">
                <Wrench className="w-3.5 h-3.5 text-orange-400" />
                Piazzola Box · 8 Postazioni Operative
              </div>
              <div className="text-[11px] text-zinc-400 truncate max-w-[300px]">
                {selectedMember
                  ? `Selezionato: ${selectedMember.name} — clicca un altro ruolo`
                  : 'Clicca due meccanici per scambiarli'}
              </div>
            </div>

            <div className="flex-1 min-h-0 bg-zinc-900/75 border border-white/10 rounded-xl p-2.5 grid grid-cols-12 gap-2.5 items-center overflow-hidden">
              {/* Left 3 Stations */}
              <div className="col-span-4 flex flex-col justify-between gap-2 h-full py-1">
                {renderStationCard('TIRE_FL')}
                {renderStationCard('REPAIR_1')}
                {renderStationCard('TIRE_RL')}
              </div>

              {/* Center Column: Front Jack + Top-Down Car SVG + Rear Jack */}
              <div className="col-span-4 flex flex-col items-center justify-between gap-1.5 h-full min-h-0">
                <div className="w-full shrink-0">{renderStationCard('JACK_FRONT')}</div>
                <div className="flex-1 min-h-0 w-full flex items-center justify-center">
                  <svg
                    viewBox="0 0 120 210"
                    className="h-full max-h-[168px] w-auto"
                    preserveAspectRatio="xMidYMid meet"
                  >
                    <rect
                      x="6"
                      y="6"
                      width="108"
                      height="198"
                      rx="10"
                      fill="none"
                      stroke="#f97316"
                      strokeWidth="1.5"
                      strokeDasharray="7 5"
                      opacity="0.4"
                    />
                    <g transform="translate(60, 105)">
                      {/* Front Wing */}
                      <path
                        d="M -38 -88 L 38 -88 L 34 -74 L -34 -74 Z"
                        fill={team.livery.secondaryColor}
                        stroke="#ffffff33"
                        strokeWidth="1"
                      />
                      {/* Front Tires */}
                      <rect x="-36" y="-68" width="14" height="28" rx="4" fill="#18181b" stroke="#52525b" />
                      <rect x="22" y="-68" width="14" height="28" rx="4" fill="#18181b" stroke="#52525b" />
                      {/* Suspension arms */}
                      <line x1="-22" y1="-54" x2="-8" y2="-50" stroke="#71717a" strokeWidth="2.5" />
                      <line x1="22" y1="-54" x2="8" y2="-50" stroke="#71717a" strokeWidth="2.5" />
                      {/* Nose + Monocoque + Sidepods */}
                      <path
                        d="M -8 -82 L 8 -82 L 13 -40 L 25 -22 L 23 44 L 13 70 L -13 70 L -23 44 L -25 -22 L -13 -40 Z"
                        fill={team.livery.primaryColor}
                        stroke="#ffffff40"
                        strokeWidth="1.2"
                      />
                      {/* Cockpit & Halo */}
                      <ellipse cx="0" cy="-12" rx="7.5" ry="15" fill="#09090b" />
                      <circle cx="0" cy="-8" r="5.5" fill={team.livery.accentColor} />
                      {/* Rear Tires */}
                      <rect x="-38" y="38" width="16" height="32" rx="4" fill="#18181b" stroke="#52525b" />
                      <rect x="22" y="38" width="16" height="32" rx="4" fill="#18181b" stroke="#52525b" />
                      {/* Rear Wing */}
                      <rect
                        x="-32"
                        y="75"
                        width="64"
                        height="14"
                        rx="3"
                        fill={team.livery.secondaryColor}
                        stroke="#ffffff33"
                        strokeWidth="1"
                      />
                    </g>
                  </svg>
                </div>
                <div className="w-full shrink-0">{renderStationCard('JACK_REAR')}</div>
              </div>

              {/* Right 3 Stations */}
              <div className="col-span-4 flex flex-col justify-between gap-2 h-full py-1">
                {renderStationCard('TIRE_FR')}
                {renderStationCard('REPAIR_2')}
                {renderStationCard('TIRE_RR')}
              </div>
            </div>
          </div>

          {/* Lower Card (Clearly Separated Below Pit Box): Strategy & Weekly Training */}
          <div className="shrink-0 bg-zinc-950/90 border border-white/10 rounded-xl p-3 grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <div className="text-[11px] font-bold text-zinc-200">
                Approccio Pit Stop in Gara
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'PRUDENTE', label: 'Prudente' },
                    { id: 'BILANCIATO', label: 'Equilibrato' },
                    { id: 'AGGRESSIVO', label: 'Aggressivo' },
                  ] as const
                ).map((mode) => (
                  <button
                    key={mode.id}
                    onClick={() => onUpdatePitCrew({ strategyMode: mode.id })}
                    className={`py-2 px-1.5 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                      career.pitCrew.strategyMode === mode.id
                        ? 'bg-orange-500 border-orange-400 text-zinc-950'
                        : 'bg-zinc-900 border-white/10 text-zinc-300 hover:bg-zinc-800'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-bold text-zinc-200">
                Allenamento Settimanale
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'VELOCITA', label: 'Velocità' },
                    { id: 'AFFIDABILITA', label: 'Precisione' },
                    { id: 'RIPOSO', label: 'Recupero Stamina' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    onClick={() => onUpdatePitCrew({ trainingFocus: f.id })}
                    className={`py-2 px-1.5 rounded-lg text-[10px] font-semibold border transition-colors cursor-pointer leading-tight ${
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

        {/* RIGHT COLUMN (col-span-5): Header with ⚡ ASSEGNA AUTO + Scrollable 10 Mechanics List */}
        <div className="col-span-5 flex flex-col bg-slate-900/80 border border-white/10 rounded-xl p-3 h-full min-h-0 overflow-hidden">
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-white/10 shrink-0">
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-white flex items-center gap-1.5 truncate">
                <Users className="w-4 h-4 text-orange-400 shrink-0" />
                Meccanici & Riserve ({roster.length})
              </h2>
              <p className="text-[10px] text-zinc-400 truncate">
                Scambio manuale a 2 clic tra ruoli e riserve
              </p>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {selectedMember && (
                <button
                  onClick={() => setSelectedMemberId(null)}
                  className="px-2 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-[10px] font-semibold text-zinc-200 cursor-pointer"
                >
                  Annulla
                </button>
              )}
              <button
                onClick={() => {
                  setSelectedMemberId(null);
                  onAutoAssignPitCrew();
                }}
                className="px-2.5 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-zinc-950 text-[11px] font-extrabold tracking-wide flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
              >
                <Zap className="w-3.5 h-3.5 fill-current" />
                ASSEGNA AUTO
              </button>
            </div>
          </div>

          <div className="flex-1 min-h-0 panel-scroll overflow-y-auto pt-2 space-y-1.5 pr-1">
            {roster.map((m) => {
              const isSelected = m.id === selectedMemberId;
              const isReserve = m.role === 'RESERVE';
              const roleMeta = m.role === 'RESERVE' ? null : ROLE_META[m.role];

              return (
                <button
                  key={m.id}
                  onClick={() => handleMemberClick(m)}
                  className={`w-full p-2.5 rounded-xl border text-left transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                    isSelected
                      ? 'bg-orange-500/20 border-orange-400 text-white'
                      : isReserve
                        ? 'bg-zinc-950/60 border-white/10 hover:border-white/25 text-zinc-200'
                        : 'bg-zinc-950/90 border-white/10 hover:border-orange-400/50 text-white'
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
                          className={`text-[10px] font-semibold shrink-0 ${
                            isReserve ? 'text-sky-400' : 'text-orange-400'
                          }`}
                        >
                          {isReserve ? 'Riserva' : roleMeta?.short ?? m.specialty}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 mt-0.5">
                        <StarRating rating={getPitCrewMemberStars(m)} size="xs" showValue />
                        <span className="text-[10px] font-mono-tabular text-zinc-400 truncate">
                          {m.specialty} · Stamina{' '}
                          <span
                            className={
                              m.stamina >= 65
                                ? 'text-emerald-400 font-semibold'
                                : m.stamina >= 45
                                  ? 'text-amber-400 font-semibold'
                                  : 'text-rose-400 font-semibold'
                            }
                          >
                            {m.stamina}%
                          </span>
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0 font-mono-tabular text-xs">
                    <div className="text-right">
                      <div className="text-[9px] text-zinc-400">Vel / Prec</div>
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
    </FullscreenSectionShell>
  );
}
