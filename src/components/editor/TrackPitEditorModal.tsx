import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Crosshair,
  Loader2,
  Play,
  Save,
  Square,
  X,
} from 'lucide-react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  DEFAULT_PIT_CONFIG_FALLBACK,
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
  const [trackKey, setTrackKey] = useState<GlbTrackKey>(initialTrackKey);
  const [config, setConfig] = useState<TrackPitConfig>(
    () => loadCustomPitConfigs()[initialTrackKey] ?? { ...DEFAULT_PIT_CONFIG_FALLBACK }
  );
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
    () => GLB_TRACK_ORDER.filter((k) => Boolean(savedConfigs[k])).length,
    [savedConfigs]
  );

  const mountRef = useRef<HTMLDivElement | null>(null);
  const configRef = useRef<TrackPitConfig>(config);
  const isTestingRef = useRef<boolean>(isTestingPit);
  const rebuildOverlayFnRef = useRef<((focusIfMissing?: boolean) => void) | null>(null);
  const centerCameraFnRef = useRef<(() => void) | null>(null);
  const testAnimRef = useRef<{ phase: 'ENTRY' | 'STOP' | 'EXIT'; t: number }>({
    phase: 'ENTRY',
    t: 0,
  });

  configRef.current = config;
  isTestingRef.current = isTestingPit;

  const handleSelectTrack = useCallback(
    (nextKey: GlbTrackKey) => {
      setTrackKey(nextKey);
      const nextCfg = savedConfigs[nextKey] ?? { ...DEFAULT_PIT_CONFIG_FALLBACK };
      setConfig(nextCfg);
      setIsTestingPit(false);
      testAnimRef.current = { phase: 'ENTRY', t: 0 };
      setSaveFeedback(false);
    },
    [savedConfigs]
  );

  const updateField = useCallback(<K extends keyof TrackPitConfig>(field: K, value: TrackPitConfig[K]) => {
    setConfig((prev) => ({ ...prev, [field]: value }));
    setSaveFeedback(false);
  }, []);

  const handleSaveCurrent = useCallback(() => {
    const next = saveCustomPitConfig(trackKey, configRef.current);
    setSavedConfigs(next);
    setSaveFeedback(true);
    onConfigSaved?.(trackKey, next[trackKey]!);
    window.setTimeout(() => setSaveFeedback(false), 2600);
  }, [trackKey, onConfigSaved]);

  const handleCopyCode = useCallback(async () => {
    const latest = saveCustomPitConfig(trackKey, configRef.current);
    setSavedConfigs(latest);
    const code = generateCustomPitConfigsTs(latest);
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
      testAnimRef.current = { phase: 'ENTRY', t: 0 };
      return next;
    });
  }, []);

  // Live rebuild 3D overlays whenever any of the 5 sliders change
  useEffect(() => {
    rebuildOverlayFnRef.current?.(false);
  }, [config]);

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
    controls.enableRotate = true;
    controls.enableZoom = true;
    controls.enablePan = true;
    controls.minDistance = 6;
    controls.maxDistance = 650;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.screenSpacePanning = true;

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

    const rebuildOverlay = (snapCamera = false) => {
      clearOverlay();
      if (!activeCurve || !activeGlb) return;

      const cfg = configRef.current;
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

      const addTube = (pts: THREE.Vector3[], colorHex: number, radius: number) => {
        if (pts.length < 2) return;
        const path = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.4);
        const geo = new THREE.TubeGeometry(path, Math.max(16, pts.length * 2), radius, 8, false);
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

      // 1. Entry Green -> Pit Yellow -> Exit Red guide lines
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
      const boxGeo = new THREE.BoxGeometry(2.3, 0.16, 4.2);
      const normalPadMat = new THREE.MeshStandardMaterial({
        color: 0xfacc15,
        transparent: true,
        opacity: 0.6,
        roughness: 0.45,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
      const playerPadMat = new THREE.MeshStandardMaterial({
        color: 0xf97316,
        emissive: 0xea580c,
        emissiveIntensity: 0.5,
        transparent: true,
        opacity: 0.85,
        roughness: 0.35,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      });
      overlayDisposables.push(boxGeo, normalPadMat, playerPadMat);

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
        const cfg = configRef.current;
        const startS = -(cfg.pitLengthU * 0.5 + cfg.rampLengthU);
        const endS = cfg.pitLengthU * 0.5 + cfg.rampLengthU;
        const anim = testAnimRef.current;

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
              const saved = Boolean(savedConfigs[key]);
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

      {/* Bottom-Left Quick Camera Focus + Compact Guide Legend */}
      <div className="absolute bottom-4 left-4 z-20 flex flex-wrap items-center gap-3">
        <button
          onClick={() => centerCameraFnRef.current?.()}
          className="px-3 py-2 rounded-lg bg-zinc-950/92 hover:bg-zinc-900 border border-white/15 text-xs font-semibold text-white flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
        >
          <Crosshair className="w-3.5 h-3.5 text-amber-400" />
          Centra sui Box
        </button>

        <div className="flex items-center gap-3 px-3 py-2 rounded-lg bg-zinc-950/88 border border-white/10 text-[11px] text-zinc-300">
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
        <div className="w-[290px] bg-zinc-950/92 border border-white/15 rounded-xl p-4 space-y-4">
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
