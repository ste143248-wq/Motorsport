import { useEffect, useState } from 'react';
import { Calendar, Check, Scale, ScrollText, ShieldCheck, Trophy, X } from 'lucide-react';
import { GMA_PROPOSAL_CATALOG, GmaProposalOption } from '../../data/initialDatabase';
import { CareerState, GMARule, PartType, RegulationPatchKey, SeriesTier, TierRegulations } from '../../types/game';
import {
  getCircuitPreviewInfo,
  getFuelRuleLabel,
  getGridFormatLabel,
  getPartLabel,
  getPlayerTeam,
  getPointsSystemLabel,
  getTierRegulations,
  getTireRuleLabel,
  getUpcomingGmaSchedule,
  GMA_PROPOSAL_COST,
} from '../../utils/careerEngine';
import FullscreenSectionShell from '../FullscreenSectionShell';

type GmaTemplate = Omit<GMARule, 'id' | 'status' | 'votesFor' | 'votesAgainst' | 'playerVoted'>;

interface ChampionshipSectionProps {
  career: CareerState;
  initialTab?: 'STANDINGS' | 'CALENDAR' | 'GMA';
  onChangeTab?: (tab: 'STANDINGS' | 'CALENDAR' | 'GMA') => void;
  onVoteGma: (ruleId: string, vote: 'FOR' | 'AGAINST' | 'ABSTAIN') => void;
  onProposeGmaRule: (template: GmaTemplate, targetSeries?: SeriesTier) => void;
  onClose: () => void;
}

const PROPOSAL_GROUPS: Array<{ id: GmaProposalOption['group']; label: string }> = [
  { id: 'CARBURANTE', label: 'Fuel' },
  { id: 'PUNTEGGIO', label: 'Punti' },
  { id: 'GRIGLIA', label: 'Griglia' },
  { id: 'GOMME', label: 'Gomme' },
  { id: 'STANDARD', label: 'Standard' },
  { id: 'SICUREZZA_ERS', label: 'SC/ERS' },
];

function isRegulationOptionActive(action: RegulationPatchKey, regs: TierRegulations): boolean {
  switch (action) {
    case 'FUEL_BANNED':
      return regs.fuelRule === 'BANNED';
    case 'FUEL_80':
      return regs.fuelRule === 'TANK_80';
    case 'FUEL_50':
      return regs.fuelRule === 'TANK_50';
    case 'POINTS_TOP10_STD':
      return regs.pointsSystem === 'TOP10_STD';
    case 'POINTS_TOP8_CLASSIC':
      return regs.pointsSystem === 'TOP8_CLASSIC';
    case 'POINTS_ALL_20':
      return regs.pointsSystem === 'ALL_20';
    case 'MOD_DOUBLE_FINALE_ON':
      return regs.doublePointsFinale;
    case 'MOD_DOUBLE_FINALE_OFF':
      return !regs.doublePointsFinale;
    case 'MOD_POLE_BONUS_ON':
      return regs.polePositionBonus;
    case 'MOD_POLE_BONUS_OFF':
      return !regs.polePositionBonus;
    case 'MOD_FASTEST_LAP_ON':
      return regs.fastestLapBonus;
    case 'MOD_FASTEST_LAP_OFF':
      return !regs.fastestLapBonus;
    case 'GRID_CLASSIC':
      return regs.gridFormat === 'CLASSIC_QUALI';
    case 'GRID_REVERSE_TOP10':
      return regs.gridFormat === 'REVERSE_TOP10';
    case 'GRID_REVERSE_FULL':
      return regs.gridFormat === 'REVERSE_FULL';
    case 'TIRE_FREE':
      return regs.tireRule === 'FREE';
    case 'TIRE_TWO_DRY':
      return regs.tireRule === 'MANDATORY_TWO_DRY';
    case 'TIRE_TOP10_QUALI':
      return regs.tireRule === 'TOP10_QUALI_TIRE';
    case 'SPEC_FRENI_ON':
      return regs.specParts.includes(PartType.FRENI);
    case 'SPEC_FRENI_OFF':
      return !regs.specParts.includes(PartType.FRENI);
    case 'SPEC_SOSPENSIONI_ON':
      return regs.specParts.includes(PartType.SOSPENSIONI);
    case 'SPEC_SOSPENSIONI_OFF':
      return !regs.specParts.includes(PartType.SOSPENSIONI);
    case 'SPEC_CAMBIO_ON':
      return regs.specParts.includes(PartType.CAMBIO);
    case 'SPEC_CAMBIO_OFF':
      return !regs.specParts.includes(PartType.CAMBIO);
    case 'SAFETY_VSC_SC':
      return regs.safetyRule === 'VSC_AND_SC';
    case 'SAFETY_SC_ONLY':
      return regs.safetyRule === 'SC_ONLY';
    case 'ERS_ALLOWED':
      return regs.ersAllowed;
    case 'ERS_BANNED':
      return !regs.ersAllowed;
    default:
      return false;
  }
}

export default function ChampionshipSection({
  career,
  initialTab = 'STANDINGS',
  onChangeTab,
  onVoteGma,
  onProposeGmaRule,
  onClose,
}: ChampionshipSectionProps) {
  const playerTeam = getPlayerTeam(career);
  const [selectedTier, setSelectedTier] = useState<SeriesTier>(playerTeam.tier);
  const [subTab, setSubTab] = useState<'STANDINGS' | 'CALENDAR' | 'GMA'>(initialTab);
  const [standingsTab, setStandingsTab] = useState<'DRIVERS' | 'TEAMS'>('DRIVERS');
  const [proposalGroup, setProposalGroup] = useState<GmaProposalOption['group']>('CARBURANTE');
  const [showProposalPanel, setShowProposalPanel] = useState(true);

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
                  onClick={() => {
                    setSubTab(t.id);
                    onChangeTab?.(t.id);
                  }}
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
        </div>
      }
      headerRightExtra={
        <span className="text-[11px] text-zinc-300 font-mono-tabular whitespace-nowrap">
          Influenza GMA: <strong className="text-orange-400">{playerTeam.gmaVotePoints}</strong>
        </span>
      }
    >
      <div className="flex-1 min-h-0 p-2 flex flex-col overflow-hidden">
      {/* STANDINGS (Full-height single table with Classifica Piloti / Classifica Costruttori tabs) */}
      {subTab === 'STANDINGS' && (
        <div className="flex-1 min-h-0 flex flex-col gap-2 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 shrink-0 bg-zinc-950/88 border border-white/10 rounded-xl px-2.5 py-1.5">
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

      {/* CALENDAR (Highlighted Next GP Preview + Full Round Grid) */}
      {subTab === 'CALENDAR' && (() => {
        const highlightIdx =
          selectedTier === playerTeam.tier
            ? career.currentRoundIndex % Math.max(1, calendarCircuitIds.length)
            : 0;
        const nextCircuitId = calendarCircuitIds[highlightIdx] ?? calendarCircuitIds[0];
        const nextCircuit = career.circuits.find((x) => x.id === nextCircuitId) ?? career.circuits[0];
        const nextPreview = getCircuitPreviewInfo(nextCircuit);

        return (
          <div className="flex-1 min-h-0 flex flex-col gap-2 overflow-hidden">
            {/* Highlighted Next Grand Prix Banner */}
            <div className="shrink-0 bg-zinc-950/90 border border-orange-500/60 rounded-xl p-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5 min-w-0">
                <div className="flex items-center gap-2 text-[11px]">
                  <span className="px-2 py-0.5 rounded bg-orange-500 text-zinc-950 font-extrabold uppercase tracking-wide">
                    {selectedTier === playerTeam.tier ? `Prossimo GP · Round ${highlightIdx + 1}` : `Round ${highlightIdx + 1} · ${selectedTier}`}
                  </span>
                  <span className="text-zinc-400">
                    {nextCircuit.country} · {nextCircuit.isNight ? 'Notturna' : 'Diurna'}
                  </span>
                </div>
                <h2 className="font-display text-lg sm:text-xl font-bold text-white leading-tight">
                  {nextCircuit.name}
                </h2>
              </div>

              <div className="grid grid-cols-4 gap-1.5 text-xs">
                <div className="bg-zinc-900/90 border border-white/10 rounded-lg px-2 py-1">
                  <div className="text-[10px] text-zinc-400">Distanza Gara</div>
                  <div className="font-mono-tabular font-bold text-white">
                    {nextCircuit.laps} Giri · {nextCircuit.lengthKm}km
                  </div>
                </div>
                <div className="bg-zinc-900/90 border border-white/10 rounded-lg px-2 py-1">
                  <div className="text-[10px] text-zinc-400">Meteo Previsto</div>
                  <div className="font-semibold text-sky-300">{nextPreview.weatherLabel}</div>
                </div>
                <div className="bg-zinc-900/90 border border-white/10 rounded-lg px-2 py-1">
                  <div className="text-[10px] text-zinc-400">Mescole Consigliate</div>
                  <div className="font-semibold text-amber-300">{nextPreview.recommendedCompounds}</div>
                </div>
                <div className="bg-zinc-900/90 border border-white/10 rounded-lg px-2 py-1">
                  <div className="text-[10px] text-zinc-400">Caratteristiche</div>
                  <div className="font-mono-tabular font-semibold text-zinc-200">
                    Mot {nextCircuit.keyStats.motore}/5 · Aero {nextCircuit.keyStats.aerodinamica}/5
                  </div>
                </div>
              </div>
            </div>

            {/* Season Calendar Rounds Grid */}
            <div className="flex-1 min-h-0 bg-zinc-950/88 border border-white/10 rounded-xl p-2 flex flex-col overflow-hidden">
              <div className="flex-1 min-h-0 panel-scroll overflow-y-auto grid grid-cols-3 gap-2 pr-1">
                {calendarCircuitIds.map((cId, idx) => {
                  const c = career.circuits.find((x) => x.id === cId) ?? career.circuits[0];
                  const isCurrent = selectedTier === playerTeam.tier && idx === career.currentRoundIndex;
                  const done = selectedTier === playerTeam.tier && idx < career.currentRoundIndex;
                  const cPreview = getCircuitPreviewInfo(c);

                  return (
                    <div
                      key={`${cId}_${idx}`}
                      className={`p-3 rounded-xl border space-y-1.5 ${
                        isCurrent
                          ? 'bg-orange-500/20 border-orange-500 ring-1 ring-orange-400/50'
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
                        <span className="text-sky-300 font-sans truncate">{cPreview.weatherLabel}</span>
                        <span className="col-span-2 text-amber-300 font-sans truncate">
                          Mescole: {cPreview.recommendedCompounds}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        );
      })()}

      {/* GMA ASSEMBLY — Compact Mobile Landscape Layout */}
      {subTab === 'GMA' && (() => {
        const tierRegs = getTierRegulations(career, selectedTier);
        const upcomingRounds = getUpcomingGmaSchedule(career);
        const activeProposal = career.gmaRules.find((r) => r.status === 'PROPOSED') ?? null;
        const canPropose = !activeProposal && playerTeam.gmaVotePoints >= GMA_PROPOSAL_COST;
        const groupOptions = GMA_PROPOSAL_CATALOG.filter((o) => o.group === proposalGroup);
        const totalRounds = career.calendars[playerTeam.tier].length;

        const modifiersSummary = [
          tierRegs.doublePointsFinale ? 'Doppi Finale' : null,
          tierRegs.polePositionBonus ? 'Pole +2' : null,
          tierRegs.fastestLapBonus ? 'GV +1' : null,
        ].filter(Boolean) as string[];

        const specPartsSummary =
          tierRegs.specParts.length > 0
            ? tierRegs.specParts.map((p) => getPartLabel(p)).join(', ')
            : 'Nessuno';

        const activeRegCells: Array<{ label: string; value: string; accent?: 'emerald' | 'amber' | 'sky' | 'rose' | 'zinc' }> = [
          {
            label: 'Rifornimento Carburante',
            value: getFuelRuleLabel(tierRegs.fuelRule),
            accent: tierRegs.fuelRule === 'BANNED' ? 'zinc' : 'amber',
          },
          {
            label: 'Sistema Punteggio',
            value: getPointsSystemLabel(tierRegs.pointsSystem),
            accent: 'sky',
          },
          {
            label: 'Bonus & Modificatori',
            value: modifiersSummary.length > 0 ? modifiersSummary.join(' · ') : 'Nessun bonus attivo',
            accent: modifiersSummary.length > 0 ? 'emerald' : 'zinc',
          },
          {
            label: 'Format Griglia Partenza',
            value: getGridFormatLabel(tierRegs.gridFormat),
            accent: tierRegs.gridFormat === 'CLASSIC_QUALI' ? 'zinc' : 'amber',
          },
          {
            label: 'Regolamento Gomme',
            value: getTireRuleLabel(tierRegs.tireRule),
            accent: tierRegs.tireRule === 'FREE' ? 'zinc' : 'sky',
          },
          {
            label: 'Componenti Standard',
            value: specPartsSummary,
            accent: tierRegs.specParts.length > 0 ? 'rose' : 'zinc',
          },
          {
            label: 'Sicurezza in Pista',
            value: tierRegs.safetyRule === 'SC_ONLY' ? 'Solo Safety Car Reale' : 'VSC + Safety Car Reale',
            accent: tierRegs.safetyRule === 'SC_ONLY' ? 'amber' : 'emerald',
          },
          {
            label: 'Sistema Ibrido ERS',
            value: tierRegs.ersAllowed ? 'Permesso (Boost Elettrico)' : 'Vietato',
            accent: tierRegs.ersAllowed ? 'emerald' : 'rose',
          },
        ];

        const cellAccentClass = (accent?: string) => {
          switch (accent) {
            case 'emerald':
              return 'border-emerald-500/35 text-emerald-300';
            case 'amber':
              return 'border-amber-500/35 text-amber-300';
            case 'sky':
              return 'border-sky-500/35 text-sky-300';
            case 'rose':
              return 'border-rose-500/35 text-rose-300';
            default:
              return 'border-white/10 text-zinc-200';
          }
        };

        return (
          <div className="flex-1 min-h-0 grid grid-cols-12 gap-2 overflow-hidden">
            {/* LEFT COLUMN: Active Rules + Schedule + Active Vote */}
            <div className={`${showProposalPanel ? 'col-span-7' : 'col-span-12'} min-h-0 flex flex-col gap-2 overflow-hidden`}>
              {/* Active Regulations 2x4 compact grid */}
              <div className="shrink-0 bg-zinc-950/90 border border-white/10 rounded-xl p-2 flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-zinc-200">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    Regole in Vigore · {selectedTier}
                  </div>
                  <button
                    onClick={() => setShowProposalPanel((prev) => !prev)}
                    className={`px-2 py-0.5 rounded-md text-[10px] font-bold flex items-center gap-1 border cursor-pointer transition-colors ${
                      showProposalPanel
                        ? 'bg-orange-500 border-orange-400 text-zinc-950'
                        : 'bg-zinc-900 border-orange-500/50 text-orange-300 hover:bg-orange-500/20'
                    }`}
                  >
                    <ScrollText className="w-3 h-3" />
                    {showProposalPanel ? 'Nascondi Proposte' : '📜 Proponi Modifica Regola'}
                  </button>
                </div>

                <div className="grid grid-cols-4 gap-1.5">
                  {activeRegCells.map((cell) => (
                    <div
                      key={cell.label}
                      className={`bg-zinc-900/85 border rounded-lg px-2 py-1.5 min-w-0 ${cellAccentClass(cell.accent)}`}
                    >
                      <div className="text-[9px] uppercase tracking-wide text-zinc-400 truncate">
                        {cell.label}
                      </div>
                      <div className="text-[10.5px] font-bold leading-tight mt-0.5 truncate" title={cell.value}>
                        {cell.value}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Upcoming GMA Votes Schedule Bar */}
              <div className="shrink-0 bg-zinc-950/90 border border-white/10 rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-zinc-300 shrink-0">
                  <Calendar className="w-3 h-3 text-orange-400" />
                  Prossime Votazioni GMA:
                </div>
                <div className="flex items-center gap-1 flex-wrap justify-end">
                  {upcomingRounds.length > 0 ? (
                    upcomingRounds.map((round) => {
                      const isNext = round === career.currentRoundIndex + 1;
                      return (
                        <span
                          key={round}
                          className={`px-1.5 py-0.5 rounded text-[10px] font-mono-tabular font-semibold border ${
                            isNext
                              ? 'bg-orange-500/20 border-orange-500/50 text-orange-300'
                              : 'bg-zinc-900 border-white/10 text-zinc-300'
                          }`}
                        >
                          R{round}/{totalRounds}
                          {round === totalRounds ? ' (Finale)' : ''}
                        </span>
                      );
                    })
                  ) : (
                    <span className="text-[10px] text-zinc-500">Nessuna altra convocazione in stagione</span>
                  )}
                </div>
              </div>

              {/* Active Vote Card (with 9 AI team leanings) */}
              <div className="flex-1 min-h-0 bg-zinc-950/90 border border-white/10 rounded-xl p-2.5 flex flex-col gap-2 overflow-y-auto panel-scroll">
                {activeProposal ? (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="px-1.5 py-0.5 rounded bg-orange-500/20 border border-orange-500/40 text-orange-300 font-bold uppercase tracking-wide text-[9.5px] shrink-0">
                          {activeProposal.category} · {activeProposal.targetSeries === 'ALL' ? 'Tutte' : activeProposal.targetSeries}
                        </span>
                        {activeProposal.proposedByPlayer && (
                          <span className="px-1.5 py-0.5 rounded bg-sky-500/20 border border-sky-500/40 text-sky-300 font-bold text-[9.5px] shrink-0">
                            Tua Proposta
                          </span>
                        )}
                        {activeProposal.scheduledRound && (
                          <span className="text-[10px] font-mono-tabular text-zinc-400 shrink-0">
                            Scrutinio fine R{activeProposal.scheduledRound}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 text-[10.5px] font-mono-tabular shrink-0">
                        <span className="text-emerald-400 font-bold">Sì: {activeProposal.votesFor}</span>
                        <span className="text-rose-400 font-bold">No: {activeProposal.votesAgainst}</span>
                      </div>
                    </div>

                    <div>
                      <h3 className="text-sm font-bold text-white leading-tight">
                        {activeProposal.title}
                      </h3>
                      <p className="text-[10.5px] text-zinc-300 mt-0.5 leading-snug">
                        {activeProposal.description}
                      </p>
                    </div>

                    {/* Vote buttons */}
                    <div className="grid grid-cols-3 gap-1.5 shrink-0">
                      <button
                        disabled={activeProposal.playerVoted !== null || playerTeam.gmaVotePoints <= 0}
                        onClick={() => onVoteGma(activeProposal.id, 'FOR')}
                        className={`py-1.5 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 border cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed transition-colors ${
                          activeProposal.playerVoted === 'FOR'
                            ? 'bg-emerald-600 border-emerald-500 text-white'
                            : 'bg-zinc-900 border-white/10 text-zinc-200 hover:bg-emerald-600/30'
                        }`}
                      >
                        <Check className="w-3.5 h-3.5" />
                        A Favore
                      </button>
                      <button
                        disabled={activeProposal.playerVoted !== null || playerTeam.gmaVotePoints <= 0}
                        onClick={() => onVoteGma(activeProposal.id, 'AGAINST')}
                        className={`py-1.5 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 border cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed transition-colors ${
                          activeProposal.playerVoted === 'AGAINST'
                            ? 'bg-rose-600 border-rose-500 text-white'
                            : 'bg-zinc-900 border-white/10 text-zinc-200 hover:bg-rose-600/30'
                        }`}
                      >
                        <X className="w-3.5 h-3.5" />
                        Contro
                      </button>
                      <button
                        disabled={activeProposal.playerVoted !== null}
                        onClick={() => onVoteGma(activeProposal.id, 'ABSTAIN')}
                        className={`py-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed transition-colors ${
                          activeProposal.playerVoted === 'ABSTAIN'
                            ? 'bg-zinc-700 border-white/30 text-white'
                            : 'bg-zinc-950 border-white/10 text-zinc-300 hover:text-white'
                        }`}
                      >
                        Astieniti
                      </button>
                    </div>

                    {activeProposal.playerVoted !== null && (
                      <div className="text-[10px] text-amber-300 font-semibold">
                        Voto registrato:{' '}
                        {activeProposal.playerVoted === 'FOR'
                          ? 'A Favore'
                          : activeProposal.playerVoted === 'AGAINST'
                            ? 'Contro'
                            : 'Astensione'}{' '}
                        · Applicazione effettiva dopo lo scrutinio a fine GP.
                      </div>
                    )}

                    {/* 9 AI Teams Vote Leanings */}
                    {activeProposal.aiVotes && activeProposal.aiVotes.length > 0 && (
                      <div className="pt-1.5 border-t border-white/10 space-y-1">
                        <div className="text-[9.5px] font-bold uppercase tracking-wider text-zinc-400">
                          Orientamento delle altre {activeProposal.aiVotes.length} scuderie AI
                        </div>
                        <div className="grid grid-cols-3 gap-1">
                          {activeProposal.aiVotes.map((av) => (
                            <div
                              key={av.teamId}
                              title={av.teamName}
                              className={`flex items-center justify-between gap-1 px-1.5 py-0.5 rounded border text-[10px] ${
                                av.leaning === 'FOR'
                                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                                  : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                              }`}
                            >
                              <span className="font-mono-tabular font-bold text-zinc-200 truncate">
                                {av.shortCode}
                              </span>
                              <span className="font-bold shrink-0">
                                {av.leaning === 'FOR' ? 'Sì' : 'No'}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="flex-1 flex flex-col items-center justify-center text-center gap-1 py-4">
                    <Scale className="w-6 h-6 text-zinc-600" />
                    <div className="text-xs font-bold text-zinc-200">
                      Nessuna votazione aperta
                    </div>
                    <p className="text-[10.5px] text-zinc-400 max-w-sm">
                      Usa il pannello <span className="text-orange-300 font-semibold">Proponi Modifica Regola</span> a destra spendendo {GMA_PROPOSAL_COST} pt influenza GMA, oppure attendi la prossima convocazione programmata.
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* RIGHT COLUMN: Proponi Modifica Regola */}
            {showProposalPanel && (
              <div className="col-span-5 min-h-0 bg-zinc-950/90 border border-orange-500/35 rounded-xl p-2 flex flex-col gap-1.5 overflow-hidden">
                <div className="flex items-center justify-between gap-1.5 shrink-0 border-b border-white/10 pb-1.5">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-[11px] font-bold text-white truncate">
                      📜 Proponi Modifica Regola ({selectedTier})
                    </span>
                  </div>
                  <span className="px-1.5 py-0.5 rounded bg-orange-500/15 border border-orange-500/40 text-orange-300 font-mono-tabular text-[9.5px] font-bold shrink-0">
                    Costo: {GMA_PROPOSAL_COST} pt
                  </span>
                </div>

                {/* Group filter pills */}
                <div className="grid grid-cols-6 gap-1 shrink-0">
                  {PROPOSAL_GROUPS.map((g) => (
                    <button
                      key={g.id}
                      onClick={() => setProposalGroup(g.id)}
                      className={`py-1 rounded text-[9.5px] font-bold cursor-pointer transition-colors truncate ${
                        proposalGroup === g.id
                          ? 'bg-orange-500 text-zinc-950'
                          : 'bg-zinc-900 text-zinc-400 hover:text-white border border-white/5'
                      }`}
                    >
                      {g.label}
                    </button>
                  ))}
                </div>

                {/* Status hint when locked */}
                {!canPropose && (
                  <div className="shrink-0 text-[10px] px-2 py-1 rounded-md bg-zinc-900 border border-amber-500/30 text-amber-300 leading-tight">
                    {activeProposal
                      ? 'Votazione già aperta — attendi lo scrutinio del prossimo GP per proporre una nuova regola.'
                      : `Servono almeno ${GMA_PROPOSAL_COST} pt influenza GMA (disponibili: ${playerTeam.gmaVotePoints}).`}
                  </div>
                )}

                {/* Scrollable options list */}
                <div className="flex-1 min-h-0 overflow-y-auto panel-scroll space-y-1 pr-0.5">
                  {groupOptions.map((opt) => {
                    const alreadyActive = isRegulationOptionActive(opt.action, tierRegs);
                    return (
                      <div
                        key={opt.action}
                        className={`rounded-lg border px-2 py-1.5 flex items-center justify-between gap-2 ${
                          alreadyActive
                            ? 'bg-emerald-500/8 border-emerald-500/30'
                            : 'bg-zinc-900/85 border-white/10'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[10.5px] font-bold text-white truncate">
                              {opt.shortLabel}
                            </span>
                            {alreadyActive && (
                              <span className="px-1 py-px rounded bg-emerald-500/20 text-emerald-300 text-[8.5px] font-bold uppercase shrink-0">
                                Attiva
                              </span>
                            )}
                          </div>
                          <div className="text-[9.5px] text-zinc-400 leading-tight line-clamp-2 mt-0.5">
                            {opt.description}
                          </div>
                        </div>

                        <button
                          disabled={!canPropose || alreadyActive}
                          onClick={() =>
                            onProposeGmaRule(
                              {
                                title: opt.title,
                                description: opt.description,
                                category: opt.category,
                                ruleKey: opt.ruleKey,
                                regulationAction: opt.action,
                                targetSeries: selectedTier,
                                effectiveTiming: 'IMMEDIATE',
                              },
                              selectedTier
                            )
                          }
                          className="px-2 py-1 rounded-md bg-orange-500 hover:bg-orange-400 disabled:bg-zinc-800 disabled:text-zinc-500 text-zinc-950 text-[10px] font-bold whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed transition-colors"
                        >
                          {alreadyActive ? 'In vigore' : 'Proponi'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        );
      })()}
      </div>
    </FullscreenSectionShell>
  );
}
