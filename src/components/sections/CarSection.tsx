import { useState } from 'react';
import {
  AlertTriangle,
  Check,
  Hammer,
  Palette,
  Settings2,
  ShieldAlert,
  Sparkles,
  Wrench,
} from 'lucide-react';
import {
  CarPart,
  CareerState,
  LiveryConfig,
  LiveryPattern,
  PartType,
  TireCompound,
} from '../../types/game';
import {
  CarRadarStats,
  formatMoney,
  getBuildingLevel,
  getCarRadarStats,
  getCarRatingForSlot,
  getMaxMechanicSlots,
  getPartLabel,
  getPlayerDrivers,
  getPlayerTeam,
  getUsedMechanicSlots,
  isGmaRuleActive,
} from '../../utils/careerEngine';
import CarShowroom3D from '../three/CarShowroom3D';

export type CarSubTab = 'DESIGN' | 'FIT' | 'FACTORY' | 'SHOWROOM';

interface CarSectionProps {
  career: CareerState;
  activeTab: CarSubTab;
  onChangeTab: (tab: CarSubTab) => void;
  onUpdateLivery: (livery: LiveryConfig) => void;
  onStartDesign: (
    type: PartType,
    specLevel: 1 | 2 | 3 | 4 | 5,
    cost: number,
    days: number,
    perfGain: number,
    relPenalty: number,
    isIllegal: boolean
  ) => void;
  onAssignMechanics: (partId: string, target: 'PERFORMANCE' | 'RELIABILITY', delta: number) => void;
  onEquipPart: (partId: string, slot: 1 | 2) => void;
}

const DESIGN_LEVELS: Array<{
  level: 1 | 2 | 3 | 4 | 5;
  title: string;
  perfGain: number;
  relDelta: number;
  cost: number;
  days: number;
  isIllegal: boolean;
  risk: number;
  reqDesignCenter: number;
}> = [
  { level: 1, title: 'Base Affidabile', perfGain: 26, relDelta: 8, cost: 350000, days: 5, isIllegal: false, risk: 0, reqDesignCenter: 1 },
  { level: 2, title: 'Sviluppo Standard', perfGain: 48, relDelta: 0, cost: 680000, days: 7, isIllegal: false, risk: 0, reqDesignCenter: 1 },
  { level: 3, title: 'Specifica Aggressiva', perfGain: 74, relDelta: -10, cost: 1150000, days: 9, isIllegal: false, risk: 0, reqDesignCenter: 2 },
  { level: 4, title: 'Prototipo Rischioso', perfGain: 102, relDelta: -20, cost: 1650000, days: 11, isIllegal: false, risk: 0, reqDesignCenter: 3 },
  { level: 5, title: 'Specifica Illegale (+130)', perfGain: 130, relDelta: -25, cost: 2200000, days: 12, isIllegal: true, risk: 38, reqDesignCenter: 2 },
];

const PATTERNS: Array<{ id: LiveryPattern; label: string }> = [
  { id: LiveryPattern.STRIPES, label: 'Strisce Racing' },
  { id: LiveryPattern.DIAGONAL, label: 'Bicolore Diagonale' },
  { id: LiveryPattern.ARROW, label: 'Freccia Laterale' },
  { id: LiveryPattern.CHEVRON, label: 'Scacchiera Aero' },
  { id: LiveryPattern.CARBON_FADE, label: 'Gradiente Carbonio' },
];

function PartTechnicalSvg({ type, active }: { type: PartType; active: boolean }) {
  const stroke = active ? '#fb923c' : '#a1a1aa';
  const accent = active ? '#f97316' : '#52525b';
  switch (type) {
    case PartType.MOTORE:
      return (
        <svg viewBox="0 0 64 42" className="w-12 h-8 shrink-0">
          <rect x="14" y="10" width="36" height="22" rx="4" fill="#18181b" stroke={stroke} strokeWidth="2" />
          <path d="M18 10 L22 4 L42 4 L46 10" fill="none" stroke={accent} strokeWidth="2" />
          <circle cx="24" cy="21" r="4" fill="none" stroke={stroke} strokeWidth="1.8" />
          <circle cx="34" cy="21" r="4" fill="none" stroke={stroke} strokeWidth="1.8" />
          <path d="M44 16 L54 12 M44 26 L54 30" stroke={accent} strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case PartType.CAMBIO:
      return (
        <svg viewBox="0 0 64 42" className="w-12 h-8 shrink-0">
          <circle cx="23" cy="21" r="10" fill="#18181b" stroke={stroke} strokeWidth="2" />
          <circle cx="42" cy="21" r="7" fill="#18181b" stroke={accent} strokeWidth="2" />
          <circle cx="23" cy="21" r="3" fill={accent} />
          <circle cx="42" cy="21" r="2.5" fill={stroke} />
          <path d="M11 21 L13 21 M33 21 L35 21 M49 21 L54 21" stroke={stroke} strokeWidth="2" />
        </svg>
      );
    case PartType.FRENI:
      return (
        <svg viewBox="0 0 64 42" className="w-12 h-8 shrink-0">
          <circle cx="32" cy="21" r="14" fill="#18181b" stroke={stroke} strokeWidth="2.2" />
          <circle cx="32" cy="21" r="7" fill="none" stroke="#52525b" strokeWidth="1.5" strokeDasharray="3 2" />
          <path d="M40 9 A14 14 0 0 1 46 25 L39 23 A7 7 0 0 0 36 15 Z" fill={accent} />
        </svg>
      );
    case PartType.SOSPENSIONI:
      return (
        <svg viewBox="0 0 64 42" className="w-12 h-8 shrink-0">
          <path d="M12 10 L32 21 L12 32" fill="none" stroke={stroke} strokeWidth="2.2" strokeLinejoin="round" />
          <path d="M52 10 L32 21 L52 32" fill="none" stroke={stroke} strokeWidth="2.2" strokeLinejoin="round" />
          <line x1="25" y1="8" x2="39" y2="34" stroke={accent} strokeWidth="3" strokeLinecap="round" />
        </svg>
      );
    case PartType.ALETTONE_ANT:
      return (
        <svg viewBox="0 0 64 42" className="w-12 h-8 shrink-0">
          <path d="M8 14 L56 14 L52 24 L12 24 Z" fill="#18181b" stroke={stroke} strokeWidth="2" />
          <path d="M14 27 L50 27 L47 33 L17 33 Z" fill="none" stroke={accent} strokeWidth="2" />
          <line x1="8" y1="10" x2="8" y2="32" stroke={accent} strokeWidth="2.5" />
          <line x1="56" y1="10" x2="56" y2="32" stroke={accent} strokeWidth="2.5" />
        </svg>
      );
    case PartType.ALETTONE_POST:
      return (
        <svg viewBox="0 0 64 42" className="w-12 h-8 shrink-0">
          <rect x="12" y="8" width="40" height="8" rx="2" fill={accent} />
          <rect x="12" y="18" width="40" height="7" rx="2" fill="#18181b" stroke={stroke} strokeWidth="1.8" />
          <line x1="12" y1="7" x2="12" y2="35" stroke={stroke} strokeWidth="2.2" />
          <line x1="52" y1="7" x2="52" y2="35" stroke={stroke} strokeWidth="2.2" />
          <line x1="26" y1="25" x2="26" y2="35" stroke={stroke} strokeWidth="2" />
          <line x1="38" y1="25" x2="38" y2="35" stroke={stroke} strokeWidth="2" />
        </svg>
      );
  }
}

function HexRadarSvg({
  stats1,
  stats2,
  color1,
  color2,
  label1,
  label2,
}: {
  stats1: CarRadarStats;
  stats2: CarRadarStats;
  color1: string;
  color2: string;
  label1: string;
  label2: string;
}) {
  const axes: Array<{ key: keyof CarRadarStats; label: string; angleDeg: number }> = [
    { key: 'velMax', label: 'Vel. Max', angleDeg: -90 },
    { key: 'accelerazione', label: 'Accel.', angleDeg: -30 },
    { key: 'frenata', label: 'Frenata', angleDeg: 30 },
    { key: 'curveLente', label: 'C. Lente', angleDeg: 90 },
    { key: 'curveMedie', label: 'C. Medie', angleDeg: 150 },
    { key: 'curveVeloci', label: 'C. Veloci', angleDeg: 210 },
  ];

  const cx = 120;
  const cy = 105;
  const maxR = 68;

  const toPt = (angleDeg: number, normVal: number) => {
    const rad = (angleDeg * Math.PI) / 180;
    const r = (normVal / 100) * maxR;
    return `${(cx + Math.cos(rad) * r).toFixed(1)},${(cy + Math.sin(rad) * r).toFixed(1)}`;
  };

  const polyPoints = (stats: CarRadarStats) =>
    axes.map((ax) => toPt(ax.angleDeg, stats[ax.key])).join(' ');

  return (
    <div className="flex flex-col items-center">
      <svg viewBox="0 0 240 212" className="w-full max-w-[235px] h-auto">
        {[35, 65, 100].map((ring) => (
          <polygon
            key={ring}
            points={axes.map((ax) => toPt(ax.angleDeg, ring)).join(' ')}
            fill="none"
            stroke="#ffffff1a"
            strokeWidth="1"
          />
        ))}
        {axes.map((ax) => {
          const end = toPt(ax.angleDeg, 100);
          const [ex, ey] = end.split(',').map(Number);
          const rad = (ax.angleDeg * Math.PI) / 180;
          const lx = cx + Math.cos(rad) * (maxR + 20);
          const ly = cy + Math.sin(rad) * (maxR + 15);
          return (
            <g key={ax.key}>
              <line x1={cx} y1={cy} x2={ex} y2={ey} stroke="#ffffff1c" strokeWidth="1" />
              <text
                x={lx}
                y={ly}
                textAnchor="middle"
                dominantBaseline="middle"
                fill="#a1a1aa"
                fontSize="8.5"
                fontWeight="600"
              >
                {ax.label}
              </text>
            </g>
          );
        })}

        <polygon
          points={polyPoints(stats2)}
          fill={`${color2}28`}
          stroke={color2}
          strokeWidth="1.6"
        />
        <polygon
          points={polyPoints(stats1)}
          fill={`${color1}3a`}
          stroke={color1}
          strokeWidth="2"
        />
      </svg>
      <div className="flex items-center gap-4 text-[10px] text-zinc-300 -mt-1">
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: color1 }} />
          Auto 1 ({label1})
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: color2 }} />
          Auto 2 ({label2})
        </span>
      </div>
    </div>
  );
}

export default function CarSection({
  career,
  activeTab,
  onChangeTab,
  onUpdateLivery,
  onStartDesign,
  onAssignMechanics,
  onEquipPart,
}: CarSectionProps) {
  const team = getPlayerTeam(career);
  const { starter1, starter2 } = getPlayerDrivers(career);
  const [camPreset, setCamPreset] = useState<'THREE_QUARTER' | 'FRONT' | 'SIDE' | 'TOP'>('THREE_QUARTER');
  const [previewCompound, setPreviewCompound] = useState<TireCompound>(TireCompound.SOFT);

  const [designPartType, setDesignPartType] = useState<PartType>(PartType.MOTORE);
  const [designSpec, setDesignSpec] = useState<1 | 2 | 3 | 4 | 5>(2);
  const [fitTypeFilter, setFitTypeFilter] = useState<PartType>(PartType.MOTORE);

  const designCenterLv = getBuildingLevel(career, 'centroDesign');
  const windTunnelLv = getBuildingLevel(career, 'galleriaVento');
  const telemetryLv = getBuildingLevel(career, 'centroTelemetria');
  const testTrackLv = getBuildingLevel(career, 'pistaTest');
  const maxMechs = getMaxMechanicSlots(career);
  const usedMechs = getUsedMechanicSlots(career.parts);

  const gmaCostDiscount = isGmaRuleActive(career, 'DESIGN_COST_CAP') ? 0.85 : 1;
  const chiefEng = career.staff.find(
    (s) => s.teamId === career.playerTeamId && s.role === 'CHIEF_ENGINEER'
  );
  const chiefDaysBonus = chiefEng && chiefEng.skillDesign >= 12 ? Math.floor((chiefEng.skillDesign - 10) / 3) : 0;

  const selectedLevelObj = DESIGN_LEVELS.find((l) => l.level === designSpec) ?? DESIGN_LEVELS[0];
  const buildingBonus =
    designPartType === PartType.ALETTONE_ANT || designPartType === PartType.ALETTONE_POST
      ? (windTunnelLv - 1) * 12
      : designPartType === PartType.MOTORE || designPartType === PartType.CAMBIO
        ? (telemetryLv - 1) * 12
        : (testTrackLv - 1) * 10;

  const finalDesignCost = Math.round(selectedLevelObj.cost * gmaCostDiscount);
  const finalDesignDays = Math.max(2, selectedLevelObj.days - (designCenterLv - 1) - chiefDaysBonus);
  const finalPerfGain = selectedLevelObj.perfGain + buildingBonus;

  const partTypes = Object.values(PartType);
  const tierTeams = career.teams.filter((t) => t.tier === team.tier);

  const getPartBenchmark = (pt: PartType) => {
    const playerBest = Math.max(
      ...career.parts.filter((p) => p.type === pt).map((p) => p.performance),
      350
    );
    const aiVals = tierTeams.map((t) =>
      t.id === team.id ? playerBest : Math.round((t.carBaseStats[pt] ?? 65) * 10)
    );
    const tierMax = Math.max(...aiVals, playerBest);
    const tierAvg = Math.round(aiVals.reduce((s, v) => s + v, 0) / Math.max(1, aiVals.length));
    return { playerBest, tierAvg, tierMax };
  };

  const radar1 = getCarRadarStats(career, 1);
  const radar2 = getCarRadarStats(career, 2);

  return (
    <div className="w-full h-full flex flex-col gap-3 p-3.5 lg:p-5 overflow-hidden">
      {/* Top Header + MM PC Sub-tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div>
          <h1 className="font-display text-2xl lg:text-3xl font-bold text-white leading-none">
            Monoposto & Sviluppo Componenti
          </h1>
          <p className="text-xs text-zinc-300 mt-1">
            Auto 1 ({starter1.shortName}): {getCarRatingForSlot(career, 1)} · Auto 2 ({starter2.shortName}):{' '}
            {getCarRatingForSlot(career, 2)} · Meccanici Fabbrica {usedMechs}/{maxMechs}
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-zinc-950/92 border border-white/10 rounded-xl overflow-x-auto no-scrollbar">
          {[
            { id: 'DESIGN' as const, label: 'Progetta Componenti', icon: Sparkles },
            { id: 'FIT' as const, label: 'Monta Componenti', icon: Settings2 },
            { id: 'FACTORY' as const, label: 'Migliora Componenti', icon: Hammer },
            { id: 'SHOWROOM' as const, label: 'Editor Livrea 3D', icon: Palette },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => onChangeTab(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                  active ? 'bg-orange-500 text-zinc-950 font-semibold' : 'text-zinc-300 hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: PROGETTA COMPONENTI (Top Comparative Chart + 6 Side-by-Side SVG Cards + 5 Risk Tiers) */}
      {activeTab === 'DESIGN' && (
        <div className="flex-1 min-h-0 overflow-y-auto panel-scroll pr-1 flex flex-col gap-3">
          {/* Top Comparative Performance Chart */}
          <div className="bg-zinc-950/88 border border-white/10 rounded-2xl p-3.5 shrink-0">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-zinc-200">
                Confronto Prestazioni vs Griglia {team.tier}
              </span>
              <span className="text-[11px] text-zinc-400">
                Linea bianca = Media Griglia · Barra Arancio = Tua Migliore Specifica
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
              {partTypes.map((pt) => {
                const { playerBest, tierAvg, tierMax } = getPartBenchmark(pt);
                const pct = Math.min(100, Math.round((playerBest / Math.max(1000, tierMax + 40)) * 100));
                const avgPct = Math.min(100, Math.round((tierAvg / Math.max(1000, tierMax + 40)) * 100));
                return (
                  <div key={pt} className="bg-zinc-900/70 border border-white/10 rounded-xl p-2">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="text-zinc-300 truncate">{getPartLabel(pt)}</span>
                      <span className="font-mono-tabular font-bold text-white">{playerBest}</span>
                    </div>
                    <div className="relative w-full h-2 bg-zinc-800 rounded-full mt-1.5 overflow-hidden">
                      <div className="h-full bg-orange-500 rounded-full" style={{ width: `${pct}%` }} />
                      <div
                        className="absolute top-0 bottom-0 w-0.5 bg-white/85"
                        style={{ left: `${avgPct}%` }}
                      />
                    </div>
                    <div className="text-[9px] text-zinc-500 font-mono-tabular mt-1">
                      Media {tierAvg} · Top {tierMax}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 6 Side-by-Side Component Selector Cards with Technical SVGs */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 shrink-0">
            {partTypes.map((pt) => {
              const bestCurrent = Math.max(
                ...career.parts.filter((p) => p.type === pt).map((p) => p.performance),
                0
              );
              const active = designPartType === pt;
              return (
                <button
                  key={pt}
                  onClick={() => setDesignPartType(pt)}
                  className={`p-3 rounded-xl border text-left transition-colors flex flex-col items-center gap-2 cursor-pointer ${
                    active
                      ? 'bg-orange-500/20 border-orange-500 text-white'
                      : 'bg-zinc-950/85 border-white/10 text-zinc-300 hover:bg-zinc-900'
                  }`}
                >
                  <PartTechnicalSvg type={pt} active={active} />
                  <div className="text-center">
                    <div className="text-xs font-bold text-white">{getPartLabel(pt)}</div>
                    <div className="text-[11px] font-mono-tabular text-zinc-400">
                      Attuale: <span className="text-emerald-400 font-semibold">{bestCurrent}</span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Bottom Split: 5 Risk Levels + Summary Launch */}
          <div className="grid grid-cols-12 gap-3 shrink-0">
            <div className="col-span-12 lg:col-span-8 bg-zinc-950/88 border border-white/10 rounded-2xl p-4 space-y-2">
              <div className="text-xs font-semibold text-zinc-300 pb-1 border-b border-white/10">
                Livello Rischio & Prestazione (Centro Design Lv.{designCenterLv} · Bonus HQ +{buildingBonus})
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {DESIGN_LEVELS.map((lvl) => {
                  const locked = designCenterLv < lvl.reqDesignCenter;
                  const active = designSpec === lvl.level;
                  return (
                    <button
                      key={lvl.level}
                      disabled={locked}
                      onClick={() => setDesignSpec(lvl.level)}
                      className={`p-3 rounded-xl border text-left transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                        active
                          ? lvl.isIllegal
                            ? 'bg-amber-600/20 border-amber-500 text-white'
                            : 'bg-orange-500/20 border-orange-500 text-white'
                          : 'bg-zinc-900/75 border-white/10 text-zinc-300 hover:bg-zinc-800/80'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold flex items-center gap-1.5">
                          Lv.{lvl.level} · {lvl.title}
                          {lvl.isIllegal && <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />}
                        </span>
                        <span className="text-xs font-mono-tabular text-emerald-400 font-semibold">
                          +{lvl.perfGain}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-zinc-400 mt-1 font-mono-tabular">
                        <span>
                          Affid.: {lvl.relDelta >= 0 ? `+${lvl.relDelta}%` : `${lvl.relDelta}%`}
                          {lvl.isIllegal ? ` · Rischio ${lvl.risk}%` : ''}
                        </span>
                        <span>
                          {locked
                            ? `Richiede Design Lv.${lvl.reqDesignCenter}`
                            : formatMoney(Math.round(lvl.cost * gmaCostDiscount))}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="col-span-12 lg:col-span-4 bg-zinc-950/88 border border-white/10 rounded-2xl p-4 flex flex-col justify-between gap-3">
              {career.activeDesignJob ? (
                <div className="space-y-2.5">
                  <div className="text-xs font-semibold text-amber-400">Progetto in Corso</div>
                  <div className="text-lg font-bold text-white">
                    {getPartLabel(career.activeDesignJob.type)} Spec-Lv.{career.activeDesignJob.specLevel}
                  </div>
                  <div className="text-xs text-zinc-300 font-mono-tabular">
                    Giorni rimanenti: {career.activeDesignJob.daysLeft} / {career.activeDesignJob.daysTotal}
                  </div>
                  <div className="w-full h-2.5 bg-zinc-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-orange-500 rounded-full"
                      style={{
                        width: `${Math.round(
                          ((career.activeDesignJob.daysTotal - career.activeDesignJob.daysLeft) /
                            career.activeDesignJob.daysTotal) *
                            100
                        )}%`,
                      }}
                    />
                  </div>
                  <p className="text-xs text-zinc-400">
                    Premi CONTINUA nella barra in basso per far avanzare lo sviluppo.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="text-xs font-semibold text-zinc-400">Riepilogo Progetto</div>
                  <div className="text-xl font-display font-bold text-white">
                    {getPartLabel(designPartType)} · Specifica Lv.{designSpec}
                  </div>
                  <div className="space-y-1.5 text-xs bg-zinc-900/75 p-3 rounded-xl border border-white/10 font-mono-tabular">
                    <div className="flex justify-between">
                      <span className="text-zinc-400">Guadagno Prestazioni</span>
                      <span className="text-emerald-400">+{finalPerfGain}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-zinc-400">Durata Sviluppo</span>
                      <span className="text-white">{finalDesignDays} giorni</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-zinc-400">Costo Progetto</span>
                      <span className="text-amber-300">{formatMoney(finalDesignCost)}</span>
                    </div>
                  </div>
                  {selectedLevelObj.isIllegal && (
                    <div className="p-2 rounded-lg bg-amber-950/60 border border-amber-500/40 text-[11px] text-amber-200 flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0 text-amber-400 mt-0.5" />
                      <span>Fuori regolamento: rischio penalità -4 posizioni alle verifiche post-gara!</span>
                    </div>
                  )}
                </div>
              )}

              <button
                disabled={
                  Boolean(career.activeDesignJob) ||
                  team.budget < finalDesignCost ||
                  designCenterLv < selectedLevelObj.reqDesignCenter
                }
                onClick={() =>
                  onStartDesign(
                    designPartType,
                    designSpec,
                    finalDesignCost,
                    finalDesignDays,
                    finalPerfGain,
                    selectedLevelObj.relDelta,
                    selectedLevelObj.isIllegal
                  )
                }
                className="w-full py-2.5 px-4 rounded-xl bg-orange-500 hover:bg-orange-400 disabled:bg-zinc-800 disabled:text-zinc-500 text-zinc-950 font-bold text-xs transition-colors cursor-pointer disabled:cursor-not-allowed"
              >
                {career.activeDesignJob
                  ? 'Progetto Già Attivo'
                  : team.budget < finalDesignCost
                    ? 'Budget Insufficiente'
                    : 'Avvia Progettazione'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: MONTA COMPONENTI (Top-down 2-Car Schematics + Hexagonal Radar + Inventory) */}
      {activeTab === 'FIT' && (
        <div className="flex-1 min-h-0 overflow-y-auto panel-scroll pr-1 grid grid-cols-12 gap-3">
          {/* Left: Auto 1 & Auto 2 Top-Down Schematics with Flanking Part Slots */}
          <div className="col-span-12 lg:col-span-7 grid grid-cols-1 md:grid-cols-2 gap-3">
            {[
              { slot: 1 as const, drv: starter1 },
              { slot: 2 as const, drv: starter2 },
            ].map(({ slot, drv }) => {
              const equippedParts = career.parts.filter((p) => p.equippedOn === slot);
              const avgPerf = equippedParts.length
                ? Math.round(
                    equippedParts.reduce((s, p) => s + p.performance, 0) / equippedParts.length
                  )
                : 500;
              const avgRel = equippedParts.length
                ? Math.round(
                    equippedParts.reduce((s, p) => s + p.reliability, 0) / equippedParts.length
                  )
                : 70;

              return (
                <div
                  key={slot}
                  className="bg-zinc-950/88 border border-white/10 rounded-2xl p-3.5 flex flex-col gap-2.5"
                >
                  <div className="flex items-center justify-between border-b border-white/10 pb-2">
                    <div>
                      <div className="text-[10px] text-orange-400 font-semibold">
                        Monoposto {slot} · Morale {drv.morale}%
                      </div>
                      <div className="text-sm font-bold text-white">{drv.name}</div>
                    </div>
                    <div className="text-right font-mono-tabular">
                      <div className="text-base font-bold text-white">
                        {getCarRatingForSlot(career, slot)}
                      </div>
                      <div className="text-[10px] text-zinc-400">Rating</div>
                    </div>
                  </div>

                  {/* Performance & Reliability Bars */}
                  <div className="grid grid-cols-2 gap-2 text-[10px] font-mono-tabular">
                    <div>
                      <div className="flex justify-between text-zinc-300">
                        <span>Prestazioni</span>
                        <span>{avgPerf}</span>
                      </div>
                      <div className="w-full h-1.5 bg-zinc-800 rounded-full mt-0.5 overflow-hidden">
                        <div
                          className="h-full bg-orange-500 rounded-full"
                          style={{ width: `${Math.min(100, (avgPerf / 1000) * 100)}%` }}
                        />
                      </div>
                    </div>
                    <div>
                      <div className="flex justify-between text-zinc-300">
                        <span>Affidabilità</span>
                        <span className={avgRel < 60 ? 'text-amber-400' : 'text-emerald-400'}>
                          {avgRel}%
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-zinc-800 rounded-full mt-0.5 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${avgRel < 60 ? 'bg-amber-500' : 'bg-emerald-500'}`}
                          style={{ width: `${avgRel}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Central Top-Down Car Silhouette + 6 Flanking Slots */}
                  <div className="grid grid-cols-12 gap-1.5 items-center py-1">
                    {/* Left 3 slots */}
                    <div className="col-span-4 flex flex-col gap-1.5">
                      {[PartType.ALETTONE_ANT, PartType.SOSPENSIONI, PartType.MOTORE].map((pt) => {
                        const eq = equippedParts.find((p) => p.type === pt);
                        const active = fitTypeFilter === pt;
                        return (
                          <button
                            key={pt}
                            onClick={() => setFitTypeFilter(pt)}
                            className={`p-1.5 rounded-lg border text-left transition-colors cursor-pointer ${
                              active
                                ? 'bg-orange-500/20 border-orange-500 text-white'
                                : 'bg-zinc-900/80 border-white/10 text-zinc-300 hover:border-white/25'
                            }`}
                          >
                            <div className="text-[9px] text-zinc-400 truncate">
                              {getPartLabel(pt)}
                            </div>
                            <div className="text-[11px] font-bold font-mono-tabular text-white">
                              {eq ? `${eq.performance}` : '--'}{' '}
                              <span className="text-emerald-400 text-[9px]">
                                {eq ? `${eq.reliability}%` : ''}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {/* Top-Down Car SVG */}
                    <div className="col-span-4 flex items-center justify-center">
                      <svg viewBox="0 0 90 180" className="w-20 h-40">
                        <path
                          d="M12 12 L78 12 L74 24 L16 24 Z"
                          fill={team.livery.secondaryColor}
                          stroke="#ffffff33"
                        />
                        <rect x="14" y="30" width="12" height="24" rx="3" fill="#18181b" stroke="#52525b" />
                        <rect x="64" y="30" width="12" height="24" rx="3" fill="#18181b" stroke="#52525b" />
                        <path
                          d="M39 18 L51 18 L55 56 L66 72 L64 134 L54 156 L36 156 L26 134 L24 72 L35 56 Z"
                          fill={team.livery.primaryColor}
                          stroke="#ffffff40"
                        />
                        <ellipse cx="45" cy="82" rx="6" ry="12" fill="#09090b" />
                        <circle cx="45" cy="85" r="4.5" fill={team.livery.accentColor} />
                        <rect x="12" y="128" width="14" height="28" rx="3" fill="#18181b" stroke="#52525b" />
                        <rect x="64" y="128" width="14" height="28" rx="3" fill="#18181b" stroke="#52525b" />
                        <rect
                          x="18"
                          y="160"
                          width="54"
                          height="12"
                          rx="2"
                          fill={team.livery.secondaryColor}
                          stroke="#ffffff33"
                        />
                      </svg>
                    </div>

                    {/* Right 3 slots */}
                    <div className="col-span-4 flex flex-col gap-1.5">
                      {[PartType.FRENI, PartType.CAMBIO, PartType.ALETTONE_POST].map((pt) => {
                        const eq = equippedParts.find((p) => p.type === pt);
                        const active = fitTypeFilter === pt;
                        return (
                          <button
                            key={pt}
                            onClick={() => setFitTypeFilter(pt)}
                            className={`p-1.5 rounded-lg border text-left transition-colors cursor-pointer ${
                              active
                                ? 'bg-orange-500/20 border-orange-500 text-white'
                                : 'bg-zinc-900/80 border-white/10 text-zinc-300 hover:border-white/25'
                            }`}
                          >
                            <div className="text-[9px] text-zinc-400 truncate">
                              {getPartLabel(pt)}
                            </div>
                            <div className="text-[11px] font-bold font-mono-tabular text-white">
                              {eq ? `${eq.performance}` : '--'}{' '}
                              <span className="text-emerald-400 text-[9px]">
                                {eq ? `${eq.reliability}%` : ''}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Right: Hexagonal Radar Chart + Component Swap Inventory */}
          <div className="col-span-12 lg:col-span-5 flex flex-col gap-3 min-h-0">
            <div className="bg-zinc-950/88 border border-white/10 rounded-2xl p-3.5 shrink-0">
              <div className="text-xs font-semibold text-zinc-300 mb-1">
                Radar Dinamica Veicolo (Auto 1 vs Auto 2)
              </div>
              <HexRadarSvg
                stats1={radar1}
                stats2={radar2}
                color1="#f97316"
                color2="#38bdf8"
                label1={starter1.shortName}
                label2={starter2.shortName}
              />
            </div>

            <div className="flex-1 min-h-[210px] bg-zinc-950/88 border border-white/10 rounded-2xl p-3.5 flex flex-col">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/10 shrink-0">
                <span className="text-xs font-bold text-white">
                  Monta: {getPartLabel(fitTypeFilter)}
                </span>
                <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
                  {partTypes.map((pt) => (
                    <button
                      key={pt}
                      onClick={() => setFitTypeFilter(pt)}
                      className={`px-2 py-0.5 rounded text-[10px] font-medium whitespace-nowrap cursor-pointer ${
                        fitTypeFilter === pt
                          ? 'bg-orange-500 text-zinc-950 font-semibold'
                          : 'bg-zinc-900 text-zinc-400 hover:text-white'
                      }`}
                    >
                      {getPartLabel(pt)}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex-1 min-h-0 panel-scroll overflow-y-auto pt-2 space-y-2 pr-1">
                {career.parts
                  .filter((p) => p.type === fitTypeFilter)
                  .sort((a, b) => b.performance - a.performance)
                  .map((part) => (
                    <div
                      key={part.id}
                      className="bg-zinc-900/75 border border-white/10 rounded-xl p-2.5 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-bold text-white truncate">{part.name}</span>
                          {part.isIllegal && (
                            <span className="text-[10px] text-amber-400 font-semibold">
                              Rischio {part.illegalRisk}%
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-zinc-400 font-mono-tabular">
                          Prest. {part.performance}/{part.maxPerformance} · Aff. {part.reliability}%
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          onClick={() => onEquipPart(part.id, 1)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                            part.equippedOn === 1
                              ? 'bg-orange-500 border-orange-400 text-zinc-950'
                              : 'bg-zinc-800 border-white/10 text-zinc-200 hover:bg-zinc-700'
                          }`}
                        >
                          {part.equippedOn === 1 ? `Su ${starter1.shortName}` : starter1.shortName}
                        </button>
                        <button
                          onClick={() => onEquipPart(part.id, 2)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                            part.equippedOn === 2
                              ? 'bg-sky-500 border-sky-400 text-zinc-950'
                              : 'bg-zinc-800 border-white/10 text-zinc-200 hover:bg-zinc-700'
                          }`}
                        >
                          {part.equippedOn === 2 ? `Su ${starter2.shortName}` : starter2.shortName}
                        </button>
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: MIGLIORA COMPONENTI IN FABBRICA */}
      {activeTab === 'FACTORY' && (
        <div className="flex-1 min-h-0 bg-zinc-950/85 border border-white/10 rounded-2xl p-4 flex flex-col gap-3 overflow-hidden">
          <div className="flex items-center justify-between shrink-0">
            <div>
              <h2 className="text-sm font-bold text-white">Assegnazione Meccanici Fabbrica</h2>
              <p className="text-xs text-zinc-400">
                Assegna i meccanici a Prestazioni o Affidabilità (%). Slot liberi: {maxMechs - usedMechs} su {maxMechs}.
              </p>
            </div>
            <div className="text-xs font-mono-tabular text-zinc-300 bg-zinc-900 px-3 py-1.5 rounded-lg border border-white/10">
              Fabbrica Lv.{getBuildingLevel(career, 'fabbrica')}
            </div>
          </div>

          <div className="flex-1 min-h-0 panel-scroll overflow-y-auto grid grid-cols-1 lg:grid-cols-2 gap-2.5 pr-1">
            {career.parts.map((part: CarPart) => (
              <div
                key={part.id}
                className="bg-zinc-900/75 border border-white/10 rounded-xl p-3 flex items-center justify-between gap-3"
              >
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-white truncate">{part.name}</span>
                    {part.equippedOn && (
                      <span className="text-[10px] font-mono-tabular text-orange-300">
                        · Auto {part.equippedOn}
                      </span>
                    )}
                    {part.isIllegal && (
                      <span className="text-[10px] text-amber-400 font-semibold">· Rischio</span>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-[11px] font-mono-tabular">
                    <div>
                      <div className="flex justify-between text-zinc-400">
                        <span>Prestazioni</span>
                        <span className="text-white">
                          {part.performance}/{part.maxPerformance}
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-zinc-800 rounded-full mt-0.5 overflow-hidden">
                        <div
                          className="h-full bg-orange-500 rounded-full"
                          style={{ width: `${Math.min(100, (part.performance / part.maxPerformance) * 100)}%` }}
                        />
                      </div>
                    </div>
                    <div>
                      <div className="flex justify-between text-zinc-400">
                        <span>Affidabilità</span>
                        <span className={part.reliability < 60 ? 'text-amber-400' : 'text-emerald-400'}>
                          {part.reliability}%
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-zinc-800 rounded-full mt-0.5 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${part.reliability < 60 ? 'bg-amber-500' : 'bg-emerald-500'}`}
                          style={{ width: `${part.reliability}%` }}
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex flex-col items-end gap-1.5 shrink-0">
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => onAssignMechanics(part.id, 'PERFORMANCE', 1)}
                      disabled={usedMechs >= maxMechs || part.performance >= part.maxPerformance}
                      className={`px-2 py-1 rounded text-[11px] font-medium border cursor-pointer disabled:opacity-40 ${
                        part.upgradeTarget === 'PERFORMANCE'
                          ? 'bg-orange-500 border-orange-400 text-zinc-950 font-semibold'
                          : 'bg-zinc-800 border-white/10 text-zinc-300'
                      }`}
                    >
                      +Prest.
                    </button>
                    <button
                      onClick={() => onAssignMechanics(part.id, 'RELIABILITY', 1)}
                      disabled={usedMechs >= maxMechs || part.reliability >= 100}
                      className={`px-2 py-1 rounded text-[11px] font-medium border cursor-pointer disabled:opacity-40 ${
                        part.upgradeTarget === 'RELIABILITY'
                          ? 'bg-emerald-600 border-emerald-500 text-white'
                          : 'bg-zinc-800 border-white/10 text-zinc-300'
                      }`}
                    >
                      +Affid.
                    </button>
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px] font-mono-tabular text-zinc-300">
                    <Wrench className="w-3 h-3 text-zinc-400" />
                    <span>{part.assignedMechanics} mecc.</span>
                    {part.assignedMechanics > 0 && (
                      <button
                        onClick={() =>
                          onAssignMechanics(part.id, part.upgradeTarget ?? 'RELIABILITY', -1)
                        }
                        className="px-1.5 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 cursor-pointer"
                      >
                        -1
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: EDITOR LIVREA 3D */}
      {activeTab === 'SHOWROOM' && (
        <div className="flex-1 min-h-0 grid grid-cols-12 gap-3">
          <div className="col-span-12 lg:col-span-8 bg-zinc-950/85 border border-white/10 rounded-2xl relative overflow-hidden flex flex-col min-h-[280px]">
            <div className="flex-1 min-h-0">
              <CarShowroom3D
                livery={team.livery}
                teamShortCode={team.shortCode}
                cameraPreset={camPreset}
                compound={previewCompound}
              />
            </div>

            <div className="px-3.5 py-2.5 bg-zinc-950/92 border-t border-white/10 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-1">
                {(
                  [
                    { id: 'THREE_QUARTER', label: '3/4 Garage' },
                    { id: 'FRONT', label: 'Muso' },
                    { id: 'SIDE', label: 'Profilo' },
                    { id: 'TOP', label: 'Dall’Alto' },
                  ] as const
                ).map((c) => (
                  <button
                    key={c.id}
                    onClick={() => setCamPreset(c.id)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                      camPreset === c.id ? 'bg-orange-500 text-zinc-950 font-semibold' : 'bg-zinc-800 text-zinc-300 hover:text-white'
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5 text-[11px]">
                <span className="text-zinc-400">Gomme:</span>
                {(
                  [
                    { id: TireCompound.SOFT, label: 'S', dot: '#ef4444' },
                    { id: TireCompound.MEDIUM, label: 'M', dot: '#eab308' },
                    { id: TireCompound.HARD, label: 'H', dot: '#f4f4f5' },
                    { id: TireCompound.INTERMEDIATE, label: 'I', dot: '#22c55e' },
                    { id: TireCompound.WET, label: 'W', dot: '#3b82f6' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    onClick={() => setPreviewCompound(t.id)}
                    className={`w-6 h-6 rounded-md font-mono-tabular font-bold border transition-colors cursor-pointer ${
                      previewCompound === t.id
                        ? 'border-white bg-zinc-800 text-white'
                        : 'border-white/10 bg-zinc-900 text-zinc-400'
                    }`}
                    style={{ color: t.dot }}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="col-span-12 lg:col-span-4 bg-zinc-950/88 border border-white/10 rounded-2xl p-4 flex flex-col justify-between min-h-0 overflow-y-auto panel-scroll">
            <div className="space-y-4">
              <div>
                <h2 className="text-sm font-bold text-white">Editor Livrea 3D</h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Le modifiche si applicano subito in garage e su entrambe le monoposto in pista.
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-zinc-300">Pattern Carrozzeria</label>
                <div className="grid grid-cols-1 gap-1.5">
                  {PATTERNS.map((p) => (
                    <button
                      key={p.id}
                      onClick={() => onUpdateLivery({ ...team.livery, pattern: p.id })}
                      className={`px-3 py-2 rounded-lg text-xs font-medium flex items-center justify-between border transition-colors cursor-pointer ${
                        team.livery.pattern === p.id
                          ? 'bg-orange-500/20 border-orange-500 text-white'
                          : 'bg-zinc-900/70 border-white/10 text-zinc-300 hover:bg-zinc-800'
                      }`}
                    >
                      <span>{p.label}</span>
                      {team.livery.pattern === p.id && <Check className="w-3.5 h-3.5 text-orange-400" />}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2.5">
                <label className="text-xs font-medium text-zinc-300">Colori Ufficiali (3 Canali)</label>
                {[
                  { key: 'primaryColor' as const, label: 'Primario (Telaio)' },
                  { key: 'secondaryColor' as const, label: 'Secondario (Cofano & Ali)' },
                  { key: 'accentColor' as const, label: 'Accento (Fregi & Casco)' },
                ].map((c) => (
                  <div key={c.key} className="flex items-center justify-between bg-zinc-900/70 border border-white/10 rounded-lg px-3 py-2">
                    <span className="text-xs text-zinc-200">{c.label}</span>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-mono-tabular text-zinc-400 uppercase">
                        {team.livery[c.key]}
                      </span>
                      <input
                        type="color"
                        value={team.livery[c.key]}
                        onChange={(e) => onUpdateLivery({ ...team.livery, [c.key]: e.target.value })}
                        className="w-7 h-7 rounded cursor-pointer bg-transparent border-0"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-3 border-t border-white/10 text-[11px] text-zinc-400">
              Trascina sulla vista 3D per ruotare attorno alla monoposto.
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
