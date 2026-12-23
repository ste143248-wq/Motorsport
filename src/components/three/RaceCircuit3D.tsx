import { memo, useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  CareerState,
  Circuit,
  RaceCarTelemetry,
  TireCompound,
  WeatherCondition,
} from '../../types/game';
import { buildFormulaCar, BuiltCarHandle } from '../../utils/carMeshBuilder';
import {
  BASE_LAP_SECONDS,
  RaceSimulationContext,
  stepRaceSimulationTick,
} from '../../utils/raceSimulation';
import { GlbTrackDefinition } from '../../data/glbTracks';
import {
  GlbLoadStatus,
  GraphicsQuality,
  loadAndPrepareGlbTrack,
  LoadedGlbTrack,
} from '../../utils/glbTrackLoader';
import {
  createBiomeGroundTexture,
  createCurbBiomeTexture,
  createGrandstandCrowdTexture,
  createPitLaneTexture,
  createRunoffTexture,
  createStartFinishTexture,
  createTrackAsphaltTexture,
  TrackBiome,
} from '../../utils/trackTextures';

export type BroadcastCameraMode = 'OVERVIEW' | 'P1' | 'P2' | 'MEDIA' | 'PIT_ZOOM';
export type RaceSessionMode = 'PRACTICE' | 'QUALIFYING' | 'RACE';

export interface RaceHudSnapshot {
  activeWeather: WeatherCondition;
  scLapsRemaining: number;
  leaderLap: number;
  raceTimeSec: number;
  leaderFinished: boolean;
  sortedCars: RaceCarTelemetry[];
}

interface RaceCircuit3DProps {
  circuit: Circuit;
  career: CareerState;
  forecast: WeatherCondition[];
  raceSpeed: number;
  carsRef: React.MutableRefObject<RaceCarTelemetry[]>;
  simCtxRef: React.MutableRefObject<RaceSimulationContext>;
  cameraMode: BroadcastCameraMode;
  activeFollowSlot?: 1 | 2;
  sessionMode?: RaceSessionMode;
  weather: WeatherCondition;
  safetyCarActive: boolean;
  safetyCarProgressRef: React.MutableRefObject<number>;
  onHudSync: (snapshot: RaceHudSnapshot) => void;
  glbTrack?: GlbTrackDefinition | null;
  graphicsQuality?: GraphicsQuality;
  onGlbStatusChange?: (status: GlbLoadStatus) => void;
  onTrackSplineReady?: (points: [number, number, number][]) => void;
  onStartLightsChange?: (lightsLit: number, raceStarted: boolean) => void;
  onCircuitReadyChange?: (ready: boolean) => void;
}

const TRACK_WIDTH = 20.0;
const HALF_TRACK = TRACK_WIDTH * 0.5;
const PIT_WIDTH = 11.0;
const PIT_OFFSET = HALF_TRACK + 11.5; // +side points inward (-Z on main straight)
const CAR_SCALE = 1.15;

// Strict vertical layer separation (ZERO Z-fighting!)
const Y_GROUND = 0.0;
const Y_RUNOFF = 0.04;
const Y_ASPHALT = 0.08;
const Y_MARKINGS = 0.095;
const Y_CARS = 0.1;
const Y_CURB_BASE = 0.11;
const Y_CURB_PEAK = 0.28;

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

/**
 * Generates a horizontal ribbon along `curve` with +Y upward normals (CCW winding: a, c, b, b, c, d).
 */
function buildRibbonGeometry(
  curve: THREE.CatmullRomCurve3,
  segments: number,
  width: number,
  lateralOffset = 0,
  yOffset = Y_ASPHALT,
  uvRepeatY = 1,
  tStart = 0,
  tEnd = 1,
  closed = true
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const up = new THREE.Vector3(0, 1, 0);

  for (let i = 0; i <= segments; i++) {
    const f = i / segments;
    const rawT = closed ? f % 1 : tStart + (tEnd - tStart) * f;
    const t = ((rawT % 1) + 1) % 1;
    const pt = curve.getPointAt(t);
    const tan = curve.getTangentAt(t).normalize();
    const side = new THREE.Vector3().crossVectors(up, tan).normalize();

    const center = pt.clone().addScaledVector(side, lateralOffset);
    const left = center.clone().addScaledVector(side, -width * 0.5);
    const right = center.clone().addScaledVector(side, width * 0.5);

    positions.push(left.x, yOffset, left.z, right.x, yOffset, right.z);
    uvs.push(0, f * uvRepeatY, 1, f * uvRepeatY);

    if (i < segments) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      // Upward (+Y) normal winding: (left_i, left_{i+1}, right_i) and (right_i, left_{i+1}, right_{i+1})
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds raised 3D beveled red/white curbs strictly along curved sections (y = 0.11 base -> 0.28 peak).
 */
function buildCurbSegmentsGeometry(
  curve: THREE.CatmullRomCurve3,
  samples: number,
  sideSign: 1 | -1,
  baseOffset: number,
  width: number
): THREE.BufferGeometry | null {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const up = new THREE.Vector3(0, 1, 0);

  const isCurved = new Array<boolean>(samples).fill(false);
  for (let i = 0; i < samples; i++) {
    const tA = ((i - 1) / samples + 1) % 1;
    const tB = ((i + 1) / samples + 1) % 1;
    const tanA = curve.getTangentAt(tA).normalize();
    const tanB = curve.getTangentAt(tB).normalize();
    const turn = 1 - tanA.dot(tanB);
    isCurved[i] = turn > 0.0018;
  }

  let vCursor = 0;
  let i = 0;
  while (i < samples) {
    if (!isCurved[i]) {
      i++;
      continue;
    }
    const start = i;
    while (i < samples && isCurved[i]) i++;
    const end = Math.min(samples, i + 1);
    if (end - start < 2) continue;

    for (let k = start; k <= end; k++) {
      const t = (k % samples) / samples;
      const pt = curve.getPointAt(t);
      const tan = curve.getTangentAt(t).normalize();
      const side = new THREE.Vector3().crossVectors(up, tan).normalize();

      const inner = pt.clone().addScaledVector(side, sideSign * baseOffset);
      const peak = pt.clone().addScaledVector(side, sideSign * (baseOffset + width * 0.45));
      const outer = pt.clone().addScaledVector(side, sideSign * (baseOffset + width));

      positions.push(
        inner.x, Y_CURB_BASE, inner.z,
        peak.x, Y_CURB_PEAK, peak.z,
        outer.x, Y_CURB_BASE, outer.z
      );
      const v = (k - start) * 0.35;
      uvs.push(0, v, 0.5, v, 1, v);

      if (k < end) {
        const a = vCursor;
        const b = vCursor + 1;
        const c = vCursor + 2;
        const d = vCursor + 3;
        const e = vCursor + 4;
        const f = vCursor + 5;
        if (sideSign === 1) {
          indices.push(a, d, b, b, d, e, b, e, c, c, e, f);
        } else {
          indices.push(a, b, d, b, e, d, b, c, e, c, f, e);
        }
      }
      vCursor += 3;
    }
  }

  if (positions.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildGuardrailGeometry(
  curve: THREE.CatmullRomCurve3,
  segments: number,
  sideSign: 1 | -1,
  offset: number,
  height: number,
  skipPitOpening: boolean
): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  let vertBase = 0;

  for (let i = 0; i < segments; i++) {
    const t0 = i / segments;
    const t1 = (i + 1) / segments;
    if (skipPitOpening && (t0 > 0.83 || t0 < 0.145)) continue;

    const p0 = curve.getPointAt(t0);
    const tan0 = curve.getTangentAt(t0).normalize();
    const side0 = new THREE.Vector3().crossVectors(up, tan0).normalize();

    const p1 = curve.getPointAt(t1 % 1);
    const tan1 = curve.getTangentAt(t1 % 1).normalize();
    const side1 = new THREE.Vector3().crossVectors(up, tan1).normalize();

    const a = p0.clone().addScaledVector(side0, sideSign * offset);
    const b = p1.clone().addScaledVector(side1, sideSign * offset);

    positions.push(
      a.x, 0.1, a.z,
      a.x, 0.1 + height, a.z,
      b.x, 0.1, b.z,
      b.x, 0.1 + height, b.z
    );
    indices.push(
      vertBase, vertBase + 1, vertBase + 2,
      vertBase + 1, vertBase + 3, vertBase + 2
    );
    vertBase += 4;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildDistanceMask(curve: THREE.CatmullRomCurve3, samples = 160): THREE.Vector3[] {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < samples; i++) {
    pts.push(curve.getPointAt(i / samples));
  }
  return pts;
}

function isFarFromTrack(x: number, z: number, mask: THREE.Vector3[], minDistSq: number): boolean {
  for (let i = 0; i < mask.length; i++) {
    const dx = x - mask[i].x;
    const dz = z - mask[i].z;
    if (dx * dx + dz * dz < minDistSq) return false;
  }
  return true;
}

function buildMultiSphereTree(
  x: number,
  z: number,
  scale: number,
  trunkMat: THREE.Material,
  leafMats: THREE.Material[],
  seed: number,
  geoms: THREE.BufferGeometry[]
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, 0, z);

  const trunkGeo = new THREE.CylinderGeometry(0.45 * scale, 0.65 * scale, 5.5 * scale, 7);
  geoms.push(trunkGeo);
  const trunk = new THREE.Mesh(trunkGeo, trunkMat);
  trunk.position.y = 2.75 * scale;
  trunk.castShadow = false;
  trunk.receiveShadow = true;
  g.add(trunk);

  const puffs: [number, number, number, number][] = [
    [0, 6.8, 0, 3.4],
    [-1.9, 5.8, 1.1, 2.4],
    [1.8, 5.9, -1.0, 2.3],
    [0.5, 7.9, 1.1, 2.1],
  ];
  puffs.forEach(([px, py, pz, r], idx) => {
    const sg = new THREE.SphereGeometry(r * scale, 9, 7);
    geoms.push(sg);
    const leaf = new THREE.Mesh(sg, leafMats[(seed + idx) % leafMats.length]);
    leaf.position.set(px * scale, py * scale, pz * scale);
    leaf.castShadow = false;
    leaf.receiveShadow = true;
    g.add(leaf);
  });

  return g;
}

function buildPalmTree(
  x: number,
  z: number,
  scale: number,
  trunkMat: THREE.Material,
  frondMat: THREE.Material,
  geoms: THREE.BufferGeometry[]
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, 0, z);

  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.55 * scale, 4.5 * scale, 0.25 * scale),
    new THREE.Vector3(0.9 * scale, 9.2 * scale, 0.45 * scale),
  ]);
  const trunkGeo = new THREE.TubeGeometry(curve, 8, 0.4 * scale, 6, false);
  geoms.push(trunkGeo);
  const trunk = new THREE.Mesh(trunkGeo, trunkMat);
  trunk.castShadow = false;
  trunk.receiveShadow = true;
  g.add(trunk);

  const top = new THREE.Vector3(0.9 * scale, 9.2 * scale, 0.45 * scale);
  const frondGeo = new THREE.BoxGeometry(0.9 * scale, 0.16 * scale, 5.2 * scale);
  geoms.push(frondGeo);

  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const pivot = new THREE.Group();
    pivot.position.copy(top);
    pivot.rotation.y = a;
    const frond = new THREE.Mesh(frondGeo, frondMat);
    frond.position.set(0, -0.35 * scale, 2.2 * scale);
    frond.rotation.x = 0.36;
    frond.castShadow = false;
    frond.receiveShadow = true;
    pivot.add(frond);
    g.add(pivot);
  }
  return g;
}

function buildYacht(
  x: number,
  z: number,
  rotY: number,
  scale: number,
  hullMat: THREE.Material,
  glassMat: THREE.Material,
  deckMat: THREE.Material,
  geoms: THREE.BufferGeometry[]
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, 0.08, z);
  g.rotation.y = rotY;

  const hullShape = new THREE.Shape();
  hullShape.moveTo(0, 14 * scale);
  hullShape.quadraticCurveTo(4.6 * scale, 7 * scale, 4.4 * scale, -10.5 * scale);
  hullShape.lineTo(-4.4 * scale, -10.5 * scale);
  hullShape.quadraticCurveTo(-4.6 * scale, 7 * scale, 0, 14 * scale);

  const hullGeo = new THREE.ExtrudeGeometry(hullShape, {
    depth: 2.6 * scale,
    bevelEnabled: true,
    bevelThickness: 0.4 * scale,
    bevelSize: 0.3 * scale,
    bevelSegments: 2,
  });
  hullGeo.rotateX(Math.PI / 2);
  geoms.push(hullGeo);
  const hull = new THREE.Mesh(hullGeo, hullMat);
  hull.position.y = 2.4 * scale;
  hull.castShadow = false;
  hull.receiveShadow = true;
  g.add(hull);

  const deckGeo = new THREE.BoxGeometry(6.4 * scale, 0.45 * scale, 15.5 * scale);
  geoms.push(deckGeo);
  const deck = new THREE.Mesh(deckGeo, deckMat);
  deck.position.set(0, 2.7 * scale, -1.0 * scale);
  g.add(deck);

  const cabinGeo = new THREE.BoxGeometry(5.6 * scale, 2.5 * scale, 11.2 * scale);
  geoms.push(cabinGeo);
  const cabin = new THREE.Mesh(cabinGeo, hullMat);
  cabin.position.set(0, 4.1 * scale, -1.0 * scale);
  cabin.castShadow = false;
  cabin.receiveShadow = true;
  g.add(cabin);

  const glassGeo = new THREE.BoxGeometry(5.76 * scale, 0.9 * scale, 9.6 * scale);
  geoms.push(glassGeo);
  const glass = new THREE.Mesh(glassGeo, glassMat);
  glass.position.set(0, 4.3 * scale, -0.8 * scale);
  g.add(glass);

  const flyGeo = new THREE.BoxGeometry(4.0 * scale, 1.45 * scale, 6.4 * scale);
  geoms.push(flyGeo);
  const fly = new THREE.Mesh(flyGeo, hullMat);
  fly.position.set(0, 6.0 * scale, -2.4 * scale);
  g.add(fly);

  return g;
}

interface PositionBadgeHandle {
  sprite: THREE.Sprite;
  lastKey: string;
  update: (pos: number, playerSlot: 1 | 2 | null, inPit: boolean) => void;
  dispose: () => void;
}

function createPlayerBadge(): PositionBadgeHandle {
  const canvas = document.createElement('canvas');
  canvas.width = 96;
  canvas.height = 40;
  const ctx = canvas.getContext('2d')!;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;

  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    sizeAttenuation: true,
  });

  const sprite = new THREE.Sprite(mat);
  sprite.renderOrder = 30;
  // Discreet compact helmet label (max 0.44 units high, visible only up close)
  sprite.scale.set(1.05, 0.44, 1);

  const handle: PositionBadgeHandle = {
    sprite,
    lastKey: '',
    update(pos, playerSlot, inPit) {
      const key = `${pos}_${playerSlot}_${inPit ? 'P' : 'T'}`;
      if (handle.lastKey === key) return;
      handle.lastKey = key;

      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      const bg = playerSlot === 1 ? '#f97316' : '#0ea5e9';
      ctx.beginPath();
      ctx.roundRect(4, 4, w - 8, h - 8, 8);
      ctx.fillStyle = bg;
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();

      ctx.font = '800 22px Inter, system-ui, sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(inPit ? 'PIT' : `P${pos}`, w / 2, h / 2 + 1);
      tex.needsUpdate = true;
    },
    dispose() {
      tex.dispose();
      mat.dispose();
    },
  };
  return handle;
}

function getBiomePalette(biome: TrackBiome, isWet: boolean) {
  if (biome === 'NIGHT') {
    return {
      bg: 0x060a14,
      fog: 0.00055,
      sunCol: 0xdbeafe,
      sunInt: 1.15,
      hemiSky: 0x60a5fa,
      hemiGround: 0x0f172a,
      hemiInt: 0.72,
      exposure: 1.2,
    };
  }
  if (biome === 'DESERT') {
    return {
      bg: isWet ? 0x6b7280 : 0xe9b87a,
      fog: isWet ? 0.0008 : 0.00045,
      sunCol: isWet ? 0xe2e8f0 : 0xffc682,
      sunInt: isWet ? 1.2 : 2.35,
      hemiSky: 0xfde68a,
      hemiGround: 0x78350f,
      hemiInt: 0.74,
      exposure: 1.08,
    };
  }
  if (biome === 'HARBOUR') {
    return {
      bg: isWet ? 0x334155 : 0x7dd3fc,
      fog: isWet ? 0.00085 : 0.0004,
      sunCol: isWet ? 0xdbeafe : 0xfff8e7,
      sunInt: isWet ? 1.15 : 2.2,
      hemiSky: 0xbae6fd,
      hemiGround: 0x334155,
      hemiInt: 0.82,
      exposure: 1.08,
    };
  }
  return {
    bg: isWet ? 0x334155 : 0x7fb5d5,
    fog: isWet ? 0.0009 : 0.00042,
    sunCol: isWet ? 0xdbeafe : 0xfff5e0,
    sunInt: isWet ? 1.15 : 2.15,
    hemiSky: 0xbae6fd,
    hemiGround: 0x1e3a1e,
    hemiInt: 0.78,
    exposure: 1.06,
  };
}

function createSoftParticleTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(
    size * 0.5,
    size * 0.5,
    0,
    size * 0.5,
    size * 0.5,
    size * 0.5
  );
  grad.addColorStop(0.0, 'rgba(248, 252, 255, 0.95)');
  grad.addColorStop(0.35, 'rgba(219, 234, 254, 0.52)');
  grad.addColorStop(0.7, 'rgba(186, 230, 253, 0.14)');
  grad.addColorStop(1.0, 'rgba(186, 230, 253, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

// Pre-allocated math helpers (zero GC inside animation loop)
const _pt = new THREE.Vector3();
const _tan = new THREE.Vector3();
const _side = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _carPos = new THREE.Vector3();
const _lookTarget = new THREE.Vector3();
const _desiredCamPos = new THREE.Vector3();
const _currentLook = new THREE.Vector3(0, 0, 147);
const _occRaycaster = new THREE.Raycaster();
const _occDir = new THREE.Vector3();
const _occTarget = new THREE.Vector3();
const _prevTan = new THREE.Vector3();
const _nextTan = new THREE.Vector3();
const _lookMat = new THREE.Matrix4();
const _targetQuat = new THREE.Quaternion();
const _sampleFront = new THREE.Vector3();
const _sampleRear = new THREE.Vector3();
const _pitCenterPt = new THREE.Vector3();
const _pitOffset = new THREE.Vector3();
const _pitLatDir = new THREE.Vector3();
const _moveDir = new THREE.Vector3();

// Exact TV Broadcast 3/4 camera constants relative to followed car (forward = tangent, right = (-tangent.z, 0, tangent.x))
const P1_CAM_BACK = 13.5;
const P1_CAM_HEIGHT = 7.2;
const P1_CAM_LOOK_AHEAD = 10.0;

const P2_CAM_BACK = 14.5;
const P2_CAM_HEIGHT = 9.5;
const P2_CAM_LOOK_AHEAD = 10.0;

const P_CAM_RIGHT = 3.5;
const P_CAM_LOOK_Y = 0.8;

const MEDIA_CAM_BACK = 6.0;
const MEDIA_CAM_RIGHT = 26.0;
const MEDIA_CAM_HEIGHT = 21.0;
const MEDIA_CAM_LOOK_AHEAD = 3.0;

function RaceCircuit3D({
  circuit,
  career,
  forecast,
  raceSpeed,
  carsRef,
  simCtxRef,
  cameraMode,
  activeFollowSlot = 1,
  sessionMode = 'RACE',
  weather,
  safetyCarActive,
  safetyCarProgressRef,
  onHudSync,
  glbTrack = null,
  graphicsQuality = 'HIGH',
  onGlbStatusChange,
  onTrackSplineReady,
  onStartLightsChange,
  onCircuitReadyChange,
}: RaceCircuit3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const cameraModeRef = useRef<BroadcastCameraMode>(cameraMode);
  const activeFollowSlotRef = useRef<1 | 2>(activeFollowSlot);
  const sessionModeRef = useRef<RaceSessionMode>(sessionMode);
  const weatherRef = useRef<WeatherCondition>(weather);
  const safetyCarActiveRef = useRef<boolean>(safetyCarActive);
  const raceSpeedRef = useRef<number>(raceSpeed);
  const careerRef = useRef<CareerState>(career);
  const forecastRef = useRef<WeatherCondition[]>(forecast);
  const onHudSyncRef = useRef(onHudSync);
  const graphicsQualityRef = useRef<GraphicsQuality>(graphicsQuality);
  const onGlbStatusRef = useRef(onGlbStatusChange);
  const onTrackSplineReadyRef = useRef(onTrackSplineReady);
  const onStartLightsRef = useRef(onStartLightsChange);
  const onCircuitReadyRef = useRef(onCircuitReadyChange);
  const resetStartLightsFnRef = useRef<(() => void) | null>(null);

  const biome: TrackBiome =
    circuit.mapTheme ?? (circuit.isNight ? 'NIGHT' : 'PARK');

  const envRefs = useRef<{
    scene: THREE.Scene;
    renderer: THREE.WebGLRenderer;
    asphaltMat: THREE.MeshStandardMaterial;
    pitAsphaltMat: THREE.MeshStandardMaterial | null;
    dryTex: THREE.CanvasTexture;
    wetTex: THREE.CanvasTexture;
    pitDryTex: THREE.CanvasTexture;
    pitWetTex: THREE.CanvasTexture;
    rainSystem: THREE.LineSegments;
    spraySystem: THREE.Points;
    sunLight: THREE.DirectionalLight;
    hemiLight: THREE.HemisphereLight;
    isSoftwareGl: boolean;
  } | null>(null);

  // Assign dynamic telemetry/callback props directly to refs during render (zero extra useEffects on HUD ticks)
  cameraModeRef.current = cameraMode;
  activeFollowSlotRef.current = activeFollowSlot;
  raceSpeedRef.current = raceSpeed;
  careerRef.current = career;
  forecastRef.current = forecast;
  onHudSyncRef.current = onHudSync;
  onGlbStatusRef.current = onGlbStatusChange;
  onTrackSplineReadyRef.current = onTrackSplineReady;
  onStartLightsRef.current = onStartLightsChange;
  onCircuitReadyRef.current = onCircuitReadyChange;
  safetyCarActiveRef.current = safetyCarActive;

  useEffect(() => {
    const prev = sessionModeRef.current;
    sessionModeRef.current = sessionMode;
    if (sessionMode === 'RACE' && prev !== 'RACE') {
      resetStartLightsFnRef.current?.();
    }
  }, [sessionMode]);

  useEffect(() => {
    graphicsQualityRef.current = graphicsQuality;
    const refs = envRefs.current;
    if (!refs) return;
    const isLow = graphicsQuality === 'LOW' || refs.isSoftwareGl;
    const dpr = isLow
      ? 0.85
      : graphicsQuality === 'MEDIUM'
        ? Math.min(window.devicePixelRatio, 1.1)
        : Math.min(window.devicePixelRatio, 1.45);
    refs.renderer.setPixelRatio(dpr);
    const shadowsEnabled = !refs.isSoftwareGl && graphicsQuality === 'HIGH';
    refs.renderer.shadowMap.enabled = shadowsEnabled;
    refs.sunLight.castShadow = shadowsEnabled;
    refs.rainSystem.visible =
      !isLow &&
      (weatherRef.current === WeatherCondition.LIGHT_RAIN ||
        weatherRef.current === WeatherCondition.HEAVY_RAIN);
    refs.spraySystem.visible =
      !isLow &&
      (weatherRef.current === WeatherCondition.LIGHT_RAIN ||
        weatherRef.current === WeatherCondition.HEAVY_RAIN);
  }, [graphicsQuality]);

  useEffect(() => {
    weatherRef.current = weather;
    const refs = envRefs.current;
    if (!refs) return;

    const isWet =
      weather === WeatherCondition.LIGHT_RAIN ||
      weather === WeatherCondition.HEAVY_RAIN;
    const isLow = graphicsQualityRef.current === 'LOW' || refs.isSoftwareGl;
    const pal = getBiomePalette(biome, isWet);

    refs.scene.background = new THREE.Color(pal.bg);
    refs.scene.fog = new THREE.FogExp2(pal.bg, isWet ? pal.fog * 1.45 : pal.fog);
    refs.sunLight.color.set(pal.sunCol);
    refs.sunLight.intensity = pal.sunInt;
    refs.hemiLight.intensity = pal.hemiInt;
    refs.renderer.toneMappingExposure = 1.15;

    const glossy = isWet || biome === 'NIGHT';
    refs.asphaltMat.map = isWet ? refs.wetTex : refs.dryTex;
    refs.asphaltMat.roughness = isWet ? 0.14 : biome === 'NIGHT' ? 0.24 : 0.78;
    refs.asphaltMat.metalness = glossy ? 0.34 : 0.08;
    refs.asphaltMat.needsUpdate = true;

    if (refs.pitAsphaltMat) {
      refs.pitAsphaltMat.map = isWet ? refs.pitWetTex : refs.pitDryTex;
      refs.pitAsphaltMat.roughness = isWet ? 0.14 : biome === 'NIGHT' ? 0.28 : 0.9;
      refs.pitAsphaltMat.metalness = glossy ? 0.34 : 0.05;
      refs.pitAsphaltMat.needsUpdate = true;
    }

    refs.rainSystem.visible = !isLow && isWet;
    refs.spraySystem.visible = !isLow && isWet;
  }, [weather, biome]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    const width = container.clientWidth || 960;
    const height = container.clientHeight || 540;
    const isWetInit =
      weatherRef.current === WeatherCondition.LIGHT_RAIN ||
      weatherRef.current === WeatherCondition.HEAVY_RAIN;
    const isNightInit = biome === 'NIGHT';
    const pal = getBiomePalette(biome, isWetInit);

    const qInit = graphicsQualityRef.current;
    const isLowInit = isSoftwareGl || qInit === 'LOW';
    const dprInit = isLowInit
      ? 0.85
      : qInit === 'MEDIUM'
        ? Math.min(window.devicePixelRatio, 1.1)
        : Math.min(window.devicePixelRatio, 1.45);
    const shadowsInit = !isSoftwareGl && qInit === 'HIGH';

    const renderer = new THREE.WebGLRenderer({
      antialias: !isLowInit,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(dprInit);
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = shadowsInit;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(pal.bg);
    scene.fog = new THREE.FogExp2(pal.bg, pal.fog);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    // Broadcast TV camera: FOV 40°, deep far plane for real-world 1:1 km GLB terrains
    const camera = new THREE.PerspectiveCamera(40, width / height, 0.8, 9500);
    camera.position.set(0, 50, 190);
    camera.lookAt(0, 0, 140);

    // Lighting tailored per biome (shadow camera dynamically follows focus target!)
    const hemiLight = new THREE.HemisphereLight(pal.hemiSky, pal.hemiGround, pal.hemiInt);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(pal.sunCol, pal.sunInt);
    const sunOffset =
      biome === 'DESERT'
        ? new THREE.Vector3(-240, 140, 180)
        : biome === 'NIGHT'
          ? new THREE.Vector3(110, 240, 130)
          : new THREE.Vector3(180, 230, 150);
    sunLight.position.copy(sunOffset);
    sunLight.castShadow = shadowsInit;
    sunLight.shadow.mapSize.set(2048, 2048);
    sunLight.shadow.camera.left = -90;
    sunLight.shadow.camera.right = 90;
    sunLight.shadow.camera.top = 90;
    sunLight.shadow.camera.bottom = -90;
    sunLight.shadow.camera.near = 20;
    sunLight.shadow.camera.far = 650;
    sunLight.shadow.bias = -0.0025;
    sunLight.shadow.normalBias = 0.04;
    scene.add(sunLight);
    scene.add(sunLight.target);

    // Group holding the procedural fallback arena (hidden immediately once the real .glb loads!)
    const proceduralGroup = new THREE.Group();
    scene.add(proceduralGroup);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const disposables: Array<{ dispose: () => void }> = [];
    const geoms: THREE.BufferGeometry[] = [];
    const trackDisp = <T extends { dispose: () => void }>(d: T): T => {
      disposables.push(d);
      return d;
    };

    // Build closed 3.5x Grand Prix spline curve with 4000 arcLengthDivisions for ultra-smooth 60 FPS evaluation
    const pts = circuit.splinePoints.map((p) => new THREE.Vector3(p[0], 0, p[2]));
    const curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal', 0.5);
    curve.arcLengthDivisions = 4000;
    curve.updateArcLengths();
    const distanceMask = buildDistanceMask(curve, 160);

    // 1. Biome Ground Plane (y = 0.00)
    const groundTex = trackDisp(createBiomeGroundTexture(biome, maxAniso));
    groundTex.repeat.set(36, 36);
    const groundGeo = new THREE.PlaneGeometry(2400, 2400);
    groundGeo.rotateX(-Math.PI / 2);
    geoms.push(groundGeo);
    const groundMat = trackDisp(
      new THREE.MeshStandardMaterial({
        map: groundTex,
        roughness: biome === 'HARBOUR' ? 0.78 : 0.94,
        metalness: biome === 'HARBOUR' ? 0.04 : 0.0,
      })
    );
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.position.y = Y_GROUND;
    ground.receiveShadow = true;
    proceduralGroup.add(ground);

    // 2. Runoff Zones (y = 0.04, polygonOffset -1, DoubleSide)
    const runoffTex = trackDisp(createRunoffTexture(biome, maxAniso));
    const runoffMat = trackDisp(
      new THREE.MeshStandardMaterial({
        map: runoffTex,
        roughness: biome === 'HARBOUR' || biome === 'NIGHT' ? 0.75 : 0.96,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    );
    const runoffOutGeo = buildRibbonGeometry(curve, 320, 10.5, -(HALF_TRACK + 5.25), Y_RUNOFF, 1);
    const runoffInGeo = buildRibbonGeometry(curve, 320, 7.0, HALF_TRACK + 3.5, Y_RUNOFF, 1);
    geoms.push(runoffOutGeo, runoffInGeo);
    const runoffOut = new THREE.Mesh(runoffOutGeo, runoffMat);
    const runoffIn = new THREE.Mesh(runoffInGeo, runoffMat);
    runoffOut.receiveShadow = true;
    runoffIn.receiveShadow = true;
    proceduralGroup.add(runoffOut, runoffIn);

    // 3. Asphalt Road Ribbon (width = 20, y = 0.08, polygonOffset -2, DoubleSide)
    const dryTex = trackDisp(createTrackAsphaltTexture(false, isNightInit, maxAniso));
    const wetTex = trackDisp(createTrackAsphaltTexture(true, isNightInit, maxAniso));
    const pitDryTex = trackDisp(dryTex.clone());
    pitDryTex.repeat.set(1, 5);
    pitDryTex.needsUpdate = true;
    const pitWetTex = trackDisp(wetTex.clone());
    pitWetTex.repeat.set(1, 5);
    pitWetTex.needsUpdate = true;
    let pitAsphaltMatRef: THREE.MeshStandardMaterial | null = null;
    const trackGeo = buildRibbonGeometry(curve, 480, TRACK_WIDTH, 0, Y_ASPHALT, 1);
    geoms.push(trackGeo);
    const asphaltMat = trackDisp(
      new THREE.MeshStandardMaterial({
        map: isWetInit ? wetTex : dryTex,
        roughness: isWetInit ? 0.14 : isNightInit ? 0.24 : 0.78,
        metalness: isWetInit || isNightInit ? 0.34 : 0.08,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      })
    );
    const trackMesh = new THREE.Mesh(trackGeo, asphaltMat);
    trackMesh.castShadow = false;
    trackMesh.receiveShadow = true;
    proceduralGroup.add(trackMesh);

    // 4. Raised 3D Curbs strictly along corners (y = 0.11 base -> 0.28 peak, DoubleSide)
    const curbTex = trackDisp(createCurbBiomeTexture(biome, maxAniso));
    const curbMat = trackDisp(
      new THREE.MeshStandardMaterial({
        map: curbTex,
        roughness: 0.6,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      })
    );
    const curbInGeo = buildCurbSegmentsGeometry(curve, 360, 1, HALF_TRACK - 0.15, 2.2);
    const curbOutGeo = buildCurbSegmentsGeometry(curve, 360, -1, HALF_TRACK - 0.15, 2.2);
    if (curbInGeo) {
      geoms.push(curbInGeo);
      const m = new THREE.Mesh(curbInGeo, curbMat);
      m.castShadow = false;
      m.receiveShadow = true;
      proceduralGroup.add(m);
    }
    if (curbOutGeo) {
      geoms.push(curbOutGeo);
      const m = new THREE.Mesh(curbOutGeo, curbMat);
      m.castShadow = false;
      m.receiveShadow = true;
      proceduralGroup.add(m);
    }

    // 5. Metallic Guardrails along track borders
    const railMat = trackDisp(
      new THREE.MeshStandardMaterial({
        color: biome === 'NIGHT' ? 0x64748b : 0xb4b8be,
        metalness: 0.72,
        roughness: 0.34,
        side: THREE.DoubleSide,
      })
    );
    const railOutGeo = buildGuardrailGeometry(curve, 260, -1, HALF_TRACK + 10.6, 1.45, false);
    const railInGeo = buildGuardrailGeometry(curve, 260, 1, HALF_TRACK + 7.2, 1.45, true);
    geoms.push(railOutGeo, railInGeo);
    const railOut = new THREE.Mesh(railOutGeo, railMat);
    const railIn = new THREE.Mesh(railInGeo, railMat);
    railOut.castShadow = false;
    railOut.receiveShadow = true;
    railIn.castShadow = false;
    railIn.receiveShadow = true;
    proceduralGroup.add(railOut, railIn);

    // 6. Start/Finish Checkered Line (y = 0.095); starting grid boxes are built dynamically via gridGroup
    const sfPt = curve.getPointAt(0);
    const sfTan = curve.getTangentAt(0).normalize();
    const sfAngle = Math.atan2(sfTan.x, sfTan.z);

    const sfTex = trackDisp(createStartFinishTexture(maxAniso));
    const sfLineGeo = new THREE.PlaneGeometry(TRACK_WIDTH - 0.8, 3.6);
    sfLineGeo.rotateX(-Math.PI / 2);
    geoms.push(sfLineGeo);
    const sfLineMat = trackDisp(
      new THREE.MeshStandardMaterial({
        map: sfTex,
        roughness: 0.6,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -3,
      })
    );
    const sfLine = new THREE.Mesh(sfLineGeo, sfLineMat);
    sfLine.position.set(sfPt.x, Y_MARKINGS, sfPt.z);
    sfLine.rotation.y = sfAngle;
    sfLine.castShadow = false;
    sfLine.receiveShadow = true;
    proceduralGroup.add(sfLine);

    // 7. Parallel Pit Lane (y = 0.08, DoubleSide, polygonOffset -2)
    const pitCurvePts: THREE.Vector3[] = [];
    for (let i = 0; i <= 24; i++) {
      const rawT = 0.85 + (i / 24) * 0.29;
      const t = rawT % 1;
      const p = curve.getPointAt(t);
      const tan = curve.getTangentAt(t).normalize();
      const side = new THREE.Vector3().crossVectors(_up, tan).normalize();
      const taper = i < 3 ? i / 3 : i > 21 ? (24 - i) / 3 : 1;
      pitCurvePts.push(p.clone().addScaledVector(side, PIT_OFFSET * taper));
    }
    const pitCurve = new THREE.CatmullRomCurve3(pitCurvePts, false);
    const pitTex = trackDisp(createPitLaneTexture(maxAniso));
    const pitGeo = buildRibbonGeometry(pitCurve, 120, PIT_WIDTH, 0, Y_ASPHALT, 1, 0, 1, false);
    geoms.push(pitGeo);
    const pitMat = trackDisp(
      new THREE.MeshStandardMaterial({
        map: pitTex,
        roughness: 0.72,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      })
    );
    const pitMesh = new THREE.Mesh(pitGeo, pitMat);
    pitMesh.castShadow = false;
    pitMesh.receiveShadow = true;
    proceduralGroup.add(pitMesh);

    // Concrete Pit Wall + Team Garages + Player Pit Stall
    const pitWallMat = trackDisp(new THREE.MeshStandardMaterial({ color: 0xe4e4e7, roughness: 0.72 }));
    const pwMid = curve.getPointAt(0.99);
    const pwTan = curve.getTangentAt(0.99).normalize();
    const pwSide = new THREE.Vector3().crossVectors(_up, pwTan).normalize();
    const pwAngle = Math.atan2(pwTan.x, pwTan.z);
    const wallBoxGeo = new THREE.BoxGeometry(1.1, 1.8, 220);
    geoms.push(wallBoxGeo);
    const pitWallMesh = new THREE.Mesh(wallBoxGeo, pitWallMat);
    pitWallMesh.position.copy(pwMid).addScaledVector(pwSide, HALF_TRACK + 2.2).setY(0.9);
    pitWallMesh.rotation.y = pwAngle;
    pitWallMesh.castShadow = false;
    pitWallMesh.receiveShadow = true;
    proceduralGroup.add(pitWallMesh);

    const ledStripGeo = new THREE.BoxGeometry(1.3, 0.25, 220);
    geoms.push(ledStripGeo);
    const ledStripMat = trackDisp(new THREE.MeshBasicMaterial({ color: isNightInit ? 0x38bdf8 : 0xef4444 }));
    const ledStrip = new THREE.Mesh(ledStripGeo, ledStripMat);
    ledStrip.position.copy(pitWallMesh.position).setY(1.9);
    ledStrip.rotation.y = pwAngle;
    proceduralGroup.add(ledStrip);

    const pitMidPt = pitCurve.getPointAt(0.5);
    const pitMidTan = pitCurve.getTangentAt(0.5).normalize();
    const pitMidSide = new THREE.Vector3().crossVectors(_up, pitMidTan).normalize();
    const pitAngle = Math.atan2(pitMidTan.x, pitMidTan.z);

    const garageBodyGeo = new THREE.BoxGeometry(14, 9.5, 195);
    geoms.push(garageBodyGeo);
    const garageMat = trackDisp(
      new THREE.MeshStandardMaterial({
        color: isNightInit ? 0x1e293b : 0x27272a,
        roughness: 0.45,
        metalness: 0.35,
      })
    );
    const garageMesh = new THREE.Mesh(garageBodyGeo, garageMat);
    garageMesh.position.copy(pitMidPt).addScaledVector(pitMidSide, 13.5).setY(4.75);
    garageMesh.rotation.y = pitAngle;
    garageMesh.castShadow = false;
    garageMesh.receiveShadow = true;
    proceduralGroup.add(garageMesh);

    const roofTrimGeo = new THREE.BoxGeometry(16.5, 1.1, 200);
    geoms.push(roofTrimGeo);
    const roofTrimMat = trackDisp(new THREE.MeshStandardMaterial({ color: 0xf4f4f5, roughness: 0.4 }));
    const roofTrim = new THREE.Mesh(roofTrimGeo, roofTrimMat);
    roofTrim.position.copy(pitMidPt).addScaledVector(pitMidSide, 13.0).setY(9.8);
    roofTrim.rotation.y = pitAngle;
    roofTrim.castShadow = false;
    roofTrim.receiveShadow = true;
    proceduralGroup.add(roofTrim);

    const doorGeo = new THREE.PlaneGeometry(11.5, 6.2);
    geoms.push(doorGeo);
    const doorColors = [0xdc0000, 0x0600ef, 0x00d2be, 0xff8700, 0x006f62, 0xe11d48, 0x2563eb, 0xf59e0b, 0x10b981, 0x94a3b8];
    for (let g = 0; g < 10; g++) {
      const dMat = trackDisp(
        new THREE.MeshStandardMaterial({
          color: 0x0f172a,
          emissive: doorColors[g],
          emissiveIntensity: isNightInit ? 0.55 : 0.16,
          roughness: 0.4,
        })
      );
      const door = new THREE.Mesh(doorGeo, dMat);
      const zLocal = (g - 4.5) * 17.5;
      door.position
        .copy(pitMidPt)
        .addScaledVector(pitMidSide, 6.42)
        .addScaledVector(pitMidTan, zLocal)
        .setY(3.3);
      door.rotation.y = pitAngle - Math.PI / 2;
      proceduralGroup.add(door);
    }

    const stallGeo = new THREE.PlaneGeometry(7.2, 11.5);
    stallGeo.rotateX(-Math.PI / 2);
    geoms.push(stallGeo);
    const stallMat = trackDisp(
      new THREE.MeshBasicMaterial({
        color: 0xf97316,
        transparent: true,
        opacity: 0.65,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -4,
      })
    );
    const stallPad = new THREE.Mesh(stallGeo, stallMat);
    stallPad.position.set(pitMidPt.x, Y_MARKINGS + 0.01, pitMidPt.z);
    stallPad.rotation.y = pitAngle;
    proceduralGroup.add(stallPad);

    // 8. Start/Finish Overhead Gantry Bridge
    const gantryGroup = new THREE.Group();
    gantryGroup.position.copy(sfPt);
    gantryGroup.rotation.y = sfAngle;

    const gantryMat = trackDisp(
      new THREE.MeshStandardMaterial({ color: 0x18181b, metalness: 0.72, roughness: 0.3 })
    );
    const pilGeo = new THREE.BoxGeometry(1.6, 13.5, 2.2);
    const beamGeo = new THREE.BoxGeometry(TRACK_WIDTH + 6.5, 2.8, 2.6);
    const lightPodGeo = new THREE.CylinderGeometry(0.45, 0.45, 0.65, 10);
    lightPodGeo.rotateX(Math.PI / 2);
    geoms.push(pilGeo, beamGeo, lightPodGeo);

    [-HALF_TRACK - 2.3, HALF_TRACK + 2.3].forEach((px) => {
      const p = new THREE.Mesh(pilGeo, gantryMat);
      p.position.set(px, 6.75, 0);
      p.castShadow = false;
      p.receiveShadow = true;
      gantryGroup.add(p);
    });
    const beam = new THREE.Mesh(beamGeo, gantryMat);
    beam.position.set(0, 13.0, 0);
    beam.castShadow = false;
    beam.receiveShadow = true;
    gantryGroup.add(beam);

    const startLightMat = trackDisp(new THREE.MeshBasicMaterial({ color: 0xef4444 }));
    for (let l = -2; l <= 2; l++) {
      const bulb = new THREE.Mesh(lightPodGeo, startLightMat);
      bulb.position.set(l * 2.1, 12.6, -1.4);
      gantryGroup.add(bulb);
    }
    proceduralGroup.add(gantryGroup);

    // 9. Covered Grandstands along Main Straight
    const crowdTex = trackDisp(createGrandstandCrowdTexture(maxAniso));
    const crowdMat = trackDisp(new THREE.MeshStandardMaterial({ map: crowdTex, roughness: 0.85 }));
    const standConcreteMat = trackDisp(new THREE.MeshStandardMaterial({ color: 0x52525b, roughness: 0.7 }));
    const canopyMat = trackDisp(
      new THREE.MeshStandardMaterial({
        color: biome === 'DESERT' ? 0xf8fafc : biome === 'NIGHT' ? 0x1e293b : 0xe4e4e7,
        roughness: 0.45,
        metalness: 0.2,
      })
    );
    const standStepGeo = new THREE.BoxGeometry(16, 9.5, 76);
    const canopyGeo = new THREE.BoxGeometry(20, 0.9, 80);
    geoms.push(standStepGeo, canopyGeo);

    [0.915, 0.985, 0.05].forEach((tStand) => {
      const sPt = curve.getPointAt(tStand);
      const sTan = curve.getTangentAt(tStand).normalize();
      const sSide = new THREE.Vector3().crossVectors(_up, sTan).normalize();
      const sAng = Math.atan2(sTan.x, sTan.z);

      const sg = new THREE.Group();
      sg.position.copy(sPt).addScaledVector(sSide, -(HALF_TRACK + 20));
      sg.rotation.y = sAng;

      const body = new THREE.Mesh(standStepGeo, standConcreteMat);
      body.position.y = 4.75;
      body.castShadow = false;
      body.receiveShadow = true;
      sg.add(body);

      const faceGeo = new THREE.PlaneGeometry(74, 8.2);
      geoms.push(faceGeo);
      const crowd = new THREE.Mesh(faceGeo, crowdMat);
      crowd.position.set(8.15, 5.1, 0);
      crowd.rotation.y = Math.PI / 2;
      sg.add(crowd);

      const roof = new THREE.Mesh(canopyGeo, canopyMat);
      roof.position.set(0.8, 12.2, 0);
      roof.rotation.z = -0.14;
      roof.castShadow = false;
      roof.receiveShadow = true;
      sg.add(roof);

      proceduralGroup.add(sg);
    });

    // 10. Biome-Specific 3D Scenography (zero fake cones)
    let waterMat: THREE.MeshStandardMaterial | null = null;

    if (biome === 'PARK') {
      const trunkMat = trackDisp(new THREE.MeshStandardMaterial({ color: 0x5c3d2e, roughness: 0.92 }));
      const leafMats = [
        trackDisp(new THREE.MeshStandardMaterial({ color: 0x2d6a2e, roughness: 0.85 })),
        trackDisp(new THREE.MeshStandardMaterial({ color: 0x3b7e34, roughness: 0.85 })),
        trackDisp(new THREE.MeshStandardMaterial({ color: 0x4d8b31, roughness: 0.85 })),
        trackDisp(new THREE.MeshStandardMaterial({ color: 0x245628, roughness: 0.85 })),
      ];

      let placed = 0;
      for (let i = 0; i < 320 && placed < 84; i++) {
        const a = (i * 2.39996) % (Math.PI * 2);
        const r = 60 + ((i * 89) % 440);
        const tx = Math.cos(a) * r * 1.15;
        const tz = Math.sin(a) * r * 0.72;
        if (!isFarFromTrack(tx, tz, distanceMask, 46 * 46)) continue;
        if (Math.abs(tx) < 190 && tz > 68 && tz < 210) continue;
        const sc = 1.0 + (i % 4) * 0.22;
        proceduralGroup.add(buildMultiSphereTree(tx, tz, sc, trunkMat, leafMats, i, geoms));
        placed++;
      }
    } else if (biome === 'HARBOUR') {
      const waterGeo = new THREE.PlaneGeometry(1800, 900);
      waterGeo.rotateX(-Math.PI / 2);
      geoms.push(waterGeo);
      waterMat = trackDisp(
        new THREE.MeshStandardMaterial({
          color: 0x0e7490,
          roughness: 0.12,
          metalness: 0.65,
        })
      );
      const waterMesh = new THREE.Mesh(waterGeo, waterMat);
      waterMesh.position.set(420, 0.03, 560);
      waterMesh.rotation.y = -0.18;
      proceduralGroup.add(waterMesh);

      const pierMat = trackDisp(new THREE.MeshStandardMaterial({ color: 0xe7e5e4, roughness: 0.78 }));
      const hullMat = trackDisp(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.22, metalness: 0.12 }));
      const glassMat = trackDisp(new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.1, metalness: 0.9 }));
      const deckMat = trackDisp(new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.65 }));

      const pierGeo = new THREE.BoxGeometry(110, 1.2, 8.5);
      geoms.push(pierGeo);
      for (let p = 0; p < 3; p++) {
        const pier = new THREE.Mesh(pierGeo, pierMat);
        pier.position.set(40 + p * 120, 0.6, 290);
        pier.rotation.y = Math.PI / 2;
        proceduralGroup.add(pier);
      }

      const yachtDefs: [number, number, number, number][] = [
        [78, 280, 0.05, 1.3],
        [128, 298, -0.04, 1.5],
        [192, 275, 0.12, 1.25],
        [244, 305, -0.08, 1.6],
        [312, 270, 0.1, 1.4],
      ];
      yachtDefs.forEach(([yx, yz, yr, ys]) => {
        proceduralGroup.add(buildYacht(yx, yz, yr, ys, hullMat, glassMat, deckMat, geoms));
      });

      const pTrunkMat = trackDisp(new THREE.MeshStandardMaterial({ color: 0x7c5c3e, roughness: 0.9 }));
      const pFrondMat = trackDisp(new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.78 }));
      for (let i = 0; i < 24; i++) {
        const px = -290 + i * 26;
        const pz = 212;
        proceduralGroup.add(buildPalmTree(px, pz, 1.05 + (i % 3) * 0.12, pTrunkMat, pFrondMat, geoms));
      }
    } else if (biome === 'NIGHT') {
      const poleGeo = new THREE.CylinderGeometry(0.45, 0.7, 36, 8);
      const barGeo = new THREE.BoxGeometry(7.2, 1.9, 1.5);
      geoms.push(poleGeo, barGeo);
      const poleMat = trackDisp(new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.6, roughness: 0.4 }));
      const ledMat = trackDisp(new THREE.MeshBasicMaterial({ color: 0xe0f2fe }));

      for (let i = 0; i < 20; i++) {
        const t = i / 20;
        const p = curve.getPointAt(t);
        const tan = curve.getTangentAt(t).normalize();
        const side = new THREE.Vector3().crossVectors(_up, tan).normalize();

        const pole = new THREE.Mesh(poleGeo, poleMat);
        pole.position.copy(p).addScaledVector(side, -(HALF_TRACK + 16)).setY(18);
        proceduralGroup.add(pole);

        const bar = new THREE.Mesh(barGeo, ledMat);
        bar.position.copy(pole.position).setY(36.2);
        bar.lookAt(p.x, 0, p.z);
        proceduralGroup.add(bar);
      }

      const towerMat = trackDisp(new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35, metalness: 0.6 }));
      const winMat = trackDisp(new THREE.MeshBasicMaterial({ color: 0xfde68a, transparent: true, opacity: 0.75 }));
      for (let b = 0; b < 26; b++) {
        const a = (b / 26) * Math.PI * 2;
        const r = 510 + (b % 4) * 55;
        const bx = Math.cos(a) * r;
        const bz = Math.sin(a) * r * 0.72;
        const bw = 28 + (b % 4) * 10;
        const bh = 68 + (b % 6) * 26;
        const bGeo = new THREE.BoxGeometry(bw, bh, bw);
        geoms.push(bGeo);
        const tower = new THREE.Mesh(bGeo, towerMat);
        tower.position.set(bx, bh * 0.5, bz);
        proceduralGroup.add(tower);

        const crownGeo = new THREE.BoxGeometry(bw * 1.02, 2.2, bw * 1.02);
        geoms.push(crownGeo);
        const crown = new THREE.Mesh(crownGeo, winMat);
        crown.position.set(bx, bh - 4, bz);
        proceduralGroup.add(crown);
      }
    } else if (biome === 'DESERT') {
      const duneMat = trackDisp(new THREE.MeshStandardMaterial({ color: 0xc99652, roughness: 0.96, metalness: 0 }));
      for (let d = 0; d < 20; d++) {
        const a = (d / 20) * Math.PI * 2;
        const r = 520 + (d % 3) * 85;
        const dx = Math.cos(a) * r * 1.15;
        const dz = Math.sin(a) * r * 0.72;
        const duneGeo = new THREE.SphereGeometry(75 + (d % 4) * 25, 16, 10);
        duneGeo.scale(1.6, 0.34, 1.0);
        geoms.push(duneGeo);
        const dune = new THREE.Mesh(duneGeo, duneMat);
        dune.position.set(dx, -6, dz);
        dune.receiveShadow = true;
        proceduralGroup.add(dune);
      }
      const pTrunkMat = trackDisp(new THREE.MeshStandardMaterial({ color: 0x78502e, roughness: 0.92 }));
      const pFrondMat = trackDisp(new THREE.MeshStandardMaterial({ color: 0x4d7c0f, roughness: 0.84 }));
      for (let i = 0; i < 16; i++) {
        const px = -140 + i * 18;
        const pz = 58;
        if (!isFarFromTrack(px, pz, distanceMask, 38 * 38)) continue;
        proceduralGroup.add(buildPalmTree(px, pz, 1.05, pTrunkMat, pFrondMat, geoms));
      }
    }

    // Realistic Wind-Slanted Rain Streaks (LineSegments) & Soft Radial Tire Spray
    const rainCount = 1800;
    const rainPos = new Float32Array(rainCount * 2 * 3);
    const rainCol = new Float32Array(rainCount * 2 * 3);
    const rainTopCol = new THREE.Color(0x93c5fd);
    const rainBotCol = new THREE.Color(0xe0f2fe);
    for (let i = 0; i < rainCount; i++) {
      const x = (Math.random() - 0.5) * 190;
      const y = Math.random() * 90 - 5;
      const z = (Math.random() - 0.5) * 190;
      const v0 = i * 6;
      const v1 = v0 + 3;
      rainPos[v0] = x;
      rainPos[v0 + 1] = y;
      rainPos[v0 + 2] = z;
      rainPos[v1] = x - 0.38;
      rainPos[v1 + 1] = y - 2.6;
      rainPos[v1 + 2] = z;
      rainCol[v0] = rainTopCol.r;
      rainCol[v0 + 1] = rainTopCol.g;
      rainCol[v0 + 2] = rainTopCol.b;
      rainCol[v1] = rainBotCol.r;
      rainCol[v1 + 1] = rainBotCol.g;
      rainCol[v1 + 2] = rainBotCol.b;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
    rainGeo.setAttribute('color', new THREE.BufferAttribute(rainCol, 3));
    geoms.push(rainGeo);
    const rainMat = trackDisp(
      new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
      })
    );
    const rainSystem = new THREE.LineSegments(rainGeo, rainMat);
    rainSystem.frustumCulled = false;
    rainSystem.visible = !isLowInit && isWetInit;
    scene.add(rainSystem);

    const sprayCount = 200;
    const sprayPos = new Float32Array(sprayCount * 3);
    for (let i = 0; i < sprayCount; i++) {
      sprayPos[i * 3 + 1] = -9999;
    }
    const sprayGeo = new THREE.BufferGeometry();
    sprayGeo.setAttribute('position', new THREE.BufferAttribute(sprayPos, 3));
    geoms.push(sprayGeo);
    const sprayTex = trackDisp(createSoftParticleTexture());
    const sprayMat = trackDisp(
      new THREE.PointsMaterial({
        map: sprayTex,
        color: 0xeef6ff,
        size: 2.6,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
        blending: THREE.NormalBlending,
        sizeAttenuation: true,
      })
    );
    const spraySystem = new THREE.Points(sprayGeo, sprayMat);
    spraySystem.frustumCulled = false;
    spraySystem.visible = !isLowInit && isWetInit;
    scene.add(spraySystem);

    // Build 20 Formula 3D Cars + Badges ONLY for P1 & P2
    const initialCars = carsRef.current;
    const carHandles = new Map<string, BuiltCarHandle>();
    const carBadges = new Map<string, PositionBadgeHandle>();
    const carCompounds = new Map<string, TireCompound>();
    const gridSlotMap = new Map<string, number>();
    const overtakeLaneMap = new Map<string, { lane: -1 | 1; untilMs: number }>();
    const pitMotionMap = new Map<
      string,
      {
        phase: 'ENTERING' | 'STOPPED' | 'EXITING';
        startProg: number;
        startCenterPt: THREE.Vector3;
        lateral: number;
        exitSimSec: number;
      }
    >();
    const prevCarPosMap = new Map<string, THREE.Vector3>();
    const visualLagMap = new Map<string, number>();
    const pitLimiterActiveSet = new Set<string>();
    const initializedQuatSet = new Set<string>();
    const initializedHeightSet = new Set<string>();

    initialCars.forEach((c, idx) => {
      gridSlotMap.set(c.driverId, idx);
      const handle = buildFormulaCar(c.livery, c.teamShortCode, c.compound, maxAniso, CAR_SCALE);
      // Prevent any car mesh from popping/disappearing near viewport edges
      handle.group.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) obj.frustumCulled = false;
      });
      scene.add(handle.group);
      carHandles.set(c.driverId, handle);
      carCompounds.set(c.driverId, c.compound);

      if (c.isPlayer) {
        const badge = createPlayerBadge();
        badge.update(c.position, c.playerSlot, c.inPitLane);
        scene.add(badge.sprite);
        carBadges.set(c.driverId, badge);
      }
    });

    const scHandle = buildFormulaCar(
      {
        pattern: initialCars[0]?.livery.pattern ?? ('STRIPES' as never),
        primaryColor: '#f59e0b',
        secondaryColor: '#18181b',
        accentColor: '#ffffff',
      },
      'SC',
      TireCompound.MEDIUM,
      maxAniso,
      CAR_SCALE * 1.08
    );
    scHandle.group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) obj.frustumCulled = false;
    });
    scHandle.group.visible = false;
    scene.add(scHandle.group);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Seed camera onto Player 1 immediately (broadcast TV angle ~52°, FOV 38°)
    const seedCar = initialCars.find((c) => c.isPlayer && c.playerSlot === 1) ?? initialCars[0];
    if (seedCar) {
      const t0 = ((seedCar.trackProgress % 1) + 1) % 1;
      curve.getPointAt(t0, _pt);
      _currentLook.copy(_pt);
      camera.position.set(_pt.x + 14, _pt.y + 51, _pt.z + 37.5);
      camera.lookAt(_currentLook);
    }

    // Active track state (switches seamlessly from procedural fallback to real .glb once downloaded & cached!)
    let activeCurve: THREE.CatmullRomCurve3 = curve;
    let activeGlb: LoadedGlbTrack | null = null;
    let trackHalfWidth = HALF_TRACK;
    // Dedicated 3D dual-lane pit lane anchored to the main start/finish straight
    const PIT_LANE_LENGTH = 55;
    const PIT_LANE_WIDTH = 6.5;
    const PIT_SURFACE_LIFT = 0.03;
    const PIT_STALL_LAT = 8.6;
    const PIT_TRANSIT_LAT = 5.8;
    const OPPOSITE_PIT_SIDE_TRACKS = new Set<string>([
      'silverstone',
      'spa',
      'yas_marina',
      'suzuka',
    ]);
    let glbPitLaneGroup: THREE.Group | null = null;
    const glbPitDisposables: { dispose: () => void }[] = [];
    let gridGroup: THREE.Group | null = null;
    const gridDisposables: Array<{ dispose: () => void }> = [];
    let pitStraightOrigin = new THREE.Vector3(0, 0, 0);
    let pitStraightTan = new THREE.Vector3(0, 0, 1);
    let pitStraightRight = new THREE.Vector3(-1, 0, 0);
    let pitStraightMidY = 0;
    let pitStraightSlopePerUnit = 0;
    let pitSide: 1 | -1 = -1;
    let pitInwardSign: 1 | -1 = 1;
    let pitLateralDist = 7.4;
    let hasRealGlbPitAsphalt = false;
    const pitStallHeights: number[] = [];
    const pitBoxPosition = new THREE.Vector3(0, 0, 0);
    const pitBoxForward = new THREE.Vector3(0, 0, 1);
    // Pre-allocated camera/overview vars
    let overviewRadius = 260;
    let overviewCenterX = 0;
    let overviewCenterZ = -10;
    let overviewBaseY = 0;
    let glbAbortController: AbortController | null = null;
    const carGroundYCache = new Map<string, number>();
    let frameCounter = 0;

    const disposeGlbPitLane = () => {
      if (glbPitLaneGroup) {
        scene.remove(glbPitLaneGroup);
        glbPitLaneGroup = null;
      }
      while (glbPitDisposables.length > 0) {
        glbPitDisposables.pop()?.dispose();
      }
    };

    const disposeGridGroup = () => {
      if (gridGroup) {
        scene.remove(gridGroup);
        gridGroup = null;
      }
      while (gridDisposables.length > 0) {
        gridDisposables.pop()?.dispose();
      }
    };

    const measureGlbTrackHalfWidth = (glb: LoadedGlbTrack, targetCurve: THREE.CatmullRomCurve3): number => {
      if (glb.roadMeshes.length === 0) return 7.5;
      const rc = new THREE.Raycaster();
      const origin = new THREE.Vector3();
      const down = new THREE.Vector3(0, -1, 0);
      const pt = new THREE.Vector3();
      const tan = new THREE.Vector3();
      const nMat = new THREE.Matrix3();
      const fNorm = new THREE.Vector3();
      const uList = [0.96, 0.98, 0.0, 0.02, 0.04];
      const dists = [3.5, 5.0, 6.5, 8.0, 9.5, 11.0];
      let sumHalfW = 0;
      let samples = 0;

      for (let ui = 0; ui < uList.length; ui++) {
        targetCurve.getPointAt(uList[ui], pt);
        targetCurve.getTangentAt(uList[ui], tan);
        tan.y = 0;
        if (tan.lengthSq() < 1e-6) continue;
        tan.normalize();
        const rx = -tan.z;
        const rz = tan.x;
        for (const side of [-1, 1] as const) {
          let maxRoadDist = 4.5;
          for (let di = 0; di < dists.length; di++) {
            const d = dists[di];
            origin.set(pt.x + rx * side * d, pt.y + 4.0, pt.z + rz * side * d);
            rc.set(origin, down);
            rc.near = 0.2;
            rc.far = 9.0;
            const hits = rc.intersectObjects(glb.roadMeshes, false);
            let hitRoad = false;
            for (let h = 0; h < hits.length; h++) {
              const hit = hits[h];
              if (!hit.face) continue;
              nMat.getNormalMatrix(hit.object.matrixWorld);
              fNorm.copy(hit.face.normal).applyMatrix3(nMat).normalize();
              if (fNorm.y > 0.72 && Math.abs(hit.point.y - (pt.y - 0.34)) < 2.2) {
                hitRoad = true;
                break;
              }
            }
            if (hitRoad) maxRoadDist = d;
            else break;
          }
          sumHalfW += maxRoadDist;
          samples++;
        }
      }
      if (samples === 0) return 7.5;
      return THREE.MathUtils.clamp(sumHalfW / samples, 5.0, 11.0);
    };

    const rebuildStartingGrid = (
      targetCurve: THREE.CatmullRomCurve3,
      halfW: number,
      glb: LoadedGlbTrack | null
    ) => {
      disposeGridGroup();
      const group = new THREE.Group();
      const mat = new THREE.MeshBasicMaterial({
        color: 0xf8fafc,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      });
      const frontBarGeo = new THREE.PlaneGeometry(2.4, 0.24);
      frontBarGeo.rotateX(-Math.PI / 2);
      const sideBarGeo = new THREE.PlaneGeometry(0.24, 4.6);
      sideBarGeo.rotateX(-Math.PI / 2);
      gridDisposables.push(mat, frontBarGeo, sideBarGeo);

      const totalLen = Math.max(500, targetCurve.getLength());
      const uPitch = 8.5 / totalLen;
      const uStart = 0;
      const latMag = Math.min(2.4, halfW * 0.34);

      for (let i = 0; i < 20; i++) {
        const u = (((uStart - (i + 1) * uPitch) % 1) + 1) % 1;
        const gp = targetCurve.getPointAt(u);
        const gTan = targetCurve.getTangentAt(u).normalize();
        const fwdXZ = new THREE.Vector3(gTan.x, 0, gTan.z).normalize();
        const sideXZ = new THREE.Vector3().crossVectors(_up, fwdXZ).normalize();
        const sideOffset = (i % 2 === 0 ? -1 : 1) * latMag;

        const cx = gp.x + sideXZ.x * sideOffset;
        const cz = gp.z + sideXZ.z * sideOffset;
        let cy = Y_MARKINGS;
        const fwd3D = fwdXZ.clone();

        if (glb) {
          const fallbackY = gp.y - 0.34;
          const hC = glb.sampleGroundYNear(cx, gp.y, cz, fallbackY);
          const hF = glb.sampleGroundYNear(cx + fwdXZ.x * 2.1, gp.y, cz + fwdXZ.z * 2.1, hC);
          const hR = glb.sampleGroundYNear(cx - fwdXZ.x * 2.1, gp.y, cz - fwdXZ.z * 2.1, hC);
          const slope = THREE.MathUtils.clamp((hF - hR) / 4.2, -0.2, 0.2);
          cy = Math.max(hC, (hF + hR) * 0.5) + 0.06;
          fwd3D.set(fwdXZ.x, slope, fwdXZ.z).normalize();
        }

        const xAxis = new THREE.Vector3().crossVectors(_up, fwd3D).normalize();
        const yAxis = new THREE.Vector3().crossVectors(fwd3D, xAxis).normalize();
        const basis = new THREE.Matrix4().makeBasis(xAxis, yAxis, fwd3D);

        const slotGroup = new THREE.Group();
        slotGroup.position.set(cx, cy, cz);
        slotGroup.quaternion.setFromRotationMatrix(basis);

        const front = new THREE.Mesh(frontBarGeo, mat);
        front.position.set(0, 0, 2.18);
        front.castShadow = false;
        front.receiveShadow = true;

        const left = new THREE.Mesh(sideBarGeo, mat);
        left.position.set(-1.08, 0, 0);
        left.castShadow = false;
        left.receiveShadow = true;

        const right = new THREE.Mesh(sideBarGeo, mat);
        right.position.set(1.08, 0, 0);
        right.castShadow = false;
        right.receiveShadow = true;

        slotGroup.add(front, left, right);
        group.add(slotGroup);
      }

      scene.add(group);
      gridGroup = group;
    };

    if (!glbTrack) {
      rebuildStartingGrid(curve, trackHalfWidth, null);
    }

    const rotateCurveToLongestStraight = (
      sourceCurve: THREE.CatmullRomCurve3,
      glb: LoadedGlbTrack,
      cacheKey?: string
    ) => {
      const N = 220;
      const pts: THREE.Vector3[] = [];
      const tans: THREE.Vector3[] = [];
      for (let i = 0; i < N; i++) {
        const u = i / N;
        pts.push(sourceCurve.getPointAt(u));
        const t = sourceCurve.getTangentAt(u);
        t.y = 0;
        if (t.lengthSq() < 1e-6) t.set(0, 0, 1);
        else t.normalize();
        tans.push(t);
      }

      const findBestRun = (dotThreshold: number) => {
        let bestStart = 0;
        let bestLen = 0;
        let curStart = 0;
        let curLen = 0;
        for (let i = 0; i < N * 2; i++) {
          const a = tans[i % N];
          const b = tans[(i + 1) % N];
          if (a.dot(b) > dotThreshold) {
            if (curLen === 0) curStart = i % N;
            curLen++;
            if (curLen > bestLen && curLen <= N) {
              bestLen = curLen;
              bestStart = curStart;
            }
          } else {
            curLen = 0;
          }
        }
        return { bestStart, bestLen };
      };

      let run = findBestRun(0.996);
      if (run.bestLen < 6) run = findBestRun(0.992);
      if (run.bestLen < 4) run = findBestRun(0.98);

      let midIdx = 0;
      if (run.bestLen >= 2) {
        midIdx = (run.bestStart + Math.floor(run.bestLen / 2)) % N;
      } else {
        let bestScore = -Infinity;
        for (let i = 0; i < N; i++) {
          let score = 0;
          for (let k = 0; k < 6; k++) {
            score += tans[(i + k) % N].dot(tans[(i + k + 1) % N]);
          }
          if (score > bestScore) {
            bestScore = score;
            midIdx = (i + 3) % N;
          }
        }
      }

      // Bake 3-point vertical raycast (center, nose +2.2, rear -2.2 -> maxHitY + 0.34) ONCE at load time!
      const rawRotated: THREE.Vector3[] = [];
      for (let i = 0; i < N; i++) {
        const idx = (midIdx + i) % N;
        const p = pts[idx];
        const t = tans[idx];
        const hC = glb.sampleGroundYNear(p.x, p.y, p.z, p.y);
        const hF = glb.sampleGroundYNear(p.x + t.x * 2.2, p.y, p.z + t.z * 2.2, hC);
        const hR = glb.sampleGroundYNear(p.x - t.x * 2.2, p.y, p.z - t.z * 2.2, hC);
        const maxHitY = Math.max(hC, hF, hR);
        rawRotated.push(new THREE.Vector3(p.x, maxHitY + 0.34, p.z));
      }

      // Gentle 3-tap Y smoothing to eliminate any single-triangle seam spikes with zero runtime raycasts
      const rotated = rawRotated.map((p, i) => {
        const prev = rawRotated[(i - 1 + N) % N];
        const next = rawRotated[(i + 1) % N];
        return new THREE.Vector3(p.x, prev.y * 0.2 + p.y * 0.6 + next.y * 0.2, p.z);
      });

      const rotatedCurve = new THREE.CatmullRomCurve3(rotated, true, 'catmullrom', 0.4);
      rotatedCurve.arcLengthDivisions = 4000;
      rotatedCurve.updateArcLengths();
      const splinePoints: [number, number, number][] = rotated.map((p) => [p.x, p.y, p.z]);

      // Persist baked rotated curve into localStorage under apex_track_spline_v10_fixedpit_<key>
      if (cacheKey) {
        try {
          const storageKey = `apex_track_spline_v10_fixedpit_${cacheKey}`;
          const prevRaw = localStorage.getItem(storageKey);
          const prev = prevRaw ? JSON.parse(prevRaw) : {};
          localStorage.setItem(
            storageKey,
            JSON.stringify({
              ...prev,
              points: splinePoints.map(([x, y, z]) => [
                Number(x.toFixed(2)),
                Number(y.toFixed(2)),
                Number(z.toFixed(2)),
              ]),
              bakedHeights: true,
            })
          );
        } catch {
          // ignore storage quota errors
        }
      }

      return { rotatedCurve, splinePoints };
    };

    const detectRealPitLaneOnStraight = (glb: LoadedGlbTrack) => {
      // Collect upward asphalt targets & non-tree solid meshes to detect real pit lane + garage walls
      const treeSet = new Set<THREE.Object3D>(glb.treeMeshes);
      const structureTargets: THREE.Mesh[] = [];
      const garageHintRe = /(pit|garage|box|paddock)/i;
      glb.root.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh) || treeSet.has(obj)) return;
        structureTargets.push(obj);
      });
      const asphaltTargets: THREE.Object3D[] =
        glb.pitMeshes.length > 0 ? [...glb.pitMeshes, ...glb.roadMeshes] : glb.roadMeshes;

      const uSamples = [0.94, 0.955, 0.97, 0.985, 0.0, 0.015, 0.03, 0.045, 0.06];
      const lateralDists = [5.5, 7.5, 9.5, 11.5];
      const sides: (1 | -1)[] = [1, -1];

      const rc = new THREE.Raycaster();
      const origin = new THREE.Vector3();
      const dirDown = new THREE.Vector3(0, -1, 0);
      const dirOut = new THREE.Vector3();
      const nMat = new THREE.Matrix3();
      const fNorm = new THREE.Vector3();
      const pt = new THREE.Vector3();
      const tan = new THREE.Vector3();

      let best = {
        side: (pitInwardSign >= 0 ? 1 : -1) as 1 | -1,
        dist: 7.5,
        asphaltHits: 0,
        wallHits: 0,
        garageHints: 0,
        score: -Infinity,
      };

      for (const side of sides) {
        for (const dist of lateralDists) {
          let asphaltHits = 0;
          let wallHits = 0;
          let garageHints = 0;

          for (let i = 0; i < uSamples.length; i++) {
            const u = uSamples[i];
            activeCurve.getPointAt(u, pt);
            activeCurve.getTangentAt(u, tan);
            tan.y = 0;
            if (tan.lengthSq() < 1e-6) continue;
            tan.normalize();
            const rx = -tan.z;
            const rz = tan.x;
            const px = pt.x + rx * side * dist;
            const pz = pt.z + rz * side * dist;

            // 1. Vertical downward ray checking walkable parallel asphalt
            origin.set(px, pt.y + 4.5, pz);
            rc.set(origin, dirDown);
            rc.near = 0.2;
            rc.far = 9.0;
            const downHits = rc.intersectObjects(asphaltTargets, false);
            let hitAsphaltY: number | null = null;
            for (let h = 0; h < downHits.length; h++) {
              const hit = downHits[h];
              if (!hit.face) continue;
              nMat.getNormalMatrix(hit.object.matrixWorld);
              fNorm.copy(hit.face.normal).applyMatrix3(nMat).normalize();
              if (fNorm.y > 0.72 && Math.abs(hit.point.y - pt.y) < 2.2) {
                hitAsphaltY = hit.point.y;
                break;
              }
            }
            if (hitAsphaltY !== null) {
              asphaltHits++;
            }

            // 2. Horizontal outward ray checking garage doors / pit building walls beside this lane
            const rayY = (hitAsphaltY ?? pt.y) + 1.5;
            origin.set(px, rayY, pz);
            dirOut.set(rx * side, 0, rz * side).normalize();
            rc.set(origin, dirOut);
            rc.near = 0.4;
            rc.far = 20.0;
            const sideHits = rc.intersectObjects(structureTargets, false);
            for (let h = 0; h < sideHits.length; h++) {
              const hit = sideHits[h];
              if (!hit.face) continue;
              nMat.getNormalMatrix(hit.object.matrixWorld);
              fNorm.copy(hit.face.normal).applyMatrix3(nMat).normalize();
              // Vertical surface facing roughly toward the pit lane (garage/wall/building)
              if (Math.abs(fNorm.y) < 0.6) {
                wallHits++;
                const meshName = hit.object.name || '';
                const parentName = hit.object.parent?.name || '';
                const matName = Array.isArray((hit.object as THREE.Mesh).material)
                  ? ((hit.object as THREE.Mesh).material as THREE.Material[])
                      .map((m) => m?.name || '')
                      .join(' ')
                  : ((hit.object as THREE.Mesh).material as THREE.Material)?.name || '';
                if (garageHintRe.test(`${meshName} ${parentName} ${matName}`)) {
                  garageHints++;
                }
                break;
              }
            }
          }

          // Score strongly favors sides that have BOTH real parallel asphalt AND garage walls nearby
          const hasBothBonus = asphaltHits >= 4 && wallHits >= 2 ? 18 : 0;
          const distPreference = -Math.abs(dist - 7.5) * 0.6;
          const score =
            hasBothBonus +
            garageHints * 3.5 +
            wallHits * 2.2 +
            asphaltHits * 2.0 +
            distPreference;

          if (score > best.score) {
            best = { side, dist, asphaltHits, wallHits, garageHints, score };
          }
        }
      }

      pitSide = (
        OPPOSITE_PIT_SIDE_TRACKS.has(glbTrack?.key ?? '') ? pitInwardSign : -pitInwardSign
      ) as 1 | -1;
      pitLateralDist = 7.4;
      hasRealGlbPitAsphalt = false;
    };

    const buildGlbPitLane = (glb: LoadedGlbTrack) => {
      disposeGlbPitLane();
      const group = new THREE.Group();
      const halfLen = PIT_LANE_LENGTH * 0.5;
      const latOffset = pitSide * pitLateralDist;

      // Sample main straight asphalt height so the dedicated pit lane sits cleanly at asphalt Y + 0.03
      const sampleAt = (along: number) => {
        const sx = pitStraightOrigin.x + pitStraightTan.x * along;
        const sz = pitStraightOrigin.z + pitStraightTan.z * along;
        const baseY = pitStraightOrigin.y - 0.34;
        const trackY = glb.sampleGroundYNear(sx, pitStraightOrigin.y, sz, baseY);
        return trackY;
      };

      const yStart = sampleAt(-halfLen);
      const yMid = sampleAt(0);
      const yEnd = sampleAt(halfLen);
      pitStraightMidY = (yStart + yMid + yEnd) / 3;
      pitStraightSlopePerUnit = THREE.MathUtils.clamp(
        (yEnd - yStart) / PIT_LANE_LENGTH,
        -0.18,
        0.18
      );

      // Exact right-handed orthonormal frame (det = +1): +X = up × forward, +Y = up (>0), +Z = forward along straight
      const forward3D = new THREE.Vector3(
        pitStraightTan.x,
        pitStraightSlopePerUnit,
        pitStraightTan.z
      ).normalize();
      const xAxis = new THREE.Vector3().crossVectors(_up, forward3D).normalize();
      const yAxis = new THREE.Vector3().crossVectors(forward3D, xAxis).normalize();
      const basisMat = new THREE.Matrix4().makeBasis(xAxis, yAxis, forward3D);
      const toTrack = pitStraightRight.clone().multiplyScalar(-pitSide);
      const trackSideSign = toTrack.dot(xAxis) >= 0 ? 1 : -1;

      group.position.set(
        pitStraightOrigin.x + pitStraightRight.x * latOffset,
        pitStraightMidY + PIT_SURFACE_LIFT,
        pitStraightOrigin.z + pitStraightRight.z * latOffset
      );
      group.quaternion.setFromRotationMatrix(basisMat);

      const isWetNow =
        weatherRef.current === WeatherCondition.LIGHT_RAIN ||
        weatherRef.current === WeatherCondition.HEAVY_RAIN;
      const glossyNow = isWetNow || biome === 'NIGHT';
      // Reuse the track's grainy dryTex/wetTex (with neutral tint so albedo matches #25282e-range asphalt without crushing to black)
      const asphaltMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: isWetNow ? pitWetTex : pitDryTex,
        roughness: isWetNow ? 0.14 : biome === 'NIGHT' ? 0.28 : 0.9,
        metalness: glossyNow ? 0.34 : 0.05,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
      pitAsphaltMatRef = asphaltMat;
      if (envRefs.current) {
        envRefs.current.pitAsphaltMat = asphaltMat;
      }
      const whiteMat = new THREE.MeshStandardMaterial({
        color: 0xf1f5f9,
        roughness: 0.65,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      });
      const redMat = new THREE.MeshStandardMaterial({
        color: 0xdc2626,
        roughness: 0.55,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      });
      const wallMat = new THREE.MeshStandardMaterial({
        color: 0x94a3b8,
        roughness: 0.78,
        metalness: 0.08,
      });
      const accentMat = new THREE.MeshStandardMaterial({
        color: 0xf97316,
        roughness: 0.55,
      });
      glbPitDisposables.push(asphaltMat, whiteMat, redMat, wallMat, accentMat);

      // Continuous dark asphalt strip (width = 6.5, length = 55) resting at Y + 0.03, centered at 7.4 (edges 4.15 .. 10.65)
      const slabThickness = 0.5;
      const slabGeo = new THREE.BoxGeometry(PIT_LANE_WIDTH, slabThickness, PIT_LANE_LENGTH);
      glbPitDisposables.push(slabGeo);
      const slab = new THREE.Mesh(slabGeo, asphaltMat);
      slab.position.set(0, -slabThickness * 0.5, 0);
      slab.receiveShadow = true;
      group.add(slab);

      const stallLocalX = -trackSideSign * (PIT_STALL_LAT - pitLateralDist);
      const transitLocalX = -trackSideSign * (PIT_TRANSIT_LAT - pitLateralDist);
      const dividerLocalX =
        -trackSideSign * ((PIT_STALL_LAT + PIT_TRANSIT_LAT) * 0.5 - pitLateralDist);

      // Entry and exit merge ramps connecting the 5.8 fast/transit lane smoothly to the main straight
      const rampLen = 13;
      const rampGeo = new THREE.BoxGeometry(3.2, slabThickness * 0.9, rampLen);
      glbPitDisposables.push(rampGeo);
      const rampMidX = (trackSideSign * pitLateralDist + transitLocalX) * 0.5;
      const entryRamp = new THREE.Mesh(rampGeo, asphaltMat);
      entryRamp.position.set(rampMidX * 0.78, -slabThickness * 0.47, -halfLen - rampLen * 0.42);
      entryRamp.rotation.y = -trackSideSign * 0.36;
      entryRamp.receiveShadow = true;
      group.add(entryRamp);
      const exitRamp = new THREE.Mesh(rampGeo, asphaltMat);
      exitRamp.position.set(rampMidX * 0.78, -slabThickness * 0.47, halfLen + rampLen * 0.42);
      exitRamp.rotation.y = trackSideSign * 0.36;
      exitRamp.receiveShadow = true;
      group.add(exitRamp);

      // White longitudinal boundary stripes on both sides of the dual-lane pit road
      const stripeGeo = new THREE.BoxGeometry(0.18, 0.035, PIT_LANE_LENGTH);
      glbPitDisposables.push(stripeGeo);
      const trackSideX = trackSideSign * (PIT_LANE_WIDTH * 0.5 - 0.16);
      const outerSideX = -trackSideSign * (PIT_LANE_WIDTH * 0.5 - 0.16);
      const innerStripe = new THREE.Mesh(stripeGeo, whiteMat);
      innerStripe.position.set(trackSideX, 0.02, 0);
      group.add(innerStripe);
      const outerStripe = new THREE.Mesh(stripeGeo, whiteMat);
      outerStripe.position.set(outerSideX, 0.02, 0);
      group.add(outerStripe);

      // Dashed white divider line separating the fast transit lane (5.8) from the garage stall lane (8.6)
      const dashGeo = new THREE.BoxGeometry(0.14, 0.035, 2.2);
      glbPitDisposables.push(dashGeo);
      for (let zDash = -halfLen + 2.5; zDash <= halfLen - 2.5; zDash += 4.2) {
        const dash = new THREE.Mesh(dashGeo, whiteMat);
        dash.position.set(dividerLocalX, 0.022, zDash);
        group.add(dash);
      }

      // Low pit wall between track and pit lane at exactly 4.15 units from track center (height = 0.85, width = 0.35)
      const wallLen = PIT_LANE_LENGTH - 2.0;
      const wallGeo = new THREE.BoxGeometry(0.35, 0.85, wallLen);
      const railGeo = new THREE.BoxGeometry(0.38, 0.1, wallLen);
      glbPitDisposables.push(wallGeo, railGeo);
      const wallX = trackSideSign * (PIT_LANE_WIDTH * 0.5);
      const pitWall = new THREE.Mesh(wallGeo, wallMat);
      pitWall.position.set(wallX, 0.425, 0);
      pitWall.castShadow = false;
      pitWall.receiveShadow = true;
      group.add(pitWall);
      const pitRail = new THREE.Mesh(railGeo, accentMat);
      pitRail.position.set(wallX, 0.89, 0);
      group.add(pitRail);

      // Red/white speed-limit lines across full 6.5 pit lane width at entry and exit
      const speedSegCount = 10;
      const segW = (PIT_LANE_WIDTH - 0.36) / speedSegCount;
      const speedSegGeo = new THREE.BoxGeometry(segW, 0.04, 0.34);
      glbPitDisposables.push(speedSegGeo);
      for (const zLine of [-wallLen * 0.5, wallLen * 0.5]) {
        for (let s = 0; s < speedSegCount; s++) {
          const seg = new THREE.Mesh(speedSegGeo, s % 2 === 0 ? redMat : whiteMat);
          const xSeg = -((PIT_LANE_WIDTH - 0.36) * 0.5) + segW * (s + 0.5);
          seg.position.set(xSeg, 0.025, zLine);
          group.add(seg);
        }
      }

      // 10 painted pit stall boxes on the garage side lane (8.6 units from track center, -21 .. +21)
      const stallFrontGeo = new THREE.BoxGeometry(2.1, 0.035, 0.14);
      const stallSideGeo = new THREE.BoxGeometry(0.12, 0.035, 3.6);
      glbPitDisposables.push(stallFrontGeo, stallSideGeo);
      for (let i = 0; i < 10; i++) {
        const zStall = -21 + (i / 9) * 42;
        const frontBar = new THREE.Mesh(stallFrontGeo, whiteMat);
        frontBar.position.set(stallLocalX, 0.022, zStall + 1.8);
        group.add(frontBar);
        const leftBar = new THREE.Mesh(stallSideGeo, whiteMat);
        leftBar.position.set(stallLocalX - 1.05, 0.022, zStall);
        group.add(leftBar);
        const rightBar = new THREE.Mesh(stallSideGeo, whiteMat);
        rightBar.position.set(stallLocalX + 1.05, 0.022, zStall);
        group.add(rightBar);
      }

      // Pre-bake exact Y height of all 10 pit stalls flush on the drawn pit lane asphalt
      pitStallHeights.length = 0;
      for (let i = 0; i < 10; i++) {
        const stallAlong = -21 + (i / 9) * 42;
        const baseY = pitStraightMidY + stallAlong * pitStraightSlopePerUnit + PIT_SURFACE_LIFT;
        pitStallHeights.push(baseY + 0.34);
      }

      // Cache exact player garage stall world position (at 8.6 units) for the dedicated Box TV camera
      const playerStallMidY = (pitStallHeights[4] + pitStallHeights[5]) * 0.5;
      const stallWorldOffset = pitSide * PIT_STALL_LAT;
      pitBoxPosition.set(
        pitStraightOrigin.x + pitStraightRight.x * stallWorldOffset,
        playerStallMidY,
        pitStraightOrigin.z + pitStraightRight.z * stallWorldOffset
      );
      pitBoxForward.copy(pitStraightTan).normalize();

      scene.add(group);
      glbPitLaneGroup = group;
    };

    // Tree occlusion fading state (restores original materials cleanly when no longer blocking camera)
    interface SavedMatState {
      transparent: boolean;
      opacity: number;
      depthWrite: boolean;
    }
    const fadedMeshes = new Set<THREE.Mesh>();
    const savedTreeMatState = new Map<THREE.Mesh, SavedMatState[]>();

    const restoreFadedTrees = () => {
      fadedMeshes.forEach((mesh) => {
        const origStates = savedTreeMatState.get(mesh);
        if (!origStates) return;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        mats.forEach((m, i) => {
          const st = origStates[i];
          if (!m || !st) return;
          const changed = m.transparent !== st.transparent || m.depthWrite !== st.depthWrite;
          m.transparent = st.transparent;
          m.opacity = st.opacity;
          m.depthWrite = st.depthWrite;
          if (changed) m.needsUpdate = true;
        });
      });
      fadedMeshes.clear();
    };

    const clock = new THREE.Clock();
    const _camForward = new THREE.Vector3(0, 0, 1);
    let frameId = 0;
    let disposed = false;
    let overviewAngle = 0;
    let lastHudSyncMs = performance.now();
    let finishedEmitted = false;

    // F1 5-light standing start & circuit readiness gate
    let isCircuitReady = !glbTrack;
    let raceStarted = sessionModeRef.current !== 'RACE' || simCtxRef.current.raceTimeSec > 0;
    let lightsLit = 0;
    let startElapsedSec = 0;
    let randomLightsHoldSec = 0.6 + Math.random() * 0.7;
    let lightsOutAtSec = 5 * 0.75 + randomLightsHoldSec;
    let baseFogDensity = Math.min(pal.fog, 0.00038);

    const resetStartLights = () => {
      raceStarted = false;
      lightsLit = 0;
      startElapsedSec = 0;
      randomLightsHoldSec = 0.6 + Math.random() * 0.7;
      lightsOutAtSec = 5 * 0.75 + randomLightsHoldSec;
      gridSlotMap.clear();
      carsRef.current.forEach((c, idx) => {
        gridSlotMap.set(c.driverId, idx);
      });
      initializedQuatSet.clear();
      initializedHeightSet.clear();
      overtakeLaneMap.clear();
      pitMotionMap.clear();
      prevCarPosMap.clear();
      visualLagMap.clear();
      pitLimiterActiveSet.clear();
      onStartLightsRef.current?.(0, false);
    };
    resetStartLightsFnRef.current = resetStartLights;

    onCircuitReadyRef.current?.(isCircuitReady);
    onStartLightsRef.current?.(0, raceStarted);

    // Disable procedural track completely when a real .glb circuit is assigned
    if (glbTrack) {
      proceduralGroup.visible = false;
      glbAbortController = new AbortController();
      loadAndPrepareGlbTrack(
        glbTrack,
        graphicsQualityRef.current,
        maxAniso,
        glbAbortController.signal,
        (status) => {
          if (!disposed) onGlbStatusRef.current?.(status);
        }
      )
        .then((loaded) => {
          if (disposed) {
            loaded.dispose();
            return;
          }
          activeGlb = loaded;
          // Automatically locate the longest straight (tangentA.dot(tangentB) > 0.996), rotate u=0 to center, and bake Y heights once!
          const { rotatedCurve, splinePoints: rotatedSpline } = rotateCurveToLongestStraight(
            loaded.curve,
            loaded,
            glbTrack.key
          );
          activeCurve = rotatedCurve;
          trackHalfWidth = measureGlbTrackHalfWidth(loaded, activeCurve);
          carGroundYCache.clear();
          initializedHeightSet.clear();
          initializedQuatSet.clear();
          prevCarPosMap.clear();
          loaded.root.traverse((obj) => {
            if (obj instanceof THREE.Mesh) {
              obj.castShadow = false;
              obj.receiveShadow = true;
            }
          });
          scene.add(loaded.root);
          proceduralGroup.visible = false;

          // Slightly softer fog for massive real-world 1:1 km terrains
          const fogCol = (scene.background as THREE.Color)?.getHex() ?? pal.bg;
          baseFogDensity = Math.min(pal.fog, 0.00038);
          scene.fog = new THREE.FogExp2(fogCol, baseFogDensity * (isWetInit ? 1.45 : 1));

          // Proportionally wider track for side-by-side overtakes (0.68x car scale inside real .glb circuits)
          carHandles.forEach((h) => h.group.scale.setScalar(0.68));
          scHandle.group.scale.setScalar(0.72);

          // Compute exact real track bounding box center & max radius for Panoramica & inward pit lane side
          const bSize = new THREE.Vector3();
          const bCenter = new THREE.Vector3();
          loaded.roadBox.getSize(bSize);
          loaded.roadBox.getCenter(bCenter);
          overviewRadius = Math.max(80, Math.max(bSize.x, bSize.z) * 0.5);
          overviewCenterX = bCenter.x;
          overviewCenterZ = bCenter.z;
          overviewBaseY = (loaded.minRoadY + loaded.maxRoadY) * 0.5;

          pitStraightOrigin = activeCurve.getPointAt(0);
          pitStraightTan = activeCurve.getTangentAt(0).setY(0).normalize();
          pitStraightRight = new THREE.Vector3(-pitStraightTan.z, 0, pitStraightTan.x).normalize();
          pitInwardSign =
            (bCenter.x - pitStraightOrigin.x) * pitStraightRight.x +
              (bCenter.z - pitStraightOrigin.z) * pitStraightRight.z >=
            0
              ? 1
              : -1;

          // Automatically detect real pit lane side (asphalt + garage walls) along u = 0.94..0.06
          detectRealPitLaneOnStraight(loaded);
          // Build pit stall markers (and backup asphalt slab only if real pit asphalt wasn't detected in the .glb)
          buildGlbPitLane(loaded);
          // Align all 20 starting grid boxes cleanly onto the real .glb asphalt before S/F
          rebuildStartingGrid(activeCurve, trackHalfWidth, loaded);

          // Mark circuit ready (triggers Intro TV fade-out and allows F1 lights to start!)
          isCircuitReady = true;
          onTrackSplineReadyRef.current?.(rotatedSpline);
          onCircuitReadyRef.current?.(true);
        })
        .catch((err) => {
          if (disposed || (err instanceof DOMException && err.name === 'AbortError')) return;
          console.warn('[GLB Track Loader] Failed to load GLB track:', err);
          proceduralGroup.visible = true;
          trackHalfWidth = HALF_TRACK;
          rebuildStartingGrid(curve, trackHalfWidth, null);
          isCircuitReady = true;
          onGlbStatusRef.current?.({
            phase: 'FALLBACK',
            trackLabel: glbTrack.label,
            progress: 100,
            loadedMB: 0,
            totalMB: glbTrack.approxSizeMB,
            fromCache: false,
            errorMessage: err instanceof Error ? err.message : 'Errore rete o memoria',
          });
          onCircuitReadyRef.current?.(true);
        });
    }

    // Decoupled 60 FPS requestAnimationFrame loop: trackProgress integrated strictly here with 50ms delta cap
    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const frameDelta = Math.min(0.05, clock.getDelta());
      const speed = raceSpeedRef.current;
      const curSession = sessionModeRef.current;
      const totalTrackLength = Math.max(500, activeCurve.getLength());

      // Block timer, lights, and simulation completely until the real .glb circuit is 100% ready!
      if (isCircuitReady && speed > 0 && !finishedEmitted) {
        if (curSession === 'RACE' && !raceStarted) {
          startElapsedSec += frameDelta;
          const nextLights =
            startElapsedSec >= lightsOutAtSec
              ? 0
              : Math.min(5, Math.floor(startElapsedSec / 0.75));
          if (startElapsedSec >= lightsOutAtSec) {
            raceStarted = true;
            lightsLit = 0;
            onStartLightsRef.current?.(0, true);
          } else if (nextLights !== lightsLit) {
            lightsLit = nextLights;
            onStartLightsRef.current?.(lightsLit, false);
          }
        } else {
          const subSteps = speed >= 12 ? 3 : speed >= 4 ? 2 : 1;
          const stepDt = (frameDelta * speed) / subSteps;
          const simCtx = simCtxRef.current;
          let lastTickOut: ReturnType<typeof stepRaceSimulationTick> | null = null;

          // Natural corner braking comparing tangent at u with u + 0.015
          const getCornerBrakeFactor = (rawProgress: number): number => {
            const uNow = ((rawProgress % 1) + 1) % 1;
            const uLook = (uNow + 0.015) % 1;
            activeCurve.getTangentAt(uNow, _prevTan).normalize();
            activeCurve.getTangentAt(uLook, _nextTan).normalize();
            const straightness = THREE.MathUtils.clamp(_prevTan.dot(_nextTan), 0, 1);
            return 0.56 + 0.5 * Math.pow(straightness, 1.35);
          };

          // Exact 9.5s pit-lane transit at x1 (5.6s ENTERING over 0.115 + 3.9s EXITING over 0.08), scaled automatically by raceSpeed via stepDt
          const PIT_ENTRY_PROG_RATE = 0.115 / 5.6;
          const PIT_EXIT_PROG_RATE = 0.08 / 3.9;
          const pitEnterStep = PIT_ENTRY_PROG_RATE * stepDt;
          const pitExitStep = PIT_EXIT_PROG_RATE * stepDt;
          const pitLimiterSpeedMs = (totalTrackLength / BASE_LAP_SECONDS) * 0.32;

          for (let s = 0; s < subSteps; s++) {
            if (curSession === 'RACE' && simCtx.scLapsRemaining > 0) {
              safetyCarProgressRef.current =
                (safetyCarProgressRef.current + (stepDt / BASE_LAP_SECONDS) * 0.68) % 1;
            }
            const preTickPitProg = new Map<string, { prog: number; phase: 'ENTERING' | 'EXITING' }>();
            for (let i = 0; i < carsRef.current.length; i++) {
              const c = carsRef.current[i];
              if (c.inPitLane && (c.pitPhase === 'ENTERING' || c.pitPhase === 'EXITING')) {
                preTickPitProg.set(c.driverId, { prog: c.trackProgress, phase: c.pitPhase });
              }
            }
            lastTickOut = stepRaceSimulationTick(
              carsRef.current,
              careerRef.current,
              forecastRef.current,
              simCtx,
              stepDt,
              now,
              true,
              getCornerBrakeFactor,
              totalTrackLength,
              curSession
            );
            // Enforce calibrated 9.5s pit-lane transit (ENTERING + EXITING) at x1, proportional across x1/x2/x4/x12
            for (let i = 0; i < lastTickOut.sortedCars.length; i++) {
              const c = lastTickOut.sortedCars[i];
              const pre = preTickPitProg.get(c.driverId);
              if (!pre) continue;
              if (c.inPitLane && c.pitPhase === 'ENTERING' && pre.phase === 'ENTERING') {
                const nextProg = pre.prog + pitEnterStep;
                if (nextProg < 0.995) {
                  c.trackProgress = nextProg;
                }
                if (pitLimiterActiveSet.has(c.driverId)) {
                  c.currentSpeed = pitLimiterSpeedMs;
                  c.speedKmh = 80;
                }
              } else if (c.inPitLane && c.pitPhase === 'EXITING' && pre.phase === 'EXITING') {
                const nextProg = pre.prog + pitExitStep;
                if (nextProg < 0.08) {
                  c.trackProgress = nextProg;
                }
                if (
                  pitLimiterActiveSet.has(c.driverId) ||
                  !pitMotionMap.has(c.driverId)
                ) {
                  c.currentSpeed = pitLimiterSpeedMs;
                  c.speedKmh = 80;
                }
              }
            }
            carsRef.current = lastTickOut.sortedCars;

            if (curSession === 'RACE' && lastTickOut.leaderFinished) {
              finishedEmitted = true;
              onHudSyncRef.current({
                activeWeather: lastTickOut.activeWeather,
                scLapsRemaining: simCtx.scLapsRemaining,
                leaderLap: lastTickOut.leaderLap,
                raceTimeSec: simCtx.raceTimeSec,
                leaderFinished: true,
                sortedCars: lastTickOut.sortedCars.map((c) => ({ ...c })),
              });
              break;
            }
          }

          // Sync React HUD ONLY every 500ms with shallow-cloned snapshots (HUD never mutates live trackProgress!)
          if (lastTickOut && !finishedEmitted && now - lastHudSyncMs >= 500) {
            lastHudSyncMs = now;
            onHudSyncRef.current({
              activeWeather: lastTickOut.activeWeather,
              scLapsRemaining: simCtx.scLapsRemaining,
              leaderLap: lastTickOut.leaderLap,
              raceTimeSec: simCtx.raceTimeSec,
              leaderFinished: false,
              sortedCars: lastTickOut.sortedCars.map((c) => ({ ...c })),
            });
          }
        }
      }

      const cars = carsRef.current;
      let activePitPlayerCar: RaceCarTelemetry | null = null;
      let p1Car: RaceCarTelemetry | null = null;
      let p2Car: RaceCarTelemetry | null = null;
      const carTangents = new Map<string, THREE.Vector3>();

      const isPreStartGrid =
        curSession === 'RACE' && (!raceStarted || simCtxRef.current.raceTimeSec <= 0.05);
      const gridUPitch = 8.5 / totalTrackLength;
      const gridLatMag = Math.min(2.4, trackHalfWidth * 0.34);

      const avoidAlpha = 1 - Math.exp(-6.0 * frameDelta);
      const visualUMap = new Map<string, number>();
      const avoidLatMap = new Map<string, number>();
      const avoidLatMag = Math.max(1.2, Math.min(2.6, trackHalfWidth - 1.5));

      if (!isPreStartGrid) {
        const activeEntries = cars
          .filter((c) => !c.retired && !c.inPitLane)
          .map((c) => {
            const rawU = ((c.trackProgress % 1) + 1) % 1;
            const lagMeters = visualLagMap.get(c.driverId) ?? 0;
            const effU = ((rawU + lagMeters / totalTrackLength) % 1 + 1) % 1;
            return { car: c, rawU, lagMeters, effU };
          })
          .sort((a, b) => a.effU - b.effU);

        const count = activeEntries.length;
        if (count > 1) {
          let leaderIdx = 0;
          let maxGap = -1;
          for (let i = 0; i < count; i++) {
            const next = activeEntries[(i + 1) % count];
            const gap = ((next.effU - activeEntries[i].effU) % 1 + 1) % 1;
            if (gap > maxGap) {
              maxGap = gap;
              leaderIdx = i;
            }
          }

          for (let k = 0; k < count; k++) {
            const i = (leaderIdx - k + count) % count;
            const entry = activeEntries[i];
            const ahead = activeEntries[(i + 1) % count];

            let dU = ahead.effU - entry.rawU;
            if (dU > 0.5) dU -= 1;
            if (dU < -0.5) dU += 1;
            const rawGapMeters = dU * totalTrackLength;

            let curDU = ahead.effU - entry.effU;
            if (curDU > 0.5) curDU -= 1;
            if (curDU < -0.5) curDU += 1;
            const curGapMeters = curDU * totalTrackLength;

            const carLat = entry.car.smoothLateral ?? 0;
            const aheadLat = ahead.car.smoothLateral ?? 0;
            const latDiff = Math.abs(carLat - aheadLat);

            if (curGapMeters >= 0 && curGapMeters < 6.0 && latDiff < 2.2) {
              let laneState = overtakeLaneMap.get(entry.car.driverId);
              if (!laneState || now > laneState.untilMs) {
                const gridSlot = gridSlotMap.get(entry.car.driverId) ?? 0;
                const chosenLane: -1 | 1 =
                  Math.abs(aheadLat) > 0.35
                    ? aheadLat > 0
                      ? -1
                      : 1
                    : gridSlot % 2 === 0
                      ? -1
                      : 1;
                laneState = { lane: chosenLane, untilMs: now + 1400 };
                overtakeLaneMap.set(entry.car.driverId, laneState);
              }
              avoidLatMap.set(entry.car.driverId, laneState.lane * avoidLatMag);
            }

            let desiredLag = 0;
            if (latDiff < 2.0 && rawGapMeters < 5.5 && rawGapMeters > -6.0) {
              desiredLag = THREE.MathUtils.clamp(-(5.5 - rawGapMeters), -14.0, 0);
            }

            const nextLag = THREE.MathUtils.lerp(entry.lagMeters, desiredLag, avoidAlpha);
            const cleanLag = Math.abs(nextLag) < 0.005 && desiredLag === 0 ? 0 : nextLag;
            visualLagMap.set(entry.car.driverId, cleanLag);
            entry.effU = ((entry.rawU + cleanLag / totalTrackLength) % 1 + 1) % 1;
            visualUMap.set(entry.car.driverId, entry.effU);
          }
        } else if (count === 1) {
          const only = activeEntries[0];
          const nextLag = THREE.MathUtils.lerp(only.lagMeters, 0, avoidAlpha);
          const cleanLag = Math.abs(nextLag) < 0.005 ? 0 : nextLag;
          visualLagMap.set(only.car.driverId, cleanLag);
          visualUMap.set(only.car.driverId, ((only.rawU + cleanLag / totalTrackLength) % 1 + 1) % 1);
        }
      }

      cars.forEach((car, idx) => {
        const handle = carHandles.get(car.driverId);
        if (!handle) return;
        const badge = carBadges.get(car.driverId);

        if (car.isPlayer && car.playerSlot === 1) p1Car = car;
        if (car.isPlayer && car.playerSlot === 2) p2Car = car;
        if (car.isPlayer && car.inPitLane && !activePitPlayerCar) {
          activePitPlayerCar = car;
        }

        if (car.retired) {
          visualLagMap.delete(car.driverId);
          handle.group.visible = false;
          if (badge) badge.sprite.visible = false;
          if (spraySystem.visible && idx < 20) {
            for (let s = 0; s < 10; s++) {
              sprayPos[(idx * 10 + s) * 3 + 1] = -9999;
            }
          }
          return;
        }
        handle.group.visible = true;

        if (carCompounds.get(car.driverId) !== car.compound) {
          carCompounds.set(car.driverId, car.compound);
          handle.updateCompound(car.compound);
        }

        if (isPreStartGrid) {
          pitMotionMap.delete(car.driverId);
          visualLagMap.delete(car.driverId);
          const gridSlot = gridSlotMap.get(car.driverId) ?? idx;
          const uGrid = (((-(gridSlot + 1) * gridUPitch) % 1) + 1) % 1;
          const gridSideOffset = (gridSlot % 2 === 0 ? -1 : 1) * gridLatMag;

          activeCurve.getPointAt(uGrid, _pt);
          activeCurve.getTangentAt(uGrid, _tan).normalize();
          _side.crossVectors(_up, _tan).normalize();

          car.trackProgress = -(gridSlot + 1) * gridUPitch;
          car.smoothLateral = gridSideOffset;
          _carPos.copy(_pt).addScaledVector(_side, gridSideOffset);
          _carPos.y = activeGlb ? _pt.y : Y_CARS;
        } else if (car.inPitLane) {
          visualLagMap.delete(car.driverId);
          const gridSlot = gridSlotMap.get(car.driverId) ?? idx;
          const stallIdx = car.isPlayer
            ? car.playerSlot === 1
              ? 4
              : 5
            : gridSlot % 10;

          if (activeGlb && glbPitLaneGroup) {
            // Dual-lane pit road: transit/fast lane at 5.8 (pit wall side), parked stalls at 8.6 (garage side)
            const stallAlong = -21 + (stallIdx / 9) * 42;
            const transitLat = pitSide * PIT_TRANSIT_LAT;
            const stallLat = pitSide * PIT_STALL_LAT;
            const pitEndClearAlong = 28.0;
            const pitWallEntryAlong = -27.5;
            const speedScale = Math.max(1, speed);
            let pitMotion = pitMotionMap.get(car.driverId);

            if (car.pitPhase === 'ENTERING') {
              if (!pitMotion || pitMotion.phase !== 'ENTERING') {
                const startProg = car.trackProgress;
                activeCurve.getPointAt(startProg, _pt);
                pitMotion = {
                  phase: 'ENTERING',
                  startProg,
                  startCenterPt: _pt.clone(),
                  lateral: -(car.smoothLateral ?? 0),
                  exitSimSec: 0,
                };
                pitMotionMap.set(car.driverId, pitMotion);
              }
              const prog = car.trackProgress;
              const pRel =
                prog >= 0.85
                  ? THREE.MathUtils.clamp((prog - pitMotion.startProg) / Math.max(0.02, 0.995 - pitMotion.startProg), 0, 1)
                  : 1;
              activeCurve.getPointAt(prog, _pt);
              activeCurve.getTangentAt(prog, _nextTan).normalize();
              activeCurve.getPointAt(0.995, _sampleRear);
              _pitCenterPt.copy(pitStraightOrigin).addScaledVector(pitStraightTan, stallAlong);
              _pitOffset.subVectors(_pitCenterPt, _sampleRear);
              _pitCenterPt.copy(_pt).addScaledVector(_pitOffset, pRel);

              const alongFromOrigin =
                (_pitCenterPt.x - pitStraightOrigin.x) * pitStraightTan.x +
                (_pitCenterPt.z - pitStraightOrigin.z) * pitStraightTan.z;
              if (alongFromOrigin >= pitWallEntryAlong) {
                pitLimiterActiveSet.add(car.driverId);
                car.speedKmh = 80;
              } else {
                pitLimiterActiveSet.delete(car.driverId);
              }
              const startAlong =
                (pitMotion.startCenterPt.x - pitStraightOrigin.x) * pitStraightTan.x +
                (pitMotion.startCenterPt.z - pitStraightOrigin.z) * pitStraightTan.z;
              const decelStartAlong = Math.min(-34.0, Math.max(startAlong, -48.0));
              const entryT =
                alongFromOrigin >= pitWallEntryAlong
                  ? 1
                  : THREE.MathUtils.clamp(
                      (alongFromOrigin - decelStartAlong) / Math.max(4.0, pitWallEntryAlong - decelStartAlong),
                      0,
                      1
                    );
              const smoothEntry = entryT * entryT * (3 - 2 * entryT);
              if (alongFromOrigin >= pitWallEntryAlong) {
                // Drive along the fast transit lane (5.8) and pull sideways into the 8.6 stall only at the final 5.5 units
                const pullInT = THREE.MathUtils.clamp(
                  (alongFromOrigin - (stallAlong - 5.5)) / 5.5,
                  0,
                  1
                );
                const smoothPullIn = pullInT * pullInT * (3 - 2 * pullInT);
                pitMotion.lateral = THREE.MathUtils.lerp(transitLat, stallLat, smoothPullIn);
              } else {
                pitMotion.lateral = THREE.MathUtils.lerp(
                  pitMotion.lateral,
                  transitLat * smoothEntry,
                  1 - Math.exp(-8.5 * frameDelta * speedScale)
                );
              }

              _side.crossVectors(_up, _nextTan).normalize();
              _pitLatDir.set(-_side.x, 0, -_side.z).lerp(pitStraightRight, pRel).normalize();
              _carPos.copy(_pitCenterPt).addScaledVector(_pitLatDir, pitMotion.lateral);

              const basePitY =
                pitStraightMidY + alongFromOrigin * pitStraightSlopePerUnit + PIT_SURFACE_LIFT + 0.34;
              const pitYBlend = THREE.MathUtils.clamp((alongFromOrigin - -34.0) / 8.0, 0, 1);
              _carPos.y = THREE.MathUtils.lerp(_pt.y, basePitY, pitYBlend);
              _sampleFront.set(pitStraightTan.x, pitStraightSlopePerUnit, pitStraightTan.z).normalize();
              _tan.copy(_nextTan).lerp(_sampleFront, smoothEntry).normalize();
              car.smoothLateral = -pitMotion.lateral;
            } else if (car.pitPhase === 'EXITING') {
              if (!pitMotion || pitMotion.phase !== 'EXITING') {
                const startProg = car.trackProgress >= 0.5 ? 0 : car.trackProgress;
                pitMotion = {
                  phase: 'EXITING',
                  startProg,
                  startCenterPt: pitStraightOrigin.clone().addScaledVector(pitStraightTan, stallAlong),
                  lateral: stallLat,
                  exitSimSec: 0,
                };
                pitMotionMap.set(car.driverId, pitMotion);
                prevCarPosMap.delete(car.driverId);
              }
              pitMotion.exitSimSec += frameDelta * speedScale;
              const prog = car.trackProgress >= 0.5 ? 0 : car.trackProgress;
              const exitT = THREE.MathUtils.clamp(
                (prog - pitMotion.startProg) / Math.max(0.02, 0.08 - pitMotion.startProg),
                0,
                1
              );
              activeCurve.getPointAt(pitMotion.startProg, _sampleRear);
              activeCurve.getPointAt(prog, _pt);
              activeCurve.getTangentAt(prog, _nextTan).normalize();
              _pitOffset.subVectors(pitMotion.startCenterPt, _sampleRear);
              _pitCenterPt.copy(_pt).addScaledVector(_pitOffset, 1 - exitT);

              const alongFromOrigin =
                (_pitCenterPt.x - pitStraightOrigin.x) * pitStraightTan.x +
                (_pitCenterPt.z - pitStraightOrigin.z) * pitStraightTan.z;
              // Pull smoothly out of stall (8.6) into fast transit lane (5.8) and hold straight at 0.32x until +28 units past S/F
              const pastPitWall = alongFromOrigin >= pitEndClearAlong;
              if (pastPitWall) {
                pitLimiterActiveSet.delete(car.driverId);
                const mergeAlpha = 1 - Math.exp(-2.2 * frameDelta * speedScale);
                pitMotion.lateral = THREE.MathUtils.lerp(pitMotion.lateral, 0, mergeAlpha);
                const accelT = THREE.MathUtils.clamp((alongFromOrigin - pitEndClearAlong) / 28.0, 0, 1);
                car.speedKmh = Math.round(THREE.MathUtils.lerp(80, 220, accelT));
              } else {
                pitLimiterActiveSet.add(car.driverId);
                const pullOutT = THREE.MathUtils.clamp((alongFromOrigin - stallAlong) / 5.5, 0, 1);
                const smoothPullOut = pullOutT * pullOutT * (3 - 2 * pullOutT);
                pitMotion.lateral = THREE.MathUtils.lerp(stallLat, transitLat, smoothPullOut);
                car.speedKmh = 80;
              }

              _side.crossVectors(_up, _nextTan).normalize();
              _pitLatDir.copy(pitStraightRight).lerp(_sampleFront.set(-_side.x, 0, -_side.z), exitT).normalize();
              _carPos.copy(_pitCenterPt).addScaledVector(_pitLatDir, pitMotion.lateral);

              const basePitY =
                pitStraightMidY + alongFromOrigin * pitStraightSlopePerUnit + PIT_SURFACE_LIFT + 0.34;
              const onTrackBlend = pastPitWall
                ? THREE.MathUtils.clamp((alongFromOrigin - pitEndClearAlong) / 10.0, 0, 1)
                : 0;
              _carPos.y = THREE.MathUtils.lerp(basePitY, _pt.y, onTrackBlend);

              const straightTan = _sampleFront.set(pitStraightTan.x, pitStraightSlopePerUnit, pitStraightTan.z).normalize();
              const mergeTanT = pastPitWall
                ? THREE.MathUtils.clamp(1 - Math.abs(pitMotion.lateral) / Math.max(0.1, Math.abs(transitLat)), 0, 1)
                : 0;
              _tan.copy(straightTan).lerp(_nextTan, mergeTanT).normalize();
              car.smoothLateral = -pitMotion.lateral;
            } else {
              if (!pitMotion || pitMotion.phase !== 'STOPPED') {
                pitMotion = {
                  phase: 'STOPPED',
                  startProg: 0,
                  startCenterPt: pitStraightOrigin.clone().addScaledVector(pitStraightTan, stallAlong),
                  lateral: stallLat,
                  exitSimSec: 0,
                };
                pitMotionMap.set(car.driverId, pitMotion);
              } else {
                pitMotion.lateral = stallLat;
                pitMotion.exitSimSec = 0;
              }
              const wx = pitStraightOrigin.x + pitStraightTan.x * stallAlong + pitStraightRight.x * stallLat;
              const wz = pitStraightOrigin.z + pitStraightTan.z * stallAlong + pitStraightRight.z * stallLat;
              const basePitY = pitStraightMidY + stallAlong * pitStraightSlopePerUnit + PIT_SURFACE_LIFT + 0.34;
              const bakedY = pitStallHeights[stallIdx] ?? basePitY;
              _carPos.set(wx, bakedY, wz);
              _tan.set(pitStraightTan.x, pitStraightSlopePerUnit, pitStraightTan.z).normalize();
              car.smoothLateral = -stallLat;
            }
          } else {
            if (car.pitPhase === 'ENTERING' || car.pitPhase === 'EXITING') {
              pitLimiterActiveSet.add(car.driverId);
            } else {
              pitLimiterActiveSet.delete(car.driverId);
            }
            const pNorm = Math.min(0.95, Math.max(0.05, 0.1 + (stallIdx / 9) * 0.8));
            pitCurve.getPoint(pNorm, _pt);
            pitCurve.getTangent(pNorm, _tan).normalize();
            const inGarageHidden = curSession !== 'RACE' && car.pitPhase === 'STOPPED';
            if (inGarageHidden) {
              _side.crossVectors(_up, _tan).normalize();
              _carPos.set(_pt.x - _side.x * 5.0, Y_CARS, _pt.z - _side.z * 5.0);
              handle.group.visible = false;
            } else {
              _carPos.set(_pt.x, Y_CARS, _pt.z);
            }
          }
        } else {
          pitMotionMap.delete(car.driverId);
          pitLimiterActiveSet.delete(car.driverId);
          const u = visualUMap.get(car.driverId) ?? ((car.trackProgress % 1) + 1) % 1;
          const uAhead = (u + 0.005) % 1;
          activeCurve.getPointAt(u, _pt);
          activeCurve.getTangentAt(u, _tan).normalize();
          activeCurve.getTangentAt(uAhead, _nextTan).normalize();
          _tan.add(_nextTan).normalize();
          _side.crossVectors(_up, _tan).normalize();

          // Staggered 2-file grid launch; center racing line during session with smooth overtake lane
          const gridSlot = gridSlotMap.get(car.driverId) ?? idx;
          const avoidTargetLat = avoidLatMap.get(car.driverId);
          let targetLateral = 0;
          if (curSession === 'RACE' && (!raceStarted || (car.lap === 1 && car.trackProgress < 0.045))) {
            targetLateral = avoidTargetLat ?? (gridSlot % 2 === 0 ? -1 : 1) * gridLatMag;
          } else if (avoidTargetLat !== undefined) {
            targetLateral = avoidTargetLat;
          }

          const prevLat = car.smoothLateral ?? targetLateral;
          const mergingFromPit = Math.abs(prevLat) > 0.7;
          const latRate = mergingFromPit ? 2.2 * Math.max(1, speed) : avoidTargetLat !== undefined ? 5.5 : 4.5;
          const latAlpha = 1 - Math.exp(-latRate * frameDelta);
          car.smoothLateral =
            curSession === 'RACE' && !raceStarted
              ? targetLateral
              : THREE.MathUtils.lerp(prevLat, targetLateral, latAlpha);

          _carPos.copy(_pt).addScaledVector(_side, car.smoothLateral);

          if (activeGlb) {
            // Zero-raycast 60 FPS elevation read directly from the pre-baked spline heights (direct curve placement, zero Y lerp lag)
            _carPos.y = _pt.y;
            carGroundYCache.set(car.driverId, _pt.y);
            initializedHeightSet.add(car.driverId);
          } else {
            _carPos.y = Y_CARS;
          }
        }

        const prevPos = prevCarPosMap.get(car.driverId);
        if (prevPos) {
          _moveDir.subVectors(_carPos, prevPos);
          const moveLenSq = _moveDir.lengthSq();
          if (moveLenSq > 1e-6 && moveLenSq < 100 && (!car.inPitLane || car.pitPhase !== 'STOPPED')) {
            _tan.copy(_moveDir.normalize());
          }
          prevPos.copy(_carPos);
        } else {
          prevCarPosMap.set(car.driverId, _carPos.clone());
        }

        handle.group.position.copy(_carPos);
        carTangents.set(car.driverId, _tan.clone());
        _lookTarget.copy(_carPos).add(_tan);
        _lookMat.lookAt(_lookTarget, _carPos, _up);
        _targetQuat.setFromRotationMatrix(_lookMat);
        if (!initializedQuatSet.has(car.driverId)) {
          handle.group.quaternion.copy(_targetQuat);
          initializedQuatSet.add(car.driverId);
        } else {
          const rotAlpha = 1 - Math.exp(-7.0 * frameDelta);
          handle.group.quaternion.slerp(_targetQuat, rotAlpha);
        }

        const movingNow = curSession !== 'RACE' || raceStarted;
        const spin = movingNow ? (car.speedKmh / 48) * frameDelta * Math.max(1, speed) * 4.5 : 0;
        for (let w = 0; w < handle.wheels.length; w++) {
          handle.wheels[w].rotation.x += spin;
        }

        // Discreet helmet label (max 0.44 units high, visible only from close-up camera distance)
        if (badge) {
          const distToCam = camera.position.distanceTo(_carPos);
          badge.sprite.visible = handle.group.visible && distToCam < 48;
          if (badge.sprite.visible) {
            badge.update(car.position, car.playerSlot, car.inPitLane);
            badge.sprite.position.set(_carPos.x, _carPos.y + 1.55, _carPos.z);
          }
        }

        if (spraySystem.visible && idx < 20) {
          const emitSpray = !car.inPitLane && car.speedKmh > 25 && !isPreStartGrid;
          if (emitSpray) {
            const rx = -_tan.z;
            const rz = _tan.x;
            for (let s = 0; s < 10; s++) {
              const pIdx = (idx * 10 + s) * 3;
              const wheelLat = (s % 2 === 0 ? -0.85 : 0.85) + (Math.random() - 0.5) * 0.45;
              const trailDist = 2.6 + s * 0.85 + Math.random() * 0.5;
              sprayPos[pIdx] = _carPos.x - _tan.x * trailDist + rx * wheelLat;
              sprayPos[pIdx + 1] = _carPos.y + 0.35 + Math.random() * 0.9;
              sprayPos[pIdx + 2] = _carPos.z - _tan.z * trailDist + rz * wheelLat;
            }
          } else {
            for (let s = 0; s < 10; s++) {
              sprayPos[(idx * 10 + s) * 3 + 1] = -9999;
            }
          }
        }
      });
      frameCounter++;

      if (safetyCarActiveRef.current && curSession === 'RACE') {
        scHandle.group.visible = true;
        const scT = ((safetyCarProgressRef.current % 1) + 1) % 1;
        activeCurve.getPointAt(scT, _pt);
        activeCurve.getTangentAt(scT, _tan).normalize();
        const scY = activeGlb ? _pt.y : Y_CARS;
        scHandle.group.position.set(_pt.x, scY, _pt.z);
        _lookTarget.copy(_pt).add(_tan).setY(scY + _tan.y);
        scHandle.group.lookAt(_lookTarget);
      } else {
        scHandle.group.visible = false;
      }

      if (waterMat) {
        waterMat.roughness = 0.1 + Math.sin(now * 0.0012) * 0.025;
      }

      // 4 Exact TV Broadcast Cameras relative to followed car basis: forward = tangent, right = (-tangent.z, 0, tangent.x)
      const effectiveMode: BroadcastCameraMode =
        curSession === 'RACE' && activePitPlayerCar
          ? 'PIT_ZOOM'
          : cameraModeRef.current;
      let followedObj: THREE.Object3D | null = null;
      let followedDriverId: string | null = null;
      let targetFov = 40;

      const setFollowCamFromBasis = (
        obj: THREE.Object3D,
        drvId: string,
        backDist: number,
        rightDist: number,
        height: number,
        lookAhead: number,
        lookY: number
      ) => {
        const tan = carTangents.get(drvId) ?? _tan;
        const lenXZ = Math.hypot(tan.x, tan.z) || 1;
        const rawFx = tan.x / lenXZ;
        const rawFz = tan.z / lenXZ;
        _camForward.set(rawFx, 0, rawFz);

        const fx = _camForward.x;
        const fz = _camForward.z;
        const rx = -fz;
        const rz = fx;
        _desiredCamPos.set(
          obj.position.x - fx * backDist + rx * rightDist,
          obj.position.y + height,
          obj.position.z - fz * backDist + rz * rightDist
        );
        _lookTarget.set(
          obj.position.x + fx * lookAhead,
          obj.position.y + lookY,
          obj.position.z + fz * lookAhead
        );
      };

      if (effectiveMode === 'PIT_ZOOM') {
        targetFov = 40;
        const pitCar =
          (activePitPlayerCar as RaceCarTelemetry | null) ??
          (activeFollowSlotRef.current === 2 ? p2Car : p1Car);
        if (pitCar && (pitCar as RaceCarTelemetry).inPitLane) {
          followedDriverId = (pitCar as RaceCarTelemetry).driverId;
          followedObj = carHandles.get(followedDriverId)?.group ?? null;
        }
        // Frame the car/garage stall from the track side (-pitSide) so garage walls never block the 3/4 view
        const focusPos = followedObj ? followedObj.position : pitBoxPosition;
        const fx = pitBoxForward.x;
        const fz = pitBoxForward.z;
        const rx = -fz;
        const rz = fx;
        const trackViewSide = -pitSide;
        _desiredCamPos.set(
          focusPos.x - fx * 10.5 + rx * trackViewSide * 8.2,
          focusPos.y + 4.8,
          focusPos.z - fz * 10.5 + rz * trackViewSide * 8.2
        );
        _lookTarget.set(
          focusPos.x + fx * 2.0,
          focusPos.y + 0.7,
          focusPos.z + fz * 2.0
        );
      } else if (effectiveMode === 'MEDIA') {
        targetFov = 42;
        const mediaTargetCar = activeFollowSlotRef.current === 2 ? p2Car : p1Car;
        if (mediaTargetCar) {
          followedDriverId = (mediaTargetCar as RaceCarTelemetry).driverId;
          followedObj = carHandles.get(followedDriverId)?.group ?? null;
        }
        if (followedObj && followedDriverId) {
          setFollowCamFromBasis(
            followedObj,
            followedDriverId,
            MEDIA_CAM_BACK,
            MEDIA_CAM_RIGHT,
            MEDIA_CAM_HEIGHT,
            MEDIA_CAM_LOOK_AHEAD,
            0
          );
        }
      } else if (effectiveMode === 'P1' && p1Car) {
        targetFov = 40;
        followedDriverId = (p1Car as RaceCarTelemetry).driverId;
        followedObj = carHandles.get(followedDriverId)?.group ?? null;
        if (followedObj && followedDriverId) {
          setFollowCamFromBasis(
            followedObj,
            followedDriverId,
            P1_CAM_BACK,
            P_CAM_RIGHT,
            P1_CAM_HEIGHT,
            P1_CAM_LOOK_AHEAD,
            P_CAM_LOOK_Y
          );
        }
      } else if (effectiveMode === 'P2' && p2Car) {
        targetFov = 40;
        followedDriverId = (p2Car as RaceCarTelemetry).driverId;
        followedObj = carHandles.get(followedDriverId)?.group ?? null;
        if (followedObj && followedDriverId) {
          setFollowCamFromBasis(
            followedObj,
            followedDriverId,
            P2_CAM_BACK,
            P_CAM_RIGHT,
            P2_CAM_HEIGHT,
            P2_CAM_LOOK_AHEAD,
            P_CAM_LOOK_Y
          );
        }
      } else {
        targetFov = 45;
        _desiredCamPos.set(
          overviewCenterX,
          overviewBaseY + overviewRadius * 1.1,
          overviewCenterZ + overviewRadius * 0.7
        );
        _lookTarget.set(overviewCenterX, overviewBaseY, overviewCenterZ);
      }

      if (scene.fog instanceof THREE.FogExp2) {
        const isWetNow =
          weatherRef.current === WeatherCondition.LIGHT_RAIN ||
          weatherRef.current === WeatherCondition.HEAVY_RAIN;
        const desiredFog =
          (effectiveMode === 'OVERVIEW' ? 0.0003 : baseFogDensity) * (isWetNow ? 1.45 : 1);
        if (Math.abs(scene.fog.density - desiredFog) > 0.000005) {
          scene.fog.density = desiredFog;
        }
      }
      if (Math.abs(camera.fov - targetFov) > 0.05) {
        camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, 1 - Math.exp(-8.0 * frameDelta));
        camera.updateProjectionMatrix();
      }

      // Smooth camera position & lookAt tracking so cars and camera glide in sync without jitter
      if (followedObj) {
        camera.position.lerp(_desiredCamPos, 1 - Math.exp(-14 * frameDelta));
        _currentLook.lerp(_lookTarget, 1 - Math.exp(-18 * frameDelta));
        camera.lookAt(_currentLook);
      } else {
        camera.position.lerp(_desiredCamPos, 1 - Math.exp(-7.5 * frameDelta));
        _currentLook.lerp(_lookTarget, 1 - Math.exp(-10.0 * frameDelta));
        camera.lookAt(_currentLook);
      }

      // Throttled tree occlusion check: run only once every 6 frames for locked 60 FPS
      if (frameCounter % 6 === 0 && activeGlb && activeGlb.treeMeshes.length > 0 && followedObj) {
        restoreFadedTrees();
        const carPos = followedObj.position;
        _occTarget.set(carPos.x, carPos.y + 1.2, carPos.z);
        _occDir.subVectors(_occTarget, camera.position);
        const distToCar = _occDir.length();
        if (distToCar > 4) {
          _occDir.divideScalar(distToCar);
          _occRaycaster.set(camera.position, _occDir);
          _occRaycaster.near = 0.5;
          _occRaycaster.far = distToCar - 1.8;
          const occHits = _occRaycaster.intersectObjects(activeGlb.treeMeshes, false);
          for (let i = 0; i < occHits.length; i++) {
            const hitMesh = occHits[i].object as THREE.Mesh;
            if (!hitMesh.isMesh || fadedMeshes.has(hitMesh)) continue;
            const mats = Array.isArray(hitMesh.material) ? hitMesh.material : [hitMesh.material];
            if (!savedTreeMatState.has(hitMesh)) {
              savedTreeMatState.set(
                hitMesh,
                mats.map((m) => ({
                  transparent: m.transparent,
                  opacity: m.opacity,
                  depthWrite: m.depthWrite,
                }))
              );
            }
            mats.forEach((m) => {
              const changed = !m.transparent || m.depthWrite;
              m.transparent = true;
              m.opacity = 0.25;
              m.depthWrite = false;
              if (changed) m.needsUpdate = true;
            });
            fadedMeshes.add(hitMesh);
          }
        }
      }

      // Keep crisp shadows centered around focused car/action area
      if (sunLight.castShadow) {
        sunLight.target.position.copy(_currentLook);
        sunLight.position.copy(_currentLook).add(sunOffset);
      }

      if (rainSystem.visible) {
        rainSystem.position.copy(_currentLook);
        const posAttr = rainGeo.getAttribute('position') as THREE.BufferAttribute;
        const dx = -14 * frameDelta;
        const dy = -95 * frameDelta;
        for (let i = 0; i < rainCount; i++) {
          const i0 = i * 2;
          const i1 = i0 + 1;
          let x0 = posAttr.getX(i0) + dx;
          let y0 = posAttr.getY(i0) + dy;
          let z0 = posAttr.getZ(i0);
          if (y0 < -5 || x0 < -95) {
            x0 = (Math.random() - 0.5) * 190;
            y0 = 75 + Math.random() * 15;
            z0 = (Math.random() - 0.5) * 190;
          }
          posAttr.setXYZ(i0, x0, y0, z0);
          posAttr.setXYZ(i1, x0 - 0.38, y0 - 2.6, z0);
        }
        posAttr.needsUpdate = true;
      }
      if (spraySystem.visible) {
        sprayGeo.getAttribute('position').needsUpdate = true;
      }

      renderer.render(scene, camera);

      frameId = requestAnimationFrame(tick);
    };

    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = Math.max(120, entry.contentRect.width);
      const h = Math.max(120, entry.contentRect.height);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    envRefs.current = {
      scene,
      renderer,
      asphaltMat,
      pitAsphaltMat: pitAsphaltMatRef,
      dryTex,
      wetTex,
      pitDryTex,
      pitWetTex,
      rainSystem,
      spraySystem,
      sunLight,
      hemiLight,
      isSoftwareGl,
    };

    tick();

    return () => {
      disposed = true;
      glbAbortController?.abort();
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      restoreFadedTrees();
      savedTreeMatState.clear();
      disposeGlbPitLane();
      disposeGridGroup();
      if (activeGlb) {
        scene.remove(activeGlb.root);
        activeGlb.dispose();
        activeGlb = null;
      }
      carHandles.forEach((h) => h.dispose());
      carBadges.forEach((b) => b.dispose());
      scHandle.dispose();
      geoms.forEach((g) => g.dispose());
      disposables.forEach((d) => d.dispose());
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      envRefs.current = null;
      resetStartLightsFnRef.current = null;
    };
  }, [circuit.id, biome, glbTrack?.key]);

  return <div ref={mountRef} className="w-full h-full relative" />;
}

export default memo(RaceCircuit3D, (prev, next) => {
  return (
    prev.circuit.id === next.circuit.id &&
    prev.glbTrack?.key === next.glbTrack?.key &&
    prev.graphicsQuality === next.graphicsQuality &&
    prev.raceSpeed === next.raceSpeed &&
    prev.cameraMode === next.cameraMode &&
    prev.activeFollowSlot === next.activeFollowSlot &&
    prev.sessionMode === next.sessionMode &&
    prev.weather === next.weather &&
    prev.safetyCarActive === next.safetyCarActive
  );
});
