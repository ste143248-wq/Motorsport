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
    <div className="w-full h-full flex flex-col gap-3 p-4 lg:p-5 overflow-hidden">
      <div className="flex items-center justify-between shrink-0">
        <div>
          <h1 className="font-display text-2xl lg:text-3xl font-bold text-white leading-none">
            Campus Sede HQ (Livelli 1–5)
          </h1>
          <p className="text-xs text-zinc-300 mt-1">
            Seleziona un edificio sulla mappa del campus per potenziare le infrastrutture della scuderia
          </p>
        </div>
        <div className="text-xs font-mono-tabular bg-zinc-950/85 border border-white/10 rounded-xl px-3.5 py-2">
          Manutenzione Totale:{' '}
          <span className="text-rose-400 font-semibold">
            {formatMoney(career.buildings.reduce((s, b) => s + b.upkeepPerRace, 0))}/GP
          </span>
        </div>
      </div>

      <div className="flex-1 min-h-0 grid grid-cols-12 gap-3">
        {/* Interactive Campus Map Overlay */}
        <div className="col-span-8 relative rounded-2xl overflow-hidden border border-white/15 bg-zinc-950">
          <img
            src="/images/hq-campus.webp"
            alt="Campus HQ"
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-zinc-950/30" />

          {career.buildings.map((b) => {
            const active = b.id === selected.id;
            return (
              <button
                key={b.id}
                onClick={() => setSelectedId(b.id)}
                style={{ left: `${b.mapCoords.x}%`, top: `${b.mapCoords.y}%` }}
                className={`absolute -translate-x-1/2 -translate-y-1/2 px-2.5 py-1.5 rounded-xl border text-left transition-transform cursor-pointer ${
                  active
                    ? 'bg-rose-600 border-white text-white scale-105 z-20'
                    : 'bg-zinc-950/88 border-white/20 text-zinc-100 hover:border-rose-400 z-10'
                }`}
              >
                <div className="flex items-center gap-1.5 whitespace-nowrap">
                  <span className="text-[11px] font-bold">{b.name}</span>
                  <span className="text-[10px] font-mono-tabular px-1.5 py-0.5 rounded bg-black/40">
                    Lv.{b.level}
                  </span>
                </div>
                {b.upgradingDaysLeft > 0 && (
                  <div className="text-[10px] text-amber-300 font-mono-tabular mt-0.5">
                    Lavori: -{b.upgradingDaysLeft}g
                  </div>
                )}
              </button>
            );
          })}
        </div>

        {/* Selected Building Inspector */}
        <div className="col-span-4 bg-zinc-950/88 border border-white/10 rounded-2xl p-4 flex flex-col justify-between min-h-0">
          <div className="space-y-3 overflow-y-auto panel-scroll pr-1">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div>
                <div className="text-xs text-rose-400 font-semibold flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5" />
                  Edificio Campus
                </div>
                <h2 className="font-display text-2xl font-bold text-white mt-0.5">
                  {selected.name}
                </h2>
              </div>
              <div className="text-right font-mono-tabular">
                <div className="text-lg font-bold text-white">
                  Lv.{selected.level}/{selected.maxLevel}
                </div>
              </div>
            </div>

            {/* Level pips */}
            <div className="grid grid-cols-5 gap-1.5">
              {[1, 2, 3, 4, 5].map((lv) => (
                <div
                  key={lv}
                  className={`h-2 rounded-full ${
                    lv <= selected.level ? 'bg-rose-500' : 'bg-zinc-800'
                  }`}
                />
              ))}
            </div>

            <div className="bg-zinc-900/75 border border-white/10 rounded-xl p-3 space-y-1.5">
              <div className="text-xs font-semibold text-zinc-300">Bonus Struttura</div>
              <p className="text-xs text-zinc-200 leading-relaxed">{selected.bonusSummary}</p>
            </div>

            <div className="space-y-1.5 text-xs bg-zinc-900/75 border border-white/10 rounded-xl p-3 font-mono-tabular">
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
            </div>

            {/* Quick Building Switcher Pills for Touch Convenience */}
            <div className="space-y-1.5">
              <div className="text-[11px] text-zinc-400">Tutti gli Edifici (9)</div>
              <div className="grid grid-cols-3 gap-1">
                {career.buildings.map((b) => (
                  <button
                    key={b.id}
                    onClick={() => setSelectedId(b.id)}
                    className={`px-2 py-1 rounded text-[10px] font-medium truncate border cursor-pointer ${
                      b.id === selected.id
                        ? 'bg-rose-600 border-rose-500 text-white'
                        : 'bg-zinc-900 border-white/10 text-zinc-300'
                    }`}
                  >
                    {b.name} ({b.level})
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-white/10 shrink-0">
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
                className="w-full py-3 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:bg-zinc-800 disabled:text-zinc-500 text-white font-semibold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:cursor-not-allowed"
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
