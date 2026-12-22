import * as THREE from 'three';
import { LiveryConfig, TireCompound } from '../types/game';
import { createLiveryTexture, getTireCompoundColor } from './liveryTexture';

export interface BuiltCarHandle {
  group: THREE.Group;
  bodyMaterial: THREE.MeshPhysicalMaterial;
  secondaryMaterial: THREE.MeshStandardMaterial;
  accentMaterial: THREE.MeshStandardMaterial;
  tireRingMaterial: THREE.MeshStandardMaterial;
  rainLightMaterial: THREE.MeshStandardMaterial;
  wheels: THREE.Object3D[];
  currentTexture: THREE.CanvasTexture;
  updateLivery: (livery: LiveryConfig, shortCode: string) => void;
  updateCompound: (compound: TireCompound) => void;
  dispose: () => void;
}

interface LoftStation {
  z: number;
  halfW: number;
  topY: number;
  bottomY: number;
  centerX?: number;
}

/**
 * Generates a smooth, continuously lofted BufferGeometry with superellipse cross-sections
 * and clean normalized (u, v) texture mapping so liveries wrap smoothly without blockiness.
 */
function buildLoftedBodyGeometry(stations: LoftStation[], radialSteps = 22): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const count = stations.length;
  const ringLen = radialSteps + 1;

  for (let i = 0; i < count; i++) {
    const st = stations[i];
    const v = i / (count - 1);
    const cy = (st.topY + st.bottomY) * 0.5;
    const ry = Math.max(0.015, (st.topY - st.bottomY) * 0.5);
    const rx = Math.max(0.015, st.halfW);
    const cx = st.centerX ?? 0;

    for (let j = 0; j <= radialSteps; j++) {
      const u = j / radialSteps;
      const theta = u * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      // Smooth rounded superellipse profile (flatter bottom, sleek arched top)
      const exp = sinT >= 0 ? 0.88 : 0.65;
      const x = cx + Math.sign(cosT) * Math.pow(Math.abs(cosT), 0.92) * rx;
      const y = cy + Math.sign(sinT) * Math.pow(Math.abs(sinT), exp) * ry;

      positions.push(x, y, st.z);
      uvs.push(u, 1 - v);
    }
  }

  for (let i = 0; i < count - 1; i++) {
    for (let j = 0; j < radialSteps; j++) {
      const a = i * ringLen + j;
      const b = a + 1;
      const c = (i + 1) * ringLen + j;
      const d = c + 1;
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
 * Generates a curved 18-inch Formula tire profile via LatheGeometry (rounded shoulder, zero sharp cylinder edges).
 */
function buildCurvedTireGeometry(radius: number, width: number): THREE.BufferGeometry {
  const hw = width * 0.5;
  const rInner = radius * 0.58;
  const rShoulder = radius * 0.94;
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(rInner, -hw * 0.92),
    new THREE.Vector2(rShoulder, -hw),
    new THREE.Vector2(radius, -hw * 0.72),
    new THREE.Vector2(radius, 0),
    new THREE.Vector2(radius, hw * 0.72),
    new THREE.Vector2(rShoulder, hw),
    new THREE.Vector2(rInner, hw * 0.92),
  ];
  const geo = new THREE.LatheGeometry(pts, 28);
  geo.rotateZ(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function createStrutBetween(
  a: THREE.Vector3,
  b: THREE.Vector3,
  radius: number,
  material: THREE.Material,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T
): THREE.Mesh {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const geo = trackGeo(new THREE.CylinderGeometry(radius, radius * 0.85, len, 6));
  geo.scale(1.6, 1, 0.55); // aerodynamic teardrop wishbone cross-section
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.addVectors(a, b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return mesh;
}

export function buildFormulaCar(
  livery: LiveryConfig,
  shortCode: string,
  compound: TireCompound = TireCompound.SOFT,
  maxAnisotropy = 8,
  scale = 1
): BuiltCarHandle {
  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };

  let currentTexture = createLiveryTexture(livery, shortCode, maxAnisotropy);

  const bodyMaterial = new THREE.MeshPhysicalMaterial({
    map: currentTexture,
    metalness: 0.32,
    roughness: 0.22,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
  });

  const secondaryMaterial = new THREE.MeshStandardMaterial({
    color: new THREE.Color(livery.secondaryColor),
    metalness: 0.28,
    roughness: 0.38,
  });

  const accentMaterial = new THREE.MeshStandardMaterial({
    color: new THREE.Color(livery.accentColor),
    metalness: 0.35,
    roughness: 0.28,
  });

  const carbonMaterial = new THREE.MeshStandardMaterial({
    color: 0x151519,
    metalness: 0.18,
    roughness: 0.58,
  });

  const darkIntakeMaterial = new THREE.MeshStandardMaterial({
    color: 0x070709,
    metalness: 0.05,
    roughness: 0.9,
  });

  const tireRubberMaterial = new THREE.MeshStandardMaterial({
    color: 0x141417,
    metalness: 0.04,
    roughness: 0.86,
  });

  const rimMaterial = new THREE.MeshStandardMaterial({
    color: 0x2e2e36,
    metalness: 0.88,
    roughness: 0.2,
  });

  const tireRingMaterial = new THREE.MeshStandardMaterial({
    color: new THREE.Color(getTireCompoundColor(compound)),
    emissive: new THREE.Color(getTireCompoundColor(compound)),
    emissiveIntensity: 0.28,
    roughness: 0.3,
  });

  const rainLightMaterial = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    emissive: 0xef4444,
    emissiveIntensity: 0.85,
    roughness: 0.2,
  });

  // 1. Ground-Effect Carbon Floor + Coke-Bottle Waist + Rear Diffuser (ExtrudeGeometry)
  const floorShape = new THREE.Shape();
  floorShape.moveTo(-0.34, 1.35);
  floorShape.lineTo(0.34, 1.35);
  floorShape.quadraticCurveTo(0.76, 1.15, 0.79, 0.72);
  floorShape.lineTo(0.76, -0.75);
  floorShape.quadraticCurveTo(0.55, -1.25, 0.42, -2.02);
  floorShape.lineTo(-0.42, -2.02);
  floorShape.quadraticCurveTo(-0.55, -1.25, -0.76, -0.75);
  floorShape.lineTo(-0.79, 0.72);
  floorShape.quadraticCurveTo(-0.76, 1.15, -0.34, 1.35);

  const floorGeo = trackGeo(
    new THREE.ExtrudeGeometry(floorShape, {
      depth: 0.045,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.012,
      bevelSegments: 2,
    })
  );
  floorGeo.rotateX(Math.PI / 2);
  const floorMesh = new THREE.Mesh(floorGeo, carbonMaterial);
  floorMesh.position.y = 0.095;
  floorMesh.castShadow = true;
  floorMesh.receiveShadow = true;
  group.add(floorMesh);

  // Rear Venturi Diffuser Strakes
  [-0.24, 0, 0.24].forEach((x) => {
    const strakeGeo = trackGeo(new THREE.BoxGeometry(0.02, 0.14, 0.36));
    const strake = new THREE.Mesh(strakeGeo, carbonMaterial);
    strake.position.set(x, 0.13, -1.96);
    strake.rotation.x = -0.22;
    group.add(strake);
  });

  // 2. Lofted Tapered Nosecone & Monocoque Tub (+Z forward)
  const monocoqueStations: LoftStation[] = [
    { z: -1.78, halfW: 0.11, topY: 0.36, bottomY: 0.14 },
    { z: -1.35, halfW: 0.21, topY: 0.56, bottomY: 0.11 },
    { z: -0.75, halfW: 0.29, topY: 0.64, bottomY: 0.10 },
    { z: -0.22, halfW: 0.33, topY: 0.62, bottomY: 0.10 },
    { z: 0.25, halfW: 0.34, topY: 0.54, bottomY: 0.11 },
    { z: 0.72, halfW: 0.31, topY: 0.51, bottomY: 0.12 },
    { z: 1.25, halfW: 0.24, topY: 0.44, bottomY: 0.14 },
    { z: 1.85, halfW: 0.17, topY: 0.34, bottomY: 0.14 },
    { z: 2.35, halfW: 0.11, topY: 0.24, bottomY: 0.13 },
    { z: 2.66, halfW: 0.055, topY: 0.17, bottomY: 0.12 },
  ];
  const monocoqueGeo = trackGeo(buildLoftedBodyGeometry(monocoqueStations, 24));
  const monocoqueMesh = new THREE.Mesh(monocoqueGeo, bodyMaterial);
  monocoqueMesh.castShadow = true;
  monocoqueMesh.receiveShadow = true;
  group.add(monocoqueMesh);

  // 3. Undercut Sculpted Sidepods (Left & Right)
  [-1, 1].forEach((sideSign) => {
    const podStations: LoftStation[] = [
      { z: -1.32, halfW: 0.06, topY: 0.28, bottomY: 0.12, centerX: sideSign * 0.24 },
      { z: -0.82, halfW: 0.16, topY: 0.42, bottomY: 0.12, centerX: sideSign * 0.44 },
      { z: -0.25, halfW: 0.24, topY: 0.48, bottomY: 0.14, centerX: sideSign * 0.52 },
      { z: 0.32, halfW: 0.25, topY: 0.49, bottomY: 0.16, centerX: sideSign * 0.53 },
      { z: 0.72, halfW: 0.22, topY: 0.45, bottomY: 0.20, centerX: sideSign * 0.50 },
      { z: 0.84, halfW: 0.14, topY: 0.42, bottomY: 0.25, centerX: sideSign * 0.48 },
    ];
    const podGeo = trackGeo(buildLoftedBodyGeometry(podStations, 18));
    const podMesh = new THREE.Mesh(podGeo, bodyMaterial);
    podMesh.castShadow = true;
    podMesh.receiveShadow = true;
    group.add(podMesh);

    // Recessed dark radiator cooling mouth
    const mouthGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.12, 0.08, 12));
    mouthGeo.rotateX(Math.PI / 2);
    mouthGeo.scale(1.4, 0.75, 1);
    const mouth = new THREE.Mesh(mouthGeo, darkIntakeMaterial);
    mouth.position.set(sideSign * 0.48, 0.34, 0.81);
    group.add(mouth);
  });

  // 4. Sweeping Dorsal Shark Fin + Overhead Roll-Hoop Airbox
  const finShape = new THREE.Shape();
  finShape.moveTo(-0.22, 0.62);
  finShape.lineTo(-0.22, 0.78);
  finShape.quadraticCurveTo(-0.85, 0.75, -1.72, 0.56);
  finShape.lineTo(-1.72, 0.34);
  finShape.lineTo(-0.22, 0.56);
  finShape.closePath();

  const finGeo = trackGeo(
    new THREE.ExtrudeGeometry(finShape, {
      depth: 0.026,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.008,
      bevelSegments: 2,
    })
  );
  finGeo.rotateY(Math.PI / 2);
  const finMesh = new THREE.Mesh(finGeo, secondaryMaterial);
  finMesh.position.x = -0.013;
  finMesh.castShadow = true;
  group.add(finMesh);

  const airboxGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.16, 0.36, 14));
  airboxGeo.rotateX(Math.PI / 2);
  airboxGeo.scale(1.05, 1.1, 1);
  const airbox = new THREE.Mesh(airboxGeo, accentMaterial);
  airbox.position.set(0, 0.69, -0.22);
  group.add(airbox);

  const airboxHoleGeo = trackGeo(new THREE.CylinderGeometry(0.08, 0.08, 0.08, 12));
  airboxHoleGeo.rotateX(Math.PI / 2);
  const airboxHole = new THREE.Mesh(airboxHoleGeo, darkIntakeMaterial);
  airboxHole.position.set(0, 0.70, -0.05);
  group.add(airboxHole);

  // 5. Recessed Cockpit, Curved Wishbone Halo & Driver Helmet + Visor
  const cockpitRecessGeo = trackGeo(new THREE.CylinderGeometry(0.20, 0.18, 0.14, 16));
  cockpitRecessGeo.scale(1.0, 1, 1.75);
  const cockpitRecess = new THREE.Mesh(cockpitRecessGeo, darkIntakeMaterial);
  cockpitRecess.position.set(0, 0.48, 0.12);
  group.add(cockpitRecess);

  // Curved Halo left & right hoop + central front V-pylon via TubeGeometry
  const haloLeftCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.23, 0.54, -0.08),
    new THREE.Vector3(-0.22, 0.63, 0.22),
    new THREE.Vector3(-0.11, 0.64, 0.48),
    new THREE.Vector3(0, 0.59, 0.61),
  ]);
  const haloRightCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.23, 0.54, -0.08),
    new THREE.Vector3(0.22, 0.63, 0.22),
    new THREE.Vector3(0.11, 0.64, 0.48),
    new THREE.Vector3(0, 0.59, 0.61),
  ]);
  const haloPylonCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.59, 0.61),
    new THREE.Vector3(0, 0.52, 0.67),
    new THREE.Vector3(0, 0.44, 0.72),
  ]);
  [haloLeftCurve, haloRightCurve, haloPylonCurve].forEach((curve) => {
    const tGeo = trackGeo(new THREE.TubeGeometry(curve, 16, 0.025, 8, false));
    const mesh = new THREE.Mesh(tGeo, carbonMaterial);
    mesh.castShadow = true;
    group.add(mesh);
  });

  // Driver Helmet + Glossy Visor
  const helmetGeo = trackGeo(new THREE.SphereGeometry(0.135, 16, 14));
  const helmetMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(livery.accentColor),
    metalness: 0.45,
    roughness: 0.14,
    clearcoat: 1,
  });
  const helmet = new THREE.Mesh(helmetGeo, helmetMat);
  helmet.position.set(0, 0.53, 0.10);
  group.add(helmet);

  const visorGeo = trackGeo(new THREE.CylinderGeometry(0.139, 0.139, 0.055, 14, 1, true, -0.85, 1.7));
  const visorMat = new THREE.MeshPhysicalMaterial({
    color: 0x09090b,
    metalness: 0.9,
    roughness: 0.08,
    clearcoat: 1,
  });
  const visor = new THREE.Mesh(visorGeo, visorMat);
  visor.position.set(0, 0.54, 0.105);
  group.add(visor);

  // 6. Swept Multi-Element Gull-Wing Front Wing & Curved Endplates
  const fwShape = new THREE.Shape();
  fwShape.moveTo(0, 2.74);
  fwShape.quadraticCurveTo(0.45, 2.72, 0.94, 2.48);
  fwShape.lineTo(0.94, 2.18);
  fwShape.quadraticCurveTo(0.45, 2.38, 0, 2.42);
  fwShape.quadraticCurveTo(-0.45, 2.38, -0.94, 2.18);
  fwShape.lineTo(-0.94, 2.48);
  fwShape.quadraticCurveTo(-0.45, 2.72, 0, 2.74);

  const fwMainGeo = trackGeo(
    new THREE.ExtrudeGeometry(fwShape, {
      depth: 0.026,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.008,
      bevelSegments: 2,
    })
  );
  fwMainGeo.rotateX(Math.PI / 2);
  const fwMain = new THREE.Mesh(fwMainGeo, secondaryMaterial);
  fwMain.position.y = 0.125;
  fwMain.castShadow = true;
  group.add(fwMain);

  // Upper Front Wing Cascade Flaps (left & right swept elements)
  [-1, 1].forEach((s) => {
    const flapShape = new THREE.Shape();
    flapShape.moveTo(s * 0.14, 2.48);
    flapShape.quadraticCurveTo(s * 0.55, 2.42, s * 0.91, 2.25);
    flapShape.lineTo(s * 0.91, 2.12);
    flapShape.quadraticCurveTo(s * 0.55, 2.28, s * 0.14, 2.34);
    flapShape.closePath();

    const flapGeo = trackGeo(
      new THREE.ExtrudeGeometry(flapShape, {
        depth: 0.018,
        bevelEnabled: true,
        bevelThickness: 0.005,
        bevelSize: 0.005,
        bevelSegments: 1,
      })
    );
    flapGeo.rotateX(Math.PI / 2);
    const flap = new THREE.Mesh(flapGeo, accentMaterial);
    flap.position.y = 0.175;
    flap.rotation.x = 0.14;
    group.add(flap);

    // Sculpted Curved Front Wing Endplate
    const epShape = new THREE.Shape();
    epShape.moveTo(2.14, 0.10);
    epShape.lineTo(2.50, 0.10);
    epShape.quadraticCurveTo(2.46, 0.30, 2.26, 0.32);
    epShape.lineTo(2.12, 0.25);
    epShape.closePath();
    const epGeo = trackGeo(
      new THREE.ExtrudeGeometry(epShape, {
        depth: 0.024,
        bevelEnabled: true,
        bevelThickness: 0.006,
        bevelSize: 0.006,
        bevelSegments: 2,
      })
    );
    epGeo.rotateY(-Math.PI / 2);
    const ep = new THREE.Mesh(epGeo, bodyMaterial);
    ep.position.set(s * 0.94, 0, 0);
    group.add(ep);
  });

  // 7. Swan-Neck Rear Wing + DRS Flap + Curved Endplates + Rain Light
  [-0.14, 0.14].forEach((x) => {
    const pylonCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(x, 0.30, -1.76),
      new THREE.Vector3(x, 0.60, -1.86),
      new THREE.Vector3(x, 0.84, -1.94),
    ]);
    const pGeo = trackGeo(new THREE.TubeGeometry(pylonCurve, 10, 0.022, 6, false));
    pGeo.scale(0.65, 1, 1.8);
    group.add(new THREE.Mesh(pGeo, carbonMaterial));
  });

  const rwMainGeo = trackGeo(new THREE.BoxGeometry(1.12, 0.036, 0.28));
  const rwMain = new THREE.Mesh(rwMainGeo, secondaryMaterial);
  rwMain.position.set(0, 0.78, -1.94);
  rwMain.rotation.x = 0.08;
  rwMain.castShadow = true;
  group.add(rwMain);

  const rwDrsGeo = trackGeo(new THREE.BoxGeometry(1.10, 0.03, 0.17));
  const rwDrs = new THREE.Mesh(rwDrsGeo, accentMaterial);
  rwDrs.position.set(0, 0.88, -2.02);
  rwDrs.rotation.x = 0.38;
  group.add(rwDrs);

  const rwEpShape = new THREE.Shape();
  rwEpShape.moveTo(-1.82, 0.44);
  rwEpShape.lineTo(-2.14, 0.44);
  rwEpShape.quadraticCurveTo(-2.18, 0.88, -2.06, 0.94);
  rwEpShape.lineTo(-1.78, 0.90);
  rwEpShape.closePath();
  const rwEpGeo = trackGeo(
    new THREE.ExtrudeGeometry(rwEpShape, {
      depth: 0.024,
      bevelEnabled: true,
      bevelThickness: 0.006,
      bevelSize: 0.006,
      bevelSegments: 2,
    })
  );
  rwEpGeo.rotateY(-Math.PI / 2);
  [-0.56, 0.56].forEach((x) => {
    const rwEp = new THREE.Mesh(rwEpGeo, bodyMaterial);
    rwEp.position.set(x, 0, 0);
    group.add(rwEp);
  });

  const rainGeo = trackGeo(new THREE.BoxGeometry(0.08, 0.11, 0.05));
  const rainLight = new THREE.Mesh(rainGeo, rainLightMaterial);
  rainLight.position.set(0, 0.23, -2.06);
  group.add(rainLight);

  // 8. Curved-Shoulder 18-Inch Wheels + Multi-Spoke Rims + Suspension Wishbones
  const wheels: THREE.Object3D[] = [];
  const frontTireGeo = trackGeo(buildCurvedTireGeometry(0.325, 0.31));
  const rearTireGeo = trackGeo(buildCurvedTireGeometry(0.335, 0.38));
  const rimBarrelGeo = trackGeo(new THREE.CylinderGeometry(0.195, 0.195, 0.24, 18));
  rimBarrelGeo.rotateZ(Math.PI / 2);
  const spokeGeo = trackGeo(new THREE.BoxGeometry(0.03, 0.35, 0.036));
  const hubNutGeo = trackGeo(new THREE.CylinderGeometry(0.045, 0.055, 0.06, 12));
  hubNutGeo.rotateZ(Math.PI / 2);
  const ringGeo = trackGeo(new THREE.TorusGeometry(0.228, 0.022, 8, 28));
  ringGeo.rotateY(Math.PI / 2);

  const wheelDefs: Array<{
    pos: [number, number, number];
    isRear: boolean;
    chassisAnchorTop: [number, number, number];
    chassisAnchorBot: [number, number, number];
  }> = [
    { pos: [-0.84, 0.325, 1.56], isRear: false, chassisAnchorTop: [-0.21, 0.38, 1.66], chassisAnchorBot: [-0.21, 0.20, 1.46] },
    { pos: [0.84, 0.325, 1.56], isRear: false, chassisAnchorTop: [0.21, 0.38, 1.66], chassisAnchorBot: [0.21, 0.20, 1.46] },
    { pos: [-0.87, 0.335, -1.42], isRear: true, chassisAnchorTop: [-0.18, 0.39, -1.32], chassisAnchorBot: [-0.18, 0.19, -1.52] },
    { pos: [0.87, 0.335, -1.42], isRear: true, chassisAnchorTop: [0.18, 0.39, -1.32], chassisAnchorBot: [0.18, 0.19, -1.52] },
  ];

  wheelDefs.forEach((def) => {
    const [x, y, z] = def.pos;
    const wGroup = new THREE.Group();
    wGroup.position.set(x, y, z);

    const tire = new THREE.Mesh(def.isRear ? rearTireGeo : frontTireGeo, tireRubberMaterial);
    tire.castShadow = true;
    wGroup.add(tire);

    const rim = new THREE.Mesh(rimBarrelGeo, rimMaterial);
    wGroup.add(rim);

    const sideSign = x < 0 ? -1 : 1;
    const rimFaceX = sideSign * (def.isRear ? 0.145 : 0.115);

    // 5-Spoke aerodynamic wheel face
    for (let k = 0; k < 5; k++) {
      const spoke = new THREE.Mesh(spokeGeo, rimMaterial);
      spoke.position.x = rimFaceX;
      spoke.rotation.x = (k * Math.PI) / 5;
      wGroup.add(spoke);
    }

    const hub = new THREE.Mesh(hubNutGeo, accentMaterial);
    hub.position.x = rimFaceX + sideSign * 0.015;
    wGroup.add(hub);

    const ring = new THREE.Mesh(ringGeo, tireRingMaterial);
    ring.position.x = sideSign * (def.isRear ? 0.185 : 0.15);
    wGroup.add(ring);

    group.add(wGroup);
    wheels.push(wGroup);

    // Upper & lower carbon wishbone suspension arms
    const hubIn = new THREE.Vector3(x - sideSign * 0.12, y, z);
    group.add(createStrutBetween(new THREE.Vector3(...def.chassisAnchorTop), hubIn, 0.018, carbonMaterial, trackGeo));
    group.add(createStrutBetween(new THREE.Vector3(...def.chassisAnchorBot), hubIn, 0.018, carbonMaterial, trackGeo));
  });

  group.scale.setScalar(scale);

  const updateLivery = (newLivery: LiveryConfig, newShortCode: string) => {
    const nextTex = createLiveryTexture(newLivery, newShortCode, maxAnisotropy);
    currentTexture.dispose();
    currentTexture = nextTex;
    bodyMaterial.map = nextTex;
    bodyMaterial.needsUpdate = true;
    secondaryMaterial.color.set(newLivery.secondaryColor);
    accentMaterial.color.set(newLivery.accentColor);
    helmetMat.color.set(newLivery.accentColor);
  };

  const updateCompound = (newCompound: TireCompound) => {
    const hex = getTireCompoundColor(newCompound);
    tireRingMaterial.color.set(hex);
    tireRingMaterial.emissive.set(hex);
  };

  const dispose = () => {
    geometries.forEach((g) => g.dispose());
    currentTexture.dispose();
    bodyMaterial.dispose();
    secondaryMaterial.dispose();
    accentMaterial.dispose();
    carbonMaterial.dispose();
    darkIntakeMaterial.dispose();
    tireRubberMaterial.dispose();
    rimMaterial.dispose();
    tireRingMaterial.dispose();
    rainLightMaterial.dispose();
    helmetMat.dispose();
    visorMat.dispose();
  };

  return {
    group,
    bodyMaterial,
    secondaryMaterial,
    accentMaterial,
    tireRingMaterial,
    rainLightMaterial,
    wheels,
    currentTexture,
    updateLivery,
    updateCompound,
    dispose,
  };
}
