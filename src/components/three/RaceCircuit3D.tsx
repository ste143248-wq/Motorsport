import { memo, useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  CareerState,
  Circuit,
  PartType,
  RaceCarTelemetry,
  TireCompound,
  WeatherCondition,
} from '../../types/game';
import { buildFormulaCar, BuiltCarHandle } from '../../utils/carMeshBuilder';
import {
  BASE_LAP_SECONDS,
  RaceSimulationContext,
  SafetyCarType,
  stepRaceSimulationTick,
} from '../../utils/raceSimulation';
import { DEFAULT_TRACK_PIT_CONFIGS, getPitConfigForTrack } from '../../data/customPitConfigs';
import { GlbTrackDefinition } from '../../data/glbTracks';
import {
  GlbLoadStatus,
  GraphicsQuality,
  loadAndPrepareGlbTrack,
  LoadedGlbTrack,
} from '../../utils/glbTrackLoader';
import {
  buildTeamGarageIndexMap,
  computePitLaneLayout,
  ComputedPitLayout,
  rotateGlbCurveToLongestStraight,
  sampleCustomPitPathAtOffset,
} from '../../utils/trackPitGeometry';
import {
  buildEdgeRibbonGeometry,
  buildSmoothEdgeSamples,
  createTrackEdgeBoundaryLookup,
  loadAllTrackEdges,
  splitIntoStrokes,
  TrackEdgeBoundaryLookup,
  TrackEdgesData,
} from '../../utils/trackEdgeGeometry';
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
  scType: SafetyCarType;
  scLapsRemaining: number;
  leaderLap: number;
  raceTimeSec: number;
  leaderFinished: boolean;
  sortedCars: RaceCarTelemetry[];
  lastEventMessage?: string | null;
  lastEventType?: RaceSimulationContext['lastEventType'];
  lastEventAtRaceSec?: number;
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
  followDriverId?: string | null;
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
  isEditorOpen?: boolean;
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
  if (biome === 'SUNSET') {
    // Tramonto (solo Weekend Singolo): cielo arancione, sole basso e caldo.
    return {
      bg: isWet ? 0x475569 : 0xea580c,
      fog: isWet ? 0.00085 : 0.0005,
      sunCol: isWet ? 0xe2e8f0 : 0xff8c42,
      sunInt: isWet ? 1.1 : 1.7,
      hemiSky: 0xfdba74,
      hemiGround: 0x451a03,
      hemiInt: 0.66,
      exposure: 1.12,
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

function createSparkGlowTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);
  const center = size * 0.5;
  const grad = ctx.createRadialGradient(center, center, 0, center, center, size * 0.46);
  grad.addColorStop(0.0, 'rgba(255, 252, 230, 1.0)');
  grad.addColorStop(0.28, 'rgba(255, 198, 92, 0.92)');
  grad.addColorStop(0.58, 'rgba(255, 170, 34, 0.48)');
  grad.addColorStop(1.0, 'rgba(255, 140, 16, 0.0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(center, center, size * 0.46, 0, Math.PI * 2);
  ctx.fill();
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

interface SafetyCarHandle {
  group: THREE.Group;
  wheels: THREE.Object3D[];
  leftAmberMat: THREE.MeshStandardMaterial;
  rightAmberMat: THREE.MeshStandardMaterial;
  centerWhiteMat: THREE.MeshStandardMaterial;
  dispose: () => void;
}

/**
 * Lightweight metallic silver Safety Car coupe/sedan (+Z forward) with flashing amber roof lightbar.
 */
function buildSafetyCar3D(scale = 1): SafetyCarHandle {
  const group = new THREE.Group();
  const geoms: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const tG = <T extends THREE.BufferGeometry>(g: T): T => {
    geoms.push(g);
    return g;
  };
  const tM = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };

  const silverBodyMat = tM(
    new THREE.MeshPhysicalMaterial({
      color: 0xd4d8de,
      metalness: 0.78,
      roughness: 0.22,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
    })
  );
  const darkGlassMat = tM(
    new THREE.MeshPhysicalMaterial({
      color: 0x0f172a,
      metalness: 0.85,
      roughness: 0.1,
      clearcoat: 1.0,
    })
  );
  const trimMat = tM(
    new THREE.MeshStandardMaterial({
      color: 0x18181b,
      metalness: 0.35,
      roughness: 0.55,
    })
  );
  const headlightMat = tM(
    new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      emissive: 0xe0f2fe,
      emissiveIntensity: 2.2,
      roughness: 0.2,
    })
  );
  const tailLightMat = tM(
    new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      emissive: 0xef4444,
      emissiveIntensity: 1.8,
      roughness: 0.2,
    })
  );
  const tireMat = tM(
    new THREE.MeshStandardMaterial({ color: 0x141417, roughness: 0.86, metalness: 0.08 })
  );
  const rimMat = tM(
    new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.22, metalness: 0.9 })
  );
  const leftAmberMat = tM(
    new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xf59e0b,
      emissiveIntensity: 3.6,
      roughness: 0.18,
    })
  );
  const rightAmberMat = tM(
    new THREE.MeshStandardMaterial({
      color: 0xf97316,
      emissive: 0xf97316,
      emissiveIntensity: 0.2,
      roughness: 0.18,
    })
  );
  const centerWhiteMat = tM(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xffffff,
      emissiveIntensity: 0.3,
      roughness: 0.15,
    })
  );

  // Lower body shell (+Z forward)
  const chassis = new THREE.Mesh(tG(new THREE.BoxGeometry(1.88, 0.56, 4.42)), silverBodyMat);
  chassis.position.set(0, 0.52, 0);
  chassis.castShadow = true;
  chassis.receiveShadow = true;
  group.add(chassis);

  // Sculpted front hood bevel
  const hood = new THREE.Mesh(tG(new THREE.BoxGeometry(1.76, 0.18, 1.45)), silverBodyMat);
  hood.position.set(0, 0.82, 1.28);
  hood.rotation.x = 0.09;
  group.add(hood);

  // Cabin greenhouse
  const cabin = new THREE.Mesh(tG(new THREE.BoxGeometry(1.58, 0.52, 2.0)), darkGlassMat);
  cabin.position.set(0, 1.02, -0.18);
  cabin.castShadow = true;
  group.add(cabin);

  // Silver roof cap
  const roof = new THREE.Mesh(tG(new THREE.BoxGeometry(1.5, 0.08, 1.55)), silverBodyMat);
  roof.position.set(0, 1.29, -0.2);
  group.add(roof);

  // Black front splitter & rear diffuser
  const splitter = new THREE.Mesh(tG(new THREE.BoxGeometry(1.9, 0.08, 0.45)), trimMat);
  splitter.position.set(0, 0.24, 2.12);
  group.add(splitter);

  const rearWing = new THREE.Mesh(tG(new THREE.BoxGeometry(1.72, 0.07, 0.26)), trimMat);
  rearWing.position.set(0, 0.96, -2.02);
  rearWing.rotation.x = 0.18;
  group.add(rearWing);

  // LED headlights (+Z front) & rear lightbar (-Z back)
  [-0.64, 0.64].forEach((x) => {
    const hl = new THREE.Mesh(tG(new THREE.BoxGeometry(0.42, 0.11, 0.08)), headlightMat);
    hl.position.set(x, 0.62, 2.22);
    group.add(hl);
  });
  const tailBar = new THREE.Mesh(tG(new THREE.BoxGeometry(1.62, 0.11, 0.08)), tailLightMat);
  tailBar.position.set(0, 0.66, -2.22);
  group.add(tailBar);

  // Roof Safety Lightbar (amber left/right + white center strobe)
  const barBase = new THREE.Mesh(tG(new THREE.BoxGeometry(1.24, 0.09, 0.28)), trimMat);
  barBase.position.set(0, 1.37, -0.1);
  group.add(barBase);

  const leftBeacon = new THREE.Mesh(tG(new THREE.BoxGeometry(0.42, 0.14, 0.22)), leftAmberMat);
  leftBeacon.position.set(-0.36, 1.44, -0.1);
  group.add(leftBeacon);

  const rightBeacon = new THREE.Mesh(tG(new THREE.BoxGeometry(0.42, 0.14, 0.22)), rightAmberMat);
  rightBeacon.position.set(0.36, 1.44, -0.1);
  group.add(rightBeacon);

  const centerBeacon = new THREE.Mesh(tG(new THREE.BoxGeometry(0.24, 0.13, 0.22)), centerWhiteMat);
  centerBeacon.position.set(0, 1.44, -0.1);
  group.add(centerBeacon);

  // 4 Wheels
  const wheelGeo = tG(new THREE.CylinderGeometry(0.33, 0.33, 0.26, 16));
  wheelGeo.rotateZ(Math.PI / 2);
  const rimGeo = tG(new THREE.CylinderGeometry(0.2, 0.2, 0.28, 12));
  rimGeo.rotateZ(Math.PI / 2);

  const wheels: THREE.Object3D[] = [];
  const wCoords: [number, number, number][] = [
    [-0.89, 0.33, 1.34],
    [0.89, 0.33, 1.34],
    [-0.89, 0.33, -1.32],
    [0.89, 0.33, -1.32],
  ];
  wCoords.forEach(([x, y, z]) => {
    const wg = new THREE.Group();
    wg.position.set(x, y, z);
    wg.add(new THREE.Mesh(wheelGeo, tireMat));
    wg.add(new THREE.Mesh(rimGeo, rimMat));
    group.add(wg);
    wheels.push(wg);
  });

  group.scale.setScalar(scale);

  return {
    group,
    wheels,
    leftAmberMat,
    rightAmberMat,
    centerWhiteMat,
    dispose() {
      geoms.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}

interface DynamicParticlePool {
  points: THREE.Points;
  spawn: (
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    lifeSec: number,
    r?: number,
    g?: number,
    b?: number
  ) => void;
  update: (dt: number, gravity: number, drag: number) => void;
  dispose: () => void;
}

function createDynamicParticlePool(
  capacity: number,
  texture: THREE.Texture,
  size: number,
  additive: boolean,
  opacity: number,
  useVertexColors: boolean,
  baseColorHex: number
): DynamicParticlePool {
  const positions = new Float32Array(capacity * 3);
  const colors = useVertexColors ? new Float32Array(capacity * 3) : null;
  const vx = new Float32Array(capacity);
  const vy = new Float32Array(capacity);
  const vz = new Float32Array(capacity);
  const life = new Float32Array(capacity);
  const maxLife = new Float32Array(capacity);

  for (let i = 0; i < capacity; i++) {
    positions[i * 3 + 1] = -9999;
    life[i] = 0;
    maxLife[i] = 1;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  if (colors) {
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }

  const mat = new THREE.PointsMaterial({
    map: texture,
    color: useVertexColors ? 0xffffff : baseColorHex,
    vertexColors: useVertexColors,
    size,
    transparent: true,
    opacity,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    sizeAttenuation: true,
  });

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;

  let cursor = 0;
  let hadLiveLastFrame = false;

  return {
    points,
    spawn(x, y, z, pvx, pvy, pvz, lifeSec, r = 1, g = 1, b = 1) {
      const i = cursor;
      cursor = (cursor + 1) % capacity;
      const idx = i * 3;
      positions[idx] = x;
      positions[idx + 1] = y;
      positions[idx + 2] = z;
      vx[i] = pvx;
      vy[i] = pvy;
      vz[i] = pvz;
      life[i] = lifeSec;
      maxLife[i] = Math.max(0.05, lifeSec);
      if (colors) {
        colors[idx] = r;
        colors[idx + 1] = g;
        colors[idx + 2] = b;
      }
    },
    update(dt, gravity, drag) {
      const damp = Math.exp(-drag * dt);
      let anyLive = false;
      for (let i = 0; i < capacity; i++) {
        if (life[i] <= 0) continue;
        life[i] -= dt;
        const idx = i * 3;
        if (life[i] <= 0) {
          positions[idx + 1] = -9999;
          continue;
        }
        anyLive = true;
        vx[i] *= damp;
        vz[i] *= damp;
        vy[i] += gravity * dt;
        positions[idx] += vx[i] * dt;
        positions[idx + 1] += vy[i] * dt;
        positions[idx + 2] += vz[i] * dt;
        if (colors) {
          const fade = Math.max(0.15, life[i] / maxLife[i]);
          colors[idx] *= 0.995;
          colors[idx + 1] = Math.max(0.25, colors[idx + 1] * (0.94 + fade * 0.05));
          colors[idx + 2] *= 0.88;
        }
      }
      if (anyLive || hadLiveLastFrame) {
        geo.getAttribute('position').needsUpdate = true;
        if (colors) {
          geo.getAttribute('color').needsUpdate = true;
        }
      }
      hadLiveLastFrame = anyLive;
    },
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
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
const _tanA = new THREE.Vector3();
const _tanB = new THREE.Vector3();
const _sideCurv = new THREE.Vector3();
const _tanBehind = new THREE.Vector3();
const _tanMid = new THREE.Vector3();
const _tanFar = new THREE.Vector3();
const _tanEntry = new THREE.Vector3();
const _actualVel = new THREE.Vector3();

const MAX_STEER_RAD = THREE.MathUtils.degToRad(25); // ±25°
const MAX_ROLL_RAD = THREE.MathUtils.degToRad(3.5);
const MAX_PITCH_BRAKE_RAD = THREE.MathUtils.degToRad(2.4);
const MAX_PITCH_ACCEL_RAD = THREE.MathUtils.degToRad(1.6);

interface CarDynamicRig {
  frontLeftPivot: THREE.Group;
  frontRightPivot: THREE.Group;
  bodyPivot: THREE.Group;
  steerAngle: number;
  pitch: number;
  roll: number;
  prevSpeedKmh: number;
  prevLateral: number;
}

function attachCarDynamicRig(handle: BuiltCarHandle): CarDynamicRig {
  const wheelSet = new Set<THREE.Object3D>(handle.wheels);

  // Move non-wheel chassis meshes into a center-of-gravity pivot so tires stay planted while body rolls/pitches
  const bodyPivot = new THREE.Group();
  bodyPivot.position.set(0, 0.30, 0);
  const bodyContent = new THREE.Group();
  bodyContent.position.set(0, -0.30, 0);
  bodyPivot.add(bodyContent);

  const nonWheelChildren = handle.group.children.filter((child) => !wheelSet.has(child));
  for (let i = 0; i < nonWheelChildren.length; i++) {
    bodyContent.add(nonWheelChildren[i]);
  }
  handle.group.add(bodyPivot);

  // Separate front wheels into dedicated Y-axis steering pivots (independent of X-axis wheel spin)
  const frontLeftPivot = new THREE.Group();
  const frontRightPivot = new THREE.Group();
  for (let i = 0; i < handle.wheels.length; i++) {
    const wheelObj = handle.wheels[i];
    if (wheelObj.position.z > 0) {
      const targetPivot = wheelObj.position.x >= 0 ? frontLeftPivot : frontRightPivot;
      targetPivot.position.copy(wheelObj.position);
      wheelObj.position.set(0, 0, 0);
      targetPivot.add(wheelObj);
      handle.group.add(targetPivot);
    }
  }

  return {
    frontLeftPivot,
    frontRightPivot,
    bodyPivot,
    steerAngle: 0,
    pitch: 0,
    roll: 0,
    prevSpeedKmh: 0,
    prevLateral: 0,
  };
}

function sampleSignedCurvature(
  curve: THREE.CatmullRomCurve3,
  rawU: number,
  deltaU = 0.012
): number {
  const u0 = ((rawU % 1) + 1) % 1;
  const u1 = ((rawU + deltaU) % 1 + 1) % 1;
  curve.getTangentAt(u0, _tanA);
  _tanA.y = 0;
  if (_tanA.lengthSq() < 1e-6) return 0;
  _tanA.normalize();
  curve.getTangentAt(u1, _tanB);
  _tanB.y = 0;
  if (_tanB.lengthSq() < 1e-6) return 0;
  _tanB.normalize();
  _sideCurv.crossVectors(_up, _tanA).normalize();
  // > 0 means track bends toward +side (LEFT in car local +Z forward), < 0 toward -side (RIGHT)
  return _tanB.dot(_sideCurv);
}

function getHorizontalTurnAngle(a: THREE.Vector3, b: THREE.Vector3): number {
  const ax = a.x;
  const az = a.z;
  const bx = b.x;
  const bz = b.z;
  const la = Math.hypot(ax, az);
  const lb = Math.hypot(bx, bz);
  if (la < 1e-5 || lb < 1e-5) return 0;
  const dot = THREE.MathUtils.clamp((ax * bx + az * bz) / (la * lb), -1, 1);
  return Math.acos(dot);
}

// Exact TV Broadcast 3/4 camera constants relative to followed car (forward = tangent, right = (-tangent.z, 0, tangent.x))
const P1_CAM_BACK = 5.0;
const P1_CAM_HEIGHT = 19.0;
const P1_CAM_LOOK_AHEAD = 1.5;

const P2_CAM_BACK = 5.0;
const P2_CAM_HEIGHT = 19.0;
const P2_CAM_LOOK_AHEAD = 1.5;

const P_CAM_RIGHT = 24.0;
const P_CAM_LOOK_Y = 0.4;

const MEDIA_CAM_BACK = 7.0;
const MEDIA_CAM_RIGHT = 33.0;
const MEDIA_CAM_HEIGHT = 26.5;
const MEDIA_CAM_LOOK_AHEAD = 1.5;
const MEDIA_CAM_LOOK_Y = 0.4;

function RaceCircuit3D({
  circuit,
  career,
  forecast,
  raceSpeed,
  carsRef,
  simCtxRef,
  cameraMode,
  activeFollowSlot = 1,
  followDriverId = null,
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
  isEditorOpen = false,
}: RaceCircuit3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const cameraModeRef = useRef<BroadcastCameraMode>(cameraMode);
  const activeFollowSlotRef = useRef<1 | 2>(activeFollowSlot);
  const followDriverIdRef = useRef<string | null>(followDriverId);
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
  const isEditorOpenRef = useRef<boolean>(isEditorOpen);
  const rebuildSavedEdgeLinesFnRef = useRef<(() => void) | null>(null);
  const resetStartLightsFnRef = useRef<(() => void) | null>(null);

  const biome: TrackBiome =
    circuit.mapTheme ?? (circuit.isNight ? 'NIGHT' : 'PARK');

  const envRefs = useRef<{
    scene: THREE.Scene;
    renderer: THREE.WebGLRenderer;
    asphaltMat: THREE.MeshStandardMaterial;
    dryTex: THREE.CanvasTexture;
    wetTex: THREE.CanvasTexture;
    rainSystem: THREE.LineSegments;
    spraySystem: THREE.Points;
    sunLight: THREE.DirectionalLight;
    hemiLight: THREE.HemisphereLight;
    isSoftwareGl: boolean;
  } | null>(null);

  // Assign dynamic telemetry/callback props directly to refs during render (zero extra useEffects on HUD ticks)
  cameraModeRef.current = cameraMode;
  activeFollowSlotRef.current = activeFollowSlot;
  followDriverIdRef.current = followDriverId;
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
    isEditorOpenRef.current = isEditorOpen;
    rebuildSavedEdgeLinesFnRef.current?.();
  }, [isEditorOpen]);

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
          : biome === 'SUNSET'
            ? new THREE.Vector3(-260, 55, 140)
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

    if (biome === 'PARK' || biome === 'SUNSET') {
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

    // Lightweight race-event particle pools (sparks, engine smoke, gravel/dust)
    const sparkGlowTex = trackDisp(createSparkGlowTexture());
    const sparksPool = createDynamicParticlePool(64, sparkGlowTex, 0.14, true, 0.95, false, 0xffaa22);
    const smokePool = createDynamicParticlePool(260, sprayTex, 2.8, false, 0.42, false, 0xd4d4d8);
    const dustPool = createDynamicParticlePool(220, sprayTex, 3.5, false, 0.5, false, 0xc2a87e);
    scene.add(sparksPool.points, smokePool.points, dustPool.points);

    const retiredTracksideMap = new Map<
      string,
      {
        pos: THREE.Vector3;
        quat: THREE.Quaternion;
        incidentType: 'CRASH' | 'MECHANICAL';
        retiredAtLeaderLap: number;
        dustBurstLeft: number;
        hidden: boolean;
      }
    >();
    const wasActiveRaceCarSet = new Set<string>();
    const lastCarTrackPosMap = new Map<string, { u: number; pos: THREE.Vector3; tan: THREE.Vector3 }>();

    // Build 20 Formula 3D Cars + Badges ONLY for P1 & P2
    const initialCars = carsRef.current;
    const carHandles = new Map<string, BuiltCarHandle>();
    const carRigs = new Map<string, CarDynamicRig>();
    const carBadges = new Map<string, PositionBadgeHandle>();
    const carCompounds = new Map<string, TireCompound>();
    const gridSlotMap = new Map<string, number>();
    const overtakeLaneMap = new Map<
      string,
      { overtakeSide: -1 | 0 | 1; overtakeLockTimer: number; overtakingTargetId: string | null }
    >();
    const pitMotionMap = new Map<
      string,
      {
        phase: 'ENTERING' | 'STOPPED' | 'EXITING';
        startProg: number;
        startCenterPt: THREE.Vector3;
        lateral: number;
        exitSimSec: number;
        queueBackMeters: number;
        customS: number;
      }
    >();
    const prevCarPosMap = new Map<string, THREE.Vector3>();
    const smoothedLateralVelMap = new Map<string, number>();
    const pitLimiterActiveSet = new Set<string>();
    const initializedQuatSet = new Set<string>();
    const initializedHeightSet = new Set<string>();
    const teamGarageMap = buildTeamGarageIndexMap(initialCars);

    initialCars.forEach((c, idx) => {
      gridSlotMap.set(c.driverId, idx);
      const handle = buildFormulaCar(c.livery, c.teamShortCode, c.compound, maxAniso, CAR_SCALE);
      const rig = attachCarDynamicRig(handle);
      // Prevent any car mesh from popping/disappearing near viewport edges
      handle.group.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) obj.frustumCulled = false;
      });
      scene.add(handle.group);
      carHandles.set(c.driverId, handle);
      carRigs.set(c.driverId, rig);
      carCompounds.set(c.driverId, c.compound);

      if (c.isPlayer) {
        const badge = createPlayerBadge();
        badge.update(c.position, c.playerSlot, c.inPitLane);
        scene.add(badge.sprite);
        carBadges.set(c.driverId, badge);
      }
    });

    // Measure real 3D car dimensions via THREE.Box3 (world units at current scale)
    let carLength = 4.6 * CAR_SCALE;
    let carWidth = 1.9 * CAR_SCALE;
    let carFrontTipLocal = 2.74 * CAR_SCALE;
    const sampleCarHandle = initialCars[0] ? carHandles.get(initialCars[0].driverId) : undefined;
    if (sampleCarHandle) {
      const carBox = new THREE.Box3();
      const carSize = new THREE.Vector3();
      sampleCarHandle.group.updateMatrixWorld(true);
      carBox.setFromObject(sampleCarHandle.group);
      carBox.getSize(carSize);
      carLength = Math.max(0.5, carSize.z);
      carWidth = Math.max(0.3, carSize.x);
      carFrontTipLocal = Math.max(0.3, carBox.max.z);
    }
    const baseCarLength = carLength / CAR_SCALE;
    const baseCarWidth = carWidth / CAR_SCALE;
    const GLB_CAR_SCALE = 0.68;
    let currentCarMeshScale = 1.0;
    let carFrontTip = carFrontTipLocal;

    const scHandle = buildSafetyCar3D(CAR_SCALE * 1.12);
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
    // Native .glb pit lane geometry detected via transverse comb scan along the main straight
    let gridGroup: THREE.Group | null = null;
    const gridDisposables: Array<{ dispose: () => void }> = [];
    let savedEdgeLinesGroup: THREE.Group | null = null;
    const savedEdgeLinesDisposables: Array<{ dispose: () => void }> = [];
    let edgeBoundaryLookup: TrackEdgeBoundaryLookup | null = null;
    let pitStraightOrigin = new THREE.Vector3(0, 0, 0);
    let pitStraightTan = new THREE.Vector3(0, 0, 1);
    let pitStraightRight = new THREE.Vector3(-1, 0, 0);
    let pitStraightMidY = 0;
    let pitStraightSlopePerUnit = 0;
    let pitSide: 1 | -1 = -1;
    let pitInwardSign: 1 | -1 = 1;
    let pitLateralDist = 7.5;
    let pitWidth = 5.0;
    let pitTransitLatDist = 7.5;
    let pitStallLatDist = 7.5;
    let pitEntryU = 0.94;
    let pitExitU = 0.06;
    let pitAlongMin = -22;
    let pitAlongMax = 22;
    let pitAsphaltTargets: THREE.Object3D[] = [];
    let customPitLayout: ComputedPitLayout | null = null;
    interface CustomDrawnPitLane {
      curve: THREE.CatmullRomCurve3;
      yellowStartT: number;
      yellowEndT: number;
      stallTs: number[];
      length: number;
    }
    let customDrawnPit: CustomDrawnPitLane | null = null;
    let pitFastLaneSign: 1 | -1 = -1;
    let prevFollowedInPit = false;
    let pitExitBlendRemaining = 0;
    const loadCustomDrawnPit = (trackKey: string): CustomDrawnPitLane | null => {
      try {
        let arr: unknown = null;
        try {
          const raw = window.localStorage.getItem('apex_custom_pit_points');
          if (raw) {
            const parsed = JSON.parse(raw) as Record<string, unknown>;
            const localVal = parsed[trackKey];
            if (Array.isArray(localVal) && localVal.length >= 2) {
              arr = localVal;
            }
          }
        } catch {
          arr = null;
        }
        // Permanent built-in calibrated pit lanes for all 15 circuits (works on new devices/APKs with empty localStorage)
        if (!arr) {
          const builtIn =
            DEFAULT_TRACK_PIT_CONFIGS[trackKey as keyof typeof DEFAULT_TRACK_PIT_CONFIGS]
              ?.customPitPoints;
          if (Array.isArray(builtIn) && builtIn.length >= 2) {
            arr = builtIn;
          }
        }
        if (!Array.isArray(arr) || arr.length < 2) return null;
        const isVec3 = (p: unknown): p is [number, number, number] =>
          Array.isArray(p) &&
          p.length === 3 &&
          typeof p[0] === 'number' &&
          typeof p[1] === 'number' &&
          typeof p[2] === 'number' &&
          Number.isFinite(p[0]) &&
          Number.isFinite(p[1]) &&
          Number.isFinite(p[2]);
        const entryVecs: THREE.Vector3[] = [];
        const pitVecs: THREE.Vector3[] = [];
        const exitVecs: THREE.Vector3[] = [];
        for (let i = 0; i < arr.length; i++) {
          const item = arr[i] as Record<string, unknown> | unknown[];
          if (
            item &&
            !Array.isArray(item) &&
            isVec3(item.pos) &&
            (item.phase === 'entry' || item.phase === 'pit' || item.phase === 'exit')
          ) {
            const v = new THREE.Vector3(item.pos[0], item.pos[1] + 0.34, item.pos[2]);
            if (item.phase === 'entry') entryVecs.push(v);
            else if (item.phase === 'pit') pitVecs.push(v);
            else exitVecs.push(v);
          } else if (isVec3(item)) {
            const v = new THREE.Vector3(item[0], item[1] + 0.34, item[2]);
            if (i === 0) entryVecs.push(v);
            else if (arr.length >= 4 && i === arr.length - 1) exitVecs.push(v);
            else pitVecs.push(v);
          }
        }
        const pts: THREE.Vector3[] = [...entryVecs, ...pitVecs, ...exitVecs];
        if (pts.length < 2) return null;
        const drawnCurve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.4);
        drawnCurve.arcLengthDivisions = Math.max(1200, pts.length * 160);
        drawnCurve.updateArcLengths();
        const findNearestT = (target: THREE.Vector3): number => {
          let bestT = 0;
          let bestDistSq = Infinity;
          const probe = new THREE.Vector3();
          for (let i = 0; i <= 320; i++) {
            const t = i / 320;
            drawnCurve.getPointAt(t, probe);
            const dSq = probe.distanceToSquared(target);
            if (dSq < bestDistSq) {
              bestDistSq = dSq;
              bestT = t;
            }
          }
          return bestT;
        };
        let yellowStartT = 0;
        let yellowEndT = 1;
        if (pitVecs.length >= 2) {
          yellowStartT = findNearestT(pts[entryVecs.length]);
          yellowEndT = findNearestT(pts[entryVecs.length + pitVecs.length - 1]);
          if (yellowEndT < yellowStartT) {
            const tmp = yellowStartT;
            yellowStartT = yellowEndT;
            yellowEndT = tmp;
          }
        } else if (pitVecs.length === 1) {
          const singleT = findNearestT(pts[entryVecs.length]);
          yellowStartT = singleT;
          yellowEndT = singleT;
        } else if (entryVecs.length > 0 && exitVecs.length > 0) {
          const midT =
            (findNearestT(pts[entryVecs.length - 1]) + findNearestT(pts[entryVecs.length])) * 0.5;
          yellowStartT = midT;
          yellowEndT = midT;
        }
        const stallTs: number[] = [];
        for (let i = 0; i < 10; i++) {
          stallTs.push(
            pitVecs.length >= 2 ? THREE.MathUtils.lerp(yellowStartT, yellowEndT, i / 9) : yellowStartT
          );
        }
        return {
          curve: drawnCurve,
          yellowStartT,
          yellowEndT,
          stallTs,
          length: Math.max(1, drawnCurve.getLength()),
        };
      } catch {
        return null;
      }
    };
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

    const disposeGridGroup = () => {
      if (gridGroup) {
        scene.remove(gridGroup);
        gridGroup = null;
      }
      while (gridDisposables.length > 0) {
        gridDisposables.pop()?.dispose();
      }
    };

    const disposeSavedEdgeLinesGroup = () => {
      if (savedEdgeLinesGroup) {
        scene.remove(savedEdgeLinesGroup);
        savedEdgeLinesGroup = null;
      }
      while (savedEdgeLinesDisposables.length > 0) {
        savedEdgeLinesDisposables.pop()?.dispose();
      }
    };

    interface TrackEdgeSliceData {
      stations: number;
      stationStepM: number;
      cPos: THREE.Vector3[];
      cLeftX: Float32Array;
      cLeftZ: Float32Array;
      leftPts: (THREE.Vector3 | null)[];
      rightPts: (THREE.Vector3 | null)[];
      leftLats: Float32Array;
      rightLats: Float32Array;
      sampleAtU: (u: number) => {
        left: THREE.Vector3 | null;
        right: THREE.Vector3 | null;
      };
    }

    let currentSavedEdges: TrackEdgesData | undefined;
    let currentEdgeSlices: TrackEdgeSliceData | null = null;

    const buildTrackEdgeSlices = (
      edges: TrackEdgesData | undefined,
      targetCurve: THREE.CatmullRomCurve3,
      fallbackHalfW: number
    ): TrackEdgeSliceData | null => {
      const leftRaw = edges?.leftEdgePoints;
      const rightRaw = edges?.rightEdgePoints;
      if (!leftRaw || leftRaw.length < 2 || !rightRaw || rightRaw.length < 2) {
        return null;
      }

      const leftClosed = Boolean(edges.leftEdgeClosed);
      const rightClosed = Boolean(edges.rightEdgeClosed);
      const leftStrokes = (leftClosed ? [leftRaw] : splitIntoStrokes(leftRaw, edges.leftStrokeLengths))
        .filter((st) => st.length >= 2)
        .map((st) => buildSmoothEdgeSamples(st, leftClosed, undefined, 1.5, 0));
      const rightStrokes = (rightClosed ? [rightRaw] : splitIntoStrokes(rightRaw, edges.rightStrokeLengths))
        .filter((st) => st.length >= 2)
        .map((st) => buildSmoothEdgeSamples(st, rightClosed, undefined, 1.5, 0));
      if (leftStrokes.length === 0 || rightStrokes.length === 0) {
        return null;
      }

      const totalLen = Math.max(100, targetCurve.getLength());
      const STATIONS = Math.max(900, Math.min(3600, Math.round(totalLen / 1.8)));
      const stationStepM = totalLen / STATIONS;
      const cPos: THREE.Vector3[] = new Array(STATIONS);
      const cFwdX = new Float32Array(STATIONS);
      const cFwdZ = new Float32Array(STATIONS);
      const cLeftX = new Float32Array(STATIONS);
      const cLeftZ = new Float32Array(STATIONS);

      for (let i = 0; i < STATIONS; i++) {
        const u = i / STATIONS;
        const p = targetCurve.getPointAt(u);
        const t = targetCurve.getTangentAt(u);
        const lenXZ = Math.hypot(t.x, t.z) || 1;
        const fx = t.x / lenXZ;
        const fz = t.z / lenXZ;
        cPos[i] = p;
        cFwdX[i] = fx;
        cFwdZ[i] = fz;
        cLeftX[i] = fz;
        cLeftZ[i] = -fx;
      }

      const maxSearchDist = Math.max(24, fallbackHalfW * 3.0);
      const maxSearchSq = maxSearchDist * maxSearchDist;
      const maxGapStations = Math.max(4, Math.round(50 / Math.max(0.5, stationStepM)));

      const findNearestStation = (p: THREE.Vector3, hint: number): number => {
        if (hint >= 0) {
          let bestI = hint;
          let bestDSq = Infinity;
          for (let d = -30; d <= 30; d++) {
            const idx = ((hint + d) % STATIONS + STATIONS) % STATIONS;
            const dx = p.x - cPos[idx].x;
            const dz = p.z - cPos[idx].z;
            const dSq = dx * dx + dz * dz;
            if (dSq < bestDSq) {
              bestDSq = dSq;
              bestI = idx;
            }
          }
          if (bestDSq <= maxSearchSq * 1.5) return bestI;
        }
        let bestI = 0;
        let bestDSq = Infinity;
        for (let i = 0; i < STATIONS; i++) {
          const dx = p.x - cPos[i].x;
          const dz = p.z - cPos[i].z;
          const dSq = dx * dx + dz * dz;
          if (dSq < bestDSq) {
            bestDSq = dSq;
            bestI = i;
          }
        }
        return bestI;
      };

      const matchChannel = (
        strokes: THREE.Vector3[][],
        expectedSign: 1 | -1
      ): { pts: (THREE.Vector3 | null)[]; lats: Float32Array } => {
        const pts: (THREE.Vector3 | null)[] = new Array(STATIONS).fill(null);
        const lats = new Float32Array(STATIONS);
        const hitQuality = new Uint8Array(STATIONS);

        for (const stroke of strokes) {
          if (stroke.length < 2) continue;
          const nearest = new Int32Array(stroke.length);
          let hint = -1;
          for (let k = 0; k < stroke.length; k++) {
            hint = findNearestStation(stroke[k], hint);
            nearest[k] = hint;
          }

          for (let k = 0; k < stroke.length - 1; k++) {
            const A = stroke[k];
            const B = stroke[k + 1];
            const iA = nearest[k];
            const iB = nearest[k + 1];
            let delta = iB - iA;
            if (delta > STATIONS * 0.5) delta -= STATIONS;
            if (delta < -STATIONS * 0.5) delta += STATIONS;

            const candidateIndices: number[] = [];
            if (Math.abs(delta) <= 80) {
              const startD = Math.min(0, delta) - 10;
              const endD = Math.max(0, delta) + 10;
              for (let d = startD; d <= endD; d++) {
                candidateIndices.push(((iA + d) % STATIONS + STATIONS) % STATIONS);
              }
            } else {
              for (let d = -12; d <= 12; d++) {
                candidateIndices.push(((iA + d) % STATIONS + STATIONS) % STATIONS);
                candidateIndices.push(((iB + d) % STATIONS + STATIONS) % STATIONS);
              }
            }

            for (let ci = 0; ci < candidateIndices.length; ci++) {
              const i = candidateIndices[ci];
              const zA = (A.x - cPos[i].x) * cFwdX[i] + (A.z - cPos[i].z) * cFwdZ[i];
              const zB = (B.x - cPos[i].x) * cFwdX[i] + (B.z - cPos[i].z) * cFwdZ[i];
              if ((zA <= 0 && zB >= 0) || (zA >= 0 && zB <= 0)) {
                const denom = zA - zB;
                const t = Math.abs(denom) > 1e-6 ? THREE.MathUtils.clamp(zA / denom, 0, 1) : 0.5;
                const px = A.x + (B.x - A.x) * t;
                const py = A.y + (B.y - A.y) * t;
                const pz = A.z + (B.z - A.z) * t;
                const lat = (px - cPos[i].x) * cLeftX[i] + (pz - cPos[i].z) * cLeftZ[i];
                if (Math.abs(lat) > maxSearchDist) continue;
                const isPreferred = lat * expectedSign > 0.2;
                const isFallback = !isPreferred && lat * expectedSign > -2.5;
                if (!isPreferred && !isFallback) continue;
                const q = isPreferred ? 2 : 1;
                if (
                  hitQuality[i] === 0 ||
                  q > hitQuality[i] ||
                  (q === hitQuality[i] && Math.abs(lat) < Math.abs(lats[i]))
                ) {
                  hitQuality[i] = q;
                  lats[i] = lat;
                  pts[i] = new THREE.Vector3(px, py, pz);
                }
              }
            }
          }
        }

        // Smoothly bridge short gaps (e.g., pit lane openings or tiny stroke splits <= 50m) along curve coordinates
        let firstValid = -1;
        for (let i = 0; i < STATIONS; i++) {
          if (hitQuality[i] > 0) {
            firstValid = i;
            break;
          }
        }
        if (firstValid >= 0) {
          let prevValid = firstValid;
          for (let step = 1; step <= STATIONS; step++) {
            const idx = (firstValid + step) % STATIONS;
            if (hitQuality[idx] > 0) {
              const gapSteps = ((idx - prevValid) % STATIONS + STATIONS) % STATIONS;
              if (gapSteps > 1 && gapSteps <= maxGapStations + 1) {
                const pStart = pts[prevValid]!;
                const pEnd = pts[idx]!;
                const latStart = lats[prevValid];
                const latEnd = lats[idx];
                for (let g = 1; g < gapSteps; g++) {
                  const j = (prevValid + g) % STATIONS;
                  const a = g / gapSteps;
                  const lat = THREE.MathUtils.lerp(latStart, latEnd, a);
                  const y = THREE.MathUtils.lerp(pStart.y, pEnd.y, a);
                  lats[j] = lat;
                  pts[j] = new THREE.Vector3(
                    cPos[j].x + cLeftX[j] * lat,
                    y,
                    cPos[j].z + cLeftZ[j] * lat
                  );
                }
              }
              prevValid = idx;
            }
          }
        }

        return { pts, lats };
      };

      const leftMatch = matchChannel(leftStrokes, 1);
      const rightMatch = matchChannel(rightStrokes, -1);

      return {
        stations: STATIONS,
        stationStepM,
        cPos,
        cLeftX,
        cLeftZ,
        leftPts: leftMatch.pts,
        rightPts: rightMatch.pts,
        leftLats: leftMatch.lats,
        rightLats: rightMatch.lats,
        sampleAtU: (u: number) => {
          const nu = ((u % 1) + 1) % 1;
          const f = nu * STATIONS;
          const i0 = Math.floor(f) % STATIONS;
          const i1 = (i0 + 1) % STATIONS;
          const a = f - Math.floor(f);
          const lp0 = leftMatch.pts[i0];
          const lp1 = leftMatch.pts[i1];
          const rp0 = rightMatch.pts[i0];
          const rp1 = rightMatch.pts[i1];
          const left = lp0 && lp1 ? lp0.clone().lerp(lp1, a) : (lp0 ?? lp1)?.clone() ?? null;
          const right = rp0 && rp1 ? rp0.clone().lerp(rp1, a) : (rp0 ?? rp1)?.clone() ?? null;
          return { left, right };
        },
      };
    };

    const rebuildSavedEdgeLines = (
      edges: TrackEdgesData | undefined,
      _glb: LoadedGlbTrack | null,
      editorOpen = isEditorOpenRef.current,
      precomputedSlices: TrackEdgeSliceData | null = currentEdgeSlices
    ) => {
      disposeSavedEdgeLinesGroup();
      const leftPts = edges?.leftEdgePoints;
      const rightPts = edges?.rightEdgePoints;
      const curbPts = edges?.curbLimitPoints;
      const hasLeft = Boolean(leftPts && leftPts.length >= 2);
      const hasRight = Boolean(rightPts && rightPts.length >= 2);
      const hasCurb = Boolean(curbPts && curbPts.length >= 2);
      if (!hasLeft && !hasRight && !(editorOpen && hasCurb)) return;

      const group = new THREE.Group();
      group.name = 'saved_track_edge_lines';

      if (editorOpen) {
        // High-contrast bright red strokes while editing boundaries on light asphalt
        const redMat = new THREE.MeshStandardMaterial({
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
        const curbGoldMat = new THREE.MeshStandardMaterial({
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
        savedEdgeLinesDisposables.push(redMat, curbGoldMat);

        const addEditorRibbon = (
          pts: NonNullable<TrackEdgesData['leftEdgePoints']>,
          strokeLengths: number[] | undefined,
          closed: boolean,
          mat: THREE.MeshStandardMaterial,
          renderOrder: number
        ) => {
          const strokes = closed ? [pts] : splitIntoStrokes(pts, strokeLengths);
          for (const st of strokes) {
            if (st.length < 2) continue;
            const samples = buildSmoothEdgeSamples(st, closed, undefined, 1.5, 0.02);
            const geo = buildEdgeRibbonGeometry(samples, closed, 0.34);
            if (!geo) continue;
            savedEdgeLinesDisposables.push(geo);
            const mesh = new THREE.Mesh(geo, mat);
            mesh.renderOrder = renderOrder;
            group.add(mesh);
          }
        };

        if (hasLeft && leftPts) {
          addEditorRibbon(leftPts, edges?.leftStrokeLengths, Boolean(edges?.leftEdgeClosed), redMat, 4);
        }
        if (hasRight && rightPts) {
          addEditorRibbon(rightPts, edges?.rightStrokeLengths, Boolean(edges?.rightEdgeClosed), redMat, 4);
        }
        if (hasCurb && curbPts) {
          addEditorRibbon(curbPts, edges?.curbStrokeLengths, false, curbGoldMat, 5);
        }
      } else {
        const sliceData =
          hasLeft && hasRight
            ? precomputedSlices ?? buildTrackEdgeSlices(edges, activeCurve, trackHalfWidth)
            : null;

        // 1. Clean uniform asphalt cover (#2c2f36, roughness 0.90) strictly between Bordo Sinistro & Bordo Destro (+0.008m)
        if (sliceData) {
          const STATIONS = sliceData.stations;
          const validSlice = new Uint8Array(STATIONS);
          for (let i = 0; i < STATIONS; i++) {
            const lp = sliceData.leftPts[i];
            const rp = sliceData.rightPts[i];
            if (lp && rp && sliceData.leftLats[i] > sliceData.rightLats[i] + 1.5) {
              validSlice[i] = 1;
            }
          }

          const runs: number[][] = [];
          let firstInvalid = -1;
          for (let i = 0; i < STATIONS; i++) {
            if (!validSlice[i]) {
              firstInvalid = i;
              break;
            }
          }
          if (firstInvalid === -1) {
            const closedRun: number[] = new Array(STATIONS + 1);
            for (let i = 0; i < STATIONS; i++) closedRun[i] = i;
            closedRun[STATIONS] = 0;
            runs.push(closedRun);
          } else {
            let cur: number[] = [];
            for (let step = 0; step < STATIONS; step++) {
              const idx = (firstInvalid + 1 + step) % STATIONS;
              if (validSlice[idx]) {
                cur.push(idx);
              } else if (cur.length > 0) {
                if (cur.length >= 2) runs.push(cur);
                cur = [];
              }
            }
            if (cur.length >= 2) runs.push(cur);
          }

          if (runs.length > 0) {
            const cleanAsphaltMat = new THREE.MeshStandardMaterial({
              color: 0x2c2f36,
              roughness: 0.9,
              metalness: 0.04,
              side: THREE.DoubleSide,
              polygonOffset: true,
              polygonOffsetFactor: -1,
              polygonOffsetUnits: -1,
            });
            savedEdgeLinesDisposables.push(cleanAsphaltMat);

            const COLS = 5; // 5 transverse samples (0, 0.25, 0.5, 0.75, 1.0) to hug road crown/camber cleanly
            for (const run of runs) {
              const rows = run.length;
              const positions = new Float32Array(rows * COLS * 3);
              const uvs = new Float32Array(rows * COLS * 2);
              const indices: number[] = [];

              for (let r = 0; r < rows; r++) {
                const idx = run[r];
                const rp = sliceData.rightPts[idx]!;
                const lp = sliceData.leftPts[idx]!;
                for (let c = 0; c < COLS; c++) {
                  const s = c / (COLS - 1);
                  const vx = THREE.MathUtils.lerp(rp.x, lp.x, s);
                  const vz = THREE.MathUtils.lerp(rp.z, lp.z, s);
                  const lerpY = THREE.MathUtils.lerp(rp.y, lp.y, s);
                  let vy = lerpY + 0.008;
                  if (_glb && c > 0 && c < COLS - 1) {
                    const sampled = _glb.sampleGroundYNear(vx, lerpY, vz, lerpY);
                    const clampedY = THREE.MathUtils.clamp(sampled, lerpY - 0.15, lerpY + 0.35);
                    vy = Math.max(lerpY, clampedY) + 0.008;
                  }
                  const pBase = (r * COLS + c) * 3;
                  positions[pBase] = vx;
                  positions[pBase + 1] = vy;
                  positions[pBase + 2] = vz;

                  const uvBase = (r * COLS + c) * 2;
                  uvs[uvBase] = s;
                  uvs[uvBase + 1] = r * 0.25;
                }
              }

              for (let r = 0; r < rows - 1; r++) {
                for (let c = 0; c < COLS - 1; c++) {
                  const a = r * COLS + c;
                  const b = a + 1;
                  const cIdx = (r + 1) * COLS + c;
                  const d = cIdx + 1;
                  indices.push(a, cIdx, b, b, cIdx, d);
                }
              }

              const asphaltGeo = new THREE.BufferGeometry();
              asphaltGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
              asphaltGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
              asphaltGeo.setIndex(indices);
              asphaltGeo.computeVertexNormals();
              savedEdgeLinesDisposables.push(asphaltGeo);

              const asphaltMesh = new THREE.Mesh(asphaltGeo, cleanAsphaltMat);
              asphaltMesh.castShadow = false;
              asphaltMesh.receiveShadow = true;
              asphaltMesh.renderOrder = 1;
              group.add(asphaltMesh);
            }
          }

          // 2. F1 Start/Finish Line at trackProgress = 0 (0.45m solid white line + 3 alternating B/W checkered rows at +0.017m)
          const sf = sliceData.sampleAtU(0);
          if (sf.left && sf.right) {
            const sfRight = sf.right;
            const sfLeft = sf.left;
            const sfWidth = Math.hypot(sfLeft.x - sfRight.x, sfLeft.z - sfRight.z);
            if (sfWidth >= 3.0) {
              const rx = (sfLeft.x - sfRight.x) / sfWidth;
              const rz = (sfLeft.z - sfRight.z) / sfWidth;
              const fx = -rz;
              const fz = rx;

              const numCols = Math.max(10, Math.round(sfWidth / 0.65));
              const sqSize = sfWidth / numCols;
              const numRows = 3;
              const whiteLineDepth = 0.45;

              const colX = new Float32Array(numCols + 1);
              const colZ = new Float32Array(numCols + 1);
              const colY = new Float32Array(numCols + 1);
              for (let c = 0; c <= numCols; c++) {
                const s = c / numCols;
                const x = THREE.MathUtils.lerp(sfRight.x, sfLeft.x, s);
                const z = THREE.MathUtils.lerp(sfRight.z, sfLeft.z, s);
                const lerpY = THREE.MathUtils.lerp(sfRight.y, sfLeft.y, s);
                let baseY = lerpY;
                if (_glb) {
                  const sampled = _glb.sampleGroundYNear(x, lerpY, z, lerpY);
                  baseY = Math.max(lerpY, THREE.MathUtils.clamp(sampled, lerpY - 0.15, lerpY + 0.35));
                }
                colX[c] = x;
                colZ[c] = z;
                colY[c] = baseY + 0.017;
              }

              const whitePos: number[] = [];
              const whiteIdx: number[] = [];
              const blackPos: number[] = [];
              const blackIdx: number[] = [];

              const pushQuad = (
                posArr: number[],
                idxArr: number[],
                c0: number,
                c1: number,
                z0: number,
                z1: number
              ) => {
                const base = posArr.length / 3;
                posArr.push(
                  colX[c0] + fx * z0, colY[c0], colZ[c0] + fz * z0,
                  colX[c1] + fx * z0, colY[c1], colZ[c1] + fz * z0,
                  colX[c0] + fx * z1, colY[c0], colZ[c0] + fz * z1,
                  colX[c1] + fx * z1, colY[c1], colZ[c1] + fz * z1
                );
                idxArr.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
              };

              // Continuous 0.45m white timing/finish line right at trackProgress = 0
              for (let c = 0; c < numCols; c++) {
                pushQuad(whitePos, whiteIdx, c, c + 1, 0, whiteLineDepth);
              }
              // 3 alternating black & white checkered rows immediately adjacent behind the finish line
              for (let r = 0; r < numRows; r++) {
                const z0 = -(r + 1) * sqSize;
                const z1 = -r * sqSize;
                for (let c = 0; c < numCols; c++) {
                  if ((r + c) % 2 === 0) {
                    pushQuad(whitePos, whiteIdx, c, c + 1, z0, z1);
                  } else {
                    pushQuad(blackPos, blackIdx, c, c + 1, z0, z1);
                  }
                }
              }

              if (whitePos.length > 0) {
                const sfWhiteMat = new THREE.MeshStandardMaterial({
                  color: 0xf8fafc,
                  roughness: 0.55,
                  metalness: 0.04,
                  side: THREE.DoubleSide,
                  polygonOffset: true,
                  polygonOffsetFactor: -3,
                  polygonOffsetUnits: -3,
                });
                const sfWhiteGeo = new THREE.BufferGeometry();
                sfWhiteGeo.setAttribute('position', new THREE.Float32BufferAttribute(whitePos, 3));
                sfWhiteGeo.setIndex(whiteIdx);
                sfWhiteGeo.computeVertexNormals();
                savedEdgeLinesDisposables.push(sfWhiteMat, sfWhiteGeo);
                const sfWhiteMesh = new THREE.Mesh(sfWhiteGeo, sfWhiteMat);
                sfWhiteMesh.castShadow = false;
                sfWhiteMesh.receiveShadow = true;
                sfWhiteMesh.renderOrder = 4;
                group.add(sfWhiteMesh);
              }

              if (blackPos.length > 0) {
                const sfBlackMat = new THREE.MeshStandardMaterial({
                  color: 0x111318,
                  roughness: 0.72,
                  metalness: 0.04,
                  side: THREE.DoubleSide,
                  polygonOffset: true,
                  polygonOffsetFactor: -3,
                  polygonOffsetUnits: -3,
                });
                const sfBlackGeo = new THREE.BufferGeometry();
                sfBlackGeo.setAttribute('position', new THREE.Float32BufferAttribute(blackPos, 3));
                sfBlackGeo.setIndex(blackIdx);
                sfBlackGeo.computeVertexNormals();
                savedEdgeLinesDisposables.push(sfBlackMat, sfBlackGeo);
                const sfBlackMesh = new THREE.Mesh(sfBlackGeo, sfBlackMat);
                sfBlackMesh.castShadow = false;
                sfBlackMesh.receiveShadow = true;
                sfBlackMesh.renderOrder = 4;
                group.add(sfBlackMesh);
              }
            }
          }
        }

        // 3. Race mode: thin white lines (#e6e8ec, 0.18m) inset 0.04m (4 cm) toward track interior at +0.016m
        const lineMat = new THREE.MeshStandardMaterial({
          color: 0xe6e8ec,
          roughness: 0.85,
          metalness: 0.05,
          side: THREE.DoubleSide,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        });
        savedEdgeLinesDisposables.push(lineMat);

        const CENTER_SAMPLES = 720;
        const centerX = new Float32Array(CENTER_SAMPLES);
        const centerZ = new Float32Array(CENTER_SAMPLES);
        const centerProbe = new THREE.Vector3();
        for (let k = 0; k < CENTER_SAMPLES; k++) {
          activeCurve.getPointAt(k / CENTER_SAMPLES, centerProbe);
          centerX[k] = centerProbe.x;
          centerZ[k] = centerProbe.z;
        }

        const WHITE_LINE_INSET_M = 0.04;
        const addInsetWhiteRibbon = (
          pts: NonNullable<TrackEdgesData['leftEdgePoints']>,
          strokeLengths: number[] | undefined,
          closed: boolean
        ) => {
          const strokes = closed ? [pts] : splitIntoStrokes(pts, strokeLengths);
          for (const st of strokes) {
            if (st.length < 2) continue;
            const rawSamples = buildSmoothEdgeSamples(st, closed, undefined, 1.5, 0.016);
            const n = rawSamples.length;
            if (n < 2) continue;

            const insetSamples: THREE.Vector3[] = new Array(n);
            for (let i = 0; i < n; i++) {
              const p = rawSamples[i];
              const prev = i > 0 ? rawSamples[i - 1] : closed ? rawSamples[n - 2] : rawSamples[0];
              const next = i < n - 1 ? rawSamples[i + 1] : closed ? rawSamples[1] : rawSamples[n - 1];
              let tx = next.x - prev.x;
              let tz = next.z - prev.z;
              const tLen = Math.hypot(tx, tz) || 1;
              tx /= tLen;
              tz /= tLen;
              let nx = -tz;
              let nz = tx;

              let bestIdx = 0;
              let bestDistSq = Infinity;
              for (let k = 0; k < CENTER_SAMPLES; k++) {
                const dx = p.x - centerX[k];
                const dz = p.z - centerZ[k];
                const dSq = dx * dx + dz * dz;
                if (dSq < bestDistSq) {
                  bestDistSq = dSq;
                  bestIdx = k;
                }
              }
              const toCenterX = centerX[bestIdx] - p.x;
              const toCenterZ = centerZ[bestIdx] - p.z;
              if (nx * toCenterX + nz * toCenterZ < 0) {
                nx = -nx;
                nz = -nz;
              }

              const ix = p.x + nx * WHITE_LINE_INSET_M;
              const iz = p.z + nz * WHITE_LINE_INSET_M;
              const iy = p.y;
              insetSamples[i] = new THREE.Vector3(ix, iy, iz);
            }

            const geo = buildEdgeRibbonGeometry(insetSamples, closed, 0.18);
            if (!geo) continue;
            savedEdgeLinesDisposables.push(geo);
            const mesh = new THREE.Mesh(geo, lineMat);
            mesh.receiveShadow = true;
            mesh.renderOrder = 3;
            group.add(mesh);
          }
        };

        if (hasLeft && leftPts) {
          addInsetWhiteRibbon(leftPts, edges?.leftStrokeLengths, Boolean(edges?.leftEdgeClosed));
        }
        if (hasRight && rightPts) {
          addInsetWhiteRibbon(rightPts, edges?.rightStrokeLengths, Boolean(edges?.rightEdgeClosed));
        }
      }

      if (group.children.length > 0) {
        scene.add(group);
        savedEdgeLinesGroup = group;
      }
    };

    rebuildSavedEdgeLinesFnRef.current = () => {
      if (activeGlb && currentSavedEdges) {
        rebuildSavedEdgeLines(currentSavedEdges, activeGlb, isEditorOpenRef.current, currentEdgeSlices);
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

    const GRID_FRONT_BAR_DEPTH = 0.24;
    const GRID_FRONT_BAR_CENTER_Z = 2.18;
    const GRID_FRONT_LINE_INNER_Z = GRID_FRONT_BAR_CENTER_Z - GRID_FRONT_BAR_DEPTH * 0.5;
    const GRID_SIDE_ARM_LEN = 1.3;
    const GRID_SIDE_ARM_CENTER_Z = GRID_FRONT_LINE_INNER_Z - GRID_SIDE_ARM_LEN * 0.5;

    const startingGridAnchors: Array<{
      frontLineXZ: THREE.Vector3;
      fwdXZ: THREE.Vector3;
      lateralOffset: number;
      boxProgress: number;
    }> = [];

    const getGridSlotPlacement = (
      slotIndex: number,
      totalLen: number,
      halfW: number,
      _meshScale = currentCarMeshScale
    ) => {
      const safeLen = Math.max(500, totalLen);
      const uPitch = 8.5 / safeLen;
      const boxProgress = -((slotIndex + 1) * uPitch);
      const uBox = ((boxProgress % 1) + 1) % 1;

      const maxSafeLat = Math.min(2.35, halfW * 0.46);
      const latMag = Math.min(1.35, maxSafeLat, Math.max(0.75, halfW * 0.42));
      const anchorLat = startingGridAnchors[slotIndex]?.lateralOffset;
      const lateralOffset =
        anchorLat !== undefined ? anchorLat : (slotIndex % 2 === 0 ? -1 : 1) * latMag;

      const backFromFrontLine = carFrontTip + 0.12;
      const carProgress =
        boxProgress + (GRID_FRONT_LINE_INNER_Z - backFromFrontLine) / safeLen;
      const uCar = ((carProgress % 1) + 1) % 1;

      return { uBox, boxProgress, uCar, carProgress, lateralOffset, latMag };
    };

    const rebuildStartingGrid = (
      targetCurve: THREE.CatmullRomCurve3,
      halfW: number,
      glb: LoadedGlbTrack | null,
      sliceData: TrackEdgeSliceData | null = null
    ) => {
      disposeGridGroup();
      startingGridAnchors.length = 0;
      const group = new THREE.Group();
      const mat = new THREE.MeshBasicMaterial({
        color: 0xf8fafc,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      });
      const frontBarGeo = new THREE.PlaneGeometry(2.4, GRID_FRONT_BAR_DEPTH);
      frontBarGeo.rotateX(-Math.PI / 2);
      const sideBarGeo = new THREE.PlaneGeometry(0.24, GRID_SIDE_ARM_LEN);
      sideBarGeo.rotateX(-Math.PI / 2);
      gridDisposables.push(mat, frontBarGeo, sideBarGeo);

      const totalLen = Math.max(500, targetCurve.getLength());

      for (let i = 0; i < 20; i++) {
        const slot = getGridSlotPlacement(i, totalLen, halfW, glb ? GLB_CAR_SCALE : 1);
        const u = slot.uBox;
        const gp = targetCurve.getPointAt(u);
        const gTan = targetCurve.getTangentAt(u).normalize();
        const fwdXZ = new THREE.Vector3(gTan.x, 0, gTan.z).normalize();
        const sideXZ = new THREE.Vector3().crossVectors(_up, fwdXZ).normalize();

        let sideOffset = slot.lateralOffset;
        let edgeSurfaceY: number | null = null;
        if (sliceData) {
          const slice = sliceData.sampleAtU(u);
          if (slice.left && slice.right) {
            const leftLat = (slice.left.x - gp.x) * sideXZ.x + (slice.left.z - gp.z) * sideXZ.z;
            const rightLat = (slice.right.x - gp.x) * sideXZ.x + (slice.right.z - gp.z) * sideXZ.z;
            if (leftLat > rightLat + 3.5) {
              const realCenterLat = (leftLat + rightLat) * 0.5;
              const realWidth = leftLat - rightLat;
              const rowSign = i % 2 === 0 ? -1 : 1;
              sideOffset = realCenterLat + rowSign * (realWidth * 0.26);
              edgeSurfaceY = (slice.left.y + slice.right.y) * 0.5;
            }
          }
        }

        const cx = gp.x + sideXZ.x * sideOffset;
        const cz = gp.z + sideXZ.z * sideOffset;
        let cy = Y_MARKINGS;
        const fwd3D = fwdXZ.clone();

        if (glb) {
          const fallbackY = edgeSurfaceY ?? gp.y - 0.34;
          const hC = glb.sampleGroundYNear(cx, gp.y, cz, fallbackY);
          const hF = glb.sampleGroundYNear(cx + fwdXZ.x * 2.1, gp.y, cz + fwdXZ.z * 2.1, hC);
          const hR = glb.sampleGroundYNear(cx - fwdXZ.x * 2.1, gp.y, cz - fwdXZ.z * 2.1, hC);
          const slope = THREE.MathUtils.clamp((hF - hR) / 4.2, -0.2, 0.2);
          const baseGroundY = Math.max(hC, (hF + hR) * 0.5, edgeSurfaceY ?? -Infinity);
          cy = baseGroundY + 0.025;
          fwd3D.set(fwdXZ.x, slope, fwdXZ.z).normalize();
        }

        const xAxis = new THREE.Vector3().crossVectors(_up, fwd3D).normalize();
        const yAxis = new THREE.Vector3().crossVectors(fwd3D, xAxis).normalize();
        const basis = new THREE.Matrix4().makeBasis(xAxis, yAxis, fwd3D);

        const slotGroup = new THREE.Group();
        slotGroup.position.set(cx, cy, cz);
        slotGroup.quaternion.setFromRotationMatrix(basis);

        const front = new THREE.Mesh(frontBarGeo, mat);
        front.position.set(0, 0, GRID_FRONT_BAR_CENTER_Z);
        front.castShadow = false;
        front.receiveShadow = true;

        const left = new THREE.Mesh(sideBarGeo, mat);
        left.position.set(-1.08, 0, GRID_SIDE_ARM_CENTER_Z);
        left.castShadow = false;
        left.receiveShadow = true;

        const right = new THREE.Mesh(sideBarGeo, mat);
        right.position.set(1.08, 0, GRID_SIDE_ARM_CENTER_Z);
        right.castShadow = false;
        right.receiveShadow = true;

        slotGroup.add(front, left, right);
        group.add(slotGroup);

        startingGridAnchors[i] = {
          frontLineXZ: new THREE.Vector3(
            cx + fwdXZ.x * GRID_FRONT_LINE_INNER_Z,
            0,
            cz + fwdXZ.z * GRID_FRONT_LINE_INNER_Z
          ),
          fwdXZ: fwdXZ.clone(),
          lateralOffset: sideOffset,
          boxProgress: slot.boxProgress,
        };
      }

      scene.add(group);
      gridGroup = group;
    };

    if (!glbTrack) {
      rebuildStartingGrid(curve, trackHalfWidth, null, null);
    }

    // Shared curve rotation helper lives in src/utils/trackPitGeometry.ts so editor and race match 1:1

    const detectRealPitLaneOnStraight = (glb: LoadedGlbTrack) => {
      const pitNameRe = /(^|[^a-z])(pit|pitlane|pit_lane|pitroad|pit_road|box)([^a-z]|$)/i;
      const garageHintRe = /(pit|garage|box|paddock)/i;
      const asphaltHintRe = /(asphalt|tarmac|road|track|pit|lane|paddock|concrete|surface)/i;
      const excludeFlatRe =
        /(grass|erba|terrain|terreno|ground|land|tree|alber|foliage|leaf|bush|wall|muro|barrier|barriera|fence|rete|roof|tetto|building|edificio|stand|tribune|tower|bridge|gantry|arch|gravel|ghiaia|sand|sabbia|water|acqua|sky|curb|kerb|cordol|sign|board|rail|pillar|post|person|crew|car|prop|canopy|tent|light|lamp)/i;

      const getObjTag = (obj: THREE.Object3D): string => {
        const meshName = obj.name || '';
        const parentName = obj.parent?.name || '';
        const grandName = obj.parent?.parent?.name || '';
        const mat = (obj as THREE.Mesh).material;
        const matName = Array.isArray(mat)
          ? mat.map((m) => m?.name || '').join(' ')
          : (mat as THREE.Material | undefined)?.name || '';
        return `${meshName} ${parentName} ${grandName} ${matName}`;
      };

      const pitMeshSet = new Set<THREE.Object3D>(glb.pitMeshes);
      const primarySet = new Set<THREE.Object3D>([...glb.pitMeshes, ...glb.roadMeshes]);
      const primaryTargets = Array.from(primarySet);
      const treeSet = new Set<THREE.Object3D>(glb.treeMeshes);
      const structureTargets: THREE.Mesh[] = [];
      const secondaryTargets: THREE.Object3D[] = [...primaryTargets];
      const secondarySeen = new Set<THREE.Object3D>(primaryTargets);

      glb.root.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh) || treeSet.has(obj)) return;
        structureTargets.push(obj);
        if (!secondarySeen.has(obj)) {
          const tag = getObjTag(obj);
          if (asphaltHintRe.test(tag) && !excludeFlatRe.test(tag)) {
            secondarySeen.add(obj);
            secondaryTargets.push(obj);
          }
        }
      });

      const rc = new THREE.Raycaster();
      const origin = new THREE.Vector3();
      const dirDown = new THREE.Vector3(0, -1, 0);
      const dirOut = new THREE.Vector3();
      const nMat = new THREE.Matrix3();
      const fNorm = new THREE.Vector3();
      const pt = new THREE.Vector3();
      const tan = new THREE.Vector3();

      interface LateralSample {
        lat: number;
        y: number | null;
        isPitNamed: boolean;
        objId: number;
      }

      interface DetectedStrip {
        uRel: number;
        u: number;
        along: number;
        innerEdge: number;
        outerEdge: number;
        centerLat: number;
        width: number;
        meanY: number;
        isPitNamed: boolean;
        separatedByGapOrWall: boolean;
      }

      const LAT_MIN = -22;
      const LAT_MAX = 22;
      const LAT_STEP = 0.5;
      const LAT_COUNT = Math.round((LAT_MAX - LAT_MIN) / LAT_STEP) + 1;
      const ZERO_IDX = Math.round((0 - LAT_MIN) / LAT_STEP);

      const U_REL_MIN = -0.08;
      const U_REL_MAX = 0.08;
      const U_REL_STEP = 0.008;

      const median = (vals: number[]): number => {
        if (vals.length === 0) return 0;
        const sorted = [...vals].sort((a, b) => a - b);
        const mid = Math.floor(sorted.length / 2);
        return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) * 0.5 : sorted[mid];
      };

      const runCombScan = (targets: THREE.Object3D[]) => {
        const leftStrips: DetectedStrip[] = [];
        const rightStrips: DetectedStrip[] = [];
        if (targets.length === 0) return { leftStrips, rightStrips };

        for (let stepIdx = 0; stepIdx <= 20; stepIdx++) {
          const uRel = U_REL_MIN + stepIdx * U_REL_STEP;
          const u = ((uRel % 1) + 1) % 1;
          activeCurve.getPointAt(u, pt);
          activeCurve.getTangentAt(u, tan);
          tan.y = 0;
          if (tan.lengthSq() < 1e-6) continue;
          tan.normalize();
          const rx = -tan.z;
          const rz = tan.x;
          const along =
            (pt.x - pitStraightOrigin.x) * pitStraightTan.x +
            (pt.z - pitStraightOrigin.z) * pitStraightTan.z;

          const samples: LateralSample[] = new Array(LAT_COUNT);
          for (let li = 0; li < LAT_COUNT; li++) {
            const lat = LAT_MIN + li * LAT_STEP;
            const px = pt.x + rx * lat;
            const pz = pt.z + rz * lat;
            origin.set(px, pt.y + 4.5, pz);
            rc.set(origin, dirDown);
            rc.near = 0.2;
            rc.far = 9.0;
            const hits = rc.intersectObjects(targets, false);

            let bestY: number | null = null;
            let bestPit = false;
            let bestObjId = -1;
            for (let h = 0; h < hits.length; h++) {
              const hit = hits[h];
              if (!hit.face) continue;
              if (Math.abs(hit.point.y - pt.y) > 2.2) continue;
              nMat.getNormalMatrix(hit.object.matrixWorld);
              fNorm.copy(hit.face.normal).applyMatrix3(nMat).normalize();
              if (fNorm.y <= 0.92) continue;
              const tag = getObjTag(hit.object);
              if (!pitMeshSet.has(hit.object) && excludeFlatRe.test(tag)) continue;
              bestY = hit.point.y;
              bestPit = pitMeshSet.has(hit.object) || pitNameRe.test(tag);
              bestObjId = hit.object.id;
              break;
            }
            samples[li] = { lat, y: bestY, isPitNamed: bestPit, objId: bestObjId };
          }

          // 1. Identify main carriageway spanning lat = 0 (allow slight curve offset ±1.5m)
          let anchorIdx = -1;
          for (let d = 0; d <= 3; d++) {
            if (samples[ZERO_IDX + d]?.y !== null) {
              anchorIdx = ZERO_IDX + d;
              break;
            }
            if (samples[ZERO_IDX - d]?.y !== null) {
              anchorIdx = ZERO_IDX - d;
              break;
            }
          }
          if (anchorIdx < 0) continue;

          const mainY0 = samples[anchorIdx].y as number;
          const mainIsPit = samples[anchorIdx].isPitNamed;
          let mainMinIdx = anchorIdx;
          let prevY = mainY0;
          for (let i = anchorIdx - 1; i >= 0; i--) {
            const s = samples[i];
            if (s.y === null || Math.abs(s.y - prevY) > 0.35) break;
            if (!mainIsPit && s.isPitNamed) break;
            mainMinIdx = i;
            prevY = s.y;
          }
          let mainMaxIdx = anchorIdx;
          prevY = mainY0;
          for (let i = anchorIdx + 1; i < LAT_COUNT; i++) {
            const s = samples[i];
            if (s.y === null || Math.abs(s.y - prevY) > 0.35) break;
            if (!mainIsPit && s.isPitNamed) break;
            mainMaxIdx = i;
            prevY = s.y;
          }

          // 2. Search outward on both sides beyond separator (gap, Y jump > 0.35, or switch into pit mesh)
          const scanSide = (dir: 1 | -1, outArr: DetectedStrip[]) => {
            const startIdx = dir === 1 ? mainMaxIdx + 1 : mainMinIdx - 1;
            let crossedSeparator = false;
            let bestRun: DetectedStrip | null = null;
            let bestRunScore = -Infinity;

            let i = startIdx;
            while (i >= 0 && i < LAT_COUNT) {
              const s = samples[i];
              if (s.y === null) {
                crossedSeparator = true;
                i += dir;
                continue;
              }
              const neighbor = samples[i - dir];
              if (neighbor && neighbor.y !== null && Math.abs(s.y - neighbor.y) > 0.35) {
                crossedSeparator = true;
              } else if (neighbor && !neighbor.isPitNamed && s.isPitNamed) {
                crossedSeparator = true;
              }
              if (!crossedSeparator) {
                i += dir;
                continue;
              }

              // Gather contiguous flat strip
              const runStart = i;
              let runEnd = i;
              let sumY = s.y;
              let count = 1;
              let runIsPit = s.isPitNamed;
              let prevRunY = s.y;
              let j = i + dir;
              while (j >= 0 && j < LAT_COUNT) {
                const sj = samples[j];
                if (sj.y === null || Math.abs(sj.y - prevRunY) > 0.35) break;
                runEnd = j;
                sumY += sj.y;
                count++;
                if (sj.isPitNamed) runIsPit = true;
                prevRunY = sj.y;
                j += dir;
              }

              const latA = samples[runStart].lat;
              const latB = samples[runEnd].lat;
              const innerEdge = Math.min(Math.abs(latA), Math.abs(latB));
              const outerEdge = Math.max(Math.abs(latA), Math.abs(latB));
              const width = outerEdge - innerEdge + LAT_STEP;
              const centerDist = (innerEdge + outerEdge) * 0.5;
              const meanY = sumY / count;

              if (
                width >= 2.5 &&
                width <= 14.0 &&
                centerDist >= 4.5 &&
                centerDist <= 21.0 &&
                Math.abs(meanY - mainY0) < 1.8
              ) {
                const runScore =
                  (runIsPit ? 14 : 0) +
                  (centerDist >= 5.5 && centerDist <= 15.5 ? 6 : 0) +
                  (width >= 3.2 && width <= 9.5 ? 4 : 0) -
                  Math.abs(centerDist - 9.0) * 0.35;
                if (runScore > bestRunScore) {
                  bestRunScore = runScore;
                  bestRun = {
                    uRel,
                    u,
                    along,
                    innerEdge,
                    outerEdge,
                    centerLat: centerDist,
                    width,
                    meanY,
                    isPitNamed: runIsPit,
                    separatedByGapOrWall: true,
                  };
                }
              }

              i = j;
            }

            if (bestRun) {
              outArr.push(bestRun);
            }
          };

          scanSide(1, rightStrips);
          scanSide(-1, leftStrips);
        }

        return { leftStrips, rightStrips };
      };

      // Primary comb scan on road + pit meshes; fallback to extended asphalt candidates if needed
      let scanTargets = primaryTargets;
      let { leftStrips, rightStrips } = runCombScan(primaryTargets);
      if (leftStrips.length < 3 && rightStrips.length < 3 && secondaryTargets.length > primaryTargets.length) {
        const secondaryScan = runCombScan(secondaryTargets);
        if (
          Math.max(secondaryScan.leftStrips.length, secondaryScan.rightStrips.length) >
          Math.max(leftStrips.length, rightStrips.length)
        ) {
          leftStrips = secondaryScan.leftStrips;
          rightStrips = secondaryScan.rightStrips;
          scanTargets = secondaryTargets;
        }
      }

      const scoreSide = (side: 1 | -1, strips: DetectedStrip[]) => {
        if (strips.length < 3) return { side, strips, score: -Infinity, medLat: 7.5, medWidth: 5.0 };
        const medLat = median(strips.map((s) => s.centerLat));
        const medWidth = median(strips.map((s) => s.width));
        const consistent = strips.filter((s) => Math.abs(s.centerLat - medLat) <= 2.5);
        const pitNamedCount = consistent.filter((s) => s.isPitNamed).length;

        // Lightweight horizontal wall check (max 5 rays per side) to prefer the garage side on ties
        let wallHits = 0;
        let garageHints = 0;
        const probeStep = Math.max(1, Math.floor(consistent.length / 5));
        for (let i = 0; i < consistent.length && wallHits < 5; i += probeStep) {
          const st = consistent[i];
          activeCurve.getPointAt(st.u, pt);
          activeCurve.getTangentAt(st.u, tan);
          tan.y = 0;
          if (tan.lengthSq() < 1e-6) continue;
          tan.normalize();
          const rx = -tan.z;
          const rz = tan.x;
          origin.set(pt.x + rx * side * st.centerLat, st.meanY + 1.5, pt.z + rz * side * st.centerLat);
          dirOut.set(rx * side, 0, rz * side).normalize();
          rc.set(origin, dirOut);
          rc.near = 0.5;
          rc.far = 20.0;
          const sideHits = rc.intersectObjects(structureTargets, false);
          for (let h = 0; h < sideHits.length; h++) {
            const hit = sideHits[h];
            if (!hit.face) continue;
            nMat.getNormalMatrix(hit.object.matrixWorld);
            fNorm.copy(hit.face.normal).applyMatrix3(nMat).normalize();
            if (Math.abs(fNorm.y) < 0.6) {
              wallHits++;
              if (garageHintRe.test(getObjTag(hit.object))) garageHints++;
              break;
            }
          }
        }

        const avgDev =
          consistent.length > 0
            ? consistent.reduce((acc, s) => acc + Math.abs(s.centerLat - medLat), 0) / consistent.length
            : 4;
        const score =
          consistent.length * 4.0 +
          pitNamedCount * 5.0 +
          garageHints * 3.5 +
          wallHits * 1.8 -
          avgDev * 2.5 +
          (medWidth >= 3.0 && medWidth <= 10.5 ? 6.0 : 0) +
          (side === pitInwardSign ? 1.5 : 0);

        return { side, strips: consistent.length >= 3 ? consistent : strips, score, medLat, medWidth };
      };

      const rightEval = scoreSide(1, rightStrips);
      const leftEval = scoreSide(-1, leftStrips);
      const winner = rightEval.score >= leftEval.score ? rightEval : leftEval;

      pitAsphaltTargets = scanTargets;
      if (winner.score > -Infinity && winner.strips.length >= 3) {
        pitSide = winner.side;
        pitLateralDist = THREE.MathUtils.clamp(winner.medLat, Math.max(trackHalfWidth + 2.2, 4.8), 20.5);
        pitWidth = THREE.MathUtils.clamp(winner.medWidth, 2.8, 12.0);
        const sortedByU = [...winner.strips].sort((a, b) => a.uRel - b.uRel);
        const firstSlice = sortedByU[0];
        const lastSlice = sortedByU[sortedByU.length - 1];
        pitEntryU = firstSlice.u;
        pitExitU = lastSlice.u;
        pitAlongMin = THREE.MathUtils.clamp(firstSlice.along, -46, -14);
        pitAlongMax = THREE.MathUtils.clamp(lastSlice.along, 14, 46);
      } else {
        pitSide = pitInwardSign;
        pitLateralDist = Math.max(trackHalfWidth + 3.2, 6.8);
        pitWidth = 5.0;
        pitEntryU = 0.94;
        pitExitU = 0.06;
        pitAlongMin = -22;
        pitAlongMax = 22;
      }

      // If detected native pit lane is wide enough for 2 parallel lanes, split transit vs stall slightly;
      // otherwise keep both centered strictly on the detected strip centerline
      if (pitWidth >= 5.2) {
        pitStallLatDist = pitLateralDist + Math.min(1.1, pitWidth * 0.18);
        pitTransitLatDist = Math.max(
          trackHalfWidth + 1.4,
          pitLateralDist - Math.min(1.2, pitWidth * 0.2)
        );
      } else {
        pitStallLatDist = pitLateralDist;
        pitTransitLatDist = pitLateralDist;
      }
    };

    const bakeNativeGlbPitStalls = (glb: LoadedGlbTrack) => {
      const targets =
        pitAsphaltTargets.length > 0
          ? pitAsphaltTargets
          : Array.from(new Set([...glb.pitMeshes, ...glb.roadMeshes]));
      const rc = new THREE.Raycaster();
      const origin = new THREE.Vector3();
      const down = new THREE.Vector3(0, -1, 0);
      const nMat = new THREE.Matrix3();
      const fNorm = new THREE.Vector3();

      const sampleFlatY = (wx: number, wz: number, refY: number): number => {
        if (targets.length > 0) {
          origin.set(wx, refY + 4.5, wz);
          rc.set(origin, down);
          rc.near = 0.2;
          rc.far = 9.0;
          const hits = rc.intersectObjects(targets, false);
          for (let h = 0; h < hits.length; h++) {
            const hit = hits[h];
            if (!hit.face) continue;
            if (Math.abs(hit.point.y - refY) > 2.2) continue;
            nMat.getNormalMatrix(hit.object.matrixWorld);
            fNorm.copy(hit.face.normal).applyMatrix3(nMat).normalize();
            if (fNorm.y > 0.92) return hit.point.y;
          }
        }
        return glb.sampleGroundYNear(wx, refY + 0.34, wz, refY);
      };

      const stallPad = Math.min(4.0, (pitAlongMax - pitAlongMin) * 0.12);
      const stallStart = pitAlongMin + stallPad;
      const stallEnd = pitAlongMax - stallPad;
      const span = Math.max(12, stallEnd - stallStart);
      const midAlong = (stallStart + stallEnd) * 0.5;
      const refBaseY = pitStraightOrigin.y - 0.34;
      const stallOffset = pitSide * pitStallLatDist;

      const yStart = sampleFlatY(
        pitStraightOrigin.x + pitStraightTan.x * stallStart + pitStraightRight.x * stallOffset,
        pitStraightOrigin.z + pitStraightTan.z * stallStart + pitStraightRight.z * stallOffset,
        refBaseY
      );
      const yMid = sampleFlatY(
        pitStraightOrigin.x + pitStraightTan.x * midAlong + pitStraightRight.x * stallOffset,
        pitStraightOrigin.z + pitStraightTan.z * midAlong + pitStraightRight.z * stallOffset,
        refBaseY
      );
      const yEnd = sampleFlatY(
        pitStraightOrigin.x + pitStraightTan.x * stallEnd + pitStraightRight.x * stallOffset,
        pitStraightOrigin.z + pitStraightTan.z * stallEnd + pitStraightRight.z * stallOffset,
        refBaseY
      );

      pitStraightMidY = (yStart + yMid + yEnd) / 3;
      pitStraightSlopePerUnit = THREE.MathUtils.clamp((yEnd - yStart) / span, -0.18, 0.18);

      // Pre-bake exact Y height of all 10 pit stalls directly onto the native .glb pit asphalt
      pitStallHeights.length = 0;
      for (let i = 0; i < 10; i++) {
        const stallAlong = stallStart + (i / 9) * (stallEnd - stallStart);
        const wx =
          pitStraightOrigin.x + pitStraightTan.x * stallAlong + pitStraightRight.x * stallOffset;
        const wz =
          pitStraightOrigin.z + pitStraightTan.z * stallAlong + pitStraightRight.z * stallOffset;
        const expectedY = pitStraightMidY + (stallAlong - midAlong) * pitStraightSlopePerUnit;
        const groundY = sampleFlatY(wx, wz, expectedY);
        pitStallHeights.push(groundY + 0.34);
      }

      // Cache exact player garage stall world position for the dedicated Box TV camera
      const playerStallMidY = (pitStallHeights[4] + pitStallHeights[5]) * 0.5;
      pitBoxPosition.set(
        pitStraightOrigin.x + pitStraightTan.x * midAlong + pitStraightRight.x * stallOffset,
        playerStallMidY,
        pitStraightOrigin.z + pitStraightTan.z * midAlong + pitStraightRight.z * stallOffset
      );
      pitBoxForward.copy(pitStraightTan).normalize();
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
    const _smoothCamForward = new THREE.Vector3(0, 0, 1);
    const _camCenterPt = new THREE.Vector3();
    const _smoothCamCenterPt = new THREE.Vector3();
    const _camCenterTan = new THREE.Vector3();
    let smoothCamForwardInit = false;
    let smoothCamCenterInit = false;
    let lastSmoothCamDriverId: string | null = null;
    let prevMediaCarSpeed = 0;
    let prevMediaCarSpeedInit = false;
    let mediaDynamicLongOffset = 0;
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
          // Automatically locate the longest straight, rotate u=0 to center, and bake Y heights once (shared with Editor Box 3D!)
          const { rotatedCurve, splinePoints: rotatedSpline } = rotateGlbCurveToLongestStraight(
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
          currentCarMeshScale = GLB_CAR_SCALE;
          carHandles.forEach((h) => h.group.scale.setScalar(GLB_CAR_SCALE));
          scHandle.group.scale.setScalar(0.72);
          carLength = baseCarLength * GLB_CAR_SCALE;
          carWidth = baseCarWidth * GLB_CAR_SCALE;
          carFrontTip = carFrontTipLocal * GLB_CAR_SCALE;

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

          // Priority 1: manually tapped 3D pit lane points from Editor Box 3D (apex_custom_pit_points)
          customDrawnPit = loadCustomDrawnPit(glbTrack.key);
          // Priority 2: 5-slider custom pit lane calibrated via TrackPitEditorModal (saved in localStorage/defaults)
          const savedPitCfg = !customDrawnPit ? getPitConfigForTrack(glbTrack.key) : null;
          if (customDrawnPit) {
            customPitLayout = null;
            pitStallHeights.length = 0;
            const probePos = new THREE.Vector3();
            for (let i = 0; i < customDrawnPit.stallTs.length; i++) {
              customDrawnPit.curve.getPointAt(customDrawnPit.stallTs[i], probePos);
              pitStallHeights.push(probePos.y);
            }
            const playerStallT = customDrawnPit.stallTs[4];
            customDrawnPit.curve.getPointAt(playerStallT, pitBoxPosition);
            customDrawnPit.curve.getTangentAt(playerStallT, pitBoxForward).setY(0).normalize();
            if (pitBoxForward.lengthSq() < 1e-6) pitBoxForward.copy(pitStraightTan);
            const relToOrigin = new THREE.Vector3().subVectors(pitBoxPosition, pitStraightOrigin);
            const dotRight = relToOrigin.dot(pitStraightRight);
            pitSide = dotRight >= 0 ? 1 : -1;
            pitLateralDist = Math.max(4, Math.abs(dotRight));
            pitStallLatDist = pitLateralDist;
            pitTransitLatDist = pitLateralDist;

            // Compute exact direction (+1 right / -1 left of pit tangent) that points toward the main track asphalt
            const nearestTrackPt = new THREE.Vector3();
            const trackProbe = new THREE.Vector3();
            let bestDistSq = Infinity;
            for (let s = 0; s < 240; s++) {
              activeCurve.getPointAt(s / 240, trackProbe);
              const dSq =
                (trackProbe.x - pitBoxPosition.x) * (trackProbe.x - pitBoxPosition.x) +
                (trackProbe.z - pitBoxPosition.z) * (trackProbe.z - pitBoxPosition.z);
              if (dSq < bestDistSq) {
                bestDistSq = dSq;
                nearestTrackPt.copy(trackProbe);
              }
            }
            const toTrackX = nearestTrackPt.x - pitBoxPosition.x;
            const toTrackZ = nearestTrackPt.z - pitBoxPosition.z;
            const pitRightX = -pitBoxForward.z;
            const pitRightZ = pitBoxForward.x;
            pitFastLaneSign = toTrackX * pitRightX + toTrackZ * pitRightZ >= 0 ? 1 : -1;
          } else if (savedPitCfg) {
            customPitLayout = computePitLaneLayout(
              activeCurve,
              savedPitCfg,
              (x, refY, z, fb) => loaded.sampleGroundYNear(x, refY, z, fb),
              0.2
            );
            pitSide = savedPitCfg.pitSide;
            pitLateralDist = savedPitCfg.pitLateralDist;
            pitStallLatDist = savedPitCfg.pitLateralDist;
            pitTransitLatDist = savedPitCfg.pitLateralDist;
            pitEntryU = customPitLayout.entryStartU;
            pitExitU = customPitLayout.exitEndU;
            pitStallHeights.length = 0;
            for (let i = 0; i < customPitLayout.stalls.length; i++) {
              pitStallHeights.push(customPitLayout.stalls[i].position.y);
            }
            const playerStall = customPitLayout.stalls[4];
            pitBoxPosition.copy(playerStall.position);
            pitBoxForward.copy(playerStall.tangent);
          } else {
            customPitLayout = null;
            // Fallback: automatically detect the real pit lane strip in the .glb via transverse comb scan
            detectRealPitLaneOnStraight(loaded);
            bakeNativeGlbPitStalls(loaded);
          }
          // Load optional user-traced track edge lines & curb limits for anti-grass containment, clean asphalt & centered grid
          const savedEdges = loadAllTrackEdges()[glbTrack.key];
          currentSavedEdges = savedEdges;
          currentEdgeSlices = buildTrackEdgeSlices(savedEdges, activeCurve, trackHalfWidth);
          edgeBoundaryLookup = createTrackEdgeBoundaryLookup(
            activeCurve,
            savedEdges,
            trackHalfWidth,
            carWidth * 0.5 + 0.04
          );
          // Align all 20 starting grid boxes cleanly onto the real .glb asphalt before S/F (centered between traced edges if present)
          rebuildStartingGrid(activeCurve, trackHalfWidth, loaded, currentEdgeSlices);
          rebuildSavedEdgeLines(savedEdges, loaded, isEditorOpenRef.current, currentEdgeSlices);

          // Mark circuit ready (triggers Intro TV fade-out and allows F1 lights to start!)
          isCircuitReady = true;
          onTrackSplineReadyRef.current?.(rotatedSpline);
          onCircuitReadyRef.current?.(true);
        })
        .catch((err) => {
          if (disposed || (err instanceof DOMException && err.name === 'AbortError')) return;
          console.warn('[GLB Track Loader] Failed to load GLB track:', err);
          proceduralGroup.visible = true;
          currentCarMeshScale = 1.0;
          carFrontTip = carFrontTipLocal;
          trackHalfWidth = HALF_TRACK;
          currentSavedEdges = undefined;
          currentEdgeSlices = null;
          edgeBoundaryLookup = null;
          disposeSavedEdgeLinesGroup();
          rebuildStartingGrid(curve, trackHalfWidth, null, null);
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

      // Shared local curvature brake factor (0.35x tight hairpin apex -> quadratic return to 1.0x straight)
      const evalCornerBrakeFactorAtU = (rawProgress: number, brakeDelayRatio = 1.0): number => {
        const uNow = ((rawProgress % 1) + 1) % 1;
        const uNear = (uNow + 0.004 * brakeDelayRatio) % 1;
        const uMid = (uNow + 0.0085 * brakeDelayRatio) % 1;
        const uFar = (uNow + 0.013 * brakeDelayRatio) % 1;
        activeCurve.getTangentAt(uNow, _prevTan);
        activeCurve.getTangentAt(uNear, _tanMid);
        activeCurve.getTangentAt(uMid, _tanFar);
        activeCurve.getTangentAt(uFar, _tanEntry);

        const curAngle = getHorizontalTurnAngle(_prevTan, _tanMid);
        const nearAngle = getHorizontalTurnAngle(_tanMid, _tanFar);
        const entryAngle = getHorizontalTurnAngle(_tanFar, _tanEntry);

        // Normalize by brakeDelayRatio so late brakers keep identical true apex speed while braking ~25% later
        const maxAngle = Math.max(curAngle, nearAngle * 0.94, entryAngle * 0.80);
        const severity = THREE.MathUtils.clamp(maxAngle / (0.30 * brakeDelayRatio), 0, 1);
        const openness = 1 - severity;
        return 0.35 + 0.65 * openness * openness;
      };
      const smoothstep01 = (edge0: number, edge1: number, x: number): number => {
        const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
        return t * t * (3 - 2 * t);
      };
      const getSafeLateralForFactor = (cf: number): number => {
        const cornerLat = Math.min(0.95, trackHalfWidth * 0.34);
        const straightLat = Math.min(2.35, trackHalfWidth * 0.46);
        return THREE.MathUtils.lerp(cornerLat, straightLat, smoothstep01(0.72, 0.92, cf));
      };
      const getLateralBoundsAtU = (u: number, cf?: number): { minLat: number; maxLat: number } => {
        if (edgeBoundaryLookup?.hasCustomEdges) {
          return edgeBoundaryLookup.getBoundsAtU(u);
        }
        const safe = getSafeLateralForFactor(cf ?? evalCornerBrakeFactorAtU(u, 1.0));
        return { minLat: -safe, maxLat: safe };
      };
      const getRequiredLateralSepForFactor = (cf: number): number =>
        THREE.MathUtils.lerp(1.55, 1.95, smoothstep01(0.72, 0.92, cf));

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
          const subSteps = speed >= 12 ? 12 : speed >= 4 ? 4 : speed >= 2 ? 2 : 1;
          const stepDt = (frameDelta * speed) / subSteps;
          const simCtx = simCtxRef.current;
          let lastTickOut: ReturnType<typeof stepRaceSimulationTick> | null = null;

          const careerNow = careerRef.current;
          const driverAttrMap = new Map(careerNow.drivers.map((d) => [d.id, d.attributes]));
          const teamStatsMap = new Map(careerNow.teams.map((t) => [t.id, t.carBaseStats]));
          const playerPartStat = (slot: 1 | 2 | null, type: PartType): number | undefined => {
            if (!slot) return undefined;
            const part = careerNow.parts.find((p) => p.equippedOn === slot && p.type === type);
            return part ? part.performance / 10 : undefined;
          };
          const isWetTrack =
            weatherRef.current === WeatherCondition.LIGHT_RAIN ||
            weatherRef.current === WeatherCondition.HEAVY_RAIN;
          const maxRaceLaps = Math.max(1, circuit.laps);

          // Individual car physics telemetry: engine/map/fuel/slipstream + personal brakePoint & cornering speed (0.14 rad dead-zone)
          const getCornerBrakeFactor = (
            rawProgress: number,
            carArg?: RaceCarTelemetry
          ): { factor: number; cornerRatio: number } => {
            const uNow = ((rawProgress % 1) + 1) % 1;
            const curCars = carsRef.current;
            const car = carArg;
            if (!car) {
              const fallback = evalCornerBrakeFactorAtU(rawProgress, 1.0);
              return { factor: fallback, cornerRatio: fallback };
            }

            const baseStats = teamStatsMap.get(car.teamId);
            const getStat = (type: PartType): number =>
              car!.isPlayer
                ? (playerPartStat(car!.playerSlot, type) ?? baseStats?.[type] ?? 50)
                : (baseStats?.[type] ?? 50);

            const motore = THREE.MathUtils.clamp(getStat(PartType.MOTORE), 0, 100);
            const aero = THREE.MathUtils.clamp(
              (getStat(PartType.ALETTONE_ANT) + getStat(PartType.ALETTONE_POST)) * 0.5,
              0,
              100
            );
            const sospensioni = THREE.MathUtils.clamp(getStat(PartType.SOSPENSIONI), 0, 100);

            const baseCompoundGrip =
              car.compound === TireCompound.SOFT
                ? 1.08
                : car.compound === TireCompound.MEDIUM
                  ? 1.0
                  : car.compound === TireCompound.HARD
                    ? 0.93
                    : car.compound === TireCompound.INTERMEDIATE
                      ? isWetTrack
                        ? 1.03
                        : 0.86
                      : isWetTrack
                        ? 1.05
                        : 0.78;
            const wearFactor = 0.76 + 0.24 * THREE.MathUtils.clamp(car.tireWear / 100, 0, 1);
            const tireGrip = baseCompoundGrip * wearFactor;

            const fuelRatio = THREE.MathUtils.clamp(car.fuelLaps / maxRaceLaps, 0, 1);
            const attrs = driverAttrMap.get(car.driverId);
            const frenata = attrs?.frenata ?? 50;
            const sorpasso = attrs?.sorpasso ?? 50;

            // Individual braking threshold: ATTACCO/SPINGI + high braking/overtaking + high grip brake later; CONSERVATIVO/worn tires earlier
            const styleBias =
              car.paceMode === 'ATTACCO'
                ? 0.22
                : car.paceMode === 'SPINGI'
                  ? 0.14
                  : car.paceMode === 'CONSERVATIVO'
                    ? -0.18
                    : 0;
            const skillBias = THREE.MathUtils.clamp((Math.max(frenata, sorpasso) - 55) / 140, -0.08, 0.14);
            const gripBrakeBias = THREE.MathUtils.clamp((tireGrip - 0.95) * 0.32, -0.16, 0.08);
            const brakeDelayRatio = THREE.MathUtils.clamp(
              1.0 - (styleBias + skillBias + gripBrakeBias),
              0.72,
              1.24
            );
            car.brakePoint = THREE.MathUtils.clamp(
              0.14 + (1 - brakeDelayRatio) * 0.08,
              0.11,
              0.22
            );

            // Sample local curvature at car for straight-line slipstream validation (< 0.14 rad dead-zone)
            const uNear = (uNow + 0.004 * brakeDelayRatio) % 1;
            const uMid = (uNow + 0.0085 * brakeDelayRatio) % 1;
            const uFar = (uNow + 0.013 * brakeDelayRatio) % 1;
            activeCurve.getTangentAt(uNow, _prevTan);
            activeCurve.getTangentAt(uNear, _tanMid);
            activeCurve.getTangentAt(uMid, _tanFar);
            activeCurve.getTangentAt(uFar, _tanEntry);

            const curAngle = getHorizontalTurnAngle(_prevTan, _tanMid);
            const nearAngle = getHorizontalTurnAngle(_tanMid, _tanFar);
            const entryAngle = getHorizontalTurnAngle(_tanFar, _tanEntry);
            const maxAngle = Math.max(curAngle, nearAngle * 0.94, entryAngle * 0.80);

            // Slipstream active ONLY for a single car directly within 25m behind another on a straight (< 0.14 rad)
            let hasSlipstream = false;
            if (maxAngle < 0.14 && curSession === 'RACE') {
              const myLat = car.smoothLateral ?? 0;
              for (let oj = 0; oj < curCars.length; oj++) {
                const other = curCars[oj];
                if (other.driverId === car.driverId || other.retired || other.inPitLane) continue;
                let dU = (((other.trackProgress % 1) + 1) % 1) - uNow;
                if (dU > 0.5) dU -= 1;
                if (dU < -0.5) dU += 1;
                const dLong = dU * totalTrackLength;
                if (dLong > 0.5 && dLong <= 25.0) {
                  const otherLat = other.smoothLateral ?? 0;
                  if (Math.abs(otherLat - myLat) < 2.4) {
                    hasSlipstream = true;
                    break;
                  }
                }
              }
            }

            const engineNorm = (motore - 50) / 50;
            const engineMapBonus =
              car.engineMode === 'SORPASSO' ? 0.025 : car.engineMode === 'RISPARMIO' ? -0.025 : 0;
            const engineMapAccel =
              car.engineMode === 'SORPASSO' ? 0.12 : car.engineMode === 'RISPARMIO' ? -0.10 : 0;
            const fuelWeightPenalty = fuelRatio * 0.035;

            car.accelCurve = THREE.MathUtils.clamp(
              0.84 + engineNorm * 0.22 + engineMapAccel - fuelRatio * 0.14 + (hasSlipstream ? 0.10 : 0),
              0.72,
              1.35
            );

            // Dead-zone on gentle kinks (< 0.14 rad): full throttle with zero micro-braking stutter
            let cornerRatio = 1.0;
            if (maxAngle >= 0.14) {
              const effSpan = Math.max(0.08, 0.30 * brakeDelayRatio - 0.14);
              const severity = THREE.MathUtils.clamp((maxAngle - 0.14) / effSpan, 0, 1);
              const openness = 1 - severity;
              const aeroNorm = (aero - 50) / 50;
              const suspNorm = (sospensioni - 50) / 50;
              const cornerFloor = THREE.MathUtils.clamp(
                0.34 + aeroNorm * 0.09 + suspNorm * 0.05 + (tireGrip - 0.95) * 0.18,
                0.28,
                0.56
              );
              cornerRatio = cornerFloor + (1 - cornerFloor) * openness * openness;
            }

            const straightMult = THREE.MathUtils.clamp(
              1.0 + engineNorm * 0.035 + engineMapBonus - fuelWeightPenalty,
              0.90,
              1.18
            );

            return {
              factor: THREE.MathUtils.clamp(cornerRatio * straightMult, 0.32, 1.25),
              cornerRatio,
            };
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
                scType: simCtx.scType ?? 'NONE',
                scLapsRemaining: simCtx.scLapsRemaining,
                leaderLap: lastTickOut.leaderLap,
                raceTimeSec: simCtx.raceTimeSec,
                leaderFinished: true,
                sortedCars: lastTickOut.sortedCars.map((c) => ({ ...c })),
                lastEventMessage: simCtx.lastEventMessage,
                lastEventType: simCtx.lastEventType,
                lastEventAtRaceSec: simCtx.lastEventAtRaceSec,
              });
              break;
            }
          }

          // Sync React HUD ONLY every 500ms with shallow-cloned snapshots (HUD never mutates live trackProgress!)
          if (lastTickOut && !finishedEmitted && now - lastHudSyncMs >= 500) {
            lastHudSyncMs = now;
            onHudSyncRef.current({
              activeWeather: lastTickOut.activeWeather,
              scType: simCtx.scType ?? 'NONE',
              scLapsRemaining: simCtx.scLapsRemaining,
              leaderLap: lastTickOut.leaderLap,
              raceTimeSec: simCtx.raceTimeSec,
              leaderFinished: false,
              sortedCars: lastTickOut.sortedCars.map((c) => ({ ...c })),
              lastEventMessage: simCtx.lastEventMessage,
              lastEventType: simCtx.lastEventType,
              lastEventAtRaceSec: simCtx.lastEventAtRaceSec,
            });
          }
        }
      }

      const cars = carsRef.current;
      let activePitPlayerCar: RaceCarTelemetry | null = null;
      let p1Car: RaceCarTelemetry | null = null;
      let p2Car: RaceCarTelemetry | null = null;
      const carTangents = new Map<string, THREE.Vector3>();

      const isPreStartGrid = curSession === 'RACE' && !raceStarted;
      const overtakeTriggerMeters = 9.5;
      const avoidLatMap = new Map<string, number>();
      const wheelToWheelSet = new Set<string>();

      let currentLeaderLap = 1;
      let raceLeaderCar: RaceCarTelemetry | null = null;
      for (let li = 0; li < cars.length; li++) {
        const lc = cars[li];
        if (!lc.retired && lc.lap > currentLeaderLap) {
          currentLeaderLap = lc.lap;
        }
        if (!lc.retired && !lc.inPitLane && (!raceLeaderCar || lc.position < raceLeaderCar.position)) {
          raceLeaderCar = lc;
        }
      }

      if (!isPreStartGrid) {
        // Advance per-car overtake lock timers by real frame delta (frozen cleanly during pause)
        if (speed > 0) {
          overtakeLaneMap.forEach((st, driverId) => {
            if (st.overtakeLockTimer > 0) {
              st.overtakeLockTimer = Math.max(0, st.overtakeLockTimer - frameDelta);
            } else if (st.overtakeSide === 0) {
              overtakeLaneMap.delete(driverId);
            }
          });
        }

        const activeEntries = cars
          .filter((c) => !c.retired && !c.inPitLane)
          .map((c) => {
            const rawU = ((c.trackProgress % 1) + 1) % 1;
            return { car: c, rawU, effU: rawU };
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

          const assignedLatMap = new Map<string, number>();

          // Pass 1: Choose committed overtake side (locked >= 3.0s) or stay cleanly in single-file
          for (let k = 0; k < count; k++) {
            const i = (leaderIdx - k + count) % count;
            const entry = activeEntries[i];
            const gridSlot = gridSlotMap.get(entry.car.driverId) ?? 0;
            const localCf = evalCornerBrakeFactorAtU(entry.effU, 1.0);
            const isGridLaunch =
              curSession === 'RACE' &&
              entry.car.lap === 1 &&
              entry.car.trackProgress < 0.038 &&
              localCf >= 0.82;
            const baseLat = isGridLaunch
              ? getGridSlotPlacement(gridSlot, totalTrackLength, trackHalfWidth).lateralOffset
              : 0;
            const curLat = entry.car.smoothLateral ?? baseLat;
            const mySpeedMs = entry.car.currentSpeed || entry.car.speedKmh / 3.6;

            const straightBlend = smoothstep01(0.72, 0.92, localCf);
            const isThreeWideStraight = straightBlend >= 0.65;
            const carBounds = getLateralBoundsAtU(entry.effU, localCf);
            const carSafeLat = edgeBoundaryLookup?.hasCustomEdges
              ? Math.max(0.5, Math.min(Math.abs(carBounds.minLat), Math.abs(carBounds.maxLat)))
              : getSafeLateralForFactor(localCf);
            const laneMag = THREE.MathUtils.lerp(
              Math.min(0.85, carSafeLat),
              Math.min(2.1, carSafeLat),
              straightBlend
            );

            let closestAheadDist = Infinity;
            let closestAheadCar: (typeof activeEntries)[number] | null = null;
            let hasSideBySideOverlap = false;
            let aheadLeftBlocked = false;
            let aheadCenterBlocked = false;
            let aheadRightBlocked = false;
            const nearbyCars: Array<{
              driverId: string;
              signedMeters: number;
              lat: number;
              speedMs: number;
            }> = [];
            for (let j = 0; j < count; j++) {
              if (j === i) continue;
              const other = activeEntries[j];
              let dU = other.effU - entry.effU;
              if (dU > 0.5) dU -= 1;
              if (dU < -0.5) dU += 1;
              const signedMeters = dU * totalTrackLength;
              if (signedMeters >= -6.2 && signedMeters <= overtakeTriggerMeters) {
                const otherLat =
                  assignedLatMap.get(other.car.driverId) ?? (other.car.smoothLateral ?? 0);
                const otherSpeedMs = other.car.currentSpeed || other.car.speedKmh / 3.6;
                nearbyCars.push({
                  driverId: other.car.driverId,
                  signedMeters,
                  lat: otherLat,
                  speedMs: otherSpeedMs,
                });
                if (signedMeters > 0 && signedMeters < closestAheadDist) {
                  closestAheadDist = signedMeters;
                  closestAheadCar = other;
                }
                if (signedMeters > 0 && signedMeters <= 8.5) {
                  if (isThreeWideStraight) {
                    if (otherLat <= -1.1) aheadLeftBlocked = true;
                    else if (otherLat >= 1.1) aheadRightBlocked = true;
                    else aheadCenterBlocked = true;
                  } else {
                    if (otherLat <= -0.55) aheadLeftBlocked = true;
                    if (otherLat >= 0.55) aheadRightBlocked = true;
                  }
                }
                if (Math.abs(signedMeters) < 5.5 && Math.abs(otherLat - curLat) >= 1.65) {
                  hasSideBySideOverlap = true;
                }
              }
            }

            // Straight: allow up to 3-wide (-2.2 / 0 / +2.2); Corner: max 2-wide (-1.25 / +1.25), 3rd queues cleanly
            const bothAheadLanesBlocked = isThreeWideStraight
              ? aheadLeftBlocked && aheadCenterBlocked && aheadRightBlocked
              : aheadLeftBlocked && aheadRightBlocked;

            let isAttemptingOvertake = false;
            if (!bothAheadLanesBlocked && closestAheadCar && closestAheadDist <= overtakeTriggerMeters) {
              const aheadSpeedMs = closestAheadCar.car.currentSpeed || closestAheadCar.car.speedKmh / 3.6;
              const fasterThanAhead =
                mySpeedMs > aheadSpeedMs + 0.3 ||
                entry.car.speedKmh > closestAheadCar.car.speedKmh + 1.1 ||
                Boolean(entry.car.ersBoostActive);
              if (fasterThanAhead) {
                isAttemptingOvertake = true;
              }
            }

            const prevState = overtakeLaneMap.get(entry.car.driverId);
            const isSideLocked = Boolean(prevState && prevState.overtakeSide !== 0 && prevState.overtakeLockTimer > 0);
            // Do NOT cut back toward center until the overtaken car is cleared by > 6.2m longitudinally
            let stillClearingOvertake = false;
            if (prevState && prevState.overtakeSide !== 0) {
              if (prevState.overtakingTargetId) {
                const targetEntry = activeEntries.find((e) => e.car.driverId === prevState.overtakingTargetId);
                if (targetEntry) {
                  let dUToTarget = entry.effU - targetEntry.effU;
                  if (dUToTarget > 0.5) dUToTarget -= 1;
                  if (dUToTarget < -0.5) dUToTarget += 1;
                  const alongPastTarget = dUToTarget * totalTrackLength; // positive when ahead of overtaken car
                  if (alongPastTarget >= -overtakeTriggerMeters && alongPastTarget <= 6.2) {
                    stillClearingOvertake = true;
                  }
                }
              }
              if (
                !stillClearingOvertake &&
                nearbyCars.some((n) => n.signedMeters >= -6.2 && n.signedMeters <= 0)
              ) {
                stillClearingOvertake = true;
              }
            }
            let finalLat = baseLat;

            if (prevState && prevState.overtakeSide !== 0 && (stillClearingOvertake || (isSideLocked && !bothAheadLanesBlocked))) {
              // Hold the committed overtake lane clamped to current safe lateral (narrower in corners, wider on straights)
              finalLat = THREE.MathUtils.clamp(
                prevState.overtakeSide * laneMag,
                carBounds.minLat,
                carBounds.maxLat
              );
              if (isAttemptingOvertake && !prevState.overtakingTargetId && closestAheadCar) {
                prevState.overtakingTargetId = closestAheadCar.car.driverId;
              }
              if (isAttemptingOvertake || hasSideBySideOverlap || stillClearingOvertake) {
                avoidLatMap.set(entry.car.driverId, finalLat);
              } else {
                const anyClose = nearbyCars.some((n) => n.signedMeters >= -6.2 && n.signedMeters <= 8.5);
                if (anyClose) {
                  avoidLatMap.set(entry.car.driverId, finalLat);
                }
              }
            } else if (bothAheadLanesBlocked && !hasSideBySideOverlap) {
              // Queue calmly behind one of the cars ahead (no grass-cutting 3-wide in corners)
              finalLat = THREE.MathUtils.clamp(baseLat, carBounds.minLat, carBounds.maxLat);
              overtakeLaneMap.set(entry.car.driverId, {
                overtakeSide: 0,
                overtakeLockTimer: 0,
                overtakingTargetId: null,
              });
            } else if (isAttemptingOvertake) {
              const overtakeCandidates: ReadonlyArray<-1 | 0 | 1> = isThreeWideStraight
                ? [-1, 1, 0]
                : [-1, 1];
              let bestSide: -1 | 0 | 1 = curLat < 0 ? -1 : 1;
              let bestScore = Infinity;

              for (let lIdx = 0; lIdx < overtakeCandidates.length; lIdx++) {
                const sideId = overtakeCandidates[lIdx];
                const candLat = sideId * laneMag;
                let score = 0;

                for (let nIdx = 0; nIdx < nearbyCars.length; nIdx++) {
                  const near = nearbyCars[nIdx];
                  const latSep = Math.abs(near.lat - candLat);
                  if (latSep < 1.9) {
                    const proxWeight = Math.max(
                      0.25,
                      (overtakeTriggerMeters - Math.abs(near.signedMeters)) / overtakeTriggerMeters
                    );
                    score += (1.9 - latSep) * 140 * proxWeight;
                  }
                }

                // Prefer minimal smooth departure from current lateral position
                score += Math.abs(candLat - curLat) * 0.65;
                if (score < bestScore) {
                  bestScore = score;
                  bestSide = sideId;
                }
              }

              const chosenLat = bestSide * laneMag;
              const laneClear = nearbyCars.every(
                (n) => Math.abs(n.lat - chosenLat) >= 1.85 || Math.abs(n.signedMeters) >= 5.5
              );
              if (laneClear) {
                finalLat = THREE.MathUtils.clamp(chosenLat, carBounds.minLat, carBounds.maxLat);
                // Commit side for at least 3.0 seconds and track overtaken car until cleared by > 6.2m
                overtakeLaneMap.set(entry.car.driverId, {
                  overtakeSide: bestSide,
                  overtakeLockTimer: 3.0,
                  overtakingTargetId: closestAheadCar ? closestAheadCar.car.driverId : null,
                });
                avoidLatMap.set(entry.car.driverId, finalLat);
              } else {
                overtakeLaneMap.set(entry.car.driverId, {
                  overtakeSide: 0,
                  overtakeLockTimer: 0,
                  overtakingTargetId: null,
                });
                finalLat = THREE.MathUtils.clamp(baseLat, carBounds.minLat, carBounds.maxLat);
              }
            } else {
              // Lock expired, cleared > 6.2m past overtaken car, and not overtaking: glide smoothly back to single-file
              if (prevState && prevState.overtakeLockTimer <= 0 && !stillClearingOvertake) {
                overtakeLaneMap.delete(entry.car.driverId);
              }
              finalLat = THREE.MathUtils.clamp(baseLat, carBounds.minLat, carBounds.maxLat);
            }
            assignedLatMap.set(entry.car.driverId, finalLat);
          }

          // Pass 2: Pairwise anti-contact check across ALL car pairs within 8.5m longitudinally
          for (let i = 0; i < count; i++) {
            const entryA = activeEntries[i];
            for (let j = i + 1; j < count; j++) {
              const entryB = activeEntries[j];
              let dU = entryB.effU - entryA.effU;
              if (dU > 0.5) dU -= 1;
              if (dU < -0.5) dU += 1;
              const distAlong = dU * totalTrackLength;
              if (Math.abs(distAlong) >= 8.5) continue;

              // Side-by-side cars (< 5.5m along): separate safely inside the local road width
              if (Math.abs(distAlong) < 5.5) {
                const pairCf = Math.min(
                  evalCornerBrakeFactorAtU(entryA.effU, 1.0),
                  evalCornerBrakeFactorAtU(entryB.effU, 1.0)
                );
                const pairBoundsA = getLateralBoundsAtU(entryA.effU, pairCf);
                const pairBoundsB = getLateralBoundsAtU(entryB.effU, pairCf);
                const pairMinLat = Math.max(pairBoundsA.minLat, pairBoundsB.minLat);
                const pairMaxLat = Math.min(pairBoundsA.maxLat, pairBoundsB.maxLat);
                const pairSafeLat = Math.max(0.5, Math.min(Math.abs(pairMinLat), Math.abs(pairMaxLat)));
                const minSideSep = getRequiredLateralSepForFactor(pairCf);
                const halfSep =
                  pairCf < 0.82
                    ? Math.min(0.85, pairSafeLat)
                    : Math.min(1.08, pairSafeLat);
                const latA = assignedLatMap.get(entryA.car.driverId) ?? (entryA.car.smoothLateral ?? 0);
                const latB = assignedLatMap.get(entryB.car.driverId) ?? (entryB.car.smoothLateral ?? 0);
                const latSep = Math.abs(latA - latB);
                if (latSep < 2.85) {
                  wheelToWheelSet.add(entryA.car.driverId);
                  wheelToWheelSet.add(entryB.car.driverId);
                }
                const clampedCurA = THREE.MathUtils.clamp(entryA.car.smoothLateral ?? latA, pairMinLat, pairMaxLat);
                const clampedCurB = THREE.MathUtils.clamp(entryB.car.smoothLateral ?? latB, pairMinLat, pairMaxLat);
                if (latSep >= minSideSep * 0.98 && Math.abs(clampedCurA - clampedCurB) >= minSideSep * 0.98) {
                  // Already separated side-by-side inside safe road width: hold to eliminate micro-oscillations
                  assignedLatMap.set(entryA.car.driverId, clampedCurA);
                  assignedLatMap.set(entryB.car.driverId, clampedCurB);
                  avoidLatMap.set(entryA.car.driverId, clampedCurA);
                  avoidLatMap.set(entryB.car.driverId, clampedCurB);
                } else {
                  const midLat = (latA + latB) * 0.5;
                  const stateA = overtakeLaneMap.get(entryA.car.driverId);
                  const stateB = overtakeLaneMap.get(entryB.car.driverId);
                  let signA: -1 | 1;
                  if (Math.abs(latA - latB) > 0.08) {
                    signA = latA < latB ? -1 : 1;
                  } else if (stateA?.overtakeSide && !stateB?.overtakeSide) {
                    signA = stateA.overtakeSide === -1 ? -1 : 1;
                  } else if (stateB?.overtakeSide && !stateA?.overtakeSide) {
                    signA = stateB.overtakeSide === -1 ? 1 : -1;
                  } else {
                    signA = entryA.car.driverId < entryB.car.driverId ? -1 : 1;
                  }
                  const signB: -1 | 1 = signA === -1 ? 1 : -1;

                  let sepLatA = THREE.MathUtils.clamp(midLat + signA * halfSep, pairMinLat, pairMaxLat);
                  let sepLatB = THREE.MathUtils.clamp(midLat + signB * halfSep, pairMinLat, pairMaxLat);
                  if (Math.abs(sepLatA - sepLatB) < minSideSep) {
                    if (sepLatA <= pairMinLat + 0.01 || sepLatA >= pairMaxLat - 0.01) {
                      sepLatB = THREE.MathUtils.clamp(sepLatA + signB * minSideSep, pairMinLat, pairMaxLat);
                    } else if (sepLatB <= pairMinLat + 0.01 || sepLatB >= pairMaxLat - 0.01) {
                      sepLatA = THREE.MathUtils.clamp(sepLatB + signA * minSideSep, pairMinLat, pairMaxLat);
                    }
                  }

                  assignedLatMap.set(entryA.car.driverId, sepLatA);
                  assignedLatMap.set(entryB.car.driverId, sepLatB);
                  avoidLatMap.set(entryA.car.driverId, sepLatA);
                  avoidLatMap.set(entryB.car.driverId, sepLatB);
                }
              }
            }
          }
        }
      }

      interface FrameCarEntry {
        car: RaceCarTelemetry;
        idx: number;
        handle: BuiltCarHandle;
        badge: PositionBadgeHandle | undefined;
        pos: THREE.Vector3;
        tan: THREE.Vector3;
        basePt: THREE.Vector3;
        baseSide: THREE.Vector3;
        u: number;
        s: number;
        lateral: number;
        wasConstrained: boolean;
      }
      const frameCarEntries: FrameCarEntry[] = [];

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
          if (badge) badge.sprite.visible = false;
          if (spraySystem.visible && idx < 20) {
            for (let s = 0; s < 10; s++) {
              sprayPos[(idx * 10 + s) * 3 + 1] = -9999;
            }
          }

          let parked = retiredTracksideMap.get(car.driverId);
          if (!parked && wasActiveRaceCarSet.has(car.driverId) && !isPreStartGrid) {
            const last = lastCarTrackPosMap.get(car.driverId);
            const uRet = last?.u ?? ((car.trackProgress % 1) + 1) % 1;
            activeCurve.getPointAt(uRet, _pt);
            activeCurve.getTangentAt(uRet, _tan).normalize();
            _side.crossVectors(_up, _tan).normalize();
            const isCrash =
              car.incidentReason === 'CRASH' ||
              car.incidentReason === 'WING_DAMAGE' ||
              /(incidente|crash|muro|urto|barriera)/i.test(car.retireReason ?? '');
            const sideSign: -1 | 1 = (car.smoothLateral ?? 0) >= 0 ? 1 : -1;
            const parkPos = _pt
              .clone()
              .addScaledVector(_side, sideSign * (trackHalfWidth + 2.8));
            parkPos.y = activeGlb ? _pt.y : Y_CARS;

            const yawAngle = isCrash ? sideSign * 0.42 : sideSign * 0.14;
            const parkTan = _tan.clone().applyAxisAngle(_up, yawAngle).normalize();
            _lookTarget.copy(parkPos).add(parkTan);
            _lookMat.lookAt(_lookTarget, parkPos, _up);
            const parkQuat = new THREE.Quaternion().setFromRotationMatrix(_lookMat);

            parked = {
              pos: parkPos,
              quat: parkQuat,
              incidentType: isCrash ? 'CRASH' : 'MECHANICAL',
              retiredAtLeaderLap: currentLeaderLap,
              dustBurstLeft: isCrash ? 1.5 : 0.45,
              hidden: false,
            };
            retiredTracksideMap.set(car.driverId, parked);

            // Immediate dust/gravel cloud burst at the exit point
            const burstCount = isCrash ? 34 : 14;
            for (let b = 0; b < burstCount; b++) {
              const ang = Math.random() * Math.PI * 2;
              const spd = 1.5 + Math.random() * (isCrash ? 6.5 : 3.2);
              dustPool.spawn(
                parkPos.x + (Math.random() - 0.5) * 2.2,
                parkPos.y + 0.35 + Math.random() * 0.6,
                parkPos.z + (Math.random() - 0.5) * 2.2,
                Math.cos(ang) * spd,
                1.2 + Math.random() * (isCrash ? 3.5 : 1.8),
                Math.sin(ang) * spd,
                1.0 + Math.random() * 1.1
              );
            }
          }

          if (parked && !parked.hidden) {
            // Keep stranded car parked off-asphalt for 1-2 laps with flashing rear rain light
            if (currentLeaderLap - parked.retiredAtLeaderLap >= 2) {
              parked.hidden = true;
              handle.group.visible = false;
            } else {
              handle.group.visible = true;
              handle.group.position.copy(parked.pos);
              handle.group.quaternion.copy(parked.quat);
              handle.rainLightMaterial.emissiveIntensity =
                Math.sin(now * 0.014) > 0 ? 4.8 : 0.15;

              if (speed > 0) {
                if (parked.dustBurstLeft > 0) {
                  parked.dustBurstLeft = Math.max(0, parked.dustBurstLeft - frameDelta);
                  if (Math.random() < 0.7) {
                    dustPool.spawn(
                      parked.pos.x + (Math.random() - 0.5) * 2.0,
                      parked.pos.y + 0.4,
                      parked.pos.z + (Math.random() - 0.5) * 2.0,
                      (Math.random() - 0.5) * 2.2,
                      1.1 + Math.random() * 1.6,
                      (Math.random() - 0.5) * 2.2,
                      0.8 + Math.random() * 0.6
                    );
                  }
                }
                if (parked.incidentType === 'MECHANICAL' && Math.random() < 0.55) {
                  smokePool.spawn(
                    parked.pos.x + (Math.random() - 0.5) * 0.5,
                    parked.pos.y + 0.9,
                    parked.pos.z + (Math.random() - 0.5) * 0.5,
                    (Math.random() - 0.5) * 0.9,
                    1.8 + Math.random() * 1.6,
                    (Math.random() - 0.5) * 0.9,
                    0.9 + Math.random() * 0.6
                  );
                }
              }
            }
          } else {
            handle.group.visible = false;
          }
          return;
        }
        handle.group.visible = true;
        if (!isPreStartGrid && !car.inPitLane) {
          wasActiveRaceCarSet.add(car.driverId);
        }

        if (carCompounds.get(car.driverId) !== car.compound) {
          carCompounds.set(car.driverId, car.compound);
          handle.updateCompound(car.compound);
        }

        if (isPreStartGrid) {
          pitMotionMap.delete(car.driverId);
          const gridSlot = gridSlotMap.get(car.driverId) ?? idx;
          const slot = getGridSlotPlacement(gridSlot, totalTrackLength, trackHalfWidth);
          const anchor = startingGridAnchors[gridSlot];
          const backFromFrontLine = carFrontTip + 0.12;

          if (anchor) {
            const carProgress =
              anchor.boxProgress +
              (GRID_FRONT_LINE_INNER_Z - backFromFrontLine) / Math.max(500, totalTrackLength);
            const uCar = ((carProgress % 1) + 1) % 1;
            activeCurve.getPointAt(uCar, _pt);
            _tan.copy(anchor.fwdXZ);
            _side.crossVectors(_up, _tan).normalize();

            car.trackProgress = carProgress;
            car.smoothLateral = anchor.lateralOffset;
            _carPos.copy(anchor.frontLineXZ).addScaledVector(anchor.fwdXZ, -backFromFrontLine);
            _carPos.y = activeGlb ? _pt.y : Y_CARS;
          } else {
            activeCurve.getPointAt(slot.uCar, _pt);
            activeCurve.getTangentAt(slot.uCar, _tan).normalize();
            _side.crossVectors(_up, _tan).normalize();

            car.trackProgress = slot.carProgress;
            car.smoothLateral = slot.lateralOffset;
            _carPos.copy(_pt).addScaledVector(_side, slot.lateralOffset);
            _carPos.y = activeGlb ? _pt.y : Y_CARS;
          }
        } else if (car.inPitLane) {
          const gridSlot = gridSlotMap.get(car.driverId) ?? idx;
          // 10 dedicated team garages (both drivers of the same team share the same stall index 0..9)
          const stallIdx = teamGarageMap.get(car.teamId) ?? (gridSlot % 10);
          const speedScale = Math.max(1, speed);

          // Double-stack detection: queue behind teammate if they occupy/lead the same garage stall
          let mustQueueBehindTeammate = false;
          const myTeamOrder = car.playerSlot ?? (gridSlotMap.get(car.driverId) ?? idx);
          for (let oi = 0; oi < cars.length; oi++) {
            const other = cars[oi];
            if (
              other.driverId === car.driverId ||
              other.teamId !== car.teamId ||
              other.retired ||
              !other.inPitLane
            ) {
              continue;
            }
            const otherTeamOrder = other.playerSlot ?? (gridSlotMap.get(other.driverId) ?? oi);
            const isSecondCarOfTeam =
              myTeamOrder > otherTeamOrder ||
              (myTeamOrder === otherTeamOrder && car.driverId > other.driverId);
            if (other.pitPhase === 'STOPPED') {
              if (car.pitPhase === 'ENTERING') {
                mustQueueBehindTeammate = true;
              } else if (car.pitPhase === 'STOPPED' && isSecondCarOfTeam) {
                mustQueueBehindTeammate = true;
              }
            } else if (
              other.pitPhase === 'ENTERING' &&
              car.pitPhase === 'ENTERING' &&
              other.trackProgress > car.trackProgress + 0.0002
            ) {
              mustQueueBehindTeammate = true;
            }
          }
          const targetQueueMeters = mustQueueBehindTeammate ? 5.2 : 0;

          if (activeGlb && customDrawnPit) {
            // Manually drawn pit lane path from Editor Box 3D (highest priority)
            // Fast lane sits +3.0 units toward the track center; cars steer into/out of stalls over 7m
            const FAST_LANE_OFFSET = 3.0;
            const STALL_BLEND_M = 7.0;
            const smooth01 = (v: number) => {
              const c = THREE.MathUtils.clamp(v, 0, 1);
              return c * c * (3 - 2 * c);
            };
            const applyFastLaneOffset = (offsetMeters: number) => {
              if (offsetMeters <= 0.001) return;
              const lenXZ = Math.hypot(_tan.x, _tan.z) || 1;
              const fastDirX = (-_tan.z / lenXZ) * pitFastLaneSign;
              const fastDirZ = (_tan.x / lenXZ) * pitFastLaneSign;
              _carPos.x += fastDirX * offsetMeters;
              _carPos.z += fastDirZ * offsetMeters;
            };

            const stallT = customDrawnPit.stallTs[stallIdx];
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
                  queueBackMeters: targetQueueMeters,
                  customS: 0,
                };
                pitMotionMap.set(car.driverId, pitMotion);
              }
              pitMotion.queueBackMeters = THREE.MathUtils.lerp(
                pitMotion.queueBackMeters,
                targetQueueMeters,
                1 - Math.exp(-5.0 * frameDelta * speedScale)
              );
              const dynQueueT =
                customDrawnPit.length > 5 ? pitMotion.queueBackMeters / customDrawnPit.length : 0;
              const pRel =
                car.trackProgress >= 0.85
                  ? THREE.MathUtils.clamp(
                      (car.trackProgress - pitMotion.startProg) /
                        Math.max(0.02, 0.995 - pitMotion.startProg),
                      0,
                      1
                    )
                  : 1;
              const targetT = Math.max(0, stallT - dynQueueT);
              const t = THREE.MathUtils.lerp(0, targetT, pRel);
              pitMotion.customS = t;
              customDrawnPit.curve.getPointAt(t, _carPos);
              customDrawnPit.curve.getTangentAt(t, _tan).normalize();

              const distFromEntryM = t * customDrawnPit.length;
              const distToStopM = Math.max(0, (targetT - t) * customDrawnPit.length);
              const enterBlend = smooth01(distFromEntryM / 8.0);
              const stallSteerBlend = smooth01(distToStopM / STALL_BLEND_M);
              const fastOffset = FAST_LANE_OFFSET * Math.min(enterBlend, stallSteerBlend);
              applyFastLaneOffset(fastOffset);

              if (t >= customDrawnPit.yellowStartT * 0.7) {
                pitLimiterActiveSet.add(car.driverId);
                car.speedKmh = 80;
              } else {
                pitLimiterActiveSet.delete(car.driverId);
              }
              car.smoothLateral = 0;
            } else if (car.pitPhase === 'EXITING') {
              if (!pitMotion || pitMotion.phase !== 'EXITING') {
                const startProg = car.trackProgress >= 0.5 ? 0 : car.trackProgress;
                const startCustomS = pitMotion ? pitMotion.customS : stallT;
                customDrawnPit.curve.getPointAt(startCustomS, _pt);
                pitMotion = {
                  phase: 'EXITING',
                  startProg,
                  startCenterPt: _pt.clone(),
                  lateral: 0,
                  exitSimSec: 0,
                  queueBackMeters: startCustomS,
                  customS: startCustomS,
                };
                pitMotionMap.set(car.driverId, pitMotion);
                prevCarPosMap.delete(car.driverId);
              }
              pitMotion.exitSimSec += frameDelta * speedScale;
              const prog = car.trackProgress >= 0.5 ? 0 : car.trackProgress;
              const exitFrac = THREE.MathUtils.clamp(
                (prog - pitMotion.startProg) / Math.max(0.02, 0.08 - pitMotion.startProg),
                0,
                1
              );
              const exitStartS = pitMotion.queueBackMeters > 0 ? pitMotion.queueBackMeters : stallT;
              const t = THREE.MathUtils.lerp(exitStartS, 1, exitFrac);
              pitMotion.customS = t;
              customDrawnPit.curve.getPointAt(t, _carPos);
              customDrawnPit.curve.getTangentAt(t, _tan).normalize();

              const distFromStallM = Math.max(0, (t - exitStartS) * customDrawnPit.length);
              const distToTrackMergeM = Math.max(0, (1 - t) * customDrawnPit.length);
              const exitSteerBlend = smooth01(distFromStallM / STALL_BLEND_M);
              const mergeBlend = smooth01(distToTrackMergeM / 10.0);
              applyFastLaneOffset(FAST_LANE_OFFSET * Math.min(exitSteerBlend, mergeBlend));

              if (t > customDrawnPit.yellowEndT) {
                pitLimiterActiveSet.delete(car.driverId);
                const accelT = THREE.MathUtils.clamp(
                  (t - customDrawnPit.yellowEndT) /
                    Math.max(0.02, 1 - customDrawnPit.yellowEndT),
                  0,
                  1
                );
                car.speedKmh = Math.round(THREE.MathUtils.lerp(80, 220, accelT));
              } else {
                pitLimiterActiveSet.add(car.driverId);
                car.speedKmh = 80;
              }
              car.smoothLateral = 0;
            } else {
              if (!pitMotion || pitMotion.phase !== 'STOPPED') {
                customDrawnPit.curve.getPointAt(stallT, _pt);
                pitMotion = {
                  phase: 'STOPPED',
                  startProg: 0,
                  startCenterPt: _pt.clone(),
                  lateral: 0,
                  exitSimSec: 0,
                  queueBackMeters: targetQueueMeters,
                  customS: stallT,
                };
                pitMotionMap.set(car.driverId, pitMotion);
              }
              pitMotion.queueBackMeters = THREE.MathUtils.lerp(
                pitMotion.queueBackMeters,
                targetQueueMeters,
                1 - Math.exp(-5.0 * frameDelta * speedScale)
              );
              const dynQueueT =
                customDrawnPit.length > 5 ? pitMotion.queueBackMeters / customDrawnPit.length : 0;
              const t = Math.max(0, stallT - dynQueueT);
              pitMotion.customS = t;
              customDrawnPit.curve.getPointAt(t, _carPos);
              customDrawnPit.curve.getTangentAt(t, _tan).normalize();
              pitLimiterActiveSet.add(car.driverId);
              car.smoothLateral = 0;
            }
          } else if (activeGlb && customPitLayout) {
            // Custom editor-calibrated pit lane (priority in Practice, Qualifying, and Race)
            const cfg = customPitLayout.config;
            const padU = cfg.pitLengthU * 0.08;
            const stallSpanU = Math.max(0.008, cfg.pitLengthU - padU * 2);
            const stallOffsetS = -stallSpanU * 0.5 + (stallIdx / 9) * stallSpanU;
            const startS = -(cfg.pitLengthU * 0.5 + cfg.rampLengthU);
            const endS = cfg.pitLengthU * 0.5 + cfg.rampLengthU;
            const queueOffsetU =
              totalTrackLength > 10 ? targetQueueMeters / totalTrackLength : 0.008;
            const stall = customPitLayout.stalls[stallIdx];
            const sampleGlbY = (x: number, refY: number, z: number, fb: number) =>
              activeGlb ? activeGlb.sampleGroundYNear(x, refY, z, fb) : fb;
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
                  queueBackMeters: targetQueueMeters,
                  customS: startS,
                };
                pitMotionMap.set(car.driverId, pitMotion);
              }
              pitMotion.queueBackMeters = THREE.MathUtils.lerp(
                pitMotion.queueBackMeters,
                targetQueueMeters,
                1 - Math.exp(-5.0 * frameDelta * speedScale)
              );
              const dynQueueU =
                totalTrackLength > 10 ? pitMotion.queueBackMeters / totalTrackLength : 0;
              const pRel =
                car.trackProgress >= 0.85
                  ? THREE.MathUtils.clamp(
                      (car.trackProgress - pitMotion.startProg) /
                        Math.max(0.02, 0.995 - pitMotion.startProg),
                      0,
                      1
                    )
                  : 1;
              const targetS = Math.max(startS, stallOffsetS - dynQueueU);
              const s = THREE.MathUtils.lerp(startS, targetS, pRel);
              pitMotion.customS = s;

              const info = sampleCustomPitPathAtOffset(
                activeCurve,
                cfg,
                s,
                _carPos,
                _tan,
                _pitLatDir,
                sampleGlbY
              );
              if (info.segment !== 'ENTRY' || pRel > 0.35) {
                pitLimiterActiveSet.add(car.driverId);
                car.speedKmh = 80;
              } else {
                pitLimiterActiveSet.delete(car.driverId);
              }
              pitMotion.lateral = info.latOffset;
              car.smoothLateral = -info.latOffset;
            } else if (car.pitPhase === 'EXITING') {
              if (!pitMotion || pitMotion.phase !== 'EXITING') {
                const startProg = car.trackProgress >= 0.5 ? 0 : car.trackProgress;
                pitMotion = {
                  phase: 'EXITING',
                  startProg,
                  startCenterPt: stall.position.clone(),
                  lateral: cfg.pitSide * cfg.pitLateralDist,
                  exitSimSec: 0,
                  queueBackMeters: 0,
                  customS: stallOffsetS,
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
              const s = THREE.MathUtils.lerp(stallOffsetS, endS, exitT);
              pitMotion.customS = s;
              const info = sampleCustomPitPathAtOffset(
                activeCurve,
                cfg,
                s,
                _carPos,
                _tan,
                _pitLatDir,
                sampleGlbY
              );
              if (info.segment === 'EXIT') {
                pitLimiterActiveSet.delete(car.driverId);
                const accelT = THREE.MathUtils.clamp(
                  (s - cfg.pitLengthU * 0.5) / Math.max(0.004, cfg.rampLengthU),
                  0,
                  1
                );
                car.speedKmh = Math.round(THREE.MathUtils.lerp(80, 220, accelT));
              } else {
                pitLimiterActiveSet.add(car.driverId);
                car.speedKmh = 80;
              }
              pitMotion.lateral = info.latOffset;
              car.smoothLateral = -info.latOffset;
            } else {
              if (!pitMotion || pitMotion.phase !== 'STOPPED') {
                pitMotion = {
                  phase: 'STOPPED',
                  startProg: 0,
                  startCenterPt: stall.position.clone(),
                  lateral: cfg.pitSide * cfg.pitLateralDist,
                  exitSimSec: 0,
                  queueBackMeters: targetQueueMeters,
                  customS: stallOffsetS - queueOffsetU,
                };
                pitMotionMap.set(car.driverId, pitMotion);
              }
              pitMotion.queueBackMeters = THREE.MathUtils.lerp(
                pitMotion.queueBackMeters,
                targetQueueMeters,
                1 - Math.exp(-5.0 * frameDelta * speedScale)
              );
              const dynQueueU =
                totalTrackLength > 10 ? pitMotion.queueBackMeters / totalTrackLength : 0;
              const s = stallOffsetS - dynQueueU;
              pitMotion.customS = s;
              if (pitMotion.queueBackMeters < 0.08) {
                _carPos.copy(stall.position);
                _tan.copy(stall.tangent);
              } else {
                sampleCustomPitPathAtOffset(
                  activeCurve,
                  cfg,
                  s,
                  _carPos,
                  _tan,
                  _pitLatDir,
                  sampleGlbY
                );
              }
              car.smoothLateral = -(cfg.pitSide * cfg.pitLateralDist);
            }
          } else if (activeGlb) {
            // Native .glb pit lane strip fallback (when circuit is not yet saved in TrackPitEditorModal)
            const stallPad = Math.min(4.0, (pitAlongMax - pitAlongMin) * 0.12);
            const stallStart = pitAlongMin + stallPad;
            const stallEnd = pitAlongMax - stallPad;
            const midAlong = (stallStart + stallEnd) * 0.5;
            const baseStallAlong = stallStart + (stallIdx / 9) * (stallEnd - stallStart);
            const transitLat = pitSide * pitTransitLatDist;
            const stallLat = pitSide * pitStallLatDist;
            const pitWallEntryAlong = pitAlongMin;
            const pitEndClearAlong = pitAlongMax + 1.5;
            let pitMotion = pitMotionMap.get(car.driverId);
            const stallAlong =
              baseStallAlong - (pitMotion?.queueBackMeters ?? targetQueueMeters);
            const sampleSlopeY = (alongVal: number) =>
              pitStraightMidY + (alongVal - midAlong) * pitStraightSlopePerUnit + 0.34;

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
                  queueBackMeters: targetQueueMeters,
                  customS: 0,
                };
                pitMotionMap.set(car.driverId, pitMotion);
              }
              pitMotion.queueBackMeters = THREE.MathUtils.lerp(
                pitMotion.queueBackMeters,
                targetQueueMeters,
                1 - Math.exp(-5.0 * frameDelta * speedScale)
              );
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
              const decelStartAlong = Math.min(pitWallEntryAlong - 6.5, Math.max(startAlong, pitWallEntryAlong - 20.5));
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

              const basePitY = sampleSlopeY(alongFromOrigin);
              const pitYBlend = THREE.MathUtils.clamp((alongFromOrigin - (pitWallEntryAlong - 6.5)) / 8.0, 0, 1);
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
                  startCenterPt: pitStraightOrigin.clone().addScaledVector(pitStraightTan, baseStallAlong),
                  lateral: stallLat,
                  exitSimSec: 0,
                  queueBackMeters: 0,
                  customS: 0,
                };
                pitMotionMap.set(car.driverId, pitMotion);
                prevCarPosMap.delete(car.driverId);
              }
              pitMotion.exitSimSec += frameDelta * speedScale;
              const prog = car.trackProgress >= 0.5 ? 0 : car.trackProgress;
              const exitSpan = Math.max(0.02, pitExitU - pitMotion.startProg);
              const exitT = THREE.MathUtils.clamp(
                (prog - pitMotion.startProg) / Math.max(0.02, Math.max(exitSpan, 0.08 - pitMotion.startProg)),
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
              const pastPitWall = alongFromOrigin >= pitEndClearAlong;
              if (pastPitWall) {
                pitLimiterActiveSet.delete(car.driverId);
                const mergeAlpha = 1 - Math.exp(-2.2 * frameDelta * speedScale);
                pitMotion.lateral = THREE.MathUtils.lerp(pitMotion.lateral, 0, mergeAlpha);
                const accelT = THREE.MathUtils.clamp((alongFromOrigin - pitEndClearAlong) / 28.0, 0, 1);
                car.speedKmh = Math.round(THREE.MathUtils.lerp(80, 220, accelT));
              } else {
                pitLimiterActiveSet.add(car.driverId);
                const pullOutT = THREE.MathUtils.clamp((alongFromOrigin - baseStallAlong) / 5.5, 0, 1);
                const smoothPullOut = pullOutT * pullOutT * (3 - 2 * pullOutT);
                pitMotion.lateral = THREE.MathUtils.lerp(stallLat, transitLat, smoothPullOut);
                car.speedKmh = 80;
              }

              _side.crossVectors(_up, _nextTan).normalize();
              _pitLatDir.copy(pitStraightRight).lerp(_sampleFront.set(-_side.x, 0, -_side.z), exitT).normalize();
              _carPos.copy(_pitCenterPt).addScaledVector(_pitLatDir, pitMotion.lateral);

              const basePitY = sampleSlopeY(alongFromOrigin);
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
                  queueBackMeters: targetQueueMeters,
                  customS: 0,
                };
                pitMotionMap.set(car.driverId, pitMotion);
              } else {
                pitMotion.lateral = stallLat;
                pitMotion.exitSimSec = 0;
                pitMotion.queueBackMeters = THREE.MathUtils.lerp(
                  pitMotion.queueBackMeters,
                  targetQueueMeters,
                  1 - Math.exp(-5.0 * frameDelta * speedScale)
                );
              }
              const qAlong = baseStallAlong - pitMotion.queueBackMeters;
              const wx = pitStraightOrigin.x + pitStraightTan.x * qAlong + pitStraightRight.x * stallLat;
              const wz = pitStraightOrigin.z + pitStraightTan.z * qAlong + pitStraightRight.z * stallLat;
              const bakedY =
                pitMotion.queueBackMeters < 0.1
                  ? (pitStallHeights[stallIdx] ?? sampleSlopeY(qAlong))
                  : sampleSlopeY(qAlong);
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
              _carPos.set(_pt.x - _tan.x * targetQueueMeters, Y_CARS, _pt.z - _tan.z * targetQueueMeters);
            }
          }
        } else {
          pitMotionMap.delete(car.driverId);
          pitLimiterActiveSet.delete(car.driverId);
          const u = ((car.trackProgress % 1) + 1) % 1;
          const uAhead = (u + 0.005) % 1;
          activeCurve.getPointAt(u, _pt);
          activeCurve.getTangentAt(u, _tan).normalize();
          activeCurve.getTangentAt(uAhead, _nextTan).normalize();
          _tan.add(_nextTan).normalize();
          _side.crossVectors(_up, _tan).normalize();

          // Strict single-file clean line, side-by-side ONLY on overtake attempt, clamped inside asphalt
          const gridSlot = gridSlotMap.get(car.driverId) ?? idx;
          const avoidTargetLat = avoidLatMap.get(car.driverId);
          const isOpeningStraightGrid =
            curSession === 'RACE' &&
            (!raceStarted ||
              (car.lap === 1 &&
                car.trackProgress < 0.038 &&
                evalCornerBrakeFactorAtU(u, 1.0) >= 0.82));
          let targetLateral = 0;
          if (isOpeningStraightGrid) {
            targetLateral =
              avoidTargetLat ??
              getGridSlotPlacement(gridSlot, totalTrackLength, trackHalfWidth).lateralOffset;
          } else if (avoidTargetLat !== undefined) {
            targetLateral = avoidTargetLat;
          } else {
            // Alone / single-file: hold strictly dead-center (zero autonomous weaving or apex drift)
            targetLateral = 0;
          }
          const carBoundsNow = getLateralBoundsAtU(u);
          targetLateral = THREE.MathUtils.clamp(targetLateral, carBoundsNow.minLat, carBoundsNow.maxLat);

          const prevLat = car.smoothLateral ?? targetLateral;
          const mergingFromPit =
            avoidTargetLat === undefined &&
            (prevLat < carBoundsNow.minLat - 0.2 || prevLat > carBoundsNow.maxLat + 0.2);
          const maxLateralSpeed = 2.8; // m/s gentle, progressive lane-change curve
          const latDiff = targetLateral - prevLat;
          const inDeadZone = !mergingFromPit && Math.abs(latDiff) < 0.12;
          let nextLat: number;
          if (curSession === 'RACE' && !raceStarted) {
            nextLat = targetLateral;
            smoothedLateralVelMap.set(car.driverId, 0);
          } else if (inDeadZone) {
            // Dead-zone: hold lateral position & zero lateral velocity so straight-line cars glide like on rails
            nextLat = prevLat;
            smoothedLateralVelMap.set(car.driverId, 0);
          } else {
            const latAlpha = mergingFromPit
              ? 1 - Math.exp(-2.2 * Math.max(1, speed) * frameDelta)
              : 1 - Math.exp(-2.2 * frameDelta);
            const desiredLat = THREE.MathUtils.lerp(prevLat, targetLateral, latAlpha);
            const maxStep = mergingFromPit
              ? maxLateralSpeed * Math.max(1, speed) * frameDelta
              : maxLateralSpeed * frameDelta;
            nextLat = prevLat + THREE.MathUtils.clamp(desiredLat - prevLat, -maxStep, maxStep);
            const rawLatVel = frameDelta > 1e-4 ? (nextLat - prevLat) / frameDelta : 0;
            const prevSmoothedLatVel = smoothedLateralVelMap.get(car.driverId) ?? 0;
            const velAlpha = 1 - Math.exp(-5.0 * frameDelta);
            smoothedLateralVelMap.set(
              car.driverId,
              THREE.MathUtils.lerp(prevSmoothedLatVel, rawLatVel, velAlpha)
            );
          }
          car.smoothLateral = mergingFromPit
            ? nextLat
            : THREE.MathUtils.clamp(nextLat, carBoundsNow.minLat, carBoundsNow.maxLat);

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

        const entryU = ((car.trackProgress % 1) + 1) % 1;
        frameCarEntries.push({
          car,
          idx,
          handle,
          badge,
          pos: _carPos.clone(),
          tan: _tan.clone(),
          basePt: _pt.clone(),
          baseSide: _side.clone(),
          u: entryU,
          s: entryU * totalTrackLength,
          lateral: car.smoothLateral ?? 0,
          wasConstrained: false,
        });
      });

      // Single unified longitudinal/lateral solver prior to final 3D mesh sync (zero post-sync Euclidean teleports)
      if (!isPreStartGrid && frameCarEntries.length > 1) {
        const minLongitudinalGap = carLength * 1.12;
        const behindTriggerDist = minLongitudinalGap * 0.55;
        const checkRangeLong = minLongitudinalGap * 1.5;
        const halfTrackLen = totalTrackLength * 0.5;

        const onTrackSorted = frameCarEntries
          .filter((e) => !e.car.inPitLane && !e.car.retired)
          .sort((a, b) => a.s - b.s);

        const activeCount = onTrackSorted.length;
        if (activeCount > 1) {
          // Order strictly from pack leader backwards across the 0 <-> totalTrackLength start/finish wrap
          let packLeaderIdx = 0;
          let maxRingGap = -1;
          for (let i = 0; i < activeCount; i++) {
            const next = onTrackSorted[(i + 1) % activeCount];
            let gap = next.s - onTrackSorted[i].s;
            if (gap < 0) gap += totalTrackLength;
            if (gap > maxRingGap) {
              maxRingGap = gap;
              packLeaderIdx = i;
            }
          }

          const orderedCars: FrameCarEntry[] = new Array(activeCount);
          for (let k = 0; k < activeCount; k++) {
            orderedCars[k] = onTrackSorted[(packLeaderIdx - k + activeCount) % activeCount];
          }

          const longConstrainedSet = new Set<string>();
          const latConstrainedSet = new Set<string>();

          for (let iter = 0; iter < 5; iter++) {
            for (let bIdx = 1; bIdx < activeCount; bIdx++) {
              const carB = orderedCars[bIdx];
              for (let aIdx = 0; aIdx < bIdx; aIdx++) {
                const carA = orderedCars[aIdx];

                let dLong = carA.s - carB.s;
                if (dLong > halfTrackLen) dLong -= totalTrackLength;
                if (dLong < -halfTrackLen) dLong += totalTrackLength;

                if (dLong < -behindTriggerDist || dLong > checkRangeLong) continue;

                const pairCf = Math.min(
                  evalCornerBrakeFactorAtU(carA.u, 1.0),
                  evalCornerBrakeFactorAtU(carB.u, 1.0)
                );
                const pairBoundsA = getLateralBoundsAtU(carA.u, pairCf);
                const pairBoundsB = getLateralBoundsAtU(carB.u, pairCf);
                const pairMinLat = Math.max(pairBoundsA.minLat, pairBoundsB.minLat);
                const pairMaxLat = Math.min(pairBoundsA.maxLat, pairBoundsB.maxLat);
                const requiredLatSep = getRequiredLateralSepForFactor(pairCf);
                const dLat = Math.abs(carA.lateral - carB.lateral);

                // Case 1: Cars are already side-by-side (|dLong| <= minLongitudinalGap * 0.55)
                // NEVER push cars backwards mid-overtake; keep them laterally separated instead.
                if (Math.abs(dLong) <= behindTriggerDist) {
                  if (dLat < requiredLatSep) {
                    const stateA = overtakeLaneMap.get(carA.car.driverId);
                    const stateB = overtakeLaneMap.get(carB.car.driverId);
                    let signA: -1 | 1;
                    if (Math.abs(carA.lateral - carB.lateral) > 0.08) {
                      signA = carA.lateral < carB.lateral ? -1 : 1;
                    } else if (stateA?.overtakeSide && !stateB?.overtakeSide) {
                      signA = stateA.overtakeSide === -1 ? -1 : 1;
                    } else if (stateB?.overtakeSide && !stateA?.overtakeSide) {
                      signA = stateB.overtakeSide === -1 ? 1 : -1;
                    } else {
                      signA = carA.car.driverId < carB.car.driverId ? -1 : 1;
                    }
                    const signB: -1 | 1 = signA === -1 ? 1 : -1;

                    const halfReq = requiredLatSep * 0.5;
                    const midMin = Math.min(0, pairMinLat + halfReq);
                    const midMax = Math.max(0, pairMaxLat - halfReq);
                    const midLat = THREE.MathUtils.clamp((carA.lateral + carB.lateral) * 0.5, midMin, midMax);

                    carA.lateral = THREE.MathUtils.clamp(midLat + signA * halfReq, pairMinLat, pairMaxLat);
                    carB.lateral = THREE.MathUtils.clamp(midLat + signB * halfReq, pairMinLat, pairMaxLat);
                    latConstrainedSet.add(carA.car.driverId);
                    latConstrainedSet.add(carB.car.driverId);
                  }
                  continue;
                }

                // Case 2: carB is genuinely behind carA's rear (dLong > minLongitudinalGap * 0.55)
                if (dLat < requiredLatSep && dLong < minLongitudinalGap) {
                  let newS = carA.s - minLongitudinalGap;
                  if (newS < 0) newS += totalTrackLength;
                  carB.s = newS % totalTrackLength;
                  carB.u = carB.s / totalTrackLength;
                  carB.wasConstrained = true;
                  longConstrainedSet.add(carB.car.driverId);
                }
              }
            }
          }

          // Recompute exact 3D spline positions & sync tracking for any car adjusted by the unified solver
          for (let ci = 0; ci < activeCount; ci++) {
            const entry = orderedCars[ci];
            const didLong = longConstrainedSet.has(entry.car.driverId);
            const didLat = latConstrainedSet.has(entry.car.driverId);
            if (!didLong && !didLat) continue;

            if (didLong) {
              const rawU = ((entry.car.trackProgress % 1) + 1) % 1;
              let dU = entry.u - rawU;
              if (dU > 0.5) dU -= 1;
              if (dU < -0.5) dU += 1;
              if (dU < 0) {
                let nextProg = entry.car.trackProgress + dU;
                if (nextProg < 0 && entry.car.lap > 1) {
                  entry.car.lap -= 1;
                  nextProg += 1;
                }
                entry.car.trackProgress = nextProg;
              }
            }

            const entryBounds = getLateralBoundsAtU(entry.u);
            entry.car.smoothLateral = THREE.MathUtils.clamp(
              entry.lateral,
              entryBounds.minLat,
              entryBounds.maxLat
            );
            const uAhead = (entry.u + 0.005) % 1;
            activeCurve.getPointAt(entry.u, entry.basePt);
            activeCurve.getTangentAt(entry.u, entry.tan).normalize();
            activeCurve.getTangentAt(uAhead, _nextTan).normalize();
            entry.tan.add(_nextTan).normalize();
            entry.baseSide.crossVectors(_up, entry.tan).normalize();
            entry.pos.copy(entry.basePt).addScaledVector(entry.baseSide, entry.car.smoothLateral);
            if (activeGlb) {
              entry.pos.y = entry.basePt.y;
              carGroundYCache.set(entry.car.driverId, entry.basePt.y);
            } else {
              entry.pos.y = Y_CARS;
            }
          }
        }
      }

      // Final mesh placement, orientation, steering/suspension rig, and VFX pass
      for (let fi = 0; fi < frameCarEntries.length; fi++) {
        const entryF = frameCarEntries[fi];
        const { car, idx, handle, badge, wasConstrained } = entryF;
        _carPos.copy(entryF.pos);
        _tan.copy(entryF.tan);

        // Orient car nose directly along instantaneous spline tangent + inward corner yaw + dead-zoned lateral angle
        const isStationary = isPreStartGrid || (car.inPitLane && car.pitPhase === 'STOPPED');
        const didMoveThisFrame = !isStationary && speed > 0 && car.speedKmh > 1;
        if (!car.inPitLane && !car.retired) {
          activeCurve.getTangentAt(entryF.u, _tan).normalize();
          if (didMoveThisFrame) {
            const latVel = wasConstrained ? 0 : (smoothedLateralVelMap.get(car.driverId) ?? 0);
            const forwardSpeed = Math.max(4.0, car.currentSpeed || car.speedKmh / 3.6);
            const latYaw = Math.abs(latVel) > 1e-4 ? Math.atan2(latVel, forwardSpeed) : 0;
            const yawCurvNear = sampleSignedCurvature(activeCurve, entryF.u, 0.008);
            const yawCurvFar = sampleSignedCurvature(activeCurve, entryF.u + 0.008, 0.012);
            const yawSignedCurv = yawCurvNear * 0.65 + yawCurvFar * 0.35;
            // Positive curvature turns LEFT (+_up); rotate nose cleanly toward the inside apex
            const cornerYaw = THREE.MathUtils.clamp(yawSignedCurv * 0.42, -0.18, 0.18);
            const yawAngle = THREE.MathUtils.clamp(latYaw + cornerYaw, -0.34, 0.34);
            if (Math.abs(yawAngle) > 1e-4) {
              _tan.applyAxisAngle(_up, yawAngle).normalize();
            }
          }
        } else {
          smoothedLateralVelMap.set(car.driverId, 0);
        }
        const prevPos = prevCarPosMap.get(car.driverId);
        if (prevPos) {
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
          const rotAlpha = 1 - Math.exp(-20.0 * frameDelta);
          handle.group.quaternion.slerp(_targetQuat, rotAlpha);
        }

        // Front wheel steering (±24° / ±0.42 rad) + chassis suspension pitch & roll dynamics
        const rig = carRigs.get(car.driverId);
        if (rig) {
          const curLat = car.smoothLateral ?? 0;
          const lateralDelta = curLat - rig.prevLateral;
          rig.prevLateral = curLat;

          const speedDeltaKmh = car.speedKmh - rig.prevSpeedKmh;
          rig.prevSpeedKmh = car.speedKmh;

          const dtSafe = Math.max(0.004, frameDelta);
          const isStaticCar = isPreStartGrid || (car.inPitLane && car.pitPhase === 'STOPPED') || !didMoveThisFrame;

          let targetSteer = 0;
          let targetRoll = 0;
          let targetPitch = 0;

          if (!isStaticCar) {
            const uNow = ((car.trackProgress % 1) + 1) % 1;
            const curveNear = sampleSignedCurvature(activeCurve, uNow, 0.009);
            const curveFar = sampleSignedCurvature(activeCurve, uNow + 0.010, 0.012);
            const signedCurv = car.inPitLane
              ? curveNear * 0.45
              : curveNear * 0.65 + curveFar * 0.35;

            // Combine upcoming track curvature with real lateral displacement velocity (lateralDelta)
            const latVelPerSec = lateralDelta / dtSafe;
            const fwdSpeedEst = Math.max(12, car.currentSpeed || (car.speedKmh / 3.6) || 28);
            const lateralSteer = Math.atan2(latVelPerSec, fwdSpeedEst) * 1.15;
            const curvSteer = signedCurv * 1.75;
            targetSteer = THREE.MathUtils.clamp(curvSteer + lateralSteer, -MAX_STEER_RAD, MAX_STEER_RAD);

            // Body roll leans toward the outside of the corner (up to ±3.5°, scaled by speed)
            const speedLoad = THREE.MathUtils.clamp(car.speedKmh / 185, 0.15, 1.15);
            const rawRoll = (signedCurv * 0.075 + (targetSteer / MAX_STEER_RAD) * 0.025) * speedLoad;
            targetRoll = THREE.MathUtils.clamp(rawRoll, -MAX_ROLL_RAD, MAX_ROLL_RAD);

            // Body pitch: nose dives down (+X) in braking zones, squats nose up (-X) accelerating on exits
            if (!car.inPitLane) {
              const simDtSafe = dtSafe * Math.max(0.5, speed);
              const accelKmhPerSec = speedDeltaKmh / simDtSafe;
              activeCurve.getTangentAt(uNow, _tanBehind);
              activeCurve.getTangentAt((uNow + 0.014) % 1, _tanMid);
              const brakeAhead = THREE.MathUtils.clamp(
                getHorizontalTurnAngle(_tanBehind, _tanMid) / 0.48,
                0,
                1
              );
              // Braking dive when decelerating or approaching heavy turn; squat when accelerating out
              const accelPitch = THREE.MathUtils.clamp(
                -accelKmhPerSec / 1400,
                -MAX_PITCH_ACCEL_RAD,
                MAX_PITCH_BRAKE_RAD
              );
              const cornerDive = brakeAhead * MAX_PITCH_BRAKE_RAD * 0.45 * speedLoad;
              targetPitch = THREE.MathUtils.clamp(
                accelPitch + cornerDive * (accelKmhPerSec <= 18 ? 1 : 0.2),
                -MAX_PITCH_ACCEL_RAD,
                MAX_PITCH_BRAKE_RAD
              );
            }
          }

          if (speed > 0 || isPreStartGrid || (car.inPitLane && car.pitPhase === 'STOPPED')) {
            const steerAlpha = 1 - Math.exp(-20.0 * frameDelta);
            const suspAlpha = 1 - Math.exp(-9.0 * frameDelta);
            rig.steerAngle = THREE.MathUtils.lerp(rig.steerAngle, targetSteer, steerAlpha);
            rig.roll = THREE.MathUtils.lerp(rig.roll, targetRoll, suspAlpha);
            rig.pitch = THREE.MathUtils.lerp(rig.pitch, targetPitch, suspAlpha);
          }

          rig.frontLeftPivot.rotation.y = rig.steerAngle;
          rig.frontRightPivot.rotation.y = rig.steerAngle;
          rig.bodyPivot.rotation.set(rig.pitch, 0, rig.roll);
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

        // Track last on-track spline position for DNF dust/parking placement
        if (!car.inPitLane && !isPreStartGrid) {
          const uLast = ((car.trackProgress % 1) + 1) % 1;
          const cached = lastCarTrackPosMap.get(car.driverId);
          if (cached) {
            cached.u = uLast;
            cached.pos.copy(_carPos);
            cached.tan.copy(_tan);
          } else {
            lastCarTrackPosMap.set(car.driverId, {
              u: uLast,
              pos: _carPos.clone(),
              tan: _tan.clone(),
            });
          }
        }

        // Race-event VFX (active cars only, paused cleanly when speed === 0)
        if (speed > 0 && !isPreStartGrid && !(car.inPitLane && car.pitPhase === 'STOPPED')) {
          // 1. Rare glowing orange-gold micro-sparks (prob < 0.015/frame): ONLY in < 6.0m close duels or high-speed kerbs
          if (!car.inPitLane && Math.random() < 0.014) {
            let isCloseDuel = false;
            if (car.speedKmh > 95) {
              for (let oi = 0; oi < frameCarEntries.length; oi++) {
                if (oi === fi) continue;
                const other = frameCarEntries[oi];
                if (other.car.inPitLane || other.car.retired) continue;
                const dx = other.pos.x - _carPos.x;
                const dz = other.pos.z - _carPos.z;
                if (dx * dx + dz * dz < 36.0) {
                  isCloseDuel = true;
                  break;
                }
              }
            }
            let isHighSpeedKerb = false;
            if (!isCloseDuel && car.speedKmh > 215) {
              const uSpark = ((car.trackProgress % 1) + 1) % 1;
              const safeLatSpark = getSafeLateralForFactor(evalCornerBrakeFactorAtU(uSpark, 1.0));
              if (
                Math.abs(car.smoothLateral ?? 0) >= Math.max(0.85, safeLatSpark * 0.42) &&
                Math.abs(sampleSignedCurvature(activeCurve, uSpark, 0.012)) > 0.08
              ) {
                isHighSpeedKerb = true;
              }
            }
            if (isCloseDuel || isHighSpeedKerb) {
              const sparkCount = Math.random() < 0.3 ? 2 : 1;
              const rx = -_tan.z;
              const rz = _tan.x;
              for (let sp = 0; sp < sparkCount; sp++) {
                const sideSpread = (Math.random() - 0.5) * (isCloseDuel ? 1.5 : 0.75);
                const rearOff = 0.7 + Math.random() * 1.2;
                sparksPool.spawn(
                  _carPos.x - _tan.x * rearOff + rx * sideSpread,
                  _carPos.y + 0.12 + Math.random() * 0.08,
                  _carPos.z - _tan.z * rearOff + rz * sideSpread,
                  -_tan.x * (9 + Math.random() * 6) + rx * (Math.random() - 0.5) * 2.2,
                  1.0 + Math.random() * 1.8,
                  -_tan.z * (9 + Math.random() * 6) + rz * (Math.random() - 0.5) * 2.2,
                  0.14 + Math.random() * 0.12
                );
              }
            }
          }

          // 2. Light grey/white engine cover smoke when any component reliability < 25%
          const minPartHealth = car.partHealth
            ? Math.min(...Object.values(car.partHealth))
            : car.carCondition;
          if (minPartHealth < 25 && Math.random() < 0.65) {
            smokePool.spawn(
              _carPos.x - _tan.x * 0.85 + (Math.random() - 0.5) * 0.45,
              _carPos.y + 0.82 + Math.random() * 0.2,
              _carPos.z - _tan.z * 0.85 + (Math.random() - 0.5) * 0.45,
              -_tan.x * (2.5 + Math.random() * 2.5) + (Math.random() - 0.5) * 0.8,
              1.6 + Math.random() * 1.7,
              -_tan.z * (2.5 + Math.random() * 2.5) + (Math.random() - 0.5) * 0.8,
              0.7 + Math.random() * 0.6
            );
          }
        }
      }
      frameCounter++;

      // Update lightweight GPU particle pools
      if (speed > 0) {
        sparksPool.update(frameDelta, -14.0, 2.2);
        smokePool.update(frameDelta, 0.35, 1.3);
        dustPool.update(frameDelta, -1.6, 1.8);
      }

      // 3D Silver Safety Car sedan (real SC only — never VSC) leading ahead of the race leader
      const scType = simCtxRef.current.scType;
      const realScActive =
        curSession === 'RACE' &&
        safetyCarActiveRef.current &&
        (scType === 'SC' || scType === undefined);
      if (realScActive) {
        const wasScHidden = !scHandle.group.visible;
        scHandle.group.visible = true;
        const scT = raceLeaderCar
          ? (((raceLeaderCar.trackProgress + 16 / totalTrackLength) % 1) + 1) % 1
          : ((safetyCarProgressRef.current % 1) + 1) % 1;
        safetyCarProgressRef.current = scT;
        activeCurve.getPointAt(scT, _pt);
        activeCurve.getTangentAt(scT, _tan).normalize();
        const scY = activeGlb ? _pt.y : Y_CARS;
        scHandle.group.position.set(_pt.x, scY, _pt.z);
        _lookTarget.copy(_pt).add(_tan).setY(scY + _tan.y);
        _lookMat.lookAt(_lookTarget, scHandle.group.position, _up);
        _targetQuat.setFromRotationMatrix(_lookMat);
        if (wasScHidden) {
          scHandle.group.quaternion.copy(_targetQuat);
        } else {
          scHandle.group.quaternion.slerp(_targetQuat, 1 - Math.exp(-10.0 * frameDelta));
        }

        // Alternate flashing amber roof beacons + center white strobe
        const flashPhase = Math.floor(now * 0.011) % 2;
        scHandle.leftAmberMat.emissiveIntensity = flashPhase === 0 ? 4.2 : 0.15;
        scHandle.rightAmberMat.emissiveIntensity = flashPhase === 1 ? 4.2 : 0.15;
        scHandle.centerWhiteMat.emissiveIntensity = Math.sin(now * 0.025) > 0.65 ? 3.5 : 0.2;

        const scSpin = speed > 0 ? 2.4 * frameDelta * Math.max(1, speed) * 4.5 : 0;
        for (let w = 0; w < scHandle.wheels.length; w++) {
          scHandle.wheels[w].rotation.x += scSpin;
        }
      } else {
        scHandle.group.visible = false;
      }

      if (waterMat) {
        waterMat.roughness = 0.1 + Math.sin(now * 0.0012) * 0.025;
      }

      // 4 Exact TV Broadcast Cameras relative to followed car basis: forward = tangent, right = (-tangent.z, 0, tangent.x)
      const selectedMode = cameraModeRef.current;
      const customFollowCar = followDriverIdRef.current
        ? ((cars.find((c) => c.driverId === followDriverIdRef.current) as RaceCarTelemetry | undefined) ?? null)
        : null;
      const followedSlotCar = (
        selectedMode === 'OVERVIEW' || selectedMode === 'PIT_ZOOM'
          ? null
          : customFollowCar
            ? customFollowCar
            : selectedMode === 'P1'
              ? p1Car
              : selectedMode === 'P2'
                ? p2Car
                : selectedMode === 'MEDIA'
                  ? activeFollowSlotRef.current === 2
                    ? p2Car
                    : p1Car
                  : null
      ) as RaceCarTelemetry | null;
      const isCarInPit = (c: RaceCarTelemetry | null | undefined): boolean =>
        Boolean(c && (c.inPitLane || c.pitPhase !== 'NONE'));
      const followedIsInPit = isCarInPit(followedSlotCar);
      const effectiveMode: BroadcastCameraMode =
        selectedMode === 'PIT_ZOOM' ||
        followedIsInPit ||
        (!customFollowCar &&
          curSession === 'RACE' &&
          selectedMode === 'MEDIA' &&
          isCarInPit(activePitPlayerCar))
          ? 'PIT_ZOOM'
          : selectedMode;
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
        // Anchor on-track broadcast camera strictly to track centerline & smoothed forward tangent (zero lateral sway)
        const targetCar = cars.find((c) => c.driverId === drvId);
        const uCenter = (((targetCar?.trackProgress ?? 0) % 1) + 1) % 1;
        activeCurve.getPointAt(uCenter, _camCenterPt);
        activeCurve.getTangentAt(uCenter, _camCenterTan);
        const centerY = activeGlb ? _camCenterPt.y : obj.position.y;
        const lenXZ = Math.hypot(_camCenterTan.x, _camCenterTan.z) || 1;
        _camForward.set(_camCenterTan.x / lenXZ, 0, _camCenterTan.z / lenXZ);

        if (!smoothCamForwardInit || !smoothCamCenterInit || lastSmoothCamDriverId !== drvId) {
          _smoothCamForward.copy(_camForward);
          _smoothCamCenterPt.copy(_camCenterPt);
          smoothCamForwardInit = true;
          smoothCamCenterInit = true;
          lastSmoothCamDriverId = drvId;
        } else {
          const fwdAlpha = 1 - Math.exp(-3.5 * frameDelta);
          const posAlpha = 1 - Math.exp(-5.0 * frameDelta);
          _smoothCamForward.lerp(_camForward, fwdAlpha).normalize();
          _smoothCamCenterPt.lerp(_camCenterPt, posAlpha);
        }

        const fx = _smoothCamForward.x;
        const fz = _smoothCamForward.z;
        const rx = -fz;
        const rz = fx;
        _desiredCamPos.set(
          _smoothCamCenterPt.x - fx * backDist + rx * rightDist,
          (activeGlb ? _smoothCamCenterPt.y : centerY) + height,
          _smoothCamCenterPt.z - fz * backDist + rz * rightDist
        );
        _lookTarget.set(
          _smoothCamCenterPt.x + fx * lookAhead,
          (activeGlb ? _smoothCamCenterPt.y : centerY) + lookY,
          _smoothCamCenterPt.z + fz * lookAhead
        );
      };

      if (effectiveMode === 'PIT_ZOOM') {
        targetFov = 44;
        const pitCar = (
          followedIsInPit && followedSlotCar
            ? followedSlotCar
            : (activePitPlayerCar as RaceCarTelemetry | null) ??
              (activeFollowSlotRef.current === 2 ? p2Car : p1Car)
        ) as RaceCarTelemetry | null;
        if (pitCar) {
          followedDriverId = pitCar.driverId;
          followedObj = carHandles.get(followedDriverId)?.group ?? null;
        }
        // Almost-perpendicular top-down 3D map view so garage roofs never occlude the car
        const focusPos = followedObj ? followedObj.position : pitBoxPosition;
        const basisTan =
          (followedDriverId ? carTangents.get(followedDriverId) : null) ?? pitBoxForward;
        const lenXZ = Math.hypot(basisTan.x, basisTan.z) || 1;
        const fx = basisTan.x / lenXZ;
        const fz = basisTan.z / lenXZ;
        const rx = -fz;
        const rz = fx;
        _desiredCamPos.set(
          focusPos.x - fx * 1.5 + rx * 0.5,
          focusPos.y + 22.0,
          focusPos.z - fz * 1.5 + rz * 0.5
        );
        _lookTarget.set(focusPos.x, focusPos.y, focusPos.z);
      } else if (effectiveMode === 'MEDIA') {
        targetFov = 44;
        const mediaTargetCar = customFollowCar ?? (activeFollowSlotRef.current === 2 ? p2Car : p1Car);
        if (mediaTargetCar) {
          followedDriverId = (mediaTargetCar as RaceCarTelemetry).driverId;
          followedObj = carHandles.get(followedDriverId)?.group ?? null;
        }
        if (followedObj && followedDriverId) {
          const targetCar = mediaTargetCar as RaceCarTelemetry;
          const uCenter = (((targetCar.trackProgress ?? 0) % 1) + 1) % 1;
          activeCurve.getPointAt(uCenter, _camCenterPt);
          activeCurve.getTangentAt(uCenter, _camCenterTan);
          const centerY = activeGlb ? _camCenterPt.y : followedObj.position.y;
          const lenXZ = Math.hypot(_camCenterTan.x, _camCenterTan.z) || 1;
          _camForward.set(_camCenterTan.x / lenXZ, 0, _camCenterTan.z / lenXZ);

          const curSpeed = targetCar.currentSpeed || targetCar.speedKmh / 3.6 || 0;
          if (!smoothCamForwardInit || lastSmoothCamDriverId !== followedDriverId || !prevMediaCarSpeedInit) {
            _smoothCamForward.copy(_camForward);
            _smoothCamCenterPt.copy(_camCenterPt);
            smoothCamForwardInit = true;
            smoothCamCenterInit = true;
            lastSmoothCamDriverId = followedDriverId;
            prevMediaCarSpeed = curSpeed;
            prevMediaCarSpeedInit = true;
            mediaDynamicLongOffset = 0;
          } else {
            const fwdAlpha = 1 - Math.exp(-3.5 * frameDelta);
            _smoothCamForward.lerp(_camForward, fwdAlpha).normalize();
            _smoothCamCenterPt.copy(_camCenterPt);

            const deltaSpeed = speed > 0 ? curSpeed - prevMediaCarSpeed : 0;
            prevMediaCarSpeed = curSpeed;
            const rawTargetOffset = THREE.MathUtils.clamp(deltaSpeed * 2.5, -2.2, 2.2);
            const offsetAlpha = 1 - Math.exp(-6.0 * frameDelta);
            mediaDynamicLongOffset = THREE.MathUtils.lerp(
              mediaDynamicLongOffset,
              rawTargetOffset,
              offsetAlpha
            );
          }

          const fx = _smoothCamForward.x;
          const fz = _smoothCamForward.z;
          const rx = -fz;
          const rz = fx;
          const camLongOffset = 7.5 + mediaDynamicLongOffset;
          const lookLongOffset = 9.0 + mediaDynamicLongOffset;
          _desiredCamPos.set(
            _camCenterPt.x + fx * camLongOffset + rx * MEDIA_CAM_RIGHT,
            (activeGlb ? _camCenterPt.y : centerY) + MEDIA_CAM_HEIGHT,
            _camCenterPt.z + fz * camLongOffset + rz * MEDIA_CAM_RIGHT
          );
          _lookTarget.set(
            _camCenterPt.x + fx * lookLongOffset,
            (activeGlb ? _camCenterPt.y : centerY) + MEDIA_CAM_LOOK_Y,
            _camCenterPt.z + fz * lookLongOffset
          );
        }
      } else if (effectiveMode === 'P1' && (customFollowCar ?? p1Car)) {
        targetFov = 42;
        followedDriverId = ((customFollowCar ?? p1Car) as RaceCarTelemetry).driverId;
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
      } else if (effectiveMode === 'P2' && (customFollowCar ?? p2Car)) {
        targetFov = 42;
        followedDriverId = ((customFollowCar ?? p2Car) as RaceCarTelemetry).driverId;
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

      // Lock camera directly onto the car center throughout pit lane (zero lerp lag),
      // then smoothly blend over 1.5s when returning onto the circuit.
      const currentLockedPitCam = effectiveMode === 'PIT_ZOOM';
      if (currentLockedPitCam) {
        prevFollowedInPit = true;
        pitExitBlendRemaining = 0;
        camera.position.copy(_desiredCamPos);
        _currentLook.copy(_lookTarget);
        camera.lookAt(_currentLook);
      } else {
        if (prevFollowedInPit) {
          prevFollowedInPit = false;
          pitExitBlendRemaining = 1.5;
        }
        if (pitExitBlendRemaining > 0) {
          pitExitBlendRemaining = Math.max(0, pitExitBlendRemaining - frameDelta);
          const exitAlpha = 1 - Math.exp(-5.0 * frameDelta);
          camera.position.lerp(_desiredCamPos, exitAlpha);
          _currentLook.lerp(_lookTarget, exitAlpha);
          camera.lookAt(_currentLook);
        } else if (effectiveMode === 'MEDIA' && followedObj) {
          camera.position.copy(_desiredCamPos);
          _currentLook.copy(_lookTarget);
          camera.lookAt(_currentLook);
        } else if (followedObj) {
          const camInertiaAlpha = 1 - Math.exp(-5.0 * frameDelta);
          camera.position.lerp(_desiredCamPos, camInertiaAlpha);
          _currentLook.lerp(_lookTarget, camInertiaAlpha);
          camera.lookAt(_currentLook);
        } else {
          camera.position.lerp(_desiredCamPos, 1 - Math.exp(-7.5 * frameDelta));
          _currentLook.lerp(_lookTarget, 1 - Math.exp(-10.0 * frameDelta));
          camera.lookAt(_currentLook);
        }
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
      dryTex,
      wetTex,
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
      disposeGridGroup();
      disposeSavedEdgeLinesGroup();
      rebuildSavedEdgeLinesFnRef.current = null;
      if (activeGlb) {
        scene.remove(activeGlb.root);
        activeGlb.dispose();
        activeGlb = null;
      }
      carHandles.forEach((h) => h.dispose());
      carBadges.forEach((b) => b.dispose());
      scHandle.dispose();
      sparksPool.dispose();
      smokePool.dispose();
      dustPool.dispose();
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
    prev.followDriverId === next.followDriverId &&
    prev.sessionMode === next.sessionMode &&
    prev.weather === next.weather &&
    prev.safetyCarActive === next.safetyCarActive
  );
});
