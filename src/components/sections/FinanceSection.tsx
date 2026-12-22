import { useEffect, useMemo, useState } from 'react';
import { Check, Handshake, Lock, Sparkles, Star, Target, Wallet } from 'lucide-react';
import { CareerState, SponsorOffer } from '../../types/game';
import {
  calculateWeeklyFinancePreview,
  canSignSponsorOffer,
  formatMoney,
  getPlayerTeam,
  getSeasonLedger,
  getSponsorObjectiveText,
  getTeamCommercialAppeal,
} from '../../utils/careerEngine';
import FullscreenSectionShell from '../FullscreenSectionShell';

interface FinanceSectionProps {
  career: CareerState;
  viewMode?: 'FINANCE' | 'SPONSORS';
  onSignSponsor: (slotIndex: number, offer: SponsorOffer) => void;
  onClose: () => void;
}

export default function FinanceSection({
  career,
  viewMode = 'FINANCE',
  onSignSponsor,
  onClose,
}: FinanceSectionProps) {
  const team = getPlayerTeam(career);
  const fin = calculateWeeklyFinancePreview(career);
  const seasonLedger = getSeasonLedger(career);
  const lastRace = career.lastRaceLedger ?? null;
  const appeal = getTeamCommercialAppeal(career);

  const findFirstEmptySlot = () => {
    for (let i = 0; i < 6; i++) {
      if (!career.sponsors.some((s) => s.slotIndex === i)) return i;
    }
    return 0;
  };

  const [activeSlot, setActiveSlot] = useState<number>(findFirstEmptySlot);
  const [currentView, setCurrentView] = useState<'FINANCE' | 'SPONSORS'>(viewMode);
  const [gpColumnMode, setGpColumnMode] = useState<'ESTIMATE' | 'LAST_GP'>(
    lastRace ? 'LAST_GP' : 'ESTIMATE'
  );

  useEffect(() => {
    setCurrentView(viewMode);
    if (viewMode === 'SPONSORS') {
      setActiveSlot(findFirstEmptySlot());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewMode]);

  const fixedSlots = [0, 1, 2];
  const bonusSlots = [3, 4, 5];

  const getSlotSponsor = (idx: number) =>
    career.sponsors.find((s) => s.slotIndex === idx) ?? null;

  const isSlotFixed = (idx: number) => idx < 3;

  // Build the 3 side-by-side sponsor offers shown for the selected slot
  const topOffersForSlot = useMemo(() => {
    const matching = career.availableSponsors.filter((o) => {
      const kindOk = isSlotFixed(activeSlot) ? o.kind === 'FIXED' : o.kind === 'BONUS';
      const notActive = !career.sponsors.some((s) => s.offer.id === o.id);
      return kindOk && notActive;
    });

    const unlocked = matching.filter((o) => canSignSponsorOffer(career, o).allowed);
    const locked = matching.filter((o) => !canSignSponsorOffer(career, o).allowed);

    // Prioritize highest-value unlocked offers, filling remaining slots with next locked previews if needed
    const sortedUnlocked = [...unlocked].sort((a, b) => b.tierStars - a.tierStars);
    return [...sortedUnlocked, ...locked].slice(0, 3);
  }, [career, activeSlot]);

  // Complete Accounting Ledger rows (Per-GP & Cumulative Season)
  const useLastGp = gpColumnMode === 'LAST_GP' && lastRace !== null;

  const incomeRows = [
    {
      label: 'Budget Stagionale Presidente',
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
      perGpHint:
        !useLastGp && fin.potentialBonusSponsors > 0
          ? `max +${formatMoney(fin.potentialBonusSponsors)}`
          : undefined,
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

  const activeSlotSponsor = getSlotSponsor(activeSlot);
  const activeSlotFixed = isSlotFixed(activeSlot);
  const freeSlots = Math.max(0, 6 - career.sponsors.length);

  const renderSponsorSlotCard = (slotIdx: number) => {
    const sp = getSlotSponsor(slotIdx);
    const fixed = isSlotFixed(slotIdx);
    const selected = activeSlot === slotIdx;

    return (
      <button
        key={slotIdx}
        onClick={() => setActiveSlot(slotIdx)}
        className={`py-1.5 px-2.5 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between gap-0.5 ${
          selected
            ? 'bg-orange-500/20 border-orange-400 ring-1 ring-orange-400/50'
            : sp
              ? 'bg-zinc-900/85 border-white/12 hover:border-white/30'
              : 'bg-zinc-900/55 border-dashed border-amber-400/45 hover:border-amber-400/80 hover:bg-zinc-900/80'
        }`}
      >
        <div className="flex items-center justify-between gap-2 text-[10px] leading-tight">
          <span className={fixed ? 'text-sky-400 font-bold uppercase tracking-wide' : 'text-amber-400 font-bold uppercase tracking-wide'}>
            Slot {slotIdx + 1} · {fixed ? 'Fisso' : 'Bonus'}
          </span>
          {sp ? (
            <span className="px-1.5 py-0 rounded bg-zinc-950/90 border border-white/10 font-mono-tabular font-semibold text-zinc-200">
              {sp.racesRemaining} GP
            </span>
          ) : (
            <span className="px-1.5 py-0 rounded bg-amber-500/20 text-amber-300 font-semibold">
              Libero
            </span>
          )}
        </div>

        {sp ? (
          <div className="space-y-0.5 min-w-0">
            <div className="flex items-baseline justify-between gap-2 min-w-0">
              <div className="text-xs font-bold text-white truncate">{sp.offer.name}</div>
              <div className="text-[11px] font-mono-tabular shrink-0">
                {sp.offer.kind === 'FIXED' ? (
                  <span className="text-emerald-400 font-semibold">
                    +{formatMoney(sp.offer.fixedPerRace)}/GP
                  </span>
                ) : (
                  <span className="text-amber-300 font-semibold">
                    +{formatMoney(sp.offer.bonusAmount)}/GP
                  </span>
                )}
              </div>
            </div>
            <div className="flex items-center justify-between gap-1.5 text-[10px] leading-tight">
              <span className="text-sky-300 font-mono-tabular shrink-0">
                Firma: {(sp.offer.upfrontBonus ?? 0) > 0 ? `+${formatMoney(sp.offer.upfrontBonus!)}` : '€0'}
              </span>
              <span
                className={`truncate ${
                  sp.offer.kind === 'FIXED' ? 'text-zinc-400' : 'text-amber-200 font-semibold'
                }`}
              >
                {getSponsorObjectiveText(sp.offer)}
              </span>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-300 leading-tight py-1">
            <Sparkles className="w-3 h-3 shrink-0" />
            <span>Vuoto · Negozia</span>
          </div>
        )}
      </button>
    );
  };

  return (
    <FullscreenSectionShell
      title={currentView === 'SPONSORS' ? 'Sponsor & Contratti' : 'Finanze Scuderia'}
      icon={currentView === 'SPONSORS' ? Handshake : Wallet}
      budget={team.budget}
      backgroundImage="/images/paddock-hospitality.webp"
      onClose={onClose}
      headerLeftExtra={
        currentView === 'FINANCE' ? (
          <div className="flex items-center gap-1 bg-zinc-900/90 border border-white/10 rounded-lg p-0.5">
            <button
              onClick={() => setCurrentView('FINANCE')}
              className="px-2.5 py-0.5 rounded text-[11px] font-semibold flex items-center gap-1 cursor-pointer bg-orange-500 text-zinc-950"
            >
              <Wallet className="w-3 h-3" />
              Registro Contabile
            </button>
            <button
              onClick={() => setCurrentView('SPONSORS')}
              className="px-2.5 py-0.5 rounded text-[11px] font-medium flex items-center gap-1 cursor-pointer text-zinc-300 hover:text-white"
            >
              <Handshake className="w-3 h-3" />
              Sponsor ({career.sponsors.length}/6)
            </button>
          </div>
        ) : (
          <span className="text-[11px] text-zinc-300 font-mono-tabular whitespace-nowrap">
            Contratti attivi: <strong className="text-white">{career.sponsors.length}/6</strong>
            {freeSlots > 0 && (
              <span className="ml-2 text-amber-300 font-semibold">
                · {freeSlots} {freeSlots === 1 ? 'slot libero' : 'slot liberi'}
              </span>
            )}
          </span>
        )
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
      {currentView === 'SPONSORS' ? (
        /* 100% DEDICATED FULLSCREEN SPONSOR MANAGER (Top half: 6 slots, Bottom half: 3 side-by-side offers) */
        <div className="flex-1 min-h-0 p-2.5 flex flex-col gap-2 overflow-y-auto panel-scroll">
          {/* TOP HALF: 6 Sponsor Slots (Row 1: Fixed 1-3, Row 2: Bonus 4-6) */}
          <div className="bg-zinc-950/90 border border-white/10 rounded-xl p-2.5 flex flex-col gap-2 shrink-0">
            <div className="flex items-center justify-between gap-2 text-[10px] px-0.5">
              <h2 className="font-bold text-white flex items-center gap-1.5 text-xs">
                <Handshake className="w-3.5 h-3.5 text-orange-400" />
                I 6 Slot Sponsor · {team.tier}
              </h2>
              <div className="flex items-center gap-2 text-[10px]">
                <span className="text-sky-400 font-semibold">Riga 1 · Fissi (6–12 GP)</span>
                <span className="text-zinc-600">|</span>
                <span className="text-amber-400 font-semibold">Riga 2 · Bonus (3–5 GP)</span>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {fixedSlots.map(renderSponsorSlotCard)}
            </div>
            <div className="grid grid-cols-3 gap-2">
              {bonusSlots.map(renderSponsorSlotCard)}
            </div>
          </div>

          {/* BOTTOM HALF: 3 Side-by-Side Sponsor Offers (full natural height, zero clipping) */}
          <div className="bg-zinc-950/90 border border-white/10 rounded-xl p-2.5 flex flex-col gap-2 shrink-0">
            <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-1.5">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wide shrink-0 ${
                    activeSlotFixed
                      ? 'bg-sky-500/20 text-sky-300 border border-sky-400/30'
                      : 'bg-amber-500/20 text-amber-300 border border-amber-400/30'
                  }`}
                >
                  Slot {activeSlot + 1} · {activeSlotFixed ? 'Fisso' : 'Bonus'}
                </span>
                <h3 className="text-xs font-bold text-white truncate">
                  {activeSlotSponsor
                    ? `Attivo: ${activeSlotSponsor.offer.name} (${activeSlotSponsor.racesRemaining} GP rim.) · 3 alternative`
                    : 'Scegli 1 tra le 3 offerte sponsor disponibili'}
                </h3>
              </div>
              <span className="text-[10px] text-zinc-400 font-mono-tabular shrink-0 hidden sm:inline">
                {activeSlotFixed
                  ? 'Pagamento garantito ogni GP'
                  : '€0 fisso · Bonus solo a obiettivo centrato'}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2.5 items-stretch">
              {topOffersForSlot.length > 0 ? (
                topOffersForSlot.map((offer) => {
                  const eligibility = canSignSponsorOffer(career, offer);
                  const locked = !eligibility.allowed;
                  return (
                    <div
                      key={offer.id}
                      className={`p-2.5 rounded-xl border flex flex-col justify-between gap-1.5 ${
                        locked
                          ? 'bg-zinc-900/50 border-white/5 opacity-60'
                          : 'bg-zinc-900/85 border-white/15 hover:border-orange-400/60 transition-colors'
                      }`}
                    >
                      <div className="flex flex-col gap-1.5">
                        {/* Riga 1: Nome Sponsor + Stelle a sinistra, Durata a destra */}
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-xs sm:text-sm font-bold text-white leading-tight break-words">
                              {offer.name}
                            </div>
                            <div className="flex items-center gap-0.5 text-amber-400 mt-0.5">
                              {Array.from({ length: offer.tierStars }).map((_, i) => (
                                <Star key={i} className="w-3 h-3 fill-amber-400" />
                              ))}
                            </div>
                          </div>
                          <span className="px-1.5 py-0.5 rounded bg-zinc-950 border border-white/10 text-[10px] font-mono-tabular font-semibold text-zinc-200 shrink-0">
                            {offer.racesDuration} GP
                          </span>
                        </div>

                        {/* Righe 2-4: Premio Gara, Bonus Firma, Obiettivo */}
                        <div className="bg-zinc-950/80 border border-white/10 rounded-lg px-2.5 py-2 flex flex-col gap-1.5">
                          <div className="flex items-center justify-between gap-2 text-[11px] leading-tight">
                            <span className="text-zinc-400 shrink-0">Premio Gara:</span>
                            {offer.kind === 'FIXED' ? (
                              <span className="text-emerald-400 font-bold font-mono-tabular whitespace-nowrap">
                                +{formatMoney(offer.fixedPerRace)}/GP
                              </span>
                            ) : (
                              <span className="text-amber-300 font-bold font-mono-tabular whitespace-nowrap">
                                +{formatMoney(offer.bonusAmount)}/GP
                              </span>
                            )}
                          </div>

                          <div className="flex items-center justify-between gap-2 text-[11px] leading-tight">
                            <span className="text-zinc-400 shrink-0">Bonus Firma:</span>
                            <span
                              className={`font-mono-tabular font-bold whitespace-nowrap ${
                                (offer.upfrontBonus ?? 0) > 0
                                  ? 'text-sky-300'
                                  : 'text-zinc-400'
                              }`}
                            >
                              {(offer.upfrontBonus ?? 0) > 0
                                ? `+${formatMoney(offer.upfrontBonus!)}`
                                : '€0'}
                            </span>
                          </div>

                          <div className="flex items-start justify-between gap-2 text-[11px] leading-tight pt-1 border-t border-white/10">
                            <span className="text-zinc-400 shrink-0">Obiettivo:</span>
                            <span
                              className={`font-semibold text-right leading-tight ${
                                offer.kind === 'FIXED' ? 'text-sky-300' : 'text-amber-300'
                              }`}
                            >
                              {getSponsorObjectiveText(offer)}
                            </span>
                          </div>
                        </div>

                        {locked && eligibility.reason && (
                          <div className="text-[10px] text-rose-300 flex items-center gap-1 leading-tight">
                            <Lock className="w-3 h-3 shrink-0" />
                            <span>{eligibility.reason}</span>
                          </div>
                        )}
                      </div>

                      {/* Riga 5: Pulsante FIRMA CONTRATTO */}
                      <button
                        disabled={locked}
                        onClick={() => onSignSponsor(activeSlot, offer)}
                        className="w-full py-1.5 px-2.5 rounded-lg bg-orange-500 hover:bg-orange-400 disabled:bg-zinc-800 disabled:text-zinc-500 text-zinc-950 text-xs font-extrabold tracking-wide uppercase shrink-0 cursor-pointer disabled:cursor-not-allowed flex items-center justify-center gap-1.5 transition-colors mt-0.5"
                      >
                        {locked ? (
                          <>
                            <Lock className="w-3.5 h-3.5" />
                            Non Idoneo
                          </>
                        ) : (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            FIRMA CONTRATTO
                          </>
                        )}
                      </button>
                    </div>
                  );
                })
              ) : (
                <div className="col-span-3 flex items-center justify-center py-6 text-xs text-zinc-400">
                  Nessuna altra offerta disponibile per questa categoria.
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        /* FINANCE VIEW: Full Accounting Ledger + Read-only Chairman Target Summary */
        <div className="flex-1 min-h-0 p-3 grid grid-cols-12 gap-3 overflow-hidden">
          <div className="col-span-12 lg:col-span-8 min-h-0 overflow-y-auto panel-scroll pr-1 flex flex-col gap-2.5">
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
          </div>

          {/* RIGHT SUMMARY COLUMN (Read-only status + shortcut to Sponsor Manager) */}
          <div className="col-span-12 lg:col-span-4 flex flex-col gap-3 min-h-0">
            <div className="bg-zinc-950/90 border border-white/10 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-white flex items-center gap-1.5">
                  <Target className="w-4 h-4 text-orange-400" />
                  Sintesi Finanziaria & Proprietà
                </h3>
              </div>
              <div className="space-y-2 text-xs">
                <div className="flex justify-between items-center py-1 border-b border-white/5">
                  <span className="text-zinc-400">Obiettivo Stagionale</span>
                  <span className="font-semibold text-white">
                    {career.seasonObjectiveConfirmed
                      ? `Top ${team.seasonTargetPos}`
                      : 'In attesa conferma (Posta)'}
                  </span>
                </div>
                <div className="flex justify-between items-center py-1 border-b border-white/5">
                  <span className="text-zinc-400">Fiducia Presidente</span>
                  <span className="font-mono-tabular font-bold text-emerald-400">
                    {team.chairmanConfidence}%
                  </span>
                </div>
                <div className="flex justify-between items-center py-1 border-b border-white/5">
                  <span className="text-zinc-400">Sponsor Attivi</span>
                  <span className="font-mono-tabular font-bold text-white">
                    {career.sponsors.length} / 6
                  </span>
                </div>
                <div className="flex justify-between items-center py-1">
                  <span className="text-zinc-400">Stima Netto per GP</span>
                  <span
                    className={`font-mono-tabular font-bold ${
                      netGp >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {netGp >= 0 ? '+' : ''}
                    {formatMoney(netGp)}
                  </span>
                </div>
              </div>
            </div>

            <div className="bg-zinc-950/90 border border-white/10 rounded-2xl p-4 flex flex-col justify-between gap-3">
              <div>
                <h3 className="text-xs font-bold text-white flex items-center gap-1.5">
                  <Handshake className="w-4 h-4 text-orange-400" />
                  Gestione Contratti Sponsor
                </h3>
                <p className="text-[11px] text-zinc-400 mt-1">
                  {freeSlots > 0
                    ? `Hai ${freeSlots} ${freeSlots === 1 ? 'slot sponsor libero' : 'slot sponsor liberi'} pronti per la firma.`
                    : 'Tutti i 6 slot sponsor sono attualmente occupati.'}
                </p>
              </div>
              <button
                onClick={() => {
                  setActiveSlot(findFirstEmptySlot());
                  setCurrentView('SPONSORS');
                }}
                className="w-full py-2.5 px-3 rounded-xl bg-orange-500 hover:bg-orange-400 text-zinc-950 text-xs font-bold cursor-pointer flex items-center justify-center gap-1.5 transition-colors"
              >
                <Handshake className="w-4 h-4" />
                Apri Gestione Sponsor ({career.sponsors.length}/6)
              </button>
            </div>
          </div>
        </div>
      )}
    </FullscreenSectionShell>
  );
}
