import { useState } from 'react';
import { ArrowLeft, Check, Palette, Target, User } from 'lucide-react';
import { LiveryConfig, LiveryPattern, Team } from '../types/game';
import { formatMoney } from '../utils/careerEngine';
import CarShowroom3D from './three/CarShowroom3D';

interface PreSeasonSetupScreenProps {
  mode: 'NEW_CAREER' | 'NEW_SEASON';
  team: Team;
  seasonNumber: number;
  initialManagerName: string;
  onBack?: () => void;
  onConfirm: (payload: {
    managerName: string;
    livery: LiveryConfig;
    seasonTargetPos: number;
  }) => void;
}

const PATTERNS: Array<{ id: LiveryPattern; label: string }> = [
  { id: LiveryPattern.STRIPES, label: 'Strisce Racing' },
  { id: LiveryPattern.DIAGONAL, label: 'Bicolore Diagonale' },
  { id: LiveryPattern.ARROW, label: 'Freccia Laterale' },
  { id: LiveryPattern.CHEVRON, label: 'Scacchiera Aero' },
  { id: LiveryPattern.CARBON_FADE, label: 'Gradiente Carbonio' },
];

export default function PreSeasonSetupScreen({
  mode,
  team,
  seasonNumber,
  initialManagerName,
  onBack,
  onConfirm,
}: PreSeasonSetupScreenProps) {
  const [managerName, setManagerName] = useState(initialManagerName);
  const [livery, setLivery] = useState<LiveryConfig>(team.livery);
  const [targetPos, setTargetPos] = useState<number>(team.seasonTargetPos);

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
        {/* Top Bar */}
        <header className="shrink-0 bg-zinc-950/88 border border-white/15 rounded-2xl px-4 py-2.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {mode === 'NEW_CAREER' && onBack && (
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
                {mode === 'NEW_CAREER'
                  ? `Configurazione Iniziale · ${team.tier}`
                  : `Inizio Stagione ${seasonNumber} · Categoria ${team.tier}`}
              </div>
              <h1 className="font-display text-2xl lg:text-3xl font-bold text-white leading-none truncate">
                {mode === 'NEW_CAREER'
                  ? `Personalizza Manager & Livrea — ${team.name}`
                  : `Presentazione Livrea & Obiettivo Stagione ${seasonNumber}`}
              </h1>
            </div>
          </div>

          <div className="hidden sm:flex items-center gap-3 text-xs font-mono-tabular shrink-0">
            <span className="text-zinc-400">Budget</span>
            <span className="text-emerald-400 font-bold">{formatMoney(team.budget)}</span>
          </div>
        </header>

        {/* Main 2-Column Landscape Content */}
        <div className="flex-1 min-h-0 grid grid-cols-12 gap-3 overflow-hidden">
          {/* Left 7 Cols: Live 3D Car Showroom Preview */}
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

          {/* Right 5 Cols: Manager Name, Livery, 3 Colors, Season Target */}
          <div className="col-span-5 bg-zinc-950/90 border border-white/15 rounded-2xl p-4 flex flex-col justify-between gap-2.5 min-h-0">
            <div className="flex-1 min-h-0 panel-scroll overflow-y-auto pr-1 space-y-3">
              {/* Team Principal Name */}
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
                  disabled={mode === 'NEW_SEASON'}
                  className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-white/15 text-sm text-white focus:outline-none focus:border-rose-500 disabled:opacity-70"
                />
              </div>

              {/* Livery Pattern */}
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

              {/* 3 Customizable Car Colors */}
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

              {/* Season Objective */}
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
