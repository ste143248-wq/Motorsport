import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { LiveryConfig, TireCompound } from '../../types/game';
import { buildFormulaCar, BuiltCarHandle } from '../../utils/carMeshBuilder';
import { createContactShadowTexture } from '../../utils/liveryTexture';

interface CarShowroom3DProps {
  livery: LiveryConfig;
  teamShortCode: string;
  cameraPreset?: 'THREE_QUARTER' | 'FRONT' | 'SIDE' | 'TOP';
  compound?: TireCompound;
}

const CAMERA_PRESETS: Record<
  NonNullable<CarShowroom3DProps['cameraPreset']>,
  [number, number, number]
> = {
  THREE_QUARTER: [4.2, 1.85, 4.4],
  FRONT: [0.2, 1.15, 5.2],
  SIDE: [5.2, 1.25, 0.2],
  TOP: [0.1, 6.2, 1.8],
};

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

export default function CarShowroom3D({
  livery,
  teamShortCode,
  cameraPreset = 'THREE_QUARTER',
  compound = TireCompound.SOFT,
}: CarShowroom3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const carRef = useRef<BuiltCarHandle | null>(null);
  const renderTriggerRef = useRef<(() => void) | null>(null);
  const targetCamPosRef = useRef<THREE.Vector3 | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    const width = container.clientWidth || 640;
    const height = container.clientHeight || 360;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 60);
    camera.position.set(...CAMERA_PRESETS.THREE_QUARTER);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0.42, 0.1);
    controls.enablePan = false;
    controls.minDistance = 3.2;
    controls.maxDistance = 8.5;
    controls.maxPolarAngle = Math.PI / 2 - 0.05;
    controls.minPolarAngle = 0.2;
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;

    // 3-Point Garage Lighting
    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x18181b, 0.65);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff4e6, 2.2);
    keyLight.position.set(5, 7, 5);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.bias = -0.0004;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.15);
    rimLight.position.set(-5, 4, -5);
    scene.add(rimLight);

    // Showroom turntable pad
    const padGeo = new THREE.CylinderGeometry(3.2, 3.35, 0.12, 48);
    const padMat = new THREE.MeshStandardMaterial({
      color: 0x18181b,
      metalness: 0.65,
      roughness: 0.28,
    });
    const pad = new THREE.Mesh(padGeo, padMat);
    pad.position.set(0, -0.06, 0);
    pad.receiveShadow = true;
    scene.add(pad);

    const ringGeo = new THREE.RingGeometry(3.08, 3.16, 48);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshStandardMaterial({
      color: 0xe11d48,
      emissive: 0xe11d48,
      emissiveIntensity: 0.6,
      roughness: 0.3,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.y = 0.004;
    scene.add(ring);

    // Contact shadow plane directly beneath car
    const shadowTex = createContactShadowTexture();
    const shadowGeo = new THREE.PlaneGeometry(3.4, 5.8);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });
    const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
    shadowPlane.position.y = 0.008;
    scene.add(shadowPlane);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const car = buildFormulaCar(livery, teamShortCode, compound, maxAniso, 1.0);
    scene.add(car.group);
    carRef.current = car;

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let disposed = false;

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

    const requestRender = () => {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        if (disposed) return;
        renderDirty = false;

        let animatingCam = false;
        if (targetCamPosRef.current) {
          camera.position.lerp(targetCamPosRef.current, isSoftwareGl ? 1 : 0.14);
          if (camera.position.distanceTo(targetCamPosRef.current) < 0.04) {
            camera.position.copy(targetCamPosRef.current);
            targetCamPosRef.current = null;
          } else {
            animatingCam = true;
          }
        }

        const needsMore = controls.update() || animatingCam;
        renderer.render(scene, camera);

        const done = () => {
          renderBusy = false;
          if (renderDirty || needsMore) requestRender();
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    };

    renderTriggerRef.current = requestRender;

    const onControlsStart = () => {
      targetCamPosRef.current = null;
    };
    const onControlsChange = () => requestRender();
    controls.addEventListener('start', onControlsStart);
    controls.addEventListener('change', onControlsChange);

    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = Math.max(100, entry.contentRect.width);
      const h = Math.max(100, entry.contentRect.height);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    });
    resizeObserver.observe(container);

    requestRender();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', onControlsStart);
      controls.removeEventListener('change', onControlsChange);
      controls.dispose();
      car.dispose();
      padGeo.dispose();
      padMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      shadowGeo.dispose();
      shadowMat.dispose();
      shadowTex.dispose();
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      carRef.current = null;
      renderTriggerRef.current = null;
    };
  }, []);

  // Live update livery & compound without rebuilding scene
  useEffect(() => {
    if (!carRef.current) return;
    carRef.current.updateLivery(livery, teamShortCode);
    carRef.current.updateCompound(compound);
    renderTriggerRef.current?.();
  }, [livery, teamShortCode, compound]);

  // Smooth camera preset transition
  useEffect(() => {
    targetCamPosRef.current = new THREE.Vector3(...CAMERA_PRESETS[cameraPreset]);
    renderTriggerRef.current?.();
  }, [cameraPreset]);

  return <div ref={mountRef} className="w-full h-full relative" />;
}
