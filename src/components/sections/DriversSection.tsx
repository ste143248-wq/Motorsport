import { useState } from 'react';
import { ArrowUpDown, Award, FileSignature, X } from 'lucide-react';
import { CareerState, Driver } from '../../types/game';
import { formatMoney, getDriverOverall, getPlayerDrivers } from '../../utils/careerEngine';

interface DriversSectionProps {
  career: CareerState;
  onSwapWithReserve: (starterSlot: 1 | 2) => void;
  onRenewContract: (driverId: string, newSalary: number, newRaces: number, bonusCost: number) => void;
}

const ATTR_LABELS: Array<{ key: keyof Driver['attributes']; label: string }> = [
  { key: 'frenata', label: 'Frenata' },
  { key: 'curva', label: 'Curva' },
  { key: 'rettilineo', label: 'Rettilineo' },
  { key: 'sorpasso', label: 'Sorpasso' },
  { key: 'difesa', label: 'Difesa' },
  { key: 'costanza', label: 'Costanza' },
  { key: 'adattabilita', label: 'Adattabilità' },
  { key: 'formaFisica', label: 'Forma Fisica' },
  { key: 'feedback', label: 'Feedback' },
];

export default function DriversSection({
  career,
  onSwapWithReserve,
  onRenewContract,
}: DriversSectionProps) {
  const { starter1, starter2, reserve } = getPlayerDrivers(career);
  const teamDrivers = [starter1, starter2, ...(reserve ? [reserve] : [])].filter(Boolean) as Driver[];
  const [selectedId, setSelectedId] = useState<string>(starter1?.id ?? '');
  const [renewTarget, setRenewTarget] = useState<Driver | null>(null);
  const [offerSalary, setOfferSalary] = useState<number>(150000);
  const [offerRaces, setOfferRaces] = useState<number>(12);

  const selected = teamDrivers.find((d) => d.id === selectedId) ?? starter1;

  const openRenew = (d: Driver) => {
    setRenewTarget(d);
    setOfferSalary(Math.round(d.salaryPerRace * 1.05));
    setOfferRaces(12);
  };

  return (
    <div className="w-full h-full flex flex-col gap-3 p-4 lg:p-5 overflow-hidden">
      <div className="flex items-center justify-between shrink-0">
        <div>
          <h1 className="font-display text-2xl lg:text-3xl font-bold text-white leading-none">
            Piloti & Gestione Contratti
          </h1>
          <p className="text-xs text-zinc-300 mt-1">
            2 Piloti Titolari + 1 Terzo Pilota · 9 Attributi Tecnici (1–20)
          </p>
        </div>
      </div>

      <div className="flex-1 min-h-0 grid grid-cols-12 gap-3">
        {/* Driver Roster Cards */}
        <div className="col-span-5 flex flex-col gap-2.5 min-h-0 overflow-y-auto panel-scroll pr-1">
          {teamDrivers.map((d) => {
            const ovr = getDriverOverall(d);
            const active = selected?.id === d.id;
            const roleLabel =
              d.role === 'STARTER_1' ? 'Titolare 1' : d.role === 'STARTER_2' ? 'Titolare 2' : 'Terzo Pilota';

            return (
              <div
                key={d.id}
                onClick={() => setSelectedId(d.id)}
                className={`p-3.5 rounded-2xl border transition-colors cursor-pointer space-y-2.5 ${
                  active
                    ? 'bg-zinc-900/95 border-rose-500'
                    : 'bg-zinc-950/80 border-white/10 hover:bg-zinc-900/80'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-[11px] font-semibold text-rose-400">
                      {roleLabel} · {d.nationality} · {d.age} anni
                    </div>
                    <div className="text-base font-bold text-white">{d.name}</div>
                  </div>
                  <div className="text-right">
                    <div className="font-display text-2xl font-bold text-white leading-none font-mono-tabular">
                      {ovr}
                    </div>
                    <div className="text-[10px] text-zinc-400">Media /20</div>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 text-[11px] font-mono-tabular">
                  <div className="bg-zinc-950/60 rounded-lg px-2 py-1.5 border border-white/5">
                    <div className="text-zinc-400">Morale</div>
                    <div className={d.morale >= 65 ? 'text-emerald-400 font-semibold' : 'text-amber-400 font-semibold'}>
                      {d.morale}%
                    </div>
                  </div>
                  <div className="bg-zinc-950/60 rounded-lg px-2 py-1.5 border border-white/5">
                    <div className="text-zinc-400">Ingaggio</div>
                    <div className="text-white font-semibold">{formatMoney(d.salaryPerRace)}</div>
                  </div>
                  <div className="bg-zinc-950/60 rounded-lg px-2 py-1.5 border border-white/5">
                    <div className="text-zinc-400">Scadenza</div>
                    <div className={d.contractRacesLeft <= 3 ? 'text-rose-400 font-semibold' : 'text-white font-semibold'}>
                      {d.contractRacesLeft} GP
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <div className="text-[11px] text-zinc-300 truncate">
                    Tratti: {d.traits.join(' · ')}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {d.role !== 'RESERVE' && reserve && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onSwapWithReserve(d.role === 'STARTER_1' ? 1 : 2);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                      >
                        <ArrowUpDown className="w-3 h-3" />
                        Scambia Riserva
                      </button>
                    )}
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        openRenew(d);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <FileSignature className="w-3 h-3" />
                      Rinnova
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Selected Driver Detailed 9 Attributes */}
        <div className="col-span-7 bg-zinc-950/85 border border-white/10 rounded-2xl p-4 lg:p-5 flex flex-col justify-between min-h-0">
          {selected && (
            <>
              <div className="space-y-4 overflow-y-auto panel-scroll pr-1">
                <div className="flex items-center justify-between border-b border-white/10 pb-3">
                  <div>
                    <div className="text-xs text-zinc-400">
                      {selected.nationality} · Età {selected.age} · Potenziale {selected.potential}/20
                    </div>
                    <h2 className="font-display text-3xl font-bold text-white">{selected.name}</h2>
                  </div>
                  <div className="flex items-center gap-4 text-xs font-mono-tabular">
                    <div>
                      <div className="text-zinc-400">Punti Stagione</div>
                      <div className="text-lg font-bold text-white">{selected.seasonPoints}</div>
                    </div>
                    <div>
                      <div className="text-zinc-400">Vittorie / Podi</div>
                      <div className="text-lg font-bold text-amber-400">
                        {selected.careerWins} / {selected.careerPodiums}
                      </div>
                    </div>
                  </div>
                </div>

                {/* 9 Attributes Grid */}
                <div className="grid grid-cols-3 gap-2.5">
                  {ATTR_LABELS.map((attr) => {
                    const val = selected.attributes[attr.key];
                    return (
                      <div key={attr.key} className="bg-zinc-900/75 border border-white/10 rounded-xl p-2.5">
                        <div className="flex items-center justify-between text-xs mb-1.5">
                          <span className="text-zinc-300">{attr.label}</span>
                          <span className="font-bold font-mono-tabular text-white">{val}/20</span>
                        </div>
                        <div className="w-full h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              val >= 16 ? 'bg-emerald-500' : val >= 11 ? 'bg-rose-500' : 'bg-amber-500'
                            }`}
                            style={{ width: `${(val / 20) * 100}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Traits & Marketability */}
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div className="bg-zinc-900/75 border border-white/10 rounded-xl p-3">
                    <div className="text-xs text-zinc-400 flex items-center gap-1.5">
                      <Award className="w-3.5 h-3.5 text-amber-400" />
                      Tratti Speciali
                    </div>
                    <div className="text-sm font-semibold text-white mt-1">
                      {selected.traits.join(' · ')}
                    </div>
                  </div>
                  <div className="bg-zinc-900/75 border border-white/10 rounded-xl p-3">
                    <div className="text-xs text-zinc-400">Commerciabilità Sponsor</div>
                    <div className="text-sm font-semibold text-emerald-400 font-mono-tabular mt-1">
                      {selected.marketability}% · Potenziale {selected.potential}/20
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Renewal Modal */}
      {renewTarget && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-zinc-950 border border-white/15 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-2xl font-bold text-white">
                Rinnovo: {renewTarget.name}
              </h3>
              <button onClick={() => setRenewTarget(null)} className="text-zinc-400 hover:text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <div className="flex justify-between text-zinc-300 mb-1">
                  <span>Compenso a Gara</span>
                  <span className="font-mono-tabular font-bold text-white">{formatMoney(offerSalary)}</span>
                </div>
                <input
                  type="range"
                  min={Math.round(renewTarget.salaryPerRace * 0.8)}
                  max={Math.round(renewTarget.salaryPerRace * 1.6)}
                  step={5000}
                  value={offerSalary}
                  onChange={(e) => setOfferSalary(Number(e.target.value))}
                  className="w-full accent-rose-500"
                />
              </div>

              <div>
                <div className="flex justify-between text-zinc-300 mb-1">
                  <span>Durata Contratto</span>
                  <span className="font-mono-tabular font-bold text-white">{offerRaces} GP</span>
                </div>
                <input
                  type="range"
                  min={6}
                  max={24}
                  step={2}
                  value={offerRaces}
                  onChange={(e) => setOfferRaces(Number(e.target.value))}
                  className="w-full accent-rose-500"
                />
              </div>

              <div className="bg-zinc-900 p-3 rounded-xl border border-white/10 flex justify-between font-mono-tabular">
                <span className="text-zinc-400">Bonus alla Firma</span>
                <span className="text-amber-300 font-semibold">{formatMoney(Math.round(offerSalary * 0.6))}</span>
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                onClick={() => setRenewTarget(null)}
                className="px-4 py-2 rounded-lg bg-zinc-800 text-zinc-300 text-xs font-medium cursor-pointer"
              >
                Annulla
              </button>
              <button
                onClick={() => {
                  onRenewContract(renewTarget.id, offerSalary, offerRaces, Math.round(offerSalary * 0.6));
                  setRenewTarget(null);
                }}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold cursor-pointer"
              >
                Firma Rinnovo
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
