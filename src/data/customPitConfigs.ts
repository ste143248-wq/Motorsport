import { GLB_TRACK_ORDER, GLB_TRACKS, GlbTrackKey } from './glbTracks';

export const CUSTOM_PIT_CONFIGS_STORAGE_KEY = 'apex_custom_pit_configs';

export interface TrackPitConfig {
  /** +1 = Destra rispetto al senso di marcia, -1 = Sinistra */
  pitSide: 1 | -1;
  /** Distanza laterale dal centro pista alla fila box davanti ai garage (2.0..25.0) */
  pitLateralDist: number;
  /** Posizione longitudinale centrale sulla spline ruotata (0.0..1.0) */
  pitCenterU: number;
  /** Lunghezza longitudinale della fila 10 garage (0.02..0.25) */
  pitLengthU: number;
  /** Lunghezza dei raccordi ingresso verde e uscita rossa (0.01..0.10) */
  rampLengthU: number;
}

export const DEFAULT_PIT_CONFIG_FALLBACK: TrackPitConfig = {
  pitSide: 1,
  pitLateralDist: 8.4,
  pitCenterU: 0.0,
  pitLengthU: 0.08,
  rampLengthU: 0.03,
};

/**
 * Configurazioni definitive esportate dall'Editor Box 3D.
 * Usa "Copia Codice Definitivo" nell'editor e sostituisci questo file prima di rimuovere l'editor.
 */
export const DEFAULT_TRACK_PIT_CONFIGS: Partial<Record<GlbTrackKey, TrackPitConfig>> = {};

export function wrapU(u: number): number {
  return ((u % 1) + 1) % 1;
}

export function signedDeltaU(u: number, refU: number): number {
  let d = wrapU(u) - wrapU(refU);
  if (d > 0.5) d -= 1;
  if (d < -0.5) d += 1;
  return d;
}

export function sanitizePitConfig(raw: Partial<TrackPitConfig> | null | undefined): TrackPitConfig {
  const num = (v: unknown, fallback: number, min: number, max: number) => {
    const n = typeof v === 'number' && Number.isFinite(v) ? v : fallback;
    return Math.min(max, Math.max(min, n));
  };
  const side: 1 | -1 = raw?.pitSide === -1 ? -1 : 1;
  return {
    pitSide: side,
    pitLateralDist: Number(num(raw?.pitLateralDist, DEFAULT_PIT_CONFIG_FALLBACK.pitLateralDist, 2.0, 25.0).toFixed(2)),
    pitCenterU: Number(wrapU(num(raw?.pitCenterU, DEFAULT_PIT_CONFIG_FALLBACK.pitCenterU, 0.0, 1.0)).toFixed(4)),
    pitLengthU: Number(num(raw?.pitLengthU, DEFAULT_PIT_CONFIG_FALLBACK.pitLengthU, 0.02, 0.25).toFixed(4)),
    rampLengthU: Number(num(raw?.rampLengthU, DEFAULT_PIT_CONFIG_FALLBACK.rampLengthU, 0.01, 0.1).toFixed(4)),
  };
}

export function loadCustomPitConfigs(): Partial<Record<GlbTrackKey, TrackPitConfig>> {
  const merged: Partial<Record<GlbTrackKey, TrackPitConfig>> = { ...DEFAULT_TRACK_PIT_CONFIGS };
  if (typeof window === 'undefined') return merged;
  try {
    const raw = window.localStorage.getItem(CUSTOM_PIT_CONFIGS_STORAGE_KEY);
    if (!raw) return merged;
    const parsed = JSON.parse(raw) as Record<string, Partial<TrackPitConfig>>;
    if (!parsed || typeof parsed !== 'object') return merged;
    for (const key of GLB_TRACK_ORDER) {
      if (parsed[key] && typeof parsed[key] === 'object') {
        merged[key] = sanitizePitConfig(parsed[key]);
      }
    }
  } catch {
    // ignore storage parse/quota issues
  }
  return merged;
}

export function saveCustomPitConfig(
  trackKey: GlbTrackKey,
  config: TrackPitConfig
): Partial<Record<GlbTrackKey, TrackPitConfig>> {
  const clean = sanitizePitConfig(config);
  const current = loadCustomPitConfigs();
  const next: Partial<Record<GlbTrackKey, TrackPitConfig>> = {
    ...current,
    [trackKey]: clean,
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(CUSTOM_PIT_CONFIGS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  }
  return next;
}

export function getPitConfigForTrack(trackKey?: GlbTrackKey | null): TrackPitConfig | null {
  if (!trackKey) return null;
  const all = loadCustomPitConfigs();
  return all[trackKey] ?? null;
}

export function generateCustomPitConfigsTs(
  configs: Partial<Record<GlbTrackKey, TrackPitConfig>>
): string {
  const entries = GLB_TRACK_ORDER.filter((key) => Boolean(configs[key])).map((key) => {
    const cfg = sanitizePitConfig(configs[key]);
    const label = GLB_TRACKS[key].label;
    return [
      `  // ${label}`,
      `  ${key}: {`,
      `    pitSide: ${cfg.pitSide},`,
      `    pitLateralDist: ${cfg.pitLateralDist},`,
      `    pitCenterU: ${cfg.pitCenterU},`,
      `    pitLengthU: ${cfg.pitLengthU},`,
      `    rampLengthU: ${cfg.rampLengthU},`,
      `  },`,
    ].join('\n');
  });

  const body = entries.length > 0 ? `\n${entries.join('\n')}\n` : '';

  return `import { GLB_TRACK_ORDER, GLB_TRACKS, GlbTrackKey } from './glbTracks';

export const CUSTOM_PIT_CONFIGS_STORAGE_KEY = '${CUSTOM_PIT_CONFIGS_STORAGE_KEY}';

export interface TrackPitConfig {
  /** +1 = Destra rispetto al senso di marcia, -1 = Sinistra */
  pitSide: 1 | -1;
  /** Distanza laterale dal centro pista alla fila box davanti ai garage (2.0..25.0) */
  pitLateralDist: number;
  /** Posizione longitudinale centrale sulla spline ruotata (0.0..1.0) */
  pitCenterU: number;
  /** Lunghezza longitudinale della fila 10 garage (0.02..0.25) */
  pitLengthU: number;
  /** Lunghezza dei raccordi ingresso verde e uscita rossa (0.01..0.10) */
  rampLengthU: number;
}

export const DEFAULT_PIT_CONFIG_FALLBACK: TrackPitConfig = {
  pitSide: 1,
  pitLateralDist: 8.4,
  pitCenterU: 0.0,
  pitLengthU: 0.08,
  rampLengthU: 0.03,
};

export const DEFAULT_TRACK_PIT_CONFIGS: Partial<Record<GlbTrackKey, TrackPitConfig>> = {${body}};

export function wrapU(u: number): number {
  return ((u % 1) + 1) % 1;
}

export function signedDeltaU(u: number, refU: number): number {
  let d = wrapU(u) - wrapU(refU);
  if (d > 0.5) d -= 1;
  if (d < -0.5) d += 1;
  return d;
}

export function sanitizePitConfig(raw: Partial<TrackPitConfig> | null | undefined): TrackPitConfig {
  const num = (v: unknown, fallback: number, min: number, max: number) => {
    const n = typeof v === 'number' && Number.isFinite(v) ? v : fallback;
    return Math.min(max, Math.max(min, n));
  };
  const side: 1 | -1 = raw?.pitSide === -1 ? -1 : 1;
  return {
    pitSide: side,
    pitLateralDist: Number(num(raw?.pitLateralDist, DEFAULT_PIT_CONFIG_FALLBACK.pitLateralDist, 2.0, 25.0).toFixed(2)),
    pitCenterU: Number(wrapU(num(raw?.pitCenterU, DEFAULT_PIT_CONFIG_FALLBACK.pitCenterU, 0.0, 1.0)).toFixed(4)),
    pitLengthU: Number(num(raw?.pitLengthU, DEFAULT_PIT_CONFIG_FALLBACK.pitLengthU, 0.02, 0.25).toFixed(4)),
    rampLengthU: Number(num(raw?.rampLengthU, DEFAULT_PIT_CONFIG_FALLBACK.rampLengthU, 0.01, 0.1).toFixed(4)),
  };
}

export function loadCustomPitConfigs(): Partial<Record<GlbTrackKey, TrackPitConfig>> {
  const merged: Partial<Record<GlbTrackKey, TrackPitConfig>> = { ...DEFAULT_TRACK_PIT_CONFIGS };
  if (typeof window === 'undefined') return merged;
  try {
    const raw = window.localStorage.getItem(CUSTOM_PIT_CONFIGS_STORAGE_KEY);
    if (!raw) return merged;
    const parsed = JSON.parse(raw) as Record<string, Partial<TrackPitConfig>>;
    if (!parsed || typeof parsed !== 'object') return merged;
    for (const key of GLB_TRACK_ORDER) {
      if (parsed[key] && typeof parsed[key] === 'object') {
        merged[key] = sanitizePitConfig(parsed[key]);
      }
    }
  } catch {
    // ignore storage parse/quota issues
  }
  return merged;
}

export function saveCustomPitConfig(
  trackKey: GlbTrackKey,
  config: TrackPitConfig
): Partial<Record<GlbTrackKey, TrackPitConfig>> {
  const clean = sanitizePitConfig(config);
  const current = loadCustomPitConfigs();
  const next: Partial<Record<GlbTrackKey, TrackPitConfig>> = {
    ...current,
    [trackKey]: clean,
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(CUSTOM_PIT_CONFIGS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  }
  return next;
}

export function getPitConfigForTrack(trackKey?: GlbTrackKey | null): TrackPitConfig | null {
  if (!trackKey) return null;
  const all = loadCustomPitConfigs();
  return all[trackKey] ?? null;
}

export function generateCustomPitConfigsTs(
  configs: Partial<Record<GlbTrackKey, TrackPitConfig>>
): string {
  const entries = GLB_TRACK_ORDER.filter((key) => Boolean(configs[key])).map((key) => {
    const cfg = sanitizePitConfig(configs[key]);
    const label = GLB_TRACKS[key].label;
    return [
      \`  // \${label}\`,
      \`  \${key}: {\`,
      \`    pitSide: \${cfg.pitSide},\`,
      \`    pitLateralDist: \${cfg.pitLateralDist},\`,
      \`    pitCenterU: \${cfg.pitCenterU},\`,
      \`    pitLengthU: \${cfg.pitLengthU},\`,
      \`    rampLengthU: \${cfg.rampLengthU},\`,
      \`  },\`,
    ].join('\\n');
  });
  return \`export const DEFAULT_TRACK_PIT_CONFIGS = {\n\${entries.join('\\n')}\n};\`;
}
`;
}
