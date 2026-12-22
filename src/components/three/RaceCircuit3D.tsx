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
  createAsphaltTexture,
  createCurbTexture,
} from '../../utils/liveryTexture';

export type BroadcastCameraMode = 'OVERVIEW' | 'P1' | 'P2' | 'PIT_ZOOM';

interface RaceCircuit3DProps {
  circuit: Circuit;
  carsRef: React.MutableRefObject<RaceCarTelemetry[]>;
  cameraMode: BroadcastCameraMode;
  weather: WeatherCondition;
  safetyCarActive: boolean;
  safetyCarProgressRef: React.MutableRefObject<number>;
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

function buildTrackRibbonGeometry(
  curve: THREE.CatmullRomCurve3,
  segments: number,
  width: number,
  lateralOffset = 0,
  yOffset = 0.02
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const up = new THREE.Vector3(0, 1, 0);

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const pt = curve.getPointAt(t % 1);
    const tangent = curve.getTangentAt(t % 1).normalize();
    const side = new THREE.Vector3().crossVectors(up, tangent).normalize();

    const center = pt.clone().addScaledVector(side, lateralOffset);
    const left = center.clone().addScaledVector(side, -width / 2);
    const right = center.clone().addScaledVector(side, width / 2);

    positions.push(left.x, yOffset, left.z, right.x, yOffset, right.z);
    uvs.push(0, t, 1, t);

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

// Pre-allocated math helpers (zero GC inside animation loop)
const _pt = new THREE.Vector3();
const _tan = new THREE.Vector3();
const _side = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _carPos = new THREE.Vector3();
const _lookTarget = new THREE.Vector3();
const _desiredCamPos = new THREE.Vector3();
const _currentLook = new THREE.Vector3(0, 0, 0);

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

  // Refs to scene materials/lights updated dynamically when weather changes
  const envRefs = useRef<{
    scene: THREE.Scene;
    asphaltMat: THREE.MeshStandardMaterial;
    pitMat: THREE.MeshStandardMaterial;
    rainSystem: THREE.Points;
    spraySystem: THREE.Points;
    sunLight: THREE.DirectionalLight;
    hemiLight: THREE.HemisphereLight;
    dryTex: THREE.CanvasTexture;
    wetTex: THREE.CanvasTexture;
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

    if (isNight) {
      refs.scene.background = new THREE.Color(0x060913);
      refs.scene.fog = new THREE.FogExp2(0x060913, 0.0042);
      refs.sunLight.intensity = 0.85;
      refs.sunLight.color.set(0xcbd5e1);
      refs.hemiLight.intensity = 0.45;
    } else if (isWet) {
      refs.scene.background = new THREE.Color(0x1f2937);
      refs.scene.fog = new THREE.FogExp2(0x1f2937, 0.0055);
      refs.sunLight.intensity = 0.95;
      refs.sunLight.color.set(0xdbeafe);
      refs.hemiLight.intensity = 0.7;
    } else if (weather === WeatherCondition.CLOUDY) {
      refs.scene.background = new THREE.Color(0x334155);
      refs.scene.fog = new THREE.FogExp2(0x334155, 0.0038);
      refs.sunLight.intensity = 1.45;
      refs.sunLight.color.set(0xf1f5f9);
      refs.hemiLight.intensity = 0.75;
    } else {
      refs.scene.background = new THREE.Color(0x1e293b);
      refs.scene.fog = new THREE.FogExp2(0x1e293b, 0.0032);
      refs.sunLight.intensity = 2.1;
      refs.sunLight.color.set(0xfff5e0);
      refs.hemiLight.intensity = 0.72;
    }

    refs.asphaltMat.map = isWet ? refs.wetTex : refs.dryTex;
    refs.asphaltMat.roughness = isWet ? 0.16 : 0.78;
    refs.asphaltMat.metalness = isWet ? 0.38 : 0.08;
    refs.asphaltMat.needsUpdate = true;

    refs.pitMat.roughness = isWet ? 0.2 : 0.82;
    refs.rainSystem.visible = isWet;
    refs.spraySystem.visible = isWet;
  }, [weather, circuit.isNight]);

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
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const isNightInit = circuit.isNight || weatherRef.current === WeatherCondition.NIGHT_DRY;
    const isWetInit =
      weatherRef.current === WeatherCondition.LIGHT_RAIN ||
      weatherRef.current === WeatherCondition.HEAVY_RAIN;

    scene.background = new THREE.Color(isNightInit ? 0x060913 : isWetInit ? 0x1f2937 : 0x1e293b);
    scene.fog = new THREE.FogExp2(
      isNightInit ? 0x060913 : isWetInit ? 0x1f2937 : 0x1e293b,
      isNightInit ? 0.0042 : 0.0034
    );

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(46, width / height, 0.5, 450);
    camera.position.set(0, 75, 110);
    camera.lookAt(0, 0, 0);

    // Lighting
    const hemiLight = new THREE.HemisphereLight(0xbae6fd, 0x1c1917, isNightInit ? 0.45 : 0.72);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(
      isNightInit ? 0xcbd5e1 : 0xfff5e0,
      isNightInit ? 0.85 : 2.1
    );
    sunLight.position.set(70, 95, 55);
    sunLight.castShadow = !isSoftwareGl;
    sunLight.shadow.mapSize.set(2048, 2048);
    sunLight.shadow.camera.left = -110;
    sunLight.shadow.camera.right = 110;
    sunLight.shadow.camera.top = 110;
    sunLight.shadow.camera.bottom = -110;
    sunLight.shadow.camera.near = 10;
    sunLight.shadow.camera.far = 260;
    sunLight.shadow.bias = -0.0005;
    sunLight.shadow.normalBias = 0.02;
    scene.add(sunLight);

    // Ground terrain
    const groundGeo = new THREE.PlaneGeometry(520, 520);
    groundGeo.rotateX(-Math.PI / 2);
    const groundMat = new THREE.MeshStandardMaterial({
      color: isNightInit ? 0x111a14 : 0x1e3522,
      roughness: 0.95,
      metalness: 0.0,
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.receiveShadow = true;
    scene.add(ground);

    // Build closed spline circuit
    const pts = circuit.splinePoints.map((p) => new THREE.Vector3(p[0], 0, p[2]));
    const curve = new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.45);
    const maxAniso = renderer.capabilities.getMaxAnisotropy();

    const dryTex = createAsphaltTexture(false, maxAniso);
    const wetTex = createAsphaltTexture(true, maxAniso);
    const curbTex = createCurbTexture(maxAniso);

    // Main track asphalt
    const trackGeo = buildTrackRibbonGeometry(curve, 240, 10.6, 0, 0.03);
    const asphaltMat = new THREE.MeshStandardMaterial({
      map: isWetInit ? wetTex : dryTex,
      roughness: isWetInit ? 0.16 : 0.78,
      metalness: isWetInit ? 0.38 : 0.08,
    });
    const trackMesh = new THREE.Mesh(trackGeo, asphaltMat);
    trackMesh.receiveShadow = true;
    scene.add(trackMesh);

    // Left & Right red-white curbs
    const curbMat = new THREE.MeshStandardMaterial({
      map: curbTex,
      roughness: 0.65,
    });
    const curbLeftGeo = buildTrackRibbonGeometry(curve, 240, 1.15, -5.85, 0.045);
    const curbRightGeo = buildTrackRibbonGeometry(curve, 240, 1.15, 5.85, 0.045);
    scene.add(new THREE.Mesh(curbLeftGeo, curbMat));
    scene.add(new THREE.Mesh(curbRightGeo, curbMat));

    // Gravel runoff zones on corners
    const gravelMat = new THREE.MeshStandardMaterial({
      color: 0x78716c,
      roughness: 0.95,
    });
    const gravelOuterGeo = buildTrackRibbonGeometry(curve, 160, 4.2, 8.6, 0.015);
    const gravelOuter = new THREE.Mesh(gravelOuterGeo, gravelMat);
    gravelOuter.receiveShadow = true;
    scene.add(gravelOuter);

    // Pit Lane parallel to start/finish straight (t = 0.88 -> 0.10)
    const pitCurvePts: THREE.Vector3[] = [];
    for (let i = 0; i <= 16; i++) {
      const t = (0.88 + (i / 16) * 0.22) % 1;
      const p = curve.getPointAt(t);
      const tan = curve.getTangentAt(t).normalize();
      const side = new THREE.Vector3().crossVectors(_up, tan).normalize();
      const taper = i < 2 ? 0.4 : i > 14 ? 0.4 : 1.0;
      pitCurvePts.push(p.clone().addScaledVector(side, -10.8 * taper));
    }
    const pitCurve = new THREE.CatmullRomCurve3(pitCurvePts, false);
    const pitGeo = buildTrackRibbonGeometry(pitCurve, 64, 4.8, 0, 0.025);
    const pitMat = new THREE.MeshStandardMaterial({
      color: 0x27272a,
      roughness: isWetInit ? 0.2 : 0.82,
      metalness: 0.15,
    });
    const pitMesh = new THREE.Mesh(pitGeo, pitMat);
    pitMesh.receiveShadow = true;
    scene.add(pitMesh);

    // Pit Garages & Pit Boxes along Pit Straight
    const pitMidPt = pitCurve.getPointAt(0.5);
    const pitMidTan = pitCurve.getTangentAt(0.5).normalize();
    const pitMidSide = new THREE.Vector3().crossVectors(_up, pitMidTan).normalize();
    const pitAngle = Math.atan2(pitMidTan.x, pitMidTan.z);

    const garageBuildingGeo = new THREE.BoxGeometry(5.5, 4.2, 42);
    const garageBuildingMat = new THREE.MeshStandardMaterial({
      color: 0x18181b,
      roughness: 0.45,
      metalness: 0.5,
    });
    const garageBuilding = new THREE.Mesh(garageBuildingGeo, garageBuildingMat);
    garageBuilding.position
      .copy(pitMidPt)
      .addScaledVector(pitMidSide, -5.6)
      .setY(2.1);
    garageBuilding.rotation.y = pitAngle;
    garageBuilding.castShadow = true;
    scene.add(garageBuilding);

    // Red Pit Box highlight pad for Player Team
    const boxPadGeo = new THREE.PlaneGeometry(3.8, 6.2);
    boxPadGeo.rotateX(-Math.PI / 2);
    const boxPadMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xdc2626,
      emissiveIntensity: 0.35,
      roughness: 0.5,
    });
    const boxPad = new THREE.Mesh(boxPadGeo, boxPadMat);
    boxPad.position.copy(pitMidPt).setY(0.035);
    boxPad.rotation.y = pitAngle;
    scene.add(boxPad);

    // Start/Finish Gantry at t = 0
    const sfPt = curve.getPointAt(0);
    const sfTan = curve.getTangentAt(0).normalize();
    const sfAngle = Math.atan2(sfTan.x, sfTan.z);
    const gantryGroup = new THREE.Group();
    gantryGroup.position.copy(sfPt);
    gantryGroup.rotation.y = sfAngle;

    const pillarGeo = new THREE.BoxGeometry(0.6, 5.5, 0.6);
    const gantryMat = new THREE.MeshStandardMaterial({
      color: 0x27272a,
      metalness: 0.7,
      roughness: 0.3,
    });
    [-6.2, 6.2].forEach((x) => {
      const p = new THREE.Mesh(pillarGeo, gantryMat);
      p.position.set(x, 2.75, 0);
      p.castShadow = true;
      gantryGroup.add(p);
    });
    const beamGeo = new THREE.BoxGeometry(13.2, 1.1, 0.8);
    const beam = new THREE.Mesh(beamGeo, gantryMat);
    beam.position.set(0, 5.3, 0);
    gantryGroup.add(beam);

    const lightBarGeo = new THREE.BoxGeometry(3.6, 0.45, 0.9);
    const lightBarMat = new THREE.MeshStandardMaterial({
      color: 0xe11d48,
      emissive: 0xf43f5e,
      emissiveIntensity: 1.2,
    });
    gantryGroup.add(new THREE.Mesh(lightBarGeo, lightBarMat).translateY(5.3));
    scene.add(gantryGroup);

    // Grandstands along track
    const standGeo = new THREE.BoxGeometry(5, 4.5, 22);
    const standMat = new THREE.MeshStandardMaterial({
      color: 0x3f3f46,
      roughness: 0.6,
    });
    [0.02, 0.28, 0.56].forEach((tStand) => {
      const sPt = curve.getPointAt(tStand);
      const sTan = curve.getTangentAt(tStand).normalize();
      const sSide = new THREE.Vector3().crossVectors(_up, sTan).normalize();
      const stand = new THREE.Mesh(standGeo, standMat);
      stand.position.copy(sPt).addScaledVector(sSide, 12.5).setY(2.25);
      stand.rotation.y = Math.atan2(sTan.x, sTan.z);
      stand.castShadow = true;
      scene.add(stand);
    });

    // Instanced Trees & Stadium Floodlights around circuit perimeter
    const treeCount = 60;
    const treeTrunkGeo = new THREE.ConeGeometry(1.4, 5.2, 7);
    const treeMat = new THREE.MeshStandardMaterial({
      color: isNightInit ? 0x0f291e : 0x166534,
      roughness: 0.88,
    });
    const treeInst = new THREE.InstancedMesh(treeTrunkGeo, treeMat, treeCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < treeCount; i++) {
      const t = i / treeCount;
      const p = curve.getPointAt(t);
      const tan = curve.getTangentAt(t).normalize();
      const side = new THREE.Vector3().crossVectors(_up, tan).normalize();
      const dist = (i % 2 === 0 ? 1 : -1) * (19 + (i % 5) * 4.5);
      dummy.position.copy(p).addScaledVector(side, dist);
      const s = 0.85 + (i % 4) * 0.2;
      dummy.position.y = 2.6 * s;
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      treeInst.setMatrixAt(i, dummy.matrix);
    }
    treeInst.computeBoundingSphere();
    scene.add(treeInst);

    // Stadium Light Towers (glow strongly at night)
    const towerCount = 12;
    const poleGeo = new THREE.CylinderGeometry(0.22, 0.32, 13, 8);
    const headGeo = new THREE.BoxGeometry(2.4, 0.7, 0.8);
    const headMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xfef3c7,
      emissiveIntensity: isNightInit ? 2.4 : 0.35,
    });
    for (let i = 0; i < towerCount; i++) {
      const t = i / towerCount;
      const p = curve.getPointAt(t);
      const tan = curve.getTangentAt(t).normalize();
      const side = new THREE.Vector3().crossVectors(_up, tan).normalize();
      const pole = new THREE.Mesh(poleGeo, gantryMat);
      pole.position.copy(p).addScaledVector(side, 14).setY(6.5);
      scene.add(pole);

      const head = new THREE.Mesh(headGeo, headMat);
      head.position.copy(pole.position).setY(13.1);
      head.lookAt(p.x, 0, p.z);
      scene.add(head);
    }

    // Rain Particles & Tire Water Spray Particles
    const rainCount = 700;
    const rainPos = new Float32Array(rainCount * 3);
    for (let i = 0; i < rainCount; i++) {
      rainPos[i * 3] = (Math.random() - 0.5) * 200;
      rainPos[i * 3 + 1] = Math.random() * 45;
      rainPos[i * 3 + 2] = (Math.random() - 0.5) * 140;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
    const rainMat = new THREE.PointsMaterial({
      color: 0x93c5fd,
      size: 0.45,
      transparent: true,
      opacity: 0.55,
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
      size: 0.9,
      transparent: true,
      opacity: 0.42,
    });
    const spraySystem = new THREE.Points(sprayGeo, sprayMat);
    spraySystem.visible = isWetInit;
    scene.add(spraySystem);

    envRefs.current = {
      scene,
      asphaltMat,
      pitMat,
      rainSystem,
      spraySystem,
      sunLight,
      hemiLight,
      dryTex,
      wetTex,
    };

    // Build 20 Race Car Meshes
    const initialCars = carsRef.current;
    const carHandles = new Map<string, BuiltCarHandle>();
    const carCompounds = new Map<string, TireCompound>();

    initialCars.forEach((c) => {
      const handle = buildFormulaCar(c.livery, c.teamShortCode, c.compound, maxAniso, 0.72);
      scene.add(handle.group);
      carHandles.set(c.driverId, handle);
      carCompounds.set(c.driverId, c.compound);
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
      0.78
    );
    scHandle.group.visible = false;
    scene.add(scHandle.group);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    let frameId = 0;
    let disposed = false;
    let lastTime = performance.now();
    let heliAngle = 0;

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
        if (!handle) return;

        if (car.isPlayer && car.playerSlot === 1) p1Car = car;
        if (car.isPlayer && car.playerSlot === 2) p2Car = car;
        if (car.isPlayer && car.inPitLane && !activePitPlayerCar) {
          activePitPlayerCar = car;
        }

        if (car.retired) {
          handle.group.visible = false;
          return;
        }
        handle.group.visible = true;

        // Sync tire compound ring color if pitted
        if (carCompounds.get(car.driverId) !== car.compound) {
          carCompounds.set(car.driverId, car.compound);
          handle.updateCompound(car.compound);
        }

        const t = ((car.trackProgress % 1) + 1) % 1;
        curve.getPointAt(t, _pt);
        curve.getTangentAt(t, _tan).normalize();
        _side.crossVectors(_up, _tan).normalize();

        // Lateral racing line / pit lane offset
        let lateral = ((idx % 3) - 1) * 1.45;
        if (car.inPitLane) {
          lateral = -10.8;
        }
        _carPos.copy(_pt).addScaledVector(_side, lateral);
        _carPos.y = 0.02;

        handle.group.position.copy(_carPos);
        _lookTarget.copy(_carPos).add(_tan);
        handle.group.lookAt(_lookTarget);

        // Rotate wheels proportionally to speed
        const spin = (car.speedKmh / 35) * dt * 8;
        for (let w = 0; w < handle.wheels.length; w++) {
          handle.wheels[w].rotation.x += spin;
        }

        // Update wet spray positions behind first 14 cars
        if (rainSystem.visible && idx < 14) {
          for (let s = 0; s < 10; s++) {
            const pIdx = (idx * 10 + s) * 3;
            sprayPos[pIdx] = _carPos.x - _tan.x * (1.8 + s * 0.5) + (Math.random() - 0.5) * 0.7;
            sprayPos[pIdx + 1] = 0.18 + Math.random() * 0.55;
            sprayPos[pIdx + 2] = _carPos.z - _tan.z * (1.8 + s * 0.5) + (Math.random() - 0.5) * 0.7;
          }
        }
      });

      // Safety Car positioning
      if (safetyCarActiveRef.current) {
        scHandle.group.visible = true;
        const scT = ((safetyCarProgressRef.current % 1) + 1) % 1;
        curve.getPointAt(scT, _pt);
        curve.getTangentAt(scT, _tan).normalize();
        scHandle.group.position.copy(_pt).setY(0.02);
        _lookTarget.copy(_pt).add(_tan).setY(0.02);
        scHandle.group.lookAt(_lookTarget);
      } else {
        scHandle.group.visible = false;
      }

      // Animate falling rain
      if (rainSystem.visible) {
        const posAttr = rainGeo.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < rainCount; i++) {
          let y = posAttr.getY(i) - dt * 38;
          if (y < 0) y = 45;
          posAttr.setY(i, y);
        }
        posAttr.needsUpdate = true;
        sprayGeo.getAttribute('position').needsUpdate = true;
      }

      // Broadcast Camera Choreography (auto pit zoom takes priority when player car pits!)
      const effectiveMode: BroadcastCameraMode = activePitPlayerCar
        ? 'PIT_ZOOM'
        : cameraModeRef.current;

      if (effectiveMode === 'PIT_ZOOM') {
        const pitTarget = activePitPlayerCar
          ? carHandles.get((activePitPlayerCar as RaceCarTelemetry).driverId)?.group.position ?? pitMidPt
          : pitMidPt;
        _desiredCamPos.set(pitTarget.x + 8.5, 5.2, pitTarget.z + 10.5);
        _lookTarget.set(pitTarget.x, 0.4, pitTarget.z);
      } else if (effectiveMode === 'P1' && p1Car) {
        const p1Obj = carHandles.get((p1Car as RaceCarTelemetry).driverId)?.group;
        const t = (((p1Car as RaceCarTelemetry).trackProgress % 1) + 1) % 1;
        curve.getTangentAt(t, _tan).normalize();
        if (p1Obj) {
          _desiredCamPos
            .copy(p1Obj.position)
            .addScaledVector(_tan, -11.5)
            .add(new THREE.Vector3(0, 4.8, 0));
          _lookTarget.copy(p1Obj.position).addScaledVector(_tan, 5);
        }
      } else if (effectiveMode === 'P2' && p2Car) {
        const p2Obj = carHandles.get((p2Car as RaceCarTelemetry).driverId)?.group;
        const t = (((p2Car as RaceCarTelemetry).trackProgress % 1) + 1) % 1;
        curve.getTangentAt(t, _tan).normalize();
        if (p2Obj) {
          _desiredCamPos
            .copy(p2Obj.position)
            .addScaledVector(_tan, -11.5)
            .add(new THREE.Vector3(0, 4.8, 0));
          _lookTarget.copy(p2Obj.position).addScaledVector(_tan, 5);
        }
      } else {
        // OVERVIEW sweeping TV Helicopter Camera
        heliAngle += dt * 0.09;
        _desiredCamPos.set(
          Math.cos(heliAngle) * 115,
          68,
          Math.sin(heliAngle) * 85
        );
        _lookTarget.set(0, 0, 0);
      }

      const dampAlpha = isSoftwareGl ? 0.35 : 1 - Math.exp(-4.8 * dt);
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
      scHandle.dispose();
      trackGeo.dispose();
      curbLeftGeo.dispose();
      curbRightGeo.dispose();
      gravelOuterGeo.dispose();
      pitGeo.dispose();
      groundGeo.dispose();
      garageBuildingGeo.dispose();
      boxPadGeo.dispose();
      pillarGeo.dispose();
      beamGeo.dispose();
      lightBarGeo.dispose();
      standGeo.dispose();
      treeTrunkGeo.dispose();
      poleGeo.dispose();
      headGeo.dispose();
      rainGeo.dispose();
      sprayGeo.dispose();
      dryTex.dispose();
      wetTex.dispose();
      curbTex.dispose();
      asphaltMat.dispose();
      pitMat.dispose();
      curbMat.dispose();
      gravelMat.dispose();
      groundMat.dispose();
      garageBuildingMat.dispose();
      boxPadMat.dispose();
      gantryMat.dispose();
      lightBarMat.dispose();
      standMat.dispose();
      treeMat.dispose();
      headMat.dispose();
      rainMat.dispose();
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
