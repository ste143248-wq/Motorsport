import { useState } from 'react';
import { ArrowUpCircle, Building2, CheckCircle2, Clock } from 'lucide-react';
import { CareerState, HQBuildingId } from '../../types/game';
import { formatMoney, getPlayerTeam } from '../../utils/careerEngine';

interface HQSectionProps {
  career: CareerState;
  onUpgradeBuilding: (id: HQBuildingId) => void;
}

export default function HQSection({ career, onUpgradeBuilding }: HQSectionProps) {
  const [selectedId, setSelectedId] = useState<HQBuildingId>('fabbrica');
  const team = getPlayerTeam(career);
  const selected = career.buildings.find((b) => b.id === selectedId) ?? career.buildings[0];

  const nextCost =
    selected.level < selected.maxLevel
      ? selected.upgradeCosts[selected.level - 1]
      : null;

  return (
    <div className="w-full h-full flex flex-col gap-2.5 p-3 lg:p-4 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div>
          <h1 className="font-display text-2xl lg:text-3xl font-bold text-white leading-none">
            Campus Sede HQ (Livelli 1–5)
          </h1>
          <p className="text-xs text-zinc-300 mt-1">
            Seleziona uno dei 9 edifici del campus per visualizzare i bonus e avviare i potenziamenti.
          </p>
        </div>
        <div className="text-xs font-mono-tabular bg-zinc-950/88 border border-white/10 rounded-xl px-3 py-1.5">
          Manutenzione Totale:{' '}
          <span className="text-rose-400 font-semibold">
            {formatMoney(career.buildings.reduce((s, b) => s + b.upkeepPerRace, 0))}/GP
          </span>
        </div>
      </div>

      <div className="flex-1 min-h-0 grid grid-cols-12 gap-3">
        {/* Clean 3x3 Grid Over Campus Background (Zero Overlaps) */}
        <div className="col-span-12 lg:col-span-8 relative rounded-2xl overflow-hidden border border-white/15 bg-zinc-950 flex flex-col min-h-0">
          <img
            src="/images/hq-campus.webp"
            alt="Campus HQ"
            className="absolute inset-0 w-full h-full object-cover pointer-events-none"
          />
          <div className="absolute inset-0 bg-zinc-950/50 pointer-events-none" />

          <div className="relative z-10 flex-1 min-h-0 overflow-y-auto panel-scroll p-3">
            <div className="grid grid-cols-3 gap-2.5 h-full min-h-[260px]">
              {career.buildings.map((b) => {
                const active = b.id === selected.id;
                return (
                  <button
                    key={b.id}
                    onClick={() => setSelectedId(b.id)}
                    className={`p-3 rounded-xl border text-left transition-colors flex flex-col justify-between gap-2 cursor-pointer ${
                      active
                        ? 'bg-orange-500/25 border-orange-400 text-white'
                        : 'bg-zinc-950/88 border-white/15 text-zinc-100 hover:border-orange-400/60 hover:bg-zinc-900/90'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-1.5">
                      <span className="text-xs font-bold leading-tight">{b.name}</span>
                      <span
                        className={`text-[10px] font-mono-tabular px-1.5 py-0.5 rounded font-bold shrink-0 ${
                          active ? 'bg-orange-500 text-zinc-950' : 'bg-zinc-800 text-zinc-200'
                        }`}
                      >
                        Lv.{b.level}
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      <div className="grid grid-cols-5 gap-1">
                        {[1, 2, 3, 4, 5].map((lv) => (
                          <div
                            key={lv}
                            className={`h-1.5 rounded-full ${
                              lv <= b.level
                                ? active
                                  ? 'bg-orange-400'
                                  : 'bg-emerald-500'
                                : 'bg-zinc-800'
                            }`}
                          />
                        ))}
                      </div>
                      <div className="flex items-center justify-between text-[10px] font-mono-tabular">
                        <span className="text-zinc-400">{formatMoney(b.upkeepPerRace)}/GP</span>
                        {b.upgradingDaysLeft > 0 ? (
                          <span className="text-amber-300 font-semibold">
                            Cantiere -{b.upgradingDaysLeft}g
                          </span>
                        ) : b.level >= b.maxLevel ? (
                          <span className="text-emerald-400 font-semibold">MAX</span>
                        ) : (
                          <span className="text-zinc-300">
                            Lv.{b.level + 1}: {formatMoney(b.upgradeCosts[b.level - 1])}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Selected Building Inspector (Compact & Full Internal Scroll) */}
        <div className="col-span-12 lg:col-span-4 bg-zinc-950/90 border border-white/10 rounded-2xl p-3 flex flex-col gap-2 min-h-0">
          <div className="flex-1 min-h-0 overflow-y-auto panel-scroll pr-1 space-y-2">
            <div className="flex items-center justify-between border-b border-white/10 pb-2">
              <div>
                <div className="text-[11px] text-orange-400 font-semibold flex items-center gap-1">
                  <Building2 className="w-3.5 h-3.5" />
                  Edificio Campus
                </div>
                <h2 className="font-display text-xl font-bold text-white leading-tight mt-0.5">
                  {selected.name}
                </h2>
              </div>
              <div className="text-right font-mono-tabular shrink-0">
                <div className="text-base font-bold text-white">
                  Lv.{selected.level}/{selected.maxLevel}
                </div>
              </div>
            </div>

            {/* Level pips */}
            <div className="grid grid-cols-5 gap-1.5">
              {[1, 2, 3, 4, 5].map((lv) => (
                <div
                  key={lv}
                  className={`h-1.5 rounded-full ${
                    lv <= selected.level ? 'bg-orange-500' : 'bg-zinc-800'
                  }`}
                />
              ))}
            </div>

            <div className="bg-zinc-900/75 border border-white/10 rounded-xl p-2.5 space-y-1">
              <div className="text-[11px] font-semibold text-zinc-300">Bonus Struttura</div>
              <p className="text-xs text-zinc-200 leading-snug">{selected.bonusSummary}</p>
            </div>

            <div className="space-y-1 text-xs bg-zinc-900/75 border border-white/10 rounded-xl p-2.5 font-mono-tabular">
              <div className="flex justify-between">
                <span className="text-zinc-400">Costo mantenimento</span>
                <span className="text-rose-300">{formatMoney(selected.upkeepPerRace)}/GP</span>
              </div>
              {nextCost !== null && (
                <>
                  <div className="flex justify-between">
                    <span className="text-zinc-400">Costo Livello {selected.level + 1}</span>
                    <span className="text-amber-300 font-semibold">{formatMoney(nextCost)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-400">Tempo cantiere</span>
                    <span className="text-white">{10 + selected.level * 4} giorni</span>
                  </div>
                </>
              )}
              <div className="flex justify-between">
                <span className="text-zinc-400">Budget disponibile</span>
                <span className="text-emerald-400 font-semibold">{formatMoney(team.budget)}</span>
              </div>
            </div>
          </div>

          <div className="pt-2 border-t border-white/10 shrink-0">
            {selected.level >= selected.maxLevel ? (
              <div className="w-full py-2.5 rounded-xl bg-emerald-950/60 border border-emerald-500/40 text-emerald-300 text-xs font-semibold flex items-center justify-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" />
                Livello Massimo Raggiunto
              </div>
            ) : selected.upgradingDaysLeft > 0 ? (
              <div className="w-full py-2.5 rounded-xl bg-amber-950/60 border border-amber-500/40 text-amber-300 text-xs font-semibold flex items-center justify-center gap-1.5 font-mono-tabular">
                <Clock className="w-4 h-4" />
                Ampliamento in corso ({selected.upgradingDaysLeft}g)
              </div>
            ) : (
              <button
                disabled={nextCost === null || team.budget < nextCost}
                onClick={() => onUpgradeBuilding(selected.id)}
                className="w-full py-2.5 px-4 rounded-xl bg-orange-500 hover:bg-orange-400 disabled:bg-zinc-800 disabled:text-zinc-500 text-zinc-950 font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:cursor-not-allowed"
              >
                <ArrowUpCircle className="w-4 h-4" />
                {nextCost !== null && team.budget < nextCost
                  ? 'Budget Insufficiente'
                  : `Potenzia a Lv.${selected.level + 1}`}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
