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

export type BroadcastCameraMode = 'OVERVIEW' | 'P1' | 'P2' | 'PIT_ZOOM';

interface RaceCircuit3DProps {
  circuit: Circuit;
  carsRef: React.MutableRefObject<RaceCarTelemetry[]>;
  cameraMode: BroadcastCameraMode;
  weather: WeatherCondition;
  safetyCarActive: boolean;
  safetyCarProgressRef: React.MutableRefObject<number>;
}

const MAP_SIZE = 1200;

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

function ordinalLabel(pos: number): string {
  const n = Math.max(1, Math.round(pos));
  if (n % 100 >= 11 && n % 100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

interface PositionBadgeHandle {
  sprite: THREE.Sprite;
  lastKey: string;
  update: (pos: number, isPlayer: boolean, playerSlot: 1 | 2 | null, teamColor: string, inPit: boolean) => void;
  dispose: () => void;
}

function createPositionBadge(): PositionBadgeHandle {
  const canvas = document.createElement('canvas');
  canvas.width = 160;
  canvas.height = 68;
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
  sprite.renderOrder = 25;
  sprite.scale.set(16, 6.8, 1);

  const handle: PositionBadgeHandle = {
    sprite,
    lastKey: '',
    update(pos, isPlayer, playerSlot, teamColor, inPit) {
      const key = `${pos}_${isPlayer ? playerSlot : 'AI'}_${inPit ? 'P' : 'T'}`;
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
      const textCol = '#ffffff';

      // Rounded pill
      const r = 14;
      const x = 6;
      const y = 6;
      const bw = w - 12;
      const bh = h - 18;

      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + bw - r, y);
      ctx.quadraticCurveTo(x + bw, y, x + bw, y + r);
      ctx.lineTo(x + bw, y + bh - r);
      ctx.quadraticCurveTo(x + bw, y + bh, x + bw - r, y + bh);
      ctx.lineTo(x + bw / 2 + 8, y + bh);
      ctx.lineTo(x + bw / 2, y + bh + 10);
      ctx.lineTo(x + bw / 2 - 8, y + bh);
      ctx.lineTo(x + r, y + bh);
      ctx.quadraticCurveTo(x, y + bh, x, y + bh - r);
      ctx.lineTo(x, y + r);
      ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.closePath();

      ctx.fillStyle = bg;
      ctx.fill();
      ctx.lineWidth = isPlayer ? 4 : 2.5;
      ctx.strokeStyle = border;
      ctx.stroke();

      // Team color bar on left for AI cars
      if (!isPlayer) {
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(x + 6, y + 8, 10, bh - 16, 4);
        ctx.fillStyle = teamColor;
        ctx.fill();
        ctx.restore();
      }

      ctx.font = '900 32px Inter, system-ui, sans-serif';
      ctx.fillStyle = textCol;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const label = inPit ? 'PIT' : ordinalLabel(pos);
      ctx.fillText(label, isPlayer ? w / 2 : w / 2 + 5, y + bh / 2 + 1);

      tex.needsUpdate = true;
    },
    dispose() {
      tex.dispose();
      mat.dispose();
    },
  };

  return handle;
}

// Pre-allocated math helpers (zero GC inside animation loop)
const _pt = new THREE.Vector3();
const _tan = new THREE.Vector3();
const _side = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _carPos = new THREE.Vector3();
const _lookTarget = new THREE.Vector3();
const _desiredCamPos = new THREE.Vector3();
const _currentLook = new THREE.Vector3(0, 0, 0);

function getThemeColors(theme: Circuit['mapTheme'], isNight: boolean, isWet: boolean) {
  if (theme === 'NIGHT' || isNight) {
    return { bg: 0x05080f, fogDensity: 0.00025, skirt: 0x060b14, sunInt: 1.15, hemiInt: 0.85, sunColor: 0xe2e8f0 };
  }
  if (theme === 'DESERT') {
    return {
      bg: isWet ? 0x6b7280 : 0xd8bd8d,
      fogDensity: isWet ? 0.0004 : 0.00018,
      skirt: 0xc9ab78,
      sunInt: isWet ? 1.25 : 2.25,
      hemiInt: isWet ? 0.8 : 0.85,
      sunColor: isWet ? 0xe5e7eb : 0xfff3d6,
    };
  }
  if (theme === 'HARBOUR') {
    return {
      bg: isWet ? 0x334155 : 0x0f4c5c,
      fogDensity: isWet ? 0.00045 : 0.00016,
      skirt: 0x165b6c,
      sunInt: isWet ? 1.15 : 2.15,
      hemiInt: isWet ? 0.82 : 0.88,
      sunColor: isWet ? 0xdbeafe : 0xfff8e7,
    };
  }
  // PARK
  return {
    bg: isWet ? 0x374151 : 0x263b22,
    fogDensity: isWet ? 0.00045 : 0.00018,
    skirt: 0x2d4327,
    sunInt: isWet ? 1.15 : 2.1,
    hemiInt: isWet ? 0.82 : 0.85,
    sunColor: isWet ? 0xdbeafe : 0xfff5e0,
  };
}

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

  const envRefs = useRef<{
    scene: THREE.Scene;
    renderer: THREE.WebGLRenderer;
    rainSystem: THREE.Points;
    spraySystem: THREE.Points;
    sunLight: THREE.DirectionalLight;
    hemiLight: THREE.HemisphereLight;
    groundMat: THREE.MeshStandardMaterial;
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
    const isNight = circuit.isNight || weather === WeatherCondition.NIGHT_DRY;
    const palette = getThemeColors(circuit.mapTheme, isNight, isWet);

    refs.scene.background = new THREE.Color(palette.bg);
    refs.scene.fog = new THREE.FogExp2(palette.bg, palette.fogDensity);
    refs.sunLight.intensity = palette.sunInt;
    refs.sunLight.color.set(palette.sunColor);
    refs.hemiLight.intensity = palette.hemiInt;
    refs.renderer.toneMappingExposure = isNight ? 1.24 : isWet ? 1.0 : 1.08;
    refs.groundMat.roughness = isWet ? 0.25 : 0.92;
    refs.groundMat.metalness = isWet ? 0.22 : 0.0;
    refs.groundMat.color.set(isWet ? 0xd1d5db : 0xffffff);
    refs.rainSystem.visible = isWet;
    refs.spraySystem.visible = isWet;
  }, [weather, circuit.isNight, circuit.mapTheme]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    const width = container.clientWidth || 960;
    const height = container.clientHeight || 540;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;

    const isNightInit =
      circuit.isNight ||
      circuit.mapTheme === 'NIGHT' ||
      weatherRef.current === WeatherCondition.NIGHT_DRY;
    const isWetInit =
      weatherRef.current === WeatherCondition.LIGHT_RAIN ||
      weatherRef.current === WeatherCondition.HEAVY_RAIN;
    const palette = getThemeColors(circuit.mapTheme, isNightInit, isWetInit);

    renderer.toneMappingExposure = isNightInit ? 1.24 : isWetInit ? 1.0 : 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(palette.bg);
    scene.fog = new THREE.FogExp2(palette.bg, palette.fogDensity);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    // TV Broadcast Camera: FOV 38° for authentic MM PC telephoto/helicopter compression
    const camera = new THREE.PerspectiveCamera(38, width / height, 2, 3200);
    camera.position.set(0, 520, 420);
    camera.lookAt(0, 0, 0);

    // Balanced daylight / night floodlight setup
    const hemiLight = new THREE.HemisphereLight(
      isNightInit ? 0x93c5fd : 0xe0f2fe,
      isNightInit ? 0x0f172a : 0x334155,
      palette.hemiInt
    );
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(palette.sunColor, palette.sunInt);
    sunLight.position.set(280, 420, 220);
    sunLight.castShadow = !isSoftwareGl;
    sunLight.shadow.mapSize.set(2048, 2048);
    sunLight.shadow.camera.left = -620;
    sunLight.shadow.camera.right = 620;
    sunLight.shadow.camera.top = 620;
    sunLight.shadow.camera.bottom = -620;
    sunLight.shadow.camera.near = 40;
    sunLight.shadow.camera.far = 1400;
    sunLight.shadow.bias = -0.0005;
    sunLight.shadow.normalBias = 0.06;
    scene.add(sunLight);

    // Seamless outer skirt plane matching circuit theme (zero visible edge)
    const skirtGeo = new THREE.PlaneGeometry(4600, 4600);
    skirtGeo.rotateX(-Math.PI / 2);
    const skirtMat = new THREE.MeshBasicMaterial({ color: palette.skirt });
    const skirt = new THREE.Mesh(skirtGeo, skirtMat);
    skirt.position.y = -0.5;
    scene.add(skirt);

    // High-resolution 1200x1200 photorealistic aerial circuit ground plane
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const texLoader = new THREE.TextureLoader();
    const mapPath = circuit.mapTexture ?? '/images/circuit-monza.webp';
    const aerialTex = texLoader.load(mapPath);
    aerialTex.colorSpace = THREE.SRGBColorSpace;
    aerialTex.anisotropy = maxAniso;
    aerialTex.minFilter = THREE.LinearMipmapLinearFilter;
    aerialTex.magFilter = THREE.LinearFilter;

    const groundGeo = new THREE.PlaneGeometry(MAP_SIZE, MAP_SIZE);
    groundGeo.rotateX(-Math.PI / 2);
    const groundMat = new THREE.MeshStandardMaterial({
      map: aerialTex,
      color: isWetInit ? 0xd1d5db : 0xffffff,
      roughness: isWetInit ? 0.25 : 0.92,
      metalness: isWetInit ? 0.22 : 0.0,
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.receiveShadow = true;
    scene.add(ground);

    // Build calibrated closed spline curve matching painted asphalt
    const pts = circuit.splinePoints.map((p) => new THREE.Vector3(p[0], 0, p[2]));
    const curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal', 0.5);

    // Calibrated pit lane curve matching painted pit road
    let pitCurve: THREE.CatmullRomCurve3;
    if (circuit.pitSplinePoints && circuit.pitSplinePoints.length >= 2) {
      const pitPts = circuit.pitSplinePoints.map((p) => new THREE.Vector3(p[0], 0, p[2]));
      pitCurve = new THREE.CatmullRomCurve3(pitPts, false, 'centripetal', 0.5);
    } else {
      const fallbackPts: THREE.Vector3[] = [];
      for (let i = 0; i <= 8; i++) {
        const t = (0.9 + (i / 8) * 0.14) % 1;
        const p = curve.getPointAt(t);
        const tan = curve.getTangentAt(t).normalize();
        const side = new THREE.Vector3().crossVectors(_up, tan).normalize();
        fallbackPts.push(p.clone().addScaledVector(side, -22));
      }
      pitCurve = new THREE.CatmullRomCurve3(fallbackPts, false);
    }

    // Subtle Player Pit Box marker flush on the painted pit lane
    const pitMidPt = pitCurve.getPointAt(0.5);
    const pitMidTan = pitCurve.getTangentAt(0.5).normalize();
    const pitAngle = Math.atan2(pitMidTan.x, pitMidTan.z);

    const boxPadGeo = new THREE.PlaneGeometry(8.5, 16);
    boxPadGeo.rotateX(-Math.PI / 2);
    const boxPadMat = new THREE.MeshBasicMaterial({
      color: 0xf97316,
      transparent: true,
      opacity: 0.42,
    });
    const boxPad = new THREE.Mesh(boxPadGeo, boxPadMat);
    boxPad.position.set(pitMidPt.x, 0.25, pitMidPt.z);
    boxPad.rotation.y = pitAngle;
    scene.add(boxPad);

    // Subtle luminous corner pulse frame around pit box
    const boxOutlineGeo = new THREE.EdgesGeometry(boxPadGeo);
    const boxOutlineMat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7 });
    const boxOutline = new THREE.LineSegments(boxOutlineGeo, boxOutlineMat);
    boxOutline.position.set(pitMidPt.x, 0.32, pitMidPt.z);
    boxOutline.rotation.y = pitAngle;
    scene.add(boxOutline);

    // Rain Particles & Water Spray (centered around camera focus)
    const rainCount = 650;
    const rainPos = new Float32Array(rainCount * 3);
    for (let i = 0; i < rainCount; i++) {
      rainPos[i * 3] = (Math.random() - 0.5) * 320;
      rainPos[i * 3 + 1] = Math.random() * 140;
      rainPos[i * 3 + 2] = (Math.random() - 0.5) * 260;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
    const rainMat = new THREE.PointsMaterial({
      color: 0xbfdbfe,
      size: 1.4,
      transparent: true,
      opacity: 0.5,
    });
    const rainSystem = new THREE.Points(rainGeo, rainMat);
    rainSystem.visible = isWetInit;
    scene.add(rainSystem);

    const sprayCount = 140;
    const sprayPos = new Float32Array(sprayCount * 3);
    const sprayGeo = new THREE.BufferGeometry();
    sprayGeo.setAttribute('position', new THREE.BufferAttribute(sprayPos, 3));
    const sprayMat = new THREE.PointsMaterial({
      color: 0xe2e8f0,
      size: 2.8,
      transparent: true,
      opacity: 0.36,
    });
    const spraySystem = new THREE.Points(sprayGeo, sprayMat);
    spraySystem.visible = isWetInit;
    scene.add(spraySystem);

    envRefs.current = {
      scene,
      renderer,
      rainSystem,
      spraySystem,
      sunLight,
      hemiLight,
      groundMat,
    };

    // Build 20 aerodynamic 3D cars + floating position badges
    const carScale = circuit.carScale ?? 2.25;
    const initialCars = carsRef.current;
    const carHandles = new Map<string, BuiltCarHandle>();
    const carBadges = new Map<string, PositionBadgeHandle>();
    const carCompounds = new Map<string, TireCompound>();

    initialCars.forEach((c) => {
      const handle = buildFormulaCar(c.livery, c.teamShortCode, c.compound, maxAniso, carScale);
      scene.add(handle.group);
      carHandles.set(c.driverId, handle);
      carCompounds.set(c.driverId, c.compound);

      const badge = createPositionBadge();
      badge.update(c.position, c.isPlayer, c.playerSlot, c.livery.primaryColor, c.inPitLane);
      scene.add(badge.sprite);
      carBadges.set(c.driverId, badge);
    });

    // Safety Car 3D mesh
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
      carScale * 1.08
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

    // Seed camera onto Player 1 immediately if available
    const firstPlayer = initialCars.find((c) => c.isPlayer && c.playerSlot === 1) ?? initialCars[0];
    if (firstPlayer) {
      const t0 = ((firstPlayer.trackProgress % 1) + 1) % 1;
      curve.getPointAt(t0, _pt);
      _currentLook.copy(_pt);
      camera.position.set(_pt.x + 18, 96, _pt.z + 108);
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

      cars.forEach((car, idx) => {
        const handle = carHandles.get(car.driverId);
        const badge = carBadges.get(car.driverId);
        if (!handle || !badge) return;

        if (car.isPlayer && car.playerSlot === 1) p1Car = car;
        if (car.isPlayer && car.playerSlot === 2) p2Car = car;
        if (car.isPlayer && car.inPitLane && !activePitPlayerCar) {
          activePitPlayerCar = car;
        }

        if (car.retired) {
          handle.group.visible = false;
          badge.sprite.visible = false;
          return;
        }
        handle.group.visible = true;
        badge.sprite.visible = true;

        if (carCompounds.get(car.driverId) !== car.compound) {
          carCompounds.set(car.driverId, car.compound);
          handle.updateCompound(car.compound);
        }

        if (car.inPitLane) {
          // Route smoothly along calibrated painted pit lane
          const pNorm =
            car.pitPhase === 'ENTERING'
              ? 0.22
              : car.pitPhase === 'STOPPED'
                ? 0.5
                : 0.78;
          const jitter = car.pitPhase === 'STOPPED' ? (car.isPlayer ? 0 : ((idx % 4) - 1.5) * 0.14) : 0;
          const pitT = Math.min(0.98, Math.max(0.02, pNorm + jitter));
          pitCurve.getPointAt(pitT, _pt);
          pitCurve.getTangentAt(pitT, _tan).normalize();
          _carPos.set(_pt.x, 0.15, _pt.z);
        } else {
          const t = ((car.trackProgress % 1) + 1) % 1;
          curve.getPointAt(t, _pt);
          curve.getTangentAt(t, _tan).normalize();
          _side.crossVectors(_up, _tan).normalize();
          const lateral = ((idx % 3) - 1) * 3.8;
          _carPos.copy(_pt).addScaledVector(_side, lateral);
          _carPos.y = 0.15;
        }

        handle.group.position.copy(_carPos);
        _lookTarget.copy(_carPos).add(_tan);
        handle.group.lookAt(_lookTarget);

        // Rotate wheels proportionally to speed
        const spin = (car.speedKmh / 35) * dt * 8;
        for (let w = 0; w < handle.wheels.length; w++) {
          handle.wheels[w].rotation.x += spin;
        }

        // Update floating position badge above car
        badge.update(car.position, car.isPlayer, car.playerSlot, car.livery.primaryColor, car.inPitLane);
        const badgeHeight = cameraModeRef.current === 'OVERVIEW' ? 28 : 13.5;
        const badgeScale = cameraModeRef.current === 'OVERVIEW' ? 2.15 : 1.0;
        badge.sprite.position.set(_carPos.x, _carPos.y + badgeHeight, _carPos.z);
        badge.sprite.scale.set(16 * badgeScale, 6.8 * badgeScale, 1);

        // Wet water spray particles behind active cars
        if (rainSystem.visible && idx < 14 && !car.inPitLane) {
          for (let s = 0; s < 10; s++) {
            const pIdx = (idx * 10 + s) * 3;
            sprayPos[pIdx] = _carPos.x - _tan.x * (5 + s * 1.4) + (Math.random() - 0.5) * 2.2;
            sprayPos[pIdx + 1] = 0.5 + Math.random() * 1.8;
            sprayPos[pIdx + 2] = _carPos.z - _tan.z * (5 + s * 1.4) + (Math.random() - 0.5) * 2.2;
          }
        }
      });

      // Safety Car positioning
      if (safetyCarActiveRef.current) {
        scHandle.group.visible = true;
        const scT = ((safetyCarProgressRef.current % 1) + 1) % 1;
        curve.getPointAt(scT, _pt);
        curve.getTangentAt(scT, _tan).normalize();
        scHandle.group.position.set(_pt.x, 0.15, _pt.z);
        _lookTarget.copy(_pt).add(_tan).setY(0.15);
        scHandle.group.lookAt(_lookTarget);
      } else {
        scHandle.group.visible = false;
      }

      // Broadcast Camera Choreography (FOV 38°, MM PC Helicopter Tilt ~42°, ~165m framing)
      const effectiveMode: BroadcastCameraMode = activePitPlayerCar
        ? 'PIT_ZOOM'
        : cameraModeRef.current;

      if (effectiveMode === 'PIT_ZOOM') {
        const pitTarget = activePitPlayerCar
          ? carHandles.get((activePitPlayerCar as RaceCarTelemetry).driverId)?.group.position ?? pitMidPt
          : pitMidPt;
        _desiredCamPos.set(pitTarget.x + 28, 38, pitTarget.z + 44);
        _lookTarget.set(pitTarget.x, 1.5, pitTarget.z);
      } else if (effectiveMode === 'P1' && p1Car) {
        const p1Obj = carHandles.get((p1Car as RaceCarTelemetry).driverId)?.group;
        if (p1Obj) {
          // Angled TV Helicopter/Isometric view framing ~165m around Player 1
          _desiredCamPos.set(p1Obj.position.x + 22, 98, p1Obj.position.z + 108);
          _lookTarget.set(p1Obj.position.x, 0, p1Obj.position.z);
        }
      } else if (effectiveMode === 'P2' && p2Car) {
        const p2Obj = carHandles.get((p2Car as RaceCarTelemetry).driverId)?.group;
        if (p2Obj) {
          _desiredCamPos.set(p2Obj.position.x + 22, 98, p2Obj.position.z + 108);
          _lookTarget.set(p2Obj.position.x, 0, p2Obj.position.z);
        }
      } else {
        // OVERVIEW sweeping aerial camera framing entire 1200x1200 photorealistic circuit
        overviewAngle += dt * 0.045;
        const radius = 340;
        _desiredCamPos.set(
          Math.sin(overviewAngle) * radius,
          1180,
          Math.cos(overviewAngle) * 580 + 180
        );
        _lookTarget.set(0, 0, 20);
      }

      // Rain falls around camera focus target
      if (rainSystem.visible) {
        rainSystem.position.set(_currentLook.x, 0, _currentLook.z);
        const posAttr = rainGeo.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < rainCount; i++) {
          let y = posAttr.getY(i) - dt * 115;
          if (y < 0) y = 140;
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
      aerialTex.dispose();
      skirtGeo.dispose();
      skirtMat.dispose();
      groundGeo.dispose();
      groundMat.dispose();
      boxPadGeo.dispose();
      boxPadMat.dispose();
      boxOutlineGeo.dispose();
      boxOutlineMat.dispose();
      rainGeo.dispose();
      rainMat.dispose();
      sprayGeo.dispose();
      sprayMat.dispose();
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      envRefs.current = null;
    };
  }, [circuit.id]);

  return <div ref={mountRef} className="w-full h-full relative" />;
}
