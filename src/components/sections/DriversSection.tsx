import { useEffect, useState } from 'react';
import { AlertTriangle, ArrowUpDown, Award, Check, FileSignature, Trophy, Users } from 'lucide-react';
import { CareerState, Driver } from '../../types/game';
import {
  formatMoney,
  getActiveRaceLineup,
  getDriverOverall,
  getDriverPotentialStars,
  getDriverStars,
  getPlayerDrivers,
  getPlayerTeam,
} from '../../utils/careerEngine';
import DriverAvatar from '../DriverAvatar';
import FullscreenSectionShell from '../FullscreenSectionShell';
import StarRating from '../StarRating';

interface DriversSectionProps {
  career: CareerState;
  onSwapWithReserve: (starterSlot: 1 | 2) => void;
  onRenewContract: (driverId: string, newSalary: number, newRaces: number, bonusCost: number) => void;
  onClose: () => void;
  notice?: string | null;
  onDismissNotice?: () => void;
}

const ATTR_LABELS: Array<{ key: keyof Driver['attributes']; label: string }> = [
  { key: 'frenata', label: 'Frenata' },
  { key: 'curva', label: 'Sterzata / Curva' },
  { key: 'rettilineo', label: 'Fluidità (Gestione Gomme)' },
  { key: 'sorpasso', label: 'Sorpassi' },
  { key: 'costanza', label: 'Costanza' },
  { key: 'adattabilita', label: 'Adattabilità (Pioggia/Meteo)' },
  { key: 'formaFisica', label: 'Forma Fisica' },
  { key: 'feedback', label: 'Feedback Tecnico' },
  { key: 'difesa', label: 'Concentrazione' },
];

export default function DriversSection({
  career,
  onSwapWithReserve,
  onRenewContract,
  onClose,
  notice,
  onDismissNotice,
}: DriversSectionProps) {
  const team = getPlayerTeam(career);
  const { starter1, starter2, reserve } = getPlayerDrivers(career);
  const lineup = getActiveRaceLineup(career);
  const teamDrivers = [starter1, starter2, ...(reserve ? [reserve] : [])].filter(Boolean) as Driver[];
  const [selectedId, setSelectedId] = useState<string>(starter1?.id ?? '');

  const selected = teamDrivers.find((d) => d.id === selectedId) ?? starter1;

  const [offerSalary, setOfferSalary] = useState<number>(() =>
    Math.round((selected?.salaryPerRace ?? 150000) * 1.05)
  );
  const [offerRaces, setOfferRaces] = useState<number>(12);
  const [signedNotice, setSignedNotice] = useState<string | null>(null);

  useEffect(() => {
    if (selected) {
      setOfferSalary(Math.round(selected.salaryPerRace * 1.05));
      setOfferRaces(12);
    }
  }, [selected?.id]);

  const bonusCost = Math.round(offerSalary * 0.6);

  return (
    <FullscreenSectionShell
      title="Piloti & Contratti"
      icon={Users}
      budget={team.budget}
      backgroundImage="/images/garage-hq.webp"
      onClose={onClose}
      headerRightExtra={
        signedNotice ? (
          <div className="px-2.5 py-0.5 rounded bg-emerald-600/20 border border-emerald-500/40 text-[11px] text-emerald-300 flex items-center gap-1">
            <Check className="w-3 h-3" />
            {signedNotice}
          </div>
        ) : (
          <span className="text-[11px] text-zinc-400">
            Pilota 1, Pilota 2 & Terzo Pilota · 9 Attributi Tecnici
          </span>
        )
      }
    >
      {notice && (
        <div className="mx-3 mt-2 px-3 py-1.5 rounded-lg bg-rose-950/90 border border-rose-500/60 text-rose-100 text-xs flex items-center justify-between gap-2 shrink-0">
          <span>{notice}</span>
          {onDismissNotice && (
            <button
              onClick={onDismissNotice}
              className="px-2 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold cursor-pointer"
            >
              OK
            </button>
          )}
        </div>
      )}

      {/* Main Split: 3 Side-by-Side Driver Cards (8 cols) + Right Negotiation Panel (4 cols) */}
      <div className="flex-1 min-h-0 p-3 grid grid-cols-12 gap-3 overflow-hidden">
        {/* 3 Side-by-Side Driver Cards */}
        <div className="col-span-12 lg:col-span-8 min-h-0 overflow-y-auto panel-scroll pr-1 grid grid-cols-1 md:grid-cols-3 gap-2.5">
          {teamDrivers.map((d) => {
            const ovr = getDriverOverall(d);
            const active = selected?.id === d.id;
            const roleLabel =
              d.role === 'STARTER_1'
                ? 'Pilota 1'
                : d.role === 'STARTER_2'
                  ? 'Pilota 2'
                  : 'Terzo Pilota';

            return (
              <div
                key={d.id}
                onClick={() => setSelectedId(d.id)}
                className={`p-3.5 rounded-2xl border transition-colors cursor-pointer flex flex-col justify-between gap-3 ${
                  active
                    ? 'bg-zinc-900/95 border-orange-500'
                    : 'bg-zinc-950/85 border-white/10 hover:bg-zinc-900/80'
                }`}
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2 border-b border-white/10 pb-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <DriverAvatar
                        variant="DRIVER"
                        name={d.name}
                        shortCode={d.shortName}
                        nationality={d.nationality}
                        primaryColor={team.livery.primaryColor}
                        secondaryColor={team.livery.secondaryColor}
                        accentColor={team.livery.accentColor}
                        size="md"
                      />
                      <div className="min-w-0">
                        <div className="text-[10px] font-semibold text-orange-400">
                          {d.raceNumber ? `#${d.raceNumber} · ` : ''}
                          {roleLabel} · {d.nationality} · {d.age}a
                        </div>
                        <div className="text-sm font-bold text-white truncate mt-0.5">{d.name}</div>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-display text-2xl font-bold text-white leading-none font-mono-tabular">
                        {ovr}
                      </div>
                      <div className="text-[9px] text-zinc-400">Media /20</div>
                    </div>
                  </div>

                  {/* Injury Status / Reserve Active Replacement Alert */}
                  {(d.injuredRacesLeft ?? 0) > 0 && (
                    <div className="rounded-xl bg-rose-950/90 border border-rose-500/80 px-2.5 py-2 text-[10.5px] text-rose-100 space-y-0.5">
                      <div className="flex items-center justify-between gap-1 font-black text-rose-300">
                        <span className="flex items-center gap-1">
                          <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                          Infortunato: {d.injuredRacesLeft} GP restant{d.injuredRacesLeft === 1 ? 'e' : 'i'}
                        </span>
                      </div>
                      {d.injuryReason && (
                        <div className="text-[10px] text-rose-200/90">{d.injuryReason}</div>
                      )}
                      {d.role !== 'RESERVE' && (
                        <div className="text-[10px] font-semibold text-amber-300">
                          Guida:{' '}
                          {d.role === 'STARTER_1'
                            ? lineup.slot1Driver.name
                            : lineup.slot2Driver.name}
                        </div>
                      )}
                    </div>
                  )}

                  {d.role === 'RESERVE' &&
                    (d.injuredRacesLeft ?? 0) <= 0 &&
                    (lineup.slot1Driver.id === d.id || lineup.slot2Driver.id === d.id) && (
                      <div className="rounded-xl bg-amber-950/85 border border-amber-500/70 px-2.5 py-1.5 text-[10.5px] font-bold text-amber-200 flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        <span>
                          Sostituto attivo in pista per{' '}
                          {lineup.slot1Driver.id === d.id
                            ? lineup.slot1ReplacedFor?.name
                            : lineup.slot2ReplacedFor?.name}
                        </span>
                      </div>
                    )}

                  {/* 5.0★ Half-Star Rating + Max Potential */}
                  <div className="flex items-center justify-between gap-2 bg-zinc-950/70 rounded-lg px-2 py-1 border border-white/5">
                    <StarRating
                      rating={getDriverStars(d)}
                      potentialRating={getDriverPotentialStars(d)}
                      size="xs"
                      showValue
                    />
                    <span className="text-[10px] font-mono-tabular text-sky-300 font-semibold">
                      Att. {getDriverStars(d).toFixed(1)}★ · Pot. {getDriverPotentialStars(d).toFixed(1)}★
                    </span>
                  </div>

                  {/* Season & Contract Quick Grid */}
                  <div className="grid grid-cols-2 gap-1.5 text-[11px] font-mono-tabular">
                    <div className="bg-zinc-950/70 rounded-lg px-2 py-1 border border-white/5">
                      <span className="text-zinc-400 text-[9px] block">Punti / Vitt.</span>
                      <span className="text-white font-semibold">
                        {d.seasonPoints} pt · {d.careerWins}V
                      </span>
                    </div>
                    <div className="bg-zinc-950/70 rounded-lg px-2 py-1 border border-white/5">
                      <span className="text-zinc-400 text-[9px] block">Morale / Pot.</span>
                      <span
                        className={
                          d.morale >= 65
                            ? 'text-emerald-400 font-semibold'
                            : 'text-amber-400 font-semibold'
                        }
                      >
                        {d.morale}% · {d.potential}
                      </span>
                    </div>
                    <div className="bg-zinc-950/70 rounded-lg px-2 py-1 border border-white/5">
                      <span className="text-zinc-400 text-[9px] block">Ingaggio/GP</span>
                      <span className="text-white font-semibold">{formatMoney(d.salaryPerRace)}</span>
                    </div>
                    <div className="bg-zinc-950/70 rounded-lg px-2 py-1 border border-white/5">
                      <span className="text-zinc-400 text-[9px] block">Scadenza</span>
                      <span
                        className={
                          d.contractRacesLeft <= 3
                            ? 'text-rose-400 font-semibold'
                            : 'text-white font-semibold'
                        }
                      >
                        {d.contractRacesLeft} GP
                      </span>
                    </div>
                  </div>

                  {/* Compact 9 Attributes Breakdown inside each card */}
                  <div className="space-y-1.5 pt-1">
                    {ATTR_LABELS.map((attr) => {
                      const val = d.attributes[attr.key];
                      return (
                        <div key={attr.key} className="text-[10px]">
                          <div className="flex justify-between gap-1 text-zinc-300">
                            <span className="truncate">{attr.label}</span>
                            <span className="font-mono-tabular font-bold text-white shrink-0">
                              {val}/20
                            </span>
                          </div>
                          <div className="w-full h-1 bg-zinc-800 rounded-full overflow-hidden mt-0.5">
                            <div
                              className={`h-full rounded-full ${
                                val >= 16 ? 'bg-emerald-500' : val >= 11 ? 'bg-orange-500' : 'bg-amber-500'
                              }`}
                              style={{ width: `${(val / 20) * 100}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="text-[10px] text-zinc-400 flex items-center gap-1 pt-1">
                    <Award className="w-3 h-3 text-amber-400 shrink-0" />
                    <span className="truncate">{d.traits.join(' · ')}</span>
                  </div>
                </div>

                {/* Card Actions */}
                <div className="flex items-center gap-1.5 pt-2 border-t border-white/10">
                  {d.role !== 'RESERVE' && reserve && (
                    <button
                      disabled={(reserve.injuredRacesLeft ?? 0) > 0}
                      title={
                        (reserve.injuredRacesLeft ?? 0) > 0
                          ? 'Terzo Pilota infortunato'
                          : 'Scambia con il Terzo Pilota'
                      }
                      onClick={(e) => {
                        e.stopPropagation();
                        onSwapWithReserve(d.role === 'STARTER_1' ? 1 : 2);
                      }}
                      className="flex-1 py-1.5 px-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 disabled:opacity-45 disabled:cursor-not-allowed text-zinc-200 text-[10px] font-medium flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <ArrowUpDown className="w-3 h-3" />
                      Scambia Riserva
                    </button>
                  )}
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedId(d.id);
                    }}
                    className={`flex-1 py-1.5 px-2 rounded-lg text-[10px] font-semibold flex items-center justify-center gap-1 cursor-pointer ${
                      active
                        ? 'bg-orange-500 text-zinc-950'
                        : 'bg-zinc-800 hover:bg-zinc-700 text-white'
                    }`}
                  >
                    <FileSignature className="w-3 h-3" />
                    Negozia
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Right Side: Permanent Contract Negotiation & Career Stats Panel */}
        <div className="col-span-12 lg:col-span-4 bg-zinc-950/88 border border-white/10 rounded-2xl p-4 flex flex-col justify-between min-h-0 overflow-y-auto panel-scroll">
          {selected && (
            <>
              <div className="space-y-4">
                <div className="border-b border-white/10 pb-3 flex items-center gap-3">
                  <DriverAvatar
                    variant="DRIVER"
                    name={selected.name}
                    shortCode={selected.shortName}
                    nationality={selected.nationality}
                    primaryColor={team.livery.primaryColor}
                    secondaryColor={team.livery.secondaryColor}
                    accentColor={team.livery.accentColor}
                    size="lg"
                  />
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold text-orange-400 flex items-center gap-1.5">
                      <FileSignature className="w-3.5 h-3.5" />
                      Pannello Negoziazione Contratto
                    </div>
                    <h2 className="font-display text-2xl font-bold text-white mt-0.5 truncate">
                      {selected.name}
                    </h2>
                    <p className="text-xs text-zinc-400">
                      Commerciabilità {selected.marketability}% · Podi {selected.careerPodiums}
                    </p>
                    <div className="mt-1 flex items-center gap-2 flex-wrap">
                      <StarRating
                        rating={getDriverStars(selected)}
                        potentialRating={getDriverPotentialStars(selected)}
                        size="sm"
                        showValue
                      />
                      <span className="text-[11px] font-mono-tabular text-sky-300 font-semibold">
                        Pot. {getDriverPotentialStars(selected).toFixed(1)}★
                      </span>
                    </div>
                  </div>
                </div>

                <div className="bg-zinc-900/75 border border-white/10 rounded-xl p-3 grid grid-cols-2 gap-2 text-xs font-mono-tabular">
                  <div>
                    <div className="text-[10px] text-zinc-400">Ingaggio Attuale</div>
                    <div className="font-bold text-white">{formatMoney(selected.salaryPerRace)}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-zinc-400">Gare Rimaste</div>
                    <div className="font-bold text-white">{selected.contractRacesLeft} GP</div>
                  </div>
                </div>

                <div className="space-y-3 text-xs">
                  <div>
                    <div className="flex justify-between text-zinc-300 mb-1">
                      <span>Nuovo Compenso a Gara</span>
                      <span className="font-mono-tabular font-bold text-white">
                        {formatMoney(offerSalary)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={Math.round(selected.salaryPerRace * 0.8)}
                      max={Math.round(selected.salaryPerRace * 1.65)}
                      step={5000}
                      value={offerSalary}
                      onChange={(e) => setOfferSalary(Number(e.target.value))}
                      className="w-full accent-orange-500"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-zinc-300 mb-1">
                      <span>Durata Rinnovo</span>
                      <span className="font-mono-tabular font-bold text-white">
                        {offerRaces} Gran Premi
                      </span>
                    </div>
                    <input
                      type="range"
                      min={6}
                      max={24}
                      step={2}
                      value={offerRaces}
                      onChange={(e) => setOfferRaces(Number(e.target.value))}
                      className="w-full accent-orange-500"
                    />
                  </div>

                  <div className="bg-zinc-900/75 p-3 rounded-xl border border-white/10 flex justify-between font-mono-tabular">
                    <span className="text-zinc-400">Bonus alla Firma</span>
                    <span className="text-amber-300 font-semibold">{formatMoney(bonusCost)}</span>
                  </div>
                </div>
              </div>

              <div className="space-y-2 pt-3 border-t border-white/10">
                <div className="text-[11px] text-zinc-400 flex items-center gap-1.5">
                  <Trophy className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  Il rinnovo aumenta subito il morale del pilota (+12%).
                </div>
                <button
                  onClick={() => {
                    onRenewContract(selected.id, offerSalary, offerRaces, bonusCost);
                    setSignedNotice(`Contratto rinnovato con ${selected.shortName}!`);
                    setTimeout(() => setSignedNotice(null), 3000);
                  }}
                  className="w-full py-2.5 px-4 rounded-xl bg-orange-500 hover:bg-orange-400 text-zinc-950 font-bold text-xs transition-colors cursor-pointer"
                >
                  Firma Rinnovo Contratto
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </FullscreenSectionShell>
  );
}
