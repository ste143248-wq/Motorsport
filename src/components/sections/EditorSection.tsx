import { useState } from 'react';
import { ArrowLeft, Check, RotateCcw, Save } from 'lucide-react';
import { CareerState, Driver, Team } from '../../types/game';
import { formatMoney } from '../../utils/careerEngine';

interface EditorSectionProps {
  career: CareerState;
  onUpdateTeam: (teamId: string, patch: Partial<Team>) => void;
  onUpdateDriver: (driverId: string, patch: Partial<Driver>) => void;
  onBackToMenu?: () => void;
  onResetDatabase?: () => void;
}

export default function EditorSection({
  career,
  onUpdateTeam,
  onUpdateDriver,
  onBackToMenu,
  onResetDatabase,
}: EditorSectionProps) {
  const [tab, setTab] = useState<'TEAMS' | 'DRIVERS'>('TEAMS');
  const [selectedTeamId, setSelectedTeamId] = useState<string>(career.playerTeamId);
  const [selectedDriverId, setSelectedDriverId] = useState<string>(career.drivers[0]?.id ?? '');
  const [savedNotice, setSavedNotice] = useState(false);

  const selectedTeam = career.teams.find((t) => t.id === selectedTeamId) ?? career.teams[0];
  const selectedDriver = career.drivers.find((d) => d.id === selectedDriverId) ?? career.drivers[0];

  const flashSaved = () => {
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 1400);
  };

  return (
    <div className="w-full h-full flex flex-col gap-3 p-4 lg:p-5 overflow-hidden">
      <div className="flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          {onBackToMenu && (
            <button
              onClick={onBackToMenu}
              className="px-3 py-1.5 rounded-lg bg-zinc-900 border border-white/15 text-xs font-medium text-zinc-200 hover:bg-zinc-800 flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Indietro
            </button>
          )}
          <div>
            <h1 className="font-display text-2xl lg:text-3xl font-bold text-white leading-none">
              Editor Database Scuderie & Piloti
            </h1>
            <p className="text-xs text-zinc-300 mt-1">
              Personalizza nomi, sigle, colori livrea, budget e statistiche 1–20 prima di iniziare una carriera
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {savedNotice && (
            <span className="text-xs text-emerald-400 flex items-center gap-1 font-medium">
              <Check className="w-3.5 h-3.5" /> Salvato
            </span>
          )}
          {onResetDatabase && (
            <button
              onClick={() => {
                onResetDatabase();
                flashSaved();
              }}
              className="px-2.5 py-1.5 rounded-lg bg-zinc-900/90 hover:bg-zinc-800 border border-white/10 text-xs text-zinc-300 flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Ripristina
            </button>
          )}
          <div className="flex items-center gap-1 p-1 bg-zinc-950/90 border border-white/10 rounded-xl">
            <button
              onClick={() => setTab('TEAMS')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                tab === 'TEAMS' ? 'bg-rose-600 text-white' : 'text-zinc-300'
              }`}
            >
              Scuderie ({career.teams.length})
            </button>
            <button
              onClick={() => setTab('DRIVERS')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                tab === 'DRIVERS' ? 'bg-rose-600 text-white' : 'text-zinc-300'
              }`}
            >
              Piloti ({career.drivers.length})
            </button>
          </div>
        </div>
      </div>

      {tab === 'TEAMS' ? (
        <div className="flex-1 min-h-0 grid grid-cols-12 gap-3">
          <div className="col-span-4 bg-zinc-950/85 border border-white/10 rounded-2xl p-2.5 flex flex-col min-h-0">
            <div className="flex-1 min-h-0 panel-scroll overflow-y-auto space-y-1">
              {career.teams.map((tm) => (
                <button
                  key={tm.id}
                  onClick={() => setSelectedTeamId(tm.id)}
                  className={`w-full text-left px-3 py-2 rounded-lg text-xs flex items-center justify-between border cursor-pointer ${
                    tm.id === selectedTeam.id
                      ? 'bg-rose-600/20 border-rose-500 text-white'
                      : 'bg-zinc-900/60 border-white/5 text-zinc-300 hover:bg-zinc-800/60'
                  }`}
                >
                  <span className="truncate font-medium">{tm.name}</span>
                  <span className="text-[11px] font-mono-tabular text-zinc-400">{tm.tier}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="col-span-8 bg-zinc-950/85 border border-white/10 rounded-2xl p-5 flex flex-col justify-between min-h-0 overflow-y-auto panel-scroll">
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="text-xs text-zinc-400 block mb-1">Nome Scuderia</label>
                  <input
                    type="text"
                    value={selectedTeam.name}
                    onChange={(e) => {
                      onUpdateTeam(selectedTeam.id, { name: e.target.value });
                      flashSaved();
                    }}
                    className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-white/10 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="text-xs text-zinc-400 block mb-1">Sigla (3 lett.)</label>
                  <input
                    type="text"
                    maxLength={3}
                    value={selectedTeam.shortCode}
                    onChange={(e) => {
                      onUpdateTeam(selectedTeam.id, { shortCode: e.target.value.toUpperCase() });
                      flashSaved();
                    }}
                    className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-white/10 text-sm text-white font-mono-tabular uppercase"
                  />
                </div>
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-zinc-400">Budget Scuderia</span>
                  <span className="font-mono-tabular font-bold text-emerald-400">
                    {formatMoney(selectedTeam.budget)}
                  </span>
                </div>
                <input
                  type="range"
                  min={1000000}
                  max={80000000}
                  step={500000}
                  value={selectedTeam.budget}
                  onChange={(e) => {
                    onUpdateTeam(selectedTeam.id, { budget: Number(e.target.value) });
                    flashSaved();
                  }}
                  className="w-full accent-rose-500"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                {(
                  [
                    { key: 'primaryColor', label: 'Colore Primario' },
                    { key: 'secondaryColor', label: 'Colore Secondario' },
                    { key: 'accentColor', label: 'Colore Accento' },
                  ] as const
                ).map((c) => (
                  <div key={c.key} className="bg-zinc-900 border border-white/10 rounded-xl p-3 flex items-center justify-between">
                    <span className="text-xs text-zinc-300">{c.label}</span>
                    <input
                      type="color"
                      value={selectedTeam.livery[c.key]}
                      onChange={(e) => {
                        onUpdateTeam(selectedTeam.id, {
                          livery: { ...selectedTeam.livery, [c.key]: e.target.value },
                        });
                        flashSaved();
                      }}
                      className="w-7 h-7 bg-transparent border-0 cursor-pointer"
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-3 border-t border-white/10 flex items-center justify-between text-xs text-zinc-400">
              <span>Le modifiche sono applicate automaticamente al salvataggio locale.</span>
              <span className="flex items-center gap-1 text-emerald-400">
                <Save className="w-3.5 h-3.5" /> Auto-Save Attivo
              </span>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex-1 min-h-0 grid grid-cols-12 gap-3">
          <div className="col-span-4 bg-zinc-950/85 border border-white/10 rounded-2xl p-2.5 flex flex-col min-h-0">
            <div className="flex-1 min-h-0 panel-scroll overflow-y-auto space-y-1">
              {career.drivers.map((d) => (
                <button
                  key={d.id}
                  onClick={() => setSelectedDriverId(d.id)}
                  className={`w-full text-left px-3 py-2 rounded-lg text-xs flex items-center justify-between border cursor-pointer ${
                    d.id === selectedDriver.id
                      ? 'bg-rose-600/20 border-rose-500 text-white'
                      : 'bg-zinc-900/60 border-white/5 text-zinc-300 hover:bg-zinc-800/60'
                  }`}
                >
                  <span className="truncate font-medium">{d.name}</span>
                  <span className="text-[11px] font-mono-tabular text-zinc-400">{d.nationality}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="col-span-8 bg-zinc-950/85 border border-white/10 rounded-2xl p-5 flex flex-col gap-4 min-h-0 overflow-y-auto panel-scroll">
            <div className="grid grid-cols-4 gap-3">
              <div className="col-span-2">
                <label className="text-xs text-zinc-400 block mb-1">Nome Pilota</label>
                <input
                  type="text"
                  value={selectedDriver.name}
                  onChange={(e) => {
                    const val = e.target.value;
                    const parts = val.split(' ');
                    const short = (parts[parts.length - 1] || val).slice(0, 3).toUpperCase();
                    onUpdateDriver(selectedDriver.id, { name: val, shortName: short });
                    flashSaved();
                  }}
                  className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-white/10 text-sm text-white"
                />
              </div>
              <div>
                <label className="text-xs text-zinc-400 block mb-1">Nazionalità</label>
                <input
                  type="text"
                  maxLength={3}
                  value={selectedDriver.nationality}
                  onChange={(e) => {
                    onUpdateDriver(selectedDriver.id, { nationality: e.target.value.toUpperCase() });
                    flashSaved();
                  }}
                  className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-white/10 text-sm text-white font-mono-tabular uppercase"
                />
              </div>
              <div>
                <label className="text-xs text-zinc-400 block mb-1">Età</label>
                <input
                  type="number"
                  min={17}
                  max={45}
                  value={selectedDriver.age}
                  onChange={(e) => {
                    onUpdateDriver(selectedDriver.id, { age: Number(e.target.value) });
                    flashSaved();
                  }}
                  className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-white/10 text-sm text-white font-mono-tabular"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              {(Object.keys(selectedDriver.attributes) as Array<keyof Driver['attributes']>).map(
                (key) => (
                  <div key={key} className="bg-zinc-900/75 border border-white/10 rounded-xl p-2.5">
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-zinc-300 capitalize">{key}</span>
                      <span className="font-mono-tabular font-bold text-white">
                        {selectedDriver.attributes[key]}/20
                      </span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={20}
                      value={selectedDriver.attributes[key]}
                      onChange={(e) => {
                        onUpdateDriver(selectedDriver.id, {
                          attributes: {
                            ...selectedDriver.attributes,
                            [key]: Number(e.target.value),
                          },
                        });
                        flashSaved();
                      }}
                      className="w-full accent-rose-500"
                    />
                  </div>
                )
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
