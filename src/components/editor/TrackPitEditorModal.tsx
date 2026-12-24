import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Crosshair,
  Loader2,
  Pencil,
  Play,
  Save,
  Square,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  DEFAULT_PIT_CONFIG_FALLBACK,
  DEFAULT_TRACK_PIT_CONFIGS,
  generateCustomPitConfigsTs,
  loadCustomPitConfigs,
  saveCustomPitConfig,
  TrackPitConfig,
} from '../../data/customPitConfigs';
import { GLB_TRACK_ORDER, GLB_TRACKS, GlbTrackKey } from '../../data/glbTracks';
import { LiveryPattern, TireCompound } from '../../types/game';
import { buildFormulaCar, BuiltCarHandle } from '../../utils/carMeshBuilder';
import {
  GlbLoadStatus,
  loadAndPrepareGlbTrack,
  LoadedGlbTrack,
} from '../../utils/glbTrackLoader';
import {
  computePitLaneLayout,
  rotateGlbCurveToLongestStraight,
  sampleCustomPitPathAtOffset,
} from '../../utils/trackPitGeometry';
import {
  buildEdgeRibbonGeometry,
  buildSmoothEdgeSamples,
  EdgeChannel,
  EdgePointTuple,
  loadAllTrackEdges,
  saveTrackEdges,
  splitIntoStrokes,
  TrackEdgesData,
  TrackEdgesMap,
} from '../../utils/trackEdgeGeometry';

interface TrackPitEditorModalProps {
  initialTrackKey?: GlbTrackKey;
  onClose: () => void;
  onConfigSaved?: (trackKey: GlbTrackKey, config: TrackPitConfig) => void;
}

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createNumberSprite(num: number, isPlayerBox: boolean): {
  sprite: THREE.Sprite;
  dispose: () => void;
} {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 128, 128);

  ctx.beginPath();
  ctx.arc(64, 64, 52, 0, Math.PI * 2);
  ctx.fillStyle = isPlayerBox ? '#ea580c' : '#09090b';
  ctx.fill();
  ctx.lineWidth = isPlayerBox ? 8 : 6;
  ctx.strokeStyle = isPlayerBox ? '#fef3c7' : '#facc15';
  ctx.stroke();

  ctx.font = 'bold 62px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(String(num), 64, 68);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;

  const mat = new THREE.SpriteMaterial({
    map: tex,
    depthTest: false,
    depthWrite: false,
    transparent: true,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.renderOrder = 20;
  sprite.scale.set(isPlayerBox ? 3.8 : 3.0, isPlayerBox ? 3.8 : 3.0, 1);

  return {
    sprite,
    dispose: () => {
      tex.dispose();
      mat.dispose();
    },
  };
}

const CUSTOM_PIT_POINTS_STORAGE_KEY = 'apex_custom_pit_points';
type PitPointPhase = 'entry' | 'pit' | 'exit';
type PitVec3Tuple = [number, number, number];
interface CustomPitPoint {
  pos: PitVec3Tuple;
  phase: PitPointPhase;
}
type CustomPitPointsMap = Partial<Record<GlbTrackKey, CustomPitPoint[]>>;

interface DrawnPitData {
  curve: THREE.CatmullRomCurve3;
  visualCurve: THREE.CatmullRomCurve3;
  orderedPoints: CustomPitPoint[];
  entryCount: number;
  pitCount: number;
  exitCount: number;
  entryEndT: number;
  yellowStartT: number;
  yellowEndT: number;
  exitStartT: number;
  stallTs: number[];
  hasPitSpan: boolean;
  length: number;
}

function isValidVec3Tuple(p: unknown): p is PitVec3Tuple {
  return (
    Array.isArray(p) &&
    p.length === 3 &&
    typeof p[0] === 'number' &&
    typeof p[1] === 'number' &&
    typeof p[2] === 'number' &&
    Number.isFinite(p[0]) &&
    Number.isFinite(p[1]) &&
    Number.isFinite(p[2])
  );
}

function isValidPhase(v: unknown): v is PitPointPhase {
  return v === 'entry' || v === 'pit' || v === 'exit';
}

function parseSavedPitPointsArray(rawArr: unknown): CustomPitPoint[] {
  if (!Array.isArray(rawArr) || rawArr.length === 0) return [];
  const out: CustomPitPoint[] = [];
  for (let i = 0; i < rawArr.length; i++) {
    const item = rawArr[i] as Record<string, unknown> | unknown[];
    if (item && !Array.isArray(item) && isValidVec3Tuple(item.pos) && isValidPhase(item.phase)) {
      out.push({ pos: [item.pos[0], item.pos[1], item.pos[2]], phase: item.phase });
    } else if (isValidVec3Tuple(item)) {
      // Backwards compatibility with legacy tuple-only format
      let phase: PitPointPhase = 'pit';
      if (i === 0) phase = 'entry';
      else if (rawArr.length >= 4 && i === rawArr.length - 1) phase = 'exit';
      out.push({ pos: [item[0], item[1], item[2]], phase });
    }
  }
  return out;
}

function loadCustomPitPoints(): CustomPitPointsMap {
  const out: CustomPitPointsMap = {};
  for (const key of GLB_TRACK_ORDER) {
    const builtIn = DEFAULT_TRACK_PIT_CONFIGS[key]?.customPitPoints;
    if (Array.isArray(builtIn) && builtIn.length > 0) {
      out[key] = builtIn.map((p) => ({ pos: [p.pos[0], p.pos[1], p.pos[2]], phase: p.phase }));
    }
  }
  try {
    const raw = window.localStorage.getItem(CUSTOM_PIT_POINTS_STORAGE_KEY);
    if (!raw) return out;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    for (const key of GLB_TRACK_ORDER) {
      const clean = parseSavedPitPointsArray(parsed[key]);
      if (clean.length > 0) out[key] = clean;
    }
    return out;
  } catch {
    return out;
  }
}

function saveCustomPitPoints(trackKey: GlbTrackKey, points: CustomPitPoint[]): CustomPitPointsMap {
  const all = loadCustomPitPoints();
  if (points.length >= 2) {
    all[trackKey] = points.map((p) => ({
      pos: [
        Math.round(p.pos[0] * 100) / 100,
        Math.round(p.pos[1] * 100) / 100,
        Math.round(p.pos[2] * 100) / 100,
      ],
      phase: p.phase,
    }));
  } else {
    delete all[trackKey];
  }
  try {
    window.localStorage.setItem(CUSTOM_PIT_POINTS_STORAGE_KEY, JSON.stringify(all));
  } catch {
    // ignore storage quota errors
  }
  return all;
}

function findClosestCurveT(curve: THREE.CatmullRomCurve3, target: THREE.Vector3, samples = 320): number {
  let bestT = 0;
  let bestDistSq = Infinity;
  const probe = new THREE.Vector3();
  for (let i = 0; i <= samples; i++) {
    const t = i / samples;
    curve.getPointAt(t, probe);
    const dSq = probe.distanceToSquared(target);
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestT = t;
    }
  }
  return bestT;
}

function buildDrawnPitData(points: CustomPitPoint[]): DrawnPitData | null {
  if (points.length < 2) return null;

  const entryPts = points.filter((p) => p.phase === 'entry');
  const pitPts = points.filter((p) => p.phase === 'pit');
  const exitPts = points.filter((p) => p.phase === 'exit');
  const orderedPoints: CustomPitPoint[] = [...entryPts, ...pitPts, ...exitPts];
  if (orderedPoints.length < 2) return null;

  const carVecs = orderedPoints.map((p) => new THREE.Vector3(p.pos[0], p.pos[1] + 0.34, p.pos[2]));
  const visVecs = orderedPoints.map((p) => new THREE.Vector3(p.pos[0], p.pos[1] + 0.24, p.pos[2]));

  const curve = new THREE.CatmullRomCurve3(carVecs, false, 'centripetal', 0.4);
  curve.arcLengthDivisions = Math.max(1200, orderedPoints.length * 160);
  curve.updateArcLengths();

  const visualCurve = new THREE.CatmullRomCurve3(visVecs, false, 'centripetal', 0.4);
  visualCurve.arcLengthDivisions = Math.max(1200, orderedPoints.length * 160);
  visualCurve.updateArcLengths();

  const entryCount = entryPts.length;
  const pitCount = pitPts.length;
  const exitCount = exitPts.length;

  let entryEndT = 0;
  let yellowStartT = 0;
  let yellowEndT = 1;
  let exitStartT = 1;
  let hasPitSpan = false;

  if (pitCount >= 2) {
    const firstPitVec = carVecs[entryCount];
    const lastPitVec = carVecs[entryCount + pitCount - 1];
    yellowStartT = findClosestCurveT(curve, firstPitVec);
    yellowEndT = findClosestCurveT(curve, lastPitVec);
    if (yellowEndT < yellowStartT) {
      const tmp = yellowStartT;
      yellowStartT = yellowEndT;
      yellowEndT = tmp;
    }
    entryEndT = entryCount > 0 ? yellowStartT : 0;
    exitStartT = exitCount > 0 ? yellowEndT : 1;
    hasPitSpan = true;
  } else if (pitCount === 1) {
    const singlePitT = findClosestCurveT(curve, carVecs[entryCount]);
    yellowStartT = singlePitT;
    yellowEndT = singlePitT;
    entryEndT = entryCount > 0 ? singlePitT : 0;
    exitStartT = exitCount > 0 ? singlePitT : 1;
  } else if (entryCount > 0 && exitCount > 0) {
    const lastEntryT = findClosestCurveT(curve, carVecs[entryCount - 1]);
    const firstExitT = findClosestCurveT(curve, carVecs[entryCount]);
    const midT = (lastEntryT + firstExitT) * 0.5;
    entryEndT = midT;
    exitStartT = midT;
    yellowStartT = midT;
    yellowEndT = midT;
  } else if (entryCount > 0) {
    entryEndT = 1;
    yellowStartT = 1;
    yellowEndT = 1;
    exitStartT = 1;
  } else {
    entryEndT = 0;
    yellowStartT = 0;
    yellowEndT = 0;
    exitStartT = 0;
  }

  const stallTs: number[] = [];
  for (let i = 0; i < 10; i++) {
    stallTs.push(
      hasPitSpan ? THREE.MathUtils.lerp(yellowStartT, yellowEndT, i / 9) : yellowStartT
    );
  }

  return {
    curve,
    visualCurve,
    orderedPoints,
    entryCount,
    pitCount,
    exitCount,
    entryEndT,
    yellowStartT,
    yellowEndT,
    exitStartT,
    stallTs,
    hasPitSpan,
    length: Math.max(1, curve.getLength()),
  };
}

function createPointBadgeSprite(label: string, colorHex: string): {
  sprite: THREE.Sprite;
  dispose: () => void;
} {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 96);

  ctx.fillStyle = '#09090b';
  ctx.strokeStyle = colorHex;
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.roundRect(12, 12, 232, 72, 18);
  ctx.fill();
  ctx.stroke();

  ctx.font = 'bold 38px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(label, 128, 50);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;

  const mat = new THREE.SpriteMaterial({
    map: tex,
    depthTest: false,
    depthWrite: false,
    transparent: true,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.renderOrder = 22;
  sprite.scale.set(7.6, 2.85, 1);

  return {
    sprite,
    dispose: () => {
      tex.dispose();
      mat.dispose();
    },
  };
}

function createCurbStripeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ef4444';
  ctx.fillRect(0, 0, 16, 32);
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 32, 16, 32);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

function generateExportTsWithPoints(
  configs: Partial<Record<GlbTrackKey, TrackPitConfig>>,
  allPoints: CustomPitPointsMap,
  allEdges: TrackEdgesMap
): string {
  const hasAnyPoints = GLB_TRACK_ORDER.some((k) => (allPoints[k]?.length ?? 0) >= 2);
  const hasAnyEdges = GLB_TRACK_ORDER.some(
    (k) =>
      (allEdges[k]?.leftEdgePoints?.length ?? 0) >= 2 ||
      (allEdges[k]?.rightEdgePoints?.length ?? 0) >= 2 ||
      (allEdges[k]?.curbLimitPoints?.length ?? 0) >= 2
  );
  if (!hasAnyPoints && !hasAnyEdges) {
    return generateCustomPitConfigsTs(configs);
  }
  const formatTupleList = (arr: EdgePointTuple[]) =>
    arr.map((p) => `[${p[0].toFixed(2)}, ${p[1].toFixed(2)}, ${p[2].toFixed(2)}]`).join(', ');
  const lines: string[] = [
    '// Configurazioni Corsia Box e Bordi Pista calibrate tramite Editor 3D',
    `import { GlbTrackKey } from './glbTracks';`,
    `import { TrackPitConfig } from './customPitConfigs';`,
    '',
    'export interface CustomPitPoint {',
    '  pos: [number, number, number];',
    `  phase: 'entry' | 'pit' | 'exit';`,
    '}',
    '',
    'export interface SavedTrackPitExport extends TrackPitConfig {',
    '  customPitPoints?: CustomPitPoint[];',
    '  leftEdgePoints?: [number, number, number][];',
    '  rightEdgePoints?: [number, number, number][];',
    '  curbLimitPoints?: [number, number, number][];',
    '  leftEdgeClosed?: boolean;',
    '  rightEdgeClosed?: boolean;',
    '  leftStrokeLengths?: number[];',
    '  rightStrokeLengths?: number[];',
    '  curbStrokeLengths?: number[];',
    '}',
    '',
    'export const DEFAULT_TRACK_PIT_CONFIGS: Partial<Record<GlbTrackKey, SavedTrackPitExport>> = {',
  ];
  for (const key of GLB_TRACK_ORDER) {
    const cfg = configs[key];
    const pts = allPoints[key];
    const ed = allEdges[key];
    const hasEd = Boolean(
      ed &&
        ((ed.leftEdgePoints?.length ?? 0) >= 2 ||
          (ed.rightEdgePoints?.length ?? 0) >= 2 ||
          (ed.curbLimitPoints?.length ?? 0) >= 2)
    );
    if (!cfg && (!pts || pts.length < 2) && !hasEd) continue;
    const c = cfg ?? DEFAULT_PIT_CONFIG_FALLBACK;
    lines.push(`  ${key}: {`);
    lines.push(`    pitSide: ${c.pitSide},`);
    lines.push(`    pitLateralDist: ${c.pitLateralDist.toFixed(2)},`);
    lines.push(`    pitCenterU: ${c.pitCenterU.toFixed(4)},`);
    lines.push(`    pitLengthU: ${c.pitLengthU.toFixed(4)},`);
    lines.push(`    rampLengthU: ${c.rampLengthU.toFixed(4)},`);
    if (pts && pts.length >= 2) {
      const formattedPts = pts
        .map(
          (p) =>
            `{ pos: [${p.pos[0].toFixed(2)}, ${p.pos[1].toFixed(2)}, ${p.pos[2].toFixed(2)}], phase: '${p.phase}' }`
        )
        .join(', ');
      lines.push(`    customPitPoints: [${formattedPts}],`);
    }
    if (ed?.leftEdgePoints && ed.leftEdgePoints.length >= 2) {
      lines.push(`    leftEdgePoints: [${formatTupleList(ed.leftEdgePoints)}],`);
      if (ed.leftEdgeClosed) lines.push(`    leftEdgeClosed: true,`);
      if (ed.leftStrokeLengths?.length) lines.push(`    leftStrokeLengths: [${ed.leftStrokeLengths.join(', ')}],`);
    }
    if (ed?.rightEdgePoints && ed.rightEdgePoints.length >= 2) {
      lines.push(`    rightEdgePoints: [${formatTupleList(ed.rightEdgePoints)}],`);
      if (ed.rightEdgeClosed) lines.push(`    rightEdgeClosed: true,`);
      if (ed.rightStrokeLengths?.length) lines.push(`    rightStrokeLengths: [${ed.rightStrokeLengths.join(', ')}],`);
    }
    if (ed?.curbLimitPoints && ed.curbLimitPoints.length >= 2) {
      lines.push(`    curbLimitPoints: [${formatTupleList(ed.curbLimitPoints)}],`);
      if (ed.curbStrokeLengths?.length) lines.push(`    curbStrokeLengths: [${ed.curbStrokeLengths.join(', ')}],`);
    }
    lines.push(`  },`);
  }
  lines.push('};');
  lines.push('');
  return lines.join('\n');
}

function copyTextFallback(text: string): boolean {
  try {
    const el = document.createElement('textarea');
    el.value = text;
    el.setAttribute('readonly', '');
    el.style.position = 'fixed';
    el.style.left = '-9999px';
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
}

// Pre-allocated scratch helpers (zero GC inside animation loop)
const _up = new THREE.Vector3(0, 1, 0);
const _carPos = new THREE.Vector3();
const _carTan = new THREE.Vector3();
const _carRight = new THREE.Vector3();
const _lookMat = new THREE.Matrix4();
const _targetQuat = new THREE.Quaternion();
const _desiredCamPos = new THREE.Vector3();
const _desiredTarget = new THREE.Vector3();
const _xAxis = new THREE.Vector3();
const _yAxis = new THREE.Vector3();
const _zAxis = new THREE.Vector3();

export default function TrackPitEditorModal({
  initialTrackKey = 'monza',
  onClose,
  onConfigSaved,
}: TrackPitEditorModalProps) {
  const [savedConfigs, setSavedConfigs] = useState<Partial<Record<GlbTrackKey, TrackPitConfig>>>(
    () => loadCustomPitConfigs()
  );
  const [savedPointsMap, setSavedPointsMap] = useState<CustomPitPointsMap>(() =>
    loadCustomPitPoints()
  );
  const [savedEdgesMap, setSavedEdgesMap] = useState<TrackEdgesMap>(() =>
    loadAllTrackEdges()
  );
  const [trackKey, setTrackKey] = useState<GlbTrackKey>(initialTrackKey);
  const [config, setConfig] = useState<TrackPitConfig>(
    () => loadCustomPitConfigs()[initialTrackKey] ?? { ...DEFAULT_PIT_CONFIG_FALLBACK }
  );
  const [customPoints, setCustomPoints] = useState<CustomPitPoint[]>(
    () => loadCustomPitPoints()[initialTrackKey] ?? []
  );
  const [edgesData, setEdgesData] = useState<TrackEdgesData>(
    () => loadAllTrackEdges()[initialTrackKey] ?? {}
  );
  const [edgeChannel, setEdgeChannel] = useState<EdgeChannel>('left');
  const [isFreehandEdgeMode, setIsFreehandEdgeMode] = useState(false);
  const [drawPhase, setDrawPhase] = useState<PitPointPhase>('entry');
  const [isDrawMode, setIsDrawMode] = useState(false);
  const [panelOpen, setPanelOpen] = useState(true);
  const [isTestingPit, setIsTestingPit] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState(false);
  const [copyFeedback, setCopyFeedback] = useState(false);
  const [contextLost, setContextLost] = useState(false);
  const [loadStatus, setLoadStatus] = useState<GlbLoadStatus>({
    phase: 'CHECKING_CACHE',
    trackLabel: GLB_TRACKS[initialTrackKey].label,
    progress: 0,
    loadedMB: 0,
    totalMB: GLB_TRACKS[initialTrackKey].approxSizeMB,
    fromCache: false,
  });

  const savedCount = useMemo(
    () =>
      GLB_TRACK_ORDER.filter(
        (k) => Boolean(savedConfigs[k]) || (savedPointsMap[k]?.length ?? 0) >= 2
      ).length,
    [savedConfigs, savedPointsMap]
  );

  const phaseCounts = useMemo(() => {
    let entry = 0;
    let pit = 0;
    let exit = 0;
    for (let i = 0; i < customPoints.length; i++) {
      const ph = customPoints[i].phase;
      if (ph === 'entry') entry++;
      else if (ph === 'pit') pit++;
      else exit++;
    }
    return { entry, pit, exit };
  }, [customPoints]);

  const mountRef = useRef<HTMLDivElement | null>(null);
  const configRef = useRef<TrackPitConfig>(config);
  const customPointsRef = useRef<CustomPitPoint[]>(customPoints);
  const drawPhaseRef = useRef<PitPointPhase>(drawPhase);
  const isDrawModeRef = useRef<boolean>(isDrawMode);
  const isTestingRef = useRef<boolean>(isTestingPit);
  const controlsRef = useRef<OrbitControls | null>(null);
  const rendererDomRef = useRef<HTMLCanvasElement | null>(null);
  const drawnPitDataRef = useRef<DrawnPitData | null>(null);
  const rebuildOverlayFnRef = useRef<((focusIfMissing?: boolean) => void) | null>(null);
  const centerCameraFnRef = useRef<(() => void) | null>(null);
  const testAnimRef = useRef<{ phase: 'ENTRY' | 'STOP' | 'EXIT'; t: number }>({
    phase: 'ENTRY',
    t: 0,
  });

  const edgesDataRef = useRef<TrackEdgesData>(edgesData);
  const edgeChannelRef = useRef<EdgeChannel>(edgeChannel);
  const isFreehandEdgeModeRef = useRef<boolean>(isFreehandEdgeMode);

  configRef.current = config;
  customPointsRef.current = customPoints;
  drawPhaseRef.current = drawPhase;
  isDrawModeRef.current = isDrawMode;
  isTestingRef.current = isTestingPit;
  edgesDataRef.current = edgesData;
  edgeChannelRef.current = edgeChannel;
  isFreehandEdgeModeRef.current = isFreehandEdgeMode;

  const handleSelectTrack = useCallback(
    (nextKey: GlbTrackKey) => {
      setTrackKey(nextKey);
      const nextCfg = savedConfigs[nextKey] ?? { ...DEFAULT_PIT_CONFIG_FALLBACK };
      setConfig(nextCfg);
      const nextPts = savedPointsMap[nextKey] ?? [];
      setCustomPoints(nextPts);
      setEdgesData(savedEdgesMap[nextKey] ?? {});
      setDrawPhase('entry');
      setIsDrawMode(false);
      setIsFreehandEdgeMode(false);
      setIsTestingPit(false);
      testAnimRef.current = { phase: 'ENTRY', t: 0 };
      setSaveFeedback(false);
    },
    [savedConfigs, savedPointsMap, savedEdgesMap]
  );

  const updateField = useCallback(<K extends keyof TrackPitConfig>(field: K, value: TrackPitConfig[K]) => {
    setConfig((prev) => ({ ...prev, [field]: value }));
    setSaveFeedback(false);
  }, []);

  const handleToggleDrawMode = useCallback(() => {
    setIsDrawMode((prev) => {
      const next = !prev;
      if (next) {
        setIsFreehandEdgeMode(false);
        setIsTestingPit(false);
        testAnimRef.current = { phase: 'ENTRY', t: 0 };
      }
      return next;
    });
  }, []);

  const handleToggleFreehandEdgeMode = useCallback(() => {
    setIsFreehandEdgeMode((prev) => {
      const next = !prev;
      if (next) {
        setIsDrawMode(false);
        setIsTestingPit(false);
        testAnimRef.current = { phase: 'ENTRY', t: 0 };
      }
      return next;
    });
  }, []);

  const handleUndoEdgeStroke = useCallback(() => {
    const ch = edgeChannelRef.current;
    setEdgesData((prev) => {
      const ptsKey =
        ch === 'left' ? 'leftEdgePoints' : ch === 'right' ? 'rightEdgePoints' : 'curbLimitPoints';
      const lenKey =
        ch === 'left' ? 'leftStrokeLengths' : ch === 'right' ? 'rightStrokeLengths' : 'curbStrokeLengths';
      const pts = [...(prev[ptsKey] ?? [])];
      if (pts.length === 0) return prev;
      const lens = [...(prev[lenKey] ?? [])];
      if (lens.length > 0) {
        const lastLen = lens.pop()!;
        pts.splice(Math.max(0, pts.length - lastLen), lastLen);
      } else {
        pts.pop();
      }
      return {
        ...prev,
        [ptsKey]: pts.length > 0 ? pts : undefined,
        [lenKey]: lens.length > 0 ? lens : undefined,
      };
    });
    setSaveFeedback(false);
  }, []);

  const handleToggleCloseEdgeLoop = useCallback(() => {
    const ch = edgeChannelRef.current;
    if (ch === 'curb') return;
    setEdgesData((prev) => ({
      ...prev,
      ...(ch === 'left'
        ? { leftEdgeClosed: !prev.leftEdgeClosed }
        : { rightEdgeClosed: !prev.rightEdgeClosed }),
    }));
    setSaveFeedback(false);
  }, []);

  const handleResetEdgeChannel = useCallback(() => {
    const ch = edgeChannelRef.current;
    setEdgesData((prev) => {
      if (ch === 'left') {
        return {
          ...prev,
          leftEdgePoints: undefined,
          leftStrokeLengths: undefined,
          leftEdgeClosed: false,
        };
      }
      if (ch === 'right') {
        return {
          ...prev,
          rightEdgePoints: undefined,
          rightStrokeLengths: undefined,
          rightEdgeClosed: false,
        };
      }
      return {
        ...prev,
        curbLimitPoints: undefined,
        curbStrokeLengths: undefined,
      };
    });
    setSaveFeedback(false);
  }, []);

  const handleUndoPoint = useCallback(() => {
    setCustomPoints((prev) => prev.slice(0, -1));
    setIsTestingPit(false);
    testAnimRef.current = { phase: 'ENTRY', t: 0 };
    setSaveFeedback(false);
  }, []);

  const handleClearPoints = useCallback(() => {
    setCustomPoints([]);
    setIsTestingPit(false);
    testAnimRef.current = { phase: 'ENTRY', t: 0 };
    setSaveFeedback(false);
  }, []);

  const handleSaveCurrent = useCallback(() => {
    const next = saveCustomPitConfig(trackKey, configRef.current);
    const nextPoints = saveCustomPitPoints(trackKey, customPointsRef.current);
    const nextEdges = saveTrackEdges(trackKey, edgesDataRef.current);
    setSavedConfigs(next);
    setSavedPointsMap(nextPoints);
    setSavedEdgesMap(nextEdges);
    setSaveFeedback(true);
    onConfigSaved?.(trackKey, next[trackKey]!);
    window.setTimeout(() => setSaveFeedback(false), 2600);
  }, [trackKey, onConfigSaved]);

  const handleCopyCode = useCallback(async () => {
    const latest = saveCustomPitConfig(trackKey, configRef.current);
    const latestPoints = saveCustomPitPoints(trackKey, customPointsRef.current);
    const latestEdges = saveTrackEdges(trackKey, edgesDataRef.current);
    setSavedConfigs(latest);
    setSavedPointsMap(latestPoints);
    setSavedEdgesMap(latestEdges);
    const code = generateExportTsWithPoints(latest, latestPoints, latestEdges);
    let copied = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(code);
        copied = true;
      }
    } catch {
      copied = false;
    }
    if (!copied) {
      copied = copyTextFallback(code);
    }
    if (copied) {
      setCopyFeedback(true);
      window.setTimeout(() => setCopyFeedback(false), 2600);
    }
  }, [trackKey]);

  const handleToggleTestPit = useCallback(() => {
    setIsTestingPit((prev) => {
      const next = !prev;
      if (next) {
        setIsDrawMode(false);
        setIsFreehandEdgeMode(false);
      }
      testAnimRef.current = { phase: 'ENTRY', t: 0 };
      return next;
    });
  }, []);

  // Lock OrbitControls completely in Freehand Edge mode; keep 2-finger pan/zoom in pit tap mode
  useEffect(() => {
    const controls = controlsRef.current;
    if (controls) {
      controls.enabled = !isFreehandEdgeMode;
      controls.enableRotate = !isDrawMode && !isFreehandEdgeMode;
      controls.enableZoom = !isFreehandEdgeMode;
      controls.enablePan = !isFreehandEdgeMode;
      controls.touches.ONE = isDrawMode || isFreehandEdgeMode ? null : THREE.TOUCH.ROTATE;
      controls.touches.TWO = isFreehandEdgeMode ? null : THREE.TOUCH.DOLLY_PAN;
      controls.mouseButtons.LEFT = isDrawMode || isFreehandEdgeMode ? null : THREE.MOUSE.ROTATE;
      controls.mouseButtons.MIDDLE = THREE.MOUSE.DOLLY;
      controls.mouseButtons.RIGHT = THREE.MOUSE.PAN;
    }
    if (rendererDomRef.current) {
      rendererDomRef.current.style.cursor = isDrawMode || isFreehandEdgeMode ? 'crosshair' : 'grab';
      rendererDomRef.current.style.touchAction = isFreehandEdgeMode ? 'none' : '';
    }
  }, [isDrawMode, isFreehandEdgeMode]);

  // Live rebuild 3D overlays whenever sliders, pit points, or track edges change
  useEffect(() => {
    rebuildOverlayFnRef.current?.(false);
  }, [config, customPoints, edgesData]);

  // Reset test car back into garage stall #5 when stopping test
  useEffect(() => {
    if (!isTestingPit) {
      testAnimRef.current = { phase: 'ENTRY', t: 0 };
      rebuildOverlayFnRef.current?.(false);
    }
  }, [isTestingPit]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    const width = Math.max(200, container.clientWidth);
    const height = Math.max(200, container.clientHeight);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 1.5));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = false;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const onLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onRestored = () => {
      setContextLost(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', onLost);
    renderer.domElement.addEventListener('webglcontextrestored', onRestored);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#202733');
    scene.fog = new THREE.FogExp2('#202733', 0.00032);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    const hemi = new THREE.HemisphereLight('#dbeafe', '#334155', 1.15);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight('#fff7ed', 2.2);
    sun.position.set(160, 220, 120);
    scene.add(sun);

    const camera = new THREE.PerspectiveCamera(48, width / height, 0.5, 4500);
    camera.position.set(0, 70, 90);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.enableRotate = !isDrawModeRef.current;
    controls.enableZoom = true;
    controls.enablePan = true;
    controls.touches.ONE = isDrawModeRef.current ? null : THREE.TOUCH.ROTATE;
    controls.touches.TWO = THREE.TOUCH.DOLLY_PAN;
    controls.mouseButtons.LEFT = isDrawModeRef.current ? null : THREE.MOUSE.ROTATE;
    controls.mouseButtons.MIDDLE = THREE.MOUSE.DOLLY;
    controls.mouseButtons.RIGHT = THREE.MOUSE.PAN;
    controls.minDistance = 6;
    controls.maxDistance = 650;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.screenSpacePanning = true;
    controlsRef.current = controls;
    rendererDomRef.current = renderer.domElement;
    renderer.domElement.style.cursor = isDrawModeRef.current ? 'crosshair' : 'grab';

    let camTransitionActive = false;
    const cancelCamTransition = () => {
      camTransitionActive = false;
    };
    controls.addEventListener('start', cancelCamTransition);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();

    // Test F1 car built with the exact same procedural builder as RaceCircuit3D
    const testCar: BuiltCarHandle = buildFormulaCar(
      {
        pattern: LiveryPattern.CHEVRON,
        primaryColor: '#ef4444',
        secondaryColor: '#18181b',
        accentColor: '#facc15',
      },
      'BOX',
      TireCompound.SOFT,
      maxAniso,
      0.68
    );
    testCar.group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) obj.frustumCulled = false;
    });
    testCar.group.visible = false;
    scene.add(testCar.group);

    let activeGlb: LoadedGlbTrack | null = null;
    let activeCurve: THREE.CatmullRomCurve3 | null = null;
    let overlayGroup: THREE.Group | null = null;
    let overlayDisposables: Array<{ dispose: () => void }> = [];
    let abortCtrl: AbortController | null = null;
    let currentLayoutCenter = new THREE.Vector3(0, 0, 0);
    let currentLayoutForward = new THREE.Vector3(0, 0, 1);
    let currentLayoutRight = new THREE.Vector3(1, 0, 0);
    let currentLayoutSpanM = 55;
    let currentStall5OffsetS = 0;

    const clearOverlay = () => {
      if (overlayGroup) {
        scene.remove(overlayGroup);
        overlayGroup = null;
      }
      for (let i = 0; i < overlayDisposables.length; i++) {
        overlayDisposables[i].dispose();
      }
      overlayDisposables = [];
    };

    const sampleGlbY = (x: number, refY: number, z: number, fallbackY: number): number => {
      if (!activeGlb) return fallbackY;
      return activeGlb.sampleGroundYNear(x, refY, z, fallbackY);
    };

    const placeCarBasis = (pos: THREE.Vector3, forward: THREE.Vector3) => {
      testCar.group.position.copy(pos);
      _zAxis.copy(forward);
      if (_zAxis.lengthSq() < 1e-6) _zAxis.set(0, 0, 1);
      else _zAxis.normalize();
      _xAxis.crossVectors(_up, _zAxis).normalize();
      if (_xAxis.lengthSq() < 1e-6) _xAxis.set(1, 0, 0);
      _yAxis.crossVectors(_zAxis, _xAxis).normalize();
      _lookMat.makeBasis(_xAxis, _yAxis, _zAxis);
      _targetQuat.setFromRotationMatrix(_lookMat);
      testCar.group.quaternion.copy(_targetQuat);
    };

    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    const activePointers = new Set<number>();
    let hadMultiTouch = false;
    let pointerDownPos = { x: 0, y: 0, active: false, id: -1 };
    const isTreeLikeMesh = (obj: THREE.Object3D): boolean => {
      let cur: THREE.Object3D | null = obj;
      while (cur) {
        if (/tree|bush|foliage|leaf|leaves|palm|pine|hedge|sky|cloud|banner|stand/i.test(cur.name)) {
          return true;
        }
        cur = cur.parent;
      }
      return false;
    };

    const freehandStrokeActive = { active: false, pointerId: -1, lastPt: new THREE.Vector3(), count: 0 };

    const raycastAsphaltPoint = (clientX: number, clientY: number): THREE.Vector3 | null => {
      if (!activeGlb) return null;
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const preferredTargets: THREE.Object3D[] = [];
      for (let i = 0; i < activeGlb.pitMeshes.length; i++) preferredTargets.push(activeGlb.pitMeshes[i]);
      for (let i = 0; i < activeGlb.roadMeshes.length; i++) preferredTargets.push(activeGlb.roadMeshes[i]);

      let hits = preferredTargets.length > 0 ? raycaster.intersectObjects(preferredTargets, false) : [];
      if (hits.length === 0) {
        const fallbackTargets: THREE.Object3D[] = [];
        activeGlb.root.traverse((obj) => {
          if (obj instanceof THREE.Mesh && !isTreeLikeMesh(obj)) {
            fallbackTargets.push(obj);
          }
        });
        hits = raycaster.intersectObjects(fallbackTargets, false);
      }
      if (hits.length === 0) return null;
      return hits[0].point.clone();
    };

    const appendEdgeSample = (hp: THREE.Vector3) => {
      const tuple: EdgePointTuple = [
        Math.round(hp.x * 100) / 100,
        Math.round(hp.y * 100) / 100,
        Math.round(hp.z * 100) / 100,
      ];
      const ch = edgeChannelRef.current;
      freehandStrokeActive.lastPt.copy(hp);
      freehandStrokeActive.count += 1;
      setEdgesData((prev) => {
        const ptsKey =
          ch === 'left' ? 'leftEdgePoints' : ch === 'right' ? 'rightEdgePoints' : 'curbLimitPoints';
        return {
          ...prev,
          [ptsKey]: [...(prev[ptsKey] ?? []), tuple],
        };
      });
      setSaveFeedback(false);
    };

    const finishFreehandStroke = () => {
      if (!freehandStrokeActive.active) return;
      const addedCount = freehandStrokeActive.count;
      freehandStrokeActive.active = false;
      freehandStrokeActive.pointerId = -1;
      freehandStrokeActive.count = 0;
      if (addedCount > 0) {
        const ch = edgeChannelRef.current;
        setEdgesData((prev) => {
          const lenKey =
            ch === 'left' ? 'leftStrokeLengths' : ch === 'right' ? 'rightStrokeLengths' : 'curbStrokeLengths';
          return {
            ...prev,
            [lenKey]: [...(prev[lenKey] ?? []), addedCount],
          };
        });
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      if (isFreehandEdgeModeRef.current && activeGlb) {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        e.preventDefault();
        const hp = raycastAsphaltPoint(e.clientX, e.clientY);
        if (!hp) return;
        freehandStrokeActive.active = true;
        freehandStrokeActive.pointerId = e.pointerId;
        freehandStrokeActive.count = 0;
        try {
          renderer.domElement.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
        appendEdgeSample(hp);
        return;
      }
      activePointers.add(e.pointerId);
      if (activePointers.size >= 2) {
        // 2-finger pan/pinch-zoom gesture: cancel single-tap placement
        hadMultiTouch = true;
        pointerDownPos.active = false;
        return;
      }
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      pointerDownPos = { x: e.clientX, y: e.clientY, active: true, id: e.pointerId };
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!freehandStrokeActive.active || e.pointerId !== freehandStrokeActive.pointerId) return;
      if (!isFreehandEdgeModeRef.current || !activeGlb) {
        finishFreehandStroke();
        return;
      }
      e.preventDefault();
      const hp = raycastAsphaltPoint(e.clientX, e.clientY);
      if (!hp) return;
      if (hp.distanceTo(freehandStrokeActive.lastPt) >= 2.5) {
        appendEdgeSample(hp);
      }
    };

    const onPointerCancel = (e: PointerEvent) => {
      if (freehandStrokeActive.active && e.pointerId === freehandStrokeActive.pointerId) {
        finishFreehandStroke();
        return;
      }
      activePointers.delete(e.pointerId);
      pointerDownPos.active = false;
      if (activePointers.size === 0) hadMultiTouch = false;
    };

    const onPointerUp = (e: PointerEvent) => {
      if (freehandStrokeActive.active && e.pointerId === freehandStrokeActive.pointerId) {
        finishFreehandStroke();
        return;
      }
      activePointers.delete(e.pointerId);
      const wasMulti = hadMultiTouch;
      if (activePointers.size === 0) hadMultiTouch = false;
      if (wasMulti || !pointerDownPos.active || pointerDownPos.id !== e.pointerId) return;
      pointerDownPos.active = false;
      if (!isDrawModeRef.current || !activeGlb) return;
      const distPx = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      if (distPx > 8) return;

      const hp = raycastAsphaltPoint(e.clientX, e.clientY);
      if (!hp) return;

      const nextPt: CustomPitPoint = {
        pos: [
          Math.round(hp.x * 100) / 100,
          Math.round(hp.y * 100) / 100,
          Math.round(hp.z * 100) / 100,
        ],
        phase: drawPhaseRef.current,
      };
      setCustomPoints((prev) => [...prev, nextPt]);
      setSaveFeedback(false);
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointercancel', onPointerCancel);

    const rebuildOverlay = (snapCamera = false) => {
      clearOverlay();
      if (!activeCurve || !activeGlb) return;

      const cfg = configRef.current;
      const pts = customPointsRef.current;
      const layout = computePitLaneLayout(activeCurve, cfg, sampleGlbY, 0.24);
      currentLayoutCenter.copy(layout.centerWorld);
      currentLayoutForward.copy(layout.centerForward);
      currentLayoutRight.copy(layout.centerRight);

      const firstStall = layout.stalls[0];
      const lastStall = layout.stalls[9];
      currentLayoutSpanM = Math.max(
        28,
        firstStall.position.distanceTo(lastStall.position)
      );

      // Compute stall #5 (index 4) offset relative to pitCenterU
      const padU = cfg.pitLengthU * 0.08;
      const stallSpanU = Math.max(0.008, cfg.pitLengthU - padU * 2);
      currentStall5OffsetS = -stallSpanU * 0.5 + (4 / 9) * stallSpanU;

      const group = new THREE.Group();

      const addTube = (tubePts: THREE.Vector3[], colorHex: number, radius: number) => {
        if (tubePts.length < 2) return;
        const path = new THREE.CatmullRomCurve3(tubePts, false, 'centripetal', 0.4);
        const geo = new THREE.TubeGeometry(path, Math.max(16, tubePts.length * 2), radius, 8, false);
        const mat = new THREE.MeshStandardMaterial({
          color: colorHex,
          emissive: colorHex,
          emissiveIntensity: 0.45,
          roughness: 0.4,
          metalness: 0.1,
          polygonOffset: true,
          polygonOffsetFactor: -3,
          polygonOffsetUnits: -3,
        });
        overlayDisposables.push(geo, mat);
        const mesh = new THREE.Mesh(geo, mat);
        mesh.renderOrder = 8;
        group.add(mesh);
      };

      const boxGeo = new THREE.BoxGeometry(2.3, 0.16, 4.2);
      const normalPadMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0xffffff,
        emissiveIntensity: 0.18,
        transparent: true,
        opacity: 0.88,
        roughness: 0.35,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
      const playerPadMat = new THREE.MeshStandardMaterial({
        color: 0xf97316,
        emissive: 0xea580c,
        emissiveIntensity: 0.55,
        transparent: true,
        opacity: 0.94,
        roughness: 0.3,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      });
      overlayDisposables.push(boxGeo, normalPadMat, playerPadMat);

      if (pts.length > 0) {
        const drawn = buildDrawnPitData(pts);
        drawnPitDataRef.current = drawn;

        const entryVisVecs: THREE.Vector3[] = [];
        const pitVisVecs: THREE.Vector3[] = [];
        const exitVisVecs: THREE.Vector3[] = [];

        // Sphere markers + labels for each manually tapped point, colored strictly by phase
        const markerGeo = new THREE.SphereGeometry(0.95, 16, 12);
        overlayDisposables.push(markerGeo);

        let eIdx = 0;
        let pIdx = 0;
        let xIdx = 0;
        const totalE = pts.filter((p) => p.phase === 'entry').length;
        const totalP = pts.filter((p) => p.phase === 'pit').length;
        const totalX = pts.filter((p) => p.phase === 'exit').length;

        for (let i = 0; i < pts.length; i++) {
          const item = pts[i];
          const visVec = new THREE.Vector3(item.pos[0], item.pos[1] + 0.32, item.pos[2]);
          let colorHex = '#eab308';
          let colorNum = 0xeab308;
          let label = '';
          if (item.phase === 'entry') {
            entryVisVecs.push(visVec);
            eIdx++;
            colorHex = '#22c55e';
            colorNum = 0x22c55e;
            label = totalE === 1 ? 'ING' : `E${eIdx}`;
          } else if (item.phase === 'pit') {
            pitVisVecs.push(visVec);
            pIdx++;
            colorHex = '#eab308';
            colorNum = 0xeab308;
            if (pIdx === 1) label = 'BOX 1';
            else if (pIdx === totalP && totalP >= 2) label = 'BOX 10';
            else label = `B${pIdx}`;
          } else {
            exitVisVecs.push(visVec);
            xIdx++;
            colorHex = '#ef4444';
            colorNum = 0xef4444;
            label = xIdx === totalX && totalX >= 1 ? 'USC' : `U${xIdx}`;
          }

          const markerMat = new THREE.MeshStandardMaterial({
            color: colorNum,
            emissive: colorNum,
            emissiveIntensity: 0.55,
            roughness: 0.3,
          });
          overlayDisposables.push(markerMat);
          const sphere = new THREE.Mesh(markerGeo, markerMat);
          sphere.position.set(item.pos[0], item.pos[1] + 0.65, item.pos[2]);
          sphere.renderOrder = 15;
          group.add(sphere);

          const tag = createPointBadgeSprite(label, colorHex);
          tag.sprite.position.set(item.pos[0], item.pos[1] + 4.8, item.pos[2]);
          overlayDisposables.push(tag);
          group.add(tag.sprite);
        }

        const addSubCurveTube = (subPts: THREE.Vector3[], colorHex: number, radius: number) => {
          if (subPts.length < 2) return null;
          const subCurve = new THREE.CatmullRomCurve3(subPts, false, 'centripetal', 0.4);
          subCurve.arcLengthDivisions = Math.max(400, subPts.length * 100);
          subCurve.updateArcLengths();
          const segs = Math.max(24, subPts.length * 14);
          const geo = new THREE.TubeGeometry(subCurve, segs, radius, 8, false);
          const mat = new THREE.MeshStandardMaterial({
            color: colorHex,
            emissive: colorHex,
            emissiveIntensity: 0.55,
            roughness: 0.35,
            metalness: 0.08,
            polygonOffset: true,
            polygonOffsetFactor: -4,
            polygonOffsetUnits: -4,
          });
          overlayDisposables.push(geo, mat);
          const mesh = new THREE.Mesh(geo, mat);
          mesh.renderOrder = 10;
          group.add(mesh);
          return subCurve;
        };

        // 1. Entry segment (Green #22c55e) up to the first pit point (or first exit point if no pit yet)
        if (entryVisVecs.length > 0) {
          const entryLinePts = [...entryVisVecs];
          if (pitVisVecs.length > 0) entryLinePts.push(pitVisVecs[0]);
          else if (exitVisVecs.length > 0) entryLinePts.push(exitVisVecs[0]);
          addSubCurveTube(entryLinePts, 0x22c55e, 0.4);
        }

        // 2. Pit lane segment (Yellow #eab308) from first to last pit point + 10 team stalls
        let pitSubCurve: THREE.CatmullRomCurve3 | null = null;
        if (pitVisVecs.length >= 2) {
          pitSubCurve = addSubCurveTube(pitVisVecs, 0xeab308, 0.48);
          if (pitSubCurve) {
            for (let i = 0; i < 10; i++) {
              const u = i / 9;
              const stPos = pitSubCurve.getPointAt(u);
              const stTan = pitSubCurve.getTangentAt(u).setY(0).normalize();
              if (stTan.lengthSq() < 1e-6) stTan.set(0, 0, 1);
              const isPlayerBox = i === 4;
              const pad = new THREE.Mesh(boxGeo, isPlayerBox ? playerPadMat : normalPadMat);
              pad.position.set(stPos.x, stPos.y - 0.14, stPos.z);
              _xAxis.crossVectors(_up, stTan).normalize();
              _yAxis.crossVectors(stTan, _xAxis).normalize();
              _lookMat.makeBasis(_xAxis, _yAxis, stTan);
              pad.quaternion.setFromRotationMatrix(_lookMat);
              pad.renderOrder = 11;
              group.add(pad);

              const badge = createNumberSprite(i + 1, isPlayerBox);
              badge.sprite.position.set(stPos.x, stPos.y + 2.46, stPos.z);
              overlayDisposables.push(badge);
              group.add(badge.sprite);
            }
          }
        }

        // 3. Exit segment (Red #ef4444) from the last pit point (or last entry point) to the end
        if (exitVisVecs.length > 0) {
          const exitLinePts: THREE.Vector3[] = [];
          if (pitVisVecs.length > 0) exitLinePts.push(pitVisVecs[pitVisVecs.length - 1]);
          else if (entryVisVecs.length > 0) exitLinePts.push(entryVisVecs[entryVisVecs.length - 1]);
          exitLinePts.push(...exitVisVecs);
          addSubCurveTube(exitLinePts, 0xef4444, 0.4);
        }

        if (drawn) {
          // Focus camera centering around the user's drawn pit lane
          const pMin = drawn.visualCurve.getPointAt(0);
          const pMid = drawn.visualCurve.getPointAt(0.5);
          const pMax = drawn.visualCurve.getPointAt(1);
          currentLayoutCenter.copy(pMid);
          currentLayoutForward.subVectors(pMax, pMin).setY(0).normalize();
          if (currentLayoutForward.lengthSq() < 1e-6) currentLayoutForward.set(0, 0, 1);
          currentLayoutRight.crossVectors(_up, currentLayoutForward).normalize();
          currentLayoutSpanM = Math.max(32, pMin.distanceTo(pMax) * 0.72);
        }

        scene.add(group);
        overlayGroup = group;

        if (drawn && drawn.pitCount >= 1) {
          testCar.group.visible = true;
          if (!isTestingRef.current) {
            const st5Pos = drawn.curve.getPointAt(drawn.stallTs[4]);
            const st5Tan = drawn.curve.getTangentAt(drawn.stallTs[4]);
            placeCarBasis(st5Pos, st5Tan);
          }
        } else {
          testCar.group.visible = false;
        }
      } else {
        drawnPitDataRef.current = null;

        // 1. Entry Green -> Pit Yellow -> Exit Red guide lines (5-slider fallback)
        addTube(layout.entryPoints, 0x22c55e, 0.36);
        addTube(layout.pitPoints, 0xfacc15, 0.44);
        addTube(layout.exitPoints, 0xef4444, 0.36);

        // 2. Subtle reference centerline along main straight
        const refPts: THREE.Vector3[] = [];
        for (let i = 0; i <= 28; i++) {
          const s = -layout.totalSpanU * 0.5 + layout.totalSpanU * (i / 28);
          const u = (((cfg.pitCenterU + s) % 1) + 1) % 1;
          const p = activeCurve.getPointAt(u);
          refPts.push(new THREE.Vector3(p.x, p.y - 0.14, p.z));
        }
        const refGeo = new THREE.BufferGeometry().setFromPoints(refPts);
        const refMat = new THREE.LineBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.5,
        });
        overlayDisposables.push(refGeo, refMat);
        group.add(new THREE.Line(refGeo, refMat));

        // 3. 10 numbered pit stall boxes (1..10) evenly spaced along the yellow line
        for (let i = 0; i < layout.stalls.length; i++) {
          const st = layout.stalls[i];
          const isPlayerBox = i === 4;
          const pad = new THREE.Mesh(boxGeo, isPlayerBox ? playerPadMat : normalPadMat);
          pad.position.set(st.position.x, st.groundY + 0.16, st.position.z);
          _xAxis.crossVectors(_up, st.tangent).normalize();
          _yAxis.crossVectors(st.tangent, _xAxis).normalize();
          _lookMat.makeBasis(_xAxis, _yAxis, st.tangent);
          pad.quaternion.setFromRotationMatrix(_lookMat);
          pad.renderOrder = 9;
          group.add(pad);

          const badge = createNumberSprite(i + 1, isPlayerBox);
          badge.sprite.position.set(st.position.x, st.groundY + 2.8, st.position.z);
          overlayDisposables.push(badge);
          group.add(badge.sprite);
        }

        scene.add(group);
        overlayGroup = group;

        // Park test car at player box #5 when not running pit stop preview
        testCar.group.visible = true;
        if (!isTestingRef.current) {
          const st5 = layout.stalls[4];
          placeCarBasis(st5.position, st5.tangent);
        }
      }

      // Render smooth Track Edge White Lines & Curb Limit ribbons (2-pass Chaikin + CatmullRom every 0.5m)
      const ed = edgesDataRef.current;
      const hasAnyEdgeRibbon =
        (ed.leftEdgePoints?.length ?? 0) >= 2 ||
        (ed.rightEdgePoints?.length ?? 0) >= 2 ||
        (ed.curbLimitPoints?.length ?? 0) >= 2;
      if (hasAnyEdgeRibbon) {
        const whiteLineMat = new THREE.MeshStandardMaterial({
          color: 0xe6e8ec,
          roughness: 0.85,
          metalness: 0.0,
          side: THREE.DoubleSide,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        });
        overlayDisposables.push(whiteLineMat);

        const renderWhiteEdge = (edgePts: EdgePointTuple[] | undefined, closed: boolean) => {
          if (!edgePts || edgePts.length < 2) return;
          const samples = buildSmoothEdgeSamples(edgePts, closed, sampleGlbY, 0.5, 0.015);
          const geo = buildEdgeRibbonGeometry(samples, closed, 0.18);
          if (!geo) return;
          overlayDisposables.push(geo);
          const mesh = new THREE.Mesh(geo, whiteLineMat);
          mesh.renderOrder = 14;
          group.add(mesh);
        };

        renderWhiteEdge(ed.leftEdgePoints, Boolean(ed.leftEdgeClosed));
        renderWhiteEdge(ed.rightEdgePoints, Boolean(ed.rightEdgeClosed));

        if (ed.curbLimitPoints && ed.curbLimitPoints.length >= 2) {
          const curbTex = createCurbStripeTexture();
          const curbMat = new THREE.MeshStandardMaterial({
            map: curbTex,
            roughness: 0.8,
            metalness: 0.0,
            side: THREE.DoubleSide,
            polygonOffset: true,
            polygonOffsetFactor: -2,
            polygonOffsetUnits: -2,
          });
          overlayDisposables.push(curbTex, curbMat);
          const curbStrokes = splitIntoStrokes(ed.curbLimitPoints, ed.curbStrokeLengths);
          for (const st of curbStrokes) {
            if (st.length < 2) continue;
            const samples = buildSmoothEdgeSamples(st, false, sampleGlbY, 0.5, 0.02);
            const geo = buildEdgeRibbonGeometry(samples, false, 0.45);
            if (!geo) continue;
            overlayDisposables.push(geo);
            const mesh = new THREE.Mesh(geo, curbMat);
            mesh.renderOrder = 13;
            group.add(mesh);
          }
        }
      }

      if (snapCamera) {
        const dist = Math.max(46, currentLayoutSpanM * 0.88);
        const sideSign = -cfg.pitSide;
        _desiredTarget.copy(currentLayoutCenter);
        _desiredCamPos
          .copy(currentLayoutCenter)
          .addScaledVector(currentLayoutRight, sideSign * dist * 0.55)
          .addScaledVector(currentLayoutForward, -dist * 0.25);
        _desiredCamPos.y = currentLayoutCenter.y + dist * 0.62;
        camera.position.copy(_desiredCamPos);
        controls.target.copy(_desiredTarget);
        controls.update();
        camTransitionActive = false;
      }
    };

    const triggerSmoothCenter = () => {
      const cfg = configRef.current;
      const dist = Math.max(46, currentLayoutSpanM * 0.88);
      const sideSign = -cfg.pitSide;
      _desiredTarget.copy(currentLayoutCenter);
      _desiredCamPos
        .copy(currentLayoutCenter)
        .addScaledVector(currentLayoutRight, sideSign * dist * 0.55)
        .addScaledVector(currentLayoutForward, -dist * 0.25);
      _desiredCamPos.y = currentLayoutCenter.y + dist * 0.62;
      camTransitionActive = true;
    };

    rebuildOverlayFnRef.current = rebuildOverlay;
    centerCameraFnRef.current = triggerSmoothCenter;

    let disposed = false;
    const def = GLB_TRACKS[trackKey];
    abortCtrl = new AbortController();
    setLoadStatus({
      phase: 'CHECKING_CACHE',
      trackLabel: def.label,
      progress: 0,
      loadedMB: 0,
      totalMB: def.approxSizeMB,
      fromCache: false,
    });

    loadAndPrepareGlbTrack(
      def,
      isSoftwareGl ? 'LOW' : 'MEDIUM',
      maxAniso,
      abortCtrl.signal,
      (status) => {
        if (!disposed) setLoadStatus(status);
      }
    )
      .then((loaded) => {
        if (disposed) {
          loaded.dispose();
          return;
        }
        activeGlb = loaded;
        const { rotatedCurve } = rotateGlbCurveToLongestStraight(
          loaded.curve,
          loaded,
          def.key
        );
        activeCurve = rotatedCurve;
        loaded.root.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.castShadow = false;
            obj.receiveShadow = true;
          }
        });
        scene.add(loaded.root);
        rebuildOverlay(true);
      })
      .catch((err) => {
        if (disposed || (err instanceof DOMException && err.name === 'AbortError')) return;
        setLoadStatus({
          phase: 'FALLBACK',
          trackLabel: def.label,
          progress: 100,
          loadedMB: 0,
          totalMB: def.approxSizeMB,
          fromCache: false,
          errorMessage: err instanceof Error ? err.message : 'Errore caricamento .glb',
        });
      });

    let frameId = 0;
    let lastTime = performance.now();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      if (camTransitionActive) {
        const alpha = 1 - Math.exp(-6.5 * dt);
        camera.position.lerp(_desiredCamPos, alpha);
        controls.target.lerp(_desiredTarget, alpha);
        if (
          camera.position.distanceTo(_desiredCamPos) < 0.35 &&
          controls.target.distanceTo(_desiredTarget) < 0.35
        ) {
          camera.position.copy(_desiredCamPos);
          controls.target.copy(_desiredTarget);
          camTransitionActive = false;
        }
      }

      controls.update();

      // Animate test car looping smoothly along Green -> Yellow -> Stop at #5 -> Yellow -> Red
      if (isTestingRef.current && activeCurve && activeGlb) {
        const anim = testAnimRef.current;
        const drawn = drawnPitDataRef.current;
        if (drawn && drawn.orderedPoints.length >= 2) {
          testCar.group.visible = true;
          const stall5T = drawn.stallTs[4];
          if (anim.phase === 'ENTRY') {
            anim.t += dt / 3.4;
            const ease = Math.min(1, anim.t);
            const t = THREE.MathUtils.lerp(0, stall5T, ease);
            drawn.curve.getPointAt(t, _carPos);
            drawn.curve.getTangentAt(t, _carTan);
            placeCarBasis(_carPos, _carTan);
            testCar.wheels.forEach((w) => {
              w.rotation.x += dt * 12;
            });
            if (anim.t >= 1) {
              anim.phase = 'STOP';
              anim.t = 0;
            }
          } else if (anim.phase === 'STOP') {
            anim.t += dt;
            drawn.curve.getPointAt(stall5T, _carPos);
            drawn.curve.getTangentAt(stall5T, _carTan);
            placeCarBasis(_carPos, _carTan);
            if (anim.t >= 1.8) {
              anim.phase = 'EXIT';
              anim.t = 0;
            }
          } else {
            anim.t += dt / 3.0;
            const ease = Math.min(1, anim.t);
            const t = THREE.MathUtils.lerp(stall5T, 1, ease);
            drawn.curve.getPointAt(t, _carPos);
            drawn.curve.getTangentAt(t, _carTan);
            placeCarBasis(_carPos, _carTan);
            testCar.wheels.forEach((w) => {
              w.rotation.x += dt * 14;
            });
            if (anim.t >= 1) {
              anim.phase = 'ENTRY';
              anim.t = 0;
            }
          }
        } else {
          const cfg = configRef.current;
          const startS = -(cfg.pitLengthU * 0.5 + cfg.rampLengthU);
          const endS = cfg.pitLengthU * 0.5 + cfg.rampLengthU;

          if (anim.phase === 'ENTRY') {
            anim.t += dt / 3.4;
            const ease = Math.min(1, anim.t);
            const s = THREE.MathUtils.lerp(startS, currentStall5OffsetS, ease);
            sampleCustomPitPathAtOffset(activeCurve, cfg, s, _carPos, _carTan, _carRight, sampleGlbY);
            placeCarBasis(_carPos, _carTan);
            testCar.wheels.forEach((w) => {
              w.rotation.x += dt * 12;
            });
            if (anim.t >= 1) {
              anim.phase = 'STOP';
              anim.t = 0;
            }
          } else if (anim.phase === 'STOP') {
            anim.t += dt;
            sampleCustomPitPathAtOffset(
              activeCurve,
              cfg,
              currentStall5OffsetS,
              _carPos,
              _carTan,
              _carRight,
              sampleGlbY
            );
            placeCarBasis(_carPos, _carTan);
            if (anim.t >= 1.8) {
              anim.phase = 'EXIT';
              anim.t = 0;
            }
          } else {
            anim.t += dt / 3.0;
            const ease = Math.min(1, anim.t);
            const s = THREE.MathUtils.lerp(currentStall5OffsetS, endS, ease);
            sampleCustomPitPathAtOffset(activeCurve, cfg, s, _carPos, _carTan, _carRight, sampleGlbY);
            placeCarBasis(_carPos, _carTan);
            testCar.wheels.forEach((w) => {
              w.rotation.x += dt * 14;
            });
            if (anim.t >= 1) {
              anim.phase = 'ENTRY';
              anim.t = 0;
            }
          }
        }
      }

      renderer.render(scene, camera);

      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    };

    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = Math.max(120, entry.contentRect.width);
      const h = Math.max(120, entry.contentRect.height);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    tick();

    return () => {
      disposed = true;
      abortCtrl?.abort();
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ro.disconnect();
      controls.removeEventListener('start', cancelCamTransition);
      controls.dispose();
      controlsRef.current = null;
      rendererDomRef.current = null;
      drawnPitDataRef.current = null;
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointercancel', onPointerCancel);
      renderer.domElement.removeEventListener('webglcontextlost', onLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onRestored);
      clearOverlay();
      testCar.dispose();
      if (activeGlb) {
        scene.remove(activeGlb.root);
        activeGlb.dispose();
        activeGlb = null;
      }
      envTex.dispose();
      renderer.dispose();
      rebuildOverlayFnRef.current = null;
      centerCameraFnRef.current = null;
    };
  }, [trackKey]);

  const isLoading =
    loadStatus.phase === 'CHECKING_CACHE' ||
    loadStatus.phase === 'DOWNLOADING' ||
    loadStatus.phase === 'PARSING';

  return (
    <div className="fixed inset-0 z-[120] w-screen h-screen bg-zinc-950 text-zinc-100 overflow-hidden select-none">
      {/* Isolated full-bleed WebGL Canvas mount */}
      <div ref={mountRef} className="w-full h-full" />

      {/* Top Toolbar */}
      <header className="absolute top-0 left-0 right-0 z-20 flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-zinc-950/92 border-b border-white/12">
        <div className="flex items-center gap-3 min-w-0">
          <span className="font-display text-lg font-bold tracking-wide text-white whitespace-nowrap shrink-0">
            Editor Box 3D
          </span>
          <select
            value={trackKey}
            onChange={(e) => handleSelectTrack(e.target.value as GlbTrackKey)}
            className="bg-zinc-900 border border-white/20 rounded-lg px-3 py-1.5 text-xs font-medium text-white focus:outline-none focus:border-amber-400 cursor-pointer max-w-[260px]"
          >
            {GLB_TRACK_ORDER.map((key) => {
              const saved = Boolean(savedConfigs[key]) || (savedPointsMap[key]?.length ?? 0) >= 2;
              return (
                <option key={key} value={key} className="bg-zinc-950 text-white">
                  {saved ? '✓ ' : ''}
                  {GLB_TRACKS[key].label} ({GLB_TRACKS[key].country})
                </option>
              );
            })}
          </select>
          <span className="text-xs text-zinc-400 font-mono tabular-nums whitespace-nowrap hidden sm:inline">
            {savedCount} / {GLB_TRACK_ORDER.length} salvati
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={handleSaveCurrent}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              saveFeedback
                ? 'bg-emerald-600 text-white border border-emerald-400'
                : 'bg-amber-500 hover:bg-amber-400 text-zinc-950'
            }`}
          >
            {saveFeedback ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
            {saveFeedback ? 'Circuito Salvato' : 'Salva Circuito'}
          </button>

          <button
            onClick={handleToggleTestPit}
            disabled={isLoading || loadStatus.phase === 'FALLBACK'}
            className={`px-3 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
              isTestingPit
                ? 'bg-rose-600 hover:bg-rose-500 border-rose-400 text-white'
                : 'bg-zinc-900 hover:bg-zinc-800 border-white/15 text-zinc-100'
            }`}
          >
            {isTestingPit ? (
              <>
                <Square className="w-3.5 h-3.5 fill-current" />
                Ferma Test
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5 fill-current" />
                Testa Pit Stop
              </>
            )}
          </button>

          <button
            onClick={handleCopyCode}
            className={`px-3 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              copyFeedback
                ? 'bg-emerald-600 border-emerald-400 text-white'
                : 'bg-zinc-900 hover:bg-zinc-800 border-white/15 text-zinc-100'
            }`}
          >
            {copyFeedback ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copyFeedback ? 'Codice Copiato' : 'Copia Codice Definitivo'}
          </button>

          <button
            onClick={onClose}
            className="px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-white/15 text-xs font-semibold text-zinc-200 hover:text-white flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            Chiudi
          </button>
        </div>
      </header>

      {/* Active Draw Mode Phase Selector (Ingresso / Corsia Box / Uscita) */}
      {isDrawMode && (
        <div className="absolute bottom-16 left-1/2 -translate-x-1/2 z-20 flex flex-wrap items-center justify-center gap-2 px-3 py-2 rounded-xl bg-zinc-950/95 border border-white/20 shadow-xl">
          <button
            onClick={() => setDrawPhase('entry')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 border transition-colors whitespace-nowrap cursor-pointer ${
              drawPhase === 'entry'
                ? 'bg-emerald-600 border-emerald-300 text-white shadow'
                : 'bg-zinc-900 border-white/15 text-emerald-300 hover:bg-zinc-800'
            }`}
          >
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
            Ingresso ({phaseCounts.entry})
          </button>

          <button
            onClick={() => setDrawPhase('pit')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 border transition-colors whitespace-nowrap cursor-pointer ${
              drawPhase === 'pit'
                ? 'bg-yellow-500 border-yellow-200 text-zinc-950 shadow'
                : 'bg-zinc-900 border-white/15 text-yellow-300 hover:bg-zinc-800'
            }`}
          >
            <span className="w-2.5 h-2.5 rounded-full bg-yellow-400" />
            Corsia Box ({phaseCounts.pit})
          </button>

          <button
            onClick={() => setDrawPhase('exit')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 border transition-colors whitespace-nowrap cursor-pointer ${
              drawPhase === 'exit'
                ? 'bg-red-600 border-red-300 text-white shadow'
                : 'bg-zinc-900 border-white/15 text-red-300 hover:bg-zinc-800'
            }`}
          >
            <span className="w-2.5 h-2.5 rounded-full bg-red-400" />
            Uscita ({phaseCounts.exit})
          </button>

          <span className="hidden md:inline text-[11px] text-zinc-400 pl-1 whitespace-nowrap">
            1 dito piazza punti · 2 dita sposta/zoom
          </span>
        </div>
      )}

      {/* Bottom-Left Quick Camera Focus + Tap-to-Draw Controls + Compact Guide Legend */}
      <div className="absolute bottom-4 left-4 right-4 z-20 flex flex-wrap items-center gap-2 pointer-events-none">
        <div className="flex flex-wrap items-center gap-2 pointer-events-auto">
          <button
            onClick={() => centerCameraFnRef.current?.()}
            className="px-3 py-2 rounded-lg bg-zinc-950/92 hover:bg-zinc-900 border border-white/15 text-xs font-semibold text-white flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Crosshair className="w-3.5 h-3.5 text-amber-400" />
            Centra sui Box
          </button>

          <button
            onClick={handleToggleDrawMode}
            disabled={isLoading || loadStatus.phase === 'FALLBACK'}
            className={`px-3 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors disabled:opacity-50 ${
              isDrawMode
                ? 'bg-emerald-600 hover:bg-emerald-500 border-emerald-300 text-white'
                : 'bg-amber-500 hover:bg-amber-400 border-amber-300 text-zinc-950'
            }`}
          >
            <Pencil className="w-3.5 h-3.5" />
            {isDrawMode ? 'Disegno Attivo (Stop)' : 'Disegna con Tocco'}
          </button>

          <button
            onClick={handleUndoPoint}
            disabled={customPoints.length === 0}
            className="px-2.5 py-2 rounded-lg bg-zinc-950/92 hover:bg-zinc-900 border border-white/15 text-xs font-semibold text-zinc-200 hover:text-white flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-40"
          >
            <Undo2 className="w-3.5 h-3.5" />
            Annulla Ultimo Punto
          </button>

          <button
            onClick={handleClearPoints}
            disabled={customPoints.length === 0}
            className="px-2.5 py-2 rounded-lg bg-zinc-950/92 hover:bg-zinc-900 border border-white/15 text-xs font-semibold text-rose-300 hover:text-rose-200 flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-40"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Cancella Punti
          </button>

          <span className="px-2.5 py-2 rounded-lg bg-zinc-950/88 border border-white/10 text-[11px] font-mono tabular-nums text-zinc-300 whitespace-nowrap">
            Punti: {customPoints.length}
            {phaseCounts.pit >= 2 ? ' ✓' : ''}
          </span>
        </div>

        <div className="flex items-center gap-3 px-3 py-2 rounded-lg bg-zinc-950/88 border border-white/10 text-[11px] text-zinc-300 pointer-events-auto">
          <span className="flex items-center gap-1.5 whitespace-nowrap">
            <span className="w-2.5 h-1 rounded-xs bg-emerald-500" />
            Ingresso
          </span>
          <span className="flex items-center gap-1.5 whitespace-nowrap">
            <span className="w-2.5 h-1 rounded-xs bg-yellow-400" />
            Corsia Box
          </span>
          <span className="flex items-center gap-1.5 whitespace-nowrap">
            <span className="w-2.5 h-1 rounded-xs bg-red-500" />
            Uscita
          </span>
          <span className="flex items-center gap-1.5 whitespace-nowrap">
            <span className="w-2.5 h-2.5 rounded-xs bg-orange-500" />
            Box #5 Giocatore
          </span>
        </div>
      </div>

      {/* Collapsible Compact Right Panel (ONLY the 5 essential controls) */}
      <aside
        className={`absolute top-16 right-4 z-20 transition-transform duration-200 ${
          panelOpen ? 'translate-x-0' : 'translate-x-[calc(100%+16px)]'
        }`}
      >
        <div className="w-[290px] max-h-[calc(100vh-8.5rem)] overflow-y-auto bg-zinc-950/92 border border-white/15 rounded-xl p-4 space-y-4">
          <div className="flex items-center justify-between border-b border-white/10 pb-2">
            <span className="text-xs font-semibold text-white">Parametri Corsia Box</span>
            <button
              onClick={() => setPanelOpen(false)}
              title="Comprimi pannello"
              className="p-1 rounded-md text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* 1. Lato Box */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-medium text-zinc-300">1. Lato Box</div>
            <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-zinc-900 border border-white/10">
              <button
                onClick={() => updateField('pitSide', -1)}
                className={`py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  config.pitSide === -1
                    ? 'bg-amber-500 text-zinc-950'
                    : 'text-zinc-300 hover:text-white'
                }`}
              >
                Sinistra (-1)
              </button>
              <button
                onClick={() => updateField('pitSide', 1)}
                className={`py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  config.pitSide === 1
                    ? 'bg-amber-500 text-zinc-950'
                    : 'text-zinc-300 hover:text-white'
                }`}
              >
                Destra (+1)
              </button>
            </div>
          </div>

          {/* 2. Distanza Laterale dai Garage */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-medium text-zinc-300">2. Distanza Laterale</span>
              <span className="font-mono tabular-nums text-amber-400 font-semibold">
                {config.pitLateralDist.toFixed(1)} m
              </span>
            </div>
            <input
              type="range"
              min={2.0}
              max={25.0}
              step={0.2}
              value={config.pitLateralDist}
              onChange={(e) => updateField('pitLateralDist', parseFloat(e.target.value))}
              className="w-full accent-amber-400 cursor-pointer"
            />
          </div>

          {/* 3. Posizione Avanti / Indietro */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-medium text-zinc-300">3. Posizione (pitCenterU)</span>
              <span className="font-mono tabular-nums text-amber-400 font-semibold">
                {config.pitCenterU.toFixed(3)}
              </span>
            </div>
            <input
              type="range"
              min={0.0}
              max={1.0}
              step={0.002}
              value={config.pitCenterU}
              onChange={(e) => updateField('pitCenterU', parseFloat(e.target.value))}
              className="w-full accent-amber-400 cursor-pointer"
            />
          </div>

          {/* 4. Lunghezza Fila Garage */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-medium text-zinc-300">4. Lunghezza Box (pitLengthU)</span>
              <span className="font-mono tabular-nums text-amber-400 font-semibold">
                {config.pitLengthU.toFixed(3)}
              </span>
            </div>
            <input
              type="range"
              min={0.02}
              max={0.25}
              step={0.002}
              value={config.pitLengthU}
              onChange={(e) => updateField('pitLengthU', parseFloat(e.target.value))}
              className="w-full accent-amber-400 cursor-pointer"
            />
          </div>

          {/* 5. Raccordo Ingresso / Uscita */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-medium text-zinc-300">5. Raccordo (rampLengthU)</span>
              <span className="font-mono tabular-nums text-amber-400 font-semibold">
                {config.rampLengthU.toFixed(3)}
              </span>
            </div>
            <input
              type="range"
              min={0.01}
              max={0.1}
              step={0.002}
              value={config.rampLengthU}
              onChange={(e) => updateField('rampLengthU', parseFloat(e.target.value))}
              className="w-full accent-amber-400 cursor-pointer"
            />
          </div>

          {/* Bordi Pista & Cordoli (Disegno Libero) */}
          <div className="border-t border-white/15 pt-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-white">🛣️ Bordi Pista &amp; Cordoli</span>
              <span className="text-[10px] font-mono tabular-nums text-zinc-400">
                {(edgesData.leftEdgePoints?.length ?? 0) +
                  (edgesData.rightEdgePoints?.length ?? 0) +
                  (edgesData.curbLimitPoints?.length ?? 0)}{' '}
                pt
              </span>
            </div>

            <div className="grid grid-cols-1 gap-1">
              {(
                [
                  {
                    id: 'left' as const,
                    label: '⬜ Bordo Sinistro',
                    count: edgesData.leftEdgePoints?.length ?? 0,
                    closed: Boolean(edgesData.leftEdgeClosed),
                  },
                  {
                    id: 'right' as const,
                    label: '⬜ Bordo Destro',
                    count: edgesData.rightEdgePoints?.length ?? 0,
                    closed: Boolean(edgesData.rightEdgeClosed),
                  },
                  {
                    id: 'curb' as const,
                    label: '🟥⬜ Cordolo Esterno',
                    count: edgesData.curbLimitPoints?.length ?? 0,
                    closed: false,
                  },
                ]
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setEdgeChannel(item.id)}
                  className={`w-full px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold flex items-center justify-between cursor-pointer transition-colors ${
                    edgeChannel === item.id
                      ? 'bg-zinc-800 border-amber-400 text-white'
                      : 'bg-zinc-900 border-white/10 text-zinc-300 hover:bg-zinc-800/80'
                  }`}
                >
                  <span>{item.label}</span>
                  <span className="font-mono tabular-nums text-[10px] text-amber-300">
                    {item.count}
                    {item.closed ? ' · ↻' : ''}
                  </span>
                </button>
              ))}
            </div>

            <button
              type="button"
              disabled={isLoading || loadStatus.phase === 'FALLBACK'}
              onClick={handleToggleFreehandEdgeMode}
              className={`w-full py-2 px-3 rounded-lg border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50 ${
                isFreehandEdgeMode
                  ? 'bg-emerald-600 hover:bg-emerald-500 border-emerald-300 text-white'
                  : 'bg-sky-600 hover:bg-sky-500 border-sky-300 text-white'
              }`}
            >
              {isFreehandEdgeMode
                ? '✏️ Disegno Libero ATTIVO (Sblocca Camera)'
                : '✏️ Disegno Libero (Blocca Camera)'}
            </button>

            <div className="grid grid-cols-3 gap-1">
              <button
                type="button"
                onClick={handleUndoEdgeStroke}
                className="py-1.5 px-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-white/15 text-[10px] font-semibold text-zinc-200 cursor-pointer"
                title="Annulla ultimo tratto"
              >
                ↩️ Tratto
              </button>
              <button
                type="button"
                disabled={edgeChannel === 'curb'}
                onClick={handleToggleCloseEdgeLoop}
                className="py-1.5 px-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-white/15 text-[10px] font-semibold text-zinc-200 cursor-pointer disabled:opacity-40"
                title="Chiudi o apri anello"
              >
                🔄 Anello
              </button>
              <button
                type="button"
                onClick={handleResetEdgeChannel}
                className="py-1.5 px-1.5 rounded-lg bg-zinc-900 hover:bg-rose-950/80 border border-rose-500/30 text-[10px] font-semibold text-rose-300 cursor-pointer"
                title="Cancella solo questo canale"
              >
                🗑️ Reset
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* Expand tab when panel is collapsed */}
      {!panelOpen && (
        <button
          onClick={() => setPanelOpen(true)}
          className="absolute top-16 right-4 z-20 px-3 py-2 rounded-lg bg-zinc-950/92 hover:bg-zinc-900 border border-white/15 text-xs font-semibold text-white flex items-center gap-1 cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4 text-amber-400" />
          Controlli
        </button>
      )}

      {/* Loading / Error State Overlay */}
      {(isLoading || loadStatus.phase === 'FALLBACK' || contextLost) && (
        <div className="absolute inset-0 z-30 pointer-events-none flex items-center justify-center p-6">
          <div className="pointer-events-auto bg-zinc-950/92 border border-white/15 rounded-xl px-6 py-5 text-center space-y-2 max-w-sm">
            {contextLost ? (
              <>
                <div className="text-sm font-bold text-white">Contesto WebGL interrotto</div>
                <p className="text-xs text-zinc-400">Attendi il ripristino automatico della grafica 3D.</p>
              </>
            ) : loadStatus.phase === 'FALLBACK' ? (
              <>
                <div className="text-sm font-bold text-rose-400">Errore caricamento tracciato</div>
                <p className="text-xs text-zinc-300">
                  {loadStatus.errorMessage ?? 'Impossibile caricare il modello .glb.'}
                </p>
              </>
            ) : (
              <>
                <Loader2 className="w-6 h-6 text-amber-400 animate-spin mx-auto" />
                <div className="text-sm font-bold text-white">{loadStatus.trackLabel}</div>
                <div className="text-xs text-zinc-400 font-mono tabular-nums">
                  {loadStatus.phase === 'PARSING'
                    ? 'Preparazione geometria 3D...'
                    : `Caricamento tracciato · ${Math.round(loadStatus.progress)}%`}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
