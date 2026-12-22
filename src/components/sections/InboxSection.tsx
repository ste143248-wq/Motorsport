import { useState } from 'react';
import { ArrowRight, CloudRain, Mail, MailOpen, Sun, Thermometer } from 'lucide-react';
import { CareerState, NavSection } from '../../types/game';
import {
  formatMoney,
  getCurrentCircuit,
  getNextRaceDay,
  getPlayerTeam,
} from '../../utils/careerEngine';
import DriverAvatar from '../DriverAvatar';

interface InboxSectionProps {
  career: CareerState;
  onMarkRead: (id: string) => void;
  onNavigate: (section: NavSection) => void;
}

export default function InboxSection({
  career,
  onMarkRead,
  onNavigate,
}: InboxSectionProps) {
  const [selectedId, setSelectedId] = useState<string>(career.inbox[0]?.id ?? '');
  const selectedMail =
    career.inbox.find((m) => m.id === selectedId) ?? career.inbox[0] ?? null;

  const team = getPlayerTeam(career);
  const circuit = getCurrentCircuit(career);
  const daysLeft = Math.max(0, getNextRaceDay(career) - career.day);

  const handleSelect = (id: string) => {
    setSelectedId(id);
    onMarkRead(id);
  };

  return (
    <div className="w-full h-full flex flex-col gap-3 p-4 lg:p-5 overflow-hidden">
      {/* Header Row */}
      <div className="flex items-center justify-between shrink-0">
        <div>
          <h1 className="font-display text-2xl lg:text-3xl font-bold text-white leading-none">
            Centro Messaggi & Briefing GP
          </h1>
          <p className="text-xs text-zinc-300 mt-1">
            Giorno {career.day} · Stagione {career.season} · Fiducia Presidente {team.chairmanConfidence}%
          </p>
        </div>

        {career.lastRaceSummary && (
          <div className="hidden md:flex items-center gap-4 bg-zinc-900/80 border border-white/10 rounded-xl px-3.5 py-2 text-xs">
            <div>
              <span className="text-zinc-400">Ultimo GP: </span>
              <span className="text-white font-semibold">{career.lastRaceSummary.circuitName}</span>
            </div>
            <span className="text-zinc-600">|</span>
            <div className="font-mono-tabular text-zinc-200">
              {career.lastRaceSummary.p1Name} · {career.lastRaceSummary.p2Name}
            </div>
          </div>
        )}
      </div>

      {/* Main 3-Column Landscape Grid */}
      <div className="flex-1 min-h-0 grid grid-cols-12 gap-3">
        {/* Email List */}
        <div className="col-span-4 bg-zinc-950/80 border border-white/10 rounded-xl p-2.5 flex flex-col min-h-0">
          <div className="text-xs font-semibold text-zinc-300 px-2 pb-2 border-b border-white/10 shrink-0">
            Posta in Arrivo ({career.inbox.length})
          </div>
          <div className="flex-1 min-h-0 panel-scroll overflow-y-auto pt-2 space-y-1.5">
            {career.inbox.map((mail) => {
              const active = selectedMail?.id === mail.id;
              return (
                <button
                  key={mail.id}
                  onClick={() => handleSelect(mail.id)}
                  className={`w-full text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                    active
                      ? 'bg-zinc-800/90 border-rose-500/70'
                      : 'bg-zinc-900/60 border-white/5 hover:bg-zinc-800/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-semibold text-rose-400">{mail.category}</span>
                    <span className="text-zinc-400 font-mono-tabular">G{mail.day}</span>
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
                        {!mail.read ? (
                          <Mail className="w-3 h-3 text-amber-400 shrink-0" />
                        ) : (
                          <MailOpen className="w-3 h-3 text-zinc-500 shrink-0" />
                        )}
                        <span className={`text-xs truncate ${!mail.read ? 'font-bold text-white' : 'font-medium text-zinc-200'}`}>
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
        <div className="col-span-5 bg-zinc-950/80 border border-white/10 rounded-xl p-4 flex flex-col justify-between min-h-0">
          {selectedMail ? (
            <>
              <div className="space-y-3 overflow-y-auto panel-scroll pr-1">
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
                    <h2 className="text-lg font-bold text-white mt-0.5 leading-snug">{selectedMail.subject}</h2>
                    <div className="text-xs text-zinc-400 mt-0.5">
                      Da: <span className="text-zinc-200">{selectedMail.from}</span> · Giorno {selectedMail.day}
                    </div>
                  </div>
                </div>
                <p className="text-sm text-zinc-200 leading-relaxed whitespace-pre-line">
                  {selectedMail.body}
                </p>
              </div>

              {selectedMail.actionSection && (
                <div className="pt-3 border-t border-white/10 flex justify-end shrink-0">
                  <button
                    onClick={() => onNavigate(selectedMail.actionSection!)}
                    className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer"
                  >
                    {selectedMail.actionLabel ?? 'Apri Sezione'}
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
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
            </div>
          </div>

          <div className="flex-1 bg-zinc-950/80 border border-white/10 rounded-xl p-3.5 flex flex-col justify-between">
            <div className="space-y-2">
              <div className="text-xs font-semibold text-zinc-300">Stato Scuderia</div>
              <div className="flex justify-between text-xs">
                <span className="text-zinc-400">Obiettivo Costruttori</span>
                <span className="text-white font-semibold font-mono-tabular">P{team.seasonTargetPos}</span>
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
    </div>
  );
}
