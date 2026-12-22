import * as THREE from 'three';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GITHUB_RELEASE_API_URL, GlbTrackDefinition } from '../data/glbTracks';
import verifiedSplinesData from '../data/glbTrackSplines.json';
import {
  collectRoadAndTreeMeshes,
  enforceOfficialDirection,
  extractClosedLoopFromRoadMeshes,
  getMeshMaterialNames,
  readCachedSplineV4,
  TARGET_SPLINE_POINTS,
  writeCachedSplineV4,
} from './trackSplineExtractor';

interface VerifiedSplineEntry {
  scale: number;
  roadMats: string[];
  usedMat: string;
  lengthM: number;
  onAsphaltPct: number;
  maxOffM: number;
  points: [number, number, number][];
}

const VERIFIED_SPLINES = verifiedSplinesData as unknown as Record<string, VerifiedSplineEntry>;

export type GraphicsQuality = 'HIGH' | 'MEDIUM' | 'LOW';

export type GlbLoadPhase =
  | 'IDLE'
  | 'CHECKING_CACHE'
  | 'DOWNLOADING'
  | 'PARSING'
  | 'READY'
  | 'FALLBACK';

export interface GlbLoadStatus {
  phase: GlbLoadPhase;
  trackLabel: string;
  progress: number; // 0..100
  loadedMB: number;
  totalMB: number;
  fromCache: boolean;
  errorMessage?: string;
  usedAutoLoop?: boolean;
}

export interface LoadedGlbTrack {
  root: THREE.Group;
  roadMeshes: THREE.Mesh[];
  pitMeshes: THREE.Mesh[];
  treeMeshes: THREE.Mesh[];
  curve: THREE.CatmullRomCurve3;
  pitCurve: THREE.CatmullRomCurve3;
  usedRealPitLane: boolean;
  splinePoints: [number, number, number][];
  trackLengthMeters: number;
  roadBox: THREE.Box3;
  maxRoadY: number;
  minRoadY: number;
  usedAutoLoop: boolean;
  fromCache: boolean;
  direction: 'CW' | 'CCW';
  sampleGroundY: (x: number, z: number, fallbackY: number) => number;
  sampleGroundYNear: (x: number, refY: number, z: number, fallbackY: number) => number;
  samplePitGroundYNear: (x: number, refY: number, z: number, fallbackY: number) => number;
  dispose: () => void;
}

const CACHE_NAME = 'motorsport-tracks-v2';
const DRACO_DECODER_PATH = 'https://www.gstatic.com/draco/versioned/decoders/1.5.7/';

// Reusable zero-GC raycast helpers
const _down = new THREE.Vector3(0, -1, 0);
const _rayOrigin = new THREE.Vector3();
const _raycaster = new THREE.Raycaster();
const _tmpNormal = new THREE.Vector3();
const _hitNormalMat = new THREE.Matrix3();
const _tmpSize = new THREE.Vector3();
const _tmpCenter = new THREE.Vector3();

let sharedDracoLoader: DRACOLoader | null = null;
function getDracoLoader(): DRACOLoader {
  if (!sharedDracoLoader) {
    sharedDracoLoader = new DRACOLoader();
    sharedDracoLoader.setDecoderPath(DRACO_DECODER_PATH);
    sharedDracoLoader.setWorkerLimit(2);
    sharedDracoLoader.preload();
  }
  return sharedDracoLoader;
}

/**
 * Automatically selects Alta (HIGH) on devices > 4GB RAM, and Leggera (LOW) on <= 4GB RAM.
 */
export function detectDefaultGraphicsQuality(): GraphicsQuality {
  try {
    const nav = navigator as Navigator & { deviceMemory?: number };
    const mem = typeof nav.deviceMemory === 'number' ? nav.deviceMemory : 8;
    return mem <= 4 ? 'LOW' : 'HIGH';
  } catch {
    return 'HIGH';
  }
}

/**
 * Verifies the downloaded ArrayBuffer actually starts with the binary GLB magic header ("glTF").
 * Prevents HTML error pages or SPA fallbacks from being cached or passed to GLTFLoader.
 */
function isValidGlbBuffer(buffer: ArrayBuffer): boolean {
  if (buffer.byteLength < 20) return false;
  const view = new DataView(buffer);
  return view.getUint32(0, true) === 0x46546c67; // ASCII "glTF"
}

function buildCorsFallbackUrls(githubUrl: string): string[] {
  const encoded = encodeURIComponent(githubUrl);
  return [
    `https://corsproxy.io/?${encoded}`,
    `https://api.allorigins.win/raw?url=${encoded}`,
    githubUrl,
  ];
}

export function getDeviceMemoryGB(): number | null {
  try {
    const nav = navigator as Navigator & { deviceMemory?: number };
    return typeof nav.deviceMemory === 'number' ? nav.deviceMemory : null;
  } catch {
    return null;
  }
}

function isCacheApiAvailable(): boolean {
  return typeof window !== 'undefined' && 'caches' in window;
}

interface DiscoveredAsset {
  name: string;
  size: number;
  url: string;
}

let releaseManifestCache: { fetchedAt: number; assets: DiscoveredAsset[] } | null = null;
const MANIFEST_TTL_MS = 10 * 60 * 1000;

/**
 * Discovers all .glb assets published in the v1.0-tracks GitHub Release using the public GitHub API
 * (and our same-origin /api/tracks-manifest endpoint first when available).
 */
async function discoverReleaseGlbCandidates(
  def: GlbTrackDefinition,
  signal: AbortSignal
): Promise<string[]> {
  let assets: DiscoveredAsset[] = [];

  if (releaseManifestCache && Date.now() - releaseManifestCache.fetchedAt < MANIFEST_TTL_MS) {
    assets = releaseManifestCache.assets;
  } else {
    const manifestSources = ['/api/tracks-manifest', GITHUB_RELEASE_API_URL];
    for (const src of manifestSources) {
      if (signal.aborted) break;
      try {
        const res = await fetch(src, {
          signal,
          headers: src.includes('api.github.com')
            ? { Accept: 'application/vnd.github+json' }
            : undefined,
        });
        if (!res.ok) continue;
        const json = (await res.json()) as {
          assets?: Array<{
            name?: string;
            size?: number;
            url?: string;
            browser_download_url?: string;
          }>;
        };
        const found: DiscoveredAsset[] = [];
        for (const a of json.assets ?? []) {
          const url = a.browser_download_url ?? a.url;
          if (typeof a.name === 'string' && a.name.toLowerCase().endsWith('.glb') && typeof url === 'string') {
            found.push({
              name: a.name,
              size: typeof a.size === 'number' ? a.size : 0,
              url,
            });
          }
        }
        if (found.length > 0) {
          assets = found;
          releaseManifestCache = { fetchedAt: Date.now(), assets: found };
          break;
        }
      } catch {
        // try next manifest source
      }
    }
  }

  if (assets.length === 0) return [];

  const normExpected = def.fileName.toLowerCase().replace(/[^a-z0-9]/g, '');
  const normKey = def.key.toLowerCase().replace(/[^a-z0-9]/g, '');
  const match =
    assets.find((a) => a.name.toLowerCase() === def.fileName.toLowerCase()) ??
    assets.find((a) => a.name.toLowerCase().replace(/[^a-z0-9]/g, '') === normExpected) ??
    assets.find((a) => a.name.toLowerCase().replace(/[^a-z0-9]/g, '').includes(normKey));

  if (!match) return [];

  const proxyByName = `/api/tracks/${encodeURIComponent(match.name.replace(/\.glb$/i, ''))}`;
  return [proxyByName, ...buildCorsFallbackUrls(match.url)];
}

/**
 * Streams a GLB ArrayBuffer from Cache API (motorsport-tracks-v1) or downloads it with progress reporting.
 * Uses same-origin proxy first (bypasses GitHub Releases missing CORS header), falls back to direct URL,
 * and if any URL fails queries the public GitHub Releases API to resolve the exact live asset name.
 */
async function fetchGlbWithCache(
  def: GlbTrackDefinition,
  signal: AbortSignal,
  onStatus: (s: GlbLoadStatus) => void
): Promise<{ buffer: ArrayBuffer; fromCache: boolean }> {
  const cacheKey = def.localUrl;
  onStatus({
    phase: 'CHECKING_CACHE',
    trackLabel: def.label,
    progress: 2,
    loadedMB: 0,
    totalMB: def.approxSizeMB,
    fromCache: false,
  });

  if (isCacheApiAvailable()) {
    try {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(cacheKey);
      if (cached && cached.ok) {
        onStatus({
          phase: 'PARSING',
          trackLabel: def.label,
          progress: 88,
          loadedMB: def.approxSizeMB,
          totalMB: def.approxSizeMB,
          fromCache: true,
        });
        const buffer = await cached.arrayBuffer();
        if (isValidGlbBuffer(buffer)) {
          return { buffer, fromCache: true };
        }
        // Corrupt or non-GLB cached response: evict so it re-downloads cleanly
        await cache.delete(cacheKey);
      }
    } catch {
      // Cache read failed (private mode, restricted storage) -> proceed to network
    }
  }

  // Load compressed local model first (./models/<key>.glb -> zero CORS!), keeping remote fallbacks only if missing
  const candidateUrls: string[] = [
    def.localUrl,
    `/models/${def.key}.glb`,
    def.proxyUrl,
    ...buildCorsFallbackUrls(def.directUrl),
  ];
  const triedUrls = new Set<string>();
  let discoveryAttempted = false;
  let lastError: Error | null = null;

  for (let i = 0; i < candidateUrls.length || !discoveryAttempted; i++) {
    if (i >= candidateUrls.length) {
      discoveryAttempted = true;
      const discovered = await discoverReleaseGlbCandidates(def, signal);
      let addedAny = false;
      for (const u of discovered) {
        if (!triedUrls.has(u) && !candidateUrls.includes(u)) {
          candidateUrls.push(u);
          addedAny = true;
        }
      }
      if (!addedAny) break;
    }

    const url = candidateUrls[i];
    if (!url || triedUrls.has(url)) continue;
    triedUrls.add(url);
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
    try {
      const response = await fetch(url, { signal, redirect: 'follow' });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      // Immediately reject Vite SPA index.html or proxy JSON/HTML error pages
      const contentType = (response.headers.get('content-type') || '').toLowerCase();
      if (contentType.includes('text/html') || contentType.includes('application/json')) {
        throw new Error(`Risposta non valida (${contentType})`);
      }

      const headerLen = Number(response.headers.get('content-length') || '0');
      const totalBytes = headerLen > 0 ? headerLen : Math.round(def.approxSizeMB * 1024 * 1024);
      const totalMB = totalBytes / (1024 * 1024);

      if (!response.body) {
        const buffer = await response.arrayBuffer();
        if (!isValidGlbBuffer(buffer)) {
          throw new Error('Header GLB non valido');
        }
        if (isCacheApiAvailable()) {
          try {
            const cache = await caches.open(CACHE_NAME);
            await cache.put(
              cacheKey,
              new Response(buffer.slice(0), {
                headers: { 'Content-Type': 'model/gltf-binary' },
              })
            );
          } catch {
            // QuotaExceededError is non-fatal
          }
        }
        return { buffer, fromCache: false };
      }

      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      let receivedBytes = 0;
      let lastReportMs = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          receivedBytes += value.byteLength;
          const now = performance.now();
          if (now - lastReportMs > 90 || receivedBytes >= totalBytes) {
            lastReportMs = now;
            const pct = Math.min(86, Math.round((receivedBytes / Math.max(1, totalBytes)) * 86));
            onStatus({
              phase: 'DOWNLOADING',
              trackLabel: def.label,
              progress: pct,
              loadedMB: receivedBytes / (1024 * 1024),
              totalMB,
              fromCache: false,
            });
          }
        }
      }

      // Combine chunks into a single ArrayBuffer
      const merged = new Uint8Array(receivedBytes);
      let offset = 0;
      for (const ch of chunks) {
        merged.set(ch, offset);
        offset += ch.byteLength;
      }
      const buffer = merged.buffer;

      if (!isValidGlbBuffer(buffer)) {
        throw new Error('Header GLB non valido');
      }

      if (isCacheApiAvailable()) {
        try {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(
            cacheKey,
            new Response(buffer.slice(0), {
              headers: {
                'Content-Type': 'model/gltf-binary',
                'X-Track-Cache': 'motorsport-tracks-v1',
              },
            })
          );
        } catch {
          // Storage full on low-end device — continue without failing
        }
      }

      return { buffer, fromCache: false };
    } catch (err) {
      if (signal.aborted) throw err;
      lastError = err instanceof Error ? err : new Error(String(err));
    }
  }

  throw lastError ?? new Error('Impossibile scaricare il circuito 3D');
}


/**
 * Fallback normalized outline scaled cleanly onto the GLB's detected road footprint (used only when
 * Sketchfab merged materials prevent reliable automatic road-ribbon segmentation).
 */
function buildFallbackOutlineOnBox(
  def: GlbTrackDefinition,
  roadBox: THREE.Box3
): [number, number, number][] {
  roadBox.getCenter(_tmpCenter);
  roadBox.getSize(_tmpSize);
  const halfX = Math.max(160, _tmpSize.x * 0.38);
  const halfZ = Math.max(160, _tmpSize.z * 0.38);
  const baseY = roadBox.min.y + 0.5;
  return def.guideOutlineXZ.map(([nx, nz]) => [
    _tmpCenter.x + nx * halfX,
    baseY,
    _tmpCenter.z + nz * halfZ,
  ]);
}

function optimizeGlbMaterials(
  root: THREE.Object3D,
  quality: GraphicsQuality,
  maxAnisotropy: number
): void {
  const targetAniso =
    quality === 'HIGH'
      ? Math.min(8, maxAnisotropy)
      : quality === 'MEDIUM'
        ? Math.min(4, maxAnisotropy)
        : 1;

  root.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    mesh.castShadow = quality === 'HIGH';
    mesh.receiveShadow = quality !== 'LOW';

    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    mats.forEach((mat) => {
      if (!mat) return;
      const std = mat as THREE.MeshStandardMaterial;
      if (std.map) {
        std.map.anisotropy = targetAniso;
        std.map.colorSpace = THREE.SRGBColorSpace;
      }
      if (std.normalMap) std.normalMap.anisotropy = targetAniso;
      if (std.roughnessMap) std.roughnessMap.anisotropy = targetAniso;
      if (std.metalnessMap) std.metalnessMap.anisotropy = targetAniso;

      if (quality === 'LOW') {
        if ('clearcoat' in std) {
          (std as THREE.MeshPhysicalMaterial).clearcoat = 0;
        }
        std.normalMap = null;
        std.roughnessMap = null;
        std.metalnessMap = null;
        std.needsUpdate = true;
      }
    });
  });
}

function disposeObjectTree(root: THREE.Object3D): void {
  const disposedGeos = new Set<THREE.BufferGeometry>();
  const disposedMats = new Set<THREE.Material>();
  const disposedTex = new Set<THREE.Texture>();

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (mesh.geometry && !disposedGeos.has(mesh.geometry)) {
      disposedGeos.add(mesh.geometry);
      mesh.geometry.dispose();
    }
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    mats.forEach((mat) => {
      if (!mat || disposedMats.has(mat)) return;
      disposedMats.add(mat);
      const anyMat = mat as unknown as Record<string, unknown>;
      for (const val of Object.values(anyMat)) {
        if (val && (val as THREE.Texture).isTexture && !disposedTex.has(val as THREE.Texture)) {
          disposedTex.add(val as THREE.Texture);
          (val as THREE.Texture).dispose();
        }
      }
      mat.dispose();
    });
  });
}

/**
 * Loads one of the 9 official GitHub Release .glb circuits using Cache API + GLTFLoader + DRACOLoader,
 * centers it around the road bounding box, extracts a closed spline (or fallback outline), and snaps
 * every point vertically onto the real asphalt surface using a downward THREE.Raycaster.
 */
export async function loadAndPrepareGlbTrack(
  def: GlbTrackDefinition,
  quality: GraphicsQuality,
  maxAnisotropy: number,
  signal: AbortSignal,
  onStatus: (s: GlbLoadStatus) => void
): Promise<LoadedGlbTrack> {
  const { buffer, fromCache } = await fetchGlbWithCache(def, signal, onStatus);
  if (signal.aborted) throw new DOMException('Aborted', 'AbortError');

  onStatus({
    phase: 'PARSING',
    trackLabel: def.label,
    progress: 90,
    loadedMB: buffer.byteLength / (1024 * 1024),
    totalMB: buffer.byteLength / (1024 * 1024),
    fromCache,
  });

  const gltfLoader = new GLTFLoader();
  gltfLoader.setDRACOLoader(getDracoLoader());

  const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
    gltfLoader.parse(
      buffer,
      '',
      (parsed) => resolve(parsed),
      (err) => reject(err instanceof Error ? err : new Error(String(err)))
    );
  });

  if (signal.aborted) {
    disposeObjectTree(gltf.scene);
    throw new DOMException('Aborted', 'AbortError');
  }

  const root = gltf.scene;
  root.updateMatrixWorld(true);

  const verified = VERIFIED_SPLINES[def.key] ?? null;
  const cachedSpline = readCachedSplineV4(def.key);

  // Normalize millimeter-scale exports (e.g., Motegi authored in mm = ~980,000 units -> 0.001x)
  let modelScale = verified?.scale ?? 1.0;
  if (!verified) {
    const probeBox = new THREE.Box3().setFromObject(root);
    probeBox.getSize(_tmpSize);
    if (Math.max(_tmpSize.x, _tmpSize.z) > 25000) {
      modelScale = 0.001;
    }
  }
  if (modelScale !== 1.0) {
    root.scale.setScalar(modelScale);
    root.updateMatrixWorld(true);
  }

  const preferredRoadMats = verified?.roadMats ?? cachedSpline?.roadMats ?? null;
  const { roadMeshes, treeMeshes, isStrictNamedRoad } = collectRoadAndTreeMeshes(
    root,
    def,
    preferredRoadMats
  );

  // Center the whole circuit cleanly on the detected road bounding box (zero offset drift!)
  const rawRoadBox = new THREE.Box3();
  if (roadMeshes.length > 0) {
    for (const rm of roadMeshes) {
      rawRoadBox.expandByObject(rm);
    }
  } else {
    rawRoadBox.setFromObject(root);
  }
  rawRoadBox.getCenter(_tmpCenter);
  const shiftX = -_tmpCenter.x;
  const shiftY = -rawRoadBox.min.y;
  const shiftZ = -_tmpCenter.z;
  root.position.set(shiftX, shiftY, shiftZ);
  root.updateMatrixWorld(true);

  const roadBox = new THREE.Box3();
  if (roadMeshes.length > 0) {
    for (const rm of roadMeshes) {
      roadBox.expandByObject(rm);
    }
  } else {
    roadBox.setFromObject(root);
  }

  const minRoadY = roadBox.min.y;
  const maxRoadY = roadBox.max.y;
  const rayStartY = maxRoadY + 180;
  const rayTargets = roadMeshes.length > 0 ? roadMeshes : [root];

  const isUpwardWalkableHit = (hit: THREE.Intersection): boolean => {
    if (!hit.face) return true;
    _hitNormalMat.getNormalMatrix(hit.object.matrixWorld);
    _tmpNormal.copy(hit.face.normal).applyMatrix3(_hitNormalMat).normalize();
    return _tmpNormal.y > 0.7;
  };

  // Full-column vertical raycaster (used during initial spline snapping onto real asphalt)
  const sampleGroundY = (x: number, z: number, fallbackY: number): number => {
    _rayOrigin.set(x, rayStartY, z);
    _raycaster.set(_rayOrigin, _down);
    _raycaster.near = 0.5;
    _raycaster.far = maxRoadY - minRoadY + 380;
    const hits = _raycaster.intersectObjects(rayTargets, true);
    for (let i = 0; i < hits.length; i++) {
      const y = hits[i].point.y;
      if (y >= minRoadY - 4 && y <= maxRoadY + 10 && isUpwardWalkableHit(hits[i])) {
        return y;
      }
    }
    return fallbackY;
  };

  // Close-range vertical raycaster (y + 2.2 -> down, far = 5.0, normal.y > 0.7)
  // Ignores overhead trees, cables, bridges above, and walls so cars never jump or sink under Spa/Imola/Suzuka!
  const sampleGroundYNear = (x: number, refY: number, z: number, fallbackY: number): number => {
    _rayOrigin.set(x, refY + 2.2, z);
    _raycaster.set(_rayOrigin, _down);
    _raycaster.near = 0.1;
    _raycaster.far = 5.0;
    const hits = _raycaster.intersectObjects(rayTargets, true);
    for (let i = 0; i < hits.length; i++) {
      if (isUpwardWalkableHit(hits[i])) {
        return hits[i].point.y;
      }
    }
    return fallbackY;
  };

  // Priority order for closed asphalt centerline:
  // 1) localStorage apex_track_spline_v4_<key> (instant 0ms load, already 220 pts & direction-checked)
  // 2) Pre-verified 100%-asphalt triangle-audited spline (glbTrackSplines.json, shifted to match root)
  // 3) Live road-mesh tangent-pursuit + Chaikin loop extraction
  // 4) Outline fallback
  let rawLoop: [number, number, number][] | null = null;
  let usedAutoLoop = false;
  let direction: 'CW' | 'CCW' = 'CW';
  let smoothedPts: THREE.Vector3[];

  if (cachedSpline && Math.abs(cachedSpline.scale - modelScale) < 1e-6) {
    smoothedPts = cachedSpline.points.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
    direction = cachedSpline.direction;
    usedAutoLoop = true;
  } else {
    if (verified && verified.points.length >= 32) {
      rawLoop = verified.points.map(([x, y, z]) => [x + shiftX, y + shiftY, z + shiftZ]);
      usedAutoLoop = true;
    } else if (isStrictNamedRoad) {
      rawLoop = extractClosedLoopFromRoadMeshes(roadMeshes, roadBox);
      if (rawLoop) {
        usedAutoLoop = true;
      }
    }

    if (!rawLoop) {
      rawLoop = buildFallbackOutlineOnBox(def, roadBox);
      usedAutoLoop = false;
    }

    // Enforce official real-world racing direction (CCW: imola, marina_bay, yas_marina; CW: all others; north tangent check for suzuka)
    const directed = enforceOfficialDirection(def.key, rawLoop);
    direction = directed.direction;

    const roughCurve = new THREE.CatmullRomCurve3(
      directed.points.map((p) => new THREE.Vector3(p[0], p[1], p[2])),
      true,
      'catmullrom',
      0.5
    );

    const snappedPts: THREE.Vector3[] = [];
    for (let i = 0; i < TARGET_SPLINE_POINTS; i++) {
      const pt = roughCurve.getPointAt(i / TARGET_SPLINE_POINTS);
      const groundY = sampleGroundY(pt.x, pt.z, pt.y);
      snappedPts.push(new THREE.Vector3(pt.x, groundY + 0.05, pt.z));
    }

    // Smooth elevation slightly so single-ray seam spikes never jitter cars
    smoothedPts = snappedPts.map((p, i) => {
      const prev = snappedPts[(i - 1 + TARGET_SPLINE_POINTS) % TARGET_SPLINE_POINTS];
      const next = snappedPts[(i + 1) % TARGET_SPLINE_POINTS];
      return new THREE.Vector3(p.x, prev.y * 0.2 + p.y * 0.6 + next.y * 0.2, p.z);
    });

    // Save 220 resampled direction-verified points into localStorage (apex_track_spline_v4_<key>)
    if (usedAutoLoop) {
      const matNamesUsed =
        preferredRoadMats ??
        Array.from(new Set(roadMeshes.flatMap((m) => getMeshMaterialNames(m)).filter(Boolean)));
      writeCachedSplineV4(def.key, {
        points: smoothedPts.map((p) => [
          Number(p.x.toFixed(2)),
          Number(p.y.toFixed(2)),
          Number(p.z.toFixed(2)),
        ]),
        roadMats: matNamesUsed,
        scale: modelScale,
        direction,
      });
    }
  }

  const finalCurve = new THREE.CatmullRomCurve3(smoothedPts, true, 'catmullrom', 0.45);
  finalCurve.arcLengthDivisions = 4000;
  finalCurve.updateArcLengths();
  const trackLengthMeters = finalCurve.getLength();
  const splinePoints: [number, number, number][] = smoothedPts.map((p) => [p.x, p.y, p.z]);

  // Separate scan for upward-facing real pit lane road meshes (normal.y > 0.85, excluding walls/roofs/buildings)
  const PIT_INCLUDE_RE = /(^|[^a-z])(pit|pitlane|pit_lane|pitroad|pit_road|box)([^a-z]|$)/i;
  const PIT_EXCLUDE_RE =
    /(wall|muro|barrier|barriera|fence|rete|roof|tetto|building|edificio|garage|canopy|tent|light|lamp|tree|cone|sign|board|rail|pillar|post|person|crew|car|prop|curb|kerb|sand|gravel|grass|stand|tribune|tower|bridge|gantry|arch)/i;

  const pitMeshes: THREE.Mesh[] = [];
  const pitHitNormalMat = new THREE.Matrix3();
  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const fNorm = new THREE.Vector3();
  const samplePt = new THREE.Vector3();

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const matNames = getMeshMaterialNames(obj).join(' ');
    const parentName = obj.parent?.name ?? '';
    const grandName = obj.parent?.parent?.name ?? '';
    const haystack = `${obj.name} ${parentName} ${grandName} ${matNames}`;
    if (!PIT_INCLUDE_RE.test(haystack) || PIT_EXCLUDE_RE.test(haystack)) return;

    const geom = obj.geometry;
    const posAttr = geom?.getAttribute('position');
    if (!posAttr || posAttr.count < 3) return;

    const indexAttr = geom.getIndex();
    const triCount = indexAttr ? Math.floor(indexAttr.count / 3) : Math.floor(posAttr.count / 3);
    if (triCount <= 0) return;

    const stride = Math.max(1, Math.floor(triCount / 80));
    let tested = 0;
    let upward = 0;
    pitHitNormalMat.getNormalMatrix(obj.matrixWorld);
    for (let t = 0; t < triCount && tested < 80; t += stride) {
      const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
      const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;
      vA.fromBufferAttribute(posAttr, i0).applyMatrix4(obj.matrixWorld);
      vB.fromBufferAttribute(posAttr, i1).applyMatrix4(obj.matrixWorld);
      vC.fromBufferAttribute(posAttr, i2).applyMatrix4(obj.matrixWorld);
      e1.subVectors(vB, vA);
      e2.subVectors(vC, vA);
      fNorm.crossVectors(e1, e2);
      if (fNorm.lengthSq() < 1e-6) continue;
      fNorm.normalize();
      tested++;
      if (fNorm.y > 0.85) upward++;
    }
    if (tested > 0 && upward / tested >= 0.45) {
      pitMeshes.push(obj);
    }
  });

  const pitRayTargets = pitMeshes.length > 0 ? [...pitMeshes, ...roadMeshes] : rayTargets;
  const isPitWalkableHit = (hit: THREE.Intersection): boolean => {
    if (!hit.face) return true;
    _hitNormalMat.getNormalMatrix(hit.object.matrixWorld);
    _tmpNormal.copy(hit.face.normal).applyMatrix3(_hitNormalMat).normalize();
    return _tmpNormal.y > 0.85;
  };
  const samplePitGroundYNear = (x: number, refY: number, z: number, fallbackY: number): number => {
    _rayOrigin.set(x, refY + 2.5, z);
    _raycaster.set(_rayOrigin, _down);
    _raycaster.near = 0.1;
    _raycaster.far = 6.0;
    const hits = _raycaster.intersectObjects(pitRayTargets, true);
    for (let i = 0; i < hits.length; i++) {
      if (isPitWalkableHit(hits[i])) {
        return hits[i].point.y;
      }
    }
    return fallbackY;
  };

  // Build real pitCurve from detected upward pit meshes, or fallback parallel inner straight (u = 0.93 -> 0.05)
  const startPt = finalCurve.getPoint(0);
  const startTan = finalCurve.getTangent(0).setY(0).normalize();
  const upVec = new THREE.Vector3(0, 1, 0);
  const rightVec = new THREE.Vector3().crossVectors(upVec, startTan).normalize();

  let pitPoints: THREE.Vector3[] = [];
  let usedRealPitLane = false;

  if (pitMeshes.length > 0) {
    const collected: { along: number; pt: THREE.Vector3 }[] = [];
    for (const pm of pitMeshes) {
      const geom = pm.geometry;
      const posAttr = geom.getAttribute('position');
      if (!posAttr) continue;
      const indexAttr = geom.getIndex();
      const triCount = indexAttr ? Math.floor(indexAttr.count / 3) : Math.floor(posAttr.count / 3);
      const stride = Math.max(1, Math.floor(triCount / 220));
      for (let t = 0; t < triCount; t += stride) {
        const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
        const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
        const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;
        vA.fromBufferAttribute(posAttr, i0).applyMatrix4(pm.matrixWorld);
        vB.fromBufferAttribute(posAttr, i1).applyMatrix4(pm.matrixWorld);
        vC.fromBufferAttribute(posAttr, i2).applyMatrix4(pm.matrixWorld);
        e1.subVectors(vB, vA);
        e2.subVectors(vC, vA);
        fNorm.crossVectors(e1, e2);
        if (fNorm.lengthSq() < 1e-6) continue;
        fNorm.normalize();
        if (fNorm.y <= 0.85) continue;

        samplePt.copy(vA).add(vB).add(vC).multiplyScalar(1 / 3);
        const relX = samplePt.x - startPt.x;
        const relZ = samplePt.z - startPt.z;
        const along = relX * startTan.x + relZ * startTan.z;
        const lateral = Math.abs(relX * rightVec.x + relZ * rightVec.z);
        // Restrict strictly to the pit straight corridor around S/F
        if (along >= -260 && along <= 260 && lateral >= 4 && lateral <= 60) {
          collected.push({ along, pt: samplePt.clone() });
        }
      }
    }

    if (collected.length >= 8) {
      collected.sort((a, b) => a.along - b.along);
      const minAlong = collected[0].along;
      const maxAlong = collected[collected.length - 1].along;
      const span = maxAlong - minAlong;
      if (span >= 45) {
        const binCount = 12;
        const binPts: THREE.Vector3[] = [];
        for (let b = 0; b < binCount; b++) {
          const lo = minAlong + (b / binCount) * span;
          const hi = minAlong + ((b + 1) / binCount) * span;
          const members = collected.filter((c) => c.along >= lo && (b === binCount - 1 ? c.along <= hi : c.along < hi));
          if (members.length === 0) continue;
          const avg = new THREE.Vector3();
          members.forEach((m) => avg.add(m.pt));
          avg.divideScalar(members.length);
          avg.y = samplePitGroundYNear(avg.x, avg.y, avg.z, avg.y);
          binPts.push(avg);
        }
        if (binPts.length >= 4) {
          pitPoints = binPts;
          usedRealPitLane = true;
        }
      }
    }
  }

  // Automatic fallback parallel inner lane along main straight u = 0.93 -> 0.05
  if (pitPoints.length < 4) {
    const roadCenter = new THREE.Vector3();
    roadBox.getCenter(roadCenter);
    const toCenter = new THREE.Vector3().subVectors(roadCenter, startPt).setY(0);
    const inwardSign = toCenter.dot(rightVec) >= 0 ? 1 : -1;

    // Pick the safer inner offset where upward asphalt hits exist (never out in grass behind fences)
    const candidateOffsets = [6.5, 9.0, 5.2];
    let bestOffset = inwardSign * 6.0;
    let bestHits = -1;
    for (const sign of [inwardSign, -inwardSign]) {
      for (const mag of candidateOffsets) {
        let hitsFound = 0;
        for (const uTest of [0.95, 0.98, 0.0, 0.02]) {
          const pT = finalCurve.getPoint(uTest);
          const tT = finalCurve.getTangent(uTest).setY(0).normalize();
          const sT = new THREE.Vector3().crossVectors(upVec, tT).normalize();
          const tx = pT.x + sT.x * sign * mag;
          const tz = pT.z + sT.z * sign * mag;
          const hy = sampleGroundYNear(tx, pT.y, tz, -99999);
          if (hy > -9999 && Math.abs(hy - pT.y) < 1.8) hitsFound++;
        }
        if (hitsFound > bestHits) {
          bestHits = hitsFound;
          bestOffset = sign * mag;
        }
      }
    }

    const totalFallbackPts = 14;
    for (let i = 0; i < totalFallbackPts; i++) {
      const f = i / (totalFallbackPts - 1);
      // Span smoothly from u = 0.93 -> 1.00/0.00 -> 0.05
      const rawU = (0.93 + f * 0.12) % 1;
      const pT = finalCurve.getPoint(rawU);
      const tT = finalCurve.getTangent(rawU).setY(0).normalize();
      const sT = new THREE.Vector3().crossVectors(upVec, tT).normalize();
      // Taper cleanly in/out at both ends of the pit lane
      const taper = Math.sin(Math.min(1, Math.max(0, f)) * Math.PI);
      const lat = bestOffset * (0.25 + 0.75 * taper);
      const px = pT.x + sT.x * lat;
      const pz = pT.z + sT.z * lat;
      const py = sampleGroundYNear(px, pT.y, pz, pT.y);
      pitPoints.push(new THREE.Vector3(px, py, pz));
    }
  }

  const pitCurve = new THREE.CatmullRomCurve3(pitPoints, false, 'catmullrom', 0.4);
  pitCurve.arcLengthDivisions = 800;
  pitCurve.updateArcLengths();

  optimizeGlbMaterials(root, quality, maxAnisotropy);

  onStatus({
    phase: 'READY',
    trackLabel: def.label,
    progress: 100,
    loadedMB: buffer.byteLength / (1024 * 1024),
    totalMB: buffer.byteLength / (1024 * 1024),
    fromCache,
    usedAutoLoop,
  });

  return {
    root,
    roadMeshes,
    pitMeshes,
    treeMeshes,
    curve: finalCurve,
    pitCurve,
    usedRealPitLane,
    splinePoints,
    trackLengthMeters,
    roadBox,
    maxRoadY,
    minRoadY,
    usedAutoLoop,
    fromCache,
    direction,
    sampleGroundY,
    sampleGroundYNear,
    samplePitGroundYNear,
    dispose: () => disposeObjectTree(root),
  };
}
