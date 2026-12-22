import { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Fuel,
  Gauge,
  Palette,
  Star,
  Target,
  TrendingUp,
  Trophy,
  User,
  Wrench,
} from 'lucide-react';
import {
  ChassisProfile,
  LastSeasonSummary,
  LiveryConfig,
  LiveryPattern,
  SeriesTier,
  Team,
} from '../types/game';
import { formatMoney } from '../utils/careerEngine';
import CarShowroom3D from './three/CarShowroom3D';

interface PreSeasonSetupScreenProps {
  mode: 'NEW_CAREER' | 'NEW_SEASON';
  team: Team;
  seasonNumber: number;
  initialManagerName: string;
  lastSeasonSummary?: LastSeasonSummary | null;
  onBack?: () => void;
  onConfirm: (payload: {
    managerName: string;
    livery: LiveryConfig;
    seasonTargetPos: number;
    chairmanBudgetGrant?: number;
    chassisCost?: number;
    chassisProfile?: ChassisProfile;
  }) => void;
}

type SupplierTier = 'ECONOMY' | 'BALANCED' | 'HIGHTECH';

interface GoalOption {
  id: 'CONSERVATIVE' | 'BALANCED' | 'AMBITIOUS';
  title: string;
  targetPos: number;
  targetLabel: string;
  budget: number;
  note: string;
}

const PATTERNS: Array<{ id: LiveryPattern; label: string }> = [
  { id: LiveryPattern.STRIPES, label: 'Strisce Racing' },
  { id: LiveryPattern.DIAGONAL, label: 'Bicolore Diagonale' },
  { id: LiveryPattern.ARROW, label: 'Freccia Laterale' },
  { id: LiveryPattern.CHEVRON, label: 'Scacchiera Aero' },
  { id: LiveryPattern.CARBON_FADE, label: 'Gradiente Carbonio' },
];

function getGoalOptionsForTier(tier: SeriesTier): GoalOption[] {
  if (tier === SeriesTier.WMC) {
    return [
      {
        id: 'CONSERVATIVE',
        title: 'Consolidamento',
        targetPos: 7,
        targetLabel: 'Top 7 Costruttori',
        budget: 6_000_000,
        note: 'Obiettivo prudente per proteggere i conti e crescere con calma.',
      },
      {
        id: 'BALANCED',
        title: 'Fascia Alta (Consigliato)',
        targetPos: 5,
        targetLabel: 'Top 5 Costruttori',
        budget: 9_000_000,
        note: 'Budget equilibrato per un telaio competitivo e sviluppo costante.',
      },
      {
        id: 'AMBITIOUS',
        title: 'Assalto al Titolo',
        targetPos: 2,
        targetLabel: 'Podio / Titolo (Top 2)',
        budget: 12_000_000,
        note: 'Budget massimo dal Presidente: pressione elevata sui risultati.',
      },
    ];
  }
  if (tier === SeriesTier.APSC) {
    return [
      {
        id: 'CONSERVATIVE',
        title: 'Piazzamento Sicuro',
        targetPos: 7,
        targetLabel: 'Top 7 Costruttori',
        budget: 3_000_000,
        note: 'Traguardo accessibile mantenendo margini di sicurezza.',
      },
      {
        id: 'BALANCED',
        title: 'Contendente (Consigliato)',
        targetPos: 5,
        targetLabel: 'Top 5 Costruttori',
        budget: 4_500_000,
        note: 'Finanziamento bilanciato per puntare con decisione ai punti.',
      },
      {
        id: 'AMBITIOUS',
        title: 'Corsa al Podio / WMC',
        targetPos: 3,
        targetLabel: 'Podio / Top 3',
        budget: 6_000_000,
        note: 'Massimo sforzo finanziario per lottare per la promozione in WMC.',
      },
    ];
  }
  return [
    {
      id: 'CONSERVATIVE',
      title: 'Crescita Graduale',
      targetPos: 7,
      targetLabel: 'Top 7 Costruttori',
      budget: 1_500_000,
      note: 'Obiettivo sostenibile ideale per accumulare margine finanziario.',
    },
    {
      id: 'BALANCED',
      title: 'Centro Classifica (Consigliato)',
      targetPos: 5,
      targetLabel: 'Top 5 Costruttori',
      budget: 2_200_000,
      note: 'Budget medio perfetto per finanziare un telaio competitivo.',
    },
    {
      id: 'AMBITIOUS',
      title: 'Podio / Lotta Titolo',
      targetPos: 3,
      targetLabel: 'Podio / Top 3',
      budget: 3_000_000,
      note: 'Budget massimo del Presidente per attaccare il vertice ERS.',
    },
  ];
}

function getSupplierCosts(tier: SeriesTier): Record<SupplierTier, { label: string; stars: number; costPerModule: number; summary: string }> {
  // Balanced = exact 75% of mid Chairman budget across 4 modules; HighTech = exact 95% of max Chairman budget across 4 modules
  if (tier === SeriesTier.WMC) {
    return {
      ECONOMY: { label: 'Economico', stars: 2, costPerModule: 900_000, summary: '2★ · Risparmio' },
      BALANCED: { label: 'Bilanciato', stars: 3, costPerModule: 1_687_500, summary: '3★ · Standard' },
      HIGHTECH: { label: 'Alta Tecnologia', stars: 4, costPerModule: 2_850_000, summary: '4★ · Elite' },
    };
  }
  if (tier === SeriesTier.APSC) {
    return {
      ECONOMY: { label: 'Economico', stars: 2, costPerModule: 450_000, summary: '2★ · Risparmio' },
      BALANCED: { label: 'Bilanciato', stars: 3, costPerModule: 843_750, summary: '3★ · Standard' },
      HIGHTECH: { label: 'Alta Tecnologia', stars: 4, costPerModule: 1_425_000, summary: '4★ · Elite' },
    };
  }
  return {
    ECONOMY: { label: 'Economico', stars: 2, costPerModule: 220_000, summary: '2★ · Risparmio' },
    BALANCED: { label: 'Bilanciato', stars: 3, costPerModule: 412_500, summary: '3★ · Standard' },
    HIGHTECH: { label: 'Alta Tecnologia', stars: 4, costPerModule: 712_500, summary: '4★ · Elite' },
  };
}

const CHASSIS_MODULES: Array<{
  key: keyof ChassisProfile;
  title: string;
  effectText: Record<SupplierTier, string>;
}> = [
  {
    key: 'tyreWear',
    title: 'Gestione Gomme',
    effectText: {
      ECONOMY: '+8% usura pneumatici',
      BALANCED: 'Usura standard (0%)',
      HIGHTECH: '-8% usura pneumatici in gara',
    },
  },
  {
    key: 'fuelEfficiency',
    title: 'Efficienza Carburante',
    effectText: {
      ECONOMY: '+7% consumo carburante',
      BALANCED: 'Consumo standard (0%)',
      HIGHTECH: '-7% consumo carburante al giro',
    },
  },
  {
    key: 'improvability',
    title: 'Migliorabilità',
    effectText: {
      ECONOMY: '-12% crescita in Fabbrica',
      BALANCED: 'Potenziale standard (0%)',
      HIGHTECH: '+12% velocità & tetto sviluppo',
    },
  },
  {
    key: 'repairability',
    title: 'Riparabilità',
    effectText: {
      ECONOMY: 'Pit riparazione più lento',
      BALANCED: 'Riparazioni standard (0%)',
      HIGHTECH: '+12% affidabilità & -0.45s pit',
    },
  },
];

function ModuleIcon({ k }: { k: keyof ChassisProfile }) {
  if (k === 'tyreWear') return <Gauge className="w-4 h-4 text-orange-400" />;
  if (k === 'fuelEfficiency') return <Fuel className="w-4 h-4 text-emerald-400" />;
  if (k === 'improvability') return <TrendingUp className="w-4 h-4 text-sky-400" />;
  return <Wrench className="w-4 h-4 text-amber-400" />;
}

function renderStars(count: number) {
  return (
    <div className="flex items-center gap-0.5">
      {Array.from({ length: 5 }).map((_, i) => (
        <Star
          key={i}
          className={`w-3.5 h-3.5 ${
            i < count ? 'fill-amber-400 text-amber-400' : 'text-zinc-700'
          }`}
        />
      ))}
    </div>
  );
}

export default function PreSeasonSetupScreen({
  mode,
  team,
  seasonNumber,
  initialManagerName,
  lastSeasonSummary,
  onBack,
  onConfirm,
}: PreSeasonSetupScreenProps) {
  const [managerName, setManagerName] = useState(initialManagerName);
  const [livery, setLivery] = useState<LiveryConfig>(team.livery);
  const [targetPos, setTargetPos] = useState<number>(team.seasonTargetPos);

  // 3-Step New Season State
  const [wizardStep, setWizardStep] = useState<1 | 2 | 3>(1);
  const goalOptions = getGoalOptionsForTier(team.tier);
  const [selectedGoalId, setSelectedGoalId] = useState<GoalOption['id']>('BALANCED');
  const [suppliers, setSuppliers] = useState<Record<keyof ChassisProfile, SupplierTier>>({
    tyreWear: 'BALANCED',
    fuelEfficiency: 'BALANCED',
    improvability: 'BALANCED',
    repairability: 'BALANCED',
  });

  // -----------------------------------------------------------------------
  // MODE 1: NEW CAREER SETUP (Preserved cleanly for MainMenu flow)
  // -----------------------------------------------------------------------
  if (mode === 'NEW_CAREER') {
    const canStart = managerName.trim().length > 0;
    return (
      <div className="fixed inset-0 w-screen h-screen overflow-hidden bg-zinc-950 text-zinc-100 z-50">
        <img
          src="/images/garage-hq.webp"
          alt="Garage Configurazione Livrea"
          className="absolute inset-0 w-full h-full object-cover opacity-80"
        />
        <div className="absolute inset-0 bg-zinc-950/72" />

        <div className="relative z-10 w-full h-full flex flex-col gap-3 p-4 lg:p-6 overflow-hidden">
          <header className="shrink-0 bg-zinc-950/88 border border-white/15 rounded-2xl px-4 py-2.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              {onBack && (
                <button
                  onClick={onBack}
                  className="px-3 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/15 text-xs font-semibold text-white flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                  Cambia Scuderia
                </button>
              )}
              <div className="min-w-0">
                <div className="text-[11px] text-rose-400 font-semibold">
                  Configurazione Iniziale · {team.tier}
                </div>
                <h1 className="font-display text-2xl lg:text-3xl font-bold text-white leading-none truncate">
                  Personalizza Manager & Livrea — {team.name}
                </h1>
              </div>
            </div>

            <div className="hidden sm:flex items-center gap-3 text-xs font-mono-tabular shrink-0">
              <span className="text-zinc-400">Budget</span>
              <span className="text-emerald-400 font-bold">{formatMoney(team.budget)}</span>
            </div>
          </header>

          <div className="flex-1 min-h-0 grid grid-cols-12 gap-3 overflow-hidden">
            <div className="col-span-7 bg-zinc-950/82 border border-white/15 rounded-2xl relative overflow-hidden flex flex-col">
              <div className="px-4 pt-3 flex items-center justify-between shrink-0 z-10">
                <span className="text-xs font-semibold text-zinc-300 flex items-center gap-1.5">
                  <Palette className="w-3.5 h-3.5 text-rose-400" />
                  Anteprima Monoposto 3D Stagione {seasonNumber}
                </span>
                <span className="text-[11px] text-zinc-400">Trascina per ruotare</span>
              </div>
              <div className="flex-1 min-h-0">
                <CarShowroom3D
                  livery={livery}
                  teamShortCode={team.shortCode}
                  cameraPreset="THREE_QUARTER"
                />
              </div>
            </div>

            <div className="col-span-5 bg-zinc-950/90 border border-white/15 rounded-2xl p-4 flex flex-col justify-between gap-2.5 min-h-0">
              <div className="flex-1 min-h-0 panel-scroll overflow-y-auto pr-1 space-y-3">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-zinc-300 flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5 text-rose-400" />
                    Nome Team Principal
                  </label>
                  <input
                    type="text"
                    value={managerName}
                    onChange={(e) => setManagerName(e.target.value)}
                    placeholder="Inserisci il tuo nome..."
                    className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-white/15 text-sm text-white focus:outline-none focus:border-rose-500"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-zinc-300">Disegno Livrea</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {PATTERNS.map((p) => (
                      <button
                        key={p.id}
                        onClick={() => setLivery({ ...livery, pattern: p.id })}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium flex items-center justify-between border transition-colors cursor-pointer ${
                          livery.pattern === p.id
                            ? 'bg-rose-600/25 border-rose-500 text-white'
                            : 'bg-zinc-900/75 border-white/10 text-zinc-300 hover:bg-zinc-800'
                        }`}
                      >
                        <span className="truncate">{p.label}</span>
                        {livery.pattern === p.id && <Check className="w-3 h-3 text-rose-400 shrink-0" />}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-zinc-300">3 Colori Monoposto</div>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { key: 'primaryColor', label: 'Primario' },
                        { key: 'secondaryColor', label: 'Secondario' },
                        { key: 'accentColor', label: 'Accento' },
                      ] as const
                    ).map((c) => (
                      <label
                        key={c.key}
                        className="bg-zinc-900/80 border border-white/10 rounded-xl px-2.5 py-2 flex items-center justify-between gap-1.5 cursor-pointer"
                      >
                        <span className="text-[11px] text-zinc-200">{c.label}</span>
                        <input
                          type="color"
                          value={livery[c.key]}
                          onChange={(e) => setLivery({ ...livery, [c.key]: e.target.value })}
                          className="w-6 h-6 rounded cursor-pointer bg-transparent border-0"
                        />
                      </label>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-zinc-300 flex items-center gap-1.5">
                    <Target className="w-3.5 h-3.5 text-rose-400" />
                    Obiettivo Stagionale Presidente
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {[
                      { pos: 1, label: 'Titolo (1°)' },
                      { pos: 3, label: 'Top 3' },
                      { pos: 6, label: 'Top 6' },
                      { pos: 9, label: 'Salvezza' },
                    ].map((opt) => (
                      <button
                        key={opt.pos}
                        onClick={() => setTargetPos(opt.pos)}
                        className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                          targetPos === opt.pos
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

              <button
                disabled={!canStart}
                onClick={() =>
                  onConfirm({
                    managerName: managerName.trim() || 'Team Principal',
                    livery,
                    seasonTargetPos: targetPos,
                  })
                }
                className="w-full py-3 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:bg-zinc-800 disabled:text-zinc-500 text-white font-display text-xl font-bold tracking-wide transition-colors shrink-0 cursor-pointer"
              >
                AVVIA STAGIONE ▶
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // -----------------------------------------------------------------------
  // MODE 2: INTERACTIVE 3-STEP NEW SEASON WIZARD (1:1 Motorsport Manager PC)
  // -----------------------------------------------------------------------
  const selectedGoal = goalOptions.find((g) => g.id === selectedGoalId) ?? goalOptions[1];
  const supplierCatalog = getSupplierCosts(team.tier);
  const chassisCost = (Object.keys(suppliers) as Array<keyof ChassisProfile>).reduce(
    (sum, k) => sum + supplierCatalog[suppliers[k]].costPerModule,
    0
  );
  const availableWithGrant = team.budget + selectedGoal.budget;
  const projectedFinalBudget = availableWithGrant - chassisCost;
  const canAffordChassis = projectedFinalBudget >= 0;

  const builtChassisProfile: ChassisProfile = {
    tyreWear: supplierCatalog[suppliers.tyreWear].stars,
    fuelEfficiency: supplierCatalog[suppliers.fuelEfficiency].stars,
    improvability: supplierCatalog[suppliers.improvability].stars,
    repairability: supplierCatalog[suppliers.repairability].stars,
  };

  const applyAllSuppliers = (tier: SupplierTier) => {
    setSuppliers({
      tyreWear: tier,
      fuelEfficiency: tier,
      improvability: tier,
      repairability: tier,
    });
  };

  return (
    <div className="fixed inset-0 w-screen h-screen overflow-hidden bg-zinc-950 text-zinc-100 z-50">
      <img
        src="/images/garage-hq.webp"
        alt="Preparazione Nuova Stagione"
        className="absolute inset-0 w-full h-full object-cover opacity-80"
      />
      <div className="absolute inset-0 bg-zinc-950/76" />

      <div className="relative z-10 w-full h-full flex flex-col gap-3 p-4 lg:p-5 overflow-hidden">
        {/* Header with 3-Step Navigation & Live Financial Math */}
        <header className="shrink-0 bg-zinc-950/90 border border-white/15 rounded-2xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[11px] text-rose-400 font-semibold">
              Inizio Nuova Stagione {seasonNumber} · {team.name} · {team.tier}
            </div>
            <h1 className="font-display text-2xl lg:text-3xl font-bold text-white leading-none truncate">
              {wizardStep === 1
                ? 'Passo 1 · Obiettivo del Presidente & Budget Stagionale'
                : wizardStep === 2
                  ? 'Passo 2 · Progettazione Telaio Base della Monoposto'
                  : `Passo 3 · Livrea & Avvio Stagione ${seasonNumber}`}
            </h1>
          </div>

          {/* Interactive Step Switcher */}
          <div className="flex items-center gap-1 p-1 bg-zinc-900 rounded-xl border border-white/10">
            {[
              { id: 1 as const, label: '1. Obiettivo & Budget' },
              { id: 2 as const, label: '2. Telaio Base' },
              { id: 3 as const, label: '3. Livrea & Avvio' },
            ].map((s) => {
              const disabled = s.id === 3 && !canAffordChassis;
              return (
                <button
                  key={s.id}
                  disabled={disabled}
                  onClick={() => setWizardStep(s.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                    wizardStep === s.id
                      ? 'bg-rose-600 text-white'
                      : 'text-zinc-300 hover:text-white'
                  }`}
                >
                  {s.label}
                </button>
              );
            })}
          </div>

          {/* Live Financial Recap */}
          <div className="hidden lg:flex items-center gap-4 text-xs font-mono-tabular shrink-0 bg-zinc-900/90 border border-white/10 rounded-xl px-3.5 py-2">
            <div>
              <div className="text-[10px] text-zinc-400">Cassa + Presidente</div>
              <div className="text-emerald-400 font-bold">{formatMoney(availableWithGrant)}</div>
            </div>
            <div className="text-zinc-600">-</div>
            <div>
              <div className="text-[10px] text-zinc-400">Costo Telaio</div>
              <div className="text-amber-300 font-bold">{formatMoney(chassisCost)}</div>
            </div>
            <div className="text-zinc-600">=</div>
            <div>
              <div className="text-[10px] text-zinc-400">Saldo Avvio</div>
              <div className={`font-bold ${canAffordChassis ? 'text-white' : 'text-rose-400'}`}>
                {formatMoney(projectedFinalBudget)}
              </div>
            </div>
          </div>
        </header>

        {/* STEP 1: CHAIRMAN OBJECTIVE & BUDGET */}
        {wizardStep === 1 && (
          <div className="flex-1 min-h-0 flex flex-col justify-between gap-3 overflow-hidden">
            <div className="flex-1 min-h-0 panel-scroll overflow-y-auto pr-1 space-y-3">
              {/* Previous Season Finish Banner */}
              <div className="bg-zinc-950/88 border border-white/15 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center text-amber-400 shrink-0">
                    <Trophy className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-xs text-zinc-400">
                      Bilancio Stagione {lastSeasonSummary?.finishedSeason ?? seasonNumber - 1} · Serie{' '}
                      {lastSeasonSummary?.previousTier ?? team.tier}
                    </div>
                    <div className="text-lg font-display font-bold text-white">
                      {lastSeasonSummary
                        ? `Chiusa al ${lastSeasonSummary.standingPos}° posto costruttori (${lastSeasonSummary.points} punti)`
                        : `Stagione ${seasonNumber - 1} completata`}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-5 text-xs font-mono-tabular">
                  {lastSeasonSummary && (
                    <div>
                      <div className="text-zinc-400">Premio Costruttori</div>
                      <div className="text-emerald-400 font-bold text-sm">
                        +{formatMoney(lastSeasonSummary.seasonBonus)}
                      </div>
                    </div>
                  )}
                  <div>
                    <div className="text-zinc-400">Saldo Attuale Scuderia</div>
                    <div className="text-white font-bold text-sm">{formatMoney(team.budget)}</div>
                  </div>
                  {lastSeasonSummary?.promoted && (
                    <div className="text-emerald-300 font-semibold text-xs">
                      Promozione in {lastSeasonSummary.newTier}
                    </div>
                  )}
                  {lastSeasonSummary?.relegated && (
                    <div className="text-amber-300 font-semibold text-xs">
                      Retrocessione in {lastSeasonSummary.newTier}
                    </div>
                  )}
                </div>
              </div>

              {/* 3 Season Goal Tiers */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {goalOptions.map((opt) => {
                  const active = selectedGoal.id === opt.id;
                  return (
                    <button
                      key={opt.id}
                      onClick={() => setSelectedGoalId(opt.id)}
                      className={`text-left p-4 rounded-2xl border flex flex-col justify-between gap-3 transition-colors cursor-pointer ${
                        active
                          ? 'bg-zinc-900/95 border-rose-500 ring-1 ring-rose-500/70'
                          : 'bg-zinc-950/86 border-white/12 hover:bg-zinc-900/80 hover:border-white/25'
                      }`}
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-rose-400">{opt.title}</span>
                          {active && <Check className="w-4 h-4 text-rose-400 shrink-0" />}
                        </div>
                        <div className="font-display text-2xl font-bold text-white leading-tight">
                          {opt.targetLabel}
                        </div>
                        <p className="text-xs text-zinc-400 leading-relaxed">{opt.note}</p>
                      </div>

                      <div className="pt-3 border-t border-white/10 flex items-end justify-between font-mono-tabular">
                        <div>
                          <div className="text-[10px] text-zinc-400">Budget dal Presidente</div>
                          <div className="text-xl font-bold text-emerald-400">
                            +{formatMoney(opt.budget)}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="text-[10px] text-zinc-400">Totale Post-Accredito</div>
                          <div className="text-xs font-bold text-white">
                            {formatMoney(team.budget + opt.budget)}
                          </div>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <footer className="shrink-0 bg-zinc-950/90 border border-white/15 rounded-2xl px-4 py-3 flex items-center justify-between gap-4">
              <div className="text-xs text-zinc-300">
                Obiettivo scelto: <strong className="text-white">{selectedGoal.targetLabel}</strong> ·
                Accredito <strong className="text-emerald-400 font-mono-tabular">+{formatMoney(selectedGoal.budget)}</strong>{' '}
                da investire nel telaio e nello sviluppo {seasonNumber}.
              </div>
              <button
                onClick={() => setWizardStep(2)}
                className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-display text-lg font-bold flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Avanti: Progetta Telaio
                <ArrowRight className="w-4 h-4" />
              </button>
            </footer>
          </div>
        )}

        {/* STEP 2: NEW CAR CHASSIS SUPPLIERS */}
        {wizardStep === 2 && (
          <div className="flex-1 min-h-0 flex flex-col justify-between gap-3 overflow-hidden">
            {/* Preset Quick Actions */}
            <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 bg-zinc-950/88 border border-white/15 rounded-2xl px-4 py-2.5">
              <div className="text-xs text-zinc-300">
                Investi il budget del Presidente nei 4 moduli del telaio {seasonNumber} (nessun denaro extra generato).
              </div>
              <div className="flex items-center gap-1.5">
                {(
                  [
                    { id: 'ECONOMY' as const, label: 'Tutto Economico' },
                    { id: 'BALANCED' as const, label: 'Tutto Bilanciato (75% medio)' },
                    { id: 'HIGHTECH' as const, label: 'Tutto Alta Tecnologia (95% max)' },
                  ]
                ).map((preset) => (
                  <button
                    key={preset.id}
                    onClick={() => applyAllSuppliers(preset.id)}
                    className="px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-white/12 text-[11px] font-semibold text-zinc-200 whitespace-nowrap cursor-pointer"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 4 Chassis Modules Grid */}
            <div className="flex-1 min-h-0 panel-scroll overflow-y-auto pr-1 grid grid-cols-1 md:grid-cols-2 gap-3">
              {CHASSIS_MODULES.map((mod) => {
                const chosenTier = suppliers[mod.key];
                const chosenSpec = supplierCatalog[chosenTier];
                return (
                  <div
                    key={mod.key}
                    className="bg-zinc-950/88 border border-white/15 rounded-2xl p-3.5 flex flex-col justify-between gap-2.5"
                  >
                    <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2">
                      <div className="flex items-center gap-2">
                        <ModuleIcon k={mod.key} />
                        <span className="font-display text-lg font-bold text-white">{mod.title}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        {renderStars(chosenSpec.stars)}
                        <span className="text-xs font-mono-tabular text-amber-300 font-bold">
                          {formatMoney(chosenSpec.costPerModule)}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      {(['ECONOMY', 'BALANCED', 'HIGHTECH'] as SupplierTier[]).map((tierId) => {
                        const info = supplierCatalog[tierId];
                        const isSelected = chosenTier === tierId;
                        return (
                          <button
                            key={tierId}
                            onClick={() =>
                              setSuppliers((prev) => ({
                                ...prev,
                                [mod.key]: tierId,
                              }))
                            }
                            className={`text-left p-2.5 rounded-xl border flex flex-col justify-between gap-1.5 transition-colors cursor-pointer ${
                              isSelected
                                ? 'bg-rose-600/20 border-rose-500 text-white'
                                : 'bg-zinc-900/75 border-white/10 text-zinc-300 hover:bg-zinc-800'
                            }`}
                          >
                            <div>
                              <div className="text-xs font-bold">{info.label}</div>
                              <div className="text-[10px] text-zinc-400 mt-0.5">
                                {mod.effectText[tierId]}
                              </div>
                            </div>
                            <div className="pt-1 border-t border-white/10 flex items-center justify-between text-[11px] font-mono-tabular">
                              <span className="text-amber-300">{info.stars}★</span>
                              <span className="font-semibold">{formatMoney(info.costPerModule)}</span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>

            <footer className="shrink-0 bg-zinc-950/90 border border-white/15 rounded-2xl px-4 py-3 flex items-center justify-between gap-4">
              <button
                onClick={() => setWizardStep(1)}
                className="px-4 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/15 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                Obiettivo ({selectedGoal.targetLabel})
              </button>

              <div className="text-xs font-mono-tabular text-center">
                {canAffordChassis ? (
                  <span className="text-zinc-300">
                    Costo totale telaio: <strong className="text-amber-300">{formatMoney(chassisCost)}</strong> ·
                    Saldo residuo avvio stagione:{' '}
                    <strong className="text-emerald-400">{formatMoney(projectedFinalBudget)}</strong>
                  </span>
                ) : (
                  <span className="text-rose-400 font-semibold">
                    Budget insufficiente ({formatMoney(projectedFinalBudget)}): riduci un fornitore o aumenta l’obiettivo nel Passo 1.
                  </span>
                )}
              </div>

              <button
                disabled={!canAffordChassis}
                onClick={() => setWizardStep(3)}
                className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:bg-zinc-800 disabled:text-zinc-500 text-white font-display text-lg font-bold flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
              >
                Avanti: Livrea {seasonNumber}
                <ArrowRight className="w-4 h-4" />
              </button>
            </footer>
          </div>
        )}

        {/* STEP 3: NEW SEASON 3D LIVERY & LAUNCH */}
        {wizardStep === 3 && (
          <div className="flex-1 min-h-0 grid grid-cols-12 gap-3 overflow-hidden">
            {/* Left 7 Cols: Live 3D Car Preview */}
            <div className="col-span-7 bg-zinc-950/84 border border-white/15 rounded-2xl relative overflow-hidden flex flex-col">
              <div className="px-4 pt-3 flex items-center justify-between shrink-0 z-10">
                <span className="text-xs font-semibold text-zinc-300 flex items-center gap-1.5">
                  <Palette className="w-3.5 h-3.5 text-rose-400" />
                  Livrea Ufficiale Stagione {seasonNumber} · {team.name}
                </span>
                <span className="text-[11px] text-zinc-400">Trascina per ruotare</span>
              </div>
              <div className="flex-1 min-h-0">
                <CarShowroom3D
                  livery={livery}
                  teamShortCode={team.shortCode}
                  cameraPreset="THREE_QUARTER"
                />
              </div>
            </div>

            {/* Right 5 Cols: 3 Colors, Pattern, Summary, Launch CTA */}
            <div className="col-span-5 bg-zinc-950/90 border border-white/15 rounded-2xl p-4 flex flex-col justify-between gap-2.5 min-h-0">
              <div className="flex-1 min-h-0 panel-scroll overflow-y-auto pr-1 space-y-3">
                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-zinc-300">Pattern Carrozzeria</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {PATTERNS.map((p) => (
                      <button
                        key={p.id}
                        onClick={() => setLivery({ ...livery, pattern: p.id })}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium flex items-center justify-between border transition-colors cursor-pointer ${
                          livery.pattern === p.id
                            ? 'bg-rose-600/25 border-rose-500 text-white'
                            : 'bg-zinc-900/75 border-white/10 text-zinc-300 hover:bg-zinc-800'
                        }`}
                      >
                        <span className="truncate">{p.label}</span>
                        {livery.pattern === p.id && <Check className="w-3 h-3 text-rose-400 shrink-0" />}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-zinc-300">3 Colori Livrea</div>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { key: 'primaryColor', label: 'Primario' },
                        { key: 'secondaryColor', label: 'Secondario' },
                        { key: 'accentColor', label: 'Accento' },
                      ] as const
                    ).map((c) => (
                      <label
                        key={c.key}
                        className="bg-zinc-900/80 border border-white/10 rounded-xl px-2.5 py-2 flex items-center justify-between gap-1.5 cursor-pointer"
                      >
                        <span className="text-[11px] text-zinc-200">{c.label}</span>
                        <input
                          type="color"
                          value={livery[c.key]}
                          onChange={(e) => setLivery({ ...livery, [c.key]: e.target.value })}
                          className="w-6 h-6 rounded cursor-pointer bg-transparent border-0"
                        />
                      </label>
                    ))}
                  </div>
                </div>

                {/* Compact Pre-Season Confirmation Summary */}
                <div className="bg-zinc-900/75 border border-white/10 rounded-xl p-3 space-y-2 text-xs">
                  <div className="font-semibold text-white border-b border-white/10 pb-1.5">
                    Riepilogo Stagione {seasonNumber}
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-400">Obiettivo Presidente</span>
                    <span className="text-white font-semibold">{selectedGoal.targetLabel}</span>
                  </div>
                  <div className="flex justify-between font-mono-tabular">
                    <span className="text-zinc-400">Budget Presidente / Telaio</span>
                    <span className="text-zinc-200">
                      <span className="text-emerald-400">+{formatMoney(selectedGoal.budget)}</span> /{' '}
                      <span className="text-amber-300">-{formatMoney(chassisCost)}</span>
                    </span>
                  </div>
                  <div className="flex justify-between font-mono-tabular">
                    <span className="text-zinc-400">Saldo Avvio Campionato</span>
                    <span className="text-emerald-400 font-bold">{formatMoney(projectedFinalBudget)}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-white/10 text-[11px]">
                    <div className="flex justify-between text-zinc-300">
                      <span>Gomme:</span>
                      <span className="text-amber-400 font-bold">{builtChassisProfile.tyreWear}★</span>
                    </div>
                    <div className="flex justify-between text-zinc-300">
                      <span>Carburante:</span>
                      <span className="text-amber-400 font-bold">{builtChassisProfile.fuelEfficiency}★</span>
                    </div>
                    <div className="flex justify-between text-zinc-300">
                      <span>Migliorab.:</span>
                      <span className="text-amber-400 font-bold">{builtChassisProfile.improvability}★</span>
                    </div>
                    <div className="flex justify-between text-zinc-300">
                      <span>Riparab.:</span>
                      <span className="text-amber-400 font-bold">{builtChassisProfile.repairability}★</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={() => setWizardStep(2)}
                  className="px-3.5 py-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/15 text-xs font-semibold text-white flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <ArrowLeft className="w-4 h-4" />
                  Telaio
                </button>
                <button
                  disabled={!canAffordChassis}
                  onClick={() =>
                    onConfirm({
                      managerName: managerName.trim() || 'Team Principal',
                      livery,
                      seasonTargetPos: selectedGoal.targetPos,
                      chairmanBudgetGrant: selectedGoal.budget,
                      chassisCost,
                      chassisProfile: builtChassisProfile,
                    })
                  }
                  className="flex-1 py-3 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:bg-zinc-800 disabled:text-zinc-500 text-white font-display text-xl font-bold tracking-wide transition-colors cursor-pointer"
                >
                  AVVIA STAGIONE {seasonNumber} ▶
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
