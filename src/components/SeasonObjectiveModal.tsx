import { useState } from 'react';
import { CheckCircle2, ShieldCheck, Target, Trophy, X } from 'lucide-react';
import { CareerState } from '../types/game';
import {
  formatMoney,
  getPlayerTeam,
  getSeasonObjectiveOptions,
} from '../utils/careerEngine';

interface SeasonObjectiveModalProps {
  career: CareerState;
  onConfirm: (targetPos: number) => void;
  onClose: () => void;
}

export default function SeasonObjectiveModal({
  career,
  onConfirm,
  onClose,
}: SeasonObjectiveModalProps) {
  const team = getPlayerTeam(career);
  const options = getSeasonObjectiveOptions(team.tier);
  const [selectedTarget, setSelectedTarget] = useState<number>(
    options.some((o) => o.targetPos === team.seasonTargetPos)
      ? team.seasonTargetPos
      : 6
  );

  const chosen = options.find((o) => o.targetPos === selectedTarget) ?? options[1];

  return (
    <div className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3">
      <div className="w-full max-w-3xl bg-[#0e1218] border border-orange-500/45 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-4 py-3 bg-zinc-950/95 border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-orange-500/20 border border-orange-400/40 flex items-center justify-center shrink-0">
              <Target className="w-5 h-5 text-orange-400" />
            </div>
            <div className="min-w-0">
              <div className="text-[10px] uppercase tracking-wider font-bold text-orange-400">
                Mandato del Presidente · Stagione {career.season} · {team.tier}
              </div>
              <h2 className="text-sm sm:text-base font-bold text-white truncate">
                Budget Stagionale Presidente — Scegli l’Obiettivo di {team.name}
              </h2>
            </div>
          </div>
          <button
            onClick={onClose}
            title="Chiudi temporaneamente"
            aria-label="Chiudi"
            className="w-7 h-7 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-zinc-300 flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 space-y-3 overflow-y-auto">
          <p className="text-xs text-zinc-300 leading-relaxed">
            Seleziona il piazzamento costruttori che ti impegni a raggiungere in questa stagione.
            Il relativo <strong className="text-emerald-400">Budget Stagionale Presidente</strong> verrà
            accreditato immediatamente sul tuo saldo attuale (
            <strong className="text-white font-mono-tabular">{formatMoney(team.budget)}</strong>)
            e registrato in Finanze.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {options.map((opt) => {
              const active = selectedTarget === opt.targetPos;
              const isTitle = opt.targetPos === 1;
              return (
                <button
                  key={opt.targetPos}
                  onClick={() => setSelectedTarget(opt.targetPos)}
                  className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between gap-2 ${
                    active
                      ? 'bg-orange-500/20 border-orange-400 ring-1 ring-orange-400/60'
                      : 'bg-zinc-900/75 border-white/10 hover:border-white/30'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      {isTitle ? (
                        <Trophy className="w-4 h-4 text-amber-400 shrink-0" />
                      ) : (
                        <ShieldCheck className="w-4 h-4 text-orange-400 shrink-0" />
                      )}
                      <span className="text-xs sm:text-sm font-bold text-white leading-tight">
                        {opt.label}
                      </span>
                    </div>
                    {active && <CheckCircle2 className="w-4 h-4 text-orange-400 shrink-0" />}
                  </div>

                  <p className="text-[11px] text-zinc-400 leading-snug">{opt.description}</p>

                  <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-2">
                    <span className="text-[10px] uppercase tracking-wider text-zinc-400 font-semibold">
                      Budget immediato
                    </span>
                    <span className="text-sm sm:text-base font-mono-tabular font-extrabold text-emerald-400">
                      +{formatMoney(opt.bonusGrant)}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Footer CTA */}
        <div className="px-4 py-3 bg-zinc-950/95 border-t border-white/10 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="text-xs text-zinc-300 font-mono-tabular">
            Nuovo saldo stimato:{' '}
            <strong className="text-emerald-400 text-sm">
              {formatMoney(team.budget + chosen.bonusGrant)}
            </strong>
          </div>
          <button
            onClick={() => onConfirm(chosen.targetPos)}
            className="px-4 py-2 rounded-xl bg-orange-500 hover:bg-orange-400 text-zinc-950 text-xs sm:text-sm font-extrabold uppercase tracking-wide flex items-center gap-1.5 cursor-pointer transition-colors shadow-lg"
          >
            <CheckCircle2 className="w-4 h-4" />
            CONFERMA OBIETTIVO E INCASSA
          </button>
        </div>
      </div>
    </div>
  );
}
