import { useMemo, useState } from 'react';
import { ArrowLeft, Database, Download, FolderOpen, Maximize2, Play, Plus, Star, Trash2, Wrench } from 'lucide-react';
import {
  createInitialDrivers,
  createInitialTeams,
  createNewCareer,
} from '../data/initialDatabase';
import {
  isAndroidNativeWebView,
  requestImmersiveFullscreen,
  usePWAInstall,
} from '../hooks/usePWAInstall';
import { ChassisProfile, Driver, LiveryConfig, SeriesTier, Team } from '../types/game';
import {
  CustomDatabaseData,
  formatMoney,
  loadCustomDatabase,
  resetCustomDatabase,
  saveCustomDatabase,
} from '../utils/careerEngine';
import {
  formatSlotDate,
  formatSlotSize,
  suggestedSlotIds,
  type SlotMeta,
} from '../utils/saveSlots';
import TrackPitEditorModal from './editor/TrackPitEditorModal';
import PreSeasonSetupScreen from './PreSeasonSetupScreen';
import EditorSection from './sections/EditorSection';
import SingleWeekendSetup, { type SingleWeekendConfig } from './race/SingleWeekendSetup';

interface NewCareerPayload {
  teamId: string;
  managerName: string;
  livery: LiveryConfig;
  seasonTargetPos: number;
  chairmanBudgetGrant: number;
  chassisCost: number;
  chassisProfile: ChassisProfile;
  customTeams: Team[];
  customDrivers: Driver[];
}

interface MainMenuProps {
  /** Slot esistenti (metadati leggeri, senza caricare le carriere). */
  slots: SlotMeta[];
  /** True quando migrazione legacy + lettura slot sono completate. */
  slotsReady: boolean;
  /** Ultimo slot giocato, per il pulsante Continua. */
  lastPlayedSlot: SlotMeta | null;
  onContinueCareer: (slotId: number) => void;
  onLoadSlot: (slotId: number) => void;
  onDeleteSlot: (slotId: number) => void;
  /** slotId null = crea un nuovo slot separato. */
  onStartNewCareer: (payload: NewCareerPayload, slotId: number | null) => void;
  onExportBackup: () => void;
  onStartSingleWeekend: (config: SingleWeekendConfig) => void;
}

type MenuStep = 'TITLE' | 'TEAM_SELECT' | 'CUSTOMIZE' | 'EDITOR' | 'SLOTS' | 'SLOT_PICK' | 'SINGLE_WEEKEND';

function getCarStars(avgChassis: number): number {
  if (avgChassis >= 84) return 5;
  if (avgChassis >= 70) return 4;
  if (avgChassis >= 56) return 3;
  if (avgChassis >= 44) return 2;
  return 1;
}

function buildDefaultDatabase(): CustomDatabaseData {
  return {
    teams: createInitialTeams(),
    drivers: createInitialDrivers('ers_1'),
  };
}

export default function MainMenu({
  slots,
  slotsReady,
  lastPlayedSlot,
  onContinueCareer,
  onLoadSlot,
  onDeleteSlot,
  onStartNewCareer,
  onExportBackup,
  onStartSingleWeekend,
}: MainMenuProps) {
  const [step, setStep] = useState<MenuStep>('TITLE');
  // Nuova carriera: la configurazione viene scelta prima dello slot, così
  // l'utente decide DOVE salvare solo dopo aver creato team e livrea.
  const [pendingNewCareer, setPendingNewCareer] = useState<NewCareerPayload | null>(null);
  // Eliminazione slot: due tocchi (arma -> conferma) contro cancellazioni accidentali.
  const [slotToDelete, setSlotToDelete] = useState<SlotMeta | null>(null);
  const [confirmOverwriteSlot, setConfirmOverwriteSlot] = useState<SlotMeta | null>(null);
  const [selectedTier, setSelectedTier] = useState<SeriesTier>(SeriesTier.ERS);
  const [showIOSInstallHint, setShowIOSInstallHint] = useState(false);
  const [pitEditorOpen, setPitEditorOpen] = useState(false);
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const isNativeShell = isAndroidNativeWebView();
  const [customDb, setCustomDb] = useState<CustomDatabaseData>(
    () => loadCustomDatabase() ?? buildDefaultDatabase()
  );

  const allTeams = customDb.teams;
  const allDrivers = customDb.drivers;

  const tierTeams = allTeams.filter((t) => t.tier === selectedTier);
  const [selectedTeamId, setSelectedTeamId] = useState<string>('ers_1');

  const handleSelectTier = (tier: SeriesTier) => {
    setSelectedTier(tier);
    const first = allTeams.find((t) => t.tier === tier);
    if (first) setSelectedTeamId(first.id);
  };

  const chosenTeam = allTeams.find((t) => t.id === selectedTeamId) ?? tierTeams[0];

  const editorCareerPreview = useMemo(
    () => createNewCareer(allTeams[0]?.id ?? 'ers_1', 'Editor', allTeams, allDrivers),
    [allTeams, allDrivers]
  );

  const handleUpdateEditorTeam = (teamId: string, patch: Partial<Team>) => {
    setCustomDb((prev) => {
      const next: CustomDatabaseData = {
        ...prev,
        teams: prev.teams.map((t) => (t.id === teamId ? { ...t, ...patch } : t)),
      };
      saveCustomDatabase(next);
      return next;
    });
  };

  const handleUpdateEditorDriver = (driverId: string, patch: Partial<Driver>) => {
    setCustomDb((prev) => {
      const next: CustomDatabaseData = {
        ...prev,
        drivers: prev.drivers.map((d) => (d.id === driverId ? { ...d, ...patch } : d)),
      };
      saveCustomDatabase(next);
      return next;
    });
  };

  const handleResetEditorDb = () => {
    resetCustomDatabase();
    setCustomDb(buildDefaultDatabase());
  };

  // STEP: MAIN-MENU-ONLY DATABASE EDITOR
  if (step === 'EDITOR') {
    return (
      <div className="fixed inset-0 w-screen h-screen overflow-hidden bg-zinc-950 text-zinc-100">
        <img
          src="/images/factory-windtunnel.webp"
          alt="Galleria del vento"
          className="absolute inset-0 w-full h-full object-cover opacity-80"
        />
        <div className="absolute inset-0 bg-zinc-950/65" />
        <div className="relative z-10 w-full h-full overflow-hidden">
          <EditorSection
            career={editorCareerPreview}
            onUpdateTeam={handleUpdateEditorTeam}
            onUpdateDriver={handleUpdateEditorDriver}
            onBackToMenu={() => setStep('TITLE')}
            onResetDatabase={handleResetEditorDb}
          />
        </div>
      </div>
    );
  }

  // STEP: WEEKEND SINGOLO (standalone, senza Carriera)
  if (step === 'SINGLE_WEEKEND') {
    return (
      <SingleWeekendSetup onBack={() => setStep('TITLE')} onStart={onStartSingleWeekend} />
    );
  }

  // STEP 3: PRE-SEASON MANAGER & 3D LIVERY CUSTOMIZATION
  if (step === 'CUSTOMIZE' && chosenTeam) {
    return (
      <PreSeasonSetupScreen
        mode="NEW_CAREER"
        team={chosenTeam}
        seasonNumber={1}
        initialManagerName="Marco Rossi"
        onBack={() => setStep('TEAM_SELECT')}
        onConfirm={({
          managerName,
          livery,
          seasonTargetPos,
          chairmanBudgetGrant,
          chassisCost,
          chassisProfile,
        }) => {
          // Non si parte subito: prima si sceglie in quale slot salvare.
          setPendingNewCareer({
            teamId: chosenTeam.id,
            managerName,
            livery,
            seasonTargetPos,
            chairmanBudgetGrant,
            chassisCost,
            chassisProfile,
            customTeams: allTeams,
            customDrivers: allDrivers,
          });
          setStep('SLOT_PICK');
        }}
      />
    );
  }

  // STEP: SCELTA DELLO SLOT PER LA NUOVA CARRIERA
  // Si arriva qui dopo aver configurato team e livrea: la carriera nuova
  // non sovrascrive mai uno slot occupato senza una conferma esplicita.
  if (step === 'SLOT_PICK' && pendingNewCareer) {
    const slotById = new Map(slots.map((sl) => [sl.id, sl]));
    const choices = suggestedSlotIds(slots);
    return (
      <div className="fixed inset-0 w-screen h-screen overflow-hidden bg-zinc-950 text-zinc-100">
        <img
          src="/images/menu-bg.webp"
          alt="Griglia di partenza notturna"
          className="absolute inset-0 w-full h-full object-cover opacity-90"
        />
        <div className="absolute inset-0 bg-zinc-950/68" />
        <div className="relative z-10 w-full h-full flex flex-col p-4 gap-3 overflow-hidden">
          <header className="shrink-0 flex items-center gap-2.5">
            <button
              onClick={() => setStep('CUSTOMIZE')}
              className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-white/15 text-xs font-semibold text-white flex items-center gap-1 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Indietro
            </button>
            <div>
              <h1 className="font-display text-xl sm:text-2xl font-bold text-white leading-none">
                Dove salvi la nuova carriera?
              </h1>
              <p className="text-[11px] text-zinc-400">
                Ogni slot è una carriera separata: gli altri slot non vengono toccati.
              </p>
            </div>
          </header>

          <div className="flex-1 min-h-0 panel-scroll overflow-y-auto grid grid-cols-2 gap-2 pr-1 content-start">
            {choices.map((slotId) => {
              const existing = slotById.get(slotId);
              const isNew = !existing;
              return (
                <button
                  key={slotId}
                  onClick={() => {
                    if (isNew) {
                      onStartNewCareer(pendingNewCareer, null);
                    } else if (existing) {
                      setConfirmOverwriteSlot(existing);
                    }
                  }}
                  className="text-left p-3 rounded-2xl border bg-zinc-950/85 border-white/12 hover:border-rose-500/70 flex flex-col gap-1.5 cursor-pointer"
                >
                  <div className="font-display text-lg font-bold text-white">
                    Slot {slotId} {isNew ? '· Nuovo' : ''}
                  </div>
                  {existing ? (
                    <>
                      <div className="text-xs text-zinc-300 truncate">
                        {existing.teamName} · {existing.teamTier}
                      </div>
                      <div className="text-[11px] text-zinc-400 font-mono-tabular">
                        Stag. {existing.season} · GP {existing.round} · {formatSlotDate(existing.updatedAt)}
                      </div>
                      <div className="text-[11px] text-amber-300 font-semibold">
                        Occupato: verrà sovrascritto solo dopo conferma.
                      </div>
                    </>
                  ) : (
                    <div className="text-xs text-zinc-400">Vuoto: la nuova carriera partirà qui.</div>
                  )}
                </button>
              );
            })}
          </div>

          {confirmOverwriteSlot && (
            <div className="fixed inset-0 z-50 bg-zinc-950/80 flex items-center justify-center p-4">
              <div className="w-full max-w-sm bg-zinc-950 border border-rose-500/50 rounded-2xl p-5 text-left space-y-3">
                <h3 className="font-display text-xl font-bold text-white">
                  Sovrascrivere lo Slot {confirmOverwriteSlot.id}?
                </h3>
                <p className="text-xs text-zinc-300 leading-relaxed">
                  Lo Slot {confirmOverwriteSlot.id} contiene {confirmOverwriteSlot.teamName} (Stag.{' '}
                  {confirmOverwriteSlot.season}, GP {confirmOverwriteSlot.round}). La carriera
                  esistente verrà sostituita dalla nuova e non potrà essere recuperata.
                </p>
                <div className="flex gap-2">
                  <button
                    onClick={() => {
                      onStartNewCareer(pendingNewCareer, confirmOverwriteSlot.id);
                      setConfirmOverwriteSlot(null);
                    }}
                    className="flex-1 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-bold text-white cursor-pointer"
                  >
                    Sì, sovrascrivi
                  </button>
                  <button
                    onClick={() => setConfirmOverwriteSlot(null)}
                    className="flex-1 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold text-white cursor-pointer"
                  >
                    Annulla
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // STEP 2: FULLSCREEN 3-TIER / 10-TEAM SELECTION
  if (step === 'TEAM_SELECT') {
    return (
      <div className="fixed inset-0 w-screen h-screen overflow-hidden bg-zinc-950 text-zinc-100">
        <img
          src="/images/menu-bg.webp"
          alt="Griglia di partenza notturna"
          className="absolute inset-0 w-full h-full object-cover opacity-90"
        />
        <div className="absolute inset-0 bg-zinc-950/68" />

        <div className="relative z-10 w-full h-full flex flex-col justify-between p-2.5 sm:p-4 gap-2 overflow-hidden">
          {/* Header with Back + 3 Category Tabs */}
          <header className="shrink-0 flex flex-wrap items-center justify-between gap-2 bg-zinc-950/90 border border-white/15 rounded-xl px-3 py-1.5">
            <div className="flex items-center gap-2.5">
              <button
                onClick={() => setStep('TITLE')}
                className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-white/15 text-xs font-semibold text-white flex items-center gap-1 transition-colors whitespace-nowrap cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Indietro
              </button>
              <div>
                <h1 className="font-display text-lg sm:text-2xl font-bold text-white leading-none">
                  Nuova Carriera · Seleziona Scuderia
                </h1>
                <p className="text-[10.5px] text-zinc-400">
                  3 Campionati · 10 Scuderie per serie · Scegli dove iniziare
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 p-0.5 bg-zinc-900 rounded-lg border border-white/10">
              {([
                { id: SeriesTier.ERS, label: 'ERS (Tier 3)' },
                { id: SeriesTier.APSC, label: 'APSC (Tier 2)' },
                { id: SeriesTier.WMC, label: 'WMC (Tier 1)' },
              ] as const).map((t) => (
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
          </header>

          {/* 10-Team Landscape Grid */}
          <div className="flex-1 min-h-0 panel-scroll overflow-y-auto grid grid-cols-5 gap-2 pr-1">
            {tierTeams.map((team) => {
              const active = team.id === chosenTeam.id;
              const avgChassis = Math.round(
                Object.values(team.carBaseStats).reduce((a, b) => a + b, 0) / 6
              );
              const stars = getCarStars(avgChassis);
              const teamStarters = allDrivers.filter(
                (d) =>
                  d.teamId === team.id &&
                  (d.role === 'STARTER_1' || d.role === 'STARTER_2')
              );

              return (
                <button
                  key={team.id}
                  onClick={() => setSelectedTeamId(team.id)}
                  className={`text-left p-3 rounded-2xl border flex flex-col justify-between gap-2 transition-colors cursor-pointer ${
                    active
                      ? 'bg-zinc-900/95 border-rose-500 ring-1 ring-rose-500/70 text-white'
                      : 'bg-zinc-950/84 border-white/12 text-zinc-200 hover:bg-zinc-900/85 hover:border-white/25'
                  }`}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-1.5">
                      <div className="flex items-center gap-0.5 text-amber-400">
                        {Array.from({ length: 5 }).map((_, i) => (
                          <Star
                            key={i}
                            className={`w-3 h-3 ${
                              i < stars ? 'fill-amber-400 text-amber-400' : 'text-zinc-700'
                            }`}
                          />
                        ))}
                      </div>
                      <div className="flex items-center gap-1">
                        <span
                          className="w-2.5 h-2.5 rounded-sm border border-white/20"
                          style={{ backgroundColor: team.livery.primaryColor }}
                        />
                        <span
                          className="w-2.5 h-2.5 rounded-sm border border-white/20"
                          style={{ backgroundColor: team.livery.secondaryColor }}
                        />
                        <span
                          className="w-2.5 h-2.5 rounded-sm border border-white/20"
                          style={{ backgroundColor: team.livery.accentColor }}
                        />
                      </div>
                    </div>

                    <div className="font-display text-lg font-bold text-white leading-tight">
                      {team.name}
                    </div>

                    <div className="space-y-0.5 text-[11px] text-zinc-300 pt-0.5">
                      {teamStarters.map((drv, idx) => (
                        <div key={drv.id} className="truncate">
                          <span className="text-zinc-500 mr-1">{idx + 1}.</span>
                          {drv.name}
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="pt-1.5 border-t border-white/10 space-y-1 text-[11px] font-mono-tabular">
                    <div className="flex items-center justify-between">
                      <span className="text-zinc-400">Budget</span>
                      <span className="text-emerald-400 font-semibold">
                        {formatMoney(team.budget)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-zinc-400">Obiettivo</span>
                      <span className="text-white font-semibold">Top {team.seasonTargetPos}</span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Bottom Bar: Selected Team -> Customize Manager & Livery */}
          {chosenTeam && (
            <footer className="shrink-0 bg-zinc-950/92 border border-white/15 rounded-2xl px-4 py-2.5 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-3 h-9 rounded-sm overflow-hidden flex flex-col shrink-0">
                  <span className="flex-1" style={{ backgroundColor: chosenTeam.livery.primaryColor }} />
                  <span className="flex-1" style={{ backgroundColor: chosenTeam.livery.secondaryColor }} />
                  <span className="flex-1" style={{ backgroundColor: chosenTeam.livery.accentColor }} />
                </div>
                <div className="min-w-0">
                  <div className="text-sm lg:text-base font-bold text-white truncate">
                    {chosenTeam.name} · {chosenTeam.tier}
                  </div>
                  <div className="text-[11px] text-zinc-300 font-mono-tabular">
                    Budget iniziale {formatMoney(chosenTeam.budget)} · Obiettivo Presidente: Top {chosenTeam.seasonTargetPos} Costruttori
                  </div>
                </div>
              </div>

              <button
                onClick={() => setStep('CUSTOMIZE')}
                className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-display text-lg font-bold tracking-wide transition-colors whitespace-nowrap cursor-pointer"
              >
                CONFIGURA LIVREA & MANAGER ▶
              </button>
            </footer>
          )}
        </div>
      </div>
    );
  }

  // STEP: GESTIONE SLOT DI SALVATAGGIO
  if (step === 'SLOTS') {
    return (
      <div className="fixed inset-0 w-screen h-screen overflow-hidden bg-zinc-950 text-zinc-100">
        <img
          src="/images/menu-bg.webp"
          alt="Griglia di partenza notturna"
          className="absolute inset-0 w-full h-full object-cover opacity-90"
        />
        <div className="absolute inset-0 bg-zinc-950/68" />
        <div className="relative z-10 w-full h-full flex flex-col p-4 gap-3 overflow-hidden">
          <header className="shrink-0 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <button
                onClick={() => setStep('TITLE')}
                className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-white/15 text-xs font-semibold text-white flex items-center gap-1 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Indietro
              </button>
              <div>
                <h1 className="font-display text-xl sm:text-2xl font-bold text-white leading-none">
                  Salvataggi
                </h1>
                <p className="text-[11px] text-zinc-400">
                  {slotsReady
                    ? `${slots.length} ${slots.length === 1 ? 'carriera salvata' : 'carriere salvate'} · IndexedDB + gzip`
                    : 'Caricamento slot…'}
                </p>
              </div>
            </div>
            <button
              onClick={onExportBackup}
              title="Scarica motorsport_slots.json con tutti gli slot"
              className="px-3 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/15 text-xs font-semibold text-zinc-200 flex items-center gap-2 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-emerald-400" />
              Esporta backup
            </button>
          </header>

          <div className="flex-1 min-h-0 panel-scroll overflow-y-auto space-y-2 pr-1">
            {slots.length === 0 && (
              <div className="rounded-2xl border border-white/12 bg-zinc-950/85 p-4 text-sm text-zinc-300">
                Nessun salvataggio ancora. Premi &ldquo;Nuova Carriera&rdquo; per iniziarne una:
                verrà salvata in uno slot separato.
              </div>
            )}
            {slots.map((slot) => (
              <div
                key={slot.id}
                className="rounded-2xl border border-white/12 bg-zinc-950/88 p-3 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="font-display text-lg font-bold text-white leading-tight">
                    Slot {slot.id} · {slot.teamName}
                  </div>
                  <div className="text-xs text-zinc-300 truncate">
                    {slot.managerName} · Pilota: {slot.driverName} · {slot.teamTier}
                  </div>
                  <div className="text-[11px] text-zinc-400 font-mono-tabular">
                    Stag. {slot.season} · GP {slot.round} · {formatSlotDate(slot.updatedAt)} ·{' '}
                    {formatSlotSize(slot.sizeBytes)}
                    {slot.compressed ? ' (gzip)' : ''}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => onLoadSlot(slot.id)}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5 fill-white" />
                    Carica
                  </button>
                  <button
                    onClick={() => setSlotToDelete(slot)}
                    title="Elimina salvataggio"
                    className="p-2 rounded-lg text-zinc-400 hover:text-rose-400 hover:bg-white/10 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <footer className="shrink-0 flex flex-wrap gap-2">
            <button
              onClick={() => setStep('TEAM_SELECT')}
              className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-display text-base font-bold flex items-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Nuova carriera in un nuovo slot
            </button>
            <button
              onClick={() => setStep('TITLE')}
              className="px-4 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/15 text-xs font-semibold text-white cursor-pointer"
            >
              Torna al menu
            </button>
          </footer>

          {slotToDelete && (
            <div className="fixed inset-0 z-50 bg-zinc-950/80 flex items-center justify-center p-4">
              <div className="w-full max-w-sm bg-zinc-950 border border-rose-500/50 rounded-2xl p-5 text-left space-y-3">
                <h3 className="font-display text-xl font-bold text-white">
                  Eliminare lo Slot {slotToDelete.id}?
                </h3>
                <p className="text-xs text-zinc-300 leading-relaxed">
                  Verrà eliminata la carriera di {slotToDelete.teamName} (Stag.{' '}
                  {slotToDelete.season}, GP {slotToDelete.round}). L&apos;operazione non si può
                  annullare.
                </p>
                <div className="flex gap-2">
                  <button
                    onClick={() => {
                      onDeleteSlot(slotToDelete.id);
                      setSlotToDelete(null);
                    }}
                    className="flex-1 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-bold text-white cursor-pointer"
                  >
                    Sì, elimina
                  </button>
                  <button
                    onClick={() => setSlotToDelete(null)}
                    className="flex-1 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold text-white cursor-pointer"
                  >
                    Annulla
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // STEP 1: CLEAN AUTHENTIC MOTORSPORT MANAGER TITLE SCREEN
  return (
    <div className="fixed inset-0 w-screen h-screen overflow-hidden bg-zinc-950 text-zinc-100">
      <img
        src="/images/menu-bg.webp"
        alt="Griglia di partenza notturna"
        className="absolute inset-0 w-full h-full object-cover opacity-90"
      />
      <div className="absolute inset-0 bg-gradient-to-t from-zinc-950/85 via-zinc-950/30 to-zinc-950/55" />

      <div className="relative z-10 w-full h-full flex flex-col items-center justify-center px-6 py-6 text-center gap-7">
        <div className="space-y-2">
          <p className="text-xs font-semibold tracking-[0.25em] uppercase text-rose-400">
            Motorsport Management Simulation
          </p>
          <h1 className="font-display text-6xl lg:text-7xl font-bold tracking-tight text-white leading-none">
            APEX PRINCIPAL
          </h1>
        </div>

        <div className="w-full max-w-md flex flex-col gap-3">
          {lastPlayedSlot && (
            <div className="bg-zinc-950/88 border border-white/20 rounded-xl p-3 flex items-center justify-between gap-3">
              <button
                onClick={() => {
                  if (window.matchMedia('(pointer: coarse)').matches) {
                    requestImmersiveFullscreen();
                  }
                  onContinueCareer(lastPlayedSlot.id);
                }}
                className="flex-1 flex items-center gap-3 text-left group cursor-pointer"
              >
                <div className="w-10 h-10 rounded-lg bg-emerald-600 group-hover:bg-emerald-500 flex items-center justify-center shrink-0 transition-colors">
                  <Play className="w-5 h-5 text-white fill-white" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-white uppercase tracking-wide">
                    ▶️ CONTINUA CARRIERA · Slot {lastPlayedSlot.id}
                  </div>
                  <div className="text-xs text-zinc-300 truncate font-mono-tabular">
                    {lastPlayedSlot.teamName} · {lastPlayedSlot.teamTier} · Stag. {lastPlayedSlot.season} · GP {lastPlayedSlot.round}
                  </div>
                </div>
              </button>
            </div>
          )}

          <button
            onClick={() => setStep('SLOTS')}
            className="w-full py-3 px-6 rounded-xl bg-zinc-900/90 hover:bg-zinc-800 border border-white/20 text-white font-display text-lg font-bold tracking-wider flex items-center justify-center gap-2.5 transition-colors cursor-pointer"
          >
            <FolderOpen className="w-5 h-5" />
            📂 CARICA / GESTISCI SALVATAGGI
            {slots.length > 0 && (
              <span className="text-xs font-mono-tabular text-zinc-400">({slots.length})</span>
            )}
          </button>

          <button
            onClick={() => {
              if (window.matchMedia('(pointer: coarse)').matches) {
                requestImmersiveFullscreen();
              }
              setStep('TEAM_SELECT');
            }}
            className="w-full py-4 px-6 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-display text-2xl font-bold tracking-wider flex items-center justify-center gap-2.5 transition-colors cursor-pointer"
          >
            <Plus className="w-5 h-5" />
            NUOVA CARRIERA
          </button>

          <button
            onClick={() => setStep('SINGLE_WEEKEND')}
            className="w-full py-4 px-6 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/15 text-white font-display text-2xl font-bold tracking-wider flex items-center justify-center gap-2.5 transition-colors cursor-pointer"
          >
            🏁 WEEKEND SINGOLO
          </button>
        </div>

        {/* Discreet Corner Actions: PWA Install / Fullscreen (browser only) + Database Editor */}
        {!isNativeShell && (
          <div className="absolute bottom-5 left-6 flex items-center gap-2">
            {!isInstalled && isInstallable && (
              <button
                onClick={install}
                className="px-3.5 py-2 rounded-xl bg-zinc-950/85 hover:bg-zinc-900 border border-white/15 text-xs font-semibold tracking-wider uppercase text-zinc-300 hover:text-white flex items-center gap-2 transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-emerald-400" />
                INSTALLA APP
              </button>
            )}
            {!isInstalled && isIOS && !isInstallable && (
              <button
                onClick={() => setShowIOSInstallHint(true)}
                className="px-3.5 py-2 rounded-xl bg-zinc-950/85 hover:bg-zinc-900 border border-white/15 text-xs font-semibold tracking-wider uppercase text-zinc-300 hover:text-white flex items-center gap-2 transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-emerald-400" />
                INSTALLA SU iOS
              </button>
            )}
            <button
              onClick={requestImmersiveFullscreen}
              title="Schermo intero"
              className="p-2 rounded-xl bg-zinc-950/85 hover:bg-zinc-900 border border-white/15 text-zinc-300 hover:text-white transition-colors cursor-pointer"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Discreet Corner Secondary Buttons: Track Pit Editor & Database Editor ONLY in Main Menu */}
        <div className="absolute bottom-5 right-6 flex items-center gap-2">
          <button
            onClick={() => setPitEditorOpen(true)}
            className="px-3.5 py-2 rounded-xl bg-zinc-950/85 hover:bg-zinc-900 border border-amber-500/35 text-xs font-semibold tracking-wider uppercase text-amber-300 hover:text-amber-200 flex items-center gap-2 transition-colors cursor-pointer"
          >
            <Wrench className="w-3.5 h-3.5" />
            EDITOR BOX
          </button>
          <button
            onClick={() => setStep('EDITOR')}
            className="px-3.5 py-2 rounded-xl bg-zinc-950/85 hover:bg-zinc-900 border border-white/15 text-xs font-semibold tracking-wider uppercase text-zinc-300 hover:text-white flex items-center gap-2 transition-colors cursor-pointer"
          >
            <Database className="w-3.5 h-3.5 text-zinc-400" />
            EDITOR DATABASE
          </button>
        </div>

        {pitEditorOpen && (
          <TrackPitEditorModal onClose={() => setPitEditorOpen(false)} />
        )}

        {showIOSInstallHint && (
          <div className="fixed inset-0 z-50 bg-zinc-950/80 flex items-center justify-center p-4">
            <div className="w-full max-w-sm bg-zinc-950 border border-white/15 rounded-2xl p-5 text-left space-y-3">
              <h3 className="font-display text-2xl font-bold text-white">Installa su iPhone / iPad</h3>
              <p className="text-xs text-zinc-300 leading-relaxed">
                1. Tocca l'icona <strong className="text-white">Condividi</strong> nella barra di Safari.<br />
                2. Seleziona <strong className="text-white">Aggiungi alla schermata Home</strong> per giocare a schermo intero.
              </p>
              <button
                onClick={() => setShowIOSInstallHint(false)}
                className="w-full py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white cursor-pointer"
              >
                Chiudi
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
