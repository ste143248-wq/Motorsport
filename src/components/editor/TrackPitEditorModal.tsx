import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Crosshair,
  Download,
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
import { getMeshMaterialNames } from '../../utils/trackSplineExtractor';
import {
  bridgeFreehandStrokeWithEndpoints,
  buildEdgeRibbonGeometry,
  buildSmoothEdgeSamples,
  deleteAndSplitEdgeNode,
  EdgeChannel,
  EdgePointTuple,
  findClosestOpenStrokeEndpoint,
  findStrokeEndpointSnap,
  loadAllTrackEdges,
  mergeNearestEdgeStrokes,
  mergeTwoEdgeStrokes,
  OpenStrokeEndpointHit,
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

function formatTrackExportEntryParts(
  key: GlbTrackKey,
  configs: Partial<Record<GlbTrackKey, TrackPitConfig>>,
  allPoints: CustomPitPointsMap,
  allEdges: TrackEdgesMap
): { partA: string[]; partB: string[] } | null {
  const cfg = configs[key];
  const pts = allPoints[key];
  const ed = allEdges[key];
  const hasEd = Boolean(
    ed &&
      ((ed.leftEdgePoints?.length ?? 0) >= 2 ||
        (ed.rightEdgePoints?.length ?? 0) >= 2 ||
        (ed.curbLimitPoints?.length ?? 0) >= 2)
  );
  if (!cfg && (!pts || pts.length < 2) && !hasEd) return null;
  const formatTupleList = (arr: EdgePointTuple[]) =>
    arr.map((p) => `[${p[0].toFixed(2)}, ${p[1].toFixed(2)}, ${p[2].toFixed(2)}]`).join(', ');
  const c = cfg ?? DEFAULT_PIT_CONFIG_FALLBACK;
  const partA: string[] = [
    `  ${key}: {`,
    `    pitSide: ${c.pitSide},`,
    `    pitLateralDist: ${c.pitLateralDist.toFixed(2)},`,
    `    pitCenterU: ${c.pitCenterU.toFixed(4)},`,
    `    pitLengthU: ${c.pitLengthU.toFixed(4)},`,
    `    rampLengthU: ${c.rampLengthU.toFixed(4)},`,
  ];
  if (pts && pts.length >= 2) {
    const formattedPts = pts
      .map(
        (p) =>
          `{ pos: [${p.pos[0].toFixed(2)}, ${p.pos[1].toFixed(2)}, ${p.pos[2].toFixed(2)}], phase: '${p.phase}' }`
      )
      .join(', ');
    partA.push(`    customPitPoints: [${formattedPts}],`);
  }
  if (ed?.leftEdgePoints && ed.leftEdgePoints.length >= 2) {
    partA.push(`    leftEdgePoints: [${formatTupleList(ed.leftEdgePoints)}],`);
    if (ed.leftEdgeClosed) partA.push(`    leftEdgeClosed: true,`);
    if (ed.leftStrokeLengths?.length) partA.push(`    leftStrokeLengths: [${ed.leftStrokeLengths.join(', ')}],`);
  }

  const partB: string[] = [];
  if (ed?.rightEdgePoints && ed.rightEdgePoints.length >= 2) {
    partB.push(`    rightEdgePoints: [${formatTupleList(ed.rightEdgePoints)}],`);
    if (ed.rightEdgeClosed) partB.push(`    rightEdgeClosed: true,`);
    if (ed.rightStrokeLengths?.length) partB.push(`    rightStrokeLengths: [${ed.rightStrokeLengths.join(', ')}],`);
  }
  if (ed?.curbLimitPoints && ed.curbLimitPoints.length >= 2) {
    partB.push(`    curbLimitPoints: [${formatTupleList(ed.curbLimitPoints)}],`);
    if (ed.curbStrokeLengths?.length) partB.push(`    curbStrokeLengths: [${ed.curbStrokeLengths.join(', ')}],`);
  }
  partB.push(`  },`);

  return { partA, partB };
}

function formatTrackExportEntryLines(
  key: GlbTrackKey,
  configs: Partial<Record<GlbTrackKey, TrackPitConfig>>,
  allPoints: CustomPitPointsMap,
  allEdges: TrackEdgesMap
): string[] {
  const parts = formatTrackExportEntryParts(key, configs, allPoints, allEdges);
  return parts ? [...parts.partA, ...parts.partB] : [];
}

const EXPORT_HEADER_LINES: readonly string[] = [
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
  const lines: string[] = [...EXPORT_HEADER_LINES];
  for (const key of GLB_TRACK_ORDER) {
    lines.push(...formatTrackExportEntryLines(key, configs, allPoints, allEdges));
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
  const [editorMode, setEditorMode] = useState<'pit' | EdgeChannel>('pit');
  const [edgeChannel, setEdgeChannel] = useState<EdgeChannel>('left');
  const [isFreehandEdgeMode, setIsFreehandEdgeMode] = useState(false);
  const [isMap2DMode, setIsMap2DMode] = useState(false);
  const [drawPhase, setDrawPhase] = useState<PitPointPhase>('entry');
  const [isDrawMode, setIsDrawMode] = useState(false);
  const [panelOpen, setPanelOpen] = useState(true);
  const [isTestingPit, setIsTestingPit] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState(false);
  const [copyFeedback, setCopyFeedback] = useState(false);
  const [downloadFeedback, setDownloadFeedback] = useState(false);
  const [showExportPartsModal, setShowExportPartsModal] = useState(false);
  const [copiedExportItems, setCopiedExportItems] = useState<Record<string, boolean>>({});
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
  const editorModeRef = useRef<'pit' | EdgeChannel>(editorMode);
  const edgeChannelRef = useRef<EdgeChannel>(edgeChannel);
  const isFreehandEdgeModeRef = useRef<boolean>(isFreehandEdgeMode);
  const isMap2DModeRef = useRef<boolean>(isMap2DMode);
  const applyMap2DModeFnRef = useRef<((enabled: boolean) => void) | null>(null);
  const autoGenerateEdgesFnRef = useRef<(() => void) | null>(null);
  const lastInsertedNodeRef = useRef<{ channel: EdgeChannel; strokeIndex: number; index: number } | null>(null);

  configRef.current = config;
  customPointsRef.current = customPoints;
  drawPhaseRef.current = drawPhase;
  isDrawModeRef.current = isDrawMode;
  isTestingRef.current = isTestingPit;
  edgesDataRef.current = edgesData;
  editorModeRef.current = editorMode;
  edgeChannelRef.current = edgeChannel;
  isFreehandEdgeModeRef.current = isFreehandEdgeMode;
  isMap2DModeRef.current = isMap2DMode;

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

  const handleToggleMap2D = useCallback(() => {
    setIsMap2DMode((prev) => {
      const next = !prev;
      if (next) {
        setIsFreehandEdgeMode(false);
      }
      return next;
    });
  }, []);

  const handleAutoGenerateEdges = useCallback(() => {
    autoGenerateEdgesFnRef.current?.();
  }, []);

  const handleSelectEditorMode = useCallback((mode: 'pit' | EdgeChannel) => {
    setEditorMode(mode);
    setIsTestingPit(false);
    testAnimRef.current = { phase: 'ENTRY', t: 0 };
    if (mode === 'pit') {
      setIsFreehandEdgeMode(false);
    } else {
      setIsDrawMode(false);
      setEdgeChannel(mode);
    }
  }, []);

  const handleToggleDrawMode = useCallback(() => {
    setEditorMode('pit');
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
        setEditorMode((cur) => (cur === 'pit' ? edgeChannelRef.current : cur));
      }
      return next;
    });
  }, []);

  const handleUndoEdgeStroke = useCallback(() => {
    const ch = edgeChannelRef.current;
    const lastInserted = lastInsertedNodeRef.current;
    if (lastInserted && lastInserted.channel === ch) {
      lastInsertedNodeRef.current = null;
      setEdgesData((prev) => {
        const ptsKey =
          ch === 'left' ? 'leftEdgePoints' : ch === 'right' ? 'rightEdgePoints' : 'curbLimitPoints';
        const lenKey =
          ch === 'left' ? 'leftStrokeLengths' : ch === 'right' ? 'rightStrokeLengths' : 'curbStrokeLengths';
        const closedKey =
          ch === 'left' ? 'leftEdgeClosed' : ch === 'right' ? 'rightEdgeClosed' : null;
        const src = prev[ptsKey];
        if (!src || lastInserted.index < 0 || lastInserted.index >= src.length) return prev;

        const nextPts = src.slice();
        nextPts.splice(lastInserted.index, 1);

        const closed = closedKey ? Boolean(prev[closedKey]) : false;
        const prevLens = prev[lenKey];
        const patch: Partial<TrackEdgesData> = {
          [ptsKey]: nextPts.length > 0 ? nextPts : undefined,
        };
        if (closedKey && nextPts.length < 3) {
          patch[closedKey] = false;
        }
        if (!closed && prevLens && prevLens.length > 0) {
          const normLens = splitIntoStrokes(src, prevLens).map((s) => s.length);
          const safeSi = Math.max(0, Math.min(normLens.length - 1, lastInserted.strokeIndex));
          normLens[safeSi] = Math.max(0, normLens[safeSi] - 1);
          const filtered = normLens.filter((n) => n > 0);
          patch[lenKey] = filtered.length > 0 ? filtered : undefined;
        } else if (nextPts.length === 0) {
          patch[lenKey] = undefined;
        }
        return {
          ...prev,
          ...patch,
        };
      });
      setSaveFeedback(false);
      return;
    }

    setEdgesData((prev) => {
      const ptsKey =
        ch === 'left' ? 'leftEdgePoints' : ch === 'right' ? 'rightEdgePoints' : 'curbLimitPoints';
      const lenKey =
        ch === 'left' ? 'leftStrokeLengths' : ch === 'right' ? 'rightStrokeLengths' : 'curbStrokeLengths';
      const closedKey =
        ch === 'left' ? 'leftEdgeClosed' : ch === 'right' ? 'rightEdgeClosed' : null;
      const src = prev[ptsKey];
      if (!src || src.length === 0) return prev;

      const closed = closedKey ? Boolean(prev[closedKey]) : false;
      const strokes = closed ? [src] : splitIntoStrokes(src, prev[lenKey]);

      if (strokes.length >= 2) {
        // Delete ONLY the last single drawn stroke; leave all previous strokes untouched
        strokes.pop();
        const nextPts: EdgePointTuple[] = [];
        const nextLens: number[] = [];
        for (const st of strokes) {
          if (st.length === 0) continue;
          for (const p of st) nextPts.push(p);
          nextLens.push(st.length);
        }
        return {
          ...prev,
          [ptsKey]: nextPts.length > 0 ? nextPts : undefined,
          [lenKey]: nextLens.length > 0 ? nextLens : undefined,
        };
      }

      // Single stroke: never wipe the entire line — remove only the last single node/segment
      const nextPts = src.slice(0, -1);
      const patch: Partial<TrackEdgesData> = {
        [ptsKey]: nextPts.length > 0 ? nextPts : undefined,
        [lenKey]:
          !closed && prev[lenKey]?.length && nextPts.length > 0 ? [nextPts.length] : undefined,
      };
      if (closedKey && nextPts.length < 3) {
        patch[closedKey] = false;
      }
      return {
        ...prev,
        ...patch,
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

  const handleMergeNearestEdgeStrokes = useCallback(() => {
    lastInsertedNodeRef.current = null;
    const ch = edgeChannelRef.current;
    setEdgesData((prev) => {
      const ptsKey =
        ch === 'left' ? 'leftEdgePoints' : ch === 'right' ? 'rightEdgePoints' : 'curbLimitPoints';
      const lenKey =
        ch === 'left' ? 'leftStrokeLengths' : ch === 'right' ? 'rightStrokeLengths' : 'curbStrokeLengths';
      const closedKey =
        ch === 'left' ? 'leftEdgeClosed' : ch === 'right' ? 'rightEdgeClosed' : null;
      const src = prev[ptsKey];
      if (!src || src.length < 2) return prev;
      const closed = closedKey ? Boolean(prev[closedKey]) : false;
      const merged = mergeNearestEdgeStrokes(src, prev[lenKey], closed);
      if (!merged) return prev;
      return {
        ...prev,
        [ptsKey]: merged.points,
        [lenKey]: merged.strokeLengths,
      };
    });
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

  const handleDownloadTxt = useCallback(() => {
    setCopiedExportItems({});
    setShowExportPartsModal(true);
  }, []);

  const handleCopyExportItem = useCallback(
    async (itemKey: 'header' | 'footer' | GlbTrackKey, part?: 'A' | 'B') => {
      let code = '';
      const copiedKey = part ? `${itemKey}:${part}` : itemKey;
      if (itemKey === 'header') {
        code = EXPORT_HEADER_LINES.join('\n');
      } else if (itemKey === 'footer') {
        code = '};\n';
      } else {
        const latest = {
          ...loadCustomPitConfigs(),
          [trackKey]: configRef.current,
        };
        const latestPoints: CustomPitPointsMap = {
          ...loadCustomPitPoints(),
          ...(customPointsRef.current.length >= 2 ? { [trackKey]: customPointsRef.current } : {}),
        };
        const ed = edgesDataRef.current;
        const hasCurrentEdges =
          (ed.leftEdgePoints?.length ?? 0) >= 2 ||
          (ed.rightEdgePoints?.length ?? 0) >= 2 ||
          (ed.curbLimitPoints?.length ?? 0) >= 2;
        const latestEdges: TrackEdgesMap = {
          ...loadAllTrackEdges(),
          ...(hasCurrentEdges ? { [trackKey]: ed } : {}),
        };
        const parts = formatTrackExportEntryParts(itemKey, latest, latestPoints, latestEdges);
        if (parts) {
          if (part === 'A') {
            code = parts.partA.join('\n');
          } else if (part === 'B') {
            code = parts.partB.join('\n');
          } else {
            code = [...parts.partA, ...parts.partB].join('\n');
          }
        }
      }
      if (!code) return;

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
        setCopiedExportItems((prev) => ({ ...prev, [copiedKey]: true }));
        setDownloadFeedback(true);
        window.setTimeout(() => setDownloadFeedback(false), 2600);
      }
    },
    [trackKey]
  );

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

  // Switch camera, lighting & fog seamlessly when toggling 2D orthographic map view
  useEffect(() => {
    applyMap2DModeFnRef.current?.(isMap2DMode);
  }, [isMap2DMode]);

  // Lock OrbitControls in 2D Map mode or Freehand Edge mode; keep 2-finger pan/zoom in 3D pit tap mode
  useEffect(() => {
    const controls = controlsRef.current;
    const lockControls = isFreehandEdgeMode || isMap2DMode;
    if (controls) {
      controls.enabled = !lockControls;
      controls.enableRotate = !isDrawMode && !lockControls;
      controls.enableZoom = !lockControls;
      controls.enablePan = !lockControls;
      controls.touches.ONE = isDrawMode || lockControls ? null : THREE.TOUCH.ROTATE;
      controls.touches.TWO = lockControls ? null : THREE.TOUCH.DOLLY_PAN;
      controls.mouseButtons.LEFT = isDrawMode || lockControls ? null : THREE.MOUSE.ROTATE;
      controls.mouseButtons.MIDDLE = THREE.MOUSE.DOLLY;
      controls.mouseButtons.RIGHT = THREE.MOUSE.PAN;
    }
    if (rendererDomRef.current) {
      const drawingCursor = isDrawMode || isFreehandEdgeMode || (isMap2DMode && editorMode !== 'pit');
      rendererDomRef.current.style.cursor = drawingCursor ? 'crosshair' : 'grab';
      rendererDomRef.current.style.touchAction = lockControls ? 'none' : '';
    }
  }, [isDrawMode, isFreehandEdgeMode, isMap2DMode, editorMode]);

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
    const baseFog = new THREE.FogExp2('#202733', 0.00032);
    scene.fog = baseFog;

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

    // True top-down 90° orthographic camera for Google Maps / S Pen tracing
    let orthoViewHalfH = 55;
    const orthoCenter = new THREE.Vector3(0, 0, 0);
    const orthoCamera = new THREE.OrthographicCamera(
      -orthoViewHalfH * (width / height),
      orthoViewHalfH * (width / height),
      orthoViewHalfH,
      -orthoViewHalfH,
      0.5,
      4500
    );
    orthoCamera.up.set(0, 0, -1);

    const updateOrthoFrustum = (wOverride?: number, hOverride?: number) => {
      const cw = wOverride ?? (renderer.domElement.clientWidth || width);
      const ch = hOverride ?? (renderer.domElement.clientHeight || height);
      const aspect = Math.max(0.25, cw / Math.max(1, ch));
      orthoCamera.left = -orthoViewHalfH * aspect;
      orthoCamera.right = orthoViewHalfH * aspect;
      orthoCamera.top = orthoViewHalfH;
      orthoCamera.bottom = -orthoViewHalfH;
      orthoCamera.updateProjectionMatrix();
    };

    const syncOrthoCamera = (wOverride?: number, hOverride?: number) => {
      orthoCamera.position.set(orthoCenter.x, orthoCenter.y + 450, orthoCenter.z);
      orthoCamera.up.set(0, 0, -1);
      orthoCamera.lookAt(orthoCenter.x, orthoCenter.y, orthoCenter.z);
      updateOrthoFrustum(wOverride, hOverride);
    };

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    const initLocked = isFreehandEdgeModeRef.current || isMap2DModeRef.current;
    controls.enabled = !initLocked;
    controls.enableRotate = !isDrawModeRef.current && !initLocked;
    controls.enableZoom = !initLocked;
    controls.enablePan = !initLocked;
    controls.touches.ONE = isDrawModeRef.current || initLocked ? null : THREE.TOUCH.ROTATE;
    controls.touches.TWO = initLocked ? null : THREE.TOUCH.DOLLY_PAN;
    controls.mouseButtons.LEFT = isDrawModeRef.current || initLocked ? null : THREE.MOUSE.ROTATE;
    controls.mouseButtons.MIDDLE = THREE.MOUSE.DOLLY;
    controls.mouseButtons.RIGHT = THREE.MOUSE.PAN;
    controls.minDistance = 6;
    controls.maxDistance = 650;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.screenSpacePanning = true;
    controlsRef.current = controls;
    rendererDomRef.current = renderer.domElement;
    renderer.domElement.style.cursor =
      isDrawModeRef.current || isFreehandEdgeModeRef.current || (isMap2DModeRef.current && editorModeRef.current !== 'pit')
        ? 'crosshair'
        : 'grab';
    renderer.domElement.style.touchAction = initLocked ? 'none' : '';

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

    const freehandStrokeActive = {
      active: false,
      pointerId: -1,
      pointerType: 'mouse',
      startedAt: 0,
      lastPt: new THREE.Vector3(),
      lastHoverPt: new THREE.Vector3(),
      count: 0,
      startSnap: null as OpenStrokeEndpointHit | null,
    };
    interface ControlNodeHandle {
      mesh: THREE.Mesh;
      channel: EdgeChannel;
      index: number;
    }
    interface EdgeRibbonPickSegment {
      channel: EdgeChannel;
      strokeIndex: number;
      ax: number;
      az: number;
      bx: number;
      bz: number;
    }
    let controlNodeHandles: ControlNodeHandle[] = [];
    let edgeRibbonPickSegments: EdgeRibbonPickSegment[] = [];
    const nodeDrag = {
      active: false,
      pointerId: -1,
      pointerType: 'mouse',
      channel: 'left' as EdgeChannel,
      index: -1,
      mesh: null as THREE.Mesh | null,
      rafPending: false,
      pendingTuple: null as EdgePointTuple | null,
      lastTuple: null as EdgePointTuple | null,
      startX: 0,
      startY: 0,
      moved: false,
    };
    let lastNodeTap: {
      channel: EdgeChannel;
      index: number;
      time: number;
      x: number;
      y: number;
    } | null = null;
    const _projVec = new THREE.Vector3();
    const mapTouchPointers = new Map<number, { x: number; y: number }>();
    let mapPinchState: { prevMidX: number; prevMidY: number; prevDist: number } | null = null;
    let mapMousePan: { pointerId: number; lastX: number; lastY: number } | null = null;

    const raycastAsphaltPoint = (clientX: number, clientY: number): THREE.Vector3 | null => {
      if (!activeGlb) return null;
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, isMap2DModeRef.current ? orthoCamera : camera);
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

    const finishFreehandStroke = (releasePt?: THREE.Vector3 | null) => {
      if (!freehandStrokeActive.active) return;
      const addedCount = freehandStrokeActive.count;
      const startSnap = freehandStrokeActive.startSnap;
      const finalPt = releasePt ?? freehandStrokeActive.lastHoverPt;
      const endTuple: EdgePointTuple = [
        Math.round(finalPt.x * 100) / 100,
        Math.round(finalPt.y * 100) / 100,
        Math.round(finalPt.z * 100) / 100,
      ];
      freehandStrokeActive.active = false;
      freehandStrokeActive.pointerId = -1;
      freehandStrokeActive.count = 0;
      freehandStrokeActive.startSnap = null;
      if (addedCount > 0) {
        const ch = edgeChannelRef.current;
        lastInsertedNodeRef.current = null;
        setEdgesData((prev) => {
          const ptsKey =
            ch === 'left' ? 'leftEdgePoints' : ch === 'right' ? 'rightEdgePoints' : 'curbLimitPoints';
          const lenKey =
            ch === 'left' ? 'leftStrokeLengths' : ch === 'right' ? 'rightStrokeLengths' : 'curbStrokeLengths';
          const closedKey =
            ch === 'left' ? 'leftEdgeClosed' : ch === 'right' ? 'rightEdgeClosed' : null;
          const allPts = prev[ptsKey] ?? [];
          const splitAt = Math.max(0, allPts.length - addedCount);
          const prevPts = allPts.slice(0, splitAt);
          const newStroke = allPts.slice(splitAt);
          const wasClosed = closedKey ? Boolean(prev[closedKey]) : false;

          const isCurbChannel = ch === 'curb';
          const endSnap = isCurbChannel
            ? null
            : findClosestOpenStrokeEndpoint(prevPts, prev[lenKey], wasClosed, endTuple, 3.0);

          const result = bridgeFreehandStrokeWithEndpoints(
            prevPts,
            prev[lenKey],
            wasClosed,
            newStroke,
            isCurbChannel ? null : startSnap,
            endSnap,
            closedKey !== null
          );

          return {
            ...prev,
            [ptsKey]: result.points,
            [lenKey]: result.strokeLengths,
            ...(closedKey ? { [closedKey]: result.closed } : {}),
          };
        });
        setSaveFeedback(false);
      }
    };

    const rollbackFreehandStroke = () => {
      if (!freehandStrokeActive.active) return;
      const dropCount = freehandStrokeActive.count;
      freehandStrokeActive.active = false;
      freehandStrokeActive.pointerId = -1;
      freehandStrokeActive.count = 0;
      freehandStrokeActive.startSnap = null;
      if (dropCount > 0) {
        const ch = edgeChannelRef.current;
        setEdgesData((prev) => {
          const ptsKey =
            ch === 'left' ? 'leftEdgePoints' : ch === 'right' ? 'rightEdgePoints' : 'curbLimitPoints';
          const current = prev[ptsKey] ?? [];
          const trimmed = current.slice(0, Math.max(0, current.length - dropCount));
          return {
            ...prev,
            [ptsKey]: trimmed.length > 0 ? trimmed : undefined,
          };
        });
      }
    };

    const getMap2DMetersPerPx = (): number => {
      const rect = renderer.domElement.getBoundingClientRect();
      return (orthoCamera.top - orthoCamera.bottom) / Math.max(1, rect.height);
    };

    const startPinchFromMapPointers = () => {
      const pts = Array.from(mapTouchPointers.values());
      if (pts.length < 2) {
        mapPinchState = null;
        return;
      }
      mapPinchState = {
        prevMidX: (pts[0].x + pts[1].x) * 0.5,
        prevMidY: (pts[0].y + pts[1].y) * 0.5,
        prevDist: Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y),
      };
    };

    const findControlNodeAtScreenPos = (
      clientX: number,
      clientY: number,
      isTouch: boolean
    ): ControlNodeHandle | null => {
      if (controlNodeHandles.length === 0) return null;
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      const activeCam = isMap2DModeRef.current ? orthoCamera : camera;
      const hitRadiusPx = isTouch ? 26 : 22;
      let best: ControlNodeHandle | null = null;
      let bestDistSq = hitRadiusPx * hitRadiusPx;
      const isCurbActive = edgeChannelRef.current === 'curb';
      for (let i = 0; i < controlNodeHandles.length; i++) {
        const h = controlNodeHandles[i];
        // Total protection of red boundary lines while editing Cordolo Esterno
        if (isCurbActive && h.channel !== 'curb') continue;
        _projVec.copy(h.mesh.position).project(activeCam);
        if (_projVec.z < -1 || _projVec.z > 1) continue;
        const sx = rect.left + (_projVec.x * 0.5 + 0.5) * rect.width;
        const sy = rect.top + (-_projVec.y * 0.5 + 0.5) * rect.height;
        const dx = clientX - sx;
        const dy = clientY - sy;
        const dSq = dx * dx + dy * dy;
        if (dSq <= bestDistSq) {
          bestDistSq = dSq;
          best = h;
        }
      }
      return best;
    };

    const getEdgeChannelKeys = (ch: EdgeChannel) => {
      if (ch === 'left') {
        return {
          ptsKey: 'leftEdgePoints' as const,
          lenKey: 'leftStrokeLengths' as const,
          closedKey: 'leftEdgeClosed' as const,
        };
      }
      if (ch === 'right') {
        return {
          ptsKey: 'rightEdgePoints' as const,
          lenKey: 'rightStrokeLengths' as const,
          closedKey: 'rightEdgeClosed' as const,
        };
      }
      return {
        ptsKey: 'curbLimitPoints' as const,
        lenKey: 'curbStrokeLengths' as const,
        closedKey: null,
      };
    };

    const isEdgeEditPointerAllowed = (e: PointerEvent): boolean =>
      e.pointerType === 'pen' || (e.pointerType === 'mouse' && e.button === 0);

    const findNearestEdgeSegmentInsert = (
      hp: THREE.Vector3,
      maxDistM = 2.5
    ): { channel: EdgeChannel; strokeIndex: number; insertIndex: number } | null => {
      if (edgeRibbonPickSegments.length === 0) return null;
      const activeCh = edgeChannelRef.current;
      let bestSeg: EdgeRibbonPickSegment | null = null;
      let bestScore = maxDistM * maxDistM;
      let bestHitX = hp.x;
      let bestHitZ = hp.z;

      for (let i = 0; i < edgeRibbonPickSegments.length; i++) {
        const seg = edgeRibbonPickSegments[i];
        // Total protection of red boundary lines while editing Cordolo Esterno
        if (activeCh === 'curb' && seg.channel !== 'curb') continue;
        const abx = seg.bx - seg.ax;
        const abz = seg.bz - seg.az;
        const abLenSq = abx * abx + abz * abz;
        let t = 0;
        if (abLenSq > 1e-6) {
          t = ((hp.x - seg.ax) * abx + (hp.z - seg.az) * abz) / abLenSq;
          if (t < 0) t = 0;
          else if (t > 1) t = 1;
        }
        const cx = seg.ax + abx * t;
        const cz = seg.az + abz * t;
        const dx = hp.x - cx;
        const dz = hp.z - cz;
        const dSq = dx * dx + dz * dz;
        if (dSq > maxDistM * maxDistM) continue;
        // Slight preference for the currently active channel when lines overlap
        const score = seg.channel === activeCh ? dSq * 0.85 : dSq;
        if (score < bestScore) {
          bestScore = score;
          bestSeg = seg;
          bestHitX = cx;
          bestHitZ = cz;
        }
      }
      if (!bestSeg) return null;

      const ed = edgesDataRef.current;
      const { ptsKey, lenKey, closedKey } = getEdgeChannelKeys(bestSeg.channel);
      const pts = ed[ptsKey];
      if (!pts || pts.length < 2) return null;
      const closed = closedKey ? Boolean(ed[closedKey]) : false;
      const strokes = closed ? [pts] : splitIntoStrokes(pts, ed[lenKey]);
      const st = strokes[bestSeg.strokeIndex];
      if (!st || st.length < 2) return null;

      let globalOffset = 0;
      for (let si = 0; si < bestSeg.strokeIndex; si++) {
        globalOffset += strokes[si].length;
      }

      const segCount = closed && st.length >= 3 ? st.length : st.length - 1;
      let bestLocalIdx = 0;
      let bestDetour = Infinity;
      for (let i = 0; i < segCount; i++) {
        const a = st[i];
        const b = st[(i + 1) % st.length];
        const dAH = Math.hypot(bestHitX - a[0], bestHitZ - a[2]);
        const dHB = Math.hypot(b[0] - bestHitX, b[2] - bestHitZ);
        const dAB = Math.hypot(b[0] - a[0], b[2] - a[2]);
        const detour = dAH + dHB - dAB;
        if (detour < bestDetour) {
          bestDetour = detour;
          bestLocalIdx = i;
        }
      }

      return {
        channel: bestSeg.channel,
        strokeIndex: bestSeg.strokeIndex,
        insertIndex: globalOffset + bestLocalIdx + 1,
      };
    };

    const insertEdgeNodeAt = (
      channel: EdgeChannel,
      strokeIndex: number,
      insertIndex: number,
      tuple: EdgePointTuple
    ) => {
      lastInsertedNodeRef.current = { channel, strokeIndex, index: insertIndex };
      setEdgesData((prev) => {
        const { ptsKey, lenKey, closedKey } = getEdgeChannelKeys(channel);
        const src = prev[ptsKey];
        if (!src || src.length === 0) return prev;
        const clampedIdx = Math.max(0, Math.min(src.length, insertIndex));
        const nextPts = src.slice();
        nextPts.splice(clampedIdx, 0, tuple);

        const closed = closedKey ? Boolean(prev[closedKey]) : false;
        const prevLens = prev[lenKey];
        if (!closed && prevLens && prevLens.length > 0) {
          const normLens = splitIntoStrokes(src, prevLens).map((s) => s.length);
          const safeSi = Math.max(0, Math.min(normLens.length - 1, strokeIndex));
          normLens[safeSi] += 1;
          return {
            ...prev,
            [ptsKey]: nextPts,
            [lenKey]: normLens,
          };
        }
        return {
          ...prev,
          [ptsKey]: nextPts,
        };
      });
      setSaveFeedback(false);
    };

    const deleteEdgeNodeAt = (channel: EdgeChannel, index: number) => {
      setEdgesData((prev) => {
        const { ptsKey, lenKey, closedKey } = getEdgeChannelKeys(channel);
        const src = prev[ptsKey];
        if (!src || index < 0 || index >= src.length) return prev;

        const closed = closedKey ? Boolean(prev[closedKey]) : false;
        const result = deleteAndSplitEdgeNode(src, prev[lenKey], closed, index);
        const patch: Partial<TrackEdgesData> = {
          [ptsKey]: result.points,
          [lenKey]: result.strokeLengths,
        };
        if (closedKey) {
          patch[closedKey] = result.closed;
        }
        return {
          ...prev,
          ...patch,
        };
      });
      setSaveFeedback(false);
    };

    const startNodeDrag = (
      e: PointerEvent,
      channel: EdgeChannel,
      index: number,
      mesh: THREE.Mesh | null
    ) => {
      if (edgeChannelRef.current === 'curb' && channel !== 'curb') return;
      nodeDrag.active = true;
      nodeDrag.pointerId = e.pointerId;
      nodeDrag.pointerType = e.pointerType;
      nodeDrag.channel = channel;
      nodeDrag.index = index;
      nodeDrag.mesh = mesh;
      nodeDrag.pendingTuple = null;
      nodeDrag.lastTuple = null;
      nodeDrag.startX = e.clientX;
      nodeDrag.startY = e.clientY;
      nodeDrag.moved = false;
      controls.enabled = false;
      try {
        renderer.domElement.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    };

    const handleEdgeNodePointerDown = (e: PointerEvent, nodeHit: ControlNodeHandle) => {
      if (edgeChannelRef.current === 'curb' && nodeHit.channel !== 'curb') return;
      const now = performance.now();
      if (
        lastNodeTap &&
        lastNodeTap.channel === nodeHit.channel &&
        lastNodeTap.index === nodeHit.index &&
        now - lastNodeTap.time <= 380 &&
        Math.hypot(e.clientX - lastNodeTap.x, e.clientY - lastNodeTap.y) <= 28
      ) {
        lastNodeTap = null;
        deleteEdgeNodeAt(nodeHit.channel, nodeHit.index);
        return;
      }
      lastNodeTap = {
        channel: nodeHit.channel,
        index: nodeHit.index,
        time: now,
        x: e.clientX,
        y: e.clientY,
      };
      startNodeDrag(e, nodeHit.channel, nodeHit.index, nodeHit.mesh);
    };

    const flushNodeDragUpdate = () => {
      const tuple = nodeDrag.pendingTuple;
      if (!tuple) return;
      nodeDrag.pendingTuple = null;
      const ch = nodeDrag.channel;
      const idx = nodeDrag.index;
      setEdgesData((prev) => {
        const { ptsKey } = getEdgeChannelKeys(ch);
        const src = prev[ptsKey];
        if (!src || idx < 0 || idx >= src.length) return prev;
        const next = src.slice();
        next[idx] = tuple;
        return {
          ...prev,
          [ptsKey]: next,
        };
      });
      setSaveFeedback(false);
    };

    const endNodeDrag = () => {
      if (!nodeDrag.active) return;
      const ch = nodeDrag.channel;
      const idx = nodeDrag.index;
      const finalTuple = nodeDrag.pendingTuple ?? nodeDrag.lastTuple;
      nodeDrag.pendingTuple = null;
      nodeDrag.lastTuple = null;

      if (finalTuple) {
        setEdgesData((prev) => {
          const { ptsKey, lenKey, closedKey } = getEdgeChannelKeys(ch);
          const src = prev[ptsKey];
          if (!src || idx < 0 || idx >= src.length) return prev;
          const updatedPts = src.slice();
          updatedPts[idx] = finalTuple;

          const closed = closedKey ? Boolean(prev[closedKey]) : false;
          const snapHit =
            ch === 'curb'
              ? null
              : findStrokeEndpointSnap(updatedPts, prev[lenKey], closed, idx, finalTuple, 2.5);
          if (snapHit) {
            lastInsertedNodeRef.current = null;
            const merged = mergeTwoEdgeStrokes(
              updatedPts,
              prev[lenKey],
              snapHit.ownStrokeIdx,
              snapHit.ownEnd,
              snapHit.targetStrokeIdx,
              snapHit.targetEnd,
              snapHit.snapPos
            );
            if (merged) {
              return {
                ...prev,
                [ptsKey]: merged.points,
                [lenKey]: merged.strokeLengths,
              };
            }
          }

          return {
            ...prev,
            [ptsKey]: updatedPts,
          };
        });
        setSaveFeedback(false);
      }

      if (nodeDrag.moved) {
        lastNodeTap = null;
      }
      nodeDrag.active = false;
      nodeDrag.pointerId = -1;
      nodeDrag.mesh = null;
      nodeDrag.rafPending = false;
      nodeDrag.moved = false;
      if (!isMap2DModeRef.current && !isFreehandEdgeModeRef.current) {
        controls.enabled = true;
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      const isEdgeChannel = editorModeRef.current !== 'pit';
      const allowEdgeEdit = isEdgeEditPointerAllowed(e);

      // Google Maps style 2D Top-Down Mode:
      // - In edge mode: fingers/palm (touch) strictly pan & pinch-zoom; ONLY S Pen (or desktop left mouse) edits nodes/draws.
      // - In pit mode: existing behavior preserved.
      if (isMap2DModeRef.current) {
        e.preventDefault();

        if (e.pointerType === 'pen') {
          if (!activeGlb) return;
          if (isEdgeChannel) {
            const nodeHit = findControlNodeAtScreenPos(e.clientX, e.clientY, false);
            if (nodeHit) {
              handleEdgeNodePointerDown(e, nodeHit);
              return;
            }
            const hp = raycastAsphaltPoint(e.clientX, e.clientY);
            if (!hp) return;
            const curEd = edgesDataRef.current;
            const activeCh = edgeChannelRef.current;
            const { ptsKey: chPtsKey, lenKey: chLenKey, closedKey: chClosedKey } = getEdgeChannelKeys(
              activeCh
            );
            const startSnap =
              activeCh === 'curb'
                ? null
                : findClosestOpenStrokeEndpoint(
                    curEd[chPtsKey],
                    curEd[chLenKey],
                    chClosedKey ? Boolean(curEd[chClosedKey]) : false,
                    [Math.round(hp.x * 100) / 100, Math.round(hp.y * 100) / 100, Math.round(hp.z * 100) / 100],
                    3.0
                  );
            if (!startSnap) {
              const segHit = findNearestEdgeSegmentInsert(hp, 2.5);
              if (segHit) {
                const tuple: EdgePointTuple = [
                  Math.round(hp.x * 100) / 100,
                  Math.round(hp.y * 100) / 100,
                  Math.round(hp.z * 100) / 100,
                ];
                lastNodeTap = null;
                insertEdgeNodeAt(segHit.channel, segHit.strokeIndex, segHit.insertIndex, tuple);
                startNodeDrag(e, segHit.channel, segHit.insertIndex, null);
                return;
              }
            }
            const startVec = startSnap
              ? new THREE.Vector3(startSnap.pt[0], startSnap.pt[1], startSnap.pt[2])
              : hp;
            freehandStrokeActive.active = true;
            freehandStrokeActive.pointerId = e.pointerId;
            freehandStrokeActive.pointerType = 'pen';
            freehandStrokeActive.startedAt = performance.now();
            freehandStrokeActive.count = 0;
            freehandStrokeActive.startSnap = startSnap;
            freehandStrokeActive.lastHoverPt.copy(hp);
            try {
              renderer.domElement.setPointerCapture(e.pointerId);
            } catch {
              // ignore
            }
            appendEdgeSample(startVec);
          } else if (isDrawModeRef.current) {
            pointerDownPos = { x: e.clientX, y: e.clientY, active: true, id: e.pointerId };
          }
          return;
        }

        if (e.pointerType === 'touch') {
          mapTouchPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
          if (mapTouchPointers.size >= 2) {
            if (freehandStrokeActive.active && freehandStrokeActive.pointerType === 'touch') {
              // Roll back accidental tiny dot started < 280ms before the 2nd finger landed
              if (performance.now() - freehandStrokeActive.startedAt < 280 && freehandStrokeActive.count <= 3) {
                rollbackFreehandStroke();
              } else {
                finishFreehandStroke();
              }
            }
            mapMousePan = null;
            pointerDownPos.active = false;
            startPinchFromMapPointers();
            return;
          }
          // Total palm rejection in edge mode: single finger touch strictly pans the 2D map
          if (isEdgeChannel) {
            mapMousePan = { pointerId: e.pointerId, lastX: e.clientX, lastY: e.clientY };
            return;
          }
          if (isDrawModeRef.current) {
            pointerDownPos = { x: e.clientX, y: e.clientY, active: true, id: e.pointerId };
          } else {
            mapMousePan = { pointerId: e.pointerId, lastX: e.clientX, lastY: e.clientY };
          }
          return;
        }

        // Mouse in 2D mode: right/middle button pans; left button edits nodes/draws (edge) or taps/pans (pit)
        if (e.button === 1 || e.button === 2) {
          mapMousePan = { pointerId: e.pointerId, lastX: e.clientX, lastY: e.clientY };
          try {
            renderer.domElement.setPointerCapture(e.pointerId);
          } catch {
            // ignore
          }
          return;
        }
        if (e.button === 0) {
          if (isEdgeChannel && activeGlb) {
            const nodeHit = findControlNodeAtScreenPos(e.clientX, e.clientY, false);
            if (nodeHit) {
              handleEdgeNodePointerDown(e, nodeHit);
              return;
            }
            const hp = raycastAsphaltPoint(e.clientX, e.clientY);
            if (!hp) return;
            const curEd = edgesDataRef.current;
            const activeCh = edgeChannelRef.current;
            const { ptsKey: chPtsKey, lenKey: chLenKey, closedKey: chClosedKey } = getEdgeChannelKeys(
              activeCh
            );
            const startSnap =
              activeCh === 'curb'
                ? null
                : findClosestOpenStrokeEndpoint(
                    curEd[chPtsKey],
                    curEd[chLenKey],
                    chClosedKey ? Boolean(curEd[chClosedKey]) : false,
                    [Math.round(hp.x * 100) / 100, Math.round(hp.y * 100) / 100, Math.round(hp.z * 100) / 100],
                    3.0
                  );
            if (!startSnap) {
              const segHit = findNearestEdgeSegmentInsert(hp, 2.5);
              if (segHit) {
                const tuple: EdgePointTuple = [
                  Math.round(hp.x * 100) / 100,
                  Math.round(hp.y * 100) / 100,
                  Math.round(hp.z * 100) / 100,
                ];
                lastNodeTap = null;
                insertEdgeNodeAt(segHit.channel, segHit.strokeIndex, segHit.insertIndex, tuple);
                startNodeDrag(e, segHit.channel, segHit.insertIndex, null);
                return;
              }
            }
            const startVec = startSnap
              ? new THREE.Vector3(startSnap.pt[0], startSnap.pt[1], startSnap.pt[2])
              : hp;
            freehandStrokeActive.active = true;
            freehandStrokeActive.pointerId = e.pointerId;
            freehandStrokeActive.pointerType = 'mouse';
            freehandStrokeActive.startedAt = performance.now();
            freehandStrokeActive.count = 0;
            freehandStrokeActive.startSnap = startSnap;
            freehandStrokeActive.lastHoverPt.copy(hp);
            try {
              renderer.domElement.setPointerCapture(e.pointerId);
            } catch {
              // ignore
            }
            appendEdgeSample(startVec);
          } else if (isDrawModeRef.current) {
            pointerDownPos = { x: e.clientX, y: e.clientY, active: true, id: e.pointerId };
          } else {
            mapMousePan = { pointerId: e.pointerId, lastX: e.clientX, lastY: e.clientY };
          }
        }
        return;
      }

      // 3D mode: edge editing (grab/drag, double-tap delete, 1-tap insert, freehand draw) strictly requires S Pen or desktop left mouse!
      if (isEdgeChannel && activeGlb && allowEdgeEdit) {
        const nodeHit = findControlNodeAtScreenPos(e.clientX, e.clientY, false);
        if (nodeHit) {
          e.preventDefault();
          handleEdgeNodePointerDown(e, nodeHit);
          return;
        }
        const hp = raycastAsphaltPoint(e.clientX, e.clientY);
        if (hp) {
          const curEd = edgesDataRef.current;
          const activeCh = edgeChannelRef.current;
          const { ptsKey: chPtsKey, lenKey: chLenKey, closedKey: chClosedKey } = getEdgeChannelKeys(
            activeCh
          );
          const startSnap =
            isFreehandEdgeModeRef.current && activeCh !== 'curb'
              ? findClosestOpenStrokeEndpoint(
                  curEd[chPtsKey],
                  curEd[chLenKey],
                  chClosedKey ? Boolean(curEd[chClosedKey]) : false,
                  [Math.round(hp.x * 100) / 100, Math.round(hp.y * 100) / 100, Math.round(hp.z * 100) / 100],
                  3.0
                )
              : null;
          if (!startSnap) {
            const segHit = findNearestEdgeSegmentInsert(hp, 2.5);
            if (segHit) {
              e.preventDefault();
              const tuple: EdgePointTuple = [
                Math.round(hp.x * 100) / 100,
                Math.round(hp.y * 100) / 100,
                Math.round(hp.z * 100) / 100,
              ];
              lastNodeTap = null;
              insertEdgeNodeAt(segHit.channel, segHit.strokeIndex, segHit.insertIndex, tuple);
              startNodeDrag(e, segHit.channel, segHit.insertIndex, null);
              return;
            }
          }
          if (isFreehandEdgeModeRef.current) {
            e.preventDefault();
            const startVec = startSnap
              ? new THREE.Vector3(startSnap.pt[0], startSnap.pt[1], startSnap.pt[2])
              : hp;
            freehandStrokeActive.active = true;
            freehandStrokeActive.pointerId = e.pointerId;
            freehandStrokeActive.pointerType = e.pointerType;
            freehandStrokeActive.startedAt = performance.now();
            freehandStrokeActive.count = 0;
            freehandStrokeActive.startSnap = startSnap;
            freehandStrokeActive.lastHoverPt.copy(hp);
            try {
              renderer.domElement.setPointerCapture(e.pointerId);
            } catch {
              // ignore
            }
            appendEdgeSample(startVec);
            return;
          }
        }
      }
      if (isEdgeChannel && e.pointerType === 'touch') {
        // Total palm rejection: fingers/palm only operate OrbitControls in 3D edge editing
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
      // Never run hover/node raycasts during pointermove when not actively dragging a node or drawing
      if (!nodeDrag.active && !freehandStrokeActive.active && !isMap2DModeRef.current) {
        return;
      }
      if (nodeDrag.active && e.pointerId === nodeDrag.pointerId) {
        e.preventDefault();
        if (!nodeDrag.moved && Math.hypot(e.clientX - nodeDrag.startX, e.clientY - nodeDrag.startY) > 10) {
          nodeDrag.moved = true;
          lastNodeTap = null;
        }
        const hp = raycastAsphaltPoint(e.clientX, e.clientY);
        if (!hp) return;
        let tuple: EdgePointTuple = [
          Math.round(hp.x * 100) / 100,
          Math.round(hp.y * 100) / 100,
          Math.round(hp.z * 100) / 100,
        ];
        // Immediate union as soon as a dragged stroke endpoint comes within 2.5m of another stroke endpoint
        const curEd = edgesDataRef.current;
        const { ptsKey: dragPtsKey, lenKey: dragLenKey, closedKey: dragClosedKey } = getEdgeChannelKeys(
          nodeDrag.channel
        );
        const curPts = curEd[dragPtsKey];
        if (curPts && nodeDrag.channel !== 'curb') {
          const curClosed = dragClosedKey ? Boolean(curEd[dragClosedKey]) : false;
          const snapHit = findStrokeEndpointSnap(
            curPts,
            curEd[dragLenKey],
            curClosed,
            nodeDrag.index,
            tuple,
            2.5
          );
          if (snapHit) {
            const dragCh = nodeDrag.channel;
            const dragIdx = nodeDrag.index;
            const dragPointerId = nodeDrag.pointerId;
            nodeDrag.pendingTuple = null;
            nodeDrag.lastTuple = null;
            nodeDrag.active = false;
            nodeDrag.pointerId = -1;
            nodeDrag.mesh = null;
            nodeDrag.rafPending = false;
            nodeDrag.moved = false;
            lastNodeTap = null;
            lastInsertedNodeRef.current = null;
            try {
              renderer.domElement.releasePointerCapture(dragPointerId);
            } catch {
              // ignore
            }
            if (!isMap2DModeRef.current && !isFreehandEdgeModeRef.current) {
              controls.enabled = true;
            }
            setEdgesData((prev) => {
              const { ptsKey, lenKey } = getEdgeChannelKeys(dragCh);
              const src = prev[ptsKey];
              if (!src || dragIdx < 0 || dragIdx >= src.length) return prev;
              const updatedPts = src.slice();
              updatedPts[dragIdx] = snapHit.snapPos;
              const merged = mergeTwoEdgeStrokes(
                updatedPts,
                prev[lenKey],
                snapHit.ownStrokeIdx,
                snapHit.ownEnd,
                snapHit.targetStrokeIdx,
                snapHit.targetEnd,
                snapHit.snapPos
              );
              if (!merged) return prev;
              return {
                ...prev,
                [ptsKey]: merged.points,
                [lenKey]: merged.strokeLengths,
              };
            });
            setSaveFeedback(false);
            return;
          }
        }
        if (nodeDrag.mesh) {
          nodeDrag.mesh.position.set(tuple[0], tuple[1] + 0.25, tuple[2]);
        }
        nodeDrag.pendingTuple = tuple;
        nodeDrag.lastTuple = tuple;
        if (!nodeDrag.rafPending) {
          nodeDrag.rafPending = true;
          requestAnimationFrame(() => {
            nodeDrag.rafPending = false;
            flushNodeDragUpdate();
          });
        }
        return;
      }

      if (isMap2DModeRef.current) {
        if (e.pointerType === 'touch' && mapTouchPointers.has(e.pointerId)) {
          mapTouchPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
          if (mapTouchPointers.size >= 2) {
            e.preventDefault();
            const pts = Array.from(mapTouchPointers.values());
            const midX = (pts[0].x + pts[1].x) * 0.5;
            const midY = (pts[0].y + pts[1].y) * 0.5;
            const curDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
            if (!mapPinchState) {
              mapPinchState = { prevMidX: midX, prevMidY: midY, prevDist: curDist };
              return;
            }
            const mpp = getMap2DMetersPerPx();
            orthoCenter.x -= (midX - mapPinchState.prevMidX) * mpp;
            orthoCenter.z -= (midY - mapPinchState.prevMidY) * mpp;
            if (curDist > 8 && mapPinchState.prevDist > 8) {
              orthoViewHalfH = THREE.MathUtils.clamp(
                orthoViewHalfH * (mapPinchState.prevDist / curDist),
                10,
                650
              );
            }
            syncOrthoCamera();
            mapPinchState.prevMidX = midX;
            mapPinchState.prevMidY = midY;
            mapPinchState.prevDist = curDist;
            return;
          }
        }
        if (mapMousePan && mapMousePan.pointerId === e.pointerId) {
          e.preventDefault();
          const mpp = getMap2DMetersPerPx();
          orthoCenter.x -= (e.clientX - mapMousePan.lastX) * mpp;
          orthoCenter.z -= (e.clientY - mapMousePan.lastY) * mpp;
          mapMousePan.lastX = e.clientX;
          mapMousePan.lastY = e.clientY;
          syncOrthoCamera();
          return;
        }
      }

      if (!freehandStrokeActive.active || e.pointerId !== freehandStrokeActive.pointerId) return;
      if ((!isFreehandEdgeModeRef.current && !(isMap2DModeRef.current && editorModeRef.current !== 'pit')) || !activeGlb) {
        finishFreehandStroke();
        return;
      }
      e.preventDefault();
      const hp = raycastAsphaltPoint(e.clientX, e.clientY);
      if (!hp) return;
      freehandStrokeActive.lastHoverPt.copy(hp);
      if (hp.distanceTo(freehandStrokeActive.lastPt) >= 2.5) {
        appendEdgeSample(hp);
      }
    };

    const onPointerCancel = (e: PointerEvent) => {
      if (e.pointerType === 'touch') {
        mapTouchPointers.delete(e.pointerId);
        if (mapTouchPointers.size < 2) mapPinchState = null;
      }
      if (nodeDrag.active && e.pointerId === nodeDrag.pointerId) {
        endNodeDrag();
        return;
      }
      if (mapMousePan?.pointerId === e.pointerId) mapMousePan = null;
      if (freehandStrokeActive.active && e.pointerId === freehandStrokeActive.pointerId) {
        finishFreehandStroke(raycastAsphaltPoint(e.clientX, e.clientY));
        return;
      }
      activePointers.delete(e.pointerId);
      pointerDownPos.active = false;
      if (activePointers.size === 0) hadMultiTouch = false;
    };

    const onPointerUp = (e: PointerEvent) => {
      if (e.pointerType === 'touch') {
        mapTouchPointers.delete(e.pointerId);
        if (mapTouchPointers.size < 2) mapPinchState = null;
      }
      if (nodeDrag.active && e.pointerId === nodeDrag.pointerId) {
        endNodeDrag();
        return;
      }
      if (mapMousePan?.pointerId === e.pointerId) mapMousePan = null;
      if (freehandStrokeActive.active && e.pointerId === freehandStrokeActive.pointerId) {
        finishFreehandStroke(raycastAsphaltPoint(e.clientX, e.clientY));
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

    const onWheel = (e: WheelEvent) => {
      if (!isMap2DModeRef.current) return;
      e.preventDefault();
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const ndcX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ndcY = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      const worldBeforeX = orthoCenter.x + ndcX * orthoCamera.right;
      const worldBeforeZ = orthoCenter.z - ndcY * orthoCamera.top;

      const zoomFactor = e.deltaY > 0 ? 1.14 : 0.875;
      orthoViewHalfH = THREE.MathUtils.clamp(orthoViewHalfH * zoomFactor, 10, 650);
      updateOrthoFrustum();

      orthoCenter.x = worldBeforeX - ndcX * orthoCamera.right;
      orthoCenter.z = worldBeforeZ + ndcY * orthoCamera.top;
      syncOrthoCamera();
    };

    const onContextMenu = (e: MouseEvent) => {
      if (isMap2DModeRef.current) e.preventDefault();
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointercancel', onPointerCancel);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: false });
    renderer.domElement.addEventListener('contextmenu', onContextMenu);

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

      // Reset draggable control nodes and red-line pick segments on every overlay rebuild
      controlNodeHandles = [];
      edgeRibbonPickSegments = [];

      // Render high-contrast bright red boundaries (#ff1e27, emissive 0.5, 0.34m) while editing
      const ed = edgesDataRef.current;
      const hasAnyEdgeRibbon =
        (ed.leftEdgePoints?.length ?? 0) >= 1 ||
        (ed.rightEdgePoints?.length ?? 0) >= 1 ||
        (ed.curbLimitPoints?.length ?? 0) >= 1;
      if (hasAnyEdgeRibbon) {
        const redEdgeMat = new THREE.MeshStandardMaterial({
          color: 0xff1e27,
          emissive: 0xff1e27,
          emissiveIntensity: 0.5,
          roughness: 0.5,
          metalness: 0.0,
          side: THREE.DoubleSide,
          polygonOffset: true,
          polygonOffsetFactor: -3,
          polygonOffsetUnits: -3,
        });
        const curbEdgeMat = new THREE.MeshStandardMaterial({
          color: 0xffd000,
          emissive: 0xffd000,
          emissiveIntensity: 0.55,
          roughness: 0.45,
          metalness: 0.0,
          side: THREE.DoubleSide,
          polygonOffset: true,
          polygonOffsetFactor: -4,
          polygonOffsetUnits: -4,
        });
        const nodeGeo = new THREE.SphereGeometry(0.62, 10, 10);
        const nodeMatActive = new THREE.MeshStandardMaterial({
          color: 0xff1e27,
          emissive: 0xff1e27,
          emissiveIntensity: 0.85,
          roughness: 0.3,
        });
        const nodeMatOther = new THREE.MeshStandardMaterial({
          color: 0xdc2626,
          emissive: 0x991b1b,
          emissiveIntensity: 0.55,
          roughness: 0.4,
        });
        const curbNodeMatActive = new THREE.MeshStandardMaterial({
          color: 0xffd000,
          emissive: 0xffd000,
          emissiveIntensity: 0.9,
          roughness: 0.25,
        });
        const curbNodeMatOther = new THREE.MeshStandardMaterial({
          color: 0xeab308,
          emissive: 0xca8a04,
          emissiveIntensity: 0.55,
          roughness: 0.35,
        });
        const ringGeo = new THREE.SphereGeometry(0.84, 10, 10);
        const ringMat = new THREE.MeshBasicMaterial({
          color: 0xffffff,
          side: THREE.BackSide,
        });
        overlayDisposables.push(
          redEdgeMat,
          curbEdgeMat,
          nodeGeo,
          nodeMatActive,
          nodeMatOther,
          curbNodeMatActive,
          curbNodeMatOther,
          ringGeo,
          ringMat
        );

        const pushControlNodes = (
          channel: EdgeChannel,
          edgePts: EdgePointTuple[]
        ) => {
          const activeCh = edgeChannelRef.current;
          const isChannelActive = activeCh === channel;
          const isCurb = channel === 'curb';
          const isLockedByCurbMode = activeCh === 'curb' && !isCurb;
          const mat = isCurb
            ? isChannelActive
              ? curbNodeMatActive
              : curbNodeMatOther
            : isChannelActive
              ? nodeMatActive
              : nodeMatOther;
          for (let ni = 0; ni < edgePts.length; ni++) {
            const p = edgePts[ni];
            const nodeY = p[1] + 0.25;
            const nodeMesh = new THREE.Mesh(nodeGeo, mat);
            nodeMesh.position.set(p[0], nodeY, p[2]);
            nodeMesh.renderOrder = isCurb ? 17 : 16;
            const outline = new THREE.Mesh(ringGeo, ringMat);
            outline.renderOrder = isCurb ? 16 : 15;
            nodeMesh.add(outline);
            group.add(nodeMesh);
            if (!isLockedByCurbMode) {
              controlNodeHandles.push({ mesh: nodeMesh, channel, index: ni });
              if (nodeDrag.active && nodeDrag.channel === channel && nodeDrag.index === ni) {
                nodeDrag.mesh = nodeMesh;
              }
            }
          }
        };

        const pushPickSegments = (
          channel: EdgeChannel,
          strokeIndex: number,
          samples: THREE.Vector3[]
        ) => {
          // Lock left/right pick segments while editing Cordolo Esterno
          if (edgeChannelRef.current === 'curb' && channel !== 'curb') return;
          for (let si = 0; si < samples.length - 1; si++) {
            const a = samples[si];
            const b = samples[si + 1];
            edgeRibbonPickSegments.push({
              channel,
              strokeIndex,
              ax: a.x,
              az: a.z,
              bx: b.x,
              bz: b.z,
            });
          }
        };

        const renderRedEdge = (
          channel: 'left' | 'right',
          edgePts: EdgePointTuple[] | undefined,
          strokeLengths: number[] | undefined,
          closed: boolean
        ) => {
          if (!edgePts || edgePts.length === 0) return;
          const strokes = closed ? [edgePts] : splitIntoStrokes(edgePts, strokeLengths);
          for (let strokeIdx = 0; strokeIdx < strokes.length; strokeIdx++) {
            const st = strokes[strokeIdx];
            if (st.length < 2) continue;
            const samples = buildSmoothEdgeSamples(st, closed, undefined, 1.5, 0.02);
            pushPickSegments(channel, strokeIdx, samples);
            const geo = buildEdgeRibbonGeometry(samples, closed, 0.34);
            if (!geo) continue;
            overlayDisposables.push(geo);
            const mesh = new THREE.Mesh(geo, redEdgeMat);
            mesh.renderOrder = 14;
            group.add(mesh);
          }
          // Render draggable red control nodes for quick S Pen curve/chicane adjustments
          pushControlNodes(channel, edgePts);
        };

        renderRedEdge('left', ed.leftEdgePoints, ed.leftStrokeLengths, Boolean(ed.leftEdgeClosed));
        renderRedEdge('right', ed.rightEdgePoints, ed.rightStrokeLengths, Boolean(ed.rightEdgeClosed));

        if (ed.curbLimitPoints && ed.curbLimitPoints.length >= 1) {
          const curbStrokes = splitIntoStrokes(ed.curbLimitPoints, ed.curbStrokeLengths);
          for (let strokeIdx = 0; strokeIdx < curbStrokes.length; strokeIdx++) {
            const st = curbStrokes[strokeIdx];
            if (st.length < 2) continue;
            const samples = buildSmoothEdgeSamples(st, false, undefined, 1.5, 0.02);
            pushPickSegments('curb', strokeIdx, samples);
            const goldGeo = buildEdgeRibbonGeometry(samples, false, 0.34);
            if (goldGeo) {
              overlayDisposables.push(goldGeo);
              const goldMesh = new THREE.Mesh(goldGeo, curbEdgeMat);
              goldMesh.renderOrder = 15;
              group.add(goldMesh);
            }
          }
          // Expose independent neon gold control nodes on Cordolo Esterno
          pushControlNodes('curb', ed.curbLimitPoints);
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
        orthoCenter.copy(currentLayoutCenter);
        orthoViewHalfH = THREE.MathUtils.clamp(Math.max(45, currentLayoutSpanM * 0.72), 20, 420);
        syncOrthoCamera();
        camTransitionActive = false;
      }
    };

    const applyMap2DMode = (enabled: boolean) => {
      mapTouchPointers.clear();
      mapPinchState = null;
      mapMousePan = null;
      if (enabled) {
        camTransitionActive = false;
        orthoCenter.copy(controls.target);
        orthoViewHalfH = THREE.MathUtils.clamp(
          camera.position.distanceTo(controls.target) * 0.48,
          22,
          420
        );
        syncOrthoCamera();
        // Uniform flat overhead illumination with no fog haze for clear 2D asphalt tracing
        hemi.color.set('#ffffff');
        hemi.groundColor.set('#cbd5e1');
        hemi.intensity = 2.15;
        sun.color.set('#ffffff');
        sun.intensity = 0.65;
        sun.position.set(0, 420, 0);
        scene.fog = null;
        controls.enabled = false;
      } else {
        hemi.color.set('#dbeafe');
        hemi.groundColor.set('#334155');
        hemi.intensity = 1.15;
        sun.color.set('#fff7ed');
        sun.intensity = 2.2;
        sun.position.set(160, 220, 120);
        scene.fog = baseFog;
        controls.target.copy(orthoCenter);
        const dist = THREE.MathUtils.clamp(orthoViewHalfH / 0.48, 30, 520);
        camera.position.set(
          orthoCenter.x,
          orthoCenter.y + dist * 0.62,
          orthoCenter.z + dist * 0.78
        );
        controls.enabled = !isFreehandEdgeModeRef.current;
        controls.update();
      }
    };
    applyMap2DModeFnRef.current = applyMap2DMode;
    if (isMap2DModeRef.current) {
      applyMap2DMode(true);
    }

    const triggerSmoothCenter = () => {
      if (isMap2DModeRef.current) {
        orthoCenter.copy(currentLayoutCenter);
        orthoViewHalfH = THREE.MathUtils.clamp(Math.max(45, currentLayoutSpanM * 0.72), 20, 420);
        syncOrthoCamera();
        return;
      }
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

    const autoGenerateTrackEdges = () => {
      if (!activeCurve || !activeGlb) return;
      const totalLen = Math.max(100, activeCurve.getLength());

      // 1. Adaptive sampling along the lap: 14m on straights, 6m where heading angle changes (curves/chicanes)
      const uSamples: number[] = [];
      const tan0 = new THREE.Vector3();
      const tanPrev = new THREE.Vector3();
      const tanNext = new THREE.Vector3();
      const probeStepU = Math.min(0.05, 6.0 / totalLen);
      let dist = 0;
      while (dist < totalLen) {
        const u = dist / totalLen;
        uSamples.push(u);
        activeCurve.getTangentAt(u, tan0);
        tan0.y = 0;
        const len0 = tan0.length();
        if (len0 > 1e-6) tan0.divideScalar(len0);

        const uPrev = ((u - probeStepU) % 1 + 1) % 1;
        const uNext = (u + probeStepU) % 1;
        activeCurve.getTangentAt(uPrev, tanPrev);
        activeCurve.getTangentAt(uNext, tanNext);
        tanPrev.y = 0;
        tanNext.y = 0;
        const lenP = tanPrev.length();
        const lenN = tanNext.length();
        if (lenP > 1e-6) tanPrev.divideScalar(lenP);
        if (lenN > 1e-6) tanNext.divideScalar(lenN);

        const minDot = Math.min(tan0.dot(tanPrev), tan0.dot(tanNext));
        // Tighten to 6m whenever heading changes (~5° over 6m) to hug curves, hairpins, and chicanes
        dist += minDot < 0.996 ? 6.0 : 14.0;
      }
      if (uSamples.length < 16) return;

      // 2. Build filtered road + pit mesh registry with precomputed world XZ bboxes for fast raycasting
      const NON_ASPHALT_PATTERN =
        /(grass|terrain|ground|grs|sand|gravel|ghiaia|erba|tree|leaf|wall|barrier|barriera|fence|pit|pitlane|box|garage|building|stand|gstand|roof|curb|kerb|water|lake|bridge|oval|rumble|astroturf|runoff|dirt|mud|soil|rock)/i;
      const pitMeshSet = new Set<THREE.Object3D>(activeGlb.pitMeshes);

      interface BoundedMesh {
        mesh: THREE.Mesh;
        minX: number;
        maxX: number;
        minZ: number;
        maxZ: number;
        isPit: boolean;
      }

      const roadCandidates: THREE.Mesh[] = [];
      for (const m of activeGlb.roadMeshes) {
        if (pitMeshSet.has(m)) continue;
        const matNames = getMeshMaterialNames(m).join(' ');
        const combined = `${m.name || ''} ${matNames}`;
        if (NON_ASPHALT_PATTERN.test(combined)) continue;
        roadCandidates.push(m);
      }
      const effectiveRoadMeshes =
        roadCandidates.length > 0
          ? roadCandidates
          : activeGlb.roadMeshes.filter((m) => !pitMeshSet.has(m));

      const allCheckMeshes: BoundedMesh[] = [];
      const tmpBox = new THREE.Box3();
      const registerMesh = (m: THREE.Mesh, isPit: boolean) => {
        m.updateWorldMatrix(true, false);
        tmpBox.setFromObject(m);
        if (tmpBox.isEmpty()) return;
        allCheckMeshes.push({
          mesh: m,
          minX: tmpBox.min.x - 0.5,
          maxX: tmpBox.max.x + 0.5,
          minZ: tmpBox.min.z - 0.5,
          maxZ: tmpBox.max.z + 0.5,
          isPit,
        });
      };
      for (const m of effectiveRoadMeshes) registerMesh(m, false);
      // Include pit meshes as blockers so edges never bleed onto the pit lane apron
      for (const m of activeGlb.pitMeshes) registerMesh(m, true);

      const rc = new THREE.Raycaster();
      const origin = new THREE.Vector3();
      const down = new THREE.Vector3(0, -1, 0);
      const nMat = new THREE.Matrix3();
      const fNorm = new THREE.Vector3();
      const nearbyTargets: THREE.Object3D[] = [];

      const getHitMaterialName = (hit: THREE.Intersection): string => {
        const mesh = hit.object as THREE.Mesh;
        const mat = mesh.material;
        if (Array.isArray(mat)) {
          const idx = hit.face?.materialIndex ?? 0;
          const m = mat[idx] ?? mat[0];
          return m && 'name' in m ? String(m.name || '') : '';
        }
        return mat && 'name' in mat ? String(mat.name || '') : '';
      };

      /**
       * Casts straight down at (x, z) and checks the topmost walkable surface within ±2.2m of refY.
       * Returns the exact hit point ONLY if that topmost surface belongs to track asphalt
       * (never grass, gravel, sand, curb, or pit lane).
       */
      const probeRealAsphalt = (x: number, z: number, refY: number): THREE.Vector3 | null => {
        nearbyTargets.length = 0;
        for (let i = 0; i < allCheckMeshes.length; i++) {
          const bm = allCheckMeshes[i];
          if (x >= bm.minX && x <= bm.maxX && z >= bm.minZ && z <= bm.maxZ) {
            nearbyTargets.push(bm.mesh);
          }
        }
        if (nearbyTargets.length === 0) return null;

        origin.set(x, refY + 4.0, z);
        rc.set(origin, down);
        rc.near = 0.2;
        rc.far = 9.0;
        const hits = rc.intersectObjects(nearbyTargets, false);
        for (let i = 0; i < hits.length; i++) {
          const hit = hits[i];
          if (!hit.face) continue;
          if (Math.abs(hit.point.y - refY) > 2.2) continue;
          nMat.getNormalMatrix(hit.object.matrixWorld);
          fNorm.copy(hit.face.normal).applyMatrix3(nMat).normalize();
          if (fNorm.y <= 0.65) continue;

          // Topmost walkable surface found: reject if pit lane or non-asphalt material/mesh name
          if (pitMeshSet.has(hit.object)) return null;
          const matName = getHitMaterialName(hit);
          if (matName && NON_ASPHALT_PATTERN.test(matName)) return null;
          if (hit.object.name && NON_ASPHALT_PATTERN.test(hit.object.name)) return null;
          return hit.point;
        }
        return null;
      };

      // 3. Detect saved pit entry/exit U interval & side ('left' | 'right') so pit side gets a clean gap
      const findNearestU = (target: THREE.Vector3): { u: number; signedLeft: number } => {
        let bestU = 0;
        let bestDistSq = Infinity;
        let bestLeft = 0;
        const probe = new THREE.Vector3();
        const tan = new THREE.Vector3();
        const BUCKETS = 360;
        for (let i = 0; i < BUCKETS; i++) {
          const u = i / BUCKETS;
          activeCurve!.getPointAt(u, probe);
          const dx = target.x - probe.x;
          const dz = target.z - probe.z;
          const dSq = dx * dx + dz * dz;
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            bestU = u;
            activeCurve!.getTangentAt(u, tan);
            const tLen = Math.hypot(tan.x, tan.z) || 1;
            bestLeft = (dx * tan.z - dz * tan.x) / tLen;
          }
        }
        return { u: bestU, signedLeft: bestLeft };
      };

      const padU = 4 / totalLen;
      let gapSide: 'left' | 'right' = configRef.current.pitSide === -1 ? 'left' : 'right';
      let gapStartU =
        (((configRef.current.pitCenterU -
          configRef.current.pitLengthU * 0.5 -
          configRef.current.rampLengthU -
          padU) %
          1) +
          1) %
        1;
      let gapEndU =
        (((configRef.current.pitCenterU +
          configRef.current.pitLengthU * 0.5 +
          configRef.current.rampLengthU +
          padU) %
          1) +
          1) %
        1;

      const drawn = drawnPitDataRef.current;
      if (drawn && drawn.orderedPoints.length >= 2) {
        const entryHit = findNearestU(drawn.curve.getPointAt(0));
        const exitHit = findNearestU(drawn.curve.getPointAt(1));
        const midPt = drawn.curve.getPointAt((drawn.yellowStartT + drawn.yellowEndT) * 0.5);
        const midHit = findNearestU(midPt);
        gapSide = midHit.signedLeft >= 0 ? 'left' : 'right';
        gapStartU = ((entryHit.u - padU) % 1 + 1) % 1;
        gapEndU = (exitHit.u + padU) % 1;
      }

      const isInGap = (u: number): boolean => {
        if (gapStartU <= gapEndU) {
          return u >= gapStartU && u <= gapEndU;
        }
        return u >= gapStartU || u <= gapEndU;
      };

      // 4. Center-outward real edge scan at 0.4m precision (coarse 2.0m jump + fine 0.4m refinement)
      const MAX_SCAN_M = 16.0;
      const COARSE_STEP_M = 2.0;
      const FINE_STEP_M = 0.4;
      let prevLeftDist = 7.0;
      let prevRightDist = 7.0;

      const ptTmp = new THREE.Vector3();
      const tanTmp = new THREE.Vector3();

      const scanEdgeSide = (
        cx: number,
        cy: number,
        cz: number,
        lx: number,
        lz: number,
        sideSign: 1 | -1,
        fallbackDist: number
      ): { tuple: EdgePointTuple; dist: number } => {
        // Confirm real road anchor near centerline (allows ±2.0m tolerance on tight chicanes)
        let startD = 0;
        let refY = cy;
        let anchorHit = probeRealAsphalt(cx, cz, refY);
        if (!anchorHit) {
          for (let off = FINE_STEP_M; off <= 2.4; off += FINE_STEP_M) {
            const hOut = probeRealAsphalt(
              cx + lx * sideSign * off,
              cz + lz * sideSign * off,
              refY
            );
            if (hOut) {
              anchorHit = hOut;
              startD = off;
              break;
            }
          }
        }
        if (!anchorHit) {
          const fx = cx + lx * sideSign * fallbackDist;
          const fz = cz + lz * sideSign * fallbackDist;
          return {
            tuple: [
              Math.round(fx * 100) / 100,
              Math.round(cy * 100) / 100,
              Math.round(fz * 100) / 100,
            ],
            dist: fallbackDist,
          };
        }

        refY = anchorHit.y;
        let lastValidD = startD;
        let lastValidX = anchorHit.x;
        let lastValidY = anchorHit.y;
        let lastValidZ = anchorHit.z;

        // Coarse outward scan in 2.0m jumps
        let bracketEnd = startD;
        for (let d = startD + COARSE_STEP_M; d <= MAX_SCAN_M; d += COARSE_STEP_M) {
          const px = cx + lx * sideSign * d;
          const pz = cz + lz * sideSign * d;
          const h = probeRealAsphalt(px, pz, refY);
          if (h) {
            lastValidD = d;
            lastValidX = h.x;
            lastValidY = h.y;
            lastValidZ = h.z;
            refY = h.y;
          } else {
            bracketEnd = d;
            break;
          }
        }

        // Fine outward scan in exact 0.4m steps from the last valid coarse hit
        const scanFrom = lastValidD + FINE_STEP_M;
        const scanTo = bracketEnd > lastValidD ? Math.min(MAX_SCAN_M, bracketEnd + FINE_STEP_M) : MAX_SCAN_M;
        let consecutiveMisses = 0;
        for (let d = scanFrom; d <= scanTo; d += FINE_STEP_M) {
          const px = cx + lx * sideSign * d;
          const pz = cz + lz * sideSign * d;
          const h = probeRealAsphalt(px, pz, refY);
          if (h) {
            lastValidD = d;
            lastValidX = h.x;
            lastValidY = h.y;
            lastValidZ = h.z;
            refY = h.y;
            consecutiveMisses = 0;
          } else {
            consecutiveMisses += 1;
            if (consecutiveMisses >= 2) break;
          }
        }

        // Guard against implausibly narrow hits caused by tiny spline seams
        if (lastValidD < 2.8) {
          const fx = cx + lx * sideSign * fallbackDist;
          const fz = cz + lz * sideSign * fallbackDist;
          return {
            tuple: [
              Math.round(fx * 100) / 100,
              Math.round(cy * 100) / 100,
              Math.round(fz * 100) / 100,
            ],
            dist: fallbackDist,
          };
        }

        return {
          tuple: [
            Math.round(lastValidX * 100) / 100,
            Math.round(lastValidY * 100) / 100,
            Math.round(lastValidZ * 100) / 100,
          ],
          dist: THREE.MathUtils.clamp(lastValidD, 2.8, 15.0),
        };
      };

      const sampleRealPair = (u: number): { left: EdgePointTuple; right: EdgePointTuple } => {
        activeCurve!.getPointAt(u, ptTmp);
        activeCurve!.getTangentAt(u, tanTmp);
        const tLen = Math.hypot(tanTmp.x, tanTmp.z) || 1;
        // up × tan = (tan.z, 0, -tan.x) -> LEFT (+1 = left, -1 = right)
        const lx = tanTmp.z / tLen;
        const lz = -tanTmp.x / tLen;

        const leftRes = scanEdgeSide(ptTmp.x, ptTmp.y, ptTmp.z, lx, lz, 1, prevLeftDist);
        const rightRes = scanEdgeSide(ptTmp.x, ptTmp.y, ptTmp.z, lx, lz, -1, prevRightDist);
        prevLeftDist = leftRes.dist;
        prevRightDist = rightRes.dist;
        return { left: leftRes.tuple, right: rightRes.tuple };
      };

      const allLeft: EdgePointTuple[] = new Array(uSamples.length);
      const allRight: EdgePointTuple[] = new Array(uSamples.length);
      for (let i = 0; i < uSamples.length; i++) {
        const pair = sampleRealPair(uSamples[i]);
        allLeft[i] = pair.left;
        allRight[i] = pair.right;
      }

      const buildGappedFromSampled = (pts: EdgePointTuple[]): EdgePointTuple[] => {
        let startIdx = 0;
        for (let i = 0; i < uSamples.length; i++) {
          if (uSamples[i] >= gapEndU) {
            startIdx = i;
            break;
          }
        }
        const out: EdgePointTuple[] = [];
        for (let i = 0; i < uSamples.length; i++) {
          const idx = (startIdx + i) % uSamples.length;
          if (!isInGap(uSamples[idx])) {
            out.push(pts[idx]);
          }
        }
        return out;
      };

      const leftPts = gapSide === 'left' ? buildGappedFromSampled(allLeft) : allLeft;
      const rightPts = gapSide === 'right' ? buildGappedFromSampled(allRight) : allRight;

      lastInsertedNodeRef.current = null;
      setEdgesData((prev) => ({
        ...prev,
        leftEdgePoints: leftPts,
        leftEdgeClosed: gapSide !== 'left',
        leftStrokeLengths: gapSide === 'left' ? [leftPts.length] : undefined,
        rightEdgePoints: rightPts,
        rightEdgeClosed: gapSide !== 'right',
        rightStrokeLengths: gapSide === 'right' ? [rightPts.length] : undefined,
      }));
      setEditorMode((cur) => (cur === 'pit' ? 'left' : cur));
      setSaveFeedback(false);
    };

    autoGenerateEdgesFnRef.current = autoGenerateTrackEdges;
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

      if (!isMap2DModeRef.current) {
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
      }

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

      renderer.render(scene, isMap2DModeRef.current ? orthoCamera : camera);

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
      updateOrthoFrustum(w, h);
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
      applyMap2DModeFnRef.current = null;
      autoGenerateEdgesFnRef.current = null;
      rendererDomRef.current = null;
      drawnPitDataRef.current = null;
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointercancel', onPointerCancel);
      renderer.domElement.removeEventListener('wheel', onWheel);
      renderer.domElement.removeEventListener('contextmenu', onContextMenu);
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

        <div className="flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={handleToggleMap2D}
            className={`px-3 py-1.5 rounded-lg border text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isMap2DMode
                ? 'bg-sky-500 hover:bg-sky-400 border-sky-200 text-zinc-950'
                : 'bg-zinc-900 hover:bg-zinc-800 border-white/15 text-zinc-100'
            }`}
          >
            {isMap2DMode ? '🗺️ Mappa 2D ATTIVA' : '🗺️ Vista Mappa 2D'}
          </button>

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
            onClick={handleDownloadTxt}
            className={`px-3 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              downloadFeedback
                ? 'bg-emerald-600 border-emerald-400 text-white'
                : 'bg-zinc-900 hover:bg-zinc-800 border-white/15 text-zinc-100'
            }`}
          >
            {downloadFeedback ? <Check className="w-3.5 h-3.5" /> : <Download className="w-3.5 h-3.5" />}
            {downloadFeedback ? 'File Scaricato' : 'Scarica File (.txt)'}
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

      {/* Bottom-Left Quick Camera Focus + Contextual Controls (Corsia Box vs Limiti Tracciato) */}
      <div className="absolute bottom-4 left-4 right-4 z-20 flex flex-wrap items-center gap-2 pointer-events-none">
        <div className="flex flex-wrap items-center gap-2 pointer-events-auto">
          <button
            onClick={() => centerCameraFnRef.current?.()}
            className="px-3 py-2 rounded-lg bg-zinc-950/92 hover:bg-zinc-900 border border-white/15 text-xs font-semibold text-white flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Crosshair className="w-3.5 h-3.5 text-amber-400" />
            Centra sui Box
          </button>

          {editorMode === 'pit' ? (
            <>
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
            </>
          ) : (
            <>
              {isMap2DMode ? (
                <span className="px-3 py-2 rounded-lg bg-sky-600/90 border border-sky-300 text-xs font-bold text-white whitespace-nowrap">
                  ✍️ S Pen: Trascina Nodi / Disegna · 2 Dita: Pan/Zoom
                </span>
              ) : (
                <button
                  type="button"
                  onClick={handleToggleFreehandEdgeMode}
                  disabled={isLoading || loadStatus.phase === 'FALLBACK'}
                  className={`px-3 py-2 rounded-lg border text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors disabled:opacity-50 ${
                    isFreehandEdgeMode
                      ? 'bg-emerald-600 hover:bg-emerald-500 border-emerald-300 text-white'
                      : 'bg-sky-600 hover:bg-sky-500 border-sky-300 text-white'
                  }`}
                >
                  {isFreehandEdgeMode
                    ? '✏️ Disegno Libero ATTIVO (Sblocca Camera)'
                    : '✏️ Disegno Libero (Blocca Camera)'}
                </button>
              )}

              <button
                type="button"
                onClick={handleAutoGenerateEdges}
                disabled={isLoading || loadStatus.phase === 'FALLBACK'}
                className="px-3 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 border border-amber-300 text-xs font-bold text-zinc-950 whitespace-nowrap cursor-pointer disabled:opacity-50"
              >
                ✨ Genera Traccia Auto
              </button>

              <button
                type="button"
                onClick={handleUndoEdgeStroke}
                disabled={
                  (edgeChannel === 'left'
                    ? edgesData.leftEdgePoints?.length ?? 0
                    : edgeChannel === 'right'
                      ? edgesData.rightEdgePoints?.length ?? 0
                      : edgesData.curbLimitPoints?.length ?? 0) === 0
                }
                className="px-2.5 py-2 rounded-lg bg-zinc-950/92 hover:bg-zinc-900 border border-white/15 text-xs font-semibold text-zinc-200 hover:text-white whitespace-nowrap cursor-pointer disabled:opacity-40"
              >
                ↩️ Annulla Tratto
              </button>

              <button
                type="button"
                onClick={handleMergeNearestEdgeStrokes}
                disabled={
                  (edgeChannel === 'left'
                    ? (edgesData.leftEdgeClosed ? 1 : splitIntoStrokes(edgesData.leftEdgePoints ?? [], edgesData.leftStrokeLengths).length)
                    : edgeChannel === 'right'
                      ? (edgesData.rightEdgeClosed ? 1 : splitIntoStrokes(edgesData.rightEdgePoints ?? [], edgesData.rightStrokeLengths).length)
                      : splitIntoStrokes(edgesData.curbLimitPoints ?? [], edgesData.curbStrokeLengths).length) < 2
                }
                className="px-2.5 py-2 rounded-lg bg-zinc-950/92 hover:bg-emerald-950/80 border border-emerald-500/40 text-xs font-semibold text-emerald-300 whitespace-nowrap cursor-pointer disabled:opacity-40"
              >
                🔗 Unisci Tratti
              </button>

              <button
                type="button"
                onClick={handleToggleCloseEdgeLoop}
                disabled={
                  edgeChannel === 'curb' ||
                  (edgeChannel === 'left'
                    ? edgesData.leftEdgePoints?.length ?? 0
                    : edgesData.rightEdgePoints?.length ?? 0) < 3
                }
                className={`px-2.5 py-2 rounded-lg border text-xs font-semibold whitespace-nowrap cursor-pointer disabled:opacity-40 ${
                  (edgeChannel === 'left' && edgesData.leftEdgeClosed) ||
                  (edgeChannel === 'right' && edgesData.rightEdgeClosed)
                    ? 'bg-amber-500 border-amber-300 text-zinc-950'
                    : 'bg-zinc-950/92 hover:bg-zinc-900 border-white/15 text-zinc-200'
                }`}
              >
                🔄 Chiudi Anello
              </button>

              <button
                type="button"
                onClick={handleResetEdgeChannel}
                disabled={
                  (edgeChannel === 'left'
                    ? edgesData.leftEdgePoints?.length ?? 0
                    : edgeChannel === 'right'
                      ? edgesData.rightEdgePoints?.length ?? 0
                      : edgesData.curbLimitPoints?.length ?? 0) === 0
                }
                className="px-2.5 py-2 rounded-lg bg-zinc-950/92 hover:bg-rose-950/80 border border-rose-500/30 text-xs font-semibold text-rose-300 whitespace-nowrap cursor-pointer disabled:opacity-40"
              >
                🗑️ Reset Canale
              </button>

              <span className="px-2.5 py-2 rounded-lg bg-zinc-950/88 border border-white/10 text-[11px] font-mono tabular-nums text-zinc-300 whitespace-nowrap">
                {edgeChannel === 'left'
                  ? `Sx: ${edgesData.leftEdgePoints?.length ?? 0} pt · ${edgesData.leftStrokeLengths?.length ?? (edgesData.leftEdgePoints?.length ? 1 : 0)} tratti`
                  : edgeChannel === 'right'
                    ? `Dx: ${edgesData.rightEdgePoints?.length ?? 0} pt · ${edgesData.rightStrokeLengths?.length ?? (edgesData.rightEdgePoints?.length ? 1 : 0)} tratti`
                    : `Cordolo: ${edgesData.curbLimitPoints?.length ?? 0} pt · ${edgesData.curbStrokeLengths?.length ?? (edgesData.curbLimitPoints?.length ? 1 : 0)} tratti`}
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-3 px-3 py-2 rounded-lg bg-zinc-950/88 border border-white/10 text-[11px] text-zinc-300 pointer-events-auto">
          {editorMode === 'pit' ? (
            <>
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
            </>
          ) : (
            <>
              <span className="flex items-center gap-1.5 whitespace-nowrap">
                <span className="w-2.5 h-1 rounded-xs bg-[#ff1e27]" />
                Delimitazione (0.34 m)
              </span>
              <span className="flex items-center gap-1.5 whitespace-nowrap">
                <span className="w-2.5 h-1 rounded-xs bg-red-500" />
                Cordolo Esterno
              </span>
            </>
          )}
        </div>
      </div>

      {/* Collapsible Right Panel with Explicit Mode Selector (Corsia Box vs Limiti Tracciato) */}
      <aside
        className={`absolute top-16 right-4 z-20 transition-transform duration-200 ${
          panelOpen ? 'translate-x-0' : 'translate-x-[calc(100%+16px)]'
        }`}
      >
        <div className="w-[300px] max-h-[calc(100vh-8.5rem)] overflow-y-auto bg-zinc-950/92 border border-white/15 rounded-xl p-4 space-y-4">
          <div className="flex items-center justify-between border-b border-white/10 pb-2">
            <span className="text-xs font-semibold text-white">Modalità Editor 3D</span>
            <button
              onClick={() => setPanelOpen(false)}
              title="Comprimi pannello"
              className="p-1 rounded-md text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* Selettore Canale: Corsia Box vs Limiti Tracciato & Linee Bianche */}
          <div className="grid grid-cols-1 gap-1.5">
            {(
              [
                {
                  id: 'pit' as const,
                  label: '🔧 Corsia Box',
                  meta: `${customPoints.length} pt`,
                  activeClass: 'bg-amber-500 border-amber-300 text-zinc-950',
                },
                {
                  id: 'left' as const,
                  label: '⬜ Bordo Sinistro',
                  meta: `${edgesData.leftEdgePoints?.length ?? 0} pt${edgesData.leftEdgeClosed ? ' · ↻' : ''}`,
                  activeClass: 'bg-zinc-100 border-white text-zinc-950',
                },
                {
                  id: 'right' as const,
                  label: '⬜ Bordo Destro',
                  meta: `${edgesData.rightEdgePoints?.length ?? 0} pt${edgesData.rightEdgeClosed ? ' · ↻' : ''}`,
                  activeClass: 'bg-zinc-100 border-white text-zinc-950',
                },
                {
                  id: 'curb' as const,
                  label: '🟥⬜ Cordolo Esterno',
                  meta: `${edgesData.curbLimitPoints?.length ?? 0} pt`,
                  activeClass: 'bg-rose-600 border-rose-300 text-white',
                },
              ]
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectEditorMode(item.id)}
                className={`w-full px-3 py-2 rounded-lg border text-xs font-bold flex items-center justify-between cursor-pointer transition-colors ${
                  editorMode === item.id
                    ? item.activeClass
                    : 'bg-zinc-900 border-white/10 text-zinc-200 hover:bg-zinc-800'
                }`}
              >
                <span>{item.label}</span>
                <span className="font-mono tabular-nums text-[10px] opacity-85">{item.meta}</span>
              </button>
            ))}
          </div>

          {editorMode === 'pit' ? (
            <div className="border-t border-white/10 pt-3 space-y-4">
              <div className="text-[11px] font-semibold text-zinc-300">Parametri Corsia Box</div>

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

            </div>
          ) : (
            <div className="border-t border-white/10 pt-3 space-y-3">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-white">
                  {editorMode === 'left'
                    ? '⬜ Bordo Sinistro'
                    : editorMode === 'right'
                      ? '⬜ Bordo Destro'
                      : '🟥⬜ Cordolo Esterno'}
                </span>
                <span className="font-mono tabular-nums text-amber-300">
                  {editorMode === 'left'
                    ? `${edgesData.leftEdgePoints?.length ?? 0} pt · ${edgesData.leftStrokeLengths?.length ?? (edgesData.leftEdgePoints?.length ? 1 : 0)} tratti`
                    : editorMode === 'right'
                      ? `${edgesData.rightEdgePoints?.length ?? 0} pt · ${edgesData.rightStrokeLengths?.length ?? (edgesData.rightEdgePoints?.length ? 1 : 0)} tratti`
                      : `${edgesData.curbLimitPoints?.length ?? 0} pt · ${edgesData.curbStrokeLengths?.length ?? (edgesData.curbLimitPoints?.length ? 1 : 0)} tratti`}
                </span>
              </div>

              <button
                type="button"
                disabled={isLoading || loadStatus.phase === 'FALLBACK'}
                onClick={handleAutoGenerateEdges}
                className="w-full py-2.5 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 border border-amber-300 text-xs font-bold text-zinc-950 cursor-pointer transition-colors disabled:opacity-50"
              >
                ✨ Genera Traccia Auto
              </button>

              {isMap2DMode ? (
                <div className="w-full py-2 px-3 rounded-lg border border-sky-300/60 bg-sky-600/25 text-[11px] font-bold text-sky-100 text-center">
                  🗺️ Vista Mappa 2D (S Pen) Attiva
                </div>
              ) : (
                <button
                  type="button"
                  disabled={isLoading || loadStatus.phase === 'FALLBACK'}
                  onClick={handleToggleFreehandEdgeMode}
                  className={`w-full py-2.5 px-3 rounded-lg border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50 ${
                    isFreehandEdgeMode
                      ? 'bg-emerald-600 hover:bg-emerald-500 border-emerald-300 text-white'
                      : 'bg-sky-600 hover:bg-sky-500 border-sky-300 text-white'
                  }`}
                >
                  {isFreehandEdgeMode
                    ? '✏️ Disegno Libero ATTIVO (Sblocca Camera)'
                    : '✏️ Disegno Libero (Blocca Camera)'}
                </button>
              )}

              <p className="text-[11px] leading-snug text-zinc-400">
                {isMap2DMode
                  ? 'Solo S Pen: trascina un pallino, tocca la linea rossa per aggiungerne uno, doppio tocco per eliminarlo. Le dita muovono e zoomano la mappa.'
                  : isFreehandEdgeMode
                    ? 'Solo S Pen: trascina pallini, tocca la linea rossa per aggiungerne uno, doppio tocco per eliminare, o disegna sull’asfalto.'
                    : 'Solo S Pen: trascina pallini, tocca la linea rossa per aggiungerne uno, doppio tocco per eliminare. Le dita muovono la visuale.'}
              </p>

              <div className="grid grid-cols-1 gap-1.5">
                <button
                  type="button"
                  onClick={handleUndoEdgeStroke}
                  disabled={
                    (edgeChannel === 'left'
                      ? edgesData.leftEdgePoints?.length ?? 0
                      : edgeChannel === 'right'
                        ? edgesData.rightEdgePoints?.length ?? 0
                        : edgesData.curbLimitPoints?.length ?? 0) === 0
                  }
                  className="w-full py-2 px-3 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-white/15 text-xs font-semibold text-zinc-200 cursor-pointer disabled:opacity-40"
                >
                  ↩️ Annulla Tratto
                </button>
                <button
                  type="button"
                  disabled={
                    edgeChannel === 'curb' ||
                    (edgeChannel === 'left'
                      ? edgesData.leftEdgePoints?.length ?? 0
                      : edgesData.rightEdgePoints?.length ?? 0) < 3
                  }
                  onClick={handleToggleCloseEdgeLoop}
                  className={`w-full py-2 px-3 rounded-lg border text-xs font-semibold cursor-pointer disabled:opacity-40 ${
                    (edgeChannel === 'left' && edgesData.leftEdgeClosed) ||
                    (edgeChannel === 'right' && edgesData.rightEdgeClosed)
                      ? 'bg-amber-500 border-amber-300 text-zinc-950'
                      : 'bg-zinc-900 hover:bg-zinc-800 border-white/15 text-zinc-200'
                  }`}
                >
                  🔄 Chiudi Anello
                </button>
                <button
                  type="button"
                  onClick={handleResetEdgeChannel}
                  disabled={
                    (edgeChannel === 'left'
                      ? edgesData.leftEdgePoints?.length ?? 0
                      : edgeChannel === 'right'
                        ? edgesData.rightEdgePoints?.length ?? 0
                        : edgesData.curbLimitPoints?.length ?? 0) === 0
                  }
                  className="w-full py-2 px-3 rounded-lg bg-zinc-900 hover:bg-rose-950/80 border border-rose-500/30 text-xs font-semibold text-rose-300 cursor-pointer disabled:opacity-40"
                >
                  🗑️ Reset Canale
                </button>
              </div>
            </div>
          )}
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

      {/* Per-Circuit Quick Copy Modal */}
      {showExportPartsModal && (
        <div
          className="fixed inset-0 z-[140] bg-black/70 flex items-center justify-center p-4"
          onClick={() => setShowExportPartsModal(false)}
        >
          <div
            className="w-full max-w-md max-h-[82vh] flex flex-col rounded-2xl bg-zinc-950 border border-white/15 shadow-2xl p-5 gap-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 shrink-0">
              <div>
                <h3 className="text-sm font-bold text-white">Esporta Codice per Circuito</h3>
                <p className="text-xs text-zinc-400 mt-1">
                  Copia ogni singolo blocco senza superare il limite degli appunti Android.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowExportPartsModal(false)}
                className="p-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-zinc-300 hover:text-white cursor-pointer"
                aria-label="Chiudi modale"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto pr-1 space-y-2">
              <button
                type="button"
                onClick={() => handleCopyExportItem('header')}
                className={`w-full px-3.5 py-2.5 rounded-xl border text-xs font-bold flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                  copiedExportItems.header
                    ? 'bg-emerald-600 border-emerald-400 text-white'
                    : 'bg-zinc-900 hover:bg-zinc-800 border-white/15 text-zinc-100'
                }`}
              >
                <span>📋 Intestazione</span>
                {copiedExportItems.header ? (
                  <span className="flex items-center gap-1 text-[11px]">✓ Copiato</span>
                ) : (
                  <Copy className="w-3.5 h-3.5 shrink-0 text-zinc-400" />
                )}
              </button>

              {GLB_TRACK_ORDER.map((key, idx) => {
                const isCopiedA = Boolean(copiedExportItems[`${key}:A`]);
                const isCopiedB = Boolean(copiedExportItems[`${key}:B`]);
                const label = `${idx + 1}. ${GLB_TRACKS[key].label}`;
                return (
                  <div key={key} className="space-y-1.5">
                    <button
                      type="button"
                      onClick={() => handleCopyExportItem(key, 'A')}
                      className={`w-full px-3.5 py-2.5 rounded-xl border text-xs font-bold flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                        isCopiedA
                          ? 'bg-emerald-600 border-emerald-400 text-white'
                          : 'bg-zinc-900 hover:bg-zinc-800 border-white/15 text-zinc-100'
                      }`}
                    >
                      <span>{`📋 ${label} - Parte A (Box + Sx)`}</span>
                      {isCopiedA ? (
                        <span className="flex items-center gap-1 text-[11px] shrink-0">✓ Copiato</span>
                      ) : (
                        <Copy className="w-3.5 h-3.5 shrink-0 text-zinc-400" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopyExportItem(key, 'B')}
                      className={`w-full px-3.5 py-2.5 rounded-xl border text-xs font-bold flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                        isCopiedB
                          ? 'bg-emerald-600 border-emerald-400 text-white'
                          : 'bg-zinc-900 hover:bg-zinc-800 border-white/15 text-zinc-100'
                      }`}
                    >
                      <span>{`📋 ${label} - Parte B (Dx + Cordoli)`}</span>
                      {isCopiedB ? (
                        <span className="flex items-center gap-1 text-[11px] shrink-0">✓ Copiato</span>
                      ) : (
                        <Copy className="w-3.5 h-3.5 shrink-0 text-zinc-400" />
                      )}
                    </button>
                  </div>
                );
              })}

              <button
                type="button"
                onClick={() => handleCopyExportItem('footer')}
                className={`w-full px-3.5 py-2.5 rounded-xl border text-xs font-bold flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                  copiedExportItems.footer
                    ? 'bg-emerald-600 border-emerald-400 text-white'
                    : 'bg-zinc-900 hover:bg-zinc-800 border-white/15 text-zinc-100'
                }`}
              >
                <span>{'📋 Chiusura };'}</span>
                {copiedExportItems.footer ? (
                  <span className="flex items-center gap-1 text-[11px]">✓ Copiato</span>
                ) : (
                  <Copy className="w-3.5 h-3.5 shrink-0 text-zinc-400" />
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
