import { useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  CloudRain,
  Mail,
  MailOpen,
  Sun,
  Target,
  Thermometer,
} from 'lucide-react';
import { CareerState, NavSection } from '../../types/game';
import {
  formatMoney,
  getCircuitPreviewInfo,
  getCurrentCircuit,
  getNextRaceDay,
  getPlayerTeam,
  getSeasonObjectiveOptions,
} from '../../utils/careerEngine';
import DriverAvatar from '../DriverAvatar';
import FullscreenSectionShell from '../FullscreenSectionShell';

interface InboxSectionProps {
  career: CareerState;
  onMarkRead: (id: string) => void;
  onConfirmSeasonObjective: (mailId: string, targetPos: number) => void;
  onResolveMailAction: (mailId: string, choiceLabel: string) => void;
  onNavigate: (section: NavSection) => void;
  onClose: () => void;
}

export default function InboxSection({
  career,
  onMarkRead,
  onConfirmSeasonObjective,
  onResolveMailAction,
  onNavigate,
  onClose,
}: InboxSectionProps) {
  const firstPendingMail = career.inbox.find((m) => m.requiresAction && !m.actionTaken);
  const [selectedId, setSelectedId] = useState<string>(
    firstPendingMail?.id ?? career.inbox[0]?.id ?? ''
  );
  const selectedMail =
    career.inbox.find((m) => m.id === selectedId) ?? career.inbox[0] ?? null;

  const team = getPlayerTeam(career);
  const circuit = getCurrentCircuit(career);
  const circuitPreview = getCircuitPreviewInfo(circuit);
  const daysLeft = Math.max(0, getNextRaceDay(career) - career.day);
  const objectiveOptions = getSeasonObjectiveOptions(team.tier);

  const handleSelect = (id: string) => {
    setSelectedId(id);
    onMarkRead(id);
  };

  const showObjectiveSelector =
    Boolean(selectedMail) &&
    selectedMail!.actionKind === 'SEASON_OBJECTIVE' &&
    !selectedMail!.actionTaken &&
    !career.seasonObjectiveConfirmed &&
    !career.seasonBudgetClaimed;

  return (
    <FullscreenSectionShell
      title="Posta & Briefing GP"
      icon={Mail}
      budget={team.budget}
      backgroundImage="/images/paddock-hospitality.webp"
      onClose={onClose}
      headerLeftExtra={
        <span className="text-[11px] text-zinc-400 font-mono-tabular whitespace-nowrap">
          G{career.day} · S{career.season} · Fiducia {team.chairmanConfidence}%
        </span>
      }
      headerRightExtra={
        <div className="flex items-center gap-2.5 whitespace-nowrap">
          {career.seasonObjectiveConfirmed && (
            <span className="px-2 py-0.5 rounded bg-zinc-900 border border-white/10 text-[11px] text-zinc-200 font-semibold flex items-center gap-1">
              <Target className="w-3 h-3 text-orange-400" />
              Obiettivo: {team.seasonTargetPos === 1 ? '1° Posto' : `Top ${team.seasonTargetPos}`}
            </span>
          )}
          {career.lastRaceSummary && (
            <span className="hidden md:inline text-[11px] text-zinc-300 font-mono-tabular">
              Ultimo GP: <strong className="text-white">{career.lastRaceSummary.circuitName}</strong>
            </span>
          )}
        </div>
      }
    >
      {/* Main 3-Column Landscape Grid */}
      <div className="flex-1 min-h-0 p-2 grid grid-cols-12 gap-2 overflow-hidden">
        {/* Email List */}
        <div className="col-span-4 bg-zinc-950/80 border border-white/10 rounded-xl p-2 flex flex-col min-h-0">
          <div className="text-xs font-semibold text-zinc-300 px-2 pb-2 border-b border-white/10 shrink-0 flex items-center justify-between">
            <span>Posta in Arrivo ({career.inbox.length})</span>
            {career.inbox.some((m) => m.requiresAction && !m.actionTaken) && (
              <span className="text-[10px] font-bold text-rose-400 flex items-center gap-1">
                <AlertCircle className="w-3 h-3" />
                Azione richiesta
              </span>
            )}
          </div>
          <div className="flex-1 min-h-0 panel-scroll overflow-y-auto pt-2 space-y-1.5">
            {career.inbox.map((mail) => {
              const active = selectedMail?.id === mail.id;
              const isBlocking = Boolean(mail.requiresAction) && !mail.actionTaken;
              return (
                <button
                  key={mail.id}
                  onClick={() => handleSelect(mail.id)}
                  className={`w-full text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                    active
                      ? isBlocking
                        ? 'bg-rose-950/50 border-rose-500'
                        : 'bg-zinc-800/90 border-rose-500/70'
                      : isBlocking
                        ? 'bg-rose-950/30 border-rose-500/60 hover:bg-rose-950/50'
                        : 'bg-zinc-900/60 border-white/5 hover:bg-zinc-800/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[10px]">
                    <span className="font-semibold text-rose-400">{mail.category}</span>
                    <div className="flex items-center gap-1.5">
                      {isBlocking && (
                        <span className="px-1.5 py-0.2 rounded bg-rose-600 text-white font-bold uppercase tracking-wide text-[9px]">
                          Rispondi
                        </span>
                      )}
                      <span className="text-zinc-400 font-mono-tabular">G{mail.day}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 mt-1">
                    <DriverAvatar
                      variant={mail.category === 'PILOTI' ? 'DRIVER' : 'STAFF'}
                      name={mail.from}
                      primaryColor={team.livery.primaryColor}
                      secondaryColor={team.livery.secondaryColor}
                      accentColor={team.livery.accentColor}
                      size="xs"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        {isBlocking ? (
                          <AlertCircle className="w-3 h-3 text-rose-400 shrink-0" />
                        ) : !mail.read ? (
                          <Mail className="w-3 h-3 text-amber-400 shrink-0" />
                        ) : (
                          <MailOpen className="w-3 h-3 text-zinc-500 shrink-0" />
                        )}
                        <span
                          className={`text-xs truncate ${
                            isBlocking || !mail.read
                              ? 'font-bold text-white'
                              : 'font-medium text-zinc-200'
                          }`}
                        >
                          {mail.subject}
                        </span>
                      </div>
                      <div className="text-[11px] text-zinc-400 truncate">{mail.from}</div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Email Reader */}
        <div className="col-span-5 bg-zinc-950/80 border border-white/10 rounded-xl p-2.5 flex flex-col justify-between min-h-0 overflow-hidden">
          {selectedMail ? (
            <>
              <div className="flex-1 min-h-0 space-y-3 overflow-y-auto panel-scroll pr-1">
                <div className="flex items-center gap-3 border-b border-white/10 pb-3">
                  <DriverAvatar
                    variant={selectedMail.category === 'PILOTI' ? 'DRIVER' : 'STAFF'}
                    name={selectedMail.from}
                    primaryColor={team.livery.primaryColor}
                    secondaryColor={team.livery.secondaryColor}
                    accentColor={team.livery.accentColor}
                    size="lg"
                  />
                  <div className="min-w-0">
                    <div className="text-xs text-rose-400 font-medium">
                      {selectedMail.category} · {selectedMail.role}
                    </div>
                    <h2 className="text-base sm:text-lg font-bold text-white mt-0.5 leading-snug">
                      {selectedMail.subject}
                    </h2>
                    <div className="text-xs text-zinc-400 mt-0.5">
                      Da: <span className="text-zinc-200">{selectedMail.from}</span> · Giorno{' '}
                      {selectedMail.day}
                    </div>
                  </div>
                </div>
                <p className="text-xs sm:text-sm text-zinc-200 leading-relaxed whitespace-pre-line">
                  {selectedMail.body}
                </p>

                {/* Resolved confirmation pill (selector vanishes once confirmed) */}
                {selectedMail.actionTaken && selectedMail.resolvedChoiceLabel && (
                  <div className="mt-2 px-3 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-200 text-xs font-semibold flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>Confermato: {selectedMail.resolvedChoiceLabel}</span>
                  </div>
                )}

                {/* ONE-TIME SEASON OBJECTIVE SELECTOR (click any of the 4 buttons to credit bonus immediately & unlock CONTINUA) */}
                {showObjectiveSelector && (
                  <div className="mt-2 bg-zinc-900/85 border border-orange-500/45 rounded-xl p-3 space-y-2.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-white flex items-center gap-1.5">
                        <Target className="w-4 h-4 text-orange-400" />
                        Scegli l’Obiettivo Stagionale del Presidente
                      </span>
                      <span className="text-[10px] text-amber-300 font-semibold">
                        Accredito immediato
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      {objectiveOptions.map((opt) => (
                        <button
                          key={opt.targetPos}
                          onClick={() => onConfirmSeasonObjective(selectedMail.id, opt.targetPos)}
                          className="p-2.5 rounded-xl border border-orange-500/35 bg-zinc-950/90 hover:bg-orange-500/20 hover:border-orange-400 text-left transition-colors cursor-pointer flex flex-col justify-between gap-1 group"
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-xs font-bold text-white group-hover:text-orange-300">
                              {opt.label}
                            </span>
                            <CheckCircle2 className="w-3.5 h-3.5 text-orange-400/70 group-hover:text-orange-400 shrink-0" />
                          </div>
                          <span className="text-[10px] text-zinc-400 leading-tight">
                            {opt.description}
                          </span>
                          <span className="text-[11px] font-mono-tabular font-bold text-emerald-400 mt-0.5">
                            Conferma · +{formatMoney(opt.bonusGrant)}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Generic Dilemma Choices */}
                {selectedMail.requiresAction &&
                  !selectedMail.actionTaken &&
                  selectedMail.actionKind === 'DILEMMA' &&
                  selectedMail.decisionChoices && (
                    <div className="mt-2 space-y-2">
                      {selectedMail.decisionChoices.map((ch) => (
                        <button
                          key={ch.id}
                          onClick={() => onResolveMailAction(selectedMail.id, ch.label)}
                          className="w-full p-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/15 hover:border-orange-400/60 text-left cursor-pointer transition-colors"
                        >
                          <div className="text-xs font-bold text-white">{ch.label}</div>
                          {ch.description && (
                            <div className="text-[11px] text-zinc-400 mt-0.5">
                              {ch.description}
                            </div>
                          )}
                        </button>
                      ))}
                    </div>
                  )}
              </div>

              {/* Footer Action Bar */}
              {showObjectiveSelector ? (
                <div className="pt-2.5 border-t border-white/10 flex items-center justify-between gap-2 shrink-0 text-[11px] text-zinc-400">
                  <span>Clicca uno dei 4 obiettivi qui sopra per accreditare subito il bonus.</span>
                  <span className="text-rose-400 font-semibold shrink-0">Risposta obbligatoria</span>
                </div>
              ) : selectedMail.requiresAction &&
                !selectedMail.actionTaken &&
                selectedMail.actionKind === 'GMA_VOTE' ? (
                <div className="pt-3 border-t border-white/10 flex items-center justify-end gap-2 shrink-0">
                  <button
                    onClick={() => onResolveMailAction(selectedMail.id, 'Astensione registrata')}
                    className="px-3 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-semibold cursor-pointer"
                  >
                    Astieniti e Chiudi
                  </button>
                  <button
                    onClick={() => onNavigate(NavSection.GMA)}
                    className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer"
                  >
                    Vota / Apri Assemblea GMA
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                selectedMail.actionSection && (
                  <div className="pt-3 border-t border-white/10 flex justify-end shrink-0">
                    <button
                      onClick={() => onNavigate(selectedMail.actionSection!)}
                      className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer"
                    >
                      {selectedMail.actionLabel ?? 'Apri Sezione'}
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )
              )}
            </>
          ) : (
            <div className="m-auto text-sm text-zinc-400">Seleziona un messaggio per leggerlo.</div>
          )}
        </div>

        {/* Right GP Weather & Chairman Summary */}
        <div className="col-span-3 flex flex-col gap-3 min-h-0">
          <div className="bg-zinc-950/80 border border-white/10 rounded-xl p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-zinc-300">Prossimo Gran Premio</span>
              <span className="text-xs font-mono-tabular text-rose-400">
                {daysLeft === 0 ? 'Giorno GP' : `Tra ${daysLeft}g`}
              </span>
            </div>
            <div>
              <div className="font-display text-xl font-bold text-white">{circuit.name}</div>
              <div className="text-xs text-zinc-400">
                {circuit.country} · {circuit.laps} Giri · {circuit.lengthKm} km
                {circuit.isNight ? ' · Notturna' : ''}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-1.5 text-[11px] pt-1">
              <div className="bg-zinc-900/75 rounded-lg p-2 border border-white/5 flex items-center gap-1.5">
                {circuit.rainChance > 35 ? (
                  <CloudRain className="w-4 h-4 text-sky-400 shrink-0" />
                ) : (
                  <Sun className="w-4 h-4 text-amber-400 shrink-0" />
                )}
                <div>
                  <div className="text-zinc-400">Pioggia</div>
                  <div className="font-semibold text-white font-mono-tabular">{circuit.rainChance}%</div>
                </div>
              </div>
              <div className="bg-zinc-900/75 rounded-lg p-2 border border-white/5 flex items-center gap-1.5">
                <Thermometer className="w-4 h-4 text-rose-400 shrink-0" />
                <div>
                  <div className="text-zinc-400">Usura Gomme</div>
                  <div className="font-semibold text-white font-mono-tabular">{circuit.keyStats.usuraGomme}/5</div>
                </div>
              </div>
            </div>

            <div className="space-y-1 pt-1 text-[11px]">
              <div className="flex justify-between text-zinc-400">
                <span>Motore</span>
                <span className="text-white font-mono-tabular">{circuit.keyStats.motore}/5</span>
              </div>
              <div className="flex justify-between text-zinc-400">
                <span>Aerodinamica</span>
                <span className="text-white font-mono-tabular">{circuit.keyStats.aerodinamica}/5</span>
              </div>
              <div className="flex justify-between text-zinc-400">
                <span>Freni</span>
                <span className="text-white font-mono-tabular">{circuit.keyStats.freni}/5</span>
              </div>
              <div className="flex justify-between text-zinc-400 pt-1 border-t border-white/10">
                <span>Mescole</span>
                <span className="text-amber-300 font-semibold">{circuitPreview.recommendedCompounds}</span>
              </div>
            </div>

            <button
              onClick={() => onNavigate(NavSection.CALENDAR)}
              className="w-full py-1.5 px-3 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-orange-500/40 text-orange-300 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              Anteprima GP · Calendario
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex-1 bg-zinc-950/80 border border-white/10 rounded-xl p-3.5 flex flex-col justify-between">
            <div className="space-y-2">
              <div className="text-xs font-semibold text-zinc-300">Stato Scuderia</div>
              <div className="flex justify-between text-xs">
                <span className="text-zinc-400">Obiettivo Costruttori</span>
                <span className="text-white font-semibold font-mono-tabular">
                  {career.seasonObjectiveConfirmed
                    ? team.seasonTargetPos === 1
                      ? '1°'
                      : `Top ${team.seasonTargetPos}`
                    : 'Da confermare'}
                </span>
              </div>
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-zinc-400">Fiducia Presidente</span>
                  <span className="text-white font-mono-tabular">{team.chairmanConfidence}%</span>
                </div>
                <div className="w-full h-2 bg-zinc-800 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      team.chairmanConfidence >= 65 ? 'bg-emerald-500' : 'bg-amber-500'
                    }`}
                    style={{ width: `${team.chairmanConfidence}%` }}
                  />
                </div>
              </div>
              <div className="flex justify-between text-xs pt-1">
                <span className="text-zinc-400">Punti Voto GMA</span>
                <span className="text-white font-mono-tabular">{team.gmaVotePoints}</span>
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-zinc-400">Progetto Attivo</span>
                <span className="text-zinc-200 truncate max-w-[115px]">
                  {career.activeDesignJob ? `${career.activeDesignJob.daysLeft}g rim.` : 'Nessuno'}
                </span>
              </div>
            </div>

            <div className="pt-2 border-t border-white/10 flex justify-between text-xs">
              <span className="text-zinc-400">Budget Attuale</span>
              <span className="text-emerald-400 font-bold font-mono-tabular">{formatMoney(team.budget)}</span>
            </div>
          </div>
        </div>
      </div>
    </FullscreenSectionShell>
  );
}
