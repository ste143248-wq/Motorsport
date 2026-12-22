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

export function buildFormulaCar(
  livery: LiveryConfig,
  shortCode: string,
  compound: TireCompound = TireCompound.SOFT,
  maxAnisotropy = 4,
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
    metalness: 0.35,
    roughness: 0.25,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
  });

  const secondaryMaterial = new THREE.MeshStandardMaterial({
    color: new THREE.Color(livery.secondaryColor),
    metalness: 0.25,
    roughness: 0.42,
  });

  const accentMaterial = new THREE.MeshStandardMaterial({
    color: new THREE.Color(livery.accentColor),
    metalness: 0.3,
    roughness: 0.35,
  });

  const carbonMaterial = new THREE.MeshStandardMaterial({
    color: 0x16161a,
    metalness: 0.15,
    roughness: 0.65,
  });

  const tireRubberMaterial = new THREE.MeshStandardMaterial({
    color: 0x151517,
    metalness: 0.05,
    roughness: 0.85,
  });

  const rimMaterial = new THREE.MeshStandardMaterial({
    color: 0x2a2a32,
    metalness: 0.85,
    roughness: 0.2,
  });

  const tireRingMaterial = new THREE.MeshStandardMaterial({
    color: new THREE.Color(getTireCompoundColor(compound)),
    emissive: new THREE.Color(getTireCompoundColor(compound)),
    emissiveIntensity: 0.25,
    roughness: 0.35,
  });

  const rainLightMaterial = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    emissive: 0xef4444,
    emissiveIntensity: 0.8,
    roughness: 0.2,
  });

  // 1. Floor / Underbody Diffuser (bottom grounded at y = 0.06)
  const floorGeo = trackGeo(new THREE.BoxGeometry(1.52, 0.06, 4.3));
  const floor = new THREE.Mesh(floorGeo, carbonMaterial);
  floor.position.set(0, 0.09, 0);
  floor.castShadow = true;
  floor.receiveShadow = true;
  group.add(floor);

  // 2. Sculpted Monocoque Chassis
  const chassisGeo = trackGeo(new THREE.BoxGeometry(0.68, 0.34, 2.9));
  const chassis = new THREE.Mesh(chassisGeo, bodyMaterial);
  chassis.position.set(0, 0.3, -0.05);
  chassis.castShadow = true;
  chassis.receiveShadow = true;
  group.add(chassis);

  // 3. Tapered Nosecone (+Z is forward)
  const noseGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.3, 1.45, 8));
  noseGeo.rotateX(Math.PI / 2);
  noseGeo.scale(1.1, 0.6, 1);
  const nose = new THREE.Mesh(noseGeo, bodyMaterial);
  nose.position.set(0, 0.26, 1.98);
  nose.castShadow = true;
  group.add(nose);

  // 4. Sidepods (Left & Right)
  const sidepodGeo = trackGeo(new THREE.BoxGeometry(0.42, 0.28, 1.75));
  [-0.52, 0.52].forEach((x) => {
    const pod = new THREE.Mesh(sidepodGeo, bodyMaterial);
    pod.position.set(x, 0.25, -0.2);
    pod.castShadow = true;
    pod.receiveShadow = true;
    group.add(pod);

    // Sidepod intake accent trim
    const intakeGeo = trackGeo(new THREE.BoxGeometry(0.36, 0.18, 0.08));
    const intake = new THREE.Mesh(intakeGeo, carbonMaterial);
    intake.position.set(x, 0.27, 0.68);
    group.add(intake);
  });

  // 5. Engine Cover & Dorsal Shark Fin
  const coverGeo = trackGeo(new THREE.BoxGeometry(0.44, 0.34, 1.35));
  const cover = new THREE.Mesh(coverGeo, secondaryMaterial);
  cover.position.set(0, 0.48, -0.82);
  cover.castShadow = true;
  group.add(cover);

  const airboxGeo = trackGeo(new THREE.CylinderGeometry(0.14, 0.18, 0.28, 8));
  airboxGeo.rotateX(Math.PI / 2);
  const airbox = new THREE.Mesh(airboxGeo, accentMaterial);
  airbox.position.set(0, 0.64, -0.22);
  group.add(airbox);

  // 6. Cockpit Halo & Driver Helmet
  const haloGeo = trackGeo(new THREE.TorusGeometry(0.24, 0.032, 8, 18, Math.PI));
  haloGeo.rotateX(Math.PI / 2);
  const halo = new THREE.Mesh(haloGeo, carbonMaterial);
  halo.position.set(0, 0.53, 0.18);
  group.add(halo);

  const helmetGeo = trackGeo(new THREE.SphereGeometry(0.145, 14, 12));
  const helmetMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(livery.accentColor),
    metalness: 0.4,
    roughness: 0.15,
    clearcoat: 1,
  });
  const helmet = new THREE.Mesh(helmetGeo, helmetMat);
  helmet.position.set(0, 0.52, 0.12);
  group.add(helmet);

  // 7. Front Wing + Endplates
  const fwMainGeo = trackGeo(new THREE.BoxGeometry(1.92, 0.045, 0.42));
  const fwMain = new THREE.Mesh(fwMainGeo, secondaryMaterial);
  fwMain.position.set(0, 0.12, 2.52);
  fwMain.castShadow = true;
  group.add(fwMain);

  const fwFlapGeo = trackGeo(new THREE.BoxGeometry(1.86, 0.035, 0.18));
  const fwFlap = new THREE.Mesh(fwFlapGeo, accentMaterial);
  fwFlap.position.set(0, 0.17, 2.42);
  fwFlap.rotation.x = 0.18;
  group.add(fwFlap);

  const endplateGeo = trackGeo(new THREE.BoxGeometry(0.04, 0.22, 0.48));
  [-0.95, 0.95].forEach((x) => {
    const ep = new THREE.Mesh(endplateGeo, bodyMaterial);
    ep.position.set(x, 0.19, 2.5);
    group.add(ep);
  });

  // 8. Rear Wing + Endplates + Rain Light
  const rwPylonGeo = trackGeo(new THREE.BoxGeometry(0.06, 0.46, 0.22));
  const rwPylon = new THREE.Mesh(rwPylonGeo, carbonMaterial);
  rwPylon.position.set(0, 0.56, -1.92);
  group.add(rwPylon);

  const rwMainGeo = trackGeo(new THREE.BoxGeometry(1.22, 0.05, 0.34));
  const rwMain = new THREE.Mesh(rwMainGeo, secondaryMaterial);
  rwMain.position.set(0, 0.82, -1.98);
  rwMain.castShadow = true;
  group.add(rwMain);

  const rwFlapGeo = trackGeo(new THREE.BoxGeometry(1.2, 0.04, 0.18));
  const rwFlap = new THREE.Mesh(rwFlapGeo, accentMaterial);
  rwFlap.position.set(0, 0.91, -2.06);
  rwFlap.rotation.x = 0.34;
  group.add(rwFlap);

  const rwEpGeo = trackGeo(new THREE.BoxGeometry(0.04, 0.48, 0.44));
  [-0.61, 0.61].forEach((x) => {
    const ep = new THREE.Mesh(rwEpGeo, bodyMaterial);
    ep.position.set(x, 0.72, -1.98);
    group.add(ep);
  });

  const rainGeo = trackGeo(new THREE.BoxGeometry(0.1, 0.12, 0.06));
  const rainLight = new THREE.Mesh(rainGeo, rainLightMaterial);
  rainLight.position.set(0, 0.24, -2.14);
  group.add(rainLight);

  // 9. 4 Wheels + Colored Tire Compound Sidewall Rings + Suspension Wishbones
  const wheels: THREE.Object3D[] = [];
  const wheelTireGeo = trackGeo(new THREE.CylinderGeometry(0.32, 0.32, 0.32, 20));
  wheelTireGeo.rotateZ(Math.PI / 2);
  const rimGeo = trackGeo(new THREE.CylinderGeometry(0.19, 0.19, 0.33, 14));
  rimGeo.rotateZ(Math.PI / 2);
  const ringGeo = trackGeo(new THREE.TorusGeometry(0.225, 0.024, 8, 22));
  ringGeo.rotateY(Math.PI / 2);
  const suspGeo = trackGeo(new THREE.BoxGeometry(0.55, 0.03, 0.05));

  const wheelPositions: Array<[number, number, number]> = [
    [-0.84, 0.32, 1.55],
    [0.84, 0.32, 1.55],
    [-0.86, 0.32, -1.42],
    [0.86, 0.32, -1.42],
  ];

  wheelPositions.forEach(([x, y, z]) => {
    const wGroup = new THREE.Group();
    wGroup.position.set(x, y, z);

    const tire = new THREE.Mesh(wheelTireGeo, tireRubberMaterial);
    tire.castShadow = true;
    wGroup.add(tire);

    const rim = new THREE.Mesh(rimGeo, rimMaterial);
    wGroup.add(rim);

    const sideSign = x < 0 ? -1 : 1;
    const ring = new THREE.Mesh(ringGeo, tireRingMaterial);
    ring.position.x = sideSign * 0.165;
    wGroup.add(ring);

    group.add(wGroup);
    wheels.push(wGroup);

    // Wishbone arm connecting wheel to chassis
    const arm = new THREE.Mesh(suspGeo, carbonMaterial);
    arm.position.set(x * 0.56, y, z);
    group.add(arm);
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
    tireRubberMaterial.dispose();
    rimMaterial.dispose();
    tireRingMaterial.dispose();
    rainLightMaterial.dispose();
    helmetMat.dispose();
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
