/**
 * saveSlots.ts — Sistema di salvataggi multi-slot di Apex Principal.
 *
 * Sostituisce il vecchio salvataggio unico su localStorage
 * (`apex_principal_career_v1`, che con carriere grandi va in quota)
 * con slot separati su IndexedDB + compressione gzip.
 *
 * Design:
 * - IndexedDB `apex_principal_slots_v1`, store `slotMeta` (solo metadati,
 *   leggeri: si leggono per il menu senza caricare le carriere),
 *   store `slotData` (il JSON della carriera, gzip via CompressionStream),
 *   store `meta` (ultimo slot giocato, flag di migrazione).
 * - Fallback: se IndexedDB o CompressionStream non sono disponibili,
 *   stesso API ma con backend localStorage (chiavi
 *   `apex_principal_slot_<id>`, JSON non compresso). Il gioco resta
 *   utilizzabile anche su browser vecchi.
 * - La cache spline / pit / bordi (trackSplineExtractor,
 *   trackPitGeometry, trackEdgeGeometry, customPitConfigs) NON è un
 *   salvataggio carriera e NON viene toccata da questo modulo.
 * - Il database editor (CUSTOM_DB_KEY in careerEngine) NON è una
 *   carriera e NON viene migrato.
 * - Le sessioni "Weekend Singolo" NON passano mai da qui: questo modulo
 *   salva solo carriere, e solo quando App glielo chiede con uno slot.
 * - Il file fisico `motorsport_slots.json` NON viene scritto in
 *   automatico nella cartella Documenti di Android: l'APK del progetto
 *   è una WebView semplice (workflow build-apk.yml, nessuno Capacitor,
 *   nessun bridge JS nativo), quindi dal codice web non esiste un API
 *   per scrivere in Documenti. L'unico percorso onesto è l'esportazione
 *   manuale (download) offerta da `exportSlotsBackup()`.
 */

// CompressionStream / DecompressionStream sono standard nei browser moderni,
// ma potrebbero mancare nelle librerie di tipi TS in uso: dichiarazione
// locale (solo tipi, cancellata in compilazione; a runtime si usa il
// globale e la presenza viene verificata con `typeof`).
declare const CompressionStream: new (
  format: 'gzip',
) => TransformStream<Uint8Array, Uint8Array>;
declare const DecompressionStream: new (
  format: 'gzip',
) => TransformStream<Uint8Array, Uint8Array>;

import { CareerState } from '../types/game';
import {
  STORAGE_KEY as LEGACY_CAREER_KEY,
  getPlayerTeam,
  migrateCareerToRealF1,
} from './careerEngine';

// ---------------------------------------------------------------------------
// Tipi
// ---------------------------------------------------------------------------

export interface SlotMeta {
  id: number;
  teamName: string;
  teamTier: string;
  managerName: string;
  driverName: string;
  season: number;
  /** Round attuale (1-based, come mostrato nel menu). */
  round: number;
  updatedAt: number;
  /** Dimensione dei dati salvati in byte (compressi, se compresso). */
  sizeBytes: number;
  compressed: boolean;
  backend: 'indexeddb' | 'localstorage';
}

export interface MigrationResult {
  migrated: boolean;
  /** 'already-done' | 'no-legacy-save' | 'migrated-to-slot' | 'slot-occupied' | 'indexeddb-unavailable' | 'invalid-legacy-save' */
  reason: string;
  slotId?: number;
}

// ---------------------------------------------------------------------------
// Costanti
// ---------------------------------------------------------------------------

const DB_NAME = 'apex_principal_slots_v1';
const DB_VERSION = 1;
const STORE_META = 'slotMeta';
const STORE_DATA = 'slotData';
const STORE_FLAGS = 'meta';

const FLAG_MIGRATED = 'legacy_migrated_v1';
const FLAG_LAST_PLAYED = 'last_played_slot_id';
const LS_SLOT_PREFIX = 'apex_principal_slot_';
const LS_MIGRATED_KEY = 'apex_principal_slots_migrated_v1';
const LS_LAST_PLAYED_KEY = 'apex_principal_slots_last_played';
const MAX_SLOTS_SHOWN = 3;

// ---------------------------------------------------------------------------
// Rilevamento capacità
// ---------------------------------------------------------------------------

export function isIndexedDBAvailable(): boolean {
  try {
    return typeof indexedDB !== 'undefined' && indexedDB !== null;
  } catch {
    return false;
  }
}

function isCompressionAvailable(): boolean {
  try {
    return typeof CompressionStream !== 'undefined' && typeof DecompressionStream !== 'undefined';
  } catch {
    return false;
  }
}

/** Backend effettivo per questa sessione (deciso una sola volta). */
export function getSaveBackend(): 'indexeddb' | 'localstorage' {
  return isIndexedDBAvailable() ? 'indexeddb' : 'localstorage';
}

// ---------------------------------------------------------------------------
// Persistenza dello storage (da chiamare all'avvio, in silenzio)
// ---------------------------------------------------------------------------

export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (typeof navigator === 'undefined' || !navigator.storage?.persist) return false;
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Compressione gzip (con fallback a testo in chiaro)
// ---------------------------------------------------------------------------

async function gzipText(text: string): Promise<{ blob: Blob; compressed: boolean }> {
  if (!isCompressionAvailable()) {
    return { blob: new Blob([text], { type: 'application/json' }), compressed: false };
  }
  const stream = new Blob([text], { type: 'application/json' })
    .stream()
    .pipeThrough(new CompressionStream('gzip'));
  return { blob: await new Response(stream).blob(), compressed: true };
}

async function gunzipBlob(blob: Blob, compressed: boolean): Promise<string> {
  if (!compressed) return blob.text();
  if (!isCompressionAvailable()) {
    throw new Error('DecompressionStream non supportato in questo browser.');
  }
  const stream = blob.stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).text();
}

// ---------------------------------------------------------------------------
// IndexedDB: apertura e helper
// ---------------------------------------------------------------------------

function openSlotsDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_DATA)) {
        db.createObjectStore(STORE_DATA, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_FLAGS)) {
        db.createObjectStore(STORE_FLAGS, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Impossibile aprire IndexedDB.'));
  });
}

function idbRequest<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Errore IndexedDB.'));
  });
}

async function idbTx<T>(
  storeNames: string[],
  mode: IDBTransactionMode,
  fn: (stores: Record<string, IDBObjectStore>) => Promise<T>,
): Promise<T> {
  const db = await openSlotsDB();
  try {
    const tx = db.transaction(storeNames, mode);
    const stores: Record<string, IDBObjectStore> = {};
    for (const name of storeNames) stores[name] = tx.objectStore(name);
    const result = await fn(stores);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Transazione IndexedDB fallita.'));
      tx.onabort = () => reject(tx.error ?? new Error('Transazione IndexedDB annullata.'));
    });
    return result;
  } finally {
    db.close();
  }
}

// ---------------------------------------------------------------------------
// Metadati slot
// ---------------------------------------------------------------------------

export function buildSlotMeta(state: CareerState, id: number): Omit<SlotMeta, 'sizeBytes' | 'compressed' | 'backend'> {
  const team = getPlayerTeam(state);
  const starter =
    state.drivers.find((d) => d.teamId === state.playerTeamId && d.role === 'STARTER_1') ??
    state.drivers.find((d) => d.teamId === state.playerTeamId) ??
    null;
  return {
    id,
    teamName: team.name,
    teamTier: team.tier,
    managerName: state.managerName || 'Team Principal',
    driverName: starter ? starter.name : '—',
    season: state.season,
    round: state.currentRoundIndex + 1,
    updatedAt: Date.now(),
  };
}

export function formatSlotSize(bytes: number): string {
  if (bytes >= 1_000_000) return `${(bytes / 1_000_000).toFixed(1)} MB`;
  if (bytes >= 1_000) return `${Math.round(bytes / 1_000)} KB`;
  return `${bytes} B`;
}

export function formatSlotDate(ts: number): string {
  try {
    return new Date(ts).toLocaleString('it-IT', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

// ---------------------------------------------------------------------------
// Lettura slot (solo metadati: leggera, per il menu)
// ---------------------------------------------------------------------------

export async function listSlots(): Promise<SlotMeta[]> {
  if (getSaveBackend() === 'localstorage') {
    const out: SlotMeta[] = [];
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key || !key.startsWith(LS_SLOT_PREFIX)) continue;
        const raw = localStorage.getItem(key);
        if (!raw) continue;
        const parsed = JSON.parse(raw) as { meta: SlotMeta };
        if (parsed?.meta) out.push(parsed.meta);
      }
    } catch {
      return [];
    }
    return out.sort((a, b) => a.id - b.id);
  }
  const metas = await idbTx([STORE_META], 'readonly', async ({ slotMeta }) =>
    idbRequest<SlotMeta[]>(slotMeta.getAll()),
  );
  return (metas ?? []).sort((a, b) => a.id - b.id);
}

export async function getSlotMeta(id: number): Promise<SlotMeta | null> {
  const all = await listSlots();
  return all.find((s) => s.id === id) ?? null;
}

export async function getLastPlayedSlot(): Promise<SlotMeta | null> {
  const id = await getLastPlayedSlotId();
  if (id === null) return null;
  return getSlotMeta(id);
}

export async function getLastPlayedSlotId(): Promise<number | null> {
  if (getSaveBackend() === 'localstorage') {
    try {
      const raw = localStorage.getItem(LS_LAST_PLAYED_KEY);
      const n = raw === null ? NaN : Number(raw);
      return Number.isFinite(n) ? n : null;
    } catch {
      return null;
    }
  }
  const row = await idbTx([STORE_FLAGS], 'readonly', async ({ meta }) =>
    idbRequest<{ key: string; value: number } | undefined>(meta.get(FLAG_LAST_PLAYED)),
  );
  return typeof row?.value === 'number' ? row.value : null;
}

async function setLastPlayedSlotId(id: number): Promise<void> {
  if (getSaveBackend() === 'localstorage') {
    try {
      localStorage.setItem(LS_LAST_PLAYED_KEY, String(id));
    } catch {
      /* spazio esaurito: l'ultimo slot giocato resta sconosciuto, non è fatale */
    }
    return;
  }
  await idbTx([STORE_FLAGS], 'readwrite', async ({ meta }) => {
    await idbRequest(meta.put({ key: FLAG_LAST_PLAYED, value: id }));
  });
}

async function clearLastPlayedSlotIdIf(id: number): Promise<void> {
  const current = await getLastPlayedSlotId();
  if (current !== id) return;
  if (getSaveBackend() === 'localstorage') {
    try {
      localStorage.removeItem(LS_LAST_PLAYED_KEY);
    } catch {
      /* ignora */
    }
    return;
  }
  await idbTx([STORE_FLAGS], 'readwrite', async ({ meta }) => {
    await idbRequest(meta.delete(FLAG_LAST_PLAYED));
  });
}

/** Prossimo id libero (max esistente + 1, altrimenti 1). */
export async function createSlotId(): Promise<number> {
  const slots = await listSlots();
  return slots.length === 0 ? 1 : Math.max(...slots.map((s) => s.id)) + 1;
}

/** Id da suggerire nel menu per i primi slot (1, 2, 3, poi "nuovo"). */
export function suggestedSlotIds(slots: SlotMeta[]): number[] {
  const ids = slots.map((s) => s.id);
  const out: number[] = [];
  for (let i = 1; i <= MAX_SLOTS_SHOWN; i++) out.push(i);
  if (!ids.includes(Math.max(...ids, MAX_SLOTS_SHOWN) + 1)) {
    out.push(Math.max(...ids, MAX_SLOTS_SHOWN) + 1);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Scrittura / lettura di uno slot
// ---------------------------------------------------------------------------

export async function saveSlot(slotId: number, state: CareerState): Promise<SlotMeta> {
  const json = JSON.stringify(state);
  const backend = getSaveBackend();
  const base = buildSlotMeta(state, slotId);

  if (backend === 'localstorage') {
    const meta: SlotMeta = { ...base, sizeBytes: json.length, compressed: false, backend };
    try {
      localStorage.setItem(LS_SLOT_PREFIX + slotId, JSON.stringify({ meta, career: state }));
    } catch (e) {
      throw new Error(
        'Salvataggio localStorage fallito (spazio esaurito). Passa a un browser con IndexedDB.',
      );
    }
    await setLastPlayedSlotId(slotId);
    return meta;
  }

  const { blob, compressed } = await gzipText(json);
  const meta: SlotMeta = { ...base, sizeBytes: blob.size, compressed, backend };
  await idbTx([STORE_META, STORE_DATA], 'readwrite', async ({ slotMeta, slotData }) => {
    await idbRequest(slotMeta.put(meta));
    await idbRequest(slotData.put({ id: slotId, data: blob, compressed }));
  });
  await setLastPlayedSlotId(slotId);
  return meta;
}

export async function loadSlot(slotId: number): Promise<CareerState | null> {
  const backend = getSaveBackend();

  if (backend === 'localstorage') {
    try {
      const raw = localStorage.getItem(LS_SLOT_PREFIX + slotId);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as { career: CareerState };
      if (!parsed?.career?.playerTeamId || !Array.isArray(parsed.career.teams)) return null;
      return migrateCareerToRealF1(parsed.career);
    } catch {
      return null;
    }
  }

  const row = await idbTx([STORE_DATA], 'readonly', async ({ slotData }) =>
    idbRequest<{ id: number; data: Blob; compressed: boolean } | undefined>(slotData.get(slotId)),
  );
  if (!row) return null;
  try {
    const text = await gunzipBlob(row.data, row.compressed);
    const parsed = JSON.parse(text) as CareerState;
    if (!parsed?.playerTeamId || !Array.isArray(parsed.teams)) return null;
    return migrateCareerToRealF1(parsed);
  } catch {
    return null;
  }
}

export async function deleteSlot(slotId: number): Promise<void> {
  if (getSaveBackend() === 'localstorage') {
    try {
      localStorage.removeItem(LS_SLOT_PREFIX + slotId);
    } catch {
      /* ignora */
    }
    await clearLastPlayedSlotIdIf(slotId);
    return;
  }
  await idbTx([STORE_META, STORE_DATA], 'readwrite', async ({ slotMeta, slotData }) => {
    await idbRequest(slotMeta.delete(slotId));
    await idbRequest(slotData.delete(slotId));
  });
  await clearLastPlayedSlotIdIf(slotId);
}

// ---------------------------------------------------------------------------
// Migrazione del vecchio salvataggio unico (localStorage -> Slot 1)
// ---------------------------------------------------------------------------

let migrationPromise: Promise<MigrationResult> | null = null;

async function isMigrationDone(): Promise<boolean> {
  if (getSaveBackend() === 'localstorage') {
    try {
      return localStorage.getItem(LS_MIGRATED_KEY) === '1';
    } catch {
      return false;
    }
  }
  const row = await idbTx([STORE_FLAGS], 'readonly', async ({ meta }) =>
    idbRequest<{ key: string; value: boolean } | undefined>(meta.get(FLAG_MIGRATED)),
  );
  return row?.value === true;
}

async function markMigrationDone(): Promise<void> {
  if (getSaveBackend() === 'localstorage') {
    try {
      localStorage.setItem(LS_MIGRATED_KEY, '1');
    } catch {
      /* ignora */
    }
    return;
  }
  await idbTx([STORE_FLAGS], 'readwrite', async ({ meta }) => {
    await idbRequest(meta.put({ key: FLAG_MIGRATED, value: true }));
  });
}

function readLegacyCareerRaw(): string | null {
  try {
    return localStorage.getItem(LEGACY_CAREER_KEY);
  } catch {
    return null;
  }
}

async function runMigration(): Promise<MigrationResult> {
  if (await isMigrationDone()) return { migrated: false, reason: 'already-done' };
  if (typeof localStorage === 'undefined') {
    return { migrated: false, reason: 'indexeddb-unavailable' };
  }
  // NOTA: anche quando il backend è localStorage (niente IndexedDB), la
  // migrazione serve comunque: sposta la vecchia chiave unica
  // `apex_principal_career_v1` nello Slot 1 (`apex_principal_slot_1`),
  // così la carriera resta visibile nel menu slot.

  const raw = readLegacyCareerRaw();
  if (!raw) {
    await markMigrationDone();
    return { migrated: false, reason: 'no-legacy-save' };
  }

  let parsed: CareerState;
  try {
    parsed = JSON.parse(raw) as CareerState;
  } catch {
    await markMigrationDone();
    return { migrated: false, reason: 'invalid-legacy-save' };
  }
  if (!parsed?.playerTeamId || !Array.isArray(parsed.teams)) {
    await markMigrationDone();
    return { migrated: false, reason: 'invalid-legacy-save' };
  }

  const migratedState = migrateCareerToRealF1(parsed);
  const existing = await listSlots();
  // Slot 1 se libero, altrimenti il primo libero: MAI sovrascrivere uno slot esistente.
  let targetId = 1;
  while (existing.some((s) => s.id === targetId)) targetId += 1;

  await saveSlot(targetId, migratedState);

  // Verifica di lettura prima di chiudere la migrazione: se la rilettura
  // non torna, il flag resta spento e al prossimo avvio si riprova.
  const check = await loadSlot(targetId);
  if (!check || check.playerTeamId !== migratedState.playerTeamId || check.season !== migratedState.season) {
    return { migrated: false, reason: 'slot-occupied' };
  }
  await markMigrationDone();
  // NOTA: la chiave legacy NON viene cancellata: resta come backup. L'utente
  // può cancellarla dal browser quando vuole; il gioco non la legge più
  // una volta che la migrazione è completata.
  return { migrated: true, reason: 'migrated-to-slot', slotId: targetId };
}

/**
 * Migra una sola volta il vecchio salvataggio localStorage nello Slot 1
 * (o nel primo slot libero). Idempotente e condivisa tra chiamanti
 * concorrenti (main.tsx e App.tsx): la stessa promise viene riusata.
 */
export function migrateLegacySaveToSlot1(): Promise<MigrationResult> {
  if (!migrationPromise) migrationPromise = runMigration().catch((e) => {
    migrationPromise = null;
    throw e;
  });
  return migrationPromise;
}

/** Pronto per il menu: migrazione (una sola volta) + flag di prontezza. */
export async function ensureSlotsReady(): Promise<MigrationResult> {
  try {
    return await migrateLegacySaveToSlot1();
  } catch {
    return { migrated: false, reason: 'indexeddb-unavailable' };
  }
}

// ---------------------------------------------------------------------------
// Auto-save silenzioso (debounce + scritture in serie per slot)
// ---------------------------------------------------------------------------

const autosaveTimers = new Map<number, ReturnType<typeof setTimeout>>();
const autosaveChains = new Map<number, Promise<void>>();

/**
 * Accoda un salvataggio silenzioso dello slot attivo: attende 500 ms di
 * quiete (così dieci setCareer di fila diventano una sola scrittura) e
 * poi scrive in serie, senza mai sovrapporre due scritture sullo stesso
 * slot. Gli errori sono inghiottiti: un auto-save fallito non deve mai
 * bloccare il gioco (la carriera resta in memoria).
 */
export function queueSaveSlot(slotId: number, state: CareerState): void {
  const prevTimer = autosaveTimers.get(slotId);
  if (prevTimer) clearTimeout(prevTimer);
  autosaveTimers.set(
    slotId,
    setTimeout(() => {
      autosaveTimers.delete(slotId);
      const prev = autosaveChains.get(slotId) ?? Promise.resolve();
      const next = prev
        .then(() => saveSlot(slotId, state))
        .then(() => undefined)
        .catch(() => undefined);
      autosaveChains.set(slotId, next);
    }, 500),
  );
}

// ---------------------------------------------------------------------------
// Export / backup manuale (motorsport_slots.json)
// ---------------------------------------------------------------------------

/**
 * Esporta tutti gli slot in un file `motorsport_slots.json` (metadati +
 * carriere in chiaro, così il file è leggibile e reimportabile anche a
 * mano). Va chiamato solo da un gesto dell'utente (click su "Esporta"):
 * su desktop usa il File System Access API se disponibile, altrimenti
 * un download classico. Sull'APK Android (WebView semplice, nessun
 * Capacitor e nessun bridge nativo) il download finisce nella cartella
 * Download del telefono, NON in Documenti: scrivere in Documenti dal
 * codice web non è possibile con l'architettura attuale dell'app.
 */
export async function exportSlotsBackup(): Promise<{ exported: number; fileName: string }> {
  const slots = await listSlots();
  const out: Array<{ meta: SlotMeta; career: CareerState | null }> = [];
  for (const slot of slots) {
    out.push({ meta: slot, career: await loadSlot(slot.id) });
  }
  const payload = JSON.stringify(
    { app: 'Apex Principal', format: 'motorsport_slots', version: 1, exportedAt: new Date().toISOString(), slots: out },
    null,
    2,
  );
  const fileName = 'motorsport_slots.json';
  const blob = new Blob([payload], { type: 'application/json' });

  const w = window as unknown as {
    showSaveFilePicker?: (opts: {
      suggestedName: string;
      types: Array<{ description: string; accept: Record<string, string[]> }>;
    }) => Promise<{ createWritable: () => Promise<{ write: (b: Blob) => Promise<void>; close: () => Promise<void> }> }>;
  };
  if (typeof w.showSaveFilePicker === 'function') {
    try {
      const handle = await w.showSaveFilePicker({
        suggestedName: fileName,
        types: [{ description: 'Backup salvataggi Motorsport', accept: { 'application/json': ['.json'] } }],
      });
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      return { exported: out.length, fileName };
    } catch {
      // L'utente ha annullato il selettore, oppure non supportato: ripiega sul download.
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return { exported: out.length, fileName };
}
