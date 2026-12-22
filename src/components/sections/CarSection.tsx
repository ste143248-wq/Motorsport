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
  formatMoney,
  getBuildingLevel,
  getCarRatingForSlot,
  getMaxMechanicSlots,
  getPartLabel,
  getPlayerDrivers,
  getPlayerTeam,
  getUsedMechanicSlots,
} from '../../utils/careerEngine';
import CarShowroom3D from '../three/CarShowroom3D';

export type CarSubTab = 'SHOWROOM' | 'DESIGN' | 'FACTORY' | 'FIT';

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
  { level: 1, title: 'Base Affidabile', perfGain: 18, relDelta: 10, cost: 350000, days: 5, isIllegal: false, risk: 0, reqDesignCenter: 1 },
  { level: 2, title: 'Sviluppo Standard', perfGain: 34, relDelta: 0, cost: 680000, days: 7, isIllegal: false, risk: 0, reqDesignCenter: 1 },
  { level: 3, title: 'Specifica Aggressiva', perfGain: 54, relDelta: -10, cost: 1150000, days: 9, isIllegal: false, risk: 0, reqDesignCenter: 2 },
  { level: 4, title: 'Prototipo Rischioso', perfGain: 76, relDelta: -22, cost: 1650000, days: 11, isIllegal: false, risk: 0, reqDesignCenter: 3 },
  { level: 5, title: 'Specifica Illegale (+95)', perfGain: 98, relDelta: -28, cost: 2200000, days: 12, isIllegal: true, risk: 38, reqDesignCenter: 2 },
];

const PATTERNS: Array<{ id: LiveryPattern; label: string }> = [
  { id: LiveryPattern.STRIPES, label: 'Strisce Racing' },
  { id: LiveryPattern.DIAGONAL, label: 'Bicolore Diagonale' },
  { id: LiveryPattern.ARROW, label: 'Freccia Laterale' },
  { id: LiveryPattern.CHEVRON, label: 'Scacchiera Aero' },
  { id: LiveryPattern.CARBON_FADE, label: 'Gradiente Carbonio' },
];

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

  // Design builder state
  const [designPartType, setDesignPartType] = useState<PartType>(PartType.MOTORE);
  const [designSpec, setDesignSpec] = useState<1 | 2 | 3 | 4 | 5>(2);

  // Fit filter state
  const [fitTypeFilter, setFitTypeFilter] = useState<PartType>(PartType.MOTORE);

  const designCenterLv = getBuildingLevel(career, 'centroDesign');
  const windTunnelLv = getBuildingLevel(career, 'galleriaVento');
  const telemetryLv = getBuildingLevel(career, 'centroTelemetria');
  const testTrackLv = getBuildingLevel(career, 'pistaTest');
  const maxMechs = getMaxMechanicSlots(career);
  const usedMechs = getUsedMechanicSlots(career.parts);

  const gmaCostDiscount = career.gmaRules.some((r) => r.id === 'gma_3' && r.status === 'PASSED') ? 0.85 : 1;

  const selectedLevelObj = DESIGN_LEVELS.find((l) => l.level === designSpec) ?? DESIGN_LEVELS[0];
  const buildingBonus =
    designPartType === PartType.ALETTONE_ANT || designPartType === PartType.ALETTONE_POST
      ? (windTunnelLv - 1) * 12
      : designPartType === PartType.MOTORE || designPartType === PartType.CAMBIO
        ? (telemetryLv - 1) * 12
        : (testTrackLv - 1) * 10;

  const finalDesignCost = Math.round(selectedLevelObj.cost * gmaCostDiscount);
  const finalDesignDays = Math.max(3, selectedLevelObj.days - (designCenterLv - 1));
  const finalPerfGain = selectedLevelObj.perfGain + buildingBonus;

  const partTypes = Object.values(PartType);

  return (
    <div className="w-full h-full flex flex-col gap-3 p-4 lg:p-5 overflow-hidden">
      {/* Top Header + Segmented Sub-tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div>
          <h1 className="font-display text-2xl lg:text-3xl font-bold text-white leading-none">
            Reparto Monoposto & Sviluppo
          </h1>
          <p className="text-xs text-zinc-300 mt-1">
            Valutazione Telaio: {starter1.shortName} {getCarRatingForSlot(career, 1)} · {starter2.shortName} {getCarRatingForSlot(career, 2)} · Meccanici {usedMechs}/{maxMechs}
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-zinc-950/90 border border-white/10 rounded-xl">
          {[
            { id: 'SHOWROOM' as const, label: 'Showroom 3D & Livrea', icon: Palette },
            { id: 'DESIGN' as const, label: 'Progetta Componente', icon: Sparkles },
            { id: 'FACTORY' as const, label: 'Migliora (Fabbrica)', icon: Hammer },
            { id: 'FIT' as const, label: 'Monta Componenti', icon: Settings2 },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => onChangeTab(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                  active ? 'bg-rose-600 text-white' : 'text-zinc-300 hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: SHOWROOM 3D & EDITOR LIVREA */}
      {activeTab === 'SHOWROOM' && (
        <div className="flex-1 min-h-0 grid grid-cols-12 gap-3">
          {/* 3D Garage Viewport */}
          <div className="col-span-8 bg-zinc-950/85 border border-white/10 rounded-2xl relative overflow-hidden flex flex-col">
            <div className="flex-1 min-h-0">
              <CarShowroom3D
                livery={team.livery}
                teamShortCode={team.shortCode}
                cameraPreset={camPreset}
                compound={previewCompound}
              />
            </div>

            {/* Bottom Camera & Tire Preview Bar */}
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
                      camPreset === c.id ? 'bg-rose-600 text-white' : 'bg-zinc-800 text-zinc-300 hover:text-white'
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

          {/* Livery Customizer Panel */}
          <div className="col-span-4 bg-zinc-950/85 border border-white/10 rounded-2xl p-4 flex flex-col justify-between min-h-0 overflow-y-auto panel-scroll">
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
                          ? 'bg-rose-600/20 border-rose-500 text-white'
                          : 'bg-zinc-900/70 border-white/10 text-zinc-300 hover:bg-zinc-800'
                      }`}
                    >
                      <span>{p.label}</span>
                      {team.livery.pattern === p.id && <Check className="w-3.5 h-3.5 text-rose-400" />}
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

      {/* TAB 2: PROGETTA COMPONENTE */}
      {activeTab === 'DESIGN' && (
        <div className="flex-1 min-h-0 grid grid-cols-12 gap-3">
          {/* Choose Part Type */}
          <div className="col-span-4 bg-zinc-950/82 border border-white/10 rounded-2xl p-4 flex flex-col gap-2 min-h-0 overflow-y-auto panel-scroll">
            <div className="text-xs font-semibold text-zinc-300 pb-1 border-b border-white/10">
              1. Scegli Componente
            </div>
            {partTypes.map((pt) => {
              const bestCurrent = Math.max(
                ...career.parts.filter((p) => p.type === pt).map((p) => p.performance),
                0
              );
              return (
                <button
                  key={pt}
                  onClick={() => setDesignPartType(pt)}
                  className={`p-3 rounded-xl border text-left transition-colors flex items-center justify-between cursor-pointer ${
                    designPartType === pt
                      ? 'bg-rose-600/20 border-rose-500 text-white'
                      : 'bg-zinc-900/70 border-white/10 text-zinc-300 hover:bg-zinc-800/80'
                  }`}
                >
                  <div>
                    <div className="text-sm font-semibold">{getPartLabel(pt)}</div>
                    <div className="text-[11px] text-zinc-400 font-mono-tabular">
                      Migliore attuale: {bestCurrent}
                    </div>
                  </div>
                  <span className="text-xs font-mono-tabular text-zinc-300">
                    +{buildingBonus} bonus HQ
                  </span>
                </button>
              );
            })}
          </div>

          {/* Choose Risk / Spec Level */}
          <div className="col-span-5 bg-zinc-950/82 border border-white/10 rounded-2xl p-4 flex flex-col gap-2 min-h-0 overflow-y-auto panel-scroll">
            <div className="text-xs font-semibold text-zinc-300 pb-1 border-b border-white/10">
              2. Livello Rischio & Prestazione (Centro Design Lv.{designCenterLv})
            </div>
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
                        : 'bg-rose-600/20 border-rose-500 text-white'
                      : 'bg-zinc-900/70 border-white/10 text-zinc-300 hover:bg-zinc-800/80'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold flex items-center gap-1.5">
                      Lv.{lvl.level} · {lvl.title}
                      {lvl.isIllegal && <ShieldAlert className="w-4 h-4 text-amber-400" />}
                    </span>
                    <span className="text-xs font-mono-tabular text-emerald-400">
                      +{lvl.perfGain} Prest.
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-zinc-400 mt-1 font-mono-tabular">
                    <span>
                      Affidabilità: {lvl.relDelta >= 0 ? `+${lvl.relDelta}%` : `${lvl.relDelta}%`}
                      {lvl.isIllegal ? ` · Rischio commissari ${lvl.risk}%` : ''}
                    </span>
                    <span>
                      {locked ? `Richiede Centro Design Lv.${lvl.reqDesignCenter}` : formatMoney(Math.round(lvl.cost * gmaCostDiscount))}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Summary & Launch */}
          <div className="col-span-3 bg-zinc-950/85 border border-white/10 rounded-2xl p-4 flex flex-col justify-between">
            {career.activeDesignJob ? (
              <div className="space-y-3">
                <div className="text-xs font-semibold text-amber-400">Progetto in Corso</div>
                <div className="text-lg font-bold text-white">
                  {getPartLabel(career.activeDesignJob.type)} Spec-Lv.{career.activeDesignJob.specLevel}
                </div>
                <div className="text-xs text-zinc-300 font-mono-tabular">
                  Giorni rimanenti: {career.activeDesignJob.daysLeft} / {career.activeDesignJob.daysTotal}
                </div>
                <div className="w-full h-2.5 bg-zinc-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-rose-500 rounded-full"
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
                  Avanza i giorni dalla barra laterale per completare lo sviluppo in galleria del vento.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="text-xs font-semibold text-zinc-300">Riepilogo Progetto</div>
                <div className="text-xl font-display font-bold text-white">
                  {getPartLabel(designPartType)} · Lv.{designSpec}
                </div>
                <div className="space-y-1.5 text-xs bg-zinc-900/70 p-3 rounded-xl border border-white/10 font-mono-tabular">
                  <div className="flex justify-between">
                    <span className="text-zinc-400">Incremento base</span>
                    <span className="text-emerald-400">+{finalPerfGain}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-400">Tempo sviluppo</span>
                    <span className="text-white">{finalDesignDays} giorni</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-400">Costo progetto</span>
                    <span className="text-amber-300">{formatMoney(finalDesignCost)}</span>
                  </div>
                </div>

                {selectedLevelObj.isIllegal && (
                  <div className="p-2.5 rounded-lg bg-amber-950/60 border border-amber-500/40 text-[11px] text-amber-200 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 text-amber-400 mt-0.5" />
                    <span>
                      Componente fuori regolamento: se scoperto dai commissari post-gara comporta -4 posizioni e perdita del bonus!
                    </span>
                  </div>
                )}
              </div>
            )}

            <button
              disabled={Boolean(career.activeDesignJob) || team.budget < finalDesignCost || designCenterLv < selectedLevelObj.reqDesignCenter}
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
              className="w-full py-3 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:bg-zinc-800 disabled:text-zinc-500 text-white font-semibold text-xs transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              {career.activeDesignJob
                ? 'Progetto Già Attivo'
                : team.budget < finalDesignCost
                  ? 'Budget Insufficiente'
                  : 'Avvia Progettazione'}
            </button>
          </div>
        </div>
      )}

      {/* TAB 3: MIGLIORA COMPONENTI IN FABBRICA */}
      {activeTab === 'FACTORY' && (
        <div className="flex-1 min-h-0 bg-zinc-950/82 border border-white/10 rounded-2xl p-4 flex flex-col gap-3 overflow-hidden">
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
                      <span className="text-[10px] font-mono-tabular text-rose-300">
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
                          className="h-full bg-rose-500 rounded-full"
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

                {/* Mechanic Controls */}
                <div className="flex flex-col items-end gap-1.5 shrink-0">
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => onAssignMechanics(part.id, 'PERFORMANCE', 1)}
                      disabled={usedMechs >= maxMechs || part.performance >= part.maxPerformance}
                      className={`px-2 py-1 rounded text-[11px] font-medium border cursor-pointer disabled:opacity-40 ${
                        part.upgradeTarget === 'PERFORMANCE'
                          ? 'bg-rose-600 border-rose-500 text-white'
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

      {/* TAB 4: MONTA COMPONENTI */}
      {activeTab === 'FIT' && (
        <div className="flex-1 min-h-0 flex flex-col gap-3 overflow-hidden">
          <div className="flex items-center gap-1.5 p-1 bg-zinc-950/90 border border-white/10 rounded-xl shrink-0 overflow-x-auto">
            {partTypes.map((pt) => (
              <button
                key={pt}
                onClick={() => setFitTypeFilter(pt)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  fitTypeFilter === pt ? 'bg-rose-600 text-white' : 'text-zinc-300 hover:text-white'
                }`}
              >
                {getPartLabel(pt)}
              </button>
            ))}
          </div>

          <div className="flex-1 min-h-0 grid grid-cols-12 gap-3">
            {/* Driver 1 & 2 Equipped Summary */}
            <div className="col-span-4 bg-zinc-950/85 border border-white/10 rounded-2xl p-4 flex flex-col justify-between">
              <div className="space-y-3">
                <div className="text-xs font-semibold text-zinc-300">Confronto Monoposto</div>
                {[
                  { slot: 1 as const, drv: starter1 },
                  { slot: 2 as const, drv: starter2 },
                ].map(({ slot, drv }) => {
                  const eq = career.parts.find(
                    (p) => p.type === fitTypeFilter && p.equippedOn === slot
                  );
                  return (
                    <div key={slot} className="bg-zinc-900/75 border border-white/10 rounded-xl p-3 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-white">
                          Auto {slot} · {drv.name}
                        </span>
                        <span className="text-[11px] font-mono-tabular text-zinc-400">
                          Morale {drv.morale}%
                        </span>
                      </div>
                      {eq ? (
                        <div className="text-xs text-zinc-300 font-mono-tabular">
                          {eq.name} · <span className="text-emerald-400">{eq.performance}</span> prest. · {eq.reliability}% aff.
                        </div>
                      ) : (
                        <div className="text-xs text-zinc-500">Nessun pezzo montato</div>
                      )}
                    </div>
                  );
                })}
              </div>
              <p className="text-[11px] text-zinc-400">
                Assegnare componenti nettamente superiori a un pilota ne aumenta il morale (+4%), riducendo leggermente quello del compagno.
              </p>
            </div>

            {/* Available Parts of Selected Type */}
            <div className="col-span-8 bg-zinc-950/85 border border-white/10 rounded-2xl p-4 flex flex-col min-h-0">
              <div className="text-xs font-semibold text-zinc-300 pb-2 border-b border-white/10 shrink-0">
                Inventario {getPartLabel(fitTypeFilter)}
              </div>
              <div className="flex-1 min-h-0 panel-scroll overflow-y-auto pt-2 space-y-2">
                {career.parts
                  .filter((p) => p.type === fitTypeFilter)
                  .sort((a, b) => b.performance - a.performance)
                  .map((part) => (
                    <div
                      key={part.id}
                      className="bg-zinc-900/75 border border-white/10 rounded-xl p-3 flex items-center justify-between gap-3"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-white">{part.name}</span>
                          {part.isIllegal && (
                            <span className="text-[11px] text-amber-400 font-medium">
                              · Illegale (Rischio {part.illegalRisk}%)
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-zinc-400 font-mono-tabular mt-0.5">
                          Prestazioni {part.performance}/{part.maxPerformance} · Affidabilità {part.reliability}%
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => onEquipPart(part.id, 1)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                            part.equippedOn === 1
                              ? 'bg-rose-600 border-rose-500 text-white'
                              : 'bg-zinc-800 border-white/10 text-zinc-300 hover:bg-zinc-700'
                          }`}
                        >
                          {part.equippedOn === 1 ? `Su ${starter1.shortName}` : `Monta ${starter1.shortName}`}
                        </button>
                        <button
                          onClick={() => onEquipPart(part.id, 2)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                            part.equippedOn === 2
                              ? 'bg-rose-600 border-rose-500 text-white'
                              : 'bg-zinc-800 border-white/10 text-zinc-300 hover:bg-zinc-700'
                          }`}
                        >
                          {part.equippedOn === 2 ? `Su ${starter2.shortName}` : `Monta ${starter2.shortName}`}
                        </button>
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
