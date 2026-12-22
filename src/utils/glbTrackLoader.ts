import * as THREE from 'three';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GITHUB_RELEASE_API_URL, GlbTrackDefinition } from '../data/glbTracks';
import verifiedSplinesData from '../data/glbTrackSplines.json';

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
const SPLINE_STORAGE_PREFIX = 'mm_glb_spline_v3_';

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
  treeMeshes: THREE.Mesh[];
  curve: THREE.CatmullRomCurve3;
  splinePoints: [number, number, number][];
  trackLengthMeters: number;
  roadBox: THREE.Box3;
  maxRoadY: number;
  minRoadY: number;
  usedAutoLoop: boolean;
  fromCache: boolean;
  sampleGroundY: (x: number, z: number, fallbackY: number) => number;
  dispose: () => void;
}

const CACHE_NAME = 'motorsport-tracks-v2';
const DRACO_DECODER_PATH = 'https://www.gstatic.com/draco/versioned/decoders/1.5.7/';

// Reusable zero-GC raycast helpers
const _down = new THREE.Vector3(0, -1, 0);
const _rayOrigin = new THREE.Vector3();
const _raycaster = new THREE.Raycaster();
const _tmpV = new THREE.Vector3();
const _tmpNormal = new THREE.Vector3();
const _tmpBox = new THREE.Box3();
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

function getMeshMaterialNames(mesh: THREE.Mesh): string[] {
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  return mats.map((m) => (m && 'name' in m ? String(m.name || '') : ''));
}

const TREE_NAME_PATTERN = /(tree|trees|foliage|leaf|leaves|bush|bushes|hedge|pine|pines|branch|palm|forest|shrub)/i;
const ROAD_NAME_PATTERN = /(road|asphalt|apsh-shader|asph|track|tarmac|pista|groove)/i;

/**
 * Samples average RGB (0..1) of a textured material via a tiny 16x16 offscreen canvas.
 * Falls back to material.color when no texture image is accessible.
 */
function sampleMaterialAvgRgb(mat: THREE.Material | null | undefined): [number, number, number] {
  const std = mat as THREE.MeshStandardMaterial | null | undefined;
  const col = std?.color;
  const br = col ? col.r : 1;
  const bg = col ? col.g : 1;
  const bb = col ? col.b : 1;

  const img = std?.map?.image as CanvasImageSource | { width?: number; height?: number } | undefined;
  if (img && typeof document !== 'undefined') {
    const w = (img as { width?: number }).width ?? 0;
    const h = (img as { height?: number }).height ?? 0;
    if (w > 0 && h > 0) {
      try {
        const cv = document.createElement('canvas');
        cv.width = 16;
        cv.height = 16;
        const ctx = cv.getContext('2d', { willReadFrequently: true });
        if (ctx) {
          ctx.drawImage(img as CanvasImageSource, 0, 0, 16, 16);
          const data = ctx.getImageData(0, 0, 16, 16).data;
          let sr = 0;
          let sg = 0;
          let sb = 0;
          const n = 256;
          for (let i = 0; i < data.length; i += 4) {
            sr += data[i];
            sg += data[i + 1];
            sb += data[i + 2];
          }
          return [(sr / n / 255) * br, (sg / n / 255) * bg, (sb / n / 255) * bb];
        }
      } catch {
        // Cross-origin or unsupported bitmap — fall through to base color
      }
    }
  }
  return [br, bg, bb];
}

function isDarkAsphaltColor(rgb: [number, number, number]): boolean {
  const [r, g, b] = rgb;
  // Strictly dark neutral gray/blue-black road color (rejects green grass/trees where g > r + 0.05)
  const sat = Math.max(r, g, b) - Math.min(r, g, b);
  return r < 0.38 && g < 0.38 && b < 0.38 && g <= r + 0.05 && sat < 0.12;
}

function collectRoadAndTreeMeshes(
  root: THREE.Object3D,
  def: GlbTrackDefinition,
  verifiedRoadMats: string[] | null
): { roadMeshes: THREE.Mesh[]; treeMeshes: THREE.Mesh[]; isStrictNamedRoad: boolean } {
  const allMeshes: THREE.Mesh[] = [];
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      allMeshes.push(obj as THREE.Mesh);
    }
  });

  // Collect tree/foliage meshes so the P1/P2 camera can fade blocking crowns to opacity = 0.25
  const treeMeshes: THREE.Mesh[] = [];
  for (const mesh of allMeshes) {
    const matNames = getMeshMaterialNames(mesh);
    const combined = `${mesh.name} ${matNames.join(' ')}`;
    if (TREE_NAME_PATTERN.test(combined)) {
      treeMeshes.push(mesh);
    }
  }

  // Pass 0: Exact verified asphalt + racing-groove material list (100% locked onto real road triangles)
  if (verifiedRoadMats && verifiedRoadMats.length > 0) {
    const matSet = new Set(verifiedRoadMats);
    const verifiedMatches = allMeshes.filter((mesh) => {
      const matNames = getMeshMaterialNames(mesh);
      return matNames.some((mn) => matSet.has(mn));
    });
    if (verifiedMatches.length > 0) {
      return { roadMeshes: verifiedMatches, treeMeshes, isStrictNamedRoad: true };
    }
  }

  // Pass 1: Strict named asphalt/road material or mesh match (includes Monza "apsh-shader" & racing "groove")
  const strictMatches: THREE.Mesh[] = [];
  for (const mesh of allMeshes) {
    const matNames = getMeshMaterialNames(mesh);
    const combined = `${mesh.name} ${matNames.join(' ')}`;
    if (
      (def.preferredRoadMaterialPattern.test(combined) || ROAD_NAME_PATTERN.test(combined)) &&
      !def.excludedRoadMaterialPattern.test(combined) &&
      !TREE_NAME_PATTERN.test(combined) &&
      !/(grass|grs|sand|roof|stand|gstand|building|wall|fence|water|lake)/i.test(combined)
    ) {
      strictMatches.push(mesh);
    }
  }

  if (strictMatches.length > 0) {
    const filtered = strictMatches.filter((m) => {
      _tmpBox.setFromObject(m);
      _tmpBox.getSize(_tmpSize);
      return Math.max(_tmpSize.x, _tmpSize.z) > 120;
    });
    return {
      roadMeshes: filtered.length > 0 ? filtered : strictMatches,
      treeMeshes,
      isStrictNamedRoad: true,
    };
  }

  // Pass 2: Flat horizontal meshes with verified dark-grey/black road texture RGB (rejects grass/trees/stands)
  const colorMatched: THREE.Mesh[] = [];
  const flatCandidates: { mesh: THREE.Mesh; areaScore: number }[] = [];

  for (const mesh of allMeshes) {
    const matNames = getMeshMaterialNames(mesh);
    const combined = `${mesh.name} ${matNames.join(' ')}`;
    if (TREE_NAME_PATTERN.test(combined) || /(grass|grs|sand|water|lake|gstand|building|roof)/i.test(combined)) {
      continue;
    }
    const pos = mesh.geometry?.getAttribute('position');
    if (!pos || pos.count < 80) continue;
    _tmpBox.setFromObject(mesh);
    _tmpBox.getSize(_tmpSize);
    const maxSpan = Math.max(_tmpSize.x, _tmpSize.z);
    if (maxSpan < 300 || maxSpan > 12000) continue;
    if (_tmpSize.y / maxSpan > 0.14) continue;

    // Check upward normals
    const nrm = mesh.geometry.getAttribute('normal');
    let upRatio = 1;
    if (nrm && nrm.count > 0) {
      const step = Math.max(1, Math.floor(nrm.count / 120));
      let upCount = 0;
      let total = 0;
      const nMat = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
      for (let i = 0; i < nrm.count; i += step) {
        _tmpNormal.fromBufferAttribute(nrm, i).applyMatrix3(nMat).normalize();
        if (_tmpNormal.y > 0.65) upCount++;
        total++;
      }
      upRatio = total > 0 ? upCount / total : 0;
    }
    if (upRatio < 0.55) continue;

    flatCandidates.push({ mesh, areaScore: pos.count });

    const primaryMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    const rgb = sampleMaterialAvgRgb(primaryMat);
    if (isDarkAsphaltColor(rgb)) {
      colorMatched.push(mesh);
    }
  }

  if (colorMatched.length > 0) {
    return { roadMeshes: colorMatched, treeMeshes, isStrictNamedRoad: true };
  }

  if (flatCandidates.length > 0) {
    flatCandidates.sort((a, b) => b.areaScore - a.areaScore);
    return {
      roadMeshes: flatCandidates.slice(0, 12).map((c) => c.mesh),
      treeMeshes,
      isStrictNamedRoad: false,
    };
  }

  return { roadMeshes: allMeshes, treeMeshes, isStrictNamedRoad: false };
}

interface GridCell {
  key: string;
  gx: number;
  gz: number;
  sumX: number;
  sumY: number;
  sumZ: number;
  count: number;
  x: number;
  y: number;
  z: number;
}

/**
 * Extracts a clean ordered closed loop directly from road mesh world vertices via spatial grid binning +
 * connected-component BFS + heading-guided nearest-neighbor loop tracing.
 */
function extractClosedLoopFromRoadMeshes(
  roadMeshes: THREE.Mesh[],
  roadBox: THREE.Box3
): [number, number, number][] | null {
  roadBox.getSize(_tmpSize);
  const maxSpan = Math.max(_tmpSize.x, _tmpSize.z);
  if (maxSpan < 100) return null;

  const cellSize = Math.max(16, Math.min(48, maxSpan / 62));
  const cells = new Map<string, GridCell>();

  // Prefer the single largest road mesh if it has plenty of vertices (avoids side-road/patch noise)
  const sorted = [...roadMeshes].sort((a, b) => {
    const ca = a.geometry?.getAttribute('position')?.count ?? 0;
    const cb = b.geometry?.getAttribute('position')?.count ?? 0;
    return cb - ca;
  });
  const primaryMesh = sorted[0];
  const primaryCount = primaryMesh?.geometry?.getAttribute('position')?.count ?? 0;
  const sourceMeshes = primaryCount >= 2000 ? [primaryMesh] : sorted;

  for (const mesh of sourceMeshes) {
    const pos = mesh.geometry?.getAttribute('position');
    if (!pos || pos.count === 0) continue;
    const step = Math.max(1, Math.floor(pos.count / 9000));
    const mw = mesh.matrixWorld;

    for (let i = 0; i < pos.count; i += step) {
      _tmpV.fromBufferAttribute(pos, i).applyMatrix4(mw);
      const gx = Math.round(_tmpV.x / cellSize);
      const gz = Math.round(_tmpV.z / cellSize);
      const key = `${gx},${gz}`;
      let c = cells.get(key);
      if (!c) {
        c = { key, gx, gz, sumX: 0, sumY: 0, sumZ: 0, count: 0, x: 0, y: 0, z: 0 };
        cells.set(key, c);
      }
      c.sumX += _tmpV.x;
      c.sumY += _tmpV.y;
      c.sumZ += _tmpV.z;
      c.count++;
    }
  }

  if (cells.size < 25) return null;

  cells.forEach((c) => {
    c.x = c.sumX / c.count;
    c.y = c.sumY / c.count;
    c.z = c.sumZ / c.count;
  });

  // Find the largest 8-connected component (filters out detached parking lots / islands)
  const visitedComp = new Set<string>();
  let bestComp: GridCell[] = [];

  for (const cell of cells.values()) {
    if (visitedComp.has(cell.key)) continue;
    const queue: GridCell[] = [cell];
    const comp: GridCell[] = [];
    visitedComp.add(cell.key);

    while (queue.length > 0) {
      const curr = queue.shift()!;
      comp.push(curr);
      for (let dx = -2; dx <= 2; dx++) {
        for (let dz = -2; dz <= 2; dz++) {
          if (dx === 0 && dz === 0) continue;
          const nk = `${curr.gx + dx},${curr.gz + dz}`;
          if (!visitedComp.has(nk)) {
            const nb = cells.get(nk);
            if (nb) {
              visitedComp.add(nk);
              queue.push(nb);
            }
          }
        }
      }
    }

    if (comp.length > bestComp.length) {
      bestComp = comp;
    }
  }

  if (bestComp.length < 24) return null;

  // Start at the cell closest to the average horizontal min-Z extreme (consistent, clean start)
  let startIdx = 0;
  for (let i = 1; i < bestComp.length; i++) {
    if (bestComp[i].z < bestComp[startIdx].z) {
      startIdx = i;
    }
  }

  // Heading-guided nearest-neighbor walk along the asphalt ribbon
  const used = new Uint8Array(bestComp.length);
  const path: GridCell[] = [bestComp[startIdx]];
  used[startIdx] = 1;
  let dirX = 1;
  let dirZ = 0;

  // Pick best initial neighbor to establish starting heading
  let bestInit = -1;
  let bestInitDist = Infinity;
  for (let i = 0; i < bestComp.length; i++) {
    if (used[i]) continue;
    const dx = bestComp[i].x - path[0].x;
    const dz = bestComp[i].z - path[0].z;
    const d = Math.hypot(dx, dz);
    if (d > cellSize * 0.6 && d < bestInitDist) {
      bestInitDist = d;
      bestInit = i;
    }
  }
  if (bestInit >= 0) {
    const next = bestComp[bestInit];
    const d = Math.hypot(next.x - path[0].x, next.z - path[0].z) || 1;
    dirX = (next.x - path[0].x) / d;
    dirZ = (next.z - path[0].z) / d;
    used[bestInit] = 1;
    path.push(next);
  }

  const maxWalkSteps = Math.min(bestComp.length + 10, 420);
  const maxStepDist = cellSize * 4.2;

  for (let step = 0; step < maxWalkSteps; step++) {
    const curr = path[path.length - 1];

    // Check clean loop closure after walking a substantial distance
    if (path.length >= Math.max(18, Math.floor(bestComp.length * 0.35))) {
      const distHome = Math.hypot(path[0].x - curr.x, path[0].z - curr.z);
      if (distHome < cellSize * 3.0) {
        break;
      }
    }

    let bestIdx = -1;
    let bestScore = Infinity;

    for (let i = 0; i < bestComp.length; i++) {
      if (used[i]) continue;
      const cand = bestComp[i];
      const dx = cand.x - curr.x;
      const dz = cand.z - curr.z;
      const d = Math.hypot(dx, dz);
      if (d < cellSize * 0.35 || d > maxStepDist) continue;
      const dot = (dx * dirX + dz * dirZ) / d;
      // Strongly favor forward continuation along the track ribbon rather than jumping across corners
      const penalty = dot < -0.25 ? 2.4 : (1 - dot) * 1.15;
      const score = d * (1 + penalty);
      if (score < bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }

    if (bestIdx === -1) break;

    const chosen = bestComp[bestIdx];
    const segDx = chosen.x - curr.x;
    const segDz = chosen.z - curr.z;
    const segLen = Math.hypot(segDx, segDz) || 1;
    // Smooth heading memory
    dirX = dirX * 0.45 + (segDx / segLen) * 0.55;
    dirZ = dirZ * 0.45 + (segDz / segLen) * 0.55;
    const dn = Math.hypot(dirX, dirZ) || 1;
    dirX /= dn;
    dirZ /= dn;

    used[bestIdx] = 1;
    path.push(chosen);
  }

  if (path.length < 18) return null;

  // Validate loop closure and coverage
  const closureGap = Math.hypot(
    path[0].x - path[path.length - 1].x,
    path[0].z - path[path.length - 1].z
  );
  if (closureGap > maxSpan * 0.28) return null;

  let totalLen = 0;
  let minPX = Infinity;
  let maxPX = -Infinity;
  let minPZ = Infinity;
  let maxPZ = -Infinity;
  for (let i = 0; i < path.length; i++) {
    const a = path[i];
    const b = path[(i + 1) % path.length];
    totalLen += Math.hypot(b.x - a.x, b.z - a.z);
    if (a.x < minPX) minPX = a.x;
    if (a.x > maxPX) maxPX = a.x;
    if (a.z < minPZ) minPZ = a.z;
    if (a.z > maxPZ) maxPZ = a.z;
  }

  const coverageX = (maxPX - minPX) / Math.max(1, _tmpSize.x);
  const coverageZ = (maxPZ - minPZ) / Math.max(1, _tmpSize.z);
  if (totalLen < maxSpan * 1.65 || (coverageX < 0.48 && coverageZ < 0.48)) {
    return null;
  }

  // Smooth the closed polyline with 2 passes of Chaikin corner-cutting (eliminates jumps & sharp kinks)
  let pts: [number, number, number][] = path.map((c) => [c.x, c.y, c.z]);
  for (let pass = 0; pass < 2; pass++) {
    const nextPts: [number, number, number][] = [];
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % n];
      nextPts.push([
        a[0] * 0.75 + b[0] * 0.25,
        a[1] * 0.75 + b[1] * 0.25,
        a[2] * 0.75 + b[2] * 0.25,
      ]);
      nextPts.push([
        a[0] * 0.25 + b[0] * 0.75,
        a[1] * 0.25 + b[1] * 0.75,
        a[2] * 0.25 + b[2] * 0.75,
      ]);
    }
    pts = nextPts;
  }

  return pts;
}

interface CachedSplinePayload {
  points: [number, number, number][];
  roadMats: string[];
  scale: number;
}

function readCachedSpline(key: string): CachedSplinePayload | null {
  try {
    const raw = localStorage.getItem(`${SPLINE_STORAGE_PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedSplinePayload>;
    if (
      Array.isArray(parsed.points) &&
      parsed.points.length >= 32 &&
      Array.isArray(parsed.roadMats) &&
      typeof parsed.scale === 'number'
    ) {
      return parsed as CachedSplinePayload;
    }
  } catch {
    // Ignore storage read errors
  }
  return null;
}

function writeCachedSpline(key: string, payload: CachedSplinePayload): void {
  try {
    localStorage.setItem(`${SPLINE_STORAGE_PREFIX}${key}`, JSON.stringify(payload));
  } catch {
    // Ignore QuotaExceededError on low-storage devices
  }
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
  const targetAniso = quality === 'HIGH' ? Math.min(8, maxAnisotropy) : quality === 'MEDIUM' ? 2 : 1;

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
      if (quality === 'LOW') {
        // Reduce GPU memory bandwidth & shader cost dramatically on <= 4GB phones
        if ('clearcoat' in std) {
          (std as THREE.MeshPhysicalMaterial).clearcoat = 0;
        }
        std.normalMap = null;
        std.roughnessMap = null;
        std.metalnessMap = null;
        std.needsUpdate = true;
      }
      // Keep double-sided off unless already set by GLTF so draw speed stays max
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
  const cachedSpline = readCachedSpline(def.key);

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

  const sampleGroundY = (x: number, z: number, fallbackY: number): number => {
    _rayOrigin.set(x, rayStartY, z);
    _raycaster.set(_rayOrigin, _down);
    _raycaster.near = 0.5;
    _raycaster.far = maxRoadY - minRoadY + 380;
    const hits = _raycaster.intersectObjects(rayTargets, true);
    if (hits.length > 0) {
      for (let i = 0; i < hits.length; i++) {
        const y = hits[i].point.y;
        if (y >= minRoadY - 4 && y <= maxRoadY + 10) {
          return y;
        }
      }
      return hits[0].point.y;
    }
    return fallbackY;
  };

  // Priority order for closed asphalt centerline:
  // 1) localStorage cached centerline (already centered)
  // 2) Pre-verified 100%-asphalt triangle-audited spline (glbTrackSplines.json, shifted to match root)
  // 3) Live road-mesh Chaikin loop extraction
  // 4) Outline fallback
  let rawLoop: [number, number, number][] | null = null;
  let usedAutoLoop = false;

  if (cachedSpline && Math.abs(cachedSpline.scale - modelScale) < 1e-6) {
    rawLoop = cachedSpline.points;
    usedAutoLoop = true;
  } else if (verified && verified.points.length >= 32) {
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

  // Resample evenly along CatmullRomCurve3 and raycast-snap every sample onto REAL asphalt at y_asfalto + 0.05!
  const roughCurve = new THREE.CatmullRomCurve3(
    rawLoop.map((p) => new THREE.Vector3(p[0], p[1], p[2])),
    true,
    'catmullrom',
    0.5
  );

  const sampleCount = 160;
  const snappedPts: THREE.Vector3[] = [];
  for (let i = 0; i < sampleCount; i++) {
    const pt = roughCurve.getPointAt(i / sampleCount);
    const groundY = sampleGroundY(pt.x, pt.z, pt.y);
    snappedPts.push(new THREE.Vector3(pt.x, groundY + 0.05, pt.z));
  }

  // Smooth elevation slightly so single-ray seam spikes never jitter cars
  const smoothedPts: THREE.Vector3[] = snappedPts.map((p, i) => {
    const prev = snappedPts[(i - 1 + sampleCount) % sampleCount];
    const next = snappedPts[(i + 1) % sampleCount];
    return new THREE.Vector3(p.x, prev.y * 0.2 + p.y * 0.6 + next.y * 0.2, p.z);
  });

  const finalCurve = new THREE.CatmullRomCurve3(smoothedPts, true, 'catmullrom', 0.45);
  const trackLengthMeters = finalCurve.getLength();
  const splinePoints: [number, number, number][] = smoothedPts.map((p) => [p.x, p.y, p.z]);

  // Persist extracted centerline in localStorage per circuit so future loads are instant
  if (usedAutoLoop && !cachedSpline) {
    const matNamesUsed =
      preferredRoadMats ??
      Array.from(new Set(roadMeshes.flatMap((m) => getMeshMaterialNames(m)).filter(Boolean)));
    writeCachedSpline(def.key, {
      points: splinePoints.map(([x, y, z]) => [
        Number(x.toFixed(2)),
        Number(y.toFixed(2)),
        Number(z.toFixed(2)),
      ]),
      roadMats: matNamesUsed,
      scale: modelScale,
    });
  }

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
    treeMeshes,
    curve: finalCurve,
    splinePoints,
    trackLengthMeters,
    roadBox,
    maxRoadY,
    minRoadY,
    usedAutoLoop,
    fromCache,
    sampleGroundY,
    dispose: () => disposeObjectTree(root),
  };
}
