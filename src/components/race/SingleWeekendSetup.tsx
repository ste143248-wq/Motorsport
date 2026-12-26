import { useMemo, useState } from 'react';
import { ArrowLeft, CloudRain, Flag, Play, Sun } from 'lucide-react';
import { CIRCUITS, createInitialDrivers, createInitialTeams } from '../../data/initialDatabase';
import {
  GLB_TRACKS,
  GLB_TRACK_ORDER,
  getGlbTrackForCircuit,
  type GlbTrackKey,
} from '../../data/glbTracks';
import { SeriesTier } from '../../types/game';
import {
  computeSingleWeekendLaps,
  type SingleWeekendConfig,
  type SingleWeekendFormat,
  type SingleWeekendRaceLength,
  type SingleWeekendTimeOfDay,
  type SingleWeekendWeather,
} from '../../utils/singleWeekend';

interface SingleWeekendSetupProps {
  onBack: () => void;
  onStart: (config: SingleWeekendConfig) => void;
}

const FORMATS: Array<{ id: SingleWeekendFormat; label: string; desc: string }> = [
  { id: 'FULL', label: 'Weekend Completo', desc: 'Prove Libere + Qualifiche + Gara' },
  { id: 'QUALI_RACE', label: 'Qualifiche + Gara', desc: 'Salta le Prove Libere' },
  { id: 'RACE_ONLY', label: 'Solo Gara (Griglia Casuale)', desc: 'Griglia di partenza casuale' },
];

const RACE_LENGTHS: Array<{ id: SingleWeekendRaceLength; label: string }> = [
  { id: 'TEST_3', label: '3 Giri Test' },
  { id: 'SPRINT_10', label: '10 Giri Sprint' },
  { id: 'PCT_25', label: '25%' },
  { id: 'PCT_50', label: '50%' },
  { id: 'PCT_100', label: '100%' },
];

const WEATHERS: Array<{ id: SingleWeekendWeather; label: string }> = [
  { id: 'DRY', label: 'Asciutto' },
  { id: 'VARIABLE', label: 'Variabile' },
  { id: 'RAIN', label: 'Pioggia' },
];

const TIMES_OF_DAY: Array<{ id: SingleWeekendTimeOfDay; label: string }> = [
  { id: 'DAY', label: 'Giorno' },
  { id: 'SUNSET', label: 'Tramonto' },
];

// Mappatura inversa modello 3D -> circuito standard (calendario Carriera,
// mappa WMC in glbTracks.ts). Motegi, Zolder e Nürburgring NON hanno un
// circuito standard corrispondente: sono solo modello 3D e corrono sul
// tracciato base scelto, con giri e regole di quel tracciato.
const GLB_TO_CIRCUIT: Partial<Record<GlbTrackKey, string>> = {
  monza: 'monza',
  silverstone: 'silverstone',
  marina_bay: 'singapore',
  suzuka: 'suzuka',
  spa: 'spa',
  bahrain: 'doha',
  barcelona: 'barcelona',
  shanghai: 'interlagos',
  imola: 'mugello',
  albert_park: 'blacksea',
  hungaroring: 'vancouver',
  yas_marina: 'dubai',
};

function getCarStars(avgChassis: number): number {
  if (avgChassis >= 84) return 5;
  if (avgChassis >= 70) return 4;
  if (avgChassis >= 56) return 3;
  if (avgChassis >= 44) return 2;
  return 1;
}

function SectionTitle({ children }: { children: string }) {
  return (
    <h2 className="text-xs font-bold tracking-[0.2em] uppercase text-rose-400">{children}</h2>
  );
}

export default function SingleWeekendSetup({ onBack, onStart }: SingleWeekendSetupProps) {
  // Database di default (createInitialTeams/Drivers sono puri): il setup NON
  // legge mai il database personalizzato né i salvataggi Carriera.
  const allTeams = useMemo(() => createInitialTeams(), []);
  const allDrivers = useMemo(() => createInitialDrivers('ers_1'), []);

  const [format, setFormat] = useState<SingleWeekendFormat>('FULL');
  const [circuitId, setCircuitId] = useState<string>('monza');
  const [raceLength, setRaceLength] = useState<SingleWeekendRaceLength>('SPRINT_10');
  const [weather, setWeather] = useState<SingleWeekendWeather>('DRY');
  const [timeOfDay, setTimeOfDay] = useState<SingleWeekendTimeOfDay>('DAY');
  const [glbTrackKey, setGlbTrackKey] = useState<GlbTrackKey | 'AUTO'>('AUTO');
  const [selectedTier, setSelectedTier] = useState<SeriesTier>(SeriesTier.ERS);
  const [selectedTeamId, setSelectedTeamId] = useState<string>('ers_1');
  const [selectedDriverId, setSelectedDriverId] = useState<string | null>(null);

  const tierTeams = allTeams.filter((t) => t.tier === selectedTier);
  const chosenTeam = allTeams.find((t) => t.id === selectedTeamId) ?? tierTeams[0];
  const teamStarters = allDrivers.filter(
    (d) =>
      d.teamId === chosenTeam?.id && (d.role === 'STARTER_1' || d.role === 'STARTER_2')
  );
  const chosenDriver = teamStarters.find((d) => d.id === selectedDriverId) ?? teamStarters[0];
  const chosenCircuit = CIRCUITS.find((c) => c.id === circuitId) ?? CIRCUITS[0];
  const raceLaps = computeSingleWeekendLaps(chosenCircuit.laps, raceLength);
  const autoGlbLabel = chosenTeam
    ? getGlbTrackForCircuit(chosenCircuit, 0, 1, chosenTeam.tier).label
    : '';

  const handleSelectTier = (tier: SeriesTier) => {
    setSelectedTier(tier);
    const first = allTeams.find((t) => t.tier === tier);
    if (first) {
      setSelectedTeamId(first.id);
      setSelectedDriverId(null);
    }
  };

  const handleSelectTeam = (teamId: string) => {
    setSelectedTeamId(teamId);
    setSelectedDriverId(null);
  };

  // Sceglie il modello 3D; se ha un circuito standard corrispondente, seleziona
  // anche quello come tracciato base (giri, lunghezza e regole della gara).
  // Motegi, Zolder e Nürburgring non hanno circuito standard: resta il
  // tracciato base già scelto e cambia solo il modello 3D.
  const handleSelectGlbModel = (key: GlbTrackKey) => {
    setGlbTrackKey(key);
    const circuitIdForModel = GLB_TO_CIRCUIT[key];
    if (circuitIdForModel) setCircuitId(circuitIdForModel);
  };

  const handleStart = () => {
    if (!chosenTeam || !chosenDriver) return;
    onStart({
      format,
      circuitId: chosenCircuit.id,
      raceLength,
      weather,
      timeOfDay,
      teamId: chosenTeam.id,
      driverId: chosenDriver.id,
      glbTrackKey,
    });
  };

  return (
    <div className="fixed inset-0 w-screen h-screen overflow-hidden bg-zinc-950 text-zinc-100">
      <img
        src="/images/menu-bg.webp"
        alt="Griglia di partenza notturna"
        className="absolute inset-0 w-full h-full object-cover opacity-90"
      />
      <div className="absolute inset-0 bg-zinc-950/68" />

      <div className="relative z-10 w-full h-full flex flex-col p-2.5 sm:p-4 gap-2 overflow-hidden">
        <header className="shrink-0 flex flex-wrap items-center justify-between gap-2 bg-zinc-950/90 border border-white/15 rounded-xl px-3 py-1.5">
          <div className="flex items-center gap-2.5">
            <button
              onClick={onBack}
              className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-white/15 text-xs font-semibold text-white flex items-center gap-1 transition-colors whitespace-nowrap cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Indietro
            </button>
            <div>
              <h1 className="font-display text-lg sm:text-2xl font-bold text-white leading-none">
                🏁 Weekend Singolo
              </h1>
              <p className="text-[10.5px] text-zinc-400">
                Sessione indipendente · Non tocca i salvataggi della Carriera
              </p>
            </div>
          </div>
          <button
            onClick={handleStart}
            className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-display text-lg font-bold tracking-wide transition-colors whitespace-nowrap cursor-pointer flex items-center gap-2"
          >
            <Play className="w-4 h-4" /> PARTI ▶
          </button>
        </header>

        <div className="flex-1 min-h-0 panel-scroll overflow-y-auto space-y-3 pr-1">
          {/* Formato */}
          <section className="bg-zinc-950/90 border border-white/15 rounded-2xl p-3 space-y-2">
            <SectionTitle>Formato del Weekend</SectionTitle>
            <div className="grid grid-cols-3 gap-2">
              {FORMATS.map((f) => (
                <button
                  key={f.id}
                  onClick={() => setFormat(f.id)}
                  className={`text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                    format === f.id
                      ? 'bg-rose-600/25 border-rose-500 text-white'
                      : 'bg-zinc-900/80 border-white/10 text-zinc-200 hover:border-white/25'
                  }`}
                >
                  <div className="text-sm font-bold">{f.label}</div>
                  <div className="text-[11px] text-zinc-400">{f.desc}</div>
                </button>
              ))}
            </div>
          </section>

          {/* Circuito + Modello 3D */}
          <section className="bg-zinc-950/90 border border-white/15 rounded-2xl p-3 space-y-2">
            <SectionTitle>Circuito</SectionTitle>
            <div className="grid grid-cols-3 lg:grid-cols-4 gap-2">
              {CIRCUITS.map((c) => {
                const active = c.id === chosenCircuit.id;
                const glbLabel = chosenTeam
                  ? getGlbTrackForCircuit(c, 0, 1, chosenTeam.tier).label
                  : '';
                return (
                  <button
                    key={c.id}
                    onClick={() => setCircuitId(c.id)}
                    className={`text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                      active
                        ? 'bg-rose-600/25 border-rose-500 text-white'
                        : 'bg-zinc-900/80 border-white/10 text-zinc-200 hover:border-white/25'
                    }`}
                  >
                    <div className="text-sm font-bold leading-tight">{c.name}</div>
                    <div className="text-[11px] text-zinc-400">
                      {c.country} · {c.laps} giri · {c.lengthKm} km
                    </div>
                    <div className="text-[10px] text-amber-300/90 truncate">
                      Modello 3D: {glbLabel}
                    </div>
                  </button>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <label className="text-[11px] text-zinc-400 font-semibold" htmlFor="single-glb">
                Modello 3D:
              </label>
              <select
                id="single-glb"
                value={glbTrackKey}
                onChange={(e) => setGlbTrackKey(e.target.value as GlbTrackKey | 'AUTO')}
                className="bg-zinc-900 border border-white/15 rounded-lg px-2.5 py-1.5 text-xs text-white cursor-pointer"
              >
                <option value="AUTO">Automatico ({autoGlbLabel})</option>
                {GLB_TRACK_ORDER.map((key) => (
                  <option key={key} value={key}>
                    {GLB_TRACKS[key].label} · {GLB_TRACKS[key].country} (
                    {GLB_TRACKS[key].approxSizeMB} MB)
                  </option>
                ))}
              </select>
              <span className="text-[10.5px] text-zinc-500">
                Tutti i 15 modelli 3D sono selezionabili anche dalla griglia qui sotto, incluso
                Motegi.
              </span>
            </div>
          </section>

          {/* Modelli 3D — tutti i 15 di glbTracks.ts */}
          <section className="bg-zinc-950/90 border border-white/15 rounded-2xl p-3 space-y-2">
            <SectionTitle>Modelli 3D · Tutti i circuiti (15)</SectionTitle>
            <p className="text-[11px] text-zinc-400">
              Tocca un modello per usarlo in gara. I modelli con un circuito standard
              selezionano anche quel tracciato base; Motegi, Zolder e Nürburgring sono solo
              modello 3D e corrono sul tracciato base scelto sopra (giri e regole restano
              quelli del tracciato base).
            </p>
            <div className="grid grid-cols-3 lg:grid-cols-5 gap-2">
              {GLB_TRACK_ORDER.map((key) => {
                const glb = GLB_TRACKS[key];
                const active = glbTrackKey === key;
                const baseCircuitId = GLB_TO_CIRCUIT[key];
                const baseCircuit = baseCircuitId
                  ? CIRCUITS.find((c) => c.id === baseCircuitId)
                  : undefined;
                return (
                  <button
                    key={key}
                    onClick={() => handleSelectGlbModel(key)}
                    className={`text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                      active
                        ? 'bg-rose-600/25 border-rose-500 text-white'
                        : 'bg-zinc-900/80 border-white/10 text-zinc-200 hover:border-white/25'
                    }`}
                  >
                    <div className="text-sm font-bold leading-tight">{glb.label}</div>
                    <div className="text-[11px] text-zinc-400">
                      {glb.country} · {glb.lengthKm} km · {glb.approxSizeMB} MB
                    </div>
                    <div className="text-[10px] text-amber-300/90 truncate">
                      {baseCircuit
                        ? `Circuito: ${baseCircuit.name}`
                        : 'Solo modello 3D · usa il tracciato base scelto'}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Durata, meteo, ora */}
          <section className="bg-zinc-950/90 border border-white/15 rounded-2xl p-3 space-y-3">
            <div className="space-y-2">
              <SectionTitle>Durata Gara</SectionTitle>
              <div className="flex flex-wrap gap-2">
                {RACE_LENGTHS.map((r) => (
                  <button
                    key={r.id}
                    onClick={() => setRaceLength(r.id)}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                      raceLength === r.id
                        ? 'bg-rose-600 text-white border-rose-500'
                        : 'bg-zinc-900 border-white/10 text-zinc-200 hover:border-white/25'
                    }`}
                  >
                    {r.label}
                    {r.id !== 'TEST_3' && r.id !== 'SPRINT_10'
                      ? ` · ${computeSingleWeekendLaps(chosenCircuit.laps, r.id)} giri`
                      : ''}
                  </button>
                ))}
                <span className="text-[11px] text-zinc-400 self-center">
                  Gara da {raceLaps} giri su {chosenCircuit.laps} ufficiali
                </span>
              </div>
            </div>
            <div className="flex flex-wrap gap-4">
              <div className="space-y-2">
                <SectionTitle>Meteo</SectionTitle>
                <div className="flex gap-2">
                  {WEATHERS.map((w) => (
                    <button
                      key={w.id}
                      onClick={() => setWeather(w.id)}
                      className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 ${
                        weather === w.id
                          ? 'bg-rose-600 text-white border-rose-500'
                          : 'bg-zinc-900 border-white/10 text-zinc-200 hover:border-white/25'
                      }`}
                    >
                      {w.id === 'RAIN' ? (
                        <CloudRain className="w-3.5 h-3.5" />
                      ) : (
                        <Sun className="w-3.5 h-3.5" />
                      )}
                      {w.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-2">
                <SectionTitle>Ora</SectionTitle>
                <div className="flex gap-2">
                  {TIMES_OF_DAY.map((t) => (
                    <button
                      key={t.id}
                      onClick={() => setTimeOfDay(t.id)}
                      className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 ${
                        timeOfDay === t.id
                          ? 'bg-rose-600 text-white border-rose-500'
                          : 'bg-zinc-900 border-white/10 text-zinc-200 hover:border-white/25'
                      }`}
                    >
                      <Sun className="w-3.5 h-3.5" />
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* Scuderia / Pilota */}
          <section className="bg-zinc-950/90 border border-white/15 rounded-2xl p-3 space-y-2">
            <SectionTitle>Scuderia / Pilota</SectionTitle>
            <div className="flex gap-1 p-0.5 bg-zinc-900 rounded-lg border border-white/10 w-fit">
              {(
                [
                  { id: SeriesTier.ERS, label: 'ERS (Tier 3)' },
                  { id: SeriesTier.APSC, label: 'APSC (Tier 2)' },
                  { id: SeriesTier.WMC, label: 'WMC (Tier 1)' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  onClick={() => handleSelectTier(t.id)}
                  className={`px-2.5 py-1 text-[11px] font-semibold rounded-md whitespace-nowrap transition-colors cursor-pointer ${
                    selectedTier === t.id
                      ? 'bg-rose-600 text-white'
                      : 'text-zinc-300 hover:text-white'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-2">
              {tierTeams.map((team) => {
                const active = team.id === chosenTeam?.id;
                const avgChassis = Math.round(
                  Object.values(team.carBaseStats).reduce((a, b) => a + b, 0) / 6
                );
                return (
                  <button
                    key={team.id}
                    onClick={() => handleSelectTeam(team.id)}
                    className={`text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                      active
                        ? 'bg-rose-600/25 border-rose-500 text-white'
                        : 'bg-zinc-900/80 border-white/10 text-zinc-200 hover:border-white/25'
                    }`}
                  >
                    <div className="text-sm font-bold leading-tight">{team.name}</div>
                    <div className="text-[11px] text-zinc-400">
                      {'★'.repeat(getCarStars(avgChassis))}
                      {'☆'.repeat(5 - getCarStars(avgChassis))} · {team.shortCode}
                    </div>
                  </button>
                );
              })}
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              {teamStarters.map((drv) => (
                <button
                  key={drv.id}
                  onClick={() => setSelectedDriverId(drv.id)}
                  className={`px-3 py-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer flex items-center gap-2 ${
                    chosenDriver?.id === drv.id
                      ? 'bg-rose-600 text-white border-rose-500'
                      : 'bg-zinc-900 border-white/10 text-zinc-200 hover:border-white/25'
                  }`}
                >
                  <Flag className="w-3.5 h-3.5" />
                  {drv.name} · #{drv.raceNumber ?? '-'}
                </button>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
