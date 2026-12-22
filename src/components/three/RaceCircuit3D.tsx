import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  Circuit,
  RaceCarTelemetry,
  TireCompound,
  WeatherCondition,
} from '../../types/game';
import { buildFormulaCar, BuiltCarHandle } from '../../utils/carMeshBuilder';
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

export type BroadcastCameraMode = 'OVERVIEW' | 'P1' | 'P2' | 'PIT_ZOOM';

interface RaceCircuit3DProps {
  circuit: Circuit;
  carsRef: React.MutableRefObject<RaceCarTelemetry[]>;
  cameraMode: BroadcastCameraMode;
  weather: WeatherCondition;
  safetyCarActive: boolean;
  safetyCarProgressRef: React.MutableRefObject<number>;
}

const TRACK_WIDTH = 7.0;
const HALF_TRACK = TRACK_WIDTH * 0.5;
const PIT_OFFSET = 7.8; // +side points inward (-Z on main straight)
const CAR_SCALE = 0.45;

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

function buildRibbonGeometry(
  curve: THREE.CatmullRomCurve3,
  segments: number,
  width: number,
  lateralOffset = 0,
  yOffset = 0.05,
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
      indices.push(a, b, c, b, d, c);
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
 * Builds raised 3D beveled curbs strictly along curved sections of the spline.
 */
function buildCurbSegmentsGeometry(
  curve: THREE.CatmullRomCurve3,
  samples: number,
  sideSign: 1 | -1,
  baseOffset: number,
  width: number,
  height: number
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
    isCurved[i] = turn > 0.0022;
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
        inner.x, 0.055, inner.z,
        peak.x, 0.055 + height, peak.z,
        outer.x, 0.04, outer.z
      );
      const v = (k - start) * 0.25;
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

/**
 * Builds sleek vertical metallic guardrail walls along the circuit edges,
 * skipping the pit lane opening on the infield side of the main straight.
 */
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
      a.x, 0.08, a.z,
      a.x, 0.08 + height, a.z,
      b.x, 0.08, b.z,
      b.x, 0.08 + height, b.z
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

function buildDistanceMask(curve: THREE.CatmullRomCurve3, samples = 120): THREE.Vector3[] {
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

  const trunkGeo = new THREE.CylinderGeometry(0.18 * scale, 0.28 * scale, 2.2 * scale, 7);
  geoms.push(trunkGeo);
  const trunk = new THREE.Mesh(trunkGeo, trunkMat);
  trunk.position.y = 1.1 * scale;
  trunk.castShadow = true;
  g.add(trunk);

  const puffs: [number, number, number, number][] = [
    [0, 2.75, 0, 1.35],
    [-0.75, 2.35, 0.45, 0.95],
    [0.72, 2.4, -0.38, 0.92],
    [0.2, 3.15, 0.45, 0.85],
  ];
  puffs.forEach(([px, py, pz, r], idx) => {
    const sg = new THREE.SphereGeometry(r * scale, 10, 8);
    geoms.push(sg);
    const leaf = new THREE.Mesh(sg, leafMats[(seed + idx) % leafMats.length]);
    leaf.position.set(px * scale, py * scale, pz * scale);
    leaf.castShadow = true;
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
    new THREE.Vector3(0.22 * scale, 1.8 * scale, 0.1 * scale),
    new THREE.Vector3(0.35 * scale, 3.8 * scale, 0.18 * scale),
  ]);
  const trunkGeo = new THREE.TubeGeometry(curve, 8, 0.16 * scale, 6, false);
  geoms.push(trunkGeo);
  const trunk = new THREE.Mesh(trunkGeo, trunkMat);
  trunk.castShadow = true;
  g.add(trunk);

  const top = new THREE.Vector3(0.35 * scale, 3.8 * scale, 0.18 * scale);
  const frondGeo = new THREE.BoxGeometry(0.35 * scale, 0.06 * scale, 2.1 * scale);
  geoms.push(frondGeo);

  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const pivot = new THREE.Group();
    pivot.position.copy(top);
    pivot.rotation.y = a;
    const frond = new THREE.Mesh(frondGeo, frondMat);
    frond.position.set(0, -0.15 * scale, 0.9 * scale);
    frond.rotation.x = 0.38;
    frond.castShadow = true;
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
  g.position.set(x, 0.02, z);
  g.rotation.y = rotY;

  const hullShape = new THREE.Shape();
  hullShape.moveTo(0, 5.2 * scale);
  hullShape.quadraticCurveTo(1.7 * scale, 2.6 * scale, 1.6 * scale, -3.8 * scale);
  hullShape.lineTo(-1.6 * scale, -3.8 * scale);
  hullShape.quadraticCurveTo(-1.7 * scale, 2.6 * scale, 0, 5.2 * scale);

  const hullGeo = new THREE.ExtrudeGeometry(hullShape, {
    depth: 1.0 * scale,
    bevelEnabled: true,
    bevelThickness: 0.15 * scale,
    bevelSize: 0.12 * scale,
    bevelSegments: 2,
  });
  hullGeo.rotateX(Math.PI / 2);
  geoms.push(hullGeo);
  const hull = new THREE.Mesh(hullGeo, hullMat);
  hull.position.y = 0.9 * scale;
  hull.castShadow = true;
  g.add(hull);

  const deckGeo = new THREE.BoxGeometry(2.4 * scale, 0.18 * scale, 5.8 * scale);
  geoms.push(deckGeo);
  const deck = new THREE.Mesh(deckGeo, deckMat);
  deck.position.set(0, 1.02 * scale, -0.4 * scale);
  g.add(deck);

  const cabinGeo = new THREE.BoxGeometry(2.1 * scale, 0.95 * scale, 4.2 * scale);
  geoms.push(cabinGeo);
  const cabin = new THREE.Mesh(cabinGeo, hullMat);
  cabin.position.set(0, 1.55 * scale, -0.4 * scale);
  cabin.castShadow = true;
  g.add(cabin);

  const glassGeo = new THREE.BoxGeometry(2.16 * scale, 0.34 * scale, 3.6 * scale);
  geoms.push(glassGeo);
  const glass = new THREE.Mesh(glassGeo, glassMat);
  glass.position.set(0, 1.62 * scale, -0.3 * scale);
  g.add(glass);

  const flyGeo = new THREE.BoxGeometry(1.5 * scale, 0.55 * scale, 2.4 * scale);
  geoms.push(flyGeo);
  const fly = new THREE.Mesh(flyGeo, hullMat);
  fly.position.set(0, 2.25 * scale, -0.9 * scale);
  g.add(fly);

  return g;
}

interface PositionBadgeHandle {
  sprite: THREE.Sprite;
  lastKey: string;
  update: (pos: number, isPlayer: boolean, playerSlot: 1 | 2 | null, teamColor: string, inPit: boolean) => void;
  dispose: () => void;
}

function createCompactPositionBadge(): PositionBadgeHandle {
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
    depthTest: false,
    depthWrite: false,
    sizeAttenuation: true,
  });

  const sprite = new THREE.Sprite(mat);
  sprite.renderOrder = 30;
  // Compact ~text-[9px] px-1 py-0 visual size above scale-0.45 cars
  sprite.scale.set(2.35, 0.98, 1);

  const handle: PositionBadgeHandle = {
    sprite,
    lastKey: '',
    update(pos, isPlayer, playerSlot, teamColor, inPit) {
      const key = `${pos}_${isPlayer ? playerSlot : 'AI'}_${inPit ? 'P' : 'T'}_${teamColor}`;
      if (handle.lastKey === key) return;
      handle.lastKey = key;

      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      const bg = isPlayer
        ? playerSlot === 1
          ? '#f97316'
          : '#0ea5e9'
        : inPit
          ? '#7c2d12'
          : 'rgba(12, 16, 23, 0.88)';
      const border = isPlayer ? '#ffffff' : 'rgba(255,255,255,0.45)';

      ctx.beginPath();
      ctx.roundRect(4, 4, w - 8, h - 8, 8);
      ctx.fillStyle = bg;
      ctx.fill();
      ctx.lineWidth = isPlayer ? 3 : 2;
      ctx.strokeStyle = border;
      ctx.stroke();

      if (!isPlayer) {
        ctx.fillStyle = teamColor;
        ctx.fillRect(10, 10, 6, h - 20);
      }

      ctx.font = '800 22px Inter, system-ui, sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const label = inPit ? 'PIT' : `P${pos}`;
      ctx.fillText(label, isPlayer ? w / 2 : w / 2 + 4, h / 2 + 1);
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
      fog: 0.0022,
      sunCol: 0xdbeafe,
      sunInt: 1.05,
      hemiSky: 0x60a5fa,
      hemiGround: 0x0f172a,
      hemiInt: 0.65,
      exposure: 1.18,
    };
  }
  if (biome === 'DESERT') {
    return {
      bg: isWet ? 0x6b7280 : 0xe9b87a,
      fog: isWet ? 0.003 : 0.0018,
      sunCol: isWet ? 0xe2e8f0 : 0xffc682,
      sunInt: isWet ? 1.2 : 2.35,
      hemiSky: 0xfde68a,
      hemiGround: 0x78350f,
      hemiInt: 0.72,
      exposure: 1.08,
    };
  }
  if (biome === 'HARBOUR') {
    return {
      bg: isWet ? 0x334155 : 0x7dd3fc,
      fog: isWet ? 0.0034 : 0.0014,
      sunCol: isWet ? 0xdbeafe : 0xfff8e7,
      sunInt: isWet ? 1.15 : 2.2,
      hemiSky: 0xbae6fd,
      hemiGround: 0x334155,
      hemiInt: 0.82,
      exposure: 1.08,
    };
  }
  // PARK
  return {
    bg: isWet ? 0x334155 : 0x7fb5d5,
    fog: isWet ? 0.0036 : 0.0016,
    sunCol: isWet ? 0xdbeafe : 0xfff5e0,
    sunInt: isWet ? 1.15 : 2.15,
    hemiSky: 0xbae6fd,
    hemiGround: 0x1e3a1e,
    hemiInt: 0.78,
    exposure: 1.06,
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
const _currentLook = new THREE.Vector3(0, 0, 42);

export default function RaceCircuit3D({
  circuit,
  carsRef,
  cameraMode,
  weather,
  safetyCarActive,
  safetyCarProgressRef,
}: RaceCircuit3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const cameraModeRef = useRef<BroadcastCameraMode>(cameraMode);
  const weatherRef = useRef<WeatherCondition>(weather);
  const safetyCarActiveRef = useRef<boolean>(safetyCarActive);

  const biome: TrackBiome =
    circuit.mapTheme ??
    (circuit.isNight ? 'NIGHT' : 'PARK');

  const envRefs = useRef<{
    scene: THREE.Scene;
    renderer: THREE.WebGLRenderer;
    asphaltMat: THREE.MeshStandardMaterial;
    dryTex: THREE.CanvasTexture;
    wetTex: THREE.CanvasTexture;
    rainSystem: THREE.Points;
    spraySystem: THREE.Points;
    sunLight: THREE.DirectionalLight;
    hemiLight: THREE.HemisphereLight;
  } | null>(null);

  useEffect(() => {
    cameraModeRef.current = cameraMode;
  }, [cameraMode]);

  useEffect(() => {
    safetyCarActiveRef.current = safetyCarActive;
  }, [safetyCarActive]);

  useEffect(() => {
    weatherRef.current = weather;
    const refs = envRefs.current;
    if (!refs) return;

    const isWet =
      weather === WeatherCondition.LIGHT_RAIN ||
      weather === WeatherCondition.HEAVY_RAIN;
    const pal = getBiomePalette(biome, isWet);

    refs.scene.background = new THREE.Color(pal.bg);
    refs.scene.fog = new THREE.FogExp2(pal.bg, pal.fog);
    refs.sunLight.color.set(pal.sunCol);
    refs.sunLight.intensity = pal.sunInt;
    refs.hemiLight.intensity = pal.hemiInt;
    refs.renderer.toneMappingExposure = pal.exposure;

    const glossy = isWet || biome === 'NIGHT';
    refs.asphaltMat.map = isWet ? refs.wetTex : refs.dryTex;
    refs.asphaltMat.roughness = isWet ? 0.14 : biome === 'NIGHT' ? 0.24 : 0.78;
    refs.asphaltMat.metalness = glossy ? 0.36 : 0.08;
    refs.asphaltMat.needsUpdate = true;

    refs.rainSystem.visible = isWet;
    refs.spraySystem.visible = isWet;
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

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = pal.exposure;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(pal.bg);
    scene.fog = new THREE.FogExp2(pal.bg, pal.fog);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    // TV Broadcast Camera: FOV 40° (MM PC broadcast compression)
    const camera = new THREE.PerspectiveCamera(40, width / height, 0.5, 900);
    camera.position.set(0, 26, 64);
    camera.lookAt(0, 0, 42);

    // Lighting tailored per biome
    const hemiLight = new THREE.HemisphereLight(pal.hemiSky, pal.hemiGround, pal.hemiInt);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(pal.sunCol, pal.sunInt);
    // Low golden sunset angle on Desert for long dramatic soft shadows
    if (biome === 'DESERT') sunLight.position.set(-140, 62, 110);
    else if (biome === 'NIGHT') sunLight.position.set(60, 120, 70);
    else sunLight.position.set(95, 115, 85);

    sunLight.castShadow = !isSoftwareGl;
    sunLight.shadow.mapSize.set(2048, 2048);
    sunLight.shadow.camera.left = -135;
    sunLight.shadow.camera.right = 135;
    sunLight.shadow.camera.top = 110;
    sunLight.shadow.camera.bottom = -110;
    sunLight.shadow.camera.near = 20;
    sunLight.shadow.camera.far = 380;
    sunLight.shadow.bias = -0.0005;
    sunLight.shadow.normalBias = 0.03;
    scene.add(sunLight);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const disposables: Array<{ dispose: () => void }> = [];
    const geoms: THREE.BufferGeometry[] = [];
    const trackDisp = <T extends { dispose: () => void }>(d: T): T => {
      disposables.push(d);
      return d;
    };

    // Build closed spline curve
    const pts = circuit.splinePoints.map((p) => new THREE.Vector3(p[0], 0, p[2]));
    const curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal', 0.5);
    const distanceMask = buildDistanceMask(curve, 140);

    // Procedural Biome Ground Plane
    const groundTex = trackDisp(createBiomeGroundTexture(biome, maxAniso));
    const groundGeo = new THREE.PlaneGeometry(760, 760);
    groundGeo.rotateX(-Math.PI / 2);
    geoms.push(groundGeo);
    const groundMat = trackDisp(
      new THREE.MeshStandardMaterial({
        map: groundTex,
        roughness: biome === 'HARBOUR' ? 0.78 : 0.94,
        metalness: biome === 'HARBOUR' ? 0.05 : 0.0,
      })
    );
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.receiveShadow = true;
    scene.add(ground);

    // Procedural Road Ribbon (asphalt + white edge lines + rubber racing groove)
    const dryTex = trackDisp(createTrackAsphaltTexture(false, isNightInit, maxAniso));
    const wetTex = trackDisp(createTrackAsphaltTexture(true, isNightInit, maxAniso));
    const trackGeo = buildRibbonGeometry(curve, 360, TRACK_WIDTH, 0, 0.06, 1);
    geoms.push(trackGeo);
    const asphaltMat = trackDisp(
      new THREE.MeshStandardMaterial({
        map: isWetInit ? wetTex : dryTex,
        roughness: isWetInit ? 0.14 : isNightInit ? 0.24 : 0.78,
        metalness: isWetInit || isNightInit ? 0.36 : 0.08,
      })
    );
    const trackMesh = new THREE.Mesh(trackGeo, asphaltMat);
    trackMesh.receiveShadow = true;
    scene.add(trackMesh);

    // Runoff Zones (gravel / painted high-grip runoff)
    const runoffTex = trackDisp(createRunoffTexture(biome, maxAniso));
    const runoffMat = trackDisp(
      new THREE.MeshStandardMaterial({
        map: runoffTex,
        roughness: biome === 'HARBOUR' || biome === 'NIGHT' ? 0.75 : 0.96,
      })
    );
    const runoffOutGeo = buildRibbonGeometry(curve, 260, 3.3, -(HALF_TRACK + 1.65), 0.032, 1);
    const runoffInGeo = buildRibbonGeometry(curve, 260, 2.2, HALF_TRACK + 1.1, 0.032, 1);
    geoms.push(runoffOutGeo, runoffInGeo);
    const runoffOut = new THREE.Mesh(runoffOutGeo, runoffMat);
    const runoffIn = new THREE.Mesh(runoffInGeo, runoffMat);
    runoffOut.receiveShadow = true;
    runoffIn.receiveShadow = true;
    scene.add(runoffOut, runoffIn);

    // Raised 3D Red/White (or Biome) Curbs strictly along corners
    const curbTex = trackDisp(createCurbBiomeTexture(biome, maxAniso));
    const curbMat = trackDisp(
      new THREE.MeshStandardMaterial({
        map: curbTex,
        roughness: 0.62,
      })
    );
    const curbInGeo = buildCurbSegmentsGeometry(curve, 320, 1, HALF_TRACK - 0.1, 0.85, 0.09);
    const curbOutGeo = buildCurbSegmentsGeometry(curve, 320, -1, HALF_TRACK - 0.1, 0.85, 0.09);
    if (curbInGeo) {
      geoms.push(curbInGeo);
      const m = new THREE.Mesh(curbInGeo, curbMat);
      m.receiveShadow = true;
      scene.add(m);
    }
    if (curbOutGeo) {
      geoms.push(curbOutGeo);
      const m = new THREE.Mesh(curbOutGeo, curbMat);
      m.receiveShadow = true;
      scene.add(m);
    }

    // Metallic Guardrails along both borders (open on infield main straight for pit entry/exit)
    const railMat = trackDisp(
      new THREE.MeshStandardMaterial({
        color: biome === 'NIGHT' ? 0x64748b : 0xb4b8be,
        metalness: 0.72,
        roughness: 0.34,
        side: THREE.DoubleSide,
      })
    );
    const railOutGeo = buildGuardrailGeometry(curve, 220, -1, HALF_TRACK + 3.4, 0.52, false);
    const railInGeo = buildGuardrailGeometry(curve, 220, 1, HALF_TRACK + 2.3, 0.52, true);
    geoms.push(railOutGeo, railInGeo);
    const railOut = new THREE.Mesh(railOutGeo, railMat);
    const railIn = new THREE.Mesh(railInGeo, railMat);
    railOut.castShadow = true;
    railIn.castShadow = true;
    scene.add(railOut, railIn);

    // Start/Finish Checkered Line & 2x10 Staggered Starting Grid Boxes
    const sfPt = curve.getPointAt(0);
    const sfTan = curve.getTangentAt(0).normalize();
    const sfSide = new THREE.Vector3().crossVectors(_up, sfTan).normalize();
    const sfAngle = Math.atan2(sfTan.x, sfTan.z);

    const sfTex = trackDisp(createStartFinishTexture(maxAniso));
    const sfLineGeo = new THREE.PlaneGeometry(TRACK_WIDTH - 0.35, 1.35);
    sfLineGeo.rotateX(-Math.PI / 2);
    geoms.push(sfLineGeo);
    const sfLineMat = trackDisp(new THREE.MeshStandardMaterial({ map: sfTex, roughness: 0.6 }));
    const sfLine = new THREE.Mesh(sfLineGeo, sfLineMat);
    sfLine.position.set(sfPt.x, 0.085, sfPt.z);
    sfLine.rotation.y = sfAngle;
    sfLine.receiveShadow = true;
    scene.add(sfLine);

    // Painted white staggered grid boxes behind the line
    const boxLineMat = trackDisp(new THREE.MeshBasicMaterial({ color: 0xf8fafc }));
    const gridBarFGeo = new THREE.PlaneGeometry(1.4, 0.14);
    gridBarFGeo.rotateX(-Math.PI / 2);
    const gridBarSGeo = new THREE.PlaneGeometry(0.14, 1.1);
    gridBarSGeo.rotateX(-Math.PI / 2);
    geoms.push(gridBarFGeo, gridBarSGeo);

    for (let gIdx = 0; gIdx < 20; gIdx++) {
      const gt = ((0.992 - gIdx * 0.0048) % 1 + 1) % 1;
      const gp = curve.getPointAt(gt);
      const gTan = curve.getTangentAt(gt).normalize();
      const gSide = new THREE.Vector3().crossVectors(_up, gTan).normalize();
      const gLat = gIdx % 2 === 0 ? 1.4 : -1.4;
      const gAngle = Math.atan2(gTan.x, gTan.z);

      const boxGroup = new THREE.Group();
      boxGroup.position.copy(gp).addScaledVector(gSide, gLat).setY(0.082);
      boxGroup.rotation.y = gAngle;

      const front = new THREE.Mesh(gridBarFGeo, boxLineMat);
      front.position.set(0, 0, 0.9);
      const left = new THREE.Mesh(gridBarSGeo, boxLineMat);
      left.position.set(-0.63, 0, 0.35);
      const right = new THREE.Mesh(gridBarSGeo, boxLineMat);
      right.position.set(0.63, 0, 0.35);
      boxGroup.add(front, left, right);
      scene.add(boxGroup);
    }

    // Parallel Pit Lane Built Directly from Track Curve (+side infield side)
    const pitCurvePts: THREE.Vector3[] = [];
    for (let i = 0; i <= 20; i++) {
      const rawT = 0.85 + (i / 20) * 0.29;
      const t = rawT % 1;
      const p = curve.getPointAt(t);
      const tan = curve.getTangentAt(t).normalize();
      const side = new THREE.Vector3().crossVectors(_up, tan).normalize();
      const taper = i < 3 ? i / 3 : i > 17 ? (20 - i) / 3 : 1;
      pitCurvePts.push(p.clone().addScaledVector(side, PIT_OFFSET * taper));
    }
    const pitCurve = new THREE.CatmullRomCurve3(pitCurvePts, false);
    const pitTex = trackDisp(createPitLaneTexture(maxAniso));
    const pitGeo = buildRibbonGeometry(pitCurve, 90, 4.4, 0, 0.055, 1, 0, 1, false);
    geoms.push(pitGeo);
    const pitMat = trackDisp(new THREE.MeshStandardMaterial({ map: pitTex, roughness: 0.72 }));
    const pitMesh = new THREE.Mesh(pitGeo, pitMat);
    pitMesh.receiveShadow = true;
    scene.add(pitMesh);

    // Concrete Pit Wall separating main straight & pit lane
    const pitWallMat = trackDisp(
      new THREE.MeshStandardMaterial({ color: 0xe4e4e7, roughness: 0.72 })
    );
    const pwMid = curve.getPointAt(0.99);
    const pwTan = curve.getTangentAt(0.99).normalize();
    const pwSide = new THREE.Vector3().crossVectors(_up, pwTan).normalize();
    const pwAngle = Math.atan2(pwTan.x, pwTan.z);
    const wallBoxGeo = new THREE.BoxGeometry(0.45, 0.68, 72);
    geoms.push(wallBoxGeo);
    const pitWallMesh = new THREE.Mesh(wallBoxGeo, pitWallMat);
    pitWallMesh.position.copy(pwMid).addScaledVector(pwSide, HALF_TRACK + 0.7).setY(0.34);
    pitWallMesh.rotation.y = pwAngle;
    pitWallMesh.castShadow = true;
    pitWallMesh.receiveShadow = true;
    scene.add(pitWallMesh);

    // Glowing marshal strip atop pit wall
    const ledStripGeo = new THREE.BoxGeometry(0.52, 0.09, 72);
    geoms.push(ledStripGeo);
    const ledStripMat = trackDisp(
      new THREE.MeshBasicMaterial({ color: isNightInit ? 0x38bdf8 : 0xef4444 })
    );
    const ledStrip = new THREE.Mesh(ledStripGeo, ledStripMat);
    ledStrip.position.copy(pitWallMesh.position).setY(0.71);
    ledStrip.rotation.y = pwAngle;
    scene.add(ledStrip);

    // Team Garages Building Block (10 bays) + Player Orange Pit Box
    const pitMidPt = pitCurve.getPointAt(0.5);
    const pitMidTan = pitCurve.getTangentAt(0.5).normalize();
    const pitMidSide = new THREE.Vector3().crossVectors(_up, pitMidTan).normalize();
    const pitAngle = Math.atan2(pitMidTan.x, pitMidTan.z);

    const garageBodyGeo = new THREE.BoxGeometry(5.6, 3.6, 62);
    geoms.push(garageBodyGeo);
    const garageMat = trackDisp(
      new THREE.MeshStandardMaterial({
        color: isNightInit ? 0x1e293b : 0x27272a,
        roughness: 0.45,
        metalness: 0.35,
      })
    );
    const garageMesh = new THREE.Mesh(garageBodyGeo, garageMat);
    garageMesh.position.copy(pitMidPt).addScaledVector(pitMidSide, 5.2).setY(1.8);
    garageMesh.rotation.y = pitAngle;
    garageMesh.castShadow = true;
    garageMesh.receiveShadow = true;
    scene.add(garageMesh);

    const roofTrimGeo = new THREE.BoxGeometry(6.6, 0.42, 64);
    geoms.push(roofTrimGeo);
    const roofTrimMat = trackDisp(
      new THREE.MeshStandardMaterial({ color: 0xf4f4f5, roughness: 0.4 })
    );
    const roofTrim = new THREE.Mesh(roofTrimGeo, roofTrimMat);
    roofTrim.position.copy(pitMidPt).addScaledVector(pitMidSide, 5.0).setY(3.75);
    roofTrim.rotation.y = pitAngle;
    roofTrim.castShadow = true;
    scene.add(roofTrim);

    // 10 illuminated garage doors along pit face
    const doorGeo = new THREE.PlaneGeometry(3.8, 2.2);
    geoms.push(doorGeo);
    const doorColors = [0xdc0000, 0x0600ef, 0x00d2be, 0xff8700, 0x006f62, 0xe11d48, 0x2563eb, 0xf59e0b, 0x10b981, 0x94a3b8];
    for (let g = 0; g < 10; g++) {
      const dMat = trackDisp(
        new THREE.MeshStandardMaterial({
          color: 0x0f172a,
          emissive: doorColors[g],
          emissiveIntensity: isNightInit ? 0.5 : 0.16,
          roughness: 0.4,
        })
      );
      const door = new THREE.Mesh(doorGeo, dMat);
      const zLocal = (g - 4.5) * 5.6;
      door.position
        .copy(pitMidPt)
        .addScaledVector(pitMidSide, 2.38)
        .addScaledVector(pitMidTan, zLocal)
        .setY(1.25);
      door.rotation.y = pitAngle - Math.PI / 2;
      scene.add(door);
    }

    // Highlighted Orange Player Pit Stall Pad
    const stallGeo = new THREE.PlaneGeometry(2.8, 4.2);
    stallGeo.rotateX(-Math.PI / 2);
    geoms.push(stallGeo);
    const stallMat = trackDisp(
      new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.65 })
    );
    const stallPad = new THREE.Mesh(stallGeo, stallMat);
    stallPad.position.set(pitMidPt.x, 0.08, pitMidPt.z);
    stallPad.rotation.y = pitAngle;
    scene.add(stallPad);

    // Overhead Start/Finish Gantry Bridge with Starting Lights
    const gantryGroup = new THREE.Group();
    gantryGroup.position.copy(sfPt);
    gantryGroup.rotation.y = sfAngle;

    const gantryMat = trackDisp(
      new THREE.MeshStandardMaterial({ color: 0x18181b, metalness: 0.72, roughness: 0.3 })
    );
    const pilGeo = new THREE.BoxGeometry(0.55, 5.2, 0.75);
    const beamGeo = new THREE.BoxGeometry(TRACK_WIDTH + 2.4, 1.05, 0.9);
    const lightPodGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.25, 10);
    lightPodGeo.rotateX(Math.PI / 2);
    geoms.push(pilGeo, beamGeo, lightPodGeo);

    [-HALF_TRACK - 0.85, HALF_TRACK + 0.85].forEach((px) => {
      const p = new THREE.Mesh(pilGeo, gantryMat);
      p.position.set(px, 2.6, 0);
      p.castShadow = true;
      gantryGroup.add(p);
    });
    const beam = new THREE.Mesh(beamGeo, gantryMat);
    beam.position.set(0, 5.05, 0);
    beam.castShadow = true;
    gantryGroup.add(beam);

    const startLightMat = trackDisp(
      new THREE.MeshBasicMaterial({ color: 0xef4444 })
    );
    for (let l = -2; l <= 2; l++) {
      const bulb = new THREE.Mesh(lightPodGeo, startLightMat);
      bulb.position.set(l * 0.75, 4.95, -0.5);
      gantryGroup.add(bulb);
    }
    scene.add(gantryGroup);

    // Covered Grandstands flanking the Main Straight (outside side: -side)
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

    const standStepGeo = new THREE.BoxGeometry(5.6, 3.4, 24);
    const canopyGeo = new THREE.BoxGeometry(7.2, 0.35, 25.5);
    geoms.push(standStepGeo, canopyGeo);

    [0.92, 0.985, 0.045].forEach((tStand) => {
      const sPt = curve.getPointAt(tStand);
      const sTan = curve.getTangentAt(tStand).normalize();
      const sSide = new THREE.Vector3().crossVectors(_up, sTan).normalize();
      const sAng = Math.atan2(sTan.x, sTan.z);

      const sg = new THREE.Group();
      sg.position.copy(sPt).addScaledVector(sSide, -(HALF_TRACK + 6.8));
      sg.rotation.y = sAng;

      const body = new THREE.Mesh(standStepGeo, standConcreteMat);
      body.position.y = 1.7;
      body.castShadow = true;
      body.receiveShadow = true;
      sg.add(body);

      const faceGeo = new THREE.PlaneGeometry(23.5, 3.0);
      geoms.push(faceGeo);
      const crowd = new THREE.Mesh(faceGeo, crowdMat);
      crowd.position.set(2.85, 1.85, 0);
      crowd.rotation.y = Math.PI / 2;
      crowd.rotation.z = -0.05;
      sg.add(crowd);

      const roof = new THREE.Mesh(canopyGeo, canopyMat);
      roof.position.set(0.3, 4.45, 0);
      roof.rotation.z = -0.14;
      roof.castShadow = true;
      sg.add(roof);

      scene.add(sg);
    });

    // =========================================================================
    // BIOME-SPECIFIC 3D SCENOGRAPHY (ZERO fake green cones!)
    // =========================================================================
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
      for (let i = 0; i < 240 && placed < 72; i++) {
        const a = (i * 2.39996) % (Math.PI * 2);
        const r = 18 + ((i * 37) % 135);
        const tx = Math.cos(a) * r * 1.18;
        const tz = Math.sin(a) * r * 0.72;
        if (!isFarFromTrack(tx, tz, distanceMask, 16 * 16)) continue;
        // Skip garage/grandstand corridor
        if (Math.abs(tx) < 55 && tz > 20 && tz < 60) continue;
        const sc = 0.85 + (i % 5) * 0.16;
        scene.add(buildMultiSphereTree(tx, tz, sc, trunkMat, leafMats, i, geoms));
        placed++;
      }
    } else if (biome === 'HARBOUR') {
      // Reflective turquoise marina water basin on the eastern/south-eastern waterfront
      const waterGeo = new THREE.PlaneGeometry(520, 260);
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
      waterMesh.position.set(160, 0.02, 160);
      waterMesh.rotation.y = -0.25;
      scene.add(waterMesh);

      const basin2Geo = new THREE.PlaneGeometry(180, 110);
      basin2Geo.rotateX(-Math.PI / 2);
      geoms.push(basin2Geo);
      const basin2 = new THREE.Mesh(basin2Geo, waterMat);
      basin2.position.set(-155, 0.02, 145);
      scene.add(basin2);

      // Stylized white concrete marina piers & 3D yachts
      const pierMat = trackDisp(new THREE.MeshStandardMaterial({ color: 0xe7e5e4, roughness: 0.78 }));
      const hullMat = trackDisp(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.22, metalness: 0.12 }));
      const glassMat = trackDisp(new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.1, metalness: 0.9 }));
      const deckMat = trackDisp(new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.65 }));

      const pierGeo = new THREE.BoxGeometry(36, 0.45, 3.2);
      geoms.push(pierGeo);
      for (let p = 0; p < 3; p++) {
        const pier = new THREE.Mesh(pierGeo, pierMat);
        pier.position.set(18 + p * 34, 0.22, 82);
        pier.rotation.y = Math.PI / 2;
        scene.add(pier);
      }

      const yachtDefs: [number, number, number, number][] = [
        [28, 78, 0.05, 1.3],
        [44, 84, -0.04, 1.5],
        [62, 76, 0.12, 1.2],
        [78, 86, -0.08, 1.6],
        [98, 74, 0.1, 1.4],
        [-115, 108, 0.5, 1.35],
        [-138, 102, 0.42, 1.55],
      ];
      yachtDefs.forEach(([yx, yz, yr, ys]) => {
        scene.add(buildYacht(yx, yz, yr, ys, hullMat, glassMat, deckMat, geoms));
      });

      // Palm trees along promenade
      const pTrunkMat = trackDisp(new THREE.MeshStandardMaterial({ color: 0x7c5c3e, roughness: 0.9 }));
      const pFrondMat = trackDisp(new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.78 }));
      for (let i = 0; i < 24; i++) {
        const px = -92 + i * 8.2;
        const pz = 62;
        scene.add(buildPalmTree(px, pz, 0.9 + (i % 3) * 0.12, pTrunkMat, pFrondMat, geoms));
      }
    } else if (biome === 'NIGHT') {
      // LED Floodlight Towers ringing the circuit
      const poleGeo = new THREE.CylinderGeometry(0.18, 0.28, 14, 8);
      const barGeo = new THREE.BoxGeometry(2.8, 0.75, 0.6);
      geoms.push(poleGeo, barGeo);
      const poleMat = trackDisp(new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.6, roughness: 0.4 }));
      const ledMat = trackDisp(
        new THREE.MeshBasicMaterial({ color: 0xe0f2fe })
      );

      for (let i = 0; i < 18; i++) {
        const t = i / 18;
        const p = curve.getPointAt(t);
        const tan = curve.getTangentAt(t).normalize();
        const side = new THREE.Vector3().crossVectors(_up, tan).normalize();

        const pole = new THREE.Mesh(poleGeo, poleMat);
        pole.position.copy(p).addScaledVector(side, -(HALF_TRACK + 5.6)).setY(7);
        scene.add(pole);

        const bar = new THREE.Mesh(barGeo, ledMat);
        bar.position.copy(pole.position).setY(14.1);
        bar.lookAt(p.x, 0, p.z);
        scene.add(bar);
      }

      // Distant glowing city skyline skyscrapers framing the night track
      const towerMat = trackDisp(
        new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35, metalness: 0.6 })
      );
      const winMat = trackDisp(
        new THREE.MeshBasicMaterial({ color: 0xfde68a, transparent: true, opacity: 0.75 })
      );
      for (let b = 0; b < 26; b++) {
        const a = (b / 26) * Math.PI * 2;
        const r = 148 + (b % 4) * 18;
        const bx = Math.cos(a) * r;
        const bz = Math.sin(a) * r * 0.72;
        const bw = 9 + (b % 4) * 3;
        const bh = 22 + (b % 6) * 9;
        const bGeo = new THREE.BoxGeometry(bw, bh, bw);
        geoms.push(bGeo);
        const tower = new THREE.Mesh(bGeo, towerMat);
        tower.position.set(bx, bh * 0.5, bz);
        scene.add(tower);

        const crownGeo = new THREE.BoxGeometry(bw * 1.02, 0.8, bw * 1.02);
        geoms.push(crownGeo);
        const crown = new THREE.Mesh(crownGeo, winMat);
        crown.position.set(bx, bh - 1.5, bz);
        scene.add(crown);
      }
    } else if (biome === 'DESERT') {
      // Sculpted golden sand dunes around perimeter + oasis palms near paddock
      const duneMat = trackDisp(
        new THREE.MeshStandardMaterial({ color: 0xc99652, roughness: 0.96, metalness: 0 })
      );
      for (let d = 0; d < 18; d++) {
        const a = (d / 18) * Math.PI * 2;
        const r = 152 + (d % 3) * 26;
        const dx = Math.cos(a) * r * 1.15;
        const dz = Math.sin(a) * r * 0.72;
        const duneGeo = new THREE.SphereGeometry(24 + (d % 4) * 8, 16, 10);
        duneGeo.scale(1.6, 0.34, 1.0);
        geoms.push(duneGeo);
        const dune = new THREE.Mesh(duneGeo, duneMat);
        dune.position.set(dx, -2, dz);
        dune.receiveShadow = true;
        scene.add(dune);
      }

      const pTrunkMat = trackDisp(new THREE.MeshStandardMaterial({ color: 0x78502e, roughness: 0.92 }));
      const pFrondMat = trackDisp(new THREE.MeshStandardMaterial({ color: 0x4d7c0f, roughness: 0.84 }));
      for (let i = 0; i < 16; i++) {
        const px = -42 + i * 5.6;
        const pz = 18;
        if (!isFarFromTrack(px, pz, distanceMask, 13 * 13)) continue;
        scene.add(buildPalmTree(px, pz, 0.85, pTrunkMat, pFrondMat, geoms));
      }
    }

    // Rain Particles & Water Spray
    const rainCount = 600;
    const rainPos = new Float32Array(rainCount * 3);
    for (let i = 0; i < rainCount; i++) {
      rainPos[i * 3] = (Math.random() - 0.5) * 90;
      rainPos[i * 3 + 1] = Math.random() * 45;
      rainPos[i * 3 + 2] = (Math.random() - 0.5) * 90;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
    geoms.push(rainGeo);
    const rainMat = trackDisp(
      new THREE.PointsMaterial({ color: 0xbfdbfe, size: 0.38, transparent: true, opacity: 0.55 })
    );
    const rainSystem = new THREE.Points(rainGeo, rainMat);
    rainSystem.visible = isWetInit;
    scene.add(rainSystem);

    const sprayCount = 140;
    const sprayPos = new Float32Array(sprayCount * 3);
    const sprayGeo = new THREE.BufferGeometry();
    sprayGeo.setAttribute('position', new THREE.BufferAttribute(sprayPos, 3));
    geoms.push(sprayGeo);
    const sprayMat = trackDisp(
      new THREE.PointsMaterial({ color: 0xe2e8f0, size: 0.65, transparent: true, opacity: 0.42 })
    );
    const spraySystem = new THREE.Points(sprayGeo, sprayMat);
    spraySystem.visible = isWetInit;
    scene.add(spraySystem);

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
    };

    // Build 20 Formula 3D Cars at EXACT scale 0.45 + Compact Proximity Badges
    const initialCars = carsRef.current;
    const carHandles = new Map<string, BuiltCarHandle>();
    const carBadges = new Map<string, PositionBadgeHandle>();
    const carCompounds = new Map<string, TireCompound>();

    initialCars.forEach((c) => {
      const handle = buildFormulaCar(c.livery, c.teamShortCode, c.compound, maxAniso, CAR_SCALE);
      scene.add(handle.group);
      carHandles.set(c.driverId, handle);
      carCompounds.set(c.driverId, c.compound);

      const badge = createCompactPositionBadge();
      badge.update(c.position, c.isPlayer, c.playerSlot, c.livery.primaryColor, c.inPitLane);
      scene.add(badge.sprite);
      carBadges.set(c.driverId, badge);
    });

    // Safety Car mesh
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
    scHandle.group.visible = false;
    scene.add(scHandle.group);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    let frameId = 0;
    let disposed = false;
    let lastTime = performance.now();
    let overviewAngle = 0;

    // Seed camera onto Player 1 at ~50° TV broadcast tilt
    const seedCar = initialCars.find((c) => c.isPlayer && c.playerSlot === 1) ?? initialCars[0];
    if (seedCar) {
      const t0 = ((seedCar.trackProgress % 1) + 1) % 1;
      curve.getPointAt(t0, _pt);
      _currentLook.copy(_pt);
      camera.position.set(_pt.x - 10, 26, _pt.z + 21.8);
      camera.lookAt(_currentLook);
    }

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const tick = (now?: number) => {
      if (disposed) return;
      const ts = now ?? performance.now();
      const dt = Math.min(0.1, (ts - lastTime) / 1000);
      lastTime = ts;

      const cars = carsRef.current;
      let activePitPlayerCar: RaceCarTelemetry | null = null;
      let p1Car: RaceCarTelemetry | null = null;
      let p2Car: RaceCarTelemetry | null = null;

      // Identify player cars first for 1.5s proximity badge filter
      for (let i = 0; i < cars.length; i++) {
        const c = cars[i];
        if (c.isPlayer && c.playerSlot === 1) p1Car = c;
        if (c.isPlayer && c.playerSlot === 2) p2Car = c;
      }

      const p1Total = p1Car ? p1Car.lap + p1Car.trackProgress : -999;
      const p2Total = p2Car ? p2Car.lap + p2Car.trackProgress : -999;
      // 1.5s gap threshold (~1.5 / 76s lap ≈ 0.0197 progress)
      const proxThresh = 1.5 / 76;

      cars.forEach((car, idx) => {
        const handle = carHandles.get(car.driverId);
        const badge = carBadges.get(car.driverId);
        if (!handle || !badge) return;

        if (car.isPlayer && car.inPitLane && !activePitPlayerCar) {
          activePitPlayerCar = car;
        }

        if (car.retired) {
          handle.group.visible = false;
          badge.sprite.visible = false;
          return;
        }
        handle.group.visible = true;

        if (carCompounds.get(car.driverId) !== car.compound) {
          carCompounds.set(car.driverId, car.compound);
          handle.updateCompound(car.compound);
        }

        if (car.inPitLane) {
          const pNorm =
            car.pitPhase === 'ENTERING' ? 0.22 : car.pitPhase === 'STOPPED' ? 0.5 : 0.78;
          const jitter =
            car.pitPhase === 'STOPPED' ? (car.isPlayer ? 0 : ((idx % 4) - 1.5) * 0.14) : 0;
          const pitT = Math.min(0.96, Math.max(0.04, pNorm + jitter));
          pitCurve.getPointAt(pitT, _pt);
          pitCurve.getTangentAt(pitT, _tan).normalize();
          _carPos.set(_pt.x, 0.065, _pt.z);
        } else {
          const t = ((car.trackProgress % 1) + 1) % 1;
          curve.getPointAt(t, _pt);
          curve.getTangentAt(t, _tan).normalize();
          _side.crossVectors(_up, _tan).normalize();

          // Clean 2-wide racing lanes strictly inside 7.0m asphalt width (max outer edge = 1.93m < 3.5m)
          const lateral = car.lap === 1 && car.trackProgress > 0.85
            ? idx % 2 === 0
              ? 1.4
              : -1.4
            : ((idx % 3) - 1) * 1.45;
          _carPos.copy(_pt).addScaledVector(_side, lateral);
          _carPos.y = 0.065;
        }

        handle.group.position.copy(_carPos);
        _lookTarget.copy(_carPos).add(_tan);
        handle.group.lookAt(_lookTarget);

        const spin = (car.speedKmh / 35) * dt * 10;
        for (let w = 0; w < handle.wheels.length; w++) {
          handle.wheels[w].rotation.x += spin;
        }

        // Proximity-only compact badges: Player 1, Player 2, and cars within 1.5s of either player
        const carTotal = car.lap + car.trackProgress;
        const nearP1 = Math.abs(carTotal - p1Total) <= proxThresh;
        const nearP2 = Math.abs(carTotal - p2Total) <= proxThresh;
        const showBadge = car.isPlayer || nearP1 || nearP2;
        badge.sprite.visible = showBadge;
        if (showBadge) {
          badge.update(
            car.position,
            car.isPlayer,
            car.playerSlot,
            car.livery.primaryColor,
            car.inPitLane
          );
          badge.sprite.position.set(_carPos.x, _carPos.y + 1.55, _carPos.z);
        }

        if (rainSystem.visible && idx < 14 && !car.inPitLane) {
          for (let s = 0; s < 10; s++) {
            const pIdx = (idx * 10 + s) * 3;
            sprayPos[pIdx] = _carPos.x - _tan.x * (1.2 + s * 0.35) + (Math.random() - 0.5) * 0.55;
            sprayPos[pIdx + 1] = 0.16 + Math.random() * 0.42;
            sprayPos[pIdx + 2] = _carPos.z - _tan.z * (1.2 + s * 0.35) + (Math.random() - 0.5) * 0.55;
          }
        }
      });

      // Safety Car positioning
      if (safetyCarActiveRef.current) {
        scHandle.group.visible = true;
        const scT = ((safetyCarProgressRef.current % 1) + 1) % 1;
        curve.getPointAt(scT, _pt);
        curve.getTangentAt(scT, _tan).normalize();
        scHandle.group.position.set(_pt.x, 0.065, _pt.z);
        _lookTarget.copy(_pt).add(_tan).setY(0.065);
        scHandle.group.lookAt(_lookTarget);
      } else {
        scHandle.group.visible = false;
      }

      // Subtle harbour water shimmer
      if (waterMat) {
        waterMat.roughness = 0.1 + Math.sin(ts * 0.0012) * 0.025;
      }

      // Camera Choreography: Segui Pilota = 50° elevation (48°-52°), FOV 40°
      const effectiveMode: BroadcastCameraMode = activePitPlayerCar
        ? 'PIT_ZOOM'
        : cameraModeRef.current;

      if (effectiveMode === 'PIT_ZOOM') {
        const pitTarget = activePitPlayerCar
          ? carHandles.get((activePitPlayerCar as RaceCarTelemetry).driverId)?.group.position ?? pitMidPt
          : pitMidPt;
        _desiredCamPos.set(pitTarget.x + 8.5, 10.5, pitTarget.z + 11.5);
        _lookTarget.set(pitTarget.x, 0.4, pitTarget.z);
      } else if (effectiveMode === 'P1' && p1Car) {
        const p1Obj = carHandles.get((p1Car as RaceCarTelemetry).driverId)?.group;
        if (p1Obj) {
          // 50° angle from horizon: height=26, horizDist=21.8 (atan2(26,21.8)=50.0°)
          _desiredCamPos.set(p1Obj.position.x + 8, 26, p1Obj.position.z + 20.2);
          _lookTarget.set(p1Obj.position.x, 0.25, p1Obj.position.z);
        }
      } else if (effectiveMode === 'P2' && p2Car) {
        const p2Obj = carHandles.get((p2Car as RaceCarTelemetry).driverId)?.group;
        if (p2Obj) {
          _desiredCamPos.set(p2Obj.position.x + 8, 26, p2Obj.position.z + 20.2);
          _lookTarget.set(p2Obj.position.x, 0.25, p2Obj.position.z);
        }
      } else {
        // OVERVIEW sweeping elevated broadcast camera framing whole procedural circuit
        overviewAngle += dt * 0.06;
        _desiredCamPos.set(
          Math.sin(overviewAngle) * 145,
          135,
          Math.cos(overviewAngle) * 115 + 24
        );
        _lookTarget.set(0, 0, -4);
      }

      if (rainSystem.visible) {
        rainSystem.position.set(_currentLook.x, 0, _currentLook.z);
        const posAttr = rainGeo.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < rainCount; i++) {
          let y = posAttr.getY(i) - dt * 42;
          if (y < 0) y = 45;
          posAttr.setY(i, y);
        }
        posAttr.needsUpdate = true;
        sprayGeo.getAttribute('position').needsUpdate = true;
      }

      const dampAlpha = isSoftwareGl ? 0.35 : 1 - Math.exp(-5.0 * dt);
      camera.position.lerp(_desiredCamPos, dampAlpha);
      _currentLook.lerp(_lookTarget, dampAlpha);
      camera.lookAt(_currentLook);

      renderer.render(scene, camera);

      if (isSoftwareGl) afterDraw(() => tick());
      else frameId = requestAnimationFrame(tick);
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

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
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
    };
  }, [circuit.id, biome]);

  return <div ref={mountRef} className="w-full h-full relative" />;
}
