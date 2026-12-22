import { useEffect, useState } from 'react';
import { Calendar, Check, Scale, Trophy, X } from 'lucide-react';
import { CareerState, SeriesTier } from '../../types/game';
import { getPlayerTeam } from '../../utils/careerEngine';
import FullscreenSectionShell from '../FullscreenSectionShell';

interface ChampionshipSectionProps {
  career: CareerState;
  initialTab?: 'STANDINGS' | 'CALENDAR' | 'GMA';
  onVoteGma: (ruleId: string, vote: 'FOR' | 'AGAINST' | 'ABSTAIN') => void;
  onClose: () => void;
}

export default function ChampionshipSection({
  career,
  initialTab = 'STANDINGS',
  onVoteGma,
  onClose,
}: ChampionshipSectionProps) {
  const playerTeam = getPlayerTeam(career);
  const [selectedTier, setSelectedTier] = useState<SeriesTier>(playerTeam.tier);
  const [subTab, setSubTab] = useState<'STANDINGS' | 'CALENDAR' | 'GMA'>(initialTab);
  const [standingsTab, setStandingsTab] = useState<'DRIVERS' | 'TEAMS'>('DRIVERS');

  useEffect(() => {
    setSubTab(initialTab);
  }, [initialTab]);

  const tierTeams = career.teams
    .filter((t) => t.tier === selectedTier)
    .sort((a, b) => b.seasonPoints - a.seasonPoints);

  const tierDrivers = career.drivers
    .filter(
      (d) =>
        (d.role === 'STARTER_1' || d.role === 'STARTER_2') &&
        tierTeams.some((t) => t.id === d.teamId)
    )
    .sort((a, b) => b.seasonPoints - a.seasonPoints);

  const calendarCircuitIds = career.calendars[selectedTier];

  const headerTitle =
    subTab === 'STANDINGS'
      ? 'Classifiche Campionati'
      : subTab === 'CALENDAR'
        ? 'Calendario Gran Premi'
        : 'Assemblea GMA';

  const headerIcon =
    subTab === 'CALENDAR' ? Calendar : subTab === 'GMA' ? Scale : Trophy;

  return (
    <FullscreenSectionShell
      title={headerTitle}
      icon={headerIcon}
      budget={playerTeam.budget}
      backgroundImage="/images/menu-bg.webp"
      onClose={onClose}
      headerLeftExtra={
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 bg-zinc-900/90 border border-white/10 rounded-lg p-0.5">
            {([
              { id: 'STANDINGS', label: 'Classifiche', icon: Trophy },
              { id: 'CALENDAR', label: 'Calendario', icon: Calendar },
              { id: 'GMA', label: 'GMA', icon: Scale },
            ] as const).map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  onClick={() => setSubTab(t.id)}
                  className={`px-2 py-1 rounded text-[11px] font-medium flex items-center gap-1 cursor-pointer ${
                    subTab === t.id
                      ? 'bg-orange-500 text-zinc-950 font-semibold'
                      : 'text-zinc-300 hover:text-white'
                  }`}
                >
                  <Icon className="w-3 h-3" />
                  {t.label}
                </button>
              );
            })}
          </div>

          {subTab !== 'GMA' && (
            <div className="flex items-center gap-0.5 bg-zinc-900/90 border border-white/10 rounded-lg p-0.5">
              {([SeriesTier.WMC, SeriesTier.APSC, SeriesTier.ERS] as SeriesTier[]).map((tier) => (
                <button
                  key={tier}
                  onClick={() => setSelectedTier(tier)}
                  className={`px-2 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                    selectedTier === tier ? 'bg-zinc-700 text-white' : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {tier}
                </button>
              ))}
            </div>
          )}
        </div>
      }
      headerRightExtra={
        <span className="text-[11px] text-zinc-300 font-mono-tabular whitespace-nowrap">
          Voti GMA: <strong className="text-orange-400">{playerTeam.gmaVotePoints}</strong>
        </span>
      }
    >
      <div className="flex-1 min-h-0 p-3 flex flex-col overflow-hidden">
      {/* STANDINGS (Full-height single table with Classifica Piloti / Classifica Costruttori tabs) */}
      {subTab === 'STANDINGS' && (
        <div className="flex-1 min-h-0 flex flex-col gap-2.5 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 shrink-0 bg-zinc-950/88 border border-white/10 rounded-xl px-3 py-2">
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setStandingsTab('DRIVERS')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  standingsTab === 'DRIVERS'
                    ? 'bg-orange-500 text-zinc-950'
                    : 'bg-zinc-900 text-zinc-300 hover:bg-zinc-800 hover:text-white border border-white/10'
                }`}
              >
                Classifica Piloti ({tierDrivers.length})
              </button>
              <button
                onClick={() => setStandingsTab('TEAMS')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  standingsTab === 'TEAMS'
                    ? 'bg-orange-500 text-zinc-950'
                    : 'bg-zinc-900 text-zinc-300 hover:bg-zinc-800 hover:text-white border border-white/10'
                }`}
              >
                Classifica Costruttori ({tierTeams.length})
              </button>
            </div>

            <div className="flex items-center gap-2 text-[11px] text-zinc-400">
              {standingsTab === 'TEAMS' ? (
                <span>
                  <strong className="text-emerald-400">1°</strong> Promozione ·{' '}
                  <strong className="text-rose-400">10°</strong> Retrocessione
                </span>
              ) : (
                <span>Stagione {career.season} · Categoria {selectedTier}</span>
              )}
            </div>
          </div>

          <div className="flex-1 min-h-0 bg-zinc-950/90 border border-white/10 rounded-2xl overflow-hidden flex flex-col">
            <div className="flex-1 min-h-0 panel-scroll overflow-y-auto px-3.5 pb-2">
              {standingsTab === 'DRIVERS' ? (
                <table className="w-full text-xs text-left border-collapse">
                  <thead className="sticky top-0 bg-zinc-950 z-10 text-[11px] uppercase tracking-wider text-zinc-400 border-b border-white/10">
                    <tr>
                      <th className="py-2.5 w-10">#</th>
                      <th className="py-2.5 w-16">Naz.</th>
                      <th className="py-2.5">Nome</th>
                      <th className="py-2.5">Scuderia</th>
                      <th className="py-2.5 text-center">Vittorie</th>
                      <th className="py-2.5 text-center">Podi</th>
                      <th className="py-2.5 text-center">Miglior Piazz.</th>
                      <th className="py-2.5 text-center">Zona</th>
                      <th className="py-2.5 text-right w-20">Punti</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {tierDrivers.map((d, idx) => {
                      const tm = career.teams.find((t) => t.id === d.teamId);
                      const isP = d.teamId === career.playerTeamId;
                      const bestFinish =
                        d.careerWins > 0
                          ? '1°'
                          : d.careerPodiums > 0
                            ? '2°'
                            : d.seasonPoints > 0
                              ? `${Math.min(10, idx + 1)}°`
                              : '—';
                      const isTop = idx === 0;
                      const isPodium = idx < 3;
                      const isBottom = idx >= tierDrivers.length - 2;
                      return (
                        <tr
                          key={d.id}
                          className={isP ? 'bg-orange-500/15 hover:bg-orange-500/20' : 'hover:bg-white/[0.03]'}
                        >
                          <td className="py-2 font-mono-tabular font-bold text-zinc-300">
                            {idx + 1}
                          </td>
                          <td className="py-2 font-mono-tabular text-zinc-400">{d.nationality}</td>
                          <td className="py-2 font-bold text-white">{d.name}</td>
                          <td className="py-2">
                            <div className="flex items-center gap-2">
                              <span
                                className="w-2 h-3.5 rounded-xs shrink-0"
                                style={{ backgroundColor: tm?.livery.primaryColor ?? '#52525b' }}
                              />
                              <span className="text-zinc-200 truncate max-w-[180px]">
                                {tm?.name ?? 'Svincolato'}
                              </span>
                            </div>
                          </td>
                          <td className="py-2 text-center font-mono-tabular text-amber-300 font-semibold">
                            {d.careerWins}
                          </td>
                          <td className="py-2 text-center font-mono-tabular text-zinc-200">
                            {d.careerPodiums}
                          </td>
                          <td className="py-2 text-center font-mono-tabular text-zinc-300">
                            {bestFinish}
                          </td>
                          <td className="py-2 text-center text-[11px]">
                            {isTop ? (
                              <span className="text-amber-300 font-bold">Leader</span>
                            ) : isPodium ? (
                              <span className="text-emerald-400 font-semibold">Podio</span>
                            ) : isBottom ? (
                              <span className="text-rose-400/90">Coda</span>
                            ) : (
                              <span className="text-zinc-500">—</span>
                            )}
                          </td>
                          <td className="py-2 text-right font-mono-tabular font-extrabold text-white text-sm">
                            {d.seasonPoints}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              ) : (
                <table className="w-full text-xs text-left border-collapse">
                  <thead className="sticky top-0 bg-zinc-950 z-10 text-[11px] uppercase tracking-wider text-zinc-400 border-b border-white/10">
                    <tr>
                      <th className="py-2.5 w-10">#</th>
                      <th className="py-2.5">Scuderia</th>
                      <th className="py-2.5">Piloti</th>
                      <th className="py-2.5 text-center">Vittorie</th>
                      <th className="py-2.5 text-center">Podi</th>
                      <th className="py-2.5 text-center">Miglior Piazz.</th>
                      <th className="py-2.5 text-center">Zona</th>
                      <th className="py-2.5 text-right w-20">Punti</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {tierTeams.map((tm, idx) => {
                      const isP = tm.id === career.playerTeamId;
                      const teamDrivers = career.drivers.filter(
                        (d) => d.teamId === tm.id && (d.role === 'STARTER_1' || d.role === 'STARTER_2')
                      );
                      const wins = teamDrivers.reduce((s, d) => s + d.careerWins, 0);
                      const podiums = teamDrivers.reduce((s, d) => s + d.careerPodiums, 0);
                      const bestFinish =
                        wins > 0
                          ? '1°'
                          : podiums > 0
                            ? '2°'
                            : tm.seasonPoints > 0
                              ? `${Math.min(10, idx + 1)}°`
                              : '—';
                      const promo = idx === 0 && selectedTier !== SeriesTier.WMC;
                      const releg = idx === tierTeams.length - 1 && selectedTier !== SeriesTier.ERS;
                      return (
                        <tr
                          key={tm.id}
                          className={isP ? 'bg-orange-500/15 hover:bg-orange-500/20' : 'hover:bg-white/[0.03]'}
                        >
                          <td className="py-2.5 font-mono-tabular font-bold text-zinc-300">
                            {idx + 1}
                          </td>
                          <td className="py-2.5">
                            <div className="flex items-center gap-2.5">
                              <span
                                className="w-2.5 h-5 rounded-sm shrink-0"
                                style={{ backgroundColor: tm.livery.primaryColor }}
                              />
                              <span className="font-bold text-white text-sm">{tm.name}</span>
                            </div>
                          </td>
                          <td className="py-2.5 text-zinc-400 truncate max-w-[200px]">
                            {teamDrivers.map((d) => d.shortName).join(' / ')}
                          </td>
                          <td className="py-2.5 text-center font-mono-tabular text-amber-300 font-semibold">
                            {wins}
                          </td>
                          <td className="py-2.5 text-center font-mono-tabular text-zinc-200">
                            {podiums}
                          </td>
                          <td className="py-2.5 text-center font-mono-tabular text-zinc-300">
                            {bestFinish}
                          </td>
                          <td className="py-2.5 text-center text-[11px]">
                            {promo ? (
                              <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-bold">
                                Promozione
                              </span>
                            ) : releg ? (
                              <span className="px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 font-bold">
                                Retrocessione
                              </span>
                            ) : (
                              <span className="text-zinc-500">Salvezza</span>
                            )}
                          </td>
                          <td className="py-2.5 text-right font-mono-tabular font-extrabold text-white text-sm">
                            {tm.seasonPoints}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {/* CALENDAR */}
      {subTab === 'CALENDAR' && (
        <div className="flex-1 min-h-0 bg-zinc-950/88 border border-white/10 rounded-2xl p-4 flex flex-col overflow-hidden">
          <div className="flex-1 min-h-0 panel-scroll overflow-y-auto grid grid-cols-2 lg:grid-cols-3 gap-2.5 pr-1">
            {calendarCircuitIds.map((cId, idx) => {
              const c = career.circuits.find((x) => x.id === cId) ?? career.circuits[0];
              const isCurrent = selectedTier === playerTeam.tier && idx === career.currentRoundIndex;
              const done = selectedTier === playerTeam.tier && idx < career.currentRoundIndex;

              return (
                <div
                  key={`${cId}_${idx}`}
                  className={`p-3 rounded-xl border space-y-2 ${
                    isCurrent
                      ? 'bg-orange-500/20 border-orange-500'
                      : done
                        ? 'bg-zinc-900/45 border-white/5 opacity-65'
                        : 'bg-zinc-900/75 border-white/10'
                  }`}
                >
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-mono-tabular text-orange-400 font-semibold">
                      Round {idx + 1} {isCurrent ? '· Prossimo GP' : done ? '· Completato' : ''}
                    </span>
                    <span className="text-zinc-400">{c.country}</span>
                  </div>
                  <div className="text-sm font-bold text-white">
                    {c.name} {c.isNight ? '· Notturna' : ''}
                  </div>
                  <div className="grid grid-cols-2 gap-1 text-[11px] font-mono-tabular text-zinc-300">
                    <span>{c.laps} Giri ({c.lengthKm}km)</span>
                    <span>Pioggia {c.rainChance}%</span>
                    <span>Motore {c.keyStats.motore}/5</span>
                    <span>Aero {c.keyStats.aerodinamica}/5</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* GMA VOTING */}
      {subTab === 'GMA' && (
        <div className="flex-1 min-h-0 bg-zinc-950/88 border border-white/10 rounded-2xl p-4 flex flex-col gap-3 overflow-hidden">
          <div className="flex items-center justify-between shrink-0 border-b border-white/10 pb-2.5">
            <div>
              <h2 className="text-sm font-bold text-white">Assemblea Regolamenti GMA</h2>
              <p className="text-xs text-zinc-400">
                Usa i tuoi punti voto per influenzare il regolamento della prossima stagione.
              </p>
            </div>
            <div className="text-xs font-mono-tabular bg-zinc-900 border border-white/10 px-3 py-1.5 rounded-lg text-white">
              Punti Voto Residui: <span className="text-orange-400 font-bold">{playerTeam.gmaVotePoints}</span>
            </div>
          </div>

          <div className="flex-1 min-h-0 panel-scroll overflow-y-auto grid grid-cols-1 lg:grid-cols-2 gap-3 pr-1">
            {career.gmaRules.map((rule) => (
              <div
                key={rule.id}
                className="bg-zinc-900/75 border border-white/10 rounded-xl p-4 flex flex-col justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-orange-400 font-semibold">
                      {rule.category} · {rule.targetSeries === 'ALL' ? 'Tutte le Serie' : rule.targetSeries}
                    </span>
                    <span className="font-mono-tabular text-zinc-300">
                      {rule.status === 'PASSED'
                        ? 'Approvata'
                        : rule.status === 'REJECTED'
                          ? 'Respinta'
                          : 'Votazione Aperta'}
                    </span>
                  </div>
                  <h3 className="text-sm font-bold text-white">{rule.title}</h3>
                  <p className="text-xs text-zinc-300 leading-relaxed">{rule.description}</p>
                </div>

                <div className="space-y-2 pt-2 border-t border-white/10">
                  <div className="flex items-center justify-between text-xs font-mono-tabular">
                    <span className="text-emerald-400">A Favore: {rule.votesFor}</span>
                    <span className="text-rose-400">Contro: {rule.votesAgainst}</span>
                  </div>

                  {rule.status === 'PROPOSED' && (
                    <div className="grid grid-cols-3 gap-1.5">
                      <button
                        disabled={Boolean(rule.playerVoted) || playerTeam.gmaVotePoints <= 0}
                        onClick={() => onVoteGma(rule.id, 'FOR')}
                        className={`py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1 border cursor-pointer disabled:opacity-50 ${
                          rule.playerVoted === 'FOR'
                            ? 'bg-emerald-600 border-emerald-500 text-white'
                            : 'bg-zinc-800 border-white/10 text-zinc-200 hover:bg-emerald-600/30'
                        }`}
                      >
                        <Check className="w-3.5 h-3.5" />
                        A Favore
                      </button>
                      <button
                        disabled={Boolean(rule.playerVoted) || playerTeam.gmaVotePoints <= 0}
                        onClick={() => onVoteGma(rule.id, 'AGAINST')}
                        className={`py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1 border cursor-pointer disabled:opacity-50 ${
                          rule.playerVoted === 'AGAINST'
                            ? 'bg-rose-600 border-rose-500 text-white'
                            : 'bg-zinc-800 border-white/10 text-zinc-200 hover:bg-rose-600/30'
                        }`}
                      >
                        <X className="w-3.5 h-3.5" />
                        Contro
                      </button>
                      <button
                        disabled={Boolean(rule.playerVoted)}
                        onClick={() => onVoteGma(rule.id, 'ABSTAIN')}
                        className={`py-1.5 rounded-lg text-xs font-medium border cursor-pointer disabled:opacity-50 ${
                          rule.playerVoted === 'ABSTAIN'
                            ? 'bg-zinc-700 border-white/30 text-white'
                            : 'bg-zinc-900 border-white/10 text-zinc-400 hover:text-white'
                        }`}
                      >
                        Astieniti
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      </div>
    </FullscreenSectionShell>
  );
}
