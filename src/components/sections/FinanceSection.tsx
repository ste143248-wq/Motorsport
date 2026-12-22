import { useEffect, useState } from 'react';
import { Check, Handshake, Lock, Sparkles, Star, Target, Wallet } from 'lucide-react';
import { CareerState, SponsorOffer } from '../../types/game';
import {
  calculateWeeklyFinancePreview,
  canSignSponsorOffer,
  formatMoney,
  getPlayerTeam,
  getSeasonLedger,
  getTeamCommercialAppeal,
} from '../../utils/careerEngine';
import FullscreenSectionShell from '../FullscreenSectionShell';

interface FinanceSectionProps {
  career: CareerState;
  viewMode?: 'FINANCE' | 'SPONSORS';
  onSelectTargetPos: (pos: number) => void;
  onSignSponsor: (slotIndex: number, offer: SponsorOffer) => void;
  onClose: () => void;
}

export default function FinanceSection({
  career,
  viewMode = 'FINANCE',
  onSelectTargetPos,
  onSignSponsor,
  onClose,
}: FinanceSectionProps) {
  const team = getPlayerTeam(career);
  const fin = calculateWeeklyFinancePreview(career);
  const seasonLedger = getSeasonLedger(career);
  const lastRace = career.lastRaceLedger ?? null;
  const appeal = getTeamCommercialAppeal(career);

  const [activeSlot, setActiveSlot] = useState<number | null>(0);
  const [currentView, setCurrentView] = useState<'FINANCE' | 'SPONSORS'>(viewMode);
  const [gpColumnMode, setGpColumnMode] = useState<'ESTIMATE' | 'LAST_GP'>(
    lastRace ? 'LAST_GP' : 'ESTIMATE'
  );

  useEffect(() => {
    setCurrentView(viewMode);
  }, [viewMode]);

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

  // Complete Accounting Ledger rows (Per-GP & Cumulative Season)
  const useLastGp = gpColumnMode === 'LAST_GP' && lastRace !== null;

  const incomeRows = [
    {
      label: 'Budget Presidente',
      perGp: 0,
      season: seasonLedger.income.chairmanBudget,
    },
    {
      label: 'Bonus Firma Upfront',
      perGp: 0,
      season: seasonLedger.income.sponsorUpfront,
    },
    {
      label: 'Sponsor Fissi (Slot 1-3)',
      perGp: useLastGp ? lastRace!.income.sponsorFixed : fin.fixedSponsors,
      season: seasonLedger.income.sponsorFixed,
    },
    {
      label: 'Bonus Obiettivi Sponsor (Slot 4-6)',
      perGp: useLastGp ? lastRace!.income.sponsorBonus : 0,
      perGpHint: !useLastGp && fin.potentialBonusSponsors > 0 ? `max +${formatMoney(fin.potentialBonusSponsors)}` : undefined,
      season: seasonLedger.income.sponsorBonus,
    },
    {
      label: 'Tour dei Box HQ',
      perGp: useLastGp ? lastRace!.income.tourBox : fin.tourIncome,
      season: seasonLedger.income.tourBox,
    },
    {
      label: 'Premi GP & Diritti TV GMA',
      perGp: useLastGp ? lastRace!.income.prizesAndTv : fin.prizesAndTvEst,
      season: seasonLedger.income.prizesAndTv,
    },
  ];

  const expenseRows = [
    {
      label: 'Costruzione Telaio Base',
      perGp: 0,
      season: seasonLedger.expenses.chassisCost,
    },
    {
      label: 'Stipendi Piloti',
      perGp: useLastGp ? lastRace!.expenses.driverWages : fin.driverWages,
      season: seasonLedger.expenses.driverWages,
    },
    {
      label: 'Stipendi Staff & Meccanici',
      perGp: useLastGp ? lastRace!.expenses.staffAndCrewWages : fin.staffAndCrewWages,
      season: seasonLedger.expenses.staffAndCrewWages,
    },
    {
      label: 'Manutenzione HQ',
      perGp: useLastGp ? lastRace!.expenses.hqUpkeep : fin.hqUpkeep,
      season: seasonLedger.expenses.hqUpkeep,
    },
    {
      label: 'Trasferte GP',
      perGp: useLastGp ? lastRace!.expenses.raceTravel : fin.raceTravel,
      season: seasonLedger.expenses.raceTravel,
    },
    {
      label: 'Sviluppo Componenti',
      perGp: 0,
      season: seasonLedger.expenses.partDesign,
    },
    {
      label: 'Potenziamento HQ',
      perGp: 0,
      season: seasonLedger.expenses.hqUpgrade,
    },
  ];

  const totalGpIncome = incomeRows.reduce((s, r) => s + r.perGp, 0);
  const totalGpExpenses = expenseRows.reduce((s, r) => s + r.perGp, 0);
  const netGp = totalGpIncome - totalGpExpenses;

  const totalSeasonIncome = incomeRows.reduce((s, r) => s + r.season, 0);
  const totalSeasonExpenses = expenseRows.reduce((s, r) => s + r.season, 0);
  const netSeason = totalSeasonIncome - totalSeasonExpenses;

  return (
    <FullscreenSectionShell
      title={currentView === 'SPONSORS' ? 'Sponsor & Offerte' : 'Finanze Scuderia'}
      icon={currentView === 'SPONSORS' ? Handshake : Wallet}
      budget={team.budget}
      backgroundImage="/images/paddock-hospitality.webp"
      onClose={onClose}
      headerLeftExtra={
        <div className="flex items-center gap-1 bg-zinc-900/90 border border-white/10 rounded-lg p-0.5">
          <button
            onClick={() => setCurrentView('FINANCE')}
            className={`px-2.5 py-0.5 rounded text-[11px] font-medium flex items-center gap-1 cursor-pointer ${
              currentView === 'FINANCE'
                ? 'bg-orange-500 text-zinc-950 font-semibold'
                : 'text-zinc-300 hover:text-white'
            }`}
          >
            <Wallet className="w-3 h-3" />
            Registro Contabile
          </button>
          <button
            onClick={() => setCurrentView('SPONSORS')}
            className={`px-2.5 py-0.5 rounded text-[11px] font-medium flex items-center gap-1 cursor-pointer ${
              currentView === 'SPONSORS'
                ? 'bg-orange-500 text-zinc-950 font-semibold'
                : 'text-zinc-300 hover:text-white'
            }`}
          >
            <Handshake className="w-3 h-3" />
            Sponsor ({career.sponsors.length}/6)
          </button>
        </div>
      }
      headerRightExtra={
        <div className="hidden sm:flex items-center gap-2.5 text-[11px] text-zinc-300 whitespace-nowrap font-mono-tabular">
          <span>
            Ospitalità <strong className="text-white">Lv.{appeal.hospLevel}</strong>
          </span>
          <span className="text-zinc-600">·</span>
          <span>
            Attrattività <strong className="text-amber-300">{appeal.commercialScore}%</strong>
          </span>
          <span className="text-zinc-600">·</span>
          <span className="text-orange-300 font-semibold">Max {appeal.unlockedStars}★</span>
        </div>
      }
    >
      <div className="flex-1 min-h-0 p-3 grid grid-cols-12 gap-3 overflow-hidden">
        {/* LEFT COLUMN: COMPLETE ACCOUNTING LEDGER + CHAIRMAN OBJECTIVE */}
        <div
          className={`${
            currentView === 'FINANCE' ? 'col-span-12 lg:col-span-7' : 'col-span-12 lg:col-span-5'
          } min-h-0 overflow-y-auto panel-scroll pr-1 flex flex-col gap-2.5`}
        >
          <div className="bg-zinc-950/90 border border-white/10 rounded-2xl p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2">
              <div>
                <h2 className="text-sm font-bold text-white flex items-center gap-1.5">
                  <Wallet className="w-4 h-4 text-orange-400" />
                  Registro Contabile Completo · {team.tier}
                </h2>
                <p className="text-[10px] text-zinc-400">
                  Tutte le voci di entrata e uscita per singolo GP e cumulative Stagione {career.season}
                </p>
              </div>

              <div className="flex items-center gap-1 bg-zinc-900 border border-white/10 rounded-lg p-0.5 text-[10px]">
                <button
                  onClick={() => setGpColumnMode('ESTIMATE')}
                  className={`px-2 py-0.5 rounded cursor-pointer font-semibold ${
                    !useLastGp ? 'bg-orange-500 text-zinc-950' : 'text-zinc-300 hover:text-white'
                  }`}
                >
                  Stima GP
                </button>
                <button
                  disabled={!lastRace}
                  onClick={() => setGpColumnMode('LAST_GP')}
                  className={`px-2 py-0.5 rounded cursor-pointer font-semibold disabled:opacity-40 disabled:cursor-not-allowed ${
                    useLastGp ? 'bg-orange-500 text-zinc-950' : 'text-zinc-300 hover:text-white'
                  }`}
                >
                  Ultimo GP
                </button>
              </div>
            </div>

            {/* Table Header */}
            <div className="grid grid-cols-12 text-[10px] uppercase tracking-wider text-zinc-400 font-semibold px-1.5 pb-1 border-b border-white/10">
              <div className="col-span-6">Voce Contabile</div>
              <div className="col-span-3 text-right">{useLastGp ? 'Ultimo GP' : 'Stima / GP'}</div>
              <div className="col-span-3 text-right">Stagione {career.season}</div>
            </div>

            {/* ENTRATE */}
            <div className="space-y-1">
              <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-400 px-1.5">
                Entrate
              </div>
              {incomeRows.map((row) => (
                <div
                  key={row.label}
                  className="grid grid-cols-12 items-center px-1.5 py-0.5 rounded hover:bg-white/[0.03] text-xs font-mono-tabular"
                >
                  <div className="col-span-6 text-zinc-300 font-sans text-[11px] truncate pr-2">
                    {row.label}
                    {row.perGpHint && (
                      <span className="ml-1.5 text-[9px] text-amber-300">({row.perGpHint})</span>
                    )}
                  </div>
                  <div className="col-span-3 text-right text-emerald-400 text-[11px]">
                    {row.perGp > 0 ? `+${formatMoney(row.perGp)}` : '—'}
                  </div>
                  <div className="col-span-3 text-right text-emerald-300 font-semibold text-[11px]">
                    {row.season > 0 ? `+${formatMoney(row.season)}` : '€0'}
                  </div>
                </div>
              ))}
              <div className="grid grid-cols-12 items-center px-1.5 pt-1 border-t border-white/10 text-[11px] font-mono-tabular font-bold">
                <div className="col-span-6 text-emerald-300 font-sans">Totale Entrate</div>
                <div className="col-span-3 text-right text-emerald-400">+{formatMoney(totalGpIncome)}</div>
                <div className="col-span-3 text-right text-emerald-300">+{formatMoney(totalSeasonIncome)}</div>
              </div>
            </div>

            {/* USCITE */}
            <div className="space-y-1 pt-1">
              <div className="text-[10px] font-bold uppercase tracking-wider text-rose-400 px-1.5">
                Uscite
              </div>
              {expenseRows.map((row) => (
                <div
                  key={row.label}
                  className="grid grid-cols-12 items-center px-1.5 py-0.5 rounded hover:bg-white/[0.03] text-xs font-mono-tabular"
                >
                  <div className="col-span-6 text-zinc-300 font-sans text-[11px] truncate pr-2">
                    {row.label}
                  </div>
                  <div className="col-span-3 text-right text-rose-400 text-[11px]">
                    {row.perGp > 0 ? `-${formatMoney(row.perGp)}` : '—'}
                  </div>
                  <div className="col-span-3 text-right text-rose-300 font-semibold text-[11px]">
                    {row.season > 0 ? `-${formatMoney(row.season)}` : '€0'}
                  </div>
                </div>
              ))}
              <div className="grid grid-cols-12 items-center px-1.5 pt-1 border-t border-white/10 text-[11px] font-mono-tabular font-bold">
                <div className="col-span-6 text-rose-300 font-sans">Totale Uscite</div>
                <div className="col-span-3 text-right text-rose-400">-{formatMoney(totalGpExpenses)}</div>
                <div className="col-span-3 text-right text-rose-300">-{formatMoney(totalSeasonExpenses)}</div>
              </div>
            </div>

            {/* NET MARGIN FOOTER */}
            <div className="grid grid-cols-12 items-center px-2 py-2 rounded-xl bg-zinc-900/90 border border-white/10 text-xs font-mono-tabular font-bold">
              <div className="col-span-6 text-white font-sans">Bilancio Netto</div>
              <div className={`col-span-3 text-right ${netGp >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                {netGp >= 0 ? '+' : ''}
                {formatMoney(netGp)}
              </div>
              <div className={`col-span-3 text-right ${netSeason >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                {netSeason >= 0 ? '+' : ''}
                {formatMoney(netSeason)}
              </div>
            </div>
          </div>

          {/* Chairman Target Card */}
          <div className="bg-zinc-950/90 border border-white/10 rounded-2xl p-3 space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
                <Target className="w-3.5 h-3.5 text-orange-400" />
                Obiettivo Stagionale Presidente
              </h2>
              <span className="text-xs font-mono-tabular text-white">
                Fiducia <strong className="text-emerald-400">{team.chairmanConfidence}%</strong>
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {[
                { pos: 1, label: 'Titolo (1°)' },
                { pos: 3, label: 'Podio (Top 3)' },
                { pos: 6, label: 'Metà (Top 6)' },
                { pos: 9, label: 'Salvezza (Top 9)' },
              ].map((opt) => (
                <button
                  key={opt.pos}
                  onClick={() => onSelectTargetPos(opt.pos)}
                  className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                    team.seasonTargetPos === opt.pos
                      ? 'bg-orange-500 border-orange-400 text-zinc-950'
                      : 'bg-zinc-900 border-white/10 text-zinc-300 hover:bg-zinc-800'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: 6 SPONSOR SLOTS (3 FIXED LONG-TERM + 3 HIGH-BONUS SHORT) */}
        <div
          className={`${
            currentView === 'FINANCE' ? 'col-span-12 lg:col-span-5' : 'col-span-12 lg:col-span-7'
          } min-h-0 bg-zinc-950/90 border border-white/10 rounded-2xl p-3.5 flex flex-col gap-2.5 overflow-hidden`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <Handshake className="w-4 h-4 text-orange-400" />
              6 Slot Sponsor ({team.tier})
            </h2>
            <div className="flex items-center gap-2 text-[10px] text-zinc-400">
              <span className="text-sky-400 font-semibold">Slot 1–3: Fissi 6–12 GP</span>
              <span>·</span>
              <span className="text-amber-400 font-semibold">Slot 4–6: Bonus 3–5 GP (€0 se mancato)</span>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 shrink-0">
            {slots.map((slotIdx) => {
              const sp = getSlotSponsor(slotIdx);
              const fixed = isSlotFixed(slotIdx);
              const selected = activeSlot === slotIdx;

              return (
                <button
                  key={slotIdx}
                  onClick={() => setActiveSlot(slotIdx)}
                  className={`p-2 rounded-xl border text-left transition-colors cursor-pointer ${
                    selected
                      ? 'bg-orange-500/20 border-orange-500'
                      : 'bg-zinc-900/75 border-white/10 hover:border-white/25'
                  }`}
                >
                  <div className="flex items-center justify-between text-[10px]">
                    <span className={fixed ? 'text-sky-400 font-semibold' : 'text-amber-400 font-semibold'}>
                      Slot {slotIdx + 1} · {fixed ? 'Fisso' : 'Bonus'}
                    </span>
                    {sp && (
                      <span className="font-mono-tabular text-zinc-400">{sp.racesRemaining} GP</span>
                    )}
                  </div>
                  {sp ? (
                    <div className="mt-1">
                      <div className="text-xs font-bold text-white truncate">{sp.offer.name}</div>
                      {sp.offer.kind === 'FIXED' ? (
                        <div className="text-[11px] font-mono-tabular text-emerald-400">
                          +{formatMoney(sp.offer.fixedPerRace)}/GP
                        </div>
                      ) : (
                        <div className="text-[10px] font-mono-tabular text-amber-300 font-semibold">
                          +{formatMoney(sp.offer.bonusAmount)} (P≤{sp.offer.targetPosition})
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="mt-1.5 text-[11px] text-zinc-400 flex items-center gap-1">
                      <Sparkles className="w-3 h-3 text-zinc-500" />
                      Vuoto · Negozia
                    </div>
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex-1 min-h-0 bg-zinc-900/55 border border-white/10 rounded-xl p-2.5 flex flex-col overflow-hidden">
            <div className="flex items-center justify-between text-xs font-semibold text-zinc-300 pb-2 border-b border-white/10 shrink-0">
              <span>
                {activeSlot !== null
                  ? `Offerte Slot ${activeSlot + 1} (${
                      isSlotFixed(activeSlot)
                        ? 'Fisso Garantito + Upfront'
                        : 'Solo Bonus Obiettivo · €0 Fisso'
                    })`
                  : 'Seleziona uno slot sponsor'}
              </span>
              <span className="text-[10px] text-zinc-400 font-mono-tabular">
                Osp. Lv.{appeal.hospLevel} · Attr. {appeal.commercialScore}%
              </span>
            </div>

            <div className="flex-1 min-h-0 panel-scroll overflow-y-auto pt-2 grid grid-cols-1 sm:grid-cols-2 gap-2">
              {availableForSlot.map((offer) => {
                const eligibility = canSignSponsorOffer(career, offer);
                const locked = !eligibility.allowed;
                return (
                  <div
                    key={offer.id}
                    className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 ${
                      locked
                        ? 'bg-zinc-950/60 border-white/5 opacity-55'
                        : 'bg-zinc-950/88 border-white/10'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold text-white truncate">{offer.name}</span>
                        <span className="flex items-center text-amber-400 shrink-0">
                          {Array.from({ length: offer.tierStars }).map((_, i) => (
                            <Star key={i} className="w-2.5 h-2.5 fill-amber-400" />
                          ))}
                        </span>
                      </div>

                      {offer.kind === 'FIXED' ? (
                        <div className="text-[11px] font-mono-tabular text-emerald-400 mt-0.5">
                          +{formatMoney(offer.fixedPerRace)}/GP
                          {(offer.upfrontBonus ?? 0) > 0 && (
                            <span className="text-sky-300">
                              {' '}
                              · +{formatMoney(offer.upfrontBonus!)} subito
                            </span>
                          )}
                        </div>
                      ) : (
                        <div className="text-[11px] font-mono-tabular text-amber-300 mt-0.5">
                          +{formatMoney(offer.bonusAmount)} (P≤{offer.targetPosition}) · €0 fisso
                        </div>
                      )}

                      <div className="text-[10px] text-zinc-400 truncate">
                        Durata {offer.racesDuration} GP
                        {locked && eligibility.reason ? ` · ${eligibility.reason}` : ''}
                      </div>
                    </div>

                    <button
                      disabled={locked || activeSlot === null}
                      onClick={() => {
                        if (activeSlot !== null) {
                          onSignSponsor(activeSlot, offer);
                        }
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-orange-500 hover:bg-orange-400 disabled:bg-zinc-800 disabled:text-zinc-500 text-zinc-950 text-xs font-bold shrink-0 cursor-pointer disabled:cursor-not-allowed flex items-center gap-1"
                    >
                      {locked ? (
                        <Lock className="w-3.5 h-3.5" />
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
    </FullscreenSectionShell>
  );
}
