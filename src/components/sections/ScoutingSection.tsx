import { useMemo, useState } from 'react';
import { Clock, Compass, Eye, Search, UserPlus, X } from 'lucide-react';
import { CareerState, Driver, SeriesTier, StaffMember } from '../../types/game';
import {
  formatMoney,
  getBuildingLevel,
  getDriverOverall,
  getDriverPotentialStars,
  getDriverStars,
  getPlayerDrivers,
  getPlayerTeam,
  getScoutingActiveSlots,
  getScoutingDurationDays,
  getStaffOverall,
  getStaffStars,
} from '../../utils/careerEngine';
import DriverAvatar from '../DriverAvatar';
import FullscreenSectionShell from '../FullscreenSectionShell';
import StarRating from '../StarRating';

interface ScoutingSectionProps {
  career: CareerState;
  onScoutDriver: (driverId: string) => void;
  onScoutStaff: (staffId: string) => void;
  onCancelScout: (targetOrMissionId: string) => void;
  onHireDriver: (driverId: string, replaceSlot: 1 | 2 | 3, salary: number, races: number, buyoutCost: number) => void;
  onHireStaff: (staffId: string, replaceStaffId: string, salary: number, races: number, buyoutCost: number) => void;
  onClose: () => void;
}

const OFFICIAL_9_PARAMS: Array<{ key: keyof Driver['attributes']; label: string }> = [
  { key: 'frenata', label: 'Frenata' },
  { key: 'curva', label: 'Sterzata / Curva' },
  { key: 'rettilineo', label: 'Fluidità (Gestione Gomme)' },
  { key: 'sorpasso', label: 'Sorpassi' },
  { key: 'costanza', label: 'Costanza' },
  { key: 'adattabilita', label: 'Adattabilità (Pioggia/Meteo)' },
  { key: 'formaFisica', label: 'Forma Fisica' },
  { key: 'feedback', label: 'Feedback Tecnico' },
  { key: 'difesa', label: 'Concentrazione' },
];

export default function ScoutingSection({
  career,
  onScoutDriver,
  onScoutStaff,
  onCancelScout,
  onHireDriver,
  onHireStaff,
  onClose,
}: ScoutingSectionProps) {
  const [tab, setTab] = useState<'DRIVERS' | 'STAFF'>('DRIVERS');
  const [query, setQuery] = useState('');
  const [tierFilter, setTierFilter] = useState<'ALL' | SeriesTier>('ALL');
  const [detailDriverId, setDetailDriverId] = useState<string | null>(null);
  const [hireDriverTarget, setHireDriverTarget] = useState<Driver | null>(null);
  const [hireStaffTarget, setHireStaffTarget] = useState<StaffMember | null>(null);
  const [replaceSlot, setReplaceSlot] = useState<1 | 2 | 3>(2);

  const playerTeam = getPlayerTeam(career);
  const { starter1, starter2, reserve } = getPlayerDrivers(career);
  const playerStaff = career.staff.filter((s) => s.teamId === career.playerTeamId);

  const scoutingQueue = career.scoutingQueue ?? [];
  const scoutingLevel = getBuildingLevel(career, 'centroScouting');
  const scoutingDurationDays = getScoutingDurationDays(career);
  const activeSlotsMax = getScoutingActiveSlots(career);
  const activeMissionsCount = Math.min(scoutingQueue.length, activeSlotsMax);
  const queuedMissionsCount = Math.max(0, scoutingQueue.length - activeSlotsMax);

  const queueIndexByTarget = useMemo(() => {
    const map = new Map<string, number>();
    scoutingQueue.forEach((m, idx) => map.set(`${m.targetKind}:${m.targetId}`, idx));
    return map;
  }, [scoutingQueue]);

  const detailDriver = detailDriverId
    ? career.drivers.find((d) => d.id === detailDriverId) ?? null
    : null;

  const filteredDrivers = useMemo(() => {
    return career.drivers
      .filter((d) => d.teamId !== career.playerTeamId)
      .filter((d) => (tierFilter === 'ALL' ? true : d.tierOrigin === tierFilter))
      .filter((d) =>
        query.trim() === ''
          ? true
          : d.name.toLowerCase().includes(query.toLowerCase()) ||
            d.nationality.toLowerCase().includes(query.toLowerCase()) ||
            (d.raceNumber ? `#${d.raceNumber}`.includes(query.toLowerCase()) : false)
      )
      .sort((a, b) => {
        if (a.scouted !== b.scouted) return a.scouted ? -1 : 1;
        return getDriverOverall(b) - getDriverOverall(a);
      });
  }, [career.drivers, career.playerTeamId, tierFilter, query]);

  const filteredStaff = useMemo(() => {
    return career.staff
      .filter((s) => s.teamId !== career.playerTeamId)
      .filter((s) => (tierFilter === 'ALL' ? true : s.tierOrigin === tierFilter))
      .filter((s) =>
        query.trim() === ''
          ? true
          : s.name.toLowerCase().includes(query.toLowerCase()) ||
            s.trait.toLowerCase().includes(query.toLowerCase())
      )
      .sort((a, b) => {
        if (a.scouted !== b.scouted) return a.scouted ? -1 : 1;
        return getStaffOverall(b) - getStaffOverall(a);
      });
  }, [career.staff, career.playerTeamId, tierFilter, query]);

  const renderScoutStatusButton = (
    kind: 'DRIVER' | 'STAFF',
    targetId: string,
    compactLabel = false
  ) => {
    const qIdx = queueIndexByTarget.get(`${kind}:${targetId}`) ?? -1;
    if (qIdx >= 0) {
      const mission = scoutingQueue[qIdx];
      const isActive = qIdx < activeSlotsMax;
      const queuePos = qIdx - activeSlotsMax + 1;
      return (
        <div className="inline-flex items-center gap-1">
          <span
            className={`px-2 py-1 rounded-lg border text-[11px] font-mono-tabular font-semibold flex items-center gap-1 ${
              isActive
                ? 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                : 'bg-sky-500/15 border-sky-400/45 text-sky-200'
            }`}
          >
            <Clock className="w-3 h-3" />
            {isActive ? `-${mission.daysLeft}g` : `In coda (#${queuePos})`}
          </span>
          <button
            title="Annulla osservazione"
            onClick={() => onCancelScout(targetId)}
            className="px-1.5 py-1 rounded-lg bg-zinc-900 hover:bg-rose-950 border border-white/10 hover:border-rose-500/60 text-zinc-400 hover:text-rose-300 text-[11px] cursor-pointer"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      );
    }

    return (
      <button
        onClick={() => (kind === 'DRIVER' ? onScoutDriver(targetId) : onScoutStaff(targetId))}
        className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-[11px] flex items-center gap-1 cursor-pointer"
      >
        <Eye className="w-3 h-3" />
        {compactLabel ? `Osserva (${scoutingDurationDays}g)` : `Osserva · ${scoutingDurationDays}g`}
      </button>
    );
  };

  return (
    <FullscreenSectionShell
      title="Scouting & Mercato Piloti"
      icon={Compass}
      budget={playerTeam.budget}
      backgroundImage="/images/paddock-hospitality.webp"
      onClose={onClose}
      headerLeftExtra={
        <div className="flex items-center gap-1 bg-zinc-900/90 border border-white/10 rounded-lg p-0.5">
          <button
            onClick={() => setTab('DRIVERS')}
            className={`px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer ${
              tab === 'DRIVERS' ? 'bg-rose-600 text-white font-semibold' : 'text-zinc-300 hover:text-white'
            }`}
          >
            Piloti ({filteredDrivers.length})
          </button>
          <button
            onClick={() => setTab('STAFF')}
            className={`px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer ${
              tab === 'STAFF' ? 'bg-rose-600 text-white font-semibold' : 'text-zinc-300 hover:text-white'
            }`}
          >
            Staff Tecnico ({filteredStaff.length})
          </button>
        </div>
      }
      headerRightExtra={
        <span className="text-[11px] text-zinc-300 font-mono-tabular">
          Centro Scouting Lv.{scoutingLevel} ({scoutingDurationDays}g · {activeMissionsCount}/{activeSlotsMax} attivi)
        </span>
      }
    >
      <div className="flex-1 min-h-0 p-2 flex flex-col gap-2 overflow-hidden">
        {/* Filters Toolbar */}
        <div className="flex items-center justify-between gap-2 shrink-0 bg-zinc-950/80 border border-white/10 rounded-xl px-2.5 py-1.5">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cerca per nome, #numero o nazionalità..."
              className="w-full pl-8 pr-2.5 py-1 rounded-lg bg-zinc-900 border border-white/10 text-xs text-white focus:outline-none focus:border-rose-500"
            />
          </div>

          <div className="flex items-center gap-1">
            {(['ALL', SeriesTier.WMC, SeriesTier.APSC, SeriesTier.ERS] as const).map((tf) => (
              <button
                key={tf}
                onClick={() => setTierFilter(tf)}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer ${
                  tierFilter === tf
                    ? 'bg-rose-600 text-white'
                    : 'bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
                }`}
              >
                {tf === 'ALL' ? 'Tutte le Serie' : tf}
              </button>
            ))}
          </div>
        </div>

        {/* Progressive Scouting Queue Strip (Active Parallel Slots + Unlimited Queue) */}
        <div className="shrink-0 bg-zinc-950/85 border border-white/10 rounded-xl px-2.5 py-1.5 flex flex-col gap-1">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <div className="flex items-center gap-2 text-zinc-200 font-semibold">
              <Eye className="w-3.5 h-3.5 text-amber-400" />
              <span>Missioni di Osservazione</span>
              <span className="text-zinc-400 font-normal">
                · Slot attivi:{' '}
                <strong className="text-amber-300 font-mono-tabular">
                  {activeMissionsCount}/{activeSlotsMax}
                </strong>
                {queuedMissionsCount > 0 && (
                  <>
                    {' '}
                    · In coda automatica:{' '}
                    <strong className="text-sky-300 font-mono-tabular">{queuedMissionsCount}</strong>
                  </>
                )}
              </span>
            </div>
            <span className="text-[10px] text-zinc-400 font-mono-tabular">
              Durata: {scoutingDurationDays} giorni/report (coda illimitata · Centro Scouting Lv.{scoutingLevel})
            </span>
          </div>

          {scoutingQueue.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 panel-scroll">
              {scoutingQueue.map((mission, idx) => {
                const isActive = idx < activeSlotsMax;
                const queuePos = idx - activeSlotsMax + 1;
                const targetName =
                  mission.targetKind === 'DRIVER'
                    ? career.drivers.find((d) => d.id === mission.targetId)?.name ?? 'Pilota'
                    : career.staff.find((s) => s.id === mission.targetId)?.name ?? 'Tecnico';
                const pctDone = Math.max(
                  10,
                  Math.min(100, Math.round(((mission.daysTotal - mission.daysLeft) / Math.max(1, mission.daysTotal)) * 100))
                );

                return (
                  <div
                    key={mission.id}
                    className={`shrink-0 px-2.5 py-1.5 rounded-lg border flex items-center gap-2 text-[11px] ${
                      isActive
                        ? 'bg-amber-950/35 border-amber-400/50 text-amber-100'
                        : 'bg-zinc-900/90 border-white/10 text-zinc-300'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-semibold truncate max-w-[155px]">{targetName}</div>
                      <div className="flex items-center gap-1.5 text-[10px] font-mono-tabular mt-0.5">
                        {isActive ? (
                          <>
                            <span className="text-amber-300">In corso: -{mission.daysLeft}g</span>
                            <span className="w-12 h-1 rounded-full bg-zinc-800 overflow-hidden inline-block">
                              <span
                                className="block h-full bg-amber-400 rounded-full"
                                style={{ width: `${pctDone}%` }}
                              />
                            </span>
                          </>
                        ) : (
                          <span className="text-sky-300">In coda (#{queuePos})</span>
                        )}
                      </div>
                    </div>
                    <button
                      title="Annulla missione"
                      onClick={() => onCancelScout(mission.id)}
                      className="text-zinc-400 hover:text-rose-400 cursor-pointer shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Scouting Table */}
        <div className="flex-1 min-h-0 bg-zinc-950/85 border border-white/10 rounded-2xl overflow-hidden flex flex-col">
          <div className="flex-1 min-h-0 panel-scroll overflow-y-auto">
            {tab === 'DRIVERS' ? (
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 bg-zinc-950 border-b border-white/10 text-zinc-400 z-10">
                  <tr>
                    <th className="py-2.5 px-3">Pilota</th>
                    <th className="py-2.5 px-3">Serie</th>
                    <th className="py-2.5 px-3">Squadra</th>
                    <th className="py-2.5 px-3 text-center">Età</th>
                    <th className="py-2.5 px-3">Attuale & Potenziale (★)</th>
                    <th className="py-2.5 px-3 text-right">Media</th>
                    <th className="py-2.5 px-3 text-right">Ingaggio/GP</th>
                    <th className="py-2.5 px-3 text-right">Azioni</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {filteredDrivers.map((d) => {
                    const tm = career.teams.find((t) => t.id === d.teamId);
                    const ovr = getDriverOverall(d);
                    const stars = getDriverStars(d);
                    const potStars = getDriverPotentialStars(d);
                    const isProdigy = d.scouted && d.age <= 22 && potStars >= 4.5;
                    return (
                      <tr
                        key={d.id}
                        onClick={() => setDetailDriverId(d.id)}
                        className="hover:bg-white/5 cursor-pointer"
                      >
                        <td className="py-2 px-3">
                          <div className="flex items-center gap-2.5">
                            <DriverAvatar
                              variant="DRIVER"
                              name={d.name}
                              nationality={d.nationality}
                              primaryColor={tm?.livery.primaryColor ?? '#52525b'}
                              secondaryColor={tm?.livery.secondaryColor ?? '#18181b'}
                              accentColor={tm?.livery.accentColor ?? '#f97316'}
                              size="sm"
                            />
                            <div>
                              <div className="font-semibold text-white flex items-center gap-1.5">
                                {d.raceNumber != null && (
                                  <span className="text-[10px] font-mono-tabular px-1.5 py-0.5 rounded bg-zinc-900 border border-white/10 text-zinc-300">
                                    #{d.raceNumber}
                                  </span>
                                )}
                                <span>{d.name}</span>
                                {isProdigy && (
                                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/50 text-amber-300">
                                    Prodigio 5.0★
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-zinc-400">
                                {d.nationality} · {d.traits.join(', ')}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-2 px-3 font-mono-tabular text-zinc-300">{d.tierOrigin}</td>
                        <td className="py-2 px-3 text-zinc-300">{tm?.name ?? 'Svincolato'}</td>
                        <td className="py-2 px-3 text-center font-mono-tabular text-zinc-300">
                          {d.age}
                        </td>
                        <td className="py-2 px-3">
                          <div className="flex items-center gap-2">
                            <StarRating
                              rating={stars}
                              potentialRating={potStars}
                              obscured={!d.scouted}
                              size="xs"
                              showValue
                            />
                            {d.scouted && (
                              <span className="text-[10px] font-mono-tabular text-sky-300 font-semibold">
                                Pot. {potStars.toFixed(1)}★
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2 px-3 text-right font-mono-tabular font-bold text-white">
                          {d.scouted ? `${ovr}/20` : '? / 20'}
                        </td>
                        <td className="py-2 px-3 text-right font-mono-tabular text-emerald-400">
                          {d.scouted ? formatMoney(d.salaryPerRace) : 'Nascosto'}
                        </td>
                        <td
                          className="py-2 px-3 text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              onClick={() => setDetailDriverId(d.id)}
                              className="px-2 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-zinc-200 text-[11px] cursor-pointer"
                            >
                              Scheda
                            </button>
                            {!d.scouted && renderScoutStatusButton('DRIVER', d.id, true)}
                            <button
                              onClick={() => setHireDriverTarget(d)}
                              className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                            >
                              <UserPlus className="w-3 h-3" />
                              Ingaggia
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : (
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 bg-zinc-950 border-b border-white/10 text-zinc-400 z-10">
                  <tr>
                    <th className="py-2.5 px-3">Tecnico</th>
                    <th className="py-2.5 px-3">Ruolo</th>
                    <th className="py-2.5 px-3">Serie</th>
                    <th className="py-2.5 px-3">Stelle (5.0★)</th>
                    <th className="py-2.5 px-3 text-right">Prog. / Affid.</th>
                    <th className="py-2.5 px-3 text-right">Strat. / Assetto</th>
                    <th className="py-2.5 px-3 text-right">Ingaggio/GP</th>
                    <th className="py-2.5 px-3 text-right">Azioni</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {filteredStaff.map((s) => {
                    const tm = career.teams.find((t) => t.id === s.teamId);
                    const staffStars = getStaffStars(s);
                    return (
                      <tr key={s.id} className="hover:bg-white/5">
                        <td className="py-2 px-3">
                          <div className="flex items-center gap-2.5">
                            <DriverAvatar
                              variant="STAFF"
                              name={s.name}
                              nationality={s.nationality}
                              primaryColor={tm?.livery.primaryColor ?? '#52525b'}
                              secondaryColor={tm?.livery.secondaryColor ?? '#18181b'}
                              accentColor={tm?.livery.accentColor ?? '#f97316'}
                              size="sm"
                            />
                            <div>
                              <div className="font-semibold text-white">{s.name}</div>
                              <div className="text-[11px] text-zinc-400">
                                {s.nationality} · {s.trait}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-2 px-3 text-zinc-300">
                          {s.role === 'CHIEF_ENGINEER' ? 'Ingegnere Capo' : 'Ingegnere Pista'}
                        </td>
                        <td className="py-2 px-3 font-mono-tabular text-zinc-300">{s.tierOrigin}</td>
                        <td className="py-2 px-3">
                          <StarRating
                            rating={staffStars}
                            obscured={!s.scouted}
                            size="xs"
                            showValue
                          />
                        </td>
                        <td className="py-2 px-3 text-right font-mono-tabular text-white">
                          {s.scouted ? `${s.skillDesign} / ${s.skillReliability}` : '? / ?'}
                        </td>
                        <td className="py-2 px-3 text-right font-mono-tabular text-white">
                          {s.scouted ? `${s.skillStrategy} / ${s.skillSetup}` : '? / ?'}
                        </td>
                        <td className="py-2 px-3 text-right font-mono-tabular text-emerald-400">
                          {s.scouted ? formatMoney(s.salaryPerRace) : 'Nascosto'}
                        </td>
                        <td className="py-2 px-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {!s.scouted && renderScoutStatusButton('STAFF', s.id, true)}
                            <button
                              onClick={() => setHireStaffTarget(s)}
                              className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                            >
                              <UserPlus className="w-3 h-3" />
                              Ingaggia
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {/* Driver Detail Modal with 9 Official 1-20 Parameters */}
        {detailDriver && (() => {
          const tm = career.teams.find((t) => t.id === detailDriver.teamId);
          const ovr = getDriverOverall(detailDriver);
          const stars = getDriverStars(detailDriver);
          const potStars = getDriverPotentialStars(detailDriver);

          return (
            <div className="fixed inset-0 z-[60] bg-black/75 flex items-center justify-center p-4">
              <div className="w-full max-w-2xl bg-zinc-950 border border-white/15 rounded-2xl p-5 space-y-4">
                <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <DriverAvatar
                      variant="DRIVER"
                      name={detailDriver.name}
                      shortCode={detailDriver.shortName}
                      nationality={detailDriver.nationality}
                      primaryColor={tm?.livery.primaryColor ?? '#52525b'}
                      secondaryColor={tm?.livery.secondaryColor ?? '#18181b'}
                      accentColor={tm?.livery.accentColor ?? '#f97316'}
                      size="lg"
                    />
                    <div className="min-w-0">
                      <div className="text-[11px] text-orange-400 font-semibold">
                        {detailDriver.raceNumber != null ? `#${detailDriver.raceNumber} · ` : ''}
                        {detailDriver.tierOrigin} · {tm?.name ?? 'Svincolato'} · Età {detailDriver.age}
                      </div>
                      <h3 className="font-display text-2xl font-bold text-white truncate">
                        {detailDriver.name}
                      </h3>
                      <div className="flex items-center gap-3 mt-1 flex-wrap">
                        <StarRating
                          rating={stars}
                          potentialRating={potStars}
                          obscured={!detailDriver.scouted}
                          size="sm"
                          showValue
                        />
                        <span className="text-xs font-mono-tabular text-sky-300 font-semibold">
                          {detailDriver.scouted
                            ? `Attuale ${stars.toFixed(1)}★ · Potenziale ${potStars.toFixed(1)}★ · Media ${ovr}/20`
                            : 'Statistiche nascoste — avvia osservazione'}
                        </span>
                      </div>
                    </div>
                  </div>
                  <button
                    onClick={() => setDetailDriverId(null)}
                    className="text-zinc-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {/* 9 Official Parameters Grid */}
                <div className="grid grid-cols-3 gap-2.5">
                  {OFFICIAL_9_PARAMS.map((param) => {
                    const val = detailDriver.attributes[param.key];
                    return (
                      <div
                        key={param.key}
                        className="bg-zinc-900/80 border border-white/10 rounded-xl p-2.5 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-1 text-[11px]">
                          <span className="text-zinc-300 truncate">{param.label}</span>
                          <span className="font-mono-tabular font-bold text-white shrink-0">
                            {detailDriver.scouted ? `${val}/20` : '? / 20'}
                          </span>
                        </div>
                        <div className="w-full h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                          {detailDriver.scouted ? (
                            <div
                              className={`h-full rounded-full ${
                                val >= 16
                                  ? 'bg-emerald-500'
                                  : val >= 11
                                    ? 'bg-orange-500'
                                    : 'bg-amber-500'
                              }`}
                              style={{ width: `${(val / 20) * 100}%` }}
                            />
                          ) : (
                            <div className="h-full w-full bg-zinc-800" />
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="flex items-center justify-between gap-3 pt-2 border-t border-white/10">
                  <div className="text-xs text-zinc-400">
                    Ingaggio stimato:{' '}
                    <strong className="font-mono-tabular text-emerald-400">
                      {detailDriver.scouted ? `${formatMoney(detailDriver.salaryPerRace)}/GP` : 'Nascosto'}
                    </strong>
                    <span className="mx-2 text-zinc-600">·</span>
                    Tratti: <span className="text-zinc-200">{detailDriver.traits.join(', ')}</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {!detailDriver.scouted && renderScoutStatusButton('DRIVER', detailDriver.id)}
                    <button
                      onClick={() => {
                        setHireDriverTarget(detailDriver);
                        setDetailDriverId(null);
                      }}
                      className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      Ingaggia
                    </button>
                  </div>
                </div>
              </div>
            </div>
          );
        })()}

        {/* Hire Driver Modal */}
        {hireDriverTarget && (
          <div className="fixed inset-0 z-[60] bg-black/75 flex items-center justify-center p-4">
            <div className="w-full max-w-md bg-zinc-950 border border-white/15 rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-2xl font-bold text-white">
                  Ingaggia {hireDriverTarget.name}
                </h3>
                <button
                  onClick={() => setHireDriverTarget(null)}
                  className="text-zinc-400 hover:text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-2 text-xs">
                <div className="text-zinc-300">Sostituisci in squadra:</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    { slot: 1 as const, label: `Tit. 1 (${starter1?.shortName})` },
                    { slot: 2 as const, label: `Tit. 2 (${starter2?.shortName})` },
                    { slot: 3 as const, label: `Riserva (${reserve?.shortName ?? 'Vuoto'})` },
                  ].map((opt) => (
                    <button
                      key={opt.slot}
                      onClick={() => setReplaceSlot(opt.slot)}
                      className={`p-2 rounded-lg font-medium border cursor-pointer ${
                        replaceSlot === opt.slot
                          ? 'bg-rose-600 border-rose-500 text-white'
                          : 'bg-zinc-900 border-white/10 text-zinc-300'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <div className="bg-zinc-900 p-3 rounded-xl border border-white/10 space-y-1 font-mono-tabular mt-2">
                  <div className="flex justify-between">
                    <span className="text-zinc-400">Stipendio richiesto</span>
                    <span className="text-white">{formatMoney(hireDriverTarget.salaryPerRace)}/GP</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-400">Clausola rescissione</span>
                    <span className="text-amber-300">
                      {formatMoney(hireDriverTarget.teamId ? hireDriverTarget.salaryPerRace * 2 : 120000)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  onClick={() => setHireDriverTarget(null)}
                  className="px-4 py-2 rounded-lg bg-zinc-800 text-zinc-300 text-xs cursor-pointer"
                >
                  Annulla
                </button>
                <button
                  disabled={
                    playerTeam.budget <
                    (hireDriverTarget.teamId ? hireDriverTarget.salaryPerRace * 2 : 120000)
                  }
                  onClick={() => {
                    const buyout = hireDriverTarget.teamId
                      ? hireDriverTarget.salaryPerRace * 2
                      : 120000;
                    onHireDriver(
                      hireDriverTarget.id,
                      replaceSlot,
                      hireDriverTarget.salaryPerRace,
                      12,
                      buyout
                    );
                    setHireDriverTarget(null);
                  }}
                  className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:bg-zinc-800 text-white text-xs font-semibold cursor-pointer"
                >
                  Conferma Ingaggio
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Hire Staff Modal */}
        {hireStaffTarget && (
          <div className="fixed inset-0 z-[60] bg-black/75 flex items-center justify-center p-4">
            <div className="w-full max-w-md bg-zinc-950 border border-white/15 rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-2xl font-bold text-white">
                  Ingaggia {hireStaffTarget.name}
                </h3>
                <button
                  onClick={() => setHireStaffTarget(null)}
                  className="text-zinc-400 hover:text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <p className="text-xs text-zinc-300">
                Ruolo: {hireStaffTarget.role === 'CHIEF_ENGINEER' ? 'Ingegnere Capo' : 'Ingegnere di Pista'} · Stipendio {formatMoney(hireStaffTarget.salaryPerRace)}/GP · Costo ingaggio {formatMoney(hireStaffTarget.salaryPerRace * 2)}
              </p>

              <div className="space-y-1.5">
                {playerStaff
                  .filter((s) => s.role === hireStaffTarget.role)
                  .map((existing) => (
                    <button
                      key={existing.id}
                      disabled={playerTeam.budget < hireStaffTarget.salaryPerRace * 2}
                      onClick={() => {
                        onHireStaff(
                          hireStaffTarget.id,
                          existing.id,
                          hireStaffTarget.salaryPerRace,
                          12,
                          hireStaffTarget.salaryPerRace * 2
                        );
                        setHireStaffTarget(null);
                      }}
                      className="w-full p-2.5 rounded-xl bg-zinc-900 hover:bg-rose-600/20 border border-white/10 hover:border-rose-500 text-left text-xs flex justify-between items-center cursor-pointer"
                    >
                      <span>Sostituisci: {existing.name}</span>
                      <span className="text-rose-400 font-semibold">Firma</span>
                    </button>
                  ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </FullscreenSectionShell>
  );
}
