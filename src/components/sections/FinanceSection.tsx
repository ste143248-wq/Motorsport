import { useState } from 'react';
import { Award, Check, Handshake, Star, Target } from 'lucide-react';
import { CareerState, SponsorOffer } from '../../types/game';
import {
  calculateWeeklyFinancePreview,
  formatMoney,
  getBuildingLevel,
  getPlayerTeam,
} from '../../utils/careerEngine';

interface FinanceSectionProps {
  career: CareerState;
  onSelectTargetPos: (pos: number) => void;
  onSignSponsor: (slotIndex: number, offer: SponsorOffer) => void;
}

export default function FinanceSection({
  career,
  onSelectTargetPos,
  onSignSponsor,
}: FinanceSectionProps) {
  const team = getPlayerTeam(career);
  const fin = calculateWeeklyFinancePreview(career);
  const hospLevel = getBuildingLevel(career, 'ospitalita');
  const [activeSlot, setActiveSlot] = useState<number | null>(null);

  const slots = [0, 1, 2, 3, 4, 5];

  const getSlotSponsor = (idx: number) =>
    career.sponsors.find((s) => s.slotIndex === idx) ?? null;

  const isSlotFixed = (idx: number) => idx < 3;

  const availableForSlot =
    activeSlot !== null
      ? career.availableSponsors.filter((o) => {
          const kindOk = isSlotFixed(activeSlot) ? o.kind === 'FIXED' : o.kind === 'BONUS';
          const notActive = !career.sponsors.some((s) => s.offer.id === o.id);
          return kindOk && notActive;
        })
      : [];

  return (
    <div className="w-full h-full flex flex-col gap-3 p-4 lg:p-5 overflow-hidden">
      <div className="flex items-center justify-between shrink-0">
        <div>
          <h1 className="font-display text-2xl lg:text-3xl font-bold text-white leading-none">
            Finanze, Obiettivo Presidente & 6 Slot Sponsor
          </h1>
          <p className="text-xs text-zinc-300 mt-1">
            Bilancio per Gran Premio · Ospitalità Lv.{hospLevel} (sblocca sponsor fino a {Math.min(5, hospLevel + 1)} stelle)
          </p>
        </div>
        <div className="bg-zinc-950/85 border border-white/10 rounded-xl px-4 py-2 text-right">
          <div className="text-[11px] text-zinc-400">Saldo Attuale</div>
          <div className="text-base font-bold font-mono-tabular text-emerald-400">
            {formatMoney(team.budget)}
          </div>
        </div>
      </div>

      <div className="flex-1 min-h-0 grid grid-cols-12 gap-3">
        {/* Left: P&L + Chairman Target */}
        <div className="col-span-4 flex flex-col gap-3 min-h-0">
          {/* Per-Race Cashflow */}
          <div className="bg-zinc-950/85 border border-white/10 rounded-2xl p-4 space-y-2.5">
            <h2 className="text-xs font-semibold text-zinc-300 border-b border-white/10 pb-2">
              Bilancio Stimato per GP
            </h2>
            <div className="space-y-1.5 text-xs font-mono-tabular">
              <div className="flex justify-between">
                <span className="text-zinc-400">Sponsor Fissi</span>
                <span className="text-emerald-400">+{formatMoney(fin.fixedSponsors)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-400">Tour dei Box</span>
                <span className="text-emerald-400">+{formatMoney(fin.tourIncome)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-400">Premio FIA stimato</span>
                <span className="text-emerald-400">+{formatMoney(fin.basePrizeEst)}</span>
              </div>
              <div className="border-t border-white/10 my-1" />
              <div className="flex justify-between">
                <span className="text-zinc-400">Ingaggi Piloti</span>
                <span className="text-rose-400">-{formatMoney(fin.driverWages)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-400">Stipendi Staff</span>
                <span className="text-rose-400">-{formatMoney(fin.staffWages)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-400">Manutenzione HQ</span>
                <span className="text-rose-400">-{formatMoney(fin.hqUpkeep)}</span>
              </div>
              <div className="border-t border-white/10 pt-2 flex justify-between text-sm font-bold">
                <span className="text-white">Margine Netto / GP</span>
                <span className={fin.netEst >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                  {fin.netEst >= 0 ? '+' : ''}
                  {formatMoney(fin.netEst)}
                </span>
              </div>
            </div>
          </div>

          {/* Chairman Target Selector */}
          <div className="flex-1 bg-zinc-950/85 border border-white/10 rounded-2xl p-4 flex flex-col justify-between">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold text-zinc-300 flex items-center gap-1.5">
                  <Target className="w-3.5 h-3.5 text-rose-400" />
                  Obiettivo Stagionale Presidente
                </h2>
                <span className="text-xs font-mono-tabular text-white">
                  Fiducia {team.chairmanConfidence}%
                </span>
              </div>
              <p className="text-[11px] text-zinc-400">
                Scegli un traguardo ambizioso per aumentare i premi stagionali, oppure un obiettivo prudente per proteggere la panchina.
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                {[
                  { pos: 1, label: 'Titolo (1°)' },
                  { pos: 3, label: 'Podio (Top 3)' },
                  { pos: 6, label: 'Metà (Top 6)' },
                  { pos: 9, label: 'Salvezza (Top 9)' },
                ].map((opt) => (
                  <button
                    key={opt.pos}
                    onClick={() => onSelectTargetPos(opt.pos)}
                    className={`p-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                      team.seasonTargetPos === opt.pos
                        ? 'bg-rose-600 border-rose-500 text-white'
                        : 'bg-zinc-900 border-white/10 text-zinc-300 hover:bg-zinc-800'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Right: 6 Sponsor Slots + Market */}
        <div className="col-span-8 bg-zinc-950/85 border border-white/10 rounded-2xl p-4 flex flex-col gap-3 min-h-0">
          <div className="flex items-center justify-between shrink-0">
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <Handshake className="w-4 h-4 text-rose-400" />
              6 Slot Sponsor (3 Fissi a Gara + 3 Bonus Obiettivo)
            </h2>
            {activeSlot !== null && (
              <button
                onClick={() => setActiveSlot(null)}
                className="text-xs text-rose-400 hover:text-rose-300 cursor-pointer"
              >
                Chiudi Offerte Slot {activeSlot + 1}
              </button>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2.5 shrink-0">
            {slots.map((slotIdx) => {
              const sp = getSlotSponsor(slotIdx);
              const fixed = isSlotFixed(slotIdx);
              const selected = activeSlot === slotIdx;

              return (
                <button
                  key={slotIdx}
                  onClick={() => setActiveSlot(slotIdx)}
                  className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                    selected
                      ? 'bg-rose-600/20 border-rose-500'
                      : 'bg-zinc-900/75 border-white/10 hover:border-white/25'
                  }`}
                >
                  <div className="flex items-center justify-between text-[10px]">
                    <span className={fixed ? 'text-sky-400 font-semibold' : 'text-amber-400 font-semibold'}>
                      Slot {slotIdx + 1} · {fixed ? 'Fisso' : 'Bonus Gara'}
                    </span>
                    {sp && (
                      <span className="font-mono-tabular text-zinc-400">{sp.racesRemaining} GP</span>
                    )}
                  </div>
                  {sp ? (
                    <div className="mt-1.5">
                      <div className="text-xs font-bold text-white truncate">{sp.offer.name}</div>
                      <div className="text-[11px] font-mono-tabular text-emerald-400 mt-0.5">
                        +{formatMoney(sp.offer.fixedPerRace)}/GP
                      </div>
                      {sp.offer.kind === 'BONUS' && (
                        <div className="text-[10px] font-mono-tabular text-amber-300">
                          Bonus +{formatMoney(sp.offer.bonusAmount)} (Top {sp.offer.targetPosition})
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="mt-2 text-xs text-zinc-400">
                      Slot vuoto · Clicca per negoziare
                    </div>
                  )}
                </button>
              );
            })}
          </div>

          {/* Sponsor Offers Market */}
          <div className="flex-1 min-h-0 bg-zinc-900/55 border border-white/10 rounded-xl p-3 flex flex-col overflow-hidden">
            <div className="text-xs font-semibold text-zinc-300 pb-2 border-b border-white/10 shrink-0">
              {activeSlot !== null
                ? `Offerte Disponibili per Slot ${activeSlot + 1} (${isSlotFixed(activeSlot) ? 'Pagamento Fisso' : 'Bonus Posizione'})`
                : 'Seleziona uno dei 6 slot sopra per firmare o sostituire uno sponsor'}
            </div>

            <div className="flex-1 min-h-0 panel-scroll overflow-y-auto pt-2 grid grid-cols-2 gap-2">
              {availableForSlot.map((offer) => {
                const locked = hospLevel < offer.minHospitalityLevel;
                return (
                  <div
                    key={offer.id}
                    className={`p-3 rounded-xl border flex items-center justify-between gap-2 ${
                      locked
                        ? 'bg-zinc-950/60 border-white/5 opacity-55'
                        : 'bg-zinc-950/85 border-white/10'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold text-white truncate">{offer.name}</span>
                        <span className="flex items-center text-amber-400">
                          {Array.from({ length: offer.tierStars }).map((_, i) => (
                            <Star key={i} className="w-2.5 h-2.5 fill-amber-400" />
                          ))}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono-tabular text-emerald-400 mt-0.5">
                        {formatMoney(offer.fixedPerRace)}/GP
                        {offer.kind === 'BONUS' &&
                          ` · +${formatMoney(offer.bonusAmount)} (P≤${offer.targetPosition})`}
                      </div>
                      <div className="text-[10px] text-zinc-400">
                        Durata {offer.racesDuration} GP
                        {locked ? ` · Richiede Ospitalità Lv.${offer.minHospitalityLevel}` : ''}
                      </div>
                    </div>

                    <button
                      disabled={locked || activeSlot === null}
                      onClick={() => {
                        if (activeSlot !== null) {
                          onSignSponsor(activeSlot, offer);
                          setActiveSlot(null);
                        }
                      }}
                      className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:bg-zinc-800 disabled:text-zinc-500 text-white text-xs font-semibold shrink-0 cursor-pointer disabled:cursor-not-allowed flex items-center gap-1"
                    >
                      {locked ? (
                        <Award className="w-3.5 h-3.5" />
                      ) : (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          Firma
                        </>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
