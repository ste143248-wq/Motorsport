import { useState } from 'react';
import {
  ArrowUpCircle,
  Building2,
  CheckCircle2,
  ChevronRight,
  Clock,
} from 'lucide-react';
import { getHqUpgradeDaysForLevel, getHqUpkeepStepAdd } from '../../data/economyConfig';
import { CareerState, HQBuildingId } from '../../types/game';
import { formatMoney, getPlayerTeam } from '../../utils/careerEngine';
import FullscreenSectionShell from '../FullscreenSectionShell';

interface HQSectionProps {
  career: CareerState;
  onUpgradeBuilding: (id: HQBuildingId) => void;
  onClose: () => void;
}

const BUILDING_LEVEL_BONUSES: Record<HQBuildingId, [string, string, string, string, string]> = {
  fabbrica: [
    '2 slot meccanici base · velocità miglioramento 100%',
    '4 slot meccanici · +15% velocità sviluppo pezzi',
    '6 slot meccanici · +30% velocità · sblocca Epico',
    '8 slot meccanici · +45% velocità sviluppo pezzi',
    '10 slot meccanici · +60% velocità massima in Fabbrica',
  ],
  centroDesign: [
    'Sblocca progetti base · durata progettazione standard',
    'Sblocca progetti OTTIMO · -1 giorno sviluppo',
    'Sblocca progetti EPICO · -2 giorni sviluppo',
    'Sblocca progetti LEGGENDARIO · -3 giorni sviluppo',
    'Eccellenza progettuale · -4 giorni e bonus qualità',
  ],
  galleriaVento: [
    'Calibrazione base Alettoni Ant. e Post. (+0 Prest.)',
    '+4 Prestazione su Alettoni · sblocca Ottimo aero',
    '+8 Prestazione su Alettoni · sblocca Epico aero',
    '+12 Prestazione su Alettoni · sblocca Leggendario aero',
    '+16 Prestazione su Alettoni · galleria 24/7',
  ],
  pistaTest: [
    'Verifiche base Freni e Sospensioni (+0 Prest.)',
    '+4 Prestazione su Freni/Sospensioni · sblocca Ottimo',
    '+8 Prestazione su Freni/Sospensioni · sblocca Epico',
    '+12 Prestazione su Freni/Sospensioni · sblocca Leggendario',
    '+16 Prestazione su Freni/Sospensioni · telemetria pista',
  ],
  simulatore: [
    'Feeling iniziale assetto base in Prove Libere',
    '+6% Feeling iniziale assetto · +1 Feedback piloti',
    '+12% Feeling iniziale · +1 Feedback piloti',
    '+18% Feeling iniziale · +2 Feedback piloti',
    '+24% Feeling iniziale · assetto quasi perfetto',
  ],
  centroTelemetria: [
    'Analisi base Motore e Cambio (+0 Prest.)',
    '+4 Prestazione su Motore/Cambio · sblocca Ottimo',
    '+8 Prestazione su Motore/Cambio · sblocca Epico',
    '+12 Prestazione su Motore/Cambio · sblocca Leggendario',
    '+16 Prestazione su Motore/Cambio · telemetria live',
  ],
  centroMedico: [
    'Assistenza sanitaria standard per i piloti',
    'Recupero fisico migliorato tra i Gran Premi',
    '+1 Forma Fisica piloti costante tra le gare',
    'Recupero rapido e minore calo stamina',
    '+2 Forma Fisica massima per tutti i piloti',
  ],
  ospitalita: [
    'Accesso a offerte Sponsor fino a 2 stelle',
    'Sblocca offerte Sponsor a 3 stelle',
    'Sblocca offerte Sponsor a 4 stelle',
    'Sblocca offerte Sponsor Elite a 5 stelle',
    'Massima attrattività commerciale nel paddock',
  ],
  tourBox: [
    'Ricavi base visite paddock ad ogni GP',
    'Ricavi Tour Box x2 ad ogni Gran Premio',
    'Ricavi Tour Box x3 ad ogni Gran Premio',
    'Ricavi Tour Box x4 ad ogni Gran Premio',
    'Esperienza VIP esclusiva · ricavi massimi/GP',
  ],
  centroScouting: [
    'Osservazioni in 8 giorni · 2 slot attivi in parallelo',
    'Osservazioni ridotte a 7 giorni · 2 slot attivi',
    'Osservazioni in 6 giorni · 3 slot attivi in parallelo',
    'Osservazioni in 5 giorni · 3 slot attivi · analisi rapida',
    'Osservazioni lampo in 4 giorni · 4 slot attivi in parallelo',
  ],
};

export default function HQSection({ career, onUpgradeBuilding, onClose }: HQSectionProps) {
  const [selectedId, setSelectedId] = useState<HQBuildingId | null>(null);
  const team = getPlayerTeam(career);
  const selected = selectedId
    ? career.buildings.find((b) => b.id === selectedId) ?? null
    : null;

  const totalUpkeep = career.buildings.reduce((s, b) => s + b.upkeepPerRace, 0);
  const activeConstruction = career.buildings.find((b) => b.upgradingDaysLeft > 0) ?? null;
  const isOtherBuildingUnderConstruction =
    Boolean(activeConstruction && selected && activeConstruction.id !== selected.id);

  const nextCost =
    selected && selected.level < selected.maxLevel
      ? selected.upgradeCosts[selected.level - 1]
      : null;

  const nextUpkeepAdd =
    selected && selected.level < selected.maxLevel
      ? getHqUpkeepStepAdd(selected.level + 1)
      : 0;

  const totalUpgradeDays = selected ? getHqUpgradeDaysForLevel(selected.level) : 0;
  const upgradeProgressPct =
    selected && selected.upgradingDaysLeft > 0
      ? Math.max(
          8,
          Math.min(
            98,
            Math.round(
              ((totalUpgradeDays - selected.upgradingDaysLeft) / Math.max(1, totalUpgradeDays)) *
                100
            )
          )
        )
      : 0;

  return (
    <FullscreenSectionShell
      title={selected ? selected.name : 'Campus Sede HQ (Lv. 1–5)'}
      icon={Building2}
      budget={team.budget}
      backgroundImage="/images/hq-campus.webp"
      onBack={selected ? () => setSelectedId(null) : undefined}
      onClose={onClose}
      headerLeftExtra={
        selected ? (
          <button
            onClick={() => setSelectedId(null)}
            className="px-2.5 py-1 rounded-lg bg-zinc-900/90 hover:bg-zinc-800 border border-white/15 text-[11px] font-semibold text-zinc-200 cursor-pointer transition-colors whitespace-nowrap"
          >
            ← Torna al Campus
          </button>
        ) : undefined
      }
      headerRightExtra={
        <span className="text-[11px] font-mono-tabular text-zinc-300 whitespace-nowrap">
          {activeConstruction ? (
            <>
              <strong className="text-amber-300">Cantiere: {activeConstruction.name} (-{activeConstruction.upgradingDaysLeft}g)</strong>
              <span className="text-zinc-600 mx-2">·</span>
            </>
          ) : null}
          Manutenzione Totale:{' '}
          <strong className="text-rose-400">{formatMoney(totalUpkeep)}/GP</strong>
        </span>
      }
    >
      {!selected ? (
        /* VISTA 1: Panoramica Completa del Campus (10 Edifici in 5x2 a Schermo Intero) */
        <div className="flex-1 min-h-0 p-3 flex flex-col overflow-hidden">
          <div className="flex-1 min-h-0 grid grid-cols-2 lg:grid-cols-5 lg:grid-rows-2 gap-3 overflow-y-auto lg:overflow-hidden panel-scroll">
            {career.buildings.map((b) => {
              const isMax = b.level >= b.maxLevel;
              const isUpgrading = b.upgradingDaysLeft > 0;
              const cost = !isMax ? b.upgradeCosts[b.level - 1] : null;

              return (
                <button
                  key={b.id}
                  onClick={() => setSelectedId(b.id)}
                  className={`p-3 rounded-2xl border text-left transition-all flex flex-col justify-between gap-2 cursor-pointer group ${
                    isUpgrading
                      ? 'bg-zinc-950/90 border-amber-400/55 hover:border-amber-300'
                      : 'bg-zinc-950/88 border-white/15 hover:border-orange-400/75 hover:bg-zinc-900/95'
                  }`}
                >
                  <div className="space-y-1.5 min-h-0">
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs sm:text-sm font-bold text-white group-hover:text-orange-300 transition-colors leading-tight">
                        {b.name}
                      </span>
                      <span className="text-[10px] font-mono-tabular px-2 py-0.5 rounded bg-zinc-900 border border-white/10 text-zinc-200 font-bold shrink-0">
                        Lv. {b.level}/{b.maxLevel}
                      </span>
                    </div>

                    <div className="grid grid-cols-5 gap-1">
                      {[1, 2, 3, 4, 5].map((lv) => (
                        <div
                          key={lv}
                          className={`h-1.5 rounded-full ${
                            lv <= b.level
                              ? isMax
                                ? 'bg-emerald-500'
                                : 'bg-orange-500'
                              : 'bg-zinc-800'
                          }`}
                        />
                      ))}
                    </div>

                    <p className="text-[11px] text-zinc-300 leading-snug line-clamp-2">
                      {b.bonusSummary}
                    </p>
                  </div>

                  <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-2 text-[10px] font-mono-tabular">
                    <div className="flex items-center gap-2 min-w-0 truncate">
                      <span className="text-rose-300">{formatMoney(b.upkeepPerRace)}/GP</span>
                      <span className="text-zinc-600">·</span>
                      {isUpgrading ? (
                        <span className="text-amber-300 font-semibold">
                          Cantiere -{b.upgradingDaysLeft}g
                        </span>
                      ) : isMax ? (
                        <span className="text-emerald-400 font-semibold">Livello MAX</span>
                      ) : (
                        <span className="text-amber-200 font-semibold">
                          Lv.{b.level + 1}: {formatMoney(cost!)}
                        </span>
                      )}
                    </div>
                    <span className="font-sans font-bold text-orange-400 group-hover:translate-x-0.5 transition-transform flex items-center gap-0.5 shrink-0">
                      Gestisci
                      <ChevronRight className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        /* VISTA 2: Scheda Dettaglio & Potenziamento Edificio a Schermo Intero */
        <div className="flex-1 min-h-0 p-4 grid grid-cols-12 gap-4 overflow-hidden">
          {/* LEFT: Description & Complete Lv. 1 -> Lv. 5 Bonus Progression */}
          <div className="col-span-7 bg-zinc-950/90 border border-white/12 rounded-2xl p-4 flex flex-col gap-3 min-h-0 overflow-hidden">
            <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3 shrink-0">
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-orange-400 flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5" />
                  Edificio Sede HQ · Scheda Tecnica
                </div>
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-white leading-tight mt-0.5">
                  {selected.name}
                </h2>
                <p className="text-xs text-zinc-300 mt-1">{selected.bonusSummary}</p>
              </div>
              <div className="px-3 py-1.5 rounded-xl bg-zinc-900 border border-white/10 text-center shrink-0">
                <div className="text-[10px] text-zinc-400">Livello</div>
                <div className="font-mono-tabular text-lg font-bold text-white">
                  {selected.level} / {selected.maxLevel}
                </div>
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto panel-scroll pr-1 space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                Progressione Bonus (Lv. 1 → Lv. 5)
              </div>
              {BUILDING_LEVEL_BONUSES[selected.id].map((desc, idx) => {
                const lv = idx + 1;
                const completed = lv < selected.level;
                const current = lv === selected.level;
                const next = lv === selected.level + 1;

                return (
                  <div
                    key={lv}
                    className={`p-3 rounded-xl border flex items-center justify-between gap-3 ${
                      current
                        ? 'bg-orange-500/15 border-orange-400/70 text-white'
                        : completed
                          ? 'bg-emerald-950/35 border-emerald-500/35 text-emerald-100'
                          : next
                            ? 'bg-zinc-900/90 border-amber-400/40 text-zinc-100'
                            : 'bg-zinc-900/50 border-white/5 text-zinc-400'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`w-10 h-8 rounded-lg font-mono-tabular text-xs font-extrabold flex items-center justify-center shrink-0 ${
                          current
                            ? 'bg-orange-500 text-zinc-950'
                            : completed
                              ? 'bg-emerald-500/25 text-emerald-300'
                              : next
                                ? 'bg-amber-400/20 text-amber-300'
                                : 'bg-zinc-800 text-zinc-500'
                        }`}
                      >
                        Lv.{lv}
                      </span>
                      <span className="text-xs sm:text-sm leading-snug">{desc}</span>
                    </div>

                    <span className="text-[10px] font-bold uppercase tracking-wide shrink-0">
                      {current ? (
                        <span className="text-orange-300">Attivo</span>
                      ) : completed ? (
                        <span className="text-emerald-400 flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Sbloccato
                        </span>
                      ) : next ? (
                        <span className="text-amber-300">Prossimo</span>
                      ) : (
                        <span className="text-zinc-500">Bloccato</span>
                      )}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* RIGHT: Economic Summary & Large Upgrade Action */}
          <div className="col-span-5 bg-zinc-950/90 border border-white/12 rounded-2xl p-4 flex flex-col justify-between gap-4 min-h-0">
            <div className="space-y-4">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400 mb-2">
                  Riepilogo Economico
                </h3>
                <div className="grid grid-cols-5 gap-1.5 mb-3">
                  {[1, 2, 3, 4, 5].map((lv) => (
                    <div
                      key={lv}
                      className={`h-2 rounded-full ${
                        lv <= selected.level
                          ? selected.level >= selected.maxLevel
                            ? 'bg-emerald-500'
                            : 'bg-orange-500'
                          : 'bg-zinc-800'
                      }`}
                    />
                  ))}
                </div>
              </div>

              <div className="bg-zinc-900/80 border border-white/10 rounded-xl p-3.5 space-y-2.5 text-sm font-mono-tabular">
                <div className="flex items-center justify-between border-b border-white/5 pb-2">
                  <span className="text-zinc-400 font-sans text-xs">Costo manutenzione / GP</span>
                  <span className="text-rose-400 font-bold">
                    -{formatMoney(selected.upkeepPerRace)}
                  </span>
                </div>
                {nextCost !== null && (
                  <>
                    <div className="flex items-center justify-between border-b border-white/5 pb-2">
                      <span className="text-zinc-400 font-sans text-xs">
                        Costo Livello {selected.level + 1}
                      </span>
                      <span className="text-amber-300 font-bold">{formatMoney(nextCost)}</span>
                    </div>
                    <div className="flex items-center justify-between border-b border-white/5 pb-2">
                      <span className="text-zinc-400 font-sans text-xs">
                        Manutenzione extra Lv.{selected.level + 1}
                      </span>
                      <span className="text-rose-300 font-bold">
                        +{formatMoney(nextUpkeepAdd)}/GP
                      </span>
                    </div>
                    <div className="flex items-center justify-between border-b border-white/5 pb-2">
                      <span className="text-zinc-400 font-sans text-xs">Tempo cantiere</span>
                      <span className="text-white font-bold">{totalUpgradeDays} giorni</span>
                    </div>
                  </>
                )}
                <div className="flex items-center justify-between pt-0.5">
                  <span className="text-zinc-400 font-sans text-xs">Budget disponibile</span>
                  <span
                    className={`font-bold ${
                      nextCost !== null && team.budget < nextCost
                        ? 'text-rose-400'
                        : 'text-emerald-400'
                    }`}
                  >
                    {formatMoney(team.budget)}
                  </span>
                </div>
              </div>
            </div>

            <div className="space-y-3 shrink-0">
              {selected.level >= selected.maxLevel ? (
                <div className="w-full py-4 rounded-xl bg-emerald-950/60 border border-emerald-500/40 text-emerald-300 text-sm font-bold flex items-center justify-center gap-2">
                  <CheckCircle2 className="w-5 h-5" />
                  Livello Massimo Raggiunto
                </div>
              ) : selected.upgradingDaysLeft > 0 ? (
                <div className="bg-amber-950/50 border border-amber-500/45 rounded-xl p-3.5 space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold text-amber-200">
                    <span className="flex items-center gap-1.5">
                      <Clock className="w-4 h-4 text-amber-400" />
                      Cantiere attivo → Lv.{selected.level + 1}
                    </span>
                    <span className="font-mono-tabular">{selected.upgradingDaysLeft}g rim.</span>
                  </div>
                  <div className="w-full h-2.5 bg-zinc-900 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-amber-400 rounded-full transition-all"
                      style={{ width: `${upgradeProgressPct}%` }}
                    />
                  </div>
                </div>
              ) : isOtherBuildingUnderConstruction && activeConstruction ? (
                <div className="space-y-2">
                  <button
                    disabled
                    className="w-full py-4 px-5 rounded-xl bg-zinc-800 text-amber-300 border border-amber-500/35 font-display text-xl font-bold tracking-wide uppercase flex items-center justify-center gap-2 cursor-not-allowed"
                  >
                    <Clock className="w-5 h-5" />
                    Cantiere Occupato
                  </button>
                  <p className="text-[11px] text-center text-zinc-400">
                    Lavori in corso su <strong className="text-zinc-200">{activeConstruction.name}</strong> ({activeConstruction.upgradingDaysLeft}g rimanenti). Un solo cantiere attivo alla volta.
                  </p>
                </div>
              ) : (
                <button
                  disabled={nextCost === null || team.budget < nextCost}
                  onClick={() => onUpgradeBuilding(selected.id)}
                  className="w-full py-4 px-5 rounded-xl bg-orange-500 hover:bg-orange-400 disabled:bg-zinc-800 disabled:text-zinc-500 text-zinc-950 font-display text-xl font-bold tracking-wide uppercase flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:cursor-not-allowed"
                >
                  <ArrowUpCircle className="w-5 h-5" />
                  {nextCost !== null && team.budget < nextCost
                    ? 'Budget Insufficiente'
                    : `POTENZIA A LV. ${selected.level + 1}`}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </FullscreenSectionShell>
  );
}
